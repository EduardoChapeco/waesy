import { computeDeterministicShortCode } from "@/lib/entity-trace-hash";

export type EmailFolder = "inbox" | "sent" | "drafts" | "archive" | "spam" | "trash";

export type EmailAiCategory =
  | "urgent"
  | "support"
  | "commercial"
  | "financial"
  | "ads"
  | "spam"
  | "general";

export type EmailAiUrgency = "low" | "normal" | "high" | "critical";

export interface EmailCorrelationTokens {
  emailHash: string | null;
  ticketCode: string | null;
  ticketShortId: string | null;
  chatThreadShortId: string | null;
  customerShortId: string | null;
  pnrLocator: string | null;
  operatorPackageId: string | null;
}

export const EMAIL_AI_CATEGORY_META: Record<
  EmailAiCategory,
  { label: string; shortLabel: string; badgeClass: string; description: string }
> = {
  urgent: {
    label: "Demanda Urgente",
    shortLabel: "Urgente",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
    description: "Requer ação imediata da operação ou atendimento crítico.",
  },
  support: {
    label: "Suporte & Operadoras",
    shortLabel: "Suporte",
    badgeClass: "bg-info/15 text-info border-info/30",
    description: "Tratativas com clientes, operadoras, cia aérea ou tickets.",
  },
  commercial: {
    label: "Comercial & Vendas",
    shortLabel: "Comercial",
    badgeClass: "bg-primary/15 text-primary border-primary/30",
    description: "Cotações, propostas, novos leads e parcerias.",
  },
  financial: {
    label: "Financeiro & Boletos",
    shortLabel: "Financeiro",
    badgeClass: "bg-warning/15 text-warning-strong border-warning/30",
    description: "Faturas, reembolsos, comprovantes e cobranças.",
  },
  ads: {
    label: "Anúncios & Newsletters",
    shortLabel: "Anúncios",
    badgeClass: "bg-muted text-muted-foreground border-border",
    description: "Campanhas promocionais, marketing e informativos.",
  },
  spam: {
    label: "Spam & Irrelevante",
    shortLabel: "Spam",
    badgeClass: "bg-muted text-muted-foreground border-border",
    description: "Mensagens suspeitas, automáticas ou não solicitadas.",
  },
  general: {
    label: "Geral",
    shortLabel: "Geral",
    badgeClass: "bg-secondary text-secondary-foreground border-border",
    description: "Comunicações operacionais gerais.",
  },
};

export const EMAIL_URGENCY_META: Record<
  EmailAiUrgency,
  { label: string; badgeClass: string }
> = {
  critical: {
    label: "Crítica",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
  },
  high: {
    label: "Alta",
    badgeClass: "bg-warning/15 text-warning-strong border-warning/30",
  },
  normal: {
    label: "Normal",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
  low: {
    label: "Baixa",
    badgeClass: "bg-muted/60 text-muted-foreground border-border/70",
  },
};

export function generateEmailTraceHash(seed?: string | null): string {
  const effectiveSeed = String(seed || "").trim() || `${Date.now()}-${Math.random()}`;
  return `#EML-${computeDeterministicShortCode(effectiveSeed)}`;
}

/**
 * Extrai tokens de rastreabilidade de assunto, corpo ou headers de e-mail
 * para correlação automática entre E-mail, Ticket, Cliente e WhatsApp.
 */
export function extractCorrelationTokensFromText(input: string): EmailCorrelationTokens {
  const text = String(input || "");
  const emlMatch = text.match(/#EML-([A-Z0-9]{4,10})\b/i);
  const ticketProtocolMatch = text.match(/#TK-(?:\d{4}-)?([A-Z0-9]{3,10})\b/i);
  const tktBracketMatch = text.match(/\[TKT:([A-Z0-9-]{4,16})\]/i);
  const trdMatch = text.match(/\[TRD:([A-Z0-9-]{4,16})\]/i);
  const cidMatch = text.match(/\[CID:([A-Z0-9-]{4,16})\]/i);
  const pnrMatch = text.match(/(?:\[PNR:|#PNR-|\bPNR[:\s]+)([A-Z0-9]{5,8})\b/i);
  const pkgMatch = text.match(/\[PKG:([A-Z0-9_-]{2,24})\]/i);

  return {
    emailHash: emlMatch ? `#EML-${emlMatch[1].toUpperCase()}` : null,
    ticketCode: ticketProtocolMatch ? ticketProtocolMatch[0].toUpperCase() : null,
    ticketShortId: tktBracketMatch ? tktBracketMatch[1].toUpperCase() : null,
    chatThreadShortId: trdMatch ? trdMatch[1].toUpperCase() : null,
    customerShortId: cidMatch ? cidMatch[1].toUpperCase() : null,
    pnrLocator: pnrMatch ? pnrMatch[1].toUpperCase() : null,
    operatorPackageId: pkgMatch ? pkgMatch[1].toUpperCase() : null,
  };
}

export function buildTrackedEmailSubject(params: {
  subject: string;
  emailHash?: string | null;
  ticketCode?: string | null;
  chatThreadId?: string | null;
  customerId?: string | null;
  pnrLocator?: string | null;
}): string {
  const base = String(params.subject || "").trim() || "Sem assunto";
  const tokens: string[] = [];

  if (params.emailHash && !base.toUpperCase().includes(params.emailHash.toUpperCase())) {
    tokens.push(`[${params.emailHash.toUpperCase()}]`);
  }
  if (params.ticketCode && !base.toUpperCase().includes(params.ticketCode.toUpperCase())) {
    tokens.push(`[${params.ticketCode.toUpperCase()}]`);
  }
  if (params.chatThreadId) {
    const shortTrd = params.chatThreadId.slice(0, 8).toUpperCase();
    if (!base.toUpperCase().includes(`[TRD:${shortTrd}]`)) {
      tokens.push(`[TRD:${shortTrd}]`);
    }
  }
  if (params.customerId) {
    const shortCid = params.customerId.slice(0, 8).toUpperCase();
    if (!base.toUpperCase().includes(`[CID:${shortCid}]`)) {
      tokens.push(`[CID:${shortCid}]`);
    }
  }
  if (params.pnrLocator && params.pnrLocator.trim()) {
    const cleanPnr = params.pnrLocator.trim().toUpperCase();
    if (!base.toUpperCase().includes(`[PNR:${cleanPnr}]`)) {
      tokens.push(`[PNR:${cleanPnr}]`);
    }
  }

  return tokens.length > 0 ? `${base} ${tokens.join(" ")}` : base;
}

export function stripCorrelationTokensFromSubject(subject: string): string {
  return String(subject || "")
    .replace(/\s*\[(?:#EML-[A-Z0-9]+|#TK-[A-Z0-9-]+|TRD:[A-Z0-9-]+|CID:[A-Z0-9-]+|TKT:[A-Z0-9-]+|PNR:[A-Z0-9]+|PKG:[A-Z0-9_-]+)\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function renderEmailTemplateVariables(
  template: string,
  vars: Record<string, string | null | undefined>,
): string {
  let out = String(template || "");
  for (const [key, val] of Object.entries(vars)) {
    const safeVal = String(val ?? "").trim();
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\{\\{\\s*${escapedKey}\\s*\\}\\}|\\{\\s*${escapedKey}\\s*\\}`, "gi"), safeVal);
  }
  return out;
}
