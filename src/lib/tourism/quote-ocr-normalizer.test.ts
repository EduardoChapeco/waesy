import { describe, expect, it } from "vitest";
import {
  buildDeterministicProposalItinerary,
  extractOperatorQuoteDeterministically,
  normalizeExtractedQuoteResult,
  parseMoneyToCents,
} from "./quote-ocr-normalizer";
import {
  CORPUS_FORTALEZA_COMBINED_CITY_TOUR,
  CORPUS_JERI_4X4,
  CORPUS_ORC_PDF_SANTIAGO,
  CORPUS_PORTO_MULTI_TOURS,
} from "./__tests__/quote-corpus-fixtures";

describe("quote-ocr-normalizer (Corpus Real Downloads/orçamento)", () => {
  it("corrige conversão monetária: não multiplica _cents <= 50000 por 100", () => {
    expect(parseMoneyToCents(24306, { keyIsCents: true })).toBe(24306);
    expect(parseMoneyToCents(20833, { keyIsCents: true })).toBe(20833);
    expect(parseMoneyToCents("BRL 4.683,38")).toBe(468338);
    expect(parseMoneyToCents("R$ 844,32")).toBe(84432);
    expect(parseMoneyToCents(4749.77)).toBe(474977);
  });

  it("FRT Fortaleza: extrai City Tour combinado da linha do Transfer e mantém preços exatos", () => {
    const out = normalizeExtractedQuoteResult(CORPUS_FORTALEZA_COMBINED_CITY_TOUR);

    expect(out.destination).toBe("Fortaleza");
    expect(out.adults_count).toBe(2);
    expect(out.children_count).toBe(1);
    expect(out.gross_price_cents).toBe(1041508);
    expect(out.transfers).toHaveLength(1);
    expect(out.transfers[0].name).toBe(
      "Transporte Aeroporto de Fortaleza (FOR) / Hotel em Fortaleza / Aeroporto Fortaleza",
    );
    expect(out.transfers[0].price_cents).toBe(24306);
    expect(out.tours.map((t) => t.title)).toEqual([
      "Passeio a Praia do Beach Park",
      "Ingresso Combo-1 dia-Aqua Park - COMBO 2x Ingresso Adulto-1 dia-Aqua Park e 1x Ingresso Criança-1 dia-Aqua Park",
      "Passeio City Tour Fortaleza",
    ]);
    expect(out.tours[0].price_cents).toBe(20833);
    expect(out.tours[1].price_cents).toBe(89658);
    expect(out.confidence_by_field.pricing).toBeGreaterThanOrEqual(0.9);
  });

  it("FRT Jericoacoara: preserva veículo 4x4 e Transfer In+Out regular em Porto sem falso split", () => {
    const jeri = normalizeExtractedQuoteResult(CORPUS_JERI_4X4);
    expect(jeri.transfers).toHaveLength(1);
    expect(jeri.transfers[0].vehicle).toBe("Veículo 4x4");
    expect(jeri.transfers[0].price_cents).toBe(50000);
    expect(jeri.tours).toHaveLength(0);

    const porto = normalizeExtractedQuoteResult(CORPUS_PORTO_MULTI_TOURS);
    expect(porto.transfers).toHaveLength(1);
    expect(porto.transfers[0].name).toContain("Transfer In+Out regular");
    expect(porto.transfers[0].price_cents).toBe(58056);
    expect(porto.tours).toHaveLength(4);
    expect(porto.tours[0].date).toBe("2027-02-19");
    expect(porto.tours[3].date).toBe("2027-02-23");
  });

  it("Orcamento.pdf Santiago: extrai multi-escala Latam, Torremayor Lyon e gera roteiro completo de 7 dias", () => {
    const scl = normalizeExtractedQuoteResult(CORPUS_ORC_PDF_SANTIAGO);
    expect(scl.hotels[0].hotel_name).toBe("Torremayor Lyon");
    expect(scl.flights[0].stops_count).toBe(2);
    expect(scl.gross_price_cents).toBe(1049133);
    expect(scl.card_installments).toBe(10);

    const days = buildDeterministicProposalItinerary({
      destination: scl.destination,
      startDate: scl.travel_start,
      endDate: scl.travel_end,
      flights: scl.flights,
      hotels: scl.hotels,
      transfers: scl.transfers,
      tours: scl.tours,
    });

    expect(days).toHaveLength(7);
    expect(days[0].title).toContain("Dia 1");
    expect(days[0].description).toContain("Torremayor Lyon");
    expect(days[6].title).toContain("Retorno");
  });

  it("Porto de Galinhas: aloca cada passeio datado no dia exato do roteiro", () => {
    const porto = normalizeExtractedQuoteResult(CORPUS_PORTO_MULTI_TOURS);
    const days = buildDeterministicProposalItinerary({
      destination: porto.destination,
      startDate: porto.travel_start,
      endDate: porto.travel_end,
      flights: porto.flights,
      hotels: porto.hotels,
      transfers: porto.transfers,
      tours: porto.tours,
    });

    expect(days).toHaveLength(7);
    expect(days[1].date).toBe("2027-02-19");
    expect(days[1].title).toContain("Cabo de Sto Agostinho");
    expect(days[2].title).toContain("São José da Coroa Grande");
    expect(days[4].title).toContain("Praia dos Carneiros");
    expect(days[5].title).toContain("Maragogi/AL");
  });

  it("marca review_flags quando confiança < 0.6", () => {
    const weak = normalizeExtractedQuoteResult({ destination: "", hotels: [], transfers: [] });
    expect(weak.confidence_by_field.destination).toBeLessThan(0.6);
    expect(weak.confidence_by_field.pricing).toBeLessThan(0.6);
    expect(weak.review_flags.length).toBeGreaterThanOrEqual(2);
  });

  it("OCR/IA: mantém transfer como Regular (is_private=false) por padrão mesmo se IA enviar is_private=true ou Van/Executivo sem menção explícita a privativo", () => {
    const out = normalizeExtractedQuoteResult({
      destination: "Maragogi",
      transfers: [
        {
          name: "Traslado Aeroporto Maceió / Hotel Maragogi / Aeroporto",
          vehicle_type: "Van Executiva",
          is_private: true,
        },
        {
          name: "Transfer In+Out Regular Aeroporto / Resort",
          vehicle_type: "Transfer Regular",
          is_private: true,
        },
        {
          name: "Transfer Privativo Aeroporto / Resort em Carro Executivo",
          vehicle_type: "Carro Executivo",
          is_private: true,
        },
      ],
    });

    expect(out.transfers).toHaveLength(3);
    expect(out.transfers[0].is_private).toBe(false);
    expect(out.transfers[1].is_private).toBe(false);
    expect(out.transfers[2].is_private).toBe(true);
  });

  it("extrai conexões, aeroportos IATA, tempo de conexão e duração total de voos (OCR normalizer & determinístico)", () => {
    const det = extractOperatorQuoteDeterministically(
      "Operadora FRT\nDestino: Maceió\nVoo LATAM LA 3241 XAP -> GRU -> MCZ 10:15 17:45 1 conexão em GRU (espera de 2h 15m) duração total: 7h 30m\nVoo LATAM LA 3242 MCZ -> BSB -> XAP 13:05 18:55 1 conexão em BSB tempo de conexão: 1h 20m\nValor Total: R$ 6.615,60",
    );
    expect(det.flights).toHaveLength(2);
    expect(det.flights?.[0]).toMatchObject({
      origin_iata: "XAP",
      destination_iata: "MCZ",
      stops_count: 1,
      connection_airports: ["GRU"],
      connection_wait: "2h 15m",
      total_duration: "7h 30m",
    });
    expect(det.flights?.[1]).toMatchObject({
      origin_iata: "MCZ",
      destination_iata: "XAP",
      stops_count: 1,
      connection_airports: ["BSB"],
      connection_wait: "1h 20m",
    });

    const norm = normalizeExtractedQuoteResult({
      destination: "Maceió",
      flights: [
        {
          airline: "LATAM",
          origin_iata: "XAP",
          destination_iata: "MCZ",
          stops_count: "1",
          legs: [
            { from_iata: "XAP", to_iata: "GRU", departure_time: "10:15", arrival_time: "11:45" },
            { from_iata: "GRU", to_iata: "MCZ", departure_time: "14:00", arrival_time: "17:45" },
          ],
        },
      ],
    });
    expect(norm.flights[0].stops_count).toBe(1);
    expect(norm.flights[0].connection_airports).toEqual(["GRU"]);
    expect(norm.flights[0].connection_wait).toBe("2h 15min");
    expect(norm.flights[0].connection_details).toEqual([{ iata: "GRU", layover_duration: "2h 15min" }]);
  });
});
