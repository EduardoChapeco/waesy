import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(".");

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Scroll Global, Sticky Headers e Contratos Web-View", () => {
  it("__root.tsx libera scroll nativo do documento (sem viewport-lock no body)", () => {
    const src = readRel("src/routes/__root.tsx");
    const bodyMatch = src.match(/<body\s+className="([^"]+)"/);
    expect(bodyMatch, "<body> deve declarar className").toBeTruthy();
    const bodyClasses = bodyMatch![1];
    expect(bodyClasses).not.toContain("viewport-lock");
    expect(bodyClasses).toContain("min-h-dvh");
    expect(bodyClasses).toContain("overflow-x-clip");
  });

  it("styles.css preserva sticky/scroll do documento (overflow-x: clip, scroll lock restrito a dialogs, scrollbar visível no desktop)", () => {
    const css = readRel("src/styles.css");

    const htmlBlock = css.match(/^[^\S\r\n]*html\s*\{[\s\S]*?\r?\n[^\S\r\n]*\}/m)?.[0] ?? "";
    expect(htmlBlock).toContain("overflow-x: clip;");
    expect(htmlBlock).not.toContain("overflow-x: hidden;");
    expect(htmlBlock).not.toContain("height: 100%;");

    const bodyBlocks = [...css.matchAll(/^[^\S\r\n]*body\s*\{[\s\S]*?\r?\n[^\S\r\n]*\}/gm)].map((m) => m[0]);
    expect(bodyBlocks.length).toBeGreaterThan(0);
    const joinedBody = bodyBlocks.join("\n");
    expect(joinedBody).toContain("overflow-x: clip;");
    expect(joinedBody).not.toContain("overflow-x: hidden;");

    expect(css).not.toMatch(/body:has\(\[data-state="open"\]\)/);
    expect(css).toContain('body:has([role="dialog"][data-state="open"])');
    expect(css).toContain('body:has([role="alertdialog"][data-state="open"])');

    expect(css).toContain("@media (max-width: 839px)");
    expect(css).toContain("@media (min-width: 840px)");
    expect(css).toMatch(/scrollbar-color:\s*var\(--color-border\)\s+transparent/);
  });

  it("AppShell preserva min-h-0, scrollbar-waesy em <main> e overflow-x-clip em standalone web-views", () => {
    const src = readRel("src/components/shell/app-shell.tsx");
    expect(src).toContain("min-h-dvh w-full bg-background text-foreground flex flex-col overflow-x-clip");
    expect(src).toContain('"size-full min-h-0 flex flex-col relative overflow-hidden canvas-push-transition"');
    expect(src).toContain("flex-1 min-h-0 flex min-w-0 w-full max-w-full relative overflow-hidden");
    expect(src).toContain("main-container-query flex-1 flex flex-col min-w-0 min-h-0 h-full w-full max-w-full");
    expect(src).toContain("overflow-y-auto scrollbar-waesy overflow-x-hidden");
    expect(src).not.toMatch(/<main[\s\S]{0,600}overflow-y-auto no-scrollbar/);
  });

  it("WorkspaceShell, AdminMaster e StudioFrame liberam scroll vertical/desktop sem aprisionar layout", () => {
    const workspaceSrc = readRel("src/components/workspace/workspace-shell.tsx");
    expect(workspaceSrc).toContain("min-h-0 overflow-y-auto scrollbar-waesy");
    expect(workspaceSrc).not.toContain("overflow-y-auto no-scrollbar flex flex-col bg-background");

    const adminSrc = readRel("src/routes/admin-master.tsx");
    expect(adminSrc).not.toMatch(/["'\s]w-screen["'\s]/);
    expect(adminSrc).toContain("flex-1 overflow-y-auto scrollbar-waesy min-h-0");
    expect(adminSrc).not.toContain("flex-1 overflow-y-auto no-scrollbar min-h-0");

    const studioSrc = readRel("src/components/tourism/studio/studio-frame.tsx");
    expect(studioSrc).toContain("flex-1 min-h-0 w-full h-full overflow-auto scrollbar-waesy");
    expect(studioSrc).not.toContain("overflow-y-auto no-scrollbar overflow-x-hidden");
  });

  it("_store.contrato.$token e _store.proposta.$token atendem contraste semântico e alvos táteis >= 44px no mobile", () => {
    const contratoSrc = readRel("src/routes/_store.contrato.$token.tsx");
    expect(contratoSrc).not.toContain("bg-emerald-600 text-foreground");
    expect(contratoSrc).not.toContain("bg-slate-900 text-foreground");
    expect(contratoSrc).toContain("bg-success text-success-foreground");
    expect(contratoSrc).toContain("bg-foreground text-background");

    const propostaSrc = readRel("src/routes/_store.proposta.$token.tsx");
    expect(propostaSrc).toContain("h-11 sm:h-10 text-base md:text-sm rounded-lg flex-1");
    expect(propostaSrc).toContain("size-11 min-h-11 min-w-11 sm:size-10 sm:min-h-0 sm:min-w-0");
  });

  it("Kanban de Tarefas trava altura na viewport e mantém scroll independente por coluna", () => {
    const tarefasSrc = readRel("src/routes/workspace.tarefas.tsx");
    expect(tarefasSrc).toContain('viewMode === "kanban" && "sm:h-full sm:overflow-hidden"');
    expect(tarefasSrc).toContain("flex-1 min-h-0 flex flex-col");

    const taskKanbanSrc = readRel("src/components/tasks/task-kanban.tsx");
    expect(taskKanbanSrc).toContain("fitViewport");
    expect(taskKanbanSrc).not.toContain("h-[calc(100dvh");

    const fullKanbanSrc = readRel("src/components/workspace/kanban/full-viewport-kanban.tsx");
    expect(fullKanbanSrc).not.toContain("min-h-144");
    expect(fullKanbanSrc).not.toContain("overflow-y-auto no-scrollbar");
    expect(fullKanbanSrc).toContain("flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy");
    expect(fullKanbanSrc).toContain("e.currentTarget.contains(e.relatedTarget as Node)");

    const stageNavSrc = readRel("src/components/workspace/kanban/kanban-stage-navigator.tsx");
    expect(stageNavSrc).toContain("container.scrollTo(");
    expect(stageNavSrc).not.toContain("scrollIntoView(");
  });

  it("Kanban de Cotações trava altura na viewport desktop, libera scroll independente por coluna e preserva scrollbar em sheets", () => {
    const cotacoesSrc = readRel("src/routes/workspace.turismo.cotacoes.tsx");
    expect(cotacoesSrc).not.toContain("min-h-screen");
    expect(cotacoesSrc).not.toContain("min-h-144");
    expect(cotacoesSrc).not.toContain("overflow-y-auto no-scrollbar");
    expect(cotacoesSrc).not.toMatch(/overflow-y-auto[^\n"]*no-scrollbar/);
    expect(cotacoesSrc).toContain("sm:h-full sm:overflow-hidden");
    expect(cotacoesSrc).toContain('className="shrink-0"');
    expect(cotacoesSrc).toContain("KanbanStageNavigatorBar");
    expect(cotacoesSrc).toContain("KanbanEdgeScrollControls");
    expect(cotacoesSrc).toContain("useKanbanHorizontalScroll");
    expect(cotacoesSrc).toContain("sm:overflow-y-hidden");
    expect(cotacoesSrc).toContain(
      "flex-none sm:flex-1 sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain scrollbar-waesy",
    );
    expect(cotacoesSrc).toContain("e.currentTarget.contains(e.relatedTarget as Node)");
    expect(cotacoesSrc).toContain(
      "flex-1 min-h-0 p-6 space-y-6 overflow-y-auto overscroll-contain scrollbar-waesy",
    );

    const guardSrc = readRel("src/components/workspace/niche-operational-guard.tsx");
    expect(guardSrc).toContain("flex-1 min-h-0 flex flex-col gap-4");

    const dashboardSheetSrc = readRel("src/components/workspace/workspace-dashboard-sheet.tsx");
    expect(dashboardSheetSrc).toContain(
      "flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy",
    );
    expect(dashboardSheetSrc).not.toContain("overflow-y-auto no-scrollbar");
  });

  it("Todos os Kanbans irmãos do Workspace erradicam min-h-144, no-scrollbar em colunas/sheets e travas móveis", () => {
    const fullKanbanSrc = readRel("src/components/workspace/kanban/full-viewport-kanban.tsx");
    expect(fullKanbanSrc).toContain("sm:overflow-y-hidden");

    const nicheKanbanSrc = readRel("src/components/workspace/kanban/niche-kanban-board.tsx");
    expect(nicheKanbanSrc).toContain("fitViewport = true");
    expect(nicheKanbanSrc).toContain("fitViewport={fitViewport}");

    const crmSrc = readRel("src/routes/workspace.crm.tsx");
    expect(crmSrc).toContain("sm:h-full min-h-0 sm:overflow-hidden");

    const siblingKanbans = [
      "src/routes/workspace.turismo.cotacoes.tsx",
      "src/routes/workspace.turismo.index.tsx",
      "src/routes/workspace.turismo.embarques.tsx",
      "src/routes/workspace.turismo.oportunidades.tsx",
      "src/routes/workspace.orcamentos.index.tsx",
      "src/routes/workspace.comercial.tsx",
      "src/routes/workspace.pedidos.trocas.tsx",
      "src/routes/workspace.advocacia.index.tsx",
      "src/routes/workspace.empregos.candidatos.tsx",
      "src/routes/workspace.pdv.cozinha.tsx",
      "src/components/workspace/orders/kds-order-manager.tsx",
    ];

    for (const relPath of siblingKanbans) {
      const src = readRel(relPath);
      expect(src, `${relPath} não deve declarar min-h-144`).not.toContain("min-h-144");
      expect(src, `${relPath} não deve ocultar scrollbar vertical em containers overflow-y-auto`).not.toMatch(
        /overflow-y-auto[^\n"]*no-scrollbar/,
      );
      expect(src, `${relPath} deve usar scroll-area-kanban e scrollbar-waesy`).toContain("scroll-area-kanban");
      expect(src, `${relPath} deve usar scrollbar-waesy`).toContain("scrollbar-waesy");
    }

    const secondaryScrollSurfaces = [
      "src/routes/workspace.pedidos.index.tsx",
      "src/components/editorial/editorial-kanban-board.tsx",
      "src/components/support/HelpdeskTriPaneWorkspace.tsx",
    ];
    for (const relPath of secondaryScrollSurfaces) {
      const src = readRel(relPath);
      expect(src, `${relPath} não deve declarar min-h-144`).not.toContain("min-h-144");
      expect(src, `${relPath} não deve ocultar scrollbar vertical em containers overflow-y-auto`).not.toMatch(
        /overflow-y-auto[^\n"]*no-scrollbar/,
      );
      expect(src, `${relPath} deve usar scrollbar-waesy`).toContain("scrollbar-waesy");
    }

    const oportunidadesSrc = readRel("src/routes/workspace.turismo.oportunidades.tsx");
    expect(oportunidadesSrc).not.toContain("min-h-screen");
    expect(oportunidadesSrc).toContain("sm:h-full sm:overflow-hidden");
    expect(oportunidadesSrc).toContain("sm:overflow-y-hidden");

    const editorialSrc = readRel("src/components/editorial/editorial-kanban-board.tsx");
    expect(editorialSrc).toContain("flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy");

    for (const dndRoute of [
      "src/routes/workspace.turismo.cotacoes.tsx",
      "src/routes/workspace.turismo.index.tsx",
      "src/routes/workspace.orcamentos.index.tsx",
      "src/routes/workspace.comercial.tsx",
      "src/components/editorial/editorial-kanban-board.tsx",
    ]) {
      const src = readRel(dndRoute);
      expect(src, `${dndRoute} deve blindar onDragLeave contra filhos`).toContain(
        "e.currentTarget.contains(e.relatedTarget as Node)",
      );
    }
  });

  it("Todos os cards e quadros Kanban contêm overflow horizontal e evitam vazamento de botões no rodapé", () => {
    const buttonSrc = readRel("src/components/ui/button.tsx");
    expect(buttonSrc).toContain("sm:h-9 sm:min-h-9 sm:min-w-0");

    const cotacoesSrc = readRel("src/routes/workspace.turismo.cotacoes.tsx");
    expect(cotacoesSrc).toContain("overflow-hidden min-w-0");
    expect(cotacoesSrc).toContain("flex-wrap items-center justify-between gap-2 min-w-0");
    expect(cotacoesSrc).toContain("size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8");
    const crudMenuIdx = cotacoesSrc.indexOf("<CrudActionsMenu");
    const quickActionsMarkerIdx = cotacoesSrc.indexOf("{/* Ações Rápidas no Card */}");
    expect(crudMenuIdx).toBeGreaterThan(-1);
    expect(quickActionsMarkerIdx).toBeGreaterThan(-1);
    expect(crudMenuIdx).toBeLessThan(quickActionsMarkerIdx);

    const pedidosSrc = readRel("src/routes/workspace.pedidos.index.tsx");
    expect(pedidosSrc).toContain("scroll-area-kanban waesy-kanban-strip");
    expect(pedidosSrc).not.toContain("grid-cols-1 md:grid-cols-2 xl:grid-cols-4");

    const kanbanCardSurfaces = [
      "src/components/workspace/kanban/full-viewport-kanban.tsx",
      "src/components/workspace/kanban/niche-kanban-board.tsx",
      "src/components/workspace/kanban/universal-kanban-card.tsx",
      "src/components/tourism/crm/LeadCard.tsx",
      "src/components/editorial/editorial-kanban-board.tsx",
      "src/components/eventos/evento-kanban.tsx",
      "src/components/hr/payroll-kanban-board.tsx",
      "src/components/onboarding/AdminB2bOnboardingKanbanPanel.tsx",
      "src/components/tasks/task-item-card.tsx",
      "src/components/workspace/orders/kds-order-manager.tsx",
      "src/routes/workspace.turismo.cotacoes.tsx",
      "src/routes/workspace.turismo.oportunidades.tsx",
      "src/routes/workspace.pedidos.index.tsx",
      "src/routes/workspace.pedidos.trocas.tsx",
    ];

    for (const relPath of kanbanCardSurfaces) {
      const src = readRel(relPath);
      expect(src, `${relPath} deve declarar overflow-hidden`).toContain("overflow-hidden");
      expect(src, `${relPath} deve declarar min-w-0`).toContain("min-w-0");
    }
  });
});
