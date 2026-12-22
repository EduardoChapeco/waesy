import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { Scissors } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  getOnboardingNicheCopy,
  getOnboardingPresetPalette,
  resolveDefaultTemplateForCategory,
  resolveInitialQuickCategory,
  resolveOnboardingBrandHeader,
  resolveVerticalPresetForOnboarding,
} from "@/lib/onboarding/niche-onboarding-defaults";
import { LiveCompanyPreview } from "@/components/onboarding/live-company-preview";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { from: vi.fn() },
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDb,
  getAnonServerClient: () => mockDb,
}));

vi.mock("@/lib/logger", () => ({
  logSystemError: vi.fn(),
}));

vi.mock("@/lib/server-access", () => ({
  getSSRClient: vi.fn(),
  getServerIdentity: vi.fn(),
  assertStoreAccess: vi.fn(),
  MANAGER_ROLES: ["owner", "admin", "manager"],
}));

import { provisionDefaultBrandedAppForStore } from "@/services/branded-app.functions";

describe("Onboarding ↔ Branded App Vertical Parity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolveInitialQuickCategory cobre todas as verticais e nichos canônicos sem cair em turismo", () => {
    expect(resolveInitialQuickCategory("wowbook", "beauty_salon")).toBe("salao");
    expect(resolveInitialQuickCategory("wowbook", undefined)).toBe("salao");
    expect(resolveInitialQuickCategory(undefined, "beauty_salon")).toBe("salao");
    expect(resolveInitialQuickCategory(undefined, "barbershop")).toBe("barbearia");
    expect(resolveInitialQuickCategory(undefined, "aesthetics_clinic")).toBe("clinica");
    expect(resolveInitialQuickCategory("turis", "tourism")).toBe("turismo");
    expect(resolveInitialQuickCategory("wider", "gastronomy")).toBe("gastronomia");
    expect(resolveInitialQuickCategory("tableway", "gastronomy")).toBe("gastronomia");
    expect(resolveInitialQuickCategory("eventio", "events")).toBe("events");
    expect(resolveInitialQuickCategory("passhub", "events")).toBe("events");
    expect(resolveInitialQuickCategory("juris", "law_firm")).toBe("advocacia");
    expect(resolveInitialQuickCategory("autocenter", "automotive")).toBe("oficina");
    expect(resolveInitialQuickCategory("varejo", "retail")).toBe("comercio");
    expect(resolveInitialQuickCategory("imobiliaria", "real_estate")).toBe("servicos");
    expect(resolveInitialQuickCategory("pro", "retail")).toBe("comercio");
    expect(resolveInitialQuickCategory(undefined, undefined)).toBe("servicos");
  });

  it("resolveDefaultTemplateForCategory e resolveVerticalPresetForOnboarding mapeiam presets sem vazar turismo", () => {
    expect(resolveDefaultTemplateForCategory("salao")).toBe("services_agenda");
    expect(resolveDefaultTemplateForCategory("beauty_salon")).toBe("services_agenda");
    expect(resolveDefaultTemplateForCategory("oficina")).toBe("services_agenda");
    expect(resolveDefaultTemplateForCategory("automotive")).toBe("services_agenda");
    expect(resolveDefaultTemplateForCategory("turismo")).toBe("tourism_cvc");
    expect(resolveDefaultTemplateForCategory("gastronomia")).toBe("delivery_ifood");
    expect(resolveDefaultTemplateForCategory("events")).toBe("events_sympla");
    expect(resolveDefaultTemplateForCategory("comercio")).toBe("ecommerce_retail");

    expect(
      resolveVerticalPresetForOnboarding({
        vertical: "wowbook",
        category: "salao",
        niche: "beauty_salon",
        templateId: "services_agenda",
      }),
    ).toBe("wowbook_salons");
    expect(
      resolveVerticalPresetForOnboarding({
        vertical: "autocenter",
        category: "oficina",
        niche: "automotive",
        templateId: "services_agenda",
      }),
    ).toBe("auto_workshop");
    expect(
      resolveVerticalPresetForOnboarding({
        vertical: "imobiliaria",
        category: "servicos",
        niche: "real_estate",
        templateId: "standard_catalog",
      }),
    ).toBe("real_estate");
    // Escolha explícita do usuário para outro template base é respeitada
    expect(
      resolveVerticalPresetForOnboarding({
        vertical: "wowbook",
        category: "salao",
        templateId: "ecommerce_retail",
      }),
    ).toBe("ecommerce_retail");
  });

  it("getOnboardingPresetPalette entrega paletas hex válidas e não-pretas para presets principais", () => {
    for (const preset of [
      "wowbook_salons",
      "tourism_cvc",
      "delivery_ifood",
      "events_sympla",
      "auto_workshop",
      "real_estate",
      "ecommerce_retail",
      "services_agenda",
      "standard_catalog",
    ] as const) {
      const palette = getOnboardingPresetPalette(preset);
      expect(palette.primary).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(palette.secondary).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(palette.accent).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(palette.primary.toLowerCase()).not.toBe(TOKEN_HEX.neutral900.toLowerCase());
    }
  });

  it("getOnboardingNicheCopy não vaza vocabulário de turismo em verticais não-turismo", () => {
    const forbidden = /viagem|cruzeiro|cotação|cotar ota|experiências que conectam você ao mundo|destinos & cia/i;
    for (const preset of [
      "wowbook_salons",
      "auto_workshop",
      "real_estate",
      "delivery_ifood",
      "events_sympla",
      "services_agenda",
      "standard_catalog",
    ] as const) {
      const copy = getOnboardingNicheCopy(preset);
      expect(copy.taglinePlaceholder).not.toMatch(forbidden);
      expect(copy.heroTitle).not.toMatch(forbidden);
      expect(copy.heroSubtitle).not.toMatch(forbidden);
      expect(copy.heroCtaLabel).not.toMatch(forbidden);
      expect(copy.fallbackTradeName).not.toMatch(forbidden);
    }
  });

  it("resolveOnboardingBrandHeader resolve marca e domínio canônico da vertical", () => {
    expect(resolveOnboardingBrandHeader("wowbook")).toMatchObject({
      brandName: "WowBook",
      canonicalDomain: "wowbook.waesy.com.br",
      isVerticalBrand: true,
    });
    expect(resolveOnboardingBrandHeader("turis")).toMatchObject({
      brandName: "Turis",
      canonicalDomain: "turis.waesy.com.br",
      isVerticalBrand: true,
    });
    expect(resolveOnboardingBrandHeader("wider")).toMatchObject({
      brandName: "Wider",
      canonicalDomain: "wider.waesy.com.br",
      isVerticalBrand: true,
    });
    expect(resolveOnboardingBrandHeader("waesy")).toMatchObject({
      brandName: "Waesy",
      canonicalDomain: "waesy.com.br",
      isVerticalBrand: false,
    });
  });

  it("LiveCompanyPreview SSR para wowbook renderiza preset de salão e zero conteúdo de turismo", () => {
    const html = renderToStaticMarkup(
      React.createElement(LiveCompanyPreview, {
        name: "Studio Bella",
        slug: "studio-bella",
        categoryLabel: "Salão e Estética",
        CategoryIcon: Scissors,
        city: "Chapecó",
        state: "SC",
        phone: "(49) 99999-0000",
        bio: "",
        brandColors: { primary: "", secondary: "", accent: "" },
        appTemplateId: "services_agenda",
        verticalPresetId: "wowbook_salons",
        niche: "beauty_salon",
        brandDomain: "wowbook.waesy.com.br",
        brandName: "WowBook",
        extractedProducts: [],
      }),
    );

    expect(html).toContain("wowbook.waesy.com.br/app/studio-bella");
    expect(html).toContain("Agendamento Online");
    expect(html).toContain("Serviços &amp; Horários");
    expect(html).toContain("Agendar");
    expect(html).toContain("Salão");
    expect(html).toContain("Sem avaliações");
    expect(html).not.toContain("Turismo Pro");
    expect(html).not.toContain("Cotar OTA");
    expect(html).not.toContain("Sua Próxima Viagem");
    expect(html).not.toContain("Solicitar Cotação");
    expect(html).not.toContain("Pacotes &amp; Destinos");
  });

  it("provisionDefaultBrandedAppForStore persiste preset wowbook_salons, abas reais, paleta não-preta e flags turismo desativadas", async () => {
    let insertedConfig: Record<string, any> | null = null;
    let insertedSections: Array<Record<string, any>> = [];

    mockDb.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: null }),
        insert: async (payload: any) => {
          if (table === "store_pwa_configs") insertedConfig = payload;
          if (table === "store_page_sections") insertedSections = Array.isArray(payload) ? payload : [payload];
          return { error: null };
        },
        upsert: async () => ({ error: null }),
      };
      return q;
    });

    const result = await provisionDefaultBrandedAppForStore({
      storeId: "33333333-3333-4333-8333-333333333333",
      storeName: "Studio Bella",
      storeSlug: "studio-bella",
      nicheOrCategory: "beauty_salon",
      verticalOrigin: "wowbook",
      templateId: "services_agenda",
      isAppEnabled: true,
    });

    expect(result.templateId).toBe("services_agenda");
    expect(insertedConfig).not.toBeNull();
    expect(insertedConfig!.theme_color.toLowerCase()).not.toBe(TOKEN_HEX.neutral900.toLowerCase());
    expect(insertedConfig!.settings.vertical_preset_id).toBe("wowbook_salons");
    expect(insertedConfig!.niche_features.enableApiQuoter).toBe(false);
    expect(insertedConfig!.niche_features.enableCorporateTravel).toBe(false);
    expect(insertedConfig!.niche_features.enablePackages).toBe(false);
    expect(insertedConfig!.niche_features.enableFlights).toBe(false);

    const tabLabels = (insertedConfig!.navigation_tabs as Array<{ label: string }>).map((t) => t.label);
    expect(tabLabels).toContain("Início");
    expect(tabLabels).toContain("Agendar");
    expect(tabLabels).toContain("Salão");
    expect(tabLabels).not.toContain("Pacotes");
    expect(tabLabels).not.toContain("Cotar OTA");
    expect(tabLabels).not.toContain("Corporativo");

    const sectionTitles = insertedSections.map((s) => s.title);
    expect(sectionTitles).toContain("Serviços & Horários");
    expect(sectionTitles).toContain("Nossos Especialistas");
  });

  it("remove strings hardcoded de turismo dos arquivos de onboarding", () => {
    const empresaSrc = fs.readFileSync(path.resolve("src/routes/onboarding.empresa.tsx"), "utf-8");
    const fastSrc = fs.readFileSync(
      path.resolve("src/components/onboarding/fast-company-onboarding.tsx"),
      "utf-8",
    );
    expect(empresaSrc).not.toContain("Ex: Destinos & Cia Turismo");
    expect(empresaSrc).not.toContain("Ex: Destinos & Cia Viagens e Turismo Ltda");
    expect(fastSrc).not.toContain("Ex: Experiências que conectam você ao mundo");
  });
});
