# SPEC-20261128-OMNI-APP-MARKET-PROVISIONING-AND-EDITOR-UX

## 1. Contexto & Objetivo
Garantir provisionamento real e imediato de páginas e blocos não-vazios ao ativar módulos no `OmniAppMarketModal`, eliminar o estado `"Página vazia"` pós-instalação no `OmniEditor`, prevenir instalações duplicadas com estado real (`Já Instalado · Abrir`), erradicar jargões técnicos e `DL-31` no modal, e otimizar o painel esquerdo de blocos do `OmniEditor` com filtro compacto (categoria + busca) priorizado pelo nicho real da loja (`niche-ssot.ts`).

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Provisionamento Real com Blocos):** QUANDO `installOmniApp` for acionado para qualquer um dos 8 apps canônicos, O sistema DEVE persistir cada página em `experience_documents` (com `omni_page_draft`, `omni_page`, `installed_app_id`, `store_id` e `document_type` válido) e em `experience_versions` contendo `blocks.length >= 1` aderentes ao `OmniPageDocumentSchema`, retornando a página principal (`isHome: true`) em `pages[0]`.
- **REQ-02 (Hidratação Imediata no Canvas & Invalidação de Rota):** QUANDO `onAppInstalled` for executado no `OmniEditor`, O sistema DEVE mesclar as páginas provisionadas na árvore sem duplicatas, carregar imediatamente o snapshot com blocos reais da página principal no canvas, selecionar a página instalada e disparar `router.invalidate()` + navegação para `/workspace/builder/$documentId/editor`.
- **REQ-03 (Prevenção de Duplicação & Estado Real):** QUANDO um app já estiver instalado na loja (detectado por `installed_app_id` ou pelo slug exclusivo da página principal — sem falso positivo em slugs compartilhados como `pedidos`/`carrinho`), O `OmniAppMarketModal` DEVE exibir `"Já Instalado · Abrir"` e abrir a página instalada sem duplicar registros nem sobrescrever conteúdo existente válido.
- **REQ-04 (Limpeza Visual & Nicho Real no Modal):** O `OmniAppMarketModal` NÃO DEVE exibir tags de desenvolvedor (`showcase`, `list`, `detail`, `cart`, `dashboard`, `BFF Nativo Ativo`, `v2.4.0 COMMERCE`, `Hopp Parity`) nem mini-cards aninhados (`DL-31`), e DEVE destacar no topo o módulo recomendado para o nicho real da loja via `resolveUnifiedNicheId` (`niche-ssot.ts`).
- **REQ-05 (Painel Esquerdo Compacto & Priorizado por Nicho):** O painel esquerdo de blocos do `OmniEditor` (desktop e mobile) DEVE utilizar busca rápida + seletor compacto de categoria (`<select>` `h-11` com `:focus-visible:ring-2`) em vez da parede de 13 chips, ordenando no topo os blocos correspondentes ao nicho real da loja (`niche-ssot.ts`).

## 3. Escopo de Arquivos Autorizados
- `src/lib/builder/omni-apps-niche-helper.ts` (novo — mapeamento `niche-ssot.ts`, detecção sem colisão de app instalado, ordenação de blocos por nicho e merge de páginas)
- `src/services/omni-apps-blueprint.functions.ts` (correção de `document_type`, `omni_page`, `version_number` seguro, `alreadyInstalled`, ordenação `isHome` primeiro e detecção sem colisão em `listOmniAppBlueprints`)
- `src/components/admin/builder/OmniAppMarketModal.tsx` (redesign limpo, `Plane` icon, `niche-ssot.ts`, estado real via `listOmniAppBlueprints`, `"Já Instalado · Abrir"`, zero `DL-31`/AI-smell)
- `src/components/builder/OmniEditor.tsx` (hidratação imediata do canvas em `onAppInstalled`, `onNavigateToDocument`, rastreio real de `installedAppIds`, ordenação de blocos pelo nicho real da loja)
- `src/routes/workspace.builder.$documentId.editor.tsx` (`onNavigateToDocument` com `router.invalidate()` + `navigate`)
- `src/services/omni-apps-blueprint.test.ts` (expansão de testes unitários e comportamentais)
- `src/components/admin/builder/omni-app-market-and-editor.test.tsx` (novo — prova automatizada de modal, provisionamento, prevenção de duplicação e painel esquerdo)
- `docs/design/DECISIONS.md` (registro `DEC-585`)

## 4. Critérios de Aceite (Exit Code 0)
- `node scripts/design-lint.mjs --ratchet`
- `NODE_OPTIONS="--max-old-space-size=4096" node ./node_modules/typescript/bin/tsc --noEmit`
- `node ./node_modules/vitest/vitest.mjs run` (suítes de `omni-builder` / `omni-apps-blueprint`)
- `NODE_OPTIONS="--max-old-space-size=4096" npm.cmd run build`
