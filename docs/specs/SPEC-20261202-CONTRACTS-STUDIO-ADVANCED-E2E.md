# SPEC — Evolução Avançada E2E do Criador & Gerador Automático de Contratos

**Data:** 2026-12-02  
**Escopo:** `src/lib/contracts/`, `src/services/contracts.functions.ts`, `src/services/contract-compiler.functions.ts`, `src/components/contracts/`, `src/components/tourism/contract/new-travel-contract-sheet.tsx`, `src/lib/data/advanced-contract-templates.ts`.  
**Status:** Aprovada para execução E2E.

---

## 1. Requisitos em Sintaxe EARS

- **REQ-01 (OCR em Lote Supervisionado com Exclusão da Contratada):** QUANDO o operador enviar 1 ou mais arquivos (PDFs ou imagens de RG, CNH, Passaporte, Cartão CNPJ, comprovantes ou cotações/vouchers) para `extractContractPackageFromOcrBatch`, O BFF DEVE processar todos os anexos em conjunto via `extractDocumentMechanically` + `executeUnifiedAiCall`, sanitizar `"null"`/`"undefined"`, injetar os dados da loja ativa (`store.name`, `store.cnpj`, `store.email`) como **entidade excluída (CONTRATADA)** e retornar `payers[]`, `passengers[]`, `package`, `suggestedClauses[]`.
- **REQ-02 (Separação Explícita Pagador PF/PJ ≠ Viajantes):** QUANDO um contrato envolver pagadores e viajantes, O COMPILADOR E O ESTÚDIO DEVEM manter listas independentes de `payers[]` (suportando `personType: "pf" | "pj"`, Razão Social, CNPJ, Inscrição/Endereço, Representante Legal para PJ, CPF/RG/Nascimento para PF e flag `isAlsoTraveler`) e `passengers[]` (múltiplos viajantes com Nome, Documento, Nascimento e Ponto de Embarque).
- **REQ-03 (Sincronização Inteligente de Signatários):** QUANDO o operador acionar a sincronização ou editar `payers[]`/`passengers[]`, O ESTÚDIO DEVE gerar/atualizar `signers[]` adicionando automaticamente Pagadores PF (`contractor`), Representantes Legais de Pagadores PJ (`legal_representative`) e viajantes marcados para assinatura (`lead_traveler`/`traveler`), sem duplicar quem já é pagador e viajante.
- **REQ-04 (Importação Rica de Leads, Propostas, Orçamentos e Faturas):** QUANDO o operador importar um `lead` (`leads_crm`), `proposal`, `quote` ou `invoice` no Estúdio, O COMPILADOR DEVE extrair `cpf`/`cnpj`, `address`, `pax_list`, `custom_fields` e dados completos da loja (`stores`) via `compileContractDocument`, eliminando markdown manual simplificado.
- **REQ-05 (Catálogo Completo de Cláusulas Auditadas & Adendos):** QUANDO o contrato for de turismo, O SISTEMA DEVE oferecer o preset completo de **49 Cláusulas Auditadas de Turismo** agrupadas em 8 seções jurídicas e parametrizadas com `{{empresa_nome}}`, `{{empresa_cnpj}}`, `{{empresa_endereco}}` e `{{foro_cidade_uf}}`, além de editor de **Cláusulas Adicionais (Adendos)** no Estúdio.
- **REQ-06 (Fatiamento Modular do Estúdio & Entrada Direta por OCR):** O ESTÚDIO (`contract-workspace-studio.tsx`) DEVE extrair painéis coesos (`ContractBatchOcrPanel`, `ContractPayersAndTravelersPanel`, `ContractClausesAndAddendumsPanel`) respeitando `DESIGN.md` (sem cores literais, sem colchetes arbitrários, sem `DL-31`/`DL-32`, alvos `h-11 sm:h-9`), e `NewTravelContractSheet` DEVE expor a aba `OCR / Documentos` com redirecionamento direto para `/workspace/contratos/novo?source=ocr`.

---

## 2. Critérios de Verificação (Definition of Done)

- `npm run typecheck` com Exit Code `0`.
- `npm run build` com Exit Code `0`.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
- Testes unitários de `src/lib/contracts/` e `src/services/contracts*.test.ts` passando integralmente.
