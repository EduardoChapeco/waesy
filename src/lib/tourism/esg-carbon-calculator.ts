/**
 * esg-carbon-calculator.ts — DEFRA/ICAO-aligned Flight CO2 & Great Circle Calculator.
 *
 * Reuses `CURATED_AIRPORT_COORDINATES` and `normalizeIataCode` from
 * `flight-route-geometry.ts` (zero duplication of airport coordinates).
 */

import {
  CURATED_AIRPORT_COORDINATES,
  normalizeIataCode,
  type FlightCoordinatePoint,
} from "@/lib/tourism/flight-route-geometry";

export type FlightCabinClass = "economy" | "premium_economy" | "business" | "first";

export interface CarbonLegInput {
  originIata: string;
  destinationIata: string;
  cabin?: FlightCabinClass;
  passengers?: number;
}

export interface CarbonLegResult {
  originIata: string;
  destinationIata: string;
  distanceKm: number;
  haulBand: "short" | "medium" | "long" | "unknown";
  co2KgPerPassenger: number;
  totalCo2Kg: number;
  resolved: boolean;
}

export interface CarbonTripSummary {
  totalDistanceKm: number;
  totalCo2Kg: number;
  legs: CarbonLegResult[];
  unresolvedIatas: string[];
  /** Reference: ~21 kg CO2 absorbed per mature tree per year. */
  equivalentTreesPerYear: number;
}

const EARTH_RADIUS_KM = 6371.0088;

/** DEFRA kg CO2e per passenger-km including radiative forcing factor (rounded reference). */
const HAUL_FACTOR_KG_PER_KM = {
  short: 0.2549, // < 1500 km
  medium: 0.1557, // 1500 .. 3700 km
  long: 0.1956, // > 3700 km
};

const CABIN_MULTIPLIER: Record<FlightCabinClass, number> = {
  economy: 1.0,
  premium_economy: 1.35,
  business: 2.0,
  first: 2.8,
};

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Haversine Great Circle distance in kilometers between two coordinates. */
export function computeGreatCircleKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Number((EARTH_RADIUS_KM * c).toFixed(1));
}

export function calculateFlightLegCarbon(
  leg: CarbonLegInput,
  extraAirports?: Record<string, FlightCoordinatePoint>,
): CarbonLegResult {
  const originIata = normalizeIataCode(leg.originIata);
  const destinationIata = normalizeIataCode(leg.destinationIata);
  const pax = Math.max(1, Math.floor(leg.passengers ?? 1));
  const cabin: FlightCabinClass = leg.cabin ?? "economy";

  const lookup = (code: string): FlightCoordinatePoint | undefined =>
    extraAirports?.[code] ?? CURATED_AIRPORT_COORDINATES[code];

  const from = originIata ? lookup(originIata) : undefined;
  const to = destinationIata ? lookup(destinationIata) : undefined;

  if (!from || !to) {
    return {
      originIata,
      destinationIata,
      distanceKm: 0,
      haulBand: "unknown",
      co2KgPerPassenger: 0,
      totalCo2Kg: 0,
      resolved: false,
    };
  }

  const distanceKm = computeGreatCircleKm(from, to);
  const haulBand = distanceKm < 1500 ? "short" : distanceKm <= 3700 ? "medium" : "long";
  const factor = HAUL_FACTOR_KG_PER_KM[haulBand];
  const multiplier = CABIN_MULTIPLIER[cabin] ?? 1.0;

  const co2KgPerPassenger = Number((distanceKm * factor * multiplier).toFixed(2));
  const totalCo2Kg = Number((co2KgPerPassenger * pax).toFixed(2));

  return {
    originIata,
    destinationIata,
    distanceKm,
    haulBand,
    co2KgPerPassenger,
    totalCo2Kg,
    resolved: true,
  };
}

export function calculateTripCarbonSummary(
  legs: CarbonLegInput[],
  extraAirports?: Record<string, FlightCoordinatePoint>,
): CarbonTripSummary {
  const unresolvedSet = new Set<string>();
  const results = legs.map((leg) => {
    const r = calculateFlightLegCarbon(leg, extraAirports);
    if (!r.resolved) {
      if (leg.originIata && !extraAirports?.[normalizeIataCode(leg.originIata)] && !CURATED_AIRPORT_COORDINATES[normalizeIataCode(leg.originIata)]) {
        unresolvedSet.add(normalizeIataCode(leg.originIata) || leg.originIata);
      }
      if (leg.destinationIata && !extraAirports?.[normalizeIataCode(leg.destinationIata)] && !CURATED_AIRPORT_COORDINATES[normalizeIataCode(leg.destinationIata)]) {
        unresolvedSet.add(normalizeIataCode(leg.destinationIata) || leg.destinationIata);
      }
    }
    return r;
  });

  const totalDistanceKm = Number(
    results.reduce((acc, item) => acc + item.distanceKm, 0).toFixed(1),
  );
  const totalCo2Kg = Number(
    results.reduce((acc, item) => acc + item.totalCo2Kg, 0).toFixed(2),
  );
  const equivalentTreesPerYear = Number((totalCo2Kg / 21).toFixed(1));

  return {
    totalDistanceKm,
    totalCo2Kg,
    legs: results,
    unresolvedIatas: Array.from(unresolvedSet),
    equivalentTreesPerYear,
  };
}
