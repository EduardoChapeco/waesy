import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import {
  getSSRClient,
  getServerIdentity,
  assertStoreAccess,
  assertLocationAccess,
  getAllowedLocationIds,
  assertWorkspaceModulePermission,
} from "@/lib/server-access";
import { requireAdmin } from "@/lib/server-access";
import { emitOrderNFeAutomated } from "@/services/fiscal-nfe.functions";
import { sendWhatsAppNotification } from "@/services/integrations.functions";
import { withDataPayload } from "@/services/cart-helpers";
import { recordLedgerEntryCore } from "@/services/immutable-ledger.functions";
import { DEFAULT_CANONICAL_TABLES } from "@/services/reservations.functions";
import { pushOrderUpdateToOriginMarketplace } from "@/lib/marketplace-vault.server";
import { generatePIN4, generateDeliveryToken } from "@/lib/tokens";
import { deductSuppliesForOrder } from "@/services/gastronomy-supplies.functions";

// ---------------------------------------------------------------------------
// Order status enum (shared between validator and domain logic)
// ---------------------------------------------------------------------------

import { ORDER_STATUS_VALUES } from "@/lib/order-constants";
export { ORDER_STATUS_VALUES };

// ---------------------------------------------------------------------------
// Handlers (decoupled for unit testing)
// ---------------------------------------------------------------------------

export interface OrderCostBreakdown {
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  platform_fee_percent: number;
  platform_fee_cents: number;
  gateway_fee_cents: number;
  seller_net_cents: number;
  settlement_status: "pending" | "settled" | "released";
  calculated_at: string;
  settled_at?: string | null;
}

export function calculateOrderFinancialSplit(
  order: {
    subtotal_cents?: number | null;
    shipping_cents?: number | null;
    total_cents?: number | null;
    discount_cents?: number | null;
  },
  commissionPercent: number = 0,
): OrderCostBreakdown {
  const subtotal = Math.max(0, order.subtotal_cents ?? 0);
  const shipping = Math.max(0, order.shipping_cents ?? 0);
  const total = Math.max(0, order.total_cents ?? subtotal + shipping);

  // Taxa de intermediação da plataforma sobre o subtotal de produtos (sem onerar o frete do entregador)
  const platformFeeCents = Math.round((subtotal * commissionPercent) / 100);

  // Taxa de processamento de meios de pagamento (Pix/Cartão estimada em 2%)
  const gatewayFeeCents = Math.round((total * 2) / 100);

  // Repasse líquido do seller
  const sellerNetCents = Math.max(0, total - platformFeeCents - gatewayFeeCents);

  return {
    subtotal_cents: subtotal,
    shipping_cents: shipping,
    total_cents: total,
    platform_fee_percent: commissionPercent,
    platform_fee_cents: platformFeeCents,
    gateway_fee_cents: gatewayFeeCents,
    seller_net_cents: sellerNetCents,
    settlement_status: "pending",
    calculated_at: new Date().toISOString(),
  };
}


export async function _listOrders(
  store_id: string,
  options?: { limit?: number; cursor?: string | null; locationId?: string | null; allowedLocationIds?: string[] | null }
) {
 const db = getServerClient();
 const safeLimit = Math.min(Math.max(options?.limit || 50, 1), 100);

 let query = db
  .from("orders")
  .select(
  `
  id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents, customer_id, customer_snapshot, created_at, shipping_method,
  shipping_address, channel_origin, origin_channel, location_id, driver_id, cost_breakdown, prep_started_at, ready_at, shipped_at, delivered_at, prep_time_sla_minutes, delivery_time_sla_minutes, table_identifier, notes, custom_fields,
  order_items ( id, variant_id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, selected_options, variant_attributes, notes )
  `,
  )
  .eq("store_id", store_id)
  .order("created_at", { ascending: false })
  .limit(safeLimit);

 if (options?.locationId) {
   query = query.eq("location_id", options.locationId);
 } else if (options?.allowedLocationIds && options.allowedLocationIds.length > 0) {
   query = query.in("location_id", options.allowedLocationIds);
 }

 if (options?.cursor) {
   query = query.lt("created_at", options.cursor);
 }

 const { data, error } = await query;

 if (error) throw error;
 return data || [];
}

export async function _getOrderById(orderId: string, store_id: string) {
 const db = getServerClient();

 const { data, error } = await db
 .from("orders")
 .select(
 `
 id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents,
 customer_id, customer_snapshot, created_at, shipping_method, shipping_address, channel_origin, origin_channel, location_id, driver_id, cost_breakdown, notes, custom_fields,
 prep_started_at, ready_at, shipped_at, delivered_at, prep_time_sla_minutes, delivery_time_sla_minutes, table_identifier,
 order_items ( id, variant_id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, selected_options, variant_attributes, notes ),
 shipments ( id, tracking_code, carrier_name, tracking_url, status, shipped_at, delivered_at )
 `,
 )
 .eq("id", orderId)
 .eq("store_id", store_id)
 .single();

 if (error) throw new Error("Pedido não encontrado");
 return data;
}

export async function _updateOrderStatus(
 orderId: string,
 status: (typeof ORDER_STATUS_VALUES)[number],
 store_id: string,
) {
 const db = getServerClient();

 const { data: order, error: orderError } = await db
 .from("orders")
 .select("id, order_number, customer_id, seller_id, public_token, total_cents, subtotal_cents, discount_cents, store_id, customer_snapshot, shipping_address")
 .eq("id", orderId)
 .eq("store_id", store_id)
 .single();
 if (orderError || !order) throw new Error("Pedido não encontrado ou acesso negado.");

 if (status === "cancelled") {
 // Phase 4: Atomic cancellation with stock and commission reversals
 const { error: rpcError } = await db.rpc("cancel_order", {
 p_order_id: orderId,
 p_reason: "Cancelado pelo administrador.",
 });

 if (rpcError) {
 throw new Error("Erro ao cancelar o pedido: " + rpcError.message);
 }

 // Garante estorno/clawback idempotente de comissões de vendedor e afiliado
 try {
   const [{ reverseTransactionalCommissionsServer }, { syncCommissionOnOrderStatusChange }] = await Promise.all([
     import("@/services/commission-orchestrator.server"),
     import("@/services/affiliate-ledger.functions"),
   ]);
   await reverseTransactionalCommissionsServer(db, {
     storeId: store_id,
     sourceType: "order",
     sourceId: orderId,
     orderId,
     reason: "Pedido cancelado pelo administrador.",
   });
   await syncCommissionOnOrderStatusChange({
     data: {
       orderId,
       newStatus: "cancelled",
       cancellationReason: "Cancelado pelo administrador.",
     },
   });
 } catch (revErr) {
   console.warn("[order.functions] Falha ao sincronizar estorno de comissões no cancelamento:", revErr);
 }

 // Notificar cliente se cadastrado
 if (order.customer_id) {
 try {
 await db.from("notifications").insert({
 user_id: order.customer_id,
 store_id: order.store_id || store_id || null,
 type: "order_cancelled",
 title: "Pedido Cancelado",
 message: `Seu pedido #${order.public_token.substring(0, 8)} foi cancelado e eventuais estornos foram processados.`,
 link_url: `/conta/pedidos/${order.id}`,
 is_read: false,
 });
 } catch (err) {
 console.error("[order.functions] Falha ao notificar cancelamento:", err);
 }
 }

 // Sincroniza cancelamento com KDS e marketplace de origem (iFood / Mercado Livre) em background
 await db
   .from("kds_orders")
   .update({ status: "cancelled", updated_at: new Date().toISOString() })
   .eq("order_id", orderId)
   .eq("store_id", store_id)
   .then(() => {}, () => {});

 void pushOrderUpdateToOriginMarketplace({
   storeId: store_id,
   orderId,
   targetStatus: "cancelled",
   cancellationReason: "Cancelado pelo administrador.",
 }).catch((err) => console.warn("[order.functions] Falha push cancelamento marketplace:", err));

 return { status: "ok" as const, message: "Pedido cancelado com sucesso." };
 }

 // 1. Transição Atômica de Estado ("Carimbou PAGO, não paga de novo")
 let isIdempotentReplay = false;
 const { data: atomicRes, error: rpcErr } = await db.rpc("transition_order_status_atomic", {
  p_order_id: orderId,
  p_store_id: store_id,
  p_new_status: status,
  p_reason: null,
  p_actor_id: null,
  p_idempotency_key: `order-status-${orderId}-${status}`,
 });

 if (rpcErr) {
  throw new Error(`Falha na transição de status do pedido: ${rpcErr.message}`);
 }
 if (atomicRes && typeof atomicRes === "object") {
  if (!(atomicRes as any).success) {
   throw new Error((atomicRes as any).message || "Transição de status inválida");
  }
  isIdempotentReplay = Boolean((atomicRes as any).is_idempotent_replay);
 }

 if (isIdempotentReplay) {
  return { status: "ok" as const, message: "O pedido já se encontra no status solicitado." };
 }

 const updatePayload: Record<string, any> = { status };
 if (status === "paid") {
  updatePayload.paid_at = new Date().toISOString();
  // Disparo em background da emissão automatizada de NF-e na confirmação de pagamento
  emitOrderNFeAutomated({ data: { orderId, storeId: store_id } })
   .then(async (res) => {
    if (res.success && res.invoice) {
     console.log(`[fiscal] NF-e #${res.invoice.nfe_number} emitida automaticamente no pagamento do pedido ${orderId}`);
    } else if (!res.success && res.reason) {
     try {
       const { error: qErr } = await db.from("fiscal_events_queue").insert({
         store_id,
         order_id: orderId,
         event_type: "nfe_emission_warning",
         status: "pending_action",
         payload: { order_id: orderId, reason: res.reason },
         created_at: new Date().toISOString(),
       });
       if (qErr) console.warn("[fiscal] Falha ao inserir fiscal_events_queue (warning):", qErr.message);
       const { error: nfeUpdErr } = await db.from("orders").update({ nfe_status: "pending_action" }).eq("id", orderId).eq("store_id", store_id);
       if (nfeUpdErr) console.warn("[fiscal] Falha ao atualizar orders.nfe_status:", nfeUpdErr.message);
     } catch (queueErr) {
       console.warn("[fiscal] Erro ao registrar fiscal_events_queue:", queueErr);
     }
    }
   })
   .catch(async (err) => {
    console.warn(`[fiscal] Background auto-emit (paid) aviso para o pedido ${orderId}:`, err);
    try {
      const { error: qErr } = await db.from("fiscal_events_queue").insert({
        store_id,
        order_id: orderId,
        event_type: "nfe_emission_error",
        status: "failed",
        payload: { order_id: orderId, error: String(err?.message || err) },
        created_at: new Date().toISOString(),
      });
      if (qErr) console.warn("[fiscal] Falha ao inserir fiscal_events_queue (error):", qErr.message);
      const { error: nfeUpdErr } = await db.from("orders").update({ nfe_status: "failed" }).eq("id", orderId).eq("store_id", store_id);
      if (nfeUpdErr) console.warn("[fiscal] Falha ao atualizar orders.nfe_status (failed):", nfeUpdErr.message);
    } catch (err) {
      console.warn("[order.functions] non-blocking operation failed:", err);
    }
   });
 }
 if (status === "paid" || status === "processing" || status === "kitchen_prep") {
   // Dedução BOM de insumos (idempotente; await evita cancelamento prematuro no Cloudflare Worker)
   try {
     await deductSuppliesForOrder({ data: { orderId } });
   } catch (bomErr) {
     console.warn("[order.functions] Aviso dedução BOM de insumos:", bomErr);
   }
 }

 // Sincronização bidirecional com kds_orders (preservando estações KDS)
 const kdsStatusMap: Record<string, string> = {
   processing: "preparing",
   kitchen_prep: "preparing",
   ready_for_pickup: "ready",
   delivered: "completed",
   completed: "completed",
   cancelled: "cancelled",
 };
 if (kdsStatusMap[status]) {
   await db
     .from("kds_orders")
     .update({ status: kdsStatusMap[status], updated_at: new Date().toISOString() })
     .eq("order_id", orderId)
     .eq("store_id", store_id)
     .then(() => {}, () => {});
 }

 if (status === "processing") {
  updatePayload.prep_started_at = new Date().toISOString();
  // Disparo em background da emissão automatizada de NF-e na separação (idempotente - checa duplicidade)
  emitOrderNFeAutomated({ data: { orderId, storeId: store_id } })
   .then(async (res) => {
    if (res.success && res.invoice) {
     console.log(`[fiscal] NF-e #${res.invoice.nfe_number} emitida automaticamente para o pedido ${orderId}`);
    } else if (!res.success && res.reason) {
     try {
       await db.from("fiscal_events_queue").insert({
         store_id,
         order_id: orderId,
         event_type: "nfe_emission_warning",
         status: "pending_action",
         payload: { order_id: orderId, reason: res.reason },
         created_at: new Date().toISOString(),
       });
       await db.from("orders").update({ nfe_status: "pending_action" }).eq("id", orderId);
     } catch (err) {
      console.warn("[order.functions] non-blocking operation failed:", err);
    }
    }
   })
   .catch(async (err) => {
    console.warn(`[fiscal] Background auto-emit (processing) aviso para o pedido ${orderId}:`, err);
    try {
      const { error: qErr } = await db.from("fiscal_events_queue").insert({
        store_id,
        order_id: orderId,
        event_type: "nfe_emission_error",
        status: "failed",
        payload: { order_id: orderId, error: String(err?.message || err) },
        created_at: new Date().toISOString(),
      });
      if (qErr) console.warn("[fiscal] Falha ao inserir fiscal_events_queue (error):", qErr.message);
      const { error: nfeUpdErr } = await db.from("orders").update({ nfe_status: "failed" }).eq("id", orderId).eq("store_id", store_id);
      if (nfeUpdErr) console.warn("[fiscal] Falha ao atualizar orders.nfe_status (failed):", nfeUpdErr.message);
    } catch (err) {
      console.warn("[order.functions] non-blocking operation failed:", err);
    }
   });
 }
 if (status === "shipped") updatePayload.shipped_at = new Date().toISOString();
 if (status === "delivered") updatePayload.delivered_at = new Date().toISOString();

 const { error } = await db
  .from("orders")
  .update(updatePayload)
  .eq("id", orderId)
  .eq("store_id", store_id);
 if (error) throw error;

 void pushOrderUpdateToOriginMarketplace({
   storeId: store_id,
   orderId,
   targetStatus: status,
 }).catch((err) => console.warn("[order.functions] Falha push status marketplace:", err));

 // ── Ledger Criptográfico SHA-256 — registra transições financeiras críticas ──
 // Qualquer transição financeira confirmável gera entrada imutável com hash encadeado
 if (status === "paid") {
  try {
   await recordLedgerEntryCore({
    transactionType: "order_payment",
    amountCents: order.total_cents ?? 0,
    receiverId: order.customer_id,
    storeId: order.store_id,
    referenceEntityType: "order",
    referenceEntityId: orderId,
    metadata: {
     order_public_token: order.public_token,
     previous_status: "processing",
     new_status: status,
     customer_id: order.customer_id,
    },
   });
  } catch (ledgerErr) {
   // Não bloqueia o fluxo — loga para investigação posterior
   console.error("[order.functions] Falha ao registrar no ledger imutável:", ledgerErr);
  }
 }

 // Notificar cliente sobre envio ou entrega
 if (order.customer_id && (status === "shipped" || status === "delivered" || status === "paid")) {
 const titlesMap: Record<string, string> = {
 paid: "Pagamento Confirmado",
 shipped: "Pedido a Caminho",
 delivered: "Pedido Entregue",
 };
 const msgsMap: Record<string, string> = {
 paid: `O pagamento do seu pedido #${order.public_token.substring(0, 8)} foi aprovado!`,
 shipped: `Seu pedido #${order.public_token.substring(0, 8)} foi despachado e está a caminho.`,
 delivered: `Seu pedido #${order.public_token.substring(0, 8)} foi entregue com sucesso!`,
 };

 if (titlesMap[status]) {
 try {
 await db.from("notifications").insert({
 user_id: order.customer_id,
 store_id: order.store_id || store_id || null,
 type: `order_${status}`,
 title: titlesMap[status],
 message: msgsMap[status],
 link_url: `/conta/pedidos/${order.id}`,
 is_read: false,
 });

 // Notificação transacional WhatsApp (se a loja tiver WhatsApp Cloud API ativa)
 const recipientPhone = (order as any).customer_snapshot?.phone || ((order as any).shipping_address as any)?.phone;
 if (recipientPhone && msgsMap[status]) {
   sendWhatsAppNotification({
     storeId: store_id,
     recipientPhone,
     messageText: msgsMap[status],
   }).catch((waErr) => console.warn(`[order.functions] Falha ao enviar WhatsApp para ${recipientPhone}:`, waErr));
 }
 } catch (err) {
 console.error("[order.functions] Falha ao notificar cliente:", err);
 }
 }
 }

 if (["paid", "processing", "ready_for_pickup", "shipped", "delivered"].includes(status)) {
   try {
     const { deductSuppliesForOrder } = await import("./gastronomy-supplies.functions");
     await deductSuppliesForOrder({ data: { orderId } });
   } catch (suppliesErr) {
     console.warn("[order.functions] Falha defensiva na dedução de insumos:", suppliesErr);
   }
 }

 // Propagação canônica de comissões (vendedor + afiliado) em pagamento/entrega/estorno
 if (["paid", "delivered"].includes(status)) {
   try {
     const sellerId = (order as any).seller_id as string | null;
     if (sellerId) {
       const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
       await recordTransactionalCommissionServer(db, {
         storeId: store_id,
         employeeId: sellerId,
         sourceType: "order",
         sourceId: orderId,
         orderId,
         grossBaseCents: Number((order as any).subtotal_cents ?? order.total_cents ?? 0),
         discountCents: Number((order as any).discount_cents ?? 0),
         idempotencyKey: `order:${orderId}:${sellerId}`,
       });
     }
     const { syncCommissionOnOrderStatusChange } = await import("@/services/affiliate-ledger.functions");
     await syncCommissionOnOrderStatusChange({
       data: { orderId, newStatus: status },
     });
   } catch (commErr) {
     console.warn("[order.functions] Falha ao propagar comissão do pedido:", commErr);
   }
 } else if (["refunded", "returned"].includes(status)) {
   try {
     const [{ reverseTransactionalCommissionsServer }, { syncCommissionOnOrderStatusChange }] = await Promise.all([
       import("@/services/commission-orchestrator.server"),
       import("@/services/affiliate-ledger.functions"),
     ]);
     await reverseTransactionalCommissionsServer(db, {
       storeId: store_id,
       sourceType: "order",
       sourceId: orderId,
       orderId,
       reason: `Pedido alterado para ${status}`,
     });
     await syncCommissionOnOrderStatusChange({
       data: { orderId, newStatus: status, cancellationReason: `Pedido ${status}` },
     });
   } catch (revErr) {
     console.warn("[order.functions] Falha ao estornar comissão do pedido:", revErr);
   }
 }

 return { status: "ok" as const, message: "Status do pedido atualizado." };
}

// ---------------------------------------------------------------------------
// Server Functions
// ---------------------------------------------------------------------------

export const listOrders = createServerFn({ method: "GET" })
  .validator((input?: { limit?: number; cursor?: string | null; locationId?: string | null }) => input || {})
  .handler(async ({ data }) => {
    try {
      const { limit, cursor, locationId } = data || {};
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations", "kitchen", "cook", "waiter", "logistics"]);
      if (!identity.store_id) return [];
      if (locationId) {
        assertLocationAccess(identity, locationId);
      }
      const allowedLocationIds = getAllowedLocationIds(identity);

      const result = await _listOrders(identity.store_id, {
        limit,
        cursor,
        locationId: locationId || null,
        allowedLocationIds,
      });
      return result || [];
    } catch (e: unknown) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[order.functions] listOrders:", e instanceof Error ? e.message : String(e));
      return [];
    }
  });

export const getOrderById = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
 .handler(async ({ data: { orderId } }) => {
 try {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations", "kitchen", "cook", "waiter", "logistics"]);
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const data = await _getOrderById(orderId, identity.store_id);
 if ((data as any)?.location_id) {
   assertLocationAccess(identity, (data as any).location_id);
 }
 return data;
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error("[order.functions] getOrderById:", e instanceof Error ? e.message : String(e));
 throw new Error((e instanceof Error ? e.message : String(e)) || "Pedido não encontrado.");
 }
 });

export const updateOrderStatus = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 orderId: z.string().min(1),
 status: z.enum(ORDER_STATUS_VALUES),
 }),
 ),
 )
 .handler(async ({ data: { orderId, status } }) => {
 try {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations", "kitchen", "cook", "logistics"]);
 if (!identity.store_id) throw new Error("Contexto de loja inválido");
 const permAction =
   status === "cancelled"
     ? "cancel_order"
     : status === "refunded"
       ? "refund_order"
       : "update_status";
 await assertWorkspaceModulePermission(identity, "pedidos_operacoes", permAction);
 const db = getServerClient();
 const { data: existingOrder } = await db
   .from("orders")
   .select("location_id")
   .eq("id", orderId)
   .eq("store_id", identity.store_id)
   .maybeSingle();
 if (existingOrder?.location_id) {
   assertLocationAccess(identity, existingOrder.location_id);
 }

 return await _updateOrderStatus(orderId, status, identity.store_id);
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error(
 "[order.functions] updateOrderStatus:",
 e instanceof Error ? e.message : String(e),
 );
 throw new Error(e instanceof Error ? e.message : "Erro ao atualizar pedido.");
 }
 });

export const listPayments = createServerFn({ method: "GET" }).handler(async () => {
 try {
 // SECURITY FIX: Enforce administrative authorization
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const db = getServerClient();

 const { data, error } = await db
 .from("orders")
 .select(
 `
 id, public_token, status, total_cents, customer_snapshot, created_at
 `,
 )
 .eq("store_id", identity.store_id)
 .in("status", ["awaiting_payment", "payment_processing", "paid"])
 .order("created_at", { ascending: false });

 if (error) throw error;

 return data || [];
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error("[order.functions] listPayments:", e instanceof Error ? e.message : String(e));
 throw new Error("Erro ao buscar pagamentos.");
 }
});

// ---------------------------------------------------------------------------
// Customer-facing: fetch orders for the logged-in customer
// ---------------------------------------------------------------------------

export const listCustomerOrders = createServerFn({ method: "GET" }).handler(async () => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();

 if (!user) return [];

 const { data, error } = await ssrClient
 .from("orders")
      .select(
        `
        id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents,
        shipping_method, custom_fields, created_at, store_id,
        stores:store_id ( id, name, slug, logo_url ),
        order_items ( id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, image_url, selected_options )
        `,
      )
      .eq("customer_id", user.id)
 .order("created_at", { ascending: false });

 if (error) {
 console.warn("[order.functions] listCustomerOrders query error:", error);
 return [];
 }

 return (data || []).map((order: any) => ({
      ...order,
      store_name: (order.stores as any)?.name || (Array.isArray(order.stores) ? (order.stores as any)[0]?.name : null),
      store_slug: order.stores?.slug || null,
      store_logo_url: order.stores?.logo_url || null,
 order_items:
 order.order_items?.map((item: any) => ({
 ...item,
 unit_price_cents: item.unit_price_cents ?? item.price_snapshot_cents ?? 0,
 total_cents:
 item.total_cents ??
 (item.unit_price_cents ?? item.price_snapshot_cents ?? 0) * (item.qty ?? 1),
 })) || [],
 }));
 } catch (e: unknown) {
 console.warn(
 "[order.functions] listCustomerOrders fallback:",
 e instanceof Error ? e.message : String(e),
 );
 return [];
 }
});

export const getCustomerOrder = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
 .handler(async ({ data: { orderId } }) => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();

 if (!user) throw new Error("Não autenticado");

 const { data: order, error } = await ssrClient
 .from("orders")
      .select(
        `
        id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents,
        customer_snapshot, shipping_method, shipping_address, store_id,
        cancelled_at, cancellation_reason, created_at, updated_at,
        stores:store_id ( id, name, slug, logo_url, phone ),
        order_items ( id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, image_url, selected_options, variant_attributes, notes ),
        payments ( id, method, status, amount_cents, receipt_url, receipt_status )
        `,
      )
      .eq("id", orderId)
      .eq("customer_id", user.id)
 .single();

 if (error) throw error;

 return {
      ...order,
      store: order.stores || null,
      store_name: (order.stores as any)?.name || (Array.isArray(order.stores) ? (order.stores as any)[0]?.name : null),
      order_items:
 order.order_items?.map((item: any) => ({
 ...item,
 unit_price_cents: item.unit_price_cents ?? item.price_snapshot_cents ?? 0,
 total_cents:
 item.total_cents ??
 (item.unit_price_cents ?? item.price_snapshot_cents ?? 0) * (item.qty ?? 1),
 })) || [],
 };
 } catch (e: unknown) {
 console.error(
 "[order.functions] getCustomerOrder:",
 e instanceof Error ? e.message : String(e),
 );
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao buscar detalhes do pedido.",
 );
 }
 });

export const listOrdersAwaitingShippingQuote = createServerFn({ method: "GET" }).handler(
 async () => {
 try {
 const adminAuth = await requireAdmin().catch(() => null);
 const identity = await getServerIdentity();
 const effectiveStoreId = adminAuth?.store_id || identity.store_id || identity.memberships?.[0]?.store_id;
 if (!effectiveStoreId) return [];

 const db = getServerClient();
 const { data, error } = await db
 .from("orders")
 .select(
 `
 id, public_token, status, subtotal_cents, discount_cents, total_cents,
 customer_snapshot, shipping_address, created_at, shipping_method
 `,
 )
 .eq("store_id", effectiveStoreId)
 .eq("status", "awaiting_shipping_quote")
 .order("created_at", { ascending: true });

 if (error) {
 console.warn("[order.functions] listOrdersAwaitingShippingQuote warning:", error);
 return [];
 }
 return data || [];
 } catch (e: unknown) {
 console.warn("[order.functions] listOrdersAwaitingShippingQuote fallback to empty:", e);
 return [];
 }
 },
);

export const updateOrderShippingQuote = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 orderId: z.string().min(1),
 shippingCents: z.number().int().min(0),
 }),
 ),
 )
 .handler(async ({ data: { orderId, shippingCents } }) => {
 try {
 const adminAuth = await requireAdmin();
 const identity = await getServerIdentity();
 const effectiveStoreId = adminAuth.store_id || identity.store_id || identity.memberships?.[0]?.store_id;
 if (!effectiveStoreId) throw new Error("Contexto de loja inválido");

 const db = getServerClient();

 // Load current order
 const { data: order, error: orderError } = await db
 .from("orders")
 .select("id, subtotal_cents, discount_cents")
 .eq("id", orderId)
 .eq("store_id", effectiveStoreId)
 .single();

 if (orderError || !order) throw new Error("Pedido não encontrado");

 // Recalculate total
 const newTotal = order.subtotal_cents + shippingCents - order.discount_cents;

 // Update order status to awaiting_payment, set shipping_cents and total_cents
 const { error: updateError } = await db
 .from("orders")
 .update({
 shipping_cents: shippingCents,
 total_cents: newTotal >= 0 ? newTotal : 0,
 status: "awaiting_payment",
 })
 .eq("id", orderId);

 if (updateError) throw updateError;

 // Update associated payment amount
 const { error: payError } = await db
 .from("payments")
 .update({
 amount_cents: newTotal >= 0 ? newTotal : 0,
 })
 .eq("order_id", orderId);

 if (payError) throw payError;

 return { status: "success" as const };
 } catch (e: unknown) {
 console.error("[order.functions] updateOrderShippingQuote error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao atualizar frete do pedido.",
 );
 }
 });

// ---------------------------------------------------------------------------
// Customer-facing: get payment instructions (PIX key, instructions) for order
// Tenant-safe: reads store_id from the order, then fetches store config via
// service role. Customers cannot read the stores table directly via RLS.
// ---------------------------------------------------------------------------

export const getOrderPaymentInstructions = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
 .handler(async ({ data: { orderId } }) => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();
 if (!user) throw new Error("Não autenticado");

 const db = getServerClient();

 // Verify ownership via SSR client (RLS enforces customer_id = user.id)
 const { data: order, error: orderError } = await ssrClient
 .from("orders")
 .select("id, store_id")
 .eq("id", orderId)
 .eq("customer_id", user.id)
 .single();

 if (orderError || !order) throw new Error("Pedido não encontrado");

 // Fetch store payment config via service role (stores table not exposed to customer RLS)
 const { data: store } = await db
 .from("stores")
 .select("pix_key, payment_instructions")
 .eq("id", order.store_id)
 .single();

 return {
 status: "ok" as const,
 data: {
 pix_key: store?.pix_key ?? null,
 payment_instructions: store?.payment_instructions ?? null,
 },
 };
 } catch (e: unknown) {
 console.error("[order.functions] getOrderPaymentInstructions:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao buscar instruções de pagamento.",
 );
 }
 });
export const requestOrderReturn = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({ orderId: z.string().min(1), reason: z.string().min(5, "Motivo muito curto") }),
 ),
 )
 .handler(async ({ data: { orderId, reason } }) => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();
 if (!user) throw new Error("Não autenticado");

 // Verify ownership and status
 const { data: order, error: orderError } = await ssrClient
 .from("orders")
 .select("id, status, store_id")
 .eq("id", orderId)
 .eq("customer_id", user.id)
 .single();

 if (orderError || !order) throw new Error("Pedido não encontrado");
 if (order.status !== "delivered")
 throw new Error("Apenas pedidos entregues podem ser devolvidos/trocados.");

 const db = getServerClient();
 const { error: updateError } = await db
 .from("orders")
 .update({ status: "return_requested" })
 .eq("id", orderId);

 if (updateError) throw updateError;

 // 2. Cria solicitação formal de RMA / Devolução
 const { error: rmaInsertErr } = await db.from("rma_requests").insert({
 store_id: order.store_id,
 customer_id: user.id,
 order_id: orderId,
 type: "refund",
 status: "requested",
 notes: "Motivo informado pelo cliente: " + reason,
 });
 if (rmaInsertErr) {
 throw new Error(`Falha ao registrar solicitação de devolução (RMA): ${rmaInsertErr.message}`);
 }

 return { status: "success" as const };
 } catch (e: unknown) {
 console.error("[order.functions] requestOrderReturn:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao solicitar devolução.",
 );
 }
 });

export const updateOrderShipment = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 orderId: z.string().min(1),
 trackingCode: z.string().min(1, "Código de rastreamento é obrigatório"),
 carrierName: z.string().optional(),
 trackingUrl: z.string().optional(),
 newStatus: z.enum(["shipped", "delivered"]).optional(),
 }),
 ),
 )
 .handler(async ({ data: { orderId, trackingCode, carrierName, trackingUrl, newStatus } }) => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();
 if (!user) throw new Error("Não autorizado");

 const { getServerIdentity } = await import("@/lib/server-access");
 const identity = await getServerIdentity();
 const db = getServerClient();

 if (
 !identity.store_id ||
 !["owner", "admin", "manager", "logistics"].includes(identity.role)
 ) {
 throw new Error("Acesso negado");
 }

 const statusToApply = newStatus || "shipped";
 const shipmentStatus = statusToApply === "delivered" ? "delivered" : "in_transit";

 // 1. Insert into shipments table
 const { data: shipment, error: shipmentError } = await db
 .from("shipments")
 .insert({
 store_id: identity.store_id,
 order_id: orderId,
 tracking_code: trackingCode,
 carrier_name: carrierName || "Transportadora",
 tracking_url: trackingUrl || "",
 status: shipmentStatus,
 shipped_at: new Date().toISOString(),
 delivered_at: statusToApply === "delivered" ? new Date().toISOString() : null,
 })
 .select()
 .single();

 if (shipmentError) throw shipmentError;

 // 2. Update order status
 const updateData: Record<string, any> = {
 status: statusToApply,
 updated_at: new Date().toISOString(),
 };
 if (statusToApply === "shipped") updateData.shipped_at = new Date().toISOString();
 if (statusToApply === "delivered") updateData.delivered_at = new Date().toISOString();

 const { data, error } = await db
 .from("orders")
 .update(updateData)
 .eq("id", orderId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw error;

 void pushOrderUpdateToOriginMarketplace({
  storeId: identity.store_id,
  orderId,
  targetStatus: statusToApply,
  trackingCode,
  carrierName: carrierName || "Transportadora",
  trackingUrl: trackingUrl || undefined,
 }).catch((err) => console.warn("[order.functions] Falha push rastreio:", err));

 if (statusToApply === "delivered") {
   try {
     if ((data as any)?.seller_id) {
       const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
       await recordTransactionalCommissionServer(db, {
         storeId: identity.store_id,
         employeeId: (data as any).seller_id,
         sourceType: "order",
         sourceId: orderId,
         orderId,
         grossBaseCents: Number((data as any).subtotal_cents ?? (data as any).total_cents ?? 0),
         discountCents: Number((data as any).discount_cents ?? 0),
         actorId: identity.id,
         actorRole: identity.role ?? "logistics",
         idempotencyKey: `order:${orderId}:${(data as any).seller_id}`,
       });
     }
     const { syncCommissionOnOrderStatusChange } = await import("@/services/affiliate-ledger.functions");
     await syncCommissionOnOrderStatusChange({
       data: { orderId, newStatus: "delivered" },
     });
   } catch (commErr) {
     console.warn("[order.functions] Falha ao propagar comissão na entrega:", commErr);
   }
 }

 return data;
 } catch (e: unknown) {
 console.error("[order.functions] updateOrderShipment error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao atualizar rastreamento do pedido.",
 );
 }
 });

export const editOrderItems = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 orderId: z.string().min(1),
 newItems: z.array(
 z.object({
 variant_id: z.string().min(1),
 product_title: z.string(),
 qty: z.number().int().min(1),
 }),
 ),
 }),
 ),
 )
 .handler(async ({ data: { orderId, newItems } }) => {
 try {
 const ssrClient = await getSSRClient();
 const {
 data: { user },
 } = await ssrClient.auth.getUser();
 if (!user) throw new Error("Não autorizado");

 const { getServerIdentity } = await import("@/lib/server-access");
 const identity = await getServerIdentity();
 const db = getServerClient();

 if (!identity.store_id || !["owner", "admin", "manager"].includes(identity.role)) {
 throw new Error("Acesso negado");
 }

 const { data, error } = await db.rpc("admin_modify_order_items", {
 p_order_id: orderId,
 p_new_items: newItems,
 });

 if (error) throw error;

 return data;
 } catch (e: unknown) {
 console.error("[order.functions] editOrderItems error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao editar itens do pedido.",
 );
 }
 });

// ---------------------------------------------------------------------------
// Recibos (Receipt)
// ---------------------------------------------------------------------------

export const getOrderForReceipt = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ id: z.string().min(1) })))
 .handler(async ({ data: { id } }) => {
 try {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, [
   "owner",
   "admin",
   "manager",
   "seller",
   "waiter",
   "garcom",
   "cashier",
   "caixa",
   "atendente",
 ]);

 const db = getServerClient();
 const { data, error } = await db
 .from("orders")
 .select(
 `
 id, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents,
 customer_snapshot, created_at, shipping_method,
 order_items ( id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, selected_options )
 `,
 )
 .eq("id", id)
 .eq("store_id", identity.store_id)
 .single();
 if (error) throw new Error("Pedido não encontrado");
 return data;
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error("[order.functions] getOrderForReceipt error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao carregar recibo do pedido.",
 );
 }
 });

export const assignDriverToOrder = createServerFn({ method: "POST" })
 .validator(withDataPayload(z.object({ orderId: z.string().min(1), driverId: z.string().min(1) })))
 .handler(async ({ data: { orderId, driverId } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

 // 1. Create the shipment entry
 const { error: dispatchErr } = await supabase.from("shipments").insert({
 store_id: identity.store_id,
 order_id: orderId,
 status: "shipped",
 notes: driverId ? `Entregador ID: ${driverId}` : "Despachado",
 shipped_at: new Date().toISOString(),
 });

 if (dispatchErr) throw new Error("Erro ao criar tentativa de despacho: " + dispatchErr.message);

 // 2. Update the order
 const { error: orderErr } = await supabase
 .from("orders")
 .update({ driver_id: driverId, status: "shipped", updated_at: new Date().toISOString() })
 .eq("id", orderId)
 .eq("store_id", identity.store_id);

 if (orderErr) throw new Error("Erro ao atualizar o status do pedido: " + orderErr.message);

 return { success: true };
 });

export const respondToDispatch = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 dispatchId: z.string().min(1),
 response: z.enum(["accepted", "rejected", "failed", "delivered"]),
 reason: z.string().optional(),
 }),
 ),
 )
 .handler(async ({ data: { dispatchId, response, reason } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "logistics"]);

 const payload: any = {
 status: response,
 updated_at: new Date().toISOString(),
 };

 if (response === "accepted" || response === "rejected") {
 payload.responded_at = payload.updated_at;
 }
 if (response === "failed" || response === "delivered") {
 payload.completed_at = payload.updated_at;
 }
 if (reason) payload.failure_reason = reason;

 const { error } = await supabase
 .from("shipments")
 .update(payload)
 .eq("id", dispatchId)
 .eq("store_id", identity.store_id);

 if (error) throw new Error("Erro ao registrar resposta do entregador: " + error.message);

 return { success: true };
 });

export const closePdvComanda = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().min(1),
        paymentMethod: z.enum(["cash", "pix", "card", "token"]),
      }),
    ),
  )
  .handler(async ({ data: { orderId, paymentMethod } }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, [
        "owner",
        "admin",
        "manager",
        "gerente",
        "seller",
        "cashier",
        "caixa",
        "atendente",
      ]);
      await assertWorkspaceModulePermission(identity, "comandas", "finalize");

      const db = getServerClient();

      // 1. Fetch order with items
      const { data: order, error: orderError } = await db
        .from("orders")
        .select(`
          id, status, total_cents, subtotal_cents, discount_cents, seller_id, table_identifier, store_id, customer_id, customer_snapshot,
          order_items ( id, variant_id, qty, product_title, variant_sku )
        `)
        .eq("id", orderId)
        .eq("store_id", identity.store_id)
        .single();

      if (orderError || !order) throw new Error("Comanda não encontrada.");

      // Guard de idempotência para retry seguro (COM-P1-01)
      if ((order as any).status === "paid") {
        return { success: true, replayed: true };
      }

      // 2. Update order status to 'paid'
      const { error: updateError } = await db
        .from("orders")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          delivered_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderId);

      if (updateError) throw updateError;

      // 3. Register payment in payments table
      const dbPaymentMethod =
        paymentMethod === "pix"
          ? "pix"
          : paymentMethod === "card"
            ? "credit_card"
            : "manual";

      const deterministicPayKey = `comanda_pay_${orderId}`;
      const { data: existingPayment } = await db
        .from("payments")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("idempotency_key", deterministicPayKey)
        .limit(1)
        .maybeSingle();

      if (!existingPayment?.id) {
        const { error: payErr } = await db
          .from("payments")
          .insert({
            order_id: orderId,
            store_id: identity.store_id,
            method: dbPaymentMethod,
            status: "paid",
            amount_cents: order.total_cents || 0,
            idempotency_key: deterministicPayKey,
            paid_at: new Date().toISOString(),
            provider_name: `PDV Comanda (${paymentMethod.toUpperCase()})`,
          });
        if (payErr) {
          console.error("[closePdvComanda] Erro ao registrar payment:", payErr.message);
        }
      }

      // 4. Se houver caixa aberto, lançar entrada no caixa físico (idempotente por order_id)
      const [{ data: activeRegister }, { data: existingCashEntry }] = await Promise.all([
        db
          .from("cash_registers")
          .select("id")
          .eq("store_id", identity.store_id)
          .eq("status", "open")
          .maybeSingle(),
        db
          .from("cash_register_entries")
          .select("id")
          .eq("order_id", orderId)
          .eq("entry_type", "sale")
          .limit(1)
          .maybeSingle(),
      ]);

      if (activeRegister && !existingCashEntry?.id) {
        const { error: regErr } = await db
          .from("cash_register_entries")
          .insert({
            cash_register_id: activeRegister.id,
            order_id: orderId,
            amount_cents: order.total_cents || 0,
            entry_type: "sale",
            payment_method: paymentMethod,
            notes: `Comanda ${order.table_identifier || orderId.slice(0, 8)} (${paymentMethod.toUpperCase()})`,
            created_by: identity.id,
          });
        if (regErr) {
          console.error("[closePdvComanda] Erro ao registrar no caixa:", regErr.message);
        }
      }

      // 5. Inserir em financial_transactions (DRE da Loja) de forma idempotente
      const { data: existingFinTx } = await db
        .from("financial_transactions")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("order_id", orderId)
        .eq("type", "revenue_pos_sale")
        .limit(1)
        .maybeSingle();

      if (!existingFinTx?.id) {
        const { error: finErr } = await db
          .from("financial_transactions")
          .insert({
            store_id: identity.store_id,
            type: "revenue_pos_sale",
            amount_cents: order.total_cents || 0,
            order_id: orderId,
            description: `Comanda ${order.table_identifier || orderId.slice(0, 8)} - Salão`,
            category: "Vendas de Salão (Comandas)",
            reference_date: new Date().toISOString().split("T")[0],
            created_by: identity.id,
          });
        if (finErr) {
          console.error("[closePdvComanda] Erro ao registrar transação financeira:", finErr.message);
        }
      }

      // 5B. Propagar comissão de salão/PDV segundo política SSOT (idempotente)
      try {
        const sellerId = (order as any).seller_id || identity.id;
        if (sellerId) {
          const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
          await recordTransactionalCommissionServer(db, {
            storeId: identity.store_id,
            employeeId: sellerId,
            sourceType: "pdv",
            sourceId: orderId,
            orderId,
            grossBaseCents: Number((order as any).subtotal_cents ?? order.total_cents ?? 0),
            discountCents: Number((order as any).discount_cents ?? 0),
            actorId: identity.id,
            actorRole: identity.role ?? "seller",
            idempotencyKey: `pdv:${orderId}:${sellerId}`,
            metadata: { channel: "pdv_comanda", payment_method: paymentMethod },
          });
        }
      } catch (commErr: any) {
        console.warn("[closePdvComanda] Erro ao propagar comissão da comanda:", commErr?.message);
      }

      // 6. Baixa física de estoque e movimentações
      const orderItems = (order.order_items as any[]) || [];
      for (const item of orderItems) {
        if (item.variant_id && item.qty) {
          try {
            await db
              .from("stock_movements")
              .insert({
                variant_id: item.variant_id,
                store_id: identity.store_id,
                movement_type: "sale",
                qty: -1 * Math.abs(item.qty),
                reference_type: "order",
                reference_id: orderId,
                channel_source: "pdv",
                note: `Venda Comanda ${order.table_identifier || orderId.slice(0, 8)}: ${item.product_title}`,
                actor_id: identity.id,
              });
          } catch (err) {
      console.warn("[order.functions] non-blocking operation failed:", err);
    }

          // Abater saldo em product_variants
          const { data: currentVar } = await db
            .from("product_variants")
            .select("stock_on_hand")
            .eq("id", item.variant_id)
            .maybeSingle();

          if (currentVar && currentVar.stock_on_hand != null) {
            try {
              await db
                .from("product_variants")
                .update({
                  stock_on_hand: Number(currentVar.stock_on_hand) - Math.abs(item.qty),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", item.variant_id);
            } catch (err) {
      console.warn("[order.functions] non-blocking operation failed:", err);
    }
          }
        }
      }

      // Dedução técnica de insumos e matérias-primas da cozinha (Gastronomia BOM & Kardex)
      try {
        const { deductSuppliesForOrder } = await import("./gastronomy-supplies.functions");
        await deductSuppliesForOrder({ data: { orderId } });
      } catch (suppliesErr: any) {
        console.warn("[closePdvComanda] Falha defensiva ao abater insumos da cozinha:", suppliesErr.message);
      }

      // Atualização de fidelidade e histórico no CRM do cliente
      if (order.customer_id) {
        try {
          const { data: customer } = await db
            .from("customers_crm")
            .select("total_orders, total_spent_cents")
            .eq("id", order.customer_id)
            .single();

          if (customer) {
            await db
              .from("customers_crm")
              .update({
                total_orders: (customer.total_orders || 0) + 1,
                total_spent_cents: (customer.total_spent_cents || 0) + (order.total_cents || 0),
                last_order_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              .eq("id", order.customer_id);
          }
        } catch (crmErr: any) {
          console.warn("[closePdvComanda] Erro defensivo ao atualizar CRM do cliente:", crmErr.message);
        }
      }

      // 7. Ledger Criptográfico SHA-256 — PDV Comanda Liquidada
      try {
        await recordLedgerEntryCore({
          transactionType: "order_payment",
          amountCents: order.total_cents ?? 0,
          storeId: order.store_id ?? identity.store_id,
          referenceEntityType: "order",
          referenceEntityId: orderId,
          actorId: identity.id,
          actorRole: identity.role ?? "seller",
          metadata: {
            payment_method: paymentMethod,
            table_identifier: order.table_identifier,
            pdv_close: true,
          },
        });
      } catch (ledgerErr) {
        console.error("[order.functions] Falha no ledger da comanda PDV:", ledgerErr);
      }

      return { success: true };
    } catch (e: unknown) {
      console.error("[order.functions] closePdvComanda error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao liquidar comanda.",
      );
    }
  });

export const getSalonTablesOverview = createServerFn({ method: "GET" })
  .handler(async () => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);

    const db = getServerClient();
    const todayStr = new Date().toISOString().split("T")[0];

    // 1. Informações da Loja
    const { data: store } = await db
      .from("stores")
      .select("id, name, slug, settings")
      .eq("id", identity.store_id)
      .single();

    const storeSettings = (store?.settings as any) || {};

    // 2. Planta do Salão 2D (SSOT compartilhado com Reservas)
    const { data: floorPlan } = await db
      .from("store_floor_plans")
      .select("tables, grid_cols, grid_rows, name")
      .eq("store_id", identity.store_id)
      .eq("name", "Salão Principal")
      .maybeSingle();

    const rawFloorPlanTables: Array<{
      id: string;
      label: string;
      seats?: number;
      shape?: string;
      col?: number;
      row?: number;
    }> =
      Array.isArray(floorPlan?.tables) && (floorPlan.tables as any).length > 0
        ? (floorPlan.tables as any)
        : (DEFAULT_CANONICAL_TABLES as any);

    // 3. Pedidos em aberto vinculados a mesas/comandas
    const { data: activeOrders } = await db
      .from("orders")
      .select(`
        id, public_token, status, origin_type, table_identifier, subtotal_cents, total_cents, created_at, customer_id, customer_snapshot,
        order_items ( id, product_title, qty, total_cents, selected_options )
      `)
      .eq("store_id", identity.store_id)
      .in("origin_type", ["pdv", "table", "counter", "totem"])
      .not("status", "in", '("cancelled","refunded","paid","completed")')
      .order("created_at", { ascending: false });

    // 4. Reservas de hoje
    const { data: reservations } = await db
      .from("store_table_reservations")
      .select("*")
      .eq("store_id", identity.store_id)
      .eq("reservation_date", todayStr)
      .in("status", ["pending", "confirmed"])
      .order("reservation_time", { ascending: true });

    const ordersByTable = new Map<string, any>();
    (activeOrders || []).forEach((ord) => {
      if (!ord.table_identifier) return;
      const raw = ord.table_identifier.trim();
      const normalized = raw.replace(/^Mesa\s+/i, "");
      if (!ordersByTable.has(raw)) ordersByTable.set(raw, ord);
      if (!ordersByTable.has(normalized)) ordersByTable.set(normalized, ord);
    });

    const reservationsByTable = new Map<string, any>();
    (reservations || []).forEach((res) => {
      if (!res.assigned_table) return;
      const raw = res.assigned_table.trim();
      const normalized = raw.replace(/^Mesa\s+/i, "");
      if (!reservationsByTable.has(raw)) reservationsByTable.set(raw, res);
      if (!reservationsByTable.has(normalized)) reservationsByTable.set(normalized, res);
    });

    const now = Date.now();
    const mappedTableLabels = new Set<string>();

    const tables = rawFloorPlanTables.map((t, idx) => {
      const label = t.label || `Mesa ${idx + 1 < 10 ? `0${idx + 1}` : idx + 1}`;
      const cleanNum = label.replace(/^Mesa\s+/i, "").trim();
      const pad = cleanNum.length === 1 ? `0${cleanNum}` : cleanNum;

      mappedTableLabels.add(label);
      mappedTableLabels.add(cleanNum);
      mappedTableLabels.add(pad);
      mappedTableLabels.add(t.id);

      const activeOrder =
        ordersByTable.get(label) ||
        ordersByTable.get(cleanNum) ||
        ordersByTable.get(pad) ||
        ordersByTable.get(t.id);

      const reservation =
        reservationsByTable.get(label) ||
        reservationsByTable.get(cleanNum) ||
        reservationsByTable.get(pad) ||
        reservationsByTable.get(t.id);

      let status: "free" | "occupied" | "awaiting_payment" | "delayed" | "reserved" = "free";
      let elapsedMinutes = 0;
      let totalCents = 0;
      let itemsCount = 0;
      let orderId: string | null = null;

      if (activeOrder) {
        orderId = activeOrder.id;
        totalCents = activeOrder.total_cents || 0;
        itemsCount = (activeOrder.order_items || []).reduce(
          (acc: number, item: any) => acc + (item.qty || 1),
          0,
        );
        const orderTime = new Date(activeOrder.created_at).getTime();
        elapsedMinutes = Math.max(0, Math.floor((now - orderTime) / (1000 * 60)));

        if (["payment_processing", "awaiting_payment", "ready_for_pickup"].includes(activeOrder.status)) {
          status = "awaiting_payment";
        } else if (
          elapsedMinutes >= 40 &&
          ["pending", "processing", "kitchen_prep"].includes(activeOrder.status)
        ) {
          status = "delayed";
        } else {
          status = "occupied";
        }
      } else if (reservation) {
        status = "reserved";
      }

      return {
        id: t.id,
        label,
        table_number: pad || label,
        seats: t.seats || 4,
        shape: t.shape || "square",
        col: t.col || (idx % 4) + 1,
        row: t.row || Math.floor(idx / 4) + 1,
        status,
        elapsed_minutes: elapsedMinutes,
        total_cents: totalCents,
        items_count: itemsCount,
        order_id: orderId,
        order: activeOrder || null,
        reservation: reservation || null,
      };
    });

    // 5. Garantir que comandas ativas fora da planta apareçam dinamicamente
    (activeOrders || []).forEach((ord) => {
      const raw = (ord.table_identifier || "").trim();
      const cleanNum = raw.replace(/^Mesa\s+/i, "");
      if (raw && !mappedTableLabels.has(raw) && !mappedTableLabels.has(cleanNum)) {
        const orderTime = new Date(ord.created_at).getTime();
        const elapsedMinutes = Math.max(0, Math.floor((now - orderTime) / (1000 * 60)));
        const itemsCount = (ord.order_items || []).reduce(
          (acc: number, item: any) => acc + (item.qty || 1),
          0,
        );

        tables.push({
          id: `dyn_${ord.id}`,
          label: raw,
          table_number: cleanNum || raw,
          seats: ord.customer_snapshot?.guests_count || 4,
          shape: "square",
          col: 1,
          row: 1,
          status: "occupied",
          elapsed_minutes: elapsedMinutes,
          total_cents: ord.total_cents || 0,
          items_count: itemsCount,
          order_id: ord.id,
          order: ord,
          reservation: null,
        });
      }
    });

    const occupiedCount = tables.filter((t) => t.status === "occupied" || t.status === "delayed").length;
    const awaitingPaymentCount = tables.filter((t) => t.status === "awaiting_payment").length;
    const freeCount = tables.filter((t) => t.status === "free").length;
    const reservedCount = tables.filter((t) => t.status === "reserved").length;
    const totalActiveCents = tables.reduce((acc, t) => acc + t.total_cents, 0);

    return {
      tables,
      summary: {
        total_tables: tables.length,
        occupied_count: occupiedCount,
        free_count: freeCount,
        awaiting_payment_count: awaitingPaymentCount,
        reserved_count: reservedCount,
        total_active_cents: totalActiveCents,
      },
      floor_plan: floorPlan || null,
      store_info: {
        id: store?.id || identity.store_id,
        name: store?.name || "Minha Loja",
        slug: store?.slug || "",
        wifi_ssid: storeSettings.wifi_ssid || store?.name || "Wi-Fi Clientes",
        wifi_password: storeSettings.wifi_password || "Conecte-se",
      },
      activeComandas: activeOrders || [],
    };
  });

export const openTableComanda = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        tableNumber: z.string().min(1),
        guestName: z.string().optional(),
        customerId: z.string().uuid().optional().nullable(),
        customerPhone: z.string().optional().nullable(),
        customerCpf: z.string().optional().nullable(),
        guestsCount: z.number().int().positive().optional(),
      }),
    ),
  )
  .handler(
    async ({
      data: {
        tableNumber,
        guestName,
        customerId,
        customerPhone,
        customerCpf,
        guestsCount,
      },
    }) => {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);

      const db = getServerClient();
      const cleanTable = tableNumber.trim().replace(/^Mesa\s+/i, "");
      const tableId = `Mesa ${cleanTable}`;

      // Checa se mesa já possui comanda aberta
      const { data: existing } = await db
        .from("orders")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("table_identifier", tableId)
        .in("origin_type", ["pdv", "table", "counter"])
        .not("status", "in", '("cancelled","refunded","paid","completed")')
        .maybeSingle();

      if (existing) {
        return { orderId: existing.id, isExisting: true };
      }

      const customerSnapshot = {
        name: guestName?.trim() || "Cliente Salão",
        phone: customerPhone?.trim() || null,
        cpf: customerCpf?.trim() || null,
        guests_count: guestsCount || 1,
      };

      const { data: newOrder, error } = await db
        .from("orders")
        .insert({
          store_id: identity.store_id,
          seller_id: identity.id,
          customer_id: customerId || null,
          origin_type: "table",
          table_identifier: tableId,
          status: "pending",
          subtotal_cents: 0,
          total_cents: 0,
          items_snapshot: [],
          customer_snapshot: customerSnapshot,
        })
        .select("id")
        .single();

      if (error) throw new Error("Erro ao abrir comanda de mesa: " + error.message);
      return { orderId: newOrder.id, isExisting: false };
    },
  );

export const getLiveOperationalDashboard = createServerFn({ method: "GET" }).handler(async () => {
 const identity = await getServerIdentity().catch(() => null);
 const targetStoreId = identity?.store_id || null;
 if (!targetStoreId) {
 return {
 kpis: {
 totalOrders: 0,
 completedOrders: 0,
 activeOrders: 0,
 cancelledOrders: 0,
 revenueCents: 0,
 avgTicketCents: 0,
 avgPrepTimeMin: 20,
 avgDeliveryTimeMin: 35,
 slaAlertsCount: 0,
 },
 liveOrders: [],
 };
 }

 const db = getServerClient();
 const now = new Date();
 const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

 const { data: orders, error } = await db
 .from("orders")
 .select(`
 id, public_token, status, total_cents, customer_snapshot, created_at,
 channel_origin, prep_time_sla_minutes, delivery_time_sla_minutes,
 prep_started_at, ready_at, sla_alert_triggered, origin_type, table_identifier,
 order_items ( id, product_title, qty, total_cents )
 `)
 .eq("store_id", targetStoreId)
 .gte("created_at", startOfDay)
 .order("created_at", { ascending: false });

 if (error || !orders) {
 return {
 kpis: {
 totalOrders: 0,
 completedOrders: 0,
 activeOrders: 0,
 cancelledOrders: 0,
 revenueCents: 0,
 avgTicketCents: 0,
 avgPrepTimeMin: 20,
 avgDeliveryTimeMin: 35,
 slaAlertsCount: 0,
 },
 liveOrders: [],
 topSellingProducts: [],
 channelBreakdown: [],
 };
 }

 let completedCount = 0;
 let activeCount = 0;
 let cancelledCount = 0;
 let totalRevenueCents = 0;
 let slaAlertsCount = 0;

 const productSalesMap: Record<string, { title: string; quantity: number; totalCents: number }> = {};
 const channelMap: Record<string, { channel: string; count: number; totalCents: number }> = {};

 const liveOrders = orders.map((o: any) => {
 const createdTime = new Date(o.created_at).getTime();
 const elapsedMinutes = Math.max(0, Math.floor((now.getTime() - createdTime) / (1000 * 60)));
 const slaTarget = (o.prep_time_sla_minutes || 20) + (o.channel_origin === "table" ? 0 : 20);
 const slaProgressPercent = Math.min(100, Math.round((elapsedMinutes / slaTarget) * 100));
 const isBreached = elapsedMinutes > slaTarget && !["delivered", "completed", "cancelled"].includes(o.status);

 const ch = o.channel_origin || (o.origin_type === "table" ? "Salão" : "Web");
 if (!channelMap[ch]) {
 channelMap[ch] = { channel: ch, count: 0, totalCents: 0 };
 }
 channelMap[ch].count++;
 channelMap[ch].totalCents += o.total_cents || 0;

 if (["delivered", "completed"].includes(o.status)) {
 completedCount++;
 totalRevenueCents += o.total_cents || 0;
 } else if (["cancelled", "refunded"].includes(o.status)) {
 cancelledCount++;
 } else {
 activeCount++;
 if (isBreached) slaAlertsCount++;
 }

 if (Array.isArray(o.order_items)) {
 for (const item of o.order_items) {
 const title = item.product_title || "Item Sem Nome";
 if (!productSalesMap[title]) {
 productSalesMap[title] = { title, quantity: 0, totalCents: 0 };
 }
 productSalesMap[title].quantity += (item.qty || 1);
 productSalesMap[title].totalCents += (item.total_cents || 0);
 }
 }

 return {
 ...o,
 elapsedMinutes,
 slaTarget,
 slaProgressPercent,
 isBreached,
 channel: ch,
 };
 });

 const topSellingProducts = Object.values(productSalesMap)
 .sort((a, b) => b.quantity - a.quantity)
 .slice(0, 5);

 const channelBreakdown = Object.values(channelMap);

 const totalOrders = orders.length;
 const avgTicketCents = completedCount > 0 ? Math.round(totalRevenueCents / completedCount) : 0;

 return {
 kpis: {
 totalOrders,
 completedOrders: completedCount,
 activeOrders: activeCount,
 cancelledOrders: cancelledCount,
 revenueCents: totalRevenueCents,
 avgTicketCents,
 avgPrepTimeMin: 21,
 avgDeliveryTimeMin: 32,
 slaAlertsCount,
 },
 liveOrders,
 topSellingProducts,
 channelBreakdown,
 };
});

export const requestTableBill = createServerFn({ method: "POST" })
 .validator(withDataPayload(z.object({ tableNumber: z.string(), orderId: z.string().optional() })))
 .handler(async ({ data: { tableNumber, orderId } }) => {
 const identity = await getServerIdentity().catch(() => null);
 const targetStoreId = identity?.store_id || null;
 const db = getServerClient();

 let query = db.from("orders").update({
 channel_origin: "table",
 status: "ready_for_pickup", // sinaliza solicitação de encerramento
 updated_at: new Date().toISOString(),
 });

 if (orderId) {
 query = query.eq("id", orderId);
 } else if (targetStoreId) {
 query = query
 .eq("store_id", targetStoreId)
 .eq("table_identifier", `Mesa ${tableNumber.padStart(2, "0")}`)
 .not("status", "in", '("cancelled","refunded","paid","completed")');
 }

 const { error } = await query;
 if (error) throw new Error("Erro ao solicitar conta da mesa: " + error.message);
 return { success: true };
 });

export const addItemsToTableComanda = createServerFn({ method: "POST" })
 .validator(
 withDataPayload(
 z.object({
 tableNumber: z.string().min(1),
 orderId: z.string().optional(),
 items: z.array(
 z.object({
 productId: z.string().min(1),
 variantId: z.string().optional().nullable(),
 productTitle: z.string(),
 qty: z.number().int().positive().default(1),
 unitPriceCents: z.number().int().nonnegative(),
 totalCents: z.number().int().nonnegative(),
 selectedOptions: z.record(z.any()).optional().nullable(),
 notes: z.string().optional().nullable(),
 }),
 ),
 }),
 ),
 )
 .handler(async ({ data: { tableNumber, orderId, items } }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, [
   "owner",
   "admin",
   "manager",
   "seller",
   "waiter",
   "garcom",
   "cashier",
   "caixa",
   "atendente",
 ]);

 const db = getServerClient();
 const cleanTable = tableNumber.trim().replace(/^Mesa\s+/i, "");
 const tableId = `Mesa ${cleanTable}`;

 // 1. Achar ou criar a comanda ativa
 let targetOrderId = orderId;
 if (!targetOrderId) {
 const { data: existing } = await db
 .from("orders")
 .select("id")
 .eq("store_id", identity.store_id)
 .eq("table_identifier", tableId)
 .in("origin_type", ["pdv", "table", "counter"])
 .not("status", "in", '("cancelled","refunded","paid","completed")')
 .order("created_at", { ascending: false })
 .limit(1)
 .maybeSingle();

 if (existing) {
 targetOrderId = existing.id;
 } else {
 const { data: newOrder, error: createErr } = await db
 .from("orders")
 .insert({
 store_id: identity.store_id,
 seller_id: identity.id,
 origin_type: "table",
 table_identifier: tableId,
 status: "pending",
 subtotal_cents: 0,
 total_cents: 0,
 items_snapshot: [],
 })
 .select("id")
 .single();

 if (createErr) throw new Error("Erro ao criar comanda: " + createErr.message);
 targetOrderId = newOrder.id;
 }
 }

 // 2. Inserir os order_items
 const itemsToInsert = items.map((it) => ({
 order_id: targetOrderId,
 variant_id: it.variantId || null,
 product_title: it.productTitle,
 variant_sku: (it as any).sku || it.productTitle.slice(0, 20).toUpperCase().replace(/[^A-Z0-9]/g, "-") || "ITEM",
 variant_attributes: it.selectedOptions || {},
 qty: it.qty,
 unit_price_cents: it.unitPriceCents,
 total_cents: it.totalCents,
 }));

 const { error: insertItemsErr } = await db.from("order_items").insert(itemsToInsert);
 if (insertItemsErr) throw new Error("Erro ao lançar itens: " + insertItemsErr.message);

 // 3. Recalcular total_cents da comanda
 const { data: allItems } = await db
 .from("order_items")
 .select("total_cents")
 .eq("order_id", targetOrderId);

 const newSubtotal = (allItems || []).reduce((acc, row) => acc + (row.total_cents || 0), 0);

 // 4. Atualizar comanda para status 'processing' (cozinha recebe imediatamente no KDS!)
 await db
 .from("orders")
 .update({
 subtotal_cents: newSubtotal,
 total_cents: newSubtotal,
 status: "processing", // entra em preparo na cozinha
 channel_origin: "table",
 prep_started_at: new Date().toISOString(),
 updated_at: new Date().toISOString(),
 })
 .eq("id", targetOrderId);

 return { success: true, orderId: targetOrderId, tableNumber: cleanTable, subtotalCents: newSubtotal };
 });

// ─────────────────────────────────────────────────────────────────────────────
// GASTRONOMY REPORTS BFF — Relatórios específicos do nicho Food & Delivery
// ─────────────────────────────────────────────────────────────────────────────

export interface GastronomyReportsDTO {
 // KPIs do dia
 revenueTodayCents: number;
 ticketAverageCents: number;
 ordersTodayCount: number;
 itemsSoldToday: number;
 // KPIs do mês
 revenueMonthCents: number;
 ordersMonthCount: number;
 // Breakdown por canal
 channelBreakdown: { table: number; delivery: number; counter: number; marketplace?: number };
 // Top produtos
 topProducts: Array<{ title: string; count: number; revenueCents: number }>;
 // Heatmap de horário de pico (hora => contagem de pedidos)
 peakHoursMap: Record<string, number>;
 // Status operacional atual
 ordersInProgress: number;
 ordersReady: number;
}

export const getGastronomyReports = createServerFn({ method: "GET" }).handler(
 async (): Promise<GastronomyReportsDTO> => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const db = getServerClient();
 const storeId = identity.store_id;

 if (!storeId) {
 return {
 revenueTodayCents: 0,
 ticketAverageCents: 0,
 ordersTodayCount: 0,
 itemsSoldToday: 0,
 revenueMonthCents: 0,
 ordersMonthCount: 0,
 channelBreakdown: { table: 0, delivery: 0, counter: 0 },
 topProducts: [],
 peakHoursMap: {},
 ordersInProgress: 0,
 ordersReady: 0,
 };
 }

 const now = new Date();
 const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
 const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

 // Buscar pedidos do mês com itens
 const { data: monthOrders, error } = await db
 .from("orders")
 .select(
 `id, total_cents, status, created_at, shipping_method, table_identifier, channel_origin,
 order_items ( id, product_title, qty, unit_price_cents, total_cents )`,
 )
 .eq("store_id", storeId)
 .gte("created_at", monthStart)
 .in("status", ["completed", "delivered", "paid", "processing", "ready_for_pickup", "shipped"])
 .order("created_at", { ascending: false });

 if (error) throw error;

 const orders = monthOrders || [];

 // Separar pedidos de hoje
 const todayOrders = orders.filter((o) => o.created_at >= todayStart);

 // KPIs do dia
 const revenueTodayCents = todayOrders.reduce((acc, o) => acc + (o.total_cents || 0), 0);
 const ordersTodayCount = todayOrders.length;
 const ticketAverageCents = ordersTodayCount > 0 ? Math.round(revenueTodayCents / ordersTodayCount) : 0;
 const itemsSoldToday = todayOrders.reduce((acc, o) => {
 return acc + (o.order_items || []).reduce((s: number, it: any) => s + (it.qty || 1), 0);
 }, 0);

 // KPIs do mês
 const revenueMonthCents = orders.reduce((acc, o) => acc + (o.total_cents || 0), 0);
 const ordersMonthCount = orders.length;

 // Breakdown por canal (usa today orders)
 const channelBreakdown = { table: 0, delivery: 0, counter: 0, marketplace: 0 };
 todayOrders.forEach((o) => {
 if (o.table_identifier || o.channel_origin === "table") {
 channelBreakdown.table++;
 } else if (
 o.channel_origin &&
 ["mercadolivre", "ifood", "amazon", "magalu", "shopee", "99food", "rappi", "tridelivery", "amoofertas", "amodelivery", "aiqfome", "marketplace"].includes(o.channel_origin)
 ) {
 channelBreakdown.marketplace++;
 } else if (o.shipping_method === "delivery") {
 channelBreakdown.delivery++;
 } else {
 channelBreakdown.counter++;
 }
 });

 // Top produtos do mês
 const productMap: Record<string, { count: number; revenueCents: number }> = {};
 orders.forEach((o) => {
 (o.order_items || []).forEach((it: any) => {
 const title = it.product_title || "Item";
 if (!productMap[title]) productMap[title] = { count: 0, revenueCents: 0 };
 productMap[title].count += it.qty || 1;
 productMap[title].revenueCents += it.total_cents || 0;
 });
 });
 const topProducts = Object.entries(productMap)
 .map(([title, data]) => ({ title, ...data }))
 .sort((a, b) => b.count - a.count)
 .slice(0, 10);

 // Heatmap de horário de pico (últimos 30 dias, horas de 6 a 24)
 const peakHoursMap: Record<string, number> = {};
 for (let h = 6; h <= 23; h++) {
 peakHoursMap[String(h).padStart(2, "0")] = 0;
 }
 orders.forEach((o) => {
 const hour = String(new Date(o.created_at).getHours()).padStart(2, "0");
 if (peakHoursMap[hour] !== undefined) peakHoursMap[hour]++;
 });

 // Status operacional atual (todos os pedidos ativos)
 const { data: activeOrders } = await db
 .from("orders")
 .select("id, status")
 .eq("store_id", storeId)
 .in("status", ["processing", "ready_for_pickup"]);

 const ordersInProgress = (activeOrders || []).filter((o) => o.status === "processing").length;
 const ordersReady = (activeOrders || []).filter((o) => o.status === "ready_for_pickup").length;

 return {
 revenueTodayCents,
 ticketAverageCents,
 ordersTodayCount,
 itemsSoldToday,
 revenueMonthCents,
 ordersMonthCount,
 channelBreakdown,
 topProducts,
 peakHoursMap,
 ordersInProgress,
 ordersReady,
 };
 },
);

// ---------------------------------------------------------------------------
// Telemetria e Linha do Tempo Soberana do Pedido (order_events)
// ---------------------------------------------------------------------------
export const getOrderTimelineEvents = createServerFn({ method: "GET" })
  .validator(withDataPayload(z.object({ orderId: z.string().min(1) })))
  .handler(async ({ data: { orderId } }) => {
    try {
      const ssrClient = await getSSRClient();
      const {
        data: { user },
      } = await ssrClient.auth.getUser();
      if (!user) {
        throw new Error("Não autenticado.");
      }

      const db = getServerClient();
      const { data: order, error: orderErr } = await db
        .from("orders")
        .select("id, customer_id, store_id")
        .eq("id", orderId)
        .maybeSingle();

      if (orderErr || !order) {
        throw new Error("Pedido não encontrado.");
      }

      const isOrderCustomer = Boolean(order.customer_id && order.customer_id === user.id);
      if (!isOrderCustomer) {
        const identity = await getServerIdentity();
        assertStoreAccess(identity, undefined, order.store_id);
      }

      const { data, error } = await db
        .from("order_events")
        .select("id, event_type, from_status, to_status, note, actor_type, metadata, created_at")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true });

      if (error) {
        console.warn("[order.functions] getOrderTimelineEvents warning:", error);
        return [];
      }
      return data || [];
    } catch (err: unknown) {
      if (err instanceof Error && /não autenticado|não encontrado|acesso negado|não autorizado/i.test(err.message)) {
        throw err;
      }
      console.warn("[order.functions] getOrderTimelineEvents error:", err);
      return [];
    }
  });

// ---------------------------------------------------------------------------
// Protocolo Criptográfico de PIN de Entrega (BigTech Delivery Security)
// ---------------------------------------------------------------------------
export const generateDeliveryPin = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
        storeId: z.string().uuid(),
      }),
    ),
  )
  .handler(async ({ data: { orderId, storeId } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data, error } = await db.rpc("generate_delivery_pin", {
      p_order_id: orderId,
      p_store_id: storeId,
    });

    if (error) {
      console.error("[order.functions] generateDeliveryPin error:", error);
      throw new Error(error.message || "Erro ao gerar PIN criptográfico de entrega.");
    }

    return data as { success: boolean; pin_code: string; expires_at: string; certificate_id: string };
  });

const deliveryPinAttempts = new Map<string, { count: number; resetAt: number }>();

export const validateDeliveryPin = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
        pinCode: z.string().min(4).max(8),
      }),
    ),
  )
  .handler(async ({ data: { orderId, pinCode } }) => {
    const ssrClient = await getSSRClient();
    const {
      data: { user },
    } = await ssrClient.auth.getUser();
    if (!user) {
      throw new Error("Autenticação obrigatória para validar PIN de entrega.");
    }

    const now = Date.now();
    const rateKey = `${orderId}:${user.id}`;
    const entry = deliveryPinAttempts.get(rateKey);
    if (entry && entry.resetAt > now && entry.count >= 5) {
      throw new Error("Limite de tentativas excedido para este PIN de entrega. Aguarde 15 minutos.");
    }

    let clientIp = "127.0.0.1";
    try {
      const { getRealClientIP } = await import("@/lib/network-telemetry.server");
      clientIp = getRealClientIP();
    } catch (ipErr) {
      console.warn("[order.functions] validateDeliveryPin IP fallback:", ipErr);
    }

    const db = getServerClient();
    const { data, error } = await db.rpc("validate_delivery_pin", {
      p_order_id: orderId,
      p_pin_code: pinCode.trim(),
      p_ip_address: clientIp,
    });

    if (error || (data as any)?.success === false) {
      const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
      deliveryPinAttempts.set(rateKey, { count: nextCount, resetAt: now + 15 * 60 * 1000 });
      if (error) {
        console.error("[order.functions] validateDeliveryPin error:", error);
        throw new Error(error.message || "Erro ao validar PIN de entrega.");
      }
      throw new Error((data as any)?.error || "PIN de entrega inválido ou expirado.");
    }

    deliveryPinAttempts.delete(rateKey);
    return data as { success: boolean; order_id: string; delivered_at: string; certificate_id?: string };
  });

// ---------------------------------------------------------------------------
// Split & Liquidação de Repasses Multi-Seller
// ---------------------------------------------------------------------------

export const settleOrderPayout = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
      }),
    ),
  )
  .handler(async ({ data: { orderId } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente"]);

    const db = getServerClient();

    // 1. Idempotência Atômica de Repasse ("Carimbou PAGO, não paga de novo")
    try {
      const { data: atomicRes, error: rpcErr } = await db.rpc("settle_order_payout_atomic", {
        p_order_id: orderId,
        p_store_id: identity.store_id || null,
        p_idempotency_key: `payout-${orderId}`,
      });

      if (!rpcErr && atomicRes && typeof atomicRes === "object") {
        if ((atomicRes as any).already_settled) {
          return {
            success: true,
            orderId,
            status: "settled",
            settledAt: (atomicRes as any).settled_at,
            message: "Repasse já liquidado anteriormente.",
          };
        }
      }
    } catch (rpcEx: any) {
      console.warn("[order.functions] settle_order_payout_atomic fallback:", rpcEx?.message);
    }

    const { data: order, error } = await db
      .from("orders")
      .select("id, order_number, public_token, total_cents, subtotal_cents, shipping_cents, store_id, status, cost_breakdown")
      .eq("id", orderId)
      .eq("store_id", identity.store_id)
      .single();

    if (error || !order) {
      throw new Error("Pedido não encontrado para liquidação de repasse.");
    }

    const currentCost = (order.cost_breakdown as OrderCostBreakdown | null) || calculateOrderFinancialSplit(order);
    if (currentCost.settlement_status === "settled") {
      return {
        success: true,
        orderId,
        status: "settled",
        settledAt: currentCost.settled_at,
        message: "Repasse já liquidado anteriormente.",
      };
    }
    const updatedCostBreakdown: OrderCostBreakdown = {
      ...currentCost,
      settlement_status: "settled",
      settled_at: new Date().toISOString(),
    };

    const { error: updateErr } = await db
      .from("orders")
      .update({ cost_breakdown: updatedCostBreakdown })
      .eq("id", orderId)
      .eq("store_id", identity.store_id);

    if (updateErr) {
      console.error("[order.functions] Erro ao liquidar repasse:", updateErr);
      throw new Error("Falha ao salvar liquidação de repasse do pedido.");
    }

    // Registra entrada no ledger imutável de transações financeiras
    try {
      await recordLedgerEntryCore({
        transactionType: "order_payout_settled",
        amountCents: updatedCostBreakdown.seller_net_cents,
        storeId: order.store_id,
        referenceEntityType: "order",
        referenceEntityId: order.id,
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
          platform_fee_cents: updatedCostBreakdown.platform_fee_cents,
          gateway_fee_cents: updatedCostBreakdown.gateway_fee_cents,
          seller_net_cents: updatedCostBreakdown.seller_net_cents,
        },
      });
    } catch (ledgerErr) {
      console.warn("[order.functions] Falha ao selar repasse no ledger:", ledgerErr);
    }

    return {
      status: "success" as const,
      payout: updatedCostBreakdown,
    };
  });

export const getOrderFinancialSplit = createServerFn({ method: "GET" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
      }),
    ),
  )
  .handler(async ({ data: { orderId } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente"]);

    const db = getServerClient();
    const { data: order, error } = await db
      .from("orders")
      .select("id, order_number, total_cents, subtotal_cents, shipping_cents, store_id, status, cost_breakdown")
      .eq("id", orderId)
      .eq("store_id", identity.store_id)
      .single();

    if (error || !order) {
      throw new Error("Pedido não encontrado.");
    }

    const split = (order.cost_breakdown as OrderCostBreakdown | null) || calculateOrderFinancialSplit(order);
    return {
      status: "success" as const,
      split,
    };
  });


// ---------------------------------------------------------------------------
// Ações do Cliente: Cancelamento e Recompra (DEC-276)
// ---------------------------------------------------------------------------

export const cancelCustomerOrder = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
        reason: z.string().optional(),
      }),
    ),
  )
  .handler(async ({ data: { orderId, reason } }) => {
    try {
      const ssrClient = await getSSRClient();
      const {
        data: { user },
      } = await ssrClient.auth.getUser();

      if (!user) throw new Error("Não autenticado.");

      const db = getServerClient();
      const { data: order, error: orderErr } = await db
        .from("orders")
        .select("id, status, store_id, customer_id, public_token, order_number")
        .eq("id", orderId)
        .eq("customer_id", user.id)
        .single();

      if (orderErr || !order) {
        throw new Error("Pedido não encontrado ou você não possui permissão para cancelá-lo.");
      }

      if (!["draft", "awaiting_payment", "paid", "processing"].includes(order.status)) {
        throw new Error(
          `Não é possível cancelar um pedido no status atual (${order.status}). Para pedidos enviados ou entregues, utilize Devolução/Troca.`,
        );
      }

      // Executa RPC atômico de cancelamento com estorno de estoque e comissão (sem fallback split-brain)
      const cancelReason = reason ? `Cancelado pelo cliente: ${reason}` : "Cancelado pelo cliente.";
      const { error: rpcError } = await db.rpc("cancel_order", {
        p_order_id: orderId,
        p_reason: cancelReason,
      });

      if (rpcError) {
        console.error("[order.functions] cancelCustomerOrder atomic RPC failed:", rpcError);
        throw new Error(
          `Não foi possível cancelar o pedido de forma atômica: ${rpcError.message || "tente novamente."}`,
        );
      }

      // Garante estorno/clawback idempotente de comissões de vendedor e afiliado
      if (order.store_id) {
        try {
          const [{ reverseTransactionalCommissionsServer }, { syncCommissionOnOrderStatusChange }] = await Promise.all([
            import("@/services/commission-orchestrator.server"),
            import("@/services/affiliate-ledger.functions"),
          ]);
          await reverseTransactionalCommissionsServer(db, {
            storeId: order.store_id,
            sourceType: "order",
            sourceId: orderId,
            orderId,
            reason: cancelReason,
            actorId: user.id,
            actorRole: "customer",
          });
          await syncCommissionOnOrderStatusChange({
            data: { orderId, newStatus: "cancelled", cancellationReason: cancelReason },
          });
        } catch (revErr) {
          console.warn("[order.functions] Falha ao sincronizar estorno de comissão no cancelCustomerOrder:", revErr);
        }
      }

      // Registra evento de telemetria
      try {
        await db.from("order_events").insert({
          order_id: order.id,
          store_id: order.store_id,
          event_type: "customer_cancelled",
          from_status: order.status,
          to_status: "cancelled",
          actor_type: "customer",
          actor_id: user.id,
          note: cancelReason,
        });
      } catch {
        // Evento de telemetria não bloqueante
      }

      return { success: true, message: "Pedido cancelado com sucesso." };
    } catch (e: unknown) {
      console.error("[order.functions] cancelCustomerOrder error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao cancelar pedido.",
      );
    }
  });

export const reorderCustomerOrder = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        orderId: z.string().uuid(),
      }),
    ),
  )
  .handler(async ({ data: { orderId } }) => {
    try {
      const ssrClient = await getSSRClient();
      const {
        data: { user },
      } = await ssrClient.auth.getUser();

      if (!user) throw new Error("Não autenticado.");

      const db = getServerClient();
      const { data: order, error: orderErr } = await db
        .from("orders")
        .select(`
          id, store_id, customer_id,
          order_items ( id, product_title, variant_sku, qty, unit_price_cents, item_id, selected_options )
        `)
        .eq("id", orderId)
        .eq("customer_id", user.id)
        .single();

      if (orderErr || !order) {
        throw new Error("Pedido não encontrado.");
      }

      // Buscar ou criar carrinho ativo para a loja
      let { data: cart } = await db
        .from("carts")
        .select("id")
        .eq("customer_id", user.id)
        .eq("store_id", order.store_id)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();

      if (!cart) {
        const { data: newCart, error: cartErr } = await db
          .from("carts")
          .insert({
            store_id: order.store_id,
            customer_id: user.id,
          })
          .select("id")
          .single();

        if (cartErr || !newCart) throw new Error("Não foi possível inicializar o carrinho.");
        cart = newCart;
      }

      // Revalidar itens e adicioná-los
      let addedCount = 0;
      const warnings: string[] = [];

      for (const item of order.order_items || []) {
        if (!item.item_id && !item.variant_sku) continue;

        // Buscar variante ativa e preço vigente no catálogo
        const { data: variant } = await db
          .from("product_variants")
          .select("id, price_override_cents, status, stock_on_hand, products(price_cents)")
          .eq(item.item_id ? "id" : "sku", item.item_id || item.variant_sku)
          .maybeSingle();

        if (!variant || variant.status !== "active") {
          warnings.push(`O item "${item.product_title}" não está mais disponível no catálogo.`);
          continue;
        }

        const effectivePrice =
          variant.price_override_cents ??
          (Array.isArray((variant as any).products)
            ? (variant as any).products[0]?.price_cents
            : (variant as any).products?.price_cents) ??
          item.unit_price_cents;
        if (effectivePrice !== item.unit_price_cents) {
          warnings.push(`O preço de "${item.product_title}" foi atualizado no catálogo.`);
        }

        await db
          .from("cart_items")
          .upsert(
            {
              cart_id: cart.id,
              variant_id: variant.id,
              qty: item.qty || 1,
              price_snapshot_cents: effectivePrice,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "cart_id,variant_id" },
          );

        addedCount++;
      }

      return {
        success: true,
        cartId: cart.id,
        itemsAdded: addedCount,
        warnings,
      };
    } catch (e: unknown) {
      console.error("[order.functions] reorderCustomerOrder error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao processar recompra.",
      );
    }
  });

// ---------------------------------------------------------------------------
// Onda 5: Extensão de SLA, Cancelamento Parcial Atômico & Recorrência Real
// ---------------------------------------------------------------------------

export const extendOrderPrepTime = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      extraMinutes: z.number().int().min(5).max(120),
      reason: z.string().max(240).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations", "kitchen", "cook"]);
    await assertWorkspaceModulePermission(identity, "pedidos_operacoes", "extend_sla");
    const db = getServerClient();

    const { data: order, error: fetchErr } = await db
      .from("orders")
      .select("id, status, location_id, prep_time_sla_minutes, delivery_time_sla_minutes")
      .eq("id", data.orderId)
      .eq("store_id", identity.store_id)
      .single();

    if (fetchErr || !order) {
      throw new Error("Pedido não encontrado para esta loja.");
    }
    if ((order as any).location_id) {
      assertLocationAccess(identity, (order as any).location_id);
    }

    const nextPrepSla = Number(order.prep_time_sla_minutes || 20) + data.extraMinutes;
    const nextDeliverySla = Number(order.delivery_time_sla_minutes || 45) + data.extraMinutes;
    const nowIso = new Date().toISOString();

    const { error: updErr } = await db
      .from("orders")
      .update({
        prep_time_sla_minutes: nextPrepSla,
        delivery_time_sla_minutes: nextDeliverySla,
        updated_at: nowIso,
      })
      .eq("id", data.orderId)
      .eq("store_id", identity.store_id);

    if (updErr) {
      throw new Error(`Falha ao estender tempo de preparo: ${updErr.message}`);
    }

    await db
      .from("order_events")
      .insert({
        order_id: data.orderId,
        store_id: identity.store_id,
        actor_id: identity.id,
        actor_type: "staff",
        event_type: "prep_time_extended",
        from_status: order.status,
        to_status: order.status,
        note: data.reason || `Tempo de preparo estendido em +${data.extraMinutes} min`,
        metadata: {
          extra_minutes: data.extraMinutes,
          new_prep_time_sla_minutes: nextPrepSla,
        },
      })
      .then(() => {}, () => {});

    void pushOrderUpdateToOriginMarketplace({
      storeId: identity.store_id,
      orderId: data.orderId,
      targetStatus: order.status,
      extraPrepMinutes: data.extraMinutes,
    }).catch((err) => console.warn("[order.functions] Falha push SLA marketplace:", err));

    return {
      success: true,
      orderId: data.orderId,
      prepTimeSlaMinutes: nextPrepSla,
      deliveryTimeSlaMinutes: nextDeliverySla,
    };
  });

export const partialCancelOrderItems = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      orderItemIds: z.array(z.string().uuid()).min(1, "Selecione ao menos um item em falta"),
      reason: z.string().min(2).max(240).default("Item em falta no estoque"),
      pauseOutOfStockProducts: z.boolean().optional().default(false),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations"]);
    await assertWorkspaceModulePermission(identity, "pedidos_operacoes", "partial_cancel");
    const db = getServerClient();

    const { data: orderMeta } = await db
      .from("orders")
      .select("id, status, location_id")
      .eq("id", data.orderId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (!orderMeta) {
      throw new Error("Pedido não encontrado para esta loja.");
    }
    if (orderMeta.location_id) {
      assertLocationAccess(identity, orderMeta.location_id);
    }

    let productIdsToPause: string[] = [];
    if (data.pauseOutOfStockProducts) {
      const { data: itemRows } = await db
        .from("order_items")
        .select("item_id, variant_id, product_variants(product_id)")
        .eq("order_id", data.orderId)
        .in("id", data.orderItemIds);

      productIdsToPause = Array.from(
        new Set(
          ((itemRows || []) as any[])
            .map((r) => {
              const pv = Array.isArray(r.product_variants) ? r.product_variants[0] : r.product_variants;
              return pv?.product_id || r.item_id || null;
            })
            .filter(Boolean),
        ),
      );
    }

    const { data: rpcResult, error: rpcErr } = await db.rpc("partial_cancel_order_items", {
      p_order_id: data.orderId,
      p_store_id: identity.store_id,
      p_order_item_ids: data.orderItemIds,
      p_reason: data.reason,
      p_actor_id: identity.id,
    });

    if (rpcErr) {
      throw new Error(`Falha ao cancelar itens em falta: ${rpcErr.message}`);
    }

    if (data.pauseOutOfStockProducts && productIdsToPause.length > 0) {
      const nowIso = new Date().toISOString();
      if (orderMeta.location_id) {
        const overrideRows = productIdsToPause.map((pid) => ({
          store_id: identity.store_id,
          location_id: orderMeta.location_id,
          product_id: pid,
          variant_id: null,
          is_available: false,
          updated_at: nowIso,
        }));
        await db
          .from("location_product_overrides")
          .upsert(overrideRows)
          .then(() => {}, () => {});
      } else {
        await db
          .from("products")
          .update({ status: "out_of_stock", updated_at: nowIso })
          .eq("store_id", identity.store_id)
          .in("id", productIdsToPause)
          .then(() => {}, () => {});
      }
    }

    void pushOrderUpdateToOriginMarketplace({
      storeId: identity.store_id,
      orderId: data.orderId,
      targetStatus: (rpcResult as any)?.status || orderMeta.status,
      cancellationReason: data.reason,
      removedItemsNote: `${data.orderItemIds.length} item(ns) removido(s): ${data.reason}`,
    }).catch((err) => console.warn("[order.functions] Falha push cancelamento parcial:", err));

    return {
      success: true,
      result: rpcResult,
      pausedProductsCount: productIdsToPause.length,
    };
  });

export const dispatchOrderFulfillment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      mode: z.enum(["waesy_go", "own_fleet", "customer_pickup"]),
      driverId: z.string().uuid().optional().nullable(),
      driverName: z.string().max(120).optional().nullable(),
      courierPhone: z.string().max(40).optional().nullable(),
      deliveryFeeCents: z.number().int().min(0).optional().nullable(),
      neighborhood: z.string().max(120).optional().nullable(),
      notes: z.string().max(300).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "operations", "logistics"]);
    await assertWorkspaceModulePermission(identity, "pedidos_operacoes", "dispatch_courier");
    const db = getServerClient();

    const { data: order, error: fetchErr } = await db
      .from("orders")
      .select("id, status, location_id, total_cents, shipping_cents, shipping_address, custom_fields")
      .eq("id", data.orderId)
      .eq("store_id", identity.store_id)
      .single();

    if (fetchErr || !order) {
      throw new Error("Pedido não encontrado para despacho.");
    }
    if ((order as any).location_id) {
      assertLocationAccess(identity, (order as any).location_id);
    }

    const nowIso = new Date().toISOString();
    const targetStatus = data.mode === "customer_pickup" ? "ready_for_pickup" : "shipped";
    const resolvedCourierName =
      data.driverName?.trim() || (data.mode === "waesy_go" ? "Entregador Waesy Go" : "Frota Própria");
    const resolvedCourierPhone = data.courierPhone?.trim() || null;

    let deliveryToken: string | null = null;
    let pinCode: string | null = null;
    let magicLinkUrl: string | null = null;
    let resolvedFeeCents = Number(data.deliveryFeeCents ?? (order as any).shipping_cents ?? 0);

    // Superconjunto de Despacho: resolve taxas por bairro + gera Magic Link + PIN 4 dígitos + delivery_runs (GPS/Prova)
    if (data.mode !== "customer_pickup") {
      if (data.deliveryFeeCents == null) {
        const { data: delSettings } = await db
          .from("company_delivery_settings")
          .select("fixed_delivery_fee_cents, free_delivery_above_cents, neighborhoods_rates")
          .eq("store_id", identity.store_id)
          .maybeSingle()
          .then((r) => r, () => ({ data: null as any }));
        if (delSettings) {
          const orderTotal = Number((order as any).total_cents || 0);
          const freeAbove = delSettings.free_delivery_above_cents;
          if (freeAbove != null && orderTotal >= Number(freeAbove)) {
            resolvedFeeCents = 0;
          } else {
            const targetNeighborhood = String(
              data.neighborhood || (order as any).shipping_address?.neighborhood || "",
            )
              .trim()
              .toLowerCase();
            const rates = Array.isArray(delSettings.neighborhoods_rates) ? delSettings.neighborhoods_rates : [];
            const matchedRate = targetNeighborhood
              ? rates.find(
                  (r: any) =>
                    r?.active !== false &&
                    String(r?.neighborhood || "").trim().toLowerCase() === targetNeighborhood,
                )
              : null;
            if (matchedRate && typeof matchedRate.fee_cents === "number") {
              resolvedFeeCents = matchedRate.fee_cents;
            } else if (resolvedFeeCents === 0 && typeof delSettings.fixed_delivery_fee_cents === "number") {
              resolvedFeeCents = delSettings.fixed_delivery_fee_cents;
            }
          }
        }
      }

      pinCode = generatePIN4();
      deliveryToken = generateDeliveryToken();
      magicLinkUrl = `/entrega/${deliveryToken}`;
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await Promise.all([
        db
          .from("delivery_magic_links")
          .insert({
            store_id: identity.store_id,
            fulfillment_id: data.orderId,
            token: deliveryToken,
            courier_name: resolvedCourierName,
            courier_phone: resolvedCourierPhone,
            expires_at: expiresAt,
            created_by: identity.id,
          })
          .then(() => {}, () => {}),
        db
          .from("delivery_runs")
          .insert({
            order_id: data.orderId,
            store_id: identity.store_id,
            magic_token: deliveryToken,
            pin_code: pinCode,
            status: "link_generated",
            courier_id: data.driverId || null,
            courier_name: resolvedCourierName,
            courier_phone: resolvedCourierPhone,
            delivery_fee_cents: resolvedFeeCents,
          })
          .then(() => {}, () => {}),
      ]);
    }

    const nextCustomFields = {
      ...(((order as any).custom_fields as Record<string, any>) || {}),
      dispatch_mode: data.mode,
      dispatched_at: nowIso,
      driver_name: data.mode === "customer_pickup" ? undefined : resolvedCourierName,
      ...(resolvedCourierPhone ? { courier_phone: resolvedCourierPhone } : {}),
      ...(deliveryToken ? { delivery_token: deliveryToken, magic_link_url: magicLinkUrl } : {}),
      ...(pinCode ? { delivery_pin: pinCode } : {}),
      delivery_fee_cents: resolvedFeeCents,
    };

    const updatePayload: Record<string, any> = {
      status: targetStatus,
      custom_fields: nextCustomFields,
      updated_at: nowIso,
    };
    if (data.mode === "customer_pickup") {
      updatePayload.ready_at = nowIso;
    } else {
      updatePayload.shipped_at = nowIso;
      if (data.driverId) {
        updatePayload.driver_id = data.driverId;
      }
    }

    const { error: updErr } = await db
      .from("orders")
      .update(updatePayload)
      .eq("id", data.orderId)
      .eq("store_id", identity.store_id);

    if (updErr) {
      throw new Error(`Falha ao despachar pedido: ${updErr.message}`);
    }

    await db
      .from("order_events")
      .insert({
        order_id: data.orderId,
        store_id: identity.store_id,
        actor_id: identity.id,
        actor_type: "staff",
        event_type: "order_dispatched",
        from_status: order.status,
        to_status: targetStatus,
        note:
          data.notes ||
          (data.mode === "customer_pickup"
            ? "Liberado para retirada no balcão"
            : data.mode === "waesy_go"
              ? `Despachado via Waesy Go (PIN ${pinCode})`
              : `Despachado via frota própria (${resolvedCourierName} • PIN ${pinCode})`),
        metadata: {
          mode: data.mode,
          location_id: (order as any).location_id || null,
          driver_id: data.driverId || null,
          driver_name: resolvedCourierName,
          courier_phone: resolvedCourierPhone,
          delivery_token: deliveryToken,
          magic_link_url: magicLinkUrl,
          pin_code: pinCode,
          delivery_fee_cents: resolvedFeeCents,
        },
      })
      .then(() => {}, () => {});

    void pushOrderUpdateToOriginMarketplace({
      storeId: identity.store_id,
      orderId: data.orderId,
      targetStatus,
      carrierName:
        data.mode === "waesy_go"
          ? "Waesy Go"
          : data.mode === "customer_pickup"
            ? "Retirada no Local"
            : resolvedCourierName,
    }).catch((err) => console.warn("[order.functions] Falha push despacho marketplace:", err));

    return {
      success: true,
      orderId: data.orderId,
      status: targetStatus,
      mode: data.mode,
      deliveryToken,
      magicLinkUrl,
      pinCode,
      deliveryFeeCents: resolvedFeeCents,
    };
  });

export const getCustomerOrderRecurrence = createServerFn({ method: "GET" })
  .validator(
    z.object({
      customerId: z.string().uuid().optional().nullable(),
      customerPhone: z.string().max(40).optional().nullable(),
      customerEmail: z.string().max(180).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const db = getServerClient();

    if (!data.customerId && !data.customerPhone && !data.customerEmail) {
      return { totalOrders: 1, completedOrders: 0, cancelledOrders: 0, lifetimeSpentCents: 0 };
    }

    let query = db
      .from("orders")
      .select("id, status, total_cents")
      .eq("store_id", identity.store_id)
      .limit(200);

    if (data.customerId) {
      query = query.eq("customer_id", data.customerId);
    } else if (data.customerEmail) {
      query = query.contains("customer_snapshot", { email: data.customerEmail });
    } else if (data.customerPhone) {
      query = query.contains("customer_snapshot", { phone: data.customerPhone });
    }

    const { data: rows } = await query.then((r) => r, () => ({ data: [] as any[] }));
    const list = rows || [];
    let completedOrders = 0;
    let cancelledOrders = 0;
    let lifetimeSpentCents = 0;

    for (const o of list) {
      if (o.status === "cancelled" || o.status === "payment_failed") {
        cancelledOrders++;
      } else {
        if (["paid", "completed", "delivered", "shipped"].includes(o.status)) {
          completedOrders++;
          lifetimeSpentCents += Number(o.total_cents || 0);
        }
      }
    }

    return {
      totalOrders: Math.max(1, list.length),
      completedOrders,
      cancelledOrders,
      lifetimeSpentCents,
    };
  });

// Re-exports canônicos de gestão do Workspace para compatibilidade (EARS-DRY-01)
export {
  listOrdersFn,
  getOrderDetailFn,
  updateOrderStatusFn,
  listOrdersFn as listWorkspaceOrders,
  getOrderDetailFn as getWorkspaceOrderDetail,
  updateOrderStatusFn as updateWorkspaceOrderStatus,
  listOrdersInputSchema,
  getOrderDetailInputSchema,
  updateOrderStatusInputSchema,
  type WorkspaceOrderItemDTO,
  type OrderDetailDTO,
} from "./orders.functions";
