# SPEC-20261204-COTACOES-KANBAN-SCROLL

## 1. Contexto e Diagnostico de Causa Raiz
Na rota `/workspace/turismo/cotacoes` (`src/routes/workspace.turismo.cotacoes.tsx`), a rolagem vertical e horizontal do funil Kanban encontrava-se quebrada em desktop e mobile devido a cinco defeitos combinados na cadeia Flexbox:
1. O wrapper raiz da pagina declarava `min-h-screen pb-20` dentro de `<main id="workspace-main-content">` (`flex-1 min-h-0 overflow-y-auto`), forcando transbordamento vertical permanente do documento principal e ocultando o Tier 1 da `WorkspaceCanonicalToolbar` ao rolar.
2. O trilho Kanban e cada coluna declaravam `min-h-144` (576px fixo) sem altura vinculada a viewport (`sm:h-full sm:overflow-hidden` / `sm:min-h-0`). Pela regra CSS Flexbox §4.5, a lista interna de cards (`flex-1 overflow-y-auto`, `flex-basis: 0%` com scroll container) calculava altura intrinseca zero, travando cada coluna exatamente em 576px — cortando cards no meio em telas 1080p com espaco branco morto abaixo e empurrando a barra horizontal para fora da viewport em notebooks.
3. A lista de cards das colunas e os sheets de gestao/metricas aplicavam `no-scrollbar` sem `min-h-0` nem `overscroll-contain`, ocultando a barra de rolagem vertical no desktop e vazando eventos de scroll para `<main>`.
4. Faltavam `KanbanStageNavigatorBar` e `useKanbanHorizontalScroll` (com `container.scrollTo`), impedindo navegacao horizontal direta por etapas e setas no desktop e exibicao de coluna unica focada no mobile.
5. O wrapper de `dismissed` em `NicheOperationalGuard` usava `<div className="space-y-4">`, rompendo a cadeia `flex-1 min-h-0 flex flex-col` quando o aviso de nicho e dispensado.

## 2. Requisitos Normativos (Sintaxe EARS)
- **REQ-01 (Viewport Lock Desktop no Modo Kanban):** WHILE a viewport for `>= 640px` (`sm:`) AND `viewMode === "kanban"` AND houver cotacoes filtradas, THE rota `/workspace/turismo/cotacoes` SHALL travar sua altura ao espaco util de `<main>` (`flex-1 min-h-0 sm:h-full sm:overflow-hidden`), mantendo `WorkspaceCanonicalToolbar` (`shrink-0`) e `KanbanStageNavigatorBar` (`shrink-0`) sempre visiveis no topo e a barra horizontal `scroll-area-kanban` ancorada na base da viewport sem scroll vertical duplicado em `<main>`.
- **REQ-02 (Scroll Vertical Independente por Coluna):** WHEN uma coluna do Kanban contiver mais cards do que a altura disponivel no desktop (`sm:`), THE container de cards da coluna SHALL rolar verticalmente de forma independente usando `sm:flex-1 sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain scrollbar-waesy`, sem `no-scrollbar` e sem `min-h-144`.
- **REQ-03 (Navegacao Horizontal e Bifurcacao Mobile):** WHILE o modo Kanban estiver ativo, THE rota SHALL renderizar `KanbanStageNavigatorBar` alimentada por `useKanbanHorizontalScroll` (usando `container.scrollTo`, nunca `scrollIntoView`), exibindo todas as colunas lado a lado em `sm:w-80` no desktop com setas esquerda/direita quando houver overflow, e exibindo a coluna ativa em `w-full` no mobile (`< 640px`) com rolagem vertical nativa do `<main>` sem scroll aninhado preso.
- **REQ-04 (Scroll Fluido no Modo Grade e Empty State):** WHILE `viewMode === "grid"` OR nao houver cotacoes filtradas, THE rota SHALL liberar a altura natural sem `min-h-screen`, preservando rolagem vertical nativa via `<main>` com folga inferior (`pb-20 sm:pb-8`) para evitar oclusao pela barra inferior mobile.
- **REQ-05 (Scroll de Sheets e Integridade da Cadeia Flex):** WHEN o usuario abrir o Sheet de Gestao de Cotacao ou o `WorkspaceDashboardSheet`, THE area interna de conteudo SHALL declarar `flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy` (sem `no-scrollbar`), AND `NicheOperationalGuard` SHALL preservar `flex-1 min-h-0 flex flex-col` quando o banner de nicho for dispensado.
- **REQ-06 (Estabilidade de Drag-and-Drop e Matriz de Estados):** WHEN um card for arrastado sobre elementos filhos de uma coluna, THE handler `onDragLeave` SHALL validar `!e.currentTarget.contains(e.relatedTarget as Node)` para evitar flicker, AND a query de cotacoes SHALL manter estados de carregamento, vazio e erro com reintento.

## 3. Arquivos Autorizados no Escopo Atomico
### Onda 1 (Alvo Direto `/workspace/turismo/cotacoes`)
- `src/routes/workspace.turismo.cotacoes.tsx`
- `src/components/workspace/niche-operational-guard.tsx`
- `src/components/workspace/workspace-dashboard-sheet.tsx`
- `src/routes/__tests__/scroll-and-webviews-contract.test.tsx`
- `docs/specs/SPEC-20261204-COTACOES-KANBAN-SCROLL.md`
- `docs/design/DECISIONS.md`

### Onda 2 (Auditoria do Conselho BigTech + Propagacao Recursiva para Kanbans Irmaos)
- **REQ-07 (Primitivas Compartilhadas de Kanban):** `FullViewportKanban` SHALL aplicar `sm:overflow-y-hidden` no trilho horizontal quando `fitViewport` estiver ativo, AND `NicheKanbanBoard` SHALL ativar `fitViewport` por padrao.
- **REQ-08 (Propagacao Transversal nos Funis do Workspace):** Todas as rotas irmaas com quadro Kanban (`workspace.turismo.index.tsx`, `workspace.turismo.embarques.tsx`, `workspace.orcamentos.index.tsx`, `workspace.comercial.tsx`, `workspace.crm.tsx`, `workspace.pedidos.trocas.tsx`, `workspace.advocacia.index.tsx`, `workspace.empregos.candidatos.tsx`, `workspace.pdv.cozinha.tsx`, `kds-order-manager.tsx`) SHALL eliminar `min-h-144` / `min-h-128` / `min-h-screen` / `min-h-dvh` aprisionantes, substituir `overflow-y-auto no-scrollbar` por `min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy`, habilitar scrollbar horizontal visivel (`scroll-area-kanban waesy-kanban-strip`) com `sm:overflow-y-hidden`, e blindar `onDragLeave` contra flicker em filhos.
- **REQ-09 (Paridade Visual e Acessibilidade WCAG 2.2 em Cotacoes):** As colunas do Kanban em `/workspace/turismo/cotacoes` SHALL compartilhar a superficie canonica (`border border-border/50 bg-muted/35 dark:bg-muted/25`, header com `border-b border-border/40`) e expor landmark `role="region" aria-label="Funil de cotações"`.

Arquivos adicionais autorizados na Onda 2:
- `src/components/workspace/kanban/full-viewport-kanban.tsx`
- `src/components/workspace/kanban/niche-kanban-board.tsx`
- `src/routes/workspace.crm.tsx`
- `src/routes/workspace.turismo.index.tsx`
- `src/routes/workspace.turismo.embarques.tsx`
- `src/routes/workspace.orcamentos.index.tsx`
- `src/routes/workspace.comercial.tsx`
- `src/routes/workspace.pedidos.trocas.tsx`
- `src/routes/workspace.advocacia.index.tsx`
- `src/routes/workspace.empregos.candidatos.tsx`
- `src/routes/workspace.pdv.cozinha.tsx`
- `src/components/workspace/orders/kds-order-manager.tsx`

## 4. Invariantes e Criterios de Aceite
- Preservacao integral do contrato existente em `src/services/__tests__/kanban-multiniche-and-pixel-e2e.test.ts` (`viewSwitcher={`, `border-dashed border-border/50 bg-transparent`, `onDrop={(e) =>`).
- Zero novas violacoes P0/P1 em `node scripts/design-lint.mjs --ratchet`.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- Testes automatizados de contrato e regressao verdes (`vitest`).
