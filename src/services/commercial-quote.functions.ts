/**
 * commercial-quote.functions.ts
 * Endpoint Zero-Trust Server-Side para cotacao, validacao de canais/catalogos/vendedores,
 * resolucao de precos/adicionais/combos/tabelas, tranches de pagamento por item e
 * checkout atomico idempotente (`process_omnichannel_checkout_v3`).
 *
 * REGRA ABSOLUTA: Nenhum valor monetario vindo do cliente e confiado.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import {
  quoteCommercialCart,
  type CartItemResolutionInput,
  type CommercialPaymentRule,
  type OptionSelectionInput,
  type PriceTableRuleInput,
  type SellerAllowanceInput,
} from "@/lib/commerce/commercial-resolution-engine";
import { PaymentMethodCodeEnum, type PaymentMethodCode } from "@/lib/pricing/payment-policy";

const QuoteRequestSchema = z.object({
  storeId: z.string().uuid(),
  catalogId: z.string().uuid().optional().nullable(),
  channelKey: z.string().min(2).max(60).default("online_store"),
  sellerMemberId: z.string().uuid().optional().nullable(),
  priceTableId: z.string().uuid().optional().nullable(),
  shippingCents: z.number().int().min(0).default(0),
  items: z
    .array(
      z.object({
        lineId: z.string().min(1).max(80).optional(),
        productId: z.string().uuid(),
        variantId: z.string().uuid().optional().nullable(),
        quantity: z.number().int().min(1).max(999),
        selectedOptionValueIds: z
          .array(
            z.object({
              valueId: z.string().uuid(),
              quantity: z.number().int().min(1).max(99).default(1),
            }),
          )
          .optional()
          .default([]),
        selectedPaymentMethod: PaymentMethodCodeEnum.optional().nullable(),
        sellerRequestedUnitPriceCents: z.number().int().min(0).optional().nullable(),
        sellerDiscountBps: z.number().int().min(0).max(5000).optional(),
      }),
    )
    .min(1),
});

async function buildServerQuote(input: z.infer<typeof QuoteRequestSchema>) {
  const db = getServerClient();

  // 1. Resolve loja e metodos ativos globais
  const { data: store } = await db
    .from("stores")
    .select("id, settings, catalog_governance_mode")
    .eq("id", input.storeId)
    .maybeSingle();
  if (!store) throw new Error("Loja nao encontrada.");

  const storePolicy = (store.settings as any)?.payment_policy_v2;
  const storeMethods: PaymentMethodCode[] = storePolicy?.channels?.[input.channelKey]?.methods
    ? (Object.entries(storePolicy.channels[input.channelKey].methods)
        .filter(([, cfg]: any) => cfg?.enabled)
        .map(([k]) => k) as PaymentMethodCode[])
    : ["pix", "credit_card", "debit_card", "cash"];

  // 2. Resolve catalogo (explicitado ou default da loja)
  let catalog: any = null;
  if (input.catalogId) {
    const { data } = await db
      .from("store_catalogs")
      .select("*")
      .eq("id", input.catalogId)
      .eq("store_id", input.storeId)
      .eq("status", "active")
      .maybeSingle();
    if (!data) throw new Error("Catalogo/cardapio nao encontrado ou inativo.");
    catalog = data;
  } else {
    const { data } = await db
      .from("store_catalogs")
      .select("*")
      .eq("store_id", input.storeId)
      .eq("is_default", true)
      .maybeSingle();
    catalog = data || null;
  }

  // 3. Resolve perfil comercial do vendedor (se informado)
  let sellerAllowance: SellerAllowanceInput | null = null;
  if (input.sellerMemberId) {
    const { data: sp } = await db
      .from("seller_commercial_profiles")
      .select("*")
      .eq("store_id", input.storeId)
      .eq("member_id", input.sellerMemberId)
      .eq("is_active", true)
      .maybeSingle();
    if (sp) {
      sellerAllowance = {
        seller_profile_id: sp.id,
        member_id: sp.member_id,
        allowed_catalog_ids: sp.allowed_catalog_ids,
        allowed_price_table_ids: sp.allowed_price_table_ids,
        default_price_table_id: sp.default_price_table_id,
        allowed_channel_keys: sp.allowed_channel_keys || [],
        allowed_payment_methods: sp.allowed_payment_methods,
        min_order_cents_by_method: sp.min_order_cents_by_method || {},
        max_discount_bps: Number(sp.max_discount_bps || 0),
        max_markup_bps: Number(sp.max_markup_bps || 0),
        allow_price_override: Boolean(sp.allow_price_override),
        flex_enabled: Boolean(sp.flex_enabled),
        flex_balance_cents: Number(sp.flex_balance_cents || 0),
        flex_max_negative_cents: Number(sp.flex_max_negative_cents || 0),
        can_sell_internal_groups: Boolean(sp.can_sell_internal_groups),
        require_manager_approval_above_limit: Boolean(sp.require_manager_approval_above_limit),
      };
    }
  }

  // 4. Resolve tabela de preco (explicita -> padrao vendedor -> padrao catalogo -> binding canal)
  let resolvedPriceTableId =
    input.priceTableId ||
    sellerAllowance?.default_price_table_id ||
    catalog?.default_price_table_id ||
    null;

  if (!resolvedPriceTableId) {
    const { data: binding } = await db
      .from("price_table_bindings")
      .select("price_table_id")
      .eq("store_id", input.storeId)
      .eq("binding_scope", "channel")
      .eq("scope_key", input.channelKey)
      .eq("is_active", true)
      .order("priority", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (binding?.price_table_id) resolvedPriceTableId = binding.price_table_id;
  }

  let priceTableRow: any = null;
  if (resolvedPriceTableId) {
    const { data } = await db
      .from("price_tables")
      .select("*")
      .eq("id", resolvedPriceTableId)
      .eq("store_id", input.storeId)
      .eq("active", true)
      .maybeSingle();
    priceTableRow = data || null;
  }

  // 5. Carrega produtos, variantes, categorias, vinculos de catalogo e modificadores do banco
  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const [{ data: products }, { data: catalogItems }, { data: priceItems }, { data: priceTiers }] =
    await Promise.all([
      db
        .from("products")
        .select(`
          id, title, status, item_kind, price_cents, cost_cents, allowed_channel_keys, payment_policy_override,
          product_variants (id, sku, price_override_cents, cost_cents, stock_on_hand, allow_backorder),
          product_categories (categories (id, allowed_channel_keys)),
          product_option_groups (option_group_id, option_groups (id, display_name, min_selections, max_selections, is_required, free_selections_limit, pricing_strategy, option_values (id, label, price_modifier_cents, is_active, supply_id, consume_quantity)))
        `)
        .eq("store_id", input.storeId)
        .in("id", productIds),
      catalog?.id
        ? db
            .from("store_catalog_items")
            .select("*")
            .eq("catalog_id", catalog.id)
            .in("product_id", productIds)
        : Promise.resolve({ data: [] as any[] }),
      resolvedPriceTableId
        ? db
            .from("price_table_items")
            .select("*")
            .eq("price_table_id", resolvedPriceTableId)
            .in("product_id", productIds)
            .eq("active", true)
        : Promise.resolve({ data: [] as any[] }),
      resolvedPriceTableId
        ? db
            .from("price_table_tiers")
            .select("*")
            .eq("price_table_id", resolvedPriceTableId)
            .in("product_id", productIds)
            .eq("is_active", true)
        : Promise.resolve({ data: [] as any[] }),
    ]);

  const productMap = new Map((products || []).map((p: any) => [p.id, p]));
  const catalogItemMap = new Map((catalogItems || []).map((ci: any) => [ci.product_id, ci]));
  const priceItemMap = new Map((priceItems || []).map((pi: any) => [pi.product_id, pi]));
  const tiersByProduct = new Map<string, any[]>();
  for (const t of priceTiers || []) {
    const arr = tiersByProduct.get(t.product_id) || [];
    arr.push(t);
    tiersByProduct.set(t.product_id, arr);
  }

  const resolvedInputs: CartItemResolutionInput[] = input.items.map((reqItem, idx) => {
    const p = productMap.get(reqItem.productId);
    if (!p) throw new Error("Um ou mais itens do carrinho nao pertencem a esta loja.");

    const ci = catalogItemMap.get(reqItem.productId);
    if (catalog?.id && ci && ci.is_available === false) {
      throw new Error(`O item "${p.title}" esta pausado no catalogo selecionado.`);
    }

    const variant = (p.product_variants || []).find((v: any) => v.id === reqItem.variantId) || null;
    const categoryAllowedKeys = (p.product_categories || [])
      .map((pc: any) => pc?.categories?.allowed_channel_keys)
      .find((keys: any) => Array.isArray(keys) && keys.length > 0) || null;

    // Monta opcoes unificadas de modificadores com valores vindos EXCLUSIVAMENTE do banco
    const selectedQtyMap = new Map(
      (reqItem.selectedOptionValueIds || []).map((sv) => [sv.valueId, sv.quantity]),
    );
    const optionGroups: OptionSelectionInput[] = (p.product_option_groups || [])
      .map((pog: any) => pog?.option_groups)
      .filter(Boolean)
      .map((og: any) => ({
        group_id: og.id,
        group_title: og.display_name,
        pricing_strategy: (og.pricing_strategy || "sum") as "sum" | "highest" | "average",
        free_selections_limit: Number(og.free_selections_limit || 0),
        min_selections: Number(og.min_selections || 0),
        max_selections: Number(og.max_selections || 1),
        is_required: Boolean(og.is_required),
        selected_values: (og.option_values || [])
          .filter((ov: any) => ov.is_active !== false && selectedQtyMap.has(ov.id))
          .map((ov: any) => ({
            value_id: ov.id,
            label: ov.label,
            price_cents: Number(ov.price_modifier_cents || 0),
            quantity: selectedQtyMap.get(ov.id) || 1,
            supply_id: ov.supply_id || null,
            consume_quantity: Number(ov.consume_quantity ?? 1),
          })),
      }));

    const pi = priceItemMap.get(reqItem.productId);
    const pTiers = tiersByProduct.get(reqItem.productId) || [];
    const priceTableForLine: PriceTableRuleInput | null = priceTableRow
      ? {
          id: priceTableRow.id,
          name: priceTableRow.name,
          code: priceTableRow.code,
          adjustment_type: priceTableRow.adjustment_type,
          adjustment_value: Number(priceTableRow.adjustment_value || 0),
          active: Boolean(priceTableRow.active),
          valid_from: priceTableRow.valid_from,
          valid_until: priceTableRow.valid_until,
          custom_item_price_cents: pi?.custom_price_cents != null ? Number(pi.custom_price_cents) : null,
          tiers: pTiers.map((t: any) => ({
            min_quantity: Number(t.min_quantity),
            tier_price_cents: Number(t.tier_price_cents),
            discount_bps: Number(t.discount_bps || 0),
          })),
        }
      : null;

    return {
      line_id: reqItem.lineId || `line-${idx + 1}`,
      product_id: p.id,
      variant_id: variant?.id || null,
      title: p.title,
      item_kind: (p.item_kind || "product") as CartItemResolutionInput["item_kind"],
      quantity: reqItem.quantity,
      base_price_cents: Number(p.price_cents || 0),
      variant_price_override_cents: variant?.price_override_cents != null ? Number(variant.price_override_cents) : null,
      catalog_price_override_cents: ci?.price_override_cents != null ? Number(ci.price_override_cents) : null,
      unit_cost_cents: Number(variant?.cost_cents ?? p.cost_cents ?? 0),
      category_allowed_channel_keys: categoryAllowedKeys,
      item_allowed_channel_keys: p.allowed_channel_keys || null,
      catalog_item_allowed_channel_keys: ci?.allowed_channel_keys || null,
      catalog_allowed_channel_keys: catalog?.allowed_channel_keys || null,
      item_schedule_rules: ci?.schedule_rules || null,
      catalog_schedule_rules: catalog?.schedule_rules || null,
      price_table: priceTableForLine,
      seller_requested_unit_price_cents: reqItem.sellerRequestedUnitPriceCents ?? null,
      seller_discount_bps: reqItem.sellerDiscountBps || 0,
      option_groups: optionGroups,
      store_payment_methods: storeMethods,
      catalog_payment_rule: (catalog?.payment_policy_override as CommercialPaymentRule) || null,
      item_payment_rule: (p.payment_policy_override as CommercialPaymentRule) || null,
      catalog_item_payment_rule: (ci?.payment_policy_override as CommercialPaymentRule) || null,
      selected_payment_method: reqItem.selectedPaymentMethod || null,
    };
  });

  const quote = quoteCommercialCart({
    catalog_id: catalog?.id || null,
    channel_key: input.channelKey,
    seller: sellerAllowance,
    price_table_id: resolvedPriceTableId,
    shipping_cents: input.shippingCents,
    items: resolvedInputs,
  });

  return { quote, sellerAllowance };
}

export const quoteCommercialCartFn = createServerFn({ method: "POST" })
  .validator(QuoteRequestSchema)
  .handler(async ({ data }) => {
    const { quote } = await buildServerQuote(data);
    // Remove custos internos antes de retornar ao cliente publico
    return {
      ...quote,
      lines: quote.lines.map(({ unit_cost_cents: _hiddenCost, ...safeLine }) => safeLine),
    };
  });

export const processOmnichannelOrderV3Fn = createServerFn({ method: "POST" })
  .validator(
    QuoteRequestSchema.extend({
      idempotencyKey: z.string().min(8).max(120),
      customerName: z.string().min(2).max(140),
      customerEmail: z.string().email().optional().nullable(),
      customerPhone: z.string().max(40).optional().nullable(),
      customerDocument: z.string().max(24).optional().nullable(),
      shippingMethod: z.enum(["manual_table", "provider", "pickup", "manual_quote"]).default("pickup"),
      shippingAddress: z.record(z.any()).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    const db = getServerClient();

    // 100% recalculado no servidor (ignora qualquer valor monetario do cliente)
    const { quote, sellerAllowance } = await buildServerQuote(data);

    const { data: rpcRes, error } = await db.rpc("process_omnichannel_checkout_v3", {
      p_store_id: data.storeId,
      p_idempotency_key: data.idempotencyKey,
      p_catalog_id: quote.catalog_id,
      p_channel_key: quote.channel_key,
      p_seller_member_id: quote.seller_member_id,
      p_price_table_id: quote.price_table_id,
      p_customer_id: identity?.id || null,
      p_customer_snapshot: {
        name: data.customerName,
        email: data.customerEmail || null,
        phone: data.customerPhone || null,
        document: data.customerDocument || null,
      },
      p_shipping_method: data.shippingMethod,
      p_shipping_address: data.shippingAddress || null,
      p_shipping_cents: quote.shipping_cents,
      p_subtotal_cents: quote.subtotal_cents,
      p_discount_cents: quote.discount_cents,
      p_total_cents: quote.total_cents,
      p_downpayment_required_cents: quote.downpayment_required_cents,
      p_balance_due_cents: quote.balance_due_cents,
      p_items_snapshot: quote.lines,
      p_payment_tranches: quote.payment_tranches,
      p_commercial_snapshot: {
        channel_key: quote.channel_key,
        catalog_id: quote.catalog_id,
        price_table_id: quote.price_table_id,
        seller_member_id: quote.seller_member_id,
        requires_manager_approval: quote.requires_manager_approval,
        flex_delta_cents: quote.flex_delta_cents,
        warnings: quote.warnings,
      },
      p_stock_deductions: quote.stock_deductions,
      p_flex_delta_cents: quote.flex_delta_cents,
      p_seller_profile_id: sellerAllowance?.seller_profile_id || null,
    });

    if (error) {
      throw new Error(error.message || "Erro ao processar pedido omnichannel.");
    }

    return {
      result: rpcRes,
      quote: {
        ...quote,
        lines: quote.lines.map(({ unit_cost_cents: _hiddenCost, ...safeLine }) => safeLine),
      },
    };
  });
