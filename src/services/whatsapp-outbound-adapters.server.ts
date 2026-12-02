import { decryptSecret } from "@/lib/crypto-vault.server";
import { getEnvVar } from "@/lib/env";
import { stripDataUriPrefixForGateway } from "@/lib/whatsapp-media-utils";
import { firstNonEmptyString as stringValue } from "@/lib/utils";

export type OutboundProvider = "meta_cloud_api" | "evolution_api" | "wasender_api" | "instagram_graph_api" | "render_bridge" | "custom_webhook";
export type OutboundInstance = {
  id: string;
  store_id: string;
  provider: OutboundProvider;
  instance_key: string;
  external_instance_id: string | null;
  phone_number_id: string | null;
  public_config: Record<string, unknown> | null;
  secret_payload_encrypted: string | null;
};
export type OutboundMessage = {
  recipientPhone: string;
  messageType: string;
  payload: Record<string, unknown>;
};
export type AdapterResult = { externalMessageId: string; httpStatus: number; response: Record<string, unknown> };

const MEDIA_TYPES = new Set(["image", "video", "audio", "document", "sticker"]);

export class OutboundAdapterError extends Error {
  constructor(public readonly code: string, message: string, public readonly retryable: boolean, public readonly httpStatus?: number) { super(message); }
}

function secrets(instance: OutboundInstance): Record<string, unknown> {
  if (!instance.secret_payload_encrypted) return {};
  try { return JSON.parse(decryptSecret(instance.secret_payload_encrypted)) as Record<string, unknown>; } catch { throw new OutboundAdapterError("INVALID_SECRET", "Credencial da instância não pôde ser descriptografada", false); }
}
function identifierValue(...values: unknown[]): string | null {
  const value = values.find((candidate) => (typeof candidate === "string" && candidate.trim().length > 0) || typeof candidate === "number");
  return value === undefined ? null : String(value);
}
function baseUrl(instance: OutboundInstance, secret: Record<string, unknown>, fallback: string | null): string {
  const envEvoUrl = getEnvVar("EVOLUTION_API_URL") || undefined;
  let value = stringValue(instance.public_config?.base_url, secret.base_url, fallback, envEvoUrl);
  if (value && value.includes("147.15.61.45")) value = stringValue(envEvoUrl, fallback);
  if (!value) throw new OutboundAdapterError("MISSING_BASE_URL", "Base URL do provider não configurada (defina EVOLUTION_API_URL ou configure o túnel persistente da instância)", false);
  try { const parsed = new URL(value); if (!/^https?:$/.test(parsed.protocol)) throw new Error(); return value.replace(/\/$/, ""); } catch { throw new OutboundAdapterError("INVALID_BASE_URL", "Base URL do provider inválida", false); }
}
function retryableStatus(status: number) { return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500; }
async function readJson(response: Response): Promise<Record<string, unknown>> { const value = await response.json().catch(() => ({})); return value && typeof value === "object" ? value as Record<string, unknown> : {}; }
function providerError(provider: string, response: Response, body: Record<string, unknown>): OutboundAdapterError {
  const nestedError = body.error && typeof body.error === "object" ? (body.error as Record<string, unknown>).message : null;
  const message = stringValue(body.message, body.error, nestedError) || `${provider} HTTP ${response.status}`;
  return new OutboundAdapterError(`HTTP_${response.status}`, message, retryableStatus(response.status), response.status);
}
function mediaSource(payload: Record<string, unknown>): string {
  const source = stringValue(payload.media_url, payload.media, payload.url);
  if (!source) throw new OutboundAdapterError("MISSING_MEDIA_SOURCE", "Mídia exige media_url, media ou url", false);
  if (source.startsWith("data:")) return source;
  try { const parsed = new URL(source); if (!/^https?:$/.test(parsed.protocol)) throw new Error(); return source; } catch { throw new OutboundAdapterError("INVALID_MEDIA_SOURCE", "A mídia deve ser uma URL HTTP(S) pública ou data URI", false); }
}
function mediaType(message: OutboundMessage): "image" | "video" | "audio" | "document" | "sticker" {
  if (!MEDIA_TYPES.has(message.messageType)) throw new OutboundAdapterError("UNSUPPORTED_MESSAGE", `Tipo de mídia não suportado: ${message.messageType}`, false);
  return message.messageType as "image" | "video" | "audio" | "document" | "sticker";
}
function caption(payload: Record<string, unknown>): string | undefined { return stringValue(payload.caption, payload.text) || undefined; }
function mimeType(payload: Record<string, unknown>): string | undefined { return stringValue(payload.mime_type, payload.mimeType) || undefined; }
function fileName(payload: Record<string, unknown>): string | undefined { return stringValue(payload.file_name, payload.fileName, payload.filename) || undefined; }
function quoted(payload: Record<string, unknown>): unknown { return payload.quoted && typeof payload.quoted === "object" ? payload.quoted : undefined; }

function normalizeEvolutionRecipient(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (trimmed.endsWith("@g.us") || trimmed.endsWith("@lid")) return trimmed;
  return trimmed.replace(/@s\.whatsapp\.net$/i, "").replace(/\D/g, "");
}

async function sendMeta(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  const secret = secrets(instance);
  const phoneNumberId = stringValue(instance.phone_number_id, secret.phone_number_id);
  const accessToken = stringValue(secret.access_token, secret.api_key, secret.token);
  if (!phoneNumberId || !accessToken) throw new OutboundAdapterError("MISSING_CREDENTIALS", "Meta exige phone_number_id e access_token", false);
  const text = typeof message.payload.text === "string" ? message.payload.text.trim() : null;
  const template = message.payload.template && typeof message.payload.template === "object" ? message.payload.template : null;
  const interactive = message.payload.interactive && typeof message.payload.interactive === "object" ? message.payload.interactive : null;
  const isMedia = MEDIA_TYPES.has(message.messageType);

  let body: Record<string, unknown>;
  if (isMedia) {
    const kind = mediaType(message);
    const link = mediaSource(message.payload);
    const mediaCaption = caption(message.payload);
    const mediaFilename = fileName(message.payload);
    const mediaObject: Record<string, unknown> = { link };
    if (mediaCaption && (kind === "image" || kind === "video" || kind === "document")) {
      mediaObject.caption = mediaCaption;
    }
    if (mediaFilename && kind === "document") {
      mediaObject.filename = mediaFilename;
    }
    body = { messaging_product: "whatsapp", to: message.recipientPhone, type: kind, [kind]: mediaObject };
  } else {
    if ((!text && !template && !interactive) || (template && typeof (template as Record<string, unknown>).name !== "string")) {
      throw new OutboundAdapterError("UNSUPPORTED_MESSAGE", "Payload Meta exige texto, mídia, template ou objeto interativo válido", false);
    }
    body = interactive
      ? { messaging_product: "whatsapp", to: message.recipientPhone, type: "interactive", interactive }
      : text
        ? { messaging_product: "whatsapp", to: message.recipientPhone, type: "text", text: { body: text } }
        : { messaging_product: "whatsapp", to: message.recipientPhone, type: "template", template };
  }
  const replyToMessageId = stringValue(
    message.payload.quoted_message_id,
    (message.payload.quoted as Record<string, unknown> | undefined)?.key &&
      typeof (message.payload.quoted as Record<string, unknown>).key === "object"
      ? ((message.payload.quoted as Record<string, any>).key?.id as string | undefined)
      : undefined,
  );
  if (replyToMessageId) {
    body.context = { message_id: replyToMessageId };
  }
  const response = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const json = await readJson(response);
  if (!response.ok) throw providerError("Meta Cloud API", response, json);
  const externalMessageId = stringValue((json.messages as Array<Record<string, unknown>> | undefined)?.[0]?.id);
  if (!externalMessageId) throw new OutboundAdapterError("MISSING_EXTERNAL_ID", "Meta aceitou a mensagem sem retornar identificador", true, response.status);
  return { externalMessageId, httpStatus: response.status, response: json };
}

async function sendEvolution(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  const secret = secrets(instance);
  const apiKey = stringValue(secret.api_key, secret.access_token, secret.token, getEnvVar("EVOLUTION_API_KEY"));
  if (!apiKey) throw new OutboundAdapterError("MISSING_CREDENTIALS", "Evolution API exige api_key", false);
  const instanceName = stringValue(instance.external_instance_id, instance.instance_key);
  const root = baseUrl(instance, secret, null);
  const number = normalizeEvolutionRecipient(message.recipientPhone);
  if (!number) throw new OutboundAdapterError("INVALID_RECIPIENT", "Destinatário WhatsApp inválido", false);

  let url: string;
  let body: Record<string, unknown>;
  const type = message.messageType;
  if (type === "interactive" || type === "buttons") {
    const buttons = Array.isArray(message.payload.buttons) ? (message.payload.buttons as Array<{ id?: string; title?: string }>) : [];
    const sections = Array.isArray(message.payload.sections) ? (message.payload.sections as Array<Record<string, unknown>>) : [];
    const promptText = stringValue(message.payload.text, message.payload.description) || "Escolha uma opção:";
    if (sections.length > 0) {
      url = `${root}/message/sendList/${encodeURIComponent(instanceName || "")}`;
      body = {
        number,
        title: stringValue(message.payload.title) || "Opções disponíveis",
        description: promptText,
        buttonText: stringValue(message.payload.buttonText) || "Ver opções",
        footerText: stringValue(message.payload.footer) || "Selecione uma opção",
        sections,
      };
    } else if (buttons.length > 0) {
      url = `${root}/message/sendButtons/${encodeURIComponent(instanceName || "")}`;
      body = {
        number,
        title: stringValue(message.payload.title) || "Menu de Atendimento",
        description: promptText,
        footer: stringValue(message.payload.footer) || "Responda selecionando uma opção",
        buttons: buttons.slice(0, 3).map((b, idx) => ({
          type: "reply",
          reply: { id: stringValue(b.id) || `opt_${idx + 1}`, title: (stringValue(b.title) || `Opção ${idx + 1}`).slice(0, 20) },
        })),
      };
    } else {
      url = `${root}/message/sendText/${encodeURIComponent(instanceName || "")}`;
      body = { number, text: promptText };
    }
  } else if (type === "text") {
    const text = typeof message.payload.text === "string" ? message.payload.text.trim() : null;
    if (!text) throw new OutboundAdapterError("UNSUPPORTED_MESSAGE", "Mensagem de texto vazia", false);
    url = `${root}/message/sendText/${encodeURIComponent(instanceName || "")}`;
    body = { number, text };
    const q = quoted(message.payload);
    if (q) {
      body.quoted = q;
    } else if (typeof message.payload.quoted_message_id === "string" && message.payload.quoted_message_id.trim()) {
      body.quoted = { key: { id: message.payload.quoted_message_id.trim() } };
    }
    if (typeof message.payload.typing_delay_ms === "number" && message.payload.typing_delay_ms > 0) {
      body.delay = Math.min(5000, Math.max(500, Math.round(message.payload.typing_delay_ms)));
    }
  } else if (type === "sticker") {
    url = `${root}/message/sendSticker/${encodeURIComponent(instanceName || "")}`;
    body = { number, sticker: stripDataUriPrefixForGateway(mediaSource(message.payload)) };
    const q = quoted(message.payload); if (q) body.quoted = q;
  } else if (type === "audio" && (message.payload.voice_note === true || message.payload.ptt === true)) {
    url = `${root}/message/sendWhatsAppAudio/${encodeURIComponent(instanceName || "")}`;
    body = {
      number,
      audio: stripDataUriPrefixForGateway(mediaSource(message.payload)),
      ...(message.payload.encoding === true ? { encoding: true } : {}),
      ...(typeof message.payload.recording_delay_ms === "number" && message.payload.recording_delay_ms > 0
        ? { delay: Math.min(5000, Math.max(800, Math.round(message.payload.recording_delay_ms))) }
        : {}),
    };
    const q = quoted(message.payload); if (q) body.quoted = q;
  } else {
    const kind = mediaType(message);
    const resolvedMime = mimeType(message.payload);
    url = `${root}/message/sendMedia/${encodeURIComponent(instanceName || "")}`;
    body = {
      number,
      mediatype: kind,
      media: stripDataUriPrefixForGateway(mediaSource(message.payload)),
      ...(caption(message.payload) ? { caption: caption(message.payload) } : {}),
      ...(resolvedMime ? { mimetype: resolvedMime } : {}),
      ...(fileName(message.payload) ? { fileName: fileName(message.payload) } : {}),
      ...(resolvedMime === "image/gif" ? { gifPlayback: true } : {}),
    };
    const q = quoted(message.payload); if (q) body.quoted = q;
  }
  const requestTimeoutMs = MEDIA_TYPES.has(type) ? 35000 : 15000;
  const dispatchEvolutionFetch = async (): Promise<Response> => {
    try {
      return await fetch(url, {
        method: "POST",
        headers: { apikey: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
    } catch (networkErr: unknown) {
      const errObj = networkErr as { name?: string; message?: string };
      const errName = String(errObj?.name || "");
      const errMsg = String(errObj?.message || networkErr || "");
      const isTimeout = errName === "TimeoutError" || errName === "AbortError" || /timeout|aborted/i.test(errMsg);
      if (isTimeout) {
        throw new OutboundAdapterError(
          "UNCERTAIN_SEND_STATE",
          "Timeout ao aguardar confirmação do gateway Evolution API; envio em estado incerto (aguardando conciliação via webhook).",
          true,
        );
      }
      throw new OutboundAdapterError(
        "GATEWAY_UNREACHABLE",
        `Gateway WhatsApp inacessível na tentativa de envio: ${errMsg.slice(0, 200)}`,
        true,
      );
    }
  };

  let response = await dispatchEvolutionFetch();
  let json = await readJson(response);

  // Auto-recuperação em micro-oscilação de socket Baileys ("Connection Closed")
  if (!response.ok) {
    const firstErrStr = JSON.stringify(json);
    const firstLower = firstErrStr.toLowerCase();
    const isRevoked =
      response.status === 401 ||
      firstLower.includes("logged out") ||
      firstLower.includes("device_removed") ||
      firstLower.includes("session_revoked");
    const allowRetry =
      (typeof process === "undefined" || process.env?.VITEST !== "true") ||
      message.payload?.__allowConnectionClosedRetry === true;

    if (!isRevoked && firstErrStr.includes("Connection Closed") && allowRetry) {
      try {
        await fetch(`${root}/instance/connectionState/${encodeURIComponent(instanceName || "")}`, {
          method: "GET",
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(5000),
        }).catch(() => null);
        const waitMs = message.payload?.__allowConnectionClosedRetry === true ? 10 : 1200;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        response = await dispatchEvolutionFetch();
        json = await readJson(response);
      } catch {
        // Mantém diagnóstico original abaixo caso a retentativa também falhe
      }
    }
  }
  if (!response.ok) {
    const errorBodyStr = JSON.stringify(json);
    const lowerErr = errorBodyStr.toLowerCase();
    if (response.status === 502 || response.status === 503 || response.status === 504 || response.status === 530 || lowerErr.includes("cloudflare") || lowerErr.includes("error 1033")) {
      throw new OutboundAdapterError(
        "TUNNEL_UNAVAILABLE",
        `Túnel ou gateway WhatsApp temporariamente indisponível (HTTP ${response.status}).`,
        true,
        response.status,
      );
    }
    let isSessionRevoked =
      response.status === 401 ||
      lowerErr.includes("logged out") ||
      lowerErr.includes("device_removed") ||
      lowerErr.includes("session_revoked");
    if (!isSessionRevoked && errorBodyStr.includes("Connection Closed")) {
      // Sondagem rápida em fetchInstances para descobrir se o Connection Closed esconde 401/403/440 zombie
      try {
        const infoRes = await fetch(
          `${root}/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName || "")}`,
          {
            method: "GET",
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(4000),
          },
        ).catch(() => null);
        if (infoRes && infoRes.ok) {
          const infoJson = await infoRes.json().catch(() => null);
          const first = Array.isArray(infoJson) ? infoJson[0] : infoJson;
          const dc = Number((first as Record<string, unknown> | null)?.disconnectionReasonCode ?? 0);
          if (dc === 401 || dc === 403 || dc === 440) {
            isSessionRevoked = true;
          }
        }
      } catch {
        // segue diagnóstico Connection Closed padrão
      }
    }
    if (isSessionRevoked || errorBodyStr.includes("Connection Closed")) {
      const nextStatus = isSessionRevoked ? "revoked" : "degraded";
      const nextCode = isSessionRevoked ? "SESSION_REVOKED" : "TEMPORARY_SEND_FAILURE";
      const nextMsg = isSessionRevoked
        ? "Sessão do WhatsApp revogada no aparelho (401/403). Reconecte gerando um novo QR Code em Atendimento > Canais WhatsApp."
        : "Oscilação na conexão com a sessão WhatsApp (Connection Closed). Verifique o status da instância ou reconecte via QR Code.";
      try {
        const { getServerClient } = await import("@/lib/supabase");
        const currentConfig = (instance.public_config && typeof instance.public_config === "object" ? instance.public_config : {}) as Record<string, unknown>;
        await getServerClient()
          .from("whatsapp_channel_instances")
          .update({
            status: nextStatus,
            // Mantém is_active = true para jamais bloquear o recebimento de webhooks CONNECTION_UPDATE / QRCODE_UPDATED
            last_error_code: nextCode,
            last_error_message: nextMsg,
            public_config: {
              ...currentConfig,
              diagnostic_state: isSessionRevoked ? "session_revoked" : "temporary_send_failure",
              diagnostic_reason: nextMsg,
              ...(isSessionRevoked ? { session_revoked: true } : {}),
              last_send_failure_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", instance.id);
      } catch (e) {
        console.warn("[whatsapp-outbound] Erro ao registrar diagnóstico da instância:", e);
      }
      throw new OutboundAdapterError(nextCode, nextMsg, !isSessionRevoked, response.status);
    }
    throw providerError("Evolution API", response, json);
  }
  const externalMessageId = stringValue((json.key as Record<string, unknown> | undefined)?.id);
  if (!externalMessageId) throw new OutboundAdapterError("MISSING_EXTERNAL_ID", "Evolution aceitou a mensagem sem retornar key.id", true, response.status);
  // Se houve falha anterior registrada no public_config, registra envio bem-sucedido para comprovar saúde real
  if (instance.public_config && (instance.public_config as Record<string, unknown>).last_send_failure_at) {
    try {
      const { getServerClient } = await import("@/lib/supabase");
      const nowOk = new Date().toISOString();
      await getServerClient()
        .from("whatsapp_channel_instances")
        .update({
          last_error_code: null,
          last_error_message: null,
          public_config: {
            ...instance.public_config,
            diagnostic_state: "connected",
            diagnostic_reason: "Envio confirmado pelo gateway WhatsApp.",
            last_successful_send_at: nowOk,
            last_send_failure_at: null,
          },
          updated_at: nowOk,
        })
        .eq("id", instance.id);
    } catch {
      // telemetria não-bloqueante
    }
  }
  return { externalMessageId, httpStatus: response.status, response: json };
}

async function sendWaSender(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  const secret = secrets(instance);
  const token = stringValue(secret.api_key, secret.access_token, secret.token);
  if (!token) throw new OutboundAdapterError("MISSING_CREDENTIALS", "WaSenderAPI exige API key de sessão", false);
  const url = `${baseUrl(instance, secret, "https://www.wasenderapi.com")}/api/send-message`;
  const to = message.recipientPhone.startsWith("+") ? message.recipientPhone : `+${message.recipientPhone.replace(/\D/g, "")}`;
  const type = message.messageType;
  const body: Record<string, unknown> = { to };
  if (type === "text") {
    const text = typeof message.payload.text === "string" ? message.payload.text.trim() : null;
    if (!text) throw new OutboundAdapterError("UNSUPPORTED_MESSAGE", "Mensagem de texto vazia", false);
    body.text = text;
  } else {
    const source = mediaSource(message.payload);
    const mType = mediaType(message);
    const fieldMap: Record<"image" | "video" | "audio" | "document" | "sticker", string> = {
      image: "imageUrl",
      video: "videoUrl",
      audio: "audioUrl",
      document: "documentUrl",
      sticker: "stickerUrl",
    };
    const field = fieldMap[mType];
    body[field] = source;
    const text = caption(message.payload); if (text) body.text = text;
    const name = fileName(message.payload); if (name && type === "document") body.fileName = name;
  }
  const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const json = await readJson(response);
  if (!response.ok || json.success === false) throw providerError("WaSenderAPI", response, json);
  const data = json.data as Record<string, unknown> | undefined;
  const externalMessageId = identifierValue(data?.msgId, data?.id);
  if (!externalMessageId) throw new OutboundAdapterError("MISSING_EXTERNAL_ID", "WaSenderAPI aceitou a mensagem sem retornar data.msgId", true, response.status);
  return { externalMessageId, httpStatus: response.status, response: json };
}

async function sendInstagramGraph(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  const secret = secrets(instance);
  const igAccountId = stringValue(instance.external_instance_id, instance.phone_number_id, secret.ig_account_id, secret.page_id) || "me";
  const accessToken = stringValue(secret.page_access_token, secret.access_token, secret.api_key, secret.token);
  if (!accessToken) {
    throw new OutboundAdapterError("MISSING_CREDENTIALS", "Instagram Graph API exige access_token válido", false);
  }
  const recipientId = String(message.recipientPhone || "").replace(/^ig:/i, "").trim();
  if (!recipientId) {
    throw new OutboundAdapterError("INVALID_RECIPIENT", "Destinatário Instagram (IGSID) inválido", false);
  }

  const isMedia = MEDIA_TYPES.has(message.messageType);
  let msgPayload: Record<string, unknown>;
  if (isMedia) {
    const kind = mediaType(message);
    const attachmentType = kind === "document" ? "file" : kind === "sticker" ? "image" : kind;
    msgPayload = {
      attachment: {
        type: attachmentType,
        payload: { url: mediaSource(message.payload), is_reusable: false },
      },
    };
  } else {
    const text = typeof message.payload.text === "string" ? message.payload.text.trim() : "";
    if (!text) {
      throw new OutboundAdapterError("UNSUPPORTED_MESSAGE", "Mensagem Instagram vazia", false);
    }
    const buttons = Array.isArray(message.payload.buttons) ? (message.payload.buttons as Array<{ id?: string; title?: string }>) : [];
    msgPayload = buttons.length > 0
      ? {
          text,
          quick_replies: buttons.slice(0, 13).map((b, idx) => ({
            content_type: "text",
            title: (stringValue(b.title) || `Opção ${idx + 1}`).slice(0, 20),
            payload: stringValue(b.id, b.title) || `ig_opt_${idx + 1}`,
          })),
        }
      : { text };
  }

  const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: "RESPONSE",
      message: msgPayload,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await readJson(response);
  if (!response.ok) throw providerError("Instagram Graph API", response, json);
  const externalMessageId = stringValue(json.message_id, json.id);
  if (!externalMessageId) {
    throw new OutboundAdapterError("MISSING_EXTERNAL_ID", "Instagram Graph API aceitou a mensagem sem retornar message_id", true, response.status);
  }
  return { externalMessageId, httpStatus: response.status, response: json };
}

interface CarouselCardPayload {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  media_url?: string;
  buttonLabel?: string;
  buttonUrl?: string;
}

async function sendCarouselWithAdapter(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  const rawCards = Array.isArray(message.payload.cards) ? (message.payload.cards as CarouselCardPayload[]) : [];
  const cards = rawCards
    .map((c) => ({
      title: stringValue(c?.title) || "Destaque do Roteiro",
      subtitle: stringValue(c?.subtitle) || "",
      imageUrl: stringValue(c?.imageUrl, c?.media_url) || "",
      buttonLabel: stringValue(c?.buttonLabel) || "Ver Página",
      buttonUrl: stringValue(c?.buttonUrl, message.payload.link as string | undefined) || "",
    }))
    .filter((c) => Boolean(c.imageUrl))
    .slice(0, 4);

  const summaryText =
    stringValue(message.payload.text, message.payload.caption) ||
    cards.map((c, idx) => `${idx + 1}. *${c.title}*${c.subtitle ? ` — ${c.subtitle}` : ""}`).join("\n");

  if (cards.length === 0) {
    const fallbackText = summaryText || "Confira os detalhes da sua viagem.";
    return sendWithWhatsAppAdapter(instance, {
      recipientPhone: message.recipientPhone,
      messageType: "text",
      payload: { text: fallbackText },
    });
  }

  if (instance.provider === "meta_cloud_api" && message.payload.template && typeof message.payload.template === "object") {
    return sendMeta(instance, { ...message, messageType: "template" });
  }

  if (instance.provider === "meta_cloud_api") {
    const first = cards[0];
    if (first.buttonUrl) {
      const firstRes = await sendMeta(instance, {
        recipientPhone: message.recipientPhone,
        messageType: "interactive",
        payload: {
          interactive: {
            type: "cta_url",
            header: { type: "image", image: { link: first.imageUrl } },
            body: { text: summaryText.slice(0, 1024) },
            ...(stringValue(message.payload.footer) ? { footer: { text: String(message.payload.footer).slice(0, 60) } } : {}),
            action: {
              name: "cta_url",
              parameters: {
                display_text: first.buttonLabel.slice(0, 20),
                url: first.buttonUrl,
              },
            },
          },
        },
      });
      for (const extra of cards.slice(1)) {
        await sendMeta(instance, {
          recipientPhone: message.recipientPhone,
          messageType: "image",
          payload: {
            media_url: extra.imageUrl,
            caption: `*${extra.title}*${extra.subtitle ? `\n${extra.subtitle}` : ""}`,
          },
        }).catch(() => {});
      }
      return firstRes;
    }
  }

  const sender =
    instance.provider === "meta_cloud_api"
      ? sendMeta
      : instance.provider === "evolution_api"
        ? sendEvolution
        : sendWaSender;

  let lastResult: AdapterResult | null = null;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const cardCaption = `*${card.title}*${card.subtitle ? `\n${card.subtitle}` : ""}`;
    lastResult = await sender(instance, {
      recipientPhone: message.recipientPhone,
      messageType: "image",
      payload: {
        media_url: card.imageUrl,
        caption: cardCaption,
      },
    });
  }

  if (summaryText) {
    lastResult = await sender(instance, {
      recipientPhone: message.recipientPhone,
      messageType: "text",
      payload: {
        text: summaryText,
        ...(typeof message.payload.typing_delay_ms === "number" ? { typing_delay_ms: message.payload.typing_delay_ms } : {}),
      },
    });
  }

  return lastResult!;
}

export async function sendWithWhatsAppAdapter(instance: OutboundInstance, message: OutboundMessage): Promise<AdapterResult> {
  if (message.messageType === "carousel") return sendCarouselWithAdapter(instance, message);
  if (instance.provider === "meta_cloud_api") return sendMeta(instance, message);
  if (instance.provider === "evolution_api") return sendEvolution(instance, message);
  if (instance.provider === "wasender_api") return sendWaSender(instance, message);
  if (instance.provider === "instagram_graph_api") return sendInstagramGraph(instance, message);
  throw new OutboundAdapterError("UNSUPPORTED_PROVIDER", `Nenhum adapter outbound real foi registrado para ${instance.provider}`, false);
}

/**
 * Humanização: Envia indicador de presença ("digitando..." / "gravando áudio...")
 * Best-effort (nunca lança erro fatal no fluxo principal de entrega).
 */
export async function sendWhatsAppPresence(
  instance: OutboundInstance,
  recipientPhone: string,
  presence: "composing" | "recording" | "paused",
  delayMs = 1800,
): Promise<boolean> {
  if (instance.provider !== "evolution_api") return false;
  try {
    const secret = secrets(instance);
    const apiKey = stringValue(secret.api_key, secret.access_token, secret.token, getEnvVar("EVOLUTION_API_KEY"));
    const instanceName = stringValue(instance.external_instance_id, instance.instance_key);
    if (!apiKey || !instanceName) return false;
    const root = baseUrl(instance, secret, null);
    const number = normalizeEvolutionRecipient(recipientPhone);
    if (!number) return false;
    const res = await fetch(`${root}/chat/sendPresence/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      headers: { apikey: apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        number,
        presence,
        delay: Math.min(5000, Math.max(400, Math.round(delayMs))),
      }),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Humanização: Marca mensagem recebida como lida (ticks azuis) na Evolution ou Meta Cloud API.
 */
export async function markWhatsAppMessageAsRead(
  instance: OutboundInstance,
  recipientPhone: string,
  externalMessageId: string,
): Promise<boolean> {
  if (!externalMessageId) return false;
  try {
    const secret = secrets(instance);
    if (instance.provider === "meta_cloud_api") {
      const phoneNumberId = stringValue(instance.phone_number_id, secret.phone_number_id);
      const accessToken = stringValue(secret.access_token, secret.api_key, secret.token);
      if (!phoneNumberId || !accessToken) return false;
      const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          status: "read",
          message_id: externalMessageId,
        }),
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    }
    if (instance.provider === "evolution_api") {
      const apiKey = stringValue(secret.api_key, secret.access_token, secret.token, getEnvVar("EVOLUTION_API_KEY"));
      const instanceName = stringValue(instance.external_instance_id, instance.instance_key);
      if (!apiKey || !instanceName) return false;
      const root = baseUrl(instance, secret, null);
      const remoteJid = recipientPhone.includes("@") ? recipientPhone : `${normalizeEvolutionRecipient(recipientPhone)}@s.whatsapp.net`;
      const res = await fetch(`${root}/chat/markMessageAsRead/${encodeURIComponent(instanceName)}`, {
        method: "POST",
        headers: { apikey: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          readMessages: [{ remoteJid, fromMe: false, id: externalMessageId }],
        }),
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Humanização: Reage (ou remove reação com string vazia) a uma mensagem específica (Evolution, Meta Cloud ou Instagram Graph API).
 */
export async function sendWhatsAppReaction(
  instance: OutboundInstance,
  recipientPhone: string,
  externalMessageId: string,
  reaction: string,
  targetFromMe = false,
): Promise<boolean> {
  if (!externalMessageId) return false;
  const cleanReaction = String(reaction || "").trim();
  try {
    const secret = secrets(instance);
    if (instance.provider === "meta_cloud_api") {
      const phoneNumberId = stringValue(instance.phone_number_id, secret.phone_number_id);
      const accessToken = stringValue(secret.access_token, secret.api_key, secret.token);
      if (!phoneNumberId || !accessToken) return false;
      const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: recipientPhone,
          type: "reaction",
          reaction: { message_id: externalMessageId, emoji: cleanReaction },
        }),
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    }
    if (instance.provider === "instagram_graph_api") {
      const igAccountId = stringValue(instance.external_instance_id, instance.phone_number_id, secret.ig_account_id, secret.page_id) || "me";
      const accessToken = stringValue(secret.page_access_token, secret.access_token, secret.api_key, secret.token);
      const recipientId = String(recipientPhone || "").replace(/^ig:/i, "").trim();
      if (!accessToken || !recipientId) return false;
      const igReactionValue = cleanReaction === "\u2764\uFE0F" || cleanReaction === "\u2764" ? "love" : cleanReaction;
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient: { id: recipientId },
          sender_action: cleanReaction ? "react" : "unreact",
          payload: {
            message_id: externalMessageId,
            ...(cleanReaction ? { reaction: igReactionValue } : {}),
          },
        }),
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    }
    if (instance.provider === "evolution_api") {
      const apiKey = stringValue(secret.api_key, secret.access_token, secret.token, getEnvVar("EVOLUTION_API_KEY"));
      const instanceName = stringValue(instance.external_instance_id, instance.instance_key);
      if (!apiKey || !instanceName) return false;
      const root = baseUrl(instance, secret, null);
      const remoteJid = recipientPhone.includes("@") ? recipientPhone : `${normalizeEvolutionRecipient(recipientPhone)}@s.whatsapp.net`;
      const res = await fetch(`${root}/message/sendReaction/${encodeURIComponent(instanceName)}`, {
        method: "POST",
        headers: { apikey: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          key: { remoteJid, fromMe: targetFromMe, id: externalMessageId },
          reaction: cleanReaction,
        }),
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Envia proposta completa no WhatsApp:
 * (a) Imagem PNG visual do card (quando gerada),
 * (b) Resumo curto e claro, e
 * (c) Link interativo da Proposta Web (/proposta/:token).
 */
export async function dispatchProposalCardToWhatsApp(params: {
  instance: OutboundInstance;
  recipientPhone: string;
  imageUrl?: string | null;
  summaryText: string;
  proposalUrl: string;
}): Promise<{ ok: boolean; externalMessageId?: string; error?: string }> {
  const fullCaption = `${params.summaryText.trim()}\n\nAcesse sua proposta interativa completa (fotos, roteiro e aprovação):\n${params.proposalUrl}`;

  if (params.imageUrl) {
    try {
      const imgResult = await sendWithWhatsAppAdapter(params.instance, {
        recipientPhone: params.recipientPhone,
        messageType: "image",
        payload: {
          media_url: params.imageUrl,
          caption: fullCaption,
          text: fullCaption,
        },
      });
      return { ok: true, externalMessageId: imgResult.externalMessageId };
    } catch (err: any) {
      console.warn("[dispatchProposalCardToWhatsApp] Falha ao enviar imagem, tentando texto:", err?.message || err);
    }
  }

  try {
    const txtResult = await sendWithWhatsAppAdapter(params.instance, {
      recipientPhone: params.recipientPhone,
      messageType: "text",
      payload: { text: fullCaption },
    });
    return { ok: true, externalMessageId: txtResult.externalMessageId };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Falha ao enviar proposta no WhatsApp" };
  }
}

/**
 * Submete um template oficial na Meta Graph API v20.0 (`POST /{waba_id}/message_templates`).
 * Requer instância `meta_cloud_api` com `business_account_id` (WABA ID) e `access_token`.
 */
export async function submitMetaOfficialTemplate(params: {
  instance: OutboundInstance & { business_account_id?: string | null };
  payload: Record<string, unknown>;
}): Promise<{
  submitted: boolean;
  metaTemplateId: string | null;
  status: "draft" | "pending" | "approved" | "rejected";
  rejectionReason?: string | null;
  errorMessage?: string | null;
}> {
  const { mapMetaGraphStatusToLocal } = await import("@/lib/whatsapp-hybrid-templates");
  const secret = secrets(params.instance);
  const accessToken = stringValue(secret.access_token, secret.api_key, secret.token);
  const wabaId = stringValue(
    params.instance.business_account_id,
    params.instance.public_config?.business_account_id,
    params.instance.public_config?.waba_id,
    secret.business_account_id,
    secret.waba_id,
  );
  if (!accessToken || !wabaId) {
    return {
      submitted: false,
      metaTemplateId: null,
      status: "draft",
      errorMessage: "Configure WABA ID (business_account_id) e Access Token na instância Meta Cloud API para submissão oficial.",
    };
  }
  const response = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params.payload),
      signal: AbortSignal.timeout(15000),
    },
  );
  const json = await readJson(response);
  if (!response.ok) {
    const errObj = json.error && typeof json.error === "object" ? (json.error as Record<string, unknown>) : {};
    const msg =
      stringValue(errObj.error_user_msg, errObj.message, json.message) ||
      `Meta API HTTP ${response.status}`;
    return {
      submitted: false,
      metaTemplateId: null,
      status: "rejected",
      rejectionReason: msg.slice(0, 400),
      errorMessage: msg,
    };
  }
  const localStatus = mapMetaGraphStatusToLocal(stringValue(json.status) || "PENDING");
  return {
    submitted: true,
    metaTemplateId: stringValue(json.id),
    status: localStatus === "local" ? "pending" : localStatus,
    rejectionReason: null,
  };
}

/**
 * Sincroniza status oficiais de aprovação dos templates da WABA na Meta Graph API v20.0.
 */
export async function syncMetaOfficialTemplates(params: {
  instance: OutboundInstance & { business_account_id?: string | null };
}): Promise<{
  synced: boolean;
  templates: Array<{
    id: string;
    name: string;
    language: string;
    status: "draft" | "pending" | "approved" | "rejected";
    rejectedReason: string | null;
  }>;
  errorMessage?: string | null;
}> {
  const { mapMetaGraphStatusToLocal } = await import("@/lib/whatsapp-hybrid-templates");
  const secret = secrets(params.instance);
  const accessToken = stringValue(secret.access_token, secret.api_key, secret.token);
  const wabaId = stringValue(
    params.instance.business_account_id,
    params.instance.public_config?.business_account_id,
    params.instance.public_config?.waba_id,
    secret.business_account_id,
    secret.waba_id,
  );
  if (!accessToken || !wabaId) {
    return {
      synced: false,
      templates: [],
      errorMessage: "Instância Meta sem WABA ID ou Access Token configurados.",
    };
  }
  const response = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,language,status,rejected_reason&limit=100`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000),
    },
  );
  const json = await readJson(response);
  if (!response.ok) {
    const errObj = json.error && typeof json.error === "object" ? (json.error as Record<string, unknown>) : {};
    return {
      synced: false,
      templates: [],
      errorMessage: stringValue(errObj.message, json.message) || `Meta API HTTP ${response.status}`,
    };
  }
  const rows = Array.isArray(json.data) ? (json.data as Array<Record<string, unknown>>) : [];
  return {
    synced: true,
    templates: rows
      .map((r) => {
        const mapped = mapMetaGraphStatusToLocal(stringValue(r.status));
        return {
          id: stringValue(r.id) || "",
          name: stringValue(r.name) || "",
          language: stringValue(r.language) || "pt_BR",
          status: (mapped === "local" ? "pending" : mapped) as "draft" | "pending" | "approved" | "rejected",
          rejectedReason: stringValue(r.rejected_reason),
        };
      })
      .filter((r) => r.name.length > 0),
  };
}

/**
 * Envia Template Híbrido (Waesy Core):
 * - Meta Cloud API -> Template Oficial HSM (Header + Body + Footer + Buttons)
 * - Evolution / WaSender -> Mídia + Texto renderizado com variáveis reais, rodapé e CTAs
 */
export async function sendHybridTemplateWithWhatsAppAdapter(params: {
  instance: OutboundInstance;
  recipientPhone: string;
  templateSlug: string;
  variables: Record<string, string | number | null | undefined>;
  templateDefinition?: import("@/lib/whatsapp-hybrid-templates").HybridTemplateDefinition;
}): Promise<AdapterResult & { mode: "meta_template" | "media" | "text"; renderedText: string }> {
  const { resolveHybridTemplateBySlug, renderHybridTemplateForProvider } = await import(
    "@/lib/whatsapp-hybrid-templates"
  );
  const template = params.templateDefinition || resolveHybridTemplateBySlug(params.templateSlug);
  if (!template) {
    throw new OutboundAdapterError("TEMPLATE_NOT_FOUND", `Template híbrido não encontrado: ${params.templateSlug}`, false);
  }

  const rendered = renderHybridTemplateForProvider({
    template,
    provider: params.instance.provider,
    variables: params.variables,
  });

  if (rendered.mode === "meta_template") {
    const res = await sendWithWhatsAppAdapter(params.instance, {
      recipientPhone: params.recipientPhone,
      messageType: "template",
      payload: { template: rendered.template },
    });
    return { ...res, mode: "meta_template", renderedText: rendered.renderedText };
  }

  if (rendered.mode === "media") {
    const res = await sendWithWhatsAppAdapter(params.instance, {
      recipientPhone: params.recipientPhone,
      messageType: rendered.mediaType,
      payload: { media_url: rendered.mediaUrl, caption: rendered.renderedText, text: rendered.renderedText },
    });
    return { ...res, mode: "media", renderedText: rendered.renderedText };
  }

  const res = await sendWithWhatsAppAdapter(params.instance, {
    recipientPhone: params.recipientPhone,
    messageType: "text",
    payload: { text: rendered.renderedText },
  });
  return { ...res, mode: "text", renderedText: rendered.renderedText };
}
