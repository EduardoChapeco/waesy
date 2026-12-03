# SPEC-20261202-APP-STUDIO-UNIFICATION-AND-NATIVE-BUILDERS

- **Data:** 2026-12-02
- **Modulo Alvo:** `/workspace/configuracoes/pwa` (`BrandedAppWorkspaceEditor` + `OmniEditor` + `app-sections-renderer.tsx` + `/app/$slug`)
- **Status:** Aprovada para Execucao
- **Base de Referencia:** `AGENTS.md`, `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, `docs/audits/AUDITORIA_FEATURES_PERDIDAS.md`

---

## 1. Arqueologia e Mapa de Paridade

Comparativo tecnico entre `BrandedAppWorkspaceEditor` (baseline SHA `dd4c130d`) e os builders nativos (`OmniEditor.tsx`, `registry.ts`, `templates.ts` / `omni-templates.ts`, `studio-catalog.ts`, `StudioTemplateFactory.tsx`) e achados `REG-02`, `REG-29`, `REG-31`, `REG-32` de `AUDITORIA_FEATURES_PERDIDAS.md`.

| Dimensao | Existe no Codebase (Omni / CMS / Audits) | Exposto no App Studio (Baseline) | Gap Identificado | Acao de Unificacao |
| :--- | :--- | :--- | :--- | :--- |
| **Blocos Nativos (`src/components/builder/blocks/*` + `registry.ts`)** | 100+ blocos em `SITE_BUILDER_BLOCKS`, 12 categorias em `WIX_CATEGORY_CONFIG`, 26+ blocos nativos em `blocks/*`, ~90 blocos visiveis via `getVisibleBuilderBlocks()` | Apenas `<Select>` plano de ID dentro de `omni_block` sem inicializar `defaultProps`, sem busca/categoria e sem editor de propriedades | Usuario nao consegue configurar `omni_props`, `omni_styling`, `omni_data_binding`, `omni_anchor_id` ou `omni_substate` | Catálogo categorizado de blocos seguros (`isBrandedAppSafeOmniBlock`) + `UniversalBlockInspector` (modo `embedded`) + `BlockContentFields` na aba `Secoes` |
| **Renderizacao 1:1 (`app-sections-renderer.tsx` + `OmniPageRenderer.tsx` + `/app/$slug`)** | `OmniPageRenderer` suporta `styling`, `dataBinding`, `sectionAnchorId`, `activeSubstate`, `cmsCollections`, `stores`, `theme`, `reviews` | `omni_block` montava `styling: {}` fixo, omitia `dataBinding`, `sectionAnchorId`, `activeSubstate`, `stores`, `cmsCollections`, e `OmniPageRenderer` forcava `min-h-dvh` em cada bloco embutido | Perda de fidelidade visual, espacos verticais artificiais entre blocos e incompatibilidade com propriedades do inspetor | Propagacao completa de `omni_props`, `omni_styling`, `omni_data_binding`, `omni_anchor_id`, `omni_substate` e modo `embedded` sem `min-h-dvh` nem fallback fake |
| **Previews de Modelos (`TemplateWireframePreview`)** | `StudioTemplateFactory`, `STUDIO_TEMPLATE_CATALOG` e tokens reais (`TOKEN_HEX`, `resolveRuntimeAppThemeTokens`) | `TemplateWireframePreview` desenhava caixas retangulares abstratas (visual sketch/cartoon) para apenas 6 modelos | Visual artificial sem fidelidade ao produto real e ausencia de verticais como WowBook/Saloes, Oficina e Imobiliaria | Substituir por `TemplateLiveTokenPreview` (mini-telas reais com tokens, tipografia e icones) + 8 presets verticais reais + `StudioTemplateFactory` integrado |
| **Controles de Tema & CMS (`REG-31`: `getThemeSettings` / `updateThemeSettings`)** | `BuilderGlobalThemePanel` (fontes titulo/corpo, raio, superficie, fundo) + `cms.functions.ts` (`getThemeSettings`, `updateThemeSettings` com 0 callers) | Apenas 5 cards Wix + 3 inputs de cor sem seletores de fonte, raio, superficie, favicon ou persistencia em `theme_settings` | Controles de tipografia, geometria e `updateThemeSettings` orfaos | Expor seletores de fontes, raio de borda, estilo de superficie, favicon e sincronizacao direta com `getThemeSettings` / `updateThemeSettings` + propagacao CSS no `BrandedAppShell` |
| **Banco de Midias Global (`REG-31`: `listMediaAssets`)** | `listMediaAssets` em `builder.functions.ts:1185` (0 callers) + `MediaUploader` (`uploadMediaUniversal`) | Ausente no App Studio (somente upload isolado por campo) | Lojista nao consegue listar, buscar ou reutilizar midias ja enviadas | Criar aba `Midias` (`BrandedAppMediaLibraryPanel`) conectada a `listMediaAssets` + upload + aplicar como Logo, Capa ou Imagem da Secao |
| **SEO da Loja & App (`REG-02`: `getStoreSeo` / `saveStoreSeo`)** | `getStoreSeo` / `saveStoreSeo` em `store.functions.ts:713,735` (0 callers no App Studio) | Ausente no App Studio; `/app/$slug` `head()` nao lia `stores.seo_title`, `seo_description`, `seo_keywords` | Configuracao de SEO orfa e sem reflexo nas meta tags do app publicado | Criar aba `SEO` (`BrandedAppSeoPanel`) com preview SERP e propagar `seo_title`/`seo_description`/`seo_keywords` em `getPublicBrandedAppBySlugFn` e `/app/$slug` |
| **Edicao Rapida da Loja (`REG-32`: `QuickStoreEditorDialog`)** | `QuickStoreEditorDialog` (`src/components/workspace/quick-store-editor-dialog.tsx`, 399 LOC, 0 callers em rotas) | Nao conectado no App Studio | Lojista precisava sair do Studio para ajustar dados cadastrais da empresa | Integrar gatilho `Editar Loja` na aba `Dominio & Config` abrindo `QuickStoreEditorDialog` com revalidacao do setup |
| **Telemetria e Governanca** | `BrandedAppTelemetryPanel` + `PwaLegalDisclaimer` | Aninhados sob `Dominio` com `kit QR` apresentando card dentro de card (`DL-31`) | Sub-navegacao acoplada e bordas redundantes no painel de telemetria | Manter acesso direto por sub-aba e query `?tab=telemetry|governance|media|seo`, removendo bordas redundantes (`DL-31`) |
| **Ad-Engine Unificado (`REG-29`: `src/components/ad-engine/*`)** | Suite completa de 15 arquivos (~3.400 LOC) para anuncios/classificados e Reforma Tributaria 2026 | Desconectada das rotas de anuncios; App Studio ja consome `bundle.classifieds` em `ClassifiedPortfolioCard` | Mapeada como dependencia de catalogo de classificados para verticais Imobiliaria/Automotivo | Expor preset vertical `Imobiliaria` e `Oficina` consumindo `classifieds`/`services` reais da loja no App Studio; migracao da rota de editor de classificados mantida fora do escopo atomico de `/workspace/configuracoes/pwa` |

---

## 2. Requisitos Normativos (Sintaxe EARS)

- **REQ-01 (Previews Reais e Presets Verticais):** Quando o usuario abrir a aba `Design & Tema` do App Studio, o sistema DEVE renderizar previews reais orientados a tokens (`TemplateLiveTokenPreview`) sem retangulos abstratos sketch/cartoon, oferecendo presets verticais completos para Turismo, WowBook/Saloes, Delivery, Eventos, Varejo, Oficina, Imobiliaria e Catalogo Digital, alem do gerador `StudioTemplateFactory` para materializacao de manifestos em secoes `omni_block`.
- **REQ-02 (Catalogo de Blocos e Inspetor Universal 1:1):** Quando o usuario adicionar ou editar uma secao `omni_block` na aba `Secoes`, o sistema DEVE expor busca e filtro por categoria sobre `getVisibleBuilderBlocks()` filtrados por `isBrandedAppSafeOmniBlock`, inicializar `omni_props`/`omni_styling` a partir da definicao do bloco com links sanitizados para o dominio do app (`storeSlug`), e montar `UniversalBlockInspector` (modo `embedded`) com `BlockContentFields` para edicao completa de conteudo, dados, aparencia, layout, comportamento e responsivo.
- **REQ-03 (Renderizacao Fiel Sem Fallback Fake):** Quando `app-sections-renderer.tsx` renderizar `omni_block` no preview do Studio ou em `/app/$slug`, o sistema DEVE repassar `omni_props`, `omni_styling`, `omni_data_binding`, `omni_anchor_id`, `omni_substate` e todos os datasets reais do bundle ao `OmniPageRenderer` em modo `embedded` (sem `min-h-dvh`), omitindo blocos inseguros/desconhecidos sem fabricar conteudo ou imagens falsas.
- **REQ-04 (Resgate de Paineis Orfaos):** O App Studio DEVE integrar nativamente: (a) Banco de Midias (`listMediaAssets` + upload + aplicar em logo/capa/secao), (b) SEO (`getStoreSeo` / `saveStoreSeo` + meta tags reais em `/app/$slug`), (c) Tema CMS (`getThemeSettings` / `updateThemeSettings` com fontes, raio, superficie e favicon sincronizados ao runtime), (d) `QuickStoreEditorDialog` para dados da loja, e (e) Telemetria (`BrandedAppTelemetryPanel`) e Governanca (`PwaLegalDisclaimer`), todos suportando deep-link via `?tab=`.
- **REQ-05 (Eliminacao de DL-31 e Piso Mobile 44px):** Em modo preview de edicao (`isPreview`), o indicador de selecao de secao em `app-sections-renderer.tsx` NAO PODE envolver cards existentes em novo container com borda/fundo/padding (usando `outline` sem reflow); todos os controles interativos devem cumprir `h-11 min-h-11` no mobile e `:focus-visible:ring-2`, sem violacoes P0/P1 no `design-lint`.

---

## 3. Escopo de Arquivos Autorizados

### Criacao (arquivos novos)
- `docs/specs/SPEC-20261202-APP-STUDIO-UNIFICATION-AND-NATIVE-BUILDERS.md`
- `src/components/branded-app/studio/template-live-token-preview.tsx`
- `src/components/branded-app/studio/branded-app-media-library-panel.tsx`
- `src/components/branded-app/studio/branded-app-seo-panel.tsx`
- `src/components/branded-app/studio/branded-app-cms-theme-section.tsx`
- `src/components/branded-app/studio/branded-app-omni-block-picker.tsx`
- `src/services/__tests__/branded-app-studio-unification.test.tsx`

### Mutacao Cirurgica (`edit_file`)
- `src/components/branded-app/template-wireframe-preview.tsx`
- `src/components/branded-app/branded-app-workspace-editor.tsx`
- `src/components/branded-app/app-sections-renderer.tsx`
- `src/components/branded-app/branded-app-shell.tsx`
- `src/components/branded-app/studio/branded-app-telemetry-panel.tsx`
- `src/components/builder/universal-block-inspector.tsx`
- `src/components/builder/OmniPageRenderer.tsx`
- `src/lib/branded-app-studio-themes.ts`
- `src/lib/branded-app-defaults.ts`
- `src/routes/workspace.configuracoes.pwa.tsx`
- `src/routes/app.$slug.tsx`
- `src/services/branded-app.functions.ts`
- `src/types/branded-app.ts`
- `src/styles.css`
- `docs/design/DECISIONS.md`

---

## 4. Evidencias de Verificacao Esperadas
1. `node scripts/design-lint.mjs --ratchet` com zero novas violacoes P0/P1.
2. Vitest passando 100% em: `omni-builder-parity.test.tsx`, `omni-editor-cms-parity.test.tsx`, `branded-app-isolation-e2e.test.ts`, `branded-app-wix-studio-ota.test.ts`, `branded-app-studio-unification.test.tsx`, `unified-onboarding-5steps.test.ts`.
3. `npm run typecheck` com Exit Code 0.
4. `npm run build` com Exit Code 0.
