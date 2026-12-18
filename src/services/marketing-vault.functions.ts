import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, resolveTenantStoreId } from "@/lib/server-access";
import { encryptSecret } from "@/lib/crypto-vault.server";
import { invalidateMicroCachePrefix } from "@/lib/cache/micro-cache";
import {
  buildGoogleAdsHeaders,
  buildPublicMarketingVaultSummary,
  dispatchGoogleDataManagerConversion,
  GOOGLE_ADS_API_VERSION,
  META_GRAPH_API_VERSION,
  resolveMarketingCredentials,
  subscribeMetaPageLeadgenWebhook,
  type PublicMarketingVaultSummaryDTO,
} from "@/services/marketing-credentials.server";

export type { PublicMarketingVaultSummaryDTO };

export const getStoreMarketingVaultSummary = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<PublicMarketingVaultSummaryDTO> => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Identificador da loja não fornecido.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const supabase = getServerClient();
    const resolved = await resolveMarketingCredentials(supabase, storeId);

    let webhookSubscribedAt: string | null = null;
    try {
      const { data: acc } = await (supabase.from("store_ad_accounts") as any)
        .select("webhook_subscribed_at, metadata")
        .eq("store_id", storeId)
        .eq("platform", "meta_ads")
        .maybeSingle();
      webhookSubscribedAt =
        acc?.webhook_subscribed_at ||
        ((acc?.metadata as Record<string, any>)?.webhook_subscribed_at ?? null);
    } catch (err) { console.warn("[marketing-vault.functions] non-blocking operation failed:", err); }

    return buildPublicMarketingVaultSummary(storeId, resolved, webhookSubscribedAt);
  });

export const saveStoreMarketingVaultCredentials = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      // Meta BYOK & Pixel/CAPI/Lead Ads
      metaAppId: z.string().optional().nullable(),
      metaAppSecret: z.string().optional().nullable(),
      metaWebhookVerifyToken: z.string().optional().nullable(),
      metaSystemUserToken: z.string().optional().nullable(),
      metaAdAccountId: z.string().optional().nullable(),
      metaPageId: z.string().optional().nullable(),
      metaPageAccessToken: z.string().optional().nullable(),
      metaPixelId: z.string().optional().nullable(),
      metaCapiToken: z.string().optional().nullable(),
      metaTestEventCode: z.string().optional().nullable(),
      metaCatalogId: z.string().optional().nullable(),
      metaDomainVerification: z.string().optional().nullable(),
      // Google BYOK & Ads / Data Manager / GA4 / GTM
      googleClientId: z.string().optional().nullable(),
      googleClientSecret: z.string().optional().nullable(),
      googleDeveloperToken: z.string().optional().nullable(),
      googleLoginCustomerId: z.string().optional().nullable(),
      googleCustomerId: z.string().optional().nullable(),
      googleConversionId: z.string().optional().nullable(),
      googleConversionLabel: z.string().optional().nullable(),
      googleConversionActionId: z.string().optional().nullable(),
      ga4MeasurementId: z.string().optional().nullable(),
      ga4ApiSecret: z.string().optional().nullable(),
      gtmId: z.string().optional().nullable(),
      googleMerchantId: z.string().optional().nullable(),
      googleSiteVerification: z.string().optional().nullable(),
      autoSubscribeMetaWebhook: z.boolean().optional().default(true),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const supabase = getServerClient();
    const current = await resolveMarketingCredentials(supabase, storeId);
    const nowIso = new Date().toISOString();

    const cleanVal = (next: string | null | undefined, fallback: string): string => {
      if (next === undefined || next === null) return fallback;
      const trimmed = next.trim();
      if (!trimmed || trimmed.includes("••")) return fallback;
      return trimmed;
    };

    // 1. Meta Ads / Lead Ads BYOK em integration_credentials (provider = meta_ads)
    const nextMetaAppId = data.metaAppId !== undefined ? (data.metaAppId?.trim() || "") : current.meta.appId;
    const nextMetaAdAccount = data.metaAdAccountId !== undefined ? (data.metaAdAccountId?.trim() || "") : current.meta.adAccountId;
    const nextMetaPageId = data.metaPageId !== undefined ? (data.metaPageId?.trim() || "") : current.meta.pageId;
    const nextMetaPixelId = data.metaPixelId !== undefined ? (data.metaPixelId?.trim() || "") : current.meta.pixelId;
    const nextMetaCatalogId = data.metaCatalogId !== undefined ? (data.metaCatalogId?.trim() || "") : current.meta.catalogId;

    const nextMetaAppSecret = cleanVal(data.metaAppSecret, current.meta.source === "store_byok" ? current.meta.appSecret : "");
    const nextMetaVerifyToken = cleanVal(data.metaWebhookVerifyToken, current.meta.source === "store_byok" ? current.meta.webhookVerifyToken : "");
    const nextMetaSysToken = cleanVal(data.metaSystemUserToken, current.meta.systemUserAccessToken);
    const nextMetaPageToken = cleanVal(data.metaPageAccessToken, current.meta.pageAccessToken);
    const nextMetaCapiToken = cleanVal(data.metaCapiToken, current.meta.capiAccessToken);
    const nextMetaTestCode = data.metaTestEventCode !== undefined ? (data.metaTestEventCode?.trim() || "") : current.meta.testEventCode;

    if (nextMetaAppId || nextMetaAdAccount || nextMetaPageId || nextMetaSysToken || nextMetaAppSecret || nextMetaPageToken) {
      const metaAdsPub: Record<string, string> = {
        ...(nextMetaAppId ? { app_id: nextMetaAppId } : {}),
        ...(nextMetaAdAccount ? { account_id: nextMetaAdAccount, ad_account_id: nextMetaAdAccount } : {}),
        ...(nextMetaPageId ? { page_id: nextMetaPageId } : {}),
        ...(nextMetaPixelId ? { pixel_id: nextMetaPixelId } : {}),
        ...(nextMetaCatalogId ? { catalog_id: nextMetaCatalogId } : {}),
      };
      const metaAdsSec: Record<string, string> = {
        ...(nextMetaAppSecret ? { app_secret: nextMetaAppSecret } : {}),
        ...(nextMetaVerifyToken ? { webhook_verify_token: nextMetaVerifyToken } : {}),
        ...(nextMetaSysToken ? { system_user_access_token: nextMetaSysToken, access_token: nextMetaSysToken } : {}),
        ...(nextMetaPageToken ? { page_access_token: nextMetaPageToken } : {}),
        ...(nextMetaCapiToken ? { capi_access_token: nextMetaCapiToken } : {}),
      };
      await supabase.from("integration_credentials").upsert(
        {
          store_id: storeId,
          provider: "meta_ads",
          token_payload: metaAdsPub,
          public_metadata: metaAdsPub,
          secret_payload_encrypted: Object.keys(metaAdsSec).length > 0 ? encryptSecret(JSON.stringify(metaAdsSec)) : null,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      );
    }

    // Sincroniza tambem em integration_credentials (meta_pixel)
    if (nextMetaPixelId || nextMetaCapiToken || nextMetaTestCode) {
      const metaPxPub: Record<string, string> = {
        ...(nextMetaPixelId ? { pixel_id: nextMetaPixelId } : {}),
        ...(nextMetaPageId ? { page_id: nextMetaPageId } : {}),
      };
      const metaPxSec: Record<string, string> = {
        ...(nextMetaCapiToken ? { access_token: nextMetaCapiToken } : {}),
        ...(nextMetaTestCode ? { test_event_code: nextMetaTestCode } : {}),
        ...(nextMetaPageToken ? { page_access_token: nextMetaPageToken } : {}),
      };
      await supabase.from("integration_credentials").upsert(
        {
          store_id: storeId,
          provider: "meta_pixel",
          token_payload: metaPxPub,
          public_metadata: metaPxPub,
          secret_payload_encrypted: Object.keys(metaPxSec).length > 0 ? encryptSecret(JSON.stringify(metaPxSec)) : null,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      );
    }

    // Sincroniza store_ad_accounts (meta_ads) quando houver System User Token / Ad Account
    let webhookSubscriptionResult: { subscribed: boolean; error?: string } | null = null;
    if (nextMetaAdAccount && (nextMetaSysToken || current.meta.oauthAccessToken)) {
      const effectiveTok = nextMetaSysToken || current.meta.oauthAccessToken;
      let webhookSubAt: string | null = null;
      if (data.autoSubscribeMetaWebhook && nextMetaPageId && (nextMetaPageToken || effectiveTok)) {
        webhookSubscriptionResult = await subscribeMetaPageLeadgenWebhook({
          pageId: nextMetaPageId,
          pageAccessToken: nextMetaPageToken || effectiveTok,
        });
        if (webhookSubscriptionResult.subscribed) {
          webhookSubAt = nowIso;
        }
      }

      const { data: existingMetaAcc } = await supabase
        .from("store_ad_accounts")
        .select("id, metadata")
        .eq("store_id", storeId)
        .eq("platform", "meta_ads")
        .maybeSingle();

      const accMeta = {
        ...(((existingMetaAcc?.metadata as Record<string, any>) || {})),
        ...(nextMetaPageId ? { primary_page_id: nextMetaPageId } : {}),
        ...(nextMetaPageToken ? { page_access_token_encrypted: encryptSecret(nextMetaPageToken) } : {}),
        ...(webhookSubAt ? { webhook_subscribed_at: webhookSubAt } : {}),
      };

      const metaAccRow: Record<string, any> = {
        store_id: storeId,
        platform: "meta_ads",
        account_id: nextMetaAdAccount.startsWith("act_") ? nextMetaAdAccount : `act_${nextMetaAdAccount.replace(/^act_/, "")}`,
        account_name: "Meta Business Account",
        oauth_access_token: encryptSecret(effectiveTok),
        pixel_id: nextMetaPixelId || null,
        status: "connected",
        last_api_sync_at: nowIso,
        metadata: accMeta,
        updated_at: nowIso,
        ...(nextMetaPageId ? { page_id: nextMetaPageId } : {}),
        ...(nextMetaPageToken ? { page_access_token_encrypted: encryptSecret(nextMetaPageToken) } : {}),
        ...(webhookSubAt ? { webhook_subscribed_at: webhookSubAt } : {}),
      };

      if (existingMetaAcc?.id) {
        const upd = await (supabase.from("store_ad_accounts") as any).update(metaAccRow).eq("id", existingMetaAcc.id);
        if (upd?.error && /column|schema/i.test(upd.error.message || "")) {
          delete metaAccRow.page_id;
          delete metaAccRow.page_access_token_encrypted;
          delete metaAccRow.webhook_subscribed_at;
          await supabase.from("store_ad_accounts").update(metaAccRow).eq("id", existingMetaAcc.id);
        }
      } else {
        const ins = await (supabase.from("store_ad_accounts") as any).insert(metaAccRow);
        if (ins?.error && /column|schema/i.test(ins.error.message || "")) {
          delete metaAccRow.page_id;
          delete metaAccRow.page_access_token_encrypted;
          delete metaAccRow.webhook_subscribed_at;
          await supabase.from("store_ad_accounts").insert(metaAccRow);
        }
      }
    }

    // 2. Google Ads / Data Manager / GA4 BYOK
    const nextGoogleClientId = data.googleClientId !== undefined ? (data.googleClientId?.trim() || "") : current.google.clientId;
    const nextGoogleClientSecret = cleanVal(data.googleClientSecret, current.google.source === "store_byok" ? current.google.clientSecret : "");
    const nextGoogleDevToken = cleanVal(data.googleDeveloperToken, current.google.source === "store_byok" ? current.google.developerToken : "");
    const nextGoogleMcc = data.googleLoginCustomerId !== undefined ? (data.googleLoginCustomerId?.trim() || "") : current.google.loginCustomerId;
    const nextGoogleCustId = data.googleCustomerId !== undefined ? (data.googleCustomerId?.trim() || "") : current.google.customerId;
    const nextGoogleConvId = data.googleConversionId !== undefined ? (data.googleConversionId?.trim() || "") : current.google.conversionId;
    const nextGoogleConvLabel = data.googleConversionLabel !== undefined ? (data.googleConversionLabel?.trim() || "") : current.google.conversionLabel;
    const nextGoogleConvAction = data.googleConversionActionId !== undefined ? (data.googleConversionActionId?.trim() || "") : current.google.conversionActionId;
    const nextGa4Id = data.ga4MeasurementId !== undefined ? (data.ga4MeasurementId?.trim() || "") : current.google.ga4MeasurementId;
    const nextGa4Secret = cleanVal(data.ga4ApiSecret, current.google.ga4ApiSecret);
    const nextGtmId = data.gtmId !== undefined ? (data.gtmId?.trim() || "") : current.google.gtmId;
    const nextSiteVerification = data.googleSiteVerification !== undefined ? (data.googleSiteVerification?.trim() || "") : current.google.siteVerification;
    const nextDomainVerification = data.metaDomainVerification !== undefined ? (data.metaDomainVerification?.trim() || "") : current.meta.domainVerification;

    if (nextGoogleClientId || nextGoogleCustId || nextGoogleConvId || nextGoogleClientSecret || nextGoogleDevToken || nextGoogleMcc) {
      const gPub: Record<string, string> = {
        ...(nextGoogleClientId ? { client_id: nextGoogleClientId } : {}),
        ...(nextGoogleCustId ? { customer_id: nextGoogleCustId } : {}),
        ...(nextGoogleMcc ? { login_customer_id: nextGoogleMcc } : {}),
        ...(nextGoogleConvId ? { conversion_id: nextGoogleConvId } : {}),
        ...(nextGoogleConvLabel ? { conversion_label: nextGoogleConvLabel } : {}),
        ...(nextGoogleConvAction ? { conversion_action_id: nextGoogleConvAction } : {}),
      };
      const gSec: Record<string, string> = {
        ...(nextGoogleClientSecret ? { client_secret: nextGoogleClientSecret } : {}),
        ...(nextGoogleDevToken ? { developer_token: nextGoogleDevToken } : {}),
      };
      await supabase.from("integration_credentials").upsert(
        {
          store_id: storeId,
          provider: "google_ads",
          token_payload: gPub,
          public_metadata: gPub,
          secret_payload_encrypted: Object.keys(gSec).length > 0 ? encryptSecret(JSON.stringify(gSec)) : null,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      );

      // Atualiza login_customer_id e conversion_action_id em store_ad_accounts se existir conta Google
      const { data: existingGoogleAcc } = await supabase
        .from("store_ad_accounts")
        .select("id, metadata")
        .eq("store_id", storeId)
        .eq("platform", "google_ads")
        .maybeSingle();

      if (existingGoogleAcc?.id) {
        const patchGoogle: Record<string, any> = {
          ...(nextGoogleCustId ? { account_id: nextGoogleCustId } : {}),
          ...(nextGoogleConvId ? { conversion_id: nextGoogleConvId } : {}),
          ...(nextGoogleMcc ? { login_customer_id: nextGoogleMcc } : {}),
          ...(nextGoogleConvAction ? { conversion_action_id: nextGoogleConvAction } : {}),
          metadata: {
            ...(((existingGoogleAcc.metadata as Record<string, any>) || {})),
            ...(nextGoogleMcc ? { login_customer_id: nextGoogleMcc } : {}),
            ...(nextGoogleConvAction ? { conversion_action_id: nextGoogleConvAction } : {}),
          },
          updated_at: nowIso,
        };
        const updG = await (supabase.from("store_ad_accounts") as any).update(patchGoogle).eq("id", existingGoogleAcc.id);
        if (updG?.error && /column|schema/i.test(updG.error.message || "")) {
          delete patchGoogle.login_customer_id;
          delete patchGoogle.conversion_action_id;
          await supabase.from("store_ad_accounts").update(patchGoogle).eq("id", existingGoogleAcc.id);
        }
      }
    }

    if (nextGa4Id || nextGa4Secret) {
      await supabase.from("integration_credentials").upsert(
        {
          store_id: storeId,
          provider: "google_analytics",
          token_payload: nextGa4Id ? { measurement_id: nextGa4Id } : {},
          public_metadata: nextGa4Id ? { measurement_id: nextGa4Id } : {},
          secret_payload_encrypted: nextGa4Secret ? encryptSecret(JSON.stringify({ api_secret: nextGa4Secret })) : null,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      );
    }

    if (data.googleMerchantId !== undefined && data.googleMerchantId?.trim()) {
      await supabase.from("integration_credentials").upsert(
        {
          store_id: storeId,
          provider: "google_merchant_center",
          token_payload: { merchant_id: data.googleMerchantId.trim() },
          public_metadata: { merchant_id: data.googleMerchantId.trim() },
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      );
    }

    // 3. Sincroniza identificadores publicos em store_pixel_configs + stores.settings
    const pixelPatch: Record<string, any> = {
      store_id: storeId,
      meta_pixel_id: nextMetaPixelId || null,
      google_ads_id: nextGoogleConvId || null,
      google_ads_conversion_label: nextGoogleConvLabel || null,
      google_ads_conversion_action_id: nextGoogleConvAction || null,
      google_login_customer_id: nextGoogleMcc || null,
      ga4_measurement_id: nextGa4Id || null,
      gtm_id: nextGtmId || null,
      google_site_verification: nextSiteVerification || null,
      meta_domain_verification: nextDomainVerification || null,
      updated_at: nowIso,
    };

    const upPx = await (supabase.from("store_pixel_configs") as any).upsert(pixelPatch, { onConflict: "store_id" });
    if (upPx?.error && /column|schema/i.test(upPx.error.message || "")) {
      delete pixelPatch.google_ads_conversion_action_id;
      delete pixelPatch.google_login_customer_id;
      delete pixelPatch.gtm_id;
      delete pixelPatch.google_site_verification;
      delete pixelPatch.meta_domain_verification;
      await supabase.from("store_pixel_configs").upsert(pixelPatch as any, { onConflict: "store_id" });
    }

    invalidateMicroCachePrefix("public_pixels:");
    invalidateMicroCachePrefix("pixels:public:");
    invalidateMicroCachePrefix("storefront:");

    const refreshed = await resolveMarketingCredentials(supabase, storeId);
    return {
      success: true,
      webhookSubscription: webhookSubscriptionResult,
      summary: buildPublicMarketingVaultSummary(storeId, refreshed, webhookSubscriptionResult?.subscribed ? nowIso : null),
    };
  });

export const testMarketingProviderConnection = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      provider: z.enum([
        "meta_graph",
        "meta_leadgen_webhook",
        "google_ads_api",
        "google_data_manager",
      ]),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error("Loja não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const supabase = getServerClient();
    const creds = await resolveMarketingCredentials(supabase, storeId);

    if (data.provider === "meta_graph") {
      if (!creds.meta.effectiveAccessToken) {
        return { ok: false, message: "Nenhum Access Token / System User Token da Meta configurado." };
      }
      const res = await fetch(
        `https://graph.facebook.com/${META_GRAPH_API_VERSION}/me/adaccounts?fields=id,name,account_status&limit=5&access_token=${encodeURIComponent(creds.meta.effectiveAccessToken)}`,
        { signal: AbortSignal.timeout(7000) },
      );
      const json = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        return { ok: false, message: json?.error?.message || `Meta Graph API respondeu HTTP ${res.status}.` };
      }
      const count = Array.isArray(json.data) ? json.data.length : 0;
      return { ok: true, message: `Conexão Meta Graph API ${META_GRAPH_API_VERSION} validada (${count} conta(s) acessível(is)).` };
    }

    if (data.provider === "meta_leadgen_webhook") {
      if (!creds.meta.pageId || !creds.meta.pageAccessToken) {
        return { ok: false, message: "Informe o Page ID e o Page Access Token (ou conecte via OAuth) antes de assinar o webhook Lead Ads." };
      }
      const sub = await subscribeMetaPageLeadgenWebhook({
        pageId: creds.meta.pageId,
        pageAccessToken: creds.meta.pageAccessToken,
      });
      if (sub.subscribed) {
        await (supabase.from("store_ad_accounts") as any)
          .update({ webhook_subscribed_at: new Date().toISOString() })
          .eq("store_id", storeId)
          .eq("platform", "meta_ads")
          .then(() => null, () => null);
        return { ok: true, message: `Página ${creds.meta.pageId} inscrita com sucesso no webhook leadgen da Meta!` };
      }
      return { ok: false, message: `Falha ao inscrever página no webhook leadgen: ${sub.error}` };
    }

    if (data.provider === "google_ads_api") {
      if (!creds.google.developerToken || (!creds.google.oauthAccessToken && !creds.google.oauthRefreshToken)) {
        return { ok: false, message: "Developer Token e OAuth Google Ads são obrigatórios para consultar a Google Ads API." };
      }
      const headers = buildGoogleAdsHeaders({
        accessToken: creds.google.oauthAccessToken,
        developerToken: creds.google.developerToken,
        loginCustomerId: creds.google.loginCustomerId,
      });
      const res = await fetch(
        `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
        { method: "GET", headers, signal: AbortSignal.timeout(7000) },
      );
      const json = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        return { ok: false, message: json?.error?.message || `Google Ads API ${GOOGLE_ADS_API_VERSION} respondeu HTTP ${res.status}.` };
      }
      const count = Array.isArray(json.resourceNames) ? json.resourceNames.length : 0;
      return { ok: true, message: `Google Ads API ${GOOGLE_ADS_API_VERSION} ativa (${count} conta(s) acessível(is)).` };
    }

    // google_data_manager (validateOnly: true)
    const dmRes = await dispatchGoogleDataManagerConversion({
      db: supabase,
      storeId,
      eventId: `diag_dm_${Date.now()}`,
      conversionValue: 1,
      currency: "BRL",
      email: identity.email || "diagnostico@waesy.com.br",
      consentGranted: true,
      validateOnly: true,
    });
    if (dmRes.sent) {
      return { ok: true, message: "Google Data Manager API v1 validada com sucesso (validateOnly=true)!" };
    }
    return {
      ok: false,
      message: `Google Data Manager API (${dmRes.status}): ${typeof dmRes.details === "string" ? dmRes.details : JSON.stringify(dmRes.details || {})}`,
    };
  });

export const getMarketingOutboxAndCadenceStats = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Identificador da loja não fornecido.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const [outboxRes, cadencesRes, dueFollowUpsRes] = await Promise.all([
      supabase
        .from("marketing_conversion_outbox")
        .select("id, event_name, target_channel, status, attempts, last_error, updated_at")
        .eq("store_id", storeId)
        .order("updated_at", { ascending: false })
        .limit(30),
      supabase
        .from("crm_cadence_enrollments")
        .select("id, trigger_type, status, current_step_index, total_steps, next_step_at, updated_at")
        .eq("store_id", storeId)
        .order("updated_at", { ascending: false })
        .limit(30),
      supabase
        .from("leads_crm")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .is("closed_at", null)
        .not("follow_up_at", "is", null)
        .lte("follow_up_at", new Date().toISOString()),
    ]);

    const outboxRows = Array.isArray(outboxRes.data) ? outboxRes.data : [];
    const cadenceRows = Array.isArray(cadencesRes.data) ? cadencesRes.data : [];

    return {
      outbox: {
        delivered: outboxRows.filter((r: any) => r.status === "delivered").length,
        pendingOrRetrying: outboxRows.filter((r: any) => r.status === "pending" || r.status === "failed").length,
        deadLetter: outboxRows.filter((r: any) => r.status === "dead_letter").length,
        recent: outboxRows.slice(0, 10),
      },
      cadences: {
        active: cadenceRows.filter((r: any) => r.status === "active").length,
        completed: cadenceRows.filter((r: any) => r.status === "completed").length,
        stoppedByReplyOrConversion: cadenceRows.filter((r: any) => String(r.status || "").startsWith("stopped_")).length,
      },
      dueFollowUpsCount: dueFollowUpsRes.count ?? 0,
    };
  });

export const runMarketingCadenceTickFn = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Identificador da loja não fornecido.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
    const { processDueCadencesAndFollowUpsAndOutbox } = await import("@/services/marketing-cadence.server");
    return await processDueCadencesAndFollowUpsAndOutbox(supabase, { storeId, batchLimit: 30 });
  });
