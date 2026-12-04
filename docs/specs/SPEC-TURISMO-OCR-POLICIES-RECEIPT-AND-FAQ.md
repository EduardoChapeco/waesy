# SPEC-TURISMO-OCR-POLICIES-RECEIPT-AND-FAQ

## 1. Objetivo
Garantir extração completa (zero perda de dados e zero alucinação) de confirmações de reserva e recibos de operadoras (ex: Orinter/Infotera, CVC, FRT) no Importador de Vouchers (OCR) e no OCR de Cotações, vinculando automaticamente políticas por categoria, tarifas, faixas/timers de multa, recibo de pagamento estruturado (Cartão vs Boleto) e módulo FAQ ao Portal do Viajante ("Minha Viagem"), ao Builder/Editor de Propostas e à Vitrine Web da Proposta.

## 2. Requisitos EARS
- **REQ-01 (OCR Integral Sem Truncamento Prematuro):** Quando `parseOperatorVoucherAI` processar múltiplos PDFs ou documentos extensos, o sistema deve consolidar até 90.000 caracteres de texto extraído (preferindo Gemini para lotes extensos) sem descartar páginas finais de serviços, passeios, políticas tarifárias ou recibos.
- **REQ-02 (Passageiros Sem Alucinação):** Quando o documento não informar passaporte, RG, CPF ou data de nascimento, o sistema não deve inventar `Passaporte` nem datas fictícias (`01/01/2030`, `01/01/1970`); códigos de bilhete aéreo (`ETK`) devem ser extraídos em `ticket_number` e idade/faixa etária em `age`/`age_category`.
- **REQ-03 (Extração Completa por Seção + Políticas + Timers):** O sistema deve extrair em `OperatorParsedVoucherDTO` e `OperatorQuoteExtractionResult`:
  - Voos: escalas/esperas (`connection_wait`), bagagem detalhada, regras tarifárias aéreas (`fare_rules`), Direito de Arrependimento (24h ANAC), cancelamento, alteração, reembolso e no-show.
  - Hotéis: endereço, telefone, horários de check-in/check-out, comodidades/descrição, política de crianças, no-show e cancelamento do hotel.
  - Traslados e Passeios: todos os transfers e todos os passeios/combos (incluindo opções selecionáveis), descrição completa, o que inclui, o que não inclui, o que levar, disponibilidade e observações.
  - `tariff_rules`: políticas categorizadas (`hotel_policies`, `air_policies`, `transfer_tour_policies`, `general_operator_policies`, `agency_penalty_pct`) e `penalty_tiers` (prazos, datas-limite, valores fixos/percentuais e escopo).
- **REQ-04 (Recibo Estruturado — Cartão vs Boleto):** O sistema deve extrair `financial_details.receipt` com `payment_type` (`credit_card`, `boleto`, `pix`, `cash`, `mixed`), composição (`fare_cents`, `taxes_cents`, `fees_cents`, `total_cents`) e metadados da transação (titular, bandeira, cartão mascarado, data/hora, autorização, aprovação, TID, parcelas x valor).
- **REQ-05 (Minha Viagem — Botão `(i)` Políticas/Tarifas, Recibo e Calculadora):** Na rota `/viajante/viagem/$id`:
  - Cada seção (Aéreo, Hospedagem, Traslados, Passeios) deve exibir botão `(i) Políticas e Tarifas` abrindo modal visual com 100% das descrições, inclusões, exclusões e regras.
  - O card/aba Financeiro deve exibir o Recibo de Pagamento à Operadora estruturado (se cartão: apenas dados da transação, data/hora, autorização, aprovação, TID; se boleto: integrado às parcelas/boletos).
  - Deve exibir Mini Timer de Multa com os prazos ativos e botão para Simular Cancelamento somando multas das políticas (hotel/aéreo/transfer) + multa de 30% da agência pela prestação de serviço.
- **REQ-06 (Builder de Proposta & Web Showcase):** No `UnifiedProposalWorkspace` e `ProposalWebShowcase`, o agente deve poder editar políticas por seção, faixas de multa e FAQ (incluindo regra de 30% da agência + tarifas não reembolsáveis), e o cliente na web deve visualizar botões `(i) Tarifas e Políticas` em cada seção, mini timer de multa e módulo FAQ interativo.

## 3. Escopo de Arquivos
- `src/services/travel-lifecycle.functions.ts`
- `src/services/travel-operator-ocr.functions.ts`
- `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx`
- `src/components/turismo/trip-policies-and-penalty-modal.tsx` (novo)
- `src/components/turismo/trip-payment-receipt-card.tsx` (novo)
- `src/routes/viajante.viagem.$id.tsx`
- `src/lib/tourism/proposal-normalization.ts`
- `src/components/tourism/unified-proposal-workspace.tsx`
- `src/components/tourism/studio/proposal-web-showcase.tsx`
- `supabase/migrations/20270601000000_ocr_itinerary_and_policies_sync.sql` (novo, se necessário para `itinerary` no atomic apply)

## 4. Critérios de Verificação
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` sem novas violações P0/P1.
- Testes unitários cobrindo parsing de `penalty_tiers`, cálculo de multa somada (políticas + 30% agência) e renderização de recibo cartão vs boleto.
