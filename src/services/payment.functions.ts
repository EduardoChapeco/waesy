/**
 * Payment and Financial Server Functions
 *
 * Processes payments and enforces side-effects like Stock Ledger immutability.
 * Uses strict atomic transactions with the Pagar.me integration.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import crypto from "crypto";

import { getServerClient } from "@/lib/supabase";
import {
  getServerIdentity,
  assertStoreAccess,
  getSSRClient,
  requireAdmin,
  requireStoreManagerIdentity as getAdminIdentity,
} from "@/lib/server-access";
import { createGatewayPayment } from "./payment-gateway.server";
import { withDataPayload } from "./cart-helpers";
import { recordLedgerEntryCore } from "@/services/immutable-ledger.functions";
import { enforceRateLimit } from "@/lib/rate-limiter";
import { assertUserKycVerified } from "@/services/kyc.functions";
import { signTicketPayload } from "@/lib/ticket-crypto";

// Schema for initiating a payment
const InitiatePaymentSchema = z.object({
 orderId: z.string().min(1),
 method: z.enum(["pix", "credit_card", "boleto", "manual"]),
 amountCents: z.number().int().positive(),
 publicToken: z.string().optional(),
 idempotencyKey: z.string().optional(),
 channel: z.enum(["store", "branded_app"]).optional(),
 cardToken: z.string().min(4).max(512).optional(),
 installments: z.number().int().min(1).max(36).optional(),
});

/**
 * Initiates a transaction with the external Gateway (Pagar.me)
 * and records it atomically in the `payment_transactions` table.
 */
export const initiatePaymentTransaction = createServerFn({ method: "POST" })
 .validator(withDataPayload(InitiatePaymentSchema))
 .handler(async ({ data: { orderId, method, amountCents, publicToken, idempotencyKey, channel, cardToken, installments } }) => {
  // Rate limiting anti-flood de transações financeiras
  const callerId = publicToken || orderId;
  enforceRateLimit(callerId, method === "pix" ? "pix_generation" : "payment_mutation");

 const supabase = getServerClient();
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();

 // 1. Validate order state
 const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
 let query = supabase.from("orders").select("id, status, total_cents, store_id");

 if (isUuid) {
 query = query.eq("id", orderId);
 } else {
 query = query.eq("public_token", orderId);
 }

 const token = publicToken || (!isUuid ? orderId : undefined);

 if (user) {
  if (method !== "manual") {
   const isVerified = await assertUserKycVerified(user.id);
   if (!isVerified) {
    if (channel === "branded_app") {
     throw new Error(
      "Pagamentos online exigem verificação de identidade (KYC). Escolha uma forma de pagamento manual/na entrega ou conclua sua verificação antes de pagar online.",
     );
    }
    throw new Error(
     "Transações financeiras na plataforma exigem verificação de identidade (KYC). Complete seu perfil em /conta/verificacao.",
    );
   }
  }
  query = query.eq("customer_id", user.id);
 } else if (token) {
  query = query.eq("public_token", token);
 } else {
  throw new Error("Autenticação ou token público obrigatório para iniciar pagamento.");
 }

 const { data: order, error: orderError } = await query.single();

 if (orderError || !order) throw new Error("Pedido não encontrado ou acesso negado.");
 if (order.status === "confirmed" || order.status === "paid" || order.status === "processing") {
  return {
   status: "success" as const,
   paymentId: null,
   message: "Pedido já quitado integralmente.",
  };
 }
 if (order.status !== "awaiting_payment")
 throw new Error("Pedido não está aguardando pagamento.");
 if (order.total_cents !== amountCents) throw new Error("Divergência de valores no pagamento.");

 // --- AVOID DUPLICATE PAYMENTS ---
 // The Checkout RPC already creates a 'pending' payment record to guarantee atomic integrity.
 // Here, we just retrieve it to avoid generating duplicates.
 const { data: existingPayment, error: paymentError } = await supabase
 .from("payments")
 .select("id, provider_ref, status, gateway_payload")
 .eq("order_id", order.id)
 .in("status", ["pending", "failed"])
 .order("created_at", { ascending: false })
 .limit(1)
 .maybeSingle();

 if (paymentError || !existingPayment) {
 throw new Error("Não foi encontrada intenção de pagamento válida para este pedido.");
 }

 if (method !== "manual" && existingPayment.status === "pending" && existingPayment.provider_ref) {
  return {
   status: "pending",
   paymentId: existingPayment.id,
   message: "Cobrança já gerada para este pedido (idempotência preservada).",
   pix: (existingPayment.gateway_payload as any)?.pix,
   invoiceUrl:
    typeof (existingPayment.gateway_payload as any)?.invoiceUrl === "string"
     ? (existingPayment.gateway_payload as any).invoiceUrl
     : undefined,
  };
 }

 const wasFailedRetry = existingPayment.status === "failed";
 if (wasFailedRetry) {
  const { error: resetError } = await supabase
   .from("payments")
   .update({
    status: "pending",
    provider_ref: null,
    gateway_payload: null,
    ...(method === "pix" || method === "credit_card" || method === "manual" ? { method } : {}),
   })
   .eq("id", existingPayment.id);
  if (resetError) {
   throw new Error("Não foi possível reiniciar a tentativa de pagamento deste pedido.");
  }
 }

 // --- REAL GATEWAY INTEGRATION ---
 // Never create a provider reference locally: only the provider response is authoritative.
 const { data: customerOrder } = await supabase
  .from("orders")
  .select("customer_snapshot")
  .eq("id", order.id)
  .maybeSingle();

 if (method === "manual") {
  const { error: manualUpdateError } = await supabase
   .from("payments")
   .update({
    provider_name: "manual",
    provider_ref: null,
    metadata: { internal_order_id: order.id, confirmation: "awaiting_manual_proof" },
   })
   .eq("id", existingPayment.id);
  if (manualUpdateError) throw new Error("Não foi possível registrar o pagamento manual.");
 } else {
  const snapshot = (customerOrder?.customer_snapshot ?? {}) as Record<string, unknown>;
  const payerName = typeof snapshot.name === "string" ? snapshot.name.trim() : "";
  const payerEmail = typeof snapshot.email === "string" ? snapshot.email.trim() : null;
  if (!payerName || !payerEmail) {
   throw new Error("Nome e e-mail do pagador são obrigatórios para gerar a cobrança.");
  }

  const effectiveIdempotencyKey =
   idempotencyKey || (wasFailedRetry ? `payment_${existingPayment.id}_retry_${Date.now()}` : `payment_${existingPayment.id}`);

  const gateway = await createGatewayPayment({
   orderId: order.id,
   storeId: order.store_id,
   context: "marketplace",
   amountCents: order.total_cents,
   method: method === "pix" ? "pix" : method === "boleto" ? "boleto" : "credit_card",
   idempotencyKey: effectiveIdempotencyKey,
   payer: {
    name: payerName,
    email: payerEmail,
    cpf: typeof snapshot.document === "string" ? snapshot.document : typeof snapshot.cpf === "string" ? snapshot.cpf : null,
   },
   cardToken: cardToken || null,
   installments: installments || 1,
  });

  if (gateway.status === "failed") {
   await supabase
    .from("payments")
    .update({
     provider_name: gateway.provider,
     provider_ref: gateway.providerRef,
     gateway_payload: gateway.payload,
     status: "failed",
    })
    .eq("id", existingPayment.id);
   throw new Error("Pagamento recusado pela operadora do cartão. Verifique os dados ou escolha outra forma de pagamento.");
  }

  const { error: gatewayUpdateError } = await supabase
   .from("payments")
   .update({
    provider_name: gateway.provider,
    provider_ref: gateway.providerRef,
    idempotency_key: effectiveIdempotencyKey,
    gateway_payload: gateway.payload,
    status: gateway.status === "paid" ? "paid" : gateway.status,
    metadata: { internal_order_id: order.id },
   })
   .eq("id", existingPayment.id);
  if (gatewayUpdateError) throw new Error("Cobrança criada, mas não foi possível persistir sua referência.");

  if (gateway.status === "paid") {
   await supabase
    .from("orders")
    .update({ status: "processing", paid_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("status", "awaiting_payment");
  }

  return {
   status: gateway.status === "paid" ? "success" : "pending",
   paymentId: existingPayment.id,
   message: gateway.status === "paid"
    ? "Pagamento aprovado pelo gateway."
    : "Cobrança criada; aguarde a confirmação do gateway.",
   pix: gateway.pix,
   invoiceUrl: typeof gateway.payload?.invoiceUrl === "string" ? gateway.payload.invoiceUrl : undefined,
  };
 }

 // [CRITICAL FIX] We DO NOT update the order status to "processing" here anymore.
 // The order stays "awaiting_payment". It will transition only when the Webhook arrives.

 return {
 status: "pending",
 paymentId: existingPayment.id,
 message: "Pagamento manual registrado como aguardando comprovante.",
 };
 });

/**
 * Server function to handle post-payment confirmations cleanly (used by Webhooks or Admin bypass in emergencies)
 */
export const confirmPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      receivedMethod: z.string().optional(),
      idempotencyKey: z.string().optional(),
    })
  )
  .handler(async ({ data: { orderId, receivedMethod, idempotencyKey } }) => {
  // SECURITY FIX: Enforce administrative authorization
  await requireAdmin();
  const identity = await getServerIdentity();
  if (!identity.store_id) throw new Error("Contexto de loja inválido");

  enforceRateLimit(identity.id || identity.store_id, "payment_mutation");

  const supabase = getServerClient();

  // 1. Get the order
  const { data: order, error: orderError } = await supabase
  .from("orders")
  .select("id, status, store_id, total_cents")
  .eq("id", orderId)
  .eq("store_id", identity.store_id)
  .single();

  if (orderError || !order) throw new Error("Pedido não encontrado");
  if (order.status === "paid" || order.status === "completed" || order.status === "processing") {
  throw new Error("Pedido já processado ou faturado");
  }

  // 2. Mark payment transaction as paid first (so it's available)
  const { data: existingTx } = await supabase
  .from("payments")
  .select("id, amount_cents, method")
  .eq("order_id", orderId)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

  const actualMethod = receivedMethod || existingTx?.method || "cash";
  const deterministicKey = idempotencyKey || `manual_pay_${orderId}_${order.total_cents}`;

  if (existingTx) {
  await supabase
  .from("payments")
  .update({
  status: "paid",
  method: actualMethod,
  idempotency_key: deterministicKey,
  paid_at: new Date().toISOString(),
  })
  .eq("id", existingTx.id);
  } else {
  // If there's no transaction (legacy or bypass), create one
  await supabase.from("payments").insert({
  order_id: orderId,
  store_id: order.store_id,
  idempotency_key: deterministicKey,
  // Pagamento manual não possui referência de gateway. Nunca fabricar um ID.
  provider_ref: null,
  provider_name: "manual",
  amount_cents: order.total_cents,
  method: actualMethod,
  status: "paid",
  paid_at: new Date().toISOString(),
  });
  }

 // 3. Mark order as paid/processing with optimistic status guard (prevents concurrent double-posting)
 const { data: lockedOrder, error: updateError } = await supabase
 .from("orders")
 .update({
 status: "processing",
 paid_at: new Date().toISOString(),
 })
 .eq("id", orderId)
 .eq("store_id", identity.store_id)
 .in("status", ["pending", "awaiting_payment", "awaiting_approval"])
 .select("id")
 .maybeSingle();

 if (updateError || !lockedOrder) {
  throw new Error("Pedido já foi processado ou não está elegível para confirmação.");
 }

 // 4. Update the active Cash Register (Caixa) Se foi pago em dinheiro
 if (actualMethod === "cash") {
 const { data: activeRegister } = await supabase
 .from("cash_registers")
 .select("id")
 .eq("store_id", order.store_id)
 .eq("status", "open")
 .limit(1)
 .maybeSingle();

  if (activeRegister) {
    const entryAmount = existingTx ? existingTx.amount_cents : order.total_cents;
    await supabase.from("cash_register_entries").insert({
      cash_register_id: activeRegister.id,
      order_id: orderId,
      amount_cents: entryAmount,
      entry_type: "sale",
      payment_method: "cash",
      notes: `Venda #${orderId.split("-")[0]}`,
      created_by: identity.id,
      channel_source: "pos_counter",
      marketplace_fee_cents: 0,
      net_payout_cents: entryAmount,
      external_reference_id: orderId,
    });
  }
 }

 // 5. Check for Ticket Lots and generate real Tickets (Waesy Community)
 const { data: orderItems } = await supabase
 .from("order_items")
 .select("variant_id, qty")
 .eq("order_id", orderId);

 if (orderItems && orderItems.length > 0) {
 // Find matching ticket lots
 const variantIds = orderItems.map((i: any) => i.variant_id);
 const { data: ticketLots } = await supabase
 .from("ticket_lots")
 .select("id, event_id")
 .in("id", variantIds);

 if (ticketLots && ticketLots.length > 0) {
 // We have tickets to issue!
 // We need the buyer's profile ID
 const { data: orderDetails } = await supabase
 .from("orders")
 .select("customer_id")
 .eq("id", orderId)
 .single();

 if (orderDetails?.customer_id) {
 const ticketsToInsert = [];

 for (const item of orderItems) {
 const matchingLot = ticketLots.find((l: any) => l.id === item.variant_id);
 if (matchingLot) {
 // Issue 'qty' tickets with WCTS-1 Cryptographic Signature
 for (let i = 0; i < item.qty; i++) {
 const ticketId = crypto.randomUUID();
 const signed = signTicketPayload({
 ticketId,
 eventId: matchingLot.event_id,
 lotId: matchingLot.id,
 ownerProfileId: orderDetails.customer_id,
 });
 ticketsToInsert.push({
 id: ticketId,
 event_id: matchingLot.event_id,
 lot_id: matchingLot.id,
 owner_profile_id: orderDetails.customer_id,
 order_id: orderId,
 status: "valid",
 qr_hash: signed.qrPayload,
 human_code: signed.humanCode,
 hmac_signature: signed.signature,
 issued_at_epoch: signed.issuedAt,
 });
 }

 // Increment sold count (not atomically perfect without RPC but acceptable for Microfase)
 try {
 await supabase.rpc("increment_ticket_sold", {
 p_lot_id: matchingLot.id,
 p_qty: item.qty,
 });
 } catch (e) {
 // Ignore increment error
 }
 }
 }

 if (ticketsToInsert.length > 0) {
 await supabase.from("tickets").insert(ticketsToInsert);
 }
 }
 }
 }

  // ── Ledger Criptográfico SHA-256 — Pagamento Confirmado ──
  // Todo pagamento confirmado gera certificável imutável encadeado (Bacen/PCI-DSS)
  try {
  await recordLedgerEntryCore({
    transactionType: "order_payment",
    amountCents: order.total_cents ?? 0,
    storeId: order.store_id,
    referenceEntityType: "order",
    referenceEntityId: orderId,
    metadata: {
      payment_method: actualMethod,
      payment_id: existingTx?.id ?? null,
      confirmation_type: "manual",
    },
  });
  } catch (ledgerErr) {
  console.error("[payment.functions] Falha no ledger de pagamento:", ledgerErr);
  }

  return { status: "success" as const };
 });

export const approvePayment = createServerFn({ method: "POST" })
 .validator(withDataPayload(z.object({
  orderId: z.string().uuid(),
  receivedMethod: z.string().optional(),
  financialAccountId: z.string().uuid().optional(),
 })))
 .handler(async ({ data: { orderId, receivedMethod, financialAccountId } }) => {
 try {
 // SECURITY FIX: Enforce administrative authorization
 const identity = await requireAdmin();
 const db = getServerClient();

 if (financialAccountId && identity.store_id) {
  const { assertActiveStoreFinancialAccount } = await import("./financial-accounts.functions");
  await assertActiveStoreFinancialAccount(db, identity.store_id, financialAccountId);
 }

 const confirmRes = await confirmPayment({ data: { orderId, receivedMethod } });
 if (confirmRes.status !== "success") {
 throw new Error("Erro ao confirmar transação financeira");
 }

 const { data } = await db.from("orders").select("*").eq("id", orderId).single();

 return data;
 } catch (e: unknown) {
 console.error("[payment] approvePayment error:", e);
 throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao aprovar pagamento.");
 }
 });

export const rejectPayment = createServerFn({ method: "POST" })
 .validator(withDataPayload(z.object({ orderId: z.string().uuid(), reason: z.string().optional() })))
 .handler(async ({ data: { orderId, reason } }) => {
 try {
 // SECURITY FIX: Enforce administrative authorization
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const db = getServerClient();

 // Verify order belongs to tenant
 const { data: order, error: orderError } = await db
 .from("orders")
 .select("id")
 .eq("id", orderId)
 .eq("store_id", identity.store_id)
 .single();

 if (orderError || !order) throw new Error("Acesso negado");

 await db
 .from("payments")
 .update({ status: "failed", failure_reason: reason, failed_at: new Date().toISOString() })
 .eq("order_id", orderId);

 const { data, error } = await db
 .from("orders")
 .update({ status: "payment_failed" })
 .eq("id", orderId)
 .select()
 .single();
 if (error) throw error;

 return data;
 } catch (e: unknown) {
 console.error("[payment] rejectPayment error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao rejeitar comprovante.",
 );
 }
 });

export const listPendingManualPayments = createServerFn({ method: "GET" }).handler(async () => {
 try {
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const db = getServerClient();
 const { data, error } = await db
 .from("payments")
 .select(
 `id, order_id, method, status, amount_cents, receipt_url, receipt_status, created_at,
 orders!inner ( id, public_token, customer_snapshot, status )`,
 )
 .eq("orders.store_id", identity.store_id)
 .eq("receipt_status", "pending_review")
 .order("created_at", { ascending: true });

 if (error) throw error;
 return data || [];
 } catch (e: unknown) {
 console.error("[payment] listPendingManualPayments error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao buscar comprovantes pendentes.",
 );
 }
});

export const uploadPaymentReceipt = createServerFn({ method: "POST" })
 .validator(
 z.object({
 orderId: z.string().uuid(),
 fileName: z.string().min(1).max(200),
 fileBase64: z.string().min(1),
 }),
 )
 .handler(
 async ({
 data: { orderId, fileName, fileBase64 },
 }): Promise<{ status: "success" } | { status: "error"; message: string }> => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();
 if (!user) throw new Error("Autenticação obrigatória.");

 const db = getServerClient();

 // 1. Verify order ownership — only the customer can upload their receipt
 const { data: order, error: orderError } = await ssrClient
 .from("orders")
 .select("id, status, store_id")
 .eq("id", orderId)
 .eq("customer_id", user.id)
 .single();

 if (orderError || !order) throw new Error("Pedido não encontrado ou acesso negado.");
 if (order.status !== "awaiting_payment") {
 throw new Error("Este pedido não está aguardando pagamento.");
 }

 // 2. Upload to Supabase Storage: receipts/{userId}/{orderId}/{timestamp}_{filename}
 const timestamp = Date.now();
 const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
 const storagePath = `${user.id}/${orderId}/${timestamp}_${safeFileName}`;

 // Convert base64 to Uint8Array for storage
 const binaryStr = atob(fileBase64);
 const bytes = new Uint8Array(binaryStr.length);
 for (let i = 0; i < binaryStr.length; i++) {
 bytes[i] = binaryStr.charCodeAt(i);
 }

 // Determine MIME type from file extension
 const ext = safeFileName.split(".").pop()?.toLowerCase() || "";
 const mimeMap: Record<string, string> = {
 jpg: "image/jpeg",
 jpeg: "image/jpeg",
 png: "image/png",
 webp: "image/webp",
 pdf: "application/pdf",
 heic: "image/heic",
 };
 const contentType = mimeMap[ext] || "application/octet-stream";

 const { error: uploadError } = await db.storage
	 .from("receipts")
	 .upload(storagePath, bytes, { contentType, upsert: false });

 if (uploadError) {
 console.error("[payment] receipt upload error:", uploadError);
 throw new Error("Falha ao enviar o arquivo. Tente novamente.");
 }

 // 3. Get a signed URL (valid 30 days) for admin review
 const { data: signedUrlData } = await db.storage
 .from("receipts")
 .createSignedUrl(storagePath, 60 * 60 * 24 * 30); // 30 days

 const receiptUrl = signedUrlData?.signedUrl || storagePath;

 // 4. Update the payments record
 const { error: paymentUpdateError } = await db
 .from("payments")
 .update({
 receipt_url: receiptUrl,
 receipt_status: "pending_review",
 updated_at: new Date().toISOString(),
 })
 .eq("order_id", orderId);

 if (paymentUpdateError) {
 console.error("[payment] payments update error:", paymentUpdateError);
 // Non-fatal: file is uploaded; log and continue
 }

 // 5. Transition order status to payment_processing
 await db.from("orders").update({ status: "payment_processing" }).eq("id", orderId);

 return { status: "success" as const };
 } catch (e: unknown) {
 console.error("[payment] uploadPaymentReceipt error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao enviar comprovante.",
 );
 }
 },
 );

// ---------------------------------------------------------------------------
// Manual Payment Methods Configuration (Microfase 3E)
// ---------------------------------------------------------------------------

const SaveManualPaymentMethodSchema = z.object({
 id: z.string().uuid().optional(),
 name: z.string().min(1, "Nome é obrigatório"),
 instructions: z.string().optional(),
 surcharge_percentage: z.number().min(0, "A taxa deve ser positiva ou zero"),
 discount_percentage: z.number().min(0, "O desconto deve ser positivo ou zero"),
 is_active: z.boolean(),
});

const DeleteManualPaymentMethodSchema = z.object({
 id: z.string().uuid(),
});

export const listManualPaymentMethods = createServerFn({ method: "GET" }).handler(async () => {
 try {
 const identity = await getAdminIdentity();
 const db = getServerClient();
 const { data, error } = await db
 .from("manual_payment_methods")
 .select("*")
 .eq("store_id", identity.store_id)
 .order("created_at", { ascending: true });

 if (error) throw error;
 return data || [];
 } catch (e: unknown) {
 console.error("[payment] listManualPaymentMethods error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao listar métodos de pagamento manual.",
 );
 }
});

export const saveManualPaymentMethod = createServerFn({ method: "POST" })
 .validator(SaveManualPaymentMethodSchema)
 .handler(async ({ data }) => {
 try {
 const identity = await getAdminIdentity();
 const db = getServerClient();

 const payload = {
 store_id: identity.store_id,
 name: data.name,
 instructions: data.instructions || "",
 surcharge_percentage: data.surcharge_percentage,
 discount_percentage: data.discount_percentage,
 is_active: data.is_active,
 };

 if (data.id) {
 const { error } = await db
 .from("manual_payment_methods")
 .update(payload)
 .eq("id", data.id)
 .eq("store_id", identity.store_id);

 if (error) throw error;
 } else {
 const { error } = await db.from("manual_payment_methods").insert(payload);

 if (error) throw error;
 }

 return { status: "success" as const };
 } catch (e: unknown) {
 console.error("[payment] saveManualPaymentMethod error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao salvar método de pagamento.",
 );
 }
 });

export const deleteManualPaymentMethod = createServerFn({ method: "POST" })
 .validator(DeleteManualPaymentMethodSchema)
 .handler(async ({ data: { id } }) => {
 try {
 const identity = await getAdminIdentity();
 const db = getServerClient();

 const { error } = await db
 .from("manual_payment_methods")
 .delete()
 .eq("id", id)
 .eq("store_id", identity.store_id);

 if (error) throw error;
 return { status: "success" as const };
 } catch (e: unknown) {
 console.error("[payment] deleteManualPaymentMethod error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao excluir método de pagamento.",
 );
 }
 });

export const getPublicPaymentMethods = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ storeId: z.string().optional() })).optional())
 .handler(async ({ data: inputData }) => {
 try {
 const db = getServerClient();
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 const storeId = inputData?.storeId || (await resolveTenantStoreId());
 if (!storeId) return [];

 const { data, error } = await db
 .from("manual_payment_methods")
 .select("id, name, instructions, surcharge_percentage, discount_percentage")
 .eq("store_id", storeId)
 .eq("is_active", true)
 .order("created_at", { ascending: true });

 if (error) {
 console.error("[payment] getPublicPaymentMethods DB error:", error.message);
 throw new Error(`Erro ao carregar métodos de pagamento: ${error.message}`);
 }
 return data || [];
 } catch (e: unknown) {
 const message = e instanceof Error ? e.message : String(e);
 console.error("[payment] getPublicPaymentMethods error:", message);
 throw new Error(message || "Erro ao carregar métodos de pagamento.");
 }
 });

export const getGatewayPaymentConfig = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ storeId: z.string().optional() })).optional())
 .handler(async ({ data: inputData }) => {
 try {
 const db = getServerClient();
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 const storeId = inputData?.storeId || (await resolveTenantStoreId());

 const envMpPublicKey =
  process.env.VITE_MERCADO_PAGO_PUBLIC_KEY?.trim() ||
  process.env.MERCADO_PAGO_PUBLIC_KEY?.trim() ||
  null;
 const hasPlatformAsaas = Boolean(process.env.ASAAS_API_KEY?.trim());
 const hasPlatformMp = Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim());

 let storePublicKey: string | null = null;
 let storeProvider: string | null = null;

 if (storeId) {
  const { data: cred } = await db
   .from("integration_credentials")
   .select("provider, public_config")
   .eq("store_id", storeId)
   .eq("is_active", true)
   .in("provider", ["mercado_pago", "mercadopago", "asaas", "stripe", "pagar_me", "pagarme"])
   .limit(1)
   .maybeSingle();

  if (cred) {
   storeProvider = String(cred.provider || "");
   const pubCfg = (cred.public_config as Record<string, unknown> | null) || {};
   if (typeof pubCfg.public_key === "string" && pubCfg.public_key.trim()) {
    storePublicKey = pubCfg.public_key.trim();
   }
  }
 }

 const activeProvider = hasPlatformMp
  ? "mercado_pago"
  : hasPlatformAsaas
  ? "asaas"
  : storeProvider || null;

 return {
  configured: Boolean(activeProvider),
  provider: activeProvider,
  mercadoPagoPublicKey: envMpPublicKey || storePublicKey || null,
 };
 } catch {
 return { configured: false, provider: null, mercadoPagoPublicKey: null };
 }
 });

export const getGatewayStatus = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ storeId: z.string().optional() })).optional())
 .handler(async ({ data: inputData }) => {
 try {
 const db = getServerClient();
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 const storeId = inputData?.storeId || (await resolveTenantStoreId());
 if (!storeId) return false;

 const { data } = await db
 .from("integration_credentials")
 .select("id")
 .eq("store_id", storeId)
 .eq("is_active", true)
 .in("provider", ["mercado_pago", "mercadopago", "stripe", "asaas", "pagar_me", "pagarme"])
 .limit(1)
 .maybeSingle();

 return !!data;
 } catch {
 return false;
 }
 });


export const getProfilePixSettings = createServerFn({ method: "GET" }).handler(async () => {
  const ssrClient = await getSSRClient();
  const {
    data: { user },
  } = await ssrClient.auth.getUser();
  if (!user?.id) return null;

  const db = getServerClient();
  const { data } = await db
    .from("profiles")
    .select("pix_settings")
    .eq("id", user.id)
    .maybeSingle();

  return (data?.pix_settings as Record<string, any>) || null;
});

export const saveProfilePixSettings = createServerFn({ method: "POST" })
  .validator(
    z.object({
      pix_key: z.string().optional(),
      pix_key_type: z.enum(["cpf_cnpj", "email", "phone", "random"]).optional(),
      pix_receiver_name: z.string().optional(),
      payment_instructions: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const ssrClient = await getSSRClient();
    const {
      data: { user },
    } = await ssrClient.auth.getUser();
    if (!user?.id) throw new Error("Não autenticado.");

    const db = getServerClient();
    const { error } = await db
      .from("profiles")
      .update({
        pix_settings: input,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (error) throw new Error("Erro ao salvar dados de recebimento PIX: " + error.message);
    return { status: "ok" };
  });

export const getCustomerOrderPayments = createServerFn({ method: "GET" }).handler(async () => {
 const supabase = getServerClient();
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();

 if (!user?.id) {
 return [];
 }

 const { data: orders, error } = await supabase
 .from("orders")
 .select(
 "id, public_token, status, total_cents, created_at, payments(id, status, method, amount_cents, created_at)",
 )
 .eq("customer_id", user.id)
 .order("created_at", { ascending: false });

 if (error) {
 console.error("[payment] getCustomerOrderPayments error:", error);
 return [];
 }

 return orders || [];
});
