# SPEC-20261121-E2E-REMEDIATION-AND-CONNECTIONS

- **Data:** `2026-11-21`
- **Escopo:** Correção E2E das quebras P0/P1, falhas de segurança BFF, falhas na suite Vitest, erro ESLint, allowlist Storage e desvinculações operacionais identificadas na auditoria integral.

## Requisitos EARS

1. **Q-01 (Segurança BFF OCR):** `WHEN` `processOperatorQuoteOcr` ou `processBoletoOcr` for invocado, `THE SYSTEM SHALL` exigir autenticação via `getServerIdentity()` e validar acesso à loja via `assertStoreAccess(identity, STAFF_ROLES, storeId)` quando `storeId` for informado.
2. **Q-02 (Segurança BFF Kanban):** `WHEN` `saveKanbanStages` ou `resetKanbanStages` for invocado, `THE SYSTEM SHALL` validar `assertStoreAccess(identity, ADMIN_ROLES, storeId)` impedindo mutações cross-tenant.
3. **Q-03 (Branded App Zero-Trust):** `WHEN` `getBrandedAppBySlug` / `getCustomerPortalBySlug` retornar dados públicos de loja, `THE SYSTEM SHALL` omitir `ai_knowledge_base` e `settings` internos.
4. **Q-04 (Rotas & Env Vars):** `WHEN` rotas forem inspecionadas por `route-inventory.test.ts`, `THE SYSTEM SHALL` garantir zero import/vazamento de variáveis server-only em arquivos de rota client-bundled e inventário consistente.
5. **Q-05 (Supply Orchestrator):** `WHEN` `resolveProviderCodesForSearch` receber `productType: "flight"` sem `providerCodes`, `THE SYSTEM SHALL` retornar `["wooba"]`.
6. **Q-06 (ESLint Clean):** `WHEN` `npm run lint` for executado, `THE SYSTEM SHALL` concluir com `0` erros (removendo `no-control-regex` em `src/lib/security/operator-url-guard.ts`).
7. **Q-09 (Storage Allowlist):** `WHEN` `geomarketing-cortex.functions.ts` operar no bucket `viability-reports`, `THE SYSTEM SHALL` incluí-lo em `ALLOWED_BFF_BUCKETS` de `src/services/storage.functions.ts`.
8. **Regressões Vitest:** `WHEN` `npm test` for executado após as correções, `THE SYSTEM SHALL` corrigir as quebras reais em BFF/UI/contratos e alinhar mocks/asserções desatualizados para atingir 100% de aprovação nos arquivos afetados.
