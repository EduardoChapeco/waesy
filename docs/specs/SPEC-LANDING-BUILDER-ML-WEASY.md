# SPEC: Padronização Bidirecional de Landing Pages e Blocos Omni-Builder (Referência ML + Weasy Clean)

- **Data:** 2026-12-08
- **Status:** Aprovada para execução
- **Escopo:** `src/components/builder/blocks/`, `src/components/builder/registry.ts`, `src/types/omni-builder.ts`, `src/lib/builder/section-templates.ts`, `src/lib/builder/omni-templates.ts`, `src/components/admin/builder/builder-add-panel-3col.tsx`, `src/lib/vertical-landing-types.ts`, `src/services/vertical-landings.functions.ts`, `src/components/admin/landing-cms/`, `src/components/landing/`.

## 1. Requisitos em Sintaxe EARS

1. **R1 (Editabilidade Total & Zero Hardcode):** Quando qualquer landing page de sistema ou página criada no Omni-Builder for renderizada, todos os textos, logos (`logoUrl` / `logo_url`), imagens de fundo, ilustrações de cards, vídeos, abas, passos e itens de FAQ DEVEM ser lidos exclusivamente do CMS (`vertical_landing_pages` / `vertical_landing_sections` / `OmniPageDocument`), sem imagens de estoque hardcoded ou dados fictícios.
2. **R2 (Bidirecionalidade Mobile & Web):** Quando qualquer novo bloco ou seção de landing for exibido em viewport compacto (`<600px` ou `isMobile === true` no canvas do Builder) ou desktop (`>=1024px`), o layout DEVE adaptar-se automaticamente (ex.: timeline horizontal -> vertical, split 2 colunas -> pilha vertical, abas com scroll horizontal tátil, alvos de toque `>=44px`).
3. **R3 (Upload de Mídia por Item):** Quando o administrador editar uma seção no Admin Master (`AdminLandingSectionDialog`) ou um bloco no Omni-Builder (`UniversalBlockInspector`), cada item de card, passo, slide ou aba DEVE disponibilizar upload real de imagem via `MediaUploader`.
4. **R4 (Conformidade Visual & Acessibilidade):** Todos os novos componentes DEVEM usar exclusivamente tokens semânticos (`bg-background`, `bg-card`, `bg-primary`, `text-foreground`, `border-border`), sem cores hex/rgb literais, sem `!important`, sem classes com colchetes arbitrários desnecessários, com `:focus-visible:ring-2` e altura mínima `h-11` (`44px`) nos controles interativos.
5. **R5 (Templates Clonáveis no Builder):** O Omni-Builder DEVE oferecer os novos blocos modulares na árvore de seções e 2 templates completos clonáveis (`template_landing_ml_partner` e `template_landing_weasy_saas`) em `omni-templates.ts`.

## 2. Critérios de Aceite & Evidências

- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1 nos arquivos modificados/criados.
- Testes automatizados Vitest cobrindo renderização mobile/desktop, estados vazios honestos (sem mídia fake) e registro no Omni-Builder.
- `npm run build` com Exit Code 0.
