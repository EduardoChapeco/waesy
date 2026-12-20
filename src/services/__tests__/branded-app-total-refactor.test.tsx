import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  APP_BOTTOM_NAV_STYLE_OPTIONS,
  APP_HEADER_STYLE_OPTIONS,
  CURATED_APP_PALETTES,
  computeBrandedAppCssVars,
  getContrastingForegroundHex,
  isDarkHexColor,
  resolveRuntimeAppThemeTokens,
  resolveVisualThemeSelection,
} from "@/lib/branded-app-studio-themes";
import {
  BRANDED_APP_NATIVE_TEMPLATES,
  resolveBaseTemplateIdForTemplate,
  resolveRecommendedTemplateForNiche,
} from "@/lib/branded-app-templates-library";
import { TOKEN_HEX } from "@/lib/design-tokens";

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

describe("SPEC-20261217 — Refatoração Total do App Oficial & App Studio", () => {
  it("REQ-01: Theme Engine deriva --primary, --primary-foreground com contraste WCAG AA e paletas dark/light reais", () => {
    expect(CURATED_APP_PALETTES.length).toBeGreaterThanOrEqual(4);
    const midnight = resolveVisualThemeSelection("midnight_luxury");
    expect(midnight.isDarkSurface).toBe(true);
    expect(isDarkHexColor(midnight.backgroundColor)).toBe(true);

    const darkVars = computeBrandedAppCssVars(midnight);
    expect(darkVars["--primary"]).toBe(midnight.themeColor);
    expect(darkVars["--primary-foreground"]).toBe(
      getContrastingForegroundHex(midnight.themeColor),
    );
    expect(darkVars["--card"]).toBe(TOKEN_HEX.neutral900);
    expect(darkVars["--background"]).toBe(midnight.backgroundColor);

    const lightTheme = resolveRuntimeAppThemeTokens({
      theme_color: TOKEN_HEX.blue700,
      background_color: TOKEN_HEX.white,
      settings: {
        headerStyle: "superapp",
        bottomNavStyle: "floating_pill",
        themeSurfaceStyle: "elevated",
      },
    });
    expect(lightTheme.isDarkSurface).toBe(false);
    expect(lightTheme.headerStyle).toBe("superapp");
    expect(lightTheme.bottomNavStyle).toBe("floating_pill");
    expect(lightTheme.surfaceStyle).toBe("elevated");

    const lightVars = computeBrandedAppCssVars(lightTheme);
    expect(lightVars["--primary"]).toBe(TOKEN_HEX.blue700);
    expect(lightVars["--primary-foreground"]).toBe(TOKEN_HEX.white);
    expect(lightVars["--card"]).toBe(TOKEN_HEX.white);
  });

  it("REQ-02: Chrome configurável expõe 6 variantes estruturais de header e 3 estilos de bottom nav propagados ao shell", () => {
    expect(APP_HEADER_STYLE_OPTIONS.map((o) => o.id)).toEqual([
      "discovery_greeting",
      "cover_profile",
      "immersive_bleed",
      "editorial_typo",
      "compact",
      "minimal_detail",
    ]);
    expect(APP_BOTTOM_NAV_STYLE_OPTIONS.map((o) => o.id)).toEqual([
      "floating_pill",
      "solid",
      "minimal",
      "chatgpt_dock",
      "instagram_bar",
      "center_fab",
      "glass_morphism",
      "pill_indicator",
      "split_island",
      "underline_modern",
      "vertical_notch",
      "compact_icons",
    ]);

    const shellSrc = readRepoFile("src/components/branded-app/branded-app-shell.tsx");
    const chromeSrc = readRepoFile("src/features/branded-app/runtime/chrome/AppChromeHeader.tsx");
    const navSrc = readRepoFile("src/components/branded-app/BrandedAppBottomNav.tsx");
    expect(shellSrc).toContain("AppThemeScope");
    expect(shellSrc).toContain("AppChromeHeader");
    expect(shellSrc).toContain("data-surface-style");
    expect(chromeSrc).toContain("data-chrome-variant");
    expect(navSrc).toContain("data-bottom-nav-style");
    expect(navSrc).toContain("floating_pill");
  });

  it("REQ-03: Renderizadores nativos distintos erradicam o colapso 32-em-3 e liberam LandingHeroImmersive", () => {
    const heroSrc = readRepoFile("src/components/branded-app/renderers/native-hero-views.tsx");
    const showcaseSrc = readRepoFile(
      "src/components/branded-app/renderers/native-showcase-views.tsx",
    );
    const interactiveSrc = readRepoFile(
      "src/components/branded-app/renderers/native-interactive-views.tsx",
    );

    // LandingHeroImmersive não é mais sequestrado pelo renderizador nativo genérico
    expect(heroSrc).toMatch(/if\s*\(\s*type\s*===\s*"landing_hero_immersive"\s*\)\s*\{\s*return\s+null/);
    expect(heroSrc).toContain("InteractiveHeroCarousel");
    expect(heroSrc).toContain("LiveCountdownHero");
    expect(heroSrc).toContain("TourismQuoteHeroView");

    // Showcases reais (Antes/Depois, Hotspots, Preços, Tabela de Medidas, Galeria Lightbox, Bento)
    expect(showcaseSrc).toContain("BeforeAfterSliderWidget");
    expect(showcaseSrc).toContain("ShopTheLookWidget");
    expect(showcaseSrc).toContain('data-native-widget="service_pricing_table"');
    expect(showcaseSrc).toContain('data-native-widget="size_guide_table"');
    expect(showcaseSrc).toContain("GalleryLightboxWidget");

    // Interativos reais (Agenda, Formulário, Newsletter, Mapa, Hotéis, Carteira, Reputação)
    expect(interactiveSrc).toContain("InteractiveBookingCalendar");
    expect(interactiveSrc).toContain("InlineContactForm");
    expect(interactiveSrc).toContain("InlineNewsletterCapture");
    expect(interactiveSrc).toContain('data-native-widget="travel_hotel_slider"');
    expect(interactiveSrc).toContain('data-native-widget="location_map_card"');
  });

  it("REQ-04 & REQ-05: App Studio sem duplicação de barras/botões, com D&D, Chrome Inspector e templates atômicos", () => {
    const railSrc = readRepoFile("src/components/branded-app/studio/BrandedAppStudioRail.tsx");
    const stageSrc = readRepoFile("src/components/branded-app/branded-app-device-stage.tsx");
    const editorSrc = readRepoFile(
      "src/components/branded-app/branded-app-workspace-editor.tsx",
    );
    const pickerSrc = readRepoFile(
      "src/components/branded-app/studio/branded-app-section-picker.tsx",
    );
    const gallerySrc = readRepoFile(
      "src/components/branded-app/studio/branded-app-template-gallery.tsx",
    );
    const wrapperSrc = readRepoFile(
      "src/components/branded-app/renderers/BlocksLayoutWrapper.tsx",
    );

    // Rail sem botão duplicado "+ Seções"
    expect(railSrc).not.toContain("Adicionar Seções do App");

    // Palco sem rodapé duplicado de URL/Copiar/QR/Abrir e sem barra fixa de cidade
    expect(stageSrc).not.toContain("Rodapé Compacto de Compartilhamento");
    expect(stageSrc).not.toContain("QR Code do Aplicativo");

    // Editor com Chrome Inspector, Drag & Drop e Popover único de Compartilhar
    expect(editorSrc).toContain("BrandedAppChromeInspector");
    expect(editorSrc).toContain("handleReorderSectionByDrag");
    expect(editorSrc).toContain("Compartilhar");
    expect(editorSrc).not.toContain("BRANDED_APP_VERTICAL_PRESETS");

    // Catálogo Visual de Seções & Galeria de Templates com miniaturas e prévia
    expect(pickerSrc).toContain("SectionThumbnailPreview");
    expect(gallerySrc).toContain("TemplatePhoneMiniMockup");
    expect(gallerySrc).toContain("Aplicar este Modelo");

    // Wrapper com inserção contextual "+"
    expect(wrapperSrc).toContain('data-builder-action="insert_after"');

    // Templates nativos mapeiam corretamente o baseTemplateId do nicho
    const tourismTpl = resolveRecommendedTemplateForNiche("turismo");
    expect(resolveBaseTemplateIdForTemplate(tourismTpl)).toBe("tourism_cvc");
    expect(BRANDED_APP_NATIVE_TEMPLATES.every((t) => Boolean(t.headerStyle && t.bottomNavStyle))).toBe(
      true,
    );
  });

  it("REQ-06: Arquiteto IA real conectado ao BFF Zero-Trust (assertStoreAccess + executeUnifiedAiCall)", () => {
    const aiFnSrc = readRepoFile("src/services/branded-app/app-ai-architect.functions.ts");
    const aiPanelSrc = readRepoFile("src/components/branded-app/studio/BrandedAppAiPanel.tsx");

    expect(aiFnSrc).toContain("getServerIdentity");
    expect(aiFnSrc).toContain("assertStoreAccess(identity, MANAGER_ROLES, storeId)");
    expect(aiFnSrc).toContain("executeUnifiedAiCall");
    expect(aiPanelSrc).toContain("generateBrandedAppBlueprintWithAiFn");
    expect(aiPanelSrc).not.toContain("Compositor Rápido do App");
  });
});
