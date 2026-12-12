# 12 — Executed Verification & Test Evidence Log

All commands below were observed directly in this session against commit `43b25e0124918b812b09bead213e917d8622a8e9` (`HEAD`), prior to any code mutations (W00 Baseline).

## 1. W00 Baseline Command Matrix

| Command | Scope | Exit Code | Key Output Summary |
| :--- | :--- | :---: | :--- |
| `npm.cmd run typecheck` | Full TypeScript strict check (`tsconfig.json`, `max-old-space-size=8192`) | `0` | Zero TypeScript errors (`TSC_EXIT=0`, `49s`) |
| `npm.cmd test` (`vitest run`) | Complete Vitest unit, contract & component suite | `0` | **`718` test files passed (`718`), `4,989` tests passed (`4,989`), `0` failed, `0` skipped (`1128.68s`)** |
| `node scripts/audit/scan-secrets.mjs` | Repository tracked files secret scanner | `0` | `7,309` tracked files scanned; `0` unallowlisted high-confidence secrets |
| `node scripts/audit/audit-dependencies.mjs` | Production dependency gate (`npm audit --omit=dev`) | `0` | Passed (`1` allowlisted `zod` `GHSA-mrhx-c7xc-m3w5`) |
| `npm.cmd audit --omit=dev --json` | Live npm production vulnerability query | `1` (expected due to 2 advisories) | `0` critical, `1` high (`zod`), `1` moderate (`terser`); verified `.audit/npm-audit-prod.json` `@tanstack/react-start` advisories already resolved |
| `node scripts/audit/validate-migration-inventory.mjs` | SQL migration naming, non-empty & uniqueness | `0` | `713` migrations (`0001_foundation.sql` .. `20270728000000_...`), `0` invalid/empty/duplicate (`sha256: 24cdff2...`) |
| `node scripts/check-schema-consolidation.mjs` | Schema & RPC consolidation audit | `0` | `713` migrations, `889` tables declared, `313` functions declared |
| `node scripts/check-bff-table-contracts.mjs` | BFF `.from()` vs SQL table declaration check | `0` | `904` tables declared, `737` referenced by BFF, `0` undeclared tables |
| `node scripts/token-sync.mjs --check` | `tokens.json` vs `src/styles.css` parity | `0` | `173` W3C DTCG tokens loaded, `0` broken aliases, `0` missing CSS vars |
| `node scripts/naming-convention-validator.mjs` | File naming rules | `0` | `281` PascalCase files audited, `0` violations |
| `node scripts/check-circular-deps.mjs` | Circular dependency graph check | `0` | `3,298` files analyzed, `0` application cycles |
| `node scripts/check-type-duplications.mjs` | Duplicate interface/type check & DB types SSOT | `0` | `3,298` files inspected, `0` duplicated types, `Database=any` absent |
| `node scripts/dead-code-detector.mjs` | Unused files & duplicate component detector | `0` | `3,298` total files, `2,490` imported, `44` intentional allowlisted, `0` unintended unreferenced, `0` duplicate components |
| `node scripts/route-budget-guard.mjs` | Route chunk gzip & Edge Worker size budget | `0` | `_worker.js = 24.15 MB / 25.00 MB` PASS; top route chunk `25.6 kB` (`5.7 kB` gzip) `< 95.0 kB` PASS |
| `node scripts/check-client-server-leak.mjs` | Client bundle server-runtime isolation | `0` | `782` boot chunks checked, `0` server runtime leaks |
| `node scripts/design-lint.mjs --ratchet` | Design System lint ratchet vs baseline | `0` | `2,588` files, `0` violations vs frozen `0` baseline (`17` allowlisted entries in `.designlintrc.json`) |
| `node scripts/contrast-audit.mjs` | Semantic color token contrast audit (WCAG AA) | `0` | All token pairs (`>= 4.5:1` / `>= 3.0:1` / `>= 1.5:1`) passed |
| `node scripts/audit/audit-interactive-buttons.mjs` | Interactive button/control AST audit | `0` | `1,494` files, `11,148` controls: `P0=0 | P1=0 | P2=0` |
| `node scripts/audit/forensic-repo-audit.mjs` | Deep AST audit (`--json` & `--md`) | `0` | `2,586` non-test (`1,259,774` LOC), `233` unreachable (`190` dormant, `32` shims, `11` superseded), `0` broken imports, `37` layer flags (`*.server.ts`/injected clients), `30` AST clones, `4` `@deprecated` files, `373` monoliths `>=800` LOC |
| `node scripts/audit/run-checks.mjs` | Raw literal checks C01..C43 (`checks-raw.json`) | `0` | `C02=0, C03=0, C27=0, C29=0, C41=0, C42=0, C43=0`; open raw counts: `C01=1246, C06=565, C07=79, C08=10, C09=9, C18=133, C22=31, C23=13404, C26=4, C28=3, C37=172, C40=37` |
| Live `PRIMARY` SQL Queries (`wlxapubsesiwtxzbuygt`) | Read-only catalog (`pg_tables`, `pg_policies`, `column_privileges`, `storage.buckets`, `triggers`) | `0` / `201` | `880/880` tables RLS-enabled (`197` FORCE); `0` insecure `SECURITY DEFINER` search_path; identified live `SEC-001..SEC-007` RLS/column/bucket exposures |

## 2. W01–W13 Targeted Verification Log

| Wave | Command | Scope | Exit Code | Key Observed Result |
| :--- | :--- | :--- | :---: | :--- |
| **W01–W03** | `npm.cmd run check:migration-inventory` | SQL migrations naming, empty check & uniqueness | `0` | `715` migrations (`0001_foundation.sql` .. `20270730000000_w03_intake_tables_and_moderation_rls_hardening.sql`), `0` invalid/empty/duplicate |
| **W01–W03** | `npm.cmd run check:schema` | Schema & RPC declaration check | `0` | `889` tables, `313` functions declared |
| **W01–W03** | `npm.cmd run check:bff` | BFF `.from()` vs SQL table contracts | `0` | `904` declared, `737` BFF referenced, `0` undeclared |
| **W01–W03** | `npm.cmd run audit:dependencies` | Updated supply-chain & transitive `via` check | `0` | Passed (`1` allowlisted `zod` advisory, `0` critical) |
| **W01–W03** | `npx.cmd vitest run src/services/__tests__/w01-w02-security-idor-and-rls.test.ts src/services/tourism-operations-security.test.ts src/services/__tests__/travel-tourism-ecosystem-completion.test.ts src/services/__tests__/security-rls-reputation-legal.test.ts src/services/__tests__/microonda1-bff-idor-hardening.test.ts src/services/__tests__/microonda1-3-storage-hardening.test.ts` | Security, RLS contracts, IDOR, pricing integrity & tourism suites | `0` | **`6` test files passed (`6`), `41` tests passed (`41`), `0` failed, `0` skipped** |
| **W04** | `npx.cmd vitest run src/lib/niches/__tests__ src/lib/ad-engine/workspace-parity-bridge.test.ts src/services/niche-isolation-and-routing.test.ts src/services/niche-taxonomy-and-tokens.test.ts src/lib/classifieds/canonical-specs-resolver.test.ts` | Multi-niche dictionary (`33x31`), semantics, manifest, kanban, ad-engine & sidebar/attribute isolation | `0` | **`6` test files passed (`6`), `57` tests passed (`57`), `0` failed, `0` skipped** |
| **W05–W06** | `npx.cmd vitest run src/services/__tests__/w05-w06-recovered-tools-closure.test.ts src/services/__tests__/orphan-rescue-e2e-waves.test.tsx src/routes/__tests__/m5-settings-contract.test.tsx src/services/travel-signer-integrity.test.ts src/services/cash-safes-and-obligations.test.ts src/services/tourism-e2e-sync-closure.test.ts src/services/truth-7-bilateral-persistence.test.ts src/routes/_store.pillar-isolation.test.ts` | Recovered features (`REG-01..32`, `F05..F09`, `REG-07` Tax Shield, `REG-28` Abandoned Carts, corporate/contracts/PDV) | `0` | **`8` test files passed (`8`), `57` tests passed (`57`), `0` failed, `0` skipped** (`7` files `56/56` + `_store.pillar-isolation.test.ts` `1/1`) |
| **W07–W09** | `npx.cmd vitest run src/services/__tests__/w07-w09-push-cms-debt-ai-isolation.test.ts src/components/chat/ai-chat-shell.test.ts src/services/chat-commerce.test.ts src/services/ai-task-aptitude-and-byok-isolation.test.ts src/services/ai-operating-system-reengineering.test.ts` | WebPush real keys, CMS cache invalidation, `payCustomerDebt` payment verification, AI sanitizer & RAG isolation | `0` | **`5` test files passed (`5`), `41` tests passed (`41`), `0` failed, `0` skipped** |
| **W09 (MCP)** | `npx.cmd vitest run src/lib/ai/mcp-client.test.ts src/registries/mcp-tool-registry.test.ts src/services/mcp-server.test.ts src/services/__tests__/phase2-wave6-mcp-and-b2b.test.ts src/services/__tests__/vitality-and-copilot-internal-mcp-e2e.test.ts` | MCP client, registry manifest parity, cross-tenant MCP tool authorization & vitality integration | `0` | **`5` test files passed (`5`), `32` tests passed (`32`), `0` failed, `0` skipped** |
