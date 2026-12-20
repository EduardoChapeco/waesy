import { describe, expect, it } from "vitest";
import {
  APP_DOCUMENT_MAX_DEPTH,
  APP_DOCUMENT_MAX_NODES,
  APP_DOCUMENT_SCHEMA_VERSION,
  AppDocumentSchema,
  isSafeAppRuntimeUrl,
  validateAppDocumentIntegrity,
  type AppDocument,
  type VisualNode,
} from "../model/app-document.schema";
import {
  executeAppDocumentCommand,
  findAssetDependencies,
  findScreenDependencies,
} from "../model/app-document.commands";
import {
  hydrateAppDocumentFromLegacy,
  projectAppDocumentToLegacySections,
} from "../model/app-document.adapter";

function makeBaseDoc(appId = "store-tenant-a"): AppDocument {
  return AppDocumentSchema.parse({
    schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
    appId,
    templateId: "tourism_discovery",
    vertical: "tourism",
    theme: {
      presetId: "classic",
      mode: "light",
      surfaceStyle: "flat",
      primaryColor: "#1D4ED8",
      backgroundColor: "#FFFFFF",
      textColor: "#0F172A",
    },
    chrome: {
      variant: "discovery_greeting",
      greetingTemplate: "Olá!",
      headlineText: "Pesquise",
    },
    navigation: {
      mode: "bottom",
      bottomStyle: "floating_pill",
      items: [
        {
          id: "nav_home",
          label: "Início",
          icon: "Home",
          screenId: "home",
          enabled: true,
          order: 0,
        },
        {
          id: "nav_explore",
          label: "Explorar",
          icon: "Compass",
          screenId: "explore",
          enabled: true,
          order: 1,
        },
      ],
    },
    assets: {
      asset_mala: {
        id: "asset_mala",
        url: "https://cdn.waesy.com.br/store-assets/tenant-a/mala.webp",
        mimeType: "image/webp",
        width: 256,
        height: 256,
        alt: "Pacotes de viagem",
      },
    },
    screens: [
      {
        id: "home",
        slug: "home",
        title: "Início",
        kind: "public",
        systemRole: "home",
        rootNodeIds: ["sec_dock"],
      },
      {
        id: "explore",
        slug: "explorar",
        title: "Explorar",
        kind: "public",
        systemRole: "explore",
        rootNodeIds: [],
      },
    ],
    nodes: {
      sec_dock: {
        id: "sec_dock",
        type: "section",
        name: "Serviços",
        locked: false,
        childIds: ["tile_pacotes", "tile_hoteis"],
        props: {
          sectionType: "tourism_services_grid",
          title: "Serviços",
          layoutMode: "dock",
          columnsMobile: 4,
          columnsDesktop: 5,
          config: {},
        },
      },
      tile_pacotes: {
        id: "tile_pacotes",
        type: "service_tile",
        name: "Pacotes",
        locked: false,
        props: {
          label: "Pacotes",
          presentation: "image_text",
          imageAssetId: "asset_mala",
          imageFit: "contain",
          imageSize: "md",
          aspectRatio: "1/1",
          orientation: "top",
          surfaceStyle: "squircle",
          disabled: false,
          action: { type: "navigate_screen", screenId: "explore" },
        },
      },
      tile_hoteis: {
        id: "tile_hoteis",
        type: "service_tile",
        name: "Hotéis",
        locked: false,
        props: {
          label: "Hotéis",
          presentation: "icon_text",
          iconName: "Bed",
          imageFit: "contain",
          imageSize: "md",
          aspectRatio: "1/1",
          orientation: "top",
          surfaceStyle: "squircle",
          disabled: false,
          action: { type: "navigate_screen", screenId: "explore" },
        },
      },
    },
  });
}

describe("Onda 1 — Contrato Canônico AppDocument (Schema, Comandos, Integridade e Multi-Tenant)", () => {
  it("REQ-W1-01: valida documento íntegro e rejeita ciclos, profundidade excessiva e refs quebradas", () => {
    const validDoc = makeBaseDoc();
    const res = validateAppDocumentIntegrity(validDoc);
    expect(res.valid).toBe(true);
    expect(res.nodeCount).toBe(3);
    expect(res.maxDepthObserved).toBe(2);

    // Ciclo: sec_dock -> tile_pacotes (ou stack -> stack)
    const cyclicDoc: AppDocument = {
      ...validDoc,
      nodes: {
        ...validDoc.nodes,
        stack_a: {
          id: "stack_a",
          type: "stack",
          locked: false,
          childIds: ["stack_b"],
          props: { direction: "vertical", wrap: false, justify: "start", itemsAlign: "stretch" },
        },
        stack_b: {
          id: "stack_b",
          type: "stack",
          locked: false,
          childIds: ["stack_a"],
          props: { direction: "vertical", wrap: false, justify: "start", itemsAlign: "stretch" },
        },
      },
      screens: [
        { ...validDoc.screens[0], rootNodeIds: ["stack_a"] },
        validDoc.screens[1],
      ],
    };
    const cyclicRes = validateAppDocumentIntegrity(cyclicDoc);
    expect(cyclicRes.valid).toBe(false);
    expect(cyclicRes.issues.some((i) => i.code === "CYCLE_DETECTED")).toBe(true);

    // Profundidade > APP_DOCUMENT_MAX_DEPTH
    const deepNodes: Record<string, VisualNode> = {};
    for (let i = 1; i <= APP_DOCUMENT_MAX_DEPTH + 2; i++) {
      deepNodes[`d_${i}`] = {
        id: `d_${i}`,
        type: "stack",
        locked: false,
        childIds: i < APP_DOCUMENT_MAX_DEPTH + 2 ? [`d_${i + 1}`] : [],
        props: { direction: "vertical", wrap: false, justify: "start", itemsAlign: "stretch" },
      };
    }
    const deepRes = validateAppDocumentIntegrity({
      ...validDoc,
      screens: [{ ...validDoc.screens[0], rootNodeIds: ["d_1"] }, validDoc.screens[1]],
      nodes: deepNodes,
    });
    expect(deepRes.valid).toBe(false);
    expect(deepRes.issues.some((i) => i.code === "MAX_DEPTH_EXCEEDED")).toBe(true);

    // Máximo de nós excedido
    const hugeNodes: Record<string, VisualNode> = {};
    for (let i = 0; i <= APP_DOCUMENT_MAX_NODES; i++) {
      hugeNodes[`n_${i}`] = {
        id: `n_${i}`,
        type: "divider",
        locked: false,
        props: { subtle: true },
      };
    }
    const hugeRes = validateAppDocumentIntegrity({
      ...validDoc,
      screens: [{ ...validDoc.screens[0], rootNodeIds: ["n_0"] }, validDoc.screens[1]],
      nodes: hugeNodes,
    });
    expect(hugeRes.valid).toBe(false);
    expect(hugeRes.issues.some((i) => i.code === "MAX_NODES_EXCEEDED")).toBe(true);
  });

  it("REQ-W1-02 & REQ-W1-03: bloqueia rotas globais (/workspace, /conta, /checkout), javascript:, data: e SVG em store-assets", () => {
    expect(isSafeAppRuntimeUrl("/workspace/configuracoes/pwa")).toBe(false);
    expect(isSafeAppRuntimeUrl("/conta")).toBe(false);
    expect(isSafeAppRuntimeUrl("/mercado")).toBe(false);
    expect(isSafeAppRuntimeUrl("/checkout")).toBe(false);
    expect(isSafeAppRuntimeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeAppRuntimeUrl("http://127.0.0.1:8080/internal")).toBe(false);
    expect(isSafeAppRuntimeUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeAppRuntimeUrl("https://excelenciatour.com.br/pacotes")).toBe(true);

    const docWithSvg = makeBaseDoc();
    const badSvg = validateAppDocumentIntegrity({
      ...docWithSvg,
      assets: {
        ...docWithSvg.assets,
        svg_bad: {
          id: "svg_bad",
          url: "https://cdn.waesy.com.br/store-assets/icon.svg",
          mimeType: "image/webp",
          alt: "Bad SVG",
        },
      },
    });
    expect(badSvg.valid).toBe(false);

    const badDataUri = validateAppDocumentIntegrity({
      ...docWithSvg,
      assets: {
        ...docWithSvg.assets,
        data_bad: {
          id: "data_bad",
          url: "data:image/png;base64,iVBORw0KGgo=",
          mimeType: "image/png",
          alt: "Inline data uri",
        },
      },
    });
    expect(badDataUri.valid).toBe(false);
  });

  it("REQ-W1-04 & REQ-W1-07: duplicar remapeia IDs sem mutar original e set_node_props preserva structural sharing dos irmãos", () => {
    const doc = makeBaseDoc();
    const originalSiblingRef = doc.nodes.tile_hoteis;

    // Edita apenas tile_pacotes -> tile_hoteis mantém ===
    const edited = executeAppDocumentCommand(doc, {
      type: "set_node_props",
      nodeId: "tile_pacotes",
      patch: { label: "Pacotes Nacionais" },
    });
    expect(edited.changed).toBe(true);
    expect(edited.document.nodes.tile_hoteis).toBe(originalSiblingRef);
    expect(edited.document.nodes.tile_pacotes).not.toBe(doc.nodes.tile_pacotes);

    // Duplica sec_dock inteiro -> filhos recebem novos IDs e editar clone não altera original
    const dup = executeAppDocumentCommand(edited.document, {
      type: "duplicate_node",
      screenId: "home",
      nodeId: "sec_dock",
      idPrefix: "clone",
    });
    expect(dup.changed).toBe(true);
    expect(dup.createdNodeId).toBeTruthy();
    const clonedSec = dup.document.nodes[dup.createdNodeId!];
    expect(clonedSec.childIds).toHaveLength(2);
    expect(clonedSec.childIds![0]).not.toBe("tile_pacotes");

    const mutateCloneChild = executeAppDocumentCommand(dup.document, {
      type: "set_node_props",
      nodeId: clonedSec.childIds![0],
      patch: { label: "Editado no Clone" },
    });
    expect((mutateCloneChild.document.nodes.tile_pacotes as any).props.label).toBe("Pacotes Nacionais");
    expect((mutateCloneChild.document.nodes[clonedSec.childIds![0]] as any).props.label).toBe("Editado no Clone");
    expect(validateAppDocumentIntegrity(mutateCloneChild.document).valid).toBe(true);
  });

  it("REQ-W1-05: impede remoção de tela ou asset em uso sem realocação explícita", () => {
    const doc = makeBaseDoc();
    const screenDeps = findScreenDependencies(doc, "explore");
    expect(screenDeps.blocked).toBe(true);
    expect(screenDeps.referencingNavItemIds).toEqual(["nav_explore"]);
    expect(screenDeps.referencingNodeIds).toEqual(["tile_pacotes", "tile_hoteis"]);

    const blockedRemove = executeAppDocumentCommand(doc, {
      type: "remove_screen",
      screenId: "explore",
    });
    expect(blockedRemove.changed).toBe(false);
    expect(blockedRemove.dependencyReport?.blocked).toBe(true);

    // Realocando para "home", remoção ocorre sem deixar links mortos
    const reallocatedRemove = executeAppDocumentCommand(doc, {
      type: "remove_screen",
      screenId: "explore",
      reallocateToScreenId: "home",
    });
    expect(reallocatedRemove.changed).toBe(true);
    expect(validateAppDocumentIntegrity(reallocatedRemove.document).valid).toBe(true);

    // Asset referenciado bloqueia remoção sem force
    const assetDeps = findAssetDependencies(doc, "asset_mala");
    expect(assetDeps.blocked).toBe(true);
    expect(assetDeps.referencingNodeIds).toEqual(["tile_pacotes"]);
    const blockedAsset = executeAppDocumentCommand(doc, {
      type: "remove_asset",
      assetId: "asset_mala",
    });
    expect(blockedAsset.changed).toBe(false);
    expect(blockedAsset.dependencyReport?.blocked).toBe(true);
  });

  it("REQ-W1-06: hidrata dois tenants distintos com isolamento total e nunca importa Modo Campo como tela pública", () => {
    const tenantADoc = hydrateAppDocumentFromLegacy({
      storeId: "tenant-turismo-a",
      storeName: "Excelência Tour",
      appConfig: {
        store_id: "tenant-turismo-a",
        app_name: "Excelência Tour",
        short_name: "Excelência",
        template_id: "tourism_cvc",
        is_app_enabled: true,
        is_published: true,
        theme_color: "#0055FF",
        background_color: "#FFFFFF",
        entry_animation: "pulse",
        display_mode: "standalone",
        orientation: "portrait",
        navigation_tabs: [
          { id: "home", label: "Início", icon: "Home", kind: "home", enabled: true, order: 0 },
          { id: "campo", label: "Modo Campo", icon: "Briefcase", kind: "field_rep", enabled: true, order: 1 },
        ],
        niche_features: {},
        settings: { headerStyle: "superapp", themeSurfaceStyle: "flat" },
      },
      sections: [
        {
          id: "sec_1",
          store_id: "tenant-turismo-a",
          section_order: 0,
          section_type: "tourism_services_grid",
          title: "Serviços",
          is_active: true,
          layout_mode: "dock",
          source_type: "all",
          tab_id: "home",
          items_limit: 5,
          config: {},
        },
      ],
    });

    const tenantBDoc = hydrateAppDocumentFromLegacy({
      storeId: "tenant-moda-b",
      storeName: "Boutique Studio",
      appConfig: {
        store_id: "tenant-moda-b",
        app_name: "Boutique Studio",
        short_name: "Boutique",
        template_id: "ecommerce_retail",
        is_app_enabled: true,
        is_published: true,
        theme_color: "#111827",
        background_color: "#FAF8F5",
        entry_animation: "fade",
        display_mode: "standalone",
        orientation: "portrait",
        navigation_tabs: [
          { id: "home", label: "Vitrine", icon: "Home", kind: "home", enabled: true, order: 0 },
        ],
        niche_features: {},
        settings: { headerStyle: "cover_profile", themeSurfaceStyle: "editorial" },
      },
      sections: [],
    });

    expect(tenantADoc.appId).toBe("tenant-turismo-a");
    expect(tenantBDoc.appId).toBe("tenant-moda-b");
    expect(tenantADoc.vertical).toBe("tourism");
    expect(tenantBDoc.vertical).toBe("commerce");
    expect(tenantADoc.screens.some((s) => s.id === "campo")).toBe(false);
    expect(tenantADoc.chrome.showCartAction).toBe(false);
    expect(tenantBDoc.chrome.showCartAction).toBe(true);
    expect(validateAppDocumentIntegrity(tenantADoc).valid).toBe(true);
    expect(validateAppDocumentIntegrity(tenantBDoc).valid).toBe(true);

    const projected = projectAppDocumentToLegacySections(tenantADoc, "tenant-turismo-a");
    expect(projected).toHaveLength(1);
    expect(projected[0].section_type).toBe("tourism_services_grid");
  });
});
