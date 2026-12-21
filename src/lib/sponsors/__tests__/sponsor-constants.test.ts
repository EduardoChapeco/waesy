import { describe, expect, it } from "vitest";
import {
  calculateSponsorRoiMetrics,
  formatCurrencyBRL,
  formatDurationCompact,
  getPlacementZoneLabel,
} from "../sponsor-constants";

describe("sponsor-constants", () => {
  it("calculates CTR, CPM, CPC and quotas accurately", () => {
    const res = calculateSponsorRoiMetrics({
      investmentCents: 250000, // R$ 2.500,00
      impressions: 50000,
      clicks: 1000,
      maxImpressionsQuota: 100000,
      maxClicksQuota: 2000,
    });

    expect(res.investmentBRL).toBe(2500);
    expect(res.ctrPercent).toBe(2);
    expect(res.cpmBRL).toBe(50);
    expect(res.cpcBRL).toBe(2.5);
    expect(res.impressionsQuotaPercent).toBe(50);
    expect(res.clicksQuotaPercent).toBe(50);
  });

  it("handles zero impressions/clicks/investment safely without NaN or Infinity", () => {
    const res = calculateSponsorRoiMetrics({
      investmentCents: 0,
      impressions: 0,
      clicks: 0,
      maxImpressionsQuota: null,
      maxClicksQuota: null,
    });

    expect(res.ctrPercent).toBe(0);
    expect(res.cpmBRL).toBeNull();
    expect(res.cpcBRL).toBeNull();
    expect(res.impressionsQuotaPercent).toBeNull();
    expect(res.clicksQuotaPercent).toBeNull();
  });

  it("caps quota percentages at 100%", () => {
    const res = calculateSponsorRoiMetrics({
      investmentCents: 10000,
      impressions: 1500,
      clicks: 200,
      maxImpressionsQuota: 1000,
      maxClicksQuota: 100,
    });

    expect(res.impressionsQuotaPercent).toBe(100);
    expect(res.clicksQuotaPercent).toBe(100);
  });

  it("formats duration, zone labels and currency", () => {
    expect(formatDurationCompact(45)).toBe("45s");
    expect(formatDurationCompact(125)).toBe("2m 5s");
    expect(formatDurationCompact(3660)).toBe("1h 1m");
    expect(getPlacementZoneLabel("portal_top_billboard")).toBe("Superbanner Topo");
    expect(getPlacementZoneLabel("custom_unknown")).toBe("custom_unknown");
    expect(formatCurrencyBRL(150050)).toContain("1.500,50");
  });
});
