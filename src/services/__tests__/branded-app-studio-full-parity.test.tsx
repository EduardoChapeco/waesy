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

import { AppSectionsRenderer } from "@/components/branded-app/app-sections-renderer";
import {
  convertBlockTypeToBrandedAppSection,
  convertOmniBlockInstanceToBrandedAppSection,
  convertSectionTemplateToBrandedAppSection,
  convertStudioTemplateToBrandedAppSections,
} from "@/components/branded-app/studio/branded-app-section-template-adapter";
import { BrandedAppTemplateGallery } from "@/components/branded-app/studio/branded-app-template-gallery";
import { BrandedAppSectionInspector } from "@/components/branded-app/studio/branded-app-section-inspector";
import { sectionTemplates } from "@/lib/builder/section-templates";
import { STUDIO_TEMPLATE_CATALOG } from "@/lib/builder/studio-catalog";
import { isBrandedAppSafeOmniBlock } from "@/lib/branded-app-links";
import { isVitrineAppBlock } from "@/components/builder/vitrine-block-inspector";
import type { BrandedAppRuntimeBundleDTO, BrandedAppSectionDTO } from "@/types/branded-app";

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

const TEST_STORE_ID = "22222222-2222-4222-8222-222222222222";

function buildEmptyBundle(sections: BrandedAppSectionDTO[]): BrandedAppRuntimeBundleDTO {
  return {
    store: {
      id: TEST_STORE_ID,
      name: "Loja Paridade",
      slug: "loja-paridade",
      description: "App de teste de paridade",
      settings: {},
    },
    brandKit: null,
    appConfig: {
      store_id: TEST_STORE_ID,
      app_name: "Loja Paridade",
      short_name: "Paridade",
      template_id: "standard_catalog",
      is_app_enabled: true,
      is_published: true,
      theme_color: "#09090b",
      background_color: "#ffffff",
      entry_animation: "pulse",
      display_mode: "standalone",
      orientation: "portrait",
      start_url: "/app/loja-paridade?source=pwa",
      cache_version: 3,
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
        {
          id: "catalogo",
          label: "Catálogo",
          icon: "ShoppingBag",
          kind: "catalog",
          enabled: true,
          order: 1,
          show_in_bottom_nav: true,
        },
      ],
      niche_features: {},
      settings: {},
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
    stories: [],
    hotOffers: [],
    coupons: [],
    giftCardProducts: [],
    leadForms: [],
    omniDocuments: [],
  };
}

describe("SPEC-20261203 — Paridade Completa do App Studio (Workstation, Blocos 3-Colunas, Galeria Studio, Preview Completo e IA)", () => {
  it("REQ-APP-01: Propaga todos os 15 datasets reais no BFF e exibe placeholder editorial honesto apenas no modo isPreview (omitindo no runtime público)", () => {
    const bffSrc = readRepoFile("src/services/branded-app.functions.ts");
    const editorSrc = readRepoFile("src/components/branded-app/branded-app-workspace-editor.tsx");

    const requiredDatasets = [
      "products",
      "services",
      "bookingResources",
      "tourismItems",
      "events",
      "classifieds",
      "banners",
      "flyers",
      "jobs",
      "reviews",
      "posts",
      "stories",
      "hotOffers",
      "coupons",
      "giftCardProducts",
    ];

    for (const key of requiredDatasets) {
      expect(bffSrc).toContain(key);
      expect(editorSrc).toContain(`previewData?.${key}`);
    }

    const emptyDataSections: BrandedAppSectionDTO[] = [
      {
        id: "sec-banner",
        store_id: TEST_STORE_ID,
        section_type: "banner_carousel",
        section_order: 0,
        title: "Banners da Semana",
        is_active: true,
        layout_mode: "banner",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-coupons",
        store_id: TEST_STORE_ID,
        section_type: "coupons_grid",
        section_order: 1,
        title: "Cupons VIP",
        is_active: true,
        layout_mode: "grid",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-giftcards",
        store_id: TEST_STORE_ID,
        section_type: "gift_cards",
        section_order: 2,
        title: "Vale-Presente",
        is_active: true,
        layout_mode: "grid",
        source_type: "all",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-jobs",
        store_id: TEST_STORE_ID,
        section_type: "jobs_board",
        section_order: 3,
        title: "Trabalhe Conosco",
        is_active: true,
        layout_mode: "list",
        source_type: "jobs",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-reviews",
        store_id: TEST_STORE_ID,
        section_type: "reviews_showcase",
        section_order: 4,
        title: "Avaliações Reais",
        is_active: true,
        layout_mode: "list",
        source_type: "reviews",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-news",
        store_id: TEST_STORE_ID,
        section_type: "news_feed",
        section_order: 5,
        title: "Blog & Novidades",
        is_active: true,
        layout_mode: "list",
        source_type: "news",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      },
      {
        id: "sec-blocked-omni",
        store_id: TEST_STORE_ID,
        section_type: "omni_block",
        section_order: 6,
        title: "Bloco Global Proibido",
        is_active: true,
        layout_mode: "grid",
        source_type: "omni",
        source_id: "vitrine_ifood_header",
        tab_id: "home",
        items_limit: 6,
        config: { omni_block_id: "vitrine_ifood_header", omni_props: {} },
      },
      {
        id: "sec-unknown-omni",
        store_id: TEST_STORE_ID,
        section_type: "omni_block",
        section_order: 7,
        title: "Bloco Desconhecido",
        is_active: true,
        layout_mode: "grid",
        source_type: "omni",
        source_id: "bloco_inexistente_xyz",
        tab_id: "home",
        items_limit: 6,
        config: { omni_block_id: "bloco_inexistente_xyz", omni_props: {} },
      },
    ];

    const bundle = buildEmptyBundle(emptyDataSections);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    // Positivo: no Studio (isPreview=true), seções válidas sem dados continuam visíveis e clicáveis
    const previewHtml = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AppSectionsRenderer
          bundle={bundle}
          sections={emptyDataSections}
          activeTabId="home"
          isHomeTab
          isPreview
        />
      </QueryClientProvider>,
    );

    expect(previewHtml).toContain('data-preview-empty-section="true"');
    expect(previewHtml).toContain("Banners da Semana");
    expect(previewHtml).toContain("Cupons VIP");
    expect(previewHtml).toContain("Vale-Presente");
    expect(previewHtml).toContain("Trabalhe Conosco");
    expect(previewHtml).toContain("Avaliações Reais");
    expect(previewHtml).toContain("Blog &amp; Novidades");
    // Negativo de segurança: mesmo em isPreview, blocos bloqueados ou desconhecidos nunca viram placeholder
    expect(previewHtml).not.toContain("Bloco Global Proibido");
    expect(previewHtml).not.toContain("Bloco Desconhecido");
    // Anti-fake: nenhum fallback de imagem de estoque
    expect(previewHtml).not.toContain("unsplash.com");
    expect(previewHtml).not.toContain("pexels.com");

    // Negativo público (B.33): no runtime público (/app/$slug, isPreview=false), seções vazias são omitidas
    const publicHtml = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AppSectionsRenderer
          bundle={bundle}
          sections={emptyDataSections}
          activeTabId="home"
          isHomeTab
          isPreview={false}
        />
      </QueryClientProvider>,
    );
    expect(publicHtml).not.toContain('data-preview-empty-section="true"');
    expect(publicHtml).not.toContain("Cupons VIP");
    expect(publicHtml).not.toContain("Trabalhe Conosco");
  });

  it("REQ-APP-02: Converte templates do catálogo 3-colunas (sectionTemplates) para seções omni_block seguras e bloqueia blocos globais/inválidos", () => {
    const allTemplates = Object.values(sectionTemplates);
    expect(allTemplates.length).toBeGreaterThanOrEqual(40);

    let convertedCount = 0;
    for (let i = 0; i < allTemplates.length; i++) {
      const tpl = allTemplates[i];
      const res = convertSectionTemplateToBrandedAppSection(tpl, {
        storeId: TEST_STORE_ID,
        storeSlug: "loja-paridade",
        tabId: "home",
        sectionOrder: i,
      });
      if (res.ok) {
        convertedCount += 1;
        expect(res.section.section_type).toBe("omni_block");
        expect(res.section.source_type).toBe("omni");
        expect(res.section.config.omni_block_id).toBe(res.canonicalBlockId);
        expect(
          isBrandedAppSafeOmniBlock(res.canonicalBlockId, res.section.config.omni_props || {}),
        ).toBe(true);
      }
    }
    expect(convertedCount).toBeGreaterThanOrEqual(35);

    // Positivo: sanitiza URLs cross-marketplace preservando âncoras, WhatsApp e /app/$slug
    const safeAdapted = convertBlockTypeToBrandedAppSection(
      "hero_minimal_split",
      {
        storeId: TEST_STORE_ID,
        storeSlug: "loja-paridade",
        tabId: "home",
        sectionOrder: 0,
      },
      {
        ctaHref: "/gastronomia",
        secondaryHref: "#ofertas",
        whatsappUrl: "https://wa.me/554999999999",
        appLink: "/app/loja-paridade",
      },
      "Capa Oficial",
    );
    expect(safeAdapted.ok).toBe(true);
    if (safeAdapted.ok) {
      expect(safeAdapted.section.title).toBe("Capa Oficial");
      expect(safeAdapted.section.config.omni_props?.ctaHref).toBe("");
      expect(safeAdapted.section.config.omni_props?.secondaryHref).toBe("#ofertas");
      expect(safeAdapted.section.config.omni_props?.whatsappUrl).toBe("https://wa.me/554999999999");
      expect(safeAdapted.section.config.omni_props?.appLink).toBe("/app/loja-paridade");
    }

    // Negativo: rejeita bloco global proibido e bloco inexistente
    const blockedRes = convertBlockTypeToBrandedAppSection("vitrine_ifood_header", {
      storeId: TEST_STORE_ID,
      storeSlug: "loja-paridade",
      tabId: "home",
      sectionOrder: 0,
    });
    expect(blockedRes.ok).toBe(false);
    if (!blockedRes.ok) {
      expect(blockedRes.reason).toBe("blocked_global_block");
    }

    const unknownRes = convertOmniBlockInstanceToBrandedAppSection(
      { type: "bloco_fantasma_123", config: {}, styling: {} },
      {
        storeId: TEST_STORE_ID,
        storeSlug: "loja-paridade",
        tabId: "home",
        sectionOrder: 0,
      },
    );
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) {
      expect(unknownRes.reason).toBe("unknown_block");
    }
  });

  it("REQ-APP-03: Galeria completa STUDIO_TEMPLATE_CATALOG renderiza sem wireframe cartoon e converte todos os modelos com segurança", () => {
    expect(STUDIO_TEMPLATE_CATALOG.length).toBeGreaterThanOrEqual(15);

    const html = renderToStaticMarkup(
      <BrandedAppTemplateGallery
        activeTemplateId={STUDIO_TEMPLATE_CATALOG[0]?.id}
        onApplyStudioTemplate={vi.fn()}
      />,
    );

    expect(html).toContain('data-testid="branded-app-template-gallery"');
    expect(html).toContain("Catálogo Studio");
    expect(html).toContain("Prévia Real");
    expect(html).toContain("Usar Modelo");
    expect(html).toContain("Substituir Aba");
    expect(html).toContain("Adicionar");
    expect(html).toContain("waesy-dyn-bg");
    expect(html).toContain("h-11 min-h-11");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).not.toContain("TemplateWireframePreview");

    let templatesWithSections = 0;
    for (const tpl of STUDIO_TEMPLATE_CATALOG) {
      const converted = convertStudioTemplateToBrandedAppSections(tpl, {
        storeId: TEST_STORE_ID,
        storeSlug: "loja-paridade",
        tabId: "home",
      });
      if (converted.sections.length > 0) {
        templatesWithSections += 1;
      }
      for (const sec of converted.sections) {
        expect(sec.section_type).toBe("omni_block");
        expect(sec.config.omni_block_id).not.toBe("vitrine_ifood_header");
        expect(sec.config.omni_block_id).not.toBe("site_header");
        expect(sec.config.omni_block_id).not.toBe("site_footer");
      }
    }
    expect(templatesWithSections).toBeGreaterThanOrEqual(15);

    // Verifica fallback de hidratação no LiveTemplatePreviewModal para templates Studio
    const previewModalSrc = readRepoFile("src/components/builder/LiveTemplatePreviewModal.tsx");
    expect(previewModalSrc).toContain("template.blocks");
  });

  it("REQ-APP-04 & REQ-APP-05: Inspetor lateral dedicado aciona UniversalBlockInspector + VitrineBlockInspector, preserva alvos 44px e integra workstation/IA/Undo-Redo", () => {
    const standardOmniSection: BrandedAppSectionDTO = {
      id: "sec-hero-1",
      store_id: TEST_STORE_ID,
      section_type: "omni_block",
      section_order: 0,
      title: "Hero Principal",
      is_active: true,
      layout_mode: "grid",
      source_type: "omni",
      source_id: "hero_minimal_split",
      tab_id: "home",
      items_limit: 12,
      config: {
        omni_block_id: "hero_minimal_split",
        omni_props: { title: "Bem-vindo" },
        omni_styling: {},
      },
    };

    const capturedStandard: Array<{ blockId: string; isVitrine: boolean }> = [];
    const standardHtml = renderToStaticMarkup(
      <BrandedAppSectionInspector
        section={standardOmniSection}
        sectionIndex={0}
        totalSections={2}
        storeSlug="loja-paridade"
        cityTargetingEnabled={false}
        navigationTabs={[
          { id: "home", label: "Início", icon: "Home", kind: "home", enabled: true, order: 0, show_in_bottom_nav: true },
        ]}
        sectionTypeOptions={[{ value: "omni_block", label: "Bloco Omni" }]}
        layoutModeOptions={[{ value: "grid", label: "Grade" }]}
        categories={[]}
        collections={[]}
        forms={[]}
        omniDocuments={[]}
        resolveDefaultSourceForSectionType={(_t, f) => f}
        onUpdateSection={vi.fn()}
        onSelectPreviewTab={vi.fn()}
        onMove={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
        renderOmniInspector={({ blockDef, isVitrine }) => {
          capturedStandard.push({ blockId: blockDef.id, isVitrine });
          return <div data-testid="mock-omni-inspector">{blockDef.id}</div>;
        }}
      />,
    );

    expect(standardHtml).toContain('data-testid="branded-app-section-inspector"');
    expect(standardHtml).toContain('data-testid="mock-omni-inspector"');
    expect(standardHtml).toContain("Inspetor #1");
    expect(standardHtml).toContain("Duplicar seção");
    expect(standardHtml).toContain("h-11 min-h-11");
    expect(standardHtml).toContain("focus-visible:ring-2");
    expect(capturedStandard).toEqual([{ blockId: "hero_minimal_split", isVitrine: false }]);

    // Verifica detecção de bloco vitrine para acionar VitrineBlockInspector
    expect(isVitrineAppBlock("vitrine_product_shelf")).toBe(true);
    expect(isVitrineAppBlock("vitrine_metamorphic_banner")).toBe(true);
    expect(isVitrineAppBlock("hero_minimal_split")).toBe(false);

    const vitrineSection: BrandedAppSectionDTO = {
      ...standardOmniSection,
      id: "sec-vitrine-1",
      title: "Prateleira de Vitrine",
      source_id: "vitrine_product_shelf",
      config: {
        omni_block_id: "vitrine_product_shelf",
        omni_props: { sectionTitle: "Ofertas da Loja" },
        omni_styling: {},
      },
    };
    const capturedVitrine: Array<{ blockId: string; isVitrine: boolean }> = [];
    renderToStaticMarkup(
      <BrandedAppSectionInspector
        section={vitrineSection}
        sectionIndex={1}
        totalSections={2}
        storeSlug="loja-paridade"
        cityTargetingEnabled={false}
        navigationTabs={[
          { id: "home", label: "Início", icon: "Home", kind: "home", enabled: true, order: 0, show_in_bottom_nav: true },
        ]}
        sectionTypeOptions={[{ value: "omni_block", label: "Bloco Omni" }]}
        layoutModeOptions={[{ value: "grid", label: "Grade" }]}
        categories={[]}
        collections={[]}
        forms={[]}
        omniDocuments={[]}
        resolveDefaultSourceForSectionType={(_t, f) => f}
        onUpdateSection={vi.fn()}
        onSelectPreviewTab={vi.fn()}
        onMove={vi.fn()}
        onDuplicate={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
        renderOmniInspector={({ blockDef, isVitrine }) => {
          capturedVitrine.push({ blockId: blockDef.id, isVitrine });
          return <div data-testid="mock-vitrine-inspector">{blockDef.id}</div>;
        }}
      />,
    );
    expect(capturedVitrine).toEqual([{ blockId: "vitrine_product_shelf", isVitrine: true }]);

    // Verifica contratos de workstation 3 zonas, Undo/Redo, Layers, IA e rota ?tab=ai
    const editorSrc = readRepoFile("src/components/branded-app/branded-app-workspace-editor.tsx");
    const stylesSrc = readRepoFile("src/styles.css");
    const pwaRouteSrc = readRepoFile("src/routes/workspace.configuracoes.pwa.tsx");

    expect(editorSrc).toContain("BuilderAddPanel3Col");
    expect(editorSrc).toContain("BrandedAppTemplateGallery");
    expect(editorSrc).toContain("BrandedAppSectionInspector");
    expect(editorSrc).toContain("VitrineBlockInspector");
    expect(editorSrc).toContain("LovableAiSquadSplitPanel");
    expect(editorSrc).toContain("handleUndo");
    expect(editorSrc).toContain("handleRedo");
    expect(editorSrc).toContain("handleDuplicateSection");
    expect(editorSrc).toContain("data-inspector-open");
    expect(editorSrc).toContain("syntheticOmniDoc");

    expect(stylesSrc).toContain(".waesy-app-studio-inspector");
    expect(stylesSrc).toContain('[data-inspector-open="true"]');
    expect(pwaRouteSrc).toContain('"ai"');
    expect(pwaRouteSrc).toContain('"ia"');
  });
});
