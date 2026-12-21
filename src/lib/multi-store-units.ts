/**
 * multi-store-units.ts — Normalizador canônico da resposta de `listStoreUnitsOverviewFn()`.
 * Evita `TypeError: x.find is not a function` quando o caller espera array e recebe `{ units: [...] }`.
 */
export function normalizeStoreUnitsList<T = any>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { units?: unknown }).units)) {
    return (raw as { units: T[] }).units;
  }
  return [];
}
