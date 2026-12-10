/**
 * branded-app-queries.server.ts — Helpers Compartilhados e Blindagem Zero-Trust do BFF do App Próprio.
 * Centraliza:
 *  - Escaping seguro para PostgREST ilike/.or() (anti-injeção e anti-wildcard DoS)
 *  - Projection Allowlist de settings públicos da loja (impede vazamento de chaves, tokens, webhooks e PII)
 *  - Projection explícita de colunas públicas de `stores`
 */

import { hasControlChar } from "@/lib/branded-app-links";

/**
 * Colunas públicas estritamente permitidas em queries de `stores` para `/app/:slug`.
 * Evita `.select("*")` e impede vazamento acidental de colunas privadas/internas.
 */
export const PUBLIC_STORE_SELECT_COLUMNS = [
  "id",
  "name",
  "slug",
  "description",
  "phone",
  "email",
  "address",
  "city",
  "state",
  "latitude",
  "longitude",
  "logo_url",
  "banner_url",
  "category",
  "primary_niche_id",
  "is_verified",
  "verified_badge_url",
  "waesy_marketplace_enabled",
  "publish_to_marketplace",
  "custom_domain",
  "cnpj",
  "website",
  "instagram",
  "ai_sales_agent_enabled",
  "payment_instructions",
  "seo_title",
  "seo_description",
  "seo_keywords",
  "settings",
].join(", ");

const PUBLIC_SETTINGS_ALLOWLIST = new Set<string>([
  "bio",
  "city",
  "state",
  "address",
  "phone",
  "whatsapp_phone",
  "contact_whatsapp",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "website",
  "business_hours",
  "opening_hours",
  "delivery_fee_cents",
  "min_order_cents",
  "delivery_time_label",
  "pickup_enabled",
  "delivery_enabled",
  "avatar_url",
  "logoUrl",
  "logo_url",
  "cover_url",
  "bannerUrl",
  "meta_pixel_id",
  "google_analytics_id",
  "gtm_id",
  "tiktok_pixel_id",
  "b2b_restricted_catalog",
  "show_prices_only_authenticated",
]);

const SENSITIVE_KEY_PATTERN =
  /(secret|token|password|passwd|api[_-]?key|private|webhook|stripe|asaas|mercadopago|credential|auth|evolution|wasender|infotravel|wooba|smtp|smtp_|jwt|session|pix_key|cpf|rg|bank_account)/i;

/**
 * Filtra `stores.settings` por allowlist estrita e bloqueia qualquer chave com
 * padrão sensível (tokens, chaves de API, webhooks, credenciais GDS/WhatsApp/Pagamentos).
 */
export function sanitizePublicStoreSettings(
  rawSettings: unknown,
): Record<string, any> {
  if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
    return {};
  }
  const safe: Record<string, any> = {};
  for (const [key, value] of Object.entries(rawSettings as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (!PUBLIC_SETTINGS_ALLOWLIST.has(key)) continue;
    if (value === undefined) continue;
    safe[key] = value;
  }
  return safe;
}

/**
 * Escapa curingas SQL LIKE (`%`, `_`, `\`) e remove delimitadores PostgREST (`,`, `(`, `)`)
 * e caracteres de controle antes de interpolar em filtros `.ilike` / `.or(...)`.
 */
export function escapePostgrestLikePattern(raw?: string | null): string {
  const clean = String(raw || "").trim();
  if (!clean || hasControlChar(clean)) return "";
  return clean
    .slice(0, 120)
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .replace(/[,()]/g, " ")
    .trim();
}
