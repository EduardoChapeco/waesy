import { describe, expect, it } from "vitest";
import {
  computeBillingAttemptsKpis,
  computeRecurrenceKpis,
  formatBillingAttemptStatusLabel,
  formatBillingIntervalLabel,
  formatPaymentMethodShort,
  formatRecurrenceStatusLabel,
  normalizeToMonthlyCents,
  resolveBookingDepositCents,
} from "./billing-recurrence";

describe("resolveBookingDepositCents", () => {
  it("prioritizes fixed deposit_cents over percent and clamps to price", () => {
    const res = resolveBookingDepositCents({
      priceCents: 10000,
      requiresDeposit: true,
      depositCents: 3000,
      depositPercent: 50,
    });
    expect(res).toEqual({
      requiresDeposit: true,
      depositCents: 3000,
      balanceCents: 7000,
      source: "fixed",
      percentApplied: 30,
    });

    const clamped = resolveBookingDepositCents({
      priceCents: 2000,
      requiresDeposit: true,
      depositCents: 5000,
    });
    expect(clamped.depositCents).toBe(2000);
    expect(clamped.balanceCents).toBe(0);
  });

  it("uses service deposit_percent and falls back to store default when enabled", () => {
    const servicePct = resolveBookingDepositCents({
      priceCents: 12000,
      requiresDeposit: true,
      depositPercent: 25,
      storeDepositPercent: 40,
    });
    expect(servicePct).toEqual({
      requiresDeposit: true,
      depositCents: 3000,
      balanceCents: 9000,
      source: "percent",
      percentApplied: 25,
    });

    const storeDefault = resolveBookingDepositCents({
      priceCents: 10000,
      requiresDeposit: true,
      storeDepositPercent: 30,
    });
    expect(storeDefault).toEqual({
      requiresDeposit: true,
      depositCents: 3000,
      balanceCents: 7000,
      source: "store_default",
      percentApplied: 30,
    });
  });

  it("applies store deposit_and_balance policy and waives deposit when using a pass", () => {
    const policy = resolveBookingDepositCents({
      priceCents: 20000,
      requiresDeposit: false,
      storePaymentPolicy: "deposit_and_balance",
      storeDepositPercent: 20,
    });
    expect(policy.requiresDeposit).toBe(true);
    expect(policy.depositCents).toBe(4000);
    expect(policy.balanceCents).toBe(16000);
    expect(policy.source).toBe("store_default");

    const waived = resolveBookingDepositCents({
      priceCents: 10000,
      requiresDeposit: true,
      depositCents: 3000,
      waivedByPass: true,
    });
    expect(waived.requiresDeposit).toBe(false);
    expect(waived.depositCents).toBe(0);
  });
});

describe("billing recurrence formatters and MRR", () => {
  it("formats intervals, statuses and payment methods in PT-BR", () => {
    expect(formatBillingIntervalLabel("weekly")).toBe("Semanal");
    expect(formatBillingIntervalLabel("biweekly")).toBe("Quinzenal");
    expect(formatBillingIntervalLabel("monthly")).toBe("Mensal");
    expect(formatBillingIntervalLabel("quarterly")).toBe("Trimestral");
    expect(formatBillingIntervalLabel("yearly")).toBe("Anual");
    expect(formatRecurrenceStatusLabel("active")).toBe("Ativa");
    expect(formatRecurrenceStatusLabel("paused")).toBe("Pausada");
    expect(formatRecurrenceStatusLabel("cancelled")).toBe("Cancelada");
    expect(formatBillingAttemptStatusLabel("paid")).toBe("Paga");
    expect(formatBillingAttemptStatusLabel("failed")).toBe("Falhou");
    expect(formatPaymentMethodShort("credit_card")).toBe("Cartão de Crédito");
    expect(formatPaymentMethodShort("pix")).toBe("Pix");
  });

  it("normalizes prices to monthly MRR cents", () => {
    expect(normalizeToMonthlyCents(10000, "monthly")).toBe(10000);
    expect(normalizeToMonthlyCents(30000, "quarterly")).toBe(10000);
    expect(normalizeToMonthlyCents(120000, "yearly")).toBe(10000);
    expect(normalizeToMonthlyCents(1000, "weekly")).toBe(4330);
    expect(normalizeToMonthlyCents(2000, "biweekly")).toBe(4334);
  });

  it("computes recurrence KPIs and due-soon count accurately", () => {
    const now = Date.parse("2026-12-26T12:00:00Z");
    const kpis = computeRecurrenceKpis(
      [
        {
          status: "active",
          billing_interval: "monthly",
          next_billing_date: "2026-12-29T12:00:00Z",
          service_packages: { price_cents: 15000 },
        },
        {
          status: "active",
          billing_interval: "quarterly",
          next_billing_date: "2027-02-01T12:00:00Z",
          service_packages: { price_cents: 30000 },
        },
        {
          status: "paused",
          billing_interval: "monthly",
          next_billing_date: "2026-12-27T12:00:00Z",
          service_packages: { price_cents: 10000 },
        },
        {
          status: "cancelled",
          billing_interval: "monthly",
          next_billing_date: null,
          service_packages: { price_cents: 9000 },
        },
      ],
      now,
    );

    expect(kpis).toEqual({
      totalCount: 4,
      activeCount: 2,
      pausedCount: 1,
      cancelledCount: 1,
      mrrCents: 25000,
      dueSoon7dCount: 1,
    });
  });

  it("computes recurring billing attempt KPIs", () => {
    const res = computeBillingAttemptsKpis([
      { status: "paid", amount_cents: 9900 },
      { status: "paid", amount_cents: 5000 },
      { status: "pending", amount_cents: 9900 },
      { status: "processing", amount_cents: 9900 },
      { status: "failed", amount_cents: 4500 },
    ]);

    expect(res).toEqual({
      totalCount: 5,
      pendingCount: 2,
      paidCount: 2,
      failedCount: 1,
      paidTotalCents: 14900,
      failedTotalCents: 4500,
    });
  });
});
