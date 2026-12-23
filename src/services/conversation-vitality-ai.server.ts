/**
 * conversation-vitality-ai.server.ts
 *
 * Engine de Diagnóstico Contextual por IA para Vitalidade de Conversas & Leads.
 * Lê o histórico recente real da conversa (chat_messages) e distingue com precisão:
 *  - team_forgot: cliente fez pergunta/pedido e a equipe esqueceu de responder ou prometeu retorno e não cumpriu
 *  - client_stopped: equipe respondeu/enviou proposta e o cliente parou de responder (lead esfriando / sem retorno)
 *  - client_asked_wait: cliente pediu tempo ("depois te chamo", "vou ver com meu marido", "depois ela explica")
 *  - naturally_closed: assunto resolvido/encerrado com agradecimento ("obrigado", "combinado", "show")
 *  - active_exchange: troca recente e saudável em andamento
 *
 * Zero-Fake (AGENTS.md B.33): se a IA não responder ou não houver provedor configurado,
 * retorna análise transparente com analysisSource: "deterministic_rules".
 */

import type { getServerClient } from "@/lib/supabase";
import {
  computeConversationVitality,
  isThreadExemptFromVitality,
  type ConversationVitalityAiSummary,
} from "@/lib/conversation-vitality";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { detectProposalSentInMessages } from "@/lib/ai/proposal-detection";

export interface ThreadVitalityDiagnosisItem {
  threadId: string;
  contactName: string;
  phone: string | null;
  department: string;
  leadId: string | null;
  deterministicState: string;
  badgeLabel: string | null;
  elapsedMinutes: number;
  elapsedLabel: string;
  lastMessagePreview: string | null;
  lastMessageIsStaff: boolean;
  aiDiagnosis: ConversationVitalityAiSummary;
}

const VALID_WHO_STOPPED = new Set([
  "team_forgot",
  "client_stopped",
  "client_asked_wait",
  "naturally_closed",
  "active_exchange",
]);
const VALID_URGENCY = new Set(["critical", "high", "medium", "low"]);

function buildDeterministicDiagnosis(input: {
  state: string;
  elapsedLabel: string;
  lastMessagePreview: string | null;
  isLastReplyStaff: boolean;
}): ConversationVitalityAiSummary {
  const txt = String(input.lastMessagePreview || "").toLowerCase();
  const askedWaitRegex =
    /(depois\s+(te|eu|a\s+gente|ela|ele)\s+(chamo|falo|aviso|explica|retorno|vejo)|vou\s+(ver|olhar|conversar|falar\s+com)|semana\s+que\s+vem|mais\s+tarde\s+eu)/i;
  const closedRegex =
    /^(obrigad[oa]|valeu|perfeito|combinado|show|fechado|tudo\s+certo|muito\s+obrigad[oa]|ok+\s*obrigad[oa]|beleza|grato|grata)[!.\s]*$/i;

  if (!input.isLastReplyStaff && closedRegex.test(txt.trim())) {
    return {
      whoStopped: "naturally_closed",
      urgency: "low",
      reason: "Cliente encerrou com agradecimento ou confirmação curta.",
      suggestedNextStep: "Nenhuma pendência urgente; arquivar ou marcar atendimento como concluído.",
      suggestedFollowUpMessage: null,
      analyzedAt: new Date().toISOString(),
      analysisSource: "deterministic_rules",
    };
  }

  if (!input.isLastReplyStaff && askedWaitRegex.test(txt)) {
    return {
      whoStopped: "client_asked_wait",
      urgency: "medium",
      reason: "Cliente indicou que vai verificar ou retornar depois.",
      suggestedNextStep: "Agendar lembrete suave de acompanhamento sem pressionar.",
      suggestedFollowUpMessage:
        "Olá! Passando apenas para saber se conseguiu alinhar por aí e se posso ajudar com alguma informação adicional.",
      analyzedAt: new Date().toISOString(),
      analysisSource: "deterministic_rules",
    };
  }

  if (input.state === "team_forgot" || input.state === "team_delayed") {
    return {
      whoStopped: "team_forgot",
      urgency: input.state === "team_forgot" ? "critical" : "high",
      reason: `Cliente enviou a última mensagem há ${input.elapsedLabel} e aguarda resposta da nossa equipe.`,
      suggestedNextStep: "Responder imediatamente pedindo desculpas pela demora e retomando o assunto.",
      suggestedFollowUpMessage:
        "Olá! Peço desculpas pela demora no retorno. Vi sua mensagem agora — já estou cuidando disso para você!",
      analyzedAt: new Date().toISOString(),
      analysisSource: "deterministic_rules",
    };
  }

  if (input.state === "client_no_return" || input.state === "lead_cooling") {
    return {
      whoStopped: "client_stopped",
      urgency: input.state === "client_no_return" ? "high" : "medium",
      reason: `Nossa equipe respondeu há ${input.elapsedLabel} e o cliente ainda não voltou a responder.`,
      suggestedNextStep: "Enviar follow-up curto e consultivo para reaquecer o interesse.",
      suggestedFollowUpMessage:
        "Olá! Tudo bem? Passando para saber se conseguiu analisar o que enviamos e se ficou alguma dúvida que eu possa esclarecer.",
      analyzedAt: new Date().toISOString(),
      analysisSource: "deterministic_rules",
    };
  }

  return {
    whoStopped: "active_exchange",
    urgency: "low",
    reason: "Conversa recente dentro do ritmo normal de atendimento.",
    suggestedNextStep: "Manter acompanhamento normal.",
    suggestedFollowUpMessage: null,
    analyzedAt: new Date().toISOString(),
    analysisSource: "deterministic_rules",
  };
}

export async function diagnoseConversationVitalityWithAi(
  supabase: ReturnType<typeof getServerClient>,
  params: {
    storeId: string;
    threadIds?: string[];
    maxThreads?: number;
    useAi?: boolean;
    persistToThreads?: boolean;
    nicheLabel?: string | null;
  },
): Promise<{
  analyzedCount: number;
  usedAiCount: number;
  items: ThreadVitalityDiagnosisItem[];
}> {
  const maxThreads = Math.min(Math.max(Number(params.maxThreads || 12), 1), 25);
  const useAi = params.useAi !== false;
  const persist = params.persistToThreads !== false;

  let query = supabase
    .from("chat_threads")
    .select(
      "id, store_id, status, thread_type, context_type, entity_id, department, guest_name, primary_phone_e164, lead_id, last_message_text, last_message_at, last_customer_message_at, last_staff_reply_at, last_message_is_staff, metadata, updated_at",
    )
    .eq("store_id", params.storeId)
    .neq("status", "archived")
    .order("last_message_at", { ascending: false })
    .limit(params.threadIds?.length ? Math.min(params.threadIds.length, 25) : 120);

  if (params.threadIds && params.threadIds.length > 0) {
    query = query.in("id", params.threadIds.slice(0, 25));
  }

  const { data: rawThreads } = await query;
  const candidates: Array<{ thread: any; vitality: ReturnType<typeof computeConversationVitality> }> = [];

  for (const t of (rawThreads as any[]) || []) {
    if (
      isThreadExemptFromVitality({
        status: t.status,
        threadType: t.thread_type,
        contextType: t.context_type,
        entityId: t.entity_id,
        metadata: t.metadata,
      })
    ) {
      continue;
    }

    const vitality = computeConversationVitality({
      status: t.status,
      threadType: t.thread_type,
      contextType: t.context_type,
      entityId: t.entity_id,
      contactScope: t.metadata?.contact_scope,
      suppressLeadCapture: t.metadata?.suppress_lead_capture,
      lastCustomerMessageAt: t.last_customer_message_at,
      lastStaffReplyAt: t.last_staff_reply_at,
      lastMessageAt: t.last_message_at || t.updated_at,
      isLastReplyStaff: typeof t.last_message_is_staff === "boolean" ? t.last_message_is_staff : null,
      vitalityAi: t.metadata?.vitality_ai || null,
    });

    if (
      params.threadIds?.length ||
      vitality.isTeamForgot ||
      vitality.isTeamDelayed ||
      vitality.isLeadCooling ||
      vitality.isClientNoReturn
    ) {
      candidates.push({ thread: t, vitality });
    }
  }

  // Prioriza: clientes esquecidos pela equipe primeiro, depois leads sem retorno / esfriando
  candidates.sort((a, b) => {
    const score = (v: ReturnType<typeof computeConversationVitality>) =>
      v.isTeamForgot ? 4 : v.isTeamDelayed ? 3 : v.isClientNoReturn ? 2 : v.isLeadCooling ? 1 : 0;
    const diff = score(b.vitality) - score(a.vitality);
    if (diff !== 0) return diff;
    return b.vitality.elapsedMinutes - a.vitality.elapsedMinutes;
  });

  const selected = candidates.slice(0, maxThreads);
  if (selected.length === 0) {
    return { analyzedCount: 0, usedAiCount: 0, items: [] };
  }

  // Carrega últimas 8 mensagens públicas de cada conversa selecionada em um único batch
  const selectedIds = selected.map((s) => s.thread.id);
  const { data: msgRows } = await supabase
    .from("chat_messages")
    .select("thread_id, is_staff_reply, is_internal, message, message_type, created_at, payload")
    .in("thread_id", selectedIds)
    .order("created_at", { ascending: false })
    .limit(selectedIds.length * 10);

  const msgsByThread = new Map<string, any[]>();
  for (const m of (msgRows as any[]) || []) {
    if (m.is_internal || m.payload?.is_internal || m.payload?.is_whisper) continue;
    const list = msgsByThread.get(m.thread_id) || [];
    if (list.length < 8) {
      list.push(m);
      msgsByThread.set(m.thread_id, list);
    }
  }

  const aiByThreadId = new Map<string, ConversationVitalityAiSummary>();
  let usedAiCount = 0;

  if (useAi) {
    try {
      const compactThreads = selected.map(({ thread, vitality }) => {
        const recentRaw = [...(msgsByThread.get(thread.id) || [])].reverse();
        const proposalCheck = detectProposalSentInMessages({ messages: recentRaw });
        const recentMsgs = recentRaw.map((m) => ({
          sender: m.is_staff_reply ? "EQUIPE" : "CLIENTE",
          at: m.created_at,
          text: String(m.message || `[${m.message_type || "midia"}]`).slice(0, 220),
        }));
        return {
          threadId: thread.id,
          contact: thread.guest_name || thread.primary_phone_e164 || "Cliente",
          department: thread.department || "geral",
          deterministicState: vitality.state,
          elapsed: vitality.elapsedLabel,
          proposalSentDetected: proposalCheck.detected,
          proposalSignal: proposalCheck.signal,
          messages: recentMsgs,
        };
      });

      const aiRes = await executeUnifiedAiCall({
        taskType: "fast_json",
        storeId: params.storeId,
        maxTokens: 1400,
        temperature: 0.15,
        responseFormat: "json_object",
        systemPrompt: [
          `Você é o Auditor de Vitalidade de Atendimento e CRM da Waesy${params.nicheLabel ? ` (Nicho: ${params.nicheLabel})` : ""}.`,
          "Analise as últimas mensagens de cada conversa e classifique com máxima honestidade quem parou de responder:",
          '- "team_forgot": o cliente perguntou, pediu orçamento ou aguarda algo prometido pela equipe e NÓS esquecemos de responder.',
          '- "client_stopped": nossa equipe respondeu/enviou informação e o cliente parou de responder (lead esfriando / sem retorno).',
          '- "client_asked_wait": o cliente disse explicitamente que vai ver/consultar alguém ou chamar depois ("depois ela explica", "vou ver com meu marido").',
          '- "naturally_closed": conversa encerrada naturalmente com agradecimento/confirmação final.',
          '- "active_exchange": troca recente normal sem esquecimento.',
          'Retorne JSON estrito: { "results": [{ "threadId": "...", "whoStopped": "...", "urgency": "critical|high|medium|low", "reason": "frase curta factual em PT-BR", "suggestedNextStep": "ação prática curta", "suggestedFollowUpMessage": "mensagem pronta curta e humana para WhatsApp ou null" }] }',
        ].join("\n"),
        userPrompt: JSON.stringify({ conversations: compactThreads }),
      });

      const rawText = String((aiRes as any)?.text || (aiRes as any)?.content || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const list = Array.isArray(parsed?.results) ? parsed.results : [];
        const nowIso = new Date().toISOString();
        for (const r of list) {
          if (!r?.threadId || !VALID_WHO_STOPPED.has(String(r.whoStopped))) continue;
          aiByThreadId.set(String(r.threadId), {
            whoStopped: r.whoStopped,
            urgency: VALID_URGENCY.has(String(r.urgency)) ? r.urgency : "medium",
            reason: String(r.reason || "").trim().slice(0, 220) || "Classificado via IA.",
            suggestedNextStep: String(r.suggestedNextStep || "").trim().slice(0, 220) || "Retomar contato.",
            suggestedFollowUpMessage:
              typeof r.suggestedFollowUpMessage === "string" && r.suggestedFollowUpMessage.trim()
                ? r.suggestedFollowUpMessage.trim().slice(0, 420)
                : null,
            analyzedAt: nowIso,
            analysisSource: "ai",
          });
          usedAiCount++;
        }
      }
    } catch {
      // Fallback honesto para classificação determinística
    }
  }

  const items: ThreadVitalityDiagnosisItem[] = [];
  for (const { thread, vitality } of selected) {
    const threadMsgs = msgsByThread.get(thread.id) || [];
    const latestMsg = threadMsgs[0];
    const lastIsStaff =
      typeof latestMsg?.is_staff_reply === "boolean"
        ? latestMsg.is_staff_reply
        : Boolean(thread.last_message_is_staff);
    const preview =
      (typeof latestMsg?.message === "string" && !latestMsg.message.startsWith("waesy-msg:")
        ? latestMsg.message
        : thread.last_message_text) || null;

    const diagnosis =
      aiByThreadId.get(thread.id) ||
      buildDeterministicDiagnosis({
        state: vitality.state,
        elapsedLabel: vitality.elapsedLabel,
        lastMessagePreview: preview,
        isLastReplyStaff: lastIsStaff,
      });

    const recomputed = computeConversationVitality({
      status: thread.status,
      threadType: thread.thread_type,
      contextType: thread.context_type,
      entityId: thread.entity_id,
      contactScope: thread.metadata?.contact_scope,
      suppressLeadCapture: thread.metadata?.suppress_lead_capture,
      lastCustomerMessageAt: thread.last_customer_message_at,
      lastStaffReplyAt: thread.last_staff_reply_at,
      lastMessageAt: thread.last_message_at || thread.updated_at,
      isLastReplyStaff: lastIsStaff,
      vitalityAi: diagnosis,
    });

    if (persist) {
      const nextMeta = {
        ...(thread.metadata && typeof thread.metadata === "object" ? thread.metadata : {}),
        vitality_ai: diagnosis,
      };
      try {
        const { error: persistErr } = await supabase
          .from("chat_threads")
          .update({
            metadata: nextMeta,
            vitality_state: recomputed.state,
            vitality_ai_summary: diagnosis,
          } as any)
          .eq("id", thread.id)
          .eq("store_id", params.storeId);

        if (persistErr) {
          const errText = `${persistErr.code || ""} ${persistErr.message || ""}`.toLowerCase();
          const isMissingColumnError =
            persistErr.code === "PGRST204" ||
            persistErr.code === "42703" ||
            errText.includes("vitality_state") ||
            errText.includes("vitality_ai_summary") ||
            errText.includes("schema cache") ||
            errText.includes("column");

          if (isMissingColumnError) {
            // Fallback caso colunas novas ainda não estejam no schema cache
            const { error: fallbackErr } = await supabase
              .from("chat_threads")
              .update({ metadata: nextMeta })
              .eq("id", thread.id)
              .eq("store_id", params.storeId);
            if (fallbackErr) {
              console.warn(
                "[VitalityAI] Falha no fallback metadata em chat_threads:",
                fallbackErr.message,
              );
            }
          } else {
            console.warn(
              "[VitalityAI] Falha ao persistir diagnóstico em chat_threads:",
              persistErr.message,
            );
          }
        }
      } catch (err) {
        try {
          await supabase
            .from("chat_threads")
            .update({ metadata: nextMeta })
            .eq("id", thread.id)
            .eq("store_id", params.storeId);
        } catch (fallbackCatchErr) {
          console.warn(
            "[VitalityAI] Exceção ao persistir fallback de vitalidade:",
            fallbackCatchErr instanceof Error ? fallbackCatchErr.message : String(err),
          );
        }
      }
    }

    items.push({
      threadId: thread.id,
      contactName: String(thread.guest_name || thread.primary_phone_e164 || "Cliente"),
      phone: thread.primary_phone_e164 || null,
      department: String(thread.department || "geral"),
      leadId: thread.lead_id || null,
      deterministicState: recomputed.state,
      badgeLabel: recomputed.badgeLabel,
      elapsedMinutes: recomputed.elapsedMinutes,
      elapsedLabel: recomputed.elapsedLabel,
      lastMessagePreview: preview ? String(preview).slice(0, 140) : null,
      lastMessageIsStaff: lastIsStaff,
      aiDiagnosis: diagnosis,
    });
  }

  return {
    analyzedCount: items.length,
    usedAiCount,
    items,
  };
}
