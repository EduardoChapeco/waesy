# SPEC-MODULO1-CRM-WHATSAPP-E2E — Hardening Zero-Trust, Propagação Omnichannel e Integridade CRM

## 1. Escopo
Fechamento end-to-end das 9 camadas auditadas no Módulo 1 (CRM Omnichannel, Clientes 360° e Atendimento WhatsApp/Instagram/Messenger), cobrindo achados `M1-01` a `M1-25` de `AUDITORIA_MODULO_1_CRM_WHATSAPP_FASE1.md`.

## 2. Requisitos EARS
- **REQ-M1-01 (RPC & RLS):** Quando `persist_lead_move` for executada, a função DEVE exigir `_store_id IS NOT NULL`, aceitar apenas `service_role` ou staff autorizado da loja, e persistir a ordenação de `_reordered_ids`.
- **REQ-M1-02 (Zero-Trust / Anti-IDOR):** Nenhuma Server Function de CRM, Chat ou Rotas B2B DEVE permitir leitura ou mutação cross-tenant ou escrita irrestrita em `public.profiles`; `resolvePublicLeadRecord` DEVE aceitar exclusivamente `magic_token` opaco; `updateCustomerCrm` DEVE usar `UPDATE` escopado por `store_id` (proibido `upsert` por PK).
- **REQ-M1-03 (Propagação Omnichannel):** Quando uma mensagem chegar via WhatsApp Cloud API (`api.webhooks.whatsapp.ts`), o sistema DEVE ingerir lead via `ingestOmnichannelLead` e vincular `chat_threads.lead_id`; quando um operador responder em thread `context_type === "messenger"`, `_sendChatMessage` DEVE enfileirar no outbox outbound; `updateLeadDetails` DEVE preservar `custom_fields` via merge profundo; `promoteLeadToCustomer` DEVE propagar `customer_id` para `customer_documents`, `contracts`, `travel_proposals`, `quotes` e `tourism_trips`; `mergeOmnichannelLeadsServer` DEVE transferir `customer_documents` e `commercial_invoices`.
- **REQ-M1-04 (Integridade Monetária, Datas & UI):** O valor de lead em `workspace.crm.tsx:729` DEVE usar `formatMoney(estimated_value_cents)` sem divisão duplicada por 100; `workspace.crm.tsx` DEVE sincronizar `routeSearch.tab`/`search`; `getCustomer360` DEVE retornar `profile.store_id`, `crm.id`, endereços reais e LTV unificado (pedidos + turismo); `Customer360PrintableDossier` DEVE imprimir `totalLtvCents`, `totalOrdersCount` e `t.timestamp`; `field-routes-view.tsx` DEVE renderizar o mapa com altura explícita (`h-96 lg:h-116`).

## 3. Gates de Aceite
- `node scripts/check-bff-table-contracts.mjs` (0 órfãs)
- `npx vitest run src/services/__tests__/omnichannel-crm-inbox-dedupe.test.ts src/services/crm.functions.test.ts` (100% PASS)
- `node scripts/design-lint.mjs --ratchet` (0 violações)
- Registro em `docs/design/DECISIONS.md`.
