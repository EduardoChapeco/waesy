/**
 * email-thread-normalizer.ts — Quote Stripping, Threading RFC 5322 & AI Digest Ultra-Compacto
 * Reduz o consumo de tokens em ~85% ao armazenar apenas o delta da mensagem + digest estruturado.
 */

import { extractCorrelationTokensFromText } from "./email-correlation";

export interface EmailAiDigest {
  oneLine: string;
  intent: "quote_request" | "support" | "payment" | "booking_update" | "marketing" | "security_alert" | "general";
  entities: {
    pnr: string | null;
    ticketCode: string | null;
    amounts: string[];
    dates: string[];
    emails: string[];
  };
  actionRequired: boolean;
  tokenEstimate: number;
}

/**
 * Remove citações de respostas anteriores ("Em ... escreveu:", "On ... wrote:", linhas ">", assinaturas "-- ")
 * preservando apenas o novo conteúdo da mensagem para leitura rápida da IA e WebMCP.
 */
export function stripQuotedEmailReplies(rawText: string | null | undefined): string {
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  const lines = text.split("\n");
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Common reply headers (PT-BR & EN)
    if (
      /^(Em|On)\s+.{6,80}\s+(escreveu|wrote):$/i.test(trimmed) ||
      /^-{2,}\s*(Forwarded message|Mensagem encaminhada|Original Message|Mensagem original)\s*-{2,}$/i.test(trimmed) ||
      /^De:\s+.+@.+$/i.test(trimmed) && kept.length > 0
    ) {
      break;
    }
    if (trimmed === "--") {
      break;
    }
    if (trimmed.startsWith(">")) {
      continue;
    }
    kept.push(line);
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() || text.slice(0, 600);
}

/**
 * Gera um Digest JSON compacto (~50-80 tokens) sem custo de LLM para leitura rápida via WebMCP/MCP.
 */
export function buildAiEmailDigest(params: {
  subject: string;
  bodyDeltaText: string;
  aiSummary?: string | null;
  aiCategory?: string | null;
}): EmailAiDigest {
  const combined = `${params.subject}\n${params.bodyDeltaText}`;
  const tokens = extractCorrelationTokensFromText(combined);

  const amounts = Array.from(
    new Set(combined.match(/(?:R\$|USD|EUR)\s?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?/gi) || []),
  ).slice(0, 4);

  const dates = Array.from(
    new Set(combined.match(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g) || []),
  ).slice(0, 4);

  const emails = Array.from(
    new Set(combined.match(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi) || []),
  ).slice(0, 4);

  let intent: EmailAiDigest["intent"] = "general";
  const lower = combined.toLowerCase();
  if (/boleto|pix|fatura|pagamento|comprovante|reembolso/.test(lower)) intent = "payment";
  else if (/cotação|orçamento|preço|tarifa|proposta|pacote/.test(lower)) intent = "quote_request";
  else if (/embarque|voucher|check-in|voo|reserva|pnr/.test(lower)) intent = "booking_update";
  else if (/erro|problema|ajuda|suporte|cancelamento|urgente/.test(lower)) intent = "support";
  else if (params.aiCategory === "ads" || /descadastro|unsubscribe|promoção|oferta/.test(lower)) intent = "marketing";

  const oneLine =
    (params.aiSummary || "").trim() ||
    `${params.subject}: ${params.bodyDeltaText.replace(/\s+/g, " ").trim()}`.slice(0, 140);

  return {
    oneLine,
    intent,
    entities: {
      pnr: tokens.pnrLocator,
      ticketCode: tokens.ticketCode,
      amounts,
      dates,
      emails,
    },
    actionRequired: intent !== "marketing",
    tokenEstimate: Math.ceil((oneLine.length + params.bodyDeltaText.length) / 4),
  };
}

export function normalizeMessageIdHeader(raw: string | null | undefined): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  return s.replace(/^<|>$/g, "").trim() || null;
}

export function parseReferencesHeader(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/);
  return Array.from(
    new Set(
      items
        .map((x) => normalizeMessageIdHeader(x))
        .filter((x): x is string => Boolean(x)),
    ),
  ).slice(0, 20);
}
