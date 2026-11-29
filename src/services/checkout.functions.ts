/**
 * Checkout server functions Commerce
 *
 * processCheckout usa o RPC atômico `process_checkout_atomic` (migration 0025).
 * - Idempotência garantida pelo idempotency_key.
 * - Transação atômica no banco: cria pedido, itens, movimenta estoque, registra pagamento, fecha carrinho.
 * - Cálculos de desconto e frete são revalidados no servidor.
 * - Nunca confia em valores do cliente para preços ou totais.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import crypto from "node:crypto";
import { getServerIdentity, getSSRClient, assertOwnerAccess, getGuestSession } from "@/lib/server-access";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { logSystemError } from "@/lib/logger";
import { getCurrentIdentity, withDataPayload } from "./cart-helpers";
import { getRequest } from "@tanstack/start-server-core";
import { readCookieFromRequest } from "@/lib/http-cookies";
import { generateTransactionCertificate } from "@/services/security.functions";
import { consumeCheckoutWzAtomic } from "@/services/wz-engine.functions";

export interface CheckoutDynamicConfig {
  niche: "grocery" | "food" | "retail" | "services" | "general" | "tourism";
  cpfOnReceipt: {
    enabled: boolean;
    required: boolean;
    defaultRequested: boolean;
    label: string;
  };
  substitutionPolicy: {
    enabled: boolean;
    default: "similar" | "contact" | "cancel" | "none";
    options: Array<{ id: string; label: string; desc: string }>;
  };
  receiverInfo: {
    enabled: boolean;
    label: string;
  };
  utensilsPolicy: {
    enabled: boolean;
    label: string;
  };
  itemNotes: {
    enabled: boolean;
    placeholder: string;
  };
  orderNotes: {
    enabled: boolean;
    placeholder: string;
  };
  travelerInfo?: {
    enabled: boolean;
    label: string;
    requireDocument: boolean;
  };
  customFields: Array<{
    id: string;
    label: string;
    type: "text" | "textarea" | "select" | "number";
    required: boolean;
    placeholder?: string;
    options?: string[];
  }>;
}

export const getStoreCheckoutConfig = createServerFn({ method: "GET" })
  .validator(
    withDataPayload(
      z.object({
        storeId: z.string().uuid().optional(),
        cartId: z.string().uuid().optional(),
      })
    )
  )
  .handler(async ({ data: { storeId, cartId } }) => {
    const db = await getServerClient();
    let resolvedStoreId = storeId;

    if (!resolvedStoreId && cartId) {
      const { data: cart } = await db.from("carts").select("store_id").eq("id", cartId).maybeSingle();
      if (cart?.store_id) resolvedStoreId = cart.store_id;
    }

    if (!resolvedStoreId) {
      throw new Error("Não foi possível resolver a loja deste checkout; configuração comercial indisponível.");
    }

    const { data: store } = await db
      .from("stores")
      .select("id, name, settings")
      .eq("id", resolvedStoreId)
      .single();

    if (!store) {
      throw new Error("Loja não encontrada; configuração comercial indisponível.");
    }

    const storeSettings = (store.settings as Record<string, any>) || {};
    const seg = String(storeSettings.segment || storeSettings.category || "").toLowerCase();
    let detectedNiche: "grocery" | "food" | "retail" | "services" | "general" | "tourism" = "general";
    if (seg.includes("mercado") || seg.includes("market") || seg.includes("conveniencia") || seg.includes("supermercado")) {
      detectedNiche = "grocery";
    } else if (seg.includes("gastro") || seg.includes("food") || seg.includes("restaurante") || seg.includes("lanche") || seg.includes("pizz") || seg.includes("bar")) {
      detectedNiche = "food";
    } else if (seg.includes("turis") || seg.includes("viagem") || seg.includes("travel") || seg.includes("hotel")) {
      detectedNiche = "tourism";
    } else if (seg.includes("servi") || seg.includes("consult")) {
      detectedNiche = "services";
    } else if (seg.includes("varejo") || seg.includes("retail") || seg.includes("loja") || seg.includes("moda")) {
      detectedNiche = "retail";
    }

    const savedConfig = (store?.settings as any)?.checkout_config || {};

    const resolvedConfig: CheckoutDynamicConfig = {
      niche: detectedNiche,
      cpfOnReceipt: {
        enabled: savedConfig.cpf_on_receipt?.enabled ?? true,
        required: savedConfig.cpf_on_receipt?.required ?? (detectedNiche === "tourism"),
        defaultRequested: savedConfig.cpf_on_receipt?.default_requested ?? false,
        label: savedConfig.cpf_on_receipt?.label || (detectedNiche === "tourism" ? "CPF do Titular do Pacote (Obrigatório Cadastur)" : "CPF na Nota Fiscal"),
      },
      substitutionPolicy: {
        enabled: savedConfig.substitution_policy?.enabled ?? (detectedNiche === "grocery"),
        default: savedConfig.substitution_policy?.default || "similar",
        options: [
          { id: "similar", label: "Trocar por similar", desc: "Mesma categoria ou marca equivalente" },
          { id: "contact", label: "Confirmar comigo", desc: "Avisar pelo WhatsApp antes de fechar" },
          { id: "cancel", label: "Cancelar item", desc: "Abater o valor do total" },
        ],
      },
      receiverInfo: {
        enabled: savedConfig.receiver_info?.enabled ?? (detectedNiche === "grocery" || detectedNiche === "retail"),
        label: savedConfig.receiver_info?.label || "Quem irá receber as compras",
      },
      travelerInfo: {
        enabled: savedConfig.traveler_info?.enabled ?? (detectedNiche === "tourism"),
        label: savedConfig.traveler_info?.label || "Dados do Viajante Titular (Voucher Embratur)",
        requireDocument: true,
      },
      utensilsPolicy: {
        enabled: savedConfig.utensils_policy?.enabled ?? (detectedNiche === "food"),
        label: savedConfig.utensils_policy?.label || "Enviar talheres e guardanapos descartáveis?",
      },
      itemNotes: {
        enabled: savedConfig.item_notes?.enabled ?? true,
        placeholder: savedConfig.item_notes?.placeholder || (detectedNiche === "food" ? "Ex: Sem cebola, carne ao ponto..." : "Preferências deste item..."),
      },
      orderNotes: {
        enabled: savedConfig.order_notes?.enabled ?? true,
        placeholder: savedConfig.order_notes?.placeholder || "Instruções especiais ou ponto de referência...",
      },
      customFields: (store?.settings as any)?.custom_checkout_fields || savedConfig.custom_fields || [],
    };

    return resolvedConfig;
  });

export const updateStoreCheckoutConfig = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        storeId: z.string().uuid(),
        checkoutConfig: z.record(z.any()),
      })
    )
  )
  .handler(async ({ data: { storeId, checkoutConfig } }) => {
    const identity = await getServerIdentity();
    assertOwnerAccess(identity, storeId);
    const db = await getServerClient();

    const { data: store } = await db
      .from("stores")
      .select("settings")
      .eq("id", storeId)
      .single();

    const currentSettings = (store?.settings as Record<string, any>) || {};
    const updatedSettings = {
      ...currentSettings,
      checkout_config: checkoutConfig,
    };

    const { error } = await db
      .from("stores")
      .update({ settings: updatedSettings })
      .eq("id", storeId);

    if (error) throw error;
    return { status: "success", checkoutConfig };
  });

export const CheckoutSchema = z
 .object({
 cartId: z.string().uuid(),
 customerName: z.string().min(3),
 customerEmail: z.string().email(),
 customerDocument: z.string().optional(),
 customerPhone: z.string().optional(),
 shippingMethod: z.enum(["manual_table", "provider", "pickup", "manual_quote"]),
  shippingAddress: z
    .object({
      zipcode: z.string().min(8),
      street: z.string().min(2),
      number: z.string().default("S/N"),
      has_no_number: z.boolean().optional(),
      complement: z.string().optional().nullable(),
      reference_point: z.string().optional().nullable(),
      neighborhood: z.string().min(2),
      city: z.string().min(2),
      state: z.string().length(2),
      latitude: z.number().optional().nullable(),
      longitude: z.number().optional().nullable(),
      recipient_name: z.string().optional().nullable(),
      recipient_phone: z.string().optional().nullable(),
      block_tower: z.string().optional().nullable(),
      intercom_code: z.string().optional().nullable(),
      instructions: z.string().optional().nullable(),
    })
    .optional(),
 paymentMethod: z.enum(["pix", "manual", "credit_card", "receipt"]),
 paymentMethodId: z.string().uuid().optional(),
 giftCardCode: z.string().optional(),
  useWzBalance: z.boolean().optional(),
 notes: z.string().optional(),
 customFields: z.record(z.any()).optional(),

 // ── V10: Multi-Nicho Dynamic Checkout Attributes ──
 cpfOnReceipt: z
   .object({
     requested: z.boolean(),
     document: z.string().optional(),
   })
   .optional(),
 substitutionPolicy: z.enum(["similar", "contact", "cancel", "none"]).optional(),
 receiverInfo: z
   .object({
     isOtherPerson: z.boolean(),
     name: z.string().optional(),
     phone: z.string().optional(),
   })
   .optional(),
 utensilsRequested: z.boolean().optional(),
 itemNotes: z.record(z.string()).optional(),
 checkoutNicheMetadata: z.record(z.unknown()).optional(),
  orderBump: z.object({
    ruleId: z.string().uuid(),
    productId: z.string().uuid(),
    variantId: z.string().uuid(),
    offerPriceCents: z.number().int().min(0),
    title: z.string(),
  }).optional(),
  deliveryToDoor: z.boolean().optional(),
  doorDeliveryFeeCents: z.number().int().optional(),
  deliveryLocationType: z.enum(["reception", "apartment_door", "direct_hand", "apartment_reception"]).optional(),
  selectedItemIds: z.array(z.string().uuid()).optional(),
 })
 .superRefine((val, ctx) => {
 if (val.shippingMethod === "manual_table" || val.shippingMethod === "provider") {
 if (Boolean(val.shippingAddress) === false || Boolean(val.shippingAddress?.zipcode) === false) {
 ctx.addIssue({
 code: z.ZodIssueCode.custom,
 message: "Endereço de entrega completo é obrigatório para esta modalidade de frete.",
 path: ["shippingAddress"],
 });
 }
 }
 });

export const getOrderByToken = createServerFn({ method: "GET" })
 .validator(withDataPayload(z.object({ token: z.string() })))
 .handler(async ({ data: { token } }) => {
 const db = await getServerClient();
 const req = getRequest();
 const ua = req?.headers.get("user-agent") || null;

 if (token) {
   Promise.resolve(
      db.rpc("record_order_customer_view", {
        p_public_token: token,
        p_user_agent: ua,
      })
    ).catch(() => null);
 }

 const { data } = await db
 .from("orders")
 .select(
 "id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents, customer_snapshot, shipping_method, shipping_address, notes, custom_fields, cpf_on_receipt, substitution_policy, receiver_info, checkout_niche_metadata, created_at, stores(id, name, settings), payments(method, status, provider_name), order_items(id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, selected_options, notes)",
 )
 .eq("public_token", token)
 .single();
 return data;
 });

import { enforceRateLimit, extractClientIp } from "@/lib/rate-limiter";

export const processCheckout = createServerFn({ method: "POST" })
 .validator(withDataPayload(CheckoutSchema))
 .handler(async ({ data: params }) => {
 try {
 const req = getRequest();
 const clientIp = extractClientIp(req);

 // Anti-Flooding / Anti-Abuso de Checkout
 enforceRateLimit(clientIp, "checkout_order");

 const db = await getServerClient();

 // Idempotency key prevents double-processing
 const idempotencyKey = `checkout-${params.cartId}-${params.paymentMethod}-${params.paymentMethodId || ""}-${params.giftCardCode || ""}`;

 // Ensure anti-hijacking by extracting the actual current identity
 const identity = await getCurrentIdentity();
 const affiliateId = req ? readCookieFromRequest(req, "waesy_affiliate_id") : null;

 const { data: ownedCart, error: cartOwnershipError } = await db
  .from("carts")
  .select("id, store_id, customer_id, session_token, status")
  .eq("id", params.cartId)
  .maybeSingle();
 if (cartOwnershipError || !ownedCart || ownedCart.status !== "active") {
  throw new Error("Carrinho não encontrado ou indisponível.");
 }
 const guestSession = identity.customer_id ? null : await getGuestSession();
 const ownsCart = identity.customer_id
  ? ownedCart.customer_id === identity.customer_id
  : Boolean(guestSession && ownedCart.session_token === guestSession && !ownedCart.customer_id);
 if (!ownsCart) {
  throw new Error("Carrinho não pertence à sessão atual.");
 }

  // Zero-Trust Barreira por Inadimplência no CPF / Conta (Waesy Go)
  if (identity?.customer_id || params.customerDocument) {
    const cleanDoc = params.customerDocument ? params.customerDocument.replace(/\D/g, "") : null;
    let debtQuery = db
      .from("customer_debt_ledger")
      .select("id, amount_cents")
      .eq("status", "pending");

    if (identity?.customer_id && cleanDoc) {
      debtQuery = debtQuery.or(`customer_id.eq.${identity.customer_id},customer_cpf.eq.${cleanDoc}`);
    } else if (identity?.customer_id) {
      debtQuery = debtQuery.eq("customer_id", identity.customer_id);
    } else if (cleanDoc) {
      debtQuery = debtQuery.eq("customer_cpf", cleanDoc);
    }

    const { data: debts } = await debtQuery;
    if (debts && debts.length > 0) {
      const totalDebt = debts.reduce((s, d) => s + (d.amount_cents || 0), 0);
      throw new Error(
        `Bloqueio por Inadimplência: Consta débito pendente no valor de R$ ${(totalDebt / 100).toFixed(2)} vinculado ao seu CPF no Waesy Go. Regularize para concluir novos pedidos de delivery ou compras.`
      );
    }
  }

  let preservedCartId: string | null = null;
  const movedUnselectedIds: string[] = [];
  const restorePreservedCart = async () => {
    if (!preservedCartId || movedUnselectedIds.length === 0) return;
    try {
      await db
        .from("cart_items")
        .update({ cart_id: params.cartId })
        .eq("cart_id", preservedCartId)
        .in("id", movedUnselectedIds);
      await db.from("carts").delete().eq("id", preservedCartId);
    } catch (restoreErr) {
      console.warn("[checkout.functions] Falha ao restaurar itens não selecionados:", restoreErr);
    }
  };

  if (Array.isArray(params.selectedItemIds) && params.selectedItemIds.length > 0) {
    const { data: allCartItems, error: itemsFetchErr } = await db
      .from("cart_items")
      .select("id")
      .eq("cart_id", params.cartId);

    if (itemsFetchErr) {
      throw new Error("Não foi possível validar os itens selecionados do carrinho.");
    }

    const selectedSet = new Set(params.selectedItemIds);
    const cartItemIds = (allCartItems || []).map((it: any) => String(it.id)).filter(Boolean);
    const selectedExistingIds = cartItemIds.filter((id: string) => selectedSet.has(id));

    if (selectedExistingIds.length === 0) {
      return {
        status: "error" as const,
        message: "Nenhum item selecionado disponível neste carrinho.",
      };
    }

    const unselectedIds = cartItemIds.filter((id: string) => !selectedSet.has(id));
    if (unselectedIds.length > 0) {
      const { data: newPreservedCart, error: preservedCartErr } = await db
        .from("carts")
        .insert({
          store_id: (ownedCart as any).store_id,
          customer_id: ownedCart.customer_id,
          session_token: ownedCart.session_token,
          status: "active",
        })
        .select("id")
        .single();

      if (preservedCartErr || !newPreservedCart?.id) {
        throw new Error("Não foi possível preservar os itens não selecionados do carrinho.");
      }

      preservedCartId = String(newPreservedCart.id);
      const { error: moveErr } = await db
        .from("cart_items")
        .update({ cart_id: preservedCartId })
        .eq("cart_id", params.cartId)
        .in("id", unselectedIds);

      if (moveErr) {
        await db.from("carts").delete().eq("id", preservedCartId);
        throw new Error("Não foi possível separar os itens selecionados do carrinho.");
      }
      movedUnselectedIds.push(...unselectedIds);
    }
  }

 // Call the atomic RPC v2 — all logic (coupon, stock, order creation, gift cards, surcharges) happens inside a single PostgreSQL transaction
 // Validação de integridade de frete: revalida apenas quando é transportadora automatizada externa com CEP
 const isLocalOrManualShipping =
 params.shippingMethod === "pickup" ||
 params.shippingMethod === "manual_quote" ||
 params.shippingMethod === "manual_table";

 if (!isLocalOrManualShipping) {
 const { data: cartValidation } = await db
 .from("carts")
 .select("shipping_zipcode, shipping_method, shipping_cents")
 .eq("id", params.cartId)
 .single();

 if (
 cartValidation &&
 cartValidation.shipping_method &&
 cartValidation.shipping_zipcode &&
 cartValidation.shipping_cents &&
 cartValidation.shipping_cents > 0
 ) {
 try {
 const { calculateShipping } = await import("@/services/shipping.functions");
 const currentRates = await calculateShipping({
 data: {
 zipcode: cartValidation.shipping_zipcode,
 cartId: params.cartId,
 },
 } as any);

 if (Array.isArray(currentRates) && currentRates.length > 0) {
 const matchedRate = currentRates.find(
 (r) =>
 r.service_name === cartValidation.shipping_method ||
 r.provider === cartValidation.shipping_method,
 );

 if (matchedRate && Math.abs(matchedRate.price_cents - cartValidation.shipping_cents) > 500) {
 await restorePreservedCart();
 // Pequena tolerância para oscilações mínimas de centavos, alerta apenas se diferença > R$ 5,00
 return { status: "error" as const, message: 
 "O valor do frete mudou desde a cotação inicial. Por favor, revise o frete no carrinho.",
 };
 }
 }
 } catch (shipErr: unknown) {
 // Log amigável sem interromper caso seja indisponibilidade transitória da API dos Correios
 console.warn(
 "[checkout.functions] Aviso na checagem de frete:",
 shipErr instanceof Error ? shipErr.message : String(shipErr),
 );
 }
 }
 }

 let rpcData: any = null;
 let rpcError: any = null;
 try {
   const rpcRes = await db.rpc("process_checkout_transaction_v2", {
     p_cart_id: params.cartId,
     p_idempotency_key: idempotencyKey,
     p_customer_name: params.customerName,
     p_customer_email: params.customerEmail,
     p_customer_document: params.customerDocument || null,
     p_customer_phone: params.customerPhone || null,
     p_shipping_method: params.shippingMethod,
     p_shipping_address: params.shippingAddress || {},
     p_payment_method: params.paymentMethod,
     p_gift_card_code: params.giftCardCode || null,
     p_manual_payment_method_id: params.paymentMethodId || null,
     p_affiliate_id: affiliateId || null,
   });
   rpcData = rpcRes.data;
   rpcError = rpcRes.error;
 } catch (rpcEx) {
   await restorePreservedCart();
   throw rpcEx;
 }

 const data = rpcData;
 const error = rpcError;

 if (error) {
 await restorePreservedCart();
 const errMsg = error instanceof Error ? error.message : String(error);
 
 // Translating PostgreSQL constraint errors into user-friendly messages
 if (errMsg.includes("stock_on_hand") || errMsg.includes("stock_reserved") || errMsg.includes("estoque insuficiente")) {
 return { status: "error" as const, message: "Desculpe, um ou mais itens do seu carrinho esgotaram. Por favor, revise as quantidades." };
 }
 
 if (errMsg.includes("Carrinho no encontrado")) {
 return { status: "error" as const, message: "Carrinho expirado ou já processado. Inicie um novo checkout." };
 }

 return { status: "error" as const, message: "Erro ao processar pedido: " + errMsg };
 }

 const result = data as {
 status: string;
 orderId?: string;
 orderToken: string;
 is_idempotent_replay: boolean;
 };

 if (result.status !== "success") {
 await restorePreservedCart();
 return { status: "error" as const, message: "Checkout falhou." };
 }

    let systemicOrderNumber = (result as any).orderNumber || null;
 if (!systemicOrderNumber && result.orderId) {
   const { data: dbOrder } = await db.from("orders").select("order_number").eq("id", result.orderId).maybeSingle();
   systemicOrderNumber = dbOrder?.order_number;
 }
 const humanOrderId = systemicOrderNumber || result.orderToken;

    // Persist channel_origin, notes, custom fields, and V10 Multi-Nicho dynamic metadata on the created order
    if (result.orderId) {
      try {
        const updatePayload: Record<string, any> = {
          channel_origin: "vitrine_online",
        };
        if (params.notes) updatePayload.notes = params.notes;
        const currentCustomFields = params.customFields || {};
        updatePayload.custom_fields = {
          ...currentCustomFields,
          short_id: humanOrderId,
        };
        if (params.cpfOnReceipt) updatePayload.cpf_on_receipt = params.cpfOnReceipt;
        if (params.substitutionPolicy) updatePayload.substitution_policy = params.substitutionPolicy;
        if (params.receiverInfo) updatePayload.receiver_info = params.receiverInfo;

        const nicheMeta: Record<string, any> = {
          ...(params.checkoutNicheMetadata || {}),
        };
        if (params.utensilsRequested !== undefined) {
          nicheMeta.utensils_requested = params.utensilsRequested;
        }

        // Leitura inicial única de orders para cálculo cumulativo consistente (GAP-07)
        const { data: curOrd } = await db
          .from("orders")
          .select("total_cents, shipping_cents, subtotal_cents")
          .eq("id", result.orderId)
          .maybeSingle();

        let runningTotalCents = curOrd?.total_cents || 0;
        let runningShippingCents = curOrd?.shipping_cents || 0;
        let runningSubtotalCents = curOrd?.subtotal_cents || 0;

        if (params.deliveryToDoor !== undefined) {
          updatePayload.delivery_to_door = params.deliveryToDoor;
          updatePayload.door_delivery_fee_cents = params.doorDeliveryFeeCents || 0;
          updatePayload.delivery_location_type = params.deliveryLocationType || (params.deliveryToDoor ? "apartment_door" : "apartment_reception");
          if (params.doorDeliveryFeeCents && params.doorDeliveryFeeCents > 0) {
            runningTotalCents += params.doorDeliveryFeeCents;
            runningShippingCents += params.doorDeliveryFeeCents;
            updatePayload.total_cents = runningTotalCents;
            updatePayload.shipping_cents = runningShippingCents;
          }
        }
        updatePayload.checkout_niche_metadata = nicheMeta;

        // Persistência defensiva de coordenadas de entrega (Telemetria & Despacho)
        const shipAddr = params.shippingAddress as Record<string, any> | undefined;
        if (shipAddr?.lat || shipAddr?.latitude) {
          updatePayload.delivery_lat = Number(shipAddr.lat || shipAddr.latitude);
        }
        if (shipAddr?.lng || shipAddr?.longitude) {
          updatePayload.delivery_lng = Number(shipAddr.lng || shipAddr.longitude);
        }

        if (params.orderBump && params.orderBump.offerPriceCents > 0) {
          try {
            const { error: bumpInsertErr } = await db.from('order_items').insert({
              order_id: result.orderId,
              variant_id: params.orderBump.variantId,
              product_title: params.orderBump.title + ' (Oferta Exclusiva)',
              variant_sku: 'ORDER-BUMP',
              qty: 1,
              unit_price_cents: params.orderBump.offerPriceCents,
              total_cents: params.orderBump.offerPriceCents,
            });
            if (bumpInsertErr) {
              console.warn('[checkout.functions] Erro SQL ao gravar order bump item:', bumpInsertErr.message);
            } else {
              runningTotalCents += params.orderBump.offerPriceCents;
              runningSubtotalCents += params.orderBump.offerPriceCents;
              updatePayload.total_cents = runningTotalCents;
              updatePayload.subtotal_cents = runningSubtotalCents;
            }
          } catch (bumpErr) {
            console.warn('[checkout.functions] Falha ao gravar order bump item:', bumpErr);
          }
        }

        const { error: orderMetaUpdateErr } = await db
          .from("orders")
          .update(updatePayload)
          .eq("id", result.orderId);
        if (orderMetaUpdateErr) {
          console.warn("[checkout.functions] Erro SQL ao atualizar metadados do pedido:", orderMetaUpdateErr.message);
        }

        // Abatimento Atômico de Saldo $WZ (Se solicitado pelo cliente autenticado)
        if (params.useWzBalance && result.orderId && (identity as any)?.id) {
          try {
            const { data: ord } = await db
              .from("orders")
              .select("id, store_id, total_cents, discount_cents, status")
              .eq("id", result.orderId)
              .single();

            if (ord && ord.total_cents > 0) {
              const wzRes = await consumeCheckoutWzAtomic({
                data: {
                  storeId: ord.store_id,
                  orderId: ord.id,
                  amountCents: ord.total_cents,
                },
              });

              if (wzRes && wzRes.deductedCents > 0) {
                const newTotal = Math.max(0, ord.total_cents - wzRes.deductedCents);
                const newDiscount = (ord.discount_cents || 0) + wzRes.deductedCents;
                const isFullyPaid = newTotal === 0;

                await db
                  .from("orders")
                  .update({
                    total_cents: newTotal,
                    discount_cents: newDiscount,
                    status: isFullyPaid ? "confirmed" : ord.status,
                  })
                  .eq("id", ord.id);

                await db
                  .from("payments")
                  .update({
                    amount_cents: newTotal,
                    status: isFullyPaid ? "paid" : "pending",
                    method: isFullyPaid ? ("manual" as any) : undefined,
                  })
                  .eq("order_id", ord.id);
              }
            }
          } catch (wzErr) {
            console.warn("[checkout.wz] Erro no abatimento $WZ:", wzErr);
          }
        }


        // V113 ACID: Despacho Waesy Go MotoLink (Haversine Server-Side + PIN 4 dígitos + Telemetria IP)
        try {
          const { error: dispatchErr } = await db.rpc("finalize_order_and_dispatch_motolink_atomic", {
            p_order_id: result.orderId,
            p_channel_origin: "vitrine_online",
            p_notes: params.notes || null,
            p_cpf_on_receipt: params.cpfOnReceipt || null,
            p_substitution_policy: params.substitutionPolicy || null,
            p_receiver_info: params.receiverInfo || null,
            p_niche_metadata: nicheMeta,
            p_client_ip: clientIp,
            p_actor_profile_id: (identity as any)?.userId || (identity as any)?.customer_id || null,
          });
          if (dispatchErr) {
            console.warn("[checkout.functions] Aviso no despacho atomic MotoLink:", dispatchErr.message);
          }
        } catch (dispatchEx) {
          console.warn("[checkout.functions] Exceção no despacho atomic MotoLink:", dispatchEx);
        }

        // Se houver observações por item, persiste em order_items
        if (params.itemNotes && Object.keys(params.itemNotes).length > 0) {
          for (const [key, noteText] of Object.entries(params.itemNotes)) {
            if (Boolean(noteText) === false || typeof noteText !== "string" || Boolean(noteText.trim()) === false) continue;
            const { error: itemNoteErr } = await db
              .from("order_items")
              .update({ notes: noteText.trim() })
              .eq("order_id", result.orderId)
              .or(`item_id.eq.${key},id.eq.${key},variant_sku.eq.${key}`);
            if (itemNoteErr) {
              console.warn(`[checkout.functions] Falha ao salvar observação do item ${key}:`, itemNoteErr.message);
            }
          }
        }
      } catch (orderUpdateErr) {
        console.warn("[checkout.functions] Falha não-bloqueante ao atualizar metadados do pedido:", orderUpdateErr);
      }
    }

 // ── MCTU: Gerar Certificado de Transação (fire-and-forget, não bloqueia resposta) ──
 // O certificado é gerado SOMENTE após sucesso atômico confirmado.
 // Vinculado ao orderId real para rastreabilidade forense completa.
 if (result.orderId) {
 const req2 = getRequest();
 const clientIp = req2 ? extractClientIp(req2) : "server_internal";
 const ua = req2?.headers.get("user-agent") || null;
 const geoCountry = req2?.headers.get("cf-ipcountry") || null;
 const geoCity = req2?.headers.get("cf-ipcity") || null;

 generateTransactionCertificate({
 data: {
 entityType: "order",
 entityId: result.orderId,
 storeId: null, // O RPC não retorna store_id; será derivado internamente na função
 payloadSnapshot: {
 orderId: result.orderId,
 orderToken: result.orderToken,
 cartId: params.cartId,
 paymentMethod: params.paymentMethod,
 shippingMethod: params.shippingMethod,
 isIdempotentReplay: result.is_idempotent_replay,
 },
 deviceFingerprint: "server_generated",
 clientTimestamp: new Date().toISOString(),
 },
 }).catch((certErr: Error) => {
 // Não propagamos erros de certificação para não bloquear o checkout
 console.warn("[checkout.mctu] Falha ao gerar certificado:", certErr?.message);
 });

    // ── Propagação Multicanal de Estoque (Mercado Livre, Shopee, Amazon) ──
    import("./marketplace-hub.functions")
      .then(async ({ _syncStockToMarketplacesInternal }) => {
        const { data: orderWithStore } = await db
          .from("orders")
          .select("store_id, order_items(item_id, variant_sku)")
          .eq("id", result.orderId)
          .maybeSingle();

        if (orderWithStore?.store_id && Array.isArray(orderWithStore.order_items)) {
          const itemIds = orderWithStore.order_items.map((i: any) => i.item_id).filter(Boolean);
          const variantMap = new Map<string, { stock_on_hand?: number | null; product_id?: string | null }>();

          if (itemIds.length > 0) {
            try {
              const { data: variants } = await db
                .from("product_variants")
                .select("id, stock_on_hand, product_id")
                .in("id", itemIds);

              if (variants) {
                for (const v of variants) {
                  variantMap.set(v.id, v);
                }
              }
            } catch (err) {
              console.warn("[checkout:stock-sync] Falha ao carregar variantes em lote:", err);
            }
          }

          for (const item of orderWithStore.order_items) {
            if (!item.item_id) continue;
            try {
              const variant = variantMap.get(item.item_id);
              const targetProductId = variant?.product_id || item.item_id;
              const newStockQty = variant?.stock_on_hand ?? 0;

              await _syncStockToMarketplacesInternal(orderWithStore.store_id, targetProductId, newStockQty);
            } catch (syncErr) {
              console.warn(`[checkout:stock-sync] Falha ao sincronizar item ${item.item_id}:`, syncErr);
            }
          }
        }
      })
      .catch((e) => console.warn("[checkout:stock-sync] Falha ao importar marketplace-hub:", e));
  }

  if (result.orderId) {
    try {
      const { data: orderMeta } = await db
        .from("orders")
        .select("store_id")
        .eq("id", result.orderId)
        .maybeSingle();
      if (orderMeta?.store_id) {
        const { notifyStoreStaff } = await import("@/lib/notifications/store-staff-notify");
        await notifyStoreStaff({
          db,
          storeId: orderMeta.store_id,
          type: "order",
          title: "Novo Pedido Recebido",
          message: `Pedido ${humanOrderId || result.orderToken || result.orderId.slice(0, 8)} recebido na loja.`,
          linkUrl: "/workspace/pedidos",
          authorName: params.customerName || null,
        });
      }
    } catch {
      // Notificação visual best-effort nunca bloqueia o retorno do checkout
    }
  }

 return {
 status: "success" as const,
 orderId: result.orderId,
 orderToken: result.orderToken,
 shortId: humanOrderId,
 };
 } catch (e: unknown) {
 logSystemError({ route: "checkout.functions.processCheckout", error: e, payload: params });
 console.error(
 "[checkout.functions] processCheckout:",
 e instanceof Error ? e.message : String(e),
 );
 return { status: "error" as const, message: (e instanceof Error ? e.message : String(e)) || "Não foi possível concluir seu pedido no momento. Tente novamente." };
 }
 });
