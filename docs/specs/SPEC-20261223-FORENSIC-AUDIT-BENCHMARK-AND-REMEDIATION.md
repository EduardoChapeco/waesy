# SPEC-20261223 — Auditoria Forense, Benchmark de Mercado e Remediação End-to-End

**Data:** 2026-12-23
**Status:** Em execução (Ondas P0 e P1); Onda P2 registrada como backlog estruturado
**Decisão associada:** `DEC-690`

## 1. Benchmark Consolidado de Mercado (Pipefy, Trello, Jira, Linear, ClickUp, Asana, monday.com, Notion)

| Capacidade | Referência de Mercado | Estado Atual Waesy | Prioridade |
| :--- | :--- | :--- | :--- |
| Governança e bloqueio por etapa/pessoa (UI + BFF) | Pipefy + Jira | Parcial (faltavam guardas em transições, checklists e bulk) | **P0** |
| Visibilidade / auto-ocultação reversível por etapa/dias | Pipefy + Asana | Helper pronto, não plugado nas rotas | **P0** |
| Detecção bidirecional de proposta enviada (outbound + anti-regressão) | ClickUp Brain + HubSpot | Apenas inbound; faltava outbound e trava anti-regressão | **P0** |
| Multi-responsáveis (`assignee_ids`) em Leads/CRM/Turismo/Comercial | ClickUp + monday.com | Coluna criada no SQL; UI ainda singular em `LeadCard`/`comercial` | **P1** |
| Dossiê de tarefa: capa `full`, ícone sobre capa e banner de bloqueio | Trello + Linear | Pendente em `TaskDetailSheet` | **P1** |
| Contraste WCAG 2.2 AA ao vivo na cor customizada | Trello + W3C | Helper `getContrastInkForHex` pronto; exibir badge no picker | **P1** |
| Multi-View Engine (Swimlanes, Inline Grid, Timeline/Gantt, Workload, Mapa, Galeria, Ciclos) | Asana + ClickUp + Notion + Linear | Kanban/Lista/Calendário existentes; demais views em evolução P2 | **P2** |
| Campos condicionais e permissão por campo (ocultar financeiro) | Pipefy + Jira | Backlog arquitetural | **P2** |
| SLA em horário comercial (expediente/feriados) | Pipefy | Backlog arquitetural | **P2** |
| Automação `SE / E / OU -> ENTÃO` e cards conectados Pai/Filho | Jira Automation + Pipefy | Backlog arquitetural | **P2** |
| AI Triage automático (prioridade, etiqueta, esforço, duplicados) | Linear + ClickUp Brain | Backlog arquitetural | **P2** |

## 2. Requisitos EARS das Ondas P0 e P1

- **REQ-P0-01 (Se):** SE uma tarefa ou lead estiver em etapa com `lock_editing_to_assignees`, `allowed_editor_profile_ids` ou `allowed_editor_roles` restritivos, ENTÃO o BFF DEVE bloquear `moveTaskToPhase`, `updateTaskStatus`, `updateWorkspaceTask`, `deleteWorkspaceTask`, `restoreWorkspaceTask`, `toggleTaskMyDay`, `bulkUpdateWorkspaceTasks`, `toggleChecklistItem`, `addChecklistItem`, `deleteChecklistItem`, `reorderChecklistItems`, `deleteChecklistGroup`, `renameChecklistGroup`, `updateLeadStatus` e `updateLeadDetails` para não autorizados.
- **REQ-P0-02 (Quando):** QUANDO a equipe enviar uma mensagem ou documento outbound (`sendChatMessage` ou `dispatchDocumentViaStoreWhatsApp`) contendo evidência de proposta/orçamento/contrato, o sistema DEVE registrar `proposal_status = "sent"` e `proposal_sent_at` no lead vinculado e avançar `pipeline_stage` somente se `shouldAdvanceStageOnProposalSent(currentStage)` for verdadeiro (zero regressão de estágios avançados, ganhos ou perdidos).
- **REQ-P0-03 (Quando):** QUANDO `shouldHideCardInStage` retornar verdadeiro em `workspace.tarefas.tsx`, `workspace.comercial.tsx`, `workspace.turismo.index.tsx` ou `workspace.crm.tsx`, o quadro DEVE ocultar o card da visão padrão e exibir botão alternador `Mostrar ocultos (N)`.
- **REQ-P1-01 (Quando):** QUANDO o usuário abrir `TaskDetailSheet`, o cabeçalho DEVE renderizar `mode="full"` (cor/gradiente/animação), `iconToken`/`iconImageUrl` sobre a imagem de capa, e banner de bloqueio (`Edição restrita nesta etapa`) com campos de edição desabilitados quando `!editPermission.canEdit`.
- **REQ-P1-02 (Ubíquo):** `TaskItemCard`, `LeadCard` e `UniversalKanbanCard` DEVEM exibir selos `Edição restrita` / `Revisão` e pilha de avatares para múltiplos responsáveis (`assignee_ids` com fallback retroativo para `assigned_to`).
- **REQ-P1-03 (Quando):** QUANDO o usuário informar ou capturar uma cor hex customizada em `TaskCardCoverPicker`, o sistema DEVE indicar ao vivo o contraste recomendado (texto claro vs. escuro) conforme luminosidade WCAG.

## 3. Invariantes
- Zero `!important`, zero hex literal em componentes, grade de 4px, alvos móveis `>= 44px` (`h-11`), `:focus-visible:ring-2`, zero emojis em UI/specs.
- Não aplicar migrações remotas (`db push`) sem confirmação explícita do usuário (`AGENTS.md` B.31).
