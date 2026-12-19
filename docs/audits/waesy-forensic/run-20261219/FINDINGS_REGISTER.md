# WAESY Forensic Audit — Registro Consolidado de Achados (Ondas 30–44)

Classificação honesta de todos os achados confirmados pelo Conselho Técnico Multidisciplinar (Conselhos A, B, C, D + Introspecção DB).

| ID | Conselho | Sev | Domínio / Arquivo | Resumo Técnico | Status |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `B-01` | B | **P0** | `src/services/orders.functions.ts` | `listOrdersFn`, `getOrderDetailFn`, `updateOrderStatusFn` omitiam `targetStoreId` no 3º arg de `assertStoreAccess` (IDOR cross-tenant leitura/mutação de pedidos) | **FIXED_IN_DEV** |
| `B-02` | B | **P0** | `src/services/fiscal-nfe.functions.ts` | 5 funções omitiam `targetStoreId` em `assertStoreAccess`; `getStoreNFeConfig` retornava `api_token` em texto puro; `generateAccountantShareLink` usava `Math.random()` | **FIXED_IN_DEV** |
| `B-03` | B | **P0** | `src/services/billing-ledger.functions.ts` | `recordMobilityBilateralPlatformFee` era `POST` sem autenticação inserindo lançamentos `SETTLED` no ledger | **FIXED_IN_DEV** |
| `B-04` | B | **P0** | `src/services/cms-collections.functions.ts` | `upsertCmsCollectionField`/`upsertCmsCollectionItem` não validavam ownership de `collection_id`; `getPublicCmsCollectionsForStore` não filtrava `store_id` em fields/items | **FIXED_IN_DEV** |
| `B-05` | B | **P0** | `src/services/lead-forms.functions.ts` | `upsertLeadForm` não checava `RETURNING id` ao atualizar `lead_forms` antes de apagar/inserir `lead_form_fields` por `form_id` | **FIXED_IN_DEV** |
| `B-06` | B | **P0** | `src/services/classifieds.functions.ts` | `linkClassifiedToStore` (e 2 outros trechos) tratavam `role === "admin"` de loja como admin global da plataforma | **FIXED_IN_DEV** |
| `B-07` | B | **P0** | `src/services/pixels.functions.ts` | `getStorePixelConfig` omitia `targetStoreId` em `assertStoreAccess` | **FIXED_IN_DEV** |
| `B-08` | B | **P0** | `src/services/service-packages.functions.ts` | `listPackageRecurrences` omitia `storeId` em `assertStoreAccess` | **FIXED_IN_DEV** |
| `B-09` | B | **P1** | `condicionais.functions.ts`, `intranet.functions.ts`, `store-flyers.functions.ts` | `assertStoreAccess` sem `targetStoreId` + 3 IDORs adicionais corrigidos em `intranet.functions.ts` (`listIntranetMessages`, `sendIntranetMessage`, `toggleIntranetMilestone`) | **FIXED_IN_DEV** |
| `B-10` | B | **P1** | `src/services/classifieds.functions.ts` | `expireAbandonedPromotionCheckouts` era `POST` sem autenticação expirando checkouts globais | **FIXED_IN_DEV** |
| `B-11` | B | **P1** | `src/services/classifieds.functions.ts` | `updateSubscriptionStatus` permitia ao assinante definir `status: "active"` sem pagamento | **FIXED_IN_DEV** |
| `C-01` | C | **P0** | `src/routes/api.webhooks.messenger.ts` | Cross-tenant webhook forgery (HMAC do `entries[0]` aceitava outros tenants no lote) + `cleanId` sem sanitização em `.or()` | **FIXED_IN_DEV** |
| `C-02` | C | **P0** | `src/services/instagram-webhook.server.ts` | Cross-tenant webhook forgery no Instagram Direct + `cleanId` sem sanitização em `.or()` | **FIXED_IN_DEV** |
| `C-03` | C | **P0** | `src/routes/api.webhooks.meta-ads.ts` | Assinatura BYOK de loja `S` permitia operar eventos de outra loja + `entryPageId` sem sanitização | **FIXED_IN_DEV** |
| `C-04` | C | **P0** | `src/routes/api.webhooks.whatsapp.ts` | Primeiro `app_secret` validava lote misto de múltiplos `phone_number_id` de tenants distintos | **FIXED_IN_DEV** |
| `C-05` | C | **P0** | `src/services/ai-agent-squad-orchestrator.functions.ts` | `executeSquad` aceitava chamadas anônimas sem `identity?.id` nem limite de prompt | **FIXED_IN_DEV** |
| `C-06` | C | **P1** | `src/services/multi-domain-payment-settlement.service.ts` | Domínio `receivables` liquidava sem checar `status === "paid"` nem `amountCents >= total_cents` | **FIXED_IN_DEV** |
| `C-08` | C | **P1** | `src/services/ai-pool.ts` | Sem teto de `messages`/`content`/`maxTokens`, `model` interpolado em URL Gemini sem regex e `executeAiCrawl`/`executeAiBrowse` sem guarda anti-SSRF | **FIXED_IN_DEV** |
| `C-10` | C | **P1** | `src/routes/api.webhooks.messenger.ts` | Fetch de anexos sem allowlist de domínio Meta nem `redirect: "manual"` (SSRF) | **FIXED_IN_DEV** |
| `C-11` | C | **P1** | `supabase/functions/_shared/infotravel.ts` | Ação `"authenticate"` exposta em `SUPPORTED_ACTIONS` retornando `accessToken` bruto | **FIXED_IN_DEV** |
| `D-02` | D | **P1** | `cms-collections.functions.ts` vs `cms-dataset.schema.ts` | Duplicação de `CmsFieldType` (`check:types-ssot` EXIT=1) | **FIXED_IN_DEV** |
| `D-03` | D | **P1** | `digital-pass.schema.ts` vs `finance.functions.ts` | Colisão de nome `FinancialSummaryDTO` (domínios distintos) | **FIXED_IN_DEV** |
| `D-04` | D | **P1** | `quick-commerce.schema.ts` vs `payment-policy.ts` | Colisão de nome `InstallmentOptionDTO` (domínios distintos) | **FIXED_IN_DEV** |
| `A-06` | A | **P1** | `trust-badges.tsx`, `size-guide-table.tsx` | Fallbacks sintéticos em runtime (`DEFAULT_FALLBACK_BADGES`, `DEFAULT_ROWS`) violando `AGENTS.md B.33` | **FIXED_IN_DEV** |
| `F-002/F-003` | DB | **P1** | `20270910000000_forensic_force_rls_and_invoker_views.sql` | `5` tabelas sem `FORCE RLS` + `2` views sem `security_invoker=true` | **MIGRATION_READY_LOCAL** (aguarda autorização para aplicar em produção) |
| `A-01` | A | **P0 (Arch)** | `AppDocumentRenderer.tsx` vs `AppSectionsRenderer.tsx` | Dois renderers concorrentes para Branded App (galeria usa `AppDocumentRenderer`, rotas `/app/$slug` e `/app/preview/$slug` usam `AppSectionsRenderer`) | **OPEN_BACKLOG** (refatoração estrutural de escopo ampliado) |
| `D-01` | D | **P0 (Func)** | `app-sections-renderer.tsx` (18 novos `section_type`s) | 18 tipos de seção das Ondas 2/7–14 sem branch dedicado em `AppSectionsRenderer` (caem no catch-all) | **OPEN_BACKLOG** (implementar views dedicadas + ampliar `check:app-drift`) |
| `D-05` | D | **P1 (Func)** | `entity_form_bindings` | Migration + Zod + testes existem, mas ainda sem BFF CRUD e painel UI | **OPEN_BACKLOG** |
| `A-02/A-03/A-04` | A | **P1 (Arch)** | `_store.contact` vs `contato`, `privacy` vs `privacidade`, `explorar` vs `explorer` | Rotas públicas duplicadas com renderers/dados divergentes | **OPEN_BACKLOG** |
| `A-05/A-07` | A | **P1 (Arch)** | `travel-calendar-export.ts` (DOM em `src/services/`), `dynamic-product-carousel.tsx` (no-op sem callback) | Fronteira SSR e feedback de CTA | **OPEN_BACKLOG** |
| `C-07/C-09` | C | **P1 (Sec)** | `ai-core-gateway.functions.ts`, `ai.functions.ts`, `ai-skills-router.functions.ts` | Rate limit / reserva fail-closed `$WZ` e tetos de prompt nos demais gateways IA | **OPEN_BACKLOG** |
| `C-12..C-16`, `B-12`, `A-08..A-10`, `D-06/D-07` | All | **P2** | Hardening incremental, timing-safe tokens, deduplicação de seções legadas e hidratação CMS em `BrandedAppRuntimeBundleDTO` | Melhorias estruturais P2 | **OPEN_BACKLOG** |
