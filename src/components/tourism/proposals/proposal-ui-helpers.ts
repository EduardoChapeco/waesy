/**
 * proposal-ui-helpers.ts — Formatting, status metadata, visibility badges,
 * and shared UI helpers for Travel Proposals workspace views.
 */

import type { TravelProposalDTO } from "@/services/travel-proposal.functions";
import type { ProposalVisibilityMode } from "@/lib/tourism/proposal-security";
import { formatMoney } from "@/lib/money";

export interface ProposalStatusMeta {
  label: string;
  badgeVariant: "default" | "secondary" | "outline" | "destructive";
  badgeClassName: string;
}

export interface ProposalApprovalProvenanceMeta {
  isApproved: boolean;
  source: "public_link" | "staff_admin_direct" | "legacy_unknown" | null;
  isClientVerified: boolean;
  isConverted: boolean;
  shortLabel: string;
  actorLabel: string | null;
  reasonLabel: string | null;
  acceptedAtLabel: string | null;
  paymentLabel: string | null;
  summaryLine: string | null;
}

export interface ProposalVisibilityMeta {
  label: string;
  shortLabel: string;
  description: string;
  toneClassName: string;
}

const STATUS_META_MAP: Record<string, ProposalStatusMeta> = {
  draft: {
    label: "Rascunho",
    badgeVariant: "secondary",
    badgeClassName: "bg-muted text-muted-foreground border-border/60",
  },
  sent: {
    label: "Publicada",
    badgeVariant: "outline",
    badgeClassName: "bg-primary/10 text-primary border-primary/30",
  },
  approved: {
    label: "Aprovada",
    badgeVariant: "outline",
    badgeClassName: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  rejected: {
    label: "Recusada",
    badgeVariant: "outline",
    badgeClassName: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  expired: {
    label: "Arquivada",
    badgeVariant: "outline",
    badgeClassName: "bg-muted text-muted-foreground border-border",
  },
};

const VISIBILITY_META_MAP: Record<ProposalVisibilityMode, ProposalVisibilityMeta> = {
  public: {
    label: "Pública",
    shortLabel: "Pública",
    description: "Acessível por link público para o passageiro",
    toneClassName: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  link_only: {
    label: "Somente Link",
    shortLabel: "Link",
    description: "Acessível apenas para quem possui o link direto",
    toneClassName: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30",
  },
  password: {
    label: "Só com Senha",
    shortLabel: "Senha",
    description: "Exige PIN de desbloqueio antes de exibir os dados",
    toneClassName: "bg-warning/10 text-warning-strong border-warning/30",
  },
  private: {
    label: "Privada",
    shortLabel: "Privada",
    description: "Bloqueada externamente; visível somente para a agência",
    toneClassName: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
};

export function getProposalStatusMeta(proposal: TravelProposalDTO): ProposalStatusMeta {
  if (proposal.is_hidden) {
    return {
      label: "Oculta",
      badgeVariant: "outline",
      badgeClassName: "bg-muted text-muted-foreground border-border",
    };
  }
  if (proposal.status === "approved") {
    const source = proposal.acceptance_source || proposal.acceptance_summary?.source || null;
    if (source === "public_link") {
      return {
        label: "Aceita pelo Cliente",
        badgeVariant: "outline",
        badgeClassName: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      };
    }
    if (source === "staff_admin_direct") {
      return {
        label: "Autorizada pela Agência",
        badgeVariant: "outline",
        badgeClassName: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30",
      };
    }
    return {
      label: "Aprovada (Legado)",
      badgeVariant: "outline",
      badgeClassName: "bg-warning/10 text-warning-strong border-warning/30",
    };
  }
  return STATUS_META_MAP[proposal.status] || STATUS_META_MAP.draft;
}

const APPROVAL_REASON_LABELS: Record<string, string> = {
  staff_direct_trip_conversion: "Conversão direta em viagem",
  staff_direct_contract_emission: "Emissão direta de contrato",
  staff_direct_tabular_contract_emission: "Emissão de contrato personalizado",
  staff_admin_direct_issuance: "Autorização interna da equipe",
};

const PAYMENT_PREFERENCE_LABELS: Record<string, string> = {
  pix: "Pix",
  cartao_operadora: "Cartão (Operadora)",
  gateway_online: "Pagamento Online",
  financiamento_bancario: "Financiamento",
  faturado_agencia: "Faturado Agência",
};

export function formatProposalShortDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getProposalApprovalProvenance(
  proposal: TravelProposalDTO,
): ProposalApprovalProvenanceMeta {
  const isApproved =
    proposal.status === "approved" || proposal.acceptance_status === "accepted";
  const isConverted = Boolean(proposal.converted_trip_id);
  if (!isApproved) {
    return {
      isApproved: false,
      source: null,
      isClientVerified: false,
      isConverted,
      shortLabel: "",
      actorLabel: null,
      reasonLabel: null,
      acceptedAtLabel: null,
      paymentLabel: null,
      summaryLine: null,
    };
  }

  const summary = proposal.acceptance_summary;
  const source = proposal.acceptance_source || summary?.source || "legacy_unknown";
  const isClientVerified = source === "public_link";
  const acceptedAtLabel = formatProposalShortDateTime(
    summary?.accepted_at || proposal.approved_at || null,
  );
  const actorName = summary?.actor_name?.trim() || null;

  const rawReason = summary?.reason || null;
  const reasonLabel = rawReason
    ? APPROVAL_REASON_LABELS[rawReason] || rawReason
    : source === "public_link"
      ? "Aceite digital pelo link público"
      : source === "staff_admin_direct"
        ? "Autorização interna da agência"
        : "Sem comprovante de aceite digital";

  let paymentLabel: string | null = null;
  if (summary?.payment_preference) {
    const base = PAYMENT_PREFERENCE_LABELS[summary.payment_preference] || summary.payment_preference;
    paymentLabel =
      summary.payment_installments && summary.payment_installments > 1
        ? `${base} (${summary.payment_installments}x)`
        : base;
  }

  if (source === "public_link") {
    const actorLabel = actorName || proposal.client_name || "Cliente";
    const parts = [`Por ${actorLabel}`];
    if (acceptedAtLabel) parts.push(acceptedAtLabel);
    if (paymentLabel) parts.push(paymentLabel);
    return {
      isApproved: true,
      source,
      isClientVerified: true,
      isConverted,
      shortLabel: "Aceite real do cliente",
      actorLabel,
      reasonLabel,
      acceptedAtLabel,
      paymentLabel,
      summaryLine: parts.join(" · "),
    };
  }

  if (source === "staff_admin_direct") {
    const actorLabel = actorName || "Equipe da Agência";
    const parts = [`Por ${actorLabel}`];
    if (acceptedAtLabel) parts.push(acceptedAtLabel);
    return {
      isApproved: true,
      source,
      isClientVerified: false,
      isConverted,
      shortLabel: "Autorizada internamente",
      actorLabel,
      reasonLabel,
      acceptedAtLabel,
      paymentLabel,
      summaryLine: parts.join(" · "),
    };
  }

  return {
    isApproved: true,
    source: "legacy_unknown",
    isClientVerified: false,
    isConverted,
    shortLabel: "Sem registro de aceite digital",
    actorLabel: null,
    reasonLabel,
    acceptedAtLabel,
    paymentLabel: null,
    summaryLine: acceptedAtLabel
      ? `Sem aceite digital · ${acceptedAtLabel}`
      : "Sem registro de aceite digital",
  };
}

/**
 * Retorna true SOMENTE para propostas com aceite REAL do cliente pelo link público
 * que ainda NÃO foram convertidas em viagem ativa.
 */
export function isProposalPendingClientReview(proposal: TravelProposalDTO): boolean {
  if (proposal.is_hidden) return false;
  if (proposal.converted_trip_id) return false;
  const isApproved =
    proposal.status === "approved" || proposal.acceptance_status === "accepted";
  if (!isApproved) return false;
  const source = proposal.acceptance_source || proposal.acceptance_summary?.source || null;
  return source === "public_link";
}

export function getProposalVisibilityMeta(proposal: TravelProposalDTO): ProposalVisibilityMeta {
  const mode: ProposalVisibilityMode = proposal.visibility_mode || (proposal.has_access_pin ? "password" : "public");
  return VISIBILITY_META_MAP[mode] || VISIBILITY_META_MAP.public;
}

export function formatProposalShortDate(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  const parsed = Date.parse(isoOrDate);
  if (!Number.isFinite(parsed)) return isoOrDate;
  return new Date(parsed).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
  });
}

export function formatProposalDateRange(start?: string | null, end?: string | null): string {
  const s = formatProposalShortDate(start);
  const e = formatProposalShortDate(end);
  if (s && e) return `${s} - ${e}`;
  if (s) return `Ida ${s}`;
  if (e) return `Retorno ${e}`;
  return "Datas a combinar";
}

export function formatProposalPaxSummary(adults?: number | null, children?: number | null): string {
  const ad = Math.max(0, Number(adults || 0));
  const ch = Math.max(0, Number(children || 0));
  if (ad === 0 && ch === 0) return "Pax a definir";
  const parts: string[] = [];
  if (ad > 0) parts.push(`${ad} ${ad === 1 ? "adulto" : "adultos"}`);
  if (ch > 0) parts.push(`${ch} ${ch === 1 ? "criança" : "crianças"}`);
  return parts.join(", ");
}

export function formatProposalTotalAndRange(proposal: TravelProposalDTO): {
  primaryPrice: string;
  optionsHint: string | null;
} {
  const baseCents = proposal.pricing?.total_price_cents || proposal.pricing?.total_cents || 0;
  const options = Array.isArray(proposal.options) ? proposal.options : [];
  if (options.length <= 1) {
    return {
      primaryPrice: formatMoney(baseCents),
      optionsHint: options.length === 1 ? "1 opção" : null,
    };
  }

  const values = options
    .map((opt) => Number(opt?.pricing?.total_price_cents ?? opt?.pricing?.total_cents ?? 0))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (values.length === 0) {
    return {
      primaryPrice: formatMoney(baseCents),
      optionsHint: `${options.length} opções`,
    };
  }
  const minCents = Math.min(...values);
  const maxCents = Math.max(...values);
  return {
    primaryPrice: formatMoney(baseCents > 0 ? baseCents : minCents),
    optionsHint:
      minCents !== maxCents
        ? `${options.length} opções (${formatMoney(minCents)} a ${formatMoney(maxCents)})`
        : `${options.length} opções`,
  };
}

export function getProposalValidityLabel(proposal: TravelProposalDTO): {
  label: string;
  isExpired: boolean;
} {
  if (!proposal.valid_until) {
    return { label: "Sem validade", isExpired: false };
  }
  const ts = Date.parse(proposal.valid_until);
  if (!Number.isFinite(ts)) return { label: "Sem validade", isExpired: false };
  const now = Date.now();
  const formatted = new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  if (ts <= now) {
    return { label: `Expirou ${formatted}`, isExpired: true };
  }
  return { label: `Válida até ${formatted}`, isExpired: false };
}

export function buildWhatsappProposalShareUrl(proposal: TravelProposalDTO, originUrl: string): string {
  const digits = (proposal.client_whatsapp || "").replace(/\D/g, "");
  const cleanPhone = digits ? (digits.startsWith("55") ? digits : `55${digits}`) : "";
  const publicUrl = `${originUrl}/proposta/${proposal.public_token}`;
  const priceText = formatProposalTotalAndRange(proposal).primaryPrice;
  const text = encodeURIComponent(
    `Olá ${proposal.client_name || ""}! Preparamos a proposta "${proposal.title}" (${proposal.destination_city || "seu roteiro"}) — ${priceText}.\n\nAcesse pelo link:\n${publicUrl}`,
  );
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export interface ProposalHotelSummaryStatus {
  label: string;
  isIncomplete: boolean;
  toneClassName: string;
  hasNamedHotel: boolean;
}

export function formatProposalHotelDateRange(
  checkinDate?: string | null,
  checkoutDate?: string | null,
): string | null {
  const formatBr = (raw?: string | null) => {
    const clean = (raw || "").trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return "";
    return clean.split("-").reverse().join("/");
  };
  const ci = formatBr(checkinDate);
  const co = formatBr(checkoutDate);
  if (ci && co) return `${ci} a ${co}`;
  if (ci) return `Check-in ${ci}`;
  if (co) return `Check-out ${co}`;
  return null;
}

export function resolveProposalHotelSummaryStatus(
  hotels: Array<{
    hotel_name?: string | null;
    checkin_date?: string | null;
    checkout_date?: string | null;
  }>,
  fallbackCheckin?: string | null,
  fallbackCheckout?: string | null,
): ProposalHotelSummaryStatus {
  const namedHotels = hotels.filter((h) => Boolean((h?.hotel_name || "").trim()));
  if (namedHotels.length === 0) {
    return {
      label: "Pendente",
      isIncomplete: true,
      toneClassName: "text-warning-strong",
      hasNamedHotel: false,
    };
  }
  const hasMissingDates = namedHotels.some((h) => {
    const hasCheckin = Boolean((h.checkin_date || fallbackCheckin || "").trim());
    const hasCheckout = Boolean((h.checkout_date || fallbackCheckout || "").trim());
    return !hasCheckin || !hasCheckout;
  });
  if (hasMissingDates) {
    return {
      label: "Incompleta",
      isIncomplete: true,
      toneClassName: "text-warning-strong",
      hasNamedHotel: true,
    };
  }
  return {
    label: "Na proposta",
    isIncomplete: false,
    toneClassName: "text-primary",
    hasNamedHotel: true,
  };
}
