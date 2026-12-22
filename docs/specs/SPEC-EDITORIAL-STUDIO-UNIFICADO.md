# SPEC-EDITORIAL-STUDIO-UNIFICADO

## Objetivo
Unificar o Editor de Publicação do Calendário Editorial (`EditorialComposerDialog`) em um estúdio nativo, modular e sem legado, reutilizando integralmente as engines existentes (`SOCIAL_TEMPLATES_REGISTRY`, `CreativeArtboardRenderer`, `StudioCanvas`, `SlideRendererEscamas`, `CarouselStudioEditor`, `VideoStudioEditor`, `TravelPromoFlyerModal`, `html2canvas-safe`, `pdf-export`), adicionando palco de visualização em proporção lógica exata sem compressão, mockups fiéis por canal/formato e preview físico de impressão em papel/adesivo com texturas procedurais, sangria e marcas de corte.

## Requisitos (EARS)
1. **Quando** o usuário abrir o Editor de Publicação, o sistema **deve** exibir uma interface ampla de estúdio com painel de edição à esquerda e palco de visualização (`EditorialMockupStage`) à direita usando `ResizeObserver` e escala proporcional (`transform: scale`) sobre as dimensões lógicas reais do arquivo gerado.
2. **Quando** o usuário alternar entre canais (`instagram_feed`, `instagram_reels`, `instagram_stories`, `whatsapp_campaign`, `whatsapp_status`, `app_vitrine`, `google_business`, `email_marketing`, `print_material`) ou formatos (`ig_feed_4_5`, `ig_feed_1_1`, `ig_story_9_16`, `ig_reels_9_16`, `wa_status_9_16`, `wa_card_16_9`, `app_card_16_9`, `google_post_4_3`, `email_600`, `print_a4`, `print_a5`, `print_flyer_10x15`, `sticker_round`, `sticker_square`), o sistema **deve** atualizar automaticamente o frame lógico para as dimensões exatas do destino sem distorção ou compressão.
3. **Quando** o modo *Safe Zones* estiver ativado em formatos verticais (Stories/Reels/Status) ou impressos (A4/A5/Flyer/Adesivo), o sistema **deve** exibir guias de área útil, sangria (bleed 3mm) e marcas de corte (crop marks) sem poluir o arquivo exportado.
4. **Quando** o modo de impressão (`print`) estiver selecionado, o sistema **deve** renderizar o artefato sobre `EditorialPrintSurface` com textura procedural realista do substrato escolhido (`couche_matte`, `couche_gloss`, `offset_natural`, `kraft`, `vinyl_white`, `vinyl_clear`) e geometria de corte (`rect`, `rounded`, `circle`).
5. **Quando** o usuário acessar a aba **Templates**, o sistema **deve** carregar diretamente o catálogo real `SOCIAL_TEMPLATES_REGISTRY` filtrável por nicho e proporção, permitindo visualizar e anexar a arte gerada diretamente à publicação.
6. **Quando** o usuário acessar a aba **Arte & Temas**, o sistema **deve** reutilizar `CreativeArtboardRenderer` (6 temas, arquétipos, overlay %, QR Code) permitindo exportar a arte diretamente para `media_items` via `html2canvas-safe`.
7. **Quando** o usuário acionar **Camadas**, **Carrossel**, **Vídeo / Reels** ou **Flyer Pro**, o sistema **deve** abrir sob demanda (lazy load) as engines nativas `StudioCanvas`, `CarouselStudioEditor`, `VideoStudioEditor` e `TravelPromoFlyerModal` conectando o resultado exportado diretamente à publicação atual.
8. **Onde** o usuário acionar exportação no palco de preview, o sistema **deve** exportar a peça em alta resolução (PNG via `html2canvas-safe` ou PDF via `pdf-export`) preservando a proporção real e omitindo guias de safe zone e molduras de rede social.

## Invariantes
- Zero duplicação de engine de renderização, templates ou exportação.
- Zero alteração destrutiva nos fluxos existentes de UTM, Brand DNA, Kanban, Tarefas Pipe, Aprovação e WhatsApp Sync.
- Zero cores literais hex/rgb fora de tokens semânticos nos componentes de UI (exceção estrita para superfícies de renderização gráfica de canvas/papel quando documentado).
- Alvos de toque mínimos de 44px (`h-11 min-h-11`) e anéis `:focus-visible` em todos os controles interativos.
- Proibição de `!important` e valores arbitrários mágicos em classes Tailwind.

## Evidências Esperadas
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado.
- Testes unitários das funções de domínio editorial passando.
