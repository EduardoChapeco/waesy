/**
 * ocr-payload-sanitizer.ts — Higienização defensiva anti-null, fusão híbrida de payloads
 * e formatação humana de erros para todos os motores OCR/Visão da plataforma Waesy.
 */

import { z } from "zod";

const NULL_SENTINEL_STRINGS = new Set([
  "null",
  "undefined",
  "n/a",
  "na",
  "none",
  "nil",
  "nan",
]);

const PLACEHOLDER_STR_REGEX =
  /^(?:n[ãa]o\s+especificad[oa]|n[ãa]o\s+informad[oa]|n[ãa]o\s+consta|n[ãa]o\s+identificad[oa]|hotel\s+a\s+definir|destino\s+a\s+definir|a\s+definir|sem\s+informa[çc][ãa]o)$/i;

/**
 * Converte recursivamente `null`, strings sentinela ("null", "undefined", "N/A") e
 * valores `NaN` em `undefined` dentro de objetos vindos de LLMs/OCR, evitando
 * quebras de Zod (`Expected string, received null`) sem destruir zeros, booleans ou textos válidos.
 */
export function sanitizeOcrPayloadDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return undefined as unknown as T;
  }

  if (typeof value === "number") {
    return (Number.isFinite(value) ? value : undefined) as unknown as T;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || NULL_SENTINEL_STRINGS.has(trimmed.toLowerCase())) {
      return undefined as unknown as T;
    }
    return trimmed as unknown as T;
  }

  if (Array.isArray(value)) {
    const cleaned = value
      .map((item) => sanitizeOcrPayloadDeep(item))
      .filter((item) => {
        if (item === undefined || item === null) return false;
        if (typeof item === "object" && !Array.isArray(item) && Object.keys(item).length === 0) {
          return false;
        }
        return true;
      });
    return cleaned as unknown as T;
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
      const cleanedVal = sanitizeOcrPayloadDeep(rawVal);
      if (cleanedVal !== undefined) {
        out[key] = cleanedVal;
      }
    }
    return out as T;
  }

  return value;
}

export function isPlaceholderOcrString(val: unknown): boolean {
  return typeof val === "string" && PLACEHOLDER_STR_REGEX.test(val.trim());
}

export const OCR_PLACEHOLDER_CODES = new Set([
  "ABC123",
  "HTL-9988",
  "TRF-123",
  "LA3042",
  "SWBDQT",
]);

/**
 * Remove códigos placeholder conhecidos (ex: "ABC123") exceto quando presentes literalmente no texto original.
 */
export function sanitizePlaceholderCode(
  val?: string | null,
  sourceText?: string,
): string | undefined {
  if (!val || typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  if (
    OCR_PLACEHOLDER_CODES.has(upper) &&
    !(sourceText && sourceText.toUpperCase().includes(upper))
  ) {
    return undefined;
  }
  return trimmed;
}

/**
 * Mescla resultados de duas camadas do motor híbrido (ex: IA Texto + IA Visão)
 * preservando os campos mais completos e nunca sobrescrevendo dados reais com
 * placeholders, arrays vazios ou valores zerados.
 */
export function mergeHybridOcrPayloads(
  baseObj: Record<string, any> | null,
  incomingObj: Record<string, any> | null,
): Record<string, any> {
  if (!baseObj && !incomingObj) return {};
  if (!baseObj) return sanitizeOcrPayloadDeep(incomingObj || {});
  if (!incomingObj) return sanitizeOcrPayloadDeep(baseObj || {});

  const merged: Record<string, any> = { ...sanitizeOcrPayloadDeep(baseObj) };
  const cleanIncoming = sanitizeOcrPayloadDeep(incomingObj);

  for (const [key, val] of Object.entries(cleanIncoming)) {
    if (val === undefined || val === null || val === "" || isPlaceholderOcrString(val)) {
      continue;
    }

    if (Array.isArray(val)) {
      if (val.length === 0) continue;
      if (
        key === "hotels" &&
        val.every((h: any) => {
          const hotelLabel = h?.hotel_name || h?.name;
          return !hotelLabel || isPlaceholderOcrString(hotelLabel);
        })
      ) {
        continue;
      }
      if (
        (key === "flights" || key === "transfers" || key === "tours" || key === "passengers") &&
        Array.isArray(merged[key]) &&
        merged[key].length > 0
      ) {
        if (merged[key].length > val.length) {
          // Mescla campos dos itens recebidos nos itens existentes sem descartar registros
          merged[key] = merged[key].map((baseItem: any, idx: number) => {
            const match =
              key === "passengers" && baseItem?.name
                ? val.find(
                    (inc: any) =>
                      inc?.name &&
                      String(inc.name).trim().toLowerCase() ===
                        String(baseItem.name).trim().toLowerCase(),
                  )
                : val[idx];
            return match && typeof match === "object" && typeof baseItem === "object"
              ? mergeHybridOcrPayloads(baseItem, match)
              : baseItem;
          });
          continue;
        }
        if (merged[key].length === val.length) {
          merged[key] = val.map((incItem: any, idx: number) => {
            const baseItem = merged[key][idx];
            return baseItem && typeof baseItem === "object" && incItem && typeof incItem === "object"
              ? mergeHybridOcrPayloads(baseItem, incItem)
              : incItem;
          });
          continue;
        }
      }
      merged[key] = val;
      continue;
    }

    if (typeof val === "number" && val <= 0 && typeof merged[key] === "number" && merged[key] > 0) {
      continue;
    }

    if (
      typeof val === "object" &&
      !Array.isArray(val) &&
      typeof merged[key] === "object" &&
      merged[key] !== null &&
      !Array.isArray(merged[key])
    ) {
      merged[key] = mergeHybridOcrPayloads(merged[key], val);
      continue;
    }

    merged[key] = val;
  }

  return merged;
}

/**
 * Converte erros técnicos de OCR/Zod em mensagens claras em português para o usuário,
 * evitando vazamento de arrays JSON brutos de ZodError em toasts.
 */
export function formatUserFacingOcrError(err: unknown, fallbackMessage = "Erro no processamento do OCR do documento."): string {
  if (!err) return fallbackMessage;

  if (err instanceof z.ZodError) {
    const fields = err.issues
      .slice(0, 3)
      .map((issue) => issue.path.filter((p) => typeof p === "string").join("."))
      .filter(Boolean);
    const suffix = fields.length > 0 ? ` (${fields.join(", ")})` : "";
    return `O documento foi lido, mas alguns campos retornaram em formato inesperado${suffix}. Tente novamente ou use o modo Colar Texto.`;
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : typeof (err as any)?.message === "string"
          ? String((err as any).message)
          : "";

  const trimmed = rawMessage.trim();
  if (!trimmed) return fallbackMessage;

  // Detecta ZodError serializado como array JSON pelo transporte do Server Function
  if (trimmed.startsWith("[") && trimmed.includes('"code"') && trimmed.includes('"path"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const fields = parsed
          .slice(0, 3)
          .map((item: any) =>
            Array.isArray(item?.path)
              ? item.path.filter((p: unknown) => typeof p === "string").join(".")
              : "",
          )
          .filter(Boolean);
        const suffix = fields.length > 0 ? ` (${fields.join(", ")})` : "";
        return `Alguns campos extraídos do documento vieram em formato incompatível${suffix}. Tente reenviar o arquivo ou cole o texto.`;
      }
    } catch {
      // segue abaixo
    }
  }

  return trimmed;
}

// ─── Primitivos Zod Null-Safe para Payloads de IA/OCR ────────────────────────

export const ocrNullishString = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined) return undefined;
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    if (Array.isArray(val)) {
      const joined = val
        .map((item) => {
          if (typeof item === "string") return item.trim();
          if (typeof item === "number" || typeof item === "boolean") return String(item);
          return "";
        })
        .filter((s) => Boolean(s) && !NULL_SENTINEL_STRINGS.has(s.toLowerCase()))
        .join("\n");
      return joined || undefined;
    }
    if (typeof val === "string") {
      const t = val.trim();
      if (!t || NULL_SENTINEL_STRINGS.has(t.toLowerCase())) return undefined;
      return t;
    }
    return undefined;
  }, z.string().optional());

export const ocrNullishIntArray = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined) return undefined;
    const rawList = Array.isArray(val) ? val : [val];
    const nums = rawList
      .map((item) => {
        if (typeof item === "number" && Number.isFinite(item)) return Math.round(item);
        if (typeof item === "string") {
          const match = item.match(/-?\d+/);
          if (match) return Number.parseInt(match[0], 10);
        }
        return Number.NaN;
      })
      .filter((n) => Number.isFinite(n));
    return nums;
  }, z.array(z.number().int()).optional());

export const ocrNullishNumberRecord = () =>
  z.preprocess((val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
    const out: Record<string, number> = {};
    for (const [k, rawV] of Object.entries(val as Record<string, unknown>)) {
      if (typeof rawV === "number" && Number.isFinite(rawV)) {
        out[k] = rawV;
      } else if (typeof rawV === "string") {
        const low = rawV.trim().toLowerCase();
        if (low === "high" || low === "alta") out[k] = 0.95;
        else if (low === "medium" || low === "media" || low === "média") out[k] = 0.7;
        else if (low === "low" || low === "baixa") out[k] = 0.35;
        else {
          const parsed = Number(low.replace(",", "."));
          if (Number.isFinite(parsed)) out[k] = parsed;
        }
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }, z.record(z.string(), z.number()).optional());

export const ocrNullishInt = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined || val === "") return undefined;
    if (typeof val === "string" && NULL_SENTINEL_STRINGS.has(val.trim().toLowerCase())) {
      return undefined;
    }
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n) : undefined;
  }, z.number().int().optional());

export const ocrNullishNumber = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined || val === "") return undefined;
    if (typeof val === "string") {
      const cleaned = val.trim();
      if (!cleaned || NULL_SENTINEL_STRINGS.has(cleaned.toLowerCase())) return undefined;
      const n = Number(cleaned.replace(",", "."));
      return Number.isFinite(n) ? n : undefined;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n : undefined;
  }, z.number().optional());

export const ocrNullishBoolean = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined || val === "") return undefined;
    if (typeof val === "boolean") return val;
    if (typeof val === "string") {
      const low = val.trim().toLowerCase();
      if (low === "true" || low === "sim" || low === "yes" || low === "1") return true;
      if (low === "false" || low === "nao" || low === "não" || low === "no" || low === "0") return false;
    }
    return undefined;
  }, z.boolean().optional());

export const ocrNullishStringArray = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined) return undefined;
    if (typeof val === "string") {
      const t = val.trim();
      return t && !NULL_SENTINEL_STRINGS.has(t.toLowerCase()) ? [t] : undefined;
    }
    if (!Array.isArray(val)) return undefined;
    const filtered = val
      .map((item) => (typeof item === "string" ? item.trim() : item != null ? String(item).trim() : ""))
      .filter((s) => s.length > 0 && !NULL_SENTINEL_STRINGS.has(s.toLowerCase()));
    return filtered;
  }, z.array(z.string()).optional());
