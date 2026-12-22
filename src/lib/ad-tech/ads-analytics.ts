/**
 * Pure analytics, pacing, and health diagnostics helpers for Waesy Ads.
 * Single source of truth reused by AdsOverviewDashboard, AdsCampaignsPanel, and AdsCampaignDetailSheet.
 * Strictly honest: never fabricates spend, ROAS, CPC, CPL, or pacing when source data is missing.
 */

export interface CampaignMetricsInput {
  id: string;
  title: string;
  status: "active" | "paused" | "completed" | "draft";
  platform?: string | null;
  daily_budget_cents: number | null;
  total_budget_cents: number;
  spent_cents: number | null;
  impressions_count: number;
  clicks_count: number;
  leads_count?: number;
  converted_leads_count?: number;
  revenue_cents?: number;
  starts_at?: string | null;
  created_at: string;
}

export type CampaignHealthFlagCode =
  | "no_observed_spend"
  | "budget_near_cap"
  | "budget_exhausted"
  | "low_ctr"
  | "zero_leads_high_clicks"
  | "high_roas"
  | "draft_pending";

export interface CampaignHealthFlag {
  code: CampaignHealthFlagCode;
  label: string;
  severity: "info" | "warning" | "destructive" | "success";
}

export interface BudgetPacingResult {
  utilizationPercent: number | null;
  remainingCents: number | null;
  estimatedDaysRemaining: number | null;
  isNearCap: boolean;
  isExhausted: boolean;
}

export interface AggregatedCampaignMetrics {
  totalCampaigns: number;
  activeCount: number;
  pausedCount: number;
  draftCount: number;
  totalPlannedBudgetCents: number;
  totalObservedSpendCents: number | null;
  observedSpendCampaignCount: number;
  totalImpressions: number;
  totalClicks: number;
  totalLeads: number;
  totalConvertedLeads: number;
  totalCampaignRevenueCents: number;
  avgCtrPercent: number;
  avgCpcCents: number | null;
  avgCplCents: number | null;
  leadConversionRatePercent: number | null;
  observedRoas: number | null;
}

export function filterCampaignsByPeriod<T extends { starts_at?: string | null; created_at: string }>(
  campaigns: T[],
  days: number | null,
  nowMs: number = Date.now(),
): T[] {
  const safeList = Array.isArray(campaigns) ? campaigns : [];
  if (!days || days <= 0) return safeList;
  const cutoff = nowMs - days * 24 * 60 * 60 * 1000;
  return safeList.filter((c) => {
    const refDate = c.starts_at || c.created_at;
    const ms = refDate ? new Date(refDate).getTime() : NaN;
    return !Number.isFinite(ms) || ms >= cutoff;
  });
}

export function computeBudgetPacing(campaign: Pick<
  CampaignMetricsInput,
  "spent_cents" | "total_budget_cents" | "daily_budget_cents"
>): BudgetPacingResult {
  const totalBudget = Math.max(0, Number(campaign.total_budget_cents || 0));
  if (campaign.spent_cents == null || !Number.isFinite(Number(campaign.spent_cents))) {
    return {
      utilizationPercent: null,
      remainingCents: null,
      estimatedDaysRemaining: null,
      isNearCap: false,
      isExhausted: false,
    };
  }

  const spent = Math.max(0, Number(campaign.spent_cents));
  const remainingCents = Math.max(0, totalBudget - spent);
  const utilizationPercent = totalBudget > 0 ? Math.min(999, (spent / totalBudget) * 100) : null;
  const isExhausted = totalBudget > 0 && spent >= totalBudget;
  const isNearCap = totalBudget > 0 && !isExhausted && spent / totalBudget >= 0.8;

  const daily =
    campaign.daily_budget_cents != null && Number(campaign.daily_budget_cents) > 0
      ? Number(campaign.daily_budget_cents)
      : null;
  const estimatedDaysRemaining =
    daily != null && remainingCents > 0 ? Math.ceil(remainingCents / daily) : remainingCents === 0 ? 0 : null;

  return {
    utilizationPercent,
    remainingCents,
    estimatedDaysRemaining,
    isNearCap,
    isExhausted,
  };
}

export function computeCampaignHealthFlags(campaign: CampaignMetricsInput): CampaignHealthFlag[] {
  const flags: CampaignHealthFlag[] = [];
  if (campaign.status === "draft") {
    flags.push({ code: "draft_pending", label: "Rascunho pendente", severity: "info" });
    return flags;
  }

  const pacing = computeBudgetPacing(campaign);
  if (pacing.isExhausted) {
    flags.push({ code: "budget_exhausted", label: "Orçamento esgotado", severity: "destructive" });
  } else if (pacing.isNearCap) {
    flags.push({ code: "budget_near_cap", label: "Acima de 80% do limite", severity: "warning" });
  } else if (campaign.spent_cents == null && campaign.status === "active") {
    flags.push({ code: "no_observed_spend", label: "Sem gasto observado", severity: "info" });
  }

  const impressions = Math.max(0, campaign.impressions_count || 0);
  const clicks = Math.max(0, campaign.clicks_count || 0);
  const leads = Math.max(0, campaign.leads_count || 0);
  const revenue = Math.max(0, campaign.revenue_cents || 0);

  if (impressions >= 500 && (clicks / impressions) * 100 < 0.8) {
    flags.push({ code: "low_ctr", label: "CTR abaixo de 0,8%", severity: "warning" });
  }

  if (clicks >= 30 && leads === 0 && revenue === 0) {
    flags.push({ code: "zero_leads_high_clicks", label: "Cliques sem conversão", severity: "warning" });
  }

  if (campaign.spent_cents != null && campaign.spent_cents > 0 && revenue / campaign.spent_cents >= 3) {
    flags.push({ code: "high_roas", label: "ROAS >= 3x", severity: "success" });
  }

  return flags;
}

export function computeAggregatedCampaignMetrics(campaigns: CampaignMetricsInput[]): AggregatedCampaignMetrics {
  const safe = Array.isArray(campaigns) ? campaigns : [];
  let activeCount = 0;
  let pausedCount = 0;
  let draftCount = 0;
  let totalPlannedBudgetCents = 0;
  let observedSpendSum = 0;
  let observedSpendCampaignCount = 0;
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalLeads = 0;
  let totalConvertedLeads = 0;
  let totalCampaignRevenueCents = 0;

  for (const c of safe) {
    if (c.status === "active") activeCount++;
    else if (c.status === "paused") pausedCount++;
    else if (c.status === "draft") draftCount++;

    totalPlannedBudgetCents += Math.max(0, Number(c.total_budget_cents || 0));
    totalImpressions += Math.max(0, Number(c.impressions_count || 0));
    totalClicks += Math.max(0, Number(c.clicks_count || 0));
    totalLeads += Math.max(0, Number(c.leads_count || 0));
    totalConvertedLeads += Math.max(0, Number(c.converted_leads_count || 0));
    totalCampaignRevenueCents += Math.max(0, Number(c.revenue_cents || 0));

    if (c.spent_cents != null && Number.isFinite(Number(c.spent_cents))) {
      observedSpendCampaignCount++;
      observedSpendSum += Math.max(0, Number(c.spent_cents));
    }
  }

  const totalObservedSpendCents = observedSpendCampaignCount > 0 ? observedSpendSum : null;
  const avgCtrPercent = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
  const avgCpcCents =
    totalObservedSpendCents != null && totalClicks > 0
      ? Math.round(totalObservedSpendCents / totalClicks)
      : null;
  const avgCplCents =
    totalObservedSpendCents != null && totalLeads > 0
      ? Math.round(totalObservedSpendCents / totalLeads)
      : null;
  const leadConversionRatePercent =
    totalLeads > 0 ? (totalConvertedLeads / totalLeads) * 100 : null;
  const observedRoas =
    totalObservedSpendCents != null && totalObservedSpendCents > 0
      ? totalCampaignRevenueCents / totalObservedSpendCents
      : null;

  return {
    totalCampaigns: safe.length,
    activeCount,
    pausedCount,
    draftCount,
    totalPlannedBudgetCents,
    totalObservedSpendCents,
    observedSpendCampaignCount,
    totalImpressions,
    totalClicks,
    totalLeads,
    totalConvertedLeads,
    totalCampaignRevenueCents,
    avgCtrPercent,
    avgCpcCents,
    avgCplCents,
    leadConversionRatePercent,
    observedRoas,
  };
}
