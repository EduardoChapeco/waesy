import { describe, expect, it } from "vitest";
import {
  computeAggregatedCampaignMetrics,
  computeBudgetPacing,
  computeCampaignHealthFlags,
  filterCampaignsByPeriod,
  type CampaignMetricsInput,
} from "./ads-analytics";

const BASE_CAMPAIGN: CampaignMetricsInput = {
  id: "c1",
  title: "Campanha Teste",
  status: "active",
  platform: "meta_ads",
  daily_budget_cents: 5000,
  total_budget_cents: 50000,
  spent_cents: 25000,
  impressions_count: 10000,
  clicks_count: 250,
  leads_count: 10,
  converted_leads_count: 3,
  revenue_cents: 100000,
  created_at: "2026-12-15T00:00:00.000Z",
};

describe("ads-analytics", () => {
  it("computes honest budget pacing without fabricating unobserved spend", () => {
    expect(computeBudgetPacing({ ...BASE_CAMPAIGN, spent_cents: null })).toEqual({
      utilizationPercent: null,
      remainingCents: null,
      estimatedDaysRemaining: null,
      isNearCap: false,
      isExhausted: false,
    });

    const pacing = computeBudgetPacing(BASE_CAMPAIGN);
    expect(pacing.utilizationPercent).toBe(50);
    expect(pacing.remainingCents).toBe(25000);
    expect(pacing.estimatedDaysRemaining).toBe(5);
    expect(pacing.isNearCap).toBe(false);
    expect(pacing.isExhausted).toBe(false);

    expect(computeBudgetPacing({ ...BASE_CAMPAIGN, spent_cents: 42000 }).isNearCap).toBe(true);
    expect(computeBudgetPacing({ ...BASE_CAMPAIGN, spent_cents: 50000 }).isExhausted).toBe(true);
  });

  it("emits accurate health flags from real thresholds", () => {
    expect(computeCampaignHealthFlags(BASE_CAMPAIGN).map((f) => f.code)).toContain("high_roas");
    expect(
      computeCampaignHealthFlags({
        ...BASE_CAMPAIGN,
        status: "draft",
      }).map((f) => f.code),
    ).toEqual(["draft_pending"]);

    const lowPerfFlags = computeCampaignHealthFlags({
      ...BASE_CAMPAIGN,
      spent_cents: 45000,
      impressions_count: 2000,
      clicks_count: 10,
      leads_count: 0,
      revenue_cents: 0,
    }).map((f) => f.code);
    expect(lowPerfFlags).toContain("budget_near_cap");
    expect(lowPerfFlags).toContain("low_ctr");
  });

  it("aggregates metrics across mixed observed and unobserved campaigns", () => {
    const agg = computeAggregatedCampaignMetrics([
      BASE_CAMPAIGN,
      {
        ...BASE_CAMPAIGN,
        id: "c2",
        status: "paused",
        spent_cents: null,
        impressions_count: 2000,
        clicks_count: 50,
        leads_count: 2,
        converted_leads_count: 1,
        revenue_cents: 20000,
      },
    ]);

    expect(agg.totalCampaigns).toBe(2);
    expect(agg.activeCount).toBe(1);
    expect(agg.pausedCount).toBe(1);
    expect(agg.totalObservedSpendCents).toBe(25000);
    expect(agg.observedSpendCampaignCount).toBe(1);
    expect(agg.totalImpressions).toBe(12000);
    expect(agg.totalClicks).toBe(300);
    expect(agg.totalLeads).toBe(12);
    expect(agg.totalConvertedLeads).toBe(4);
    expect(agg.avgCtrPercent).toBeCloseTo(2.5, 2);
    expect(agg.leadConversionRatePercent).toBeCloseTo(33.33, 1);
    expect(agg.observedRoas).toBeCloseTo(4.8, 2);
  });

  it("filters campaigns accurately by rolling period window", () => {
    const now = new Date("2026-12-21T12:00:00.000Z").getTime();
    const list = [
      { id: "recent", created_at: "2026-12-19T00:00:00.000Z" },
      { id: "mid", created_at: "2026-12-01T00:00:00.000Z" },
      { id: "old", created_at: "2026-08-01T00:00:00.000Z" },
    ];
    expect(filterCampaignsByPeriod(list, 7, now).map((c) => c.id)).toEqual(["recent"]);
    expect(filterCampaignsByPeriod(list, 30, now).map((c) => c.id)).toEqual(["recent", "mid"]);
    expect(filterCampaignsByPeriod(list, null, now).map((c) => c.id)).toEqual(["recent", "mid", "old"]);
  });
});
