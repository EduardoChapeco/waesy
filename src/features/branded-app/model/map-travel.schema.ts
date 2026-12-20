/**
 * map-travel.schema.ts — Contratos puros da Onda 10 (Turismo, Mapas, Mobilidade & Ranking).
 * Sem coordenadas/ETAs/CO2 inventados; lista acessível permanece funcional sem mapa.
 */

import { z } from "zod";

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Coordinates = z.infer<typeof CoordinatesSchema>;

export const MapResultDTOSchema = z.object({
  entityKind: z.enum(["store", "product", "tourism", "event", "classified", "service"]),
  entityId: z.string().min(1).max(120),
  title: z.string().min(1).max(140),
  coords: CoordinatesSchema.nullable(),
  precision: z.enum(["exact", "approximate", "city"]).default("approximate"),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  currency: z.string().length(3).default("BRL"),
  statusLabel: z.string().max(48).nullable().optional(),
  withinPolicy: z.boolean().nullable().optional(),
});
export type MapResultDTO = z.infer<typeof MapResultDTOSchema>;

export const RankingExplanationDTOSchema = z.object({
  badgeLabel: z.string().min(1).max(40),
  reason: z.string().min(1).max(200),
  criteriaApplied: z.array(z.string().max(64)).min(1).max(8),
  version: z.string().max(32).default("v1"),
});
export type RankingExplanationDTO = z.infer<typeof RankingExplanationDTOSchema>;

export const TravelQuoteInputSchema = z.object({
  mode: z.enum(["flight", "hotel", "package", "bus", "car"]),
  origin: z.string().max(80).optional(),
  destination: z.string().min(1).max(100),
  departureDate: z.string().min(8).max(32),
  returnDate: z.string().min(8).max(32).optional(),
  adults: z.number().int().min(1).max(9).default(1),
  children: z.number().int().min(0).max(6).default(0),
  currency: z.string().length(3).default("BRL"),
});
export type TravelQuoteInput = z.infer<typeof TravelQuoteInputSchema>;

export function filterResultsWithValidCoords(results: MapResultDTO[]): MapResultDTO[] {
  return results.filter(
    (r) =>
      r.coords !== null &&
      Number.isFinite(r.coords.lat) &&
      Number.isFinite(r.coords.lng) &&
      r.coords.lat >= -90 &&
      r.coords.lat <= 90 &&
      r.coords.lng >= -180 &&
      r.coords.lng <= 180,
  );
}
