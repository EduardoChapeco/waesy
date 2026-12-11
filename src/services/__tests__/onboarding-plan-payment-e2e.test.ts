import { describe, expect, it, vi } from "vitest";
import {
  calculateStorePlanChargeCents,
  calculateVerticalPlanChargeCents,
  resolveStoreWorkspaceCapabilities,
  STORE_PLANS,
} from "@/lib/architecture/module-plan-governance";
import {
  activateStorePlanFromInvoice,
  buildPlanUpgradeNotes,
  parsePlanUpgradeIntentFromInvoice,
} from "@/services/plan-activation.server";

describe("Onboarding -> Planos -> Pagamento -> Ativação E2E", () => {
  it("não marca plano vertical pago como contratado em loja Free sem vertical_sku", () => {
    const freeBeautyStore = {
      id: "store-free-beauty",
      plan_tier: "free",
      subscription_tier: "free",
      subscription_status: "active",
      primary_niche_id: "beauty_salon",
      vertical_sku: null,
      enabled_modules: [],
      settings: {
        plan_tier: "free",
        pending_plan_upgrade: {
          target_tier: "starter",
          billing_cycle: "monthly",
          amount_cents: 9900,
          invoice_id: "inv-1",
        },
      },
    };

    const resolved = resolveStoreWorkspaceCapabilities(freeBeautyStore);
    expect(resolved.tier).toBe("free");
    expect(resolved.hasExplicitVerticalPlan).toBe(false);
    expect(resolved.activeModules).toEqual([]);
  });

  it("mantém paridade exata de valores entre Onboarding e Workspace", () => {
    expect(calculateStorePlanChargeCents("free", "monthly")).toBe(0);
    expect(calculateStorePlanChargeCents("starter", "monthly")).toBe(STORE_PLANS.starter.monthlyPriceCents);
    expect(calculateStorePlanChargeCents("starter", "annual")).toBe(
      Math.round(STORE_PLANS.starter.monthlyPriceCents * 12 * 0.85),
    );
    expect(calculateVerticalPlanChargeCents("waesy_salon_beauty", "monthly")).toBe(11900);
    expect(calculateVerticalPlanChargeCents("waesy_salon_beauty", "annual")).toBe(114000);
  });

  it("extrai intenção de upgrade de notes e fallback pending_plan_upgrade", () => {
    expect(
      parsePlanUpgradeIntentFromInvoice(
        buildPlanUpgradeNotes({ kind: "tier", targetTier: "professional", billingCycle: "annual" }),
      ),
    ).toEqual({
      kind: "tier",
      targetTier: "professional",
      billingCycle: "annual",
    });

    expect(parsePlanUpgradeIntentFromInvoice("upgrade_target_tier:starter")).toEqual({
      kind: "tier",
      targetTier: "starter",
      billingCycle: "monthly",
    });

    expect(
      parsePlanUpgradeIntentFromInvoice("upgrade_vertical_sku:waesy_salon_beauty|billing_cycle:annual"),
    ).toEqual({
      kind: "vertical",
      verticalSku: "waesy_salon_beauty",
      billingCycle: "annual",
    });

    expect(
      parsePlanUpgradeIntentFromInvoice(null, {
        target_tier: "enterprise",
        billing_cycle: "monthly",
        invoice_id: "inv-99",
      }, "inv-99"),
    ).toEqual({
      kind: "tier",
      targetTier: "enterprise",
      billingCycle: "monthly",
    });
  });

  it("ativa plano pago e limpa pending_plan_upgrade ao liquidar fatura", async () => {
    const storeRow = {
      id: "store-1",
      name: "Rafaella Beauty Studio",
      plan_tier: "free",
      subscription_tier: "free",
      subscription_status: "active",
      billing_cycle: "monthly",
      vertical_sku: null,
      primary_niche_id: "beauty_salon",
      enabled_niches: ["beauty_salon"],
      enabled_modules: [],
      settings: {
        plan_tier: "free",
        active_modules: [],
        pending_plan_upgrade: {
          target_tier: "starter",
          billing_cycle: "monthly",
          amount_cents: 9900,
          invoice_id: "inv-1",
        },
      },
    };

    let capturedUpdate: any = null;
    const mockDb = {
      from: (table: string) => {
        if (table === "stores") {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({ data: storeRow, error: null }),
              }),
            }),
            update: (payload: any) => {
              capturedUpdate = payload;
              return {
                eq: async () => ({ error: null }),
              };
            },
          };
        }
        return {
          insert: vi.fn(async () => ({ error: null })),
        };
      },
    };

    const res = await activateStorePlanFromInvoice(mockDb, {
      invoiceId: "inv-1",
      storeId: "store-1",
      notes: "upgrade_target_tier:starter|billing_cycle:monthly",
      actorRole: "payment_webhook",
    });

    expect(res.activated).toBe(true);
    expect(capturedUpdate).toBeTruthy();
    expect(capturedUpdate.plan_tier).toBe("starter");
    expect(capturedUpdate.subscription_tier).toBe("starter");
    expect(capturedUpdate.subscription_status).toBe("active");
    expect(capturedUpdate.enabled_modules).toContain("module_omnichannel_whatsapp");
    expect(capturedUpdate.settings.pending_plan_upgrade).toBeNull();
  });
});
