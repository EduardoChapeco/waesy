# SPEC-20261217-SYSTEMIC-FORENSIC-REFACTOR

- **Data:** 2026-12-17
- **Status:** Aprovado pelo Usuário (`/goal`)
- **Escopo:** Remediação sistêmica em ondas atômicas (Ondas A–F) baseada no Mapa Forense Sistêmico de 8 famílias de falhas.

## Requisitos (Sintaxe EARS)

1. **R1 (Contratos de Colunas SQL × BFF):** WHEN qualquer função em `src/services/` executar `.from(tabela)` com filtros `.eq/.neq/.gt/.gte/.lt/.lte/.is/.in/.ilike`, THE sistema SHALL referenciar exclusivamente colunas existentes na definição SQL da tabela em `supabase/migrations/`, bloqueado por gate determinístico `scripts/check-bff-column-contracts.mjs`.
2. **R2 (Zero-Trust & PII em `legal-telemetry`):** WHEN `getLeadConsentBundle` for chamado sem token público válido e sem sessão autenticada com `assertStoreAccess`, THE BFF SHALL rejeitar a requisição sem expor PII (`full_name`, `phone`, `email`) via `service_role`.
3. **R3 (Sanitização PostgREST `.or()`):** WHEN qualquer BFF interpolar entrada dinâmica em `.or(\`...${...}...\`)`, THE BFF SHALL sanitizar o termo com `sanitizePostgrestFilterValue`.
4. **R4 (Integridade Transacional & Observabilidade):** WHEN uma mutação SQL (`insert`/`update`/`delete`/`upsert`) ou bloco `catch` ocorrer em `src/services/`, THE BFF SHALL capturar e verificar `error` (ou registrar log estruturado em operações não-fatais de telemetria), proibindo `catch {}` silenciosos.
5. **R5 (SSOT de Formas de Pagamento):** WHEN qualquer módulo registrar ou traduzir meios de pagamento, THE sistema SHALL derivar de `src/lib/payments/tender.ts` (`CANONICAL_PAYMENT_METHODS`, `PaymentTender`, `validateTendersAgainstTotal` e adaptadores legados).
6. **R6 (Integridade Financeira de Excursões):** WHEN `createManualSeatReservationFn` ou listagem de reservas de excursão executar, THE BFF SHALL validar `cashRes.error`, impedir `amountPaid > total` silencioso, logar/propagar erros de sincronização DRE e não mascarar falha de carga como mapa livre.
7. **R7 (Design Bidirecional & B.8):** WHEN telas de Excursões (`grupos.index`, `grupos.$id`, `bus-seat-map-2d`), Admin Master e Workspace renderizarem, THE UI SHALL eliminar `confirm()`/`alert()` nativos (B.8), remover stubs `"Disponível em breve"`, corrigir Containeritis (DL-31)/Grid-in-Grid (DL-32) e bifurcar mobile/desktop via `useWindowSizeClass`.

## Invariantes
- Mutação estritamente cirúrgica (`edit_file`) em arquivos existentes (B.7).
- Zero alteração em banco remoto nesta execução; validação local completa (`vitest`, `check-bff-table-contracts`, `check-bff-column-contracts`, `check-zero-trust-invariants`, `design-lint --ratchet`, `typecheck`, `build`).
