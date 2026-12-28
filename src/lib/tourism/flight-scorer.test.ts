import { describe, expect, it } from "vitest";
import { rankFlights } from "./flight-scorer";

describe("flight-scorer (rankFlights)", () => {
  it("returns empty array when no options are provided", () => {
    expect(rankFlights([])).toEqual([]);
  });

  it("ranks direct flight with baggage above risky short MIA connection", () => {
    const ranked = rankFlights(
      [
        {
          id: "risky-mia",
          priceCents: 310000,
          totalDurationMinutes: 890,
          stopsCount: 1,
          connectionAirports: ["MIA"],
          minLayoverMinutes: 65,
          checkedBagIncluded: false,
          departureHour: 2,
          policyCompliant: false,
        },
        {
          id: "direct-clean",
          priceCents: 345000,
          totalDurationMinutes: 540,
          stopsCount: 0,
          checkedBagIncluded: true,
          refundable: true,
          departureHour: 10,
          policyCompliant: true,
        },
      ],
      { profile: "family", requireCheckedBag: true, avoidRedEye: true },
    );

    expect(ranked[0].option.id).toBe("direct-clean");
    expect(ranked[0].recommended).toBe(true);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[1].warnings.some((w) => w.includes("MIA"))).toBe(true);
    expect(ranked[1].warnings.some((w) => w.includes("Fora da política"))).toBe(true);
  });

  it("penalizes explicitly avoided hubs", () => {
    const ranked = rankFlights(
      [
        {
          id: "via-pty",
          priceCents: 200000,
          totalDurationMinutes: 600,
          stopsCount: 1,
          connectionAirports: ["PTY"],
          minLayoverMinutes: 120,
        },
        {
          id: "via-gru",
          priceCents: 205000,
          totalDurationMinutes: 610,
          stopsCount: 1,
          connectionAirports: ["GRU"],
          minLayoverMinutes: 140,
        },
      ],
      { avoidHubs: ["PTY"] },
    );

    expect(ranked[0].option.id).toBe("via-gru");
    expect(ranked[1].warnings.some((w) => w.includes("evitado PTY"))).toBe(true);
  });

  it("favors lower price in budget profile when durations are comparable", () => {
    const ranked = rankFlights(
      [
        { id: "cheap", priceCents: 100000, totalDurationMinutes: 180, stopsCount: 0 },
        { id: "expensive", priceCents: 220000, totalDurationMinutes: 170, stopsCount: 0 },
      ],
      { profile: "budget" },
    );

    expect(ranked[0].option.id).toBe("cheap");
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(2);
  });
});
