# SPEC-OMNICHANNEL-CRM-INBOX-DEDUPE

## 1. Contexto e Objetivo
Unificar e tornar 100% operacional o submódulo de entrada de leads em `/workspace/crm` (`WhatsAppLeadsInbox`), substituindo a leitura morta da tabela legada `whatsapp_leads` pelo grafo real `leads_crm` + `chat_threads` + `customers_crm`, com ingestão omnichannel (WhatsApp, Instagram, Messenger, Meta/Google Ads, E-mail e Site), deduplicação blindada por telefone canônico e identificadores de canal, correção inline com detecção de colisão e mesclagem assistida com preview comparativo.

## 2. Matriz de Auditoria Forense (Fase 1)
1. **Tabela legada `whatsapp_leads`:** Eliminada 100% das leituras e gravações.
2. **Gaps de Ingestão & Webhooks identificados:**
   - `whatsapp-provider-webhook.server.ts`: só acionava `ingestOmnichannelLead` quando `isNewCreatedThread === true` e ignorava contatos `@lid` sem telefone materializado; threads existentes sem `lead_id` não eram vinculadas.
   - `api.webhooks.messenger.ts`: não verificava supressão (`suppress_lead_capture` / `contact_scope`) antes de chamar `ingestOmnichannelLead`.
   - `crm.functions.ts` (`createLead` e `batchImportLeads`): ainda inseriam diretamente em `leads_crm` sem deduplicação prévia unificada.
3. **Gaps de Schema & Integridade Referencial identificados:**
   - `lead_activities`: coluna canônica no schema é `author_id` (`20260930030000_crm_leads_commercial_enterprise_parity.sql`), mas `claimWhatsAppLead` e `_mergeOmnichannelLeadsCore` enviavam `created_by` com `.then(() => null, () => null)`, falhando silenciosamente.
   - `_mergeOmnichannelLeadsCore`: não atualizava `canonical_phone_key`/`phone_normalized_digits` ao absorver telefone do lead origem, nem propagava `crm_customer_id` para `chat_threads`.
   - `_cleanupTeamAndDuplicateLeadsCore`: consolidava apenas por telefone sem usar `_mergeOmnichannelLeadsCore` (perdendo notas, canais, tags e atividades) e ignorava duplicidades por e-mail/Instagram/Messenger.
4. **Gaps de UI (`whatsapp-leads-inbox.tsx` + `workspace.crm.tsx`):**
   - Modal "Vincular e Mesclar Lead" executava mesclagem com 1 clique sem preview comparativo ("Lead atual vs. Lead destino").
   - Link "CRM" no card enviava `?search=...`, mas `workspace.crm.tsx` não lia `search` da URL para abrir na aba `clientes` filtrada.

## 3. Requisitos em Sintaxe EARS

### EARS-OCRM-01 — Listagem Unificada Omnichannel
- **WHEN** o usuário autenticado da loja acessa a aba de Entrada Omnichannel em `/workspace/crm`, **THE SYSTEM SHALL** consultar `leads_crm` (excluindo registros `archived`, `ignored`, `disqualified` e `ignored_as_non_lead = true`) enriquecidos com o último `chat_thread` vinculado, canal de origem, canais vinculados (`channels_linked`), último trecho de mensagem e contagem de duplicados potenciais (por telefone canônico, e-mail, `instagram_scoped_id`, `instagram_username` e `messenger_psid`).

### EARS-OCRM-02 — Assumir e Qualificar com Persistência Real
- **WHEN** o operador clica em "Assumir" ou "Qualificar" na fila de entrada, **THE SYSTEM SHALL** atualizar `leads_crm` (`status`, `pipeline_stage`, `custom_fields.kanban_stage_key`, `assigned_to`, `owner_id`), sincronizar `chat_threads.assigned_to_profile_id` quando houver thread vinculada, registrar atividade em `lead_activities` usando `author_id` válido e propagar erros reais em caso de falha na atualização principal.

### EARS-OCRM-03 — Deduplicação Cross-Channel na Ingestão
- **WHEN** `ingestOmnichannelLead` recebe um contato de qualquer canal (WhatsApp, Instagram, Messenger, Meta Ads, E-mail, Site ou App Oficial), **THE SYSTEM SHALL** buscar lead aberto existente na mesma loja por `canonical_phone_key` (variantes BR 12/13 dígitos), `email` real, `instagram_scoped_id`, `instagram_username`, `messenger_psid` ou `lid_jid` antes de inserir, mesclando canais e touchpoints no mesmo registro quando encontrado.

### EARS-OCRM-04 — Correção de Contato com Detecção de Colisão e Preview Comparativo
- **WHEN** o operador edita nome, telefone, `@instagram` ou e-mail de um lead na fila e o novo identificador já pertence a outro lead aberto da loja, **THE SYSTEM SHALL** retornar o conflito identificado (`collision_detected`) com os dados comparativos e oferecer mesclagem direta (`mergeOmnichannelLeads`) transferindo `chat_threads`, `lead_activities`, `quotes`, `lead_passengers`, `lead_reminders`, `lead_meetings` e `customers_crm` para o registro soberano.
- **WHEN** o operador abre o modal "Vincular e Mesclar Lead" e seleciona um lead candidato, **THE SYSTEM SHALL** exibir um preview comparativo lado a lado ("Lead atual" vs. "Lead destino") antes de confirmar a mesclagem irreversível.

### EARS-OCRM-05 — Ingestão Real de Instagram, Messenger e WhatsApp (incluindo `@lid` e threads existentes)
- **WHEN** uma mensagem inbound válida (não eco, não grupo e não suprimida por `suppress_lead_capture`/`contact_scope`) chega via webhook de WhatsApp (mesmo em thread já existente sem `lead_id` ou via `@lid`), Instagram (`api.webhooks.instagram.ts`) ou Messenger (`api.webhooks.messenger.ts`), **THE SYSTEM SHALL** acionar `ingestOmnichannelLead` e vincular `lead_id` e `crm_customer_id` na `chat_thread` correspondente.

### EARS-OCRM-06 — Higienização Cross-Channel Completa
- **WHEN** o operador executa `cleanupTeamAndDuplicateLeadsInStore`, **THE SYSTEM SHALL** suprimir contatos internos da loja/equipe e consolidar leads abertos duplicados por telefone canônico, e-mail real, `instagram_scoped_id` ou `messenger_psid` utilizando `_mergeOmnichannelLeadsCore`, preservando histórico, canais e atividades.

### EARS-OCRM-07 — Conformidade Visual, Acessibilidade e Navegação Bidirecional
- **THE SYSTEM SHALL** renderizar a interface sem cores literais, sem classes arbitrárias (`-[...]`), sem truncamento de nomes/títulos (`break-words whitespace-normal`), sem aninhamento de cards (DL-31), com alvos de toque mínimos de `44x44px` (`min-h-11`), `:focus-visible`, `aria-pressed` nos filtros e `aria-label` em ações responsivas com rótulo oculto (`Ignorar`), e sincronizar `?search=`/`?tab=` em `/workspace/crm` ao navegar da Entrada Omnichannel para o CRM.

### EARS-OCRM-08 — Enriquecimento Contínuo de Leads Recorrentes no WhatsApp
- **WHEN** uma mensagem inbound válida (`!message.fromMe`) chega pelo WhatsApp para um contato cujo `autoMatchedLeadId` já existe na `chat_thread`, **THE SYSTEM SHALL** acionar `ingestOmnichannelLead` informando `leadId: autoMatchedLeadId` (respeitando supressão), atualizando `last_contacted_at`, `message`, `lid_jid`, `ctwa_clid` e touchpoints de atribuição sem duplicar o lead.

### EARS-OCRM-09 — Integridade de `customer_id` no E-mail Corporativo e Merge
- **WHEN** `ingestInboundCorporateEmail` vincula uma thread de e-mail corporativo recém-criada (`!matchedCustomer?.id`), **THE SYSTEM SHALL** gravar `emailLead.customerId` (e não `emailLead.leadId`) em `corporate_email_threads.customer_id`.
- **WHEN** `mergeOmnichannelLeadsServer` mescla `sourceLeadId` em `targetLeadId`, **THE SYSTEM SHALL** transferir `corporate_email_threads` tanto para referências legadas por `sourceLeadId` quanto por `sourceLead.customer_id` quando `targetCustomerId` for distinto.

### EARS-OCRM-10 — Zero Falhas Silenciosas em Webhooks e BFF
- **WHEN** ocorrer falha na ingestão de lead ou sincronização de `chat_threads` nos webhooks (`whatsapp-provider-webhook.server.ts`, `api.webhooks.instagram.ts`, `api.webhooks.messenger.ts`), **THE SYSTEM SHALL** registrar `console.warn` estruturado com contexto da loja/thread sem mascarar com `catch {}` vazio.
- **WHEN** `claimWhatsAppLead` é chamado para um `leadId` inexistente na loja, **THE SYSTEM SHALL** lançar erro explícito antes de registrar atividade órfã em `lead_activities`.

### EARS-OCRM-11 — Paridade Completa do Messenger e Sincronização de `crm_customer_id`
- **WHEN** o Meta verifica `GET /api/webhooks/messenger`, **THE SYSTEM SHALL** validar tokens por loja cadastrados em `whatsapp_channel_instances` (`messenger_graph_api` / `facebook_messenger`) além do token global.
- **WHEN** uma mensagem inbound chega no Messenger, **THE SYSTEM SHALL** respeitar barreiras de supressão (`suppress_lead_capture` / `contact_scope`) antes de ingerir o lead e hidratar anexos no storage privado quando possível.
- **WHEN** `ingestOmnichannelLead` retorna `customerId` para uma thread existente de Instagram ou Messenger sem `crm_customer_id`, **THE SYSTEM SHALL** vincular `crm_customer_id` mesmo quando `thread.lead_id` já estiver preenchido.

### EARS-OCRM-12 — Pré-Match Canônico, Retry Seguro, Rebind Integral e UI Sem Shift UTC
- **WHEN** `whatsapp-provider-webhook.server.ts` busca lead aberto antes de criar thread, **THE SYSTEM SHALL** consultar `canonical_phone_key` e `phone_normalized_digits` além de `phone`.
- **WHEN** `ingestOmnichannelLead` executa fallback de update/insert por compatibilidade de schema, **THE SYSTEM SHALL** tratar `23505` em `uq_leads_crm_active_store_phone` e nunca silenciar falhas definitivas de escrita.
- **WHEN** `mergeOmnichannelLeadsServer` mescla leads, **THE SYSTEM SHALL** transferir também `travel_proposals`, `tourism_trips` e `store_app_client_tokens` (quando existentes na loja), além de preservar o maior `estimated_value_cents`.
- **THE SYSTEM SHALL** formatar `follow_up_at` em `whatsapp-leads-inbox.tsx` via `formatIsoDatePtBr` (sem shift UTC-3) e utilizar tokens semânticos de alto contraste (`text-warning-strong`).

## 4. Plano de Refatoração por Camada
1. **Core Modular (`src/services/omnichannel-lead-ingestion.ts`, `src/services/omnichannel-lead-merge.server.ts`):** Propagar erros definitivos de update e tratar `23505` após fallback de insert em `ingestOmnichannelLead`; incluir `travel_proposals`, `tourism_trips` e `store_app_client_tokens` + `estimated_value_cents` no `mergeOmnichannelLeadsServer`.
2. **BFF (`src/services/crm.functions.ts`):** Validar existência do lead em `claimWhatsAppLead` antes de `lead_activities` e logar erro de `chat_threads`; validar erro de `chat_threads` em `listWhatsAppLeads`; usar fallback de conflito em `createLead` quando `canonical_phone_key` colidir.
3. **Webhooks (`src/services/whatsapp-provider-webhook.server.ts`, `src/routes/api.webhooks.instagram.ts`, `src/routes/api.webhooks.messenger.ts`):** Pré-match com `canonical_phone_key` e `phone_normalized_digits` no WhatsApp; `GET` multi-tenant, supressão e hidratação de mídia no Messenger; sync de `crm_customer_id` e logs estruturados sem `catch {}` vazio.
4. **UI (`src/components/workspace/crm/whatsapp-leads-inbox.tsx`):** `aria-label` em `Ignorar`, `aria-pressed` nos filtros, `formatIsoDatePtBr` em `follow_up_at`, `text-warning-strong` e canais no preview comparativo de mesclagem.
5. **Testes (`src/services/__tests__/omnichannel-crm-inbox-dedupe.test.ts`):** Cobrir `claimWhatsAppLead` com lead inexistente, enriquecimento recorrente WhatsApp, colisão `23505`, rebind completo no merge e verificação `GET` multi-tenant do Messenger.


### EARS-OCRM-07 — Zero Bypass de Ingestão Omnichannel
- **WHEN** um lead é criado a partir de E-mail Corporativo (`createLeadFromEmailThread`), Chat (`chat.functions.ts`), Candidatura de Vaga (`jobs.functions.ts`) ou Ferramenta MCP (`mcp-tools-db.server.ts`), **THE SYSTEM SHALL** rotear a criação através de `ingestOmnichannelLead`, garantindo deduplicação por telefone canônico, e-mail real e vinculação automática com `customers_crm`.

### EARS-OCRM-08 — Paridade de Supressão e Eventos em Messenger e E-mail
- **WHEN** uma mensagem inbound chega via Messenger (`api.webhooks.messenger.ts`) para um contato com `suppress_lead_capture = true` ou `contact_scope` interno (`staff`, `supplier`, `ignored`, `internal_team`), **THE SYSTEM SHALL** suprimir a criação de lead; **AND WHEN** um e-mail inbound chega (`corporate-email.functions.ts`), **THE SYSTEM SHALL** ignorar leads arquivados/suprimidos na correspondência prévia por e-mail.

### EARS-OCRM-09 — Preview Comparativo Funcional e Colisão com Variantes BR
- **WHEN** o operador abre o modal "Vincular e Mesclar Lead" em `WhatsAppLeadsInbox`, **THE SYSTEM SHALL** gerenciar `mergeTargetLead` com estado explícito e exibir o comparativo "Lead Atual vs. Lead Destino"; **AND WHEN** edita contato em `updateAndDeduplicateLeadContactServer`, **THE SYSTEM SHALL** detectar colisão considerando variantes BR 12/13 dígitos e atualizar `chat_threads.guest_name` mesmo quando apenas nome, e-mail ou `@instagram` forem alterados.

### EARS-OCRM-10 — Integridade de Schema em Produção
- **THE SYSTEM SHALL** manter todas as consultas BFF alinhadas ao schema real de produção (incluindo migration aditiva para `store_team_members`, `corporate_travel_requests`, `tourism_trips.seller_id`, `travel_proposals.seller_id`, `travel_proposals.web_config`, `tourism_experiences.summary/cover_url` e `store_support_tickets.customer_profile_id`).

### EARS-OCRM-13 — Importação em Lote via Motor Omnichannel, `canonical_phone_key` e Recuperação Rica em `23505`
- **WHEN** `batchImportLeads` importa leads em lote (`crm.functions.ts`), **THE SYSTEM SHALL** rotear cada registro através de `ingestOmnichannelLead` (em vez de `.insert()` direto em `leads_crm`), garantindo deduplicação ativa por `canonical_phone_key`/variantes BR/e-mail e vínculo automático com `customers_crm` sem violar `uq_leads_crm_active_store_phone`.
- **WHEN** `ingestOmnichannelLead` atualiza um lead existente ou recupera o lead vencedor após colisão concorrente `23505` em `uq_leads_crm_active_store_phone`, **THE SYSTEM SHALL** buscar por `canonical_phone_key`, persistir `canonical_phone_key` no `updatePatch` e enriquecer o lead vencedor com `channels_linked`, IDs sociais (`instagram_scoped_id`, `messenger_psid`, `lid_jid`), notas e touchpoints de atribuição.
- **WHEN** `listWhatsAppLeads` falha na consulta ao banco ou `mergeOmnichannelLeadsServer` / `updateAndDeduplicateLeadContactServer` falha ao sincronizar `chat_threads` ou `customers_crm`, **THE SYSTEM SHALL** propagar ou registrar o erro explicitamente (sem `.then(() => null, () => null)` nem retorno silencioso de `[]`) para que a UI exiba `ErrorState` real.

### EARS-OCRM-14 — Propagação Persona/SAC, Paridade Messenger & Zero TDZ
- **WHEN** `getCustomer360Context` (`chat.functions.ts`) ou `mergeOmnichannelLeadsServer` (`omnichannel-lead-merge.server.ts`) executam, **THE SYSTEM SHALL** computar e propagar `personaProfile` (`buyingStage`, `propensityScore`, `signalsUsed`, `nextBestAction`) sem falhas silenciosas (`.then(() => null)` ou `catch {}` vazio).
- **WHEN** `GET /api/webhooks/messenger` valida `hub.verify_token`, **THE SYSTEM SHALL** checar também `whatsapp_channel_instances` (`messenger_graph_api` / `facebook_messenger`) por loja.
- **THE SYSTEM SHALL** inicializar `activeTab` e `search` antes de `useQuery({ enabled: activeTab === "dashboard" })` em `workspace.crm.tsx` (eliminando Temporal Dead Zone).
