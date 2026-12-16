# SPEC-TRAVEL-PROPOSAL-CONTRACT-ISSUANCE-REFACTOR

- **Data:** 2026-12-13
- **Status:** Em execução
- **Módulo:** Emissão de Contratos a partir de Propostas Turísticas (`travel_proposals` -> `travel_proposal_acceptances` -> `contracts` / `contract_versions` -> `ContractWorkspaceStudio`)

## 1. Diagnóstico Completo de Causa Raiz

1. **P0 — `ON CONFLICT (store_id, proposal_id)` incompatível com índice único parcial:**
   - `20270114000002_p0_public_travel_proposal_acceptance.sql` removeu as constraints cheias `travel_proposal_acceptances_store_id_proposal_id_key` e `travel_proposal_acceptances_store_id_idempotency_key_key` e criou índices únicos parciais (`WHERE status = 'accepted'`).
   - `src/services/travel-proposal-staff-acceptance.server.ts` executava `.upsert(..., { onConflict: "store_id,proposal_id" })`, o que faz o PostgreSQL rejeitar 100% das chamadas com `there is no unique or exclusion constraint matching the ON CONFLICT specification`.
2. **P0 — Corrupção de estado (não-atomicidade) e leitura insegura de histórico:**
   - `ensureStaffProposalAcceptanceForAction` atualizava `travel_proposals` para `status = 'approved'` antes de gravar `travel_proposal_acceptances`, sem rollback em caso de erro, deixando propostas presas em estado meio-aprovado.
   - A consulta prévia usava `.maybeSingle()` sem `.eq("status", "accepted")`, falhando quando existem aceites históricos `superseded`/`revoked`.
   - `idempotency_key` não incluía `snapshot_hash`; `passenger_manifest` omitia `birthDate` (camelCase esperado por `convert_accepted_travel_proposal_staff`) e ignorava `leads_crm.pax_list`; `clientDocument` não era validado antes de mutar a proposta.
3. **P0 — Editor oficial bloqueado em modo leitura logo após "Gerar Contrato Tabular":**
   - `create_staff_travel_contract_from_proposal` cria o contrato com `status = 'signing'`, `is_sealed = false` e 0 envelopes em `signature_envelopes`.
   - `ContractWorkspaceStudio` calculava `isSealed = Boolean(currentVersion?.is_sealed) || isContractSignedOrCompleted(contractStatus) || contractStatus === "signing"`, travando o editor como somente leitura e sem hidratar pagadores/signatários de `contracts.metadata`.
   - Salvar rascunho via `updateContractDraft` convertia `category = 'tourism'` em `'tourism_package'`, quebrando `/contrato/$token` (`get_public_travel_contract_by_token` e `sign_public_travel_contract` filtravam `c.category = 'tourism'`).
4. **P1 — Erros silenciosos e perda de fidelidade na compilação de contratos:**
   - `issueCustomizedContractFromProposal` ignorava erros de `UPDATE` em `contract_versions` e `contracts`, não gravava `signature_fields`/`page_count`, não propagava `client_document`/`payers` para `contracts.metadata`, transformava `pricing.installments_options` (opções de pagamento) em linhas falsas de cronograma de parcelas (`1/10`), e mantinha texto genérico `"Preferência pendente do cliente: não informada..."` ignorando `pricing.payment_terms`.
   - O anexo regulatório em `createContractFromProposal` e `createTravelContract` consultava coluna inexistente `travel_proposals.destination` e tentava atualizar a tabela legada `travel_contracts` em vez de `contracts`/`contract_versions`.
5. **P1 — Modal "Emitir Contrato da Proposta" em `workspace.turismo.propostas.$id.tsx`:**
   - Vazamento de estado de CPF/título ao trocar de proposta; ignorava retorno `false` de `flushPendingSaves()`; não validava CPF/CNPJ antes do envio; usava `window.location.href` para a listagem na Emissão Rápida; listava templates sem agrupar Turismo primeiro.

## 2. Requisitos em Sintaxe EARS

- **REQ-01 (Aceite Administrativo Seguro):** WHEN staff acionar emissão de contrato ou conversão com `allowAdminOverride: true`, THE SYSTEM SHALL validar CPF/CNPJ antes de qualquer escrita, consultar aceites vigentes filtrando `status = 'accepted'`, atualizar aceite vigente ou superseder aceites obsoletos e inserir novo registro sem usar `ON CONFLICT` sobre índice parcial, e reverter `travel_proposals` em caso de erro.
- **REQ-02 (Auto-Recuperação):** WHEN uma proposta estiver em `status = 'approved'` sem registro ativo correspondente em `travel_proposal_acceptances`, THE SYSTEM SHALL recriar o aceite vigente com `snapshot_hash` e `acceptance_fingerprint` válidos sem erro.
- **REQ-03 (Fidelidade de Compilação):** WHEN `issueCustomizedContractFromProposal` compilar a minuta tabular, THE SYSTEM SHALL usar a opção aceita de forma consistente, preservar condições comerciais reais (`pricing.payment_terms` + opções), não fabricar parcelas falsas a partir de `installments_options`, persistir `signature_fields`, `page_count`, `metadata.client_document` e `metadata.payers`, e propagar qualquer erro de escrita.
- **REQ-04 (Anexo Regulatório Canônico):** WHEN `createContractFromProposal` ou `createTravelContract` gerar anexo regulatório, THE SYSTEM SHALL consultar apenas colunas reais de `travel_proposals` (`destination_city`) e persistir o anexo na versão não-selada de `contract_versions` (atualizando `clauses`, `content_markdown` e `hash_sha256`).
- **REQ-05 (Editor Editável e Link Público Intacto):** WHEN um contrato turístico recém-emitido (`status = 'signing'`, `is_sealed = false`, `0 envelopes`) for aberto em `/workspace/contratos/$id/editor`, THE SYSTEM SHALL abrir em modo editável hidratando contratante/signatário de `metadata`, e preservar `category = 'tourism'` em `updateContractDraft` para manter `/contrato/$token` operacional.
- **REQ-06 (UX Segura do Modal):** WHEN o operador abrir ou submeter o modal "Emitir Contrato da Proposta", THE SYSTEM SHALL resetar campos ao trocar de proposta, abortar emissão se `flushPendingSaves()` falhar, validar CPF/CNPJ inline, priorizar modelos de Turismo e navegar via router para o editor do contrato emitido.

## 3. Escopo de Arquivos Autorizados

- `src/services/travel-proposal-staff-acceptance.server.ts`
- `src/services/contract-compiler.functions.ts`
- `src/services/travel-contract.functions.ts`
- `src/services/contracts.functions.ts`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/routes/workspace.turismo.propostas.$id.tsx`
- `supabase/migrations/20270807000000_fix_staff_proposal_acceptance_and_contract_pipeline.sql`
- `src/services/__tests__/travel-proposal-contract-issuance-e2e.test.ts`
- `docs/design/DECISIONS.md`
