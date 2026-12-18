/**
 * Quick Order Server Functions (BFF) — Waesy Platform
 *
 * Elimina pedidos fantasmas ao persistir atomicamente pedidos diretos de conveniência/vitrine
 * nas tabelas `orders` e `order_items` do Supabase.
 * Gera Short IDs humanos (#W-XXXX) e mensagens de WhatsApp polidas, humanizadas e elegantes
 * (Regra do Design Silencioso Verbal — sem jargões corporativos ou caixas robóticas).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getCurrentIdentity } from "@/services/cart-helpers";
import { withDataPayload } from "@/services/cart-helpers";
import { formatMoney } from "@/lib/money";

export const QuickOrderItemSchema = z.object({
  title: z.string().min(1),
  quantity: z.number().int().min(1),
  unitPriceCents: z.number().int().min(0),
  totalCents: z.number().int().min(0),
  variantId: z.string().uuid().optional(),
  imageUrl: z.string().optional(),
  itemDetails: z.string().optional(), // Modo de compra, peso, etc.
  selectedOptions: z.string().optional(), // Opção de corte, preparo, etc.
  ripeness: z.string().optional(), // Ponto de maturação se houver
});

export const CreateQuickOrderSchema = z.object({
  storeId: z.string().uuid().optional(),
  storeSlug: z.string().optional(),
  storeName: z.string().optional(),
  sellerPhone: z.string().optional(),
  classifiedId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),

  // Dados do Cliente
  customerName: z.string().min(2, "Informe seu nome completo"),
  customerPhone: z.string().min(8, "Informe seu telefone para contato"),

  // Itens do Pedido
  items: z.array(QuickOrderItemSchema).min(1, "Adicione pelo menos um item"),
  subtotalCents: z.number().int().min(0),
  deliveryFeeCents: z.number().int().min(0).default(0),
  discountCents: z.number().int().min(0).default(0),
  grandTotalCents: z.number().int().min(0),

  // Logística e Pagamento
  deliveryMode: z.enum(["pickup", "immediate", "scheduled"]).default("pickup"),
  scheduledWindow: z.string().optional(),
  deliveryAddress: z.string().optional(),
  paymentMethod: z.enum(["pix", "card", "cash"]).default("pix"),
  cashChangeFor: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().min(4).max(120).optional(),
});

export type CreateQuickOrderInput = z.infer<typeof CreateQuickOrderSchema>;

export function resolveAuthoritativeWeightGrams(itemDetails?: string): number | null {
  if (!itemDetails) return null;
  const match = itemDetails.match(/(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i);
  if (!match) return null;
  const numeric = Number(match[1].replace(",", "."));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const grams = match[2].toLowerCase() === "kg" ? Math.round(numeric * 1000) : Math.round(numeric);
  return grams > 0 ? grams : null;
}

export function validateQuickOrderArithmetic(input: Pick<CreateQuickOrderInput, "items" | "subtotalCents">): void {
  const itemsSubtotalCents = input.items.reduce((sum, item) => {
    const expectedItemTotal = item.quantity * item.unitPriceCents;
    if (item.totalCents !== expectedItemTotal) {
      throw new Error(`Total inconsistente no item "${item.title}".`);
    }
    return sum + expectedItemTotal;
  }, 0);
  if (itemsSubtotalCents !== input.subtotalCents) {
    throw new Error("O subtotal informado não corresponde aos itens do pedido.");
  }
}

export interface QuickOrderResult {
  status: "success" | "error";
  orderId?: string;
  publicToken?: string;
  shortId?: string;
  whatsappUrl?: string;
  message?: string;
}

export const createQuickOrder = createServerFn({ method: "POST" })
  .validator(withDataPayload(CreateQuickOrderSchema))
  .handler(async ({ data: input }): Promise<QuickOrderResult> => {
    try {
      const db = await getServerClient();
      const identity = await getCurrentIdentity().catch(() => null);

      // 1. Resolução Segura da Loja (Multi-Tenant Inviolável)
      let resolvedStoreId = input.storeId;

      if (!resolvedStoreId && input.storeSlug) {
        const { data: storeBySlug } = await db
          .from("stores")
          .select("id, name, phone, settings")
          .eq("slug", input.storeSlug)
          .maybeSingle();
        if (storeBySlug?.id) resolvedStoreId = storeBySlug.id;
      }

      let classifiedAuthorId: string | null = null;
      if (!resolvedStoreId && input.classifiedId) {
        const { data: classified } = await db
          .from("classifieds")
          .select("store_id, author_profile_id")
          .eq("id", input.classifiedId)
          .maybeSingle();
        if (classified?.store_id) resolvedStoreId = classified.store_id;
        if (classified?.author_profile_id) classifiedAuthorId = classified.author_profile_id;
      }

      if (!resolvedStoreId && input.productId) {
        const { data: product } = await db
          .from("products")
          .select("store_id")
          .eq("id", input.productId)
          .maybeSingle();
        if (product?.store_id) resolvedStoreId = product.store_id;
      }

      // Se ainda não resolvido e for anúncio civil, buscar loja do próprio autor
      if (!resolvedStoreId && classifiedAuthorId) {
        const { data: authorStore } = await db
          .from("stores")
          .select("id")
          .eq("owner_profile_id", classifiedAuthorId)
          .limit(1)
          .maybeSingle();
        if (authorStore?.id) resolvedStoreId = authorStore.id;
      }

      // Se for transação comunitária/civil sem loja comercial, vincular à Loja Raiz da Plataforma
      if (!resolvedStoreId) {
        const { data: rootStore } = await db
          .from("stores")
          .select("id")
          .eq("is_platform_root", true)
          .limit(1)
          .maybeSingle();
        if (rootStore?.id) {
          resolvedStoreId = rootStore.id;
        }
      }

      if (!resolvedStoreId) {
        return {
          status: "error",
          message: "Nenhuma loja ou anunciante identificado para este pedido.",
        };
      }

      validateQuickOrderArithmetic(input);

      if (!input.productId && !input.classifiedId) {
        return {
          status: "error",
          message: "Referência oficial de produto ou anúncio obrigatória para este pedido.",
        };
      }

      // 1.5 Validação Server-Side Autoritativa de Preços e Descontos no Catálogo
      let authoritativeDiscountCap = 0;

      if (input.productId) {
        const { data: productRow, error: prodErr } = await db
          .from("products")
          .select("id, store_id, price_cents, attributes, status")
          .eq("id", input.productId)
          .maybeSingle();

        if (prodErr || !productRow || !["published", "active"].includes(String(productRow.status))) {
          return {
            status: "error",
            message: "Produto indisponível ou removido do catálogo.",
          };
        }
        if (productRow.store_id && resolvedStoreId !== productRow.store_id) {
          resolvedStoreId = productRow.store_id;
        }

        const primaryItem = input.items[0];
        const baseProductCents = Math.max(0, Number(productRow.price_cents) || 0);
        const resolveVariantMinCents = async (variantId?: string): Promise<number | null> => {
          if (!variantId) return baseProductCents;
          const { data: variantRow } = await db
            .from("product_variants")
            .select("id, price_override_cents, product_id")
            .eq("id", variantId)
            .eq("product_id", productRow.id)
            .maybeSingle();
          if (!variantRow) return null;
          return variantRow.price_override_cents != null
            ? Math.max(0, Number(variantRow.price_override_cents))
            : baseProductCents;
        };

        const primaryMinCents = await resolveVariantMinCents(primaryItem?.variantId);
        if (primaryMinCents === null) {
          return { status: "error", message: "Variação de produto inválida." };
        }
        if (primaryMinCents > 0 && primaryItem && primaryItem.unitPriceCents < primaryMinCents) {
          return {
            status: "error",
            message: "Preço do produto divergente do catálogo oficial.",
          };
        }

        const prodBump = ((productRow as any).attributes?.order_bump_offer || {}) as Record<string, any>;
        for (let idx = 1; idx < input.items.length; idx++) {
          const extraItem = input.items[idx];
          if (extraItem.variantId) {
            const extraMin = await resolveVariantMinCents(extraItem.variantId);
            if (extraMin === null || extraItem.unitPriceCents < extraMin) {
              return { status: "error", message: "Item adicional inválido ou preço adulterado." };
            }
          } else if (
            idx === 1 &&
            prodBump?.enabled &&
            extraItem.unitPriceCents >= Math.max(0, Number(prodBump.special_price_cents || 0))
          ) {
            continue;
          } else {
            return {
              status: "error",
              message: "Item adicional não autorizado pelo catálogo oficial.",
            };
          }
        }
      } else if (input.classifiedId) {
        const { data: clsRow, error: clsErr } = await db
          .from("classifieds")
          .select("id, store_id, price_cents, attributes, status")
          .eq("id", input.classifiedId)
          .maybeSingle();

        if (clsErr || !clsRow || ["archived", "removed", "sold"].includes(String(clsRow.status))) {
          return {
            status: "error",
            message: "Anúncio indisponível ou encerrado.",
          };
        }

        const attrs = ((clsRow.attributes || {}) as Record<string, any>) || {};
        const primaryItem = input.items[0];
        const basePriceCents = Math.max(0, Number(clsRow.price_cents || 0));
        const tiers = Array.isArray(attrs.progressive_discount_tiers || attrs.discount_tiers)
          ? (attrs.progressive_discount_tiers || attrs.discount_tiers)
          : [];
        const qty = primaryItem?.quantity || 1;
        const matchingTier = [...tiers]
          .filter((t: any) => qty >= Math.max(1, Number(t?.min_quantity || 1)))
          .sort((a: any, b: any) => Number(b?.min_quantity || 0) - Number(a?.min_quantity || 0))[0];

        const tierPct = matchingTier
          ? matchingTier.discount_type === "fixed"
            ? 0
            : Number(matchingTier.discount_value ?? matchingTier.discount_percent ?? matchingTier.percent ?? 0)
          : 0;
        const tierFixedCents = matchingTier && matchingTier.discount_type === "fixed"
          ? Math.max(0, Number(matchingTier.discount_value || 0))
          : 0;

        const pixPct = input.paymentMethod === "pix" ? Math.max(0, Number(attrs.pix_discount_percent || 0)) : 0;

        const freshCfg = attrs.grocery_fresh_pricing?.supports_fresh_pricing
          ? attrs.grocery_fresh_pricing
          : attrs.fresh_pricing;
        const isFreshEnabled = Boolean(freshCfg?.enabled || freshCfg?.supports_fresh_pricing);
        const parsedWeightGrams = isFreshEnabled ? resolveAuthoritativeWeightGrams(primaryItem?.itemDetails) : null;

        let effectiveAuthoritativeUnitCents = basePriceCents;
        if (parsedWeightGrams !== null) {
          if (parsedWeightGrams < 10) {
            return {
              status: "error",
              message: "Peso mínimo inválido para venda fracionada.",
            };
          }
          const pricePerKgCents = Math.max(
            0,
            Number(freshCfg?.price_per_kg_cents) || (basePriceCents > 0 ? basePriceCents * 2 : 0),
          );
          effectiveAuthoritativeUnitCents = Math.round((pricePerKgCents * parsedWeightGrams) / 1000);
        }

        if (effectiveAuthoritativeUnitCents > 0 && primaryItem) {
          const minAfterTierPct = Math.floor(effectiveAuthoritativeUnitCents * (1 - Math.min(90, tierPct) / 100));
          const minAllowedUnit = Math.max(0, minAfterTierPct - tierFixedCents - 2);
          if (primaryItem.unitPriceCents < minAllowedUnit) {
            return {
              status: "error",
              message: "Preço do anúncio inferior ao permitido pelas regras da oferta.",
            };
          }
        }

        const primarySubtotal = primaryItem ? primaryItem.totalCents : input.subtotalCents;
        const pixCap = Math.round((primarySubtotal * Math.min(90, pixPct)) / 100);
        const fixedOrderCap = tierPct > 0 || pixPct > 0 || tierFixedCents > 0 ? 5 : 0;
        authoritativeDiscountCap = pixCap + fixedOrderCap;

        if (input.items.length > 1) {
          const bumpOffer = attrs.order_bump_offer;
          const minBump = Math.max(0, Number(bumpOffer?.special_price_cents || 0));
          if (!bumpOffer?.enabled || input.items.length > 2) {
            return {
              status: "error",
              message: "Item adicional (order bump) inválido ou não habilitado para esta oferta.",
            };
          }
          const bumpItem = input.items[1];
          if (minBump > 0 && bumpItem.unitPriceCents < minBump) {
            return {
              status: "error",
              message: "Item adicional (order bump) inválido ou valor adulterado.",
            };
          }
        }
      }

      if (input.discountCents > authoritativeDiscountCap) {
        return {
          status: "error",
          message: "Desconto informado excede as regras permitidas pelo catálogo.",
        };
      }

      // 2. Token Público Canônico Seguro
      const publicToken = crypto.randomUUID().replace(/-/g, "").slice(0, 16);

      // 3. Preparar Snapshots Imutáveis
      const itemsSnapshot = input.items.map((item) => ({
        product_title: item.title,
        qty: item.quantity,
        unit_price_cents: item.unitPriceCents,
        total_cents: item.totalCents,
        variant_id: item.variantId || null,
        image_url: item.imageUrl || null,
        selected_options: item.selectedOptions || null,
        item_details: item.itemDetails || null,
        ripeness: item.ripeness || null,
      }));

      const customerSnapshot = {
        name: input.customerName.trim(),
        phone: input.customerPhone.trim(),
        user_id: identity?.customer_id || null,
      };

      const shippingAddressSnapshot = input.deliveryMode === "pickup"
        ? { type: "pickup", label: "Retirada no Balcão da Loja" }
        : {
            type: input.deliveryMode,
            address: input.deliveryAddress?.trim() || "A combinar",
            scheduled_window: input.scheduledWindow || null,
          };

      // Mapear shipping_method para enum da tabela orders ('pickup' | 'delivery' | 'manual_quote')
      const shippingMethodDb = input.deliveryMode === "pickup" ? "pickup" : "delivery";

      // 3.5. Cálculo Soberano de Taxa de Entrega no PostgreSQL (Regras reais de Empresa e Parceiros)
      let resolvedDeliveryFeeCents = 0;
      let deliveryFeeRule = "pickup";
      if (input.deliveryMode !== "pickup") {
        const { data: feeRes } = await db.rpc("calculate_order_delivery_fee", {
          p_store_id: resolvedStoreId,
          p_subtotal_cents: input.subtotalCents,
          p_delivery_mode: input.deliveryMode,
          p_neighborhood: input.deliveryAddress || null,
          p_classified_id: input.classifiedId || null,
        });
        resolvedDeliveryFeeCents = Number(feeRes?.fee_cents) || 0;
        deliveryFeeRule = String(feeRes?.rule_applied || "calculated");
      }

      const calculatedGrandTotalCents = Math.max(0, input.subtotalCents + resolvedDeliveryFeeCents - input.discountCents);

      if (input.idempotencyKey && resolvedStoreId) {
        const { data: existingOrder } = await db
          .from("orders")
          .select("id, public_token, order_number")
          .eq("store_id", resolvedStoreId)
          .eq("idempotency_key", input.idempotencyKey)
          .limit(1)
          .maybeSingle();
        if (existingOrder?.id) {
          return {
            status: "success" as const,
            orderId: existingOrder.id,
            publicToken: existingOrder.public_token,
            shortId: existingOrder.order_number
              ? `#${existingOrder.order_number}`
              : existingOrder.id.slice(0, 8),
          };
        }
      }

      // 4. Inserção Atômica na tabela `orders` (PostgreSQL gera order_number via Sequence soberana)
      const { data: orderData, error: orderError } = await db
        .from("orders")
        .insert({
          store_id: resolvedStoreId,
          customer_id: identity?.customer_id || null,
          public_token: publicToken,
          ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
          status: "awaiting_payment",
          items_snapshot: itemsSnapshot,
          subtotal_cents: input.subtotalCents,
          shipping_cents: resolvedDeliveryFeeCents,
          discount_cents: input.discountCents,
          total_cents: calculatedGrandTotalCents,
          shipping_method: shippingMethodDb,
          shipping_address: shippingAddressSnapshot,
          customer_snapshot: customerSnapshot,
          channel_origin: "whatsapp",
          notes: input.notes || null,
          custom_fields: { channel: "storefront_quick_order", delivery_rule: deliveryFeeRule },
        })
        .select("id, public_token, order_number")
        .single();

      if (orderError || !orderData) {
        console.error("[quick-order] Falha ao gravar pedido em orders:", orderError);
        return {
          status: "error",
          message: "Erro ao registrar o pedido no banco de dados. Tente novamente.",
        };
      }

      const orderId = orderData.id;
      const systemicOrderNumber = orderData.order_number || `WSY-${orderData.public_token.slice(0, 6).toUpperCase()}`;

      // Atribuição autoritativa de afiliado via cookie waesy_affiliate_id (quando presente)
      try {
        const { getRequest } = await import("@tanstack/react-start/server");
        const req = getRequest();
        const cookieHeader = req?.headers?.get?.("cookie") || "";
        const affMatch = cookieHeader.match(/(?:^|;\s*)waesy_affiliate_id=([^;]+)/);
        const affiliateRef = affMatch ? decodeURIComponent(affMatch[1]).trim() : null;
        if (affiliateRef) {
          const { trackOrderCommissionServer } = await import("@/services/affiliate-ledger.functions");
          await trackOrderCommissionServer(db, {
            orderId,
            referralHandle: affiliateRef,
          });
        }
      } catch (affErr) {
        console.warn("[quick-order] Aviso ao rastrear comissão de afiliado:", affErr);
      }

      // 5. Inserção dos itens na tabela `order_items`
      try {
        const orderItemsPayload = input.items.map((item) => ({
          order_id: orderId,
          product_title: item.title,
          variant_id: item.variantId || null,
          qty: item.quantity,
          unit_price_cents: item.unitPriceCents,
          total_cents: item.totalCents,
          image_url: item.imageUrl || null,
          selected_options: {
            options: item.selectedOptions || null,
            details: item.itemDetails || null,
            ripeness: item.ripeness || null,
          },
        }));

        const { error: itemsError } = await db.from("order_items").insert(orderItemsPayload);
        if (itemsError) {
          await db.from("orders").delete().eq("id", orderId);
          console.error("[quick-order] Falha ao gravar order_items; pedido removido para evitar órfão:", itemsError);
          return {
            status: "error",
            message: "Não foi possível concluir o pedido porque os itens não foram persistidos.",
          };
        }
      } catch (itemsErr) {
        await db.from("orders").delete().eq("id", orderId);
        console.error("[quick-order] Exceção ao gravar order_items; pedido removido:", itemsErr);
        return {
          status: "error",
          message: "Não foi possível concluir o pedido porque os itens não foram persistidos.",
        };
      }

      // 6. Construção da Mensagem Humana e Calorosa para WhatsApp (The WhatsApp Concierge)
      const cleanStorePhone = (input.sellerPhone || "").replace(/\D/g, "");

      const deliveryDescription =
        input.deliveryMode === "pickup"
          ? "Retirada no Balcão"
          : input.deliveryMode === "scheduled"
          ? `Entrega Agendada (${input.scheduledWindow || "janela programada"}) — ${input.deliveryAddress || ""}`
          : `Entrega em ${input.deliveryAddress || "endereço cadastrado"}`;

      const paymentDescription =
        input.paymentMethod === "pix"
          ? "Pix à vista"
          : input.paymentMethod === "card"
          ? "Cartão na entrega"
          : `Dinheiro em espécie${input.cashChangeFor ? ` (Troco para R$ ${input.cashChangeFor})` : ""}`;

      let humanMessage = "";
      const deliveryLine = input.deliveryMode !== "pickup"
        ? [` *Taxa de Entrega:* ${resolvedDeliveryFeeCents === 0 ? "Grátis" : formatMoney(resolvedDeliveryFeeCents)}`]
        : [];

      if (input.items.length === 1) {
        const single = input.items[0];
        humanMessage = [
          `Olá! Gostaria de fazer o pedido ${systemicOrderNumber} que vi no Waesy.`,
          ` ${single.quantity}x ${single.title} (${formatMoney(single.totalCents)})`,
          ...deliveryLine,
          ` *Total: ${formatMoney(calculatedGrandTotalCents)}*`,
          ``,
          ` *Recebimento:* ${deliveryDescription}`,
          ` *Pagamento:* ${paymentDescription}`,
          ``,
          `Podemos confirmar o envio?`,
        ].join("\n");
      } else {
        const itemsFormatted = input.items
          .map((item) => ` ${item.quantity}x ${item.title} (${formatMoney(item.totalCents)})`)
          .join("\n");

        humanMessage = [
          `Olá! Gostaria de fazer o pedido ${systemicOrderNumber} que vi no Waesy.`,
          ``,
          itemsFormatted,
          ...deliveryLine,
          ` *Total: ${formatMoney(calculatedGrandTotalCents)}*`,
          ``,
          ` *Recebimento:* ${deliveryDescription}`,
          ` *Pagamento:* ${paymentDescription}`,
          ``,
          `Podemos confirmar o envio?`,
        ].join("\n");
      }

      let whatsappUrl: string | undefined = undefined;
      if (cleanStorePhone) {
        const fullPhone = cleanStorePhone.startsWith("55") ? cleanStorePhone : `55${cleanStorePhone}`;
        whatsappUrl = `https://wa.me/${fullPhone}?text=${encodeURIComponent(humanMessage)}`;
      }

      // 7. Telemetria Auditável em tempo real: evento whatsapp_dispatched
      try {
        await db.from("order_events").insert({
          order_id: orderId,
          store_id: resolvedStoreId,
          event_type: "whatsapp_dispatched",
          to_status: "awaiting_payment",
          note: `Link do WhatsApp gerado para o número do comerciante (${cleanStorePhone || "não informado"}) com o pedido ${systemicOrderNumber}`,
          actor_type: "customer",
          metadata: {
            order_number: systemicOrderNumber,
            customer_name: input.customerName,
            customer_phone: input.customerPhone,
            grand_total_cents: calculatedGrandTotalCents,
            shipping_cents: resolvedDeliveryFeeCents,
          },
        });
      } catch (telemetryErr) {
        console.warn("[quick-order] Falha não-bloqueante na telemetria:", telemetryErr);
      }

      return {
        status: "success",
        orderId,
        publicToken: orderData.public_token,
        shortId: systemicOrderNumber,
        whatsappUrl,
      };
    } catch (err: unknown) {
      console.error("[quick-order] Exceção catastrófica ao criar pedido:", err);
      return {
        status: "error",
        message: err instanceof Error ? err.message : "Erro interno ao processar o pedido.",
      };
    }
  });
