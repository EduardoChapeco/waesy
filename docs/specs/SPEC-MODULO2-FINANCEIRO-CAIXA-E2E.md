# SPEC-MODULO2-FINANCEIRO-CAIXA-E2E — Hardening Zero-Trust, Integridade de Caixa, Comissões e DRE

## 1. Escopo
Execução da FASE 2 do Módulo 2 (Financeiro, Caixa, Comissões & Fechamentos), cobrindo achados `M2-01` a `M2-16` de `AUDITORIA_MODULO_2_FINANCEIRO_CAIXA_FASE1.md`.

## 2. Requisitos EARS
- **REQ-M2-01 (Anti-Backdoor & Zero-Trust):** `validateManagerOverride` DEVE exigir `assertStoreAccess` e rejeitar qualquer PIN hardcoded (`"1994"`, `"2026"`, `"1234"`) ou comparação por CPF; RPCs financeiras `SECURITY DEFINER` (`record_cash_entry_atomic`, `process_pos_sale_transaction`, `close_cash_register`) DEVEM ter `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role` e `SET search_path = public, pg_temp`.
- **REQ-M2-02 (Anti-IDOR):** `channel-reports.functions.ts` (`getChannelDRE`, `exportChannelDRECsv`), `group-tour-cash.functions.ts` (`listTourCashEntries`, `getTourCashSummary`, `assertTourFinancialAccess`), `cash.functions.ts` (`_processPOSSale`), `travel-financials.functions.ts` (`createTravelQuoteBundle`), `commission.functions.ts` (`saveTripCommission`) e `immutable-ledger.functions.ts` (`recordLedgerTransaction`) DEVEM aplicar isolamento estrito de tenant e schema tipado.
- **REQ-M2-03 (Integridade de Caixa, Comissões & Propagação):** `close_cash_register` DEVE subtrair saídas (`out`/`refund`) mesmo quando gravadas com valor positivo; `commissions` DEVE possuir `paid_at` e o BFF DEVE usar `commission_amount_cents`; `markObligationAsPaid` DEVE tratar `"trip_operator_payable"` e gravar `entry_type: "out"` + `created_by` em `cash_register_entries`; `syncTourismSaleToFinancialSheetServer` NÃO DEVE contar a própria venda duas vezes na faixa mensal; `recalculateMonthCommissionsFn` e `reassignTravelSaleSellerFn` DEVEM atualizar `internal_costs_cents` e `net_result_cents`.
- **REQ-M2-04 (Precisão Monetária & UI):** `parseCurrencyInputToCents("100")` DEVE retornar `10000`; telas financeiras (`workspace.turismo.comissoes.tsx`, `workspace.financeiro.funcionarios.tsx`, `workspace.financeiro.contas-pagar.tsx`) DEVEM usar `parseReaisToCents`; `workspace.relatorios.metas.tsx` DEVE cumprir WCAG AA e zero Containeritis (`DL-31`).

## 3. Gates de Aceite
- `node scripts/check-bff-table-contracts.mjs` (0 órfãs)
- `npx vitest run` (suítes financeiras/comissões 100% PASS)
- `node scripts/design-lint.mjs --ratchet` (0 violações)
- Registro `DEC-660` em `docs/design/DECISIONS.md`.
