/**
 * take-rate-calculator.ts — Motor Puro Multi-Nicho de Take Rate, Markup, Comissão & DRE
 *
 * Generaliza para qualquer nicho do Waesy (Turismo, Comércio, Serviços, Eventos)
 * a separação contábil entre:
 * - Valor Bruto Cobrado do Cliente
 * - Taxas Não-Comissionáveis (Embarque, ISS, Frete Repassado)
 * - Custo Líquido do Fornecedor / CMV antes das taxas
 * - Margem / Take Rate da Loja ou Agência (Base Tributável DRE / NFS-e)
 * - Descontos por Fonte Pagadora (Fornecedor, Loja/Agência, Vendedor, 50/50)
 */

export type NicheDiscountSponsor =
  | "supplier"
  | "store_or_agency"
  | "seller"
  | "shared_split";

export interface NicheTakeRateInput {
  grossSaleCents: number;
  nonCommissionableTaxesCents?: number;
  supplierNetCostCents: number;
  serviceFeeCents?: number;
  supplierDiscountCents?: number;
  storeOrAgencyDiscountCents?: number;
  sellerDiscountCents?: number;
  sellerCommissionPct?: number;
}

export interface NicheTakeRateResult {
  grossSaleCents: number;
  nonCommissionableTaxesCents: number;
  supplierNetCostCents: number;
  serviceFeeCents: number;
  grossMarkupBeforeDiscountsCents: number;
  /** Receita real da Loja/Agência (Base DRE / NFS-e) após descontos absorvidos pela loja/agência */
  netTakeRateRevenueCents: number;
  /** Comissão líquida do vendedor após descontos absorvidos pelo vendedor */
  sellerCommissionCents: number;
  /** Lucro líquido operacional da venda na DRE */
  dreNetProfitCents: number;
  /** Repasse líquido ao fornecedor */
  supplierPayableCents: number;
}

export function calculateNicheTakeRateAndDre(
  input: NicheTakeRateInput,
): NicheTakeRateResult {
  const gross = Math.max(0, Math.round(input.grossSaleCents || 0));
  const taxes = Math.max(0, Math.min(gross, Math.round(input.nonCommissionableTaxesCents || 0)));
  const supplierNet = Math.max(0, Math.round(input.supplierNetCostCents || 0));
  const serviceFee = Math.max(0, Math.round(input.serviceFeeCents || 0));
  const storeDiscount = Math.max(0, Math.round(input.storeOrAgencyDiscountCents || 0));
  const sellerDiscount = Math.max(0, Math.round(input.sellerDiscountCents || 0));
  const sellerPct = Math.max(0, Math.min(100, Number(input.sellerCommissionPct || 0)));

  const commissionableGross = Math.max(0, gross - taxes);
  const grossMarkupBeforeDiscountsCents = Math.max(
    0,
    commissionableGross - supplierNet,
  );
  const netTakeRateRevenueCents = Math.max(
    0,
    grossMarkupBeforeDiscountsCents + serviceFee - storeDiscount,
  );
  const grossSellerComm = Math.round((netTakeRateRevenueCents * sellerPct) / 100);
  const sellerCommissionCents = Math.max(0, grossSellerComm - sellerDiscount);
  const dreNetProfitCents = netTakeRateRevenueCents - sellerCommissionCents;
  const supplierPayableCents = Math.max(0, gross - netTakeRateRevenueCents - storeDiscount);

  return {
    grossSaleCents: gross,
    nonCommissionableTaxesCents: taxes,
    supplierNetCostCents: supplierNet,
    serviceFeeCents: serviceFee,
    grossMarkupBeforeDiscountsCents,
    netTakeRateRevenueCents,
    sellerCommissionCents,
    dreNetProfitCents,
    supplierPayableCents,
  };
}
