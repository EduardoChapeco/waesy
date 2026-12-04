# SPEC-TRAVEL-CIRCUITS-E2E-UNIFICATION

## 1. Contexto e Objetivo
Unificar e completar o suporte End-to-End a circuitos turísticos multi-dia, múltiplos hotéis (split-stay), múltiplos transfers/receptivos, múltiplos voos e roteiros dia a dia nos subsistemas de **Vouchers**, **Orçamentos/Propostas**, **Pacotes de Viagem** e **Motores de OCR** da plataforma Waesy.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Persistência 1:N de Vouchers):** Quando um voucher de viagem ou circuito for criado, editado ou importado via OCR, o sistema DEVE persistir listas completas (`passengers[]`, `flights[]`, `hotels[]`, `transfers[]`, `tours[]`, `itinerary[]`), preservando compatibilidade retroativa com campos singulares legados (`flight_data`, `hotel_data`, `transfer_data`).
- **REQ-02 (Roteiro Dia a Dia em Vouchers e Viagens):** Quando `apply_operator_voucher_atomic` aplicar dados extraídos contendo `itinerary_days` ou `itinerary`, o banco DEVE gravar e mesclar o roteiro estruturado em `tourism_trips.itinerary` e `tourism_vouchers.itinerary`.
- **REQ-03 (OCR de Circuitos Completos):** Quando `processOperatorQuoteOcr`, `parseOperatorVoucherAI`, `parseTravelMediaAI` ou `parseUniversalDocumentOCR` processarem documentos/folders/PDFs de circuitos multi-dia, os extratores DEVEM retornar `itinerary_days[]` estruturados (`day_number`, `date`, `city`, `title`, `description`, `hotel_name`, `overnight_city`, `included_meals`, `transfers`, `activities`) além de múltiplos `hotels[]` e `transfers[]`.
- **REQ-04 (Normalização Determinística Sem Perda):** Quando `buildDeterministicProposalItinerary` receber `itinerary_days[]` estruturados ou `rawItineraryLines[]`, o normalizador DEVE preservar títulos, descrições multi-frase, hotel da pernoite, refeições e transfers sem truncar por ponto final.
- **REQ-05 (Renderização Completa de Vouchers):** Quando um voucher for visualizado ou exportado (`VoucherCreationSheet`, `VoucherStudio`, `TemplateVoucherA4`, `TemplateVoucherEmbarqueA4`, `TemplateVoucherStory`, `VoucherBoardingCard`, `_store.voucher.$token.tsx`), a interface DEVE renderizar todos os passageiros, voos, hotéis, transfers, passeios e o roteiro dia a dia do circuito.
- **REQ-06 (Formulários de Pacotes e Propostas):** Quando um agente editar pacotes ou propostas (`TravelPackageMultiHotelsSection`, `TravelPackageTransfersAndToursSection`, `UnifiedProposalWorkspace`), a UI DEVE expor datas de check-in/check-out/noites por hotel, rota/data/horário por transfer e vínculo explícito de hotel/cidade/refeições por dia no roteiro.

## 3. Escopo de Arquivos
- `supabase/migrations/20270703000100_travel_circuits_vouchers_itinerary_e2e.sql`
- `src/types/travel-vouchers.ts`, `src/types/travel-package.ts`
- `src/lib/tourism/quote-ocr-normalizer.ts`
- `src/services/travel-vouchers.functions.ts`, `src/services/travel-operator-ocr.functions.ts`, `src/services/travel-lifecycle.functions.ts`, `src/services/travel-ai-extractor.functions.ts`, `src/services/multimodal-ocr.functions.ts`, `src/services/travel-proposal.functions.ts`
- `src/components/tourism/vouchers/*`, `src/components/tourism/voucher-boarding-card.tsx`, `src/routes/_store.voucher.$token.tsx`, `src/routes/workspace.turismo.vouchers.index.tsx`
- `src/components/commerce/travel/travel-package-unified-extensions.tsx`, `src/components/tourism/unified-proposal-workspace.tsx`
- `src/services/__tests__/travel-circuits-e2e.test.ts`

## 4. Critérios de Aceite e Evidência
- Testes unitários/contrato em `src/services/__tests__/travel-circuits-e2e.test.ts` aprovados (`npx vitest run`).
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
