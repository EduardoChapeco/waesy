import { describe, expect, it } from "vitest";
import {
  appendTripVersionEntry,
  computeTripStructureDiff,
  mergeNonDestructiveCollection,
} from "./trip-version-telemetry";

describe("trip-version-telemetry", () => {
  it("detecta alterações granulares em voos, datas e visibilidade", () => {
    const before = {
      title: "Salvador em Família",
      travel_start_date: "2027-06-07",
      flights: [
        { origin_iata: "XAP", destination_iata: "GRU", flight_number: "3719", departure_time: "13:05", locator: "ABC123" },
      ],
    };
    const after = {
      title: "Salvador em Família",
      travel_start_date: "2027-06-08",
      flights: [
        { origin_iata: "XAP", destination_iata: "GRU", flight_number: "3721", departure_time: "14:10", locator: "XYZ789" },
      ],
    };

    const changes = computeTripStructureDiff(before, after);
    expect(changes.some((c) => c.field === "travel_start_date")).toBe(true);
    expect(changes.some((c) => c.field === "flights[0]" && c.after.includes("XYZ789"))).toBe(true);
  });

  it("anexa versão incremental em portal_content preservando outras chaves", () => {
    const updated = appendTripVersionEntry(
      { welcome_note: "Boa viagem", visibility: { show_flights: true } },
      {
        id: "evt-1",
        timestamp: "2026-12-20T15:00:00Z",
        actor_id: "user-1",
        actor_name: "Agente",
        source: "reaccommodation",
        summary: "Reacomodação aérea",
        changes: [],
      },
    );

    expect(updated.welcome_note).toBe("Boa viagem");
    expect(updated.version_history).toHaveLength(1);
    expect(updated.version_history[0].version).toBe(1);
  });

  it("mescla dados de API sem sobrescrever campos personalizados manuais", () => {
    const merged = mergeNonDestructiveCollection(
      [{ title: "City Tour", date: "2027-06-08", assigned_room_numbers: ["Quarto 1"], contact_phone: "71999990000" }],
      [{ title: "City Tour", date: "2027-06-08", meeting_point: "Lobby" }],
      (t) => `${t.title}::${t.date}`,
      ["assigned_room_numbers", "contact_phone"],
    );

    expect(merged[0].meeting_point).toBe("Lobby");
    expect(merged[0].assigned_room_numbers).toEqual(["Quarto 1"]);
    expect(merged[0].contact_phone).toBe("71999990000");
  });
});
