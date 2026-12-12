# SPEC-20261129 — Integridade Total de Kanbans, Deduplicação CRM ↔ WhatsApp e Supressão Comercial Zero-Trust

- **Data:** 2026-11-29
- **Decisão:** DEC-595
- **Escopo:** Todos os Kanbans (`workspace.turismo.index.tsx`, `workspace.comercial.tsx`, `workspace.crm.tsx`, `FullViewportKanban`, `NicheKanbanBoard`, `workspace.turismo.cotacoes.tsx`, `workspace.turismo.embarques.tsx`, `workspace.orcamentos.index.tsx`, `workspace.suporte.tsx`, `workspace.pedidos.trocas.tsx`, `evento-kanban.tsx`, `editorial-kanban-board.tsx`), camada de taxonomia/persistência CRM (`kanban-niche-taxonomy.ts`, `crm.functions.ts`, `travel-proposal.functions.ts`, `match-engine.functions.ts`, `multi-domain-payment-settlement.service.ts`, `whatsapp-ai-orchestrator.server.ts`), captura/supressão/deduplicação WhatsApp ↔ CRM (`whatsapp-contact-suppression.server.ts`, `whatsapp-provider-webhook.server.ts`, `api.webhooks.whatsapp.ts`, `omnichannel-lead-ingestion.ts`, `omnichannel-attribution.server.ts`, `whatsapp-evolution-sync.server.ts`, `whatsapp-contact-identity.functions.ts`, `chat.functions.ts`), UI de cards/dossiê/ignorados (`LeadCard.tsx`, `universal-kanban-card.tsx`, `TourismPipeCardDossier.tsx`, `customer-360-sidebar.tsx`, `kanban-stage-navigator.tsx`, `ignored-commercial-contacts-drawer.tsx`) e migration SQL `20270711000000_kanban_stage_persistence_and_lead_dedupe_suppression.sql`.

---

## Requisitos EARS

### 1. Integridade de Movimentação e Visibilidade em Todos os Kanbans
- **EARS-KB-01:** Quando um lead ou oportunidade for movido para qualquer estágio (incluindo `Proposta Enviada`, `Viagem Confirmada` / `won`, `Perdido` / `lost` ou colunas customizadas), `persistLeadMove` DEVE persistir atomicamente `status`, `pipeline_stage` e `custom_fields.kanban_stage_key`, impedindo snapback após `refetchLeads` mesmo frente a RPC legada.
- **EARS-KB-02:** Enquanto um lead ativo existir na loja, o agrupamento `partitionLeadsIntoKanbanColumns` NUNCA DEVE ocultá-lo silenciosamente: todo lead ativo pertence a exatamente 1 coluna visível (ou à coluna defensiva `Outros / Coluna Oculta` quando sua coluna estiver oculta), satisfazendo `sum(colunas) === activeLeads.length`.
- **EARS-KB-03:** Em todo Kanban com trilho horizontal (desktop e mobile), o sistema DEVE renderizar: (a) barra de navegação de etapas com contadores clicáveis (`scrollIntoView`), (b) controles direcionais `‹ ›` de rolagem (`h-11 w-11` / `:focus-visible:ring-2`) quando houver overflow, e (c) scrollbar horizontal discreta baseada em tokens (`.waesy-kanban-scroll`).
- **EARS-KB-04:** Nenhuma Server Function ou worker DEVE gravar ou selecionar coluna top-level inexistente `leads_crm.kanban_stage_key`; toda referência DEVE usar `custom_fields.kanban_stage_key` + `pipeline_stage` + `status`.
- **EARS-KB-05:** Em `resolveStoreStageContract` e `resolveKanbanNicheId`, a resolução de estágio DEVE isolar o `module` solicitante e respeitar `stores.primary_niche_id`, evitando mistura entre `commercial_crm` e `turismo`.
- **EARS-KB-06:** `onStagesUpdated` em `workspace.turismo.index.tsx` e `workspace.comercial.tsx` DEVE preservar `purpose` e converter cores de coluna via classes canônicas de token (nunca `var(--...)` em `className`).

### 2. Supressão Comercial, Bloqueio Automático de Equipe/Loja e Ação 1-Clique "Ignorar no Funil"
- **EARS-SUP-01:** Quando uma mensagem WhatsApp chegar ou for sincronizada cujo telefone pertença à própria loja (`stores.phone`, `stores.settings.whatsapp`, `whatsapp_channel_instances.display_phone_number`, dono da loja), a membros ativos da equipe (`workspace_members` staff + `profiles.phone` + instâncias atribuídas), a contatos suprimidos em `whatsapp_contact_identities` (por `id`, `phone_e164` ou `phone_hash` em variantes BR 12/13 dígitos) ou a `stores.settings.commercial_ignored_phones`, `resolveContactCaptureSuppression` DEVE retornar `suppressed: true` e bloquear a criação de `leads_crm`, `whatsapp_lead_conversions` e disparo Meta CAPI.
- **EARS-SUP-02:** Em `whatsapp-provider-webhook.server.ts`, mensagens inbound (`fromMe: false`) NUNCA DEVEM usar `body.sender` (JID da própria instância Evolution) como telefone do cliente.
- **EARS-SUP-03:** `ingestOmnichannelLead` DEVE validar `resolveContactCaptureSuppression` por padrão antes de inserir/atualizar `leads_crm` (salvo restauração/criação manual explícita).
- **EARS-SUP-04:** Nos cards de Kanban (`LeadCard`, `UniversalKanbanCard`, `NicheKanbanBoard`), no dossiê (`TourismPipeCardDossier`) e no chat (`Customer360Sidebar`), o usuário DEVE poder acionar **"Ignorar no Funil (Não é Lead)"** (ou classificar como `Equipe Interna`, `Fornecedor`, `Sócio`) em 1 clique, sem modal destrutivo, com toast imediato contendo `"Desfazer"`:
  - Arquiva o lead com `status = "archived"`, `pipeline_stage = "archived"` e `custom_fields.kanban_stage_key = "archived"` + `ignored_as_non_lead = true`.
  - Mantém intacto 100% do histórico de mensagens no WhatsApp.
  - Persiste a supressão permanente em `whatsapp_contact_identities`, `chat_threads.metadata` e `stores.settings.commercial_ignored_phones`.
- **EARS-SUP-05:** `listLeads` DEVE excluir leads `archived`/`ignored`/`disqualified` por padrão, e um drawer dedicado **"Ignorados (N)"** DEVE listar contatos ignorados, exibir telefones protegidos da equipe/loja, permitir **"Restaurar no Funil"** em 1 clique (revertendo `suppress_lead_capture: false`) e oferecer **"Higienizar Equipe e Duplicados"**.

### 3. Deduplicação Estrita WhatsApp ↔ CRM (`leads_crm`)
- **EARS-DED-01:** Todo criador/atualizador de lead via WhatsApp/CRM DEVE normalizar telefones BR pela SSOT canônica (`canonicalizeWhatsAppPhoneE164` / `canonicalize_crm_phone_br` — DDI `55` + 9º dígito).
- **EARS-DED-02:** O banco `leads_crm` DEVE possuir `canonical_phone_key` preenchido via trigger e índice único parcial `uq_leads_crm_active_store_phone` para leads abertos, impedindo duplicação sob concorrência (`23505` recuperado atomicamente por `ingestOmnichannelLead`).
- **EARS-DED-03:** Atualizações de atribuição em `whatsapp_contact_identities.metadata` DEVEM fazer merge preservando `contact_scope`, `suppress_lead_capture` e `internal_role_label`.

---

## Evidências de Aceite Obrigatórias
1. Testes Vitest E2E cobrindo: (a) movimentação para `Viagem Confirmada` / `Proposta Enviada` sem snapback nem desaparecimento (`partitionLeadsIntoKanbanColumns` + `persistLeadMove`); (b) bloqueio de número da própria loja (`Excelência Tur`), equipe e contatos ignorados em `resolveContactCaptureSuppression` e `ingestOmnichannelLead`; (c) fluxo completo `ignoreLeadInCommercialFunnel` → oculto em `listLeads` → bloqueia nova captura WhatsApp → `restoreIgnoredLeadToFunnel` reativa; (d) `cleanupTeamAndDuplicateLeadsInStore` e deduplicação de variantes BR 12/13 dígitos.
2. `node scripts/design-lint.mjs --ratchet` (0 violações).
3. `tsc --noEmit` (0 erros) e `npm.cmd run build` + `preflight-release.mjs` (`< 24,5 MB`).
