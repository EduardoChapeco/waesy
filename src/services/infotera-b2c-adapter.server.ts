/**
 * infotera-b2c-adapter.server.ts — Adapter server-side configurável para motor
 * Infotera B2C (tRPC streaming JSONL) observado no HAR `online.orinter.com.br.har`.
 *
 * REGRAS INEGOCIÁVEIS:
 * 1. Desativado por padrão (`enabled: false`) até autorização/configuração explícita do tenant.
 * 2. Nunca faz reserva nem cria cotação externa no InfoTravel quando o cliente pede reserva
 *    (regra Waesy-only: reserva/solicitação vai exclusivamente para o CRM/proposta do Waesy).
 * 3. Armazena apenas URLs externas HTTPS de fotos (zero download de binários no Storage).
 * 4. SSRF guard: aceita exclusivamente HTTPS em hosts da allowlist configurada.
 * 5. Sem fallback de preço inventado: falhas retornam erro honesto e tipado.
 */

import { z } from "zod";
import {
  deduplicateGlobalHotel,
  deduplicateGlobalService,
  deduplicateImageUrls,
  type ExistingGlobalHotelRecord,
  type ExistingGlobalServiceRecord,
  type GlobalHotelCandidate,
  type GlobalServiceCandidate,
  type GlobalServiceKind,
} from "@/lib/travel/global-catalog-dedup";

export const InfoteraB2cAdapterConfigSchema = z.object({
  enabled: z.boolean().default(false),
  providerCode: z.string().trim().min(2).max(60).default("infotera_orinter"),
  baseUrl: z.string().url().optional(),
  agencyId: z.string().trim().min(1).max(80).optional(),
  allowedHosts: z.array(z.string().trim().min(3).max(120)).default([]),
  searchCacheTtlMs: z.number().int().min(30_000).max(10 * 60_000).default(180_000),
  staticHotelCacheTtlMs: z.number().int().min(60_000).max(48 * 3_600_000).default(24 * 3_600_000),
  timeoutMs: z.number().int().min(1_000).max(30_000).default(12_000),
});

export type InfoteraB2cAdapterConfig = z.infer<typeof InfoteraB2cAdapterConfigSchema>;

export interface InfoteraNormalizedRoomRate {
  roomKey: string;
  roomCode: string;
  roomName: string;
  boardName: string;
  priceCents: number;
  priceNetCents: number | null;
  commissionPercent: number | null;
  commissionAmountCents: number | null;
  currency: string;
  refundable: boolean;
  immediateFine: boolean;
  penalties: Array<{ name: string; from?: string | null; description?: string | null; amountCents?: number | null }>;
}

export interface InfoteraNormalizedHotelOffer {
  provider: string;
  checkIn: string;
  checkOut: string;
  hotel: GlobalHotelCandidate;
  lowestFareCents: number;
  currency: string;
  rooms: InfoteraNormalizedRoomRate[];
}

export interface InfoteraNormalizedFlightOffer {
  provider: string;
  directPaymentCia: boolean;
  routes: Array<{
    numberRoute: number;
    airline?: string | null;
    flightNumber?: string | null;
    origin?: string | null;
    destination?: string | null;
    departure?: string | null;
    arrival?: string | null;
    duration?: string | null;
    stopsCount: number;
    available: boolean;
  }>;
}

export interface InfoteraParsedAvailability {
  hotels: InfoteraNormalizedHotelOffer[];
  flights: InfoteraNormalizedFlightOffer[];
  services: GlobalServiceCandidate[];
  totalCount: number;
  totalFiltered: number;
  nextCursor: number | null;
  expirationDate: string | null;
  source: "infotera_b2c";
}

function toCents(amount: unknown): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

/**
 * Valida a URL do motor contra protocolo HTTPS, credenciais embutidas, IPs privados e allowlist explícita.
 */
export function assertSafeInfoteraBaseUrl(
  rawUrl: string,
  allowedHosts: string[],
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("INFOTERA_INVALID_BASE_URL: URL base do fornecedor inválida.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("INFOTERA_SSRF_BLOCKED: Somente HTTPS é permitido para motores de fornecedores.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("INFOTERA_SSRF_BLOCKED: Credenciais na URL não são permitidas.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error(`INFOTERA_SSRF_BLOCKED: Host privado ou loopback bloqueado (${host}).`);
  }
  const normalizedAllow = allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (normalizedAllow.length === 0 || !normalizedAllow.includes(host)) {
    throw new Error(`INFOTERA_HOST_NOT_ALLOWED: Host "${host}" não está na allowlist autorizada.`);
  }
  return parsed;
}

/**
 * Faz parse seguro de respostas tRPC em streaming JSONL (formato exato do HAR Infotera/Orinter).
 */
export function parseInfoteraTrpcJsonlStream(rawText: string): Array<Record<string, any>> {
  const payloads: Array<Record<string, any>> = [];
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return payloads;

  // Suporta tanto JSON único quanto JSONL linha-a-linha (streaming tRPC v11)
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    let parsed: any;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const candidate = parsed?.json?.[2]?.[0]?.[0] ?? parsed?.result?.data?.json ?? parsed?.result?.data ?? null;
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const keys = Object.keys(candidate);
    // Ignora linhas de envelope/ponteiro do streaming tRPC (ex.: {"result":0} ou {"data":0})
    const isTrpcPointer =
      keys.length === 1 &&
      (keys[0] === "result" || keys[0] === "data") &&
      typeof candidate[keys[0]] === "number";
    if (isTrpcPointer) continue;
    payloads.push(candidate as Record<string, any>);
  }
  return payloads;
}

function normalizeHotelAvailabilityEntry(
  rawEntry: Record<string, any>,
  providerCode: string,
): InfoteraNormalizedHotelOffer | null {
  const h = rawEntry?.hotel;
  if (!h || typeof h !== "object" || !String(h.name || "").trim()) return null;

  const externalCode = String(h.externalCode ?? h.id ?? "").trim();
  if (!externalCode) return null;

  const imageVariants = Array.isArray(h.images)
    ? h.images.map((img: any) => ({
        large: typeof img?.large === "string" ? img.large : null,
        medium: typeof img?.medium === "string" ? img.medium : null,
        small: typeof img?.small === "string" ? img.small : null,
      }))
    : [];

  const facilities: string[] = [];
  if (Array.isArray(h.facilities)) {
    for (const group of h.facilities) {
      if (Array.isArray(group?.items)) {
        for (const item of group.items) {
          if (item?.name) facilities.push(String(item.name).trim());
        }
      }
    }
  }

  const descriptions = Array.isArray(h.descriptions)
    ? h.descriptions
        .filter((d: any) => d?.description)
        .map((d: any) => ({
          type: String(d.type || "general"),
          description: String(d.description).trim(),
        }))
    : [];

  const ratingObj = Array.isArray(h.ratings) ? h.ratings[0] : null;
  const hotelCandidate: GlobalHotelCandidate = {
    provider: providerCode,
    externalCode,
    giataCode: typeof h.giataCode === "number" && h.giataCode > 0 ? h.giataCode : null,
    name: String(h.name).trim(),
    city: String(h.address?.city?.name || "").trim(),
    country: String(h.address?.city?.country?.code || "BR").trim(),
    address: h.address?.address ? String(h.address.address).trim() : null,
    stars: typeof h.stars === "number" && h.stars >= 1 && h.stars <= 5 ? Math.round(h.stars) : null,
    latitude:
      typeof h.address?.coordinates?.latitude === "number" ? h.address.coordinates.latitude : null,
    longitude:
      typeof h.address?.coordinates?.longitude === "number" ? h.address.coordinates.longitude : null,
    propertyType: h.propertyType ? String(h.propertyType).trim() : null,
    imageVariants,
    imageUrls: deduplicateImageUrls(imageVariants),
    facilities,
    descriptions,
    ratingScore: typeof ratingObj?.score === "number" ? ratingObj.score : null,
    ratingCount: typeof ratingObj?.reviewCount === "number" ? ratingObj.reviewCount : null,
    ratingSource: ratingObj?.source ? String(ratingObj.source) : null,
  };

  const rooms: InfoteraNormalizedRoomRate[] = [];
  const roomGroups = Array.isArray(rawEntry.roomGroups) ? rawEntry.roomGroups : [];
  for (const grp of roomGroups) {
    const grpRooms = Array.isArray(grp?.rooms) ? grp.rooms : [];
    for (const rm of grpRooms) {
      const primaryFare = Array.isArray(rm?.fares) ? rm.fares[0] : null;
      const priceCents = toCents(primaryFare?.price?.amount);
      const cancel = rm?.cancellationPolicies || {};
      rooms.push({
        roomKey: String(rm?.key || ""),
        roomCode: String(rm?.roomType?.code || ""),
        roomName: String(rm?.roomType?.name || "Acomodação").trim(),
        boardName: String(rm?.boardType?.name || "").trim(),
        priceCents,
        priceNetCents: primaryFare?.priceNet?.amount ? toCents(primaryFare.priceNet.amount) : null,
        commissionPercent:
          typeof primaryFare?.comissionPayable?.percent === "number"
            ? primaryFare.comissionPayable.percent
            : null,
        commissionAmountCents: primaryFare?.comissionPayable?.amount
          ? toCents(primaryFare.comissionPayable.amount)
          : null,
        currency: String(primaryFare?.price?.currency || "BRL"),
        refundable: Boolean(cancel.refundable),
        immediateFine: Boolean(cancel.immediateFine),
        penalties: Array.isArray(cancel.penalties)
          ? cancel.penalties.map((p: any) => ({
              name: String(p?.name || "Penalidade"),
              from: p?.from || null,
              description: p?.description || null,
              amountCents: p?.price?.amount ? toCents(p.price.amount) : null,
            }))
          : [],
      });
    }
  }

  const lowestFareAmount = rawEntry?.lowestFare?.fares?.[0]?.price?.amount;
  const lowestFareCents =
    toCents(lowestFareAmount) ||
    rooms.reduce((min, r) => (r.priceCents > 0 && (min === 0 || r.priceCents < min) ? r.priceCents : min), 0);

  return {
    provider: String(rawEntry.provider || providerCode),
    checkIn: String(rawEntry.checkIn || ""),
    checkOut: String(rawEntry.checkOut || ""),
    hotel: hotelCandidate,
    lowestFareCents,
    currency: String(rawEntry?.lowestFare?.fares?.[0]?.price?.currency || "BRL"),
    rooms,
  };
}

function normalizeServiceList(
  rawList: unknown,
  serviceKind: GlobalServiceKind,
  providerCode: string,
  fallbackCity: string,
): GlobalServiceCandidate[] {
  if (!Array.isArray(rawList)) return [];
  const out: GlobalServiceCandidate[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, any>;
    const name = String(obj.name || obj.title || obj.service?.name || "").trim();
    const externalCode = String(obj.externalCode ?? obj.code ?? obj.id ?? "").trim();
    if (!name || !externalCode) continue;
    const imgCandidates: string[] = [];
    if (Array.isArray(obj.images)) {
      for (const im of obj.images) {
        if (typeof im === "string") imgCandidates.push(im);
        else if (im?.large || im?.medium || im?.small) {
          imgCandidates.push(String(im.large || im.medium || im.small));
        }
      }
    }
    out.push({
      provider: providerCode,
      externalCode,
      serviceKind,
      name,
      city: String(obj.city || obj.destination?.name || fallbackCity || "").trim(),
      description: obj.description ? String(obj.description).trim() : null,
      imageUrls: deduplicateImageUrls([], imgCandidates),
      metadata: {
        priceCents: toCents(obj.price?.amount ?? obj.lowestFare?.price?.amount),
      },
    });
  }
  return out;
}

/**
 * Normaliza chunks tRPC JSONL de disponibilidade em DTOs canônicos Waesy.
 */
export function normalizeInfoteraAvailabilityPayloads(
  payloads: Array<Record<string, any>>,
  options?: { providerCode?: string; fallbackCity?: string },
): InfoteraParsedAvailability {
  const providerCode = options?.providerCode || "infotera_orinter";
  const fallbackCity = options?.fallbackCity || "";
  const hotels: InfoteraNormalizedHotelOffer[] = [];
  const flights: InfoteraNormalizedFlightOffer[] = [];
  const services: GlobalServiceCandidate[] = [];
  let totalCount = 0;
  let totalFiltered = 0;
  let nextCursor: number | null = null;
  let expirationDate: string | null = null;

  for (const payload of payloads) {
    const pkg = payload?.package;
    if (!pkg || typeof pkg !== "object") continue;

    if (typeof pkg.totalCount === "number") totalCount = pkg.totalCount;
    if (typeof pkg.totalFiltered === "number") totalFiltered = pkg.totalFiltered;
    if (typeof pkg.nextCursor === "number") nextCursor = pkg.nextCursor;
    if (typeof pkg.expirationDate === "string") expirationDate = pkg.expirationDate;

    const avails = Array.isArray(pkg.packageAvails) ? pkg.packageAvails : [];
    for (const avail of avails) {
      const hotelAvails = Array.isArray(avail?.hotel?.hotelAvail) ? avail.hotel.hotelAvail : [];
      for (const hEntry of hotelAvails) {
        const normalized = normalizeHotelAvailabilityEntry(hEntry, providerCode);
        if (normalized) hotels.push(normalized);
      }

      const flightAvails = Array.isArray(avail?.flight?.flightAvail) ? avail.flight.flightAvail : [];
      for (const fEntry of flightAvails) {
        const rawRoutes = Array.isArray(fEntry?.routes) ? fEntry.routes : [];
        flights.push({
          provider: String(fEntry?.provider || providerCode),
          directPaymentCia: Boolean(fEntry?.directPaymentCia),
          routes: rawRoutes.map((rt: any) => {
            const firstFlight = Array.isArray(rt?.flights) ? rt.flights[0] : null;
            return {
              numberRoute: Number(rt?.numberRoute || 0),
              airline: firstFlight?.airline?.name || firstFlight?.airline?.code || null,
              flightNumber: firstFlight?.number || null,
              origin: firstFlight?.origin?.iata || firstFlight?.origin?.name || null,
              destination: firstFlight?.destination?.iata || firstFlight?.destination?.name || null,
              departure: firstFlight?.departure || null,
              arrival: firstFlight?.arrival || null,
              duration: firstFlight?.duration || null,
              stopsCount: Number(firstFlight?.stopsCount || 0),
              available: Boolean(firstFlight?.available ?? true),
            };
          }),
        });
      }

      services.push(...normalizeServiceList(avail?.ticket, "ticket", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.tour, "tour", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.transfer, "transfer", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.insurance, "insurance", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.experience, "experience", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.chip, "chip", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.servicePackage, "service_package", providerCode, fallbackCity));
      services.push(...normalizeServiceList(avail?.serviceOther, "service_other", providerCode, fallbackCity));
    }
  }

  return {
    hotels,
    flights,
    services,
    totalCount,
    totalFiltered,
    nextCursor,
    expirationDate,
    source: "infotera_b2c",
  };
}

/**
 * Planeja (e opcionalmente persiste) a mineração deduplicada no catálogo global
 * (`global_hotels` + `global_travel_services`) usando apenas URLs externas HTTPS.
 */
export function planCatalogMiningBatch(params: {
  availability: InfoteraParsedAvailability;
  existingHotels: ExistingGlobalHotelRecord[];
  existingServices: ExistingGlobalServiceRecord[];
}) {
  const hotelPlans = params.availability.hotels.map((offer) =>
    deduplicateGlobalHotel(offer.hotel, params.existingHotels),
  );
  const servicePlans = params.availability.services.map((svc) =>
    deduplicateGlobalService(svc, params.existingServices),
  );

  const createdHotels = hotelPlans.filter((p) => p.action === "create").length;
  const mergedHotels = hotelPlans.filter((p) => p.action === "merge").length;
  const createdServices = servicePlans.filter((p) => p.action === "create").length;
  const mergedServices = servicePlans.filter((p) => p.action === "merge").length;
  const mediaUrlsIndexed =
    hotelPlans.reduce((sum, p) => sum + p.mergedImageUrls.length, 0) +
    servicePlans.reduce((sum, p) => sum + p.mergedImageUrls.length, 0);

  return {
    hotelPlans,
    servicePlans,
    summary: {
      itemsScanned: hotelPlans.length + servicePlans.length,
      itemsCreated: createdHotels + createdServices,
      itemsMerged: mergedHotels + mergedServices,
      mediaUrlsIndexed,
      binaryDownloads: 0, // Garantia explícita: somente URLs externas
    },
  };
}

/**
 * Guard fail-closed para chamada ao vivo do motor Infotera B2C.
 * Bloqueia execução quando `enabled !== true`, sem `baseUrl` ou host fora da allowlist.
 */
export function assertInfoteraLiveSearchReady(config: InfoteraB2cAdapterConfig): URL {
  if (!config.enabled) {
    throw new Error(
      "INFOTERA_ADAPTER_DISABLED: Adapter Infotera B2C desativado por padrão. Confirme autorização do fornecedor e ative explicitamente nas configurações.",
    );
  }
  if (!config.baseUrl) {
    throw new Error("INFOTERA_MISSING_BASE_URL: Configure a URL HTTPS oficial/autorizada do motor.");
  }
  return assertSafeInfoteraBaseUrl(config.baseUrl, config.allowedHosts);
}

export const InfoteraLocationRefSchema = z.object({
  iata: z.string().trim().min(2).max(10),
  id: z.number().int().positive(),
  type: z.enum(["A", "C", "H"]).default("A"),
  name: z.string().trim().max(120).optional(),
});

export const InfoteraAvailabilityQuerySchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  origin: InfoteraLocationRefSchema,
  destination: InfoteraLocationRefSchema,
  occupancy: z.string().trim().min(1).max(40).default("2"),
  packageType: z.enum(["dynamic", "allotment", "hotel_only"]).default("dynamic"),
  limit: z.number().int().min(1).max(50).default(21),
  cursor: z.number().int().min(0).default(0),
});

export type InfoteraAvailabilityQuery = z.infer<typeof InfoteraAvailabilityQuerySchema>;

export interface BuiltInfoteraRequest {
  url: string;
  method: "GET";
  headers: Record<string, string>;
}

/**
 * Monta a requisição GET tRPC v11 (`main.getPackagesAvailabilityInfinite`) no formato
 * exato observado no HAR TravelMenu/Infotera — sem hardcodar `agencyId` ou chaves.
 */
export function buildInfoteraAvailabilityRequest(
  config: InfoteraB2cAdapterConfig,
  rawQuery: InfoteraAvailabilityQuery,
): BuiltInfoteraRequest {
  const baseUrl = assertInfoteraLiveSearchReady(config);
  const query = InfoteraAvailabilityQuerySchema.parse(rawQuery);
  const originRoot = `${baseUrl.protocol}//${baseUrl.host}`;

  const emptyFilters = {
    minPrice: null,
    maxPrice: null,
    starRating: [],
    minRating: null,
    searchQuery: null,
    refundableOnly: null,
    discountOnly: null,
    highlights: [],
    regions: [],
  };

  const payload = {
    "0": {
      json: {
        start: query.start,
        end: query.end,
        origin: { iata: query.origin.iata, id: query.origin.id, type: query.origin.type },
        destination: {
          iata: query.destination.iata,
          id: query.destination.id,
          type: query.destination.type,
        },
        occupancy: query.occupancy,
        packageType: query.packageType,
        availType: {
          flight: null,
          hotel: {
            filters: {
              ...emptyFilters,
              diets: [],
              hotelId: null,
              propertyTypes: [],
              bedrooms: [],
              bathrooms: [],
              cancellationPolicies: [],
            },
            orderBy: "RECOMMENDED",
          },
        },
        limit: query.limit,
        bannerIdHotel: null,
        baggage: null,
        packageId: null,
        keyDetail: null,
        coupon: null,
        orderBy: "RECOMMENDED",
        filters: { ...emptyFilters, diet: [] },
        destinationDiff: null,
        enablePagination: true,
        cursor: query.cursor,
        direction: "forward",
      },
    },
  };

  const apiUrl = new URL(`${originRoot}/b2c/api/trpc/main.getPackagesAvailabilityInfinite`);
  apiUrl.searchParams.set("batch", "1");
  apiUrl.searchParams.set("input", JSON.stringify(payload));

  const clientUrl = new URL(`${originRoot}/b2c/pt/search/packages/dynamic/hotels`);
  if (config.agencyId) clientUrl.searchParams.set("agencyId", config.agencyId);
  clientUrl.searchParams.set("originIata", query.origin.iata);
  clientUrl.searchParams.set("destinyIata", query.destination.iata);
  clientUrl.searchParams.set("goingDate", query.start);
  clientUrl.searchParams.set("returnDate", query.end);
  clientUrl.searchParams.set("occupancy", query.occupancy);

  return {
    url: apiUrl.toString(),
    method: "GET",
    headers: {
      accept: "*/*",
      "accept-language": "pt-BR,pt;q=0.9",
      "x-trpc-source": "nextjs-react",
      "x-trpc-client-url": clientUrl.toString(),
    },
  };
}

/**
 * Monta a requisição de resolução de IATA/cidade para IDs numéricos (`main.getAirportSuggestions`).
 */
export function buildInfoteraAirportSuggestionsRequest(
  config: InfoteraB2cAdapterConfig,
  searchText: string,
  locale = "pt",
): BuiltInfoteraRequest {
  const baseUrl = assertInfoteraLiveSearchReady(config);
  const cleanSearch = String(searchText || "").trim().slice(0, 80);
  if (!cleanSearch) {
    throw new Error("INFOTERA_INVALID_SEARCH: Texto de busca de aeroporto/cidade obrigatório.");
  }
  const apiUrl = new URL(`${baseUrl.protocol}//${baseUrl.host}/b2c/api/trpc/main.getAirportSuggestions`);
  apiUrl.searchParams.set("batch", "1");
  apiUrl.searchParams.set(
    "input",
    JSON.stringify({ "0": { json: { destiny: cleanSearch, locale } } }),
  );
  return {
    url: apiUrl.toString(),
    method: "GET",
    headers: {
      accept: "*/*",
      "accept-language": "pt-BR,pt;q=0.9",
      "x-trpc-source": "nextjs-react",
    },
  };
}

const searchResponseCache = new Map<
  string,
  { expiresAt: number; availability: InfoteraParsedAvailability }
>();

export function clearInfoteraSearchCacheForTests(): void {
  searchResponseCache.clear();
}

export interface FetchInfoteraPageResult {
  availability: InfoteraParsedAvailability;
  rawStatus: number;
  fromCache: boolean;
  nextCursor: number | null;
}

/**
 * Executa uma página de busca server-side com:
 * - Fail-closed (`enabled: true` + `allowedHosts` obrigatório)
 * - `redirect: "manual"` (bloqueia redirects SSRF)
 * - Timeout via `AbortController`
 * - Limite de tamanho da resposta (`maxResponseBytes`)
 * - Cache curto em memória (`searchCacheTtlMs`)
 * - Zero preço inventado em falha HTTP
 */
export async function fetchInfoteraAvailabilityPage(
  config: InfoteraB2cAdapterConfig,
  query: InfoteraAvailabilityQuery,
  options?: {
    fetchImpl?: typeof fetch;
    maxResponseBytes?: number;
    bypassCache?: boolean;
    nowMs?: number;
  },
): Promise<FetchInfoteraPageResult> {
  const req = buildInfoteraAvailabilityRequest(config, query);
  const now = options?.nowMs ?? Date.now();
  const hasAgencyScope = Boolean(config.agencyId && String(config.agencyId).trim());
  const cacheKey = hasAgencyScope ? `${config.agencyId}::${req.url}` : "";

  if (hasAgencyScope && !options?.bypassCache) {
    const cached = searchResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return {
        availability: cached.availability,
        rawStatus: 200,
        fromCache: true,
        nextCursor: cached.availability.nextCursor,
      };
    }
  }

  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const maxBytes = options?.maxResponseBytes ?? 5_000_000;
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
      throw new Error(`INFOTERA_TIMEOUT: Tempo limite de ${config.timeoutMs}ms excedido.`);
    }
    throw new Error(`INFOTERA_NETWORK_ERROR: ${err?.message || "Falha de conexão."}`);
  } finally {
    clearTimeout(timer);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new Error(`INFOTERA_REDIRECT_BLOCKED: Redirect HTTP ${response.status} recusado por segurança.`);
  }
  if (!response.ok) {
    throw new Error(`INFOTERA_HTTP_ERROR: Fornecedor retornou HTTP ${response.status}.`);
  }

  const text = await response.text();
  if (text.length > maxBytes) {
    throw new Error(
      `INFOTERA_RESPONSE_TOO_LARGE: Resposta (${text.length} bytes) excede limite de ${maxBytes} bytes.`,
    );
  }

  const payloads = parseInfoteraTrpcJsonlStream(text);
  const availability = normalizeInfoteraAvailabilityPayloads(payloads, {
    providerCode: config.providerCode,
    fallbackCity: query.destination.name || query.destination.iata,
  });

  if (hasAgencyScope) {
    searchResponseCache.set(cacheKey, {
      expiresAt: now + config.searchCacheTtlMs,
      availability,
    });
  }

  return {
    availability,
    rawStatus: response.status,
    fromCache: false,
    nextCursor: availability.nextCursor,
  };
}

export type InfoteraStreamEvent =
  | { type: "stream_started"; atMs: number }
  | {
      type: "offer_batch";
      atMs: number;
      sequence: number;
      hotels: InfoteraNormalizedHotelOffer[];
      flights: InfoteraNormalizedFlightOffer[];
      services: GlobalServiceCandidate[];
    }
  | { type: "frame_error"; atMs: number; reason: string }
  | {
      type: "stream_completed";
      atMs: number;
      totalHotels: number;
      totalFlights: number;
      totalServices: number;
      partial: boolean;
      nextCursor: number | null;
    };

/**
 * Streaming REAL incremental via `ReadableStream` + `TextDecoder({ stream: true })`.
 * - Nunca chama `response.text()` / `response.json()` no caminho de streaming.
 * - Trata UTF-8 multi-byte partido entre chunks, CRLF, múltiplas linhas por chunk e buffer limitado.
 * - Emite cada lote válido assim que a linha JSONL completa chega no wire (`t1 <= t2 <= t4 < t6`).
 */
export async function* streamInfoteraAvailabilityOffers(
  config: InfoteraB2cAdapterConfig,
  query: InfoteraAvailabilityQuery,
  options?: {
    fetchImpl?: typeof fetch;
    maxLineBytes?: number;
    maxTotalBytes?: number;
    signal?: AbortSignal;
  },
): AsyncGenerator<InfoteraStreamEvent> {
  const req = buildInfoteraAvailabilityRequest(config, query);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const maxLineBytes = options?.maxLineBytes ?? 2 * 1024 * 1024;
  const maxTotalBytes = options?.maxTotalBytes ?? 16 * 1024 * 1024;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener("abort", onExternalAbort, { once: true });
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
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
    if (err?.name === "AbortError") {
      throw new Error(`INFOTERA_TIMEOUT: Tempo limite de ${config.timeoutMs}ms excedido.`);
    }
    throw new Error(`INFOTERA_NETWORK_ERROR: ${err?.message || "Falha de conexão."}`);
  }

  if (response.status >= 300 && response.status < 400) {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
    throw new Error(`INFOTERA_REDIRECT_BLOCKED: Redirect HTTP ${response.status} recusado.`);
  }
  if (!response.ok || !response.body) {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
    throw new Error(`INFOTERA_HTTP_ERROR: Fornecedor retornou HTTP ${response.status}.`);
  }

  yield { type: "stream_started", atMs: performance.now() };

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let remainder = "";
  let totalBytes = 0;
  let sequence = 0;
  let totalHotels = 0;
  let totalFlights = 0;
  let totalServices = 0;
  let partial = false;
  let nextCursor: number | null = null;

  const processLine = (line: string): InfoteraStreamEvent | null => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    if (trimmed.length > maxLineBytes) {
      partial = true;
      return { type: "frame_error", atMs: performance.now(), reason: "line_too_large" };
    }
    const payloads = parseInfoteraTrpcJsonlStream(trimmed);
    if (payloads.length === 0) return null;

    const batch = normalizeInfoteraAvailabilityPayloads(payloads, {
      providerCode: config.providerCode,
      fallbackCity: query.destination.name || query.destination.iata,
    });
    if (batch.nextCursor !== null) nextCursor = batch.nextCursor;
    if (batch.hotels.length === 0 && batch.flights.length === 0 && batch.services.length === 0) {
      return null;
    }

    sequence += 1;
    totalHotels += batch.hotels.length;
    totalFlights += batch.flights.length;
    totalServices += batch.services.length;
    return {
      type: "offer_batch",
      atMs: performance.now(),
      sequence,
      hotels: batch.hotels,
      flights: batch.flights,
      services: batch.services,
    };
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxTotalBytes) {
        partial = true;
        await reader.cancel();
        yield { type: "frame_error", atMs: performance.now(), reason: "stream_max_bytes_exceeded" };
        break;
      }
      remainder += decoder.decode(value, { stream: true });
      const lines = remainder.split(/\r?\n/);
      remainder = lines.pop() ?? "";
      for (const line of lines) {
        const evt = processLine(line);
        if (evt) yield evt;
      }
    }
    remainder += decoder.decode();
    if (remainder.trim()) {
      const evt = processLine(remainder);
      if (evt) yield evt;
    }
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onExternalAbort);
  }

  yield {
    type: "stream_completed",
    atMs: performance.now(),
    totalHotels,
    totalFlights,
    totalServices,
    partial,
    nextCursor,
  };
}
