# SPEC-KANBAN-VIEWPORT-SCROLL-FIX

## 1. Contexto
Na rota `/workspace/tarefas`, o quadro Kanban apresentava scroll vertical na página inteira (`<main>`), esticando colunas e cortando cards fora da viewport em vez de travar o quadro na altura útil restante e rolar cada coluna internamente.

## 2. Requisitos (EARS)
- **WHEN** o usuário acessar `/workspace/tarefas` em modo `kanban` em viewport `>= 640px`, **THE SYSTEM SHALL** travar a altura do quadro na área útil restante (`flex-1 min-h-0 sm:overflow-hidden`) sem gerar barra de rolagem vertical na página inteira.
- **WHEN** uma coluna do `FullViewportKanban` possuir mais cards que a altura visível, **THE SYSTEM SHALL** prover scroll vertical independente dentro da coluna (`flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy`).
- **WHEN** o usuário clicar em uma etapa na `KanbanStageNavigatorBar`, **THE SYSTEM SHALL** rolar apenas o contêiner horizontal do quadro (`container.scrollTo`), sem deslocar o scroll vertical da página.
- **WHEN** o usuário arrastar um card sobre uma coluna (`onDragLeave`), **THE SYSTEM SHALL** manter o estado visual de drop ativo enquanto o ponteiro permanecer dentro de elementos filhos da coluna.
- **WHEN** o usuário visualizar um card em dispositivos táteis ou via teclado, **THE SYSTEM SHALL** disponibilizar ações rápidas de movimentação de fase sem depender exclusivamente de hover.
- **WHEN** `stages` for atualizado ou o tenant mudar, **THE SYSTEM SHALL** sincronizar `tasks`, `stages` e `digest` com os dados do loader, ordenando colunas por `sort_order` com fallback seguro para `DEFAULT_STAGES`.

## 3. Arquivos Autorizados
- `src/components/workspace/kanban/full-viewport-kanban.tsx`
- `src/components/workspace/kanban/kanban-stage-navigator.tsx`
- `src/components/tasks/task-kanban.tsx`
- `src/components/tasks/task-item-card.tsx`
- `src/routes/workspace.tarefas.tsx`
- `src/routes/__tests__/scroll-and-webviews-contract.test.tsx`

## 4. Critérios de Aceite
- `npm run typecheck` com Exit Code 0.
- `npm run build` com Exit Code 0.
- `node scripts/design-lint.mjs --ratchet` aprovado sem novas violações P0/P1.
- Testes automatizados de contrato de scroll e Kanban passando.
