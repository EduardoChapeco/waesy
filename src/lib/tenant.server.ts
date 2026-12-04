import { getRequestHeader, getCookie } from "@tanstack/start-server-core";
import { getAnonServerClient } from "@/lib/supabase";

/**
 * Resolve o store_id exclusivamente pelo subdomínio do host HTTP (nunca por cookie de sessão).
 * Uso obrigatório em rotas/loaders PLATFORM_GLOBAL para impedir vazamento de branding de tenant.
 */
export async function resolveTenantHostStoreId(capturedContext?: {
  host?: string;
}): Promise<string | null> {
  let host = capturedContext?.host ?? "";
  if (!host) {
    try {
      host = getRequestHeader("host") || "";
    } catch {
      host = "";
    }
  }
  if (!host) return null;

  const cleanHost = host.split(":")[0].trim().toLowerCase();
  const isPreviewOrLocalHost =
    cleanHost === "localhost" ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".pages.dev") ||
    cleanHost.endsWith(".workers.dev") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost);
  const parts = cleanHost.split(".");
  const reservedSubdomains = new Set(["www", "waesy", "usewaesy", "api", "app", "admin"]);

  if (!isPreviewOrLocalHost && parts.length > 2 && !reservedSubdomains.has(parts[0])) {
    const slugToMatch = parts[0];
    const db = getAnonServerClient();
    const { data: matchedStore } = await db
      .from("stores")
      .select("id")
      .eq("slug", slugToMatch)
      .limit(1)
      .maybeSingle();

    if (matchedStore) {
      return matchedStore.id as string;
    }
  }

  return null;
}

/**
 * Resolve o store_id do contexto ativo a partir do cookie de sessão ou subdomínio.
 *
 * SEGURANÇA: Esta função NÃO faz fallback para a primeira store disponível.
 * Se nenhum contexto puder ser determinado com certeza, retorna null.
 * Contexto organizacional é adquirido SOMENTE mediante ação explícita do usuário.
 */
export async function resolveTenantStoreId(capturedContext?: {
  rawCookie?: string;
  host?: string;
}): Promise<string | null> {
 // 1. Cookie de sessão de tenant (definido por setTenantContext ou após createBusinessProfile)
 let activeTenantCookie: string | null = null;
 let rawCookie = capturedContext?.rawCookie ?? "";
 if (!rawCookie) {
   try {
     rawCookie = getRequestHeader("cookie") || "";
   } catch {
     rawCookie = "";
   }
 }
 if (rawCookie) {
   const matches = [...rawCookie.matchAll(/(?:waesy_active_tenant|jah_active_tenant|waesy_store_id)=([^;]+)/g)];
   if (matches.length > 0) {
     activeTenantCookie = decodeURIComponent(matches[matches.length - 1][1].trim());
   }
 }
 if (!activeTenantCookie) {
   try {
     activeTenantCookie = getCookie("waesy_active_tenant") || getCookie("jah_active_tenant") || getCookie("waesy_store_id") || null;
   } catch {
     activeTenantCookie = null;
   }
 }

 if (activeTenantCookie) {
 return activeTenantCookie;
 }

 // 2. Subdomínio (ex: "minha-loja.usewaesy.com" → slug = "minha-loja")
 return resolveTenantHostStoreId({ host: capturedContext?.host });
}
