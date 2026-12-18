import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { recordOrderMicroFee } from "./billing-ledger.functions";
import { resolveStorePaymentPolicy, assertPaymentPolicyCompliance } from "@/lib/pricing/payment-policy";
import type {
  CartItemDTO,
  MultiStoreCartGroupDTO,
  MultiStoreCheckoutResultDTO,
} from "@/types/orders";

/**
 * Agrupa itens do carrinho por Loja/Lojista com cálculo isolado de frete e totais.
 */
export function groupCartItemsByStore(
  items: Array<CartItemDTO & { storeId?: string; storeName?: string; storeSlug?: string; storeLogoUrl?: string | null }>,
  storeShippingMap: Record<string, number> = {}
): MultiStoreCartGroupDTO[] {
  const groupsMap = new Map<string, MultiStoreCartGroupDTO>();

  for (const item of items) {
    const storeId = item.storeId || "loja-default";
    const storeName = item.storeName || "Loja Parceira";
    const storeSlug = item.storeSlug || "loja";
    const storeLogoUrl = item.storeLogoUrl || null;

    if (!groupsMap.has(storeId)) {
      groupsMap.set(storeId, {
        storeId,
        storeName,
        storeSlug,
        storeLogoUrl,
        items: [],
        subtotalCents: 0,
        shippingCents: storeShippingMap[storeId] ?? 0,
        totalCents: 0,
        itemCount: 0,
      });
    }

    const group = groupsMap.get(storeId)!;
    group.items.push(item);
    group.subtotalCents += item.lineTotalCents || item.priceCents * item.qty;
    group.itemCount += item.qty;
  }

  // Atualizar totais com frete de cada loja
  for (const group of groupsMap.values()) {
    group.totalCents = group.subtotalCents + group.shippingCents;
  }

  return Array.from(groupsMap.values());
}

// ---------------------------------------------------------------------------
// 1. PROCESSAR CHECKOUT MULTI-LOJA (CONSOLIDADO OU INDIVIDUAL)
// ---------------------------------------------------------------------------
export const ProcessMultiStoreCheckoutSchema = z.object({
  isConsolidated: z.boolean().default(true),
  targetStoreId: z.string().uuid().optional(), // Se for finalizar apenas uma loja específica
  paymentMethod: z.enum(["pix", "credit_card", "manual"]).default("pix"),
  shippingAddress: z.record(z.any()).optional(),
  storeGroups: z.array(
    z.object({
      storeId: z.string().uuid(),
      items: z.array(
        z.object({
          variantId: z.string(),
          qty: z.number().int().positive(),
          priceCents: z.number().int().positive(),
          productTitle: z.string(),
        })
      ),
      shippingCents: z.number().int().min(0).default(0),
    })
  ),
});

export const processMultiStoreCheckout = createServerFn({ method: "POST" })
  .validator(ProcessMultiStoreCheckoutSchema)
  .handler(async ({ data }): Promise<MultiStoreCheckoutResultDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const customerId = identity?.id || null;

    // Filtra para a loja alvo se o cliente escolheu "Finalizar esta Loja Agora"
    const activeGroups = data.targetStoreId
      ? data.storeGroups.filter((g) => g.storeId === data.targetStoreId)
      : data.storeGroups;

    if (activeGroups.length === 0) {
      throw new Error("Nenhuma loja selecionada para finalização do pedido.");
    }

    const createdOrders: MultiStoreCheckoutResultDTO["orders"] = [];
    let grandTotalCents = 0;

    for (const group of activeGroups) {
      // 1. Obter dados da loja e validar política global de pagamento
      const { data: store } = await supabase
        .from("stores")
        .select("id, name, slug, settings, pix_key, payment_instructions")
        .eq("id", group.storeId)
        .maybeSingle();

      if (!store) {
        throw new Error("Loja parceira não encontrada ou indisponível.");
      }

      const storePolicy = resolveStorePaymentPolicy(store);
      const storeName = store.name || "Loja Parceira";

      // Recalcular preços autoritativamente a partir do catálogo no banco (Zero-Trust)
      const variantIds = Array.from(new Set(group.items.map((it) => it.variantId).filter(Boolean)));
      const { data: dbVariants } = await supabase
        .from("product_variants")
        .select("id, price_override_cents, stock_qty:stock_on_hand, products(id, store_id, title, price_cents)")
        .in("id", variantIds);

      const variantMap = new Map<string, any>();
      for (const v of dbVariants || []) {
        variantMap.set(v.id, v);
      }

      const verifiedItems = group.items.map((it) => {
        const dbVar = variantMap.get(it.variantId);
        if (!dbVar || (dbVar.products && dbVar.products.store_id !== group.storeId)) {
          throw new Error(`Item "${it.productTitle}" não pertence ao catálogo da loja ${storeName}.`);
        }
        const verifiedPriceCents = Math.max(0, Number(dbVar.price_override_cents ?? dbVar.products?.price_cents ?? 0));
        if (verifiedPriceCents <= 0) {
          throw new Error(`Preço indisponível no catálogo para "${it.productTitle}".`);
        }
        return {
          variantId: dbVar.id,
          productTitle: dbVar.products?.title || it.productTitle,
          qty: it.qty,
          priceCents: verifiedPriceCents,
        };
      });

      const subtotalCents = verifiedItems.reduce(
        (acc, item) => acc + item.priceCents * item.qty,
        0
      );
      const safeShippingCents = Math.max(0, Math.round(group.shippingCents || 0));
      const totalCents = subtotalCents + safeShippingCents;

      assertPaymentPolicyCompliance({
        policy: storePolicy,
        channel: "online_store",
        method: data.paymentMethod,
        totalCents,
      });

      grandTotalCents += totalCents;

      // 2. Gerar pedido atômico individual para o lojista com token criptográfico
      const publicToken = `ped_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const orderNumber = `W-${Date.now().toString().slice(-6)}-${group.storeId.slice(0, 3).toUpperCase()}`;

      const { data: order, error: orderErr } = await supabase
        .from("orders")
        .insert({
          store_id: group.storeId,
          customer_id: customerId,
          public_token: publicToken,
          status: "awaiting_payment",
          subtotal_cents: subtotalCents,
          shipping_cents: safeShippingCents,
          total_cents: totalCents,
          payment_method: data.paymentMethod,
          shipping_address: data.shippingAddress || null,
        })
        .select("id, public_token")
        .single();

      if (orderErr || !order) {
        throw new Error(`Falha ao gerar pedido para ${storeName}: ${orderErr?.message}`);
      }

      // 3. Gravar itens do pedido com preços verificados
      const orderItemsPayload = verifiedItems.map((it) => ({
        order_id: order.id,
        variant_id: it.variantId,
        product_title: it.productTitle,
        qty: it.qty,
        unit_price_cents: it.priceCents,
        total_cents: it.priceCents * it.qty,
      }));

      const { error: itemsErr } = await supabase.from("order_items").insert(orderItemsPayload);
      if (itemsErr) {
        throw new Error(`Falha ao registrar itens do pedido para ${storeName}: ${itemsErr.message}`);
      }

      // 4. Gravar microtaxa transacional de R$ 0,99 no Razão Financeiro do Lojista
      const microFeeCents = 99; // R$ 0,99
      await recordOrderMicroFee({
        data: {
          storeId: group.storeId,
          orderId: order.id,
          amountCents: microFeeCents,
          description: `Microtaxa transacional - Pedido #${orderNumber}`,
        },
      }).catch((e) => {
        console.warn(`[multi-store-checkout] Aviso ao registrar microtaxa para loja ${group.storeId}:`, e?.message);
      });

      // 5. Atribuição autoritativa de afiliado via cookie waesy_affiliate_id (quando presente)
      try {
        const { getRequest } = await import("@tanstack/react-start/server");
        const req = getRequest();
        const cookieHeader = req?.headers?.get?.("cookie") || "";
        const affMatch = cookieHeader.match(/(?:^|;\s*)waesy_affiliate_id=([^;]+)/);
        const affiliateRef = affMatch ? decodeURIComponent(affMatch[1]).trim() : null;
        if (affiliateRef) {
          const { trackOrderCommissionServer } = await import("@/services/affiliate-ledger.functions");
          await trackOrderCommissionServer(supabase, {
            orderId: order.id,
            referralHandle: affiliateRef,
          });
        }
      } catch (affErr) {
        console.warn("[multi-store-checkout] Aviso ao rastrear comissão de afiliado:", affErr);
      }

      createdOrders.push({
        storeId: group.storeId,
        storeName,
        orderId: order.id,
        orderNumber,
        totalCents,
        microFeeCents,
        publicToken: order.public_token,
      });
    }

    return {
      isConsolidated: !data.targetStoreId && activeGroups.length > 1,
      orders: createdOrders,
      grandTotalCents,
    };
  });
