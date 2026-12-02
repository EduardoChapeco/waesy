# SPEC-20261130-WAVE0-BUNDLE-R4-STABILIZATION — Estabilizacao Baseline, R4 Pendentes, Typecheck e Reducao do Bundle Worker (Wave 0 / M1)

## 0. Metadados e Controle
- **ID da Spec:** SPEC-20261130-wave0-bundle-r4-stabilization
- **Decisao Associada:** `DEC-601` (reservado em `docs/design/DECISIONS.md` para fechamento do Marco M1)
- **Titulo:** Wave 0 — Estabilizacao de Baseline (`typecheck`, `npm test`), Validacao/Correcao R4 e Teto de Bundle SSR (`< 24.5 MB`)
- **Autor / Agente Responsavel:** teamwork_worker_m1a_r1 / Sub-Orchestrator M1
- **Data de Aprovacao:** 2026-11-30
- **Status:** EM IMPLEMENTACAO

---

## 1. Missao, Escopo e Nao-Objetivos
- **Missao:** Estabilizar a linha de base local do repositorio (M1A: incorporacao e correcao das 4 alteracoes locais R4 pendentes, particionamento do `tsconfig.json` via Project References sem enfraquecer `strict`, correcao dos erros TypeScript e das 23 falhas de testes Vitest) e reduzir o bundle SSR do Worker em `dist/_worker.js/index.js` de 24,73 MB para abaixo de 24,5 MB com meta <= 22,5 MB (M1B) sem perda funcional e estritamente dentro da fronteira local.
- **Escopo Incluido:**
  - **F1 (M1B — Bundle SSR):** `vite.config.ts` (`SSR_CLIENT_ONLY_COMPONENTS`), lazy loading de views pesadas e modulos cliente-only, imports dinamicos em registries/extensoes (`src/registries/mcp-tool-registry.ts`, `src/services/mcp-workspace-analytics-tools.ts`, `src/components/builder/registry.ts`, `src/services/extensions-distributor.server.ts`) e isolamento de webhooks pesados sem remocao de funcionalidades.
  - **F2 (M1A — Typecheck & Baseline Tests):** Particionamento aciclico via TypeScript Project References (`tsconfig.json`, `tsconfig.lib.json`, `tsconfig.services.json`, `tsconfig.app.json`, `tsconfig.node.json`, `package.json`), correcao dos erros semanticos TypeScript (~33 arquivos), correcao de `src/services/branded-app.functions.ts:854`, correcao dos 6 bugs de producao identificados nos testes (`whatsapp-operations-metrics.functions.ts`, `api.ai.jobs.process.ts`, `travel-intent-parser.ts`, `workspace-navigation.ts`, `workspace.catalogo.produtos.index.tsx`, `kanban-niche-taxonomy.ts`) e atualizacao de 12 suites de teste com drift de `DEC-588`/`DEC-593..600` preservando todos os invariantes de seguranca, B.25 e WCAG 2.2 AA.
  - **F3 (M1A — Pendencias Locais R4):** Validacao integral das 4 alteracoes locais pendentes (`supabase/migrations/20270710000000_omnichannel_whatsapp_instagram_media_voice_sdr.sql`, `supabase/migrations/20270712000000_conversation_vitality_engine_and_copilot_mcp_indexes.sql`, `src/components/atendimento/AtendimentoChatWorkspace.tsx`, `src/services/conversation-vitality-ai.server.ts`), correcao do fallback PostgREST `PGRST204`/`42703` em `src/services/conversation-vitality-ai.server.ts:333-356` com teste de regressao provando falha previa, e alinhamento documental de comentarios/referencias (`DEC-596` -> `DEC-600`, comentario da secao 4 da migration `20270712...`, referencia `20270713...` em `DECISIONS.md`).
  - **F2b (M1A/M1B — Documentacao e Gates):** Esta especificacao EARS e registro de `DEC-601` em `docs/design/DECISIONS.md` ao concluir M1B.
- **Nao-Objetivos:**
  - Nao executar `git commit`, nao aplicar migrations em bancos remotos e nao publicar deploy em producao (Fronteira Local Estrita R4).
  - Nao refatorar ou fatiar monólitos de nicho (`AtendimentoChatWorkspace.tsx`, `chat.functions.ts`, `crm.functions.ts`, `TourismPipeCardDossier.tsx`, `_store.conta.classificados.novo.tsx`), reservados aos marcos M4 e M5.
  - Nao enfraquecer `strict`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports`, `UUID_RE`, regras de contraste WCAG 2.2 AA ou guardas BFF/RLS.

---

## 2. Requisitos EARS (Easy Approach to Requirements Syntax)
- **Ubiquo (Fronteira Local):** O fluxo de execucao da Wave 0 DEVE operar exclusivamente no workspace local, sem realizar commits no Git, aplicacoes remotas de migrations SQL ou publicacoes de deploy no Cloudflare/Supabase.
- **Ubiquo (Integridade de Tipo Estrita):** O sistema de verificacao de tipos (`npm run typecheck`) DEVE manter `strict: true`, `noFallthroughCasesInSwitch: true` e `noUncheckedSideEffectImports: true` ativados em todas as fatias de Project References (`tsc -b`), com emissao de declaracoes/cache restrita a `node_modules/.cache/tsc/` e Exit Code 0.
- **Acionado por Evento (Fallback R4 Vitality AI):** QUANDO `diagnoseConversationVitalityWithAi` executar com `persistToThreads: true` e o update em `chat_threads` retornar `{ error }` indicando coluna ausente ou cache desatualizado (`PGRST204`, `42703`, ou mensagem referente a `vitality_state`/`vitality_ai_summary`/`schema cache`), o sistema DEVE acionar o fallback persistindo `metadata.vitality_ai` em `chat_threads` sem depender de rejeicao de Promise.
- **Acionado por Evento (Branded App Slug):** QUANDO `getPublicBrandedAppBySlugFn` mesclar ofertas quentes nos stories da loja, o sistema DEVE ler `storeRow.slug` a partir do registro validado da loja, evitando `ReferenceError: store is not defined`.
- **Acionado por Evento (Metricas de Atendimento & Rotas):** QUANDO threads estiverem com `status = "resolved"`, `whatsapp-operations-metrics.functions.ts` DEVE trata-las em paridade com `"closed"` nas metricas de resolucao do periodo; QUANDO `/workspace/atendimento/email` existir nas rotas ativas, `GROUP_MASTER_INBOX` em `workspace-navigation.ts` DEVE registra-la com icone `Mail`.
- **Acionado por Evento (Resiliencia de Pipeline e Navegacao):** QUANDO `finalizeAiMediaJob` for chamado no bloco `catch` de `api.ai.jobs.process.ts`, o sistema DEVE envolver a chamada defensivamente via `Promise.resolve(...)` ou `try/await/catch`; QUANDO `workspace.catalogo.produtos.index.tsx` executar `loader` sem argumento explicito, DEVE aceitar default seguro `{ context } = {} as any`.
- **Orientado a Estado (Normalizacao & Kanban):** ENQUANTO `travel-intent-parser.ts` resolver destinos canonicos com `state`, DEVE enviar objeto estruturado contendo `normalized: primaryAlias` para `resolveCanonicalDestinationTag`; ENQUANTO `resolveLeadTargetStageKey` processar um slug desconhecido (`isKnownSlug === false`), o sistema DEVE direcionar o estagio ativo desconhecido para a primeira coluna `inbox` (`firstInbox`) em vez de colidir com `purpose === "in_progress"`.
- **Excecao (Teto de Bundle Worker — M1B):** SE o bundle gerado em `dist/_worker.js/index.js` apos `npm run build` atingir ou ultrapassar `24.5 MB`, ENTAO a entrega de M1B DEVE ser bloqueada ate que o tamanho fique estritamente abaixo de `24.5 MB` (meta `<= 22.5 MB`) sem perda de funcionalidade nem inclusao de modulos `.server.ts`/`.functions.ts` em `SSR_CLIENT_ONLY_COMPONENTS`.

---

## 3. Matriz de Estados e Acessibilidade (WCAG 2.2 AA)
- [x] Estado de Dados (Data/Success): Persistencia completa (`vitality_state`, `vitality_ai_summary`, `metadata.vitality_ai`) validada em teste positivo; metricas e paletas de proposta renderizadas integralmente.
- [x] Estado de Carregamento (Loading/Skeleton): Preservado sem regressao CLS nas rotas lazy/client-only extraidas em M1B.
- [x] Estado Vazio (Empty): Ausencia de `storeRow` em `getPublicBrandedAppBySlugFn` retorna `{ store: null }` com seguranca; `loader` sem contexto opera sem crash.
- [x] Estado de Erro (Error): Erro `PGRST204`/`42703` aciona fallback seguro para `metadata`; falha no job de midia AI finaliza defensivamente sem lancar excecao secundaria; falha de OCR em `travel-ai-extractor.functions.ts` lanca erro explicito anti-fake.
- [x] Touch Targets >= 44x44px no mobile: Preservado em todos os componentes e auditado por `lint:design`.
- [x] Contraste >= 4.5:1 (texto) e >= 3.0:1 (controles): Validado nas 10 paletas de `TEMPLATE_DEFAULT_PALETTES` em `proposal-studio-multiniche-bento-e2e.test.ts` e via `contrast-audit.mjs`.
- [x] Anel de foco `:focus-visible` definido: Preservado e verificado via `lint:design`.

---

## 4. Arquivos Impactados e Limites de Alteracao
| Arquivo | Acao Prevista | Justificativa Tecnica |
| --- | --- | --- |
| `docs/specs/SPEC-20261130-wave0-bundle-r4-stabilization.md` | Criar | Especificacao EARS do marco M1 (M1A + M1B) |
| `src/services/conversation-vitality-ai.server.ts` | Modificar | Inspecionar `{ error }` em `chat_threads.update` para fallback `PGRST204`/`42703` |
| `src/services/__tests__/vitality-and-copilot-internal-mcp-e2e.test.ts` | Modificar | Testes positivo e negativo de regressao para fallback `PGRST204` |
| `supabase/migrations/20270712000000_conversation_vitality_engine_and_copilot_mcp_indexes.sql` | Modificar | Alinhar comentarios (`DEC-600`, secao 4) sem alterar SQL |
| `docs/specs/SPEC-20261130-CONVERSATION-VITALITY-AND-UNIVERSAL-COPILOT-MCP.md` | Modificar | Alinhar metadado `DEC-596` -> `DEC-600` |
| `docs/design/DECISIONS.md` | Modificar | Corrigir caminho `20270713...` em `DEC-596` (M1A) e registrar `DEC-601` (M1B) |
| `src/services/branded-app.functions.ts` | Modificar | Corrigir `store.slug` -> `storeRow.slug` na linha 854 |
| `src/services/whatsapp-operations-metrics.functions.ts` | Modificar | Tratar `resolved` junto a `closed` nas metricas de periodo |
| `src/routes/api.ai.jobs.process.ts` | Modificar | Chamada defensiva de `finalizeAiMediaJob` no `catch` |
| `src/lib/travel/travel-intent-parser.ts` | Modificar | Passar `normalized: primaryAlias` estruturado ao resolver destinos |
| `src/lib/workspace-navigation.ts` | Modificar | Registrar `/workspace/atendimento/email` com `Mail` em `GROUP_MASTER_INBOX` |
| `src/routes/workspace.catalogo.produtos.index.tsx` | Modificar | Default seguro `{ context } = {} as any` no `loader` |
| `src/lib/niches/kanban-niche-taxonomy.ts` | Modificar | Preservar `isKnownSlug` para fallback de slugs desconhecidos para `firstInbox` |
| `tsconfig.json` & `tsconfig.*.json` & `package.json` | Criar / Modificar | Particionamento aciclico via TypeScript Project References (`tsc -b`) |
| ~33 arquivos com erros semanticos TS | Modificar | Correcao tipada real sem `@ts-ignore`/`@ts-nocheck` |
| 12 arquivos de teste com drift `DEC-588`/`593..600` | Modificar | Alinhar expectativas preservando invariantes de seguranca/WCAG/B.25 |
| `vite.config.ts`, registries, views pesadas (M1B) | Modificar | Reducao do Worker bundle para `< 24.5 MB` sem perda funcional |

---

## 5. Criterios de Aceite e Evidencias Esperadas
1. `cmd /c npm run typecheck` com Exit Code 0, `strict: true` preservado e tempo/memoria dentro de limites operacionais normais.
2. `cmd /c npm test` com Exit Code 0 (0 falhas em toda a suite, incluindo teste de regressao R4 `PGRST204` que falha na baseline e passa apos correcao).
3. `cmd /c npm run check:migration-inventory`, `cmd /c npm run check:bff`, `cmd /c npm run lint:design`, `cmd /c npm run check:cycles` com Exit Code 0.
4. (M1B) `cmd /c npm run build` com Exit Code 0 gerando `dist/_worker.js/index.js` com tamanho `< 24.5 MB` (meta `<= 22.5 MB`), `preflight-release.mjs --allow-dirty` e demais checks canonicos aprovados, mais registro `DEC-601` em `docs/design/DECISIONS.md`.
5. Fronteira local preservada: zero `git commit`, zero aplicacao remota de migrations e zero deploy.
