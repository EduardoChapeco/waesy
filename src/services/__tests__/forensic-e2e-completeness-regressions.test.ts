import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { resolveBlockBoundData } from "@/lib/builder/block-data-resolver";
import { renderExtendedNativeSection } from "@/components/branded-app/native-extended-sections";
import { renderNativeAppSectionView } from "@/components/branded-app/native-section-views";
import { PUBLIC_STORE_SELECT_COLUMNS } from "@/services/branded-app/branded-app-queries.server";
import { BRANDED_APP_SECTION_CATEGORIES } from "@/lib/branded-app-sections-registry";
import type { BrandedAppRuntimeBundleDTO, BrandedAppSectionDTO } from "@/types/branded-app";

function readRepo(rel: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
}

function makeEmptyBundle(): BrandedAppRuntimeBundleDTO {
  return {
    store: {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "loja-teste",
      name: "Loja Teste",
      city: "Florianópolis",
      state: "SC",
      logo_url: null,
      banner_url: null,
      settings: {},
    },
    appConfig: {
      app_name: "Loja Teste",
      short_name: "Teste",
      navigation_tabs: [],
      settings: {},
    },
    sections: [],
    categories: [],
    collections: [],
    products: [],
    services: [],
    resources: [],
    tourismItems: [],
    events: [],
    classifieds: [],
    banners: [],
    flyers: [],
    jobs: [],
    reviews: [],
    posts: [],
    stories: [],
    coupons: [],
    cmsCollections: [
      {
        id: "col-1",
        store_id: "11111111-1111-4111-8111-111111111111",
        name: "Roteiros Reais",
        slug: "roteiros-reais",
        is_public: true,
        fields: [],
        items: [
          {
            id: "item-1",
            title: "Serra Gaúcha",
            status: "published",
            data: { descricao: "Roteiro completo", preco: 1490, stage: "Confirmado" },
          },
        ],
      },
    ],
    subscriptionPlans: [],
  } as unknown as BrandedAppRuntimeBundleDTO;
}

describe("Forensic E2E Completeness & Zero-Fake Regressions", () => {
  it("1. BFF x SQL column parity: zero nonexistent columns across branded-app, cms, ai-architect, surface-cms, gift-campaigns and lead-forms", () => {
    const brandedAppSrc = readRepo("src/services/branded-app.functions.ts");
    const cmsSrc = readRepo("src/services/cms-collections.functions.ts");
    const aiArchSrc = readRepo("src/services/branded-app/app-ai-architect.functions.ts");
    const surfaceSrc = readRepo("src/services/surface-cms.functions.ts");
    const giftSrc = readRepo("src/services/gift-campaigns.functions.ts");
    const leadFormsSrc = readRepo("src/services/lead-forms.functions.ts");

    expect(brandedAppSrc).not.toMatch(/\.from\("posts"\)[\s\S]{0,120}\.eq\("store_id"/);
    expect(brandedAppSrc).toContain("product_categories(category_id)");
    expect(brandedAppSrc).toContain('rpc("branded_app_publish_atomic"');
    expect(cmsSrc).toContain('"author_store_id"');
    expect(aiArchSrc).not.toContain("description, category, primary_niche_id");
    expect(surfaceSrc).not.toContain('type: "store"');
    expect(giftSrc).not.toContain("brand_color, whatsapp_phone");
    expect(leadFormsSrc).toContain("routing_target");
    expect(leadFormsSrc).toContain("entity_form_binding_id");
    expect(leadFormsSrc).toContain("idempotency_key");
    expect(leadFormsSrc).toContain("crm_lead_id");
    expect(leadFormsSrc).not.toContain("linked_lead_id");
    expect(leadFormsSrc).not.toContain("price_cents, niche_id");

    // PUBLIC_STORE_SELECT_COLUMNS must not reference removed/nonexistent stores columns
    for (const badCol of ["latitude", "longitude", "category", "is_verified", "website", "instagram"]) {
      expect(PUBLIC_STORE_SELECT_COLUMNS.split(",").map((c) => c.trim())).not.toContain(badCol);
    }
  });

  it("2. Extended sections dispatcher runs BEFORE generic services/classifieds catch-alls in AppSectionsRenderer", () => {
    const rendererSrc = readRepo("src/components/branded-app/app-sections-renderer.tsx");
    const extendedIdx = rendererSrc.indexOf("const extendedNode = renderExtendedNativeSection(");
    const servicesIdx = rendererSrc.indexOf("// 5.1 Serviços & Agendamento");
    const classifiedsIdx = rendererSrc.indexOf("// 5.2 Portfólio, Veículos, Imóveis & Classificados da Loja");

    expect(extendedIdx).toBeGreaterThan(-1);
    expect(servicesIdx).toBeGreaterThan(extendedIdx);
    expect(classifiedsIdx).toBeGreaterThan(extendedIdx);
  });

  it("3. CMS explicit binding (V06/Q25): never falls back to collections[0] when unbound, and supports PT-BR + table/kanban viewModes when bound", () => {
    const bundle = makeEmptyBundle();
    const unboundSection: BrandedAppSectionDTO = {
      id: "sec-unbound",
      store_id: bundle.store.id,
      section_type: "cms_collection_view",
      section_order: 0,
      title: "Coleção Sem Vínculo",
      is_active: true,
      layout_mode: "grid",
      source_type: "cms_collection",
      source_id: null,
      tab_id: "home",
      items_limit: 6,
      config: {},
    };
    const unboundHtml = renderToStaticMarkup(
      React.createElement(React.Fragment, null, renderExtendedNativeSection({ section: unboundSection, bundle, isPreview: false })),
    );
    expect(unboundHtml).toBe("");

    const boundTableSection: BrandedAppSectionDTO = {
      ...unboundSection,
      id: "sec-bound-table",
      source_id: "roteiros-reais",
      config: { collectionSlug: "roteiros-reais", viewMode: "table" },
    };
    const tableHtml = renderToStaticMarkup(
      React.createElement(React.Fragment, null, renderExtendedNativeSection({ section: boundTableSection, bundle })),
    );
    expect(tableHtml).toContain("<table");
    expect(tableHtml).toContain("Serra Gaúcha");
    expect(tableHtml).toContain("Roteiro completo");

    const boundKanbanSection: BrandedAppSectionDTO = {
      ...boundTableSection,
      id: "sec-bound-kanban",
      config: { collectionSlug: "roteiros-reais", viewMode: "kanban" },
    };
    const kanbanHtml = renderToStaticMarkup(
      React.createElement(React.Fragment, null, renderExtendedNativeSection({ section: boundKanbanSection, bundle })),
    );
    expect(kanbanHtml).toContain("Confirmado");
    expect(kanbanHtml).toContain("Serra Gaúcha");

    // Builder resolver must also NOT fall back to allCols[0] when slug is omitted
    const resolved = resolveBlockBoundData(
      { id: "b1", type: "cms_collection_grid", config: {} } as any,
      { cmsCollections: bundle.cmsCollections as any },
    );
    expect(resolved.activeCmsCollection).toBeNull();
    expect(resolved.cmsItems).toEqual([]);
  });

  it("4. Zero-Fake runtime: empty native showcase/hero/section widgets omit cleanly instead of rendering fabricated arrays or midnight countdowns", () => {
    const bundle = makeEmptyBundle();
    const emptyTypes = [
      "bento_tetris_grid",
      "service_pricing_table",
      "specialist_team_grid",
      "trust_badges",
      "size_guide_table",
      "tourism_services_grid",
      "property_features_grid",
      "hotpages",
      "shop_the_look_hotspots",
      "before_after_slider",
      "video_section",
      "travel_itinerary_timeline",
      "faq_accordion",
      "countdown_timer",
      "restaurant_hours_delivery",
    ] as const;

    for (const sectionType of emptyTypes) {
      const section: BrandedAppSectionDTO = {
        id: `sec-${sectionType}`,
        store_id: bundle.store.id,
        section_type: sectionType,
        section_order: 0,
        title: "Teste",
        is_active: true,
        layout_mode: "grid",
        source_type: "manual",
        source_id: null,
        tab_id: "home",
        items_limit: 6,
        config: {},
      };
      const html = renderToStaticMarkup(
        React.createElement(React.Fragment, null, renderNativeAppSectionView({ section, bundle })),
      );
      expect(html, `Section ${sectionType} must not render synthetic fallback when empty`).toBe("");
    }
  });

  it("5. Security & Studio parity: storage admin bucket guards, conversion category, and atomic publish RLS migration", () => {
    const storageSrc = readRepo("src/services/storage.functions.ts");
    const bindingsSrc = readRepo("src/services/entity-form-bindings.functions.ts");
    const migrationSql = readRepo(
      "supabase/migrations/20270925000000_forensic_e2e_security_atomic_publish_and_rls.sql",
    );

    expect(storageSrc).toContain("Arquivos SVG não são permitidos em upload de assets de marca");
    expect((storageSrc.match(/adminOnlyBuckets\.has\(bucket\)/g) || []).length).toBeGreaterThanOrEqual(3);
    expect(bindingsSrc).toContain("isEntityPubliclyVisible");
    expect(bindingsSrc).toContain("Não foi possível verificar os formulários obrigatórios");
    expect(BRANDED_APP_SECTION_CATEGORIES.some((c) => c.id === "conversion")).toBe(true);
    expect(migrationSql).toContain("CREATE OR REPLACE FUNCTION public.branded_app_publish_atomic");
    expect(migrationSql).toContain('DROP POLICY IF EXISTS "cms_media_staff_insert"');
    expect(migrationSql).toContain('CREATE POLICY "store_page_sections_published_public_read"');
  });
});
