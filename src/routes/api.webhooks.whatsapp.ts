import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { verifyMetaWebhookSignature } from "@/lib/webhook-signature";
import { decryptSecret, timingSafeCompare } from "@/lib/crypto-vault.server";
import { encryptConversationMessageForThread, redactWhatsAppWebhookPayload } from "@/lib/conversation-crypto.server";
import { dispatchWhatsAppInboundFlows, resolveWhatsAppIdentity } from "@/services/whatsapp-automation-runtime.server";
import { WHATSAPP_CREDENTIAL_PROVIDER, WHATSAPP_META_CHANNEL_PROVIDER } from "@/services/whatsapp-provider-contract";
import { resolveContactCaptureSuppression } from "@/lib/whatsapp-contact-suppression.server";
import {
  extractWhatsAppReferralAndTokens,
  correlateAndPersistInboundWhatsAppAttribution,
  normalizePhoneE164,
} from "@/services/omnichannel-attribution.server";
import { mergeOmnichannelReactionArray } from "@/services/omnichannel-contact-enrichment.server";
import { createHash } from "node:crypto";
import { noStoreJsonResponse as jsonResponse } from "@/lib/utils";

const MAX_WEBHOOK_BODY_BYTES = 1_048_576;

type IntegrationCredential = {
  store_id: string;
  token_payload: Record<string, unknown> | null;
  public_metadata: Record<string, unknown> | null;
  secret_payload_encrypted: string | null;
};

function envValue(...names: string[]): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

function payloadValue(payload: Record<string, unknown> | null | undefined, ...keys: string[]): string | undefined {
  if (!payload) return undefined;
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function connectionSecrets(connection: IntegrationCredential): Record<string, unknown> {
  if (!connection.secret_payload_encrypted) return connection.token_payload || {};
  try {
    return JSON.parse(decryptSecret(connection.secret_payload_encrypted)) as Record<string, unknown>;
  } catch (error) {
    console.error("[whatsapp-webhook] Falha ao descriptografar credencial da conexão:", error);
    return {};
  }
}

function normalizedPhone(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

function messageContent(message: Record<string, any>): { text: string; type: string } {
  if (typeof message.text?.body === "string") return { text: message.text.body, type: "text" };
  if (typeof message.interactive?.button_reply?.title === "string") {
    return { text: message.interactive.button_reply.title, type: "interactive" };
  }
  if (typeof message.interactive?.list_reply?.title === "string") {
    return { text: message.interactive.list_reply.title, type: "interactive" };
  }
  if (typeof message.button?.text === "string") return { text: message.button.text, type: "interactive" };

  if (message.type === "contacts" && Array.isArray(message.contacts) && message.contacts.length > 0) {
    const summary = message.contacts
      .slice(0, 5)
      .map((c: any) => {
        const nm = c?.name?.formatted_name || c?.name?.first_name || "Contato";
        const ph = c?.phones?.[0]?.wa_id || c?.phones?.[0]?.phone || "";
        return ph ? `${nm} (+${String(ph).replace(/\D/g, "")})` : nm;
      })
      .join("; ");
    return { text: `[Contato: ${summary}]`, type: "contact" };
  }

  if (message.type === "location" && message.location) {
    const lat = Number(message.location.latitude);
    const lng = Number(message.location.longitude);
    const lbl = [message.location.name, message.location.address].filter(Boolean).join(" — ");
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return {
        text: lbl ? `[Localização: ${lbl} (${lat.toFixed(5)}, ${lng.toFixed(5)})]` : `[Localização: ${lat.toFixed(5)}, ${lng.toFixed(5)}]`,
        type: "location",
      };
    }
  }

  const type = typeof message.type === "string" ? message.type : "unknown";
  const caption = message[type]?.caption;
  if (typeof caption === "string" && caption.trim()) return { text: caption, type };

  const labels: Record<string, string> = {
    image: "[Imagem]",
    video: "[Vídeo]",
    audio: "[Áudio]",
    document: "[Documento]",
    sticker: "[Figurinha]",
    location: "[Localização]",
    contacts: "[Contato]",
    reaction: "[Reação]",
  };

  return { text: labels[type] ?? "[Mensagem]", type };
}

function eventTime(timestamp: unknown): string {
  const seconds = Number(timestamp);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
}

function stableEventKey(parts: Array<unknown>): string {
  return createHash("sha256").update(parts.map((part) => String(part ?? "")).join("|")).digest("hex");
}

function deliveryStatusValue(value: unknown): "accepted" | "sent" | "delivered" | "read" | "failed" | null {
  return value === "accepted" || value === "sent" || value === "delivered" || value === "read" || value === "failed"
    ? value
    : null;
}

export const Route = createFileRoute("/api/webhooks/whatsapp")({
  server: {
    handlers: {
      /**
       * GET Handler: handshake de validação do Webhook da Meta / WhatsApp Cloud API.
       * A Meta envia: hub.mode, hub.verify_token e hub.challenge.
       */
      GET: async ({ request }: { request: Request }) => {
        try {
          const url = new URL(request.url);
          const mode = url.searchParams.get("hub.mode");
          const token = url.searchParams.get("hub.verify_token")?.trim();
          const challenge = url.searchParams.get("hub.challenge");

          if (!mode || !token || !challenge) {
            return new Response("Parâmetros de handshake incompletos", { status: 400 });
          }
          if (mode !== "subscribe") {
            return new Response("Modo de subscrição inválido", { status: 403 });
          }

          const globalVerifyToken = envValue("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
          if (globalVerifyToken && timingSafeCompare(token, globalVerifyToken)) {
            return new Response(challenge, {
              status: 200,
              headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
            });
          }

          const supabase = getServerClient();
          const { data: storeCreds, error } = await supabase
            .from("integration_credentials")
            .select("store_id, token_payload, public_metadata, secret_payload_encrypted")
            .eq("provider", WHATSAPP_CREDENTIAL_PROVIDER)
            .eq("is_active", true);

          if (error) {
            console.error("[whatsapp-webhook:GET] Falha ao consultar credenciais:", error.message);
            return new Response("Erro interno", { status: 500 });
          }

          const matchesStore = (storeCreds as IntegrationCredential[] | null)?.some((credential) => {
            const configuredToken = payloadValue(connectionSecrets(credential), "webhook_verify_token");
            return Boolean(configuredToken && timingSafeCompare(configuredToken, token));
          });

          if (matchesStore) {
            return new Response(challenge, {
              status: 200,
              headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
            });
          }

          return new Response("Token de verificação inválido", { status: 403 });
        } catch (err) {
          console.error("[whatsapp-webhook:GET] Erro no handshake:", err);
          return new Response("Erro interno", { status: 500 });
        }
      },

      /**
       * POST Handler: ingestão autenticada de mensagens e recibos da Meta.
       * A assinatura deve ser calculada sobre o corpo bruto antes do JSON ser usado.
       */
      POST: async ({ request }: { request: Request }) => {
        try {
          const contentLength = Number(request.headers.get("content-length") || 0);
          if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BODY_BYTES) {
            return jsonResponse({ error: "Webhook payload too large" }, 413);
          }

          const rawBody = await request.text();
          if (new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BODY_BYTES) {
            return jsonResponse({ error: "Webhook payload too large" }, 413);
          }

          let body: Record<string, any>;
          try {
            body = JSON.parse(rawBody) as Record<string, any>;
          } catch {
            return jsonResponse({ error: "Invalid JSON payload" }, 400);
          }

          const entries = Array.isArray(body.entry) ? body.entry : [];
          const changes = entries.flatMap((entry: any) => (Array.isArray(entry?.changes) ? entry.changes : []));
          const phoneNumberIds = new Set(
            changes
              .map((change: any) => change?.value?.metadata?.phone_number_id)
              .filter((value: unknown): value is string => typeof value === "string" && value.trim().length > 0),
          );

          const supabase = getServerClient();
          const { data: credentials, error: credentialsError } = await supabase
            .from("integration_credentials")
            .select("store_id, token_payload, public_metadata, secret_payload_encrypted")
            .eq("provider", WHATSAPP_CREDENTIAL_PROVIDER)
            .eq("is_active", true);

          if (credentialsError) {
            console.error("[whatsapp-webhook:POST] Falha ao consultar conexão:", credentialsError.message);
            return jsonResponse({ error: "Unable to resolve WhatsApp connection" }, 500);
          }

          const matchingCredentials = ((credentials || []) as IntegrationCredential[]).filter((credential) => {
            const phoneNumberId = payloadValue(credential.public_metadata || credential.token_payload, "phone_number_id");
            return Boolean(phoneNumberId && phoneNumberIds.has(phoneNumberId));
          });

          const fallbackPlatformSecret = envValue("WHATSAPP_META_APP_SECRET", "META_APP_SECRET");
          const appSecret =
            matchingCredentials
              .map((credential) => payloadValue(connectionSecrets(credential), "app_secret", "meta_app_secret"))
              .find(Boolean) || fallbackPlatformSecret;

          const verification = verifyMetaWebhookSignature(rawBody, request.headers, appSecret);
          if (!verification.ok) {
            console.warn("[whatsapp-webhook:POST] Evento rejeitado:", verification.reason);
            return jsonResponse({ error: "Invalid webhook signature" }, 401);
          }

          if (phoneNumberIds.size === 0 || matchingCredentials.length === 0) {
            return jsonResponse({ error: "Unknown WhatsApp connection" }, 404);
          }

          const storeByPhoneNumberId = new Map<string, string>();
          const tokenByPhoneNumberId = new Map<string, string>();
          for (const credential of matchingCredentials) {
            const credSecret =
              payloadValue(connectionSecrets(credential), "app_secret", "meta_app_secret") || fallbackPlatformSecret;
            if (!credSecret || !appSecret || !timingSafeCompare(credSecret, appSecret)) {
              continue;
            }
            const phoneNumberId = payloadValue(credential.public_metadata || credential.token_payload, "phone_number_id");
            if (phoneNumberId && !storeByPhoneNumberId.has(phoneNumberId)) {
              storeByPhoneNumberId.set(phoneNumberId, credential.store_id);
              const token = payloadValue(connectionSecrets(credential), "access_token");
              if (token) tokenByPhoneNumberId.set(phoneNumberId, token);
            }
          }

          let receivedMessages = 0;
          let receivedStatuses = 0;
          let processingErrors = 0;

          for (const change of changes) {
            const value = change?.value;
            if (!value) continue;

            const phoneNumberId = String(value.metadata?.phone_number_id || "");
            const targetStoreId = storeByPhoneNumberId.get(phoneNumberId);
            if (!targetStoreId) continue;

            // WhatsApp Business Groups API (Cloud API oficial): entradas, saidas e remocoes em tempo real
            if (change?.field === "group_participants_update") {
              try {
                const { processGroupParticipantLifecycleEvent } = await import(
                  "@/services/whatsapp-group-lifecycle.server"
                );
                const cloudGroupId = String(value.group_id || value.id || "").trim();
                const cloudAction = String(value.event || value.action || "").trim();
                const cloudParticipants = Array.isArray(value.participants)
                  ? value.participants
                  : [];
                if (cloudGroupId && cloudAction && cloudParticipants.length > 0) {
                  await processGroupParticipantLifecycleEvent(supabase, {
                    storeId: targetStoreId,
                    provider: "whatsapp_cloud_api",
                    groupJid: cloudGroupId.includes("@") ? cloudGroupId : `${cloudGroupId}@g.us`,
                    groupSubject: typeof value.subject === "string" ? value.subject : null,
                    rawAction: cloudAction,
                    participants: cloudParticipants.map((p: any) => ({
                      jid: String(p?.user_id || p?.wa_id || p?.id || ""),
                      phone: String(p?.wa_id || p?.phone || p?.user_id || ""),
                      name: typeof p?.name === "string" ? p.name : null,
                    })),
                    occurredAt: value.timestamp ? eventTime(value.timestamp) : new Date().toISOString(),
                    rawEventId: typeof value.id === "string" ? value.id : null,
                  });
                }
              } catch (groupErr) {
                console.warn("[whatsapp-webhook:POST] Falha em group_participants_update:", groupErr);
              }
              continue;
            }

            const messages = Array.isArray(value.messages) ? value.messages : [];
            const statuses = Array.isArray(value.statuses) ? value.statuses : [];
            receivedMessages += messages.length;
            receivedStatuses += statuses.length;

            for (const message of messages) {
              try {
                const senderPhone = normalizedPhone(message.from);
                if (!senderPhone || !message.id) continue;

                const messageEventKey = stableEventKey(["message", phoneNumberId, message.id]);
                const { data: inboxMessage, error: inboxMessageError } = await supabase
                  .from("whatsapp_webhook_inbox")
                  .upsert({
                    store_id: targetStoreId,
                    phone_number_id: phoneNumberId,
                    event_key: messageEventKey,
                    event_type: "message",
                    external_message_id: String(message.id),
                    payload: redactWhatsAppWebhookPayload(message),
                    status: "received",
                  }, { onConflict: "store_id,event_key", ignoreDuplicates: true })
                  .select("id, status")
                  .maybeSingle();

                if (inboxMessageError) throw new Error(`Falha ao persistir inbox WhatsApp: ${inboxMessageError.message}`);
                // Com ignoreDuplicates, o Supabase retorna data nula quando outro
                // request já inseriu a mesma chave. Nunca reexecute lead/thread/flows.
                if (!inboxMessage || inboxMessage.status === "processed" || inboxMessage.status === "ignored") continue;

                // INVARIANTE B.33 ANTI-FAKE: Mensagens apagadas pelo cliente no WhatsApp NÃO são excluídas no sistema Waesy
                const isRevokeProtocol = message.type === "protocol" || message.protocol?.type === "message_revoke";
                if (isRevokeProtocol) {
                  const targetMsgId = String(message.protocol?.message_id || message.protocolMessage?.key?.id || "");
                  if (targetMsgId) {
                    const { data: revMsgs } = await supabase
                      .from("chat_messages")
                      .select("id, payload, thread:chat_threads!inner(store_id)")
                      .eq("external_message_id", targetMsgId)
                      .eq("thread.store_id", targetStoreId);
                    for (const rm of revMsgs || []) {
                      const curPayload = (rm.payload && typeof rm.payload === "object" ? rm.payload : {}) as Record<string, unknown>;
                      await supabase.from("chat_messages").update({
                        payload: {
                          ...curPayload,
                          is_revoked_by_sender: true,
                          revoked_at: eventTime(message.timestamp),
                          revocation_provider: WHATSAPP_META_CHANNEL_PROVIDER,
                        },
                      }).eq("id", rm.id);
                    }
                  }
                  await supabase
                    .from("whatsapp_webhook_inbox")
                    .update({ status: "processed", processed_at: new Date().toISOString() })
                    .eq("store_id", targetStoreId)
                    .eq("event_key", messageEventKey);
                  continue;
                }

                if (message.type === "reaction" && message.reaction?.message_id) {
                  const targetMsgId = String(message.reaction.message_id);
                  const emoji = String(message.reaction.emoji || "");
                  const { data: rxMsgs } = await supabase
                    .from("chat_messages")
                    .select("id, payload")
                    .eq("store_id", targetStoreId)
                    .eq("external_message_id", targetMsgId);
                  for (const rm of rxMsgs || []) {
                    const curPayload = (rm.payload && typeof rm.payload === "object" ? rm.payload : {}) as Record<string, any>;
                    const reactions = mergeOmnichannelReactionArray(curPayload.reactions, {
                      actor: senderPhone,
                      emoji,
                      fromMe: false,
                      at: eventTime(message.timestamp),
                    });
                    await supabase.from("chat_messages").update({ payload: { ...curPayload, reactions } }).eq("id", rm.id);
                  }
                  await supabase
                    .from("whatsapp_webhook_inbox")
                    .update({ status: "processed", processed_at: new Date().toISOString() })
                    .eq("store_id", targetStoreId)
                    .eq("event_key", messageEventKey);
                  continue;
                }

                const { text: messageText, type: messageType } = messageContent(message);
                const occurredAt = eventTime(message.timestamp);
                const normalizedSenderPhone = normalizePhoneE164(senderPhone) || senderPhone;
                const rawContactName =
                  value.contacts?.find((contact: any) => String(contact?.wa_id || "") === String(message.from))?.profile?.name ||
                  value.contacts?.[0]?.profile?.name ||
                  null;
                const customerName = rawContactName || normalizedSenderPhone || `WhatsApp ${senderPhone.slice(-4)}`;
                const referralAttr = extractWhatsAppReferralAndTokens(message as Record<string, any>, messageText);

                const { data: officialInstance } = await supabase
                  .from("whatsapp_channel_instances")
                  .select("id")
                  .eq("store_id", targetStoreId)
                  .eq("provider", WHATSAPP_META_CHANNEL_PROVIDER)
                  .eq("phone_number_id", phoneNumberId)
                  .maybeSingle();
                const channelIdentity = await resolveWhatsAppIdentity({
                  storeId: targetStoreId,
                  instanceId: officialInstance?.id || null,
                  provider: WHATSAPP_META_CHANNEL_PROVIDER,
                  externalUserId: String(message.from),
                  phone: normalizedSenderPhone,
                  displayName: customerName,
                });
                if (!channelIdentity) continue;

                const {
                  canonicalizeWhatsAppPhoneE164,
                  buildCanonicalPhoneVariants,
                  computeWhatsAppThreadCanonicalKey,
                } = await import("@/lib/whatsapp-canonical-phone");
                const canonicalMetaPhone =
                  canonicalizeWhatsAppPhoneE164(normalizedSenderPhone) || normalizedSenderPhone;
                const senderPhoneVariants = Array.from(
                  new Set([
                    senderPhone,
                    normalizedSenderPhone,
                    canonicalMetaPhone,
                    ...buildCanonicalPhoneVariants(canonicalMetaPhone),
                  ].filter(Boolean)),
                );

                const contactSuppression = await resolveContactCaptureSuppression(supabase, {
                  storeId: targetStoreId,
                  identityRow: channelIdentity,
                  phone: canonicalMetaPhone,
                });

                if (!contactSuppression.suppressed) {
                  const leadConvOrFilter = senderPhoneVariants
                    .flatMap((v) => [`phone_target.eq.${v}`, `lead_phone_e164.eq.${v}`])
                    .join(",");
                  const { data: existingLead } = await supabase
                    .from("whatsapp_lead_conversions")
                    .select("id, notes")
                    .eq("store_id", targetStoreId)
                    .or(leadConvOrFilter)
                    .limit(1)
                    .maybeSingle();

                  if (existingLead) {
                    const updatedNotes = `${existingLead.notes || ""}\n[Cliente ${occurredAt}]: ${messageText}`.trim();
                    await supabase
                      .from("whatsapp_lead_conversions")
                      .update({ status: "responded", notes: updatedNotes.slice(-1500) })
                      .eq("id", existingLead.id);
                  } else {
                    await supabase.rpc("record_whatsapp_lead", {
                      p_store_id: targetStoreId,
                      p_entity_type: "store",
                      p_entity_id: referralAttr?.ad_id || null,
                      p_entity_title: referralAttr?.ad_headline || customerName,
                      p_phone_target: canonicalMetaPhone,
                      p_origin_url: referralAttr?.source_url || "whatsapp://cloud-api/inbound",
                      p_utm_source: referralAttr?.utm_source || referralAttr?.platform || "whatsapp",
                      p_utm_medium: referralAttr?.utm_medium || (referralAttr?.ctwa_clid ? "ctwa" : "inbound"),
                      p_utm_campaign: referralAttr?.utm_campaign || referralAttr?.campaign || referralAttr?.ad_headline || null,
                      p_visitor_id: null,
                      p_user_id: null,
                      p_device_type: "mobile",
                      p_metadata: {
                        channel: WHATSAPP_META_CHANNEL_PROVIDER,
                        phone_number_id: phoneNumberId,
                        message_id: String(message.id),
                        message_type: messageType,
                        ...(referralAttr ? { referral: referralAttr } : {}),
                      },
                    });
                  }
                }

                const entityId = `${phoneNumberId}:${senderPhone}`;
                const { upsertCanonicalChatThreadSafe } = await import(
                  "@/services/whatsapp-thread-canonical.server"
                );
                const canonicalRes = await upsertCanonicalChatThreadSafe(supabase, {
                  storeId: targetStoreId,
                  channel: "whatsapp",
                  externalChatId: String(message.from),
                  phoneRaw: canonicalMetaPhone,
                  contactName: customerName,
                  isGroup: false,
                  metadata: {
                    channel_instance_id: officialInstance?.id || null,
                    whatsapp_jid: String(message.from),
                    phone_number_id: phoneNumberId,
                    ...(rawContactName ? { push_name: rawContactName } : {}),
                  },
                  selectFields: "id, status, metadata, attribution, created_at, last_message_at, updated_at, customer_id, crm_customer_id, lead_id, guest_name",
                  createInsertExtra: {
                    channel_instance_id: officialInstance?.id || null,
                    channel_identity_id: channelIdentity.id,
                    guest_name: customerName,
                    primary_phone_e164: canonicalMetaPhone,
                    subject: `WhatsApp ${canonicalMetaPhone}`,
                    entity_id: entityId,
                    last_message_text: messageText.slice(0, 200),
                    last_message_at: occurredAt,
                    last_customer_message_at: occurredAt,
                    internal_notes: `Canal: WhatsApp Cloud API | Phone Number ID: ${phoneNumberId}`,
                    created_at: occurredAt,
                    updated_at: new Date().toISOString(),
                  },
                  extraLookupMatch: (cand) => String(cand.entity_id || "") === entityId,
                });

                let threadId: string | null = canonicalRes.thread_id || null;
                const existingThread: any = canonicalRes.thread || null;
                let currentThreadMeta: Record<string, any> = (existingThread?.metadata as Record<string, any>) || {};
                let currentThreadAttr: Record<string, any> | null = (existingThread as any)?.attribution || null;
                if (threadId && !canonicalRes.created) {
                  await supabase
                    .from("chat_threads")
                    .update({
                      primary_phone_e164: canonicalMetaPhone,
                      last_message_text: messageText.slice(0, 200),
                      last_message_at: occurredAt,
                      last_customer_message_at: occurredAt,
                      status: "open",
                      updated_at: new Date().toISOString(),
                    })
                    .eq("id", threadId);
                } else if (threadId && canonicalRes.created) {
                  let metaRoutedDept = "geral";
                  let metaRoutedAgentId: string | null = null;
                  let metaRoutingMeta: Record<string, unknown> = {};
                  let metaNeedsNextShiftTask = false;
                  try {
                    const { routeIncomingChatConversation } = await import(
                      "@/services/attendance-routing-engine.server"
                    );
                    const routed = await routeIncomingChatConversation({
                      db: supabase,
                      storeId: targetStoreId,
                      channelInstanceId: officialInstance?.id || null,
                      customerName,
                      customerPhone: canonicalMetaPhone,
                      customerId: canonicalRes.crm_customer_id || null,
                      isNewThread: true,
                    });
                    metaRoutedDept = routed.department || "geral";
                    metaRoutedAgentId = routed.assignedAgentId;
                    metaRoutingMeta = routed.routingMetadata;
                    metaNeedsNextShiftTask =
                      routed.decision.mode === "after_hours" ||
                      (!routed.assignedAgentId && routed.decision.activateAiOffHours);
                  } catch (routeErr) {
                    console.warn("[api.webhooks.whatsapp] Fallback roteamento Meta Cloud:", routeErr);
                  }

                  currentThreadMeta = {
                    ...currentThreadMeta,
                    whatsapp_jid: String(message.from),
                    ...(rawContactName ? { push_name: rawContactName } : {}),
                    ...metaRoutingMeta,
                  };
                  await supabase
                    .from("chat_threads")
                    .update({
                      channel_instance_id: officialInstance?.id || null,
                      channel_identity_id: channelIdentity.id,
                      ...(metaRoutedAgentId ? { assigned_to_profile_id: metaRoutedAgentId } : {}),
                      department: metaRoutedDept,
                      metadata: currentThreadMeta,
                      last_message_text: messageText.slice(0, 200),
                      last_message_at: occurredAt,
                      last_customer_message_at: occurredAt,
                      internal_notes: `Canal: WhatsApp Cloud API | Phone Number ID: ${phoneNumberId}`,
                    })
                    .eq("id", threadId);

                  if (metaNeedsNextShiftTask) {
                    try {
                      const { loadStoreRoutingSnapshot, ensureOffHoursNextShiftTask } = await import(
                        "@/services/attendance-routing-engine.server"
                      );
                      const snap = await loadStoreRoutingSnapshot(supabase, targetStoreId);
                      const sec = snap.sectors.find((s) => s.sectorKey === metaRoutedDept) || snap.sectors[0] || null;
                      await ensureOffHoursNextShiftTask({
                        db: supabase,
                        storeId: targetStoreId,
                        threadId,
                        sector: sec,
                        companySchedule: snap.companySchedule,
                        holidays: snap.holidays,
                        customerName,
                        customerPhone: canonicalMetaPhone,
                        managerIds: snap.managerIds,
                      });
                    } catch (taskErr) {
                      console.warn("[api.webhooks.whatsapp] Falha ao criar tarefa próximo turno:", taskErr);
                    }
                  }
                }

                if (!threadId) continue;

                // Propagação E2E (M1-12): garante ingestão canônica de lead no Kanban CRM para WhatsApp Cloud API
                try {
                  const { data: threadLinkCheck } = await supabase
                    .from("chat_threads")
                    .select("lead_id, crm_customer_id")
                    .eq("id", threadId)
                    .maybeSingle();
                  if (!threadLinkCheck?.lead_id) {
                    const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
                    const ingested = await ingestOmnichannelLead(supabase, {
                      storeId: targetStoreId,
                      fullName: customerName,
                      phone: canonicalMetaPhone,
                      source: "whatsapp",
                      sourceDetail: "WhatsApp Cloud API",
                      notes: messageText.slice(0, 500),
                      customFields: {
                        thread_id: threadId,
                        whatsapp_jid: String(message.from),
                      },
                    });
                    if (ingested?.leadId) {
                      await supabase
                        .from("chat_threads")
                        .update({
                          lead_id: ingested.leadId,
                          ...(ingested.customerId && !threadLinkCheck?.crm_customer_id
                            ? { crm_customer_id: ingested.customerId }
                            : {}),
                        })
                        .eq("id", threadId);
                    }
                  }
                } catch (ingestErr) {
                  console.warn("[api.webhooks.whatsapp] Aviso ingestão lead Cloud API:", ingestErr);
                }

                const { data: duplicateMessage } = await supabase
                  .from("chat_messages")
                  .select("id")
                  .eq("thread_id", threadId)
                  .filter("payload->>message_id", "eq", String(message.id))
                  .maybeSingle();

                const mediaRawMeta =
                  messageType && typeof message?.[messageType] === "object"
                    ? (message[messageType] as Record<string, any>)
                    : null;
                const externalMediaId =
                  mediaRawMeta && typeof mediaRawMeta.id === "string" ? mediaRawMeta.id.trim() : null;

                if (!duplicateMessage) {
                  const { data: insertedCloudMsg, error: chatMessageError } = await supabase
                    .from("chat_messages")
                    .insert({
                      store_id: targetStoreId,
                      thread_id: threadId,
                      channel_identity_id: channelIdentity.id,
                      message: messageText,
                      message_type: messageType,
                      is_staff_reply: false,
                      is_encrypted: false,
                      encryption_version: 1,
                      channel: "whatsapp",
                      provider_name: WHATSAPP_META_CHANNEL_PROVIDER,
                      provider_message_id: String(message.id),
                      external_message_id: String(message.id),
                      idempotency_key: `wpp_meta:${targetStoreId}:${String(message.id)}`,
                      delivery_status: "delivered",
                      occurred_at: occurredAt,
                      sent_at: occurredAt,
                      delivered_at: occurredAt,
                      payload: {
                        channel: "whatsapp",
                        provider: WHATSAPP_META_CHANNEL_PROVIDER,
                        phone_number_id: phoneNumberId,
                        from: normalizedSenderPhone,
                        sender_phone: normalizedSenderPhone,
                        sender_name: customerName,
                        message_id: String(message.id),
                        timestamp: message.timestamp,
                        ...(message.context?.id ? { quoted_message: { quotedMessageId: String(message.context.id), quotedParticipant: message.context.from || null } } : {}),
                        ...(messageType === "contact" && Array.isArray(message.contacts)
                          ? {
                              contacts: message.contacts.map((c: any) => ({
                                displayName:
                                  c?.name?.formatted_name ||
                                  [c?.name?.first_name, c?.name?.last_name].filter(Boolean).join(" ") ||
                                  "Contato",
                                phones: Array.isArray(c?.phones)
                                  ? c.phones.map((p: any) => String(p?.phone || p?.wa_id || "")).filter(Boolean)
                                  : [],
                                vcard: null,
                              })),
                            }
                          : {}),
                        ...(messageType === "location" && message.location ? { location: message.location } : {}),
                        ...(externalMediaId
                          ? {
                              media: {
                                type: messageType,
                                external_media_id: externalMediaId,
                                mimetype: mediaRawMeta?.mime_type || null,
                                fileName: mediaRawMeta?.filename || null,
                                caption: mediaRawMeta?.caption || null,
                              },
                            }
                          : {}),
                        ...(referralAttr ? { referral: referralAttr } : {}),
                      },
                      created_at: occurredAt,
                    })
                    .select("id")
                    .maybeSingle();
                  if (chatMessageError && !/duplicate|unique/i.test(chatMessageError.message)) throw chatMessageError;

                  const cloudAccessToken = tokenByPhoneNumberId.get(phoneNumberId) || null;
                  if (insertedCloudMsg?.id && externalMediaId && cloudAccessToken) {
                    const { hydrateMetaCloudMediaToStorage, markChatMessageMediaHydrationPendingRetry } = await import("@/services/whatsapp-media.server");
                    const cloudHydRes = await hydrateMetaCloudMediaToStorage({
                      db: supabase,
                      storeId: targetStoreId,
                      accessToken: cloudAccessToken,
                      mediaId: externalMediaId,
                      threadId,
                      messageId: insertedCloudMsg.id,
                      externalMessageId: String(message.id),
                      messageType,
                      preferredMime: mediaRawMeta?.mime_type || null,
                      fileName: mediaRawMeta?.filename || null,
                    }).catch(() => null);
                    if (!cloudHydRes) {
                      await markChatMessageMediaHydrationPendingRetry({
                        db: supabase,
                        messageId: insertedCloudMsg.id,
                        retryCount: 0,
                        errorMessage: "Hidratação inicial Meta Cloud falhou; agendado retry.",
                      }).catch(() => null);
                    }

                    let audioTranscriptText: string | null = null;
                    if (messageType === "audio") {
                      const { transcribeAudioMediaServer } = await import("@/services/whatsapp-media-intelligence.server");
                      const transcription = await transcribeAudioMediaServer({
                        db: supabase,
                        storeId: targetStoreId,
                        threadId,
                        messageId: insertedCloudMsg.id,
                      }).catch(() => null);
                      if (transcription && typeof (transcription as any).transcript === "string" && (transcription as any).transcript.trim()) {
                        audioTranscriptText = String((transcription as any).transcript).trim();
                      }
                    } else if (messageType === "image" || messageType === "document") {
                      const { extractMediaAndChatToLeadAndKnowledge } = await import("@/services/whatsapp-media-intelligence.server");
                      await extractMediaAndChatToLeadAndKnowledge({
                        db: supabase,
                        storeId: targetStoreId,
                        threadId,
                        messageId: insertedCloudMsg.id,
                        leadId: existingThread?.lead_id || null,
                        caption: messageText,
                      }).catch(() => null);
                    }
                    if (audioTranscriptText) {
                      (message as any).__waesyTranscript = audioTranscriptText;
                    }
                  }
                }

                const effectiveMessageText =
                  typeof (message as any).__waesyTranscript === "string" && (message as any).__waesyTranscript.trim()
                    ? String((message as any).__waesyTranscript).trim()
                    : messageText;

                await correlateAndPersistInboundWhatsAppAttribution(supabase, {
                  storeId: targetStoreId,
                  threadId,
                  identityId: channelIdentity.id,
                  phone: normalizedSenderPhone,
                  pushName: rawContactName,
                  text: effectiveMessageText,
                  payload: message as Record<string, any>,
                  existingThreadMeta: currentThreadMeta,
                  existingThreadAttribution: currentThreadAttr,
                }).catch(() => null);

                await dispatchWhatsAppInboundFlows({
                  storeId: targetStoreId,
                  instanceId: officialInstance?.id || null,
                  provider: WHATSAPP_META_CHANNEL_PROVIDER,
                  threadId,
                  identityId: channelIdentity.id,
                  phone: senderPhone,
                  text: effectiveMessageText,
                  eventId: inboxMessage?.id || null,
                  payload: {
                    channel: "whatsapp",
                    phone_number_id: phoneNumberId,
                    message_id: String(message.id),
                    message_type: messageType,
                    pushName: rawContactName,
                    has_media: Boolean(externalMediaId),
                    transcribed_from_audio: Boolean((message as any).__waesyTranscript),
                  },
                });

                await supabase
                  .from("whatsapp_webhook_inbox")
                  .update({ status: "processed", processed_at: new Date().toISOString(), error_message: null })
                  .eq("store_id", targetStoreId)
                  .eq("event_key", messageEventKey);
              } catch (messageError) {
                processingErrors += 1;
                console.warn("[whatsapp-webhook] Falha ao sincronizar mensagem:", messageError);
              }
            }

            for (const statusEvent of statuses) {
              try {
                const externalMessageId = String(statusEvent?.id || "");
                const deliveryStatus = deliveryStatusValue(statusEvent?.status);
                if (!externalMessageId || !deliveryStatus) continue;

                const statusEventKey = stableEventKey([
                  "status",
                  phoneNumberId,
                  externalMessageId,
                  deliveryStatus,
                  statusEvent?.timestamp,
                  statusEvent?.recipient_id,
                ]);
                const { error: inboxStatusError } = await supabase
                  .from("whatsapp_webhook_inbox")
                  .upsert({
                    store_id: targetStoreId,
                    phone_number_id: phoneNumberId,
                    event_key: statusEventKey,
                    event_type: "status",
                    external_message_id: externalMessageId,
                    payload: redactWhatsAppWebhookPayload(statusEvent),
                    status: "processed",
                    processed_at: new Date().toISOString(),
                  }, { onConflict: "store_id,event_key", ignoreDuplicates: true });
                if (inboxStatusError) throw inboxStatusError;

                const errorData = statusEvent?.errors?.[0];
                await supabase.from("whatsapp_delivery_events").upsert({
                  store_id: targetStoreId,
                  phone_number_id: phoneNumberId,
                  external_message_id: externalMessageId,
                  delivery_status: deliveryStatus,
                  recipient_phone: normalizedPhone(statusEvent?.recipient_id) || null,
                  conversation_id: statusEvent?.conversation?.id || null,
                  error_code: errorData?.code ? String(errorData.code) : null,
                  error_message: errorData?.title || errorData?.message || null,
                  payload: redactWhatsAppWebhookPayload(statusEvent),
                  occurred_at: eventTime(statusEvent?.timestamp),
                }, { onConflict: "store_id,external_message_id,delivery_status" });

                const updatePayload: Record<string, unknown> = { delivery_status: deliveryStatus };
                if (deliveryStatus === "sent") updatePayload.sent_at = eventTime(statusEvent?.timestamp);
                if (deliveryStatus === "delivered") updatePayload.delivered_at = eventTime(statusEvent?.timestamp);
                if (deliveryStatus === "read") updatePayload.read_at = eventTime(statusEvent?.timestamp);
                if (deliveryStatus === "failed") {
                  updatePayload.failed_at = eventTime(statusEvent?.timestamp);
                  updatePayload.error_code = errorData?.code ? String(errorData.code) : null;
                  updatePayload.error_message = errorData?.title || errorData?.message || null;
                }

                const rankStatus = (st?: string | null): number => {
                  const s = String(st || "").toLowerCase();
                  if (s === "read") return 4;
                  if (s === "delivered") return 3;
                  if (s === "sent") return 2;
                  if (s === "accepted" || s === "queued") return 1;
                  return 0;
                };

                const { data: matchingMessages } = await supabase
                  .from("chat_messages")
                  .select("id, thread_id, delivery_status, chat_threads!inner(store_id)")
                  .eq("channel", "whatsapp")
                  .eq("external_message_id", externalMessageId)
                  .eq("chat_threads.store_id", targetStoreId);
                for (const matchingMessage of matchingMessages || []) {
                  const prevStatus = (matchingMessage as any).delivery_status as string | undefined;
                  if (deliveryStatus !== "failed" && rankStatus(deliveryStatus) < rankStatus(prevStatus)) {
                    continue;
                  }
                  await supabase
                    .from("chat_messages")
                    .update(updatePayload)
                    .eq("id", matchingMessage.id)
                    .eq("thread_id", matchingMessage.thread_id);
                }
                await supabase
                  .from("whatsapp_campaign_recipients")
                  .update({
                    status: deliveryStatus,
                    error_code: errorData?.code ? String(errorData.code) : null,
                    error_message: errorData?.title || errorData?.message || null,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("store_id", targetStoreId)
                  .eq("external_message_id", externalMessageId);
              } catch (statusError) {
                processingErrors += 1;
                console.warn("[whatsapp-webhook] Falha ao persistir recibo WhatsApp:", statusError);
              }
            }
          }

          return jsonResponse({
            success: true,
            receivedMessages,
            receivedStatuses,
            processingErrors,
          });
        } catch (error) {
          console.error("[whatsapp-webhook:POST] Erro ao processar evento:", error);
          return jsonResponse({ error: "Internal Server Error" }, 500);
        }
      },
    },
  },
} as never);
