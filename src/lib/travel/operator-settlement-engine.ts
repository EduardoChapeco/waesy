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
