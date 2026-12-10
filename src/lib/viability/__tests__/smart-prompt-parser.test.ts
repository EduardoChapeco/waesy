import { describe, expect, it } from "vitest";
import { resolveEconomicBenchmark } from "@/lib/geo-analytics";
import {
  NICHE_VIABILITY_DEFAULTS,
  cleanTargetAddress,
  parseViabilityPrompt,
  resolveStoreNicheSlug,
} from "../smart-prompt-parser";

describe("smart-prompt-parser", () => {
  it("resolve o nicho canônico da loja e aplica defaults realistas por vertical", () => {
    expect(resolveStoreNicheSlug({ niche: "Turismo e Excursões" })).toBe("turismo");
    expect(resolveStoreNicheSlug({ category: "Clínica Odontológica" })).toBe("saude");
    expect(resolveStoreNicheSlug({ segment: "Moda e Varejo" })).toBe("varejo");
    expect(resolveStoreNicheSlug({ niche: "Academia Crossfit" })).toBe("fitness");
    expect(resolveStoreNicheSlug({ niche: "Imobiliária" })).toBe("imobiliario");
    expect(resolveStoreNicheSlug({ niche: "Farmácia e Drogaria" })).toBe("farmacia");
    expect(resolveStoreNicheSlug({ niche: "Oficina Mecânica" })).toBe("automotivo");
    expect(resolveStoreNicheSlug({ niche: "Pet Shop Veterinário" })).toBe("pet");
    expect(resolveStoreNicheSlug({ niche: "Barbearia" })).toBe("beleza");
    expect(resolveStoreNicheSlug({ niche: "Supermercado" })).toBe("mercado");
    expect(resolveStoreNicheSlug({ niche: "Advocacia" })).toBe("advocacia");
    expect(resolveStoreNicheSlug({ niche: "Escola de Idiomas" })).toBe("educacao");
    expect(resolveStoreNicheSlug({ niche: "Eventos e Buffet" })).toBe("eventos");
    expect(resolveStoreNicheSlug({})).toBe("gastronomia");

    expect(Number(NICHE_VIABILITY_DEFAULTS.turismo.baseTicketBrl)).toBeGreaterThan(200);
    expect(Number(NICHE_VIABILITY_DEFAULTS.gastronomia.baseTicketBrl)).toBe(58);
    expect(resolveEconomicBenchmark("pharmacy").osmTags[0].value).toBe("pharmacy");
    expect(resolveEconomicBenchmark("automotive").osmTags[0].value).toBe("car_repair");
    expect(resolveEconomicBenchmark("turismo").osmTags.some((t) => t.value === "travel_agent")).toBe(true);
  });

  it("remove repetição de cidade e UF do endereço alvo", () => {
    expect(
      cleanTargetAddress(
        "Rua La Salle, 1917 - São Miguel do Oeste, São Miguel do Oeste/SC",
        "São Miguel do Oeste",
        "SC",
      ),
    ).toBe("Rua La Salle, 1917");

    expect(
      cleanTargetAddress("Avenida Getúlio Vargas, 500 - Chapecó", "Chapecó", "SC"),
    ).toBe("Avenida Getúlio Vargas, 500");

    expect(cleanTargetAddress("", "Chapecó", "SC")).toBe("Centro");
  });

  it("extrai nicho, cidade, endereço, ticket, aluguel e raio de prompt natural", () => {
    const result = parseViabilityPrompt(
      "Cafeteria artesanal na Avenida Getúlio Vargas, 1200 em Chapecó com ticket R$ 48, aluguel R$ 3.500 e raio 1km",
    );

    expect(result.patch.nicheSlug).toBe("gastronomia");
    expect(result.patch.city).toBe("Chapecó");
    expect(result.patch.state).toBe("SC");
    expect(result.patch.targetAddress).toBe("Avenida Getúlio Vargas, 1200");
    expect(result.patch.baseTicketBrlInput).toBe("48");
    expect(result.patch.estimatedRentBrlInput).toBe("3500");
    expect(result.patch.radiusKm).toBe(1);
    expect(result.detectedTags.map((t) => t.key)).toEqual(
      expect.arrayContaining(["niche", "city", "address", "ticket", "rent", "radius"]),
    );
  });

  it("suporta raio em metros e cidades fora dos presets no formato Cidade/UF", () => {
    const result = parseViabilityPrompt(
      "Agência de turismo em Joinville/SC na Rua do Príncipe, 300, ticket médio 620, aluguel 4200, 500m",
    );

    expect(result.patch.nicheSlug).toBe("turismo");
    expect(result.patch.city).toBe("Joinville");
    expect(result.patch.state).toBe("SC");
    expect(result.patch.targetAddress).toBe("Rua do Príncipe, 300");
    expect(result.patch.baseTicketBrlInput).toBe("620");
    expect(result.patch.estimatedRentBrlInput).toBe("4200");
    expect(result.patch.radiusKm).toBe(0.5);
  });
});
