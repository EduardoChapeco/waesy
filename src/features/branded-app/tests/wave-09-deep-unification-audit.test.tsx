import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getBrandedAppSectionMeta } from "@/lib/branded-app-sections-registry";
import { renderNativeAppSectionView } from "@/components/branded-app/native-section-views";
import { BrandedAppSectionInspector } from "@/components/branded-app/studio/branded-app-section-inspector";
import { BrandedAppBottomNav } from "@/components/branded-app/BrandedAppBottomNav";
import type { BrandedAppRuntimeBundleDTO, BrandedAppSectionDTO } from "@/types/branded-app";

function readRepo(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Wave 09 — Deep Unification, Zero-Legacy & Portal/BFF/Tile Parity", () => {
  it("1. Dialog e Sheet consomem useAppThemeScope().portalContainer para herdar tokens do tenant", () => {
    const dialogSrc = readRepo("src/components/ui/dialog.tsx");
    const sheetSrc = readRepo("src/components/ui/sheet.tsx");

    expect(dialogSrc).toContain("useAppThemeScope");
    expect(dialogSrc).toContain("container={appThemeScope?.portalContainer ?? undefined}");
    expect(sheetSrc).toContain("useAppThemeScope");
    expect(sheetSrc).toContain("container={appThemeScope?.portalContainer ?? undefined}");
  });

  it("2. Formulários interativos do App chamam submitContactMessage BFF real com consentimento (zero fake toast)", () => {
    const interactiveSrc = readRepo("src/components/branded-app/renderers/native-interactive-views.tsx");

    expect(interactiveSrc).toContain("submitContactMessage");
    expect(interactiveSrc).not.toContain("Pré-reserva selecionada");
    expect(interactiveSrc).toContain("isSubmitting");
    expect(interactiveSrc).toContain("consent");
  });

  it("3. tourism_cvc_dock, buttons_dock e category_icon_grid suportam tiles com imagens individuais PNG/WebP", () => {
    const cvcMeta = getBrandedAppSectionMeta("tourism_cvc_dock");
    expect(cvcMeta.supportsCards).toBe(true);

    const mockBundle = {
      store: { id: "s1", slug: "excelencia-tour", name: "Excelência Tour" },
      appConfig: { navigation_tabs: [] },
      products: [],
      services: [],
      tourismItems: [],
    } as unknown as BrandedAppRuntimeBundleDTO;

    const dockSection: BrandedAppSectionDTO = {
      id: "sec-dock-1",
      store_id: "s1",
      section_type: "buttons_dock",
      section_order: 0,
      title: "Atalhos",
      is_active: true,
      layout_mode: "dock",
      source_type: "manual",
      source_id: null,
      tab_id: "home",
      items_limit: 5,
      config: {
        cards: [
          {
            id: "tile-pacotes",
            title: "Pacotes",
            imageUrl: "https://cdn.example.com/pacotes.png",
          },
          {
            id: "tile-hoteis",
            title: "Hotéis",
            imageUrl: "https://cdn.example.com/hoteis.webp",
          },
        ],
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        renderNativeAppSectionView({ section: dockSection, bundle: mockBundle }),
      ),
    );
    expect(html).toContain('data-node-id="tile-pacotes"');
    expect(html).toContain('src="https://cdn.example.com/pacotes.png"');
    expect(html).toContain('data-node-id="tile-hoteis"');
    expect(html).toContain('src="https://cdn.example.com/hoteis.webp"');

    const rendererSrc = readRepo("src/components/branded-app/app-sections-renderer.tsx");
    expect(rendererSrc).toContain("AppServiceDock");
    expect(rendererSrc).toContain('section.section_type === "tourism_cvc_dock"');
  });

  it("4. BrandedAppSectionInspector renderiza breadcrumb Tela > Seção > Item e destaca tile selecionado", () => {
    const section: BrandedAppSectionDTO = {
      id: "sec-cvc",
      store_id: "s1",
      section_type: "tourism_cvc_dock",
      section_order: 0,
      title: "Serviços de Viagem",
      is_active: true,
      layout_mode: "dock",
      source_type: "tourism",
      source_id: null,
      tab_id: "home",
      items_limit: 5,
      config: {
        cards: [
          { id: "tile-pacotes", title: "Pacotes", imageUrl: null },
          { id: "tile-hoteis", title: "Hotéis", imageUrl: null },
        ],
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(BrandedAppSectionInspector, {
        section,
        sectionIndex: 0,
        totalSections: 1,
        storeSlug: "excelencia-tour",
        cityTargetingEnabled: false,
        navigationTabs: [{ id: "home", label: "Início", kind: "home", enabled: true }],
        layoutModeOptions: [{ value: "dock", label: "Dock" }],
        categories: [],
        collections: [],
        forms: [],
        selectedChildNodeId: "tile-hoteis",
        resolveDefaultSourceForSectionType: () => "tourism",
        onUpdateSection: () => {},
        onSelectPreviewTab: () => {},
        onMove: () => {},
        onDuplicate: () => {},
        onRemove: () => {},
        onClose: () => {},
      }),
    );

    expect(html).toContain('data-testid="inspector-selection-breadcrumb"');
    expect(html).toContain("Início");
    expect(html).toContain("Serviços de Viagem");
    expect(html).toContain("Hotéis");
    expect(html).toContain("Selecionado");
  });

  it("5. Workspace Editor tem autosave coalescido isolado por tenant, atalhos e zero link legado Omni Builder", () => {
    const editorSrc = readRepo("src/components/branded-app/branded-app-workspace-editor.tsx");
    const previewSrc = readRepo("src/routes/app.preview.$slug.tsx");

    expect(editorSrc).toContain("waesy:studio-draft:v1:");
    expect(editorSrc).toContain("Restaurar Rascunho");
    expect(editorSrc).toContain('e.key === "Escape"');
    expect(editorSrc).toContain('e.key === "Delete"');
    expect(editorSrc).toContain("selectedChildNodeId");
    expect(editorSrc).not.toContain(">Omni Builder<");

    expect(previewSrc).toContain("BRIDGE_PROTOCOL_CHANNEL");
    expect(previewSrc).toContain("data-node-id");
    expect(previewSrc).toContain("childNodeId");
    expect(previewSrc).toContain("no-store, private");
    expect(previewSrc).toContain("sessionNonceRef");
  });

  it("6. hotpages vs property_features_grid e table_order_comanda vs table_booking_card têm anatomias distintas", () => {
    const mockBundle = {
      store: { id: "s1", slug: "demo", name: "Demo Store", city: "Florianópolis" },
      appConfig: { navigation_tabs: [] },
      products: [],
      services: [],
      tourismItems: [],
    } as unknown as BrandedAppRuntimeBundleDTO;

    const propertyHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        renderNativeAppSectionView({
          section: {
            id: "s-prop",
            store_id: "s1",
            section_type: "property_features_grid",
            section_order: 0,
            title: "Ficha Técnica",
            is_active: true,
            layout_mode: "grid",
            source_type: "manual",
            source_id: null,
            tab_id: "home",
            items_limit: 4,
            config: {
              cards: [{ id: "sp1", title: "Área Privativa", tag: "Dimensão", priceLabel: "142 m²" }],
            },
          },
          bundle: mockBundle,
        }),
      ),
    );
    const hotpageHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        renderNativeAppSectionView({
          section: {
            id: "s-hp",
            store_id: "s1",
            section_type: "hotpages",
            section_order: 1,
            title: "Coleções Editoriais",
            is_active: true,
            layout_mode: "grid",
            source_type: "manual",
            source_id: null,
            tab_id: "home",
            items_limit: 4,
            config: {
              cards: [{ id: "hp1", title: "Guia Inverno 2026", tag: "Especial" }],
            },
          },
          bundle: mockBundle,
        }),
      ),
    );

    expect(propertyHtml).toContain('data-native-widget="property_features_grid"');
    expect(propertyHtml).toContain("<dl");
    expect(propertyHtml).toContain("142 m²");

    expect(hotpageHtml).toContain('data-native-widget="hotpages"');
    expect(hotpageHtml).toContain("Abrir página");
    expect(hotpageHtml).not.toContain("<dl");

    const comandaHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        renderNativeAppSectionView({
          section: {
            id: "s-com",
            store_id: "s1",
            section_type: "table_order_comanda",
            section_order: 2,
            title: "Comanda",
            is_active: true,
            layout_mode: "grid",
            source_type: "manual",
            source_id: null,
            tab_id: "home",
            items_limit: 4,
            config: {},
          },
          bundle: mockBundle,
        }),
      ),
    );
    const bookingHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        renderNativeAppSectionView({
          section: {
            id: "s-book",
            store_id: "s1",
            section_type: "table_booking_card",
            section_order: 3,
            title: "Reservar Mesa",
            is_active: true,
            layout_mode: "grid",
            source_type: "manual",
            source_id: null,
            tab_id: "home",
            items_limit: 4,
            config: {},
          },
          bundle: mockBundle,
        }),
      ),
    );

    expect(comandaHtml).toContain('data-native-widget="table_order_comanda"');
    expect(comandaHtml).toContain("Número da mesa");
    expect(bookingHtml).toContain('data-native-widget="table_booking_card"');
    expect(bookingHtml).toContain('type="date"');
    expect(bookingHtml).toContain('type="time"');
  });

  it("7. BrandedAppBottomNav suporta ícone PNG/WebP customizado, badge e showLabels=false com aria-label acessível", () => {
    const html = renderToStaticMarkup(
      React.createElement(BrandedAppBottomNav, {
        tabs: [
          {
            id: "home",
            label: "Início",
            icon: "Home",
            icon_url: "https://cdn.example.com/custom-home.png",
            badge_text: "Novo",
            kind: "home",
            enabled: true,
            order: 0,
          },
        ],
        activeTabId: "home",
        themeColor: "#0055FF",
        navStyle: "floating_pill",
        showLabels: false,
        builderMode: false,
        selectedTarget: null,
        onTabClick: () => {},
        renderTabIcon: () => null,
      }),
    );

    expect(html).toContain('src="https://cdn.example.com/custom-home.png"');
    expect(html).toContain('aria-label="Início"');
    expect(html).toContain('data-bottom-nav-labels="hidden"');
    expect(html).toContain("Novo");

    const editorSrc = readRepo("src/components/branded-app/branded-app-workspace-editor.tsx");
    const shellSrc = readRepo("src/components/branded-app/branded-app-shell.tsx");
    expect(editorSrc).toContain("captureHistorySnapshot");
    expect(editorSrc).toContain("tab-delete-dependency-guard");
    expect(editorSrc).toContain("chromeOverrides");
    expect(shellSrc).toContain("chromeOverrides");
  });
});
