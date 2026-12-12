# SPEC-20261128-BUILDER-100PCT-BLOCKS-MEDIA-SEALS-BIOLINK

## 1. Contexto e Objetivo
Consolidar a auditoria de 100% dos blocos registrados em `src/components/builder/registry.ts`, erradicar qualquer bloco com aba `Conteúdo` vazia, unificar duplicatas com preservação de aliases legados, transformar `Faixa de Selos, Logos & Parceiros` em um bloco completo com upload real para Supabase Storage + selos auditados opcionais, e introduzir controles avançados de mídia/aparência em todos os blocos com imagem, logo ou avatar (incluindo `Perfil BioLink`, `Botões & Links` e `Depoimentos de Clientes`).

## 2. Requisitos EARS
- **REQ-01 (Zero Aba Conteúdo Vazia — 100% dos Blocos):** O sistema DEVE garantir que 100% dos blocos de `SITE_BUILDER_BLOCKS` em `src/components/builder/registry.ts` possuam `defaultProps` não vazios ou campos inline dedicados em `BlockContentFields`, de modo que a aba `Conteúdo` nunca renderize vazia.
- **REQ-02 (Unificação de Duplicados com Aliases):** QUANDO existir bloco redundante no catálogo (ex.: `testimonial_carousel`, `info_cards`, `reputation_badges_strip`), o Picker DEVE exibir apenas o bloco canônico unificado (`testimonials_social_proof`, `trust_badges`), preservando compatibilidade retroativa para documentos existentes via `CANONICAL_BLOCK_ALIAS_MAP` e renderizadores alinhados.
- **REQ-03 (Faixa de Selos, Logos & Parceiros):** QUANDO o usuário editar `trust_badges` (ou alias `info_cards` / `reputation_badges_strip`), o editor inline DEVE disponibilizar:
  1. Botão `+ Adicionar Logo/Selo` com upload real via `MediaUploader` (Supabase Storage `public_media/builder`), `Título / Alt`, `Link opcional (href)`, reordenação (`Subir` / `Descer`) e ícone Lucide de fallback quando sem imagem;
  2. Toggles opcionais de selos auditados no banco (`CNPJ Verificado`, `Empresa Verificada Waesy`) que SÓ renderizam se os flags auditados existirem em `storeData` (proibido inventar ou presumir selo sem prova de banco — `AGENTS.md` B.33);
  3. Variantes de layout `Grade (2–6 colunas)`, `Carrossel`, `Marquee (Contínuo)`, `Mosaico` e `Lista`.
- **REQ-04 (Controles Avançados de Imagem, Logo e Mídia):** PARA TODO bloco com mídia, imagem, logo ou avatar, o inspetor e o schema `OmniBlockStylingSchema` DEVEM oferecer e aplicar no renderizador:
  1. Formato / Recorte (`mediaShape`): `original`, `square` (1:1), `squircle`, `circle` (Redondo), `landscape` (16:9);
  2. Enquadramento (`mediaObjectFit`): `contain` (`Conter — Logo inteiro`) vs `cover` (`Preencher — Cover`);
  3. Borda & Fundo do Item (`itemBorder`, `itemBorderWidth`, `itemBorderColor`, `itemBackgroundMode`: `transparent` vs `filled`);
  4. Opacidade (`mediaOpacity` 30%–100%), efeito `Monocromático (colorido no hover)` (`mediaMonochrome`) e tamanho/escala (`mediaSize`: `sm`/`md`/`lg`);
  5. Disposição em grade (`gridColumns` 2–6) ou faixa deslizante (`carousel` / `marquee`).
- **REQ-05 (Completude BioLink & Depoimentos):**
  1. `Perfil BioLink` (`biolink_profile_header`): upload de avatar + seletor de formato/recorte (`circle` Redondo / `squircle` Squircle / `square` Quadrado) + enquadramento (`cover`/`contain`) + capa/banner + nome + `@handle` + bio integral (`B.35`) + selo verificado + 5 redes sociais;
  2. `Botões & Links` (`biolink_action_buttons`): imagem de fundo por botão, ícone, fonte, cor do texto, estilo (`solid`, `outline`, `glass`, `gradient`, `image`), cor e espessura da borda, e formato (`pill`, `squircle`, `square` Reto);
  3. `Depoimentos de Clientes` (`testimonials_social_proof`): criação inline com foto + formato do avatar + nome + cargo + nota 1–5 + comentário, layout `Grade` / `Carrossel` / `Marquee` / `Lista`, e aba `Dados` (`supportsDataBinding: true`) permitindo vincular avaliações reais da loja (`entity: "reviews"`).
- **REQ-06 (Aba Dados Inteligente & Background de Seção/Página):** A aba `Dados` SÓ DEVE aparecer quando `blockSupportsDataBinding(def) === true`. A aba `Aparência` DEVE suportar cor sólida, gradiente ou upload de imagem/vídeo com overlay e blur por seção, além do Background Global da página.

## 3. Escopo de Arquivos Autorizados
- `docs/specs/SPEC-20261128-BUILDER-100PCT-BLOCKS-MEDIA-SEALS-BIOLINK.md` (novo)
- `src/lib/builder/media-styling-utils.ts` (novo)
- `src/styles.css` (keyframe canônico `waesy-marquee-track` com `prefers-reduced-motion`)
- `src/types/omni-builder.ts` (estender `OmniBlockStylingSchema`, `TestimonialsBlockDataSchema` e `BlockDataBindingSchema`)
- `src/components/builder/registry.ts` (preencher `defaultProps` dos 4 blocos vazios, atualizar `trust_badges`, `biolink_profile_header`, `reputation_badges_strip`)
- `src/components/commerce/dynamic-sections/trust-badges.tsx` (logos reais, links, selos DB auditados, marquee, controles de mídia)
- `src/components/commerce/dynamic-sections/reputation-badges-strip.tsx` (alinhamento com selos/logos reais preservando integridade de proveniência)
- `src/components/commerce/dynamic-sections/biolink-sections.tsx` (`avatarShape`, `avatarObjectFit`, estilos de mídia e label `Reto`)
- `src/components/builder/blocks/TestimonialsSocialProof.tsx` (`marquee`, `mediaShape`, `mediaObjectFit`, `mediaMonochrome`, `itemBorder`, `itemBackgroundMode`, `gridColumns`)
- `src/components/builder/blocks/MediaGalleryMosaic.tsx` (`mediaShape`, `mediaObjectFit`, `mediaOpacity`, `mediaMonochrome`, `itemBorder`, `itemBackgroundMode`, `gridColumns`, `marquee`)
- `src/components/builder/ClassicBlockAdapter.tsx` (propagar `design_tokens` com novos campos de mídia e `storeData`)
- `src/components/builder/OmniEditor.tsx` (`BlockContentFields` de `trust_badges`, `biolink_profile_header`, `biolink_action_buttons`, `testimonials_social_proof`)
- `src/components/builder/universal-block-inspector.tsx` (`DEDICATED_INLINE_SKIP_KEYS`, `Marquee`, `Colunas 2–6`, painel de Controles Avançados de Mídia na aba `Aparência`, entidade `reviews` na aba `Dados`)
- `src/components/builder/registry-100pct-audit-and-media-controls.test.tsx` (novo)
- `docs/design/DECISIONS.md` (`DEC-586`)

## 4. Invariantes & Gates
- Zero violações P0/P1 em `node scripts/design-lint.mjs --ratchet` (grade 4px `DL-03`, `h-11 min-h-11` `DL-14`, `focus-visible:ring-2` `DL-15`, `motion-reduce` `DL-28`, zero `DL-31`, zero hex/colchetes `DL-01`/`DL-02`).
- Zero selos verificados falsos ou presumidos (`AGENTS.md` B.33).
- Exit Code 0 em `design-lint --ratchet`, `tsc --noEmit`, `vitest run` e `npm run build`.
