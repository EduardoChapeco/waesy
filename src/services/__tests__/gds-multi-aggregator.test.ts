import { describe, expect, it } from "vitest";
import {
  aggregateMultiGdsFlights,
  deduplicateKeepingLowestPrice,
  type GdsSearchAdapter,
} from "../gds-multi-aggregator.server";

describe("gds-multi-aggregator.server", () => {
  it("deduplicates overlapping flights keeping lowest price across providers", () => {
    const deduped = deduplicateKeepingLowestPrice([
      {
        id: "info-1",
        provider: "infotravel",
        airlineCode: "LA",
        flightNumber: "LA3312",
        originIata: "XAP",
        destinationIata: "GRU",
        departureAt: "2027-02-10T08:00:00Z",
        arrivalAt: "2027-02-10T09:30:00Z",
        priceCents: 65000,
        totalDurationMinutes: 90,
        stopsCount: 0,
      },
      {
        id: "wooba-1",
        provider: "wooba",
        airlineCode: "LA",
        flightNumber: "LA3312",
        originIata: "XAP",
        destinationIata: "GRU",
        departureAt: "2027-02-10T08:00:00Z",
        arrivalAt: "2027-02-10T09:30:00Z",
        priceCents: 58900,
        totalDurationMinutes: 90,
        stopsCount: 0,
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0].provider).toBe("wooba");
    expect(deduped[0].priceCents).toBe(58900);
  });

  it("aggregates concurrently, skips unconfigured, isolates failures, enriches CO2 & policy", async () => {
    const adapters: GdsSearchAdapter[] = [
      {
        provider: "infotravel",
        isConfigured: async () => true,
        searchFlights: async () => [
          {
            id: "inf-ok",
            provider: "infotravel",
            airlineCode: "AD",
            flightNumber: "AD4010",
            originIata: "XAP",
            destinationIata: "GRU",
            departureAt: "2027-03-01T10:00:00Z",
            arrivalAt: "2027-03-01T11:30:00Z",
            priceCents: 72000,
            totalDurationMinutes: 90,
            stopsCount: 0,
            checkedBagIncluded: true,
          },
        ],
      },
      {
        provider: "wooba",
        isConfigured: async () => false,
        searchFlights: async () => [],
      },
      {
        provider: "amadeus",
        isConfigured: async () => true,
        searchFlights: async () => {
          throw new Error("timeout");
        },
      },
    ];

    const res = await aggregateMultiGdsFlights(
      {
        storeId: "store-1",
        originIata: "XAP",
        destinationIata: "GRU",
        departureDate: "2027-03-01",
        adults: 2,
        cabin: "economy",
        maxBudgetCents: 80000,
      },
      adapters,
    );

    expect(res.ranked).toHaveLength(1);
    expect(res.ranked[0].option.co2EmissionKg).toBeGreaterThan(300);
    expect(res.ranked[0].option.policyCompliant).toBe(true);
    expect(res.providerStatus.find((p) => p.provider === "wooba")?.status).toBe("skipped");
    expect(res.providerStatus.find((p) => p.provider === "amadeus")?.status).toBe("error");
  });
});
