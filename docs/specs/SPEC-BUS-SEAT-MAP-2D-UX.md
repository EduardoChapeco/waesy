# SPEC-BUS-SEAT-MAP-2D-UX — Refatoração End-to-End do Mapa 2D de Assentos e Visualização

## 1. Contexto e Escopo
Refatoração completa da visualização 2D do mapa de ônibus (`BusSeatMap2D`), do painel operacional no Workspace (`BusSeatMap` e `workspace.turismo.grupos.$id.tsx`) e do gerador de fallback 2+2 (`bus-seat-engine.ts`), garantindo proporção real de poltronas, corredor contínuo sem artefatos, aproveitamento horizontal em desktop (split view) e ausência de clipping vertical.

## 2. Requisitos EARS
- **REQ-01 (Corredor Contínuo):** Quando uma coluna do grid representar `aisle`, o `BusSeatMap2D` DEVE renderizá-la com largura estreita (`28px`) e faixa contínua sem texto literal (`•`) nem bordas horizontais por linha.
- **REQ-02 (Geometria de Poltrona):** Enquanto renderizar células `seat`, o `BusSeatMap2D` DEVE manter chassi compacto (`max-w-md`), altura mínima tátil de 44px (`min-h-14`), silhueta visual de encosto e ausência de atributo `title` nativo redundante, preservando `aria-label` completo.
- **REQ-03 (Split View no Workspace):** Quando em `mode="workspace"` e `sidebar` presente em viewports `>=1024px` (`lg:`), o `BusSeatMap2D` DEVE exibir o chassi à esquerda e o painel operacional (resumo, filtros, busca e lista de passageiros) à direita, eliminando desperdício lateral e reduzindo a altura vertical total.
- **REQ-04 (Fallback 2+2 Coeso):** Quando `buildFallbackSnapshotFromLegacySeats` gerar o layout padrão 2+2, o motor DEVE manter `cols: 5`, incluir `driver`, `guide`, `door`, `frigobar` e `wc`, e preencher células estruturais da traseira sem corredor órfão.
- **REQ-05 (Conformidade Design Lint):** Todos os arquivos alterados DEVEM manter zero violações P0/P1 (`DL-01` a `DL-32`), sem cores hexadecimais, sem colchetes arbitrários, sem containeritis e com `:focus-visible:ring-2`.

## 3. Arquivos Autorizados
- `src/components/tourism/groups/bus-seat-map-2d.tsx`
- `src/components/tourism/groups/bus-seat-map.tsx`
- `src/lib/tourism/bus-seat-engine.ts`
- `src/routes/workspace.turismo.grupos.$id.tsx`
- `src/services/__tests__/tourism-bus2d-seats-rbac-closing.test.ts`

## 4. Critérios de Aceite
- `npx vitest run src/services/__tests__/tourism-bus2d-seats-rbac-closing.test.ts` passando 100%.
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado.
