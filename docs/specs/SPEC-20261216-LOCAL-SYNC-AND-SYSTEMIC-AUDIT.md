# SPEC-20261216-LOCAL-SYNC-AND-SYSTEMIC-AUDIT — Consolidação Integral do Repositório Local e Auditoria Contínua de Melhorias

## 1. Contexto e Objetivo
O repositório local encontrava-se em `main` (`9fead182`, consolidado até `5f2c0a14` de 2026-12-13) com 20 arquivos modificados no worktree local, enquanto o remoto acumulou 9 commits posteriores em `origin/feat/tourism-copilot-e2e-waves-1-5` (`2cd63441`, integrando também `origin/fix/security-and-migration-replay-integral` `919ec491` e `origin/fix/build-pipeline-ssr-index-20261214` `fad41550`, cobrindo `DEC-646` até `DEC-665`). Adicionalmente, `DEC-665` reportou bloqueio residual de `typecheck` global em `src/routes/workspace.avaliacoes.tsx`.

Esta especificação define em sintaxe EARS a sincronização segura de 100% das melhorias remotas e locais na branch `main` local, a restauração integral dos gates determinísticos (`typecheck`, `check:bff`, `check:schema`, `lint:design`, `check:cycles`, `vitest` e `build`) e a auditoria sistemática de melhorias necessárias no ecossistema.

---

## 2. Requisitos em Sintaxe EARS

- **REQ-SYNC-01 (Preservação Forense do Worktree Local):** BEFORE qualquer operação de merge na branch `main`, THE SYSTEM SHALL salvar snapshot integral do diff local dos 20 arquivos preexistentes e reconciliar cirurgicamente cada melhoria local inédita contra `2cd63441` sem perda de funcionalidade nem regressão de contratos.
- **REQ-SYNC-02 (Consolidação Integral das Branches Remotas em `main`):** WHEN sincronizar o repositório local, THE SYSTEM SHALL incorporar `origin/feat/tourism-copilot-e2e-waves-1-5` (`2cd63441`, que já engloba `origin/fix/security-and-migration-replay-integral` e `origin/fix/build-pipeline-ssr-index-20261214`) na branch `main` local, preservando as melhorias locais compatíveis (`CanonicalDestination` lat/lng, `ProposalRegulatoryNoticesSection` `UnifiedTripRequirement`, fallback por país em `detectTripRegulatoryRequirements`, `validateSearch` tipado em `viajante.viagem.$id.tsx`, `profile_id` em `getMyEmployeeRecord`, bucket `identity-vault` para `kind="document"` em `uploadTravelerTripAttachment`, `cover_image_url` em `ClientStorePortalSummaryDTO` e mapeamento `quote`/`lead` em `ContractWorkspaceStudio`).
- **REQ-GATE-01 (Restauração de Typecheck Zero-Error):** WHEN `npm run typecheck` for executado após a consolidação, THE SYSTEM SHALL corrigir cirurgicamente o erro residual em `src/routes/workspace.avaliacoes.tsx` e quaisquer incompatibilidades de tipo resultantes da convergência, atingindo `Exit Code 0`.
- **REQ-GATE-02 (Conformidade Integral dos Gates Canônicos):** WHEN a consolidação e correções forem concluídas, THE SYSTEM SHALL aprovar `npm run check:bff`, `npm run check:schema`, `node scripts/design-lint.mjs --ratchet`, `npm run check:cycles`, `npm run check:types-ssot`, `vitest` nas suítes impactadas e `npm run build` com Worker SSR `< 25 MiB`.
- **REQ-AUDIT-01 (Identificação Estruturada das Próximas Melhorias Necessárias):** WHEN o repositório consolidado estiver validado nos gates, THE SYSTEM SHALL executar varredura determinística e forense (`audit:forensic`, `check:deadcode`, `check:duplication:warn`, `check:size:warn`, `check:migration-inventory`, `check-zero-trust-invariants` e análise de lacunas residuais das specs ativas) e registrar matriz priorizada (`P0`, `P1`, `P2`) com `arquivo:linha`, causa-raiz e plano de execução atômico.

---

## 3. Invariantes e Critérios de Aceite
1. Zero uso de `write_file` com `Overwrite=true` em arquivos de código existentes (`AGENTS.md` B.7).
2. Zero aplicação não autorizada de migrations ou deploy remoto (`AGENTS.md` B.31).
3. `npm run typecheck` com `0` erros.
4. `node scripts/design-lint.mjs --ratchet` com `0` novas violações P0/P1.
5. `npm run build` com `Exit Code 0` e `dist/_worker.js/index.js < 25 MiB`.
6. Registro formal em `docs/design/DECISIONS.md` e `docs/audits/EVIDENCE_LEDGER_20261216_LOCAL_SYNC_AND_AUDIT.md`.
