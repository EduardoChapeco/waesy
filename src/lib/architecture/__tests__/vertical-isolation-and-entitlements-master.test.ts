import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  isStoreModuleActive,
  isStorePlanExempt,
  COMMERCIAL_MODULE_CATALOG,
} from "@/lib/architecture/module-plan-governance";
import {
  checkStoreVerticalAccess,
  resolveStorePlanScope,
  resolveTargetVerticalFromPath,
} from "@/lib/architecture/vertical-entitlement";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { CANONICAL_VERTICAL_SUBSYSTEMS } from "@/lib/vertical-subsystems";

describe("Matriz Adversarial de Isolamento Vertical & Governança de Planos", () => {
  it("possui todos os 24 subsistemas canônicos registrados", () => {
    const ids = CANONICAL_VERTICAL_SUBSYSTEMS.map((s) => s.id);
    expect(ids.length).toBeGreaterThanOrEqual(24);
    for (const required of [
      "waesy", "explorer", "marketplace", "classificados", "noticias", "go", "places",
      "admin", "pro", "studio", "talk", "copilot",
      "turis", "wider", "wowbook", "eventio", "juris", "talentlink",
      "omnipage", "signflow", "autocenter", "imobiliaria", "store", "mercado",
    ]) {
      expect(ids).toContain(required);
    }
  });

  it("P0: impede escalada de privilégio de vertical_sku via baseTier.includedModules", () => {
    const turisStore = {
      plan_tier: "enterprise",
      vertical_sku: "waesy_tourism_pro",
      primary_niche_id: "tourism",
      settings: {},
    };
    expect(isStoreModuleActive(turisStore, "module_tourism_studio")).toBe(true);
    expect(isStoreModuleActive(turisStore, "module_ai_copilot_voice")).toBe(true);
    expect(isStoreModuleActive(turisStore, "module_food_delivery")).toBe(false);
    expect(isStoreModuleActive(turisStore, "module_ads_booster")).toBe(false);

    const salonStore = {
      plan_tier: "professional",
      vertical_sku: "waesy_salon_beauty",
      primary_niche_id: "beauty_salon",
      settings: {},
    };
    expect(isStoreModuleActive(salonStore, "module_omnichannel_whatsapp")).toBe(true);
    expect(isStoreModuleActive(salonStore, "module_financial_erp")).toBe(true);
    expect(isStoreModuleActive(salonStore, "module_ai_copilot_voice")).toBe(false);
    // Add-on explícito continua funcionando
    expect(
      isStoreModuleActive(
        { ...salonStore, settings: { active_modules: ["module_ai_copilot_voice"] } },
        "module_ai_copilot_voice",
      ),
    ).toBe(true);
  });

  it("P0: isStorePlanExempt não confia em flags mutáveis dentro de settings JSONB", () => {
    expect(
      isStorePlanExempt({
        plan_tier: "free",
        settings: {
          plan_tier: "master_full",
          master_license: true,
          license_type: "master",
          is_platform_demo: true,
          all_modules_enabled: true,
        },
      }),
    ).toBe(false);
    expect(isStorePlanExempt({ is_platform_root: true, settings: {} })).toBe(true);
    expect(isStorePlanExempt({ plan_tier: "master_full", settings: {} })).toBe(true);
  });

  it("P0: bloqueia plano gratuito com waesy_bundle_pro residual e assinatura cancelada/suspensa", () => {
    const freeBundle = { subscription_tier: "free", vertical_sku: "waesy_bundle_pro" };
    expect(resolveStorePlanScope(freeBundle).hasAllAccess).toBe(false);

    const cancelled = {
      subscription_tier: "enterprise",
      vertical_sku: "waesy_bundle_pro",
      subscription_status: "cancelled",
    };
    expect(checkStoreVerticalAccess(cancelled, { pathname: "/workspace/turismo" }).allowed).toBe(false);
  });

  it("P1: separa rotas Admin Master, OmniPage builder e Commerce core", () => {
    expect(resolveTargetVerticalFromPath("/workspace/master/influencers")).toBe("admin");
    expect(resolveTargetVerticalFromPath("/workspace/moderacao/kyc")).toBe("admin");
    expect(resolveTargetVerticalFromPath("/workspace/design-system")).toBe("admin");
    expect(resolveTargetVerticalFromPath("/workspace/builder")).toBe("omnipage");
    expect(resolveTargetVerticalFromPath("/workspace/pdv")).toBe("commerce");
    expect(resolveTargetVerticalFromPath("/workspace/catalogo")).toBe("commerce");
    expect(resolveTargetVerticalFromPath("/workspace/pedidos")).toBe("commerce");

    // Admin Master routes blocked for regular store
    expect(
      checkStoreVerticalAccess(
        { subscription_tier: "enterprise", vertical_sku: "waesy_bundle_pro" },
        { pathname: "/workspace/moderacao" },
      ).allowed,
    ).toBe(false);

    // Salão de beleza pode acessar /workspace/reservas mas não /workspace/turismo nem /workspace/copilot sem add-on
    const beauty = {
      name: "Rafaella Beauty Studio",
      subscription_tier: "professional",
      vertical_sku: "waesy_salon_beauty",
    };
    expect(resolveUnifiedNicheId(beauty)).toBe("beauty_salon");
    expect(checkStoreVerticalAccess(beauty, { pathname: "/workspace/reservas" }).allowed).toBe(true);
    expect(checkStoreVerticalAccess(beauty, { pathname: "/workspace/turismo" }).allowed).toBe(false);
    expect(checkStoreVerticalAccess(beauty, { pathname: "/workspace/copilot" }).allowed).toBe(false);
  });

  it("P1: module_food_delivery inclui gastronomy em applicableVerticals", () => {
    expect(COMMERCIAL_MODULE_CATALOG.module_food_delivery.applicableVerticals).toContain("gastronomy");
  });

  it("P0: getStoreActiveModules exige assertStoreAccess e não libera todos os módulos para array", () => {
    const src = fs.readFileSync(path.resolve("src/services/modules.functions.ts"), "utf8");
    expect(src).toContain("assertStoreAccess(identity,");
    expect(src).toContain("Array.isArray(rawStoreModules)");
    expect(src).not.toContain('activeMap[m.module_key] = true;\n        }');
  });

  it("P1: admin-master.modulos renderiza cards de VERTICAL_PLAN_CATALOG dinamicamente", () => {
    const src = fs.readFileSync(path.resolve("src/routes/admin-master.modulos.tsx"), "utf8");
    expect(src).toContain("Object.values(VERTICAL_PLAN_CATALOG).map");
    expect(src).not.toContain("R$ 99/mês + R$ 0,99");
  });

  it("P0/P1 Wave 5: cookies com Domain canônico, anual SSOT no onboarding e zero leaks Waesy em WhatsApp/PDV", () => {
    const authCallback = fs.readFileSync(path.resolve("src/routes/api.auth.callback.ts"), "utf8");
    expect(authCallback).toContain("resolveCanonicalCookieDomain");

    const authFn = fs.readFileSync(path.resolve("src/services/auth.functions.ts"), "utf8");
    expect(authFn).toContain("resolveCanonicalCookieDomain");

    const onboardingFn = fs.readFileSync(path.resolve("src/services/company-mvp.functions.ts"), "utf8");
    expect(onboardingFn).toContain("calculateStorePlanChargeCents(requestedTier, billingCycle)");

    const cotacoes = fs.readFileSync(path.resolve("src/routes/workspace.turismo.cotacoes.tsx"), "utf8");
    expect(cotacoes).not.toContain("no Waesy");

    const cozinha = fs.readFileSync(path.resolve("src/routes/workspace.pdv.cozinha.tsx"), "utf8");
    expect(cozinha).not.toContain("Waesy Cozinha Inteligente");

    const pdv = fs.readFileSync(path.resolve("src/routes/workspace.pdv.index.tsx"), "utf8");
    expect(pdv).not.toContain("Waesy Comércio Local");
  });

  it("P1/P2 Wave 6: collapse no header admin-master, zero Excelência Tour/Waesy em guia de embarque e SSR host em _store.cadastro", () => {
    const adminMaster = fs.readFileSync(path.resolve("src/routes/admin-master.tsx"), "utf8");
    expect(adminMaster).toContain("hidden waesy-expanded-flex size-11 min-w-11 min-h-11 rounded-xl items-center justify-center");

    const adminModulos = fs.readFileSync(path.resolve("src/routes/admin-master.modulos.tsx"), "utf8");
    expect(adminModulos).not.toContain("Excelência Tour");

    const embarques = fs.readFileSync(path.resolve("src/routes/workspace.turismo.embarques.tsx"), "utf8");
    expect(embarques).not.toContain("Waesy Turismo & Inteligência Operacional");
    expect(embarques).not.toContain("Waesy Travel Operations");

    const cadastro = fs.readFileSync(path.resolve("src/routes/_store.cadastro.tsx"), "utf8");
    expect(cadastro).toContain("getRequestHostFn");
    expect(cadastro).toContain("resolveSubsystemFromHost");
    expect(cadastro).toContain("brandHref={isDedicatedPortal ? \"/entrar\" : \"/\"}");

    const authSplit = fs.readFileSync(path.resolve("src/components/auth/auth-split-shell.tsx"), "utf8");
    expect(authSplit).toContain("to={(brandHref || backHref || \"/\") as any}");
  });
});
