# SPEC-FLIGHT-CONNECTIONS-AND-LAYOVER — Integridade de Conexões, Escalas e Tempo de Conexão em Propostas Aéreas

## 1. Contexto e Causas-Raiz Identificadas
1. **Falso "Voo direto" com `stops_count > 0`**: `TravelFlightItineraryCard` calculava `stopsCount = Math.max(0, legs.length - 1)` ignorando `segment.stops_count` quando `connection_airports` ou `legs` não estavam preenchidos, e `buildSynthesizedLegs` atribuía `duration_text: "Voo direto"` mesmo quando `stops_count > 0`.
2. **Desalinhamento de Direção (Ida vs Volta)**: `studio-sidebar-editor.tsx` verificava apenas `f.type === "outbound"`, exibindo `(Volta)` para trechos criados apenas com `leg: "ida"`. Em paralelo, `proposal-web-showcase.tsx` usava `.includes("id")` em `leg` sem considerar contexto quando ambos os trechos vinham sem `type` ou duplicados, gerando `VOO DE IDA` em múltiplos trechos.
3. **Descarte na Extração OCR e Hidratação**: `processOperatorQuoteOcr` e `unified-proposal-workspace.tsx` descartavam `connection_airports`, `connection_wait`, `layover_duration`, `total_duration`, `connection_details` e `legs` ao normalizar e hidratar os trechos. O extrator determinístico (`quote-ocr-normalizer.ts`) também não capturava quantidade de paradas, aeroportos de conexão e tempo de espera.
4. **Ausência de Configuração no Editor e Omissão na Projeção Pública**: `StudioSidebarEditor` e `unified-proposal-workspace.tsx` não possuíam inputs de tempo de conexão (`connection_wait` / `connection_details[].layover_duration`) nem duração total (`total_duration`), o input de bagagem sem label induzia preenchimento acidental de texto de conexão, e `publicFlights` em `travel-proposal.functions.ts` filtrava fora `leg`, `total_duration`, `connection_wait`, `layover_duration` e `connection_details`.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Consistência de Paradas na Renderização):** Enquanto `stops_count > 0` ou `connection_airports.length > 0` ou `legs.length > 1`, o sistema DEVE calcular `stopsCount` como o máximo entre essas fontes e NUNCA exibir `"Voo direto"` na barra visual ou nos detalhes do trecho.
- **REQ-02 (Extração OCR e Determinística de Conexões e Tempos):** Quando uma cotação/voucher mencionar conexões/escalas (ex.: `"1 conexão em GRU"`, `"espera de 2h 15m"`, `"XAP -> GRU -> MCZ"` ou pernas separadas), os extratores (`processOperatorQuoteOcr`, `quote-ocr-normalizer`, `multimodal-ocr`, `parseOperatorVoucherAI`) DEVEM extrair `stops_count`, `connection_airports`, `connection_wait`/`layover_duration`, `connection_details`, `total_duration` e `legs` (calculando inclusive tempo entre pernas consecutivas quando horários estiverem presentes).
- **REQ-03 (Configuração Tátil e Bidirecional no Editor):** No painel do Studio (`StudioSidebarEditor`) e no criador de proposta (`unified-proposal-workspace.tsx`), o agente DEVE conseguir configurar direção (`Ida` / `Volta` / `Trecho`), número de paradas (`0`, `1`, `2+`), aeroportos IATA de conexão, tempo de conexão (geral e por aeroporto de conexão), duração total do voo e bagagem com rótulos explícitos e sincronização automática entre `stops_count` e `connection_airports`.
- **REQ-04 (Persistência e Projeção Pública Integral):** `FlightSegmentDTO`, `Flight` e `publicFlights` DEVEM preservar `leg`, `type`, `arrival_date`, `total_duration`, `duration`, `connection_wait`, `layover_duration`, `connection_airports`, `connection_details` e `legs` com `layover_duration_after` e `layover_notes`.
- **REQ-05 (Exibição Honesta em Web e PDF):** `ProposalWebShowcase`, `proposal-editorial-mapper`, `TravelFlightItineraryCard`, `ProposalCanvasRenderer` e os templates PDF (`TemplateBentoGrid`, `TemplateEditorialFlat`, `TemplateExecutivo`, `TemplateLandscape`, `TemplateDarkPremium`, `TemplateVerticalPremium`) DEVEM exibir quantidade de paradas, aeroportos de conexão e tempo de conexão configurados/extraídos, sem rótulos falsos.

## 3. Arquivos no Escopo
- `src/lib/tourism/flight-connections.ts`
- `src/services/travel-proposal.functions.ts`
- `src/services/proposals.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/services/multimodal-ocr.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/lib/tourism/quote-ocr-normalizer.ts`
- `src/lib/tourism/proposal-editorial-mapper.ts`
- `src/components/classifieds/travel-flight-itinerary-card.tsx`
- `src/components/tourism/studio/proposal-web-showcase.tsx`
- `src/components/tourism/studio/studio-sidebar-editor.tsx`
- `src/components/tourism/studio/proposal-canvas-renderer.tsx`
- `src/components/tourism/unified-proposal-workspace.tsx`
- `src/components/tourism/proposals/templates/TemplateBentoGrid.tsx`
- `src/components/tourism/proposals/templates/TemplateEditorialFlat.tsx`
- `src/components/tourism/proposals/templates/TemplateExecutivo.tsx`
- `src/components/tourism/proposals/templates/TemplateLandscape.tsx`
- `src/components/tourism/proposals/templates/TemplateDarkPremium.tsx`
- `src/components/tourism/proposals/templates/TemplateVerticalPremium.tsx`
- Testes unitários/regressão em `src/lib/tourism/` e `src/services/__tests__/`.

## 4. Critérios de Aceite e Evidência
- Testes unitários reproduzindo o bug (`stops_count: 1` sem `connection_airports` exibindo resumo de conexão e não `"Voo direto"`), extração determinística de conexões/tempo de espera, normalização OCR, projeção `publicFlights` e sincronização editor <-> showcase.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
