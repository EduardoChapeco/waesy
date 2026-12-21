import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

const mockDb: any = {
  from: vi.fn(),
  auth: { getUser: vi.fn() },
};

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDb,
  getAnonServerClient: () => mockDb,
}));

const mockGetServerIdentity = vi.fn();
vi.mock("@/lib/server-access", () => ({
  getSSRClient: async () => mockDb,
  getServerIdentity: (...args: any[]) => mockGetServerIdentity(...args),
  assertStoreAccess: vi.fn(),
  MANAGER_ROLES: ["owner", "admin", "manager"],
}));

import {
  WIX_VISUAL_THEMES,
  applyTourismOtaToggleState,
  isTourismOtaEnabled,
  resolveRuntimeAppThemeTokens,
  resolveVisualThemeSelection,
} from "@/lib/branded-app-studio-themes";
import {
  buildDefaultSectionsForTemplate,
  buildDefaultTabsForTemplate,
  saveBrandedAppConfigAndSectionsFn,
} from "@/services/branded-app.functions";
import { CANONICAL_CVC_MENU_ITEMS } from "@/components/tourism/tourism-navigation-dock";
import type { BrandedAppSectionDTO } from "@/types/branded-app";

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

describe("DEC-575 — Wix Branded App Studio, Click-to-Edit & Templates Turismo OTA / Eventos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it("1. Persistência do toggle OTA (enableOtaSearch / enableApiQuoter) sincroniza features, seção travel_api_quoter e aba quoter", () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const initialTabs = buildDefaultTabsForTemplate("tourism_cvc", {
      enableOtaSearch: true,
      enableApiQuoter: true,
    });
    const initialSections = buildDefaultSectionsForTemplate(storeId, "tourism_cvc", {
      enableOtaSearch: true,
      enableApiQuoter: true,
    });

    expect(isTourismOtaEnabled({ enableOtaSearch: true, enableApiQuoter: true })).toBe(true);
    expect(isTourismOtaEnabled({ enableOtaSearch: false, enableApiQuoter: true })).toBe(false);
    expect(isTourismOtaEnabled({ enableOtaSearch: true, enableApiQuoter: false })).toBe(false);
    expect(initialSections.find((s) => s.section_type === "travel_api_quoter")?.is_active).toBe(true);
    expect(initialSections.some((s) => s.section_type === "product_rail" && s.source_type === "tourism")).toBe(true);
    expect(initialTabs.find((t) => t.kind === "quoter")?.enabled).toBe(true);

    // Desativar OTA com 1 toggle
    const disabled = applyTourismOtaToggleState({
      storeId,
      enabled: false,
      nicheFeatures: { enableOtaSearch: true, enableApiQuoter: true },
      sections: initialSections,
      navigationTabs: initialTabs,
    });

    expect(disabled.nicheFeatures.enableOtaSearch).toBe(false);
    expect(disabled.nicheFeatures.enableApiQuoter).toBe(false);
    expect(disabled.sections.find((s) => s.section_type === "travel_api_quoter")?.is_active).toBe(false);
    expect(disabled.navigationTabs.find((t) => t.kind === "quoter")?.enabled).toBe(false);

    // Reativar OTA mesmo quando a seção foi removida anteriormente -> auto-insere após tourism_cvc_dock
    const withoutQuoter: BrandedAppSectionDTO[] = disabled.sections.filter(
      (s) => s.section_type !== "travel_api_quoter",
    );
    const reenabled = applyTourismOtaToggleState({
      storeId,
      enabled: true,
      nicheFeatures: disabled.nicheFeatures,
      sections: withoutQuoter,
      navigationTabs: disabled.navigationTabs,
    });

    expect(reenabled.nicheFeatures.enableOtaSearch).toBe(true);
    expect(reenabled.nicheFeatures.enableApiQuoter).toBe(true);
    const quoterIndex = reenabled.sections.findIndex((s) => s.section_type === "travel_api_quoter");
    const dockIndex = reenabled.sections.findIndex((s) => s.section_type === "tourism_cvc_dock");
    expect(quoterIndex).toBe(dockIndex + 1);
    expect(reenabled.sections[quoterIndex]?.is_active).toBe(true);
    expect(reenabled.navigationTabs.find((t) => t.kind === "quoter")?.enabled).toBe(true);

    // Defaults respeitam enableOtaSearch: false (prova negativa)
    const defaultTabsOff = buildDefaultTabsForTemplate("tourism_cvc", { enableOtaSearch: false });
    const defaultSectionsOff = buildDefaultSectionsForTemplate(storeId, "tourism_cvc", {
      enableOtaSearch: false,
    });
    expect(defaultTabsOff.find((t) => t.kind === "quoter")?.enabled).toBe(false);
    expect(defaultSectionsOff.find((s) => s.section_type === "travel_api_quoter")?.is_active).toBe(false);
  });

  it("2. Seleção visual de tema (Classic, Bold, Natural, Editorial, Techy + Brand Kit) aplica cores e fontes no liveBundle e runtime", () => {
    expect(WIX_VISUAL_THEMES.map((t) => t.id)).toEqual([
      "classic",
      "bold",
      "natural",
      "editorial",
      "techy",
    ]);

    const editorial = resolveVisualThemeSelection("editorial");
    expect(editorial.themeId).toBe("editorial");
    expect(editorial.headingFont).toContain("Playfair Display");
    expect(editorial.bodyFont).toContain("Lora");
    expect(editorial.themeColor).toBeTruthy();

    const techy = resolveVisualThemeSelection("techy");
    expect(techy.themeId).toBe("techy");
    expect(techy.headingFont).toContain("Space Grotesk");
    expect(techy.bodyFont).toContain("JetBrains Mono");

    const fromBrandKit = resolveVisualThemeSelection("brand_kit", {
      primaryColor: "#1d4ed8",
      backgroundColor: "#f8fafc",
      textColor: "#0f172a",
      headingFont: "Outfit, sans-serif",
      bodyFont: "Plus Jakarta Sans, sans-serif",
    });
    expect(fromBrandKit.themeColor).toBe("#1d4ed8");
    expect(fromBrandKit.backgroundColor).toBe("#f8fafc");
    expect(fromBrandKit.textColor).toBe("#0f172a");
    expect(fromBrandKit.headingFont).toBe("Outfit, sans-serif");
    expect(fromBrandKit.bodyFont).toBe("Plus Jakarta Sans, sans-serif");

    // Resolução de runtime no BrandedAppShell aplica settings.themeHeadingFont/themeBodyFont/textColor
    const runtime = resolveRuntimeAppThemeTokens({
      theme_color: editorial.themeColor,
      background_color: editorial.backgroundColor,
      settings: {
        themeId: editorial.themeId,
        textColor: editorial.textColor,
        themeHeadingFont: editorial.headingFont,
        themeBodyFont: editorial.bodyFont,
      },
    });
    expect(runtime.themeColor).toBe(editorial.themeColor);
    expect(runtime.backgroundColor).toBe(editorial.backgroundColor);
    expect(runtime.textColor).toBe(editorial.textColor);
    expect(runtime.headingFont).toBe(editorial.headingFont);
    expect(runtime.bodyFont).toBe(editorial.bodyFont);

    // Verifica que BrandedAppWorkspaceEditor propaga textColor, themeId e fontes nas deps de livePreviewBundle
    const editorSrc = [
      readRepoFile("src/components/branded-app/branded-app-workspace-editor.tsx"),
      readRepoFile("src/components/branded-app/studio/BrandedAppStudioRail.tsx"),
    ].join("\n");
    expect(editorSrc).toContain("themeHeadingFont");
    expect(editorSrc).toContain("themeBodyFont");
    expect(editorSrc).toContain("Usar Brand Kit Oficial");
    expect(editorSrc).toContain("Exibir Buscador de Viagens OTA");
  });

  it("3. BrandedAppWorkspaceEditor usa layout Fullpage estilo OmniBuilder (Imersão sem WorkspaceShell + Rail + Drawer espaçoso + Stage SEMPRE visível) e Click-to-Edit bidirecional", () => {
    const editorSrc = [
      readRepoFile("src/components/branded-app/branded-app-workspace-editor.tsx"),
      readRepoFile("src/components/branded-app/studio/BrandedAppStudioRail.tsx"),
    ].join("\n");
    const stageSrc = readRepoFile("src/components/branded-app/branded-app-device-stage.tsx");
    const telemetrySrc = readRepoFile("src/components/branded-app/studio/branded-app-telemetry-panel.tsx");
    const workspaceRouteSrc = readRepoFile("src/routes/workspace.tsx");
    const pwaRouteSrc = readRepoFile("src/routes/workspace.configuracoes.pwa.tsx");
    const previewRouteSrc = readRepoFile("src/routes/app.preview.$slug.tsx");
    const stylesSrc = readRepoFile("src/styles.css");

    // Imersão fullpage em workspace.tsx (como OmniBuilder) + guarda de hidratação auth antes da imersão + rota h-dvh
    expect(workspaceRouteSrc).toContain("isAppStudio");
    expect(workspaceRouteSrc).toContain('pathname === "/workspace/configuracoes/pwa"');
    const authGuardIdx = workspaceRouteSrc.indexOf("if (isHydratingAuth || !session?.user)");
    const immersiveIdx = workspaceRouteSrc.indexOf("if (isImmersiveEditor)");
    expect(authGuardIdx).toBeGreaterThan(-1);
    expect(immersiveIdx).toBeGreaterThan(authGuardIdx);
    expect(pwaRouteSrc).toContain("lg:h-dvh");
    expect(pwaRouteSrc).not.toContain("p-4 sm:p-6 pb-24");

    // SSOT de defaults + telemetria multi-tenant + editor completo de seções/abas/termos
    const defaultsSrc = readRepoFile("src/lib/branded-app-defaults.ts");
    const brandedFnSrc = readRepoFile("src/services/branded-app.functions.ts");
    const pwaFnSrc = readRepoFile("src/services/pwa.functions.ts");
    expect(defaultsSrc).toContain("export function buildDefaultTabsForTemplate");
    expect(defaultsSrc).toContain("export function buildDefaultSectionsForTemplate");
    expect(brandedFnSrc).toContain('from "@/lib/branded-app-defaults"');
    expect(editorSrc).toContain('from "@/lib/branded-app-defaults"');
    expect(editorSrc).toContain("resolveDefaultSourceForSectionType");
    expect(editorSrc).toContain("target_url");
    expect(editorSrc).toContain("legalAccepted");
    expect(editorSrc).toContain("items_limit");
    expect(editorSrc).toContain("/workspace/catalogo/produtos");
    expect(editorSrc).not.toContain('to="/workspace/catalogo"');
    expect(pwaFnSrc).toContain("storeId: z.string().uuid().optional()");
    expect(editorSrc).toContain("getPwaTelemetryMetrics({ data: { storeId: setup?.store?.id } })");

    // Scroll e anti-navegação no preview + escala fixa para splash
    expect(previewRouteSrc).toContain("scrollIntoView");
    expect(previewRouteSrc).toContain("e.preventDefault()");
    expect(stageSrc).toContain('const effectiveDevice = previewMode === "splash" ? "mobile" : previewDevice');

    expect(editorSrc).toContain("waesy-app-studio-split");
    expect(editorSrc).toContain("waesy-app-studio-rail");
    expect(editorSrc).toContain("waesy-app-studio-drawer");
    expect(editorSrc).toContain("waesy-app-studio-stage");
    expect(editorSrc).toContain('label: "Design & Modelos"');
    expect(editorSrc).toContain('label: "Seções"');
    expect(editorSrc).toContain('label: "Abas"');
    expect(editorSrc).toContain('label: "Domínio & Config"');
    expect(editorSrc).toContain("Alterações não salvas");
    expect(editorSrc).toContain("beforeunload");
    expect(editorSrc).toContain('e.key.toLowerCase() === "s"');
    expect(editorSrc).toContain('variant="default"');
    expect(editorSrc).toContain("selectedSectionId={selectedSectionId}");
    expect(editorSrc).toContain("onSelectSection={handlePreviewSectionSelected}");
    expect(editorSrc).toContain('to="/workspace"');
    expect(editorSrc).not.toContain("Sparkles");

    // Prova negativa anti-compressão: Telemetria jamais usa grades viewport lg:grid-cols-4 ou lg:grid-cols-12 dentro do drawer
    expect(telemetrySrc).toContain("grid-cols-2");
    expect(telemetrySrc).not.toContain("lg:grid-cols-4");
    expect(telemetrySrc).not.toContain("lg:grid-cols-12");

    // Palco BrandedAppDeviceStage permanece montado fora de qualquer condicional activeTool === ...
    const asideCloseIdx = editorSrc.indexOf("</aside>");
    const stageIdx = editorSrc.indexOf("<BrandedAppDeviceStage");
    expect(asideCloseIdx).toBeGreaterThan(-1);
    expect(stageIdx).toBeGreaterThan(asideCloseIdx);

    // Stage e Preview sincronizam selectedSectionId via postMessage com validação de origem + source
    expect(stageSrc).toContain("selectedSectionId:");
    expect(stageSrc).toContain("WAESY_APP_PREVIEW_SELECT_SECTION");
    expect(stageSrc).toContain("event.origin !== window.location.origin");
    expect(previewRouteSrc).toContain("payload.selectedSectionId !== undefined");
    expect(previewRouteSrc).toContain("selectedSectionId={selectedSectionId}");

    // CSS Split Fullpage espaçoso (25rem-36rem) com suporte a modo wide e recolhimento
    expect(stylesSrc).toContain("minmax(25rem, 29rem)");
    expect(stylesSrc).toContain('data-drawer-mode="wide"');
    expect(stylesSrc).toContain('data-drawer-collapsed="true"');
  });

  it("4. Ausência de cabeçalho triplo e zero badge 'Waesy' visível em BrandedAppShell e PwaSplashPreview", () => {
    const shellSrc = [
      readRepoFile("src/components/branded-app/branded-app-shell.tsx"),
      readRepoFile("src/components/branded-app/BrandedAppBottomNav.tsx"),
    ].join("\n");
    const splashSrc = readRepoFile("src/components/pwa/PwaSplashPreview.tsx");

    // Estritamente 1 componente <AppChromeHeader> (que renderiza 1 <header> por variante) — zero cabeçalho duplo/triplo
    expect(shellSrc).toContain("<AppChromeHeader");
    const rawHeaders = shellSrc.match(/<header\b/g) || [];
    expect(rawHeaders).toHaveLength(0);
    // Desktop nav oculta no mobile; mobile usa exclusivamente Bottom Tab Bar
    expect(shellSrc).toContain("hidden md:flex");
    expect(shellSrc).toContain("md:hidden fixed bottom-0");

    // 1 Bottom Tab Bar mobile
    expect(shellSrc).toContain('aria-label="Navegação inferior do aplicativo"');

    // Zero assinatura/badge "Waesy" ou pseudo-cabeçalho "APP OFICIAL" visível ao cliente no App ou Splash
    expect(shellSrc).not.toMatch(/Powered by Waesy/i);
    expect(shellSrc).not.toMatch(/>\s*Waesy\s*</i);
    expect(shellSrc).not.toContain("APP OFICIAL");
    expect(splashSrc).not.toMatch(/Powered by Waesy/i);
    expect(splashSrc).not.toContain("[animation-delay:");
  });

  it("6. Botão Salvar persiste abas, seções, tema visual (cores+fontes) e toggle OTA no banco via saveBrandedAppConfigAndSectionsFn", async () => {
    const storeId = "77777777-7777-4777-8777-777777777777";
    const capturedWrites: Record<string, any> = {};
    const insertedSections: any[] = [];

    mockGetServerIdentity.mockResolvedValue({
      id: "user-owner",
      store_id: storeId,
      role: "owner",
    });

    mockDb.from.mockImplementation((table: string) => {
      let lastInsertedRow: any = null;
      const q: any = {
        select: () => q,
        eq: () => q,
        not: () => q,
        delete: () => q,
        maybeSingle: async () =>
          table === "store_pwa_configs" ? { data: { cache_version: 4 } } : { data: null },
        single: async () => {
          if (table === "store_page_sections" && lastInsertedRow) {
            return { data: { id: `saved-${insertedSections.length}`, ...lastInsertedRow }, error: null };
          }
          return {
            data: { id: "pwa-7", store_id: storeId, cache_version: 5 },
            error: null,
          };
        },
        upsert: (payload: any) => {
          capturedWrites[table] = payload;
          return q;
        },
        update: (payload: any) => {
          capturedWrites[table] = payload;
          return q;
        },
        insert: (payload: any) => {
          lastInsertedRow = payload;
          if (table === "store_page_sections") {
            insertedSections.push(payload);
          } else {
            capturedWrites[`${table}:insert`] = payload;
          }
          return q;
        },
        then: (resolve: any) => resolve({ data: null, error: null }),
      };
      return q;
    });

    const theme = resolveVisualThemeSelection("editorial");
    const baseTabs = buildDefaultTabsForTemplate("tourism_cvc", { enableOtaSearch: true });
    const baseSections = buildDefaultSectionsForTemplate(storeId, "tourism_cvc", {
      enableOtaSearch: true,
    });
    const toggled = applyTourismOtaToggleState({
      storeId,
      enabled: false,
      nicheFeatures: { enableOtaSearch: true, enableApiQuoter: true },
      sections: baseSections,
      navigationTabs: baseTabs,
    });

    const res = await saveBrandedAppConfigAndSectionsFn({
      data: {
        storeId,
        appName: "Excelência Tour",
        shortName: "Excelência",
        templateId: "tourism_cvc",
        isAppEnabled: true,
        isPublished: true,
        publishToMarketplace: true,
        themeColor: theme.themeColor,
        backgroundColor: theme.backgroundColor,
        entryAnimation: "pulse",
        displayMode: "standalone",
        orientation: "portrait",
        navigationTabs: toggled.navigationTabs,
        nicheFeatures: toggled.nicheFeatures,
        settings: {
          themeId: theme.themeId,
          textColor: theme.textColor,
          themeHeadingFont: theme.headingFont,
          themeBodyFont: theme.bodyFont,
        },
        sections: toggled.sections.map((s, idx) => ({
          id: s.id,
          section_type: s.section_type,
          section_order: idx,
          title: s.title,
          is_active: s.is_active,
          layout_mode: s.layout_mode,
          source_type: s.source_type,
          source_id: s.source_id ?? null,
          tab_id: s.tab_id || "home",
          city_filter: s.city_filter ?? null,
          items_limit: s.items_limit || 12,
          config: s.config || {},
        })),
      },
    });

    expect(res.cacheVersion).toBe(5);
    expect(capturedWrites.store_pwa_configs.theme_color).toBe(theme.themeColor);
    expect(capturedWrites.store_pwa_configs.settings.themeId).toBe("editorial");
    expect(capturedWrites.store_pwa_configs.settings.themeHeadingFont).toContain("Playfair Display");
    expect(capturedWrites.store_pwa_configs.niche_features.enableOtaSearch).toBe(false);
    expect(capturedWrites.store_pwa_configs.niche_features.enableApiQuoter).toBe(false);
    expect(
      capturedWrites.store_pwa_configs.navigation_tabs.find((t: any) => t.kind === "quoter")
        ?.enabled,
    ).toBe(false);
    expect(insertedSections.length).toBeGreaterThanOrEqual(4);
    expect(insertedSections.find((s) => s.section_type === "travel_api_quoter")?.is_active).toBe(false);
    expect(res.sections.find((s) => s.section_type === "travel_api_quoter")?.is_active).toBe(false);
  });

  it("5. Templates Turismo OTA (CVC/Decolar) e Eventos (Sympla) possuem dock, buscador completo, carrossel e área de ingressos QR", () => {
    const labels = CANONICAL_CVC_MENU_ITEMS.slice(0, 6).map((i) => i.label);
    expect(labels).toEqual([
      "Pacotes",
      "Aéreo",
      "Hotéis",
      "Cruzeiros",
      "Seguros",
      "Corporativo",
    ]);

    const searchPanelSrc = readRepoFile("src/components/tourism/tourism-dynamic-search-panel.tsx");
    expect(searchPanelSrc).toContain("<span>Pacotes</span>");
    expect(searchPanelSrc).toContain("<span>Aéreo</span>");
    expect(searchPanelSrc).toContain("<span>Hotéis</span>");
    expect(searchPanelSrc).toContain("<span>Aéreo + Hotel</span>");
    expect(searchPanelSrc).toContain("Buscar / Solicitar Cotação");
    expect(searchPanelSrc).toContain("agencyCatalogItems");
    expect(searchPanelSrc).toContain("buildWhatsappFallbackUrl");
    expect(searchPanelSrc).not.toContain("InfoTravel &amp; Wooba GDS em Tempo Real");

    const rendererSrc = [
      readRepoFile("src/components/branded-app/app-sections-renderer.tsx"),
      readRepoFile("src/components/branded-app/renderers/BlocksLayoutWrapper.tsx"),
    ].join("\n");
    expect(rendererSrc).toContain("EventsSymplaSection");
    expect(rendererSrc).toContain("Meus Ingressos QR");
    expect(rendererSrc).toContain("Esta semana");
    expect(rendererSrc).toContain("Este mês");
    expect(rendererSrc).toContain("ticket_lots");
    expect(rendererSrc).toContain("data-preview-selected");
    expect(rendererSrc).toContain("em até {maxInstallments}x de");
  });
});
