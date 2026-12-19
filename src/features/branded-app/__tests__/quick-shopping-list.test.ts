import { describe, expect, it } from "vitest";
import {
  CartLineInputSchema,
  computeInstallmentOptionsFromQuote,
  isQuoteExpired,
} from "../model/quick-commerce.schema";

describe("Onda 9 — Quick-Commerce, Carrinho e Parcelamento", () => {
  it("valida linhas de carrinho e detecta cotação expirada", () => {
    expect(CartLineInputSchema.safeParse({ productId: "p1", quantity: 1.5, unit: "kg" }).success).toBe(true);
    expect(CartLineInputSchema.safeParse({ productId: "p1", quantity: 0 }).success).toBe(false);
    expect(isQuoteExpired({ expiresAt: "2026-12-01T00:00:00Z" }, Date.parse("2026-12-19T00:00:00Z"))).toBe(true);
  });

  it("calcula opções de parcelamento sem juros (lojista) e com juros (cliente) em centavos", () => {
    const noInterest = computeInstallmentOptionsFromQuote({
      quoteId: "q1",
      totalCents: 12000,
      maxInstallments: 4,
      feeBearer: "merchant",
      monthlyInterestPercent: 2.5,
    });
    expect(noInterest).toHaveLength(4);
    expect(noInterest[3].hasInterest).toBe(false);
    expect(noInterest[3].installmentValueCents).toBe(3000);

    const withInterest = computeInstallmentOptionsFromQuote({
      quoteId: "q2",
      totalCents: 10000,
      maxInstallments: 3,
      feeBearer: "customer",
      monthlyInterestPercent: 2,
    });
    expect(withInterest[2].hasInterest).toBe(true);
    expect(withInterest[2].totalCents).toBeGreaterThan(10000);
  });
});
