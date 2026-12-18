# SPEC-20261218-COMMISSIONS-E2E-REMEDIATION

- **Data:** 2026-12-18
- **Status:** Aprovada pelo usuário (execução autorizada E2E)
- **Domínio:** Ecossistema End-to-End de Comissões (Regras SSOT, Produtores Transacionais, Ledgers, Ciclo Reverso, Financeiro, Afiliados, Turismo, Mobilidade B.23, Segurança Zero-Trust e Anti-Fake)

## 1. Requisitos Normativos (Sintaxe EARS)

- **[EARS-1] Derivação Exclusiva de Políticas SSOT:** `ALWAYS` todo cálculo de comissão (Comércio, PDV, Agenda/Serviços, OS, Faturas Comerciais, Afiliados e Turismo) SHALL consultar `store_commercial_policies` e as tabelas de regras do tenant, proibindo percentuais fallback hardcoded (`5%`, `8%`, `10%`, `20%`, `30%`, `60%`) quando nenhuma regra estiver configurada ou quando `commissions_enabled = false`.
- **[EARS-2] Zero Dados Sintéticos ou Fallbacks Falsos:** `WHILE` não houver comissões reais ou créditos persistidos no banco, o sistema SHALL retornar lista vazia (`[]`) e totais zerados (`0`), proibindo minting sintético de tokens (`50000`), arrays mock ou decomposições fabricadas (ex.: `85%/5%/10%` em mobilidade).
- **[EARS-3] Propagação Transacional Idempotente:** `WHEN` um pedido (`orders`), comanda/PDV (`closePdvComanda`, `processPosMultiPayment`), agendamento (`booking_appointments` -> `completed`), ordem de serviço (`service_orders` -> `completed`/`delivered`), fatura comercial (`commercial_invoices` -> `paid`) ou venda com afiliado (`waesy_affiliate_id`) for confirmado/liquidado, o sistema SHALL calcular em integer cents (`@/lib/money`) e registrar a comissão de forma idempotente (`UNIQUE (store_id, idempotency_key)`).
- **[EARS-4] Ciclo Reverso e Clawback Atômico:** `WHEN` uma transação elegível sofrer cancelamento, estorno, devolução ou no-show, o sistema SHALL reverter comissões `pending`/`available` para `reversed` e gerar lançamento compensatório negativo idempotente para comissões já `paid`, além de abater `affiliate_commission_ledger` e `merchant_affiliate_invoices`.
- **[EARS-5] Integridade de `public.cancel_order()`:** `WHEN` `cancel_order(p_order_id, p_reason)` for executada, a RPC SHALL referenciar exclusivamente colunas reais de `public.commissions` (`employee_id`, `commission_amount_cents`, `commission_base_cents`, `commission_rate_percent`, `status = 'reversed'`) e reverter também `affiliate_commission_ledger` sem erro SQL.
- **[EARS-6] Isolamento Multi-Tenant e Zero-Trust:** `ALWAYS` `calculate_travel_sale_commissions`, `settle_travel_commission` e `cancel_order` SHALL restringir `EXECUTE` exclusivamente a `service_role`; `listPackageCommissions` e `listEventTicketAffiliates` SHALL validar `getServerIdentity()` e `assertStoreAccess`; RLS de `event_ticket_affiliates`, `service_package_commissions` e `travel_commission_rules` SHALL impedir acesso/mutação cross-tenant; taxas de vendedor SHALL ser escopadas ao tenant via `workspace_members.store_commission_rate`.
- **[EARS-7] Concorrência e Reconciliação de Repasses:** `WHEN` uma liquidação de comissão (`payCommission`, `payAffiliateCommission`, `adminProcessPayoutRequest`) for acionada concorrentemente, o sistema SHALL aplicar guarda otimista de status na escrita, lançar despesa real em `financial_transactions` verificando erro e reconciliar `affiliate_partners` a partir do ledger SSOT.
- **[EARS-8] Integridade do Contrato Civil (`_store.conta.comissoes`):** `ALWAYS` `getMyCommissionProfile` SHALL retornar os campos reais reconciliados do afiliado (`handle`, `commissionRate`, `total_commission_cents`, `paid_commission_cents`, `pendingCents`, `paidCents`, `total_clicks`, `total_orders`, `pix_key`, `pix_key_type`) e a UI SHALL utilizar `parseReaisToCents` sem float.

## 2. Escopo de Arquivos Autorizados

### Novos Arquivos
- `docs/specs/SPEC-20261218-COMMISSIONS-E2E-REMEDIATION.md`
- `supabase/migrations/20270824000000_commissions_e2e_ssot_idempotency_and_rls_hardening.sql`
- `src/lib/commercial/commission-calculator.ts`
- `src/services/commission-orchestrator.server.ts`
- `src/services/__tests__/commissions-e2e-integrity.test.ts`

### Edições Cirúrgicas (`edit_file`)
- `src/services/commission.functions.ts`
- `src/services/affiliate-ledger.functions.ts`
- `src/services/affiliates.functions.ts`
- `src/services/order.functions.ts`
- `src/services/orders.functions.ts`
- `src/services/pdv.functions.ts`
- `src/services/checkout.functions.ts`
- `src/services/booking.functions.ts`
- `src/services/service-orders.functions.ts`
- `src/services/financial-settlement.functions.ts`
- `src/services/service-packages.functions.ts`
- `src/services/events.functions.ts`
- `src/services/travel-pre-boarding-and-commissions.functions.ts`
- `src/services/tourism.functions.ts`
- `src/services/mobility.functions.ts`
- `src/routes/workspace.financeiro.comissoes.tsx`
- `src/routes/_store.conta.comissoes.tsx`
- `src/routes/workspace.configuracoes.parceiros.tsx`
- `src/routes/workspace.configuracoes.equipe.tsx`
- `src/components/tourism/suppliers/new-supplier-wizard.tsx`
- `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx`
- `src/components/commercial/lead-commission-calculator-sheet.tsx`
- `docs/design/DECISIONS.md`

## 3. Critérios de Aceite & Gates Obrigatórios
1. Suíte `src/services/__tests__/commissions-e2e-integrity.test.ts` 100% PASS (positivo, negativo, cross-tenant/IDOR, idempotência, estorno/clawback e anti-fake).
2. `node scripts/check-bff-table-contracts.mjs` — 0 tabelas órfãs.
3. `node scripts/design-lint.mjs --ratchet` — 0 regressões, 0 novas P0/P1.
4. `cmd /c npm run typecheck` — Exit Code 0.
5. `cmd /c npm run build` — Exit Code 0.
6. Registro formal em `docs/design/DECISIONS.md`.
