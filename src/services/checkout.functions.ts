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
import { calcInstallmentScheduleCents } from "@/lib/pricing/price-calculator";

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
 installments: z.number().int().min(1).max(36).optional(),
 passengerCount: z.number().int().min(1).max(50).optional(),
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
  locationId: z.string().uuid().optional(),
  attribution: z
    .object({
      deviceId: z.string().optional(),
      fbp: z.string().optional(),
      fbc: z.string().optional(),
      fbclid: z.string().optional(),
      gclid: z.string().optional(),
      gbraid: z.string().optional(),
      wbraid: z.string().optional(),
      ttclid: z.string().optional(),
      ctwaClid: z.string().optional(),
      utmSource: z.string().optional(),
      utmMedium: z.string().optional(),
      utmCampaign: z.string().optional(),
      utmTerm: z.string().optional(),
      utmContent: z.string().optional(),
      adId: z.string().optional(),
      adsetId: z.string().optional(),
      campaignId: z.string().optional(),
      adPlatform: z.string().optional(),
      landingUrl: z.string().optional(),
      referrer: z.string().optional(),
    })
    .optional(),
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
 "id, order_number, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents, customer_snapshot, shipping_method, shipping_address, notes, custom_fields, cpf_on_receipt, substitution_policy, receiver_info, checkout_niche_metadata, created_at, stores(id, name, settings), payments(method, status, provider_name, gateway_payload), order_items(id, product_title, variant_sku, qty, unit_price_cents, total_cents, item_type, item_id, selected_options, notes)",
 )
 .eq("public_token", token)
 .single();
 return data;
 });

import { enforceRateLimit, extractClientIp } from "@/lib/rate-limiter";
import {
  resolveStorePaymentPolicy,
  assertPaymentPolicyCompliance,
  validateOnboardingFieldsServerSide,
} from "@/lib/pricing/payment-policy";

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
 const selectedItemsKey = Array.isArray(params.selectedItemIds) ? [...params.selectedItemIds].sort().join(",") : "all";
 const idempotencyKey = `checkout-${params.cartId}-${params.paymentMethod}-${params.paymentMethodId || ""}-${params.giftCardCode || ""}-${params.orderBump?.variantId || ""}-${params.deliveryToDoor ? "door" : "std"}-${params.deliveryLocationType || ""}-${params.passengerCount || 1}-${params.installments || 1}-${selectedItemsKey}-${params.useWzBalance ? "wz" : "nowz"}`;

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

 // Validação Zero-Trust da Política Global de Pagamentos & Unidade/Filial da Loja
 let resolvedStoreLocation: {
   id: string;
   label?: string | null;
   inventory_location_id?: string | null;
   operational_status?: string | null;
   emergency_pause_until?: string | null;
   min_order_cents?: number | null;
   accepts_delivery?: boolean | null;
   accepts_pickup?: boolean | null;
   auto_accept_orders?: boolean | null;
 } | null = null;
 let storeAutoAcceptOrders = false;

 if (ownedCart.store_id) {
  const [{ data: policyStore }, { data: candidateLocations }] = await Promise.all([
    db
      .from("stores")
      .select("id, pix_key, payment_instructions, settings")
      .eq("id", ownedCart.store_id)
      .maybeSingle(),
    db
      .from("store_locations")
      .select(
        "id, label, is_primary, inventory_location_id, operational_status, emergency_pause_until, min_order_cents, accepts_delivery, accepts_pickup, auto_accept_orders",
      )
      .eq("store_id", ownedCart.store_id)
      .eq("is_active", true)
      .order("is_primary", { ascending: false })
      .then((r) => r, () => ({ data: [] as any[] })),
  ]);

  if (Array.isArray(candidateLocations) && candidateLocations.length > 0) {
    resolvedStoreLocation = params.locationId
      ? (candidateLocations.find((l: any) => l.id === params.locationId) || null)
      : (candidateLocations[0] || null);
    if (params.locationId && !resolvedStoreLocation) {
      return {
        status: "error" as const,
        message: "Unidade selecionada não encontrada ou inativa para esta loja.",
      };
    }
    if (resolvedStoreLocation) {
      const pauseMs = resolvedStoreLocation.emergency_pause_until
        ? new Date(resolvedStoreLocation.emergency_pause_until).getTime()
        : 0;
      const unitClosed =
        resolvedStoreLocation.operational_status === "inactive" ||
        resolvedStoreLocation.operational_status === "closed" ||
        resolvedStoreLocation.operational_status === "paused" ||
        pauseMs > Date.now();
      if (unitClosed) {
        return {
          status: "error" as const,
          message: `A unidade ${resolvedStoreLocation.label || "selecionada"} está pausada ou fechada no momento.`,
        };
      }
      if (params.shippingMethod === "pickup" && resolvedStoreLocation.accepts_pickup === false) {
        return {
          status: "error" as const,
          message: "Esta unidade não aceita retirada no local no momento.",
        };
      }
      if (
        (params.shippingMethod === "manual_table" || params.shippingMethod === "provider") &&
        resolvedStoreLocation.accepts_delivery === false
      ) {
        return {
          status: "error" as const,
          message: "Esta unidade não aceita entregas (delivery) no momento.",
        };
      }
    }
  }

  if (policyStore) {
   storeAutoAcceptOrders = Boolean((policyStore.settings as any)?.auto_accept_orders);
   const storePolicy = resolveStorePaymentPolicy(policyStore);
   const normalizedCpfOnReceipt =
    typeof params.cpfOnReceipt === "string"
     ? params.cpfOnReceipt
     : params.cpfOnReceipt?.requested
      ? params.cpfOnReceipt.document || ""
      : "";
   const onboardingCheck = validateOnboardingFieldsServerSide({
    policy: storePolicy,
    channel: "online_store",
    customFields: params.customFields,
    cpf: normalizedCpfOnReceipt || params.customerDocument,
   });
   if (!onboardingCheck.valid) {
    return {
     status: "error" as const,
     message: `Campos obrigatórios ausentes: ${onboardingCheck.missing.join(", ")}`,
    };
   }
   if (params.paymentMethod !== "manual") {
    try {
     assertPaymentPolicyCompliance({
      policy: storePolicy,
      channel: "online_store",
      method: params.paymentMethod,
      totalCents: 0,
     });
    } catch (policyErr: any) {
     return {
      status: "error" as const,
      message: policyErr?.message || "Método de pagamento não permitido pela política da loja.",
     };
    }
   }
  }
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

 // Short-circuit em replay idempotente: jamais re-inserir orderBump, taxa de porta ou debitar $WZ novamente
 if (result.is_idempotent_replay) {
  let replayTotalCents: number | undefined;
  let replayOrderStatus: string | undefined;
  if (result.orderId) {
   const { data: replayOrderSnap } = await db
    .from("orders")
    .select("total_cents, status")
    .eq("id", result.orderId)
    .maybeSingle();
   replayTotalCents = replayOrderSnap?.total_cents;
   replayOrderStatus = replayOrderSnap?.status;
  }
  return {
   status: "success" as const,
   orderId: result.orderId,
   orderToken: result.orderToken,
   shortId: (result as any).orderNumber || result.orderToken,
   totalCents: replayTotalCents,
   orderStatus: replayOrderStatus,
   is_idempotent_replay: true,
  };
 }

    let systemicOrderNumber = (result as any).orderNumber || null;
 if (!systemicOrderNumber && result.orderId) {
   const { data: dbOrder } = await db.from("orders").select("order_number").eq("id", result.orderId).maybeSingle();
   systemicOrderNumber = dbOrder?.order_number;
 }
 const humanOrderId = systemicOrderNumber || result.orderToken;

    // Persist channel_origin, location_id, auto_accept_orders, notes, custom fields, and V10 Multi-Nicho dynamic metadata on the created order
    if (result.orderId) {
      try {
        const metaChannel = String((params.checkoutNicheMetadata as any)?.channel || "").trim();
        const updatePayload: Record<string, any> = {
          channel_origin: metaChannel === "branded_app" ? "waesy_app" : "vitrine_online",
        };
        if (resolvedStoreLocation?.id) {
          updatePayload.location_id = resolvedStoreLocation.id;
        }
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

        // Leitura inicial única de orders para cálculo cumulativo consistente (GAP-07 + REQ-W1-01)
        const [{ data: curOrd }, { data: storeRow }, { data: manualMethodRow }] = await Promise.all([
          db
            .from("orders")
            .select("id, store_id, total_cents, shipping_cents, subtotal_cents, discount_cents, status")
            .eq("id", result.orderId)
            .maybeSingle(),
          ownedCart?.store_id
            ? db.from("stores").select("id, settings").eq("id", ownedCart.store_id).maybeSingle()
            : Promise.resolve({ data: null }),
          params.paymentMethod === "manual" && params.paymentMethodId && ownedCart?.store_id
            ? db
                .from("manual_payment_methods")
                .select("id, discount_percentage, surcharge_percentage")
                .eq("id", params.paymentMethodId)
                .eq("store_id", ownedCart.store_id)
                .eq("is_active", true)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        const baseSubtotalCents = curOrd?.subtotal_cents || 0;
        let runningTotalCents = curOrd?.total_cents || 0;
        let runningShippingCents = curOrd?.shipping_cents || 0;
        let runningSubtotalCents = baseSubtotalCents;
        let runningDiscountCents = curOrd?.discount_cents || 0;
        let prePaymentTotalBeforeWz = runningTotalCents;

        // 1) Multiplicador de passageiros de turismo (verificado no servidor a partir do metadado de passageiros)
        const metaPassengers = Array.isArray(nicheMeta?.passengers) ? nicheMeta.passengers : [];
        const verifiedPassengerCount =
          nicheMeta?.niche === "tourism"
            ? Math.max(1, Math.min(50, params.passengerCount || metaPassengers.length || 1))
            : 1;
        if (verifiedPassengerCount > 1 && baseSubtotalCents > 0) {
          const extraPassengersSubtotal = baseSubtotalCents * (verifiedPassengerCount - 1);
          runningSubtotalCents += extraPassengersSubtotal;
          runningTotalCents += extraPassengersSubtotal;
          prePaymentTotalBeforeWz += extraPassengersSubtotal;
          updatePayload.subtotal_cents = runningSubtotalCents;
          updatePayload.total_cents = runningTotalCents;
        }

        // 2) Desconto ou acréscimo da forma de pagamento (PIX ou método manual da loja)
        const resolvedPolicy = resolveStorePaymentPolicy(storeRow || {});
        const onlineMethods = resolvedPolicy.channels.online_store.methods;
        let verifiedPaymentDiscountCents = 0;
        let verifiedPaymentSurchargeCents = 0;

        if (params.paymentMethod === "manual" && manualMethodRow) {
          const discPct = Number((manualMethodRow as any).discount_percentage || 0);
          const surPct = Number((manualMethodRow as any).surcharge_percentage || 0);
          if (discPct > 0) {
            verifiedPaymentDiscountCents = Math.round(baseSubtotalCents * (discPct / 100));
          } else if (surPct > 0) {
            verifiedPaymentSurchargeCents = Math.round(baseSubtotalCents * (surPct / 100));
          }
        } else if (params.paymentMethod === "pix" && onlineMethods.pix.enabled) {
          const pixDiscountPercent = Number((onlineMethods.pix.max_discount_bps / 100).toFixed(2));
          if (onlineMethods.pix.enabled && pixDiscountPercent > 0) {
            verifiedPaymentDiscountCents = Math.round(baseSubtotalCents * (pixDiscountPercent / 100));
          }
        }

        if (verifiedPaymentDiscountCents > 0) {
          runningDiscountCents += verifiedPaymentDiscountCents;
          runningTotalCents = Math.max(0, runningTotalCents - verifiedPaymentDiscountCents);
          updatePayload.discount_cents = runningDiscountCents;
          updatePayload.total_cents = runningTotalCents;
        }
        if (verifiedPaymentSurchargeCents > 0) {
          runningTotalCents += verifiedPaymentSurchargeCents;
          updatePayload.total_cents = runningTotalCents;
        }

        if (params.deliveryToDoor !== undefined) {
          const verifiedDoorFeeCents = params.deliveryToDoor ? 500 : 0;
          updatePayload.delivery_to_door = params.deliveryToDoor;
          updatePayload.door_delivery_fee_cents = verifiedDoorFeeCents;
          updatePayload.delivery_location_type = params.deliveryLocationType || (params.deliveryToDoor ? "apartment_door" : "apartment_reception");
          if (verifiedDoorFeeCents > 0) {
            runningTotalCents += verifiedDoorFeeCents;
            runningShippingCents += verifiedDoorFeeCents;
            prePaymentTotalBeforeWz += verifiedDoorFeeCents;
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

        if (params.orderBump && params.orderBump.variantId) {
          try {
            const { data: bumpVariant } = await db
              .from("product_variants")
              .select("id, stock_on_hand, price_override_cents, products(store_id, title, price_cents)")
              .eq("id", params.orderBump.variantId)
              .maybeSingle();

            const bumpStoreId = (bumpVariant as any)?.products?.store_id;
            const verifiedBumpPriceCents = Number(
              (bumpVariant as any)?.price_override_cents ??
                (bumpVariant as any)?.products?.price_cents ??
                0,
            );
            if (bumpVariant && bumpStoreId === ownedCart.store_id && verifiedBumpPriceCents > 0) {
              const { error: bumpInsertErr } = await db.from('order_items').insert({
                order_id: result.orderId,
                variant_id: bumpVariant.id,
                product_title: ((bumpVariant as any)?.products?.title || params.orderBump.title) + ' (Oferta Exclusiva)',
                variant_sku: 'ORDER-BUMP',
                qty: 1,
                unit_price_cents: verifiedBumpPriceCents,
                total_cents: verifiedBumpPriceCents,
              });
              if (bumpInsertErr) {
                console.warn('[checkout.functions] Erro SQL ao gravar order bump item:', bumpInsertErr.message);
              } else {
                const currentBumpStock = Number((bumpVariant as any).stock_on_hand ?? 0);
                if (currentBumpStock > 0) {
                  await db
                    .from("product_variants")
                    .update({ stock_on_hand: currentBumpStock - 1, updated_at: new Date().toISOString() })
                    .eq("id", bumpVariant.id);
                }
                runningTotalCents += verifiedBumpPriceCents;
                runningSubtotalCents += verifiedBumpPriceCents;
                prePaymentTotalBeforeWz += verifiedBumpPriceCents;
                updatePayload.total_cents = runningTotalCents;
                updatePayload.subtotal_cents = runningSubtotalCents;
              }
            }
          } catch (bumpErr) {
            console.warn('[checkout.functions] Falha ao gravar order bump item:', bumpErr);
          }
        }

        // 2.5) Abatimento Atômico de Saldo $WZ ANTES do cálculo de parcelamento/juros (paridade com _store.checkout.tsx)
        let wzDeductedCents = 0;
        let isWzFullyPaid = false;
        const resolvedStoreIdForWz = ownedCart.store_id || curOrd?.store_id;
        if (params.useWzBalance && result.orderId && identity?.customer_id && resolvedStoreIdForWz && runningTotalCents > 0) {
          try {
            const wzRes = await consumeCheckoutWzAtomic({
              data: {
                storeId: resolvedStoreIdForWz,
                orderId: result.orderId,
                amountCents: runningTotalCents,
              },
            });

            if (wzRes && wzRes.deductedCents > 0) {
              wzDeductedCents = wzRes.deductedCents;
              runningTotalCents = Math.max(0, runningTotalCents - wzDeductedCents);
              runningDiscountCents += wzDeductedCents;
              isWzFullyPaid = runningTotalCents === 0;
              updatePayload.total_cents = runningTotalCents;
              updatePayload.discount_cents = runningDiscountCents;
              if (isWzFullyPaid) {
                updatePayload.status = "confirmed";
              }
            }
          } catch (wzErr) {
            console.warn("[checkout.wz] Erro no abatimento $WZ:", wzErr);
          }
        }

        const basePrePaymentTotalCents = Math.max(0, prePaymentTotalBeforeWz - wzDeductedCents);
        const paymentAdjustmentCents = verifiedPaymentSurchargeCents - verifiedPaymentDiscountCents;
        nicheMeta.base_pre_payment_total_cents = basePrePaymentTotalCents;
        nicheMeta.base_subtotal_cents = baseSubtotalCents;
        nicheMeta.payment_adjustment_cents = paymentAdjustmentCents;
        nicheMeta.payment_discount_cents = verifiedPaymentDiscountCents;
        nicheMeta.payment_surcharge_cents = verifiedPaymentSurchargeCents;
        nicheMeta.wz_deducted_cents = wzDeductedCents;
        nicheMeta.payment_method = params.paymentMethod;
        nicheMeta.payment_method_id = params.paymentMethod === "manual" ? (params.paymentMethodId || null) : null;
        nicheMeta.installment_interest_cents = 0;
        nicheMeta.installments = 1;
        updatePayload.checkout_niche_metadata = nicheMeta;

        // 3) Juros de parcelamento de cartão de crédito sobre o saldo líquido pós-$WZ
        const requestedInstallments =
          params.paymentMethod === "credit_card"
            ? Math.max(1, Math.min(Math.max(1, onlineMethods.credit_card.max_installments), params.installments || 1))
            : 1;
        if (params.paymentMethod === "credit_card" && requestedInstallments > 1 && runningTotalCents > 0) {
          const freeInst = Math.min(
            Math.max(1, onlineMethods.credit_card.max_installments),
            Math.max(0, onlineMethods.credit_card.interest_free_installments),
          );
          const monthlyRate = Number((onlineMethods.credit_card.monthly_interest_rate_bps / 100).toFixed(2)) / 100;
          if (requestedInstallments > freeInst && monthlyRate > 0) {
            const factor = Math.pow(1 + monthlyRate, requestedInstallments);
            const installmentValue = Math.round((runningTotalCents * (monthlyRate * factor)) / (factor - 1));
            const financedTotalCents = installmentValue * requestedInstallments;
            if (financedTotalCents > runningTotalCents) {
              nicheMeta.installments = requestedInstallments;
              nicheMeta.installment_interest_cents = financedTotalCents - runningTotalCents;
              runningTotalCents = financedTotalCents;
              updatePayload.total_cents = runningTotalCents;
              updatePayload.checkout_niche_metadata = nicheMeta;
            }
          } else {
            const schedule = calcInstallmentScheduleCents(runningTotalCents, requestedInstallments);
            nicheMeta.installments = requestedInstallments;
            runningTotalCents = schedule.totalCents;
            updatePayload.total_cents = runningTotalCents;
            updatePayload.checkout_niche_metadata = nicheMeta;
          }
        }

        // Auto-aceite nativo configurado na unidade ou na loja
        const shouldAutoAccept = Boolean(
          resolvedStoreLocation?.auto_accept_orders || storeAutoAcceptOrders,
        );
        if (shouldAutoAccept && (!updatePayload.status || updatePayload.status === "confirmed")) {
          updatePayload.status = "processing";
          updatePayload.prep_started_at = new Date().toISOString();
        }

        const { error: orderMetaUpdateErr } = await db
          .from("orders")
          .update(updatePayload)
          .eq("id", result.orderId);
        if (orderMetaUpdateErr) {
          // Graceful retry without location_id if column not migrated yet
          if (/location_id/i.test(orderMetaUpdateErr.message) && "location_id" in updatePayload) {
            const { location_id: _drop, ...fallbackPayload } = updatePayload;
            await db.from("orders").update(fallbackPayload).eq("id", result.orderId);
          } else {
            console.warn("[checkout.functions] Erro SQL ao atualizar metadados do pedido:", orderMetaUpdateErr.message);
          }
        } else if (updatePayload.total_cents !== undefined || wzDeductedCents > 0) {
          await db
            .from("payments")
            .update({
              amount_cents: runningTotalCents,
              status: isWzFullyPaid ? "paid" : "pending",
              ...(isWzFullyPaid ? { method: "manual" as const } : {}),
            })
            .eq("order_id", result.orderId)
            .eq("status", "pending");
        }

        if (shouldAutoAccept && ownedCart?.store_id) {
          await db
            .from("order_events")
            .insert({
              order_id: result.orderId,
              store_id: ownedCart.store_id,
              actor_type: "system",
              event_type: "auto_accepted",
              from_status: curOrd?.status || "awaiting_payment",
              to_status: "processing",
              note: resolvedStoreLocation?.label
                ? `Pedido aceito automaticamente pela unidade ${resolvedStoreLocation.label}`
                : "Pedido aceito automaticamente pela loja",
            })
            .then(() => {}, () => {});
        }

        // Baixa segregada de estoque na unidade (product_location_inventories + stock_movements.location_id)
        if (resolvedStoreLocation?.inventory_location_id && ownedCart?.store_id) {
          try {
            const { data: createdItems } = await db
              .from("order_items")
              .select("variant_id, qty, product_variants(product_id)")
              .eq("order_id", result.orderId);

            for (const it of (createdItems || []) as any[]) {
              if (!it.variant_id || !it.qty) continue;
              const pv = Array.isArray(it.product_variants) ? it.product_variants[0] : it.product_variants;
              const prodId = pv?.product_id;
              if (!prodId) continue;

              const { data: curInv } = await db
                .from("product_location_inventories")
                .select("stock_qty")
                .eq("store_id", ownedCart.store_id)
                .eq("location_id", resolvedStoreLocation.inventory_location_id)
                .eq("variant_id", it.variant_id)
                .maybeSingle();

              if (curInv) {
                await db
                  .from("product_location_inventories")
                  .update({
                    stock_qty: Math.max(0, Number(curInv.stock_qty || 0) - Number(it.qty || 0)),
                    updated_at: new Date().toISOString(),
                  })
                  .eq("store_id", ownedCart.store_id)
                  .eq("location_id", resolvedStoreLocation.inventory_location_id)
                  .eq("variant_id", it.variant_id);
              }
            }

            await db
              .from("stock_movements")
              .update({ location_id: resolvedStoreLocation.inventory_location_id })
              .eq("store_id", ownedCart.store_id)
              .eq("reference_id", result.orderId)
              .is("location_id", null);
          } catch (locInvErr) {
            console.warn("[checkout.functions] Falha não impeditiva na baixa de estoque por unidade:", locInvErr);
          }
        }

        // Persistência de Atribuição de Marketing (Meta CAPI / Google Data Manager / ROAS Fechado) + Baixa de Carrinho Abandonado
        try {
          const attr = params.attribution;
          const cookieFbp = req ? readCookieFromRequest(req, "_fbp") : null;
          const cookieFbc = req ? readCookieFromRequest(req, "_fbc") : null;
          const reqUserAgent = req?.headers.get("user-agent") || null;

          let attributedCampaignUuid: string | null = null;
          const rawCampId = attr?.campaignId?.trim() || "";
          const rawAdId = attr?.adId?.trim() || "";
          const rawUtmCamp = attr?.utmCampaign?.trim() || "";

          if (ownedCart.store_id && (rawCampId || rawAdId || rawUtmCamp)) {
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCampId)) {
              const { data: byUuid } = await db
                .from("ad_campaigns")
                .select("id")
                .eq("store_id", ownedCart.store_id)
                .eq("id", rawCampId)
                .maybeSingle();
              if (byUuid?.id) attributedCampaignUuid = byUuid.id;
            }
            if (!attributedCampaignUuid && (rawCampId || rawAdId)) {
              const orParts: string[] = [];
              if (rawCampId) orParts.push(`external_campaign_id.eq.${rawCampId.replace(/[,()]/g, "")}`);
              if (rawAdId) orParts.push(`external_ad_id.eq.${rawAdId.replace(/[,()]/g, "")}`);
              if (orParts.length > 0) {
                const { data: byExt } = await db
                  .from("ad_campaigns")
                  .select("id")
                  .eq("store_id", ownedCart.store_id)
                  .or(orParts.join(","))
                  .limit(1)
                  .maybeSingle()
                  .then((res) => res, () => ({ data: null }));
                if (byExt?.id) attributedCampaignUuid = byExt.id;

                if (!attributedCampaignUuid && rawCampId) {
                  const { data: byStoreCamp } = await db
                    .from("store_ad_campaigns")
                    .select("id")
                    .eq("store_id", ownedCart.store_id)
                    .eq("external_campaign_id", rawCampId.replace(/[,()]/g, ""))
                    .limit(1)
                    .maybeSingle()
                    .then((res) => res, () => ({ data: null }));
                  if (byStoreCamp?.id) attributedCampaignUuid = byStoreCamp.id;
                }
              }
            }
          }

          const attributionOrderPatch: Record<string, unknown> = {
            attributed_campaign_id: attributedCampaignUuid,
            external_campaign_id: rawCampId || null,
            external_ad_id: rawAdId || null,
            external_adset_id: attr?.adsetId || null,
            utm_source: attr?.utmSource || null,
            utm_medium: attr?.utmMedium || null,
            utm_campaign: rawUtmCamp || null,
            utm_content: attr?.utmContent || null,
            utm_term: attr?.utmTerm || null,
            fbclid: attr?.fbclid || null,
            fbp: attr?.fbp || cookieFbp || null,
            fbc: attr?.fbc || cookieFbc || null,
            gclid: attr?.gclid || null,
            gbraid: attr?.gbraid || null,
            wbraid: attr?.wbraid || null,
            ttclid: attr?.ttclid || null,
            ctwa_clid: attr?.ctwaClid || null,
            client_ip_address: clientIp || null,
            client_user_agent: reqUserAgent,
            attribution_snapshot: attr ? { ...attr } : {},
          };

          await db
            .from("orders")
            .update(attributionOrderPatch)
            .eq("id", result.orderId);

          await db
            .from("abandoned_carts_log")
            .update({
              status: "recovered",
              recovered_order_id: result.orderId,
              updated_at: new Date().toISOString(),
            })
            .eq("cart_id", params.cartId)
            .in("status", ["pending", "contacted"]);

          // Rastreamento autoritativo e idempotente de comissão de afiliado (SSOT)
          if (affiliateId && result.orderId) {
            const { trackOrderCommissionServer } = await import("@/services/affiliate-ledger.functions");
            await trackOrderCommissionServer(db, {
              orderId: result.orderId,
              referralHandle: affiliateId,
            });
          }
        } catch (attrErr) {
          console.warn("[checkout.functions] Falha não-bloqueante ao persistir atribuição do pedido:", attrErr);
        }

        // Abatimento atômico de $WZ já executado antes do cálculo de parcelamento acima (Step 2.5)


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

  let finalOrderTotalCents: number | undefined;
  let finalOrderStatus: string | undefined;
  if (result.orderId) {
    const { data: finalOrderSnap } = await db
      .from("orders")
      .select("total_cents, status")
      .eq("id", result.orderId)
      .maybeSingle();
    finalOrderTotalCents = finalOrderSnap?.total_cents;
    finalOrderStatus = finalOrderSnap?.status;
  }

 return {
 status: "success" as const,
 orderId: result.orderId,
 orderToken: result.orderToken,
 shortId: humanOrderId,
 totalCents: finalOrderTotalCents,
 orderStatus: finalOrderStatus,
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

export const ReconcilePendingOrderPaymentSchema = z.object({
  orderId: z.string().uuid(),
  publicToken: z.string().optional(),
  paymentMethod: z.enum(["pix", "manual", "credit_card", "receipt"]),
  paymentMethodId: z.string().uuid().optional(),
  installments: z.number().int().min(1).max(36).optional(),
});

export const reconcilePendingOrderPaymentFn = createServerFn({ method: "POST" })
  .validator(withDataPayload(ReconcilePendingOrderPaymentSchema))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getCurrentIdentity();

    if (!identity?.customer_id && !data.publicToken) {
      throw new Error("Autenticação ou token público obrigatório para atualizar pagamento do pedido.");
    }

    let orderQuery = db
      .from("orders")
      .select(
        "id, store_id, customer_id, public_token, status, total_cents, subtotal_cents, shipping_cents, discount_cents, checkout_niche_metadata",
      )
      .eq("id", data.orderId);

    if (identity?.customer_id && data.publicToken) {
      orderQuery = orderQuery.or(`customer_id.eq.${identity.customer_id},public_token.eq.${data.publicToken}`);
    } else if (identity?.customer_id) {
      orderQuery = orderQuery.eq("customer_id", identity.customer_id);
    } else if (data.publicToken) {
      orderQuery = orderQuery.eq("public_token", data.publicToken);
    }

    const { data: order, error: orderError } = await orderQuery.maybeSingle();
    if (orderError || !order) {
      throw new Error("Pedido não encontrado ou acesso negado.");
    }

    if (order.status !== "awaiting_payment") {
      throw new Error("Pedido não está aguardando pagamento para alteração de método.");
    }

    const [{ data: storeRow }, { data: manualMethodRow }] = await Promise.all([
      db.from("stores").select("id, pix_key, payment_instructions, settings").eq("id", order.store_id).maybeSingle(),
      data.paymentMethod === "manual" && data.paymentMethodId
        ? db
            .from("manual_payment_methods")
            .select("id, discount_percentage, surcharge_percentage")
            .eq("id", data.paymentMethodId)
            .eq("store_id", order.store_id)
            .eq("is_active", true)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const storePolicy = resolveStorePaymentPolicy(storeRow || {});
    const onlineMethods = storePolicy.channels.online_store.methods;

    if (data.paymentMethod !== "manual" && data.paymentMethod !== "receipt") {
      assertPaymentPolicyCompliance({
        policy: storePolicy,
        channel: "online_store",
        method: data.paymentMethod,
        totalCents: 0,
      });
    }

    const nicheMeta = ((order.checkout_niche_metadata as Record<string, any>) || {});
    const prevPaymentDiscountCents = Number(nicheMeta.payment_discount_cents || 0);
    const prevPaymentSurchargeCents = Number(nicheMeta.payment_surcharge_cents || 0);
    const prevInstallmentInterestCents = Number(nicheMeta.installment_interest_cents || 0);
    const prevPaymentAdjustmentCents =
      typeof nicheMeta.payment_adjustment_cents === "number"
        ? Number(nicheMeta.payment_adjustment_cents)
        : prevPaymentSurchargeCents - prevPaymentDiscountCents;

    const basePrePaymentTotalCents =
      typeof nicheMeta.base_pre_payment_total_cents === "number"
        ? Number(nicheMeta.base_pre_payment_total_cents)
        : Math.max(0, Number(order.total_cents || 0) - prevInstallmentInterestCents - prevPaymentAdjustmentCents);

    const baseSubtotalForPaymentCents =
      typeof nicheMeta.base_subtotal_cents === "number"
        ? Number(nicheMeta.base_subtotal_cents)
        : Number(order.subtotal_cents || 0);

    const baseDiscountBeforePaymentCents = Math.max(0, Number(order.discount_cents || 0) - prevPaymentDiscountCents);

    let newPaymentDiscountCents = 0;
    let newPaymentSurchargeCents = 0;

    if (data.paymentMethod === "manual" && manualMethodRow) {
      const discPct = Number((manualMethodRow as any).discount_percentage || 0);
      const surPct = Number((manualMethodRow as any).surcharge_percentage || 0);
      if (discPct > 0) {
        newPaymentDiscountCents = Math.round(baseSubtotalForPaymentCents * (discPct / 100));
      } else if (surPct > 0) {
        newPaymentSurchargeCents = Math.round(baseSubtotalForPaymentCents * (surPct / 100));
      }
    } else if (data.paymentMethod === "pix" && onlineMethods.pix.enabled) {
      const pixDiscountPercent = Number((onlineMethods.pix.max_discount_bps / 100).toFixed(2));
      if (onlineMethods.pix.enabled && pixDiscountPercent > 0) {
        newPaymentDiscountCents = Math.round(baseSubtotalForPaymentCents * (pixDiscountPercent / 100));
      }
    }

    const newPaymentAdjustmentCents = newPaymentSurchargeCents - newPaymentDiscountCents;
    let newTotalCents = Math.max(0, basePrePaymentTotalCents + newPaymentAdjustmentCents);
    const newDiscountCents = baseDiscountBeforePaymentCents + newPaymentDiscountCents;

    let newInstallments = 1;
    let newInstallmentInterestCents = 0;
    if (data.paymentMethod === "credit_card" && newTotalCents > 0) {
      newInstallments = Math.max(
        1,
        Math.min(Math.max(1, onlineMethods.credit_card.max_installments), data.installments || 1),
      );
      if (newInstallments > 1) {
        const freeInst = Math.min(
          Math.max(1, onlineMethods.credit_card.max_installments),
          Math.max(0, onlineMethods.credit_card.interest_free_installments),
        );
        const monthlyRate = Number((onlineMethods.credit_card.monthly_interest_rate_bps / 100).toFixed(2)) / 100;
        if (newInstallments > freeInst && monthlyRate > 0) {
          const factor = Math.pow(1 + monthlyRate, newInstallments);
          const installmentValue = Math.round((newTotalCents * (monthlyRate * factor)) / (factor - 1));
          const financedTotalCents = installmentValue * newInstallments;
          if (financedTotalCents > newTotalCents) {
            newInstallmentInterestCents = financedTotalCents - newTotalCents;
            newTotalCents = financedTotalCents;
          }
        } else {
          const schedule = calcInstallmentScheduleCents(newTotalCents, newInstallments);
          newTotalCents = schedule.totalCents;
        }
      }
    }

    const updatedNicheMeta: Record<string, any> = {
      ...nicheMeta,
      base_pre_payment_total_cents: basePrePaymentTotalCents,
      base_subtotal_cents: baseSubtotalForPaymentCents,
      payment_adjustment_cents: newPaymentAdjustmentCents,
      payment_discount_cents: newPaymentDiscountCents,
      payment_surcharge_cents: newPaymentSurchargeCents,
      installment_interest_cents: newInstallmentInterestCents,
      installments: newInstallments,
      payment_method: data.paymentMethod,
      payment_method_id: data.paymentMethod === "manual" ? (data.paymentMethodId || null) : null,
    };

    const { error: orderUpdateErr } = await db
      .from("orders")
      .update({
        total_cents: newTotalCents,
        discount_cents: newDiscountCents,
        checkout_niche_metadata: updatedNicheMeta,
        status: "awaiting_payment",
      })
      .eq("id", order.id)
      .eq("status", "awaiting_payment");

    if (orderUpdateErr) {
      throw new Error("Não foi possível atualizar os valores do pedido: " + orderUpdateErr.message);
    }

    const { data: latestPayment } = await db
      .from("payments")
      .select("id")
      .eq("order_id", order.id)
      .in("status", ["pending", "failed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestPayment?.id) {
      const { error: paymentUpdateErr } = await db
        .from("payments")
        .update({
          method: data.paymentMethod,
          amount_cents: newTotalCents,
          status: "pending",
          provider_ref: null,
          gateway_payload: null,
        })
        .eq("id", latestPayment.id);

      if (paymentUpdateErr) {
        throw new Error("Não foi possível atualizar a intenção de pagamento: " + paymentUpdateErr.message);
      }
    }

    return {
      status: "success" as const,
      orderId: order.id,
      orderToken: order.public_token,
      totalCents: newTotalCents,
      discountCents: newDiscountCents,
      orderStatus: "awaiting_payment" as const,
      paymentMethod: data.paymentMethod,
      paymentMethodId: data.paymentMethod === "manual" ? data.paymentMethodId : undefined,
      installments: newInstallments,
    };
  });

export const captureCheckoutAbandonedCartFn = createServerFn({ method: "POST" })
  .validator(
    withDataPayload(
      z.object({
        cartId: z.string().uuid(),
        storeId: z.string().uuid().optional(),
        guestName: z.string().max(160).optional(),
        guestEmail: z.string().max(255).optional(),
        guestPhone: z.string().max(50).optional(),
        totalCents: z.number().int().min(0).default(0),
        itemsSnapshot: z.array(z.record(z.unknown())).default([]),
        recoveryUrl: z.string().max(1024).optional(),
        attribution: z.record(z.unknown()).optional(),
      }),
    ),
  )
  .handler(async ({ data }) => {
    try {
      const hasEmail = Boolean(data.guestEmail && data.guestEmail.includes("@"));
      const cleanPhone = (data.guestPhone || "").replace(/\D/g, "");
      if (!hasEmail && cleanPhone.length < 10) {
        return { captured: false, reason: "insufficient_contact" as const };
      }

      const db = await getServerClient();
      const identity = await getCurrentIdentity();
      const guestSession = identity.customer_id ? null : await getGuestSession();

      const { data: cartRow } = await db
        .from("carts")
        .select("id, store_id, customer_id, session_token, status")
        .eq("id", data.cartId)
        .maybeSingle();

      if (!cartRow || cartRow.status !== "active") {
        return { captured: false, reason: "cart_inactive" as const };
      }

      const ownsCart = identity.customer_id
        ? cartRow.customer_id === identity.customer_id
        : Boolean(guestSession && cartRow.session_token === guestSession && !cartRow.customer_id);

      if (!ownsCart) {
        return { captured: false, reason: "unauthorized_cart" as const };
      }

      const targetStoreId = cartRow.store_id || data.storeId;
      if (!targetStoreId) {
        return { captured: false, reason: "missing_store" as const };
      }

      const attr = (data.attribution || {}) as Record<string, any>;
      const { data: existingLog } = await db
        .from("abandoned_carts_log")
        .select("id, status")
        .eq("store_id", targetStoreId)
        .eq("cart_id", cartRow.id)
        .in("status", ["pending", "contacted"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      let abandonedCartId: string | null = existingLog?.id || null;
      const baseRecord: Record<string, unknown> = {
        store_id: targetStoreId,
        cart_id: cartRow.id,
        customer_id: identity.customer_id || null,
        guest_name: data.guestName?.trim() || null,
        guest_email: hasEmail ? data.guestEmail!.trim().toLowerCase() : null,
        guest_phone: cleanPhone.length >= 10 ? cleanPhone : null,
        total_cents: data.totalCents,
        items_snapshot: data.itemsSnapshot,
        recovery_url: data.recoveryUrl || `/checkout?store=${targetStoreId}`,
        utm_source: typeof attr.utmSource === "string" ? attr.utmSource : null,
        utm_campaign: typeof attr.utmCampaign === "string" ? attr.utmCampaign : null,
        fbclid: typeof attr.fbclid === "string" ? attr.fbclid : null,
        gclid: typeof attr.gclid === "string" ? attr.gclid : null,
        attribution_snapshot: attr,
        updated_at: new Date().toISOString(),
      };

      if (abandonedCartId) {
        await db.from("abandoned_carts_log").update(baseRecord).eq("id", abandonedCartId);
      } else {
        const { data: inserted, error: insertErr } = await db
          .from("abandoned_carts_log")
          .insert({
            ...baseRecord,
            status: "pending",
          })
          .select("id")
          .maybeSingle();

        if (insertErr) {
          // Fallback tolerante caso apenas colunas legadas de 0018 existam
          const { data: fallbackInserted } = await db
            .from("abandoned_carts_log")
            .insert({
              store_id: targetStoreId,
              cart_id: cartRow.id,
              customer_id: identity.customer_id || null,
              guest_email: hasEmail ? data.guestEmail!.trim().toLowerCase() : null,
              guest_phone: cleanPhone.length >= 10 ? cleanPhone : null,
              total_cents: data.totalCents,
              items_snapshot: data.itemsSnapshot,
              status: "pending",
            })
            .select("id")
            .maybeSingle();
          abandonedCartId = fallbackInserted?.id || null;
        } else {
          abandonedCartId = inserted?.id || null;
        }

        if (abandonedCartId && cleanPhone.length >= 10) {
          try {
            const { enrollLeadInMatchingWorkflows } = await import("./marketing-cadence.server");
            await enrollLeadInMatchingWorkflows(db, {
              storeId: targetStoreId,
              triggerType: "cart_abandoned",
              abandonedCartId,
              customerId: identity.customer_id || null,
              recipientPhone: cleanPhone,
              recipientEmail: hasEmail ? data.guestEmail!.trim().toLowerCase() : null,
              recipientName: data.guestName?.trim() || "Cliente",
              context: {
                cart_id: cartRow.id,
                total_cents: data.totalCents,
                recovery_url: data.recoveryUrl || `/checkout?store=${targetStoreId}`,
                utm_campaign: attr.utmCampaign || null,
              },
            });
          } catch {
            // Motor de cadencia opcional/best-effort
          }
        }
      }

      return { captured: true, id: abandonedCartId };
    } catch (err) {
      console.warn("[checkout.functions] captureCheckoutAbandonedCartFn warning:", err);
      return { captured: false, reason: "error" as const };
    }
  });
