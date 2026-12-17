# SPEC-20261216-E2E-SYSTEMIC-IMPROVEMENTS-WAVES — Execução End-to-End das Ondas de Melhoria Estrutural, Monetária, Bifurcação DOM, Orçamento SSR & Desacoplamento BFF

## 1. Contexto e Objetivo
Com o repositório local consolidado em `main` (`847a13c1`, `0` erros de `typecheck` e `build` funcional), a auditoria forense identificou **5 frentes prioritárias mensuráveis** para elevar de forma real e verificável a eficiência, confiabilidade financeira, performance SSR/Client e arquitetura do ecossistema Waesy:
1. **`IMP-P1-02` (Precisão Monetária 100%):** `21` pontos em `9` arquivos ainda usavam `Math.round(parseFloat(...) * 100)` sem normalização de separadores pt-BR (`"1.250,50"` -> `125` centavos).
2. **`IMP-P1-05` (Bifurcação Estrita de DOM — `AGENTS.md` B.42):** `4` módulos renderizavam árvores DOM duplicadas ocultadas apenas por CSS (`hidden md:block` + `md:hidden`).
3. **`IMP-P1-01` & `IMP-P2-01..02` (Folga Real no Worker SSR Cloudflare `< 23.0 MB`, Desacoplamento de `/entrar` e Lazy-Loading de Catálogo Pesado):** `dist/_worker.js` operava em `24.57 MB / 25.00 MB` (`430 KB` de margem), `src/routes/_store.entrar.tsx` concentrava `1.267` LOC (`routeRedirectTraps = 1`) e `airports-catalog` gerava chunk client de `753.8 kB`.
4. **`IMP-P1-04` & `IMP-P2-04..05` (Desacoplamento de Persistência em `src/routes/api.*`, Purga Segura de `@deprecated` com `0` Callers e Sincronização Forense de Ledgers):** Rotas `api.cron.*` e `api.feed.*` continham queries diretas ao Supabase fora de `src/services/`, `2` módulos `@deprecated` (`src/lib/ai/legacy-pipeline.ts` e `src/lib/ai/openrouter.ts`) permaneciam inalcançáveis com `0` callers, e `reparo/05-ledger.json` mantinha entradas históricas já resolvidas como `"aberto"`.

---

## 2. Requisitos em Sintaxe EARS

- **REQ-E2E-01 (Erradicação Total de `parseFloat * 100` em Valores Monetários):** WHEN qualquer formulário ou planilha converter valores em Reais digitados pelo usuário para centavos inteiros nos 9 módulos identificados (`ProductCatalogPricingSheet.tsx`, `InlineSalesSpreadsheetAndGoalsPanel.tsx`, `agency-post-issuance-curation-panel.tsx`, `workspace.fiscal.nfe.tsx`, `workspace.marketing.promocoes.tsx`, `workspace.pedidos.frota.tsx`, `workspace.turismo.aereos.tsx`, `workspace.turismo.oportunidades.tsx`, `_store.conta.colaborador.tsx`), THE SYSTEM SHALL utilizar exclusivamente `parseReaisToCents` (`@/lib/money`), rejeitando sinais negativos em `parseReaisToCents` e reduzindo o contador do scanner `parseFloat * 100` de `21` para `0`.
- **REQ-E2E-02 (Bifurcação Estrita Mobile vs Desktop Sem Duplicação no DOM):** WHEN os componentes `variant-matrix-grid.tsx`, `meta-dual-plane-panel.tsx` e `airport-combobox.tsx` (e o resolvedor `block-data-resolver.ts`) renderizarem variações entre viewports compactas e expandidas, THE SYSTEM SHALL renderizar estritamente uma única árvore viva por viewport via `useWindowSizeClass()` (ou classes responsivas de contêiner único sem clonar nós), reduzindo a contagem de `DUAL DOM hidden md:block + md:hidden` de `4` para `0`.
- **REQ-E2E-03 (Ampliação Mensurável da Margem do Worker SSR Cloudflare):** WHEN `vite build` empacotar o Worker SSR, THE SYSTEM SHALL isolar editores e painéis pesados exclusivos de superfícies autenticadas `/workspace/*` (com zero uso SSR público em `_store.*`) em `SSR_CLIENT_ONLY_COMPONENTS` (`vite.config.ts`), reduzindo `dist/_worker.js` de `24.57 MB` para `< 23.50 MB` (> `1.5 MB` de margem real).
- **REQ-E2E-04 (Decomposição de `/_store/entrar` e Eliminação de `routeRedirectTraps`):** WHEN `/_store/entrar` for carregada ou analisada pelo motor AST (`forensic-repo-audit.mjs`), THE SYSTEM SHALL delegar a interface de autenticação para componente dedicado em `src/components/auth/`, mantendo `src/routes/_store.entrar.tsx` enxuta (`< 250` LOC), preservando 100% dos fluxos OAuth/senha/magic-link/contratos de teste (`m3-auth-contract.test.tsx`) e reduzindo `routeRedirectTrapsCount` de `1` para `0`.
- **REQ-E2E-05 (Desacoplamento de Persistência em Rotas API & Higiene de Legado):** WHEN rotas `src/routes/api.cron.*.ts` e `src/routes/api.feed.*.ts` executarem operações de banco, THE SYSTEM SHALL delegar as consultas/mutações para módulos `src/services/*.server.ts` (`AGENTS.md` B.2), remover os 2 módulos `@deprecated` com `0` callers ativos (`src/lib/ai/legacy-pipeline.ts`, `src/lib/ai/openrouter.ts`) após validação de `dead-code-detector` e atualizar `reparo/05-ledger.json` com evidências verificadas.

---

## 3. Invariantes e Critérios de Aceite Mensuráveis (Antes → Depois)
1. `parseFloat * 100` monetário em `src/`: **`21` → `0`**.
2. Duplicação `hidden md:block` + `md:hidden` em `src/`: **`4` → `0`**.
3. `routeRedirectTrapsCount` (`forensic-repo-audit.mjs`): **`1` → `0`** (`_store.entrar.tsx` de `1.267` LOC para `< 250` LOC).
4. `deprecatedFilesCount` sem callers: **`2` removidos com `0` quebras** (`brokenImportsCount = 0`, `check:deadcode = 0`).
5. `layerViolationsCount` em `src/routes/api.{cron,feed}.*`: **`6` rotas desacopladas para `src/services/`** (`38` → `32`).
6. Tamanho de `dist/_worker.js`: **`24.57 MB` → `< 23.50 MB`** (redução mínima real `>= 1.0 MB`).
7. Todos os gates canônicos aprovados com `Exit Code 0`: `tsc --noEmit`, `vitest`, `design-lint --ratchet`, `check:bff`, `check-zero-trust-invariants`, `check:cycles`, `check:types-ssot`, `check:deadcode`, `audit:dependencies` e `npm run build` + `check:route-budget`.
