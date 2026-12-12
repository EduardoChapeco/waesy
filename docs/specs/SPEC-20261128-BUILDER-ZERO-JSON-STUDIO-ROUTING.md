# SPEC-20261128-BUILDER-ZERO-JSON-STUDIO-ROUTING

## 1. Contexto & Objetivo
Erradicar integralmente qualquer exibição de JSON cru (`<textarea>` de `Estrutura Editável (JSON)`), eliminar cabeçalhos genéricos (`WORKSPACE BUILDERS`), remover botão solto `<- Copilot` e eliminar competição entre múltiplos botões primários em `/workspace/builder`, implementando roteamento inteligente full-page por tipo de artefato (`OmniEditor` para sites/vitrines/biolinks e `WaesyStudioShell` + `WaesyDocumentEditor` TipTap para documentos/apresentações/briefings/relatórios).

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Zero JSON Cru):** O sistema NÃO DEVE renderizar `<textarea>` de JSON cru ou rótulo `"Estrutura Editável (JSON)"` em `/workspace/builder` ou em qualquer modo de edição de documentos/páginas.
- **REQ-02 (Roteamento OmniEditor):** QUANDO o usuário abrir um projeto do tipo `storefront`, `biolink`, `landing_page`, `website` ou origem `experience_page` (pelo catálogo ou via query `?doc=<id>`), O sistema DEVE direcionar diretamente para o `OmniEditor` visual em modo Full-Page (`/workspace/builder/$documentId/editor?from=builder`), com blocos arrastáveis, preview em tempo real, Brand Kit e publicação.
- **REQ-03 (Roteamento Waesy Studio Full-Page):** QUANDO o usuário abrir um projeto do tipo `document`, `presentation`, `briefing` ou `report` (via `?doc=<id>`), O sistema DEVE abrir em modo Full-Page imersivo (`WaesyStudioShell` + `WaesyDocumentEditor` TipTap), iniciando em folha `A4` para documentos/briefings/relatórios e `16:9` para apresentações, com formatação rica, tabelas reais, espaçamento, imagens, variáveis dinâmicas e exportação PDF/PNG.
- **REQ-04 (Catálogo Limpo e Hierarquia de CTA Único):** QUANDO `/workspace/builder` for acessado sem `?doc=`, O sistema DEVE exibir uma galeria visual limpa de projetos e documentos com busca, filtros por categoria, miniatura do formato e data da última atualização, contendo no máximo 1 botão primário (`variant="default"`: `Novo Projeto`) e sem botão solto `<- Copilot` ou rótulo `"WORKSPACE BUILDERS"`.
- **REQ-05 (Criação Multi-Formato):** QUANDO o usuário acionar `Novo Projeto`, O sistema DEVE permitir escolher entre Documento A4, Apresentação 16:9, Briefing/Relatório, Site/Landing Page ou Link na Bio, criando o registro soberano correspondente e abrindo diretamente no editor full-page adequado.

## 3. Escopo de Arquivos Autorizados
- `src/lib/builder/builder-artifact-router.ts` (novo — lógica pura de classificação, roteamento e conversão schema → HTML WYSIWYG)
- `src/routes/workspace.builder.index.tsx` (refatoração cirúrgica — catálogo limpo + delegação automática `OmniEditor` / `WaesyStudioShell`)
- `src/routes/workspace.tsx` (ajuste de `isImmersiveEditor` para `/workspace/builder?doc=...`)
- `src/routes/workspace.builder.$documentId.editor.tsx` (suporte a retorno `?from=builder` -> `/workspace/builder`)
- `src/services/builder-copilot-bridge.ts` (inclusão opcional de `thumbnailUrl` na listagem unificada)
- `src/components/documents/UniversalDocumentStudio.tsx` (remoção de ref morta `markdownRef` de `HTMLTextAreaElement`)
- `src/routes/__tests__/workspace.builder.studio-routing.test.tsx` (novo — prova automatizada Vitest)
- `docs/design/DECISIONS.md` (registro `DEC-584`)

## 4. Invariantes de Design & Segurança
- Conformidade estrita com `AGENTS.md` B.4, B.7, B.8 e `DESIGN-LINT.md` (DL-01 a DL-33): zero cores hex literais, zero colchetes arbitrários, zero card-dentro-de-card (DL-31), alvos táteis `h-11 min-h-11`, foco visível `focus-visible:ring-2`, zero `truncate` em títulos, zero emojis, zero AI-smell.
- Sanitização XSS preservada via `sanitizeDocumentHtml` / `WaesyDocumentEditor`.

## 5. Critérios de Aceite (Exit Code 0)
- `node scripts/design-lint.mjs --ratchet`
- `NODE_OPTIONS="--max-old-space-size=4096" node ./node_modules/typescript/bin/tsc --noEmit`
- `node ./node_modules/vitest/vitest.mjs run`
- `NODE_OPTIONS="--max-old-space-size=4096" npm.cmd run build`
