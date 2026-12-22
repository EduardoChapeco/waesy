import { describe, expect, it } from "vitest";
import {
  computeDurationBetweenText,
  groupConnectedFlights,
} from "./flight-connections";

describe("groupConnectedFlights & computeDurationBetweenText", () => {
  it("groups disconnected GOL XAP->GRU + GRU->SSA outbound and SSA->GRU + GRU->XAP return legs with auto-computed layover and total duration", () => {
    const rawFlights = [
      {
        airline: "GOL",
        flight_number: "G3-1291",
        origin_iata: "XAP",
        origin_city: "Chapecó",
        destination_iata: "GRU",
        destination_city: "São Paulo",
        departure_date: "2027-03-04",
        departure_time: "11:25",
        arrival_date: "2027-03-04",
        arrival_time: "13:10",
        aircraft: "Boeing 737 MAX 8",
      },
      {
        airline: "GOL",
        flight_number: "G3-1692",
        origin_iata: "GRU",
        origin_city: "São Paulo",
        destination_iata: "SSA",
        destination_city: "Salvador",
        departure_date: "2027-03-04",
        departure_time: "14:35",
        arrival_date: "2027-03-04",
        arrival_time: "16:55",
        aircraft: "Boeing 737-800",
      },
      {
        airline: "GOL",
        flight_number: "G3-1697",
        origin_iata: "SSA",
        origin_city: "Salvador",
        destination_iata: "GRU",
        destination_city: "São Paulo",
        departure_date: "2027-03-10",
        departure_time: "04:20",
        arrival_date: "2027-03-10",
        arrival_time: "06:50",
        aircraft: "Boeing 737 MAX 8",
      },
      {
        airline: "GOL",
        flight_number: "G3-1290",
        origin_iata: "GRU",
        origin_city: "São Paulo",
        destination_iata: "XAP",
        destination_city: "Chapecó",
        departure_date: "2027-03-10",
        departure_time: "09:00",
        arrival_date: "2027-03-10",
        arrival_time: "10:35",
        aircraft: "Boeing 737 MAX 8",
      },
    ];

    const grouped = groupConnectedFlights(rawFlights);
    expect(grouped).toHaveLength(2);

    const ida = grouped[0];
    expect(ida.direction).toBe("ida");
    expect(ida.origin_iata).toBe("XAP");
    expect(ida.destination_iata).toBe("SSA");
    expect(ida.stops_count).toBe(1);
    expect(ida.total_duration).toBe("5h 30min");
    expect(ida.connection_airports).toEqual(["GRU"]);
    expect(ida.legs).toHaveLength(2);
    expect(ida.legs[0].layover_duration_after).toBe("1h 25min");
    expect(ida.legs[0].layover_minutes_after).toBe(85);
    expect(ida.legs[0].aircraft_change_after).toBe(true);

    const volta = grouped[1];
    expect(volta.direction).toBe("volta");
    expect(volta.origin_iata).toBe("SSA");
    expect(volta.destination_iata).toBe("XAP");
    expect(volta.stops_count).toBe(1);
    expect(volta.total_duration).toBe("6h 15min");
    expect(volta.connection_airports).toEqual(["GRU"]);
    expect(volta.legs).toHaveLength(2);
    expect(volta.legs[0].layover_duration_after).toBe("2h 10min");
    expect(volta.legs[0].layover_minutes_after).toBe(130);
    expect(volta.legs[0].aircraft_change_after).toBe(true);
  });

  it("chains connecting outbound legs even when OCR wrongly tags leg 2 as volta", () => {
    const grouped = groupConnectedFlights([
      {
        direction: "ida",
        origin_iata: "XAP",
        destination_iata: "GRU",
        departure_date: "2027-03-04",
        departure_time: "11:25",
        arrival_date: "2027-03-04",
        arrival_time: "13:10",
        flight_number: "G3-1291",
      },
      {
        direction: "volta",
        origin_iata: "GRU",
        destination_iata: "SSA",
        departure_date: "2027-03-04",
        departure_time: "14:35",
        arrival_date: "2027-03-04",
        arrival_time: "16:55",
        flight_number: "G3-1692",
      },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].stops_count).toBe(1);
    expect(grouped[0].legs[0].layover_duration_after).toBe("1h 25min");
  });

  it("computes multi-day durations accurately", () => {
    expect(
      computeDurationBetweenText("2027-03-04", "23:10", "2027-03-05", "01:30"),
    ).toBe("2h 20min");
  });
});
