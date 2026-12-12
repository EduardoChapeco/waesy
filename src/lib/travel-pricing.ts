import type { TravelOfferPricing } from "@/types/corporate-travel";

export type TravelFarePricingMode = "net" | "gross" | "gross_plus_over";
export type TravelSalesChannel = "app" | "agency" | "consultant" | "whatsapp" | "corporate";
export type TravelPricingSource =
  | "api_gross"
  | "api_net"
  | "manual_gross"
  | "manual_net"
  | "captured_gross";

export type TravelDiscountFundingSource =
  | "supplier_funded"
  | "supplier_pix"
  | "agency_funded"
  | "agent_funded"
  | "shared_split";

export interface TravelDiscountEntry {
  id: string;
  label: string;
  funding_source: TravelDiscountFundingSource;
  discount_type: "fixed_cents" | "percent";
  value: number;
  computed_cents: number;
  agency_share_pct?: number;
  reason?: string;
  applied_by_name?: string;
  created_at?: string;
}

export interface TravelCommercialPolicyConfig {
  consultant_max_discount_pct: number;
  manager_max_discount_pct: number;
  min_agency_margin_pct: number;
  min_agency_margin_cents: number;
  require_discount_reason: boolean;
  allow_pix_supplier_subsidy_without_approval: boolean;
}

export const DEFAULT_TRAVEL_COMMERCIAL_POLICY: TravelCommercialPolicyConfig = {
  consultant_max_discount_pct: 3,
  manager_max_discount_pct: 8,
  min_agency_margin_pct: 5,
  min_agency_margin_cents: 10000,
  require_discount_reason: true,
  allow_pix_supplier_subsidy_without_approval: true,
};

export type CommercialPolicyStatus =
  | "within_policy"
  | "requires_manager_approval"
  | "blocked_below_floor";

export interface CommercialPolicyEvaluation {
  status: CommercialPolicyStatus;
  total_discount_cents: number;
  total_discount_pct: number;
  agency_absorbed_discount_cents: number;
  agent_absorbed_discount_cents: number;
  supplier_absorbed_discount_cents: number;
  net_agency_margin_cents: number;
  net_agency_margin_pct: number;
  violations: string[];
  requires_approval: boolean;
}

export type OverDilutionTarget =
  | "proportional"
  | "flights"
  | "hotels"
  | "ground"
  | "package_total";

export interface ProposalInternalPricingBreakdown {
  pricing_source: TravelPricingSource;
  fare_pricing_mode: TravelFarePricingMode;
  operator_table_price_cents: number;
  supplier_net_cents: number;
  base_net_before_taxes_cents?: number;
  taxes_and_fees_cents: number;
  embedded_commission_pct: number;
  embedded_commission_cents: number;
  agency_markup_over_pct: number;
  agency_markup_over_cents: number;
  agency_service_fee_cents: number;
  over_dilution_target?: OverDilutionTarget;
  show_itemized_prices_to_client?: boolean;
  discounts: TravelDiscountEntry[];
  total_discount_cents: number;
  supplier_funded_discount_cents: number;
  agency_funded_discount_cents: number;
  agent_funded_discount_cents: number;
  final_selling_price_cents: number;
  net_agency_margin_cents: number;
  net_agency_margin_pct: number;
  policy_status: CommercialPolicyStatus;
  policy_violations: string[];
  approved_by_manager_id?: string | null;
  approved_by_manager_name?: string | null;
  approved_at?: string | null;
}

export interface SupplierChannelMarkupPolicy {
  app_markup_percent?: number | null;
  agency_markup_percent?: number | null;
  corporate_markup_percent?: number | null;
  fare_pricing_mode?: TravelFarePricingMode | null;
  over_markup_percent?: number | null;
  commission_rate?: number | null;
}

export interface NormalizedPricingParams {
  netAmountCents: number;
  taxAmountCents?: number;
  supplierFeeCents?: number;
  agencyMarkupPercent?: number;
  agencyFixedFeeCents?: number;
  farePricingMode?: TravelFarePricingMode;
  embeddedCommissionPct?: number;
  embeddedCommissionCents?: number;
  pricingSource?: TravelPricingSource;
  currency?: string;
}

export interface ApiOfferPricingDetectionInput {
  grossTotalCents?: number | null;
  supplierNetCents?: number | null;
  taxesCents?: number | null;
  commissionPercent?: number | null;
  agencyCommissionCents?: number | null;
  supplierPolicy?: SupplierChannelMarkupPolicy | null;
  channel: TravelSalesChannel;
  fallbackMarkupPercent?: number;
}

export interface ApiOfferPricingDetectionResult {
  pricingSource: TravelPricingSource;
  farePricingMode: TravelFarePricingMode;
  netAmountCents: number;
  embeddedCommissionPct: number;
  embeddedCommissionCents: number;
  effectiveMarkupPercent: number;
  isCommissionEmbeddedInApi: boolean;
}

/**
 * Detecta automaticamente se uma oferta vinda de API externa já veio em tarifa
 * comissionada (`gross`) ou líquida (`net`), evitando duplo markup sobre tarifas
 * que já carregam comissão da operadora e preservando o markup por canal quando `net`.
 */
export function detectApiOfferPricingMode(
  input: ApiOfferPricingDetectionInput,
): ApiOfferPricingDetectionResult {
  const taxes = Math.max(0, Math.round(input.taxesCents || 0));
  const gross = Math.max(0, Math.round(input.grossTotalCents || 0));
  const supplierNet = Math.max(0, Math.round(input.supplierNetCents || 0));
  const apiCommPct = Number(input.commissionPercent || 0);
  const apiCommCents = Math.max(0, Math.round(input.agencyCommissionCents || 0));

  const supplierMode = input.supplierPolicy?.fare_pricing_mode;
  const hasExplicitApiCommission =
    (Number.isFinite(apiCommPct) && apiCommPct > 0) ||
    apiCommCents > 0 ||
    (supplierNet > 0 && gross > supplierNet + taxes);

  if (hasExplicitApiCommission) {
    const commissionableGross = Math.max(0, gross - taxes);
    const derivedCommCents =
      apiCommCents > 0
        ? apiCommCents
        : supplierNet > 0 && commissionableGross > supplierNet
          ? commissionableGross - supplierNet
          : Math.round((commissionableGross * Math.max(0, apiCommPct)) / 100);
    const derivedNetCents =
      supplierNet > 0 ? supplierNet : Math.max(0, commissionableGross - derivedCommCents);
    const derivedCommPct =
      Number.isFinite(apiCommPct) && apiCommPct > 0
        ? apiCommPct
        : commissionableGross > 0
          ? Math.round((derivedCommCents / commissionableGross) * 10000) / 100
          : 0;

    const effectiveMode: TravelFarePricingMode =
      supplierMode === "gross_plus_over" ? "gross_plus_over" : "gross";
    const resolvedMarkup = resolveSupplierChannelMarkup({
      channel: input.channel,
      supplier: {
        ...input.supplierPolicy,
        fare_pricing_mode: effectiveMode,
      },
      fallbackPercent: input.fallbackMarkupPercent,
    });

    return {
      pricingSource: "api_gross",
      farePricingMode: effectiveMode,
      netAmountCents:
        effectiveMode === "gross_plus_over" ? commissionableGross : Math.max(0, commissionableGross),
      embeddedCommissionPct: derivedCommPct,
      embeddedCommissionCents: derivedCommCents,
      effectiveMarkupPercent: resolvedMarkup.effectiveMarkupPercent,
      isCommissionEmbeddedInApi: true,
    };
  }

  const resolved = resolveSupplierChannelMarkup({
    channel: input.channel,
    supplier: input.supplierPolicy,
    fallbackPercent: input.fallbackMarkupPercent,
  });

  const baseForMode = supplierNet > 0 ? supplierNet : Math.max(0, gross - taxes);
  const supplierCommPct = Number(input.supplierPolicy?.commission_rate || 0);
  const embeddedCommCents =
    resolved.farePricingMode !== "net" && supplierCommPct > 0
      ? Math.round((baseForMode * supplierCommPct) / 100)
      : 0;

  return {
    pricingSource: resolved.farePricingMode === "net" ? "api_net" : "api_gross",
    farePricingMode: resolved.farePricingMode,
    netAmountCents: baseForMode,
    embeddedCommissionPct: resolved.farePricingMode !== "net" ? supplierCommPct : 0,
    embeddedCommissionCents: embeddedCommCents,
    effectiveMarkupPercent: resolved.effectiveMarkupPercent,
    isCommissionEmbeddedInApi: resolved.farePricingMode !== "net",
  };
}

/**
 * Resolve o percentual efetivo de markup comercial a partir do cadastro de
 * Fornecedores (`travel_suppliers`) conforme canal de venda e regime da tarifa.
 * - `net`: aplica markup por canal sobre o custo líquido.
 * - `gross`: comissão já embutida no bruto da operadora (markup adicional = 0%).
 * - `gross_plus_over`: preserva comissão embutida e permite somar Over (%) configurado.
 */
export function resolveSupplierChannelMarkup(params: {
  channel: TravelSalesChannel;
  supplier?: SupplierChannelMarkupPolicy | null;
  fallbackPercent?: number;
}): { effectiveMarkupPercent: number; farePricingMode: TravelFarePricingMode } {
  const rawMode = params.supplier?.fare_pricing_mode;
  const mode: TravelFarePricingMode =
    rawMode === "gross" || rawMode === "gross_plus_over" ? rawMode : "net";

  if (mode === "gross") {
    return { effectiveMarkupPercent: 0, farePricingMode: "gross" };
  }

  if (mode === "gross_plus_over") {
    const overCandidate = params.supplier?.over_markup_percent;
    const overPct =
      typeof overCandidate === "number" &&
      Number.isFinite(overCandidate) &&
      overCandidate >= 0 &&
      overCandidate <= 100
        ? overCandidate
        : 0;
    return { effectiveMarkupPercent: overPct, farePricingMode: "gross_plus_over" };
  }

  const fallback =
    typeof params.fallbackPercent === "number" &&
    Number.isFinite(params.fallbackPercent) &&
    params.fallbackPercent >= 0
      ? params.fallbackPercent
      : 10;

  let candidate: number | null | undefined;
  if (params.channel === "app") {
    candidate = params.supplier?.app_markup_percent;
  } else if (params.channel === "corporate") {
    candidate = params.supplier?.corporate_markup_percent;
  } else {
    candidate = params.supplier?.agency_markup_percent;
  }

  const resolved =
    typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0 && candidate <= 100
      ? candidate
      : fallback;

  return { effectiveMarkupPercent: resolved, farePricingMode: "net" };
}

/**
 * Normaliza o preço final sem dependência de provider, banco ou runtime server.
 * NET + TAXES + SUPPLIER FEE + AGENCY MARKUP + SERVICE FEE = SELLING TOTAL
 * (Em modo `gross`, a margem da agência já está embutida na tarifa bruta.)
 */
export function calculateNormalizedPricing(params: NormalizedPricingParams): TravelOfferPricing {
  const net = Math.max(0, params.netAmountCents);
  const taxes = Math.max(0, params.taxAmountCents ?? 0);
  const supplierFee = Math.max(0, params.supplierFeeCents ?? 0);

  const mode: TravelFarePricingMode = params.farePricingMode || "net";
  const isPureGross = mode === "gross";
  const defaultMarkup = mode === "gross_plus_over" ? 0 : 10;
  const markupPct = isPureGross ? 0 : Math.max(0, params.agencyMarkupPercent ?? defaultMarkup);
  const markupAmount = Math.round((net * markupPct) / 100);
  const serviceFee = Math.max(0, params.agencyFixedFeeCents ?? 0);

  return {
    net_amount_cents: net,
    tax_amount_cents: taxes,
    supplier_fee_cents: supplierFee,
    agency_markup_cents: markupAmount,
    service_fee_cents: serviceFee,
    selling_total_cents: net + taxes + supplierFee + markupAmount + serviceFee,
    currency: params.currency || "BRL",
    fare_pricing_mode: mode,
    ...(params.embeddedCommissionCents !== undefined
      ? { embedded_commission_cents: Math.max(0, Math.round(params.embeddedCommissionCents)) }
      : {}),
    ...(params.embeddedCommissionPct !== undefined
      ? { embedded_commission_pct: Math.max(0, Number(params.embeddedCommissionPct)) }
      : {}),
    ...(params.pricingSource ? { pricing_source: params.pricingSource } : {}),
  };
}

/**
 * Resolve quanto cada desconto reduz o preço do cliente e quem absorve financeiramente.
 */
export function summarizeTravelDiscounts(
  discounts: TravelDiscountEntry[],
  referenceGrossCents: number,
): {
  entries: TravelDiscountEntry[];
  totalDiscountCents: number;
  supplierFundedCents: number;
  agencyFundedCents: number;
  agentFundedCents: number;
} {
  const ref = Math.max(0, Math.round(referenceGrossCents || 0));
  let totalDiscountCents = 0;
  let supplierFundedCents = 0;
  let agencyFundedCents = 0;
  let agentFundedCents = 0;

  const entries = (discounts || []).map((d) => {
    const rawComputed =
      d.discount_type === "percent"
        ? Math.round((ref * Math.max(0, Math.min(100, Number(d.value) || 0))) / 100)
        : Math.max(0, Math.round(Number(d.value) || 0));
    const computed = Math.max(0, rawComputed);
    totalDiscountCents += computed;

    if (d.funding_source === "supplier_funded" || d.funding_source === "supplier_pix") {
      supplierFundedCents += computed;
    } else if (d.funding_source === "agent_funded") {
      agentFundedCents += computed;
    } else if (d.funding_source === "shared_split") {
      const agencyPct = Math.max(0, Math.min(100, Number(d.agency_share_pct ?? 50))) / 100;
      const agPart = Math.round(computed * agencyPct);
      agencyFundedCents += agPart;
      agentFundedCents += Math.max(0, computed - agPart);
    } else {
      agencyFundedCents += computed;
    }

    return {
      ...d,
      computed_cents: computed,
    };
  });

  return {
    entries,
    totalDiscountCents,
    supplierFundedCents,
    agencyFundedCents,
    agentFundedCents,
  };
}

/**
 * Avalia conformidade de uma proposta/venda contra a política comercial da agência.
 */
export function evaluateCommercialPolicy(params: {
  grossBeforeDiscountsCents: number;
  grossAgencyMarginBeforeDiscountsCents: number;
  discounts: TravelDiscountEntry[];
  policy?: Partial<TravelCommercialPolicyConfig> | null;
  actorRole?: "consultant" | "manager" | "owner";
}): CommercialPolicyEvaluation {
  const policy: TravelCommercialPolicyConfig = {
    ...DEFAULT_TRAVEL_COMMERCIAL_POLICY,
    ...(params.policy || {}),
  };
  const gross = Math.max(0, Math.round(params.grossBeforeDiscountsCents || 0));
  const summary = summarizeTravelDiscounts(params.discounts, gross);

  const nonSubsidizedDiscounts = summary.entries.filter(
    (d) =>
      !(
        policy.allow_pix_supplier_subsidy_without_approval &&
        (d.funding_source === "supplier_pix" || d.funding_source === "supplier_funded")
      ),
  );
  const controlledDiscountCents = nonSubsidizedDiscounts.reduce((acc, d) => acc + d.computed_cents, 0);
  const controlledDiscountPct =
    gross > 0 ? Math.round((controlledDiscountCents / gross) * 10000) / 100 : 0;
  const totalDiscountPct =
    gross > 0 ? Math.round((summary.totalDiscountCents / gross) * 10000) / 100 : 0;

  const netAgencyMarginCents =
    Math.round(params.grossAgencyMarginBeforeDiscountsCents || 0) - summary.agencyFundedCents;
  const sellingAfterDiscounts = Math.max(0, gross - summary.totalDiscountCents);
  const netAgencyMarginPct =
    sellingAfterDiscounts > 0
      ? Math.round((netAgencyMarginCents / sellingAfterDiscounts) * 10000) / 100
      : 0;

  const violations: string[] = [];
  let status: CommercialPolicyStatus = "within_policy";

  if (policy.require_discount_reason) {
    const missingReason = nonSubsidizedDiscounts.some(
      (d) => d.computed_cents > 0 && !String(d.reason || "").trim(),
    );
    if (missingReason) {
      violations.push("Informe o motivo comercial para o desconto aplicado.");
      status = "requires_manager_approval";
    }
  }

  if (
    controlledDiscountCents > 0 &&
    (netAgencyMarginCents < policy.min_agency_margin_cents ||
      netAgencyMarginPct < policy.min_agency_margin_pct)
  ) {
    violations.push(
      `Margem líquida (${netAgencyMarginPct.toFixed(1)}%) abaixo do piso mínimo da agência (${policy.min_agency_margin_pct}%).`,
    );
    status = "blocked_below_floor";
  } else if (controlledDiscountPct > policy.manager_max_discount_pct) {
    violations.push(
      `Desconto controlado (${controlledDiscountPct.toFixed(1)}%) excede o teto gerencial (${policy.manager_max_discount_pct}%).`,
    );
    status = "blocked_below_floor";
  } else if (
    controlledDiscountPct > policy.consultant_max_discount_pct &&
    params.actorRole !== "manager" &&
    params.actorRole !== "owner"
  ) {
    violations.push(
      `Desconto (${controlledDiscountPct.toFixed(1)}%) excede alçada do consultor (${policy.consultant_max_discount_pct}%).`,
    );
    if (status === "within_policy") status = "requires_manager_approval";
  }

  return {
    status,
    total_discount_cents: summary.totalDiscountCents,
    total_discount_pct: totalDiscountPct,
    agency_absorbed_discount_cents: summary.agencyFundedCents,
    agent_absorbed_discount_cents: summary.agentFundedCents,
    supplier_absorbed_discount_cents: summary.supplierFundedCents,
    net_agency_margin_cents: netAgencyMarginCents,
    net_agency_margin_pct: netAgencyMarginPct,
    violations,
    requires_approval: status !== "within_policy",
  };
}

/**
 * Calcula a decomposição financeira completa e editável de uma proposta interna.
 */
export function calculateInternalProposalPricing(params: {
  pricingSource: TravelPricingSource;
  farePricingMode: TravelFarePricingMode;
  operatorTablePriceCents: number;
  supplierNetCents: number;
  taxesAndFeesCents: number;
  embeddedCommissionPct: number;
  agencyMarkupOverPct: number;
  agencyServiceFeeCents: number;
  discounts: TravelDiscountEntry[];
  overDilutionTarget?: OverDilutionTarget;
  showItemizedPricesToClient?: boolean;
  policy?: Partial<TravelCommercialPolicyConfig> | null;
  actorRole?: "consultant" | "manager" | "owner";
  approvedByManagerId?: string | null;
  approvedByManagerName?: string | null;
  approvedAt?: string | null;
}): ProposalInternalPricingBreakdown {
  const taxes = Math.max(0, Math.round(params.taxesAndFeesCents || 0));
  const tablePrice = Math.max(0, Math.round(params.operatorTablePriceCents || 0));
  const supplierNet = Math.max(0, Math.round(params.supplierNetCents || 0));
  const commPct = Math.max(0, Math.min(100, Number(params.embeddedCommissionPct || 0)));
  const overPct = Math.max(0, Math.min(100, Number(params.agencyMarkupOverPct || 0)));
  const serviceFee = Math.max(0, Math.round(params.agencyServiceFeeCents || 0));

  const isGrossBased = params.farePricingMode === "gross" || params.farePricingMode === "gross_plus_over";
  const tableBeforeTaxes = Math.max(0, tablePrice - taxes);

  const effectiveNetCents = (() => {
    if (supplierNet > 0) return supplierNet;
    if (tableBeforeTaxes > 0) {
      const derivedComm =
        commPct > 0 ? Math.round((tableBeforeTaxes * commPct) / 100) : 0;
      return Math.max(0, tableBeforeTaxes - derivedComm);
    }
    return 0;
  })();

  const commissionableBase = isGrossBased ? tableBeforeTaxes : effectiveNetCents;

  const embeddedCommissionCents = isGrossBased
    ? tablePrice > 0 && supplierNet > 0 && tableBeforeTaxes > supplierNet
      ? Math.max(0, tableBeforeTaxes - supplierNet)
      : Math.round((commissionableBase * commPct) / 100)
    : 0;

  const overCents =
    params.farePricingMode === "gross"
      ? 0
      : Math.round((commissionableBase * overPct) / 100);

  const grossBeforeDiscountsCents = isGrossBased
    ? (tablePrice > 0 ? tablePrice : effectiveNetCents + embeddedCommissionCents + taxes) + overCents + serviceFee
    : effectiveNetCents + taxes + overCents + serviceFee;

  const grossAgencyMarginCents = embeddedCommissionCents + overCents + serviceFee;
  const summary = summarizeTravelDiscounts(params.discounts, grossBeforeDiscountsCents);
  const finalSellingPriceCents = Math.max(0, grossBeforeDiscountsCents - summary.totalDiscountCents);

  const evaluation = evaluateCommercialPolicy({
    grossBeforeDiscountsCents,
    grossAgencyMarginBeforeDiscountsCents: grossAgencyMarginCents,
    discounts: summary.entries,
    policy: params.policy,
    actorRole: params.actorRole,
  });

  return {
    pricing_source: params.pricingSource,
    fare_pricing_mode: params.farePricingMode,
    operator_table_price_cents:
      tablePrice > 0 ? tablePrice : grossBeforeDiscountsCents,
    supplier_net_cents: effectiveNetCents,
    base_net_before_taxes_cents: effectiveNetCents,
    taxes_and_fees_cents: taxes,
    embedded_commission_pct: isGrossBased ? commPct : 0,
    embedded_commission_cents: embeddedCommissionCents,
    agency_markup_over_pct: params.farePricingMode === "gross" ? 0 : overPct,
    agency_markup_over_cents: overCents,
    agency_service_fee_cents: serviceFee,
    over_dilution_target: params.overDilutionTarget ?? "proportional",
    show_itemized_prices_to_client: Boolean(params.showItemizedPricesToClient),
    discounts: summary.entries,
    total_discount_cents: summary.totalDiscountCents,
    supplier_funded_discount_cents: summary.supplierFundedCents,
    agency_funded_discount_cents: summary.agencyFundedCents,
    agent_funded_discount_cents: summary.agentFundedCents,
    final_selling_price_cents: finalSellingPriceCents,
    net_agency_margin_cents: evaluation.net_agency_margin_cents,
    net_agency_margin_pct: evaluation.net_agency_margin_pct,
    policy_status: evaluation.status,
    policy_violations: evaluation.violations,
    approved_by_manager_id: params.approvedByManagerId ?? null,
    approved_by_manager_name: params.approvedByManagerName ?? null,
    approved_at: params.approvedAt ?? null,
  };
}

/**
 * Converte com segurança o regime tarifário (`net` ↔ `gross` ↔ `gross_plus_over`)
 * preservando a base líquida antes das taxas e evitando colapso de preço.
 */
export function convertInternalPricingMode(params: {
  current: ProposalInternalPricingBreakdown;
  nextMode: TravelFarePricingMode;
  nextSource?: TravelPricingSource;
  policy?: Partial<TravelCommercialPolicyConfig> | null;
  actorRole?: "consultant" | "manager" | "owner";
}): ProposalInternalPricingBreakdown {
  const { current, nextMode } = params;
  const taxes = Math.max(0, current.taxes_and_fees_cents || 0);
  const resolvedSource: TravelPricingSource =
    params.nextSource ??
    (nextMode === "net"
      ? current.pricing_source === "api_gross" || current.pricing_source === "api_net"
        ? "api_net"
        : "manual_net"
      : current.pricing_source === "api_net" || current.pricing_source === "api_gross"
        ? "api_gross"
        : "manual_gross");

  let nextNet = current.supplier_net_cents;
  let nextTable = current.operator_table_price_cents;
  let nextCommPct = current.embedded_commission_pct;
  let nextOverPct = current.agency_markup_over_pct;

  if (nextMode === "net") {
    const tableBeforeTaxes = Math.max(0, current.operator_table_price_cents - taxes);
    if (nextNet <= 0 && tableBeforeTaxes > 0) {
      const derivedComm =
        current.embedded_commission_cents > 0
          ? current.embedded_commission_cents
          : Math.round((tableBeforeTaxes * current.embedded_commission_pct) / 100);
      nextNet = Math.max(0, tableBeforeTaxes - derivedComm);
    }
    if (nextOverPct === 0 && nextNet > 0 && tableBeforeTaxes > nextNet) {
      nextOverPct = Math.round(((tableBeforeTaxes - nextNet) / nextNet) * 10000) / 100;
    }
    nextCommPct = 0;
  } else {
    if (nextTable <= taxes && nextNet > 0) {
      const targetBeforeTaxes =
        nextCommPct > 0 && nextCommPct < 100
          ? Math.round(nextNet / (1 - nextCommPct / 100))
          : nextNet;
      nextTable = targetBeforeTaxes + taxes;
    }
    if (nextMode === "gross") {
      nextOverPct = 0;
    }
  }

  return calculateInternalProposalPricing({
    pricingSource: resolvedSource,
    farePricingMode: nextMode,
    operatorTablePriceCents: nextTable,
    supplierNetCents: nextNet,
    taxesAndFeesCents: taxes,
    embeddedCommissionPct: nextCommPct,
    agencyMarkupOverPct: nextOverPct,
    agencyServiceFeeCents: current.agency_service_fee_cents,
    discounts: current.discounts || [],
    overDilutionTarget: current.over_dilution_target ?? "proportional",
    showItemizedPricesToClient: current.show_itemized_prices_to_client ?? false,
    policy: params.policy,
    actorRole: params.actorRole,
    approvedByManagerId: current.approved_by_manager_id,
    approvedByManagerName: current.approved_by_manager_name,
    approvedAt: current.approved_at,
  });
}

export interface DilutedClientItemBreakdown {
  flights_cents: number;
  hotels_cents: number;
  ground_cents: number;
  taxes_cents: number;
  total_client_cents: number;
  show_itemized_prices: boolean;
}

/**
 * Dilui Over/Markup, RAV e Descontos nos itens visíveis ao cliente sem jamais expor
 * termos internos (markup, over, net, comissão ou fonte do desconto).
 */
export function distributeOverAndDiscountsToItems(params: {
  flightsCents: number;
  hotelsCents: number;
  groundCents: number;
  taxesCents: number;
  overCents: number;
  serviceFeeCents: number;
  totalDiscountCents: number;
  target?: OverDilutionTarget;
  showItemizedPrices?: boolean;
}): DilutedClientItemBreakdown {
  const flights = Math.max(0, Math.round(params.flightsCents || 0));
  const hotels = Math.max(0, Math.round(params.hotelsCents || 0));
  const ground = Math.max(0, Math.round(params.groundCents || 0));
  const taxes = Math.max(0, Math.round(params.taxesCents || 0));
  const adjustment =
    Math.round(params.overCents || 0) +
    Math.round(params.serviceFeeCents || 0) -
    Math.round(params.totalDiscountCents || 0);
  const target: OverDilutionTarget = params.target ?? "proportional";
  const showItemized = Boolean(params.showItemizedPrices) && target !== "package_total";

  const baseSum = flights + hotels + ground;
  const totalClientCents = Math.max(0, baseSum + taxes + adjustment);

  if (target === "flights" && flights > 0) {
    const nextFlights = Math.max(0, flights + adjustment);
    return {
      flights_cents: nextFlights,
      hotels_cents: hotels,
      ground_cents: ground,
      taxes_cents: taxes,
      total_client_cents: nextFlights + hotels + ground + taxes,
      show_itemized_prices: showItemized,
    };
  }
  if (target === "hotels" && hotels > 0) {
    const nextHotels = Math.max(0, hotels + adjustment);
    return {
      flights_cents: flights,
      hotels_cents: nextHotels,
      ground_cents: ground,
      taxes_cents: taxes,
      total_client_cents: flights + nextHotels + ground + taxes,
      show_itemized_prices: showItemized,
    };
  }
  if (target === "ground" && ground > 0) {
    const nextGround = Math.max(0, ground + adjustment);
    return {
      flights_cents: flights,
      hotels_cents: hotels,
      ground_cents: nextGround,
      taxes_cents: taxes,
      total_client_cents: flights + hotels + nextGround + taxes,
      show_itemized_prices: showItemized,
    };
  }

  if (baseSum <= 0) {
    return {
      flights_cents: 0,
      hotels_cents: 0,
      ground_cents: Math.max(0, adjustment),
      taxes_cents: taxes,
      total_client_cents: totalClientCents,
      show_itemized_prices: showItemized,
    };
  }

  const nextFlights = Math.max(0, Math.round((flights / baseSum) * (baseSum + adjustment)));
  const nextHotels = Math.max(0, Math.round((hotels / baseSum) * (baseSum + adjustment)));
  const nextGround = Math.max(0, totalClientCents - taxes - nextFlights - nextHotels);

  return {
    flights_cents: nextFlights,
    hotels_cents: nextHotels,
    ground_cents: nextGround,
    taxes_cents: taxes,
    total_client_cents: nextFlights + nextHotels + nextGround + taxes,
    show_itemized_prices: showItemized,
  };
}
