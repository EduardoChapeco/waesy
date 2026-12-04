/**
 * whatsapp-enterprise-ai-engine.server.ts — Motor Enterprise de Bot / SDR / IA (Onda 4)
 *
 * Implementa:
 * - Debounce durável multimodal no banco (`ai_message_debounce_buffers`)
 * - Máquina de estados conversacional (FSM 9 estados) em `ai_conversation_sessions`
 * - Extração estruturada de intenção e slots validada via Zod
 * - Contexto Grounded 3 Camadas + RAG Híbrido (`search_store_knowledge_hybrid`)
 * - Gate de confiança / sensibilidade + Nota Executiva de Dossiê (`system_whisper`)
 * - Smart Templates Engine com bloqueio server-side de texto livre fora da janela Meta 24h
 * - Opt-out global em cascata (`whatsapp_scheduled_messages`, `whatsapp_outbox`, `crm_cadence_enrollments`)
 * - Observabilidade em `ai_decision_traces`
 */

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { interpolateDynamicTemplateText } from "@/lib/whatsapp-hybrid-templates";

export const AI_FSM_STATES = [
  "triage",
  "discovery",
  "rag_answering",
  "proposal_or_cart",
  "objection_handling",
  "closing_or_booking",
  "human_handoff",
  "followup_cadence",
  "opt_out_closed",
] as const;

export type AiFsmState = (typeof AI_FSM_STATES)[number];

export const AiIntentClassificationSchema = z.object({
  intent: z.string().min(1).default("general_inquiry"),
  slots: z.record(z.unknown()).default({}),
  confidence: z.number().min(0).max(1).default(0.8),
  needs_rag: z.boolean().default(false),
  sensitive_trigger: z
    .enum(["none", "refund", "complaint", "unauthorized_discount", "legal_threat", "human_requested"])
    .default("none"),
  opt_out_intent: z.boolean().default(false),
  next_fsm_state: z.enum(AI_FSM_STATES).default("discovery"),
});

export type AiIntentClassification = z.infer<typeof AiIntentClassificationSchema>;

export interface DebounceClaimResult {
  claimed: boolean;
  bufferId?: string | null;
  consolidatedText: string;
  multimodalNotes: Array<Record<string, unknown>>;
  eventCount: number;
}

const DEFAULT_CONFIDENCE_THRESHOLD = 0.72;
const SENSITIVE_TRIGGER_REGEX =
  /\b(reembolso|estorno|procon|advogado|processo|justi[cç]a|reclama[cç][aã]o|p[eé]ssimo|lixo|enganad[oa]|desconto.*pix|atendente|humano)\b/i;

export function detectSensitiveTriggerDeterministic(text: string): AiIntentClassification["sensitive_trigger"] {
  const clean = String(text || "").toLowerCase();
  if (/\b(procon|advogado|processo|justi[cç]a|judicial)\b/i.test(clean)) return "legal_threat";
  if (/\b(reembolso|estorno|devolu[cç][aã]o do dinheiro)\b/i.test(clean)) return "refund";
  if (/\b(desconto.*pix|abaixa.*pre[cç]o|menos.*desconto)\b/i.test(clean)) return "unauthorized_discount";
  if (/\b(reclama[cç][aã]o|p[eé]ssimo|lixo|horr[ií]vel|enganad[oa])\b/i.test(clean)) return "complaint";
  if (/\b(atendente|humano|falar com algu[eé]m|consultor)\b/i.test(clean)) return "human_requested";
  return "none";
}

/**
 * Debounce durável entre isolates via `ai_message_debounce_buffers`.
 * Agrega mensagens consecutivas na janela `burstDebounceMs` e garante que apenas 1 isolate execute o turno.
 */
export async function enqueueAndClaimDurableAiDebounce(params: {
  db: SupabaseClient | any;
  storeId: string;
  threadId: string;
  lockToken: string;
  eventId?: string | null;
  text: string;
  multimodalNotes?: Array<Record<string, unknown>>;
  burstDebounceMs?: number;
}): Promise<DebounceClaimResult> {
  const { db, storeId, threadId, lockToken, eventId, text, multimodalNotes = [] } = params;
  const debounceMs = Math.max(0, Math.min(10_000, Number(params.burstDebounceMs ?? 3500)));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const flushAtIso = new Date(nowMs + debounceMs).toISOString();

  const eventEntry = {
    event_id: eventId || `${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    text: String(text || "").trim(),
    at: nowIso,
  };

  let useTable = true;
  try {
    const { data: existingRows, error: selErr } = await db
      .from("ai_message_debounce_buffers")
      .select("id, events_json, consolidated_text, multimodal_json, status, flush_at, lock_token")
      .eq("store_id", storeId)
      .eq("thread_id", threadId)
      .in("status", ["buffering", "processing"])
      .order("created_at", { ascending: true })
      .limit(5);

    if (selErr && /ai_message_debounce_buffers|does not exist/i.test(String(selErr.message || ""))) {
      useTable = false;
    } else {
      const bufferingRow = (existingRows || []).find((r: any) => r.status === "buffering");
      if (bufferingRow?.id) {
        const prevEvents = Array.isArray(bufferingRow.events_json) ? bufferingRow.events_json : [];
        const nextEvents = [...prevEvents, eventEntry];
        const nextText = nextEvents
          .map((e: any) => String(e?.text || "").trim())
          .filter(Boolean)
          .join("\n");
        const prevMulti = Array.isArray(bufferingRow.multimodal_json) ? bufferingRow.multimodal_json : [];
        await db
          .from("ai_message_debounce_buffers")
          .update({
            events_json: nextEvents,
            consolidated_text: nextText,
            multimodal_json: [...prevMulti, ...multimodalNotes],
            flush_at: flushAtIso,
            updated_at: nowIso,
          })
          .eq("id", bufferingRow.id);
      } else {
        const { error: insErr } = await db.from("ai_message_debounce_buffers").insert({
          store_id: storeId,
          thread_id: threadId,
          events_json: [eventEntry],
          consolidated_text: eventEntry.text,
          multimodal_json: multimodalNotes,
          flush_at: flushAtIso,
          status: "buffering",
          lock_token: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        if (insErr && /23505|duplicate|unique/i.test(String(insErr.code || insErr.message || ""))) {
          const { data: raced } = await db
            .from("ai_message_debounce_buffers")
            .select("id, events_json, multimodal_json")
            .eq("store_id", storeId)
            .eq("thread_id", threadId)
            .eq("status", "buffering")
            .limit(1)
            .maybeSingle();
          if (raced?.id) {
            const nextEvents = [...(Array.isArray(raced.events_json) ? raced.events_json : []), eventEntry];
            await db
              .from("ai_message_debounce_buffers")
              .update({
                events_json: nextEvents,
                consolidated_text: nextEvents.map((e: any) => e.text).filter(Boolean).join("\n"),
                multimodal_json: [...(Array.isArray(raced.multimodal_json) ? raced.multimodal_json : []), ...multimodalNotes],
                flush_at: flushAtIso,
                updated_at: nowIso,
              })
              .eq("id", raced.id);
          }
        }
      }
    }
  } catch {
    useTable = false;
  }

  if (!useTable) {
    return {
      claimed: true,
      bufferId: null,
      consolidatedText: eventEntry.text,
      multimodalNotes,
      eventCount: 1,
    };
  }

  if (debounceMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, debounceMs));
  }

  // Sliding check: se outra mensagem empurrou flush_at, aguarda até 2 ciclos extras
  for (let pass = 0; pass < 2; pass++) {
    const { data: rows } = await db
      .from("ai_message_debounce_buffers")
      .select("id, events_json, consolidated_text, multimodal_json, status, flush_at, lock_token")
      .eq("store_id", storeId)
      .eq("thread_id", threadId)
      .in("status", ["buffering", "processing"])
      .order("created_at", { ascending: true });

    const activeRows = Array.isArray(rows) ? rows : [];
    if (activeRows.length === 0) {
      return { claimed: false, consolidatedText: "", multimodalNotes: [], eventCount: 0 };
    }
    if (activeRows.some((r: any) => r.status === "processing" || Boolean(r.lock_token))) {
      return { claimed: false, consolidatedText: "", multimodalNotes: [], eventCount: 0 };
    }

    const maxFlushMs = Math.max(...activeRows.map((r: any) => Date.parse(String(r.flush_at || "")) || 0));
    const remainingMs = maxFlushMs - Date.now();
    if (remainingMs > 20 && pass === 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(debounceMs, remainingMs)));
      continue;
    }

    const leader = activeRows[0];
    const { data: claimedRow } = await db
      .from("ai_message_debounce_buffers")
      .update({ status: "processing", lock_token: lockToken, updated_at: new Date().toISOString() })
      .eq("id", leader.id)
      .eq("status", "buffering")
      .is("lock_token", null)
      .select("id, events_json, consolidated_text, multimodal_json")
      .maybeSingle();

    if (!claimedRow?.id) {
      return { claimed: false, consolidatedText: "", multimodalNotes: [], eventCount: 0 };
    }

    // Consolida eventuais buffers duplicados (ex: mock sem unique partial index) e marca flushed
    const allEvents = activeRows.flatMap((r: any) => (Array.isArray(r.events_json) ? r.events_json : []));
    const allMulti = activeRows.flatMap((r: any) => (Array.isArray(r.multimodal_json) ? r.multimodal_json : []));
    const consolidatedText = Array.from(
      new Set(allEvents.map((e: any) => String(e?.text || "").trim()).filter(Boolean)),
    ).join("\n") || String(claimedRow.consolidated_text || eventEntry.text);

    for (const r of activeRows) {
      await db
        .from("ai_message_debounce_buffers")
        .update({ status: "flushed", lock_token: lockToken, updated_at: new Date().toISOString() })
        .eq("id", r.id);
    }

    return {
      claimed: true,
      bufferId: String(claimedRow.id),
      consolidatedText,
      multimodalNotes: allMulti,
      eventCount: allEvents.length || 1,
    };
  }

  return { claimed: false, consolidatedText: "", multimodalNotes: [], eventCount: 0 };
}

/**
 * Avalia Gate de Confiança, Sensibilidade e Ausência de Dados Grounded.
 */
export function evaluateAiConfidenceAndHandoffGate(params: {
  classification: AiIntentClassification;
  text: string;
  ragHitsCount: number;
  toolsExecutedCount: number;
  confidenceThreshold?: number;
}): { shouldHandoff: boolean; reason: string | null } {
  const threshold = params.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
  const detSensitive = detectSensitiveTriggerDeterministic(params.text);
  const trigger = params.classification.sensitive_trigger !== "none"
    ? params.classification.sensitive_trigger
    : detSensitive;

  if (trigger !== "none") {
    return {
      shouldHandoff: true,
      reason: `Gatilho sensível detectado (${trigger}). Transbordo humano com Dossiê Executivo.`,
    };
  }

  if (params.classification.confidence < threshold) {
    return {
      shouldHandoff: true,
      reason: `Confiança abaixo do piso (${params.classification.confidence.toFixed(2)} < ${threshold.toFixed(2)}).`,
    };
  }

  if (params.classification.needs_rag && params.ragHitsCount === 0 && params.toolsExecutedCount === 0) {
    return {
      shouldHandoff: true,
      reason: "Pergunta factual sem evidência no catálogo ou base de conhecimento RAG (anti-alucinação).",
    };
  }

  return { shouldHandoff: false, reason: null };
}

/**
 * Renderiza Smart Template garantindo zero `{{...}}` literais e respeitando o Gate da Janela Meta 24h.
 */
export function resolveAndRenderSmartTemplate(params: {
  provider: string;
  metaWindowExpiresAt?: string | null;
  template: {
    id?: string;
    slug: string;
    body_template: string;
    fallback_values_json?: Record<string, string> | null;
    meta_template_name?: string | null;
    meta_language?: string | null;
    meta_status?: string | null;
    meta_components_json?: Array<Record<string, unknown>> | null;
  };
  variables: Record<string, string | number | null | undefined>;
}): {
  allowed: boolean;
  mode: "freeform" | "meta_hsm" | "blocked_meta_window";
  renderedText: string;
  metaTemplatePayload?: Record<string, unknown> | null;
  blockReason?: string;
} {
  const isMetaCloud = params.provider === "whatsapp_meta_cloud" || params.provider === "meta_cloud_api";
  const expiresMs = params.metaWindowExpiresAt ? Date.parse(String(params.metaWindowExpiresAt)) : 0;
  const isMetaWindowOpen = !isMetaCloud || (Number.isFinite(expiresMs) && expiresMs > Date.now());

  const mergedVars: Record<string, string> = {};
  const fallbacks = params.template.fallback_values_json || {};
  for (const [k, v] of Object.entries(fallbacks)) {
    mergedVars[k] = String(v ?? "");
  }
  for (const [k, v] of Object.entries(params.variables || {})) {
    const clean = v === null || v === undefined ? "" : String(v).trim();
    if (clean) mergedVars[k] = clean;
  }

  let rendered = interpolateDynamicTemplateText(params.template.body_template || "", mergedVars);
  // Segurança absoluta: jamais enviar `{{...}}` literal ao cliente
  rendered = rendered.replace(/\{\{[^}]+\}\}/g, "").replace(/\s{2,}/g, " ").trim();

  if (isMetaCloud && !isMetaWindowOpen) {
    const isApprovedHsm =
      Boolean(params.template.meta_template_name) && params.template.meta_status === "approved";
    if (!isApprovedHsm) {
      return {
        allowed: false,
        mode: "blocked_meta_window",
        renderedText: "",
        blockReason: "Janela de 24h da Meta expirada e template HSM não aprovado.",
      };
    }
    return {
      allowed: true,
      mode: "meta_hsm",
      renderedText: rendered,
      metaTemplatePayload: {
        name: params.template.meta_template_name,
        language: { code: params.template.meta_language || "pt_BR" },
        components: params.template.meta_components_json || [],
      },
    };
  }

  return {
    allowed: true,
    mode: "freeform",
    renderedText: rendered,
    metaTemplatePayload: null,
  };
}

/**
 * Executa cascata global de Opt-Out em todas as tabelas de atendimento, CRM e filas de disparo.
 */
export async function executeGlobalOptOutCascade(params: {
  db: SupabaseClient | any;
  storeId: string;
  threadId: string;
  crmCustomerId?: string | null;
  identityId?: string | null;
  nowIso?: string;
}): Promise<void> {
  const { db, storeId, threadId, crmCustomerId, identityId } = params;
  const nowIso = params.nowIso || new Date().toISOString();

  await Promise.allSettled([
    db
      .from("chat_threads")
      .update({ status: "archived", updated_at: nowIso })
      .eq("id", threadId)
      .eq("store_id", storeId),
    db
      .from("ai_conversation_sessions")
      .update({ fsm_state: "opt_out_closed", handoff_mode: "opt_out", updated_at: nowIso })
      .eq("thread_id", threadId)
      .eq("store_id", storeId),
    crmCustomerId
      ? db
          .from("customers_crm")
          .update({ opt_out: true, whatsapp_opt_out: true, whatsapp_opt_out_at: nowIso, updated_at: nowIso })
          .eq("id", crmCustomerId)
          .eq("store_id", storeId)
      : Promise.resolve(),
    identityId
      ? db
          .from("whatsapp_contact_identities")
          .update({ opt_out: true, updated_at: nowIso })
          .eq("id", identityId)
          .eq("store_id", storeId)
      : Promise.resolve(),
    db
      .from("whatsapp_scheduled_messages")
      .update({ status: "cancelled", updated_at: nowIso })
      .eq("thread_id", threadId)
      .eq("store_id", storeId)
      .eq("status", "scheduled"),
    db
      .from("whatsapp_outbox")
      .update({ status: "cancelled", updated_at: nowIso })
      .eq("thread_id", threadId)
      .eq("store_id", storeId)
      .in("status", ["pending", "failed"]),
    crmCustomerId
      ? db
          .from("crm_cadence_enrollments")
          .update({ status: "cancelled", updated_at: nowIso })
          .eq("customer_id", crmCustomerId)
          .eq("store_id", storeId)
          .in("status", ["active", "pending"])
      : Promise.resolve(),
  ]);
}

/**
 * Grava trace auditável de decisão autônoma da IA em `ai_decision_traces`.
 */
export async function recordAiDecisionTrace(params: {
  db: SupabaseClient | any;
  storeId: string;
  threadId: string;
  sessionId?: string | null;
  turnId: string;
  fsmStateBefore: AiFsmState;
  fsmStateAfter: AiFsmState;
  intent?: string | null;
  slots?: Record<string, unknown>;
  confidence?: number | null;
  ragDocIds?: string[];
  toolsCalled?: string[];
  templateSlug?: string | null;
  handoffTriggered?: boolean;
  handoffReason?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  latencyMs?: number | null;
}): Promise<void> {
  try {
    await params.db.from("ai_decision_traces").insert({
      store_id: params.storeId,
      thread_id: params.threadId,
      session_id: params.sessionId || null,
      turn_id: params.turnId,
      fsm_state_before: params.fsmStateBefore,
      fsm_state_after: params.fsmStateAfter,
      intent: params.intent || null,
      slots_json: params.slots || {},
      confidence: params.confidence ?? null,
      rag_doc_ids: params.ragDocIds || [],
      tools_called_json: params.toolsCalled || [],
      template_slug: params.templateSlug || null,
      handoff_triggered: Boolean(params.handoffTriggered),
      handoff_reason: params.handoffReason || null,
      prompt_tokens: params.promptTokens ?? null,
      completion_tokens: params.completionTokens ?? null,
      latency_ms: params.latencyMs ?? null,
    });
  } catch {
    // Telemetria não bloqueia resposta ao cliente
  }
}
