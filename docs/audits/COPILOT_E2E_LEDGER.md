# COPILOT_E2E_LEDGER — Preflight & Evidence Ledger

## FASE 0 — Preflight
| Campo | Valor |
|---|---|
| Data (ISO) | 2026-12-18 |
| Branch | `feat/apple-inputs-e2e-waves-dec667` |
| HEAD SHA | `5f0ca12225a6848fc587a2d039eafa2eadf98c52` |
| Merge Base (`origin/main`) | `3c39ff31a67c7b24f22ed6f7f0b71105683b836c` |
| Worktree dirty count | `617` (alterações preexistentes preservadas; zero `git add -A`) |
| `AGENTS.md` | Lido (regras B.1–B.36) |
| `skills/waesy-integrity-auditor/SKILL.md` | Lido |
| `docs/design/DESIGN.md` | Presente (`True`) |
| `docs/design/DESIGN-LINT.md` | Presente (`True`) |

## Mutações Anteriores nesta Sessão (a consolidar/revalidar)
| Arquivo | Escopo | Spec |
|---|---|---|
| `src/routes/api.ai.stream.ts` | Adicionado `hot_offer` no enum Zod `quickToolMode` + `plan`/`vfsFiles`/`executionMetadata` no `done` guest | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/lib/ai/copilot-types.ts` | Adicionado `executionMetadata?` em `AiExecutionResult` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/services/copilot-react-orchestrator.ts` | Reaproveita `draftAnswer` em `finish` sem 2ª chamada + captura `provider`/`model`/`durationMs` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/services/ai-conversations.functions.ts` | `finalizeCopilotExchange` persiste `executionMetadata` e devolve `plan`/`vfsFiles`/`executionMetadata` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/hooks/use-copilot-session.ts` | Flush de frame SSE residual + erro explícito se stream truncar sem `done` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/components/chat/manus-task-telemetry-sheet.tsx` | Telemetria usa `executionMetadata` real sem rótulos hardcoded | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/services/ai-connectors-vault.functions.ts` | Validação ativa real para `google`, `microsoft` e campos `email` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/components/chat/manus-execution-plan-bar.tsx` | Oculta `Pausar` quando `percent >= 100` e exibe `Consolidando resposta` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/components/chat/ai-chat-shell.tsx` | Indicador streaming com `text === ""`, `Alterações` com `vfsFiles`, lançador rápido em `Resultados` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |
| `src/routes/workspace.copilot.tsx` | Passa `vfsFiles` para `AIChatShell` | `docs/specs/SPEC-COPILOT-REALTIME-REFACTOR.md` |

## Evidências de Screenshots do Usuário (2026-12-18)
| Print | Sintoma Observado |
|---|---|
| `media_1797617950578_32a0c796.jpg` | `turis.waesy.com.br/workspace/copilot`: thread intitulada `Assessor Local`, mensagem `oi` com `Falha no envio` + `Tentar novamente`, mas `Plano de Execução 1/1 (100%)` permanece exibido como concluído; painel direito `Estúdio Canva` com `Sua Marca` (`SU`) e texto `"avaliação máxima"`. |
| `media_1797617980102_b84ed838.jpg` | Aba `Agendamentos` com modal `Nova Tarefa Agendada` aberto enquanto o painel direito `Story Resort All Inclusive` (`SU`, `R$ 4.990`, `"por pessoa em até 10x sem juros"`) permanece aberto lateralmente. |
| `media_1797618008080_09cda29d.jpg` | `Estúdio Canva` -> `Turismo & Viagens` -> `Retrato Temporada de Cruzeiros & Praias` (`SU`, `Sua Marca`, `R$ 3.490`, `"em até 12x iguais"`). |

## Status dos Subagentes de Inventário (Fase 1)
| Seção | Subagente | Estado |
|---|---|---|
| 1.1 Superfícies | `7c96281b-94cc-4876-abac-14c6d00994f2` | concluído |
| 1.2 Pipeline & SSE | `829acdb9-c90f-4944-8240-4e73e36614cb` | concluído |
| 1.3 Tools & Skills | `01430566-5e60-4694-b4f0-da02f6c5236f` | concluído |
| 1.4/1.6 Browser & Memória | `cff40aa4-1c41-4a1f-a853-8e2fc8cbd63e` | concluído |
| 1.5 Artefatos & Render | `dee1aedb-0e31-41b9-bed9-6e4779a3dafd` | concluído |
| 1.7/1.8 Segurança & Falsidade | `a1b7bf02-e18d-4311-a007-b01b13fd4879` | concluído |

## Evidências de Validação (Ondas 1–3)
| Check | Resultado |
|---|---|
| `node scripts/design-lint.mjs --ratchet` | PASS (`0` violações em `2734` arquivos) |
| `vitest run` (6 suítes Copilot) | PASS (`6 passed`, `55 passed`) |
| `npm.cmd run build` | PASS (exit 0; `dist/_worker.js/index.js` + `dist/_routes.json` gerados em 14m49s) |
| `node scripts/design-lint.mjs --ratchet` (Onda 4) | PASS (`0` violações em `2734` arquivos) |
| `vitest run` (Onda 4 — 7 suítes Copilot) | PASS (`7 passed`, `58 passed`) |
| `node scripts/design-lint.mjs --ratchet` (DEC-674) | PASS (`0` violações em `2734` arquivos) |
| `npm.cmd run build` (DEC-674) | PASS (exit 0; `dist/_worker.js/index.js` + `dist/_routes.json` gerados em 6m29s) |
| `docs/design/DECISIONS.md` | `DEC-672`, `DEC-673` e `DEC-674` registrados |
