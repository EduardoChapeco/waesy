/**
 * quick-commerce.schema.ts — Contratos puros da Onda 9 (Quick-Commerce, Carrinho, Parcelas).
 * Cálculos financeiros sempre em unidade mínima inteira (centavos).
 * Preços nunca vêm confiáveis do cliente.
 */

import { z } from "zod";

export const CartLineInputSchema = z.object({
  productId: z.string().min(1).max(120),
  variantId: z.string().max(120).nullable().optional(),
  quantity: z.number().positive().max(999),
  unit: z.enum(["un", "kg", "g", "l", "ml", "pct"]).default("un"),
});
export type CartLineInput = z.infer<typeof CartLineInputSchema>;

export const CartQuoteDTOSchema = z.object({
  quoteId: z.string().min(1).max(120),
  currency: z.string().length(3).default("BRL"),
  subtotalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative().default(0),
  shippingCents: z.number().int().nonnegative().default(0),
  feesCents: z.number().int().nonnegative().default(0),
  totalCents: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  expiresAt: z.string().datetime(),
});
export type CartQuoteDTO = z.infer<typeof CartQuoteDTOSchema>;

export const QuickCommerceInstallmentOptionDTOSchema = z.object({
  quoteId: z.string().min(1).max(120),
  installments: z.number().int().min(1).max(24),
  installmentValueCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
  interestRatePercent: z.number().min(0).max(100),
  hasInterest: z.boolean(),
  feeBearer: z.enum(["merchant", "customer"]),
});
export type QuickCommerceInstallmentOptionDTO = z.infer<typeof QuickCommerceInstallmentOptionDTOSchema>;

export function isQuoteExpired(quote: Pick<CartQuoteDTO, "expiresAt">, nowMs: number = Date.now()): boolean {
  return Date.parse(quote.expiresAt) <= nowMs;
}

export function computeInstallmentOptionsFromQuote(params: {
  quoteId: string;
  totalCents: number;
  maxInstallments: number;
  feeBearer: "merchant" | "customer";
  monthlyInterestPercent?: number;
}): QuickCommerceInstallmentOptionDTO[] {
  const max = Math.max(1, Math.min(24, Math.floor(params.maxInstallments)));
  const monthlyRate = (params.monthlyInterestPercent ?? 0) / 100;
  const options: QuickCommerceInstallmentOptionDTO[] = [];

  for (let n = 1; n <= max; n++) {
    let total = params.totalCents;
    const applyInterest = params.feeBearer === "customer" && monthlyRate > 0 && n > 1;
    if (applyInterest) {
      total = Math.round(params.totalCents * Math.pow(1 + monthlyRate, n));
    }
    const perInstallment = Math.round(total / n);
    options.push(
      QuickCommerceInstallmentOptionDTOSchema.parse({
        quoteId: params.quoteId,
        installments: n,
        installmentValueCents: perInstallment,
        totalCents: total,
        interestRatePercent: applyInterest ? Number((monthlyRate * 100).toFixed(2)) : 0,
        hasInterest: applyInterest,
        feeBearer: params.feeBearer,
      }),
    );
  }
  return options;
}
