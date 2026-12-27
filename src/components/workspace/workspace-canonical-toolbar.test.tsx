import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BarChart3, Kanban, LayoutList, Plus } from "lucide-react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...props}>
      {children}
    </a>
  ),
}));

import { WorkspaceCanonicalToolbar } from "./workspace-canonical-toolbar";
import { ViewModeSwitcher } from "./view-modes/view-mode-switcher";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { BuilderViewportProvider, useEffectiveViewport } from "@/design-system/vitrine";

describe("WorkspaceCanonicalToolbar & Bidirectional Proportional Layout Suite", () => {
  it("renderiza Tier 1 sem shrink-0 no tablist e Tier 2 com container-aware scroll strips anti-sobreposição", () => {
    const html = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "kanban", label: "Kanban", count: 5, icon: Kanban },
          { id: "alertas", label: "Painel & Alertas" },
          { id: "propostas", label: "Propostas", count: 9 },
          { id: "viagens", label: "Viagens" },
        ]}
        activeTab="kanban"
        onTabChange={() => {}}
        searchValue=""
        onSearchChange={() => {}}
        filters={[
          {
            id: "temp",
            label: "Temperatura",
            value: "all",
            onChange: () => {},
            options: [
              { value: "all", label: "Todas Temperaturas" },
              { value: "hot", label: "Quente" },
            ],
          },
          {
            id: "owner",
            label: "Responsável",
            value: "all",
            onChange: () => {},
            options: [{ value: "all", label: "Todos os Responsáveis" }],
          },
        ]}
        filterSlot={
          <Button type="button" variant="outline" size="sm" className="h-11 min-h-11 sm:h-9">
            <BarChart3 className="size-3.5" />
            <span>Métricas Total: R$ 36.491,30</span>
          </Button>
        }
        primaryAction={
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="outline" size="sm">
              Planilha de Comissões
            </Button>
            <Button type="button" variant="outline" size="sm">
              Nova Proposta
            </Button>
            <Button type="button" variant="outline" size="sm">
              Importar Leads
            </Button>
            <Button type="button" size="sm">
              <Plus className="size-3.5" />
              <span>Nova Oportunidade</span>
            </Button>
          </div>
        }
      />,
    );

    expect(html).toContain("waesy-toolbar-container");
    expect(html).toContain("waesy-toolbar-tier2");
    expect(html).toContain("waesy-toolbar-search");
    expect(html).toContain("waesy-toolbar-filters waesy-tab-strip");
    expect(html).toContain("waesy-toolbar-actions waesy-tab-strip");

    // Tier 1 [role="tablist"] deve ter flex-1 min-w-0 e waesy-tab-strip (NUNCA shrink-0 bloqueando o scroll interno)
    const tablistMatch = html.match(/role="tablist"\s+class="([^"]+)"/);
    expect(tablistMatch).toBeTruthy();
    const tablistClasses = tablistMatch?.[1] || "";
    expect(tablistClasses).toContain("waesy-tab-strip");
    expect(tablistClasses).toContain("flex-1");
    expect(tablistClasses).toContain("min-w-0");
    expect(tablistClasses.split(/\s+/)).not.toContain("shrink-0");

    // filterSlot deve estar acessível mesmo em viewports compactos (< 840px) sem classe hidden na caixa .waesy-toolbar-filters
    const filtersBoxMatch = html.match(/class="([^"]*waesy-toolbar-filters[^"]*)"/);
    expect(filtersBoxMatch).toBeTruthy();
    expect(filtersBoxMatch?.[1] || "").not.toContain("hidden");
    expect(html).toContain("Métricas Total: R$ 36.491,30");
  });

  it("promove viewModes para switcher segmentado à direita quando tabs e viewModes coexistem", () => {
    const html = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "todos", label: "Todos", count: 12 },
          { id: "hoje", label: "Hoje", count: 3 },
        ]}
        activeTab="todos"
        onTabChange={() => {}}
        viewModes={[
          { id: "list", label: "Lista", icon: LayoutList },
          { id: "kanban", label: "Kanban", icon: Kanban },
        ]}
        activeViewMode="list"
        onViewModeChange={() => {}}
      />,
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain("Todos");
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Modo de visualização"');
    expect(html).toContain("Lista");
    expect(html).toContain("Kanban");
  });

  it("garante que WorkspaceShell, AiChatShell e AdminMaster preservam trilhos sem esmagamento e scroll container-query", () => {
    const root = process.cwd();
    const workspaceShellSrc = fs.readFileSync(
      path.resolve(root, "src/components/workspace/workspace-shell.tsx"),
      "utf8",
    );
    const aiChatShellSrc = fs.readFileSync(
      path.resolve(root, "src/components/chat/ai-chat-shell.tsx"),
      "utf8",
    );
    const adminMasterSrc = fs.readFileSync(
      path.resolve(root, "src/routes/admin-master.tsx"),
      "utf8",
    );

    // WorkspaceShell mantém WorkspaceAccountSwitcher exclusivamente no trilho principal (Coluna 1) e Coluna 2 pura sem perfil/switcher/sino
    const railMatch = workspaceShellSrc.match(
      /COLUNA 1 — TRILHO FINO DE SETORES[\s\S]{0,2200}Lista Central de Setores/,
    );
    expect(railMatch).toBeTruthy();
    expect(railMatch?.[0] || "").toContain("WorkspaceAccountSwitcher");
    const subSidebarMatch = workspaceShellSrc.match(
      /COLUNA 2 — SIDEBAR SECUNDÁRIA CONTEXTUAL[\s\S]{0,1200}Submódulos do Setor Ativo/,
    );
    expect(subSidebarMatch).toBeTruthy();
    expect(subSidebarMatch?.[0] || "").not.toContain("WorkspaceAccountSwitcher");
    expect(subSidebarMatch?.[0] || "").not.toContain("<NotificationBell");

    // AiChatShell e trilhos laterais canônicos usam largura w-14 matte (bg-rail), StatefulNavIcon e Tooltip
    expect(aiChatShellSrc).toContain("w-14 bg-rail border-r border-sidebar-border hidden md:flex flex-col");
    expect(aiChatShellSrc).toContain("waesy-tab-strip items-center gap-1 pt-1 min-w-0 max-w-full");

    const matteRailFiles = [
      "src/components/admin/builder/builder-docked-rail.tsx",
      "src/components/atendimento/AtendimentoChatWorkspace.tsx",
      "src/components/tourism/studio/studio-sidebar-editor.tsx",
      "src/components/documents/UniversalDocumentStudio.tsx",
    ];
    for (const rel of matteRailFiles) {
      const code = fs.readFileSync(path.resolve(root, rel), "utf8");
      expect(code, `${rel} deve adotar fundo bg-rail`).toContain("bg-rail");
      expect(code, `${rel} deve usar StatefulNavIcon`).toContain("StatefulNavIcon");
    }

    // AdminMaster usa main-container-query min-w-0 e ações no header em faixa segura
    expect(adminMasterSrc).toContain("main-container-query");
  });

  it("assegura paridade bidirecional em tempo real com BuilderViewportProvider e useEffectiveViewport nas vitrines", () => {
    function ViewportProbe() {
      const { sizeClass, isCompact, isDesktop, isForcedViewport } = useEffectiveViewport();
      return (
        <div
          data-size-class={sizeClass}
          data-compact={String(isCompact)}
          data-desktop={String(isDesktop)}
          data-forced={String(isForcedViewport)}
        />
      );
    }

    const mobileHtml = renderToStaticMarkup(
      <BuilderViewportProvider viewport="mobile" isEditorCanvas>
        <ViewportProbe />
      </BuilderViewportProvider>,
    );
    const desktopHtml = renderToStaticMarkup(
      <BuilderViewportProvider viewport="desktop" isEditorCanvas>
        <ViewportProbe />
      </BuilderViewportProvider>,
    );

    expect(mobileHtml).toContain('data-size-class="compact"');
    expect(mobileHtml).toContain('data-compact="true"');
    expect(mobileHtml).toContain('data-desktop="false"');
    expect(desktopHtml).toContain('data-size-class="expanded"');
    expect(desktopHtml).toContain('data-compact="false"');
    expect(desktopHtml).toContain('data-desktop="true"');

    const root = process.cwd();
    const storefrontRoutes = [
      "src/components/home/CommunityMarketplaceExperience.tsx",
      "src/routes/_store.beleza.tsx",
      "src/routes/_store.casa.tsx",
      "src/routes/_store.construcao.tsx",
      "src/routes/_store.conta.carnes.tsx",
      "src/routes/_store.conta.pacotes.tsx",
      "src/routes/_store.conta.pedidos.index.tsx",
      "src/routes/_store.eletronicos.tsx",
      "src/routes/_store.eventos.tsx",
      "src/routes/_store.limpeza.tsx",
      "src/routes/_store.livros.tsx",
      "src/routes/_store.moda.tsx",
      "src/routes/_store.turismo.index.tsx",
    ];

    for (const rel of storefrontRoutes) {
      const code = fs.readFileSync(path.resolve(root, rel), "utf8");
      expect(code, `${rel} deve usar useEffectiveViewport`).toContain("useEffectiveViewport");
      expect(code, `${rel} não deve depender diretamente de useWindowSizeClass`).not.toContain(
        "useWindowSizeClass",
      );
    }
  });

  it("impõe contrato único de controles: zero metricsBadge em botão, SegmentedControl/ViewModeSwitcher rounded-lg e hierarquia única em viagens", () => {
    // 1. WorkspaceCanonicalToolbar nunca renderiza badge decorativo R$ 0,00 dentro do botão Métricas
    const toolbarHtml = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        tabs={[{ id: "all", label: "Todas" }]}
        activeTab="all"
        onTabChange={() => {}}
        onMetricsClick={() => {}}
        metricsBadge="R$ 0,00"
      />,
    );
    expect(toolbarHtml).toContain("Métricas");
    expect(toolbarHtml).not.toContain("R$ 0,00");

    // 2. SegmentedControl canônico: rounded-lg no trilho, rounded-md nos itens, sem shadow-xs, piso h-11 mobile e focus-visible:ring-2
    const segHtml = renderToStaticMarkup(
      <SegmentedControl
        size="sm"
        value="confirmed"
        onChange={() => {}}
        options={[
          { id: "all", label: "Todas" },
          { id: "confirmed", label: "Confirmadas", badge: "3" },
        ]}
      />,
    );
    expect(segHtml).toContain("rounded-lg");
    expect(segHtml).toContain("rounded-md");
    expect(segHtml).toContain("h-11 min-h-11 sm:h-9 sm:min-h-9");
    expect(segHtml).toContain("focus-visible:ring-2");
    expect(segHtml).not.toContain("rounded-xl");
    expect(segHtml).not.toContain("shadow-xs");

    // 3. ViewModeSwitcher canônico: rounded-lg no trilho, rounded-md nos itens, sem shadow-xs
    const switcherHtml = renderToStaticMarkup(
      <ViewModeSwitcher value="table" onChange={() => {}} size="sm" enableKeyboardShortcuts={false} />,
    );
    expect(switcherHtml).toContain("rounded-lg");
    expect(switcherHtml).toContain("rounded-md");
    expect(switcherHtml).not.toContain("rounded-xl");
    expect(switcherHtml).not.toContain("shadow-xs");

    // 4. workspace.turismo.viagens.index.tsx: Nova Reserva primária, Importar Operadora (OCR) outline, zero raw <button role="tab"> e zero ModuleTourTrigger
    const viagensCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.turismo.viagens.index.tsx"),
      "utf8",
    );
    expect(viagensCode).toContain('label: "Nova Reserva"');
    expect(viagensCode).toContain('variant: "outline"');
    expect(viagensCode).not.toContain('role="tab"');
    expect(viagensCode).not.toContain("ModuleTourTrigger");
    expect(viagensCode).not.toContain("metricsBadge=");
  });

  it("colapsa em barra única de 1 linha quando não há tabs explícitas (viewModes + busca + CTA na mesma fileira)", () => {
    const html = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        viewModes={[
          { id: "kanban", label: "Kanban", icon: Kanban },
          { id: "grid", label: "Grade", icon: LayoutList },
        ]}
        activeViewMode="kanban"
        onViewModeChange={() => {}}
        searchValue=""
        onSearchChange={() => {}}
        onMetricsClick={() => {}}
        primaryAction={{ label: "Nova Cotação", icon: Plus, onClick: () => {} }}
      />,
    );

    expect(html).not.toContain('role="tablist"');
    expect(html).toContain('aria-label="Modo de visualização"');
    expect(html).toContain("waesy-toolbar-tier2");
    expect(html).toContain("Métricas");
    expect(html).toContain("Nova Cotação");
  });

  it("elimina linha vazia do Tier 2 em telas com abas sem busca/filtros e preserva todas as ações na direita do Tier 1", () => {
    const htmlWithoutFilters = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "dashboard", label: "Visão Geral" },
          { id: "all", label: "Todos" },
        ]}
        activeTab="dashboard"
        onTabChange={() => {}}
        secondaryActions={[
          { label: "Métricas", onClick: () => {} },
          { label: "Tarefas / Kanban", onClick: () => {} },
        ]}
        primaryAction={{ label: "Novo Projeto", icon: Plus, onClick: () => {} }}
      />,
    );

    expect(htmlWithoutFilters).toContain('role="tablist"');
    expect(htmlWithoutFilters).not.toContain("waesy-toolbar-tier2");
    expect(htmlWithoutFilters).toContain("Ações");
    expect(htmlWithoutFilters).toContain("Novo Projeto");
    expect(htmlWithoutFilters).toContain('aria-label="Novo Projeto"');
    expect(htmlWithoutFilters).not.toContain("hidden xs:inline");

    const htmlWithSearch = renderToStaticMarkup(
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "dashboard", label: "Visão Geral" },
          { id: "all", label: "Todos" },
        ]}
        activeTab="all"
        onTabChange={() => {}}
        searchValue=""
        onSearchChange={() => {}}
        primaryAction={{ label: "Novo Projeto", variant: "outline", icon: Plus, onClick: () => {} }}
      />,
    );

    expect(htmlWithSearch).toContain("waesy-toolbar-tier2");
    expect(htmlWithSearch).toContain("border-border/70");
    expect(htmlWithSearch).not.toContain("bg-primary text-primary-foreground");
  });
});
