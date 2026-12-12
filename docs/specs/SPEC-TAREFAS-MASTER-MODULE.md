# SPEC — Módulo Master de Tarefas & Ferramentas Operacionais Diárias

**Data:** 2026-12-02  
**Escopo Atômico:** Navegação Master (`workspace-navigation.ts`), BFF (`tasks.functions.ts`), Rota e Componentes de Tarefas (`workspace.tarefas.tsx`, `task-list-spreadsheet.tsx`, `new-task-modal.tsx`), Testes (`workspace-navigation-pillars.test.ts`, `helpdesk-and-tasks-specialist.test.ts`, `tasks-pipefy-engine.test.ts`).

## 1. Diagnóstico da Auditoria

| Área | Achado | Severidade |
| :--- | :--- | :--- |
| Navegação Master | `master-tasks` (`/workspace/tarefas`) estava aninhado dentro do pilar `overview` ("Início"), exigindo 2 cliques/descoberta em vez de ser um Supermódulo Master na barra lateral principal. | P1 |
| BFF (`duplicateWorkspaceTask`) | Não copiava `assignee_ids`, `crm_lead_id`, `customer_id`, `expires_at`, fixava `kanban_column_id: "todo"` ignorando fase inicial do Pipe e não registrava evento na timeline. | P1 |
| BFF (Ações em Lote) | Ausência de Server Function atômica `bulkUpdateWorkspaceTasks` para mover fase, alterar prioridade, atribuir responsável, alternar Meu Dia ou arquivar múltiplas tarefas com validação multi-tenant. | P1 |
| UI Diária (Captura Rápida) | Criação de tarefa exigia abertura de modal completo; ausência de barra de captura rápida inline com Enter. | P2 |
| UI Diária (Lista/Planilha) | Ausência de seleção múltipla, barra de ações em lote e exportação CSV com BOM UTF-8. | P2 |
| UI Diária (Cronômetro & Foco) | Cronômetro ativo ficava oculto dentro do `TaskDetailSheet`; ausência de indicador global de timer ativo na barra da página. | P2 |
| UI Diária (Filtros, Ordenação & URL) | Ausência de chips rápidos ("Minhas", "Atrasadas"), ordenação na lista, atalhos de teclado (`/` busca, `n` nova tarefa) e sincronização de `tab`/`view`/`due` na URL. | P2 |
| UI Diária (Modelos Rápidos) | Ausência de modelos operacionais prontos no `NewTaskModal` (Follow-up, Checklist Operacional, Revisão). | P2 |

## 2. Requisitos em Sintaxe EARS

1. **Quando** o usuário visualizar a barra lateral Master do Workspace em qualquer um dos 17+ nichos, **o sistema deve** exibir o Supermódulo `"tarefas"` (`Tarefas`) como pilar independente na lista canônica (`CANONICAL_SUPERMODULE_IDS`), imediatamente acessível sem depender de `overview`.
2. **Quando** o usuário clicar no pilar `"tarefas"` na barra lateral, **o sistema deve** navegar diretamente para `/workspace/tarefas`.
3. **Quando** `duplicateWorkspaceTask` for acionada no BFF, **o sistema deve** preservar `assignee_ids`, `crm_lead_id`, `customer_id`, `expires_at`, resolver a fase inicial do Pipe da loja e registrar evento na timeline.
4. **Quando** `bulkUpdateWorkspaceTasks` for acionada no BFF com lista de IDs e ação (`move_phase`, `set_priority`, `toggle_my_day`, `assign`, `archive`), **o sistema deve** validar acesso à loja (`requireTaskStoreAccess`), aplicar apenas em tarefas pertencentes à `store_id` e registrar trilha de auditoria.
5. **Quando** o usuário digitar um título na barra de captura rápida em `/workspace/tarefas` e pressionar `Enter`, **o sistema deve** criar a tarefa via `createWorkspaceTask` respeitando a fase inicial (ou `is_my_day` quando na aba Meu Dia) e atualizar a lista sem abrir modal.
6. **Quando** houver uma ou mais tarefas com `is_timer_running === true`, **o sistema deve** exibir um indicador discreto no cabeçalho da página permitindo abrir a tarefa ou pausar o cronômetro com 1 clique.
7. **Quando** o usuário selecionar uma ou mais linhas na visualização `Lista`, **o sistema deve** exibir barra de ações em lote (Mover Fase, Prioridade, Meu Dia, Arquivar) e permitir exportação CSV das tarefas filtradas.
8. **Onde** houver controles interativos novos na UI de Tarefas, **o sistema deve** respeitar altura mínima de 44px no mobile (`h-11 min-h-11`), tokens semânticos de `styles.css` (zero cores literais, zero colchetes arbitrários) e anel `:focus-visible`.

## 3. Evidências de Aceite

- `vitest` passando 100% em `workspace-navigation-pillars.test.ts`, `helpdesk-and-tasks-specialist.test.ts` e `tasks-pipefy-engine.test.ts`.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs` com 0 violações em `src/routes/workspace.tarefas.tsx` e `src/components/tasks/*`.
