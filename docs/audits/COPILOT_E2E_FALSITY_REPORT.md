# COPILOT_E2E_FALSITY_REPORT — Classificação & Plano de Ação

Data: `2026-12-18` | Base: `5f0ca12225a6848fc587a2d039eafa2eadf98c52`

## 1. Findings Priorizados (P0–P3)

| ID | Severidade | Classificação | Arquivo:Linha | Evidência / Impacto | Onda |
|---|---|---|---|---|---|
| F-01 | **P0** | **QUEBRADO** | `src/services/ai-conversations.functions.ts:990-1006` | `requireTokensOrTollbooth` `.catch` cai no pool da plataforma, ignorando `INSUFFICIENT_TOKENS` (402) | Onda 3 |
| F-02 | **P0** | **QUEBRADO** | `src/services/ai-pool.ts:144-227` | `executeAiChat`/`Crawl`/`Browse` sem auth/tenant guard; `:153` troca `ownerId`/`storeId` | Onda 3 |
| F-03 | **P0** | **HARDCODED** | `src/services/builder-copilot-bridge.ts:675-681` | Fallback Pix com `reservas@waesy.com.br` / `"WAESY VIAGENS"` / `"SAO MIGUEL"` | Onda 2 |
| F-04 | **P0** | **QUEBRADO** | `src/services/copilot-react-orchestrator.ts:1936-2001`, `src/services/mcp-server.functions.ts:683` | Nenhum gate de aprovação para tools `WRITE`/`EXTERNAL_WRITE`/`FINANCIAL` | Infra / Onda 4 |
| F-05 | **P1** | **QUEBRADO** | `src/services/ai-conversations.functions.ts:1695-1700` | `listAiConversationThreads` não filtra domínio, vazando `"Assessor Local"` para `/workspace/copilot` | Onda 1 |
| F-06 | **P1** | **QUEBRADO** | `src/services/ai-conversations.functions.ts:1945-1963,2006-2024` | `getAiConversationThread` descarta `plan`, `vfsFiles`, `liveBrowserFrame`, `executionMetadata` no reload | Onda 1 |
| F-07 | **P1** | **QUEBRADO** | `src/services/ai-conversations.functions.ts:88-90,1039-1046` | `sendAiMessageSchema` max `2000` vs `16000`; `forcedQuickIntent` omite `document`/`hot_offer` | Onda 1 |
| F-08 | **P1** | **QUEBRADO** | `src/components/chat/copilot-memory-settings-sheet.tsx:412-416` | Categorias em PT falham validação Zod do enum EN `userFactCategoryEnum` | Onda 2 |
| F-09 | **P1** | **QUEBRADO** | `src/services/ai-core-gateway.functions.ts:1543-1559` | `callAiCoreGateway` sem auth guard | Onda 3 |
| F-10 | **P1** | **QUEBRADO** | `src/services/ai-scheduled-tasks.functions.ts:80-111` | `createAiScheduledTask` aceita `workspaceId` sem `assertStoreAccess` | Onda 3 |
| F-11 | **P1** | **QUEBRADO** | `src/routes/api.ai.stream.ts:128-133` | Negação `assertStoreAccess` retorna HTTP `401` em vez de `403` | Onda 1 |
| F-12 | **P1** | **QUEBRADO** | `src/components/chat/ai-chat-shell.tsx` (`viewMode` switch) | Painel direito (`Story Resort All Inclusive`) fica preso aberto ao abrir `Agendamentos` | Onda 2 |
| F-13 | **P1** | **QUEBRADO** | `src/hooks/use-copilot-session.ts:679-714` | Falha ao criar thread em `/workspace/copilot` rebaixa autenticado p/ guest silenciosamente | Onda 1 |
| F-14 | **P1** | **QUEBRADO** | `src/hooks/use-copilot-session.ts:1244-1248` | Quando mensagem falha (`Falha no envio`), `Plano de Execução 1/1 (100%)` permanece exibido | Onda 1 |
| F-15 | **P1** | **HARDCODED** | `src/lib/builder/canva-post-templates.ts:95,422,525` + `ai-chat-shell.tsx:660,692` | Vazamento `"Excelência Tour"`, `"avaliação máxima"`, `"Sua Marca"` e preços fictícios | Onda 2 |
| F-16 | **P2** | **SIMULADO** | `src/services/ai-conversations.functions.ts:710-771` | Literais fixos `tokensUsed: 12/14/45` e `durationMs: 40/30/120` | Onda 1 |
| F-17 | **P2** | **HARDCODED** | `src/services/mcp-tools-db.server.ts:1593,1622` | `rating: data.google_rating \|\| 5.0` (inventa nota 5.0) | Onda 2 |
| F-18 | **P2** | **SIMULADO** | `src/registries/mcp-tool-registry.ts:244-275` | `check_delivery_coverage` usa prefixo CEP fixo e preços hardcoded | Bloqueado / Onda 4 |
| F-19 | **P2** | **SIMULADO** | `src/services/ai-connectors-vault.functions.ts:212-222` | `email` retorna `ok: true` sem handshake IMAP/SMTP real | Bloqueado por infra |
| F-20 | **P2** | **HARDCODED** | `src/components/chat/waesy-copilot-drawer.tsx:252,274` | `"Assessor Local"` fixo mesmo em rotas `/workspace*` | Onda 2 |
| F-21 | **P2** | **QUEBRADO** | `src/services/copilot-react-orchestrator.ts:1034-1232` | `map_view` e `dashboard` não persistem artefato via `saveCopilotArtifactRecord` | Onda 4 |
| F-22 | **P2** | **QUEBRADO** | `src/services/copilot-react-orchestrator.ts:1268` | `video`, `motion_video`, `chart`, `biolink_cluster` caem no branch de `document` | Onda 4 |
| F-23 | **P2** | **MORTO** | `src/registries/ai-skills-registry.ts:27-216` | 9/10 `defaultTools` não existem no `MCP_TOOL_REGISTRY`; 3 catálogos de skills divergentes | Onda 4 |
| F-24 | **P2** | **QUEBRADO** | `supabase/migrations/20270127000000:28` | `copilot_semantic_memory.embedding NOT NULL` impede insert quando não há chave de embedding | Bloqueado (migration) |
| F-25 | **P2** | **QUEBRADO** | `supabase/migrations/20261007132000` vs `20270806000100` | Colisão de schema em `public.copilot_action_approvals` | Bloqueado (migration) |

## 2. Itens Bloqueados por Infraestrutura / Autorização
1. **Oracle Chromium / Playwright (`WAESY_BROWSER_RUNNER_URL`, `PLAYWRIGHT_CDP_HTTP_ENDPOINT`, `WAESY_BROWSER_RUNNER_TOKEN`)**: variáveis ausentes em `wrangler.*`. Sem infra VPS provisionada, o runtime cai para Steel Cloud ou scrape Firecrawl.
2. **Sandbox remoto (`WAESY_SANDBOX_RUNNER_URL`)**: ausente em `wrangler.*`. Apenas AST math/CSV local e Pyodide client-side funcionam de verdade.
3. **Handshake SMTP/IMAP em Edge Worker (`ai-connectors-vault.functions.ts:212-222`)**: Cloudflare Workers não abre socket TCP bruto sem serviço proxy/MailChannels/API REST.
4. **Migrations remotas (`copilot_semantic_memory.embedding` nullable, colisão `copilot_action_approvals`)**: requerem autorização explícita (`AGENTS.md` / FASE 0).
5. **Deploy & E2E em produção (`turis.waesy.com.br`)**: requer autorização explícita após build local.
