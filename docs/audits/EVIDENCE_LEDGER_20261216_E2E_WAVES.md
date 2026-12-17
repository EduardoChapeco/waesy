# Ledger de Evidências — Execução E2E das Ondas de Melhoria Sistêmica (2026-12-16)

## Snapshot e Baseline Inicial
- Data/hora (ISO): `2026-12-16T23:14:30-03:00`
- Repositório: `EduardoChapeco/waesy`
- Branch/HEAD inicial: `main` @ `847a13c1` (worktree limpo)
- Métricas Baseline (`847a13c1`):
  - `parseFloat * 100` monetário: `21` ocorrências em `9` arquivos
  - Duplicação DOM `hidden md:block` + `md:hidden`: `4` arquivos
  - `routeRedirectTrapsCount`: `1` (`src/routes/_store.entrar.tsx` com `1.267` LOC)
  - `layerViolationsCount`: `38`
  - `deprecatedFilesCount`: `4` (`2` com `0` callers)
  - `dist/_worker.js`: `24.57 MB / 25.00 MB` (`430 KB` de margem)

## Preflight de Leitura por Onda

| Onda | Spec / Skill Lida | Arquivos Lidos Antes da Mutação | Baseline Hash | Ação Autorizada | Leitura Prévia Concluída? |
|---|---|---|---|---|---|
| W1–W2 (Monetário) | `AGENTS.md`, `skills/waesy-integrity-auditor/SKILL.md`, `SPEC-20261216-E2E-SYSTEMIC-IMPROVEMENTS-WAVES.md` | `src/lib/money.ts` + 17 arquivos com `parseFloat * 100` | `847a13c1` | Endurecer sinal negativo em `parseReaisToCents`, migrar 44 ocorrências e criar teste de regressão | Concluída (16/16 Vitest + 0 `parseFloat * 100`) |
| W3–W6 (DOM/SSR/Entrar/Cron/Ledger) | `AGENTS.md`, `SPEC-20261216-E2E-SYSTEMIC-IMPROVEMENTS-WAVES.md` | `vite.config.ts`, `server-client-noop-shim.ts`, `_store.entrar.tsx`, `api.cron.*`, `api.feed.*`, `reparo/05-ledger.json` | `847a13c1` | Remover DOM duplo, shim SSR, decompor `/entrar`, extrair persistence BFF e sincronizar ledger | Em curso (testes e gates passando; build final pendente após W7) |
| W7 (Inputs Apple HIG & Integridade E2E) | `AGENTS.md`, `SPEC-20261217-APPLE-INPUTS-E2E-REFACTOR.md` | `src/components/ui/{input,numeric-field,currency-field,calendar,popover,phone-field,document-field}.tsx` + inventário de `5.242` inputs | `847a13c1` | Criar `PasswordField`, `DateField`, `TimeField`, `DateTimeField`, endurecer `NumericField`/`CurrencyField` e erradicar clamping/`cents/100`/raw inputs críticos | Concluída (49/50 `cents/100` migrados; `67` clamps residuais mapeados) |
