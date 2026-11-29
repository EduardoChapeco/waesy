/**
 * Resiliencia a drift de schema (PostgREST PGRST204 / Postgres 42703).
 * Em vez de uma lista fixa de colunas a remover, le a coluna ausente da propria mensagem de erro,
 * remove SO ela e tenta de novo. Colunas com destino alternativo (preserve) nao perdem dado.
 */

export interface SchemaErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

const MISSING_COLUMN_PATTERNS: RegExp[] = [
  /could not find the ['"]([a-zA-Z0-9_]+)['"] column/i, // PGRST204
  /column "?([a-zA-Z0-9_]+)"? of relation "?[a-zA-Z0-9_.]+"? does not exist/i, // 42703 (insert/update)
  /column [a-zA-Z0-9_]+\.([a-zA-Z0-9_]+) does not exist/i, // 42703 (select)
  /column "?([a-zA-Z0-9_]+)"? does not exist/i,
];

export function extractMissingColumn(err?: SchemaErrorLike | null): string | null {
  if (!err) return null;
  const text = `${err.code || ""} ${err.message || ""} ${err.details || ""} ${err.hint || ""}`;
  if (!/42703|PGRST204|does not exist|schema cache/i.test(text)) return null;
  for (const re of MISSING_COLUMN_PATTERNS) {
    const m = text.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

export type PreserveMap<P> = Record<
  string,
  (payload: P, value: unknown, strippedColumns: ReadonlySet<string>) => void
>;

async function invokeWithSchemaErrorCapture<P, R extends { error?: SchemaErrorLike | null }>(
  run: (payload: P) => PromiseLike<R>,
  payload: P,
): Promise<R> {
  try {
    return await run(payload);
  } catch (thrown: any) {
    const candidate: SchemaErrorLike = {
      code: thrown?.code ?? null,
      message: typeof thrown?.message === "string" ? thrown.message : String(thrown ?? ""),
      details: typeof thrown?.details === "string" ? thrown.details : null,
      hint: typeof thrown?.hint === "string" ? thrown.hint : null,
    };
    if (extractMissingColumn(candidate)) {
      return { data: null, error: candidate } as unknown as R;
    }
    throw thrown;
  }
}

export async function writeWithMissingColumnFallback<P extends Record<string, any>, R extends { error?: SchemaErrorLike | null }>(
  initialPayload: P,
  run: (payload: P) => PromiseLike<R>,
  opts?: {
    maxRetries?: number;
    preserve?: PreserveMap<P>;
    onStrip?: (column: string) => void;
  },
): Promise<{ result: R; payload: P; stripped: string[] }> {
  const maxRetries = opts?.maxRetries ?? 32;
  const stripped: string[] = [];
  const strippedSet = new Set<string>();
  let payload: P = { ...initialPayload };
  let result = await invokeWithSchemaErrorCapture(run, payload);
  for (let i = 0; i < maxRetries; i++) {
    const col = extractMissingColumn(result?.error);
    if (!col || !(col in payload) || strippedSet.has(col)) break;
    const value = payload[col];
    payload = { ...payload };
    delete payload[col];
    stripped.push(col);
    strippedSet.add(col);
    opts?.preserve?.[col]?.(payload, value, strippedSet);
    // Guardrail: preserve jamais pode re-injetar uma coluna que ja falhou por ausencia no schema.
    for (const alreadyStripped of strippedSet) {
      if (alreadyStripped in payload) {
        delete payload[alreadyStripped];
      }
    }
    opts?.onStrip?.(col);
    result = await invokeWithSchemaErrorCapture(run, payload);
  }
  return { result, payload, stripped };
}
