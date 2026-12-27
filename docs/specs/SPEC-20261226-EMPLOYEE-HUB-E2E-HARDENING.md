# SPEC-20261226-EMPLOYEE-HUB-E2E-HARDENING

- **Data:** 2026-12-26
- **Status:** Aprovada para execução (Ondas A + B + C + D completas)
- **Escopo Estrito:**
  - `supabase/migrations/20271226100000_hr_employee_hub_zero_trust_rls.sql` (novo)
  - `src/services/hr.functions.ts` (mutação cirúrgica — IDOR fixes, `timingSafeEqual`, `getMyEmployeeRecord` sem FK mismatch, idempotência folha, `listMyEmployeeRequests`, `listMyCommissions`)
  - `src/services/order.functions.ts` (mutação cirúrgica — roles `waiter`/`garcom`/`cashier`/`caixa` em `addItemsToTableComanda`)
  - `src/routes/_store.garcom.tsx` (mutação cirúrgica — substituir stub falso por `addItemsToTableComanda` real + catálogo)
  - `src/routes/_store.conta.index.tsx` (mutação cirúrgica — atalhos reais para `/conta/colaborador`, `/profissional` e `/garcom`)
  - `src/routes/_store.conta.colaborador.tsx` (mutação cirúrgica — hub completo com Minhas Solicitações, Comissões Reais `public.commissions`, Atalhos de Turno, Horas do Mês, primitivos shadcn e tokens semânticos)
  - `src/routes/_store.conta.comissoes.tsx` (mutação cirúrgica — resumo de comissões internas reais além de afiliados)
  - `src/services/__tests__/employee-hub-e2e-hardening.test.ts` (novo)
  - `docs/design/DECISIONS.md` (`DEC-720`)

---

## Requisitos EARS

### R1 — Zero-Trust IDOR & RLS nas Tabelas de RH (`EMP-P0-01`..`05`)
- **THE SYSTEM SHALL** exigir `assertStoreAccess` e posse estrita (`employee.profile_id === identity.id`) para não-gestores em `listEmployeePayslips`, `acknowledgePayslip`, `createEmployeeRequest` e `listMyEmployeeRequests`.
- **THE SYSTEM SHALL** validar PIN em `authenticateEmployeePin` com `assertStoreAccess` e `crypto.timingSafeEqual`.
- **THE SYSTEM SHALL** habilitar `FORCE ROW LEVEL SECURITY` nas 9 tabelas de RH, restringir gestão a `has_workspace_role(store_id, ARRAY['owner','admin','manager','rh','finance'])`, tornar `employee_pin_audit_logs` append-only (`REVOKE UPDATE, DELETE`), verificar `store_id` em `employee_time_entries` e proteger colunas salariais em `employee_payslips` via trigger contra edição pelo colaborador.

### R2 — Integridade de Identidade & Idempotência da Folha (`EMP-P0-06`, `EMP-P0-07`)
- **WHEN** o usuário for `workspace_members` sem linha em `employees`, **THE SYSTEM SHALL** retornar `hasHrRecord: false` e `id: null` em `getMyEmployeeRecord`, impedindo FK violation em `employee_time_entries`/`employee_payslips`/`employee_requests`.
- **WHEN** `closePayrollAndPostToPayables` for executada para a mesma `referencePeriod`, **THE SYSTEM SHALL** evitar duplicação em `financial_transactions` e `financial_obligations` via marcador idempotente `[payroll:${referencePeriod}]`.

### R3 — Fim do Stub Falso no Garçom (`EMP-P0-08`)
- **WHEN** o garçom clicar em enviar itens para a cozinha em `/_store/garcom`, **THE SYSTEM SHALL** persistir os itens via `addItemsToTableComanda` no banco e exibir confirmação apenas após sucesso real da mutation.

### R4 — Hub Unificado do Colaborador & Comissões Reais (`EMP-P1-01`..`04`, `EMP-P2-01`)
- **THE SYSTEM SHALL** expor `listMyEmployeeRequests` e `listMyCommissions` (`public.commissions` reais por `identity.id`).
- **THE SYSTEM SHALL** exibir atalhos para `/profissional`, `/garcom`, `/conta/entregador` e `/conta/colaborador` em `/conta` e dentro do Espaço do Colaborador.
- **THE SYSTEM SHALL** substituir `<select>`/`<textarea>` nativos, `bg-emerald-600`/`bg-rose-600` e `min-h-13` em `_store.conta.colaborador.tsx` por primitivos shadcn e tokens semânticos (`h-11 min-h-11`).
