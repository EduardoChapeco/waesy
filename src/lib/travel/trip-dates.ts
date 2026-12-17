/**
 * Datas de viagem e de voos: validacao canonica unica.
 * Todo ponto que grava/mostra ida, volta, check-in/out ou datas de voo deve passar por aqui.
 */

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !ISO.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Formata datas ISO (YYYY-MM-DD ou ISO timestamp) para DD/MM/YYYY sem deslocamento de timezone UTC->local.
 */
export function formatIsoDatePtBr(raw?: string | null, fallback = "—"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const isoPrefix = trimmed.slice(0, 10);
  if (isIsoDate(isoPrefix)) {
    const [y, m, d] = isoPrefix.split("-");
    return `${d}/${m}/${y}`;
  }
  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) return `${brMatch[1]}/${brMatch[2]}/${brMatch[3]}`;
  return trimmed;
}

function withYear(iso: string, year: number): string | null {
  const [, m, d] = iso.split("-");
  const candidate = `${year}-${m}-${d}`;
  return isIsoDate(candidate) ? candidate : null;
}

export interface SanitizedRange {
  start: string | null;
  end: string | null;
  /** true quando a volta foi corrigida (ano) ou descartada. */
  adjusted: boolean;
  warning: string | null;
}

/** Garante volta >= ida. Corrige ano da volta quando so o ano esta errado; senao descarta a volta. */
export function sanitizeTripRange(start?: string | null, end?: string | null): SanitizedRange {
  const s = isIsoDate(start) ? start : null;
  const e = isIsoDate(end) ? end : null;
  if (!s || !e || e >= s) return { start: s, end: e, adjusted: false, warning: null };

  const sYear = Number(s.slice(0, 4));
  for (const year of [sYear, sYear + 1]) {
    const fixed = withYear(e, year);
    if (fixed && fixed >= s && daysBetween(s, fixed) <= 120) {
      return { start: s, end: fixed, adjusted: true, warning: "Ano da volta corrigido para manter volta depois da ida." };
    }
  }
  return { start: s, end: null, adjusted: true, warning: "Volta anterior à ida descartada; revise o período." };
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export interface FlightDateLeg {
  leg?: string;
  departure_date?: string | null;
  arrival_date?: string | null;
  departure_time?: string | null;
  arrival_time?: string | null;
}

/**
 * Completa datas ausentes dos voos a partir do periodo da viagem (ida -> primeiro trecho, volta -> ultimo)
 * e corrige chegada anterior a saida (voo noturno chega no dia seguinte). Nunca inventa horarios.
 */
export function reconcileFlightDates<T extends FlightDateLeg>(
  flights: T[],
  range: { start?: string | null; end?: string | null },
): { flights: T[]; warnings: string[] } {
  const warnings: string[] = [];
  const total = flights.length;
  const out = flights.map((f, i) => {
    const next: T = { ...f };
    const legs = Array.isArray((f as any).legs) ? ((f as any).legs as Array<Record<string, any>>) : [];
    const firstLegDep = legs[0]?.departure_date;
    const lastLegArr = legs[legs.length - 1]?.arrival_date;
    if (!isIsoDate(next.departure_date) && isIsoDate(firstLegDep)) {
      next.departure_date = firstLegDep;
    }
    if (!isIsoDate(next.arrival_date) && isIsoDate(lastLegArr)) {
      next.arrival_date = lastLegArr;
    }
    const isReturn = f.leg === "volta" || (f as any).type === "return" || (total === 2 && i === 1);
    if (!isIsoDate(next.departure_date)) {
      const fallback = isReturn ? range.end : range.start;
      next.departure_date = isIsoDate(fallback) ? fallback : null;
    }
    if (isIsoDate(next.arrival_date) && isIsoDate(next.departure_date) && next.arrival_date < next.departure_date) {
      warnings.push(`Voo ${i + 1}: chegada antes da saída.`);
      next.arrival_date = next.departure_date;
    }
    if (!isIsoDate(next.arrival_date) && isIsoDate(next.departure_date)) {
      const dep = next.departure_time;
      const arr = next.arrival_time;
      // Chegada "antes" da saida no relogio = voo que cruza a meia-noite.
      next.arrival_date =
        dep && arr && arr < dep
          ? new Date(Date.parse(`${next.departure_date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
          : next.departure_date;
    }
    return next;
  });

  const first = out[0]?.departure_date;
  const last = out[out.length - 1]?.departure_date;
  if (out.length > 1 && isIsoDate(first) && isIsoDate(last) && last < first) {
    warnings.push("Voo de volta anterior ao voo de ida.");
  }
  return { flights: out, warnings };
}

const IATA = /^[A-Z]{3}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function str(v: unknown, max = 40): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

/** Valida saida do LLM: so aceita datas ISO reais, IATA de 3 letras e HH:MM. Descarta trechos vazios. */
export function normalizeExtractedFlights(raw: unknown): Array<{
  leg: string;
  airline: string | null;
  flight_number: string | null;
  origin_iata: string | null;
  destination_iata: string | null;
  departure_date: string | null;
  arrival_date: string | null;
  departure_time: string | null;
  arrival_time: string | null;
}> {
  if (!Array.isArray(raw)) return [];
  const legs = raw.slice(0, 8).map((f: any, i: number) => {
    const o = String(f?.origin_iata || "").trim().toUpperCase();
    const d = String(f?.destination_iata || "").trim().toUpperCase();
    const dt = str(f?.departure_time, 5);
    const at = str(f?.arrival_time, 5);
    return {
      leg: f?.leg === "volta" ? "volta" : i === 0 ? "ida" : "volta",
      airline: str(f?.airline),
      flight_number: str(f?.flight_number, 12),
      origin_iata: IATA.test(o) ? o : null,
      destination_iata: IATA.test(d) ? d : null,
      departure_date: isIsoDate(f?.departure_date) ? f.departure_date : null,
      arrival_date: isIsoDate(f?.arrival_date) ? f.arrival_date : null,
      departure_time: dt && HHMM.test(dt) ? dt : null,
      arrival_time: at && HHMM.test(at) ? at : null,
    };
  });
  return legs.filter((l) => l.origin_iata || l.destination_iata || l.departure_date || l.flight_number || l.airline);
}

const PT_MONTH_MAP: Record<string, string> = {
  jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06",
  jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
  janeiro: "01", fevereiro: "02", marco: "03", "março": "03", abril: "04",
  maio: "05", junho: "06", julho: "07", agosto: "08", setembro: "09",
  outubro: "10", novembro: "11", dezembro: "12",
};

const QUICK_IATA_CITY_MAP: Record<string, string> = {
  XAP: "Chapecó", GRU: "São Paulo", CGH: "São Paulo", VCP: "Campinas",
  GIG: "Rio de Janeiro", SDU: "Rio de Janeiro", CWB: "Curitiba", FLN: "Florianópolis",
  POA: "Porto Alegre", NVT: "Navegantes", JOI: "Joinville", BSB: "Brasília",
  CNF: "Belo Horizonte", SSA: "Salvador", REC: "Recife", MCZ: "Maceió",
  FOR: "Fortaleza", NAT: "Natal", JPA: "João Pessoa", BPS: "Porto Seguro",
  IGU: "Foz do Iguaçu", MAO: "Manaus", BEL: "Belém", GYN: "Goiânia",
  VIX: "Vitória", SLZ: "São Luís", AJU: "Aracaju", THE: "Teresina",
  CGB: "Cuiabá", CGR: "Campo Grande", CUN: "Cancún", PUJ: "Punta Cana",
  MIA: "Miami", MCO: "Orlando", JFK: "Nova York", LIS: "Lisboa",
  MAD: "Madri", CDG: "Paris", FCO: "Roma", EZE: "Buenos Aires",
  AEP: "Buenos Aires", SCL: "Santiago", MVD: "Montevidéu", LIM: "Lima",
  BOG: "Bogotá", PTY: "Cidade do Panamá", BRC: "Bariloche",
};

/**
 * Converte qualquer representação textual de data completa (ISO, ISO com hora, DD/MM/YYYY,
 * DD-MM-YYYY, DD/MM/YY, "02 de junho de 2027") em `YYYY-MM-DD`.
 * Rejeita strings parciais como `"2027-06"` para não gerar falsas datas no dia 01.
 */
export function normalizeFlexibleDateToIso(raw?: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim();
  if (!clean || /^\d{4}-\d{2}$/.test(clean)) return null;

  const isoCandidate: unknown = clean;
  if (isIsoDate(isoCandidate)) return isoCandidate;

  const isoPrefix = clean.match(/^(\d{4}-\d{2}-\d{2})[T\s]/);
  if (isoPrefix && isIsoDate(isoPrefix[1])) return isoPrefix[1];

  const brFull = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\b|$)/);
  if (brFull) {
    const candidate = `${brFull[3]}-${brFull[2].padStart(2, "0")}-${brFull[1].padStart(2, "0")}`;
    return isIsoDate(candidate) ? candidate : null;
  }

  const brShort = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})(?:\b|$)/);
  if (brShort) {
    const yy = Number(brShort[3]);
    const year = yy < 50 ? `20${brShort[3]}` : `19${brShort[3]}`;
    const candidate = `${year}-${brShort[2].padStart(2, "0")}-${brShort[1].padStart(2, "0")}`;
    return isIsoDate(candidate) ? candidate : null;
  }

  const ptMatch = clean
    .toLowerCase()
    .match(/(\d{1,2})\s*(?:de|\/|-|\s)\s*([a-zç]+)\s*(?:de|\/|-|\s)\s*(\d{2,4})/);
  if (ptMatch) {
    const day = ptMatch[1].padStart(2, "0");
    const monthStr = ptMatch[2];
    const yy = ptMatch[3];
    const year = yy.length === 2 ? (Number(yy) < 50 ? `20${yy}` : `19${yy}`) : yy;
    const month = PT_MONTH_MAP[monthStr] || PT_MONTH_MAP[monthStr.slice(0, 3)];
    if (month) {
      const candidate = `${year}-${month}-${day}`;
      return isIsoDate(candidate) ? candidate : null;
    }
  }

  return null;
}

function isPlaceholderTripText(val?: unknown): boolean {
  if (typeof val !== "string") return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return /^(?:destino\s+a\s+definir|a\s+definir|n[ãa]o\s+informad[oa]|n[ãa]o\s+especificad[oa]|origem\s+a\s+definir)$/i.test(
    trimmed,
  );
}

function resolveCityFromCodeOrText(city?: unknown, iata?: unknown): string | null {
  if (typeof city === "string" && !isPlaceholderTripText(city)) {
    return city.trim();
  }
  if (typeof iata === "string") {
    const code = iata.trim().toUpperCase().replace(/[^A-Z]/g, "");
    if (code.length === 3) {
      return QUICK_IATA_CITY_MAP[code] || code;
    }
  }
  return null;
}

export interface DerivedTripSummary {
  departureDate: string | null;
  returnDate: string | null;
  origin: string | null;
  destination: string | null;
}

/**
 * SSOT de derivação de datas (ida/volta) e cidades (origem/destino) a partir de
 * campos explícitos + malha aérea (incluindo legs[]) + hospedagens.
 * Garante que a UI de Proposta e CRM nunca exiba datas vazias quando os voos ou hotéis já possuem datas.
 */
export function deriveTripDatesAndCities(input: {
  travelStart?: unknown;
  travelEnd?: unknown;
  origin?: unknown;
  destination?: unknown;
  flights?: Array<Record<string, any>> | null;
  hotels?: Array<Record<string, any>> | null;
}): DerivedTripSummary {
  const flights = Array.isArray(input.flights) ? input.flights.filter((f) => f && typeof f === "object") : [];
  const hotels = Array.isArray(input.hotels) ? input.hotels.filter((h) => h && typeof h === "object") : [];

  const outboundFlight =
    flights.find((f) => f.type === "outbound" || f.leg === "ida") || flights[0] || null;
  const returnFlight =
    flights.find((f) => f.type === "return" || f.leg === "volta") ||
    (flights.length > 1 ? flights[flights.length - 1] : null);

  const outboundLegs = Array.isArray(outboundFlight?.legs) ? outboundFlight.legs : [];
  const returnLegs = Array.isArray(returnFlight?.legs) ? returnFlight.legs : [];

  const hotelCheckins = hotels
    .map((h) => normalizeFlexibleDateToIso(h.checkin_date || h.check_in || h.checkIn))
    .filter((d): d is string => Boolean(d))
    .sort();
  const hotelCheckouts = hotels
    .map((h) => normalizeFlexibleDateToIso(h.checkout_date || h.check_out || h.checkOut))
    .filter((d): d is string => Boolean(d))
    .sort();

  const rawStart =
    normalizeFlexibleDateToIso(input.travelStart) ||
    normalizeFlexibleDateToIso(outboundFlight?.departure_date || outboundFlight?.date) ||
    normalizeFlexibleDateToIso(outboundLegs[0]?.departure_date) ||
    hotelCheckins[0] ||
    null;

  const rawEnd =
    normalizeFlexibleDateToIso(input.travelEnd) ||
    normalizeFlexibleDateToIso(returnFlight?.departure_date || returnFlight?.date || returnFlight?.arrival_date) ||
    normalizeFlexibleDateToIso(returnLegs[returnLegs.length - 1]?.arrival_date || returnLegs[0]?.departure_date) ||
    hotelCheckouts[hotelCheckouts.length - 1] ||
    null;

  const sanitized = sanitizeTripRange(rawStart, rawEnd);

  const explicitOrigin = !isPlaceholderTripText(input.origin) ? String(input.origin).trim() : null;
  const derivedOrigin =
    explicitOrigin ||
    resolveCityFromCodeOrText(outboundFlight?.origin_city, outboundFlight?.origin_iata) ||
    resolveCityFromCodeOrText(outboundLegs[0]?.from_city, outboundLegs[0]?.from_iata) ||
    resolveCityFromCodeOrText(outboundFlight?.origin, undefined) ||
    null;

  const explicitDestination = !isPlaceholderTripText(input.destination)
    ? String(input.destination).trim()
    : null;
  const hotelCity =
    hotels
      .map((h) => resolveCityFromCodeOrText(h?.city, undefined))
      .find((c): c is string => Boolean(c)) || null;
  const derivedDestination =
    explicitDestination ||
    hotelCity ||
    resolveCityFromCodeOrText(outboundFlight?.destination_city, outboundFlight?.destination_iata) ||
    resolveCityFromCodeOrText(
      outboundLegs[outboundLegs.length - 1]?.to_city,
      outboundLegs[outboundLegs.length - 1]?.to_iata,
    ) ||
    null;

  return {
    departureDate: sanitized.start,
    returnDate: sanitized.end,
    origin: derivedOrigin,
    destination: derivedDestination,
  };
}

export interface DoorToDoorTimelineEvent {
  id: string;
  kind: "flight_out" | "transfer_in" | "hotel_checkin" | "activity" | "hotel_checkout" | "transfer_out" | "flight_return";
  dateIso: string | null;
  dateLabel: string;
  title: string;
  detail: string;
  sortDate: string;
  phaseOrder: number;
  timeMinutes: number;
}

function formatIsoToBrShort(iso?: string | null): string {
  if (!iso || !isIsoDate(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function parseTimeToMinutes(time?: string | null): number {
  if (!time) return 720;
  const m = String(time).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 720;
  return Number(m[1]) * 60 + Number(m[2]);
}

function cleanTransferLabel(rawTitle: string): string {
  return rawTitle
    .replace(/\s*[-–—·|]\s*(?:regular|privativo|compartilhado)\s*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Constrói a Linha do Tempo da Viagem (Porta a Porta) em ordem cronológica real:
 * Voo de Ida → Traslado de Chegada (IN) → Check-in Hospedagem → Passeios/Atividades →
 * Check-out Hospedagem → Traslado de Retorno (OUT) → Voo de Volta.
 */
export function buildDoorToDoorTimelineEvents(input: {
  travelStart?: string | null;
  travelEnd?: string | null;
  flights?: Array<Record<string, any>> | null;
  hotels?: Array<Record<string, any>> | null;
  transfers?: Array<Record<string, any>> | null;
  tours?: Array<Record<string, any>> | null;
  resolveTransferTitle?: (tr: any, idx: number) => string;
}): DoorToDoorTimelineEvent[] {
  const flights = Array.isArray(input.flights) ? input.flights.filter((f) => f && typeof f === "object") : [];
  const hotels = Array.isArray(input.hotels) ? input.hotels.filter((h) => h && typeof h === "object") : [];
  const transfers = Array.isArray(input.transfers) ? input.transfers.filter((t) => t && typeof t === "object") : [];
  const tours = Array.isArray(input.tours) ? input.tours.filter((t) => t && typeof t === "object") : [];

  const derived = deriveTripDatesAndCities({
    travelStart: input.travelStart,
    travelEnd: input.travelEnd,
    flights,
    hotels,
  });
  const tripStartIso = derived.departureDate;
  const tripEndIso = derived.returnDate || tripStartIso;

  const events: DoorToDoorTimelineEvent[] = [];

  // 1. Voos (separa explicitamente Ida vs Volta pela fase da viagem)
  flights.forEach((fl, idx) => {
    const isReturn =
      fl.type === "return" ||
      fl.leg === "volta" ||
      (flights.length >= 2 && idx === flights.length - 1 && fl.type !== "outbound" && fl.leg !== "ida");
    const depIso =
      normalizeFlexibleDateToIso(fl.departure_date || fl.date) ||
      (isReturn ? tripEndIso : tripStartIso);
    const fromLabel = fl.origin_iata || fl.origin || fl.origin_city || "";
    const toLabel = fl.destination_iata || fl.destination || fl.destination_city || "";
    const route = fromLabel && toLabel ? `${fromLabel} → ${toLabel}` : fromLabel || toLabel;
    const conns =
      Array.isArray(fl.connection_airports) && fl.connection_airports.length > 0
        ? ` (via ${fl.connection_airports.join(", ")})`
        : "";
    const timeSuffix = fl.departure_time ? ` · ${fl.departure_time}` : "";
    const arrivalHint = fl.arrival_time ? `chegada ${fl.arrival_time}` : "";
    const detail = [fl.airline_name || fl.airline, fl.flight_number, arrivalHint]
      .filter(Boolean)
      .join(" · ");

    events.push({
      id: `flight-${idx}`,
      kind: isReturn ? "flight_return" : "flight_out",
      dateIso: depIso,
      dateLabel: `${formatIsoToBrShort(depIso)}${timeSuffix}`.trim() || (isReturn ? "Retorno" : "Embarque"),
      title: `${isReturn ? "Voo de Volta" : "Voo de Ida"}${route ? `: ${route}` : ""}${conns}`,
      detail,
      sortDate: depIso || (isReturn ? "9999-12-31" : "0000-01-01"),
      phaseOrder: isReturn ? 70 : 10,
      timeMinutes: parseTimeToMinutes(fl.departure_time),
    });
  });

  // 2. Hospedagens (desdobra Check-in no início e Check-out no encerramento)
  hotels.forEach((h, idx) => {
    const checkinIso = normalizeFlexibleDateToIso(h.checkin_date || h.check_in) || tripStartIso;
    const checkoutIso = normalizeFlexibleDateToIso(h.checkout_date || h.check_out) || tripEndIso;
    const hotelName = String(h.hotel_name || h.name || "Hospedagem").trim();
    const checkinDetail = [h.room_type || h.room_category, h.board_basis || h.meal_plan]
      .filter(Boolean)
      .join(" · ");

    events.push({
      id: `hotel-in-${idx}`,
      kind: "hotel_checkin",
      dateIso: checkinIso,
      dateLabel: formatIsoToBrShort(checkinIso) || "Check-in",
      title: `Check-in: ${hotelName}`,
      detail: checkinDetail,
      sortDate: checkinIso || "0000-01-02",
      phaseOrder: 30,
      timeMinutes: 14 * 60,
    });

    if (checkoutIso && checkoutIso !== checkinIso) {
      events.push({
        id: `hotel-out-${idx}`,
        kind: "hotel_checkout",
        dateIso: checkoutIso,
        dateLabel: formatIsoToBrShort(checkoutIso) || "Check-out",
        title: `Check-out: ${hotelName}`,
        detail: h.room_type || h.room_category || "",
        sortDate: checkoutIso,
        phaseOrder: 50,
        timeMinutes: 11 * 60,
      });
    }
  });

  // 3. Traslados (posiciona Chegada IN após voo de ida e Retorno OUT antes do voo de volta)
  transfers.forEach((tr, idx) => {
    const rawTitle = input.resolveTransferTitle
      ? input.resolveTransferTitle(tr, idx)
      : String(tr.name || tr.title || tr.route_name || tr.route || "Traslado Aeroporto ↔ Hotel").trim();
    const cleanedTitle = cleanTransferLabel(rawTitle);
    const modeTag = tr.is_private ? "Privativo" : "Regular";
    const supplier = typeof tr.supplier === "string" ? tr.supplier.trim() : "";
    const baseDetail = [cleanedTitle, supplier, modeTag]
      .filter((part, i, arr) => Boolean(part) && arr.findIndex((x) => x.toLowerCase() === part.toLowerCase()) === i)
      .join(" · ");

    const kindStr = String(tr.kind || tr.type || "").toLowerCase();
    const isPointToPointNonAirport = /intercity|service|bus|rodovi[aá]rio/.test(kindStr);
    const explicitDateIso = normalizeFlexibleDateToIso(tr.date);
    const isDepartureOnly = /departure|out\b|saida|sa[íi]da|retorno|volta/.test(kindStr) && !/round|in.*out|ida.*volta/.test(kindStr);
    const isArrivalOnly = /arrival|in\b|chegada|ida/.test(kindStr) && !/round|in.*out|ida.*volta/.test(kindStr);
    const isRoundTrip =
      !isPointToPointNonAirport &&
      !isDepartureOnly &&
      !isArrivalOnly &&
      (kindStr === "round_trip" ||
        /in\s*\/?\s*out|ida\s+e\s+volta|aeroporto.*hotel.*aeroporto|traslados?/i.test(`${kindStr} ${rawTitle}`) ||
        (Boolean(tripStartIso) && Boolean(tripEndIso) && tripEndIso !== tripStartIso));

    if (isRoundTrip && tripStartIso && tripEndIso && tripEndIso !== tripStartIso) {
      events.push({
        id: `transfer-in-${idx}`,
        kind: "transfer_in",
        dateIso: explicitDateIso || tripStartIso,
        dateLabel: formatIsoToBrShort(explicitDateIso || tripStartIso) || "Chegada",
        title: "Traslado de Chegada (Aeroporto → Hotel)",
        detail: baseDetail,
        sortDate: explicitDateIso || tripStartIso,
        phaseOrder: 20,
        timeMinutes: 13 * 60,
      });
      events.push({
        id: `transfer-out-${idx}`,
        kind: "transfer_out",
        dateIso: tripEndIso,
        dateLabel: formatIsoToBrShort(tripEndIso) || "Retorno",
        title: "Traslado de Retorno (Hotel → Aeroporto)",
        detail: baseDetail,
        sortDate: tripEndIso,
        phaseOrder: 60,
        timeMinutes: 12 * 60,
      });
    } else if (isDepartureOnly) {
      const outIso = explicitDateIso || tripEndIso;
      events.push({
        id: `transfer-out-${idx}`,
        kind: "transfer_out",
        dateIso: outIso,
        dateLabel: formatIsoToBrShort(outIso) || "Retorno",
        title: "Traslado de Retorno (Hotel → Aeroporto)",
        detail: baseDetail,
        sortDate: outIso || "9999-12-30",
        phaseOrder: 60,
        timeMinutes: 12 * 60,
      });
    } else {
      const inIso = explicitDateIso || tripStartIso;
      events.push({
        id: `transfer-in-${idx}`,
        kind: "transfer_in",
        dateIso: inIso,
        dateLabel: formatIsoToBrShort(inIso) || "Chegada",
        title: "Traslado de Chegada (Aeroporto → Hotel)",
        detail: baseDetail,
        sortDate: inIso || "0000-01-01",
        phaseOrder: 20,
        timeMinutes: 13 * 60,
      });
    }
  });

  // 4. Passeios e experiências intermediárias
  tours.forEach((tour, idx) => {
    const tourDateIso = normalizeFlexibleDateToIso(tour.date) || tripStartIso;
    const title = String(tour.title || tour.name || "Passeio").trim();
    events.push({
      id: `tour-${idx}`,
      kind: "activity",
      dateIso: tourDateIso,
      dateLabel: formatIsoToBrShort(tourDateIso) || "Durante a viagem",
      title: `Experiência: ${title}`,
      detail: [tour.duration, tour.included === false ? "Opcional" : "Incluso"].filter(Boolean).join(" · "),
      sortDate: tourDateIso || "5000-01-01",
      phaseOrder: 40,
      timeMinutes: 9 * 60,
    });
  });

  events.sort((a, b) => {
    if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
    if (a.phaseOrder !== b.phaseOrder) return a.phaseOrder - b.phaseOrder;
    return a.timeMinutes - b.timeMinutes;
  });

  return events;
}
