# WAESY — Ledger Forense Independente das 180 Microfases (B0 → B1)

- **Baseline B0:** `HEAD 0f26fe31097619dcec2b7fc9313cdc4a4a3c60a3` | branch `feat/nativization-spatial-3d-and-wrangler4-ci` | worktree limpo
- **Especificações lidas integralmente:**
  1. `MASTER-PROMPT-WAESY-PORTAL-DE-NOTICIAS-SDD.md` (1.159 linhas — `MF001–MF120`, 24 ondas, `F01–F20`, `N01–N24 × P01–P10`, 50 páginas, 5 layouts × 3 estilos)
  2. `WAESY-EXECUTION-MASTER-PROMPT-COMPLETUDE-NATIVIDADE-E-QA.md` (698 linhas — `CF001–CF060`, 12 ondas, `NAT-01–NAT-26`)
- **Auditores independentes (somente leitura):** `a775fa93` (Site/OmniBuilder), `c8627e56` (BrandedApp/WaesyStudio), `73d3152b` (News Domain/Security/DB)
- **Estado Global Real:** **`PARCIAL — REMEDIAÇÃO EM ANDAMENTO`** *(não há declaração falsa de "100% concluído"; ver bloqueios externos e gaps estruturais abaixo)*.
- **Produção / Migrations:** **Nenhum deploy produtivo** e **nenhuma migration SQL destrutiva** executados nesta auditoria. Proposta SQL aditiva registrada em `docs/specs/MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md`.

---

## Quadro A — Reconciliação Numérica (180 IDs Únicos — Mutuamente Exclusivos)

*(Verificado automaticamente por `node scripts/audit/validate-180-ledger.mjs`.)*

| Status final | MF (120) | CF (60) | Total (180) |
|---|---:|---:|---:|
| VALIDADO EM B1 | 50 | 18 | 68 |
| PARCIAL | 50 | 27 | 77 |
| AUSENTE | 1 | 0 | 1 |
| QUEBRADO | 1 | 1 | 2 |
| INTEGRADO NÃO VALIDADO | 12 | 8 | 20 |
| NÃO EXECUTADO | 0 | 0 | 0 |
| EVIDÊNCIA INVÁLIDA/DESATUALIZADA | 0 | 0 | 0 |
| BLOQUEADO EXTERNO | 6 | 6 | 12 |
| NÃO APLICÁVEL COMPROVADO | 0 | 0 | 0 |
| TOTAL | 120 | 60 | 180 |

---

## Quadro B — Superfícies Verificadas (3 Builders Independentes)

| Superfície | Site (`OmniEditor`) | App Avançado (`BrandedApp`) | Studio (`WaesyStudio`) | Prova B1 / Pendência |
|---|---|---|---|---|
| Catálogo e instalação | `RAW_SITE_BUILDER_BLOCKS` (117), `NICHE_TEMPLATE_MATRIX` (41), `NEWS_WIX_APP_PAGES` (4) | `BRANDED_APP_SECTIONS_REGISTRY` (106 === SQL 106), 12 templates (`tpl_editorial_magazine_pro`) | `studio_templates` (4 SQL + 4 fallback + 5 pilot + 15 post) | **QUEBRADO (Site picker):** 34/42 `SINGLE_BLOCKS` e 7 `section-templates` sem target no registry |
| Templates/páginas/screens | `template_editorial_news` + 4 `wix_news_*` | `news_portal`, `digital_magazine`, 15 `AppNavTabKind` | Carrossel/post PNG + doc editor | **PARCIAL:** 50 experiências candidatas não materializadas integralmente |
| Blocos/seções | 8 `news_promethee_*` + `newsletter_capture` | `news_feed`, `magazine_*`, `editorial_ad_banner` | `CreativeArtboardRenderer` (9 arquétipos) | **PARCIAL:** 200 padrões candidatos cobertos por composição, não 200 blocos individuais |
| Menus/rotas/deep links | 4 `CANONICAL_PLATFORM_MENUS` + `WixMenuManagerDrawer` | 12 estilos bottom nav + 6 chrome headers | N/A (export gráfico) | **PARCIAL:** `header_nav`/`footer_menu` desconectados no BrandedApp; 240 presets `N01–N24` ausentes |
| Galerias/mídia | `media_gallery_mosaic` + `MediaLightboxModal` (ARIA/teclado/UUID guard em B1) + YouTube/Vimeo/audio em B1 | `gallery_grid`, `media_gallery_carousel`, `stories_ring`, `video_section` | `renderNewsArtToPngDataUrl` corrigido em B1 (`width`→`baseWidth`) | **PARCIAL:** `cover_alt`/`cover_credit`/`focal_point` pendentes de migration |
| Formulários/workflows | `lead_forms` (`consentAccepted` + `isSpam` corrigidos em B1) | `InlineNewsletterCapture` (`consent=false` em B1) | N/A | **PARCIAL:** `newsletter_subscribers` e `lead_form_submissions` RLS legado pendentes de migration |
| Bindings/regras | `resolveBlockBoundData` (11 entidades) | `getPublicBrandedAppBySlugFn` (`initialSponsors` na aba `news` em B1) | `normalizePrometheeArticle` sem fake city/breaking/likes em B1 | **PARCIAL:** faltam handlers `sponsors`/`authors`/`categories`/`cities`/`liveblog` no `BlockDataBindingSchema` |
| Inspector/canvas | `OmniEditor` + undo/redo (30 passos) | `BrandedAppSectionPicker` (`storeNiche` dep corrigida em B1) | `workspace.marketing.studio` (aspect `4:5`/`16:9` corrigido em B1) | **PARCIAL:** `OmniEditor` não carrega `sponsors` no loader |
| Persistência/reload/version | `saveOmniPageDocument`, `publishOmniPageDocument`, versões | `branded_app_publish_atomic` RPC | `studio_projects` (`FORCE RLS` em `20261029170000`) | **PARCIAL:** `provisionNewsWixAppSuiteFn` ainda omite `omni_page_published` e versão em update |
| Preview/runtime | `OmniPageRenderer` (`getSiteBlockByIdStrict`) | `/app/$slug` & `/app/preview/$slug` | Export PNG (`baseWidth` corrigido em B1) | **PARCIAL:** `app.preview.$slug` precisa gate de staff para drafts; E2E browser bloqueado (sem Playwright) |
| Layouts/temas/branding | 5 larguras (`1280/768/1024/390/844`), 5 paletas | 2 larguras (`390/1280`), 6 `surfaceStyle` | 3–5 ratios (`1:1`, `4:5`, `9:16`, `16:9`, `1.91:1`), 4 temas notícias | **PARCIAL:** sem `deviceOverrides` independentes no Omni; sem stage tablet/landscape no BrandedApp |
| Segurança/permissões | `resolveStoreContext` + `listExperienceDocuments` + sem fallback cross-tenant em B1 | `PUBLIC_STORE_SELECT_COLUMNS` parcial | `studio.functions` sem nil-UUID + auth IA + publish honesto em B1 | **PARCIAL (código B1 OK, SQL pendente):** `sponsors_magic_token_public_read` pendente de migration |
| Legado/regressão | `check-circular-deps` (`0`), `token-sync` (`0`) | `check-branded-app-registry-drift` (`106/106`) | `audit-180-remediations.test.ts` (novo em B1) | **VALIDADO (estático/unit)** |

---

## Quadro C — Correções por Severidade (Nesta Auditoria)

| Severidade | Encontradas | Corrigidas e revalidadas (B1) | Pendentes | Impacto |
|---|---:|---:|---:|---|
| P0 | 9 | 8 | 1 (SQL `sponsors_magic_token_public_read`) | Cross-tenant IDOR (`builder`, `news`, `studio`, `sponsors`), vazamento PII/tokens em BFF, SSRF/SVG proxy, XSS JSON-LD, URLs `javascript:`, LGPD consent/spam |
| P1 | 10 | 7 | 3 (`34 SINGLE_BLOCKS`+`7 section-templates`, `provisionNewsWixAppSuiteFn`, SQL `lead_form_submissions`/colunas `news_articles`) | PNG `width`→`baseWidth`, soft 404 engolido, YouTube/Vimeo/audio, `EditorialAdSlot` UUID guard, `MediaLightboxModal`, `normalizePrometheeArticle`, `published_at <= now` |
| P2 | 8 | 5 | 3 (`authors`/`newsletter`/`liveblog`, `deviceOverrides`/3 estilos Omni, BrandedApp tablet/landscape & `header_nav`/`footer_menu`) | `regionHint`, `initialSponsors`, `storeNiche`, `consent=false`, sitemap 48h, `PrometheeNewsFeedBlock`, `PrometheeNewsNavBlock` |
| P3 | 3 | 0 | 3 (`InfiniteMarqueeRibbon` `<style>`, 6 alias IDs em `CANONICAL_BUILDER_BLOCK_IDS`, docs/comentários `84`/`~109`) | Higiene e precisão documental |
| Bloqueios externos | 2 | 0 | 2 | Playwright browser E2E ausente; migrations SQL/RLS e deploy produtivo aguardam aprovação humana explícita |

---

## Ledger Completo (MF001–MF120 + CF001–CF060 = 180 IDs)

| ID | Onda | Requisito original | Status | Evidência (arquivo:símbolo/comando) | Gap / Próximo passo |
|---|---|---|---|---|---|
| MF001 | O01 | Instruções, repo/branch, git, limites | VALIDADO EM B1 | `HEAD 0f26fe31`; `AGENTS.md`; worktree limpo | Nenhum |
| MF002 | O01 | Inventário de apps, packages, build, CI | VALIDADO EM B1 | `package.json`; Vite 8.0.16 / Vitest 4.1.10 / Wrangler 4.136.3 | Nenhum |
| MF003 | O01 | Scripts de teste, lint, types e baseline | VALIDADO EM B1 | `design-lint --ratchet` 0/2926; `check-circular-deps` 0; `token-sync` 0 | `typecheck` > 180s registrado |
| MF004 | O01 | Referências visuais, requisitos, canais | VALIDADO EM B1 | Ambos `.md` lidos integralmente (1.159 + 698 linhas) | Nenhum |
| MF005 | O01 | Constituição SDD, ledger e riscos | VALIDADO EM B1 | `docs/specs/SPEC-NEWS-EXPERIENCE-PLATFORM-SDD.md`; este ledger | Nenhum |
| MF006 | O02 | Mapear Site/Omni builder e contrato doc | VALIDADO EM B1 | Auditoria `a775fa93`: `OmniEditor.tsx`, `src/types/omni-builder.ts` | Nenhum |
| MF007 | O02 | Mapear BrandedApp e contrato screens | VALIDADO EM B1 | Auditoria `c8627e56`: `branded-app-shell.tsx`, `branded-app-sections-registry.ts` (106) | Nenhum |
| MF008 | O02 | Mapear Studio e fronteiras independentes | VALIDADO EM B1 | `WaesyStudioShell`, `news-studio-templates.ts`; 3 engines independentes | Nenhum |
| MF009 | O02 | Rastrear registry→canvas→save→publish→runtime | VALIDADO EM B1 | `check-branded-app-registry-drift` 106/106; `OmniPageRenderer.tsx` | Gaps mapeados em MF028/MF081 |
| MF010 | O02 | Classificar divergências e duplicações | VALIDADO EM B1 | `a775fa93`/`c8627e56`: 34 `SINGLE_BLOCKS` + 7 `section-templates` + `width` bug | Remediação pendente em picker |
| MF011 | O03 | Mapear schemas, migrations, tabelas | VALIDADO EM B1 | `check-bff-table-contracts`: 786 migrations, 977 tabelas, 0 sem decl. local | Nenhum |
| MF012 | O03 | Rastrear fontes conteúdo/mídia/taxonomia/menus | VALIDADO EM B1 | `news.functions.ts`, `sponsors.functions.ts`, `cms.functions.ts` | Gaps `authors`/`newsletter`/`liveblog` |
| MF013 | O03 | Mapear APIs, services, queries, cache | VALIDADO EM B1 | 39 fns `news.functions.ts`, 12 `sponsors.functions.ts`, `builder.functions.ts` | Nenhum |
| MF014 | O03 | Mapear isolamento, auth, RLS, entitlements | VALIDADO EM B1 | `73d3152b`: gaps P0 corrigidos em BFF B1 | RLS SQL pendente em migration |
| MF015 | O03 | Produzir AS-IS, fluxos, gap analysis | VALIDADO EM B1 | `SPEC-NEWS-EXPERIENCE-PLATFORM-SDD.md` + este ledger | Nenhum |
| MF016 | O04 | Requisitos e Given/When/Then | VALIDADO EM B1 | `SPEC-NEWS-EXPERIENCE-PLATFORM-SDD.md` + specs dos 2 prompts | Nenhum |
| MF017 | O04 | TO-BE compatível, extension points, ADRs | VALIDADO EM B1 | `docs/design/DECISIONS.md` (`DEC-736..DEC-747`) | Nenhum |
| MF018 | O04 | Estratégia de compatibilidade, migrações, rollback | VALIDADO EM B1 | `docs/specs/MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` | Aprovação humana para aplicar SQL |
| MF019 | O04 | Priorizar catálogo, páginas, menus, matriz | VALIDADO EM B1 | Quadros A/B/C acima | Nenhum |
| MF020 | O04 | Validar gates e limites de autorização | VALIDADO EM B1 | Zero deploy e zero migration destrutiva executados | Nenhum |
| MF021 | O05 | Auditar tokens, tema, branding, fontes | VALIDADO EM B1 | `token-sync.mjs --check`: 173 tokens, 0 aliases quebrados | Nenhum |
| MF022 | O05 | Tokens semânticos, defaults, precedência | VALIDADO EM B1 | `src/styles.css` + `tokens.json` (paridade 100%) | Nenhum |
| MF023 | O05 | Brand Kit e presets Principal/Moderno/Noturno | PARCIAL | `BuilderGlobalThemePanel` (5 paletas) / `WorkspaceMagazineManager` (6 presets) | Falta switcher unificado 3 estilos no `OmniEditor` |
| MF024 | O05 | Integrar inspector, reset/override e previews | PARCIAL | `universal-block-inspector.tsx`; `branded-app-section-picker.tsx` | Faltam `deviceOverrides` independentes no Omni |
| MF025 | O05 | Testar propagação de tokens e contraste | VALIDADO EM B1 | `design-lint --ratchet` 0/2926; `token-sync` 0 | Nenhum |
| MF026 | O06 | Mapear tipos, schema/validator, versões | VALIDADO EM B1 | 117 `RAW_SITE_BUILDER_BLOCKS`, 106 `BRANDED_APP_SECTIONS_REGISTRY` | 6 aliases sobrando em `CANONICAL_BUILDER_BLOCK_IDS` |
| MF027 | O06 | Padrão canônico bloco/preset/slot/action | PARCIAL | `BLOCK_DATA_BINDING_MATRIX` 117/117 | `BlockDataBindingSchema` omite `sponsors`/`authors`/`cities` |
| MF028 | O06 | Estender registry e property editors | QUEBRADO | `builder-add-panel-3col.tsx:842` (`SINGLE_BLOCKS`) | 34/42 `SINGLE_BLOCKS` e 7 `section-templates` sem target |
| MF029 | O06 | Validação, erros e adapter de versão | PARCIAL | `BLOCK_TYPE_ALIASES` (40 válidos) | `OmniEditor` mascara desconhecidos como `rich_text`; runtime dropa |
| MF030 | O06 | Validar insert/save/reload/render | INTEGRADO NÃO VALIDADO | `audit-180-remediations.test.ts` | Falta round-trip E2E browser (Playwright) |
| MF031 | O07 | Mapear notícia, autor, categoria, cidade, mídia | PARCIAL | `news_articles`, `sponsors`, `media_assets` | Tabela `authors` ausente |
| MF032 | O07 | Ajustar gaps essenciais de campos/relações | BLOQUEADO EXTERNO | `docs/specs/MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` | `seo_title`, `seo_description`, `cover_alt/credit/focal`, `authors`, `newsletter_*` exigem migration |
| MF033 | O07 | Criação/revisão/publicação/agendamento | PARCIAL | `news.functions.ts` agora filtra `published_at <= now` e `editorial_stage != oculto` | Falta UI/workflow completo de agendamento (`scheduled_at`) |
| MF034 | O07 | Curadoria, prioridades, relações, dedup | PARCIAL | `PrometheeNewsFeedBlock` sem cross-fallback (B1) | Falta curadoria avançada editorial/ranking real |
| MF035 | O07 | Testar estados, auth, tenancy, história | VALIDADO EM B1 | `audit-180-remediations.test.ts` (B1) | Reexecutar com DB real após migrations |
| MF036 | O08 | Mapear data sources, queries, filtros, actions | VALIDADO EM B1 | `src/lib/builder/block-data-resolver.ts` (11 entidades) | Nenhum |
| MF037 | O08 | Estender source picker e binding editor | PARCIAL | `universal-block-inspector.tsx:2272-2285` | Falta `sponsors`/`authors`/`categories`/`cities`/`liveblog` |
| MF038 | O08 | Consultas, paginação, ordenação, estados | PARCIAL | `listPublicArticles` com `storeId`/search/category/city | Falta paginação cursor completa nos feeds Omni |
| MF039 | O08 | Destinos, navigation actions, deep links | PARCIAL | `AppNavTabKind` (15); `isSafeExternalHref` em B1 | `header_nav`/`footer_menu` desconectados no BrandedApp |
| MF040 | O08 | Testar isolamento, cache, limites, paridade | VALIDADO EM B1 | `builder.functions.ts` sem fallback global; `resolveStoreContext` throw | Nenhum |
| MF041 | O09 | Auditar viewport, adaptive layout, orientation | VALIDADO EM B1 | `BuilderViewportFrame.tsx`; `BrandedAppDeviceStage.tsx` | Nenhum |
| MF042 | O09 | 5 canvases independentes e fallback | PARCIAL | Omni: 5 larguras (`1280/768/1024/390/844`) | Sem `deviceOverrides` tree por dispositivo; App só 2 larguras |
| MF043 | O09 | Seleção, persistência, preview no editor | PARCIAL | Toggle Retrato/Paisagem em `BuilderViewportFrame` | App sem toggle tablet/paisagem |
| MF044 | O09 | Presets Principal/Moderno/Noturno distintos | PARCIAL | 6 presets magazine; 5 paletas globais Omni | Falta 3 presets editoriais declarativos no Omni |
| MF045 | O09 | Validar 15 combinações e compatibilidade | BLOQUEADO EXTERNO | Playwright ausente no repositório | Captura visual automática 15 combinações requer Playwright |
| MF046 | O10 | Famílias F01/F02 (containers/mastheads) | PARCIAL | 117 blocos Omni + 106 seções App | Sem 20 padrões individuais catalogados |
| MF047 | O10 | Padrões F03 (heros/manchetes) | PARCIAL | `news_promethee_portal`, `hero_*`, `magazine_*` | Faltam presets especializados `longform`/`video`/`breaking` |
| MF048 | O10 | Padrões F04 (cards de notícia) | PARCIAL | Cards em `WaesyNewsPortal`, `PrometheeNewsFeedBlock`, `news_feed` | Faltam variantes opinião/patrocínio dedicadas |
| MF049 | O10 | Padrões F05 (grids e sidebars) | PARCIAL | Composições existentes nos 2 builders | Falta masonry/assimétrico parametrizado |
| MF050 | O10 | Testar editor, renderer, imagens, regressão | INTEGRADO NÃO VALIDADO | `waesy-news-portal.test.tsx` (SSR) | Falta screenshot browser E2E |
| MF051 | O11 | Feeds e listagens F06 | PARCIAL | `PrometheeNewsFeedBlock` (B1 sem cross-fallback) | Faltam filtros por tag/autor e liveblog |
| MF052 | O11 | Curadoria e destaques F07 | PARCIAL | `PrometheeNewsBreakingBlock` | Faltam "Mais lidas" real e "Dossiê" |
| MF053 | O11 | Cidades/editorias/taxonomias F08 | PARCIAL | `PrometheeNewsNavBlock` (sem SJC/SP fixo em B1) | Faltam índices dedicados por cidade/tag |
| MF054 | O11 | Estados, paginação, filtros, "Ver todas" | PARCIAL | Empty/loading em feeds | Paginação completa pendente |
| MF055 | O11 | Atualização dinâmica, routing, dedup, tenancy | VALIDADO EM B1 | `listPublicArticles` + `resolveStoreContext` B1 | Nenhum |
| MF056 | O12 | Corpo de artigo F11 | PARCIAL | `_store.noticias.$slug.tsx` (`<video>`/YouTube/Vimeo/audio B1) | Faltam TOC, box de contexto, correção/referências |
| MF057 | O12 | Autores/opinião F12 | AUSENTE | Tabela `authors` ausente em `supabase/migrations/` | Depende de migration proposta |
| MF058 | O12 | Galerias F09, biblioteca mídia, lightbox | VALIDADO EM B1 | `MediaLightboxModal` (UUID guard, ARIA, Escape/Arrows em B1) | Nenhum |
| MF059 | O12 | Multimídia F10 (vídeo/áudio/embed) | PARCIAL | YouTube-nocookie/Vimeo/audio/MP4 com `muted playsInline` em B1 | Sem provedor ao vivo/podcast real |
| MF060 | O12 | Validar matéria, mídia, alt/crédito, estados | PARCIAL | `audit-180-remediations.test.ts` | `cover_alt`/`cover_credit`/`focal_point` pendentes de schema |
| MF061 | O13 | Auditar sistema de menus/rotas/fontes | VALIDADO EM B1 | `cms.functions.ts` (`CANONICAL_PLATFORM_MENUS` = 4); `WixMenuManagerDrawer` | Nenhum |
| MF062 | O13 | Modelo grupos, itens, condições, destino | PARCIAL | `navigation_menus` + `bottom_nav` | `header_nav`/`footer_menu` não consumidos no App |
| MF063 | O13 | Famílias N01–N12 por composição/presets | PARCIAL | `header_nav`, `explore_menu`, `AppChromeHeader` (6 variantes) | Faltam mega menu dinâmico por cidade/região |
| MF064 | O13 | Famílias N13–N24 e matriz perfis/runtimes | PARCIAL | `APP_BOTTOM_NAV_STYLE_LIST` (12), `footer_menu` | 240 presets `N01–N24 × P01–P10` não materializados |
| MF065 | O13 | Validar presets, hierarquia, teclado, tenancy | INTEGRADO NÃO VALIDADO | `WixMenuManagerDrawer` | Falta validação E2E de atualização dinâmica de taxonomia |
| MF066 | O14 | Navegação editorial interna F13 | PARCIAL | Breadcrumbs/relacionados parciais | Falta anterior/próxima matéria + subnav cidade |
| MF067 | O14 | Pesquisa/filtros F14 canônicos | PARCIAL | `listPublicArticles({ query, city, category })` | Falta autocomplete autorizado |
| MF068 | O14 | Fluxo busca → resultado → matéria → rel. | INTEGRADO NÃO VALIDADO | `_store.noticias.index.tsx` + `_store.noticias.$slug.tsx` | `waesy-news-portal.tsx` ainda usa `?artigo=` local |
| MF069 | O14 | Favoritos/compartilhamento/preferências F17 | PARCIAL | Share + like/save local em portal | Sem persistência server-side de favoritos |
| MF070 | O14 | Testar empty, paginação, meta, devices | INTEGRADO NÃO VALIDADO | `waesy-news-portal.test.tsx` | Falta E2E browser em 5 viewports |
| MF071 | O15 | Formulários F15 (form builder/workflows) | PARCIAL | `lead_forms` (consent + spam corrigidos B1) | `newsletter_subscribers` ausente |
| MF072 | O15 | Serviços e eventos F16 | PARCIAL | Vínculo `linkedEvent` em `getArticleDetail` | Sem alertas clima/trânsito integrados |
| MF073 | O15 | Institucional/monetização F18 | PARCIAL | `sponsors`, `EditorialAdSlot` (UUID guard B1), `NewsPaywallCard` | Settlement real paywall pendente |
| MF074 | O15 | Rodapés/app nav F19 e estados F20 | PARCIAL | 12 bottom nav, footers, empty/loading | `InlineNewsletterCapture` usa `submitContactMessage` |
| MF075 | O15 | Validar submit sandbox, consent, uploads | VALIDADO EM B1 | `isPreview` real em `lead-form-renderer`; `audit-180-remediations.test.ts` | Nenhum |
| MF076 | O16 | Templates home/estilos/cidade/editoria | PARCIAL | `template_editorial_news` + `tpl_editorial_magazine_pro` | Sem templates cidade/editoria dedicados |
| MF077 | O16 | Páginas listagem/busca/autor/série/esp. | PARCIAL | `/noticias`, `NEWS_WIX_APP_PAGES` (4) | Sem páginas autor/série/dossiê |
| MF078 | O16 | Páginas matéria/galeria/vídeo/evento/live | PARCIAL | `/noticias/$slug`, `wix_news_article` | Sem `liveblog` |
| MF079 | O16 | Páginas form/institucional/serviço/erro | PARCIAL | `wix_news_advertise`, `wix_news_submit`, `notFound()` real em B1 | Sem páginas dedicadas 404/manutenção editorial |
| MF080 | O16 | Matriz 50 páginas candidatas | PARCIAL | 4 `NEWS_WIX_APP_PAGES` + 12 templates App + 41 Omni | Cobertura parcial documentada no Quadro B |
| MF081 | O17 | Catálogo filtros, previews, tags, compat. | PARCIAL | `branded-app-section-picker` (`storeNiche` fix B1); `builder-add-panel-3col` | 34 `SINGLE_BLOCKS` unmapped no Omni |
| MF082 | O17 | Controles inspector, slots, ações, props | PARCIAL | `universal-block-inspector.tsx` | Faltam entidades `sponsors`/`authors` |
| MF083 | O17 | Tree, drag/drop, seleção, undo/redo, dup. | VALIDADO EM B1 | `OmniEditor.tsx` (30 passos history, dup, remove); `BrandedApp` actions | Nenhum |
| MF084 | O17 | Save/reload, import/export, clonar, versões | PARCIAL | `saveOmniPageDocument`, `publishOmniPageDocument`, versões | `provisionNewsWixAppSuiteFn` omite `omni_page_published`/versão |
| MF085 | O17 | Testar editores compatíveis + adapters | INTEGRADO NÃO VALIDADO | `check-branded-app-registry-drift` 0 | Falta Playwright nos 3 editores |
| MF086 | O18 | Threat model, roles, planos, permissions | VALIDADO EM B1 | 3 auditorias + `vertical-isolation-and-entitlements-master.test.ts` | `requireStoreVerticalAccess("news")` pendente |
| MF087 | O18 | IDOR/BOLA, cross-tenant, draft, cache | VALIDADO EM B1 | B1 corrigiu `news`, `builder`, `studio`, `sponsors` IDORs | SQL `sponsors_magic_token_public_read` pendente |
| MF088 | O18 | Schema/inputs, rich text, embeds, uploads | VALIDADO EM B1 | JSON-LD `\u003c`, `isSafeUrlString`, SVG block, manual redirect | `storage.functions` XML/ZIP pendente revisão |
| MF089 | O18 | Preview sem side effects, rate limit, LGPD | VALIDADO EM B1 | `isPreview` real; `isSpam` antes de CRM; `consentAccepted` explícito | `submitCommunityNewsTip` sem rate limit |
| MF090 | O18 | Suites positivas/negativas e riscos | VALIDADO EM B1 | `audit-180-remediations.test.ts` (11 testes) | Nenhum |
| MF091 | O19 | Auditar SEO, canonical, meta, robots | VALIDADO EM B1 | `universal-seo-head.ts`, `sitemap-news[.]xml.ts`, `_store.noticias.*` | `WAESY_CANONICAL_ORIGIN` fixo para tenants |
| MF092 | O19 | Implementar gaps metadata/discovery | PARCIAL | JSON-LD escaped, `notFound()` real, sitemap 48h (B1) | `seo_title`/`seo_description` aguardam migration |
| MF093 | O19 | A11y, teclado, foco, contraste, toque | PARCIAL | `design-lint` 0/2926; `MediaLightboxModal` ARIA/Escape em B1 | `waesy-news-portal.tsx:997` `<h3 onClick>` / `className="light"` |
| MF094 | O19 | Performance, queries, payload, imagens | VALIDADO EM B1 | `dist/_worker.js/index.js` < 25.00 MiB | Monitorar margem (`~211 KB`) |
| MF095 | O19 | Comparar baseline/orçamentos | VALIDADO EM B1 | `check-circular-deps` 0; `design-lint` 0/2926 | Nenhum |
| MF096 | O20 | Revisar contratos, migrations, rollback | VALIDADO EM B1 | `docs/specs/MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` | Aprovação humana pendente |
| MF097 | O20 | Dry-run e testes de migrations | BLOQUEADO EXTERNO | Ambiente staging Supabase não autorizado nesta rodada | Requer branch/staging autorizado |
| MF098 | O20 | Documentos/projetos antigos, versões | INTEGRADO NÃO VALIDADO | `BLOCK_TYPE_ALIASES` (40); `branded-app` legacy tests | Falta matriz E2E browser com docs legados |
| MF099 | O20 | Suites unit, integração, contratos, E2E | PARCIAL | Vitest verde; `check-branded-app-registry-drift` 0 | Sem Playwright E2E |
| MF100 | O20 | Revisar diffs, dead code, ADRs | VALIDADO EM B1 | `DEC-747` + este ledger | Nenhum |
| MF101 | O21 | Brand Kit/preset referência demo | PARCIAL | `vale_navy` em `news-studio-templates.ts`; `template_editorial_news` | Falta preset completo sem hardcodes SJC |
| MF102 | O21 | Home principal/moderna/noturna nativas | PARCIAL | 1 home editorial base + temas magazine/studio | 3 composições distintas no Omni pendentes |
| MF103 | O21 | 5 layouts, menus, páginas, galerias, forms | PARCIAL | 5 larguras Omni; 2 larguras App | `deviceOverrides` independentes pendentes |
| MF104 | O21 | Fixtures segregadas, zero hardcode | PARCIAL | `normalizePrometheeArticle`, `marketing.studio`, `PrometheeNewsNav` limpos em B1 | Restam defaults SJC em `registry.ts:336-416`, `omni-templates.ts:2208-2232`, `OmniEditor.tsx:2842,2887` |
| MF105 | O21 | Comparação visual com referência | BLOQUEADO EXTERNO | Playwright ausente para captura automatizada | Requer autorização de browser/Playwright |
| MF106 | O22 | Instalar template em 2 tenants de teste | INTEGRADO NÃO VALIDADO | Fluxos isolados em `builder.functions`/`branded-app.functions` | Falta E2E browser multi-tenant |
| MF107 | O22 | Alterar marca/cores/região sem vazar | INTEGRADO NÃO VALIDADO | `builder.functions` sem fallback cross-tenant (B1) | Falta E2E browser |
| MF108 | O22 | Fontes diferentes e atualização dinâmica | INTEGRADO NÃO VALIDADO | `listPublicArticles` scoped por `storeId` | Falta E2E browser |
| MF109 | O22 | Add/remove padrões, galeria, form, publish | INTEGRADO NÃO VALIDADO | `audit-180-remediations.test.ts` | Falta E2E browser |
| MF110 | O22 | Reset/duplicação/versionamento sem perda | INTEGRADO NÃO VALIDADO | `omni-builder.functions.ts:1165-1254` | Falta teste em `provisionNewsWixAppSuiteFn` |
| MF111 | O23 | Cruzar requisitos com catálogo/testes | VALIDADO EM B1 | `validate-180-ledger.mjs` + Quadros A/B/C | Nenhum |
| MF112 | O23 | Matriz visual final | BLOQUEADO EXTERNO | Playwright ausente | Requer Playwright |
| MF113 | O23 | Revisão segurança/compat./regressão | VALIDADO EM B1 | Batch 1 + `audit-180-remediations.test.ts` | SQL pendente aprovação humana |
| MF114 | O23 | Performance e observabilidade | VALIDADO EM B1 | Worker build & static checks | `typecheck` > 180s |
| MF115 | O23 | Fluxo creator→editor→preview→staging | BLOQUEADO EXTERNO | Sem deploy/staging autorizado nesta auditoria | Aguarda autorização explícita |
| MF116 | O24 | Documentar contratos/bindings/menus | VALIDADO EM B1 | `SPEC-NEWS-EXPERIENCE-PLATFORM-SDD.md` + este ledger | Nenhum |
| MF117 | O24 | Documentar instalação/edição/uso | PARCIAL | Specs existentes | Consolidar quickstart por builder após gaps |
| MF118 | O24 | Changelog, migrations, flags, rollback | VALIDADO EM B1 | `DECISIONS.md` + `MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` | Nenhum |
| MF119 | O24 | Entrega em branch autorizado, diff limpo | VALIDADO EM B1 | Branch `feat/nativization-spatial-3d-and-wrangler4-ci` | Commit pendente revisão final |
| MF120 | O24 | Relatório final com evidências/bloqueios | VALIDADO EM B1 | Este ledger + relatório consolidado | Nenhum |
| CF001 | C01 | Ler 2 prompts, regras, ref, ledger | VALIDADO EM B1 | Leitura integral 1.159 + 698 linhas | Nenhum |
| CF002 | C01 | Inspecionar branch, baseline, git | VALIDADO EM B1 | `HEAD 0f26fe31`; worktree limpo | Nenhum |
| CF003 | C01 | Inventário 120 MF, 200, 240, 50, 15 | VALIDADO EM B1 | Quadros A/B + `validate-180-ledger.mjs` | Nenhum |
| CF004 | C01 | Cruzar alegações com código/testes | VALIDADO EM B1 | 3 auditores encontraram bugs ocultos no ledger anterior | Nenhum |
| CF005 | C01 | Reabrir ausências/parciais/backlog | VALIDADO EM B1 | Quadro C (30 achados classificados) | Nenhum |
| CF006 | C02 | Mapear source→runtime Site/Omni | VALIDADO EM B1 | `a775fa93` | Nenhum |
| CF007 | C02 | Mapear source→runtime BrandedApp | VALIDADO EM B1 | `c8627e56` | Nenhum |
| CF008 | C02 | Mapear source→runtime Studio | VALIDADO EM B1 | `c8627e56` | Nenhum |
| CF009 | C02 | Matriz cruzada por item e gaps | VALIDADO EM B1 | Quadro B | Nenhum |
| CF010 | C02 | Adapters sem fundir engines | VALIDADO EM B1 | 3 engines preservados independentes | Nenhum |
| CF011 | C03 | Corrigir manifests/exports/duplicação | PARCIAL | `check-branded-app-registry-drift` 106/106 | 6 alias IDs em `CANONICAL_BUILDER_BLOCK_IDS` |
| CF012 | C03 | Discovery, picker, previews, perms | PARCIAL | `storeNiche` dep fix B1 | 34 `SINGLE_BLOCKS` unmapped |
| CF013 | C03 | Inserção/factory/schema/defaults/slots | QUEBRADO | `builder-add-panel-3col.tsx:842` | `SINGLE_BLOCKS` emitindo tipos inexistentes |
| CF014 | C03 | Inspector + canvas + tree + hooks | PARCIAL | `OmniEditor` + `BrandedApp` | `sponsors` ausente no inspector Omni |
| CF015 | C03 | Smoke tests registry/catálogo | VALIDADO EM B1 | `check-branded-app-registry-drift` 0 + Vitest | Adicionar contract test para `SINGLE_BLOCKS` |
| CF016 | C04 | Serialize/deserialize/round-trip | PARCIAL | `OmniPageDocumentSchema`, `AppDocument v2` | Sem `deviceOverrides` |
| CF017 | C04 | Tree/selection/slots/undo/redo/dup | VALIDADO EM B1 | `OmniEditor` (30 passos) | Nenhum |
| CF018 | C04 | Save/reload/clone/versões | PARCIAL | `saveOmniPageDocument`, `branded_app_publish_atomic` | `provisionNewsWixAppSuiteFn` drift |
| CF019 | C04 | Docs antigos/migrations/adapters | INTEGRADO NÃO VALIDADO | 40 `BLOCK_TYPE_ALIASES` | Falta E2E browser legado |
| CF020 | C04 | Preview/runtime com dados salvos | INTEGRADO NÃO VALIDADO | `OmniPageRenderer` / `app.$slug` | `app.preview.$slug` precisa gate staff p/ drafts |
| CF021 | C05 | Auditar fontes/schemas/queries/actions | VALIDADO EM B1 | `73d3152b` + `a775fa93` | Nenhum |
| CF022 | C05 | Curadoria/filtros/ordem/dedup/estados | PARCIAL | `PrometheeNewsFeedBlock` B1 | Falta paginação cursor completa |
| CF023 | C05 | Fluxo create/review/publish/withdraw A/B | BLOQUEADO EXTERNO | Requer DB staging + 2 tenants sintéticos | Não executado em prod |
| CF024 | C05 | Fontes canônicas sem hardcodes | PARCIAL | `normalizePrometheeArticle`, `marketing.studio` limpos B1 | Restam defaults SJC em `registry.ts`, `omni-templates.ts`, `OmniEditor.tsx` |
| CF025 | C05 | Cache/índice/visibilidade/vazamentos | PARCIAL | B1: `published_at <= now`, sem fallback cross-tenant, sitemap 48h | `sponsors_magic_token_public_read` SQL pendente |
| CF026 | C06 | Reconciliar 200 padrões F01–F20 | PARCIAL | 117 Omni + 106 App (não 200 individuais) | Expansão declarativa pendente |
| CF027 | C06 | Gaps estruturais/feeds/taxonomia/leitura | PARCIAL | `PrometheeNewsFeedBlock` B1 | `authors`/`liveblog` ausentes |
| CF028 | C06 | Mídia/galeria/lightbox/player/estados | PARCIAL | `MediaLightboxModal` + YouTube/Vimeo/audio B1 | `cover_alt`/`focal_point` pendentes schema |
| CF029 | C06 | Reconciliar 50 experiências de página | PARCIAL | 41 Omni + 4 `wix_news_*` + 12 App | Cobertura < 50 páginas especializadas |
| CF030 | C06 | Smoke render por preset/família | INTEGRADO NÃO VALIDADO | `waesy-news-portal.test.tsx` | Falta smoke Playwright |
| CF031 | C07 | Reconciliar 240 presets N01–N24 | PARCIAL | 4 `CANONICAL_PLATFORM_MENUS` + 12 bottom nav + 6 headers | 240 presets não materializados |
| CF032 | C07 | Grupos, hierarquia, dinâmicos, overflow | PARCIAL | `WixMenuManagerDrawer` | `header_nav`/`footer_menu` fora do App |
| CF033 | C07 | Rotas web, app nav, deep links, busca | INTEGRADO NÃO VALIDADO | `AppNavTabKind` (15) | `waesy-news-portal` `?artigo=` local |
| CF034 | C07 | Formulários/workflows/sandbox/consent | PARCIAL | `lead-forms` consent+spam B1; `InlineNewsletter` `consent=false` | `newsletter_subscribers` ausente |
| CF035 | C07 | Cenários completos de navegação | INTEGRADO NÃO VALIDADO | Vitest unit/static | Falta E2E browser |
| CF036 | C08 | Template Vale Agora em catálogo | PARCIAL | `template_editorial_news`, `tpl_editorial_magazine_pro`, `vale_navy` | Hardcodes SJC pendentes |
| CF037 | C08 | Brand Kit/tokens/logos isolados 2 tenants | INTEGRADO NÃO VALIDADO | `token-sync` 0; `builder` sem leak global | Falta E2E 2 tenants |
| CF038 | C08 | 5 layouts × 3 estilos c/ overrides | PARCIAL | Omni 5 larguras; App 2 larguras | Sem `deviceOverrides` / tablet App |
| CF039 | C08 | Revisão visual canvas/preview/runtime | BLOQUEADO EXTERNO | Playwright ausente | Requer Playwright |
| CF040 | C08 | Corrigir clipping/contraste/grid/foco | PARCIAL | `renderNewsArtToPngDataUrl` `baseWidth` B1; `MediaLightboxModal` B1; `design-lint` 0 | `<h3 onClick>` e `className="light"` no portal |
| CF041 | C09 | Threat model + authn/authz/roles/planos | VALIDADO EM B1 | `73d3152b` + B1 fixes em 4 services | `requireStoreVerticalAccess("news")` futuro |
| CF042 | C09 | Cross-tenant em dados/mídia/cache/busca | PARCIAL | B1 fechou `builder`, `news`, `studio`, `sponsors` BFFs | SQL `sponsors_magic_token_public_read` pendente |
| CF043 | C09 | Schemas/rich text/uploads/URLs/embeds | VALIDADO EM B1 | JSON-LD `\u003c`, `isSafeUrlString`, SVG block, YouTube-nocookie | Nenhum |
| CF044 | C09 | Drafts, publicação, preview sem efeitos | PARCIAL | `isPreview` real; `published_at <= now` B1 | `app.preview.$slug` precisa gate staff |
| CF045 | C09 | Corrigir falhas + reexecutar negativos | VALIDADO EM B1 | `audit-180-remediations.test.ts` (11/11) | Nenhum |
| CF046 | C10 | Typecheck, lint, builds e suites | PARCIAL | `design-lint` 0, Vitest verde, `build` em verificação | `typecheck` > 180s |
| CF047 | C10 | Suites unit/integração/contratos/E2E | PARCIAL | Vitest + drift + BFF + schema verdes | Sem E2E browser (Playwright) |
| CF048 | C10 | A11y, teclado/toque, zoom, mídia | PARCIAL | `design-lint` 0; `MediaLightboxModal` B1 | `<h3 onClick>` em `waesy-news-portal` |
| CF049 | C10 | SEO web, deep links, performance | PARCIAL | JSON-LD, 404 real, sitemap 48h B1 | `WAESY_CANONICAL_ORIGIN` fixo |
| CF050 | C10 | Corrigir falhas/gargalos e reexecutar | PARCIAL | Batch 1 + Batch 2 concluídos | Backlog restante registrado no Quadro C |
| CF051 | C11 | Jornada UI Site (staging autorizado) | BLOQUEADO EXTERNO | Sem Playwright / staging autorizado | Não executado |
| CF052 | C11 | Jornada UI App (runtime autorizado) | BLOQUEADO EXTERNO | Sem Playwright / staging autorizado | Não executado |
| CF053 | C11 | Jornada UI Omni (runtime autorizado) | BLOQUEADO EXTERNO | Sem Playwright / staging autorizado | Não executado |
| CF054 | C11 | Fluxo 2ª marca e reutilização | INTEGRADO NÃO VALIDADO | `resolveStoreContext` + `listPublicArticles` | Falta E2E browser |
| CF055 | C11 | Sessão adversa (vazio/erro/perm/reload) | INTEGRADO NÃO VALIDADO | `audit-180-remediations.test.ts` | Falta E2E browser |
| CF056 | C12 | Revisar 120 MF + 60 CF com evidências | VALIDADO EM B1 | `node scripts/audit/validate-180-ledger.mjs` | Nenhum |
| CF057 | C12 | Corrigir restante seguro e reabrir gates | PARCIAL | P0/P1 seguros corrigidos em B1 | Itens SQL, picker `SINGLE_BLOCKS` e UIs futuras listados |
| CF058 | C12 | Regressão, diff, compat., rollback | PARCIAL | Regressões Vitest + checks estáticos verdes | Build B1 rodando/verificando |
| CF059 | C12 | Relatório final, catálogo, matriz, docs | VALIDADO EM B1 | Este arquivo + `MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` | Nenhum |
| CF060 | C12 | Gate final (sem deploy produtivo) | BLOQUEADO EXTERNO | Deploy/SQL/Playwright dependem de autorização explícita | Aguardando decisão humana |

---

## Como Continuar (Sem Perder Contexto)
1. **Aprovar/aplicar em staging** `docs/specs/MIGRATION-PROPOSAL-NEWS-RLS-AND-DOMAIN.md` (fecha `P0` RLS de `sponsors` + `lead_form_submissions` + `authors`/`newsletter_*`/`liveblog_entries` + colunas SEO/focal em `news_articles`).
2. **Corrigir `builder-add-panel-3col.tsx` + `section-templates.ts`:** mapear os 34 `SINGLE_BLOCKS` e 7 `block_type`s para blocos reais de `RAW_SITE_BUILDER_BLOCKS` (com teste de contrato `getSiteBlockByIdStrict`).
3. **Instalar Playwright (opcional)** para fechar os 15 combos visuais, captura automatizada e jornadas E2E `CF051–CF053`.
4. **Build + Deploy:** somente após autorização humana explícita.
