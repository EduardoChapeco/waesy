/**
 * @fileoverview Helpers puros para coalescing de Realtime e patching incremental da fila de conversas.
 * Evita tempestades de re-fetch (`reloadThreads`) durante sincronizacoes e rajadas de mensagens.
 */

import { computeThreadSlaStatus } from "./sla-metrics";
import { deduplicateInboxThreads, isThreadMergedDuplicate } from "./whatsapp-thread-dedupe";

export interface CoalescedController {
  schedule: (delayMs?: number) => void;
  flushNow: () => void;
  cancel: () => void;
}

/**
 * Agrupa multiplos gatilhos em uma janela minima (`minDelayMs`) sem descartar o ultimo disparo.
 */
export function createCoalescedController(
  task: () => void | Promise<void>,
  defaultDelayMs = 1500,
): CoalescedController {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pendingWhileRunning = false;

  const run = async () => {
    timer = null;
    if (running) {
      pendingWhileRunning = true;
      return;
    }
    running = true;
    try {
      await task();
    } finally {
      running = false;
      if (pendingWhileRunning) {
        pendingWhileRunning = false;
        schedule(defaultDelayMs);
      }
    }
  };

  const schedule = (delayMs = defaultDelayMs) => {
    if (timer) return;
    timer = setTimeout(() => {
      void run();
    }, Math.max(250, delayMs));
  };

  const flushNow = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    void run();
  };

  const cancel = () => {
    pendingWhileRunning = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return { schedule, flushNow, cancel };
}

function resolveMediaPreviewLabel(messageType?: string | null, fallback = "Nova mensagem"): string {
  switch (String(messageType || "").toLowerCase()) {
    case "image":
      return "[Imagem]";
    case "video":
      return "[Vídeo]";
    case "audio":
      return "[Áudio]";
    case "document":
      return "[Documento]";
    case "sticker":
      return "[Figurinha]";
    default:
      return fallback;
  }
}

export function patchThreadListOnMessageInsert<T extends Record<string, any>>(
  prev: T[],
  newMsg: Record<string, any>,
  isInternalMsg: boolean,
): T[] {
  const target = prev.find((t) => t.id === newMsg.thread_id);
  if (!target) return prev;

  const msgIso = String(newMsg.created_at || new Date().toISOString());
  if (isInternalMsg) {
    return [
      { ...target, updated_at: msgIso },
      ...prev.filter((t) => t.id !== newMsg.thread_id),
    ];
  }

  const cleanPreview =
    typeof newMsg.message === "string" && newMsg.message.trim() && !newMsg.message.startsWith("waesy-msg:")
      ? newMsg.message
      : resolveMediaPreviewLabel(newMsg.message_type, target.last_message || "Nova mensagem");

  const nextCustomerAt = !newMsg.is_staff_reply && !target.is_group && !target.is_channel
    ? msgIso
    : target.last_customer_message_at;
  const nextStaffAt = newMsg.is_staff_reply ? msgIso : target.last_staff_reply_at;
  const nextIsStaff = Boolean(newMsg.is_staff_reply);
  const nextSla = computeThreadSlaStatus({
    status: target.status,
    threadType: target.thread_type,
    contextType: target.context_type,
    entityId: target.entity_id,
    isGroup: target.is_group,
    isChannel: target.is_channel,
    metadata: target.metadata,
    totalMessages: Math.max(1, Number(target.total_messages || 0) + 1),
    lastCustomerMessageAt: nextCustomerAt,
    lastStaffReplyAt: nextStaffAt,
    lastMessageAt: msgIso,
    isLastReplyStaff: nextIsStaff,
    departmentSlaMinutes: target.sla_minutes || 15,
  });

  const updated: T = {
    ...target,
    last_message: cleanPreview,
    last_message_at: msgIso,
    is_last_reply_staff: nextIsStaff,
    last_message_is_staff: nextIsStaff,
    last_customer_message_at: nextCustomerAt,
    last_staff_reply_at: nextStaffAt,
    total_messages: Math.max(1, Number(target.total_messages || 0) + 1),
    waiting_for_reply: nextSla.waitingForReply,
    waiting_minutes: nextSla.waitingMinutes,
    sla_status: nextSla.slaStatus,
    is_forgotten_today: nextSla.isForgottenToday,
    vitality: nextSla.vitality,
    updated_at: msgIso,
  };

  return [updated, ...prev.filter((t) => t.id !== newMsg.thread_id)];
}

export function patchThreadListOnThreadUpdate<T extends Record<string, any>>(
  prev: T[],
  updatedRow: Record<string, any>,
): T[] {
  if (updatedRow.status === "archived" || isThreadMergedDuplicate(updatedRow)) {
    return prev.filter((t) => t.id !== updatedRow.id);
  }

  const mapped = prev.map((t) => {
    if (t.id !== updatedRow.id) return t;
    const nextMeta =
      updatedRow.metadata && typeof updatedRow.metadata === "object"
        ? updatedRow.metadata
        : t.metadata;
    const rawPreview = typeof updatedRow.last_message_text === "string" ? updatedRow.last_message_text.trim() : "";
    const nextPreview = rawPreview && !rawPreview.startsWith("waesy-msg:") ? rawPreview : t.last_message;
    const nextIsGroup = Boolean(
      t.is_group || updatedRow.thread_type === "group" || nextMeta?.is_group,
    );
    const nextIsChannel = Boolean(
      t.is_channel || updatedRow.thread_type === "channel" || nextMeta?.is_channel,
    );
    const nextName =
      nextIsGroup
        ? (updatedRow.group_subject || nextMeta?.group_subject || updatedRow.guest_name || t.customer?.full_name)
        : (updatedRow.guest_name || t.customer?.full_name);

    const nextStatus = updatedRow.status ?? t.status;
    const nextLastMsgAt = updatedRow.last_message_at ?? t.last_message_at;
    const nextLastCustomerAt =
      updatedRow.last_customer_message_at !== undefined
        ? updatedRow.last_customer_message_at
        : t.last_customer_message_at;
    const nextLastStaffAt =
      updatedRow.last_staff_reply_at !== undefined
        ? updatedRow.last_staff_reply_at
        : t.last_staff_reply_at;
    const nextIsLastReplyStaff =
      typeof updatedRow.last_message_is_staff === "boolean"
        ? updatedRow.last_message_is_staff
        : t.is_last_reply_staff;

    const nextSla = computeThreadSlaStatus({
      status: nextStatus,
      threadType: updatedRow.thread_type ?? t.thread_type,
      contextType: updatedRow.context_type ?? t.context_type,
      entityId: updatedRow.entity_id ?? t.entity_id,
      isGroup: nextIsGroup,
      isChannel: nextIsChannel,
      metadata: nextMeta,
      totalMessages: t.total_messages,
      lastCustomerMessageAt: nextLastCustomerAt,
      lastStaffReplyAt: nextLastStaffAt,
      lastMessageAt: nextLastMsgAt,
      isLastReplyStaff: nextIsLastReplyStaff,
      departmentSlaMinutes: t.sla_minutes || 15,
    });

    return {
      ...t,
      status: nextStatus,
      department: updatedRow.department ?? t.department,
      priority: updatedRow.priority ?? t.priority,
      assigned_to_profile_id: updatedRow.assigned_to_profile_id ?? t.assigned_to_profile_id,
      tags: Array.isArray(updatedRow.tags) ? updatedRow.tags : t.tags,
      internal_notes: updatedRow.internal_notes ?? t.internal_notes,
      lead_id: updatedRow.lead_id ?? t.lead_id,
      is_group: nextIsGroup,
      is_channel: nextIsChannel,
      last_message: nextPreview,
      last_message_at: nextLastMsgAt,
      last_customer_message_at: nextLastCustomerAt,
      last_staff_reply_at: nextLastStaffAt,
      is_last_reply_staff: nextIsLastReplyStaff,
      last_message_is_staff: nextIsLastReplyStaff,
      waiting_for_reply: nextSla.waitingForReply,
      waiting_minutes: nextSla.waitingMinutes,
      sla_status: nextSla.slaStatus,
      is_forgotten_today: nextSla.isForgottenToday,
      vitality: nextSla.vitality,
      updated_at: nextLastMsgAt ?? updatedRow.updated_at ?? t.updated_at,
      metadata: nextMeta,
      avatar_url: nextMeta?.avatar_url || t.avatar_url,
      customer: {
        ...(t.customer || {}),
        ...(nextName ? { full_name: nextName } : {}),
        ...(nextMeta?.avatar_url ? { avatar_url: nextMeta.avatar_url } : {}),
      },
    };
  });

  const deduped = deduplicateInboxThreads(mapped).threads;
  if (!updatedRow.last_message_at) return deduped;
  return [...deduped].sort((a, b) => {
    const aTs = Date.parse(String(a.last_message_at || a.updated_at || "")) || 0;
    const bTs = Date.parse(String(b.last_message_at || b.updated_at || "")) || 0;
    return bTs - aTs;
  });
}
