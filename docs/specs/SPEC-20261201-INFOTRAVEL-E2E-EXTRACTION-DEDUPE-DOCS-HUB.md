# SPEC-20261201-INFOTRAVEL-E2E-EXTRACTION-DEDUPE-DOCS-HUB

**Data:** 2026-12-01
**Escopo:** Extensão Chrome Infotravel (`tools/infotravel-extension/`), Extrator/Coletor Local (`tools/infotravel-miner/`), Reconciliação BFF (`src/services/travel-operator-sync.*`, `src/lib/travel-operator-sync.ts`, `src/services/crm.functions.ts`), Hub de Extensões e Painel de Viagens Importadas (`src/routes/workspace.extensoes.tsx`, `src/components/admin/infotravel-integration-panel.tsx`, `src/components/workspace/workspace-all-tools-dialog.tsx`, `src/routes/workspace.configuracoes.integracoes.tsx`).

## 1. Requisitos em Sintaxe EARS

### EARS-01 — Extração Completa de Reserva, Passageiros, Serviços, Boletos e Contratos (Ubíquo)
A extensão Chrome (`tools/infotravel-extension/content.js`) e o extrator local (`tools/infotravel-miner/miner.mjs`) DEVEM extrair de forma estruturada e isolada ao painel/diálogo ativo da reserva:
1. Metadados da reserva: `id`, `operatorSlug`, `status`, `criacao`, `checkIn`, `checkOut`, `localizador`, `hotel`, `destino`, `acomodacao`, `regimeAlimentar`, `vendedor`, `unidade`, `observacoes`, `emergencia24h`, `regrasCancelamento`.
2. Financeiro da reserva: `valorTotal`, `taxas`, `impostos`, `comissao`, `formaPagto`, `statusPagto`, `scoreConfianca`, `bancoEmissor`, `parcelamento`.
3. Passageiros completos (titular e acompanhantes), sem restrição a CAIXA ALTA e sem vazamento de CPF entre passageiros: `nome`, `tipo` (`ADT`/`CHD`/`INF`), `birthDate`/`nasc`, `idade` (calculada automaticamente quando ausente), `cpf`, `rg`, `passaporte`, `validadeDocumento`, `email`, `telefone`, `nacionalidade`, `quarto`, `assento`, `titular`.
4. Serviços estruturados: `voos[]`, `hoteis[]`, `transfers[]`, `passeios[]`, `seguros[]`.
5. Boletos e parcelas (`boletos[]`): `numeroParcela`, `totalParcelas`, `vencimento`, `valor`, `linhaDigitavel`, `pixCopiaECola`, `pdfUrl`, `linkPagamento`, `status`, `bancoEmissor`, `canalPagamento`.
6. Documentos oficiais, contratos e vouchers (`documentos[]`): `categoria` (`operator_confirmation`, `signed_contract`, `payment_receipt`, `hotel_voucher`, `flight_eticket`, `transfer_voucher`, `insurance_policy`), `titulo`, `url`, `codigoConfirmacao`.

### EARS-02 — Zero Duplicação de Viajantes & Vínculo Multi-Viagem no Perfil (Invariante)
QUANDO um lote de reservas for reconciliado em `reconcileOperatorSyncBatch`:
1. O sistema DEVE reconciliar **todos** os passageiros (titular e acompanhantes) em `customers_crm`, deduplicando estritamente nesta prioridade: (a) CPF válido normalizado (11 dígitos), (b) e-mail normalizado, (c) telefone normalizado (últimos 8+ dígitos), (d) nome completo normalizado + data de nascimento.
2. SE o viajante já existir em `customers_crm` (mesmo que tenha viajado anteriormente com outras pessoas ou como acompanhante), o sistema NÃO PODE criar cadastro duplicado; DEVE enriquecer apenas campos ausentes (`document`, `rg`, `birth_date`, `email`, `phone`) e acrescentar a viagem em `custom_fields.linked_trip_ids` e `custom_fields.travel_history`.
3. O sistema DEVE reconciliar um registro correspondente em `leads_crm` para cada viajante (deduplicado por `customer_id`, `document`, `email`, `phone` ou `full_name`), vinculando `customer_id`, destino, operadora, datas e `origin_channel = 'infotravel_sync'`, sem criar leads duplicados em reimportações.
4. O serviço de perfil de cliente (`getCustomerDetails` em `src/services/crm.functions.ts`) DEVE agregar todas as viagens em que o cliente é titular (`tourism_trips.customer_id`) OU passageiro/acompanhante (`trip_passengers` via `documents_metadata->>'customer_id'`, `document`, `email`, `phone` ou nome+nascimento), deduplicadas por `trip.id`.

### EARS-03 — Atualização Idempotente Completa e Eliminação de Datas Sintéticas (Invariante)
1. QUANDO `checkIn` ou `checkOut` não estiverem presentes na extração, o sistema NÃO PODE fabricar datas artificiais (`+14d`/`+5d`) em `tourism_trips` nem em `travel_sale_financial_sheets`; DEVE gravar `null`.
2. QUANDO uma reserva já existir em `tourism_trips` (`OP-{OP}-{ID}`), o sistema DEVE atualizar os campos da viagem (status, valores, serviços JSONB, financeiro, lead_id, customer_id), reconciliar passageiros em `trip_passengers` sem duplicar, reconciliar localizadores em `trip_confirmation_items`, atualizar `travel_departures_kanban`, `travel_sale_financial_sheets`, `travel_trip_installment_boletos` e `travel_trip_official_documents`.

### EARS-04 — Ingestão de Boletos, Parcelas, Contratos e Vouchers (Orientado a Eventos)
1. QUANDO `item.boletos` contiver parcelas/boletos válidos (ou quando houver parcelamento estruturado com linha digitável/URL), o sistema DEVE fazer upsert em `travel_trip_installment_boletos` (`onConflict: "trip_id,installment_number"`), respeitando os valores permitidos pelo `CHECK` de `payment_channel` e `status`.
2. QUANDO `item.documentos` contiver links reais de contratos, confirmações, recibos, e-tickets ou vouchers, o sistema DEVE registrar em `travel_trip_official_documents` sem duplicar (`trip_id` + `doc_category` + `original_pdf_url`).

### EARS-05 — Organização por Pasta/Tabela de Viagem no Disco e no Sistema (Ubíquo)
1. No sistema Waesy, cada reserva importada DEVE corresponder a uma viagem em `tourism_trips` (`/workspace/turismo/viagens/$id`) com lista dedicada de viagens importadas exibida no painel de sincronização (contagem de passageiros, boletos, documentos e link direto para a pasta da viagem).
2. No extrator e coletor local (`tools/infotravel-miner/miner.mjs` e `coletor.mjs`), cada reserva extraída DEVE gerar automaticamente sua pasta própria `output/viagens/{OP}-{ID}/` contendo `viagem.json`, `passageiros.csv`, `boletos.csv` e `documentos.json`, além do CSV consolidado com detecção/migração segura de cabeçalhos legados (21 → 31 colunas).

### EARS-06 — Paridade de Contratos na Extensão e Minerador (Correção de Bugs P0/P1)
1. `tools/infotravel-miner/miner.mjs` (`pushReservationToCloud`) DEVE enviar payload 100% aderente ao `IngestOperatorSyncBatchInputSchema` (`operatorCode`, `sourceKind: "local_miner"`, `items: [...]`).
2. `tools/infotravel-extension/popup.js` e `background.js` DEVEM usar a mesma chave `autoSyncCloud`, o mesmo contrato de resposta de `SYNC_RESERVATIONS_CLOUD` (`totalSent`, `newProcessed`, `updatedTripsCount`, `reconciledTripsCount`, `reconciledCustomersCount`, `reconciledLeadsCount`, `boletosUpserted`, `documentsUpserted`, `totalPax`) e o mesmo formato de evento `SYNC_LOG` (`text`, `logType`, `time`).

### EARS-07 — Central de Extensões Acessível no Workspace (UX & WCAG 2.2 AA)
1. O sistema DEVE expor a rota dedicada `/workspace/extensoes` (`src/routes/workspace.extensoes.tsx`) listando os 3 pacotes (`Waesy Sync Infotravel`, `Waesy Miner & Coletor`, `Waesy Ingest WhatsApp`) com download direto (`.zip`), vitrine `ExtensionWebStoreModal`, geração de Token Bearer e atalho no menu de ferramentas (`workspace-all-tools-dialog.tsx`) e em `/workspace/configuracoes/integracoes`.
2. Em `InfotravelIntegrationPanel`, as ferramentas de extensão, token, importação CSV/JSON e tabela de viagens importadas DEVEM iniciar visíveis (`showTools = true`) com alvos táteis `h-11 min-h-11`, foco `:focus-visible`, tokens semânticos e matriz de estados completa.

## 2. Evidências de Aceite (Definition of Done)
- Bundle embutido reconstruído (`node scripts/build-extensions-bundle.mjs`).
- Testes unitários e de integração (`vitest`) cobrindo: zero duplicação de viajantes entre viagens distintas, vinculação multi-viagem no perfil, leads por viajante, atualização idempotente, boletos, contratos/documentos, ausência de datas sintéticas, e contrato do `miner.mjs` e `popup.js`/`background.js`.
- `npm run typecheck` (Exit Code 0).
- `npm run build` (Exit Code 0).
- `node scripts/design-lint.mjs --ratchet` (0 novas violações P0/P1).
- Registro da decisão em `docs/design/DECISIONS.md`.
