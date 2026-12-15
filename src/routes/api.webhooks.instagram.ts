import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { verifyMetaWebhookSignature } from "@/lib/webhook-signature";
import { decryptSecret } from "@/lib/crypto-vault.server";
import { firstNonEmptyString as firstString, noStoreJsonResponse as jsonResponse } from "@/lib/utils";
import { getPlatformMetaSecretsServerInternal } from "@/services/master.functions";
import { dispatchWhatsAppInboundFlows, resolveWhatsAppIdentity } from "@/services/whatsapp-automation-runtime.server";
import { uploadChatMediaToPrivateStorage } from "@/services/whatsapp-media.server";
import {
  chooseCanonicalContactDisplayName,
  mergeOmnichannelReactionArray,
  persistRemoteAvatarToStorage,
} from "@/services/omnichannel-contact-enrichment.server";

const MAX_IG_WEBHOOK_BYTES = 1_572_864;

function decryptJson(enc: string | null | undefined): Record<string, unknown> {
  if (!enc) return {};
  try {
    return JSON.parse(decryptSecret(enc)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function fetchInstagramUserProfile(
  igScopedId: string,
  accessToken: string | null,
): Promise<{ name: string | null; username: string | null; profilePicUrl: string | null }> {
  if (!igScopedId || !accessToken) {
    return { name: null, username: null, profilePicUrl: null };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igScopedId)}?fields=name,username,profile_pic&access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(4500) },
    ).catch(() => null);
    if (!res || !res.ok) return { name: null, username: null, profilePicUrl: null };
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      name: firstString(json.name) || null,
      username: firstString(json.username) || null,
      profilePicUrl: firstString(json.profile_pic, json.profile_picture_url) || null,
    };
  } catch {
    return { name: null, username: null, profilePicUrl: null };
  }
}

async function resolveInstagramAccountBinding(
  db: ReturnType<typeof getServerClient>,
  recipientEntryId: string,
): Promise<{
  storeId: string;
  instanceId: string | null;
  accessToken: string | null;
  appSecret: string | null;
} | null> {
  if (!recipientEntryId) return null;
  const cleanId = recipientEntryId.trim();

  const { data: inst } = await db
    .from("whatsapp_channel_instances")
    .select("id, store_id, public_config, secret_payload_encrypted")
    .eq("provider", "instagram_graph_api")
    .eq("is_active", true)
    .or(`external_instance_id.eq.${cleanId},business_account_id.eq.${cleanId},phone_number_id.eq.${cleanId},instance_key.eq.${cleanId}`)
    .limit(1)
    .maybeSingle();

  if (inst?.store_id) {
    const sec = decryptJson(inst.secret_payload_encrypted);
    return {
      storeId: String(inst.store_id),
      instanceId: String(inst.id),
      accessToken: firstString(sec.access_token, sec.page_access_token, sec.token) || null,
      appSecret: firstString(sec.app_secret, sec.meta_app_secret) || null,
    };
  }

  const { data: cred } = await db
    .from("integration_credentials")
    .select("store_id, token_payload, public_metadata, secret_payload_encrypted")
    .in("provider", ["instagram", "instagram_direct", "meta_ads", "meta_pixel"])
    .eq("is_active", true)
    .or(
      `public_metadata->>instagram_business_account_id.eq.${cleanId},public_metadata->>ig_account_id.eq.${cleanId},public_metadata->>page_id.eq.${cleanId}`,
    )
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

export const Route = createFileRoute("/api/webhooks/instagram")({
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
          (typeof process !== "undefined" ? process.env?.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || process.env?.WHATSAPP_WEBHOOK_VERIFY_TOKEN : "") ||
          platformSecrets.verifyToken ||
          "";

        let matched = Boolean(envToken && token === envToken);
        if (!matched) {
          const db = getServerClient();
          const { data: igInstances } = await db
            .from("whatsapp_channel_instances")
            .select("secret_payload_encrypted")
            .eq("provider", "instagram_graph_api")
            .eq("is_active", true)
            .limit(30);
          for (const row of igInstances || []) {
            const sec = decryptJson((row as any).secret_payload_encrypted);
            const perStoreToken = firstString(sec.webhook_verify_token, sec.verify_token);
            if (perStoreToken && perStoreToken === token) {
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
          if (new TextEncoder().encode(rawBody).byteLength > MAX_IG_WEBHOOK_BYTES) {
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
          const firstBinding = firstEntryId ? await resolveInstagramAccountBinding(db, firstEntryId) : null;
          const appSecret =
            firstBinding?.appSecret ||
            platformSecrets.appSecret ||
            (typeof process !== "undefined" ? process.env?.INSTAGRAM_APP_SECRET || process.env?.META_APP_SECRET : undefined);

          const verification = verifyMetaWebhookSignature(rawBody, request.headers, appSecret);
          if (!verification.ok) {
            return jsonResponse({ error: "Invalid webhook signature" }, 401);
          }

          let processedEvents = 0;

          for (const entry of entries) {
            const entryAccountId = String(entry?.id || "").trim();
            if (!entryAccountId) continue;
            const binding =
              entryAccountId === firstEntryId && firstBinding
                ? firstBinding
                : await resolveInstagramAccountBinding(db, entryAccountId);
            if (!binding) continue;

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
                  .eq("context_type", "instagram")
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
                    actor: senderId || "ig_user",
                    emoji: emoji || "",
                    fromMe: senderId === entryAccountId,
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
              const isEcho = Boolean(msg.is_echo || senderId === entryAccountId);
              const customerIgId = isEcho ? recipientId : senderId;
              if (!customerIgId) continue;

              const eventKey = createHash("sha256")
                .update(`instagram|${binding.storeId}|${externalMid}`)
                .digest("hex");

              const { data: inboxRow } = await db
                .from("marketplace_webhook_events")
                .insert({
                  platform: "instagram_direct",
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

              const igProfile = !isEcho
                ? await fetchInstagramUserProfile(customerIgId, binding.accessToken)
                : { name: null, username: null, profilePicUrl: null };

              const permanentAvatarUrl = igProfile.profilePicUrl
                ? await persistRemoteAvatarToStorage(db, {
                    storeId: binding.storeId,
                    identityKey: `ig:${customerIgId}`,
                    remoteUrl: igProfile.profilePicUrl,
                  })
                : null;

              const fallbackIgLabel = igProfile.username
                ? `@${igProfile.username}`
                : `Instagram #${customerIgId.slice(-4)}`;

              const identity = await resolveWhatsAppIdentity({
                storeId: binding.storeId,
                instanceId: binding.instanceId,
                provider: "instagram_graph_api",
                channel: "instagram",
                externalUserId: customerIgId,
                phone: `ig:${customerIgId}`,
                displayName: igProfile.name || (igProfile.username ? `@${igProfile.username}` : null),
                avatarUrl: permanentAvatarUrl,
                username: igProfile.username,
              });

              const canonicalKey = `${binding.storeId}|ig|${customerIgId.toLowerCase()}`;
              const { upsertCanonicalChatThreadSafe } = await import(
                "@/services/whatsapp-thread-canonical.server"
              );

              const incomingAtts = Array.isArray(msg.attachments) ? msg.attachments.slice(0, 5) : [];
              const firstAtt = incomingAtts[0] || null;
              const rawAttType = String(firstAtt?.type || "").toLowerCase();
              let messageType = "text";
              if (rawAttType === "image" || rawAttType === "story_mention") messageType = "image";
              else if (rawAttType === "audio") messageType = "audio";
              else if (rawAttType === "video" || rawAttType === "ig_reel") messageType = "video";
              else if (rawAttType === "file") messageType = "document";

              let textBody = firstString(
                msg.text,
                msg.quick_reply?.payload,
                msg.reply_to?.story?.url ? `[Resposta ao Story] ${msg.text || ""}`.trim() : null,
              ) || "";

              if (!textBody) {
                textBody =
                  rawAttType === "story_mention"
                    ? "[Mencionou você no Story]"
                    : messageType === "audio"
                      ? "[Áudio do Instagram]"
                      : messageType === "image"
                        ? "[Imagem do Instagram]"
                        : messageType === "video"
                          ? "[Vídeo do Instagram]"
                          : "[Mensagem do Instagram]";
              }

              const initialIgMeta: Record<string, any> = {
                channel: "instagram",
                channel_instance_id: binding.instanceId,
                instagram_scoped_id: customerIgId,
                ...(igProfile.username ? { instagram_username: igProfile.username } : {}),
                ...(permanentAvatarUrl ? { avatar_url: permanentAvatarUrl, avatar_synced_at: occurredAt } : {}),
                ...(isEcho ? { handoff_mode: "human_active", ai_auto_reply_enabled: false } : {}),
              };
              const initialDisplayName = igProfile.name || (igProfile.username ? `@${igProfile.username}` : fallbackIgLabel);

              const canonicalIgRes = await upsertCanonicalChatThreadSafe(db, {
                storeId: binding.storeId,
                channel: "instagram",
                externalChatId: customerIgId,
                contactName: initialDisplayName,
                avatarUrl: permanentAvatarUrl,
                isGroup: false,
                metadata: initialIgMeta,
                selectFields: "id, guest_name, metadata, lead_id, customer_id, crm_customer_id",
                createInsertExtra: {
                  channel_instance_id: binding.instanceId,
                  channel_identity_id: identity?.id || null,
                  guest_name: initialDisplayName,
                  guest_email: `${customerIgId}@instagram.waesy`,
                  subject: `Instagram ${igProfile.username ? `@${igProfile.username}` : initialDisplayName}`,
                  context_type: "instagram",
                  entity_id: customerIgId,
                  canonical_key: canonicalKey,
                  last_message_text: textBody.slice(0, 200),
                  last_message_at: occurredAt,
                  ...(isEcho ? {} : { last_customer_message_at: occurredAt }),
                },
              });

              const thread: Record<string, any> | null = canonicalIgRes.thread || {
                id: canonicalIgRes.thread_id,
                guest_name: initialDisplayName,
                metadata: initialIgMeta,
                crm_customer_id: canonicalIgRes.crm_customer_id,
              };
              const resolvedDisplayName = chooseCanonicalContactDisplayName({
                manualLockedName: thread?.metadata?.customer_profile_override?.full_name,
                existingDisplayName: thread?.guest_name || identity?.display_name,
                incomingPushName: igProfile.name || (igProfile.username ? `@${igProfile.username}` : null),
                fallbackLabel: fallbackIgLabel,
              });

              if (thread?.id && !canonicalIgRes.created) {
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
                      channel: "instagram",
                      instagram_scoped_id: customerIgId,
                      ...(igProfile.username ? { instagram_username: igProfile.username } : {}),
                      ...(permanentAvatarUrl && !prevMeta.customer_profile_override?.avatar_url
                        ? { avatar_url: permanentAvatarUrl, avatar_synced_at: occurredAt }
                        : {}),
                      ...(isEcho ? { handoff_mode: "human_active", ai_auto_reply_enabled: false } : {}),
                    },
                  })
                  .eq("id", thread.id);
              } else if (thread?.id && canonicalIgRes.created && canonicalIgRes.method === "rpc") {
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

              const rawCandidateUrls: string[] = [];
              for (const att of incomingAtts) {
                const candidate = firstString(att?.payload?.url);
                if (candidate) rawCandidateUrls.push(candidate);
              }
              if (rawCandidateUrls.length === 0 && msg.reply_to?.story?.url) {
                rawCandidateUrls.push(String(msg.reply_to.story.url));
              }

              const hydratedAttachmentUrls: string[] = [];
              let storedMediaUrl: string | null = rawCandidateUrls[0] || null;
              let storedStoragePath: string | null = null;
              let storedMime: string | null = null;

              for (let attIdx = 0; attIdx < rawCandidateUrls.length; attIdx++) {
                const candidateUrl = rawCandidateUrls[attIdx];
                let finalUrl = candidateUrl;
                if (/^https:\/\//i.test(candidateUrl)) {
                  const mediaBinRes = await fetch(candidateUrl, { signal: AbortSignal.timeout(12000) }).catch(() => null);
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
                    });
                    if (uploaded?.signedUrl) {
                      finalUrl = uploaded.signedUrl;
                      if (attIdx === 0) {
                        storedMediaUrl = uploaded.signedUrl;
                        storedStoragePath = uploaded.storagePath;
                        storedMime = mime;
                      }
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
                  channel: "instagram",
                  provider: "instagram_graph_api",
                  provider_name: "instagram_graph_api",
                  external_message_id: externalMid,
                  provider_message_id: externalMid,
                  idempotency_key: `ig_in:${binding.storeId}:${externalMid}`,
                  message: textBody,
                  message_type: messageType,
                  is_staff_reply: isEcho,
                  delivery_status: isEcho ? "sent" : "delivered",
                  occurred_at: occurredAt,
                  sent_at: occurredAt,
                  delivered_at: occurredAt,
                  attachments: hydratedAttachmentUrls,
                  payload: {
                    channel: "instagram",
                    provider: "instagram_graph_api",
                    origin: isEcho ? "instagram_device" : "instagram_customer",
                    from_me: isEcho,
                    instagram_scoped_id: customerIgId,
                    ...(igProfile.username ? { instagram_username: igProfile.username } : {}),
                    ...(msg.reply_to?.mid ? { quoted_message: { quotedMessageId: String(msg.reply_to.mid) } } : {}),
                    ...(storedMediaUrl
                      ? {
                          media: {
                            type: messageType,
                            url: storedMediaUrl,
                            mimetype: storedMime,
                            ...(storedStoragePath
                              ? { storage_bucket: "chat-media-private", storage_path: storedStoragePath, hydrated_at: new Date().toISOString() }
                              : {}),
                          },
                        }
                      : {}),
                  },
                  created_at: occurredAt,
                })
                .select("id")
                .maybeSingle();

              if (!isEcho && insertedMsg?.id) {
                if (messageType === "audio") {
                  const { transcribeAudioMediaServer } = await import("@/services/whatsapp-media-intelligence.server");
                  const stt = await transcribeAudioMediaServer({
                    db,
                    storeId: binding.storeId,
                    threadId: thread.id,
                    messageId: insertedMsg.id,
                  }).catch(() => null);
                  if (stt?.ok && stt.transcript) {
                    textBody = stt.transcript;
                  }
                } else if (messageType === "image" || messageType === "document") {
                  const { extractMediaAndChatToLeadAndKnowledge } = await import("@/services/whatsapp-media-intelligence.server");
                  await extractMediaAndChatToLeadAndKnowledge({
                    db,
                    storeId: binding.storeId,
                    threadId: thread.id,
                    messageId: insertedMsg.id,
                    leadId: thread.lead_id || null,
                    mediaUrl: storedMediaUrl,
                    caption: textBody,
                  }).catch(() => null);
                }

                const isSuppressedIgContact = Boolean(
                  identity?.suppress_lead_capture === true ||
                    (thread?.metadata as any)?.suppress_lead_capture === true ||
                    ["staff", "supplier", "ignored", "internal_team"].includes(
                      String(identity?.contact_scope || (thread?.metadata as any)?.contact_scope || "").toLowerCase(),
                    ),
                );
                if (!isSuppressedIgContact) {
                  try {
                    const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
                    const igLead = await ingestOmnichannelLead(db, {
                      storeId: binding.storeId,
                      leadId: thread.lead_id || null,
                      source: "instagram",
                      sourceDetail: igProfile.username ? `Instagram @${igProfile.username}` : "Instagram Direct",
                      fullName: resolvedDisplayName,
                      message: textBody.slice(0, 600),
                      customFields: {
                        instagram_scoped_id: customerIgId,
                        ...(igProfile.username ? { instagram_username: igProfile.username } : {}),
                        ...(permanentAvatarUrl ? { avatar_url: permanentAvatarUrl } : {}),
                        thread_id: thread.id,
                      },
                    });
                    if (igLead.success && igLead.leadId && (!thread.lead_id || (igLead.customerId && !thread.crm_customer_id))) {
                      await db
                        .from("chat_threads")
                        .update({
                          ...(igLead.leadId && !thread.lead_id ? { lead_id: igLead.leadId } : {}),
                          ...(igLead.customerId && !thread.crm_customer_id ? { crm_customer_id: igLead.customerId } : {}),
                          updated_at: new Date().toISOString(),
                        })
                        .eq("id", thread.id)
                        .eq("store_id", binding.storeId);
                      thread.lead_id = thread.lead_id || igLead.leadId;
                      thread.crm_customer_id = thread.crm_customer_id || igLead.customerId;
                    }
                  } catch (igLeadErr: any) {
                    console.warn("[instagram-webhook] Aviso ao ingerir lead omnichannel:", igLeadErr?.message || igLeadErr);
                  }

                  await dispatchWhatsAppInboundFlows({
                    storeId: binding.storeId,
                    instanceId: binding.instanceId,
                    provider: "instagram_graph_api",
                    threadId: thread.id,
                    identityId: identity?.id || customerIgId,
                    phone: customerIgId,
                    text: textBody,
                    eventId: inboxRow.id,
                    payload: {
                      channel: "instagram",
                      instagram_scoped_id: customerIgId,
                      instagram_username: igProfile.username,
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
          console.error("[instagram-webhook] Processing error:", err);
          return jsonResponse({ error: err?.message || "Internal error" }, 500);
        }
      },
    },
  },
} as never);
