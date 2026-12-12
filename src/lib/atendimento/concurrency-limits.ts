/**
 * concurrency-limits.ts — Fonte Única da Verdade (SSOT) para limites simultâneos de atendimento
 * (conversas/chats e tickets de suporte).
 *
 * Convenção canônica:
 * - `null`        -> Ilimitado (sem teto simultâneo; sempre elegível no roteamento)
 * - `1..10000`    -> Limite finito explícito
 * - `undefined`   -> Não informado (aplica padrão `DEFAULT_CONCURRENCY_LIMIT = 10`)
 */

export const DEFAULT_CONCURRENCY_LIMIT = 10;
export const MAX_FINITE_CONCURRENCY_LIMIT = 10000;
export const LEGACY_SQL_MAX_CONCURRENCY_LIMIT = 200;
export const CONCURRENCY_LIMIT_PRESETS = [5, 10, 25, 50, 100] as const;

export type ConcurrencyLimitValue = number | null;

/**
 * Normaliza qualquer entrada de limite simultâneo preservando `null` como Ilimitado.
 */
export function normalizeConcurrencyLimit(
  raw: unknown,
  fallback: ConcurrencyLimitValue = DEFAULT_CONCURRENCY_LIMIT,
): ConcurrencyLimitValue {
  if (raw === null) return null;
  if (raw === undefined || raw === "") return fallback;

  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return fallback;
    if (trimmed === "unlimited" || trimmed === "ilimitado" || trimmed === "infinity" || trimmed === "∞") {
      return null;
    }
    const parsed = Number(trimmed);
    if (parsed === 0) return null;
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.min(MAX_FINITE_CONCURRENCY_LIMIT, Math.floor(parsed));
    }
    return fallback;
  }

  if (typeof raw === "number") {
    if (raw === 0 || raw === Number.POSITIVE_INFINITY) return null;
    if (Number.isFinite(raw) && raw >= 1) {
      return Math.min(MAX_FINITE_CONCURRENCY_LIMIT, Math.floor(raw));
    }
    return fallback;
  }

  return fallback;
}

/**
 * Extrai a entrada de permissão de um agente em `stores.settings.whatsapp_governance.agentPermissions`,
 * suportando tanto formato array quanto objeto indexado por `profileId`.
 */
export function extractGovernanceAgentPermission(
  storeSettings: unknown,
  profileId: string,
): Record<string, any> | null {
  if (!storeSettings || typeof storeSettings !== "object" || !profileId) return null;
  const gov = (storeSettings as Record<string, any>).whatsapp_governance;
  if (!gov || typeof gov !== "object") return null;
  const rawPerms = (gov as Record<string, any>).agentPermissions;
  if (Array.isArray(rawPerms)) {
    const found = rawPerms.find((entry: any) => entry?.profileId === profileId);
    return found && typeof found === "object" ? (found as Record<string, any>) : null;
  }
  if (rawPerms && typeof rawPerms === "object") {
    const found = (rawPerms as Record<string, any>)[profileId];
    return found && typeof found === "object" ? (found as Record<string, any>) : null;
  }
  return null;
}

/**
 * Resolve o limite efetivo combinando a coluna SQL (`workspace_members`) com eventual
 * espelho canônico em `stores.settings.whatsapp_governance.agentPermissions`
 * (necessário apenas se o banco legado ainda tiver `NOT NULL / <= 200` antes da migration).
 */
export function resolveEffectiveConcurrencyLimit(
  columnValue: unknown,
  governanceValue?: unknown,
  fallback: ConcurrencyLimitValue = DEFAULT_CONCURRENCY_LIMIT,
): ConcurrencyLimitValue {
  if (columnValue === null) return null;

  const numericCol =
    typeof columnValue === "number" && Number.isFinite(columnValue)
      ? Math.floor(columnValue)
      : undefined;

  // Se o banco legado ainda travava a coluna em 200 (ou omitiu a coluna) e a governança registra null (Ilimitado) ou > 200:
  if (governanceValue === null) {
    if (numericCol === undefined || numericCol === LEGACY_SQL_MAX_CONCURRENCY_LIMIT) {
      return null;
    }
  }
  if (
    typeof governanceValue === "number" &&
    Number.isFinite(governanceValue) &&
    governanceValue > LEGACY_SQL_MAX_CONCURRENCY_LIMIT &&
    (numericCol === undefined || numericCol === LEGACY_SQL_MAX_CONCURRENCY_LIMIT)
  ) {
    return normalizeConcurrencyLimit(governanceValue, fallback);
  }

  if (columnValue !== undefined) {
    return normalizeConcurrencyLimit(columnValue, fallback);
  }

  if (governanceValue !== undefined) {
    return normalizeConcurrencyLimit(governanceValue, fallback);
  }

  return fallback;
}

/**
 * Converte o limite canônico para um inteiro aceito por constraints SQL legadas (`1..200`)
 * exclusivamente em fallback quando a migration de nulabilidade ainda não foi aplicada.
 */
export function toLegacySafeSqlConcurrencyValue(limit: ConcurrencyLimitValue): number {
  if (limit === null) return LEGACY_SQL_MAX_CONCURRENCY_LIMIT;
  return Math.max(1, Math.min(LEGACY_SQL_MAX_CONCURRENCY_LIMIT, Math.floor(limit)));
}

/**
 * Avalia se o atendente possui capacidade disponível para receber nova atribuição.
 * Quando `limit === null` (Ilimitado), retorna sempre `true`.
 */
export function hasAvailableConcurrencyCapacity(
  currentLoad: number,
  limit: ConcurrencyLimitValue | undefined,
  fallback: ConcurrencyLimitValue = DEFAULT_CONCURRENCY_LIMIT,
): boolean {
  const effective = limit === undefined ? fallback : normalizeConcurrencyLimit(limit, fallback);
  if (effective === null) return true;
  return currentLoad < effective;
}

export function isUnlimitedConcurrencyLimit(limit: ConcurrencyLimitValue | undefined): boolean {
  return limit === null;
}

export function formatConcurrencyLimitShort(limit: ConcurrencyLimitValue | undefined): string {
  const effective = normalizeConcurrencyLimit(limit);
  return effective === null ? "Ilimitado" : String(effective);
}

export function formatConcurrencyUsage(
  openCount: number,
  limit: ConcurrencyLimitValue | undefined,
): string {
  const effective = normalizeConcurrencyLimit(limit);
  return effective === null ? `${openCount} / Ilimitado` : `${openCount}/${effective}`;
}

export function formatConcurrencyTicketsSummary(
  limit: ConcurrencyLimitValue | undefined,
): string {
  const effective = normalizeConcurrencyLimit(limit);
  return effective === null ? "Tickets: Ilimitado" : `Tickets: máx ${effective}`;
}

export function formatConcurrencyBadgeSummary(
  limit: ConcurrencyLimitValue | undefined,
): string {
  const effective = normalizeConcurrencyLimit(limit);
  return effective === null ? "Ilimitado" : `Limite ${effective}`;
}

export function formatConcurrencyScheduleSummary(
  limit: ConcurrencyLimitValue | undefined,
): string {
  const effective = normalizeConcurrencyLimit(limit);
  return effective === null ? "chats ilimitados" : `máx ${effective} chats`;
}
