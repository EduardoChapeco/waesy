import { describe, expect, it } from "vitest";
import {
  DiscoveryChannelSchema,
  computePriceBenchmark,
  isOfferActiveAt,
} from "../model/discovery-pricing.schema";

describe("Onda 7 — Descoberta, Benchmark de Preço e Ofertas Reais", () => {
  it("omite benchmark quando a amostra comparável é insuficiente (< 10)", () => {
    const res = computePriceBenchmark({
      currency: "BRL",
      subjectPriceCents: 60000,
      comparablePricesCents: [100000, 110000, 120000],
      criteria: "Mesma categoria e condição",
      asOfIso: "2026-12-19T12:00:00Z",
    });
    expect(res).toBeNull();
  });

  it("calcula benchmark real e classifica abaixo da média corretamente", () => {
    const res = computePriceBenchmark({
      currency: "BRL",
      subjectPriceCents: 60000,
      comparablePricesCents: [100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000],
      criteria: "Mesma categoria e cidade",
      asOfIso: "2026-12-19T12:00:00Z",
    });
    expect(res).not.toBeNull();
    expect(res!.referenceAverageCents).toBe(100000);
    expect(res!.deltaPercent).toBe(-40);
    expect(res!.status).toBe("below_average");
    expect(res!.sampleCount).toBe(10);
  });

  it("valida janela temporal real da oferta e schema de canal tintado", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(
      isOfferActiveAt({ startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-31T23:59:59Z" }, now),
    ).toBe(true);
    expect(
      isOfferActiveAt({ startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-10T00:00:00Z" }, now),
    ).toBe(false);
    expect(
      DiscoveryChannelSchema.safeParse({
        id: "ch1",
        sourceId: "src_1",
        label: "Destaques",
        tintToken: "info",
      }).success,
    ).toBe(true);
  });
});
