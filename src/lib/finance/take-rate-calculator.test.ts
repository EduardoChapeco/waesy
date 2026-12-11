import { describe, expect, it } from "vitest";
import { calculateNicheTakeRateAndDre } from "./take-rate-calculator";

describe("calculateNicheTakeRateAndDre (Multi-Nicho)", () => {
  it("separa receita líquida DRE, repasse fornecedor e comissão vendedor", () => {
    const res = calculateNicheTakeRateAndDre({
      grossSaleCents: 531_080,
      nonCommissionableTaxesCents: 31_080,
      supplierNetCostCents: 400_000,
      serviceFeeCents: 20_000,
      storeOrAgencyDiscountCents: 10_000,
      sellerDiscountCents: 5_000,
      sellerCommissionPct: 25,
    });

    expect(res.grossMarkupBeforeDiscountsCents).toBe(100_000);
    expect(res.netTakeRateRevenueCents).toBe(110_000);
    expect(res.sellerCommissionCents).toBe(22_500);
    expect(res.dreNetProfitCents).toBe(87_500);
  });
});
