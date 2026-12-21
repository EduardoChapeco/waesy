/**
 * proposal-payment-calc.ts — Pure Commercial Payment, PIX Discount, Installment Table
 * & Real Deadline Countdown Calculations for Travel Proposals.
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import { splitAmountIntoInstallments } from "@/lib/payment/installment-calculator";
import type {
  ProposalCustomSealImage,
  ProposalPaymentMethodsLayout,
  ProposalPricingCardLayout,
  ProposalSummaryGridLayout,
  ProposalTrustBadgeLayout,
  ProposalWebAvailabilityConfig,
  ProposalWebCountdownConfig,
  ProposalWebCountdownDisplayFormat,
  ProposalWebPaymentDisplayConfig,
  ProposalWebTrustBadgesConfig,
} from "./proposal-normalization";

export interface CountdownStylePreset {
  id: string;
  label: string;
  group: "Urgência & Conversão" | "Luxo & Editorial" | "Minimalista & Vidro" | "Escuro & Placar";
  bgHex: string;
  textHex: string;
  borderHex: string;
  timerBgHex: string;
  timerTextHex: string;
  badgeText: string;
  containerClass?: string;
  timerClass?: string;
}

export const COUNTDOWN_DISPLAY_FORMATS: Array<{
  id: ProposalWebCountdownDisplayFormat;
  label: string;
  description: string;
}> = [
  { id: "standard", label: "Padrão (Linha Única)", description: "Título + cronômetro alinhados" },
  { id: "scoreboard_cards", label: "Placar em Blocos (DD / HH / MM / SS)", description: "Caixas separadas por unidade" },
  { id: "compact_pill", label: "Pílula Compacta", description: "Selo enxuto de alta densidade" },
  { id: "banner_split", label: "Faixa Completa com Destaque", description: "Banner horizontal espaçado" },
];

export const COUNTDOWN_STYLE_PRESETS: CountdownStylePreset[] = [
  {
    id: "amber_urgency",
    label: "Urgência Âmbar (Padrão)",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.amber50,
    textHex: TOKEN_HEX.amber700,
    borderHex: TOKEN_HEX.amber500,
    timerBgHex: TOKEN_HEX.amber100,
    timerTextHex: TOKEN_HEX.amber700,
    badgeText: "Tarifa Promocional",
  },
  {
    id: "crimson_flash",
    label: "Flash Rubro (Alta Conversão)",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.red600,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.red700,
    timerBgHex: TOKEN_HEX.red700,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Últimas Horas",
  },
  {
    id: "crimson_soft",
    label: "Alerta Rubro Suave",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.red50,
    textHex: TOKEN_HEX.red700,
    borderHex: TOKEN_HEX.red500,
    timerBgHex: TOKEN_HEX.red100,
    timerTextHex: TOKEN_HEX.red700,
    badgeText: "Prazo Crítico",
  },
  {
    id: "primary_brand",
    label: "Azul Marca (Sólido)",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.blue600,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.blue700,
    timerBgHex: TOKEN_HEX.blue700,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Condição Oficial",
  },
  {
    id: "emerald_offer",
    label: "Esmeralda Oferta (Verde)",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.green600,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.green700,
    timerBgHex: TOKEN_HEX.green700,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Vaga Garantida",
  },
  {
    id: "emerald_soft",
    label: "Menta Suave (Econômico)",
    group: "Urgência & Conversão",
    bgHex: TOKEN_HEX.green50,
    textHex: TOKEN_HEX.green700,
    borderHex: TOKEN_HEX.green500,
    timerBgHex: TOKEN_HEX.green100,
    timerTextHex: TOKEN_HEX.green700,
    badgeText: "Desconto Ativo",
  },
  {
    id: "gold_executive",
    label: "Ouro Executivo (VIP)",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.amber700,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.amber600,
    timerBgHex: TOKEN_HEX.neutral950,
    timerTextHex: TOKEN_HEX.amber100,
    badgeText: "Seleção VIP",
  },
  {
    id: "obsidian_gold",
    label: "Obsidiana & Ouro",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.neutral950,
    textHex: TOKEN_HEX.amber100,
    borderHex: TOKEN_HEX.amber600,
    timerBgHex: TOKEN_HEX.neutral800,
    timerTextHex: TOKEN_HEX.amber500,
    badgeText: "Edição Exclusiva",
  },
  {
    id: "soft_sand",
    label: "Areia Editorial (Boutique)",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.neutral100,
    textHex: TOKEN_HEX.neutral900,
    borderHex: TOKEN_HEX.neutral300,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.neutral900,
    badgeText: "Reserva Curada",
  },
  {
    id: "rose_boutique",
    label: "Terracota & Rosé Boutique",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.red50,
    textHex: TOKEN_HEX.neutral900,
    borderHex: TOKEN_HEX.red100,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.red700,
    badgeText: "Experiência",
  },
  {
    id: "ocean_deep",
    label: "Azul Oceano Profundo",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.blue700,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.blue600,
    timerBgHex: TOKEN_HEX.neutral950,
    timerTextHex: TOKEN_HEX.blue100,
    badgeText: "Roteiro Especial",
  },
  {
    id: "forest_eco",
    label: "Floresta & Ecoturismo",
    group: "Luxo & Editorial",
    bgHex: TOKEN_HEX.green700,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.green600,
    timerBgHex: TOKEN_HEX.neutral950,
    timerTextHex: TOKEN_HEX.green100,
    badgeText: "Saída Confirmada",
  },
  {
    id: "minimal_apple",
    label: "Minimalista Limpo (Apple)",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral900,
    borderHex: TOKEN_HEX.neutral200,
    timerBgHex: TOKEN_HEX.neutral100,
    timerTextHex: TOKEN_HEX.neutral950,
    badgeText: "Validade",
  },
  {
    id: "glass_frost",
    label: "Vidro Fosco (Glassmorphism)",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.neutral50,
    textHex: TOKEN_HEX.neutral900,
    borderHex: TOKEN_HEX.neutral300,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.blue700,
    badgeText: "Ao Vivo",
  },
  {
    id: "sky_air",
    label: "Céu Aéreo (Suave)",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.blue50,
    textHex: TOKEN_HEX.blue700,
    borderHex: TOKEN_HEX.blue100,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.blue700,
    badgeText: "Tarifa Aérea",
  },
  {
    id: "pill_clean",
    label: "Cinza Neutro Discreto",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.neutral100,
    textHex: TOKEN_HEX.neutral800,
    borderHex: TOKEN_HEX.neutral200,
    timerBgHex: TOKEN_HEX.neutral200,
    timerTextHex: TOKEN_HEX.neutral950,
    badgeText: "Prazo",
  },
  {
    id: "outline_hairline",
    label: "Fio Sutil Transparente",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.white,
    textHex: TOKEN_HEX.neutral800,
    borderHex: TOKEN_HEX.neutral300,
    timerBgHex: TOKEN_HEX.neutral50,
    timerTextHex: TOKEN_HEX.neutral900,
    badgeText: "Válido até",
  },
  {
    id: "slate_corporate",
    label: "Ardósia Corporativo",
    group: "Minimalista & Vidro",
    bgHex: TOKEN_HEX.neutral200,
    textHex: TOKEN_HEX.neutral950,
    borderHex: TOKEN_HEX.neutral400,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.neutral950,
    badgeText: "Cotação B2B",
  },
  {
    id: "midnight_solid",
    label: "Noturno Sólido (Escuro)",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral900,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.neutral700,
    timerBgHex: TOKEN_HEX.neutral800,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Oferta Ativa",
  },
  {
    id: "scoreboard_dark",
    label: "Placar Digital Escuro",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral950,
    textHex: TOKEN_HEX.neutral100,
    borderHex: TOKEN_HEX.neutral800,
    timerBgHex: TOKEN_HEX.neutral900,
    timerTextHex: TOKEN_HEX.green500,
    badgeText: "Cronômetro",
  },
  {
    id: "scoreboard_blue",
    label: "Placar Digital Azul",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral950,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.blue700,
    timerBgHex: TOKEN_HEX.blue600,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Tempo Real",
  },
  {
    id: "scoreboard_amber",
    label: "Placar Digital Âmbar",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral950,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.amber600,
    timerBgHex: TOKEN_HEX.amber600,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Expiração",
  },
  {
    id: "high_contrast_alert",
    label: "Alto Contraste (WCAG AAA)",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral950,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.white,
    timerBgHex: TOKEN_HEX.white,
    timerTextHex: TOKEN_HEX.neutral950,
    badgeText: "Atenção",
  },
  {
    id: "charcoal_crimson",
    label: "Grafite & Rubro",
    group: "Escuro & Placar",
    bgHex: TOKEN_HEX.neutral900,
    textHex: TOKEN_HEX.white,
    borderHex: TOKEN_HEX.red600,
    timerBgHex: TOKEN_HEX.red600,
    timerTextHex: TOKEN_HEX.white,
    badgeText: "Última Chamada",
  },
];

const COUNTDOWN_STYLE_CLASS_MAP: Record<string, { containerClass: string; timerClass: string }> = {
  amber_urgency: {
    containerClass: "bg-warning/15 text-warning-strong border-warning/40",
    timerClass: "bg-warning/25 text-warning-strong",
  },
  crimson_flash: {
    containerClass: "bg-destructive text-destructive-foreground border-destructive",
    timerClass: "bg-background/20 text-destructive-foreground",
  },
  crimson_soft: {
    containerClass: "bg-destructive/10 text-destructive border-destructive/40",
    timerClass: "bg-destructive/15 text-destructive",
  },
  primary_brand: {
    containerClass: "bg-primary text-primary-foreground border-primary",
    timerClass: "bg-background/20 text-primary-foreground",
  },
  emerald_offer: {
    containerClass: "bg-success text-success-foreground border-success",
    timerClass: "bg-background/20 text-success-foreground",
  },
  emerald_soft: {
    containerClass: "bg-success/10 text-success border-success/40",
    timerClass: "bg-success/15 text-success",
  },
  gold_executive: {
    containerClass: "bg-warning text-warning-foreground border-warning",
    timerClass: "bg-foreground text-warning",
  },
  obsidian_gold: {
    containerClass: "bg-foreground text-warning border-warning",
    timerClass: "bg-muted/20 text-warning",
  },
  soft_sand: {
    containerClass: "bg-muted text-foreground border-border",
    timerClass: "bg-background text-foreground",
  },
  rose_boutique: {
    containerClass: "bg-destructive/10 text-foreground border-destructive/30",
    timerClass: "bg-background text-destructive",
  },
  ocean_deep: {
    containerClass: "bg-info text-info-foreground border-info",
    timerClass: "bg-foreground/30 text-info-foreground",
  },
  forest_eco: {
    containerClass: "bg-success text-success-foreground border-success",
    timerClass: "bg-foreground/30 text-success-foreground",
  },
  minimal_apple: {
    containerClass: "bg-background text-foreground border-border",
    timerClass: "bg-muted text-foreground",
  },
  glass_frost: {
    containerClass: "bg-card/80 backdrop-blur-md text-foreground border-border",
    timerClass: "bg-background text-primary",
  },
  sky_air: {
    containerClass: "bg-info/10 text-info border-info/30",
    timerClass: "bg-background text-info",
  },
  pill_clean: {
    containerClass: "bg-muted/70 text-foreground border-border",
    timerClass: "bg-background text-foreground",
  },
  outline_hairline: {
    containerClass: "bg-transparent text-foreground border-border",
    timerClass: "bg-muted text-foreground",
  },
  slate_corporate: {
    containerClass: "bg-secondary text-secondary-foreground border-border",
    timerClass: "bg-background text-foreground",
  },
  midnight_solid: {
    containerClass: "bg-foreground text-background border-foreground",
    timerClass: "bg-background/15 text-background",
  },
  scoreboard_dark: {
    containerClass: "bg-foreground text-background border-border",
    timerClass: "bg-background/15 text-success",
  },
  scoreboard_blue: {
    containerClass: "bg-foreground text-background border-primary",
    timerClass: "bg-primary text-primary-foreground",
  },
  scoreboard_amber: {
    containerClass: "bg-foreground text-background border-warning",
    timerClass: "bg-warning text-warning-foreground",
  },
  high_contrast_alert: {
    containerClass: "bg-foreground text-background border-background",
    timerClass: "bg-background text-foreground",
  },
  charcoal_crimson: {
    containerClass: "bg-foreground text-background border-destructive",
    timerClass: "bg-destructive text-destructive-foreground",
  },
};

export function resolveCountdownStylePreset(
  presetId?: string | null,
  customBg?: string | null,
  customText?: string | null,
): CountdownStylePreset & { containerClass: string; timerClass: string } {
  const found =
    COUNTDOWN_STYLE_PRESETS.find((p) => p.id === presetId) ?? COUNTDOWN_STYLE_PRESETS[0];
  const cls = COUNTDOWN_STYLE_CLASS_MAP[found.id] ?? COUNTDOWN_STYLE_CLASS_MAP.amber_urgency;
  return {
    ...found,
    containerClass: cls.containerClass,
    timerClass: cls.timerClass,
    bgHex: customBg && customBg.trim() ? customBg.trim() : found.bgHex,
    textHex: customText && customText.trim() ? customText.trim() : found.textHex,
  };
}

export interface InstallmentOptionSummary {
  count: number;
  installmentCents: number;
  totalCents: number;
  hasInterest: boolean;
  /** Primeira parcela ajustada com resíduo de centavos (R21 — soma exata === totalCents). */
  firstInstallmentCents?: number;
  remainderCents?: number;
}

export interface ComputedCountdownState {
  isActive: boolean;
  isExpired: boolean;
  targetIso: string | null;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
}

export interface ResolvedCommercialOffer {
  totalCents: number;
  pixEnabled: boolean;
  pixDiscountPercent: number;
  pixFinalCents: number;
  cardEnabled: boolean;
  maxInstallments: number;
  interestFree: boolean;
  boletoEnabled: boolean;
  boletoDueDays: number | null;
  boletoMaxInstallments: number | null;
  boletoInstallmentCents: number | null;
  financingEnabled: boolean;
  financingNotes: string | null;
  showSimulator: boolean;
  installmentTable: InstallmentOptionSummary[];
  countdown: ComputedCountdownState;
  spotsRemaining: number | null;
  spotsLabel: string;
  trustBadges: Array<{ id: string; label: string; description?: string; iconKey?: string }>;
  customSealImages: ProposalCustomSealImage[];
  badgeLayout: ProposalTrustBadgeLayout;
  pricingCardLayout: ProposalPricingCardLayout;
  paymentMethodsLayout: ProposalPaymentMethodsLayout;
  summaryGridLayout: ProposalSummaryGridLayout;
  showAgencyReputationCard: boolean;
  agencyReputationHighlights: string[];
}

/** Resolves effective future deadline ISO ONLY when explicitly enabled in countdown config. */
export function computeRealCountdownState(
  countdownConfig: ProposalWebCountdownConfig | null | undefined,
  proposalValidUntil?: string | null,
  nowMs: number = Date.now(),
): ComputedCountdownState {
  if (!countdownConfig?.enabled) {
    return {
      isActive: false,
      isExpired: false,
      targetIso: null,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label: "",
    };
  }

  const rawTarget =
    countdownConfig.mode === "custom" && countdownConfig.custom_ends_at
      ? countdownConfig.custom_ends_at
      : proposalValidUntil || countdownConfig.custom_ends_at || null;

  const label = (countdownConfig.label || "").trim() || "Condição válida por";
  if (!rawTarget) {
    return {
      isActive: false,
      isExpired: false,
      targetIso: null,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label,
    };
  }

  const parsed = Date.parse(rawTarget);
  if (!Number.isFinite(parsed)) {
    return {
      isActive: false,
      isExpired: false,
      targetIso: null,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label,
    };
  }

  const diffMs = parsed - nowMs;
  if (diffMs <= 0) {
    return {
      isActive: false,
      isExpired: true,
      targetIso: new Date(parsed).toISOString(),
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label,
    };
  }

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  return {
    isActive: true,
    isExpired: false,
    targetIso: new Date(parsed).toISOString(),
    days,
    hours,
    minutes,
    seconds,
    label,
  };
}

export function buildInstallmentTable(
  totalCents: number,
  maxInstallments: number,
  interestFree: boolean,
  explicitOptions: Array<{
    installments_count: number;
    installment_value_cents: number;
    method?: string;
    has_interest?: boolean;
  }> = [],
): InstallmentOptionSummary[] {
  const safeTotal = Math.max(0, Math.round(totalCents));
  const safeMax = Math.max(1, Math.min(36, Math.round(maxInstallments || 1)));
  if (safeTotal <= 0) return [];

  const cardExplicitByCount = new Map<number, { valueCents: number; hasInterest: boolean }>();
  for (const opt of explicitOptions) {
    if (opt.method && opt.method !== "credit_card" && opt.method !== "card" && opt.method !== "other") {
      continue;
    }
    if (opt.installments_count >= 1 && opt.installments_count <= 36 && opt.installment_value_cents > 0) {
      cardExplicitByCount.set(opt.installments_count, {
        valueCents: Math.round(opt.installment_value_cents),
        hasInterest: opt.has_interest === true,
      });
    }
  }

  const table: InstallmentOptionSummary[] = [];
  for (let count = 1; count <= safeMax; count++) {
    const matched = cardExplicitByCount.get(count);
    if (matched) {
      table.push({
        count,
        installmentCents: matched.valueCents,
        totalCents: matched.valueCents * count,
        hasInterest: matched.hasInterest,
      });
      continue;
    }

    const schedule = splitAmountIntoInstallments(safeTotal, count);
    const installmentCents = schedule.length > 0 ? Math.floor(safeTotal / count) : safeTotal;
    const remainderCents = safeTotal - installmentCents * count;
    const firstInstallmentCents = schedule[0] ?? safeTotal;
    table.push({
      count,
      installmentCents,
      totalCents: safeTotal,
      hasInterest: !interestFree && count > 1,
      firstInstallmentCents,
      remainderCents,
    });
  }
  return table;
}

export function resolveProposalCommercialOffer(params: {
  totalCents: number;
  discountCents?: number;
  pricingInstallments?: Array<{
    installments_count: number;
    installment_value_cents: number;
    method?: string;
    has_interest?: boolean;
  }>;
  validUntil?: string | null;
  countdownConfig?: ProposalWebCountdownConfig | null;
  availabilityConfig?: ProposalWebAvailabilityConfig | null;
  paymentDisplayConfig?: ProposalWebPaymentDisplayConfig | null;
  trustBadgesConfig?: ProposalWebTrustBadgesConfig | null;
  nowMs?: number;
}): ResolvedCommercialOffer {
  const safeTotal = Math.max(0, Math.round(params.totalCents || 0));
  const payCfg = params.paymentDisplayConfig || {};
  const pricingOpts = Array.isArray(params.pricingInstallments) ? params.pricingInstallments : [];

  const pixOpt = pricingOpts.find((o) => o.method === "pix");
  const cardOpts = pricingOpts.filter((o) => {
    const m = String(o.method || "").toLowerCase();
    return m === "credit_card" || m === "card" || m.includes("cart");
  });
  const boletoOpt = pricingOpts.find((o) => String(o.method || "").toLowerCase().includes("boleto"));

  const inferredMaxCard =
    cardOpts.length > 0
      ? cardOpts.reduce((acc, o) => Math.max(acc, Number(o.installments_count || 1)), 1)
      : 1;
  const configuredMaxCard =
    typeof payCfg.max_installments === "number" && payCfg.max_installments > 0
      ? Math.round(payCfg.max_installments)
      : null;
  // Proteção contra legado onde publicNumber(null) gravou max_installments=1 quando o pricing tem parcelas reais > 1
  const effectiveCardMax =
    configuredMaxCard !== null
      ? configuredMaxCard === 1 && inferredMaxCard > 1
        ? inferredMaxCard
        : configuredMaxCard
      : inferredMaxCard;
  const maxInstallments = Math.max(1, Math.min(36, effectiveCardMax || 1));

  const inferredBoletoMax =
    typeof payCfg.boleto_max_installments === "number" && payCfg.boleto_max_installments > 0
      ? Math.min(36, Math.round(payCfg.boleto_max_installments))
      : boletoOpt && Number(boletoOpt.installments_count || 0) > 0
        ? Math.min(36, Math.round(Number(boletoOpt.installments_count)))
        : null;
  const boletoInstallmentCents =
    inferredBoletoMax && inferredBoletoMax > 0 && safeTotal > 0
      ? boletoOpt?.installment_value_cents && boletoOpt.installment_value_cents > 0
        ? Math.round(boletoOpt.installment_value_cents)
        : Math.round(safeTotal / inferredBoletoMax)
      : null;
  const interestFree =
    typeof payCfg.interest_free === "boolean"
      ? payCfg.interest_free
      : cardOpts.length > 0
        ? cardOpts.every((o) => o.has_interest !== true)
        : true;

  let pixDiscountPercent = Number(payCfg.pix_discount_percent ?? 0);
  if (!Number.isFinite(pixDiscountPercent) || pixDiscountPercent < 0) pixDiscountPercent = 0;
  if (pixDiscountPercent > 50) pixDiscountPercent = 50;
  if (pixDiscountPercent === 0 && pixOpt?.installment_value_cents && safeTotal > 0 && pixOpt.installment_value_cents < safeTotal) {
    pixDiscountPercent = Math.round(((safeTotal - pixOpt.installment_value_cents) / safeTotal) * 100);
  }

  const pixEnabled = payCfg.show_pix !== false;
  const pixFinalCents =
    pixEnabled && pixDiscountPercent > 0 && safeTotal > 0
      ? Math.round(safeTotal * (1 - pixDiscountPercent / 100))
      : safeTotal;

  const cardEnabled = payCfg.show_card !== false;
  const boletoEnabled = typeof payCfg.show_boleto === "boolean" ? payCfg.show_boleto : Boolean(boletoOpt);
  const financingEnabled = Boolean(payCfg.show_financing);
  const showSimulator =
    payCfg.show_installment_simulator !== false &&
    (cardEnabled || (boletoEnabled && (inferredBoletoMax || 0) > 1)) &&
    safeTotal > 0;

  const spotsEnabled = Boolean(params.availabilityConfig?.enabled);
  const rawSpots = Number(params.availabilityConfig?.spots_remaining);
  const spotsRemaining =
    spotsEnabled && Number.isFinite(rawSpots) && rawSpots > 0 ? Math.round(rawSpots) : null;

  const trustCfg = params.trustBadgesConfig || {};
  const trustBadges: Array<{ id: string; label: string; description?: string; iconKey?: string }> = [];
  if (trustCfg.agency_verified) {
    trustBadges.push({
      id: "agency_verified",
      label: "Agência Verificada",
      description: "Operação oficial com emissão validada e atendimento dedicado.",
      iconKey: "shield_check",
    });
  }
  if (trustCfg.cadastur_badge) {
    trustBadges.push({
      id: "cadastur_badge",
      label: "Registro Cadastur Ativo",
      description: "Cadastro regularizado junto ao Ministério do Turismo.",
      iconKey: "award",
    });
  }
  if (trustCfg.guaranteed_booking) {
    trustBadges.push({
      id: "guaranteed_booking",
      label: "Compra e Reserva Garantida",
      description: "Receba seus vouchers oficiais ou reembolso conforme regras.",
      iconKey: "check_circle",
    });
  }
  if (trustCfg.digital_contract) {
    trustBadges.push({
      id: "digital_contract",
      label: "Contrato Digital Oficial",
      description: "Termos transparentes com assinatura eletrônica e recibo.",
      iconKey: "file_check",
    });
  }
  if (trustCfg.free_rebooking) {
    trustBadges.push({
      id: "free_rebooking",
      label: "Assistência em Remarcações",
      description: "Suporte ativo para alterações e contingências operacionais.",
      iconKey: "refresh_cw",
    });
  }
  if (trustCfg.support_24h) {
    trustBadges.push({
      id: "support_24h",
      label: "Suporte 24h Durante a Viagem",
      description: "Canal direto com consultor antes, durante e após o embarque.",
      iconKey: "headphones",
    });
  }
  if (trustCfg.secure_payment) {
    trustBadges.push({
      id: "secure_payment",
      label: "Pagamento Auditado pela Agência",
      description: "Transação protegida com validação direta no financeiro.",
      iconKey: "lock",
    });
  }
  if (trustCfg.baggage_protection) {
    trustBadges.push({
      id: "baggage_protection",
      label: "Orientação Completa de Bagagem",
      description: "Conferência prévia de franquias, conexões e despacho.",
      iconKey: "luggage",
    });
  }
  if (trustCfg.price_lock) {
    trustBadges.push({
      id: "price_lock",
      label: "Tarifa Travada na Emissão",
      description: "Sem surpresas cambiais após confirmação do pagamento.",
      iconKey: "sparkles",
    });
  }
  if (trustCfg.verified_suppliers) {
    trustBadges.push({
      id: "verified_suppliers",
      label: "Fornecedores Homologados",
      description: "Companhias aéreas, hotéis e receptivos oficiais.",
      iconKey: "building",
    });
  }
  if (Array.isArray(trustCfg.custom_items)) {
    trustCfg.custom_items.forEach((txt, idx) => {
      const clean = String(txt || "").trim();
      if (clean) {
        trustBadges.push({
          id: `custom-${idx}`,
          label: clean,
          iconKey: "badge_check",
        });
      }
    });
  }

  const customSealImages: ProposalCustomSealImage[] = Array.isArray(trustCfg.custom_seal_images)
    ? trustCfg.custom_seal_images.filter((s) => s && typeof s.image_url === "string" && s.image_url.trim())
    : [];

  return {
    totalCents: safeTotal,
    pixEnabled,
    pixDiscountPercent,
    pixFinalCents,
    cardEnabled,
    maxInstallments,
    interestFree,
    boletoEnabled,
    boletoDueDays:
      typeof payCfg.boleto_due_days === "number" && payCfg.boleto_due_days > 1
        ? Math.round(payCfg.boleto_due_days)
        : null,
    boletoMaxInstallments: inferredBoletoMax,
    boletoInstallmentCents,
    financingEnabled,
    financingNotes: payCfg.financing_notes?.trim() || null,
    showSimulator,
    installmentTable: buildInstallmentTable(safeTotal, maxInstallments, interestFree, pricingOpts),
    countdown: computeRealCountdownState(params.countdownConfig, params.validUntil, params.nowMs),
    spotsRemaining,
    spotsLabel:
      (params.availabilityConfig?.label || "").trim() ||
      (spotsRemaining === 1 ? "Última 1 vaga nesta tarifa" : `Restam ${spotsRemaining} vagas nesta tarifa`),
    trustBadges,
    customSealImages,
    badgeLayout: trustCfg.badge_layout || "detailed_list",
    pricingCardLayout: payCfg.pricing_card_layout || "standard",
    paymentMethodsLayout: payCfg.payment_methods_layout || "auto_tetris",
    summaryGridLayout: payCfg.summary_grid_layout || "auto_tetris",
    showAgencyReputationCard: Boolean(trustCfg.show_agency_reputation_card),
    agencyReputationHighlights: Array.isArray(trustCfg.agency_reputation_highlights)
      ? trustCfg.agency_reputation_highlights.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 3)
      : ["Atendimento Humano", "Emissão Auditada", "Suporte na Viagem"],
  };
}
