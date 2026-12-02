import { randomUUID } from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import { encryptConversationMessageForThread } from "@/lib/conversation-crypto.server";
import { sendWithWhatsAppAdapter, sendWhatsAppPresence, OutboundAdapterError, type OutboundInstance } from "./whatsapp-outbound-adapters.server";

const MAX_BACKOFF_SECONDS = 60 * 60;

type ClaimedOutbox = {
  id: string;
  store_id: string;
  thread_id: string | null;
  channel_instance_id: string | null;
  provider: string;
  recipient_phone: string;
  message_type: string;
  idempotency_key?: string | null;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

type CircuitPermit = { allowed: boolean; circuit_state: string; retry_after_seconds: number };

export type WhatsAppWorkerResult = {
  workerId: string;
  claimed: number;
  accepted: number;
  retryableFailures: number;
  permanentFailures: number;
  deadLettered: number;
  skipped: number;
  circuitOpen: number;
};

function backoffSeconds(attempt: number): number {
  if (attempt <= 1) return 8 + Math.floor(Math.random() * 4);
  const base = Math.min(MAX_BACKOFF_SECONDS, 30 * 2 ** Math.max(0, attempt - 2));
  return base + Math.floor(Math.random() * Math.min(30, Math.max(1, base / 4)));
}

function errorText(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 1000);
  if (value instanceof Error) return value.message.slice(0, 1000);
  try { return JSON.stringify(value).slice(0, 1000); } catch { return "Erro desconhecido"; }
}

async function touchWorkerHeartbeat(
  db: ReturnType<typeof getServerClient>,
  workerId: string,
  patch: { status: "starting" | "running" | "degraded" | "idle" | "failed"; lastRunAt?: string; lastResult?: WhatsAppWorkerResult; lastError?: string | null },
) {
  const { error } = await db.from("whatsapp_worker_heartbeats").upsert({
    worker_id: workerId,
    status: patch.status,
    last_seen_at: new Date().toISOString(),
    last_run_at: patch.lastRunAt,
    last_result: patch.lastResult || {},
    last_error: patch.lastError || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "worker_id" });
  if (error) console.warn("[whatsapp-worker] heartbeat não persistido:", error.message);
}

async function refreshCampaignProgress(db: ReturnType<typeof getServerClient>, outboxId: string) {
  const { data: recipient } = await db.from("whatsapp_campaign_recipients").select("campaign_id").eq("outbox_id", outboxId).maybeSingle();
  if (!recipient?.campaign_id) return;
  const { count: pending } = await db.from("whatsapp_campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", recipient.campaign_id).in("status", ["eligible", "queued"]);
  if ((pending || 0) > 0) return;
  const { count: failed } = await db.from("whatsapp_campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", recipient.campaign_id).eq("status", "failed");
  await db.from("whatsapp_campaigns").update({ status: (failed || 0) > 0 ? "failed" : "completed", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", recipient.campaign_id).in("status", ["running", "paused"]);
}
async function recordAttempt(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox, workerId: string, data: {
  outcome: "accepted" | "retryable_failure" | "permanent_failure" | "dead_letter" | "skipped";
  httpStatus?: number;
  externalMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  durationMs: number;
  metadata?: Record<string, unknown>;
}) {
  const { error } = await db.from("whatsapp_outbox_attempts").insert({
    outbox_id: row.id,
    store_id: row.store_id,
    worker_id: workerId,
    attempt_number: row.attempts,
    provider: row.provider,
    outcome: data.outcome,
    http_status: data.httpStatus ?? null,
    external_message_id: data.externalMessageId ?? null,
    error_code: data.errorCode ?? null,
    error_message: data.errorMessage ? data.errorMessage.slice(0, 1000) : null,
    duration_ms: Math.max(0, Math.round(data.durationMs || 0)),
    metadata: data.metadata ?? {},
  });
  if (error) {
    console.warn("[whatsapp-worker] falha ao registrar whatsapp_outbox_attempts:", error.message);
  }
}

async function acquireCircuitPermit(db: ReturnType<typeof getServerClient>, instanceId: string, workerId: string): Promise<CircuitPermit> {
  const { data, error } = await db.rpc("acquire_whatsapp_provider_circuit", { p_instance_id: instanceId, p_worker_id: workerId });
  if (error) throw new OutboundAdapterError("CIRCUIT_STATE_UNAVAILABLE", `Circuit breaker indisponível: ${error.message}`, true);
  const permit = (Array.isArray(data) ? data[0] : data) as CircuitPermit | null;
  if (!permit) throw new OutboundAdapterError("CIRCUIT_STATE_UNAVAILABLE", "Circuit breaker não retornou permissão", true);
  return permit;
}

async function recordCircuitResult(db: ReturnType<typeof getServerClient>, instanceId: string, workerId: string, success: boolean, error?: OutboundAdapterError | null) {
  const { error: rpcError } = await db.rpc("record_whatsapp_provider_circuit_result", {
    p_instance_id: instanceId,
    p_worker_id: workerId,
    p_success: success,
    p_error_code: error?.code || null,
    p_error_message: error?.message || null,
  });
  if (rpcError) console.warn("[whatsapp-worker] resultado do circuit breaker não persistido:", rpcError.message);
}

async function deferCircuitOpen(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox, workerId: string, permit: CircuitPermit, durationMs: number) {
  const nextAttemptAt = new Date(Date.now() + Math.max(1, permit.retry_after_seconds) * 1000).toISOString();
  await db.from("whatsapp_outbox").update({ status: "failed", next_attempt_at: nextAttemptAt, locked_by: null, locked_at: null, last_error_code: "CIRCUIT_OPEN", last_error_message: `Provider temporariamente bloqueado (${permit.circuit_state})`, updated_at: new Date().toISOString() }).eq("id", row.id).eq("locked_by", workerId);
  await recordAttempt(db, row, workerId, { outcome: "skipped", errorCode: "CIRCUIT_OPEN", errorMessage: `Provider temporariamente bloqueado (${permit.circuit_state})`, durationMs, metadata: { circuit_state: permit.circuit_state, retry_after_seconds: permit.retry_after_seconds } });
}

async function resolveTargetChatMessageId(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox): Promise<string | null> {
  if (!row.thread_id) return null;
  if (typeof row.payload?.chat_message_id === "string" && row.payload.chat_message_id.trim()) {
    return row.payload.chat_message_id.trim();
  }
  const rawIdem = typeof (row as Record<string, unknown>).idempotency_key === "string"
    ? String((row as Record<string, unknown>).idempotency_key)
    : null;
  if (rawIdem && rawIdem.startsWith("chat_msg:")) {
    return rawIdem.slice("chat_msg:".length);
  }
  const { data: outboxMeta } = await db
    .from("whatsapp_outbox")
    .select("idempotency_key")
    .eq("id", row.id)
    .maybeSingle();
  if (outboxMeta?.idempotency_key && outboxMeta.idempotency_key.startsWith("chat_msg:")) {
    return outboxMeta.idempotency_key.slice("chat_msg:".length);
  }
  // Não faz fallback cego para a última mensagem da thread para nunca corromper mensagens internas/whispers não relacionadas.
  return null;
}

async function finalizeFailure(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox, workerId: string, data: {
  retryable: boolean;
  errorCode: string;
  errorMessage: string;
  httpStatus?: number;
  durationMs: number;
}) {
  const deadLetter = !data.retryable || row.attempts >= row.max_attempts;
  const nextAttemptAt = new Date(Date.now() + backoffSeconds(row.attempts) * 1000).toISOString();
  const nowIso = new Date().toISOString();
  await db.from("whatsapp_outbox").update({
    status: deadLetter ? "dead_letter" : "failed",
    next_attempt_at: nextAttemptAt,
    locked_by: null,
    locked_at: null,
    last_error_code: data.errorCode,
    last_error_message: data.errorMessage,
    updated_at: nowIso,
  }).eq("id", row.id).eq("locked_by", workerId);
  await db.from("whatsapp_campaign_recipients").update({
    status: "failed",
    error_code: data.errorCode,
    error_message: data.errorMessage,
    updated_at: nowIso,
  }).eq("outbox_id", row.id);
  if (row.thread_id) {
    try {
      const targetMsgId = await resolveTargetChatMessageId(db, row);
      if (targetMsgId) {
        const { data: existingMsg } = await db.from("chat_messages").select("id, payload, external_message_id").eq("id", targetMsgId).maybeSingle();
        if (existingMsg && !existingMsg.external_message_id) {
          const currentPayload = (existingMsg.payload && typeof existingMsg.payload === "object" ? existingMsg.payload : {}) as Record<string, unknown>;
          await db.from("chat_messages").update({
            delivery_status: "failed",
            failed_at: nowIso,
            error_code: data.errorCode,
            error_message: data.errorMessage,
            payload: {
              ...currentPayload,
              delivery_state: deadLetter ? "dead_letter" : data.retryable ? "retry_scheduled" : "permanent_failure",
              outbox_id: row.id,
              attempts: row.attempts,
              max_attempts: row.max_attempts,
              next_attempt_at: deadLetter ? null : nextAttemptAt,
              last_error_code: data.errorCode,
              last_error_message: data.errorMessage,
            },
          }).eq("id", existingMsg.id);
        }
      }
    } catch (chatMsgUpdateErr) {
      console.warn("[whatsapp-worker] falha ao atualizar status de erro na chat_messages:", errorText(chatMsgUpdateErr));
    }
  }
  if (deadLetter) {
    await refreshCampaignProgress(db, row.id);
    const schedId =
      typeof row.payload?.scheduled_message_id === "string"
        ? row.payload.scheduled_message_id
        : typeof (row as Record<string, unknown>).idempotency_key === "string" &&
            String((row as Record<string, unknown>).idempotency_key).startsWith("scheduled_msg:")
          ? String((row as Record<string, unknown>).idempotency_key).slice("scheduled_msg:".length)
          : null;
    if (schedId) {
      await db
        .from("whatsapp_scheduled_messages")
        .update({
          status: "failed",
          error_message: data.errorMessage.slice(0, 500),
          updated_at: nowIso,
        })
        .eq("id", schedId);
    }
  }
  await recordAttempt(db, row, workerId, {
    outcome: deadLetter ? "dead_letter" : data.retryable ? "retryable_failure" : "permanent_failure",
    httpStatus: data.httpStatus,
    errorCode: data.errorCode,
    errorMessage: data.errorMessage,
    durationMs: data.durationMs,
  });
  return deadLetter;
}

async function resolveInstance(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox): Promise<OutboundInstance> {
  const { isWhatsAppInstanceTrulyConnected } = await import(
    "@/lib/whatsapp/whatsapp-connection-ssot.server"
  );
  const selectCols =
    "id, store_id, provider, instance_key, external_instance_id, phone_number_id, public_config, secret_payload_encrypted, is_active, status";
  if (row.channel_instance_id) {
    const { data, error } = await db
      .from("whatsapp_channel_instances")
      .select(selectCols)
      .eq("id", row.channel_instance_id)
      .eq("store_id", row.store_id)
      .eq("provider", row.provider)
      .eq("is_active", true)
      .maybeSingle();
    if (error || !data || !isWhatsAppInstanceTrulyConnected(data)) {
      throw new OutboundAdapterError(
        "INVALID_CHANNEL_INSTANCE",
        "Instância outbound ausente, desconectada ou incompatível com a loja",
        false,
      );
    }
    return data as OutboundInstance;
  }
  const { data, error } = await db
    .from("whatsapp_channel_instances")
    .select(selectCols)
    .eq("store_id", row.store_id)
    .eq("provider", row.provider)
    .eq("is_active", true)
    .eq("status", "connected")
    .limit(2);
  const connectedList = (Array.isArray(data) ? data : []).filter((inst) =>
    isWhatsAppInstanceTrulyConnected(inst),
  );
  if (error || connectedList.length !== 1) {
    throw new OutboundAdapterError(
      "AMBIGUOUS_CHANNEL_INSTANCE",
      "Item sem instância conectada: é necessário exatamente uma instância WhatsApp conectada compatível",
      false,
    );
  }
  return connectedList[0] as OutboundInstance;
}

async function processClaimedRow(db: ReturnType<typeof getServerClient>, row: ClaimedOutbox, workerId: string): Promise<"accepted" | "retryable_failure" | "permanent_failure" | "dead_letter" | "skipped"> {
  const startedAt = Date.now();
  try {
    const targetChatMsgId = await resolveTargetChatMessageId(db, row);
    if (row.attempts > 1 && targetChatMsgId) {
      const { data: alreadyReconciled } = await db
        .from("chat_messages")
        .select("id, external_message_id")
        .eq("id", targetChatMsgId)
        .maybeSingle();
      if (alreadyReconciled?.external_message_id) {
        await db.from("whatsapp_outbox").update({
          status: "accepted",
          external_message_id: alreadyReconciled.external_message_id,
          locked_by: null,
          locked_at: null,
          last_error_code: null,
          last_error_message: null,
          updated_at: new Date().toISOString(),
        }).eq("id", row.id);
        await recordAttempt(db, row, workerId, {
          outcome: "accepted",
          externalMessageId: alreadyReconciled.external_message_id,
          durationMs: Date.now() - startedAt,
          metadata: { reconciled_before_retry: true },
        });
        return "accepted";
      }
    }
    // Barreira Absoluta de Opt-Out: nunca enviar campanhas, prospecção, follow-up ou IA para contatos que solicitaram saída
    const msgOrigin = typeof row.payload?.origin === "string" ? row.payload.origin : "";
    const isExemptDirectOrTransactional =
      msgOrigin === "waesy_panel" ||
      msgOrigin === "opt_out_confirmation" ||
      msgOrigin === "transactional_otp";
    if (!isExemptDirectOrTransactional) {
      let optedOut = false;
      if (row.thread_id) {
        const { data: thRow } = await db
          .from("chat_threads")
          .select("metadata")
          .eq("id", row.thread_id)
          .eq("store_id", row.store_id)
          .maybeSingle();
        if ((thRow?.metadata as Record<string, unknown> | null)?.whatsapp_opt_out === true) {
          optedOut = true;
        }
      }
      const digits = String(row.recipient_phone || "").replace(/\D/g, "");
      if (!optedOut && digits.length >= 8) {
        const suffix8 = digits.slice(-8);
        const [leadOpt, custOpt, identOpt] = await Promise.all([
          db
            .from("leads_crm")
            .select("id")
            .eq("store_id", row.store_id)
            .eq("whatsapp_opt_out", true)
            .ilike("phone", `%${suffix8}%`)
            .limit(1),
          db
            .from("customers_crm")
            .select("id")
            .eq("store_id", row.store_id)
            .eq("whatsapp_opt_out", true)
            .ilike("phone", `%${suffix8}%`)
            .limit(1),
          db
            .from("whatsapp_contact_identities")
            .select("id")
            .eq("store_id", row.store_id)
            .eq("consent_status", "opted_out")
            .ilike("phone_e164", `%${suffix8}%`)
            .limit(1),
        ]);
        if (
          (leadOpt.data && leadOpt.data.length > 0) ||
          (custOpt.data && custOpt.data.length > 0) ||
          (identOpt.data && identOpt.data.length > 0)
        ) {
          optedOut = true;
        }
      }
      if (optedOut) {
        throw new OutboundAdapterError(
          "OPT_OUT_SUPPRESSED",
          "Envio bloqueado automaticamente: contato solicitou opt-out/remoção de mensagens.",
          false,
        );
      }
    }

    // Respeito real ao expediente comercial para campanhas com guardrail anti-ban ativo
    if (row.payload?.respect_business_hours === true && !isExemptDirectOrTransactional) {
      try {
        const [{ loadStoreRoutingSnapshot }, { resolveAutoRouteForIncomingMessage, computeNextShiftStartIso }] =
          await Promise.all([
            import("@/services/attendance-routing-engine.server"),
            import("@/lib/atendimento/auto-routing-schedule"),
          ]);
        const snapshot = await loadStoreRoutingSnapshot(db, row.store_id);
        const decision = resolveAutoRouteForIncomingMessage({
          sectorSchedules: snapshot.sectors,
          agentSchedules: [],
          companySchedule: snapshot.companySchedule,
          holidays: snapshot.holidays,
          activeLoadByAgentId: {},
          timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
        });
        if (decision.mode === "after_hours") {
          const nextShiftIso = computeNextShiftStartIso({
            companySchedule: snapshot.companySchedule,
            holidays: snapshot.holidays,
            timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
          });
          await db
            .from("whatsapp_outbox")
            .update({
              status: "pending",
              next_attempt_at: nextShiftIso,
              locked_by: null,
              locked_at: null,
              last_error_code: "OUTSIDE_BUSINESS_HOURS_DEFERRED",
              last_error_message: `Envio adiado para o próximo expediente (${nextShiftIso}).`,
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id)
            .eq("locked_by", workerId);
          return "skipped";
        }
      } catch {
        // segue envio caso snapshot não esteja disponível em ambiente de teste leve
      }
    }

    const instance = await resolveInstance(db, row);
    const permit = await acquireCircuitPermit(db, instance.id, workerId);
    if (!permit.allowed) {
      await deferCircuitOpen(db, row, workerId, permit, Date.now() - startedAt);
      return "skipped";
    }
    if (msgOrigin === "ai_autonomous" || msgOrigin === "ai_autonomous_voice" || msgOrigin === "ai_sandbox" || msgOrigin === "ai_sandbox_voice" || row.payload?.simulate_presence === true) {
      const presenceType = row.message_type === "audio" ? "recording" : "composing";
      const rawDelay =
        row.message_type === "audio"
          ? (typeof row.payload?.recording_delay_ms === "number" ? row.payload.recording_delay_ms : row.payload?.typing_delay_ms)
          : row.payload?.typing_delay_ms;
      const delayMs = typeof rawDelay === "number" ? rawDelay : (row.message_type === "audio" ? 2200 : 1600);
      await sendWhatsAppPresence(instance, row.recipient_phone, presenceType, delayMs).catch(() => false);
    }
    const result = await sendWithWhatsAppAdapter(instance, { recipientPhone: row.recipient_phone, messageType: row.message_type, payload: row.payload });
    await recordCircuitResult(db, instance.id, workerId, true);
    const nowIso = new Date().toISOString();
    await db.from("whatsapp_outbox").update({ status: "accepted", channel_instance_id: instance.id, external_message_id: result.externalMessageId, locked_by: null, locked_at: null, last_error_code: null, last_error_message: null, updated_at: nowIso }).eq("id", row.id).eq("locked_by", workerId);
    await db.from("whatsapp_campaign_recipients").update({ status: "accepted", external_message_id: result.externalMessageId, error_code: null, error_message: null, updated_at: nowIso }).eq("outbox_id", row.id);
    await refreshCampaignProgress(db, row.id);
    await db.from("whatsapp_delivery_events").upsert({ store_id: row.store_id, phone_number_id: instance.phone_number_id || instance.instance_key, external_message_id: result.externalMessageId, delivery_status: "accepted", recipient_phone: row.recipient_phone, payload: result.response, occurred_at: nowIso }, { onConflict: "store_id,external_message_id,delivery_status" });
    if (row.thread_id) {
      const text = typeof row.payload.text === "string" && row.payload.text.trim()
        ? row.payload.text
        : typeof row.payload.caption === "string" && row.payload.caption.trim()
          ? row.payload.caption
          : `[${row.message_type}]`;
      const resolvedChannel = row.provider === "instagram_graph_api" ? "instagram" : "whatsapp";
      const outboxMediaUrl =
        typeof row.payload.media_url === "string" && row.payload.media_url.trim()
          ? row.payload.media_url.trim()
          : typeof row.payload.audio_url === "string" && row.payload.audio_url.trim()
            ? row.payload.audio_url.trim()
            : null;
      const preservedOrigin =
        typeof row.payload.origin === "string" && row.payload.origin.trim()
          ? row.payload.origin.trim()
          : "waesy_panel";
      if (targetChatMsgId) {
        const { data: existingRow } = await db.from("chat_messages").select("id, payload").eq("id", targetChatMsgId).maybeSingle();
        const existingPayload = (existingRow?.payload && typeof existingRow.payload === "object" ? existingRow.payload : {}) as Record<string, unknown>;
        await db
          .from("chat_messages")
          .update({
            external_message_id: result.externalMessageId,
            provider_message_id: result.externalMessageId,
            provider_name: row.provider,
            provider: row.provider,
            delivery_status: "accepted",
            sent_at: nowIso,
            failed_at: null,
            error_code: null,
            error_message: null,
            payload: {
              ...existingPayload,
              origin: existingPayload.origin || preservedOrigin,
              delivery_state: "accepted",
              outbox_id: row.id,
              instance_id: instance.id,
              message_id: result.externalMessageId,
            },
          })
          .eq("id", targetChatMsgId);
        if (row.thread_id) {
          await db
            .from("chat_threads")
            .update({
              last_staff_reply_at: nowIso,
              last_message_is_staff: true,
              updated_at: nowIso,
            } as any)
            .eq("id", row.thread_id)
            .then(() => null, () => null);
        }
      } else {
        const { error: msgInsertErr } = await db.from("chat_messages").insert({
          store_id: row.store_id,
          thread_id: row.thread_id,
          message: text,
          message_type: row.message_type,
          is_staff_reply: true,
          channel: resolvedChannel,
          is_encrypted: false,
          encryption_version: 1,
          provider: row.provider,
          provider_name: row.provider,
          provider_message_id: result.externalMessageId,
          external_message_id: result.externalMessageId,
          idempotency_key: `wpp_out:${row.store_id}:${row.idempotency_key || row.id}`,
          delivery_status: "accepted",
          occurred_at: nowIso,
          sent_at: nowIso,
          attachments: outboxMediaUrl ? [outboxMediaUrl] : [],
          payload: {
            channel: resolvedChannel,
            origin: preservedOrigin,
            delivery_state: "accepted",
            outbox_id: row.id,
            provider: row.provider,
            instance_id: instance.id,
            to: row.recipient_phone,
            message_id: result.externalMessageId,
            ...(typeof row.payload.agent_slug === "string" ? { agent_slug: row.payload.agent_slug } : {}),
            ...(typeof row.payload.intent === "string" ? { intent: row.payload.intent } : {}),
            ...(typeof row.payload.transcript === "string" ? { transcript: row.payload.transcript } : {}),
            ...(row.payload.voice_note === true || row.payload.ptt === true ? { voice_note: true, ptt: true } : {}),
            ...(outboxMediaUrl
              ? {
                  media: {
                    type: row.message_type,
                    url: outboxMediaUrl,
                    mimetype: typeof row.payload.mimetype === "string" ? row.payload.mimetype : undefined,
                    ...(typeof row.payload.storage_path === "string"
                      ? { storage_bucket: "chat-media-private", storage_path: row.payload.storage_path, hydrated_at: nowIso }
                      : {}),
                  },
                }
              : {}),
          },
        });
        await db
          .from("chat_threads")
          .update({
            last_message_at: nowIso,
            last_staff_reply_at: nowIso,
            last_message_is_staff: true,
            last_message_text: (row.message_type === "audio" ? `[Nota de voz IA]: ${text}` : text).slice(0, 280),
            updated_at: nowIso,
          } as any)
          .eq("id", row.thread_id);
      }
    }
    const schedId =
      typeof row.payload?.scheduled_message_id === "string"
        ? row.payload.scheduled_message_id
        : typeof (row as Record<string, unknown>).idempotency_key === "string" &&
            String((row as Record<string, unknown>).idempotency_key).startsWith("scheduled_msg:")
          ? String((row as Record<string, unknown>).idempotency_key).slice("scheduled_msg:".length)
          : null;
    if (schedId) {
      await db
        .from("whatsapp_scheduled_messages")
        .update({
          status: "sent",
          sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", schedId);
    }
    await recordAttempt(db, row, workerId, { outcome: "accepted", externalMessageId: result.externalMessageId, httpStatus: result.httpStatus, durationMs: Date.now() - startedAt, metadata: { channel_instance_id: instance.id } });
    return "accepted";
  } catch (error) {
    const adapterError = error instanceof OutboundAdapterError ? error : null;
    const message = errorText(error);
    if (adapterError?.retryable && adapterError.code !== "CIRCUIT_STATE_UNAVAILABLE") {
      try {
        const instance = await resolveInstance(db, row);
        await recordCircuitResult(db, instance.id, workerId, false, adapterError);
      } catch (circuitError) {
        console.warn("[whatsapp-worker] falha ao registrar erro no circuit breaker:", errorText(circuitError));
      }
    }
    const deadLetter = await finalizeFailure(db, row, workerId, { retryable: adapterError?.retryable ?? true, errorCode: adapterError?.code || "NETWORK_OR_TIMEOUT", errorMessage: message, httpStatus: adapterError?.httpStatus, durationMs: Date.now() - startedAt });
    return deadLetter ? "dead_letter" : adapterError?.retryable === false ? "permanent_failure" : "retryable_failure";
  }
}

/** Executa um lote. O scheduler/cron deve chamar esta função sem sessão de usuário. */
export async function runWhatsAppOutboxWorker(options?: {
  workerId?: string;
  batchSize?: number;
  leaseSeconds?: number;
}): Promise<WhatsAppWorkerResult> {
  const workerId = options?.workerId || `wa-worker-${randomUUID()}`;
  const db = getServerClient();
  const runStartedAt = new Date().toISOString();
  await touchWorkerHeartbeat(db, workerId, { status: "running", lastRunAt: runStartedAt });

  // Promove campanhas agendadas vencidas (status = 'scheduled') e mensagens agendadas para o outbox
  try {
    const dueIso = new Date().toISOString();
    const { data: dueCampaigns } = await db
      .from("whatsapp_campaigns")
      .select("id, store_id")
      .eq("status", "scheduled")
      .not("scheduled_at", "is", null)
      .lte("scheduled_at", dueIso)
      .limit(5);
    if (dueCampaigns && dueCampaigns.length > 0) {
      const { executeLaunchWhatsAppCampaign } = await import("./whatsapp-automation.functions");
      for (const camp of dueCampaigns) {
        if (camp?.id && camp?.store_id) {
          await executeLaunchWhatsAppCampaign(db, String(camp.store_id), String(camp.id)).catch((err) => {
            console.warn("[whatsapp-worker] falha ao promover campanha agendada:", errorText(err));
          });
        }
      }
    }
  } catch {
    // resiliente caso tabela nao exista em mocks leves
  }

  // Promove mensagens agendadas com prazo atingido para a fila ativa de outbox
  try {
    const nowIso = new Date().toISOString();
    const { data: dueScheduled } = await db
      .from("whatsapp_scheduled_messages")
      .select("id, store_id, thread_id, channel_instance_id, recipient_phone, message_text")
      .eq("status", "scheduled")
      .lte("scheduled_for", nowIso)
      .limit(20);

    if (dueScheduled && dueScheduled.length > 0) {
      for (const item of dueScheduled) {
        let targetInstanceId: string | null = item.channel_instance_id || null;
        let targetProvider: string | null = null;

        if (!targetInstanceId && item.thread_id) {
          const { data: th } = await db
            .from("chat_threads")
            .select("channel_instance_id")
            .eq("id", item.thread_id)
            .maybeSingle();
          if (th?.channel_instance_id) targetInstanceId = th.channel_instance_id;
        }

        if (targetInstanceId) {
          const { data: inst } = await db
            .from("whatsapp_channel_instances")
            .select("id, provider, is_active")
            .eq("id", targetInstanceId)
            .eq("store_id", item.store_id)
            .maybeSingle();
          if (inst?.is_active) {
            targetProvider = inst.provider;
          } else {
            targetInstanceId = null;
          }
        }

        if (!targetInstanceId) {
          const { data: defInst } = await db
            .from("whatsapp_channel_instances")
            .select("id, provider")
            .eq("store_id", item.store_id)
            .eq("is_active", true)
            .order("is_default", { ascending: false })
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (defInst) {
            targetInstanceId = defInst.id;
            targetProvider = defInst.provider;
          }
        }

        if (!targetInstanceId || !targetProvider) {
          await db
            .from("whatsapp_scheduled_messages")
            .update({
              status: "failed",
              error_message: "Nenhuma instância WhatsApp ativa disponível para disparo agendado.",
              updated_at: nowIso,
            })
            .eq("id", item.id);
          continue;
        }

        const { error: upsertErr } = await db.from("whatsapp_outbox").upsert(
          {
            store_id: item.store_id,
            thread_id: item.thread_id,
            channel_instance_id: targetInstanceId,
            provider: targetProvider,
            idempotency_key: `scheduled_msg:${item.id}`,
            recipient_phone: item.recipient_phone,
            message_type: "text",
            payload: { text: item.message_text, scheduled_message_id: item.id },
            status: "pending",
          },
          { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
        );
        if (!upsertErr) {
          await db
            .from("whatsapp_scheduled_messages")
            .update({ status: "processing", updated_at: nowIso })
            .eq("id", item.id);
        }
      }
    }
  } catch (schedErr) {
    console.warn("[whatsapp-worker] promocoes de agendadas ignoradas:", schedErr);
  }

  const { data: claimed, error } = await db.rpc("claim_whatsapp_outbox", {
    p_worker_id: workerId,
    p_batch_size: Math.min(100, Math.max(1, options?.batchSize || 25)),
    p_lease_seconds: Math.min(3600, Math.max(30, options?.leaseSeconds || 300)),
  });
  if (error) {
    await touchWorkerHeartbeat(db, workerId, { status: "failed", lastRunAt: runStartedAt, lastError: error.message });
    throw new Error(`Falha ao reivindicar outbox WhatsApp: ${error.message}`);
  }

  const result: WhatsAppWorkerResult = { workerId, claimed: claimed?.length || 0, accepted: 0, retryableFailures: 0, permanentFailures: 0, deadLettered: 0, skipped: 0, circuitOpen: 0 };
  for (const rawRow of (claimed || []) as ClaimedOutbox[]) {
    await touchWorkerHeartbeat(db, workerId, { status: "running", lastRunAt: runStartedAt });
    const outcome = await processClaimedRow(db, rawRow, workerId);
    if (outcome === "accepted") result.accepted++;
    else if (outcome === "retryable_failure") result.retryableFailures++;
    else if (outcome === "permanent_failure") result.permanentFailures++;
    else if (outcome === "dead_letter") result.deadLettered++;
    else { result.skipped++; result.circuitOpen++; }
  }
  await touchWorkerHeartbeat(db, workerId, {
    status: result.retryableFailures || result.permanentFailures || result.deadLettered ? "degraded" : "idle",
    lastRunAt: runStartedAt,
    lastResult: result,
  });
  return result;
}

export interface WhatsAppOutboxHeartbeatSnapshot {
  workerStatus: "running" | "idle" | "degraded" | "failed" | "stale" | "unknown";
  lastSeenAt: string | null;
  pendingCount: number;
  failedCount: number;
  deadLetterCount: number;
  isHealthy: boolean;
}

/** Retorna snapshot leve de saúde da fila canônica `whatsapp_outbox` + worker heartbeat para a UI. */
export async function getWhatsAppOutboxHeartbeat(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
): Promise<WhatsAppOutboxHeartbeatSnapshot> {
  const [hbRes, pendingRes, failedRes, dlqRes] = await Promise.all([
    db
      .from("whatsapp_worker_heartbeats")
      .select("status, last_seen_at")
      .order("last_seen_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("whatsapp_outbox")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId)
      .in("status", ["pending", "processing"]),
    db
      .from("whatsapp_outbox")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId)
      .eq("status", "failed"),
    db
      .from("whatsapp_outbox")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId)
      .eq("status", "dead_letter"),
  ]);

  const lastSeenAt = hbRes?.data?.last_seen_at ? String(hbRes.data.last_seen_at) : null;
  const lastSeenMs = lastSeenAt ? Date.parse(lastSeenAt) : 0;
  const isStale = lastSeenMs > 0 && Date.now() - lastSeenMs > 5 * 60_000;
  const rawStatus = String(hbRes?.data?.status || "unknown") as WhatsAppOutboxHeartbeatSnapshot["workerStatus"];
  const workerStatus = isStale ? "stale" : rawStatus;
  const pendingCount = Number(pendingRes?.count || 0);
  const failedCount = Number(failedRes?.count || 0);
  const deadLetterCount = Number(dlqRes?.count || 0);

  return {
    workerStatus,
    lastSeenAt,
    pendingCount,
    failedCount,
    deadLetterCount,
    isHealthy: workerStatus !== "failed" && deadLetterCount === 0 && (pendingCount === 0 || !isStale),
  };
}
