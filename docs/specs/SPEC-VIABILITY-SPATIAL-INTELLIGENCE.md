# SPEC-VIABILITY-SPATIAL-INTELLIGENCE — Refatoração Map-First da Tela de Viabilidade e Geomarketing

## 1. Diagnóstico End-to-End (Estado Anterior vs Estado Alvo)
1. **Interface e Layout (`src/routes/workspace.viabilidade.tsx`)**:
   - **Problemas anteriores:** Cabeçalho com badges de marketing interno, parágrafo descritivo prolixo, 6 botões competindo no topo, faixa horizontal de 8 botões de cidades pré-calibradas, formulário estático de 8 campos ocupando mais de 55% da dobra acima do mapa, auto-execução bloqueante ao montar a tela sem estudo prévio, e parede fixa com `grid-cols-5`, `card dentro de card` (DL-31) e excesso de blocos concorrentes.
   - **Estado alvo:** Superfície Map-First em tela cheia dentro do `WorkspaceShell` (full-bleed), com barra superior minimalista de contexto e um **Card Flutuante Inteligente** ancorado no canto inferior esquerdo (desktop) / gaveta inferior (mobile), operando por máquina de estados (`input` -> `analyzing` -> `result`) e um `Sheet` lateral (`size="dossier"`) para o Dossiê Executivo completo, Canvas e Matriz SWOT editáveis.
2. **Mapa Interativo (`src/components/simlab/GeomarketingInteractiveMap.tsx`)**:
   - **Problemas anteriores:** Altura fixa limitada, barra de controles pesada acima do mapa, overlay opaco bloqueando o mapa durante simulação, execução imediata sem prévia ao clicar em qualquer esquina, uso de cores hex literais (`buildCanvasColor`) e classes arbitrárias com colchetes (`dark:[&_.maplibregl-canvas]:...`).
   - **Estado alvo:** Mapa full-bleed interativo com controles flutuantes no topo direito (sem colisão com o `WorkspaceQuickChatDock` no canto inferior direito), cores lidas em runtime a partir dos tokens CSS, prévia visual de ponto clicado (`pendingPin`), `flyTo` para concorrente/âncora selecionado e card compacto de inspeção + auditoria web real.
3. **Motor BFF e Latência (`src/services/geomarketing-cortex.functions.ts` e `src/services/ibge-market-intelligence.functions.ts`)**:
   - **Problemas anteriores:** `getIbgeMarketIntelligence` baixava todos os 5.570 municípios brasileiros mesmo para polos já mapeados em `FALLBACK_CITIES`; consultas IBGE e Overpass/Supabase rodavam em série; chamada de IA (`executeUnifiedAiCall`) não tinha timeout curto; endereço duplicava cidade/UF no geocoding; defaults de ticket (R$ 58) ignoravam o nicho real da loja; `pharmacy` e `supermarket` viravam âncoras mesmo em estudos de saúde ou varejo; loader não filtrava por `storeId` e `market_viability_studies` não rehidratava Porter, Sexy Canvas, Recomendações e métricas extras do IBGE.
   - **Estado alvo:** Fast-path de IBGE para polos conhecidos com timeout curto (2.5s), paralelismo real (`Promise.all`) entre descoberta territorial e IBGE, race de 3.5s na síntese LLM com fallback determinístico completo, sanitização de endereço, defaults coerentes por nicho, classificação OSM contextual ao nicho e rehidratação completa filtrada por `storeId`.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Map-First Full-Bleed):** Quando o usuário acessar `/workspace/viabilidade`, o `WorkspaceShell` deve renderizar o contêiner em modo full-bleed e o mapa interativo deve ocupar 100% da viewport útil desde o primeiro frame, sem bloqueio por spinner em tela cheia.
- **REQ-02 (Card Flutuante em Máquina de Estados):** Enquanto estiver na tela de viabilidade, o sistema deve exibir um card flutuante no canto inferior esquerdo (desktop) ou gaveta inferior (mobile), recolhível para pílula compacta, alternando entre os estados `input`, `analyzing` e `result`.
- **REQ-03 (Formulário Inteligente Estilo IA):** Quando o card estiver no estado `input`, o usuário deve poder descrever o negócio, localização, ticket, aluguel e raio em linguagem natural no campo principal, recebendo extração determinística imediata em tags visuais e opção discreta de abrir ajustes manuais (`Parâmetros`) e polos regionais.
- **REQ-04 (Prévia de Esquina no Mapa):** Quando o usuário clicar em qualquer coordenada do mapa, o sistema deve posicionar um marcador de prévia (`pendingPin`) e atualizar o endereço/coordenadas no card sem disparar imediatamente uma re-execução pesada até confirmação ou clique explícito.
- **REQ-05 (Progresso Não-Bloqueante):** Enquanto `runCortexViabilityAndGeomarketingStudy` estiver em execução (`analyzing`), o card deve exibir o avanço por 4 etapas claras mantendo o mapa totalmente visível e interativo.
- **REQ-06 (Resultado em Sub-etapas e Sincronia com Mapa):** Quando houver estudo ativo (`result`), o card deve permitir navegar entre `Resumo`, `Mercado`, `Concorrentes` e `Plano`; ao selecionar um concorrente no card, o mapa deve centralizar no ponto e abrir a inspeção com auditoria web real sob demanda.
- **REQ-07 (Dossiê Completo em Sheet):** Quando o usuário acionar `Abrir dossiê`, o sistema deve abrir um `Sheet` (`size="dossier"`) contendo Visão Geral (IBGE, 5 Forças de Porter, Gatilhos, Recomendações), Opinião de Clientes e editor completo do Business Model Canvas + SWOT com persistência via `saveViabilityCanvasAndSwot` e exportação PDF/WhatsApp.
- **REQ-08 (Performance e Integridade de Dados BFF):** Quando `runCortexViabilityAndGeomarketingStudy` for executado, o servidor deve rodar descoberta espacial e IBGE em paralelo, respeitar timeouts de contingência (Nominatim 2.5s, IBGE 2.5s, Overpass 3.0s, IA 3.5s), classificar `supermarket`/`pharmacy` como concorrente quando pertencente ao nicho analisado, e persistir/rehidratação integralmente os blocos estratégicos filtrados por `storeId`.
- **REQ-09 (Conformidade Anti-Fake e Design Lint):** Nenhuma métrica sintética de avaliação ou preço de concorrente pode ser fabricada; o código deve manter zero violações P0/P1 em `scripts/design-lint.mjs --ratchet` (zero cores hex/rgb em `.tsx`, zero colchetes arbitrários, zero card dentro de card DL-31, zero grids >2 colunas para cards densos DL-32, foco visível DL-15, `motion-reduce` DL-28, botões <= 3 palavras DL-24).

## 3. Arquivos no Escopo
- `docs/specs/SPEC-VIABILITY-SPATIAL-INTELLIGENCE.md` (edição)
- `src/lib/viability/smart-prompt-parser.ts` (novo)
- `src/lib/viability/__tests__/smart-prompt-parser.test.ts` (novo)
- `src/lib/viability/printable-dossier.ts` (novo)
- `src/lib/geo-analytics.ts` (edição)
- `src/services/ibge-market-intelligence.functions.ts` (edição)
- `src/services/geomarketing-cortex.functions.ts` (edição)
- `src/components/workspace/workspace-shell.tsx` (edição)
- `src/styles.css` (edição)
- `src/components/simlab/GeomarketingInteractiveMap.tsx` (edição)
- `src/components/simlab/ViabilityFloatingCard.tsx` (edição)
- `src/components/simlab/ViabilityDossierSheet.tsx` (edição)
- `src/routes/workspace.viabilidade.tsx` (edição)
- `supabase/migrations/20270726000000_viability_rls_and_storage_policies.sql` (novo)
- `supabase/migrations/20270727000000_viability_v3_columns_and_radar_sync.sql` (novo)
- `src/services/mining/viability-real-miner.server.ts` (novo)
- `src/services/mining/__tests__/viability-real-miner.test.ts` (novo)
- `src/services/company-ai-context.server.ts` (edição)
- `src/lib/data/cities-brazil-catalog.ts` (edição)
- `src/services/__tests__/geomarketing-and-support-schema.test.ts` (edição)
- `src/lib/__tests__/geo-analytics-cortex360.test.ts` (edição)
- `docs/design/DECISIONS.md` (edição)

## 4. Critérios de Aceite
1. `npx vitest run src/lib/viability/__tests__/smart-prompt-parser.test.ts src/services/__tests__/geomarketing-and-support-schema.test.ts src/lib/__tests__/geo-analytics-cortex360.test.ts` com 100% de aprovação.
2. `npm run typecheck` com Exit Code 0.
3. `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
4. `npm run build` com Exit Code 0.

## 5. Revisão v2 — Integridade de Dados Reais, Segurança BFF/RLS, Reverse Geocoding e UX Refinada
- **REQ-10 (IBGE SIDRA Real Censo 2022 + PIB Atual):** `getIbgeMarketIntelligence` deve consultar o Censo 2022 (`agregados/4714/periodos/2022/variaveis/93|614|6318`) e PIB Municipal mais recente (`agregados/5938/periodos/-1/variaveis/37`), cacheando a lista de municípios por 24h e retornando indisponibilidade honesta (`0` / `isDataAvailable: false`) quando o dado não existir, sem fabricar `perCapitaGdp` ou injetar dados de outra cidade.
- **REQ-11 (Overpass Multi-Mirror & Cobertura Completa de Nichos):** `discoverCompetitorsAndUrbanAnchors` deve consultar `node` e `way` via bounding box (`out center 50`) em paralelo nos mirrors Overpass com fallback resiliente, cobrindo todos os nichos (`turismo`, `servicos`, `varejo`, `imobiliario`, `fitness`, `gastronomia`), excluindo a própria loja do usuário e preservando metadados reais do OSM (`website`, `phone`, `whatsapp`, `instagram`, `openingHours`, `brand`).
- **REQ-12 (Zero Fallbacks Inventados no Motor):** `runCortexViabilityAndGeomarketingStudy` e `listViabilityStudies` não devem fabricar `ibge_vehicle_fleet`, `ibge_schooling_rate_pct`, scores fixos de Porter (`42`, `55`, `48`) ou `ibge_population` de Chapecó; objeções e direcionadores devem refletir o nicho real analisado e sinalizar `persisted: false` se a gravação no banco falhar.
- **REQ-13 (Segurança Multi-Tenant & Storage RLS):** `runCortexViabilityAndGeomarketingStudy`, `listViabilityStudies`, `saveViabilityCanvasAndSwot`, `deleteViabilityStudy`, `reverseGeocodeCoordinates` e `inspectCompetitorWebPresence` devem exigir usuário autenticado e validar `assertStoreAccess(identity, STAFF_ROLES, storeId)` quando `storeId` estiver presente, acompanhados de migration RLS para `market_viability_studies`, `store_viability_studies` e `storage.objects` (`viability-reports`).
- **REQ-14 (Isócronas OKLCH -> RGB & Mapa Sem Colisão):** `GeomarketingInteractiveMap` deve converter tokens OKLCH para `rgb(r, g, b)` via `getImageData` antes de passar ao MapLibre GL, desacoplar `flyTo` de toggles de camada, observar mudança de tema dark/light e posicionar controles sem colisão com a barra topo-esquerda no mobile.
- **REQ-15 (Reverse Geocoding ao Marcar Esquina):** Ao clicar no mapa ou usar GPS, `workspace.viabilidade.tsx` deve resolver o endereço, cidade e UF reais via `reverseGeocodeCoordinates` e atualizar os campos do formulário.
- **REQ-16 (Dossiê Exportável Íntegro):** `buildViabilityPrintableHtml` (`src/lib/viability/printable-dossier.ts`) deve gerar documento HTML A4 completo mesmo com o `Sheet` fechado; `exportViabilityStudyDossier` deve salvar `.html` com `text/html; charset=utf-8` (sem gravar HTML com MIME `.pdf`) e a impressão deve usar iframe/janela isolada do relatório.
- **REQ-17 (Anti-AI & UX Completa):** `ViabilityFloatingCard` deve eliminar `<Sparkles />` (C.21), exibir âncoras urbanas além de concorrentes na aba `Locais`, permitir cancelamento da análise em curso, sincronizar `formState` ao alternar histórico e permitir excluir estudos salvos.

## 6. Revisão v3 — Território IBGE 3 Níveis, Mineração Real Web/CNPJ/BCB, Promoção para Radar & Ticket Real do Catálogo
- **REQ-18 (IBGE em 3 Níveis e Código Municipal Exato):** `GLOBAL_BRAZIL_CITIES_CATALOG` e `getIbgeMarketIntelligence` devem diferenciar população municipal (ex.: São Miguel do Oeste `4217204`, `44.330` hab.), microrregião imediata (agregando população Censo 2022 dos municípios vizinhos via SIDRA 4714 em lote, `172.124` hab. em 20 municípios) e macrorregião intermediária (`Chapecó / Oeste Catarinense`), com fast-path por slug direto em `localidades/municipios/{slug}`.
- **REQ-19 (Geocodificação Exata em Cascata):** `geocodeExactLocation` (`src/services/mining/viability-real-miner.server.ts`) deve priorizar pin explícito do mapa -> Nominatim endereço completo -> Photon endereço completo -> CEP via BrasilAPI v2 -> Nominatim centro municipal -> catálogo oficial do IBGE, registrando `geocode_precision` e `geocode_source`.
- **REQ-20 (Mineração Real Multi-Fonte & Enriquecimento CNPJ):** `discoverCompetitorsAndUrbanAnchors` deve cruzar `market_competitors` (Radar da loja), `directory_listings`, `stores`, Overpass OSM (`office="travel_agent"` para turismo) e `mineRealWebCompetitorsForNiche` (Firecrawl Search + DuckDuckGo HTML + BrasilAPI CNPJ) quando houver `< 5` concorrentes locais, sem fabricar dados sintéticos.
- **REQ-21 (Contexto Macro BCB, CNPJ da Loja & SWOT/BMC por Nicho):** `runCortexViabilityAndGeomarketingStudy` deve enriquecer o estudo com indicadores Banco Central Olinda (`SELIC`, `USD`, `IPCA`), CNPJ/CNAE da empresa via BrasilAPI e SWOT/BMC livres de jargão de entrega (`resolveNicheStrategicScope`), registrando `data_sources` auditáveis e persistindo em `simlab_synthesis` com rehidratação em `listViabilityStudies`.
- **REQ-22 (Promoção ao Radar de Marca & Ticket Real do Catálogo):** Concorrentes descobertos devem poder ser promovidos em 1 clique para `market_competitors` via `promoteViabilityCompetitorToRadar` (com validação de tenant e deduplicação). O loader de `workspace.viabilidade.tsx` deve pré-carregar a mediana real de preços do catálogo (`getStoreViabilityAvgTicketCents`) antes de cair no fallback por nicho, e `company-ai-context.server.ts` deve passar `state` para `getIbgeMarketIntelligence` e ler `simlab_synthesis`/`discovered_competitors` corretamente.
