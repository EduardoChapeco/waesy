import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) =>
    React.createElement("a", { href: typeof to === "string" ? to : "/", ...rest }, children),
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/workspace/configuracoes/pwa", search: "" }),
  useRouter: () => ({ navigate: () => {}, invalidate: async () => {} }),
}));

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

import {
  BRANDED_APP_VERTICAL_PRESETS,
  TemplateLiveTokenPreview,
} from "@/components/branded-app/studio/template-live-token-preview";
import { BrandedAppOmniBlockPicker } from "@/components/branded-app/studio/branded-app-omni-block-picker";
import { AppSectionsRenderer } from "@/components/branded-app/app-sections-renderer";
import { OmniPageRenderer } from "@/components/builder/OmniPageRenderer";
import { UniversalBlockInspector } from "@/components/builder/universal-block-inspector";
import { getSiteBlockByIdStrict } from "@/components/builder/registry";
import {
  buildDefaultSectionsForVerticalPreset,
  buildDefaultTabsForVerticalPreset,
  mapVerticalPresetToBaseTemplate,
} from "@/lib/branded-app-defaults";
import { sanitizeOmniBlockPropsForBrandedApp } from "@/lib/branded-app-links";
import { resolveRuntimeAppThemeTokens } from "@/lib/branded-app-studio-themes";
import type { BrandedAppRuntimeBundleDTO, BrandedAppSectionDTO } from "@/types/branded-app";

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

function buildMinimalBundle(sections: BrandedAppSectionDTO[]): BrandedAppRuntimeBundleDTO {
  return {
    store: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Studio Teste",
      slug: "studio-teste",
      description: "Descrição oficial",
      seo_title: "Studio Teste Oficial",
      seo_description: "App oficial com serviços e catálogo.",
      seo_keywords: "servicos, agenda, catalogo",
      settings: {},
    },
    brandKit: null,
    appConfig: {
      store_id: "11111111-1111-4111-8111-111111111111",
      app_name: "Studio Teste",
      short_name: "Studio",
      template_id: "standard_catalog",
      is_app_enabled: true,
      is_published: true,
      theme_color: "#09090b",
      background_color: "#ffffff",
      entry_animation: "pulse",
      display_mode: "standalone",
      orientation: "portrait",
      start_url: "/app/studio-teste?source=pwa",
      cache_version: 2,
      navigation_tabs: [
        {
          id: "home",
          label: "Início",
          icon: "Home",
          kind: "home",
          enabled: true,
          order: 0,
          show_in_bottom_nav: true,
        },
      ],
      niche_features: {},
      settings: {
        themeBorderRadius: "1rem",
        themeSurfaceStyle: "elevated",
        faviconUrl: "https://cdn.example.com/favicon.png",
      },
    },
    sections,
    categories: [],
    collections: [],
    products: [],
    services: [],
    bookingResources: [],
    classifieds: [],
    tourismItems: [],
    events: [],
    banners: [],
    flyers: [],
    jobs: [],
    reviews: [],
    posts: [],
    leadForms: [],
    omniDocuments: [],
  };
}

describe("SPEC-20261202 — Unificação Total do App Studio & Resgate dos Builders Nativos", () => {
  it("1. Erradica visual sketch/cartoon e oferece 10 presets reais por vertical (Turismo, WowBook, Delivery, Eventos, Varejo, Oficina, Imobiliária, Notícias, Revista, Catálogo)", () => {
    const presetIds = BRANDED_APP_VERTICAL_PRESETS.map((p) => p.id);
    expect(presetIds).toEqual([
      "tourism_cvc",
      "wowbook_salons",
      "delivery_ifood",
      "events_sympla",
      "ecommerce_retail",
      "auto_workshop",
      "real_estate",
      "news_portal",
      "digital_magazine",
      "standard_catalog",
    ]);

    const allowedDbTemplates = new Set([
      "standard_catalog",
      "tourism_cvc",
      "delivery_ifood",
      "events_sympla",
      "services_agenda",
      "ecommerce_retail",
      "news_portal",
      "digital_magazine",
    ]);

    for (const preset of BRANDED_APP_VERTICAL_PRESETS) {
      expect(allowedDbTemplates.has(preset.baseTemplateId)).toBe(true);
      expect(allowedDbTemplates.has(mapVerticalPresetToBaseTemplate(preset.id))).toBe(true);
      const html = renderToStaticMarkup(
        <TemplateLiveTokenPreview
          id={preset.id}
          selected={true}
          appName="Minha Marca"
        />,
      );
      expect(html).toContain(`data-preview-preset="${preset.id}"`);
      expect(html).toContain("Minha Marca");
      expect(html).toContain("waesy-dyn-bg");
      expect(html).not.toContain("bg-foreground/20");
      expect(html).not.toContain("bg-foreground/25");
    }

    const storeId = "11111111-1111-4111-8111-111111111111";
    const wowbookSections = buildDefaultSectionsForVerticalPreset(storeId, "wowbook_salons");
    expect(wowbookSections.some((s) => s.section_type === "featured_services")).toBe(true);
    expect(
      wowbookSections.some(
        (s) => s.section_type === "omni_block" && s.config.omni_block_id === "specialist_team_grid",
      ),
    ).toBe(true);
    expect(
      buildDefaultTabsForVerticalPreset("wowbook_salons").find((t) => t.id === "catalogo")?.label,
    ).toBe("Agendar");

    const workshopSections = buildDefaultSectionsForVerticalPreset(storeId, "auto_workshop");
    expect(
      workshopSections.some(
        (s) =>
          s.section_type === "omni_block" &&
          s.config.omni_block_id === "interactive_quote_calculator",
      ),
    ).toBe(true);

    const realEstateSections = buildDefaultSectionsForVerticalPreset(storeId, "real_estate");
    expect(realEstateSections.some((s) => s.source_type === "classifieds")).toBe(true);
    expect(
      buildDefaultTabsForVerticalPreset("real_estate").find((t) => t.id === "catalogo")?.label,
    ).toBe("Imóveis");
  });

  it("2. Conecta catálogo de blocos seguros (src/components/builder/blocks/*) e UniversalBlockInspector em modo embedded sem containeritis", () => {
    const pickerHtml = renderToStaticMarkup(
      <BrandedAppOmniBlockPicker onSelectBlock={vi.fn()} />,
    );
    expect(pickerHtml).toContain("Catálogo Omni");
    expect(pickerHtml).toContain("Apresentação");
    expect(pickerHtml).toContain("FAQ");
    // Negativo: blocos bloqueados do marketplace global nunca aparecem no picker do App Studio
    expect(pickerHtml).not.toContain("vitrine_ifood_header");
    expect(pickerHtml).not.toContain("vitrine_stores_feed_list");
    expect(pickerHtml).not.toContain("site_header");
    expect(pickerHtml).not.toContain("site_footer");

    const heroDef = getSiteBlockByIdStrict("hero_minimal_split")!;
    const embeddedInspectorHtml = renderToStaticMarkup(
      <UniversalBlockInspector
        embedded
        selectedBlock={{
          id: "blk-embedded-1",
          type: "hero_minimal_split",
          config: heroDef.defaultProps,
          styling: {},
        }}
        blockDef={heroDef}
        onUpdateConfig={vi.fn()}
        onUpdateStyling={vi.fn()}
        onUpdateBinding={vi.fn()}
      />,
    );
    expect(embeddedInspectorHtml).toContain('data-inspector-embedded="true"');
    expect(embeddedInspectorHtml).toContain("Conteúdo");
    expect(embeddedInspectorHtml).toContain("Layout");
    expect(embeddedInspectorHtml).toContain("Aparência");
    expect(embeddedInspectorHtml).not.toContain("shadow-overlay");
    expect(embeddedInspectorHtml).not.toContain("w-80 sm:w-96");
  });

  it("3. Sanitiza URLs de blocos Omni para domínio do App e garante renderização 1:1 em app-sections-renderer sem fallback fake nem DL-31", () => {
    const sanitized = sanitizeOmniBlockPropsForBrandedApp(
      {
        title: "Bloco Teste",
        ctaHref: "/paginas/anuncie",
        items: [
          { label: "Restaurantes", href: "/gastronomia" },
          { label: "Contato", href: "#contato" },
          { label: "WhatsApp", href: "https://wa.me/554999999999" },
          { label: "App Próprio", href: "/app/studio-teste" },
        ],
      },
      "studio-teste",
    );
    expect(sanitized.ctaHref).toBe("");
    expect(sanitized.items[0].href).toBe("");
    expect(sanitized.items[1].href).toBe("#contato");
    expect(sanitized.items[2].href).toBe("https://wa.me/554999999999");
    expect(sanitized.items[3].href).toBe("/app/studio-teste");

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const sections: BrandedAppSectionDTO[] = [
      {
        id: "sec-faq-1",
        store_id: "11111111-1111-4111-8111-111111111111",
        section_type: "omni_block",
        section_order: 0,
        title: "Perguntas Frequentes",
        is_active: true,
        layout_mode: "list",
        source_type: "omni",
        source_id: "faq_clean_accordion",
        tab_id: "home",
        items_limit: 12,
        config: {
          omni_block_id: "faq_clean_accordion",
          omni_anchor_id: "duvidas",
          omni_props: { title: "Dúvidas Oficiais", items: [] },
          omni_styling: { paddingY: "sm" },
        },
      },
      {
        id: "sec-blocked-1",
        store_id: "11111111-1111-4111-8111-111111111111",
        section_type: "omni_block",
        section_order: 1,
        title: "Bloqueado",
        is_active: true,
        layout_mode: "list",
        source_type: "omni",
        source_id: "vitrine_ifood_header",
        tab_id: "home",
        items_limit: 12,
        config: {
          omni_block_id: "vitrine_ifood_header",
          omni_props: {},
        },
      },
      {
        id: "sec-unknown-1",
        store_id: "11111111-1111-4111-8111-111111111111",
        section_type: "omni_block",
        section_order: 2,
        title: "Inexistente",
        is_active: true,
        layout_mode: "list",
        source_type: "omni",
        source_id: "bloco_fantasma_nao_existe",
        tab_id: "home",
        items_limit: 12,
        config: {
          omni_block_id: "bloco_fantasma_nao_existe",
          omni_props: {},
        },
      },
    ];

    const bundle = buildMinimalBundle(sections);
    const previewHtml = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AppSectionsRenderer
          bundle={bundle}
          sections={sections}
          activeTabId="home"
          isHomeTab
          isPreview
          selectedSectionId="sec-faq-1"
        />
      </QueryClientProvider>,
    );

    // Renderiza bloco válido com âncora, sem fallback fake e sem DL-31 (usa outline sem p-1/ring-2)
    expect(previewHtml).toContain('data-omni-block-type="faq_clean_accordion"');
    expect(previewHtml).toContain('id="duvidas"');
    expect(previewHtml).toContain('data-preview-selected="true"');
    expect(previewHtml).toContain("outline-2 outline-offset-4 outline-primary");
    expect(previewHtml).not.toContain("ring-2 ring-primary ring-offset-2 ring-offset-background p-1");
    // Blocos bloqueados e desconhecidos são omitidos
    expect(previewHtml).not.toContain("Bloqueado");
    expect(previewHtml).not.toContain("Inexistente");

    // Verifica renderização síncrona 1:1 no OmniPageRenderer em modo embedded (sem min-h-dvh nem FAQ fake)
    const embeddedOmniHtml = renderToStaticMarkup(
      <OmniPageRenderer
        embedded
        isBrandedApp
        storeData={bundle.store}
        stores={[bundle.store]}
        document={{
          id: "section-omni-sec-faq-1",
          store_id: bundle.store.id,
          slug: "section-sec-faq-1",
          title: "Perguntas Frequentes",
          document_type: "general",
          blocks: [
            {
              id: "block-sec-faq-1",
              type: "faq_clean_accordion",
              config: { title: "Dúvidas Oficiais", items: [] },
              props: { title: "Dúvidas Oficiais", items: [] },
              styling: { paddingY: "sm" },
              sectionAnchorId: "duvidas",
            } as any,
          ],
        } as any}
      />,
    );
    expect(embeddedOmniHtml).toContain("Dúvidas Oficiais");
    expect(embeddedOmniHtml).toContain("Nenhuma pergunta foi configurada");
    expect(embeddedOmniHtml).toContain("py-8");
    expect(embeddedOmniHtml).not.toContain("min-h-dvh");

    // Contrato estrutural de propagação completa em app-sections-renderer.tsx
    const rendererSrc = readRepoFile("src/components/branded-app/app-sections-renderer.tsx");
    expect(rendererSrc).toContain("omni_styling");
    expect(rendererSrc).toContain("omni_data_binding");
    expect(rendererSrc).toContain("omni_anchor_id");
    expect(rendererSrc).toContain("omni_substate");
    expect(rendererSrc).toContain("stores={[bundle.store]}");
    expect(rendererSrc).toContain("embedded");
  });

  it("4. Resgata painéis órfãos (Banco de Mídias, SEO, Tema CMS, QuickStoreEditorDialog, Telemetria, Governança) e propaga SEO/Tema ao runtime", () => {
    const editorSrc = readRepoFile("src/components/branded-app/branded-app-workspace-editor.tsx");
    const mediaSrc = readRepoFile("src/components/branded-app/studio/branded-app-media-library-panel.tsx");
    const seoSrc = readRepoFile("src/components/branded-app/studio/branded-app-seo-panel.tsx");
    const cmsThemeSrc = readRepoFile("src/components/branded-app/studio/branded-app-cms-theme-section.tsx");
    const pwaRouteSrc = readRepoFile("src/routes/workspace.configuracoes.pwa.tsx");
    const appRouteSrc = readRepoFile("src/routes/app.$slug.tsx");
    const telemetrySrc = readRepoFile("src/components/branded-app/studio/branded-app-telemetry-panel.tsx");

    expect(editorSrc).toContain("TemplateLiveTokenPreview");
    expect(editorSrc).toContain("BRANDED_APP_VERTICAL_PRESETS");
    expect(editorSrc).toContain("StudioTemplateFactory");
    expect(editorSrc).toContain("BrandedAppOmniBlockPicker");
    expect(editorSrc).toContain("UniversalBlockInspector");
    expect(editorSrc).toContain("BlockContentFields");
    expect(editorSrc).toContain("BrandedAppMediaLibraryPanel");
    expect(editorSrc).toContain("BrandedAppSeoPanel");
    expect(editorSrc).toContain("BrandedAppCmsThemeSection");
    expect(editorSrc).toContain("QuickStoreEditorDialog");
    expect(editorSrc).toContain("BrandedAppTelemetryPanel");
    expect(editorSrc).toContain("PwaLegalDisclaimer");
    expect(editorSrc).not.toContain("TemplateWireframePreview");

    expect(mediaSrc).toContain("listMediaAssets");
    expect(seoSrc).toContain("getStoreSeo");
    expect(seoSrc).toContain("saveStoreSeo");
    expect(cmsThemeSrc).toContain("getThemeSettings");
    expect(cmsThemeSrc).toContain("updateThemeSettings");

    expect(pwaRouteSrc).toContain('"media"');
    expect(pwaRouteSrc).toContain('"seo"');
    expect(appRouteSrc).toContain("seo_title");
    expect(appRouteSrc).toContain("seo_description");
    expect(appRouteSrc).toContain("seo_keywords");
    expect(appRouteSrc).toContain("faviconUrl");

    // Zero DL-31 na caixa QR da telemetria
    expect(telemetrySrc).not.toContain("p-2 rounded-xl border border-border bg-card");

    // Tokens de tema CMS resolvidos no runtime
    const runtimeTheme = resolveRuntimeAppThemeTokens({
      theme_color: "#0284c7",
      background_color: "#ffffff",
      settings: {
        themeId: "custom",
        textColor: "#0f172a",
        themeHeadingFont: "Outfit, sans-serif",
        themeBodyFont: "Inter, sans-serif",
        themeBorderRadius: "1rem",
        themeSurfaceStyle: "elevated",
        faviconUrl: "https://cdn.example.com/favicon.png",
      },
    });
    expect(runtimeTheme.borderRadius).toBe("1rem");
    expect(runtimeTheme.surfaceStyle).toBe("elevated");
    expect(runtimeTheme.faviconUrl).toBe("https://cdn.example.com/favicon.png");
  });
});
