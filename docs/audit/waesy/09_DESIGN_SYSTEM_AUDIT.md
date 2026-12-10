# 09 — Design System, UI/UX & Accessibility Audit (W00 / W10–W11)

> **Evidence Source:** `npm run check:tokens`, `npm run lint:design`, `npm run contrast-audit`, `npm run audit:buttons`, `run-checks.mjs` (`HEAD 43b25e01`), and `docs/design/{DESIGN,DESIGN-LINT,tokens}.json`.

## 1. Automated Gate Scores vs Real Underlying Checks (`HEAD 43b25e01`)

| Verification Tool | Result Reported | Hidden Reality / Caveat Observed in W00 | Status |
| :--- | :--- | :--- | :--- |
| `check:tokens` (`token-sync.mjs --check`) | `173` W3C DTCG tokens, `0` broken aliases, `0` missing CSS vars (`EXIT 0`) | Strict parity between `tokens.json` and `src/styles.css`. | `VERIFIED_COMPLETE` |
| `contrast-audit` (`contrast-audit.mjs`) | All semantic token pairs PASS (`>= 4.5:1` text, `>= 3:1` UI, `>= 1.5:1` borders, light/dark) | Audits CSS token matrix; inline hardcoded utility classes are caught separately by `run-checks`. | `VERIFIED_COMPLETE` |
| `audit:buttons` (`audit-interactive-buttons.mjs`) | `1,494` files, `11,148` controls: `P0=0 | P1=0 | P2=0` (`EXIT 0`) | Static AST control verification passes on current ruleset. | `VERIFIED_COMPLETE` |
| `design-lint.mjs --ratchet` | `2,588` files, **`0` violations** (`P0=0, P1=0, P2=0, P3=0`), `baseline: 0` | Discrepancy vs `run-checks.mjs`: `.designlintrc.json` has `17` approved file-level allowlists (`theme-factory`, `VoucherCanvas`, `TravelTemplateEditorial`, etc.) AND `run-checks.mjs` uses stricter literal greps flagging debt that `design-lint.mjs` excludes/exempts! | `IMPLEMENTED_UNVERIFIED` |
| `run-checks.mjs` (`C01..C43` raw static grep) | `C02=0`, `C03=0`, **`C01=1246`, `C06=565`, `C07=79`, `C08=10`, `C09=9`, `C18=133`, `C22=31`, `C23=13404`, `C37=172`** | `C08=10` & `C28=3` verified mostly comment/mask false positives (`product-quick-order-dialog.tsx`, `context-switcher.tsx`, `native-back-button.tsx`, `api.auth.confirm.ts:6`); whereas `C01=1246` (raw hex/slate/gray), `C06=565` (decorative gradients), `C07=79` (`backdrop-blur`), `C18=133` (`h-screen/100vh` instead of `dvh`), `C09=9` (`shadow-md/lg` non-overlay), and **`95` dual-DOM (`B.42`) candidate files** represent real visual refactoring debt outside `design-lint`. | `PARTIAL` |

## 2. Specific Visual & Structural UX Findings to Audit/Fix (`W10–W11`)

1. **`B.42` Dual-DOM Bifurcation (`95` candidate files):** Routes/components using CSS `hidden md:block` / `md:hidden` to duplicate heavy DOM trees instead of structural JS/shell bifurcation via `useIsCompactViewport()`. Must inspect top public/workspace routes (`_store.*`, `workspace.*`, `admin-master.*`) in `W10`.
2. **`C18` Static `100vh` / `h-screen` / `min-h-screen` (`133` occurrences):** Mobile browsers (`iOS Safari`/`Chrome`) clip content behind URL bar when `100vh` is used instead of `100dvh` (`h-dvh`/`min-h-dvh`). Priority fix in active shells/drawers/fullpage builders (`W10`).
3. **`C06` Gradients (`565` occurrences) & `C01` Literal Colors (`1,246` occurrences):** Triage canvas/artboard generators (where HTML2Canvas/PDF requires explicit hex colors) vs normal UI components (`builder-cms-panel`, `ExtensionWebStoreModal`, `gastronomy-pantry-hub`, etc.) where design tokens are mandatory (`W10–W11`).
4. **`C09` Surface Shadows (`9` occurrences):** Inspect `ExtensionWebStoreModal.tsx:368` and `gastronomy-pantry-hub.tsx` (lines 937, 1087, 1334, 1417) — verify whether non-overlay surfaces violate `L04`/`DL-09`.
5. **Browser Runtime Visual Verification (`W10`):** Chromium (`1228` in `ms-playwright` + Chrome/Edge binaries present on host) has NOT yet been run across `390x844` mobile & `1280x800` desktop viewports with reload and console inspection in this W00 baseline -> execute real headless preview verification in `W10`.
