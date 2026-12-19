# Rollout Runbook — Waesy App Builder

1. **Ordem de execução:** `0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15`.
2. **Expand / Contract:** Toda migration é forward-only e aditiva. Nunca remover valores antigos de `CHECK` ocupados em produção.
3. **Gates por onda:**
   - `node scripts/check-branded-app-registry-drift.mjs` (Exit 0)
   - `npx vitest run src/features/branded-app/__tests__/...`
   - `npm run build` (sem vazamento server→client)
   - `npm run typecheck` (em execução isolada em máquinas com 14 GB RAM)
4. **Rollback:** Desativar feature flag / novas escritas primeiro; manter leitores compatíveis com schema v2 aditivo; nunca executar `DROP TABLE` em dados reais.
5. **Produção:** Nenhuma migration ou deploy de produção é aplicado sem autorização explícita do responsável.
