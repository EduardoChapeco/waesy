# SPEC-20261202-LAYOUT-CLIPPING-AND-SHELL-AUDIT

**Data:** 2026-12-02  
**Status:** Aprovada para execução  
**Escopo:** Auditoria completa, inventário e correção raiz de cortes horizontais/verticais de layout em shells, templates e rotas (`workspace`, `admin-master`, `_store`, primitivas `ui/table`).

---

## 1. Diagnóstico End-to-End (Causa Raiz)

A varredura completa das 493 rotas em `src/routes/` e dos shells/componentes em `src/components/` identificou quatro classes estruturais de corte visual:

1. **Shell `WorkspaceShell` sem contenção horizontal (`src/components/workspace/workspace-shell.tsx`):**
   - `<main id="workspace-main-content">` (L1297) e seu wrapper interno `<div className="w-full mx-auto flex-1 flex flex-col min-h-0 ...">` (L1301) não possuem `min-w-0 max-w-full`.
   - Como o pai direto (L992) possui `overflow-hidden` e `flex-1 min-w-0`, qualquer página filha com grid denso, `<input>`/`<select>` sem `min-w-0` ou tabela larga expande o flex-child além da viewport e sofre corte duro na borda direita.
2. **Cabeçalhos `bg-card` com `px-0 sm:px-0` (4 rotas):**
   - `workspace.marketing.canvas-pecados.tsx` (L176)
   - `workspace.inteligencia.radar.tsx` (L202)
   - `workspace.marketing.brand-kit.tsx` (L472)
   - `workspace.marketing.briefing.tsx` (L352)
   - Esses cabeçalhos usam card `bg-card` com `px-0 sm:px-0`, colando título e botão primário nas extremidades do cartão (em contraste com `workspace.marketing.swot.tsx`, que usa `px-4 sm:px-6`).
3. **Grids e campos de formulário sem `min-w-0` / colapso progressivo:**
   - `workspace.marketing.canvas-pecados.tsx`: `lg:grid-cols-7` comprime 7 cartões em viewports desktop médias com duas sidebars abertas; `<select>` + `<input>` em `flex` sem `min-w-0`; colunas `lg:col-span-6` sem `min-w-0`.
   - `src/components/ui/table.tsx` (variante `auto`, L15): `sm:overflow-visible` remove a rolagem horizontal da tabela acima de 640px, permitindo que tabelas largas estourem o container pai.
4. **Uso de `w-screen` em containers internos e tabelas HTML cruas sem `overflow-x-auto`:**
   - `workspace.estudio.index.tsx`, `workspace.turismo.propostas.$id.tsx`, `workspace.turismo.vouchers.$id.tsx`, `LiveTemplatePreviewModal.tsx` usam `w-screen` (que no Windows inclui a largura da scrollbar quando presente).
   - Tabelas HTML cruas (`<table>`) em rotas sem wrapper `overflow-x-auto` (`admin-master.home-editor.tsx`, `workspace.catalogo.tabelas.tsx`, `workspace.financeiro.afiliados.tsx`, `workspace.orcamentos.$id.editor.tsx`, `workspace.pedidos.entregadores.index.tsx`, `workspace.turismo.corporativo.tsx`, `workspace.turismo.grupos.$id.tsx`, `workspace.turismo.oportunidades.tsx`, `_store.developers.tsx`, `_store.produto.$slug.tsx`, `BuilderWixStudioPanels.tsx`, `AtendimentoOverviewView.tsx`).

---

## 2. Requisitos em Sintaxe EARS

1. **WHEN** qualquer rota do Workspace for renderizada dentro de `WorkspaceShell`, **THE** `<main id="workspace-main-content">` e seu container filho imediato **SHALL** aplicar `min-w-0 max-w-full` (e `overflow-x-hidden` no `<main>`), impedindo que filhos flex/grid estourem a largura útil do viewport.
2. **WHEN** um cabeçalho de página do Workspace utilizar superfície `bg-card` (`canvas-pecados`, `radar`, `brand-kit`, `briefing`), **THE** container interno do cabeçalho **SHALL** aplicar padding horizontal canônico (`px-4 sm:px-6`) e `min-w-0` nas colunas/campos internos.
3. **WHEN** o componente `<Table>` (`src/components/ui/table.tsx`, variante `auto`) for renderizado em qualquer breakpoint, **THE** wrapper da tabela **SHALL** preservar `overflow-x-auto` (removendo `sm:overflow-visible`) para conter tabelas largas sem estourar o layout.
4. **WHEN** tabelas HTML cruas (`<table>`) forem renderizadas em rotas ou painéis interativos, **THE** elemento `<table>` **SHALL** estar envolvido por um container `w-full overflow-x-auto`.
5. **WHEN** editores full-screen ou modais (`workspace.estudio.index.tsx`, `workspace.turismo.propostas.$id.tsx`, `workspace.turismo.vouchers.$id.tsx`, `LiveTemplatePreviewModal.tsx`) ocuparem a tela inteira, **THE** container raiz **SHALL** usar `w-full` em vez de `w-screen`.

---

## 3. Critérios de Aceite & Evidência

- `npm.cmd run typecheck` com Exit Code 0.
- `npm.cmd run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações nos arquivos modificados.
- `vitest` nas suítes de layout/scroll/shell aprovadas.
- Registro em `docs/design/DECISIONS.md`.
