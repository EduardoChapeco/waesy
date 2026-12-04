import { describe, expect, it } from "vitest";
import { reconcileFlightDates, sanitizeTripRange } from "./trip-dates";

describe("trip-dates", () => {
  it("caso real da tela: 2027-04-18 a 2026-04-26 vira 2027-04-26", () => {
    const r = sanitizeTripRange("2027-04-18", "2026-04-26");
    expect(r.end).toBe("2027-04-26");
    expect(r.adjusted).toBe(true);
  });

  it("descarta volta impossivel (muito antes da ida)", () => {
    const r = sanitizeTripRange("2027-04-28", "2026-01-02");
    expect(r.end).toBeNull();
  });

  it("nao mexe em periodo valido", () => {
    expect(sanitizeTripRange("2027-04-18", "2027-04-26")).toMatchObject({ adjusted: false, end: "2027-04-26" });
  });

  it("voos herdam datas do periodo e tratam voo noturno", () => {
    const { flights, warnings } = reconcileFlightDates(
      [
        { leg: "ida", departure_time: "22:30", arrival_time: "05:10" },
        { leg: "volta", departure_time: "17:46", arrival_time: "20:50" },
      ],
      { start: "2027-04-18", end: "2027-04-26" },
    );
    expect(flights[0].departure_date).toBe("2027-04-18");
    expect(flights[0].arrival_date).toBe("2027-04-19");
    expect(flights[1].departure_date).toBe("2027-04-26");
    expect(flights[1].arrival_date).toBe("2027-04-26");
    expect(warnings).toEqual([]);
  });

  it("sinaliza chegada antes da saida e volta antes da ida", () => {
    const { warnings } = reconcileFlightDates(
      [
        { leg: "ida", departure_date: "2027-04-20", arrival_date: "2027-04-19" },
        { leg: "volta", departure_date: "2027-04-10" },
      ],
      {},
    );
    expect(warnings.length).toBe(2);
  });
});

import { normalizeExtractedFlights } from "./trip-dates";

describe("normalizeExtractedFlights", () => {
  it("valida IATA, datas ISO reais e HH:MM; descarta trechos vazios", () => {
    const out = normalizeExtractedFlights([
      { leg: "ida", airline: "Copa", origin_iata: "gru", destination_iata: "CUN", departure_date: "2027-04-18", departure_time: "16:05", arrival_time: "25:00" },
      { leg: "volta", origin_iata: "CUN", destination_iata: "GRU", departure_date: "2027-02-31", arrival_time: "20:50" },
      {},
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ origin_iata: "GRU", departure_date: "2027-04-18", departure_time: "16:05", arrival_time: null });
    expect(out[1].departure_date).toBeNull();
    expect(out[1].arrival_time).toBe("20:50");
  });
  it("entrada invalida retorna lista vazia", () => {
    expect(normalizeExtractedFlights(null)).toEqual([]);
  });
});
