/**
 * Resolve um nome humano para saudar/registrar o cliente.
 * Rejeita telefones, LIDs, rotulos sinteticos ("Contato Meta #1234", "WhatsApp ...", "Cliente").
 */
const SYNTHETIC_LABEL = /^(contato meta|contato whatsapp|grupo whatsapp|whatsapp\s|cliente$|lead$|visitante)/i;

export function isUsableContactName(name?: string | null): boolean {
  const trimmed = String(name || "").trim();
  if (trimmed.length < 2) return false;
  if (SYNTHETIC_LABEL.test(trimmed)) return false;
  if (/@/.test(trimmed)) return false;
  const withoutPhoneChars = trimmed.replace(/[\d+\s().-]/g, "");
  if (withoutPhoneChars.length === 0) return false;
  return /\p{L}/u.test(trimmed);
}

export function resolveContactDisplayName(...candidates: Array<string | null | undefined>): string | null {
  for (const c of candidates) {
    if (isUsableContactName(c)) return String(c).trim().replace(/\s+/g, " ");
  }
  return null;
}

export function resolveContactFirstName(...candidates: Array<string | null | undefined>): string | null {
  const full = resolveContactDisplayName(...candidates);
  if (!full) return null;
  const first = full.split(" ")[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : null;
}
