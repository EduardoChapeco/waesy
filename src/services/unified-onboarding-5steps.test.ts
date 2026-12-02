import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveOnboardingPlanProvisioning,
  buildOnboardingStrategicArtifacts,
} from "@/services/company-mvp.functions";
import {
  STORE_PLANS,
  isStoreModuleActive,
  resolveStorePlanDefinition,
  resolveStoreWorkspaceCapabilities,
  assertStoreCustomDomainAllowed,
} from "@/lib/architecture/module-plan-governance";
import { canAccessModule, normalizeTierId } from "@/lib/multi-brand-engine";
import { getNicheOnboardingStepBlueprints, UNIFIED_NICHE_SPECS } from "@/lib/niches/niche-ssot";
import { parseOnboardingTargetRoute } from "@/routes/workspace.onboarding.index";

describe("Unified 5-Step Guided Onboarding & Zero-Trust Plan Governance", () => {
  it("garante que organizations nunca recebe coluna inexistente cnpj nos fluxos de onboarding", () => {
    const files = [
      "src/services/company-mvp.functions.ts",
      "src/services/onboarding.functions.ts",
      "src/services/enterprise-onboarding.functions.ts",
    ];

    for (const relPath of files) {
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      const orgInserts = src.match(/from\(["']organizations["']\)\s*\.insert\(([\s\S]*?)\)/g) || [];
      expect(orgInserts.length).toBeGreaterThan(0);
      for (const block of orgInserts) {
        expect(block).not.toContain("cnpj");
      }
    }
  });

  it("aplica limites reais no Plano Free (maxTeamMembers=1, allowsCustomDomain=false, módulos pagos bloqueados sem bypass)", () => {
    const prov = resolveOnboardingPlanProvisioning({
      selectedPlan: "free",
      nicheId: "tourism",
      requestedVerticalSku: "waesy_turis",
      adminTrialDays: 14, // Mesmo se houver trial global, escolha explícita do Free mantém Free
    });

    expect(prov.requestedTier).toBe("free");
    expect(prov.provisionedTier).toBe("free");
    expect(prov.subscriptionStatus).toBe("active");
    expect(prov.requiresCheckout).toBe(false);
    expect(prov.verticalSku).toBeNull();
    expect(prov.enabledModules).toEqual([]);
    expect(prov.allowsCustomDomain).toBe(false);
    expect(prov.maxStaffUsers).toBe(1);

    const freeStoreRecord = {
      id: "store-free-1",
      niche: "tourism",
      primary_niche_id: "tourism",
      plan_tier: prov.provisionedTier,
      subscription_tier: prov.provisionedTier,
      vertical_sku: prov.verticalSku,
      enabled_modules: prov.enabledModules,
      settings: {
        plan_tier: prov.provisionedTier,
        subscription_tier: prov.provisionedTier,
      },
    };

    const planDef = resolveStorePlanDefinition(freeStoreRecord);
    expect(planDef.tier).toBe("free");
    expect(planDef.maxStaffUsers).toBe(1);
    expect(planDef.allowsCustomDomain).toBe(false);

    const caps = resolveStoreWorkspaceCapabilities(freeStoreRecord);
    expect(caps.tier).toBe("free");
    expect(caps.limits.maxTeamMembers).toBe(1);
    expect(caps.allowsCustomDomain).toBe(false);
    expect(caps.activeModules).toEqual([]);

    // Módulos pagos estritamente bloqueados no Free
    expect(isStoreModuleActive(freeStoreRecord, "module_omnichannel_whatsapp")).toBe(false);
    expect(isStoreModuleActive(freeStoreRecord, "module_ai_copilot_voice")).toBe(false);
    expect(isStoreModuleActive(freeStoreRecord, "module_financial_erp")).toBe(false);
    expect(isStoreModuleActive(freeStoreRecord, "module_tourism_studio")).toBe(false);
    expect(isStoreModuleActive(freeStoreRecord, "module_ads_booster")).toBe(false);

    // Multi-brand engine também respeita o piso Free sem promover para starter/pro
    expect(normalizeTierId("free")).toBe("free");
    expect(
      canAccessModule(
        {
          subscription_tier: "free",
          vertical_sku: "waesy_turis",
          enabled_modules: [],
        },
        "tourism",
      ),
    ).toBe(false);

    // Domínio próprio bloqueado no Free e no Starter
    expect(() => assertStoreCustomDomainAllowed(freeStoreRecord)).toThrow(/Domínio próprio não está disponível/);
    expect(() =>
      assertStoreCustomDomainAllowed({
        plan_tier: "starter",
        subscription_tier: "starter",
      }),
    ).toThrow(/Domínio próprio não está disponível/);
  });

  it("exige checkout real para planos pagos quando não há trial do Admin Master, mantendo piso Free até confirmação do pagamento", () => {
    const provWithoutTrial = resolveOnboardingPlanProvisioning({
      selectedPlan: "professional",
      nicheVerticalSku: "waesy_turis",
      adminTrialDays: 0,
      billingCycle: "monthly",
    });

    expect(provWithoutTrial.requestedTier).toBe("professional");
    // Zero-Trust: enquanto a fatura não é paga, a loja opera no piso Free sem liberar módulos pagos
    expect(provWithoutTrial.provisionedTier).toBe("free");
    expect(provWithoutTrial.requiresCheckout).toBe(true);
    expect(provWithoutTrial.enabledModules).toEqual([]);
    expect(provWithoutTrial.verticalSku).toBeNull();
    expect(provWithoutTrial.allowsCustomDomain).toBe(false);
    expect(provWithoutTrial.maxStaffUsers).toBe(1);
    expect(provWithoutTrial.chargeAmountCents).toBe(STORE_PLANS.professional.monthlyPriceCents);

    // Ciclo anual aplica 15% de desconto sobre os 12 meses
    const provAnnual = resolveOnboardingPlanProvisioning({
      selectedPlan: "starter",
      adminTrialDays: 0,
      billingCycle: "annual",
    });
    expect(provAnnual.requiresCheckout).toBe(true);
    expect(provAnnual.chargeAmountCents).toBe(
      Math.round(STORE_PLANS.starter.monthlyPriceCents * 12 * 0.85),
    );

    // Quando o Admin Master habilita trial explícito (> 0 dias) e paymentMethod === "trial", provisiona como trialing com expiração controlada
    const provWithAdminTrial = resolveOnboardingPlanProvisioning({
      selectedPlan: "professional",
      paymentMethod: "trial",
      nicheVerticalSku: "waesy_turis",
      adminTrialDays: 7,
    });
    expect(provWithAdminTrial.provisionedTier).toBe("professional");
    expect(provWithAdminTrial.subscriptionStatus).toBe("trialing");
    expect(provWithAdminTrial.requiresCheckout).toBe(false);
    expect(provWithAdminTrial.trialEndsAt).toBeTruthy();
    expect(provWithAdminTrial.allowsCustomDomain).toBe(true);
    expect(provWithAdminTrial.maxStaffUsers).toBe(10);
    expect(provWithAdminTrial.verticalSku).toBe("waesy_turis");
    expect(provWithAdminTrial.enabledModules).toContain("module_omnichannel_whatsapp");
    expect(provWithAdminTrial.enabledModules).toContain("module_ai_copilot_voice");
  });

  it("constrói artefatos estratégicos completos para briefings, brand_dna_profiles, brand_kits, store_business_model_canvas e market_competitors", () => {
    const artifacts = buildOnboardingStrategicArtifacts({
      storeId: "store-tourism-1",
      companyName: "Excelência Tour SMO",
      nicheId: "tourism",
      nicheLabel: "Viagens e Turismo",
      city: "São Miguel do Oeste",
      state: "SC",
      bio: "Agência especializada em roteiros personalizados e viagens em grupo.",
      tagline: "Sua próxima grande viagem começa aqui",
      brandVoice: "Consultivo, acolhedor e confiável",
      moodboardStyle: "luxury_editorial",
      moodboardImages: [
        "https://cdn.waesy.com/mood1.jpg",
        "https://cdn.waesy.com/mood2.jpg",
      ],
      brandColors: {
        primary: "#0F172A",
        secondary: "#475569",
        accent: "#D97706",
      },
      brandTypography: {
        heading: "Playfair Display",
        body: "Plus Jakarta Sans",
      },
      logoUrl: "https://cdn.waesy.com/logo.png",
      bannerUrl: "https://cdn.waesy.com/banner.jpg",
      competitors: [
        "@cvcsaomiguel",
        "https://agenciaexemplo.com.br",
        "Roteiros do Sul Turismo",
        "Concorrente Extra Ignorado Acima de 3",
      ],
      briefing: {
        teamSize: "2 a 5 pessoas",
        monthlyVolumeBand: "R$ 15 mil a R$ 80 mil/mês",
        primaryGoals: ["Atrair novos clientes", "Ter aplicativo próprio da marca"],
        targetAudience: "Famílias e casais do Extremo Oeste de SC",
        averageTicket: "R$ 3.800",
        differentiators: "Suporte 24h durante toda a viagem",
        mainBottleneck: "Tempo gasto montando cotações manuais no WhatsApp",
        viabilitySnapshot: {
          city: "São Miguel do Oeste",
          state: "SC",
          population: 44872,
          populationFormatted: "44.872",
          gdpFormatted: "R$ 2,45 bi",
          perCapitaGdpEstimatedBrl: 54599,
          localDirectoryCount: 4,
          mappedCompetitorsCount: 3,
          source: "IBGE Censo 2022",
          summary: "Mercado regional aquecido com 44.872 hab. e alta demanda por pacotes personalizados.",
        },
      },
    });

    // 1. Briefing
    expect(artifacts.briefingRow.store_id).toBe("store-tourism-1");
    expect(artifacts.briefingRow.ideal_customer_profile.target_audience).toContain("Famílias e casais");
    expect(artifacts.briefingRow.ideal_customer_profile.average_ticket).toBe("R$ 3.800");
    expect(artifacts.briefingRow.competitors).toHaveLength(3);
    expect(artifacts.briefingRow.swot_opportunities[0]).toContain("44.872 hab.");

    // 2. Brand DNA Profile
    expect(artifacts.brandDnaRow.store_id).toBe("store-tourism-1");
    expect(artifacts.brandDnaRow.visual_style.moodboard_style).toBe("luxury_editorial");
    expect(artifacts.brandDnaRow.visual_style.moodboard_images).toHaveLength(2);
    expect(artifacts.brandDnaRow.typography).toEqual({
      heading: "Playfair Display",
      body: "Plus Jakarta Sans",
      mono: "JetBrains Mono, monospace",
    });

    // 3. Brand Kit
    expect(artifacts.brandKitRow.store_id).toBe("store-tourism-1");
    expect(artifacts.brandKitRow.brand_name).toBe("Excelência Tour SMO");
    expect(artifacts.brandKitRow.primary_color).toBe("#0F172A");
    expect(artifacts.brandKitRow.typography).toEqual({
      heading: "Playfair Display",
      body: "Plus Jakarta Sans",
    });

    // 4. Business Model Canvas (9 blocos Osterwalder)
    expect(artifacts.bmcRow.store_id).toBe("store-tourism-1");
    expect(artifacts.bmcRow.customer_segments.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.value_propositions.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.channels.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.customer_relationships.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.revenue_streams.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.key_resources.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.key_activities.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.key_partners.length).toBeGreaterThan(0);
    expect(artifacts.bmcRow.cost_structure.length).toBeGreaterThan(0);

    // 5. Market Competitors (máximo 3 concorrentes estruturados)
    expect(artifacts.competitorRows).toHaveLength(3);
    expect(artifacts.competitorRows[0].instagram_handle).toBe("@cvcsaomiguel");
    expect(artifacts.competitorRows[1].website_url).toBe("https://agenciaexemplo.com.br");
  });

  it("isola estritamente o checklist pós-cadastro por nicho e valida todos os targetRoute (?tab=checkout, ?tab=contato, ?tab=politicas)", () => {
    const tourismSteps = getNicheOnboardingStepBlueprints("tourism");
    const tourismIds = tourismSteps.map((s) => s.id);

    expect(tourismIds).toContain("payment");
    expect(tourismIds).toContain("address");
    expect(tourismIds).toContain("policies");
    expect(tourismIds).not.toContain("shipping");

    for (const step of tourismSteps) {
      expect(step.label).not.toMatch(/Frete|Mercadoria|Tamanho\/Cor/i);
      const parsed = parseOnboardingTargetRoute(step.targetRoute);
      expect(parsed.to.startsWith("/workspace")).toBe(true);
    }

    const paymentStep = tourismSteps.find((s) => s.id === "payment")!;
    expect(parseOnboardingTargetRoute(paymentStep.targetRoute)).toEqual({
      to: "/workspace/configuracoes",
      search: { tab: "checkout" },
    });

    const addressStep = tourismSteps.find((s) => s.id === "address")!;
    expect(parseOnboardingTargetRoute(addressStep.targetRoute)).toEqual({
      to: "/workspace/configuracoes",
      search: { tab: "contato" },
    });

    const policiesStep = tourismSteps.find((s) => s.id === "policies")!;
    expect(parseOnboardingTargetRoute(policiesStep.targetRoute)).toEqual({
      to: "/workspace/configuracoes",
      search: { tab: "politicas" },
    });

    // Todos os 21 nichos do SSOT possuem blueprint válido sem mistura semântica
    for (const nicheId of Object.keys(UNIFIED_NICHE_SPECS)) {
      const steps = getNicheOnboardingStepBlueprints(nicheId);
      expect(steps.length).toBeGreaterThanOrEqual(8);
    }
  });

  it("unifica /onboarding/empresa, /criar-negocio e /criar-negocio/avancado sob o fluxo guiado em 5 etapas sem nomes internos de produto", () => {
    const fastSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/onboarding/fast-company-onboarding.tsx"),
      "utf8",
    );
    const empresaSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/onboarding.empresa.tsx"),
      "utf8",
    );
    const criarSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/_store.criar-negocio.tsx"),
      "utf8",
    );
    const criarAvancadoSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/_store.criar-negocio.avancado.tsx"),
      "utf8",
    );
    const previewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/onboarding/live-company-preview.tsx"),
      "utf8",
    );

    expect(fastSrc).toContain("getOnboardingPlanCatalogFn");
    expect(fastSrc).toContain("getOnboardingViabilityPreviewFn");
    expect(fastSrc).toContain("analyzeOnboardingMoodboardFn");
    expect(fastSrc).toContain("OnboardingMapPicker");
    expect(fastSrc).toContain("LiveCompanyPreview");
    expect(fastSrc).toContain("TemplateWireframePreview");
    expect(fastSrc).toContain("BRANDED_APP_TEMPLATE_OPTIONS");
    expect(fastSrc).toContain("STORE_PLANS");
    expect(fastSrc).toContain("/workspace/onboarding");
    expect(fastSrc).not.toContain("Waesy Pro");
    expect(fastSrc).not.toContain("Waesy Talk");

    expect(previewSrc).toContain("MOBILE_STAGE_WIDTH = 390");
    expect(previewSrc).toContain("DESKTOP_STAGE_WIDTH = 1280");

    expect(empresaSrc).toContain("FastCompanyOnboarding");
    expect(empresaSrc).toContain("/workspace/onboarding");
    expect(criarSrc).toContain("UnifiedCriarNegocioView");
    expect(criarSrc).toContain("FastCompanyOnboarding");
    expect(criarSrc).toContain("/workspace/onboarding");
    expect(criarSrc).not.toContain("function CriarNegocioPage");
    expect(criarAvancadoSrc).toContain("UnifiedCriarNegocioAvancadoView");
    expect(criarAvancadoSrc).toContain("FastCompanyOnboarding");
    expect(criarAvancadoSrc).toContain("/workspace/onboarding");
    expect(criarAvancadoSrc).not.toContain("function CriarNegocioPage");
  });
});
