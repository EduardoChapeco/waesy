# SPEC-COPILOT-REALTIME-REFACTOR

## 1. Escopo e Objetivo
Refatoração integral do ecossistema `/workspace/copilot` para eliminar travamentos de streaming, payloads rejeitados, dados simulados/hardcoded e painéis desconectados, garantindo operação real ponta a ponta.

## 2. Requisitos em Sintaxe EARS

### Onda 1 — Integridade do Fluxo Core & Streaming
- **REQ-01**: When the user sends a message with `quickToolMode = "hot_offer"`, the SSE endpoint `/api/ai/stream` shall accept `"hot_offer"` in `streamRequestSchema` without returning HTTP 400.
- **REQ-02**: When `runReactLoop` finishes via `type: "finish"` with a non-empty `draftAnswer` and no pending tool observations requiring re-synthesis, the orchestrator shall emit `delta` directly from `draftAnswer` without forcing a redundant second LLM call.
- **REQ-03**: When `finalizeCopilotExchange` persists the assistant message, it shall include `plan`, `vfsFiles`, and `executionMetadata` (provider, model, totalTokens, durationMs) in the returned `aiMessage` DTO.
- **REQ-04**: If the `/api/ai/stream` SSE stream closes without a `done` event and without `receivedStreamPayload` completion, `useCopilotSession` shall reset `isSending` deterministically and fall back or surface an explicit error state instead of remaining stuck in `sending`.

### Onda 2 — Eliminação do Simulado & Dados Reais
- **REQ-05**: When `ManusTaskTelemetrySheet` computes session telemetry, it shall aggregate real `provider`, `model`, `tokensUsed`, and `durationMs` from persisted execution metadata instead of hardcoded labels or synthetic step token constants.
- **REQ-06**: When `testAiConnectorConnection` validates `google`, `microsoft`, or `email` connectors, it shall verify real API/endpoint connectivity (Google UserInfo, Microsoft Graph `/v1.0/me`, or explicit SMTP/IMAP host+credentials validation) rather than returning success solely for non-empty strings.
- **REQ-07**: In `ManusComputerDrawer` and `deriveManusComputerSteps`, tool execution steps shall represent real tool invocations (`tool`, `database`, `search`, `browser`, `editor`) without fabricating synthetic shell/bash claims.

### Onda 3 — Refinamento de UI/UX & Painel Direito
- **REQ-08**: While `isSending` is true and an assistant message has empty `text` (`status === "sending"`), `AIChatShell` shall render an accessible streaming/thinking indicator in the message log (DL-11).
- **REQ-09**: When all steps in `ManusExecutionPlanBar` are `completed` (`percent === 100`), the bar shall hide the `Pausar` button and indicate completion/consolidation cleanly.
- **REQ-10**: The right sidebar (`Alterações`, `Resultados`, `Fontes`) in `AIChatShell` shall display real VFS file changes + artifacts under `Alterações`, provide a real quick-creation launcher under `Resultados`, and aggregate both conversation attachments/sources and project files under `Fontes`.

## 3. Arquivos Autorizados
- `src/routes/api.ai.stream.ts`
- `src/services/copilot-react-orchestrator.ts`
- `src/services/ai-conversations.functions.ts`
- `src/services/ai-connectors-vault.functions.ts`
- `src/hooks/use-copilot-session.ts`
- `src/components/chat/ai-chat-shell.tsx`
- `src/components/chat/manus-execution-plan-bar.tsx`
- `src/components/chat/manus-task-telemetry-sheet.tsx`
- `src/components/chat/manus-computer-drawer.tsx`
- `src/lib/ai/copilot-types.ts`
- `docs/design/DECISIONS.md`
