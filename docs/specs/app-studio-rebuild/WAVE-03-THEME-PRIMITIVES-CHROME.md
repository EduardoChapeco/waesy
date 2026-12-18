# Onda 3 — SPEC EARS: Theme Engine (Root + Portais), Primitives P0 (`ButtonElement`/`ServiceTile`) e 6 Variantes de Chrome

## Requisitos EARS
- **REQ-W3-01:** When `theme.primaryColor`, `theme.mode` (`light`/`dark`), `theme.surfaceStyle` (`flat`/`clean`/`outlined`/`elevated`/`editorial`/`dark_luxury`), or `theme.buttons` changes, `resolveAppThemeTokens` shall deterministically compute all semantic CSS variables (`--primary`, `--primary-foreground`, `--background`, `--foreground`, `--card`, `--popover`, `--border`, `--ring`, `--app-btn-*`) identically in SSR, Preview, and Runtime.
- **REQ-W3-02:** When a modal, dialog, sheet, or popover opens inside the Branded App runtime, `AppThemeScope` shall mount portals inside a theme-scoped container so dialogs inherit 100% of tenant CSS variables without leaking into the Studio.
- **REQ-W3-03:** When `theme.primaryColor` and `theme.backgroundColor` fail WCAG 2.2 AA contrast (< 4.5:1 normal text or < 3:1 controls), `resolveAppThemeTokens` shall expose explicit contrast warnings and suggested accessible colors without silently mutating the brand color.
- **REQ-W3-04:** When rendering `ButtonElement` or `ServiceTile` with an independent `imageAssetId`/`imageUrl`, the component shall display the uploaded raster image (`contain`/`cover`, `focalPoint`, `aspectRatio`, `orientation`, zero multicolor recoloring, stable layout on load/error, accessible name, min 44px touch target).
- **REQ-W3-05:** When `chrome.variant` is changed across the 6 structural variants (`compact`, `cover_profile`, `immersive_bleed`, `discovery_greeting`, `editorial_typo`, `minimal_detail`), `AppChromeHeader` shall render the distinct structural anatomy for each variant and emit `data-app-chrome="header"` for click-to-edit selection.
- **REQ-W3-06:** When running in preview mode (`isPreview === true`), `BrandedAppShell` shall never fetch the owner's staff portal or inject administrative tabs (`Modo Campo`), and `public/sw.js` shall never cache `/app/preview/*` inside the public tenant runtime cache.

## Arquivos no Escopo
- `src/features/branded-app/theme/theme-engine.ts`
- `src/features/branded-app/runtime/primitives/AppPrimitives.tsx`
- `src/features/branded-app/runtime/chrome/AppChromeHeader.tsx`
- `src/components/branded-app/branded-app-shell.tsx` (correção cirúrgica vazamento preview/Modo Campo)
- `public/sw.js` (exclusão cirúrgica de `/app/preview`)
- `src/styles.css` (suporte às 6 variantes de `data-surface-style`)
- `src/features/branded-app/tests/wave-03-theme-primitives-chrome.test.tsx`
