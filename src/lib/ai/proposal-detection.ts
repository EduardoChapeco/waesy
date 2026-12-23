/**
 * proposal-detection.ts — Detecção Determinística Ao Vivo de Envio de Proposta / Orçamento
 *
 * Compartilhado entre `whatsapp-ai-orchestrator.server.ts`, `conversation-vitality-ai.server.ts`
 * e testes unitários. Zero dependências de servidor.
 */

export interface StaffProposalMessageCandidate {
  is_staff_reply?: boolean | null;
  is_internal?: boolean | null;
  message?: string | null;
  message_type?: string | null;
  created_at?: string | null;
  payload?: Record<string, any> | null;
}

export interface DetectedProposalEvidence {
  detected: boolean;
  confidence: "high" | "medium" | "none";
  signal: "link" | "document" | "explicit_text_with_price" | "lead_status" | "none";
  sentAt: string | null;
  excerpt: string | null;
}

const PROPOSAL_LINK_REGEX =
  /(?:https?:\/\/[^\s]*(?:\/proposta\/|\/propostas\/|\/orcamento\/|\/cotacao\/|\/p\/[a-z0-9_-]{6,})|waesy\.com\.br\/p\/)/i;

const EXPLICIT_PROPOSAL_TEXT_REGEX =
  /\b(segue(?:\s+abaixo|\s+em\s+anexo)?\s+(?:a|o|sua|seu)\s+(?:proposta|or[cç]amento|cota[cç][aã]o|roteiro)|enviei\s+(?:a|o|sua|seu)\s+(?:proposta|or[cç]amento|cota[cç][aã]o)|montei\s+(?:a|o|sua|seu)\s+(?:proposta|or[cç]amento|cota[cç][aã]o)|acabei\s+de\s+enviar\s+(?:a|o)\s+(?:proposta|or[cç]amento)|link\s+da\s+(?:sua\s+)?proposta|proposta\s+personalizada|or[cç]amento\s+detalhado)\b/i;

const CURRENCY_VALUE_REGEX = /R\$\s*\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\b\d{1,4}[.,]\d{2}\s*(?:reais|no\s+pix|por\s+pessoa|total)\b/i;

const PROPOSAL_DOC_NAME_REGEX = /(proposta|or[cç]amento|cota[cç][aã]o|roteiro|proposal|quote)/i;

export function detectProposalSentInMessages(params: {
  messages?: StaffProposalMessageCandidate[] | null;
  leadCustomFields?: Record<string, any> | null;
}): DetectedProposalEvidence {
  const { messages = [], leadCustomFields } = params;

  if (leadCustomFields && typeof leadCustomFields === "object") {
    const status = String(leadCustomFields.proposal_status || "").toLowerCase();
    const sentAt =
      typeof leadCustomFields.proposal_sent_at === "string" && leadCustomFields.proposal_sent_at.trim()
        ? leadCustomFields.proposal_sent_at.trim()
        : null;
    if (status === "sent" || status === "approved" || status === "accepted" || Boolean(sentAt)) {
      return {
        detected: true,
        confidence: "high",
        signal: "lead_status",
        sentAt,
        excerpt: "Proposta já registrada como enviada no CRM.",
      };
    }
  }

  const staffMessages = (Array.isArray(messages) ? messages : [])
    .filter((m) => Boolean(m?.is_staff_reply) && !m?.is_internal && !m?.payload?.is_internal && !m?.payload?.is_whisper)
    .slice()
    .reverse();

  for (const m of staffMessages) {
    const text = String(m.message || "").trim();
    const msgType = String(m.message_type || "").toLowerCase();
    const fileName = String(m.payload?.fileName || m.payload?.file_name || m.payload?.filename || "").trim();
    const mediaUrl = String(m.payload?.url || m.payload?.media_url || "").trim();
    const combined = `${text} ${mediaUrl}`.trim();

    if (PROPOSAL_LINK_REGEX.test(combined)) {
      return {
        detected: true,
        confidence: "high",
        signal: "link",
        sentAt: m.created_at || null,
        excerpt: text.slice(0, 140) || mediaUrl.slice(0, 140),
      };
    }

    if (
      (msgType === "document" || msgType === "pdf" || /\.pdf(\?|$)/i.test(fileName || mediaUrl)) &&
      (PROPOSAL_DOC_NAME_REGEX.test(fileName) || PROPOSAL_DOC_NAME_REGEX.test(text))
    ) {
      return {
        detected: true,
        confidence: "high",
        signal: "document",
        sentAt: m.created_at || null,
        excerpt: fileName || text.slice(0, 140),
      };
    }

    if (EXPLICIT_PROPOSAL_TEXT_REGEX.test(text) && CURRENCY_VALUE_REGEX.test(text)) {
      return {
        detected: true,
        confidence: "high",
        signal: "explicit_text_with_price",
        sentAt: m.created_at || null,
        excerpt: text.slice(0, 140),
      };
    }

    if (EXPLICIT_PROPOSAL_TEXT_REGEX.test(text)) {
      return {
        detected: true,
        confidence: "medium",
        signal: "explicit_text_with_price",
        sentAt: m.created_at || null,
        excerpt: text.slice(0, 140),
      };
    }
  }

  return {
    detected: false,
    confidence: "none",
    signal: "none",
    sentAt: null,
    excerpt: null,
  };
}

const NON_REGRESSABLE_STAGES = new Set([
  "proposal",
  "proposal_sent",
  "proposta",
  "proposta_enviada",
  "negotiating",
  "negotiation",
  "negociacao",
  "negociação",
  "closing",
  "fechamento",
  "contract",
  "contrato",
  "approved",
  "aprovado",
  "won",
  "ganho",
  "converted",
  "convertido",
  "lost",
  "perdido",
  "closed",
  "fechado",
  "archived",
  "arquivado",
  "cancelled",
  "cancelado",
  "issued",
  "emitido",
  "voucher",
  "post_sale",
  "pos_venda",
  "pós-venda",
]);

/**
 * Impede regressão de estágio no Kanban quando uma proposta é detectada/enviada.
 * Só avança automaticamente leads que ainda estão em estágios iniciais de entrada/qualificação.
 */
export function shouldAdvanceStageOnProposalSent(currentStage?: string | null): boolean {
  const normalized = String(currentStage || "").trim().toLowerCase();
  if (!normalized) return true;
  if (NON_REGRESSABLE_STAGES.has(normalized)) return false;
  if (/(won|lost|ganho|perdid|fechad|archiv|arquiv|negoci|aprovad|emiti|propost|voucher|pos[-_]?venda)/.test(normalized)) {
    return false;
  }
  return true;
}

/**
 * Sincroniza proativamente o lead vinculado no CRM quando a equipe envia uma proposta
 * ou documento comercial outbound (WhatsApp / Instagram / Studio).
 * Falhas são silenciosamente isoladas para nunca bloquear o envio da mensagem ao cliente.
 */
export async function syncLeadProposalSentOutbound(
  db: any,
  params: {
    storeId: string;
    threadId?: string | null;
    leadId?: string | null;
    messageText?: string | null;
    messageType?: string | null;
    fileName?: string | null;
    mediaUrl?: string | null;
    createdAt?: string | null;
  },
): Promise<{ synced: boolean; leadId: string | null; signal: string }> {
  const evidence = detectProposalSentInMessages({
    messages: [
      {
        is_staff_reply: true,
        is_internal: false,
        message: params.messageText || "",
        message_type: params.messageType || "text",
        created_at: params.createdAt || new Date().toISOString(),
        payload: {
          fileName: params.fileName || undefined,
          url: params.mediaUrl || undefined,
        },
      },
    ],
  });

  if (!evidence.detected || evidence.confidence === "none") {
    return { synced: false, leadId: null, signal: "none" };
  }

  let resolvedLeadId = params.leadId || null;
  if (!resolvedLeadId && params.threadId) {
    const { data: threadRow } = await db
      .from("chat_threads")
      .select("lead_id")
      .eq("id", params.threadId)
      .eq("store_id", params.storeId)
      .maybeSingle();
    resolvedLeadId = threadRow?.lead_id || null;
  }

  if (!resolvedLeadId) {
    return { synced: false, leadId: null, signal: evidence.signal };
  }

  const { data: leadRow } = await db
    .from("leads_crm")
    .select("id, status, pipeline_stage, custom_fields")
    .eq("id", resolvedLeadId)
    .eq("store_id", params.storeId)
    .maybeSingle();

  if (!leadRow) {
    return { synced: false, leadId: resolvedLeadId, signal: evidence.signal };
  }

  const prevCf = (leadRow.custom_fields && typeof leadRow.custom_fields === "object"
    ? leadRow.custom_fields
    : {}) as Record<string, any>;
  const currentStage = String(leadRow.pipeline_stage || leadRow.status || "").trim();
  const canAdvance = shouldAdvanceStageOnProposalSent(currentStage);
  const nowIso = new Date().toISOString();

  await db
    .from("leads_crm")
    .update({
      ...(canAdvance ? { pipeline_stage: "proposta_enviada" } : {}),
      custom_fields: {
        ...prevCf,
        proposal_status: "sent",
        proposal_sent_at: prevCf.proposal_sent_at || evidence.sentAt || nowIso,
        proposal_detection_source: `outbound_${evidence.signal}`,
      },
      last_contacted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", resolvedLeadId)
    .eq("store_id", params.storeId);

  return { synced: true, leadId: resolvedLeadId, signal: evidence.signal };
}
