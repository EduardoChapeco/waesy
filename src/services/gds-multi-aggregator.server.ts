/**
 * gds-multi-aggregator.server.ts — Parallel Multi-GDS Aggregator Engine.
 *
 * Preserves existing Infotravel connector intact and defines pluggable adapter
 * interfaces for Wooba, Amadeus, and SerpAPI (BYOK via secrets vault).
 * Performs parallel Promise.allSettled search, deduplicates by flight key keeping
 * lowest price, applies `calculateFlightLegCarbon` (ESG CO2), and ranks via `rankFlights`.
 */

import {
  calculateFlightLegCarbon,
  type FlightCabinClass,
} from "@/lib/tourism/esg-carbon-calculator";
import {
  rankFlights,
  type FlightScorePreferences,
  type RankedFlightOption,
} from "@/lib/tourism/flight-scorer";

export type GdsProviderKey = "infotravel" | "wooba" | "amadeus" | "serpapi";

export interface GdsFlightSearchQuery {
  storeId: string;
  originIata: string;
  destinationIata: string;
  departureDate: string;
  returnDate?: string;
  adults: number;
  cabin?: FlightCabinClass;
  maxBudgetCents?: number | null;
  preferences?: FlightScorePreferences;
}

export interface NormalizedGdsFlightOption {
  id: string;
  provider: GdsProviderKey;
  airlineCode: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureAt: string;
  arrivalAt: string;
  priceCents: number;
  totalDurationMinutes: number;
  stopsCount: number;
  connectionAirports?: string[];
  minLayoverMinutes?: number | null;
  checkedBagIncluded?: boolean;
  carryOnIncluded?: boolean;
  refundable?: boolean;
  co2EmissionKg?: number;
  distanceKm?: number;
  policyCompliant?: boolean;
  policyViolations?: string[];
}

export interface GdsSearchAdapter {
  provider: GdsProviderKey;
  isConfigured(storeId: string): Promise<boolean>;
  searchFlights(query: GdsFlightSearchQuery): Promise<NormalizedGdsFlightOption[]>;
}

function buildDedupeKey(opt: NormalizedGdsFlightOption): string {
  return [
    opt.airlineCode.toUpperCase(),
    opt.flightNumber.replace(/\s+/g, "").toUpperCase(),
    opt.originIata.toUpperCase(),
    opt.destinationIata.toUpperCase(),
    opt.departureAt.slice(0, 16),
  ].join("|");
}

export function deduplicateKeepingLowestPrice(
  options: NormalizedGdsFlightOption[],
): NormalizedGdsFlightOption[] {
  const bestByKey = new Map<string, NormalizedGdsFlightOption>();
  for (const opt of options) {
    const key = buildDedupeKey(opt);
    const existing = bestByKey.get(key);
    if (!existing || opt.priceCents < existing.priceCents) {
      bestByKey.set(key, opt);
    }
  }
  return Array.from(bestByKey.values());
}

/**
 * Executes all configured GDS adapters concurrently, deduplicates overlapping offers,
 * enriches with DEFRA/ICAO CO2 footprint & corporate policy check, and scores via `rankFlights`.
 */
export async function aggregateMultiGdsFlights(
  query: GdsFlightSearchQuery,
  adapters: GdsSearchAdapter[],
): Promise<{
  ranked: Array<RankedFlightOption<NormalizedGdsFlightOption>>;
  providerStatus: Array<{ provider: GdsProviderKey; status: "ok" | "skipped" | "error"; count: number; error?: string }>;
}> {
  const settled = await Promise.allSettled(
    adapters.map(async (adapter) => {
      const configured = await adapter.isConfigured(query.storeId);
      if (!configured) {
        return { provider: adapter.provider, status: "skipped" as const, items: [] as NormalizedGdsFlightOption[] };
      }
      const items = await adapter.searchFlights(query);
      return { provider: adapter.provider, status: "ok" as const, items };
    }),
  );

  const collected: NormalizedGdsFlightOption[] = [];
  const providerStatus: Array<{
    provider: GdsProviderKey;
    status: "ok" | "skipped" | "error";
    count: number;
    error?: string;
  }> = [];

  settled.forEach((result, idx) => {
    const provider = adapters[idx].provider;
    if (result.status === "fulfilled") {
      providerStatus.push({
        provider,
        status: result.value.status,
        count: result.value.items.length,
      });
      collected.push(...result.value.items);
    } else {
      providerStatus.push({
        provider,
        status: "error",
        count: 0,
        error: "Provedor temporariamente indisponível.",
      });
    }
  });

  const deduped = deduplicateKeepingLowestPrice(collected).map((item) => {
    const carbon = calculateFlightLegCarbon({
      originIata: item.originIata,
      destinationIata: item.destinationIata,
      cabin: query.cabin ?? "economy",
      passengers: Math.max(1, query.adults || 1),
    });

    const violations: string[] = [];
    if (query.maxBudgetCents && item.priceCents > query.maxBudgetCents) {
      violations.push(`Tarifa excede o teto da política corporativa.`);
    }

    const depHour = Number(item.departureAt.slice(11, 13));
    const arrHour = Number(item.arrivalAt.slice(11, 13));

    return {
      ...item,
      co2EmissionKg: carbon.resolved ? carbon.totalCo2Kg : undefined,
      distanceKm: carbon.resolved ? carbon.distanceKm : undefined,
      policyCompliant: query.maxBudgetCents ? violations.length === 0 : undefined,
      policyViolations: violations,
      departureHour: Number.isFinite(depHour) ? depHour : null,
      arrivalHour: Number.isFinite(arrHour) ? arrHour : null,
    };
  });

  const ranked = rankFlights(deduped, {
    ...query.preferences,
    maxPriceCents: query.maxBudgetCents ?? query.preferences?.maxPriceCents,
  });

  return { ranked, providerStatus };
}
