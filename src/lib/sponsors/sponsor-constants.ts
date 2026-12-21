export const SPONSOR_TIERS = [
  { value: "diamond", label: "Diamond Master", weight: 50 },
  { value: "gold", label: "Master Gold", weight: 30 },
  { value: "silver", label: "Silver", weight: 20 },
  { value: "standard", label: "Standard", weight: 10 },
  { value: "supporter", label: "Apoiador", weight: 5 },
] as const;

export type SponsorTier = (typeof SPONSOR_TIERS)[number]["value"];

export const SPONSOR_BILLING_MODELS = [
  { value: "fixed_monthly", label: "Fixo Mensal" },
  { value: "fixed_campaign", label: "Pacote Fechado" },
  { value: "cpm", label: "Por Mil Impressões (CPM)" },
  { value: "cpc", label: "Por Clique (CPC)" },
  { value: "barter", label: "Permuta / Parceria" },
  { value: "courtesy", label: "Cortesia / Institucional" },
] as const;

export type SponsorBillingModel = (typeof SPONSOR_BILLING_MODELS)[number]["value"];

export const SPONSOR_BILLING_CYCLES = [
  { value: "monthly", label: "Mensal" },
  { value: "quarterly", label: "Trimestral" },
  { value: "semiannual", label: "Semestral" },
  { value: "annual", label: "Anual" },
  { value: "one_time", label: "Único" },
] as const;

export type SponsorBillingCycle = (typeof SPONSOR_BILLING_CYCLES)[number]["value"];

export const SPONSOR_CONTRACT_STATUSES = [
  { value: "prospect", label: "Prospecção" },
  { value: "negotiating", label: "Negociação" },
  { value: "active", label: "Ativo" },
  { value: "paused", label: "Pausado" },
  { value: "completed", label: "Encerrado" },
  { value: "cancelled", label: "Cancelado" },
] as const;

export type SponsorContractStatus = (typeof SPONSOR_CONTRACT_STATUSES)[number]["value"];

export const SPONSOR_PLACEMENT_ZONES = [
  {
    id: "portal_top_billboard",
    label: "Superbanner Topo",
    description: "Topo principal do portal de notícias e páginas de destaque.",
    recommendedAspect: "16:9",
  },
  {
    id: "breaking_rail_card",
    label: "Destaque Giro Rápido",
    description: "Trilho de últimas notícias e chamadas rápidas.",
    recommendedAspect: "16:9",
  },
  {
    id: "feed_in_stream",
    label: "Patrocinado no Feed",
    description: "Inserção nativa entre cards no feed principal.",
    recommendedAspect: "16:9",
  },
  {
    id: "sidebar_sticky",
    label: "Mídia Lateral",
    description: "Coluna lateral fixa no desktop em portais e matérias.",
    recommendedAspect: "1:1",
  },
  {
    id: "article_hero_sponsor",
    label: "Apresentador da Matéria",
    description: "Selo e banner de abertura logo abaixo do título da notícia.",
    recommendedAspect: "16:9",
  },
  {
    id: "article_inline_mid",
    label: "Publicidade no Texto",
    description: "Bloco nativo posicionado no meio da leitura do artigo.",
    recommendedAspect: "16:9",
  },
  {
    id: "article_footer_cta",
    label: "Rodapé Comercial",
    description: "Cartão de chamada para ação ao final de cada matéria.",
    recommendedAspect: "16:9",
  },
  {
    id: "builder_custom_slot",
    label: "Espaço Promocional",
    description: "Slots customizados montados no construtor de páginas.",
    recommendedAspect: "16:9",
  },
  {
    id: "story_moment",
    label: "Stories Patrocinados",
    description: "Exibição vertical em tela cheia no trilho de stories.",
    recommendedAspect: "9:16",
  },
  {
    id: "global_feed",
    label: "Rede Display Global",
    description: "Distribuição geral na vitrine e comunidade.",
    recommendedAspect: "16:9",
  },
] as const;

export const SPONSOR_CREATIVE_ASPECTS = [
  { value: "16:9", label: "16:9 Panorâmico", preset: "widescreen" as const },
  { value: "1:1", label: "1:1 Quadrado", preset: "square" as const },
  { value: "9:16", label: "9:16 Stories / Reels", preset: "story" as const },
  { value: "4:3", label: "4:3 Editorial", preset: "landscape" as const },
  { value: "banner", label: "Faixa / Billboard", preset: "widescreen" as const },
] as const;

export function getPlacementZoneLabel(zoneId: string): string {
  return SPONSOR_PLACEMENT_ZONES.find((z) => z.id === zoneId)?.label || zoneId;
}

export function getTierLabel(tier: string): string {
  return SPONSOR_TIERS.find((t) => t.value === tier)?.label || "Standard";
}

export function getBillingModelLabel(model?: string | null): string {
  return SPONSOR_BILLING_MODELS.find((m) => m.value === model)?.label || "Fixo Mensal";
}

export function getContractStatusLabel(status?: string | null): string {
  return SPONSOR_CONTRACT_STATUSES.find((s) => s.value === status)?.label || "Ativo";
}

export function getBillingCycleLabel(cycle?: string | null): string {
  return SPONSOR_BILLING_CYCLES.find((c) => c.value === cycle)?.label || "Mensal";
}

export function formatCurrencyBRL(cents?: number | null): string {
  const value = (cents || 0) / 100;
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}

export function calculateSponsorRoiMetrics(params: {
  investmentCents?: number | null;
  impressions: number;
  clicks: number;
  maxImpressionsQuota?: number | null;
  maxClicksQuota?: number | null;
}) {
  const investmentBRL = (params.investmentCents || 0) / 100;
  const impressions = Math.max(0, params.impressions || 0);
  const clicks = Math.max(0, params.clicks || 0);
  const ctrPercent = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
  const cpmBRL =
    investmentBRL > 0 && impressions > 0
      ? Number(((investmentBRL / impressions) * 1000).toFixed(2))
      : null;
  const cpcBRL =
    investmentBRL > 0 && clicks > 0 ? Number((investmentBRL / clicks).toFixed(2)) : null;
  const impressionsQuotaPercent =
    params.maxImpressionsQuota && params.maxImpressionsQuota > 0
      ? Math.min(100, Number(((impressions / params.maxImpressionsQuota) * 100).toFixed(1)))
      : null;
  const clicksQuotaPercent =
    params.maxClicksQuota && params.maxClicksQuota > 0
      ? Math.min(100, Number(((clicks / params.maxClicksQuota) * 100).toFixed(1)))
      : null;

  return {
    investmentBRL,
    ctrPercent,
    cpmBRL,
    cpcBRL,
    impressionsQuotaPercent,
    clicksQuotaPercent,
  };
}

export function formatDurationCompact(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return `${mins}m${secs > 0 ? ` ${secs}s` : ""}`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h${remMins > 0 ? ` ${remMins}m` : ""}`;
}
