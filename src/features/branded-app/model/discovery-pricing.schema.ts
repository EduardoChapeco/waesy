/**
 * discovery-pricing.schema.ts — Contratos puros da Onda 7:
 *  - tinted_channel_rail (trilhos agrupados por origem/canal autorizado)
 *  - price_benchmark_meter (média comparável real; omite se amostra insuficiente)
 *  - offer_ribbon_countdown (faixa de oferta com validade real)
 * ZERO médias, descontos, likes ou contadores inventados.
 */

import { z } from "zod";

export const DiscoveryChannelSchema = z.object({
  id: z.string().trim().min(1).max(64),
  sourceId: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(64),
  tintToken: z.enum(["neutral", "info", "accent", "success", "warning"]).default("neutral"),
  itemLimit: z.number().int().min(1).max(40).default(12),
});
export type DiscoveryChannel = z.infer<typeof DiscoveryChannelSchema>;

export const PriceBenchmarkDTOSchema = z.object({
  currency: z.string().length(3).default("BRL"),
  subjectPriceCents: z.number().int().nonnegative(),
  referenceAverageCents: z.number().int().positive(),
  sampleCount: z.number().int().positive(),
  minRequiredSample: z.number().int().positive().default(10),
  criteria: z.string().min(1).max(160),
  asOf: z.string().datetime(),
  deltaPercent: z.number(),
  status: z.enum(["below_average", "at_average", "above_average"]),
});
export type PriceBenchmarkDTO = z.infer<typeof PriceBenchmarkDTOSchema>;

/**
 * Calcula benchmark de preço exclusivamente com preços reais em centavos da mesma moeda.
 * Retorna `null` se a amostra for menor que `minSample` (padrão: 10).
 */
export function computePriceBenchmark(params: {
  currency: string;
  subjectPriceCents: number;
  comparablePricesCents: number[];
  criteria: string;
  asOfIso: string;
  minSample?: number;
}): PriceBenchmarkDTO | null {
  const minSample = params.minSample ?? 10;
  const clean = params.comparablePricesCents.filter(
    (v) => Number.isFinite(v) && v > 0,
  );
  if (clean.length < minSample || !Number.isFinite(params.subjectPriceCents) || params.subjectPriceCents < 0) {
    return null;
  }
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const avg = Math.round(sum / clean.length);
  if (avg <= 0) return null;

  const deltaPercent = Number((((params.subjectPriceCents - avg) / avg) * 100).toFixed(1));
  const status =
    deltaPercent <= -5
      ? "below_average"
      : deltaPercent >= 5
        ? "above_average"
        : "at_average";

  return PriceBenchmarkDTOSchema.parse({
    currency: params.currency.toUpperCase(),
    subjectPriceCents: Math.round(params.subjectPriceCents),
    referenceAverageCents: avg,
    sampleCount: clean.length,
    minRequiredSample: minSample,
    criteria: params.criteria,
    asOf: params.asOfIso,
    deltaPercent,
    status,
  });
}

export const OfferRibbonDTOSchema = z.object({
  offerId: z.string().min(1).max(120),
  label: z.string().min(1).max(40),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  originalPriceCents: z.number().int().nonnegative().nullable(),
  promoPriceCents: z.number().int().nonnegative(),
  pixDiscountPercent: z.number().min(0).max(50).nullable().optional(),
  maxInstallments: z.number().int().min(1).max(24).nullable().optional(),
});
export type OfferRibbonDTO = z.infer<typeof OfferRibbonDTOSchema>;

export function isOfferActiveAt(offer: Pick<OfferRibbonDTO, "startsAt" | "endsAt">, nowMs: number = Date.now()): boolean {
  if (offer.startsAt && Date.parse(offer.startsAt) > nowMs) return false;
  if (offer.endsAt && Date.parse(offer.endsAt) < nowMs) return false;
  return true;
}
