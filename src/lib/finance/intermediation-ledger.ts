/**
 * Motor Contábil Canônico de Intermediação, Repasse de Operadoras e Fluxo de Caixa Real (Integer Cents).
 *
 * Regra Contábil Fundamental:
 * - GMV (grossSaleCents): Volume total transacionado (ex.: R$ 20.000,00 vendido ao cliente).
 * - Receita da Agência (agencyCommissionCents): Comissão líquida de intermediação (ex.: R$ 6.000,00).
 * - Repasse / Fatura da Operadora (supplierCostCents): Valor devido à operadora (ex.: R$ 14.000,00).
 * - Caixa Real da Agência:
 *   - Modo DIRECT_OPERATOR (Cartão Operadora, Boleto Financeira Operadora):
 *     O principal NÃO transita pelo caixa da agência (cashInflowCents = 0, operatorPayableCents = 0).
 *     Gera apenas Recebível de Comissão da Operadora (commissionReceivableCents = agencyCommissionCents).
 *   - Modo AGENCY_COLLECTED (Pix, Dinheiro, Faturado, Cartão Agência):
 *     O valor entra no caixa/recebíveis da agência (agencyCollectedCents), e gera automaticamente
 *     Fatura a Pagar à Operadora (operatorPayableCents = supplierCostCents).
 */

export type PaymentInstrument =
  | "pix"
  | "dinheiro"
  | "faturado"
  | "cartao_agencia"
  | "cartao_operadora"
  | "boleto_financeira_operadora"
  | "credito_operadora"
  | "deposito_bancario";

export type SettlementOwnerMode = "DIRECT_OPERATOR" | "AGENCY_COLLECTED";

export interface PaymentSplitInput {
  instrument: PaymentInstrument;
  amountCents: number;
  settled?: boolean;
  reference?: string;
}

export interface IntermediationLedgerResult {
  grossSaleCents: number;
  supplierCostCents: number;
  agencyCommissionCents: number;
  agencyCollectedCents: number;
  agencyCashInflowCents: number;
  agencyClientReceivableCents: number;
  directOperatorSettledCents: number;
  operatorInvoicePayableCents: number;
  operatorCommissionReceivableCents: number;
  isBalanced: boolean;
}

const DIRECT_OPERATOR_INSTRUMENTS = new Set<PaymentInstrument>([
  "cartao_operadora",
  "boleto_financeira_operadora",
  "credito_operadora",
]);

export function resolveSettlementOwnerMode(instrument: PaymentInstrument): SettlementOwnerMode {
  return DIRECT_OPERATOR_INSTRUMENTS.has(instrument) ? "DIRECT_OPERATOR" : "AGENCY_COLLECTED";
}

export function computeIntermediationLedger(params: {
  grossSaleCents: number;
  agencyCommissionCents: number;
  splits: PaymentSplitInput[];
}): IntermediationLedgerResult {
  const gross = Math.max(0, Math.round(params.grossSaleCents));
  const commission = Math.min(gross, Math.max(0, Math.round(params.agencyCommissionCents)));
  const supplierCostCents = Math.max(0, gross - commission);

  let splitsTotal = 0;
  let agencyCollectedCents = 0;
  let agencyCashInflowCents = 0;
  let agencyClientReceivableCents = 0;
  let directOperatorSettledCents = 0;

  for (const split of params.splits) {
    const amt = Math.max(0, Math.round(split.amountCents));
    splitsTotal += amt;

    if (resolveSettlementOwnerMode(split.instrument) === "DIRECT_OPERATOR") {
      directOperatorSettledCents += amt;
    } else {
      agencyCollectedCents += amt;
      const isImmediateCash =
        split.settled === true ||
        split.instrument === "pix" ||
        split.instrument === "dinheiro" ||
        split.instrument === "deposito_bancario";
      if (isImmediateCash) {
        agencyCashInflowCents += amt;
      } else {
        agencyClientReceivableCents += amt;
      }
    }
  }

  // Proporção do custo da operadora que foi recebida pela agência e portanto gera fatura a pagar à operadora
  const agencyRatio = gross > 0 ? agencyCollectedCents / gross : 0;
  const operatorInvoicePayableCents = Math.round(supplierCostCents * agencyRatio);

  // Proporção da comissão que deve ser recebida da operadora (vendas 100% direto na operadora)
  const directRatio = gross > 0 ? directOperatorSettledCents / gross : 0;
  const operatorCommissionReceivableCents = Math.round(commission * directRatio);

  return {
    grossSaleCents: gross,
    supplierCostCents,
    agencyCommissionCents: commission,
    agencyCollectedCents,
    agencyCashInflowCents,
    agencyClientReceivableCents,
    directOperatorSettledCents,
    operatorInvoicePayableCents,
    operatorCommissionReceivableCents,
    isBalanced: splitsTotal === gross,
  };
}
