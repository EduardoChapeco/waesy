import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  isOmniAppInstalled,
  mergeInstalledAppPagesIntoTree,
  resolveStoreEffectiveNiche,
  sortBlocksForStoreNiche,
  sortOmniAppBlueprintsForNiche,
} from "@/lib/builder/omni-apps-niche-helper";
import {
  OMNI_APP_BLUEPRINTS,
  buildCanonicalOmniAppPageSnapshot,
} from "@/services/omni-apps-blueprint.functions";
import { BLOCK_TO_WIX_CATEGORY, getVisibleBuilderBlocks } from "@/components/builder/registry";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (open ? React.createElement("div", { role: "dialog" }, children) : null),
  DialogContent: ({ children }: any) => React.createElement("div", null, children),
  DialogHeader: ({ children }: any) => React.createElement("header", null, children),
  DialogTitle: ({ children }: any) => React.createElement("h2", null, children),
}));

import { OmniAppMarketModal } from "./OmniAppMarketModal";

describe("OmniAppMarketModal & OmniEditor Left Panel — Provisionamento Real, Nicho SSOT & Zero AI Smell", () => {
  it("destaca no topo o módulo recomendado para o nicho real da loja (niche-ssot.ts) sem jargões técnicos de dev", () => {
    const html = renderToStaticMarkup(
      React.createElement(OmniAppMarketModal, {
        isOpen: true,
        onClose: () => {},
        storeId: "11111111-1111-4111-8111-111111111111",
        storeNiche: "agencia_de_viagens",
        installedAppKeys: [],
        existingPageSlugs: [],
      }),
    );

    expect(html).toContain("Turismo, Pacotes &amp; Corporativo");
    expect(html).toContain("Recomendado para seu segmento");
    expect(html).toContain("Instalar App");

    // Zero tags técnicas de desenvolvedor expostas ao cliente final
    expect(html).not.toContain("BFF Nativo Ativo");
    expect(html).not.toContain("v2.4.0");
    expect(html).not.toContain("COMMERCE");
    expect(html).not.toContain("Hopp Parity");
    expect(html).not.toMatch(/>(showcase|list|detail|cart|dashboard)</i);
  });

  it("exibe 'Já Instalado · Abrir' quando o app já foi instalado na loja e evita falso positivo em slugs compartilhados", () => {
    const installedHtml = renderToStaticMarkup(
      React.createElement(OmniAppMarketModal, {
        isOpen: true,
        onClose: () => {},
        storeId: "11111111-1111-4111-8111-111111111111",
        storeNiche: "tourism",
        installedAppKeys: [],
        existingPageSlugs: ["/turismo", "/minhas-viagens"],
      }),
    );

    expect(installedHtml).toContain("Já Instalado · Abrir");
    expect(installedHtml).not.toContain(">Instalar App<");

    // Slugs compartilhados ("pedidos", "carrinho") NÃO devem marcar Supermercado como instalado
    expect(
      isOmniAppInstalled(OMNI_APP_BLUEPRINTS.supermarket, [], ["/cardapio", "/pedidos", "/carrinho"]),
    ).toBe(false);
    expect(
      isOmniAppInstalled(OMNI_APP_BLUEPRINTS.delivery, [], ["/cardapio", "/pedidos", "/carrinho"]),
    ).toBe(true);
  });

  it("ordena corretamente blueprints e blocos do painel esquerdo pelo nicho real da loja (Turismo, Gastronomia, Varejo)", () => {
    expect(resolveStoreEffectiveNiche({ niche: "tourism" }, "general")).toBe("tourism");
    expect(resolveStoreEffectiveNiche({ segment: "restaurante" }, "general")).toBe("gastronomy");

    const tourismApps = sortOmniAppBlueprintsForNiche(Object.values(OMNI_APP_BLUEPRINTS), "tourism");
    expect(tourismApps[0].id).toBe("tourism");

    const gastroApps = sortOmniAppBlueprintsForNiche(Object.values(OMNI_APP_BLUEPRINTS), "gastronomy");
    expect(gastroApps[0].id).toBe("delivery");

    const visibleBlocks = getVisibleBuilderBlocks();
    const tourismBlocks = sortBlocksForStoreNiche(visibleBlocks, BLOCK_TO_WIX_CATEGORY, "tourism");
    expect(BLOCK_TO_WIX_CATEGORY[tourismBlocks[0].id]).toBe("tourism");

    const gastroBlocks = sortBlocksForStoreNiche(visibleBlocks, BLOCK_TO_WIX_CATEGORY, "gastronomy");
    expect(BLOCK_TO_WIX_CATEGORY[gastroBlocks[0].id]).toBe("gastronomy");
  });

  it("mergeInstalledAppPagesIntoTree mescla páginas sem duplicação e seleciona a página principal com blocos não-vazios", () => {
    const bp = OMNI_APP_BLUEPRINTS.tourism;
    const homeSnap = buildCanonicalOmniAppPageSnapshot("tourism", bp, bp.pages[0], "store-1", "pg-turismo");
    const portalSnap = buildCanonicalOmniAppPageSnapshot("tourism", bp, bp.pages[1], "store-1", "pg-viagens");

    const firstMerge = mergeInstalledAppPagesIntoTree(
      [{ id: "pg-home", title: "Início", slug: "/", is_home: true }],
      [
        { id: "pg-viagens", slug: "minhas-viagens", title: "Minhas Viagens", isHome: false, snapshot: portalSnap },
        { id: "pg-turismo", slug: "turismo", title: "Viagens & Pacotes", isHome: true, snapshot: homeSnap },
      ],
      "Excelência Tour",
    );

    expect(firstMerge.primaryPage?.id).toBe("pg-turismo");
    expect(firstMerge.primaryPage?.snapshot?.blocks.length).toBeGreaterThanOrEqual(3);
    expect(firstMerge.nextPages).toHaveLength(3);

    // Reinstalação idempotente não duplica entradas na árvore
    const secondMerge = mergeInstalledAppPagesIntoTree(
      firstMerge.nextPages,
      [
        { id: "pg-turismo", slug: "turismo", title: "Viagens & Pacotes", isHome: true, snapshot: homeSnap },
      ],
      "Excelência Tour",
    );
    expect(secondMerge.nextPages).toHaveLength(3);
  });

  it("garante filtro compacto (categoria + busca), hidratação imediata do canvas e router.invalidate no OmniEditor e rota do editor", () => {
    const editorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/builder/OmniEditor.tsx"),
      "utf8",
    );
    expect(editorSrc).toContain("resolveStoreEffectiveNiche");
    expect(editorSrc).toContain("sortBlocksForStoreNiche");
    expect(editorSrc).toContain("mergeInstalledAppPagesIntoTree");
    expect(editorSrc).toContain("onNavigateToDocument");
    expect(editorSrc).toContain("lastSavedDocRef.current = JSON.stringify(hydratedDoc)");
    expect(editorSrc).toContain("data={{ ...(def.defaultProps || {}), ...(block.config || {}) }}");
    expect(editorSrc).toContain('aria-label="Filtrar blocos por categoria"');
    expect(editorSrc).toContain('aria-label="Buscar bloco ou seção"');

    const rendererSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/builder/OmniPageRenderer.tsx"),
      "utf8",
    );
    expect(rendererSrc).toContain("data={{ ...(def.defaultProps || {}), ...(block.config || {}) }}");

    const builderFnSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/builder.functions.ts"),
      "utf8",
    );
    expect(builderFnSrc).toContain("storeData: storeRowRes");

    const routeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.builder.$documentId.editor.tsx"),
      "utf8",
    );
    expect(routeSrc).toContain("router.invalidate()");
    expect(routeSrc).toContain("onNavigateToDocument");
  });
});
