import { describe, expect, it } from "vitest";
import {
  buildDeterministicProposalItinerary,
  extractOperatorQuoteDeterministically,
  normalizeExtractedQuoteResult,
} from "@/lib/tourism/quote-ocr-normalizer";
import { CreateTravelVoucherSchema, UpdateTravelVoucherSchema } from "@/services/travel-vouchers.functions";
import { OperatorQuoteExtractionResultSchema } from "@/services/travel-operator-ocr.functions";
import { ExtractedTravelAdSchema } from "@/services/travel-ai-extractor.functions";

describe("Travel Circuits E2E — Multi-Dia, Multi-Hotéis, Multi-Transfers & OCR", () => {
  it("normaliza e preserva circuito completo dia a dia, múltiplos hotéis e múltiplos transfers via OCR", () => {
    const rawOcr = {
      operator_name: "Orinter",
      destination: "Europa Clássica (Lisboa, Madri e Paris)",
      travel_start: "2027-05-10",
      travel_end: "2027-05-16",
      adults_count: 2,
      hotels: [
        {
          hotel_name: "Tivoli Oriente Lisboa",
          city: "Lisboa",
          checkin_date: "2027-05-10",
          checkout_date: "2027-05-12",
          nights_count: 2,
          meal_plan: "Café da Manhã",
        },
        {
          hotel_name: "Hotel Riu Plaza España",
          city: "Madri",
          checkin_date: "2027-05-12",
          checkout_date: "2027-05-14",
          nights_count: 2,
          meal_plan: "Café da Manhã",
        },
        {
          hotel_name: "Pullman Paris Tour Eiffel",
          city: "Paris",
          checkin_date: "2027-05-14",
          checkout_date: "2027-05-16",
          nights_count: 2,
          meal_plan: "Meia Pensão",
        },
      ],
      transfers: [
        { name: "Transfer Aeroporto LIS / Hotel Lisboa", kind: "arrival", date: "2027-05-10", is_private: false },
        { name: "Traslado Rodoviário Lisboa / Madri", kind: "intercity", date: "2027-05-12", is_private: false },
        { name: "Transfer Hotel Paris / Aeroporto CDG", kind: "departure", date: "2027-05-16", is_private: false },
      ],
      itinerary_days: [
        {
          day_number: 1,
          date: "2027-05-10",
          city: "Lisboa",
          title: "Chegada em Lisboa e Bairro Alto",
          description: "Recepção no aeroporto LIS. Traslado ao hotel e passeio panorâmico pelo centro histórico.",
          hotel_name: "Tivoli Oriente Lisboa",
          overnight_city: "Lisboa",
          included_meals: ["Café da Manhã"],
          transfers: ["Transfer Aeroporto LIS / Hotel Lisboa"],
          activities: ["Passeio panorâmico"],
        },
        {
          day_number: 3,
          date: "2027-05-12",
          city: "Madri",
          title: "Deslocamento Lisboa → Madri",
          description: "Saída após café da manhã em direção a Madri. Check-in e tarde livre na Gran Vía.",
          hotel_name: "Hotel Riu Plaza España",
          overnight_city: "Madri",
          included_meals: ["Café da Manhã"],
          transfers: ["Traslado Rodoviário Lisboa / Madri"],
        },
      ],
    };

    const parsedSchema = OperatorQuoteExtractionResultSchema.parse(rawOcr);
    expect(parsedSchema.hotels).toHaveLength(3);
    expect(parsedSchema.transfers).toHaveLength(3);
    expect(parsedSchema.itinerary_days).toHaveLength(2);

    const normalized = normalizeExtractedQuoteResult(rawOcr);
    expect(normalized.hotels).toHaveLength(3);
    expect(normalized.transfers).toHaveLength(3);
    expect(normalized.itinerary_days).toHaveLength(2);
    expect(normalized.itinerary_days?.[0]?.hotel_name).toBe("Tivoli Oriente Lisboa");

    const itinerary = buildDeterministicProposalItinerary({
      destination: normalized.destination,
      startDate: normalized.travel_start,
      endDate: normalized.travel_end,
      hotels: normalized.hotels,
      transfers: normalized.transfers,
      tours: normalized.tours,
      structuredItineraryDays: normalized.itinerary_days,
    });

    expect(itinerary).toHaveLength(2);
    expect(itinerary[0].description).toContain("Traslado ao hotel e passeio panorâmico pelo centro histórico.");
    expect(itinerary[0].hotel_name).toBe("Tivoli Oriente Lisboa");
    expect(itinerary[1].overnight_city).toBe("Madri");
    expect(itinerary[1].transfers).toEqual(["Traslado Rodoviário Lisboa / Madri"]);
  });

  it("gera roteiro determinístico multi-hotel por faixa de datas quando não há itinerary_days explícito", () => {
    const itinerary = buildDeterministicProposalItinerary({
      destination: "Serra Gaúcha & Litoral",
      startDate: "2027-07-01",
      endDate: "2027-07-04",
      hotels: [
        { hotel_name: "Hotel Laghetto Gramado", city: "Gramado", checkin_date: "2027-07-01", checkout_date: "2027-07-02", board_basis: "Café da manhã" },
        { hotel_name: "Costão do Santinho", city: "Florianópolis", checkin_date: "2027-07-03", checkout_date: "2027-07-04", board_basis: "All Inclusive" },
      ],
      transfers: [
        { name: "Transfer POA / Gramado", kind: "arrival", date: "2027-07-01" },
        { name: "Transfer Gramado / Florianópolis", kind: "intercity", date: "2027-07-03" },
      ],
    });

    expect(itinerary).toHaveLength(4);
    expect(itinerary[0].hotel_name).toBe("Hotel Laghetto Gramado");
    expect(itinerary[2].hotel_name).toBe("Costão do Santinho");
    expect(itinerary[2].transfers).toEqual(["Transfer Gramado / Florianópolis"]);
  });

  it("valida schemas de vouchers 1:N e extratores de pacotes com circuitos completos", () => {
    const voucherPayload = CreateTravelVoucherSchema.parse({
      voucher_type: "package",
      title: "Circuito Europa 10 Dias",
      passenger_name: "Maria Silva",
      flights_data: [{ airline: "TAP", flightNumber: "TP82", origin: "GRU", destination: "LIS" }],
      hotels_data: [
        { hotelName: "Hotel A", city: "Lisboa", checkInDate: "2027-05-10", checkOutDate: "2027-05-13" },
        { hotelName: "Hotel B", city: "Madri", checkInDate: "2027-05-13", checkOutDate: "2027-05-16" },
      ],
      transfers_data: [
        { pickupLocation: "Aeroporto LIS", dropoffLocation: "Hotel A", date: "2027-05-10" },
        { pickupLocation: "Hotel A", dropoffLocation: "Hotel B", date: "2027-05-13" },
      ],
      itinerary_data: [
        { day_number: 1, city: "Lisboa", title: "Chegada", description: "Transfer e check-in.", hotel_name: "Hotel A" },
      ],
    });
    expect(voucherPayload.hotels_data).toHaveLength(2);
    expect(voucherPayload.transfers_data).toHaveLength(2);
    expect(voucherPayload.itinerary_data).toHaveLength(1);

    const updatePayload = UpdateTravelVoucherSchema.parse({
      id: "00000000-0000-0000-0000-000000000001",
      itinerary_data: [{ day_number: 1, title: "Dia 1", description: "Atualizado" }],
    });
    expect(updatePayload.itinerary_data).toHaveLength(1);

    const adParsed = ExtractedTravelAdSchema.parse({
      title: "Circuito Itália",
      destination_city: "Roma",
      hotels: [{ hotel_name: "Hotel Roma", city: "Roma" }, { hotel_name: "Hotel Veneza", city: "Veneza" }],
      transfers: [{ name: "Trem Roma / Veneza", kind: "intercity" }],
      itinerary_days: [{ day_number: 1, title: "Chegada em Roma", description: "Check-in no hotel." }],
    });
    expect(adParsed.hotels).toHaveLength(2);
    expect(adParsed.itinerary_days).toHaveLength(1);
  });

  it("extrai roteiro dia a dia e múltiplos transfers no fallback determinístico offline", () => {
    const rawText = [
      "Orinter Tour - Circuito Sul",
      "Destino: Gramado e Canela",
      "Transfer Aeroporto POA / Hotel Gramado Regular",
      "Transfer Gramado / Canela Panorâmico",
      "Dia 1: Chegada em Porto Alegre e subida para Gramado",
      "Dia 2: Tour Uva e Vinho com almoço italiano",
      "Dia 3: Retorno ao aeroporto POA",
      "Total Geral: R$ 4.500,00",
    ].join("\n");

    const det = extractOperatorQuoteDeterministically(rawText);
    expect(det.raw_itinerary_lines).toHaveLength(3);
    expect(det.itinerary_days).toHaveLength(3);
    expect(det.itinerary_days?.[0]?.day_number).toBe(1);
    expect(det.itinerary_days?.[1]?.title).toContain("Tour Uva e Vinho");
    expect(det.transfers?.length).toBeGreaterThanOrEqual(2);
  });
});
