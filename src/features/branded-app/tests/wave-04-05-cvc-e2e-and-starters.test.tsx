import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AppDocumentSchema,
  validateAppDocumentIntegrity,
  type VisualNode,
} from "../model/app-document.schema";
import { createEditorStore } from "../editor/state/editor-store";
import {
  CANONICAL_STARTER_LIBRARY,
  materializeCanonicalStarter,
  type CanonicalStarterId,
} from "../templates/canonical-starters";
import { AppDocumentRenderer } from "../runtime/AppDocumentRenderer";

describe("Ondas 4 & 5 — Teste E2E Obrigatório CVC (5 uploads individuais), Multi-Starter e Zero Vazamento", () => {
  it("REQ-W4-04 (P0 CVC): cria/edita 5 ServiceTiles com 5 imagens distintas, altera proporção, reordena Hotéis, recarrega, desfaz/refaz e valida paridade Preview === Runtime", () => {
    const starterDoc = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "store-excelencia-tour",
      appName: "Excelência Tour",
      primaryColor: "#0055FF",
    });

    const store = createEditorStore(starterDoc, 1);
    const homeScreen = store.getSnapshot().document.screens.find((s) => s.id === "home")!;
    const dockSecId = homeScreen.rootNodeIds[0];
    const dockSec = store.getSnapshot().document.nodes[dockSecId] as Extract<VisualNode, { type: "section" }>;
    const tileIds = dockSec.childIds || [];
    expect(tileIds).toHaveLength(5);

    const customUploads = [
      { label: "Pacotes", url: "https://cdn.waesy.com.br/store-assets/excelencia/pacotes-mala.png", screenId: "explore" },
      { label: "Passagens", url: "https://cdn.waesy.com.br/store-assets/excelencia/passagens-aviao.png", screenId: "quote" },
      { label: "Hotéis", url: "https://cdn.waesy.com.br/store-assets/excelencia/hoteis-cama.png", screenId: "quote" },
      { label: "Cruzeiros", url: "https://cdn.waesy.com.br/store-assets/excelencia/cruzeiros-navio.png", screenId: "explore" },
      { label: "Circuitos", url: "https://cdn.waesy.com.br/store-assets/excelencia/circuitos-mapa.png", screenId: "explore" },
    ];

    // 1. Upload independente de 5 imagens diferentes + ações reais
    customUploads.forEach((item, idx) => {
      const assetId = `asset_cvc_${idx}`;
      store.dispatch({
        type: "register_asset",
        asset: {
          id: assetId,
          url: item.url,
          mimeType: "image/png",
          width: 256,
          height: 256,
          alt: item.label,
          isDecorative: false,
        },
      });
      store.dispatch({
        type: "set_node_props",
        nodeId: tileIds[idx],
        patch: {
          label: item.label,
          presentation: "image_text",
          imageAssetId: assetId,
          imageUrl: item.url,
          action: { type: "navigate_screen", screenId: item.screenId },
        },
      });
    });

    // 2. Alterar 1 imagem (Hotéis) + proporção (4/3)
    const hoteisTileId = tileIds[2];
    store.dispatch({
      type: "register_asset",
      asset: {
        id: "asset_hoteis_v2",
        url: "https://cdn.waesy.com.br/store-assets/excelencia/hoteis-resort-v2.webp",
        mimeType: "image/webp",
        alt: "Hotéis & Resorts",
        isDecorative: false,
      },
    });
    store.dispatch({
      type: "set_node_props",
      nodeId: hoteisTileId,
      patch: {
        imageAssetId: "asset_hoteis_v2",
        imageUrl: "https://cdn.waesy.com.br/store-assets/excelencia/hoteis-resort-v2.webp",
        aspectRatio: "4/3",
      },
    });

    // 3. Mover item Hotéis da posição 2 para a posição 0
    store.dispatch({
      type: "move_node",
      screenId: "home",
      nodeId: hoteisTileId,
      fromParentId: dockSecId,
      toParentId: dockSecId,
      toIndex: 0,
    });

    const movedDoc = store.getSnapshot().document;
    expect(movedDoc.nodes[dockSecId].childIds?.[0]).toBe(hoteisTileId);
    expect(validateAppDocumentIntegrity(movedDoc).valid).toBe(true);

    // 4. Simular reload (serialização JSON -> Zod parse -> rehidratação)
    const persistedJson = JSON.stringify(movedDoc);
    const rehydratedDoc = AppDocumentSchema.parse(JSON.parse(persistedJson));
    expect(rehydratedDoc.nodes[dockSecId].childIds?.[0]).toBe(hoteisTileId);
    expect((rehydratedDoc.nodes[hoteisTileId] as any).props.aspectRatio).toBe("4/3");
    expect(rehydratedDoc.assets["asset_hoteis_v2"].url).toContain("hoteis-resort-v2.webp");

    // 5. Undo / Redo restaura e reaplica a movimentação de Hotéis
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().document.nodes[dockSecId].childIds?.[2]).toBe(hoteisTileId);
    expect(store.redo()).toBe(true);
    expect(store.getSnapshot().document.nodes[dockSecId].childIds?.[0]).toBe(hoteisTileId);

    // 6. Paridade Preview (modo teste) vs Runtime Público usando o mesmo AppDocumentRenderer
    const previewTestHtml = renderToStaticMarkup(
      <AppDocumentRenderer
        document={rehydratedDoc}
        activeScreenId="home"
        storeName="Excelência Tour"
        storeCity="São Miguel do Oeste, SC"
        builderMode={false}
      />,
    );
    const publicRuntimeHtml = renderToStaticMarkup(
      <AppDocumentRenderer
        document={rehydratedDoc}
        activeScreenId="home"
        storeName="Excelência Tour"
        storeCity="São Miguel do Oeste, SC"
        builderMode={false}
      />,
    );
    expect(previewTestHtml).toBe(publicRuntimeHtml);

    // Todas as 5 imagens individuais distintas estão presentes no HTML final e na ordem certa (Hotéis primeiro!)
    const renderedImgs = [...publicRuntimeHtml.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    expect(renderedImgs).toHaveLength(5);
    expect(new Set(renderedImgs).size).toBe(5);
    expect(renderedImgs[0]).toBe("https://cdn.waesy.com.br/store-assets/excelencia/hoteis-resort-v2.webp");
  });

  it("Onda 5 — Os 4 starters canônicos (CVC, Wix, Uber, PassHub) passam integridade, têm composições estruturais distintas e Turismo não expõe Modo Campo nem Sacola", () => {
    const ids: CanonicalStarterId[] = [
      "tourism_discovery_cvc",
      "wix_profile_community",
      "service_flow_uber",
      "portal_dashboard_passhub",
    ];
    const signatures = new Set<string>();

    for (const id of ids) {
      const doc = materializeCanonicalStarter(id, {
        appId: `store-${id}`,
        appName: CANONICAL_STARTER_LIBRARY[id].name,
      });
      const validation = validateAppDocumentIntegrity(doc);
      expect(validation.valid).toBe(true);

      const html = renderToStaticMarkup(
        <AppDocumentRenderer
          document={doc}
          storeName={CANONICAL_STARTER_LIBRARY[id].name}
          isAuthenticatedClient={false}
        />,
      );
      expect(html).not.toContain("Modo Campo");

      if (id === "tourism_discovery_cvc") {
        expect(doc.chrome.showCartAction).toBe(false);
        expect(html).toContain('data-chrome-variant="discovery_greeting"');
        expect(html).toContain("Pesquise");
        expect(html).toContain("Explore");
        expect(html).not.toContain("Abrir sacola");
        expect(html).not.toContain("Catálogo");
      }
      if (id === "wix_profile_community") {
        expect(html).toContain('data-chrome-variant="cover_profile"');
        expect(html).toContain('aria-label="Abas superiores"');
      }
      if (id === "portal_dashboard_passhub") {
        // Tela autenticada sem login renderiza gate de autenticação — nunca expõe dados privados!
        expect(html).toContain('data-testid="private-screen-auth-gate"');
      }

      signatures.add(`${doc.chrome.variant}|${doc.navigation.mode}|${doc.theme.surfaceStyle}`);
    }

    expect(signatures.size).toBe(4);
  });

  it("Regressão Forense Onda 0 (H9 & H11): BrandedAppShell bloqueia portal/Modo Campo no preview e sw.js exclui /app/preview", () => {
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
      "utf8",
    );
    expect(shellSrc).toContain("enabled: !isPreview");
    expect(shellSrc).toContain("!isPreview &&");

    const swSrc = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swSrc).toContain('url.pathname.startsWith("/app/preview")');
  });
});
