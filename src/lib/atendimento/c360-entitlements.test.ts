import { describe, expect, it } from "vitest";
import {
  getCoreOnlyC360Entitlements,
  resolveC360Entitlements,
} from "./c360-entitlements";
import { resolveSubsystemFromHost } from "@/lib/vertical-subsystems";
import { buildEntityTraceHash } from "@/lib/entity-trace-hash";
import { normalizeClientAccessCode } from "@/lib/branded-app-links";

describe("resolveC360Entitlements — Zero-Trust Plan Isolation", () => {
  it("isolates talk.waesy.com.br standalone even when store name mentions tourism", () => {
    const ent = resolveC360Entitlements({
      name: "Excelência Tour Viagens LTDA",
      brand_origin: "talk",
      plan_tier: "starter",
      subscription_tier: "starter",
      subscription_status: "active",
      primary_niche_id: "talk",
      enabled_modules: ["module_omnichannel_whatsapp"],
      settings: { active_modules: [] },
    });

    expect(ent.planScope).toBe("talk");
    expect(ent.hasAllAccess).toBe(false);
    expect(ent.modules.omnichannelWhatsapp).toBe(true);
    expect(ent.modules.aiCopilotVoice).toBe(false);
    expect(ent.modules.financialErp).toBe(false);
    expect(ent.modules.commercialQuotes).toBe(false);
    expect(ent.modules.tourismStudio).toBe(false);
    expect(ent.modules.foodDelivery).toBe(false);
    expect(ent.modules.signflow).toBe(false);
    expect(ent.modules.omnipage).toBe(false);
    expect(ent.modules.brandedApp).toBe(false);
    expect(ent.verticals.tourism).toBe(false);
    expect(ent.verticals.commerceOrders).toBe(false);
    expect(ent.verticals.appointments).toBe(false);
    expect(ent.verticals.clinicalRecords).toBe(false);
  });

  it("enables add-ons explicitly contracted on talk standalone", () => {
    const ent = resolveC360Entitlements({
      brand_origin: "talk",
      plan_tier: "starter",
      subscription_status: "active",
      settings: {
        active_modules: ["module_ai_copilot_voice", "module_financial_erp", "signflow", "branded_app"],
      },
    });

    expect(ent.planScope).toBe("talk");
    expect(ent.modules.aiCopilotVoice).toBe(true);
    expect(ent.modules.financialErp).toBe(true);
    expect(ent.modules.commercialQuotes).toBe(true);
    expect(ent.modules.signflow).toBe(true);
    expect(ent.modules.brandedApp).toBe(true);
    expect(ent.verticals.tourism).toBe(false);
    expect(ent.verticals.commerceOrders).toBe(false);
    expect(ent.verticals.clinicalRecords).toBe(false);
  });

  it("grants tourism only to tourism standalone without leaking delivery or clinical records", () => {
    const ent = resolveC360Entitlements({
      brand_origin: "turis",
      vertical_sku: "waesy_tourism_pro",
      plan_tier: "professional",
      subscription_status: "active",
      primary_niche_id: "tourism",
    });

    expect(ent.planScope).toBe("tourism");
    expect(ent.hasAllAccess).toBe(false);
    expect(ent.verticals.tourism).toBe(true);
    expect(ent.modules.signflow).toBe(true);
    expect(ent.modules.brandedApp).toBe(true);
    expect(ent.verticals.commerceOrders).toBe(false);
    expect(ent.verticals.appointments).toBe(false);
    expect(ent.verticals.clinicalRecords).toBe(false);
  });

  it("grants clinical records to health clinic SKU but not to barbershop", () => {
    const clinic = resolveC360Entitlements({
      brand_origin: "wowbook",
      vertical_sku: "waesy_health_clinic",
      plan_tier: "professional",
      subscription_status: "active",
      primary_niche_id: "healthcare",
    });
    expect(clinic.verticals.appointments).toBe(true);
    expect(clinic.verticals.clinicalRecords).toBe(true);
    expect(clinic.verticals.tourism).toBe(false);

    const barber = resolveC360Entitlements({
      brand_origin: "wowbook",
      vertical_sku: "waesy_barbershop",
      plan_tier: "starter",
      subscription_status: "active",
      primary_niche_id: "barbershop",
    });
    expect(barber.verticals.appointments).toBe(true);
    expect(barber.verticals.clinicalRecords).toBe(false);
    expect(barber.verticals.tourism).toBe(false);
  });

  it("grants commerceOrders to gastronomy standalone without leaking tourism or clinical", () => {
    const ent = resolveC360Entitlements({
      brand_origin: "wider",
      vertical_sku: "waesy_gastro_delivery",
      plan_tier: "starter",
      subscription_status: "active",
      primary_niche_id: "gastronomy",
    });

    expect(ent.planScope).toBe("gastronomy");
    expect(ent.verticals.commerceOrders).toBe(true);
    expect(ent.verticals.tourism).toBe(false);
    expect(ent.verticals.appointments).toBe(false);
    expect(ent.verticals.clinicalRecords).toBe(false);
  });

  it("grants full access to pro/enterprise bundle and master exempt license", () => {
    const bundle = resolveC360Entitlements({
      vertical_sku: "waesy_bundle_pro",
      plan_tier: "enterprise",
      subscription_status: "active",
    });
    expect(bundle.hasAllAccess).toBe(true);
    expect(bundle.verticals.tourism).toBe(true);
    expect(bundle.verticals.commerceOrders).toBe(true);
    expect(bundle.verticals.appointments).toBe(true);
    expect(bundle.verticals.clinicalRecords).toBe(true);

    const master = resolveC360Entitlements({
      is_platform_root: true,
      settings: { master_license: true },
    });
    expect(master.isExempt).toBe(true);
    expect(master.hasAllAccess).toBe(true);
  });

  it("falls back to core-only entitlements when cache lacks entitlements", () => {
    const ent = getCoreOnlyC360Entitlements();
    expect(ent.hasAllAccess).toBe(false);
    expect(ent.modules.omnichannelWhatsapp).toBe(true);
    expect(ent.modules.aiCopilotVoice).toBe(false);
    expect(ent.modules.financialErp).toBe(false);
    expect(ent.modules.commercialQuotes).toBe(false);
    expect(ent.modules.brandedApp).toBe(false);
    expect(ent.verticals.tourism).toBe(false);
    expect(ent.verticals.commerceOrders).toBe(false);
  });

  it("resolves task.waesy.com.br as an alias of talk subsystem with waesy_talk SKU", () => {
    const sub = resolveSubsystemFromHost("task.waesy.com.br");
    expect(sub?.id).toBe("talk");
    expect(sub?.primaryNicheId).toBe("talk");
    expect(sub?.defaultVerticalSku).toBe("waesy_talk");
    expect(sub?.modulesIncluded).not.toContain("voice_ptt");
  });

  it("preserves #GRP- and #CNL- trace hashes without CLI- double prefix", () => {
    expect(buildEntityTraceHash("group", "1203630001")).toMatch(/^#GRP-/);
    expect(buildEntityTraceHash("channel", "1203630002")).toMatch(/^#CNL-/);
    expect(buildEntityTraceHash("customer", "GRP-1234")).toBe("#GRP-1234");
    expect(buildEntityTraceHash("customer", "CNL-9999")).toBe("#CNL-9999");
    expect(normalizeClientAccessCode("GRP-1234")).toBe("GRP-1234");
    expect(normalizeClientAccessCode("CNL-9999")).toBe("CNL-9999");
    expect(normalizeClientAccessCode("4158")).toBe("CLI-4158");
  });
});
