/**
 * custom-domains.functions.ts — BFF Canônico de Domínios Próprios (Cloudflare for SaaS — Custom Hostnames).
 *
 * Isolamento Multi-Tenant, Anti-Sequestro de Domínio e Integração Real com Cloudflare API v4.
 * Credenciais lidas exclusivamente no servidor (env/secrets ou cofre Admin Master).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import { decryptSecret } from "@/lib/crypto-vault.server";
import {
  buildCustomDomainLookupVariants,
  sanitizeAndValidateCustomDomain,
} from "@/lib/custom-domain-routing";
import { invalidateCustomDomainCache } from "@/lib/custom-domain-routing.server";
import { assertStoreCustomDomainAllowed } from "@/lib/architecture/module-plan-governance";

export type CanonicalCustomDomainStatus =
  | "pending_dns"
  | "verifying"
  | "active"
  | "error";

export interface CustomDomainDnsRecord {
  type: "CNAME" | "TXT";
  name: string;
  value: string;
  purpose: "routing" | "ownership" | "ssl";
}

export interface CustomDomainStateDTO {
  customDomain: string | null;
  status: CanonicalCustomDomainStatus | null;
  sslStatus: string | null;
  cloudflareHostnameId: string | null;
  fallbackHost: string;
  verificationRecords: CustomDomainDnsRecord[];
  verificationErrors: string[];
  cloudflareConfigured: boolean;
}

const DEFAULT_FALLBACK_HOST = "proxy.waesy.com.br";
const ALLOWED_ROLES = ["owner", "store_owner", "proprietario", "admin", "manager", "gerente"];

interface CloudflareSaasConfig {
  zoneId: string;
  apiToken: string;
  fallbackHost: string;
}

async function resolveCloudflareSaasConfig(): Promise<CloudflareSaasConfig | null> {
  const envZoneId = (process.env.CLOUDFLARE_ZONE_ID || "").trim();
  const envToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  const envFallback = (process.env.CLOUDFLARE_SAAS_FALLBACK_HOST || DEFAULT_FALLBACK_HOST).trim();

  if (envZoneId && envToken) {
    return {
      zoneId: envZoneId,
      apiToken: envToken,
      fallbackHost: envFallback || DEFAULT_FALLBACK_HOST,
    };
  }

  try {
    const db = getServerClient();
    const { data: rootStore } = await db
      .from("stores")
      .select("settings")
      .or("slug.eq.waesy-matriz,is_platform_root.eq.true")
      .limit(1)
      .maybeSingle();

    const cfCfg = (rootStore?.settings as any)?.integrations?.cloudflare_saas;
    if (cfCfg?.zone_id && cfCfg?.api_token_encrypted) {
      const apiToken = decryptSecret(String(cfCfg.api_token_encrypted));
      if (apiToken) {
        return {
          zoneId: String(cfCfg.zone_id).trim(),
          apiToken,
          fallbackHost: String(cfCfg.fallback_host || envFallback || DEFAULT_FALLBACK_HOST).trim(),
        };
      }
    }
  } catch {
    // Segue sem expor erro interno de cofre
  }

  return null;
}

export function mapCloudflareHostnameStatus(
  cfHostname: any
): { status: CanonicalCustomDomainStatus; sslStatus: string; errors: string[] } {
  const hostStatus = String(cfHostname?.status || "").toLowerCase();
  const sslStatus = String(cfHostname?.ssl?.status || "").toLowerCase();
  const errors: string[] = [];

  if (Array.isArray(cfHostname?.verification_errors)) {
    for (const err of cfHostname.verification_errors) {
      if (typeof err === "string" && err.trim()) errors.push(err);
    }
  }
  if (Array.isArray(cfHostname?.ssl?.validation_errors)) {
    for (const err of cfHostname.ssl.validation_errors) {
      const msg = typeof err === "string" ? err : err?.message;
      if (typeof msg === "string" && msg.trim()) errors.push(msg);
    }
  }

  if (hostStatus === "active" && sslStatus === "active") {
    return { status: "active", sslStatus: sslStatus || "active", errors };
  }
  if (hostStatus === "blocked" || hostStatus === "moved" || hostStatus === "deleted" || errors.length > 0) {
    return { status: "error", sslStatus: sslStatus || "error", errors };
  }
  if (
    hostStatus === "pending_validation" ||
    hostStatus === "active" ||
    sslStatus === "pending_issuance" ||
    sslStatus === "pending_deployment" ||
    sslStatus === "initializing"
  ) {
    return { status: "verifying", sslStatus: sslStatus || "initializing", errors };
  }

  return { status: "pending_dns", sslStatus: sslStatus || "pending_validation", errors };
}

export function buildVerificationRecords(
  hostname: string,
  fallbackHost: string,
  cfHostname?: any
): CustomDomainDnsRecord[] {
  const parts = hostname.split(".");
  const recordName = parts.length > 2 ? parts[0] : "@";
  const records: CustomDomainDnsRecord[] = [
    {
      type: "CNAME",
      name: recordName,
      value: fallbackHost,
      purpose: "routing",
    },
  ];

  const ownershipTxt = cfHostname?.ownership_verification;
  if (ownershipTxt?.type === "txt" && ownershipTxt?.name && ownershipTxt?.value) {
    records.push({
      type: "TXT",
      name: String(ownershipTxt.name),
      value: String(ownershipTxt.value),
      purpose: "ownership",
    });
  }

  const validationRecs = Array.isArray(cfHostname?.ssl?.validation_records)
    ? cfHostname.ssl.validation_records
    : [];
  for (const rec of validationRecs) {
    if (rec?.txt_name && rec?.txt_value) {
      records.push({
        type: "TXT",
        name: String(rec.txt_name),
        value: String(rec.txt_value),
        purpose: "ssl",
      });
    }
  }

  return records;
}

async function persistDomainStateToStore(params: {
  storeId: string;
  customDomain: string | null;
  status: CanonicalCustomDomainStatus | null;
  sslStatus: string | null;
  cloudflareHostnameId: string | null;
  verificationRecords: CustomDomainDnsRecord[];
}) {
  const db = getServerClient();
  const { data: storeRow } = await db
    .from("stores")
    .select("settings")
    .eq("id", params.storeId)
    .maybeSingle();

  const existingSettings = (storeRow?.settings as Record<string, any>) || {};
  const nextSettings: Record<string, any> = {
    ...existingSettings,
    custom_domain_status: params.status,
    custom_domain_ssl_status: params.sslStatus,
    cloudflare_hostname_id: params.cloudflareHostnameId,
    custom_domain_verification_records: params.verificationRecords,
    custom_domain_updated_at: new Date().toISOString(),
  };

  await db
    .from("stores")
    .update({
      custom_domain: params.customDomain,
      settings: nextSettings,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.storeId);

  const { data: pwaRow } = await db
    .from("store_pwa_configs")
    .select("id, settings")
    .eq("store_id", params.storeId)
    .maybeSingle();

  if (pwaRow?.id) {
    await db
      .from("store_pwa_configs")
      .update({
        custom_domain: params.customDomain,
        settings: {
          ...((pwaRow.settings as Record<string, any>) || {}),
          custom_domain_status: params.status,
          custom_domain_ssl_status: params.sslStatus,
          cloudflare_hostname_id: params.cloudflareHostnameId,
          custom_domain_verification_records: params.verificationRecords,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", pwaRow.id);
  }
}

export const getCustomDomainState = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data }): Promise<CustomDomainStateDTO> => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação necessária.");
    assertStoreAccess(identity, ALLOWED_ROLES, data.storeId);

    const db = getServerClient();
    const [{ data: storeRow }, { data: pwaRow }, cfConfig] = await Promise.all([
      db.from("stores").select("custom_domain, settings").eq("id", data.storeId).maybeSingle(),
      db.from("store_pwa_configs").select("custom_domain, settings").eq("store_id", data.storeId).maybeSingle(),
      resolveCloudflareSaasConfig(),
    ]);

    const settings = (storeRow?.settings as Record<string, any>) || {};
    const pwaSettings = (pwaRow?.settings as Record<string, any>) || {};
    const customDomain = (pwaRow?.custom_domain || storeRow?.custom_domain || null) as string | null;
    const fallbackHost = cfConfig?.fallbackHost || DEFAULT_FALLBACK_HOST;

    const storedRecords = (settings.custom_domain_verification_records ||
      pwaSettings.custom_domain_verification_records) as CustomDomainDnsRecord[] | undefined;

    return {
      customDomain,
      status: (settings.custom_domain_status || pwaSettings.custom_domain_status || null) as CanonicalCustomDomainStatus | null,
      sslStatus: (settings.custom_domain_ssl_status || pwaSettings.custom_domain_ssl_status || null) as string | null,
      cloudflareHostnameId: (settings.cloudflare_hostname_id || pwaSettings.cloudflare_hostname_id || null) as string | null,
      fallbackHost,
      verificationRecords:
        Array.isArray(storedRecords) && storedRecords.length > 0
          ? storedRecords
          : customDomain
          ? buildVerificationRecords(customDomain, fallbackHost)
          : [],
      verificationErrors: [],
      cloudflareConfigured: Boolean(cfConfig),
    };
  });

export const registerCustomDomain = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      domain: z.string().min(4).max(253),
    })
  )
  .handler(async ({ data }): Promise<CustomDomainStateDTO> => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação necessária.");
    assertStoreAccess(identity, ALLOWED_ROLES, data.storeId);

    const validation = sanitizeAndValidateCustomDomain(data.domain);
    if (!validation.valid) {
      throw new Error(validation.error || "Domínio inválido.");
    }

    const hostname = validation.hostname;
    const variants = buildCustomDomainLookupVariants(hostname);
    const db = getServerClient();

    // Governança Zero-Trust: verifica se o plano da loja permite domínio próprio
    const { data: governanceStore } = await db
      .from("stores")
      .select("id, name, slug, is_platform_root, plan_tier, subscription_tier, subscription_status, vertical_sku, enabled_modules, settings")
      .eq("id", data.storeId)
      .maybeSingle();
    assertStoreCustomDomainAllowed(governanceStore);

    // Anti-sequestro: verifica se o domínio (ou variante www) já pertence a outro tenant
    const [{ data: otherStores }, { data: otherPwas }] = await Promise.all([
      db.from("stores").select("id").in("custom_domain", variants).neq("id", data.storeId).limit(1),
      db.from("store_pwa_configs").select("store_id").in("custom_domain", variants).neq("store_id", data.storeId).limit(1),
    ]);

    if ((otherStores && otherStores.length > 0) || (otherPwas && otherPwas.length > 0)) {
      throw new Error("Este domínio já está conectado a outra empresa na plataforma.");
    }

    const cfConfig = await resolveCloudflareSaasConfig();
    if (!cfConfig) {
      throw new Error(
        "Integração Cloudflare for SaaS não configurada no servidor (CLOUDFLARE_ZONE_ID / CLOUDFLARE_API_TOKEN)."
      );
    }

    // Remove hostname anterior na Cloudflare se a loja estiver trocando de domínio
    const { data: currentStore } = await db
      .from("stores")
      .select("custom_domain, settings")
      .eq("id", data.storeId)
      .maybeSingle();
    const prevDomain = currentStore?.custom_domain as string | null;
    const prevCfId = (currentStore?.settings as any)?.cloudflare_hostname_id as string | null;
    if (prevCfId && prevDomain && prevDomain !== hostname) {
      await fetch(
        `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfConfig.zoneId)}/custom_hostnames/${encodeURIComponent(prevCfId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${cfConfig.apiToken}` },
        }
      ).catch(() => {});
      invalidateCustomDomainCache(prevDomain);
    }

    // Registra na API oficial da Cloudflare (Custom Hostnames)
    const cfRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfConfig.zoneId)}/custom_hostnames`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfConfig.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          hostname,
          ssl: {
            method: "http",
            type: "dv",
          },
        }),
      }
    );

    const cfJson = (await cfRes.json().catch(() => null)) as any;
    if (!cfRes.ok || !cfJson?.success || !cfJson?.result?.id) {
      const cfMsg = cfJson?.errors?.[0]?.message || `HTTP ${cfRes.status}`;
      throw new Error(`Cloudflare recusou o domínio (${hostname}): ${cfMsg}`);
    }

    const cfResult = cfJson.result;
    const mapped = mapCloudflareHostnameStatus(cfResult);
    const verificationRecords = buildVerificationRecords(hostname, cfConfig.fallbackHost, cfResult);

    await persistDomainStateToStore({
      storeId: data.storeId,
      customDomain: hostname,
      status: mapped.status,
      sslStatus: mapped.sslStatus,
      cloudflareHostnameId: String(cfResult.id),
      verificationRecords,
    });
    invalidateCustomDomainCache(hostname);

    return {
      customDomain: hostname,
      status: mapped.status,
      sslStatus: mapped.sslStatus,
      cloudflareHostnameId: String(cfResult.id),
      fallbackHost: cfConfig.fallbackHost,
      verificationRecords,
      verificationErrors: mapped.errors,
      cloudflareConfigured: true,
    };
  });

export const verifyCustomDomainStatus = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data }): Promise<CustomDomainStateDTO> => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação necessária.");
    assertStoreAccess(identity, ALLOWED_ROLES, data.storeId);

    const db = getServerClient();
    const [{ data: storeRow }, cfConfig] = await Promise.all([
      db.from("stores").select("custom_domain, settings").eq("id", data.storeId).maybeSingle(),
      resolveCloudflareSaasConfig(),
    ]);

    const customDomain = (storeRow?.custom_domain as string | null) || null;
    const cfHostnameId = ((storeRow?.settings as any)?.cloudflare_hostname_id as string | null) || null;

    if (!customDomain || !cfHostnameId) {
      throw new Error("Nenhum domínio próprio pendente de verificação para esta empresa.");
    }
    if (!cfConfig) {
      throw new Error("Integração Cloudflare for SaaS não configurada no servidor.");
    }

    const cfRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfConfig.zoneId)}/custom_hostnames/${encodeURIComponent(cfHostnameId)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${cfConfig.apiToken}` },
      }
    );

    const cfJson = (await cfRes.json().catch(() => null)) as any;
    if (!cfRes.ok || !cfJson?.success || !cfJson?.result) {
      const cfMsg = cfJson?.errors?.[0]?.message || `HTTP ${cfRes.status}`;
      throw new Error(`Não foi possível consultar status na Cloudflare: ${cfMsg}`);
    }

    const cfResult = cfJson.result;
    const mapped = mapCloudflareHostnameStatus(cfResult);
    const verificationRecords = buildVerificationRecords(customDomain, cfConfig.fallbackHost, cfResult);

    await persistDomainStateToStore({
      storeId: data.storeId,
      customDomain,
      status: mapped.status,
      sslStatus: mapped.sslStatus,
      cloudflareHostnameId: String(cfResult.id),
      verificationRecords,
    });
    invalidateCustomDomainCache(customDomain);

    return {
      customDomain,
      status: mapped.status,
      sslStatus: mapped.sslStatus,
      cloudflareHostnameId: String(cfResult.id),
      fallbackHost: cfConfig.fallbackHost,
      verificationRecords,
      verificationErrors: mapped.errors,
      cloudflareConfigured: true,
    };
  });

export const disconnectCustomDomain = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ success: true }> => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação necessária.");
    assertStoreAccess(identity, ALLOWED_ROLES, data.storeId);

    const db = getServerClient();
    const [{ data: storeRow }, cfConfig] = await Promise.all([
      db.from("stores").select("custom_domain, settings").eq("id", data.storeId).maybeSingle(),
      resolveCloudflareSaasConfig(),
    ]);

    const currentDomain = (storeRow?.custom_domain as string | null) || null;
    const cfHostnameId = ((storeRow?.settings as any)?.cloudflare_hostname_id as string | null) || null;

    if (cfHostnameId && cfConfig) {
      await fetch(
        `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(cfConfig.zoneId)}/custom_hostnames/${encodeURIComponent(cfHostnameId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${cfConfig.apiToken}` },
        }
      ).catch(() => {});
    }

    await persistDomainStateToStore({
      storeId: data.storeId,
      customDomain: null,
      status: null,
      sslStatus: null,
      cloudflareHostnameId: null,
      verificationRecords: [],
    });

    if (currentDomain) {
      invalidateCustomDomainCache(currentDomain);
    }

    return { success: true };
  });
