# SPEC-20261123-TASKS-AND-HELPDESK-SPECIALIST-SUITE

## 1. Escopo e Requisitos (Sintaxe EARS)
1. **Quando** o operador abrir o painel de métricas em `/workspace/tarefas`, **o sistema deve** calcular e exibir **Lead Time Médio**, **Atrasos / Taxa no Prazo** e **Produtividade por Membro** a partir dos dados reais da loja.
2. **Quando** uma tarefa vinculada a um chamado (`custom_fields.linked_ticket_id` ou `context_type === 'service'`) for concluída no Pipe de Tarefas (`status = 'done'`), **o sistema deve** registrar automaticamente uma **Nota Interna** (`is_internal = true`) na thread do chamado correspondente informando a conclusão, sem expor conteúdo interno ao cliente.
3. **Quando** um ticket de suporte for criado (via Inbox, Portal Web, WhatsApp ou App Oficial), **o sistema deve** gerar protocolo legível único (`#TK-YYYY-NNNN`), associar categoria/motivo configurável por nicho, registrar canal (`whatsapp`, `official_app`, `web_portal`, `email`, `internal`) e calcular prazos duais de **SLA de 1ª Resposta** e **SLA de Resolução** conforme a prioridade.
4. **Enquanto** o status de um ticket estiver em `"waiting_customer"` (*Aguardando Cliente*) ou pausado manualmente (`sla_paused_at`), **o sistema deve** congelar o relógio de SLA e compensar automaticamente o prazo ao retomar ou quando o cliente responder.
5. **Enquanto** o agente operar `/workspace/suporte`, **o sistema deve** prover uma Inbox Tri-Painel (Esquerda: filas *Meus Tickets*, *Não Atribuídos*, *SLA Crítico*, *Aguardando Cliente*, *Resolvidos* e filtro por canal; Centro: thread híbrida **Responder Cliente** vs **Nota Interna**, upload multi-mídia, **Macros** com `{{cliente}}`/`{{protocolo}}` e **Sugestão de Resposta por IA** baseada em `stores.ai_knowledge_base`; Direita: Dossiê do Cliente com pedidos, viagens, propostas, tarefas e tickets anteriores), preservando acesso ao Kanban SAC e à Planilha Viva CS.
6. **Se** um cliente ou visitante acessar `/chamado/$ticketId`, `/conta/suporte` ou o portal do App Oficial, **o sistema deve** bloquear absolutamente qualquer leitura de mensagens com `is_internal = true`, `is_internal_note = true`, `payload.is_internal`, `payload.is_whisper` ou prefixo `[NOTA INTERNA]` (no banco via RLS e no BFF via `filterPublicSupportMessages`), permitindo envio de mensagens/anexos, acompanhamento em tempo real e pesquisa **CSAT (1–5 estrelas + comentário)** ao resolver/encerrar.
7. **Quando** o operador estiver em uma conversa do WhatsApp (`AtendimentoChatWorkspace.tsx`), **o sistema deve** disponibilizar ação de 1 clique **"Abrir Ticket"** (`createSupportTicketFromChatThread`) mantendo o vínculo `thread_id`, cliente, canal `whatsapp` e resumo da conversa.
8. **Se** um operador de uma loja tentar ler ou modificar tickets, mensagens, dossiês ou macros de outro `store_id`, **o sistema deve** rejeitar com erro de autorização (`assertStoreAccess(identity, STAFF_ROLES, storeId)` + RLS `FORCE ROW LEVEL SECURITY` com `WITH CHECK`).

## 2. Arquivos Autorizados
- `supabase/migrations/20270629000000_helpdesk_specialist_sla_macros_rls.sql`
- `src/lib/support/helpdesk-engine.ts`
- `src/services/storage.functions.ts`
- `src/services/tasks.functions.ts`
- `src/services/support-tickets.functions.ts`
- `src/services/branded-app-portal-actions.functions.ts`
- `src/components/support/HelpdeskTriPaneWorkspace.tsx`
- `src/routes/workspace.tarefas.tsx`
- `src/routes/workspace.suporte.tsx`
- `src/routes/_store.chamado.$ticketId.tsx`
- `src/routes/_store.conta.suporte.tsx`
- `src/components/branded-app/app-client-portal-chat-and-tickets.tsx`
- `src/components/atendimento/AtendimentoChatWorkspace.tsx`
- `src/services/helpdesk-and-tasks-specialist.test.ts`
- `docs/design/DECISIONS.md`

## 3. Critérios de Aceite
- `vitest run src/services/helpdesk-and-tasks-specialist.test.ts src/services/tasks-pipefy-engine.test.ts src/services/wave5-operations-and-ai-core.test.ts` (`Exit Code 0`).
- `node scripts/design-lint.mjs --ratchet` (`0` violações novas P0/P1).
- `node scripts/check-bff-table-contracts.mjs` (`0` tabelas sem declaração local).
- `tsc --noEmit` (8192 MB full + 4096 MB incremental) e `npm.cmd run build` (`Exit Code 0`).
