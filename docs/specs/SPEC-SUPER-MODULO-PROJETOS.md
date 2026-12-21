# SPEC — Super Módulo de Gestão de Projetos (Básico → Enterprise / Jira-Grade)

## 1. Diagnóstico do Estado Atual
- `workspace.projetos.index.tsx` usava cabeçalho próprio fora do padrão (`WorkspaceCanonicalToolbar`), `max-w-7xl mx-auto`, e dois botões primários azuis concorrentes (`Novo Projeto` + `Criar Projeto`).
- Não havia painel resumo (**Visão Geral**) com **Próximas Tarefas**, **Entregas em Atraso** e **Atalhos Rápidos**.
- `workspace_projects` suporta `member_ids` e vínculos com CRM/Viagens/Copilot/Estúdio, mas ainda não possuía: tipo/metodologia (`internal`, `kanban`, `scrum`, `tickets`, `campaign`, `client_delivery`), papéis granulares por membro, orçamento (investimento/gasto/receita) e chat interno do projeto.

## 2. Arquitetura em 2 Níveis (Simples para Internos, Completo para Avançados)
1. **Nível Básico (Atividades & Projetos Internos)**
   - Nome, descrição, prazo, status (`active`, `paused`, `completed`, `archived`), tarefas vinculadas e progresso automático.
2. **Nível Avançado (Enterprise / Jira / Linear)**
   - **Tipos de Projeto**: `internal` (Interno), `kanban` (Kanban / Contínuo), `scrum` (Sprints), `tickets` (Suporte / SLA), `campaign` (Campanha / Marketing), `client_delivery` (Entrega para Cliente).
   - **Equipe & Permissões**: `workspace_project_members` com papéis `owner`, `manager`, `member`, `viewer` e visibilidade `store` vs `private`.
   - **Orçamento Real (Budget)**: `workspace_project_budget_entries` (`investment`, `expense`, `revenue`) em centavos inteiros, permitindo saldo previsto vs realizado sem misturar com o caixa geral até liquidação.
   - **Chat Interno do Projeto**: `workspace_project_messages` com `linked_task_id` para converter qualquer mensagem diretamente em tarefa ou ticket.
   - **Integrações Nativas**: vínculo com `customers_crm`, `leads_crm`, `travel_projects`, `copilot_projects`, `studio_projects` e atalho para **Automações** (`/workspace/automacoes?contexto=crm`).

## 3. Requisitos EARS
- **WHEN** o usuário abre `/workspace/projetos`, **THE SYSTEM SHALL** renderizar o `<WorkspaceCanonicalToolbar>` com apenas uma ação primária (`Novo Projeto`) e aba inicial **Visão Geral** exibindo KPIs, Próximas Tarefas reais e Atalhos Rápidos.
- **WHEN** uma loja cria ou gerencia orçamento/chat/membros via tabelas novas, **THE SYSTEM SHALL** aplicar isolamento multi-tenant estrito por `store_id` via RLS (`workspace_members` + `is_platform_admin()`).
