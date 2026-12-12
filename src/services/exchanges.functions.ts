import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getSSRClient } from "@/lib/server-access";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { logSystemError } from "@/lib/logger";
import { parseRmaForensics } from "@/services/rma.functions";

export const requestExchange = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      reason: z.string().min(5),
    }),
  )
  .handler(async ({ data: { orderId, reason } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity.id) {
      throw new Error("Você precisa estar logado para solicitar uma troca");
    }

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, store_id, status, total_cents")
      .eq("id", orderId)
      .eq("customer_id", identity.id)
      .single();

    if (orderError || !order) {
      throw new Error("Pedido não encontrado ou não pertence ao seu usuário");
    }

    if (["draft", "cancelled", "payment_failed"].includes(order.status)) {
      throw new Error("Este pedido não é elegível para troca.");
    }

    const { error: insertError } = await supabase.from("exchanges").insert({
      store_id: order.store_id,
      original_order_id: order.id,
      customer_id: identity.id,
      created_by: identity.id,
      total_value_cents: order.total_cents || 0,
      reason,
      status: "requested",
    });

    if (insertError) {
      await logSystemError({
        route: "requestExchange",
        page_url: "/workspace/pedidos/trocas",
        schema_name: "public",
        table_name: "exchanges",
        contract_name: "requestExchange",
        error_message: insertError.message,
      });
      throw new Error("Erro ao solicitar troca: " + insertError.message);
    }

    return { status: "success" };
  });

export const listExchanges = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.id || !identity.store_id) return [];

    const [exchangesRes, rmaRes] = await Promise.all([
      supabase
        .from("exchanges")
        .select(
          "id, status, reason, created_at, total_value_cents, resolution_type, original_order_id, orders:original_order_id(id, public_token, total_cents, customer_snapshot)",
        )
        .eq("store_id", identity.store_id)
        .order("created_at", { ascending: false }),
      supabase
        .from("rma_requests")
        .select(
          "id, status, type, notes, created_at, order_id, orders:order_id(id, public_token, total_cents, customer_snapshot), profiles:customer_id(full_name), rma_items(id, qty, qty_received, reason, destination, order_items(product_title))",
        )
        .eq("store_id", identity.store_id)
        .order("created_at", { ascending: false }),
    ]);

    if (exchangesRes.error || rmaRes.error) {
      const msg = exchangesRes.error?.message || rmaRes.error?.message || "Erro desconhecido";
      console.error("[exchanges.functions] listExchanges query error:", msg);
      throw new Error(`Erro ao listar trocas e devoluções: ${msg}`);
    }

    const items: any[] = [];

    // Mapear trocas registradas diretamente
    if (exchangesRes.data) {
      for (const ex of exchangesRes.data) {
        const order = (ex as any).orders;
        const custName =
          order?.customer_snapshot?.full_name ||
          order?.customer_snapshot?.name ||
          "Cliente";
        const forensics = parseRmaForensics(ex.reason);
        items.push({
          id: ex.id,
          status: ex.status,
          reason: forensics.cleanNotes || ex.reason,
          claimPhotoUrl: forensics.claimPhotoUrl,
          forensicStatus: forensics.forensicStatus,
          forensicRisk: forensics.forensicRisk,
          isAiFlagged: forensics.isAiFlagged,
          requestedAt: ex.created_at,
          orderToken: order?.public_token || "N/A",
          orderTotal: ex.total_value_cents || order?.total_cents || 0,
          customerName: custName,
          resolutionType: ex.resolution_type,
          source: "exchange",
        });
      }
    }

    // Mapear solicitações de RMA (Portal B2C do cliente)
    if (rmaRes.data) {
      for (const rma of rmaRes.data) {
        const mappedStatus =
          rma.status === "pending"
            ? "requested"
            : rma.status === "authorized" || rma.status === "received" || rma.status === "inspected" || rma.status === "shipped_back"
            ? "approved"
            : rma.status === "resolved"
            ? "completed"
            : rma.status === "rejected"
            ? "rejected"
            : rma.status;

        const order = (rma as any).orders;
        const custName =
          (rma as any).profiles?.full_name ||
          order?.customer_snapshot?.full_name ||
          order?.customer_snapshot?.name ||
          "Cliente";
        const forensics = parseRmaForensics(rma.notes);
        items.push({
          id: rma.id,
          status: mappedStatus,
          reason: forensics.cleanNotes || rma.notes || `Devolução (${rma.type})`,
          claimPhotoUrl: forensics.claimPhotoUrl,
          forensicStatus: forensics.forensicStatus,
          forensicRisk: forensics.forensicRisk,
          isAiFlagged: forensics.isAiFlagged,
          requestedAt: rma.created_at,
          orderToken: order?.public_token || "N/A",
          orderTotal: order?.total_cents || 0,
          customerName: custName,
          resolutionType: rma.status === "resolved" ? "refund" : undefined,
          source: "rma_request",
          rmaItems: Array.isArray((rma as any).rma_items)
            ? (rma as any).rma_items.map((it: any) => ({
                id: it.id,
                qty: Number(it.qty || 1),
                qtyReceived: Number(it.qty_received || 0),
                reason: it.reason || "",
                destination: it.destination || null,
                productTitle: (Array.isArray(it.order_items) ? it.order_items[0] : it.order_items)?.product_title || "Item do pedido",
              }))
            : [],
        });
      }
    }

    // Ordenação unificada por data decrescente
    items.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());

    return items;
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[exchanges.functions] listExchanges:", message);
    throw new Error(message || "Erro ao listar trocas e devoluções.");
  }
});

export const updateExchangeStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      exchangeId: z.string().uuid(),
      status: z.enum(["requested", "approved", "completed", "rejected"]),
      resolutionType: z.enum(["store_credit", "refund", "replacement"]).optional(),
      refundCents: z.number().int().optional(),
    }),
  )
  .handler(async ({ data: { exchangeId, status, resolutionType, refundCents } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "finance"]);

    // Se estiver concluindo com resolução, usa a RPC atômica idempotente
    if (status === "completed" && resolutionType) {
      let { data: exchange, error: exFetchErr } = await supabase
        .from("exchanges")
        .select("store_id, original_order_id, reason, total_value_cents")
        .eq("id", exchangeId)
        .eq("store_id", identity.store_id)
        .maybeSingle();

      if (exFetchErr) {
        throw new Error(`Erro ao consultar troca: ${exFetchErr.message}`);
      }
      if (exchange && exchange.store_id && exchange.store_id !== identity.store_id) {
        throw new Error("Acesso negado: solicitação de troca pertence a outra loja.");
      }

      if (!exchange) {
        // Fallback para rma_requests caso tenha sido aberto via portal B2C (estritamente isolado por store_id)
        const { data: rma, error: rmaFetchErr } = await supabase
          .from("rma_requests")
          .select("store_id, order_id, notes")
          .eq("id", exchangeId)
          .eq("store_id", identity.store_id)
          .maybeSingle();

        if (rmaFetchErr) {
          throw new Error(`Erro ao consultar RMA: ${rmaFetchErr.message}`);
        }
        if (rma) {
          if (rma.store_id && rma.store_id !== identity.store_id) {
            throw new Error("Acesso negado: solicitação RMA pertence a outra loja.");
          }
          exchange = {
            store_id: rma.store_id,
            original_order_id: rma.order_id,
            reason: rma.notes || "Conclusão de Troca / Devolução",
            total_value_cents: 0,
          };
          const { error: rmaResolveErr } = await supabase
            .from("rma_requests")
            .update({ status: "resolved", updated_at: new Date().toISOString() })
            .eq("id", exchangeId)
            .eq("store_id", identity.store_id);
          if (rmaResolveErr) {
            throw new Error(`Erro ao atualizar status da RMA: ${rmaResolveErr.message}`);
          }
        }
      }

      if (!exchange) throw new Error("Troca não encontrada para esta loja.");

      const { data: rpcResult, error: rpcError } = await supabase.rpc("process_exchange_transaction", {
        p_store_id: identity.store_id,
        p_original_order_id: exchange.original_order_id,
        p_resolution_type: resolutionType,
        p_reason: exchange.reason || "Conclusão de Troca",
        p_value_cents: refundCents ?? exchange.total_value_cents ?? 0,
        p_user_id: identity.id,
        p_exchange_id: exchangeId,
      });

      if (rpcError) {
        await logSystemError({
          route: "updateExchangeStatus.rpc",
          page_url: "/workspace/pedidos/trocas",
          schema_name: "public",
          table_name: "exchanges",
          contract_name: "process_exchange_transaction",
          error_message: rpcError.message,
        });
        throw new Error("Erro ao processar transação de troca: " + rpcError.message);
      }

      // Registro operacional em payment_refunds (Cluster 6)
      if (resolutionType === "refund") {
        try {
          const refundValue = refundCents ?? exchange.total_value_cents ?? 0;
          if (refundValue > 0) {
            const { data: ord } = await supabase
              .from("orders")
              .select("customer_id")
              .eq("id", exchange.original_order_id)
              .maybeSingle();

            if (ord?.customer_id) {
              await supabase.from("payment_refunds").insert({
                customer_id: ord.customer_id,
                amount_cents: refundValue,
                reason: exchange.reason || "Reembolso operacional por troca/devolução",
                status: "completed",
                metadata: {
                  exchange_id: exchangeId,
                  order_id: exchange.original_order_id,
                  processed_by: identity.id,
                },
              });
            }
          }
        } catch (refundErr) {
          console.warn("[updateExchangeStatus] Falha não impeditiva ao registrar payment_refunds:", refundErr);
        }
      }

      return { status: "success", rpcResult };
    }

    // Atualização normal de status (approved / rejected)
    const { data: exUpdated, error } = await supabase
      .from("exchanges")
      .update({
        status,
        processed_by: identity.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", exchangeId)
      .eq("store_id", identity.store_id)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao atualizar solicitação de troca: ${error.message}`);
    }

    if (!exUpdated) {
      // Tenta atualizar rma_requests caso seja solicitação aberta via portal B2C
      const rmaStatus = status === "approved" ? "authorized" : status === "rejected" ? "rejected" : status;
      const { data: rmaUpdated, error: rmaErr } = await supabase
        .from("rma_requests")
        .update({ status: rmaStatus, updated_at: new Date().toISOString() })
        .eq("id", exchangeId)
        .eq("store_id", identity.store_id)
        .select("id")
        .maybeSingle();

      if (rmaErr || !rmaUpdated) {
        await logSystemError({
          route: "updateExchangeStatus",
          page_url: "/workspace/pedidos/trocas",
          schema_name: "public",
          table_name: "exchanges",
          contract_name: "updateExchangeStatus",
          error_message: rmaErr?.message || "Solicitação não encontrada para esta loja.",
        });
        throw new Error(rmaErr ? `Erro ao atualizar status: ${rmaErr.message}` : "Solicitação de troca/RMA não encontrada para esta loja.");
      }
    }

    return { status: "success" };
  });

// ---------------------------------------------------------------------------
// Customer-facing: list their own exchange requests
// ---------------------------------------------------------------------------

export const listCustomerExchanges = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const ssrClient = await getSSRClient();
    const {
      data: { user },
    } = await ssrClient.auth.getUser();
    if (!user) throw new Error("Não autorizado");

    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("exchanges")
      .select(
        "id, status, reason, created_at, total_value_cents, original_order_id, orders:original_order_id(public_token, total_cents)",
      )
      .eq("customer_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error instanceof Error ? error.message : String(error));

    return (data || []).map((ex: any) => ({
      id: ex.id,
      status: ex.status as string,
      reason: ex.reason as string,
      requestedAt: ex.created_at as string,
      orderToken: ex.orders?.public_token as string | null,
      orderTotal: ex.total_value_cents || (ex.orders?.total_cents as number | null) || 0,
    }));
  } catch (e: unknown) {
    throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao buscar trocas.");
  }
});


// ---------------------------------------------------------------------------
// Reembolsos Operacionais (payment_refunds - Cluster 6)
// ---------------------------------------------------------------------------
export const listPaymentRefunds = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

  const { data, error } = await supabase
    .from("payment_refunds")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.warn("[listPaymentRefunds] Falha ao consultar refunds:", error.message);
    return [];
  }
  return data || [];
});

// ---------------------------------------------------------------------------
// UNIFICAÇÃO BIDIRECIONAL DE PÓS-VENDA, RMA E TROCAS (CLUSTER 7 - SEÇÃO H)
// ---------------------------------------------------------------------------
export {
  CreateCustomerAfterSalesSchema,
  CancelCustomerAfterSalesSchema,
  listCustomerAfterSales,
  createCustomerAfterSalesRequest,
  cancelCustomerAfterSalesRequest,
  updateAfterSalesStatus,
  resolveAfterSalesWithCredit,
  listCustomerRmas,
  requestCustomerRma,
  requestOrderReturn,
  updateRmaStatus,
  resolveRmaWithCredit,
  analyzePhotoForensics,
  parseRmaForensics,
  getCommercialStatusInfo,
} from "./rma.functions";
export type { CustomerAfterSalesRequestDTO } from "./rma.functions";
