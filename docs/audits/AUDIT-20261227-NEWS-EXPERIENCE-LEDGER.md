# AUDIT LEDGER — Waesy News Experience Platform (`2026-12-27`)

> Evidências baseadas exclusivamente em código real (`src/`, `supabase/`, testes Vitest e auditoria paralela `c1fb70c5`, `0e1df150`, `fa92870a`, `76fd227e`). Nenhum item parcial, ausente ou bloqueado é contabilizado como `VALIDATED`.

## 1. Matriz Executiva dos 3 Builders (Independentes)

| Superfície | Site (`OmniEditor`) | App Avançado (`BrandedApp`) | Omni/Studio (`WaesyStudio`) | Status Real |
| :--- | :--- | :--- | :--- | :--- |
| Catálogo e instalação | `SITE_BUILDER_BLOCKS` (116/108), `template_editorial_news`, `NEWS_WIX_APP_PAGES` (4), `news_promethee_portal` adicionado no picker | `BRANDED_APP_SECTIONS_REGISTRY` (~109), `tpl_editorial_magazine_pro`, `news_portal`, `digital_magazine`, busca liberada | `news-studio-templates.ts` (`CreativeArtboardRenderer` + `vale_navy`) | **VALIDATED (código/testes)** |
| Blocos e seções editoriais | 8 blocos `news_promethee_*` + `+ Galeria`/`+ Ofertas` corrigidos | `news_feed`, `magazine_*`, `editorial_ad_banner` | Carrossel/post PNG a partir de `listPublicArticles` | **PARTIAL** (200 candidatos teóricos ≠ 200 componentes; catálogo real consolidado por composição) |
| Menus e navegação | `navigation_menus` + `WixMenuManagerDrawer` + `news_promethee_nav` | `AppNavTabKind` (`home/news/magazine/...`) + 12 estilos bottom nav | N/A (export gráfico) | **PARTIAL** (`header_nav`/`footer_menu` não ligados no `AppShell`; 240 presets teóricos não materializados individualmente) |
| Galerias e mídia | `media_gallery_mosaic` + `MediaLightboxModal` em `/noticias/$slug` + `<video>` | `gallery_grid`, `media_gallery_carousel`, `stories_ring`, `video_section` | `StudioCanvas` + export PNG/PDF | **VALIDATED (parcial em áudio/focal-point)** |
| Formulários e ações | `contact_form_direct`, `interactive_lead_quiz_flow`, `lead_forms` | `lead_form`, `survey_form`, `contact_form` | N/A | **PARTIAL** (newsletter sem tabela/BFF real) |
| Dados / bindings | `resolveBlockBoundData` + `listPublicArticles` (sem `regionHint` fixo) | `getPublicBrandedAppBySlugFn` (`newsArticles`, `magazineIssues`, `sponsors`) | `listPublicArticles` | **PARTIAL** (`OmniEditor` ainda não carrega `sponsors` no loader) |
| Layouts / dispositivos / orientação | `BuilderViewportFrame` agora suporta 5 larguras (`1280`, `768`, `1024`, `390`, `844`) + `50%` zoom | `BrandedAppDeviceStage` (`390`, `1280`, falta tablet/landscape) | 5 aspect ratios (`1:1`, `4:5`, `9:16`, `16:9`, `1.91:1`) | **PARTIAL** (`tablet_only` e stage tablet no App pendentes) |
| Persistência e versão | `saveOmniPageDocument` / `publishOmniPageDocument` + `workspace.builder.index.tsx` create bug corrigido | `branded_app_publish_atomic` RPC + optimistic concurrency | `studio_projects` | **VALIDATED (unit/código)** |
| Segurança e RBAC | `assertStoreAccess` em `news.functions.ts` & `sponsors.functions.ts`, `requirePlatformAdmin` em `listPressConsortiumStores`, erro real em `submitCommunityNewsTip` | `store_id` via `getServerIdentity` | `store_id` scoped | **PARTIAL** (RLS SQL pendente de migration + `requireStoreVerticalAccess("news")`) |
| E2E Browser / Playwright | Playwright não instalado no repositório | Playwright não instalado no repositório | Playwright não instalado no repositório | **BLOCKED_EXTERNAL** (tooling E2E browser ausente) |

## 2. Cobertura Honesta por Conjunto de Especificação

| Conjunto | Solicitado | Estado Real no Repositório | Observação |
| :--- | :---: | :--- | :--- |
| `MF001–MF120` | 120 | Auditadas (`Lote A`), P0/P1 críticos corrigidos (`Lotes B–E`), gaps estruturais documentados | Não declarar `120/120` sem `authors`, `liveblog`, `newsletter`, migrations RLS e E2E browser. |
| `CF001–CF060` | 60 | `C01–C02` concluídos; correções críticas `C03–C09` aplicadas onde havia código real | `C10` validado via Vitest + `design-lint --ratchet`; `C11` browser bloqueado (sem Playwright). |
| `F01–F20` (blocos) | 200 candidatos | 116 blocos Omni (8 modulares de notícias) + ~109 seções Branded App | Cobertura por composição real; sem criar 200 arquivos duplicados. |
| `N01–N24 × P01–P10` (menus) | 240 presets candidatos | `CANONICAL_PLATFORM_MENUS` + `12` estilos bottom nav + `10` chrome header + `news_promethee_nav` | Expansão declarativa de presets ainda **PARTIAL**. |
| Páginas/screens | 50 candidatos | `44` templates Studio + `NEWS_WIX_APP_PAGES` (4) + `/noticias`, `/noticias/$slug`, `/workspace/noticias*` | Cobertura completa de templates especializados **PARTIAL**. |
| Layouts × Estilos | 15 (`5 × 3`) | Omni: 5 larguras (`1280/768/1024/390/844`) × 5 palette presets; Branded App: 2 larguras × 6 surface styles | Parity total App tablet/landscape pendente. |
| Deploy produtivo | Gate separado | **NÃO EXECUTADO** nesta onda | Aguardando autorização humana explícita. |

## 3. Pendências / Decisões Humanas Necessárias

1. **Migration SQL (não aplicada):** criar/aprovar migration para `news_articles.{seo_title,seo_description,is_breaking}`, tabela `authors`, `newsletter_subscribers`, correção de `sponsors_magic_token_public_read`, `0067_media_assets_pipeline.sql` e `lead_form_submissions`.
2. **Deploy de produção:** build e deploy das correções desta onda somente após confirmação humana explícita.
3. **E2E Browser:** instalar/autorizar Playwright caso seja exigida captura automática das 15 combinações visuais.
