# SPEC-20261123-CONTROL-SYSTEM-UNIFICATION-BUTTONS-TABS-PILLS

## 1. Contexto e Escopo
Padronização transversal do sistema de controles interativos (`<Button>`, `<Tabs>`, `<SegmentedControl>`, `<ViewModeSwitcher>`, `WorkspaceCanonicalToolbar`, filtros de status e remoção de controles `AI Smell`) em `src/routes/` e `src/components/`, com prioridade absoluta para `workspace.turismo.*`, `workspace.tarefas.tsx`, `workspace.suporte.tsx`, `workspace.configuracoes.*`, `workspace.onboarding.*`, `workspace.contratos.*`, `src/components/onboarding/*`, `src/components/contracts/*`, `src/components/tourism/*`, `src/components/workspace/*` e `src/components/tasks/*`.

## 2. Requisitos em Sintaxe EARS
1. **Ubíquo (Geometria Única de Botões):** Todo botão de ação na aplicação DEVE utilizar o primitivo canônico `<Button variant="..." size="...">` com raio `rounded-lg`, sendo vedado `<button>` HTML cru para ações de formulário/toolbar/card e vedada mistura de `rounded-full` ou `rounded-xl` em botões de ação.
2. **Ubíquo (Hierarquia de 1 Ação Primária — `AGENTS.md` B.8):** Cada superfície ou toolbar DEVE apresentar no máximo 1 `<Button variant="default">`. Em `/workspace/turismo/viagens`, `Nova Reserva` é a única ação primária e `Importar Operadora (OCR)` opera como `variant="outline"`.
3. **Ubíquo (Separação Semântica Visão/Status vs Ação):** Alternadores de modo de visão e grupos de filtros de status DEVEM usar `<SegmentedControl>`, `<Tabs>` ou `WorkspaceCanonicalToolbar` (`tabs`/`viewModes`) com trilho único `rounded-lg`, itens uniformes `rounded-md` e estado ativo neutro (`bg-background text-foreground border border-border/70`), sem mistura de pill sólido colorido com texto solto.
4. **Ubíquo (Erradicação de `AI Smell`):** Todo gatilho decorativo `Guia do Módulo` (`ModuleTourTrigger`) e todo badge de métrica dentro de botão (`metricsBadge=` / `R$ 0,00`) DEVE ser removido da UI e da renderização da `WorkspaceCanonicalToolbar`.
5. **Ubíquo (Piso WCAG 2.2 AA — `DL-14` & `DL-15`):** 100% dos controles interativos DEVEM declarar anel de foco visível `focus-visible:ring-2` (`DL-15`) e altura mínima tátil de 44px no mobile (`h-11 min-h-11`, com `sm:h-9` apenas para ações secundárias em desktop).
6. **Invariante Anti-Simplificação:** Nenhuma ação real, navegação, modal, sheet, fluxo de importação OCR, Planilha Viva CS ou funcionalidade operacional pode ser removida ou stubada durante a padronização visual.

## 3. Evidências Obrigatórias (Definition of Done)
- `node scripts/audit/audit-interactive-buttons.mjs` -> `P0: 0 | P1: 0 | P2: 0`.
- `node scripts/design-lint.mjs --ratchet` -> `0` violações P0/P1/P2/P3 (`Exit Code 0`).
- `node ./node_modules/vitest/vitest.mjs run` (incluindo `workspace-canonical-toolbar.test.tsx` e suítes afetadas) -> `Exit Code 0`.
- `NODE_OPTIONS="--max-old-space-size=4096" node ./node_modules/typescript/bin/tsc --noEmit` -> `Exit Code 0`.
- `npm run build` -> `Exit Code 0`.
- Registro canônico em `docs/design/DECISIONS.md`.
