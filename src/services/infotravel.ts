import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  clearNodeFallbackInflightMap,
  getRequestScopedInflightMap,
} from "@/lib/request-inflight";
import { type Hotel, type Flight } from "@/services/proposals";
import {
  searchWoobaFlights,
  searchWoobaBusRoutes,
  searchWoobaCars,
} from "@/services/travel-wooba-connector.service";
import {
  createCanonicalQuoteSession,
  finalizeCanonicalQuoteSession,
  persistCanonicalOfferSnapshots,
  recordCanonicalProviderExecution,
} from "@/services/travel-quote-session.service";
import type { TravelOfferDTO } from "@/types/corporate-travel";
import { INFOTRAVEL_CONTRACT_VERSION, mapApiHotelToCanonical, mapApiFlightToCanonical, mapInfotravelV1BookingToNormalized, type NormalizedBooking, type ApiHotelAvail, type ApiFlightAvail, type InfotravelV1BookingDTO } from "@/types/infotravel";
import { assertSafeOperatorBaseUrl, sanitizePostgrestFilterValue } from "@/lib/security/operator-url-guard";
import { safeEdgeFetch } from "@/lib/safe-edge-fetch";
import { formatWafHtmlErrorDetail } from "@/lib/travel/gds-diagnostics";
import { classifyFlightJourneyDirections } from "@/lib/tourism/proposal-normalization";
import { inferTravelerRole } from "@/lib/travel/traveler-family-scoping";
import { mergeNonDestructiveCollection } from "@/lib/travel/trip-version-telemetry";
import { recordTripVersionAndTelemetry } from "@/lib/travel/trip-audit-recorder.server";

// ── Erro estruturado para credenciais não configuradas ─────────────────────
// O conector retorna códigos estruturados também para respostas HTTP não-2xx;
// o BFF preserva o código para diferenciar onboarding de indisponibilidade.
export class InfotravelNotConfiguredError extends Error {
  readonly errorCode = "CREDENTIALS_NOT_CONFIGURED";
  constructor() {
    super(
      "As credenciais de acesso ao GDS Infotravel não foram configuradas para esta agência. " +
        "Acesse Configurações → Conexões → Infotravel para inserir suas credenciais de produção.",
    );
    this.name = "InfotravelNotConfiguredError";
  }
}

export class InfotravelCircuitBreakerOpenError extends Error {
  readonly errorCode = "CIRCUIT_BREAKER_OPEN";
  readonly retryAfterMs: number;
  constructor(operatorKey: string, retryAfterMs: number) {
    const secs = Math.max(1, Math.ceil(retryAfterMs / 1000));
    super(
      `Proteção anti-bloqueio ativa para InfoTravel (${operatorKey}): múltiplas falhas ou limite de taxa detectados. Nova tentativa liberada em ${secs}s.`,
    );
    this.name = "InfotravelCircuitBreakerOpenError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class InfotravelRateLimitError extends Error {
  readonly errorCode = "RATE_LIMIT_EXCEEDED";
  constructor(scopeKey: string) {
    super(
      `Limite de segurança atingido para consultas InfoTravel (${scopeKey}). Aguarde alguns instantes antes de pesquisar novamente.`,
    );
    this.name = "InfotravelRateLimitError";
  }
}

export type InfoTravelOperatorSlug =
  | "infotravel_default"
  | "orinter"
  | "frt"
  | "incomum"
  | "cativa"
  | "befly"
  | "confianca"
  | (string & {});

export const INFOTRAVEL_OPERATOR_SLUGS = new Set<string>([
  "infotravel",
  "infotravel_default",
  "orinter",
  "frt",
  "incomum",
  "cativa",
  "befly",
  "confianca",
]);

export type InfotravelPricingChannel =
  | "app"
  | "marketplace"
  | "whatsapp"
  | "balcao"
  | "corporativo";

export interface InfotravelChannelMarkups {
  app?: number;
  marketplace?: number;
  whatsapp?: number;
  balcao?: number;
  corporativo?: number;
}

export function resolveChannelMarkupPercent(
  defaultMarkupPercent: number,
  channelMarkups?: InfotravelChannelMarkups | null,
  channel?: InfotravelPricingChannel,
): number {
  const fallback = Number.isFinite(defaultMarkupPercent) && defaultMarkupPercent >= 0 ? defaultMarkupPercent : 10;
  if (!channel || !channelMarkups) return fallback;
  const candidate = channelMarkups[channel];
  if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0 && candidate <= 100) {
    return candidate;
  }
  return fallback;
}

export function normalizeInfoTravelOperatorSlug(code: string): InfoTravelOperatorSlug {
  const clean = String(code || "")
    .trim()
    .toLowerCase()
    .replace(/^infotravel_(?!default$)/, "")
    .replace(/[^a-z0-9_-]/g, "");
  if (!clean || clean === "infotravel") {
    return "infotravel_default";
  }
  return clean;
}

// ── Motor Canônico Anti-Loop, Cache TTL (15 min), Deduplicação e Circuit Breaker ──
export const INFOTRAVEL_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
export const INFOTRAVEL_CIRCUIT_FAILURE_THRESHOLD = 3;
export const INFOTRAVEL_CIRCUIT_COOLDOWN_MS = 60 * 1000; // 60 segundos
export const INFOTRAVEL_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minuto
export const INFOTRAVEL_RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_CACHE_ENTRIES = 500;

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
}

interface CircuitState {
  consecutiveFailures: number;
  openedUntil: number;
  lastError?: string;
}

const availabilityCache = new Map<string, CacheEntry>();
const circuitBreakers = new Map<string, CircuitState>();
const rateLimitBuckets = new Map<string, number[]>();

export function sanitizeInfotravelSearchText(input: string, maxLength = 80): string {
  return String(input || "")
    .replace(/[<>;"'`$\\{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function buildCanonicalCacheKey(scope: string, params: Record<string, unknown>): string {
  const sortedEntries = Object.entries(params || {})
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => [k, typeof v === "string" ? v.trim().toLowerCase() : v]);
  return `${scope}::${JSON.stringify(sortedEntries)}`;
}

function checkRateLimit(bucketKey: string, maxRequests = INFOTRAVEL_RATE_LIMIT_MAX_REQUESTS): void {
  const now = Date.now();
  const windowStart = now - INFOTRAVEL_RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > windowStart);
  if (timestamps.length >= maxRequests) {
    rateLimitBuckets.set(bucketKey, timestamps);
    throw new InfotravelRateLimitError(bucketKey);
  }
  timestamps.push(now);
  rateLimitBuckets.set(bucketKey, timestamps);
}

function assertCircuitClosed(circuitKey: string): void {
  const state = circuitBreakers.get(circuitKey);
  if (!state) return;
  const now = Date.now();
  if (state.openedUntil > now) {
    throw new InfotravelCircuitBreakerOpenError(circuitKey, state.openedUntil - now);
  }
}

function recordCircuitSuccess(circuitKey: string): void {
  if (circuitBreakers.has(circuitKey)) {
    circuitBreakers.delete(circuitKey);
  }
}

function recordCircuitFailure(circuitKey: string, err: unknown): void {
  // Nunca abrir o circuit breaker por falta de configuração de credencial (erro de onboarding)
  if (err instanceof InfotravelNotConfiguredError || (err as any)?.errorCode === "CREDENTIALS_NOT_CONFIGURED") {
    return;
  }
  const current = circuitBreakers.get(circuitKey) || { consecutiveFailures: 0, openedUntil: 0 };
  const nextFailures = current.consecutiveFailures + 1;
  const openedUntil =
    nextFailures >= INFOTRAVEL_CIRCUIT_FAILURE_THRESHOLD
      ? Date.now() + INFOTRAVEL_CIRCUIT_COOLDOWN_MS
      : 0;
  circuitBreakers.set(circuitKey, {
    consecutiveFailures: nextFailures,
    openedUntil,
    lastError: err instanceof Error ? err.message : String(err),
  });
}

export async function withInfotravelResilience<T>(
  options: {
    storeId: string;
    operatorSlug?: string;
    action: string;
    params: Record<string, unknown>;
    ttlMs?: number;
    maxRequestsPerMin?: number;
  },
  executor: () => Promise<T>,
): Promise<T> {
  const operator = options.operatorSlug || "infotravel_default";
  const cacheKey = buildCanonicalCacheKey(`${options.storeId}:${operator}:${options.action}`, options.params);
  const circuitKey = `${options.storeId}:${operator}`;
  const rateKey = `${options.storeId}:${options.action}`;
  const now = Date.now();

  // 1. Cache Hit imediato (não consome quota nem rate limit)
  const cached = availabilityCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }
  if (cached) {
    availabilityCache.delete(cacheKey);
  }

  // 2. Deduplicação de chamadas concorrentes idênticas (In-Flight intra-requisição)
  const inFlightRequests = getRequestScopedInflightMap<unknown>("infotravel");
  const pending = inFlightRequests?.get(cacheKey);
  if (pending) {
    return (await pending) as T;
  }

  // 3. Verificação de Circuit Breaker e Rate Limit Anti-Loop
  assertCircuitClosed(circuitKey);
  checkRateLimit(rateKey, options.maxRequestsPerMin ?? INFOTRAVEL_RATE_LIMIT_MAX_REQUESTS);

  const promise = (async () => {
    try {
      const result = await executor();
      recordCircuitSuccess(circuitKey);

      if (availabilityCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = availabilityCache.keys().next().value;
        if (oldestKey) availabilityCache.delete(oldestKey);
      }
      availabilityCache.set(cacheKey, {
        value: result,
        expiresAt: Date.now() + (options.ttlMs ?? INFOTRAVEL_CACHE_TTL_MS),
      });
      return result;
    } catch (err) {
      recordCircuitFailure(circuitKey, err);
      throw err;
    } finally {
      inFlightRequests?.delete(cacheKey);
    }
  })();

  inFlightRequests?.set(cacheKey, promise);
  return await promise;
}

export function resetInfotravelResilienceStateForTests(): void {
  availabilityCache.clear();
  clearNodeFallbackInflightMap("infotravel");
  getRequestScopedInflightMap<unknown>("infotravel")?.clear();
  circuitBreakers.clear();
  rateLimitBuckets.clear();
}

export function getInfotravelResilienceMetrics() {
  return {
    cacheSize: availabilityCache.size,
    inFlightCount: getRequestScopedInflightMap<unknown>("infotravel")?.size ?? 0,
    openCircuits: Array.from(circuitBreakers.entries())
      .filter(([, state]) => state.openedUntil > Date.now())
      .map(([key, state]) => ({
        key,
        consecutiveFailures: state.consecutiveFailures,
        retryAfterMs: Math.max(0, state.openedUntil - Date.now()),
        lastError: state.lastError,
      })),
  };
}

/**
 * BFF Server Function para despachar chamadas com segurança ao Edge Function ou conector GDS
 */
export const invokeInfotravelConnector = createServerFn({ method: "POST" })
  .validator(
    z.object({
      action: z.string(),
      agencyId: z.string().uuid(),
      params: z.record(z.any()).optional(),
    })
  )
  .handler(async ({ data: { action, agencyId, params } }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity);
      const crossStoreRoles = ["master", "platform_admin"];
      if (agencyId !== identity.store_id && !crossStoreRoles.includes(identity.role)) {
        throw new Error("Acesso negado ao tenant solicitado.");
      }

      const supabase = getServerClient();
      const { data, error } = await supabase.functions.invoke("infotravel-connector", {
        body: { action, agencyId, params: params || {} },
      });

      if (error) {
        // supabase-js pode entregar o corpo estruturado em data ou no contexto
        // da FunctionsHttpError. Nunca descarte CREDENTIALS_NOT_CONFIGURED.
        let structured = data as any;
        if (!structured && (error as any)?.context?.json) {
          try { structured = await (error as any).context.json(); } catch { /* corpo ausente */ }
        }
        if (structured?.error_code) return structured;
        return { error_code: "CONNECTOR_UNAVAILABLE", error: error.message };
      }

      return data;
    } catch (e: any) {
      if (e?.message === "Acesso negado ao tenant solicitado.") throw e;
      return { error_code: "CONNECTOR_UNAVAILABLE", error: e?.message || "Falha no conector GDS" };
    }
  });

/**
 * Despacha uma chamada ao conector e trata o retorno estruturado.
 * Lança InfotravelNotConfiguredError quando credenciais estão ausentes
 * e um Error padrão para erros de API reais.
 */
async function invokeConnector<T = any>(
  action: string,
  agencyId: string,
  params?: Record<string, any>,
): Promise<T> {
  const data = await invokeInfotravelConnector({
    data: { action, agencyId, params: params || {} },
  });

  // Credenciais não configuradas — retorno estruturado
  if (data?.error_code === "CREDENTIALS_NOT_CONFIGURED") {
    throw new InfotravelNotConfiguredError();
  }

  if (data?.error_code === "CONNECTOR_UNAVAILABLE") {
    throw new Error(data.error || "Conector InfoTravel indisponível.");
  }

  // Erro de API retornado como JSON estruturado
  if (data?.success === false && data?.error) {
    throw new Error(data.error);
  }

  return data as T;
}

function requireV1Envelope(data: any, action: string): any {
  if (data?.contract_version !== INFOTRAVEL_CONTRACT_VERSION) {
    throw new Error(`Resposta InfoTravel incompatível com ${INFOTRAVEL_CONTRACT_VERSION} para ${action}.`);
  }
  return data;
}

// ── Busca de Hotéis ────────────────────────────────────────────────────────
export async function infotravelSearchHotels(
  agencyId: string,
  params: {
    city: string;
    checkin: string;
    checkout: string;
    rooms?: number;
    quoteRequestId?: string;
    scenarioId?: string;
  },
): Promise<Hotel[]> {
  const cleanParams = {
    ...params,
    city: sanitizeInfotravelSearchText(params.city),
  };
  return await withInfotravelResilience(
    { storeId: agencyId, action: "search_hotels", params: cleanParams },
    async () => {
      const data = await invokeConnector("search_hotels", agencyId, cleanParams);
      const envelope = requireV1Envelope(data, "search_hotels");
      return (Array.isArray(envelope.offers) ? envelope.offers : []).map((item: ApiHotelAvail) =>
        mapApiHotelToCanonical(item),
      );
    },
  );
}

// ── Busca de Voos ──────────────────────────────────────────────────────────
export async function infotravelSearchFlights(
  agencyId: string,
  params: {
    origin: string;
    destination: string;
    date: string;
    quoteRequestId?: string;
    scenarioId?: string;
  },
): Promise<Flight[]> {
  const cleanParams = {
    ...params,
    origin: sanitizeInfotravelSearchText(params.origin, 40),
    destination: sanitizeInfotravelSearchText(params.destination, 40),
  };
  return await withInfotravelResilience(
    { storeId: agencyId, action: "search_flights", params: cleanParams },
    async () => {
      const data = await invokeConnector("search_flights", agencyId, cleanParams);
      const envelope = requireV1Envelope(data, "search_flights");
      return (Array.isArray(envelope.offers) ? envelope.offers : []).map((item: ApiFlightAvail) =>
        mapApiFlightToCanonical(item),
      );
    },
  );
}

// ── Busca de Traslados/Transfers ───────────────────────────────────────────
export async function infotravelSearchTransfers(
  agencyId: string,
  params: {
    destination?: string;
    city?: string;
    date?: string;
    checkin?: string;
    checkout?: string;
    rooms?: number;
    quoteRequestId?: string;
    scenarioId?: string;
  },
): Promise<any[]> {
  const cleanParams = {
    ...params,
    destination: params.destination ? sanitizeInfotravelSearchText(params.destination) : undefined,
    city: params.city ? sanitizeInfotravelSearchText(params.city) : undefined,
  };
  return await withInfotravelResilience(
    { storeId: agencyId, action: "search_transfers", params: cleanParams },
    async () => {
      const data = await invokeConnector("search_transfers", agencyId, cleanParams);
      const envelope = requireV1Envelope(data, "search_transfers");
      return Array.isArray(envelope.offers) ? envelope.offers : [];
    },
  );
}

// ── Busca de Passeios e Atividades ─────────────────────────────────────────
export async function infotravelSearchActivities(
  agencyId: string,
  params: {
    destination?: string;
    city?: string;
    date?: string;
    checkin?: string;
    checkout?: string;
    rooms?: number;
    quoteRequestId?: string;
    scenarioId?: string;
  },
): Promise<any[]> {
  const cleanParams = {
    ...params,
    destination: params.destination ? sanitizeInfotravelSearchText(params.destination) : undefined,
    city: params.city ? sanitizeInfotravelSearchText(params.city) : undefined,
  };
  return await withInfotravelResilience(
    { storeId: agencyId, action: "search_activities", params: cleanParams },
    async () => {
      const data = await invokeConnector("search_activities", agencyId, cleanParams);
      const envelope = requireV1Envelope(data, "search_activities");
      return Array.isArray(envelope.offers) ? envelope.offers : [];
    },
  );
}

// ── Importação de Reserva ──────────────────────────────────────────────────
export async function infotravelImportBooking(
  agencyId: string,
  bookingId: string,
): Promise<NormalizedBooking> {
  const envelope = requireV1Envelope(
      await invokeConnector<any>("import_booking", agencyId, { bookingId }),
      "import_booking",
  );
  return mapInfotravelV1BookingToNormalized(envelope.normalized as InfotravelV1BookingDTO);
}

// ── Criação e Sincronização de Reservas (Trips) ───────────────────────────
export async function infotravelCreateBooking(agencyId: string, tripId: string): Promise<any> {
  return await invokeConnector("create_booking", agencyId, { tripId });
}

export async function infotravelSyncBooking(agencyId: string, tripId: string): Promise<any> {
  return requireV1Envelope(
      await invokeConnector<any>("run_periodic_sync", agencyId, { tripId }),
      "run_periodic_sync",
  );
}

export async function infotravelImportToTrip(
  agencyId: string,
  bookingId: string,
  tripId: string,
): Promise<any> {
  return await importInfotravelBookingToTrip({ data: { bookingId, tripId, agencyId } });
}

function toInfotravelSnapshot(providerResult: any, requestedBookingId: string): { bookingId: string; snapshot: Record<string, unknown> } {
  const normalized = providerResult?.normalized || providerResult || {};
  const bookingId = String(
    normalized.bookingCode || normalized.booking_id || normalized.bookingId || normalized.code || requestedBookingId,
  );
  const totalAmountCents = Number(normalized.totalAmountCents);
  const totalSale = Number.isFinite(totalAmountCents)
    ? totalAmountCents / 100
    : Number(normalized.total_sale ?? normalized.totalAmount ?? 0);
  const rawFlights = Array.isArray(normalized.flights)
    ? normalized.flights
    : Array.isArray(providerResult?.bookingFlights)
      ? providerResult.bookingFlights
      : [];
  const journeyDirs = classifyFlightJourneyDirections(rawFlights);
  const enrichedFlights = rawFlights.map((fl: any, idx: number) => ({
    ...fl,
    direction: journeyDirs[idx]?.direction || fl.direction || (idx === 0 ? "ida" : "volta"),
    leg: fl.leg || journeyDirs[idx]?.direction || (idx === 0 ? "ida" : "volta"),
    airline_locator: fl.airline_locator || fl.airlineLocator || fl.locator || fl.pnr || undefined,
    gds_locator: fl.gds_locator || fl.gdsLocator || undefined,
    locator: fl.locator || fl.airline_locator || fl.gds_locator || fl.pnr || undefined,
  }));

  const rawPassengers = Array.isArray(normalized.passengers) ? normalized.passengers : [];
  const enrichedPassengers = rawPassengers.map((pax: any, idx: number) => {
    const inferredRole = pax.traveler_role || inferTravelerRole(pax);
    return {
      ...pax,
      traveler_role: inferredRole,
      is_lead: inferredRole === "titular" || Boolean(pax.is_lead || pax.is_lead_passenger),
      room_number: pax.room_number || pax.roomNumber || pax.room || undefined,
      family_group: pax.family_group || pax.familyGroup || undefined,
      guardian_name: pax.guardian_name || pax.guardianName || undefined,
    };
  });

  return {
    bookingId,
    snapshot: {
      provider: "InfoTravel",
      contract_version: INFOTRAVEL_CONTRACT_VERSION,
      booking_id: bookingId,
      flights: enrichedFlights,
      hotels: Array.isArray(normalized.hotels) ? normalized.hotels : Array.isArray(providerResult?.bookingHotels) ? providerResult.bookingHotels : [],
      transfers: Array.isArray(normalized.transfers) ? normalized.transfers : [],
      tours: Array.isArray(normalized.tours) ? normalized.tours : Array.isArray(normalized.activities) ? normalized.activities : [],
      passengers: enrichedPassengers,
      destination: normalized.destination || normalized.destination_city,
      travel_start: normalized.travel_start || normalized.travelStart,
      travel_end: normalized.travel_end || normalized.travelEnd,
      total_sale: Number.isFinite(totalSale) ? totalSale : undefined,
      client_name: normalized.clientName || normalized.client_name || normalized.client?.name,
      client_email: normalized.clientEmail || normalized.client_email || normalized.client?.email,
      client_phone: normalized.clientPhone || normalized.client_phone || normalized.client?.phone,
    },
  };
}

async function applyInfotravelSnapshot(
  supabase: ReturnType<typeof getServerClient>,
  agencyId: string,
  tripId: string,
  providerResult: any,
  requestedBookingId: string,
  actor?: { id?: string | null; name?: string | null },
) {
  const { bookingId, snapshot } = toInfotravelSnapshot(providerResult, requestedBookingId);
  const { data: beforeTrip } = await supabase
    .from("tourism_trips")
    .select("id, title, destination_city, travel_start_date, travel_end_date, status, flights, hotels, transfers, tours, portal_content, notes")
    .eq("id", tripId)
    .eq("store_id", agencyId)
    .maybeSingle();

  const { data, error } = await supabase.rpc("apply_infotravel_booking", {
    p_trip_id: tripId,
    p_store_id: agencyId,
    p_booking_id: bookingId,
    p_snapshot: snapshot,
  });
  if (error || !data) throw new Error("Não foi possível aplicar a reserva InfoTravel de forma transacional: " + (error?.message || "retorno vazio"));

  // Mescla não-destrutiva: preserva customizações manuais em voos, passeios, transfers e portal_content
  const { data: afterTrip } = await supabase
    .from("tourism_trips")
    .select("id, title, destination_city, travel_start_date, travel_end_date, status, flights, hotels, transfers, tours, portal_content, notes")
    .eq("id", tripId)
    .eq("store_id", agencyId)
    .maybeSingle();

  if (beforeTrip && afterTrip) {
    const mergedFlights = mergeNonDestructiveCollection<Record<string, any>>(
      beforeTrip.flights as any[],
      afterTrip.flights as any[],
      (f, i) => `${f.flight_number || i}::${f.origin_iata || f.origin || ""}`,
      ["baggage", "terminal", "gate", "airline_locator", "gds_locator"],
    );
    const mergedHotels = mergeNonDestructiveCollection<Record<string, any>>(
      beforeTrip.hotels as any[],
      afterTrip.hotels as any[],
      (h, i) => `${String(h.hotel_name || h.name || i).toLowerCase()}::${h.checkin_date || h.checkin || ""}`,
      ["room_type", "address", "phone", "nights", "meal_plan"],
    );
    const mergedTours = mergeNonDestructiveCollection<Record<string, any>>(
      beforeTrip.tours as any[],
      afterTrip.tours as any[],
      (t, i) => `${String(t.title || t.name || i).toLowerCase()}::${t.date || ""}`,
      ["assigned_room_numbers", "assigned_passenger_names", "contact_phone", "meeting_point", "full_itinerary", "inclusions", "recommendations"],
    );
    const mergedTransfers = mergeNonDestructiveCollection<Record<string, any>>(
      beforeTrip.transfers as any[],
      afterTrip.transfers as any[],
      (tr, i) => `${String(tr.title || tr.name || i).toLowerCase()}::${tr.date || ""}`,
      ["assigned_room_numbers", "assigned_passenger_names", "emergency_phone", "observations"],
    );

    await supabase
      .from("tourism_trips")
      .update({
        flights: mergedFlights,
        hotels: mergedHotels,
        tours: mergedTours,
        transfers: mergedTransfers,
        portal_content: beforeTrip.portal_content || afterTrip.portal_content || {},
      })
      .eq("id", tripId)
      .eq("store_id", agencyId);

    await recordTripVersionAndTelemetry({
      supabase,
      tripId,
      storeId: agencyId,
      actorId: actor?.id || null,
      actorName: actor?.name || "InfoTravel API",
      source: "infotravel_sync",
      summary: `Sincronização InfoTravel (#${bookingId}) com mescla não-destrutiva`,
      beforeSnapshot: beforeTrip,
      afterSnapshot: {
        ...afterTrip,
        flights: mergedFlights,
        hotels: mergedHotels,
        tours: mergedTours,
        transfers: mergedTransfers,
      },
      metadata: { booking_id: bookingId, provider: "InfoTravel" },
    });
  }

  const result = data as { booking_id?: unknown; passengers_applied?: unknown; confirmation_items_applied?: unknown };
  return {
    booking_id: String(result.booking_id || requestedBookingId),
    passengers_applied: Number(result.passengers_applied || 0),
    confirmation_items_applied: Number(result.confirmation_items_applied || 0),
  };
}

/** Importa e aplica a reserva inteira, incluindo passageiros e localizadores, em uma RPC idempotente. */
export const importInfotravelBookingToTrip = createServerFn({ method: "POST" })
  .validator(z.object({ agencyId: z.string().uuid(), bookingId: z.string().min(1), tripId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const crossStoreRoles = ["master", "platform_admin"];
    if (data.agencyId !== identity.store_id && !crossStoreRoles.includes(identity.role)) throw new Error("Acesso negado ao tenant solicitado.");
    const providerResult = requireV1Envelope(
      await invokeConnector<any>("import_booking", data.agencyId, { bookingId: data.bookingId, tripId: data.tripId }),
      "import_booking",
    );
    const applied = await applyInfotravelSnapshot(getServerClient(), data.agencyId, data.tripId, providerResult, data.bookingId);
    return { success: true, ...applied };
  });

export const syncInfotravelTrip = createServerFn({ method: "POST" })
  .validator(z.object({ agencyId: z.string().uuid(), tripId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const crossStoreRoles = ["master", "platform_admin"];
    if (data.agencyId !== identity.store_id && !crossStoreRoles.includes(identity.role)) throw new Error("Acesso negado ao tenant solicitado.");
    const providerResult = requireV1Envelope(
      await invokeConnector<any>("run_periodic_sync", data.agencyId, { tripId: data.tripId }),
      "run_periodic_sync",
    );
    const { data: trip, error: tripError } = await getServerClient().from("tourism_trips").select("external_booking_id").eq("id", data.tripId).eq("store_id", data.agencyId).maybeSingle();
    if (tripError || !trip?.external_booking_id) throw new Error("A viagem ainda não possui uma reserva InfoTravel vinculada para sincronizar.");
    const applied = await applyInfotravelSnapshot(getServerClient(), data.agencyId, data.tripId, providerResult, trip.external_booking_id);
    return { success: true, ...applied };
  });

// ── Teste de Conexão ───────────────────────────────────────────────────────
export async function infotravelTestConnection(agencyId: string): Promise<boolean> {
  try {
    const data = await invokeConnector("test_connection", agencyId);
    return data?.contract_version === INFOTRAVEL_CONTRACT_VERSION && data?.normalized?.status === "ok";
  } catch {
    return false;
  }
}

export const testInfotravelConnection = createServerFn({ method: "POST" })
  .validator(z.object({ agencyId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.agencyId);
    return { success: await infotravelTestConnection(data.agencyId) };
  });

export const testCurrentInfotravelConnection = createServerFn({ method: "POST" })
  .handler(async () => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    return { success: await infotravelTestConnection(identity.store_id) };
  });

// ── Revalidação Tarifária (CheckRate / PreBook) ───────────────────────────
export const infotravelCheckRateFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      agencyId: z.string().uuid(),
      booking: z.record(z.any()),
      permanentKey: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.agencyId);
    const result = await invokeConnector<any>("check_rate", data.agencyId, {
      booking: data.booking,
      permanentKey: data.permanentKey,
    });
    return { success: true, ...result };
  });

// ── Emissão Real de Reserva Idempotente (Booking) ──────────────────────────
export const infotravelEmitRealBookingFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      agencyId: z.string().uuid(),
      tripId: z.string().uuid().optional(),
      externalId: z.string().min(1),
      booking: z.record(z.any()),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.agencyId);
    const supabase = getServerClient();

    // 1. Idempotência: verifica se reserva já foi emitida com este externalId
    if (data.tripId) {
      const { data: existingTrip } = await supabase
        .from("tourism_trips")
        .select("id, external_booking_id, status")
        .eq("id", data.tripId)
        .eq("store_id", data.agencyId)
        .maybeSingle();

      if (existingTrip?.external_booking_id) {
        return {
          success: true,
          bookingId: existingTrip.external_booking_id,
          status: existingTrip.status,
          isDuplicate: true,
        };
      }
    }

    // 2. Emissão real no InfoTravel API via Conector
    const providerResult = await invokeConnector<any>("create_booking", data.agencyId, {
      booking: {
        ...data.booking,
        externalId: data.externalId,
      },
    });

    const normalized = providerResult?.normalized || providerResult?.booking || providerResult || {};
    const bookingId = String(normalized.booking_id || normalized.id || data.externalId);
    const locators = Array.isArray(normalized.locators) ? normalized.locators : [];
    const primaryLocator = normalized.locator || locators[0] || bookingId;

    // 3. Aplicação atômica na viagem via RPC
    let targetTripId = data.tripId;
    if (!targetTripId) {
      const { data: newTrip, error: tripCreateErr } = await supabase
        .from("tourism_trips")
        .insert({
          store_id: data.agencyId,
          title: `Reserva InfoTravel ${primaryLocator}`,
          destination_city: normalized.destination || "Destino",
          status: "confirmed",
          external_booking_id: bookingId,
          total_cents: Math.round(Number(normalized.total_sale || 0) * 100),
        })
        .select("id")
        .single();

      if (tripCreateErr || !newTrip) {
        throw new Error("Falha ao registrar viagem local para a reserva InfoTravel.");
      }
      targetTripId = newTrip.id;
    }

    if (!targetTripId) {
      throw new Error("Viagem local não resolvida para a reserva InfoTravel.");
    }

    const applied = await applyInfotravelSnapshot(
      supabase,
      data.agencyId,
      targetTripId,
      providerResult,
      bookingId,
    );

    // 4. Criação canônica de voucher em travel_vouchers (o trigger sincroniza com tourism_vouchers)
    const voucherNumber = `VOUCHER-${primaryLocator.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16)}`;
    await supabase.from("travel_vouchers").upsert(
      {
        store_id: data.agencyId,
        trip_id: targetTripId,
        voucher_number: voucherNumber,
        voucher_type: normalized.flights?.length ? "flight" : normalized.hotels?.length ? "hotel" : "package",
        title: `Voucher Oficial ${primaryLocator}`,
        passenger_name: normalized.client_name || "Passageiro Principal",
        passenger_document: normalized.client_cpf || null,
        qr_code_hash: `qr_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`,
        flight_data: normalized.flights?.[0] || {},
        hotel_data: normalized.hotels?.[0] || {},
        transfer_data: normalized.transfers?.[0] || {},
        status: "issued",
      },
      { onConflict: "voucher_number", ignoreDuplicates: true },
    );

    return {
      success: true,
      bookingId,
      locator: primaryLocator,
      locators,
      tripId: targetTripId,
      voucherUrl: normalized.url_voucher || null,
      ...applied,
    };
  });

// ── Cancelamento / Simulação de Multa (Cancel) ────────────────────────────
export const infotravelCancelBookingFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      agencyId: z.string().uuid(),
      bookingId: z.string().min(1),
      cancelType: z.enum(["SIMULATION", "CANCELLATION"]).default("SIMULATION"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.agencyId);
    const result = await invokeConnector<any>("cancel_booking", data.agencyId, {
      bookingId: data.bookingId,
      cancelType: data.cancelType,
    });

    if (data.cancelType === "CANCELLATION") {
      const supabase = getServerClient();
      await supabase
        .from("tourism_trips")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("store_id", data.agencyId)
        .eq("external_booking_id", data.bookingId);
    }

    return { success: true, ...result };
  });

// ============================================================================
// 5. COBERTURA COMPLETA 100% INFOTRAVEL API v1 (PACOTES, BLOQUEIOS/GRUPOS,
//    SEGURO VIAGEM, LOCAÇÃO DE CARROS, IMPORTAÇÃO DE RESERVAS E CRÉDITO CRM)
// ============================================================================

export interface InfoTravelPackageAvailItem {
  id: string;
  operatorSlug: InfoTravelOperatorSlug;
  packageName: string;
  destinationName: string;
  departureDate: string;
  returnDate: string;
  nights: number;
  includesFlight: boolean;
  includesHotel: boolean;
  includesTransfer: boolean;
  hotelName: string;
  boardType: string;
  priceTotalBrl: number;
  taxesBrl: number;
  commissionPercent: number;
  imageUrl?: string | null;
  description?: string | null;
  quoteSessionId?: string;
  offerSnapshotId?: string;
}

const InfoTravelRoomOccupancySchema = z.object({
  adults: z.number().int().min(1).max(9),
  childrenAges: z.array(z.number().int().min(0).max(17)).max(8).default([]),
});

export type InfoTravelRoomOccupancy = z.infer<typeof InfoTravelRoomOccupancySchema>;

export function normalizeInfoTravelRoomOccupancies(input: {
  adults: number;
  childrenAges?: number[];
  roomOccupancies?: InfoTravelRoomOccupancy[];
}): InfoTravelRoomOccupancy[] {
  const parsed = z
    .array(InfoTravelRoomOccupancySchema)
    .min(1)
    .max(8)
    .safeParse(input.roomOccupancies?.length ? input.roomOccupancies : [{ adults: input.adults, childrenAges: input.childrenAges || [] }]);
  if (!parsed.success) throw new Error("A composição de quartos e idades dos passageiros é inválida.");
  return parsed.data;
}

export interface InfoTravelAllotmentGroupItem {
  id: string;
  operatorSlug: InfoTravelOperatorSlug;
  groupCode: string;
  title: string;
  originCode: string;
  destinationCode: string;
  departureDate: string;
  returnDate: string;
  airline: string;
  seatsTotal: number;
  seatsRemaining: number;
  netTariffBrl: number;
  taxesBrl: number;
  timelimitHoldHours: number;
}

export interface InfoTravelInsuranceQuoteItem {
  id: string;
  providerName: string;
  planName: string;
  coverageMedicalUsd: number;
  coverageBaggageUsd: number;
  includesCovid: boolean;
  pricePerPassengerBrl: number;
  totalPriceBrl: number;
}

export interface InfoTravelCarRentalQuoteItem {
  id: string;
  rentalCompany: string;
  vehicleCategory: string;
  vehicleModelExample: string;
  transmission: "Automático" | "Manual";
  includesUnlimitedMileage: boolean;
  includesFullProtection: boolean;
  pickupLocation: string;
  dropoffLocation: string;
  dailyRateBrl: number;
  totalRateBrl: number;
}

export interface InfotravelIntegrationStatusDTO {
  isConfigured: boolean;
  configuredOperators: InfoTravelOperatorSlug[];
  hubSettingsUrl: string;
  recentErrors: Array<{
    id: string;
    createdAt: string;
    operatorSlug: string;
    endpoint: string;
    errorMessage: string;
  }>;
}

const infotravelV1TokenCache = new Map<string, { accessToken: string; expiresAt: number }>();

export function invalidateInfotravelV1TokenCache(cacheKey?: string): void {
  if (cacheKey) {
    infotravelV1TokenCache.delete(cacheKey);
    return;
  }
  infotravelV1TokenCache.clear();
}

export async function authenticateInfotravelV1Token(params: {
  baseUrl: string;
  username: string;
  password: string;
  client?: string;
  agency?: string;
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; expireSeconds: number; cached: boolean }> {
  const safeBaseUrl = assertSafeOperatorBaseUrl(params.baseUrl);
  const clientCode = (params.client || "CLIENT").trim() || "CLIENT";
  const agencyCode = (params.agency || "2").trim() || "2";
  const { createHash } = await import("node:crypto");
  const credHash = createHash("sha256").update(`${params.username}:${params.password}`).digest("hex").slice(0, 16);
  const cacheKey = `${safeBaseUrl}::${clientCode}::${agencyCode}::${credHash}`;
  const now = Date.now();

  if (!params.forceRefresh) {
    const cached = infotravelV1TokenCache.get(cacheKey);
    if (cached && cached.expiresAt > now + 300_000) {
      return {
        accessToken: cached.accessToken,
        expireSeconds: Math.max(60, Math.floor((cached.expiresAt - now) / 1000)),
        cached: true,
      };
    }
  }

  const authUrl = `${safeBaseUrl}/api/v1/authenticate`;
  const configuredProxyUrl =
    typeof process !== "undefined" ? String(process.env?.INFOTRAVEL_PROXY_URL || "").trim() : "";
  const doFetch = params.fetchImpl
    ? (url: string, init: RequestInit) => params.fetchImpl!(url, init)
    : (url: string, init: RequestInit) => {
        if (configuredProxyUrl) {
          const proxyHeaders = new Headers(init.headers);
          proxyHeaders.set("x-infotravel-target", url);
          return safeEdgeFetch(configuredProxyUrl, {
            ...init,
            headers: proxyHeaders,
            validateUrl: (targetUrl: string) => new URL(assertSafeOperatorBaseUrl(targetUrl)),
            maxRedirects: 0,
          });
        }
        return safeEdgeFetch(url, {
          ...init,
          validateUrl: (targetUrl: string) => new URL(assertSafeOperatorBaseUrl(targetUrl)),
          maxRedirects: 0,
        });
      };

  const res = await doFetch(authUrl, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "Waesy-Travel-Connector/1.0",
    },
    body: JSON.stringify({
      username: params.username,
      password: params.password,
      client: clientCode,
      agency: agencyCode,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      infotravelV1TokenCache.delete(cacheKey);
    }
    const errBody = await res.text().catch(() => "");
    let exceptionCode: string | undefined;
    let apiMessage: string | undefined;
    try {
      const parsedErr = JSON.parse(errBody) as Record<string, unknown>;
      const code =
        parsedErr?.exceptionCode ??
        parsedErr?.errorCode ??
        parsedErr?.code ??
        (parsedErr?.error && typeof parsedErr.error === "object"
          ? (parsedErr.error as Record<string, unknown>).code
          : undefined);
      if (typeof code === "number" && Number.isFinite(code)) {
        exceptionCode = String(code);
      } else if (typeof code === "string" && code.trim()) {
        exceptionCode = code.trim();
      }
      const rawMsg =
        parsedErr?.message ??
        parsedErr?.errorDescription ??
        parsedErr?.errorMessage ??
        parsedErr?.error_description ??
        (typeof parsedErr?.error === "string" ? parsedErr.error : undefined);
      if (typeof rawMsg === "string" && rawMsg.trim()) {
        apiMessage = rawMsg.trim().slice(0, 180);
      }
    } catch {
      // plain text error body
    }
    const wafDetail = !apiMessage
      ? formatWafHtmlErrorDetail(errBody, res.headers.get("content-type"))
      : null;
    const detailText = apiMessage || wafDetail || errBody.slice(0, 180) || res.statusText;
    const err = new Error(
      `Falha ao autenticar no InfoTravel (/api/v1/authenticate · HTTP ${res.status}${exceptionCode ? ` · ${exceptionCode}` : ""}): ${detailText}`,
    ) as Error & { exceptionCode?: string; httpStatus?: number };
    err.httpStatus = res.status;
    if (exceptionCode) err.exceptionCode = exceptionCode;
    throw err;
  }

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const accessToken =
    typeof body.accessToken === "string" && body.accessToken.trim()
      ? body.accessToken.trim()
      : typeof body.token === "string" && body.token.trim()
        ? body.token.trim()
        : typeof body.access_token === "string" && body.access_token.trim()
          ? body.access_token.trim()
          : "";

  if (!accessToken) {
    throw new Error("Resposta de /api/v1/authenticate não retornou accessToken válido.");
  }

  const expireSeconds = Number(body.expire_seconds ?? body.expires_in ?? 86400) || 86400;
  infotravelV1TokenCache.set(cacheKey, {
    accessToken,
    expiresAt: now + Math.max(60, expireSeconds) * 1000,
  });

  return { accessToken, expireSeconds, cached: false };
}

export async function resolveStoreInfotravelCredentials(
  storeId: string,
  operatorSlug: InfoTravelOperatorSlug,
  options?: { forceAuthRefresh?: boolean },
): Promise<{
  baseUrl: string;
  authHeader: Record<string, string>;
  authStrategy: "infotravel_v1" | "bearer" | "api_key";
  defaultMarkupPercent: number;
  channelMarkups: InfotravelChannelMarkups;
  rawPayload: Record<string, any>;
} | null> {
  const { getActiveIntegrationPayload } = await import("@/services/integrations.functions");
  const cleanSlug = normalizeInfoTravelOperatorSlug(operatorSlug);
  const specific = await getActiveIntegrationPayload(storeId, `infotravel_${cleanSlug}`);
  let generic: Record<string, any> | null =
    specific || (await getActiveIntegrationPayload(storeId, "infotravel"));
  let rowDefaultMarkup = 10;
  let rowChannelMarkups: InfotravelChannelMarkups = {};

  if (!generic) {
    const supabase = getServerClient();
    const { decryptSecret } = await import("@/lib/crypto-vault.server");
    const candidateCodes = Array.from(
      new Set([cleanSlug, `infotravel_${cleanSlug}`, "infotravel", "infotravel_default"]),
    );
    const { data: opRows } = await (supabase.from("travel_operator_integrations") as any)
      .select(
        "provider_code, operator_slug, engine_type, base_url, username, client_code, agency_code, default_markup_percent, vault_secret_id, config_payload, is_active",
      )
      .eq("store_id", storeId)
      .eq("is_active", true)
      .in("provider_code", candidateCodes);

    const matchedRow = Array.isArray(opRows)
      ? opRows.find((r: any) => r.provider_code === cleanSlug || r.operator_slug === cleanSlug) ||
        opRows[0]
      : null;

    if (matchedRow) {
      let secretObj: Record<string, any> = {};
      if (typeof matchedRow.vault_secret_id === "string" && matchedRow.vault_secret_id.trim()) {
        try {
          secretObj = JSON.parse(decryptSecret(matchedRow.vault_secret_id));
        } catch {
          secretObj = {};
        }
      }
      const cfg =
        matchedRow.config_payload && typeof matchedRow.config_payload === "object"
          ? (matchedRow.config_payload as Record<string, any>)
          : {};
      if (typeof matchedRow.default_markup_percent === "number") {
        rowDefaultMarkup = matchedRow.default_markup_percent;
      }
      if (cfg.channel_markups && typeof cfg.channel_markups === "object") {
        rowChannelMarkups = cfg.channel_markups as InfotravelChannelMarkups;
      }
      generic = {
        ...cfg,
        ...secretObj,
        ...(matchedRow.base_url ? { base_url: String(matchedRow.base_url) } : {}),
        ...(matchedRow.username ? { username: String(matchedRow.username) } : {}),
        ...(matchedRow.client_code ? { client_code: String(matchedRow.client_code) } : {}),
        ...(matchedRow.agency_code ? { agency_code: String(matchedRow.agency_code) } : {}),
      };
    }
  }

  if (!generic) return null;

  const baseUrl = String(generic.base_url || generic.apiUrl || "").trim().replace(/\/+$/, "");
  const secretValue = String(generic.password || generic.token || generic.api_key || "").trim();
  const username = String(generic.username || "").trim();
  const clientCode = String(generic.client_code || generic.client || "CLIENT").trim();
  const agencyCode = String(generic.agency_code || generic.agency || "2").trim();

  if (!baseUrl || !secretValue) return null;

  let safeBaseUrl = "";
  try {
    safeBaseUrl = assertSafeOperatorBaseUrl(baseUrl);
  } catch {
    return null;
  }

  const rawAuthType = String(generic.auth || "").toLowerCase();
  const shouldUseInfotravelV1 =
    rawAuthType === "infotravel_v1" ||
    (Boolean(username) &&
      rawAuthType !== "api_key" &&
      rawAuthType !== "static_bearer");

  const authHeader: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": "Waesy-Travel-Connector/1.0",
  };
  let authStrategy: "infotravel_v1" | "bearer" | "api_key" = "bearer";

  if (rawAuthType === "api_key") {
    authHeader[String(generic.api_key_header || "x-api-key")] = secretValue;
    authStrategy = "api_key";
  } else if (shouldUseInfotravelV1 && username) {
    const authRes = await authenticateInfotravelV1Token({
      baseUrl: safeBaseUrl,
      username,
      password: secretValue,
      client: clientCode,
      agency: agencyCode,
      forceRefresh: options?.forceAuthRefresh,
    });
    authHeader.Authorization = `Bearer ${authRes.accessToken}`;
    authStrategy = "infotravel_v1";
  } else {
    authHeader.Authorization = `Bearer ${secretValue}`;
    authStrategy = "bearer";
  }

  const defaultMarkupPercent =
    typeof generic.default_markup_percent === "number"
      ? generic.default_markup_percent
      : rowDefaultMarkup;
  const channelMarkups: InfotravelChannelMarkups =
    generic.channel_markups && typeof generic.channel_markups === "object"
      ? { ...rowChannelMarkups, ...generic.channel_markups }
      : rowChannelMarkups;

  return {
    baseUrl: safeBaseUrl,
    authHeader,
    authStrategy,
    defaultMarkupPercent,
    channelMarkups,
    rawPayload: generic,
  };
}

async function recordInfotravelApiError(
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
  operatorSlug: string,
  endpoint: string,
  errorMessage: string,
  httpStatus?: number,
) {
  try {
    const { logAuditAction } = await import("@/services/audit.functions");
    await logAuditAction(identity, "INFOTRAVEL_API_ERROR", "integration_credentials", operatorSlug, {
      operatorSlug,
      endpoint,
      httpStatus: httpStatus ?? null,
      errorMessage,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Silencioso caso audit_logs indisponível
  }
}

export const getInfotravelIntegrationStatusFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<InfotravelIntegrationStatusDTO> => {
    try {
      const identity = await getServerIdentity();
      if (!identity?.store_id) {
        return {
          isConfigured: false,
          configuredOperators: [],
          hubSettingsUrl: "/workspace/configuracoes/integracoes",
          recentErrors: [],
        };
      }

      const supabase = getServerClient();
      const { data: creds } = await supabase
        .from("integration_credentials")
        .select("provider, is_active, public_metadata, token_payload")
        .eq("store_id", identity.store_id)
        .eq("is_active", true);

      const { data: opRows } = await (supabase.from("travel_operator_integrations") as any)
        .select("provider_code, operator_slug, engine_type, is_active")
        .eq("store_id", identity.store_id)
        .eq("is_active", true);

      const configuredOperators: InfoTravelOperatorSlug[] = [];
      const allOperatorSlugs: InfoTravelOperatorSlug[] = [
        "infotravel_default",
        "orinter",
        "frt",
        "incomum",
        "cativa",
        "befly",
        "confianca",
      ];
      const activeList = Array.isArray(creds) ? creds : [];

      for (const row of activeList) {
        const p = String(row.provider || "").toLowerCase();
        if (p === "infotravel") {
          configuredOperators.push(...allOperatorSlugs);
        } else if (p.startsWith("infotravel_")) {
          const slug = p.replace("infotravel_", "") as InfoTravelOperatorSlug;
          if (!configuredOperators.includes(slug)) {
            configuredOperators.push(slug);
          }
        }
      }

      const activeOps = Array.isArray(opRows) ? opRows : [];
      for (const row of activeOps) {
        const code = String(row.provider_code || "").toLowerCase();
        const opSlug = String(row.operator_slug || "").toLowerCase();
        if (code === "infotravel" || row.engine_type === "infotravel_v1") {
          if (opSlug && allOperatorSlugs.includes(opSlug as InfoTravelOperatorSlug)) {
            if (!configuredOperators.includes(opSlug as InfoTravelOperatorSlug)) {
              configuredOperators.push(opSlug as InfoTravelOperatorSlug);
            }
          } else {
            configuredOperators.push(...allOperatorSlugs);
          }
        } else if (allOperatorSlugs.includes(code as InfoTravelOperatorSlug)) {
          if (!configuredOperators.includes(code as InfoTravelOperatorSlug)) {
            configuredOperators.push(code as InfoTravelOperatorSlug);
          }
        } else if (code.startsWith("infotravel_")) {
          const stripped = code.replace("infotravel_", "") as InfoTravelOperatorSlug;
          if (allOperatorSlugs.includes(stripped) && !configuredOperators.includes(stripped)) {
            configuredOperators.push(stripped);
          }
        }
      }

      const { data: errorLogs } = await supabase
        .from("audit_logs")
        .select("id, created_at, entity_id, payload_snapshot")
        .eq("store_id", identity.store_id)
        .eq("action", "INFOTRAVEL_API_ERROR")
        .order("created_at", { ascending: false })
        .limit(10);

      const recentErrors = (Array.isArray(errorLogs) ? errorLogs : []).map((log: any) => ({
        id: String(log.id),
        createdAt: String(log.created_at || ""),
        operatorSlug: String(log.payload_snapshot?.operatorSlug || log.entity_id || "infotravel"),
        endpoint: String(log.payload_snapshot?.endpoint || "/api/v1"),
        errorMessage: String(log.payload_snapshot?.errorMessage || "Erro de comunicação com a API InfoTravel"),
      }));

      return {
        isConfigured: configuredOperators.length > 0,
        configuredOperators: Array.from(new Set(configuredOperators)),
        hubSettingsUrl: "/workspace/configuracoes/integracoes",
        recentErrors,
      };
    } catch {
      return {
        isConfigured: false,
        configuredOperators: [],
        hubSettingsUrl: "/workspace/configuracoes/integracoes",
        recentErrors: [],
      };
    }
  },
);

export const infotravelSearchPackages = createServerFn({ method: "POST" })
  .validator(
    z.object({
      destination: z.string().min(2),
      departureDate: z.string().min(8),
      returnDate: z.string().min(8),
      adults: z.number().min(1).default(2),
      childrenAges: z.array(z.number()).optional().default([]),
      roomOccupancies: z.array(InfoTravelRoomOccupancySchema).min(1).max(8).optional(),
      operatorSlug: z
        .string()
        .trim()
        .min(2)
        .max(50)
        .regex(/^[a-z0-9][a-z0-9_-]{1,48}$/i)
        .optional()
        .default("orinter"),
    }),
  )
  .handler(async ({ data }): Promise<InfoTravelPackageAvailItem[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const safeDestination = sanitizeInfotravelSearchText(data.destination);
    const roomOccupancies = normalizeInfoTravelRoomOccupancies(data);
    const quoteSessionId = await createCanonicalQuoteSession({
      agencyId: identity.store_id,
      userId: identity.id,
      productType: "package",
      payload: {
        destination: safeDestination,
        departureDate: data.departureDate,
        returnDate: data.returnDate,
        roomOccupancies,
        operatorSlug: data.operatorSlug,
      },
    });
    const startedAt = Date.now();

    try {
      const packages: InfoTravelPackageAvailItem[] = await withInfotravelResilience(
        {
          storeId: identity.store_id,
          operatorSlug: data.operatorSlug,
          action: "packageAvail",
          params: { ...data, destination: safeDestination, roomOccupancies },
        },
        async () => {
          const creds = await resolveStoreInfotravelCredentials(identity.store_id, data.operatorSlug);
          if (!creds) {
            await recordInfotravelApiError(
              identity,
              data.operatorSlug,
              "/api/v1/utility/packageAvail",
              `Credenciais InfoTravel (${data.operatorSlug.toUpperCase()}) não configuradas no Hub de Integrações.`,
            );
            throw new InfotravelNotConfiguredError();
          }

          const startDate = new Date(data.departureDate);
          const endDate = new Date(data.returnDate);
          const nights = Math.max(
            1,
            Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)),
          );

          const endpoint = `${creds.baseUrl}/api/v1/utility/packageAvail`;
          let res: Response;
          try {
            res = await fetch(endpoint, {
              method: "POST",
              headers: creds.authHeader,
              body: JSON.stringify({
                destination: safeDestination,
                departure: data.departureDate,
                arrival: data.returnDate,
                occupancies: roomOccupancies,
                operator: data.operatorSlug,
              }),
            });
          } catch (networkErr: any) {
            const msg = `Falha de conexão com InfoTravel (${data.operatorSlug.toUpperCase()}): ${networkErr?.message || "Erro de rede"}`;
            await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg);
            throw new Error(msg);
          }

          if (!res.ok) {
            const errText = await res.text().catch(() => "");
            const msg = `Erro HTTP ${res.status} na API InfoTravel (${data.operatorSlug.toUpperCase()}): ${errText.slice(0, 180) || res.statusText}`;
            await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg, res.status);
            throw new Error(msg);
          }

          const json = await res.json();
          const list = Array.isArray(json?.packageAvail) ? json.packageAvail : [];
          return list.flatMap((pkg: any) => {
            const id = typeof pkg.id === "string" ? pkg.id.trim() : "";
            const packageName = typeof pkg.name === "string" ? pkg.name.trim() : "";
            const priceTotalBrl = Number(pkg.price?.amount);
            if (!id || !packageName || !Number.isFinite(priceTotalBrl) || priceTotalBrl <= 0) return [];
            return [{
              id,
              operatorSlug: data.operatorSlug,
              packageName,
              destinationName: safeDestination,
              departureDate: data.departureDate,
              returnDate: data.returnDate,
              nights,
              includesFlight: Boolean(pkg.includesFlight),
              includesHotel: Boolean(pkg.includesHotel),
              includesTransfer: Boolean(pkg.includesTransfer),
              hotelName: typeof pkg.hotel?.name === "string" ? pkg.hotel.name : "",
              boardType: typeof pkg.board?.name === "string" ? pkg.board.name : "",
              priceTotalBrl,
              taxesBrl: Math.max(0, Number(pkg.taxes?.amount) || 0),
              commissionPercent: Math.max(0, Number(pkg.commissionPercent) || 0),
              imageUrl: typeof pkg.hotel?.imageUrl === "string" ? pkg.hotel.imageUrl : typeof pkg.imageUrl === "string" ? pkg.imageUrl : null,
              description: typeof pkg.description === "string" ? pkg.description : null,
            }];
          });
        },
      );

      await recordCanonicalProviderExecution({
        quoteSessionId,
        providerCode: `infotravel_${data.operatorSlug}`,
        latencyMs: Date.now() - startedAt,
        status: packages.length > 0 ? "success" : "no_availability",
        cacheHit: false,
      });

      const normalizedOffers: TravelOfferDTO[] = packages.map((pkg) => {
        const netCents = Math.max(0, Math.round((pkg.priceTotalBrl - pkg.taxesBrl) * 100));
        const commPct = Math.max(0, Number(pkg.commissionPercent) || 0);
        const commCents = commPct > 0 ? Math.round((netCents * commPct) / 100) : 0;
        const isGrossApi = commPct > 0;
        return {
          offer_id: pkg.id,
          provider_code: "infotravel",
          product_type: "package",
          pricing: {
            net_amount_cents: netCents,
            tax_amount_cents: Math.round(pkg.taxesBrl * 100),
            supplier_fee_cents: 0,
            agency_markup_cents: 0,
            service_fee_cents: 0,
            selling_total_cents: Math.round(pkg.priceTotalBrl * 100),
            currency: "BRL",
            fare_pricing_mode: isGrossApi ? "gross" : "net",
            embedded_commission_pct: commPct,
            embedded_commission_cents: commCents,
            pricing_source: isGrossApi ? "api_gross" : "api_net",
          },
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        revalidate_required: true,
        policy_status: "within_policy",
        policy_violation_reasons: [],
        rules: { fare_family: pkg.boardType || undefined },
        details: {
          origin: null,
          destination: pkg.destinationName,
          departure_date: pkg.departureDate,
          return_date: pkg.returnDate,
          package_name: pkg.packageName,
          hotel_name: pkg.hotelName,
          description: pkg.description,
          image_url: pkg.imageUrl,
        },
        raw_snapshot_ref: pkg.id,
        };
      });
      const snapshotIds = await persistCanonicalOfferSnapshots({ quoteSessionId, offers: normalizedOffers });
      await finalizeCanonicalQuoteSession({
        quoteSessionId,
        providerCount: 1,
        successfulProviderCount: packages.length > 0 ? 1 : 0,
        failedProviderCount: 0,
        status: "completed",
      });

      return packages.map((pkg) => ({ ...pkg, quoteSessionId, offerSnapshotId: snapshotIds.get(pkg.id) }));
    } catch (error) {
      await recordCanonicalProviderExecution({
        quoteSessionId,
        providerCode: `infotravel_${data.operatorSlug}`,
        latencyMs: Date.now() - startedAt,
        status: "error",
        errorCode: error instanceof Error ? error.name : "INFOTRAVEL_SEARCH_FAILED",
        cacheHit: false,
      }).catch(() => undefined);
      await finalizeCanonicalQuoteSession({
        quoteSessionId,
        providerCount: 1,
        successfulProviderCount: 0,
        failedProviderCount: 1,
        status: "failed",
      }).catch(() => undefined);
      throw error;
    }
  });

export const infotravelSearchAllotments = createServerFn({ method: "POST" })
  .validator(
    z.object({
      originCode: z.string().min(3),
      destinationCode: z.string().min(3),
      monthYear: z.string().optional(),
      operatorSlug: z
        .string()
        .trim()
        .min(2)
        .max(50)
        .regex(/^[a-z0-9][a-z0-9_-]{1,48}$/i)
        .optional()
        .default("orinter"),
    }),
  )
  .handler(async ({ data }): Promise<InfoTravelAllotmentGroupItem[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const safeOrigin = sanitizeInfotravelSearchText(data.originCode, 10).toUpperCase().slice(0, 3);
    const safeDestination = sanitizeInfotravelSearchText(data.destinationCode, 10).toUpperCase().slice(0, 3);

    return await withInfotravelResilience(
      {
        storeId: identity.store_id,
        operatorSlug: data.operatorSlug,
        action: "allotment",
        params: { ...data, originCode: safeOrigin, destinationCode: safeDestination },
      },
      async () => {
        const creds = await resolveStoreInfotravelCredentials(identity.store_id, data.operatorSlug);
        if (!creds) {
          await recordInfotravelApiError(
            identity,
            data.operatorSlug,
            "/api/v1/avail/allotment",
            `Credenciais InfoTravel (${data.operatorSlug.toUpperCase()}) não configuradas no Hub de Integrações.`,
          );
          throw new InfotravelNotConfiguredError();
        }

        const endpoint = `${creds.baseUrl}/api/v1/avail/allotment`;
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: "POST",
            headers: creds.authHeader,
            body: JSON.stringify({
              origin: safeOrigin,
              destination: safeDestination,
              monthYear: data.monthYear,
              operator: data.operatorSlug,
            }),
          });
        } catch (networkErr: any) {
          const msg = `Falha de conexão com InfoTravel Bloqueios (${data.operatorSlug.toUpperCase()}): ${networkErr?.message || "Erro de rede"}`;
          await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg);
          throw new Error(msg);
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          const msg = `Erro HTTP ${res.status} em Bloqueios InfoTravel (${data.operatorSlug.toUpperCase()}): ${errText.slice(0, 180) || res.statusText}`;
          await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg, res.status);
          throw new Error(msg);
        }

        const json = await res.json();
        const list = Array.isArray(json?.allotments) ? json.allotments : [];
        return list.map((item: any, idx: number) => ({
          id: String(item.id || `BLK-${idx + 1}`),
          operatorSlug: data.operatorSlug,
          groupCode: String(item.groupCode || ""),
          title: String(item.title || ""),
          originCode: String(item.originCode || safeOrigin),
          destinationCode: String(item.destinationCode || safeDestination),
          departureDate: String(item.departureDate || ""),
          returnDate: String(item.returnDate || ""),
          airline: String(item.airline || ""),
          seatsTotal: Number(item.seatsTotal || 0),
          seatsRemaining: Number(item.seatsRemaining || 0),
          netTariffBrl: Number(item.netTariffBrl || 0),
          taxesBrl: Number(item.taxesBrl || 0),
          timelimitHoldHours: Number(item.timelimitHoldHours || 0),
        }));
      },
    );
  });

export const infotravelSearchInsurances = createServerFn({ method: "POST" })
  .validator(
    z.object({
      destinationRegion: z.enum([
        "brasil",
        "america_latina",
        "estados_unidos_canada",
        "europa_schengen",
        "mundo_inteiro",
      ]),
      departureDate: z.string().min(8),
      returnDate: z.string().min(8),
      passengersCount: z.number().min(1).default(2),
    }),
  )
  .handler(async ({ data }): Promise<InfoTravelInsuranceQuoteItem[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    return await withInfotravelResilience(
      {
        storeId: identity.store_id,
        operatorSlug: "infotravel_default",
        action: "insurance",
        params: data,
      },
      async () => {
        const creds = await resolveStoreInfotravelCredentials(identity.store_id, "infotravel_default");
        if (!creds) {
          await recordInfotravelApiError(
            identity,
            "infotravel_default",
            "/api/v1/avail/insurance",
            "Credenciais InfoTravel Seguro Viagem não configuradas no Hub de Integrações.",
          );
          throw new InfotravelNotConfiguredError();
        }

        const endpoint = `${creds.baseUrl}/api/v1/avail/insurance`;
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: "POST",
            headers: creds.authHeader,
            body: JSON.stringify(data),
          });
        } catch (networkErr: any) {
          const msg = `Falha de conexão com InfoTravel Seguro Viagem: ${networkErr?.message || "Erro de rede"}`;
          await recordInfotravelApiError(identity, "infotravel_default", endpoint, msg);
          throw new Error(msg);
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          const msg = `Erro HTTP ${res.status} na API InfoTravel Seguro Viagem: ${errText.slice(0, 180) || res.statusText}`;
          await recordInfotravelApiError(identity, "infotravel_default", endpoint, msg, res.status);
          throw new Error(msg);
        }

        const json = await res.json();
        const list = Array.isArray(json?.insurances) ? json.insurances : [];
        return list.map((item: any, idx: number) => ({
          id: String(item.id || `INS-${idx + 1}`),
          providerName: String(item.providerName || ""),
          planName: String(item.planName || ""),
          coverageMedicalUsd: Number(item.coverageMedicalUsd || 0),
          coverageBaggageUsd: Number(item.coverageBaggageUsd || 0),
          includesCovid: Boolean(item.includesCovid),
          pricePerPassengerBrl: Number(item.pricePerPassengerBrl || 0),
          totalPriceBrl: Number(item.totalPriceBrl || 0),
        }));
      },
    );
  });

export const infotravelSearchCarRentals = createServerFn({ method: "POST" })
  .validator(
    z.object({
      pickupAirportOrCity: z.string().min(2),
      pickupDate: z.string().min(8),
      dropoffDate: z.string().min(8),
    }),
  )
  .handler(async ({ data }): Promise<InfoTravelCarRentalQuoteItem[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const safePickup = sanitizeInfotravelSearchText(data.pickupAirportOrCity);

    return await withInfotravelResilience(
      {
        storeId: identity.store_id,
        operatorSlug: "infotravel_default",
        action: "car",
        params: { ...data, pickupAirportOrCity: safePickup },
      },
      async () => {
        const creds = await resolveStoreInfotravelCredentials(identity.store_id, "infotravel_default");
        if (!creds) {
          await recordInfotravelApiError(
            identity,
            "infotravel_default",
            "/api/v1/avail/car",
            "Credenciais InfoTravel Locação de Carros não configuradas no Hub de Integrações.",
          );
          throw new InfotravelNotConfiguredError();
        }

        const endpoint = `${creds.baseUrl}/api/v1/avail/car`;
        let res: Response;
        try {
          res = await fetch(endpoint, {
            method: "POST",
            headers: creds.authHeader,
            body: JSON.stringify({ ...data, pickupAirportOrCity: safePickup }),
          });
        } catch (networkErr: any) {
          const msg = `Falha de conexão com InfoTravel Carros: ${networkErr?.message || "Erro de rede"}`;
          await recordInfotravelApiError(identity, "infotravel_default", endpoint, msg);
          throw new Error(msg);
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          const msg = `Erro HTTP ${res.status} na API InfoTravel Carros: ${errText.slice(0, 180) || res.statusText}`;
          await recordInfotravelApiError(identity, "infotravel_default", endpoint, msg, res.status);
          throw new Error(msg);
        }

        const json = await res.json();
        const list = Array.isArray(json?.cars) ? json.cars : [];
        return list.map((item: any, idx: number) => ({
          id: String(item.id || `CAR-${idx + 1}`),
          rentalCompany: String(item.rentalCompany || ""),
          vehicleCategory: String(item.vehicleCategory || ""),
          vehicleModelExample: String(item.vehicleModelExample || ""),
          transmission: item.transmission === "Manual" ? "Manual" : "Automático",
          includesUnlimitedMileage: Boolean(item.includesUnlimitedMileage),
          includesFullProtection: Boolean(item.includesFullProtection),
          pickupLocation: String(item.pickupLocation || safePickup),
          dropoffLocation: String(item.dropoffLocation || safePickup),
          dailyRateBrl: Number(item.dailyRateBrl || 0),
          totalRateBrl: Number(item.totalRateBrl || 0),
        }));
      },
    );
  });

export interface InfoTravelHistoricalBookingSyncedItem {
  externalBookingCode: string;
  operatorSlug: InfoTravelOperatorSlug;
  clientFullName: string;
  clientDocumentCpf: string;
  clientPhone: string;
  clientEmail: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  totalSaleBrl: number;
  supplierNetBrl: number;
  agencyCommissionBrl: number;
  approvedCreditLimitBrl: number;
  financingStatus: string;
}

export const infotravelImportHistoricalBookingsBatch = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      operatorSlug: z
        .string()
        .trim()
        .min(2)
        .max(50)
        .regex(/^[a-z0-9][a-z0-9_-]{1,48}$/i)
        .default("orinter"),
      dateFrom: z.string().min(8),
      dateTo: z.string().min(8),
    }),
  )
  .handler(async ({ data }): Promise<{
    operatorSlug: InfoTravelOperatorSlug;
    syncedCount: number;
    bookings: InfoTravelHistoricalBookingSyncedItem[];
  }> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const creds = await resolveStoreInfotravelCredentials(identity.store_id, data.operatorSlug);
    if (!creds) {
      await recordInfotravelApiError(
        identity,
        data.operatorSlug,
        "/api/v1/booking/search",
        `Tentativa de sincronizar reservas históricas sem chave InfoTravel (${data.operatorSlug.toUpperCase()}) configurada no Hub de Integrações.`,
      );
      throw new InfotravelNotConfiguredError();
    }

    const endpoint = `${creds.baseUrl}${creds.rawPayload.import_booking_path || "/api/v1/booking/search"}`;
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: creds.authHeader,
        body: JSON.stringify({
          operator: data.operatorSlug,
          dateFrom: data.dateFrom,
          dateTo: data.dateTo,
        }),
      });
    } catch (networkErr: any) {
      const msg = `Falha de conexão com a API da operadora ${data.operatorSlug.toUpperCase()}: ${networkErr?.message || "Erro de rede"}`;
      await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg);
      throw new Error(msg);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const msg = `Erro HTTP ${res.status} ao sincronizar base histórica da operadora ${data.operatorSlug.toUpperCase()}: ${errText.slice(0, 180) || res.statusText}`;
      await recordInfotravelApiError(identity, data.operatorSlug, endpoint, msg, res.status);
      throw new Error(msg);
    }

    const json = await res.json();
    const rawBookings = Array.isArray(json?.bookings) ? json.bookings : [];
    const bookings: InfoTravelHistoricalBookingSyncedItem[] = rawBookings.map((b: any) => ({
      externalBookingCode: String(b.externalBookingCode || b.bookingCode || ""),
      operatorSlug: data.operatorSlug,
      clientFullName: String(b.clientFullName || b.client?.name || ""),
      clientDocumentCpf: String(b.clientDocumentCpf || b.client?.cpf || ""),
      clientPhone: String(b.clientPhone || b.client?.phone || ""),
      clientEmail: String(b.clientEmail || b.client?.email || ""),
      destination: String(b.destination || ""),
      departureDate: String(b.departureDate || ""),
      returnDate: String(b.returnDate || ""),
      totalSaleBrl: Number(b.totalSaleBrl || 0),
      supplierNetBrl: Number(b.supplierNetBrl || 0),
      agencyCommissionBrl: Number(b.agencyCommissionBrl || 0),
      approvedCreditLimitBrl: Number(b.approvedCreditLimitBrl || 0),
      financingStatus: String(b.financingStatus || "Sincronizado via API InfoTravel"),
    }));

    return {
      operatorSlug: data.operatorSlug,
      syncedCount: bookings.length,
      bookings,
    };
  });

// ============================================================================
// 6. BUSCA REAL DE MALHA AÉREA GDS + BANCO LOCAL (ERRADICAÇÃO DE MOCKS)
// ============================================================================

export interface AgencyGdsFlightOfferDTO {
  airline: string;
  flightNumber: string;
  departureTime: string;
  departureAirport: string;
  arrivalTime: string;
  arrivalAirport: string;
  duration: string;
  stops: number;
  stopsDescription?: string;
  baggageIncluded?: boolean;
  priceCents: number;
  pricePerPersonCents: number;
  conditions: string;
  isBestOption: boolean;
  isCheapest: boolean;
  source: "wooba_gds";
  quoteSessionId?: string;
  offerSnapshotId?: string;
}

export const searchAgencyGdsFlightsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      origin: z.string().min(2),
      destination: z.string().min(2),
      departureDate: z.string().min(8),
      returnDate: z.string().optional(),
      passengers: z.number().min(1).default(2),
    }),
  )
  .handler(async ({ data }): Promise<{
    isWoobaConfigured: boolean;
    offers: AgencyGdsFlightOfferDTO[];
    statusMessage?: string;
    quoteSessionId: string;
  }> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const originClean = sanitizeInfotravelSearchText(data.origin, 40);
    const destClean = sanitizeInfotravelSearchText(data.destination, 40);
    const originIata = originClean.match(/\(([A-Z]{3})\)/)?.[1] || originClean.slice(0, 3).toUpperCase();
    const destIata = destClean.match(/\(([A-Z]{3})\)/)?.[1] || destClean.slice(0, 3).toUpperCase();
    const pax = Math.max(1, data.passengers);

    const offers: AgencyGdsFlightOfferDTO[] = [];
    let isWoobaConfigured = false;
    let statusMessage: string | undefined;
    const quoteSessionId = await createCanonicalQuoteSession({
      agencyId: identity.store_id,
      userId: identity.id,
      productType: "flight",
      payload: {
        origin: originIata,
        destination: destIata,
        departureDate: data.departureDate,
        returnDate: data.returnDate || null,
        passengers: pax,
      },
    });
    const startedAt = Date.now();

    // Voo isolado tem canal único: Wooba. InfoTravel permanece reservado à composição de pacotes.
    try {
      const gdsFlights = await searchWoobaFlights({
        agencyId: identity.store_id,
        originIata,
        destinationIata: destIata,
        departureDate: data.departureDate,
        returnDate: data.returnDate,
        adultsCount: pax,
      });
      isWoobaConfigured = true;

      await recordCanonicalProviderExecution({
        quoteSessionId,
        providerCode: "wooba",
        latencyMs: Date.now() - startedAt,
        status: gdsFlights.length > 0 ? "success" : "no_availability",
        cacheHit: false,
      });
      const snapshotIds = await persistCanonicalOfferSnapshots({
        quoteSessionId,
        offers: gdsFlights,
      });

      for (const offer of gdsFlights) {
        const details = offer.details || {};
        offers.push({
          airline: String(details.carrier_name || ""),
          flightNumber: String(details.flight_number || ""),
          departureTime: String(details.departure_time || ""),
          departureAirport: String(details.origin || originIata),
          arrivalTime: String(details.arrival_time || ""),
          arrivalAirport: String(details.destination || destIata),
          duration: details.duration_minutes ? `${details.duration_minutes} min` : "",
          stops: Number(details.stops_count || 0),
          stopsDescription: Number(details.stops_count || 0) === 0 ? "Direto" : `${details.stops_count} parada(s)`,
          baggageIncluded: offer.rules.baggage_allowance
            ? !String(offer.rules.baggage_allowance).startsWith("0PC")
            : undefined,
          priceCents: offer.pricing.selling_total_cents,
          pricePerPersonCents: Math.round(offer.pricing.selling_total_cents / pax),
          conditions: offer.rules.fare_family || "",
          isBestOption: false,
          isCheapest: false,
          source: "wooba_gds",
          quoteSessionId,
          offerSnapshotId: snapshotIds.get(offer.offer_id),
        });
      }
      await finalizeCanonicalQuoteSession({
        quoteSessionId,
        providerCount: 1,
        successfulProviderCount: gdsFlights.length > 0 ? 1 : 0,
        failedProviderCount: 0,
        status: "completed",
      });
    } catch (err) {
      await recordCanonicalProviderExecution({
        quoteSessionId,
        providerCode: "wooba",
        latencyMs: Date.now() - startedAt,
        status: "error",
        errorCode: err instanceof Error ? err.name : "WOOBA_SEARCH_FAILED",
        cacheHit: false,
      }).catch(() => undefined);
      await finalizeCanonicalQuoteSession({
        quoteSessionId,
        providerCount: 1,
        successfulProviderCount: 0,
        failedProviderCount: 1,
        status: "failed",
      }).catch(() => undefined);
      statusMessage = err instanceof Error ? err.message : "Não foi possível consultar o Wooba nesta tentativa.";
    }

    if (offers.length > 0) {
      const priced = offers.filter((o) => o.priceCents > 0);
      if (priced.length > 0) {
        const minPrice = Math.min(...priced.map((o) => o.priceCents));
        priced.forEach((o, idx) => {
          if (o.priceCents === minPrice) o.isCheapest = true;
          if (idx === 0) o.isBestOption = true;
        });
      } else {
        offers[0].isBestOption = true;
      }
    }

    return {
      isWoobaConfigured,
      offers,
      statusMessage,
      quoteSessionId,
    };
  });

// ============================================================================
// 7. AUTO-SERVICE NA VITRINE PÚBLICA (BUSCA EM TEMPO REAL DE PACOTES, HOTÉIS E VOOS)
// ============================================================================

export interface PublicTourismAutoServiceItemDTO {
  id: string;
  category:
    | "packages"
    | "hotels"
    | "flights"
    | "bus"
    | "cars"
    | "activities"
    | "insurance"
    | "cruises";
  title: string;
  subtitle: string;
  origin?: string;
  originIata?: string;
  destination: string;
  destinationIata?: string;
  departureDate?: string;
  returnDate?: string;
  nights?: number;
  priceCents: number;
  badge?: string;
  includes: string[];
  imageUrl?: string | null;
  slug?: string | null;
  source: "infotravel_live" | "wooba_live" | "agency_catalog";
  dailyRateBrl?: number;
  totalThreeDaysBrl?: number;
  freeCancellation?: boolean;
  paymentTiming?: "pay_at_pickup" | "pay_now";
  pickupLocation?: string;
  rentalCompany?: string;
  transmission?: "Automático" | "Manual";
  airline?: string;
  carrierName?: string;
  stopsCount?: number;
  stopsDescription?: string;
  departureTime?: string;
  arrivalTime?: string;
  fareFamily?: string;
  baggageIncluded?: boolean;
  roomsCount?: number;
}

export const publicTourismAutoServiceSearchFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      service: z
        .enum([
          "packages",
          "hotels",
          "flights",
          "bus",
          "cars",
          "activities",
          "insurance",
          "cruises",
        ])
        .default("packages"),
      origin: z.string().optional().default(""),
      originIata: z.string().optional().default(""),
      destination: z.string().min(2),
      destinationIata: z.string().optional().default(""),
      departureDate: z.string().optional().default(""),
      returnDate: z.string().optional().default(""),
      cabinClass: z
        .enum(["economy", "premium_economy", "business", "first"])
        .optional()
        .default("economy"),
      guests: z.string().optional().default("2 Adultos"),
      rooms: z
        .array(
          z.object({
            adults: z.number().int().min(1).max(10),
            childrenAges: z.array(z.number().int().min(0).max(17)).max(8).default([]),
          }),
        )
        .max(6)
        .optional(),
    }),
  )
  .handler(async ({ data }): Promise<{
    results: PublicTourismAutoServiceItemDTO[];
    infotravelLiveActive: boolean;
    woobaLiveActive: boolean;
  }> => {
    const safeDest = sanitizePostgrestFilterValue(data.destination, 60);
    const safeOrigin = sanitizePostgrestFilterValue(data.origin || "", 60);
    const originIataClean = sanitizePostgrestFilterValue(data.originIata || "", 6).toUpperCase().slice(0, 3);
    const destIataClean = sanitizePostgrestFilterValue(data.destinationIata || "", 6).toUpperCase().slice(0, 3);
    const cabinClass = data.cabinClass || "economy";
    const normalizedRooms =
      Array.isArray(data.rooms) && data.rooms.length > 0
        ? data.rooms.map((r) => ({
            adults: Math.max(1, Number(r.adults || 1)),
            childrenAges: Array.isArray(r.childrenAges) ? r.childrenAges : [],
          }))
        : [{ adults: 2, childrenAges: [] }];
    const totalAdults = normalizedRooms.reduce((sum, r) => sum + r.adults, 0);
    const totalChildren = normalizedRooms.reduce((sum, r) => sum + r.childrenAges.length, 0);
    const scopeKey = `public_autoservice:${data.storeId || "global"}:${data.service}`;

    // Proteção Anti-Bot/Anti-Scraping na vitrine pública (máx 12 buscas/min por escopo)
    checkRateLimit(scopeKey, 12);

    const db = getServerClient();
    const results: PublicTourismAutoServiceItemDTO[] = [];
    let infotravelLiveActive = false;
    let woobaLiveActive = false;

    // 1. Se houver storeId e a agência tiver credenciais InfoTravel configuradas, consulta em tempo real com cache de 15min
    if (data.storeId && data.departureDate && data.returnDate) {
      try {
        const creds = (await resolveStoreInfotravelCredentials(data.storeId, "orinter"))
          || (await resolveStoreInfotravelCredentials(data.storeId, "infotravel_default"));
        if (creds) {
          const activeOp = (creds.rawPayload?.operator || "orinter") as InfoTravelOperatorSlug;
          infotravelLiveActive = true;
          if (data.service === "packages" || data.service === "hotels") {
            const livePackages = await withInfotravelResilience(
              {
                storeId: data.storeId,
                operatorSlug: activeOp,
                action: `public_${data.service}`,
                params: {
                  destination: safeDest,
                  departureDate: data.departureDate,
                  returnDate: data.returnDate,
                  rooms: normalizedRooms,
                },
                maxRequestsPerMin: 12,
              },
              async () => {
                const res = await fetch(`${creds.baseUrl}/api/v1/utility/packageAvail`, {
                  method: "POST",
                  headers: creds.authHeader,
                  body: JSON.stringify({
                    origin: originIataClean || safeOrigin || undefined,
                    destination: destIataClean || safeDest,
                    departure: data.departureDate,
                    arrival: data.returnDate,
                    occupancies: normalizedRooms,
                    operator: activeOp,
                  }),
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                return Array.isArray(json?.packageAvail) ? json.packageAvail : [];
              },
            );

            for (const pkg of livePackages.slice(0, 8)) {
              const title = String(pkg.name || pkg.hotel?.name || "").trim();
              const priceCents = Math.round(Number(pkg.price?.amount || 0) * 100);
              if (!title || priceCents <= 0) continue;
              results.push({
                id: String(pkg.id || crypto.randomUUID()),
                category: data.service,
                title,
                subtitle: String(pkg.hotel?.name || pkg.board?.name || safeDest),
                origin: safeOrigin || undefined,
                originIata: originIataClean || undefined,
                destination: safeDest,
                destinationIata: destIataClean || undefined,
                departureDate: data.departureDate,
                returnDate: data.returnDate,
                priceCents,
                badge: "Disponibilidade Tempo Real",
                includes: [
                  pkg.includesFlight === true ? "Aéreo Ida e Volta" : null,
                  pkg.includesHotel === true || Boolean(pkg.hotel?.name) ? "Hospedagem Confirmada" : null,
                  pkg.board?.name ? String(pkg.board.name) : null,
                  pkg.includesTransfer === true ? "Transfer Regular" : null,
                ].filter(Boolean) as string[],
                imageUrl: null,
                source: "infotravel_live",
                roomsCount: normalizedRooms.length,
              });
            }
          }
        }
      } catch {
        // Prossegue de forma transparente com o catálogo real do banco de dados
      }
    }

    // 1.a Voos & Ônibus ao vivo via Wooba Travellink (Canal B2C escopado por loja)
    if (data.storeId && data.departureDate) {
      if (data.service === "flights" && originIataClean.length === 3 && destIataClean.length === 3) {
        try {
          const gdsFlights = await searchWoobaFlights({
            agencyId: data.storeId,
            originIata: originIataClean,
            destinationIata: destIataClean,
            departureDate: data.departureDate,
            returnDate: data.returnDate || undefined,
            adultsCount: totalAdults,
            childrenCount: totalChildren,
            cabinClass,
          });
          if (Array.isArray(gdsFlights) && gdsFlights.length > 0) {
            woobaLiveActive = true;
            for (const offer of gdsFlights.slice(0, 8)) {
              const details = (offer as any).details || {};
              const priceCents = Number(offer?.pricing?.selling_total_cents || 0);
              if (priceCents <= 0) continue;
              const carrier = String(details.carrier_name || details.airline || "Companhia Aérea");
              const flightNum = String(details.flight_number || "").trim();
              const stopsCount = Number(details.stops_count || 0);
              results.push({
                id: String(offer.offer_id || crypto.randomUUID()),
                category: "flights",
                title: `${carrier}${flightNum ? ` · Voo ${flightNum}` : ""} (${originIataClean} → ${destIataClean})`,
                subtitle: `${details.departure_time || "--:--"} → ${details.arrival_time || "--:--"} · ${stopsCount === 0 ? "Voo Direto" : `${stopsCount} parada(s)`}`,
                origin: safeOrigin || originIataClean,
                originIata: originIataClean,
                destination: safeDest,
                destinationIata: destIataClean,
                departureDate: data.departureDate,
                returnDate: data.returnDate || undefined,
                priceCents,
                badge: "Wooba Aéreo Ao Vivo",
                includes: [
                  offer.rules?.fare_family || "Tarifa GDS",
                  offer.rules?.baggage_allowance ? `Bagagem: ${offer.rules.baggage_allowance}` : null,
                ].filter(Boolean) as string[],
                imageUrl: null,
                source: "wooba_live",
                airline: carrier,
                stopsCount,
                stopsDescription: stopsCount === 0 ? "Direto" : `${stopsCount} parada(s)`,
                departureTime: details.departure_time ? String(details.departure_time) : undefined,
                arrivalTime: details.arrival_time ? String(details.arrival_time) : undefined,
                fareFamily: offer.rules?.fare_family || undefined,
                baggageIncluded: Boolean(
                  offer.rules?.baggage_allowance && !String(offer.rules.baggage_allowance).startsWith("0PC"),
                ),
              });
            }
          }
        } catch {
          // Agência sem Wooba configurado ou indisponível: segue sem fabricar voos fictícios
        }
      }

      if (data.service === "bus" && safeOrigin && safeDest) {
        try {
          const busRoutes = await searchWoobaBusRoutes({
            agencyId: data.storeId,
            originTerminalCityId: originIataClean || safeOrigin,
            destinationTerminalCityId: destIataClean || safeDest,
            departureDate: data.departureDate,
          });
          if (Array.isArray(busRoutes) && busRoutes.length > 0) {
            woobaLiveActive = true;
            for (const route of busRoutes.slice(0, 8)) {
              const priceCents = Number((route as any).priceCents || (route as any).sellingTotalCents || 0);
              if (priceCents <= 0) continue;
              const company = String((route as any).companyName || "Viação Rodoviária");
              results.push({
                id: String((route as any).tripScheduleId || crypto.randomUUID()),
                category: "bus",
                title: `${company} · ${safeOrigin} → ${safeDest}`,
                subtitle: `${(route as any).departureTime || "Horário programado"} · ${(route as any).seatClass || "Convencional"}`,
                origin: safeOrigin,
                destination: safeDest,
                departureDate: data.departureDate,
                priceCents,
                badge: "Wooba Rodoviário",
                includes: [(route as any).seatClass || "Leito / Executivo"].filter(Boolean),
                imageUrl: null,
                source: "wooba_live",
                carrierName: company,
              });
            }
          }
        } catch {
          // Sem credenciais rodoviárias: prossegue honestamente
        }
      }
    }

    // 1.b Busca de Locação de Carros B2C via InfoTravel (100% real, sem frota estática e sem exigir sessão staff)
    if (data.service === "cars") {
      const pickupDate = data.departureDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const dropoffDate = data.returnDate || new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
      if (data.storeId) {
        try {
          const creds = (await resolveStoreInfotravelCredentials(data.storeId, "infotravel_default"))
            || (await resolveStoreInfotravelCredentials(data.storeId, "orinter"));
          if (creds) {
            const endpoint = `${creds.baseUrl}/api/v1/avail/car`;
            const res = await fetch(endpoint, {
              method: "POST",
              headers: creds.authHeader,
              body: JSON.stringify({ pickupAirportOrCity: safeDest, pickupDate, dropoffDate }),
            });
            if (res.ok) {
              const json = await res.json();
              const list = Array.isArray(json?.cars) ? json.cars : [];
              if (list.length > 0) {
                infotravelLiveActive = true;
                const { loadSupplierMarkupPolicyForStore } = await import("./travel-suppliers.functions");
                const { resolveSupplierChannelMarkup } = await import("@/lib/travel-pricing");
                const supplierPolicy = await loadSupplierMarkupPolicyForStore(
                  getServerClient(),
                  data.storeId,
                  "infotravel",
                );
                const channelFallbackPct = resolveChannelMarkupPercent(
                  creds.defaultMarkupPercent,
                  creds.channelMarkups,
                  "app",
                );
                const resolvedPricing = resolveSupplierChannelMarkup({
                  channel: "app",
                  supplier: supplierPolicy,
                  fallbackPercent: channelFallbackPct,
                });
                const markupMult = 1 + resolvedPricing.effectiveMarkupPercent / 100;
                for (const car of list) {
                  const netDailyBrl = Number(car.dailyRateBrl);
                  const rentalCompany = String(car.rentalCompany || "").trim();
                  const vehicleCategory = String(car.vehicleCategory || "").trim();
                  if (!Number.isFinite(netDailyBrl) || netDailyBrl <= 0 || !rentalCompany || !vehicleCategory) {
                    continue;
                  }
                  // Aplica markup real do fornecedor/canal App Oficial e NUNCA expõe net_amount
                  const dailyRateBrl = Math.round(netDailyBrl * markupMult * 100) / 100;
                  const totalThreeDaysBrl = Math.round(
                    (Number(car.totalRateBrl) > 0 ? Number(car.totalRateBrl) * markupMult : dailyRateBrl * 3) * 100,
                  ) / 100;
                  results.push({
                    id: String(car.id || `CAR-${results.length + 1}`),
                    category: "cars",
                    title: vehicleCategory,
                    subtitle: String(car.vehicleModelExample || vehicleCategory),
                    destination: safeDest,
                    departureDate: pickupDate,
                    returnDate: dropoffDate,
                    priceCents: Math.round(totalThreeDaysBrl * 100),
                    badge: rentalCompany,
                    includes: [
                      car.includesUnlimitedMileage === true ? "Quilometragem livre" : null,
                      car.includesFullProtection === true ? "Proteção inclusa" : null,
                    ].filter(Boolean) as string[],
                    imageUrl: null,
                    source: "infotravel_live",
                    dailyRateBrl,
                    totalThreeDaysBrl,
                    pickupLocation: String(car.pickupLocation || safeDest),
                    rentalCompany,
                    transmission: car.transmission === "Manual" ? "Manual" : "Automático",
                  });
                }
              }
            }
          }
        } catch {
          // Sem credenciais InfoTravel ou API indisponível: prossegue de forma limpa
        }
      }
      if (data.storeId) {
        try {
          const woobaCars = await searchWoobaCars({
            agencyId: data.storeId,
            pickupLocationCode: destIataClean || safeDest,
            pickupDate,
            dropoffDate,
          });
          if (Array.isArray(woobaCars) && woobaCars.length > 0) {
            woobaLiveActive = true;
            for (const carOffer of woobaCars.slice(0, 6)) {
              const details = (carOffer as any).details || {};
              const priceCents = Number(carOffer?.pricing?.selling_total_cents || 0);
              if (priceCents <= 0) continue;
              results.push({
                id: String(carOffer.offer_id || crypto.randomUUID()),
                category: "cars",
                title: String(details.vehicle_category || details.model || "Locação de Veículo"),
                subtitle: String(details.supplier_name || safeDest),
                destination: safeDest,
                departureDate: pickupDate,
                returnDate: dropoffDate,
                priceCents,
                badge: "Wooba Carros Ao Vivo",
                includes: ["Quilometragem / Taxas GDS"],
                imageUrl: null,
                source: "wooba_live",
                pickupLocation: String(details.pickup_location || safeDest),
                rentalCompany: String(details.supplier_name || ""),
              });
            }
          }
        } catch {
          // Sem Wooba Carros configurado: segue com InfoTravel/catálogo
        }
      }
    }

    // 2. Consulta o Catálogo Real no Supabase (products de turismo + global_hotels)
    try {
      if (data.service === "hotels") {
        let hotelQuery = db
          .from("global_hotels")
          .select("id, name, city, state, country, stars, amenities")
          .or(`city.ilike.%${safeDest}%,name.ilike.%${safeDest}%,country.ilike.%${safeDest}%`)
          .limit(8);

        const { data: hotels } = await hotelQuery;
        if (Array.isArray(hotels)) {
          for (const h of hotels) {
            const amenities = Array.isArray((h as any).amenities) ? (h as any).amenities : [];
            results.push({
              id: String(h.id),
              category: "hotels",
              title: String(h.name),
              subtitle: [h.city, h.state, h.country].filter(Boolean).join(", "),
              destination: String(h.city || safeDest),
              priceCents: 0,
              badge: h.stars ? `${h.stars} Estrelas` : "Hospedagem Verificada",
              includes: amenities.slice(0, 4).map(String),
              imageUrl: null,
              source: "agency_catalog",
            });
          }
        }
      }

      // Consulta produtos/pacotes publicados na vitrine
      let prodQuery = db
        .from("products")
        .select("id, title, slug, description, price_cents, attributes, store_id, product_media(url, sort_order)")
        .in("status", ["active", "published"])
        .or(`title.ilike.%${safeDest}%,description.ilike.%${safeDest}%`)
        .limit(8);

      if (data.storeId) {
        prodQuery = prodQuery.eq("store_id", data.storeId);
      }

      const { data: products } = await prodQuery;
      if (Array.isArray(products)) {
        for (const p of products) {
          const meta = (p.attributes && typeof p.attributes === "object" ? p.attributes : {}) as Record<string, any>;
          const sortedMedia = Array.isArray((p as any).product_media)
            ? [...(p as any).product_media].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            : [];
          results.push({
            id: String(p.id),
            category: data.service,
            title: String(p.title),
            subtitle: String(meta.destination || p.description || safeDest).slice(0, 110),
            destination: String(meta.destination || safeDest),
            departureDate: data.departureDate || meta.departure_date || undefined,
            returnDate: data.returnDate || meta.return_date || undefined,
            priceCents: Number(p.price_cents || 0),
            badge: "Pacote da Agência",
            includes: Array.isArray(meta.includes) && meta.includes.length > 0
              ? meta.includes.slice(0, 4).map(String)
              : safeOrigin
              ? [`Saída: ${safeOrigin}`]
              : [],
            imageUrl: sortedMedia[0]?.url ? String(sortedMedia[0].url) : null,
            slug: p.slug ? String(p.slug) : null,
            source: "agency_catalog",
          });
        }
      }
    } catch {
      // Continua retornando os resultados acumulados
    }

    return {
      results,
      infotravelLiveActive,
      woobaLiveActive,
    };
  });

