# SPEC-20261217-BRANDED-APP-STUDIO-TOTAL-REFACTOR

- **Data:** 2026-12-17
- **Módulo Alvo:** App Oficial (`/app/$slug`), Preview (`/app/preview/$slug`) e App Studio (`/workspace/configuracoes/pwa`)
- **Status:** Aprovada para Execução
- **Base Normativa:** `AGENTS.md` (B.1–B.36), `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, `DEC-627`, `DEC-628`

---

## 1. Contexto e Problema Auditado

Auditoria forense sobre `/workspace/configuracoes/pwa` e `/app/$slug` identificou 8 causas raiz para o visual simples, genérico e redundante do ecossistema de App Próprio:
1. **Colapso de 32 tipos de seção em 3 cascas genéricas** em `native-section-views.tsx` (9 heros idênticos, 13 grids/módulos idênticos sem tabela/slider/hotspots/depoimentos, 9 blocos interativos sem formulário/calendário/mapa, `travel_hotel_slider` sem hotéis).
2. **Código morto:** `landing_hero_immersive` era interceptado em `native-section-views.tsx` antes de alcançar `<LandingHeroImmersive />` em `app-sections-renderer.tsx`.
3. **Theme Engine incompleto:** `--primary`, `--primary-foreground` e `surfaceStyle` não eram propagados ao shell do App, deixando botões/badges/ícones no azul padrão da plataforma e quebrando paletas escuras.
4. **Chrome engessado:** Cabeçalho e barra inferior possuíam apenas 1 layout fixo para todos os nichos.
5. **Aplicação parcial de templates:** `handleApplyNativeTemplate` não atualizava `template_id`, `headerStyle` nem `navigationTabs`, deixando agências de turismo com sacola de varejo e aba `Catálogo`, além de exibir `"Nenhuma seção ativa nesta aba"` sem ação inline.
6. **Redundância no App Studio:** URL, `Copiar` e `Abrir` duplicados no header e rodapé do palco; 3 barras empilhadas acima do celular; 2 botões `Seções` na rail esquerda; 2 seletores concorrentes de templates na aba `Design`.
7. **Catálogo textual e edição limitada:** `BrandedAppSectionPicker` sem miniaturas visuais; `BrandedAppTemplateGallery` sem preview visual nem modal de prévia; sem drag-and-drop de camadas; sem `+` contextual entre seções; toolbar flutuante estourando `390px`.
8. **Painel IA esvaziado:** `BrandedAppAiPanel.tsx` continha apenas 2 botões estáticos sem conexão com o gateway IA.

---

## 2. Requisitos Normativos (Sintaxe EARS)

- **REQ-01 (Theme Engine Completo & Contraste WCAG 2.2 AA):** Quando o App Oficial (`/app/$slug` ou preview) renderizar, `BrandedAppShell` DEVE derivar e injetar via CSS variables `--primary`, `--primary-foreground` (com contraste WCAG >= 4.5:1 calculado por luminância), `--ring`, `--background`, `--foreground`, `--card`, `--card-foreground`, `--muted`, `--muted-foreground`, `--border`, `--radius`, `--brand-heading-font`, `--brand-body-font` e atributo `data-surface-style`, suportando paletas claras, editoriais e escuras sem hardcodes.
- **REQ-02 (Chrome Configurável — Header & Bottom Nav):** O App Oficial e o App Studio DEVEM suportar 4 estilos nativos de cabeçalho (`immersive`, `superapp`, `editorial`, `classic`) e 3 estilos de barra inferior (`floating_pill`, `solid`, `minimal`), persistidos em `store_pwa_configs.settings` e editáveis diretamente ao clicar no cabeçalho ou barra inferior no Modo Construtor.
- **REQ-03 (Renderizadores Nativos Distintos & Reais — Zero Colapso):** O sistema DEVE substituir os branches colapsados de `native-section-views.tsx` por módulos dedicados (`native-hero-views.tsx`, `native-showcase-views.tsx`, `native-interactive-views.tsx`) entregando UI distinta e funcional para cada família (carrossel hero real com controles, split assimétrico, cronômetro regressivo vivo, hero de cotação turística com chips de destino, bento assimétrico real, tabela de preços com checklist, equipe especialista, depoimentos em carrossel, slider interativo Antes/Depois, Shop the Look com hotspots clicáveis, tabela de medidas, galeria com lightbox, calendário de agendamento, formulário de contato inline, captura de newsletter, mapa/rotas, horários de funcionamento, comanda/reserva, carteira de viagem, reputação honesta e slider real de hospedagens), liberando `landing_hero_immersive` para `<LandingHeroImmersive />`.
- **REQ-04 (App Studio Limpo, Zero Redundância & D&D):** O cabeçalho do App Studio DEVE consolidar compartilhamento (URL + Copiar + QR Code + Abrir) em um único popover sem rodapé duplicado no palco; a barra do palco DEVE condensar simulação de cidade e splash sem faixa fixa extra; a rail esquerda DEVE eliminar o segundo botão `Seções`; a aba `Design` DEVE unificar templates em uma única galeria com miniaturas visuais e prévia ao vivo antes de aplicar; aplicar template DEVE sincronizar `template_id`, `headerStyle`, `bottomNavStyle`, tema e abas do nicho; a lista de camadas DEVE suportar drag-and-drop + ações acessíveis; e o palco DEVE suportar toolbar flutuante compacta em `390px`, inserção `+` entre seções e starter acionável quando a aba estiver vazia.
- **REQ-05 (Catálogo Visual de Seções):** `BrandedAppSectionPicker` DEVE exibir grade de cards com miniaturas visuais fiéis à anatomia de cada seção, busca e filtro por categoria.
- **REQ-06 (Arquiteto IA Real Zero-Trust):** O BFF DEVE expor `generateBrandedAppBlueprintWithAiFn` protegido por `getServerIdentity()` + `assertStoreAccess(identity, MANAGER_ROLES, storeId)`, lendo dados reais da loja/Brand Kit e gerando via `executeUnifiedAiCall` (com fallback determinístico transparente por nicho quando não houver chave IA ativa) um blueprint validado com tema, chrome e seções reais aplicáveis em 1 clique com suporte a Undo.
- **REQ-07 (Preservação de Invariantes & Orçamento SSR):** Zero acoplamento com `OmniPageRenderer`/`OmniEditor`/`experience_documents`/`omni_block`; 0 novas violações P0/P1 em `design-lint --ratchet`; `dist/_worker.js/index.js` <= `24.5 MB`; 100% das suítes Vitest e `typecheck`/`build` aprovados.

---

## 3. Escopo de Arquivos Autorizados

### Criação (arquivos virgens — `write_file`)
- `docs/specs/SPEC-20261217-BRANDED-APP-STUDIO-TOTAL-REFACTOR.md`
- `src/components/branded-app/renderers/native-hero-views.tsx`
- `src/components/branded-app/renderers/native-showcase-views.tsx`
- `src/components/branded-app/renderers/native-interactive-views.tsx`
- `src/components/branded-app/studio/section-thumbnail-preview.tsx`
- `src/components/branded-app/studio/branded-app-chrome-inspector.tsx`
- `src/services/branded-app/app-ai-architect.functions.ts`
- `src/services/__tests__/branded-app-total-refactor.test.tsx`

### Mutação Cirúrgica (`edit_file`)
- `src/types/branded-app.ts`
- `src/lib/branded-app-studio-themes.ts`
- `src/lib/branded-app-templates-library.ts`
- `src/styles.css`
- `src/components/branded-app/branded-app-shell.tsx`
- `src/components/branded-app/BrandedAppBottomNav.tsx`
- `src/components/branded-app/native-section-views.tsx`
- `src/components/branded-app/app-sections-renderer.tsx`
- `src/components/branded-app/renderers/BlocksLayoutWrapper.tsx`
- `src/routes/app.preview.$slug.tsx`
- `src/components/branded-app/branded-app-device-stage.tsx`
- `src/components/branded-app/studio/BrandedAppStudioRail.tsx`
- `src/components/branded-app/studio/branded-app-template-gallery.tsx`
- `src/components/branded-app/studio/branded-app-section-picker.tsx`
- `src/components/branded-app/studio/BrandedAppAiPanel.tsx`
- `src/components/branded-app/branded-app-workspace-editor.tsx`
- `docs/design/DECISIONS.md`
