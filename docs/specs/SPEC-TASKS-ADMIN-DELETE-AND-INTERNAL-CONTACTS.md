# SPEC-TASKS-ADMIN-DELETE-AND-INTERNAL-CONTACTS

## 1. Contexto
Administradores não conseguiam excluir definitivamente tarefas (apenas arquivar via `status = "archived"`), e contatos internos (`internal_team`, `supplier`, `stakeholder`, `ignored` ou membros da equipe) geravam tarefas automáticas de plantão (`fora-expediente`) poluindo o Kanban e relatórios.

## 2. Requisitos (EARS)
- **WHEN** um administrador ou gerente (`MANAGER_ROLES`) clicar em "Excluir definitivamente" em `TaskDetailSheet` e confirmar, **THE SYSTEM SHALL** remover permanentemente o registro de `workspace_tasks` via `permanentlyDeleteWorkspaceTask`.
- **WHEN** um usuário sem papel gerencial tentar chamar `permanentlyDeleteWorkspaceTask`, **THE SYSTEM SHALL** bloquear a operação via `assertStoreAccess(identity, MANAGER_ROLES, data.store_id)`.
- **WHEN** o usuário selecionar a aba "Arquivadas" em `/workspace/tarefas`, **THE SYSTEM SHALL** listar tarefas arquivadas permitindo restaurar ou excluir definitivamente.
- **WHEN** `ensureOffHoursNextShiftTask` for acionado para uma conversa de contato interno, equipe (`store_team_members`), escopo suprimido (`internal_team`, `stakeholder`, `supplier`, `ignored`) ou quando `auto_off_hours_tasks_enabled === false`, **THE SYSTEM SHALL** ignorar a criação da tarefa.
- **WHEN** um contato for classificado como `internal_team` ou `ignored` via `setWhatsAppContactScope`, **THE SYSTEM SHALL** arquivar tarefas abertas de `off_hours_next_shift` vinculadas à conversa/lead.
- **WHEN** o gestor acessar `/workspace/atendimento/horarios`, **THE SYSTEM SHALL** disponibilizar o interruptor de configuração `auto_off_hours_tasks_enabled` persistido em `support_settings`.

## 3. Arquivos Autorizados
- `src/services/tasks.functions.ts`
- `src/components/tasks/task-detail-sheet.tsx`
- `src/routes/workspace.tarefas.tsx`
- `src/services/attendance-routing-engine.server.ts`
- `src/services/whatsapp-contact-identity.functions.ts`
- `src/services/chat.functions.ts`
- `src/routes/workspace.atendimento.horarios.tsx`
- `src/services/helpdesk-and-tasks-specialist.test.ts`
