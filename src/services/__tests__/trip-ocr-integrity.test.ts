import { describe, expect, it } from "vitest";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import {
  mergeHybridOcrPayloads,
  sanitizePlaceholderCode,
} from "@/lib/ai/ocr-payload-sanitizer";
import {
  OperatorFlightItemSchema,
  OperatorQuoteExtractionResultSchema,
} from "@/services/travel-operator-ocr.functions";

describe("Trip OCR & Date Integrity Regression Suite", () => {
  it("formats ISO dates to DD/MM/YYYY without UTC-to-local off-by-one shift", () => {
    expect(formatIsoDatePtBr("2027-06-07")).toBe("07/06/2027");
    expect(formatIsoDatePtBr("2027-06-12")).toBe("12/06/2027");
    expect(formatIsoDatePtBr("2027-06-07T00:00:00.000Z")).toBe("07/06/2027");
    expect(formatIsoDatePtBr("07/06/2027")).toBe("07/06/2027");
    expect(formatIsoDatePtBr(null, "A definir")).toBe("A definir");
  });

  it("sanitizes known placeholder PNR codes unless literally present in source text", () => {
    expect(sanitizePlaceholderCode("ABC123")).toBeUndefined();
    expect(sanitizePlaceholderCode("abc123")).toBeUndefined();
    expect(sanitizePlaceholderCode("HTL-9988")).toBeUndefined();
    expect(sanitizePlaceholderCode("TRF-123")).toBeUndefined();
    expect(sanitizePlaceholderCode("X9K2LM")).toBe("X9K2LM");
    expect(sanitizePlaceholderCode("ABC123", "Localizador real ABC123 confirmado")).toBe("ABC123");
  });

  it("preserves hotels using `name` (Motor A) and longer transfers/tours arrays in mergeHybridOcrPayloads", () => {
    const fastText = {
      hotels: [],
      transfers: [
        { type: "Regular", origin: "Aeroporto SSA", destination: "Gran Hotel Stella Maris" },
        { type: "Regular", origin: "Gran Hotel Stella Maris", destination: "Aeroporto SSA" },
      ],
      tours: [{ title: "City Tour Histórico" }],
    };
    const vision = {
      hotels: [
        {
          name: "Gran Hotel Stella Maris",
          checkin: "2027-06-07",
          checkout: "2027-06-12",
          confirmation: "14489882",
        },
      ],
      transfers: [{ type: "Regular", origin: "SSA", destination: "Hotel" }],
      tours: [],
    };

    const merged = mergeHybridOcrPayloads(fastText, vision);
    expect(merged.hotels).toHaveLength(1);
    expect(merged.hotels[0].name).toBe("Gran Hotel Stella Maris");
    // Keeps the richer 2-item transfers array from fastText instead of shrinking to 1
    expect(merged.transfers).toHaveLength(2);
    // Does not wipe tours with empty array
    expect(merged.tours).toHaveLength(1);
  });

  it("preserves flight locators, passengers, and contractors in Motor B Zod schemas", () => {
    const flight = OperatorFlightItemSchema.parse({
      airline: "Latam",
      flight_number: "3719",
      origin_iata: "XAP",
      destination_iata: "GRU",
      locator: "K8P9QW",
      gds_locator: "GDS123",
      airline_locator: "LA9988",
    });
    expect(flight.locator).toBe("K8P9QW");
    expect(flight.gds_locator).toBe("GDS123");
    expect(flight.airline_locator).toBe("LA9988");

    const quote = OperatorQuoteExtractionResultSchema.parse({
      destination: "Salvador",
      passengers: [{ name: "Jociane Angélica de Lasari", cpf: "111.222.333-44" }],
      contractors: [{ name: "Jociane Angélica de Lasari", cpf: "111.222.333-44" }],
      transfers: [
        {
          name: "Transfer In/Out Regular",
          origin: "Aeroporto SSA",
          destination: "Gran Hotel Stella Maris",
        },
      ],
    });
    expect(quote.passengers).toHaveLength(1);
    expect(quote.contractors).toHaveLength(1);
    expect(quote.transfers).toHaveLength(1);
  });
});
