import { formatDateOnlyBr, parseDateOnlyParts } from "@/lib/datetime";
import { classifyVoucherFlights } from "@/lib/tourism/voucher-emergency-defaults";

export type PortalTabKey =
  | "resumo"
  | "infos"
  | "etapas"
  | "vouchers"
  | "vistos"
  | "pre_embarque"
  | "roteiro"
  | "memorias"
  | "politicas"
  | "financeiro"
  | "grupo"
  | "copilot"
  | "emergencia"
  | "mais";

export interface NormalizedPortalFlight {
  id: string;
  index: number;
  direction: "ida" | "volta" | "trecho";
  directionLabel: string;
  airline: string;
  flightNumber: string;
  originCode: string;
  originLabel: string;
  destinationCode: string;
  destinationLabel: string;
  departureDate: string | null;
  departureDateBr: string | null;
  departureTime: string;
  arrivalTime: string;
  duration: string | null;
  pnr: string;
  baggageSummary: string;
  handBaggageKg: number | null;
  checkedBaggageCount: number | null;
  cabinClass: string | null;
  seat: string | null;
  terminal: string | null;
  gate: string | null;
  raw: Record<string, any>;
}

export interface NormalizedPortalHotel {
  id: string;
  name: string;
  city: string;
  address: string;
  confirmationId: string;
  checkInRaw: string | null;
  checkOutRaw: string | null;
  checkInBr: string;
  checkOutBr: string;
  nights: number | null;
  roomType: string | null;
  mealPlan: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  phone: string | null;
  images: string[];
  media: any[];
  objectPosition?: string;
  imageScale?: number;
  raw: Record<string, any>;
}

export interface NormalizedPortalTip {
  id: string;
  title: string;
  description: string;
  category: string | null;
}

export interface TripCountdownInfo {
  status: "upcoming" | "today" | "ongoing" | "completed" | "unscheduled";
  daysUntilDeparture: number | null;
  label: string;
  shortLabel: string;
}

export function toSafePortalHref(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return null;
}

export function formatPortalDateBr(
  value: string | Date | null | undefined,
  fallback = "A definir",
): string {
  if (!value) return fallback;
  const formatted = formatDateOnlyBr(value);
  return formatted && formatted !== "—" ? formatted : fallback;
}

export function calculateNightsCount(
  startValue: string | Date | null | undefined,
  endValue: string | Date | null | undefined,
): number | null {
  const start = parseDateOnlyParts(startValue);
  const end = parseDateOnlyParts(endValue);
  if (!start || !end) return null;
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  const diffDays = Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : null;
}

export function computeTripCountdown(
  startValue: string | Date | null | undefined,
  endValue: string | Date | null | undefined,
  referenceDate: Date = new Date(),
): TripCountdownInfo {
  const start = parseDateOnlyParts(startValue);
  if (!start) {
    return {
      status: "unscheduled",
      daysUntilDeparture: null,
      label: "Datas em definição",
      shortLabel: "A definir",
    };
  }
  const ref = parseDateOnlyParts(referenceDate);
  if (!ref) {
    return {
      status: "unscheduled",
      daysUntilDeparture: null,
      label: "Datas em definição",
      shortLabel: "A definir",
    };
  }

  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const refUtc = Date.UTC(ref.year, ref.month - 1, ref.day);
  const diffDays = Math.round((startUtc - refUtc) / (1000 * 60 * 60 * 24));

  if (diffDays > 1) {
    return {
      status: "upcoming",
      daysUntilDeparture: diffDays,
      label: `Faltam ${diffDays} dias para o embarque`,
      shortLabel: `Em ${diffDays} dias`,
    };
  }
  if (diffDays === 1) {
    return {
      status: "upcoming",
      daysUntilDeparture: 1,
      label: "Embarque amanhã",
      shortLabel: "Amanhã",
    };
  }
  if (diffDays === 0) {
    return {
      status: "today",
      daysUntilDeparture: 0,
      label: "Embarque hoje",
      shortLabel: "Hoje",
    };
  }

  const end = parseDateOnlyParts(endValue);
  if (end) {
    const endUtc = Date.UTC(end.year, end.month - 1, end.day);
    if (refUtc <= endUtc) {
      return {
        status: "ongoing",
        daysUntilDeparture: 0,
        label: "Viagem em andamento",
        shortLabel: "Em viagem",
      };
    }
  }

  return {
    status: "completed",
    daysUntilDeparture: diffDays,
    label: "Viagem concluída",
    shortLabel: "Concluída",
  };
}

function extractAirportCodeAndLabel(
  fl: Record<string, any>,
  side: "origin" | "destination",
): { code: string; label: string } {
  const candidates =
    side === "origin"
      ? [
          fl.originIata,
          fl.origin_iata,
          fl.origin_code,
          fl.departure_airport,
          fl.departureAirport,
          fl.origin,
          fl.from,
          fl.origin_city,
          fl.originCity,
        ]
      : [
          fl.destinationIata,
          fl.destination_iata,
          fl.destination_code,
          fl.arrival_airport,
          fl.arrivalAirport,
          fl.destination,
          fl.to,
          fl.destination_city,
          fl.destinationCity,
        ];

  const firstValid = candidates
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .find((v) => v.length > 0 && v.toLowerCase() !== "origem" && v.toLowerCase() !== "destino");

  if (!firstValid) {
    return {
      code: side === "origin" ? "ORG" : "DST",
      label: side === "origin" ? "Origem a confirmar" : "Destino a confirmar",
    };
  }

  const iataMatch = /\b([A-Z]{3})\b/.exec(firstValid.toUpperCase());
  const code = iataMatch ? iataMatch[1] : firstValid.slice(0, 3).toUpperCase();
  return { code, label: firstValid };
}

function formatFlightBaggageSummary(fl: Record<string, any>): {
  summary: string;
  handKg: number | null;
  checkedCount: number | null;
} {
  const rawBaggageStr =
    typeof fl.baggage === "string" && fl.baggage.trim().length > 0
      ? fl.baggage.trim()
      : typeof fl.baggage_allowance === "string" && fl.baggage_allowance.trim().length > 0
        ? fl.baggage_allowance.trim()
        : null;

  const handKgRaw = fl.handBaggageKg ?? fl.hand_baggage_kg ?? fl.carry_on_kg ?? null;
  const handKg =
    handKgRaw !== null && handKgRaw !== undefined && Number.isFinite(Number(handKgRaw)) && Number(handKgRaw) > 0
      ? Number(handKgRaw)
      : null;

  const checkedCountRaw =
    fl.checkedBaggageCount ?? fl.checked_baggage_count ?? fl.checked_bags ?? null;
  const checkedCount =
    checkedCountRaw !== null &&
    checkedCountRaw !== undefined &&
    Number.isFinite(Number(checkedCountRaw)) &&
    Number(checkedCountRaw) >= 0
      ? Number(checkedCountRaw)
      : null;

  const checkedKgRaw = fl.checkedBaggageKg ?? fl.checked_baggage_kg ?? 23;
  const checkedKg =
    Number.isFinite(Number(checkedKgRaw)) && Number(checkedKgRaw) > 0 ? Number(checkedKgRaw) : 23;

  if (rawBaggageStr) {
    return { summary: rawBaggageStr, handKg, checkedCount };
  }

  const parts: string[] = [];
  if (handKg !== null) {
    parts.push(`Mão (${handKg}kg)`);
  }
  if (checkedCount !== null && checkedCount > 0) {
    parts.push(`${checkedCount}x despachada (${checkedKg}kg)`);
  } else if (checkedCount === 0) {
    parts.push("Sem bagagem despachada");
  }

  return {
    summary: parts.length > 0 ? parts.join(" + ") : "Franquia conforme bilhete aéreo",
    handKg,
    checkedCount,
  };
}

export function normalizePortalFlights(
  rawFlights: any[] | null | undefined,
  confirmationItems: any[] | null | undefined = [],
): {
  items: NormalizedPortalFlight[];
  outbound: NormalizedPortalFlight[];
  inbound: NormalizedPortalFlight[];
  other: NormalizedPortalFlight[];
  primaryPnr: string;
} {
  if (!Array.isArray(rawFlights) || rawFlights.length === 0) {
    return { items: [], outbound: [], inbound: [], other: [], primaryPnr: "" };
  }

  const fallbackPnr =
    (Array.isArray(confirmationItems)
      ? confirmationItems.find((c: any) => c?.item_type === "flight" && c?.locator_code)?.locator_code
      : "") || "";

  const preNormalized = rawFlights.map((fl: any) => {
    const o = extractAirportCodeAndLabel(fl || {}, "origin");
    const d = extractAirportCodeAndLabel(fl || {}, "destination");
    return {
      ...fl,
      origin_iata: fl?.origin_iata || (o.code !== "ORG" ? o.code : undefined),
      destination_iata: fl?.destination_iata || (d.code !== "DST" ? d.code : undefined),
      origin: fl?.origin || (o.code !== "ORG" ? o.label : undefined),
      destination: fl?.destination || (d.code !== "DST" ? d.label : undefined),
    };
  });

  const classified = classifyVoucherFlights(preNormalized);

  const items: NormalizedPortalFlight[] = classified.items.map(({ flight: fl, index, direction, directionLabel }) => {
    const origin = extractAirportCodeAndLabel(fl, "origin");
    const dest = extractAirportCodeAndLabel(fl, "destination");
    const depDateRaw = fl.departureDate || fl.departure_date || fl.date || null;
    const depDateBr = depDateRaw ? formatPortalDateBr(depDateRaw, "") || null : null;
    const pnr = String(
      fl.pnr || fl.locator_code || fl.locator || fl.airline_locator || fl.gds_locator || fallbackPnr || "",
    ).trim();
    const baggage = formatFlightBaggageSummary(fl);

    return {
      id: String(fl.id || `flight-${index}`),
      index,
      direction,
      directionLabel,
      airline: String(fl.airline || fl.airline_name || "Companhia Aérea").trim(),
      flightNumber: String(fl.flightNumber || fl.flight_number || "").trim(),
      originCode: origin.code,
      originLabel: origin.label,
      destinationCode: dest.code,
      destinationLabel: dest.label,
      departureDate: depDateRaw ? String(depDateRaw) : null,
      departureDateBr: depDateBr,
      departureTime: String(fl.departureTime || fl.departure_time || "").trim(),
      arrivalTime: String(fl.arrivalTime || fl.arrival_time || "").trim(),
      duration: fl.duration || fl.duration_text || fl.durationText || null,
      pnr,
      baggageSummary: baggage.summary,
      handBaggageKg: baggage.handKg,
      checkedBaggageCount: baggage.checkedCount,
      cabinClass: fl.cabinClass || fl.cabin_class || fl.class || null,
      seat: fl.seat || fl.seat_number || null,
      terminal: fl.terminal || fl.departure_terminal || null,
      gate: fl.gate || null,
      raw: fl,
    };
  });

  const primaryPnr = items.find((i) => i.pnr)?.pnr || String(fallbackPnr || "").trim();

  return {
    items,
    outbound: items.filter((i) => i.direction === "ida"),
    inbound: items.filter((i) => i.direction === "volta"),
    other: items.filter((i) => i.direction === "trecho"),
    primaryPnr,
  };
}

export function normalizePortalHotels(
  rawHotels: any[] | null | undefined,
  tripStartDate: string | null | undefined,
  tripEndDate: string | null | undefined,
  confirmationItems: any[] | null | undefined = [],
): NormalizedPortalHotel[] {
  if (!Array.isArray(rawHotels) || rawHotels.length === 0) return [];
  const fallbackConf =
    (Array.isArray(confirmationItems)
      ? confirmationItems.find((c: any) => c?.item_type === "hotel" && c?.locator_code)?.locator_code
      : "") || "";

  return rawHotels
    .filter((h: any) => h && (h.hotel_name || h.name || h.hotelName))
    .map((h: any, idx: number) => {
      const checkInRaw = h.checkin_date || h.check_in || h.checkin || h.checkInDate || tripStartDate || null;
      const checkOutRaw = h.checkout_date || h.check_out || h.checkout || h.checkOutDate || tripEndDate || null;
      const images = [
        ...(Array.isArray(h.images) ? h.images : []),
        ...(Array.isArray(h.gallery_urls) ? h.gallery_urls : []),
        h.featured_image_url,
        h.photo_url,
        h.image_url,
        h.cover_image_url,
        h.room_snapshot?.cover_photo_url,
      ]
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0);
      const uniqueImages = Array.from(new Set(images));

      return {
        id: String(h.id || `hotel-${idx}`),
        name: String(h.hotel_name || h.name || h.hotelName || "Hospedagem").trim(),
        city: String(h.city || h.destination || "").trim(),
        address: String(h.address || "").trim(),
        confirmationId: String(
          h.confirmation_id || h.confirmation || h.confirmationCode || fallbackConf || "",
        ).trim(),
        checkInRaw: checkInRaw ? String(checkInRaw) : null,
        checkOutRaw: checkOutRaw ? String(checkOutRaw) : null,
        checkInBr: formatPortalDateBr(checkInRaw),
        checkOutBr: formatPortalDateBr(checkOutRaw),
        nights: calculateNightsCount(checkInRaw, checkOutRaw),
        roomType: h.room_type || h.roomType || null,
        mealPlan: h.meal_plan || h.board_basis || h.boardBasis || null,
        checkInTime: h.checkin_time || h.checkInTime || null,
        checkOutTime: h.checkout_time || h.checkOutTime || null,
        phone: h.phone || null,
        images: uniqueImages,
        media: Array.isArray(h.media) ? h.media : [],
        objectPosition: h.object_position || undefined,
        imageScale: typeof h.image_scale === "number" ? h.image_scale : undefined,
        raw: h,
      };
    });
}

export function normalizePortalTips(rawTips: any): NormalizedPortalTip[] {
  if (!Array.isArray(rawTips)) return [];
  const result: NormalizedPortalTip[] = [];
  rawTips.forEach((item: any, idx: number) => {
    if (typeof item === "string" && item.trim().length > 0) {
      result.push({
        id: `tip-${idx}`,
        title: `Dica ${idx + 1}`,
        description: item.trim(),
        category: null,
      });
    } else if (item && typeof item === "object") {
      const title = String(item.title || item.name || "").trim();
      const description = String(item.description || item.content || item.text || "").trim();
      if (!title && !description) return;
      result.push({
        id: String(item.id || `tip-${idx}`),
        title: title || `Recomendação ${idx + 1}`,
        description,
        category: item.category ? String(item.category).trim() : null,
      });
    }
  });
  return result;
}

/**
 * Resolve a melhor imagem de capa REAL da viagem (zero stock fotos sintéticas - B.33).
 * Ordem: trip.cover_image_url -> voucher.cover_image_url -> hotel.images[0] -> portal_media imagem.
 */
export function resolveRealTripHeroCover(
  trip: any,
  hotels: NormalizedPortalHotel[],
  vouchers: any[] | null | undefined,
): string | null {
  const candidates: Array<string | null | undefined> = [
    trip?.cover_image_url,
    ...(Array.isArray(vouchers) ? vouchers.map((v: any) => v?.cover_image_url) : []),
    ...hotels.flatMap((h) => h.images),
    ...(Array.isArray(trip?.portal_content?.portal_media)
      ? trip.portal_content.portal_media
          .filter((m: any) => m && m.type !== "video" && m.url)
          .map((m: any) => m.url)
      : []),
  ];
  for (const c of candidates) {
    const safe = toSafePortalHref(c);
    if (safe) return safe;
  }
  return null;
}

export type TripTravelScope = "national" | "international";

const BRAZIL_IATA_CODES = new Set([
  "GRU", "CGH", "VCP", "GIG", "SDU", "BSB", "CNF", "PLU", "SSA", "REC",
  "FOR", "POA", "CWB", "FLN", "BEL", "MAO", "MCZ", "NAT", "BPS", "IOS",
  "IGU", "GYN", "CGB", "CGR", "SLZ", "THE", "AJU", "JPA", "VIX", "NVT",
  "JOI", "LDB", "MGF", "RAO", "SJP", "UDI", "PMW", "PVH", "RBR", "BVB",
  "MCP", "STM", "FEN", "PNZ", "JDO", "IMP", "CXJ", "XAP", "PFB", "URG",
]);

const BRAZIL_DESTINATIONS_REGEX =
  /\b(brasil|brazil|salvador|rio de janeiro|s[aã]o paulo|gramado|canela|florian[oó]polis|macei[oó]|fortaleza|recife|porto de galinhas|natal|jo[aã]o pessoa|aracaju|porto seguro|trancoso|arraial d[' ]?ajuda|ilhéus|ilheus|foz do igua[cç]u|curitiba|porto alegre|belo horizonte|ouro preto|bras[ií]lia|manaus|bel[eé]m|fernando de noronha|jericoacoara|maragogi|b[uú]zios|arraial do cabo|paraty|campos do jord[aã]o|caldas novas|bonito|balne[aá]rio cambori[uú]|beto carrero|chapada|bahia|cear[aá]|pernambuco|alagoas|santa catarina|rio grande do sul|minas gerais|paraná|parana|esp[ií]rito santo|goi[aá]s|amazonas|maranh[aã]o)\b/i;

const INTERNATIONAL_DESTINATIONS_REGEX =
  /\b(eua|usa|estados unidos|orlando|miami|nova york|new york|las vegas|los angeles|europa|portugal|lisboa|porto|espanha|madrid|barcelona|fran[cç]a|paris|it[aá]lia|roma|mil[aã]o|veneza|londres|reino unido|su[ií][cç]a|alemanha|holanda|amsterd[aã]|gr[eé]cia|argentina|buenos aires|bariloche|mendoza|ushuaia|chile|santiago|atacama|uruguai|montevid[eé]u|punta del este|peru|lima|cusco|machu picchu|col[oô]mbia|cartagena|bogot[aá]|san andr[eé]s|m[eé]xico|canc[uú]n|riviera maya|punta cana|rep[uú]blica dominicana|caribe|aruba|cura[cç]ao|dubai|emirados|jap[aã]o|t[oó]quio|tail[aâ]ndia|egito|marrocos|[aá]frica do sul|canad[aá]|toronto|vancouver|disney|universal)\b/i;

/**
 * Classifica automaticamente se a viagem é Nacional (Brasil) ou Internacional
 * com base em país, destino, aeroportos IATA e vistos vinculados.
 */
export function resolveTripTravelScope(params: {
  destinationCity?: string | null;
  destinationCountry?: string | null;
  title?: string | null;
  flights?: NormalizedPortalFlight[];
  visas?: any[];
}): TripTravelScope {
  const country = String(params.destinationCountry || "").trim().toLowerCase();
  if (country) {
    if (country === "brasil" || country === "brazil" || country === "br") {
      return "national";
    }
    return "international";
  }

  if (Array.isArray(params.visas) && params.visas.length > 0) {
    return "international";
  }

  const text = `${params.destinationCity || ""} ${params.title || ""}`.trim();
  if (INTERNATIONAL_DESTINATIONS_REGEX.test(text)) {
    return "international";
  }

  if (Array.isArray(params.flights) && params.flights.length > 0) {
    const validCodes = params.flights
      .flatMap((f) => [f.originCode, f.destinationCode])
      .filter((c) => /^[A-Z]{3}$/.test(c) && c !== "ORG" && c !== "DST");
    if (validCodes.length > 0 && validCodes.some((code) => !BRAZIL_IATA_CODES.has(code))) {
      return "international";
    }
  }

  if (BRAZIL_DESTINATIONS_REGEX.test(text)) {
    return "national";
  }

  return "national";
}

export function resolveTripStatusBadge(status: string | null | undefined): {
  label: string;
  tone: "success" | "info" | "warning" | "neutral";
} {
  const norm = String(status || "").toLowerCase();
  if (norm === "confirmed" || norm === "issued" || norm === "emitted") {
    return { label: "Confirmada & Emitida", tone: "success" };
  }
  if (norm === "in_progress" || norm === "traveling") {
    return { label: "Em Viagem", tone: "info" };
  }
  if (norm === "completed" || norm === "finished") {
    return { label: "Viagem Concluída", tone: "neutral" };
  }
  if (norm === "cancelled" || norm === "canceled") {
    return { label: "Cancelada", tone: "warning" };
  }
  return { label: "Em Andamento", tone: "info" };
}
