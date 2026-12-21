/**
 * quote-ocr-normalizer.ts — Pós-processador Determinístico de Cotações B2B & Construtor de Roteiro Base
 *
 * Corrige bugs de conversão monetária (centavos vs reais), separa linhas combinadas
 * (ex.: "Transfer ... + Passeio City Tour"), preserva N transfers nomeados/precificados,
 * N hotéis em sequência, N passeios datados, calcula confiança por campo e gera roteiro
 * dia a dia coerente a partir das datas, hotéis, voos, traslados e passeios reais.
 */

import {
  classifyFlightJourneyDirections,
  normalizeTransferItem,
  resolveTransferKind,
} from "./proposal-normalization";
import {
  computeDurationBetweenText,
  computeLayoverDurationText,
  computeMinutesBetween,
  resolveFlightStopsCount,
  syncFlightConnectionDetails,
  type FlightConnectionDetail,
} from "./flight-connections";

export interface NormalizedExtractedFlight {
  leg?: string;
  type?: "outbound" | "return" | "round_trip";
  airline?: string;
  airline_name?: string;
  flight_number?: string;
  locator?: string;
  airline_locator?: string;
  gds_locator?: string;
  origin_iata?: string;
  origin_city?: string;
  destination_iata?: string;
  destination_city?: string;
  departure_time?: string;
  arrival_time?: string;
  date?: string;
  departure_date?: string;
  arrival_date?: string;
  baggage?: string;
  baggage_included?: string;
  connections_count?: number;
  stops_count?: number;
  cabin_class?: string;
  duration?: string;
  total_duration?: string;
  connection_wait?: string;
  layover_duration?: string;
  connection_airports?: string[];
  connection_details?: FlightConnectionDetail[];
  legs?: Array<{
    from_iata?: string;
    from_city?: string;
    departure_date?: string;
    departure_time?: string;
    to_iata?: string;
    to_city?: string;
    arrival_date?: string;
    arrival_time?: string;
    duration_text?: string;
    airline?: string;
    operating_airline?: string;
    flight_number?: string;
    cabin_class?: string;
    aircraft?: string;
    terminal_from?: string;
    terminal_to?: string;
    baggage_rules?: string;
    layover_duration_after?: string;
    layover_notes?: string;
  }>;
}

export interface NormalizedExtractedHotel {
  hotel_name: string;
  city?: string | null;
  room_category?: string | null;
  meal_plan?: string | null;
  checkin_date?: string | null;
  checkout_date?: string | null;
  nights_count?: number | null;
  stars?: number | null;
  address?: string | null;
  price_cents?: number | null;
}

export interface NormalizedExtractedTransfer {
  id: string;
  name: string;
  title: string;
  kind: "arrival" | "departure" | "round_trip" | "intercity" | "service" | "bus";
  type: string;
  route_name: string;
  route: string;
  vehicle: string;
  vehicle_type: string;
  is_private: boolean;
  date?: string;
  included: boolean;
  price_cents: number;
  notes?: string;
}

export interface NormalizedExtractedTour {
  id: string;
  title: string;
  description: string;
  date?: string;
  duration?: string;
  included: boolean;
  is_included: boolean;
  price_cents: number;
  notes?: string;
}

export interface QuoteFieldConfidenceMap {
  destination: number;
  dates: number;
  pax: number;
  flights: number;
  hotels: number;
  transfers: number;
  tours: number;
  pricing: number;
}

export interface NormalizedQuoteExtractionEnvelope {
  client_name?: string | null;
  client_phone?: string | null;
  client_email?: string | null;
  client_document?: string | null;
  operator_name?: string | null;
  quote_reference_number?: string | null;
  agency_name?: string | null;
  consultant_name?: string | null;
  origin?: string | null;
  destination: string;
  travel_start?: string | null;
  travel_end?: string | null;
  adults_count?: number | null;
  children_count?: number | null;
  infants_count?: number | null;
  children_ages?: number[] | null;
  flights: NormalizedExtractedFlight[];
  hotels: NormalizedExtractedHotel[];
  transfers: NormalizedExtractedTransfer[];
  bus_segments?: any[];
  cruises?: any[];
  tours: NormalizedExtractedTour[];
  tickets?: any[];
  insurances?: any[];
  car_rentals?: any[];
  inclusions: string[];
  exclusions: string[];
  taxes_cents?: number | null;
  fees_cents?: number | null;
  products_subtotal_cents?: number | null;
  gross_price_cents?: number | null;
  operator_net_cents?: number | null;
  suggested_commission_cents?: number | null;
  exchange_rate?: number | null;
  exchange_rate_date?: string | null;
  payment_options?: Array<{
    method: string;
    max_installments?: number | null;
    min_installment_cents?: number | null;
    has_interest?: boolean | null;
    notes?: string | null;
  }> | null;
  max_installments?: number | null;
  installment_cents?: number | null;
  has_downpayment?: boolean | null;
  downpayment_pct?: number | null;
  downpayment_cents?: number | null;
  first_installment_due?: string | null;
  pix_discount_pct?: number | null;
  card_installments?: number | null;
  boleto_installments?: number | null;
  currency?: string | null;
  cancellation_rules?: string | null;
  hotel_policies?: string | null;
  air_policies?: string | null;
  transfer_tour_policies?: string | null;
  car_rental_policies?: string | null;
  general_policies?: string | null;
  minor_travel_policy?: string | null;
  local_hotel_fees?: string | null;
  online_checkin_url?: string | null;
  booking_emission_deadline?: string | null;
  agency_penalty_pct?: number | null;
  penalty_tiers?: Array<{
    label: string;
    scope?: string | null;
    starts_at?: string | null;
    ends_at?: string | null;
    penalty_type: "free" | "fixed" | "percent" | "full";
    penalty_cents?: number | null;
    penalty_pct?: number | null;
    description?: string | null;
  }> | null;
  faq_items?: Array<{ question: string; answer: string }> | null;
  notes?: string | null;
  raw_itinerary_lines?: string[];
  itinerary_days?: NormalizedExtractedItineraryDay[];
  confidence_by_field: QuoteFieldConfidenceMap;
  review_flags: string[];
}

export interface NormalizedExtractedItineraryDay {
  day_number: number;
  date?: string | null;
  city?: string | null;
  title: string;
  description: string;
  hotel_name?: string | null;
  overnight_city?: string | null;
  included_meals?: string[];
  transfers?: string[];
  activities?: string[];
}

const KNOWN_AIRPORT_CITIES: Record<string, string> = {
  XAP: "Chapecó",
  IOS: "Ilhéus",
  GRU: "São Paulo",
  CGH: "São Paulo",
  VCP: "Campinas",
  CWB: "Curitiba",
  FLN: "Florianópolis",
  NVT: "Navegantes",
  JOI: "Joinville",
  POA: "Porto Alegre",
  CXJ: "Caxias do Sul",
  PFB: "Passo Fundo",
  IGU: "Foz do Iguaçu",
  LDB: "Londrina",
  MGF: "Maringá",
  BSB: "Brasília",
  GIG: "Rio de Janeiro",
  SDU: "Rio de Janeiro",
  CNF: "Belo Horizonte",
  SSA: "Salvador",
  BPS: "Porto Seguro",
  REC: "Recife",
  MCZ: "Maceió",
  NAT: "Natal",
  FOR: "Fortaleza",
  JPA: "João Pessoa",
  AJU: "Aracaju",
  SLZ: "São Luís",
  THE: "Teresina",
  VIX: "Vitória",
  GYN: "Goiânia",
  CGR: "Campo Grande",
  CGB: "Cuiabá",
  MAO: "Manaus",
  BEL: "Belém",
  SCL: "Santiago",
  EZE: "Buenos Aires",
  AEP: "Buenos Aires",
  MVD: "Montevidéu",
  PUJ: "Punta Cana",
  CUN: "Cancún",
  MCO: "Orlando",
  MIA: "Miami",
  JFK: "Nova York",
  LIS: "Lisboa",
  MAD: "Madri",
  CDG: "Paris",
  FCO: "Roma",
  DXB: "Dubai",
};

export function resolveAirportCityLabel(iata?: string | null, city?: string | null): string | null {
  const cleanCity = city ? String(city).trim() : "";
  const cleanIata = iata ? String(iata).trim().toUpperCase().replace(/[^A-Z]/g, "") : "";
  const resolvedCity = cleanCity || (cleanIata.length === 3 ? KNOWN_AIRPORT_CITIES[cleanIata] || "" : "");
  if (resolvedCity && cleanIata.length === 3) {
    return `${resolvedCity} (${cleanIata})`;
  }
  if (resolvedCity) return resolvedCity;
  if (cleanIata.length === 3) return cleanIata;
  return null;
}

export function parseMoneyToCents(
  val: unknown,
  options?: { keyIsCents?: boolean },
): number | undefined {
  if (val === null || val === undefined || val === "") return undefined;
  const keyIsCents = Boolean(options?.keyIsCents);

  if (typeof val === "number") {
    if (!Number.isFinite(val)) return undefined;
    if (val === 0) return 0;
    if (!Number.isInteger(val)) return Math.round(val * 100);
    // Se a chave já termina com _cents (ex.: gross_price_cents: 24306), nunca multiplicar por 100
    if (keyIsCents) return Math.round(val);
    return Math.round(val * 100);
  }

  if (typeof val === "string") {
    const cleaned = val.replace(/[^\d.,-]/g, "").trim();
    if (!cleaned) return undefined;

    if (cleaned.includes(",")) {
      // Formato brasileiro "4.683,38" ou "243,06"
      const num = parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
      return Number.isFinite(num) ? Math.round(num * 100) : undefined;
    }

    if (cleaned.includes(".")) {
      const parts = cleaned.split(".");
      const lastPart = parts[parts.length - 1] || "";
      if (lastPart.length <= 2) {
        const normalized = parts.slice(0, -1).join("") + "." + lastPart;
        const num = parseFloat(normalized);
        return Number.isFinite(num) ? Math.round(num * 100) : undefined;
      }
      // Separador de milhar sem decimais ex: "5.480"
      const num = parseInt(cleaned.replace(/\./g, ""), 10);
      return Number.isFinite(num) ? (keyIsCents ? num : num * 100) : undefined;
    }

    const num = parseInt(cleaned, 10);
    if (!Number.isFinite(num)) return undefined;
    return keyIsCents ? num : num * 100;
  }

  return undefined;
}

const PROMO_PREFIX_RE =
  /^(?:BLACK\s+FRIDAY\s+FRT\s*[:\-|]\s*|ESQUENTA\s+BLACK\s+FRT\s*[:\-|]\s*|OFERTA\s+REL[ÂA]MPAGO\s*[:\-|]\s*|PROMO(?:[ÇC][ÃA]O)?\s*[:\-|]\s*)/i;

export function cleanOperatorPromoPrefix(text: string): string {
  return String(text || "").replace(PROMO_PREFIX_RE, "").replace(/\s+/g, " ").trim();
}

const COMBINED_TOUR_SPLIT_RE =
  /\s*\+\s*(?=(?:passeio|city\s*tour|tour|ingresso|ticket|combo|parque|aquapark|aqua\s*park|beach\s*park|buggy|catamar[aã]|escuna|mergulho|bate\s*e\s*volta|experi[êe]ncia)\b)/i;

const TOUR_LIKE_ROW_RE =
  /^(?:passeio|city\s*tour|tour|ingresso|combo\b.*\bingresso|praia\s+de\b|praia\s+dos\b|cabo\s+de\b|maragogi|beach\s*park|aqua\s*park)/i;

function normalizeDateToken(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const brFull = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brFull) return `${brFull[3]}-${brFull[2]}-${brFull[1]}`;
  return trimmed;
}

function inferVehicleFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/\b4x4\b|hilux|jardineira|buggy/.test(lower)) return "Veículo 4x4";
  if (/\b(?:privativ[oa]?|privad[oa]?|exclusiv[oa]?|particular|vip)\b/.test(lower)) return "Veículo Privativo";
  if (/van\b/.test(lower)) return "Van Executiva";
  if (/leito\s*dd|double\s*decker/.test(lower)) return "Ônibus Leito DD";
  if (/[oô]nibus|semi-leito/.test(lower)) return "Ônibus Executivo";
  if (/sedan|executivo/.test(lower)) return "Carro Executivo";
  if (/regular|compartilhado|coletivo|shuttle/.test(lower)) return "Transfer Regular";
  return "Transfer Regular";
}

function splitTransferAndCombinedTours(rawItem: unknown, idx: number): {
  transfer: NormalizedExtractedTransfer | null;
  tours: NormalizedExtractedTour[];
} {
  const tours: NormalizedExtractedTour[] = [];
  const obj: Record<string, any> | null =
    typeof rawItem === "string"
      ? { route_name: rawItem, name: rawItem }
      : rawItem && typeof rawItem === "object"
        ? ({ ...(rawItem as Record<string, any>) })
        : null;
  if (!obj) return { transfer: null, tours };

  const rawTitle = cleanOperatorPromoPrefix(
    String(obj.name || obj.title || obj.route_name || obj.route || obj.description || "").trim(),
  );
  if (!rawTitle) return { transfer: null, tours };

  // Preço do item
  const priceCents =
    parseMoneyToCents(obj.price_cents, { keyIsCents: true }) ??
    parseMoneyToCents(obj.price ?? obj.total ?? obj.valor, { keyIsCents: false }) ??
    0;

  // Data
  const cleanDate = normalizeDateToken(obj.date);

  // Se o próprio item é puramente um passeio/ingresso que caiu na lista de transfers
  if (TOUR_LIKE_ROW_RE.test(rawTitle) && !/transfer|transporte|traslado|cadeirinha/i.test(rawTitle)) {
    tours.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : `tour-ocr-${idx + 1}`,
      title: rawTitle,
      description: typeof obj.notes === "string" ? obj.notes : "",
      date: cleanDate,
      duration: typeof obj.duration === "string" ? obj.duration : undefined,
      included: typeof obj.included === "boolean" ? obj.included : true,
      is_included: typeof obj.included === "boolean" ? obj.included : true,
      price_cents: priceCents,
      notes: typeof obj.notes === "string" ? obj.notes : undefined,
    });
    return { transfer: null, tours };
  }

  // Separa "+ Passeio City Tour ..." em transfer + passeio estruturado
  const splitParts = rawTitle.split(COMBINED_TOUR_SPLIT_RE).map((s) => s.trim()).filter(Boolean);
  const transferPart = splitParts[0] || rawTitle;
  const embeddedTourParts = splitParts.slice(1);

  for (let tIdx = 0; tIdx < embeddedTourParts.length; tIdx++) {
    const tourName = cleanOperatorPromoPrefix(embeddedTourParts[tIdx]);
    if (!tourName) continue;
    tours.push({
      id: `tour-split-${idx + 1}-${tIdx + 1}`,
      title: tourName,
      description: `Atividade vinculada ao receptivo (${transferPart})`,
      date: cleanDate,
      included: true,
      is_included: true,
      price_cents: 0,
    });
  }

  const kind = obj.kind
    ? obj.kind
    : resolveTransferKind(obj.type, `${transferPart} ${obj.notes || ""}`);
  const vehicle =
    (typeof obj.vehicle_type === "string" && obj.vehicle_type.trim() && obj.vehicle_type !== "Transfer Regular"
      ? obj.vehicle_type.trim()
      : undefined) ||
    (typeof obj.vehicle === "string" && obj.vehicle.trim() && obj.vehicle !== "Transfer Regular"
      ? obj.vehicle.trim()
      : undefined) ||
    inferVehicleFromText(transferPart);

  const transferEvidenceText = `${transferPart} ${obj.vehicle_type || ""} ${obj.vehicle || ""} ${obj.type || ""} ${obj.notes || ""}`;
  const hasExplicitPrivate = /\b(?:privativ[oa]?|privad[oa]?|exclusiv[oa]?|particular|vip)\b/i.test(transferEvidenceText);
  const hasExplicitRegular = /\b(?:regular|compartilhad[oa]?|coletiv[oa]?|shuttle)\b/i.test(transferEvidenceText);
  // Padrão B2B de operadoras é Regular (is_private: false). Só assume privativo se o documento indicar explicitamente.
  const resolvedIsPrivate = hasExplicitRegular && !hasExplicitPrivate ? false : hasExplicitPrivate;

  const normalizedTr = normalizeTransferItem(
    {
      ...obj,
      id: typeof obj.id === "string" && obj.id ? obj.id : `tr-ocr-${idx + 1}`,
      name: transferPart,
      title: transferPart,
      route_name: transferPart,
      route: transferPart,
      kind,
      vehicle,
      vehicle_type: vehicle,
      date: cleanDate,
      is_private: resolvedIsPrivate,
      included: typeof obj.included === "boolean" ? obj.included : true,
      price_cents: priceCents,
    },
    idx,
  ) as NormalizedExtractedTransfer;

  return { transfer: normalizedTr, tours };
}

export function normalizeExtractedQuoteResult(rawJson: Record<string, any>): NormalizedQuoteExtractionEnvelope {
  const safe = rawJson && typeof rawJson === "object" ? { ...rawJson } : {};

  // Destino limpo
  let destination = String(safe.destination || "").trim();
  if (!destination || destination === "Destino a definir") {
    const firstHotelCity = Array.isArray(safe.hotels) ? safe.hotels[0]?.city : undefined;
    const firstFlightDest = Array.isArray(safe.flights)
      ? safe.flights[0]?.destination_city || safe.flights[0]?.destination_iata
      : undefined;
    destination = String(firstHotelCity || firstFlightDest || "Destino a definir").trim();
  }

  // Hotéis normalizados
  const rawHotels = Array.isArray(safe.hotels) ? safe.hotels : [];
  const hotels: NormalizedExtractedHotel[] = rawHotels
    .filter((h: any) => h && typeof h === "object" && String(h.hotel_name || h.name || "").trim())
    .map((h: any) => ({
      hotel_name: cleanOperatorPromoPrefix(String(h.hotel_name || h.name)),
      city: h.city ? String(h.city).trim() : null,
      room_category: h.room_category || h.room_type ? String(h.room_category || h.room_type).trim() : null,
      meal_plan: h.meal_plan || h.board_basis ? String(h.meal_plan || h.board_basis).trim() : null,
      checkin_date: normalizeDateToken(h.checkin_date || h.check_in) || null,
      checkout_date: normalizeDateToken(h.checkout_date || h.check_out) || null,
      nights_count: typeof h.nights_count === "number" && Number.isFinite(h.nights_count) ? Math.round(h.nights_count) : null,
      stars: typeof h.stars === "number" && Number.isFinite(h.stars) ? Math.round(h.stars) : null,
      address: h.address ? String(h.address).trim() : null,
      price_cents:
        parseMoneyToCents(h.price_cents, { keyIsCents: true }) ??
        parseMoneyToCents(h.price ?? h.valor_total ?? h.total, { keyIsCents: false }) ??
        null,
    }));

  // Voos normalizados
  const rawFlights = Array.isArray(safe.flights) ? safe.flights : [];
  const rawJourneyClassification = classifyFlightJourneyDirections(rawFlights);
  const normalizedRawFlights: NormalizedExtractedFlight[] = rawFlights
    .filter((f: any) => f && typeof f === "object")
    .map((f: any, idx: number) => {
      const originIata = f.origin_iata ? String(f.origin_iata).toUpperCase().trim() : undefined;
      const destIata = f.destination_iata ? String(f.destination_iata).toUpperCase().trim() : undefined;
      const rawLegs = Array.isArray(f.legs) ? f.legs.filter((l: any) => l && typeof l === "object") : undefined;
      const cleanLegText = (val: unknown): string | undefined => {
        if (val === null || val === undefined) return undefined;
        const s = String(val).trim();
        if (!s || /^(?:null|undefined|n\/a|none)$/i.test(s)) return undefined;
        return s;
      };
      const normalizedLegs = rawLegs?.map((l: any, legIdx: number) => {
        const nextLeg = rawLegs[legIdx + 1];
        const explicitLayover = cleanLegText(l.layover_duration_after);
        const computedLayover =
          !explicitLayover && nextLeg
            ? computeLayoverDurationText(l.arrival_time, nextLeg.departure_time)
            : undefined;
        const resolvedLayover = explicitLayover || computedLayover;
        return {
          from_iata: cleanLegText(l.from_iata)?.toUpperCase(),
          from_city: cleanLegText(l.from_city),
          departure_date: normalizeDateToken(l.departure_date) || cleanLegText(l.departure_date),
          departure_time: cleanLegText(l.departure_time),
          to_iata: cleanLegText(l.to_iata)?.toUpperCase(),
          to_city: cleanLegText(l.to_city),
          arrival_date: normalizeDateToken(l.arrival_date) || cleanLegText(l.arrival_date),
          arrival_time: cleanLegText(l.arrival_time),
          duration_text: cleanLegText(l.duration_text),
          airline: cleanLegText(l.airline),
          ...(cleanLegText(l.operating_airline) ? { operating_airline: cleanLegText(l.operating_airline) } : {}),
          flight_number: cleanLegText(l.flight_number),
          cabin_class: cleanLegText(l.cabin_class),
          ...(cleanLegText(l.aircraft) ? { aircraft: cleanLegText(l.aircraft) } : {}),
          ...(cleanLegText(l.terminal_from) ? { terminal_from: cleanLegText(l.terminal_from) } : {}),
          ...(cleanLegText(l.terminal_to) ? { terminal_to: cleanLegText(l.terminal_to) } : {}),
          ...(cleanLegText(l.baggage_rules) ? { baggage_rules: cleanLegText(l.baggage_rules) } : {}),
          ...(resolvedLayover ? { layover_duration_after: resolvedLayover } : {}),
          ...(cleanLegText(l.layover_notes) ? { layover_notes: cleanLegText(l.layover_notes) } : {}),
        };
      });

      const rawConnAirports: string[] = Array.isArray(f.connection_airports)
        ? f.connection_airports
        : typeof f.connection_airports === "string"
          ? f.connection_airports.split(/[,;/\s]+/)
          : [];
      const fromLegsConns =
        normalizedLegs && normalizedLegs.length > 1
          ? normalizedLegs.slice(0, -1).map((l: any) => String(l.to_iata || "").trim().toUpperCase())
          : [];
      const fromDetailsConns = Array.isArray(f.connection_details)
        ? f.connection_details.map((d: any) => String(d?.iata || "").trim().toUpperCase())
        : [];
      const connectionAirports = Array.from(
        new Set(
          [...rawConnAirports, ...fromDetailsConns, ...fromLegsConns]
            .map((c) => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
            .filter((c) => c.length === 3 && c !== originIata && c !== destIata),
        ),
      );

      const explicitWait = String(f.connection_wait || f.layover_duration || "").trim() || undefined;
      const legWait = normalizedLegs?.find((l: any) => l.layover_duration_after)?.layover_duration_after;
      const rawDetails: FlightConnectionDetail[] = Array.isArray(f.connection_details)
        ? f.connection_details
        : normalizedLegs && normalizedLegs.length > 1
          ? normalizedLegs.slice(0, -1).map((l: any) => ({
              iata: String(l.to_iata || "").trim().toUpperCase(),
              city: l.to_city ? String(l.to_city).trim() : undefined,
              layover_duration: l.layover_duration_after ? String(l.layover_duration_after).trim() : undefined,
            }))
          : [];
      const connectionDetails =
        connectionAirports.length > 0
          ? syncFlightConnectionDetails(connectionAirports, rawDetails, explicitWait || legWait)
          : undefined;
      const resolvedWait =
        explicitWait ||
        connectionDetails?.find((d) => d.layover_duration)?.layover_duration ||
        (legWait ? String(legWait).trim() : undefined);

      const resolvedStops = resolveFlightStopsCount({
        stops_count: f.stops_count ?? f.connections_count ?? f.stops,
        connection_airports: connectionAirports,
        connection_details: connectionDetails,
        legs: normalizedLegs,
      });

      const normalizedArrivalDate =
        normalizeDateToken(f.arrival_date) ||
        (normalizedLegs && normalizedLegs.length > 0
          ? normalizeDateToken((normalizedLegs[normalizedLegs.length - 1] as any)?.arrival_date)
          : undefined);
      const normalizedDepartureDate =
        normalizeDateToken(f.departure_date || f.date) ||
        (normalizedLegs && normalizedLegs.length > 0
          ? normalizeDateToken((normalizedLegs[0] as any)?.departure_date)
          : undefined);

      const journeyDir = rawJourneyClassification[idx]?.direction;
      const resolvedType =
        journeyDir === "volta"
          ? "return"
          : journeyDir === "ida"
            ? "outbound"
            : f.type === "return" || f.leg === "volta"
              ? "return"
              : "outbound";

      const resolvedOriginCity =
        (f.origin_city ? String(f.origin_city).trim() : undefined) ||
        (originIata ? KNOWN_AIRPORT_CITIES[originIata] : undefined);
      const resolvedDestCity =
        (f.destination_city ? String(f.destination_city).trim() : undefined) ||
        (destIata ? KNOWN_AIRPORT_CITIES[destIata] : undefined);

      const cleanLoc = (v: unknown): string | undefined => {
        if (typeof v !== "string") return undefined;
        const t = v.trim().toUpperCase();
        return t && !["NULL", "NONE", "N/A", "NA", "ABC123", "SWBDQT"].includes(t) ? t : undefined;
      };
      const airlineLocator = cleanLoc(f.airline_locator);
      const gdsLocator = cleanLoc(f.gds_locator);
      const primaryLocator = cleanLoc(f.locator) || airlineLocator || gdsLocator;

      return {
        leg: f.leg || (resolvedType === "return" ? "volta" : "ida"),
        type: resolvedType,
        airline: f.airline || f.airline_name || undefined,
        airline_name: f.airline_name || f.airline || undefined,
        flight_number: f.flight_number ? String(f.flight_number).trim() : undefined,
        ...(primaryLocator ? { locator: primaryLocator } : {}),
        ...(airlineLocator ? { airline_locator: airlineLocator } : {}),
        ...(gdsLocator ? { gds_locator: gdsLocator } : {}),
        origin_iata: originIata,
        origin_city: resolvedOriginCity,
        destination_iata: destIata,
        destination_city: resolvedDestCity,
        departure_time: f.departure_time ? String(f.departure_time).trim() : undefined,
        arrival_time: f.arrival_time ? String(f.arrival_time).trim() : undefined,
        date: normalizedDepartureDate,
        departure_date: normalizedDepartureDate,
        ...(normalizedArrivalDate ? { arrival_date: normalizedArrivalDate } : {}),
        baggage: f.baggage || f.baggage_included || undefined,
        baggage_included: f.baggage_included || f.baggage || undefined,
        connections_count: resolvedStops,
        stops_count: resolvedStops,
        cabin_class: f.cabin_class ? String(f.cabin_class).trim() : undefined,
        duration: (f.total_duration || f.duration) ? String(f.total_duration || f.duration).trim() : undefined,
        total_duration: (f.total_duration || f.duration) ? String(f.total_duration || f.duration).trim() : undefined,
        connection_wait: resolvedWait,
        layover_duration: resolvedWait,
        ...(connectionAirports.length > 0 ? { connection_airports: connectionAirports } : {}),
        ...(connectionDetails && connectionDetails.length > 0 ? { connection_details: connectionDetails } : {}),
        ...(normalizedLegs && normalizedLegs.length > 0 ? { legs: normalizedLegs } : {}),
      };
    });

  // Consolida pernas soltas da mesma direção (ex.: OCR retornou 4 objetos encadeados XAP->GRU, GRU->LIS, LIS->MAD, MAD->FCO para "ida")
  const flights: NormalizedExtractedFlight[] = [];
  for (const curr of normalizedRawFlights) {
    const prev = flights[flights.length - 1];
    const sameDirection =
      prev &&
      ((prev.leg && curr.leg && prev.leg.toLowerCase() === curr.leg.toLowerCase()) ||
        (prev.type && curr.type && prev.type === curr.type));
    const prevLastTo = (
      prev?.legs?.[prev.legs.length - 1]?.to_iata ||
      prev?.destination_iata ||
      ""
    ).toUpperCase();
    const currFirstFrom = (
      curr.legs?.[0]?.from_iata ||
      curr.origin_iata ||
      ""
    ).toUpperCase();
    const prevLastArrDate =
      prev?.legs?.[prev.legs.length - 1]?.arrival_date ||
      prev?.arrival_date ||
      prev?.departure_date ||
      prev?.date;
    const prevLastArrTime =
      prev?.legs?.[prev.legs.length - 1]?.arrival_time || prev?.arrival_time;
    const currFirstDepDate =
      curr.legs?.[0]?.departure_date || curr.departure_date || curr.date;
    const currFirstDepTime = curr.legs?.[0]?.departure_time || curr.departure_time;
    const gapMin = computeMinutesBetween(
      prevLastArrDate,
      prevLastArrTime,
      currFirstDepDate,
      currFirstDepTime,
    );
    const sameDate = Boolean(prevLastArrDate && currFirstDepDate && prevLastArrDate === currFirstDepDate);
    const withinConnectionWindow = gapMin !== null ? gapMin >= 0 && gapMin <= 24 * 60 : sameDate;
    const airportChains =
      prevLastTo.length === 3 &&
      currFirstFrom.length === 3 &&
      prevLastTo === currFirstFrom &&
      prevLastTo !== (prev?.origin_iata || "").toUpperCase();
    const currFinalTo = (
      curr.legs?.[curr.legs.length - 1]?.to_iata ||
      curr.destination_iata ||
      ""
    ).toUpperCase();
    const returnsToOrigin =
      currFinalTo.length === 3 &&
      currFinalTo === (prev?.origin_iata || "").toUpperCase();

    // Encadeia automaticamente se o aeroporto conecta dentro de <=24h (mesmo que o OCR tenha omitido/trocado `leg`/`type`).
    const isChainedConnection =
      Boolean(prev) &&
      airportChains &&
      (Boolean(sameDirection) || (withinConnectionWindow && !returnsToOrigin));

    if (prev && isChainedConnection) {
      const toLegEntry = (fl: NormalizedExtractedFlight) => ({
        from_iata: fl.origin_iata,
        from_city: fl.origin_city,
        departure_date: fl.departure_date || fl.date,
        departure_time: fl.departure_time,
        to_iata: fl.destination_iata,
        to_city: fl.destination_city,
        arrival_date: fl.arrival_date || fl.departure_date || fl.date,
        arrival_time: fl.arrival_time,
        duration_text: fl.total_duration || fl.duration,
        airline: fl.airline || fl.airline_name,
        flight_number: fl.flight_number,
        cabin_class: fl.cabin_class,
        layover_duration_after: undefined as string | undefined,
        layover_notes: undefined as string | undefined,
      });
      const prevLegs = prev.legs && prev.legs.length > 0 ? [...prev.legs] : [toLegEntry(prev)];
      const currLegs = curr.legs && curr.legs.length > 0 ? [...curr.legs] : [toLegEntry(curr)];
      const lastPrevLeg = prevLegs[prevLegs.length - 1];
      const firstCurrLeg = currLegs[0];
      if (lastPrevLeg && firstCurrLeg && !lastPrevLeg.layover_duration_after) {
        const autoLayover =
          computeDurationBetweenText(
            lastPrevLeg.arrival_date,
            lastPrevLeg.arrival_time,
            firstCurrLeg.departure_date,
            firstCurrLeg.departure_time,
          ) || computeLayoverDurationText(lastPrevLeg.arrival_time, firstCurrLeg.departure_time);
        if (autoLayover) lastPrevLeg.layover_duration_after = autoLayover;
      }
      const mergedLegs = [...prevLegs, ...currLegs];
      const mergedConns = mergedLegs
        .slice(0, -1)
        .map((l) => String(l.to_iata || "").trim().toUpperCase())
        .filter((c) => c.length === 3);
      const mergedDetails = syncFlightConnectionDetails(
        mergedConns,
        mergedLegs.slice(0, -1).map((l) => ({
          iata: String(l.to_iata || "").trim().toUpperCase(),
          city: l.to_city,
          layover_duration: l.layover_duration_after,
          notes: l.layover_notes,
        })),
      );
      const mergedStops = Math.max(0, mergedLegs.length - 1);
      const firstMergedLeg = mergedLegs[0];
      const lastMergedLeg = mergedLegs[mergedLegs.length - 1];
      const totalDuration = computeDurationBetweenText(
        firstMergedLeg?.departure_date || prev.departure_date || prev.date,
        firstMergedLeg?.departure_time || prev.departure_time,
        lastMergedLeg?.arrival_date || curr.arrival_date || curr.departure_date,
        lastMergedLeg?.arrival_time || curr.arrival_time,
      );
      prev.destination_iata = curr.destination_iata || prev.destination_iata;
      prev.destination_city = curr.destination_city || prev.destination_city;
      prev.arrival_time = curr.arrival_time || prev.arrival_time;
      prev.arrival_date = curr.arrival_date || curr.departure_date || prev.arrival_date;
      if (totalDuration) {
        prev.total_duration = totalDuration;
        prev.duration = totalDuration;
      }
      prev.legs = mergedLegs;
      prev.connection_airports = mergedConns;
      prev.connection_details = mergedDetails;
      prev.stops_count = mergedStops;
      prev.connections_count = mergedStops;
      prev.connection_wait = mergedDetails[0]?.layover_duration || prev.connection_wait;
      prev.layover_duration = mergedDetails[0]?.layover_duration || prev.layover_duration;
      prev.airline_locator = prev.airline_locator || curr.airline_locator;
      prev.gds_locator = prev.gds_locator || curr.gds_locator;
      prev.locator = prev.locator || curr.locator || prev.airline_locator || prev.gds_locator;
    } else {
      flights.push(curr);
    }
  }

  // Transfers & tours combinados
  const rawTransfers = Array.isArray(safe.transfers) ? safe.transfers : [];
  const transfers: NormalizedExtractedTransfer[] = [];
  const extractedEmbeddedTours: NormalizedExtractedTour[] = [];

  for (let i = 0; i < rawTransfers.length; i++) {
    const { transfer, tours: splitTours } = splitTransferAndCombinedTours(rawTransfers[i], i);
    if (transfer) transfers.push(transfer);
    if (splitTours.length > 0) extractedEmbeddedTours.push(...splitTours);
  }

  // Tours explícitos
  const rawTours = Array.isArray(safe.tours) ? safe.tours : [];
  const explicitTours: NormalizedExtractedTour[] = rawTours
    .filter(Boolean)
    .map((t: any, idx: number) => {
      if (typeof t === "string") {
        const cleanTitle = cleanOperatorPromoPrefix(t);
        return {
          id: `tour-ocr-${idx + 1}`,
          title: cleanTitle,
          description: "",
          included: true,
          is_included: true,
          price_cents: 0,
        };
      }
      const cleanTitle = cleanOperatorPromoPrefix(String(t.title || t.name || t.description || `Passeio ${idx + 1}`));
      const pCents =
        parseMoneyToCents(t.price_cents, { keyIsCents: true }) ??
        parseMoneyToCents(t.price ?? t.valor_total ?? t.total, { keyIsCents: false }) ??
        0;
      const isIncluded = typeof t.included === "boolean" ? t.included : typeof t.is_included === "boolean" ? t.is_included : true;
      return {
        id: typeof t.id === "string" && t.id ? t.id : `tour-ocr-${idx + 1}`,
        title: cleanTitle,
        description: typeof t.description === "string" && t.description !== cleanTitle ? t.description.trim() : "",
        date: normalizeDateToken(t.date),
        duration: typeof t.duration === "string" ? t.duration.trim() : undefined,
        included: isIncluded,
        is_included: isIncluded,
        price_cents: pCents,
        notes: typeof t.notes === "string" ? t.notes.trim() : undefined,
      };
    });

  // Também extrai "+ Passeio..." caso tenha vindo dentro de inclusions[]
  const rawInclusions: string[] = Array.isArray(safe.inclusions)
    ? safe.inclusions.map((s: any) => String(s || "").trim()).filter(Boolean)
    : [];

  for (let i = 0; i < rawInclusions.length; i++) {
    const inc = rawInclusions[i];
    if (COMBINED_TOUR_SPLIT_RE.test(inc)) {
      const parts = inc.split(COMBINED_TOUR_SPLIT_RE).slice(1);
      for (const part of parts) {
        const cleanName = cleanOperatorPromoPrefix(part);
        if (cleanName) {
          extractedEmbeddedTours.push({
            id: `tour-inc-${i + 1}`,
            title: cleanName,
            description: "",
            included: true,
            is_included: true,
            price_cents: 0,
          });
        }
      }
    }
  }

  // Deduplica tours pelo título normalizado sem perder datas/preços
  const toursMap = new Map<string, NormalizedExtractedTour>();
  for (const tour of [...explicitTours, ...extractedEmbeddedTours]) {
    if (!tour.title) continue;
    const key = tour.title.toLowerCase().replace(/\s+/g, " ").trim();
    const existing = toursMap.get(key);
    if (!existing) {
      toursMap.set(key, tour);
    } else {
      toursMap.set(key, {
        ...existing,
        date: existing.date || tour.date,
        duration: existing.duration || tour.duration,
        description: existing.description || tour.description,
        price_cents: existing.price_cents > 0 ? existing.price_cents : tour.price_cents,
      });
    }
  }
  const tours = Array.from(toursMap.values());

  // Garante inclusões e exclusões canônicas derivadas dos serviços reais da cotação
  const derivedIncExc = deriveCanonicalInclusionsAndExclusions({
    inclusions: rawInclusions,
    exclusions: Array.isArray(safe.exclusions)
      ? safe.exclusions.map((s: any) => String(s || "").trim()).filter(Boolean)
      : [],
    flights,
    hotels,
    transfers,
    tours,
    tickets: Array.isArray(safe.tickets) ? safe.tickets : [],
    insurances: Array.isArray(safe.insurances) ? safe.insurances : [],
    carRentals: Array.isArray(safe.car_rentals) ? safe.car_rentals : [],
    busSegments: Array.isArray(safe.bus_segments) ? safe.bus_segments : [],
    cruises: Array.isArray(safe.cruises) ? safe.cruises : [],
    localHotelFees: safe.local_hotel_fees ? String(safe.local_hotel_fees) : undefined,
    airPolicies: safe.air_policies ? String(safe.air_policies) : undefined,
  });

  // Datas globais inferidas de voos/hotéis quando ausentes
  const returnFlight = flights.find((f) => f.type === "return" || f.leg === "volta");
  const travelStart =
    normalizeDateToken(safe.travel_start) ||
    flights[0]?.departure_date ||
    hotels[0]?.checkin_date ||
    null;
  const travelEnd =
    normalizeDateToken(safe.travel_end) ||
    returnFlight?.departure_date ||
    returnFlight?.arrival_date ||
    hotels[hotels.length - 1]?.checkout_date ||
    (flights.length > 1 ? flights[flights.length - 1]?.arrival_date || flights[flights.length - 1]?.departure_date : null) ||
    null;

  // Financeiro seguro (nunca multiplica _cents por 100 indevidamente)
  const extractFieldCents = (centsVal: unknown, fallbackRawVal: unknown): number | null => {
    const p1 = parseMoneyToCents(centsVal, { keyIsCents: true });
    if (p1 !== undefined) return p1;
    const p2 = parseMoneyToCents(fallbackRawVal, { keyIsCents: false });
    return p2 ?? null;
  };

  let grossPriceCents = extractFieldCents(safe.gross_price_cents, safe.total ?? safe.valor_total);
  const operatorNetCents = extractFieldCents(safe.operator_net_cents, safe.net_price);
  const taxesCents = extractFieldCents(safe.taxes_cents, safe.impostos_taxas ?? safe.taxas);
  const feesCents = extractFieldCents(safe.fees_cents, safe.impostos);
  const productsSubtotalCents = extractFieldCents(safe.products_subtotal_cents, safe.tarifa ?? safe.produtos);
  const downpaymentCents = extractFieldCents(safe.downpayment_cents, safe.entrada);
  const installmentCents = extractFieldCents(safe.installment_cents, safe.valor_parcela);

  if (!grossPriceCents || grossPriceCents <= 0) {
    if (productsSubtotalCents && productsSubtotalCents > 0) {
      grossPriceCents = productsSubtotalCents + (taxesCents && taxesCents > 0 ? taxesCents : 0) + (feesCents && feesCents > 0 ? feesCents : 0);
    } else if (typeof safe.max_installments === "number" && safe.max_installments > 0 && installmentCents && installmentCents > 0) {
      grossPriceCents = safe.max_installments * installmentCents;
    } else {
      const itemsSum =
        hotels.reduce((acc, h) => acc + (h.price_cents && h.price_cents > 0 ? h.price_cents : 0), 0) +
        transfers.reduce((acc, t) => acc + (t.price_cents > 0 ? t.price_cents : 0), 0) +
        tours.reduce((acc, t) => acc + (t.price_cents > 0 ? t.price_cents : 0), 0);
      if (itemsSum > 0) grossPriceCents = itemsSum;
    }
  }

  // Confiança por campo & alertas de revisão
  const confidence: QuoteFieldConfidenceMap = {
    destination: destination !== "Destino a definir" ? 0.92 : 0.35,
    dates: travelStart && travelEnd ? 0.94 : travelStart ? 0.65 : 0.3,
    pax: (safe.adults_count ?? 0) > 0 ? 0.92 : 0.45,
    flights: flights.length > 0 ? (flights.some((f) => f.origin_iata && f.destination_iata) ? 0.9 : 0.65) : 0.5,
    hotels: hotels.length > 0 ? (hotels.every((h) => h.checkin_date && h.checkout_date) ? 0.92 : 0.72) : 0.5,
    transfers:
      transfers.length > 0
        ? transfers.every((t) => t.name && !/^transfer aeroporto/i.test(t.name) || t.price_cents > 0)
          ? 0.9
          : 0.7
        : 0.75,
    tours: tours.length > 0 ? 0.9 : 0.8,
    pricing: grossPriceCents && grossPriceCents > 0 ? 0.95 : 0.35,
  };

  const reviewFlags: string[] = [];
  if (confidence.destination < 0.6) reviewFlags.push("Destino não identificado com segurança (Revisar)");
  if (confidence.dates < 0.6) reviewFlags.push("Datas de embarque/retorno incompletas (Revisar)");
  if (confidence.pricing < 0.6) reviewFlags.push("Valor total da cotação ausente (Revisar)");
  if (hotels.some((h) => !h.checkin_date || !h.checkout_date)) {
    reviewFlags.push("Hospedagem sem check-in/check-out completo (Revisar)");
  }
  if (transfers.some((t) => !t.name || t.name === "in_out")) {
    reviewFlags.push("Traslado sem rota nominal definida (Revisar)");
  }

  const rawOriginText = safe.origin ? String(safe.origin).trim() : "";
  const isMissingOrigin = !rawOriginText || /^n[ãa]o\s+informad[ao]$/i.test(rawOriginText);
  const resolvedOrigin = !isMissingOrigin
    ? rawOriginText
    : resolveAirportCityLabel(flights[0]?.origin_iata, flights[0]?.origin_city) ||
      (Array.isArray(safe.bus_segments) && safe.bus_segments[0]?.origin ? String(safe.bus_segments[0].origin).trim() : null) ||
      (Array.isArray(safe.cruises) && safe.cruises[0]?.departure_port ? String(safe.cruises[0].departure_port).trim() : null) ||
      null;

  return {
    client_name: safe.client_name ? String(safe.client_name).trim() : null,
    client_phone: safe.client_phone ? String(safe.client_phone).trim() : null,
    client_email: safe.client_email ? String(safe.client_email).trim() : null,
    client_document: safe.client_document ? String(safe.client_document).trim() : null,
    operator_name: safe.operator_name ? String(safe.operator_name).trim() : null,
    quote_reference_number: safe.quote_reference_number ? String(safe.quote_reference_number).trim() : null,
    origin: resolvedOrigin,
    destination,
    travel_start: travelStart,
    travel_end: travelEnd,
    adults_count: typeof safe.adults_count === "number" ? safe.adults_count : null,
    children_count: typeof safe.children_count === "number" ? safe.children_count : null,
    infants_count: typeof safe.infants_count === "number" ? safe.infants_count : null,
    children_ages: Array.isArray(safe.children_ages) ? safe.children_ages : null,
    flights,
    hotels,
    transfers,
    bus_segments: Array.isArray(safe.bus_segments) ? safe.bus_segments : [],
    cruises: Array.isArray(safe.cruises) ? safe.cruises : [],
    tours,
    tickets: Array.isArray(safe.tickets) ? safe.tickets : [],
    insurances: Array.isArray(safe.insurances) ? safe.insurances : [],
    car_rentals: Array.isArray(safe.car_rentals) ? safe.car_rentals : [],
    inclusions: derivedIncExc.inclusions,
    exclusions: derivedIncExc.exclusions,
    taxes_cents: taxesCents,
    fees_cents: feesCents,
    products_subtotal_cents: productsSubtotalCents,
    gross_price_cents: grossPriceCents,
    operator_net_cents: operatorNetCents,
    suggested_commission_cents: extractFieldCents(safe.suggested_commission_cents, undefined),
    exchange_rate: typeof safe.exchange_rate === "number" && Number.isFinite(safe.exchange_rate) ? safe.exchange_rate : null,
    exchange_rate_date: safe.exchange_rate_date ? String(safe.exchange_rate_date).trim() : null,
    agency_name: safe.agency_name ? String(safe.agency_name).trim() : null,
    consultant_name: safe.consultant_name ? String(safe.consultant_name).trim() : null,
    payment_options: Array.isArray(safe.payment_options) ? safe.payment_options : null,
    max_installments: typeof safe.max_installments === "number" ? safe.max_installments : null,
    installment_cents: installmentCents,
    has_downpayment: typeof safe.has_downpayment === "boolean" ? safe.has_downpayment : null,
    downpayment_pct: typeof safe.downpayment_pct === "number" ? safe.downpayment_pct : null,
    downpayment_cents: downpaymentCents,
    first_installment_due: safe.first_installment_due ? String(safe.first_installment_due).trim() : null,
    pix_discount_pct: typeof safe.pix_discount_pct === "number" ? safe.pix_discount_pct : null,
    card_installments: typeof safe.card_installments === "number" ? safe.card_installments : null,
    boleto_installments: typeof safe.boleto_installments === "number" ? safe.boleto_installments : null,
    currency: safe.currency ? String(safe.currency).trim() : "BRL",
    cancellation_rules: safe.cancellation_rules ? String(safe.cancellation_rules).trim() : null,
    hotel_policies: safe.hotel_policies ? String(safe.hotel_policies).trim() : null,
    air_policies: safe.air_policies ? String(safe.air_policies).trim() : null,
    transfer_tour_policies: safe.transfer_tour_policies ? String(safe.transfer_tour_policies).trim() : null,
    car_rental_policies: safe.car_rental_policies ? String(safe.car_rental_policies).trim() : null,
    general_policies: safe.general_policies ? String(safe.general_policies).trim() : null,
    minor_travel_policy: safe.minor_travel_policy ? String(safe.minor_travel_policy).trim() : null,
    local_hotel_fees: safe.local_hotel_fees ? String(safe.local_hotel_fees).trim() : null,
    online_checkin_url: safe.online_checkin_url ? String(safe.online_checkin_url).trim() : null,
    booking_emission_deadline: safe.booking_emission_deadline ? String(safe.booking_emission_deadline).trim() : null,
    agency_penalty_pct: typeof safe.agency_penalty_pct === "number" ? safe.agency_penalty_pct : null,
    penalty_tiers: Array.isArray(safe.penalty_tiers) ? safe.penalty_tiers : null,
    faq_items: Array.isArray(safe.faq_items) ? safe.faq_items : null,
    notes: safe.notes ? String(safe.notes).trim() : null,
    raw_itinerary_lines: Array.isArray(safe.raw_itinerary_lines)
      ? safe.raw_itinerary_lines.map((l: any) => String(l || "").trim()).filter(Boolean)
      : undefined,
    itinerary_days: Array.isArray(safe.itinerary_days)
      ? safe.itinerary_days
          .filter((d: any) => d && typeof d === "object" && (d.title || d.description))
          .map((d: any, idx: number) => ({
            day_number: Number(d.day_number ?? d.day) || idx + 1,
            date: d.date ? String(d.date).trim() : null,
            city: d.city ? String(d.city).trim() : (d.location ? String(d.location).trim() : null),
            title: String(d.title || `Dia ${Number(d.day_number ?? d.day) || idx + 1}`).trim(),
            description: String(d.description || d.title || "").trim(),
            hotel_name: d.hotel_name ? String(d.hotel_name).trim() : null,
            overnight_city: d.overnight_city ? String(d.overnight_city).trim() : (d.city ? String(d.city).trim() : null),
            included_meals: Array.isArray(d.included_meals) ? d.included_meals.map((m: any) => String(m).trim()).filter(Boolean) : [],
            transfers: Array.isArray(d.transfers) ? d.transfers.map((t: any) => String(t).trim()).filter(Boolean) : [],
            activities: Array.isArray(d.activities) ? d.activities.map((a: any) => String(a).trim()).filter(Boolean) : [],
          }))
      : undefined,
    confidence_by_field: confidence,
    review_flags: reviewFlags,
  };
}

// ─── Construtor Determinístico de Roteiro Dia a Dia (Nunca Falha Vazio) ───────

export interface DeterministicItineraryDayInput {
  destination: string;
  startDate?: string | null;
  endDate?: string | null;
  flights?: Array<{ origin_city?: string; origin_iata?: string; destination_city?: string; destination_iata?: string; departure_time?: string; arrival_time?: string; departure_date?: string }>;
  hotels?: Array<{ hotel_name?: string; city?: string; destination?: string; checkin_date?: string; checkout_date?: string; check_in?: string; check_out?: string; board_basis?: string; meal_plan?: string; nights_count?: number }>;
  transfers?: Array<{ name?: string; title?: string; route_name?: string; route?: string; date?: string; kind?: string }>;
  tours?: Array<{ title?: string; description?: string; date?: string; duration?: string }>;
  rawItineraryLines?: string[];
  structuredItineraryDays?: NormalizedExtractedItineraryDay[];
}

function addDaysIso(isoDate: string, daysToAdd: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  const utc = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  return utc.toISOString().slice(0, 10);
}

function diffDaysIso(startIso?: string | null, endIso?: string | null): number {
  if (!startIso || !endIso) return 0;
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const e = Date.parse(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 0;
  return Math.min(30, Math.round((e - s) / 86400000) + 1);
}

function inferMealsFromBoardBasis(boardBasis?: string): string[] {
  const lower = String(boardBasis || "").toLowerCase();
  if (/all\s*inclusive/.test(lower)) return ["Café da manhã", "Almoço", "Jantar", "All Inclusive"];
  if (/pens[ãa]o\s*completa/.test(lower)) return ["Café da manhã", "Almoço", "Jantar"];
  if (/meia\s*pens[ãa]o|caf[eé]\s*e\s*jantar/.test(lower)) return ["Café da manhã", "Jantar"];
  if (/caf[eé]/.test(lower)) return ["Café da manhã"];
  return [];
}

export function buildDeterministicProposalItinerary(input: DeterministicItineraryDayInput): Array<{
  id: string;
  day_number: number;
  date?: string;
  title: string;
  description: string;
  location?: string;
  hotel_name?: string;
  overnight_city?: string;
  transfers?: string[];
  activities?: string[];
  included_meals?: string[];
}> {
  const dest = (input.destination || "Destino").trim();
  const hotels = Array.isArray(input.hotels) ? input.hotels : [];
  const tours = Array.isArray(input.tours) ? input.tours : [];
  const transfers = Array.isArray(input.transfers) ? input.transfers : [];
  const flights = Array.isArray(input.flights) ? input.flights : [];
  const rawLines = Array.isArray(input.rawItineraryLines) ? input.rawItineraryLines.filter(Boolean) : [];
  const structuredDays = Array.isArray(input.structuredItineraryDays) ? input.structuredItineraryDays.filter(Boolean) : [];

  // 0. Prioridade máxima: roteiro dia a dia estruturado extraído pelo OCR
  if (structuredDays.length >= 1) {
    return structuredDays.map((d, idx) => {
      const dayNumber = Number(d.day_number) || idx + 1;
      const dayDate = d.date || (input.startDate ? addDaysIso(input.startDate, idx) : undefined);
      const city = (d.city || d.overnight_city || dest).trim();
      return {
        id: `day-ocr-${dayNumber}`,
        day_number: dayNumber,
        date: dayDate || undefined,
        title: d.title || `Dia ${dayNumber} • ${city}`,
        description: d.description || d.title || "",
        location: city,
        hotel_name: d.hotel_name || undefined,
        overnight_city: d.overnight_city || city,
        transfers: d.transfers && d.transfers.length > 0 ? d.transfers : undefined,
        activities: d.activities && d.activities.length > 0 ? d.activities : undefined,
        included_meals: d.included_meals && d.included_meals.length > 0 ? d.included_meals : undefined,
      };
    });
  }

  // 1. Se o documento enviado já trouxe linhas explícitas de roteiro ("Dia 1:", etc.)
  if (rawLines.length >= 2) {
    return rawLines.map((line, idx) => {
      const cleaned = line.replace(/^dia\s*\d+\s*[:\-•–]?\s*/i, "").trim();
      const colonSplit = cleaned.split(/\s*[:\-–]\s+/);
      const titleCandidate = colonSplit.length > 1 ? colonSplit[0].trim() : cleaned.split(/\.\s+/)[0]?.trim();
      const dayDate = input.startDate ? addDaysIso(input.startDate, idx) : undefined;
      const matchedHotel = dayDate
        ? hotels.find((h) => {
            const ci = String(h.checkin_date || h.check_in || "").slice(0, 10);
            const co = String(h.checkout_date || h.check_out || "").slice(0, 10);
            return ci && co && dayDate >= ci && dayDate <= co;
          })
        : undefined;
      return {
        id: `day-ocr-${idx + 1}`,
        day_number: idx + 1,
        date: dayDate || undefined,
        title: titleCandidate ? titleCandidate.slice(0, 84) : `Dia ${idx + 1} • ${dest}`,
        description: cleaned,
        location: matchedHotel?.city || matchedHotel?.destination || dest,
        hotel_name: matchedHotel?.hotel_name || undefined,
        overnight_city: matchedHotel?.city || matchedHotel?.destination || dest,
        included_meals: idx === 0 ? [] : inferMealsFromBoardBasis(matchedHotel?.board_basis || matchedHotel?.meal_plan),
      };
    });
  }

  // 2. Calcula duração real pelas datas, soma de noites ou quantidade de passeios
  const totalHotelNights = hotels.reduce((sum, h) => {
    const ci = h.checkin_date || h.check_in;
    const co = h.checkout_date || h.check_out;
    const dCount = ci && co ? Math.max(1, diffDaysIso(ci, co) - 1) : 0;
    return sum + (Number(h.nights_count) || dCount || 0);
  }, 0);

  let totalDays = diffDaysIso(input.startDate, input.endDate);
  if (totalDays <= 0 && totalHotelNights > 0) totalDays = totalHotelNights + 1;
  if (totalDays <= 0 && tours.length > 0) totalDays = tours.length + 2;
  if (totalDays <= 0) totalDays = 4;

  const assignedUndatedTours = new Set<number>();
  const days = [];

  for (let i = 0; i < totalDays; i++) {
    const dayNumber = i + 1;
    const currentDate = input.startDate ? addDaysIso(input.startDate, i) : undefined;

    // Encontra o hotel ativo nesta data (ou por ordem)
    const activeHotel =
      (currentDate
        ? hotels.find((h) => {
            const ci = String(h.checkin_date || h.check_in || "").slice(0, 10);
            const co = String(h.checkout_date || h.check_out || "").slice(0, 10);
            return ci && co && currentDate >= ci && currentDate <= co;
          })
        : undefined) ||
      (hotels.length > 0
        ? hotels[Math.min(hotels.length - 1, Math.floor((i * hotels.length) / totalDays))]
        : undefined);

    const activeHotelName = activeHotel?.hotel_name || "";
    const activeLocation = activeHotel?.city || activeHotel?.destination || dest;
    const meals = i === 0 ? [] : inferMealsFromBoardBasis(activeHotel?.board_basis || activeHotel?.meal_plan);

    // Passeios explicitamente datados neste dia
    const datedTours = currentDate
      ? tours.filter((t) => String(t.date || "").slice(0, 10) === currentDate)
      : [];

    // Se houver passeios sem data específica, distribui nos dias intermediários
    const extraTourIndices: number[] = [];
    if (i > 0 && i < totalDays - 1 && datedTours.length === 0) {
      const nextUndatedIdx = tours.findIndex((t, tIdx) => !t.date && !assignedUndatedTours.has(tIdx));
      if (nextUndatedIdx !== -1) {
        assignedUndatedTours.add(nextUndatedIdx);
        extraTourIndices.push(nextUndatedIdx);
      }
    }

    const dayTours = [...datedTours, ...extraTourIndices.map((idx) => tours[idx])];
    const parts: string[] = [];
    let title = `Dia ${dayNumber} • ${activeLocation}`;

    if (i === 0) {
      const outFlight = flights[0];
      const arrivalTransfer = transfers.find((t) => t.kind === "arrival" || t.kind === "round_trip") || transfers[0];
      title = `Dia 1 • Embarque e Chegada em ${activeLocation}`;
      if (outFlight?.destination_iata) {
        parts.push(
          `Chegada prevista em ${outFlight.destination_city || outFlight.destination_iata}${outFlight.arrival_time ? ` às ${outFlight.arrival_time}` : ""}.`,
        );
      }
      if (arrivalTransfer?.name) {
        parts.push(`Receptivo e deslocamento: ${arrivalTransfer.name}.`);
      }
      if (activeHotelName) {
        parts.push(`Check-in e acomodação em ${activeHotelName}.`);
      }
      if (parts.length === 0) {
        parts.push(`Recepção no destino e acomodação inicial.`);
      }
    } else if (i === totalDays - 1) {
      const retFlight = flights.length > 1 ? flights[flights.length - 1] : undefined;
      const departureTransfer = transfers.find((t) => t.kind === "departure" || t.kind === "round_trip") || transfers[0];
      title = `Dia ${dayNumber} • Check-out e Retorno`;
      if (activeHotelName) {
        parts.push(`Café da manhã e check-out em ${activeHotelName}.`);
      }
      if (departureTransfer?.name) {
        parts.push(`Traslado de retorno: ${departureTransfer.name}.`);
      }
      if (retFlight?.origin_iata) {
        parts.push(
          `Embarque de retorno ${retFlight.origin_iata} → ${retFlight.destination_iata || ""}${retFlight.departure_time ? ` às ${retFlight.departure_time}` : ""}.`.trim(),
        );
      }
      if (parts.length === 0) {
        parts.push("Preparação para embarque de retorno à cidade de origem.");
      }
    } else {
      // Verifica troca de hotel neste dia
      const switchingHotel = currentDate
        ? hotels.find((h) => String(h.checkin_date || h.check_in || "").slice(0, 10) === currentDate && i > 0)
        : undefined;
      if (switchingHotel) {
        title = `Dia ${dayNumber} • Deslocamento para ${switchingHotel.city || switchingHotel.hotel_name}`;
        parts.push(`Deslocamento terrestre com check-in em ${switchingHotel.hotel_name}.`);
      } else if (dayTours.length > 0) {
        title = `Dia ${dayNumber} • ${dayTours[0].title}`;
      } else {
        title = `Dia ${dayNumber} • Dia Livre em ${activeLocation}`;
        parts.push(
          activeHotelName
            ? `Dia livre para aproveitar a estrutura de ${activeHotelName} e explorar ${activeLocation}.`
            : `Dia livre para aproveitar as atrações locais em ${activeLocation}.`,
        );
      }
    }

    for (const dt of dayTours) {
      parts.push(
        `Atividade prevista: ${dt.title}${dt.duration ? ` (${dt.duration})` : ""}${dt.description ? ` — ${dt.description}` : ""}.`,
      );
    }

    const dayTransfers = currentDate
      ? transfers
          .filter((t) => String(t.date || "").slice(0, 10) === currentDate)
          .map((t) => String(t.name || t.title || t.route_name || t.route || "").trim())
          .filter(Boolean)
      : [];

    days.push({
      id: `day-auto-${dayNumber}`,
      day_number: dayNumber,
      date: currentDate || undefined,
      title,
      description: parts.join(" "),
      location: activeLocation,
      hotel_name: activeHotelName || undefined,
      overnight_city: activeLocation,
      transfers: dayTransfers.length > 0 ? dayTransfers : undefined,
      activities: dayTours.length > 0 ? dayTours.map((t) => String(t.title || "").trim()).filter(Boolean) : undefined,
      included_meals: meals,
    });
  }

  return days;
}

// ─── 14. EXTRATOR DETERMINÍSTICO E RESILIENTE DE COTAÇÕES B2B ─────────────────

const KNOWN_OPERATORS = [
  { name: "Orinter", pattern: /\b(?:orinter|orinter\s*tour)\b/i },
  { name: "CVC Corp", pattern: /\b(?:cvc\s*corp|cvc\s*viagens|cvc)\b/i },
  { name: "Trend Viagens", pattern: /\b(?:trend\s*viagens|trend|trend\s*operadora)\b/i },
  { name: "Visual Turismo", pattern: /\b(?:visual\s*turismo|visual)\b/i },
  { name: "FRT Operadora", pattern: /\b(?:frt\s*operadora|frt)\b/i },
  { name: "Incomum Viagens", pattern: /\b(?:incomum\s*viagens|incomum)\b/i },
  { name: "Azul Viagens", pattern: /\b(?:azul\s*viagens|azul\s*operadora)\b/i },
  { name: "E-HTL", pattern: /\b(?:e-htl|ehtl)\b/i },
  { name: "RexturAdvance", pattern: /\b(?:rextur\s*advance|rextur)\b/i },
  { name: "Decolar B2B", pattern: /\b(?:decolar\s*b2b|decolar)\b/i },
  { name: "ViagensPromo", pattern: /\b(?:viagenspromo|viagens\s*promo)\b/i },
  { name: "Diversa Turismo", pattern: /\b(?:diversa\s*turismo|diversa)\b/i },
  { name: "Schultz", pattern: /\b(?:schultz\s*operadora|schultz)\b/i },
  { name: "Europlus", pattern: /\b(?:europlus\s*operadora|europlus)\b/i },
  { name: "BestBuy Travel", pattern: /\b(?:bestbuy\s*travel|best\s*buy)\b/i },
];

const KNOWN_DESTINATIONS = [
  "Maceió", "Porto de Galinhas", "Natal", "Fortaleza", "Jericoacoara", "Gramado", "Canela",
  "Cancún", "Punta Cana", "Orlando", "Miami", "Salvador", "Morro de São Paulo", "Porto Seguro",
  "Arraial d'Ajuda", "Trancoso", "Florianópolis", "Balneário Camboriú", "Foz do Iguaçu",
  "Maragogi", "Caldas Novas", "Bonito", "Fernando de Noronha", "Lençóis Maranhenses",
  "Bariloche", "Santiago", "Buenos Aires", "Mendoza", "Paris", "Lisboa", "Porto", "Roma",
  "Madri", "Barcelona", "Londres", "Nova York", "Las Vegas", "Papeete", "Dubai",
];

export function extractOperatorQuoteDeterministically(
  text: string,
): Partial<NormalizedQuoteExtractionEnvelope> {
  if (!text || typeof text !== "string") return {};
  const clean = text.replace(/\r\n/g, "\n");
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);

  // 1. Operadora
  let operatorName: string | undefined;
  for (const op of KNOWN_OPERATORS) {
    if (op.pattern.test(clean)) {
      operatorName = op.name;
      break;
    }
  }

  // 2. Número de Referência / Cotação
  let quoteReferenceNumber: string | undefined;
  const refMatch = clean.match(
    /(?:cota[çc][ãa]o\s*(?:ref|n[ºo]?)?|refer[êe]ncia|ref\.?|or[çc]amento\s*n[ºo]?|reserva\s*n[ºo]?|proposta\s*n[ºo]?)\s*[:\-#]?\s*#?\s*([A-Za-z0-9\-_]{3,20})/i,
  );
  if (refMatch && !/^(?:completo|pacote|aereo|hotel|viagem)$/i.test(refMatch[1])) {
    quoteReferenceNumber = refMatch[1];
  } else {
    const fallbackRef = clean.match(/ref\.?\s*[:\-#]?\s*#?\s*([A-Za-z0-9\-_]{3,20})/i);
    if (fallbackRef) quoteReferenceNumber = fallbackRef[1];
  }

  // 3. Cliente / Passageiro Titular
  let clientName: string | undefined;
  const nameMatch = clean.match(
    /(?:passageiro|cliente|titular|pax|viajante|nome(?:\s+do\s+cliente)?)\s*[:\-][^\S\r\n]*([A-ZÀ-Ú][a-zà-ú]+(?:[^\S\r\n]+[A-ZÀ-Ú][a-zà-ú]+)+)/i,
  );
  if (nameMatch) {
    clientName = nameMatch[1].split("\n")[0].trim();
  }

  // 4. Telefone
  let clientPhone: string | undefined;
  const phoneMatch = clean.match(
    /(?:(?:whatsapp|fone|tel|celular|contato)\s*[:\-]?\s*)?((?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4})/,
  );
  if (phoneMatch) {
    const rawDigits = phoneMatch[1].replace(/\D/g, "");
    if (rawDigits.length >= 10 && rawDigits.length <= 13) {
      clientPhone = rawDigits;
    }
  }

  // 5. CPF
  let clientDocument: string | undefined;
  const cpfMatch = clean.match(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/);
  if (cpfMatch) {
    clientDocument = cpfMatch[1].replace(/\D/g, "");
  }

  // 6. Destino & Origem
  let destination: string | undefined;
  const destMatch = clean.match(
    /(?:destino|para|chegada|cidade\s+de\s+destino)\s*[:\-]?[ \t]*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ \t]{2,30})(?:[ \t]*-[ \t]*[A-Z]{2})?/i,
  );
  if (destMatch && destMatch[1].trim().length >= 3) {
    destination = destMatch[1].trim();
  }
  if (!destination) {
    for (const kd of KNOWN_DESTINATIONS) {
      const reg = new RegExp(`\\b${kd}\\b`, "i");
      if (reg.test(clean)) {
        destination = kd;
        break;
      }
    }
  }

  let origin: string | undefined;
  const originMatch = clean.match(
    /(?:origem|sa[íi]da(?:\s+de)?|partida|embarque)\s*[:\-]?[ \t]*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ \t]{2,30}(?:[ \t]*\([A-Z]{3}\))?)/i,
  );
  if (originMatch && originMatch[1].trim().length >= 3) {
    origin = originMatch[1].trim();
  }

  // 7. Datas da Viagem
  let travelStart: string | undefined;
  let travelEnd: string | undefined;

  const datePairMatch = clean.match(
    /(?:per[íi]odo|datas?|de\s+\d{2}\/\d{2}\/\d{4})?\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})\s*(?:a|à|at[ée]|\-|e)\s*(\d{2}\/\d{2}\/\d{4})/i,
  );
  if (datePairMatch) {
    travelStart = normalizeDateToken(datePairMatch[1]);
    travelEnd = normalizeDateToken(datePairMatch[2]);
  } else {
    const idaMatch = clean.match(/(?:ida|embarque|check-?in)\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})/i);
    const voltaMatch = clean.match(/(?:volta|retorno|check-?out)\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (idaMatch) travelStart = normalizeDateToken(idaMatch[1]);
    if (voltaMatch) travelEnd = normalizeDateToken(voltaMatch[1]);
  }

  // 8. Passageiros
  let adultsCount: number | undefined;
  const adultsMatch = clean.match(/(?:(\d+)\s*(?:adt|adulto|adultos)|adultos?\s*[:\-]?\s*(\d+))/i);
  if (adultsMatch) {
    adultsCount = parseInt(adultsMatch[1] || adultsMatch[2], 10);
  }

  let childrenCount: number | undefined;
  const chdMatch = clean.match(/(?:(\d+)\s*(?:chd|crian[çc]a|crian[çc]as)|crian[çc]as?\s*[:\-]?\s*(\d+))/i);
  if (chdMatch) {
    childrenCount = parseInt(chdMatch[1] || chdMatch[2], 10);
  }

  let infantsCount: number | undefined;
  const infMatch = clean.match(/(?:(\d+)\s*(?:inf|infantil|beb[êe]s?)|(?:infantil|beb[êe]s?)\s*[:\-]?\s*(\d+))/i);
  if (infMatch) {
    infantsCount = parseInt(infMatch[1] || infMatch[2], 10);
  }

  // 9. Hotéis (extrai todos os hotéis distintos do documento)
  const hotels: NormalizedExtractedHotel[] = [];
  const seenHotelNames = new Set<string>();
  for (const line of lines) {
    if (
      /^(?:hotel|hot[ée]is|hospedagem|acomoda[çc][ãa]o|todas\s+as\s+hospedagens)\s*:?$/i.test(line) ||
      /sujeitas\s+a\s+cobran[çc]as|check-?in\s*\(entrada\)/i.test(line)
    ) {
      continue;
    }
    if (/(?:hotel|resort|pousada|flat|su[íi]tes?|inn)\b/i.test(line) && !/transfer|traslado|voo|a[ée]reo/i.test(line)) {
      const hotelClean = cleanOperatorPromoPrefix(line).slice(0, 80);
      const hotelKey = hotelClean.toLowerCase().trim();
      if (!hotelKey || seenHotelNames.has(hotelKey)) continue;
      seenHotelNames.add(hotelKey);
      let mealPlan: string | undefined;
      if (/all\s*inclusive|tudo\s*incluso/i.test(line)) mealPlan = "All Inclusive";
      else if (/meia\s*pens[ãa]o/i.test(line)) mealPlan = "Meia Pensão";
      else if (/pens[ãa]o\s*completa/i.test(line)) mealPlan = "Pensão Completa";
      else if (/caf[ée]/i.test(line)) mealPlan = "Café da Manhã";
      else if (/somente\s*hospedagem|sem\s*(?:refei[çc][ãa]o|caf[ée])/i.test(line)) mealPlan = "Somente Hospedagem";

      let nights: number | undefined;
      const nMatch = line.match(/(\d+)\s*noites?/i);
      if (nMatch) nights = parseInt(nMatch[1], 10);

      // Se mealPlan ou nights não estavam na mesma linha do nome do hotel, busca no contexto geral
      if (!mealPlan) {
        if (/all\s*inclusive|tudo\s*incluso/i.test(clean)) mealPlan = "All Inclusive";
        else if (/meia\s*pens[ãa]o/i.test(clean)) mealPlan = "Meia Pensão";
        else if (/pens[ãa]o\s*completa/i.test(clean)) mealPlan = "Pensão Completa";
        else if (/caf[ée]/i.test(clean)) mealPlan = "Café da Manhã";
        else if (/somente\s*hospedagem|sem\s*(?:refei[çc][ãa]o|caf[ée])/i.test(clean)) mealPlan = "Somente Hospedagem";
      }
      if (!nights) {
        const cleanNMatch = clean.match(/(\d+)\s*noites?/i);
        if (cleanNMatch) nights = parseInt(cleanNMatch[1], 10);
      }

      hotels.push({
        hotel_name: hotelClean,
        city: destination || null,
        meal_plan: mealPlan || null,
        checkin_date: travelStart || null,
        checkout_date: travelEnd || null,
        nights_count: nights || null,
      });
    }
  }

  // 10. Voos (suporte a formato multi-perna Orinter + código de voo genérico)
  const flights: NormalizedExtractedFlight[] = [];
  const parseShortBrDateToIso = (raw: string): string | undefined => {
    const m = raw.match(/(\d{2})\/(\d{2})\/(\d{2,4})/);
    if (!m) return undefined;
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[2]}-${m[1]}`;
  };

  // Parser estruturado Orinter: "Cidade (IATA) ... Cidade (IATA) ... dd/mm/yy hh:mm ... Voo: 3823"
  const orinterLegRegex =
    /([A-Za-zÀ-ÿ\s.-]{2,40})\s*\(([A-Z]{3})\)\s*(?:AT[ÉE]\s*|->|→|\n)*\s*(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}:\d{2})[\s\S]{0,120}?([A-Za-zÀ-ÿ\s.-]{2,40})\s*\(([A-Z]{3})\)[\s\S]{0,80}?(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}:\d{2})[\s\S]{0,160}?(?:Cia\s*A[ée]rea\s*:\s*[-]?\s*([A-Za-zÀ-ÿ\s]+?))?(?:\s+Voo\s*:\s*(?:[A-Z]{2}\s*)?(\d{2,5}))/gi;
  const orinterLegs: Array<{
    from_city: string;
    from_iata: string;
    departure_date?: string;
    departure_time: string;
    to_city: string;
    to_iata: string;
    arrival_date?: string;
    arrival_time: string;
    airline?: string;
    flight_number?: string;
    index: number;
  }> = [];
  let om: RegExpExecArray | null;
  while ((om = orinterLegRegex.exec(clean)) !== null && orinterLegs.length < 12) {
    orinterLegs.push({
      from_city: om[1].replace(/\n/g, " ").trim(),
      from_iata: om[2].toUpperCase(),
      departure_date: parseShortBrDateToIso(om[3]),
      departure_time: om[4],
      to_city: om[5].replace(/\n/g, " ").trim(),
      to_iata: om[6].toUpperCase(),
      arrival_date: parseShortBrDateToIso(om[7]),
      arrival_time: om[8],
      airline: om[9]?.replace(/\n/g, " ").trim() || undefined,
      flight_number: om[10]?.trim() || undefined,
      index: om.index,
    });
  }

  if (orinterLegs.length >= 2) {
    const voltaMarkerIdx = clean.search(/\bVOLTA\b[\s\S]{0,80}?(?:\d\s*Adultos|sem\s+bagagem|\d{2}\/\d{2}\/\d{4})/i);
    const baggageMatch = clean.match(/\b(sem\s+bagagem|1x?\s*mala\s+despachada[^\n]*|bagagem\s+inclusa[^\n]*)/i);
    const baggageText = baggageMatch ? baggageMatch[1].trim() : undefined;
    const cabinMatch = clean.match(/\b(ECON[ÔO]MICA|EXECUTIVA|PREMIUM\s*ECONOMY|PRIMEIRA\s*CLASSE)\b/i);
    const cabinText = cabinMatch ? cabinMatch[1].trim() : undefined;

    const firstOriginIata = orinterLegs[0].from_iata;
    let splitIdx = -1;
    if (voltaMarkerIdx !== -1) {
      splitIdx = orinterLegs.findIndex((l) => l.index > voltaMarkerIdx);
    }
    if (splitIdx <= 0) {
      // Detecta onde começa a volta pela mudança de data (>= 2 dias) ou retorno para origem
      for (let i = 1; i < orinterLegs.length; i++) {
        const prevDate = orinterLegs[i - 1].arrival_date || orinterLegs[i - 1].departure_date;
        const currDate = orinterLegs[i].departure_date;
        if (prevDate && currDate) {
          const diffDays = (Date.parse(`${currDate}T00:00:00Z`) - Date.parse(`${prevDate}T00:00:00Z`)) / 86_400_000;
          if (diffDays >= 2) {
            splitIdx = i;
            break;
          }
        }
        if (orinterLegs[i].to_iata === firstOriginIata && i < orinterLegs.length) {
          splitIdx = Math.ceil(orinterLegs.length / 2);
          break;
        }
      }
    }

    const groups: Array<{ dir: "ida" | "volta"; legs: typeof orinterLegs }> =
      splitIdx > 0 && splitIdx < orinterLegs.length
        ? [
            { dir: "ida", legs: orinterLegs.slice(0, splitIdx) },
            { dir: "volta", legs: orinterLegs.slice(splitIdx) },
          ]
        : [{ dir: "ida", legs: orinterLegs }];

    for (const grp of groups) {
      const first = grp.legs[0];
      const last = grp.legs[grp.legs.length - 1];
      const connAirports = grp.legs
        .slice(0, -1)
        .map((l) => l.to_iata)
        .filter((c) => c && c !== first.from_iata && c !== last.to_iata);
      flights.push({
        leg: grp.dir,
        type: grp.dir === "volta" ? "return" : "outbound",
        airline: first.airline || "LATAM",
        airline_name: first.airline || "LATAM",
        flight_number: grp.legs.map((l) => l.flight_number).filter(Boolean).join(" / ") || undefined,
        origin_iata: first.from_iata,
        origin_city: first.from_city,
        destination_iata: last.to_iata,
        destination_city: last.to_city,
        departure_time: first.departure_time,
        arrival_time: last.arrival_time,
        date: first.departure_date || (grp.dir === "volta" ? travelEnd : travelStart),
        departure_date: first.departure_date || (grp.dir === "volta" ? travelEnd : travelStart),
        arrival_date: last.arrival_date || first.departure_date,
        baggage: baggageText,
        baggage_included: baggageText,
        cabin_class: cabinText,
        stops_count: Math.max(0, grp.legs.length - 1),
        connections_count: Math.max(0, grp.legs.length - 1),
        ...(connAirports.length > 0
          ? {
              connection_airports: connAirports,
              connection_details: grp.legs.slice(0, -1).map((l) => ({
                iata: l.to_iata,
                city: l.to_city,
              })),
            }
          : {}),
        legs: grp.legs.map((l) => ({
          from_iata: l.from_iata,
          from_city: l.from_city,
          departure_date: l.departure_date,
          departure_time: l.departure_time,
          to_iata: l.to_iata,
          to_city: l.to_city,
          arrival_date: l.arrival_date,
          arrival_time: l.arrival_time,
          airline: l.airline,
          flight_number: l.flight_number,
          cabin_class: cabinText,
        })),
      });
    }
  }

  const AIRLINE_MAP: Record<string, string> = {
    LA: "LATAM",
    JJ: "LATAM",
    G3: "GOL",
    AD: "Azul",
    TP: "TAP",
    CM: "Copa Airlines",
    AV: "Avianca",
    AR: "Aerolíneas Argentinas",
    AF: "Air France",
    KL: "KLM",
    IB: "Iberia",
    AA: "American Airlines",
    UA: "United Airlines",
    DL: "Delta",
    H2: "SKY Airline",
    JA: "JetSMART",
    UX: "Air Europa",
    LH: "Lufthansa",
    BA: "British Airways",
    AC: "Air Canada",
    TK: "Turkish Airlines",
    EK: "Emirates",
    QR: "Qatar Airways",
  };
  const flightCodeRegex = /\b(LA|G3|AD|TP|AA|AF|JJ|CM|AV|AR|KL|IB|UA|DL|H2|JA|UX|LH|BA|AC|TK|EK|QR)\s*(\d{3,4})\b/gi;
  const hasOrinterFlights = flights.length > 0;
  let fMatch: RegExpExecArray | null;
  let fIdx = 0;
  while (!hasOrinterFlights && (fMatch = flightCodeRegex.exec(clean)) !== null && fIdx < 6) {
    const code = fMatch[1].toUpperCase();
    const airline = AIRLINE_MAP[code] || code;
    const matchIndex = fMatch.index;
    const lineStart = clean.lastIndexOf("\n", matchIndex);
    const nextLineBreak = clean.indexOf("\n", matchIndex);
    const afterNextLine = nextLineBreak === -1 ? clean.length : clean.indexOf("\n", nextLineBreak + 1);
    const nextLinePreview =
      nextLineBreak !== -1
        ? clean.slice(nextLineBreak + 1, afterNextLine === -1 ? clean.length : afterNextLine)
        : "";
    const nextLineIsAnotherFlight = /\b(?:LA|G3|AD|TP|AA|AF|JJ)\s*\d{3,4}\b/i.test(nextLinePreview);
    const contextEnd = nextLineIsAnotherFlight
      ? nextLineBreak
      : afterNextLine === -1
        ? clean.length
        : afterNextLine;
    const flightContext = clean.slice(lineStart === -1 ? 0 : lineStart + 1, contextEnd === -1 ? clean.length : contextEnd);

    const routeChainMatch = flightContext.match(/\b([A-Z]{3})\s*(?:->|→|\/|-)\s*([A-Z]{3})(?:\s*(?:->|→|\/|-)\s*([A-Z]{3}))?(?:\s*(?:->|→|\/|-)\s*([A-Z]{3}))?\b/);
    const originIata = routeChainMatch?.[1];
    const chainTail = routeChainMatch ? [routeChainMatch[2], routeChainMatch[3], routeChainMatch[4]].filter(Boolean) : [];
    const destIata = chainTail.length > 0 ? chainTail[chainTail.length - 1] : undefined;
    const chainConns = chainTail.length > 1 ? chainTail.slice(0, -1) : [];

    const connAirportMatches = Array.from(
      flightContext.matchAll(/(?:conex[aã]o|escala|parada|via)\s*(?:em|no|na)?\s*(?:\(?([A-Z]{3})\)?)/gi),
    ).map((m) => m[1].toUpperCase());
    const connectionAirports = Array.from(
      new Set([...chainConns, ...connAirportMatches].filter((c) => c !== originIata && c !== destIata)),
    );

    const stopsMatch = flightContext.match(/(\d+)\s*(?:paradas?|conex[õo]es|conex[aã]o|escalas?)/i);
    const isDirect = /\b(?:voo\s*direto|direto|sem\s*paradas?|non-?stop)\b/i.test(flightContext);
    const parsedStops = stopsMatch
      ? parseInt(stopsMatch[1], 10)
      : isDirect
        ? 0
        : connectionAirports.length;

    const waitMatch =
      flightContext.match(/(?:tempo\s*de\s*conex[aã]o|conex[aã]o\s*(?:de|em\s*[A-Z]{3}\s*[:-]?)|espera\s*(?:de)?|escala\s*(?:de)?)\s*[:\-]?\s*(\d{1,2}\s*h(?:\s*\d{1,2}\s*m(?:in)?)?|\d{1,3}\s*m(?:in)?)/i) ||
      flightContext.match(/\(\s*(\d{1,2}\s*h(?:\s*\d{1,2}\s*m(?:in)?)?)\s*(?:de\s*)?(?:conex[aã]o|espera)\s*\)/i);
    const connectionWait = waitMatch ? waitMatch[1].replace(/\s+/g, " ").trim() : undefined;

    const durationMatch = flightContext.match(/(?:dura[çc][aã]o(?:\s*total)?|tempo\s*(?:de\s*)?viagem)\s*[:\-]?\s*(\d{1,2}\s*h(?:\s*\d{1,2}\s*m(?:in)?)?)/i);
    const totalDuration = durationMatch ? durationMatch[1].replace(/\s+/g, " ").trim() : undefined;

    const timeMatches = Array.from(flightContext.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\b/g)).map((m) => `${m[1]}:${m[2]}`);

    flights.push({
      leg: fIdx === 0 ? "ida" : "volta",
      type: fIdx === 0 ? "outbound" : "return",
      airline,
      airline_name: airline,
      flight_number: `${code} ${fMatch[2]}`,
      ...(originIata ? { origin_iata: originIata } : {}),
      ...(destIata ? { destination_iata: destIata } : {}),
      ...(timeMatches[0] ? { departure_time: timeMatches[0] } : {}),
      ...(timeMatches[1] ? { arrival_time: timeMatches[1] } : {}),
      date: fIdx === 0 ? travelStart : travelEnd,
      departure_date: fIdx === 0 ? travelStart : travelEnd,
      stops_count: Math.max(parsedStops, connectionAirports.length),
      connections_count: Math.max(parsedStops, connectionAirports.length),
      ...(connectionAirports.length > 0 ? { connection_airports: connectionAirports } : {}),
      ...(connectionWait ? { connection_wait: connectionWait, layover_duration: connectionWait } : {}),
      ...(totalDuration ? { duration: totalDuration, total_duration: totalDuration } : {}),
    });
    fIdx++;
  }

  // 10b. Traslados determinísticos + captura multi-linha de observações completas (ex: Otium pág. 3)
  const deterministicTransfers: NormalizedExtractedTransfer[] = [];
  const transferNotesChunks: string[] = [];
  const transferNotesBlockMatch = clean.match(
    /(?:Permitido\s+\d+\s+mala[\s\S]{0,2500}?)(?=Lista\s+de\s+Hot[ée]is|INFORMA[ÇC][ÕO]ES\s+GERAIS|Forma\s+de\s+Pagamento|$)/i,
  );
  if (transferNotesBlockMatch?.[0]) {
    transferNotesChunks.push(transferNotesBlockMatch[0].trim());
  }
  const transferSupplierMatch = clean.match(
    /(?:fornecedor|staff\s+da|logomarca\s+da|informar\s+[àa])\s+([A-ZÀ-ÿ][A-Za-zÀ-ÿ\s]{2,40}?(?:International|Receptivo|Turismo|Transfers?|Tour)?)(?=\s+(?:est[áa]|atrav[ée]s|n[ãa]o|\.|,))/i,
  );
  const transferEmergencyMatch = clean.match(/(?:emergencial|WhatsApp)\s*[:\-]?\s*(\+?\d[\d\s()-]{8,20})/i);
  const transferDurationMatch = clean.match(/Dura[çc][ãa]o\s*[:\-]?\s*([^\n]{4,100})/i);
  const transferExclusionsMatch = clean.match(/N[ãa]o\s+inclui\s*[:\-]?\s*([^\n]{4,220})/i);
  const transferLangMatch = clean.match(/Idioma\s+do\s+Motorista\s*[:\-]?\s*([^\n]{3,60})/i);
  const transferLuggageMatch = clean.match(/(Permitido\s+\d+\s+mala[^\n]{3,120})/i);
  const transferMeetingMatch = clean.match(/(?:AO\s+CHEGAR\s+NO\s+AEROPORTO\s*\n?)([\s\S]{20,700}?)(?=\n(?:N[ãa]o\s+inclui|Importante|Dura[çc][ãa]o|Lista\s+de\s+Hot|$))/i);

  for (const line of lines) {
    if (
      /\b(?:transfer|traslado|transporte\s+aeroporto|receptivo)\b/i.test(line) &&
      !/^(?:incluso|inclui|observa[çc][õo]es|para\s+o\s+traslado|voc[êe]\s+dever[áa])/i.test(line)
    ) {
      const { transfer } = splitTransferAndCombinedTours(
        {
          name: line,
          date: travelStart,
          ...(transferNotesChunks.length > 0 ? { notes: transferNotesChunks.join("\n\n") } : {}),
          ...(transferSupplierMatch?.[1] ? { supplier: transferSupplierMatch[1].trim() } : {}),
          ...(transferEmergencyMatch?.[1] ? { emergency_phone: transferEmergencyMatch[1].trim() } : {}),
          ...(transferDurationMatch?.[1] ? { duration: transferDurationMatch[1].trim() } : {}),
          ...(transferExclusionsMatch?.[1] ? { exclusions: transferExclusionsMatch[1].trim() } : {}),
          ...(transferLangMatch?.[1] ? { driver_language: transferLangMatch[1].trim() } : {}),
          ...(transferLuggageMatch?.[1] ? { luggage_notes: transferLuggageMatch[1].trim() } : {}),
          ...(transferMeetingMatch?.[1] ? { meeting_point: transferMeetingMatch[1].trim() } : {}),
        },
        deterministicTransfers.length,
      );
      if (transfer && !deterministicTransfers.some((t) => t.name.toLowerCase() === transfer.name.toLowerCase())) {
        deterministicTransfers.push(transfer);
      }
    }
  }

  // 10c. Roteiro dia a dia determinístico ("Dia 1:", "Dia 2:", etc.)
  const rawItineraryLines: string[] = [];
  const itineraryDays: NormalizedExtractedItineraryDay[] = [];
  for (const line of lines) {
    const dayMatch = line.match(/^dia\s*(\d{1,2})\s*[:\-•–]?\s*(.+)$/i);
    if (dayMatch) {
      const dayNumber = parseInt(dayMatch[1], 10);
      const body = dayMatch[2].trim();
      const splitIdx = body.search(/\s*[:\-–]\s+/);
      const dayTitle = splitIdx > 0 ? body.slice(0, splitIdx).trim() : body.slice(0, 72);
      rawItineraryLines.push(line);
      itineraryDays.push({
        day_number: dayNumber,
        title: dayTitle || `Dia ${dayNumber}`,
        description: body,
        city: destination || null,
        overnight_city: destination || null,
      });
    }
  }

  // 11. Valores e Preços (Tarifa, Taxas, Impostos, Total, Câmbio e Parcelamento separado Cartão vs Boleto)
  // 11a. Bloco tabular colunar Orinter: "Tarifa \n Taxas \n Impostos \n Total com taxas e imp. \n R$ X \n R$ Y \n R$ Z \n R$ TOTAL"
  let tabularTarifaCents: number | undefined;
  let tabularTaxesCents: number | undefined;
  let tabularFeesCents: number | undefined;
  let tabularTotalCents: number | undefined;
  const orinterSummaryBlock = clean.match(
    /Tarifa[\s\S]{0,60}?Taxas[\s\S]{0,60}?Impostos[\s\S]{0,60}?Total\s+com\s+taxas\s+e\s+imp\.?([\s\S]{0,180})/i,
  );
  if (orinterSummaryBlock) {
    const blockAmounts = Array.from(
      orinterSummaryBlock[1].matchAll(/(?:R\$|BRL)\s*([\d.]+,\d{2})/gi),
    ).map((m) => parseMoneyToCents(m[1], { keyIsCents: false }));
    if (blockAmounts.length >= 4) {
      tabularTarifaCents = blockAmounts[0];
      tabularTaxesCents = blockAmounts[1];
      tabularFeesCents = blockAmounts[2];
      tabularTotalCents = blockAmounts[3];
    }
  }

  const extractStrictMoneyAfterLabel = (labelPattern: string): number | undefined => {
    const re = new RegExp(
      `(?:${labelPattern})\\s*[:\\-]?\\s*(?:\\([A-Z$]{2,4}\\)\\s*)?(?:(R\\$|BRL|US\\$|USD)\\s*)?([\\d.]+,\\d{2}|\\d{1,3}(?:\\.\\d{3})+(?:,\\d{2})?|\\d+\\.\\d{2})`,
      "gi",
    );
    const reMultiline = new RegExp(
      `(?:${labelPattern})[\\s\\S]{0,80}?(R\\$|BRL|US\\$|USD)\\s*([\\d.]+,\\d{2}|\\d+\\.\\d{2})`,
      "gi",
    );
    const candidates: number[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(clean)) !== null) {
      const hasCurrency = Boolean(m[1]);
      const rawAmt = m[2];
      if (!hasCurrency && !/[.,]\d{2}$/.test(rawAmt)) continue;
      const cents = parseMoneyToCents(rawAmt, { keyIsCents: false });
      if (cents !== undefined && cents > 0) candidates.push(cents);
    }
    if (candidates.length === 0) {
      while ((m = reMultiline.exec(clean)) !== null) {
        const cents = parseMoneyToCents(m[2], { keyIsCents: false });
        if (cents !== undefined && cents > 0) candidates.push(cents);
      }
    }
    return candidates.length > 0 ? candidates[0] : undefined;
  };

  const productsSubtotalCents =
    tabularTarifaCents ??
    extractStrictMoneyAfterLabel("(?:^|\\n)\\s*(?:Tarifa(?:\\s+dos\\s+Produtos)?|Subtotal|Produtos)");

  let grossPriceCents =
    tabularTotalCents ??
    extractStrictMoneyAfterLabel(
      "total\\s+geral(?:\\s+com\\s+taxas?(?:\\s+e\\s+imp\\.?)?)?|total\\s+com\\s+taxas?(?:\\s+e\\s+imp\\.?)?|total\\s+da\\s+viagem|total\\s+do\\s+pacote|valor\\s+total|valor\\s+do\\s+pacote|valor\\s+final|pre[çc]o\\s+total|pre[çc]o\\s+final|total\\s+a\\s+pagar|gross\\s+price|[àa]\\s+vista|total\\s*\\(\\s*(?:R\\$|BRL)\\s*\\)",
    );

  const taxesCents = tabularTaxesCents ?? extractStrictMoneyAfterLabel("(?:^|\\n)\\s*Taxas?(?:\\s*de\\s*embarque)?");
  const feesCents = tabularFeesCents ?? extractStrictMoneyAfterLabel("(?:^|\\n)\\s*Impostos?");

  let exchangeRate: number | undefined;
  let exchangeRateDate: string | undefined;
  const cambioMatch = clean.match(/c[âa]mbio\s*R\$\s*(\d+[.,]\d{2,4})(?:[^\n]{0,40}?(\d{2}\/\d{2}\/\d{4}))?/i);
  if (cambioMatch) {
    exchangeRate = Number(cambioMatch[1].replace(",", "."));
    if (cambioMatch[2]) {
      const dm = cambioMatch[2].match(/(\d{2})\/(\d{2})\/(\d{4})/);
      if (dm) exchangeRateDate = `${dm[3]}-${dm[2]}-${dm[1]}`;
    }
  }

  let operatorNetCents: number | undefined;
  const netMatch = clean.match(
    /(?:valor\s+l[íi]quido(?:\s+operadora)?|l[íi]quido(?:\s+operadora)?|net\s*price|valor\s*operadora)\s*[:\-]?\s*(?:R\$\s*)?([\d.,]+)/i,
  );
  if (netMatch) {
    operatorNetCents = parseMoneyToCents(netMatch[1], { keyIsCents: false });
  }

  let suggestedCommissionCents: number | undefined;
  const commMatch = clean.match(
    /(?:comiss[ãa]o(?:\s+sugerida)?|over(?:\s+ag[êe]ncia)?|margem)\s*[:\-]?\s*(?:R\$\s*)?([\d.,]+)/i,
  );
  if (commMatch) {
    suggestedCommissionCents = parseMoneyToCents(commMatch[1], { keyIsCents: false });
  }

  let maxInstallments: number | undefined;
  let cardInstallments: number | undefined;
  let boletoInstallments: number | undefined;
  let installmentCents: number | undefined;

  const financeSlice = clean.slice(clean.search(/(?:financeiro|forma\s+de\s+pagamento|condi[çc][õo]es|pagamento)/i) || 0);
  const cardInstMatch = financeSlice.match(
    /Cart[ãa]o\s+de\s+Cr[ée]dito\s*[:\-]?\s*(?:Em\s+at[ée]|At[ée])?\s*(\d{1,2})\s*(?:x|parcelas?)/i,
  );
  if (cardInstMatch) {
    const n = parseInt(cardInstMatch[1], 10);
    if (n >= 1 && n <= 24) cardInstallments = n;
  }
  const boletoInstMatch = financeSlice.match(
    /Boleto\s+Banc[áa]rio\s*[:\-]?\s*(?:Em\s+at[ée]|At[ée])?\s*(\d{1,2})\s*(?:x|parcelas?)/i,
  );
  if (boletoInstMatch) {
    const n = parseInt(boletoInstMatch[1], 10);
    if (n >= 1 && n <= 24) boletoInstallments = n;
  }

  const instMatch = financeSlice.match(
    /(?:(?:em\s+at[ée]|at[ée]|ou|em)\s+)?(\d{1,2})\s*(?:x|parcelas?)\s*(?:(?:sem\s+juros|iguais|fixas)\s*)?(?:de\s*)?(?:R\$\s*)?([\d.,]+)?/i,
  ) || clean.match(
    /(?:(?:em\s+at[ée]|at[ée])\s+)(\d{1,2})\s*(?:x|parcelas?)\s*(?:(?:sem\s+juros|iguais|fixas)\s*)?(?:de\s*)?(?:R\$\s*)?([\d.,]+)?/i,
  );

  if (instMatch) {
    const parsedInst = parseInt(instMatch[1], 10);
    if (parsedInst >= 1 && parsedInst <= 24) {
      maxInstallments = parsedInst;
      if (instMatch[2]) {
        installmentCents = parseMoneyToCents(instMatch[2], { keyIsCents: false });
      }
    }
  }

  const effectiveMaxInstallments = cardInstallments || maxInstallments || boletoInstallments || (grossPriceCents ? 10 : undefined);
  if ((!grossPriceCents || grossPriceCents <= 0) && productsSubtotalCents && productsSubtotalCents > 0) {
    grossPriceCents = productsSubtotalCents + (taxesCents || 0) + (feesCents || 0);
  }
  if ((!grossPriceCents || grossPriceCents <= 0) && effectiveMaxInstallments && installmentCents && installmentCents > 0) {
    grossPriceCents = effectiveMaxInstallments * installmentCents;
  }
  if (!grossPriceCents || grossPriceCents <= 0) {
    const currencyMatches = Array.from(clean.matchAll(/(?:R\$|BRL)\s*([\d.]+,\d{2})/gi))
      .map((m) => parseMoneyToCents(m[1], { keyIsCents: false }) || 0)
      .filter((c) => c >= 5000);
    if (currencyMatches.length > 0) {
      grossPriceCents = Math.max(...currencyMatches);
    }
  }
  const effectiveInstallmentCents =
    installmentCents ||
    (grossPriceCents && effectiveMaxInstallments
      ? Math.round(grossPriceCents / effectiveMaxInstallments)
      : undefined);

  const resolvedDetOrigin =
    origin ||
    resolveAirportCityLabel(flights[0]?.origin_iata, flights[0]?.origin_city) ||
    null;
  const resolvedDetReturnFlight = flights.find((f) => f.type === "return" || f.leg === "volta");
  const resolvedDetStart = travelStart || flights[0]?.departure_date || null;
  const resolvedDetEnd =
    travelEnd ||
    resolvedDetReturnFlight?.departure_date ||
    resolvedDetReturnFlight?.arrival_date ||
    (flights.length > 1 ? flights[flights.length - 1]?.arrival_date || flights[flights.length - 1]?.departure_date : null) ||
    null;

  const policies = extractStructuredPoliciesFromText(clean, resolvedDetStart || undefined);

  return {
    operator_name: operatorName || null,
    quote_reference_number: quoteReferenceNumber || null,
    client_name: clientName || null,
    client_phone: clientPhone || null,
    client_document: clientDocument || null,
    destination: destination || "Destino a definir",
    origin: resolvedDetOrigin,
    travel_start: resolvedDetStart,
    travel_end: resolvedDetEnd,
    adults_count: adultsCount || (clean.length > 50 ? 2 : undefined),
    children_count: childrenCount || 0,
    infants_count: infantsCount || 0,
    hotels,
    flights,
    ...(deterministicTransfers.length > 0 ? { transfers: deterministicTransfers } : {}),
    ...(rawItineraryLines.length > 0 ? { raw_itinerary_lines: rawItineraryLines } : {}),
    ...(itineraryDays.length > 0 ? { itinerary_days: itineraryDays } : {}),
    products_subtotal_cents: productsSubtotalCents || null,
    gross_price_cents: grossPriceCents || null,
    taxes_cents: taxesCents || null,
    fees_cents: feesCents || null,
    exchange_rate: exchangeRate || null,
    exchange_rate_date: exchangeRateDate || null,
    operator_net_cents: operatorNetCents || null,
    suggested_commission_cents: suggestedCommissionCents || null,
    max_installments: effectiveMaxInstallments || null,
    card_installments: cardInstallments || null,
    boleto_installments: boletoInstallments || null,
    installment_cents: effectiveInstallmentCents || null,
    ...policies,
  };
}

/**
 * Extrai deterministicamente políticas isoladas por fornecedor, tokens GDS (Orinter/FRT),
 * prazos de multa com data/hora exata, regras de menores (ECA), taxas locais e locação.
 */
export function extractStructuredPoliciesFromText(
  clean: string,
  travelStart?: string | null,
): Partial<NormalizedQuoteExtractionEnvelope> {
  const penaltyTiers: NonNullable<NormalizedQuoteExtractionEnvelope["penalty_tiers"]> = [];
  const hotelLines: string[] = [];
  const airLines: string[] = [];
  const transferLines: string[] = [];
  const carLines: string[] = [];
  const generalLines: string[] = [];

  const toIsoDateTime = (brDate: string, timeStr?: string): string | null => {
    const isoDate = normalizeDateToken(brDate);
    if (!isoDate) return null;
    const hhmmss = timeStr && /^\d{2}:\d{2}(:\d{2})?$/.test(timeStr)
      ? (timeStr.length === 5 ? `${timeStr}:00` : timeStr)
      : "23:59:59";
    return `${isoDate}T${hhmmss}`;
  };

  // 1. Prazo de reserva / emissão
  const bookingDeadlineMatch = clean.match(/prazo\s+de\s+reserva\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{2}:\d{2}))?/i);
  const bookingEmissionDeadline = bookingDeadlineMatch
    ? toIsoDateTime(bookingDeadlineMatch[1], bookingDeadlineMatch[2])
    : null;

  // 2. Marcos exatos de penalidade em moeda (ex: "A partir de 15/06/2027 às 21:00:00 será cobrado BRL 776,10")
  const exactPenaltyRegex =
    /(?:a\s+partir\s+de|ap[óo]s)\s+(\d{2}\/\d{2}\/\d{4})(?:\s+[àa]s?\s+(\d{2}:\d{2}(?::\d{2})?))?[^\n.]{0,60}?(?:cobrad[oa]|multa(?:\s+de)?|penaliza[çc][ãa]o(?:\s+de)?)\s*(?:R\$|BRL)?\s*([\d.,]+)/gi;
  let epMatch: RegExpExecArray | null;
  while ((epMatch = exactPenaltyRegex.exec(clean)) !== null) {
    const startsAt = toIsoDateTime(epMatch[1], epMatch[2]);
    const cents = parseMoneyToCents(epMatch[3], { keyIsCents: false });
    if (startsAt && cents && cents > 0) {
      const endsFree = new Date(new Date(startsAt).getTime() - 1000).toISOString().slice(0, 19);
      if (penaltyTiers.length === 0) {
        penaltyTiers.push({
          label: "[Hotel] Cancelamento gratuito antes do prazo limite",
          scope: "hotel",
          ends_at: endsFree,
          penalty_type: "free",
          description: `Sem multa de hospedagem antes de ${epMatch[1]}${epMatch[2] ? ` às ${epMatch[2]}` : ""}.`,
        });
      }
      penaltyTiers.push({
        label: `[Hotel] Penalidade após ${epMatch[1]}${epMatch[2] ? ` ${epMatch[2]}` : ""}`,
        scope: "hotel",
        starts_at: startsAt,
        penalty_type: "fixed",
        penalty_cents: cents,
        description: epMatch[0].trim(),
      });
      hotelLines.push(epMatch[0].trim());
    }
  }

  // 3. Tarifa Não Reembolsável explícita (FRT/Infotera)
  if (/\b(?:n[ãa]o\s+reembols[áa]vel|non[- ]?refundable)\b/i.test(clean)) {
    hotelLines.push("Tarifa de hospedagem não reembolsável (sujeita a 100% de retenção em caso de cancelamento).");
    if (!penaltyTiers.some((t) => t.scope === "hotel")) {
      penaltyTiers.push({
        label: "[Hotel] Tarifa Não Reembolsável",
        scope: "hotel",
        penalty_type: "full",
        penalty_pct: 100,
        description: "Reserva em tarifa promocional não reembolsável desde a confirmação.",
      });
    }
  }

  // 4. Alta vs Baixa temporada hotel (Orinter / Hotéis Net)
  const hotelSeasonLines = clean.match(/(?:cancelamentos\/altera[çc][ãa]o\s+de\s+reservas|alta\s+temporada|baixa\s+temporada|no\s*show)[^\n]{10,220}/gi);
  if (hotelSeasonLines) {
    hotelLines.push(...Array.from(new Set(hotelSeasonLines.map((l) => l.trim()))).slice(0, 4));
  }

  // 5. Check-in / Check-out, Early/Late, Check-in Online e Alteração de Nomes
  const checkinOutMatch = clean.match(/check-?in\s*[:\-]?\s*[^\n]{3,60}check-?out\s*[:\-]?\s*[^\n]{3,40}/i);
  if (checkinOutMatch) hotelLines.push(checkinOutMatch[0].trim());

  const earlyLateMatch = clean.match(/early\s+check-?in[^\n]{10,220}/i);
  if (earlyLateMatch) hotelLines.push(earlyLateMatch[0].trim());

  const nameChangeMatch = clean.match(/pol[íi]tica\s+de\s+altera[çc][ãa]o\s+de\s+nomes[^\n]{10,200}/i);
  if (nameChangeMatch) hotelLines.push(nameChangeMatch[0].trim());

  const onlineCheckinMatch = clean.match(/https?:\/\/[^\s]+checkin[^\s]*/i);
  const onlineCheckinUrl = onlineCheckinMatch ? onlineCheckinMatch[0].trim() : null;
  if (onlineCheckinUrl) {
    hotelLines.push(`Check-in Online disponível a partir de 48h antes: ${onlineCheckinUrl}`);
  }

  // 6. Tokens GDS / Aéreo (Orinter: CHANGE_PDE_TRUE_BRL_400_0, REFUND_PDE_TRUE_PERCENT_90)
  const changeTokenMatch = clean.match(/CHANGE_(?:PDE|ADE)_(?:TRUE|FALSE)_(?:BRL|USD|EUR)_([\d_]+)/i);
  if (changeTokenMatch) {
    const rawNum = changeTokenMatch[1].replace(/_/g, ".");
    const changeCents = parseMoneyToCents(rawNum, { keyIsCents: false });
    if (changeCents && changeCents > 0) {
      airLines.push(`Alteração aérea (regra tarifária): taxa de R$ ${(changeCents / 100).toFixed(2).replace(".", ",")} por passageiro + eventual diferença tarifária.`);
    }
  }
  const refundTokenMatch = clean.match(/REFUND_(?:PDE|ADE)_(?:TRUE|FALSE)_PERCENT_(\d{1,3})/i);
  if (refundTokenMatch) {
    const pct = parseInt(refundTokenMatch[1], 10);
    if (pct > 0 && pct <= 100) {
      airLines.push(`Reembolso aéreo (regra tarifária): penalidade/retenção de ${pct}% sobre a tarifa base (taxas de embarque reembolsáveis).`);
      penaltyTiers.push({
        label: `[Aéreo] Penalidade tarifária de reembolso (${pct}%)`,
        scope: "flight",
        penalty_type: "percent",
        penalty_pct: pct,
        description: "Aplicável após o prazo de 24h de arrependimento da Resolução ANAC nº 400.",
      });
    }
  }
  if (/sem\s+bagagem|0x\s*mala\s*despachada/i.test(clean)) {
    airLines.push("Bagagem aérea: tarifa sem mala despachada inclusa (apenas item pessoal + mala de mão até 10kg conforme bilhete).");
  }
  if (/churning/i.test(clean)) {
    airLines.push("Regra de Churning: máximo de 3 alterações/reservas repetidas por segmento; 4ª tentativa sujeita a taxa administrativa (ADM).");
  }
  if (/fake\s+names/i.test(clean)) {
    airLines.push("Fake Names: reservas com nomes fictícios ou duplicados geram cobrança administrativa (ADM) repassada ao emissor.");
  }

  // 7. Receptivos / Transfers / Passeios
  const transferMatches = clean.match(/(?:limite\s+de\s+tempo\s+para\s+espera|hor[áa]rio\s+de\s+pick-?up|franquia\s+de\s+bagagem\s+no\s+transfer|pol[íi]tica\s+de\s+chd|pol[íi]tica\s+de\s+cadeirinha|as\s+datas\s+dos\s+passeios\s+regulares)[^\n]{10,240}/gi);
  if (transferMatches) {
    transferLines.push(...Array.from(new Set(transferMatches.map((l) => l.trim()))));
  }

  // 8. Menores (ECA Art. 82) e Taxas Locais
  const minorMatch = clean.match(/(?:pol[íi]tica\s+de\s+viagem\s*&\s*hospedagem\s+de\s+menores|artigo\s+82\s+do\s+eca|crian[çc]as\s+(?:de\s+)?at[ée]\s+1[12]\s+anos)[^\n]{15,350}/i);
  const minorTravelPolicy = minorMatch ? minorMatch[0].trim() : null;

  const localFeesMatch = clean.match(/(?:resort\s+fee|taxa\s+de\s+turismo|taxas\s+municipais)[^\n]{10,220}/i);
  const localHotelFees = localFeesMatch ? localFeesMatch[0].trim() : null;

  // 9. Locação de Carros (72h + CNH física)
  if (/loca[çc][ãa]o\s+(?:internacional|nacional|de\s+carros)|reservas\s+de\s+loca[çc][õo]es|hor[áa]rio\s+reservado\s+para\s+retirada/i.test(clean)) {
    if (/72\s*horas\s+de\s+anteced[êe]ncia/i.test(clean)) {
      carLines.push("Cancelamento gratuito até 72h antes da retirada; abaixo de 72h sujeito a cobrança total ou parcial.");
      penaltyTiers.push({
        label: "[Locação] Cancelamento gratuito até 72h antes da retirada",
        scope: "car",
        penalty_type: "free",
        description: "Após 72h da retirada reservada, cobrança total ou parcial conforme locadora.",
      });
    }
    if (/cnh\s+f[íi]sica/i.test(clean)) {
      carLines.push("Locação internacional exige CNH física válida (CNH digital não aceita), PID quando aplicável e cartão de crédito físico nominal.");
    }
  }

  // 10. Taxas administrativas da operadora (ex: FRT 0-7d / 8-30d / 30d+ ou Orinter 15%)
  if (/de\s+8\s+a\s+30\s+dias[^\n]{5,80}7%|de\s+30\s+dias\s+ou\s+mais[^\n]{5,80}10%/i.test(clean)) {
    generalLines.push("Taxa administrativa da operadora (FRT): 0–7 dias da assinatura apenas multas de fornecedores; 8–30 dias 7% + fornecedores; 30+ dias 10% + fornecedores.");
  } else if (/multa\s+de\s+15%\s+sobre\s+o\s+valor\s+do\s+contrato/i.test(clean)) {
    generalLines.push("Taxa administrativa da operadora (Orinter): 15% sobre o valor do contrato + perdas e multas de fornecedores.");
  }
  if (/boleto\s+banc[áa]rio\s+somente\s+para\s+embarques\s+superiores\s+a\s+90\s+dias/i.test(clean)) {
    generalLines.push("Boleto bancário disponível apenas para embarques com mais de 90 dias de antecedência (sujeito a análise de crédito).");
  }
  if (/60%\s+do\s+total\s+da\s+viagem/i.test(clean)) {
    generalLines.push("Regra Tarifa Operadora: estada mínima de hospedagem de 60% (acima de 7 noites nac. / 15 noites int.) ou 100% abaixo disso, sob pena de ADM.");
  }

  const cancellationSummaryParts = [
    hotelLines[0] ? `Hospedagem: ${hotelLines[0]}` : "",
    airLines[0] ? `Aéreo: ${airLines[0]}` : "",
    generalLines[0] ? `Operadora: ${generalLines[0]}` : "",
  ].filter(Boolean);

  return {
    ...(hotelLines.length > 0 ? { hotel_policies: hotelLines.join("\n") } : {}),
    ...(airLines.length > 0 ? { air_policies: airLines.join("\n") } : {}),
    ...(transferLines.length > 0 ? { transfer_tour_policies: transferLines.join("\n") } : {}),
    ...(carLines.length > 0 ? { car_rental_policies: carLines.join("\n") } : {}),
    ...(generalLines.length > 0 ? { general_policies: generalLines.join("\n") } : {}),
    ...(minorTravelPolicy ? { minor_travel_policy: minorTravelPolicy } : {}),
    ...(localHotelFees ? { local_hotel_fees: localHotelFees } : {}),
    ...(onlineCheckinUrl ? { online_checkin_url: onlineCheckinUrl } : {}),
    ...(bookingEmissionDeadline ? { booking_emission_deadline: bookingEmissionDeadline } : {}),
    ...(penaltyTiers.length > 0 ? { penalty_tiers: penaltyTiers } : {}),
    ...(cancellationSummaryParts.length > 0 ? { cancellation_rules: cancellationSummaryParts.join(" | ") } : {}),
  };
}

function normalizeTagKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * SSOT para derivação determinística + semântica de Inclusões e Exclusões
 * a partir dos serviços reais presentes no orçamento/proposta (voos, hotéis,
 * traslados, seguros, passeios, ingressos, locação, cruzeiros, políticas).
 * Elimina o estado contraditório de "0 Inclusões" quando o pacote já tem voo, hotel e transfer.
 */
export function deriveCanonicalInclusionsAndExclusions(input: {
  inclusions?: Array<string | null | undefined> | null;
  exclusions?: Array<string | null | undefined> | null;
  flights?: Array<Record<string, any>> | null;
  hotels?: Array<Record<string, any>> | null;
  transfers?: Array<Record<string, any> | string> | null;
  tours?: Array<Record<string, any> | string> | null;
  tickets?: Array<Record<string, any>> | null;
  insurances?: Array<Record<string, any>> | null;
  carRentals?: Array<Record<string, any>> | null;
  busSegments?: Array<Record<string, any>> | null;
  cruises?: Array<Record<string, any>> | null;
  localHotelFees?: string | null;
  airPolicies?: string | null;
}): { inclusions: string[]; exclusions: string[] } {
  const flights = Array.isArray(input.flights) ? input.flights.filter((f) => f && typeof f === "object") : [];
  const hotels = Array.isArray(input.hotels) ? input.hotels.filter((h) => h && typeof h === "object") : [];
  const transfers = Array.isArray(input.transfers) ? input.transfers.filter(Boolean) : [];
  const tours = Array.isArray(input.tours) ? input.tours.filter(Boolean) : [];
  const tickets = Array.isArray(input.tickets) ? input.tickets.filter((t) => t && typeof t === "object") : [];
  const insurances = Array.isArray(input.insurances) ? input.insurances.filter((i) => i && typeof i === "object") : [];
  const carRentals = Array.isArray(input.carRentals) ? input.carRentals.filter((c) => c && typeof c === "object") : [];
  const busSegments = Array.isArray(input.busSegments) ? input.busSegments.filter((b) => b && typeof b === "object") : [];
  const cruises = Array.isArray(input.cruises) ? input.cruises.filter((c) => c && typeof c === "object") : [];

  const inclusions: string[] = [];
  const incKeys = new Set<string>();
  const addInclusion = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const key = normalizeTagKey(clean);
    if (!key || incKeys.has(key)) return;
    incKeys.add(key);
    inclusions.push(clean);
  };

  const exclusions: string[] = [];
  const excKeys = new Set<string>();
  const addExclusion = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const key = normalizeTagKey(clean);
    if (!key || excKeys.has(key)) return;
    excKeys.add(key);
    exclusions.push(clean);
  };

  // 1. Mantém inclusões explícitas vindas da IA/documento
  for (const raw of input.inclusions || []) {
    if (typeof raw === "string" && raw.trim()) addInclusion(raw);
  }
  // 2. Mantém exclusões explícitas vindas da IA/documento
  for (const raw of input.exclusions || []) {
    if (typeof raw === "string" && raw.trim()) addExclusion(raw);
  }

  const hasIncMatching = (re: RegExp) => inclusions.some((item) => re.test(normalizeTagKey(item)));
  const hasExcMatching = (re: RegExp) => exclusions.some((item) => re.test(normalizeTagKey(item)));

  const hasAnyService =
    flights.length > 0 ||
    hotels.length > 0 ||
    transfers.length > 0 ||
    tours.length > 0 ||
    tickets.length > 0 ||
    insurances.length > 0 ||
    carRentals.length > 0 ||
    busSegments.length > 0 ||
    cruises.length > 0;

  // 3. Derivação automática de INCLUSÕES a partir dos serviços reais
  if (flights.length > 0) {
    if (!hasIncMatching(/\b(?:passagem|aereo|voo)\b/)) {
      addInclusion(flights.length >= 2 ? "Passagem aérea ida e volta" : "Passagem aérea");
    }
    const baggageTexts = flights
      .map((f) => String(f.baggage || f.baggage_included || "").trim())
      .filter(Boolean)
      .join(" | ");
    const combinedAirText = `${baggageTexts} ${input.airPolicies || ""}`;
    const hasCheckedBag =
      /(?:23\s*kg|despachada|bagagem\s+inclusa)/i.test(baggageTexts) &&
      !/sem\s+bagagem|n[ãa]o\s+inclui\s+bagagem/i.test(baggageTexts);
    if (hasCheckedBag && !hasIncMatching(/bagagem\s+despachada/)) {
      addInclusion("Bagagem Despachada 23kg");
    }
    const explicitlyNoCheckedBag =
      /sem\s+bagagem|apenas\s+(?:bagagem\s+de\s+m[ãa]o|item\s+pessoal)|somente\s+(?:m[ãa]o|item\s+pessoal)|n[ãa]o\s+inclui\s+bagagem\s+despachada/i.test(
        combinedAirText,
      );
    if (explicitlyNoCheckedBag && !hasCheckedBag && !hasExcMatching(/bagagem/)) {
      addExclusion("Bagagem despachada extra");
    }
  }

  let hasAllInclusiveOrFullBoard = false;
  if (hotels.length > 0) {
    for (const h of hotels) {
      const name = String(h.hotel_name || h.name || "").trim();
      const meal = String(h.meal_plan || h.board_basis || "").trim();
      if (/all\s*inclusive|tudo\s+incluso|pens[ãa]o\s+completa/i.test(`${name} ${meal}`)) {
        hasAllInclusiveOrFullBoard = true;
      }
      const normalizedHotelKey = normalizeTagKey(name).slice(0, 18);
      if (
        name &&
        !/hotel\s+a\s+definir/i.test(name) &&
        (!normalizedHotelKey || !hasIncMatching(new RegExp(normalizedHotelKey)))
      ) {
        const nights = Number(h.nights_count || 0);
        const nightsPrefix = nights > 0 ? `${nights} noites em ` : "Hospedagem em ";
        const mealSuffix = meal ? ` (${meal})` : "";
        addInclusion(`${nightsPrefix}${name}${mealSuffix}`);
      }
    }
  }

  if (transfers.length > 0) {
    // Usa exatamente a tag canônica do botão de sugestão rápida para evitar duplicidade visual
    if (!hasIncMatching(/transfer\s+in\s+out\s+aeroporto/)) {
      addInclusion("Transfer In/Out Aeroporto ↔ Hotel");
    }
    for (const tr of transfers) {
      if (tr && typeof tr === "object" && typeof tr.exclusions === "string" && tr.exclusions.trim()) {
        addExclusion(tr.exclusions.trim());
      }
    }
  }

  const includedInsurances = insurances.filter((ins) => ins.included !== false);
  if (includedInsurances.length > 0 && !hasIncMatching(/seguro\s+viagem/)) {
    addInclusion("Seguro Viagem Cobertura Completa");
  }

  for (const tour of tours) {
    if (typeof tour === "string") {
      addInclusion(tour);
    } else if (tour && typeof tour === "object" && tour.included !== false && tour.is_included !== false) {
      const title = String(tour.title || tour.name || "").trim();
      if (title) addInclusion(title);
    }
  }

  for (const ticket of tickets) {
    if (ticket.included !== false) {
      const title = String(ticket.title || "").trim();
      if (title) addInclusion(title);
    }
  }

  for (const car of carRentals) {
    if (car.included !== false) {
      const label = [car.company, car.category].filter(Boolean).join(" — ");
      addInclusion(label ? `Locação de veículo (${label})` : "Locação de veículo");
    }
  }

  for (const cruise of cruises) {
    const label = String(cruise.ship_name || "").trim();
    if (label) addInclusion(`Cruzeiro ${label}`);
  }

  if (busSegments.length > 0 && !hasIncMatching(/rodoviario|onibus/)) {
    addInclusion("Transporte rodoviário");
  }

  // 4. Derivação automática de EXCLUSÕES coerentes (sem contradição com o que está incluso)
  if (hasAnyService) {
    if (input.localHotelFees && input.localHotelFees.trim() && !hasExcMatching(/taxa|resort\s+fee|municipal/)) {
      addExclusion("Taxas turísticas municipais no check-in");
    }
    if (includedInsurances.length === 0 && !hasIncMatching(/seguro/) && !hasExcMatching(/seguro/)) {
      addExclusion("Seguro viagem");
    }
    if (transfers.length === 0 && !hasIncMatching(/transfer|traslado/) && !hasExcMatching(/transfer|traslado/)) {
      addExclusion("Traslados aeroporto ↔ hotel");
    }
    if (hotels.length > 0 && !hasAllInclusiveOrFullBoard && !hasExcMatching(/refeic|bebid/)) {
      addExclusion("Refeições e bebidas não mencionadas");
    }
    if (tours.length === 0 && tickets.length === 0 && !hasIncMatching(/passeio|ingresso|city\s+tour/) && !hasExcMatching(/passeio|ingresso|atraco|opcional/)) {
      addExclusion("Ingressos em atrações opcionais");
    }
    if (!hasExcMatching(/despesas.*pesso/)) {
      addExclusion("Despesas de caráter pessoal");
    }
  }

  // 5. Anti-contradição: nunca listar em Exclusões um serviço que está efetivamente incluso
  const finalExclusions = exclusions.filter((exc) => {
    const k = normalizeTagKey(exc);
    if (transfers.length > 0 && /\b(?:traslados?|transfers?)\s+aeroporto/.test(k)) return false;
    if (includedInsurances.length > 0 && /^seguro\s+viagem/.test(k)) return false;
    if (hasIncMatching(/bagagem\s+despachada/) && /^bagagem\s+despachada/.test(k)) return false;
    if (hasAllInclusiveOrFullBoard && /^refeicoes\s+e\s+bebidas\s+nao\s+mencionadas/.test(k)) return false;
    return true;
  });

  return { inclusions, exclusions: finalExclusions };
}
