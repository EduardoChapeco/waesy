/**
 * offer-reference-binding.ts — Binding imutável das opções apresentadas em uma
 * mensagem WhatsApp para evitar erro de referência ("2ª opção") após reordenação
 * ou nova cotação (R16 / T17).
 */

export interface BoundOfferReference {
  ordinal: number; // 1-based ("1ª opção" -> 1)
  opaqueRefId: string;
  offerSnapshotId: string;
  providerCode: string;
  title: string;
  totalCents: number;
  currency: string;
  expiresAt: string | null;
}

export interface MessageOfferBinding {
  threadId: string;
  messageId: string;
  intentRevision: number;
  sentAtIso: string;
  items: BoundOfferReference[];
}

export function createMessageOfferBinding(params: {
  threadId: string;
  messageId: string;
  intentRevision: number;
  offers: Array<{
    offerSnapshotId: string;
    providerCode: string;
    title: string;
    totalCents: number;
    currency: string;
    expiresAt?: string | null;
  }>;
  sentAtIso?: string;
}): MessageOfferBinding {
  return {
    threadId: params.threadId,
    messageId: params.messageId,
    intentRevision: params.intentRevision,
    sentAtIso: params.sentAtIso || new Date().toISOString(),
    items: params.offers.map((offer, idx) => ({
      ordinal: idx + 1,
      opaqueRefId: `opt_${params.intentRevision}_${idx + 1}_${offer.offerSnapshotId.slice(0, 8)}`,
      offerSnapshotId: offer.offerSnapshotId,
      providerCode: offer.providerCode,
      title: offer.title,
      totalCents: offer.totalCents,
      currency: offer.currency,
      expiresAt: offer.expiresAt || null,
    })),
  };
}

/**
 * Resolve referências em português ("a segunda", "2ª opção", "primeiro", "opção 3")
 * ou por `opaqueRefId` contra o binding IMUTÁVEL da mensagem efetivamente enviada.
 */
export function resolveCustomerOfferReference(
  binding: MessageOfferBinding | null | undefined,
  textOrOpaqueId: string,
  options?: { currentIntentRevision?: number; nowMs?: number },
):
  | { status: "matched"; item: BoundOfferReference; isStale: boolean; isExpired: boolean }
  | { status: "not_found" | "ambiguous" } {
  if (!binding || !Array.isArray(binding.items) || binding.items.length === 0) {
    return { status: "not_found" };
  }
  const raw = String(textOrOpaqueId || "").trim();
  if (!raw) return { status: "not_found" };

  const byOpaque = binding.items.find((i) => i.opaqueRefId === raw);
  let matched: BoundOfferReference | undefined = byOpaque;

  if (!matched) {
    const lower = raw.toLowerCase();
    const ordinalMap: Array<[RegExp, number]> = [
      [/(?:\b(?:1|primeir[ao])\b|(?:^|[\s,;(])1[ªº](?![0-9a-z]))/i, 1],
      [/(?:\b(?:2|segund[ao])\b|(?:^|[\s,;(])2[ªº](?![0-9a-z]))/i, 2],
      [/(?:\b(?:3|terceir[ao])\b|(?:^|[\s,;(])3[ªº](?![0-9a-z]))/i, 3],
      [/(?:\b(?:4|quart[ao])\b|(?:^|[\s,;(])4[ªº](?![0-9a-z]))/i, 4],
      [/(?:\b(?:5|quint[ao])\b|(?:^|[\s,;(])5[ªº](?![0-9a-z]))/i, 5],
    ];
    const matchedOrdinals = new Set<number>();
    for (const [re, ord] of ordinalMap) {
      if (re.test(lower)) matchedOrdinals.add(ord);
    }
    if (matchedOrdinals.size > 1) return { status: "ambiguous" };
    if (matchedOrdinals.size === 1) {
      const ord = [...matchedOrdinals][0];
      matched = binding.items.find((i) => i.ordinal === ord);
    }
  }

  if (!matched) return { status: "not_found" };

  const nowMs = options?.nowMs ?? Date.now();
  const isStale =
    typeof options?.currentIntentRevision === "number" &&
    binding.intentRevision < options.currentIntentRevision;
  const isExpired = Boolean(matched.expiresAt && Date.parse(matched.expiresAt) <= nowMs);

  return { status: "matched", item: matched, isStale, isExpired };
}
