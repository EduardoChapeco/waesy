import { describe, expect, it } from "vitest";
import { saveStoreSettingsSchema } from "@/services/store.functions";
import {
  getScopedCommercialModulesForStore,
  getScopedVerticalPlansForStore,
} from "@/lib/architecture/module-plan-governance";

describe("B2B Corporativo e Isolamento Vertical de Planos/Módulos", () => {
  it("preserva corporate_b2b e canais de turismo em order_types e orderTypes no saveStoreSettingsSchema", () => {
    const parsed = saveStoreSettingsSchema.safeParse({
      name: "Excelência Tour",
      order_types: {
        delivery: true,
        takeout: true,
        dine_in: true,
        in_person: true,
        remote_online: true,
        auto_checkout: true,
        corporate_b2b: true,
      },
      orderTypes: {
        delivery: false,
        takeout: false,
        dine_in: true,
        corporate_b2b: true,
      },
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.order_types?.corporate_b2b).toBe(true);
    expect(parsed.data.order_types?.in_person).toBe(true);
    expect(parsed.data.order_types?.remote_online).toBe(true);
    expect(parsed.data.order_types?.auto_checkout).toBe(true);
    expect(parsed.data.orderTypes?.corporate_b2b).toBe(true);
  });

  it("isola planos verticais para agência de turismo (sem vazar Salão, Barbearia, Food, Oficina, etc.)", () => {
    const tourismStore = {
      id: "store-turis-1",
      vertical_sku: "waesy_tourism_pro",
      primary_niche_id: "tourism",
      enabled_niches: ["tourism"],
      plan_tier: "enterprise",
      subscription_status: "exempt",
    };

    const scopedPlans = getScopedVerticalPlansForStore(tourismStore);
    const skus = scopedPlans.map((p) => p.sku);

    expect(skus).toEqual(["waesy_tourism_pro", "waesy_bundle_pro"]);
    expect(skus).not.toContain("waesy_salon_beauty");
    expect(skus).not.toContain("waesy_barbershop");
    expect(skus).not.toContain("waesy_gastro_delivery");
    expect(skus).not.toContain("waesy_automotive_workshop");
    expect(skus).not.toContain("waesy_health_clinic");
  });

  it("filtra módulos comerciais aplicáveis à vertical de turismo (omite module_food_delivery)", () => {
    const tourismStore = {
      id: "store-turis-1",
      vertical_sku: "waesy_tourism_pro",
      primary_niche_id: "tourism",
      enabled_niches: ["tourism"],
      plan_tier: "enterprise",
      subscription_status: "exempt",
    };

    const scopedModules = getScopedCommercialModulesForStore(tourismStore);
    const moduleIds = scopedModules.map((m) => m.id);

    expect(moduleIds).toContain("module_tourism_studio");
    expect(moduleIds).toContain("module_omnichannel_whatsapp");
    expect(moduleIds).toContain("module_ai_copilot_voice");
    expect(moduleIds).toContain("module_financial_erp");
    expect(moduleIds).toContain("module_ads_booster");
    expect(moduleIds).not.toContain("module_food_delivery");
  });

  it("exibe apenas waesy_bundle_pro e todos os módulos quando a empresa já está no Ecossistema Full", () => {
    const fullStore = {
      id: "store-full-1",
      vertical_sku: "waesy_bundle_pro",
      primary_niche_id: "retail",
      plan_tier: "enterprise",
    };

    const scopedPlans = getScopedVerticalPlansForStore(fullStore);
    const scopedModules = getScopedCommercialModulesForStore(fullStore);

    expect(scopedPlans.map((p) => p.sku)).toEqual(["waesy_bundle_pro"]);
    expect(scopedModules.map((m) => m.id)).toContain("module_food_delivery");
    expect(scopedModules.map((m) => m.id)).toContain("module_tourism_studio");
  });
});
