import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { AppThemeConfigSchema } from "@/features/branded-app/model/app-document.schema";
import { createEditorStore } from "@/features/branded-app/editor/state/editor-store";
import { materializeCanonicalStarter } from "@/features/branded-app/templates/canonical-starters";
import { GlobalButtonsThemeEditor } from "@/features/branded-app/editor/inspector/ServiceTileAndButtonInspector";
import { BrandedAppChromeInspector } from "@/components/branded-app/studio/branded-app-chrome-inspector";
import { BrandedAppSeoPanel } from "@/components/branded-app/studio/branded-app-seo-panel";
import type { AppNavTabConfig } from "@/types/branded-app";

describe("Studio Comportamental Real (SSR + State Store + Mocks Locais — sem E2E browser)", () => {
  it("BEH-01: GlobalButtonsThemeEditor renderiza prévia real, tablist ARIA e oculta/exibe Cor da borda conforme borderWidthPx", () => {
    const themeNoBorder = AppThemeConfigSchema.parse({
      primaryColor: "#1d4ed8",
      buttons: {
        primary: {
          shape: "pill",
          backgroundColor: "#1d4ed8",
          textColor: "#ffffff",
          borderColor: "#1e40af",
          borderWidthPx: 0,
          uppercase: true,
        },
      },
    });

    const htmlNoBorder = renderToStaticMarkup(
      <GlobalButtonsThemeEditor theme={themeNoBorder} onChange={vi.fn()} />,
    );
    expect(htmlNoBorder).toContain('role="tablist"');
    expect(htmlNoBorder).toContain('role="tab"');
    expect(htmlNoBorder).toContain('aria-selected="true"');
    expect(htmlNoBorder).toContain('aria-pressed="true"');
    expect(htmlNoBorder).not.toContain('id="btn-border-c-primary"');
    expect(htmlNoBorder).toContain("border-radius:9999px");
    expect(htmlNoBorder).toContain("text-transform:uppercase");

    const themeWithBorder = AppThemeConfigSchema.parse({
      primaryColor: "#1d4ed8",
      buttons: {
        primary: {
          shape: "square",
          backgroundColor: "#1d4ed8",
          textColor: "#ffffff",
          borderColor: "#0f172a",
          borderWidthPx: 2,
          uppercase: false,
        },
      },
    });

    const htmlWithBorder = renderToStaticMarkup(
      <GlobalButtonsThemeEditor theme={themeWithBorder} onChange={vi.fn()} />,
    );
    expect(htmlWithBorder).toContain('id="btn-border-c-primary"');
    expect(htmlWithBorder).toContain("Espessura da borda: 2px");
    expect(htmlWithBorder).toContain("border-radius:0px");
  });

  it("BEH-02: BrandedAppChromeInspector calcula contador real X/5 e renderiza aria-pressed/aria-label", () => {
    const tabs: AppNavTabConfig[] = [
      { id: "home", label: "Início", kind: "home", icon: "home", enabled: true, show_in_bottom_nav: true, order: 0 },
      { id: "catalog", label: "Catálogo", kind: "catalog", icon: "grid", enabled: true, show_in_bottom_nav: true, order: 1 },
      { id: "about", label: "Sobre", kind: "about", icon: "info", enabled: true, show_in_bottom_nav: false, order: 2 },
    ];

    const html = renderToStaticMarkup(
      <BrandedAppChromeInspector
        target="bottom_nav"
        appName="Agência Teste"
        shortName="Teste"
        logoSquareUrl={null}
        coverUrl={null}
        headerStyle="discovery_greeting"
        bottomNavStyle="floating_pill"
        navigationTabs={tabs}
        onAppNameChange={vi.fn()}
        onShortNameChange={vi.fn()}
        onLogoChange={vi.fn()}
        onIconBundleUploaded={vi.fn()}
        onCoverChange={vi.fn()}
        onHeaderStyleChange={vi.fn()}
        onBottomNavStyleChange={vi.fn()}
        onToggleTabInBottomNav={vi.fn()}
        onOpenFullTabsPanel={vi.fn()}
        onOpenIdentityPanel={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain("2/5");
    expect(html).toContain('aria-label="Fixar aba Início na barra inferior"');
    expect(html).toContain('aria-label="Fixar aba Catálogo na barra inferior"');
    expect(html).toContain('aria-label="Fixar aba Sobre na barra inferior"');
    expect(html).toContain('aria-pressed="true"');
  });

  it("BEH-03: BrandedAppSeoPanel renderiza prévia SERP real imediatamente mesmo durante loading (sem tela em branco)", () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
      },
    });

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <BrandedAppSeoPanel
          storeId="store-beh-1"
          storeSlug="agencia-beh"
          appName="Agência Comportamental"
          appUrl="https://waesy.com.br/app/agencia-beh"
          fallbackDescription="Descrição imediata de fallback local"
        />
      </QueryClientProvider>,
    );

    // Prévia SERP visível na primeira renderização
    expect(html).toContain("Agência Comportamental");
    expect(html).toContain("https://waesy.com.br/app/agencia-beh");
    expect(html).toContain("Descrição imediata de fallback local");
    // Em SSR sem dados pré-carregados, QueryClient mantém loading acessível ou estado inicial
    expect(html).toContain('data-testid="branded-app-seo-panel"');
  });

  it("BEH-04: createEditorStore executa seleção, Undo/Redo com coalescing, conflito preservando rascunho e recarga do servidor", () => {
    const doc = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "app-store-beh",
      appName: "Turismo Local",
      primaryColor: "#1d4ed8",
    });

    const store = createEditorStore(doc, 3);
    expect(store.getSnapshot().save.serverRevision).toBe(3);
    expect(store.getSnapshot().save.status).toBe("saved");
    expect(store.getSnapshot().canUndo).toBe(false);

    // Seleção de alvos reais (header -> bottom_nav -> null)
    store.selectTarget({ kind: "header" });
    expect(store.getSnapshot().selection.target).toEqual({ kind: "header" });
    store.selectTarget({ kind: "bottom_nav" });
    expect(store.getSnapshot().selection.target).toEqual({ kind: "bottom_nav" });
    store.selectTarget({ kind: "none" });
    expect(store.getSnapshot().selection.target).toEqual({ kind: "none" });

    // Edição com coalescing: duas alterações seguidas no mesmo coalesceKey = 1 entrada no Undo
    store.dispatch(
      { type: "set_theme", patch: { primaryColor: "#0f766e" } },
      { coalesceKey: "primary-color" },
    );
    store.dispatch(
      { type: "set_theme", patch: { primaryColor: "#0d9488" } },
      { coalesceKey: "primary-color" },
    );
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#0d9488");
    expect(store.getSnapshot().canUndo).toBe(true);
    expect(store.getSnapshot().save.status).toBe("dirty");

    // Simula conflito de concorrência: status vai para 'conflict', mas rascunho local permanece intacto!
    store.setSaveState({ status: "saving" });
    store.setSaveState({
      status: "conflict",
      errorMessage: "Conflito de revisão: versão atual 4, esperada 3.",
    });
    expect(store.getSnapshot().save.status).toBe("conflict");
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#0d9488");

    // Undo restaura cor original antes do coalescing
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#1d4ed8");
    expect(store.getSnapshot().canRedo).toBe(true);

    // Redo reaplica cor editada
    expect(store.redo()).toBe(true);
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#0d9488");

    // Recarga explícita do servidor atualiza revisão e limpa status para 'saved' / sem dirty
    const serverDoc = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "app-store-beh",
      appName: "Turismo Local v4",
      primaryColor: "#7c3aed",
    });
    store.replaceDocumentFromServer(serverDoc, 4);
    expect(store.getSnapshot().save.serverRevision).toBe(4);
    expect(store.getSnapshot().document.appId).toBe("app-store-beh");
    expect(store.getSnapshot().document.theme.primaryColor).toBe("#7c3aed");
    expect(store.getSnapshot().save.status).toBe("saved");
  });

  it("BEH-05: selectTarget normaliza null/undefined para { kind: 'none' } sem TypeError e não reabre painel fechado", () => {
    const doc = materializeCanonicalStarter("tourism_discovery_cvc", {
      appId: "app-store-null-target",
      appName: "Turismo Null Target",
      primaryColor: "#1d4ed8",
    });

    const store = createEditorStore(doc, 1);
    store.updateWorkspaceUi({ rightPanelOpen: false });
    expect(store.getSnapshot().workspaceUi.rightPanelOpen).toBe(false);

    // Seleciona um alvo válido primeiro -> deve abrir o painel direito
    store.selectTarget({ kind: "chrome_header" });
    expect(store.getSnapshot().selection.target).toEqual({ kind: "chrome_header" });
    expect(store.getSnapshot().workspaceUi.rightPanelOpen).toBe(true);

    // Fecha o painel direito e envia null/undefined (ex.: caller JS ou limpeza de seleção)
    store.updateWorkspaceUi({ rightPanelOpen: false });
    expect(() => store.selectTarget(null)).not.toThrow();
    expect(store.getSnapshot().selection.target).toEqual({ kind: "none" });
    expect(store.getSnapshot().workspaceUi.rightPanelOpen).toBe(false);

    expect(() => store.selectTarget(undefined)).not.toThrow();
    expect(store.getSnapshot().selection.target).toEqual({ kind: "none" });
    expect(store.getSnapshot().workspaceUi.rightPanelOpen).toBe(false);
  });
});
