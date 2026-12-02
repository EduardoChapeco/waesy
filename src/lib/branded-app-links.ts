/**
 * branded-app-links.ts — Construtor Canônico de Links do App Oficial da Empresa (/app/:slug)
 * Desacopla integralmente o App Pro da Empresa (Waesy Pro / Branded App) das rotas genéricas
 * do Marketplace (/conta). Seguro para uso no cliente, SSR e Server Functions.
 */

import { sanitizeAndValidateCustomDomain } from "@/lib/custom-domain-routing";

export const VERIFIED_CUSTOM_DOMAIN_STATUSES = new Set(["active", "verified"]);

const SAFE_ANCHOR_REGEX = /^#[A-Za-z0-9_-]{1,128}$/u;
const SAFE_TEL_REGEX = /^tel:\+?[0-9(). -]{3,32}(?:;ext=\d{1,8})?$/iu;

function hasUnsafeUrlChars(value: string): boolean {
  if (value.includes("\\")) return true;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isSafeHttpUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasUnsafeUrlChars(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export interface SanitizeBrandedAppHrefOptions {
  storeSlug?: string | null;
  allowHash?: boolean;
  allowHttp?: boolean;
}

function isWaesyPlatformHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const isRuntimeAppHost =
    typeof window !== "undefined" &&
    typeof window.location?.hostname === "string" &&
    typeof window.location?.pathname === "string" &&
    window.location.pathname.startsWith("/app/") &&
    host === window.location.hostname.toLowerCase();

  return (
    host === "waesy.com.br" ||
    host === "www.waesy.com.br" ||
    host === "waesy.app" ||
    host === "www.waesy.app" ||
    host === "usewaesy.com" ||
    host === "www.usewaesy.com" ||
    host.endsWith(".waesy.com.br") ||
    host.endsWith(".waesy.app") ||
    host.endsWith(".usewaesy.com") ||
    host.endsWith(".pages.dev") ||
    host.endsWith(".workers.dev") ||
    isRuntimeAppHost
  );
}

function isAllowedBrandedAppPathname(pathname: string, storeSlug?: string | null): boolean {
  const cleanSlug = String(storeSlug || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  if (!cleanSlug) return false;
  const normalizedPath = pathname.replace(/\/+$/, "").toLowerCase();
  const encodedPath = `/app/${encodeURIComponent(cleanSlug).toLowerCase()}`;
  const rawPath = `/app/${cleanSlug}`;
  return normalizedPath === encodedPath || normalizedPath === rawPath;
}

export function sanitizeBrandedAppHref(
  rawUrl?: string | null,
  options?: SanitizeBrandedAppHrefOptions,
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "#" || trimmed.length > 2048 || hasUnsafeUrlChars(trimmed)) {
    return null;
  }

  if (trimmed.startsWith("#")) {
    if (options?.allowHash === false) return null;
    return SAFE_ANCHOR_REGEX.test(trimmed) ? trimmed : null;
  }

  if (SAFE_TEL_REGEX.test(trimmed)) {
    return trimmed;
  }

  if (/^mailto:/iu.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol !== "mailto:" ||
        !parsed.pathname.includes("@") ||
        parsed.pathname.startsWith("//")
      ) {
        return null;
      }
      return trimmed;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith("//")) {
    return null;
  }

  if (trimmed.startsWith("/")) {
    try {
      const normalized = new URL(trimmed, "https://app.local");
      if (normalized.origin !== "https://app.local") return null;
      if (!isAllowedBrandedAppPathname(normalized.pathname, options?.storeSlug)) {
        return null;
      }
      return `${normalized.pathname}${normalized.search}${normalized.hash}`;
    } catch {
      return null;
    }
  }

  const isHttps = /^https:\/\//iu.test(trimmed);
  const isHttp = /^http:\/\//iu.test(trimmed);
  if (!isHttps && !(options?.allowHttp && isHttp)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const protocolAllowed =
      parsed.protocol === "https:" || (options?.allowHttp === true && parsed.protocol === "http:");
    if (!protocolAllowed || !parsed.hostname || parsed.username || parsed.password) {
      return null;
    }

    if (isWaesyPlatformHost(parsed.hostname)) {
      return isAllowedBrandedAppPathname(parsed.pathname, options?.storeSlug) ? trimmed : null;
    }

    return trimmed;
  } catch {
    return null;
  }
}

export function isBlockedGlobalWaesyUrl(
  rawUrl?: string | null,
  storeSlug?: string | null,
): boolean {
  return sanitizeBrandedAppHref(rawUrl, { storeSlug }) === null;
}

export const BRANDED_APP_BLOCKED_OMNI_BLOCK_IDS: ReadonlySet<string> = new Set([
  "vitrine_ifood_header",
  "vitrine_lateral_drawer",
  "vitrine_recent_stores_rail",
  "vitrine_stores_feed_list",
  "vitrine_visual_spotlight_rail",
  "vitrine_feature_mini_banners",
  "site_header",
  "site_footer",
]);

export function isBrandedAppSafeOmniBlock(
  blockId: string,
  config?: Record<string, any>,
): boolean {
  if (!blockId || BRANDED_APP_BLOCKED_OMNI_BLOCK_IDS.has(blockId)) {
    return false;
  }
  if (blockId === "vitrine_ecosystem_rail" && config?.moduleType === "stores") {
    return false;
  }
  return true;
}

export interface StoreBrandedAppHostInput {
  slug?: string | null;
  customDomain?: string | null;
  customDomainStatus?: string | null;
  fallbackOrigin?: string | null;
}

export function normalizeClientAccessCode(raw?: string | null): string {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/^#/, "")
    .replace(/[^A-Z0-9-]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("CLI-")) return cleaned;
  return `CLI-${cleaned}`;
}

export function resolveBrandedAppOrigin(input: StoreBrandedAppHostInput): string {
  const rawInput = String(input.customDomain || "").trim();
  const hostPortion = rawInput.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const domainStatus = String(input.customDomainStatus || "").trim().toLowerCase();
  const hasUnsafeHostChars = /[\s@?#/\\]/.test(hostPortion);

  if (
    hostPortion &&
    !hasUnsafeHostChars &&
    VERIFIED_CUSTOM_DOMAIN_STATUSES.has(domainStatus)
  ) {
    const domainCheck = sanitizeAndValidateCustomDomain(hostPortion);
    if (domainCheck.valid && domainCheck.hostname) {
      return `https://${domainCheck.hostname}`;
    }
  }

  const fallback = String(input.fallbackOrigin || "https://waesy.com.br")
    .trim()
    .replace(/\/+$/, "");
  return isSafeHttpUrl(fallback) ? fallback : "https://waesy.com.br";
}

export function buildBrandedAppBaseUrl(input: StoreBrandedAppHostInput): string {
  const slug = String(input.slug || "").trim().replace(/^@/, "");
  if (
    !slug ||
    slug === "." ||
    slug === ".." ||
    slug.includes("..") ||
    /[\/\\?#\s\u0000-\u001F\u007F]/.test(slug)
  ) {
    return "";
  }
  return `${resolveBrandedAppOrigin(input)}/app/${encodeURIComponent(slug)}`;
}

export function buildBrandedClientPortalUrl(
  input: StoreBrandedAppHostInput & {
    magicToken?: string | null;
    clientCode?: string | null;
    tab?: string | null;
  },
): string {
  const base = buildBrandedAppBaseUrl(input);
  if (!base) return "";

  const params = new URLSearchParams();
  params.set("tab", String(input.tab || "minha_area").trim() || "minha_area");

  const token = String(input.magicToken || "").trim();
  if (token) {
    params.set("token", token);
  } else {
    const cleanCode = normalizeClientAccessCode(input.clientCode);
    if (cleanCode) {
      params.set("codigo", cleanCode);
    }
  }

  return `${base}?${params.toString()}`;
}
