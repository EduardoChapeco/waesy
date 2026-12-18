# SPEC — Refatoração Completa de Layout & Auditoria Ação por Ação de `/workspace/tarefas`

## 1. Contexto & Diagnóstico
A tela `/workspace/tarefas` apresentava degradação visual e operacional causada por:
1. **Terceira barra gigante (`Captura rápida: título + Enter...`)** ocupando 100% da largura da tela imediatamente abaixo do campo de busca (`Buscar tarefa, código, cliente...`), criando aparência de input de busca duplicado/gigante e consumindo espaço vertical nobre do quadro Kanban.
2. **Duplicidade de ações de toolbar:** `Personalizar colunas` aparecia simultaneamente como botão `Colunas` no Tier 1 e como item duplicado dentro do menu `Ações` no Tier 2.
3. **Ações desconectadas ou com falha de estado:**
   - Aba `Arquivadas` no modo Kanban despejava todas as tarefas arquivadas falsamente na coluna `"A Fazer"`, sem botão de restauração (`restoreWorkspaceTask`) na lista, no Kanban ou no `TaskDetailSheet`.
   - `bulkUpdateWorkspaceTasks` já suporta `assign` e `restore` no BFF, mas não estavam expostos na barra de ações em lote.
   - `selectedTaskIds` não era podado ao trocar de aba ou filtro, permitindo ações em lote sobre tarefas ocultas.
   - `routeSearch` (`tab`, `view`, `due`) não sincronizava em navegações in-app para a mesma rota.
   - `TaskCalendarView` no link `+N mais` abria apenas o 4º item (`dayEntries[3]`), tornando o 5º+ inacessíveis.
   - `NewTaskModal` retinha `initialDueDate` e `initialStageKey` obsoletos ao reabrir sem argumentos.
   - Busca ou filtros sem resultado no modo Kanban exibiam 4 colunas vazias sem estado de filtro vazio nem CTA `Limpar filtros`.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Erradicação da 3ª Barra Gigante):** O sistema DEVE exibir estritamente 2 níveis na toolbar superior (`WorkspaceCanonicalToolbar` Tier 1 + Tier 2), eliminando a barra horizontal full-width de captura rápida abaixo da toolbar.
- **REQ-02 (Captura Rápida Inline por Coluna no Kanban):** QUANDO o usuário clicar em `Adicionar tarefa` no rodapé de qualquer coluna do Kanban, O sistema DEVE expandir um formulário inline compacto dentro da própria coluna (`título + Enter`, prioridade, `Esc` para cancelar e atalho para formulário completo) conectado a `createWorkspaceTask` com `kanban_column_id` da coluna alvo.
- **REQ-03 (Ações de Toolbar Sem Redundância):** O sistema NÃO DEVE duplicar `Personalizar colunas` em Tier 1 e no dropdown `Ações` simultaneamente; o botão `Colunas` permanece no Tier 1 (quando em Kanban/Lista) e `Ações` consolida `Exportar CSV` e `Atualizar` (recarregamento real via `reloadTasks`).
- **REQ-04 (Conexão Completa de Arquivamento e Restauração):** QUANDO `activeTab === "archived"`, O sistema DEVE renderizar a lista de arquivadas (nunca despejá-las em `"A Fazer"` no Kanban) com ação direta `Restaurar` conectada a `restoreWorkspaceTask`, suporte a `restore` em lote (`bulkUpdateWorkspaceTasks`) e botão explícito `Restaurar tarefa` no `TaskDetailSheet` quando `status === "archived"`.
- **REQ-05 (Higienização de Seleção & Ações em Lote):** SEMPRE QUE `filteredTasks` ou `activeTab` mudar, O sistema DEVE podar `selectedTaskIds` para conter apenas IDs visíveis e expor `Atribuir` (`assign`) e `Restaurar` (`restore`, quando em arquivadas) na barra de lote.
- **REQ-06 (Estado Vazio de Busca/Filtro no Kanban):** QUANDO houver busca ou filtros ativos e `filteredTasks.length === 0`, O sistema DEVE exibir `EmptyState` honesto com botão `Limpar filtros`.
- **REQ-07 (Sincronia de Deep-Link & Modal Reset):** SEMPRE QUE `routeSearch.tab`, `routeSearch.due` ou `routeSearch.view` mudar, O sistema DEVE sincronizar o estado da página. SEMPRE QUE `NewTaskModal` abrir, O sistema DEVE sincronizar `dueDateTime` e `stageKey` com as props atuais (limpando valores residuais).
- **REQ-08 (Acesso Integral no Calendário):** QUANDO um dia no `TaskCalendarView` possuir mais de 3 registros e o usuário clicar em `+N mais`, O sistema DEVE abrir um `Popover` listando todas as tarefas daquele dia com seleção individual.

## 3. Escopo de Arquivos Autorizados
- `src/routes/workspace.tarefas.tsx`
- `src/components/tasks/task-kanban.tsx`
- `src/components/tasks/task-list-spreadsheet.tsx`
- `src/components/tasks/task-calendar-view.tsx`
- `src/components/tasks/new-task-modal.tsx`
- `src/components/tasks/task-detail-sheet.tsx`
- `src/services/__tests__/workspace-tarefas-layout-refinement.test.ts`
- `docs/design/DECISIONS.md`

## 4. Critérios de Aceite & Evidências
- `npx vitest run src/services/__tests__/workspace-tarefas-layout-refinement.test.ts` (Exit Code 0)
- `npm run typecheck` (Exit Code 0)
- `npm run build` (Exit Code 0)
- `node scripts/design-lint.mjs --ratchet` (Exit Code 0, 0 violações novas P0/P1)
