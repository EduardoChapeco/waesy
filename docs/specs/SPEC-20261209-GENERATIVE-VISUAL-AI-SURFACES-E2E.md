# SPEC-20261209-GENERATIVE-VISUAL-AI-SURFACES-E2E

## 1. Objetivo e Escopo
Elevar todas as interfaces conversacionais de IA do ecossistema Waesy (Copilot Workspace, Copilot Civil, Assessor Local Drawer, Chats Vendedor/SDR de Loja/Produto/Classificado, Simulador do Estudio de Agentes e SSE AI Stream) para responderem inline com superficies visuais estruturadas e interativas (Mapas reais MapLibre + OSM com pinos filtraveis, Grids Editoriais Bento/Vitrine com fotos e precos reais, Cartoes de Spotlight com horarios e WhatsApp, Dashboards KPI + Graficos, Matrizes Comparativas e Galerias de Midia com lightbox) ancoradas exclusivamente em dados reais verificados no banco de dados.

## 2. Requisitos Normativos (Sintaxe EARS)
1. **REQ-GV-01 (Bento Editorial & Descoberta):** WHEN o Copilot ou fluxo SSE localizar itens reais da plataforma (lojas, produtos, eventos, viagens, classificados, noticias), THE SYSTEM SHALL emitir `visual_bento_grid` com imagem real validada (quando houver), preco formatado em BRL, localizacao, selo de verificacao, filtro por categoria/tipo e CTA navegavel.
2. **REQ-GV-02 (Mapa Interativo Real Inline):** WHEN ao menos um item ou estabelecimento retornado possuir coordenadas numericas validas (`lat`, `lng`), THE SYSTEM SHALL emitir e renderizar inline `interactive_map` usando `<MapLibreCanvas />` com marcadores clicaveis sincronizados a lista horizontal de locais, filtro por categoria, links de rota e contato real WhatsApp. WHEN nenhum item possuir coordenadas numericas validas, THE SYSTEM SHALL omitir o canvas de mapa e renderizar cartoes de endereco honestos sem inventar pins nem distancias.
3. **REQ-GV-03 (Politica Anti-Fake Estrita - AGENTS.md B.33):** WHEN campos como `rating`, `is_open`, `distance_km`, `price_cents` ou `image_url` estiverem ausentes ou nulos na fonte real, THE SYSTEM SHALL omitir o elemento visual correspondente sem fabricar avaliacoes, horarios, distancias ou imagens de estoque.
4. **REQ-GV-04 (Order Tracker & Ferramentas MCP):** WHEN `OrderTrackerBlock` exibir coordenadas reais de rastreamento ou quando ferramentas MCP retornarem locais, catalogos ou metricas executivas/financeiras, THE SYSTEM SHALL renderizar mapas reais `<MapLibreCanvas />`, `kpi_dashboard`, `inline_chart` ou `visual_bento_grid` inline no chat.
5. **REQ-GV-05 (Chats SDR & Simulador de Agentes):** WHEN `chatWithSDR` ou `runAiAgentSandboxSimulationFn` responder sobre localizacao/horarios, fotos, opcoes/comparacao ou condicoes de pagamento, THE SYSTEM SHALL anexar `structuredPayload` deterministico fundamentado nos dados reais da loja/item e renderiza-lo via `<CopilotMessageRenderer />` + `<StructuredMessageView />` no `AiSdrChat`, `ProductAiSdrChat` e `AiAgentStudioAndSimulator`.
6. **REQ-GV-06 (Fontes Clicaveis e Conformidade Visual):** WHEN mensagens do Copilot exibirem `sources`, THE SYSTEM SHALL renderizar chips clicaveis seguros (rotas internas validadas via `isValidWaesyInternalRoute` ou URLs `https://`) e SHALL manter 0 violacoes P0/P1 no Design Lint, `npm run typecheck` com Exit Code 0 e `npm run build` com Exit Code 0.

## 3. Arquivos no Escopo
- **Novos:**
  - `src/lib/ai/visual-blocks.ts`
  - `src/components/chat/visual-blocks/InlineInteractiveMapBlock.tsx`
  - `src/components/chat/visual-blocks/VisualBentoGridBlock.tsx`
  - `src/components/chat/visual-blocks/PlaceSpotlightBlock.tsx`
  - `src/components/chat/visual-blocks/InlineKpiDashboardBlock.tsx`
  - `src/components/chat/visual-blocks/ComparisonMatrixBlock.tsx`
  - `src/components/chat/visual-blocks/MediaGalleryBlock.tsx`
  - `src/components/chat/visual-blocks/index.ts`
  - `src/services/__tests__/generative-visual-ai-surfaces-e2e.test.ts`
- **Modificados (Mutacao Cirurgica):**
  - `src/components/chat/structured-message-view.tsx`
  - `src/components/chat/ai-chat-shell.tsx`
  - `src/components/chat/waesy-copilot-drawer.tsx`
  - `src/lib/copilot-action-dispatcher.ts`
  - `src/design-system/copilot/widget-registry.ts`
  - `src/services/copilot-internal-search.ts`
  - `src/routes/api.ai.stream.ts`
  - `src/services/copilot-react-orchestrator.ts`
  - `src/services/ai-conversations.functions.ts`
  - `src/services/ai-sdr.functions.ts`
  - `src/components/commerce/ai-sdr-chat.tsx`
  - `src/components/commerce/product-ai-sdr-chat.tsx`
  - `src/services/store-knowledge.functions.ts`
  - `src/components/atendimento/ai/AiAgentStudioAndSimulator.tsx`
  - `src/routes/workspace.configuracoes.inteligencia-artificial.tsx`
  - `docs/design/DECISIONS.md`
