# SPEC-20261204-HARD-REFRESH-SYSTEM-RESET-E2E

## 1. Contexto e Diagnóstico Forense (Baseline)
Auditoria ponta a ponta no fluxo de reset operacional da conta (`Zona de Perigo — Zerar Dados da Conta`, `executeHardRefresh`, RPC `public.execute_hard_refresh` e reset local de chat `resetStoreChatHistoryLocal`) identificou seis causas raiz que impediam ou corrompiam o reset completo do sistema:

1. **Erro SQL `42703` (`column s.owner_id does not exist`):** `supabase/migrations/20270719000000_update_execute_hard_refresh_full_tenant_wipe.sql` (linhas 99–104) consultava `public.stores.owner_id`, coluna inexistente no schema real de `public.stores`.
2. **Fallback Silencioso de Falso Sucesso no BFF (`AGENTS.md` B.31/B.33):** `executeHardRefresh` (`src/services/store.functions.ts:1061-1124`) capturava qualquer erro da RPC, executava `.delete()` em loop ignorando todos os erros retornados e devolvia `{ success: true, message: "Hard Refresh concluído com sucesso.", stats: { fallback: true } }`.
3. **Bloqueio de Roles Válidos e Ausência de `storeId` Explícito:** `executeHardRefresh` usava `assertStoreAccess(identity, ["owner"])` em vez de `assertOwnerAccess(identity, targetStoreId)`, bloqueando aliases canônicos (`store_owner`, `proprietario`, `admin`) e não aceitando o `storeId` explícito da loja aberta na tela.
4. **Cobertura Operacional Incompleta, Tabelas Fantasmas e Risco de Violação FK (`23503`):**
   - 6 tabelas listadas na RPC não existem (`lead_insights`, `tasks`, `flight_change_cases`, `boarding_card_activities`, `payables`, `payment_transactions`).
   - 7 tabelas existentes eram silenciosamente ignoradas por não possuírem coluna `store_id` (`group_tours`, `boarding_cards`, `boarding_tickets`, `signature_envelopes`, `contract_versions`, `cash_register_entries`, `product_variants`).
   - Mais de 1.350 registros operacionais da loja (ex.: `whatsapp_provider_webhook_events`, `whatsapp_contact_identities`, `whatsapp_groups_directory`, `whatsapp_history_sync_jobs`, `travel_quotes`, `travel_quote_sessions`, `chat_thread_routing_events`, `ad_attribution_touchpoints`, `workspace_tasks`, `corporate_email_*`, `travel_vouchers`, `hot_offers`, `launch_leads`) permaneciam intactos após o wipe.
   - Tabelas filhas com FK `NO ACTION` / `RESTRICT` (`commercial_invoices`, `travel_sales`, `travel_sale_payments`, `travel_commission_allocations`, `payments`, `exchanges`, `gift_cards`, `wms_picking_sessions`, `wms_picking_items`, `rma_items`, `quote_items`, `inventory_adjustments_log`, `group_tour_cash_ledger`, `booking_appointments`) derrubavam a deleção dos registros pais com erro PostgreSQL `23503`.
5. **Fricção de Confirmação na UI e Cache Fantasma Pós-Reset:**
   - O input em `workspace.configuracoes.index.tsx` exigia igualdade exata sem normalização de acento/espaço (`CONFIRMAR EXCLUSAO TOTAL`), mantendo o botão desabilitado quando o usuário digitava `CONFIRMAR EXCLUSÃO TOTAL` em português correto.
   - Após o reset, `handleHardRefresh` (e `handleConfirmResetHistory` em `workspace.atendimento.whatsapp.tsx`) não limpavam `clearAllChatClientCache()` (`sessionStorage` + mapas em memória) nem o cache do TanStack Query (`invalidateWorkspaceRouteCache` / `queryClient.clear()`), fazendo dados antigos reaparecerem imediatamente na interface.
6. **Divisão Multi-Supabase (Primary vs Offload) e Visibilidade na Auditoria:**
   - Tabelas de telemetria roteadas para o banco `OFFLOAD` não eram limpas junto ao reset, e o reset não registrava entrada na tabela `audit_logs` exibida na aba Sistema.

## 2. Requisitos em Sintaxe EARS

- **EARS-HR-01 (Autorização Multi-Tenant Segura):** WHEN um usuário autenticado solicita `executeHardRefresh`, THE SYSTEM SHALL validar `assertOwnerAccess(identity, targetStoreId)` no BFF e confirmar na RPC `public.execute_hard_refresh` que o ator possui vínculo ativo em `workspace_members` com papel de proprietário/admin societário (`owner`, `store_owner`, `proprietario`, `admin`) para o `store_id` alvo ou privilégio `platform_admin`/`master` em `profiles` — sem nunca referenciar colunas inexistentes em `public.stores`.
- **EARS-HR-02 (Normalização da Frase de Confirmação):** WHEN o usuário digita a frase de confirmação na UI ou envia ao BFF/RPC, THE SYSTEM SHALL aceitar variações equivalentes após trim, uppercase e remoção de diacríticos (`CONFIRMAR EXCLUSAO TOTAL` e `CONFIRMAR EXCLUSÃO TOTAL`), rejeitando qualquer outra string com mensagem clara e instrução inline.
- **EARS-HR-03 (Zero Falso-Sucesso / Fail-Loud):** IF a RPC `public.execute_hard_refresh` falhar por qualquer motivo (erro SQL, FK `23503`, permissão ou rede), THEN THE SYSTEM SHALL registrar o erro em `system_error_logs` e propagar a exceção real ao cliente — é expressamente proibido executar fallback silencioso que mascara falhas ou devolve `{ success: true }`.
- **EARS-HR-04 (Limpeza Operacional Completa e Topologicamente Segura contra FKs):** WHEN `public.execute_hard_refresh` executar com sucesso para um `store_id`, THE SYSTEM SHALL deletar em transação atômica e ordem topológica segura (filhos antes dos pais, tratando auto-FKs como `group_tour_cash_ledger.reversal_of_id` e tabelas com `agency_id` ou FK indireta por pai) todos os dados operacionais do tenant nos domínios de CRM/Leads, Atendimento/Chat/WhatsApp/E-mail, Tarefas, Turismo/Cotações/Vendas/Viagens/Vouchers/Grupos/Embarques, Contratos/Assinaturas, Financeiro/Cobranças/Caixa/Fiscal, Pedidos/Orçamentos/PDV/KDS/WMS/Trocas/RMA/Agendamentos e Marketing/Atribuição — preservando `stores`, `profiles`, equipe (`workspace_members` não-`customer`), `whatsapp_channel_instances`, configurações da loja e catálogos globais da plataforma.
- **EARS-HR-05 (Escopos Opcionais Explícitos):** WHERE o operador habilitar `includeCatalog = true`, THE SYSTEM SHALL limpar também o catálogo da loja (`products`, `product_variants`, `categories`, `product_types`, `coupons`, `promotions`, `price_tables`, `stock_movements`, `inventory_adjustments_log`, `channel_listings`, `product_waitlist_entries`, `classifieds`, `hot_offers`, `booking_services`, `booking_resources`). WHERE `includeWhatsappMetadata = true` (padrão `true`), THE SYSTEM SHALL limpar identidades de contatos, diretórios de grupos, outbox, eventos de entrega, jobs de sincronização e eventos de webhook do WhatsApp sem remover as conexões (`whatsapp_channel_instances`).
- **EARS-HR-06 (Limpeza Federada Offload & Trilha de Auditoria):** WHEN a RPC concluir no banco Primary, THE SYSTEM SHALL limpar de forma segura as tabelas operacionais federadas do tenant no Offload (`lead_conversion_telemetry`, `abandoned_carts_log`, `user_form_submissions_log`, `ad_telemetry_events`, `pixel_dispatch_log`, `whatsapp_channel_audit_events`, `chat_access_audit_events`) reportando eventuais avisos parciais com transparência, e gravar registro imutável em `audit_logs` e `system_wipe_logs`.
- **EARS-HR-07 (Purga Completa de Caches no Cliente & Transparência na UI):** WHEN `executeHardRefresh` (ou `resetStoreChatHistoryLocal`) retornar sucesso no navegador, THE SYSTEM SHALL executar `clearAllChatClientCache()`, limpar o cache do TanStack Query (`queryClient.clear()` / `invalidateWorkspaceRouteCache`), recarregar os logs de auditoria, invalidar o roteador e exibir resumo numérico real dos registros removidos por domínio (e alerta inline persistente em caso de erro).
- **EARS-HR-08 (Invariante de Design System & A11y):** ALL novos/alterados controles na aba `Sistema` de `workspace.configuracoes.index.tsx` SHALL manter alvos táteis `h-11 min-h-11`, `:focus-visible:ring-2`, tokens semânticos sem cores literais, zero classes arbitrárias (`DL-02`) e zero novas violações no `design-lint --ratchet`.

## 3. Escopo de Arquivos Autorizados
1. `docs/specs/SPEC-20261204-HARD-REFRESH-SYSTEM-RESET-E2E.md` (nova spec)
2. `supabase/migrations/20270721000000_fix_execute_hard_refresh_complete_tenant_wipe.sql` (nova migration SQL)
3. `src/lib/hard-refresh-utils.ts` (novo helper puro compartilhado: normalização da frase de confirmação e tipos de resposta)
4. `src/services/store.functions.ts` (edição cirúrgica em `executeHardRefresh`)
5. `src/services/chat.functions.ts` (edição cirúrgica em `resetStoreChatHistoryLocal` para validar erros e limpar tabelas auxiliares de thread)
6. `src/routes/workspace.configuracoes.index.tsx` (edição cirúrgica na aba Sistema / Zona de Perigo)
7. `src/routes/workspace.atendimento.whatsapp.tsx` (edição cirúrgica para purgar `clearAllChatClientCache` após reset de histórico)
8. `src/services/__tests__/hard-refresh-system-reset.test.ts` (nova suíte de testes regressivos E2E/contrato)
9. `docs/design/DECISIONS.md` (registro de decisão `DEC-615`)

## 4. Critérios de Aceite e Evidências
- [ ] Testes Vitest reproduzindo falhas da baseline e validando caminhos positivo, negativo, anti-fake, FK ordering e UI (`npx vitest run src/services/__tests__/hard-refresh-system-reset.test.ts`).
- [ ] `npm run typecheck` com Exit Code 0.
- [ ] `npm run build` com Exit Code 0.
- [ ] `node scripts/design-lint.mjs --ratchet` com 0 novas violações P0/P1.
- [ ] Validação sintática/estrutural da migration SQL `20270721000000_fix_execute_hard_refresh_complete_tenant_wipe.sql`.
