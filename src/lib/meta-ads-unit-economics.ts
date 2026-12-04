/**
 * meta-ads-unit-economics.ts — Motor Puro de Unit Economics, Retencao de Grupos, LTV e Anomalias
 *
 * Sem dependencias de DOM ou I/O. Calcula metricas financeiras reais cruzando:
 * - Gasto sincronizado da Meta Marketing API (serie diaria ou agregado de campanhas)
 * - Eventos de entrada e saida em grupos WhatsApp (Evolution API + WhatsApp Cloud API)
 * - Vendas fechadas no CRM, pedidos pagos, propostas aceitas e vendas assistidas por vendedor
 */

export type GroupMembershipAction = "joined" | "left" | "removed" | "promoted" | "demoted";

export interface DailyAdMetricInput {
  metricDate: string;
  campaignId: string;
  campaignName?: string | null;
  adsetId?: string | null;
  adId?: string | null;
  adName?: string | null;
  spendCents: number;
  impressions: number;
  clicks: number;
  leadsCount: number;
  frequency?: number | null;
}

export interface GroupMembershipEventInput {
  id?: string;
  groupId?: string | null;
  groupJid?: string | null;
  groupSubject?: string | null;
  phoneDigits?: string | null;
  participantJid?: string | null;
  eventType: "joined" | "left" | "removed" | "rejoined" | "promoted" | "demoted";
  leadId?: string | null;
  customerId?: string | null;
  attributedCampaignId?: string | null;
  attributedAdId?: string | null;
  attributionConfidence?: string | null;
  tenureSeconds?: number | null;
  purchasedBeforeLeave?: boolean;
  revenueCentsAtEvent?: number;
  occurredAt: string;
}

export interface GroupMemberStateInput {
  groupId: string;
  groupSubject?: string | null;
  participantJid: string;
  phoneDigits?: string | null;
  status: "active" | "left" | "removed";
  joinedAt: string;
  leftAt?: string | null;
  leadId?: string | null;
  customerId?: string | null;
  attributedCampaignId?: string | null;
  attributedAdId?: string | null;
  lifetimeRevenueCents?: number;
}

export interface SaleEventInput {
  id: string;
  amountCents: number;
  occurredAt: string;
  customerId?: string | null;
  leadId?: string | null;
  phoneDigits?: string | null;
  campaignId?: string | null;
  adId?: string | null;
  groupId?: string | null;
  sellerId?: string | null;
  sellerName?: string | null;
  assistedChannel?: "seller_dm" | "agent_dm" | "checkout" | "crm" | "unknown";
}

export interface LeadSummaryInput {
  id: string;
  customerId?: string | null;
  phoneDigits?: string | null;
  campaignId?: string | null;
  adId?: string | null;
  groupId?: string | null;
  createdAt: string;
}

export interface CampaignUnitEconomicsRow {
  campaignId: string;
  campaignName: string;
  spendCents: number;
  impressions: number;
  clicks: number;
  leadsCount: number;
  groupJoinsCount: number;
  groupLeavesCount: number;
  activeMembersCount: number;
  retainedD7Count: number;
  retainedD30Count: number;
  buyersCount: number;
  revenueCents: number;
  cpgCents: number | null;
  costPerRetainedD7Cents: number | null;
  churnRateD1: number;
  churnRateD7: number;
  roas: number | null;
  cacCents: number | null;
  ltvCents: number | null;
  maxFrequency: number | null;
}

export interface GroupUnitEconomicsRow {
  groupId: string;
  groupName: string;
  joinsCount: number;
  leavesCount: number;
  activeMembersCount: number;
  retentionRate: number;
  churnD1Rate: number;
  avgTenureDays: number;
  buyersCount: number;
  groupToSaleRate: number;
  revenueCents: number;
}

export interface SellerAssistedRow {
  sellerKey: string;
  sellerName: string;
  channel: string;
  salesCount: number;
  buyersCount: number;
  fromGroupSalesCount: number;
  revenueCents: number;
  avgTicketCents: number;
}

export interface OperationalAnomalyDTO {
  code: "cpg_spike" | "churn_d1_high" | "roas_below_breakeven" | "creative_frequency_fatigue";
  severity: "warning" | "critical";
  title: string;
  metricLabel: string;
  currentValue: number;
  thresholdValue: number;
  campaignId?: string | null;
  campaignName?: string | null;
  groupId?: string | null;
  recommendedAction: string;
}

export interface GroupCohortUnitEconomicsDTO {
  totalSpendCents: number;
  totalLeadsCount: number;
  totalGroupJoins: number;
  totalGroupLeaves: number;
  activeGroupMembers: number;
  groupJoinRate: number;
  cpgCents: number | null;
  retainedD7Count: number;
  retainedD30Count: number;
  costPerRetainedD7Cents: number | null;
  costPerRetainedD30Cents: number | null;
  churnRateD1: number;
  churnRateD7: number;
  churnRateD30: number;
  avgTenureDays: number;
  totalBuyersCount: number;
  groupBuyersCount: number;
  groupToSaleRate: number;
  avgDaysToPurchase: number | null;
  totalRevenueCents: number;
  attributedRevenueCents: number;
  cacCents: number | null;
  ltv30dCents: number;
  ltv90dCents: number;
  ltv365dCents: number;
  ltvTotalCents: number;
  ltvToCacRatio: number | null;
  paybackDays: number | null;
  realRoas: number | null;
  breakdownByCampaign: CampaignUnitEconomicsRow[];
  breakdownByGroup: GroupUnitEconomicsRow[];
  breakdownBySeller: SellerAssistedRow[];
  anomalies: OperationalAnomalyDTO[];
}

const DAY_MS = 86_400_000;

/**
 * Normaliza acoes de entrada/saida recebidas da Evolution API ou WhatsApp Cloud API.
 */
export function normalizeParticipantAction(rawAction: unknown): GroupMembershipAction | null {
  const norm = String(rawAction || "").trim().toLowerCase();
  if (!norm) return null;
  if (
    norm === "add" ||
    norm === "join" ||
    norm === "joined" ||
    norm === "participant_joined" ||
    norm === "member_joined" ||
    norm === "invite_accepted"
  ) {
    return "joined";
  }
  if (
    norm === "leave" ||
    norm === "left" ||
    norm === "participant_left" ||
    norm === "member_left" ||
    norm === "exited"
  ) {
    return "left";
  }
  if (
    norm === "remove" ||
    norm === "removed" ||
    norm === "kick" ||
    norm === "kicked" ||
    norm === "participant_removed" ||
    norm === "member_removed"
  ) {
    return "removed";
  }
  if (norm === "promote" || norm === "promoted" || norm === "admin_added") {
    return "promoted";
  }
  if (norm === "demote" || norm === "demoted" || norm === "admin_removed") {
    return "demoted";
  }
  return null;
}

function round1(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Number(val.toFixed(1));
}

function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Number(val.toFixed(2));
}

function safeParseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Calcula Unit Economics completo de aquisicao, funil de grupos, venda assistida e LTV/Churn.
 */
export function computeGroupCohortUnitEconomics(input: {
  dailyMetrics: DailyAdMetricInput[];
  membershipEvents: GroupMembershipEventInput[];
  groupMembers: GroupMemberStateInput[];
  sales: SaleEventInput[];
  leads: LeadSummaryInput[];
  now?: Date;
}): GroupCohortUnitEconomicsDTO {
  const nowMs = (input.now || new Date()).getTime();
  const dailyMetrics = Array.isArray(input.dailyMetrics) ? input.dailyMetrics : [];
  const events = Array.isArray(input.membershipEvents) ? input.membershipEvents : [];
  const members = Array.isArray(input.groupMembers) ? input.groupMembers : [];
  const sales = Array.isArray(input.sales) ? input.sales : [];
  const leads = Array.isArray(input.leads) ? input.leads : [];

  const totalSpendCents = dailyMetrics.reduce((sum, m) => sum + Math.max(0, Number(m.spendCents || 0)), 0);
  const apiLeadsCount = dailyMetrics.reduce((sum, m) => sum + Math.max(0, Number(m.leadsCount || 0)), 0);
  const totalLeadsCount = Math.max(leads.length, apiLeadsCount);

  const joinEvents = events.filter((e) => e.eventType === "joined" || e.eventType === "rejoined");
  const leaveEvents = events.filter((e) => e.eventType === "left" || e.eventType === "removed");

  const totalGroupJoins = Math.max(joinEvents.length, members.length);
  const totalGroupLeaves = Math.max(
    leaveEvents.length,
    members.filter((m) => m.status === "left" || m.status === "removed").length,
  );
  const activeGroupMembers = members.filter((m) => m.status === "active").length;

  const groupJoinRate = totalLeadsCount > 0 ? round1((totalGroupJoins / totalLeadsCount) * 100) : 0;
  const cpgCents = totalGroupJoins > 0 && totalSpendCents > 0 ? Math.round(totalSpendCents / totalGroupJoins) : null;

  // Coortes de retencao e churn por membro
  let d1Eligible = 0;
  let d1Churned = 0;
  let d7Eligible = 0;
  let d7Retained = 0;
  let d7Churned = 0;
  let d30Eligible = 0;
  let d30Retained = 0;
  let d30Churned = 0;
  let tenureDaysSum = 0;
  let tenureSamples = 0;

  const memberByIdentity = new Map<string, GroupMemberStateInput>();
  for (const m of members) {
    const joinedMs = safeParseMs(m.joinedAt);
    const leftMs = safeParseMs(m.leftAt);
    if (m.customerId) memberByIdentity.set(`c:${m.customerId}`, m);
    if (m.leadId) memberByIdentity.set(`l:${m.leadId}`, m);
    if (m.phoneDigits) memberByIdentity.set(`p:${m.phoneDigits}`, m);

    if (joinedMs !== null) {
      const ageMs = Math.max(0, nowMs - joinedMs);
      const tenureMs = leftMs !== null ? Math.max(0, leftMs - joinedMs) : ageMs;
      tenureDaysSum += tenureMs / DAY_MS;
      tenureSamples += 1;

      const leftWithin = (days: number) => leftMs !== null && leftMs - joinedMs <= days * DAY_MS;

      if (ageMs >= DAY_MS || leftMs !== null) {
        d1Eligible += 1;
        if (leftWithin(1)) d1Churned += 1;
      }
      if (ageMs >= 7 * DAY_MS || leftMs !== null) {
        d7Eligible += 1;
        if (leftWithin(7)) {
          d7Churned += 1;
        } else if (ageMs >= 7 * DAY_MS) {
          d7Retained += 1;
        }
      }
      if (ageMs >= 30 * DAY_MS || leftMs !== null) {
        d30Eligible += 1;
        if (leftWithin(30)) {
          d30Churned += 1;
        } else if (ageMs >= 30 * DAY_MS) {
          d30Retained += 1;
        }
      }
    }
  }

  // Fallback de tenure via eventos quando nao ha snapshot de members
  if (tenureSamples === 0) {
    for (const ev of leaveEvents) {
      if (typeof ev.tenureSeconds === "number" && ev.tenureSeconds >= 0) {
        tenureDaysSum += ev.tenureSeconds / 86_400;
        tenureSamples += 1;
        d1Eligible += 1;
        if (ev.tenureSeconds <= 86_400) d1Churned += 1;
        d7Eligible += 1;
        if (ev.tenureSeconds <= 7 * 86_400) d7Churned += 1;
        d30Eligible += 1;
        if (ev.tenureSeconds <= 30 * 86_400) d30Churned += 1;
      }
    }
  }

  const churnRateD1 = d1Eligible > 0 ? round1((d1Churned / d1Eligible) * 100) : 0;
  const churnRateD7 = d7Eligible > 0 ? round1((d7Churned / d7Eligible) * 100) : 0;
  const churnRateD30 = d30Eligible > 0 ? round1((d30Churned / d30Eligible) * 100) : 0;
  const avgTenureDays = tenureSamples > 0 ? round1(tenureDaysSum / tenureSamples) : 0;

  const costPerRetainedD7Cents =
    d7Retained > 0 && totalSpendCents > 0 ? Math.round(totalSpendCents / d7Retained) : null;
  const costPerRetainedD30Cents =
    d30Retained > 0 && totalSpendCents > 0 ? Math.round(totalSpendCents / d30Retained) : null;

  // Mapear leads por identidade para atribuicao de vendas
  const leadById = new Map<string, LeadSummaryInput>();
  const leadByCustomer = new Map<string, LeadSummaryInput>();
  const leadByPhone = new Map<string, LeadSummaryInput>();
  for (const l of leads) {
    leadById.set(l.id, l);
    if (l.customerId) leadByCustomer.set(l.customerId, l);
    if (l.phoneDigits) leadByPhone.set(l.phoneDigits, l);
  }

  // Vendas, compradores, LTV 30/90/365/total e tempo ate compra
  let totalRevenueCents = 0;
  let attributedRevenueCents = 0;
  const buyersSet = new Set<string>();
  const groupBuyersSet = new Set<string>();
  const buyerFirstSeenMs = new Map<string, number>();
  const buyerSalesList = new Map<string, Array<{ occurredMs: number; amountCents: number }>>();
  const daysToPurchaseSamples: number[] = [];

  const sellerMap = new Map<
    string,
    { sellerName: string; channel: string; salesCount: number; buyers: Set<string>; fromGroupSales: number; revenueCents: number }
  >();
  const groupSalesMap = new Map<string, { buyers: Set<string>; revenueCents: number }>();
  const campaignSalesMap = new Map<string, { buyers: Set<string>; revenueCents: number }>();

  for (const sale of sales) {
    const amount = Math.max(0, Number(sale.amountCents || 0));
    totalRevenueCents += amount;

    const matchedMember =
      (sale.customerId ? memberByIdentity.get(`c:${sale.customerId}`) : undefined) ||
      (sale.leadId ? memberByIdentity.get(`l:${sale.leadId}`) : undefined) ||
      (sale.phoneDigits ? memberByIdentity.get(`p:${sale.phoneDigits}`) : undefined);

    const matchedLead =
      (sale.leadId ? leadById.get(sale.leadId) : undefined) ||
      (sale.customerId ? leadByCustomer.get(sale.customerId) : undefined) ||
      (sale.phoneDigits ? leadByPhone.get(sale.phoneDigits) : undefined);

    const buyerKey =
      sale.customerId ||
      sale.leadId ||
      sale.phoneDigits ||
      `sale:${sale.id}`;
    buyersSet.add(buyerKey);

    const saleMs = safeParseMs(sale.occurredAt) ?? nowMs;
    const leadMs = safeParseMs(matchedLead?.createdAt);
    const joinMs = safeParseMs(matchedMember?.joinedAt);
    const originMs = Math.min(
      ...[leadMs, joinMs, saleMs].filter((v): v is number => v !== null),
    );
    const prevFirst = buyerFirstSeenMs.get(buyerKey);
    if (prevFirst === undefined || originMs < prevFirst) {
      buyerFirstSeenMs.set(buyerKey, originMs);
    }

    const list = buyerSalesList.get(buyerKey) || [];
    list.push({ occurredMs: saleMs, amountCents: amount });
    buyerSalesList.set(buyerKey, list);

    const resolvedCampaignId =
      sale.campaignId ||
      matchedMember?.attributedCampaignId ||
      matchedLead?.campaignId ||
      null;
    const resolvedGroupId =
      sale.groupId ||
      matchedMember?.groupId ||
      matchedLead?.groupId ||
      null;

    if (resolvedCampaignId) {
      attributedRevenueCents += amount;
      const cEntry = campaignSalesMap.get(resolvedCampaignId) || { buyers: new Set<string>(), revenueCents: 0 };
      cEntry.buyers.add(buyerKey);
      cEntry.revenueCents += amount;
      campaignSalesMap.set(resolvedCampaignId, cEntry);
    }

    if (resolvedGroupId) {
      groupBuyersSet.add(buyerKey);
      const gEntry = groupSalesMap.get(resolvedGroupId) || { buyers: new Set<string>(), revenueCents: 0 };
      gEntry.buyers.add(buyerKey);
      gEntry.revenueCents += amount;
      groupSalesMap.set(resolvedGroupId, gEntry);

      if (joinMs !== null && saleMs >= joinMs) {
        daysToPurchaseSamples.push((saleMs - joinMs) / DAY_MS);
      }
    }

    const sellerKey = sale.sellerId || sale.assistedChannel || "direct";
    const sellerName =
      sale.sellerName ||
      (sale.assistedChannel === "agent_dm"
        ? "Atendimento Automatico"
        : sale.assistedChannel === "checkout"
          ? "Checkout Online"
          : sale.assistedChannel === "crm"
            ? "Equipe Comercial"
            : "Venda Direta");
    const sEntry = sellerMap.get(sellerKey) || {
      sellerName,
      channel: sale.assistedChannel || "crm",
      salesCount: 0,
      buyers: new Set<string>(),
      fromGroupSales: 0,
      revenueCents: 0,
    };
    sEntry.salesCount += 1;
    sEntry.buyers.add(buyerKey);
    if (resolvedGroupId) sEntry.fromGroupSales += 1;
    sEntry.revenueCents += amount;
    sellerMap.set(sellerKey, sEntry);
  }

  const totalBuyersCount = buyersSet.size;
  const groupBuyersCount = groupBuyersSet.size;
  const groupToSaleRate = totalGroupJoins > 0 ? round1((groupBuyersCount / totalGroupJoins) * 100) : 0;
  const avgDaysToPurchase =
    daysToPurchaseSamples.length > 0
      ? round1(daysToPurchaseSamples.reduce((a, b) => a + b, 0) / daysToPurchaseSamples.length)
      : null;

  // LTV por horizonte (30d, 90d, 365d, total)
  let rev30 = 0;
  let rev90 = 0;
  let rev365 = 0;
  let revTotal = 0;
  for (const [bKey, bSales] of buyerSalesList.entries()) {
    const firstMs = buyerFirstSeenMs.get(bKey) ?? nowMs;
    for (const s of bSales) {
      const deltaDays = Math.max(0, (s.occurredMs - firstMs) / DAY_MS);
      revTotal += s.amountCents;
      if (deltaDays <= 30) rev30 += s.amountCents;
      if (deltaDays <= 90) rev90 += s.amountCents;
      if (deltaDays <= 365) rev365 += s.amountCents;
    }
  }
  const denomBuyers = Math.max(1, totalBuyersCount);
  const ltv30dCents = totalBuyersCount > 0 ? Math.round(rev30 / denomBuyers) : 0;
  const ltv90dCents = totalBuyersCount > 0 ? Math.round(rev90 / denomBuyers) : 0;
  const ltv365dCents = totalBuyersCount > 0 ? Math.round(rev365 / denomBuyers) : 0;
  const ltvTotalCents = totalBuyersCount > 0 ? Math.round(revTotal / denomBuyers) : 0;

  const cacCents = totalSpendCents > 0 && totalBuyersCount > 0 ? Math.round(totalSpendCents / totalBuyersCount) : null;
  const ltvToCacRatio = cacCents && cacCents > 0 ? round2(ltvTotalCents / cacCents) : null;
  const realRoas = totalSpendCents > 0 ? round2(totalRevenueCents / totalSpendCents) : null;

  // Payback estimado em dias (baseado na velocidade de receita 30d vs CAC)
  let paybackDays: number | null = null;
  if (cacCents && cacCents > 0 && ltv30dCents > 0) {
    paybackDays = Math.max(1, Math.round((cacCents / ltv30dCents) * 30));
  } else if (cacCents && cacCents > 0 && ltvTotalCents > 0 && avgDaysToPurchase !== null) {
    paybackDays = Math.max(1, Math.round((cacCents / ltvTotalCents) * Math.max(1, avgDaysToPurchase)));
  }

  // Breakdown por campanha
  const campMap = new Map<
    string,
    {
      campaignName: string;
      spendCents: number;
      impressions: number;
      clicks: number;
      leadsCount: number;
      joins: number;
      leaves: number;
      active: number;
      retainedD7: number;
      retainedD30: number;
      d1Eligible: number;
      d1Churned: number;
      d7Eligible: number;
      d7Churned: number;
      maxFrequency: number | null;
    }
  >();

  const ensureCamp = (campaignId: string, name?: string | null) => {
    const existing = campMap.get(campaignId);
    if (existing) {
      if (name && existing.campaignName === campaignId) existing.campaignName = name;
      return existing;
    }
    const created = {
      campaignName: name || campaignId,
      spendCents: 0,
      impressions: 0,
      clicks: 0,
      leadsCount: 0,
      joins: 0,
      leaves: 0,
      active: 0,
      retainedD7: 0,
      retainedD30: 0,
      d1Eligible: 0,
      d1Churned: 0,
      d7Eligible: 0,
      d7Churned: 0,
      maxFrequency: null as number | null,
    };
    campMap.set(campaignId, created);
    return created;
  };

  for (const m of dailyMetrics) {
    const c = ensureCamp(m.campaignId, m.campaignName);
    c.spendCents += Math.max(0, Number(m.spendCents || 0));
    c.impressions += Math.max(0, Number(m.impressions || 0));
    c.clicks += Math.max(0, Number(m.clicks || 0));
    c.leadsCount += Math.max(0, Number(m.leadsCount || 0));
    if (typeof m.frequency === "number" && Number.isFinite(m.frequency)) {
      c.maxFrequency = c.maxFrequency === null ? m.frequency : Math.max(c.maxFrequency, m.frequency);
    }
  }

  for (const m of members) {
    if (!m.attributedCampaignId) continue;
    const c = ensureCamp(m.attributedCampaignId);
    c.joins += 1;
    if (m.status === "active") c.active += 1;
    else c.leaves += 1;

    const joinedMs = safeParseMs(m.joinedAt);
    const leftMs = safeParseMs(m.leftAt);
    if (joinedMs !== null) {
      const ageMs = Math.max(0, nowMs - joinedMs);
      const leftWithin = (days: number) => leftMs !== null && leftMs - joinedMs <= days * DAY_MS;
      if (ageMs >= DAY_MS || leftMs !== null) {
        c.d1Eligible += 1;
        if (leftWithin(1)) c.d1Churned += 1;
      }
      if (ageMs >= 7 * DAY_MS || leftMs !== null) {
        c.d7Eligible += 1;
        if (leftWithin(7)) c.d7Churned += 1;
        else if (ageMs >= 7 * DAY_MS) c.retainedD7 += 1;
      }
      if (ageMs >= 30 * DAY_MS && !leftWithin(30)) {
        c.retainedD30 += 1;
      }
    }
  }

  const breakdownByCampaign: CampaignUnitEconomicsRow[] = Array.from(campMap.entries())
    .map(([campaignId, c]) => {
      const cSales = campaignSalesMap.get(campaignId);
      const buyersCount = cSales?.buyers.size || 0;
      const revenueCents = cSales?.revenueCents || 0;
      return {
        campaignId,
        campaignName: c.campaignName,
        spendCents: c.spendCents,
        impressions: c.impressions,
        clicks: c.clicks,
        leadsCount: c.leadsCount,
        groupJoinsCount: c.joins,
        groupLeavesCount: c.leaves,
        activeMembersCount: c.active,
        retainedD7Count: c.retainedD7,
        retainedD30Count: c.retainedD30,
        buyersCount,
        revenueCents,
        cpgCents: c.joins > 0 && c.spendCents > 0 ? Math.round(c.spendCents / c.joins) : null,
        costPerRetainedD7Cents: c.retainedD7 > 0 && c.spendCents > 0 ? Math.round(c.spendCents / c.retainedD7) : null,
        churnRateD1: c.d1Eligible > 0 ? round1((c.d1Churned / c.d1Eligible) * 100) : 0,
        churnRateD7: c.d7Eligible > 0 ? round1((c.d7Churned / c.d7Eligible) * 100) : 0,
        roas: c.spendCents > 0 ? round2(revenueCents / c.spendCents) : null,
        cacCents: c.spendCents > 0 && buyersCount > 0 ? Math.round(c.spendCents / buyersCount) : null,
        ltvCents: buyersCount > 0 ? Math.round(revenueCents / buyersCount) : null,
        maxFrequency: c.maxFrequency !== null ? round2(c.maxFrequency) : null,
      };
    })
    .sort((a, b) => b.spendCents - a.spendCents || b.revenueCents - a.revenueCents);

  // Breakdown por grupo
  const grpMap = new Map<
    string,
    { groupName: string; joins: number; leaves: number; active: number; d1Eligible: number; d1Churned: number; tenureSum: number; tenureCount: number }
  >();
  for (const m of members) {
    const entry = grpMap.get(m.groupId) || {
      groupName: m.groupSubject || m.groupId,
      joins: 0,
      leaves: 0,
      active: 0,
      d1Eligible: 0,
      d1Churned: 0,
      tenureSum: 0,
      tenureCount: 0,
    };
    entry.joins += 1;
    if (m.status === "active") entry.active += 1;
    else entry.leaves += 1;
    const joinedMs = safeParseMs(m.joinedAt);
    const leftMs = safeParseMs(m.leftAt);
    if (joinedMs !== null) {
      const ageMs = Math.max(0, nowMs - joinedMs);
      const tenureMs = leftMs !== null ? Math.max(0, leftMs - joinedMs) : ageMs;
      entry.tenureSum += tenureMs / DAY_MS;
      entry.tenureCount += 1;
      if (ageMs >= DAY_MS || leftMs !== null) {
        entry.d1Eligible += 1;
        if (leftMs !== null && leftMs - joinedMs <= DAY_MS) entry.d1Churned += 1;
      }
    }
    grpMap.set(m.groupId, entry);
  }

  const breakdownByGroup: GroupUnitEconomicsRow[] = Array.from(grpMap.entries())
    .map(([groupId, g]) => {
      const gSales = groupSalesMap.get(groupId);
      const buyersCount = gSales?.buyers.size || 0;
      const revenueCents = gSales?.revenueCents || 0;
      return {
        groupId,
        groupName: g.groupName,
        joinsCount: g.joins,
        leavesCount: g.leaves,
        activeMembersCount: g.active,
        retentionRate: g.joins > 0 ? round1((g.active / g.joins) * 100) : 0,
        churnD1Rate: g.d1Eligible > 0 ? round1((g.d1Churned / g.d1Eligible) * 100) : 0,
        avgTenureDays: g.tenureCount > 0 ? round1(g.tenureSum / g.tenureCount) : 0,
        buyersCount,
        groupToSaleRate: g.joins > 0 ? round1((buyersCount / g.joins) * 100) : 0,
        revenueCents,
      };
    })
    .sort((a, b) => b.revenueCents - a.revenueCents || b.joinsCount - a.joinsCount);

  const breakdownBySeller: SellerAssistedRow[] = Array.from(sellerMap.entries())
    .map(([sellerKey, s]) => ({
      sellerKey,
      sellerName: s.sellerName,
      channel: s.channel,
      salesCount: s.salesCount,
      buyersCount: s.buyers.size,
      fromGroupSalesCount: s.fromGroupSales,
      revenueCents: s.revenueCents,
      avgTicketCents: s.salesCount > 0 ? Math.round(s.revenueCents / s.salesCount) : 0,
    }))
    .sort((a, b) => b.revenueCents - a.revenueCents);

  // Deteccao deterministica de anomalias operacionais
  const anomalies: OperationalAnomalyDTO[] = [];
  for (const camp of breakdownByCampaign) {
    if (cpgCents && camp.cpgCents && camp.groupJoinsCount >= 5 && camp.cpgCents > cpgCents * 1.3) {
      anomalies.push({
        code: "cpg_spike",
        severity: camp.cpgCents > cpgCents * 1.6 ? "critical" : "warning",
        title: "Custo por entrada acima da media",
        metricLabel: "CPG",
        currentValue: camp.cpgCents,
        thresholdValue: Math.round(cpgCents * 1.3),
        campaignId: camp.campaignId,
        campaignName: camp.campaignName,
        recommendedAction: "Revisar criativo ou pausar conjunto de anuncios com baixo ingresso no grupo.",
      });
    }
    if (camp.groupJoinsCount >= 5 && camp.churnRateD1 > 20) {
      anomalies.push({
        code: "churn_d1_high",
        severity: camp.churnRateD1 > 35 ? "critical" : "warning",
        title: "Saida acelerada nas primeiras 24h",
        metricLabel: "Churn D1 (%)",
        currentValue: camp.churnRateD1,
        thresholdValue: 20,
        campaignId: camp.campaignId,
        campaignName: camp.campaignName,
        recommendedAction: "Alinhar promessa do anuncio com o grupo e atualizar publico de exclusao.",
      });
    }
    if (camp.spendCents >= 10_000 && camp.roas !== null && camp.roas < 1) {
      anomalies.push({
        code: "roas_below_breakeven",
        severity: camp.roas < 0.5 ? "critical" : "warning",
        title: "Retorno abaixo do investimento",
        metricLabel: "ROAS",
        currentValue: camp.roas,
        thresholdValue: 1,
        campaignId: camp.campaignId,
        campaignName: camp.campaignName,
        recommendedAction: "Redistribuir verba para campanhas com conversao comprovada em vendas.",
      });
    }
    if (camp.maxFrequency !== null && camp.maxFrequency > 3.5) {
      anomalies.push({
        code: "creative_frequency_fatigue",
        severity: camp.maxFrequency > 5 ? "critical" : "warning",
        title: "Saturacao de frequencia",
        metricLabel: "Frequencia",
        currentValue: camp.maxFrequency,
        thresholdValue: 3.5,
        campaignId: camp.campaignId,
        campaignName: camp.campaignName,
        recommendedAction: "Renovar criativos e expandir publico semelhante de compradores.",
      });
    }
  }

  return {
    totalSpendCents,
    totalLeadsCount,
    totalGroupJoins,
    totalGroupLeaves,
    activeGroupMembers,
    groupJoinRate,
    cpgCents,
    retainedD7Count: d7Retained,
    retainedD30Count: d30Retained,
    costPerRetainedD7Cents,
    costPerRetainedD30Cents,
    churnRateD1,
    churnRateD7,
    churnRateD30,
    avgTenureDays,
    totalBuyersCount,
    groupBuyersCount,
    groupToSaleRate,
    avgDaysToPurchase,
    totalRevenueCents,
    attributedRevenueCents,
    cacCents,
    ltv30dCents,
    ltv90dCents,
    ltv365dCents,
    ltvTotalCents,
    ltvToCacRatio,
    paybackDays,
    realRoas,
    breakdownByCampaign,
    breakdownByGroup,
    breakdownBySeller,
    anomalies,
  };
}
