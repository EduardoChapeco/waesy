# Ledger de Evidências — Waesy (Consolidação Local & Auditoria Contínua 2026-12-16)

## Snapshot e escopo

- Data/hora (ISO, fuso): `2026-12-16T21:47:00-03:00`
- Repositório: `EduardoChapeco/waesy`
- Branch/HEAD inicial: `main` @ `9fead182` (`ahead 9` de `origin/main` @ `3c39ff31`)
- Base remota comparada:
  - `origin/feat/tourism-copilot-e2e-waves-1-5` @ `2cd63441` (contém `DEC-646..DEC-665`)
  - `origin/fix/build-pipeline-ssr-index-20261214` @ `fad41550` (já contido em `2cd63441`)
  - `origin/fix/security-and-migration-replay-integral` @ `919ec491` (já contido em `2cd63441`)
- Worktree inicial e paths preexistentes preservados (20 arquivos modificados sobre `9fead182`):
  - `src/components/commerce/travel/sections/PackageCommercialIntelligenceSection.tsx`
  - `src/components/commerce/travel/sections/PackageQuickTemplatesAndAiTools.tsx`
  - `src/components/contracts/contract-workspace-studio.tsx`
  - `src/components/contracts/signature-positioner-canvas.tsx`
  - `src/components/tourism/shared/ProposalRegulatoryNoticesSection.tsx`
  - `src/components/tourism/studio/studio-sidebar-editor.tsx`
  - `src/lib/tourism/destinations-catalog.ts`
  - `src/lib/travel/destination-regulatory-intelligence.ts`
  - `src/routes/viajante.viagem.$id.tsx`
  - `src/routes/workspace.configuracoes.index.tsx`
  - `src/services/branded-app.functions.ts`
  - `src/services/copilot-projects.functions.ts`
  - `src/services/hr.functions.ts`
  - `src/services/multimodal-ocr.functions.ts`
  - `src/services/personal-finance.functions.ts`
  - `src/services/storage.functions.ts`
  - `src/services/travel-lifecycle.functions.ts`
  - `src/services/travel-operator-ocr.functions.ts`
  - `src/services/travel-proposal.functions.ts`
  - `src/types/branded-app.ts`
- Escopo explicitamente incluído: consolidação local de `2cd63441` + preservação cirúrgica das melhorias locais inéditas + correção de bloqueios de `typecheck`/gates + auditoria sistemática de melhorias necessárias.
- Escopo explicitamente excluído: push/merge remoto sem comando explícito, aplicação de migrations em produção, deploy Cloudflare sem autorização explícita.

## Preflight de leitura por microfase

| Onda.microfase | AGENTS/skill/plano lidos | Paths de implementação lidos | Hash/commit inicial | Ação autorizada | Leitura concluída antes de mutar? |
|---|---|---|---|---|---|
| W0.1 | `AGENTS.md`, `docs/design/DESIGN.md`, `docs/design/DESIGN-LINT.md`, `skills/waesy-integrity-auditor/SKILL.md`, `docs/audits/WAESY_HOLISTIC_REMEDIATION_MASTERPLAN_2026-10-06.md`, `docs/design/DECISIONS.md` | Diff completo dos 20 arquivos locais + `git show 467897e4` + `git show 2cd63441` + specs 2026-12-16 | `9fead182` | Salvar patch backup, mesclar `2cd63441` em `main` e reconciliar hunks locais inéditos | Sim |
| W0.2 | `SPEC-20261216-LOCAL-SYNC-AND-SYSTEMIC-AUDIT.md` | `legal-telemetry.functions.ts`, `TourismPipeCardDossier.tsx`, `m.consent.$leadId.tsx`, `group-tour-passenger-360-dialog.tsx`, `tender.ts`, `_store.developers.tsx`, `_store.docs.tsx`, `openapi-catalog.ts`, `workspace.configuracoes.integracoes.tsx`, `atomic-reservations.functions.ts`, `carona-graph-engine.ts`, `carona-book-modal.tsx`, `_store.mobilidade.tsx`, `omnichannel-lead-ingestion.ts`, `chat.functions.ts`, `storage.functions.ts`, `branded-app.ts`, `app-client-portal-tab.tsx`, `hr.functions.ts`, `contract-workspace-studio.tsx`, `destinations-catalog.ts`, `PackageQuickTemplatesAndAiTools.tsx`, `destination-regulatory-intelligence.ts`, `ProposalRegulatoryNoticesSection.tsx`, `viajante.viagem.$id.tsx` | `f4cf633d` | Corrigir 16 erros TS/runtime, blindar `identity-vault`, atualizar `vite` (`GHSA-p4f5-76q4-ffq7`) e validar `typecheck` + `build` | Sim |

## Gates e resultados

| Comando/ambiente | Base / Worktree | Resultado/exit code | Evidência/log | O que NÃO prova |
|---|---|---|---|---|
| `tsc --noEmit --incremental false --project tsconfig.json` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `0` erros em `3.420` arquivos (`1.335.288` LOC) | Não prova RLS em Postgres real nem provider externo |
| `node scripts/design-lint.mjs --ratchet && node scripts/contrast-audit.mjs` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `0` P0, `0` P1, `0` P2, `0` P3 em `2.677` arquivos; `DL-16/17` 100% aprovados | Não substitui teste E2E visual em browser real |
| `node scripts/check-bff-table-contracts.mjs` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `741` migrations, `920` tabelas, `750` BFF, `0` ausentes | Não prova que as 17 novas migrations já foram aplicadas no banco remoto |
| `node scripts/check-zero-trust-invariants.mjs` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `351` BFFs + `1.712` UI/Rotas, `0` violações | Não substitui auditoria manual linha a linha de cada policy RLS |
| `node scripts/check-circular-deps.mjs && node scripts/check-type-duplications.mjs && node scripts/dead-code-detector.mjs` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `0` ciclos, `0` tipos duplicados, `0` órfãos em `3.420` arquivos | — |
| `node scripts/audit/audit-dependencies.mjs && node scripts/audit/scan-secrets.mjs` | `f4cf633d` + `vite@8.4.4` | `PASS (exit 0)` | `0` CVEs críticas/altas não homologadas; `7.520` arquivos sem segredos | — |
| `vitest run` (suítes consolidadas: `traveler-portal-dossier`, `tourism-bus2d`, `tender`, `forensic-zero-trust-wave2`, `wave6-p0-security`, `trip-ocr-integrity`, `omnichannel-crm-inbox-dedupe`, `carona-graph-engine`) | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `8` suítes / `63` testes `PASS` | Usa doubles de banco onde não há Postgres efêmero local |
| `vite build && check-client-server-leak && wrap-worker && route-budget-guard` | `f4cf633d` + fixes `DEC-666` | `PASS (exit 0)` | `dist/_worker.js` gerado em `24.57 MB / 25.00 MB` (`PASS`), `0` leaks client/server | Não prova deploy publicado na Cloudflare Pages |

## Bloqueios, incertezas e decisões humanas

- Regras de produto pendentes (`SPEC-20261216-EXCURSOES-PAGAMENTO-MULTIFORMA.md`): (1) receita de excursão própria bruta vs margem; (2) taxa de assento como receita da agência ou repasse; (3) política padrão de multa/reembolso.
- Ações externas que exigem autoridade/confirmação explícita (`AGENTS.md` B.31): aplicação das 17 novas migrations SQL no Supabase remoto, push para `origin/main` e deploy na Cloudflare Pages.
