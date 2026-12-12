/**
 * operator-settlement-engine.ts — Motor Contábil Puro de Conciliação Agência × Operadora
 * Calcula em centavos inteiros:
 * - Receita real da Agência (Comissão + Over líquido -> DRE / NFS-e)
 * - Custo Líquido da Operadora (Bruto - Receita da Agência)
 * - Entradas por Custódia (Caixa/Banco da Agência vs Direto na Operadora vs Faturado)
 * - Posição Líquida: Contas a Receber da Operadora OU Contas a Pagar / Boleto à Operadora
 */

export type PaymentSplitCustody = "agency" | "operator";

export type PaymentSplitMethod =
  | "dinheiro"
  | "pix"
  | "cartao_credito"
  | "cartao_debito"
  | "transferencia"
  | "boleto_agencia"
  | "boleto_operadora"
  | "faturado"
  | "credito_operadora"
  | "outro";

export type PaymentSplitStatus = "pending" | "paid" | "billed" | "overdue" | "cancelled";

export interface TripPaymentSplitInput {
  id?: string;
  payer_name: string;
  payer_document?: string | null;
  pax_group_label?: string | null;
  passenger_names?: string[] | null;
  financial_account_id?: string | null;
  payment_method: PaymentSplitMethod | string;
  custody_holder: PaymentSplitCustody;
  amount_cents: number;
  installments_count?: number;
  due_date?: string | null;
  status: PaymentSplitStatus;
  boleto_barcode?: string | null;
  receipt_reference?: string | null;
  notes?: string | null;
}

export interface OperatorSettlementInput {
  grossSaleCents: number;
  agencyRevenueCents: number;
  splits: TripPaymentSplitInput[];
}

export interface OperatorSettlementSummary {
  grossSaleCents: number;
  agencyRevenueCents: number;
  totalOperatorCostCents: number;
  splitsTotalCents: number;
  unallocatedCents: number;
  overallocatedCents: number;
  collectedByAgencyPaidCents: number;
  collectedByAgencyPendingCents: number;
  collectedByAgencyTotalCents: number;
  collectedByOperatorCents: number;
  billedToAgencyCents: number;
  netOperatorPositionCents: number;
  operatorReceivableCents: number;
  operatorPayableCents: number;
  settlementDirection: "receivable_from_operator" | "payable_to_operator" | "settled";
}

export function isBilledToAgencySplit(split: Pick<TripPaymentSplitInput, "payment_method" | "status">): boolean {
  return split.payment_method === "faturado" || split.status === "billed";
}

export function computeOperatorSettlement(input: OperatorSettlementInput): OperatorSettlementSummary {
  const grossSaleCents = Math.max(0, Math.round(input.grossSaleCents || 0));
  const agencyRevenueCents = Math.max(0, Math.min(grossSaleCents, Math.round(input.agencyRevenueCents || 0)));
  const totalOperatorCostCents = Math.max(0, grossSaleCents - agencyRevenueCents);

  let splitsTotalCents = 0;
  let collectedByAgencyPaidCents = 0;
  let collectedByAgencyPendingCents = 0;
  let collectedByOperatorCents = 0;
  let billedToAgencyCents = 0;

  for (const split of input.splits || []) {
    if (split.status === "cancelled") continue;
    const amt = Math.max(0, Math.round(split.amount_cents || 0));
    if (amt === 0) continue;

    splitsTotalCents += amt;

    if (isBilledToAgencySplit(split)) {
      billedToAgencyCents += amt;
    } else if (split.custody_holder === "agency") {
      if (split.status === "paid") {
        collectedByAgencyPaidCents += amt;
      } else {
        collectedByAgencyPendingCents += amt;
      }
    } else {
      collectedByOperatorCents += amt;
    }
  }

  const collectedByAgencyTotalCents = collectedByAgencyPaidCents + collectedByAgencyPendingCents;
  const unallocatedCents = Math.max(0, grossSaleCents - splitsTotalCents);
  const overallocatedCents = Math.max(0, splitsTotalCents - grossSaleCents);

  // Posição líquida:
  // O que o cliente pagou direto à operadora abate o custo líquido devido à operadora.
  // Se pagou menos que o custo (porque pagou na agência ou foi faturado), a agência deve a diferença à operadora.
  // Se pagou mais que o custo (caso padrão 100% operadora), a operadora deve a comissão+over à agência.
  const hasSplits = splitsTotalCents > 0;
  const netOperatorPositionCents = hasSplits
    ? collectedByOperatorCents - totalOperatorCostCents
    : agencyRevenueCents;

  const operatorReceivableCents = netOperatorPositionCents > 0 ? netOperatorPositionCents : 0;
  const operatorPayableCents = netOperatorPositionCents < 0 ? Math.abs(netOperatorPositionCents) : 0;

  const settlementDirection: OperatorSettlementSummary["settlementDirection"] =
    operatorPayableCents > 0
      ? "payable_to_operator"
      : operatorReceivableCents > 0
        ? "receivable_from_operator"
        : "settled";

  return {
    grossSaleCents,
    agencyRevenueCents,
    totalOperatorCostCents,
    splitsTotalCents,
    unallocatedCents,
    overallocatedCents,
    collectedByAgencyPaidCents,
    collectedByAgencyPendingCents,
    collectedByAgencyTotalCents,
    collectedByOperatorCents,
    billedToAgencyCents,
    netOperatorPositionCents,
    operatorReceivableCents,
    operatorPayableCents,
    settlementDirection,
  };
}

export interface MonthlyOperatorNettingItem {
  grossSaleCents: number;
  agencyRevenueCents: number;
  collectedByAgencyCents: number;
  collectedByOperatorCents?: number;
  billedToAgencyCents?: number;
  bookingStatus?: string | null;
}

export interface MonthlyOperatorNettingSummary {
  salesCount: number;
  totalGrossSoldCents: number;
  totalAgencyRevenueCents: number;
  totalOperatorCostCents: number;
  totalCollectedByAgencyCents: number;
  totalCollectedByOperatorCents: number;
  totalBilledToAgencyCents: number;
  /**
   * Saldo líquido mensal:
   * > 0: Receita acumulada da agência no mês > valores recebidos em caixa/PIX na agência -> Operadora deve à Agência.
   * < 0: Valores recebidos em caixa/PIX na agência > receita acumulada da agência -> Agência deve à Operadora.
   */
  monthlyNetBalanceCents: number;
  operatorReceivableCents: number;
  operatorPayableCents: number;
  settlementDirection: "receivable_from_operator" | "payable_to_operator" | "settled";
}

/**
 * Encontro de Contas Mensal Agência × Operadora:
 * Consolida todas as vendas ativas do mês para uma operadora.
 * - Se a agência recebeu em dinheiro/PIX mais do que sua comissão+over acumulada no mês, deve a diferença à operadora.
 * - Se a comissão+over acumulada das vendas do mês supera o que a agência reteve em caixa/PIX, a operadora deve a diferença à agência.
 */
export function computeMonthlyOperatorNetting(
  items: MonthlyOperatorNettingItem[],
): MonthlyOperatorNettingSummary {
  let salesCount = 0;
  let totalGrossSoldCents = 0;
  let totalAgencyRevenueCents = 0;
  let totalCollectedByAgencyCents = 0;
  let totalCollectedByOperatorCents = 0;
  let totalBilledToAgencyCents = 0;

  for (const item of items || []) {
    if (item.bookingStatus === "cancelada" || item.bookingStatus === "cancelado") {
      continue;
    }
    salesCount += 1;
    const gross = Math.max(0, Math.round(item.grossSaleCents || 0));
    const rev = Math.max(0, Math.min(gross, Math.round(item.agencyRevenueCents || 0)));
    const agCollected = Math.max(0, Math.round(item.collectedByAgencyCents || 0));
    const billed = Math.max(0, Math.round(item.billedToAgencyCents || 0));
    const opCollected =
      item.collectedByOperatorCents !== undefined
        ? Math.max(0, Math.round(item.collectedByOperatorCents || 0))
        : Math.max(0, gross - agCollected - billed);

    totalGrossSoldCents += gross;
    totalAgencyRevenueCents += rev;
    totalCollectedByAgencyCents += agCollected;
    totalCollectedByOperatorCents += opCollected;
    totalBilledToAgencyCents += billed;
  }

  const totalOperatorCostCents = Math.max(0, totalGrossSoldCents - totalAgencyRevenueCents);
  const monthlyNetBalanceCents = totalAgencyRevenueCents - totalCollectedByAgencyCents;
  const operatorReceivableCents = monthlyNetBalanceCents > 0 ? monthlyNetBalanceCents : 0;
  const operatorPayableCents =
    monthlyNetBalanceCents < 0 ? Math.abs(monthlyNetBalanceCents) : 0;

  const settlementDirection: MonthlyOperatorNettingSummary["settlementDirection"] =
    operatorReceivableCents > 0
      ? "receivable_from_operator"
      : operatorPayableCents > 0
        ? "payable_to_operator"
        : "settled";

  return {
    salesCount,
    totalGrossSoldCents,
    totalAgencyRevenueCents,
    totalOperatorCostCents,
    totalCollectedByAgencyCents,
    totalCollectedByOperatorCents,
    totalBilledToAgencyCents,
    monthlyNetBalanceCents,
    operatorReceivableCents,
    operatorPayableCents,
    settlementDirection,
  };
}
