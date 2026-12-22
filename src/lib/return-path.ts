import { WAESY_CANONICAL_ORIGIN } from "@/lib/seo/universal-seo-head";

export function normalizeInternalReturnPath(
 value: string | null | undefined,
 fallback: string,
): string {
 if (!value) return fallback;
 const trimmed = value.trim();
 if (
 !trimmed.startsWith("/") ||
 trimmed.startsWith("//") ||
 trimmed.includes("\\") ||
 trimmed.includes("://") ||
 /[\x00-\x1f\x7f]/.test(trimmed)
 ) {
 return fallback;
 }

 return trimmed;
}

const LEGACY_INVALID_ORIGINS = new Set(["waesy.pages.dev", "www.waesy.pages.dev"]);

export function isAllowedOAuthOrigin(rawOrigin: string | null | undefined): boolean {
  if (!rawOrigin) return false;
  try {
    const parsed = new URL(rawOrigin);
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === "localhost" || host === "127.0.0.1";
    if (isLocal) {
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
      return true;
    }
    if (parsed.protocol !== "https:") return false;
    if (LEGACY_INVALID_ORIGINS.has(host)) return false;
    if (host === "waesy.com.br" || host.endsWith(".waesy.com.br")) return true;
    if (host === "usewaesy.pages.dev" || host.endsWith(".usewaesy.pages.dev")) return true;
    if (host === "usewaesy.com" || host.endsWith(".usewaesy.com")) return true;
    return false;
  } catch {
    return false;
  }
}

export function resolveCanonicalOAuthOrigin(options: {
  clientOrigin?: string | null;
  requestOrigin?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
  envSiteUrl?: string | null;
}): string {
  const candidates: Array<string | null | undefined> = [
    options.clientOrigin,
    options.requestOrigin,
    options.forwardedHost
      ? `${options.forwardedProto === "http" ? "http" : "https"}://${options.forwardedHost}`
      : null,
    options.envSiteUrl,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const normalized = new URL(candidate).origin;
      if (isAllowedOAuthOrigin(normalized)) {
        return normalized;
      }
    } catch {
      // ignore invalid URL candidates
    }
  }

  return WAESY_CANONICAL_ORIGIN;
}
