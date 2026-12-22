# AUDIT — Waesy Travel Commerce AI (Fase 0 + Correções Reversíveis)

- **Data:** 2026-12-21
- **Branch:** `feat/tourism-viagens-dossier-refactor-dec683`
- **HEAD SHA:** `202abcb761bd9644bb4364ea3db2148bd5445f96`
- **Worktree:** Suja (`304` arquivos de frentes paralelas preservados; zero `git reset` ou deploy cego)
- **Política Absoluta do Piloto:** Somente leitura autorizada + registro interno no Waesy. **`DENY` absoluto:** `createCheckrate`, `sendRdConversion`, `booking`, `payment`, `emission`, envio de PII do cliente para portal terceiro.

## 1. Bugs Reais Comprovados & Corrigidos Neste Lote

| # | Arquivo:Linha | Evidência Antes | Correção Aplicada | Status |
|---|---|---|---|---|
| 1 | `src/services/travel-quote-session.service.ts:21, 102-111, 139` | `JSON.stringify` não canônico; campos ausentes viravam `0` e moeda default `"BRL"`; `finalize` só aceitava `completed`/`failed` | Adicionado `canonicalizeJsonForHash`; nulos preservados (`null` vs `0`); erro explícito sem moeda; `finalize` aceita `completed \| partial \| empty \| failed \| cancelled \| superseded` | `CORRIGIDO` (testado) |
| 2 | `src/services/travel-supply-orchestrator.service.ts:781-822` | `revalidateOfferPricing` comparava `currentNetCents` contra `snapshot.total_amount_cents` (selling) e tolerava aumento `<= 5%` silenciosamente | Compara `selling` vs `selling` ou `net` vs `net`, reporta `comparisonBasis`, exige `requiresReapproval` em qualquer alteração/expiração/base não verificável | `CORRIGIDO` |
| 3 | `src/services/hotel-canonical-resolver.server.ts:38-80, 410` | `mirrorExternalImageToStorage` lia `arrayBuffer()` inteiro sem streaming cap, aceitava HTTP/redirect/SVG, nome aleatório sem dedup; upsert setava `verified_by_master: true` | Bloqueio HTTPS/SSRF/redirect/SVG, leitura incremental com teto 8 MB, nome por SHA-256 (dedup), `verified_by_master: false` por padrão | `CORRIGIDO` (testado) |
| 4 | `src/services/infotera-b2c-adapter.server.ts` | `fetchInfoteraAvailabilityPage` usava `response.text()` (buffering completo) | Adicionado `streamInfoteraAvailabilityOffers` com `ReadableStream` + `TextDecoder({ stream: true })`, UTF-8 multi-byte partido, buffer limitado e prova temporal `batches[0].atMs < secondChunkEmittedAt` | `CORRIGIDO` (testado) |
| 5 | `src/services/travel-auto-quote-whatsapp.server.ts:137-149, 183, 239-245` | Proposta auto-gerada salva como `status: "sent"` antes do envio; `offers[0]` cego; `idempotency_key` fixa por `leadId` | Seleciona menor preço positivo (`pricedOffers`), salva `status: "draft"` e versiona `idempotency_key` com `requestRevision` | `CORRIGIDO` (testado) |

## 2. Matriz de Rastreabilidade R01–R23

| ID | Requisito | Estado Real | Evidência / Arquivo Principal |
|---|---|---|---|
| R01 | Consulta server-side (front nunca chama operadora) | `IMPLEMENTADO (LOCAL)` | `travelmenu-live-quote.functions.ts`, `infotera-b2c-adapter.server.ts` |
| R02 | Conexão demo/autorizada + troca para vínculo próprio | `IMPLEMENTADO (LOCAL)` | `stores.settings.travelmenu_b2c` (`saveTravelMenuB2cConfigFn`), default `enabled: false` |
| R03 | Ingestão HAR / contrato validado offline | `IMPLEMENTADO (LOCAL)` | `parseInfoteraTrpcJsonlStream`, `normalizeInfoteraAvailabilityPayloads` (bodies ausentes no HAR explicitados) |
| R04 | Streaming real do fornecedor | `IMPLEMENTADO (MOCK PROVADO)` | `streamInfoteraAvailabilityOffers` (testado com `ReadableStream` + delay + UTF-8 partido) |
| R05 | Streaming real até UI/admin/Copilot | `IMPLEMENTADO (LOCAL)` | `travel-quote-stream.server.ts` (SSE W3C + `Last-Event-ID` + sanitização net/comissão); wiring UI completo pendente em staging |
| R06 | Cotação durável e retomável | `PARCIAL` | `travel-quote-session.service.ts` corrigido (`partial`/`empty`/canonical hash/null vs zero); worker de fila/lease dedicado pendente |
| R07 | BFF seguro, escopos, cache, SSRF | `IMPLEMENTADO (LOCAL)` | `requireStaff()`, `assertSafeInfoteraBaseUrl`, `redirect: "manual"`, cache TTL curto |
| R08 | Produtos pacote/hotel/aéreo/transfer/opcionais | `IMPLEMENTADO (CONTRATO)` | `infotera-b2c-adapter.server.ts` + `normalizeInfoteraStandaloneServicesBatch` (8 procedures) |
| R09 | Preços/datas/tarifas reais (centavos, date-only) | `CORRIGIDO (LOCAL)` | `formatDate`, `allocateTotalCentsAcrossAdults`, `splitAmountIntoInstallments` (R21), `revalidateOfferPricing` |
| R10 | Catálogo reutilizável de hotéis/destinos/quartos | `IMPLEMENTADO (LOCAL)` | `global_hotels`, `hotel_aliases`, `global-catalog-dedup.ts`, `global-catalog-lookup.server.ts` |
| R11 | Catálogo passeios/ingressos/transfer/serviços | `IMPLEMENTADO (LOCAL)` | Migration `20270927000000_global_travel_catalog_url_media.sql` (**não aplicada remotamente**) |
| R12 | Imagens URL-first com dedup e segurança | `CORRIGIDO (LOCAL)` | `canonicalizeExternalImageUrl`, `deduplicateImageUrls`, `mirrorExternalImageToStorage` endurecido |
| R13 | Mineração automática sustentável | `PARCIAL` | `global-catalog-miner.server.ts` + `GlobalCatalogMinerPanel.tsx` (dry-run, diff mínimo, `binaryDownloads: 0`); scheduler remoto depende de autorização/feed |
| R14 | Canal WhatsApp IA self-service + humano | `PARCIAL` | `whatsapp-concierge-bridge.server.ts` + `whatsapp-enterprise-ai-engine.server.ts` (wiring sob flag no webhook pendente) |
| R15 | IA entende origem/destino/data/pax/quartos | `IMPLEMENTADO (LOCAL)` | `evaluateConciergeTurn` reusando `parseTravelIntentDeterministically` |
| R16 | Correções, retomadas, múltiplas intenções, referências | `IMPLEMENTADO (LOCAL)` | Acúmulo de slots, `modify_package` e `offer-reference-binding.ts` (ordinal/opaque ID, `isStale`, `isExpired`, `ambiguous`) |
| R17 | IA usa ferramentas e busca progressiva | `PARCIAL` | `toolSearchLiveGdsTravelQuote` existente; conectar ao `streamInfoteraAvailabilityOffers` pendente |
| R18 | Resposta natural e templates/carrossel | `IMPLEMENTADO (LOCAL)` | `buildWhatsAppQuoteCarousel` (URLs HTTPS, link `/proposta/:token`) |
| R19 | Página self-service Waesy | `PARCIAL` | `unified-proposal-workspace.tsx` + `ProposalWebShowcase` corrigidos (datas, `pets_count`, `draft`, sem pagamento inventado) |
| R20 | Pedido de reserva somente interno | `IMPLEMENTADO (TRAVADO)` | `externalBookingAllowed: false`, `createInfotravelQuoteAllowed: false`, `targetSystem: "waesy_crm_proposal"` |
| R21 | Segurança de canal, handoff e opt-out | `IMPLEMENTADO (PARCIAL)` | `toolHandoffToHuman` + opt-out existentes; `idempotency_key` por revisão pendente |
| R22 | Observabilidade, métricas e eval | `PARCIAL` | `global_catalog_sync_runs` + 68+ testes unitários/mock; painel `t0..t8` staging pendente |
| R23 | Plano por fases sem duplicação | `IMPLEMENTADO` | Specs `SPEC-INFOTERA-WHATSAPP-CONCIERGE.md` + este ledger |

## 3. Matriz de Testes de Aceitação T01–T23 (Honestidade: Mock vs Live)

| ID | Resultado Atual | Tipo de Evidência |
|---|---|---|
| T01 | `PASS` | Auditoria real do HEAD `202abcb761` + código lido linha a linha |
| T02 | `PASS (MOCK)` / `BLOCKED_PROVIDER_AUTH (LIVE)` | `travelmenu-live-quote.test.ts` (`enabled: false`, SSRF, troca de config) |
| T03 | `PASS (UNIT/STREAM)` | `infotera-and-whatsapp-concierge-23.test.ts` + `travel-commerce-ai-audit-fixes.test.ts` |
| T04 | `PASS (MOCK STREAM t0..t6)` / `PENDENTE (STAGING SSE)` | `streamInfoteraAvailabilityOffers` (`batches[0].atMs < secondChunkEmittedAt`) |
| T05 | `PARTIAL (MOCK)` | `finalizeCanonicalQuoteSession` suporta `partial`/`empty`/`failed` |
| T06 | `PARTIAL` | Canonical hash + null vs zero prontos; crash/lease reaper em Postgres real pendente |
| T07 | `PARTIAL (MOCK)` | Cache curto TTL provado; rate limit distribuído em staging pendente |
| T08 | `PASS (UNIT)` | Composição sem dupla soma + extras separados |
| T09 | `PASS (UNIT)` | `hotel_only`, `flight_only`, add-ons de traslado/passeio |
| T10 | `PASS (UNIT)` | Centavos exatos (R21), date-only sem shift, `revalidateOfferPricing` net vs net |
| T11 | `PASS (UNIT/MOCK DB)` | `giata_code`, alias, geo <=150m + Jaccard, no-op diff, `verified_by_master: false` |
| T12 | `PASS (UNIT/MOCK DB)` | 8 procedures de serviços avulsos deduplicadas |
| T13 | `PASS (UNIT)` | Bloqueio HTTP/data/JS/blob/SVG/redirect, dedup query volátil, `binaryDownloads: 0` |
| T14 | `PARTIAL (MOCK)` | `dryRun`, 3 passadas idempotentes, audit log; scheduler/feed real `BLOCKED_PROVIDER_AUTH` |
| T15 | `PARTIAL` | `whatsapp-enterprise-ai-engine.server.ts` existente; teste sandbox Meta pendente |
| T16 | `PASS (UNIT)` | Slot-filling multi-turno e perguntas mínimas |
| T17 | `PARTIAL (UNIT)` | `modify_package` testado; supersede concorrente em DB real pendente |
| T18 | `PASS (UNIT)` | `buildWhatsAppQuoteCarousel` customer-safe |
| T19 | `PARTIAL (UNIT/STATIC)` | Fixes do Preview/Studio; E2E mobile pós-deploy pendente |
| T20 | `PASS (MOCK)` | `whatsapp-concierge-bridge-and-panel.test.ts` (zero chamada InfoTravel) |
| T21 | `PASS (MOCK)` | Handoff humano imediato / 2 falhas consecutivas |
| T22 | `PASS (UNIT)` / `PENDENTE (RLS REMOTO)` | SSRF, RBAC Master, `clearIdentityCache`, zero segredos |
| T23 | `BLOCKED_PROVIDER_AUTH` / `PENDENTE STAGING` | Requer sandbox oficial autorizado + migration aplicada + deploy limpo |
