import { z } from "zod";
import { calcDepositAndBalancePlan, calcInstallmentScheduleCents } from "./price-calculator";

export const PaymentChannelEnum = z.enum([
  "online_store",
  "app_pwa",
  "pdv",
  "proposal_crm",
]);
export type PaymentChannel = z.infer<typeof PaymentChannelEnum>;

export const PaymentMethodCodeEnum = z.enum([
  "pix",
  "credit_card",
  "debit_card",
  "boleto",
  "carne",
  "financing",
  "cash",
  "bank_transfer",
  "payment_link",
  "deposit_and_balance",
]);
export type PaymentMethodCode = z.infer<typeof PaymentMethodCodeEnum>;

export const MethodRuleSchema = z
  .object({
    enabled: z.boolean().default(false),
    label: z.string().min(2).max(60).optional(),
    min_order_cents: z.number().int().min(0).default(0),
    max_order_cents: z.number().int().min(0).nullable().default(null),
    min_installments: z.number().int().min(1).max(36).default(1),
    max_installments: z.number().int().min(1).max(36).default(1),
    interest_free_installments: z.number().int().min(0).max(36).default(1),
    monthly_interest_rate_bps: z.number().int().min(0).max(2000).default(0),
    min_installment_cents: z.number().int().min(0).default(0),
    max_discount_bps: z.number().int().min(0).max(5000).default(0),
    surcharge_bps: z.number().int().min(0).max(2000).default(0),
    require_downpayment: z.boolean().default(false),
    min_downpayment_bps: z.number().int().min(0).max(9000).default(0),
    instructions: z.string().max(400).optional(),
  })
  .refine((m) => m.max_installments >= m.min_installments, {
    message: "max_installments deve ser maior ou igual a min_installments",
  })
  .refine((m) => m.interest_free_installments <= m.max_installments, {
    message: "interest_free_installments não pode exceder max_installments",
  });
export type MethodRule = z.infer<typeof MethodRuleSchema>;

export const DepositPolicySchema = z
  .object({
    enabled_as_opt_in: z.boolean().default(true),
    default_deposit_bps: z.number().int().min(500).max(9000).default(1000),
    min_deposit_bps: z.number().int().min(500).max(9000).default(500),
    max_deposit_bps: z.number().int().min(500).max(9000).default(9000),
    require_full_payment_before_departure: z.boolean().default(true),
    default_balance_deadline_days: z.number().int().min(0).max(180).default(0),
  })
  .refine((d) => d.max_deposit_bps >= d.min_deposit_bps, {
    message: "max_deposit_bps deve ser maior ou igual a min_deposit_bps",
  });

export const SellerGovernanceSchema = z.object({
  allow_seller_discount_override: z.boolean().default(false),
  seller_max_discount_bps: z.number().int().min(0).max(2000).default(0),
  allow_seller_installment_override: z.boolean().default(false),
  require_manager_approval_above_limit: z.boolean().default(true),
});

export const OnboardingCustomFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  type: z.enum(["text", "number", "date", "select", "checkbox"]).default("text"),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
  channels: z
    .array(PaymentChannelEnum)
    .default(["online_store", "app_pwa"]),
});

export const ChannelPolicySchema = z.object({
  enabled: z.boolean().default(true),
  methods: z.object({
    pix: MethodRuleSchema,
    credit_card: MethodRuleSchema,
    debit_card: MethodRuleSchema,
    boleto: MethodRuleSchema,
    carne: MethodRuleSchema,
    financing: MethodRuleSchema,
    cash: MethodRuleSchema,
    bank_transfer: MethodRuleSchema,
    payment_link: MethodRuleSchema,
    deposit_and_balance: MethodRuleSchema,
  }),
});

export const GlobalPaymentPolicySchema = z.object({
  version: z.literal(2).default(2),
  processing_mode: z.enum(["platform_gateway", "direct_store"]).default("platform_gateway"),
  active_gateway_provider: z
    .enum(["asaas", "mercado_pago", "mercadopago", "pagar_me", "stripe", "paypal"])
    .nullable()
    .default(null),
  pix_key: z.string().max(140).nullable().default(null),
  pix_receiver_name: z.string().max(100).nullable().default(null),
  payment_instructions: z.string().max(600).nullable().default(null),
  deposit_policy: DepositPolicySchema,
  seller_governance: SellerGovernanceSchema,
  channels: z.object({
    online_store: ChannelPolicySchema,
    app_pwa: ChannelPolicySchema,
    pdv: ChannelPolicySchema,
    proposal_crm: ChannelPolicySchema,
  }),
  onboarding_requirements: z.object({
    require_cpf_on_checkout: z.boolean().default(false),
    require_phone_on_checkout: z.boolean().default(true),
    require_email_on_checkout: z.boolean().default(true),
    custom_fields: z.array(OnboardingCustomFieldSchema).default([]),
  }),
});
export type GlobalPaymentPolicy = z.infer<typeof GlobalPaymentPolicySchema>;

function makeMethodRule(overrides: Partial<MethodRule> = {}): MethodRule {
  return {
    enabled: false,
    min_order_cents: 0,
    max_order_cents: null,
    min_installments: 1,
    max_installments: 1,
    interest_free_installments: 1,
    monthly_interest_rate_bps: 0,
    min_installment_cents: 0,
    max_discount_bps: 0,
    surcharge_bps: 0,
    require_downpayment: false,
    min_downpayment_bps: 0,
    ...overrides,
  };
}

export function buildDefaultChannelMethods(
  channel: PaymentChannel,
  legacy?: {
    maxInstallments?: number;
    interestFreeInstallments?: number;
    monthlyInterestRatePct?: number;
    pixDiscountPct?: number;
    depositPct?: number;
    enableDeposit?: boolean;
  },
): Record<PaymentMethodCode, MethodRule> {
  const maxInst = Math.min(36, Math.max(1, Math.round(legacy?.maxInstallments ?? 12)));
  const freeInst = Math.min(maxInst, Math.max(0, Math.round(legacy?.interestFreeInstallments ?? Math.min(3, maxInst))));
  const interestBps = Math.min(2000, Math.max(0, Math.round((legacy?.monthlyInterestRatePct ?? 0) * 100)));
  const pixDiscountBps = Math.min(5000, Math.max(0, Math.round((legacy?.pixDiscountPct ?? 0) * 100)));
  const depositBps = Math.min(9000, Math.max(500, Math.round((legacy?.depositPct ?? 10) * 100)));
  const isInPerson = channel === "pdv";
  const isProposal = channel === "proposal_crm";

  return {
    pix: makeMethodRule({
      enabled: true,
      label: "PIX",
      max_discount_bps: pixDiscountBps,
    }),
    credit_card: makeMethodRule({
      enabled: true,
      label: "Cartão de Crédito",
      min_installments: 1,
      max_installments: maxInst,
      interest_free_installments: freeInst,
      monthly_interest_rate_bps: interestBps,
    }),
    debit_card: makeMethodRule({
      enabled: isInPerson,
      label: "Cartão de Débito",
    }),
    boleto: makeMethodRule({
      enabled: isProposal,
      label: "Boleto Bancário",
      min_installments: 1,
      max_installments: Math.min(12, maxInst),
      interest_free_installments: Math.min(12, maxInst),
    }),
    carne: makeMethodRule({
      enabled: isProposal || isInPerson,
      label: "Carnê da Loja",
      min_installments: 1,
      max_installments: Math.min(12, maxInst),
      interest_free_installments: Math.min(12, maxInst),
    }),
    financing: makeMethodRule({
      enabled: false,
      label: "Financiamento",
      min_installments: 1,
      max_installments: Math.min(24, maxInst),
      interest_free_installments: 0,
    }),
    cash: makeMethodRule({
      enabled: isInPerson,
      label: "Dinheiro",
      max_discount_bps: pixDiscountBps,
    }),
    bank_transfer: makeMethodRule({
      enabled: isProposal || isInPerson,
      label: "Transferência Bancária",
    }),
    payment_link: makeMethodRule({
      enabled: isProposal,
      label: "Link de Pagamento",
      min_installments: 1,
      max_installments: maxInst,
      interest_free_installments: freeInst,
      monthly_interest_rate_bps: interestBps,
    }),
    deposit_and_balance: makeMethodRule({
      enabled: Boolean(legacy?.enableDeposit || isProposal),
      label: "Sinal Antecipado + Saldo",
      min_installments: 1,
      max_installments: maxInst,
      interest_free_installments: freeInst,
      require_downpayment: true,
      min_downpayment_bps: depositBps,
    }),
  };
}

export function createDefaultGlobalPaymentPolicy(
  legacy?: {
    processingMode?: "platform_gateway" | "direct_store";
    pixKey?: string | null;
    paymentInstructions?: string | null;
    maxInstallments?: number;
    interestFreeInstallments?: number;
    monthlyInterestRatePct?: number;
    pixDiscountPct?: number;
    depositPct?: number;
    enableDeposit?: boolean;
    fullPaymentBeforeDeparture?: boolean;
    balanceDeadlineDays?: number;
    requireCpf?: boolean;
    customFields?: Array<z.infer<typeof OnboardingCustomFieldSchema>>;
  },
): GlobalPaymentPolicy {
  const depositBps = Math.min(9000, Math.max(500, Math.round((legacy?.depositPct ?? 10) * 100)));
  return {
    version: 2,
    processing_mode: legacy?.processingMode === "direct_store" ? "direct_store" : "platform_gateway",
    active_gateway_provider: null,
    pix_key: legacy?.pixKey || null,
    pix_receiver_name: null,
    payment_instructions: legacy?.paymentInstructions || null,
    deposit_policy: {
      enabled_as_opt_in: true,
      default_deposit_bps: depositBps,
      min_deposit_bps: 500,
      max_deposit_bps: 9000,
      require_full_payment_before_departure: legacy?.fullPaymentBeforeDeparture ?? true,
      default_balance_deadline_days: Math.max(0, Math.min(180, Math.round(legacy?.balanceDeadlineDays ?? 0))),
    },
    seller_governance: {
      allow_seller_discount_override: false,
      seller_max_discount_bps: 0,
      allow_seller_installment_override: false,
      require_manager_approval_above_limit: true,
    },
    channels: {
      online_store: { enabled: true, methods: buildDefaultChannelMethods("online_store", legacy) },
      app_pwa: { enabled: true, methods: buildDefaultChannelMethods("app_pwa", legacy) },
      pdv: { enabled: true, methods: buildDefaultChannelMethods("pdv", legacy) },
      proposal_crm: { enabled: true, methods: buildDefaultChannelMethods("proposal_crm", legacy) },
    },
    onboarding_requirements: {
      require_cpf_on_checkout: Boolean(legacy?.requireCpf),
      require_phone_on_checkout: true,
      require_email_on_checkout: true,
      custom_fields: legacy?.customFields || [],
    },
  };
}

/**
 * Resolve a política global de pagamento da loja a partir de `stores.settings.payment_policy_v2`
 * com fallback seguro e retrocompatível para campos legados.
 */
export function resolveStorePaymentPolicy(storeLike: any): GlobalPaymentPolicy {
  const settings = storeLike?.settings && typeof storeLike.settings === "object" ? storeLike.settings : {};
  if (settings.payment_policy_v2) {
    const parsed = GlobalPaymentPolicySchema.safeParse(settings.payment_policy_v2);
    if (parsed.success) {
      return parsed.data;
    }
  }

  const legacyPay = settings.payment_settings || {};
  const rawCustomFields = Array.isArray(settings.custom_checkout_fields)
    ? settings.custom_checkout_fields
        .filter((f: any) => f && typeof f.label === "string" && f.label.trim().length > 0)
        .map((f: any, idx: number) => ({
          id: String(f.id || `field_${idx + 1}`),
          label: String(f.label).slice(0, 80),
          type: (["text", "number", "date", "select", "checkbox"].includes(f.type) ? f.type : "text") as
            | "text"
            | "number"
            | "date"
            | "select"
            | "checkbox",
          required: Boolean(f.required),
          options: Array.isArray(f.options) ? f.options.map(String) : undefined,
          channels: ["online_store", "app_pwa"] as PaymentChannel[],
        }))
    : [];

  return createDefaultGlobalPaymentPolicy({
    processingMode: settings.payment_processing_mode === "direct_store" ? "direct_store" : "platform_gateway",
    pixKey: storeLike?.pix_key || legacyPay.pix_key || null,
    paymentInstructions: storeLike?.payment_instructions || legacyPay.payment_instructions || null,
    maxInstallments: Number(legacyPay.max_installments) || 12,
    interestFreeInstallments: Number(legacyPay.interest_free_installments ?? 3),
    monthlyInterestRatePct: Number(legacyPay.installment_interest_rate ?? 0),
    pixDiscountPct: Number(legacyPay.pix_discount_percentage ?? 0),
    depositPct: Number(settings.service_deposit_percentage ?? 10),
    enableDeposit: settings.service_payment_policy === "deposit_and_balance",
    fullPaymentBeforeDeparture: settings.service_full_payment_before_departure ?? true,
    balanceDeadlineDays: Number(settings.service_balance_deadline_days ?? 0),
    requireCpf: Boolean(settings.checkout_config?.cpf_on_receipt?.required),
    customFields: rawCustomFields,
  });
}

export function normalizePaymentMethodCode(rawMethod: string): PaymentMethodCode | null {
  const m = String(rawMethod || "").toLowerCase().trim();
  if (m === "pix" || m === "pix_cash") return "pix";
  if (m === "credit_card" || m === "cartao_credito" || m === "card") return "credit_card";
  if (m === "debit_card" || m === "cartao_debito") return "debit_card";
  if (m === "boleto" || m === "operator_boleto" || m === "bank_slip" || m === "boleto_parcelado") return "boleto";
  if (m === "carne" || m === "carne_digital") return "carne";
  if (m === "financing" || m === "financiamento") return "financing";
  if (m === "cash" || m === "dinheiro" || m === "cash_on_delivery") return "cash";
  if (m === "bank_transfer" || m === "transferencia") return "bank_transfer";
  if (m === "payment_link" || m === "link") return "payment_link";
  if (m === "deposit_and_balance" || m === "split_deposit" || m === "entry_plus_installments" || m === "deposit") {
    return "deposit_and_balance";
  }
  return null;
}

export interface PolicyComplianceInput {
  policy: GlobalPaymentPolicy;
  channel: PaymentChannel;
  method: string;
  totalCents: number;
  installments?: number;
  discountBps?: number;
  depositCents?: number;
  depositPercent?: number;
  applyDepositRule?: boolean;
  fullPaymentBeforeDeparture?: boolean;
  departureDate?: string | Date | null;
  referenceDate?: string | Date | null;
  actorRole?: string | null;
}

export interface PolicyComplianceResult {
  allowed: boolean;
  violations: string[];
  methodCode: PaymentMethodCode | null;
  rule: MethodRule | null;
  computedDiscountCents: number;
  computedSurchargeCents: number;
  finalTotalCents: number;
  depositCents: number;
  balanceCents: number;
  effectiveInstallments: number;
  installmentCents: number;
  lastInstallmentCents: number;
  settlementDeadlineIso: string | null;
}

const PRIVILEGED_ROLES = new Set(["owner", "admin", "manager", "finance", "platform_admin"]);

/**
 * Validador Zero-Trust Server-Side de conformidade de pagamento.
 * Bloqueia métodos não habilitados no canal, parcelas fora do teto,
 * descontos acima do limite do vendedor e parcelas após a data do embarque.
 */
export function evaluatePaymentPolicyCompliance(
  input: PolicyComplianceInput,
): PolicyComplianceResult {
  const violations: string[] = [];
  const totalCents = Math.max(0, Math.round(input.totalCents || 0));
  const channelPolicy = input.policy.channels[input.channel];
  const methodCode = normalizePaymentMethodCode(input.method);

  if (!channelPolicy || !channelPolicy.enabled) {
    violations.push(`Canal de pagamento "${input.channel}" desabilitado na política global da loja.`);
  }

  const rule = methodCode && channelPolicy ? channelPolicy.methods[methodCode] : null;
  if (!methodCode || !rule || !rule.enabled) {
    violations.push(`Método de pagamento "${input.method}" não está habilitado para o canal "${input.channel}".`);
  }

  const isPrivileged = input.actorRole ? PRIVILEGED_ROLES.has(String(input.actorRole).toLowerCase()) : false;
  const requestedInstallments = Math.max(1, Math.round(input.installments ?? 1));
  const requestedDiscountBps = Math.max(0, Math.round(input.discountBps ?? 0));

  if (rule && rule.enabled) {
    if (rule.min_order_cents > 0 && totalCents < rule.min_order_cents) {
      violations.push(`Valor mínimo para ${rule.label || methodCode} é R$ ${(rule.min_order_cents / 100).toFixed(2)}.`);
    }
    if (rule.max_order_cents !== null && totalCents > rule.max_order_cents) {
      violations.push(`Valor máximo para ${rule.label || methodCode} é R$ ${(rule.max_order_cents / 100).toFixed(2)}.`);
    }
    if (requestedInstallments < rule.min_installments) {
      violations.push(`Mínimo de ${rule.min_installments}x para ${rule.label || methodCode}.`);
    }
    if (requestedInstallments > rule.max_installments) {
      const canOverride = isPrivileged && input.policy.seller_governance.allow_seller_installment_override;
      if (!canOverride) {
        violations.push(
          `Parcelamento ${requestedInstallments}x excede o limite global de ${rule.max_installments}x no canal "${input.channel}".`,
        );
      }
    }

    const maxAllowedDiscountBps = isPrivileged
      ? Math.max(rule.max_discount_bps, input.policy.seller_governance.seller_max_discount_bps)
      : input.policy.seller_governance.allow_seller_discount_override
        ? Math.max(rule.max_discount_bps, input.policy.seller_governance.seller_max_discount_bps)
        : rule.max_discount_bps;

    if (requestedDiscountBps > maxAllowedDiscountBps) {
      violations.push(
        `Desconto de ${(requestedDiscountBps / 100).toFixed(2)}% excede o teto global permitido de ${(maxAllowedDiscountBps / 100).toFixed(2)}%.`,
      );
    }
  }

  const appliedDiscountBps = rule ? Math.min(requestedDiscountBps, Math.max(rule.max_discount_bps, input.policy.seller_governance.seller_max_discount_bps)) : 0;
  const computedDiscountCents = appliedDiscountBps > 0 ? Math.round((totalCents * appliedDiscountBps) / 10000) : 0;
  const computedSurchargeCents = rule && rule.surcharge_bps > 0 ? Math.round((totalCents * rule.surcharge_bps) / 10000) : 0;
  const finalTotalCents = Math.max(0, totalCents - computedDiscountCents + computedSurchargeCents);

  const shouldApplyDeposit = Boolean(
    input.applyDepositRule || methodCode === "deposit_and_balance" || rule?.require_downpayment,
  );
  const effectiveDepositPct =
    input.depositPercent !== undefined
      ? input.depositPercent
      : shouldApplyDeposit
        ? (rule?.min_downpayment_bps || input.policy.deposit_policy.default_deposit_bps) / 100
        : 0;

  if (shouldApplyDeposit) {
    const minPct = input.policy.deposit_policy.min_deposit_bps / 100;
    const maxPct = input.policy.deposit_policy.max_deposit_bps / 100;
    if (input.depositCents === undefined && (effectiveDepositPct < minPct || effectiveDepositPct > maxPct)) {
      violations.push(`Percentual de sinal (${effectiveDepositPct}%) fora da faixa global (${minPct}% a ${maxPct}%).`);
    }
  }

  const depositPlan = calcDepositAndBalancePlan({
    totalCents: finalTotalCents,
    depositPercent: shouldApplyDeposit ? effectiveDepositPct : 0,
    explicitDepositCents: shouldApplyDeposit ? input.depositCents : 0,
    applyDepositRule: shouldApplyDeposit,
    fullPaymentBeforeDeparture:
      input.fullPaymentBeforeDeparture ?? input.policy.deposit_policy.require_full_payment_before_departure,
    departureDate: input.departureDate,
    balanceDeadlineDays: input.policy.deposit_policy.default_balance_deadline_days,
    requestedInstallments,
    referenceDate: input.referenceDate,
  });

  if (
    depositPlan.maxInstallmentsUntilDeadline !== null &&
    requestedInstallments > depositPlan.maxInstallmentsUntilDeadline
  ) {
    violations.push(
      `Parcelamento de ${requestedInstallments}x ultrapassa a data limite de quitação até o embarque (${depositPlan.settlementDeadlineIso}; máx. ${depositPlan.maxInstallmentsUntilDeadline}x).`,
    );
  }

  const amountToInstall = depositPlan.balanceCents > 0 ? depositPlan.balanceCents : finalTotalCents;
  const schedule = calcInstallmentScheduleCents(amountToInstall, depositPlan.effectiveInstallments);

  if (rule && rule.min_installment_cents > 0 && depositPlan.effectiveInstallments > 1) {
    if (schedule.installmentCents < rule.min_installment_cents) {
      violations.push(
        `Parcela mínima exigida é R$ ${(rule.min_installment_cents / 100).toFixed(2)} (calculado: R$ ${(schedule.installmentCents / 100).toFixed(2)}).`,
      );
    }
  }

  return {
    allowed: violations.length === 0,
    violations,
    methodCode,
    rule: rule ?? null,
    computedDiscountCents,
    computedSurchargeCents,
    finalTotalCents,
    depositCents: depositPlan.depositCents,
    balanceCents: depositPlan.balanceCents,
    effectiveInstallments: depositPlan.effectiveInstallments,
    installmentCents: schedule.installmentCents,
    lastInstallmentCents: schedule.lastInstallmentCents,
    settlementDeadlineIso: depositPlan.settlementDeadlineIso,
  };
}

export function assertPaymentPolicyCompliance(input: PolicyComplianceInput): PolicyComplianceResult {
  const result = evaluatePaymentPolicyCompliance(input);
  if (!result.allowed) {
    throw new Error(`Política global de pagamento violada: ${result.violations.join(" ")}`);
  }
  return result;
}

export function validateOnboardingFieldsServerSide(input: {
  policy: GlobalPaymentPolicy;
  channel: PaymentChannel;
  customFields?: Record<string, unknown> | null;
  cpf?: string | null;
}): { valid: boolean; missing: string[] } {
  const missing: string[] = [];
  const req = input.policy.onboarding_requirements;

  if (req.require_cpf_on_checkout) {
    const cleanCpf = String(input.cpf || "").replace(/\D/g, "");
    if (cleanCpf.length < 11) {
      missing.push("CPF obrigatório");
    }
  }

  const submitted = input.customFields || {};
  for (const field of req.custom_fields) {
    if (!field.required) continue;
    if (field.channels.length > 0 && !field.channels.includes(input.channel)) continue;
    const val = submitted[field.id] ?? submitted[field.label];
    if (val === undefined || val === null || String(val).trim() === "" || (field.type === "checkbox" && val !== true)) {
      missing.push(field.label);
    }
  }

  return { valid: missing.length === 0, missing };
}
