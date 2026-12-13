# SPEC-CONTRACTS-STUDIO-FIXES — Correção Integral do Gerador de Contratos

## 1. Requisitos (Sintaxe EARS)
1. **Quando** tabelas Markdown ou HTML forem renderizadas no editor (`WaesyDocumentEditor`) ou no posicionador/visualizador (`ContractMarkdownRenderer`, `SignaturePositionerCanvas`), **o sistema deve** aplicar `table-layout: fixed`, quebra de palavra segura (`overflow-wrap: anywhere`) e distribuição proporcional de colunas para que nenhuma célula seja espremida ou cortada horizontalmente.
2. **Quando** o documento A4 for exibido no posicionador de assinaturas (`SignaturePositionerCanvas`), **o sistema deve** renderizar a folha na proporção real A4 sem barras de rolagem internas (`overflow-y-auto` / `overflow-x-auto` dentro da folha), delegando a rolagem exclusivamente ao contêiner externo do workspace.
3. **Quando** o gerador de contratos for aberto a partir de uma Reserva (`tripId`), Proposta de Viagem (`proposalId`), Orçamento (`quoteId`) ou Lead (`leadId`), **o sistema deve** hidratar integralmente `payers`, `passengers`, `packageDraft`, `installments` (via `payment_splits` / `payment_conditions`) e `signers`, sem perder co-pagadores ou condições financeiras.
4. **Quando** o usuário fizer upload da proposta final ou documento (`.pdf`, `.docx`, imagem), **o sistema deve** preservar os dados estruturados de pagadores, passageiros e signatários já carregados da reserva/proposta/orçamento caso o arquivo anexado não substitua explicitamente essas partes.
5. **Quando** o Extrator OCR em Lote (`extractContractPackageFromOcrBatch`) processar múltiplos arquivos contendo PDFs ou imagens, **o sistema deve** utilizar visão multimodal com todo o lote em conjunto para cruzar pagadores, passageiros e condições de pagamento, e mesclar os resultados sem apagar dados já preenchidos.

## 2. Arquivos no Escopo
- `src/styles.css`
- `src/components/contracts/contract-markdown-renderer.tsx`
- `src/components/contracts/signature-positioner-canvas.tsx`
- `src/lib/contracts/contract-compiler.ts`
- `src/lib/contracts/travel-contract-autofill.ts`
- `src/routes/workspace.contratos.novo.tsx`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/services/contracts.functions.ts`
- `src/lib/contracts/travel-contract-autofill.test.ts`

## 3. Critérios de Aceite
- `npm run typecheck` com Exit Code 0.
- Testes unitários de compilação e autofill (`vitest`) passando com 0 falhas.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado.
