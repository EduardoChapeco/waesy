import { describe, expect, it } from "vitest";
import {
  calculateFlightLegCarbon,
  calculateTripCarbonSummary,
  computeGreatCircleKm,
} from "./esg-carbon-calculator";

describe("esg-carbon-calculator", () => {
  it("computes accurate Great Circle distance between XAP and GRU", () => {
    const km = computeGreatCircleKm(
      { lat: -27.1342, lng: -52.6567 },
      { lat: -23.4356, lng: -46.4731 },
    );
    expect(km).toBeGreaterThan(730);
    expect(km).toBeLessThan(770);
  });

  it("scales emissions by cabin class and passenger count", () => {
    const eco = calculateFlightLegCarbon({
      originIata: "GRU",
      destinationIata: "EZE",
      cabin: "economy",
      passengers: 1,
    });
    const biz = calculateFlightLegCarbon({
      originIata: "GRU",
      destinationIata: "EZE",
      cabin: "business",
      passengers: 2,
    });

    expect(eco.resolved).toBe(true);
    expect(biz.co2KgPerPassenger).toBeCloseTo(eco.co2KgPerPassenger * 2, 1);
    expect(biz.totalCo2Kg).toBeCloseTo(eco.totalCo2Kg * 4, 1);
  });

  it("reports unresolved IATAs cleanly without throwing", () => {
    const summary = calculateTripCarbonSummary([
      { originIata: "XAP", destinationIata: "ZZZ" },
    ]);
    expect(summary.totalCo2Kg).toBe(0);
    expect(summary.unresolvedIatas).toContain("ZZZ");
  });
});
