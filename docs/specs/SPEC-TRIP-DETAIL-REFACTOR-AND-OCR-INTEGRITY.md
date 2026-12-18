# SPEC-TRIP-DETAIL-REFACTOR-AND-OCR-INTEGRITY

## 1. Escopo e Objetivo
Refatoração completa ponta a ponta (OCR -> BFF -> Persistência -> UI) do módulo de detalhes de viagem (`/workspace/turismo/viagens/$id`), eliminando:
1. Perdas silenciosas de dados extraídos via OCR (`transfers`, `tours`, `insurance`, `tickets`, `flights.locator`, `hotels` no merge híbrido, `installments.barcode`, `rooms`, `emergency_contacts`).
2. Bugs de exibição de dados (deslocamento `-1 dia` por timezone UTC no header, exibição de placeholder `PNR ABC123`, `tour.included` tratado como boolean quando é `string[]`).
3. Desordem visual, violações de Design System (`DL-31` Containeritis, botões duplicados no header, múltiplas ações primárias, falta de hierarquia e ausência de layout 2 colunas desktop).

## 2. Requisitos em Sintaxe EARS

### 2.1 Integridade do Pipeline OCR e Persistência
- **REQ-OCR-01 (Escalonamento de Transfers/Tours/Seguro):** QUANDO `parseOperatorVoucherAI` executar a camada `fast_json` (Groq) e o texto extraído mencionar `transfer`, `traslado`, `receptivo`, `passeio`, `tour`, `ingresso` ou `seguro`, SE os arrays correspondentes vierem vazios, ENTÃO o sistema DEVERÁ marcar `fastResultIncomplete = true` e escalonar para a camada multimodal (Gemini).
- **REQ-OCR-02 (Backfill Determinístico):** QUANDO `parseOperatorVoucherAI` executar `extractOperatorQuoteDeterministically`, SE `dto.transfers`, `dto.tours`, `dto.insurance`, `dto.includes`, `dto.excludes` ou `dto.itinerary_days` estiverem vazios no retorno da IA, ENTÃO o sistema DEVERÁ preencher esses campos a partir do extrator determinístico.
- **REQ-OCR-03 (Merge Híbrido de Hotéis):** QUANDO `mergeHybridOcrPayloads` mesclar payloads de `parseOperatorVoucherAI` e visão multimodal, ENTÃO a verificação de preenchimento de `hotels` DEVERÁ aceitar `h?.hotel_name || h?.name`, nunca descartando hotéis válidos do payload de visão.
- **REQ-OCR-04 (Sanitização de Placeholders PNR):** O sistema DEVERÁ sanitizar códigos placeholder conhecidos (`ABC123`, `HTL-9988`, `TRF-123`, `LA3042`, `SWBDQT`) antes de invocar `apply_operator_voucher_atomic`, durante a leitura em `reconcileTripFieldsFromSources` e na camada de UI, removendo a menção literal `"ABC123"` do prompt de extração.
- **REQ-OCR-05 (Persistência Independente de Passageiros e Boletos):** QUANDO `applyParsedVoucherToTrip` finalizar a RPC atômica, ENTÃO a atualização complementar de `tourism_vouchers` (incluindo `transfers`, `tours`, `flights`, `hotels`) e o registro de localizadores (`general_locator`, `airline_locator`, `gds_locator`) em `trip_confirmation_items` DEVERÃO executar independentemente de `parsed.passengers.length > 0`; e o upsert em `travel_trip_installment_boletos` DEVERÁ aceitar `inst.installment_number ?? inst.number` e `inst.digitable_line ?? inst.barcode`.
- **REQ-OCR-06 (Paridade do Fluxo Manual/Cotação):** QUANDO `createManualTrip` criar uma viagem e seu voucher inicial, ENTÃO `tourism_vouchers` DEVERÁ receber `transfers`, `tours`, `insurance` e todos os `passengers` informados (nunca arrays vazios hardcoded), e `OperatorQuoteExtractionResultSchema` / `OperatorFlightItemSchema` DEVERÃO preservar `locator`, `gds_locator`, `airline_locator`, `passengers` e `contractors`.

### 2.2 Datas, Layout, Hierarquia e Design System
- **REQ-UI-01 (Datas Canônicas sem Shift UTC):** O sistema DEVERÁ formatar datas ISO (`YYYY-MM-DD`) via `formatIsoDatePtBr` em `src/lib/travel/trip-dates.ts` sem conversão `new Date("YYYY-MM-DD")` sujeita ao deslocamento de fuso horário local.
- **REQ-UI-02 (Cabeçalho Limpo e Sem Duplicação):** O cabeçalho de `/workspace/turismo/viagens/$id` DEVERÁ conter exatamente 1 ação primária (`Disparar Kit WhatsApp`), 2 ações secundárias diretas (`Importar OCR` e `Ver no App` + copiar link) e agrupar ações avançadas/secundárias em um menu `Mais ações` (`DropdownMenu`), eliminando os botões duplicados (`Copiar Minha Viagem` e `Ver no App`).
- **REQ-UI-03 (Hierarquia 2 Colunas e Zero Containeritis DL-31):** A aba `Visão Geral e Roteiro` DEVERÁ operar em grid desktop 12 colunas (`xl:col-span-8` principal: Voos -> Hospedagens -> Traslados/Passeios/Seguro -> Roteiro -> Inclusões/Exclusões -> Editor Pós-Venda; `xl:col-span-4` lateral: Prontidão Operacional com links reais de navegação -> Resumo Financeiro -> Operadora & Plantão 24h -> Resumo de Regras/Multas), eliminando cartões com borda aninhados dentro de cartões com borda (`DL-31`) e removendo checkboxes não-persistidos.
- **REQ-UI-04 (Renderização Integral de Campos Ricos):** A UI DEVERÁ renderizar todos os campos ricos de `flights` (`baggage`, `class`, `stops_count`, `total_duration`, `airline_locator`/`gds_locator`), `hotels` (`room_category`/`room_type`, `board_basis`/`meal_plan`, `address`, `phone`, `nights`), `transfers` (`origin -> destination`, `date`, `pickup_time`, `supplier`, `emergency_phone`, `meeting_point`, `baggage_rules`, `observations`/`notes`), `tours` (`options`, `included` como array ou boolean, `not_included`, `what_to_bring`, `observations`) e `insurance`.

## 3. Arquivos no Escopo
- `src/lib/travel/trip-dates.ts`
- `src/lib/ai/ocr-payload-sanitizer.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/components/tourism/trips/new-trip-sheet.tsx`
- `src/components/tourism/trips/trip-post-sale-editors.tsx`
- `src/components/tourism/trips/detail/TripDetailHeader.tsx` (novo)
- `src/components/tourism/trips/detail/TripOverviewTab.tsx` (novo)
- `src/components/tourism/trips/detail/TripServicesTab.tsx` (novo)
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/services/__tests__/trip-ocr-integrity.test.ts` (novo)

## 4. Critérios de Aceite e Evidências
- Testes unitários provando: (1) `formatIsoDatePtBr("2027-06-07") === "07/06/2027"`, (2) `mergeHybridOcrPayloads` preserva hotéis com campo `name`, (3) `sanitizePlaceholderCode("ABC123")` retorna `undefined`, (4) `OperatorFlightItemSchema` e `OperatorQuoteExtractionResultSchema` preservam `locator`, `passengers`, `contractors`.
- `npm run typecheck` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` com 0 novas violações P0/P1.
- `npm run build` com Exit Code 0.
