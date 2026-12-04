/**
 * whatsapp-thread-dedupe.ts — SSOT puro para chave canônica de deduplicação de conversas
 * WhatsApp (Grupos @g.us, DMs E.164 com 9º dígito BR e @lid) e colapso determinístico na inbox.
 *
 * Compatível com browser, SSR e Cloudflare Workers (zero dependências Node/DB).
 */

import {
  canonicalizeWhatsAppPhoneDigits,
  extractWhatsAppGroupJid,
  extractWhatsAppLidJid,
} from "@/lib/whatsapp-canonical-phone";

export function normalizeWhatsAppGroupJidCanonical(raw?: string | null): string | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  const direct = extractWhatsAppGroupJid(value);
  if (direct) return direct;
  const digits = value.replace(/\D/g, "");
  if (/^120363\d{10,}$/.test(digits)) {
    return `${digits}@g.us`;
  }
  return null;
}

export function isValidEvolutionChatRemoteJid(raw?: string | null): boolean {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return false;
  if (value.endsWith("@broadcast") || value.endsWith("@newsletter") || value === "status@broadcast") {
    return false;
  }
  if (
    value.endsWith("@g.us") ||
    value.endsWith("@s.whatsapp.net") ||
    value.endsWith("@c.us") ||
    value.endsWith("@lid")
  ) {
    return true;
  }
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && /^\+?\d+$/.test(value);
}

export function isThreadMergedDuplicate(thread: Record<string, any> | null | undefined): boolean {
  if (!thread || typeof thread !== "object") return false;
  const meta = thread.metadata && typeof thread.metadata === "object" ? thread.metadata : null;
  return Boolean(meta?.merged_into);
}

/**
 * Calcula a chave canônica de deduplicação para qualquer linha de `chat_threads`
 * (bruta do Postgres ou formatada pelo `listChatThreads`).
 * Retorna `null` para threads não-WhatsApp ou canais/assistentes sem chave de agrupamento.
 */
export function computeInboxThreadDedupeKey(thread: Record<string, any> | null | undefined): string | null {
  if (!thread || typeof thread !== "object") return null;

  const contextType = String(thread.context_type || (thread.channel === "whatsapp" ? "whatsapp" : "")).toLowerCase();
  const threadType = String(thread.thread_type || "").toLowerCase();
  if (["channel", "ai_assistant", "copilot", "project"].includes(threadType)) {
    return null;
  }

  const meta = (thread.metadata && typeof thread.metadata === "object"
    ? thread.metadata
    : {}) as Record<string, any>;

  const rawCanonical = String(thread.canonical_key || "").trim().toLowerCase();
  const entityId = String(thread.entity_id || "").trim();
  const groupJidCandidate =
    normalizeWhatsAppGroupJidCanonical(thread.group_jid) ||
    normalizeWhatsAppGroupJidCanonical(meta.group_jid) ||
    normalizeWhatsAppGroupJidCanonical(meta.whatsapp_jid) ||
    normalizeWhatsAppGroupJidCanonical(meta.remote_jid) ||
    normalizeWhatsAppGroupJidCanonical(entityId) ||
    (rawCanonical.includes("|group|")
      ? normalizeWhatsAppGroupJidCanonical(rawCanonical.split("|group|")[1])
      : null);

  const isGroup = Boolean(
    thread.is_group === true ||
      threadType === "group" ||
      meta.is_group === true ||
      Boolean(groupJidCandidate),
  );

  if (isGroup) {
    if (groupJidCandidate) {
      return `group|${groupJidCandidate}`;
    }
    return null;
  }

  if (contextType !== "whatsapp" && !rawCanonical && !meta.whatsapp_jid && !meta.whatsapp_lid) {
    return null;
  }

  const phoneDigits = canonicalizeWhatsAppPhoneDigits(
    thread.primary_phone_e164 ||
      thread.customer?.phone ||
      (!String(meta.whatsapp_jid || "").toLowerCase().endsWith("@lid") ? meta.whatsapp_jid : "") ||
      (!entityId.toLowerCase().endsWith("@lid") ? entityId : "") ||
      (rawCanonical.includes("|dm|") ? rawCanonical.split("|dm|")[1] : ""),
  );

  if (phoneDigits) {
    return `dm|${phoneDigits}`;
  }

  const lid =
    extractWhatsAppLidJid(meta.whatsapp_lid) ||
    extractWhatsAppLidJid(meta.whatsapp_jid) ||
    extractWhatsAppLidJid(meta.remote_jid) ||
    extractWhatsAppLidJid(entityId) ||
    (rawCanonical.includes("|lid|") ? extractWhatsAppLidJid(rawCanonical.split("|lid|")[1]) : null);

  if (lid) {
    return `lid|${lid}`;
  }

  return null;
}

/**
 * Extrai um conjunto de chaves secundárias (ex: `@lid` conhecido em uma thread DM já resolvida)
 * para detectar que uma thread `@lid` órfã pertence à mesma conversa de uma DM com telefone.
 */
export function extractSecondaryLidKey(thread: Record<string, any> | null | undefined): string | null {
  if (!thread || typeof thread !== "object") return null;
  const meta = (thread.metadata && typeof thread.metadata === "object"
    ? thread.metadata
    : {}) as Record<string, any>;
  const lid =
    extractWhatsAppLidJid(meta.whatsapp_lid) ||
    extractWhatsAppLidJid(meta.whatsapp_jid) ||
    extractWhatsAppLidJid(meta.whatsapp_jid_alt) ||
    extractWhatsAppLidJid(thread.entity_id);
  return lid ? `lid|${lid}` : null;
}

function threadTimestampMs(thread: Record<string, any>): number {
  const candidates = [thread.last_message_at, thread.updated_at, thread.created_at];
  let best = 0;
  for (const val of candidates) {
    if (!val) continue;
    const ms = Date.parse(String(val));
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best;
}

function isGenericThreadName(name?: string | null): boolean {
  const clean = String(name || "").trim().toLowerCase();
  if (!clean) return true;
  return (
    clean === "grupo whatsapp" ||
    clean === "cliente" ||
    clean.startsWith("contato meta") ||
    clean.startsWith("contato whatsapp") ||
    clean.startsWith("whatsapp ")
  );
}

/**
 * Escolhe a thread canônica (keeper) entre múltiplas threads equivalentes.
 * Prioridade:
 * 1) Thread com telefone real (`primary_phone_e164` / `dm|`) sobre `@lid` puro
 * 2) Thread com `canonical_key` já preenchida
 * 3) Thread com mais vínculos (lead_id / customer_id / assigned_to_profile_id / group_subject real)
 * 4) Thread mais antiga (`created_at` ASC) — mesmo critério determinístico da migration SQL!
 */
export function pickCanonicalKeeperThread<T extends Record<string, any>>(candidates: T[]): T {
  const sorted = [...candidates].sort((a, b) => {
    const aHasPhone = Boolean(a.primary_phone_e164 || a.customer?.phone) ? 1 : 0;
    const bHasPhone = Boolean(b.primary_phone_e164 || b.customer?.phone) ? 1 : 0;
    if (aHasPhone !== bHasPhone) return bHasPhone - aHasPhone;

    const aHasCanonical = a.canonical_key ? 1 : 0;
    const bHasCanonical = b.canonical_key ? 1 : 0;
    if (aHasCanonical !== bHasCanonical) return bHasCanonical - aHasCanonical;

    const aScore =
      (a.lead_id ? 3 : 0) +
      (a.customer_id ? 2 : 0) +
      (a.assigned_to_profile_id ? 1 : 0) +
      (!isGenericThreadName(a.group_subject || a.guest_name || a.customer?.full_name) ? 1 : 0);
    const bScore =
      (b.lead_id ? 3 : 0) +
      (b.customer_id ? 2 : 0) +
      (b.assigned_to_profile_id ? 1 : 0) +
      (!isGenericThreadName(b.group_subject || b.guest_name || b.customer?.full_name) ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;

    const aCreated = Date.parse(String(a.created_at || "")) || Number.MAX_SAFE_INTEGER;
    const bCreated = Date.parse(String(b.created_at || "")) || Number.MAX_SAFE_INTEGER;
    if (aCreated !== bCreated) return aCreated - bCreated;

    return String(a.id || "").localeCompare(String(b.id || ""));
  });

  return sorted[0];
}

export interface DeduplicateInboxResult<T extends Record<string, any>> {
  threads: T[];
  duplicatePairs: Array<{ keeperId: string; orphanId: string; dedupeKey: string }>;
}

/**
 * Deduplica uma lista de conversas da inbox (brutas ou formatadas) por chave canônica
 * (grupo @g.us, telefone canônico BR ou @lid), consolidando preview mais recente, nome,
 * avatar e contagem de mensagens na thread keeper e retornando pares `(keeperId, orphanId)`
 * para auto-cura persistente no banco.
 */
export function deduplicateInboxThreads<T extends Record<string, any>>(
  rawThreads: T[],
): DeduplicateInboxResult<T> {
  const active = (rawThreads || []).filter((t) => Boolean(t?.id) && !isThreadMergedDuplicate(t));

  // Primeiro agrupa por chave primária (e une @lid órfã quando existir DM com mesmo whatsapp_lid)
  const dmKeyBySecondaryLid = new Map<string, string>();
  for (const t of active) {
    const primaryKey = computeInboxThreadDedupeKey(t);
    if (primaryKey && primaryKey.startsWith("dm|")) {
      const lidKey = extractSecondaryLidKey(t);
      if (lidKey && !dmKeyBySecondaryLid.has(lidKey)) {
        dmKeyBySecondaryLid.set(lidKey, primaryKey);
      }
    }
  }

  const buckets = new Map<string, T[]>();
  const passthrough: T[] = [];

  for (const t of active) {
    const rawKey = computeInboxThreadDedupeKey(t);
    if (!rawKey) {
      passthrough.push(t);
      continue;
    }
    const effectiveKey = rawKey.startsWith("lid|")
      ? dmKeyBySecondaryLid.get(rawKey) || rawKey
      : rawKey;

    const list = buckets.get(effectiveKey);
    if (list) {
      list.push(t);
    } else {
      buckets.set(effectiveKey, [t]);
    }
  }

  const deduped: T[] = [...passthrough];
  const duplicatePairs: Array<{ keeperId: string; orphanId: string; dedupeKey: string }> = [];

  for (const [dedupeKey, group] of buckets.entries()) {
    if (group.length === 1) {
      deduped.push(group[0]);
      continue;
    }

    const keeper = pickCanonicalKeeperThread(group);
    const orphans = group.filter((item) => item.id !== keeper.id);

    // Encontra o item com a mensagem mais recente para exibir o preview correto na fila unificada
    const newest = [...group].sort((a, b) => threadTimestampMs(b) - threadTimestampMs(a))[0];

    const bestName =
      group
        .map((g) => g.group_subject || g.customer?.full_name || g.guest_name)
        .find((n) => !isGenericThreadName(n)) ||
      keeper.group_subject ||
      keeper.customer?.full_name ||
      keeper.guest_name;

    const bestAvatar =
      group.map((g) => g.avatar_url || g.customer?.avatar_url || g.metadata?.avatar_url).find(Boolean) ||
      null;

    const mergedTags = Array.from(
      new Set(group.flatMap((g) => (Array.isArray(g.tags) ? g.tags : [])).filter(Boolean)),
    );

    const sumMessages = group.reduce(
      (acc, g) => acc + (typeof g.total_messages === "number" ? g.total_messages : 0),
      0,
    );

    const mergedKeeper: T = {
      ...keeper,
      ...(newest && threadTimestampMs(newest) > threadTimestampMs(keeper)
        ? {
            last_message: newest.last_message ?? keeper.last_message,
            last_message_text: newest.last_message_text ?? keeper.last_message_text,
            last_message_at: newest.last_message_at ?? keeper.last_message_at,
            last_message_type: newest.last_message_type ?? keeper.last_message_type,
            last_customer_message_at:
              newest.last_customer_message_at ?? keeper.last_customer_message_at,
            last_staff_reply_at: newest.last_staff_reply_at ?? keeper.last_staff_reply_at,
            is_last_reply_staff: newest.is_last_reply_staff ?? keeper.is_last_reply_staff,
            waiting_for_reply: newest.waiting_for_reply ?? keeper.waiting_for_reply,
            waiting_minutes: newest.waiting_minutes ?? keeper.waiting_minutes,
            sla_status: newest.sla_status ?? keeper.sla_status,
            updated_at: newest.updated_at ?? keeper.updated_at,
          }
        : {}),
      ...(bestAvatar ? { avatar_url: bestAvatar } : {}),
      ...(keeper.is_group && bestName ? { group_subject: bestName } : {}),
      ...(mergedTags.length > 0 ? { tags: mergedTags } : {}),
      ...(sumMessages > 0 ? { total_messages: sumMessages } : {}),
      ...(keeper.customer
        ? {
            customer: {
              ...keeper.customer,
              ...(bestName ? { full_name: bestName } : {}),
              ...(bestAvatar ? { avatar_url: bestAvatar } : {}),
            },
          }
        : {}),
    };

    deduped.push(mergedKeeper);

    for (const orphan of orphans) {
      duplicatePairs.push({
        keeperId: String(keeper.id),
        orphanId: String(orphan.id),
        dedupeKey,
      });
    }
  }

  // Dedupe final defensivo por ID e ordenação por atividade mais recente
  const seenIds = new Set<string>();
  const uniqueById = deduped.filter((item) => {
    const id = String(item.id || "");
    if (!id || seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });

  uniqueById.sort((a, b) => threadTimestampMs(b) - threadTimestampMs(a));

  return {
    threads: uniqueById,
    duplicatePairs,
  };
}
