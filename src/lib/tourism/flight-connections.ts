import { resolveFlightSegmentDirection } from "@/lib/tourism/proposal-normalization";

export interface FlightConnectionSegmentLike {
  origin?: string;
  destination?: string;
  date?: string;
  departure_time?: string;
  arrival_time?: string;
  flight_number?: string;
}

/**
 * Resolve direção canônica de um trecho aéreo (`ida` | `volta` | `trecho`).
 */
export function resolveFlightDirection(
  seg: Record<string, any> | null | undefined,
  idx: number,
  totalOrList: number | Array<Record<string, any>> = [],
): "ida" | "volta" | "trecho" {
  const list = Array.isArray(totalOrList) ? totalOrList : [];
  const dir = resolveFlightSegmentDirection(seg, idx, list);
  if (!Array.isArray(totalOrList) && totalOrList > 2 && idx > 0 && idx < totalOrList - 1) {
    const rawType = String(seg?.type || "").trim().toLowerCase();
    const legLower = String(seg?.leg || "").trim().toLowerCase();
    if (rawType !== "return" && rawType !== "outbound" && !/\b(?:ida|volta|retorno|outbound|return)\b/.test(legLower)) {
      return "trecho";
    }
  }
  return dir;
}

/**
 * Converte horário HH:MM em minutos desde 00:00.
 */
export function parseTimeToMinutes(t?: string): number | null {
  if (!t || !t.includes(":")) return null;
  const [h, m] = t.split(":").map((v) => parseInt(v, 10));
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Detecta conexões aéreas apertadas (< 45 min), inconsistentes (< 0) ou muito longas (>= 6h).
 */
export function getConnectionWarning(
  prev?: FlightConnectionSegmentLike,
  curr?: FlightConnectionSegmentLike,
): { type: "tight" | "negative" | "long"; message: string } | null {
  if (!prev || !curr) return null;
  if (!prev.destination || !curr.origin) return null;

  const destClean = prev.destination.trim().toUpperCase();
  const origClean = curr.origin.trim().toUpperCase();

  if (destClean !== origClean && prev.date !== curr.date) return null;

  const arrMin = parseTimeToMinutes(prev.arrival_time);
  const depMin = parseTimeToMinutes(curr.departure_time);

  if (arrMin === null || depMin === null) return null;

  const diff = depMin - arrMin;

  if (diff < 0) {
    return {
      type: "negative",
      message: `Inconsistência de horários: O voo ${curr.flight_number || "seguinte"} decola às ${curr.departure_time}, antes da chegada do voo anterior (${prev.arrival_time}) em ${prev.destination}.`,
    };
  }

  if (diff < 45) {
    return {
      type: "tight",
      message: `Conexão apertada em ${prev.destination}: apenas ${diff} min de solo. Risco elevado de perda de conexão ou extravio de bagagem despachada.`,
    };
  }

  if (diff >= 360) {
    const hours = Math.floor(diff / 60);
    const mins = diff % 60;
    return {
      type: "long",
      message: `Conexão longa em ${prev.destination}: ${hours}h${mins > 0 ? ` ${mins}min` : ""} de espera no aeroporto.`,
    };
  }

  return null;
}

// ─── Comparação Determinística & Análise de Risco de Reacomodação ────────────

export interface ComparableFlightSegment {
  segment_order?: number | null;
  airline_code?: string | null;
  flight_number?: string | null;
  origin_iata?: string | null;
  destination_iata?: string | null;
  departure_at: string;
  arrival_at: string;
  baggage?: string | null;
  cabin?: string | null;
  record_locator?: string | null;
}

export interface SegmentDiff {
  segment_order: number;
  airline_changed: boolean;
  flight_number_changed: boolean;
  origin_changed: boolean;
  destination_changed: boolean;
  departure_changed: boolean;
  arrival_changed: boolean;
  departure_delta_minutes: number;
  arrival_delta_minutes: number;
  baggage_changed: boolean;
  cabin_changed: boolean;
  record_locator_changed: boolean;
}

export interface ItineraryDiff {
  segmentsDiff: SegmentDiff[];
  segment_count_delta: number;
  has_changes: boolean;
}

export function compareItineraries(
  original: ComparableFlightSegment[],
  comparison: ComparableFlightSegment[],
): ItineraryDiff {
  const sortedOrig = [...original].sort((a, b) => (a.segment_order || 0) - (b.segment_order || 0));
  const sortedComp = [...comparison].sort((a, b) => (a.segment_order || 0) - (b.segment_order || 0));

  const segmentsDiff: SegmentDiff[] = [];
  const maxLen = Math.max(sortedOrig.length, sortedComp.length);
  let hasChanges = false;

  for (let i = 0; i < maxLen; i++) {
    const orig = sortedOrig[i];
    const comp = sortedComp[i];
    if (!orig || !comp) {
      hasChanges = true;
      continue;
    }

    const depOrig = new Date(orig.departure_at).getTime();
    const depComp = new Date(comp.departure_at).getTime();
    const arrOrig = new Date(orig.arrival_at).getTime();
    const arrComp = new Date(comp.arrival_at).getTime();

    const depDelta = Number.isFinite(depOrig) && Number.isFinite(depComp) ? Math.round((depComp - depOrig) / 60000) : 0;
    const arrDelta = Number.isFinite(arrOrig) && Number.isFinite(arrComp) ? Math.round((arrComp - arrOrig) / 60000) : 0;

    const airlineChanged = (orig.airline_code || "") !== (comp.airline_code || "");
    const flightNumChanged = (orig.flight_number || "") !== (comp.flight_number || "");
    const originChanged = (orig.origin_iata || "") !== (comp.origin_iata || "");
    const destChanged = (orig.destination_iata || "") !== (comp.destination_iata || "");
    const depChanged = depDelta !== 0;
    const arrChanged = arrDelta !== 0;
    const bagChanged = (orig.baggage || "") !== (comp.baggage || "");
    const cabinChanged = (orig.cabin || "") !== (comp.cabin || "");
    const locatorChanged = (orig.record_locator || "") !== (comp.record_locator || "");

    if (
      airlineChanged ||
      flightNumChanged ||
      originChanged ||
      destChanged ||
      depChanged ||
      arrChanged ||
      bagChanged ||
      cabinChanged ||
      locatorChanged
    ) {
      hasChanges = true;
    }

    segmentsDiff.push({
      segment_order: comp.segment_order || i + 1,
      airline_changed: airlineChanged,
      flight_number_changed: flightNumChanged,
      origin_changed: originChanged,
      destination_changed: destChanged,
      departure_changed: depChanged,
      arrival_changed: arrChanged,
      departure_delta_minutes: depDelta,
      arrival_delta_minutes: arrDelta,
      baggage_changed: bagChanged,
      cabin_changed: cabinChanged,
      record_locator_changed: locatorChanged,
    });
  }

  return {
    segmentsDiff,
    segment_count_delta: sortedComp.length - sortedOrig.length,
    has_changes: hasChanges || sortedComp.length !== sortedOrig.length,
  };
}

export interface FlightDifferenceAnalysisResult {
  date_changed: boolean;
  time_changed: boolean;
  airport_changed: boolean;
  overnight_connection: boolean;
  total_duration_delta_minutes: number;
  segment_count_delta: number;
  baggage_changed: boolean;
  cabin_changed: boolean;
  risk_score: number;
  warnings: string[];
  deterministic_summary: string;
}

export function analyzeFlightDifferences(
  originalSegments: ComparableFlightSegment[],
  alternativeSegments: ComparableFlightSegment[],
): FlightDifferenceAnalysisResult {
  const origSegments = [...originalSegments].sort((a, b) => (a.segment_order || 0) - (b.segment_order || 0));
  const altSegments = [...alternativeSegments].sort((a, b) => (a.segment_order || 0) - (b.segment_order || 0));

  const segmentCountDelta = altSegments.length - origSegments.length;
  let dateChanged = false;
  let timeChanged = false;
  let airportChanged = false;
  let overnightConnection = false;
  let baggageChanged = false;
  let cabinChanged = false;

  if (origSegments.length > 0 && altSegments.length > 0) {
    const origStart = origSegments[0];
    const origEnd = origSegments[origSegments.length - 1];
    const altStart = altSegments[0];
    const altEnd = altSegments[altSegments.length - 1];

    if (new Date(origStart.departure_at).toDateString() !== new Date(altStart.departure_at).toDateString()) {
      dateChanged = true;
    }
    if (new Date(origStart.departure_at).getTime() !== new Date(altStart.departure_at).getTime()) {
      timeChanged = true;
    }
    if (
      (origStart.origin_iata || "") !== (altStart.origin_iata || "") ||
      (origEnd.destination_iata || "") !== (altEnd.destination_iata || "")
    ) {
      airportChanged = true;
    }
  }

  let origTotalDuration = 0;
  let altTotalDuration = 0;
  if (origSegments.length > 0) {
    origTotalDuration = Math.round(
      (new Date(origSegments[origSegments.length - 1].arrival_at).getTime() -
        new Date(origSegments[0].departure_at).getTime()) /
        60000,
    );
  }
  if (altSegments.length > 0) {
    altTotalDuration = Math.round(
      (new Date(altSegments[altSegments.length - 1].arrival_at).getTime() -
        new Date(altSegments[0].departure_at).getTime()) /
        60000,
    );
  }

  const totalDurationDeltaMinutes =
    Number.isFinite(origTotalDuration) && Number.isFinite(altTotalDuration)
      ? altTotalDuration - origTotalDuration
      : 0;
  const warnings: string[] = [];

  for (let i = 0; i < altSegments.length - 1; i++) {
    const arr = new Date(altSegments[i].arrival_at).getTime();
    const dep = new Date(altSegments[i + 1].departure_at).getTime();
    const layover = Math.round((dep - arr) / 60000);
    if (layover > 480) {
      overnightConnection = true;
      warnings.push(
        `Conexão longa em ${altSegments[i].destination_iata || "escala"}: ${Math.round(layover / 60)}h`,
      );
    }
    if (new Date(altSegments[i].arrival_at).toDateString() !== new Date(altSegments[i + 1].departure_at).toDateString()) {
      overnightConnection = true;
    }
  }

  for (let i = 0; i < Math.min(origSegments.length, altSegments.length); i++) {
    if ((origSegments[i].baggage || "") !== (altSegments[i].baggage || "")) baggageChanged = true;
    if ((origSegments[i].cabin || "") !== (altSegments[i].cabin || "")) cabinChanged = true;
  }

  let riskScore = 0;
  if (airportChanged) {
    riskScore += 40;
    warnings.push("Alteração de aeroporto de origem ou destino final");
  }
  if (dateChanged) {
    riskScore += 30;
    warnings.push("Alteração na data de partida");
  }
  if (overnightConnection) {
    riskScore += 20;
    warnings.push("Conexão com pernoite ou espera prolongada");
  }
  if (segmentCountDelta > 0) {
    riskScore += 15 * segmentCountDelta;
    warnings.push(`Aumento de ${segmentCountDelta} conexão(ões) no trajeto`);
  }
  if (totalDurationDeltaMinutes > 120) {
    riskScore += 15;
    warnings.push(`Aumento do tempo total de viagem em ${Math.round(totalDurationDeltaMinutes / 60)}h`);
  }
  if (baggageChanged) {
    riskScore += 10;
    warnings.push("Alteração na política ou franquia de bagagem");
  }
  if (cabinChanged) {
    riskScore += 10;
    warnings.push("Alteração de classe tarifária/cabine");
  }

  riskScore = Math.min(riskScore, 100);

  const summaryParts: string[] = [];
  if (dateChanged) summaryParts.push("Alteração de data");
  if (timeChanged && !dateChanged) summaryParts.push("Alteração de horário");
  if (airportChanged) summaryParts.push("Mudança de aeroporto");
  if (segmentCountDelta > 0) summaryParts.push("Mais conexões");
  if (overnightConnection) summaryParts.push("Pernoite necessário");
  if (baggageChanged) summaryParts.push("Alteração de bagagem");

  const deterministicSummary =
    summaryParts.length > 0
      ? `Identificado: ${summaryParts.join(", ")} (Risco ${riskScore}/100).`
      : `Alteração menor de horários (Risco ${riskScore}/100).`;

  return {
    date_changed: dateChanged,
    time_changed: timeChanged,
    airport_changed: airportChanged,
    overnight_connection: overnightConnection,
    total_duration_delta_minutes: totalDurationDeltaMinutes,
    segment_count_delta: segmentCountDelta,
    baggage_changed: baggageChanged,
    cabin_changed: cabinChanged,
    risk_score: riskScore,
    warnings,
    deterministic_summary: deterministicSummary,
  };
}

// ─── Normalização Canônica de Paradas, Conexões, Direção e Tempos de Espera ────

export interface FlightConnectionDetail {
  iata: string;
  city?: string;
  layover_duration?: string;
  notes?: string;
}

export interface FlightStopsResolvable {
  stops_count?: number | string | null;
  stops?: number | string | null;
  connections_count?: number | string | null;
  connection_airports?: string[] | null;
  connection_details?: FlightConnectionDetail[] | null;
  connection_wait?: string | null;
  layover_duration?: string | null;
  legs?: Array<{
    from_iata?: string;
    to_iata?: string;
    arrival_time?: string;
    departure_time?: string;
    layover_duration_after?: string;
  }> | null;
}

/**
 * Resolve o número real de paradas/conexões a partir de todas as fontes disponíveis,
 * impedindo que trechos com `stops_count > 0` sem IATA preenchido sejam tratados como diretos.
 */
export function resolveFlightStopsCount(segment?: FlightStopsResolvable | null): number {
  if (!segment || typeof segment !== "object") return 0;
  const rawExplicit = Number(segment.stops_count ?? segment.stops ?? segment.connections_count ?? 0);
  const explicitStops = Number.isFinite(rawExplicit) && rawExplicit > 0 ? Math.round(rawExplicit) : 0;
  const airportsCount = Array.isArray(segment.connection_airports)
    ? segment.connection_airports.filter((c) => String(c || "").trim().length >= 2).length
    : 0;
  const detailsCount = Array.isArray(segment.connection_details)
    ? segment.connection_details.filter((d) => String(d?.iata || "").trim().length >= 2).length
    : 0;
  const legsStops = Array.isArray(segment.legs) && segment.legs.length > 1 ? segment.legs.length - 1 : 0;
  return Math.max(explicitStops, airportsCount, detailsCount, legsStops);
}

/**
 * Calcula duração formatada (`Xh Ymin`) entre chegada de uma perna e partida da próxima.
 */
export function computeLayoverDurationText(arrivalTime?: string | null, departureTime?: string | null): string | undefined {
  const arrMin = parseTimeToMinutes(arrivalTime || undefined);
  const depMin = parseTimeToMinutes(departureTime || undefined);
  if (arrMin === null || depMin === null) return undefined;
  let diff = depMin - arrMin;
  if (diff < 0) diff += 24 * 60;
  if (diff <= 0 || diff >= 24 * 60) return undefined;
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`;
  if (hours > 0) return `${hours}h`;
  return `${mins}min`;
}

/**
 * Calcula a diferença em minutos entre dois pares (data ISO opcional, horário HH:MM).
 * Retorna null se faltar horário ou data inválida.
 */
export function computeMinutesBetween(
  startDate?: string | null,
  startTime?: string | null,
  endDate?: string | null,
  endTime?: string | null,
): number | null {
  const startMin = parseTimeToMinutes(startTime || undefined);
  const endMin = parseTimeToMinutes(endTime || undefined);
  if (startMin === null || endMin === null) return null;

  const sDate = startDate ? String(startDate).slice(0, 10) : "";
  const eDate = endDate ? String(endDate).slice(0, 10) : "";

  if (/^\d{4}-\d{2}-\d{2}$/.test(sDate) && /^\d{4}-\d{2}-\d{2}$/.test(eDate)) {
    const startTs = Date.UTC(
      Number(sDate.slice(0, 4)),
      Number(sDate.slice(5, 7)) - 1,
      Number(sDate.slice(8, 10)),
      Math.floor(startMin / 60),
      startMin % 60,
    );
    const endTs = Date.UTC(
      Number(eDate.slice(0, 4)),
      Number(eDate.slice(5, 7)) - 1,
      Number(eDate.slice(8, 10)),
      Math.floor(endMin / 60),
      endMin % 60,
    );
    return Math.round((endTs - startTs) / 60000);
  }

  let diff = endMin - startMin;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

/**
 * Calcula duração formatada (`Xh Ymin`) considerando datas quando presentes.
 */
export function computeDurationBetweenText(
  startDate?: string | null,
  startTime?: string | null,
  endDate?: string | null,
  endTime?: string | null,
): string | undefined {
  const diff = computeMinutesBetween(startDate, startTime, endDate, endTime);
  if (diff === null || diff <= 0 || diff >= 72 * 60) return undefined;
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`;
  if (hours > 0) return `${hours}h`;
  return `${mins}min`;
}

export interface GroupedFlightJourney {
  direction: "ida" | "volta" | "trecho";
  origin_iata: string;
  origin_city?: string;
  destination_iata: string;
  destination_city?: string;
  departure_date?: string;
  arrival_date?: string;
  departure_time?: string;
  arrival_time?: string;
  total_duration?: string;
  stops_count: number;
  connection_airports: string[];
  connection_details: FlightConnectionDetail[];
  airline?: string;
  cabin_class?: string;
  baggage?: string;
  locator?: string;
  legs: Array<{
    from_iata: string;
    from_city?: string;
    to_iata: string;
    to_city?: string;
    departure_date?: string;
    departure_time?: string;
    arrival_date?: string;
    arrival_time?: string;
    duration_text?: string;
    airline?: string;
    flight_number?: string;
    aircraft?: string;
    cabin_class?: string;
    baggage?: string;
    locator?: string;
    layover_duration_after?: string;
    layover_minutes_after?: number;
    layover_notes?: string;
    aircraft_change_after?: boolean;
  }>;
}

function normalizeIataCode(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 3);
}

/**
 * Agrupa voos conectados (mesmo que tenham sido salvos como objetos separados pelo OCR)
 * em jornadas completas (ex.: XAP→GRU + GRU→SSA => 1 jornada XAP→SSA com 1 parada em GRU
 * e espera auto-calculada de 1h 25min).
 */
export function groupConnectedFlights(rawFlights: Array<Record<string, any>>): GroupedFlightJourney[] {
  if (!Array.isArray(rawFlights) || rawFlights.length === 0) return [];

  const toLeg = (f: Record<string, any>) => ({
    from_iata: normalizeIataCode(f.from_iata || f.origin_iata || f.origin),
    from_city: f.from_city || f.origin_city || undefined,
    to_iata: normalizeIataCode(f.to_iata || f.destination_iata || f.destination),
    to_city: f.to_city || f.destination_city || undefined,
    departure_date: (f.departure_date || f.date || "").slice(0, 10) || undefined,
    departure_time: f.departure_time || undefined,
    arrival_date: (f.arrival_date || f.departure_date || f.date || "").slice(0, 10) || undefined,
    arrival_time: f.arrival_time || undefined,
    duration_text:
      f.duration_text ||
      f.total_duration ||
      f.duration ||
      computeDurationBetweenText(
        f.departure_date || f.date,
        f.departure_time,
        f.arrival_date || f.departure_date || f.date,
        f.arrival_time,
      ),
    airline: f.airline_name || f.airline || undefined,
    flight_number: f.flight_number || undefined,
    aircraft: f.aircraft || undefined,
    cabin_class: f.cabin_class || f.class || undefined,
    baggage: f.baggage || f.baggage_included || f.baggage_rules || undefined,
    locator: f.airline_locator || f.locator || f.locator_code || f.gds_locator || undefined,
    layover_duration_after: f.layover_duration_after || undefined,
    layover_notes: f.layover_notes || undefined,
  });

  const journeys: Array<Record<string, any> & { _legs: ReturnType<typeof toLeg>[] }> = [];

  for (let i = 0; i < rawFlights.length; i++) {
    const curr = rawFlights[i];
    if (!curr || typeof curr !== "object") continue;
    const currLegs =
      Array.isArray(curr.legs) && curr.legs.length > 0 ? curr.legs.map(toLeg) : [toLeg(curr)];
    const prev = journeys[journeys.length - 1];

    if (prev && prev._legs.length > 0 && currLegs.length > 0) {
      const prevFirst = prev._legs[0];
      const prevLast = prev._legs[prev._legs.length - 1];
      const currFirst = currLegs[0];
      const currLast = currLegs[currLegs.length - 1];

      const airportChains =
        prevLast.to_iata.length === 3 &&
        currFirst.from_iata.length === 3 &&
        prevLast.to_iata === currFirst.from_iata &&
        prevLast.to_iata !== prevFirst.from_iata;

      const sameJourneyDate =
        Boolean(prevLast.arrival_date && currFirst.departure_date) &&
        prevLast.arrival_date === currFirst.departure_date;

      const gapMin = computeMinutesBetween(
        prevLast.arrival_date,
        prevLast.arrival_time,
        currFirst.departure_date,
        currFirst.departure_time,
      );

      const validLayoverWindow =
        gapMin !== null ? gapMin >= 0 && gapMin <= 24 * 60 : sameJourneyDate;

      const explicitlyReturnAfterOutbound =
        String(curr.direction || curr.type || "").toLowerCase().includes("volta") ||
        String(curr.direction || curr.type || "").toLowerCase() === "return";
      const prevIsOutbound =
        String(prev.direction || prev.type || "").toLowerCase().includes("ida") ||
        String(prev.direction || prev.type || "").toLowerCase() === "outbound";
      const isRoundTripBackToOrigin =
        currLast.to_iata === prevFirst.from_iata && prevFirst.from_iata.length === 3;

      // Mesmo se o OCR rotular errado a perna 2 como "volta", se encadeia aeroporto + janela <= 24h + não volta à origem, é conexão!
      const canChain =
        airportChains &&
        validLayoverWindow &&
        !(isRoundTripBackToOrigin && gapMin !== null && gapMin > 12 * 60) &&
        !(explicitlyReturnAfterOutbound && prevIsOutbound && isRoundTripBackToOrigin);

      if (canChain) {
        prev._legs.push(...currLegs);
        prev.destination_iata = currLast.to_iata || prev.destination_iata;
        prev.destination_city = currLast.to_city || prev.destination_city;
        prev.arrival_date = currLast.arrival_date || prev.arrival_date;
        prev.arrival_time = currLast.arrival_time || prev.arrival_time;
        prev.locator = prev.locator || curr.airline_locator || curr.locator || curr.locator_code || curr.gds_locator;
        continue;
      }
    }

    journeys.push({ ...curr, _legs: currLegs });
  }

  return journeys.map((j, idx) => {
    const legs = j._legs.map((lg, lIdx) => {
      const next = j._legs[lIdx + 1];
      const layoverMin = next
        ? computeMinutesBetween(lg.arrival_date, lg.arrival_time, next.departure_date, next.departure_time)
        : null;
      const autoWait =
        next && !lg.layover_duration_after
          ? (layoverMin !== null && layoverMin > 0 && layoverMin < 24 * 60
              ? computeDurationBetweenText(lg.arrival_date, lg.arrival_time, next.departure_date, next.departure_time)
              : computeLayoverDurationText(lg.arrival_time, next.departure_time))
          : lg.layover_duration_after;
      const aircraftChange = Boolean(
        next &&
          lg.flight_number &&
          next.flight_number &&
          lg.flight_number.trim().toUpperCase() !== next.flight_number.trim().toUpperCase(),
      );
      return {
        ...lg,
        ...(next && autoWait ? { layover_duration_after: autoWait } : {}),
        ...(next && layoverMin !== null && layoverMin >= 0 ? { layover_minutes_after: layoverMin } : {}),
        ...(next ? { aircraft_change_after: aircraftChange } : {}),
      };
    });

    const first = legs[0];
    const last = legs[legs.length - 1];
    const stopsCount = Math.max(0, legs.length - 1, resolveFlightStopsCount(j as any));
    const connectionAirports =
      legs.length > 1
        ? legs.slice(0, -1).map((lg) => lg.to_iata).filter((c) => c.length === 3)
        : Array.isArray(j.connection_airports)
          ? j.connection_airports.map((c: string) => normalizeIataCode(c)).filter(Boolean)
          : [];
    const connectionDetails =
      connectionAirports.length > 0
        ? syncFlightConnectionDetails(
            connectionAirports,
            legs.length > 1
              ? legs.slice(0, -1).map((lg) => ({
                  iata: lg.to_iata,
                  city: lg.to_city,
                  layover_duration: lg.layover_duration_after,
                  notes: lg.layover_notes,
                }))
              : j.connection_details,
            j.connection_wait || j.layover_duration,
          )
        : [];

    const totalDuration =
      j.total_duration ||
      j.duration ||
      computeDurationBetweenText(
        first?.departure_date,
        first?.departure_time,
        last?.arrival_date,
        last?.arrival_time,
      );

    return {
      direction: resolveFlightDirection(j, idx, journeys),
      origin_iata: first?.from_iata || normalizeIataCode(j.origin_iata || j.origin),
      origin_city: first?.from_city || j.origin_city || undefined,
      destination_iata: last?.to_iata || normalizeIataCode(j.destination_iata || j.destination),
      destination_city: last?.to_city || j.destination_city || undefined,
      departure_date: first?.departure_date || (j.departure_date || j.date || "").slice(0, 10) || undefined,
      arrival_date: last?.arrival_date || (j.arrival_date || j.departure_date || j.date || "").slice(0, 10) || undefined,
      departure_time: first?.departure_time || j.departure_time || undefined,
      arrival_time: last?.arrival_time || j.arrival_time || undefined,
      total_duration: totalDuration,
      stops_count: stopsCount,
      connection_airports: connectionAirports,
      connection_details: connectionDetails,
      airline: first?.airline || j.airline_name || j.airline || undefined,
      cabin_class: first?.cabin_class || j.cabin_class || j.class || undefined,
      baggage: first?.baggage || j.baggage || j.baggage_included || undefined,
      locator: j.airline_locator || j.locator || j.locator_code || j.gds_locator || first?.locator || undefined,
      legs,
    };
  });
}

/**
 * Resolve o texto de tempo de conexão para o índice de escala informado.
 */
export function resolveConnectionLayoverText(
  idx: number,
  segment?: FlightStopsResolvable | null,
): string | undefined {
  if (!segment) return undefined;
  const fromDetail = segment.connection_details?.[idx]?.layover_duration?.trim();
  if (fromDetail) return fromDetail;
  const fromLeg = segment.legs?.[idx]?.layover_duration_after?.trim();
  if (fromLeg) return fromLeg;
  const legComputed =
    segment.legs?.[idx] && segment.legs?.[idx + 1]
      ? computeLayoverDurationText(segment.legs[idx].arrival_time, segment.legs[idx + 1].departure_time)
      : undefined;
  if (legComputed) return legComputed;
  const fallbackWait = (segment.connection_wait || segment.layover_duration || "").trim();
  return idx === 0 && fallbackWait ? fallbackWait : undefined;
}

/**
 * Mantém `connection_details` sincronizado com a lista de códigos IATA de conexão.
 */
export function syncFlightConnectionDetails(
  airports: string[],
  existingDetails?: FlightConnectionDetail[] | null,
  fallbackWait?: string | null,
): FlightConnectionDetail[] {
  const cleanAirports = airports
    .map((code) => String(code || "").trim().toUpperCase())
    .filter((code) => code.length >= 2);
  const byIata = new Map<string, FlightConnectionDetail>();
  for (const item of existingDetails || []) {
    const key = String(item?.iata || "").trim().toUpperCase();
    if (key) byIata.set(key, item);
  }
  return cleanAirports.map((iata, idx) => {
    const prev = byIata.get(iata);
    const wait =
      prev?.layover_duration?.trim() ||
      (idx === 0 && fallbackWait ? String(fallbackWait).trim() : undefined);
    return {
      iata,
      ...(prev?.city ? { city: prev.city } : {}),
      ...(wait ? { layover_duration: wait } : {}),
      ...(prev?.notes ? { notes: prev.notes } : {}),
    };
  });
}

/**
 * Formata resumo curto e honesto de paradas, aeroportos e tempo de conexão para badges e PDFs.
 */
export function formatFlightStopsSummary(
  segment?: FlightStopsResolvable | null,
  options?: { compactDirectLabel?: boolean },
): string {
  const stopsCount = resolveFlightStopsCount(segment);
  if (stopsCount === 0) {
    return options?.compactDirectLabel ? "Direto" : "Voo direto";
  }

  const conns = Array.isArray(segment?.connection_airports)
    ? segment!.connection_airports.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean)
    : [];
  const waitTexts = Array.from({ length: Math.max(1, conns.length) })
    .map((_, idx) => resolveConnectionLayoverText(idx, segment))
    .filter((t): t is string => Boolean(t));

  const baseLabel = `${stopsCount} ${stopsCount === 1 ? "parada" : "paradas"}`;
  if (conns.length > 0) {
    const connParts = conns.map((iata, idx) => {
      const wait = resolveConnectionLayoverText(idx, segment);
      return wait ? `${iata} · ${wait}` : iata;
    });
    return `${baseLabel} (${connParts.join(", ")})`;
  }
  if (waitTexts.length > 0) {
    return `${baseLabel} (${waitTexts[0]})`;
  }
  return baseLabel;
}

export interface FlightLegScaffoldItem {
  from_iata?: string;
  from_city?: string;
  from_airport_name?: string;
  departure_date?: string;
  departure_time?: string;
  to_iata?: string;
  to_city?: string;
  to_airport_name?: string;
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
}

/**
 * Gera opções reais de quantidade de paradas (0 a 6, ou superior se o trecho tiver mais conexões).
 * Nunca limita ou mascara 3, 4, 5+ paradas como "2+ Paradas".
 */
export function getFlightStopsOptions(currentStops = 0): Array<{ value: number; label: string }> {
  const maxOption = Math.max(6, Math.round(Number(currentStops) || 0));
  const opts: Array<{ value: number; label: string }> = [
    { value: 0, label: "Voo Direto (0 paradas)" },
    { value: 1, label: "1 Parada / Conexão" },
  ];
  for (let i = 2; i <= maxOption; i++) {
    opts.push({ value: i, label: `${i} Paradas / Conexões` });
  }
  return opts;
}

/**
 * Gera ou redimensiona `legs[]` para exatamente `targetStops + 1` pernas,
 * preservando dados já preenchidos e encadeando aeroportos intermediários.
 */
export function buildFlightLegsScaffold(
  segment: {
    origin_iata?: string;
    origin?: string;
    origin_city?: string;
    destination_iata?: string;
    destination?: string;
    destination_city?: string;
    departure_date?: string;
    date?: string;
    arrival_date?: string;
    departure_time?: string;
    arrival_time?: string;
    airline?: string;
    airline_name?: string;
    flight_number?: string;
    cabin_class?: string;
    connection_airports?: string[];
    connection_details?: FlightConnectionDetail[];
    connection_wait?: string;
    layover_duration?: string;
    legs?: FlightLegScaffoldItem[];
  },
  targetStops: number,
): FlightLegScaffoldItem[] {
  const safeStops = Math.max(0, Math.round(Number(targetStops) || 0));
  if (safeStops === 0) return [];
  const targetLegsCount = safeStops + 1;
  const existing = Array.isArray(segment.legs) ? segment.legs : [];
  const origIata = String(segment.origin_iata || segment.origin || "").trim().toUpperCase().slice(0, 3);
  const destIata = String(segment.destination_iata || segment.destination || "").trim().toUpperCase().slice(0, 3);
  const conns = Array.isArray(segment.connection_airports)
    ? segment.connection_airports.map((c) => String(c || "").trim().toUpperCase().slice(0, 3)).filter(Boolean)
    : [];
  const airlineDefault = segment.airline || segment.airline_name || "";
  const depDateDefault = (segment.departure_date || segment.date || "").slice(0, 10);

  const result: FlightLegScaffoldItem[] = [];
  for (let i = 0; i < targetLegsCount; i++) {
    const prev = existing[i];
    const isFirst = i === 0;
    const isLast = i === targetLegsCount - 1;
    const inferredFrom = isFirst
      ? origIata
      : (prev?.from_iata || result[i - 1]?.to_iata || conns[i - 1] || "");
    const inferredTo = isLast
      ? destIata
      : (prev?.to_iata || conns[i] || "");
    const detailAfter = !isLast ? segment.connection_details?.[i] : undefined;

    result.push({
      from_iata: prev?.from_iata || inferredFrom,
      from_city: prev?.from_city || (isFirst ? segment.origin_city : segment.connection_details?.[i - 1]?.city),
      departure_date: prev?.departure_date || (isFirst ? depDateDefault : result[i - 1]?.arrival_date || depDateDefault),
      departure_time: prev?.departure_time || (isFirst ? segment.departure_time || "" : ""),
      to_iata: prev?.to_iata || inferredTo,
      to_city: prev?.to_city || (isLast ? segment.destination_city : detailAfter?.city),
      arrival_date: prev?.arrival_date || (isLast ? (segment.arrival_date || depDateDefault).slice(0, 10) : prev?.departure_date || depDateDefault),
      arrival_time: prev?.arrival_time || (isLast ? segment.arrival_time || "" : ""),
      duration_text: prev?.duration_text || "",
      airline: prev?.airline || airlineDefault,
      operating_airline: prev?.operating_airline,
      flight_number: prev?.flight_number || (isFirst ? segment.flight_number || "" : ""),
      cabin_class: prev?.cabin_class || segment.cabin_class || "",
      aircraft: prev?.aircraft,
      terminal_from: prev?.terminal_from,
      terminal_to: prev?.terminal_to,
      baggage_rules: prev?.baggage_rules,
      layover_duration_after: !isLast
        ? (prev?.layover_duration_after || detailAfter?.layover_duration || (i === 0 ? segment.connection_wait || segment.layover_duration || "" : ""))
        : undefined,
      layover_notes: !isLast ? (prev?.layover_notes || detailAfter?.notes) : undefined,
    });
  }
  return result;
}

/**
 * Recalcula `stops_count`, `connection_airports`, `connection_details` e extremos do trecho
 * a partir da lista autoritativa de pernas (`legs[]`).
 */
export function deriveFlightPatchFromLegs(
  legs: FlightLegScaffoldItem[],
  existingDetails?: FlightConnectionDetail[] | null,
): {
  legs: FlightLegScaffoldItem[];
  stops_count: number;
  stops: number;
  connection_airports: string[];
  connection_details: FlightConnectionDetail[];
  connection_wait?: string;
  layover_duration?: string;
  origin_iata?: string;
  destination_iata?: string;
  departure_time?: string;
  arrival_time?: string;
  departure_date?: string;
  arrival_date?: string;
} {
  const cleanLegs = Array.isArray(legs) ? legs : [];
  const stopsCount = cleanLegs.length > 1 ? cleanLegs.length - 1 : 0;

  const enrichedLegs = cleanLegs.map((lg, idx) => {
    const next = cleanLegs[idx + 1];
    const isLast = idx === cleanLegs.length - 1;
    const autoWait =
      !isLast && !lg.layover_duration_after && next
        ? computeLayoverDurationText(lg.arrival_time, next.departure_time)
        : undefined;
    return {
      ...lg,
      ...(autoWait ? { layover_duration_after: autoWait } : {}),
    };
  });

  const connectionAirports =
    enrichedLegs.length > 1
      ? enrichedLegs
          .slice(0, -1)
          .map((lg) => String(lg.to_iata || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
          .filter((code) => code.length === 3)
      : [];

  const detailsFromLegs: FlightConnectionDetail[] =
    enrichedLegs.length > 1
      ? enrichedLegs
          .slice(0, -1)
          .map((lg) => ({
            iata: String(lg.to_iata || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""),
            city: lg.to_city?.trim() || undefined,
            layover_duration: lg.layover_duration_after?.trim() || undefined,
            notes: lg.layover_notes?.trim() || undefined,
          }))
          .filter((d) => d.iata.length === 3)
      : [];

  const mergedDetails =
    connectionAirports.length > 0
      ? syncFlightConnectionDetails(
          connectionAirports,
          detailsFromLegs.length > 0 ? detailsFromLegs : existingDetails,
        )
      : [];

  const firstLeg = enrichedLegs[0];
  const lastLeg = enrichedLegs[enrichedLegs.length - 1];
  const firstWait = mergedDetails[0]?.layover_duration || enrichedLegs[0]?.layover_duration_after || "";

  return {
    legs: enrichedLegs,
    stops_count: stopsCount,
    stops: stopsCount,
    connection_airports: connectionAirports,
    connection_details: mergedDetails,
    ...(firstWait ? { connection_wait: firstWait, layover_duration: firstWait } : {}),
    ...(firstLeg?.from_iata ? { origin_iata: firstLeg.from_iata.toUpperCase() } : {}),
    ...(lastLeg?.to_iata ? { destination_iata: lastLeg.to_iata.toUpperCase() } : {}),
    ...(firstLeg?.departure_time ? { departure_time: firstLeg.departure_time } : {}),
    ...(lastLeg?.arrival_time ? { arrival_time: lastLeg.arrival_time } : {}),
    ...(firstLeg?.departure_date ? { departure_date: firstLeg.departure_date } : {}),
    ...(lastLeg?.arrival_date ? { arrival_date: lastLeg.arrival_date } : {}),
  };
}

/**
 * Converte texto ou boolean de bagagem em configuração estruturada de franquia.
 */
export function parseFlightBaggageConfig(raw: unknown): {
  personal_item_count?: number;
  carry_on_count?: number;
  carry_on_weight_kg?: number;
  checked_bag_count?: number;
  checked_bag_weight_kg?: number;
  notes?: string;
} | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw === "boolean") {
    return raw
      ? { personal_item_count: 1, carry_on_count: 1, checked_bag_count: 1, carry_on_weight_kg: 10, checked_bag_weight_kg: 23 }
      : { personal_item_count: 1, carry_on_count: 1, checked_bag_count: 0 };
  }
  const text = String(raw).trim();
  if (!text) return undefined;
  const lower = text.toLowerCase();
  const hasChecked =
    lower.includes("23") ||
    lower.includes("despach") ||
    lower.includes("porão") ||
    lower.includes("porao") ||
    lower.includes("mala grande");
  const carryOnly =
    lower.includes("10") ||
    lower.includes("mão") ||
    lower.includes("mao") ||
    lower.includes("bordo");

  return {
    personal_item_count: 1,
    carry_on_count: hasChecked || carryOnly ? 1 : 0,
    carry_on_weight_kg: hasChecked || carryOnly ? 10 : undefined,
    checked_bag_count: hasChecked ? 1 : 0,
    checked_bag_weight_kg: hasChecked ? 23 : undefined,
    notes: text,
  };
}
