/**
 * wholesale-group-pricing.ts — Pure Wholesale Seat-Block & Internal Group Financing Calculator.
 *
 * Nativizes the `group_bloqueios_plan.md` methodology:
 * - Airline seat block (GOL/LATAM/AZUL) cost consolidation
 * - Markup % + Delinquency Reserve (default 15%) + Viagem Flexível addon (default 15%)
 * - Internal installment plan (7-8x without SPC) with mandatory down payment
 * - Automatic D-70 / D-65 delinquency rule dates (clauses T1–T9)
 */

export interface WholesaleGroupPricingInput {
  airfareCents: number;
  boardingTaxCents: number;
  hotelPerNightCents: number;
  nights: number;
  transferCents: number;
  toursCents: number;
  insuranceCents: number;
  otherCents?: number;
  /** Basis points (2500 = 25%). */
  markupBps: number;
  /** Delinquency reserve in basis points (default 1500 = 15%). */
  delinquencyReserveBps?: number;
  /** Installment admin fee in basis points (default 0). */
  installmentAdminFeeBps?: number;
  /** Optional "Viagem Flexível" addon in basis points (default 1500 = 15%). */
  flexibleTravelAddonBps?: number;
  /** Mandatory down payment in basis points (default 1500 = 15%). */
  downPaymentBps?: number;
  maxInstallments: number;
  totalSeats: number;
}

export interface WholesaleGroupPricingResult {
  hotelTotalCents: number;
  unitCostCents: number;
  totalBlockCostCents: number;
  basePriceCents: number;
  delinquencyReserveCents: number;
  priceWithReserveCents: number;
  finalPriceCents: number;
  flexibleAddonCents: number;
  priceWithFlexibleCents: number;
  downPaymentCents: number;
  installmentAmountCents: number;
  maxInstallments: number;
  projectedGrossRevenueCents: number;
  projectedNetProfitCents: number;
  breakEvenSeats: number;
}

export const CANONICAL_GROUP_FINANCING_CLAUSES: ReadonlyArray<{
  code: string;
  title: string;
  summary: string;
}> = [
  { code: "T1", title: "Natureza de Agenciamento", summary: "A agência atua como intermediadora e gestora de bloqueio coletivo, não como instituição financeira." },
  { code: "T2", title: "Inadimplência Pré-Embarque (D-65)", summary: "Atrasos não regularizados até 65 dias antes do embarque autorizam liberação do assento no bloqueio conforme regras contratuais." },
  { code: "T3", title: "Entrada e Reserva de Vaga", summary: "A vaga no bloqueio é travada mediante confirmação da entrada obrigatória e assinatura eletrônica." },
  { code: "T4", title: "Prazo de Nominação Aérea", summary: "Dados completos dos passageiros devem ser fornecidos antes da nomination_deadline da companhia aérea." },
  { code: "T5", title: "Substituição de Passageiro", summary: "Titular pode indicar substituto elegível antes do prazo de nominação sem perda integral do pacote." },
  { code: "T6", title: "Regras Tarifárias de Bloqueio", summary: "Bloqueios de grupo seguem regras coletivas de cancelamento e remarcação negociadas com a cia aérea." },
  { code: "T7", title: "Adicional Viagem Flexível", summary: "Contratação opcional que amplia condições de remarcação e cobertura de imprevistos." },
  { code: "T8", title: "Quitação Integral Pré-Embarque", summary: "O embarque e liberação de vouchers definitivos exigem adimplência integral das parcelas vencidas." },
  { code: "T9", title: "Foro e Transparência", summary: "Comunicação formal realizada por canal registrado com trilha SHA-256 de ciência e notificações D-70/D-65." },
];

export function calculateWholesaleGroupPricing(
  input: WholesaleGroupPricingInput,
): WholesaleGroupPricingResult {
  const nights = Math.max(0, Math.floor(input.nights || 0));
  const totalSeats = Math.max(1, Math.floor(input.totalSeats || 1));
  const maxInstallments = Math.max(1, Math.min(24, Math.floor(input.maxInstallments || 1)));

  const markupBps = Math.max(0, input.markupBps || 0);
  const delinquencyReserveBps = Math.max(0, input.delinquencyReserveBps ?? 1500);
  const installmentAdminFeeBps = Math.max(0, input.installmentAdminFeeBps ?? 0);
  const flexibleTravelAddonBps = Math.max(0, input.flexibleTravelAddonBps ?? 1500);
  const downPaymentBps = Math.max(0, Math.min(10000, input.downPaymentBps ?? 1500));

  const hotelTotalCents = Math.round(Math.max(0, input.hotelPerNightCents || 0) * nights);
  const unitCostCents = Math.round(
    Math.max(0, input.airfareCents || 0) +
      Math.max(0, input.boardingTaxCents || 0) +
      hotelTotalCents +
      Math.max(0, input.transferCents || 0) +
      Math.max(0, input.toursCents || 0) +
      Math.max(0, input.insuranceCents || 0) +
      Math.max(0, input.otherCents || 0),
  );

  const totalBlockCostCents = unitCostCents * totalSeats;
  const basePriceCents = Math.round(unitCostCents * (1 + markupBps / 10000));
  const delinquencyReserveCents = Math.round(basePriceCents * (delinquencyReserveBps / 10000));
  const priceWithReserveCents = basePriceCents + delinquencyReserveCents;
  const finalPriceCents = Math.round(
    priceWithReserveCents * (1 + installmentAdminFeeBps / 10000),
  );
  const flexibleAddonCents = Math.round(finalPriceCents * (flexibleTravelAddonBps / 10000));
  const priceWithFlexibleCents = finalPriceCents + flexibleAddonCents;

  const downPaymentCents = Math.round(finalPriceCents * (downPaymentBps / 10000));
  const financedBalanceCents = Math.max(0, finalPriceCents - downPaymentCents);
  const installmentAmountCents = Math.ceil(financedBalanceCents / maxInstallments);

  const projectedGrossRevenueCents = finalPriceCents * totalSeats;
  const projectedNetProfitCents = projectedGrossRevenueCents - totalBlockCostCents;
  const breakEvenSeats =
    finalPriceCents > 0 ? Math.ceil(totalBlockCostCents / finalPriceCents) : totalSeats;

  return {
    hotelTotalCents,
    unitCostCents,
    totalBlockCostCents,
    basePriceCents,
    delinquencyReserveCents,
    priceWithReserveCents,
    finalPriceCents,
    flexibleAddonCents,
    priceWithFlexibleCents,
    downPaymentCents,
    installmentAmountCents,
    maxInstallments,
    projectedGrossRevenueCents,
    projectedNetProfitCents,
    breakEvenSeats,
  };
}

/**
 * Computes D-70 (warning) and D-65 (clause T2 breach trigger) ISO date strings
 * relative to a trip departure date (`YYYY-MM-DD`).
 */
export function computeDelinquencyRuleDates(departureDateIso: string): {
  d70WarningDate: string;
  d65BreachDate: string;
} {
  const base = new Date(`${departureDateIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    throw new Error(`Data de embarque inválida: ${departureDateIso}`);
  }
  const d70 = new Date(base.getTime() - 70 * 86400000);
  const d65 = new Date(base.getTime() - 65 * 86400000);
  return {
    d70WarningDate: d70.toISOString().slice(0, 10),
    d65BreachDate: d65.toISOString().slice(0, 10),
  };
}

/**
 * Generates an evenly split installment schedule in cents, rounding residual cents
 * onto the final installment so the sum matches exactly.
 */
export function buildGroupInstallmentSchedule(input: {
  finalPriceCents: number;
  downPaymentBps: number;
  installmentsCount: number;
  firstDueDateIso: string;
}): Array<{ installmentNumber: number; label: string; dueDate: string; amountCents: number }> {
  const count = Math.max(1, Math.min(24, Math.floor(input.installmentsCount)));
  const total = Math.max(0, Math.round(input.finalPriceCents));
  const downPayment = Math.round(total * (Math.max(0, Math.min(10000, input.downPaymentBps)) / 10000));
  const firstDue = new Date(`${input.firstDueDateIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(firstDue.getTime())) {
    throw new Error(`Data de vencimento inicial inválida: ${input.firstDueDateIso}`);
  }

  const rows: Array<{
    installmentNumber: number;
    label: string;
    dueDate: string;
    amountCents: number;
  }> = [];

  if (downPayment > 0) {
    rows.push({
      installmentNumber: 0,
      label: "Entrada",
      dueDate: firstDue.toISOString().slice(0, 10),
      amountCents: downPayment,
    });
  }

  const balance = total - downPayment;
  const baseInstallment = Math.floor(balance / count);
  const remainder = balance - baseInstallment * count;

  for (let i = 1; i <= count; i++) {
    const due = new Date(firstDue);
    due.setUTCMonth(due.getUTCMonth() + (downPayment > 0 ? i : i - 1));
    rows.push({
      installmentNumber: i,
      label: `Parcela ${i}/${count}`,
      dueDate: due.toISOString().slice(0, 10),
      amountCents: i === count ? baseInstallment + remainder : baseInstallment,
    });
  }

  return rows;
}
