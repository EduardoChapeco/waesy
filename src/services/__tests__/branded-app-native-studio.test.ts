import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BRANDED_APP_SECTION_CATEGORIES,
  BRANDED_APP_SECTION_TYPE_LIST,
  createNativeAppSection,
  getAllBrandedAppSections,
  getBrandedAppSectionMeta,
  isBrandedAppSectionVisibleNow,
  resolveNativeSectionType,
} from "@/lib/branded-app-sections-registry";
import {
  BRANDED_APP_NATIVE_TEMPLATES,
  convertMarketplaceSurfaceToVitrineTemplate,
  materializeTemplateSectionsForApp,
} from "@/lib/branded-app-templates-library";

describe("Waesy App Próprio & App Studio — 100% Nativo (Zero Omni-Coupling)", () => {
  it("registra mais de 70 seções nativas cobrindo todas as 7 categorias e sem omni_block/omni_document", () => {
    const all = getAllBrandedAppSections();
    expect(all.length).toBeGreaterThanOrEqual(70);
    expect(BRANDED_APP_SECTION_TYPE_LIST).not.toContain("omni_block");
    expect(BRANDED_APP_SECTION_TYPE_LIST).not.toContain("omni_document");

    for (const cat of BRANDED_APP_SECTION_CATEGORIES) {
      const count = all.filter((s) => s.category === cat.id).length;
      expect(count).toBeGreaterThan(0);
    }
  });

  it("cria seções nativas com config.style e config.visibility padronizados", () => {
    const sec = createNativeAppSection("tourism_quote_hero", {
      storeId: "store-123",
      tabId: "home",
      sectionOrder: 0,
    });
    expect(sec.section_type).toBe("tourism_quote_hero");
    expect(sec.store_id).toBe("store-123");
    expect(sec.config.style?.aspectRatio).toBe("16:9");
    expect(sec.config.visibility?.show_on_mobile).toBe(true);
    expect(sec.config.visibility?.show_on_desktop).toBe(true);

    expect(resolveNativeSectionType("omni_block")).toBe("highlight_cards");
    expect(resolveNativeSectionType("vitrine_buttons_dock")).toBe("buttons_dock");
    expect(getBrandedAppSectionMeta("buttons_dock").defaultLayout).toBe("dock");
  });

  it("respeita agendamento temporal (B.29) e visibilidade por dispositivo", () => {
    const now = new Date("2026-12-10T12:00:00Z");

    const futureSec = createNativeAppSection("flash_sale_hero", {
      storeId: "store-1",
      configOverride: {
        visibility: {
          starts_at: "2026-12-11T00:00:00Z",
          show_on_mobile: true,
          show_on_desktop: true,
        },
      },
    });
    expect(isBrandedAppSectionVisibleNow(futureSec, now)).toBe(false);

    const expiredSec = createNativeAppSection("flash_sale_hero", {
      storeId: "store-1",
      configOverride: {
        visibility: {
          ends_at: "2026-12-09T23:59:59Z",
          show_on_mobile: true,
          show_on_desktop: true,
        },
      },
    });
    expect(isBrandedAppSectionVisibleNow(expiredSec, now)).toBe(false);

    const mobileOnly = createNativeAppSection("buttons_dock", {
      storeId: "store-1",
      configOverride: {
        visibility: {
          show_on_mobile: true,
          show_on_desktop: false,
        },
      },
    });
    expect(isBrandedAppSectionVisibleNow(mobileOnly, now, "mobile")).toBe(true);
    expect(isBrandedAppSectionVisibleNow(mobileOnly, now, "desktop")).toBe(false);
  });

  it("converte Vitrines CMS (marketplace_surfaces/sections) em templates reutilizáveis escopados ao store_id", () => {
    expect(BRANDED_APP_NATIVE_TEMPLATES.length).toBeGreaterThanOrEqual(8);

    const vitrineTpl = convertMarketplaceSurfaceToVitrineTemplate({
      id: "surf-1",
      slug: "vitrine-verao",
      title: "Vitrine de Verão",
      description: "Campanha sazonal",
      sections: [
        {
          id: "ms-1",
          type: "hero_banner",
          title: "Banner Verão",
          layout_variant: "banner_large",
          data_source: "auto",
          item_limit: 6,
          sort_order: 0,
          is_active: true,
        },
        {
          id: "ms-2",
          type: "product_rail",
          title: "Ofertas da Temporada",
          layout_variant: "grid_4",
          data_source: "flash_deals",
          item_limit: 12,
          sort_order: 1,
          is_active: true,
        },
        {
          id: "ms-3",
          type: "product_rail",
          title: "Inativa",
          is_active: false,
          sort_order: 2,
        },
      ],
    });

    expect(vitrineTpl.source).toBe("marketplace_surface");
    expect(vitrineTpl.sections).toHaveLength(2);
    expect(vitrineTpl.sections[0].section_type).toBe("metamorphic_banner");
    expect(vitrineTpl.sections[1].source_type).toBe("offers");

    const materialized = materializeTemplateSectionsForApp(vitrineTpl, {
      storeId: "store-abc",
      tabId: "home",
      startingOrder: 0,
    });
    expect(materialized).toHaveLength(2);
    expect(materialized.every((s) => s.store_id === "store-abc" && s.tab_id === "home")).toBe(true);
  });

  it("garante zero acoplamento com OmniPageRenderer/OmniEditor/experience_documents e 100% bucket store-assets nos arquivos principais", () => {
    const root = process.cwd();
    const checkedFiles = [
      "src/components/branded-app/app-sections-renderer.tsx",
      "src/components/branded-app/branded-app-workspace-editor.tsx",
      "src/components/branded-app/studio/branded-app-section-inspector.tsx",
      "src/components/branded-app/studio/branded-app-template-gallery.tsx",
      "src/components/branded-app/studio/branded-app-identity-domain-panel.tsx",
      "src/services/branded-app.functions.ts",
    ];

    for (const rel of checkedFiles) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      expect(content).not.toContain("OmniPageRenderer");
      expect(content).not.toContain("BuilderAddPanel3Col");
      expect(content).not.toContain("UniversalBlockInspector");
      expect(content).not.toContain("VitrineBlockInspector");
      expect(content).not.toContain("experience_documents");
      expect(content).not.toContain("omni_block");
      expect(content).not.toContain("omni_document");
    }

    // Bloco C: Modo Construtor bloqueando cliques + pb-32 pb-safe + data-app-chrome
    const previewRoute = fs.readFileSync(path.join(root, "src/routes/app.preview.$slug.tsx"), "utf8");
    expect(previewRoute).toContain('interactionMode !== "builder"');
    expect(previewRoute).toContain("e.preventDefault()");
    expect(previewRoute).toContain("e.stopPropagation()");
    expect(previewRoute).toContain("data-app-chrome");

    const shellSrc = fs.readFileSync(path.join(root, "src/components/branded-app/branded-app-shell.tsx"), "utf8");
    const chromeHeaderSrc = fs.readFileSync(path.join(root, "src/features/branded-app/runtime/chrome/AppChromeHeader.tsx"), "utf8");
    const bottomNavSrc = fs.readFileSync(path.join(root, "src/components/branded-app/BrandedAppBottomNav.tsx"), "utf8");
    const railSrc = fs.readFileSync(path.join(root, "src/components/branded-app/studio/BrandedAppStudioRail.tsx"), "utf8");
    expect(shellSrc).toContain("AppChromeHeader");
    expect(chromeHeaderSrc).toContain('data-app-chrome="header"');
    expect(shellSrc).toContain("BrandedAppBottomNav");
    expect(shellSrc).toContain("pb-32 pb-safe");
    expect(bottomNavSrc).toContain('data-app-chrome="bottom_nav"');
    expect(railSrc).not.toContain("/workspace/builder");

    // Bloco D: Zero wireframe tracejado "Aguardando dados"
    const rendererSrc = fs.readFileSync(path.join(root, "src/components/branded-app/app-sections-renderer.tsx"), "utf8");
    expect(rendererSrc).not.toContain("Aguardando dados");
    expect(rendererSrc).not.toContain("border-dashed");

    // Bloco E: Inspetor 3 abas (Conteúdo | Estilo | Regras) + colunas + agendamento
    const inspectorSrc = fs.readFileSync(path.join(root, "src/components/branded-app/studio/branded-app-section-inspector.tsx"), "utf8");
    expect(inspectorSrc).toContain("Colunas (Mobile)");
    expect(inspectorSrc).toContain("Colunas (Desktop)");
    expect(inspectorSrc).toContain("Agendamento Temporal");
    expect(inspectorSrc).toContain("Escolher da Biblioteca de Mídias");

    // Bloco G: Favicon sem input URL manual, usando bucket store-assets
    const cmsThemeSrc = fs.readFileSync(path.join(root, "src/components/branded-app/studio/branded-app-cms-theme-section.tsx"), "utf8");
    expect(cmsThemeSrc).not.toContain("Favicon (URL)");
    expect(cmsThemeSrc).toContain('bucket="store-assets"');

    // Bloco H: assertStoreAccess em listReusableVitrineTemplatesFn
    const bffSrc = fs.readFileSync(path.join(root, "src/services/branded-app.functions.ts"), "utf8");
    expect(bffSrc).toMatch(/if\s*\(storeId\)\s*\{\s*await assertStoreAccess\(identity, undefined, storeId\);/);
  });
});
