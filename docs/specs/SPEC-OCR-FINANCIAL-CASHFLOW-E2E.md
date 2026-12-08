# SPEC-OCR-FINANCIAL-CASHFLOW-E2E: Completude OCR de Vouchers, Rateio por Pagador/Casal, Contas Pré-Configuradas e Conciliação Contábil Agência × Operadora

## 1. Contexto e Escopo
Auditoria e remediação ponta a ponta do fluxo de importação OCR de vouchers (`OperatorVoucherImportSheet`), motor de extração (`parseOperatorVoucherAI`), persistência atômica (`applyParsedVoucherToTrip` / `apply_operator_voucher_atomic`), gestão de contas financeiras pré-configuradas (`store_financial_accounts`), lançamentos de caixa (`cash_register_entries`), obrigações a pagar (`financial_obligations`) e apuração contábil/DRE (`travel_sale_financial_sheets`, `financial_transactions`).

## 2. Requisitos em Sintaxe EARS

### 2.1 Completude do OCR & Revisão de Contratantes/Pagadores
- **REQ-01 (Quando)** o agente enviar comprovantes de operadora (PDF, imagem, recibo ou texto) para `parseOperatorVoucherAI`, **o sistema deve** extrair integralmente além de passageiros, voos, hotéis, transfers, passeios, roteiro e políticas, o array estruturado de contratantes (`contractors[]`) e o detalhamento de rateio financeiro por pagador (`financial_details.payment_splits[]`) identificando pagador, grupo/casal/pax associado, valor em centavos, canal/meio de pagamento, custódia (`agency` vs `operator`), número de parcelas, vencimento e referência de recibo/fatura.
- **REQ-02 (Quando)** o documento mencionar pagamento "faturado", "boleto à operadora" ou "faturamento agência", **o sistema deve** classificar a custódia do split como `operator` com método `faturado` / `boleto_operadora` e sinalizar que o saldo líquido correspondente compõe o passivo da agência com a operadora.
- **REQ-03 (Enquanto)** o modal `OperatorVoucherImportSheet` estiver na etapa `review`, **o sistema deve**:
  - Exibir o cabeçalho sem sobreposição entre o badge "Revisão do Agente" e o botão de fechar `<X>`.
  - Exibir e permitir editar `contractors[]` e `payment_splits[]` na aba **Financeiro e Regras** (e na aba de viajantes/contratantes), permitindo vincular cada pagamento a uma pessoa/casal/pax específico e a uma **Conta / Meio Financeiro Pré-Configurado** da agência.

### 2.2 Governança Estrita de Contas, Caixas e Meios Pré-Configurados
- **REQ-04 (Onde)** a agência operar fluxos financeiros, **o sistema deve** manter o catálogo multi-tenant `store_financial_accounts` (Caixa Balcão, Conta Bancária, Chave Pix, Maquininha de Cartão, Cartão Direto Operadora, Faturado/Boleto Operadora), gerenciável apenas por papéis autorizados (`owner`, `admin`, `manager`, `finance`, `gerente`, `diretor`, `financeiro`).
- **REQ-05 (Quando)** um operador registrar pagamento no Importador OCR, nos Detalhes da Viagem (`/workspace/turismo/viagens/$id`), nos Lançamentos de Caixa (`/workspace/financeiro/caixa/lancamentos`) ou em Contas a Pagar (`/workspace/financeiro/contas-pagar`), **o sistema deve** exigir seleção de uma conta ativa pré-configurada em `store_financial_accounts`, vedando lançamentos livres sem conta vinculada quando a loja possuir contas cadastradas.

### 2.3 Motor Contábil Universal Agência × Operadora (DRE, Fluxo de Caixa e Passivo)
- **REQ-06 (Quando)** uma viagem com splits de pagamento for aplicada/salva no servidor, **o sistema deve** calcular em centavos inteiros:
  - `total_operator_cost_cents = max(0, gross_sale_cents - agency_revenue_cents)`
  - `collected_by_agency_cents` = soma dos splits com `custody_holder = 'agency'` e `status = 'paid'`
  - `collected_by_operator_cents` = soma dos splits com `custody_holder = 'operator'` e `status != 'billed'` (valores pagos diretamente pelo cliente à operadora)
  - `billed_to_agency_cents` = soma dos splits com `payment_method IN ('faturado', 'boleto_operadora')`
  - `net_operator_position_cents = collected_by_operator_cents - total_operator_cost_cents`
    - Se `net_operator_position_cents > 0`: `operator_receivable_cents = net_operator_position_cents` e `operator_payable_cents = 0` (operadora deve comissão/over à agência).
    - Se `net_operator_position_cents < 0`: `operator_payable_cents = abs(net_operator_position_cents)` e `operator_receivable_cents = 0` (agência recebeu no caixa/banco próprio ou assumiu faturamento, devendo o líquido restante à operadora).
- **REQ-07 (Quando)** `operator_payable_cents > 0`, **o sistema deve** criar ou atualizar de forma idempotente um título em `financial_obligations` (`category = 'operator_net_payable'`, `source_type = 'trip_operator_payable'`, `source_id = trip_id`) para que o financeiro acompanhe e dê baixa quando a operadora emitir o boleto/fatura.
- **REQ-08 (Quando)** um split com `custody_holder = 'agency'` e `status = 'paid'` for vinculado a uma conta do tipo `cash_drawer` (Caixa Balcão) e houver turno de caixa aberto (`cash_registers.status = 'open'`), **o sistema deve** registrar a movimentação idempotente em `cash_register_entries` vinculada ao `financial_account_id` e `trip_id`.

## 3. Escopo de Arquivos Autorizados
- `supabase/migrations/20270724000000_financial_accounts_and_trip_payment_splits_e2e.sql` (Nova migração)
- `src/lib/travel/operator-settlement-engine.ts` (Motor puro contábil de splits e posição líquida)
- `src/lib/travel/operator-settlement-engine.test.ts` (Testes unitários do motor contábil)
- `src/services/financial-accounts.functions.ts` (BFF de contas financeiras pré-configuradas e seed padrão)
- `src/services/travel-operator-ocr.functions.ts` e `src/services/travel-lifecycle.functions.ts` (OCR, DTOs, `applyParsedVoucherToTrip`, `saveTripFinancialDetails`, `getTripAggregate`)
- `src/services/travel-commissions-unified.functions.ts` e `src/services/travel-operator-billing.functions.ts` (Sincronização da ficha financeira, DRE e borderô)
- `src/services/cash.functions.ts` e `src/services/financial-obligations.functions.ts` (Vínculo obrigatório com `financial_account_id`)
- `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx` (Correção do header, contratantes, editor de rateio por pessoa/casal e conta pré-configurada)
- `src/components/finance/FinancialAccountsManagerPanel.tsx` (Painel de configuração de Contas/Caixas/Bancos/Meios pelo Admin/Financeiro)
- `src/routes/workspace.financeiro.pagamentos.tsx` (Aba de Contas & Caixas Pré-Configurados)
- `src/routes/workspace.financeiro.caixa.lancamentos.tsx` (Seleção obrigatória de conta/meio pré-configurado)
- `src/routes/workspace.turismo.viagens.$id.tsx` (Exibição e edição de splits por pagador/conta na aba Financeiro)

## 4. Critérios de Aceite e Evidência
1. Testes unitários do motor contábil cobrindo os 4 cenários (100% operadora, 100% caixa agência, misto com dinheiro + cartão + faturado, e parcial entrada Pix + cartão operadora).
2. `npm run typecheck` com Exit Code 0.
3. `npm run build` com Exit Code 0.
4. `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
