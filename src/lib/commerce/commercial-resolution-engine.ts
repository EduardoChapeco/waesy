/**
 * Motor Puro de Resolucao Comercial Omnichannel (SSOT Zero-Trust)
 *
 * Implementa as decisoes aprovadas da SPEC-20261223-OMNICHANNEL-CATALOG-PORTFOLIOS-PRICING-ENGINE:
 *  - Decisao 1: Modo single/multi catalogo com suporte nativo a App Proprio, Site, PDV, Garcom, Vendedor e Marketplaces.
 *  - Decisao 2: ZERO sobrescrita de regra por comodidade. Cada item/oferta preserva sua propria regra de preco,
 *               tabela, desconto, metodos de pagamento e entrada/sinal, gerando tranches discriminadas por item.
 *  - Decisao 3: Unificacao completa de adicionais/modificadores (cota gratis, soma/maior/media, overrides por catalogo/tabela).
 *  - Decisao 4: Alcada de vendedores nivel Mercos (max_discount_bps + flex_balance_cents + tabela/catalogo/pagamentos).
 *
 * TODOS os calculos operam exclusivamente em centavos inteiros (INTEGER).
 */

import { z } from "zod";
import { PaymentMethodCodeEnum, type PaymentMethodCode } from "@/lib/pricing/payment-policy";

// ── 1. Taxonomia Canonica & Schemas Zod ──────────────────────────────────────

export const ItemKindEnum = z.enum(["product", "service", "combo", "kit", "asset"]);
export type ItemKind = z.infer<typeof ItemKindEnum>;

export const CatalogTypeEnum = z.enum([
  "menu",
  "catalog",
  "portfolio",
  "b2b_book",
  "pos_internal",
  "campaign",
  "app_exclusive",
  "site_exclusive",
]);
export type CatalogType = z.infer<typeof CatalogTypeEnum>;

export const CourseStageEnum = z.enum(["starter", "main", "dessert", "beverage", "general"]);
export type CourseStage = z.infer<typeof CourseStageEnum>;

export const ModifierPricingStrategyEnum = z.enum(["sum", "highest", "average"]);
export type ModifierPricingStrategy = z.infer<typeof ModifierPricingStrategyEnum>;

export const ComboPricingStrategyEnum = z.enum(["delta", "sum", "included"]);
export type ComboPricingStrategy = z.infer<typeof ComboPricingStrategyEnum>;

export const SalesChannelKeySchema = z.string().min(2).max(60);
export type SalesChannelKey = z.infer<typeof SalesChannelKeySchema>;

export const CANONICAL_CHANNEL_CATALOG: ReadonlyArray<{
  key: string;
  label: string;
  category: "internal" | "external";
  description: string;
}> = [
  { key: "online_store", label: "Site / Loja Online", category: "internal", description: "Vitrine web publica da loja" },
  { key: "app_pwa", label: "App Proprio (PWA)", category: "internal", description: "Aplicativo instalado da empresa (/app/:slug)" },
  { key: "marketplace_waesy", label: "Marketplace Waesy", category: "internal", description: "Busca publica e vitrines da cidade" },
  { key: "pdv", label: "PDV / Balcao", category: "internal", description: "Venda presencial no caixa" },
  { key: "garcom", label: "Garcom / Mesas", category: "internal", description: "Comandas e atendimento de salao" },
  { key: "seller", label: "Link / Time Vendedores", category: "internal", description: "Forca de vendas e links personalizados" },
  { key: "proposal_crm", label: "Proposta / CRM", category: "internal", description: "Orcamentos e propostas comerciais" },
  { key: "whatsapp", label: "Catalogo WhatsApp", category: "internal", description: "Vendas assistidas via chat/WhatsApp" },
  { key: "ifood", label: "iFood", category: "external", description: "Cardapio externo iFood" },
  { key: "99food", label: "99Food", category: "external", description: "Cardapio externo 99Food" },
  { key: "keeta", label: "Keeta", category: "external", description: "Cardapio externo Keeta (Meituan)" },
  { key: "amoofertas", label: "Amo Ofertas", category: "external", description: "Ofertas e cupons com entrada online" },
  { key: "amodelivery", label: "Amo Delivery", category: "external", description: "Cardapio externo Amo Delivery" },
  { key: "mercadolivre", label: "Mercado Livre", category: "external", description: "Integracao Mercado Livre" },
  { key: "google_merchant", label: "Google Shopping", category: "external", description: "Feed Google Merchant Center" },
  { key: "meta_instagram", label: "Instagram / Meta", category: "external", description: "Sacolinha e catalogo Meta" },
];

export const DownpaymentRuleSchema = z.object({
  mode: z.enum(["none", "percentage_bps", "fixed_cents"]).default("none"),
  value: z.number().int().min(0).default(0),
  allowed_methods: z.array(PaymentMethodCodeEnum).min(1).optional(),
  balance_allowed_methods: z.array(PaymentMethodCodeEnum).min(1).optional(),
  balance_due_days: z.number().int().min(0).max(365).default(0),
  label: z.string().max(80).optional(),
});
export type DownpaymentRule = z.infer<typeof DownpaymentRuleSchema>;

export const CommercialPaymentRuleSchema = z.object({
  mode: z.enum(["inherit", "custom"]).default("inherit"),
  allowed_methods: z.array(PaymentMethodCodeEnum).optional(),
  settlement_scopes: z.array(z.enum(["online_gateway", "on_delivery", "in_store"])).optional(),
  min_order_cents: z.number().int().min(0).optional(),
  min_installment_cents: z.number().int().min(0).optional(),
  max_installments: z.number().int().min(1).max(36).optional(),
  interest_free_installments: z.number().int().min(0).max(36).optional(),
  monthly_interest_rate_bps: z.number().int().min(0).max(2000).optional(),
  discount_bps_by_method: z.record(z.string(), z.number().int().min(0).max(5000)).optional(),
  surcharge_bps_by_method: z.record(z.string(), z.number().int().min(0).max(2000)).optional(),
  downpayment: DownpaymentRuleSchema.optional(),
  allow_coupons: z.boolean().optional(),
});
export type CommercialPaymentRule = z.infer<typeof CommercialPaymentRuleSchema>;

export const ScheduleRuleSchema = z.object({
  days_of_week: z.array(z.number().int().min(0).max(6)).optional(), // 0 = Domingo .. 6 = Sabado
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});
export type ScheduleRule = z.infer<typeof ScheduleRuleSchema>;

export interface PriceTableRuleInput {
  id: string;
  name: string;
  code: string;
  adjustment_type:
    | "none"
    | "percentage_discount"
    | "percentage_markup"
    | "fixed_discount"
    | "fixed_markup"
    | "custom_prices";
  adjustment_value: number;
  active: boolean;
  valid_from?: string | null;
  valid_until?: string | null;
  custom_item_price_cents?: number | null;
  tiers?: Array<{ min_quantity: number; tier_price_cents: number; discount_bps?: number }>;
}

export interface SellerAllowanceInput {
  seller_profile_id: string;
  member_id: string;
  allowed_catalog_ids: string[] | null;
  allowed_price_table_ids: string[] | null;
  default_price_table_id: string | null;
  allowed_channel_keys: string[];
  allowed_payment_methods: PaymentMethodCode[] | null;
  min_order_cents_by_method?: Record<string, number>;
  max_discount_bps: number;
  max_markup_bps?: number;
  allow_price_override: boolean;
  flex_enabled: boolean;
  flex_balance_cents: number;
  flex_max_negative_cents: number;
  can_sell_internal_groups: boolean;
  require_manager_approval_above_limit: boolean;
}

export interface OptionSelectionInput {
  group_id: string;
  group_title: string;
  pricing_strategy: ModifierPricingStrategy;
  free_selections_limit: number;
  min_selections: number;
  max_selections: number;
  is_required: boolean;
  selected_values: Array<{
    value_id: string;
    label: string;
    price_cents: number;
    quantity: number;
    override_price_cents?: number | null;
    supply_id?: string | null;
    consume_quantity?: number;
  }>;
}

export interface ComboSlotSelectionInput {
  slot_id: string;
  title: string;
  pricing_strategy: ComboPricingStrategy;
  free_selections_limit: number;
  min_selections: number;
  max_selections: number;
  is_required: boolean;
  selected_items: Array<{
    component_product_id: string;
    component_variant_id?: string | null;
    label: string;
    quantity: number;
    component_base_price_cents: number;
    price_delta_cents: number;
  }>;
}

export interface CartItemResolutionInput {
  line_id: string;
  product_id: string;
  variant_id?: string | null;
  title: string;
  item_kind: ItemKind;
  quantity: number;
  base_price_cents: number;
  variant_price_override_cents?: number | null;
  location_price_override_cents?: number | null;
  catalog_price_override_cents?: number | null;
  promo_price_cents?: number | null;
  promo_active?: boolean;
  unit_cost_cents?: number;
  category_allowed_channel_keys?: string[] | null;
  item_allowed_channel_keys?: string[] | null;
  catalog_item_allowed_channel_keys?: string[] | null;
  catalog_allowed_channel_keys?: string[] | null;
  item_schedule_rules?: ScheduleRule | null;
  catalog_schedule_rules?: ScheduleRule | null;
  price_table?: PriceTableRuleInput | null;
  seller_requested_unit_price_cents?: number | null;
  seller_discount_bps?: number;
  option_groups?: OptionSelectionInput[];
  combo_slots?: ComboSlotSelectionInput[];
  kit_components?: Array<{ product_id: string; variant_id?: string | null; qty_per_kit: number }>;
  // Politicas de pagamento em cascata (sem sobrescrever regra individual do item!)
  store_payment_methods: PaymentMethodCode[];
  channel_payment_rule?: CommercialPaymentRule | null;
  catalog_payment_rule?: CommercialPaymentRule | null;
  item_payment_rule?: CommercialPaymentRule | null;
  catalog_item_payment_rule?: CommercialPaymentRule | null;
  selected_payment_method?: PaymentMethodCode | null;
  requested_installments?: number;
}

export interface ResolvedItemPaymentPolicy {
  allowed_methods: PaymentMethodCode[];
  settlement_scopes: Array<"online_gateway" | "on_delivery" | "in_store">;
  max_installments: number;
  interest_free_installments: number;
  monthly_interest_rate_bps: number;
  min_installment_cents: number;
  downpayment_mode: "none" | "percentage_bps" | "fixed_cents";
  downpayment_value: number;
  downpayment_allowed_methods: PaymentMethodCode[];
  balance_allowed_methods: PaymentMethodCode[];
  balance_due_days: number;
  downpayment_label: string;
  rule_source: "catalog_item" | "item" | "catalog" | "channel" | "store";
  allow_coupons: boolean;
}

export interface ResolvedCartLine {
  line_id: string;
  product_id: string;
  variant_id: string | null;
  title: string;
  item_kind: ItemKind;
  quantity: number;
  unit_price_source:
    | "promo_campaign"
    | "price_table_tier"
    | "price_table_custom"
    | "price_table_rule"
    | "catalog_override"
    | "location_override"
    | "variant_override"
    | "base_price";
  resolved_unit_price_cents: number;
  table_reference_unit_price_cents: number;
  effective_unit_price_cents: number;
  unit_modifiers_cents: number;
  unit_combo_cents: number;
  gross_line_cents: number;
  discount_line_cents: number;
  payment_adjustment_cents: number;
  net_line_cents: number;
  downpayment_cents: number;
  balance_cents: number;
  unit_cost_cents: number;
  flex_delta_cents: number;
  requires_manager_approval: boolean;
  payment_policy: ResolvedItemPaymentPolicy;
  stock_deductions: Array<{ variant_id?: string | null; supply_id?: string | null; qty: number }>;
}

export interface OrderPaymentTranchePlan {
  tranche_key: string;
  tranche_type: "downpayment" | "full" | "balance" | "installment_plan";
  label: string;
  amount_cents: number;
  allowed_payment_methods: PaymentMethodCode[];
  selected_payment_method: PaymentMethodCode | null;
  installments: number;
  max_installments: number;
  interest_free_installments: number;
  monthly_interest_rate_bps: number;
  due_date_days_offset: number;
  item_breakdown: Array<{
    line_id: string;
    product_id: string;
    title: string;
    quantity: number;
    amount_cents: number;
    rule_source: string;
    downpayment_note?: string;
  }>;
}

export interface CommercialCartQuoteResult {
  catalog_id: string | null;
  channel_key: string;
  seller_member_id: string | null;
  price_table_id: string | null;
  lines: ResolvedCartLine[];
  subtotal_cents: number;
  discount_cents: number;
  payment_adjustment_cents: number;
  shipping_cents: number;
  total_cents: number;
  downpayment_required_cents: number;
  balance_due_cents: number;
  flex_delta_cents: number;
  requires_manager_approval: boolean;
  payment_tranches: OrderPaymentTranchePlan[];
  stock_deductions: Array<{ variant_id?: string | null; supply_id?: string | null; qty: number }>;
  warnings: string[];
}

// ── 2. Funcoes Puras de Validacao de Canal & Horario ─────────────────────────

export function isScheduleActiveNow(rule?: ScheduleRule | null, now: Date = new Date()): boolean {
  if (!rule) return true;
  if (Array.isArray(rule.days_of_week) && rule.days_of_week.length > 0) {
    if (!rule.days_of_week.includes(now.getDay())) return false;
  }
  if (rule.start_time && rule.end_time) {
    const pad = (n: number) => String(n).padStart(2, "0");
    const currentHHMM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (rule.start_time <= rule.end_time) {
      if (currentHHMM < rule.start_time || currentHHMM > rule.end_time) return false;
    } else {
      // Janela que vira a meia-noite (ex: 18:00 ate 02:00)
      if (currentHHMM < rule.start_time && currentHHMM > rule.end_time) return false;
    }
  }
  return true;
}

export function isChannelAllowedForScope(
  allowedKeys: string[] | null | undefined,
  channelKey: string,
): boolean {
  if (!allowedKeys || allowedKeys.length === 0) return true;
  return allowedKeys.includes(channelKey);
}

export function assertItemChannelAccess(params: {
  title: string;
  channelKey: string;
  categoryAllowedChannels?: string[] | null;
  catalogAllowedChannels?: string[] | null;
  itemAllowedChannels?: string[] | null;
  catalogItemAllowedChannels?: string[] | null;
  seller?: SellerAllowanceInput | null;
  catalogId?: string | null;
}): void {
  const {
    title,
    channelKey,
    categoryAllowedChannels,
    catalogAllowedChannels,
    itemAllowedChannels,
    catalogItemAllowedChannels,
    seller,
    catalogId,
  } = params;

  if (!isChannelAllowedForScope(catalogAllowedChannels, channelKey)) {
    throw new Error(`O catalogo selecionado nao esta disponivel no canal "${channelKey}".`);
  }

  const isInternalGroup =
    Array.isArray(categoryAllowedChannels) &&
    categoryAllowedChannels.length > 0 &&
    !categoryAllowedChannels.includes("online_store") &&
    !categoryAllowedChannels.includes("marketplace_waesy");

  if (!isChannelAllowedForScope(categoryAllowedChannels, channelKey)) {
    throw new Error(`O grupo do item "${title}" nao esta liberado para o canal "${channelKey}".`);
  }

  if (seller && isInternalGroup && !seller.can_sell_internal_groups) {
    throw new Error(`Este vendedor nao possui permissao para vender itens do grupo interno de "${title}".`);
  }

  if (!isChannelAllowedForScope(itemAllowedChannels, channelKey)) {
    throw new Error(`O item "${title}" nao esta habilitado no canal "${channelKey}".`);
  }

  if (!isChannelAllowedForScope(catalogItemAllowedChannels, channelKey)) {
    throw new Error(`A oferta "${title}" neste catalogo nao esta liberada no canal "${channelKey}".`);
  }

  if (seller) {
    if (seller.allowed_channel_keys.length > 0 && !seller.allowed_channel_keys.includes(channelKey)) {
      throw new Error(`Vendedor nao autorizado a operar no canal "${channelKey}".`);
    }
    if (catalogId && Array.isArray(seller.allowed_catalog_ids) && seller.allowed_catalog_ids.length > 0) {
      if (!seller.allowed_catalog_ids.includes(catalogId)) {
        throw new Error("Vendedor nao autorizado a utilizar este catalogo/portfolio.");
      }
    }
  }
}

// ── 3. Resolucao de Preco em 6 Niveis (Centavos Inteiros) ────────────────────

export function applyPriceTableAdjustment(
  baseCents: number,
  table: Pick<PriceTableRuleInput, "adjustment_type" | "adjustment_value">,
): number {
  const safeBase = Math.max(0, Math.round(baseCents));
  const val = Number(table.adjustment_value || 0);
  switch (table.adjustment_type) {
    case "percentage_discount":
      return Math.max(0, Math.round(safeBase * (1 - val / 100)));
    case "percentage_markup":
      return Math.max(0, Math.round(safeBase * (1 + val / 100)));
    case "fixed_discount":
      return Math.max(0, Math.round(safeBase - val));
    case "fixed_markup":
      return Math.max(0, Math.round(safeBase + val));
    default:
      return safeBase;
  }
}

export function resolveItemUnitPriceCents(params: {
  base_price_cents: number;
  variant_price_override_cents?: number | null;
  location_price_override_cents?: number | null;
  catalog_price_override_cents?: number | null;
  promo_price_cents?: number | null;
  promo_active?: boolean;
  quantity: number;
  price_table?: PriceTableRuleInput | null;
  now?: Date;
}): { unit_price_cents: number; source: ResolvedCartLine["unit_price_source"] } {
  const {
    base_price_cents,
    variant_price_override_cents,
    location_price_override_cents,
    catalog_price_override_cents,
    promo_price_cents,
    promo_active,
    quantity,
    price_table,
    now = new Date(),
  } = params;

  // 1. Oferta/Campanha ativa
  if (promo_active && promo_price_cents != null && promo_price_cents >= 0) {
    return { unit_price_cents: Math.round(promo_price_cents), source: "promo_campaign" };
  }

  // Base fallback chain (sem tabela)
  let baseUnit = Math.max(0, Math.round(base_price_cents));
  let baseSource: ResolvedCartLine["unit_price_source"] = "base_price";

  if (variant_price_override_cents != null && variant_price_override_cents >= 0) {
    baseUnit = Math.round(variant_price_override_cents);
    baseSource = "variant_override";
  }
  if (location_price_override_cents != null && location_price_override_cents >= 0) {
    baseUnit = Math.round(location_price_override_cents);
    baseSource = "location_override";
  }
  if (catalog_price_override_cents != null && catalog_price_override_cents >= 0) {
    baseUnit = Math.round(catalog_price_override_cents);
    baseSource = "catalog_override";
  }

  // 2/3/4. Tabela de Preco (Tier por volume -> Override explicito -> Regra global)
  if (price_table && price_table.active) {
    const validFromOk = !price_table.valid_from || new Date(price_table.valid_from) <= now;
    const validUntilOk = !price_table.valid_until || new Date(price_table.valid_until) >= now;
    if (validFromOk && validUntilOk) {
      if (Array.isArray(price_table.tiers) && price_table.tiers.length > 0) {
        const eligibleTier = [...price_table.tiers]
          .filter((t) => quantity >= t.min_quantity)
          .sort((a, b) => b.min_quantity - a.min_quantity)[0];
        if (eligibleTier && eligibleTier.tier_price_cents >= 0) {
          return {
            unit_price_cents: Math.round(eligibleTier.tier_price_cents),
            source: "price_table_tier",
          };
        }
      }

      if (price_table.custom_item_price_cents != null && price_table.custom_item_price_cents >= 0) {
        return {
          unit_price_cents: Math.round(price_table.custom_item_price_cents),
          source: "price_table_custom",
        };
      }

      if (price_table.adjustment_type !== "none" && price_table.adjustment_type !== "custom_prices") {
        return {
          unit_price_cents: applyPriceTableAdjustment(baseUnit, price_table),
          source: "price_table_rule",
        };
      }
    }
  }

  return { unit_price_cents: baseUnit, source: baseSource };
}

// ── 4. Motor Unificado de Adicionais & Opcionais (Decisao 3) ─────────────────

export function resolveOptionGroupsTotalCents(groups: OptionSelectionInput[] = []): {
  unit_modifiers_cents: number;
  supply_deductions: Array<{ supply_id: string; qty: number }>;
} {
  let totalCents = 0;
  const supplyDeductions: Array<{ supply_id: string; qty: number }> = [];

  for (const grp of groups) {
    const expandedPrices: number[] = [];
    let selectedQty = 0;

    for (const val of grp.selected_values || []) {
      const qty = Math.max(0, Math.round(val.quantity || 0));
      if (qty <= 0) continue;
      selectedQty += qty;
      const effectivePrice =
        val.override_price_cents != null && val.override_price_cents >= 0
          ? Math.round(val.override_price_cents)
          : Math.max(0, Math.round(val.price_cents || 0));
      for (let i = 0; i < qty; i++) {
        expandedPrices.push(effectivePrice);
      }
      if (val.supply_id && (val.consume_quantity ?? 1) > 0) {
        supplyDeductions.push({
          supply_id: val.supply_id,
          qty: qty * Number(val.consume_quantity ?? 1),
        });
      }
    }

    const effectiveMin = grp.is_required ? Math.max(1, grp.min_selections) : grp.min_selections;
    if (selectedQty < effectiveMin) {
      throw new Error(`Selecione ao menos ${effectiveMin} opcao(oes) em "${grp.group_title}".`);
    }
    if (selectedQty > grp.max_selections) {
      throw new Error(`Limite maximo de ${grp.max_selections} opcao(oes) excedido em "${grp.group_title}".`);
    }

    if (expandedPrices.length === 0) continue;

    if (grp.pricing_strategy === "highest") {
      totalCents += Math.max(...expandedPrices);
    } else if (grp.pricing_strategy === "average") {
      const sum = expandedPrices.reduce((acc, p) => acc + p, 0);
      totalCents += Math.round(sum / expandedPrices.length);
    } else {
      // sum com cota gratuita (free_selections_limit): os itens de menor valor saem gratis primeiro
      const freeQuota = Math.max(0, grp.free_selections_limit || 0);
      const sorted = [...expandedPrices].sort((a, b) => a - b);
      const chargeable = freeQuota > 0 ? sorted.slice(freeQuota) : sorted;
      totalCents += chargeable.reduce((acc, p) => acc + p, 0);
    }
  }

  return { unit_modifiers_cents: totalCents, supply_deductions: supplyDeductions };
}

// ── 5. Motor de Combos Multi-Slot (99Food / Keeta / iFood) ───────────────────

export function resolveComboSlotsTotalCents(slots: ComboSlotSelectionInput[] = []): {
  unit_combo_cents: number;
  variant_deductions: Array<{ variant_id: string; qty: number }>;
} {
  let totalCents = 0;
  const variantDeductions: Array<{ variant_id: string; qty: number }> = [];

  for (const slot of slots) {
    const selectedQty = (slot.selected_items || []).reduce((acc, it) => acc + Math.max(0, it.quantity), 0);
    const effectiveMin = slot.is_required ? Math.max(1, slot.min_selections) : slot.min_selections;
    if (selectedQty < effectiveMin) {
      throw new Error(`Selecione ao menos ${effectiveMin} item(ns) no passo "${slot.title}" do combo.`);
    }
    if (selectedQty > slot.max_selections) {
      throw new Error(`Limite de ${slot.max_selections} item(ns) excedido no passo "${slot.title}" do combo.`);
    }

    const unitPrices: number[] = [];
    for (const item of slot.selected_items || []) {
      const qty = Math.max(0, Math.round(item.quantity));
      if (qty <= 0) continue;
      if (item.component_variant_id) {
        variantDeductions.push({ variant_id: item.component_variant_id, qty });
      }
      const price =
        slot.pricing_strategy === "included"
          ? 0
          : slot.pricing_strategy === "sum"
          ? Math.max(0, Math.round(item.component_base_price_cents))
          : Math.max(0, Math.round(item.price_delta_cents));
      for (let i = 0; i < qty; i++) {
        unitPrices.push(price);
      }
    }

    const freeQuota = Math.max(0, slot.free_selections_limit || 0);
    const sorted = [...unitPrices].sort((a, b) => a - b);
    const chargeable = freeQuota > 0 ? sorted.slice(freeQuota) : sorted;
    totalCents += chargeable.reduce((acc, p) => acc + p, 0);
  }

  return { unit_combo_cents: totalCents, variant_deductions: variantDeductions };
}

// ── 6. Politica de Pagamento & Entrada por Item (Decisao 2: ZERO sobrescrita) ─

export function resolveItemPaymentPolicy(params: {
  store_payment_methods: PaymentMethodCode[];
  channel_payment_rule?: CommercialPaymentRule | null;
  catalog_payment_rule?: CommercialPaymentRule | null;
  item_payment_rule?: CommercialPaymentRule | null;
  catalog_item_payment_rule?: CommercialPaymentRule | null;
  seller?: SellerAllowanceInput | null;
}): ResolvedItemPaymentPolicy {
  const {
    store_payment_methods,
    channel_payment_rule,
    catalog_payment_rule,
    item_payment_rule,
    catalog_item_payment_rule,
    seller,
  } = params;

  const baseMethods: PaymentMethodCode[] =
    store_payment_methods.length > 0 ? store_payment_methods : ["pix", "credit_card"];

  // Hierarquia mais especifica vence para regras proprias do item (NUNCA sobrescreve regra especifica!)
  const orderedRules: Array<{
    source: ResolvedItemPaymentPolicy["rule_source"];
    rule?: CommercialPaymentRule | null;
  }> = [
    { source: "channel", rule: channel_payment_rule },
    { source: "catalog", rule: catalog_payment_rule },
    { source: "item", rule: item_payment_rule },
    { source: "catalog_item", rule: catalog_item_payment_rule },
  ];

  let allowedMethods = [...baseMethods];
  let settlementScopes: Array<"online_gateway" | "on_delivery" | "in_store"> = [
    "online_gateway",
    "on_delivery",
    "in_store",
  ];
  let maxInstallments = 12;
  let interestFreeInstallments = 1;
  let monthlyInterestRateBps = 0;
  let minInstallmentCents = 0;
  let downpayment: DownpaymentRule = {
    mode: "none",
    value: 0,
    balance_due_days: 0,
  };
  let ruleSource: ResolvedItemPaymentPolicy["rule_source"] = "store";
  let allowCoupons = true;

  for (const entry of orderedRules) {
    const r = entry.rule;
    if (!r || r.mode === "inherit") continue;
    ruleSource = entry.source;
    if (Array.isArray(r.allowed_methods) && r.allowed_methods.length > 0) {
      // Intersecao apenas com os metodos existentes na loja; dentro da oferta vale a regra da oferta
      const filtered = r.allowed_methods.filter((m) => baseMethods.includes(m));
      allowedMethods = filtered.length > 0 ? filtered : r.allowed_methods;
    }
    if (Array.isArray(r.settlement_scopes) && r.settlement_scopes.length > 0) {
      settlementScopes = [...r.settlement_scopes];
    }
    if (r.max_installments != null) maxInstallments = Math.max(1, Math.min(36, r.max_installments));
    if (r.interest_free_installments != null) {
      interestFreeInstallments = Math.max(0, Math.min(maxInstallments, r.interest_free_installments));
    }
    if (r.monthly_interest_rate_bps != null) monthlyInterestRateBps = Math.max(0, r.monthly_interest_rate_bps);
    if (r.min_installment_cents != null) minInstallmentCents = Math.max(0, r.min_installment_cents);
    if (r.downpayment) downpayment = r.downpayment;
    if (typeof r.allow_coupons === "boolean") allowCoupons = r.allow_coupons;
  }

  // Restricao de vendedor (se configurada)
  if (seller && Array.isArray(seller.allowed_payment_methods) && seller.allowed_payment_methods.length > 0) {
    const intersected = allowedMethods.filter((m) => seller.allowed_payment_methods!.includes(m));
    if (intersected.length === 0) {
      throw new Error("Nenhum metodo de pagamento permitido simultaneamente pela oferta e pelo vendedor.");
    }
    allowedMethods = intersected;
  }

  const downpaymentMethods =
    downpayment.allowed_methods && downpayment.allowed_methods.length > 0
      ? downpayment.allowed_methods.filter((m) => allowedMethods.includes(m))
      : allowedMethods;
  const balanceMethods =
    downpayment.balance_allowed_methods && downpayment.balance_allowed_methods.length > 0
      ? downpayment.balance_allowed_methods
      : allowedMethods;

  const downpaymentLabel =
    downpayment.label ||
    (downpayment.mode === "percentage_bps"
      ? `Entrada de ${(downpayment.value / 100).toFixed(0)}%`
      : downpayment.mode === "fixed_cents"
      ? `Sinal fixo`
      : "Pagamento integral");

  return {
    allowed_methods: allowedMethods,
    settlement_scopes: settlementScopes,
    max_installments: maxInstallments,
    interest_free_installments: Math.min(interestFreeInstallments, maxInstallments),
    monthly_interest_rate_bps: monthlyInterestRateBps,
    min_installment_cents: minInstallmentCents,
    downpayment_mode: downpayment.mode,
    downpayment_value: downpayment.value,
    downpayment_allowed_methods: downpaymentMethods.length > 0 ? downpaymentMethods : allowedMethods,
    balance_allowed_methods: balanceMethods,
    balance_due_days: downpayment.balance_due_days || 0,
    downpayment_label: downpaymentLabel,
    rule_source: ruleSource,
    allow_coupons: allowCoupons,
  };
}

// ── 7. Alcada & Saldo Flex do Vendedor (Mercos — Decisao 4) ──────────────────

export function resolveSellerPricingAndFlex(params: {
  table_unit_price_cents: number;
  requested_unit_price_cents?: number | null;
  requested_discount_bps?: number;
  quantity: number;
  seller?: SellerAllowanceInput | null;
}): {
  effective_unit_price_cents: number;
  discount_cents: number;
  flex_delta_cents: number;
  requires_manager_approval: boolean;
} {
  const {
    table_unit_price_cents,
    requested_unit_price_cents,
    requested_discount_bps = 0,
    quantity,
    seller,
  } = params;

  const safeTable = Math.max(0, Math.round(table_unit_price_cents));
  const qty = Math.max(1, Math.round(quantity));

  if (!seller) {
    return {
      effective_unit_price_cents: safeTable,
      discount_cents: 0,
      flex_delta_cents: 0,
      requires_manager_approval: false,
    };
  }

  let effectiveUnit = safeTable;
  if (requested_unit_price_cents != null && requested_unit_price_cents >= 0) {
    if (!seller.allow_price_override && Math.round(requested_unit_price_cents) !== safeTable) {
      throw new Error("Este vendedor nao tem permissao para alterar manualmente o preco da tabela.");
    }
    effectiveUnit = Math.round(requested_unit_price_cents);
  } else if (requested_discount_bps > 0) {
    effectiveUnit = Math.max(0, Math.round(safeTable * (1 - requested_discount_bps / 10000)));
  }

  const diffPerUnit = effectiveUnit - safeTable; // negativo = desconto, positivo = venda acima da tabela
  const lineDiff = diffPerUnit * qty;

  if (diffPerUnit < 0) {
    const actualDiscountBps = safeTable > 0 ? Math.round((Math.abs(diffPerUnit) / safeTable) * 10000) : 0;
    const exceedsPercentLimit = actualDiscountBps > seller.max_discount_bps;
    const projectedFlex = seller.flex_balance_cents + lineDiff;
    const exceedsFlex = !seller.flex_enabled || projectedFlex < -Math.abs(seller.flex_max_negative_cents);

    if (exceedsPercentLimit && exceedsFlex) {
      if (!seller.require_manager_approval_above_limit) {
        throw new Error(
          `Desconto de ${(actualDiscountBps / 100).toFixed(2)}% excede o limite do vendedor (${(seller.max_discount_bps / 100).toFixed(2)}%) e o saldo Flex disponivel.`,
        );
      }
      return {
        effective_unit_price_cents: effectiveUnit,
        discount_cents: Math.abs(lineDiff),
        flex_delta_cents: lineDiff,
        requires_manager_approval: true,
      };
    }

    return {
      effective_unit_price_cents: effectiveUnit,
      discount_cents: Math.abs(lineDiff),
      flex_delta_cents: seller.flex_enabled ? lineDiff : 0,
      requires_manager_approval: false,
    };
  }

  // Venda acima da tabela gera credito no Saldo Flex (se habilitado)
  if (diffPerUnit > 0 && seller.max_markup_bps != null && seller.max_markup_bps > 0) {
    const markupBps = safeTable > 0 ? Math.round((diffPerUnit / safeTable) * 10000) : 0;
    if (markupBps > seller.max_markup_bps) {
      throw new Error(`Acrescimo acima do teto permitido para o vendedor (${(seller.max_markup_bps / 100).toFixed(2)}%).`);
    }
  }

  return {
    effective_unit_price_cents: effectiveUnit,
    discount_cents: 0,
    flex_delta_cents: seller.flex_enabled && lineDiff > 0 ? lineDiff : 0,
    requires_manager_approval: false,
  };
}

// ── 8. Construtor de Tranches por Regra Individual (Decisao 2) ───────────────

export function buildOrderPaymentTranches(lines: ResolvedCartLine[]): OrderPaymentTranchePlan[] {
  const groups = new Map<string, OrderPaymentTranchePlan>();

  for (const line of lines) {
    const policy = line.payment_policy;
    const methodSignature = [...policy.allowed_methods].sort().join(",");
    const dpMethodSignature = [...policy.downpayment_allowed_methods].sort().join(",");
    const balMethodSignature = [...policy.balance_allowed_methods].sort().join(",");

    if (line.downpayment_cents > 0 && line.balance_cents > 0) {
      // Tranche 1: Entrada / Sinal imediata exatamente como configurado para o item
      const dpKey = `downpayment:${dpMethodSignature}:${policy.max_installments}:${policy.interest_free_installments}`;
      const existingDp = groups.get(dpKey);
      const dpEntry = {
        line_id: line.line_id,
        product_id: line.product_id,
        title: line.title,
        quantity: line.quantity,
        amount_cents: line.downpayment_cents,
        rule_source: policy.rule_source,
        downpayment_note: policy.downpayment_label,
      };
      if (existingDp) {
        existingDp.amount_cents += line.downpayment_cents;
        existingDp.item_breakdown.push(dpEntry);
      } else {
        groups.set(dpKey, {
          tranche_key: dpKey,
          tranche_type: "downpayment",
          label: `Entrada / Sinal (${policy.downpayment_label})`,
          amount_cents: line.downpayment_cents,
          allowed_payment_methods: [...policy.downpayment_allowed_methods],
          selected_payment_method: policy.downpayment_allowed_methods[0] || "pix",
          installments: 1,
          max_installments: Math.min(policy.max_installments, 12),
          interest_free_installments: Math.min(policy.interest_free_installments, 12),
          monthly_interest_rate_bps: policy.monthly_interest_rate_bps,
          due_date_days_offset: 0,
          item_breakdown: [dpEntry],
        });
      }

      // Tranche 2: Saldo remanescente conforme a regra do proprio item
      const balKey = `balance:${balMethodSignature}:${policy.balance_due_days}:${policy.max_installments}`;
      const existingBal = groups.get(balKey);
      const balEntry = {
        line_id: line.line_id,
        product_id: line.product_id,
        title: line.title,
        quantity: line.quantity,
        amount_cents: line.balance_cents,
        rule_source: policy.rule_source,
        downpayment_note: policy.balance_due_days > 0 ? `Saldo em ${policy.balance_due_days} dia(s)` : "Saldo na entrega/retirada",
      };
      if (existingBal) {
        existingBal.amount_cents += line.balance_cents;
        existingBal.item_breakdown.push(balEntry);
      } else {
        groups.set(balKey, {
          tranche_key: balKey,
          tranche_type: "balance",
          label:
            policy.balance_due_days > 0
              ? `Saldo Remanescente (ate ${policy.balance_due_days} dias)`
              : "Saldo Remanescente",
          amount_cents: line.balance_cents,
          allowed_payment_methods: [...policy.balance_allowed_methods],
          selected_payment_method: policy.balance_allowed_methods[0] || "pix",
          installments: 1,
          max_installments: policy.max_installments,
          interest_free_installments: policy.interest_free_installments,
          monthly_interest_rate_bps: policy.monthly_interest_rate_bps,
          due_date_days_offset: policy.balance_due_days,
          item_breakdown: [balEntry],
        });
      }
    } else {
      // Pagamento integral conforme a regra do proprio item
      const fullKey = `full:${methodSignature}:${policy.max_installments}:${policy.interest_free_installments}:${policy.monthly_interest_rate_bps}`;
      const existingFull = groups.get(fullKey);
      const fullEntry = {
        line_id: line.line_id,
        product_id: line.product_id,
        title: line.title,
        quantity: line.quantity,
        amount_cents: line.net_line_cents,
        rule_source: policy.rule_source,
      };
      if (existingFull) {
        existingFull.amount_cents += line.net_line_cents;
        existingFull.item_breakdown.push(fullEntry);
      } else {
        groups.set(fullKey, {
          tranche_key: fullKey,
          tranche_type: "full",
          label: `Pagamento Integral (${policy.max_installments}x max)`,
          amount_cents: line.net_line_cents,
          allowed_payment_methods: [...policy.allowed_methods],
          selected_payment_method: policy.allowed_methods[0] || "pix",
          installments: 1,
          max_installments: policy.max_installments,
          interest_free_installments: policy.interest_free_installments,
          monthly_interest_rate_bps: policy.monthly_interest_rate_bps,
          due_date_days_offset: 0,
          item_breakdown: [fullEntry],
        });
      }
    }
  }

  return Array.from(groups.values());
}

// ── 9. Orquestrador Completo Zero-Trust (`quoteCommercialCart`) ──────────────

export function quoteCommercialCart(params: {
  catalog_id?: string | null;
  channel_key: string;
  seller?: SellerAllowanceInput | null;
  price_table_id?: string | null;
  shipping_cents?: number;
  items: CartItemResolutionInput[];
  now?: Date;
}): CommercialCartQuoteResult {
  const {
    catalog_id = null,
    channel_key,
    seller = null,
    price_table_id = null,
    shipping_cents = 0,
    items,
    now = new Date(),
  } = params;

  if (!items || items.length === 0) {
    throw new Error("O carrinho esta vazio.");
  }

  const lines: ResolvedCartLine[] = [];
  const allStockDeductions: Array<{ variant_id?: string | null; supply_id?: string | null; qty: number }> = [];
  const warnings: string[] = [];

  for (const item of items) {
    const qty = Math.max(1, Math.round(item.quantity));

    // Valida horario e acesso por canal/grupo/catalogo/vendedor
    if (!isScheduleActiveNow(item.catalog_schedule_rules, now)) {
      throw new Error(`O catalogo selecionado esta fora do horario ativo para "${item.title}".`);
    }
    if (!isScheduleActiveNow(item.item_schedule_rules, now)) {
      throw new Error(`O item "${item.title}" esta fora da janela de disponibilidade.`);
    }

    assertItemChannelAccess({
      title: item.title,
      channelKey: channel_key,
      categoryAllowedChannels: item.category_allowed_channel_keys,
      catalogAllowedChannels: item.catalog_allowed_channel_keys,
      itemAllowedChannels: item.item_allowed_channel_keys,
      catalogItemAllowedChannels: item.catalog_item_allowed_channel_keys,
      seller,
      catalogId: catalog_id,
    });

    // Valida se a tabela de preco e permitida para o vendedor
    if (
      seller &&
      item.price_table?.id &&
      Array.isArray(seller.allowed_price_table_ids) &&
      seller.allowed_price_table_ids.length > 0 &&
      !seller.allowed_price_table_ids.includes(item.price_table.id)
    ) {
      throw new Error(`Vendedor nao autorizado a utilizar a tabela de preco "${item.price_table.name}".`);
    }

    // 1. Preco base resolvido
    const baseResolved = resolveItemUnitPriceCents({
      base_price_cents: item.base_price_cents,
      variant_price_override_cents: item.variant_price_override_cents,
      location_price_override_cents: item.location_price_override_cents,
      catalog_price_override_cents: item.catalog_price_override_cents,
      promo_price_cents: item.promo_price_cents,
      promo_active: item.promo_active,
      quantity: qty,
      price_table: item.price_table,
      now,
    });

    // 2. Adicionais / Modificadores unificados
    const modResolved = resolveOptionGroupsTotalCents(item.option_groups);

    // 3. Slots de Combo
    const comboResolved = resolveComboSlotsTotalCents(item.combo_slots);

    const tableReferenceUnitCents =
      baseResolved.unit_price_cents + modResolved.unit_modifiers_cents + comboResolved.unit_combo_cents;

    // 4. Alcada / Desconto / Flex do Vendedor
    const sellerResolved = resolveSellerPricingAndFlex({
      table_unit_price_cents: tableReferenceUnitCents,
      requested_unit_price_cents: item.seller_requested_unit_price_cents,
      requested_discount_bps: item.seller_discount_bps,
      quantity: qty,
      seller,
    });

    // 5. Politica de pagamento estrita do item (sem sobrescrita!)
    const paymentPolicy = resolveItemPaymentPolicy({
      store_payment_methods: item.store_payment_methods,
      channel_payment_rule: item.channel_payment_rule,
      catalog_payment_rule: item.catalog_payment_rule,
      item_payment_rule: item.item_payment_rule,
      catalog_item_payment_rule: item.catalog_item_payment_rule,
      seller,
    });

    // Se o cliente/vendedor selecionou metodo explicito para o item, valida estritamente
    let paymentAdjustmentCents = 0;
    const grossLineCents = tableReferenceUnitCents * qty;
    const lineAfterDiscountCents = Math.max(0, grossLineCents - sellerResolved.discount_cents);

    if (item.selected_payment_method) {
      if (!paymentPolicy.allowed_methods.includes(item.selected_payment_method)) {
        throw new Error(
          `O metodo "${item.selected_payment_method}" nao e aceito para "${item.title}". Metodos permitidos: ${paymentPolicy.allowed_methods.join(", ")}.`,
        );
      }
      const methodRule =
        item.catalog_item_payment_rule ||
        item.item_payment_rule ||
        item.catalog_payment_rule ||
        item.channel_payment_rule;
      const discountBps = methodRule?.discount_bps_by_method?.[item.selected_payment_method] || 0;
      const surchargeBps = methodRule?.surcharge_bps_by_method?.[item.selected_payment_method] || 0;
      if (discountBps > 0) {
        paymentAdjustmentCents -= Math.round((lineAfterDiscountCents * discountBps) / 10000);
      }
      if (surchargeBps > 0) {
        paymentAdjustmentCents += Math.round((lineAfterDiscountCents * surchargeBps) / 10000);
      }
    }

    const netLineCents = Math.max(0, lineAfterDiscountCents + paymentAdjustmentCents);

    // 6. Calculo exato de Entrada/Sinal vs Saldo para ESTE item
    let downpaymentCents = 0;
    if (paymentPolicy.downpayment_mode === "percentage_bps" && paymentPolicy.downpayment_value > 0) {
      downpaymentCents = Math.min(
        netLineCents,
        Math.round((netLineCents * paymentPolicy.downpayment_value) / 10000),
      );
    } else if (paymentPolicy.downpayment_mode === "fixed_cents" && paymentPolicy.downpayment_value > 0) {
      downpaymentCents = Math.min(netLineCents, Math.round(paymentPolicy.downpayment_value * qty));
    }
    const balanceCents = Math.max(0, netLineCents - downpaymentCents);

    // 7. Deducoes de estoque (variante principal + kit + combo + insumos BOM)
    const lineDeductions: Array<{ variant_id?: string | null; supply_id?: string | null; qty: number }> = [];
    if (item.variant_id && item.item_kind !== "service") {
      lineDeductions.push({ variant_id: item.variant_id, qty });
    }
    for (const kitComp of item.kit_components || []) {
      if (kitComp.variant_id) {
        lineDeductions.push({ variant_id: kitComp.variant_id, qty: kitComp.qty_per_kit * qty });
      }
    }
    for (const comboDed of comboResolved.variant_deductions) {
      lineDeductions.push({ variant_id: comboDed.variant_id, qty: comboDed.qty * qty });
    }
    for (const supDed of modResolved.supply_deductions) {
      lineDeductions.push({ supply_id: supDed.supply_id, qty: supDed.qty * qty });
    }
    allStockDeductions.push(...lineDeductions);

    if (sellerResolved.requires_manager_approval) {
      warnings.push(`O item "${item.title}" exige aprovacao gerencial devido ao desconto acima da alcada.`);
    }

    lines.push({
      line_id: item.line_id,
      product_id: item.product_id,
      variant_id: item.variant_id || null,
      title: item.title,
      item_kind: item.item_kind,
      quantity: qty,
      unit_price_source: baseResolved.source,
      resolved_unit_price_cents: baseResolved.unit_price_cents,
      table_reference_unit_price_cents: tableReferenceUnitCents,
      effective_unit_price_cents: sellerResolved.effective_unit_price_cents,
      unit_modifiers_cents: modResolved.unit_modifiers_cents,
      unit_combo_cents: comboResolved.unit_combo_cents,
      gross_line_cents: grossLineCents,
      discount_line_cents: sellerResolved.discount_cents,
      payment_adjustment_cents: paymentAdjustmentCents,
      net_line_cents: netLineCents,
      downpayment_cents: downpaymentCents,
      balance_cents: balanceCents,
      unit_cost_cents: Math.max(0, Math.round(item.unit_cost_cents || 0)),
      flex_delta_cents: sellerResolved.flex_delta_cents,
      requires_manager_approval: sellerResolved.requires_manager_approval,
      payment_policy: paymentPolicy,
      stock_deductions: lineDeductions,
    });
  }

  const subtotalCents = lines.reduce((acc, l) => acc + l.gross_line_cents, 0);
  const discountCents = lines.reduce((acc, l) => acc + l.discount_line_cents, 0);
  const paymentAdjCents = lines.reduce((acc, l) => acc + l.payment_adjustment_cents, 0);
  const safeShipping = Math.max(0, Math.round(shipping_cents));
  const totalCents = Math.max(0, subtotalCents - discountCents + paymentAdjCents + safeShipping);
  const downpaymentRequiredCents = lines.reduce((acc, l) => acc + l.downpayment_cents, 0);
  const balanceDueCents = lines.reduce((acc, l) => acc + l.balance_cents, 0);
  const flexDeltaCents = lines.reduce((acc, l) => acc + l.flex_delta_cents, 0);
  const requiresManagerApproval = lines.some((l) => l.requires_manager_approval);

  const paymentTranches = buildOrderPaymentTranches(lines);

  if (paymentTranches.length > 1) {
    warnings.push(
      `Este pedido possui ${paymentTranches.length} regras de pagamento/entrada distintas preservadas por item.`,
    );
  }

  return {
    catalog_id,
    channel_key,
    seller_member_id: seller?.member_id || null,
    price_table_id,
    lines,
    subtotal_cents: subtotalCents,
    discount_cents: discountCents,
    payment_adjustment_cents: paymentAdjCents,
    shipping_cents: safeShipping,
    total_cents: totalCents,
    downpayment_required_cents: downpaymentRequiredCents,
    balance_due_cents: balanceDueCents,
    flex_delta_cents: flexDeltaCents,
    requires_manager_approval: requiresManagerApproval,
    payment_tranches: paymentTranches,
    stock_deductions: allStockDeductions,
    warnings,
  };
}
