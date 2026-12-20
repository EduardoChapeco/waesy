import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { decryptSecret, encryptSecret } from "@/lib/crypto-vault.server";
import { randomUUID } from "node:crypto";
import { logAuditAction } from "./audit.functions";
import { getOrSetMicroCache } from "@/lib/cache/micro-cache";

/**
 * SERVER ONLY Helper: Retrieves the secure token payload for a given integration.
 * NEVER return this directly to the client. Use this inside other BFF functions
 * (like checkout.functions.ts) to communicate with external APIs.
 */
export async function getActiveIntegrationPayload(storeId: string, provider: string) {
  const supabase = getServerClient();
  const { data, error } = await supabase
    .from("integration_credentials")
    .select("token_payload, public_metadata, secret_payload_encrypted")
    .eq("store_id", storeId)
    .eq("provider", provider)
    .eq("is_active", true)
    .single();

  if (error || !data) return null;

  const publicPayload = (data.public_metadata || data.token_payload || {}) as Record<
    string,
    string
  >;
  if (!data.secret_payload_encrypted) return publicPayload;

  try {
    const privatePayload = JSON.parse(decryptSecret(data.secret_payload_encrypted)) as Record<
      string,
      string
    >;
    return { ...publicPayload, ...privatePayload };
  } catch (vaultError) {
    console.error("[integrations] Não foi possível descriptografar a credencial:", vaultError);
    return null;
  }
}

/**
 * Lists the active integration credentials for the store.
 * We do not return the actual sensitive token_payload to the client,
 * only the provider name and its active status.
 */
export const listIntegrationSettings = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin"]);

  const { data: credentials, error } = await supabase
    .from("integration_credentials")
    .select("id, provider, is_active, public_metadata, updated_at")
    .eq("store_id", identity.store_id)
    .order("provider", { ascending: true });

  if (error || !credentials) return [];

  return credentials;
});

/**
 * Returns active public pixels/analytics IDs without exposing secret tokens.
 */
export const getPublicPixels = createServerFn({ method: "GET" }).handler(async () => {
  const { resolveTenantStoreId } = await import("@/lib/tenant.server");
  const storeId = await resolveTenantStoreId();
  if (!storeId) return [];

  const cacheKey = "public_pixels:" + storeId;
  return await getOrSetMicroCache(
    cacheKey,
    async () => {
      const supabase = getServerClient();

      // 1. Prioridade: Tabela moderna e centralizada store_pixel_configs
      const { data: pixelConfig } = await supabase
        .from("store_pixel_configs")
        .select("*")
        .eq("store_id", storeId)
        .maybeSingle();

      const results: Array<{
        provider:
          | "meta_pixel"
          | "google_analytics"
          | "google_ads"
          | "tiktok_pixel"
          | "gtm"
          | "google_site_verification"
          | "meta_domain_verification";
        pixelId?: string | null;
        measurementId?: string | null;
        conversionId?: string | null;
        conversionLabel?: string | null;
        verificationCode?: string | null;
      }> = [];

      if (pixelConfig) {
        const cfg = pixelConfig as Record<string, any>;
        if (cfg.meta_pixel_id) {
          results.push({
            provider: "meta_pixel",
            pixelId: cfg.meta_pixel_id,
          });
        }
        const gaMeasurementId = cfg.ga4_measurement_id || cfg.google_analytics_id || null;
        if (gaMeasurementId) {
          results.push({
            provider: "google_analytics",
            measurementId: gaMeasurementId,
          });
        }
        if (cfg.google_ads_id) {
          let cleanConversionId = String(cfg.google_ads_id);
          try {
            if (cleanConversionId.startsWith("{")) {
              cleanConversionId = JSON.parse(cleanConversionId).conversion_id || "";
            }
          } catch (err) {
      console.warn("[integrations.functions] non-blocking operation failed:", err);
    }
          if (cleanConversionId) {
            results.push({
              provider: "google_ads",
              conversionId: cleanConversionId,
              conversionLabel: cfg.google_ads_conversion_label || null,
            });
          }
        }
        if (cfg.tiktok_pixel_id) {
          results.push({
            provider: "tiktok_pixel",
            pixelId: cfg.tiktok_pixel_id,
          });
        }
        if (cfg.gtm_id) {
          results.push({
            provider: "gtm",
            pixelId: cfg.gtm_id,
          });
        }
        if (cfg.google_site_verification) {
          results.push({
            provider: "google_site_verification",
            verificationCode: cfg.google_site_verification,
          });
        }
        if (cfg.meta_domain_verification) {
          results.push({
            provider: "meta_domain_verification",
            verificationCode: cfg.meta_domain_verification,
          });
        }

        if (results.length > 0) {
          return results;
        }
      }

      // 2. Sincronização canônica e fallback com integration_credentials
      const { data: credentials, error } = await supabase
        .from("integration_credentials")
        .select("provider, token_payload")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .in("provider", ["meta_pixel", "google_analytics", "google_ads", "tiktok_pixel"]);

      if (error || !credentials) return results;

      for (const c of credentials) {
        if (c.provider === "meta_pixel" && c.token_payload?.pixel_id) {
          if (!results.some((r) => r.provider === "meta_pixel")) {
            results.push({ provider: "meta_pixel", pixelId: c.token_payload.pixel_id });
          }
        }
        if (c.provider === "google_analytics" && c.token_payload?.measurement_id) {
          if (!results.some((r) => r.provider === "google_analytics")) {
            results.push({
              provider: "google_analytics",
              measurementId: c.token_payload.measurement_id,
            });
          }
        }
        if (c.provider === "google_ads" && c.token_payload?.conversion_id) {
          if (!results.some((r) => r.provider === "google_ads")) {
            results.push({ provider: "google_ads", conversionId: c.token_payload.conversion_id });
          }
        }
        if (c.provider === "tiktok_pixel" && c.token_payload?.pixel_id) {
          if (!results.some((r) => r.provider === "tiktok_pixel")) {
            results.push({ provider: "tiktok_pixel", pixelId: c.token_payload.pixel_id });
          }
        }
      }

      return results;
    },
    60_000,
  );
});

/**
 * Saves or updates a credential.
 * The payload is securely stored in JSONB and will only be read by the server
 * when calling the external API.
 */
export const saveIntegrationCredential = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.string().min(2),
      tokenPayload: z.record(z.any()),
      isActive: z.boolean().default(true),
    }),
  )
  .handler(async ({ data: { provider, tokenPayload, isActive } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    if (!isActive && Object.keys(tokenPayload).length === 0) {
      const { data: updated, error: toggleErr } = await supabase
        .from("integration_credentials")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("store_id", identity.store_id)
        .eq("provider", provider)
        .select("id")
        .maybeSingle();

      if (toggleErr) throw new Error("Erro ao desativar integração: " + toggleErr.message);
      if (updated?.id) {
        await logAuditAction(
          identity,
          "UPDATED_INTEGRATION_CREDENTIAL",
          "integration_credentials",
          updated.id,
          { provider, isActive: false },
        );
        return { status: "success", recordId: updated.id };
      }
      return { status: "success", recordId: null };
    }

    if (isActive) {
      const hasKeys = Object.keys(tokenPayload).length > 0;
      const allValid = Object.values(tokenPayload).every(
        (val) => typeof val === "string" && val.trim() !== "",
      );
      if (!hasKeys || !allValid) {
        throw new Error("Integração não pode ser ativada sem as chaves de API/Tokens válidos.");
      }
    }

    const isWhatsAppCloud = provider === "whatsapp_cloud_api";
    const isInfotravel = provider === "infotravel";
    const publicKeysByProvider: Record<string, string[]> = {
      meta_pixel: ["pixel_id", "page_id", "ad_account_id", "catalog_id"],
      meta_ads: ["account_id", "account_name", "pixel_id", "page_id", "catalog_id"],
      google_analytics: ["measurement_id"],
      google_ads: ["conversion_id", "customer_id", "account_name"],
      tiktok_pixel: ["pixel_id"],
      asaas: ["environment", "webhook_url"],
      mercadopago: ["public_key", "environment"],
      stripe: ["publishable_key", "environment"],
      pagar_me: ["public_key", "environment"],
      paypal: ["environment"],
      melhor_envio: ["environment", "postal_code_origin"],
      bling_erp: ["environment"],
      tiny_erp: ["environment"],
    };
    const providerPublicKeys = publicKeysByProvider[provider] || [];
    const publicMetadata =
      providerPublicKeys.length > 0
        ? Object.fromEntries(
            Object.entries(tokenPayload).filter(([key]) => providerPublicKeys.includes(key)),
          )
        : isWhatsAppCloud
          ? Object.fromEntries(
              Object.entries(tokenPayload).filter(([key]) =>
                ["phone_number_id", "business_account_id", "waba_id"].includes(key),
              ),
            )
          : isInfotravel
            ? Object.fromEntries(
                Object.entries(tokenPayload).filter(([key]) =>
                  [
                    "base_url",
                    "auth",
                    "api_key_header",
                    "search_hotels_path",
                    "search_flights_path",
                    "search_transfers_path",
                    "search_activities_path",
                    "import_booking_path",
                    "create_booking_path",
                    "run_periodic_sync_path",
                    "test_connection_path",
                  ].includes(key),
                ),
              )
            : {};
    const secretPayload =
      providerPublicKeys.length > 0
        ? Object.fromEntries(
            Object.entries(tokenPayload).filter(([key]) => !providerPublicKeys.includes(key)),
          )
        : isWhatsAppCloud
          ? Object.fromEntries(
              Object.entries(tokenPayload).filter(
                ([key]) => !Object.keys(publicMetadata).includes(key),
              ),
            )
          : isInfotravel
            ? Object.fromEntries(
                Object.entries(tokenPayload).filter(
                  ([key]) => !Object.keys(publicMetadata).includes(key),
                ),
              )
            : tokenPayload;

    const { data: record, error } = await supabase
      .from("integration_credentials")
      .upsert(
        {
          store_id: identity.store_id,
          provider,
          token_payload: publicMetadata,
          public_metadata: publicMetadata,
          secret_payload_encrypted:
            Object.keys(secretPayload).length > 0
              ? encryptSecret(JSON.stringify(secretPayload))
              : null,
          is_active: isActive,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id, provider" },
      )
      .select("id")
      .single();

    if (error) {
      throw new Error("Erro ao salvar credencial: " + error.message);
    }

    // Audit Log (do NOT log the tokenPayload for security reasons)
    await logAuditAction(
      identity,
      "UPDATED_INTEGRATION_CREDENTIAL",
      "integration_credentials",
      record.id,
      {
        provider,
        isActive,
      },
    );

    return { status: "success", recordId: record.id };
  });

/**
 * Removes a credential entirely.
 */
export const deleteIntegrationCredential = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.string().min(2),
    }),
  )
  .handler(async ({ data: { provider } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    const { error } = await supabase
      .from("integration_credentials")
      .delete()
      .eq("store_id", identity.store_id)
      .eq("provider", provider);

    if (error) throw new Error("Erro ao remover integração: " + error.message);

    await logAuditAction(
      identity,
      "DELETED_INTEGRATION_CREDENTIAL",
      "integration_credentials",
      null,
      {
        provider,
      },
    );

    return { status: "success" };
  });

import { getPublicApiGovernanceSettings } from "./public-apis.functions";

/**
 * Retorna a configuração pública do provedor de mapas (OpenStreetMap, Mapbox, Google Maps).
 * Padrão: OpenStreetMap ativo como open source fallback, a menos que o admin tenha configurado
 * e ativado outro provedor ou desativado o serviço de mapas.
 */
export const getPublicMapConfig = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();

  // 1. Verificar Governança Global das APIs Públicas (Admin Master)
  try {
    const gov = await getPublicApiGovernanceSettings();
    if (gov && !gov.isMapServiceActive) {
      return {
        isActive: false,
        provider: "none",
        message: "Serviço de mapas desativado nas configurações do sistema.",
      };
    }

    if (gov && gov.defaultMapProvider) {
      return {
        isActive: true,
        provider: gov.defaultMapProvider,
        apiKey: null,
        customTileUrl: null,
        message: null,
      };
    }
  } catch (err) {
    console.warn(
      "[map-config] Falha ao consultar governança global, usando fallback defensivo:",
      err,
    );
  }

  // 2. Fallback de credenciais legadas
  try {
    const { data: record } = await supabase
      .from("integration_credentials")
      .select("is_active, token_payload")
      .eq("provider", "map_service")
      .maybeSingle();

    if (record) {
      if (!record.is_active) {
        return {
          isActive: false,
          provider: "none",
          message: "Serviço de mapas desativado nas configurações do sistema.",
        };
      }
      const payload = (record.token_payload as any) || {};
      return {
        isActive: true,
        provider: payload.provider || "osm_standard",
        apiKey: payload.api_key || null,
        customTileUrl: payload.custom_tile_url || null,
        message: null,
      };
    }
  } catch {
    // Ignora erro
  }

  // 3. Fallback padrão canônico: OpenStreetMap ativo e limpo (sem watermarks)
  return {
    isActive: true,
    provider: "osm_standard",
    apiKey: null,
    customTileUrl: null,
    message: null,
  };
});

// ============================================================================
// TESTES DE CONEXÃO REAL & DISPAROS ATIVOS (ZERO MOCKS)
// ============================================================================

/**
 * Valida a conexão ativa com a WhatsApp Cloud API da Meta.
 */
export const testWhatsAppCloudConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      phoneNumberId: z.string().optional().default(""),
      accessToken: z.string().optional().default(""),
      recipientPhone: z.string().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    let phoneNumberId = data.phoneNumberId.trim();
    let accessToken = data.accessToken.trim();
    if ((!phoneNumberId || !accessToken) && identity.store_id) {
      const saved = await getActiveIntegrationPayload(identity.store_id, "whatsapp_cloud_api");
      phoneNumberId = phoneNumberId || saved?.phone_number_id || "";
      accessToken = accessToken || saved?.access_token || "";
    }

    if (phoneNumberId.length < 5 || accessToken.length < 10) {
      return {
        success: false,
        message: "Phone Number ID e Access Token são obrigatórios para testar o WhatsApp Cloud.",
      };
    }

    try {
      // 1. Validação da conta e número na Meta Graph API
      const metaUrl = `https://graph.facebook.com/v20.0/${phoneNumberId}?fields=id,verified_name,display_phone_number,quality_rating`;
      const verifyRes = await fetch(metaUrl, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!verifyRes.ok) {
        const errJson = await verifyRes.json().catch(() => ({}));
        const errMsg = errJson?.error?.message || `HTTP ${verifyRes.status}`;
        return {
          success: false,
          message: `Falha na autenticação da Meta: ${errMsg}`,
        };
      }

      const metaData = await verifyRes.json();

      // 2. Se telefone de destinatário fornecido, tenta disparo de mensagem de teste
      let messageSent = false;
      if (data.recipientPhone) {
        const cleanPhone = data.recipientPhone.replace(/\D/g, "");
        const sendUrl = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
        const sendRes = await fetch(sendUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "text",
            text: {
              body: " [Waesy Platform] Conexão com o WhatsApp Cloud API verificada com sucesso!",
            },
          }),
          signal: AbortSignal.timeout(10000),
        });

        messageSent = sendRes.ok;
      }

      return {
        success: true,
        message: `WhatsApp conectado com sucesso! Número verificado: ${metaData.display_phone_number || metaData.id} (${metaData.verified_name || "Conta Comercial"}).`,
        details: {
          verifiedName: metaData.verified_name,
          displayPhoneNumber: metaData.display_phone_number,
          qualityRating: metaData.quality_rating,
          testMessageSent: messageSent,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Erro de comunicação com a Meta Graph API: ${err?.message || "Timeout"}`,
      };
    }
  });

/**
 * Valida o token e ambiente da API do Melhor Envio.
 */
export const testMelhorEnvioConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      apiToken: z.string().optional().default(""),
      environment: z.enum(["sandbox", "production"]).default("production"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    let apiToken = data.apiToken.trim();
    let environment = data.environment;
    if (!apiToken && identity.store_id) {
      const saved = await getActiveIntegrationPayload(identity.store_id, "melhor_envio");
      apiToken = saved?.api_token || saved?.access_token || "";
      if (saved?.environment === "sandbox" || saved?.environment === "production") {
        environment = saved.environment;
      }
    }

    if (apiToken.length < 10) {
      return {
        success: false,
        message: "Token de API do Melhor Envio é obrigatório para realizar o teste.",
      };
    }

    const baseUrl =
      environment === "sandbox"
        ? "https://sandbox.melhorenvio.com.br/api/v2/me"
        : "https://melhorenvio.com.br/api/v2/me";

    try {
      const res = await fetch(baseUrl, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiToken.replace(/^Bearer\s+/i, "")}`,
          "User-Agent": "Waesy Platform (contato@waesy.com)",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        return {
          success: false,
          message: `Token inválido ou expirado (Melhor Envio HTTP ${res.status}).`,
        };
      }

      const me = await res.json();
      return {
        success: true,
        message: `Melhor Envio conectado! Conta: ${me.firstname || ""} ${me.lastname || ""} (${me.email || "OK"}).`,
        details: {
          name: `${me.firstname || ""} ${me.lastname || ""}`.trim(),
          email: me.email,
          balance: me.balance,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Erro ao conectar ao Melhor Envio: ${err?.message || "Timeout de rede"}`,
      };
    }
  });

/**
 * Valida credenciais de ERPs parceiros (Bling v3 ou Tiny v2).
 */
export const testErpConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.enum(["bling", "tiny"]),
      apiKey: z.string().optional().default(""),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    let apiKey = data.apiKey.trim();
    if (!apiKey && identity.store_id) {
      const providerKey = data.provider === "bling" ? "bling_erp" : "tiny_erp";
      const saved =
        (await getActiveIntegrationPayload(identity.store_id, providerKey)) ||
        (await getActiveIntegrationPayload(identity.store_id, data.provider));
      apiKey = saved?.api_key || saved?.access_token || "";
    }

    if (apiKey.length < 5) {
      return {
        success: false,
        message: "Chave de API / Token do ERP é obrigatória para realizar o teste.",
      };
    }

    try {
      if (data.provider === "bling") {
        const res = await fetch("https://api.bling.com.br/v3/situacoes/modulos", {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(10000),
        });

        if (res.status === 401 || res.status === 403) {
          return {
            success: false,
            message: "Token de API do Bling v3 inválido ou sem permissões suficientes.",
          };
        }

        return {
          success: res.ok,
          message: res.ok
            ? "Conexão com Bling ERP v3 validada com sucesso!"
            : `Bling retornou status ${res.status}.`,
        };
      } else {
        // Tiny ERP v2
        const res = await fetch("https://api.tiny.com.br/api2/info.php", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: apiKey, formato: "json" }),
          signal: AbortSignal.timeout(10000),
        });

        const json = await res.json().catch(() => ({}));
        const status = json?.retorno?.status;
        if (status === "Erro") {
          const errDesc = json?.retorno?.erros?.[0]?.erro || "Token inválido";
          return { success: false, message: `Tiny ERP rejeitou a credencial: ${errDesc}` };
        }

        return { success: true, message: "Conexão com Tiny ERP validada com sucesso!" };
      }
    } catch (err: any) {
      return {
        success: false,
        message: `Erro ao conectar com ${data.provider.toUpperCase()}: ${err?.message || "Timeout"}`,
      };
    }
  });

/**
 * Dispara uma notificação ativa para cliente ou lojista via WhatsApp Cloud API.
 */
export async function sendWhatsAppNotification(params: {
  storeId: string;
  recipientPhone: string;
  messageText: string;
  threadId?: string;
  idempotencyKey?: string;
}): Promise<{ sent: boolean; reason?: string; externalMessageId?: string }> {
  const idempotencyKey = params.idempotencyKey?.trim() || randomUUID();
  let outboxId: string | null = null;
  try {
    const creds = await getActiveIntegrationPayload(params.storeId, "whatsapp_cloud_api");
    if (!creds || !creds.phone_number_id || !creds.access_token) {
      return { sent: false, reason: "WhatsApp Cloud API não configurada para esta loja." };
    }

    const cleanPhone = params.recipientPhone.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      return { sent: false, reason: "Número de telefone destinatário inválido." };
    }

    const db = getServerClient();
    const { data: existingOutbox, error: existingOutboxError } = await db
      .from("whatsapp_outbox")
      .select("id, status, external_message_id")
      .eq("store_id", params.storeId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existingOutboxError)
      return {
        sent: false,
        reason: `Outbox WhatsApp indisponível: ${existingOutboxError.message}`,
      };
    if (existingOutbox?.status === "sent" || existingOutbox?.status === "accepted") {
      return { sent: true, externalMessageId: existingOutbox.external_message_id || undefined };
    }

    const { data: outboxRow, error: outboxError } = await db
      .from("whatsapp_outbox")
      .upsert(
        {
          store_id: params.storeId,
          thread_id: params.threadId || null,
          provider: "whatsapp_cloud_api",
          idempotency_key: idempotencyKey,
          recipient_phone: cleanPhone,
          message_type: "text",
          payload: { text: params.messageText },
          status: "processing",
          attempts: 1,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,idempotency_key" },
      )
      .select("id, status, external_message_id")
      .single();
    if (outboxError)
      return { sent: false, reason: `Outbox WhatsApp indisponível: ${outboxError.message}` };
    outboxId = outboxRow?.id || null;

    const sendUrl = `https://graph.facebook.com/v20.0/${creds.phone_number_id}/messages`;
    const res = await fetch(sendUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "text",
        text: { body: params.messageText },
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      await getServerClient()
        .from("whatsapp_outbox")
        .update({
          status: "failed",
          last_error_code: errJson?.error?.code ? String(errJson.error.code) : `HTTP_${res.status}`,
          last_error_message: errJson?.error?.message || `HTTP ${res.status}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", outboxId);
      return { sent: false, reason: errJson?.error?.message || `HTTP ${res.status}` };
    }

    const responseJson = await res.json().catch(() => ({}));
    const externalMessageId = responseJson?.messages?.[0]?.id
      ? String(responseJson.messages[0].id)
      : undefined;
    await db
      .from("whatsapp_outbox")
      .update({
        status: externalMessageId ? "accepted" : "sent",
        external_message_id: externalMessageId || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", outboxId);
    if (externalMessageId) {
      await db.from("whatsapp_delivery_events").upsert(
        {
          store_id: params.storeId,
          phone_number_id: String(creds.phone_number_id),
          external_message_id: externalMessageId,
          delivery_status: "accepted",
          recipient_phone: cleanPhone,
          payload: responseJson,
          occurred_at: new Date().toISOString(),
        },
        { onConflict: "store_id,external_message_id,delivery_status" },
      );
      if (params.threadId) {
        await db.from("chat_messages").insert({
          thread_id: params.threadId,
          message: params.messageText,
          message_type: "text",
          is_staff_reply: true,
          channel: "whatsapp",
          external_message_id: externalMessageId,
          delivery_status: "accepted",
          sent_at: new Date().toISOString(),
          payload: {
            channel: "whatsapp",
            provider: "whatsapp_cloud_api",
            to: cleanPhone,
            message_id: externalMessageId,
          },
        });
      }
    }
    return { sent: true, externalMessageId };
  } catch (err: any) {
    if (outboxId) {
      try {
        await getServerClient()
          .from("whatsapp_outbox")
          .update({
            status: "failed",
            last_error_message: err?.message || "Erro desconhecido",
            updated_at: new Date().toISOString(),
          })
          .eq("id", outboxId);
      } catch {
        // A falha original continua sendo retornada; o erro de auditoria não a mascara.
      }
    }
    console.warn("[whatsapp-notification] Falha ao enviar notificação WhatsApp:", err?.message);
    return { sent: false, reason: err?.message || "Erro desconhecido" };
  }
}

/**
 * Valida a conexão ativa com Gateways de Pagamento (Asaas, Mercado Pago, Stripe, Pagar.me).
 * Executa chamadas HTTP reais diretamente nas APIs oficiais dos provedores (Zero Mocks).
 */
export const testPaymentGatewayConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.enum(["asaas", "mercadopago", "stripe", "pagar_me", "paypal"]),
      apiKey: z.string().optional().default(""),
      secretKey: z.string().optional(),
      environment: z.enum(["sandbox", "production", "live"]).default("production"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    let apiKey = data.apiKey.trim();
    let secretKey = data.secretKey?.trim() || "";
    let environment = data.environment;
    if ((!apiKey || (data.provider === "paypal" && !secretKey)) && identity.store_id) {
      const saved = await getActiveIntegrationPayload(identity.store_id, data.provider);
      apiKey = apiKey || saved?.api_key || saved?.access_token || saved?.secret_key || saved?.client_id || "";
      secretKey = secretKey || saved?.client_secret || "";
      if (saved?.environment === "sandbox" || saved?.environment === "production" || saved?.environment === "live") {
        environment = saved.environment;
      }
    }

    if (apiKey.length < 5) {
      return {
        success: false,
        message: "Chave de API / Token do Gateway é obrigatória para realizar o teste.",
      };
    }

    try {
      if (data.provider === "asaas") {
        const baseUrl =
          environment === "sandbox"
            ? "https://sandbox.asaas.com/api/v3/myAccount"
            : "https://api.asaas.com/v3/myAccount";

        const res = await fetch(baseUrl, {
          method: "GET",
          headers: {
            access_token: apiKey,
            "Content-Type": "application/json",
            "User-Agent": "Waesy Platform (contato@waesy.com)",
          },
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = errData?.errors?.[0]?.description || `HTTP ${res.status}`;
          return {
            success: false,
            message: `Falha na autenticação do Asaas (${environment}): ${errMsg}`,
          };
        }

        const account = await res.json();
        return {
          success: true,
          message: `Conexão com Asaas validada com sucesso! Conta: ${account.name || account.tradingName || "Conta Comercial"} (${account.email || "Ativa"}).`,
          details: {
            name: account.name || account.tradingName,
            email: account.email,
            cpfCnpj: account.cpfCnpj,
            environment,
          },
        };
      }

      if (data.provider === "mercadopago") {
        const res = await fetch("https://api.mercadopago.com/users/me", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          return {
            success: false,
            message: `Mercado Pago rejeitou o Access Token: ${errData?.message || `HTTP ${res.status}`}`,
          };
        }

        const mpUser = await res.json();
        return {
          success: true,
          message: `Conexão Mercado Pago validada com sucesso! Vendedor: ${mpUser.nickname || mpUser.first_name || "Conta"} (${mpUser.site_id || "MLB"}).`,
          details: {
            nickname: mpUser.nickname,
            email: mpUser.email,
            country: mpUser.site_id,
          },
        };
      }

      if (data.provider === "stripe") {
        const res = await fetch("https://api.stripe.com/v1/account", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          return {
            success: false,
            message: `Stripe rejeitou a chave secreta: ${errData?.error?.message || `HTTP ${res.status}`}`,
          };
        }

        const stripeAccount = await res.json();
        return {
          success: true,
          message: `Conexão Stripe validada com sucesso! Conta ID: ${stripeAccount.id} (${stripeAccount.country || "Global"}).`,
          details: {
            accountId: stripeAccount.id,
            country: stripeAccount.country,
            chargesEnabled: stripeAccount.charges_enabled,
          },
        };
      }

      if (data.provider === "pagar_me") {
        // Pagar.me v5 utiliza Basic Auth com a Secret Key como usuário e senha em branco
        const basicAuth = Buffer.from(`${apiKey}:`).toString("base64");
        const res = await fetch("https://api.pagar.me/core/v5/orders?page=1&size=1", {
          method: "GET",
          headers: {
            Authorization: `Basic ${basicAuth}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(10000),
        });

        if (res.status === 401 || res.status === 403 || !res.ok) {
          return {
            success: false,
            message:
              res.status === 401 || res.status === 403
                ? "Chave de API do Pagar.me inválida ou não autorizada."
                : `Pagar.me retornou status HTTP ${res.status} ao validar credencial.`,
          };
        }

        return {
          success: true,
          message: "Conexão com Pagar.me validada com sucesso!",
          details: {
            status: res.status,
            authenticated: true,
          },
        };
      }

      if (data.provider === "paypal") {
        const isSandbox = environment === "sandbox";
        const tokenUrl = isSandbox
          ? "https://api-m.sandbox.paypal.com/v1/oauth2/token"
          : "https://api-m.paypal.com/v1/oauth2/token";

        const clientId = apiKey;
        const clientSecret = secretKey;

        // If clientSecret is provided, do client_credentials OAuth flow
        if (clientSecret) {
          const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
          const res = await fetch(tokenUrl, {
            method: "POST",
            headers: {
              Authorization: `Basic ${authHeader}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: "grant_type=client_credentials",
            signal: AbortSignal.timeout(10000),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            return {
              success: false,
              message: `PayPal rejeitou as credenciais (${environment}): ${errData?.error_description || errData?.error || `HTTP ${res.status}`}`,
            };
          }

          const tokenData = await res.json();
          return {
            success: true,
            message: `Conexão PayPal validada com sucesso! Token OAuth2 ativo (${tokenData.token_type || "Bearer"}, expira em ${tokenData.expires_in}s).`,
            details: {
              environment: data.environment,
              appId: tokenData.app_id,
            },
          };
        } else {
          // If only apiKey is provided, verify it as an existing bearer token
          const userUrl = isSandbox
            ? "https://api-m.sandbox.paypal.com/v1/identity/oauth2/userinfo?schema=paypalv1.1"
            : "https://api-m.paypal.com/v1/identity/oauth2/userinfo?schema=paypalv1.1";

          const res = await fetch(userUrl, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${clientId}`,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(10000),
          });

          if (!res.ok) {
            return {
              success: false,
              message: "PayPal: forneça Client ID e Secret Key para autenticação OAuth2 completa.",
            };
          }

          return {
            success: true,
            message: "Conexão PayPal validada com sucesso via Bearer Token!",
          };
        }
      }

      return {
        success: false,
        message: "Provedor de pagamento não suportado para teste automático.",
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Erro de comunicação com o gateway ${data.provider}: ${err?.message || "Timeout de conexão"}`,
      };
    }
  });
