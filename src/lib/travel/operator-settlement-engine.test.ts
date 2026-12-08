import { describe, expect, it } from "vitest";
import { computeOperatorSettlement } from "./operator-settlement-engine";

describe("operator-settlement-engine", () => {
  it("100% pago direto na operadora gera saldo a receber (comissão) da operadora", () => {
    const res = computeOperatorSettlement({
      grossSaleCents: 1_000_000, // R$ 10.000,00
      agencyRevenueCents: 100_000, // R$ 1.000,00
      splits: [
        {
          payer_name: "João Silva",
          payment_method: "cartao_credito",
          custody_holder: "operator",
          amount_cents: 1_000_000,
          status: "paid",
        },
      ],
    });

    expect(res.totalOperatorCostCents).toBe(900_000);
    expect(res.collectedByOperatorCents).toBe(1_000_000);
    expect(res.collectedByAgencyTotalCents).toBe(0);
    expect(res.operatorReceivableCents).toBe(100_000);
    expect(res.operatorPayableCents).toBe(0);
    expect(res.settlementDirection).toBe("receivable_from_operator");
  });

  it("100% recebido no caixa da agência gera passivo líquido a pagar à operadora", () => {
    const res = computeOperatorSettlement({
      grossSaleCents: 1_000_000,
      agencyRevenueCents: 100_000,
      splits: [
        {
          payer_name: "Maria Oliveira",
          payment_method: "dinheiro",
          custody_holder: "agency",
          amount_cents: 1_000_000,
          status: "paid",
        },
      ],
    });

    expect(res.collectedByAgencyPaidCents).toBe(1_000_000);
    expect(res.operatorReceivableCents).toBe(0);
    expect(res.operatorPayableCents).toBe(900_000);
    expect(res.settlementDirection).toBe("payable_to_operator");
  });

  it("Cenário misto (Dinheiro na agência + Cartão na operadora + Faturado) calcula exatamente o que falta pagar à operadora", () => {
    // Print do usuário: R$ 44.400,00 total, 10% comissão = R$ 4.440,00, custo operadora = R$ 39.960,00
    // Eloir paga R$ 10.348,00 em dinheiro no caixa da agência
    // Outro casal paga R$ 20.000,00 no cartão direto na operadora
    // R$ 14.052,00 fica faturado (operadora emite boleto para a agência)
    const res = computeOperatorSettlement({
      grossSaleCents: 4_440_000,
      agencyRevenueCents: 444_000,
      splits: [
        {
          payer_name: "Eloir",
          pax_group_label: "Casal 1",
          payment_method: "dinheiro",
          custody_holder: "agency",
          amount_cents: 1_034_800,
          status: "paid",
        },
        {
          payer_name: "Volmir Sgnaulin",
          pax_group_label: "Casal 2",
          payment_method: "cartao_credito",
          custody_holder: "operator",
          amount_cents: 2_000_000,
          status: "paid",
        },
        {
          payer_name: "Agência (Faturado FRT)",
          payment_method: "faturado",
          custody_holder: "operator",
          amount_cents: 1_405_200,
          status: "billed",
        },
      ],
    });

    expect(res.splitsTotalCents).toBe(4_440_000);
    expect(res.unallocatedCents).toBe(0);
    expect(res.collectedByAgencyPaidCents).toBe(1_034_800);
    expect(res.collectedByOperatorCents).toBe(2_000_000);
    expect(res.billedToAgencyCents).toBe(1_405_200);
    expect(res.totalOperatorCostCents).toBe(3_996_000);
    // Custo operadora 39.960 - 20.000 pago direto = 19.960 que a agência deve à operadora!
    expect(res.operatorPayableCents).toBe(1_996_000);
    expect(res.operatorReceivableCents).toBe(0);
    expect(res.settlementDirection).toBe("payable_to_operator");
  });

  it("Entrada no Pix da agência menor que comissão + restante na operadora calcula saldo exato", () => {
    // Total 10.000, comissão 1.000, custo operadora 9.000
    // Cliente paga R$ 2.000 no Pix da agência e R$ 8.000 no cartão da operadora
    // Agência reteve R$ 2.000, fica com R$ 1.000 de comissão e deve R$ 1.000 à operadora
    const res = computeOperatorSettlement({
      grossSaleCents: 1_000_000,
      agencyRevenueCents: 100_000,
      splits: [
        {
          payer_name: "Cliente",
          payment_method: "pix",
          custody_holder: "agency",
          amount_cents: 200_000,
          status: "paid",
        },
        {
          payer_name: "Cliente",
          payment_method: "cartao_credito",
          custody_holder: "operator",
          amount_cents: 800_000,
          status: "paid",
        },
      ],
    });

    expect(res.operatorPayableCents).toBe(100_000);
    expect(res.operatorReceivableCents).toBe(0);
  });
});
