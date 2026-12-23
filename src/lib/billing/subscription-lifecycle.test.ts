import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLATFORM_BILLING_POLICY,
  evaluateStoreSubscriptionAccess,
  isSubscriptionAllowedPath,
  resolvePlatformBillingPolicy,
} from "./subscription-lifecycle";
import {
  assertStoreEntitlement,
  isStoreModuleActive,
  resolveStoreWorkspaceCapabilities,
} from "@/lib/architecture/module-plan-governance";
import { canAccessModule, canAccessWorkspaceGroup } from "@/lib/multi-brand-engine";

const NOW_2026_12_23 = Date.parse("2026-12-23T12:00:00.000Z");

describe("SSOT — Ciclo de Vida de Trial, Expirações e Bloqueios", () => {
  it("bloqueia imediatamente o cenário real: trial expirado em 05/12/2026 avaliado em 23/12/2026", () => {
    const store = {
      id: "store-excelencia",
      name: "EXCELENCIA TOUR",
      slug: "excelencia-tour",
      plan_tier: "enterprise",
      subscription_status: "trialing",
      trial_ends_at: "2026-12-05T00:00:00.000Z",
      vertical_sku: "waesy_tourism_pro",
      settings: {},
    };

    const evaluation = evaluateStoreSubscriptionAccess(store, { nowMs: NOW_2026_12_23 });
    expect(evaluation.state).toBe("trial_expired");
    expect(evaluation.isBlocked).toBe(true);
    expect(evaluation.isTrial).toBe(true);
    expect(evaluation.isTrialExpired).toBe(true);
    expect(evaluation.daysExpired).toBeGreaterThanOrEqual(18);
    expect(evaluation.bannerTone).toBe("destructive");
    expect(evaluation.blockType).toBe("trial_expired");
    expect(evaluation.ctaTo).toBe("/workspace/configuracoes/planos/escolher");
  });

  it("respeita janela de carência pós-trial antes de bloquear", () => {
    const store = {
      subscription_status: "trialing",
      trial_ends_at: "2026-12-21T12:00:00.000Z",
      settings: {},
    };
    const inGrace = evaluateStoreSubscriptionAccess(store, {
      nowMs: NOW_2026_12_23,
      policy: { trialGraceDays: 5 },
    });
    expect(inGrace.state).toBe("trial_grace");
    expect(inGrace.isGracePeriod).toBe(true);
    expect(inGrace.isBlocked).toBe(false);
    expect(inGrace.bannerTone).toBe("destructive");

    const pastGrace = evaluateStoreSubscriptionAccess(store, {
      nowMs: NOW_2026_12_23,
      policy: { trialGraceDays: 1 },
    });
    expect(pastGrace.state).toBe("trial_expired");
    expect(pastGrace.isBlocked).toBe(true);
  });

  it("sinaliza trial ativo e trial encerrando nos últimos 3 dias", () => {
    const active = evaluateStoreSubscriptionAccess(
      { subscription_status: "trialing", trial_ends_at: "2027-01-02T12:00:00.000Z", settings: {} },
      { nowMs: NOW_2026_12_23 },
    );
    expect(active.state).toBe("trial_active");
    expect(active.isBlocked).toBe(false);
    expect(active.bannerTone).toBe("warning");
    expect(active.daysRemaining).toBe(10);

    const soon = evaluateStoreSubscriptionAccess(
      { subscription_status: "trialing", trial_ends_at: "2026-12-25T12:00:00.000Z", settings: {} },
      { nowMs: NOW_2026_12_23 },
    );
    expect(soon.state).toBe("trial_expiring_soon");
    expect(soon.isBlocked).toBe(false);
    expect(soon.bannerTone).toBe("destructive");
    expect(soon.daysRemaining).toBe(2);
  });

  it("bloqueia inadimplência manual, cancelamento e fatura vencida fora da carência", () => {
    const debtBlocked = evaluateStoreSubscriptionAccess(
      {
        subscription_status: "active",
        settings: { blocked_due_to_debt: true, debt_block_reason: "Fatura em aberto" },
      },
      { nowMs: NOW_2026_12_23 },
    );
    expect(debtBlocked.isBlocked).toBe(true);
    expect(debtBlocked.state).toBe("past_due_blocked");

    const cancelled = evaluateStoreSubscriptionAccess(
      { subscription_status: "cancelled", settings: {} },
      { nowMs: NOW_2026_12_23 },
    );
    expect(cancelled.isBlocked).toBe(true);
    expect(cancelled.state).toBe("cancelled");

    const overdueGrace = evaluateStoreSubscriptionAccess(
      { subscription_status: "active", settings: {} },
      { nowMs: NOW_2026_12_23, hasOverdueInvoice: true, overdueDays: 3, policy: { invoiceOverdueGraceDays: 5 } },
    );
    expect(overdueGrace.state).toBe("past_due_grace");
    expect(overdueGrace.isBlocked).toBe(false);

    const overdueBlocked = evaluateStoreSubscriptionAccess(
      { subscription_status: "active", settings: {} },
      { nowMs: NOW_2026_12_23, hasOverdueInvoice: true, overdueDays: 7, policy: { invoiceOverdueGraceDays: 5 } },
    );
    expect(overdueBlocked.state).toBe("past_due_blocked");
    expect(overdueBlocked.isBlocked).toBe(true);
  });

  it("mantém isenção apenas por flags legítimas de banco e nunca por slug", () => {
    const rootStore = {
      is_platform_root: true,
      subscription_status: "trialing",
      trial_ends_at: "2020-01-01T00:00:00.000Z",
    };
    expect(evaluateStoreSubscriptionAccess(rootStore, { nowMs: NOW_2026_12_23 }).isBlocked).toBe(false);
    expect(evaluateStoreSubscriptionAccess(rootStore, { nowMs: NOW_2026_12_23 }).state).toBe("exempt");

    const spoofed = {
      slug: "excelencia-tour-smo",
      subscription_status: "trialing",
      trial_ends_at: "2020-01-01T00:00:00.000Z",
      settings: {},
    };
    expect(evaluateStoreSubscriptionAccess(spoofed, { nowMs: NOW_2026_12_23 }).isBlocked).toBe(true);
  });

  it("propaga bloqueio de trial expirado para module-plan-governance e multi-brand-engine", () => {
    const expiredStore = {
      id: "store-exp",
      plan_tier: "enterprise",
      subscription_status: "trialing",
      trial_ends_at: "2020-01-01T00:00:00.000Z",
      vertical_sku: "waesy_tourism_pro",
      enabled_modules: ["module_tourism_studio", "tourism"],
      settings: {},
    };
    expect(isStoreModuleActive(expiredStore, "module_tourism_studio")).toBe(false);
    expect(resolveStoreWorkspaceCapabilities(expiredStore).isSuspended).toBe(true);
    expect(() => assertStoreEntitlement(expiredStore, { capability: "tourism_ops" })).toThrow(/expirado|teste/i);
    expect(canAccessModule(expiredStore, "tourism")).toBe(false);
    expect(canAccessWorkspaceGroup(expiredStore, "overview")).toBe(false);
  });

  it("libera exclusivamente rotas de regularização na whitelist anti-lockout", () => {
    expect(isSubscriptionAllowedPath("/workspace/configuracoes/planos")).toBe(true);
    expect(isSubscriptionAllowedPath("/workspace/configuracoes/planos/escolher")).toBe(true);
    expect(isSubscriptionAllowedPath("/workspace/configuracoes/planos/modulos")).toBe(true);
    expect(isSubscriptionAllowedPath("/workspace/financeiro/faturas")).toBe(true);
    expect(isSubscriptionAllowedPath("/workspace/configuracoes/sessoes")).toBe(true);
    expect(isSubscriptionAllowedPath("/workspace/suporte")).toBe(true);
    expect(isSubscriptionAllowedPath("/auth/portal-selector")).toBe(true);

    expect(isSubscriptionAllowedPath("/workspace")).toBe(false);
    expect(isSubscriptionAllowedPath("/workspace/turismo/grupos")).toBe(false);
    expect(isSubscriptionAllowedPath("/workspace/pdv")).toBe(false);
  });

  it("resolve política global com retrocompatibilidade para onboarding_trial_days", () => {
    const legacy = resolvePlatformBillingPolicy({ onboarding_trial_days: 14 });
    expect(legacy.onboardingTrialDays).toBe(14);
    expect(legacy.invoiceOverdueGraceDays).toBe(DEFAULT_PLATFORM_BILLING_POLICY.invoiceOverdueGraceDays);

    const custom = resolvePlatformBillingPolicy({
      onboarding_trial_days: 14,
      billing_policy: {
        onboardingTrialDays: 7,
        trialGraceDays: 3,
        invoiceOverdueGraceDays: 10,
        autoBlockOnTrialExpired: false,
      },
    });
    expect(custom.onboardingTrialDays).toBe(7);
    expect(custom.trialGraceDays).toBe(3);
    expect(custom.invoiceOverdueGraceDays).toBe(10);
    expect(custom.autoBlockOnTrialExpired).toBe(false);
  });
});
