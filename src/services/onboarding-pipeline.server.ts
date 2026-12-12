/**
 * onboarding-pipeline.server.ts — Pipeline Mestre de Extração Real e Concílio de IAs do Waesy
 *
 * Integração: Steel / Firecrawl / Groq / Gemini / OpenRouter / OpenAI
 * Frameworks de Marca: Kapferer, Aaker, 12 Arquétipos, Storybrand, SWOT, Business Model Canvas, 7 Pecados Capitais.
 * Persistência E2E: stores, brand_kits, brand_dna_profiles, briefings, directory_listings, ai_async_jobs.
 * Diretriz Zero: 100% Real, Zero Mocks, Zero Alucinações, Campos não comprovados marcados como "a confirmar".
 */

import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getNextActiveKey, markKeyError, executeUnifiedAiCall } from "./api-orchestrator.functions";

// ============================================================
// 1. Schemas Zod de Validação de Entrada e Evidências
// ============================================================

export const OnboardingInputSchema = z.object({
  url: z.string().url("URL inválida"),
  storeId: z.string().uuid("ID da loja inválido"),
  userId: z.string().uuid().optional(),
});

export type OnboardingInput = z.infer<typeof OnboardingInputSchema>;

export interface OnboardingEvidenceScreenshot {
  source: "site" | "instagram" | "instagram_post" | "google_business";
  label: string;
  url: string;
  screenshotUrl: string;
  capturedAt: string;
}

export interface OnboardingLiveLog {
  id: string;
  time: string;
  text: string;
  squad: "crawl" | "instagram" | "google" | "design" | "copy" | "pr" | "biz" | "judge";
  status: "info" | "success" | "warning" | "error";
}

export interface OnboardingLiveState {
  logs: OnboardingLiveLog[];
  screenshots: OnboardingEvidenceScreenshot[];
  active_squad: string;
  completed_squads: string[];
  live_viewer_url?: string | null;
  current_browsing_url?: string | null;
  partial_result?: {
    company_name?: string;
    bio?: string;
    logo_url?: string | null;
    cover_url?: string | null;
    instagram_url?: string | null;
    captured_posts?: OnboardingCapturedPost[];
    theme_colors?: { primary?: string; secondary?: string; accent?: string };
    contact?: {
      whatsapp?: string;
      phone?: string;
      email?: string;
      city?: string;
      state?: string;
      address?: string;
      cep?: string;
      cnpj?: string;
    };
  };
}

export interface OnboardingCapturedPost {
  title?: string;
  imageUrl: string;
  sourceUrl: string;
  source: "site" | "instagram";
}

export interface ScrapedEvidence {
  sourceUrl: string;
  domain: string;
  pageTitle: string;
  cleanBrandName?: string;
  metaDescription?: string;
  scrapedMarkdown?: string;
  rawTextSample: string;
  screenshotUrl?: string | null;
  screenshotBase64?: string | null;
  screenshots?: OnboardingEvidenceScreenshot[];
  capturedPosts?: OnboardingCapturedPost[];
  instagramUrl?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  liveViewerUrl?: string | null;
  extractionProvider: "firecrawl" | "steel" | "native_fetch";
  deterministicFacts?: DeterministicExtractedFacts;
  ownerId?: string;
  storeId?: string;
  instagramStatus?: {
    isInstagram: boolean;
    loginWalled: boolean;
    publicBio?: string;
    warning?: string;
  };
  googleBusiness?: {
    found: boolean;
    source: "connected_account" | "public_search" | "not_found";
    name?: string;
    rating?: number;
    reviewCount?: number;
    address?: string;
    categories?: string[];
  };
}

export interface DesignSquadResult {
  brand_name: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  typography: {
    heading: string;
    body: string;
  };
  visual_style: string;
  confidence: number | null;
  evidence: string[];
}

export interface CopySquadResult {
  tone_of_voice: string;
  tone_adjectives: string[];
  archetype: string;
  archetype_justification: string;
  tone_rules: string[];
  do_words: string[];
  dont_words: string[];
  content_pillars: string[];
  bio_concise: string;
  tagline: string;
  confidence: number | null;
  evidence: string[];
}

export interface PrSquadResult {
  positioning_statement: string;
  value_proposition: string;
  reputation_summary: string;
  confidence: number | null;
  evidence: string[];
}

export interface BusinessStrategistSquadResult {
  business_model: {
    value_proposition: string;
    target_segments: string[];
    customer_relationships: string[];
    distribution_channels: string[];
    key_activities: string[];
    key_resources: string[];
    key_partners: string[];
    cost_structure: string[];
    revenue_streams: string[];
  };
  swot: {
    strengths: string[];
    weaknesses: string[];
    opportunities: string[];
    threats: string[];
  };
  seven_sins_hooks: Record<string, string>;
  confidence: number | null;
  evidence: string[];
}

export interface MarketAnalystSquadResult {
  direct_competitors: Array<{ name: string; notes?: string }>;
  competitive_differentials: string[];
  market_opportunities: string[];
  confidence: number | null;
  evidence: string[];
}

export interface FinalConsolidatedBriefing {
  analysis_status: "ai_generated_draft";
  requires_human_review: true;
  company_name: string;
  category: string;
  bio: string;
  tagline: string;
  logo_url?: string | null;
  cover_url?: string | null;
  brand_kit: {
    primary_color: string;
    secondary_color: string;
    accent_color: string;
    typography: { heading: string; body: string };
  };
  brand_dna: {
    archetype: string;
    archetype_justification: string;
    tone_of_voice: string;
    tone_adjectives?: string[];
    tone_rules: string[];
    do_words?: string[];
    content_pillars: string[];
    forbidden_words: string[];
    positioning_statement?: string;
    value_proposition?: string;
    color_palette: Record<string, string>;
    seven_sins_triggers: Record<string, string>;
  };
  captured_posts?: OnboardingCapturedPost[];
  briefing: {
    title: string;
    business_model_text: string;
    swot_strengths: string[];
    swot_weaknesses: string[];
    swot_opportunities: string[];
    swot_threats: string[];
    competitors: any[];
    ideal_customer_profile: Record<string, any>;
  };
  suggested_products: Array<{
    name: string;
    description: string;
    price_cents: number;
    category?: string;
  }>;
  contact: {
    whatsapp?: string;
    phone?: string;
    email?: string;
    city: string;
    state: string;
    address?: string;
  };
  evidence_summary: {
    sources_used: string[];
    screenshots_captured: string[];
    unconfirmed_fields: string[];
  };
}

// ============================================================
// 2. Validação Anti-SSRF e Segurança de Rede
// ============================================================

export function assertSafeUrl(urlString: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new Error("URL informada é inválida ou malformada.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Apenas protocolos HTTP e HTTPS são permitidos.");
  }

  const hostname = parsed.hostname.toLowerCase();

  // Bloqueio rigoroso de endereços locais e de rede interna (SSRF)
  const isLocalOrPrivate =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.startsWith("10.") ||
    hostname.startsWith("192.168.") ||
    (hostname.startsWith("172.") && (() => {
      const parts = hostname.split(".");
      const second = parseInt(parts[1], 10);
      return second >= 16 && second <= 31;
    })()) ||
    hostname === "169.254.169.254" || // AWS/GCP instance metadata
    hostname === "metadata.google.internal";

  if (isLocalOrPrivate) {
    throw new Error("Acesso a endereços locais ou de infraestrutura interna é proibido por segurança.");
  }

  return parsed;
}

// ============================================================
// 3. Atualizador de Progresso do Job Assíncrono
// ============================================================

export async function updateJobProgress(
  jobId: string,
  progressPercent: number,
  status: "queued" | "processing" | "completed" | "failed" = "processing",
  errorMessage?: string,
  resultData?: any
) {
  const supabase = getServerClient();
  const updatePayload: Record<string, any> = {
    progress_percent: progressPercent,
    status,
    updated_at: new Date().toISOString(),
  };

  if (status === "processing" && progressPercent <= 15) {
    updatePayload.started_at = new Date().toISOString();
  }
  if (status === "completed" || status === "failed") {
    updatePayload.finished_at = new Date().toISOString();
  }
  if (errorMessage) {
    updatePayload.error_message = errorMessage;
  }
  if (resultData) {
    updatePayload.result = resultData;
  }

  await supabase.from("ai_async_jobs").update(updatePayload).eq("id", jobId);
}

// ============================================================
// 4. Etapa 1: Visita e Captura Real (Firecrawl + Steel + Instagram + Google Meu Negócio)
// ============================================================

const INSTAGRAM_IGNORED_PATHS = new Set([
  "p",
  "reel",
  "reels",
  "explore",
  "accounts",
  "share",
  "stories",
  "tv",
  "direct",
  "oauth",
  "developer",
  "about",
  "legal",
  "privacy",
]);

/**
 * Extrai a primeira URL de perfil do Instagram encontrada em HTML ou Markdown.
 */
export function extractInstagramUrlFromContent(content: string): { url: string; handle: string } | null {
  if (!content) return null;
  const regex = /https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9._]{2,30})\/?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const handle = match[1].toLowerCase();
    if (!INSTAGRAM_IGNORED_PATHS.has(handle) && !handle.endsWith(".php")) {
      return { url: `https://www.instagram.com/${match[1]}/`, handle: match[1] };
    }
  }
  return null;
}

/**
 * Captura print real de qualquer URL pública via Steel.dev ou fallback Firecrawl.
 */
export async function captureScreenshotWithFallback(
  targetUrl: string
): Promise<{ screenshotUrl: string; screenshotBase64: string | null; provider: "steel" | "firecrawl" } | null> {
  // 1. Tentativa via Steel.dev (/v1/screenshot com header canônico Steel-Api-Key)
  const steelKey = await getNextActiveKey("steel").catch(() => null);
  if (steelKey?.rawKey) {
    try {
      const steelRes = await fetch("https://api.steel.dev/v1/screenshot", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Steel-Api-Key": steelKey.rawKey,
        },
        body: JSON.stringify({
          url: targetUrl,
          fullPage: false,
          delay: 1500,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (steelRes.ok) {
        const contentType = steelRes.headers.get("content-type") || "";
        if (contentType.startsWith("image/")) {
          const arrayBuffer = await steelRes.arrayBuffer();
          const base64 = Buffer.from(arrayBuffer).toString("base64");
          if (base64) {
            return {
              screenshotUrl: `data:${contentType.split(";")[0]};base64,${base64}`,
              screenshotBase64: base64,
              provider: "steel",
            };
          }
        } else {
          const sData = await steelRes.json().catch(() => null);
          const rawShotUrl = sData?.url || sData?.screenshotUrl || sData?.screenshot?.url;
          if (rawShotUrl) {
            let base64: string | null = null;
            try {
              const shotBufferRes = await fetch(rawShotUrl, { signal: AbortSignal.timeout(12000) });
              if (shotBufferRes.ok) {
                const arrayBuffer = await shotBufferRes.arrayBuffer();
                base64 = Buffer.from(arrayBuffer).toString("base64");
              }
            } catch {
              // Buffer opcional para visão
            }
            return { screenshotUrl: rawShotUrl, screenshotBase64: base64, provider: "steel" };
          }
        }
      } else {
        // Fallback para /v1/scrape com screenshot=true caso /v1/screenshot rejeite
        const scrapeRes = await fetch("https://api.steel.dev/v1/scrape", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Steel-Api-Key": steelKey.rawKey,
          },
          body: JSON.stringify({
            url: targetUrl,
            screenshot: true,
            delay: 1500,
          }),
          signal: AbortSignal.timeout(25000),
        });
        if (scrapeRes.ok) {
          const scData = await scrapeRes.json().catch(() => null);
          const rawShotUrl = scData?.screenshot?.url || scData?.screenshotUrl || scData?.url;
          if (typeof rawShotUrl === "string" && rawShotUrl.length > 0) {
            return { screenshotUrl: rawShotUrl, screenshotBase64: null, provider: "steel" };
          }
        } else {
          await markKeyError(steelKey.id, `Steel HTTP ${steelRes.status}`, steelRes.status);
        }
      }
    } catch (steelErr: any) {
      console.warn("[OnboardingPipeline] Captura Steel falhou:", steelErr?.message);
    }
  }

  // 2. Fallback via Firecrawl (formats: ["screenshot"])
  const firecrawlKey = await getNextActiveKey("firecrawl").catch(() => null);
  if (firecrawlKey?.rawKey) {
    try {
      const fcRes = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${firecrawlKey.rawKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: targetUrl,
          formats: ["screenshot"],
          waitFor: 2500,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (fcRes.ok) {
        const fcData = await fcRes.json();
        const rawShotUrl = fcData?.data?.screenshot;
        if (rawShotUrl) {
          return { screenshotUrl: rawShotUrl, screenshotBase64: null, provider: "firecrawl" };
        }
      } else {
        await markKeyError(firecrawlKey.id, `Firecrawl screenshot HTTP ${fcRes.status}`, fcRes.status);
      }
    } catch (fcErr: any) {
      console.warn("[OnboardingPipeline] Firecrawl screenshot falhou:", fcErr?.message);
    }
  }

  return null;
}

const LOW_RES_ICON_PATTERNS = /favicon|\.ico($|\?)|16x16|32x32|48x48|64x64|pixel|sprite|spacer|blank\.gif|1x1/i;

function resolveUrlSafely(candidate: string, baseUrl: string): string | null {
  const trimmed = (candidate || "").trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("javascript:")) return null;
  try {
    const resolved = new URL(trimmed, baseUrl).href;
    if (!resolved.startsWith("http://") && !resolved.startsWith("https://")) return null;
    return resolved;
  } catch {
    return null;
  }
}

/**
 * Extrai a melhor URL de logo em alta resolução (nunca favicons pequenos ou .ico).
 */
export function extractBestLogoUrl(
  rawHtml: string,
  baseUrl: string,
  instagramOgImage?: string | null
): string | null {
  const candidates: string[] = [];

  if (rawHtml) {
    // 1. JSON-LD schema.org "logo"
    const jsonLdMatches = rawHtml.matchAll(/"logo"\s*:\s*(?:"([^"]+)"|\{[^}]*"url"\s*:\s*"([^"]+)"[^}]*\})/gi);
    for (const m of jsonLdMatches) {
      const val = m[1] || m[2];
      if (val) candidates.push(val);
    }

    // 2. <img> com atributo class/id/alt/src contendo "logo" ou "brand" ou dentro de <header>
    const imgMatches = rawHtml.matchAll(/<img\b([^>]+)>/gi);
    for (const m of imgMatches) {
      const attrs = m[1] || "";
      const srcMatch = attrs.match(/(?:src|data-src)\s*=\s*["']([^"']+)["']/i);
      if (!srcMatch?.[1]) continue;
      const src = srcMatch[1];
      if (/logo|brand|marca|header/i.test(attrs) || /logo|brand|marca/i.test(src)) {
        candidates.push(src);
      }
    }

    // 3. Meta og:logo
    const ogLogoMatch = rawHtml.match(/<meta[^>]*property=["']og:logo["'][^>]*content=["']([^"']+)["']/i);
    if (ogLogoMatch?.[1]) candidates.push(ogLogoMatch[1]);

    // 4. Apple touch icon de alta resolução (>= 152px)
    const appleIcons = rawHtml.matchAll(/<link[^>]*rel=["']apple-touch-icon[^"']*["'][^>]*>/gi);
    for (const m of appleIcons) {
      const tag = m[0];
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      const sizeMatch = tag.match(/sizes=["'](\d+)x\d+["']/i);
      const size = sizeMatch ? parseInt(sizeMatch[1], 10) : 180;
      if (hrefMatch?.[1] && size >= 152) {
        candidates.push(hrefMatch[1]);
      }
    }
  }

  // 5. Fallback para foto de perfil oficial do Instagram (sempre quadrada e em boa resolução)
  if (instagramOgImage) {
    candidates.push(instagramOgImage);
  }

  for (const raw of candidates) {
    if (LOW_RES_ICON_PATTERNS.test(raw)) continue;
    const resolved = resolveUrlSafely(raw, baseUrl);
    if (resolved && !LOW_RES_ICON_PATTERNS.test(resolved)) {
      return resolved;
    }
  }

  return null;
}

export function extractCoverImageUrl(rawHtml: string, baseUrl: string): string | null {
  if (!rawHtml) return null;
  const ogImg =
    rawHtml.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    rawHtml.match(/<meta[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i)?.[1];
  if (!ogImg || LOW_RES_ICON_PATTERNS.test(ogImg)) return null;
  return resolveUrlSafely(ogImg, baseUrl);
}

export function extractCleanBrandName(rawHtml: string, pageTitle: string, domain: string): string {
  const ogSiteName = rawHtml?.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i)?.[1]?.trim();
  if (ogSiteName && ogSiteName.length >= 2 && ogSiteName.length <= 48) {
    return ogSiteName;
  }
  const cleanTitle = (pageTitle || "")
    .split(/\s+[-–—|•:]\s+/)[0]
    ?.trim();
  if (cleanTitle && cleanTitle.length >= 2 && cleanTitle.length <= 48) {
    return cleanTitle;
  }
  return domain.split(".")[0]?.replace(/[-_]/g, " ") || domain;
}

export function extractPublicInstagramPostUrls(rawHtml: string, limit = 3): string[] {
  if (!rawHtml) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  const matches = rawHtml.matchAll(
    /(?:https?:\/\/(?:www\.)?instagram\.com)?\/(p|reel)\/([A-Za-z0-9_-]{5,32})\/?/gi,
  );
  for (const m of matches) {
    if (results.length >= limit) break;
    const kind = m[1]?.toLowerCase() === "reel" ? "reel" : "p";
    const shortcode = m[2]?.trim();
    if (!shortcode) continue;
    const canonical = `https://www.instagram.com/${kind}/${shortcode}/`;
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    results.push(canonical);
  }
  return results;
}

export function parseBrlPriceToCents(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Number.isInteger(raw) ? raw : Math.round(raw * 100);
  }
  if (typeof raw !== "string") return 0;
  const trimmed = raw.trim();
  if (!trimmed || /sob\s*consulta|gr[aá]tis|free|consultar/i.test(trimmed)) return 0;
  const cleaned = trimmed.replace(/^R\$\s*/i, "").replace(/[^\d.,]/g, "");
  if (!cleaned) return 0;

  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    const intDigits = (parts[0] || "0").replace(/\./g, "");
    const decDigits = (parts[1] || "00").replace(/\./g, "").slice(0, 2).padEnd(2, "0");
    const parsed = Number(`${intDigits || "0"}.${decDigits}`);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
  }

  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const intVal = Number(cleaned.replace(/\./g, ""));
    return Number.isFinite(intVal) && intVal > 0 ? Math.round(intVal * 100) : 0;
  }

  if (/^\d+\.\d{1,2}$/.test(cleaned)) {
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
  }

  const digits = Number(cleaned.replace(/\./g, ""));
  if (!Number.isFinite(digits) || digits <= 0) return 0;
  return Math.round(digits * 100);
}

export function extractGalleryAndPostImages(
  rawHtml: string,
  baseUrl: string,
  source: "site" | "instagram",
  limit = 6
): OnboardingCapturedPost[] {
  if (!rawHtml) return [];
  const results: OnboardingCapturedPost[] = [];
  const seen = new Set<string>();
  const imgMatches = rawHtml.matchAll(/<img\b([^>]+)>/gi);
  for (const m of imgMatches) {
    if (results.length >= limit) break;
    const attrs = m[1] || "";
    const srcMatch = attrs.match(/(?:src|data-src)\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const rawSrc = srcMatch[1];
    if (LOW_RES_ICON_PATTERNS.test(rawSrc) || /logo|avatar|icon|badge|flag|pixel|spinner/i.test(rawSrc)) continue;
    const resolved = resolveUrlSafely(rawSrc, baseUrl);
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);
    const altMatch = attrs.match(/alt\s*=\s*["']([^"']*)["']/i);
    const title = altMatch?.[1]?.trim() || undefined;
    results.push({
      title: title && title.length >= 3 && title.length <= 80 ? title : undefined,
      imageUrl: resolved,
      sourceUrl: baseUrl,
      source,
    });
  }
  return results;
}

export interface DeterministicExtractedFacts {
  whatsapp?: string;
  phone?: string;
  email?: string;
  cnpj?: string;
  cep?: string;
  address?: string;
  city?: string;
  state?: string;
  pixKey?: string;
  paymentMethods?: string[];
  workingHours?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  fontHeading?: string;
  fontBody?: string;
}

const NEUTRAL_HEX_SET = new Set([
  "000", "000000", "fff", "ffffff", "f8f9fa", "f9fafb", "f3f4f6", "e5e7eb",
  "d1d5db", "9ca3af", "6b7280", "4b5563", "374151", "1f2937", "111827",
  "fafafa", "f5f5f5", "e5e5e5", "d4d4d4", "a3a3a3", "737373", "525252", "404040", "262626", "171717",
  "ccc", "cccccc", "eee", "eeeeee", "ddd", "dddddd", "333", "333333", "666", "666666", "999", "999999",
]);

function normalizeHex6(hex: string): string {
  const clean = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return clean.slice(0, 7);
}

export function extractDeterministicFactsFromHtml(
  rawHtml: string,
  scrapedMarkdown: string,
): DeterministicExtractedFacts {
  const combined = `${rawHtml || ""}\n${scrapedMarkdown || ""}`;
  const facts: DeterministicExtractedFacts = {};

  // 1. WhatsApp via links oficiais (wa.me / api.whatsapp.com / whatsapp.com)
  const waMatch = combined.match(
    /(?:wa\.me\/|api\.whatsapp\.com\/send\?[^"'\s]*phone=|whatsapp\.com\/send\?[^"'\s]*phone=)(\+?55)?(\d{10,11})/i
  );
  if (waMatch?.[2]) {
    facts.whatsapp = waMatch[2];
  }

  // 2. Telefone via tel: ou padrão brasileiro (XX) XXXXX-XXXX
  const telMatch = combined.match(/href=["']tel:(\+?55)?[\s.-]*(\(?\d{2}\)?[\s.-]*\d{4,5}[\s.-]*\d{4})["']/i);
  if (telMatch?.[2]) {
    const digits = telMatch[2].replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 11) {
      facts.phone = digits;
    }
  }
  if (!facts.phone) {
    const brPhoneMatch = (scrapedMarkdown || rawHtml.replace(/<[^>]+>/g, " ")).match(
      /\(?\b([1-9]{2})\)?\s*(?:9\s*)?(\d{4})[-.\s](\d{4})\b/
    );
    if (brPhoneMatch) {
      const candidate = brPhoneMatch[0].replace(/\D/g, "");
      if (candidate.length >= 10 && candidate.length <= 11) {
        facts.phone = candidate;
      }
    }
  }
  if (!facts.whatsapp && facts.phone && facts.phone.length === 11) {
    facts.whatsapp = facts.phone;
  }

  // 3. E-mail via mailto: ou regex
  const mailtoMatch = combined.match(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
  if (mailtoMatch?.[1] && !/example\.com|wixpress|sentry|schema\.org/i.test(mailtoMatch[1])) {
    facts.email = mailtoMatch[1].toLowerCase();
  } else {
    const emailMatch = (scrapedMarkdown || "").match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    if (emailMatch?.[1] && !/example\.com|wixpress|sentry|schema\.org/i.test(emailMatch[1])) {
      facts.email = emailMatch[1].toLowerCase();
    }
  }

  // 4. CNPJ e CEP
  const cnpjMatch = combined.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
  if (cnpjMatch?.[1]) facts.cnpj = cnpjMatch[1];

  const cepMatch = combined.match(/\b(\d{5}-\d{3})\b/);
  if (cepMatch?.[1]) facts.cep = cepMatch[1];

  // 5. JSON-LD PostalAddress / LocalBusiness
  const jsonLdBlocks = rawHtml.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const block of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(block[1]);
      const items = Array.isArray(parsed) ? parsed : parsed?.["@graph"] ? parsed["@graph"] : [parsed];
      for (const node of items) {
        if (!node || typeof node !== "object") continue;
        if (!facts.phone && typeof node.telephone === "string") {
          const d = node.telephone.replace(/\D/g, "").replace(/^55/, "");
          if (d.length >= 10 && d.length <= 11) facts.phone = d;
        }
        if (!facts.email && typeof node.email === "string") facts.email = node.email;
        const addr = node.address;
        if (addr && typeof addr === "object") {
          if (!facts.address && typeof addr.streetAddress === "string") facts.address = addr.streetAddress;
          if (!facts.city && typeof addr.addressLocality === "string") facts.city = addr.addressLocality;
          if (!facts.state && typeof addr.addressRegion === "string") facts.state = addr.addressRegion.slice(0, 2).toUpperCase();
          if (!facts.cep && typeof addr.postalCode === "string") facts.cep = addr.postalCode;
        }
      }
    } catch {
      // Ignora JSON-LD malformado
    }
  }

  // 6. Cores da Marca (meta theme-color + CSS variables + frequência de HEX no HTML/CSS)
  const themeColorMatch = rawHtml.match(/<meta[^>]*name=["']theme-color["'][^>]*content=["'](#[0-9a-fA-F]{3,8})["']/i);
  if (themeColorMatch?.[1]) facts.primaryColor = normalizeHex6(themeColorMatch[1]);

  const cssPrimaryMatch = rawHtml.match(/--(?:primary|brand|color-primary|main-color)\s*:\s*(#[0-9a-fA-F]{3,8})/i);
  if (cssPrimaryMatch?.[1] && !facts.primaryColor) facts.primaryColor = normalizeHex6(cssPrimaryMatch[1]);

  const cssSecondaryMatch = rawHtml.match(/--(?:secondary|brand-secondary|color-secondary)\s*:\s*(#[0-9a-fA-F]{3,8})/i);
  if (cssSecondaryMatch?.[1]) facts.secondaryColor = normalizeHex6(cssSecondaryMatch[1]);

  const cssAccentMatch = rawHtml.match(/--(?:accent|highlight|cta-color)\s*:\s*(#[0-9a-fA-F]{3,8})/i);
  if (cssAccentMatch?.[1]) facts.accentColor = normalizeHex6(cssAccentMatch[1]);

  if (!facts.primaryColor || !facts.secondaryColor) {
    const hexCounts = new Map<string, number>();
    const hexMatches = rawHtml.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
    for (const m of hexMatches) {
      const normalized = normalizeHex6(`#${m[1]}`);
      if (NEUTRAL_HEX_SET.has(normalized.replace(/^#/, ""))) continue;
      hexCounts.set(normalized, (hexCounts.get(normalized) || 0) + 1);
    }
    const rankedHexes = Array.from(hexCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([hex]) => hex);
    if (!facts.primaryColor && rankedHexes[0]) facts.primaryColor = rankedHexes[0];
    if (!facts.secondaryColor && rankedHexes[1] && rankedHexes[1] !== facts.primaryColor) {
      facts.secondaryColor = rankedHexes[1];
    }
    if (!facts.accentColor && rankedHexes[2] && rankedHexes[2] !== facts.primaryColor && rankedHexes[2] !== facts.secondaryColor) {
      facts.accentColor = rankedHexes[2];
    }
  }

  // 7. Tipografia (Google Fonts <link> e font-family)
  const gfMatches = rawHtml.matchAll(/fonts\.googleapis\.com\/css2?\?[^"'\s>]*family=([^"'&>]+)/gi);
  const detectedFonts: string[] = [];
  for (const m of gfMatches) {
    const rawFam = decodeURIComponent(m[1]).split(":")[0].replace(/\+/g, " ").trim();
    if (rawFam && !detectedFonts.includes(rawFam)) detectedFonts.push(rawFam);
  }
  if (detectedFonts[0]) facts.fontHeading = detectedFonts[0];
  if (detectedFonts[1] || detectedFonts[0]) facts.fontBody = detectedFonts[1] || detectedFonts[0];

  // 8. Chave Pix, Formas de Pagamento e Horário de Atendimento (EARS-A04)
  const textOnly = `${rawHtml ? rawHtml.replace(/<[^>]+>/g, " ") : ""} ${scrapedMarkdown || ""}`.replace(/\s+/g, " ").trim();
  const pixMatch = textOnly.match(
    /(?:chave\s*pix|pix\s*:)\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2}|\(?\d{2}\)?\s*9?\d{4}-?\d{4}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  if (pixMatch?.[1]) {
    facts.pixKey = pixMatch[1].trim();
  }

  const detectedMethods: string[] = [];
  if (/\bpix\b/i.test(textOnly)) detectedMethods.push("pix");
  if (/\b(?:cart[ãa]o\s+de\s+cr[ée]dito|cr[ée]dito|visa|mastercard|elo|parcela(?:mos|mento))\b/i.test(textOnly)) {
    detectedMethods.push("credit_card");
  }
  if (/\b(?:cart[ãa]o\s+de\s+d[ée]bito|d[ée]bito)\b/i.test(textOnly)) detectedMethods.push("debit_card");
  if (/\b(?:boleto|carn[êe])\b/i.test(textOnly)) detectedMethods.push("boleto");
  if (/\b(?:dinheiro|esp[ée]cie)\b/i.test(textOnly)) detectedMethods.push("cash");
  if (detectedMethods.length > 0) {
    facts.paymentMethods = Array.from(new Set(detectedMethods));
  }

  const hoursMatch = textOnly.match(
    /(?:hor[áa]rio\s*(?:de\s*atendimento|de\s*funcionamento)?\s*:?\s*)((?:seg(?:unda)?|ter[çc]a|qua(?:rta)?|qui(?:nta)?|sex(?:ta)?|s[áa]b(?:ado)?|dom(?:ingo)?|\d{1,2}h\d{0,2})[^.\n]{4,70})/i
  );
  if (hoursMatch?.[1]) {
    facts.workingHours = hoursMatch[1].trim().slice(0, 120);
  }

  return facts;
}

/**
 * Cria uma sessão Steel.dev para visualização ao vivo (liveViewerUrl estilo Lovable/Copilot).
 */
async function startSteelLiveSession(): Promise<{ sessionId: string; liveViewerUrl: string; apiKey: string } | null> {
  const steelKey = await getNextActiveKey("steel").catch(() => null);
  if (!steelKey?.rawKey) return null;
  try {
    const res = await fetch("https://api.steel.dev/v1/sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Steel-Api-Key": steelKey.rawKey,
      },
      body: JSON.stringify({
        blockAds: true,
        dimensions: { width: 1280, height: 800 },
        sessionTimeout: 120000,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (data?.id && data?.sessionViewerUrl) {
      return {
        sessionId: String(data.id),
        liveViewerUrl: String(data.sessionViewerUrl),
        apiKey: steelKey.rawKey,
      };
    }
  } catch {
    // Sessão ao vivo opcional; screenshots individuais continuam funcionando
  }
  return null;
}

async function releaseSteelSession(session: { sessionId: string; apiKey: string } | null) {
  if (!session?.sessionId || !session?.apiKey) return;
  try {
    await fetch(`https://api.steel.dev/v1/sessions/${encodeURIComponent(session.sessionId)}/release`, {
      method: "POST",
      headers: { "Steel-Api-Key": session.apiKey },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Liberação best-effort
  }
}

async function navigateSteelSession(
  session: { sessionId: string; apiKey: string } | null,
  targetUrl: string
) {
  if (!session?.sessionId || !session?.apiKey || !targetUrl) return;
  try {
    await fetch("https://api.steel.dev/v1/scrape", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Steel-Api-Key": session.apiKey,
      },
      body: JSON.stringify({
        url: targetUrl,
        sessionId: session.sessionId,
        delay: 500,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Navegação ao vivo best-effort
  }
}

export async function persistScreenshotToStorage(
  rawUrlOrDataUri: string,
  jobId: string,
  source: string
): Promise<string> {
  if (!rawUrlOrDataUri) return rawUrlOrDataUri;
  try {
    let buffer: Buffer | null = null;
    let contentType = "image/png";

    if (rawUrlOrDataUri.startsWith("data:image/")) {
      const match = rawUrlOrDataUri.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        contentType = match[1];
        buffer = Buffer.from(match[2], "base64");
      }
    } else if (rawUrlOrDataUri.startsWith("http://") || rawUrlOrDataUri.startsWith("https://")) {
      const res = await fetch(rawUrlOrDataUri, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const ct = res.headers.get("content-type");
        if (ct?.startsWith("image/")) contentType = ct.split(";")[0];
        buffer = Buffer.from(await res.arrayBuffer());
      }
    }

    if (!buffer || buffer.byteLength === 0) return rawUrlOrDataUri;

    const ext = contentType.includes("jpeg") || contentType.includes("jpg") ? "jpg" : "png";
    const filePath = `onboarding-evidence/${jobId}/${source}-${Date.now()}.${ext}`;
    const supabase = getServerClient();
    const { error } = await supabase.storage
      .from("store-assets")
      .upload(filePath, buffer, { contentType, upsert: true });

    if (!error) {
      const { data: pub } = supabase.storage.from("store-assets").getPublicUrl(filePath);
      if (pub?.publicUrl) return pub.publicUrl;
    }
  } catch {
    // Fallback para URL original se Storage estiver indisponível
  }
  return rawUrlOrDataUri;
}

export interface CaptureEvidenceOptions {
  companyNameHint?: string;
  cityHint?: string;
  stateHint?: string;
  instagramHint?: string;
  onProgress?: (event: {
    progressPercent?: number;
    log?: Omit<OnboardingLiveLog, "id" | "time">;
    activeSquad?: string;
    completedSquad?: string;
    screenshot?: OnboardingEvidenceScreenshot;
    liveViewerUrl?: string | null;
    currentBrowsingUrl?: string | null;
  }) => Promise<void>;
}

export async function captureWebEvidence(
  targetUrl: string,
  storeId: string,
  jobId: string,
  options?: CaptureEvidenceOptions
): Promise<ScrapedEvidence> {
  const urlObj = assertSafeUrl(targetUrl);
  const domain = urlObj.hostname.replace(/^www\./, "");
  const isInstagram = domain.includes("instagram.com");

  const emit = async (event: Parameters<NonNullable<CaptureEvidenceOptions["onProgress"]>>[0]) => {
    if (options?.onProgress) {
      await options.onProgress(event).catch(() => {});
    }
  };

  // Inicia sessão de navegador ao vivo (Steel.dev) quando disponível
  const liveSession = await startSteelLiveSession();
  const liveViewerUrl = liveSession?.liveViewerUrl || null;

  try {
    if (liveSession) {
      await navigateSteelSession(liveSession, targetUrl);
    }

    await updateJobProgress(jobId, 10, "processing");
  await emit({
    progressPercent: 10,
    activeSquad: "crawl",
    liveViewerUrl,
    currentBrowsingUrl: targetUrl,
    log: {
      text: liveViewerUrl
        ? `Navegador ao vivo conectado. Acessando ${domain}...`
        : `Acessando ${domain} e extraindo conteúdo público...`,
      squad: "crawl",
      status: "info",
    },
  });

  let scrapedMarkdown = "";
  let rawHtml = "";
  let pageTitle = domain;
  let metaDescription = "";
  let extractionProvider: "firecrawl" | "steel" | "native_fetch" = "native_fetch";
  let screenshotUrl: string | null = null;
  let screenshotBase64: string | null = null;
  let instagramStatus: ScrapedEvidence["instagramStatus"] = undefined;
  let discoveredInstagramUrl: string | null = isInstagram ? targetUrl : null;
  const screenshots: OnboardingEvidenceScreenshot[] = [];

  // A. Firecrawl Scrape Oficial (com screenshot incluso quando disponível)
  const firecrawlKey = await getNextActiveKey("firecrawl").catch(() => null);
  if (firecrawlKey?.rawKey && !isInstagram) {
    try {
      const fcRes = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${firecrawlKey.rawKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: targetUrl,
          formats: ["markdown", "html", "screenshot"],
          onlyMainContent: false,
          waitFor: 1500,
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (fcRes.ok) {
        const fcData = await fcRes.json();
        const data = fcData?.data || {};
        scrapedMarkdown = data.markdown || "";
        rawHtml = data.html || "";
        pageTitle = data.metadata?.title || domain;
        metaDescription = data.metadata?.description || "";
        extractionProvider = "firecrawl";
        if (data.screenshot) {
          screenshotUrl = data.screenshot;
        }
      } else {
        await markKeyError(firecrawlKey.id, `Firecrawl status HTTP ${fcRes.status}`, fcRes.status);
      }
    } catch (e: any) {
      console.warn("[OnboardingPipeline] Firecrawl falhou:", e?.message);
    }
  }

  // B. Fallback Nativo com Fetch e Metadados
  if (!scrapedMarkdown) {
    try {
      const fetchRes = await fetch(targetUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(12000),
      });

      if (fetchRes.ok) {
        const html = await fetchRes.text();
        rawHtml = html;

        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (titleMatch && titleMatch[1]) pageTitle = titleMatch[1].trim();

        const descMatch =
          html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
        if (descMatch && descMatch[1]) metaDescription = descMatch[1].trim();

        scrapedMarkdown = html
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
          .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 10000);

        extractionProvider = "native_fetch";
      }
    } catch (fetchErr: any) {
      console.warn("[OnboardingPipeline] Fetch nativo falhou:", fetchErr?.message);
    }
  }

  // B2. Steel.dev /v1/scrape (Navegador Headless Real para Instagram e SPAs quando texto veio vazio/curto)
  if (!scrapedMarkdown || scrapedMarkdown.length < 200) {
    const steelKey = await getNextActiveKey("steel").catch(() => null);
    if (steelKey?.rawKey) {
      try {
        const steelScrapeRes = await fetch("https://api.steel.dev/v1/scrape", {
          method: "POST",
          headers: {
            "Steel-Api-Key": steelKey.rawKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            url: targetUrl,
            format: ["markdown", "html"],
            screenshot: true,
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (steelScrapeRes.ok) {
          const sJson = await steelScrapeRes.json().catch(() => null);
          const sContent = sJson?.content || sJson?.data || sJson || {};
          const sMarkdown = String(sContent.markdown || "").trim();
          const sHtml = String(sContent.html || "").trim();
          if (sMarkdown.length > scrapedMarkdown.length) {
            scrapedMarkdown = sMarkdown.slice(0, 10000);
          }
          if (sHtml.length > rawHtml.length) {
            rawHtml = sHtml;
            const titleMatch = sHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
            if (titleMatch?.[1]) pageTitle = titleMatch[1].trim();
            const descMatch =
              sHtml.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i) ||
              sHtml.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
            if (descMatch?.[1]) metaDescription = descMatch[1].trim();
          }
          const rawShot = sJson?.screenshot?.url || sJson?.screenshot || sContent?.screenshot || null;
          if (!screenshotUrl && typeof rawShot === "string" && rawShot) {
            screenshotUrl = rawShot;
          }
          extractionProvider = "steel";
        }
      } catch (steelScrapeErr: any) {
        console.warn("[OnboardingPipeline] Steel /v1/scrape falhou:", steelScrapeErr?.message);
      }
    }
  }

  // C. Captura de Screenshot Real do Site / URL principal
  if (!screenshotUrl) {
    const mainShot = await captureScreenshotWithFallback(targetUrl);
    if (mainShot) {
      screenshotUrl = mainShot.screenshotUrl;
      screenshotBase64 = mainShot.screenshotBase64;
      if (mainShot.provider === "steel") extractionProvider = "steel";
    }
  }

  if (screenshotUrl) {
    screenshotUrl = await persistScreenshotToStorage(screenshotUrl, jobId, isInstagram ? "instagram" : "site");
    const shotEntry: OnboardingEvidenceScreenshot = {
      source: isInstagram ? "instagram" : "site",
      label: isInstagram ? "Instagram" : "Site Oficial",
      url: targetUrl,
      screenshotUrl,
      capturedAt: new Date().toISOString(),
    };
    screenshots.push(shotEntry);
    await emit({
      progressPercent: 22,
      completedSquad: "crawl",
      screenshot: shotEntry,
      log: {
        text: `Conteúdo e print de ${domain} capturados com sucesso.`,
        squad: "crawl",
        status: "success",
      },
    });
  } else {
    await emit({
      progressPercent: 22,
      completedSquad: "crawl",
      log: {
        text: `Conteúdo de ${domain} extraído via ${extractionProvider}.`,
        squad: "crawl",
        status: "success",
      },
    });
  }

  await updateJobProgress(jobId, 25, "processing");

  // D. Tratamento de Instagram (fornecido diretamente OU descoberto no site)
  let discoveredIgOgImage: string | null = null;
  if (isInstagram) {
    const isLoginWalled = !scrapedMarkdown || scrapedMarkdown.length < 200 || scrapedMarkdown.includes("login");
    instagramStatus = {
      isInstagram: true,
      loginWalled: isLoginWalled,
      publicBio: metaDescription || undefined,
      warning: isLoginWalled
        ? "Instagram bloqueou acesso profundo via login wall. Analisando metadados públicos e bio visível."
        : undefined,
    };
    const directPublicPosts = extractPublicInstagramPostUrls(`${rawHtml}\n${scrapedMarkdown}`, 3);
    if (directPublicPosts.length > 0) {
      const settledDirectPosts = await Promise.allSettled(
        directPublicPosts.map(async (postUrl, idx) => {
          const postShot = await captureScreenshotWithFallback(postUrl);
          if (!postShot?.screenshotUrl) return null;
          const persistedPostUrl = await persistScreenshotToStorage(
            postShot.screenshotUrl,
            jobId,
            `instagram_post_${idx + 1}`,
          );
          return {
            source: "instagram_post" as const,
            label: `Post Público #${idx + 1}`,
            url: postUrl,
            screenshotUrl: persistedPostUrl,
            capturedAt: new Date().toISOString(),
          };
        }),
      );
      for (const r of settledDirectPosts) {
        if (r.status === "fulfilled" && r.value) screenshots.push(r.value);
      }
    }
    await emit({
      progressPercent: 30,
      activeSquad: "instagram",
      completedSquad: "instagram",
      log: {
        text: isLoginWalled
          ? "Instagram analisado via metadados públicos e print."
          : "Perfil do Instagram capturado com sucesso.",
        squad: "instagram",
        status: isLoginWalled ? "warning" : "success",
      },
    });
  } else {
    // Procura link do Instagram no site ou usa hint informado pelo usuário
    const hintHandle = options?.instagramHint?.replace(/^@/, "").trim();
    const detectedIg = hintHandle
      ? { url: `https://www.instagram.com/${hintHandle}/`, handle: hintHandle }
      : extractInstagramUrlFromContent(`${rawHtml}\n${scrapedMarkdown}`);

    if (detectedIg) {
      discoveredInstagramUrl = detectedIg.url;
      await emit({
        progressPercent: 28,
        activeSquad: "instagram",
        log: {
          text: `Instagram encontrado (@${detectedIg.handle}). Acessando perfil e tirando print...`,
          squad: "instagram",
          status: "info",
        },
      });

      let igBio = "";
      let igHtml = "";
      try {
        await emit({
          progressPercent: 29,
          currentBrowsingUrl: detectedIg.url,
        });
        const igRes = await fetch(detectedIg.url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (igRes.ok) {
          igHtml = await igRes.text();
          const igDesc = igHtml.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
          if (igDesc?.[1]) igBio = igDesc[1].trim();
          const igImg = igHtml.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
          if (igImg?.[1]) discoveredIgOgImage = igImg[1].trim();
        }
      } catch {
        // Fallback silencioso para metadados do Instagram
      }

      if (liveSession) {
        await navigateSteelSession(liveSession, detectedIg.url);
      }
      const igShot = await captureScreenshotWithFallback(detectedIg.url);
      let igShotEntry: OnboardingEvidenceScreenshot | undefined;
      if (igShot) {
        const persistedIgShotUrl = await persistScreenshotToStorage(igShot.screenshotUrl, jobId, "instagram");
        igShotEntry = {
          source: "instagram",
          label: `Instagram (@${detectedIg.handle})`,
          url: detectedIg.url,
          screenshotUrl: persistedIgShotUrl,
          capturedAt: new Date().toISOString(),
        };
        screenshots.push(igShotEntry);
      }

      // Captura prints de até 3 posts públicos do Instagram e persiste no Supabase Storage
      const publicPostUrls = extractPublicInstagramPostUrls(`${igHtml}\n${rawHtml}\n${scrapedMarkdown}`, 3);
      if (publicPostUrls.length > 0) {
        const settledPostShots = await Promise.allSettled(
          publicPostUrls.map(async (postUrl, idx) => {
            const postShot = await captureScreenshotWithFallback(postUrl);
            if (!postShot?.screenshotUrl) return null;
            const persistedPostUrl = await persistScreenshotToStorage(
              postShot.screenshotUrl,
              jobId,
              `instagram_post_${idx + 1}`,
            );
            const entry: OnboardingEvidenceScreenshot = {
              source: "instagram_post",
              label: `Post Público #${idx + 1} (@${detectedIg.handle})`,
              url: postUrl,
              screenshotUrl: persistedPostUrl,
              capturedAt: new Date().toISOString(),
            };
            return entry;
          }),
        );
        for (const r of settledPostShots) {
          if (r.status === "fulfilled" && r.value) {
            screenshots.push(r.value);
          }
        }
      }

      instagramStatus = {
        isInstagram: true,
        loginWalled: !igBio,
        publicBio: igBio || undefined,
        warning: !igBio
          ? "Instagram limitou leitura profunda via login wall; utilizando metadados públicos e print."
          : undefined,
      };
      if (igBio) {
        scrapedMarkdown = `${scrapedMarkdown}\n\n[Instagram @${detectedIg.handle}]: ${igBio}`.slice(0, 10000);
      }

      await emit({
        progressPercent: 34,
        completedSquad: "instagram",
        screenshot: igShotEntry,
        log: {
          text: igShotEntry
            ? `Print do Instagram (@${detectedIg.handle}) capturado com sucesso.`
            : instagramStatus.warning || `Perfil @${detectedIg.handle} verificado.`,
          squad: "instagram",
          status: igShotEntry ? "success" : "warning",
        },
      });
    } else {
      await emit({
        progressPercent: 34,
        completedSquad: "instagram",
        log: {
          text: "Nenhum perfil do Instagram encontrado nos links do site.",
          squad: "instagram",
          status: "warning",
        },
      });
    }
  }

  // E. Captura de Screenshot do Google Meu Negócio / Google Maps
  const cleanBrandName = extractCleanBrandName(rawHtml, pageTitle, domain);
  const searchName = (options?.companyNameHint || cleanBrandName || domain).trim();
  const locationParts = [options?.cityHint, options?.stateHint].filter(Boolean).join(", ");
  const gmbQuery = [searchName, locationParts].filter(Boolean).join(" ");
  const gmbMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gmbQuery)}`;

  await emit({
    progressPercent: 38,
    activeSquad: "google",
    currentBrowsingUrl: gmbMapsUrl,
    log: {
      text: `Consultando Google Meu Negócio para "${gmbQuery}" e capturando print...`,
      squad: "google",
      status: "info",
    },
  });

  if (liveSession) {
    await navigateSteelSession(liveSession, gmbMapsUrl);
  }
  const gmbShot = await captureScreenshotWithFallback(gmbMapsUrl);
  let gmbShotEntry: OnboardingEvidenceScreenshot | undefined;
  if (gmbShot) {
    const persistedGmbShotUrl = await persistScreenshotToStorage(gmbShot.screenshotUrl, jobId, "google_business");
    gmbShotEntry = {
      source: "google_business",
      label: "Google Meu Negócio",
      url: gmbMapsUrl,
      screenshotUrl: persistedGmbShotUrl,
      capturedAt: new Date().toISOString(),
    };
    screenshots.push(gmbShotEntry);
  }

  const igProfileImgFallback = isInstagram
    ? rawHtml.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] || null
    : discoveredIgOgImage;
  const bestLogoUrl = extractBestLogoUrl(rawHtml, targetUrl, igProfileImgFallback);
  const bestCoverUrl = extractCoverImageUrl(rawHtml, targetUrl);
  const postShotsAsCaptured: OnboardingCapturedPost[] = screenshots
    .filter((s) => s.source === "instagram_post")
    .slice(0, 3)
    .map((s) => ({
      title: s.label,
      imageUrl: s.screenshotUrl,
      sourceUrl: s.url,
      source: "instagram" as const,
    }));
  const extractedGalleryPosts = extractGalleryAndPostImages(
    rawHtml,
    targetUrl,
    isInstagram ? "instagram" : "site",
    6,
  );
  // Persiste até 3 imagens de posts/galeria no Supabase Storage quando não houve print de post público
  const persistedGalleryPosts: OnboardingCapturedPost[] = [];
  const toPersist = extractedGalleryPosts.slice(0, Math.max(0, 3 - postShotsAsCaptured.length));
  if (toPersist.length > 0) {
    const settledGallery = await Promise.allSettled(
      toPersist.map(async (item, idx) => ({
        ...item,
        imageUrl: await persistScreenshotToStorage(item.imageUrl, jobId, `public_post_${idx + 1}`),
      })),
    );
    for (const r of settledGallery) {
      if (r.status === "fulfilled" && r.value) persistedGalleryPosts.push(r.value);
    }
  }
  const capturedPosts: OnboardingCapturedPost[] = [
    ...postShotsAsCaptured,
    ...persistedGalleryPosts,
    ...extractedGalleryPosts.slice(toPersist.length),
  ].slice(0, 6);

  await emit({
    progressPercent: 42,
    completedSquad: "google",
    screenshot: gmbShotEntry,
    log: {
      text: [
        gmbShotEntry ? "Google Meu Negócio consultado e print capturado" : "Consulta pública ao Google Meu Negócio concluída",
        bestLogoUrl ? "Logo em alta resolução identificada" : null,
        capturedPosts.length > 0 ? `${capturedPosts.length} imagens/posts de prova visual extraídos` : null,
      ]
        .filter(Boolean)
        .join(" • ") + ".",
      squad: "google",
      status: gmbShotEntry ? "success" : "info",
    },
  });

  await updateJobProgress(jobId, 42, "processing");

  const deterministicFacts = extractDeterministicFactsFromHtml(rawHtml, scrapedMarkdown);
  const deterministicSummaryLines = [
    deterministicFacts.whatsapp ? `WhatsApp detectado no HTML: ${deterministicFacts.whatsapp}` : "",
    deterministicFacts.phone ? `Telefone detectado no HTML: ${deterministicFacts.phone}` : "",
    deterministicFacts.email ? `E-mail detectado no HTML: ${deterministicFacts.email}` : "",
    deterministicFacts.cnpj ? `CNPJ detectado: ${deterministicFacts.cnpj}` : "",
    deterministicFacts.cep ? `CEP detectado: ${deterministicFacts.cep}` : "",
    deterministicFacts.address ? `Endereço detectado: ${deterministicFacts.address}` : "",
    deterministicFacts.city ? `Cidade detectada: ${deterministicFacts.city}` : "",
    deterministicFacts.state ? `Estado detectado: ${deterministicFacts.state}` : "",
  ].filter(Boolean);
  const enrichedMarkdown = deterministicSummaryLines.length > 0
    ? `${scrapedMarkdown}\n\n[DADOS ESTRUTURADOS EXTRAÍDOS]:\n${deterministicSummaryLines.join("\n")}`
    : scrapedMarkdown;

  return {
    sourceUrl: targetUrl,
    domain,
    pageTitle,
    cleanBrandName,
    metaDescription,
    scrapedMarkdown: enrichedMarkdown.slice(0, 8000),
    rawTextSample: enrichedMarkdown.slice(0, 3500),
    screenshotUrl,
    screenshotBase64,
    screenshots,
    capturedPosts,
    instagramUrl: discoveredInstagramUrl,
    logoUrl: bestLogoUrl,
    coverUrl: bestCoverUrl,
    liveViewerUrl,
    extractionProvider,
    deterministicFacts,
    instagramStatus,
  };
  } finally {
    await releaseSteelSession(liveSession);
  }
}

// ============================================================
// 5. Etapa 2: Integração Google Meu Negócio / Places
// ============================================================

export async function fetchGoogleBusinessEvidence(
  storeId: string,
  businessName: string,
  publicFallback?: { address?: string; city?: string; state?: string; hasMapScreenshot?: boolean }
): Promise<ScrapedEvidence["googleBusiness"]> {
  const supabase = getServerClient();

  // 1. Verifica conexão oficial no banco (google_business_connections) quando storeId existir
  if (storeId) {
    try {
      const { data: conn } = await supabase
        .from("google_business_connections")
        .select("id, google_location_id, google_location_name, access_token, status")
        .eq("company_id", storeId)
        .eq("status", "active")
        .maybeSingle();

      if (conn?.access_token && conn?.google_location_id) {
        const gmbUrl = `https://mybusinessbusinessinformation.googleapis.com/v1/${conn.google_location_id}`;
        const res = await fetch(gmbUrl, {
          headers: { Authorization: `Bearer ${conn.access_token}` },
          signal: AbortSignal.timeout(8000),
        });

        if (res.ok) {
          const gmbData = await res.json();
          return {
            found: true,
            source: "connected_account",
            name: gmbData.title || businessName,
            address: gmbData.storefrontAddress?.addressLines?.join(", "),
            categories: gmbData.categories?.primaryCategory?.displayName
              ? [gmbData.categories.primaryCategory.displayName]
              : [],
          };
        }
      }
    } catch (e: any) {
      console.warn("[OnboardingPipeline] Falha ao consultar conta conectada Google:", e?.message);
    }
  }

  // 2. Fallback público real baseado em JSON-LD / endereço extraído e print do Google Maps (sem inventar notas/reviews)
  const fallbackAddress = [publicFallback?.address, publicFallback?.city, publicFallback?.state]
    .filter(Boolean)
    .join(", ");
  if (fallbackAddress || publicFallback?.hasMapScreenshot) {
    return {
      found: true,
      source: "public_search",
      name: businessName,
      address: fallbackAddress || undefined,
    };
  }

  // 3. Se não houver evidência pública nem conexão, não inventa dados falsos
  return {
    found: false,
    source: "not_found",
  };
}

// ============================================================
// 6. Etapa 3: Concílio de IAs (4 Squads Especializados)
// ============================================================

/**
 * Squad 1: Design & Identidade Visual
 * Inspirado nas diretrizes do Brand Sprint e Semiótica do ENGIOS/brand.agent.ts
 */
export async function runDesignSquad(evidence: ScrapedEvidence): Promise<DesignSquadResult> {
  const systemPrompt = `Você é a Bia Brand Kit — Diretora de Design Estratégico e PhD em Semiótica do Waesy.
Sua missão é extrair rigorosamente a identidade visual da marca a partir das evidências reais coletadas.
Regras Absolutas:
1. Responda ESTRITAMENTE em formato JSON compatível com o schema esperado.
2. Extraia paleta primária, secundária e de destaque em códigos HEX válidos (#RRGGBB).
3. Sugira tipografia com famílias canônicas do Google Fonts (ex: Inter, Plus Jakarta Sans, Outfit, DM Sans, Playfair Display).
4. Não estime confiança. Não fabrique evidências; campos sem base devem ficar vazios.
5. Se a fonte não permitir identificar uma cor, devolva string vazia; nunca invente paleta.`;

  const userPrompt = `Evidências Coletadas:
Domínio: ${evidence.domain}
Título da Página: ${evidence.pageTitle}
Descrição: ${evidence.metaDescription || "N/A"}
Texto Extraído:
${evidence.rawTextSample.slice(0, 2000)}
Screenshot capturado: ${evidence.screenshotUrl || "Nenhum print disponível"}

Retorne o JSON:
{
  "brand_name": "",
  "primary_color": "",
  "secondary_color": "",
  "accent_color": "",
  "background_color": "",
  "typography": {
    "heading": "",
    "body": ""
  },
  "visual_style": "",
  "confidence": null,
  "evidence": []
}`;

  try {
    const hasVisionImage = Boolean(evidence.screenshotBase64);
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.2,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: hasVisionImage ? "vision" : "fast_json",
      images: evidence.screenshotBase64
        ? [{ mimeType: "image/png", base64: evidence.screenshotBase64 }]
        : undefined,
    });

    const parsed = res.parsedJson || {};
    return {
      brand_name: typeof parsed.brand_name === "string" ? parsed.brand_name : "",
      primary_color: typeof parsed.primary_color === "string" ? parsed.primary_color : "",
      secondary_color: typeof parsed.secondary_color === "string" ? parsed.secondary_color : "",
      accent_color: typeof parsed.accent_color === "string" ? parsed.accent_color : "",
      background_color: typeof parsed.background_color === "string" ? parsed.background_color : "",
      typography: {
        heading: parsed.typography?.heading || "",
        body: parsed.typography?.body || "",
      },
      visual_style: typeof parsed.visual_style === "string" ? parsed.visual_style : "",
      confidence: null,
      evidence: [],
    };
  } catch (err) {
    console.warn("[OnboardingPipeline] Squad Design falhou, usando fallback seguro:", err);
    return {
      brand_name: evidence.cleanBrandName || "",
      primary_color: "",
      secondary_color: "",
      accent_color: "",
      background_color: "",
      typography: { heading: "", body: "" },
      visual_style: "",
      confidence: null,
      evidence: [],
    };
  }
}

/**
 * Squad 2: Copy & Comunicação
 * Portado de ENGIOS (brand.agent.ts) — Arquétipos de Jung, Do/Don't words, Tom de Voz.
 */
export async function runCopySquad(evidence: ScrapedEvidence): Promise<CopySquadResult> {
  const systemPrompt = `Você é o Estrategista-Chefe de Comunicação e Tom de Voz do Waesy.
Analise a linguagem explícita da empresa. Arquétipos, público, pilares e tom são hipóteses interpretativas, não fatos observados nem perfil validado de clientes. Se a fonte for insuficiente, use campos vazios.
Regras:
1. Determine o arquétipo junguiano principal (ex: O Criador, O Cuidador, O Herói, O Sábio, O Rebelde, O Explorador, O Mago, O Governante, O Amante, O Cara Comum).
2. Defina 4 adjetivos de tom de voz.
3. Crie regras claras de tom: Como a marca fala vs Como NÃO fala.
4. Liste palavras obrigatórias (do_words) e vocabulário proibido (dont_words).
5. Forneça 3 pilares editoriais de conteúdo.
6. Gere bio/tagline somente se as fontes permitirem; caso contrário use strings vazias.
7. Retorne JSON sem confiança numérica ou evidências inventadas.`;

  const userPrompt = `Material da Empresa:
URL: ${evidence.sourceUrl}
Título: ${evidence.pageTitle}
Bio detectada: ${evidence.metaDescription || "N/A"}
Texto:
${evidence.rawTextSample.slice(0, 2500)}

Retorne o JSON:
{
  "tone_of_voice": "",
  "tone_adjectives": [],
  "archetype": "",
  "archetype_justification": "",
  "tone_rules": [],
  "do_words": [],
  "dont_words": [],
  "content_pillars": [],
  "bio_concise": "",
  "tagline": "",
  "confidence": null,
  "evidence": []
}`;

  try {
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.3,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: "fast_json",
    });

    const parsed = res.parsedJson || {};
    return {
      tone_of_voice: typeof parsed.tone_of_voice === "string" ? parsed.tone_of_voice : "",
      tone_adjectives: Array.isArray(parsed.tone_adjectives) ? parsed.tone_adjectives : [],
      archetype: typeof parsed.archetype === "string" ? parsed.archetype : "",
      archetype_justification: typeof parsed.archetype_justification === "string" ? parsed.archetype_justification : "",
      tone_rules: Array.isArray(parsed.tone_rules) ? parsed.tone_rules : [],
      do_words: Array.isArray(parsed.do_words) ? parsed.do_words : [],
      dont_words: Array.isArray(parsed.dont_words) ? parsed.dont_words : [],
      content_pillars: Array.isArray(parsed.content_pillars) ? parsed.content_pillars : [],
      bio_concise: typeof parsed.bio_concise === "string" ? parsed.bio_concise : (evidence.metaDescription ? evidence.metaDescription.slice(0, 180) : ""),
      tagline: typeof parsed.tagline === "string" ? parsed.tagline : "",
      confidence: null,
      evidence: [],
    };
  } catch (err) {
    console.warn("[OnboardingPipeline] Squad Copy falhou, usando fallback seguro:", err);
    return {
      tone_of_voice: "",
      tone_adjectives: [],
      archetype: "",
      archetype_justification: "",
      tone_rules: [],
      do_words: [],
      dont_words: [],
      content_pillars: [],
      bio_concise: evidence.metaDescription ? evidence.metaDescription.slice(0, 180) : "",
      tagline: "",
      confidence: null,
      evidence: [],
    };
  }
}

/**
 * Squad 3: Publicidade & PR
 */
export async function runPrSquad(evidence: ScrapedEvidence): Promise<PrSquadResult> {
  const systemPrompt = `Você é o Diretor de Publicidade e Relações Públicas do Waesy.
Sua função é elaborar hipóteses de posicionamento a partir das fontes fornecidas; não afirme exclusividade, superioridade ou reputação não demonstrada.
Regras:
1. Posicionamento na fórmula: "Para [público-alvo], a [marca] é a [categoria] que entrega [benefício principal] porque [prova/diferencial]".
2. Proposta de valor clara em 1 frase.
3. Resumo da reputação baseado em dados reais de avaliações se presentes ou honestidade se ausentes.
4. Retorne apenas JSON com confidence e evidence[].`;

  const userPrompt = `Dados coletados da empresa:
Título: ${evidence.pageTitle}
Google Business Conectado: ${evidence.googleBusiness?.found ? "Sim" : "Não"}
Texto do site:
${evidence.rawTextSample.slice(0, 2000)}

Retorne o JSON:
{
  "positioning_statement": "",
  "value_proposition": "",
  "reputation_summary": "",
  "confidence": null,
  "evidence": []
}`;

  try {
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.25,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: "fast_json",
    });

    const parsed = res.parsedJson || {};
    return {
      positioning_statement: typeof parsed.positioning_statement === "string" ? parsed.positioning_statement : "",
      value_proposition: typeof parsed.value_proposition === "string" ? parsed.value_proposition : "",
      reputation_summary: typeof parsed.reputation_summary === "string" ? parsed.reputation_summary : (evidence.googleBusiness?.rating != null ? `Avaliação média ${evidence.googleBusiness.rating} no Google.` : ""),
      confidence: null,
      evidence: [],
    };
  } catch (err) {
    console.warn("[OnboardingPipeline] Squad PR falhou, usando fallback seguro:", err);
    return {
      positioning_statement: "",
      value_proposition: "",
      reputation_summary: evidence.googleBusiness?.rating != null ? `Avaliação média ${evidence.googleBusiness.rating} no Google.` : "",
      confidence: null,
      evidence: [],
    };
  }
}

/**
 * Squad 4: Estrategista de Negócios (SWOT, Business Model Canvas e 7 Pecados)
 * Portado de ENGIOS (frameworks.ts) e Waesy (seven-sins-simlab.functions.ts).
 */
export async function runBusinessStrategistSquad(evidence: ScrapedEvidence): Promise<BusinessStrategistSquadResult> {
  const systemPrompt = `Você é o Estrategista de Negócios Sênior do Waesy.
Sua missão é produzir um rascunho analítico, baseado somente nas evidências fornecidas. Separe fatos de hipóteses e marque hipóteses no próprio texto; não trate o output como pesquisa de mercado ou validação de clientes. Campos sem suporte ficam vazios.
1. Business Model Canvas (9 blocos fundamentais: proposta de valor, segmentos, canais, relacionamento, fontes de receita, recursos, atividades, parceiros, estrutura de custos).
2. Matriz SWOT com hipóteses identificadas; sem base suficiente, devolva listas vazias. Não force quantidade mínima.
3. Canvas dos 7 Pecados Capitais: gere ganchos persuasivos para cada um dos 7 pecados (orgulho, ganancia, luxuria, inveja, gula, ira, preguica) adaptados especificamente para esta empresa.
4. Retorne JSON sem confiança numérica nem evidências inventadas.`;

  const userPrompt = `Empresa:
Domínio: ${evidence.domain}
Título: ${evidence.pageTitle}
Descrição: ${evidence.metaDescription || "N/A"}
Texto Mapeado:
${evidence.rawTextSample.slice(0, 2500)}

Retorne o JSON estrito:
{
  "business_model": {
    "value_proposition": "",
    "target_segments": [],
    "customer_relationships": [],
    "distribution_channels": [],
    "key_activities": [],
    "key_resources": [],
    "key_partners": [],
    "cost_structure": [],
    "revenue_streams": []
  },
  "swot": {
    "strengths": [],
    "weaknesses": [],
    "opportunities": [],
    "threats": []
  },
  "seven_sins_hooks": {
    "orgulho": "",
    "ganancia": "",
    "luxuria": "",
    "inveja": "",
    "gula": "",
    "ira": "",
    "preguica": ""
  },
  "confidence": null,
  "evidence": []
}`;

  try {
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.3,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: "fast_json",
    });

    const parsed = res.parsedJson || {};
    const swot = parsed.swot || {};
    const bmc = parsed.business_model || {};
    const sins = parsed.seven_sins_hooks || {};

    return {
      business_model: {
        value_proposition: typeof bmc.value_proposition === "string" ? bmc.value_proposition : "",
        target_segments: Array.isArray(bmc.target_segments) ? bmc.target_segments : [],
        customer_relationships: Array.isArray(bmc.customer_relationships) ? bmc.customer_relationships : [],
        distribution_channels: Array.isArray(bmc.distribution_channels) ? bmc.distribution_channels : [],
        key_activities: Array.isArray(bmc.key_activities) ? bmc.key_activities : [],
        key_resources: Array.isArray(bmc.key_resources) ? bmc.key_resources : [],
        key_partners: Array.isArray(bmc.key_partners) ? bmc.key_partners : [],
        cost_structure: Array.isArray(bmc.cost_structure) ? bmc.cost_structure : [],
        revenue_streams: Array.isArray(bmc.revenue_streams) ? bmc.revenue_streams : [],
      },
      swot: {
        strengths: Array.isArray(swot.strengths) ? swot.strengths : [],
        weaknesses: Array.isArray(swot.weaknesses) ? swot.weaknesses : [],
        opportunities: Array.isArray(swot.opportunities) ? swot.opportunities : [],
        threats: Array.isArray(swot.threats) ? swot.threats : [],
      },
      seven_sins_hooks: {
        orgulho: typeof sins.orgulho === "string" ? sins.orgulho : "",
        ganancia: typeof sins.ganancia === "string" ? sins.ganancia : "",
        luxuria: typeof sins.luxuria === "string" ? sins.luxuria : "",
        inveja: typeof sins.inveja === "string" ? sins.inveja : "",
        gula: typeof sins.gula === "string" ? sins.gula : "",
        ira: typeof sins.ira === "string" ? sins.ira : "",
        preguica: typeof sins.preguica === "string" ? sins.preguica : "",
      },
      confidence: null,
      evidence: [],
    };
  } catch (err) {
    console.warn("[OnboardingPipeline] Squad Estratégia falhou, usando fallback seguro:", err);
    return {
      business_model: {
        value_proposition: "",
        target_segments: [],
        customer_relationships: [],
        distribution_channels: [],
        key_activities: [],
        key_resources: [],
        key_partners: [],
        cost_structure: [],
        revenue_streams: [],
      },
      swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
      seven_sins_hooks: {
        orgulho: "",
        ganancia: "",
        luxuria: "",
        inveja: "",
        gula: "",
        ira: "",
        preguica: "",
      },
      confidence: null,
      evidence: [],
    };
  }
}

/**
 * Squad 5: Analista de Mercado
 * Portado de ENGIOS (sherlock.agent.ts) — Inteligência competitiva e análise de concorrência.
 */
export async function runMarketAnalystSquad(evidence: ScrapedEvidence): Promise<MarketAnalystSquadResult> {
  const systemPrompt = `Você é o Sherlock — Analista de Inteligência Competitiva e OSINT do Waesy.
Analise somente o texto do próprio site recebido. Esta etapa não consulta buscadores nem páginas de concorrentes; não apresente análise como pesquisa competitiva completa.
Regras:
1. Liste concorrentes somente quando identificados nas fontes fornecidas; se nenhum for identificado, devolva lista vazia. Não use categorias genéricas como concorrentes.
2. Diferenciais e oportunidades sem prova devem ser rotulados como hipóteses; sem base, devolva listas vazias.
3. Retorne JSON sem confiança numérica nem evidências inventadas.`;

  const userPrompt = `Dados da Empresa:
Domínio: ${evidence.domain}
Título: ${evidence.pageTitle}
Texto do Site:
${evidence.rawTextSample.slice(0, 2000)}

Retorne o JSON:
{
  "direct_competitors": [

  ],
  "competitive_differentials": [],
  "market_opportunities": [],
  "confidence": null,
  "evidence": []
}`;

  try {
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.25,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: "fast_json",
    });

    const parsed = res.parsedJson || {};
    return {
      direct_competitors: Array.isArray(parsed.direct_competitors) ? parsed.direct_competitors : [],
      competitive_differentials: Array.isArray(parsed.competitive_differentials) ? parsed.competitive_differentials : [],
      market_opportunities: Array.isArray(parsed.market_opportunities) ? parsed.market_opportunities : [],
      confidence: null,
      evidence: [],
    };
  } catch (err) {
    console.warn("[OnboardingPipeline] Squad Mercado falhou, usando fallback seguro:", err);
    return {
      direct_competitors: [],
      competitive_differentials: [],
      market_opportunities: [],
      confidence: null,
      evidence: [],
    };
  }
}

// ============================================================
// 7. Etapa 4: Juiz Final e Consolidador
// ============================================================

export async function runConsolidationAndJudge(
  evidence: ScrapedEvidence,
  design: DesignSquadResult,
  copy: CopySquadResult,
  pr: PrSquadResult,
  biz: BusinessStrategistSquadResult,
  market: MarketAnalystSquadResult
): Promise<FinalConsolidatedBriefing> {
  // Extração de produtos genuínos caso o texto contenha catálogo
  const systemPrompt = `Você é o Juiz Final do Concílio de IAs do Waesy.
Sua missão é produzir um rascunho de briefing para revisão humana; a IA não é fonte de verdade nem pesquisador externo nesta etapa.
Regras Absolutas:
1. Extraia até 6 produtos, pacotes, serviços ou ofertas reais mencionados no site (ex: { "name": "...", "description": "...", "price_cents": 0, "category": "..." }). Se o preço em R$ aparecer explicitamente, converta para centavos (ex: R$ 1.290,00 -> 129000). Se não houver preço explícito, use price_cents: 0 ("Sob consulta"). PROIBIDO inventar itens que não estejam no texto.
2. Contato: extraia WhatsApp (apenas dígitos), telefone, e-mail, cidade, estado (UF 2 letras) e endereço se mencionados. Se ausente, deixe null sem inventar.
3. Se algum campo crucial não tiver evidência factual suficiente, anote no array unconfirmed_fields.
4. Retorne estritamente o JSON final consolidado.`;

  const userPrompt = `Achados dos Squads:
- Design: Marca "${design.brand_name}", Paleta: ${design.primary_color}, ${design.secondary_color}, Estilo: ${design.visual_style}
- Copy: Tom "${copy.tone_of_voice}", Arquétipo "${copy.archetype}", Bio: "${copy.bio_concise}"
- PR: Posicionamento: "${pr.positioning_statement}"
- Negócios: Proposta "${biz.business_model.value_proposition}", SWOT forças: ${biz.swot.strengths.join(", ")}
- Concorrência: ${market.direct_competitors.map((c) => c.name).join(", ")}

Texto Bruto Original para checagem de fatos e catálogo:
${evidence.scrapedMarkdown?.slice(0, 4000) || evidence.rawTextSample}

Retorne o JSON Consolidado (use em "category" um destes IDs exatos: "events", "turismo", "gastronomia", "servicos", "hospedagem", "equipamentos", "comercio", "salao", "barbearia", "clinica", "oficina", "contabilidade", "advocacia", "outros"):
{
  "company_name": "${design.brand_name || evidence.cleanBrandName || ""}",
  "category": "",
  "bio": "",
  "tagline": "",
  "suggested_products": [],
  "contact": {
    "whatsapp": null,
    "phone": null,
    "email": null,
    "city": null,
    "state": null,
    "address": null
  },
  "unconfirmed_fields": []
}`;

  let parsed: Record<string, any> = {};
  try {
    const res = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt,
      responseFormat: "json_object",
      temperature: 0.15,
      ownerId: evidence.ownerId,
      storeId: evidence.storeId,
      feature: "magic_onboarding",
      taskType: "fast_json",
    });
    parsed = res.parsedJson || {};
  } catch (err) {
    console.warn("[OnboardingPipeline] Juiz Final falhou, usando consolidação determinística dos squads:", err);
  }

  const contact = parsed.contact || {};
  const normalizeForMatch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const sourceText = normalizeForMatch([
    evidence.sourceUrl,
    evidence.pageTitle,
    evidence.cleanBrandName || "",
    evidence.metaDescription || "",
    evidence.scrapedMarkdown || "",
    evidence.rawTextSample,
  ].join("\n"));
  const rawProducts = Array.isArray(parsed.suggested_products) ? parsed.suggested_products : [];
  const suggestedProducts = rawProducts
    .filter((item: any) => {
      if (!item || typeof item.name !== "string" || item.name.trim().length < 3) return false;
      const productName = normalizeForMatch(item.name);
      return sourceText.includes(productName);
    })
    .map((item: any) => {
      const rawCents = parseBrlPriceToCents(item.price_cents ?? item.price ?? item.price_brl);
      if (rawCents <= 0) {
        return {
          name: String(item.name).trim(),
          description: typeof item.description === "string" && item.description.trim() ? item.description.trim() : String(item.name).trim(),
          price_cents: 0,
          category: typeof item.category === "string" ? item.category : undefined,
        };
      }
      const brlDot = (rawCents / 100).toFixed(2);
      const brlComma = brlDot.replace(".", ",");
      const [intPart, decPart] = brlDot.split(".");
      const brlThousands = `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${decPart}`;
      const integerStr = rawCents % 100 === 0 ? String(rawCents / 100) : "";
      const integerThousands = rawCents % 100 === 0 ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "";
      const priceVerified =
        sourceText.includes(brlComma) ||
        sourceText.includes(brlDot) ||
        sourceText.includes(brlThousands) ||
        (integerThousands.length >= 4 && sourceText.includes(integerThousands)) ||
        (integerStr.length >= 2 && sourceText.includes(integerStr));
      return {
        name: String(item.name).trim(),
        description: typeof item.description === "string" && item.description.trim() ? item.description.trim() : String(item.name).trim(),
        price_cents: priceVerified ? rawCents : 0,
        category: typeof item.category === "string" ? item.category : undefined,
      };
    })
    .slice(0, 6);
  const unconfirmedFields = Array.isArray(parsed.unconfirmed_fields)
    ? parsed.unconfirmed_fields.filter((field: unknown): field is string => typeof field === "string")
    : [];
  if (suggestedProducts.length < rawProducts.length) unconfirmedFields.push("suggested_products: alguns itens foram removidos porque não aparecem literalmente nas fontes capturadas");

  const det = evidence.deterministicFacts || {};
  const sourceDigits = sourceText.replace(/\D/g, "");
  const verifiedContactValue = (key: "whatsapp" | "phone" | "email" | "city" | "state" | "address") => {
    const raw = contact[key];
    if (typeof raw === "string" && raw.trim()) {
      const normalized = normalizeForMatch(raw);
      const rawDigits = raw.replace(/\D/g, "").replace(/^55(\d{10,11})$/, "$1");
      const verified = key === "whatsapp" || key === "phone"
        ? rawDigits.length >= 8 && sourceDigits.includes(rawDigits)
        : sourceText.includes(normalized);
      if (verified) return raw;
      unconfirmedFields.push(`contact.${key}: removido porque não foi encontrado literalmente nas fontes capturadas`);
    }
    return det[key];
  };
  const sourceCompanyName = typeof parsed.company_name === "string" ? parsed.company_name.trim() : "";
  const companyName = sourceCompanyName && sourceText.includes(normalizeForMatch(sourceCompanyName))
    ? sourceCompanyName
    : (evidence.cleanBrandName || evidence.pageTitle || evidence.domain);
  if (sourceCompanyName && companyName !== sourceCompanyName) unconfirmedFields.push("company_name: usando título do site/domínio porque o nome sugerido não foi localizado literalmente");

  const resolvedPrimaryColor = design.primary_color || det.primaryColor || "";
  const resolvedSecondaryColor = design.secondary_color || det.secondaryColor || "";
  const resolvedAccentColor = design.accent_color || det.accentColor || "";
  const resolvedBio =
    (typeof parsed.bio === "string" && parsed.bio.trim()) ||
    copy.bio_concise ||
    evidence.metaDescription ||
    "";

  return {
    analysis_status: "ai_generated_draft",
    requires_human_review: true,
    company_name: companyName,
    category: parsed.category || "",
    bio: resolvedBio,
    tagline: typeof parsed.tagline === "string" && parsed.tagline.trim() ? parsed.tagline : copy.tagline,
    logo_url: evidence.logoUrl || null,
    cover_url: evidence.coverUrl || null,
    brand_kit: {
      primary_color: resolvedPrimaryColor,
      secondary_color: resolvedSecondaryColor,
      accent_color: resolvedAccentColor,
      typography: {
        heading: design.typography?.heading || det.fontHeading || "",
        body: design.typography?.body || det.fontBody || "",
      },
    },
    brand_dna: {
      archetype: copy.archetype,
      archetype_justification: copy.archetype_justification,
      tone_of_voice: copy.tone_of_voice,
      tone_adjectives: copy.tone_adjectives,
      tone_rules: copy.tone_rules,
      do_words: copy.do_words,
      content_pillars: copy.content_pillars,
      forbidden_words: copy.dont_words,
      positioning_statement: pr.positioning_statement,
      value_proposition: pr.value_proposition,
      color_palette: {
        primary: resolvedPrimaryColor,
        secondary: resolvedSecondaryColor,
        accent: resolvedAccentColor,
        background: design.background_color,
        text: resolvedPrimaryColor,
      },
      seven_sins_triggers: biz.seven_sins_hooks,
    },
    captured_posts: evidence.capturedPosts || [],
    briefing: {
      title: `Rascunho de briefing (IA; requer revisão) — ${parsed.company_name || design.brand_name}`,
      business_model_text: JSON.stringify(biz.business_model, null, 2),
      swot_strengths: biz.swot.strengths,
      swot_weaknesses: biz.swot.weaknesses,
      swot_opportunities: biz.swot.opportunities,
      swot_threats: biz.swot.threats,
      competitors: market.direct_competitors,
      ideal_customer_profile: {
        primary_persona: copy.content_pillars[0] || "",
        positioning: pr.positioning_statement,
        uvp: pr.value_proposition,
      },
    },
    suggested_products: suggestedProducts,
    contact: {
      whatsapp: verifiedContactValue("whatsapp"),
      phone: verifiedContactValue("phone"),
      email: verifiedContactValue("email"),
      city: verifiedContactValue("city") || "",
      state: verifiedContactValue("state") || "",
      address: verifiedContactValue("address"),
    },
    evidence_summary: {
      sources_used: [
        evidence.sourceUrl,
        ...(evidence.instagramUrl && evidence.instagramUrl !== evidence.sourceUrl
          ? [evidence.instagramUrl]
          : []),
      ],
      screenshots_captured:
        evidence.screenshots && evidence.screenshots.length > 0
          ? evidence.screenshots.map((s) => s.screenshotUrl)
          : evidence.screenshotUrl
          ? [evidence.screenshotUrl]
          : [],
      unconfirmed_fields: unconfirmedFields,
    },
  };
}

// ============================================================
// 8. Etapa 5: Persistência E2E Atômica no Banco de Dados
// ============================================================

export interface PersistOnboardingOptions {
  preserveStoreFields?: boolean;
  brandKitColors?: {
    primary?: string;
    secondary?: string;
    accent?: string;
  };
  selectedProducts?: Array<{
    name: string;
    description: string;
    price_cents: number;
    category?: string;
  }>;
  logoUrl?: string | null;
  coverUrl?: string | null;
}

export async function persistOnboardingResults(
  storeId: string,
  consolidated: FinalConsolidatedBriefing,
  sourceUrl: string,
  jobId: string,
  options?: PersistOnboardingOptions
) {
  const supabase = getServerClient();
  const now = new Date().toISOString();

  const resolvedPrimary = options?.brandKitColors?.primary || consolidated.brand_kit.primary_color || "";
  const resolvedSecondary = options?.brandKitColors?.secondary || consolidated.brand_kit.secondary_color || "";
  const resolvedAccent = options?.brandKitColors?.accent || consolidated.brand_kit.accent_color || "";
  const resolvedLogo = options?.logoUrl !== undefined ? options.logoUrl : consolidated.logo_url || null;
  const resolvedCover = options?.coverUrl !== undefined ? options.coverUrl : consolidated.cover_url || null;

  // A. Atualizar tabela stores (sem sobrescrever campos editados pelo usuário quando preserveStoreFields=true)
  const { data: currentStore } = await supabase
    .from("stores")
    .select("settings")
    .eq("id", storeId)
    .single();

  const existingSettings = currentStore?.settings || {};
  const updatedSettings = {
    ...existingSettings,
    bio: consolidated.bio || existingSettings.bio || "",
    tagline: consolidated.tagline || existingSettings.tagline || "",
    website: sourceUrl || existingSettings.website || null,
    contact_whatsapp: consolidated.contact.whatsapp || existingSettings.contact_whatsapp || null,
    brand_voice: consolidated.brand_dna.tone_of_voice,
    archetype: consolidated.brand_dna.archetype,
    magic_onboarded_at: now,
    magic_onboarding_url: sourceUrl,
    magic_onboarding_job_id: jobId,
    theme_colors: {
      primary: resolvedPrimary,
      accent: resolvedAccent,
      secondary: resolvedSecondary,
    },
  };

  if (options?.preserveStoreFields) {
    await supabase
      .from("stores")
      .update({
        settings: updatedSettings,
        updated_at: now,
      })
      .eq("id", storeId);
  } else {
    await supabase
      .from("stores")
      .update({
        name: consolidated.company_name.slice(0, 120),
        description: consolidated.bio || null,
        city: consolidated.contact.city || null,
        state: consolidated.contact.state || null,
        address: consolidated.contact.address || null,
        phone: consolidated.contact.phone || consolidated.contact.whatsapp || null,
        logo_url: resolvedLogo || undefined,
        cover_url: resolvedCover || undefined,
        settings: updatedSettings,
        updated_at: now,
      })
      .eq("id", storeId);
  }

  // B. Upsert em public.brand_kits (incluindo jsonb colors e logos para BrandedApp / BrandKit Editor)
  const { data: existingBrandKit } = await supabase
    .from("brand_kits")
    .select("id")
    .eq("store_id", storeId)
    .maybeSingle();

  const canonicalColors = {
    primary: resolvedPrimary,
    secondary: resolvedSecondary,
    accent: resolvedAccent,
    background: consolidated.brand_dna.color_palette?.background || "",
    text: resolvedPrimary,
    palette: [resolvedPrimary, resolvedSecondary, resolvedAccent].filter(Boolean),
  };

  const canonicalLogos = {
    main_url: resolvedLogo,
    icon_url: resolvedLogo,
    cover_url: resolvedCover,
    dark_url: null,
    light_url: null,
  };

  const brandKitPayload = {
    store_id: storeId,
    brand_name: consolidated.company_name,
    tagline: consolidated.tagline,
    mission: consolidated.briefing.ideal_customer_profile.uvp || `Entregar a melhor experiência em ${consolidated.category}`,
    vision: `Ser referência regional e modelo de atendimento em ${consolidated.contact.city || "sua região"}`,
    values: consolidated.brand_dna.tone_rules.slice(0, 5),
    tone_of_voice: consolidated.brand_dna.tone_of_voice,
    target_audience: consolidated.briefing.ideal_customer_profile.positioning || "Clientes locais qualificados",
    primary_color: resolvedPrimary,
    secondary_color: resolvedSecondary,
    accent_color: resolvedAccent,
    colors: canonicalColors,
    logos: canonicalLogos,
    typography: consolidated.brand_kit.typography,
    archetype: consolidated.brand_dna.archetype,
    updated_at: now,
  };

  if (existingBrandKit?.id) {
    await supabase.from("brand_kits").update(brandKitPayload).eq("id", existingBrandKit.id);
  } else {
    await supabase.from("brand_kits").insert(brandKitPayload);
  }

  // C. Upsert em public.brand_dna_profiles (7 Pecados + SWOT + Paleta + Logos)
  const { data: existingDna } = await supabase
    .from("brand_dna_profiles")
    .select("id")
    .eq("store_id", storeId)
    .maybeSingle();

  const brandDnaPayload = {
    store_id: storeId,
    archetype: consolidated.brand_dna.archetype,
    archetype_justification: consolidated.brand_dna.archetype_justification,
    tone_of_voice: consolidated.brand_dna.tone_of_voice,
    tone_rules: consolidated.brand_dna.tone_rules,
    do_words: consolidated.brand_dna.do_words || [],
    content_pillars: consolidated.brand_dna.content_pillars,
    forbidden_words: consolidated.brand_dna.forbidden_words,
    color_palette: canonicalColors,
    logos: canonicalLogos,
    typography: consolidated.brand_kit.typography,
    source_url: sourceUrl || null,
    source_evidence: {
      sources_used: consolidated.evidence_summary?.sources_used || [],
      screenshots_captured: consolidated.evidence_summary?.screenshots_captured || [],
      captured_posts: consolidated.captured_posts || [],
    },
    seven_sins_triggers: consolidated.brand_dna.seven_sins_triggers,
    swot_analysis: {
      strengths: consolidated.briefing.swot_strengths,
      weaknesses: consolidated.briefing.swot_weaknesses,
      opportunities: consolidated.briefing.swot_opportunities,
      threats: consolidated.briefing.swot_threats,
    },
    updated_at: now,
  };

  if (existingDna?.id) {
    await supabase.from("brand_dna_profiles").update(brandDnaPayload).eq("id", existingDna.id);
  } else {
    await supabase.from("brand_dna_profiles").insert(brandDnaPayload);
  }

  // D. Upsert em public.briefings (Business Model Canvas + Concorrentes)
  const { data: existingBriefing } = await supabase
    .from("briefings")
    .select("id")
    .eq("store_id", storeId)
    .maybeSingle();

  const briefingPayload = {
    store_id: storeId,
    title: consolidated.briefing.title,
    business_model: consolidated.briefing.business_model_text,
    swot_strengths: consolidated.briefing.swot_strengths,
    swot_weaknesses: consolidated.briefing.swot_weaknesses,
    swot_opportunities: consolidated.briefing.swot_opportunities,
    swot_threats: consolidated.briefing.swot_threats,
    competitors: consolidated.briefing.competitors,
    ideal_customer_profile: consolidated.briefing.ideal_customer_profile,
    updated_at: now,
  };

  if (existingBriefing?.id) {
    await supabase.from("briefings").update(briefingPayload).eq("id", existingBriefing.id);
  } else {
    await supabase.from("briefings").insert(briefingPayload);
  }

  // D2. Upsert em public.store_business_model_canvas (9 Blocos de Osterwalder)
  try {
    let parsedBizModel: any = null;
    if (consolidated.briefing.business_model_text) {
      parsedBizModel = JSON.parse(consolidated.briefing.business_model_text);
    }
    if (parsedBizModel && typeof parsedBizModel === "object") {
      const toBmcItems = (arr: any, prefix: string) => {
        if (!Array.isArray(arr)) return [];
        return arr.map((item: any, i: number) => ({
          id: `${prefix}-${i + 1}`,
          text: typeof item === "string" ? item : (item?.text || String(item)),
          confidence: null,
        }));
      };

      const bmcPayload = {
        store_id: storeId,
        key_partners: toBmcItems(parsedBizModel.key_partners, "kp"),
        key_activities: toBmcItems(parsedBizModel.key_activities, "ka"),
        key_resources: toBmcItems(parsedBizModel.key_resources, "kr"),
        value_propositions: parsedBizModel.value_proposition
          ? [{ id: "vp-1", text: parsedBizModel.value_proposition, confidence: null }]
          : [],
        customer_relationships: toBmcItems(parsedBizModel.customer_relationships, "cr"),
        channels: toBmcItems(parsedBizModel.distribution_channels, "ch"),
        customer_segments: toBmcItems(parsedBizModel.target_segments, "cs"),
        cost_structure: toBmcItems(parsedBizModel.cost_structure, "co"),
        revenue_streams: toBmcItems(parsedBizModel.revenue_streams, "rs"),
        generated_by_job_id: jobId,
        ai_model: "waesy-ai-concilio",
        confidence: null,
        edited_by_human: false,
        updated_at: now,
      };

      await supabase
        .from("store_business_model_canvas")
        .upsert(bmcPayload, { onConflict: "store_id" });
    }
  } catch (bmcErr) {
    console.warn("[onboarding-pipeline] Aviso ao persistir store_business_model_canvas:", bmcErr);
  }

  // E. Inserir produtos reais detectados ou selecionados pelo usuário (colunas reais: store_id, title, slug, description, price_cents, status, attributes)
  const productsToInsert = options?.selectedProducts !== undefined
    ? options.selectedProducts
    : consolidated.suggested_products || [];
  let createdProductsCount = 0;
  if (productsToInsert.length > 0) {
    for (const [idx, item] of productsToInsert.slice(0, 8).entries()) {
      const cleanTitle = (item.name || "").trim().slice(0, 300);
      if (cleanTitle.length < 2) continue;
      const slugBase =
        cleanTitle
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "item";
      const productSlug = `${slugBase}-${idx + 1}-${Date.now().toString(36).slice(-4)}`;
      const { error: pErr } = await supabase.from("products").insert({
        store_id: storeId,
        title: cleanTitle,
        slug: productSlug,
        description: item.description || cleanTitle,
        price_cents: Math.max(0, Math.round(Number(item.price_cents || 0))),
        status: "active",
        attributes: {
          source: "magic_onboarding_ai_concilio",
          category_name: item.category || consolidated.category,
        },
      });
      if (!pErr) createdProductsCount++;
    }
  }

  // F. Sincronizar directory_listings (colunas reais: store_id, business_name, description, category, city, state, address, contact_phone, contact_whatsapp, website_url, status, is_verified)
  if (!options?.preserveStoreFields) {
    await supabase.from("directory_listings").upsert(
      {
        store_id: storeId,
        business_name: consolidated.company_name,
        description: consolidated.bio,
        category: consolidated.category || "servicos",
        city: consolidated.contact.city,
        state: consolidated.contact.state,
        address: consolidated.contact.address || null,
        contact_phone: consolidated.contact.phone || consolidated.contact.whatsapp || null,
        contact_whatsapp: consolidated.contact.whatsapp || null,
        website_url: sourceUrl || null,
        status: "active",
        is_verified: false,
        updated_at: now,
      },
      { onConflict: "store_id" }
    );
  }

  // G. Sincronizar rascunhos do onboarding sem sobrescrever respostas humanas existentes.
  try {
    const { listStoreSquads } = await import("./squads-runtime.functions");
    const squads = await listStoreSquads(storeId);

    for (const ss of squads) {
      const dept = ss.template.department;
      let squadAnswers: Record<string, any> = {};
      let runtimeSettings: Record<string, any> = {};

      if (dept === "marketing") {
        squadAnswers = {
          archetype: consolidated.brand_dna.archetype,
          tone_of_voice: consolidated.brand_dna.tone_of_voice,
          content_pillars: consolidated.brand_dna.content_pillars,
        };
        runtimeSettings = {
          primary_color: consolidated.brand_kit.primary_color,
          tagline: consolidated.tagline,
          tone_rules: consolidated.brand_dna.tone_rules,
          seven_sins_triggers: consolidated.brand_dna.seven_sins_triggers,
        };
      } else if (dept === "accounting") {
        runtimeSettings = {
          business_model: consolidated.briefing.business_model_text,
          swot_strengths: consolidated.briefing.swot_strengths,
        };
      } else if (dept === "human_resources") {
        runtimeSettings = {
          company_name: consolidated.company_name,
          category: consolidated.category,
        };
      } else if (dept === "executive_strategy") {
        squadAnswers = {
          value_proposition: consolidated.tagline,
          swot_analysis: {
            strengths: consolidated.briefing.swot_strengths,
            weaknesses: consolidated.briefing.swot_weaknesses,
            opportunities: consolidated.briefing.swot_opportunities,
            threats: consolidated.briefing.swot_threats,
          },
        };
        runtimeSettings = {
          competitors: consolidated.briefing.competitors,
          ideal_customer_profile: consolidated.briefing.ideal_customer_profile,
        };
      }

      const { data: currentSquad, error: currentSquadError } = await supabase
        .from("store_squads")
        .select("onboarding_answers, runtime_settings")
        .eq("id", ss.id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (currentSquadError) throw new Error(`Falha ao ler configuração atual do squad ${ss.id}: ${currentSquadError.message}`);

      const existingAnswers = currentSquad?.onboarding_answers && typeof currentSquad.onboarding_answers === "object"
        ? { ...(currentSquad.onboarding_answers as Record<string, unknown>) }
        : {};
      if (existingAnswers.pricing_strategy === "Margem calibrada conforme mercado regional" && existingAnswers.split_payment_ready === true) {
        delete existingAnswers.pricing_strategy;
        delete existingAnswers.split_payment_ready;
      }
      if (existingAnswers.service_culture === "Atendimento acolhedor e ágil" && existingAnswers.hospitality_focus === true) {
        delete existingAnswers.service_culture;
        delete existingAnswers.hospitality_focus;
      }
      const existingSettings = currentSquad?.runtime_settings && typeof currentSquad.runtime_settings === "object"
        ? currentSquad.runtime_settings as Record<string, unknown>
        : {};

      const { error: squadUpdateError } = await supabase
        .from("store_squads")
        .update({
          onboarding_answers: { ...squadAnswers, ...existingAnswers },
          runtime_settings: {
            ...runtimeSettings,
            ...existingSettings,
            onboarding_analysis_status: "ai_generated_draft",
            requires_human_review: true,
          },
          updated_at: now,
        })
        .eq("id", ss.id)
        .eq("store_id", storeId);
      if (squadUpdateError) throw new Error(`Falha ao atualizar squad ${ss.id}: ${squadUpdateError.message}`);
    }
  } catch (sqErr) {
    console.warn("[onboarding-pipeline] Aviso ao sincronizar rascunhos dos squads:", sqErr);
  }

  // H. Provisionamento idempotente do App Próprio (/app/:slug) com BrandKit e Nicho
  try {
    const { data: storeInfo } = await supabase
      .from("stores")
      .select("name, slug, category, primary_niche_id")
      .eq("id", storeId)
      .maybeSingle();
    if (storeInfo?.slug) {
      const { provisionDefaultBrandedAppForStore } = await import("./branded-app.functions");
      await provisionDefaultBrandedAppForStore({
        storeId,
        storeName: storeInfo.name || consolidated.company_name,
        storeSlug: storeInfo.slug,
        nicheOrCategory: storeInfo.primary_niche_id || storeInfo.category || consolidated.category,
        logoUrl: resolvedLogo,
        bannerUrl: resolvedCover,
      });
    }
  } catch (pwaErr) {
    console.warn("[onboarding-pipeline] Aviso ao sincronizar App Próprio:", pwaErr);
  }

  return { createdProductsCount };
}
