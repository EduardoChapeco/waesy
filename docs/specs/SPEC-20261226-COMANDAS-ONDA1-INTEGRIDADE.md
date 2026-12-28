# SPEC-20261226-COMANDAS-ONDA1-INTEGRIDADE

- **Data:** 2026-12-26
- **Base SHA:** `6a486abf`
- **Status:** Aprovada para execução (Onda 1 — Backend, RLS & Integridade Contábil)
- **Escopo Estrito:**
  - `supabase/migrations/20271226080000_comandas_onda1_rls_and_audit_logs.sql` (novo)
  - `src/services/booking.functions.ts` (mutação cirúrgica)
  - `src/services/order.functions.ts` (mutação cirúrgica)
  - `src/services/__tests__/comandas-onda1-integrity.test.ts` (novo)
  - `docs/design/DECISIONS.md` (registro de decisão)

> **Fora de escopo nesta onda (reservado para Ondas 2–5):** refatoração de UI, `SalonComandasBoard`, `AppointmentCheckoutModal`, app mobile do profissional, aba de Comandas no perfil 360 e unificação completa de `order_items` / multi-pagamento.

---

## Requisitos em Sintaxe EARS

### R1 — Receita Canônica no DRE (`COM-P0-01`)
- **WHEN** um agendamento/comanda de salão é finalizado via `updateAppointmentStatus` (`status === "completed"`) ou via `reconcilePastAppointments` (`action === "mark_completed"`), **THE SYSTEM SHALL** gravar em `public.financial_transactions` utilizando exclusivamente o schema canônico (`store_id`, `type: "revenue_pos_sale"`, `amount_cents`, `order_id: null`, `description`, `category: "Atendimentos & Serviços"`, `reference_date: YYYY-MM-DD`, `created_by`), com verificação de idempotência por marcador `[booking:${id}]`.
- **IF** o insert em `public.financial_transactions` retornar `error`, **THE SYSTEM SHALL** registrar o erro explicitamente em log estruturado e propagar falha na resposta/exceção antes de concluir silenciosamente.

### R2 — Kardex de Estoque para Produtos Homecare (`COM-P0-03`)
- **WHEN** produtos homecare (`item_type === "product"`) forem baixados na conclusão de uma comanda de salão, **THE SYSTEM SHALL** gravar o movimento correspondente em `public.stock_movements` (`movement_type: "sale"`, `qty: -|quantity|`, `reference_type: "booking_appointment"`, `reference_id: appt.id`, `channel_source: "appointments"`, `actor_id: identity.id`).

### R3 — Ledger Imutável SHA-256 & CRM (`COM-P0-02`)
- **WHEN** uma comanda de salão é concluída com valor líquido maior que zero, **THE SYSTEM SHALL**:
  - registrar uma entrada no ledger imutável via `recordLedgerEntryCore` (`transactionType: "booking_payment"`, `referenceEntityType: "booking_appointment"`, `referenceEntityId: appt.id`, `idempotencyKey: "booking_checkout:${appt.id}"`);
  - atualizar `public.customers_crm` (`total_spent_cents`, `last_order_at`) quando `appt.customer_id` existir;
  - registrar evento em `public.comanda_audit_logs` (`action: "checkout"` e `action: "discount"` quando `discount_cents > 0`).

### R4 — RBAC Granular & Máquina de Estados (`COM-P0-04`, `COM-P1-08`, `COM-P2-03`)
- **WHERE** usuários com papel `cashier`, `caixa`, `seller` ou `atendente` operam a recepção/caixa de salão, **THE SYSTEM SHALL** permitir acesso controlado às server functions `listAppointments`, `updateAppointmentStatus` e `closePdvComanda`.
- **WHEN** `updateAppointmentStatus` receber `status === "completed"`, **THE SYSTEM SHALL** verificar `assertWorkspaceModulePermission(identity, "comandas", "finalize")`; se `discount_cents > 0`, **THE SYSTEM SHALL** verificar `assertWorkspaceModulePermission(identity, "comandas", "apply_discount")`.
- **IF** o agendamento estiver em estado terminal `"cancelled"` ou `"no_show"`, **THE SYSTEM SHALL** recusar transição direta para `"completed"`.

### R5 — Idempotência Determinística em `closePdvComanda` (`COM-P1-01`)
- **WHEN** `closePdvComanda` for executada para um `orderId` já em `status === "paid"`, **THE SYSTEM SHALL** retornar `{ success: true, replayed: true }` sem duplicar `payments`, `cash_register_entries`, `financial_transactions` ou `stock_movements`.
- **THE SYSTEM SHALL** gerar `idempotency_key` determinística (`comanda_pay_${orderId}`) sem `Date.now()`.

### R6 — RLS Estrito & Trilha Imutável (`COM-P0-05`)
- **THE SYSTEM SHALL** habilitar `FORCE ROW LEVEL SECURITY` em `public.booking_appointments`, remover `INSERT WITH CHECK (true)` aberto a `public`, restringir `INSERT` autenticado ao próprio `customer_id = auth.uid()` e alinhar a policy de gestão de staff com `public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'professional', 'cashier', 'seller'])`.
- **THE SYSTEM SHALL** criar `public.comanda_audit_logs` com `ENABLE` + `FORCE ROW LEVEL SECURITY`, append-only (sem policies de `UPDATE`/`DELETE` para clientes).

---

## Critérios de Aceite
- [ ] `npm run typecheck` com Exit Code 0.
- [ ] `npx vitest run src/services/__tests__/comandas-onda1-integrity.test.ts src/services/__tests__/belasis-beauty-agenda-e2e.test.ts` com 100% de aprovação.
- [ ] `docs/design/DECISIONS.md` atualizado com DEC de fechamento da Onda 1.
- [ ] Migration SQL pronta para revisão/aplicação humana (não aplicada automaticamente em produção sem confirmação).
