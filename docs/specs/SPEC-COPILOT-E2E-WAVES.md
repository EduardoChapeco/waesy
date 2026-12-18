# SPEC-COPILOT-E2E-WAVES — Correções Cirúrgicas Ondas 1–3

## Requisitos EARS
- **W1-01**: When `finalizeCopilotExchange` persists `plan`, `vfsFiles`, `liveBrowserFrame`, `executionMetadata`, `replyToId`, and `userMessageId`, `getAiConversationThread` shall return those fields on reload.
- **W1-02**: When `POST /api/ai/stream` receives an unauthorized `storeId`, it shall return HTTP `403` (not `401`).
- **W1-03**: When `handleSendMessage` encounters a `failed` error state, `useCopilotSession` shall clear stale `executionPlan` items so `1/1 (100%)` is never rendered alongside `Falha no envio`.
- **W1-04**: When `handleCreateThread` fails for an authenticated user, `handleSendMessage` shall abort with an explicit error instead of silently downgrading to guest mode.
- **W1-05**: `sendAiMessageSchema.message` shall allow up to `16000` chars (matching `streamRequestSchema` and `executeGuestCopilotMessageSchema`), and `forcedQuickIntent` shall map `document` and `hot_offer`.
- **W1-06**: `executeAiCopilotPipeline` shall record elapsed wall-clock `durationMs` and `tokensUsed: 0` on non-LLM firewall/routing steps instead of hardcoded `12`/`14`/`45`.
- **W2-01**: When switching `viewMode` away from `"chat"` (`skills`, `schedule`, `connectors`, `analytics`), `AIChatShell` shall clear `activeArtifact` so right-panel studio previews do not remain open behind other views.
- **W2-02**: `CopilotMemorySettingsSheet` shall submit English `userFactCategoryEnum` keys (`preference`, `business`, `travel`, `career`, `personal`) with Portuguese display labels.
- **W2-03**: `builder-copilot-bridge.ts` shall not inject hardcoded `reservas@waesy.com.br` / `"WAESY VIAGENS"` / `"SAO MIGUEL"` Pix credentials.
- **W2-04**: `canva-post-templates.ts` shall not contain tenant brand leaks (`"Excelência Tour"`, `"#excelenciatour"`) or fake claims (`"avaliação máxima"`).
- **W2-05**: `mcp-tools-db.server.ts` shall return `null` instead of `5.0` when `google_rating` is absent.
- **W2-06**: `WaesyCopilotDrawer` shall display `"Assessor de Negócios"` inside `/workspace*` routes.
- **W3-01**: `ai-pool.ts` (`executeAiChat`, `executeAiCrawl`, `executeAiBrowse`) shall require authentication and call `assertStoreAccess` when `storeId` is provided, fixing the `ownerId`/`storeId` argument order.
- **W3-02**: `callAiCoreGateway` shall require an authenticated identity.
- **W3-03**: `createAiScheduledTask` shall call `assertStoreAccess` when `workspaceId` is supplied.
- **W3-04**: `ai-conversations.functions.ts` shall propagate `requireTokensOrTollbooth` quota/402 denials instead of silently falling back to the platform pool.
