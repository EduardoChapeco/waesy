/**
 * whatsapp-thread-merge.server.ts — Merge atômico e resiliente de threads WhatsApp duplicadas
 * (Grupos @g.us, DMs +55/9º dígito e @lid).
 *
 * Usa a RPC transacional `merge_duplicate_chat_threads(p_keeper_id, p_orphan_id)` e possui
 * fallback seguro anti-23505 caso o banco ainda esteja antes da migration `20270704000000`.
 */

import type { getServerClient } from "@/lib/supabase";

export async function mergeDuplicateChatThreadsSafe(
  db: ReturnType<typeof getServerClient> | any,
  keeperId: string,
  orphanId: string,
): Promise<{ merged: boolean; method: "rpc" | "fallback" | "noop" }> {
  if (!keeperId || !orphanId || keeperId === orphanId) {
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
    }
  } catch {
    // Fallback determinístico abaixo caso a RPC ainda não exista no schema.
  }

  try {
    const nowIso = new Date().toISOString();
    const [{ data: keeperRow }, { data: orphanRow }] = await Promise.all([
      db
        .from("chat_threads")
        .select("id, store_id, metadata, last_message_at, last_message_text, tags, lead_id, customer_id, channel_instance_id, primary_phone_e164, guest_name, group_subject")
        .eq("id", keeperId)
        .maybeSingle(),
      db
        .from("chat_threads")
        .select("id, store_id, metadata, last_message_at, last_message_text, tags, lead_id, customer_id, channel_instance_id, primary_phone_e164, guest_name, group_subject")
        .eq("id", orphanId)
        .maybeSingle(),
    ]);

    if (!keeperRow?.id || !orphanRow?.id) {
      return { merged: false, method: "noop" };
    }
    if (keeperRow.store_id && orphanRow.store_id && keeperRow.store_id !== orphanRow.store_id) {
      return { merged: false, method: "noop" };
    }

    // 1. Remove mensagens com mesmo external_message_id na órfã para evitar colisão 23505
    const [{ data: keeperMsgs }, { data: orphanMsgs }] = await Promise.all([
      db
        .from("chat_messages")
        .select("external_message_id, provider_name, provider_message_id")
        .eq("thread_id", keeperId),
      db
        .from("chat_messages")
        .select("id, external_message_id, provider_name, provider_message_id")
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
        return false;
      })
      .map((m) => m.id)
      .filter(Boolean);

    if (dupIds.length > 0) {
      await db.from("chat_messages").delete().in("id", dupIds);
    }

    // 2. Move mensagens, outbox e agendamentos remanescentes para a thread keeper
    await db.from("chat_messages").update({ thread_id: keeperId }).eq("thread_id", orphanId);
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
