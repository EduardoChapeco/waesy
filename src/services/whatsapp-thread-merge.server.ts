/**
 * whatsapp-thread-merge.server.ts — Merge atômico e resiliente de threads WhatsApp duplicadas
 * (Grupos @g.us, DMs +55/9º dígito e @lid).
 *
 * Usa a RPC transacional `merge_duplicate_chat_threads(p_keeper_id, p_orphan_id)` e possui
 * fallback seguro anti-23505 caso o banco ainda esteja antes da migration `20270704000000`.
 */

import type { getServerClient } from "@/lib/supabase";

export function classifyChatThreadKind(row: Record<string, any> | null | undefined): "group" | "channel" | "individual" {
  if (!row || typeof row !== "object") return "individual";
  const meta = row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, any>) : {};
  const entityId = String(row.entity_id || "").toLowerCase();
  const canonicalKey = String(row.canonical_key || "").toLowerCase();
  const whatsappJid = String(meta.whatsapp_jid || meta.group_jid || meta.remote_jid || "").toLowerCase();
  const entityDigits = entityId.replace(/\D/g, "");

  if (
    row.thread_type === "group" ||
    Boolean(meta.is_group) ||
    entityId.includes("@g.us") ||
    whatsappJid.includes("@g.us") ||
    canonicalKey.includes("|grp|") ||
    canonicalKey.includes("@g.us") ||
    /^120363\d{10,}$/.test(entityDigits)
  ) {
    return "group";
  }
  if (
    row.thread_type === "channel" ||
    Boolean(meta.is_channel) ||
    entityId.includes("@newsletter") ||
    whatsappJid.includes("@newsletter")
  ) {
    return "channel";
  }
  return "individual";
}

export async function mergeDuplicateChatThreadsSafe(
  db: ReturnType<typeof getServerClient> | any,
  keeperId: string,
  orphanId: string,
): Promise<{ merged: boolean; method: "rpc" | "fallback" | "noop" }> {
  if (!keeperId || !orphanId || keeperId === orphanId) {
    return { merged: false, method: "noop" };
  }

  // INV-01 (Barreira Grupo != Individual != Canal):
  // Valida tipo e tenant ANTES de chamar a RPC ou o fallback JS.
  const [{ data: preKeeper }, { data: preOrphan }] = await Promise.all([
    db
      .from("chat_threads")
      .select("id, store_id, thread_type, entity_id, canonical_key, metadata, last_message_at, last_message_text, tags, lead_id, customer_id, channel_instance_id, primary_phone_e164, guest_name, group_subject")
      .eq("id", keeperId)
      .maybeSingle(),
    db
      .from("chat_threads")
      .select("id, store_id, thread_type, entity_id, canonical_key, metadata, last_message_at, last_message_text, tags, lead_id, customer_id, channel_instance_id, primary_phone_e164, guest_name, group_subject")
      .eq("id", orphanId)
      .maybeSingle(),
  ]);

  if (!preKeeper?.id || !preOrphan?.id) {
    return { merged: false, method: "noop" };
  }
  if (preKeeper.store_id && preOrphan.store_id && preKeeper.store_id !== preOrphan.store_id) {
    return { merged: false, method: "noop" };
  }
  const keeperKind = classifyChatThreadKind(preKeeper);
  const orphanKind = classifyChatThreadKind(preOrphan);
  if (keeperKind !== orphanKind) {
    console.warn(
      `[whatsapp-thread-merge] BLOQUEADO INV-01: tentativa de merge cruzado (${keeperKind}:${keeperId} <- ${orphanKind}:${orphanId})`,
    );
    return { merged: false, method: "noop" };
  }

  try {
    if (typeof db?.rpc === "function") {
      const rpcRes = await db.rpc("merge_duplicate_chat_threads", {
        p_keeper_id: keeperId,
        p_orphan_id: orphanId,
      });
      if (!rpcRes?.error) {
        return { merged: true, method: "rpc" };
      }
      const rpcErrText = `${rpcRes.error?.code || ""} ${rpcRes.error?.message || ""}`;
      if (!/42883|PGRST202|does not exist|Could not find the function|function not found|rpc unavailable|not implemented in mock/i.test(rpcErrText)) {
        console.warn("[whatsapp-thread-merge] RPC merge_duplicate_chat_threads falhou:", rpcRes.error);
        return { merged: false, method: "noop" };
      }
    }
  } catch {
    // Fallback determinístico abaixo caso a RPC ainda não exista no schema.
  }

  try {
    const nowIso = new Date().toISOString();
    const keeperRow = preKeeper;
    const orphanRow = preOrphan;

    // 1. Remove mensagens com mesmo external_message_id / provider / client_message_id / idempotency_key na órfã para evitar colisão 23505
    const [{ data: keeperMsgs }, { data: orphanMsgs }] = await Promise.all([
      db
        .from("chat_messages")
        .select("external_message_id, provider_name, provider_message_id, client_message_id, store_id, idempotency_key")
        .eq("thread_id", keeperId),
      db
        .from("chat_messages")
        .select("id, external_message_id, provider_name, provider_message_id, client_message_id, store_id, idempotency_key, message, crypto_aad_thread_id")
        .eq("thread_id", orphanId),
    ]);

    const keeperExtIds = new Set(
      ((keeperMsgs as any[]) || [])
        .map((m) => (m?.external_message_id ? String(m.external_message_id) : ""))
        .filter(Boolean),
    );
    const keeperProvKeys = new Set(
      ((keeperMsgs as any[]) || [])
        .map((m) =>
          m?.provider_name && m?.provider_message_id
            ? `${m.provider_name}:${m.provider_message_id}`
            : "",
        )
        .filter(Boolean),
    );
    const keeperClientIds = new Set(
      ((keeperMsgs as any[]) || [])
        .map((m) => (m?.client_message_id ? String(m.client_message_id) : ""))
        .filter(Boolean),
    );
    const resolvedStoreId = keeperRow.store_id || orphanRow.store_id || null;
    const keeperIdemKeys = new Set(
      ((keeperMsgs as any[]) || [])
        .map((m) => {
          const effStoreId = m?.store_id || resolvedStoreId;
          return effStoreId && m?.idempotency_key ? `${effStoreId}:${m.idempotency_key}` : "";
        })
        .filter(Boolean),
    );

    const dupIds = ((orphanMsgs as any[]) || [])
      .filter((m) => {
        if (m?.external_message_id && keeperExtIds.has(String(m.external_message_id))) return true;
        if (
          m?.provider_name &&
          m?.provider_message_id &&
          keeperProvKeys.has(`${m.provider_name}:${m.provider_message_id}`)
        ) {
          return true;
        }
        if (m?.client_message_id && keeperClientIds.has(String(m.client_message_id))) return true;
        const effStoreId = m?.store_id || resolvedStoreId;
        if (
          effStoreId &&
          m?.idempotency_key &&
          keeperIdemKeys.has(`${effStoreId}:${m.idempotency_key}`)
        ) {
          return true;
        }
        return false;
      })
      .map((m) => m.id)
      .filter(Boolean);

    const dupIdSet = new Set(dupIds.map(String));
    if (dupIds.length > 0) {
      await db.from("chat_messages").delete().in("id", dupIds);
    }

    // 2. Move mensagens, outbox e agendamentos remanescentes para a thread keeper,
    // preservando crypto_aad_thread_id original nas mensagens waesy-msg:v2: (sem sobrescrever AAD de merges anteriores)
    // e mantendo chat_conversation_keys da orphanId intactas.
    const remainingOrphanMsgs = ((orphanMsgs as any[]) || []).filter(
      (m) => m?.id && !dupIdSet.has(String(m.id)),
    );
    const v2NeedsAadIds = remainingOrphanMsgs
      .filter(
        (m) =>
          typeof m.message === "string" &&
          m.message.startsWith("waesy-msg:v2:") &&
          !m.crypto_aad_thread_id,
      )
      .map((m) => m.id);
    const otherMoveIds = remainingOrphanMsgs
      .filter((m) => !v2NeedsAadIds.includes(m.id))
      .map((m) => m.id);

    if (v2NeedsAadIds.length > 0) {
      let aadUpdRes = await db
        .from("chat_messages")
        .update({
          thread_id: keeperId,
          ...(resolvedStoreId ? { store_id: resolvedStoreId } : {}),
          crypto_aad_thread_id: orphanId,
        })
        .in("id", v2NeedsAadIds);
      if (aadUpdRes?.error && /crypto_aad_thread_id|column/i.test(String(aadUpdRes.error.message || ""))) {
        aadUpdRes = await db
          .from("chat_messages")
          .update({
            thread_id: keeperId,
            ...(resolvedStoreId ? { store_id: resolvedStoreId } : {}),
          })
          .in("id", v2NeedsAadIds);
      }
      if (aadUpdRes?.error) {
        console.warn("[whatsapp-thread-merge] Falha ao mover mensagens criptografadas:", aadUpdRes.error);
        return { merged: false, method: "noop" };
      }
    }
    if (otherMoveIds.length > 0) {
      const moveRes = await db
        .from("chat_messages")
        .update({
          thread_id: keeperId,
          ...(resolvedStoreId ? { store_id: resolvedStoreId } : {}),
        })
        .in("id", otherMoveIds);
      if (moveRes?.error) {
        console.warn("[whatsapp-thread-merge] Falha ao mover mensagens:", moveRes.error);
        return { merged: false, method: "noop" };
      }
    }
    await db
      .from("whatsapp_outbox")
      .update({ thread_id: keeperId })
      .eq("thread_id", orphanId)
      .then(() => undefined, () => undefined);
    await db
      .from("whatsapp_scheduled_messages")
      .update({ thread_id: keeperId })
      .eq("thread_id", orphanId)
      .then(() => undefined, () => undefined);

    // 3. Arquiva a thread órfã limpando canonical_key e gravando merged_into
    const orphanMeta =
      orphanRow.metadata && typeof orphanRow.metadata === "object"
        ? (orphanRow.metadata as Record<string, any>)
        : {};
    await db
      .from("chat_threads")
      .update({
        status: "archived",
        canonical_key: null,
        metadata: {
          ...orphanMeta,
          merged_into: keeperId,
          merged_at: nowIso,
        },
        updated_at: nowIso,
      })
      .eq("id", orphanId);

    // 4. Promove última mensagem e metadados consolidados na thread keeper
    const keeperMeta =
      keeperRow.metadata && typeof keeperRow.metadata === "object"
        ? (keeperRow.metadata as Record<string, any>)
        : {};
    const keeperTs = Date.parse(String(keeperRow.last_message_at || "")) || 0;
    const orphanTs = Date.parse(String(orphanRow.last_message_at || "")) || 0;
    const mergedTags = Array.from(
      new Set([
        ...(Array.isArray(keeperRow.tags) ? keeperRow.tags : []),
        ...(Array.isArray(orphanRow.tags) ? orphanRow.tags : []),
      ].filter(Boolean)),
    );

    const keeperPatch: Record<string, any> = {
      tags: mergedTags,
      metadata: {
        ...orphanMeta,
        ...keeperMeta,
        ...(orphanMeta.avatar_url && !keeperMeta.avatar_url ? { avatar_url: orphanMeta.avatar_url } : {}),
        ...(orphanMeta.group_jid && !keeperMeta.group_jid ? { group_jid: orphanMeta.group_jid } : {}),
      },
      updated_at: nowIso,
    };
    if (orphanTs > keeperTs) {
      keeperPatch.last_message_at = orphanRow.last_message_at;
      if (orphanRow.last_message_text) {
        keeperPatch.last_message_text = orphanRow.last_message_text;
      }
    }
    if (!keeperRow.lead_id && orphanRow.lead_id) keeperPatch.lead_id = orphanRow.lead_id;
    if (!keeperRow.customer_id && orphanRow.customer_id) keeperPatch.customer_id = orphanRow.customer_id;
    if (!(keeperRow as any).crm_customer_id && (orphanRow as any).crm_customer_id) {
      keeperPatch.crm_customer_id = (orphanRow as any).crm_customer_id;
    }
    if (!keeperRow.primary_phone_e164 && orphanRow.primary_phone_e164) {
      keeperPatch.primary_phone_e164 = orphanRow.primary_phone_e164;
    }
    if (!keeperRow.guest_name && orphanRow.guest_name) {
      keeperPatch.guest_name = orphanRow.guest_name;
    }
    if (!keeperRow.channel_instance_id && orphanRow.channel_instance_id) {
      keeperPatch.channel_instance_id = orphanRow.channel_instance_id;
    }
    if (!keeperRow.group_subject && orphanRow.group_subject) {
      keeperPatch.group_subject = orphanRow.group_subject;
    }

    await db.from("chat_threads").update(keeperPatch).eq("id", keeperId);
    return { merged: true, method: "fallback" };
  } catch (err) {
    console.warn("[whatsapp-thread-merge] Falha ao mesclar thread duplicada:", err);
    return { merged: false, method: "noop" };
  }
}
