import { createHash } from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import { encryptConversationMessage } from "@/lib/conversation-crypto.server";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
} from "@/lib/whatsapp-canonical-phone";
import {
  toolCheckInventory,
  toolGetOrderStatus,
  toolHandoffToHuman,
  toolLookupTourismPackages,
} from "@/services/whatsapp-ai-agent-tools.server";
import {
  enqueueAndClaimDurableAiDebounce,
  executeGlobalOptOutCascade,
} from "@/services/whatsapp-enterprise-ai-engine.server";

function normalizePhone(value: string) {
  return canonicalizeWhatsAppPhoneE164(value);
}
function phoneHash(value: string) {
  return createHash("sha256").update(String(value)).digest("hex");
}
function triggerImmediateOutboxDrain(batchSize = 6): void {
  void import("./whatsapp-outbox.worker")
    .then((m) => m.runWhatsAppOutboxWorker({ batchSize }))
    .catch(() => null);
}

export function isConcreteDetailedCustomerDemand(text: string): boolean {
  const clean = String(text || "").trim();
  if (clean.split(/\s+/).length < 5) return false;
  const { intent } = detectInboundIntent(clean);
  return intent === "quote_request" || intent === "financial_query" || intent === "support_issue";
}

type InboundIdentityInput = {
  storeId: string;
  instanceId: string | null;
  provider: string;
  channel?: "whatsapp" | "instagram" | "messenger";
  externalUserId: string | null;
  phone: string;
  displayName: string | null;
  verifiedName?: string | null;
  avatarUrl?: string | null;
  username?: string | null;
};

export async function resolveWhatsAppIdentity(input: InboundIdentityInput) {
  const db = getServerClient();
  const resolvedChannel = input.channel || "whatsapp";
  const rawExternal = String(input.externalUserId || input.phone || "").trim();
  const isNonPhoneId =
    resolvedChannel !== "whatsapp" ||
    rawExternal.endsWith("@g.us") ||
    rawExternal.endsWith("@lid") ||
    input.phone.startsWith("ig:");
  const phone = isNonPhoneId ? null : normalizePhone(input.phone);
  const identityKey = phone || (isNonPhoneId && rawExternal ? rawExternal : null);
  if (!identityKey) return null;
  const hash = phoneHash(identityKey);
  let existing: any = null;
  if (input.externalUserId) {
    const result = await db
      .from("whatsapp_contact_identities")
      .select("*")
      .eq("store_id", input.storeId)
      .eq("provider", input.provider)
      .eq("external_user_id", input.externalUserId)
      .maybeSingle();
    existing = result.data;
  }
  if (!existing) {
    const result = await db
      .from("whatsapp_contact_identities")
      .select("*")
      .eq("store_id", input.storeId)
      .eq("provider", input.provider)
      .eq("phone_hash", hash)
      .maybeSingle();
    existing = result.data;
  }

  const { chooseCanonicalContactDisplayName } = await import("@/services/omnichannel-contact-enrichment.server");
  const existingMeta = (existing?.metadata && typeof existing.metadata === "object" ? existing.metadata : {}) as Record<string, any>;
  const isLockedByStaff = Boolean(existing?.name_locked_by_staff || existingMeta.name_locked_by_staff);
  const safeDisplayName = chooseCanonicalContactDisplayName({
    nameLockedByStaff: isLockedByStaff,
    existingDisplayName: existing?.display_name || null,
    incomingVerifiedName: input.verifiedName || null,
    incomingPushName: input.displayName || null,
    fallbackLabel: phone || rawExternal,
    digitsHint: phone ? phone.replace(/\D/g, "") : rawExternal.replace(/\D/g, ""),
  });

  const nowIso = new Date().toISOString();
  let linkedCrmCustomerId: string | null = existing?.crm_customer_id || null;
  if (!linkedCrmCustomerId && phone) {
    try {
      const { data: crmHit } = await db
        .from("customers_crm")
        .select("id")
        .eq("store_id", input.storeId)
        .eq("canonical_phone_e164", phone)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (crmHit?.id) linkedCrmCustomerId = crmHit.id;
    } catch {
      // Coluna canonical_phone_e164 ou mock pode nao existir antes da migration
    }
  }

  const corePayload: Record<string, any> = {
    store_id: input.storeId,
    channel_instance_id: input.instanceId,
    provider: input.provider,
    channel: resolvedChannel,
    external_user_id: input.externalUserId,
    phone_e164: phone,
    phone_hash: hash,
    display_name: safeDisplayName,
    profile_name: isLockedByStaff
      ? (existing?.profile_name || safeDisplayName)
      : (input.displayName || existing?.profile_name || null),
    metadata: {
      ...existingMeta,
      ...(isLockedByStaff ? { name_locked_by_staff: true } : {}),
      ...(input.avatarUrl ? { avatar_url: input.avatarUrl } : {}),
      ...(input.username ? { username: input.username } : {}),
    },
    last_seen_at: nowIso,
    updated_at: nowIso,
  };
  const enrichedPayload: Record<string, any> = {
    ...corePayload,
    ...(linkedCrmCustomerId ? { crm_customer_id: linkedCrmCustomerId } : {}),
    ...(isLockedByStaff ? { name_locked_by_staff: true } : {}),
    ...(input.avatarUrl ? { avatar_url: input.avatarUrl, avatar_synced_at: nowIso } : {}),
    ...(input.username ? { username: input.username } : {}),
  };

  if (existing) {
    let { data, error } = await db
      .from("whatsapp_contact_identities")
      .update(enrichedPayload)
      .eq("id", existing.id)
      .eq("store_id", input.storeId)
      .select()
      .single();
    if (error && /crm_customer_id|name_locked_by_staff|avatar_url|avatar_synced_at|username|channel|column|check/i.test(error.message || "")) {
      const fallbackCore = { ...corePayload, channel: "whatsapp" };
      ({ data, error } = await db
        .from("whatsapp_contact_identities")
        .update(fallbackCore)
        .eq("id", existing.id)
        .eq("store_id", input.storeId)
        .select()
        .single());
    }
    if (error) throw new Error(`identity_update_failed:${error.message}`);
    return data;
  }
  let { data, error } = await db.from("whatsapp_contact_identities").insert(enrichedPayload).select().single();
  if (error && /crm_customer_id|name_locked_by_staff|avatar_url|avatar_synced_at|username|channel|column|check/i.test(error.message || "")) {
    const fallbackCore = { ...corePayload, channel: "whatsapp" };
    ({ data, error } = await db.from("whatsapp_contact_identities").insert(fallbackCore).select().single());
  }
  if (error && (String((error as any).code || "") === "23505" || /duplicate|unique/i.test(error.message || ""))) {
    let recovered: any = null;
    if (input.externalUserId) {
      const r1 = await db
        .from("whatsapp_contact_identities")
        .select("*")
        .eq("store_id", input.storeId)
        .eq("provider", input.provider)
        .eq("external_user_id", input.externalUserId)
        .maybeSingle();
      recovered = r1.data;
    }
    if (!recovered) {
      const r2 = await db
        .from("whatsapp_contact_identities")
        .select("*")
        .eq("store_id", input.storeId)
        .eq("provider", input.provider)
        .eq("phone_hash", hash)
        .maybeSingle();
      recovered = r2.data;
    }
    if (recovered) return recovered;
  }
  if (error) throw new Error(`identity_insert_failed:${error.message}`);
  return data;
}

function normalizeMatchToken(raw: unknown): string {
  return String(raw || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function parseSmartDelayMs(raw: unknown): number {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return 0;
  const match = s.match(/^(\d+(?:[.,]\d+)?)\s*(s|seg|m|min|h|hr|hora|horas|d|dia|dias)?/i);
  if (!match) return 0;
  const amount = Number(match[1].replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const unit = (match[2] || "m").toLowerCase();
  let ms = amount * 60_000;
  if (unit.startsWith("s")) ms = amount * 1_000;
  else if (unit.startsWith("h")) ms = amount * 3_600_000;
  else if (unit.startsWith("d")) ms = amount * 86_400_000;
  return Math.min(7 * 86_400_000, Math.round(ms));
}

export function conditionMatches(condition: any, input: Record<string, any>): boolean {
  if (!condition?.config) return true;
  const action = String(condition.config.action || "").toLowerCase().trim();
  const ruleVal = String(condition.config.text ?? condition.config.value ?? "").trim();

  // 1. Condição de Expediente do Setor (Dentro / Fora)
  if (action === "within_schedule") {
    const isWithin = Boolean(input.isWithinSchedule ?? true);
    const norm = normalizeMatchToken(ruleVal);
    if (norm.includes("fora") || norm.includes("closed") || norm.includes("off") || norm === "false") {
      return !isWithin;
    }
    return isWithin;
  }

  // 2. Condição de Atendente Online Disponível
  if (action === "agent_online") {
    const hasOnline = Boolean(input.hasOnlineAgent ?? true);
    const norm = normalizeMatchToken(ruleVal);
    if (norm.includes("nao") || norm.includes("offline") || norm.includes("sem") || norm === "false") {
      return !hasOnline;
    }
    return hasOnline;
  }

  // 3. Condição de Estágio RFV (Lead / Recorrente / Ex-Cliente / VIP)
  if (action === "rfv_stage") {
    const expected = normalizeMatchToken(condition.config.rfv_stage || ruleVal);
    if (!expected || expected === "*") return true;
    const actual = normalizeMatchToken(input.rfvStage || input.rfv_stage);
    if (!actual) return false;
    return actual === expected || actual.includes(expected);
  }

  // 4. Condição de Tag do Cliente
  if (action === "customer_tag") {
    const expectedRaw = String(condition.config.tag || ruleVal || "").trim();
    if (!expectedRaw || expectedRaw === "*") return true;
    const expectedList = expectedRaw
      .split(/[,;\n|]+/)
      .map((t) => normalizeMatchToken(t))
      .filter(Boolean);
    const actualTags = Array.isArray(input.tags)
      ? input.tags.map((t: unknown) => normalizeMatchToken(t)).filter(Boolean)
      : [];
    if (actualTags.length === 0) return false;
    return expectedList.some((needle) => actualTags.some((tag: string) => tag === needle || tag.includes(needle)));
  }

  // 5. Keyword match condicional (Typebot-grade / branch_condition)
  if (condition.config.keyword) {
    const kw = String(condition.config.keyword).toLowerCase().trim();
    const text = String(input.text || "").toLowerCase();
    return text.includes(kw);
  }
  if (condition.config.keywords && Array.isArray(condition.config.keywords)) {
    const text = String(input.text || "").toLowerCase();
    return condition.config.keywords.some((k: string) => text.includes(k.toLowerCase().trim()));
  }
  if (typeof condition.config.text === "string" && condition.config.text.trim()) {
    const rule = condition.config.text.trim();
    if (rule === "*") return true;
    const text = String(input.text || "").toLowerCase();
    const parts = rule.split(/[,;\n|]+/).map((p: string) => p.trim().toLowerCase()).filter(Boolean);
    return parts.some((p: string) => text.includes(p));
  }
  if (!condition.config.field) return true;
  const actual = input[condition.config.field];
  if (condition.config.equals !== undefined) return actual === condition.config.equals;
  if (condition.config.in && Array.isArray(condition.config.in)) return condition.config.in.includes(actual);
  return true;
}

/**
 * Aplica opt-out imediato em todas as camadas (chat_threads, whatsapp_contact_identities,
 * leads_crm, customers_crm) e cancela envios pendentes de campanha na outbox.
 */
export async function enforceContactWhatsAppOptOut(params: {
  db: ReturnType<typeof getServerClient>;
  storeId: string;
  threadId: string;
  identityId?: string | null;
  phone: string;
  matchedPhrase: string | null;
  nowIso?: string;
}) {
  const { db, storeId, threadId, identityId, phone, matchedPhrase } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  const suffix8 = phoneDigits.length >= 8 ? phoneDigits.slice(-8) : "";

  const { data: thread } = await db
    .from("chat_threads")
    .select("metadata")
    .eq("id", threadId)
    .eq("store_id", storeId)
    .maybeSingle();
  const meta = (thread?.metadata && typeof thread.metadata === "object" ? thread.metadata : {}) as Record<string, any>;

  await db
    .from("chat_threads")
    .update({
      metadata: {
        ...meta,
        whatsapp_opt_out: true,
        whatsapp_opt_out_at: nowIso,
        whatsapp_opt_out_reason: matchedPhrase,
        handoff_mode: "human_queue",
        ai_auto_reply_enabled: false,
        ai_halted_reason: "customer_opt_out",
        ai_halted_at: nowIso,
      },
      updated_at: nowIso,
    })
    .eq("id", threadId)
    .eq("store_id", storeId);

  const ops: Array<PromiseLike<unknown>> = [];
  if (identityId) {
    ops.push(
      db
        .from("whatsapp_contact_identities")
        .update({
          consent_status: "opted_out",
          consent_source: "inbound_opt_out",
          consent_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", identityId)
        .eq("store_id", storeId),
      db
        .from("whatsapp_campaign_recipients")
        .update({ status: "cancelled", skip_reason: "customer_opt_out", updated_at: nowIso })
        .eq("store_id", storeId)
        .eq("identity_id", identityId)
        .in("status", ["eligible", "queued"]),
    );
  }
  if (suffix8) {
    ops.push(
      db
        .from("leads_crm")
        .update({
          whatsapp_opt_out: true,
          whatsapp_opt_out_at: nowIso,
          whatsapp_opt_out_reason: matchedPhrase,
          status: "lost",
          pipeline_stage: "lost",
          updated_at: nowIso,
        })
        .eq("store_id", storeId)
        .ilike("phone", `%${suffix8}%`),
      db
        .from("customers_crm")
        .update({ whatsapp_opt_out: true, whatsapp_opt_out_at: nowIso, updated_at: nowIso })
        .eq("store_id", storeId)
        .ilike("phone", `%${suffix8}%`),
      db
        .from("whatsapp_outbox")
        .update({
          status: "dead_letter",
          last_error_code: "OPT_OUT_SUPPRESSED",
          last_error_message: `Opt-out solicitado pelo contato (${matchedPhrase || "SAIR"}).`,
          updated_at: nowIso,
        })
        .eq("store_id", storeId)
        .ilike("recipient_phone", `%${suffix8}%`)
        .in("status", ["pending", "failed"]),
    );
  }
  await Promise.allSettled(ops);
}

/**
 * Marca destinatário de campanha recente como `replied` ao receber resposta do cliente.
 */
export async function markCampaignRecipientReplied(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  identityId: string | null | undefined,
): Promise<boolean> {
  if (!identityId) return false;
  try {
    const nowIso = new Date().toISOString();
    const { data: latest } = await db
      .from("whatsapp_campaign_recipients")
      .select("id, status")
      .eq("store_id", storeId)
      .eq("identity_id", identityId)
      .in("status", ["accepted", "sent", "delivered", "read"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!latest?.id) return false;
    const { error } = await (db as any)
      .from("whatsapp_campaign_recipients")
      .update({ status: "replied", replied_at: nowIso, updated_at: nowIso })
      .eq("id", latest.id)
      .eq("store_id", storeId);
    if (error && /column .* does not exist|schema cache/i.test(error.message || "")) {
      await db
        .from("whatsapp_campaign_recipients")
        .update({ status: "replied", updated_at: nowIso })
        .eq("id", latest.id)
        .eq("store_id", storeId);
    }
    return true;
  } catch {
    return false;
  }
}

export function isOutsideSupportSchedule(
  schedules: Array<{ day: string; hours: string; active: boolean }> | undefined,
  now: Date = new Date(),
  timeZone = "America/Sao_Paulo",
): boolean {
  if (!Array.isArray(schedules) || schedules.length === 0) return false;
  let dayIndex = now.getDay();
  let currentMinutes = now.getHours() * 60 + now.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const weekdayStr = parts.find((p) => p.type === "weekday")?.value || "";
    const hourVal = Number(parts.find((p) => p.type === "hour")?.value || 0);
    const minVal = Number(parts.find((p) => p.type === "minute")?.value || 0);
    const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    if (weekdayStr in weekdayMap) dayIndex = weekdayMap[weekdayStr];
    currentMinutes = (hourVal === 24 ? 0 : hourVal) * 60 + minVal;
  } catch {
    // fallback para relógio local caso Intl timezone falhe
  }

  const matchSchedule = schedules.find((item) => {
    const d = String(item.day || "").toLowerCase();
    if (dayIndex === 0) return d.includes("dom");
    if (dayIndex === 6) return d.includes("sáb") || d.includes("sab");
    return d.includes("seg") || d.includes("úteis") || d.includes("uteis");
  });

  if (!matchSchedule) return false;
  if (!matchSchedule.active) return true;

  const rangeMatch = String(matchSchedule.hours || "").match(/(\d{1,2}):(\d{2})\s*(?:às|as|-|a)\s*(\d{1,2}):(\d{2})/i);
  if (!rangeMatch) return false;
  const startMinutes = Number(rangeMatch[1]) * 60 + Number(rangeMatch[2]);
  const endMinutes = Number(rangeMatch[3]) * 60 + Number(rangeMatch[4]);
  return currentMinutes < startMinutes || currentMinutes > endMinutes;
}

/**
 * Verifica se o horário atual está fora do expediente da loja e enfileira resposta automática de ausência
 */
export async function checkStoreBusinessHoursAndAutoReply(input: {
  storeId: string;
  instanceId: string | null;
  provider: string;
  threadId: string;
  phone: string;
  senderName?: string | null;
}) {
  const db = getServerClient();
  const { data: store } = await db.from("stores").select("name, settings").eq("id", input.storeId).maybeSingle();
  const supportSettings = (store?.settings as any)?.support_settings;

  if (!supportSettings || supportSettings.auto_reply_enabled === false) return false;

  const todayKey = new Date().toISOString().slice(0, 10);
  const customerName = input.senderName?.trim() || "Cliente";
  const storeName = store?.name || "Nossa Loja";

  // Avalia expediente em 3 níveis (Empresa + Setor/Fila + Feriados) com fallback legado
  let isOutside = false;
  let sectorAwayMsg = "";
  try {
    const [{ data: threadRow }, { loadStoreRoutingSnapshot }, { resolveAutoRouteForIncomingMessage }] =
      await Promise.all([
        db
          .from("chat_threads")
          .select("department, metadata")
          .eq("id", input.threadId)
          .eq("store_id", input.storeId)
          .maybeSingle(),
        import("@/services/attendance-routing-engine.server"),
        import("@/lib/atendimento/auto-routing-schedule"),
      ]);

    const tMeta = (threadRow?.metadata && typeof threadRow.metadata === "object"
      ? threadRow.metadata
      : {}) as Record<string, any>;
    const snapshot = await loadStoreRoutingSnapshot(db, input.storeId);

    if (snapshot.sectors.length > 0 || snapshot.companySchedule) {
      const decision = resolveAutoRouteForIncomingMessage({
        requestedSectorKey: threadRow?.department || null,
        sectorSchedules: snapshot.sectors,
        agentSchedules: snapshot.agentSchedules,
        companySchedule: snapshot.companySchedule,
        holidays: snapshot.holidays,
        activeLoadByAgentId: snapshot.chatLoadByAgentId,
        globalAwayMessage: snapshot.globalAwayMessage,
        timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
      });
      isOutside = decision.mode === "after_hours";
      sectorAwayMsg = String(tMeta.sector_away_message || decision.awayMessage || "").trim();
    } else {
      isOutside = isOutsideSupportSchedule(supportSettings.support_schedules);
    }
  } catch {
    isOutside = isOutsideSupportSchedule(supportSettings.support_schedules);
  }

  const awayMessage = sectorAwayMsg || String(supportSettings.away_message || "").trim();
  const greetingMessage = String(supportSettings.greeting_message || "").trim();

  if (isOutside && awayMessage) {
    const renderedAway = awayMessage
      .replace(/\{\{\s*(nome_cliente|nome|senderName)\s*\}\}/gi, customerName)
      .replace(/\{\{\s*loja\s*\}\}/gi, storeName);
    const idempotencyKey = `away:${input.storeId}:${input.phone}:${todayKey}`;

    const { data: awayOutbox } = await db.from("whatsapp_outbox").upsert(
      {
        store_id: input.storeId,
        thread_id: input.threadId,
        channel_instance_id: input.instanceId,
        provider: input.provider,
        idempotency_key: idempotencyKey,
        recipient_phone: input.phone,
        message_type: "text",
        payload: { text: renderedAway, origin: "business_hours_away" },
        status: "pending",
      },
      { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }
    ).select("id").maybeSingle();
    if (awayOutbox?.id) triggerImmediateOutboxDrain(3);
    return true;
  }

  if (greetingMessage && supportSettings.greeting_enabled !== false) {
    const renderedGreeting = greetingMessage
      .replace(/\{\{\s*(nome_cliente|nome|senderName)\s*\}\}/gi, customerName)
      .replace(/\{\{\s*loja\s*\}\}/gi, storeName);
    const idempotencyKey = `greeting:${input.storeId}:${input.phone}:${todayKey}`;

    const { data: greetOutbox } = await db.from("whatsapp_outbox").upsert(
      {
        store_id: input.storeId,
        thread_id: input.threadId,
        channel_instance_id: input.instanceId,
        provider: input.provider,
        idempotency_key: idempotencyKey,
        recipient_phone: input.phone,
        message_type: "text",
        payload: { text: renderedGreeting, origin: "business_hours_greeting" },
        status: "pending",
      },
      { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }
    ).select("id").maybeSingle();
    if (greetOutbox?.id) triggerImmediateOutboxDrain(3);
    return true;
  }

  return false;
}

export async function dispatchWhatsAppInboundFlows(input: { storeId: string; instanceId: string | null; provider: string; threadId: string; identityId: string; phone: string; text: string; eventId?: string | null; payload: Record<string, any> }) {
  const rawRemote = String(input.payload?.key?.remoteJid || input.payload?.remoteJid || input.phone || "").toLowerCase();
  if (rawRemote.endsWith("@g.us") || rawRemote.endsWith("@newsletter") || input.payload?.isGroup === true) {
    return [];
  }
  const db = getServerClient();
  try {
    const { resolveContactCaptureSuppression } = await import("@/lib/whatsapp-contact-suppression.server");
    const suppression = await resolveContactCaptureSuppression(db, {
      storeId: input.storeId,
      identityId: input.identityId || null,
      phone: input.phone || null,
    });
    if (suppression.suppressed) {
      return [];
    }
  } catch {
    // Segue em ambientes sem tabela de supressão
  }
  const { data: flows, error } = await db.from("store_workflows").select("id, nodes, edges, entry_conditions, workflow_version, execution_count, channel_instance_id, trigger_type, channel").eq("store_id", input.storeId).eq("status", "active");
  if (error) throw new Error(`flow_lookup_failed:${error.message}`);
  const results: Array<{ workflowId: string; runId?: string; status: string; error?: string }> = [];
  const senderName = String(input.payload?.pushName || input.payload?.senderName || "Cliente");

  // 1. Precedência #1: Rastreia resposta de campanha + interceptação imediata e exclusiva de Opt-Out ("SAIR")
  await markCampaignRecipientReplied(db, input.storeId, input.identityId).catch(() => false);
  const { detectWhatsAppOptOut } = await import("@/lib/ai/niche-agent-engine");
  const earlyOptOut = detectWhatsAppOptOut(input.text);
  if (earlyOptOut.isOptOut) {
    const nowIso = new Date().toISOString();
    await enforceContactWhatsAppOptOut({
      db,
      storeId: input.storeId,
      threadId: input.threadId,
      identityId: input.identityId,
      phone: input.phone,
      matchedPhrase: earlyOptOut.matchedPhrase,
      nowIso,
    }).catch(() => null);

    await db
      .from("whatsapp_scheduled_messages")
      .update({ status: "cancelled", updated_at: nowIso })
      .eq("store_id", input.storeId)
      .eq("thread_id", input.threadId)
      .eq("status", "scheduled")
      .then(() => null, () => null);

    if (input.instanceId && input.phone) {
      await db
        .from("whatsapp_outbox")
        .upsert(
          {
            store_id: input.storeId,
            thread_id: input.threadId,
            channel_instance_id: input.instanceId,
            provider: input.provider,
            idempotency_key: `opt_out_ack:${input.storeId}:${input.threadId}:${nowIso.slice(0, 10)}`,
            recipient_phone: input.phone,
            message_type: "text",
            payload: {
              text: "Entendido! Agradeço o retorno — já retirei seu contato da nossa lista de envios para não te incomodar. Quando precisar, estaremos por aqui.",
              origin: "opt_out_confirmation",
            },
            status: "pending",
          },
          { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
        )
        .then(() => null, () => null);
    }
    return results;
  }

  // 2. Precedência #2: Executa store_workflows elegíveis primeiro; se algum responder ou definir stop_ai, encerra o turno.
  let workflowHandledMessage = false;

  const isIgInbound = input.provider === "instagram_graph_api";
  const eligibleFlows = (flows || []).filter((f: any) => {
    const ch = typeof f.channel === "string" ? f.channel.toLowerCase().trim() : "";
    const channelMatch = isIgInbound
      ? ch === "instagram" || ch === "omnichannel" || !ch
      : ch !== "instagram";
    if (!channelMatch) return false;
    return (
      Boolean(ch) ||
      ["whatsapp_inbound", "greeting_message", "keyword_auto_reply", "away_hours"].includes(
        String(f.trigger_type || ""),
      )
    );
  });

  // Pré-carrega flag global smart_ura_bypass de stores.settings.ai_automation_config
  let storeSmartUraBypass = true;
  try {
    const { data: storeCfgRow } = await db
      .from("stores")
      .select("settings")
      .eq("id", input.storeId)
      .maybeSingle();
    const rawAiCfg = (storeCfgRow?.settings as any)?.ai_automation_config;
    if (rawAiCfg && typeof rawAiCfg.smart_ura_bypass === "boolean") {
      storeSmartUraBypass = rawAiCfg.smart_ura_bypass;
    }
  } catch {
    storeSmartUraBypass = true;
  }

  // Pré-carrega contexto compartilhado somente se houver condição que o exija
  let sharedConditionCtx: {
    isWithinSchedule: boolean;
    hasOnlineAgent: boolean;
    rfvStage: string | null;
    tags: string[];
    customerId: string | null;
    leadId: string | null;
    department: string | null;
    storeName: string;
  } | null = null;

  const needsContext = eligibleFlows.some((f: any) =>
    (Array.isArray(f.nodes) ? f.nodes : []).some(
      (n: any) =>
        (n.type === "condition" &&
          ["within_schedule", "agent_online", "rfv_stage", "customer_tag"].includes(
            String(n.config?.action || "").toLowerCase(),
          )) ||
        (n.type === "action" &&
          ["send_proposal_png", "create_support_ticket", "create_pipe_task", "assign_agent", "apply_tag"].includes(
            String(n.config?.action || "").toLowerCase(),
          )),
    ),
  );

  if (needsContext) {
    try {
      const digits = String(input.phone || "").replace(/\D/g, "");
      const suffix8 = digits.length >= 8 ? digits.slice(-8) : "";
      const [{ data: threadRow }, { data: storeRow }] = await Promise.all([
        db
          .from("chat_threads")
          .select("id, customer_id, lead_id, department, tags")
          .eq("id", input.threadId)
          .eq("store_id", input.storeId)
          .maybeSingle(),
        db.from("stores").select("name").eq("id", input.storeId).maybeSingle(),
      ]);

      let isWithinSchedule = true;
      let hasOnlineAgent = true;
      try {
        const [{ loadStoreRoutingSnapshot }, { resolveAutoRouteForIncomingMessage }] = await Promise.all([
          import("@/services/attendance-routing-engine.server"),
          import("@/lib/atendimento/auto-routing-schedule"),
        ]);
        const snapshot = await loadStoreRoutingSnapshot(db, input.storeId);
        const decision = resolveAutoRouteForIncomingMessage({
          requestedSectorKey: (threadRow as any)?.department || null,
          sectorSchedules: snapshot.sectors,
          agentSchedules: snapshot.agentSchedules,
          companySchedule: snapshot.companySchedule,
          holidays: snapshot.holidays,
          activeLoadByAgentId: snapshot.chatLoadByAgentId,
          globalAwayMessage: snapshot.globalAwayMessage,
          timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
        });
        isWithinSchedule = decision.mode !== "after_hours";
        hasOnlineAgent = decision.mode === "agent" && Boolean(decision.assignedAgentId);
      } catch {
        // fallback seguro em mocks leves
      }

      let rfvStage: string | null = null;
      let leadId: string | null = (threadRow as any)?.lead_id || null;
      let leadTags: string[] = [];
      if (suffix8) {
        const [{ data: leadRow }, { data: custRow }] = await Promise.all([
          db
            .from("leads_crm")
            .select("id, status, tags, custom_fields")
            .eq("store_id", input.storeId)
            .ilike("phone", `%${suffix8}%`)
            .limit(1)
            .maybeSingle(),
          db
            .from("customers_crm")
            .select("id, rfv_segment, tags, metadata")
            .eq("store_id", input.storeId)
            .ilike("phone", `%${suffix8}%`)
            .limit(1)
            .maybeSingle(),
        ]);
        if (leadRow?.id && !leadId) leadId = leadRow.id;
        const cf = ((leadRow as any)?.custom_fields || {}) as Record<string, any>;
        const cMeta = ((custRow as any)?.metadata || {}) as Record<string, any>;
        rfvStage =
          String(
            (custRow as any)?.rfv_segment ||
              cf.rfv_stage ||
              cf.rfv_segment ||
              cMeta.rfv_stage ||
              (leadRow?.status ? "lead" : ""),
          ).trim() || null;
        if (Array.isArray((leadRow as any)?.tags)) leadTags.push(...(leadRow as any).tags.map(String));
        if (Array.isArray((custRow as any)?.tags)) leadTags.push(...(custRow as any).tags.map(String));
      }

      const threadTags = Array.isArray((threadRow as any)?.tags) ? (threadRow as any).tags.map(String) : [];
      sharedConditionCtx = {
        isWithinSchedule,
        hasOnlineAgent,
        rfvStage,
        tags: Array.from(new Set([...threadTags, ...leadTags])),
        customerId: (threadRow as any)?.customer_id || null,
        leadId,
        department: (threadRow as any)?.department || null,
        storeName: String(storeRow?.name || "Atendimento Oficial").trim(),
      };
    } catch {
      sharedConditionCtx = {
        isWithinSchedule: true,
        hasOnlineAgent: true,
        rfvStage: null,
        tags: [],
        customerId: null,
        leadId: null,
        department: null,
        storeName: "Atendimento Oficial",
      };
    }
  }

  for (const flow of eligibleFlows) {
    if (flow.channel_instance_id && flow.channel_instance_id !== input.instanceId) continue;
    const nodes = Array.isArray(flow.nodes) ? flow.nodes : [];

    // Trigger keyword match
    const trigger = nodes.find((n: any) => n.type === "trigger");
    if (trigger?.config?.keyword) {
      const kw = String(trigger.config.keyword).toLowerCase().trim();
      if (!input.text.toLowerCase().includes(kw)) continue;
    }
    if (trigger?.config?.keywords && Array.isArray(trigger.config.keywords)) {
      const matchAny = trigger.config.keywords.some((k: string) => input.text.toLowerCase().includes(k.toLowerCase().trim()));
      if (!matchAny) continue;
    }

    // Smart Pre-Attendance URA Bypass: quando a mensagem inicial já traz demanda detalhada clara
    // e o fluxo é apenas um menu genérico de saudação sem palavra-chave, pula a URA se o cliente ativou bypass inteligente.
    const hasKeywordTrigger = Boolean(
      trigger?.config?.keyword ||
      (Array.isArray(trigger?.config?.keywords) && trigger.config.keywords.length > 0),
    );
    const isPureUraGreetingFlow =
      !hasKeywordTrigger &&
      (storeSmartUraBypass || (flow as any)?.entry_conditions?.smart_ura_bypass === true) &&
      (String(flow.trigger_type || "") === "greeting_message" || (flow as any)?.entry_conditions?.smart_ura_bypass === true) &&
      nodes.some((n: any) => n.type === "action" && ["send_buttons", "send_list"].includes(String(n.config?.action || ""))) &&
      !nodes.some((n: any) => n.type === "action" && String(n.config?.action || "") === "ai_sdr_reply");
    if (isPureUraGreetingFlow && isConcreteDetailedCustomerDemand(input.text)) {
      continue;
    }

    const conditions = nodes.filter((node: any) => node.type === "condition");
    const evalInput = {
      ...input.payload,
      text: input.text,
      provider: input.provider,
      ...(sharedConditionCtx || {}),
    };
    if (!conditions.every((node: any) => conditionMatches(node, evalInput))) continue;

    const { data: run, error: runError } = await db.from("whatsapp_flow_runs").insert({ workflow_id: flow.id, store_id: input.storeId, thread_id: input.threadId, identity_id: input.identityId, trigger_event_id: input.eventId || null, status: "running", input_payload: { text: input.text, provider: input.provider, payload: input.payload }, output_payload: {}, current_node_id: nodes[0]?.id || null }).select("id").single();
    if (runError || !run) { results.push({ workflowId: flow.id, status: "failed", error: runError?.message || "run_not_created" }); continue; }
    try {
      let sent = 0;
      let delayOffsetMs = 0;
      const storeNameForVars = sharedConditionCtx?.storeName || "Atendimento Oficial";

      for (const node of nodes.filter((n: any) => n.type === "action")) {
        const action = node.config?.action || (node.config?.messageTemplate ? "send_text" : undefined);
        const scheduledAtIso =
          delayOffsetMs > 0 ? new Date(Date.now() + delayOffsetMs).toISOString() : undefined;

        if (action === "smart_delay") {
          delayOffsetMs += parseSmartDelayMs(node.config?.delay ?? node.config?.text);
        } else if (action === "set_consent") {
          const consent = node.config?.consent_status;
          if (["unknown", "opted_in", "opted_out"].includes(consent)) await db.from("whatsapp_contact_identities").update({ consent_status: consent, consent_source: `flow:${flow.id}`, consent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", input.identityId).eq("store_id", input.storeId);
        } else if (action === "assign_agent") {
          if (node.config?.profile_id) {
            await db.from("chat_threads").update({ assigned_to_profile_id: node.config.profile_id, updated_at: new Date().toISOString() }).eq("id", input.threadId).eq("store_id", input.storeId);
          } else {
            const { routeIncomingChatConversation } = await import("@/services/attendance-routing-engine.server");
            await routeIncomingChatConversation({
              db,
              storeId: input.storeId,
              threadId: input.threadId,
              channelInstanceId: input.instanceId,
              requestedSectorSlug: String(node.config?.department || node.config?.text || "").trim() || null,
              customerName: senderName,
              customerPhone: input.phone,
              customerId: sharedConditionCtx?.customerId || null,
              isNewThread: true,
            }).catch(() => null);
          }
        } else if (action === "route_department" && (node.config?.department || node.config?.text)) {
          await db.from("chat_threads").update({ department: String(node.config.department || node.config.text).trim(), updated_at: new Date().toISOString() }).eq("id", input.threadId).eq("store_id", input.storeId);
        } else if ((action === "add_tag" || action === "apply_tag") && (node.config?.tag || node.config?.text)) {
          const rawTag = String(node.config.tag || node.config.text).trim();
          const newTags = rawTag.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
          const { data: t } = await db.from("chat_threads").select("tags").eq("id", input.threadId).eq("store_id", input.storeId).maybeSingle();
          const currentTags = Array.isArray(t?.tags) ? t.tags.map(String) : [];
          const mergedTags = Array.from(new Set([...currentTags, ...newTags]));
          await db.from("chat_threads").update({ tags: mergedTags, updated_at: new Date().toISOString() }).eq("id", input.threadId).eq("store_id", input.storeId);
          if (sharedConditionCtx?.leadId) {
            await db.from("leads_crm").update({ tags: mergedTags, updated_at: new Date().toISOString() }).eq("id", sharedConditionCtx.leadId).eq("store_id", input.storeId);
          }
        } else if (action === "create_support_ticket") {
          const subject = String(node.config?.text || node.title || "Chamado via Fluxo WhatsApp").trim().slice(0, 140);
          const sectorSlug = String(node.config?.department || sharedConditionCtx?.department || "suporte").trim();
          const { routeSupportTicketAutomatically } = await import("@/services/attendance-routing-engine.server");
          const ticketRouting = await routeSupportTicketAutomatically({
            db,
            storeId: input.storeId,
            departmentSlug: sectorSlug,
            category: "atendimento",
          }).catch(() => null);
          await (db as any)
            .from("operator_support_tickets")
            .insert({
              store_id: input.storeId,
              thread_id: input.threadId,
              customer_name: senderName,
              customer_phone: input.phone,
              subject,
              description: `Aberto automaticamente pelo fluxo "${flow.id}". Mensagem: ${input.text.slice(0, 500)}`,
              category: "atendimento",
              priority: "medium",
              status: "open",
              department_slug: ticketRouting?.departmentSlug || sectorSlug,
              assigned_to_profile_id: ticketRouting?.assignedToProfileId || null,
            })
            .select("id")
            .maybeSingle();
        } else if (action === "create_pipe_task") {
          const taskTitle = String(node.config?.text || node.title || `Follow-up ${senderName}`).trim().slice(0, 140);
          await (db as any)
            .from("workspace_tasks")
            .insert({
              store_id: input.storeId,
              title: taskTitle,
              description: `Criada automaticamente via fluxo WhatsApp.\nContato: ${senderName} (${input.phone})\nMensagem: ${input.text.slice(0, 500)}`,
              status: "todo",
              priority: "medium",
              customer_id: sharedConditionCtx?.customerId || null,
              crm_lead_id: sharedConditionCtx?.leadId || null,
              custom_fields: {
                source: "whatsapp_flow_builder",
                thread_id: input.threadId,
                workflow_id: flow.id,
                customer_phone: input.phone,
              },
            })
            .then(() => null, () => null);
        } else if (action === "send_proposal_png") {
          const canonicalDigits = canonicalizeWhatsAppPhoneDigits(input.phone);
          const phoneVariants = buildCanonicalPhoneVariants(input.phone);
          let resolvedLeadId = sharedConditionCtx?.leadId || null;
          if (!resolvedLeadId) {
            const { data: thRow } = await db
              .from("chat_threads")
              .select("lead_id")
              .eq("id", input.threadId)
              .eq("store_id", input.storeId)
              .maybeSingle();
            resolvedLeadId = (thRow as any)?.lead_id || null;
          }

          let proposal: Record<string, any> | null = null;
          if (resolvedLeadId) {
            const { data: byLead } = await (db as any)
              .from("travel_proposals")
              .select("id, lead_id, title, destination, destination_city, total_price_cents, pricing, public_token, visual_card_url, customer_name, client_name, client_whatsapp, client_phone")
              .eq("store_id", input.storeId)
              .eq("lead_id", resolvedLeadId)
              .order("updated_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (byLead?.id) proposal = byLead;
          }

          if (!proposal && canonicalDigits.length >= 10 && phoneVariants.length > 0) {
            const { data: candidates } = await (db as any)
              .from("travel_proposals")
              .select("id, lead_id, title, destination, destination_city, total_price_cents, pricing, public_token, visual_card_url, customer_name, client_name, client_whatsapp, client_phone")
              .eq("store_id", input.storeId)
              .order("updated_at", { ascending: false })
              .limit(25);
            if (Array.isArray(candidates)) {
              proposal =
                candidates.find((row: any) => {
                  const rowWa = canonicalizeWhatsAppPhoneDigits(row.client_whatsapp);
                  const rowPh = canonicalizeWhatsAppPhoneDigits(row.client_phone);
                  return (
                    (rowWa && rowWa === canonicalDigits) ||
                    (rowPh && rowPh === canonicalDigits) ||
                    phoneVariants.includes(String(row.client_whatsapp || "").trim()) ||
                    phoneVariants.includes(String(row.client_phone || "").trim())
                  );
                }) || null;
            }
          }

          // P0-04 Guard: Jamais enviar proposta de outro cliente caso nem lead_id nem telefone coincidam!
          if (!proposal?.id) {
            continue;
          }

          const suffix8 = canonicalDigits.length >= 8 ? canonicalDigits.slice(-8) : "";
          let cardUrl: string | null = proposal.visual_card_url || null;
          const resolvedDestination = proposal.destination || proposal.destination_city || "Seu Roteiro";
          const resolvedCustomerName = proposal.customer_name || proposal.client_name || senderName;
          const resolvedTotalCents = Number(
            proposal.total_price_cents ?? proposal.pricing?.total_cents ?? 0,
          );
          const proposalLink = proposal.public_token
            ? `https://waesy.com.br/proposta/${proposal.public_token}`
            : String(node.config?.text || "").trim();
          if (proposal.id && !cardUrl) {
            try {
              const { renderAndUploadProposalVisualCard } = await import("@/services/proposal-card-renderer.server");
              const rendered = await renderAndUploadProposalVisualCard({
                db: db as any,
                storeId: input.storeId,
                input: {
                  storeName: storeNameForVars,
                  title: proposal.title || "Proposta Personalizada",
                  destination: resolvedDestination,
                  customerName: resolvedCustomerName,
                  totalPriceCents: resolvedTotalCents,
                  proposalUrl: proposalLink || `https://waesy.com.br/proposta/${proposal.public_token || proposal.id}`,
                  publicToken: proposal.public_token || proposal.id,
                },
              });
              cardUrl = rendered?.mediaUrl || null;
            } catch {
              // segue com link textual caso storage falhe
            }
          }
          const captionText = `Olá ${senderName}! Sua proposta *${proposal.title || resolvedDestination || "Personalizada"}* está pronta.${proposalLink ? `\n\nConfira e aprove online: ${proposalLink}` : ""}`;
          const { data: outbox, error: outboxError } = await db.from("whatsapp_outbox").upsert({
            store_id: input.storeId,
            thread_id: input.threadId,
            channel_instance_id: input.instanceId,
            provider: input.provider,
            idempotency_key: `flow:${flow.id}:run:${run.id}:node:${node.id}`,
            recipient_phone: input.phone,
            message_type: cardUrl ? "image" : "text",
            payload: cardUrl
              ? { media_url: cardUrl, caption: captionText, text: captionText, origin: "flow_send_proposal_png", ...(suffix8 ? { phone_suffix: suffix8 } : {}) }
              : { text: captionText, origin: "flow_send_proposal_png" },
            ...(scheduledAtIso ? { next_attempt_at: scheduledAtIso } : {}),
            status: "pending",
          }, { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
          if (outboxError) throw new Error(`outbox_enqueue_failed:${outboxError.message}`);
          if (outbox?.id) sent++;
        } else if (action === "send_text" || action === "send_template") {
          const rawBody = String(node.config?.text || node.config?.messageTemplate || "").trim();
          const shortcutCandidate =
            String(node.config?.templateShortcut || "").trim() ||
            (rawBody.startsWith("/") && !rawBody.includes(" ") ? rawBody.slice(1).trim() : "");
          if (!rawBody && !shortcutCandidate) continue;

          let outboxType = "text";
          let outboxPayload: Record<string, unknown> = {};

          if (shortcutCandidate) {
            const { data: tplRow } = await (db as any)
              .from("store_quick_answers")
              .select("*")
              .eq("store_id", input.storeId)
              .eq("shortcut", shortcutCandidate.toLowerCase())
              .maybeSingle();
            if (tplRow) {
              const { buildHybridTemplateFromQuickAnswer, renderHybridTemplateForProvider } = await import(
                "@/lib/whatsapp-hybrid-templates"
              );
              const def = buildHybridTemplateFromQuickAnswer(tplRow, storeNameForVars);
              const rendered = renderHybridTemplateForProvider({
                template: def,
                provider: input.provider,
                variables: {
                  nome_cliente: senderName,
                  nome: senderName,
                  telefone: input.phone,
                  loja: storeNameForVars,
                  empresa: storeNameForVars,
                  ...(input.payload || {}),
                },
              });
              if (rendered.mode === "meta_template") {
                outboxType = "template";
                outboxPayload = { template: rendered.template, text: rendered.renderedText };
              } else if (rendered.mode === "media") {
                outboxType = rendered.mediaType;
                outboxPayload = { media_url: rendered.mediaUrl, caption: rendered.renderedText, text: rendered.renderedText };
              } else {
                outboxType = "text";
                outboxPayload = { text: rendered.renderedText };
              }
            }
          }

          if (!outboxPayload.text && !outboxPayload.template) {
            const body = rawBody
              .replace(/\{\{\s*(senderName|nome_cliente|nome)\s*\}\}/gi, senderName)
              .replace(/\{\{\s*(senderMobile|telefone)\s*\}\}/gi, input.phone)
              .replace(/\{\{\s*(loja|empresa)\s*\}\}/gi, storeNameForVars)
              .replace(/\{(nome_cliente|nome)\}/gi, senderName);
            outboxType = "text";
            outboxPayload = { text: body };
          }

          const { data: outbox, error: outboxError } = await db.from("whatsapp_outbox").upsert({
            store_id: input.storeId,
            thread_id: input.threadId,
            channel_instance_id: input.instanceId,
            provider: input.provider,
            idempotency_key: `flow:${flow.id}:run:${run.id}:node:${node.id}`,
            recipient_phone: input.phone,
            message_type: outboxType,
            payload: outboxPayload,
            ...(scheduledAtIso ? { next_attempt_at: scheduledAtIso } : {}),
            status: "pending",
          }, { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
          if (outboxError) throw new Error(`outbox_enqueue_failed:${outboxError.message}`);
          if (outbox?.id) sent++;
        } else if (action === "send_buttons" || action === "send_list") {
          const rawSpec = String(node.config?.text || node.config?.messageTemplate || "").trim();
          const options = rawSpec
            .split(/[,;\n]+/)
            .map((item: string) => item.trim())
            .filter(Boolean);
          const promptText = options.length > 0
            ? `Olá ${senderName}, escolha uma opção para prosseguirmos:`
            : "Olá, selecione uma opção abaixo:";
          const payload =
            action === "send_list"
              ? {
                  text: promptText,
                  title: String(node.title || "Menu de Atendimento"),
                  buttonText: "Ver opções",
                  footer: storeNameForVars,
                  sections: [
                    {
                      title: "Opções",
                      rows: (options.length > 0 ? options : ["Atendimento Comercial", "Financeiro"]).slice(0, 10).map((opt, idx) => ({
                        rowId: `list_${idx + 1}`,
                        title: opt.slice(0, 24),
                      })),
                    },
                  ],
                }
              : {
                  text: promptText,
                  title: String(node.title || "Opções Rápidas"),
                  footer: storeNameForVars,
                  buttons: (options.length > 0 ? options : ["Falar com Consultor", "Ver Catálogo"]).slice(0, 3).map((opt, idx) => ({
                    id: `btn_${idx + 1}`,
                    title: opt.slice(0, 20),
                  })),
                };
          const { data: outbox, error: outboxError } = await db.from("whatsapp_outbox").upsert({
            store_id: input.storeId,
            thread_id: input.threadId,
            channel_instance_id: input.instanceId,
            provider: input.provider,
            idempotency_key: `flow:${flow.id}:run:${run.id}:node:${node.id}`,
            recipient_phone: input.phone,
            message_type: input.provider === "meta_cloud_api" ? "text" : "interactive",
            payload: { ...payload, text: `${promptText}\n${(options.length > 0 ? options : ["Atendimento"]).map((o, i) => `${i + 1}. ${o}`).join("\n")}` },
            ...(scheduledAtIso ? { next_attempt_at: scheduledAtIso } : {}),
            status: "pending",
          }, { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
          if (outboxError) throw new Error(`outbox_enqueue_failed:${outboxError.message}`);
          if (outbox?.id) sent++;
        } else if (action === "stop_ai") {
          workflowHandledMessage = true;
        } else if (
          action === "ai_sdr_reply" ||
          action === "tourism_triage_4as" ||
          action === "tourism_pre_boarding_voucher" ||
          action === "tourism_post_trip_nps" ||
          action === "tourism_rfv_reactivation" ||
          action === "mobility_quote_dispatch" ||
          action === "catalog_reservation_sdr" ||
          action === "corporate_travel_quote" ||
          action === "booking_schedule_sdr" ||
          action === "booking_noshow_reminder" ||
          action === "booking_waitlist_fill" ||
          action === "booking_return_cycle" ||
          action === "kds_status_notify" ||
          action === "delivery_status_notify" ||
          action === "loyalty_reactivation_sdr" ||
          action === "event_ticket_sale" ||
          action === "event_qr_delivery" ||
          action === "event_gate_reminder" ||
          action === "event_post_feedback" ||
          action === "service_case_triage" ||
          action === "send_signflow_contract" ||
          action === "send_pix_billing" ||
          action === "service_status_update" ||
          action === "automotive_checkin_os" ||
          action === "automotive_quote_approval" ||
          action === "automotive_ready_pickup" ||
          action === "automotive_km_reminder" ||
          action === "order_shipping_notify" ||
          action === "cart_recovery_sdr"
        ) {
          const isDynamicLlmNode =
            action === "ai_sdr_reply" ||
            action === "tourism_triage_4as" ||
            action === "catalog_reservation_sdr" ||
            action === "booking_schedule_sdr" ||
            action === "cart_recovery_sdr";

          let replyBody = "";
          if (isDynamicLlmNode) {
            try {
              const [{ orchestrateWhatsAppAiReply }, { data: flowThreadRow }] = await Promise.all([
                import("@/services/whatsapp-ai-orchestrator.server"),
                db
                  .from("chat_threads")
                  .select("metadata, attribution")
                  .eq("id", input.threadId)
                  .eq("store_id", input.storeId)
                  .maybeSingle(),
              ]);
              const mappedSlug =
                action === "tourism_triage_4as"
                  ? "turis_sondagem_4as"
                  : action === "cart_recovery_sdr"
                    ? "core_followup_antivacuo"
                    : action === "booking_schedule_sdr"
                      ? "agenda_concierge_clinico"
                      : action === "catalog_reservation_sdr"
                        ? "retail_stock_sdr"
                        : detectInboundIntent(input.text).agentSlug;
              const flowThreadMeta = (flowThreadRow?.metadata && typeof flowThreadRow.metadata === "object"
                ? flowThreadRow.metadata
                : {}) as Record<string, any>;
              const orchestrated = await orchestrateWhatsAppAiReply({
                db,
                storeId: input.storeId,
                threadId: input.threadId,
                phone: input.phone,
                customerName: senderName,
                latestMessageText: input.text,
                effectiveAgentSlug: mappedSlug,
                intent: action === "ai_sdr_reply" ? detectInboundIntent(input.text).intent : "quote_request",
                threadMeta: {
                  ...flowThreadMeta,
                  channel: isIgInbound ? "instagram" : String(flowThreadMeta.channel || "whatsapp"),
                },
                threadAttribution:
                  flowThreadRow?.attribution && typeof flowThreadRow.attribution === "object"
                    ? (flowThreadRow.attribution as Record<string, any>)
                    : null,
              });
              if (orchestrated.replyText && orchestrated.replyText.trim()) {
                replyBody = orchestrated.replyText.trim();
              }
            } catch {
              // fallback determinístico seguro abaixo caso a chamada de IA falhe
            }
          }

          if (!replyBody) {
            const isTourismAction = action.startsWith("tourism_") || action === "corporate_travel_quote";
            const [products, packages, recentOrders] = await Promise.all([
              toolCheckInventory({ storeId: input.storeId, query: input.text.slice(0, 80), limit: 3 }).catch(() => []),
              isTourismAction
                ? toolLookupTourismPackages({ storeId: input.storeId, query: input.text.slice(0, 80), limit: 2 }).catch(() => [])
                : Promise.resolve([]),
              toolGetOrderStatus({ storeId: input.storeId, customerPhone: input.phone }).catch(() => ({ orders: [] })),
            ]);

            const lines: string[] = [];
            if (action === "mobility_quote_dispatch") {
              lines.push(`Olá ${senderName}! Para simular sua corrida ou frete, informe o endereço de origem e destino.`);
            } else if (action === "tourism_triage_4as") {
              lines.push(`Olá ${senderName}! Para montarmos seu roteiro sob medida na ${storeNameForVars}, me conte destino desejado, datas aproximadas e quantos viajantes vão embarcar.`);
            } else if (action === "tourism_pre_boarding_voucher") {
              lines.push(`Olá ${senderName}! Estamos preparando seu checklist de pré-embarque e vouchers consolidados. Deseja receber o resumo agora?`);
            } else if (action === "tourism_post_trip_nps") {
              lines.push(`Olá ${senderName}! Esperamos que sua viagem com a ${storeNameForVars} tenha sido incrível! De 0 a 10, como avalia nossa equipe?`);
            } else if (action === "tourism_rfv_reactivation") {
              lines.push(`Olá ${senderName}! Selecionamos oportunidades exclusivas de viagem para clientes da ${storeNameForVars}. Qual destino está nos seus planos?`);
            } else if (action === "corporate_travel_quote") {
              lines.push(
                packages.length > 0
                  ? `Olá ${senderName}! Localizei roteiros relacionados: ${packages.map((p) => `${p.title} (${p.priceDisplay})`).join("; ")}. Informe datas e número de viajantes para emissão.`
                  : `Olá ${senderName}! Informe origem, destino e datas de ida/volta para preparamos sua cotação aérea/pacote.`
              );
            } else if (action === "booking_schedule_sdr" || action === "booking_waitlist_fill") {
              lines.push(`Olá ${senderName}! Qual procedimento ou serviço você deseja agendar na ${storeNameForVars} e qual período do dia fica melhor para você?`);
            } else if (action === "booking_noshow_reminder") {
              lines.push(`Olá ${senderName}! Passando para confirmar seu atendimento agendado na ${storeNameForVars}. Podemos confirmar sua presença?`);
            } else if (action === "booking_return_cycle") {
              lines.push(`Olá ${senderName}! Chegou o período ideal para seu retorno na ${storeNameForVars}. Quer ver os próximos horários disponíveis?`);
            } else if (action === "kds_status_notify") {
              lines.push(`Olá ${senderName}! Seu pedido na ${storeNameForVars} entrou em preparo na cozinha. Avisaremos assim que sair!`);
            } else if (action === "delivery_status_notify" || action === "order_shipping_notify") {
              lines.push(`Olá ${senderName}! Seu pedido na ${storeNameForVars} saiu para entrega. Qualquer dúvida, responda por aqui.`);
            } else if (action === "loyalty_reactivation_sdr") {
              lines.push(`Olá ${senderName}! Sentimos sua falta na ${storeNameForVars} e preparamos uma condição especial para seu próximo pedido.`);
            } else if (action === "event_ticket_sale" || action === "event_qr_delivery") {
              lines.push(`Olá ${senderName}! Informe qual lote ou setor deseja garantir na ${storeNameForVars} para enviarmos o checkout e seu ingresso QR.`);
            } else if (action === "event_gate_reminder") {
              lines.push(`Olá ${senderName}! Lembrete da ${storeNameForVars}: mantenha seu QR Code em mãos na entrada. Nos vemos em breve!`);
            } else if (action === "event_post_feedback") {
              lines.push(`Olá ${senderName}! Obrigado por participar do evento da ${storeNameForVars}. De 0 a 10, o que achou da experiência?`);
            } else if (action === "service_case_triage" || action === "service_status_update") {
              lines.push(`Olá ${senderName}! Recebemos sua solicitação na ${storeNameForVars}. Compartilhe o número do protocolo ou detalhes do caso para agilizarmos.`);
            } else if (action === "send_signflow_contract") {
              lines.push(`Olá ${senderName}! Sua minuta contratual da ${storeNameForVars} está pronta para assinatura digital. Confirme seu e-mail para liberarmos o link.`);
            } else if (action === "send_pix_billing") {
              lines.push(`Olá ${senderName}! Seguem os dados para pagamento Pix na ${storeNameForVars}. Assim que compensar, enviaremos o recibo automaticamente.`);
            } else if (action === "automotive_checkin_os") {
              lines.push(`Olá ${senderName}! Informe a placa, modelo do veículo e o serviço desejado para abrirmos sua OS na ${storeNameForVars}.`);
            } else if (action === "automotive_quote_approval") {
              lines.push(`Olá ${senderName}! O diagnóstico do seu veículo na ${storeNameForVars} ficou pronto. Deseja aprovar o orçamento de peças e serviços?`);
            } else if (action === "automotive_ready_pickup") {
              lines.push(`Olá ${senderName}! Seu veículo já está revisado e pronto para retirada na ${storeNameForVars}!`);
            } else if (action === "automotive_km_reminder") {
              lines.push(`Olá ${senderName}! Está na hora da revisão preventiva do seu veículo na ${storeNameForVars}. Quer agendar um horário?`);
            } else if (action === "cart_recovery_sdr") {
              lines.push(`Olá ${senderName}! Vi que seu atendimento na ${storeNameForVars} ficou em aberto. Posso te ajudar com alguma dúvida ou condição de pagamento?`);
            } else if (products.length > 0) {
              lines.push(`Olá ${senderName}! Encontrei em nosso catálogo: ${products.map((p) => `${p.title} (${p.priceDisplay}${p.inStock ? "" : " - sob consulta"})`).join("; ")}. Deseja finalizar ou tirar dúvidas?`);
            } else if (recentOrders.orders.length > 0) {
              const latest = recentOrders.orders[0];
              lines.push(`Olá ${senderName}! Seu pedido mais recente (${latest.displayId}) está com status "${latest.statusLabel}" (${latest.totalDisplay}). Como posso ajudar?`);
            } else if (packages.length > 0) {
              lines.push(`Olá ${senderName}! Confira os pacotes disponíveis: ${packages.map((p) => `${p.title} por ${p.priceDisplay}`).join("; ")}.`);
            } else {
              lines.push(`Olá ${senderName}! Recebi sua mensagem na ${storeNameForVars} e já encaminhei seu contexto para nossa equipe comercial.`);
              await toolHandoffToHuman({
                storeId: input.storeId,
                threadId: input.threadId,
                targetDepartment: "comercial",
                summaryReason: `Fluxo ${action} sem correspondência direta no catálogo para "${input.text.slice(0, 120)}".`,
              }).catch(() => null);
            }
            replyBody = lines.join(" ").trim();
          }

          if (replyBody) {
            const { data: outbox, error: outboxError } = await db.from("whatsapp_outbox").upsert({
              store_id: input.storeId,
              thread_id: input.threadId,
              channel_instance_id: input.instanceId,
              provider: input.provider,
              idempotency_key: `flow:${flow.id}:run:${run.id}:node:${node.id}`,
              recipient_phone: input.phone,
              message_type: "text",
              payload: { text: replyBody, origin: `flow_${action}` },
              ...(scheduledAtIso ? { next_attempt_at: scheduledAtIso } : {}),
              status: "pending",
            }, { onConflict: "store_id,idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
            if (outboxError) throw new Error(`outbox_enqueue_failed:${outboxError.message}`);
            if (outbox?.id) sent++;
          }
        }
        if (node.config?.stop_ai === true) {
          workflowHandledMessage = true;
        }
        await db.from("whatsapp_flow_runs").update({ current_node_id: node.id, updated_at: new Date().toISOString() }).eq("id", run.id);
      }
      if (sent > 0 || (flow as any)?.entry_conditions?.stop_ai === true) {
        workflowHandledMessage = true;
      }
      if (sent > 0 && delayOffsetMs === 0) {
        triggerImmediateOutboxDrain(Math.min(10, sent + 2));
      }
      await db.from("whatsapp_flow_runs").update({ status: "completed", output_payload: { outbox_enqueued: sent, delay_offset_ms: delayOffsetMs }, finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", run.id);
      await db.from("store_workflows").update({ execution_count: (flow as any).execution_count ? (flow as any).execution_count + 1 : 1, last_run_at: new Date().toISOString() }).eq("id", flow.id).eq("store_id", input.storeId);
      results.push({ workflowId: flow.id, runId: run.id, status: "completed" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "flow_execution_failed";
      await db.from("whatsapp_flow_runs").update({ status: "failed", error_code: "ACTION_FAILED", error_message: message, finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", run.id);
      results.push({ workflowId: flow.id, runId: run.id, status: "failed", error: message });
    }
  }

  // Se um fluxo visual tratou a mensagem (enviou resposta ou declarou stop_ai), não dispara ausência nem IA em paralelo
  if (workflowHandledMessage) {
    return results;
  }

  // 3. Precedência #3 vs #4: Só envia auto-reply de expediente/ausência quando a IA NÃO está ativa em modo autonomous / ai_plantao
  let skipAwayForAutonomousAi = false;
  try {
    const [{ data: storeAiRow }, { data: threadAiRow }] = await Promise.all([
      db.from("stores").select("settings").eq("id", input.storeId).maybeSingle(),
      db.from("chat_threads").select("metadata").eq("id", input.threadId).eq("store_id", input.storeId).maybeSingle(),
    ]);
    const aiCfg = ((storeAiRow?.settings as any)?.ai_automation_config || {}) as Record<string, any>;
    const thMeta = (threadAiRow?.metadata && typeof threadAiRow.metadata === "object"
      ? threadAiRow.metadata
      : {}) as Record<string, any>;
    const isPlantao = thMeta.ai_off_hours_active === true && thMeta.handoff_mode === "ai_plantao";
    const isHumanTaken =
      thMeta.handoff_mode === "human_active" ||
      thMeta.handoff_mode === "human_queue" ||
      thMeta.ai_auto_reply_enabled === false ||
      thMeta.whatsapp_opt_out === true;
    if (!isHumanTaken && (aiCfg.mode === "autonomous" || isPlantao)) {
      skipAwayForAutonomousAi = true;
    }
  } catch {
    skipAwayForAutonomousAi = false;
  }

  if (!skipAwayForAutonomousAi) {
    await checkStoreBusinessHoursAndAutoReply({ ...input, senderName }).catch(() => null);
  }

  await evaluateControlledAiInboundRuntime(input).catch(() => null);
  return results;
}

export type ControlledAiMode = "disabled" | "assisted" | "sandbox" | "autonomous";

export interface ControlledAiDecisionLog {
  decisionId: string;
  timestamp: string;
  storeId: string;
  threadId: string;
  mode: ControlledAiMode;
  intent: "quote_request" | "support_issue" | "financial_query" | "human_handoff" | "general_inquiry";
  agentSlug: string;
  actionTaken:
    | "halted_disabled"
    | "halted_human_active"
    | "halted_from_me"
    | "halted_loop_guard"
    | "halted_cooldown"
    | "opt_out_archived"
    | "handoff_to_human_queue"
    | "copilot_suggestion_saved"
    | "sandbox_outbox_queued"
    | "autonomous_outbox_queued";
  reason: string;
  suggestedReply?: string;
  skillSlug?: string;
  toolsExecuted?: string[];
  crmContextSummary?: {
    opportunitiesCount: number;
    activeStage: string | null;
    quotesCount: number;
  };
}

export function detectInboundIntent(text: string): {
  intent: ControlledAiDecisionLog["intent"];
  agentSlug: string;
} {
  const normalized = String(text || "").toLowerCase();
  if (/\b(?:atendente|humano|gerente|ouvidoria|reclama[cç][aã]o|cancelar)\b|falar\s+com\s+(?:algu[eé]m|uma\s+pessoa|um\s+atendente|gente\s+de\s+verdade)/i.test(normalized)) {
    return { intent: "human_handoff", agentSlug: "human_supervisor" };
  }
  if (/(problema|erro|suporte|atraso|chamado|defeito|devolu[cç][aã]o|garantia|n[aã]o\s+chegou|n[aã]o\s+funciona)/i.test(normalized)) {
    return { intent: "support_issue", agentSlug: "sdr_agent" };
  }
  if (/(boleto|pix|fatura|pagamento|cobran[cç]a|recibo|parcela|comprovante|2[aª]\s*via|nota\s*fiscal)/i.test(normalized)) {
    return { intent: "financial_query", agentSlug: "sdr_agent" };
  }
  if (
    /(or[cç]amento|cota[cç][aã]o|pacote|roteiro|viagem|pre[cç]o|valor|quanto\s+(?:custa|fica|t[aá]|est[aá])|excurs[aã]o|passagem|reserva|agendar|agenda|hor[aá]rio|consulta|exame|avali[aã][cç][aã]o|conv[eê]nio|card[aá]pio|pedido|delivery|entrega|estoque|dispon[ií]vel|im[oó]vel|apartamento|apto|casa|terreno|alugar|loca[cç][aã]o|comprar|financiamento|ve[ií]culo|carro|moto|troca|test.?drive|matr[ií]cula|curso|ingresso|lote|visita)/i.test(
      normalized,
    )
  ) {
    return { intent: "quote_request", agentSlug: "commercial_closer" };
  }
  if (/(ajuda|d[uú]vida|trocar)/i.test(normalized)) {
    return { intent: "support_issue", agentSlug: "sdr_agent" };
  }
  return { intent: "general_inquiry", agentSlug: "sdr_agent" };
}

export async function evaluateControlledAiInboundRuntime(input: {
  storeId: string;
  instanceId: string | null;
  provider: string;
  threadId: string;
  identityId: string;
  phone: string;
  text: string;
  eventId?: string | null;
  payload: Record<string, any>;
}): Promise<ControlledAiDecisionLog> {
  const db = getServerClient();
  const nowIso = new Date().toISOString();
  const decisionId = createHash("sha256")
    .update(`${input.storeId}:${input.threadId}:${input.eventId || input.text}:${nowIso.slice(0, 16)}`)
    .digest("hex")
    .slice(0, 24);

  // 1. Proteção absoluta contra loop de mensagens enviadas pelo próprio celular/sistema
  if (input.payload?.fromMe === true || input.payload?.origin === "whatsapp_device" || input.payload?.origin === "waesy_panel") {
    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode: "disabled",
      intent: "general_inquiry",
      agentSlug: "none",
      actionTaken: "halted_from_me",
      reason: "Mensagem originada pelo próprio estabelecimento (fromMe=true).",
    };
  }

  // 2. Carrega configuração da loja (Modo padrão: disabled em produção)
  const { data: store } = await db
    .from("stores")
    .select("name, primary_niche_id, settings")
    .eq("id", input.storeId)
    .maybeSingle();

  const storeSettingsObj = (store?.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
  const storeNicheId = resolveUnifiedNicheId(
    (store as any)?.primary_niche_id || storeSettingsObj.niche || storeSettingsObj.segment || "generic",
  );

  const aiConfig = (storeSettingsObj.ai_automation_config || {}) as {
    mode?: ControlledAiMode;
    enabled_agents?: string[];
    sandbox_allowed_phones?: string[];
    max_consecutive_turns?: number;
    cooldown_seconds?: number;
    humanize_chunks?: boolean;
    voice_replies_enabled?: boolean;
  };

  const mode: ControlledAiMode = aiConfig.mode || "disabled";
  const { intent, agentSlug } = detectInboundIntent(input.text);
  const phoneDigits = canonicalizeWhatsAppPhoneDigits(input.phone) || String(input.phone || "").replace(/\D/g, "");

  // 2.1 Cancela follow-ups agendados pendentes assim que o cliente responder (anti-vácuo inteligente)
  await db
    .from("whatsapp_scheduled_messages")
    .update({ status: "cancelled", updated_at: nowIso })
    .eq("store_id", input.storeId)
    .eq("thread_id", input.threadId)
    .eq("status", "scheduled")
    .then(() => null, () => null);

  // 2.2 Detecção Automática de Opt-Out (respeito rigoroso ao cliente)
  const {
    detectWhatsAppOptOut,
    listSkillsForNiche,
    resolveDefaultSkillSlugForNiche,
    splitReplyIntoHumanChunks,
    computeHumanTypingDelayMs,
  } = await import("@/lib/ai/niche-agent-engine");
  const optOutCheck = detectWhatsAppOptOut(input.text);

  // 3. Carrega thread e verifica especialista configurado, handoff humano, cooldown e limite de turnos
  const { data: thread } = await db
    .from("chat_threads")
    .select("id, customer_id, lead_id, guest_name, metadata, attribution")
    .eq("id", input.threadId)
    .eq("store_id", input.storeId)
    .maybeSingle();

  const meta = (thread?.metadata && typeof thread.metadata === "object" ? thread.metadata : {}) as Record<string, any>;

  if (optOutCheck.isOptOut) {
    await enforceContactWhatsAppOptOut({
      db,
      storeId: input.storeId,
      threadId: input.threadId,
      identityId: input.identityId,
      phone: input.phone,
      matchedPhrase: optOutCheck.matchedPhrase,
      nowIso,
    });
    await executeGlobalOptOutCascade({
      db,
      storeId: input.storeId,
      threadId: input.threadId,
      crmCustomerId: (thread as any)?.crm_customer_id || null,
      identityId: input.identityId,
      nowIso,
    }).catch(() => null);

    if (mode !== "disabled" && input.instanceId) {
      await db.from("whatsapp_outbox").upsert(
        {
          store_id: input.storeId,
          thread_id: input.threadId,
          channel_instance_id: input.instanceId,
          provider: input.provider,
          idempotency_key: `opt_out_ack:${input.storeId}:${input.threadId}:${nowIso.slice(0, 10)}`,
          recipient_phone: input.phone,
          message_type: "text",
          payload: {
            text: "Entendido! Agradeço o retorno — já retirei seu contato da nossa lista de propostas para não te incomodar. Se precisar no futuro, estaremos sempre por aqui.",
            origin: "opt_out_confirmation",
          },
          status: "pending",
        },
        { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
      );
    }

    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode,
      intent,
      agentSlug: "opt_out_guard",
      actionTaken: "opt_out_archived",
      reason: `Opt-out detectado ("${optOutCheck.matchedPhrase}"); lead arquivado e disparos bloqueados.`,
    };
  }

  const defaultNicheCloser = resolveDefaultSkillSlugForNiche(storeNicheId);
  const configuredSpecialistMap: Record<string, string> = {
    tourism_concierge: storeNicheId === "tourism" ? "turis_triagem_objecao" : defaultNicheCloser,
    commercial_closer: defaultNicheCloser,
    financial_billing: "financial_assistant",
    sac_triage: storeNicheId === "tourism" ? "turis_pos_venda_anti_ansiedade" : "core_sdr_consultivo",
  };
  const threadAgentOverride =
    typeof meta.ai_agent_id === "string" ? configuredSpecialistMap[meta.ai_agent_id] || meta.ai_agent_id : null;
  const mappedIntentAgent = configuredSpecialistMap[agentSlug] || agentSlug;
  const effectiveAgentSlug =
    intent === "human_handoff" ? agentSlug : threadAgentOverride || mappedIntentAgent;

  const isAiOffHoursPlantao =
    meta.ai_off_hours_active === true && meta.handoff_mode === "ai_plantao";

  if (mode === "disabled" && !isAiOffHoursPlantao) {
    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode: "disabled",
      intent,
      agentSlug: effectiveAgentSlug,
      actionTaken: "halted_disabled",
      reason: "Automação de IA desativada por padrão em produção para esta loja.",
    };
  }

  const enabledAgentsList = Array.isArray(aiConfig.enabled_agents)
    ? aiConfig.enabled_agents.map((s) => String(s || "").trim()).filter(Boolean)
    : [];
  if (enabledAgentsList.length > 0 && intent !== "human_handoff") {
    const nicheSkillSlugs = new Set(listSkillsForNiche(storeNicheId).map((s) => s.slug));
    const expandedEnabled = new Set(enabledAgentsList);
    for (const slug of enabledAgentsList) {
      const mapped = configuredSpecialistMap[slug];
      if (mapped) expandedEnabled.add(mapped);
      if (slug === "sdr_agent") {
        expandedEnabled.add("core_sdr_consultivo");
        expandedEnabled.add(defaultNicheCloser);
      }
    }
    const hasAgentOrSkillEnabled =
      expandedEnabled.has(effectiveAgentSlug) ||
      expandedEnabled.has(agentSlug) ||
      enabledAgentsList.some((slug) => nicheSkillSlugs.has(slug));
    if (!hasAgentOrSkillEnabled) {
      return {
        decisionId,
        timestamp: nowIso,
        storeId: input.storeId,
        threadId: input.threadId,
        mode,
        intent,
        agentSlug: effectiveAgentSlug,
        actionTaken: "halted_disabled",
        reason: `Nenhuma skill ativa compatível com ${effectiveAgentSlug} (${storeNicheId}) habilitada na loja.`,
      };
    }
  }

  if (meta.handoff_mode === "human_active" || meta.handoff_mode === "human_queue" || meta.ai_auto_reply_enabled === false || meta.whatsapp_opt_out === true) {
    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode,
      intent,
      agentSlug: effectiveAgentSlug,
      actionTaken: "halted_human_active",
      reason: `Conversa sob controle humano (${meta.handoff_mode || "ai_paused"}).`,
    };
  }

  if (intent === "human_handoff") {
    let assignedAgentId: string | null = null;
    let assignedAgentName: string | null = null;
    let nextDepartment: string | null = null;
    let handoffReason = "Cliente solicitou atendimento humano; IA pausada imediatamente.";

    try {
      const { routeIncomingChatConversation } = await import(
        "@/services/attendance-routing-engine.server"
      );
      const routed = await routeIncomingChatConversation({
        db,
        storeId: input.storeId,
        threadId: input.threadId,
        channelInstanceId: input.instanceId,
        customerName: thread?.guest_name || null,
        customerPhone: input.phone,
        customerId: thread?.customer_id || null,
        isNewThread: true,
      });
      nextDepartment = routed.department;
      assignedAgentId = routed.assignedAgentId;
      assignedAgentName = routed.assignedAgentName;
      handoffReason = routed.assignedAgentId
        ? `Handoff para ${assignedAgentName || "atendente ativo"} (${routed.department}).`
        : routed.decision.reason;
    } catch (handoffErr) {
      console.warn("[whatsapp-automation] Falha ao rotear handoff humano:", handoffErr);
    }

    const nextMeta = {
      ...meta,
      handoff_mode: assignedAgentId ? "human_active" : "human_queue",
      ai_auto_reply_enabled: false,
      ai_off_hours_active: false,
      ai_halted_reason: "customer_requested_human",
      ai_halted_at: nowIso,
    };
    await db
      .from("chat_threads")
      .update({
        ...(nextDepartment ? { department: nextDepartment } : {}),
        ...(assignedAgentId ? { assigned_to_profile_id: assignedAgentId } : {}),
        metadata: nextMeta,
        updated_at: nowIso,
      })
      .eq("id", input.threadId)
      .eq("store_id", input.storeId);

    await db.from("chat_messages").insert({
      store_id: input.storeId,
      thread_id: input.threadId,
      is_staff_reply: true,
      message_type: "system_whisper",
      message: `[Handoff IA → Humano] ${handoffReason}`,
      payload: { is_internal: true, is_whisper: true, handoff_to_human: true },
      occurred_at: nowIso,
    });

    if (assignedAgentId) {
      try {
        await db.from("notifications").insert({
          user_id: assignedAgentId,
          type: "chat_human_handoff",
          title: "Novo atendimento transferido pela IA",
          message: `${thread?.guest_name || input.phone}: ${handoffReason}`,
          link_url: `/workspace/atendimento/chat?threadId=${input.threadId}`,
        });
      } catch {}
    }

    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode,
      intent,
      agentSlug,
      actionTaken: "handoff_to_human_queue",
      reason: handoffReason,
    };
  }

  const maxTurns = typeof aiConfig.max_consecutive_turns === "number" ? aiConfig.max_consecutive_turns : 6;
  const currentTurns = Number(meta.ai_consecutive_turns || 0);
  if (currentTurns >= maxTurns) {
    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode,
      intent,
      agentSlug,
      actionTaken: "halted_loop_guard",
      reason: `Limite máximo de turnos consecutivos da IA atingido (${currentTurns}/${maxTurns}).`,
    };
  }

  const cooldownSeconds = typeof aiConfig.cooldown_seconds === "number" ? aiConfig.cooldown_seconds : 10;
  if (meta.ai_last_reply_at) {
    const elapsedMs = Date.now() - new Date(meta.ai_last_reply_at).getTime();
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs < cooldownSeconds * 1000) {
      return {
        decisionId,
        timestamp: nowIso,
        storeId: input.storeId,
        threadId: input.threadId,
        mode,
        intent,
        agentSlug,
        actionTaken: "halted_cooldown",
        reason: `Cooldown anti-rajada ativo (${Math.ceil((cooldownSeconds * 1000 - elapsedMs) / 1000)}s restantes).`,
      };
    }
  }

  // 4. Debounce Durável Multimodal no Banco (entre isolates) + Lock por thread_id
  const rawDebounce = (aiConfig as any).burst_debounce_ms;
  const debounceMs = typeof rawDebounce === "number" ? Math.max(0, Math.min(10_000, rawDebounce)) : 3500;
  const debounceResult = await enqueueAndClaimDurableAiDebounce({
    db,
    storeId: input.storeId,
    threadId: input.threadId,
    lockToken: decisionId,
    eventId: input.eventId || null,
    text: input.text,
    burstDebounceMs: debounceMs,
  });

  if (!debounceResult.claimed) {
    return {
      decisionId,
      timestamp: nowIso,
      storeId: input.storeId,
      threadId: input.threadId,
      mode,
      intent,
      agentSlug: effectiveAgentSlug,
      actionTaken: "halted_cooldown",
      reason: "Rajada consolidada no buffer durável para execução em turno único.",
    };
  }

  const activeBurstLocks = (globalThis as any).__waesyBurstLocks instanceof Map
    ? ((globalThis as any).__waesyBurstLocks as Map<string, string>)
    : ((globalThis as any).__waesyBurstLocks = new Map<string, string>());
  const lockKey = `${input.storeId}:${input.threadId}`;

  activeBurstLocks.set(lockKey, decisionId);
  const lockUntilIso = new Date(Date.now() + 25_000).toISOString();
  await db
    .from("chat_threads")
    .update({
      metadata: {
        ...meta,
        ai_processing_lock_id: decisionId,
        ai_processing_lock_until: lockUntilIso,
      },
    })
    .eq("id", input.threadId)
    .eq("store_id", input.storeId);

  try {
    // Consolida rajada de mensagens recentes do cliente + anexos multimodais (transcrição/visão)
    let consolidatedText = debounceResult.consolidatedText || input.text;
    const {
      orchestrateWhatsAppAiReply,
      uploadVoiceAudioToPrivateStorage,
    } = await import("@/services/whatsapp-ai-orchestrator.server");
    type MultimodalAtt = import("@/services/whatsapp-ai-orchestrator.server").MultimodalInboundAttachment;
    const multimodalAttachments: MultimodalAtt[] = [];

    const { data: burstMsgs } = await db
      .from("chat_messages")
      .select("id, message, message_type, attachments, payload, is_staff_reply, created_at")
      .eq("thread_id", input.threadId)
      .order("created_at", { ascending: false })
      .limit(10);

    if (Array.isArray(burstMsgs) && burstMsgs.length > 0) {
      const pendingCustomerLines: string[] = [];
      const pendingCustomerMsgs: Array<Record<string, any>> = [];
      for (const m of burstMsgs as Array<Record<string, any>>) {
        if (m.is_staff_reply) break;
        pendingCustomerMsgs.unshift(m);
        if (typeof m.message === "string" && m.message.trim()) {
          pendingCustomerLines.unshift(m.message.trim());
        }
      }
      if (pendingCustomerLines.length > 1) {
        consolidatedText = pendingCustomerLines.join("\n");
      }

      for (const m of pendingCustomerMsgs) {
        const mType = String(m.message_type || "").toLowerCase();
        const mPayload = (m.payload && typeof m.payload === "object" ? m.payload : {}) as Record<string, any>;
        const mediaObj = (mPayload.media && typeof mPayload.media === "object" ? mPayload.media : {}) as Record<string, any>;
        const firstAttachmentUrl =
          Array.isArray(m.attachments) && typeof m.attachments[0] === "string"
            ? m.attachments[0]
            : typeof mediaObj.url === "string"
              ? mediaObj.url
              : null;

        const isAudio = mType === "audio" || mType === "ptt" || mType === "voice" || mediaObj.type === "audio";
        const isImage = mType === "image" || mediaObj.type === "image";
        const isPdf = mType === "pdf" || String(mediaObj.mimetype || "").includes("pdf");
        const isDoc = mType === "document" || mediaObj.type === "document";

        let transcript = typeof mPayload.transcript === "string" ? mPayload.transcript.trim() : "";
        if (isAudio && !transcript && m.id) {
          try {
            const { transcribeAudioMediaServer } = await import("@/services/whatsapp-media-intelligence.server");
            const sttRes = await transcribeAudioMediaServer({
              db,
              storeId: input.storeId,
              threadId: input.threadId,
              messageId: String(m.id),
            });
            if (sttRes?.ok && sttRes.transcript) {
              transcript = sttRes.transcript.trim();
            }
          } catch {
            // best-effort transcription sem bloquear resposta
          }
        }

        let ocrText =
          typeof mPayload.vision_summary === "string" && mPayload.vision_summary.trim()
            ? mPayload.vision_summary.trim()
            : typeof mPayload.ocr_text === "string" && mPayload.ocr_text.trim()
              ? mPayload.ocr_text.trim()
              : null;

        if ((isImage || isPdf || isDoc) && !ocrText && m.id) {
          try {
            const { extractMediaAndChatToLeadAndKnowledge } = await import("@/services/whatsapp-media-intelligence.server");
            const visRes = await extractMediaAndChatToLeadAndKnowledge({
              db,
              storeId: input.storeId,
              threadId: input.threadId,
              messageId: String(m.id),
              leadId: (thread as any)?.lead_id || null,
              mediaUrl: firstAttachmentUrl,
              caption: typeof m.message === "string" ? m.message : null,
            });
            if (visRes?.ok && visRes.summary) {
              ocrText = visRes.summary.trim();
            }
          } catch {
            // best-effort vision/pdf sem bloquear resposta
          }
        }

        if (isAudio || isImage || isPdf || isDoc || transcript || ocrText) {
          const rawCaption = typeof m.message === "string" ? m.message.trim() : "";
          const cleanCaption = ["[Áudio]", "[Audio]", "[Imagem]", "[Documento]", "audio", "image"].includes(rawCaption)
            ? null
            : rawCaption || null;
          multimodalAttachments.push({
            kind: isAudio ? "audio" : isImage ? "image" : isPdf ? "pdf" : "document",
            url: firstAttachmentUrl,
            transcript: transcript || null,
            ocrText,
            caption: cleanCaption,
            fileName: typeof mediaObj.fileName === "string" ? mediaObj.fileName : null,
          });
        }
      }
    }

    if (
      multimodalAttachments.length === 0 &&
      (input.payload?.transcript || input.payload?.vision_summary || input.payload?.mediaUrl)
    ) {
      const pType = String(input.payload?.messageType || "").toLowerCase();
      multimodalAttachments.push({
        kind: pType === "audio" ? "audio" : pType === "image" ? "image" : "document",
        url: typeof input.payload.mediaUrl === "string" ? input.payload.mediaUrl : null,
        transcript: typeof input.payload.transcript === "string" ? input.payload.transcript : null,
        ocrText: typeof input.payload.vision_summary === "string" ? input.payload.vision_summary : null,
      });
    }

    // Isolamento estrito por (store_id, lead_id / customer_id)
    let opportunitiesCount = 0;
    let activeStage: string | null = null;
    let quotesCount = 0;
    const threadLeadId = (thread as any)?.lead_id || null;
    const threadCustomerId = (thread as any)?.customer_id || null;

    if (threadLeadId || threadCustomerId || phoneDigits.length >= 10) {
      let leadQuery = db.from("leads_crm").select("id, status, full_name").eq("store_id", input.storeId);
      if (threadLeadId) {
        leadQuery = leadQuery.eq("id", threadLeadId);
      } else if (threadCustomerId) {
        leadQuery = leadQuery.eq("customer_id", threadCustomerId);
      } else {
        leadQuery = leadQuery.ilike("phone", `%${phoneDigits.slice(-10)}%`);
      }

      const quotesPromise =
        storeNicheId === "tourism"
          ? db.from("travel_quotes").select("id, status").eq("store_id", input.storeId).limit(5)
          : threadLeadId
            ? db.from("quotes").select("id, status").eq("store_id", input.storeId).eq("lead_id", threadLeadId).limit(5)
            : threadCustomerId
              ? db.from("quotes").select("id, status").eq("store_id", input.storeId).eq("customer_id", threadCustomerId).limit(5)
              : Promise.resolve({ data: [] as any[] });

      const [leadsRes, quotesRes] = await Promise.all([
        leadQuery.limit(5),
        Promise.resolve(quotesPromise).catch(() => ({ data: [] as any[] })),
      ]);
      opportunitiesCount = (leadsRes.data || []).length;
      activeStage = leadsRes.data?.[0]?.status || null;
      quotesCount = ((quotesRes as any).data || []).length;
    }

    const orchestrated = await orchestrateWhatsAppAiReply({
      db,
      storeId: input.storeId,
      threadId: input.threadId,
      phone: input.phone,
      customerName: thread?.guest_name || null,
      latestMessageText: consolidatedText,
      multimodalAttachments: multimodalAttachments.length > 0 ? multimodalAttachments : undefined,
      effectiveAgentSlug,
      enabledSkillSlugs: enabledAgentsList.length > 0 ? enabledAgentsList : undefined,
      intent,
      threadMeta: meta,
      threadAttribution: (thread as any)?.attribution || null,
    });

    // 4.1 Re-checagem Atômica Pós-LLM (previne sobrescrever Human Takeover ocorrido durante o await da IA)
    const { data: freshThread } = await db
      .from("chat_threads")
      .select("metadata")
      .eq("id", input.threadId)
      .eq("store_id", input.storeId)
      .maybeSingle();
    const freshMeta = (freshThread?.metadata && typeof freshThread.metadata === "object" ? freshThread.metadata : meta) as Record<string, any>;
    if (
      !orchestrated.handoffTriggered &&
      (freshMeta.handoff_mode === "human_active" || freshMeta.handoff_mode === "human_queue" || freshMeta.ai_auto_reply_enabled === false)
    ) {
      return {
        decisionId,
        timestamp: nowIso,
        storeId: input.storeId,
        threadId: input.threadId,
        mode,
        intent,
        agentSlug: effectiveAgentSlug,
        actionTaken: "halted_human_active",
        reason: "Atendente humano assumiu a conversa durante a geração da IA; resposta descartada atomicamente.",
      };
    }

  const copilotInsight = orchestrated.copilotInsight;
  const suggestedReply = orchestrated.replyText;
  const crmContextSummary = {
    opportunitiesCount,
    activeStage,
    quotesCount,
    buyerIntent: copilotInsight.buyerIntent,
    sdrScore: copilotInsight.sdrScore,
    nicheId: copilotInsight.nicheId,
    recommendedNextStep: copilotInsight.recommendedNextStep,
    crmProposalStatus: orchestrated.crmProposalStatus,
    sondagemPct: orchestrated.sondagem.completionPct,
  };

  const sandboxAllowed =
    mode === "sandbox" &&
    (!Array.isArray(aiConfig.sandbox_allowed_phones) ||
      aiConfig.sandbox_allowed_phones.length === 0 ||
      aiConfig.sandbox_allowed_phones.some((p) => phoneDigits.endsWith(String(p).replace(/\D/g, "").slice(-8))));

  const shouldAutoSend = mode === "autonomous" || (mode === "sandbox" && sandboxAllowed);

  const decisionLog: ControlledAiDecisionLog = {
    decisionId,
    timestamp: nowIso,
    storeId: input.storeId,
    threadId: input.threadId,
    mode,
    intent,
    agentSlug: orchestrated.skillUsed.slug,
    skillSlug: orchestrated.skillUsed.slug,
    toolsExecuted: orchestrated.toolsExecuted,
    actionTaken: shouldAutoSend
      ? mode === "autonomous"
        ? "autonomous_outbox_queued"
        : "sandbox_outbox_queued"
      : "copilot_suggestion_saved",
    reason: shouldAutoSend
      ? `Resposta gerada via skill "${orchestrated.skillUsed.name}" e enfileirada com humanização.`
      : `Sugestão SDR gerada via skill "${orchestrated.skillUsed.name}" em modo Copilot Assistido.`,
    suggestedReply,
    crmContextSummary,
  };

  if (shouldAutoSend && input.instanceId) {
    const originTag = mode === "autonomous" ? "ai_autonomous" : "ai_sandbox";
    const cleanReply = String(suggestedReply || "").trim();
    const customerSentAudioInBurst =
      multimodalAttachments.some((att) => att.kind === "audio") ||
      Boolean(input.payload?.transcribed_from_audio);
    const {
      shouldReplyWithContextualVoiceNote,
      synthesizeHumanPtBrVoiceServer,
    } = await import("@/services/whatsapp-media-intelligence.server");
    const voicePolicy =
      (aiConfig as any).voice_reply_policy === "mirror_customer_audio"
        ? "mirror_customer_audio"
        : aiConfig.voice_replies_enabled === true
          ? "always_short"
          : "disabled";
    const shouldTryVoiceNote =
      mode === "autonomous" &&
      input.provider !== "instagram_graph_api" &&
      shouldReplyWithContextualVoiceNote({
        voiceRepliesEnabled: Boolean(aiConfig.voice_replies_enabled || (aiConfig as any).voice_reply_policy === "mirror_customer_audio"),
        voiceReplyPolicy: voicePolicy,
        customerSentAudio: customerSentAudioInBurst,
        replyText: cleanReply,
      });

    let voiceNoteQueued = false;
    if (shouldTryVoiceNote) {
      try {
        const synthesized = await synthesizeHumanPtBrVoiceServer({
          text: cleanReply,
          storeId: input.storeId,
          gender: (aiConfig as any).voice_gender === "male" ? "male" : "female",
          age: (aiConfig as any).voice_age || "adult",
          accent: (aiConfig as any).voice_accent || "neutro",
          voiceIdOverride: typeof (aiConfig as any).voice_id === "string" ? (aiConfig as any).voice_id : null,
        });
        if (synthesized.audioBytes.byteLength > 32) {
          const uploaded = await uploadVoiceAudioToPrivateStorage({
            db,
            storeId: input.storeId,
            audioDataUriOrBuffer: synthesized.audioBytes,
            mimeType: synthesized.mimeType,
          });
          if (uploaded?.signedUrl) {
            const voiceKey = `${originTag}:${input.storeId}:${input.threadId}:${input.eventId || decisionId}:voice`;
            const { error: voiceObErr } = await db.from("whatsapp_outbox").upsert(
              {
                store_id: input.storeId,
                thread_id: input.threadId,
                channel_instance_id: input.instanceId,
                provider: input.provider,
                idempotency_key: voiceKey,
                recipient_phone: input.phone,
                message_type: "audio",
                payload: {
                  media_url: uploaded.signedUrl,
                  audio_url: uploaded.signedUrl,
                  storage_path: uploaded.storagePath,
                  mimetype: synthesized.mimeType,
                  voice_note: true,
                  ptt: true,
                  encoding: true,
                  text: cleanReply,
                  transcript: cleanReply,
                  origin: `${originTag}_voice`,
                  agent_slug: orchestrated.skillUsed.slug,
                  intent,
                  simulate_presence: true,
                  recording_delay_ms: Math.min(5000, Math.max(1500, cleanReply.length * 25)),
                },
                status: "pending",
              },
              { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
            );
            if (!voiceObErr) {
              voiceNoteQueued = true;
            }
          }
        }
      } catch (voiceErr) {
        console.warn("[whatsapp-automation-runtime] Fallback para texto após falha no TTS:", voiceErr);
        voiceNoteQueued = false;
      }
    }

    let outboxQueuedCount = voiceNoteQueued ? 1 : 0;
    if (!voiceNoteQueued) {
      const chunks = aiConfig.humanize_chunks !== false ? splitReplyIntoHumanChunks(suggestedReply) : [suggestedReply];
      const baseMs = Date.now();
      for (let idx = 0; idx < chunks.length; idx++) {
        const chunkText = chunks[idx];
        const idempotencyKey = `${originTag}:${input.storeId}:${input.threadId}:${input.eventId || decisionId}:c${idx}`;
        const orderedNextAttemptIso = new Date(baseMs + idx * 5).toISOString();
        await db.from("whatsapp_outbox").upsert(
          {
            store_id: input.storeId,
            thread_id: input.threadId,
            channel_instance_id: input.instanceId,
            provider: input.provider,
            idempotency_key: idempotencyKey,
            recipient_phone: input.phone,
            message_type: "text",
            next_attempt_at: orderedNextAttemptIso,
            payload: {
              text: chunkText,
              origin: originTag,
              agent_slug: orchestrated.skillUsed.slug,
              intent,
              simulate_presence: true,
              typing_delay_ms: computeHumanTypingDelayMs(chunkText),
              chunk_index: idx,
              chunk_total: chunks.length,
            },
            status: "pending",
          },
          { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
        );
        outboxQueuedCount += 1;
      }
    }

    triggerImmediateOutboxDrain(Math.max(4, outboxQueuedCount + 2));
  } else {
    decisionLog.actionTaken = "copilot_suggestion_saved";
  }

  const prevLogs = Array.isArray(freshMeta.ai_decision_logs) ? freshMeta.ai_decision_logs.slice(-9) : [];
  await db
    .from("chat_threads")
    .update({
      metadata: {
        ...freshMeta,
        ai_processing_lock_id: null,
        ai_processing_lock_until: null,
        ai_consecutive_turns: currentTurns + 1,
        ai_last_reply_at: nowIso,
        sondagem_checklist: orchestrated.sondagem,
        structured_dossier: orchestrated.dossier || freshMeta.structured_dossier || null,
        ai_copilot_suggestion: {
          decisionId,
          agentSlug: orchestrated.skillUsed.slug,
          skillName: orchestrated.skillUsed.name,
          intent,
          suggestedReply,
          buyerIntent: copilotInsight.buyerIntent,
          sdrScore: copilotInsight.sdrScore,
          detectedObjections: copilotInsight.detectedObjections,
          recommendedNextStep: copilotInsight.recommendedNextStep,
          nicheId: copilotInsight.nicheId,
          catalogMatchTitle: copilotInsight.catalogMatchTitle,
          aiProviderUsed: copilotInsight.aiProviderUsed,
          toolsExecuted: orchestrated.toolsExecuted,
          crmProposalStatus: orchestrated.crmProposalStatus,
          adAttributionContext: orchestrated.adAttributionContext,
          createdAt: nowIso,
          crmContextSummary,
        },
        ai_decision_logs: [...prevLogs, decisionLog],
      },
      updated_at: nowIso,
    })
    .eq("id", input.threadId)
    .eq("store_id", input.storeId);

    return decisionLog;
  } finally {
    activeBurstLocks.delete(lockKey);
  }
}

export function protectedInboundPreview(text: string) { return encryptConversationMessage(text); }

// ==============================================================================
// GATILHOS DE AUTOMAÇÃO DE CICLO DE VIDA (PÓS-COMPRA, RECOMPRA E TURISMO)
// ==============================================================================

export type LifecycleTriggerType =
  | "repurchase_window_opened"
  | "travel_last_installment_settled_or_due"
  | "travel_post_return_followup"
  | "new_lead"
  | "crm_stage_change"
  | "post_purchase"
  | "pre_boarding_d2"
  | "ticket_event"
  | "rfv_inactive";

export interface LifecycleTriggerPayload {
  storeId: string;
  customerId: string;
  triggerType: LifecycleTriggerType;
  referenceEntityId: string;
  metadata?: Record<string, any>;
}

export async function evaluateLifecycleWorkflowTrigger(input: LifecycleTriggerPayload): Promise<{
  triggered: boolean;
  flowRunId?: string;
  reason?: string;
}> {
  const db = getServerClient();

  // 1. Invariante de Idempotência: verifica se este ciclo já foi executado para esta entidade
  const cycleKey = `${input.triggerType}:${input.customerId}:${input.referenceEntityId}`;
  const { data: existingRuns } = await db
    .from("whatsapp_flow_runs")
    .select("id")
    .eq("store_id", input.storeId)
    .contains("input_payload", { cycle_key: cycleKey })
    .limit(1);

  if (existingRuns && existingRuns.length > 0) {
    return { triggered: false, reason: "already_executed_for_cycle" };
  }

  // 2. Invariante Canônica de Turismo: se for pós-viagem, NUNCA disparar se houver boleto/parcela em aberto!
  if (input.triggerType === "travel_post_return_followup") {
    const { data: pendingBoletos } = await db
      .from("travel_trip_installment_boletos")
      .select("id")
      .eq("trip_id", input.referenceEntityId)
      .neq("status", "paid")
      .limit(1);

    if (pendingBoletos && pendingBoletos.length > 0) {
      return { triggered: false, reason: "suppressed_due_to_unpaid_installments" };
    }
  }

  // 3. Busca fluxos ativos compatíveis com este triggerType
  const { data: flows } = await db
    .from("store_workflows")
    .select("id, nodes, edges, trigger_type, status")
    .eq("store_id", input.storeId)
    .eq("status", "active")
    .eq("trigger_type", input.triggerType);

  if (!flows || flows.length === 0) {
    return { triggered: false, reason: "no_active_flow_for_trigger" };
  }

  const flow = flows[0];

  // 4. Resolve cliente, verifica opt-out e enfileira disparo real na `whatsapp_outbox`
  const { data: customer } = await db
    .from("customers_crm")
    .select("id, full_name, name, phone, whatsapp_opt_out")
    .eq("id", input.customerId)
    .eq("store_id", input.storeId)
    .maybeSingle();

  if ((customer as any)?.whatsapp_opt_out === true) {
    return { triggered: false, reason: "suppressed_due_to_opt_out" };
  }

  const customerPhone = String(customer?.phone || input.metadata?.phone || "").replace(/\D/g, "");
  const customerName = String(customer?.full_name || customer?.name || input.metadata?.customer_name || "Cliente").trim();
  let outboxEnqueued = false;

  if (customerPhone.length >= 10) {
    const { data: waInst } = await db
      .from("whatsapp_channel_instances")
      .select("id, provider")
      .eq("store_id", input.storeId)
      .eq("is_active", true)
      .order("is_default", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (waInst?.id) {
      const flowNodes = Array.isArray((flow as any).nodes) ? ((flow as any).nodes as Array<Record<string, any>>) : [];
      const msgNode = flowNodes.find((n) => typeof n?.data?.message === "string" || typeof n?.config?.text === "string");
      const rawMsg =
        String(msgNode?.data?.message || msgNode?.config?.text || input.metadata?.message_template || "").trim() ||
        `Olá ${customerName}! Passando para acompanhar sua experiência com a gente. Como podemos te ajudar hoje?`;
      const renderedText = rawMsg
        .replace(/\{\{\s*(nome|nome_cliente)\s*\}\}/gi, customerName)
        .replace(/\{\{\s*destino\s*\}\}/gi, String(input.metadata?.destination || "sua viagem"))
        .replace(/\{\{\s*link_avaliacao\s*\}\}/gi, String(input.metadata?.review_url || ""));

      const { error: obErr } = await db.from("whatsapp_outbox").upsert(
        {
          store_id: input.storeId,
          channel_instance_id: waInst.id,
          provider: waInst.provider || "evolution_api",
          idempotency_key: `lifecycle:${cycleKey}`,
          recipient_phone: customerPhone,
          message_type: "text",
          payload: {
            text: renderedText,
            origin: "lifecycle_automation",
            trigger_type: input.triggerType,
            reference_entity_id: input.referenceEntityId,
          },
          status: "pending",
        },
        { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
      );
      if (!obErr) outboxEnqueued = true;
    }
  }

  const { data: run, error: runError } = await db
    .from("whatsapp_flow_runs")
    .insert({
      workflow_id: flow.id,
      store_id: input.storeId,
      status: outboxEnqueued ? "completed" : "skipped",
      input_payload: {
        triggerType: input.triggerType,
        customerId: input.customerId,
        referenceEntityId: input.referenceEntityId,
        cycle_key: cycleKey,
        metadata: input.metadata || {},
      },
      output_payload: {
        dispatched_at: new Date().toISOString(),
        outbox_enqueued: outboxEnqueued,
      },
    })
    .select("id")
    .single();

  if (runError || !run) {
    return { triggered: false, reason: runError?.message || "run_creation_failed" };
  }

  return { triggered: outboxEnqueued, flowRunId: run.id, reason: outboxEnqueued ? undefined : "no_phone_or_active_instance" };
}
