# 01 — Register of Audited Historical & Live Sources (W00)

- **Baseline Commit:** `43b25e0124918b812b09bead213e917d8622a8e9` (Branch `release/dec620-e2e-security-hardening`)
- **Latest CI Commit:** `796d10fc` (GitHub PR #54)
- **Scope:** Repository `c:/Users/Excelência Tour SMO/Documents/waesy` + Live Supabase Multi-Environment Catalog (Read-Only) + Cloudflare Pages Deployment Metadata

## 1. Inspected Repository Artifacts (Accessible & Verified)

| Source Group | Count / Size | Period / Recency | Coverage & Key Findings |
| :--- | :---: | :--- | :--- |
| `AGENTS.md`, `.agents/AGENTS.md` | 2 contracts | Active (`B.1`–`B.51`) | Operational invariants, DL-01..DL-32 gates, surgical mutation rule |
| `skills/waesy-integrity-auditor/*` | 2 docs | Active | Anti-false-positive verification ladder and evidence ledger contract |
| `docs/prompts/` | 18 files | Through 2026-10-27 | `00_PROMPT_ZERO` .. `11_PROMPT_MESTRE`, `HISTORICO_COMPLETO_PROMPTS_E_CONVERSAS_2026.md` (71 sessions, 792 user prompts) |
| `docs/plans/` | 141 files | 2026-04 to 2026-10 | Historical brain archives (`brain-archive/`) and feature plans |
| `docs/specs/` | 404 files | 2026-09 to 2026-11 | Detailed domain specs (`SPEC-001..007`, `SPEC-20261006..`, master vertical specs) |
| `docs/audits/` | 294 files | Through 2026-12-09 | `AUDITORIA_FEATURES_PERDIDAS.md`, `MATRIZ_COMPLETUDE_E2E.md`, `WAESY_HOLISTIC_REMEDIATION_MASTERPLAN_2026-10-06.md`, `WAESY_MICROONDAS_MASTER_LEDGER_2026-12-08.md`, `FORENSIC_CODEBASE_LEAN_AUDIT_LIVE.md` |
| `docs/audit/` (legacy dir) | 76 files | 2026-10 | Legacy audit docs (`requirements-ledger.md`, `module-inventory.md`, `GAPS.md` claiming 550 tables / 38 modules / 0 violations — superseded by current 904 tables) |
| `docs/canonico/` | 14 files | 2026-10 | `BACKLOG_UNICO.md`, `ESTADO.json`, `CONTRATOS.md`, `DUPLICIDADE.md`, `SEGURANCA.md`, `ROADMAP_VIVO.md` |
| `docs/design/` | SSOT set | Active through DEC-623 | `DESIGN.md`, `DESIGN-LINT.md`, `tokens.json` (173 DTCG tokens), `DECISIONS.md` (through `DEC-623`) |
| `docs/PERFORMANCE.md`, `UX_RESEARCH.md`, `FILE_MANAGEMENT.md`, `THEME_FACTORY.md` | 4 docs | Active | Budgets (`24.5 MB` worker, `95 KB` gzip chunk, CLS <= 0.1) |
| `MASTER_SUPER_PROMPT_EXECUTION_MATRIX.md`, `AUDIT_STATUS.md` | 2 root docs | 2026-10 | Claims `[REQ-01]..[REQ-35]` complete; counter-audit proves some regressions (`lead-push-notification-prompt.tsx` mock fallback) |
| `.audit/` & telemetry JSONs | ~48 files | `2026-12-02` to `2026-12-09` | Refreshed `checks-raw.json` (C01..C43) and `forensic-repo-audit.json` on `HEAD 43b25e01` |
| `src/` Live Source | 3,298 files | Live `HEAD 43b25e01` | `2,586` non-test (`1,259,774` LOC), `708` test files, `496` routes, `442` service files |
| `supabase/migrations/` & `reference-migrations/` | 713 + 271 SQL | Applied 714/714 | Verified synchronized across `PRIMARY`, `OFFLOAD`, `ARCHIVE` |
| `.github/workflows/ci.yml` | 1 workflow | Commit `796d10fc` | `5 Quality Gates` passed (`33m 12s`) |

## 2. Live Environment Sources Inspected (Read-Only)

1. **Supabase Management API Catalog (`PRIMARY` `wlxapubsesiwtxzbuygt`):**
   - `880/880` public tables with RLS enabled (`197` with `FORCE RLS`), `0` `SECURITY DEFINER` functions missing `search_path`.
   - `340` permissive/write policies inspected; `28` live `storage.buckets` rows inspected.
2. **Cloudflare Pages Deployment Metadata:**
   - Local wrangler deploy `1c58b7e3` (Production, `main`) is live (`HTTP 200` on `/`, `/entrar`, `/mapa`; `307 -> /entrar` on `/workspace`).
   - GitHub PR #54 preview build `0da6c65b` (`Conclusion: failure`) status retrieved via `gh api` (`check-runs`). Exact Cloudflare Pages build log tail was inaccessible via expired/insufficient Wrangler OAuth scope (`cf.ok=false`).

## 3. Unavailable / Restricted Sources (Explicit Gaps)

| Source | Status | Impact on Audit Confidence |
| :--- | :--- | :--- |
| Local Docker / `psql` Runtime | **NOT INSTALLED** | Ephemeral from-zero DB replay & multi-role `SET ROLE anon/authenticated` live SQL exploitation tests are `BLOCKED` locally. |
| Raw Cloudflare Pages Preview Build Log (`0da6c65b`) | **UNAVAILABLE** (`cf.ok=false`) | Remote Git CI vs local `--no-bundle` discrepancy root cause requires token scope or manual log check in Cloudflare Dashboard. |
| External Third-Party Sandboxes (WhatsApp Meta/Evolution/WaSender, Pagar.me/MercadoPago live webhooks, InfoTravel credentials) | **NOT EXECUTED** | Live external provider handshakes cannot be fired without risking real charges/messages; validated at contract & mocked adapter layers only. |
| Prior Ephemeral Agent Chat Logs Outside Repo | **PARTIAL** | Only conversations exported to `docs/prompts/HISTORICO_COMPLETO_PROMPTS_E_CONVERSAS_2026.md` and `docs/plans/brain-archive/` exist inside repo. |
