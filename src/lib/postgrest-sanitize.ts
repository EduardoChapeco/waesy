/**
 * Sanitizes untrusted user input before interpolating into PostgREST `.or(...)` filter strings.
 * Strips filter-syntax metacharacters (commas, parentheses, wildcards, quotes, backslashes).
 */
export function sanitizePostgrestFilterValue(raw: unknown, maxLength = 120): string {
  if (raw === null || raw === undefined) return "";
  return String(raw)
    .replace(/[,()\\'"`*%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}
