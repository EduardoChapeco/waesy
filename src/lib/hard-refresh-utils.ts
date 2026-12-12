/**
 * hard-refresh-utils.ts — Utilitários puros e contratos compartilhados para o
 * Hard Refresh (Zerar Dados da Conta) — SPEC-20261204-HARD-REFRESH-SYSTEM-RESET-E2E.
 */

export const CANONICAL_HARD_REFRESH_CONFIRM_PHRASE = "CONFIRMAR EXCLUSAO TOTAL" as const;

/**
 * Normaliza a frase de confirmação removendo espaços excedentes, diacríticos
 * (ex.: "CONFIRMAR EXCLUSÃO TOTAL" -> "CONFIRMAR EXCLUSAO TOTAL") e padronizando em caixa alta.
 */
export function normalizeHardRefreshConfirmText(raw: string | null | undefined): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/**
 * Valida se o texto digitado equivale à frase canônica de confirmação do Hard Refresh.
 */
export function isValidHardRefreshConfirmText(raw: string | null | undefined): boolean {
  return normalizeHardRefreshConfirmText(raw) === CANONICAL_HARD_REFRESH_CONFIRM_PHRASE;
}

export interface HardRefreshStats {
  orders: number;
  leads: number;
  customers: number;
  trips: number;
  proposals: number;
  quotes: number;
  tasks: number;
  chat_threads: number;
  whatsapp_records: number;
  contracts: number;
  financial: number;
  products: number;
  total_rows_deleted: number;
  offload_rows_deleted?: number;
}

export interface HardRefreshResult {
  success: true;
  status: "success";
  store_id: string;
  message: string;
  total_rows_deleted: number;
  deleted_counts: Record<string, number>;
  offload_warnings?: string[];
  stats: HardRefreshStats;
}

export interface HardRefreshPreview {
  store_id: string;
  can_execute: boolean;
  actor_role: string;
  counts: {
    leads: number;
    customers: number;
    chat_threads: number;
    whatsapp_records: number;
    quotes: number;
    proposals: number;
    trips: number;
    tasks: number;
    contracts: number;
    financial: number;
    orders: number;
    catalog: number;
  };
  total_operational: number;
  total_catalog: number;
}
