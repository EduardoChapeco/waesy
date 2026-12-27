# SPEC-20261226-COMANDAS-PROAPP-SPLIT-COMISSOES

- **Data:** 2026-12-26
- **Status:** Aprovada para execução
- **Base:** Pós-`DEC-718`
- **Escopo Estrito:**
  - `src/lib/booking/belasis-booking-rules.ts` (mutação cirúrgica — `employee_id`/`assistant_employee_id` em `ComandaExtraItem`, `validateComandaPaymentSplits`, `computeComandaCommissionAllocations`)
  - `src/services/booking.functions.ts` (mutação cirúrgica — `payments[]` split multi-pagamento em `pos_multi_payments` + `cash_register_entries`, rateio de comissão por item/assistente)
  - `src/components/booking/appointment-checkout-modal.tsx` (mutação cirúrgica — UI de divisão multi-pagamento, assistente no serviço principal e profissional/vendedor por item extra)
  - `src/routes/_store.profissional.tsx` (novo — terminal mobile do profissional de salão/serviços espelhando `_store.garcom.tsx`)
  - `src/components/booking/salon-comandas-board.tsx` (mutação cirúrgica — link `App Profissional`)
  - `src/services/__tests__/comandas-proapp-split-e2e.test.ts` (novo)
  - `docs/design/DECISIONS.md` (`DEC-719`)

---

## Requisitos EARS

### R1 — Multi-Pagamento (Split Bill)
- **WHEN** `updateAppointmentStatus` (`status === "completed"`) receber `payments[]`, **THE SYSTEM SHALL** validar via `validateComandaPaymentSplits` que a soma das parcelas cobre exatamente `netChargeCents` (permitindo troco exclusivamente quando houver parcela `cash`).
- **THE SYSTEM SHALL** gravar cada parcela em `pos_multi_payments` (quando houver `comanda_order_id`) e em `cash_register_entries` (quando houver caixa aberto) para fechamento fiel por forma de pagamento.

### R2 — Rateio de Comissão por Item e Assistente
- **WHEN** houver `assistant_employee_id` informado no serviço principal ou `employee_id` distinto em itens extras (`service` / `product`), **THE SYSTEM SHALL** gerar alocações individuais idempotentes em `public.commissions` via `recordTransactionalCommissionServer` preservando a comissão do serviço principal mesmo em atendimentos cobertos por Passe/Pacote.

### R3 — App Mobile do Profissional (`/_store/profissional`)
- **THE SYSTEM SHALL** disponibilizar interface mobile-first onde o profissional autenticado visualiza comandas abertas (`Minhas` / `Todas`), abre nova comanda avulsa (`openStandaloneComanda`), faz check-in/inicia atendimento, lança produtos homecare/serviços extras persistidos via `saveAppointmentExtraItems` e imprime conferência 80mm — sem expor fechamento de caixa nem descontos livres.
