# 08 — Data Architecture, Migrations & Integrity Audit (W00 / W08)

> **Evidence Source:** `npm run check:schema`, `npm run check:migration-inventory`, `npm run check:bff`, `npm run check:types-ssot`, live `PRIMARY`/`OFFLOAD`/`ARCHIVE` row counts, and `.catch(() => ...)` codebase scan on `HEAD 43b25e01`.

## 1. Schema & Migration Synchronization Matrix

| Check / Environment | Result (`HEAD 43b25e01`) | Status | Notes |
| :--- | :--- | :--- | :--- |
| Local SQL Migrations (`supabase/migrations/`) | `713` SQL files (`0001_foundation.sql` .. `20270728000000_security_storage_svg_and_permissive_rls_remediation.sql`), `0` invalid names, `0` empty files, `0` duplicate versions (`sha256: 24cdff2...`) | `VERIFIED_COMPLETE` | Passed `check:migration-inventory` (`EXIT 0`) |
| Reference / Historical SQL Archive (`supabase/reference-migrations/`) | `271` SQL files | `IMPLEMENTED_UNVERIFIED` | Preserved reference archive outside active migration sequence |
| Declared Schema Objects (`check:schema`) | `889`–`904` tables declared (`check:bff`: `904`, `check:schema`: `889`), `313` functions declared | `PARTIAL` | Minor parser discrepancy (`889` vs `904`) between `check-schema-consolidation.mjs` and `check-bff-table-contracts.mjs` (`W08` reconcile) |
| BFF <-> Table Paridade (`check:bff`) | `737` tables referenced by `src/services/`, **`0` undeclared tables** | `VERIFIED_COMPLETE` | Every BFF table exists in migrations (`EXIT 0`) |
| TypeScript SSOT Types (`check:types-ssot` + `C43`) | `3,298` files inspected, `0` duplicate interfaces/types, `Database != any` | `VERIFIED_COMPLETE` | Single Supabase types file (`src/integrations/supabase/types.ts`) |
| Live `PRIMARY` (`wlxapubsesiwtxzbuygt`) | `714` applied / `0` pending migrations; `900` total tables (`880` public RLS tables); `1572.4 MB` disk free | `VERIFIED_COMPLETE` | Clean via `deploy-all-supabases.mjs --dry` (`EXIT 0`) |
| Live `OFFLOAD` (`vnmqummmgvgyazglnoav`) | `714` applied / `0` pending migrations; `900` tables; `1578.9 MB` disk free | `VERIFIED_COMPLETE` | Synchronized |
| Live `ARCHIVE` (`jfuebqmltksyznovhlwa`) | `714` applied / `0` pending migrations; `903` tables (+3 archive); `1368.8 MB` disk free | `VERIFIED_COMPLETE` | Synchronized |
| Ephemeral From-Zero Migration Replay | **Not Run Locally** (`docker` & `psql` missing on Windows host) | `BLOCKED` | Documented blocker `BLK-001` in `13_DECISIONS_AND_BLOCKERS.md` |

## 2. Silent Failure & Error Swallowing Risk Register (`DATA-001..003`)

| ID | Sev | Finding | Impact | Wave |
| :--- | :---: | :--- | :--- | :---: |
| `DATA-001` | `P1` | **Silent `.catch` on critical debt & loader paths (`_store.mobilidade.tsx:93`, `mobility.functions.ts:2207`, `workspace.marketing.carrinhos.tsx:24`, `checkout.functions.ts:309`)** | **Resolved in W07–W08:** `checkCustomerDebtStatus()` now throws on DB error, `_store.mobilidade.tsx`/`_store.conta.mobilidade.tsx` record `loadError: true`, `payCustomerDebt()` enforces verified settled `payments` transaction or platform admin (blocking free self-clearance bypass), and `workspace.marketing.carrinhos.tsx:116-121` distinguishes load errors from empty lists; `checkout.functions.ts:309` is background view telemetry only. | `VERIFIED_COMPLETE` (`w07-w09` PASS) |
| `DATA-002` | `P1` | **`37` `C40` `NON_SERVICE_DIRECT_DB_QUERY` flags in `audit:forensic`** | **Audited 37/37 in W08:** 100% are server-only utilities (`src/lib/*.server.ts`, `module-auditor.ts`, `logger.ts`, `slug-utils.ts`, `mining/*`, `store-staff-notify.ts`) or `src/routes/api.*.ts` server handlers; **0 browser UI components or client routes** call `.from()`. | `VERIFIED_COMPLETE` |
| `DATA-003` | `P2` | **Bloat Governance & Financial Rounding** | Single-owner calculators verified (`F01..F06` cents integer math) and debt verification enforces `amount_cents >= existingDebt.amount_cents`. | `VERIFIED_COMPLETE` |
