import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  KanbanStageNavigatorBar,
  KanbanEdgeScrollControls,
  shouldRenderKanbanStageNavigator,
} from "@/components/workspace/kanban/kanban-stage-navigator";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";

const ROOT = path.resolve(process.cwd());
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Refinamento Global de Kanbans & Filtros Consolidados (Tarefas, Turismo, Comercial, Orçamentos, Cotações, Suporte, Pedidos)", () => {
  describe("1. KanbanStageNavigatorBar (mobile-only por padrão) & KanbanEdgeScrollControls (desktop overflow)", () => {
    it("renderiza KanbanStageNavigatorBar estritamente mobile-only (sm:hidden) por padrão, eliminando a faixa duplicada no desktop", () => {
      const html = renderToStaticMarkup(
        React.createElement(KanbanStageNavigatorBar, {
          stages: [
            { id: "new", label: "Novos Contatos", count: 0 },
            { id: "briefing", label: "Sondagem e Briefing", count: 0 },
            { id: "quote", label: "Cotação em Andamento", count: 0 },
            { id: "won", label: "Viagem Confirmada", count: 0 },
          ],
          activeStageId: "new",
          canScrollLeft: false,
          canScrollRight: true,
          onSelectStage: () => {},
          onScrollLeft: () => {},
          onScrollRight: () => {},
        }),
      );

      expect(html).toContain("sm:hidden");
      expect(html).toContain("Novos Contatos");
      expect(html).not.toContain("Rolar funil para direita");
    });

    it("quando showOnDesktop=true, oculta sem overflow e exibe apenas quando há overflow horizontal", () => {
      expect(
        shouldRenderKanbanStageNavigator({
          stageCount: 4,
          showOnDesktop: true,
          hasHorizontalOverflow: false,
          canScrollLeft: false,
          canScrollRight: false,
        }),
      ).toBe(false);

      expect(
        shouldRenderKanbanStageNavigator({
          stageCount: 6,
          showOnDesktop: true,
          hasHorizontalOverflow: true,
          canScrollLeft: false,
          canScrollRight: true,
        }),
      ).toBe(true);

      expect(
        shouldRenderKanbanStageNavigator({
          stageCount: 1,
          showOnDesktop: false,
          canScrollLeft: false,
          canScrollRight: true,
        }),
      ).toBe(false);
    });

    it("KanbanEdgeScrollControls retorna vazio sem overflow e exibe setas laterais discretas apenas quando há colunas fora da tela", () => {
      const emptyHtml = renderToStaticMarkup(
        React.createElement(KanbanEdgeScrollControls, {
          canScrollLeft: false,
          canScrollRight: false,
          onScrollLeft: () => {},
          onScrollRight: () => {},
        }),
      );
      expect(emptyHtml).toBe("");

      const rightHtml = renderToStaticMarkup(
        React.createElement(KanbanEdgeScrollControls, {
          canScrollLeft: false,
          canScrollRight: true,
          onScrollLeft: () => {},
          onScrollRight: () => {},
        }),
      );
      expect(rightHtml).toContain("Rolar colunas para direita");
      expect(rightHtml).not.toContain("Rolar colunas para esquerda");
    });
  });

  describe("2. WorkspaceCanonicalToolbar — Filtros consolidados dentro do botão Filtros + chips removíveis", () => {
    it("colapsa múltiplos filtros desktop dentro de um único botão Filtros sem espalhar selects na barra", () => {
      const html = renderToStaticMarkup(
        React.createElement(WorkspaceCanonicalToolbar, {
          searchValue: "",
          onSearchChange: () => {},
          filters: [
            {
              id: "temperature",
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
            {
              id: "source",
              label: "Origem",
              value: "all",
              onChange: () => {},
              options: [{ value: "all", label: "Todas as Origens" }],
            },
          ],
        }),
      );

      expect(html).toContain("Filtros");
      expect(html).not.toContain("Todas Temperaturas");
      expect(html).not.toContain("Todos os Responsáveis");
      expect(html).not.toContain("Todas as Origens");
      expect(html).not.toContain("Limpar filtros");
    });

    it("exibe contador badge no botão Filtros e trilha de chips removíveis quando há filtros ativos", () => {
      const html = renderToStaticMarkup(
        React.createElement(WorkspaceCanonicalToolbar, {
          searchValue: "",
          onSearchChange: () => {},
          filters: [
            {
              id: "temperature",
              label: "Temperatura",
              value: "hot",
              onChange: () => {},
              options: [
                { value: "all", label: "Todas Temperaturas" },
                { value: "hot", label: "Quente" },
              ],
            },
            {
              id: "source",
              label: "Origem",
              value: "whatsapp",
              onChange: () => {},
              options: [
                { value: "all", label: "Todas as Origens" },
                { value: "whatsapp", label: "WhatsApp" },
              ],
            },
          ],
        }),
      );

      expect(html).toContain("Temperatura: Quente");
      expect(html).toContain("Origem: WhatsApp");
      expect(html).toContain("Limpar filtros");
    });
  });

  describe("3. Auditoria de Paridade em Todos os Kanbans (Tarefas, Turismo, Comercial, Orçamentos, Cotações, Suporte, Pedidos, Candidatos)", () => {
    it("propaga KanbanEdgeScrollControls e acabamento de colunas nos quadros Kanban de alto fluxo", () => {
      const kanbanFiles = [
        "src/components/workspace/kanban/full-viewport-kanban.tsx",
        "src/routes/workspace.turismo.index.tsx",
        "src/routes/workspace.comercial.tsx",
        "src/routes/workspace.orcamentos.index.tsx",
        "src/routes/workspace.turismo.cotacoes.tsx",
      ];

      for (const file of kanbanFiles) {
        const src = readRepo(file);
        expect(src, `${file} deve montar KanbanEdgeScrollControls`).toContain("KanbanEdgeScrollControls");
        expect(src, `${file} deve usar borda sutil nas colunas`).toContain("border-border/50 bg-muted/35");
        expect(src, `${file} deve usar divisória hairline no cabeçalho`).toContain("border-b border-border/40");
      }
    });

    it("remove selects soltos no desktop em Tarefas e Pedidos e aplica acabamento limpo em Suporte e Candidatos", () => {
      const taskKanban = readRepo("src/components/tasks/task-kanban.tsx");
      expect(taskKanban).toContain("footerAction:");
      expect(taskKanban).toContain("Adicionar tarefa");
      expect(taskKanban).toContain("onQuickAddTask");
      expect(taskKanban).toContain("quickAddStageKey");
      expect(taskKanban).not.toContain("Sem tarefas nesta fase");

      const tarefasSrc = readRepo("src/routes/workspace.tarefas.tsx");
      expect(tarefasSrc).toContain("FilterBottomSheet");
      expect(tarefasSrc).toContain("PopoverContent");
      expect(tarefasSrc).toContain("onConfigureColumns=");
      expect(tarefasSrc).toContain("Exportar CSV");
      expect(tarefasSrc).toContain("handleQuickAdd");
      expect(tarefasSrc).toContain("handleRestoreTask");
      expect(tarefasSrc).toContain("restoreWorkspaceTask");
      expect(tarefasSrc).toContain("activeFilterChips");
      expect(tarefasSrc).not.toContain("Captura rápida: título + Enter...");
      expect(tarefasSrc).not.toContain("Personalizar colunas");
      expect(tarefasSrc).not.toContain("Responsável: Todos");
      expect(tarefasSrc).not.toContain("Prioridade: Todas");

      const taskListSrc = readRepo("src/components/tasks/task-list-spreadsheet.tsx");
      expect(taskListSrc).toContain("onRestoreTask");
      expect(taskListSrc).toContain("Restaurar");

      const taskCalendarSrc = readRepo("src/components/tasks/task-calendar-view.tsx");
      expect(taskCalendarSrc).toContain("PopoverContent");
      expect(taskCalendarSrc).not.toContain("onSelectTask(dayEntries[3].task)");

      const taskDetailSrc = readRepo("src/components/tasks/task-detail-sheet.tsx");
      expect(taskDetailSrc).toContain("handleRestoreArchived");
      expect(taskDetailSrc).toContain("Restaurar Tarefa");
      expect(taskDetailSrc).toContain("lg:overflow-hidden");
      expect(taskDetailSrc).toContain("lg:overflow-y-auto");
      expect(taskDetailSrc).toContain("SearchableSelect");
      expect(taskDetailSrc).toContain("searchTaskLinkableEntities");
      expect(taskDetailSrc).toContain('ariaLabel="Lead CRM vinculado"');
      expect(taskDetailSrc).toContain('ariaLabel="Cliente CRM vinculado"');

      const newTaskSrc = readRepo("src/components/tasks/new-task-modal.tsx");
      expect(newTaskSrc).toContain("lg:overflow-hidden");
      expect(newTaskSrc).toContain("lg:overflow-y-auto");
      expect(newTaskSrc).toContain("SearchableSelect");
      expect(newTaskSrc).toContain("searchTaskLinkableEntities");
      expect(newTaskSrc).not.toContain('id="new-task-lead"');
      expect(newTaskSrc).not.toContain('id="new-task-cust"');
      expect(newTaskSrc).not.toContain("overflow-y-auto no-scrollbar grid grid-cols-1 lg:grid-cols-12");

      const taskDocsSrc = readRepo("src/components/tasks/task-documents-panel.tsx");
      expect(taskDocsSrc).toContain("SearchableSelect");
      expect(taskDocsSrc).not.toContain('aria-label="Selecionar documento da loja para vincular"');

      const tasksBffSrc = readRepo("src/services/tasks.functions.ts");
      expect(tasksBffSrc).toContain("export const searchTaskLinkableEntities");
      expect(tasksBffSrc).toContain("SearchTaskLinkableEntitiesSchema");

      const pedidosSrc = readRepo("src/routes/workspace.pedidos.index.tsx");
      expect(pedidosSrc).toContain("Filtrar por canal de venda");
      expect(pedidosSrc).not.toContain("Select visível apenas no Desktop");

      const suporteSrc = readRepo("src/routes/workspace.suporte.tsx");
      expect(suporteSrc).toContain("border-border/50 bg-muted/35");

      const candidatosSrc = readRepo("src/routes/workspace.empregos.candidatos.tsx");
      expect(candidatosSrc).toContain("border-border/50 bg-muted/35");
      expect(candidatosSrc).toContain("Sem candidatos");

      // Onda 2 — Auditoria do Conselho BigTech: reatividade de ref, Kanbans restantes e filtros consolidados
      const navSrc = readRepo("src/components/workspace/kanban/kanban-stage-navigator.tsx");
      expect(navSrc).toContain("setContainerEl");
      expect(navSrc).toContain("React.useCallback((node: HTMLDivElement | null)");

      const turismoSrc = readRepo("src/routes/workspace.turismo.index.tsx");
      expect(turismoSrc).toContain('onColumnsClick={activeViewTab === "kanban"');

      const comissoesSrc = readRepo("src/routes/workspace.turismo.comissoes.tsx");
      expect(comissoesSrc).toContain("Filtrar por operadora");
      expect(comissoesSrc).toContain("Filtrar por status de recebimento");
      expect(comissoesSrc).toContain("Filtrar por nota fiscal");
      expect(comissoesSrc).not.toContain("Status de Recebimento: Todos");

      const calendarioSrc = readRepo("src/routes/workspace.cms.calendario.tsx");
      expect(calendarioSrc).toContain("WorkspaceCanonicalToolbar");
      expect(calendarioSrc).toContain('label: "Canal"');
      expect(calendarioSrc).toContain('label: "Status"');

      const editorialKanbanSrc = readRepo("src/components/editorial/editorial-kanban-board.tsx");
      expect(editorialKanbanSrc).toContain("border-border/50 bg-muted/35");
      expect(editorialKanbanSrc).toContain("Sem publicações");

      const afiliadosSrc = readRepo("src/routes/workspace.marketing.afiliados.tsx");
      expect(afiliadosSrc).toContain("Filtrar por status do saque");

      const advocaciaSrc = readRepo("src/routes/workspace.advocacia.index.tsx");
      expect(advocaciaSrc).toContain("border-border/50 bg-muted/35");
      expect(advocaciaSrc).toContain("Sem prazos");

      const trocasSrc = readRepo("src/routes/workspace.pedidos.trocas.tsx");
      expect(trocasSrc).toContain("border-border/50 bg-muted/35");
      expect(trocasSrc).toContain("Sem solicitações");

      const kdsSrc = readRepo("src/components/workspace/orders/kds-order-manager.tsx");
      expect(kdsSrc).toContain("border-border/50 bg-muted/35");
      expect(kdsSrc).toContain("border-b border-border/40");
    });
  });
});
