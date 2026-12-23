/**
 * whatsapp-thread-canonical.server.ts — Roteador canônico único para criação, lookup e promoção
 * de threads de atendimento (WhatsApp Evolution/WaSender/Meta Cloud, Instagram, Marketplace, Web).
 *
 * Delega atomicamente à RPC `public.upsert_canonical_chat_thread(...)` no Postgres e possui fallback
 * determinístico em JS exclusivamente quando `db.rpc` não está disponível ou a RPC ainda não foi
 * migrada (ex: harnesses de teste unitário em memória).
 */

import type { getServerClient } from "@/lib/supabase";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
  computeWhatsAppThreadCanonicalKey,
  extractWhatsAppGroupJid,
  extractWhatsAppLidJid,
} from "@/lib/whatsapp-canonical-phone";
import { isThreadMergedDuplicate, pickCanonicalKeeperThread } from "@/lib/whatsapp-thread-dedupe";
import { mergeDuplicateChatThreadsSafe } from "@/services/whatsapp-thread-merge.server";

export type UpsertCanonicalChatThreadParams = {
  storeId: string;
  channel?: string | null;
  externalChatId?: string | null;
  phoneRaw?: string | null;
  lid?: string | null;
  contactName?: string | null;
  avatarUrl?: string | null;
  isGroup?: boolean;
  groupSubject?: string | null;
  metadata?: Record<string, any> | null;
  selectFields?: string;
  createInsertExtra?: Record<string, any>;
  existingThreadUpdate?: Record<string, any> | ((existing: Record<string, any>) => Record<string, any> | null);
  postRpcUpdate?: Record<string, any> | ((ctx: { thread: Record<string, any> | null; created: boolean }) => Record<string, any> | null);
  extraLookupMatch?: (candidate: Record<string, any>) => boolean;
};

export type UpsertCanonicalChatThreadResult = {
  thread_id: string;
  crm_customer_id: string | null;
  canonical_key: string | null;
  created: boolean;
  method: "rpc" | "fallback";
  thread: Record<string, any> | null;
};

function isMissingRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as any).code || "").trim();
  const msg = String((err as any).message || "").toLowerCase();
  if (code === "42883" || code === "PGRST202") return true;
  return (
    msg.includes("rpc unavailable") ||
    msg.includes("not implemented in mock") ||
    msg.includes("could not find the function") ||
    (msg.includes("function") && msg.includes("does not exist")) ||
    msg.includes("upsert_canonical_chat_thread")
  );
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as any).code || "").trim();
  const msg = String((err as any).message || "").toLowerCase();
  return code === "23505" || msg.includes("duplicate key") || msg.includes("unique constraint");
}

function isMissingOptionalColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as any).code || "").trim();
  const msg = String((err as any).message || "").toLowerCase();
  return code === "42703" || msg.includes("column") || msg.includes("does not exist");
}

function isRealDisplayName(raw?: string | null): boolean {
  const s = String(raw || "").trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  if (
    lower.endsWith("@lid") ||
    lower.endsWith("@s.whatsapp.net") ||
    lower.endsWith("@c.us") ||
    lower.endsWith("@g.us")
  ) {
    return false;
  }
  if (/^\+?[\d\s\-().]+$/.test(s)) return false;
  return (
    !["contato", "contato lid", "cliente", "grupo whatsapp", "whatsapp", "visitante"].includes(lower) &&
    !lower.startsWith("contato meta") &&
    !lower.startsWith("contato whatsapp")
  );
}

export async function upsertCanonicalChatThreadSafe(
  db: ReturnType<typeof getServerClient> | any,
  params: UpsertCanonicalChatThreadParams,
): Promise<UpsertCanonicalChatThreadResult> {
  const storeId = String(params.storeId || "").trim();
  if (!storeId) {
    throw new Error("storeId_required_for_upsert_canonical_chat_thread");
  }

  const channel = String(params.channel || "whatsapp").trim().toLowerCase() || "whatsapp";
  const isWhatsApp = channel === "whatsapp";
  const meta = params.metadata && typeof params.metadata === "object" ? { ...params.metadata } : {};
  const externalChatId = params.externalChatId ? String(params.externalChatId).trim() : null;
  const lid = isWhatsApp
    ? extractWhatsAppLidJid(params.lid) ||
      extractWhatsAppLidJid(externalChatId) ||
      extractWhatsAppLidJid(meta.whatsapp_lid) ||
      extractWhatsAppLidJid(meta.whatsapp_jid) ||
      null
    : null;

  const groupJidCandidate = isWhatsApp
    ? extractWhatsAppGroupJid(meta.group_jid) ||
      extractWhatsAppGroupJid(meta.whatsapp_jid) ||
      extractWhatsAppGroupJid(externalChatId) ||
      null
    : null;
  const extDigits = String(externalChatId || "").replace(/\D/g, "");
  const isGroup = isWhatsApp
    ? Boolean(params.isGroup) ||
      Boolean(groupJidCandidate) ||
      /^120363\d{10,}$/.test(extDigits)
    : Boolean(params.isGroup);
  const groupJid = isGroup
    ? groupJidCandidate || (/^120363\d{10,}$/.test(extDigits) ? `${extDigits}@g.us` : externalChatId?.toLowerCase() || null)
    : null;

  const phoneSeed = isGroup
    ? null
    : params.phoneRaw ||
      (isWhatsApp && !lid && externalChatId && !externalChatId.includes("@lid") ? externalChatId : null);
  const e164 = phoneSeed ? canonicalizeWhatsAppPhoneE164(phoneSeed) : null;
  const digits = e164 ? canonicalizeWhatsAppPhoneDigits(e164) : "";

  let canonicalKey: string | null = null;
  if (isWhatsApp) {
    canonicalKey = computeWhatsAppThreadCanonicalKey({
      storeId,
      contextType: "whatsapp",
      threadType: isGroup ? "group" : "store",
      entityId: isGroup ? groupJid || externalChatId : e164 || lid || externalChatId,
      phone: isGroup ? null : e164,
      whatsappJid: isGroup ? groupJid : externalChatId,
      whatsappLid: lid,
      groupJid,
      isGroup,
    });
  } else if (channel === "instagram") {
    const igId = String(meta.instagram_scoped_id || externalChatId || "unknown").trim().toLowerCase();
    canonicalKey = `${storeId.toLowerCase()}|ig|${igId}`;
  } else if (externalChatId) {
    canonicalKey = `${storeId.toLowerCase()}|${channel}|${externalChatId.toLowerCase()}`;
  } else if (digits) {
    canonicalKey = `${storeId.toLowerCase()}|${channel}|${digits}`;
  }

  const selectFields =
    params.selectFields ||
    "id, store_id, canonical_key, status, created_at, updated_at, context_type, thread_type, entity_id, metadata, guest_name, group_subject, primary_phone_e164, lead_id, attribution, department, assigned_to_profile_id, last_message_at, last_message_text, last_customer_message_at, first_response_at, customer_id, crm_customer_id, channel_instance_id, channel_identity_id, unread_count";

  // 1. Tenta RPC atomica no Postgres (unica fonte canônica em produção)
  if (typeof db?.rpc === "function") {
    let rpcRes: { data: any; error: any } | null = null;
    try {
      rpcRes = await db.rpc("upsert_canonical_chat_thread", {
        p_store_id: storeId,
        p_channel: channel,
        p_external_chat_id: externalChatId,
        p_phone_raw: e164 || params.phoneRaw || null,
        p_lid: lid,
        p_contact_name: params.contactName ?? null,
        p_avatar_url: params.avatarUrl ?? null,
        p_is_group: isGroup,
        p_group_subject: params.groupSubject ?? null,
        p_metadata: meta,
      });
    } catch (err) {
      if (!isMissingRpcError(err)) {
        throw err;
      }
      rpcRes = null;
    }

    if (rpcRes && !rpcRes.error && rpcRes.data) {
      const payload = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
      const threadId = payload?.thread_id ? String(payload.thread_id) : "";
      if (threadId) {
        const created = Boolean(payload?.created);
        const { data: fetchedThread } = await db
          .from("chat_threads")
          .select(selectFields)
          .eq("id", threadId)
          .maybeSingle();
        let finalThread: Record<string, any> | null = fetchedThread || null;

        if (params.postRpcUpdate) {
          const patch =
            typeof params.postRpcUpdate === "function"
              ? params.postRpcUpdate({ thread: finalThread, created })
              : params.postRpcUpdate;
          if (patch && Object.keys(patch).length > 0) {
            const { data: updatedThread } = await db
              .from("chat_threads")
              .update(patch)
              .eq("id", threadId)
              .select(selectFields)
              .maybeSingle();
            if (updatedThread) {
              finalThread = updatedThread;
            } else if (finalThread) {
              finalThread = { ...finalThread, ...patch };
            } else {
              finalThread = { id: threadId, ...patch };
            }
          }
        }

        return {
          thread_id: threadId,
          crm_customer_id: payload?.crm_customer_id ? String(payload.crm_customer_id) : (finalThread?.crm_customer_id ?? null),
          canonical_key: payload?.canonical_key ? String(payload.canonical_key) : (finalThread?.canonical_key ?? canonicalKey),
          created,
          method: "rpc",
          thread: finalThread,
        };
      }
    } else if (rpcRes?.error && !isMissingRpcError(rpcRes.error)) {
      throw rpcRes.error;
    }
  }

  // 2. Fallback deterministico JS (exclusivamente quando RPC nao existe no ambiente/mock)
  const phoneVariants = !isGroup && (e164 || params.phoneRaw)
    ? buildCanonicalPhoneVariants(e164 || params.phoneRaw)
    : [];
  const phoneEntityVariants = Array.from(
    new Set([
      ...phoneVariants,
      ...phoneVariants.filter((v) => /^\d{10,15}$/.test(v)).map((v) => `${v}@s.whatsapp.net`),
    ]),
  );
  const phoneVariantSet = new Set(phoneVariants.map((v) => v.toLowerCase()));
  const lidKey = lid ? `${storeId.toLowerCase()}|lid|${lid}` : null;
  const extLower = externalChatId ? externalChatId.toLowerCase() : null;
  const groupDigits = groupJid ? groupJid.replace(/\D/g, "") : "";

  const matchesCandidate = (cand: Record<string, any>): boolean => {
    if (!cand || cand.status === "archived" || isThreadMergedDuplicate(cand)) return false;
    const candMeta = cand.metadata && typeof cand.metadata === "object" ? cand.metadata : {};
    const candContext = String(cand.context_type || "").toLowerCase();
    const candCanonical = String(cand.canonical_key || "").toLowerCase();
    const candEntityStr = String(cand.entity_id || "").toLowerCase();
    const candEntityDigits = candEntityStr.replace(/\D/g, "");
    const candIsGroup =
      cand.thread_type === "group" ||
      Boolean(candMeta.is_group) ||
      candEntityStr.endsWith("@g.us") ||
      String(candMeta.whatsapp_jid || "").toLowerCase().endsWith("@g.us") ||
      String(candMeta.group_jid || "").toLowerCase().endsWith("@g.us") ||
      /^120363\d{10,}$/.test(candEntityDigits);

    if (isWhatsApp) {
      if (candContext && candContext !== "whatsapp") return false;
      if (isGroup !== candIsGroup) return false;
    } else if (candContext) {
      if (candContext !== channel) return false;
    } else if (!candCanonical.startsWith(`${storeId.toLowerCase()}|${channel}|`)) {
      return false;
    }

    if (canonicalKey && candCanonical === canonicalKey.toLowerCase()) {
      return true;
    }
    if (lidKey && candCanonical === lidKey.toLowerCase()) {
      return true;
    }
    if (isGroup && groupJid) {
      const candEnt = String(cand.entity_id || "").toLowerCase();
      const candJid = String(candMeta.whatsapp_jid || "").toLowerCase();
      const candGrp = String(candMeta.group_jid || "").toLowerCase();
      const candRem = String(candMeta.remote_jid || "").toLowerCase();
      if ([candEnt, candJid, candGrp, candRem].includes(groupJid.toLowerCase())) return true;
      if (groupDigits.length >= 10 && (candEnt === groupDigits || candEnt === `+${groupDigits}`)) return true;
    }
    if (!isGroup && phoneVariantSet.size > 0) {
      const candPhone = String(cand.primary_phone_e164 || "").toLowerCase();
      const candGuestPhone = String(cand.guest_phone || "").toLowerCase();
      const candEnt = String(cand.entity_id || "").toLowerCase();
      const candEntHead = candEnt.endsWith("@s.whatsapp.net") ? candEnt.split("@")[0] : candEnt;
      if (
        (candPhone && phoneVariantSet.has(candPhone)) ||
        (candGuestPhone && phoneVariantSet.has(candGuestPhone)) ||
        (candEnt && (phoneVariantSet.has(candEnt) || phoneVariantSet.has(candEntHead)))
      ) {
        return true;
      }
    }
    if (lid) {
      const candEnt = String(cand.entity_id || "").toLowerCase();
      const candJid = String(candMeta.whatsapp_jid || "").toLowerCase();
      const candLid = String(candMeta.whatsapp_lid || "").toLowerCase();
      if (candEnt === lid || candJid === lid || candLid === lid) return true;
    }
    if (extLower) {
      const candEnt = String(cand.entity_id || "").toLowerCase();
      const candJid = String(candMeta.whatsapp_jid || "").toLowerCase();
      const candIg = String(candMeta.instagram_scoped_id || "").toLowerCase();
      if (candEnt === extLower || candJid === extLower || candIg === extLower) return true;
    }
    if (params.extraLookupMatch && params.extraLookupMatch(cand)) {
      return true;
    }
    return false;
  };

  const safeQuery = async (build: (q: any) => any): Promise<any[]> => {
    try {
      const base = db
        .from("chat_threads")
        .select(selectFields)
        .eq("store_id", storeId)
        .neq("status", "archived");
      const q = build(base);
      if (!q) return [];
      const res = await q;
      if (res?.error) return [];
      return Array.isArray(res?.data) ? res.data : [];
    } catch {
      return [];
    }
  };

  const loadCandidates = async () => {
    const queries: Array<Promise<any[]>> = [];
    if (canonicalKey) {
      queries.push(safeQuery((q) => q.eq("canonical_key", canonicalKey)));
    }
    if (lidKey && lidKey !== canonicalKey) {
      queries.push(safeQuery((q) => q.eq("canonical_key", lidKey)));
    }
    if (!isGroup && phoneVariants.length > 0) {
      queries.push(safeQuery((q) => q.in("primary_phone_e164", phoneVariants)));
      queries.push(safeQuery((q) => q.in("guest_phone", phoneVariants)));
      queries.push(safeQuery((q) => q.in("entity_id", phoneEntityVariants)));
    }
    if (lid) {
      queries.push(safeQuery((q) => q.eq("entity_id", lid)));
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function" ? q.filter("metadata->>whatsapp_lid", "eq", lid) : null,
        ),
      );
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function" ? q.filter("metadata->>whatsapp_jid", "eq", lid) : null,
        ),
      );
    }
    if (isGroup && groupJid) {
      const groupKeys = Array.from(
        new Set([groupJid, ...(groupDigits.length >= 10 ? [groupDigits, `+${groupDigits}`] : [])]),
      );
      queries.push(safeQuery((q) => q.in("entity_id", groupKeys)));
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function" ? q.filter("metadata->>group_jid", "eq", groupJid) : null,
        ),
      );
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function" ? q.filter("metadata->>whatsapp_jid", "eq", groupJid) : null,
        ),
      );
    }
    const extraEntityId =
      params.createInsertExtra?.entity_id && typeof params.createInsertExtra.entity_id === "string"
        ? params.createInsertExtra.entity_id.trim()
        : null;
    const extKeys = Array.from(
      new Set([externalChatId, extLower, extraEntityId].filter((v): v is string => Boolean(v))),
    );
    if (extKeys.length > 0) {
      queries.push(safeQuery((q) => q.in("entity_id", extKeys)));
    }
    if (channel === "instagram" && extLower) {
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function"
            ? q.filter("metadata->>instagram_scoped_id", "eq", extLower)
            : null,
        ),
      );
    } else if (isWhatsApp && extLower) {
      queries.push(
        safeQuery((q) =>
          typeof q.filter === "function" ? q.filter("metadata->>whatsapp_jid", "eq", extLower) : null,
        ),
      );
    }

    const batches = await Promise.all(queries);
    const byId = new Map<string, Record<string, any>>();
    for (const rows of batches) {
      for (const row of rows) {
        if (row?.id && !byId.has(String(row.id))) {
          byId.set(String(row.id), row);
        }
      }
    }
    return Array.from(byId.values()).filter(matchesCandidate);
  };

  const promoteMatchedThread = async (initialMatched: Record<string, any>): Promise<Record<string, any>> => {
    let matchedThread: Record<string, any> = initialMatched;

    if (
      canonicalKey &&
      String(matchedThread.canonical_key || "").toLowerCase() !== canonicalKey.toLowerCase()
    ) {
      const holderRows = await safeQuery((q) =>
        q.eq("canonical_key", canonicalKey).neq("id", matchedThread.id),
      );
      const conflictHolder = holderRows.find((r) => r?.id && !isThreadMergedDuplicate(r)) || null;
      if (conflictHolder?.id) {
        await mergeDuplicateChatThreadsSafe(db, String(conflictHolder.id), String(matchedThread.id)).catch(() => null);
        const refreshedRows = await safeQuery((q) => q.eq("id", conflictHolder.id));
        matchedThread = refreshedRows[0] || conflictHolder;
      }
    }

    const autoPromotionPatch: Record<string, any> = {};
    const existingMeta =
      matchedThread.metadata && typeof matchedThread.metadata === "object"
        ? { ...matchedThread.metadata }
        : {};
    let metaChanged = false;

    if (!isGroup && isWhatsApp && e164) {
      if (matchedThread.primary_phone_e164 !== e164) {
        autoPromotionPatch.primary_phone_e164 = e164;
      }
      if (!matchedThread.entity_id || String(matchedThread.entity_id).toLowerCase().endsWith("@lid")) {
        autoPromotionPatch.entity_id = e164;
      }
    }
    if (
      canonicalKey &&
      String(matchedThread.canonical_key || "").toLowerCase() !== canonicalKey.toLowerCase()
    ) {
      autoPromotionPatch.canonical_key = canonicalKey;
    }
    if (lid && !existingMeta.whatsapp_lid) {
      existingMeta.whatsapp_lid = lid;
      metaChanged = true;
    }
    if (e164 && existingMeta.is_lid) {
      existingMeta.is_lid = false;
      metaChanged = true;
    }
    if (params.avatarUrl && !existingMeta.avatar_url) {
      existingMeta.avatar_url = params.avatarUrl;
      metaChanged = true;
    }
    if (metaChanged) {
      autoPromotionPatch.metadata = existingMeta;
    }

    let isNameLockedByStaff = Boolean(
      matchedThread.name_locked_by_staff ||
        existingMeta.name_locked_by_staff ||
        existingMeta.customer_profile_override?.full_name,
    );
    if (!isNameLockedByStaff && matchedThread.crm_customer_id) {
      try {
        const { data: crmRow } = await db
          .from("customers_crm")
          .select("name_locked_by_staff")
          .eq("id", matchedThread.crm_customer_id)
          .maybeSingle();
        if (crmRow?.name_locked_by_staff) {
          isNameLockedByStaff = true;
        }
      } catch {
        // Optional in minimal mocks
      }
    }

    if (!isNameLockedByStaff) {
      if (isGroup) {
        const incomingGroupName = isRealDisplayName(params.groupSubject)
          ? String(params.groupSubject).trim()
          : null;
        if (incomingGroupName && !isRealDisplayName(matchedThread.group_subject)) {
          autoPromotionPatch.group_subject = incomingGroupName;
        }
        if (incomingGroupName && !isRealDisplayName(matchedThread.guest_name)) {
          autoPromotionPatch.guest_name = incomingGroupName;
        }
      } else {
        const incomingName = isRealDisplayName(params.contactName)
          ? String(params.contactName).trim()
          : null;
        if (incomingName && !isRealDisplayName(matchedThread.guest_name)) {
          autoPromotionPatch.guest_name = incomingName;
        }
      }
    }

    const callerPatch = params.existingThreadUpdate
      ? typeof params.existingThreadUpdate === "function"
        ? params.existingThreadUpdate(matchedThread)
        : params.existingThreadUpdate
      : null;

    const combinedPatch = {
      ...autoPromotionPatch,
      ...(callerPatch && typeof callerPatch === "object" ? callerPatch : {}),
    };
    if (Object.keys(combinedPatch).length > 0) {
      const updRes = await db.from("chat_threads").update(combinedPatch).eq("id", matchedThread.id);
      if (updRes?.error && isMissingOptionalColumnError(updRes.error) && "canonical_key" in combinedPatch) {
        const { canonical_key: _ck, ...strippedPatch } = combinedPatch;
        if (Object.keys(strippedPatch).length > 0) {
          await db.from("chat_threads").update(strippedPatch).eq("id", matchedThread.id);
        }
      }
      matchedThread = { ...matchedThread, ...combinedPatch };
    }
    return matchedThread;
  };

  const validCandidates = await loadCandidates();
  let existingThread: Record<string, any> | null = null;
  if (validCandidates.length >= 2) {
    const preferred = !isGroup
      ? validCandidates.find((cand) => {
          const ck = String(cand.canonical_key || "").toLowerCase();
          const ph = String(cand.primary_phone_e164 || "").toLowerCase();
          const ent = String(cand.entity_id || "").toLowerCase();
          return (
            (canonicalKey && ck === canonicalKey.toLowerCase()) ||
            (ph && phoneVariantSet.has(ph)) ||
            (ent && phoneVariantSet.has(ent))
          );
        })
      : null;
    const keeper = preferred || pickCanonicalKeeperThread(validCandidates);
    for (const dup of validCandidates) {
      if (dup?.id && keeper?.id && dup.id !== keeper.id) {
        await mergeDuplicateChatThreadsSafe(db, String(keeper.id), String(dup.id)).catch(() => null);
      }
    }
    existingThread = keeper;
  } else {
    existingThread = validCandidates[0] || null;
  }

  if (existingThread?.id) {
    const matchedThread = await promoteMatchedThread(existingThread);
    return {
      thread_id: String(matchedThread.id),
      crm_customer_id: matchedThread.crm_customer_id ?? null,
      canonical_key: matchedThread.canonical_key ?? canonicalKey,
      created: false,
      method: "fallback",
      thread: matchedThread,
    };
  }

  const nowIso = new Date().toISOString();
  const safeName = isRealDisplayName(params.groupSubject || params.contactName)
    ? String(params.groupSubject || params.contactName).trim()
    : null;
  const fallbackGuestName =
    safeName ||
    params.contactName ||
    e164 ||
    groupJid ||
    lid ||
    externalChatId ||
    "Contato";

  const baseInsert: Record<string, any> = {
    store_id: storeId,
    guest_name: fallbackGuestName,
    guest_email: isGroup
      ? `${groupDigits || "grupo"}@grupo.whatsapp.waesy`
      : isWhatsApp && digits
        ? `${digits}@whatsapp.waesy`
        : channel === "instagram" && externalChatId
          ? `${externalChatId}@instagram.waesy`
          : null,
    group_subject: isGroup ? (params.groupSubject || safeName || null) : null,
    primary_phone_e164: isGroup ? null : e164,
    status: "open",
    subject: isGroup
      ? (params.groupSubject ? `Grupo ${params.groupSubject}` : "Grupo WhatsApp")
      : `${isWhatsApp ? "WhatsApp" : channel === "instagram" ? "Instagram" : channel} ${e164 || fallbackGuestName}`,
    context_type: channel,
    thread_type: isGroup ? "group" : "store",
    entity_id: isGroup
      ? (groupJid || externalChatId)
      : isWhatsApp
        ? (e164 || lid || externalChatId)
        : (externalChatId || e164),
    department: "geral",
    priority: "normal",
    canonical_key: canonicalKey,
    metadata: {
      ...meta,
      ...(isGroup ? { is_group: true, ...(groupJid ? { group_jid: groupJid } : {}) } : {}),
      ...(lid ? { is_lid: !e164, whatsapp_lid: lid } : {}),
      ...(params.avatarUrl ? { avatar_url: params.avatarUrl } : {}),
    },
    ...(params.createInsertExtra || {}),
  };

  if (baseInsert.metadata && meta) {
    baseInsert.metadata = {
      ...(meta || {}),
      ...((params.createInsertExtra?.metadata as Record<string, any>) || {}),
      ...(isGroup ? { is_group: true, ...(groupJid ? { group_jid: groupJid } : {}) } : {}),
      ...(lid ? { is_lid: !e164, whatsapp_lid: lid } : {}),
    };
  }

  let insertRes = await db
    .from("chat_threads")
    .insert(baseInsert)
    .select(selectFields)
    .single();

  if (insertRes.error && isMissingOptionalColumnError(insertRes.error)) {
    const { canonical_key: _ck, crm_customer_id: _cid, ...stripped } = baseInsert;
    insertRes = await db
      .from("chat_threads")
      .insert(stripped)
      .select(selectFields)
      .single();
  }

  if (insertRes.error && isUniqueConstraintError(insertRes.error)) {
    let racedCandidates = await loadCandidates();
    if (racedCandidates.length === 0 && canonicalKey) {
      racedCandidates = await safeQuery((q) => q.eq("canonical_key", canonicalKey));
    }
    const rawKeeper =
      racedCandidates.length >= 2
        ? pickCanonicalKeeperThread(racedCandidates)
        : racedCandidates[0] || null;
    if (rawKeeper?.id) {
      for (const dup of racedCandidates) {
        if (dup?.id && dup.id !== rawKeeper.id) {
          await mergeDuplicateChatThreadsSafe(db, String(rawKeeper.id), String(dup.id)).catch(() => null);
        }
      }
      const keeper = await promoteMatchedThread(rawKeeper);
      return {
        thread_id: String(keeper.id),
        crm_customer_id: keeper.crm_customer_id ?? null,
        canonical_key: keeper.canonical_key ?? canonicalKey,
        created: false,
        method: "fallback",
        thread: keeper,
      };
    }
    throw insertRes.error;
  }

  if (insertRes.error || !insertRes.data?.id) {
    throw insertRes.error || new Error(`upsert_canonical_chat_thread_fallback_failed:${nowIso}`);
  }

  return {
    thread_id: String(insertRes.data.id),
    crm_customer_id: insertRes.data.crm_customer_id ?? null,
    canonical_key: insertRes.data.canonical_key ?? canonicalKey,
    created: true,
    method: "fallback",
    thread: insertRes.data,
  };
}
