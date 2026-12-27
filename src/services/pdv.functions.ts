import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, assertManagerAccess, requireStoreVerticalAccess } from "@/lib/server-access";
import { TOKEN_HEX } from "@/lib/design-tokens";
import type { 
 KdsStation, 
 RestaurantTable, 
 KdsOrder, 
 PosMultiPayment 
} from "@/types/gastronomy-pos";

// ---------------------------------------------------------------------------
// 1. KDS ESTAÇÕES / PRAÇAS DE COZINHA
// ---------------------------------------------------------------------------
export const listKdsStations = createServerFn({ method: "GET" })
 .handler(async (): Promise<KdsStation[]> => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "kitchen", "cook", "waiter", "seller"]);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);

 const { data, error } = await supabase
 .from("kds_stations")
 .select("*")
 .eq("store_id", identity.store_id)
 .eq("is_active", true)
 .order("name", { ascending: true });

 if (error) throw new Error("Erro ao listar praças KDS: " + error.message);
 return (data || []) as KdsStation[];
 });

export const saveKdsStation = createServerFn({ method: "POST" })
 .validator(
 z.object({
 id: z.string().uuid().optional(),
 name: z.string().min(2),
 slug: z.string().min(2),
 colorCode: z.string().default(TOKEN_HEX.amber500),
 icon: z.string().default("ChefHat"),
 targetPrepTimeMinutes: z.number().int().min(1).default(15),
 warningThresholdMinutes: z.number().int().min(1).default(10),
 criticalThresholdMinutes: z.number().int().min(1).default(20),
 assignedCategories: z.array(z.string()).default([]),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);

 const payload = {
 store_id: identity.store_id,
 name: data.name,
 slug: data.slug,
 color_code: data.colorCode,
 icon: data.icon,
 target_prep_time_minutes: data.targetPrepTimeMinutes,
 warning_threshold_minutes: data.warningThresholdMinutes,
 critical_threshold_minutes: data.criticalThresholdMinutes,
 assigned_categories: data.assignedCategories,
 is_active: true,
 updated_at: new Date().toISOString(),
 };

 let result;
 if (data.id) {
 const { data: updated, error } = await supabase
 .from("kds_stations")
 .update(payload)
 .eq("id", data.id)
 .eq("store_id", identity.store_id)
 .select()
 .single();
 if (error) throw new Error("Erro ao atualizar praça KDS: " + error.message);
 result = updated;
 } else {
 const { data: created, error } = await supabase
 .from("kds_stations")
 .insert(payload)
 .select()
 .single();
 if (error) throw new Error("Erro ao criar praça KDS: " + error.message);
 result = created;
 }

 return { status: "success", station: result as KdsStation };
 });

// ---------------------------------------------------------------------------
// 2. KDS COMANDAS E FILA DE PREPARO
// ---------------------------------------------------------------------------
export const listKdsActiveOrders = createServerFn({ method: "GET" })
 .validator(
 z.object({
 stationId: z.string().uuid().optional(),
 }).optional(),
 )
 .handler(async ({ data }): Promise<KdsOrder[]> => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "kitchen", "cook", "waiter", "seller"]);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);

 let query = supabase
 .from("kds_orders")
 .select(`
 *,
 items:kds_order_items(*, station:kds_stations(id, name, color_code)),
 table:restaurant_tables(id, table_number, table_name, zone)
 `)
 .eq("store_id", identity.store_id)
 .in("status", ["pending", "in_preparation", "ready"])
 .order("created_at", { ascending: true });

 const { data: orders, error } = await query;
 if (error) throw new Error("Erro ao listar pedidos KDS: " + error.message);

 let result = (orders || []) as KdsOrder[];
 if (data?.stationId) {
 result = result.filter((order) => 
 order.items?.some((item) => item.station_id === data.stationId)
 );
 }

 return result;
 });

export const updateKdsOrderStatus = createServerFn({ method: "POST" })
 .validator(
 z.object({
 kdsOrderId: z.string().uuid(),
 status: z.enum(["pending", "in_preparation", "ready", "collected", "cancelled"]),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "kitchen", "cook"]);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);

 const updates: Record<string, unknown> = {
 status: data.status,
 updated_at: new Date().toISOString(),
 };

 if (data.status === "in_preparation") {
 updates.prep_started_at = new Date().toISOString();
 } else if (data.status === "ready") {
 updates.prep_completed_at = new Date().toISOString();
 } else if (data.status === "collected") {
 updates.collected_at = new Date().toISOString();
 }

 const { data: updated, error } = await supabase
 .from("kds_orders")
 .update(updates)
 .eq("id", data.kdsOrderId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw new Error("Erro ao atualizar status do pedido KDS: " + error.message);
 return { status: "success", order: updated as KdsOrder };
 });

export const updateKdsItemStatus = createServerFn({ method: "POST" })
 .validator(
 z.object({
 itemId: z.string().uuid(),
 status: z.enum(["pending", "preparing", "ready", "delivered", "cancelled"]),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "kitchen", "cook"]);
 await requireStoreVerticalAccess("gastronomy", identity.store_id);

 const updates: Record<string, unknown> = {
 status: data.status,
 };
 if (data.status === "preparing") updates.started_at = new Date().toISOString();
 if (data.status === "ready") updates.finished_at = new Date().toISOString();

 const { data: updated, error } = await supabase
 .from("kds_order_items")
 .update(updates)
 .eq("id", data.itemId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw new Error("Erro ao atualizar item KDS: " + error.message);
 return { status: "success", item: updated };
 });

// ---------------------------------------------------------------------------
// 3. MESAS DE SALÃO & COMANDAS (RESTAURANT TABLES)
// ---------------------------------------------------------------------------
export const listRestaurantTables = createServerFn({ method: "GET" })
 .handler(async (): Promise<RestaurantTable[]> => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "waiter", "seller"]);

 const { data, error } = await supabase
 .from("restaurant_tables")
 .select("*")
 .eq("store_id", identity.store_id)
 .order("table_number", { ascending: true });

 if (error) throw new Error("Erro ao listar mesas: " + error.message);
 return (data || []) as RestaurantTable[];
 });

export const updateRestaurantTableStatus = createServerFn({ method: "POST" })
 .validator(
 z.object({
 tableId: z.string().uuid(),
 status: z.enum(["available", "occupied", "reserved", "billing", "cleaning", "blocked"]),
 activeOrderId: z.string().uuid().optional().nullable(),
 assignedWaiterId: z.string().uuid().optional().nullable(),
 currentGuestsCount: z.number().int().min(0).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "waiter", "seller"]);

 const updates: Record<string, unknown> = {
 status: data.status,
 updated_at: new Date().toISOString(),
 };

 if (data.activeOrderId !== undefined) updates.active_order_id = data.activeOrderId;
 if (data.assignedWaiterId !== undefined) updates.assigned_waiter_id = data.assignedWaiterId;
 if (data.currentGuestsCount !== undefined) updates.current_guests_count = data.currentGuestsCount;

 if (data.status === "occupied" && !data.activeOrderId) {
 updates.opened_at = new Date().toISOString();
 } else if (data.status === "available") {
 updates.active_order_id = null;
 updates.opened_at = null;
 updates.current_guests_count = 0;
 }

 const { data: updated, error } = await supabase
 .from("restaurant_tables")
 .update(updates)
 .eq("id", data.tableId)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw new Error("Erro ao atualizar mesa: " + error.message);
 return { status: "success", table: updated as RestaurantTable };
 });

// ---------------------------------------------------------------------------
// 4. MULTI-PAGAMENTO FRACIONADO NO FECHAMENTO DE CONTA / PDV
// ---------------------------------------------------------------------------
export const processPosMultiPayment = createServerFn({ method: "POST" })
 .validator(
 z.object({
 orderId: z.string().uuid(),
 cashRegisterId: z.string().uuid().optional(),
 tableId: z.string().uuid().optional(),
 payments: z.array(
 z.object({
 paymentMethod: z.enum(["cash", "pix", "credit_card", "debit_card", "meal_voucher", "store_credit", "cryptocurrency", "other"]),
 amountCents: z.number().int().positive(),
 changeCents: z.number().int().min(0).default(0),
 installments: z.number().int().min(1).default(1),
 cardBrand: z.string().optional(),
 authorizationCode: z.string().optional(),
 payerName: z.string().optional(),
 payerDocumentMasked: z.string().optional(),
 }),
 ).min(1, "É necessário ao menos uma forma de pagamento."),
 }),
 )
 .handler(async ({ data }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "cashier", "seller", "finance"]);

 // 1. Validar Pedido
 const { data: order, error: orderErr } = await supabase
 .from("orders")
 .select("id, store_id, total_cents, subtotal_cents, discount_cents, seller_id, status")
 .eq("id", data.orderId)
 .eq("store_id", identity.store_id)
 .single();

 if (orderErr || !order) {
 throw new Error("Pedido não encontrado no workspace.");
 }
 const totalPaidInputCents = data.payments.reduce((acc, p) => acc + p.amountCents, 0);
 if (totalPaidInputCents < Number(order.total_cents || 0)) {
 throw new Error(
   `Valor pago (${totalPaidInputCents} centavos) é inferior ao total do pedido (${order.total_cents} centavos).`,
 );
 }
 if (order.status === "paid") {
 const { data: existingPayments } = await supabase
 .from("pos_multi_payments")
 .select("*")
 .eq("store_id", identity.store_id)
 .eq("order_id", data.orderId);
 if (existingPayments && existingPayments.length > 0) {
 return { success: true, payments: existingPayments, alreadyPaid: true };
 }
 }

 // 2. Inserir desdobramento em pos_multi_payments
 const multiPaymentsRows = data.payments.map((p) => ({
 store_id: identity.store_id,
 order_id: data.orderId,
 cash_register_id: data.cashRegisterId,
 payment_method: p.paymentMethod,
 amount_cents: p.amountCents,
 change_cents: p.changeCents,
 installments: p.installments,
 card_brand: p.cardBrand,
 authorization_code: p.authorizationCode,
 payer_name: p.payerName,
 payer_document_masked: p.payerDocumentMasked,
 status: "approved",
 received_by: identity.id,
 }));

 const { data: insertedPayments, error: insertErr } = await supabase
 .from("pos_multi_payments")
 .insert(multiPaymentsRows)
 .select();

 if (insertErr) {
 throw new Error("Erro ao registrar pagamentos fracionados: " + insertErr.message);
 }

  // 3. Se houver caixa aberto, lançar os valores em dinheiro/PIX/cartão em cash_register_entries (Centralized Cashier)
  if (data.cashRegisterId) {
    const cashEntries = data.payments
      .filter((p) => ["cash", "pix", "debit_card", "credit_card"].includes(p.paymentMethod))
      .map((p) => ({
        cash_register_id: data.cashRegisterId,
        order_id: data.orderId,
        amount_cents: p.amountCents,
        entry_type: "sale",
        payment_method: p.paymentMethod,
        notes: `Recebimento PDV - Pedido #${data.orderId.slice(0, 8)}`,
        created_by: identity.id,
        channel_source: "pos_counter",
        channel_origin: "pos_counter",
        marketplace_fee_cents: 0,
        net_payout_cents: p.amountCents,
        external_reference_id: data.orderId,
      }));

    if (cashEntries.length > 0) {
      await supabase.from("cash_register_entries").insert(cashEntries);
    }
  }

  // 4. Baixa de estoque multi-armazém dos itens do pedido PDV (Omni-Hub ERP)
  try {
    const { data: defaultLocation } = await supabase
      .from("inventory_locations")
      .select("id")
      .eq("store_id", identity.store_id)
      .eq("is_default", true)
      .maybeSingle();

    const activeLocationId = defaultLocation?.id || null;

    const { data: orderItems } = await supabase
      .from("order_items")
      .select("id, variant_sku, qty")
      .eq("order_id", data.orderId);

    if (orderItems && orderItems.length > 0) {
      for (const item of orderItems) {
        if (!item.variant_sku) continue;
        const { data: variant } = await supabase
          .from("product_variants")
          .select("id, product_id, stock_on_hand, products!inner(store_id)")
          .eq("sku", item.variant_sku)
          .eq("products.store_id", identity.store_id)
          .maybeSingle();

        if (variant) {
          const soldQty = item.qty || 1;
          const newStock = Math.max(0, (variant.stock_on_hand || 0) - soldQty);
          await supabase
            .from("product_variants")
            .update({ stock_on_hand: newStock, updated_at: new Date().toISOString() })
            .eq("id", variant.id);

          if (activeLocationId) {
            const { data: locInv } = await supabase
              .from("product_location_inventories")
              .select("stock_qty")
              .eq("location_id", activeLocationId)
              .eq("variant_id", variant.id)
              .maybeSingle();

            if (locInv) {
              await supabase
                .from("product_location_inventories")
                .update({
                  stock_qty: Math.max(0, locInv.stock_qty - soldQty),
                  updated_at: new Date().toISOString(),
                })
                .eq("location_id", activeLocationId)
                .eq("variant_id", variant.id);
            }
          }

          await supabase.from("stock_movements").insert({
            store_id: identity.store_id,
            variant_id: variant.id,
            location_id: activeLocationId,
            movement_type: "sale",
            qty: -soldQty,
            reference_type: "order",
            reference_id: data.orderId,
            channel_origin: "pdv",
            channel_source: "pos_counter",
            note: `Venda PDV Balcão - Pedido #${data.orderId.slice(0, 8)}`,
            created_at: new Date().toISOString(),
          });

          // ── Consumo Automático de Ficha Técnica / BOM (Insumos e Embalagens) ──
          if (variant.product_id) {
            try {
              const { data: parentProduct } = await supabase
                .from("products")
                .select("attributes")
                .eq("id", variant.product_id)
                .eq("store_id", identity.store_id)
                .maybeSingle();

              const bomList = (parentProduct?.attributes as any)?.bill_of_materials;
              if (Array.isArray(bomList) && bomList.length > 0) {
                for (const bomItem of bomList) {
                  const itemQty = Number(bomItem.quantity) || 1;
                  const consumedQty = itemQty * soldQty;
                  if (consumedQty <= 0) continue;

                  let targetVariantId: string | null = null;
                  let prevIngStock = 0;

                  // 1. Resolução Canônica Prioridade 1: variant_id / variantId UUID
                  const rawVariantId = bomItem.variant_id || bomItem.variantId;
                  if (rawVariantId && typeof rawVariantId === "string") {
                    const { data: matchedVar } = await supabase
                      .from("product_variants")
                      .select("id, stock_on_hand, products!inner(store_id)")
                      .eq("id", rawVariantId)
                      .eq("products.store_id", identity.store_id)
                      .maybeSingle();
                    if (matchedVar) {
                      targetVariantId = matchedVar.id;
                      prevIngStock = matchedVar.stock_on_hand || 0;
                    }
                  }

                  // 2. Resolução Canônica Prioridade 2: SKU
                  if (!targetVariantId && bomItem.sku && typeof bomItem.sku === "string") {
                    const { data: matchedVar } = await supabase
                      .from("product_variants")
                      .select("id, stock_on_hand, products!inner(store_id)")
                      .eq("sku", bomItem.sku.trim())
                      .eq("products.store_id", identity.store_id)
                      .maybeSingle();
                    if (matchedVar) {
                      targetVariantId = matchedVar.id;
                      prevIngStock = matchedVar.stock_on_hand || 0;
                    }
                  }

                  // 3. Resolução Canônica Prioridade 3: product_id
                  const rawProdId = bomItem.product_id || bomItem.productId;
                  if (!targetVariantId && rawProdId && typeof rawProdId === "string") {
                    const { data: matchedVar } = await supabase
                      .from("product_variants")
                      .select("id, stock_on_hand, products!inner(store_id)")
                      .eq("product_id", rawProdId)
                      .eq("products.store_id", identity.store_id)
                      .limit(1)
                      .maybeSingle();
                    if (matchedVar) {
                      targetVariantId = matchedVar.id;
                      prevIngStock = matchedVar.stock_on_hand || 0;
                    }
                  }

                  // 4. Fallback resiliente por título exato e aproximação sanitizada
                  if (!targetVariantId && bomItem.name && typeof bomItem.name === "string" && bomItem.name.trim()) {
                    const trimmedName = bomItem.name.trim();
                    let { data: ingProduct } = await supabase
                      .from("products")
                      .select("id, product_variants(id, stock_on_hand)")
                      .eq("store_id", identity.store_id)
                      .eq("title", trimmedName)
                      .limit(1)
                      .maybeSingle();

                    if (!ingProduct) {
                      const { data: fuzzyProduct } = await supabase
                        .from("products")
                        .select("id, product_variants(id, stock_on_hand)")
                        .eq("store_id", identity.store_id)
                        .ilike("title", `%${trimmedName}%`)
                        .limit(1)
                        .maybeSingle();
                      ingProduct = fuzzyProduct;
                    }

                    const firstVar = (ingProduct?.product_variants as any[])?.[0];
                    if (firstVar?.id) {
                      targetVariantId = firstVar.id;
                      prevIngStock = firstVar.stock_on_hand || 0;
                    }
                  }

                  if (targetVariantId) {
                    const newIngStock = Math.max(0, prevIngStock - consumedQty);

                    await supabase
                      .from("product_variants")
                      .update({ stock_on_hand: newIngStock, updated_at: new Date().toISOString() })
                      .eq("id", targetVariantId);

                    if (activeLocationId) {
                      const { data: locInv } = await supabase
                        .from("product_location_inventories")
                        .select("stock_qty")
                        .eq("location_id", activeLocationId)
                        .eq("variant_id", targetVariantId)
                        .maybeSingle();

                      if (locInv) {
                        await supabase
                          .from("product_location_inventories")
                          .update({
                            stock_qty: Math.max(0, locInv.stock_qty - consumedQty),
                            updated_at: new Date().toISOString(),
                          })
                          .eq("location_id", activeLocationId)
                          .eq("variant_id", targetVariantId);
                      }
                    }

                    await supabase.from("stock_movements").insert({
                      store_id: identity.store_id,
                      variant_id: targetVariantId,
                      location_id: activeLocationId,
                      movement_type: "sale",
                      qty: -consumedQty,
                      reference_type: "bom_consumption",
                      reference_id: data.orderId,
                      channel_origin: "pdv",
                      channel_source: "pos_counter",
                      note: `Consumo de insumo BOM (${bomItem.name || targetVariantId} - ${bomItem.quantity || 1}${bomItem.unit || ""}) no Pedido #${data.orderId.slice(0, 8)}`,
                      created_at: new Date().toISOString(),
                    });
                  }
                }
              }
            } catch (bomErr) {
              console.warn("[pdv] Erro ao consumir insumos de ficha técnica:", bomErr);
            }
          }
        }
      }
    }
  } catch (stockErr) {
    console.warn("[processPosMultiPayment] Baixa de estoque PDV ignorada ou falhou:", stockErr);
  }

  // 5. Atualizar Pedido para 'processing' e atribuir canal de origem e margem limpa
  const totalPaidCents = data.payments.reduce((acc, p) => acc + p.amountCents, 0);
  const { error: orderUpdateErr } = await supabase
    .from("orders")
    .update({
      status: "processing",
      channel_origin: data.tableId ? "table" : "pdv",
      origin_channel: "pdv",
      cost_breakdown: {
        platform_fee_cents: 0,
        payment_fee_cents: 0,
        shipping_cost_cents: 0,
        net_revenue_cents: totalPaidCents,
        net_payout_cents: totalPaidCents,
        channel: "pdv",
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", data.orderId)
    .eq("store_id", identity.store_id);

  if (orderUpdateErr) {
    throw new Error("Erro ao atualizar status do pedido PDV: " + orderUpdateErr.message);
  }

  // 5B. Propagação idempotente de comissão de venda PDV conforme política SSOT
  try {
    const sellerId = (order as any).seller_id || identity.id;
    if (sellerId) {
      const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
      await recordTransactionalCommissionServer(supabase, {
        storeId: identity.store_id,
        employeeId: sellerId,
        sourceType: "pdv",
        sourceId: data.orderId,
        orderId: data.orderId,
        grossBaseCents: Number((order as any).subtotal_cents ?? totalPaidCents),
        discountCents: Number((order as any).discount_cents ?? 0),
        actorId: identity.id,
        actorRole: identity.role ?? "cashier",
        idempotencyKey: `pdv:${data.orderId}:${sellerId}`,
        metadata: { channel: data.tableId ? "table" : "pdv" },
      });
    }
  } catch (commErr) {
    console.warn("[processPosMultiPayment] Falha ao registrar comissão PDV:", commErr);
  }

 // 5. Liberar mesa caso informada
 if (data.tableId) {
 await supabase
 .from("restaurant_tables")
 .update({
 status: "available",
 active_order_id: null,
 opened_at: null,
 current_guests_count: 0,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.tableId)
 .eq("store_id", identity.store_id);
 }

 return {
 status: "success",
 totalPaidCents: data.payments.reduce((acc, p) => acc + p.amountCents, 0),
 payments: insertedPayments as PosMultiPayment[],
 };
 });

// ---------------------------------------------------------------------------
// 5. CRUD COMPLETO DE PRAÇAS KDS, MESAS & CONFIGURAÇÕES PDV
// ---------------------------------------------------------------------------
export const deleteKdsStation = createServerFn({ method: "POST" })
  .validator(
    z.object({
      stationId: z.string().uuid(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertManagerAccess(identity);

    const { error } = await supabase
      .from("kds_stations")
      .update({
        is_active: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.stationId)
      .eq("store_id", identity.store_id);

    if (error) {
      throw new Error(`Erro ao desativar praça KDS: ${error.message}`);
    }
    return { status: "success" as const };
  });

export const saveRestaurantTable = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      tableNumber: z.number().int().min(1),
      tableName: z.string().max(80).optional().nullable(),
      zone: z.string().min(1).default("salao"),
      capacity: z.number().int().min(1).max(60).default(4),
      shape: z.enum(["square", "round", "rectangle"]).default("square"),
      posX: z.number().min(0).default(0),
      posY: z.number().min(0).default(0),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertManagerAccess(identity);

    const payload = {
      store_id: identity.store_id,
      table_number: data.tableNumber,
      table_name: data.tableName?.trim() || null,
      zone: data.zone,
      capacity: data.capacity,
      pos_x: data.posX,
      pos_y: data.posY,
      metadata: { shape: data.shape },
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("restaurant_tables")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select()
        .single();
      if (error) throw new Error(`Erro ao atualizar mesa: ${error.message}`);
      return { status: "success" as const, table: updated as RestaurantTable };
    }

    const { data: created, error } = await supabase
      .from("restaurant_tables")
      .insert({ ...payload, status: "available" })
      .select()
      .single();
    if (error) throw new Error(`Erro ao criar mesa: ${error.message}`);
    return { status: "success" as const, table: created as RestaurantTable };
  });

export const deleteRestaurantTable = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tableId: z.string().uuid(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertManagerAccess(identity);

    const { data: existing, error: fetchErr } = await supabase
      .from("restaurant_tables")
      .select("id, status, store_id")
      .eq("id", data.tableId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new Error("Mesa não encontrada.");
    }
    if (existing.status === "occupied" || existing.status === "billing") {
      throw new Error("Finalize a comanda antes de excluir esta mesa.");
    }

    const { error } = await supabase
      .from("restaurant_tables")
      .delete()
      .eq("id", data.tableId)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(`Erro ao excluir mesa: ${error.message}`);
    return { status: "success" as const };
  });

import {
  DEFAULT_POS_COMANDA_SETTINGS,
  normalizePosComandaSettings,
} from "@/lib/comanda-numbering";
import { isMissingSchemaObjectError } from "@/lib/booking/belasis-booking-rules";

export const getPosSettings = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, [
    "owner",
    "admin",
    "manager",
    "professional",
    "cashier",
    "seller",
    "finance",
  ]);

  const { data, error } = await supabase
    .from("pos_settings")
    .select("*")
    .eq("store_id", identity.store_id)
    .maybeSingle();

  if (error && !isMissingSchemaObjectError(error)) {
    throw new Error(`Erro ao carregar regras de PDV: ${error.message}`);
  }
  return {
    store_id: identity.store_id,
    ...normalizePosComandaSettings(data || DEFAULT_POS_COMANDA_SETTINGS),
  };
});

export const savePosSettings = createServerFn({ method: "POST" })
  .validator(
    z.object({
      maxDiscountWithoutPin: z.number().min(0).max(100),
      requirePinForDiscount: z.boolean(),
      requirePinForRefund: z.boolean(),
      requirePinForVoid: z.boolean(),
      comandaNumberingEnabled: z.boolean().optional(),
      comandaNumberingMode: z.enum(["sequential", "random", "manual"]).optional(),
      comandaNumberMin: z.number().int().min(1).max(99999).optional(),
      comandaNumberMax: z.number().int().min(1).max(99999).optional(),
      comandaNumberPrefix: z.string().max(6).optional(),
      comandaNumberPadding: z.number().int().min(1).max(5).optional(),
      autoOpenComandaOnCheckin: z.boolean().optional(),
      allowManualWalkinComanda: z.boolean().optional(),
      requireOpenCashRegister: z.boolean().optional(),
      fiscalEmissionMode: z.enum(["disabled", "manual", "auto_on_checkout"]).optional(),
      fiscalDefaultDocType: z
        .enum(["none", "receipt_non_fiscal", "nfce", "nfse", "nfe"])
        .optional(),
      fiscalAutoEmitServicesNfse: z.boolean().optional(),
      fiscalAutoEmitProductsNfce: z.boolean().optional(),
      fiscalLc116Default: z.string().max(20).optional(),
      fiscalCnaeDefault: z.string().max(20).optional(),
      fiscalPromptCpfOnCheckout: z.boolean().optional(),
      printPaperWidth: z.enum(["80mm", "58mm", "a4"]).optional(),
      printAutoOnCheckout: z.boolean().optional(),
      printAutoConferenceOnOpen: z.boolean().optional(),
      printProfessionalCopy: z.boolean().optional(),
      printDefaultCopies: z.number().int().min(1).max(3).optional(),
      printShowStoreCnpj: z.boolean().optional(),
      printShowReturnReminder: z.boolean().optional(),
      printFooterMessage: z.string().max(240).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertManagerAccess(identity);

    const normalized = normalizePosComandaSettings({
      max_discount_without_pin: data.maxDiscountWithoutPin,
      require_pin_for_discount: data.requirePinForDiscount,
      require_pin_for_refund: data.requirePinForRefund,
      require_pin_for_void: data.requirePinForVoid,
      comanda_numbering_enabled: data.comandaNumberingEnabled,
      comanda_numbering_mode: data.comandaNumberingMode,
      comanda_number_min: data.comandaNumberMin,
      comanda_number_max: data.comandaNumberMax,
      comanda_number_prefix: data.comandaNumberPrefix,
      comanda_number_padding: data.comandaNumberPadding,
      auto_open_comanda_on_checkin: data.autoOpenComandaOnCheckin,
      allow_manual_walkin_comanda: data.allowManualWalkinComanda,
      require_open_cash_register: data.requireOpenCashRegister,
      fiscal_emission_mode: data.fiscalEmissionMode,
      fiscal_default_doc_type: data.fiscalDefaultDocType,
      fiscal_auto_emit_services_nfse: data.fiscalAutoEmitServicesNfse,
      fiscal_auto_emit_products_nfce: data.fiscalAutoEmitProductsNfce,
      fiscal_lc116_default: data.fiscalLc116Default,
      fiscal_cnae_default: data.fiscalCnaeDefault,
      fiscal_prompt_cpf_on_checkout: data.fiscalPromptCpfOnCheckout,
      print_paper_width: data.printPaperWidth,
      print_auto_on_checkout: data.printAutoOnCheckout,
      print_auto_conference_on_open: data.printAutoConferenceOnOpen,
      print_professional_copy: data.printProfessionalCopy,
      print_default_copies: data.printDefaultCopies,
      print_show_store_cnpj: data.printShowStoreCnpj,
      print_show_return_reminder: data.printShowReturnReminder,
      print_footer_message: data.printFooterMessage,
    });

    const basePayload = {
      store_id: identity.store_id,
      max_discount_without_pin: normalized.max_discount_without_pin,
      require_pin_for_discount: normalized.require_pin_for_discount,
      require_pin_for_refund: normalized.require_pin_for_refund,
      require_pin_for_void: normalized.require_pin_for_void,
      updated_at: new Date().toISOString(),
    };

    const fullPayload = {
      ...basePayload,
      comanda_numbering_enabled: normalized.comanda_numbering_enabled,
      comanda_numbering_mode: normalized.comanda_numbering_mode,
      comanda_number_min: normalized.comanda_number_min,
      comanda_number_max: normalized.comanda_number_max,
      comanda_number_prefix: normalized.comanda_number_prefix,
      comanda_number_padding: normalized.comanda_number_padding,
      auto_open_comanda_on_checkin: normalized.auto_open_comanda_on_checkin,
      allow_manual_walkin_comanda: normalized.allow_manual_walkin_comanda,
      require_open_cash_register: normalized.require_open_cash_register,
      fiscal_emission_mode: normalized.fiscal_emission_mode,
      fiscal_default_doc_type: normalized.fiscal_default_doc_type,
      fiscal_auto_emit_services_nfse: normalized.fiscal_auto_emit_services_nfse,
      fiscal_auto_emit_products_nfce: normalized.fiscal_auto_emit_products_nfce,
      fiscal_lc116_default: normalized.fiscal_lc116_default,
      fiscal_cnae_default: normalized.fiscal_cnae_default,
      fiscal_prompt_cpf_on_checkout: normalized.fiscal_prompt_cpf_on_checkout,
      print_paper_width: normalized.print_paper_width,
      print_auto_on_checkout: normalized.print_auto_on_checkout,
      print_auto_conference_on_open: normalized.print_auto_conference_on_open,
      print_professional_copy: normalized.print_professional_copy,
      print_default_copies: normalized.print_default_copies,
      print_show_store_cnpj: normalized.print_show_store_cnpj,
      print_show_return_reminder: normalized.print_show_return_reminder,
      print_footer_message: normalized.print_footer_message || null,
    };

    let res = await supabase
      .from("pos_settings")
      .upsert(fullPayload, { onConflict: "store_id" })
      .select()
      .single();

    if (res.error && isMissingSchemaObjectError(res.error)) {
      res = await supabase
        .from("pos_settings")
        .upsert(basePayload, { onConflict: "store_id" })
        .select()
        .single();
    }

    if (res.error) throw new Error(`Erro ao salvar regras de PDV: ${res.error.message}`);
    return {
      status: "success" as const,
      settings: {
        store_id: identity.store_id,
        ...normalizePosComandaSettings(res.data || normalized),
      },
    };
  });
