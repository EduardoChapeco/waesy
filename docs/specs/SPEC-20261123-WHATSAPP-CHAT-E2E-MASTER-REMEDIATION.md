# SPEC-20261123-WHATSAPP-CHAT-E2E-MASTER-REMEDIATION

**Status:** Aprovada para Execucao End-to-End  
**Data (ISO):** 2026-11-23  
**Modulo:** Ecossistema WhatsApp, Chat Ao Vivo, Sincronizacao/Persistencia, Customer 360 <-> Modulos Master, IA/SDR Multi-Nicho, Canais, Rotas e Governanca  
**Pre-requisitos Normativos:** `AGENTS.md` (B.1-B.51), `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`

---

## 1. Escopo e Invariantes de Seguranca Zero-Trust

Esta especificacao consolida a remediacao estrutural ponta a ponta das 6 ondas identificadas na auditoria forense do subsistema WhatsApp/Chat do Waesy:

1. **Onda 0 — Estancamento P0 (Seguranca Multi-Tenant, Privacidade e Precisao Financeira)**
2. **Onda 1 — Identidade Canonica, Deduplicacao `@lid`/9º Digito, Outbox & Persistencia Incremental**
3. **Onda 2 — Estado Unificado, Realtime Filtrado por Tenant e Estabilidade de UI (`AtendimentoChatWorkspace` & Submodulos)**
4. **Onda 3 — Integracao Real e Bidirecional Customer 360 <-> Modulos Master (Zero Split-Brain)**
5. **Onda 4 — Motor de IA, SDR, Prompts, Multimodal e Especializacao Real Multi-Nicho (21 Nichos SSOT)**
6. **Onda 5 — Canais, Roteamento, Grupos, Campanhas, Rate-Limit, Cron/Worker e RBAC Estrito**

---

## 2. Requisitos Normativos em Sintaxe EARS

### Onda 0 — Seguranca P0 & Integridade Financeira
- **EARS-WC-01 (Isolamento Estrito de Credenciais de Gateway):** WHEN `resolveEvolutionGatewayConfig` busca credenciais de fallback em `whatsapp_channel_instances`, THE SYSTEM SHALL filtrar obrigatoriamente `.eq("store_id", storeId)` e jamais descriptografar segredos de outro tenant.
- **EARS-WC-02 (Zero IDOR em Metricas Operacionais):** WHEN `getWhatsAppOperationsMetrics` e invocado com `storeId`, THE SYSTEM SHALL validar `assertStoreAccess(identity, targetStoreId)` impedindo leitura cruzada entre lojas por owners/admins de outros tenants.
- **EARS-WC-03 (Isolamento por Cliente em Creditos Aereos e Propostas):** WHEN `getCustomer360Context` consulta `air_ticket_credits` ou `send_proposal_png` consulta `travel_proposals`, THE SYSTEM SHALL filtrar estritamente pelo cliente/lead/telefone da conversa ativa, retornando vazio caso nao haja vinculo comprovado.
- **EARS-WC-04 (Precisao Monetaria em Centavos):** WHEN componentes do Customer 360 (`C360ContractsFinanceFormsView`, `C360LeadAndCommerceView`) exibem ou enviam valores armazenados em `*_cents`, THE SYSTEM SHALL usar `formatCents()` (ou dividir por `100` antes de `formatBRL()`), eliminando inflacao de 100x e textos corrompidos por mojibake UTF-8.
- **EARS-WC-05 (Integridade de Colunas CRM & Bloqueio de Disparo Vazio):** WHEN o Chat registra atividades ou muda etapas em `leads_crm`, THE SYSTEM SHALL consultar `estimated_value_cents` (nunca `estimated_budget`) e preencher `chat_threads.lead_id`; WHEN uma campanha WhatsApp aplica filtro de segmento que resulta em `0` contatos elegiveis, THE SYSTEM SHALL abortar com `0` destinatarios (jamais disparar para toda a base) e escalonar `whatsapp_outbox.next_attempt_at` conforme `rate_limit_per_min`.

### Onda 1 — Identidade Canonica, Deduplicacao & Persistencia
- **EARS-WC-06 (Chave Canonica Universal `@lid` + 9º Digito BR + Merge Atomico):** WHEN conversas WhatsApp sao criadas ou atualizadas via webhook, delta sync, staff ou CRM, THE SYSTEM SHALL normalizar telefones BR com 9º digito antes de gerar `phone_hash`/`canonical_key`, atribuir chave `store|lid|<jid>` para `@lid` sem telefone, recuperar colisoes `23505` por `canonical_key`/variantes de telefone e executar `merge_duplicate_chat_threads` sem perda nem falha de unicidade em `chat_messages`.
- **EARS-WC-07 (Preservacao de Midia Outbound e Status de Instancia):** WHEN o webhook reconcilia ecos `fromMe` ou o delta sync inspeciona instancias, THE SYSTEM SHALL preservar `attachments` ja persistidos quando o payload do webhook vier vazio (`[]`), filtrar instancias conectadas por `status = 'connected'` (`is_active = true`), usar cursor exclusivo `.gt("created_at", afterCreatedAt)` (com deduplicacao segura) e atualizar `chat_threads.sync_cursor_at` e `history_bootstrap_done`.
- **EARS-WC-08 (Isolamento de `store_id` em `chat_messages`):** WHEN mensagens sao inseridas em `chat_messages`, THE SYSTEM SHALL popular automaticamente `store_id` a partir de `chat_threads.store_id` via trigger no banco, permitindo filtro nativo `store_id=eq.<uuid>` no Supabase Realtime e deduplicacao isolada por tenant.

### Onda 2 — Realtime, Cache & Estabilidade da UI de Atendimento
- **EARS-WC-09 (Fim dos Storms de Reload e Auto-Scroll Invasivo):** WHILE o operador utiliza `AtendimentoChatWorkspace`, THE SYSTEM SHALL aguardar autenticacao JWT antes de `.subscribe()`, filtrar `chat_messages` por `store_id` no servidor Realtime, ignorar jobs de sync com `0` mudancas, preservar `channel_instance_id` e `statusFilter` em todas as mutacoes, isolar rascunhos/anexos por `threadId`, rolar automaticamente apenas quando o usuario estiver proximo ao fim (ou enviar mensagem propria) e pausar o polling de `WorkspaceQuickChatDock` quando `/workspace/atendimento/chat` estiver ativo.
- **EARS-WC-10 (Completude dos Subpainéis do Hub):** THE SYSTEM SHALL manter a aba SDR hidratada via `listSdrChatSessions`, deduplicar envios otimistas da Intranet por `client_nonce`/texto, posicionar e navegar `QuickRepliesMenu` por teclado, listar/cancelar mensagens agendadas e sincronizar estados locais em `horarios` e `automacoes` sem double-fetch.

### Onda 3 — Customer 360 & Propagacao Bidirecional com Modulos Master
- **EARS-WC-11 (Resolucao Definitiva `profiles.id` vs `customers_crm.id`):** THE SYSTEM SHALL persistir `chat_threads.crm_customer_id` referenciando `customers_crm(id)` separadamente de `chat_threads.customer_id` (`profiles(id)`), garantindo que `deduplicate_and_link_lead_to_customer`, `promoteLeadToCustomer` e `getCustomer360Context` vinculem e consultem ambos os identificadores sem violacao de FK e sem que `customer_profile_override` mascare edicoes posteriores feitas no Master CRM.
- **EARS-WC-12 (Propagacao com Modulos Master):** THE SYSTEM SHALL sincronizar tags entre `chat_threads`, `leads_crm` e `customers_crm`, preservar `internal_notes` em transferencias (anexando historico sem sobrescrever), consultar faturas/tarefas/cotacoes (`quotes` + `travel_proposals`) filtradas diretamente pelo cliente no banco, corrigir `CopilotSondagemChecklistCard` (`threadContext.metadata`) e manter status sincronizado em tickets de suporte.

### Onda 4 — Motor de IA, SDR, Prompts & Experiencia Multi-Nicho Real
- **EARS-WC-13 (Integridade do Pipeline de Prompt, Skills, Voz e Multimodal):** WHEN o runtime de IA processa mensagens inbound no WhatsApp, THE SYSTEM SHALL injetar o contexto rico do orquestrador (skill, dossie 3 camadas, resumo, RAG, atribuicao, sondagem e resultados de ferramentas) explicitamente no prompt do Copilot (jamais descarta-lo via `transcriptStr || queryText`), validar `enabled_agents` contra slugs de skills e agentes resolvidos, sintetizar e enviar nota de voz quando `voice_replies_enabled = true`, encaminhar anexos multimodais (transcricao/visao) ao orquestrador e impor precedencia mutua exclusiva entre Opt-Out, Fluxos Visuais, Horario de Ausencia e IA Autonoma.
- **EARS-WC-14 (Neutralidade e Especializacao para os 21 Nichos SSOT):** THE SYSTEM SHALL resolver o nicho canonico a partir de `stores.primary_niche_id` (com fallback `"generic"`, jamais `"turismo"`), adaptar `sdr-known-facts`, o dossie estruturado de memoria L1, as ferramentas do orquestrador (estoque, PIX, status de pedido, agendamento, catalogo/cardapio, imoveis/veiculos e turismo lazer/corporativo sem strings hardcoded de tenant) e os blocos visuais do Customer 360 conforme o nicho real da loja.

### Onda 5 — Canais, Grupos, Campanhas, Cron/Worker & Governanca RBAC
- **EARS-WC-15 (Governanca Operacional, Grupos, RBAC e Worker Health):** THE SYSTEM SHALL alinhar colunas de `whatsapp_groups_directory` (`member_count`, `subject`, `onConflict: "store_id,instance_id,group_jid"`), respeitar `whatsapp_contact_identities.consent_status = 'opted_out'` em campanhas/CSV/outbox, lancar campanhas `scheduled` vencidas no worker/cron, reportar status `"degraded"` quando houver fila pendente sem worker recente, remover bypass hardcoded de tenant em group ingest e impor `can_transfer` / `can_close` nas mutacoes de atendimento.

---

## 3. Criterios de Aceite e Verificacao Mecanica

1. `npm run typecheck` (`tsc --noEmit`) com `0` erros (Exit Code `0`).
2. Suite de testes automatizados (`vitest run`) cobrindo seguranca P0, deduplicacao `@lid`/9º digito, Customer 360 <-> Master CRM, pipeline IA/SDR multi-nicho e campanhas/governanca com `100%` de aprovacao.
3. `node scripts/design-lint.mjs --ratchet` com `0` regressoes (Exit Code `0`).
4. `npm run build` gerando bundle client e worker de producao com Exit Code `0`.
5. Registro formal de decisao arquitetural em `docs/design/DECISIONS.md`.
