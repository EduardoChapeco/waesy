# SPEC-20261204 — Refinamento Global de Layout, Grid, Filtros Consolidados e Kanbans do Workspace

## 1. Contexto & Objetivo
Auditoria visual de `/workspace/tarefas`, `/workspace/turismo` e de todos os demais quadros Kanban do Workspace evidenciou três problemas transversais:
1. **Faixa redundante de etapas no desktop (`KanbanStageNavigatorBar`):** exibia pílulas repetindo todos os nomes e contadores de colunas imediatamente acima dos cabeçalhos das próprias colunas, desperdiçando ~48px verticais e gerando confusão visual (tanto com 4 colunas em Tarefas quanto com 7 colunas em Turismo).
2. **Filtros espalhados em `<select>`/`<Select>` soltos na toolbar (`WorkspaceCanonicalToolbar`, `/workspace/tarefas`, `/workspace/pedidos`):** multiplicavam caixas `": Todos / : Todas"` em primeiro plano na Faixa 2, violando *Silêncio Visual* e *Progressive Disclosure* (`DESIGN.md` C.2).
3. **Baixa definição arquitetônica e caixas vazias ruidosas nos Kanbans:** colunas com fundo lavado (`bg-muted/50`) sem divisória de cabeçalho e repetição de caixas pontilhadas com múltiplos botões `+ Nova Tarefa` em estados vazios.

O objetivo desta especificação é consolidar os filtros dentro de um único gatilho **`Filtros`** (Popover desktop + `FilterBottomSheet` mobile + chips removíveis quando ativos), tornar `KanbanStageNavigatorBar` mobile-only (`sm:hidden`) com setas laterais discretas (`KanbanEdgeScrollControls`, 0px de altura extra) para overflow desktop, e uniformizar o acabamento visual de todos os Kanbans preservando **100% das capacidades funcionais existentes**.

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Navegação de Etapas Mobile-Only & Setas Laterais Desktop de Altura Zero):**
  - *THE SYSTEM SHALL* renderizar `KanbanStageNavigatorBar` estritamente em viewports compactas (`sm:hidden`) por padrão, preservando a navegação tátil de etapas no mobile (inclusive quando colunas inativas usam `hidden sm:flex`).
  - *WHEN* um quadro Kanban possuir colunas fora da área visível no desktop (`canScrollLeft || canScrollRight`), *THE SYSTEM SHALL* exibir controles laterais sobrepostos (`KanbanEdgeScrollControls`) sem ocupar altura vertical acima do board.

- **REQ-02 (Filtros Dentro de `Filtros` em Todo o Ecossistema Workspace):**
  - *THE SYSTEM SHALL* consolidar os `filters[]` de `WorkspaceCanonicalToolbar` no desktop dentro de um único botão **`Filtros`** (`Popover` com badge de contagem ativa e botão `Limpar`), preservando `FilterBottomSheet` no mobile.
  - *WHEN* qualquer filtro facetado estiver ativo (em `WorkspaceCanonicalToolbar`, `/workspace/tarefas` ou `/workspace/pedidos`), *THE SYSTEM SHALL* renderizar chips removíveis (`×`) com ação `Limpar filtros`, mantendo 0px de ruído quando nenhum filtro estiver aplicado.

- **REQ-03 (Cabeçalho Enxuto em 2 Linhas & Captura Rápida Acoplada em `/workspace/tarefas`):**
  - *THE SYSTEM SHALL* manter na Faixa 1 à esquerda `Tarefas` + 5 abas segmentadas (`Meu Dia`, `Todas`, `Urgentes`, `Concluídas`, `Arquivadas`), e à direita o alternador (`Kanban`, `Lista`, `Calendário`), `activeTimerTask` (quando ativo), `Métricas`, menu `⋯` (`Personalizar colunas` e `Exportar CSV`) e o único CTA sólido `+ Nova Tarefa`.
  - *THE SYSTEM SHALL* consolidar na Faixa 2 a Busca (`<kbd>/</kbd>`), atalhos 1-clique `Minhas` e `Atrasadas`, `Filtros` (Popover desktop / `FilterBottomSheet` mobile com Responsável, Prioridade, Prazo, Setor e Contexto), menu `Ordem` e a Captura Rápida (`handleQuickAdd`) acoplada à direita no desktop (`xl`).

- **REQ-04 (Acabamento Arquitetônico Unificado em Todos os Kanbans & Reatividade de Ref):**
  - *THE SYSTEM SHALL* utilizar callback ref reativo (`setContainerEl`) em `useKanbanHorizontalScroll` para reanexar `scroll` e `ResizeObserver` sempre que um quadro Kanban remontar após troca de aba/modo (eliminando estado estagnado das setas laterais em Turismo, Orçamentos, Cotações e Tarefas).
  - *THE SYSTEM SHALL* condicionar `filters` e `onColumnsClick` de `/workspace/turismo` à aba ativa `kanban` e consolidar selects soltos de filtro em `Filtros` (`Popover` + chips) também em `/workspace/turismo/comissoes`, `/workspace/cms/calendario` e `/workspace/marketing/afiliados`.
  - *THE SYSTEM SHALL* padronizar colunas de `FullViewportKanban`, `TaskKanbanBoard`, `EditorialKanbanBoard`, `KDSPage`, `/workspace/turismo`, `/workspace/comercial`, `/workspace/orcamentos`, `/workspace/turismo/cotacoes`, `/workspace/suporte`, `/workspace/pedidos` (Emissões), `/workspace/pedidos/trocas`, `/workspace/advocacia` e `/workspace/empregos/candidatos` com superfície `border border-border/50 bg-muted/35 dark:bg-muted/25`, divisória hairline no cabeçalho (`border-b border-border/40`), `scrollbar-waesy`, estados vazios silenciosos e ação `ghost` discreta no rodapé nos funis de criação por etapa.

- **REQ-05 (Preservação Integral & Conformidade Mecânica):**
  - *THE SYSTEM SHALL* cumprir 0 novas violações em `scripts/design-lint.mjs --ratchet` (DL-01..DL-33), `audit:buttons` (`0 P0/P1/P2`), `contrast-audit` (`34/34`), `check:cycles` (`0`), `check:tokens` (`173/173`), `tsc --noEmit` (`0` erros nos 19 arquivos do escopo) e suítes Vitest 100% verdes.

## 3. Escopo de Arquivos (19 Arquivos de Código + Teste + Docs)
- `src/components/workspace/workspace-canonical-toolbar.tsx`
- `src/components/workspace/kanban/kanban-stage-navigator.tsx`
- `src/components/workspace/kanban/full-viewport-kanban.tsx`
- `src/components/tasks/task-kanban.tsx`
- `src/components/editorial/editorial-kanban-board.tsx`
- `src/components/workspace/orders/kds-order-manager.tsx`
- `src/routes/workspace.tarefas.tsx`
- `src/routes/workspace.turismo.index.tsx`
- `src/routes/workspace.turismo.comissoes.tsx`
- `src/routes/workspace.turismo.cotacoes.tsx`
- `src/routes/workspace.comercial.tsx`
- `src/routes/workspace.orcamentos.index.tsx`
- `src/routes/workspace.suporte.tsx`
- `src/routes/workspace.pedidos.index.tsx`
- `src/routes/workspace.pedidos.trocas.tsx`
- `src/routes/workspace.empregos.candidatos.tsx`
- `src/routes/workspace.advocacia.index.tsx`
- `src/routes/workspace.cms.calendario.tsx`
- `src/routes/workspace.marketing.afiliados.tsx`
- `src/services/__tests__/workspace-tarefas-layout-refinement.test.ts`
- `docs/design/DECISIONS.md` (`DEC-615`)

## 4. Critérios de Aceite & Evidências
1. `vitest run` (`workspace-canonical-toolbar.test.tsx`, `tasks-pipefy-engine.test.ts`, `helpdesk-and-tasks-specialist.test.ts`, `workspace-tarefas-layout-refinement.test.ts`) — 100% PASS.
2. `tsc --noEmit` nos 12 arquivos do escopo — 0 erros, Exit 0.
3. `node scripts/design-lint.mjs --ratchet` — 0 violações em 2590 arquivos.
4. `node scripts/audit/audit-interactive-buttons.mjs` — 0 P0 / 0 P1 / 0 P2.
5. `contrast-audit`, `check-circular-deps`, `token-sync --check` — 100% aprovados.
