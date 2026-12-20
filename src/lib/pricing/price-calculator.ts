/**
 * price-calculator.ts — Dono Único de Preço, Margem, Desconto PIX e Condições Comerciais (R23)
 *
 * Fonte Única da Verdade para:
 * - Preço base, promocional e comparativo (De / Por)
 * - Custo e cálculo de margem / markup
 * - Desconto à vista via PIX
 * - Sinal (deposit) e saldo a prazo
 * - Formatação monetária segura BRL (Zero-Float Drift)
 *
 * Regra B.2: src/lib/ é utilitário puro.
 * Regra R23: Dono único dos campos de precificação.
 */

export interface CommercialConditionsInput {
  basePriceCents: number;
  promotionalPriceCents?: number | null;
  costCents?: number | null;
  pixDiscountPercent?: number | null;
  depositPercent?: number | null;
}

export interface CommercialConditionsQuote {
  originalPriceCents: number;
  sellingPriceCents: number;
  hasPromotion: boolean;
  savingsCents: number;
  savingsPercent: number;
  pixPriceCents: number;
  pixDiscountCents: number;
  pixDiscountPercent: number;
  depositCents: number;
  depositPercent: number;
  balanceCents: number;
  profitCents: number;
  marginPercent: number;
  markupPercent: number;
}

/**
 * Calcula desconto à vista no PIX com arredondamento preciso em centavos.
 * DONO ÚNICO da lógica de desconto PIX (R23).
 */
export function calcDiscountPix(
  basePriceCents: number,
  pixDiscountPercent = 5
): { pixPriceCents: number; discountCents: number; pixDiscountPercent: number } {
  if (basePriceCents <= 0 || pixDiscountPercent <= 0) {
    return {
      pixPriceCents: Math.max(0, basePriceCents),
      discountCents: 0,
      pixDiscountPercent: 0,
    };
  }

  const effectivePercent = Math.min(Math.max(0, pixDiscountPercent), 100);
  const discountCents = Math.round((basePriceCents * effectivePercent) / 100);
  const pixPriceCents = Math.max(0, basePriceCents - discountCents);

  return {
    pixPriceCents,
    discountCents,
    pixDiscountPercent: effectivePercent,
  };
}

/**
 * Calcula margem de lucro e markup sobre o preço de venda e custo em centavos.
 * DONO ÚNICO da lógica de margem (R23).
 */
export function calcMargin(
  priceCents: number,
  costCents = 0
): { marginPercent: number; markupPercent: number; profitCents: number } {
  if (priceCents <= 0) {
    return { marginPercent: 0, markupPercent: 0, profitCents: 0 };
  }

  const profitCents = priceCents - (costCents || 0);
  const marginPercent = Math.round((profitCents / priceCents) * 10000) / 100;
  const markupPercent = (costCents || 0) > 0
    ? Math.round((profitCents / costCents) * 10000) / 100
    : 100;

  return {
    marginPercent,
    markupPercent,
    profitCents,
  };
}

/**
 * Monta o quote completo das condições comerciais consolidadas.
 * Avalia preço De / Por, sinal, saldo restante, PIX e margem.
 */
export function calcCommercialConditions(
  input: CommercialConditionsInput
): CommercialConditionsQuote {
  const originalPriceCents = Math.max(0, input.basePriceCents || 0);
  const promo = input.promotionalPriceCents;
  
  const hasPromotion = Boolean(promo && promo > 0 && promo < originalPriceCents);
  const sellingPriceCents = hasPromotion && promo ? promo : originalPriceCents;
  
  const savingsCents = hasPromotion ? originalPriceCents - sellingPriceCents : 0;
  const savingsPercent = hasPromotion && originalPriceCents > 0
    ? Math.round((savingsCents / originalPriceCents) * 10000) / 100
    : 0;

  // Cálculo de desconto PIX sobre o preço de venda efetivo (0% se não configurado — B.33)
  const pixCalc = calcDiscountPix(sellingPriceCents, input.pixDiscountPercent ?? 0);

  // Cálculo de sinal / entrada
  const depPercent = Math.min(Math.max(0, input.depositPercent ?? 0), 100);
  const depositCents = depPercent > 0 ? Math.round((sellingPriceCents * depPercent) / 100) : 0;
  const balanceCents = Math.max(0, sellingPriceCents - depositCents);

  // Cálculo de margem com base no custo informado
  const marginCalc = calcMargin(sellingPriceCents, input.costCents || 0);

  return {
    originalPriceCents,
    sellingPriceCents,
    hasPromotion,
    savingsCents,
    savingsPercent,
    pixPriceCents: pixCalc.pixPriceCents,
    pixDiscountCents: pixCalc.discountCents,
    pixDiscountPercent: pixCalc.pixDiscountPercent,
    depositCents,
    depositPercent: depPercent,
    balanceCents,
    profitCents: marginCalc.profitCents,
    marginPercent: marginCalc.marginPercent,
    markupPercent: marginCalc.markupPercent,
  };
}

/**
 * Formata valor em centavos para moeda Real brasileira com separadores locais.
 */
export function formatCurrencyBRL(cents: number): string {
  return ((cents || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Simulador determinístico Tabela Price de financiamento imobiliário em centavos.
 */
export function calcPropertyFinancingMonthlyCents(input: {
  finAmountCents: number;
  monthlyInterestPct: number;
  years: number;
}): { monthlyPaymentCents: number; totalInstallments: number } {
  const principal = Math.max(0, Math.round(input.finAmountCents || 0));
  const months = Math.max(1, Math.round((input.years || 0) * 12));
  if (principal <= 0) {
    return { monthlyPaymentCents: 0, totalInstallments: months };
  }
  const rate = Math.max(0, input.monthlyInterestPct || 0) / 100;
  if (rate <= 0) {
    return {
      monthlyPaymentCents: Math.round(principal / months),
      totalInstallments: months,
    };
  }
  const factor = Math.pow(1 + rate, months);
  const monthly = (principal * rate * factor) / (factor - 1);
  return {
    monthlyPaymentCents: Number.isFinite(monthly) ? Math.round(monthly) : 0,
    totalInstallments: months,
  };
}

/**
 * Consolida custo mensal real de locação imobiliária (Aluguel + Condomínio + IPTU/12) em centavos.
 */
export function calcRentalMonthlyTotalCents(input: {
  rentCents: number;
  condoCents?: number | null;
  iptuAnnualCents?: number | null;
}): {
  rentCents: number;
  condoCents: number;
  iptuMonthlyCents: number;
  totalMonthlyCents: number;
} {
  const rentCents = Math.max(0, Math.round(input.rentCents || 0));
  const condoCents = Math.max(0, Math.round(input.condoCents || 0));
  const iptuMonthlyCents = Math.max(0, Math.round((input.iptuAnnualCents || 0) / 12));
  return {
    rentCents,
    condoCents,
    iptuMonthlyCents,
    totalMonthlyCents: rentCents + condoCents + iptuMonthlyCents,
  };
}

export interface FipeDiscountSummary {
  fipeCents: number;
  priceCents: number;
  diffCents: number;
  diffPct: number;
  relation: "below" | "above" | "equal";
}

/**
 * Compara o preço anunciado de veículo contra o valor de referência Tabela FIPE em centavos.
 */
export function calcFipeDiscountSummary(input: {
  priceCents: number;
  fipeCents: number;
}): FipeDiscountSummary | null {
  const priceCents = Math.max(0, Math.round(input.priceCents || 0));
  const fipeCents = Math.max(0, Math.round(input.fipeCents || 0));
  if (priceCents <= 0 || fipeCents <= 0) return null;

  const diffCents = priceCents - fipeCents;
  const rawPct = (diffCents / fipeCents) * 100;
  const diffPct = Number(rawPct.toFixed(1));
  const relation =
    diffCents < 0 ? "below" : diffCents > 0 ? "above" : "equal";

  return {
    fipeCents,
    priceCents,
    diffCents,
    diffPct,
    relation,
  };
}

export interface DepositBalancePlanInput {
  totalCents: number;
  depositPercent?: number | null;
  explicitDepositCents?: number | null;
  applyDepositRule?: boolean;
  fullPaymentBeforeDeparture?: boolean;
  departureDate?: string | Date | null;
  balanceDeadlineDays?: number | null;
  requestedInstallments?: number | null;
  referenceDate?: string | Date | null;
}

export interface DepositBalancePlanResult {
  totalCents: number;
  depositPercent: number;
  depositCents: number;
  balanceCents: number;
  summedTotalCents: number;
  isSumValid: boolean;
  fullPaymentBeforeDeparture: boolean;
  settlementDeadlineIso: string | null;
  maxInstallmentsUntilDeadline: number | null;
  effectiveInstallments: number;
  installmentCents: number;
  lastInstallmentCents: number;
}

/**
 * Calcula entrada (sinal), saldo restante e teto de parcelas até a data do embarque,
 * garantindo que entrada + saldo somem exatamente o total em centavos.
 */
export function calcDepositAndBalancePlan(
  input: DepositBalancePlanInput
): DepositBalancePlanResult {
  const totalCents = Math.max(0, Math.round(input.totalCents || 0));
  const applyRule = input.applyDepositRule !== false;
  const clampedPct = applyRule
    ? Math.min(Math.max(0, Number(input.depositPercent || 0)), 100)
    : 0;

  let depositCents = 0;
  if (applyRule) {
    if (
      input.explicitDepositCents !== undefined &&
      input.explicitDepositCents !== null &&
      input.explicitDepositCents >= 0
    ) {
      depositCents = Math.min(totalCents, Math.round(input.explicitDepositCents));
    } else if (clampedPct > 0) {
      depositCents = Math.min(totalCents, Math.round((totalCents * clampedPct) / 100));
    }
  }

  const balanceCents = Math.max(0, totalCents - depositCents);
  const summedTotalCents = depositCents + balanceCents;

  const fullPaymentBeforeDeparture = Boolean(input.fullPaymentBeforeDeparture);
  const deadlineDays = Math.max(0, Math.round(input.balanceDeadlineDays || 0));

  let settlementDeadlineIso: string | null = null;
  let maxInstallmentsUntilDeadline: number | null = null;

  if (fullPaymentBeforeDeparture && input.departureDate) {
    const dep = input.departureDate instanceof Date
      ? new Date(input.departureDate.getTime())
      : new Date(input.departureDate);
    if (!Number.isNaN(dep.getTime())) {
      dep.setUTCDate(dep.getUTCDate() - deadlineDays);
      settlementDeadlineIso = dep.toISOString().slice(0, 10);

      const ref = input.referenceDate
        ? input.referenceDate instanceof Date
          ? new Date(input.referenceDate.getTime())
          : new Date(input.referenceDate)
        : new Date();

      if (!Number.isNaN(ref.getTime())) {
        const diffDays = Math.floor((dep.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
        maxInstallmentsUntilDeadline = diffDays <= 0 ? 1 : Math.max(1, Math.floor(diffDays / 30) || 1);
      }
    }
  }

  const requested = Math.max(1, Math.round(input.requestedInstallments || 1));
  const effectiveInstallments =
    maxInstallmentsUntilDeadline !== null
      ? Math.min(requested, maxInstallmentsUntilDeadline)
      : requested;

  const schedule = calcInstallmentScheduleCents(balanceCents, effectiveInstallments);

  return {
    totalCents,
    depositPercent: clampedPct,
    depositCents,
    balanceCents,
    summedTotalCents,
    isSumValid: summedTotalCents === totalCents,
    fullPaymentBeforeDeparture,
    settlementDeadlineIso,
    maxInstallmentsUntilDeadline,
    effectiveInstallments,
    installmentCents: schedule.installmentCents,
    lastInstallmentCents: schedule.lastInstallmentCents,
  };
}

/**
 * Divide um valor em centavos inteiros em N parcelas exatas sem perda/ganho de centavos.
 * Invariante: installmentCents * (n - 1) + lastInstallmentCents === totalCents.
 */
export function calcInstallmentScheduleCents(
  totalCentsInput: number,
  installmentsInput: number
): {
  totalCents: number;
  installments: number;
  installmentCents: number;
  lastInstallmentCents: number;
  isSumExact: boolean;
} {
  const totalCents = Math.max(0, Math.round(totalCentsInput || 0));
  const installments = Math.max(1, Math.round(installmentsInput || 1));
  if (totalCents === 0) {
    return {
      totalCents: 0,
      installments,
      installmentCents: 0,
      lastInstallmentCents: 0,
      isSumExact: true,
    };
  }
  const installmentCents = Math.floor(totalCents / installments);
  const lastInstallmentCents = totalCents - installmentCents * (installments - 1);
  return {
    totalCents,
    installments,
    installmentCents,
    lastInstallmentCents,
    isSumExact: installmentCents * (installments - 1) + lastInstallmentCents === totalCents,
  };
}
