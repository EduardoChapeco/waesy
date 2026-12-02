/**
 * Utilitários puros de sanitização para impedir que textos brutos importados
 * (conversas de WhatsApp, Markdown longo ou dumps de cotação) vazem para
 * campos estruturados visíveis no formulário e nos cards do Kanban.
 */

const WHATSAPP_BRACKET_TIMESTAMP_RE =
  /\[\d{1,2}:\d{2}(?::\d{2})?,?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\]/;

const WHATSAPP_PREFIX_WITH_SENDER_RE =
  /\[\d{1,2}:\d{2}(?::\d{2})?,?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\]\s*[^:\n]{1,60}:\s*/g;

const WHATSAPP_TIMESTAMP_GLOBAL_RE =
  /\[\d{1,2}:\d{2}(?::\d{2})?,?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\]\s*/g;

const GREETING_NOISE_RE = /^(?:ol[aá]|oi|bom dia|boa tarde|boa noite|tudo bem|quero saber)\b/i;

export function looksLikeRawImportedTranscript(value?: string | null): boolean {
  const text = String(value || "").trim();
  if (!text) return false;

  if (WHATSAPP_BRACKET_TIMESTAMP_RE.test(text)) {
    return true;
  }

  if (/[\r\n]/.test(text) && text.length > 90) {
    return true;
  }

  if (
    text.length > 110 &&
    /(?:Produto\s+Utiliza[çc][ãa]o\s+Tarifa|Impostos\s+e\s+taxas|Valor\s+Total|\bBRL\s+[\d.,]+|\bR\$\s*[\d.,]+)/i.test(
      text,
    )
  ) {
    return true;
  }

  const timeCount = (text.match(/\b\d{1,2}:\d{2}\b/g) || []).length;
  if (timeCount >= 2 && text.length > 80) {
    return true;
  }

  const colonCount = (text.match(/:/g) || []).length;
  if (colonCount >= 3 && text.length > 120) {
    return true;
  }

  return text.length > 160;
}

export function stripWhatsAppMessageHeaders(rawText: string): string {
  return String(rawText || "")
    .replace(WHATSAPP_PREFIX_WITH_SENDER_RE, " ")
    .replace(WHATSAPP_TIMESTAMP_GLOBAL_RE, " ");
}

export function sanitizeExtractedPersonName(raw?: string | null): string | null {
  const cleaned = String(raw || "")
    .replace(/[*_`#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2 || cleaned.length > 80) return null;
  if (looksLikeRawImportedTranscript(cleaned)) return null;
  if (/[\[\]{}\n\r?@]|https?:\/\/|\b(?:R\$|BRL)\b|\d{1,2}:\d{2}/i.test(cleaned)) return null;
  if (GREETING_NOISE_RE.test(cleaned)) return null;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 7) return null;
  return cleaned;
}

export function sanitizeExtractedDestinationFragment(raw?: string | null): string | null {
  const cleaned = String(raw || "")
    .replace(/[*_`#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 2 || cleaned.length > 60) return null;
  if (looksLikeRawImportedTranscript(cleaned)) return null;
  if (/[\[\]{}\n\r?@]|\b(?:R\$|BRL)\b|\d{1,2}:\d{2}/i.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeConcisePeriodLabel(raw?: string | null): string | null {
  const cleaned = String(raw || "").replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length > 60) return null;
  if (looksLikeRawImportedTranscript(cleaned)) return null;
  if (/[\[\]\n\r]|\b(?:R\$|BRL)\b|\d{1,2}:\d{2}/i.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeKanbanLeadTitle(rawName?: string | null, phone?: string | null): string {
  const trimmed = String(rawName || "").trim();
  const cleanPhone = String(phone || "").trim();
  if (!trimmed) return cleanPhone || "Contato sem nome";
  if (looksLikeRawImportedTranscript(trimmed)) {
    return cleanPhone || "Contato importado";
  }
  if (trimmed.length > 90) {
    return `${trimmed.slice(0, 87).trim()}...`;
  }
  return trimmed;
}

export function sanitizeKanbanLeadDestination(
  rawDest?: string | null,
  destinationTags?: Array<{ label?: string | null } | null> | null,
): string {
  const trimmed = String(rawDest || "").trim();
  if (trimmed && !looksLikeRawImportedTranscript(trimmed) && trimmed.length <= 120) {
    return trimmed;
  }
  if (Array.isArray(destinationTags) && destinationTags.length > 0) {
    const cleanLabels = destinationTags
      .map((t) => sanitizeExtractedDestinationFragment(t?.label))
      .filter((v): v is string => Boolean(v));
    if (cleanLabels.length > 0) {
      return cleanLabels.slice(0, 3).join(", ");
    }
  }
  return "Destino a definir";
}

export function sanitizeKanbanPeriodLabel(rawPeriod?: string | null): string | null {
  return sanitizeConcisePeriodLabel(rawPeriod);
}
