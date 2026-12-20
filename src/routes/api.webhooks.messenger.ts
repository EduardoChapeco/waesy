import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { verifyMetaWebhookSignature } from "@/lib/webhook-signature";
import { decryptJsonSecret as decryptJson, timingSafeCompare } from "@/lib/crypto-vault.server";
import { firstNonEmptyString as firstString, noStoreJsonResponse as jsonResponse } from "@/lib/utils";
import { getPlatformMetaSecretsServerInternal } from "@/services/master.functions";
import { dispatchWhatsAppInboundFlows, resolveWhatsAppIdentity } from "@/services/whatsapp-automation-runtime.server";
import { uploadChatMediaToPrivateStorage } from "@/services/whatsapp-media.server";
import {
  chooseCanonicalContactDisplayName,
  mergeOmnichannelReactionArray,
  persistRemoteAvatarToStorage,
} from "@/services/omnichannel-contact-enrichment.server";

const MAX_MESSENGER_WEBHOOK_BYTES = 1_572_864;

async function fetchMessengerUserProfile(
  psid: string,
  accessToken: string | null,
): Promise<{ name: string | null; profilePicUrl: string | null }> {
  if (!psid || !accessToken) {
    return { name: null, profilePicUrl: null };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(psid)}?fields=first_name,last_name,name,profile_pic&access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(4500) },
    ).catch(() => null);
    if (!res || !res.ok) return { name: null, profilePicUrl: null };
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const fullName =
      firstString(json.name) ||
      [firstString(json.first_name), firstString(json.last_name)].filter(Boolean).join(" ") ||
      null;
    return {
      name: fullName,
      profilePicUrl: firstString(json.profile_pic) || null,
    };
  } catch {
    return { name: null, profilePicUrl: null };
  }
}

async function resolveMessengerPageBinding(
  db: ReturnType<typeof getServerClient>,
  pageId: string,
): Promise<{
  storeId: string;
  instanceId: string | null;
  accessToken: string | null;
  appSecret: string | null;
} | null> {
  if (!pageId) return null;
  const cleanId = pageId.trim();
  if (!/^[0-9a-zA-Z_-]{1,128}$/.test(cleanId)) return null;

  const { data: inst } = await db
    .from("whatsapp_channel_instances")
    .select("id, store_id, public_config, secret_payload_encrypted")
    .in("provider", ["messenger_graph_api", "facebook_messenger"])
    .eq("is_active", true)
    .or(`external_instance_id.eq.${cleanId},business_account_id.eq.${cleanId},phone_number_id.eq.${cleanId},instance_key.eq.${cleanId}`)
    .limit(1)
    .maybeSingle();

  if (inst?.store_id) {
    const sec = decryptJson(inst.secret_payload_encrypted);
    return {
      storeId: String(inst.store_id),
      instanceId: String(inst.id),
      accessToken: firstString(sec.page_access_token, sec.access_token, sec.token) || null,
      appSecret: firstString(sec.app_secret, sec.meta_app_secret) || null,
    };
  }

  const { data: cred } = await db
    .from("integration_credentials")
    .select("store_id, token_payload, public_metadata, secret_payload_encrypted")
    .in("provider", ["messenger", "facebook_messenger", "meta_ads", "meta_pixel"])
    .eq("is_active", true)
    .or(`public_metadata->>page_id.eq.${cleanId},public_metadata->>facebook_page_id.eq.${cleanId}`)
    .limit(1)
    .maybeSingle();

  if (cred?.store_id) {
    const sec = cred.secret_payload_encrypted
      ? decryptJson(cred.secret_payload_encrypted)
      : ((cred.token_payload as Record<string, unknown>) || {});
    return {
      storeId: String(cred.store_id),
      instanceId: null,
      accessToken: firstString(sec.page_access_token, sec.access_token, sec.token) || null,
      appSecret: firstString(sec.app_secret, sec.meta_app_secret) || null,
    };
  }

  return null;
}

export const Route = createFileRoute("/api/webhooks/messenger")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token")?.trim();
        const challenge = url.searchParams.get("hub.challenge");
        if (mode !== "subscribe" || !token || !challenge) {
          return new Response("Forbidden", { status: 403 });
        }

        const platformSecrets = await getPlatformMetaSecretsServerInternal().catch(() => ({ verifyToken: "", appSecret: "" }));
        const envToken =
          (typeof process !== "undefined" ? process.env?.MESSENGER_WEBHOOK_VERIFY_TOKEN || process.env?.META_WEBHOOK_VERIFY_TOKEN : "") ||
          platformSecrets.verifyToken ||
          "";

        let matched = Boolean(envToken && timingSafeCompare(token, envToken));
        if (!matched) {
          const db = getServerClient();
          const { data: msInstances } = await db
            .from("whatsapp_channel_instances")
            .select("secret_payload_encrypted")
            .in("provider", ["messenger_graph_api", "facebook_messenger"])
            .eq("is_active", true)
            .limit(30);
          for (const row of msInstances || []) {
            const sec = decryptJson((row as any).secret_payload_encrypted);
            const perStoreToken = firstString(sec.webhook_verify_token, sec.verify_token);
            if (perStoreToken && timingSafeCompare(perStoreToken, token)) {
              matched = true;
              break;
            }
          }
        }

        if (matched) {
          return new Response(challenge, {
            status: 200,
            headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
          });
        }
        return new Response("Forbidden", { status: 403 });
      },

      POST: async ({ request }: { request: Request }) => {
        try {
          const rawBody = await request.text();
          if (new TextEncoder().encode(rawBody).byteLength > MAX_MESSENGER_WEBHOOK_BYTES) {
            return jsonResponse({ error: "Webhook payload too large" }, 413);
          }

          let body: Record<string, any>;
          try {
            body = JSON.parse(rawBody) as Record<string, any>;
          } catch {
            return jsonResponse({ error: "Invalid JSON payload" }, 400);
          }

          const entries = Array.isArray(body.entry) ? body.entry : [];
          if (entries.length === 0) {
            return jsonResponse({ ok: true, processed: 0 });
          }

          const db = getServerClient();
          const platformSecrets = await getPlatformMetaSecretsServerInternal().catch(() => ({ verifyToken: "", appSecret: "" }));
          const firstEntryId = String(entries[0]?.id || "");
          const firstBinding = firstEntryId ? await resolveMessengerPageBinding(db, firstEntryId) : null;
          const fallbackPlatformSecret =
            platformSecrets.appSecret ||
            (typeof process !== "undefined" ? process.env?.MESSENGER_APP_SECRET || process.env?.META_APP_SECRET : undefined);
          const appSecret = firstBinding?.appSecret || fallbackPlatformSecret;

          const verification = verifyMetaWebhookSignature(rawBody, request.headers, appSecret);
          if (!verification.ok) {
            return jsonResponse({ error: "Invalid webhook signature" }, 401);
          }

          let processedEvents = 0;

          for (const entry of entries) {
            const pageId = String(entry?.id || "").trim();
            if (!pageId) continue;
            const binding =
              pageId === firstEntryId && firstBinding
                ? firstBinding
                : await resolveMessengerPageBinding(db, pageId);
            if (!binding) continue;
            const entryExpectedSecret = binding.appSecret || fallbackPlatformSecret;
            if (!entryExpectedSecret || !appSecret || !timingSafeCompare(entryExpectedSecret, appSecret)) {
              continue;
            }

            const messagingList = Array.isArray(entry.messaging) ? entry.messaging : [];
            for (const evt of messagingList) {
              const senderId = String(evt?.sender?.id || "").trim();
              const recipientId = String(evt?.recipient?.id || "").trim();
              const tsMs = Number(evt?.timestamp || Date.now());
              const occurredAt = new Date(tsMs < 2_000_000_000 ? tsMs * 1000 : tsMs).toISOString();

              if (evt?.read?.watermark && senderId) {
                const watermarkIso = new Date(Number(evt.read.watermark)).toISOString();
                const { data: th } = await db
                  .from("chat_threads")
                  .select("id")
                  .eq("store_id", binding.storeId)
                  .eq("context_type", "messenger")
                  .eq("entity_id", senderId)
                  .maybeSingle();
                if (th?.id) {
                  await db
                    .from("chat_messages")
                    .update({ delivery_status: "read", read_at: occurredAt })
                    .eq("thread_id", th.id)
                    .eq("is_staff_reply", true)
                    .lte("created_at", watermarkIso)
                    .neq("delivery_status", "read");
                  processedEvents++;
                }
                continue;
              }

              if (evt?.reaction?.mid) {
                const targetMid = String(evt.reaction.mid);
                const emoji = evt.reaction.action === "unreact" ? "" : String(evt.reaction.emoji || evt.reaction.reaction || "");
                const { data: targetMsg } = await db
                  .from("chat_messages")
                  .select("id, payload")
                  .eq("store_id", binding.storeId)
                  .eq("external_message_id", targetMid)
                  .maybeSingle();
                if (targetMsg?.id) {
                  const p = (targetMsg.payload && typeof targetMsg.payload === "object" ? targetMsg.payload : {}) as Record<string, any>;
                  const reactions = mergeOmnichannelReactionArray(p.reactions, {
                    actor: senderId || "ms_user",
                    emoji: emoji || "",
                    fromMe: senderId === pageId,
                    at: occurredAt,
                  });
                  await db.from("chat_messages").update({ payload: { ...p, reactions } }).eq("id", targetMsg.id);
                  processedEvents++;
                }
                continue;
              }

              const msg = evt?.message;
              if (!msg || typeof msg !== "object" || !msg.mid) continue;

              const externalMid = String(msg.mid);
              const isEcho = Boolean(msg.is_echo || senderId === pageId);
              const psid = isEcho ? recipientId : senderId;
              if (!psid) continue;

              const eventKey = createHash("sha256")
                .update(`messenger|${binding.storeId}|${externalMid}`)
                .digest("hex");

              const { data: inboxRow } = await db
                .from("marketplace_webhook_events")
                .insert({
                  platform: "facebook_messenger",
                  event_id: eventKey,
                  topic: isEcho ? "message_echo" : "message_inbound",
                  resource_id: externalMid,
                  payload: { senderId, recipientId, mid: externalMid, timestamp: tsMs },
                  store_id: binding.storeId,
                  status: "received",
                })
                .select("id")
                .maybeSingle();

              if (!inboxRow?.id) continue;

              const profile = !isEcho
                ? await fetchMessengerUserProfile(psid, binding.accessToken)
                : { name: null, profilePicUrl: null };

              const permanentAvatarUrl = profile.profilePicUrl
                ? await persistRemoteAvatarToStorage(db, {
                    storeId: binding.storeId,
                    identityKey: `ms:${psid}`,
                    remoteUrl: profile.profilePicUrl,
                  })
                : null;

              const fallbackLabel = `Messenger #${psid.slice(-4)}`;
              const identity = await resolveWhatsAppIdentity({
                storeId: binding.storeId,
                instanceId: binding.instanceId,
                provider: "messenger_graph_api",
                channel: "messenger",
                externalUserId: psid,
                phone: `ms:${psid}`,
                displayName: profile.name || fallbackLabel,
                avatarUrl: permanentAvatarUrl,
              });

              const canonicalKey = `${binding.storeId}|ms|${psid.toLowerCase()}`;
              const { upsertCanonicalChatThreadSafe } = await import(
                "@/services/whatsapp-thread-canonical.server"
              );

              const incomingAtts = Array.isArray(msg.attachments) ? msg.attachments.slice(0, 5) : [];
              const firstAtt = incomingAtts[0] || null;
              const rawAttType = String(firstAtt?.type || "").toLowerCase();
              let messageType = "text";
              if (rawAttType === "image") messageType = "image";
              else if (rawAttType === "audio") messageType = "audio";
              else if (rawAttType === "video") messageType = "video";
              else if (rawAttType === "file") messageType = "document";

              const rawCandidateUrls = incomingAtts
                .map((att: any) => firstString(att?.payload?.url))
                .filter((u: string | null | undefined): u is string => Boolean(u));

              const textBody =
                firstString(msg.text, msg.quick_reply?.payload) ||
                (messageType === "audio"
                  ? "[Áudio do Messenger]"
                  : messageType === "image"
                    ? "[Imagem do Messenger]"
                    : messageType === "video"
                      ? "[Vídeo do Messenger]"
                      : "[Mensagem do Messenger]");
              const initialMeta: Record<string, any> = {
                channel: "messenger",
                channel_instance_id: binding.instanceId,
                messenger_psid: psid,
                ...(permanentAvatarUrl ? { avatar_url: permanentAvatarUrl, avatar_synced_at: occurredAt } : {}),
                ...(isEcho ? { handoff_mode: "human_active", ai_auto_reply_enabled: false } : {}),
              };
              const initialDisplayName = profile.name || fallbackLabel;

              const canonicalRes = await upsertCanonicalChatThreadSafe(db, {
                storeId: binding.storeId,
                channel: "messenger",
                externalChatId: psid,
                contactName: initialDisplayName,
                avatarUrl: permanentAvatarUrl,
                isGroup: false,
                metadata: initialMeta,
                selectFields: "id, guest_name, metadata, lead_id, customer_id, crm_customer_id",
                createInsertExtra: {
                  channel_instance_id: binding.instanceId,
                  channel_identity_id: identity?.id || null,
                  guest_name: initialDisplayName,
                  guest_email: `${psid}@messenger.waesy`,
                  subject: `Messenger ${initialDisplayName}`,
                  context_type: "messenger",
                  entity_id: psid,
                  canonical_key: canonicalKey,
                  last_message_text: textBody.slice(0, 200),
                  last_message_at: occurredAt,
                  ...(isEcho ? {} : { last_customer_message_at: occurredAt }),
                },
              });

              const thread: Record<string, any> | null = canonicalRes.thread || {
                id: canonicalRes.thread_id,
                guest_name: initialDisplayName,
                metadata: initialMeta,
                crm_customer_id: canonicalRes.crm_customer_id,
              };
              const resolvedDisplayName = chooseCanonicalContactDisplayName({
                manualLockedName: thread?.metadata?.customer_profile_override?.full_name,
                existingDisplayName: thread?.guest_name || identity?.display_name,
                incomingPushName: profile.name,
                fallbackLabel,
              });

              if (thread?.id && !canonicalRes.created) {
                const prevMeta = (thread.metadata && typeof thread.metadata === "object" ? thread.metadata : {}) as Record<string, any>;
                await db
                  .from("chat_threads")
                  .update({
                    guest_name: resolvedDisplayName,
                    last_message_text: textBody.slice(0, 200),
                    last_message_at: occurredAt,
                    ...(isEcho ? {} : { last_customer_message_at: occurredAt }),
                    status: "open",
                    updated_at: new Date().toISOString(),
                    metadata: {
                      ...prevMeta,
                      channel: "messenger",
                      messenger_psid: psid,
                      ...(permanentAvatarUrl && !prevMeta.customer_profile_override?.avatar_url
                        ? { avatar_url: permanentAvatarUrl, avatar_synced_at: occurredAt }
                        : {}),
                      ...(isEcho ? { handoff_mode: "human_active", ai_auto_reply_enabled: false } : {}),
                    },
                  })
                  .eq("id", thread.id);
              } else if (thread?.id && canonicalRes.created && canonicalRes.method === "rpc") {
                await db
                  .from("chat_threads")
                  .update({
                    channel_instance_id: binding.instanceId,
                    channel_identity_id: identity?.id || null,
                    guest_name: resolvedDisplayName,
                    last_message_text: textBody.slice(0, 200),
                    last_message_at: occurredAt,
                    ...(isEcho ? {} : { last_customer_message_at: occurredAt }),
                  })
                  .eq("id", thread.id);
              }

              if (!thread?.id) continue;

              const hydratedAttachmentUrls: string[] = [];
              for (let attIdx = 0; attIdx < rawCandidateUrls.length; attIdx++) {
                const candidateUrl = rawCandidateUrls[attIdx];
                let finalUrl = candidateUrl;
                let isAllowedMetaMediaHost = false;
                try {
                  const parsedMediaUrl = new URL(candidateUrl);
                  const host = parsedMediaUrl.hostname.toLowerCase();
                  isAllowedMetaMediaHost =
                    parsedMediaUrl.protocol === "https:" &&
                    (host.endsWith(".fbcdn.net") || host.endsWith(".fbsbx.com") || host === "fbsbx.com");
                } catch {
                  isAllowedMetaMediaHost = false;
                }
                if (isAllowedMetaMediaHost) {
                  const mediaBinRes = await fetch(candidateUrl, {
                    redirect: "manual",
                    signal: AbortSignal.timeout(12000),
                  }).catch(() => null);
                  if (mediaBinRes && mediaBinRes.ok) {
                    const mime = String(mediaBinRes.headers.get("content-type") || "").split(";")[0].trim() || null;
                    const buf = new Uint8Array(await mediaBinRes.arrayBuffer());
                    const uploaded = await uploadChatMediaToPrivateStorage({
                      db,
                      storeId: binding.storeId,
                      threadId: thread.id,
                      externalMessageId: attIdx === 0 ? externalMid : `${externalMid}_${attIdx}`,
                      messageType,
                      mimetype: mime,
                      buffer: buf,
                    }).catch(() => null);
                    if (uploaded?.signedUrl) {
                      finalUrl = uploaded.signedUrl;
                    }
                  }
                }
                hydratedAttachmentUrls.push(finalUrl);
              }

              const { data: insertedMsg } = await db
                .from("chat_messages")
                .insert({
                  store_id: binding.storeId,
                  thread_id: thread.id,
                  channel_identity_id: identity?.id || null,
                  channel: "messenger",
                  provider: "messenger_graph_api",
                  provider_name: "messenger_graph_api",
                  external_message_id: externalMid,
                  provider_message_id: externalMid,
                  idempotency_key: `ms_in:${binding.storeId}:${externalMid}`,
                  message: textBody,
                  message_type: messageType,
                  is_staff_reply: isEcho,
                  delivery_status: isEcho ? "sent" : "delivered",
                  occurred_at: occurredAt,
                  sent_at: occurredAt,
                  delivered_at: occurredAt,
                  attachments: hydratedAttachmentUrls,
                  payload: {
                    channel: "messenger",
                    provider: "messenger_graph_api",
                    origin: isEcho ? "messenger_page" : "messenger_customer",
                    from_me: isEcho,
                    messenger_psid: psid,
                  },
                  created_at: occurredAt,
                })
                .select("id")
                .maybeSingle();

              if (!isEcho && insertedMsg?.id) {
                const isSuppressedMsContact = Boolean(
                  identity?.suppress_lead_capture === true ||
                    (thread?.metadata as any)?.suppress_lead_capture === true ||
                    ["staff", "supplier", "ignored", "internal_team"].includes(
                      String(identity?.contact_scope || (thread?.metadata as any)?.contact_scope || "").toLowerCase(),
                    ),
                );
                if (!isSuppressedMsContact) {
                  try {
                    const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
                    const msLead = await ingestOmnichannelLead(db, {
                      storeId: binding.storeId,
                      leadId: thread.lead_id || null,
                      source: "messenger",
                      sourceDetail: "Facebook Messenger",
                      fullName: resolvedDisplayName,
                      message: textBody.slice(0, 600),
                      customFields: {
                        messenger_psid: psid,
                        ...(permanentAvatarUrl ? { avatar_url: permanentAvatarUrl } : {}),
                        thread_id: thread.id,
                      },
                    });
                    if (msLead.success && msLead.leadId && (!thread.lead_id || (msLead.customerId && !thread.crm_customer_id))) {
                      await db
                        .from("chat_threads")
                        .update({
                          ...(msLead.leadId && !thread.lead_id ? { lead_id: msLead.leadId } : {}),
                          ...(msLead.customerId && !thread.crm_customer_id ? { crm_customer_id: msLead.customerId } : {}),
                          updated_at: new Date().toISOString(),
                        })
                        .eq("id", thread.id)
                        .eq("store_id", binding.storeId);
                    }
                  } catch (msLeadErr: any) {
                    console.warn("[messenger-webhook] Aviso ao ingerir lead omnichannel:", msLeadErr?.message || msLeadErr);
                  }

                  await dispatchWhatsAppInboundFlows({
                    storeId: binding.storeId,
                    instanceId: binding.instanceId,
                    provider: "messenger_graph_api",
                    threadId: thread.id,
                    identityId: identity?.id || psid,
                    phone: psid,
                    text: textBody,
                    eventId: inboxRow.id,
                    payload: {
                      channel: "messenger",
                      messenger_psid: psid,
                      senderName: resolvedDisplayName,
                    },
                  }).catch(() => null);
                }
              }

              await db
                .from("marketplace_webhook_events")
                .update({ status: "processed", processed_at: new Date().toISOString() })
                .eq("id", inboxRow.id);

              processedEvents++;
            }
          }

          return jsonResponse({ ok: true, processed: processedEvents });
        } catch (err: any) {
          console.error("[messenger-webhook] Processing error:", err);
          return jsonResponse({ error: err?.message || "Internal error" }, 500);
        }
      },
    },
  },
} as never);
