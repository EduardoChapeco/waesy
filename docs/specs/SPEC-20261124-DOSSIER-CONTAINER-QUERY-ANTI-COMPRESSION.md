# SPEC-20261124 — Layout Adaptativo por Container Queries (`@container`) no Dossiê CRM/Turismo (Anti-Compressão)

## 1. Problema
Em janelas desktop comprimidas / split-screen (`~900px–1250px`), o `TourismPipeCardDossier` disparava simultaneamente `lg:grid-cols-12` (externo), `lg:grid-cols-2` (interno) e `sm:grid-cols-2` (campos), gerando triplo aninhamento (`DL-32`) com colunas de `~220px`, sobreposição no cabeçalho (`Fase` colidindo com `WhatsApp`), texto transbordando botões (`Auto-preencher Ficha...`), cabeçalho `"Atendimento & Procedência"` cortado, datas `dd/mm/aaaa` truncadas e títulos de Tags/Lembretes quebrados em 4–5 linhas.

## 2. Requisitos em Sintaxe EARS
- **EARS-01 (Container Queries Canônicas):** O Dossiê DEVE usar CSS Container Queries (`dossier-shell`, `dossier-main`, `dossier-card`, `dossier-sidecar`) em `src/styles.css` (sem `!important` e sem classes arbitrárias `DL-02`), respondendo à largura REAL do painel e nunca à largura bruta da viewport.
- **EARS-02 (Zero Colisão no Cabeçalho):** O cabeçalho do Dossiê DEVE empilhar metadados e ações quando `dossier-shell < 1080px` e manter o cluster de botões sempre com `flex-wrap` (nunca `sm:flex-nowrap`).
- **EARS-03 (Zero Triplo Aninhamento `DL-32`):**
  - Divisão Main + Sidecar ocorre somente quando `dossier-shell >= 1020px` (`minmax(0, 1fr) 20rem`).
  - Divisão 2 colunas (`Viagem & Interesse` + `Atendimento & Procedência`) ocorre somente quando `dossier-main >= 860px` (garantindo `>= 418px` por coluna).
  - Pares de campos (`Nome`/`Orçamento`, `Data de ida`/`Data de volta`, `Canal`/`Detalhe`) ocorrem somente quando `dossier-card >= 440px` (garantindo `>= 214px` por campo).
- **EARS-04 (Zero Overflow de Texto & Cabeçalhos Íntegros):** Botões de largura total (ex: `Auto-preencher Ficha do WhatsApp com IA`) DEVEM aceitar quebra limpa (`whitespace-normal h-auto min-h-11`), cabeçalhos de `Tags` e `Lembretes` DEVEM aplicar `flex-wrap`, e a barra de ações de `Checklists & Arquivos` / `Studio de Apresentações` DEVE adaptar-se sem colisão.

## 3. Arquivos Autorizados
- `src/styles.css`
- `src/components/tourism/crm/TourismPipeCardDossier.tsx`
- `src/components/tourism/shared/travel-period-tags-picker.tsx`
- `src/components/tourism/crm/advanced-lead-tags-picker.tsx`
- `src/components/tourism/crm/lead-reminders-manager.tsx`
- `src/services/__tests__/dossier-container-query-layout.test.ts` (novo)

## 4. Critérios de Aceite (Exit Code 0)
- Teste Vitest verificando classes `@container` em `src/styles.css`, ausência de `sm:flex-nowrap` / `lg:grid-cols-2` aninhado em `TourismPipeCardDossier.tsx` e integridade de `travel-period-tags-picker`, `advanced-lead-tags-picker` e `lead-reminders-manager`.
- `node scripts/design-lint.mjs --ratchet` (`0` violações) + `node scripts/audit/audit-interactive-buttons.mjs` (`0` P0/P1/P2).
- `npm.cmd run typecheck` (`Exit Code 0`) e `npm.cmd run build` (`Exit Code 0`).
