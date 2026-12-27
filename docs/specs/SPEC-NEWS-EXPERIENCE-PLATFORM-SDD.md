# SPEC — Waesy News Experience Platform (SDD)

> **Data:** `2026-12-27` | **Método:** Spec-Driven Development (AS-IS → Gaps → TO-BE → Correções Cirúrgicas)
> **Fronteira obrigatória:** Preservar os **3 builders independentes** (`BrandedApp`, `OmniEditor`, `Studio`) sem unificação indevida de schemas, registries ou runtimes.

## 1. Arquitetura AS-IS Real (3 Builders Independentes)

| Engine | Rotas Editor / Runtime | Modelo de Documento | Registry & Catálogo | Persistência & Publish |
| :--- | :--- | :--- | :--- | :--- |
| **Engine 1 — Branded App Builder** | `/workspace/configuracoes/pwa` → `/app/$slug` & `/app/preview/$slug` | `BrandedAppConfigDTO` + `BrandedAppSectionDTO` + `AppDocument v2` (`APP_DOCUMENT_SCHEMA_VERSION = 2`) | `BRANDED_APP_SECTIONS_REGISTRY` (~109 seções), `CANONICAL_SECTION_CONTRACTS`, `news_portal` & `digital_magazine`, `news_feed`, `magazine_*`, `editorial_ad_banner` | `store_pwa_configs`, `store_page_sections`, `branded_app_publish_atomic` RPC |
| **Engine 2 — OmniPage / Site Builder** | `/workspace/builder/$documentId/editor` & `/workspace/cms/paginas` → `/paginas/$slug` | `OmniPageDocumentSchema` (`schemaVersion: 1`) | `SITE_BUILDER_BLOCKS` (116 blocos raw / 108 visíveis), **8 blocos modulares `news_promethee_*`**, `template_editorial_news`, `NEWS_WIX_APP_PAGES` (4 páginas) | `experience_documents`, `experience_versions`, `persist_omni_document_snapshot` RPC |
| **Engine 3 — Studio (Gráfico / Carrossel / Doc)** | `/workspace/estudio`, `/workspace/builder?doc=...`, `/workspace/marketing/studio` | `studio_projects` / `workspace_builder_documents` / `CreativeArtboardRenderer` | `news-studio-templates.ts` (`buildStudioCarouselSlidesFromNews`, `vale_navy`, 5 aspect ratios `1:1/4:5/9:16/16:9/1.91:1`) | `studio_projects`, `workspace_builder_documents` |

## 2. Domínio Editorial, BFF & Segurança (Real)

| Capacidade | Tabela / Migration | BFF Canônico | Status Pós-Correção |
| :--- | :--- | :--- | :--- |
| Notícias & Redação | `news_articles` (`20260815160000`..`20270307000000`) | `src/services/news.functions.ts` | RBAC `assertStoreAccess` aplicado em `listWorkspaceArticles`, `createArticle`, `updateArticle`, `deleteArticle`, `listCommunityNewsTips`; `city`/`state` persistidos; `submitCommunityNewsTip` sem falso positivo. |
| Revista Digital & Paywall | `magazine_issues`, `magazine_issue_articles`, `news_subscription_plans`, `news_reader_subscriptions` | `src/services/magazine.functions.ts` | `FORCE RLS`; pendente settlement de gateway em `subscribeToNewsPortal`. |
| Ad Server & Patrocinadores | `sponsors`, `sponsor_placements`, `sponsor_creatives`, `sponsor_ad_events`, `ad_telemetry_events` | `news.functions.ts`, `sponsors.functions.ts` | RBAC `assertStoreAccess` aplicado em `getSponsorsSuperPanelFn` e `createSponsorFullFn`; pendente revisão da política RLS `sponsors_magic_token_public_read`. |
| Consórcio de Imprensa | `stores.{is_press_consortium,press_accreditation_status}` | `news.functions.ts` | `listPressConsortiumStores` corrigido para `requirePlatformAdmin()`. |
| Mídia & Lightbox | `storage.buckets`, `media_assets` | `storage.functions.ts`, `MediaLightboxModal` | `_store.noticias.$slug.tsx` renderiza `section.type === "video"` e abre `MediaLightboxModal` na galeria; `workspace.noticias.novo.tsx` ganhou botão `Vídeo`. |
| Menus & Navegação | `navigation_menus` | `cms.functions.ts` | `bottom_nav` conectado ao `MobileNav`; pendente ligar `header_nav`/`footer_menu`/`explore_menu` ao `AppShell`. |
| Formulários & Newsletter | `lead_forms`, `lead_form_submissions`, `news_articles (community_tip)` | `lead-forms.functions.ts`, `news.functions.ts` | Pauta cidadã sem erro silenciado; **Newsletter sem tabela/BFF real** (registrado como gap `MISSING`). |
| Multi-tenant SEO | `stores`, `pages`, `news_articles` | `universal-seo-head.ts`, `sitemap-news[.]xml.ts` | Pendente colunas `seo_title`/`seo_description` e domínio customizado dinâmico no canonical/JSON-LD. |

## 3. Correções Aplicadas nesta Onda (Zero Quebra de Contrato)

1. **`src/services/news.functions.ts`:** `assertStoreAccess` em CRUD/listagens, `requirePlatformAdmin()` em `listPressConsortiumStores`, erro honesto em `submitCommunityNewsTip`, persistência opcional de `city`/`state` em `createArticle`/`updateArticle`.
2. **`src/services/sponsors.functions.ts`:** `assertStoreAccess` em `getSponsorsSuperPanelFn` e `createSponsorFullFn`.
3. **`src/routes/workspace.builder.index.tsx`:** correção de `res?.data?.document?.id` em `handleCreateProject` (`landing_page`/`biolink`).
4. **`src/components/builder/OmniEditor.tsx`:** remoção de `regionHint: "vale_do_paraiba"` fixo; correção dos presets `+ Galeria` (`media_gallery_mosaic`) e `+ Ofertas` (`vitrine_product_shelf`).
5. **`src/components/builder/BuilderViewportFrame.tsx`:** adição de toggle `Retrato / Paisagem` (`tablet` 768/1024px, `mobile` 390/844px) e zoom `50%`.
6. **`src/components/admin/builder/builder-add-panel-3col.tsx`:** inclusão de `news_promethee_portal` em `SINGLE_BLOCKS.jornalismo` e remoção do bloqueio artificial por nicho em `blocos_jornalismo`.
7. **`src/components/branded-app/branded-app-shell.tsx`:** home de `news_portal`/`digital_magazine` respeita seções customizadas configuradas no editor quando presentes.
8. **`src/components/branded-app/studio/branded-app-section-picker.tsx`:** busca textual exibe seções `news_feed` e `magazine_*` para qualquer empresa.
9. **`src/routes/_store.noticias.$slug.tsx` & `src/routes/workspace.noticias.novo.tsx`:** suporte nativo a `<video controls>` e `MediaLightboxModal` em galerias.

## 4. Gaps Estruturais Restantes (Honestidade Radical — Não Simulados)

- **Tabelas/Domínio ausentes:** `authors`/`colunistas`, `liveblog`/`is_breaking`, `newsletter_subscribers`/`newsletter_campaigns`, categorias/tags normalizadas de notícias e colunas `seo_title`/`seo_description` em `news_articles`.
- **Unificações pendentes (sem deploy automático):** `editorial_calendar_posts` vs `editorial_social_schedules`; `brand_kits` vs `brand_dna_profiles` vs `theme_settings`; ligar `header_nav`/`footer_menu`/`explore_menu` no `AppShell`; carregar `sponsors` no `workspace.builder.$documentId.editor.tsx` → `OmniEditor`.
- **Segurança SQL (pendente migration + aprovação humana):** revisar `sponsors_magic_token_public_read` (`USING (magic_token IS NOT NULL)`), `0067_media_assets_pipeline.sql` (`SELECT id FROM stores LIMIT 1`) e `lead_form_submissions` `anon INSERT WITH CHECK (true)`.
- **Entitlements server-side:** adicionar `requireStoreVerticalAccess("news")` em `news.functions.ts` e `magazine.functions.ts`.
- **Multi-tenant SEO:** remover `https://waesy.com.br` fixo em `universal-seo-head.ts`, `sitemap-news[.]xml.ts` e `_store.noticias.$slug.tsx` usando host do tenant quando configurado.
- **Playwright / E2E browser:** repositório utiliza Vitest (`environment: "node"`); Playwright não está instalado.

## 5. Estratégia de Rollback

Todas as mudanças desta onda são estritamente aditivas/defensivas em código TypeScript/React (zero migrations aplicadas em produção, zero deploy automático). Rollback via `git checkout -- <arquivo>` nos arquivos listados.
