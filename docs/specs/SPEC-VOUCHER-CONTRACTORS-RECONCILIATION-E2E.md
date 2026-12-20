# SPEC-VOUCHER-CONTRACTORS-RECONCILIATION-E2E

## 1. Contexto e Problema
No módulo **Viagens & Reservas** (`/workspace/turismo/viagens`), o **Importador de Vouchers (OCR)** (`OperatorVoucherImportSheet` -> `parseOperatorVoucherAI` -> `applyParsedVoucherToTrip`) extrai documentos de operadoras, bilhetes, recibos e documentos pessoais. Na execução atual:
1. O prompt de `parseOperatorVoucherAI` não inclui `"contractors"` no schema JSON de exemplo nem instrui o cruzamento integral de dados entre `contractors[]`, `passengers[]`, `payment_splits[]` e `financial_details.receipt`.
2. Não existe camada determinística pós-OCR para reconciliar bidirecionalmente `contractors[]` e `passengers[]` (ex.: passageira titular possui CPF `061.645.859-17`, mas o cartão correspondente em Contratantes permanece com CPF vazio), nem aproveitamento de evidências do texto mecânico extraído ou enriquecimento tenant-scoped via `customers_crm` / `trip_passengers`.
3. O cartão de Contratantes em `OperatorVoucherImportSheet` oculta `email`, `rg`, `birth_date`, `address`, `payment_share_cents` e `payment_method`, viola `DL-31` (card com borda dentro de contêiner com borda) e não sincroniza edições entre Contratantes e Passageiros.
4. Na aplicação (`applyParsedVoucherToTrip`), `contractors[]` não são persistidos estruturalmente em `tourism_trips.financial_details.contractors`, dados de contato/bilhete dos passageiros não são sincronizados em `trip_passengers`, e a página de detalhe da viagem (`/workspace/turismo/viagens/$id`) não exibe nem permite editar os contratantes identificados.

## 2. Requisitos em Sintaxe EARS
- **EARS-VCR-01 (Cruzamento Bidirecional Contratante ⇄ Passageiro):** QUANDO `parseOperatorVoucherAI` ou `reconcileVoucherParties` processar um lote OCR contendo contratantes e passageiros, O SISTEMA DEVE parear pessoas por CPF normalizado ou nome normalizado sem ambiguidade (incluindo formato GDS `SOBRENOME/NOME`) e preencher bidirecionalmente campos ausentes (`cpf`, `rg`, `birth_date`, `phone`, `email`, `address`), sem sobrescrever valores válidos já extraídos.
- **EARS-VCR-02 (Consolidação Financeira e Recibo):** QUANDO o lote OCR contiver `financial_details.payment_splits[]`, `financial_details.receipt` ou campos raiz `client_*`, O SISTEMA DEVE reconciliar `payer_document`, `payer_name`, `payment_share_cents`, `payment_method`, `buyer_phone` e `buyer_email` entre contratantes, rateios e titular da viagem, sem promover a própria agência ou lançamentos `"Agência - Faturado"` como contratante cliente.
- **EARS-VCR-03 (Colheita Determinística no Texto Extraído):** QUANDO um contratante ou passageiro ainda possuir lacunas após a leitura LLM e houver texto mecânico/bruto disponível, O SISTEMA DEVE extrair deterministicamente CPF, RG, telefone, e-mail e data de nascimento da janela contextual do nome, rejeitando números de bilhete aéreo (ETK de 13 dígitos) e datas sentinela (`1970-01-01`).
- **EARS-VCR-04 (Enriquecimento Tenant-Scoped via CRM e Histórico):** QUANDO `parseOperatorVoucherAI` ou `extractContractPackageFromOcrBatch` identificar contratantes ou passageiros com campos ausentes em uma agência autenticada (`identity.store_id`), O SISTEMA DEVE consultar exclusivamente registros da mesma loja em `customers_crm` e `trip_passengers` para preencher apenas campos vazios, registrando a origem do enriquecimento (`enrichment_sources`) e nunca vazando dados entre tenants.
- **EARS-VCR-05 (Revisão Completa e Sem Containeritis na UI):** ENQUANTO o agente estiver na aba "Viajantes e Validades" do `OperatorVoucherImportSheet`, O SISTEMA DEVE exibir todos os dados do contratante (principais + detalhes expansíveis de RG, nascimento, endereço, cota e forma de pagamento), indicadores de completude/origem, botão de sincronização com passageiros e propagação ao vivo em edições, sem violações `DL-31`, `DL-01`, `DL-02`, `DL-14` ou `DL-15`.
- **EARS-VCR-06 (Persistência End-to-End e Detalhe da Viagem):** QUANDO o agente confirmar a sincronização (`applyParsedVoucherToTrip`), O SISTEMA DEVE re-executar a reconciliação final, persistir `contractors[]` em `tourism_trips.financial_details.contractors`, atualizar `client_name`/`client_document`/`client_whatsapp`/`client_email` ausentes na viagem, sincronizar `phone`, `email`, `ticket_number`, `cpf` e `rg` em `trip_passengers`, enriquecer registros correspondentes em `customers_crm` sem sobrescrever dados existentes e exibir/permitir edição dos contratantes em `/workspace/turismo/viagens/$id`.

## 3. Escopo Autorizado de Arquivos
- `docs/specs/SPEC-VOUCHER-CONTRACTORS-RECONCILIATION-E2E.md` (novo)
- `src/lib/travel/voucher-parties-reconciler.ts` (novo — motor puro)
- `src/lib/travel/__tests__/voucher-parties-reconciler.test.ts` (novo — testes unitários e regressão)
- `src/services/travel-lifecycle.functions.ts` (edição cirúrgica)
- `src/services/contracts.functions.ts` (edição cirúrgica — paridade OCR em lote)
- `src/components/tourism/vouchers/voucher-parties-review-section.tsx` (novo — subcomponente modular)
- `src/components/tourism/vouchers/operator-voucher-import-sheet.tsx` (edição cirúrgica)
- `src/routes/workspace.turismo.viagens.$id.tsx` (edição cirúrgica — exibição/edição de contratantes)
- `docs/design/DECISIONS.md` (registro DEC-628)

## 4. Invariantes de Segurança e Design
- Isolamento multi-tenant estrito (`store_id = identity.store_id`) em todas as consultas e mutações.
- Proibido match ambíguo por primeiro nome isolado ou sobrenome isolado quando houver mais de um homônimo no lote ou CRM.
- Conformidade plena com `npm run typecheck`, `vitest`, `node scripts/design-lint.mjs --ratchet` e `npm run build`.
