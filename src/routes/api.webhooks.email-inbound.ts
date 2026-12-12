import { createFileRoute } from "@tanstack/react-router";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { getServerClient } from "@/lib/supabase";
import { ingestInboundCorporateEmail } from "@/services/corporate-email.functions";

function parseEmailAddress(raw: string): { email: string; name: string | null } {
  const s = String(raw || "").trim();
  const match = s.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: match[1]?.trim() || null,
      email: match[2].trim().toLowerCase(),
    };
  }
  return { name: null, email: s.toLowerCase() };
}

async function verifySvixHmacSignature(
  request: Request,
  rawBodyText: string,
  secret: string,
): Promise<boolean> {
  const svixId = request.headers.get("svix-id") || "";
  const svixTimestamp = request.headers.get("svix-timestamp") || "";
  const svixSignature = request.headers.get("svix-signature") || "";
  if (!svixId || !svixTimestamp || !svixSignature) return false;

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return false;
  }

  try {
    const cleanSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
    const keyBytes =
      typeof Buffer !== "undefined"
        ? Buffer.from(cleanSecret, "base64")
        : Uint8Array.from(atob(cleanSecret), (c) => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signedPayload = new TextEncoder().encode(`${svixId}.${svixTimestamp}.${rawBodyText}`);
    const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, signedPayload);
    const expectedB64 =
      typeof Buffer !== "undefined"
        ? Buffer.from(sigBuf).toString("base64")
        : btoa(String.fromCharCode(...new Uint8Array(sigBuf)));

    const signatures = svixSignature.split(" ").map((s) => s.replace(/^v1,/, "").trim());
    return signatures.includes(expectedB64);
  } catch {
    return false;
  }
}

export async function handleInboundEmailWebhook(request: Request): Promise<Response> {
  const secretToken =
    (typeof process !== "undefined" ? process.env?.EMAIL_INBOUND_WEBHOOK_SECRET : "")?.trim() || "";
  const svixSecret =
    (typeof process !== "undefined" ? process.env?.RESEND_WEBHOOK_SECRET : "")?.trim() || "";
  const headerSecret = request.headers.get("x-waesy-email-secret")?.trim() || "";
  const rawBodyText = await request.text().catch(() => "");

  const hasStaticAuth = Boolean(secretToken && headerSecret === secretToken);
  const hasWorkerAuth = hasValidWorkerToken(request);
  const hasSvixAuth = svixSecret ? await verifySvixHmacSignature(request, rawBodyText, svixSecret) : false;
  const hasConfiguredWebhookSecret = Boolean(secretToken || svixSecret);

  if (!hasStaticAuth && !hasWorkerAuth && !hasSvixAuth) {
    return Response.json(
      {
        error: hasConfiguredWebhookSecret
          ? "Assinatura de webhook inválida."
          : "Webhook de e-mail sem segredo ou token de worker configurado.",
      },
      { status: hasConfiguredWebhookSecret ? 401 : 503 },
    );
  }

  let rawBody: Record<string, any> | null = null;
  try {
    rawBody = rawBodyText ? JSON.parse(rawBodyText) : null;
  } catch {
    rawBody = null;
  }
  if (!rawBody) {
    return Response.json({ error: "Payload JSON inválido." }, { status: 400 });
  }

  const payload = (rawBody.data && typeof rawBody.data === "object" ? rawBody.data : rawBody) as Record<string, any>;
  const fromParsed = parseEmailAddress(String(payload.from || payload.sender || ""));
  const rawToList = Array.isArray(payload.to)
    ? payload.to
    : payload.to
      ? [payload.to]
      : [];
  const toEmails = rawToList
    .map((item: unknown) => parseEmailAddress(String(item || "")).email)
    .filter((e: string) => e.includes("@"));

  const subject = String(payload.subject || "(Sem assunto)").trim();
  const bodyHtml = payload.html ? String(payload.html) : null;
  const bodyText = String(payload.text || payload.bodyText || "").trim();

  if (!fromParsed.email.includes("@") || toEmails.length === 0 || (!bodyText && !bodyHtml)) {
    return Response.json(
      { error: "Campos obrigatórios ausentes (from, to, text/html)." },
      { status: 400 },
    );
  }

  const rawHeaders = (payload.headers && typeof payload.headers === "object" ? payload.headers : {}) as Record<string, string>;
  const inReplyTo = payload.inReplyTo || rawHeaders["in-reply-to"] || rawHeaders["In-Reply-To"] || null;
  const rawAttachments = Array.isArray(payload.attachments)
    ? payload.attachments.slice(0, 15).map((att: any) => ({
        filename: String(att?.filename || att?.name || "anexo"),
        mimeType: att?.contentType || att?.mimeType || att?.type || null,
        sizeBytes: typeof att?.size === "number" ? att.size : undefined,
        base64Content: typeof att?.content === "string" ? att.content : typeof att?.base64 === "string" ? att.base64 : null,
      }))
    : [];

  const db = getServerClient();
  let resolvedStoreId: string | null =
    typeof payload.storeId === "string" ? payload.storeId : null;
  let matchedMailbox: string | null = toEmails[0] || null;

  if (!resolvedStoreId) {
    const { data: stores } = await db
      .from("stores")
      .select("id, custom_domain, settings")
      .limit(200);

    for (const st of stores || []) {
      const settings = ((st.settings as any) || {}) as Record<string, any>;
      const accounts = Array.isArray(settings.corporate_email_accounts)
        ? settings.corporate_email_accounts
        : [];
      const foundAccount = accounts.find((acc: any) =>
        toEmails.includes(String(acc?.address || "").toLowerCase()),
      );
      if (foundAccount) {
        resolvedStoreId = st.id;
        matchedMailbox = foundAccount.address;
        break;
      }
      const domain = String(
        settings.corporate_email_config?.primaryDomain || st.custom_domain || "",
      ).toLowerCase();
      if (domain && toEmails.some((addr: string) => addr.endsWith(`@${domain}`))) {
        resolvedStoreId = st.id;
        break;
      }
    }
  }

  if (!resolvedStoreId && toEmails.length > 0) {
    const { data: aliasRow } = await db
      .from("corporate_email_aliases")
      .select("store_id, forward_to_mailbox")
      .in("alias_address", toEmails)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (aliasRow?.store_id) {
      resolvedStoreId = aliasRow.store_id;
      matchedMailbox = aliasRow.forward_to_mailbox || matchedMailbox;
    }
  }

  if (!resolvedStoreId) {
    return Response.json(
      { error: "Nenhuma loja ou caixa corporativa correspondente encontrada." },
      { status: 404 },
    );
  }

  const result = await ingestInboundCorporateEmail({
    db,
    storeId: resolvedStoreId,
    mailboxAddress: matchedMailbox,
    fromEmail: fromParsed.email,
    fromName: fromParsed.name,
    toEmails,
    subject,
    bodyText,
    bodyHtml,
    headers: rawHeaders,
    attachments: rawAttachments,
    externalMessageId: payload.messageId || payload.email_id || rawHeaders["message-id"] || rawHeaders["Message-ID"] || null,
    inReplyTo,
    runAiTriage: true,
  });

  return Response.json({
    ok: true,
    storeId: resolvedStoreId,
    ...result,
  });
}

export const Route = createFileRoute("/api/webhooks/email-inbound")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => handleInboundEmailWebhook(request),
    },
  },
} as never);
