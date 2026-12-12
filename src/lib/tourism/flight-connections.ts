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
