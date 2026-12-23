# SPEC-20261223 — Separação Estrita entre Projetos e Tarefas

## 1. Contexto e Problema Raiz
Em 23/12/2026 foi evidenciado em `/workspace/projetos` que:
- A aba `Visão Geral` de `/workspace/projetos` exibia tarefas operacionais avulsas (`project_id = null`), como `Retornar Penha Online (20)`, misturando o módulo de **Projetos** com o módulo de **Tarefas**.
- `listWorkspaceTasks` não possuía filtro de escopo (`project_only` / `standalone`) nem parâmetro `limit`, fazendo `/workspace/projetos` e `/workspace/projetos/$projectId` baixarem todas as tarefas da loja com `as any`.
- `contextual-metrics.functions.ts` (`module === "projetos"`) passava todas as tarefas da loja (incluindo avulsas) para a série temporal de entregas de projetos.
- `workspace_project_members`, `workspace_project_budget_entries` e `workspace_project_messages` não possuíam `FORCE ROW LEVEL SECURITY`, `REVOKE FROM anon`, trigger de consistência `store_id` vs `project_id`, nem FK/índice em `linked_task_id`.
- `workspace_projects.member_ids` e `workspace_project_members` podiam divergir silenciosamente.
- Funções BFF de equipe, orçamento e chat engoliam erros retornando `[]` silenciosamente.
- `workspace.projetos.$projectId.tsx` não permitia criar, vincular ou desvincular tarefas diretamente no projeto.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Isolamento Estrito de Tarefas em Projetos):** WHEN `/workspace/projetos` ou `getContextualModuleMetricsFn({ module: "projetos" })` consultar tarefas, the system SHALL retornar exclusivamente registros com `project_id IS NOT NULL`, jamais exibindo tarefas operacionais avulsas.
- **REQ-02 (Contrato BFF de Escopo):** The system SHALL suportar `scope: "all" | "project_only" | "standalone"` e `limit` em `ListWorkspaceTasksSchema` e aplicar os filtros diretamente na query SQL/PostgREST.
- **REQ-03 (Portfólio de Projetos Real):** WHEN o usuário abrir `/workspace/projetos`, the system SHALL exibir uma visão de portfólio (projetos ativos, entregas vinculadas, entregas atrasadas, saúde dos projetos e próximas entregas de projetos com selo do projeto e link para `/workspace/projetos/$projectId`), sem agir como dashboard de tarefas avulsas.
- **REQ-04 (Fluxo Completo dentro do Hub do Projeto):** WHEN o usuário estiver em `/workspace/projetos/$projectId`, the system SHALL permitir criar tarefa já vinculada ao projeto, vincular tarefa avulsa existente (`linkTaskToProject`) e desvincular tarefa (retornando-a ao módulo de Tarefas sem exclusão).
- **REQ-05 (Sincronia de Membros e Metadados Enterprise):** The system SHALL manter `workspace_projects.member_ids` sincronizado com `workspace_project_members` e expor `project_type`, `visibility` e `budget_cents` na criação, edição e listagem de projetos com métricas agregadas reais do servidor.
- **REQ-06 (Integridade de Banco e RLS):** The system SHALL impor `FORCE ROW LEVEL SECURITY`, `REVOKE ALL FROM anon`, FK de `workspace_project_messages.linked_task_id` para `workspace_tasks(id)` e trigger de consistência garantindo que `project_id` pertença ao mesmo `store_id`.
- **REQ-07 (Sem Erros Silenciosos):** WHEN ocorrer erro em queries de projetos, tarefas, equipe, orçamento ou chat, the system SHALL propagar o erro do BFF e renderizar `ErrorState` acionável na UI.
- **REQ-08 (Filtro de Vínculo em Tarefas):** The system SHALL permitir filtrar `/workspace/tarefas` por `Todas`, `Sem projeto (avulsas)` e `Vinculadas a projeto`.

## 3. Escopo de Arquivos
- **Novos:**
  - `supabase/migrations/20271223010000_workspace_projects_strict_isolation_and_integrity.sql`
  - `src/services/__tests__/projects-tasks-isolation.test.ts`
- **Modificados:**
  - `src/components/tasks/task-types.ts`
  - `src/services/tasks.functions.ts`
  - `src/services/task-projects-and-inbox.functions.ts`
  - `src/services/contextual-metrics.functions.ts`
  - `src/routes/workspace.projetos.index.tsx`
  - `src/routes/workspace.projetos.$projectId.tsx`
  - `src/routes/workspace.tarefas.tsx`
