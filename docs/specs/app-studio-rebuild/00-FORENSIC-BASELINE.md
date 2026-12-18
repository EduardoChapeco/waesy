# Onda 0 — Auditoria Forense & Baseline do App Studio e App Oficial

- **Data:** 2026-12-17
- **Branch:** `feat/apple-inputs-e2e-waves-dec667`
- **Commit HEAD:** `5f0ca12225a6848fc587a2d039eafa2eadf98c52`
- **Worktree:** Sujo (alterações locais pré-existentes em outros módulos + refatoração parcial local anterior em `branded-app/*`, preservadas sem reset destrutivo)
- **Referências Visuais Auditadas (`drive-download-20261217T203010Z-1-001`):** 41 ativos inspecionados (CVC Discovery Home + Minhas Viagens, Wix Branded App Studio + Theme/Layout + Global Button Designer + Editor X Quick Add + Harmony AI Generation, Uber Service Flow + Map/Sheet + QR Ticket, PassHub Portal/Dashboard + Quoter, Passabot Link Stack, Voll Duty of Care).

---

## 1. Classificação Forense das Hipóteses (Confirmado / Refutado / Não Verificado)

| # | Hipótese (Seção 1 Master Spec) | Estado | Evidência Real (Arquivo:Linha) |
|---|---|---|---|
| H1 | Gangorra OmniEditor integrado (DEC-611/614) e removido (DEC-627/628) | **CONFIRMADO** | `docs/design/DECISIONS.md` (DEC-611/614 vs DEC-627/628); `src/services/branded-app-native-studio.test.ts` bloqueia qualquer referência a `OmniPageRenderer`/`BuilderAddPanel3Col`/`experience_documents`. |
| H2 | 76+ IDs de seções com dezenas colapsadas em renderizadores genéricos | **CONFIRMADO (84 IDs)** | `src/lib/branded-app-sections-registry.ts` declara **84** tipos. 5 tipos de produto (`product_rail`, `product_grid`, `curated_hits_rail`, `category_items`, `collection_items`) caem no default de `app-sections-renderer.tsx`; diversos tipos de `native-section-views.tsx` / `renderers/*` ainda carecem de persistência BFF real (`contact_form`, `newsletter_capture`, `booking_calendar`) ou edição de filhos/itens com imagem individual. |
| H3 | Precedência de `renderNativeAppSectionView` sobre blocos ricos (`landing_hero_immersive`) | **CONFIRMADO (mitigado localmente)** | `app-sections-renderer.tsx` chamava `renderNativeAppSectionView` antes dos 8 blocos `Landing*`; na edição local anterior `native-hero-views.tsx` passou a retornar `null` para `landing_hero_immersive`, mas ainda há 2 dispatchers paralelos (`native-section-views.tsx` + `switch` de 2.888 linhas em `app-sections-renderer.tsx`) em vez de 1 registry exaustivo. |
| H4 | Monólitos de ~2.600–3.400 linhas | **CONFIRMADO** | `src/services/branded-app.functions.ts` (**3.433 LOC**), `src/components/branded-app/branded-app-workspace-editor.tsx` (**2.898 LOC**, **54 `useState`**, 2 `useEffect`), `src/components/branded-app/app-sections-renderer.tsx` (**2.888 LOC**), `src/components/branded-app/branded-app-shell.tsx` (**2.169 LOC**, **29 `useState`**, 5 `useEffect`), `src/lib/branded-app-sections-registry.ts` (**2.032 LOC**). |
| H5 | `themeColor` sem propagar `--primary` / `surfaceStyle` ignorado / Portais fora do escopo | **CONFIRMADO PARCIALMENTE** | Edição local anterior adicionou `computeBrandedAppCssVars` em `branded-app-shell.tsx`, porém **Portais Radix (`Dialog`, `Sheet`, `Popover`) montam em `document.body` fora do container `<div style={themeVars}>`** — portanto modais/drawers do app continuam perdendo `--primary`/`--background`/`--card` do tenant! E `surfaceStyle` só diferencia 3 valores (`clean`/`flat`/`elevated`), faltando `outlined`, `editorial` e `dark_luxury`, além de light/dark explícito e botões globais. |
| H6 | Ausência de IA real (botão "Assistente IA" abria catálogo) | **CONFIRMADO (parcialmente conectado localmente)** | Antes da edição local, `BrandedAppAiPanel` era só um CTA "Abrir Catálogo de Seções". Localmente foi criado `app-ai-architect.functions.ts` (`executeUnifiedAiCall`), porém ainda sem preview de runtime real em sessão temporária, sem diff visual de mudanças, sem aplicação parcial e sem validação contra o novo `AppDocument`. |
| H7 | Aplicar template não atualizava `navigationTabs`/`template_id` atomicamente | **CONFIRMADO** | No código original, `applyTemplate` só substituía seções da aba ativa sem atualizar `templateId`, `navigationTabs`, `headerStyle` ou `bottomNavStyle` de forma transacional undoable com preview de impacto. |
| H8 | Fontes de verdade concorrentes + perda de performance + serialização inteira por tecla | **CONFIRMADO** | `branded-app-workspace-editor.tsx` mantém **54 `useState`** no componente raiz. Cada tecla em um input dispara re-render global, reconstrói `liveBundle` (incluindo os 15 datasets!), remove e readiciona `window.addEventListener("message")` em `branded-app-device-stage.tsx:181-221`, e dispara `postMessage` serializando o `liveBundle` inteiro! |
| H9 | Vazamento de UI administrativa (`Modo Campo`) e dados do dono no preview | **CONFIRMADO (CRÍTICO)** | `branded-app-shell.tsx:192-199` executa `getClientStorePortalSummaryFn` **mesmo quando `isPreview === true`**. Como o proprietário está logado como `owner`, `isFieldRep` vira `true` (`branded-app-shell.tsx:216-220`) e linhas `233-243` **injetam à força a aba `Modo Campo` no preview do app público**! |
| H10 | Protocolo `postMessage` inseguro e sem versionamento/PATCH | **CONFIRMADO** | `app.preview.$slug.tsx:72-102` valida `event.origin`, mas **NÃO valida `event.source === window.parent`**, não possui nonce/versão/seq/ACK/PATCH, e o `loader` de `/app/preview/$slug` não exige autenticação nem header `no-store`. |
| H11 | Service Worker misturando cache de `/app/preview/` com app público | **CONFIRMADO** | `public/sw.js:14,21` extrai `<slug>` de `/app/preview/<slug>` para o mesmo cache `waesy-app-runtime-<slug>` do app público, e `isAdminRoute` (`164-172`) não exclui `/app/preview/`. |
| H12 | Ausência de Draft vs Published + escrita não-transacional | **CONFIRMADO** | `saveBrandedAppConfigAndSectionsFn` (`branded-app.functions.ts:3134-3327`) sobrescreve diretamente `store_pwa_configs` (público) e executa DELETE + loop sequencial de N `update`/`insert` em `store_page_sections` fora de transação SQL (sem snapshot imutável, sem rascunho separado, sem controle otimista de revisão/concorrência multiaba). |
| H13 | BFF carrega todos os 27 queries / 15 datasets em qualquer tela | **CONFIRMADO** | `getPublicBrandedAppBySlugFn` (`branded-app.functions.ts:498-625`) dispara **27 queries paralelas** incondicionalmente no loader, independentemente das telas/blocos ativos. |
| H14 | Ausência de Editor de Botões/ServiceTiles com upload individual por item (P0 CVC) | **CONFIRMADO** | `BrandedAppSectionInspector` não permite criar `ButtonElement`/`ServiceTile` com upload de imagem/ilustração própria independente por item, crop/focal point, contain/cover, orientação, estilo de botão global vs local e `AssetRef` por ID. |
| H15 | Remontagem do `<iframe>` em mudanças de props | **REFUTADO (para edições de texto)** / **CONFIRMADO (para troca `app` ↔ `splash`)** | `branded-app-device-stage.tsx:505` usa `src={previewUrl}` estável (sem `key` mutável), logo edições de texto não desmontam o `<iframe>` em si, mas alternar `previewMode === "splash"` desmonta completamente o `<iframe>`, e toda tecla ainda substitui o `liveBundle` inteiro dentro do iframe causando re-render completo do `BrandedAppShell`. |
| H16 | Medição de Profiler em browser real & Baseline SSR `dist/_worker.js/index.js` | **NÃO VERIFICADO (nesta captura)** | `dist/_worker.js/index.js` não está compilado no diretório atual (`NOT_BUILT`). Será medido nos gates de build das ondas. |

---

## 2. Call Graph Atual do Renderer & Fluxo de Dados

```
[Studio: /workspace/configuracoes/pwa]
  └─ BrandedAppWorkspaceEditor (2.898 LOC, 54 useState, 0 granular store)
       ├─ useQuery(getWorkspaceBrandedAppSetupFn) -> setup (store + appConfig + sections + 15 datasets)
       ├─ BrandedAppDeviceStage (573 LOC)
       │    └─ postMessage(WAESY_APP_PREVIEW_STATE, FULL liveBundle on every keystroke)
       │         └─> <iframe src="/app/preview/$slug">
       │               └─ BrandedAppPreviewRoute (250 LOC, sem auth/nonce/event.source)
       │                    └─ BrandedAppShell (2.169 LOC, 29 useState)
       │                         ├─ getClientStorePortalSummaryFn (VAZA isFieldRep/Modo Campo!)
       │                         ├─ computeBrandedAppCssVars (só no root div; Portals escapam!)
       │                         ├─ Header (4 estilos hardcoded)
       │                         ├─ AppSectionsRenderer (2.888 LOC)
       │                         │    ├─ renderNativeAppSectionView (548 LOC)
       │                         │    │    ├─ native-hero-views.tsx (818 LOC)
       │                         │    │    ├─ native-showcase-views.tsx (842 LOC)
       │                         │    │    └─ native-interactive-views.tsx (748 LOC)
       │                         │    └─ Mega switch de 60+ cases + 8 Landing* blocks
       │                         └─ BrandedAppBottomNav (119 LOC)
       └─ Save Manual -> saveBrandedAppConfigAndSectionsFn (sobrescreve produção sem draft/tx)
```

---

## 3. Matriz de Capacidades Existentes a Preservar (Zero Regressão)

| Capacidade | Localização Atual | Teste / Contrato Atual | Estratégia na Reconstrução |
|---|---|---|---|
| Rota pública `/app/$slug` + SSR head + manifest dinâmico | `src/routes/app.$slug.tsx` | `branded-app-isolation-e2e.test.ts` | Preservar rota fina; consumir `AppRenderer` canônico + `ThemeEngine` |
| Rota `/app/preview/$slug` | `src/routes/app.preview.$slug.tsx` | `branded-app-wix-studio-ota.test.ts` | Preservar rota; evoluir para protocolo bridge v2 + auth + `no-store` |
| Rota `/workspace/configuracoes/pwa` | `src/routes/workspace.configuracoes.pwa.tsx` | `branded-app-native-studio.test.ts` | Preservar rota; montar novo Workstation modular (client-only SSR shim) |
| Isolamento Zero Omni (`OmniEditor` proibido) | `branded-app-native-studio.test.ts` | 100% mantido | Zero import de `OmniPageRenderer`, `BuilderAddPanel3Col`, `experience_documents` |
| Portal do Cliente 9 dimensões + Magic Link + `#CLI` | `app-client-portal-tab.tsx`, `branded-app.functions.ts` | `branded-app.test.ts`, `branded-app-zero-trust-security.test.ts` | Preservar integralmente; isolar de preview público |
| Cotador OTA multi-quartos + `TravelQuoteModal` | `TourismDynamicSearchPanel`, `travel-quote-modal.tsx` | `branded-app-wix-studio-ota.test.ts` | Preservar e conectar via Actions tipadas |
| Checkout in-app + Chat direto + Service Booking + Ticket Purchase | `app-checkout-sheet.tsx`, `app-direct-chat-drawer.tsx`, `app-service-booking-sheet.tsx` | `branded-app-isolation-e2e.test.ts` | Preservar; incluir modais/sheets no escopo CSS do `ThemeEngine` |
| 15 Datasets BFF tenant-scoped + RLS `FORCE` + `store-assets` sem SVG | `branded-app.functions.ts`, migrations | `check:bff`, `branded-app-zero-trust-security.test.ts` | Preservar RLS e BFF; introduzir descriptors e seleção por tela |
| Realtime sync + Service Worker particionado | `use-store-app-realtime.ts`, `public/sw.js` | `branded-app-isolation-e2e.test.ts` | Preservar e corrigir exclusão de `/app/preview/` no SW |
| SSR Worker Budget `< 24.5 MB` | `vite.config.ts` (`SSR_CLIENT_ONLY_COMPONENTS`) | `npm run build` | Shimmerizar 100% de `src/features/branded-app/editor/*` fora do SSR |

---

## 4. Baseline de Scripts & Quality Gates Verificados

| Script / Gate | Comando Real | Status Baseline | Observação |
|---|---|---|---|
| Testes unit/contract branded-app | `npx.cmd vitest run src/services/__tests__/branded-app-total-refactor.test.tsx src/services/branded-app-native-studio.test.ts src/services/branded-app-wix-studio-ota.test.ts src/services/branded-app-zero-trust-security.test.ts src/services/branded-app.test.ts src/services/branded-app-isolation-e2e.test.ts` | **PASS (6 suites / 82 tests)** | Base funcional atual antes das Ondas 1–9 |
| BFF Table Contracts | `npm.cmd run check:bff` | **PASS** | 741 migrations, 920 tables, 0 missing |
| Tokens Sync | `npm.cmd run check:tokens` | **PASS** | 173/173 W3C DTCG tokens |
| Types SSOT | `npm.cmd run check:types-ssot` | **PASS** | 0 duplicated types |
| Circular Dependencies | `npm.cmd run check:cycles` | **PASS** | 0 circular deps |
| Interactive Buttons AST | `npm.cmd run audit:buttons` | **PASS** | 11.543 controls, 0 P0/P1/P2 |
| Design Lint | `node scripts/design-lint.mjs` | **0 violações em `branded-app`** | 29 P1s pré-existentes fora de escopo (`components/tourism`, `routes/workspace`) |
| Typecheck & Build SSR | `npm.cmd run typecheck` / `npm.cmd run build` | **PENDENTE DE MEDIÇÃO PÓS-ONDA** | Executado ao fechar cada marco crítico |
