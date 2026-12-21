/**
 * global-catalog-lookup.server.ts — Lookup híbrido (Catálogo Global URL-only + Preço Live).
 *
 * Permite manter hotéis, passeios e ingressos já deduplicados em `global_hotels` e
 * `global_travel_services` (apenas URLs HTTPS) e enriquecer cotações leves de preço
 * em tempo real sem reimportar descrições/fotos a cada consulta.
 */

import {
  deduplicateImageUrls,
  normalizeCatalogText,
  type GlobalServiceKind,
} from "@/lib/travel/global-catalog-dedup";

export interface GlobalCatalogHotelSummary {
  id: string;
  name: string;
  normalized_name: string;
  city: string;
  country?: string | null;
  giata_code?: number | null;
  external_refs?: Record<string, string> | null;
  stars?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  image_urls?: string[] | null;
  facilities_raw?: string[] | null;
  descriptions?: Array<{ type: string; description: string }> | null;
  rating_score?: number | null;
  rating_count?: number | null;
  rating_source?: string | null;
}

export interface LivePriceQuoteInput {
  provider: string;
  externalCode: string;
  giataCode?: number | null;
  hotelName: string;
  city: string;
  priceCents: number;
  priceNetCents?: number | null;
  currency?: string;
  boardName?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  fallbackImageUrls?: string[];
}

export interface HydratedTravelOffer {
  provider: string;
  externalCode: string;
  globalHotelId: string | null;
  hydratedFromGlobalCatalog: boolean;
  matchKey: "giata_code" | "external_ref" | "name_city" | "none";
  hotelName: string;
  city: string;
  stars: number | null;
  latitude: number | null;
  longitude: number | null;
  ratingScore: number | null;
  ratingCount: number | null;
  ratingSource: string | null;
  facilities: string[];
  descriptions: Array<{ type: string; description: string }>;
  imageUrls: string[];
  priceCents: number;
  priceNetCents: number | null;
  currency: string;
  boardName: string | null;
  checkIn: string | null;
  checkOut: string | null;
}

/**
 * Hidrata uma tarifa leve em tempo real usando o registro já minerado em `global_hotels`.
 * Se não houver match, preserva apenas os dados reais recebidos (sem inventar estrelas/fotos).
 */
export function hydrateOfferWithGlobalCatalog(
  liveOffer: LivePriceQuoteInput,
  catalogHotels: GlobalCatalogHotelSummary[],
): HydratedTravelOffer {
  const providerKey = normalizeCatalogText(liveOffer.provider).replace(/\s+/g, "_");
  const refKey = `${providerKey}:${String(liveOffer.externalCode).trim()}`;
  const normName = normalizeCatalogText(liveOffer.hotelName);
  const normCity = normalizeCatalogText(liveOffer.city);

  let matched: GlobalCatalogHotelSummary | undefined;
  let matchKey: HydratedTravelOffer["matchKey"] = "none";

  if (typeof liveOffer.giataCode === "number" && liveOffer.giataCode > 0) {
    matched = catalogHotels.find((h) => h.giata_code === liveOffer.giataCode);
    if (matched) matchKey = "giata_code";
  }
  if (!matched && liveOffer.externalCode) {
    matched = catalogHotels.find(
      (h) =>
        h.external_refs?.[refKey] === String(liveOffer.externalCode).trim() ||
        h.external_refs?.[providerKey] === String(liveOffer.externalCode).trim(),
    );
    if (matched) matchKey = "external_ref";
  }
  if (!matched && normName) {
    matched = catalogHotels.find(
      (h) =>
        normalizeCatalogText(h.normalized_name || h.name) === normName &&
        (!normCity || normalizeCatalogText(h.city) === normCity),
    );
    if (matched) matchKey = "name_city";
  }

  const safeImages = deduplicateImageUrls(
    [],
    liveOffer.fallbackImageUrls || [],
    matched?.image_urls || [],
  );

  return {
    provider: liveOffer.provider,
    externalCode: liveOffer.externalCode,
    globalHotelId: matched?.id || null,
    hydratedFromGlobalCatalog: Boolean(matched),
    matchKey,
    hotelName: matched?.name || liveOffer.hotelName,
    city: matched?.city || liveOffer.city,
    stars: matched?.stars ?? null,
    latitude: matched?.latitude ?? null,
    longitude: matched?.longitude ?? null,
    ratingScore: matched?.rating_score ?? null,
    ratingCount: matched?.rating_count ?? null,
    ratingSource: matched?.rating_source ?? null,
    facilities: Array.isArray(matched?.facilities_raw) ? matched.facilities_raw : [],
    descriptions: Array.isArray(matched?.descriptions) ? matched.descriptions : [],
    imageUrls: safeImages,
    priceCents: Math.max(0, Math.round(Number(liveOffer.priceCents) || 0)),
    priceNetCents:
      typeof liveOffer.priceNetCents === "number" && Number.isFinite(liveOffer.priceNetCents)
        ? Math.max(0, Math.round(liveOffer.priceNetCents))
        : null,
    currency: liveOffer.currency || "BRL",
    boardName: liveOffer.boardName || null,
    checkIn: liveOffer.checkIn || null,
    checkOut: liveOffer.checkOut || null,
  };
}

/**
 * Busca hotéis e serviços opcionais já indexados para um destino no catálogo global.
 */
export async function lookupGlobalCatalogForDestination(
  db: any,
  params: {
    city: string;
    serviceKinds?: GlobalServiceKind[];
    limitHotels?: number;
    limitServices?: number;
  },
): Promise<{
  hotels: GlobalCatalogHotelSummary[];
  services: Array<{
    id: string;
    service_kind: GlobalServiceKind;
    name: string;
    city: string;
    image_urls: string[];
    external_refs: Record<string, string>;
  }>;
}> {
  const safeCity = String(params.city || "").replace(/[\\%_,().*]/g, "").trim();
  if (!safeCity) return { hotels: [], services: [] };

  const hotelLimit = Math.max(1, Math.min(100, params.limitHotels ?? 40));
  const serviceLimit = Math.max(1, Math.min(100, params.limitServices ?? 40));

  const { data: hotels, error: hErr } = await db
    .from("global_hotels")
    .select(
      "id, name, normalized_name, city, country, giata_code, external_refs, stars, latitude, longitude, image_urls, facilities_raw, descriptions, rating_score, rating_count, rating_source",
    )
    .ilike("city", `%${safeCity}%`)
    .limit(hotelLimit);
  if (hErr) throw new Error(`Falha ao consultar global_hotels: ${hErr.message}`);

  let svcQuery = db
    .from("global_travel_services")
    .select("id, service_kind, name, city, image_urls, external_refs")
    .ilike("city", `%${safeCity}%`);
  if (Array.isArray(params.serviceKinds) && params.serviceKinds.length > 0) {
    svcQuery = svcQuery.in("service_kind", params.serviceKinds);
  }
  const { data: services, error: sErr } = await svcQuery.limit(serviceLimit);
  if (sErr) throw new Error(`Falha ao consultar global_travel_services: ${sErr.message}`);

  return {
    hotels: Array.isArray(hotels) ? hotels : [],
    services: Array.isArray(services) ? services : [],
  };
}
