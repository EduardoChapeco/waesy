import { describe, expect, it } from "vitest";
import { calcDepositAndBalancePlan } from "./price-calculator";

describe("calcDepositAndBalancePlan — Regra Opcional de Sinal + Saldo e Quitação até Embarque", () => {
  it("não aplica sinal quando applyDepositRule é false (opcional por viagem/pacote/grupo)", () => {
    const plan = calcDepositAndBalancePlan({
      totalCents: 150000,
      depositPercent: 10,
      applyDepositRule: false,
      fullPaymentBeforeDeparture: true,
      departureDate: "2027-06-15",
      referenceDate: "2027-01-15",
    });

    expect(plan.depositCents).toBe(0);
    expect(plan.balanceCents).toBe(150000);
    expect(plan.summedTotalCents).toBe(150000);
    expect(plan.isSumValid).toBe(true);
  });

  it("soma exatamente entrada (sinal) + saldo = total mesmo em valores ímpares", () => {
    const plan = calcDepositAndBalancePlan({
      totalCents: 123457, // R$ 1.234,57
      depositPercent: 10,
      applyDepositRule: true,
    });

    expect(plan.depositCents).toBe(12346);
    expect(plan.balanceCents).toBe(111111);
    expect(plan.depositCents + plan.balanceCents).toBe(123457);
    expect(plan.summedTotalCents).toBe(123457);
    expect(plan.isSumValid).toBe(true);
  });

  it("limita o parcelamento do saldo até a data do embarque quando fullPaymentBeforeDeparture é true", () => {
    const plan = calcDepositAndBalancePlan({
      totalCents: 300000, // R$ 3.000,00
      depositPercent: 10, // R$ 300,00 entrada, R$ 2.700,00 saldo
      applyDepositRule: true,
      fullPaymentBeforeDeparture: true,
      departureDate: "2027-04-15",
      referenceDate: "2027-01-15", // ~90 dias -> máx 3 parcelas até o embarque
      requestedInstallments: 12,
    });

    expect(plan.depositCents).toBe(30000);
    expect(plan.balanceCents).toBe(270000);
    expect(plan.settlementDeadlineIso).toBe("2027-04-15");
    expect(plan.maxInstallmentsUntilDeadline).toBe(3);
    expect(plan.effectiveInstallments).toBe(3);
    expect(plan.installmentCents).toBe(90000);
    expect(plan.depositCents + plan.installmentCents * 2 + plan.lastInstallmentCents).toBe(300000);
  });

  it("aplica antecedência em dias antes do embarque quando balanceDeadlineDays > 0", () => {
    const plan = calcDepositAndBalancePlan({
      totalCents: 200000,
      depositPercent: 20,
      applyDepositRule: true,
      fullPaymentBeforeDeparture: true,
      departureDate: "2027-05-20",
      balanceDeadlineDays: 10,
      referenceDate: "2027-03-10",
      requestedInstallments: 6,
    });

    expect(plan.settlementDeadlineIso).toBe("2027-05-10");
    expect(plan.effectiveInstallments).toBe(2);
    expect(plan.isSumValid).toBe(true);
  });
});
