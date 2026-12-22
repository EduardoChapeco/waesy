/**
 * editorial-domain.ts — Motor Puro de Domínio do Calendário Editorial Multicanal
 *
 * Contém tipos canônicos, canais de destino, pipeline Kanban, status de aprovação,
 * gerador de UTM, calendário sazonal por nicho e composição segura de copy com Brand DNA.
 */

export type EditorialChannel = "vitrine" | "social" | "whatsapp" | "all";

export type EditorialDestinationChannel =
  | "instagram_feed"
  | "instagram_reels"
  | "instagram_stories"
  | "whatsapp_campaign"
  | "whatsapp_status"
  | "app_vitrine"
  | "google_business"
  | "email_marketing";

export type EditorialStage =
  | "idea"
  | "in_production"
  | "pending_approval"
  | "scheduled"
  | "published";

export type EditorialStatus =
  | "draft"
  | "pending_approval"
  | "scheduled"
  | "published"
  | "failed"
  | "cancelled";

export type EditorialPostType = "story" | "flyer" | "product_drop" | "ad_campaign";

export interface EditorialMediaItem {
  id: string;
  url: string;
  kind: "image" | "video";
  alt?: string;
  source?: "upload" | "studio" | "flyer" | "catalog";
  order: number;
}

export interface EditorialApprovalEntry {
  action: "submitted" | "approved" | "changes_requested" | "published";
  actor_name?: string;
  comment?: string;
  at: string;
}

export interface EditorialUtmConfig {
  campaign_name?: string;
  target_url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
}

export interface ScheduledPost {
  id: string;
  store_id: string;
  title: string;
  content?: string;
  first_comment?: string;
  hashtags?: string[];
  type: EditorialPostType;
  /** Campo legado mantido para retrocompatibilidade com testes e filtros simples */
  channel?: EditorialChannel;
  /** Multi-seleção de canais de destino (nível mLabs/Buffer) */
  channels: EditorialDestinationChannel[];
  media_items: EditorialMediaItem[];
  editorial_stage: EditorialStage;
  status: EditorialStatus;
  scheduled_for: string;
  published_at?: string | null;
  theme_id?: string;
  image_url?: string;
  seasonal_key?: string;
  seasonal_label?: string;
  campaign_name?: string;
  target_url?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  linked_catalog_item_id?: string | null;
  linked_catalog_item_title?: string | null;
  linked_studio_project_id?: string | null;
  linked_task_id?: string | null;
  linked_whatsapp_campaign_id?: string | null;
  approval_comment?: string | null;
  approved_by_profile_id?: string | null;
  approved_at?: string | null;
  approval_history?: EditorialApprovalEntry[];
  brand_dna_applied?: boolean;
  utm_metrics?: {
    clicks: number;
    leads: number;
  };
  error_message?: string | null;
  storage_source?: "editorial_calendar_posts" | "events" | "stories";
  created_at: string;
  updated_at?: string;
}

export interface EditorialDestinationMeta {
  id: EditorialDestinationChannel;
  label: string;
  shortLabel: string;
  group: "instagram" | "whatsapp" | "app" | "google" | "email";
  previewTab: "instagram" | "whatsapp" | "app" | "google" | "email";
  utmSource: string;
  utmMedium: string;
  badgeClass: string;
}

export const EDITORIAL_DESTINATIONS: EditorialDestinationMeta[] = [
  {
    id: "instagram_feed",
    label: "Instagram Feed / Carrossel",
    shortLabel: "IG Feed",
    group: "instagram",
    previewTab: "instagram",
    utmSource: "instagram",
    utmMedium: "social_feed",
    badgeClass: "bg-primary/10 text-primary",
  },
  {
    id: "instagram_reels",
    label: "Instagram Reels",
    shortLabel: "IG Reels",
    group: "instagram",
    previewTab: "instagram",
    utmSource: "instagram",
    utmMedium: "social_reels",
    badgeClass: "bg-primary/10 text-primary",
  },
  {
    id: "instagram_stories",
    label: "Instagram Stories",
    shortLabel: "IG Stories",
    group: "instagram",
    previewTab: "instagram",
    utmSource: "instagram",
    utmMedium: "social_stories",
    badgeClass: "bg-primary/10 text-primary",
  },
  {
    id: "whatsapp_campaign",
    label: "WhatsApp Campanha",
    shortLabel: "WA Campanha",
    group: "whatsapp",
    previewTab: "whatsapp",
    utmSource: "whatsapp",
    utmMedium: "campaign",
    badgeClass: "bg-success/10 text-success",
  },
  {
    id: "whatsapp_status",
    label: "WhatsApp Status",
    shortLabel: "WA Status",
    group: "whatsapp",
    previewTab: "whatsapp",
    utmSource: "whatsapp",
    utmMedium: "status",
    badgeClass: "bg-success/10 text-success",
  },
  {
    id: "app_vitrine",
    label: "App Oficial & Vitrine",
    shortLabel: "App / Vitrine",
    group: "app",
    previewTab: "app",
    utmSource: "app_oficial",
    utmMedium: "vitrine",
    badgeClass: "bg-info/10 text-info",
  },
  {
    id: "google_business",
    label: "Google Meu Negócio",
    shortLabel: "Google",
    group: "google",
    previewTab: "google",
    utmSource: "google",
    utmMedium: "gbp_post",
    badgeClass: "bg-secondary text-secondary-foreground",
  },
  {
    id: "email_marketing",
    label: "E-mail Marketing",
    shortLabel: "E-mail",
    group: "email",
    previewTab: "email",
    utmSource: "email",
    utmMedium: "newsletter",
    badgeClass: "bg-muted text-foreground",
  },
];

export const EDITORIAL_DESTINATION_MAP: Record<EditorialDestinationChannel, EditorialDestinationMeta> =
  Object.fromEntries(EDITORIAL_DESTINATIONS.map((d) => [d.id, d])) as Record<
    EditorialDestinationChannel,
    EditorialDestinationMeta
  >;

export const EDITORIAL_KANBAN_COLUMNS: Array<{
  id: EditorialStage;
  label: string;
  defaultStatus: EditorialStatus;
  toneClass: string;
}> = [
  { id: "idea", label: "Ideia", defaultStatus: "draft", toneClass: "bg-muted text-muted-foreground" },
  {
    id: "in_production",
    label: "Em Produção",
    defaultStatus: "draft",
    toneClass: "bg-info/10 text-info",
  },
  {
    id: "pending_approval",
    label: "Aguardando Aprovação",
    defaultStatus: "pending_approval",
    toneClass: "bg-warning text-warning-strong",
  },
  {
    id: "scheduled",
    label: "Agendado",
    defaultStatus: "scheduled",
    toneClass: "bg-primary/10 text-primary",
  },
  {
    id: "published",
    label: "Publicado",
    defaultStatus: "published",
    toneClass: "bg-success/10 text-success",
  },
];

export const EDITORIAL_STATUS_META: Record<
  EditorialStatus,
  { label: string; badgeClass: string; defaultStage: EditorialStage }
> = {
  draft: {
    label: "Rascunho",
    badgeClass: "bg-muted text-muted-foreground",
    defaultStage: "in_production",
  },
  pending_approval: {
    label: "Aguardando Aprovação",
    badgeClass: "bg-warning text-warning-strong",
    defaultStage: "pending_approval",
  },
  scheduled: {
    label: "Agendado",
    badgeClass: "bg-primary/10 text-primary",
    defaultStage: "scheduled",
  },
  published: {
    label: "Publicado",
    badgeClass: "bg-success/10 text-success",
    defaultStage: "published",
  },
  failed: {
    label: "Falha",
    badgeClass: "bg-destructive/10 text-destructive",
    defaultStage: "in_production",
  },
  cancelled: {
    label: "Cancelado",
    badgeClass: "bg-muted text-muted-foreground",
    defaultStage: "idea",
  },
};

export function mapLegacyChannelToDestinations(channel?: EditorialChannel): EditorialDestinationChannel[] {
  switch (channel) {
    case "vitrine":
      return ["app_vitrine"];
    case "social":
      return ["instagram_feed"];
    case "whatsapp":
      return ["whatsapp_campaign"];
    case "all":
    default:
      return ["instagram_feed", "whatsapp_campaign", "app_vitrine"];
  }
}

export function mapDestinationsToLegacyChannel(
  channels?: EditorialDestinationChannel[],
): EditorialChannel {
  if (!channels || channels.length === 0) return "all";
  const groups = new Set(
    channels.map((ch) => EDITORIAL_DESTINATION_MAP[ch]?.group).filter(Boolean),
  );
  if (groups.size > 1) return "all";
  const single = Array.from(groups)[0];
  if (single === "whatsapp") return "whatsapp";
  if (single === "app") return "vitrine";
  if (single === "instagram") return "social";
  return "all";
}

export function normalizeEditorialStageAndStatus(params: {
  stage?: EditorialStage;
  status?: EditorialStatus;
}): { stage: EditorialStage; status: EditorialStatus } {
  const { stage, status } = params;
  if (status === "failed") {
    return { stage: stage || "in_production", status: "failed" };
  }
  if (status === "cancelled") {
    return { stage: stage || "idea", status: "cancelled" };
  }
  if (stage === "published" || status === "published") {
    return { stage: "published", status: "published" };
  }
  if (stage === "pending_approval" || status === "pending_approval") {
    return { stage: "pending_approval", status: "pending_approval" };
  }
  if (stage === "idea") {
    return { stage: "idea", status: "draft" };
  }
  if (stage === "in_production") {
    return { stage: "in_production", status: "draft" };
  }
  if (status === "draft") {
    return { stage: stage || "in_production", status: "draft" };
  }
  return { stage: "scheduled", status: "scheduled" };
}

export function slugifyCampaignParam(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

export function buildEditorialUtmUrl(params: EditorialUtmConfig): string {
  const base = String(params.target_url || "").trim();
  if (!base) return "";
  try {
    const normalized = /^https?:\/\//i.test(base) ? base : `https://${base}`;
    const u = new URL(normalized);
    if (params.utm_source) u.searchParams.set("utm_source", slugifyCampaignParam(params.utm_source));
    if (params.utm_medium) u.searchParams.set("utm_medium", slugifyCampaignParam(params.utm_medium));
    const campaignVal = params.utm_campaign || params.campaign_name;
    if (campaignVal) u.searchParams.set("utm_campaign", slugifyCampaignParam(campaignVal));
    if (params.utm_content) u.searchParams.set("utm_content", slugifyCampaignParam(params.utm_content));
    return u.toString();
  } catch {
    return base;
  }
}

// ── DATAS SAZONAIS & OPORTUNIDADES DO NICHO ──────────────────────────────────

export interface SeasonalOpportunity {
  key: string;
  dateKey: string; // YYYY-MM-DD
  month: number; // 1..12
  day: number; // 1..31
  title: string;
  suggestedCampaign: string;
  suggestedType: EditorialPostType;
  suggestedChannels: EditorialDestinationChannel[];
  nicheScope: "all" | "tourism" | "gastronomy" | "health_beauty" | "real_estate" | "events" | "retail";
}

function nthWeekdayOfMonth(year: number, monthIndex0: number, weekday: number, nth: number): number {
  const firstDay = new Date(year, monthIndex0, 1).getDay();
  const offset = (weekday - firstDay + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

function lastFridayOfNovember(year: number): number {
  // Black Friday: 4ª sexta-feira de novembro (ou dia seguinte à 4ª quinta)
  const fourthThursday = nthWeekdayOfMonth(year, 10, 4, 4);
  return fourthThursday + 1;
}

function formatDateKey(year: number, month1: number, day: number): string {
  return `${year}-${String(month1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getSeasonalOpportunitiesForMonth(
  year: number,
  monthIndex0: number,
  niche: string,
): SeasonalOpportunity[] {
  const month1 = monthIndex0 + 1;
  const isTourism = niche === "tourism" || /turis|viag|agenc|hotel/.test(niche);
  const isGastro = niche === "gastronomy" || /gastro|restaur|food|delivery/.test(niche);
  const isHealthBeauty =
    ["healthcare", "dental", "psychology", "aesthetics_clinic", "beauty_salon", "barbershop"].includes(
      niche,
    ) || /saud|clin|belez|barbe|estet/.test(niche);
  const isRealEstate = niche === "real_estate";
  const isEvents = niche === "events";

  const allEvents: Array<Omit<SeasonalOpportunity, "dateKey">> = [
    // Janeiro
    {
      key: "verao_alta_temporada",
      month: 1,
      day: 10,
      title: isTourism ? "Alta Temporada de Verão" : "Liquidação de Verão",
      suggestedCampaign: isTourism ? "verao_alta_temporada" : "liquidacao_verao",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "instagram_stories", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    // Fevereiro
    {
      key: "esquenta_carnaval",
      month: 2,
      day: 15,
      title: isTourism ? "Pacotes de Carnaval" : "Campanha de Carnaval",
      suggestedCampaign: "carnaval",
      suggestedType: "flyer",
      suggestedChannels: ["instagram_reels", "instagram_stories", "whatsapp_campaign"],
      nicheScope: "all",
    },
    // Março
    {
      key: "dia_mulher",
      month: 3,
      day: 8,
      title: "Dia Internacional da Mulher",
      suggestedCampaign: "dia_da_mulher",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "dia_consumidor",
      month: 3,
      day: 15,
      title: "Semana do Consumidor",
      suggestedCampaign: "semana_consumidor",
      suggestedType: "product_drop",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine", "email_marketing"],
      nicheScope: "all",
    },
    // Abril
    {
      key: "pascoa",
      month: 4,
      day: 12,
      title: isTourism ? "Feriado de Páscoa & Tiradentes" : "Campanha de Páscoa",
      suggestedCampaign: "pascoa",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "instagram_stories", "whatsapp_campaign"],
      nicheScope: "all",
    },
    // Maio
    {
      key: "dia_das_maes",
      month: 5,
      day: nthWeekdayOfMonth(year, 4, 0, 2),
      title: "Dia das Mães",
      suggestedCampaign: "dia_das_maes",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "instagram_reels", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "pre_venda_inverno",
      month: 5,
      day: 20,
      title: "Pré-venda Temporada de Inverno",
      suggestedCampaign: "temporada_inverno",
      suggestedType: "product_drop",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "tourism",
    },
    // Junho
    {
      key: "dia_dos_namorados",
      month: 6,
      day: 12,
      title: isTourism ? "Roteiros Românticos · Dia dos Namorados" : "Dia dos Namorados",
      suggestedCampaign: "dia_dos_namorados",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "instagram_stories", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "sao_joao_festas",
      month: 6,
      day: 24,
      title: isGastro ? "Cardápio Especial de São João" : "Campanha de São João",
      suggestedCampaign: "sao_joao",
      suggestedType: "flyer",
      suggestedChannels: ["instagram_stories", "whatsapp_status"],
      nicheScope: "all",
    },
    // Julho
    {
      key: "ferias_de_julho",
      month: 7,
      day: 5,
      title: "Férias de Julho",
      suggestedCampaign: "ferias_de_julho",
      suggestedType: "product_drop",
      suggestedChannels: ["instagram_feed", "instagram_reels", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "neve_serra_gaucha",
      month: 7,
      day: 15,
      title: "Alta Temporada de Inverno & Neve",
      suggestedCampaign: "alta_temporada_inverno",
      suggestedType: "flyer",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "tourism",
    },
    // Agosto
    {
      key: "dia_dos_pais",
      month: 8,
      day: nthWeekdayOfMonth(year, 7, 0, 2),
      title: "Dia dos Pais",
      suggestedCampaign: "dia_dos_pais",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    // Setembro
    {
      key: "semana_do_brasil",
      month: 9,
      day: 7,
      title: isTourism ? "Feriado 7 de Setembro" : "Semana do Brasil",
      suggestedCampaign: "semana_do_brasil",
      suggestedType: "product_drop",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "dia_do_cliente",
      month: 9,
      day: 15,
      title: "Dia do Cliente",
      suggestedCampaign: "dia_do_cliente",
      suggestedType: "ad_campaign",
      suggestedChannels: ["whatsapp_campaign", "email_marketing", "app_vitrine"],
      nicheScope: "all",
    },
    // Outubro
    {
      key: "dia_das_criancas",
      month: 10,
      day: 12,
      title: isTourism ? "Feriado Outubro · Viagem em Família" : "Dia das Crianças",
      suggestedCampaign: "dia_das_criancas",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "instagram_stories", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    // Novembro
    {
      key: "esquenta_black_friday",
      month: 11,
      day: 15,
      title: isTourism ? "Esquenta Black Friday Viagens" : "Esquenta Black Friday",
      suggestedCampaign: "esquenta_black_friday",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_stories", "whatsapp_campaign", "email_marketing"],
      nicheScope: "all",
    },
    {
      key: "black_friday",
      month: 11,
      day: lastFridayOfNovember(year),
      title: "Black Friday",
      suggestedCampaign: "black_friday",
      suggestedType: "product_drop",
      suggestedChannels: [
        "instagram_feed",
        "instagram_reels",
        "whatsapp_campaign",
        "app_vitrine",
        "email_marketing",
      ],
      nicheScope: "all",
    },
    // Dezembro
    {
      key: "natal",
      month: 12,
      day: 15,
      title: isTourism ? "Pacotes de Natal & Férias" : "Campanha de Natal",
      suggestedCampaign: "natal",
      suggestedType: "ad_campaign",
      suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
    {
      key: "reveillon_alta_temporada",
      month: 12,
      day: 26,
      title: isTourism ? "Réveillon & Alta Temporada" : "Virada de Ano",
      suggestedCampaign: "reveillon_alta_temporada",
      suggestedType: "flyer",
      suggestedChannels: ["instagram_stories", "whatsapp_campaign", "app_vitrine"],
      nicheScope: "all",
    },
  ];

  // Oportunidade mensal recorrente específica do nicho (sempre oferece gancho comercial no mês)
  const monthlyNicheHook: Omit<SeasonalOpportunity, "dateKey"> | null = isTourism
    ? {
        key: `oportunidade_turismo_${month1}`,
        month: month1,
        day: 22,
        title: "Abertura de Grupo & Pré-reserva",
        suggestedCampaign: `grupos_mes_${month1}`,
        suggestedType: "flyer",
        suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
        nicheScope: "tourism",
      }
    : isGastro
      ? {
          key: `festival_gastro_${month1}`,
          month: month1,
          day: 18,
          title: "Combo Especial do Fim de Semana",
          suggestedCampaign: `combo_especial_${month1}`,
          suggestedType: "flyer",
          suggestedChannels: ["instagram_stories", "whatsapp_campaign", "app_vitrine"],
          nicheScope: "gastronomy",
        }
      : isHealthBeauty
        ? {
            key: `agenda_protocolos_${month1}`,
            month: month1,
            day: 10,
            title: "Agenda Aberta & Pacote do Mês",
            suggestedCampaign: `agenda_mes_${month1}`,
            suggestedType: "ad_campaign",
            suggestedChannels: ["instagram_feed", "whatsapp_campaign", "google_business"],
            nicheScope: "health_beauty",
          }
        : isRealEstate
          ? {
              key: `feirao_imoveis_${month1}`,
              month: month1,
              day: 18,
              title: "Seleção de Imóveis em Destaque",
              suggestedCampaign: `destaques_imoveis_${month1}`,
              suggestedType: "product_drop",
              suggestedChannels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
              nicheScope: "real_estate",
            }
          : isEvents
            ? {
                key: `virada_lote_${month1}`,
                month: month1,
                day: 20,
                title: "Virada de Lote & Programação",
                suggestedCampaign: `virada_lote_${month1}`,
                suggestedType: "flyer",
                suggestedChannels: ["instagram_reels", "instagram_stories", "whatsapp_campaign"],
                nicheScope: "events",
              }
            : null;

  const combined = [...allEvents, ...(monthlyNicheHook ? [monthlyNicheHook] : [])];

  return combined
    .filter((ev) => ev.month === month1)
    .filter((ev) => {
      if (ev.nicheScope === "all") return true;
      if (ev.nicheScope === "tourism") return isTourism;
      if (ev.nicheScope === "gastronomy") return isGastro;
      if (ev.nicheScope === "health_beauty") return isHealthBeauty;
      if (ev.nicheScope === "real_estate") return isRealEstate;
      if (ev.nicheScope === "events") return isEvents;
      return true;
    })
    .map((ev) => ({
      ...ev,
      dateKey: formatDateKey(year, ev.month, ev.day),
    }))
    .sort((a, b) => a.day - b.day);
}

/**
 * Retorna oportunidades sazonais do mês atual somadas às próximas datas âncora
 * nos meses seguintes (útil para planejamento antecipado de campanhas).
 */
export function getUpcomingSeasonalOpportunities(
  anchorDate: Date,
  niche: string,
  maxItems = 6,
): SeasonalOpportunity[] {
  const results: SeasonalOpportunity[] = [];
  const seenKeys = new Set<string>();
  const baseYear = anchorDate.getFullYear();
  const baseMonth = anchorDate.getMonth();

  for (let offset = 0; offset < 4 && results.length < maxItems; offset += 1) {
    const d = new Date(baseYear, baseMonth + offset, 1);
    const monthEvents = getSeasonalOpportunitiesForMonth(d.getFullYear(), d.getMonth(), niche);
    for (const ev of monthEvents) {
      if (offset > 0 && ev.key.startsWith("oportunidade_")) continue;
      if (seenKeys.has(ev.key)) continue;
      seenKeys.add(ev.key);
      results.push(ev);
      if (results.length >= maxItems) break;
    }
  }
  return results;
}

// ── COMPOSITOR DETERMINÍSTICO & SANITIZAÇÃO BRAND DNA ────────────────────────

export interface BrandDnaCopyProfile {
  companyName: string;
  archetype?: string;
  toneOfVoice?: string;
  toneRules?: string[];
  doWords?: string[];
  dontWords?: string[];
  contentPillars?: string[];
}

export function sanitizeTextAgainstDontWords(text: string, dontWords: string[] = []): string {
  let out = String(text || "");
  for (const raw of dontWords) {
    const word = String(raw || "").trim();
    if (!word) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "").replace(/\s{2,}/g, " ");
  }
  return out.replace(/\s+([.,!?;:])/g, "$1").trim();
}

export function composeDeterministicBrandDnaCopy(params: {
  brand: BrandDnaCopyProfile;
  topic: string;
  channels: EditorialDestinationChannel[];
  offerTitle?: string;
  offerPriceFormatted?: string;
  seasonalLabel?: string;
  selectedPillar?: string;
  utmUrl?: string;
}): {
  title: string;
  caption: string;
  firstComment: string;
  hashtags: string[];
} {
  const { brand, topic, channels, offerTitle, offerPriceFormatted, seasonalLabel, selectedPillar, utmUrl } = params;
  const dontWords = brand.dontWords || [];
  const doWords = (brand.doWords || []).map((w) => w.trim()).filter(Boolean);
  const pillars = (brand.contentPillars || []).map((p) => p.trim()).filter(Boolean);
  const activePillar = selectedPillar?.trim() || pillars[0] || "";

  const headlineBase = offerTitle || seasonalLabel || topic || `Destaque ${brand.companyName}`;
  const headline = sanitizeTextAgainstDontWords(headlineBase, dontWords);

  const doCue = doWords.length > 0 ? `Foco em ${doWords.slice(0, 2).join(" e ")}.` : "";
  const pillarCue = activePillar ? `Pilar: ${activePillar}.` : "";
  const priceLine = offerPriceFormatted ? `Condição a partir de ${offerPriceFormatted}.` : "";
  const hasWhatsApp = channels.includes("whatsapp_campaign") || channels.includes("whatsapp_status");
  const ctaLine = utmUrl
    ? `Confira os detalhes em: ${utmUrl}`
    : hasWhatsApp
      ? `Responda esta mensagem para consultar disponibilidade com a equipe ${brand.companyName}.`
      : `Fale com a equipe ${brand.companyName} para garantir sua condição.`;

  const captionLines = [
    headline,
    seasonalLabel && seasonalLabel !== headline ? `Oportunidade especial: ${seasonalLabel}.` : "",
    priceLine,
    doCue,
    ctaLine,
  ].filter(Boolean);

  const caption = sanitizeTextAgainstDontWords(captionLines.join("\n\n"), dontWords);

  const rawHashtags = [
    brand.companyName,
    ...(pillars.slice(0, 2)),
    ...(doWords.slice(0, 2)),
    seasonalLabel || "",
  ]
    .map((h) =>
      String(h || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]/g, ""),
    )
    .filter((h) => h.length >= 3)
    .filter((h) => !dontWords.some((dw) => dw.toLowerCase() === h.toLowerCase()));

  const uniqueHashtags = Array.from(new Set(rawHashtags)).slice(0, 6);
  const firstComment = sanitizeTextAgainstDontWords(
    [pillarCue, uniqueHashtags.map((h) => `#${h}`).join(" ")].filter(Boolean).join("\n"),
    dontWords,
  );

  return {
    title: headline.slice(0, 120),
    caption,
    firstComment,
    hashtags: uniqueHashtags,
  };
}

// ============================================================================
// MATRIZ CANÔNICA DE FORMATOS, DIMENSÕES REAIS, SAFE ZONES E IMPRESSÃO
// ============================================================================

export type EditorialFormatId =
  | "ig_feed_4_5"
  | "ig_feed_1_1"
  | "ig_story_9_16"
  | "ig_reels_9_16"
  | "wa_status_9_16"
  | "wa_card_16_9"
  | "app_card_16_9"
  | "app_card_4_5"
  | "google_post_4_3"
  | "email_600"
  | "print_a4"
  | "print_a5"
  | "print_flyer_10x15"
  | "sticker_round"
  | "sticker_square";

export type EditorialFormatCategory = "instagram" | "whatsapp" | "app" | "google" | "email" | "print";

export type PrintSubstrateId =
  | "couche_matte"
  | "couche_gloss"
  | "offset_natural"
  | "kraft"
  | "vinyl_white"
  | "vinyl_clear";

export type PrintCutShape = "rect" | "rounded" | "circle";

export interface EditorialFormatSpec {
  id: EditorialFormatId;
  label: string;
  shortLabel: string;
  category: EditorialFormatCategory;
  ratioLabel: string;
  /** Largura lógica real do arquivo/arte em pixels (sem compressão) */
  widthPx: number;
  /** Altura lógica real do arquivo/arte em pixels (sem compressão) */
  heightPx: number;
  /** Dimensões físicas em mm (quando aplicável a impressão) */
  widthMm?: number;
  heightMm?: number;
  /** Sangria recomendada em pixels na escala lógica (ex: 3mm @ 300dpi ≈ 35px) */
  bleedPx?: number;
  /** Margens internas de safe zone em % */
  safeTopPct?: number;
  safeBottomPct?: number;
  safeSidePct?: number;
  /** Forma padrão de corte para adesivos/impressos */
  defaultCutShape?: PrintCutShape;
  /** Compatibilidade com CreativeArtboardRenderer / SocialTemplates */
  studioRatio: "9:16" | "4:5" | "1:1" | "16:9";
}

export const EDITORIAL_FORMAT_SPECS: EditorialFormatSpec[] = [
  {
    id: "ig_feed_4_5",
    label: "Instagram Feed (4:5)",
    shortLabel: "Feed 4:5",
    category: "instagram",
    ratioLabel: "4:5",
    widthPx: 1080,
    heightPx: 1350,
    safeTopPct: 5,
    safeBottomPct: 5,
    safeSidePct: 5,
    studioRatio: "4:5",
  },
  {
    id: "ig_feed_1_1",
    label: "Instagram Feed (1:1)",
    shortLabel: "Feed 1:1",
    category: "instagram",
    ratioLabel: "1:1",
    widthPx: 1080,
    heightPx: 1080,
    safeTopPct: 5,
    safeBottomPct: 5,
    safeSidePct: 5,
    studioRatio: "1:1",
  },
  {
    id: "ig_story_9_16",
    label: "Instagram Stories (9:16)",
    shortLabel: "Stories 9:16",
    category: "instagram",
    ratioLabel: "9:16",
    widthPx: 1080,
    heightPx: 1920,
    safeTopPct: 14,
    safeBottomPct: 18,
    safeSidePct: 6,
    studioRatio: "9:16",
  },
  {
    id: "ig_reels_9_16",
    label: "Instagram Reels (9:16)",
    shortLabel: "Reels 9:16",
    category: "instagram",
    ratioLabel: "9:16",
    widthPx: 1080,
    heightPx: 1920,
    safeTopPct: 12,
    safeBottomPct: 24,
    safeSidePct: 14,
    studioRatio: "9:16",
  },
  {
    id: "wa_status_9_16",
    label: "WhatsApp Status (9:16)",
    shortLabel: "Status 9:16",
    category: "whatsapp",
    ratioLabel: "9:16",
    widthPx: 1080,
    heightPx: 1920,
    safeTopPct: 12,
    safeBottomPct: 18,
    safeSidePct: 6,
    studioRatio: "9:16",
  },
  {
    id: "wa_card_16_9",
    label: "WhatsApp Campanha (16:9)",
    shortLabel: "Card 16:9",
    category: "whatsapp",
    ratioLabel: "16:9",
    widthPx: 1280,
    heightPx: 720,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 5,
    studioRatio: "16:9",
  },
  {
    id: "app_card_16_9",
    label: "App Vitrine Banner (16:9)",
    shortLabel: "Banner 16:9",
    category: "app",
    ratioLabel: "16:9",
    widthPx: 1280,
    heightPx: 720,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 5,
    studioRatio: "16:9",
  },
  {
    id: "app_card_4_5",
    label: "App Vitrine Card (4:5)",
    shortLabel: "Card 4:5",
    category: "app",
    ratioLabel: "4:5",
    widthPx: 1080,
    heightPx: 1350,
    safeTopPct: 5,
    safeBottomPct: 5,
    safeSidePct: 5,
    studioRatio: "4:5",
  },
  {
    id: "google_post_4_3",
    label: "Google Perfil (4:3)",
    shortLabel: "Google 4:3",
    category: "google",
    ratioLabel: "4:3",
    widthPx: 1200,
    heightPx: 900,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 6,
    studioRatio: "16:9",
  },
  {
    id: "email_600",
    label: "E-mail Header (600px)",
    shortLabel: "E-mail 600px",
    category: "email",
    ratioLabel: "2:1",
    widthPx: 1200,
    heightPx: 600,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 5,
    studioRatio: "16:9",
  },
  {
    id: "print_a4",
    label: "Cartaz / Folheto A4",
    shortLabel: "A4",
    category: "print",
    ratioLabel: "A4",
    widthPx: 1240,
    heightPx: 1754,
    widthMm: 210,
    heightMm: 297,
    bleedPx: 24,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 6,
    defaultCutShape: "rect",
    studioRatio: "4:5",
  },
  {
    id: "print_a5",
    label: "Panfleto A5",
    shortLabel: "A5",
    category: "print",
    ratioLabel: "A5",
    widthPx: 874,
    heightPx: 1240,
    widthMm: 148,
    heightMm: 210,
    bleedPx: 20,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 6,
    defaultCutShape: "rect",
    studioRatio: "4:5",
  },
  {
    id: "print_flyer_10x15",
    label: "Flyer 10×15 cm",
    shortLabel: "10×15",
    category: "print",
    ratioLabel: "2:3",
    widthPx: 900,
    heightPx: 1350,
    widthMm: 100,
    heightMm: 150,
    bleedPx: 22,
    safeTopPct: 6,
    safeBottomPct: 6,
    safeSidePct: 6,
    defaultCutShape: "rect",
    studioRatio: "4:5",
  },
  {
    id: "sticker_round",
    label: "Adesivo Redondo 5×5 cm",
    shortLabel: "Adesivo ○",
    category: "print",
    ratioLabel: "1:1",
    widthPx: 1080,
    heightPx: 1080,
    widthMm: 50,
    heightMm: 50,
    bleedPx: 30,
    safeTopPct: 12,
    safeBottomPct: 12,
    safeSidePct: 12,
    defaultCutShape: "circle",
    studioRatio: "1:1",
  },
  {
    id: "sticker_square",
    label: "Adesivo Arredondado 7×7 cm",
    shortLabel: "Adesivo □",
    category: "print",
    ratioLabel: "1:1",
    widthPx: 1080,
    heightPx: 1080,
    widthMm: 70,
    heightMm: 70,
    bleedPx: 28,
    safeTopPct: 10,
    safeBottomPct: 10,
    safeSidePct: 10,
    defaultCutShape: "rounded",
    studioRatio: "1:1",
  },
];

export const EDITORIAL_FORMAT_MAP: Record<EditorialFormatId, EditorialFormatSpec> =
  Object.fromEntries(EDITORIAL_FORMAT_SPECS.map((f) => [f.id, f])) as Record<
    EditorialFormatId,
    EditorialFormatSpec
  >;

export interface PrintSubstrateMeta {
  id: PrintSubstrateId;
  label: string;
  finish: string;
  grammage: string;
  isAdhesive: boolean;
  isTransparent?: boolean;
  hasGlossSheen?: boolean;
}

export const PRINT_SUBSTRATES: PrintSubstrateMeta[] = [
  {
    id: "couche_matte",
    label: "Couchê Fosco",
    finish: "Acabamento aveludado sem reflexo",
    grammage: "250g/m²",
    isAdhesive: false,
  },
  {
    id: "couche_gloss",
    label: "Couchê Brilho",
    finish: "Reflexo acetinado de alto contraste",
    grammage: "170g/m²",
    isAdhesive: false,
    hasGlossSheen: true,
  },
  {
    id: "offset_natural",
    label: "Offset Natural",
    finish: "Fibra porosa macia para escrita",
    grammage: "120g/m²",
    isAdhesive: false,
  },
  {
    id: "kraft",
    label: "Papel Kraft",
    finish: "Fibra artesanal natural marrom",
    grammage: "200g/m²",
    isAdhesive: false,
  },
  {
    id: "vinyl_white",
    label: "Adesivo Vinil Branco",
    finish: "Impermeável com brilho suave e liner",
    grammage: "130µm",
    isAdhesive: true,
    hasGlossSheen: true,
  },
  {
    id: "vinyl_clear",
    label: "Adesivo Transparente",
    finish: "Película cristal sobre superfície",
    grammage: "100µm",
    isAdhesive: true,
    isTransparent: true,
    hasGlossSheen: true,
  },
];

export const PRINT_SUBSTRATE_MAP: Record<PrintSubstrateId, PrintSubstrateMeta> =
  Object.fromEntries(PRINT_SUBSTRATES.map((s) => [s.id, s])) as Record<
    PrintSubstrateId,
    PrintSubstrateMeta
  >;

export function getEditorialFormatSpec(formatId: EditorialFormatId): EditorialFormatSpec {
  return EDITORIAL_FORMAT_MAP[formatId] ?? EDITORIAL_FORMAT_SPECS[0];
}

export function getFormatsForCategory(category: EditorialFormatCategory): EditorialFormatSpec[] {
  return EDITORIAL_FORMAT_SPECS.filter((f) => f.category === category);
}

export function resolveDefaultFormatForChannels(
  channels: EditorialDestinationChannel[],
  postType?: EditorialPostType,
): EditorialFormatId {
  if (channels.includes("instagram_reels")) return "ig_reels_9_16";
  if (channels.includes("instagram_stories")) return "ig_story_9_16";
  if (channels.includes("instagram_feed")) {
    return postType === "story" ? "ig_story_9_16" : "ig_feed_4_5";
  }
  if (channels.includes("whatsapp_status") && !channels.includes("whatsapp_campaign")) {
    return "wa_status_9_16";
  }
  if (channels.includes("whatsapp_campaign")) return "wa_card_16_9";
  if (channels.includes("app_vitrine")) return "app_card_16_9";
  if (channels.includes("google_business")) return "google_post_4_3";
  if (channels.includes("email_marketing")) return "email_600";
  return postType === "story" ? "ig_story_9_16" : "ig_feed_4_5";
}

export function formatDimensionsLabel(spec: EditorialFormatSpec): string {
  if (spec.widthMm && spec.heightMm) {
    return `${spec.widthMm}×${spec.heightMm} mm · ${spec.widthPx}×${spec.heightPx} px`;
  }
  return `${spec.widthPx}×${spec.heightPx} px`;
}
