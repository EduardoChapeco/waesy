# SPEC-TOURISM-OCR-POLICIES-TIMELINE-E2E

## 1. Requisitos em Sintaxe EARS

- **EARS-01 (Extração de Políticas Isoladas e Tokens GDS):** Quando um documento de operadora (Orinter, FRT, CVC, Infotera, recibo ou contrato) contiver regras de hospedagem, aéreo, receptivo/transfer, locação de veículos ou tokens GDS (`CHANGE_PDE_*`, `REFUND_PDE_*`, `"A partir de DD/MM/AAAA às HH:MM:SS será cobrado BRL X"`), o motor `processOperatorQuoteOcr` e `extractOperatorQuoteDeterministically` DEVEM extrair e isolar `hotel_policies`, `air_policies`, `transfer_tour_policies`, `car_rental_policies`, `general_policies`, `minor_travel_policy`, `local_hotel_fees`, `online_checkin_url` e `penalty_tiers[]` estruturados.
- **EARS-02 (Persistência no Save de Viagem Vendida):** Quando o operador importar um documento via `NewTripSheet` e salvar via `createManualTrip`, o sistema DEVE preservar e persistir `tariff_rules` completos (`hotel_policies`, `air_policies`, `transfer_tour_policies`, `car_rental_policies`, `general_operator_policies`, `penalty_tiers`, `agency_penalty_pct`, `faq_items`), além de `flights`, `hotels`, `transfers`, `tours`, `itinerary` e `financial_details`.
- **EARS-03 (Hidratação de Políticas em Cotações/Propostas):** Quando uma proposta for aberta a partir de `ocr_extracted_quote` em `UnifiedProposalWorkspace`, o sistema DEVE hidratar `policies_config` (`hotel_policies`, `air_policies`, `transfer_tour_policies`, `general_policies`, `cancellation_rules`, `penalty_tiers`, `agency_penalty_pct`).
- **EARS-04 (Aba Visual `Políticas & Prazos` e Calculadora com Data Simulada):** Enquanto o viajante ou staff visualizar uma viagem (`viajante.viagem.$id.tsx` ou `workspace.turismo.viagens.$id.tsx`), o sistema DEVE exibir uma aba dedicada `Políticas & Prazos` com linha do tempo visual de prazos (24h ANAC, cancelamento gratuito de hotel, marcos de multa e no-show), cards isolados por fornecedor e simulador interativo com seletor de data usando os valores reais dos itens quando disponíveis.
- **EARS-05 (Multa da Agência Dinâmica e Contrato de 49 Cláusulas):** Quando a agência possuir política configurada em `agency_contract_cancellation_policies` (ex.: 20% ou 30%), o sistema DEVE aplicar o percentual configurado como padrão nas viagens e contratos gerados por `travel-contract.functions.ts` / `createManualTrip`, utilizando `EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE` e `buildMultiContractorContractMarkdown` para suportar múltiplos contratantes/pagadores.

## 2. Escopo de Arquivos
- `src/lib/tourism/quote-ocr-normalizer.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-contract.functions.ts`
- `src/components/tourism/trips/new-trip-sheet.tsx`
- `src/components/tourism/unified-proposal-workspace.tsx`
- `src/components/turismo/trip-policies-and-penalty-modal.tsx`
- `src/routes/viajante.viagem.$id.tsx`
- `src/routes/workspace.turismo.viagens.$id.tsx`
- `src/services/tourism-policies-receipt-ocr.test.ts`

## 3. Critérios de Aceite
- Testes automatizados cobrindo extração determinística de tokens Orinter/FRT, persistência em `createManualTrip`, calculadora com data simulada e contrato multi-contratantes passando via `vitest`.
- `npm run typecheck`, `npm run build` e `node scripts/design-lint.mjs --ratchet` com Exit Code 0.
