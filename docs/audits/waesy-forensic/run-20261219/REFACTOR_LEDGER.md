# WAESY Forensic Audit — Refactor Ledger (Ondas 33–43)

Todas as alterações abaixo foram aplicadas cirurgicamente via `edit_file` (ou criação de arquivos novos de teste/migration/auditoria) exclusivamente em desenvolvimento local.

| Arquivo | Achados Cobertos | Mutação Cirúrgica Aplicada |
| :--- | :--- | :--- |
| `src/services/orders.functions.ts` | `B-01` | Passado `targetStoreId` como 3º argumento em `assertStoreAccess` nas 3 funções (`listOrdersFn`, `getOrderDetailFn`, `updateOrderStatusFn`). |
| `src/services/fiscal-nfe.functions.ts` | `B-02` | Passado `targetStoreId` em `assertStoreAccess` nas 5 funções; mascarado `api_token` em `getStoreNFeConfig`; substituído `Math.random()` por `crypto.getRandomValues` em `generateAccountantShareLink`. |
| `src/services/billing-ledger.functions.ts` | `B-03` | Adicionado `await requirePlatformAdmin()` em `recordMobilityBilateralPlatformFee`. |
| `src/services/cms-collections.functions.ts` | `B-04`, `D-02` | Validado ownership de `cms_collections.id` vs `authCtx.storeId` antes de `upsertCmsCollectionField` e `upsertCmsCollectionItem`; adicionado `.eq("store_id", targetStoreId)` em `getPublicCmsCollectionsForStore`; consolidado `CmsFieldType` via import/re-export de `cms-dataset.schema.ts`. |
| `src/services/lead-forms.functions.ts` | `B-05` | Adicionado `.select("id").maybeSingle()` + validação de linha atualizada em `upsertLeadForm` antes de sincronizar `lead_form_fields`. |
| `src/services/classifieds.functions.ts` | `B-06`, `B-10`, `B-11` | Substituído check manual de `identity.role` por `isPlatformAdminIdentity(identity)` em 3 pontos; adicionado `requirePlatformAdmin()` em `expireAbandonedPromotionCheckouts`; restringido `subscriber_profile_id` a `["canceled", "paused"]` em `updateSubscriptionStatus`. |
| `src/services/pixels.functions.ts` | `B-07` | Passado `targetStoreId` em `assertStoreAccess` de `getStorePixelConfig`. |
| `src/services/service-packages.functions.ts` | `B-08` | Passado `storeId` em `assertStoreAccess` de `listPackageRecurrences`. |
| `src/services/condicionais.functions.ts` | `B-09` | Passado `targetStoreId` em `assertStoreAccess` de `listStoreCondicionais`. |
| `src/services/intranet.functions.ts` | `B-09` (+3 bônus) | Passado `storeId` / `channel.store_id` / `activeStoreId` em `assertStoreAccess` e adicionado `.eq("store_id", activeStoreId)` em `toggleIntranetMilestone`. |
| `src/services/store-flyers.functions.ts` | `B-09` | Passado `targetStoreId` em `assertStoreAccess` de `listStoreFlyersAdmin`. |
| `src/services/ai-agent-squad-orchestrator.functions.ts` | `C-05` | Exigido `identity?.id` autenticado + `.max(8000)` em `prompt` + `z.record(z.unknown())` em `executeSquad`. |
| `src/routes/api.webhooks.messenger.ts` | `C-01`, `C-10` | Sanitizado `cleanId` antes de `.or()`; validada paridade de `appSecret` por `entry`; aplicada allowlist Meta (`*.fbcdn.net`, `*.fbsbx.com`) + `redirect: "manual"` no download de anexos. |
| `src/services/instagram-webhook.server.ts` | `C-02` | Sanitizado `cleanId` antes de `.or()`; validada paridade de `appSecret` por `entry`. |
| `src/routes/api.webhooks.meta-ads.ts` | `C-03` | Sanitizado `entryPageId` antes de `.or()`; rastreado `verifiedByokStoreId` e bloqueados eventos cross-tenant nos branches `leadgen` e `store_ad_campaigns`. |
| `src/routes/api.webhooks.whatsapp.ts` | `C-04` | Filtrado `storeByPhoneNumberId` apenas para credenciais cujo `app_secret` efetivo coincide com o `appSecret` verificado no HMAC. |
| `src/services/multi-domain-payment-settlement.service.ts` | `C-06` | Adicionada checagem de idempotência (`status === "paid"`), validação `amountCents >= expectedCents` e update condicional atômico `.neq("status", "paid").select("id").maybeSingle()`. |
| `src/services/ai-pool.ts` | `C-08` | Limitados `messages.max(40)`, `content.max(8000)`, `maxTokens.max(4096)`, regex allowlist em `model` e guarda anti-SSRF (HTTPS público) em `executeAiCrawl` e `executeAiBrowse`. |
| `supabase/functions/_shared/infotravel.ts` | `C-11` | Removida `"authenticate"` da allowlist pública `SUPPORTED_ACTIONS`. |
| `src/features/branded-app/model/digital-pass.schema.ts` | `D-03` | Renomeado `FinancialSummaryDTO(Schema)` → `AppPortalFinancialSummaryDTO(Schema)`. |
| `src/features/branded-app/model/quick-commerce.schema.ts` | `D-04` | Renomeado `InstallmentOptionDTO(Schema)` → `QuickCommerceInstallmentOptionDTO(Schema)`. |
| `src/components/commerce/dynamic-sections/trust-badges.tsx` | `A-06` | Removido fallback sintético `DEFAULT_FALLBACK_BADGES` em runtime (`rawList = []`). |
| `src/components/commerce/dynamic-sections/size-guide-table.tsx` | `A-06` | Removido fallback sintético `DEFAULT_ROWS` em runtime (`rows = []`, `return null` se vazio). |
| `supabase/migrations/20270910000000_forensic_force_rls_and_invoker_views.sql` | `F-002`, `F-003` | Nova migration forward-only local (`FORCE RLS` nas 5 tabelas + `security_invoker=true` nas 2 views). **Não aplicada em produção.** |
| `src/services/__tests__/forensic-security-regressions.test.ts` | Onda 43 | Nova suíte Vitest com 14 casos de regressão provando todas as correções P0/P1. |
