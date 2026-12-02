import { describe, expect, it } from "vitest";
import {
  createDefaultGlobalPaymentPolicy,
  resolveStorePaymentPolicy,
  evaluatePaymentPolicyCompliance,
  assertPaymentPolicyCompliance,
  validateOnboardingFieldsServerSide,
} from "./payment-policy";
import { calcInstallmentScheduleCents } from "./price-calculator";

describe("GlobalPaymentPolicy — SSOT, Canais, Governança de Vendedores e Onboarding", () => {
  it("resolve política legada retrocompatível sem quebrar lojas antigas", () => {
    const policy = resolveStorePaymentPolicy({
      pix_key: "contato@excelenciatour.com.br",
      settings: {
        payment_processing_mode: "direct_store",
        service_payment_policy: "deposit_and_balance",
        service_deposit_percentage: 15,
        service_full_payment_before_departure: true,
        payment_settings: {
          max_installments: 10,
          interest_free_installments: 6,
          pix_discount_percentage: 5,
        },
        checkout_config: { cpf_on_receipt: { required: true } },
      },
    });

    expect(policy.processing_mode).toBe("direct_store");
    expect(policy.pix_key).toBe("contato@excelenciatour.com.br");
    expect(policy.channels.online_store.methods.credit_card.max_installments).toBe(10);
    expect(policy.channels.online_store.methods.credit_card.interest_free_installments).toBe(6);
    expect(policy.channels.online_store.methods.pix.max_discount_bps).toBe(500);
    expect(policy.deposit_policy.default_deposit_bps).toBe(1500);
    expect(policy.onboarding_requirements.require_cpf_on_checkout).toBe(true);
  });

  it("isola métodos por canal (ex.: dinheiro liberado no PDV e bloqueado na Vitrine Online)", () => {
    const policy = createDefaultGlobalPaymentPolicy({ maxInstallments: 12 });

    const pdvCash = evaluatePaymentPolicyCompliance({
      policy,
      channel: "pdv",
      method: "cash",
      totalCents: 25000,
    });
    expect(pdvCash.allowed).toBe(true);

    const onlineCash = evaluatePaymentPolicyCompliance({
      policy,
      channel: "online_store",
      method: "cash",
      totalCents: 25000,
    });
    expect(onlineCash.allowed).toBe(false);
    expect(onlineCash.violations[0]).toContain("não está habilitado");
  });

  it("bloqueia vendedor tentando parcelar ou dar desconto acima do limite global", () => {
    const policy = createDefaultGlobalPaymentPolicy({ maxInstallments: 10, pixDiscountPct: 5 });

    expect(() =>
      assertPaymentPolicyCompliance({
        policy,
        channel: "proposal_crm",
        method: "credit_card",
        totalCents: 500000,
        installments: 18,
        actorRole: "seller",
      }),
    ).toThrow(/excede o limite global de 10x/);

    expect(() =>
      assertPaymentPolicyCompliance({
        policy,
        channel: "proposal_crm",
        method: "pix",
        totalCents: 500000,
        discountBps: 1500, // 15% vs teto 5%
        actorRole: "seller",
      }),
    ).toThrow(/excede o teto global permitido/);
  });

  it("bloqueia parcelas após a data do embarque e garante soma exata entrada + saldo", () => {
    const policy = createDefaultGlobalPaymentPolicy({
      maxInstallments: 12,
      depositPct: 10,
      enableDeposit: true,
      fullPaymentBeforeDeparture: true,
    });

    const rejected = evaluatePaymentPolicyCompliance({
      policy,
      channel: "proposal_crm",
      method: "deposit_and_balance",
      totalCents: 300000,
      installments: 6,
      applyDepositRule: true,
      departureDate: "2027-04-15",
      referenceDate: "2027-01-15", // máx 3 parcelas até embarque
    });
    expect(rejected.allowed).toBe(false);
    expect(rejected.violations.some((v) => v.includes("data limite de quitação até o embarque"))).toBe(true);

    const approved = evaluatePaymentPolicyCompliance({
      policy,
      channel: "proposal_crm",
      method: "deposit_and_balance",
      totalCents: 300000,
      installments: 3,
      applyDepositRule: true,
      departureDate: "2027-04-15",
      referenceDate: "2027-01-15",
    });
    expect(approved.allowed).toBe(true);
    expect(approved.depositCents).toBe(30000);
    expect(approved.balanceCents).toBe(270000);
    expect(approved.depositCents + approved.balanceCents).toBe(300000);
  });

  it("valida campos obrigatórios de onboarding (CPF e custom_fields) no servidor", () => {
    const policy = createDefaultGlobalPaymentPolicy({
      requireCpf: true,
      customFields: [
        { id: "passaporte", label: "Passaporte", type: "text", required: true, channels: ["online_store"] },
      ],
    });

    const invalid = validateOnboardingFieldsServerSide({
      policy,
      channel: "online_store",
      customFields: {},
      cpf: "",
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.missing).toEqual(["CPF obrigatório", "Passaporte"]);

    const valid = validateOnboardingFieldsServerSide({
      policy,
      channel: "online_store",
      customFields: { passaporte: "AB123456" },
      cpf: "123.456.789-01",
    });
    expect(valid.valid).toBe(true);
    expect(valid.missing).toEqual([]);
  });

  it("calcInstallmentScheduleCents divide valores ímpares sem drift de centavos", () => {
    for (const [total, n] of [
      [1000, 3],
      [1001, 3],
      [123457, 7],
      [99999, 12],
    ]) {
      const s = calcInstallmentScheduleCents(total, n);
      expect(s.isSumExact).toBe(true);
      expect(s.installmentCents * (n - 1) + s.lastInstallmentCents).toBe(total);
    }
  });
});
