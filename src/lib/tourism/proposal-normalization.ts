/**
 * proposal-normalization.ts — Camada Canônica de Normalização de Propostas,
 * Mídia Rica (Imagens/Vídeos + Crop por Item), Transfers Nomeados, Tours e Páginas Web.
 *
 * Centraliza a eliminação de conflitos entre hotéis de um mesmo pacote e opções comparativas (D1/D2),
 * preserva múltiplos transfers com nomes reais (D3), estrutura passeios (D4),
 * normaliza galerias multi-mídia sem fallbacks sintéticos (B.33 / D5) e hidrata páginas web editáveis (R5).
 */

import { formatStandardizedAirPoliciesText } from "@/lib/travel/cancellation-penalty-calculator";

export type ProposalMediaAspectPreset =
  | "auto"
  | "16:9"
  | "4:3"
  | "1:1"
  | "4:5"
  | "9:16"
  | "21:9"
  | "free";

export interface ProposalMediaItem {
  id: string;
  url: string;
  type: "image" | "video";
  caption?: string;
  aspectPreset?: ProposalMediaAspectPreset;
  objectPosition?: string;
  scale?: number;
  image_scale?: number;
  crop_x?: number;
  crop_y?: number;
  crop_width?: number;
  crop_height?: number;
  fit?: "cover" | "contain";
  posterUrl?: string;
  video_poster_url?: string;
  slot_role?: "hero_primary" | "hero_secondary" | "hero_tertiary" | "gallery";
  order?: number;
}

export type ProposalTransferKind =
  | "arrival"
  | "departure"
  | "round_trip"
  | "intercity"
  | "service"
  | "bus";

export type ProposalWebPageHeroLayout =
  | "split"
  | "immersive"
  | "minimal"
  | "gallery"
  | "gallery_mosaic_3"
  | "gallery_bento_4";

export type ProposalWebPageBlockType =
  | "hero"
  | "gallery"
  | "summary"
  | "flights"
  | "flight_route_map"
  | "hotels"
  | "itinerary"
  | "transfers"
  | "bus_segments"
  | "cruises"
  | "tours"
  | "tickets"
  | "insurances"
  | "car_rentals"
  | "includes"
  | "conditions"
  | "policies"
  | "pricing"
  | "video"
  | "custom_text"
  | "faq"
  | "urgency_banner"
  | "promo_banner"
  | "related_packages"
  | "simulation_disclaimer"
  | "cta";

export interface ProposalWebPageFaqItem {
  id?: string;
  question: string;
  answer: string;
}

export type ProposalWebCountdownPlacement =
  | "inside_price_card"
  | "top_header_bar"
  | "floating_corner"
  | "modal_popup"
  | "inline_badge";

export type ProposalWebCountdownDisplayFormat =
  | "standard"
  | "scoreboard_cards"
  | "compact_pill"
  | "banner_split";

export interface ProposalWebCountdownConfig {
  enabled: boolean;
  mode?: "proposal_valid_until" | "custom";
  custom_ends_at?: string | null;
  label?: string | null;
  subtitle?: string | null;
  placement?: ProposalWebCountdownPlacement;
  corner_position?: "bottom_left" | "bottom_right";
  style_preset?: string | null;
  display_format?: ProposalWebCountdownDisplayFormat;
  bg_color?: string | null;
  text_color?: string | null;
  image_url?: string | null;
  cta_label?: string | null;
  auto_open_modal?: boolean;
}

export interface ProposalWebPolicyConfig {
  agency_policies?: string | null;
  general_policies?: string | null;
  cancellation_rules?: string | null;
  baggage_rules?: string | null;
  documentation_rules?: string | null;
  payment_rules?: string | null;
  hotel_policies?: string | null;
  air_policies?: string | null;
  transfer_tour_policies?: string | null;
  car_rental_policies?: string | null;
  local_hotel_fees?: string | null;
  minor_travel_policy?: string | null;
  booking_emission_deadline?: string | null;
  agency_penalty_pct?: number | null;
  default_collapsed?: boolean | null;
  penalty_tiers?: Array<{
    label: string;
    scope?: string | null;
    starts_at?: string | null;
    ends_at?: string | null;
    penalty_type: "free" | "fixed" | "percent" | "full";
    penalty_cents?: number | null;
    penalty_pct?: number | null;
    description?: string | null;
  }> | null;
}

export interface ProposalAdvisorKnowledgeDoc {
  id: string;
  name: string;
  url?: string | null;
  category: "tarifas" | "politicas" | "roteiro" | "geral";
  extracted_text: string;
  uploaded_at?: string | null;
}

export interface ProposalWebAvailabilityConfig {
  enabled: boolean;
  spots_remaining?: number | null;
  label?: string | null;
}

export type ProposalPricingCardLayout = "standard" | "compact" | "conversion_top_cta";
export type ProposalPaymentMethodsLayout = "auto_tetris" | "stack" | "grid_2";
export type ProposalSummaryGridLayout = "auto_tetris" | "grid_2" | "inline_pills";
export type ProposalTrustBadgeLayout = "detailed_list" | "grid_2" | "pills" | "cards";

export interface ProposalCustomSealImage {
  id: string;
  title: string;
  subtitle?: string | null;
  image_url: string;
}

export interface ProposalWebPaymentDisplayConfig {
  show_pix?: boolean;
  pix_discount_percent?: number | null;
  show_card?: boolean;
  max_installments?: number | null;
  interest_free?: boolean;
  show_boleto?: boolean;
  boleto_due_days?: number | null;
  boleto_max_installments?: number | null;
  show_financing?: boolean;
  financing_notes?: string | null;
  show_installment_simulator?: boolean;
  pricing_card_layout?: ProposalPricingCardLayout;
  payment_methods_layout?: ProposalPaymentMethodsLayout;
  summary_grid_layout?: ProposalSummaryGridLayout;
}

export interface ProposalWebTrustBadgesConfig {
  agency_verified?: boolean;
  free_rebooking?: boolean;
  support_24h?: boolean;
  secure_payment?: boolean;
  cadastur_badge?: boolean;
  guaranteed_booking?: boolean;
  digital_contract?: boolean;
  baggage_protection?: boolean;
  price_lock?: boolean;
  verified_suppliers?: boolean;
  badge_layout?: ProposalTrustBadgeLayout;
  custom_items?: string[];
  custom_seal_images?: ProposalCustomSealImage[];
  show_agency_reputation_card?: boolean;
  agency_reputation_highlights?: string[];
}

export type ProposalWebBlockLayout =
  | "default"
  | "grid"
  | "carousel"
  | "split"
  | "split_media_left"
  | "split_media_right"
  | "media_bottom"
  | "list"
  | "bento"
  | "minimal";

export interface ProposalWebPageBlock {
  id: string;
  type: ProposalWebPageBlockType;
  title?: string;
  subtitle?: string;
  body?: string;
  visible: boolean;
  order: number;
  media?: ProposalMediaItem[];
  layout?: ProposalWebBlockLayout;
  ctaLabel?: string;
  faqItems?: ProposalWebPageFaqItem[];
}

export type ProposalCardSurfaceStyle = "borderless" | "tinted_border" | "hairline";

export type ProposalPromoBannerLayout = "full_banner" | "card_split" | "carousel_grid" | "minimal_strip";
export type ProposalPromoBannerPlacement = "footer_banner" | "mid_itinerary" | "sidebar_ad";

export interface ProposalAgencyPromoBannerItem {
  id: string;
  title: string;
  subtitle?: string | null;
  image_url: string;
  link_url?: string | null;
  cta_label?: string | null;
  badge_text?: string | null;
  placement?: ProposalPromoBannerPlacement;
  layout_style?: ProposalPromoBannerLayout;
  active?: boolean;
}

export interface ProposalWebPageDTO {
  id?: string;
  proposal_id?: string;
  store_id?: string | null;
  slug?: string | null;
  headline?: string | null;
  subheadline?: string | null;
  theme_preset?: "editorial" | "modern" | "dark" | "boutique";
  card_surface_style?: ProposalCardSurfaceStyle;
  accent_color?: string | null;
  hero_layout?: ProposalWebPageHeroLayout;
  hero_media: ProposalMediaItem[];
  blocks: ProposalWebPageBlock[];
  show_option_tabs?: boolean;
  cta_label?: string | null;
  is_published: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  countdown_config?: ProposalWebCountdownConfig;
  availability_config?: ProposalWebAvailabilityConfig;
  payment_display_config?: ProposalWebPaymentDisplayConfig;
  trust_badges_config?: ProposalWebTrustBadgesConfig;
  show_flight_route_map?: boolean;
  sticky_card_enabled?: boolean;
  ai_advisor_enabled?: boolean;
  ai_advisor_prompt?: string | null;
  whatsapp_button_enabled?: boolean;
  whatsapp_phone?: string | null;
  allow_online_gateway_payment?: boolean;
  payment_gateway_url?: string | null;
  show_simulation_disclaimer?: boolean;
  simulation_disclaimer_text?: string | null;
  show_related_packages?: boolean;
  related_packages_title?: string | null;
  promo_banner_url?: string | null;
  promo_banner_link?: string | null;
  promo_banner_layout?: ProposalPromoBannerLayout;
  promo_banner_title?: string | null;
  promo_banner_subtitle?: string | null;
  promo_banner_cta_label?: string | null;
  promo_banner_badge?: string | null;
  show_agency_promo_banners?: boolean;
  policies_config?: ProposalWebPolicyConfig;
  advisor_knowledge_docs?: ProposalAdvisorKnowledgeDoc[];
  updated_at?: string | null;
}

const VIDEO_URL_RE = /\.(mp4|webm|mov|m4v|ogv)(?:[?#].*)?$/i;
const YOUTUBE_URL_RE = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i;
const VIMEO_URL_RE = /vimeo\.com\/(?:video\/)?(\d{5,})/i;

export function isValidProposalMediaUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("blob:") || trimmed.startsWith("data:")) return false;
  return trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/");
}

export function isVideoMediaUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return (
    VIDEO_URL_RE.test(trimmed) ||
    YOUTUBE_URL_RE.test(trimmed) ||
    VIMEO_URL_RE.test(trimmed) ||
    trimmed.includes("/video/") ||
    trimmed.includes("mime=video")
  );
}

export function isExternalVideoEmbedUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return YOUTUBE_URL_RE.test(value) || VIMEO_URL_RE.test(value);
}

export function resolveExternalVideoEmbedSrc(url: string): string | null {
  const ytMatch = url.match(YOUTUBE_URL_RE);
  if (ytMatch?.[1]) {
    return `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0`;
  }
  const vimeoMatch = url.match(VIMEO_URL_RE);
  if (vimeoMatch?.[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return null;
}

export function normalizeAspectPreset(raw: unknown): ProposalMediaAspectPreset {
  const clean = String(raw || "").trim();
  const allowed: ProposalMediaAspectPreset[] = ["auto", "16:9", "4:3", "1:1", "4:5", "9:16", "21:9", "free"];
  return allowed.includes(clean as ProposalMediaAspectPreset)
    ? (clean as ProposalMediaAspectPreset)
    : "auto";
}

export function resolveHeroSlotAspectPreset(
  heroLayout: ProposalWebPageHeroLayout | string | undefined,
  slotIndex: number,
): { preset: ProposalMediaAspectPreset; slotRole: NonNullable<ProposalMediaItem["slot_role"]>; label: string } {
  switch (heroLayout) {
    case "immersive":
      return {
        preset: slotIndex === 0 ? "21:9" : "16:9",
        slotRole: slotIndex === 0 ? "hero_primary" : "gallery",
        label: slotIndex === 0 ? "Banner Imersivo (21:9)" : "Galeria (16:9)",
      };
    case "gallery_mosaic_3":
      if (slotIndex === 0) return { preset: "16:9", slotRole: "hero_primary", label: "Capa Principal (16:9)" };
      if (slotIndex === 1) return { preset: "4:3", slotRole: "hero_secondary", label: "Mosaico Superior (4:3)" };
      return { preset: "4:3", slotRole: "hero_tertiary", label: "Mosaico Inferior (4:3)" };
    case "gallery_bento_4":
      if (slotIndex === 0) return { preset: "4:3", slotRole: "hero_primary", label: "Bento Principal (4:3)" };
      if (slotIndex <= 3) return { preset: "1:1", slotRole: "hero_secondary", label: "Card Bento (1:1)" };
      return { preset: "1:1", slotRole: "gallery", label: "Galeria Bento (1:1)" };
    case "gallery":
      return {
        preset: slotIndex === 0 ? "16:9" : "4:3",
        slotRole: slotIndex === 0 ? "hero_primary" : "gallery",
        label: slotIndex === 0 ? "Destaque Galeria (16:9)" : "Item Galeria (4:3)",
      };
    case "minimal":
      return { preset: "4:3", slotRole: slotIndex === 0 ? "hero_primary" : "gallery", label: "Minimal (4:3)" };
    case "split":
    default:
      return {
        preset: slotIndex === 0 ? "16:9" : "4:3",
        slotRole: slotIndex === 0 ? "hero_primary" : "gallery",
        label: slotIndex === 0 ? "Capa Dividida (16:9)" : "Slide Secundário (4:3)",
      };
  }
}

export function aspectPresetToTailwindClass(preset?: ProposalMediaAspectPreset): string {
  switch (preset) {
    case "1:1":
      return "aspect-square";
    case "16:9":
      return "aspect-video";
    default:
      return "";
  }
}

export function aspectPresetToCssValue(preset?: ProposalMediaAspectPreset): string | undefined {
  switch (preset) {
    case "16:9":
      return "16 / 9";
    case "4:3":
      return "4 / 3";
    case "1:1":
      return "1 / 1";
    case "4:5":
      return "4 / 5";
    case "9:16":
      return "9 / 16";
    case "21:9":
      return "21 / 9";
    case "free":
    case "auto":
    default:
      return undefined;
  }
}

export function normalizeEntityMediaList(raw: {
  media?: unknown;
  featured_image_url?: string | null;
  image_url?: string | null;
  images?: unknown;
  video_url?: string | null;
  object_position?: string | null;
  image_scale?: number | null;
}): ProposalMediaItem[] {
  const result: ProposalMediaItem[] = [];
  const seenUrls = new Set<string>();
  const defaultObjPos =
    typeof raw.object_position === "string" && raw.object_position.trim()
      ? raw.object_position.trim()
      : "50% 50%";
  const defaultScale =
    typeof raw.image_scale === "number" && Number.isFinite(raw.image_scale)
      ? Math.max(1, Math.min(2.5, raw.image_scale))
      : 1;

  const pushItem = (item: Partial<ProposalMediaItem> & { url?: unknown }) => {
    if (!isValidProposalMediaUrl(item.url)) return;
    const cleanUrl = item.url.trim();
    if (seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);

    const detectedType: "image" | "video" =
      item.type === "video" || isVideoMediaUrl(cleanUrl) ? "video" : "image";

    const resolvedScale =
      typeof item.image_scale === "number" && Number.isFinite(item.image_scale)
        ? Math.max(0.8, Math.min(3, item.image_scale))
        : typeof item.scale === "number" && Number.isFinite(item.scale)
          ? Math.max(0.8, Math.min(3, item.scale))
          : defaultScale;
    const resolvedPoster = isValidProposalMediaUrl(item.video_poster_url)
      ? item.video_poster_url.trim()
      : isValidProposalMediaUrl(item.posterUrl)
        ? item.posterUrl.trim()
        : undefined;

    result.push({
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `med-${result.length + 1}`,
      url: cleanUrl,
      type: detectedType,
      caption: typeof item.caption === "string" && item.caption.trim() ? item.caption.trim() : undefined,
      aspectPreset: normalizeAspectPreset(item.aspectPreset),
      objectPosition:
        typeof item.objectPosition === "string" && item.objectPosition.trim()
          ? item.objectPosition.trim()
          : defaultObjPos,
      scale: resolvedScale,
      image_scale: resolvedScale,
      ...(typeof item.crop_x === "number" && Number.isFinite(item.crop_x) ? { crop_x: Math.round(item.crop_x) } : {}),
      ...(typeof item.crop_y === "number" && Number.isFinite(item.crop_y) ? { crop_y: Math.round(item.crop_y) } : {}),
      ...(typeof item.crop_width === "number" && Number.isFinite(item.crop_width) && item.crop_width > 0
        ? { crop_width: Math.round(item.crop_width) }
        : {}),
      ...(typeof item.crop_height === "number" && Number.isFinite(item.crop_height) && item.crop_height > 0
        ? { crop_height: Math.round(item.crop_height) }
        : {}),
      fit: item.fit === "contain" ? "contain" : "cover",
      posterUrl: resolvedPoster,
      ...(resolvedPoster ? { video_poster_url: resolvedPoster } : {}),
      ...(item.slot_role ? { slot_role: item.slot_role } : {}),
      order: typeof item.order === "number" && Number.isFinite(item.order) ? item.order : result.length,
    });
  };

  if (Array.isArray(raw.media)) {
    for (const entry of raw.media) {
      if (typeof entry === "string") {
        pushItem({ url: entry });
      } else if (entry && typeof entry === "object") {
        pushItem(entry as Partial<ProposalMediaItem>);
      }
    }
  }

  pushItem({ url: raw.featured_image_url || undefined });
  pushItem({ url: raw.image_url || undefined });

  if (Array.isArray(raw.images)) {
    for (const img of raw.images) {
      if (typeof img === "string") pushItem({ url: img });
      else if (img && typeof img === "object") pushItem(img as Partial<ProposalMediaItem>);
    }
  }

  if (isValidProposalMediaUrl(raw.video_url)) {
    pushItem({ url: raw.video_url, type: "video" });
  }

  return result;
}

export function extractImageUrlsFromMedia(items: ProposalMediaItem[]): string[] {
  return items.filter((item) => item.type === "image").map((item) => item.url);
}

// ─── Normalização de Transfers (D3) ────────────────────────────────────────────

const GENERIC_TRANSFER_TOKENS = new Set([
  "in_out",
  "in/out",
  "transfer",
  "private",
  "shared",
  "regular",
  "privativo",
  "compartilhado",
]);

export function resolveTransferKind(rawType?: unknown, rawTitle?: unknown): ProposalTransferKind {
  const titleText = String(rawTitle || "").toLowerCase();
  const typeText = String(rawType || "").toLowerCase();
  const combined = `${typeText} ${titleText}`;
  if (/rodovi[aá]rio|[oô]nibus|leito\s*dd|semi-leito|\bbus\b/.test(combined)) return "bus";
  if (/cadeirinha|beb[eê]\s*conforto|servi[cç]o\s*adicional|assento|bagagem\s*extra|taxa|service/.test(combined)) {
    return "service";
  }
  if (/fortaleza.*jericoacoara|jericoacoara.*fortaleza|intermunicipal|intercity|\bx\b.*entre/.test(combined)) {
    return "intercity";
  }
  const hasIdaEVolta = /ida\s*e\s*volta|round[_\s-]*trip|aeroporto.*hotel.*aeroporto/.test(titleText);
  if (!hasIdaEVolta && (/\(ida\)|\bchegada\b|\barrival\b|aeroporto\s*[->→]+\s*hotel/.test(titleText))) {
    return "arrival";
  }
  if (!hasIdaEVolta && (/\(volta\)|\bpartid|\bsa[ií]da\b|\bdeparture\b|\bretorno\b|hotel\s*[->→]+\s*aeroporto/.test(titleText))) {
    return "departure";
  }
  if (/in[_\s/+]*out|ida\s*e\s*volta|round[_\s-]*trip|aeroporto.*hotel.*aeroporto/.test(combined)) {
    return "round_trip";
  }
  if (/chegada|arrival|\bin\b|aeroporto\s*[->→]+\s*hotel/.test(combined)) return "arrival";
  if (/partid|sa[ií]da|departure|\bout\b|hotel\s*[->→]+\s*aeroporto/.test(combined)) return "departure";
  return "round_trip";
}

export function resolveTransferKindBadge(kind?: ProposalTransferKind | string): string {
  switch (kind) {
    case "arrival":
      return "Chegada (In)";
    case "departure":
      return "Retorno (Out)";
    case "round_trip":
      return "Ida e Volta";
    case "intercity":
      return "Intermunicipal";
    case "service":
      return "Serviço Adicional";
    case "bus":
      return "Rodoviário";
    default:
      return "Ida e Volta";
  }
}

export function resolveTransferDisplayTitle(t: Record<string, any> | null | undefined, index = 0): string {
  if (!t || typeof t !== "object") return `Transfer ${index + 1}`;
  const candidates = [t.name, t.title, t.route_name, t.route, t.description];
  for (const cand of candidates) {
    if (typeof cand !== "string") continue;
    const clean = cand.trim();
    if (!clean) continue;
    if (GENERIC_TRANSFER_TOKENS.has(clean.toLowerCase())) continue;
    return clean;
  }
  const typeStr = typeof t.type === "string" ? t.type.trim() : "";
  if (typeStr && !GENERIC_TRANSFER_TOKENS.has(typeStr.toLowerCase())) {
    return typeStr;
  }
  const vehicleStr = typeof t.vehicle_type === "string" && !GENERIC_TRANSFER_TOKENS.has(t.vehicle_type.trim().toLowerCase())
    ? t.vehicle_type.trim()
    : typeof t.vehicle === "string" && !GENERIC_TRANSFER_TOKENS.has(t.vehicle.trim().toLowerCase())
      ? t.vehicle.trim()
      : "";
  if (vehicleStr) return `Transfer (${vehicleStr})`;
  return "Transfer Aeroporto ↔ Hotel";
}

const EXPLICIT_PRIVATE_TRANSFER_RE =
  /\b(?:privativ[oa]?|privad[oa]?|exclusiv[oa]?|particular|vip)\b/i;
const EXPLICIT_REGULAR_TRANSFER_RE =
  /\b(?:regular|compartilhad[oa]?|coletiv[oa]?|shuttle)\b/i;

/**
 * Converte texto HTML simples (ex.: `<p></p>` vindo de editores rich-text) em texto limpo,
 * retornando string vazia quando não houver conteúdo real.
 */
export function sanitizeRichTextToPlain(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  const decoded = raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  const cleaned = decoded
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(?:p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return cleaned;
}

function extractIata3ForDirection(val: unknown): string {
  const s = String(val || "").trim().toUpperCase();
  if (!s) return "";
  const paren = s.match(/\(([A-Z]{3})\)/);
  if (paren?.[1]) return paren[1];
  if (/^[A-Z]{3}$/.test(s)) return s;
  const word = s.match(/\b([A-Z]{3})\b/);
  return word?.[1] || s.slice(0, 3);
}

function parseIsoDateOnlyForDirection(val: unknown): string | null {
  const s = String(val || "").trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

function parseTimeMinutesForDirection(val: unknown): number | null {
  const s = String(val || "").trim();
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function resolveExplicitSegmentDirection(
  seg: Record<string, any> | null | undefined,
): "ida" | "volta" | "trecho" | null {
  const rawType = String(seg?.type || "").trim().toLowerCase();
  const rawDir = String(seg?.direction || "").trim().toLowerCase();
  const legLower = String(seg?.leg || "").trim().toLowerCase();

  if (rawDir === "trecho" || legLower === "trecho" || legLower === "interno") {
    return "trecho";
  }
  if (
    rawType === "return" ||
    rawDir === "volta" ||
    rawDir === "return" ||
    /\b(?:volt[a]?|retorn[oa]?|return)\b/.test(legLower)
  ) {
    return "volta";
  }
  if (
    rawType === "outbound" ||
    rawDir === "ida" ||
    rawDir === "outbound" ||
    /\b(?:ida|outbound)\b/.test(legLower)
  ) {
    return "ida";
  }
  return null;
}

export interface FlightJourneyClassification {
  direction: "ida" | "volta" | "trecho";
  journeyIndex: number;
  legInJourney: number;
  journeySize: number;
}

/**
 * Classifica todos os trechos aéreos em jornadas contínuas (Ida + conexões,
 * trechos intermediários e Volta + conexões), impedindo que conexões no mesmo
 * dia/jornada (ex: XAP → GRU → SSA) sejam confundidas com Voo de Volta.
 */
export function classifyFlightJourneyDirections(
  allSegments: Array<Record<string, any>> = [],
): FlightJourneyClassification[] {
  if (!Array.isArray(allSegments) || allSegments.length === 0) return [];

  const parsed = allSegments.map((seg) => {
    const origin = extractIata3ForDirection(
      seg?.origin_iata || seg?.origin || seg?.departure_airport,
    );
    const dest = extractIata3ForDirection(
      seg?.destination_iata || seg?.destination || seg?.arrival_airport,
    );
    const depDate = parseIsoDateOnlyForDirection(
      seg?.departure_date || seg?.departureDate || seg?.date,
    );
    const arrDate =
      parseIsoDateOnlyForDirection(seg?.arrival_date || seg?.arrivalDate) || depDate;
    const depMin = parseTimeMinutesForDirection(
      seg?.departure_time || seg?.departureTime,
    );
    const arrMin = parseTimeMinutesForDirection(
      seg?.arrival_time || seg?.arrivalTime,
    );

    const depMs = depDate
      ? Date.parse(`${depDate}T00:00:00Z`) + (depMin ?? 0) * 60_000
      : null;
    let arrMs = arrDate
      ? Date.parse(`${arrDate}T00:00:00Z`) + (arrMin ?? depMin ?? 0) * 60_000
      : null;
    if (depMs !== null && arrMs !== null && arrMs < depMs) {
      arrMs += 24 * 3600 * 1000;
    }

    return {
      origin,
      dest,
      depDate,
      depMs,
      arrMs,
      explicitDir: resolveExplicitSegmentDirection(seg),
    };
  });

  if (parsed.length === 1) {
    return [
      {
        direction: parsed[0].explicitDir || "ida",
        journeyIndex: 0,
        legInJourney: 0,
        journeySize: 1,
      },
    ];
  }

  const homeOrigin = parsed[0].origin;
  const journeys: number[][] = [[0]];
  let visitedInJourney = new Set<string>(
    [parsed[0].origin, parsed[0].dest].filter(Boolean),
  );

  for (let i = 1; i < parsed.length; i++) {
    const prev = parsed[i - 1];
    const cur = parsed[i];

    const chains = Boolean(prev.dest && cur.origin && prev.dest === cur.origin);
    const notReturnedHome = !(homeOrigin && prev.dest === homeOrigin);
    const noBacktrackCycle = !(cur.dest && visitedInJourney.has(cur.dest));

    let timeGapIsLayover = false;
    if (prev.arrMs !== null && cur.depMs !== null) {
      const gapMs = cur.depMs - prev.arrMs;
      timeGapIsLayover = gapMs >= -2 * 3600 * 1000 && gapMs <= 24 * 3600 * 1000;
    } else if (prev.depDate && cur.depDate) {
      timeGapIsLayover = prev.depDate === cur.depDate;
    } else {
      timeGapIsLayover = cur.explicitDir !== "volta";
    }

    const canChainAsConnection =
      chains &&
      notReturnedHome &&
      noBacktrackCycle &&
      timeGapIsLayover &&
      cur.explicitDir !== "trecho";

    if (canChainAsConnection) {
      journeys[journeys.length - 1].push(i);
      if (cur.dest) visitedInJourney.add(cur.dest);
    } else {
      journeys.push([i]);
      visitedInJourney = new Set<string>(
        [cur.origin, cur.dest].filter(Boolean),
      );
    }
  }

  const result: FlightJourneyClassification[] = new Array(parsed.length);
  const totalJourneys = journeys.length;

  journeys.forEach((indices, jIdx) => {
    const lastSeg = parsed[indices[indices.length - 1]];
    const firstSeg = parsed[indices[0]];
    const hasExplicitVolta = indices.some((idx) => parsed[idx].explicitDir === "volta");
    const hasExplicitIda = indices.some((idx) => parsed[idx].explicitDir === "ida");
    const returnsHome = Boolean(homeOrigin && lastSeg.dest === homeOrigin);

    let journeyDir: "ida" | "volta" | "trecho";
    if (totalJourneys === 1) {
      journeyDir = hasExplicitVolta && !hasExplicitIda ? "volta" : "ida";
    } else if (jIdx === 0) {
      journeyDir = firstSeg.explicitDir === "trecho" ? "trecho" : "ida";
    } else if (jIdx === totalJourneys - 1) {
      journeyDir =
        returnsHome || totalJourneys === 2 || hasExplicitVolta ? "volta" : "trecho";
    } else {
      journeyDir = hasExplicitVolta ? "volta" : hasExplicitIda ? "ida" : "trecho";
    }

    indices.forEach((segIdx, legIdx) => {
      const explicit = parsed[segIdx].explicitDir;
      const finalDir = explicit === "trecho" ? "trecho" : journeyDir;
      result[segIdx] = {
        direction: finalDir,
        journeyIndex: jIdx,
        legInJourney: legIdx,
        journeySize: indices.length,
      };
    });
  });

  return result;
}

/**
 * Resolve direção canônica de um trecho aéreo (`ida` | `volta` | `trecho`),
 * evitando falso positivo de `.includes("id")` em palavras como "saída"/"partida"
 * e agrupando conexões da mesma jornada corretamente.
 */
export function resolveFlightSegmentDirection(
  seg: Record<string, any> | null | undefined,
  idx: number,
  allSegments: Array<Record<string, any>> = [],
): "ida" | "volta" | "trecho" {
  const explicit = resolveExplicitSegmentDirection(seg);
  if (explicit === "trecho") return "trecho";

  if (Array.isArray(allSegments) && allSegments.length > 0 && idx >= 0 && idx < allSegments.length) {
    const classified = classifyFlightJourneyDirections(allSegments);
    if (classified[idx]) return classified[idx].direction;
  }

  if (explicit) return explicit;
  if (idx === 0) return "ida";
  if (idx === 1 && allSegments.length === 2) return "volta";
  return allSegments.length === 2 ? "volta" : "trecho";
}

export function normalizeTransferItem<T extends Record<string, any>>(
  raw: T | string,
  index = 0,
): Record<string, any> {
  const obj: Record<string, any> =
    typeof raw === "string" ? { route_name: raw, name: raw } : { ...(raw || {}) };
  const title = resolveTransferDisplayTitle(obj, index);
  const kind = obj.kind
    ? (obj.kind as ProposalTransferKind)
    : resolveTransferKind(obj.type, `${title} ${obj.notes || ""}`);
  const vehicle =
    (typeof obj.vehicle_type === "string" && obj.vehicle_type.trim()) ||
    (typeof obj.vehicle === "string" && obj.vehicle.trim()) ||
    (kind === "bus" ? "Ônibus Executivo" : /4x4/i.test(title) ? "Veículo 4x4" : "Transfer Regular");
  const transferContext = `${title} ${vehicle} ${obj.type || ""} ${obj.notes || ""}`;
  const hasExplicitPrivateText = EXPLICIT_PRIVATE_TRANSFER_RE.test(transferContext);
  const hasExplicitRegularText = EXPLICIT_REGULAR_TRANSFER_RE.test(transferContext);
  const isPrivate =
    typeof obj.is_private === "boolean"
      ? obj.is_private
      : obj.type === "private" || (hasExplicitPrivateText && !hasExplicitRegularText);
  const rawType = typeof obj.type === "string" ? obj.type.trim() : "";
  const canonicalType =
    !rawType || rawType.toLowerCase() === "in_out"
      ? resolveTransferKindBadge(kind)
      : rawType;
  const priceCents =
    typeof obj.price_cents === "number" && Number.isFinite(obj.price_cents)
      ? Math.max(0, Math.round(obj.price_cents))
      : undefined;

  return {
    ...obj,
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `tr-${index + 1}`,
    name: title,
    title,
    kind,
    type: canonicalType,
    route: (typeof obj.route === "string" && obj.route.trim()) || title,
    route_name: (typeof obj.route_name === "string" && obj.route_name.trim()) || title,
    description: (typeof obj.description === "string" && obj.description.trim()) || title,
    vehicle,
    vehicle_type: vehicle,
    is_private: isPrivate,
    included: typeof obj.included === "boolean" ? obj.included : typeof obj.is_included === "boolean" ? obj.is_included : true,
    is_included: typeof obj.is_included === "boolean" ? obj.is_included : typeof obj.included === "boolean" ? obj.included : true,
    quantity:
      typeof obj.quantity === "number" && Number.isFinite(obj.quantity) && obj.quantity > 1
        ? Math.round(obj.quantity)
        : 1,
    ...(typeof obj.notes === "string" && obj.notes.trim() ? { notes: obj.notes.trim() } : {}),
    ...(typeof obj.supplier === "string" && obj.supplier.trim() ? { supplier: obj.supplier.trim() } : {}),
    ...(typeof obj.emergency_phone === "string" && obj.emergency_phone.trim() ? { emergency_phone: obj.emergency_phone.trim() } : {}),
    ...(typeof obj.duration === "string" && obj.duration.trim() ? { duration: obj.duration.trim() } : {}),
    ...(typeof obj.exclusions === "string" && obj.exclusions.trim() ? { exclusions: obj.exclusions.trim() } : {}),
    ...(typeof obj.driver_language === "string" && obj.driver_language.trim() ? { driver_language: obj.driver_language.trim() } : {}),
    image_url: typeof obj.image_url === "string" && obj.image_url.trim() ? obj.image_url.trim() : null,
    meeting_point: typeof obj.meeting_point === "string" && obj.meeting_point.trim() ? obj.meeting_point.trim() : null,
    luggage_notes: typeof obj.luggage_notes === "string" && obj.luggage_notes.trim() ? obj.luggage_notes.trim() : null,
    ...(priceCents !== undefined ? { price_cents: priceCents } : {}),
  };
}

const TRANSFER_STAGE_RANK: Record<ProposalTransferKind, number> = {
  arrival: 10,
  intercity: 20,
  bus: 25,
  round_trip: 30,
  service: 35,
  departure: 40,
};

function normalizeTransferDateSortKey(raw?: unknown): string {
  if (typeof raw !== "string") return "9999-99-99";
  const trimmed = raw.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return "9999-99-99";
}

function normalizeTransferTimeSortKey(raw?: unknown): string {
  if (typeof raw !== "string") return "99:99";
  const m = raw.trim().match(/(\d{1,2})[:h](\d{2})/i);
  if (!m) return "99:99";
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function sortTransfersChronologically<T extends Record<string, any>>(items: T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const aOrderRaw = a.item.sort_order ?? a.item.order;
      const bOrderRaw = b.item.sort_order ?? b.item.order;
      const aHasOrder = typeof aOrderRaw === "number" && Number.isFinite(aOrderRaw);
      const bHasOrder = typeof bOrderRaw === "number" && Number.isFinite(bOrderRaw);
      if (aHasOrder && bHasOrder && aOrderRaw !== bOrderRaw) {
        return aOrderRaw - bOrderRaw;
      }
      if (aHasOrder !== bHasOrder) {
        return aHasOrder ? -1 : 1;
      }

      const aDate = normalizeTransferDateSortKey(a.item.date);
      const bDate = normalizeTransferDateSortKey(b.item.date);
      if (aDate !== bDate) {
        return aDate < bDate ? -1 : 1;
      }

      const aTime = normalizeTransferTimeSortKey(a.item.pickup_time);
      const bTime = normalizeTransferTimeSortKey(b.item.pickup_time);
      if (aTime !== bTime) {
        return aTime < bTime ? -1 : 1;
      }

      const aRank = TRANSFER_STAGE_RANK[(a.item.kind as ProposalTransferKind) || "round_trip"] ?? 30;
      const bRank = TRANSFER_STAGE_RANK[(b.item.kind as ProposalTransferKind) || "round_trip"] ?? 30;
      if (aRank !== bRank) {
        return aRank - bRank;
      }

      return a.idx - b.idx;
    })
    .map((entry, seqIdx) => ({
      ...entry.item,
      sequence_number: seqIdx + 1,
    }));
}

export function normalizeTransfersList(rawTransfers: unknown): Array<Record<string, any>> {
  if (!Array.isArray(rawTransfers)) return [];
  const normalized = rawTransfers
    .filter((item) => Boolean(item))
    .map((item, idx) => normalizeTransferItem(item as Record<string, any> | string, idx));
  return sortTransfersChronologically(normalized);
}

// ─── Normalização de Passeios / Tours (D4) ────────────────────────────────────

export function normalizeToursList(rawTours: unknown): Array<Record<string, any>> {
  if (!Array.isArray(rawTours)) return [];
  return rawTours
    .filter((item) => Boolean(item))
    .map((item, idx) => {
      if (typeof item === "string") {
        const title = item.trim() || `Passeio ${idx + 1}`;
        return {
          id: `tour-${idx + 1}`,
          title,
          description: "",
          included: true,
          is_included: true,
          images: [],
          media: [],
        };
      }
      const obj = { ...(item as Record<string, any>) };
      const title =
        (typeof obj.title === "string" && obj.title.trim()) ||
        (typeof obj.name === "string" && obj.name.trim()) ||
        (typeof obj.description === "string" && obj.description.trim()) ||
        `Passeio ${idx + 1}`;
      const media = normalizeEntityMediaList({
        media: obj.media,
        image_url: obj.image_url,
        images: obj.images,
        video_url: obj.video_url,
        object_position: obj.object_position,
        image_scale: obj.image_scale,
      });
      const imageUrls = extractImageUrlsFromMedia(media);
      return {
        ...obj,
        id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `tour-${idx + 1}`,
        title,
        description: typeof obj.description === "string" ? obj.description : "",
        included: typeof obj.included === "boolean" ? obj.included : typeof obj.is_included === "boolean" ? obj.is_included : true,
        is_included: typeof obj.is_included === "boolean" ? obj.is_included : typeof obj.included === "boolean" ? obj.included : true,
        media,
        images: imageUrls,
        image_url: imageUrls[0] || obj.image_url || undefined,
      };
    });
}

// ─── Normalização de Cruzeiros Marítimos & Itinerário Náutico (MSC / Costa) ──

export function normalizeCruiseItem(item: Record<string, any> | string, index = 0): Record<string, any> {
  if (typeof item === "string") {
    const shipName = item.trim() || `Cruzeiro ${index + 1}`;
    return {
      id: `cruise-${index + 1}`,
      ship_name: shipName,
      company: "MSC Cruzeiros",
      departure_port: "Santos (São Paulo)",
      itinerary: [],
      included: true,
      is_included: true,
    };
  }
  const obj = { ...item };
  const shipName =
    (typeof obj.ship_name === "string" && obj.ship_name.trim()) ||
    (typeof obj.name === "string" && obj.name.trim()) ||
    `Cruzeiro ${index + 1}`;
  const rawItinerary = Array.isArray(obj.itinerary) ? obj.itinerary : [];
  const normalizedItinerary = rawItinerary.map((it: any, iIdx: number) => ({
    day: Number(it.day || iIdx + 1),
    date: typeof it.date === "string" ? it.date.trim() : undefined,
    port:
      (typeof it.port === "string" && it.port.trim()) ||
      (it.is_sea_day ? "Em navegação" : `Escala ${iIdx + 1}`),
    is_sea_day: Boolean(it.is_sea_day || /navega|mar|sea/i.test(String(it.port || ""))),
    arrival_time: typeof it.arrival_time === "string" ? it.arrival_time.trim() : "-",
    departure_time: typeof it.departure_time === "string" ? it.departure_time.trim() : "-",
    activity_type:
      it.activity_type ||
      (it.is_sea_day
        ? "sea"
        : iIdx === 0
          ? "boarding"
          : iIdx === rawItinerary.length - 1
            ? "disembark"
            : "dock"),
    notes: typeof it.notes === "string" ? it.notes.trim() : undefined,
  }));

  return {
    ...obj,
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `cruise-${index + 1}`,
    ship_name: shipName,
    company: (typeof obj.company === "string" && obj.company.trim()) || "MSC Cruzeiros",
    cabin_category:
      (typeof obj.cabin_category === "string" && obj.cabin_category.trim()) ||
      "Cabine Externa com Varanda",
    departure_port:
      (typeof obj.departure_port === "string" && obj.departure_port.trim()) ||
      (normalizedItinerary[0]?.port || "Santos (São Paulo)"),
    arrival_port:
      (typeof obj.arrival_port === "string" && obj.arrival_port.trim()) ||
      (normalizedItinerary[normalizedItinerary.length - 1]?.port ||
        obj.departure_port ||
        "Santos (São Paulo)"),
    duration_nights:
      typeof obj.duration_nights === "number"
        ? obj.duration_nights
        : Math.max(1, (normalizedItinerary.length || 4) - 1),
    board_basis: (typeof obj.board_basis === "string" && obj.board_basis.trim()) || "Pensão Completa",
    image_url: typeof obj.image_url === "string" && obj.image_url.trim() ? obj.image_url.trim() : null,
    itinerary: normalizedItinerary,
    included:
      typeof obj.included === "boolean"
        ? obj.included
        : typeof obj.is_included === "boolean"
          ? obj.is_included
          : true,
    is_included:
      typeof obj.is_included === "boolean"
        ? obj.is_included
        : typeof obj.included === "boolean"
          ? obj.included
          : true,
    price_cents:
      typeof obj.price_cents === "number" ? Math.max(0, Math.round(obj.price_cents)) : undefined,
    port_fees_cents:
      typeof obj.port_fees_cents === "number"
        ? Math.max(0, Math.round(obj.port_fees_cents))
        : undefined,
  };
}

export function normalizeCruisesList(rawCruises: unknown): Array<Record<string, any>> {
  if (!Array.isArray(rawCruises)) return [];
  return rawCruises.filter(Boolean).map((item, idx) => normalizeCruiseItem(item, idx));
}

// ─── Normalização de Hotéis & Separação de Opções (D1 / D2) ───────────────────

function normalizeHotelKey(h: Record<string, any>): string {
  const name = String(h.hotel_name || h.name || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const ci = String(h.checkin_date || h.check_in || h.checkin || "").slice(0, 10);
  const co = String(h.checkout_date || h.check_out || h.checkout || "").slice(0, 10);
  return `${name}::${ci}::${co}`;
}

export function normalizeHotelsList(rawHotels: unknown): Array<Record<string, any>> {
  if (!Array.isArray(rawHotels)) return [];
  const deduped = new Map<string, Record<string, any>>();

  for (let i = 0; i < rawHotels.length; i++) {
    const raw = rawHotels[i];
    if (!raw || typeof raw !== "object") continue;
    const h = { ...(raw as Record<string, any>) };
    const hotelName = String(h.hotel_name || h.name || "").trim();
    if (!hotelName) continue;

    const media = normalizeEntityMediaList({
      media: h.media,
      featured_image_url: h.featured_image_url,
      image_url: h.image_url,
      images: h.images,
      video_url: h.video_url,
      object_position: h.object_position,
      image_scale: h.image_scale,
    });
    const imageUrls = extractImageUrlsFromMedia(media);

    const normalized: Record<string, any> = {
      ...h,
      id: typeof h.id === "string" && h.id.trim() ? h.id.trim() : `hotel-${i + 1}`,
      hotel_name: hotelName,
      name: hotelName,
      checkin_date: h.checkin_date || h.check_in || h.checkin || undefined,
      checkout_date: h.checkout_date || h.check_out || h.checkout || undefined,
      check_in: h.check_in || h.checkin_date || h.checkin || undefined,
      check_out: h.check_out || h.checkout_date || h.checkout || undefined,
      media,
      images: imageUrls,
      image_url: imageUrls[0] || undefined,
      featured_image_url: imageUrls[0] || undefined,
    };

    const key = normalizeHotelKey(normalized);
    const ci = String(normalized.checkin_date || "");
    const co = String(normalized.checkout_date || "");
    const cleanNameKey = normalized.hotel_name.toLowerCase().replace(/\s+/g, " ").trim();

    let matchKey = key;
    if (!deduped.has(matchKey)) {
      if (!ci && !co) {
        // Se o registro duplicado veio sem datas (comum em options[].hotels legadas), mescla no hotel existente com mesmo nome
        for (const [existingKey] of deduped.entries()) {
          if (existingKey.startsWith(`${cleanNameKey}::`)) {
            matchKey = existingKey;
            break;
          }
        }
      } else {
        // Se havia uma entrada sem datas antes, promove para a entrada datada
        const datelessKey = `${cleanNameKey}::::`;
        if (deduped.has(datelessKey)) {
          const prevDateless = deduped.get(datelessKey)!;
          deduped.delete(datelessKey);
          deduped.set(matchKey, prevDateless);
        }
      }
    }

    const existing = deduped.get(matchKey);
    if (!existing) {
      deduped.set(matchKey, normalized);
    } else {
      // Mescla mídias e campos ausentes de duplicatas exatas (mesmo hotel + mesmas datas)
      const mergedMedia = normalizeEntityMediaList({
        media: [...(existing.media || []), ...media],
        images: [...(existing.images || []), ...imageUrls],
      });
      const mergedUrls = extractImageUrlsFromMedia(mergedMedia);
      deduped.set(matchKey, {
        ...normalized,
        ...existing,
        checkin_date: existing.checkin_date || normalized.checkin_date,
        checkout_date: existing.checkout_date || normalized.checkout_date,
        check_in: existing.check_in || normalized.check_in,
        check_out: existing.check_out || normalized.check_out,
        stars: existing.stars ?? normalized.stars,
        room_type: existing.room_type || normalized.room_type,
        board_basis: existing.board_basis || normalized.board_basis,
        address: existing.address || normalized.address,
        amenities:
          Array.isArray(existing.amenities) && existing.amenities.length > 0
            ? existing.amenities
            : normalized.amenities,
        media: mergedMedia,
        images: mergedUrls,
        image_url: mergedUrls[0] || existing.image_url || normalized.image_url,
        featured_image_url: mergedUrls[0] || existing.featured_image_url || normalized.featured_image_url,
      });
    }
  }

  return Array.from(deduped.values());
}

function getOptionTotalCents(opt: Record<string, any>): number {
  const p = opt?.pricing || {};
  return Number(p.total_price_cents ?? p.total_cents ?? p.base_price_cents ?? 0) || 0;
}

/**
 * Detecta quando `options[]` foi criado por erro mapeando hotéis do MESMO pacote
 * (todos com o mesmo preço total, sem `source_proposal_id` e espelhando os hotéis sequenciais).
 */
export function hasAccidentalHotelAsOptionDuplication(
  rawOptions: unknown,
  rawHotels: unknown,
): boolean {
  if (!Array.isArray(rawOptions) || rawOptions.length <= 1) return false;
  const options = rawOptions.filter((o): o is Record<string, any> => Boolean(o && typeof o === "object"));
  if (options.length <= 1) return false;

  // Se alguma opção veio de vinculação real (`source_proposal_id` / quote bundled), preservar sempre
  const hasExplicitBundledSource = options.some(
    (o) => typeof (o as any).source_proposal_id === "string" && (o as any).source_proposal_id.trim(),
  );
  if (hasExplicitBundledSource) return false;

  const prices = options.map(getOptionTotalCents);
  const firstPrice = prices[0] || 0;
  const allSamePrice =
    firstPrice > 0 && prices.every((p) => Math.abs(p - firstPrice) <= 100);

  if (!allSamePrice) {
    return false;
  }

  // Checa se nomes são padrão automático "Opção X — Nome do Hotel" ou se repetem o mesmo hotel
  const allAutoPrefixed = options.every((o) =>
    /^op[cç][aã]o\s*\d+\s*[—–-]/i.test(String(o.name || "")),
  );
  const optionHotelNames = options
    .map((o) =>
      String(o.hotel_name || o.hotels?.[0]?.hotel_name || "")
        .toLowerCase()
        .trim(),
    )
    .filter(Boolean);
  const topHotelNames = Array.isArray(rawHotels)
    ? rawHotels
        .map((h: any) => String(h?.hotel_name || h?.name || "").toLowerCase().trim())
        .filter(Boolean)
    : [];

  const duplicatesSameHotelInOptions =
    optionHotelNames.length >= 2 && new Set(optionHotelNames).size < optionHotelNames.length;
  const mirrorsSameMultiHotelPackage =
    topHotelNames.length >= 2 &&
    optionHotelNames.length === topHotelNames.length &&
    optionHotelNames.every((name, idx) => name === topHotelNames[idx]);

  return Boolean(allAutoPrefixed && (duplicatesSameHotelInOptions || mirrorsSameMultiHotelPackage || optionHotelNames.length >= 2));
}

export function normalizeProposalOptionsAndHotels<
  H extends Record<string, any>,
  O extends Record<string, any>,
>(rawHotels: H[], rawOptions?: O[]): {
  hotels: Record<string, any>[];
  options: Record<string, any>[];
  collapsedAccidentalHotelOptions: boolean;
} {
  const safeHotels = Array.isArray(rawHotels) ? rawHotels : [];
  const safeOptions = Array.isArray(rawOptions) ? rawOptions : [];

  if (safeOptions.length === 0) {
    return {
      hotels: normalizeHotelsList(safeHotels),
      options: [],
      collapsedAccidentalHotelOptions: false,
    };
  }

  if (safeOptions.length === 1) {
    const normalizedSingle = safeOptions.map((opt) => ({
      ...opt,
      hotels: Array.isArray(opt.hotels) ? normalizeHotelsList(opt.hotels) : undefined,
      transfers: Array.isArray(opt.transfers) ? normalizeTransfersList(opt.transfers) : undefined,
      tours: Array.isArray(opt.tours) ? normalizeToursList(opt.tours) : undefined,
    }));
    return {
      hotels: normalizeHotelsList(safeHotels),
      options: normalizedSingle,
      collapsedAccidentalHotelOptions: false,
    };
  }

  if (hasAccidentalHotelAsOptionDuplication(safeOptions, safeHotels)) {
    const optionInnerHotels = safeOptions.flatMap((opt) =>
      Array.isArray(opt.hotels) ? opt.hotels : [],
    );
    const mergedHotels = normalizeHotelsList([...safeHotels, ...optionInnerHotels]);
    return {
      hotels: mergedHotels,
      options: [],
      collapsedAccidentalHotelOptions: true,
    };
  }

  // Opções legítimas: normaliza hotéis, transfers e tours internos de cada opção também
  const normalizedOptions = safeOptions.map((opt) => ({
    ...opt,
    hotels: Array.isArray(opt.hotels) ? normalizeHotelsList(opt.hotels) : [],
    transfers: Array.isArray(opt.transfers) ? normalizeTransfersList(opt.transfers) : [],
    tours: Array.isArray(opt.tours) ? normalizeToursList(opt.tours) : [],
  }));

  return {
    hotels: normalizeHotelsList(safeHotels),
    options: normalizedOptions,
    collapsedAccidentalHotelOptions: false,
  };
}

// ─── Construtor Padrão de Página Web Editável (R5) ────────────────────────────

export function buildDefaultWebPageConfig(proposal: {
  id?: string;
  public_token?: string;
  title?: string;
  subtitle?: string | null;
  destination_city?: string;
  cover_image_url?: string | null;
  flights?: any[];
  hotels?: any[];
  itinerary?: any[];
  transfers?: any[];
  bus_segments?: any[];
  cruises?: any[];
  tours?: any[];
  tickets?: any[];
  insurances?: any[];
  car_rentals?: any[];
  includes?: string[];
  excludes?: string[];
  pricing?: any;
  policies_config?: ProposalWebPolicyConfig | null;
  faq_items?: ProposalWebPageFaqItem[] | null;
  custom_fields?: Record<string, any>;
  options?: any[];
}): ProposalWebPageDTO {
  const rawHeroMedia = normalizeEntityMediaList({
    featured_image_url: proposal.cover_image_url,
    images: typeof proposal.custom_fields?.destination_gallery_urls === "string"
      ? String(proposal.custom_fields.destination_gallery_urls).split(/[\n,|]+/)
      : [],
  });

  const rawPolicies: ProposalWebPolicyConfig | null =
    proposal.policies_config ||
    (proposal.custom_fields?.policies_config && typeof proposal.custom_fields.policies_config === "object"
      ? (proposal.custom_fields.policies_config as ProposalWebPolicyConfig)
      : null);

  const hasFlights = Array.isArray(proposal.flights) && proposal.flights.length > 0;
  const resolvedAgencyPct = rawPolicies?.agency_penalty_pct ?? 30;
  const standardizedAirText = hasFlights ? formatStandardizedAirPoliciesText(resolvedAgencyPct) : "";
  const existingAirText = rawPolicies?.air_policies?.trim() || "";
  const hasCompleteStandardAir =
    existingAirText.includes("Bilhete Nominal e Intransferível") &&
    (existingAirText.includes("24 horas") || existingAirText.includes("ANAC"));
  const mergedAirPolicies = hasFlights
    ? existingAirText
      ? hasCompleteStandardAir
        ? existingAirText
        : `${existingAirText}\n\n${standardizedAirText}`
      : standardizedAirText
    : existingAirText || null;

  const resolvedPolicies: ProposalWebPolicyConfig | null =
    rawPolicies || hasFlights
      ? {
          ...(rawPolicies || {}),
          agency_penalty_pct: resolvedAgencyPct,
          ...(mergedAirPolicies ? { air_policies: mergedAirPolicies } : {}),
        }
      : null;

  const hasAnyPolicy = Boolean(
    resolvedPolicies &&
      Object.values(resolvedPolicies).some((v) =>
        Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 : v !== null && v !== undefined,
      ),
  );

  const resolvedFaqItems: ProposalWebPageFaqItem[] = Array.isArray(proposal.faq_items)
    ? proposal.faq_items.filter((f) => f && f.question && f.answer)
    : Array.isArray(proposal.custom_fields?.faq_items)
      ? (proposal.custom_fields.faq_items as ProposalWebPageFaqItem[]).filter((f) => f && f.question && f.answer)
      : [];

  const blocks: ProposalWebPageBlock[] = [
    {
      id: "blk-hero",
      type: "hero",
      title: proposal.title || `Roteiro ${proposal.destination_city || ""}`.trim(),
      subtitle: proposal.subtitle || undefined,
      visible: true,
      order: 0,
      layout: "split",
      media: rawHeroMedia,
    },
    {
      id: "blk-summary",
      type: "summary",
      title: "Resumo da Viagem",
      visible: true,
      order: 1,
    },
    {
      id: "blk-hotels",
      type: "hotels",
      title: "Hospedagens",
      visible: true,
      order: 2,
      layout: "grid",
    },
    {
      id: "blk-flights",
      type: "flights",
      title: "Voos Previstos",
      visible: true,
      order: 3,
    },
    {
      id: "blk-transfers",
      type: "transfers",
      title: "Traslados e Receptivo",
      visible: true,
      order: 4,
    },
    {
      id: "blk-bus-segments",
      type: "bus_segments",
      title: "Transporte Rodoviário",
      visible: Array.isArray(proposal.bus_segments) && proposal.bus_segments.length > 0,
      order: 4.2,
    },
    {
      id: "blk-cruises",
      type: "cruises",
      title: "Cruzeiro Marítimo & Itinerário Náutico",
      visible: Array.isArray(proposal.cruises) && proposal.cruises.length > 0,
      order: 4.5,
    },
    {
      id: "blk-tours",
      type: "tours",
      title: "Passeios e Experiências",
      visible: true,
      order: 5,
      layout: "grid",
    },
    {
      id: "blk-tickets",
      type: "tickets",
      title: "Ingressos e Atrações",
      visible: Array.isArray(proposal.tickets) && proposal.tickets.length > 0,
      order: 5.3,
      layout: "grid",
    },
    {
      id: "blk-insurances",
      type: "insurances",
      title: "Seguro Viagem",
      visible: Array.isArray(proposal.insurances) && proposal.insurances.length > 0,
      order: 5.6,
    },
    {
      id: "blk-car-rentals",
      type: "car_rentals",
      title: "Locação de Veículos",
      visible: Array.isArray(proposal.car_rentals) && proposal.car_rentals.length > 0,
      order: 5.8,
    },
    {
      id: "blk-itinerary",
      type: "itinerary",
      title: "Roteiro Dia a Dia",
      visible: true,
      order: 6,
    },
    {
      id: "blk-includes",
      type: "includes",
      title: "O que Inclui",
      visible: true,
      order: 7,
    },
    {
      id: "blk-pricing",
      type: "pricing",
      title: "Investimento e Pagamento",
      visible: true,
      order: 8,
    },
    {
      id: "blk-conditions",
      type: "conditions",
      title: "Condições Gerais",
      visible: true,
      order: 9,
    },
    ...(hasAnyPolicy
      ? [
          {
            id: "blk-policies",
            type: "policies" as ProposalWebPageBlockType,
            title: "Políticas, Regras e Cancelamento",
            visible: true,
            order: 9.5,
          },
        ]
      : []),
    ...(resolvedFaqItems.length > 0
      ? [
          {
            id: "blk-faq",
            type: "faq" as ProposalWebPageBlockType,
            title: "Perguntas Frequentes",
            visible: true,
            order: 9.8,
            faqItems: resolvedFaqItems,
          },
        ]
      : []),
    {
      id: "blk-simulation-disclaimer",
      type: "simulation_disclaimer",
      title: "Aviso Legal & Simulação",
      visible: true,
      order: 10,
    },
    {
      id: "blk-related-packages",
      type: "related_packages",
      title: "Outras Experiências Recomendadas",
      visible: true,
      order: 11,
    },
    {
      id: "blk-promo-banner",
      type: "promo_banner",
      title: "Destaques e Campanhas da Agência",
      visible: true,
      order: 12,
    },
  ];

  const installmentsOpts: any[] = Array.isArray(proposal.pricing?.installments_options)
    ? proposal.pricing.installments_options
    : [];
  const boletoOpt = installmentsOpts.find((opt) => String(opt?.method || "").toLowerCase().includes("boleto"));
  const cardOpts = installmentsOpts.filter((opt) => {
    const m = String(opt?.method || "").toLowerCase();
    return m.includes("card") || m.includes("cart") || m.includes("credit");
  });
  const pixOpt = installmentsOpts.find((opt) => String(opt?.method || "").toLowerCase().includes("pix"));
  const hasBoletoOpt = Boolean(boletoOpt);
  const hasCardOpt = cardOpts.length > 0;
  const totalPriceCents = Number(proposal.pricing?.total_price_cents || 0);
  const inferredPixDiscountPct =
    Number(proposal.pricing?.pix_discount_percent || 0) > 0
      ? Math.round(Number(proposal.pricing?.pix_discount_percent))
      : pixOpt?.installment_value_cents && totalPriceCents > 0 && pixOpt.installment_value_cents < totalPriceCents
        ? Math.round(((totalPriceCents - Number(pixOpt.installment_value_cents)) / totalPriceCents) * 100)
        : null;
  const hasPixOpt = Boolean(pixOpt) || Boolean(inferredPixDiscountPct && inferredPixDiscountPct > 0);
  const inferredCardMaxInst = cardOpts.reduce(
    (acc, opt) => Math.max(acc, Number(opt?.installments_count || 0)),
    0,
  );
  const inferredBoletoMaxInst = boletoOpt ? Number(boletoOpt.installments_count || 0) : 0;

  const cleanSubtitle = sanitizeRichTextToPlain(proposal.subtitle) || null;
  return {
    proposal_id: proposal.id,
    headline: proposal.title || null,
    subheadline: cleanSubtitle,
    theme_preset: "editorial",
    card_surface_style: "borderless",
    hero_layout: "split",
    hero_media: rawHeroMedia,
    blocks,
    show_option_tabs: Array.isArray(proposal.options) && proposal.options.length > 1,
    cta_label: "Aprovar Proposta",
    is_published: true,
    seo_title: proposal.title || null,
    seo_description: cleanSubtitle ? cleanSubtitle.slice(0, 400) : null,
    countdown_config: { enabled: false, mode: "proposal_valid_until" },
    availability_config: { enabled: false, spots_remaining: null },
    payment_display_config: {
      show_pix: hasPixOpt || installmentsOpts.length === 0,
      pix_discount_percent: inferredPixDiscountPct,
      show_card: hasCardOpt || installmentsOpts.length === 0,
      max_installments: inferredCardMaxInst > 0 ? Math.min(36, Math.round(inferredCardMaxInst)) : null,
      interest_free: cardOpts.length > 0 ? cardOpts.every((opt) => opt?.has_interest !== true) : true,
      show_boleto: hasBoletoOpt,
      boleto_max_installments:
        inferredBoletoMaxInst > 0 ? Math.min(36, Math.round(inferredBoletoMaxInst)) : null,
      boleto_due_days: null,
      show_financing: false,
      show_installment_simulator: true,
    },
    trust_badges_config: {
      agency_verified: true,
      support_24h: false,
      secure_payment: false,
      free_rebooking: false,
      cadastur_badge: false,
      custom_items: [],
    },
    ...(resolvedPolicies || (proposal as any).agency_default_policies
      ? {
          policies_config: {
            ...((proposal as any).agency_default_policies || {}),
            ...(resolvedPolicies || {}),
          },
        }
      : {}),
    show_flight_route_map: true,
    sticky_card_enabled: true,
    ai_advisor_enabled: true,
    whatsapp_button_enabled: true,
    whatsapp_phone: (proposal as any).agent_whatsapp || (proposal as any).agency_whatsapp || null,
    allow_online_gateway_payment: false,
    show_simulation_disclaimer: true,
    simulation_disclaimer_text: "Esta proposta é uma simulação orçamentária. Valores, tarifas aéreas e disponibilidade hoteleira estão sujeitos a alteração e confirmação formal pela agência e operadoras até o momento do pagamento e emissão dos bilhetes.",
    show_related_packages: true,
    related_packages_title: "Outros Roteiros e Pacotes Recomendados",
    show_agency_promo_banners: true,
    promo_banner_layout: "card_split",
  };
}

/**
 * Soma itens terrestres/serviços com `add_to_quote: true` em centavos inteiros.
 */
export function computeExtraServicesChargeCents(
  transfers?: Array<{ price_cents?: number | null; add_to_quote?: boolean | null }> | null,
  tours?: Array<{ price_cents?: number | null; add_to_quote?: boolean | null }> | null,
): number {
  const trSum = Array.isArray(transfers)
    ? transfers.reduce((acc, item) => acc + (item?.add_to_quote ? Math.max(0, Number(item.price_cents || 0)) : 0), 0)
    : 0;
  const tourSum = Array.isArray(tours)
    ? tours.reduce((acc, item) => acc + (item?.add_to_quote ? Math.max(0, Number(item.price_cents || 0)) : 0), 0)
    : 0;
  return trSum + tourSum;
}

/**
 * Converte um agrupador comparativo (`travel_quote_bundles`) em um `TravelProposalDTO`
 * canônico para renderização unificada no `ProposalWebShowcase`.
 */
export function mapQuoteBundleToTravelProposal(bundle: any): any {
  const rawItems = Array.isArray(bundle?.items) ? bundle.items : [];
  const comp = bundle?.passenger_composition || {};
  const adultsCount = Math.max(1, Number(comp.adults || 2));
  const childrenCount = Math.max(0, Number(comp.children || 0));

  const mappedOptions = rawItems.map((item: any, idx: number) => {
    const listing = item?.listing || {};
    const attrs = listing?.attributes || {};
    const totalPriceCents =
      item?.custom_price_cents != null && Number(item.custom_price_cents) > 0
        ? Number(item.custom_price_cents)
        : Number(listing?.price_cents || 0);

    const hotels = normalizeHotelsList(
      Array.isArray(attrs.lodgings) && attrs.lodgings.length > 0
        ? attrs.lodgings.map((l: any, lIdx: number) => ({
            id: l.id || `bundle-hotel-${idx}-${lIdx}`,
            hotel_name: l.name || l.hotel_name || attrs.hotel_name || listing?.title || "Hospedagem",
            destination: l.city || attrs.destination_city || "",
            board_basis: l.board_basis || attrs.meal_plan || "",
            checkin_date: l.checkin_date || attrs.departure_date || undefined,
            checkout_date: l.checkout_date || attrs.return_date || undefined,
            images: Array.isArray(l.images) ? l.images : Array.isArray(listing?.images) ? listing.images : [],
          }))
        : attrs.hotel_name
          ? [{
              id: `bundle-hotel-${idx}-0`,
              hotel_name: String(attrs.hotel_name),
              destination: attrs.destination_city || "",
              board_basis: attrs.meal_plan || "",
              images: Array.isArray(listing?.images) ? listing.images : [],
            }]
          : [],
    );

    const transfers = normalizeTransfersList(Array.isArray(attrs.transfers) ? attrs.transfers : []);
    const tours = normalizeToursList(Array.isArray(attrs.tours) ? attrs.tours : []);
    const flights = Array.isArray(attrs.flights) ? attrs.flights : [];
    const itinerary = Array.isArray(attrs.itinerary) ? attrs.itinerary : [];
    const includes = Array.isArray(attrs.inclusions)
      ? attrs.inclusions.map(String)
      : Array.isArray(attrs.includes)
        ? attrs.includes.map(String)
        : [];
    const excludes = Array.isArray(attrs.excludes) ? attrs.excludes.map(String) : [];

    return {
      id: String(item?.id || `bundle-opt-${idx + 1}`),
      name: String(item?.option_label || `Opção ${idx + 1}`),
      badge: item?.badge_text || undefined,
      hotel_name: hotels[0]?.hotel_name || attrs.hotel_name || undefined,
      meal_plan: hotels[0]?.board_basis || attrs.meal_plan || undefined,
      airline: flights[0]?.airline_name || flights[0]?.airline || undefined,
      hotels,
      flights,
      transfers,
      tours,
      itinerary,
      includes,
      excludes,
      cover_image_url: listing?.cover_image_url || listing?.images?.[0] || null,
      notes: item?.advisor_notes || bundle?.intro_notes || undefined,
      is_recommended: idx === 0 || String(item?.badge_text || "").toLowerCase().includes("recomend"),
      pricing: {
        currency: "BRL",
        total_price_cents: totalPriceCents,
        total_cents: totalPriceCents,
        per_adult_cents: Math.round(totalPriceCents / adultsCount),
        installments: Math.max(1, Number(attrs.max_installments || 1)),
      },
    };
  });

  const primaryOpt = mappedOptions[0] || {};
  const primaryAttrs = rawItems[0]?.listing?.attributes || {};
  const bundleStoreSettings =
    bundle?.store?.settings && typeof bundle.store.settings === "object"
      ? (bundle.store.settings as Record<string, any>)
      : {};
  const bundleWhatsapp =
    bundleStoreSettings.whatsapp_phone ||
    bundleStoreSettings.whatsapp ||
    bundleStoreSettings.contactWhatsapp ||
    bundle?.store?.phone ||
    null;

  return {
    id: String(bundle?.id || "bundle"),
    store_id: String(bundle?.store_id || bundle?.store?.id || ""),
    agency_name: bundle?.store?.name || "Agência de Viagens",
    agency_logo_url: bundle?.store?.logo_url || null,
    agency_whatsapp: bundleWhatsapp,
    agency_promo_banners: Array.isArray(bundleStoreSettings.agency_promo_banners)
      ? bundleStoreSettings.agency_promo_banners
      : null,
    quote_id: String(bundle?.id || "bundle"),
    public_token: String(bundle?.slug || bundle?.id || ""),
    title: String(bundle?.title || "Proposta Comparativa"),
    subtitle: bundle?.intro_notes || null,
    cover_image_url:
      primaryOpt.cover_image_url ||
      rawItems[0]?.listing?.cover_image_url ||
      rawItems[0]?.listing?.images?.[0] ||
      null,
    client_name: String(bundle?.client_name || "Viajante"),
    client_whatsapp: String(bundle?.client_phone || ""),
    client_email: bundle?.client_email || null,
    adults_count: adultsCount,
    children_count: childrenCount,
    children_ages: Array.isArray(comp.children_ages) ? comp.children_ages : [],
    canvas_format: "a4-portrait",
    template_theme: "editorial-flat",
    destination_city: String(
      primaryAttrs.destination_city ||
        primaryOpt.hotels?.[0]?.destination ||
        bundle?.title ||
        "Destino",
    ),
    travel_start_date: primaryAttrs.departure_date || null,
    travel_end_date: primaryAttrs.return_date || null,
    flights: primaryOpt.flights || [],
    hotels: primaryOpt.hotels || [],
    itinerary: primaryOpt.itinerary || [],
    transfers: primaryOpt.transfers || [],
    tours: primaryOpt.tours || [],
    rooms: [],
    includes: primaryOpt.includes || [],
    excludes: primaryOpt.excludes || [],
    pricing: primaryOpt.pricing || { currency: "BRL", total_price_cents: 0 },
    options: mappedOptions,
    status: "sent",
    created_at: bundle?.created_at || new Date().toISOString(),
    updated_at: bundle?.updated_at || new Date().toISOString(),
  };
}

/**
 * Constrói e sanitiza o payload canônico para `upsertProposalWebPage`
 * (clamping numérico, defaults seguros e normalização de campos nulos).
 */
export function buildWebPageUpsertPayload(
  proposalId: string,
  webCfg: ProposalWebPageDTO,
  publishProposal = false,
) {
  const safeNum = (val: unknown, min: number, max: number, integer = false): number | null => {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") return null;
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    if (min >= 1 && n <= 0) return null;
    const clamped = Math.max(min, Math.min(max, n));
    return integer ? Math.round(clamped) : clamped;
  };

  return {
    proposalId,
    slug: webCfg.slug || null,
    headline: webCfg.headline || null,
    subheadline: webCfg.subheadline || null,
    theme_preset: webCfg.theme_preset || "editorial",
    card_surface_style: webCfg.card_surface_style || "borderless",
    accent_color: webCfg.accent_color || null,
    hero_layout: webCfg.hero_layout || "split",
    hero_media: Array.isArray(webCfg.hero_media) ? webCfg.hero_media : [],
    blocks: Array.isArray(webCfg.blocks) ? webCfg.blocks : [],
    show_option_tabs: Boolean(webCfg.show_option_tabs),
    cta_label: webCfg.cta_label || "Aprovar Proposta",
    is_published: webCfg.is_published !== false,
    publishProposal,
    seo_title: webCfg.seo_title || null,
    seo_description: webCfg.seo_description || null,
    countdown_config: webCfg.countdown_config
      ? {
          enabled: Boolean(webCfg.countdown_config.enabled),
          mode:
            webCfg.countdown_config.mode === "custom"
              ? ("custom" as const)
              : ("proposal_valid_until" as const),
          custom_ends_at: webCfg.countdown_config.custom_ends_at || null,
          label: webCfg.countdown_config.label || null,
          subtitle: webCfg.countdown_config.subtitle || null,
          placement: webCfg.countdown_config.placement || "inside_price_card",
          corner_position: webCfg.countdown_config.corner_position || "bottom_left",
          style_preset: webCfg.countdown_config.style_preset || "amber_urgency",
          display_format: webCfg.countdown_config.display_format || "standard",
          bg_color: webCfg.countdown_config.bg_color || null,
          text_color: webCfg.countdown_config.text_color || null,
          image_url: webCfg.countdown_config.image_url || null,
          cta_label: webCfg.countdown_config.cta_label || null,
          auto_open_modal: Boolean(webCfg.countdown_config.auto_open_modal),
        }
      : undefined,
    availability_config: webCfg.availability_config
      ? {
          enabled: Boolean(webCfg.availability_config.enabled),
          spots_remaining: safeNum(webCfg.availability_config.spots_remaining, 0, 9999, true),
          label: webCfg.availability_config.label || null,
        }
      : undefined,
    payment_display_config: webCfg.payment_display_config
      ? {
          ...webCfg.payment_display_config,
          pix_discount_percent: safeNum(webCfg.payment_display_config.pix_discount_percent, 0, 100),
          max_installments: safeNum(webCfg.payment_display_config.max_installments, 1, 36, true),
          boleto_due_days: safeNum(webCfg.payment_display_config.boleto_due_days, 1, 90, true),
          boleto_max_installments: safeNum(webCfg.payment_display_config.boleto_max_installments, 1, 36, true),
        }
      : undefined,
    trust_badges_config: webCfg.trust_badges_config || undefined,
    show_flight_route_map: webCfg.show_flight_route_map !== false,
    sticky_card_enabled: webCfg.sticky_card_enabled !== false,
    ai_advisor_enabled: webCfg.ai_advisor_enabled !== false,
    ai_advisor_prompt: webCfg.ai_advisor_prompt || null,
    whatsapp_button_enabled: webCfg.whatsapp_button_enabled !== false,
    whatsapp_phone: webCfg.whatsapp_phone || null,
    allow_online_gateway_payment: Boolean(webCfg.allow_online_gateway_payment),
    payment_gateway_url: webCfg.payment_gateway_url || null,
    show_simulation_disclaimer: webCfg.show_simulation_disclaimer !== false,
    simulation_disclaimer_text: webCfg.simulation_disclaimer_text || null,
    show_related_packages: webCfg.show_related_packages !== false,
    related_packages_title: webCfg.related_packages_title || null,
    promo_banner_url: webCfg.promo_banner_url || null,
    promo_banner_link: webCfg.promo_banner_link || null,
    promo_banner_layout: webCfg.promo_banner_layout || "card_split",
    promo_banner_title: webCfg.promo_banner_title || null,
    promo_banner_subtitle: webCfg.promo_banner_subtitle || null,
    promo_banner_cta_label: webCfg.promo_banner_cta_label || null,
    promo_banner_badge: webCfg.promo_banner_badge || null,
    show_agency_promo_banners: webCfg.show_agency_promo_banners !== false,
    policies_config: webCfg.policies_config || undefined,
    advisor_knowledge_docs: Array.isArray(webCfg.advisor_knowledge_docs)
      ? webCfg.advisor_knowledge_docs.slice(0, 12)
      : undefined,
  };
}
