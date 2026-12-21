/**
 * travelmenu-live-quote.server.ts — Orquestrador server-side ponta a ponta de cotação
 * via endpoints TravelMenu B2C (Infotera/Infotravel).
 *
 * Fluxo real:
 * 1. Lê config do tenant (`stores.settings.travelmenu_b2c`) ou env (`TRAVELMENU_*`).
 * 2. Resolve origem/destino -> ID numérico via `main.getAirportSuggestions` (cache 24h).
 * 3. Executa `fetchInfoteraAvailabilityPage` (`redirect: "manual"`, timeout, limite bytes, cache TTL).
 * 4. Hidrata ofertas com `global_hotels` (URL-only, sem baixar binários).
 * 5. Nunca faz reserva externa (regra Waesy-only).
 */

import {
  buildInfoteraAirportSuggestionsRequest,
  fetchInfoteraAvailabilityPage,
  InfoteraB2cAdapterConfigSchema,
  parseInfoteraTrpcJsonlStream,
  type InfoteraB2cAdapterConfig,
  type InfoteraNormalizedFlightOffer,
} from "@/services/infotera-b2c-adapter.server";
import {
  hydrateOfferWithGlobalCatalog,
  lookupGlobalCatalogForDestination,
  type HydratedTravelOffer,
} from "@/services/global-catalog-lookup.server";

export interface TravelMenuResolvedLocation {
  iata: string;
  id: number;
  type: "A" | "C" | "H";
  name: string;
}

export interface TravelMenuLiveQuoteInput {
  start: string;
  end: string;
  originText: string;
  destinationText: string;
  originRef?: TravelMenuResolvedLocation;
  destinationRef?: TravelMenuResolvedLocation;
  occupancy?: string;
  packageType?: "dynamic" | "allotment" | "hotel_only";
  limit?: number;
  cursor?: number;
  bypassCache?: boolean;
}

export interface TravelMenuLiveQuoteResult {
  source: "infotravel_travelmenu_b2c";
  origin: TravelMenuResolvedLocation;
  destination: TravelMenuResolvedLocation;
  hotels: HydratedTravelOffer[];
  flights: InfoteraNormalizedFlightOffer[];
  services: Array<{
    serviceKind: string;
    name: string;
    city: string;
    imageUrls: string[];
    externalCode: string;
    metadata?: Record<string, unknown>;
  }>;
  totalCount: number;
  nextCursor: number | null;
  expirationDate: string | null;
  fromCache: boolean;
  externalBookingAllowed: false;
}

const locationCache = new Map<string, { expiresAt: number; value: TravelMenuResolvedLocation }>();
const LOCATION_CACHE_TTL_MS = 24 * 3_600_000;

export function clearTravelMenuLocationCacheForTests(): void {
  locationCache.clear();
}

/**
 * Lê a configuração TravelMenu B2C do tenant (`stores.settings.travelmenu_b2c`),
 * com fallback opcional para variáveis de ambiente `TRAVELMENU_*`.
 * Permanece desativada (`enabled: false`) até configuração explícita.
 */
export async function resolveStoreTravelMenuConfig(
  db: any,
  storeId: string,
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): Promise<InfoteraB2cAdapterConfig> {
  let rawStoreCfg: Record<string, any> | null = null;
  if (db && storeId) {
    const { data: storeRow } = await db
      .from("stores")
      .select("settings")
      .eq("id", storeId)
      .maybeSingle();
    const candidate = (storeRow?.settings as any)?.travelmenu_b2c;
    if (candidate && typeof candidate === "object") {
      rawStoreCfg = candidate;
    }
  }

  if (rawStoreCfg) {
    return InfoteraB2cAdapterConfigSchema.parse(rawStoreCfg);
  }

  const envAllowed = String(env.TRAVELMENU_ALLOWED_HOSTS || "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);

  return InfoteraB2cAdapterConfigSchema.parse({
    enabled: env.TRAVELMENU_ENABLED === "true",
    providerCode: env.TRAVELMENU_PROVIDER_CODE || "infotravel_travelmenu",
    baseUrl: env.TRAVELMENU_BASE_URL || undefined,
    agencyId: env.TRAVELMENU_AGENCY_ID || undefined,
    allowedHosts: envAllowed,
  });
}

/**
 * Resolve uma string de cidade ou código IATA para o objeto `{ iata, id, type, name }`
 * exigido pelo `main.getPackagesAvailabilityInfinite`.
 */
export async function resolveTravelMenuLocationId(
  config: InfoteraB2cAdapterConfig,
  searchText: string,
  options?: { fetchImpl?: typeof fetch; nowMs?: number },
): Promise<TravelMenuResolvedLocation> {
  const cleanText = String(searchText || "").trim();
  const key = `${config.baseUrl || ""}::${cleanText.toLowerCase()}`;
  const now = options?.nowMs ?? Date.now();
  const cached = locationCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const req = buildInfoteraAirportSuggestionsRequest(config, cleanText);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(req.url, {
      method: req.method,
      headers: req.headers,
      redirect: "manual",
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(`INFOTERA_TIMEOUT: Tempo limite excedido ao resolver local "${cleanText}".`);
    }
    throw new Error(`INFOTERA_NETWORK_ERROR: ${err?.message || "Falha ao resolver local."}`);
  } finally {
    clearTimeout(timer);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new Error(`INFOTERA_REDIRECT_BLOCKED: Redirect HTTP ${response.status} recusado.`);
  }
  if (!response.ok) {
    throw new Error(`INFOTERA_HTTP_ERROR: HTTP ${response.status} ao buscar sugestões de local.`);
  }

  const rawText = await response.text();
  const payloads = parseInfoteraTrpcJsonlStream(rawText);

  let suggestions: any[] = [];
  for (const p of payloads) {
    if (Array.isArray(p)) {
      suggestions = p;
      break;
    }
    if (Array.isArray((p as any)?.suggestions)) {
      suggestions = (p as any).suggestions;
      break;
    }
    if (Array.isArray((p as any)?.data)) {
      suggestions = (p as any).data;
      break;
    }
    if (Array.isArray((p as any)?.items)) {
      suggestions = (p as any).items;
      break;
    }
  }
  // Suporta resposta batch array padrão tRPC: [{ result: { data: { json: [...] } } }]
  if (suggestions.length === 0) {
    try {
      const parsedRoot = JSON.parse(rawText);
      const first = Array.isArray(parsedRoot) ? parsedRoot[0] : parsedRoot;
      const arr = first?.result?.data?.json ?? first?.result?.data;
      if (Array.isArray(arr)) suggestions = arr;
    } catch {
      // ignora se for JSONL
    }
  }

  const match = suggestions.find((s) => Number(s?.id) > 0 && (s?.iata || s?.code));
  if (!match) {
    throw new Error(`INFOTERA_LOCATION_NOT_FOUND: Não foi possível resolver ID para "${cleanText}".`);
  }

  const resolvedType: "A" | "C" | "H" =
    match.type === "C" || match.type === "H" ? match.type : "A";

  const value: TravelMenuResolvedLocation = {
    iata: String(match.iata || match.code).trim().toUpperCase(),
    id: Number(match.id),
    type: resolvedType,
    name: String(match.name || match.label || cleanText).trim(),
  };
  locationCache.set(key, { expiresAt: now + LOCATION_CACHE_TTL_MS, value });
  return value;
}

/**
 * Executa cotação server-side completa no endpoint TravelMenu configurado e
 * hidrata as ofertas com os dados estáticos já presentes em `global_hotels`.
 */
export async function quoteTravelMenuLive(
  db: any,
  config: InfoteraB2cAdapterConfig,
  input: TravelMenuLiveQuoteInput,
  options?: { fetchImpl?: typeof fetch; nowMs?: number },
): Promise<TravelMenuLiveQuoteResult> {
  const origin =
    input.originRef ||
    (await resolveTravelMenuLocationId(config, input.originText, options));
  const destination =
    input.destinationRef ||
    (await resolveTravelMenuLocationId(config, input.destinationText, options));

  const page = await fetchInfoteraAvailabilityPage(
    config,
    {
      start: input.start,
      end: input.end,
      origin,
      destination,
      occupancy: input.occupancy || "2",
      packageType: input.packageType || "dynamic",
      limit: input.limit ?? 21,
      cursor: input.cursor ?? 0,
    },
    {
      fetchImpl: options?.fetchImpl,
      bypassCache: input.bypassCache,
      nowMs: options?.nowMs,
    },
  );

  // Busca dados estáticos já minerados no catálogo global (falha não-bloqueante)
  let catalogHotels: any[] = [];
  if (db) {
    try {
      const cat = await lookupGlobalCatalogForDestination(db, {
        city: destination.name || input.destinationText,
        limitHotels: 100,
        limitServices: 0,
      });
      catalogHotels = cat.hotels;
    } catch {
      catalogHotels = [];
    }
  }

  const hydratedHotels: HydratedTravelOffer[] = page.availability.hotels.map((offer) =>
    hydrateOfferWithGlobalCatalog(
      {
        provider: offer.provider,
        externalCode: offer.hotel.externalCode,
        giataCode: offer.hotel.giataCode,
        hotelName: offer.hotel.name,
        city: offer.hotel.city || destination.name,
        priceCents: offer.lowestFareCents,
        priceNetCents: offer.rooms[0]?.priceNetCents ?? null,
        currency: offer.currency,
        boardName: offer.rooms[0]?.boardName || null,
        checkIn: offer.checkIn,
        checkOut: offer.checkOut,
        fallbackImageUrls: offer.hotel.imageUrls,
      },
      catalogHotels,
    ),
  );

  return {
    source: "infotravel_travelmenu_b2c",
    origin,
    destination,
    hotels: hydratedHotels,
    flights: page.availability.flights,
    services: page.availability.services.map((s) => ({
      serviceKind: s.serviceKind,
      name: s.name,
      city: s.city,
      imageUrls: s.imageUrls || [],
      externalCode: s.externalCode,
      metadata: s.metadata,
    })),
    totalCount: page.availability.totalCount,
    nextCursor: page.nextCursor,
    expirationDate: page.availability.expirationDate,
    fromCache: page.fromCache,
    externalBookingAllowed: false,
  };
}
