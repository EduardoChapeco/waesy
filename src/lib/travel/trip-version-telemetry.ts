/**
 * trip-version-telemetry.ts — Motor Puro de Diff, Versionamento e Mescla Não-Destrutiva
 * Garante que nenhuma edição manual ou sincronização de API (InfoTravel/Wooba/OCR)
 * sobrescreva dados sem registro granular de alterações.
 */

export interface TripDiffChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export type TripAuditSource =
  | "manual_edit"
  | "ocr_import"
  | "reaccommodation"
  | "extra_tour_voucher"
  | "infotravel_sync"
  | "wooba_sync"
  | "portal_customization"
  | "passenger_edit"
  | "voucher_delete";

export interface TripVersionEntry {
  id: string;
  version: number;
  timestamp: string;
  actor_id: string | null;
  actor_name: string;
  source: TripAuditSource;
  summary: string;
  changes: TripDiffChange[];
  metadata?: Record<string, unknown>;
}

function summarizeVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
    return String(v);
  }
  if (Array.isArray(v)) return `${v.length} item(ns)`;
  try {
    return JSON.stringify(v).slice(0, 140);
  } catch {
    return "[objeto]";
  }
}

function summarizeFlight(f: Record<string, any>): string {
  const origin = f.origin_iata || f.origin || "?";
  const dest = f.destination_iata || f.destination || "?";
  const num = f.flight_number || "";
  const date = f.date || f.departure_date || "";
  const dep = f.departure_time || "";
  const arr = f.arrival_time || "";
  const loc = f.airline_locator || f.gds_locator || f.locator || f.locator_code || "";
  const dir = f.direction || f.leg || "";
  return [dir, `${origin}->${dest}`, num, date, dep && arr ? `${dep}-${arr}` : dep, loc ? `PNR:${loc}` : ""]
    .filter(Boolean)
    .join(" · ");
}

function summarizeHotel(h: Record<string, any>): string {
  const name = h.hotel_name || h.name || "Hotel";
  const ci = h.checkin_date || h.checkin || "";
  const co = h.checkout_date || h.checkout || "";
  const conf = h.confirmation || h.confirmation_id || "";
  return [name, ci && co ? `${ci}->${co}` : ci, conf ? `#${conf}` : ""].filter(Boolean).join(" · ");
}

function summarizeTour(t: Record<string, any>): string {
  const title = t.title || t.name || "Passeio";
  const date = t.date || t.tour_date || "";
  const time = t.start_time || t.pickup_time || "";
  return [title, date, time].filter(Boolean).join(" · ");
}

function summarizeTransfer(tr: Record<string, any>): string {
  const title = tr.title || tr.name || [tr.origin, tr.destination].filter(Boolean).join("->") || "Transfer";
  const date = tr.date || tr.service_date || "";
  return [title, date].filter(Boolean).join(" · ");
}

/**
 * Calcula o diff granular entre dois estados de viagem (`tourism_trips`),
 * incluindo alterações individuais em voos (PNR, horários, direção), hotéis,
 * transfers, passeios, datas e visibilidade do portal.
 */
export function computeTripStructureDiff(
  beforeTrip: Record<string, any> | null | undefined,
  afterTrip: Record<string, any> | null | undefined,
): TripDiffChange[] {
  const b = beforeTrip || {};
  const a = afterTrip || {};
  const changes: TripDiffChange[] = [];

  const scalarFields: Array<[string, string]> = [
    ["title", "Título da Viagem"],
    ["destination_city", "Destino"],
    ["travel_start_date", "Data de Início"],
    ["travel_end_date", "Data de Término"],
    ["status", "Status"],
    ["operator_name", "Operadora"],
    ["adults_count", "Adultos"],
    ["children_count", "Crianças"],
    ["total_cents", "Valor Total (centavos)"],
    ["notes", "Observações"],
  ];

  for (const [key, label] of scalarFields) {
    if (key in a && summarizeVal(b[key]) !== summarizeVal(a[key])) {
      changes.push({
        field: key,
        label,
        before: summarizeVal(b[key]),
        after: summarizeVal(a[key]),
      });
    }
  }

  const compareCollection = (
    key: string,
    labelPrefix: string,
    summarizer: (item: Record<string, any>) => string,
  ) => {
    if (!(key in a)) return;
    const prevArr = Array.isArray(b[key]) ? b[key] : [];
    const nextArr = Array.isArray(a[key]) ? a[key] : [];
    const maxLen = Math.max(prevArr.length, nextArr.length);
    for (let i = 0; i < maxLen; i++) {
      const prevStr = prevArr[i] ? summarizer(prevArr[i]) : "—";
      const nextStr = nextArr[i] ? summarizer(nextArr[i]) : "—";
      if (prevStr !== nextStr) {
        changes.push({
          field: `${key}[${i}]`,
          label: `${labelPrefix} #${i + 1}`,
          before: prevStr,
          after: nextStr,
        });
      }
    }
  };

  compareCollection("flights", "Voo", summarizeFlight);
  compareCollection("hotels", "Hotel", summarizeHotel);
  compareCollection("transfers", "Transfer", summarizeTransfer);
  compareCollection("tours", "Passeio", summarizeTour);

  if (a.portal_content?.visibility && JSON.stringify(b.portal_content?.visibility || {}) !== JSON.stringify(a.portal_content.visibility)) {
    changes.push({
      field: "portal_content.visibility",
      label: "Visibilidade de Seções",
      before: summarizeVal(b.portal_content?.visibility),
      after: summarizeVal(a.portal_content.visibility),
    });
  }

  return changes;
}

/**
 * Anexa uma nova entrada ao histórico de versões em `portal_content.version_history`
 * preservando todas as demais chaves de `portal_content` e limitando aos últimos 100 registros.
 */
export function appendTripVersionEntry(
  existingPortalContent: Record<string, any> | null | undefined,
  entry: Omit<TripVersionEntry, "version">,
): Record<string, any> {
  const base =
    existingPortalContent && typeof existingPortalContent === "object"
      ? { ...existingPortalContent }
      : {};
  const prevHistory: TripVersionEntry[] = Array.isArray(base.version_history)
    ? base.version_history
    : [];
  const nextVersion = (prevHistory[0]?.version || prevHistory.length || 0) + 1;

  const fullEntry: TripVersionEntry = {
    ...entry,
    version: nextVersion,
  };

  return {
    ...base,
    version_history: [fullEntry, ...prevHistory].slice(0, 100),
  };
}

/**
 * Mescla itens vindos de APIs externas (InfoTravel/Wooba) sem sobrescrever
 * campos personalizados manualmente (como quartos, famílias, guardiões ou escopo).
 */
export function mergeNonDestructiveCollection<T extends Record<string, any>>(
  existingItems: T[] | null | undefined,
  incomingItems: T[] | null | undefined,
  keyFn: (item: T, index: number) => string,
  preserveFields: string[],
): T[] {
  const existing = Array.isArray(existingItems) ? existingItems : [];
  const incoming = Array.isArray(incomingItems) ? incomingItems : [];
  if (incoming.length === 0) return existing;

  const existingMap = new Map<string, T>();
  existing.forEach((item, idx) => {
    const k = keyFn(item, idx);
    if (k) existingMap.set(k, item);
  });

  return incoming.map((inc, idx) => {
    const k = keyFn(inc, idx);
    const prev = k ? existingMap.get(k) : undefined;
    if (!prev) return inc;
    const merged: Record<string, any> = { ...inc };
    for (const field of preserveFields) {
      const incVal = merged[field];
      const hasInc =
        incVal !== undefined &&
        incVal !== null &&
        incVal !== "" &&
        (!Array.isArray(incVal) || incVal.length > 0);
      if (!hasInc && prev[field] !== undefined && prev[field] !== null && prev[field] !== "") {
        merged[field] = prev[field];
      }
    }
    return merged as T;
  });
}
