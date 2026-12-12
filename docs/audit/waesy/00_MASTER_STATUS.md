# 00 — Master Audit Status Dashboard (Waesy 360°)

- **Generated / Updated:** `2026-12-09`
- **Repository Baseline Commit (`HEAD`):** `43b25e0124918b812b09bead213e917d8622a8e9` (Branch `release/dec620-e2e-security-hardening`)
- **Latest CI Pushed Commit (`PR #54`):** `796d10fc` (`5 Quality Gates` PASS `33m12s`; `Cloudflare Pages` preview `0da6c65b` FAIL — queued for `W12`)
- **Production Live Integrity (Untouched by Audit):** Cloudflare Pages `1c58b7e3` (`main` / `usewaesy.pages.dev` / `waesy.com.br`) + Multi-Supabase `PRIMARY`/`OFFLOAD`/`ARCHIVE` (`714/714` migrations synced)
- **Active Execution Wave:** `W00 CLOSED -> W01 STARTING`

## 1. Gates Matrix (`G1..G12` Honest Baseline at W00 Closeout)

| Gate | Domain | Status at W00 | Measured Baseline Evidence (`HEAD 43b25e01`) |
| :---: | :--- | :---: | :--- |
| **G1** | TypeScript & Static Build Integrity | `PASS` | `npm run typecheck`: `EXIT 0`; `check:client-server-leak`: `0 / 782` boot chunks; `check:types-ssot`: `0` duplicates across `3,298` files |
| **G2** | Test Suite Execution (`Vitest`) | `PASS` | `vitest run`: **`718 / 718` files, `4,989 / 4,989` tests passed (`VITEST_EXIT=0`, `1128.68s`)** |
| **G3** | Database Schema & Migration Parity | `PASS` | `713` local migrations (`check:migration-inventory=0`), `904` declared vs `737` BFF refs (`check:bff=0`), `714/714` applied on `PRIMARY`/`OFFLOAD`/`ARCHIVE` |
| **G4** | Ephemeral SQL / Multi-Role `SET ROLE` Replay | `BLOCKED` | `BLK-001`: Host lacks `docker` & `psql`; live `PRIMARY` queried read-only via Management API |
| **G5** | Live RLS, Column Grants & Storage Hardening | **`FAIL`** | Discovered open `P0` gaps on live `PRIMARY`: `profiles`/`stores` sensitive column `SELECT` to `anon`, `travel_rooming_allocations`/`trip_seat_reservations`/`carona_segment_bookings`/`delivery_runs`/`classified_delivery_dispatches` `qual=true`, `mobility_requests` `INSERT wc=true`, `store-assets`/`home-categories` `allows_svg=true`, `10` public buckets `mimes=0` |
| **G6** | BFF Zero-Trust & Auth / IDOR Guards | **`FAIL`** | Discovered unguarded `getServerClient()` reads/mutations: `tourism.functions.ts:listTourRoomingAllocations`, `company-delivery.functions.ts:getDispatchByDealId/getDispatchByOrderId`, `tourism-operations.functions.ts:reserveExperienceSeat` (missing experience tenant check), `tourism.functions.ts:createCarRentalBooking` (trusts client price & marks `"paid"`), `notifications-push.functions.ts:savePushSubscription` (missing `assertStoreAccess`) |
| **G7** | Supply Chain & Secrets (`npm audit`, `gitleaks`-style) | `PASS` | `audit:secrets`: `0` secrets in `7,309` files; live `npm audit --omit=dev`: `0 critical`, `1 high` (`zod` allowlisted), `1 moderate` (`terser`) |
| **G8** | Multi-Niche Isolation & Terminology Parity | `PARTIAL` | `21` UnifiedNiches / `33` dictionary keys / `10` manifest macro-niches; core `microonda2` tests pass (`5/5`), but cross-registry completeness for secondary verticals (`jobs`, `news`, `rental`, `wholesale`, `creator`) & global UI/email copy strings require `W04` sweep |
| **G9** | E2E Journeys, Integrations & Anti-Mock | **`FAIL`** | `lead-push-notification-prompt.tsx:36-66` uses fake `mock-p256dh-key-waesy` + fake success toast; `1,375` `.catch(() => null/[]/{}/bool)` across `495` files; `REG-07`/`REG-28` UI routes present (E2E verify in `W06`); `ad-engine` dormant vs `7.6k` editor |
| **G10** | Design System & Accessibility Gates | `PARTIAL` | `check:tokens=0` (`173` tokens), `contrast-audit` PASS, `audit:buttons` (`11,148` controls `0 P0/P1/P2`), `design-lint=0` on baseline — yet `run-checks.mjs` flags `C01=1246`, `C06=565`, `C07=79`, `C09=9`, `C18=133`, `B.42=95` dual-DOM candidates |
| **G11** | Performance, Worker Budget & AST Hygiene | `PASS` | `_worker.js 24.15 MB / 25.00 MB` PASS (`0.85 MB` margin), route chunks `< 95 KB` gzip, `check:cycles=0`, `check:deadcode=0`, `373` monoliths `>= 800 LOC`, `4` `@deprecated` files w/ callers (`C26`) |
| **G12** | Real Chromium Browser E2E Verification | `NOT_RUN` | Cached Chromium `1228` + Chrome/Edge binaries available locally; headless browser audit scheduled in `W10` & `W13` |

## 2. Requirements & Backlog Completeness Denominator (`02_REQUIREMENTS_TRACEABILITY.csv` & `11_MASTER_BACKLOG.csv`)

- **Core Baseline Tracked Items (`REQ-W00-01` .. `REQ-W00-13`):**
  - `VERIFIED_COMPLETE`: `1 / 13` (`7.7%` — Multi-Supabase migration sync)
  - `IMPLEMENTED_UNVERIFIED`: `2 / 13` (`15.4%` — Zero-Trust build/TS baseline pending browser, Design System token baseline pending Chromium/C18-C09 remediation)
  - `PARTIAL`: `4 / 13` (`30.8%` — Multi-niche secondary verticals, `REG-07` TaxShield E2E, `REG-28` Abandoned Carts E2E, `@deprecated` caller migrations)
  - `BROKEN`: `5 / 13` (`38.5%` — Storage SVG/MIME, Mobility RLS, Carona/Delivery/Rooming/Seats/Profiles/Stores RLS & BFF IDORs, WebPush fake keys/IDOR, Cloudflare Git preview `0da6c65b`)
  - `REQUIRES_DECISION`: `1 / 13` (`7.7%` — `ad-engine` vs `SpecializedClassifiedEditor` cutover)
- **Open Remediation Backlog (`11_MASTER_BACKLOG.csv`):** `22` work packages (`BKL-001..BKL-022`) scheduled strictly across micro-waves `W01`..`W13`.
