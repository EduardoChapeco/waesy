import { describe, expect, it, vi } from "vitest";
import {
  buildNicheSearchQueries,
  geocodeExactLocation,
  isAggregatorOrNoiseUrl,
  parseDuckDuckGoHtmlResults,
} from "../viability-real-miner.server";

describe("viability-real-miner.server", () => {
  it("gera queries de busca específicas para turismo/agências de viagens e outros nichos", () => {
    const tourismQueries = buildNicheSearchQueries("turismo", "São Miguel do Oeste", "SC");
    expect(tourismQueries.some((q) => q.includes("agência de viagens"))).toBe(true);
    expect(tourismQueries.some((q) => q.includes("São Miguel do Oeste SC"))).toBe(true);

    const realEstateQueries = buildNicheSearchQueries("imobiliario", "Chapecó", "SC");
    expect(realEstateQueries.some((q) => q.includes("imobiliária"))).toBe(true);
  });

  it("extrai resultados reais do HTML do DuckDuckGo decodificando URL uddg e filtrando agregadores", () => {
    const fakeHtml = `
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fviagenssmo.com.br%2Fcontato">Viagens SMO - Agência de Turismo</a>
        <a class="result__snippet">Pacotes rodoviários e aéreos em São Miguel do Oeste. CNPJ 12.345.678/0001-95</a>
      </div>
      <div class="result">
        <a class="result__a" href="https://www.tripadvisor.com.br/Attractions-g123">As 10 melhores agências</a>
        <div class="result__snippet">Ranking de viajantes</div>
      </div>
      <div class="result">
        <a class="result__a" href="https://dados.gov.br/empresa">Portal Gov</a>
        <div class="result__snippet">Dados públicos</div>
      </div>
    `;

    const parsed = parseDuckDuckGoHtmlResults(fakeHtml);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].url).toBe("https://viagenssmo.com.br/contato");
    expect(parsed[0].title).toContain("Viagens SMO");
    expect(parsed[0].snippet).toContain("12.345.678/0001-95");

    expect(isAggregatorOrNoiseUrl(parsed[0].url, parsed[0].title)).toBe(false);
    expect(isAggregatorOrNoiseUrl(parsed[1].url, parsed[1].title)).toBe(true);
    expect(isAggregatorOrNoiseUrl(parsed[2].url, parsed[2].title)).toBe(true);
  });

  it("respeita pin explícito e usa catálogo nacional IBGE sem cair cegamente em Chapecó", async () => {
    const userPinned = await geocodeExactLocation({
      targetAddress: "Rua La Salle, 1917",
      city: "São Miguel do Oeste",
      state: "SC",
      explicitLat: -26.7255,
      explicitLon: -53.5189,
    });
    expect(userPinned.precision).toBe("user_pin");
    expect(userPinned.latitude).toBe(-26.7255);
    expect(userPinned.longitude).toBe(-53.5189);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    try {
      const joinville = await geocodeExactLocation({
        targetAddress: "Centro",
        city: "Joinville",
        state: "SC",
      });
      expect(joinville.precision).toBe("city_center");
      expect(joinville.latitude).toBeCloseTo(-26.3045, 2);
      expect(joinville.longitude).toBeCloseTo(-48.8487, 2);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
