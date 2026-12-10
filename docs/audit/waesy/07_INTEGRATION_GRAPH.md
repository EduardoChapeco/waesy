# 07 — Internal & External Integrations Graph (W00 / W07–W09)

> **Evidence Source:** `src/routes/api.*.ts` (42 HTTP handlers), `supabase/functions/`, `src/services/*.functions.ts`, `src/registries/mcp-tool-registry.ts` (90 tools), and `scripts/check-bff-table-contracts.mjs` on `HEAD 43b25e01`.

## 1. External Provider & Webhook Catalogue

| Integration | Entrypoint / Webhook / Cron | Auth / Anti-Spoofing Mechanism | Current W00 State | Known Gaps / Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase Auth & SSR Sessions** | `api.auth.callback.ts`, `api.auth.confirm.ts`, `api.auth.*.callback.ts` | SSR `@supabase/ssr` cookies, guest cart merge, PKCE/OTP exchange | `IMPLEMENTED_UNVERIFIED` | Verified in unit suites & HTTP smoke (`/entrar`, `/workspace -> 307`); full OAuth & magic link browser test pending (`W10`). |
| **WhatsApp Providers (Evolution & WaSender)** | `api.webhooks.whatsapp.ts`, `api.webhooks.whatsapp.evolution.$instance.ts`, `api.webhooks.whatsapp.wasender.$instance.ts`, `api.internal.whatsapp-outbox-worker.ts`, `api.cron.whatsapp-sync.ts` | Fail-closed secret/signature check (`whatsapp-provider-webhook.server.ts`), JID normalization, debounce buffers | `IMPLEMENTED_UNVERIFIED` | Hardened in Ondas 1–7 (`whatsapp-wave0-baseline-regression.test.ts` + `whatsapp-fase2-homologation.test.ts` PASS); live Evolution/WaSender gateway unexercised locally (`BLOCKED` external sandbox). |
| **Payment Gateways & PIX (Pagar.me / MercadoPago)** | `api.webhooks.payments.ts`, `api.webhooks.pix.ts`, `payment-gateway.server.ts` | Signature/webhook HMAC verification + `financial_immutable_ledger` deny-client DML | `IMPLEMENTED_UNVERIFIED` | Idempotency and ledger deny verified by code & Vitest (`adversarial-p0-runtime-proof.test.ts`); live gateway webhooks not fired in test. |
| **InfoTravel / GDS / Corporate Travel** | `supabase/functions/infotravel-connector/`, `api.v1.ingest.infotravel-quotes.ts`, `api.v1.ingest.infotravel-reservations.ts`, `corporate-travel.functions.ts` | `authenticateIngest` Bearer SHA-256 token hash deriving `storeId` from DB + tenant isolation (`requestCompanyAgencyLink`) | `PARTIAL` | Edge function deployed (`714/714`); verify `REG-07` (`TaxShield`), `REG-10..13` (bus seat map, allotments, corporate) completeness in `W06`. |
| **AI Providers & Autonomous Copilot (OpenRouter / Groq / Gemini)** | `api.ai.stream.ts`, `api.ai.jobs.process.ts`, `api.ai.transcribe.ts`, `api.cron.ai-*.ts`, `ai-core-gateway.functions.ts`, `ai-conversations.functions.ts` | `requireTokensOrTollbooth`, rate limiter, `inspectPromptSecurity`, SSRF guards | `PARTIAL` | `openrouter.ts` (3 callers) & `ai-conversations.functions.ts` (`resolveAiPipelineSteps`, 10 callers) still flagged `@deprecated` (`C26`). Verify RAG tenant scoping & error propagation in `W09`. |
| **WebMCP & OpenAPI Discovery** | `api.webmcp[.]json.ts`, `api.openapi[.]json.ts`, `api.mcp.v1.tools.call.ts`, `api.v1.public.discovery.ts` | `MCP_TOOLS_MANIFEST` parity (`C41 = 0`), access tier & OAuth scope validation + `assertStoreAccess` TOCTOU lock | `VERIFIED_COMPLETE` | All `5` MCP/RAG isolation suites (`32/32` tests) & `w07-w09` store scoping tests PASS. |
| **Marketplaces, Meta Ads, Shipments, Email Inbound** | `api.webhooks.{marketplaces,meta-ads,shipment,email-inbound,instagram}.ts`, `api.cron.{meta-ads-sync,email-automations,mining-worker}.ts` | Webhook route verification, HMAC/token checks, cron bearer guards | `IMPLEMENTED_UNVERIFIED` | `meta-ads-dual-plane-e2e.test.ts` & `marketplace-e2e-compliance.test.ts` PASS; all `7` cron handlers token-verified in `w01-w02` test suite. |
| **Maps, Geocoding, CEP, CNPJ** | `MapLibreCanvas`, Nominatim, BrasilAPI/ViaCEP (`public-apis.functions.ts`) | SSRF URL allowlists, explicit coords with OSM lookup | `PARTIAL` | `maplibre-canvas` SSR shim removed cleanly for hydration parity (`W10` visual browser verification needed). |
| **Web Push Notifications** | `notifications-push.functions.ts`, `lead-push-notification-prompt.tsx` | Fixed `assertStoreAccess(identity, STAFF_ROLES, data.storeId)` & removed fake `mock-p256dh-key-waesy-*`; real `PushManager` + VAPID subscription only | `VERIFIED_COMPLETE` | Cross-tenant IDOR & missing-VAPID failure verified in Vitest (`w01-w02` & `w07-w09` PASS). |

## 2. Internal Cross-Module Synchronization Bridges

1. **CMS Bilateral Bridge (`admin-master` / `workspace` <-> `_store.*`):**
   - Fixed in W07: `upsertSurfaceSection`, `openOrCreatePageExperienceDocument`, `deleteSurfaceSection`, and `reorderSurfaceSections` now call `microCache.invalidatePrefix("surface_cms:")` immediately (`w07-w09` cache-busting test PASS).
2. **Classifieds <-> Workspace Product Bridge (`promoting`, `ad-engine` <-> `SpecializedClassifiedEditor`):**
   - `ListingFiscalSection` (Reforma Tributária 2026) verified integrated inside `SpecializedClassifiedEditor` (`orphan-rescue-e2e-waves.test.tsx`); remaining dormant `ad-engine` shell awaits `DEC-Q03` decision.
3. **Leads CRM <-> Tourism Proposal <-> Trip <-> Departures Kanban <-> Financial Ledger <-> Voucher/Contract:**
   - Verified in Vitest (`travel-pipeline-e2e`, `tourism-e2e-sync-closure`, `travel-signer-integrity`, `w05-w06-recovered-tools-closure` PASS).
4. **Orders <-> Stock Ledger (`stock_movements`) <-> Delivery Dispatch (`classified_delivery_dispatches`) <-> Customer Debt Ledger:**
   - Dispatch/tracking IDORs closed (`W02`), `payCustomerDebt` free self-unlock fraud closed (requires verified settled `payments` transaction or platform admin, verified in `w07-w09` PASS).
