import { describe, expect, it } from "vitest";
import {
  buildGroupInstallmentSchedule,
  calculateWholesaleGroupPricing,
  CANONICAL_GROUP_FINANCING_CLAUSES,
  computeDelinquencyRuleDates,
} from "./wholesale-group-pricing";

describe("wholesale-group-pricing", () => {
  it("calculates markup, 15% delinquency reserve, flexible addon, and break-even accurately", () => {
    const res = calculateWholesaleGroupPricing({
      airfareCents: 120000,
      boardingTaxCents: 10000,
      hotelPerNightCents: 20000,
      nights: 4,
      transferCents: 15000,
      toursCents: 25000,
      insuranceCents: 10000,
      markupBps: 2500, // 25%
      delinquencyReserveBps: 1500, // 15%
      flexibleTravelAddonBps: 1500, // 15%
      downPaymentBps: 1500, // 15%
      maxInstallments: 8,
      totalSeats: 20,
    });

    expect(res.hotelTotalCents).toBe(80000);
    expect(res.unitCostCents).toBe(260000);
    expect(res.basePriceCents).toBe(325000);
    expect(res.delinquencyReserveCents).toBe(48750);
    expect(res.finalPriceCents).toBe(373750);
    expect(res.priceWithFlexibleCents).toBe(429813);
    expect(res.breakEvenSeats).toBeLessThan(20);
    expect(res.projectedNetProfitCents).toBeGreaterThan(0);
    expect(CANONICAL_GROUP_FINANCING_CLAUSES).toHaveLength(9);
  });

  it("computes D-70 and D-65 rule dates relative to departure", () => {
    const dates = computeDelinquencyRuleDates("2027-07-10");
    expect(dates.d70WarningDate).toBe("2027-05-01");
    expect(dates.d65BreachDate).toBe("2027-05-06");
  });

  it("splits installments so the exact sum equals finalPriceCents", () => {
    const schedule = buildGroupInstallmentSchedule({
      finalPriceCents: 373751,
      downPaymentBps: 1500,
      installmentsCount: 7,
      firstDueDateIso: "2027-01-15",
    });

    const sum = schedule.reduce((acc, row) => acc + row.amountCents, 0);
    expect(sum).toBe(373751);
    expect(schedule[0].label).toBe("Entrada");
    expect(schedule).toHaveLength(8); // 1 down payment + 7 installments
  });
});
