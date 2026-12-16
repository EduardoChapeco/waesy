# SPEC-DESIGN-MENUS-TOOLS-TABS-REFACTOR

- **Status:** Em Execução (Ondas 1–3)
- **Decisão:** DEC-662
- **Data:** 2026-12-15
- **Escopo:** Padronização Canônica de Menus (`TopBar`, `WorkspaceSidebarFlyout`, `DropdownMenu`), Menu Tools (`Menubar`, `WorkspaceCanonicalToolbar`) e Menu Tabs (`Tabs`, `TabsList`, `TabsTrigger`, `waesy-sales-tabs`) conforme `DESIGN.md` 4.0, Apple HIG e WCAG 2.2 AA.

## Requisitos (Sintaxe EARS)
1. **WHEN** `TabsList` renderizar múltiplas abas em qualquer viewport, **THE SYSTEM SHALL** manter trilho horizontal contínuo com rolagem suave (`flex-nowrap overflow-x-auto no-scrollbar snap-x`) por padrão (com `wrap?: boolean` opcional) e propagar automaticamente `variant` (`default` | `line`) via Context para todos os `TabsTrigger` filhos, com `hover:text-foreground`, `h-11 min-h-11` e `:focus-visible:ring-2`.
2. **WHEN** o usuário interagir com `Menubar` ou `DropdownMenu` em mobile (`< 600px`), **THE SYSTEM SHALL** garantir alvos táteis mínimos de 44px (`min-h-11 sm:min-h-9`), `cursor-pointer`, anel `:focus-visible:ring-2`, ícones na grade de 4px (`size-4`) e superfícies flutuantes elevadas (`rounded-xl shadow-md`).
3. **WHEN** `WorkspaceCanonicalToolbar` renderizar abas (`role="tablist"`) ou seletor de visão, **THE SYSTEM SHALL** utilizar exclusivamente tokens semânticos de cor (`text-primary`, `text-success-strong`, `text-warning-strong`, `text-destructive`, `text-muted-foreground`), ícones na grade de 4px (`size-4`), e suportar navegação por teclado `ArrowLeft` / `ArrowRight` / `Home` / `End` (WAI-ARIA Tabs Pattern).
4. **WHEN** o usuário navegar na `TopBar` ou `WorkspaceSidebarFlyout` via teclado, **THE SYSTEM SHALL** prover anel `:focus-visible:ring-2` em todos os links/gatilhos, ícones na grade de 4px (`size-4` / `size={16}`) e fechamento via `Escape` nos flyouts desktop.
5. **WHEN** `waesy-sales-tabs.tsx` renderizar gatilhos de aba, **THE SYSTEM SHALL** respeitar o piso tátil de 44px (`h-11 min-h-11`) sem sobrescrita `h-9`.

## Critérios de Aceite
- `node scripts/design-lint.mjs --ratchet` = **0 violações** (0 P0, 0 P1, 0 P2, 0 P3).
- `node scripts/contrast-audit.mjs` = **PASS**.
- `src/components/workspace/workspace-canonical-toolbar.test.tsx` + suítes Zero-Trust = **100% PASS**.
- `npm run build` = **Exit Code 0** (`dist/_worker.js/index.js` < 25 MiB).
