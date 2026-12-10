/**
 * Sanitiza caminhos de retorno OAuth relativos ao domínio, bloqueando Open Redirect.
 */

export function sanitizeReturnToPath(
  raw: unknown,
  fallback = "/workspace/marketing/anuncios",
): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("://")
  ) {
    return fallback;
  }
  return trimmed;
}
