import { describe, expect, it } from "vitest";
import { computeIntermediationLedger, resolveSettlementOwnerMode } from "./intermediation-ledger";

describe("Intermediation Accounting Ledger (Onda 3)", () => {
  it("handles 100% DIRECT_OPERATOR sale (Cartão Operadora / Boleto Financeira) without inflating agency cash", () => {
    // Exemplo real: venda FRT R$ 20.000,00, comissão R$ 6.000,00, custo operadora R$ 14.000,00
    const res = computeIntermediationLedger({
      grossSaleCents: 2_000_000,
      agencyCommissionCents: 600_000,
      splits: [{ instrument: "cartao_operadora", amountCents: 2_000_000 }],
    });

    expect(res.isBalanced).toBe(true);
    expect(res.grossSaleCents).toBe(2_000_000);
    expect(res.supplierCostCents).toBe(1_400_000);
    expect(res.agencyCommissionCents).toBe(600_000);
    expect(res.agencyCashInflowCents).toBe(0);
    expect(res.operatorInvoicePayableCents).toBe(0);
    expect(res.operatorCommissionReceivableCents).toBe(600_000);
  });

  it("handles 100% AGENCY_COLLECTED sale (Pix / Dinheiro) generating exact operator invoice payable", () => {
    const res = computeIntermediationLedger({
      grossSaleCents: 2_000_000,
      agencyCommissionCents: 600_000,
      splits: [{ instrument: "pix", amountCents: 2_000_000 }],
    });

    expect(res.isBalanced).toBe(true);
    expect(res.agencyCashInflowCents).toBe(2_000_000);
    expect(res.operatorInvoicePayableCents).toBe(1_400_000);
    expect(res.operatorCommissionReceivableCents).toBe(0);
  });

  it("handles Faturado (agency billed invoice) as client receivable + operator payable", () => {
    const res = computeIntermediationLedger({
      grossSaleCents: 2_000_000,
      agencyCommissionCents: 600_000,
      splits: [{ instrument: "faturado", amountCents: 2_000_000 }],
    });

    expect(res.isBalanced).toBe(true);
    expect(res.agencyCashInflowCents).toBe(0);
    expect(res.agencyClientReceivableCents).toBe(2_000_000);
    expect(res.operatorInvoicePayableCents).toBe(1_400_000);
  });

  it("classifies boleto_financeira_operadora as DIRECT_OPERATOR", () => {
    expect(resolveSettlementOwnerMode("boleto_financeira_operadora")).toBe("DIRECT_OPERATOR");
    expect(resolveSettlementOwnerMode("dinheiro")).toBe("AGENCY_COLLECTED");
  });
});
