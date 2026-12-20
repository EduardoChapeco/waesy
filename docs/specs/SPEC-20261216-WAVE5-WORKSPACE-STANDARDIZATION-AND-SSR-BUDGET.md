# SPEC-20261216-WAVE5-WORKSPACE-STANDARDIZATION-AND-SSR-BUDGET

## 1. Escopo e Objetivo
Fechar integralmente a padronização de toolbars e abas `Dashboard` nas 22 rotas `/workspace/*` restantes com KPIs inline (`P-01`), ampliar a margem de segurança do bundle SSR do Cloudflare Worker (`P-06`, meta `< 24.800 MiB`) e higienizar artefatos temporários na raiz de `docs/` (`P-03`), preservando 100% das regras de negócio, loaders e estados de erro.

## 2. Requisitos em Sintaxe EARS
- **REQ-W5-01 (Padronização WorkspaceCanonicalToolbar + Aba Dashboard):**
  QUANDO uma rota operacional em `src/routes/workspace.*.tsx` renderizar KPIs inline (`KpiMetricCard` ou grid de métricas acima de listagens/tabelas) sem usar `WorkspaceCanonicalToolbar`, o módulo DEVE migrar para `WorkspaceCanonicalToolbar` com aba `Dashboard` dedicada isolando os KPIs, mantendo `view` sincronizado e sem remover ou simplificar nenhuma funcionalidade existente.
- **REQ-W5-02 (Orçamento SSR Cloudflare Worker < 25 MiB):**
  QUANDO componentes pesados exclusivamente client-side (editores visuais, estúdios, gráficos densos, modais administrativos) forem importados em rotas SSR, o `vite.config.ts` e `src/lib/server-client-noop-shim.ts` DEVEM substituir esses símbolos no build SSR por shims no-op, mantendo `dist/_worker.js/index.js` estritamente abaixo de `25.000 MiB` e `[client-leak] OK`.
- **REQ-W5-03 (Higienização da Raiz de `docs/`):**
  QUANDO existirem arquivos temporários/dumps não normativos (`.ini`, `.sty`, `.txt`, `.json` soltos) na raiz de `docs/`, eles DEVEM ser removidos, preservando integralmente `docs/specs/`, `docs/design/`, `docs/audits/` e documentos `.md` canônicos.
- **REQ-W5-04 (Gates e Verificação E2E):**
  ANTES do fechamento, todos os 7 gates estáticos (`design-lint --ratchet`, `check-bff-table-contracts`, `check:schema`, `check-zero-trust-invariants`, `check-circular-deps`, `dead-code-detector --ci`, `check-type-duplications`), suítes Vitest afetadas e `npm run build` DEVEM passar com `0` violações.

## 3. Critérios de Aceite
- `Total workspace routes` com `WorkspaceCanonicalToolbar`: `>= 72` (todas as 22 rotas com KPIs inline migradas).
- `node scripts/design-lint.mjs --ratchet`: `0` violações.
- `npm run build`: Exit code `0`, `[client-leak] OK`, `dist/_worker.js/index.js < 25.000 MiB`.
