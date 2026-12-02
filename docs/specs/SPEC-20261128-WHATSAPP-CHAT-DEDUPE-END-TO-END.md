# SPEC-20261128-WHATSAPP-CHAT-DEDUPE-END-TO-END

## 1. Contexto e Problema Auditado
Em `/workspace/atendimento/chat` (`AtendimentoChatWorkspace`), o mesmo grupo WhatsApp (`Tchurma da excelência`) e conversas equivalentes podiam aparecer duplicados na lista de conversas, com mensagens divididas entre duas threads abertas.

Causas raízes identificadas ponta a ponta:
1. **SQL (`compute_chat_thread_canonical_key`):** usava `coalesce(p_meta->>'group_jid', p_meta->>'whatsapp_jid', p_entity, '')` sem `nullif(btrim(...), '')` (string vazia quebrava o fallback) e retornava `NULL` para grupos legados salvos com dígitos `120363...` sem `@g.us`.
2. **Webhook (`whatsapp-provider-webhook.server.ts`):** restringia lookup de grupo com `.eq("thread_type", "group")` (perdendo grupos legados salvos como `store`), só fazia merge de duplicatas para `!isGroupJid && rawLidJid && message.phone` (nunca mesclava grupos duplicados nem DMs duplicadas por telefone), não gravava `metadata.group_jid` e omitia `group_jid` na recuperação `23505`.
3. **Sync Evolution (`whatsapp-evolution-sync.server.ts`):** não deduplicava payload de `/chat/findChats` por JID canônico, aceitava fallback `chat.id` (CUID não-JID), só fazia merge de duplicatas para `!isGroup` e omitia `canonical_key`/`group_jid` na recuperação `23505`.
4. **Inbox BFF (`listChatThreads` em `chat.functions.ts`):** não filtrava `metadata.merged_into`, não deduplicava threads equivalentes na resposta nem disparava auto-cura (merge persistente) para duplicatas legadas.
5. **Realtime / UI (`chat-thread-realtime.ts` e `AtendimentoChatWorkspace.tsx`):** `patchThreadListOnThreadUpdate` mantinha na lista threads atualizadas para `status = 'archived'` ou `metadata.merged_into`, e o estado não aplicava deduplicação canônica nem redirecionava `activeThreadId` ao ser mesclada.

## 2. Requisitos Normativos (Sintaxe EARS)
1. **THE SYSTEM SHALL** normalizar chaves canônicas de grupos (`@g.us` e dígitos `120363\d{10,}`), DMs (`55` + 9º dígito BR) e `@lid` de forma idêntica em SQL (`compute_chat_thread_canonical_key`) e TypeScript (`src/lib/whatsapp-thread-dedupe.ts`, `src/lib/whatsapp-canonical-phone.ts`).
2. **WHEN** o webhook (`persistInboundMessage`) ou o sync (`runEvolutionDeltaSyncForInstance`) encontrar 2 ou mais threads ativas equivalentes (grupo ou DM), **THE SYSTEM SHALL** eleger uma única thread keeper canônica e mesclar atomicamente todas as órfãs via `mergeDuplicateChatThreadsSafe` (RPC `merge_duplicate_chat_threads` com fallback anti-23505), movendo 100% das mensagens sem perda.
3. **WHEN** `listChatThreads` listar a caixa de entrada, **THE SYSTEM SHALL** excluir qualquer thread com `metadata.merged_into`, consolidar/deduplicar qualquer duplicata residual por chave canônica na resposta e disparar auto-cura persistente das órfãs.
4. **WHEN** um evento Realtime atualizar uma thread para `status = 'archived'` ou definir `metadata.merged_into`, **THE SYSTEM SHALL** removê-la imediatamente da lista ativa e redirecionar `activeThreadId` para `merged_into` caso estivesse aberta.
5. **THE SYSTEM SHALL** fornecer migration SQL idempotente (`20270707000100_chat_threads_group_and_dm_dedupe_hardening.sql`) que corrige `compute_chat_thread_canonical_key`, faz backfill seguro e mescla duplicatas existentes no banco via `merge_duplicate_chat_threads`.

## 3. Escopo de Arquivos Autorizados
- `src/lib/whatsapp-canonical-phone.ts`
- `src/lib/whatsapp-thread-dedupe.ts` (novo SSOT puro)
- `src/services/whatsapp-thread-merge.server.ts` (novo helper de merge seguro)
- `supabase/migrations/20270707000100_chat_threads_group_and_dm_dedupe_hardening.sql` (nova migration idempotente)
- `src/services/whatsapp-provider-webhook.server.ts`
- `src/services/whatsapp-evolution-sync.server.ts`
- `src/services/chat.functions.ts`
- `src/lib/chat-thread-realtime.ts`
- `src/components/atendimento/AtendimentoChatWorkspace.tsx`
- `src/services/__tests__/whatsapp-chat-dedupe-e2e.test.ts` (novo)
- `docs/design/DECISIONS.md`
