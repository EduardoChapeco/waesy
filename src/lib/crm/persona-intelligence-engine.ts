/**
 * persona-intelligence-engine.ts — Motor Determinístico de Personas & Estágio de Compra (CRM)
 *
 * Unifica sinais reais de telemetria comportamental (telemetry_logs, user_behavior_events,
 * search_history, user_category_affinity) com sinais transacionais e de funil
 * (orders, customers_crm, leads_crm, RFV lifecycle) para classificar com precisão:
 * - Estágio de Compra (6 estágios canônicos)
 * - Intenção de Compra (5 classes)
 * - Score de Propensão (0–100)
 * - Sensibilidade a Preço (budget / balanced / premium)
 * - Tom Recomendado para IA/SDR e Próxima Melhor Ação (Next Best Action)
 * - Sinais Auditáveis (`signalsUsed`) garantindo transparência total (zero caixa-preta)
 */

import {
  evaluateCustomerRfvLifecycle,
  getChurnThresholdDaysForNiche,
  type RfvLifecycleStage,
  type RevenueLever,
} from "./rfv-lifecycle-engine";

export type BuyingStage =
  | "discovery"
  | "consideration"
  | "decision"
  | "post_purchase"
  | "retention_vip"
  | "churn_risk";

export type PersonaIntent =
  | "curious"
  | "warm"
  | "ready_to_buy"
  | "bargain_hunter"
  | "vip";

export type PriceBracket = "budget" | "balanced" | "premium";

export type RecommendedTone =
  | "agile"
  | "consultative"
  | "promotional"
  | "exclusive";

export interface PersonaSignalEvent {
  eventType: string;
  entityType?: string | null;
  entityId?: string | null;
  dwellTimeMs?: number | null;
  priceCents?: number | null;
  title?: string | null;
  createdAt?: string | null;
}

export interface PersonaSearchSignal {
  query: string;
  normalizedQuery?: string | null;
  resultsCount: number;
  niche?: string | null;
  createdAt?: string | null;
}

export interface PersonaOrderSignal {
  status: string;
  totalCents: number;
  createdAt?: string | null;
}

export interface PersonaLeadSignal {
  status: string;
  estimatedValueCents?: number | null;
  niche?: string | null;
  createdAt?: string | null;
}

export interface PersonaComputationInput {
  nicheId?: string | null;
  affinities?: Array<{ niche: string; score: number }>;
  searches?: PersonaSearchSignal[];
  events?: PersonaSignalEvent[];
  orders?: PersonaOrderSignal[];
  leads?: PersonaLeadSignal[];
  customer?: {
    totalOrders?: number | null;
    totalSpentCents?: number | null;
    lastOrderAt?: string | null;
    lastNpsScore?: number | null;
    referralsConvertedCount?: number | null;
    channel?: string | null;
  } | null;
  nowMs?: number;
}

export interface PersonaComputedProfile {
  buyingStage: BuyingStage;
  buyingStageLabel: string;
  intent: PersonaIntent;
  propensityScore: number;
  priceBracket: PriceBracket;
  avgTicketCents: number;
  recommendedTone: RecommendedTone;
  rfvStage: RfvLifecycleStage;
  rfvScore: number;
  revenueLever: RevenueLever;
  totalInteractions: number;
  totalPurchases: number;
  totalSpentCents: number;
  daysSinceLastPurchase: number | null;
  daysSinceLastActivity: number | null;
  affinities: string[];
  recentSearches: string[];
  unmetSearches: string[];
  recentEntitiesViewed: Array<{ type: string; id: string; title?: string }>;
  signalsUsed: string[];
  nextBestAction: string;
  personaCode: string;
}

export const BUYING_STAGE_META: Record<
  BuyingStage,
  { label: string; description: string }
> = {
  discovery: {
    label: "Descoberta",
    description: "Navegação inicial ou busca exploratória sem engajamento profundo",
  },
  consideration: {
    label: "Consideração",
    description: "Avaliando opções, tempo de leitura elevado ou lead em triagem",
  },
  decision: {
    label: "Decisão de Compra",
    description: "Carrinho, cotação, WhatsApp, proposta ativa ou pedido pendente",
  },
  post_purchase: {
    label: "Pós-Compra",
    description: "Primeira compra concluída dentro da janela de ativação do nicho",
  },
  retention_vip: {
    label: "Retenção / VIP",
    description: "Cliente recorrente, alto ticket ou promotor ativo da marca",
  },
  churn_risk: {
    label: "Risco de Churn",
    description: "Ex-cliente inativo ou oportunidade perdida elegível a recuperação",
  },
};

const PAID_ORDER_STATUSES = new Set([
  "paid",
  "processing",
  "ready_for_pickup",
  "shipped",
  "delivered",
  "completed",
]);

const PENDING_ORDER_STATUSES = new Set([
  "pending",
  "awaiting_payment",
  "checkout_started",
  "draft",
]);

const OPEN_LEAD_STATUSES = new Set([
  "new",
  "contacted",
  "qualified",
  "proposal",
  "negotiation",
  "in_progress",
]);

const DECISION_LEAD_STATUSES = new Set([
  "qualified",
  "proposal",
  "negotiation",
]);

const LOST_LEAD_STATUSES = new Set(["lost", "archived"]);

const HIGH_INTENT_EVENTS = new Set([
  "add_to_cart",
  "click_whatsapp",
  "click_cta",
  "quote_request",
  "checkout_start",
  "form_start",
]);

const CONVERSION_EVENTS = new Set(["order_complete", "booking_complete", "conversion"]);

const BARGAIN_REGEX =
  /barato|promo|desapego|desconto|cupom|oferta|liquida|outlet|usado/i;

function safeDaysSince(isoDate: string | null | undefined, nowMs: number): number | null {
  if (!isoDate) return null;
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(0, Math.floor((nowMs - parsed) / 86_400_000));
}

/**
 * Calcula deterministicamente o perfil comportamental, estágio de compra e score de propensão.
 */
export function computeDeterministicPersona(
  input: PersonaComputationInput,
): PersonaComputedProfile {
  const nowMs = input.nowMs ?? Date.now();
  const events = input.events || [];
  const searches = input.searches || [];
  const orders = input.orders || [];
  const leads = input.leads || [];
  const signalsUsed: string[] = [];

  // 1. Afinidades de nicho
  const affinities = (input.affinities || [])
    .slice()
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((a) => `${a.niche}:${Number(a.score || 0).toFixed(2)}`);

  // 2. Buscas recentes & demandas não atendidas (zero results)
  const seenQueries = new Set<string>();
  const recentSearches: string[] = [];
  const unmetSearches: string[] = [];
  for (const s of searches) {
    const rawQ = String(s.query || "").trim();
    if (!rawQ) continue;
    const norm = String(s.normalizedQuery || rawQ).trim().toLowerCase();
    if (seenQueries.has(norm)) continue;
    seenQueries.add(norm);
    if (recentSearches.length < 5) recentSearches.push(rawQ);
    if (s.resultsCount === 0 && unmetSearches.length < 3) {
      unmetSearches.push(rawQ);
    }
  }

  // 3. Análise de pedidos reais + dados consolidados de customers_crm
  let paidOrdersCount = 0;
  let paidOrdersTotalCents = 0;
  let pendingOrdersCount = 0;
  let latestPaidOrderMs = 0;
  const orderTickets: number[] = [];

  for (const o of orders) {
    const status = String(o.status || "").toLowerCase();
    const cents = Math.max(0, Number(o.totalCents || 0));
    if (PAID_ORDER_STATUSES.has(status)) {
      paidOrdersCount += 1;
      paidOrdersTotalCents += cents;
      if (cents > 0) orderTickets.push(cents);
      const t = o.createdAt ? Date.parse(o.createdAt) : 0;
      if (Number.isFinite(t) && t > latestPaidOrderMs) latestPaidOrderMs = t;
    } else if (PENDING_ORDER_STATUSES.has(status)) {
      pendingOrdersCount += 1;
    }
  }

  const custOrders = Math.max(0, Number(input.customer?.totalOrders || 0));
  const custSpent = Math.max(0, Number(input.customer?.totalSpentCents || 0));
  const totalPurchases = Math.max(paidOrdersCount, custOrders);
  const totalSpentCents = Math.max(paidOrdersTotalCents, custSpent);

  const custLastOrderMs = input.customer?.lastOrderAt
    ? Date.parse(input.customer.lastOrderAt)
    : 0;
  const effectiveLastPurchaseMs = Math.max(
    latestPaidOrderMs,
    Number.isFinite(custLastOrderMs) ? custLastOrderMs : 0,
  );
  const daysSinceLastPurchase =
    effectiveLastPurchaseMs > 0
      ? Math.max(0, Math.floor((nowMs - effectiveLastPurchaseMs) / 86_400_000))
      : null;

  // 4. Análise de leads / funil comercial
  let openLeadsCount = 0;
  let decisionLeadsCount = 0;
  let lostLeadsCount = 0;
  const leadValues: number[] = [];

  for (const l of leads) {
    const st = String(l.status || "new").toLowerCase();
    if (DECISION_LEAD_STATUSES.has(st)) {
      decisionLeadsCount += 1;
      openLeadsCount += 1;
    } else if (OPEN_LEAD_STATUSES.has(st)) {
      openLeadsCount += 1;
    } else if (LOST_LEAD_STATUSES.has(st)) {
      lostLeadsCount += 1;
    }
    if (l.estimatedValueCents && l.estimatedValueCents > 0) {
      leadValues.push(l.estimatedValueCents);
    }
  }

  // 5. Análise de eventos comportamentais (user_behavior_events + telemetry_logs)
  let highIntentEventsCount = 0;
  let warmDwellEventsCount = 0;
  let conversionEventsCount = 0;
  let latestEventMs = 0;
  const recentEntitiesViewed: Array<{ type: string; id: string; title?: string }> = [];
  const seenEntities = new Set<string>();
  const pricesViewed: number[] = [];

  for (const ev of events) {
    const evType = String(ev.eventType || "").toLowerCase();
    const dwell = Number(ev.dwellTimeMs || 0);

    if (HIGH_INTENT_EVENTS.has(evType)) highIntentEventsCount += 1;
    if (CONVERSION_EVENTS.has(evType)) conversionEventsCount += 1;
    if (dwell >= 20_000 || evType === "view_item") warmDwellEventsCount += 1;

    if (ev.entityId && !seenEntities.has(ev.entityId) && recentEntitiesViewed.length < 4) {
      seenEntities.add(ev.entityId);
      recentEntitiesViewed.push({
        type: ev.entityType || "item",
        id: ev.entityId,
        title: ev.title || undefined,
      });
    }

    if (ev.priceCents && ev.priceCents > 0) {
      pricesViewed.push(ev.priceCents);
    }

    const t = ev.createdAt ? Date.parse(ev.createdAt) : 0;
    if (Number.isFinite(t) && t > latestEventMs) latestEventMs = t;
  }

  // Considerar também timestamps de buscas e leads para recência de atividade
  for (const s of searches) {
    const t = s.createdAt ? Date.parse(s.createdAt) : 0;
    if (Number.isFinite(t) && t > latestEventMs) latestEventMs = t;
  }
  for (const l of leads) {
    const t = l.createdAt ? Date.parse(l.createdAt) : 0;
    if (Number.isFinite(t) && t > latestEventMs) latestEventMs = t;
  }
  const lastActivityMs = Math.max(latestEventMs, effectiveLastPurchaseMs);
  const daysSinceLastActivity =
    lastActivityMs > 0
      ? Math.max(0, Math.floor((nowMs - lastActivityMs) / 86_400_000))
      : null;

  // 6. Ticket Médio e Faixa de Preço (prioridade: pedidos reais > leads > itens visualizados)
  let avgTicketCents = 0;
  if (totalPurchases > 0 && totalSpentCents > 0) {
    avgTicketCents = Math.round(totalSpentCents / totalPurchases);
    signalsUsed.push(`ticket_real_pedidos:${totalPurchases}`);
  } else if (orderTickets.length > 0) {
    avgTicketCents = Math.round(
      orderTickets.reduce((a, b) => a + b, 0) / orderTickets.length,
    );
  } else if (leadValues.length > 0) {
    avgTicketCents = Math.round(
      leadValues.reduce((a, b) => a + b, 0) / leadValues.length,
    );
    signalsUsed.push("ticket_estimado_leads");
  } else if (pricesViewed.length > 0) {
    avgTicketCents = Math.round(
      pricesViewed.reduce((a, b) => a + b, 0) / pricesViewed.length,
    );
    signalsUsed.push("ticket_itens_visualizados");
  }

  let priceBracket: PriceBracket = "balanced";
  if (avgTicketCents > 0) {
    if (avgTicketCents < 8_000) priceBracket = "budget";
    else if (avgTicketCents > 40_000) priceBracket = "premium";
  }

  // 7. Avaliação RFV Canônica
  const rfv = evaluateCustomerRfvLifecycle({
    nicheId: input.nicheId,
    purchasesCount: totalPurchases,
    totalSpentCents,
    daysSinceLastPurchase,
    openOpportunitiesCount: openLeadsCount,
    lostOpportunitiesCount: lostLeadsCount,
    hasAnyLeadOrContact: Boolean(input.customer) || leads.length > 0,
    lastNpsScore: input.customer?.lastNpsScore ?? null,
    referralsConvertedCount: Number(input.customer?.referralsConvertedCount || 0),
  });

  // 8. Classificação do Estágio de Compra (6 estágios reais)
  const churnThreshold = getChurnThresholdDaysForNiche(input.nicheId);
  let buyingStage: BuyingStage = "discovery";

  if (totalPurchases > 0) {
    const isChurned =
      daysSinceLastPurchase !== null && daysSinceLastPurchase > churnThreshold;
    if (isChurned) {
      buyingStage = "churn_risk";
      signalsUsed.push(`churn_inativo_${daysSinceLastPurchase}d`);
    } else if (pendingOrdersCount > 0 || highIntentEventsCount > 0) {
      buyingStage = "decision";
      signalsUsed.push("recompra_em_decisao");
    } else if (
      rfv.stage === "promoter" ||
      rfv.stage === "recurring" ||
      totalPurchases >= 2 ||
      priceBracket === "premium"
    ) {
      buyingStage = "retention_vip";
      signalsUsed.push(`rfv_${rfv.stage}`);
    } else {
      buyingStage = "post_purchase";
      signalsUsed.push("primeira_compra_ativa");
    }
  } else if (
    pendingOrdersCount > 0 ||
    decisionLeadsCount > 0 ||
    highIntentEventsCount > 0
  ) {
    buyingStage = "decision";
    if (pendingOrdersCount > 0) signalsUsed.push(`pedidos_pendentes:${pendingOrdersCount}`);
    if (decisionLeadsCount > 0) signalsUsed.push(`leads_em_proposta:${decisionLeadsCount}`);
    if (highIntentEventsCount > 0) signalsUsed.push(`eventos_alta_intencao:${highIntentEventsCount}`);
  } else if (lostLeadsCount > 0 && openLeadsCount === 0 && highIntentEventsCount === 0) {
    buyingStage = "churn_risk";
    signalsUsed.push(`oportunidades_perdidas:${lostLeadsCount}`);
  } else if (
    openLeadsCount > 0 ||
    warmDwellEventsCount > 0 ||
    recentSearches.length >= 2 ||
    conversionEventsCount > 0
  ) {
    buyingStage = "consideration";
    if (openLeadsCount > 0) signalsUsed.push(`leads_abertos:${openLeadsCount}`);
    if (warmDwellEventsCount > 0) signalsUsed.push(`engajamento_profundo:${warmDwellEventsCount}`);
    if (recentSearches.length >= 2) signalsUsed.push(`buscas:${recentSearches.length}`);
  } else {
    buyingStage = "discovery";
    if (events.length > 0 || searches.length > 0) {
      signalsUsed.push("navegacao_inicial");
    }
  }

  // 9. Classificação de Intenção (5 classes compatíveis com UI e SDR)
  const hasBargainSignal = recentSearches.some((q) => BARGAIN_REGEX.test(q));
  let intent: PersonaIntent = "curious";

  if (
    rfv.stage === "promoter" ||
    (priceBracket === "premium" && (totalPurchases > 0 || buyingStage === "decision"))
  ) {
    intent = "vip";
  } else if (buyingStage === "decision") {
    intent = "ready_to_buy";
  } else if (hasBargainSignal) {
    intent = "bargain_hunter";
    signalsUsed.push("busca_sensivel_preco");
  } else if (
    buyingStage === "consideration" ||
    buyingStage === "post_purchase" ||
    buyingStage === "retention_vip"
  ) {
    intent = "warm";
  }

  // 10. Score de Propensão (0–100) com decay de recência
  let propensityScore = 15;
  if (buyingStage === "decision") propensityScore = 78;
  else if (buyingStage === "retention_vip") propensityScore = 74;
  else if (buyingStage === "post_purchase") propensityScore = 62;
  else if (buyingStage === "consideration") propensityScore = 46;
  else if (buyingStage === "churn_risk") propensityScore = 24;

  propensityScore += Math.min(12, highIntentEventsCount * 4);
  propensityScore += Math.min(8, warmDwellEventsCount * 2);
  propensityScore += Math.min(6, recentSearches.length * 2);
  if (pendingOrdersCount > 0) propensityScore += 10;
  if (decisionLeadsCount > 0) propensityScore += 8;
  if (totalPurchases >= 2) propensityScore += 6;

  // Decay temporal por inatividade
  const recencyDays = daysSinceLastActivity ?? safeDaysSince(input.customer?.lastOrderAt, nowMs);
  if (recencyDays !== null) {
    if (recencyDays <= 2) propensityScore += 5;
    else if (recencyDays > 30 && recencyDays <= 90) propensityScore -= 10;
    else if (recencyDays > 90) propensityScore -= 20;
  }

  propensityScore = Math.max(5, Math.min(99, Math.round(propensityScore)));

  // 11. Tom Recomendado e Próxima Melhor Ação
  let recommendedTone: RecommendedTone = "consultative";
  if (intent === "vip" || buyingStage === "retention_vip") {
    recommendedTone = "exclusive";
  } else if (intent === "ready_to_buy" || buyingStage === "decision") {
    recommendedTone = "agile";
  } else if (intent === "bargain_hunter" || buyingStage === "churn_risk") {
    recommendedTone = "promotional";
  }

  let nextBestAction = rfv.nextActionHint;
  if (buyingStage === "decision") {
    nextBestAction =
      pendingOrdersCount > 0
        ? "Recuperar pagamento pendente com link direto e atendimento ágil."
        : "Enviar proposta objetiva ou link de checkout imediato via WhatsApp.";
  } else if (buyingStage === "consideration") {
    nextBestAction =
      unmetSearches.length > 0
        ? `Ofertar alternativa para busca sem estoque ("${unmetSearches[0]}") com prova social.`
        : "Executar sondagem consultiva focada nos itens visualizados.";
  } else if (buyingStage === "discovery") {
    nextBestAction =
      "Capturar contato/WhatsApp com oferta de entrada ou guia rápido.";
  }

  const totalInteractions = events.length + searches.length + leads.length + totalPurchases;

  return {
    buyingStage,
    buyingStageLabel: BUYING_STAGE_META[buyingStage].label,
    intent,
    propensityScore,
    priceBracket,
    avgTicketCents,
    recommendedTone,
    rfvStage: rfv.stage,
    rfvScore: rfv.score,
    revenueLever: rfv.lever,
    totalInteractions,
    totalPurchases,
    totalSpentCents,
    daysSinceLastPurchase,
    daysSinceLastActivity,
    affinities,
    recentSearches,
    unmetSearches,
    recentEntitiesViewed,
    signalsUsed,
    nextBestAction,
    personaCode: `${buyingStage}_${intent}_${priceBracket}`,
  };
}
