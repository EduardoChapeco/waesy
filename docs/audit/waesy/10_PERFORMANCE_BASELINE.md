# 10 — Performance, Stack, Bundle & CI Baseline (W00 / W12)

> **Evidence Source:** `npm run check:route-budget`, `npm run check:cycles`, `npm run check:deadcode`, `npm run audit:forensic`, `gh api .../796d10fc/check-runs`, and `package.json` / `tsconfig.json` / `eslint.config.js` on `HEAD 43b25e01`.

## 1. Bundle, Worker & AST Complexity Baseline

| Metric | Measured Baseline (`HEAD 43b25e01`) | Budget / Threshold | Status |
| :--- | :--- | :--- | :--- |
| Edge Worker Bundle (`dist/_worker.js/index.js`) | **`24.15 MB`** uncompressed | `<= 24.50 MB` (`<= 25.00 MB` hard cap; `<= 22.00 MB` goal) | `VERIFIED_COMPLETE` (`0.85 MB` headroom — tight!) |
| Route Chunks (`check:route-budget`) | Max route chunk ~`25.6 kB` (`5.7 kB` gzip) | `<= 95.0 kB` gzip | `VERIFIED_COMPLETE` (`PASS`) |
| Client Boot Server-Runtime Leaks | `0 / 782` client boot chunks | `0` | `VERIFIED_COMPLETE` (`PASS`) |
| Circular Dependencies (`check:cycles`) | `0` cycles across `3,298` files | `0` | `VERIFIED_COMPLETE` (`PASS`) |
| Unreferenced Files (`check:deadcode`) | `0` unintended (`44` intentional allowlisted) | `0` | `VERIFIED_COMPLETE` (`PASS`) |
| Unreachable Non-Test Files (`audit:forensic`) | `233` (`190` dormant keep-and-wire, `32` shims/`@deprecated`, `11` superseded UI candidates) | Protect dormant; prune verified shims | `PARTIAL` |
| Monoliths `>= 800 LOC` | **`373` files** (Top 20 = `8.5%` of `1,259,774` non-test LOC; top = `chat.functions.ts` 8,117 LOC, `TourismPipeCardDossier` 8,109 LOC, `AtendimentoChatWorkspace` 7,915 LOC, `SpecializedClassifiedEditor` 7,639 LOC, `crm.functions.ts` 6,857 LOC) | Reduce route/component sizes safely | `PARTIAL` |
| `@deprecated` Files w/ Active Callers (`C26`) | `4` files (`openrouter.ts` 3, `ai-conversations` `resolveAiPipelineSteps` 10, `identity-core.ts` `PLATFORM_ADMIN_ROLES` 34, `omni-builder.ts` 43) | `0` after caller migration | `PARTIAL` |
| Package Hygiene (`audit:forensic` §8) | `10` build/dev/zero-import deps still in `package.json` `dependencies` (`framer-motion`, `postgres`, `@tailwindcss/vite`, `@tanstack/router-plugin`, etc. — `0` direct `src/` imports); dual icon sets (`lucide-react` 1,247 files vs `@phosphor-icons` 175) | Clean `dependencies` vs `devDependencies` (`W12`) | `PARTIAL` |
| TypeScript & ESLint Strictness | `tsconfig.json`: `noUnusedLocals=false`, `noUnusedParameters=false`; `eslint.config.js`: `no-unused-vars=off`, `no-explicit-any=warn`, `rules-of-hooks=warn`; `C23 = 13,404` `any`/`@ts-ignore`/`eslint-disable` | Quantify & tighten progressively (`W12`) | `PARTIAL` |

## 2. CI / Deployment Discrepancy (`HEAD 796d10fc` / `43b25e01`)

| Check / Environment | Result | Details |
| :--- | :--- | :--- |
| GitHub Actions (`5 Quality Gates`) | `PASS` (`33m 12s`) | Executed on `796d10fc` (PR #54); includes candidate baseline, deps, secrets, ledger, schema, migrations, BFF, typecheck, design-lint, Vitest, build, deadcode. |
| GitHub Check `Cloudflare Pages` (`0da6c65b`) | **`FAIL`** | Remote Cloudflare Pages Git integration preview build failed on commit `796d10fc`, whereas local `npm run build` + `wrangler pages deploy dist --no-bundle` succeeded (`1c58b7e3` HTTP 200). Exact CF Git build log unavailable (`cf.ok=false` via wrangler OAuth token); likely Cloudflare Git build environment var, memory/timeout, or build command mismatch (`W12` investigate `wrangler.toml`/CF Pages config). |
| Local `npm run build` | `PASS` (verified prior to W00 on same tree; re-verify in W13) | Produces `dist/_worker.js/index.js` (`24.15 MB`). |
