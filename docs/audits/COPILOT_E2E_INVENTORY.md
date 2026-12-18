# COPILOT_E2E_INVENTORY — Mapeamento Total (FASE 1)

Data: `2026-12-18` | Branch: `feat/apple-inputs-e2e-waves-dec667` | SHA: `5f0ca12225a6848fc587a2d039eafa2eadf98c52` | Base: `3c39ff31a67c7b24f22ed6f7f0b71105683b836c`

---

## 1.1 Superfícies (Rotas & Painéis)

| Superfície | `file:line` | Auth | Guest? | Store/Tenant + `assertStoreAccess` | Loader / Server Fn | Estados (D/L/V/E) | Endpoint Envio | Achados |
|---|---|---|---|---|---|---|---|---|
| `/workspace/copilot` | `src/routes/workspace.copilot.tsx:23-298` | `getUserSession()` (`:37`) + `checkSessionVerticalAccess` (`:48`) | Cai p/ guest se `effectiveUserId` null (`:186`) | `activeStoreId` (`:47`); validado no BFF (`ai-conversations.functions.ts:1803,2106`) | `listAiConversationThreads`, `listUserDurableAiTasks`, `listCopilotHierarchy`, `createAiConversationThread` | `initialLoadError` retornado (`:97`) e **ignorado** (`:147-154`) | `POST /api/ai/stream` -> fallback RPC | `DEFAULT_WORKSPACE_THREAD_ID` (`:21,179`) não casa `UUID_REGEX`; mistura thread `"Assessor Local"` por falta de filtro de domínio |
| `/copilot` (`_store`) | `src/routes/_store.copilot.tsx:21-260` | Opcional (`:36`) | Sim (`:130`) | `workspace_id = null` em `ai_assistant` (`:1799-1800`) | Mesmos loaders | `initialLoadError` retornado (`:76`) e **ignorado** | Mesmo via `useCopilotSession` | `DEFAULT_GUEST_THREAD_ID` (`:19,124`); `"Assessor Local"` (`:56,125`) |
| `WaesyCopilotDrawer` | `src/components/chat/waesy-copilot-drawer.tsx:50-465` | Opcional (`:51,125`) | Sim | Passa `workspaceStoreId` em `/workspace*` (`:169-172`); validado em `:3016` | Client state (`:127`) | Sem persistência após reload; erro só toast (`:197`) | `executeCopilotDrawerMessage` (`:174`, síncrono) | `"Assessor Local"` hardcoded (`:252,274`) mesmo em `/workspace*` |
| `TravelerCommunityAndCopilotTabs` | `src/components/tourism/traveler/portal/TravelerCommunityAndCopilotTabs.tsx:250-339` | Delegado | Delegado | Delegado | Delegado | Sem empty/error explícito | Prop `onAsk` (`:240`) | `QUICK_PROMPTS` fixos (`:243-248`) |
| `ai-writing-copilot-sheet` | `src/components/classifieds/ai-writing-copilot-sheet.tsx:130-1529` | BFF `refineClassifiedWithAI` | Não | Passa `entityId`/`storeId` (`:60-61`) | `refineClassifiedWithAI` | `isGenerating`, `statusPhase`, `warnings` | `classifieds.functions` | OK (escopo no BFF) |
| `copilot-dossier-panel` | `src/components/atendimento/copilot-dossier-panel.tsx:35-217` | Presentational | N/A | N/A | N/A | Sem loading/error | Callbacks/Links | Read-only |
| `workspace.builder.*` | `src/routes/workspace.builder.index.tsx:1-973` | Workspace shell | Não | Via BFF | `builder-copilot-bridge` (`:46`) | `EmptyState`/`ErrorState`/`LoadingState` | Sem prompt AI direto na rota | Usa bridge só p/ CRUD de docs |
| `workspace.configuracoes.ai` | `src/routes/workspace.configuracoes.ai.tsx:34-746` | Workspace shell | Não | `store?.id` passado (`:109,206,601`) | `getStoreSettings`, `listConfiguredSecrets`, `getAICapabilityBindings` | Completo | Vault/Router CRUD | Aba `"Visão Geral"` duplicada (`:275,288`) |
| `POST /api/ai/stream` | `src/routes/api.ai.stream.ts:81-564` | `getServerIdentity()` (`:101`) | Sim se `input.guest && !identity?.id` (`:102`) | `assertStoreAccess` (`:122-127`) | `executeAiCopilotPipeline`, `finalizeCopilotExchange` | SSE | Self | Retorna HTTP `401` em vez de `403` em falha de `assertStoreAccess` (`:128-133`) |
| `POST /api/ai/transcribe` | `src/routes/api.ai.transcribe.ts:114-250` | Obrigatório -> 401 (`:117-123`) | Não | `identity.id` + `identity.store_id` | Whisper (Groq/OpenAI) | JSON 400/413/422/502/200 | Self | REAL |
| `POST /api/ai/jobs/process` | `src/routes/api.ai.jobs.process.ts:1-13` | Delegado ao worker | Não | Worker scoped | `handleProcessAiMediaJobs` | JSON | Self | Wrapper fino |
| `api.cron.ai-jobs` / `ai-scheduled-tasks` / `ai-tasks` | `src/routes/api.cron.ai-*.ts` | `hasValidWorkerToken` | Não | Cron system | Workers | JSON | Self | OK |
| `api.mcp.v1.tools.call` | `src/routes/api.mcp.v1.tools.call.ts:27-504` | Bearer/`x-api-key` | Tools públicas | `executeMcpToolCall` | MCP Server | JSON-RPC / REST | Self | `protocolVersion: "2025-03-26"` |
| `api.webmcp.json` | `src/routes/api.webmcp[.]json.ts:10-85` | Público | Sim | Manifest | `MCP_*_MANIFEST` | JSON 200 | Discovery | `protocolVersion: "2024-11-05"` (diverge de `2025-03-26`) |

---

## 1.2 Pipeline de Execução & Eventos SSE

### Diagrama de Fluxo
```mermaid
flowchart TD
    A["ChatComposer (chat-composer.tsx:243)"] --> B["useCopilotSession.handleSendMessage (use-copilot-session.ts:660)"]
    B -->|"SSE POST"| C["POST /api/ai/stream (api.ai.stream.ts:81)"]
    B -->|"pre-stream fallback"| S1["executeGuestCopilotMessage / sendAiConversationMessage"]
    C -->|"continueExecutionId"| R0["loadCopilotExecutionForContinue"]
    C -->|"auth threadId"| P["prepareCopilotExchangeContext (ai-conversations.functions.ts:2070)"]
    C -->|"guest/ephemeral"| E["executeAiCopilotPipeline (ai-conversations.functions.ts:683)"]
    R0 --> E
    P --> E
    E --> O["runCopilotReactOrchestrator (copilot-react-orchestrator.ts:1380)"]
    O --> GW["executeAiCoreGateway / Stream (ai-core-gateway.functions.ts:1053,1662)"]
    O -->|"checkpoint"| CK["saveCopilotExecutionCheckpoint (copilot-execution-persistence.ts:139)"]
    O -->|"done"| F["finalizeCopilotExchange (ai-conversations.functions.ts:2430)"]
    F --> RPC["RPC persist_ai_conversation_exchange_atomic"]
    CK --> SSE["AiSseEvent (src/lib/ai/sse.ts)"]
    F --> SSE
    SSE --> CL["applyStreamEvent (use-copilot-session.ts:724)"]
```

### Grafo de Eventos SSE (`src/lib/ai/sse.ts:7-54` — 16 tipos)
```mermaid
graph LR
    API["api.ai.stream.ts"] --> status & artifact_ready & structured & delta & done & error
    CONV["ai-conversations.functions.ts"] --> step_started & step_completed & artifact_ready & structured & delta
    REACT["copilot-react-orchestrator.ts"] --> run_started & status & plan_updated & file_updated & step_started & step_completed & browser_frame & checkpoint & artifact_draft & artifact_ready & widget & delta & structured
    NONE["(sem emissor)"] -.->|"CONSUMED-NO-EMITTER"| step_updated
    status & run_started & plan_updated & file_updated & step_started & step_updated & step_completed & browser_frame & checkpoint & artifact_draft & artifact_ready & widget & delta & structured & done & error --> APPLY["applyStreamEvent (:724)"]
    plan_updated & file_updated & browser_frame & checkpoint & delta & done --> RESUME["handleResumeExecution inline (:1388)"]
```

### Contratos Quebrados Detectados
| Contrato | Camada A | Camada B | Quebra |
|---|---|---|---|
| `quickToolMode` | `src/types/chat.ts:99-105` (6 valores incl. `document`, `hot_offer`) | `ai-conversations.functions.ts:1039-1046` (`forcedQuickIntent`) | Omite `"document"` e `"hot_offer"` |
| `quickToolMode` | `src/types/chat.ts:99-105` | `copilot-react-orchestrator.ts:291-304` (`inferQuickToolAssetType`) | Omite `"hot_offer"` |
| `message` max length | `api.ai.stream.ts:37` (`16000`) | `ai-conversations.functions.ts:88-90` (`2000`) | Diverge em `sendAiMessageSchema` |
| Rehidratação `getAiConversationThread` | `finalizeCopilotExchange` persiste `plan`, `vfsFiles`, `liveBrowserFrame`, `executionMetadata`, `replyToId`, `userMessageId` | `ai-conversations.functions.ts:1945-1963,2006-2024` | Todos descartados no reload |
| `handleResumeExecution` | `AiSseEvent` (16 eventos) | `use-copilot-session.ts:1388-1437` | Parser inline ignora `run_started`, `step_*`, `artifact_*`, `widget`, `structured`, `error` |
| Pause no servidor | `controlCopilotExecution` grava `state.pauseRequested = true` | `copilot-react-orchestrator.ts:1699` | Loop ReAct nunca lê `pauseRequested` do banco |
| `DEFAULT_WORKSPACE_THREAD_ID` | `workspace.copilot.tsx:21` (`...0002`) | `UUID_REGEX` (`use-copilot-session.ts:83`) & Zod `.uuid()` (`api.ai.stream.ts:40`) | Rejeitado em RPC/SSE; falha em `handleCreateThread` rebaixa autenticado p/ guest |

---

## 1.3 Ferramentas, Skills & Aprovações
- **Total MCP (`getAllMcpTools`, `mcp-tool-registry.ts:2618`)**: **94** tools (76 diretas + 18 analytics de `mcp-workspace-analytics-tools.ts`). **88 REAIS**, **3 PARTIAL** (`get_store_directory_info`, `directory_list_featured_stores` com `rating || 5.0`, `scheduling_list_available_slots` com fallback fixo, `support_get_rma_case_status` com `photosCount: 0` fixo), **1 STUB** (`check_delivery_coverage` em `mcp-tool-registry.ts:244-275`), **75 UNCLASSIFIED** fora de `AI_TOOLS_RISK_REGISTRY`.
- **Skills**: 3 catálogos divergentes (`AI_SKILLS_REGISTRY`, `CANONICAL_SKILLS_DEFINITIONS`, `SKILL_CATALOG_META`); **9/10 `defaultTools`** em `AI_SKILLS_REGISTRY` e **12/31** em `AI_TOOLS_RISK_REGISTRY` não existem em `MCP_TOOL_REGISTRY`.
- **Aprovações**: `evaluateToolExecutionGate`, `createBoundCopilotApproval`, `verifyAndConsumeCopilotApproval` têm **0 chamadores em produção**. Tools `WRITE`/`EXTERNAL_WRITE`/`FINANCIAL` (incluindo `connector_vercel_deploy`, `connector_github_ops`, `connector_slack_post`) executam sem aprovação prévia no loop ReAct. Colisão de schema em `public.copilot_action_approvals` entre `20261007132000` e `20270806000100`.
- **MCP externo**: `copilot-react-orchestrator.ts:1964` e `ai-conversations.functions.ts:1439` omitem `opts.storeId`. SSRF DNS (`mcp-client.ts:152`) pula verificação em Workers (não-Node).

---

## 1.4 Navegador & Computador + 1.6 Memória & Contexto
- **Browser drivers** (`browser-automation-runner.ts:514-523`): `vps_playwright_cdp` (`WAESY_BROWSER_RUNNER_URL` não definido em `wrangler.*`) → `steel_cdp_session` → `steel_cloud` (`/v1/scrape`) → `firecrawl_fallback` (HTTP scrape sem screenshot). Sem health check endpoint/UI. Screenshots tentam bucket público `store-assets` antes do privado `copilot-uploads` (`:83-97`). `takeControl` apenas abre URL externa em nova aba + pausa SSE.
- **Console & Editor**: `Console & Logs` deriva de `activitySteps` (não é PTY/bash real); `Editor Inline` `diff` só exibe texto `modified` em verde. `ArtifactCodeSandbox` executa JS/Pyodide real em `<iframe sandbox>`, mas não está conectado ao `ManusComputerDrawer`. `sandbox_compute.remote_exec` exige `WAESY_SANDBOX_RUNNER_URL` (não configurado).
- **Memória**: `generateRealEmbeddingWithGateway` é real (Gemini `gemini-embedding-001` 1536d -> OpenAI `text-embedding-3-small`). `copilot_semantic_memory.embedding` é `NOT NULL` (`20270127000000:28`), causando falha silenciosa quando não há chave de embedding. `copilot-memory-settings-sheet.tsx:412-416` envia valores em PT (`"preferencia"`, `"negocio"`...) rejeitados pelo enum EN `userFactCategoryEnum` (`copilot-memory.functions.ts:17-23`).

---

## 1.5 Artefatos, Visual Blocks & Renderização Inline
- **28 tipos em `ChatArtifactType`**: `dashboard` e `map_view` usam queries reais mas **não persistem** via `saveCopilotArtifactRecord`. `video`, `motion_video`, `chart` e `biolink_cluster` não possuem branch gerador e caem em `document`.
- **Visual blocks**: `parseSafeVisualFenceBlock` (`copilot-message-renderer.tsx:38-52`) não usa Zod; `table` e `summary_card` faltam em `ALLOWED_VISUAL_FENCE_TYPES`.
- **`src/design-system/copilot/*`**: LIVE via `widget-registry.ts` (`structured-message-view.tsx:12,1921,2239-2252`). Barrel `index.ts` sem consumidores externos.
- **Canva Templates (`canva-post-templates.ts`)**: preços hardcoded (`R$ 4.990`, `R$ 3.490`, `R$ 2.890`, `R$ 199,90`, `R$ 64,90`, `R$ 680.000`), `"avaliação máxima"` (`:95`), vazamento de marca `"Excelência Tour"` / `"#excelenciatour"` (`:422,525`), `"Sua Marca"` (`ai-chat-shell.tsx:660,692`).
- **`builder-copilot-bridge.ts:675-681`**: fallback Pix hardcoded (`reservas@waesy.com.br` / `"WAESY VIAGENS"` / `"SAO MIGUEL"`).
- **Duplicações**: 5 renderers de tabela, 4 wrappers de `MapLibreCanvas`, 4+1 mapas de labels de artefato.

---

## 1.7 Segurança, Dados & Custo + 1.8 Detector de Falsidade
- **P0 `ai-pool.ts:144-227`**: `executeAiChat`/`executeAiCrawl`/`executeAiBrowse` sem auth obrigatória e sem `assertStoreAccess`; `:153` passa `storeId` no slot `ownerId`.
- **P0 `ai-conversations.functions.ts:990-1006`**: `.catch` em `requireTokensOrTollbooth` cai silenciosamente no pool soberano da plataforma (bypass de cobrança/402).
- **P1 `ai-core-gateway.functions.ts:1543-1559`**: `callAiCoreGateway` sem auth guard.
- **P1 `ai-scheduled-tasks.functions.ts:80-111`**: `createAiScheduledTask` aceita `workspaceId` sem `assertStoreAccess`.
- **P1 `rate-limiter.ts:161-172`**: `Map` em memória por isolate; guest usa chave literal `"guest"`.
- **Varredura mecânica** (`569` arquivos prod, `491` testes excluídos): `652` hits `mock|fake|simulat|stub|TODO|FIXME|lorem|placeholder` (`147` JSX attrs excluídos), `32` literais `tokensUsed`/`durationMs`, `41` labels fixos, `111` catches silenciosos, `84` `Math.random`, `1` URL Unsplash (`license_url`).
