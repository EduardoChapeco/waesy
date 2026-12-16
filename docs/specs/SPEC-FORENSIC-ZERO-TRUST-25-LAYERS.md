# SPEC-FORENSIC-ZERO-TRUST-25-LAYERS

- **Status:** Implementado (FASE 2 — Ondas 1 a 8)
- **Decisão:** DEC-661
- **Data:** 2026-12-15
- **Escopo:** Segurança Multi-Tenant Zero-Trust SQL/RPC/RLS, BFFs de Turismo/Pedidos/Carrinho/CRM/Financeiro, Padronização Monetária `parseReaisToCents`, Observabilidade e Skill Canônica.

## Requisitos (Sintaxe EARS)
1. **WHEN** um usuário autenticado tentar invocar diretamente via PostgREST qualquer uma das 19 RPCs `SECURITY DEFINER` de backend (`settle_order_payout_atomic`, `transition_order_status_atomic`, `confirm_order_and_deduct_stock`, `apply_travel_ocr_to_draft`, etc.), **THE SYSTEM SHALL** recusar a execução com `permission denied` (`REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role`).
2. **WHEN** um usuário autenticado tentar inserir registros diretamente em `system_audit_logs` ou `forensic_audit_events` via Data API, **THE SYSTEM SHALL** bloquear a inserção via RLS (escrita exclusiva via `service_role` no BFF).
3. **WHEN** um colaborador da Loja A invocar Server Functions de `travel-vouchers`, `travel-visas`, `travel-suppliers` ou `tourism-incidents` passando `store_id` da Loja B, **THE SYSTEM SHALL** rejeitar a requisição via `assertStoreAccess(identity, ..., storeId)`.
4. **WHEN** um usuário digitar valores monetários em formato brasileiro com separador de milhar (ex.: `"1.500,00"`) em formulários de RH, Folha, Financeiro, Turismo, Pedidos, Fretes, Delivery ou OS, **THE SYSTEM SHALL** converter exclusivamente via `parseReaisToCents` (`150000` centavos), eliminando o erro de fator 1000x.
5. **WHEN** `cancel_order` RPC falhar durante `cancelCustomerOrder`, **THE SYSTEM SHALL** propagar erro explícito sem marcar `orders.status = 'cancelled'` diretamente, prevenindo split-brain de estoque e comissões.
6. **WHEN** `getOrderTimelineEvents`, `validateDeliveryPin` ou `triggerAbandonedCartsEngine` forem invocados sem autenticação/permissão adequada (ou excedendo 5 tentativas de PIN por pedido), **THE SYSTEM SHALL** rejeitar a chamada com erro explícito.

## Critérios de Aceite & Evidências
- Migration `20270821000000_forensic_zero_trust_rpc_audit_views_hardening.sql` criada e validada por teste estático.
- Suíte `src/services/__tests__/forensic-zero-trust-wave2.test.ts` 100% PASS.
- `check-bff-table-contracts.mjs` = 0 tabelas órfãs.
- `design-lint.mjs --ratchet` = 0 violações P0/P1.
- `npm run typecheck` e `npm run build` com Exit Code 0.
