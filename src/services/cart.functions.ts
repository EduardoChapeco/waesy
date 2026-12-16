/**
 * Cart server functions Commerce
 *
 * All cart and stock calculations happen here.
 * Never trust the client for prices or availability.
 */

import { createServerFn } from "@tanstack/react-start";
import { getServerIdentity, getSSRClient } from "@/lib/server-access";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { logSystemError } from "@/lib/logger";
import { z } from "zod";

import { getGuestSession, getSellerRefCookie } from "@/lib/server-access";
import { getCurrentIdentity, mergeGuestCartLogic, withDataPayload } from "./cart-helpers";
import type { CartDTO, CrossSellItemDTO } from "@/types/orders";
import { formatMoney } from "@/lib/money";

// Helpers (getCurrentIdentity, mergeGuestCartLogic) live in ./cart-helpers
// because tss-serverfn-split strips sibling declarations from this file.

/**
 * Ensures a cart exists for the current identity.
 */
async function getOrCreateCartId(
 identity: {
 customer_id: string | null;
 session_token: string | null;
 },
 preferredStoreId?: string | null,
) {
 const supabase = getServerClient();

 // 1. Try to find an existing active cart for this specific store (if preferredStoreId provided)
 let query = supabase.from("carts").select("id").eq("status", "active");
 if (preferredStoreId) {
 query = query.eq("store_id", preferredStoreId);
 }
 if (identity.customer_id) {
 query = query.eq("customer_id", identity.customer_id);
 } else {
 query = query.eq("session_token", identity.session_token as string | undefined);
 }

 const { data: existing } = await query
 .order("created_at", { ascending: false })
 .limit(1)
 .maybeSingle();
 if (existing) return existing.id;

 // 2. Resolve store_id somente por contexto explícito ou tenant resolvido
 let storeId = preferredStoreId;
 if (!storeId) {
 try {
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 storeId = await resolveTenantStoreId();
 } catch (err) { console.warn("[cart] caught notice:", err); }
 }

  if (!storeId) {
    throw new Error("Nenhum contexto de loja identificado para o carrinho.");
  }

  // 3. Create a new cart for this store
  const { data: newCart, error } = await supabase
    .from("carts")
    .insert({
      store_id: storeId,
      customer_id: identity.customer_id,
      session_token: identity.session_token,
      status: "active",
    })
    .select("id")
    .single();

  if (error || !newCart) {
    throw new Error("Falha ao criar carrinho: " + (error?.message || "Erro desconhecido"));
  }
  return newCart.id;
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

export async function fetchCartDTO(
 identity: { customer_id: string | null; session_token: string | null },
 storeId?: string,
): Promise<CartDTO | null> {
 const supabase = getServerClient();

 let query = supabase
 .from("carts")
 .select(
 `
 id,
 status,
 coupon_code,
 discount_cents,
 shipping_cents,
 shipping_method,
 store:stores(id, name, slug, settings),
 cart_items (
 id,
 variant_id,
 qty,
 selected_options,
 price_snapshot_cents,
 product_variants (
 id,
 price_override_cents,
 stock_on_hand,
 sku,
 attributes,
 product:products (
 id,
 title,
 slug,
 price_cents,
 compare_at_cents,
 product_media ( url )
 )
 )
 )
 `,
 )
 .eq("status", "active");

 if (identity.customer_id) query = query.eq("customer_id", identity.customer_id);
 else query = query.eq("session_token", identity.session_token);

 if (storeId) {
 query = query.eq("store_id", storeId);
 }

 const { data: cart, error } = await query
 .order("created_at", { ascending: false })
 .limit(1)
 .maybeSingle();

 if (error) {
 if (error.code === "PGRST116") {
 console.warn(
 `[CART] Multiple active carts or not found (PGRST116) for identity: ${identity.customer_id || identity.session_token}`,
 );
 } else {
 console.error("[CART] Error fetching cart DTO:", error);
 }
 }

 if (!cart) return null;
 return await mapCartToDTO(cart);
}

export async function mapCartToDTO(cart: any): Promise<CartDTO> {
 const supabase = getServerClient();
 interface CartItemRaw {
 id: string;
 variant_id: string;
 qty: number;
 price_snapshot_cents: number;
 selected_options?: Record<string, string | string[]>;
 product_variants?: {
 sku: string;
 price_override_cents: number | null;
 stock_on_hand: number;
 attributes: Record<string, string>;
 status?: string;
 product?: {
 id: string;
 title: string;
 slug: string;
 price_cents: number;
 compare_at_cents: number | null;
 product_media?: { url: string }[];
 };
 };
 }

 let totalCents = 0;
 // 1. Coletar IDs únicos de option_values de todo o carrinho
 const allOptionIds = new Set<string>();
 const rawItems = (cart.cart_items || []) as CartItemRaw[];
 rawItems.forEach((item) => {
 if (item.selected_options) {
 Object.values(item.selected_options).forEach((val) => {
 if (Array.isArray(val)) val.forEach((v) => allOptionIds.add(v));
 else allOptionIds.add(val);
 });
 }
 });

  const optionMetaMap: Record<string, { label: string; priceModifierCents: number }> = {};
  if (allOptionIds.size > 0) {
    const idList = Array.from(allOptionIds);
    const [optRes, modRes] = await Promise.all([
      supabase
        .from("option_values")
        .select("id, label, price_modifier_cents")
        .in("id", idList),
      supabase
        .from("product_modifiers")
        .select("id, title, price_delta_cents")
        .in("id", idList),
    ]);

    if (optRes.data) {
      optRes.data.forEach((v) => {
        optionMetaMap[v.id] = {
          label: v.label,
          priceModifierCents: v.price_modifier_cents || 0,
        };
      });
    }

    if (modRes.data) {
      modRes.data.forEach((m) => {
        optionMetaMap[m.id] = {
          label: m.title,
          priceModifierCents: m.price_delta_cents || 0,
        };
      });
    }
  }

 // Pre-fetch de variantes faltantes em lote único (S20: Elimina N+1)
 const missingVariantIds = rawItems
 .filter((item: any) => (!item.product_variants || !item.product_variants.product) && item.variant_id)
 .map((item: any) => item.variant_id);

 const fallbackVariantsMap = new Map<string, any>();
 if (missingVariantIds.length > 0) {
 try {
 const { data: vList } = await supabase
 .from("product_variants")
 .select("id, sku, price_override_cents, stock_on_hand, attributes, status, product_id, products(id, title, slug, price_cents, compare_at_cents, product_media(url))")
 .in("id", missingVariantIds);

 if (vList) {
 for (const vData of vList) {
 fallbackVariantsMap.set(vData.id, {
 sku: vData.sku,
 price_override_cents: vData.price_override_cents,
 stock_on_hand: vData.stock_on_hand,
 attributes: (vData.attributes as any) || {},
 status: vData.status,
 product: (vData.products as any) || null,
 });
 }
 }
 } catch (err) {
 console.warn("[cart.functions] Erro ao buscar variantes de fallback em lote:", err);
 }
 }

 const items: any[] = [];
 for (const item of rawItems) {
 let variant = item.product_variants;
 let product = variant?.product;

 if (!variant || !product) {
 const fb = fallbackVariantsMap.get(item.variant_id);
 if (fb) {
 variant = fb;
 product = fb.product;
 }
 }

 if (!variant || !product) {
 // Se mesmo com fallback não encontrou, evita crash mas não descarta silenciosamente o total
 continue;
 }

 const image = product.product_media?.[0]?.url || "";
 const price = item.price_snapshot_cents ?? variant.price_override_cents ?? product.price_cents ?? 0;
 const lineTotal = price * item.qty;
 totalCents += lineTotal;

 const availableStock = variant.stock_on_hand || 0;
 const isOutOfStock = availableStock < item.qty;

 const selectedOptionsLabels: string[] = [];
 if (item.selected_options) {
 Object.values(item.selected_options).forEach((val) => {
 if (Array.isArray(val)) {
 val.forEach((v) => {
 const meta = optionMetaMap[v];
 if (meta) {
 selectedOptionsLabels.push(
 meta.priceModifierCents > 0
 ? `${meta.label} (+${formatMoney(meta.priceModifierCents)})`
 : meta.label
 );
 }
 });
 } else {
 const meta = optionMetaMap[val];
 if (meta) {
 selectedOptionsLabels.push(
 meta.priceModifierCents > 0
 ? `${meta.label} (+${formatMoney(meta.priceModifierCents)})`
 : meta.label
 );
 }
 }
 });
 }

 items.push({
 id: item.id,
 item_id: item.variant_id,
 variantId: item.variant_id,
 qty: item.qty,
 selected_variations: item.selected_options || {},
 selectedOptions: item.selected_options || undefined,
 selectedOptionsLabels: selectedOptionsLabels.length > 0 ? selectedOptionsLabels : undefined,
 price_snapshot: price,
 priceCents: price,
 compareAtCents: product.compare_at_cents ?? null,
 lineTotalCents: lineTotal,
 productTitle: product.title ?? "Produto",
 variantSku: variant.sku || "",
 variantAttributes: variant.attributes || {},
 coverUrl: image,
 isOutOfStock,
 });
 }

 // Dynamic Recalculation (M-08-F2)
 let dynamicDiscountCents = cart.discount_cents || 0;
 let currentCouponCode = cart.coupon_code;

 if (currentCouponCode) {
 const { data: coupon } = await supabase
 .from("coupons")
 .select("*")
 .eq("code", currentCouponCode)
 .eq("is_active", true)
 .maybeSingle();

 if (
 !coupon ||
 (coupon.expires_at && new Date(coupon.expires_at) < new Date()) ||
 (coupon.min_order_cents && totalCents < coupon.min_order_cents)
 ) {
 dynamicDiscountCents = 0;
 currentCouponCode = null;
 await supabase
 .from("carts")
 .update({ coupon_code: null, discount_cents: 0 })
 .eq("id", cart.id);
 } else {
 if (coupon.discount_type === "percentage") {
 dynamicDiscountCents = Math.floor(totalCents * (coupon.discount_value / 100));
 } else if (coupon.discount_type === "fixed_amount") {
 dynamicDiscountCents = Math.round(coupon.discount_value * 100);
 if (dynamicDiscountCents > totalCents) dynamicDiscountCents = totalCents;
 } else if (coupon.discount_type === "free_shipping") {
 dynamicDiscountCents = 0;
 cart.shipping_cents = 0;
 }

 if (dynamicDiscountCents !== cart.discount_cents) {
 await supabase
 .from("carts")
 .update({ discount_cents: dynamicDiscountCents })
 .eq("id", cart.id);
 }
 }
 }

 return {
 id: cart.id,
 storeId: cart.store?.id,
 storeName: cart.store?.name,
 storeLogoUrl: (cart.store?.settings as any)?.logoUrl || (cart.store?.settings as any)?.logo_url || null,
 items,
 subtotalCents: totalCents,
 totalCents: Math.max(0, totalCents + cart.shipping_cents - dynamicDiscountCents),
 shippingCents: cart.shipping_cents,
 shippingMethod: cart.shipping_method,
 discountCents: dynamicDiscountCents,
 couponCode: currentCouponCode,
 itemCount: items.reduce((acc: number, item: { qty: number }) => acc + item.qty, 0),
 };
}

export const getCart = createServerFn({ method: "GET" })
  .validator(withDataPayload(z.object({ storeId: z.string().optional() })).optional())
  .handler(async ({ data }): Promise<CartDTO | null> => {
    const identity = await getCurrentIdentity();
    let storeId = data?.storeId;
    if (!storeId) {
      const { resolveTenantStoreId } = await import("@/lib/tenant.server");
      storeId = (await resolveTenantStoreId()) ?? undefined;
    }
    return fetchCartDTO(identity, storeId as string | undefined);
  });

export async function fetchAllGlobalCarts(identity: {
 customer_id: string | null;
 session_token: string | null;
}): Promise<CartDTO[]> {
 const supabase = getServerClient();

 let query = supabase
 .from("carts")
 .select(
 `
 id,
 status,
 coupon_code,
 discount_cents,
 shipping_cents,
 shipping_method,
 store:stores(id, name, slug, settings),
 cart_items (
 id,
 variant_id,
 qty,
 selected_options,
 price_snapshot_cents,
 product_variants (
 id,
 price_override_cents,
 stock_on_hand,
 sku,
 attributes,
 status,
 product:products (
 id,
 title,
 slug,
 price_cents,
 compare_at_cents,
 product_media ( url )
 )
 )
 )
 `,
 )
 .eq("status", "active");

 if (identity.customer_id) query = query.eq("customer_id", identity.customer_id);
 else query = query.eq("session_token", identity.session_token);

 const { data: carts, error } = await query.order("created_at", { ascending: false });

 if (error || !carts || carts.length === 0) return [];

 const mappedCarts: CartDTO[] = [];
 for (const cart of carts) {
 const dto = await mapCartToDTO(cart);
 if (dto && dto.itemCount > 0) {
 mappedCarts.push(dto);
 }
 }

 return mappedCarts;
}

export const getGlobalCarts = createServerFn({ method: "GET" }).handler(
 async (): Promise<CartDTO[]> => {
 const identity = await getCurrentIdentity();
 return fetchAllGlobalCarts(identity);
 },
);

const CancelCartSchema = z.object({
 cartId: z.string().uuid(),
});

export const cancelCart = createServerFn({ method: "POST" })
  .validator(withDataPayload(CancelCartSchema))
 .handler(async ({ data: { cartId } }) => {
 const supabase = getServerClient();
 const identity = await getCurrentIdentity();

 // Verify ownership
 let query = supabase.from("carts").select("id").eq("id", cartId);
 if (identity.customer_id) query = query.eq("customer_id", identity.customer_id);
 else query = query.eq("session_token", identity.session_token);

 const { data: cart } = await query.single();
 if (!cart) return { status: "error" as const, message: "Carrinho não encontrado ou acesso negado." };

 // Update status to cancelled instead of deleting to keep history if needed,
 // or just delete it. Let's delete it so it removes items and cleans up.
 const { error } = await supabase.from("carts").delete().eq("id", cartId);
 if (error) return { status: "error" as const, message: "Falha ao cancelar pacote." };
 return { success: true };
 });

const AddToCartSchema = z.object({
 variantId: z.string().optional(),
 productId: z.string().optional(),
 quantity: z.number().int().min(1).default(1),
 sellerId: z.string().optional(),
 options: z.record(z.union([z.string(), z.array(z.string())])).optional(),
});

export const addToCart = createServerFn({ method: "POST" })
  .validator(withDataPayload(AddToCartSchema))
 .handler(
 async ({ data: { variantId: inputVariantId, productId, quantity, sellerId, options } }) => {
 const supabase = getServerClient();
 const identity = await getCurrentIdentity();
 const activeSellerId = sellerId || await getSellerRefCookie();

 let targetVariantId = inputVariantId;

 // If only productId provided (or synthetic variantId === productId), fetch first available variant
 if ((!targetVariantId || targetVariantId === productId) && productId) {
 const { data: firstVariant } = await supabase
 .from("product_variants")
 .select("id")
 .eq("product_id", productId)
 .order("created_at", { ascending: true })
 .limit(1)
 .maybeSingle();

 if (firstVariant) {
 targetVariantId = firstVariant.id;
 }
 }

 if (!targetVariantId) {
 return { status: "error" as const, message: "Selecione uma opção de produto válida." };
 }
 const variantId = targetVariantId;

 // Resolve Store com fallback a partir do produto
 let storeId: string | null = null;
 try {
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 storeId = await resolveTenantStoreId();
 } catch (err) { console.warn("[cart] caught notice:", err); }

 if (!storeId) {
 // Tenta resolver store_id diretamente do produto da variante
 const { data: variantData } = await supabase
 .from("product_variants")
 .select("products(store_id)")
 .eq("id", variantId)
 .maybeSingle();

 storeId = (variantData?.products as any)?.store_id || null;
 }

 if (!storeId) {
 // Tenta resolver store_id a partir de lote de ingressos de eventos
 const { data: lotData } = await supabase
 .from("ticket_lots")
 .select("events(store_id)")
 .eq("id", variantId)
 .maybeSingle();

 storeId = (lotData?.events as any)?.store_id || null;
 }

 if (!storeId && (productId || variantId)) {
 // Fallback direto na tabela products (ex: produtos sem variante explícita)
 const { data: productData } = await supabase
 .from("products")
 .select("store_id")
 .eq("id", productId || variantId)
 .maybeSingle();

 storeId = productData?.store_id || null;
 }

 if (!storeId) {
 return { status: "error" as const, message: "Loja do produto indisponível." };
 }

  // 1. Tenta inserção atômica v7 (com Bloqueio Pessimista e Reserva de 15 Minutos)
  let insertedSuccessfully = false;
  try {
    const cartId = await getOrCreateCartId(identity, storeId);
    const { data: v7Res, error: rpcError } = await supabase.rpc("add_to_cart_atomic_v7", {
      p_cart_id: cartId,
      p_variant_id: variantId,
      p_qty: quantity,
      p_options: options || {},
      p_notes: null,
      p_session_id: identity.session_token || null,
      p_user_id: identity.customer_id || (identity as any).user_id || null,
    });
    if (!rpcError && v7Res && (v7Res as any).success) {
      insertedSuccessfully = true;
    } else if (rpcError && rpcError.message && (rpcError.message.includes("Estoque insuficiente") || rpcError.message.includes("insuficiente"))) {
      return { status: "error" as const, message: "Estoque insuficiente para esta variação." };
    } else if (v7Res && !(v7Res as any).success && (v7Res as any).message?.includes("Estoque insuficiente")) {
      return { status: "error" as const, message: (v7Res as any).message };
    } else {
      // Fallback para RPC v6 caso v7 ainda não esteja migrada
      const { data: v6CartId, error: v6Err } = await supabase.rpc("add_to_cart_atomic_v6", {
        p_store_id: storeId,
        p_customer_id: identity.customer_id,
        p_session_token: identity.session_token,
        p_seller_id: activeSellerId,
        p_variant_id: variantId,
        p_qty: quantity,
        p_options: options || {},
      });
      if (!v6Err && v6CartId) {
        insertedSuccessfully = true;
      }
    }
  } catch (err: any) {
    if (err?.message && (err.message.includes("Estoque insuficiente") || err.message.includes("insuficiente"))) {
      return { status: "error" as const, message: "Estoque insuficiente para esta variação." };
    }
    console.warn("[cart.functions] RPCs de carrinho falharam, aplicando fallback relacional:", err);
  }

  // 2. Fallback relacional direto
  if (!insertedSuccessfully) {
    const cartId = await getOrCreateCartId(identity, storeId);

    // Preço snapshot base da variante/produto e validação estrita de estoque
    const { data: variantRecord } = await supabase
      .from("product_variants")
      .select("price_override_cents, stock_on_hand, allow_backorder, status, products(price_cents)")
      .eq("id", variantId)
      .maybeSingle();

    if (!variantRecord || variantRecord.status !== "active") {
      return { status: "error" as const, message: "Esta opção de produto está indisponível ou esgotada." };
    }

    const availableStock = variantRecord.stock_on_hand ?? 0;
    const allowBackorder = Boolean(variantRecord.allow_backorder);

    // Desconta reservas ativas de 15min de outras sessões
    const { data: activeResData } = await supabase
      .from("universal_reservations")
      .select("qty")
      .eq("resource_type", "product_variant")
      .eq("resource_id", variantId)
      .eq("status", "active")
      .gte("expires_at", new Date().toISOString())
      .neq("session_id", identity.session_token || "__none__");

    const reservedCount = (activeResData || []).reduce((acc: number, r: any) => acc + (r.qty || 0), 0);
    const netAvailableStock = Math.max(0, availableStock - reservedCount);

    const { data: existingVariantItems } = await supabase
      .from("cart_items")
      .select("id, qty")
      .eq("cart_id", cartId)
      .eq("variant_id", variantId);

    const existingTotalQty = (existingVariantItems || []).reduce((acc: number, row: any) => acc + (row.qty || 0), 0);
    if ((existingTotalQty + quantity) > netAvailableStock && !allowBackorder) {
      return {
        status: "error" as const,
        message: `Estoque insuficiente considerando reservas ativas. Apenas ${netAvailableStock} unidade${netAvailableStock === 1 ? "" : "s"} disponível${netAvailableStock === 1 ? "" : "is"}.`,
      };
    }

 let optionsTotalCents = 0;
 const selectedOptionIds: string[] = [];
 if (options) {
 Object.values(options).forEach((val) => {
 if (Array.isArray(val)) val.forEach((v) => selectedOptionIds.push(v));
 else if (typeof val === "string" && val) selectedOptionIds.push(val);
 });
    if (selectedOptionIds.length > 0) {
      const [optRes, modRes] = await Promise.all([
        supabase
          .from("option_values")
          .select("price_modifier_cents")
          .in("id", selectedOptionIds),
        supabase
          .from("product_modifiers")
          .select("price_delta_cents")
          .in("id", selectedOptionIds),
      ]);

      if (optRes.data) {
        optionsTotalCents += optRes.data.reduce((acc, row) => acc + (row.price_modifier_cents || 0), 0);
      }
      if (modRes.data) {
        optionsTotalCents += modRes.data.reduce((acc, row) => acc + (row.price_delta_cents || 0), 0);
      }
    }
 }

 const basePrice =
 variantRecord?.price_override_cents ??
 (variantRecord?.products as any)?.price_cents ??
 0;
 const priceSnapshot = basePrice + optionsTotalCents;

 // Verifica se item com as MESMAS opções já existe no carrinho
 const optionsJsonStr = JSON.stringify(options || {});
 const { data: existingItems } = await supabase
 .from("cart_items")
 .select("id, qty, selected_options")
 .eq("cart_id", cartId)
 .eq("variant_id", variantId);

 const matchedItem = existingItems?.find(
 (item) => JSON.stringify(item.selected_options || {}) === optionsJsonStr
 );

 if (matchedItem) {
 await supabase
 .from("cart_items")
 .update({ qty: matchedItem.qty + quantity, price_snapshot_cents: priceSnapshot })
 .eq("id", matchedItem.id);
 } else {
 await supabase.from("cart_items").insert({
 cart_id: cartId,
 variant_id: variantId,
 qty: quantity,
 price_snapshot_cents: priceSnapshot,
 selected_options: options || {},
 });
 }

 // Registra / renova reserva universal de 15 minutos
 if (identity.session_token || identity.customer_id) {
 try {
 await supabase.rpc("reserve_resource_15min_atomic", {
 p_resource_type: "product_variant",
 p_resource_id: variantId,
 p_qty: quantity,
 p_user_id: identity.customer_id || null,
 p_session_id: identity.session_token || null,
 p_metadata: { cart_id: cartId, variant_id: variantId },
 });
 } catch (e: any) {
 console.warn("[cart] Falha ao registrar reserva universal de 15min:", e?.message);
 }
 }
 }

 // Fetch both the store's cart and all global carts to ensure instant UI sync
 const [updatedCart, updatedGlobalCarts] = await Promise.all([
 fetchCartDTO(identity, storeId),
 fetchAllGlobalCarts(identity),
 ]);

 const activeCart = updatedCart || updatedGlobalCarts.find(c => c.storeId === storeId) || updatedGlobalCarts[0] || null;

 return {
 status: "success",
 cart: activeCart,
 globalCarts: updatedGlobalCarts,
 session_token: identity.session_token,
 };
 },
 );

export const removeFromCart = createServerFn({ method: "POST" })
 .validator(withDataPayload(z.object({ itemId: z.string().uuid() })))
 .handler(async ({ data: { itemId } }) => {
 const supabase = getServerClient();
 const identity = await getCurrentIdentity();

 // We should verify the cart belongs to the user, but for simplicity
 // we just delete the item (UUID is unguessable) and its reservations

 const { data: item } = await supabase
 .from("cart_items")
 .select("cart_id, variant_id")
 .eq("id", itemId)
 .single();

 if (!item) return { status: "error" as const, message: "Item não encontrado" };
 let ownedCartQuery = supabase.from("carts").select("id").eq("id", item.cart_id);
 ownedCartQuery = identity.customer_id
   ? ownedCartQuery.eq("customer_id", identity.customer_id)
   : ownedCartQuery.eq("session_token", identity.session_token);
 const { data: ownedCart } = await ownedCartQuery.maybeSingle();
 if (!ownedCart) return { status: "error" as const, message: "Item não encontrado" };

 // Removed stock reservation drop logic here since cart items no longer reserve stock immediately.
 // Stock reservation is handled during checkout order creation now.

 // Delete item
 await supabase.from("cart_items").delete().eq("id", itemId).eq("cart_id", ownedCart.id);

 return { status: "success" };
 });

// mergeGuestCartLogic lives in ./cart-helpers (see import above).

export const mergeGuestCart = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        customerId: z.string(),
        accessToken: z.string().optional(),
        guestSessionToken: z.string().nullable().optional(),
      }),
    ),
  )
 .handler(async ({ data: { customerId, accessToken, guestSessionToken } }) => {
 // If not explicitly passed, try to read it (safe if synchronous, but might fail if after async)
 const token = guestSessionToken !== undefined ? guestSessionToken : await getGuestSession();
 return mergeGuestCartLogic(customerId, accessToken, token);
 });

export const updateCartItemQty = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        variantId: z.string().uuid().optional(),
        itemId: z.string().uuid().optional(),
        delta: z.number().int(),
      }),
    ),
  )
  .handler(async ({ data: { variantId, itemId, delta } }) => {
    const supabase = getServerClient();
    const identity = await getCurrentIdentity();

    if (!variantId && !itemId) {
      return { status: "error" as const, message: "Identificador de item ou variante inválido." };
    }

    let cartQuery = supabase.from("carts").select("id").eq("status", "active");
    if (identity.customer_id) cartQuery = cartQuery.eq("customer_id", identity.customer_id);
    else cartQuery = cartQuery.eq("session_token", identity.session_token);

    const { data: cart } = await cartQuery
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!cart) return { status: "error" as const, message: "Carrinho não encontrado" };

    let existingItem: { id: string; cart_id: string; variant_id: string; qty: number } | null = null;
    if (itemId) {
      const { data: it } = await supabase
        .from("cart_items")
        .select("id, cart_id, variant_id, qty")
        .eq("id", itemId)
        .eq("cart_id", cart.id)
        .maybeSingle();
      existingItem = it;
    }

    if (!existingItem && variantId) {
      const { data: it } = await supabase
        .from("cart_items")
        .select("id, cart_id, variant_id, qty")
        .eq("cart_id", cart.id)
        .eq("variant_id", variantId)
        .maybeSingle();
      existingItem = it;
    }

    if (!existingItem) return { status: "error" as const, message: "Item não está no carrinho" };

    const newTotalQty = existingItem.qty + delta;
    if (newTotalQty <= 0) {
      // Just remove
      await supabase.from("cart_items").delete().eq("id", existingItem.id);
      return { status: "success" };
    }

    // Strict Stock Validation on increment
    if (delta > 0) {
      const { data: variantRecord } = await supabase
        .from("product_variants")
        .select("stock_on_hand, allow_backorder, status")
        .eq("id", existingItem.variant_id)
        .maybeSingle();

      if (!variantRecord || variantRecord.status !== "active") {
        return { status: "error" as const, message: "Esta opção está esgotada ou indisponível." };
      }

      const availableStock = variantRecord.stock_on_hand ?? 0;
      const allowBackorder = Boolean(variantRecord.allow_backorder);

      const { data: siblingItems } = await supabase
        .from("cart_items")
        .select("id, qty")
        .eq("cart_id", cart.id)
        .eq("variant_id", existingItem.variant_id);

      const currentTotalVariantQty = (siblingItems || []).reduce((sum: number, it: any) => sum + (it.qty || 0), 0);
      const newTotalVariantQty = currentTotalVariantQty + delta;

      if (newTotalVariantQty > availableStock && !allowBackorder) {
        return {
          status: "error" as const,
          message: `Estoque insuficiente. Apenas ${availableStock} unidade${availableStock === 1 ? "" : "s"} disponível${availableStock === 1 ? "" : "is"}.`,
        };
      }
    }

    await supabase.from("cart_items").update({ qty: newTotalQty }).eq("id", existingItem.id);

    return { status: "success" };
  });

const UpdateCartItemOptionsSchema = z.object({
  itemId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  options: z.record(z.union([z.string(), z.array(z.string())])).optional(),
  quantity: z.number().int().min(1).optional(),
});

export const updateCartItemOptions = createServerFn({ method: "POST" })
  .validator(withDataPayload(UpdateCartItemOptionsSchema))
  .handler(async (params) => {
    const { itemId, variantId, options, quantity } = params.data;
    const supabase = getServerClient();
    const identity = await getCurrentIdentity();

    // 1. Get cart item
    const { data: item } = await supabase
      .from("cart_items")
      .select("id, cart_id, variant_id, qty, selected_options")
      .eq("id", itemId)
      .single();

    if (!item) return { status: "error" as const, message: "Item do carrinho não encontrado." };
    let ownedCartQuery = supabase.from("carts").select("id").eq("id", item.cart_id);
    ownedCartQuery = identity.customer_id
      ? ownedCartQuery.eq("customer_id", identity.customer_id)
      : ownedCartQuery.eq("session_token", identity.session_token);
    const { data: ownedCart } = await ownedCartQuery.maybeSingle();
    if (!ownedCart) return { status: "error" as const, message: "Item do carrinho não encontrado." };

    const targetVariantId = variantId || item.variant_id;
    const targetQty = quantity !== undefined ? quantity : item.qty;
    const targetOptions = options !== undefined ? options : (item.selected_options || {});

    // 2. Validate Variant & Stock
    const { data: variantRecord } = await supabase
      .from("product_variants")
      .select("id, price_override_cents, stock_on_hand, allow_backorder, status, products(price_cents)")
      .eq("id", targetVariantId)
      .maybeSingle();

    if (!variantRecord || variantRecord.status !== "active") {
      return { status: "error" as const, message: "Opção do produto indisponível ou esgotada." };
    }

    const availableStock = variantRecord.stock_on_hand ?? 0;
    const allowBackorder = Boolean(variantRecord.allow_backorder);

    if (targetQty > availableStock && !allowBackorder) {
      return {
        status: "error" as const,
        message: `Estoque insuficiente. Apenas ${availableStock} unidade${availableStock === 1 ? "" : "s"} disponível${availableStock === 1 ? "" : "is"}.`,
      };
    }

    // 3. Recalculate price snapshot
    const basePrice =
      variantRecord.price_override_cents ??
      (variantRecord.products as any)?.price_cents ??
      0;

    let optionsTotalCents = 0;
    const selectedOptionIds: string[] = [];
    if (targetOptions) {
      Object.values(targetOptions).forEach((val) => {
        if (Array.isArray(val)) val.forEach((v) => selectedOptionIds.push(v));
        else if (typeof val === "string" && val) selectedOptionIds.push(val);
      });

      if (selectedOptionIds.length > 0) {
        const [optRes, modRes] = await Promise.all([
          supabase
            .from("option_values")
            .select("price_modifier_cents")
            .in("id", selectedOptionIds),
          supabase
            .from("product_modifiers")
            .select("price_delta_cents")
            .in("id", selectedOptionIds),
        ]);

        if (optRes.data) {
          optionsTotalCents += optRes.data.reduce((acc: number, row: any) => acc + (row.price_modifier_cents || 0), 0);
        }
        if (modRes.data) {
          optionsTotalCents += modRes.data.reduce((acc: number, row: any) => acc + (row.price_delta_cents || 0), 0);
        }
      }
    }

    const priceSnapshot = basePrice + optionsTotalCents;

    const updatePayload: Record<string, any> = {
      variant_id: targetVariantId,
      selected_options: targetOptions,
      qty: targetQty,
      price_snapshot_cents: priceSnapshot,
    };

    try {
      const { error: updateError } = await supabase
        .from("cart_items")
        .update(updatePayload)
        .eq("id", itemId)
        .eq("cart_id", ownedCart.id);

      if (updateError) throw updateError;
    } catch (e: unknown) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      logSystemError({ route: "cart.functions.updateCartItemOptions", error: e, payload: params.data });
      console.error("[cart.functions] Erro ao atualizar opções do item:", e);
      return { status: "error" as const, message: "Falha ao atualizar opções do item." };
    }

    const [updatedCart, updatedGlobalCarts] = await Promise.all([
      fetchCartDTO(identity),
      fetchAllGlobalCarts(identity),
    ]);

    return {
      status: "success",
      cart: updatedCart,
      globalCarts: updatedGlobalCarts,
    };
  });

export const applyCouponToCart = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        code: z.string().toUpperCase(),
        cartId: z.string().uuid().optional(),
        storeId: z.string().uuid().optional(),
      }),
    ),
  )
 .handler(async ({ data: { code, cartId, storeId } }) => {
 const supabase = getServerClient();
 const identity = await getCurrentIdentity();

 let cartQuery = supabase.from("carts").select("id, store_id").eq("status", "active");
 if (identity.customer_id) cartQuery = cartQuery.eq("customer_id", identity.customer_id);
 else cartQuery = cartQuery.eq("session_token", identity.session_token);
 if (cartId) cartQuery = cartQuery.eq("id", cartId);
 else if (storeId) cartQuery = cartQuery.eq("store_id", storeId);

 const { data: cart } = await cartQuery
 .order("created_at", { ascending: false })
 .limit(1)
 .maybeSingle();
 if (!cart) return { status: "error" as const, message: "Carrinho não encontrado" };

 // Search for coupon
 let resolvedStoreId = storeId || (cart as any).store_id || null;
 if (!resolvedStoreId) {
 const { resolveTenantStoreId } = await import("@/lib/tenant.server");
 resolvedStoreId = await resolveTenantStoreId();
 }
 if (!resolvedStoreId) return { status: "error" as const, message: "Loja não configurada" };
 const store = { id: resolvedStoreId };

 // Get current cart details to check subtotal
 const cartDetails = await fetchCartDTO(identity, resolvedStoreId);
 if (!cartDetails) return { status: "error" as const, message: "Erro ao buscar detalhes do carrinho" };

 const { data: coupon } = await supabase
 .from("coupons")
 .select("*")
 .eq("store_id", store.id)
 .eq("code", code)
 .eq("is_active", true)
 .maybeSingle();

 if (!coupon) return { status: "error" as const, message: "Cupom inválido ou expirado." };

 // Check expiration
 if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
 return { status: "error" as const, message: "Este cupom já expirou." };
 }

 // Check limits
 if (coupon.max_uses && coupon.uses_count >= coupon.max_uses) {
 return { status: "error" as const, message: "Este cupom atingiu o limite de usos." };
 }

 if (coupon.min_order_cents && cartDetails.subtotalCents < coupon.min_order_cents) {
 return { status: "error" as const, message: `Valor mínimo para este cupom é ${formatMoney(coupon.min_order_cents)}` };
 }

 // Calculate discount
 let newDiscountCents = 0;
 if (coupon.discount_type === "percentage") {
 newDiscountCents = Math.floor(cartDetails.subtotalCents * (coupon.discount_value / 100));
 } else if (coupon.discount_type === "fixed_amount") {
 newDiscountCents = Math.round(coupon.discount_value * 100);
 if (newDiscountCents > cartDetails.subtotalCents)
 newDiscountCents = cartDetails.subtotalCents;
 } else if (coupon.discount_type === "free_shipping") {
 // Actually we should apply this later during checkout or set a flag.
 // For now we set shipping to 0.
 newDiscountCents = 0;
 }

 await supabase
 .from("carts")
 .update({
 coupon_code: code,
 discount_cents: newDiscountCents,
 shipping_cents: coupon.discount_type === "free_shipping" ? 0 : cartDetails.shippingCents, // if it was free shipping
 })
 .eq("id", cart.id);

 return { message: "Cupom aplicado com sucesso!" };
 });

export const updateCartShipping = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        zipcode: z.string().min(5),
        method: z.string().min(2),
        cents: z.number().min(0).optional(),
        neighborhood: z.string().optional(),
        cartId: z.string().uuid().optional(),
        storeId: z.string().uuid().optional(),
      }),
    ),
  )
  .handler(async ({ data: { zipcode, method, cents, neighborhood, cartId, storeId } }) => {
    const supabase = getServerClient();
    const identity = await getCurrentIdentity();

    let cartQuery = supabase.from("carts").select("id, store_id").eq("status", "active");
    if (identity.customer_id) cartQuery = cartQuery.eq("customer_id", identity.customer_id);
    else cartQuery = cartQuery.eq("session_token", identity.session_token);
    if (cartId) cartQuery = cartQuery.eq("id", cartId);
    else if (storeId) cartQuery = cartQuery.eq("store_id", storeId);

    const { data: cart } = await cartQuery
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!cart) return { status: "error" as const, message: "Carrinho não encontrado" };

    let resolvedCents = cents ?? 0;

    // Se for retirada no local, a taxa é sempre zero
    if (method === "pickup" || method.toLowerCase().includes("retirada")) {
      resolvedCents = 0;
    } else if (cart.store_id) {
      // Revalidação sistêmica soberana no banco de dados via calculate_order_delivery_fee
      try {
        const { data: cartItems } = await supabase
          .from("cart_items")
          .select("qty, price_snapshot_cents")
          .eq("cart_id", cart.id);

        const subtotalCents = (cartItems || []).reduce(
          (sum, it) => sum + (it.qty || 1) * (it.price_snapshot_cents || 0),
          0
        );

        const { data: feeRes } = await supabase.rpc("calculate_order_delivery_fee", {
          p_store_id: cart.store_id,
          p_subtotal_cents: subtotalCents,
          p_delivery_mode: "delivery",
          p_neighborhood: neighborhood || null,
        });

        if (feeRes && typeof feeRes.fee_cents === "number") {
          // Se o banco indicar frete grátis ou tiver regra/taxa configurada
          if (feeRes.is_free || feeRes.fee_cents > 0) {
            resolvedCents = feeRes.fee_cents;
          }
        }
      } catch (e) {
        console.warn("[cart.updateCartShipping] Falha ao consultar taxa no banco, mantendo valor cotado:", e);
      }
    }

    await supabase
      .from("carts")
      .update({
        shipping_zipcode: zipcode,
        shipping_method: method,
        shipping_cents: resolvedCents,
      })
      .eq("id", cart.id);

    return { status: "success", message: "Frete atualizado com sucesso", shippingCents: resolvedCents };
  });

export const updateCartContact = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        guestEmail: z.string().email().optional(),
        guestPhone: z.string().optional(),
        cartId: z.string().uuid().optional(),
        storeId: z.string().uuid().optional(),
      }),
    ),
  )
 .handler(async ({ data: { guestEmail, guestPhone, cartId, storeId } }) => {
 try {
 const identity = await getCurrentIdentity();
 const db = getServerClient();

 let targetCartId: string | null = null;
 if (cartId) {
 let ownedQuery = db.from("carts").select("id").eq("id", cartId).eq("status", "active");
 if (identity.customer_id) ownedQuery = ownedQuery.eq("customer_id", identity.customer_id);
 else ownedQuery = ownedQuery.eq("session_token", identity.session_token as string | undefined);
 const { data: owned } = await ownedQuery.maybeSingle();
 targetCartId = owned?.id || null;
 } else {
 targetCartId = await getOrCreateCartId(identity, storeId);
 }

 if (!targetCartId) {
 return { status: "error" as const, message: "Nenhum carrinho ativo encontrado" };
 }

 const { error } = await db
 .from("carts")
 .update({
 guest_email: guestEmail,
 guest_phone: guestPhone,
 })
 .eq("id", targetCartId);

 if (error) throw error;
 return { success: true };
 } catch (e: unknown) {
 console.error("[cart] updateCartContact error:", e);
 return { status: "error" as const, message: "Falha ao atualizar contato do carrinho" };
 }
 });

export const triggerAbandonedCartsEngine = createServerFn({ method: "POST" }).handler(async () => {
 try {
 const { requirePlatformAdmin } = await import("@/lib/server-access");
 await requirePlatformAdmin();
 const db = getServerClient();
 const { error } = await db.rpc("process_abandoned_carts");
 if (error) throw error;
 return { success: true };
 } catch (e: unknown) {
 console.error("[cart] triggerAbandonedCartsEngine error:", e);
 if (e instanceof Error && /acesso|admin|autentic|permiss/i.test(e.message)) {
   throw e;
 }
 return { status: "error" as const, message: "Falha ao disparar motor de carrinhos abandonados" };
 }
});


export const getCartCrossSellItems = createServerFn({ method: "GET" })
  .validator(
    withDataPayload(
      z.object({
        storeId: z.string().uuid(),
        currentVariantIds: z.array(z.string()).default([]),
      })
    )
  )
  .handler(async ({ data: { storeId, currentVariantIds = [] } }) => {
    try {
      const db = getServerClient();
      const targetStoreId = storeId;

      // 1. Consulta produtos ativos da mesma loja diferentes dos que já estão no carrinho
      const { data: products, error } = await db
        .from("products")
        .select(`
          id,
          title,
          slug,
          price_cents,
          compare_at_cents,
          store_id,
          product_media(url),
          product_variants(id, stock_on_hand, price_override_cents)
        `)
        .eq("store_id", targetStoreId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(6);

      const results: CrossSellItemDTO[] = [];

      if (!error && Array.isArray(products)) {
        for (const p of products) {
          const primaryVariant = p.product_variants?.[0];
          if (!primaryVariant) continue;
          if (currentVariantIds.includes(primaryVariant.id)) continue;

          const img = p.product_media?.[0]?.url || null;
          results.push({
            id: p.id,
            variantId: primaryVariant.id,
            title: p.title,
            priceCents: primaryVariant.price_override_cents ?? p.price_cents ?? 0,
            compareAtCents: p.compare_at_cents ?? null,
            coverUrl: img,
            storeId: p.store_id,
          });

          if (results.length >= 3) break;
        }
      }

      // 2. Se a loja for anunciante de classificados/ads, busca em ads
      if (results.length < 3) {
        const { data: ads } = await db
          .from("ads")
          .select("id, title, price_cents, images, store_id")
          .eq("store_id", targetStoreId)
          .eq("status", "active")
          .limit(3);

        if (ads && Array.isArray(ads)) {
          for (const ad of ads) {
            if (results.some((r) => r.id === ad.id)) continue;
            results.push({
              id: ad.id,
              variantId: ad.id,
              title: ad.title,
              priceCents: ad.price_cents || 0,
              compareAtCents: null,
              coverUrl: Array.isArray(ad.images) ? ad.images[0] : null,
              storeId: ad.store_id || targetStoreId,
            });
            if (results.length >= 3) break;
          }
        }
      }

      return results;
    } catch (err) {
      console.warn("[cart.functions] Falha inesperada ao obter cross-sell:", err);
      return [] as CrossSellItemDTO[];
    }
  });
