/**
 * commission-calculator.ts — Motor Puro, Determinístico e Multi-Vertical de Comissões (SSOT)
 *
 * Regras Invioláveis:
 * - Zero dependências de DOM ou servidor (100% puro, testável e compartilhável).
 * - Aritmética estritamente em integer cents (zero float drift).
 * - Zero fallbacks hardcoded (se desativado ou sem regra -> 0 centavos).
 * - Respeita cascata de switches: política da loja -> status do membro -> regra específica -> padrão da loja -> 0.
 * - Suporta splits multi-vendedor com reconciliação determinística de resto (soma exata == total).
 * - Suporta deduções da Lei do Salão Parceiro (`workspace_partner_agreements`).
 */

import type { StoreCommercialPolicy } from "@/lib/commercial/commercial-policies";

export type CommissionSourceType =
  | "order"
  | "pdv"
  | "booking"
  | "service_order"
  | "service_package"
  | "commercial_invoice"
  | "event_ticket"
  | "deal"
  | "manual_adjustment"
  | "reversal";

export interface DynamicCommissionRuleCandidate {
  id: string;
  seller_id?: string | null;
  product_id?: string | null;
  rate_percentage: number;
  status: string;
  valid_until?: string | null;
}

export interface ServiceCollaboratorSplitRule {
  employee_id?: string | null;
  commission_type: "percent" | "fixed";
  commission_value: number;
  discount_source?: "establishment" | "professional" | "split" | null;
  establishment_split_ratio?: number | null;
  calculation_base?: "gross" | "net" | null;
}

export interface PartnerAgreementDeductionConfig {
  receives_commission?: boolean | null;
  gateway_fee_bearer?: "proportional" | "store_100" | "pro_100" | "split_50" | null;
  discount_bearer?: "proportional" | "store_100" | "pro_100" | "split_50" | null;
  consumed_products_deduction?: "pro_commission" | "service_net" | "none" | null;
  admin_fee_active?: boolean | null;
  admin_fee_percentage?: number | null;
  admin_fee_base?: "gross" | "net" | null;
}

export interface CommissionCalculationInput {
  grossBaseCents: number;
  discountCents?: number;
  gatewayFeeCents?: number;
  consumedProductsCostCents?: number;
  policy: Pick<
    StoreCommercialPolicy,
    "commissions_enabled" | "seller_commission_enabled" | "default_seller_commission_pct"
  >;
  memberCommissionEnabled?: boolean | null;
  /** Taxa escopada ao tenant (`workspace_members.store_commission_rate`) */
  memberStoreCommissionRatePct?: number | null;
  /** Taxa legada do perfil (`profiles.commission_rate`), usada apenas se `store_commission_rate` for null */
  profileFallbackRatePct?: number | null;
  /** Override explícito gerencial (ex.: fatura comercial com % negociado) */
  explicitRatePctOverride?: number | null;
  /** Override explícito em valor fixo (centavos) vindo de tabela SSOT (ex.: pacotes/eventos) */
  explicitFixedAmountCentsOverride?: number | null;
  /** Regras dinâmicas ativas da loja (`dynamic_commission_rules`) */
  dynamicRules?: DynamicCommissionRuleCandidate[];
  sellerId?: string | null;
  productIds?: string[];
  /** Regra de split de serviço (`service_collaborator_splits`) */
  serviceSplitRule?: ServiceCollaboratorSplitRule | null;
  /** Acordo Lei do Salão Parceiro (`workspace_partner_agreements`) */
  partnerAgreement?: PartnerAgreementDeductionConfig | null;
  referenceDateIso?: string;
}

export interface CommissionCalculationResult {
  enabled: boolean;
  reason: string;
  ruleOrigin:
    | "disabled_store_policy"
    | "disabled_member"
    | "disabled_partner_agreement"
    | "explicit_override"
    | "service_split_fixed"
    | "service_split_percent"
    | "dynamic_rule_seller_product"
    | "dynamic_rule_seller"
    | "dynamic_rule_product"
    | "dynamic_rule_store"
    | "member_store_rate"
    | "profile_rate"
    | "store_policy_default"
    | "unconfigured_zero";
  commissionBaseCents: number;
  commissionRatePercent: number;
  grossCommissionCents: number;
  deductionsCents: number;
  commissionAmountCents: number;
}

function clampRate(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100, Number(num.toFixed(2)));
}

function isRuleCurrentlyValid(rule: DynamicCommissionRuleCandidate, referenceDateIso?: string): boolean {
  if (rule.status !== "active") return false;
  if (!rule.valid_until) return true;
  const refTime = referenceDateIso ? new Date(referenceDateIso).getTime() : Date.now();
  const validUntilTime = new Date(rule.valid_until).getTime();
  if (!Number.isFinite(validUntilTime)) return true;
  return validUntilTime >= refTime;
}

/**
 * Resolve a regra de maior especificidade em `dynamic_commission_rules`:
 * 1. seller + product
 * 2. seller
 * 3. product
 * 4. store-wide (seller_id null e product_id null)
 */
export function resolveDynamicCommissionRule(params: {
  rules: DynamicCommissionRuleCandidate[];
  sellerId?: string | null;
  productIds?: string[];
  referenceDateIso?: string;
}): {
  rule: DynamicCommissionRuleCandidate;
  origin:
    | "dynamic_rule_seller_product"
    | "dynamic_rule_seller"
    | "dynamic_rule_product"
    | "dynamic_rule_store";
} | null {
  const validRules = (params.rules || []).filter((r) =>
    isRuleCurrentlyValid(r, params.referenceDateIso),
  );
  if (validRules.length === 0) return null;

  const productSet = new Set((params.productIds || []).filter(Boolean));
  const sellerId = params.sellerId || null;

  if (sellerId && productSet.size > 0) {
    const match = validRules.find(
      (r) => r.seller_id === sellerId && r.product_id && productSet.has(r.product_id),
    );
    if (match) return { rule: match, origin: "dynamic_rule_seller_product" };
  }

  if (sellerId) {
    const match = validRules.find((r) => r.seller_id === sellerId && !r.product_id);
    if (match) return { rule: match, origin: "dynamic_rule_seller" };
  }

  if (productSet.size > 0) {
    const match = validRules.find(
      (r) => !r.seller_id && r.product_id && productSet.has(r.product_id),
    );
    if (match) return { rule: match, origin: "dynamic_rule_product" };
  }

  const storeWide = validRules.find((r) => !r.seller_id && !r.product_id);
  if (storeWide) return { rule: storeWide, origin: "dynamic_rule_store" };

  return null;
}

/**
 * Calcula a comissão canônica de uma transação em integer cents sem fallbacks ocultos.
 */
export function calculateTransactionalCommission(
  input: CommissionCalculationInput,
): CommissionCalculationResult {
  const safeGross = Math.max(0, Math.round(input.grossBaseCents || 0));
  const safeDiscount = Math.max(0, Math.min(safeGross, Math.round(input.discountCents || 0)));
  const safeGatewayFee = Math.max(0, Math.round(input.gatewayFeeCents || 0));
  const safeProductsCost = Math.max(0, Math.round(input.consumedProductsCostCents || 0));

  const zeroResult = (
    ruleOrigin: CommissionCalculationResult["ruleOrigin"],
    reason: string,
  ): CommissionCalculationResult => ({
    enabled: false,
    reason,
    ruleOrigin,
    commissionBaseCents: safeGross,
    commissionRatePercent: 0,
    grossCommissionCents: 0,
    deductionsCents: 0,
    commissionAmountCents: 0,
  });

  if (!input.policy.commissions_enabled || !input.policy.seller_commission_enabled) {
    return zeroResult("disabled_store_policy", "Comissões desativadas na política comercial da loja.");
  }

  if (input.memberCommissionEnabled === false) {
    return zeroResult("disabled_member", "Comissão desativada individualmente para este colaborador.");
  }

  if (input.partnerAgreement?.receives_commission === false) {
    return zeroResult(
      "disabled_partner_agreement",
      "Acordo do profissional indica que não recebe comissão.",
    );
  }

  if (safeGross <= 0) {
    return zeroResult("unconfigured_zero", "Base comissionável zerada.");
  }

  // Base de cálculo (bruta vs líquida) considerando acordo de serviço/desconto
  let commissionBaseCents = safeGross;
  if (input.serviceSplitRule?.calculation_base === "net") {
    commissionBaseCents = Math.max(0, safeGross - safeDiscount - safeGatewayFee);
  } else if (input.partnerAgreement?.discount_bearer === "proportional") {
    commissionBaseCents = Math.max(0, safeGross - safeDiscount);
  }

  if (input.partnerAgreement?.consumed_products_deduction === "service_net") {
    commissionBaseCents = Math.max(0, commissionBaseCents - safeProductsCost);
  }

  let ruleOrigin: CommissionCalculationResult["ruleOrigin"] = "unconfigured_zero";
  let ratePct = 0;
  let grossCommissionCents = 0;

  // Precedência determinística (zero hardcodes)
  if (
    input.explicitFixedAmountCentsOverride !== undefined &&
    input.explicitFixedAmountCentsOverride !== null &&
    Number(input.explicitFixedAmountCentsOverride) > 0
  ) {
    ruleOrigin = "explicit_override";
    grossCommissionCents = Math.min(safeGross, Math.round(Number(input.explicitFixedAmountCentsOverride)));
    ratePct =
      commissionBaseCents > 0
        ? Number(((grossCommissionCents / commissionBaseCents) * 100).toFixed(2))
        : 0;
  } else if (
    input.explicitRatePctOverride !== undefined &&
    input.explicitRatePctOverride !== null &&
    Number.isFinite(Number(input.explicitRatePctOverride))
  ) {
    ruleOrigin = "explicit_override";
    ratePct = clampRate(input.explicitRatePctOverride);
    grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
  } else if (input.serviceSplitRule) {
    if (input.serviceSplitRule.commission_type === "fixed") {
      ruleOrigin = "service_split_fixed";
      // `commission_value` para fixed pode ser armazenado em reais (decimal) ou centavos; convenção em service_collaborator_splits é reais
      const fixedCents = Math.max(0, Math.round(Number(input.serviceSplitRule.commission_value || 0) * 100));
      grossCommissionCents = Math.min(safeGross, fixedCents);
      ratePct =
        commissionBaseCents > 0
          ? Number(((grossCommissionCents / commissionBaseCents) * 100).toFixed(2))
          : 0;
    } else {
      ruleOrigin = "service_split_percent";
      ratePct = clampRate(input.serviceSplitRule.commission_value);
      grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
    }
  } else {
    const dynamicMatch = resolveDynamicCommissionRule({
      rules: input.dynamicRules || [],
      sellerId: input.sellerId,
      productIds: input.productIds,
      referenceDateIso: input.referenceDateIso,
    });

    if (dynamicMatch) {
      ruleOrigin = dynamicMatch.origin;
      ratePct = clampRate(dynamicMatch.rule.rate_percentage);
      grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
    } else if (
      input.memberStoreCommissionRatePct !== undefined &&
      input.memberStoreCommissionRatePct !== null
    ) {
      ruleOrigin = "member_store_rate";
      ratePct = clampRate(input.memberStoreCommissionRatePct);
      grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
    } else if (
      input.profileFallbackRatePct !== undefined &&
      input.profileFallbackRatePct !== null &&
      Number(input.profileFallbackRatePct) > 0
    ) {
      ruleOrigin = "profile_rate";
      ratePct = clampRate(input.profileFallbackRatePct);
      grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
    } else if (Number(input.policy.default_seller_commission_pct || 0) > 0) {
      ruleOrigin = "store_policy_default";
      ratePct = clampRate(input.policy.default_seller_commission_pct);
      grossCommissionCents = Math.round((commissionBaseCents * ratePct) / 100);
    } else {
      return zeroResult("unconfigured_zero", "Nenhuma taxa de comissão configurada para esta transação.");
    }
  }

  // Deduções da Lei do Salão Parceiro (quando aplicável)
  let deductionsCents = 0;
  const pa = input.partnerAgreement;
  if (pa) {
    if (safeGatewayFee > 0) {
      if (pa.gateway_fee_bearer === "pro_100") {
        deductionsCents += safeGatewayFee;
      } else if (pa.gateway_fee_bearer === "split_50") {
        deductionsCents += Math.round(safeGatewayFee / 2);
      } else if (pa.gateway_fee_bearer === "proportional" && ratePct > 0) {
        deductionsCents += Math.round((safeGatewayFee * ratePct) / 100);
      }
    }

    if (safeDiscount > 0) {
      if (pa.discount_bearer === "pro_100") {
        deductionsCents += safeDiscount;
      } else if (pa.discount_bearer === "split_50") {
        deductionsCents += Math.round(safeDiscount / 2);
      }
    }

    if (pa.consumed_products_deduction === "pro_commission" && safeProductsCost > 0) {
      deductionsCents += safeProductsCost;
    }

    if (pa.admin_fee_active && Number(pa.admin_fee_percentage || 0) > 0) {
      const feeBase = pa.admin_fee_base === "gross" ? safeGross : grossCommissionCents;
      deductionsCents += Math.round((feeBase * clampRate(pa.admin_fee_percentage)) / 100);
    }
  }

  const commissionAmountCents = Math.max(0, grossCommissionCents - deductionsCents);

  return {
    enabled: commissionAmountCents > 0,
    reason: commissionAmountCents > 0 ? "Comissão calculada pela política SSOT." : "Comissão resultante zerada após deduções.",
    ruleOrigin,
    commissionBaseCents,
    commissionRatePercent: ratePct,
    grossCommissionCents,
    deductionsCents,
    commissionAmountCents,
  };
}

/**
 * Divide um total em centavos entre múltiplos beneficiários garantindo soma exata (zero perda de centavo).
 */
export function distributeCommissionSplitsExactCents(
  totalCommissionCents: number,
  splits: Array<{ beneficiaryId: string; sharePct: number }>,
): Array<{ beneficiaryId: string; sharePct: number; amountCents: number }> {
  const safeTotal = Math.max(0, Math.round(totalCommissionCents || 0));
  const active = (splits || []).filter((s) => s.beneficiaryId && Number(s.sharePct) > 0);
  if (safeTotal === 0 || active.length === 0) return [];

  const totalPct = active.reduce((sum, s) => sum + Number(s.sharePct), 0);
  if (totalPct <= 0) return [];

  const rawAllocations = active.map((s) => {
    const exact = (safeTotal * Number(s.sharePct)) / totalPct;
    const floored = Math.floor(exact);
    return {
      beneficiaryId: s.beneficiaryId,
      sharePct: Number(((Number(s.sharePct) / totalPct) * 100).toFixed(2)),
      amountCents: floored,
      remainder: exact - floored,
    };
  });

  let remainderCents = safeTotal - rawAllocations.reduce((sum, a) => sum + a.amountCents, 0);
  const byRemainder = [...rawAllocations].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < byRemainder.length && remainderCents > 0; i++) {
    byRemainder[i].amountCents += 1;
    remainderCents -= 1;
  }

  return rawAllocations.map(({ beneficiaryId, sharePct, amountCents }) => ({
    beneficiaryId,
    sharePct,
    amountCents,
  }));
}
