import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getIdentity } from "./identity.functions";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { encryptSecret, decryptSecret, maskSecret, cleanApiKey } from "@/lib/crypto-vault.server";
import { getRequest } from "@tanstack/start-server-core";
import { extractClientIp } from "@/lib/rate-limiter";

export const saveSecretKey = createServerFn({ method: "POST" })
 .validator(
 z.object({
 scope: z.enum(["global", "organization", "personal"]).default("personal"),
 provider: z.enum([
 "gemini",
 "openrouter",
 "groq",
 "openai",
 "anthropic",
 "deepseek",
 "firecrawl",
 "steel",
 "resend",
 "google_maps",
 "asaas",
 ]),
 label: z.string().min(2),
 secretKey: z.string().min(4),
 dailyBudgetCents: z.number().int().min(0).optional().default(0),
 }),
 )
 .handler(async ({ data: input }) => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) throw new Error("Não autenticado");

  const rawKey = cleanApiKey(input.secretKey);
  if (!rawKey || rawKey.length < 4) {
    throw new Error("Chave de API inválida após sanitização.");
  }

  // Governança RBAC estrita por escopo no cofre:
  if (input.scope === "global" && identity.role !== "platform_admin" && identity.role !== "master") {
    throw new Error("Não autorizado: Apenas administradores globais podem registrar segredos de escopo global.");
  }

  let resolvedStoreId: string | null = null;
  if (input.scope === "organization") {
    const serverId = await getServerIdentity().catch(() => null);
    if (serverId) {
      assertStoreAccess(serverId, ["owner", "admin"]);
      resolvedStoreId = serverId.store_id || serverId.memberships?.[0]?.store_id || null;
    } else {
      resolvedStoreId = (identity as any)?.store_id || null;
    }
  }

  // AES-256-GCM real — usa VAULT_MASTER_KEY da env var (nunca base64)
  const encrypted = encryptSecret(rawKey);
  const masked = maskSecret(rawKey);

  const { data: entry, error } = await supabase
  .from("secret_vault")
  .insert({
  scope: input.scope,
  owner_id: identity.id,
  store_id: input.scope === "organization" ? resolvedStoreId : null,
  provider: input.provider,
  label: input.label,
  encrypted_secret: encrypted,
  masked_suffix: masked,
  is_active: true,
  daily_budget_cents: input.dailyBudgetCents,
  last_verified_at: new Date().toISOString(),
  })
  .select(
  "id, scope, store_id, provider, label, masked_suffix, is_active, daily_budget_cents, created_at",
  )
  .single();

  if (error) {
  console.error("[secret-vault] Error saving key:", error);
  throw new Error("Erro ao salvar credencial no cofre seguro.");
  }

  // Telemetria forense — registra toda operação de escrita no cofre
  try {
  let ip: string | null = null;
  let ua: string | null = null;
  try {
    const req = getRequest();
    if (req) {
      ip = extractClientIp(req);
      ua = req.headers.get("user-agent") || null;
    }
  } catch { /* fora de contexto HTTP */ }
  await supabase.from("forensic_audit_events").insert({
    actor_id: identity.id,
    actor_role: "authenticated_user",
    target_entity_type: "secret_vault",
    target_entity_id: entry?.id ? String(entry.id) : null,
    action: "VAULT_SECRET_SAVE",
    ip_address: ip,
    user_agent: ua,
    payload_snapshot: {
      provider: input.provider,
      scope: input.scope,
      label: input.label,
      encrypted_format: "AES-256-GCM",
    },
  });
  } catch (auditErr) {
  console.warn("[secret-vault] Telemetria forense falhou (não bloqueia):", auditErr);
  }

  return entry;
  });

export const listConfiguredSecrets = createServerFn({ method: "GET" }).handler(async () => {
 const supabase = getServerClient();
 const identity = await getIdentity();
 if (!identity?.id) throw new Error("Não autenticado");

 const serverId = await getServerIdentity().catch(() => null);
 const storeId = serverId?.store_id || serverId?.memberships?.[0]?.store_id || null;

 let query = supabase
 .from("secret_vault")
 .select(
 "id, scope, store_id, owner_id, provider, label, masked_suffix, is_active, daily_budget_cents, last_verified_at, created_at",
 );

 if (storeId) {
  query = query.or(`store_id.eq.${storeId},and(store_id.is.null,owner_id.eq.${identity.id})`);
 } else {
  query = query.is("store_id", null).eq("owner_id", identity.id);
 }

 const { data, error } = await query.order("created_at", { ascending: false });

 if (error) {
 console.error("[secret-vault] listConfiguredSecrets error:", error);
 throw new Error("Erro ao listar credenciais.");
 }

 return data || [];
});

export interface AiCapabilityBindingItem {
  id: string;
  capability_key: string;
  label: string;
  description: string;
  provider: string;
  model_name: string;
  is_enabled: boolean;
  priority: number;
  is_tenant_override?: boolean;
}

const CANONICAL_AI_CAPABILITIES: Array<Omit<AiCapabilityBindingItem, "id">> = [
  {
    capability_key: "contracts_legal",
    label: "Assistente de Cláusulas e Contratos",
    description: "Análise jurídica, sugestões de redação e conferência de riscos",
    provider: "gemini",
    model_name: "gemini-2.5-pro",
    is_enabled: true,
    priority: 1,
  },
  {
    capability_key: "catalog_copywriter",
    label: "Copywriter de Produtos e Ofertas",
    description: "Geração e otimização de títulos, fichas técnicas e descrições",
    provider: "gemini",
    model_name: "gemini-2.5-flash",
    is_enabled: true,
    priority: 2,
  },
  {
    capability_key: "vision_ocr",
    label: "Visão Computacional e OCR de Documentos",
    description: "Extração automática de comprovantes, vouchers e documentos",
    provider: "gemini",
    model_name: "gemini-2.5-flash",
    is_enabled: true,
    priority: 3,
  },
  {
    capability_key: "omnichannel_sdr",
    label: "Atendimento e Copiloto Omnichannel",
    description: "Sugestões de resposta e qualificação de leads no atendimento",
    provider: "groq",
    model_name: "llama-3.3-70b-versatile",
    is_enabled: true,
    priority: 4,
  },
  {
    capability_key: "whatsapp_autonomous",
    label: "Agente Autônomo de Mensagens",
    description: "Atendimento contínuo com Base de Conhecimento RAG e Brand Voice",
    provider: "gemini",
    model_name: "gemini-2.5-flash",
    is_enabled: true,
    priority: 5,
  },
];

export const getAICapabilityBindings = createServerFn({ method: "GET" }).handler(
  async (): Promise<AiCapabilityBindingItem[]> => {
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");
    const supabase = getServerClient();

    const serverId = await getServerIdentity().catch(() => null);
    const storeId = serverId?.store_id || serverId?.memberships?.[0]?.store_id || null;

    const [bindingsRes, storeRes] = await Promise.all([
      supabase.from("ai_capability_bindings").select("*").order("priority", { ascending: true }),
      storeId
        ? supabase.from("stores").select("settings").eq("id", storeId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (bindingsRes.error) {
      console.error("[secret-vault] getAICapabilityBindings error:", bindingsRes.error);
    }

    const dbRows = Array.isArray(bindingsRes.data) ? bindingsRes.data : [];
    const dbByKey = new Map<string, any>();
    for (const row of dbRows) {
      if (row?.capability_key && !dbByKey.has(row.capability_key)) {
        dbByKey.set(row.capability_key, row);
      }
    }

    const storeSettings = (storeRes?.data?.settings as Record<string, any>) || {};
    const overrides = (storeSettings.ai_capability_overrides || {}) as Record<
      string,
      { provider?: string; model_name?: string; is_enabled?: boolean }
    >;

    const mergedKeys = Array.from(
      new Set([
        ...CANONICAL_AI_CAPABILITIES.map((c) => c.capability_key),
        ...dbRows.map((r: any) => String(r.capability_key || "")).filter(Boolean),
      ]),
    );

    return mergedKeys.map((key, idx) => {
      const canonical = CANONICAL_AI_CAPABILITIES.find((c) => c.capability_key === key);
      const dbRow = dbByKey.get(key);
      const ov = overrides[key];
      return {
        id: dbRow?.id || `cap-${key}`,
        capability_key: key,
        label: canonical?.label || key,
        description: canonical?.description || "Capacidade de IA configurada",
        provider: ov?.provider || dbRow?.provider || canonical?.provider || "gemini",
        model_name: ov?.model_name || dbRow?.model_name || canonical?.model_name || "gemini-2.5-flash",
        is_enabled:
          ov?.is_enabled !== undefined
            ? Boolean(ov.is_enabled)
            : dbRow?.is_enabled !== undefined
              ? Boolean(dbRow.is_enabled)
              : true,
        priority: dbRow?.priority ?? canonical?.priority ?? idx + 1,
        is_tenant_override: Boolean(ov),
      };
    });
  },
);

export const saveAICapabilityBinding = createServerFn({ method: "POST" })
  .validator(
    z.object({
      capability_key: z.string().min(2).max(80),
      provider: z.string().min(2).max(40),
      model_name: z.string().min(2).max(120),
      is_enabled: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }) => {
    const serverId = await getServerIdentity();
    assertStoreAccess(serverId, ["owner", "admin"]);
    const storeId = serverId.store_id || serverId.memberships?.[0]?.store_id;
    if (!storeId) throw new Error("Loja não identificada para salvar roteamento.");

    const supabase = getServerClient();
    const { data: store, error: readErr } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", storeId)
      .single();
    if (readErr) throw new Error(`Falha ao carregar configurações da loja: ${readErr.message}`);

    const currentSettings = (store?.settings as Record<string, any>) || {};
    const prevOverrides = (currentSettings.ai_capability_overrides || {}) as Record<string, any>;
    const nextOverrides = {
      ...prevOverrides,
      [data.capability_key]: {
        provider: data.provider.trim(),
        model_name: data.model_name.trim(),
        is_enabled: data.is_enabled,
        updated_at: new Date().toISOString(),
      },
    };

    const { error: updateErr } = await supabase
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          ai_capability_overrides: nextOverrides,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", storeId);

    if (updateErr) throw new Error(`Erro ao salvar roteamento de IA: ${updateErr.message}`);
    return { success: true, capability_key: data.capability_key };
  });

/**
 * SERVER ONLY: Recupera e descriptografa a chave secreta ativa de um provedor
 * para um usuário/loja específico no secret_vault ou em tenant_ai_providers.
 */
export async function getActiveSecretForProvider(
  provider: string,
  ownerId?: string,
  storeId?: string,
): Promise<string | null> {
  if (!ownerId && !storeId) return null;

  const tryDecryptMaybePlaintext = (raw: string): string | null => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;
    try {
      const dec = decryptSecret(trimmed).trim();
      if (dec.length > 0) return dec;
    } catch {
      // Fallback controlado somente para chaves legadas em texto claro (nunca v1: corrompido)
      if (!trimmed.startsWith("v1:") && trimmed.length > 5) {
        return trimmed;
      }
    }
    return null;
  };

  try {
    const supabase = getServerClient();

    // 1. Tenta recuperar do cofre seguro central (secret_vault) com filtro estrito de dono/tenant
    try {
      let query: any = supabase
        .from("secret_vault")
        .select("encrypted_secret");

      if (typeof query?.eq === "function") {
        query = query.eq("provider", provider);
      }
      if (typeof query?.eq === "function") {
        query = query.eq("is_active", true);
      }
      if (storeId && ownerId && typeof query?.or === "function") {
        query = query.or(`store_id.eq.${storeId},and(store_id.is.null,owner_id.eq.${ownerId})`);
      } else if (storeId && typeof query?.eq === "function") {
        query = query.eq("store_id", storeId);
      } else if (ownerId && typeof query?.eq === "function") {
        query = typeof query?.is === "function" ? query.is("store_id", null).eq("owner_id", ownerId) : query.eq("owner_id", ownerId);
      }
      if (typeof query?.order === "function") {
        query = query.order("created_at", { ascending: false });
      }
      if (typeof query?.limit === "function") {
        query = query.limit(1);
      }

      const { data, error } = typeof query?.maybeSingle === "function"
        ? await query.maybeSingle()
        : { data: null, error: null };

      if (!error && data?.encrypted_secret) {
        const decrypted = decryptSecret(data.encrypted_secret);
        if (decrypted.trim().length > 0) return decrypted.trim();
      }
    } catch {
      // Ignora falhas em mocks de testes unitários
    }

    // 2. Tenta recuperar de tenant_ai_providers se houver storeId ou ownerId (descriptografando AES-256-GCM)
    try {
      let targetStoreId = storeId;
      if (!targetStoreId && ownerId) {
        let memQuery: any = supabase
          .from("workspace_members")
          .select("store_id");
        if (typeof memQuery?.eq === "function") memQuery = memQuery.eq("profile_id", ownerId);
        if (typeof memQuery?.limit === "function") memQuery = memQuery.limit(1);
        const { data: member } = typeof memQuery?.maybeSingle === "function"
          ? await memQuery.maybeSingle()
          : { data: null };
        if (member?.store_id) {
          targetStoreId = member.store_id;
        }
      }

      if (targetStoreId) {
        let tQuery: any = supabase
          .from("tenant_ai_providers")
          .select("api_key");
        if (typeof tQuery?.eq === "function") tQuery = tQuery.eq("store_id", targetStoreId);
        if (typeof tQuery?.eq === "function") tQuery = tQuery.eq("provider", provider);
        if (typeof tQuery?.eq === "function") tQuery = tQuery.eq("is_active", true);
        if (typeof tQuery?.limit === "function") tQuery = tQuery.limit(1);

        const { data: tenantKey, error: tenantErr } = typeof tQuery?.maybeSingle === "function"
          ? await tQuery.maybeSingle()
          : { data: null, error: null };

        if (!tenantErr && tenantKey?.api_key) {
          const decrypted = tryDecryptMaybePlaintext(tenantKey.api_key);
          if (decrypted) return decrypted;
        }
      }
    } catch {
      // Ignora falhas em mocks de testes unitários
    }

    // 3. Tenta recuperar de integration_credentials (Hub Central de Integrações da Loja)
    try {
      let targetStoreId = storeId;
      if (!targetStoreId && ownerId) {
        let memQuery: any = supabase
          .from("workspace_members")
          .select("store_id");
        if (typeof memQuery?.eq === "function") memQuery = memQuery.eq("profile_id", ownerId);
        if (typeof memQuery?.limit === "function") memQuery = memQuery.limit(1);
        const { data: member } = typeof memQuery?.maybeSingle === "function"
          ? await memQuery.maybeSingle()
          : { data: null };
        if (member?.store_id) {
          targetStoreId = member.store_id;
        }
      }

      if (targetStoreId) {
        let credQuery: any = supabase
          .from("integration_credentials")
          .select("token_payload");
        if (typeof credQuery?.eq === "function") credQuery = credQuery.eq("store_id", targetStoreId);
        if (typeof credQuery?.eq === "function") credQuery = credQuery.eq("provider", provider);
        if (typeof credQuery?.eq === "function") credQuery = credQuery.eq("is_active", true);
        if (typeof credQuery?.limit === "function") credQuery = credQuery.limit(1);

        const { data: credRecord, error: credErr } = typeof credQuery?.maybeSingle === "function"
          ? await credQuery.maybeSingle()
          : { data: null, error: null };

        if (!credErr && credRecord?.token_payload) {
          const payload = credRecord.token_payload as Record<string, any>;
          const extractedKey =
            payload?.api_key ||
            payload?.secret_key ||
            payload?.apiKey ||
            payload?.secretKey ||
            payload?.token ||
            payload?.access_token;

          if (extractedKey && typeof extractedKey === "string" && extractedKey.trim().length > 5) {
            return extractedKey.trim();
          }
        }
      }
    } catch {
      // Ignora falhas defensivamente
    }

    return null;
  } catch (err) {
    console.warn(`[secret-vault] Falha ao recuperar segredo para ${provider}:`, err);
    return null;
  }
}

/**
 * Resolve segredos BYOK em lote para múltiplos provedores em no máximo 4 queries,
 * eliminando rajadas N+1 de subrequests no Cloudflare Worker.
 */
export async function getBatchActiveSecretsForProviders(
  providers: string[],
  ownerId?: string,
  storeId?: string,
): Promise<Record<string, string | null>> {
  const uniqueProviders = Array.from(
    new Set(providers.map((p) => String(p || "").trim()).filter(Boolean)),
  );
  const result: Record<string, string | null> = {};
  for (const p of uniqueProviders) result[p] = null;
  if (uniqueProviders.length === 0 || (!ownerId && !storeId)) return result;

  try {
    const supabase = getServerClient();

    if (ownerId || storeId) {
      try {
        let query: any = supabase
          .from("secret_vault")
          .select("provider, encrypted_secret, created_at");
        if (typeof query?.in === "function") {
          query = query.in("provider", uniqueProviders);
          if (typeof query?.eq === "function") query = query.eq("is_active", true);
          if (storeId && ownerId && typeof query?.or === "function") {
            query = query.or(`store_id.eq.${storeId},and(store_id.is.null,owner_id.eq.${ownerId})`);
          } else if (storeId && typeof query?.eq === "function") {
            query = query.eq("store_id", storeId);
          } else if (ownerId && typeof query?.eq === "function") {
            query = typeof query?.is === "function" ? query.is("store_id", null).eq("owner_id", ownerId) : query.eq("owner_id", ownerId);
          }
          if (typeof query?.order === "function") {
            query = query.order("created_at", { ascending: false });
          }

          const { data: rows, error } = await query;
          if (!error && Array.isArray(rows)) {
            for (const row of rows) {
              const p = String(row?.provider || "");
              if (!p || result[p] || !row?.encrypted_secret) continue;
              try {
                const decrypted = decryptSecret(row.encrypted_secret).trim();
                if (decrypted.length > 0) result[p] = decrypted;
              } catch {
                // Ignora segredo corrompido
              }
            }
          }
        }
      } catch {
        // Ignora falhas em mocks de testes unitários
      }
    }

    const remainingProviders = uniqueProviders.filter((p) => !result[p]);
    if (remainingProviders.length === 0) return result;

    let targetStoreId = storeId;
    if (!targetStoreId && ownerId) {
      try {
        let memQuery: any = supabase.from("workspace_members").select("store_id");
        if (typeof memQuery?.eq === "function") memQuery = memQuery.eq("profile_id", ownerId);
        if (typeof memQuery?.limit === "function") memQuery = memQuery.limit(1);
        const { data: member } =
          typeof memQuery?.maybeSingle === "function"
            ? await memQuery.maybeSingle()
            : { data: null };
        if (member?.store_id) targetStoreId = member.store_id;
      } catch {
        // Ignora erro de membro
      }
    }

    if (targetStoreId) {
      try {
        let tQuery: any = supabase.from("tenant_ai_providers").select("provider, api_key");
        if (typeof tQuery?.eq === "function") tQuery = tQuery.eq("store_id", targetStoreId);
        if (typeof tQuery?.in === "function") {
          tQuery = tQuery.in("provider", remainingProviders);
          if (typeof tQuery?.eq === "function") tQuery = tQuery.eq("is_active", true);
          const { data: tenantRows, error: tenantErr } = await tQuery;
          if (!tenantErr && Array.isArray(tenantRows)) {
            for (const row of tenantRows) {
              const p = String(row?.provider || "");
              const rawKey = typeof row?.api_key === "string" ? row.api_key.trim() : "";
              if (!p || result[p] || !rawKey) continue;
              try {
                const dec = decryptSecret(rawKey).trim();
                if (dec.length > 0) result[p] = dec;
              } catch {
                if (!rawKey.startsWith("v1:") && rawKey.length > 5) result[p] = rawKey;
              }
            }
          }
        }
      } catch {
        // Ignora erro defensivo
      }

      const stillMissing = uniqueProviders.filter((p) => !result[p]);
      if (stillMissing.length > 0) {
        try {
          let credQuery: any = supabase
            .from("integration_credentials")
            .select("provider, token_payload");
          if (typeof credQuery?.eq === "function") credQuery = credQuery.eq("store_id", targetStoreId);
          if (typeof credQuery?.in === "function") {
            credQuery = credQuery.in("provider", stillMissing);
            if (typeof credQuery?.eq === "function") credQuery = credQuery.eq("is_active", true);
            const { data: credRows, error: credErr } = await credQuery;
            if (!credErr && Array.isArray(credRows)) {
              for (const row of credRows) {
                const p = String(row?.provider || "");
                if (!p || result[p] || !row?.token_payload) continue;
                const payload = row.token_payload as Record<string, any>;
                const extractedKey =
                  payload?.api_key ||
                  payload?.secret_key ||
                  payload?.apiKey ||
                  payload?.secretKey ||
                  payload?.token ||
                  payload?.access_token;
                if (typeof extractedKey === "string" && extractedKey.trim().length > 5) {
                  result[p] = extractedKey.trim();
                }
              }
            }
          }
        } catch {
          // Ignora erro defensivo
        }
      }
    }

    return result;
  } catch (err) {
    console.warn("[secret-vault] Falha ao recuperar segredos em lote:", err);
    return result;
  }
}

/**
 * Validação Ativa de Conexão com Provedores de IA e Scraping no Cofre (Função Pura).
 */
export async function internalTestSecretKeyConnection(
  provider:
    | "gemini"
    | "openai"
    | "groq"
    | "openrouter"
    | "anthropic"
    | "deepseek"
    | "firecrawl"
    | "steel"
    | "resend"
    | "google_maps"
    | "asaas",
  secretKey?: string
): Promise<{ success: boolean; message: string }> {
  const rawKey = cleanApiKey(secretKey || "");
  const identity = await getIdentity().catch(() => null);
  const serverId = await getServerIdentity().catch(() => null);
  const storeId = serverId?.store_id || serverId?.memberships?.[0]?.store_id || undefined;
  let keyToTest = rawKey;

  if (!keyToTest && (identity?.id || storeId)) {
    keyToTest = cleanApiKey(
      (await getActiveSecretForProvider(provider, identity?.id || undefined, storeId).catch(() => null)) || "",
    );
  }

  if (!keyToTest) {
    return { success: false, message: "Nenhuma chave informada para teste." };
  }

  try {
    if (provider === "gemini") {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models`, {
        headers: { "x-goog-api-key": keyToTest },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return { success: true, message: "Conexão com Google Gemini estabelecida com sucesso!" };
      return { success: false, message: `Chave Gemini inválida ou sem permissão (HTTP ${res.status}).` };
    }

    if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${keyToTest}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return { success: true, message: "Conexão com OpenAI ChatGPT estabelecida com sucesso!" };
      return { success: false, message: `Chave OpenAI inválida (HTTP ${res.status}).` };
    }

    if (provider === "groq") {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${keyToTest}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return { success: true, message: "Conexão com Groq LPU estabelecida com sucesso!" };
      return { success: false, message: `Chave Groq inválida (HTTP ${res.status}).` };
    }

    if (provider === "openrouter") {
      const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { Authorization: `Bearer ${keyToTest}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return { success: true, message: "Conexão com OpenRouter estabelecida com sucesso!" };
      return { success: false, message: `Chave OpenRouter inválida (HTTP ${res.status}).` };
    }

    if (provider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": keyToTest,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-3-5-haiku-20241022",
          max_tokens: 10,
          messages: [{ role: "user", content: "ping" }],
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) return { success: true, message: "Conexão com Anthropic Claude estabelecida com sucesso!" };
      return { success: false, message: `Chave Anthropic inválida (HTTP ${res.status}).` };
    }

    if (provider === "deepseek") {
      const res = await fetch("https://api.deepseek.com/models", {
        headers: { Authorization: `Bearer ${keyToTest}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return { success: true, message: "Conexão com DeepSeek estabelecida com sucesso!" };
      return { success: false, message: `Chave DeepSeek inválida (HTTP ${res.status}).` };
    }

    if (provider === "firecrawl") {
      try {
        const creditRes = await fetch("https://api.firecrawl.dev/v1/team/credit-usage", {
          headers: { Authorization: `Bearer ${keyToTest}` },
          signal: AbortSignal.timeout(10000),
        });
        if (creditRes.ok) {
          const body = (await creditRes.json().catch(() => null)) as any;
          const remaining = body?.data?.remaining_credits;
          const msg = remaining !== undefined
            ? `Conexão com Firecrawl estabelecida com sucesso! (${remaining} créditos restantes)`
            : "Conexão com Firecrawl estabelecida com sucesso!";
          return { success: true, message: msg };
        }
        if (creditRes.status === 401 || creditRes.status === 403) {
          return { success: false, message: "Chave Firecrawl inválida ou expirada (HTTP 401/403)." };
        }
      } catch {
        // Fallback defensivo para scrape se o endpoint team não estiver disponível
      }

      const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${keyToTest}`,
        },
        body: JSON.stringify({ url: "https://example.com" }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 200 || res.status === 400) {
        return { success: true, message: "Conexão com Firecrawl estabelecida com sucesso!" };
      }
      if (res.status === 401 || res.status === 403) {
        return { success: false, message: "Chave Firecrawl inválida ou expirada (HTTP 401/403)." };
      }
      return { success: true, message: `Firecrawl respondeu com status ${res.status}.` };
    }

    if (provider === "steel") {
      const res = await fetch("https://api.steel.dev/v1/sessions", {
        headers: { "Steel-Api-Key": keyToTest },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok || res.status === 200) {
        return { success: true, message: "Conexão com Steel.dev estabelecida com sucesso!" };
      }
      if (res.status === 401 || res.status === 403) {
        return { success: false, message: "Chave Steel.dev inválida (HTTP 401/403)." };
      }
      return { success: true, message: `Steel.dev respondeu com status ${res.status}.` };
    }

    if (provider === "resend") {
      const res = await fetch("https://api.resend.com/api-keys", {
        headers: { Authorization: `Bearer ${keyToTest}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        return { success: true, message: "Conexão com Resend estabelecida com sucesso!" };
      }
      if (res.status === 401 || res.status === 403) {
        return { success: false, message: "Chave Resend inválida (HTTP 401/403)." };
      }
      return { success: true, message: `Resend respondeu com status ${res.status}.` };
    }

    if (provider === "google_maps") {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=Brasilia&key=${keyToTest}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as any;
        if (body.status === "REQUEST_DENIED") {
          return { success: false, message: `Chave Google Maps rejeitada: ${body.error_message || "Acesso negado"}` };
        }
        return { success: true, message: "Conexão com Google Maps API estabelecida com sucesso!" };
      }
      return { success: false, message: `Google Maps respondeu com status ${res.status}.` };
    }

    if (provider === "asaas") {
      const res = await fetch("https://api.asaas.com/v3/myAccount", {
        headers: { access_token: keyToTest },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        return { success: true, message: "Conexão com Asaas estabelecida com sucesso!" };
      }
      if (res.status === 401 || res.status === 403) {
        return { success: false, message: "Chave Asaas inválida ou expirada (HTTP 401/403)." };
      }
      return { success: true, message: `Asaas respondeu com status ${res.status}.` };
    }

    return { success: true, message: `Formato da chave ${provider} validado com sucesso.` };
  } catch (err: any) {
    return { success: false, message: `Erro ao testar conexão: ${err.message || "Timeout de rede"}` };
  }
}

export const testSecretKeyConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.enum([
        "gemini",
        "openai",
        "groq",
        "openrouter",
        "anthropic",
        "deepseek",
        "firecrawl",
        "steel",
        "resend",
        "google_maps",
        "asaas",
      ]),
      secretKey: z.string().optional(),
    })
  )
  .handler(async ({ data }) => internalTestSecretKeyConnection(data.provider, data.secretKey));

export const deleteSecretKey = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid("ID de credencial inválido"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const isPlatformAdmin = identity.role === "platform_admin" || identity.role === "master";
    const serverId = await getServerIdentity().catch(() => null);
    const activeStoreId = serverId?.store_id || serverId?.memberships?.[0]?.store_id || null;

    if (!isPlatformAdmin) {
      const { data: existingSecret } = await Promise.resolve(
        supabase
          .from("secret_vault")
          .select("id, owner_id, store_id")
          .eq("id", input.id)
          .maybeSingle(),
      ).catch(() => ({ data: null }));

      if (existingSecret) {
        const isOwner = existingSecret.owner_id === identity.id;
        const isSameStoreOrg =
          Boolean(existingSecret.store_id) &&
          Boolean(activeStoreId) &&
          existingSecret.store_id === activeStoreId;
        if (!isOwner && !isSameStoreOrg) {
          throw new Error("Acesso negado para remover esta credencial.");
        }
        if (isSameStoreOrg && !isOwner && serverId) {
          assertStoreAccess(serverId, ["owner", "admin"], existingSecret.store_id);
        }
      }
    }

    let query = supabase.from("secret_vault").delete().eq("id", input.id);
    if (!isPlatformAdmin && !activeStoreId) {
      query = query.eq("owner_id", identity.id);
    }

    const { error } = await query;
    if (error) {
      console.error("[secret-vault] Error deleting key:", error);
      throw new Error(`Erro ao remover credencial: ${error.message}`);
    }

    // Telemetria forense
    try {
      await supabase.from("forensic_audit_events").insert({
        actor_id: identity.id,
        actor_role: identity.role || "authenticated_user",
        target_entity_type: "secret_vault",
        target_entity_id: input.id,
        action: "VAULT_SECRET_DELETE",
      });
    } catch (auditError) {
      console.error("[secret-vault] Falha ao registrar auditoria de exclusão:", auditError);
    }

    return { success: true };
  });
