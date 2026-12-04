# SPEC-20261202-FORENSIC-ALL-MODULES-E2E

**Data:** 2026-12-02  
**Escopo:** Remediação P0/P1 da Auditoria Forense Integral (Todos os Módulos / Todas as Verticais)

## Requisitos EARS
1. **EARS-SEC-01 (P0):** Quando `saveTourRoomingAllocation`, `listOperatorCommissions`, `createOperatorCommission`, `createFlightReaccommodation`, `markFlightReaccommodationNotified`, `emitOrderNFeAutomated`, `getNextInvoiceSequence`, `getStoreCommercialPaymentConfig`, `createCommercialInvoice` ou `saveStoreFloorPlan` forem invocadas, o sistema deve exigir `requireStaff()` e validar `assertStoreAccess(identity, targetStoreId)` antes de executar qualquer leitura ou mutação no banco.
2. **EARS-BFF-01 (P0):** Quando `src/services/travel-lifecycle.functions.ts` carregar políticas de cancelamento da agência, o sistema deve consultar `agency_contract_cancellation_policies` (tabela declarada na migration `20261105230000`) e logar falhas estruturadas sem engolir exceções em `catch {}`.
3. **EARS-ARCH-01 (P1):** Quando `npm run check:cycles` auditar o repositório, o sistema deve reportar 0 ciclos de importação extraindo os tipos compartilhados para `src/lib/data/contract-template-types.ts`.
4. **EARS-NICHE-01 (P1):** Quando uma loja operar em nichos não-turismo (ex.: `beauty_salon` / WowBook, `retail`, `gastronomy`, `automotive`), o sistema deve exibir rótulos aderentes ao nicho em `workspace.clientes.index.tsx` e manter o módulo de Estratégia (BMC/SWOT) acessível na sidebar sem ser filtrado pelo prefixo `tourism-`.

## Critérios de Aceite
- `npm run check:bff` → Exit Code 0 (`0` tabelas sem declaração local).
- `npm run check:cycles` → Exit Code 0 (`0` ciclos de aplicação).
- `npm run check:tokens` → Exit Code 0.
- `npm run check:types-ssot` → Exit Code 0.
- Testes unitários de regressão cobrindo caminho positivo, negativo e isolamento cross-tenant das funções P0 corrigidas passando no Vitest.
