# SPEC-20261123-TASKS-PIPEFY-DOSSIER-AND-PIPE-ENGINE

## 1. Escopo e Objetivos (Sintaxe EARS)
1. **Quando** o operador abrir `NewTaskModal` ou `TaskDetailSheet`, **o sistema deve** garantir que o botão `Meu Dia` e demais ações de cabeçalho possuam folga direita mínima de `pr-16` e safe-area superior (`pt-safe-modal`), eliminando qualquer sobreposição sobre o botão `<X>` de fechar (`AGENTS.md` B.34) e qualquer `Containeritis` (`DL-31`).
2. **Enquanto** o usuário criar ou editar uma tarefa no Dossiê em 2 colunas, **o sistema deve** permitir:
   - Upload multi-arquivo (arrastar e soltar + seletor) de imagens, PDFs, documentos (`DOCX`/`XLSX`/`CSV`/`TXT`), áudios e vídeos com validação de MIME/tamanho (20MB), progresso por arquivo, isolamento estrito por `store_id` no Supabase Storage (`task-attachments`), prévia inline (`<img>`, `<audio>`, `<video>`), download seguro e remoção imediata com desfazer via toast (`AGENTS.md` B.8).
   - Cadastro de links de referência (`http`/`https`) com domínio, abertura segura (`rel="noopener noreferrer"`), cópia em 1 clique e remoção com desfazer.
   - Checklist de subtarefas marcáveis, reordenáveis (`sort_order`), adição rápida via `Enter` e exibição do progresso (`3/5`) diretamente no card do Kanban e na Planilha.
   - Comentários com suporte a menções (`@membro`), anexo de mídia/link no comentário e timeline automática de auditoria (criação, mudança de fase, alteração de prazo/validade, conclusão).
   - Vínculo a documentos existentes da loja (`contracts`/SignFlow, `briefings`, `travel_proposals`) e botão **"Criar Documento Rápido"** (Nota/SOP, Ata, Briefing, Rascunho de Contrato/Recibo via `WaesyDocumentEditor`) salvo diretamente na tarefa.
   - Gestão de **Data de Entrega com hora** (`due_date`), **Data de Validade/Expiração** (`expires_at`), **SLA por fase** (`No Prazo`, `Vence Hoje`, `Atrasado`, `SLA Excedido`), **Múltiplos Responsáveis** (`assignee_ids`) e **Tags coloridas por token** (zero hex literal `DL-01`).
3. **Quando** um card for movido entre fases do Pipe no Kanban, Lista ou Dossiê, **o sistema deve** validar tanto no servidor (`tasks.functions.ts`) quanto no cliente (`pipe-engine.ts`) o limite WIP (`wip_limit`) e as regras obrigatórias da fase de destino (`phase_rules`: responsável, anexo, checklist 100%, prazo, descrição, comentário), bloqueando transições inválidas com motivo explícito.
4. **Quando** uma transição de fase válida ou conclusão ocorrer, **o sistema deve** executar as automações configuradas (`automations`): registrar trilha de auditoria, notificar responsáveis (interno `notifications` e `whatsapp_outbox` opcional), gerar próxima tarefa recorrente idempotente (`recurrence !== "none"`) e sincronizar status do lead CRM vinculado (`leads_crm`).
5. **Se** um usuário de uma loja tentar ler, criar, mover, comentar ou excluir tarefas/anexos/checklists de outro `store_id`, **o sistema deve** rejeitar com erro de autorização (`assertStoreAccess(identity, STAFF_ROLES, data.store_id)` + RLS multi-tenant por `store_id`).

## 2. Arquivos Autorizados
- `supabase/migrations/20270628000000_tasks_pipefy_dossier_and_pipe_engine.sql`
- `src/lib/tasks/pipe-engine.ts`
- `src/services/storage.functions.ts`
- `src/services/kanban-config.functions.ts`
- `src/services/tasks.functions.ts`
- `src/components/tasks/task-types.ts`
- `src/components/tasks/task-media-and-links.tsx`
- `src/components/tasks/task-documents-panel.tsx`
- `src/components/tasks/task-list-spreadsheet.tsx`
- `src/components/tasks/new-task-modal.tsx`
- `src/components/tasks/task-detail-sheet.tsx`
- `src/components/tasks/task-kanban.tsx`
- `src/components/tasks/task-item-card.tsx`
- `src/components/tasks/task-calendar-view.tsx`
- `src/components/workspace/kanban/kanban-column-customizer-modal.tsx`
- `src/routes/workspace.tarefas.tsx`
- `src/services/tasks-pipefy-engine.test.ts`
- `docs/design/DECISIONS.md`

## 3. Critérios de Aceite (Definition of Done)
- `node scripts/design-lint.mjs --ratchet` com `0` violações novas P0/P1.
- `tsc --noEmit` (`Exit Code 0`).
- Vitest cobrindo casos positivos, negativos, isolamento `store_id`, regras de fase/WIP, upload/MIME, checklist/reordenação, comentários/menções e automações (`Exit Code 0`).
- `npm.cmd run build` (`Exit Code 0`).
