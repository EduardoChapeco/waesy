import { describe, expect, it } from "vitest";
import {
  RankingExplanationDTOSchema,
  TravelQuoteInputSchema,
  filterResultsWithValidCoords,
} from "../model/map-travel.schema";

describe("Onda 10 — Mapas, Turismo e Ranking Explicável", () => {
  it("filtra apenas resultados com coordenadas válidas sem inventar lat/lng", () => {
    const filtered = filterResultsWithValidCoords([
      { entityKind: "tourism", entityId: "t1", title: "Hotel A", coords: { lat: -26.72, lng: -53.52 }, precision: "exact", currency: "BRL" },
      { entityKind: "tourism", entityId: "t2", title: "Sem mapa", coords: null, precision: "city", currency: "BRL" },
    ]);
    expect(filtered.map((r) => r.entityId)).toEqual(["t1"]);
  });

  it("valida ranking explicável e input de cotação", () => {
    expect(
      RankingExplanationDTOSchema.safeParse({
        badgeLabel: "Recomendado",
        reason: "Melhor avaliação dentro do limite configurado.",
        criteriaApplied: ["policy_cap", "rating"],
      }).success,
    ).toBe(true);
    expect(
      TravelQuoteInputSchema.safeParse({
        mode: "flight",
        origin: "GRU",
        destination: "FLN",
        departureDate: "2027-01-10",
        adults: 2,
      }).success,
    ).toBe(true);
  });
});
