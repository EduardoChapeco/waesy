import { describe, it, expect } from "vitest";
import {
  COMMERCIAL_MODULE_CATALOG,
  PUBLIC_STORE_PLAN_TIERS,
  STORE_PLANS,
  getStorePlanPricing,
  isStorePlanExempt,
  calculateStorePlanChargeCents,
  calculateStoreMonthlyPlanTotalCents,
  isStoreModuleActive,
  assertStoreModuleAccess,
} from "./module-plan-governance";

describe("Governança de Planos e Módulos por Vertical (Multi-Tenant)", () => {
  it("contém catálogo comercial com todos os 6 módulos previstos", () => {
    const modules = Object.keys(COMMERCIAL_MODULE_CATALOG);
    expect(modules).toContain("module_omnichannel_whatsapp");
    expect(modules).toContain("module_ai_copilot_voice");
    expect(modules).toContain("module_financial_erp");
    expect(modules).toContain("module_tourism_studio");
    expect(modules).toContain("module_food_delivery");
    expect(modules).toContain("module_ads_booster");
  });

  it("verifica módulos inclusos no plano professional", () => {
    const store = { plan_tier: "professional", settings: {} };
    expect(isStoreModuleActive(store, "module_omnichannel_whatsapp")).toBe(true);
    expect(isStoreModuleActive(store, "module_ai_copilot_voice")).toBe(true);
    expect(isStoreModuleActive(store, "module_financial_erp")).toBe(true);
    // Módulos verticais (turismo / food delivery) ficam isolados por nicho/SKU no plano professional
    expect(isStoreModuleActive(store, "module_tourism_studio")).toBe(false);
    expect(
      isStoreModuleActive(
        { plan_tier: "professional", business_type: "tourism", vertical_sku: "waesy_tourism_pro", settings: {} },
        "module_tourism_studio",
      ),
    ).toBe(true);
    expect(isStoreModuleActive(store, "module_food_delivery")).toBe(false);
  });

  it("permite ativação avulsa de módulo via settings.active_modules (Add-on)", () => {
    const store = {
      plan_tier: "starter",
      settings: {
        active_modules: ["module_ai_copilot_voice"],
      },
    };
    expect(isStoreModuleActive(store, "module_omnichannel_whatsapp")).toBe(true); // incluso no starter
    expect(isStoreModuleActive(store, "module_ai_copilot_voice")).toBe(true); // contratado como addon
    expect(isStoreModuleActive(store, "module_financial_erp")).toBe(false); // não contratado
  });

  it("dispara erro defensivo em assertStoreModuleAccess quando módulo não está contratado", () => {
    const store = { plan_tier: "free", settings: {} };
    expect(() => assertStoreModuleAccess(store, "module_ai_copilot_voice")).toThrow(
      /não está ativo no plano da sua loja/
    );
  });

  it("libera todos os módulos para plano enterprise", () => {
    const store = { plan_tier: "enterprise", settings: {} };
    expect(isStoreModuleActive(store, "module_omnichannel_whatsapp")).toBe(true);
    expect(isStoreModuleActive(store, "module_ai_copilot_voice")).toBe(true);
    expect(isStoreModuleActive(store, "module_financial_erp")).toBe(true);
    expect(isStoreModuleActive(store, "module_tourism_studio")).toBe(true);
    expect(isStoreModuleActive(store, "module_food_delivery")).toBe(true);
    expect(isStoreModuleActive(store, "module_ads_booster")).toBe(true);
  });

  it("define Básico Inicial (R$ 19,90 mensal / R$ 9,90 anual 50% OFF), Ultra Básico (R$ 49,90) e Licença Padrão (R$ 99,00)", () => {
    expect(STORE_PLANS.basic.monthlyPriceCents).toBe(1990);
    expect(getStorePlanPricing("basic", "annual")).toMatchObject({
      effectiveMonthlyPriceCents: 990,
      discountPercent: 50,
    });
    expect(calculateStorePlanChargeCents("basic", "annual")).toBe(990 * 12);

    expect(STORE_PLANS.ultra_basic.monthlyPriceCents).toBe(4990);
    expect(getStorePlanPricing("ultra_basic", "annual")).toMatchObject({
      effectiveMonthlyPriceCents: 3990,
      discountPercent: 20,
    });

    expect(STORE_PLANS.starter.name).toBe("Licença Padrão");
    expect(STORE_PLANS.starter.monthlyPriceCents).toBe(9900);
    expect(PUBLIC_STORE_PLAN_TIERS).not.toContain("master_full");
  });

  it("libera Modo Full (Admin Master) a R$ 0,00 com isenção total e todos os módulos", () => {
    const store = { plan_tier: "master_full", settings: {} };
    expect(STORE_PLANS.master_full.adminOnly).toBe(true);
    expect(STORE_PLANS.master_full.isLicenseGrant).toBe(true);
    expect(isStorePlanExempt(store)).toBe(true);
    expect(calculateStoreMonthlyPlanTotalCents(store)).toBe(0);
    expect(calculateStorePlanChargeCents("master_full", "monthly")).toBe(0);
    expect(isStoreModuleActive(store, "module_ads_booster")).toBe(true);
    expect(isStoreModuleActive(store, "module_ai_copilot_voice")).toBe(true);
  });
});
