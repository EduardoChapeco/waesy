# SPEC-20261203-APP-STUDIO-FULL-PARITY-E2E

- **Data:** 2026-12-03
- **Módulo Alvo:** App Studio (`/workspace/configuracoes/pwa`), Preview (`/app/preview/$slug`) e Runtime Público (`/app/$slug`)
- **Status:** Aprovada para Execução (`/goal`)
- **Base Normativa:** `AGENTS.md` (B.1–B.36), `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, `docs/specs/SPEC-20261202-APP-STUDIO-UNIFICATION-AND-NATIVE-BUILDERS.md`

---

## 1. Contexto e Lacunas Residuais Auditadas

Mesmo após a entrega local inicial de `SPEC-20261202-APP-STUDIO-UNIFICATION-AND-NATIVE-BUILDERS.md`, a auditoria completa de código, conversas da semana (`18bdace7`, `0e82fe48`, `5bc678a6`, `5c3ee0ea`, `669059e3`, `a729644a`, `d7e7fbf7`) e deployments no Cloudflare Pages identificou 4 lacunas críticas:

1. **Produção desatualizada:** `waesy.com.br` ainda serve o deployment `0cd7d1a7` (`dd4c130`, anterior à unificação), mantendo 4 abas e `TemplateWireframePreview` em produção.
2. **Desaparecimento silencioso de seções na prévia:** `getWorkspaceBrandedAppSetupFn` não busca `coupons`, `giftCardProducts`, `flyers`, `jobs`, `reviews`, `posts` e `bookingResources`; `livePreviewBundle` chumba arrays vazios e omite `stories`/`hotOffers`; e `app-sections-renderer.tsx` retorna `null` em seções sem registros mesmo quando `isPreview === true`.
3. **Paridade incompleta com `OmniEditor`:** O App Studio ainda não expõe o painel 3 colunas de 51 `sectionTemplates` (`BuilderAddPanel3Col`), a galeria completa dos 19+ templates reais (`STUDIO_TEMPLATE_CATALOG` + `LiveTemplatePreviewModal`), o **Inspetor Dedicado à Direita** com `VitrineBlockInspector` (controles bidirecionais Mobile/Desktop), filtro de seções por aba/página, duplicação de seção, histórico Undo/Redo (`Ctrl+Z`/`Ctrl+Y`) e Assistente IA de seções (`LovableAiSquadSplitPanel`).
4. **Miniaturas manuais de modelos:** `TemplateLiveTokenPreview` renderiza apenas 8 cartões esquemáticos reduzidos, sem acesso à prévia em tela real (`LiveTemplatePreviewModal`) dos templates completos do catálogo.

---

## 2. Requisitos Normativos (Sintaxe EARS)

- **REQ-APP-01 (Fidelidade Total do Bundle de Prévia):** Quando `getWorkspaceBrandedAppSetupFn` carregar os dados da loja autenticada (`store_id` verificado via `assertStoreAccess`), o BFF DEVE retornar em `previewData` todos os datasets suportados pelo App Runtime (`products`, `services`, `bookingResources`, `tourismItems`, `events`, `classifieds`, `banners`, `flyers`, `jobs`, `reviews`, `posts`, `stories`, `hotOffers`, `coupons`, `giftCardProducts`), e `BrandedAppWorkspaceEditor` DEVE propagá-los integralmente ao `livePreviewBundle`.
- **REQ-APP-02 (Visibilidade Honesta de Seções no Modo Editor):** Enquanto `AppSectionsRenderer` estiver em modo `isPreview === true`, toda seção ativa configurada cuja coleção de dados ainda estiver vazia no banco (`banner_carousel`, `product_rail`, `coupons_grid`, `gift_cards`, `promotional_flyers`, `jobs_board`, `reviews_showcase`, `news_feed`, `classifieds`, `lead_form`, `corporate_travel_cta`, `omni_document`) DEVE renderizar um indicador editorial honesto e selecionável (`data-preview-empty-section="true"`, sem dados ou imagens sintéticas), permitindo clicar, reordenar e editar no Studio. Quando `isPreview === false` (`/app/$slug`), o sistema DEVE continuar omitindo seções sem dados reais (Invariante B.33).
- **REQ-APP-03 (Catálogo Visual 3 Colunas + 51 `sectionTemplates` + 110 Blocos Omni):** Quando o lojista abrir a biblioteca de seções no App Studio, o sistema DEVE disponibilizar tanto o painel visual 3 colunas (`BuilderAddPanel3Col` com 12 categorias e 51 `sectionTemplates`) quanto a busca direta de blocos (`BrandedAppOmniBlockPicker`), convertendo qualquer seleção em `BrandedAppSectionDTO` (`omni_block`) via adaptador puro que valida `isBrandedAppSafeOmniBlock` e sanitiza links/mídias via `sanitizeOmniBlockPropsForBrandedApp`.
- **REQ-APP-04 (Galeria Real de Templates & Prévia ao Vivo):** Quando o usuário acessar `Design & Tema` ou `Modelos` no App Studio, o sistema DEVE expor a galeria completa do `STUDIO_TEMPLATE_CATALOG` (19+ modelos filtráveis por segmento) com botão **Prévia Real** (abrindo `LiveTemplatePreviewModal` com renderização real Desktop/Mobile via `OmniPageRenderer`) e botão **Aplicar Modelo** (suportando substituir ou mesclar na aba ativa), além dos 8 presets verticais rápidos e do `StudioTemplateFactory`.
- **REQ-APP-05 (Workstation 3 Zonas, Inspetor Dedicado à Direita, Filtro por Aba, Undo/Redo e IA):** Quando uma seção estiver selecionada no App Studio (via lista de camadas ou clique direto na prévia), o sistema DEVE abrir o **Inspetor Dedicado à Direita** (`BrandedAppSectionInspector`) na grade `.waesy-app-studio-split[data-inspector-open="true"]`, exibindo metadados da seção, controles específicos do bloco e, para `omni_block`, `UniversalBlockInspector` (modo `embedded`) com `VitrineBlockInspector` para blocos `vitrine_*` e `BlockContentFields` para os demais blocos. O App Studio DEVE suportar filtro de camadas por aba/página ativa, duplicação de seção em 1 clique, pilha Undo/Redo (`Ctrl+Z`/`Ctrl+Y`) e painel de IA (`LovableAiSquadSplitPanel`) com inserção sanitizada no App.
- **REQ-APP-06 (Gates de Design & Orçamento SSR):** Todos os novos componentes e edições DEVEM cumprir 0 violações P0/P1 em `node scripts/design-lint.mjs --ratchet`, `h-11 min-h-11` no mobile, `:focus-visible:ring-2`, zero `DL-31`/`DL-32`, zero aumento do worker SSR (`dist/_worker.js/index.js` < `24.5 MB`) e testes Vitest passando 100%.

---

## 3. Escopo de Arquivos Autorizados

### Criação (arquivos virgens — `write_file`)
- `docs/specs/SPEC-20261203-APP-STUDIO-FULL-PARITY-E2E.md`
- `src/components/branded-app/studio/branded-app-section-template-adapter.ts`
- `src/components/branded-app/studio/branded-app-template-gallery.tsx`
- `src/components/branded-app/studio/branded-app-section-inspector.tsx`
- `src/services/__tests__/branded-app-studio-full-parity.test.tsx`

### Mutação Cirúrgica (`edit_file`)
- `src/services/branded-app.functions.ts`
- `src/components/branded-app/app-sections-renderer.tsx`
- `src/components/branded-app/branded-app-workspace-editor.tsx`
- `src/routes/workspace.configuracoes.pwa.tsx`
- `src/styles.css`
- `vite.config.ts` (se necessário para manter worker SSR < 24.5 MB)
- `src/lib/server-client-noop-shim.ts` (se novos shims client-only forem necessários)
- `docs/design/DECISIONS.md`

---

## 4. Evidências de Verificação Obrigatórias
1. `node scripts/design-lint.mjs --ratchet` (0 novas violações P0/P1).
2. `npm run check:bff`, `npm run check:tokens`, `npm run check:types-ssot`, `npm run check:cycles` (Exit Code 0).
3. Vitest passando 100% em `branded-app-studio-full-parity.test.tsx`, `branded-app-studio-unification.test.tsx`, `branded-app-isolation-e2e.test.ts`, `branded-app-wix-studio-ota.test.ts`, `omni-builder-parity.test.tsx`.
4. `npm run typecheck` (Exit Code 0) e `npm run build` + `node scripts/preflight-release.mjs` (`_worker.js` <= 24.5 MB, Exit Code 0).
5. Commit em `main` e deploy real no Cloudflare Pages (`usewaesy`) com verificação HTTP 200.
