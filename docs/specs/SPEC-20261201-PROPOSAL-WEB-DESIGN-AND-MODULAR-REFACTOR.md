# SPEC-20261201-PROPOSAL-WEB-DESIGN-AND-MODULAR-REFACTOR

- **Data:** `2026-12-01`
- **Escopo:** `_store.proposta.$token.tsx`, `proposal-normalization.ts`, `proposal-web-page-builder.tsx`, `proposal-web-showcase.tsx` e submódulos `src/components/tourism/studio/showcase/*`.

## Requisitos (EARS)

1. **Header Minimalista (`_store.proposta.$token.tsx`):**
   - QUANDO a página pública `/proposta/$token` for renderizada, a barra superior DEVE operar como barra full-bleed translúcida (`sticky top-0 z-30 bg-background/85 backdrop-blur-md border-b border-border/50`) com no máximo 1 CTA primário (`Registrar aceite`), mantendo `Página Web` / `Lâmina PDF`, `Consultor IA`, `Baixar PDF` e `WhatsApp` acessíveis com altura mínima `h-11` e `:focus-visible`.
2. **Superfície e Borda Personalizável (`card_surface_style`):**
   - ONDE o usuário configurar a Página Web no `ProposalWebPageBuilder`, o sistema DEVE oferecer `card_surface_style` (`"borderless" | "tinted_border" | "hairline"`) persistido em `ProposalWebPageDTO`.
   - SE `card_surface_style === "borderless"` (padrão para `editorial` e `boutique`), ENTÃO os cards de Hero, Resumo, Hospedagens, Blocos e Painel de Investimento NÃO DEVEM exibir bordas cinzas visíveis, separando-se por contraste tonal (`--p-surface` / `--p-subtle`) e espaçamento.
   - SE `card_surface_style === "tinted_border"`, ENTÃO os cards DEVEM usar borda tonal derivada da cor do card/marca (`--p-brand-border`).
   - SE `card_surface_style === "hairline"`, ENTÃO os cards DEVEM usar fio sutil (`--p-border`).
3. **Eliminação de Containeritis (`DL-31`) e Reuso de Galeria:**
   - NO bloco de Hospedagens, `Check-in / Check-out / Acomodação` NÃO DEVE renderizar caixa cinza encaixotada dentro do card do hotel; DEVE usar faixa estruturada com divisor sutil.
   - NO Hero (`split` e demais presets), logo, data/passageiros e mídia NÃO DEVEM acumular bordas cinza individuais, reutilizando `ProposalMediaCarousel` quando houver múltiplas mídias.
4. **Refatoração Modular Sem Perda Funcional:**
   - EXTRAIR utilitário compartilhado de superfície (`showcase-surface.ts`) e subcomponentes coesos em `src/components/tourism/studio/showcase/`, preservando 100% dos 20 tipos de bloco e contratos de props existentes.

## Critérios de Aceite
- Testes Vitest cobrindo `card_surface_style`, resolução de tokens e renderização dos blocos sem regressão.
- `npm run lint:design`, `npm run check:cycles`, `npm run check:types-ssot`, `npm run check:duplication:warn`, `npm run audit:buttons` com `EXIT=0`.
- `npm run build`, `preflight-release.mjs --allow-dirty` (`dist/_worker.js/index.js < 24.5 MB`) e deploy em produção (`usewaesy`) com HTTP `200`.
