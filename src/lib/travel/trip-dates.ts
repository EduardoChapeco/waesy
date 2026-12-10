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
