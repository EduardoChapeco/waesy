import { describe, expect, it } from "vitest";
import {
  backfillFlightLocatorsAndTickets,
  extractAviationLocatorsFromText,
  extractEticketsFromText,
  isValidAirPnrCode,
} from "./aviation-locator-extractor";
import { normalizeExtractedQuoteResult } from "./quote-ocr-normalizer";

describe("Aviation Locator (PNR/GDS) & E-Ticket OCR Extractor", () => {
  it("extrai localizadores distintos por companhia aérea e código GDS de confirmação de reserva", () => {
    const confirmationText = `
      CONFIRMAÇÃO DE RESERVA - ORINTER / FRT
      Localizador Geral: 99887766

      TRECHO IDA - LATAM Airlines (LA 3042)
      São Paulo (GRU) -> Maceió (MCZ) 10/01/2027 08:30 - 11:40
      Localizador da Cia Aérea: XK9P2M
      Localizador GDS (Amadeus): QW8R4T

      TRECHO VOLTA - GOL Linhas Aéreas (G3 1420)
      Maceió (MCZ) -> São Paulo (GRU) 17/01/2027 16:00 - 19:15
      PNR Aéreo: P7M3K9

      PASSAGEIROS & BILHETES
      1. JOAO CARLOS SILVA - CPF 123.456.789-00 - E-ticket: 957-2315171486
      2. MARIA CLARA SILVA - CPF 234.567.890-11 - Bilhete Aéreo: 127 4455667788
    `;

    const locators = extractAviationLocatorsFromText(confirmationText);
    expect(locators.some((l) => l.code === "XK9P2M" && l.airlineHint === "LATAM")).toBe(true);
    expect(locators.some((l) => l.code === "QW8R4T" && l.kind === "gds")).toBe(true);
    expect(locators.some((l) => l.code === "P7M3K9" && l.airlineHint === "GOL")).toBe(true);

    const tickets = extractEticketsFromText(confirmationText);
    expect(tickets.map((t) => t.ticketNumber)).toEqual(["9572315171486", "1274455667788"]);

    const backfilled = backfillFlightLocatorsAndTickets({
      text: confirmationText,
      generalLocator: "99887766",
      flights: [
        { airline: "LATAM", flight_number: "LA3042", origin: "GRU", destination: "MCZ", locator: null },
        { airline: "GOL", flight_number: "G31420", origin: "MCZ", destination: "GRU", locator: null },
      ],
      passengers: [
        { name: "JOAO CARLOS SILVA", ticket_number: null },
        { name: "MARIA CLARA SILVA", ticket_number: null },
      ],
    });

    expect(backfilled.flights[0].locator).toBe("XK9P2M");
    expect(backfilled.flights[0].airline_locator).toBe("XK9P2M");
    expect(backfilled.flights[0].gds_locator).toBe("QW8R4T");
    expect(backfilled.flights[1].locator).toBe("P7M3K9");
    expect(backfilled.flights[1].airline_locator).toBe("P7M3K9");

    expect(backfilled.passengers[0].ticket_number).toBe("9572315171486");
    expect(backfilled.passengers[1].ticket_number).toBe("1274455667788");
  });

  it("rejeita falsos positivos (palavras comuns, placeholders e números puros)", () => {
    expect(isValidAirPnrCode("BRASIL")).toBeUndefined();
    expect(isValidAirPnrCode("123456")).toBeUndefined();
    expect(isValidAirPnrCode("ABC123", "Localizador: ---")).toBeUndefined();
    expect(isValidAirPnrCode("XK9P2M")).toBe("XK9P2M");
  });

  it("preserva locator, airline_locator e gds_locator em normalizeExtractedQuoteResult", () => {
    const normalized = normalizeExtractedQuoteResult({
      destination: "Maceió",
      flights: [
        {
          leg: "ida",
          airline: "Azul",
          flight_number: "AD4020",
          origin_iata: "VCP",
          destination_iata: "MCZ",
          airline_locator: "Z9K4M2",
          gds_locator: "H8J3P1",
        },
      ],
    });

    expect(normalized.flights[0]?.locator).toBe("Z9K4M2");
    expect(normalized.flights[0]?.airline_locator).toBe("Z9K4M2");
    expect(normalized.flights[0]?.gds_locator).toBe("H8J3P1");
  });
});
