# SPEC-20261221-KANBAN-PROJECTS-SUPERCARDS-AND-INBOX

## 1. Escopo e Objetivo
Unificar, corrigir e evoluir o ecossistema de Kanbans, Tarefas, Gestão de Projetos e Inbox Contextualizado (E-mail IA + Formulários + Captura Rápida) na plataforma Waesy, mantendo retrocompatibilidade integral, conformidade estrita com `AGENTS.md` (B.1–B.36) e `docs/design/DESIGN.md`, zero duplicação de módulos e zero quebra em fluxos existentes.

## 2. Requisitos em Sintaxe EARS
- **R1 (Capa e Cor de Card):** WHEN o operador selecionar uma capa (cor por token semântico ou imagem/anexo) e modo de exibição (`header` ou `full`) em um card de tarefa ou kanban, THE SYSTEM SHALL persistir `card_cover` no registro e renderizar a capa com `aspect-video` fixo (CLS < 0.05) e contraste WCAG 2.2 AA (>= 4.5:1), sem uso de cores hexadecimais literais.
- **R2 (Catálogo de Etiquetas / Labels):** WHEN o operador criar, editar ou atribuir etiquetas nomeadas da loja (`workspace_task_labels`), THE SYSTEM SHALL exibir pills coloridas por token semântico na face do card e no dossiê, com suporte opcional a padrão visual acessível e filtro direto no quadro.
- **R3 (Super Card & Dossiê Estilo Trello):** WHEN o operador abrir o dossiê de um card (`TaskDetailSheet`), THE SYSTEM SHALL disponibilizar: barra de metadados inline (Membros, Etiquetas, Data de Início/Entrega com checkbox de conclusão e selo de status), painel lateral estruturado ("Sugerido: Entrar", "Adicionar ao Card: Membros, Etiquetas, Checklist, Datas, Anexo, Localização, Capa", "Integrações Waesy", "Ações"), checklists múltiplos nomeados com toggle "Ocultar concluídos" e controle de Observadores (`watcher_ids`).
- **R4 (Gestão de Projetos Multi-Nicho estilo Taskapp):** WHEN o operador criar ou selecionar um projeto em `/workspace/tarefas`, THE SYSTEM SHALL filtrar tarefas por `project_id`, exibir sidebar colapsável de projetos com contadores, cabeçalho do projeto (título, descrição, membros, datas) e visões integradas (`Detalhes`, `Tarefas [Kanban + Lista Agrupada por Fase + Planilha]`, `Timeline/Calendário`, `Membros`), preservando tarefas legadas sem projeto (`project_id IS NULL`).
- **R5 (Inbox Contextualizado Omnichannel):** WHEN existirem e-mails corporativos triados por IA (`corporate_email_threads`), respostas de formulários (`lead_form_submissions`) ou capturas rápidas pendentes, THE SYSTEM SHALL apresentá-los no painel lateral retrátil `Inbox` de `/workspace/tarefas`, permitindo conversão em 1 clique ou drag-and-drop direto para qualquer coluna do Kanban ou dia/horário do Calendário Semanal, com deduplicação idempotente (`source_email_thread_id` / `source_form_submission_id`).
- **R6 (Correção e Unificação dos Kanbans):** WHERE existirem mocks sintéticos (`widgets/TaskDetailSheet.tsx`), classes de cor Tailwind fora de token (`UniversalKanbanCard`, `NicheKanbanBoard`, `PayrollKanbanBoard`) ou boards sem drag-and-drop/padronização (`EventoKanban`, `AdminB2bOnboardingKanbanPanel`, `EditorialKanbanBoard`, `PayrollKanbanBoard`, `Suporte`, `Trocas`, `Advocacia`), THE SYSTEM SHALL corrigir na raiz e padronizar sobre `FullViewportKanban` sem alterar regras de negócio existentes.

## 3. Invariantes de Segurança, Dados e Design
- RLS multi-tenant obrigatório (`ENABLE` + `FORCE ROW LEVEL SECURITY` + `WITH CHECK`) por `store_id` em `workspace_projects` e `workspace_task_labels`.
- Fallback defensivo no BFF caso colunas/tabelas novas ainda não tenham sido aplicadas em banco remoto.
- Zero `!important`, zero cores literais hex/rgb, zero classes arbitrárias Tailwind, alvos táteis mobile >= 44x44px (`h-11 min-h-11`), foco teclado `:focus-visible:ring-2`.

## 4. Critérios de Aceite e Evidência
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com 0 violações P0/P1.
- Suite de testes unitários cobrindo engine de capa/cor, labels, checklist agrupado, projetos e deduplicação de Inbox.
