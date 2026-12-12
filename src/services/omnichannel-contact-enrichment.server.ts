import { createHash } from "node:crypto";
import { isRawLidOrSyntheticName, isSyntheticMetaLid } from "@/lib/chat-media-attachment";
import { buildBrazilPhoneVariants } from "@/lib/phone-match";
import { canonicalizeWhatsAppPhoneE164 } from "@/lib/whatsapp-canonical-phone";
import { firstNonEmptyString as firstString } from "@/lib/utils";

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const PRIVATE_OR_LOCAL_HOST_RE =
  /^(?:localhost$|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0$|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?$|.+\.local$|.+\.internal$)/i;

export function isSafeExternalHttpsUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || PRIVATE_OR_LOCAL_HOST_RE.test(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isPermanentStorageAvatarUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  return (
    url.includes("/storage/v1/object/public/avatars/") ||
    url.includes("/storage/v1/object/public/public_media/")
  );
}

export function isEphemeralProviderAvatarUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return true;
  const lower = url.toLowerCase();
  if (isPermanentStorageAvatarUrl(url)) return false;
  return (
    lower.includes("pps.whatsapp.net") ||
    lower.includes("mmg.whatsapp.net") ||
    lower.includes("cdninstagram.com") ||
    lower.includes("fbcdn.net") ||
    lower.includes("oe=")
  );
}

export function isMeaningfulHumanContactName(name: string | null | undefined, digitsHint?: string | null): boolean {
  if (!name || typeof name !== "string") return false;
  const clean = name.trim();
  if (clean.length < 2) return false;
  const lower = clean.toLowerCase();
  if (
    lower === "você" ||
    lower === "voce" ||
    lower === "you" ||
    lower === "eu" ||
    lower === "cliente" ||
    lower === "contato" ||
    lower === "participante" ||
    lower === "grupo whatsapp" ||
    lower.startsWith("contato whatsapp") ||
    lower.startsWith("contato meta") ||
    lower.startsWith("whatsapp ") ||
    lower.startsWith("lead meta")
  ) {
    return false;
  }
  if (/^\+?\d[\d\s().-]{6,}$/.test(clean)) return false;
  if (!/[\p{L}]/u.test(clean)) return false;
  if (isRawLidOrSyntheticName(clean, digitsHint || undefined)) return false;
  return true;
}

/**
 * Hierarquia estrita anti-sobrescrita de nome de contato (EARS-CONT-02):
 * 1) Nome travado/editado manualmente pela equipe ou curado em `customers_crm`
 * 2) Nome comercial verificado (`verifiedName`)
 * 3) Nome existente válido quando o novo `pushName` for vazio/sintético/emoji
 * 4) `pushName` válido recebido do WhatsApp/Instagram
 * 5) Fallback honesto (telefone formatado ou identificador curto)
 */
export function chooseCanonicalContactDisplayName(params: {
  manualLockedName?: string | null;
  nameLockedByStaff?: boolean;
  crmFullName?: string | null;
  existingDisplayName?: string | null;
  incomingVerifiedName?: string | null;
  incomingPushName?: string | null;
  fallbackLabel?: string | null;
  digitsHint?: string | null;
}): string {
  const {
    manualLockedName,
    nameLockedByStaff,
    crmFullName,
    existingDisplayName,
    incomingVerifiedName,
    incomingPushName,
    fallbackLabel,
    digitsHint,
  } = params;

  if (isMeaningfulHumanContactName(manualLockedName, digitsHint)) {
    return String(manualLockedName).trim();
  }
  if (nameLockedByStaff && isMeaningfulHumanContactName(existingDisplayName, digitsHint)) {
    return String(existingDisplayName).trim();
  }
  if (isMeaningfulHumanContactName(crmFullName, digitsHint)) {
    return String(crmFullName).trim();
  }
  if (isMeaningfulHumanContactName(incomingVerifiedName, digitsHint)) {
    return String(incomingVerifiedName).trim();
  }
  if (isMeaningfulHumanContactName(existingDisplayName, digitsHint)) {
    if (!isMeaningfulHumanContactName(incomingPushName, digitsHint)) {
      return String(existingDisplayName).trim();
    }
    const existingWords = String(existingDisplayName).trim().split(/\s+/).length;
    const incomingWords = String(incomingPushName).trim().split(/\s+/).length;
    if (existingWords >= 2 && incomingWords < 2) {
      return String(existingDisplayName).trim();
    }
  }
  if (isMeaningfulHumanContactName(incomingPushName, digitsHint)) {
    return String(incomingPushName).trim();
  }
  if (existingDisplayName && String(existingDisplayName).trim()) {
    return String(existingDisplayName).trim();
  }
  return String(fallbackLabel || "Contato").trim();
}

function extensionFromImageMime(mime: string): string {
  const clean = mime.toLowerCase();
  if (clean.includes("webp")) return "webp";
  if (clean.includes("png")) return "png";
  if (clean.includes("gif")) return "gif";
  return "jpg";
}

/**
 * Baixa foto externa (WhatsApp `pps.whatsapp.net` / Instagram CDN) com proteção anti-SSRF
 * e salva de forma permanente no bucket público `avatars`, evitando expiração de URLs temporárias.
 */
export async function persistRemoteAvatarToStorage(
  db: any,
  params: {
    storeId: string;
    identityKey: string;
    remoteUrl: string | null | undefined;
  },
): Promise<string | null> {
  const { storeId, identityKey, remoteUrl } = params;
  if (!remoteUrl || typeof remoteUrl !== "string") return null;
  const trimmed = remoteUrl.trim();
  if (isPermanentStorageAvatarUrl(trimmed)) return trimmed;
  if (!isSafeExternalHttpsUrl(trimmed)) return null;

  try {
    const res = await fetch(trimmed, {
      method: "GET",
      headers: { Accept: "image/*" },
      signal: AbortSignal.timeout(5500),
    }).catch(() => null);

    if (!res || !res.ok) return null;
    const contentType = String(res.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength < 64 || ab.byteLength > MAX_AVATAR_BYTES) return null;

    if (!db?.storage || typeof db.storage.from !== "function") {
      return trimmed;
    }

    const bucketApi = db.storage.from(AVATAR_BUCKET);
    if (!bucketApi || typeof bucketApi.upload !== "function") {
      return trimmed;
    }

    const ext = extensionFromImageMime(contentType);
    const keyHash = createHash("sha256").update(`${storeId}:${identityKey}`).digest("hex").slice(0, 28);
    const safeStore = String(storeId).replace(/[^a-zA-Z0-9_-]/g, "");
    const storagePath = `store-contacts/${safeStore}/${keyHash}.${ext}`;

    const { error: uploadError } = await bucketApi.upload(storagePath, new Uint8Array(ab), {
      contentType,
      upsert: true,
      cacheControl: "604800",
    });

    if (uploadError) {
      return trimmed;
    }

    if (typeof bucketApi.getPublicUrl === "function") {
      const pub = bucketApi.getPublicUrl(storagePath);
      const publicUrl = pub?.data?.publicUrl;
      if (typeof publicUrl === "string" && publicUrl.startsWith("http")) {
        return publicUrl;
      }
    }

    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Consulta Evolution API v2 para resolver foto de perfil + telefone real de contatos `@lid`.
 */
export async function fetchEvolutionContactProfileAndLidPhone(params: {
  baseUrl: string;
  apiKey: string;
  externalName: string;
  jidOrPhone: string;
  needLidPhone?: boolean;
}): Promise<{
  avatarUrl: string | null;
  resolvedPhoneE164: string | null;
  resolvedName: string | null;
  verifiedName: string | null;
}> {
  const { baseUrl, apiKey, externalName, jidOrPhone, needLidPhone = false } = params;
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  const cleanTarget = String(jidOrPhone || "").trim();
  if (!cleanBase || !apiKey || !externalName || !cleanTarget) {
    return { avatarUrl: null, resolvedPhoneE164: null, resolvedName: null, verifiedName: null };
  }

  let avatarUrl: string | null = null;
  let resolvedPhoneE164: string | null = null;
  let resolvedName: string | null = null;
  let verifiedName: string | null = null;

  const numberParam = cleanTarget.includes("@")
    ? cleanTarget
    : cleanTarget.replace(/\D/g, "");

  const tasks: Array<Promise<void>> = [
    (async () => {
      const picRes = await fetch(
        `${cleanBase}/chat/fetchProfilePictureUrl/${encodeURIComponent(externalName)}`,
        {
          method: "POST",
          headers: { apikey: apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ number: numberParam }),
          signal: AbortSignal.timeout(4000),
        },
      ).catch(() => null);
      if (picRes && picRes.ok) {
        const picJson = (await picRes.json().catch(() => ({}))) as Record<string, unknown>;
        const candidate = firstString(picJson.profilePictureUrl, picJson.profilePicUrl, picJson.picture);
        if (candidate && candidate.startsWith("http")) {
          avatarUrl = candidate;
        }
      }
    })(),
  ];

  if (needLidPhone || cleanTarget.endsWith("@lid")) {
    tasks.push(
      (async () => {
        const contactsRes = await fetch(
          `${cleanBase}/chat/findContacts/${encodeURIComponent(externalName)}`,
          {
            method: "POST",
            headers: { apikey: apiKey, "Content-Type": "application/json" },
            body: JSON.stringify({ where: { id: cleanTarget } }),
            signal: AbortSignal.timeout(4000),
          },
        ).catch(() => null);
        if (!contactsRes || !contactsRes.ok) return;
        const rawJson = (await contactsRes.json().catch(() => [])) as any;
        const rows = Array.isArray(rawJson)
          ? rawJson
          : Array.isArray(rawJson?.data)
            ? rawJson.data
            : Array.isArray(rawJson?.contacts)
              ? rawJson.contacts
              : [];
        const match = rows[0];
        if (!match || typeof match !== "object") return;

        const rawPn = firstString(match.phoneNumber, match.pn, match.remoteJidAlt);
        if (rawPn && !isSyntheticMetaLid(rawPn, String(rawPn).replace(/\D/g, ""))) {
          resolvedPhoneE164 = canonicalizeWhatsAppPhoneE164(rawPn);
        }
        const candPic = firstString(match.profilePicUrl, match.profilePictureUrl, match.pictureUrl);
        if (!avatarUrl && candPic && candPic.startsWith("http")) {
          avatarUrl = candPic;
        }
        verifiedName = firstString(match.verifiedName) || null;
        const candName = firstString(match.pushName, match.name, match.verifiedName);
        if (isMeaningfulHumanContactName(candName)) {
          resolvedName = candName!;
        }
      })(),
    );
  }

  await Promise.allSettled(tasks);
  return { avatarUrl, resolvedPhoneE164, resolvedName, verifiedName };
}

/**
 * Persiste a foto do contato no Supabase Storage e propaga para:
 * - `whatsapp_contact_identities`
 * - `chat_threads.metadata.avatar_url`
 * - `customers_crm.avatar_url`
 * - `leads_crm.custom_fields.avatar_url`
 */
export async function syncContactAvatarAndPropagate(params: {
  db: any;
  storeId: string;
  identityId?: string | null;
  threadId?: string | null;
  crmCustomerId?: string | null;
  leadId?: string | null;
  phone?: string | null;
  identityKey: string;
  existingAvatarUrl?: string | null;
  existingAvatarSyncedAt?: string | null;
  remoteAvatarUrl?: string | null;
  evolutionGateway?: { baseUrl: string; apiKey: string; externalName: string } | null;
  jidOrPhoneForFetch?: string | null;
  forceRefresh?: boolean;
}): Promise<string | null> {
  const {
    db,
    storeId,
    identityId,
    threadId,
    crmCustomerId,
    leadId,
    phone,
    identityKey,
    existingAvatarUrl,
    existingAvatarSyncedAt,
    remoteAvatarUrl,
    evolutionGateway,
    jidOrPhoneForFetch,
    forceRefresh = false,
  } = params;

  const syncedAtMs = existingAvatarSyncedAt ? Date.parse(existingAvatarSyncedAt) || 0 : 0;
  const isFreshPermanent =
    !forceRefresh &&
    Boolean(existingAvatarUrl) &&
    isPermanentStorageAvatarUrl(existingAvatarUrl) &&
    syncedAtMs > 0 &&
    Date.now() - syncedAtMs < AVATAR_REFRESH_TTL_MS;

  if (isFreshPermanent) {
    return existingAvatarUrl!;
  }

  let candidateRemoteUrl = remoteAvatarUrl || null;
  if (!candidateRemoteUrl && evolutionGateway && jidOrPhoneForFetch) {
    const fetched = await fetchEvolutionContactProfileAndLidPhone({
      baseUrl: evolutionGateway.baseUrl,
      apiKey: evolutionGateway.apiKey,
      externalName: evolutionGateway.externalName,
      jidOrPhone: jidOrPhoneForFetch,
      needLidPhone: false,
    });
    candidateRemoteUrl = fetched.avatarUrl;
  }

  if (!candidateRemoteUrl) {
    return isPermanentStorageAvatarUrl(existingAvatarUrl) ? existingAvatarUrl! : null;
  }

  const permanentUrl =
    (await persistRemoteAvatarToStorage(db, {
      storeId,
      identityKey,
      remoteUrl: candidateRemoteUrl,
    })) || (isSafeExternalHttpsUrl(candidateRemoteUrl) ? candidateRemoteUrl : null);

  if (!permanentUrl) return null;

  const nowIso = new Date().toISOString();
  const updates: Array<PromiseLike<unknown>> = [];

  if (identityId) {
    updates.push(
      Promise.resolve(
        db
          .from("whatsapp_contact_identities")
          .update({
            avatar_url: permanentUrl,
            avatar_synced_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", identityId)
          .eq("store_id", storeId),
      ).catch(() => null),
    );
  }

  if (threadId) {
    updates.push(
      (async () => {
        const { data: th } = await db
          .from("chat_threads")
          .select("id, metadata, lead_id, crm_customer_id")
          .eq("id", threadId)
          .eq("store_id", storeId)
          .maybeSingle();
        if (!th) return;
        const meta = (th.metadata && typeof th.metadata === "object" ? th.metadata : {}) as Record<string, any>;
        if (meta.customer_profile_override?.avatar_url) return;
        await db
          .from("chat_threads")
          .update({
            metadata: {
              ...meta,
              avatar_url: permanentUrl,
              avatar_synced_at: nowIso,
            },
          })
          .eq("id", threadId)
          .eq("store_id", storeId);
      })().catch(() => null),
    );
  }

  const phoneVariants = phone ? buildBrazilPhoneVariants(phone) : [];
  if (crmCustomerId || phoneVariants.length > 0) {
    updates.push(
      (async () => {
        let q = db
          .from("customers_crm")
          .select("id, avatar_url")
          .eq("store_id", storeId);
        q = crmCustomerId
          ? q.eq("id", crmCustomerId)
          : q.or(phoneVariants.map((v) => `phone.eq.${v}`).join(","));
        const { data: cust } = await q.limit(1).maybeSingle();
        if (!cust?.id) return;
        if (!cust.avatar_url || isEphemeralProviderAvatarUrl(cust.avatar_url) || forceRefresh) {
          await db
            .from("customers_crm")
            .update({ avatar_url: permanentUrl, updated_at: nowIso })
            .eq("id", cust.id)
            .eq("store_id", storeId);
        }
      })().catch(() => null),
    );
  }

  if (leadId || phoneVariants.length > 0) {
    updates.push(
      (async () => {
        let lq = db
          .from("leads_crm")
          .select("id, custom_fields")
          .eq("store_id", storeId);
        lq = leadId
          ? lq.eq("id", leadId)
          : lq.or(phoneVariants.map((v) => `phone.eq.${v}`).join(","));
        const { data: leadRow } = await lq.order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (!leadRow?.id) return;
        const cf = (leadRow.custom_fields && typeof leadRow.custom_fields === "object" ? leadRow.custom_fields : {}) as Record<string, any>;
        if (!cf.avatar_url || isEphemeralProviderAvatarUrl(cf.avatar_url) || forceRefresh) {
          await db
            .from("leads_crm")
            .update({
              custom_fields: { ...cf, avatar_url: permanentUrl },
              updated_at: nowIso,
            })
            .eq("id", leadRow.id)
            .eq("store_id", storeId);
        }
      })().catch(() => null),
    );
  }

  await Promise.allSettled(updates);
  return permanentUrl;
}

export interface ParsedVCardContact {
  displayName: string;
  phones: string[];
  vcard?: string | null;
}

export function parseSingleVCard(vcardRaw: string | null | undefined, fallbackName?: string | null): ParsedVCardContact | null {
  if (!vcardRaw || typeof vcardRaw !== "string") return null;
  const fnMatch = vcardRaw.match(/^FN[;:](.+)$/im);
  const rawFn = fnMatch?.[1]?.replace(/^[^:]*:/, "").trim() || "";
  const displayName = rawFn || String(fallbackName || "Contato Compartilhado").trim();

  const phonesSet = new Set<string>();
  const waidMatches = vcardRaw.matchAll(/waid=(\d{7,15})/gi);
  for (const m of waidMatches) {
    const norm = canonicalizeWhatsAppPhoneE164(m[1]) || `+${m[1]}`;
    phonesSet.add(norm);
  }
  const telMatches = vcardRaw.matchAll(/^TEL[^:]*:([^\r\n]+)$/gim);
  for (const m of telMatches) {
    const digits = String(m[1] || "").replace(/\D/g, "");
    if (digits.length >= 7) {
      const norm = canonicalizeWhatsAppPhoneE164(digits) || `+${digits}`;
      phonesSet.add(norm);
    }
  }

  return {
    displayName,
    phones: Array.from(phonesSet),
    vcard: vcardRaw.slice(0, 4000),
  };
}

export function extractStructuredVCardContacts(unwrappedMessage: Record<string, any>): ParsedVCardContact[] {
  if (!unwrappedMessage || typeof unwrappedMessage !== "object") return [];
  const results: ParsedVCardContact[] = [];

  if (unwrappedMessage.contactMessage && typeof unwrappedMessage.contactMessage === "object") {
    const cm = unwrappedMessage.contactMessage as Record<string, any>;
    const parsed = parseSingleVCard(cm.vcard, cm.displayName);
    if (parsed) results.push(parsed);
  }

  const multi = unwrappedMessage.contactsArrayMessage?.contacts;
  if (Array.isArray(multi)) {
    for (const c of multi.slice(0, 10)) {
      const parsed = parseSingleVCard(c?.vcard, c?.displayName);
      if (parsed) results.push(parsed);
    }
  }

  if (Array.isArray(unwrappedMessage.contacts)) {
    for (const c of unwrappedMessage.contacts.slice(0, 10)) {
      const name = firstString(c?.name?.formatted_name, c?.name?.first_name) || "Contato Compartilhado";
      const phones = Array.isArray(c?.phones)
        ? c.phones
            .map((p: any) => canonicalizeWhatsAppPhoneE164(String(p?.wa_id || p?.phone || "")) || null)
            .filter((v: string | null): v is string => Boolean(v))
        : [];
      results.push({ displayName: name, phones });
    }
  }

  return results;
}

export interface StructuredLocationPayload {
  latitude: number;
  longitude: number;
  name: string | null;
  address: string | null;
  mapsUrl: string;
  isLive: boolean;
}

export function extractStructuredLocation(unwrappedMessage: Record<string, any>): StructuredLocationPayload | null {
  if (!unwrappedMessage || typeof unwrappedMessage !== "object") return null;
  const loc =
    unwrappedMessage.locationMessage ||
    unwrappedMessage.liveLocationMessage ||
    unwrappedMessage.location ||
    null;
  if (!loc || typeof loc !== "object") return null;

  const lat = Number(loc.degreesLatitude ?? loc.latitude);
  const lng = Number(loc.degreesLongitude ?? loc.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const name = firstString(loc.name, loc.caption) || null;
  const address = firstString(loc.address, loc.url) || null;
  return {
    latitude: lat,
    longitude: lng,
    name,
    address,
    mapsUrl: `https://maps.google.com/?q=${lat},${lng}`,
    isLive: Boolean(unwrappedMessage.liveLocationMessage),
  };
}

export interface QuotedMessageContext {
  quotedMessageId: string;
  quotedParticipant: string | null;
  quotedText: string | null;
}

export function extractQuotedMessageContext(unwrappedMessage: Record<string, any>): QuotedMessageContext | null {
  if (!unwrappedMessage || typeof unwrappedMessage !== "object") return null;
  const candidates = [
    unwrappedMessage.extendedTextMessage?.contextInfo,
    unwrappedMessage.imageMessage?.contextInfo,
    unwrappedMessage.videoMessage?.contextInfo,
    unwrappedMessage.audioMessage?.contextInfo,
    unwrappedMessage.documentMessage?.contextInfo,
    unwrappedMessage.stickerMessage?.contextInfo,
    unwrappedMessage.buttonsResponseMessage?.contextInfo,
    unwrappedMessage.listResponseMessage?.contextInfo,
    unwrappedMessage.contextInfo,
    unwrappedMessage.context,
  ];
  const ctx = candidates.find((c) => c && typeof c === "object" && (c.stanzaId || c.id || c.message_id));
  if (!ctx) return null;

  const quotedMessageId = String(ctx.stanzaId || ctx.id || ctx.message_id || "").trim();
  if (!quotedMessageId) return null;

  const qm = (ctx.quotedMessage && typeof ctx.quotedMessage === "object" ? ctx.quotedMessage : {}) as Record<string, any>;
  const quotedText =
    firstString(
      qm.conversation,
      qm.extendedTextMessage?.text,
      qm.imageMessage?.caption,
      qm.videoMessage?.caption,
      qm.documentMessage?.caption,
      qm.audioMessage ? "[Áudio]" : null,
      qm.imageMessage ? "[Imagem]" : null,
      qm.documentMessage ? "[Documento]" : null,
    ) || null;

  return {
    quotedMessageId,
    quotedParticipant: firstString(ctx.participant, ctx.from) || null,
    quotedText: quotedText ? quotedText.slice(0, 300) : null,
  };
}

export interface NormalizedReactionEvent {
  targetExternalMessageId: string;
  emoji: string;
  fromMe: boolean;
  senderJid: string | null;
  occurredAt: string;
}

export function extractReactionEvent(item: Record<string, any>, unwrappedMessage: Record<string, any>): NormalizedReactionEvent | null {
  const rx = unwrappedMessage?.reactionMessage || item?.reaction || null;
  if (!rx || typeof rx !== "object") return null;
  const targetId = firstString(rx.key?.id, rx.message_id);
  if (!targetId) return null;
  const emoji = typeof rx.text === "string" ? rx.text : typeof rx.emoji === "string" ? rx.emoji : "";
  const ts = Number(rx.senderTimestampMs || item?.messageTimestamp || Date.now());
  const occurredAt = new Date(ts < 2_000_000_000 ? ts * 1000 : ts).toISOString();
  return {
    targetExternalMessageId: targetId,
    emoji,
    fromMe: Boolean(item?.key?.fromMe ?? rx.key?.fromMe),
    senderJid: firstString(item?.key?.participant, item?.key?.remoteJid, item?.from) || null,
    occurredAt,
  };
}

export interface NormalizedEditedMessageEvent {
  targetExternalMessageId: string;
  editedText: string;
  editedAt: string;
}

export interface OmnichannelReactionPill {
  actor: string;
  emoji: string;
  from_me?: boolean;
  at: string;
}

/**
 * Unifica reações no formato canônico Array<{ actor, emoji, from_me, at }>,
 * convertendo mapas legados ({ [actor]: { emoji, from_me, at } }) sem perda.
 */
export function mergeOmnichannelReactionArray(
  existingReactions: unknown,
  input: {
    actor: string;
    emoji: string;
    fromMe?: boolean;
    at: string;
  },
): OmnichannelReactionPill[] {
  const actorKey = String(input.actor || "customer").trim() || "customer";
  const normalized: OmnichannelReactionPill[] = Array.isArray(existingReactions)
    ? (existingReactions as Array<Record<string, any>>)
        .filter((r) => r && typeof r === "object" && String(r.emoji || "").trim())
        .map((r) => ({
          actor: String(r.actor || "customer"),
          emoji: String(r.emoji || "").trim(),
          ...(typeof r.from_me === "boolean" ? { from_me: r.from_me } : {}),
          at: String(r.at || input.at),
        }))
    : existingReactions && typeof existingReactions === "object"
      ? Object.entries(existingReactions as Record<string, any>)
          .filter(([, v]) => Boolean(typeof v === "object" ? v?.emoji : v))
          .map(([k, v]) => ({
            actor: String((typeof v === "object" && v?.actor) || k),
            emoji: String(typeof v === "object" ? v?.emoji || "" : v || "").trim(),
            ...(typeof v === "object" && typeof v?.from_me === "boolean" ? { from_me: v.from_me } : {}),
            at: typeof v === "object" && v?.at ? String(v.at) : input.at,
          }))
      : [];

  const next = normalized.filter((r) => r.actor !== actorKey);
  const cleanEmoji = String(input.emoji || "").trim();
  if (cleanEmoji) {
    next.push({
      actor: actorKey,
      emoji: cleanEmoji,
      ...(typeof input.fromMe === "boolean" ? { from_me: input.fromMe } : {}),
      at: input.at,
    });
  }
  return next;
}

export function extractEditedMessageEvent(item: Record<string, any>, unwrappedMessage: Record<string, any>): NormalizedEditedMessageEvent | null {
  const editedContainer = unwrappedMessage?.editedMessage || item?.editedMessage || null;
  const proto =
    editedContainer?.message?.protocolMessage ||
    unwrappedMessage?.protocolMessage ||
    item?.message?.protocolMessage ||
    null;

  const isEditProto =
    Boolean(editedContainer) ||
    Boolean(proto && (proto.type === 14 || proto.type === "MESSAGE_EDIT" || String(proto.type).toUpperCase() === "MESSAGE_EDIT"));

  if (!isEditProto) return null;

  const targetId = firstString(
    proto?.key?.id,
    editedContainer?.key?.id,
    editedContainer?.stanzaId,
  );
  const innerEdited = proto?.editedMessage || editedContainer?.message || editedContainer || {};
  const editedText = firstString(
    innerEdited?.conversation,
    innerEdited?.extendedTextMessage?.text,
    innerEdited?.imageMessage?.caption,
    innerEdited?.videoMessage?.caption,
    innerEdited?.documentMessage?.caption,
  );

  if (!targetId || !editedText) return null;
  const ts = Number(proto?.timestampMs || item?.messageTimestamp || Date.now());
  const editedAt = new Date(ts < 2_000_000_000 ? ts * 1000 : ts).toISOString();
  return {
    targetExternalMessageId: targetId,
    editedText: editedText.trim(),
    editedAt,
  };
}
