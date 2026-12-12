# SPEC-20261128-CONTRACT-WORD-HEADER-EDITOR-AND-HTML-A4

## 1. Contexto e Problema Auditado
Em `/workspace/contratos/novo` (`ContractWorkspaceStudio`), o componente completo `WaesyDocumentEditor` (TipTap + barra de formatação + variáveis + folha) estava montado dentro da coluna lateral estreita (`<aside>`), causando quebra da barra de ferramentas em múltiplas linhas comprimidas, duplicação de editores com o canvas central (`SignaturePositionerCanvas`), exibição de HTML cru quando o conteúdo TipTap era lido em modo texto/paginação ingênua e desperdício de área útil no canvas A4.

## 2. Requisitos Normativos (Sintaxe EARS)
1. **WHEN** o usuário estiver na etapa `1. Minuta & Redação` (`leftTab === "documento"`) sem arquivo PDF/imagem anexado e com contrato desbloqueado, **THE SYSTEM SHALL** renderizar o `WaesyDocumentEditor` em `layoutMode="word_header"` na área central principal (`<section>`), com barra de ferramentas horizontal em header (`role="toolbar"`) no topo do workspace e folha A4 WYSIWYG centralizada abaixo.
2. **THE SYSTEM SHALL NOT** renderizar `WaesyDocumentEditor` ou barra de formatação rica dentro da barra lateral esquerda (`<aside>`) de `ContractWorkspaceStudio`.
3. **WHEN** o usuário clicar em uma variável em `Campos Automáticos` (`ContractVariablePicker`) ou no botão `+ Nova Cláusula` na barra lateral, **THE SYSTEM SHALL** inserir o conteúdo diretamente na posição ativa do cursor do editor TipTap central via handle imperativo (`onEditorReady`).
4. **WHEN** o usuário alternar para `Visualizar` na barra de ferramentas ou avançar para `2. Signatários`, `3. Posicionamento A4` ou `4. Selagem & Disparo`, **THE SYSTEM SHALL** renderizar o documento formatado via `ContractMarkdownRenderer` com sanitização estrita (`sanitizeRichDocumentHtml`), sem exibir tags HTML literais (`<h1>`, `<p>`, `<strong>`) em nenhum estado.
5. **WHEN** o conteúdo contratual contiver HTML gerado pelo TipTap com quebras de página (`<hr data-page-break="true" />`) ou texto extenso, **THE SYSTEM SHALL** paginar em `paginateContractMarkdown` respeitando quebras explícitas e fronteiras de blocos HTML sem fatiar tags ao meio.
6. **WHERE** `WaesyDocumentEditor` for utilizado em painéis laterais compactos (ex.: `UniversalDocumentStudio`), **THE SYSTEM SHALL** oferecer `toolbarVariant="compact"` para evitar empilhamento excessivo de controles.
7. **THE SYSTEM SHALL** cumprir integralmente os gates `DL-01..DL-32` (`AGENTS.md` B.4/B.8/B.26): alvos móveis `h-11 min-h-11`, desktop `sm:h-9 sm:min-h-9`, foco `:focus-visible:ring-2`, ícones na grade de 4px (`size-4`), zero cores literais, zero classes arbitrárias e zero containeritis (`DL-31`).

## 3. Escopo de Arquivos Autorizados
- `src/components/studio/WaesyDocumentEditor.tsx`
- `src/components/contracts/contract-workspace-studio.tsx`
- `src/components/contracts/signature-positioner-canvas.tsx`
- `src/components/contracts/contract-markdown-renderer.tsx`
- `src/lib/contracts/document-file-parser.ts`
- `src/components/documents/UniversalDocumentStudio.tsx`
- `src/components/contracts/__tests__/contract-word-header-editor.test.tsx` (novo)
- `docs/design/DECISIONS.md`

## 4. Evidências Obrigatórias de Aceite
- Testes Vitest validando: (a) ausência de editor na `<aside>` de `ContractWorkspaceStudio` e presença no header/canvas central em `layoutMode="word_header"`, (b) renderização segura de HTML sem tags cruas nem XSS em `ContractMarkdownRenderer`, (c) paginação HTML-aware em `paginateContractMarkdown` com `<hr data-page-break="true" />` e blocos extensos, (d) `WaesyDocumentEditor` em `layoutMode="word_header"` expondo `role="toolbar"` separado da folha A4.
- Aprovação com Exit Code 0 em `design-lint --ratchet`, `vitest`, `tsc --noEmit` e `npm.cmd run build`.
