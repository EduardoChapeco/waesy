import { createFileRoute } from "@tanstack/react-router";
import crypto from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import { verifyWebhookSignature } from "@/lib/webhook-signature";

function verifyMercadoPagoSignature(rawBody: string, headers: Headers, secret?: string): boolean {
  if (!secret) return false;
  const signature = headers.get("x-signature");
  const requestId = headers.get("x-request-id");
  if (!signature || !requestId) return false;
  const parts = Object.fromEntries(signature.split(",").map((part) => {
    const [key, value] = part.trim().split("=", 2);
    return [key, value];
  }));
  const ts = parts.ts;
  const v1 = parts.v1;
  let body: Record<string, any>;
  try {
    body = JSON.parse(rawBody) as Record<string, any>;
  } catch {
    return false;
  }
  const dataId = String(body.data?.id || body.id || "").toLowerCase();
  if (!ts || !v1 || !dataId) return false;
  const tsNum = Number(ts);
  if (!Number.isInteger(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) return false;
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  return expected.length === v1.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1));
}

export const Route = createFileRoute("/api/webhooks/payments")({
  server: { handlers: {
    POST: async ({ request }: { request: Request }) => {
      const rawBody = await request.text();
      const provider = request.headers.get("x-waesy-provider") || "mercado_pago";
      const secret = process.env.PAYMENT_WEBHOOK_SECRET || process.env.MERCADO_PAGO_WEBHOOK_SECRET;
      let verified = false;
      if (provider === "mercado_pago") {
        verified = verifyMercadoPagoSignature(rawBody, request.headers, secret);
      }
      if (!verified) {
        verified = verifyWebhookSignature(rawBody, request.headers, secret).ok;
      }
      if (!verified) return Response.json({ error: "Webhook não autenticado" }, { status: 401 });

      let body: Record<string, any>;
      try { body = JSON.parse(rawBody); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }
      let payment = body.data?.object || body.payment || body;
      const eventId = String(body.id || body.event_id || request.headers.get("x-request-id") || payment.id || body.data?.id || "");
      const providerRef = String(payment.id || payment.payment_id || body.data?.id || "");
      let status = String(payment.status || body.status || body.type || "processing");
      let orderId = payment.external_reference ? String(payment.external_reference) : null;
      let amount = Number(payment.transaction_amount ?? payment.amount ?? payment.value);

      // Suporte a Mercado Pago Webhook v2 ({ type: "payment", data: { id } } sem transaction_amount inline)
      if (provider === "mercado_pago" && providerRef && !Number.isFinite(amount)) {
        const mpToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
        if (mpToken) {
          try {
            const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(providerRef)}`, {
              headers: { Authorization: `Bearer ${mpToken}` },
            });
            if (mpRes.ok) {
              const mpPayment = (await mpRes.json()) as Record<string, any>;
              payment = mpPayment;
              status = String(mpPayment.status || status);
              orderId = mpPayment.external_reference ? String(mpPayment.external_reference) : orderId;
              amount = Number(mpPayment.transaction_amount ?? mpPayment.amount);
            }
          } catch (err) {
            console.error("[payment-webhook] Falha ao consultar pagamento MP v2:", err);
          }
        }
      }

      if (!eventId || !providerRef || !Number.isFinite(amount) || !Number.isInteger(Math.round(amount * 100))) {
        return Response.json({ error: "Payload de pagamento incompleto" }, { status: 400 });
      }

      const { processMultiDomainPaymentWebhook } = await import(
        "@/services/multi-domain-payment-settlement.service"
      );

      const result = await processMultiDomainPaymentWebhook({
        provider,
        eventId,
        providerRef,
        referenceId: orderId,
        status,
        amountCents: Math.round(amount * 100),
        payload: body,
      });

      if (result.status === "not_handled") {
        console.error("[payment-webhook] processing not handled", result);
        return Response.json({ error: result.message || "Falha ao processar webhook" }, { status: 422 });
      }

      return Response.json(result, { status: 200 });
    },
  }},
} as never);
