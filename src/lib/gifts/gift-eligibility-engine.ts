/**
 * Engine pura e determinística (Zero-Trust Server-Side) para avaliação de campanhas
 * de brindes por faixa de valor, produto/categoria, estoque disponível e custo DRE.
 * Todos os cálculos monetários operam exclusivamente em centavos inteiros.
 */

export type GiftSelectionMode = "auto" | "choose_one" | "choose_n";
export type GiftValueBasis = "net" | "gross";

export interface GiftCatalogItemInput {
  id: string;
  sku: string;
  name: string;
  variant_label?: string | null;
  image_url?: string | null;
  unit_cost_cents: number;
  stock_available: number;
  stock_reserved: number;
  is_active: boolean;
}

export interface GiftTierItemInput {
  id: string;
  tier_id: string;
  gift_item_id: string;
  quantity: number;
  is_default: boolean;
  cost_override_cents?: number | null;
  gift_item: GiftCatalogItemInput;
}

export interface GiftCampaignTierInput {
  id: string;
  campaign_id: string;
  label: string;
  min_amount_cents: number;
  max_amount_cents: number | null;
  selection_mode: GiftSelectionMode;
  max_choices: number;
  allowed_product_ids?: string[];
  allowed_categories?: string[];
  priority?: number;
  items: GiftTierItemInput[];
}

export interface GiftCampaignInput {
  id: string;
  store_id: string;
  name: string;
  is_active: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  value_basis: GiftValueBasis;
  stackable: boolean;
  budget_cap_cents?: number | null;
  spent_cost_cents: number;
  tiers: GiftCampaignTierInput[];
}

export interface GiftEvaluationContext {
  grossAmountCents: number;
  netAmountCents: number;
  productIds?: string[];
  categories?: string[];
  now?: Date;
}

export interface EligibleGiftOption {
  tier_item_id: string;
  gift_item_id: string;
  sku: string;
  name: string;
  variant_label: string | null;
  image_url: string | null;
  quantity: number;
  is_default: boolean;
  effective_unit_cost_cents: number;
  available_to_promise: number;
  in_stock: boolean;
}

export interface EvaluatedGiftTier {
  campaign_id: string;
  campaign_name: string;
  tier_id: string;
  tier_label: string;
  selection_mode: GiftSelectionMode;
  max_choices: number;
  requires_customer_choice: boolean;
  options: EligibleGiftOption[];
  auto_granted_items: EligibleGiftOption[];
  min_amount_cents: number;
  max_amount_cents: number | null;
}

export interface GiftProgressHint {
  campaign_id: string;
  campaign_name: string;
  next_tier_label: string;
  missing_cents: number;
  min_amount_cents: number;
  progress_percent: number;
}

export interface GiftEvaluationResult {
  eligible_tiers: EvaluatedGiftTier[];
  next_tier_hint: GiftProgressHint | null;
  evaluated_amount_cents: number;
  has_stock_shortage: boolean;
}

export function isGiftCampaignActiveAt(
  campaign: Pick<GiftCampaignInput, "is_active" | "starts_at" | "ends_at" | "budget_cap_cents" | "spent_cost_cents">,
  now: Date = new Date(),
): boolean {
  if (!campaign.is_active) return false;
  const nowMs = now.getTime();
  if (campaign.starts_at) {
    const startMs = new Date(campaign.starts_at).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (campaign.ends_at) {
    const endMs = new Date(campaign.ends_at).getTime();
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  if (
    typeof campaign.budget_cap_cents === "number" &&
    campaign.budget_cap_cents >= 0 &&
    campaign.spent_cost_cents >= campaign.budget_cap_cents
  ) {
    return false;
  }
  return true;
}

function tierMatchesScope(tier: GiftCampaignTierInput, ctx: GiftEvaluationContext): boolean {
  const allowedProducts = (tier.allowed_product_ids || []).filter(Boolean);
  const allowedCats = (tier.allowed_categories || []).filter(Boolean);
  if (allowedProducts.length === 0 && allowedCats.length === 0) return true;

  const ctxProducts = new Set((ctx.productIds || []).filter(Boolean));
  const ctxCats = new Set((ctx.categories || []).filter(Boolean));
  const productMatch = allowedProducts.length > 0 && allowedProducts.some((p) => ctxProducts.has(p));
  const catMatch = allowedCats.length > 0 && allowedCats.some((c) => ctxCats.has(c));
  return productMatch || catMatch;
}

function toEligibleOption(ti: GiftTierItemInput): EligibleGiftOption {
  const atp = Math.max(0, Math.floor(ti.gift_item.stock_available) - Math.floor(ti.gift_item.stock_reserved));
  const unitCost = Math.max(
    0,
    Math.round(
      typeof ti.cost_override_cents === "number" ? ti.cost_override_cents : ti.gift_item.unit_cost_cents,
    ),
  );
  return {
    tier_item_id: ti.id,
    gift_item_id: ti.gift_item_id,
    sku: ti.gift_item.sku,
    name: ti.gift_item.name,
    variant_label: ti.gift_item.variant_label ?? null,
    image_url: ti.gift_item.image_url ?? null,
    quantity: Math.max(1, Math.floor(ti.quantity)),
    is_default: Boolean(ti.is_default),
    effective_unit_cost_cents: unitCost,
    available_to_promise: atp,
    in_stock: Boolean(ti.gift_item.is_active && atp >= Math.max(1, Math.floor(ti.quantity))),
  };
}

/**
 * Avalia todas as campanhas ativas contra o valor REAL carregado pelo servidor.
 * Nunca confia em tier_id ou valores vindos do cliente.
 */
export function evaluateGiftCampaigns(
  campaigns: GiftCampaignInput[],
  ctx: GiftEvaluationContext,
): GiftEvaluationResult {
  const now = ctx.now ?? new Date();
  const safeGross = Math.max(0, Math.round(Number(ctx.grossAmountCents) || 0));
  const safeNet = Math.max(0, Math.round(Number(ctx.netAmountCents) || 0));

  const eligible: EvaluatedGiftTier[] = [];
  let nextHint: GiftProgressHint | null = null;
  let hasStockShortage = false;

  for (const campaign of campaigns) {
    if (!isGiftCampaignActiveAt(campaign, now)) continue;
    const baseAmount = campaign.value_basis === "gross" ? safeGross : safeNet;

    const sortedTiers = [...(campaign.tiers || [])].sort(
      (a, b) => (b.min_amount_cents - a.min_amount_cents) || ((b.priority ?? 0) - (a.priority ?? 0)),
    );

    const matchedTiers: GiftCampaignTierInput[] = [];
    for (const tier of sortedTiers) {
      if (!tierMatchesScope(tier, ctx)) continue;
      const meetsMin = baseAmount >= tier.min_amount_cents;
      const meetsMax = tier.max_amount_cents === null || baseAmount <= tier.max_amount_cents;
      if (meetsMin && meetsMax) {
        matchedTiers.push(tier);
        if (!campaign.stackable) break;
      }
    }

    for (const tier of matchedTiers) {
      const options = (tier.items || []).map(toEligibleOption);
      const inStockOptions = options.filter((o) => o.in_stock);
      if (options.length > 0 && inStockOptions.length === 0) {
        hasStockShortage = true;
      }

      const requiresChoice = tier.selection_mode !== "auto" && inStockOptions.length > 1;
      const autoGranted =
        tier.selection_mode === "auto"
          ? inStockOptions
          : inStockOptions.length === 1
            ? inStockOptions
            : [];

      eligible.push({
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        tier_id: tier.id,
        tier_label: tier.label,
        selection_mode: tier.selection_mode,
        max_choices: tier.selection_mode === "choose_one" ? 1 : Math.max(1, tier.max_choices),
        requires_customer_choice: requiresChoice,
        options,
        auto_granted_items: autoGranted,
        min_amount_cents: tier.min_amount_cents,
        max_amount_cents: tier.max_amount_cents,
      });
    }

    // Calcula dica de próxima faixa ("Faltam R$ X para desbloquear...")
    const upcoming = sortedTiers
      .filter((t) => tierMatchesScope(t, ctx) && t.min_amount_cents > baseAmount)
      .sort((a, b) => a.min_amount_cents - b.min_amount_cents)[0];

    if (upcoming) {
      const missing = upcoming.min_amount_cents - baseAmount;
      const progress =
        upcoming.min_amount_cents > 0
          ? Math.min(99, Math.max(0, Math.round((baseAmount / upcoming.min_amount_cents) * 100)))
          : 0;
      if (!nextHint || missing < nextHint.missing_cents) {
        nextHint = {
          campaign_id: campaign.id,
          campaign_name: campaign.name,
          next_tier_label: upcoming.label,
          missing_cents: missing,
          min_amount_cents: upcoming.min_amount_cents,
          progress_percent: progress,
        };
      }
    }
  }

  return {
    eligible_tiers: eligible,
    next_tier_hint: nextHint,
    evaluated_amount_cents: safeNet,
    has_stock_shortage: hasStockShortage,
  };
}

/**
 * Valida server-side a escolha enviada pelo cliente ou vendedor para uma faixa.
 * Impede: roubo de brinde de outra faixa, escolha duplicada, quantidade acima de max_choices,
 * ou seleção de item sem estoque disponível.
 */
export function validateGiftSelectionForTier(
  tier: EvaluatedGiftTier,
  selectedGiftItemIds: string[],
): { ok: true; selected: EligibleGiftOption[] } | { ok: false; error: string } {
  const uniqueIds = Array.from(new Set(selectedGiftItemIds.map((id) => String(id).trim()).filter(Boolean)));

  if (uniqueIds.length === 0) {
    return { ok: false, error: "Selecione pelo menos um brinde permitido nesta faixa." };
  }

  if (tier.selection_mode === "auto") {
    const allowedIds = new Set(tier.auto_granted_items.map((o) => o.gift_item_id));
    if (uniqueIds.some((id) => !allowedIds.has(id))) {
      return { ok: false, error: "Brinde não pertence à faixa automática concedida." };
    }
    return {
      ok: true,
      selected: tier.auto_granted_items.filter((o) => uniqueIds.includes(o.gift_item_id)),
    };
  }

  const maxAllowed = tier.selection_mode === "choose_one" ? 1 : Math.max(1, tier.max_choices);
  if (uniqueIds.length > maxAllowed) {
    return { ok: false, error: `Esta faixa permite escolher no máximo ${maxAllowed} opção(ões).` };
  }

  const byId = new Map(tier.options.map((o) => [o.gift_item_id, o]));
  const chosen: EligibleGiftOption[] = [];
  for (const id of uniqueIds) {
    const opt = byId.get(id);
    if (!opt) {
      return { ok: false, error: "Brinde inválido ou pertencente a outra faixa de valor." };
    }
    if (!opt.in_stock) {
      return { ok: false, error: `Brinde "${opt.name}" está temporariamente sem estoque.` };
    }
    chosen.push(opt);
  }

  return { ok: true, selected: chosen };
}

/**
 * Calcula o custo total de aquisição (DRE / Despesa Comercial) para uma lista de alocações.
 */
export function computeGiftCampaignInvestmentCents(
  allocations: Array<{ unit_cost_snapshot_cents: number; quantity: number; shipping_cost_cents?: number; status: string }>,
): {
  committed_cost_cents: number;
  realized_dre_cost_cents: number;
  shipping_total_cents: number;
} {
  let committed = 0;
  let realized = 0;
  let shipping = 0;
  for (const a of allocations) {
    if (a.status === "cancelled") continue;
    const itemCost = Math.max(0, Math.round(a.unit_cost_snapshot_cents)) * Math.max(1, Math.floor(a.quantity));
    const shipCost = Math.max(0, Math.round(a.shipping_cost_cents || 0));
    committed += itemCost + shipCost;
    shipping += shipCost;
    if (a.status === "delivered" || a.status === "picked_up") {
      realized += itemCost + shipCost;
    }
  }
  return {
    committed_cost_cents: committed,
    realized_dre_cost_cents: realized,
    shipping_total_cents: shipping,
  };
}
