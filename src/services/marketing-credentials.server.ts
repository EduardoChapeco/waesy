import { createHash } from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto-vault.server";
import { isSyntheticPlaceholderEmail } from "@/lib/contact-sanitize";

export const META_GRAPH_API_VERSION = "v22.0";
export const GOOGLE_ADS_API_VERSION = "v26";
export const GOOGLE_DATA_MANAGER_INGEST_URL = "https://datamanager.googleapis.com/v1/events:ingest";

export interface ResolvedMetaCredentials {
  appId: string;
  appSecret: string;
  webhookVerifyToken: string;
  systemUserAccessToken: string;
  oauthAccessToken: string;
  effectiveAccessToken: string;
  adAccountId: string;
  pageId: string;
  pageAccessToken: string;
  pixelId: string;
  capiAccessToken: string;
  testEventCode: string;
  catalogId: string;
  domainVerification: string;
  source: "store_byok" | "platform_master" | "env" | "unconfigured";
}

export interface ResolvedGoogleCredentials {
  clientId: string;
  clientSecret: string;
  developerToken: string;
  loginCustomerId: string;
  customerId: string;
  oauthAccessToken: string;
  oauthRefreshToken: string;
  tokenExpiresAt: string | null;
  conversionId: string;
  conversionLabel: string;
  conversionActionId: string;
  ga4MeasurementId: string;
  ga4ApiSecret: string;
  gtmId: string;
  merchantCenterId: string;
  siteVerification: string;
  source: "store_byok" | "platform_master" | "env" | "unconfigured";
}

export interface UnifiedMarketingCredentials {
  storeId: string | null;
  rootStoreId: string | null;
  meta: ResolvedMetaCredentials;
  google: ResolvedGoogleCredentials;
}

export interface PublicMarketingVaultSummaryDTO {
  storeId: string;
  meta: {
    appId: string;
    appSecretConfigured: boolean;
    appSecretMasked: string;
    webhookVerifyTokenConfigured: boolean;
    systemUserTokenConfigured: boolean;
    systemUserTokenMasked: string;
    oauthConnected: boolean;
    adAccountId: string;
    pageId: string;
    pageAccessTokenConfigured: boolean;
    webhookSubscribedAt: string | null;
    pixelId: string;
    capiTokenConfigured: boolean;
    testEventCodeConfigured: boolean;
    catalogId: string;
    domainVerification: string;
    effectiveSource: string;
  };
  google: {
    clientId: string;
    clientSecretConfigured: boolean;
    clientSecretMasked: string;
    developerTokenConfigured: boolean;
    developerTokenMasked: string;
    loginCustomerId: string;
    customerId: string;
    oauthConnected: boolean;
    conversionId: string;
    conversionLabel: string;
    conversionActionId: string;
    ga4MeasurementId: string;
    ga4ApiSecretConfigured: boolean;
    gtmId: string;
    merchantCenterId: string;
    siteVerification: string;
    effectiveSource: string;
  };
}

function safeDecrypt(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  const val = raw.trim();
  if (val.includes("••")) return "";
  if (val.includes(":") || val.startsWith("enc:")) {
    try {
      return decryptSecret(val).trim();
    } catch {
      return "";
    }
  }
  return val;
}

function safeParseEncryptedJson(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== "string") return {};
  try {
    const dec = decryptSecret(raw);
    const parsed = JSON.parse(dec);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function firstNonEmpty(...values: Array<unknown>): string {
  for (const v of values) {
    if (typeof v === "string" && v.trim() && !v.includes("••")) {
      return v.trim();
    }
  }
  return "";
}

function cleanGoogleCustomerDigits(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "");
}

export function buildGoogleAdsHeaders(params: {
  accessToken: string;
  developerToken?: string | null;
  loginCustomerId?: string | null;
}): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
    "Content-Type": "application/json",
  };
  if (params.developerToken) {
    headers["developer-token"] = params.developerToken;
  }
  const cleanMcc = cleanGoogleCustomerDigits(params.loginCustomerId);
  if (cleanMcc.length >= 8) {
    headers["login-customer-id"] = cleanMcc;
  }
  return headers;
}

/**
 * Resolve de forma unificada e deterministica todas as chaves e segredos de Marketing
 * (Meta Ads / Lead Ads / CAPI e Google Ads / Data Manager / GA4) aplicando a cascata:
 * 1) Credenciais BYOK da Loja (`integration_credentials` + `store_ad_accounts` + `store_pixel_configs`)
 * 2) Credenciais Globais do Admin Master (`stores.settings.integrations` + `stores.settings.global_ad_network`)
 * 3) Variaveis de Ambiente (`process.env.*`)
 */
async function fetchRootStoreRecord(db: any): Promise<{ id: string; settings?: Record<string, any> } | null> {
  try {
    const { data: rootStore } = await db
      .from("stores")
      .select("id, settings")
      .or("is_platform_root.eq.true,slug.eq.waesy,slug.eq.waesy-root,slug.eq.waesy-matriz,slug.eq.matriz")
      .limit(1)
      .maybeSingle();
    return rootStore || null;
  } catch {
    return null;
  }
}

export async function resolveMarketingCredentials(
  dbInput?: any,
  storeId?: string | null,
): Promise<UnifiedMarketingCredentials> {
  const db = dbInput || getServerClient();

  let rootStoreId: string | null = null;
  let masterIntegrations: Record<string, any> = {};
  let masterGlobalAdNet: Record<string, any> = {};

  const rootStore = await fetchRootStoreRecord(db);
  if (rootStore) {
    rootStoreId = rootStore.id || null;
    const rootSettings = (rootStore.settings as Record<string, any>) || {};
    masterIntegrations = (rootSettings.integrations as Record<string, any>) || {};
    masterGlobalAdNet = (rootSettings.global_ad_network as Record<string, any>) || {};
  }

  let storeSettings: Record<string, any> = {};
  let storePixelCfg: Record<string, any> = {};
  const credMap = new Map<string, { pub: Record<string, any>; sec: Record<string, any> }>();
  const adAccMap = new Map<string, Record<string, any>>();

  if (storeId) {
    try {
      const [storeRes, pixelRes, credsRes, adAccRes] = await Promise.all([
        Promise.resolve(db.from("stores").select("settings").eq("id", storeId).maybeSingle()).catch(() => ({ data: null })),
        Promise.resolve(db.from("store_pixel_configs").select("*").eq("store_id", storeId).maybeSingle()).catch(() => ({ data: null })),
        Promise.resolve(
          db
            .from("integration_credentials")
            .select("provider, token_payload, public_metadata, secret_payload_encrypted, is_active")
            .eq("store_id", storeId)
            .eq("is_active", true),
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          db
            .from("store_ad_accounts")
            .select("*")
            .eq("store_id", storeId),
        ).catch(() => ({ data: [] })),
      ]);

      storeSettings = ((storeRes?.data?.settings as Record<string, any>) || {});
      storePixelCfg = ((pixelRes?.data as Record<string, any>) || {});

      for (const c of (credsRes?.data || []) as any[]) {
        if (!c?.provider) continue;
        const pub = {
          ...((c.token_payload && typeof c.token_payload === "object" ? c.token_payload : {}) as Record<string, any>),
          ...((c.public_metadata && typeof c.public_metadata === "object" ? c.public_metadata : {}) as Record<string, any>),
        };
        const sec = c.secret_payload_encrypted ? safeParseEncryptedJson(c.secret_payload_encrypted) : {};
        credMap.set(String(c.provider), { pub, sec });
      }

      for (const acc of (adAccRes?.data || []) as any[]) {
        if (acc?.platform) {
          adAccMap.set(String(acc.platform), acc);
        }
      }
    } catch {
      // Tolerancia para mocks parciais
    }
  }

  const metaAdsCred = credMap.get("meta_ads") || { pub: {}, sec: {} };
  const metaPixelCred = credMap.get("meta_pixel") || { pub: {}, sec: {} };
  const googleAdsCred = credMap.get("google_ads") || { pub: {}, sec: {} };
  const gaCred = credMap.get("google_analytics") || { pub: {}, sec: {} };
  const gmcCred = credMap.get("google_merchant_center") || { pub: {}, sec: {} };

  const metaAdAcc = adAccMap.get("meta_ads") || {};
  const googleAdAcc = adAccMap.get("google_ads") || {};

  // Master Decrypted Secrets
  const masterMetaAppSecret = firstNonEmpty(
    safeDecrypt(masterIntegrations.meta_app_secret_encrypted),
    safeDecrypt(masterIntegrations.meta_app_secret),
    safeDecrypt(masterGlobalAdNet.meta_app_secret_encrypted),
    safeDecrypt(masterGlobalAdNet.meta_app_secret),
  );
  const masterMetaSysToken = firstNonEmpty(
    safeDecrypt(masterGlobalAdNet.meta_access_token_encrypted),
    safeDecrypt(masterGlobalAdNet.meta_access_token),
    safeDecrypt(masterIntegrations.meta_system_user_token_encrypted),
  );
  const masterMetaVerifyToken = firstNonEmpty(
    safeDecrypt(masterIntegrations.meta_webhook_verify_token_encrypted),
    masterIntegrations.meta_webhook_verify_token,
    masterIntegrations.webhook_secret,
    masterGlobalAdNet.meta_webhook_verify_token,
  );
  const masterGoogleSecret = firstNonEmpty(
    safeDecrypt(masterIntegrations.google_client_secret_encrypted),
    safeDecrypt(masterIntegrations.google_client_secret),
    safeDecrypt(masterGlobalAdNet.google_client_secret_encrypted),
    safeDecrypt(masterGlobalAdNet.google_client_secret),
  );
  const masterGoogleDevToken = firstNonEmpty(
    safeDecrypt(masterGlobalAdNet.google_developer_token_encrypted),
    safeDecrypt(masterGlobalAdNet.google_developer_token),
    safeDecrypt(masterIntegrations.google_developer_token_encrypted),
    safeDecrypt(masterIntegrations.google_developer_token),
  );

  // Store-level Meta
  const storeMetaAppId = firstNonEmpty(metaAdsCred.pub.app_id, metaAdsCred.pub.meta_app_id);
  const storeMetaAppSecret = firstNonEmpty(metaAdsCred.sec.app_secret, metaAdsCred.sec.meta_app_secret);
  const storeMetaVerifyToken = firstNonEmpty(metaAdsCred.sec.webhook_verify_token, metaAdsCred.sec.verify_token);
  const storeMetaSysToken = firstNonEmpty(
    metaAdsCred.sec.system_user_access_token,
    metaAdsCred.sec.system_user_token,
    metaAdsCred.sec.access_token,
  );
  const storeMetaOauthToken = firstNonEmpty(
    safeDecrypt(metaAdAcc.oauth_access_token),
    safeDecrypt(metaAdAcc.access_token_encrypted),
    safeDecrypt(metaAdAcc.access_token),
  );
  const storeMetaPageToken = firstNonEmpty(
    safeDecrypt(metaAdAcc.page_access_token_encrypted),
    metaAdsCred.sec.page_access_token,
    metaPixelCred.sec.page_access_token,
    (metaAdAcc.metadata as any)?.page_access_token_encrypted
      ? safeDecrypt((metaAdAcc.metadata as any).page_access_token_encrypted)
      : "",
  );
  const storeMetaCapiToken = firstNonEmpty(
    metaPixelCred.sec.access_token,
    metaPixelCred.sec.capi_access_token,
    metaAdsCred.sec.capi_access_token,
    safeDecrypt(storePixelCfg.meta_capi_token),
  );

  const resolvedMetaAppId = firstNonEmpty(
    storeMetaAppId,
    masterIntegrations.meta_app_id,
    masterGlobalAdNet.meta_app_id,
    process.env.META_APP_ID,
    process.env.VITE_META_APP_ID,
  );
  const resolvedMetaAppSecret = firstNonEmpty(
    storeMetaAppSecret,
    masterMetaAppSecret,
    process.env.META_APP_SECRET,
  );
  const resolvedMetaVerifyToken = firstNonEmpty(
    storeMetaVerifyToken,
    masterMetaVerifyToken,
    process.env.META_WEBHOOK_VERIFY_TOKEN,
  );
  const resolvedMetaSysToken = firstNonEmpty(
    storeMetaSysToken,
    storeId && storeId === rootStoreId ? masterMetaSysToken : "",
    !storeId ? masterMetaSysToken : "",
    !storeId ? process.env.META_ADS_ACCESS_TOKEN : "",
  );
  const effectiveMetaToken = firstNonEmpty(storeMetaSysToken, storeMetaOauthToken, resolvedMetaSysToken);

  const metaSource: ResolvedMetaCredentials["source"] =
    storeMetaSysToken || storeMetaOauthToken || storeMetaCapiToken || storeMetaAppId
      ? "store_byok"
      : masterIntegrations.meta_app_id || masterGlobalAdNet.meta_app_id || masterMetaSysToken
        ? "platform_master"
        : process.env.META_APP_ID || process.env.META_ADS_ACCESS_TOKEN
          ? "env"
          : "unconfigured";

  const meta: ResolvedMetaCredentials = {
    appId: resolvedMetaAppId,
    appSecret: resolvedMetaAppSecret,
    webhookVerifyToken: resolvedMetaVerifyToken,
    systemUserAccessToken: storeMetaSysToken || resolvedMetaSysToken,
    oauthAccessToken: storeMetaOauthToken,
    effectiveAccessToken: effectiveMetaToken,
    adAccountId: firstNonEmpty(
      metaAdAcc.account_id,
      metaAdsCred.pub.account_id,
      metaAdsCred.pub.ad_account_id,
      storeSettings?.ad_channels?.meta_ad_account_id,
      !storeId || storeId === rootStoreId ? masterGlobalAdNet.meta_ad_account_id : "",
    ),
    pageId: firstNonEmpty(
      metaAdAcc.page_id,
      metaAdsCred.pub.page_id,
      metaPixelCred.pub.page_id,
      (metaAdAcc.metadata as any)?.primary_page_id,
      Array.isArray((metaAdAcc.metadata as any)?.discovered_pages)
        ? (metaAdAcc.metadata as any).discovered_pages[0]?.id
        : "",
      Array.isArray((metaAdAcc.metadata as any)?.discovered_instagram_accounts)
        ? (metaAdAcc.metadata as any).discovered_instagram_accounts[0]?.pageId
        : "",
    ),
    pageAccessToken: firstNonEmpty(storeMetaPageToken, effectiveMetaToken),
    pixelId: firstNonEmpty(
      storePixelCfg.meta_pixel_id,
      metaPixelCred.pub.pixel_id,
      metaAdAcc.pixel_id,
      metaAdsCred.pub.pixel_id,
      storeSettings.meta_pixel_id,
      !storeId || storeId === rootStoreId ? masterGlobalAdNet.meta_pixel_id : "",
    ),
    capiAccessToken: firstNonEmpty(storeMetaCapiToken, effectiveMetaToken),
    testEventCode: firstNonEmpty(
      metaPixelCred.sec.test_event_code,
      storePixelCfg.meta_test_event_code,
    ),
    catalogId: firstNonEmpty(metaAdsCred.pub.catalog_id, metaPixelCred.pub.catalog_id),
    domainVerification: firstNonEmpty(
      storePixelCfg.meta_domain_verification,
      storeSettings.meta_domain_verification,
    ),
    source: metaSource,
  };

  // Store-level Google
  let legacyParsedGoogleId = "";
  let legacyParsedGaSecret = "";
  if (typeof storePixelCfg.google_ads_id === "string" && storePixelCfg.google_ads_id.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(storePixelCfg.google_ads_id);
      legacyParsedGoogleId = String(parsed.conversion_id || "");
      legacyParsedGaSecret = String(parsed.api_secret || "");
    } catch (err) { console.warn("[marketing-credentials.server] non-blocking operation failed:", err); }
  }

  const storeGoogleClientId = firstNonEmpty(googleAdsCred.pub.client_id, googleAdsCred.pub.google_client_id);
  const storeGoogleClientSecret = firstNonEmpty(googleAdsCred.sec.client_secret, googleAdsCred.sec.google_client_secret);
  const storeGoogleDevToken = firstNonEmpty(googleAdsCred.sec.developer_token, googleAdsCred.sec.google_developer_token);
  const storeGoogleOauthAccess = safeDecrypt(googleAdAcc.oauth_access_token);
  const storeGoogleOauthRefresh = safeDecrypt(googleAdAcc.oauth_refresh_token);

  const resolvedGoogleClientId = firstNonEmpty(
    storeGoogleClientId,
    masterIntegrations.google_client_id,
    masterGlobalAdNet.google_client_id,
    process.env.GOOGLE_ADS_CLIENT_ID,
    process.env.GOOGLE_CLIENT_ID,
  );
  const resolvedGoogleClientSecret = firstNonEmpty(
    storeGoogleClientSecret,
    masterGoogleSecret,
    process.env.GOOGLE_ADS_CLIENT_SECRET,
    process.env.GOOGLE_CLIENT_SECRET,
  );
  const resolvedGoogleDevToken = firstNonEmpty(
    storeGoogleDevToken,
    masterGoogleDevToken,
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN,
  );

  const googleSource: ResolvedGoogleCredentials["source"] =
    storeGoogleOauthAccess || storeGoogleDevToken || storeGoogleClientId || gaCred.sec.api_secret
      ? "store_byok"
      : masterIntegrations.google_client_id || masterGoogleDevToken
        ? "platform_master"
        : process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_ADS_DEVELOPER_TOKEN
          ? "env"
          : "unconfigured";

  const cleanPlainGoogleAdsId =
    typeof storePixelCfg.google_ads_id === "string" && !storePixelCfg.google_ads_id.trim().startsWith("{")
      ? storePixelCfg.google_ads_id.trim()
      : legacyParsedGoogleId;

  const google: ResolvedGoogleCredentials = {
    clientId: resolvedGoogleClientId,
    clientSecret: resolvedGoogleClientSecret,
    developerToken: resolvedGoogleDevToken,
    loginCustomerId: firstNonEmpty(
      googleAdAcc.login_customer_id,
      storePixelCfg.google_login_customer_id,
      googleAdsCred.pub.login_customer_id,
      (googleAdAcc.metadata as any)?.login_customer_id,
      !storeId || storeId === rootStoreId ? masterGlobalAdNet.google_login_customer_id : "",
      process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID,
    ),
    customerId: firstNonEmpty(
      googleAdAcc.account_id,
      googleAdsCred.pub.customer_id,
      storeSettings?.ad_channels?.google_customer_id,
      !storeId || storeId === rootStoreId ? masterGlobalAdNet.google_customer_id : "",
    ),
    oauthAccessToken: storeGoogleOauthAccess,
    oauthRefreshToken: storeGoogleOauthRefresh,
    tokenExpiresAt: googleAdAcc.token_expires_at ? String(googleAdAcc.token_expires_at) : null,
    conversionId: firstNonEmpty(
      cleanPlainGoogleAdsId,
      googleAdAcc.conversion_id,
      googleAdsCred.pub.conversion_id,
      storeSettings.google_ads_id,
    ),
    conversionLabel: firstNonEmpty(
      storePixelCfg.google_ads_conversion_label,
      googleAdsCred.pub.conversion_label,
      storeSettings.google_ads_conversion_label,
    ),
    conversionActionId: firstNonEmpty(
      storePixelCfg.google_ads_conversion_action_id,
      googleAdAcc.conversion_action_id,
      googleAdsCred.pub.conversion_action_id,
      cleanPlainGoogleAdsId,
      googleAdAcc.conversion_id,
    ),
    ga4MeasurementId: firstNonEmpty(
      storePixelCfg.ga4_measurement_id,
      gaCred.pub.measurement_id,
      storeSettings.ga4_measurement_id,
    ),
    ga4ApiSecret: firstNonEmpty(
      gaCred.sec.api_secret,
      legacyParsedGaSecret,
    ),
    gtmId: firstNonEmpty(storePixelCfg.gtm_id, storeSettings.gtm_id),
    merchantCenterId: firstNonEmpty(gmcCred.pub.merchant_id),
    siteVerification: firstNonEmpty(
      storePixelCfg.google_site_verification,
      storeSettings.google_site_verification,
    ),
    source: googleSource,
  };

  return {
    storeId: storeId || null,
    rootStoreId,
    meta,
    google,
  };
}

export function buildPublicMarketingVaultSummary(
  storeId: string,
  resolved: UnifiedMarketingCredentials,
  webhookSubscribedAt?: string | null,
): PublicMarketingVaultSummaryDTO {
  return {
    storeId,
    meta: {
      appId: resolved.meta.appId,
      appSecretConfigured: Boolean(resolved.meta.appSecret),
      appSecretMasked: resolved.meta.appSecret ? maskSecret(resolved.meta.appSecret) : "",
      webhookVerifyTokenConfigured: Boolean(resolved.meta.webhookVerifyToken),
      systemUserTokenConfigured: Boolean(resolved.meta.systemUserAccessToken),
      systemUserTokenMasked: resolved.meta.systemUserAccessToken
        ? maskSecret(resolved.meta.systemUserAccessToken)
        : "",
      oauthConnected: Boolean(resolved.meta.oauthAccessToken || resolved.meta.systemUserAccessToken),
      adAccountId: resolved.meta.adAccountId,
      pageId: resolved.meta.pageId,
      pageAccessTokenConfigured: Boolean(resolved.meta.pageAccessToken),
      webhookSubscribedAt: webhookSubscribedAt || null,
      pixelId: resolved.meta.pixelId,
      capiTokenConfigured: Boolean(resolved.meta.capiAccessToken),
      testEventCodeConfigured: Boolean(resolved.meta.testEventCode),
      catalogId: resolved.meta.catalogId,
      domainVerification: resolved.meta.domainVerification,
      effectiveSource: resolved.meta.source,
    },
    google: {
      clientId: resolved.google.clientId,
      clientSecretConfigured: Boolean(resolved.google.clientSecret),
      clientSecretMasked: resolved.google.clientSecret ? maskSecret(resolved.google.clientSecret) : "",
      developerTokenConfigured: Boolean(resolved.google.developerToken),
      developerTokenMasked: resolved.google.developerToken ? maskSecret(resolved.google.developerToken) : "",
      loginCustomerId: resolved.google.loginCustomerId,
      customerId: resolved.google.customerId,
      oauthConnected: Boolean(resolved.google.oauthAccessToken || resolved.google.oauthRefreshToken),
      conversionId: resolved.google.conversionId,
      conversionLabel: resolved.google.conversionLabel,
      conversionActionId: resolved.google.conversionActionId,
      ga4MeasurementId: resolved.google.ga4MeasurementId,
      ga4ApiSecretConfigured: Boolean(resolved.google.ga4ApiSecret),
      gtmId: resolved.google.gtmId,
      merchantCenterId: resolved.google.merchantCenterId,
      siteVerification: resolved.google.siteVerification,
      effectiveSource: resolved.google.source,
    },
  };
}

/**
 * Inscreve automaticamente a Pagina do Facebook no webhook `leadgen` do aplicativo conectado,
 * conforme exigido pela documentacao oficial de Meta Lead Ads (`POST /{page_id}/subscribed_apps`).
 */
export async function subscribeMetaPageLeadgenWebhook(params: {
  pageId: string;
  pageAccessToken: string;
}): Promise<{ subscribed: boolean; error?: string }> {
  const cleanPageId = String(params.pageId || "").trim();
  const cleanToken = String(params.pageAccessToken || "").trim();
  if (!cleanPageId || !cleanToken) {
    return { subscribed: false, error: "page_id ou page_access_token ausente." };
  }
  try {
    const url = new URL(
      `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${encodeURIComponent(cleanPageId)}/subscribed_apps`,
    );
    url.searchParams.set("subscribed_fields", "leadgen");
    url.searchParams.set("access_token", cleanToken);
    const res = await fetch(url.toString(), {
      method: "POST",
      signal: AbortSignal.timeout(7000),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok || json?.success === false) {
      return {
        subscribed: false,
        error: json?.error?.message || `HTTP ${res.status}`,
      };
    }
    return { subscribed: true };
  } catch (err: any) {
    return { subscribed: false, error: err?.message || "network_error" };
  }
}

function sha256Lower(raw: string): string {
  return createHash("sha256").update(raw.trim().toLowerCase()).digest("hex");
}

function normalizeE164ForGoogle(rawPhone?: string | null): string | null {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

/**
 * Envia conversao offline / Enhanced Conversions for Leads para a API oficial
 * Google Data Manager v1 (`POST https://datamanager.googleapis.com/v1/events:ingest`)
 * com suporte a `gclid`, `gbraid`, `wbraid`, dados SHA-256 e Google Consent Mode v2.
 */
export async function dispatchGoogleDataManagerConversion(params: {
  db?: any;
  storeId: string;
  eventId: string;
  conversionValue: number;
  currency?: string;
  eventTimestampIso?: string;
  gclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  email?: string | null;
  phone?: string | null;
  consentGranted?: boolean;
  validateOnly?: boolean;
}): Promise<{ sent: boolean; status: string; details?: any }> {
  const db = params.db || getServerClient();
  const creds = await resolveMarketingCredentials(db, params.storeId);
  const g = creds.google;

  const cleanCustomerId = cleanGoogleCustomerDigits(g.customerId);
  const destinationId = g.conversionActionId || g.conversionId;
  if (!cleanCustomerId || !destinationId || (!g.oauthAccessToken && !g.oauthRefreshToken)) {
    return {
      sent: false,
      status: "not_configured",
      details: "Customer ID, Conversion Action ID ou OAuth Google Ads ausente.",
    };
  }

  let accessToken = g.oauthAccessToken;
  const expiresMs = g.tokenExpiresAt ? new Date(g.tokenExpiresAt).getTime() : Infinity;
  if (g.oauthRefreshToken && g.clientId && g.clientSecret && (!accessToken || expiresMs < Date.now() + 60_000)) {
    try {
      const refRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: g.clientId,
          client_secret: g.clientSecret,
          refresh_token: g.oauthRefreshToken,
          grant_type: "refresh_token",
        }).toString(),
      });
      const refJson = (await refRes.json().catch(() => ({}))) as Record<string, any>;
      if (refRes.ok && refJson.access_token) {
        accessToken = String(refJson.access_token);
        const newExp = new Date(Date.now() + (Number(refJson.expires_in) || 3600) * 1000).toISOString();
        await db
          .from("store_ad_accounts")
          .update({
            oauth_access_token: encryptSecret(accessToken),
            token_expires_at: newExp,
            updated_at: new Date().toISOString(),
          })
          .eq("store_id", params.storeId)
          .eq("platform", "google_ads")
          .then(() => null, () => null);
      }
    } catch {
      // Mantem token existente caso refresh falhe
    }
  }

  if (!accessToken) {
    return { sent: false, status: "token_missing", details: "Access token Google Ads indisponivel." };
  }

  const consentState = params.consentGranted === false ? "DENIED" : "GRANTED";
  const userIdentifiers: Array<Record<string, string>> = [];
  if (consentState === "GRANTED") {
    if (params.email && !isSyntheticPlaceholderEmail(params.email)) {
      userIdentifiers.push({ emailAddress: sha256Lower(params.email) });
    }
    const e164 = normalizeE164ForGoogle(params.phone);
    if (e164) {
      userIdentifiers.push({ phoneNumber: createHash("sha256").update(e164).digest("hex") });
    }
  }

  const adIdentifiers: Record<string, string> = {};
  if (params.gclid?.trim()) adIdentifiers.gclid = params.gclid.trim();
  if (params.gbraid?.trim()) adIdentifiers.gbraid = params.gbraid.trim();
  if (params.wbraid?.trim()) adIdentifiers.wbraid = params.wbraid.trim();

  if (Object.keys(adIdentifiers).length === 0 && userIdentifiers.length === 0) {
    return {
      sent: false,
      status: "insufficient_identifiers",
      details: "Nenhum gclid/gbraid/wbraid ou identificador primario (email/telefone) disponivel.",
    };
  }

  const cleanMcc = cleanGoogleCustomerDigits(g.loginCustomerId);
  const destinationObj: Record<string, any> = {
    operatingAccount: {
      accountType: "GOOGLE_ADS",
      accountId: cleanCustomerId,
    },
    productDestinationId: String(destinationId).trim(),
    ...(cleanMcc.length >= 8
      ? {
          loginAccount: {
            accountType: "GOOGLE_ADS",
            accountId: cleanMcc,
          },
        }
      : {}),
  };

  const ingestPayload: Record<string, any> = {
    destinations: [destinationObj],
    consent: {
      adUserData: consentState,
      adPersonalization: consentState,
    },
    events: [
      {
        eventTimestamp: params.eventTimestampIso || new Date().toISOString(),
        transactionId: params.eventId,
        conversionValue: Number((params.conversionValue || 0).toFixed(2)),
        currency: params.currency || "BRL",
        ...(Object.keys(adIdentifiers).length > 0 ? { adIdentifiers } : {}),
        ...(userIdentifiers.length > 0 ? { userData: { userIdentifiers } } : {}),
      },
    ],
    ...(params.validateOnly ? { validateOnly: true } : {}),
  };

  try {
    const res = await fetch(GOOGLE_DATA_MANAGER_INGEST_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(ingestPayload),
      signal: AbortSignal.timeout(7000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, any>;
    return {
      sent: res.ok,
      status: res.ok ? (params.validateOnly ? "validated" : "delivered") : `http_${res.status}`,
      details: body,
    };
  } catch (err: any) {
    return {
      sent: false,
      status: "network_error",
      details: err?.message || "Falha de rede no Google Data Manager API",
    };
  }
}

/**
 * Registra resultado ou agenda retentativa exponencial em `marketing_conversion_outbox`
 * quando uma API externa falha por rede, timeout, 429 ou 5xx.
 */
export async function recordMarketingOutboxEntry(params: {
  db?: any;
  storeId: string;
  leadId?: string | null;
  orderId?: string | null;
  eventId: string;
  eventName: string;
  actionSource?: "website" | "system_generated" | "business_messaging" | "app" | "physical_store" | "other";
  targetChannel: "meta_capi" | "google_data_manager" | "ga4_mp";
  payload: Record<string, any>;
  delivered: boolean;
  errorText?: string | null;
  responseData?: Record<string, any> | null;
}): Promise<void> {
  const db = params.db || getServerClient();
  const nowIso = new Date().toISOString();
  const nextAttemptIso = new Date(Date.now() + 120_000).toISOString();
  try {
    await (db.from("marketing_conversion_outbox") as any).upsert(
      {
        store_id: params.storeId,
        lead_id: params.leadId || null,
        order_id: params.orderId || null,
        event_id: params.eventId,
        event_name: params.eventName,
        action_source: params.actionSource || "system_generated",
        target_channel: params.targetChannel,
        payload: params.payload,
        status: params.delivered ? "delivered" : "pending",
        attempts: 1,
        next_attempt_at: params.delivered ? nowIso : nextAttemptIso,
        last_error: params.delivered ? null : (params.errorText || null),
        response_data: params.responseData || null,
        delivered_at: params.delivered ? nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: "store_id,target_channel,event_id" },
    );
  } catch {
    // Tolerancia caso migration ainda nao tenha sido aplicada no ambiente de mock
  }
}

export type B2bOnboardingStageKey =
  | "lead_captured"
  | "workspace_created"
  | "onboarding_in_progress"
  | "onboarding_completed"
  | "paid_subscriber"
  | "lost";

/**
 * Sincroniza o funil comercial B2B da propria plataforma (Landing /home -> /onboarding/empresa -> /workspace/onboarding -> Assinante Pago)
 * persistindo atribuicao completa em `launch_leads`, sincronizando no CRM da loja raiz e disparando conversoes CAPI + Google Data Manager.
 */
export async function syncB2bOnboardingFunnelEvent(params: {
  db?: any;
  stage: B2bOnboardingStageKey;
  launchLeadId?: string | null;
  storeId?: string | null;
  name?: string | null;
  companyName?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  cnpj?: string | null;
  city?: string | null;
  niche?: string | null;
  planTier?: string | null;
  onboardingProgress?: number | null;
  estimatedMrrCents?: number | null;
  attribution?: Record<string, any> | null;
  clientIpAddress?: string | null;
  clientUserAgent?: string | null;
}): Promise<{ launchLeadId: string | null; rootStoreId: string | null }> {
  const db = params.db || getServerClient();
  const rootStore = await fetchRootStoreRecord(db);
  const rootStoreId = rootStore?.id || null;
  const attr = (params.attribution || {}) as Record<string, any>;
  const cleanPhone = String(params.whatsapp || "").replace(/\D/g, "");
  const cleanCnpj = String(params.cnpj || "").replace(/\D/g, "");
  const cleanEmail = String(params.email || "").trim().toLowerCase();
  const nowIso = new Date().toISOString();

  let matchedLead: any = null;
  try {
    if (params.launchLeadId) {
      const { data } = await db.from("launch_leads").select("*").eq("id", params.launchLeadId).maybeSingle();
      matchedLead = data;
    }
    if (!matchedLead && params.storeId) {
      const { data } = await db.from("launch_leads").select("*").eq("store_id", params.storeId).limit(1).maybeSingle();
      matchedLead = data;
    }
    if (!matchedLead && cleanCnpj.length === 14) {
      const { data } = await db.from("launch_leads").select("*").eq("cnpj", cleanCnpj).order("created_at", { ascending: false }).limit(1).maybeSingle();
      matchedLead = data;
    }
    if (!matchedLead && cleanPhone.length >= 10) {
      const { data } = await db.from("launch_leads").select("*").eq("whatsapp", cleanPhone).order("created_at", { ascending: false }).limit(1).maybeSingle();
      matchedLead = data;
    }
  } catch (err) { console.warn("[marketing-credentials.server] non-blocking operation failed:", err); }

  const stageRank: Record<B2bOnboardingStageKey, number> = {
    lead_captured: 1,
    workspace_created: 2,
    onboarding_in_progress: 3,
    onboarding_completed: 4,
    paid_subscriber: 5,
    lost: 0,
  };

  const prevStage = (matchedLead?.pipeline_stage as B2bOnboardingStageKey | undefined) || "lead_captured";
  const effectiveStage: B2bOnboardingStageKey =
    params.stage === "lost" || !matchedLead
      ? params.stage
      : stageRank[params.stage] >= (stageRank[prevStage] || 0)
        ? params.stage
        : prevStage;

  const statusByStage: Record<B2bOnboardingStageKey, "pending" | "contacted" | "approved" | "converted"> = {
    lead_captured: "pending",
    workspace_created: "approved",
    onboarding_in_progress: "approved",
    onboarding_completed: "approved",
    paid_subscriber: "converted",
    lost: "contacted",
  };

  const mergedAttr = {
    ...(matchedLead?.attribution_snapshot && typeof matchedLead.attribution_snapshot === "object"
      ? matchedLead.attribution_snapshot
      : {}),
    ...attr,
  };

  const fbp = attr.fbp || matchedLead?.fbp || mergedAttr.fbp || null;
  const fbc = attr.fbc || matchedLead?.fbc || mergedAttr.fbc || null;
  const fbclid = attr.fbclid || matchedLead?.fbclid || mergedAttr.fbclid || null;
  const gclid = attr.gclid || matchedLead?.gclid || mergedAttr.gclid || null;
  const gbraid = attr.gbraid || matchedLead?.gbraid || mergedAttr.gbraid || null;
  const wbraid = attr.wbraid || matchedLead?.wbraid || mergedAttr.wbraid || null;
  const utmSource = attr.utmSource || attr.utm_source || matchedLead?.utm_source || mergedAttr.utmSource || null;
  const utmMedium = attr.utmMedium || attr.utm_medium || matchedLead?.utm_medium || mergedAttr.utmMedium || null;
  const utmCampaign = attr.utmCampaign || attr.utm_campaign || matchedLead?.utm_campaign || mergedAttr.utmCampaign || null;

  let resolvedLaunchLeadId: string | null = matchedLead?.id || null;
  try {
    if (matchedLead?.id) {
      const patch: Record<string, any> = {
        pipeline_stage: effectiveStage,
        status: statusByStage[effectiveStage],
        store_id: params.storeId || matchedLead.store_id || null,
        email: cleanEmail || matchedLead.email || null,
        niche: params.niche || matchedLead.niche || null,
        plan_tier: params.planTier || matchedLead.plan_tier || "free",
        onboarding_progress:
          typeof params.onboardingProgress === "number"
            ? params.onboardingProgress
            : (matchedLead.onboarding_progress ?? 0),
        estimated_mrr_cents:
          typeof params.estimatedMrrCents === "number"
            ? params.estimatedMrrCents
            : (matchedLead.estimated_mrr_cents ?? 0),
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        fbclid,
        fbp,
        fbc,
        gclid,
        gbraid,
        wbraid,
        attribution_snapshot: mergedAttr,
        updated_at: nowIso,
      };
      const { error: upErr } = await db.from("launch_leads").update(patch).eq("id", matchedLead.id);
      if (upErr && /column/i.test(upErr.message || "")) {
        await db
          .from("launch_leads")
          .update({
            status: statusByStage[effectiveStage],
            metadata: {
              ...(matchedLead.metadata || {}),
              pipeline_stage: effectiveStage,
              store_id: params.storeId || null,
              attribution: mergedAttr,
            },
            updated_at: nowIso,
          })
          .eq("id", matchedLead.id);
      }
    } else if (cleanPhone.length >= 8 || params.storeId) {
      const ticket = `WB2B-${Date.now().toString(36).toUpperCase()}`;
      const insertRow: Record<string, any> = {
        name: (params.name || params.companyName || "Empresa Credenciada").trim(),
        whatsapp: cleanPhone || "0000000000",
        cnpj: cleanCnpj || null,
        company_name: (params.companyName || params.name || "Empresa").trim(),
        city: params.city || null,
        ticket_number: ticket,
        status: statusByStage[effectiveStage],
        pipeline_stage: effectiveStage,
        store_id: params.storeId || null,
        email: cleanEmail || null,
        niche: params.niche || null,
        plan_tier: params.planTier || "free",
        onboarding_progress: params.onboardingProgress ?? 0,
        estimated_mrr_cents: params.estimatedMrrCents ?? 0,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        fbclid,
        fbp,
        fbc,
        gclid,
        gbraid,
        wbraid,
        attribution_snapshot: mergedAttr,
        metadata: {
          source: "b2b_enterprise_onboarding",
          store_id: params.storeId || null,
          attribution: mergedAttr,
        },
      };
      const { data: ins, error: insErr } = await db.from("launch_leads").insert(insertRow).select("id").maybeSingle();
      if (insErr && /column/i.test(insErr.message || "")) {
        const { data: fallbackIns } = await db
          .from("launch_leads")
          .insert({
            name: insertRow.name,
            whatsapp: insertRow.whatsapp,
            cnpj: insertRow.cnpj,
            company_name: insertRow.company_name,
            city: insertRow.city,
            ticket_number: ticket,
            status: insertRow.status,
            metadata: {
              source: "b2b_enterprise_onboarding",
              pipeline_stage: effectiveStage,
              store_id: params.storeId || null,
              attribution: mergedAttr,
            },
          })
          .select("id")
          .maybeSingle();
        resolvedLaunchLeadId = fallbackIns?.id || null;
      } else {
        resolvedLaunchLeadId = ins?.id || null;
      }
    }
  } catch (err) { console.warn("[marketing-credentials.server] non-blocking operation failed:", err); }

  if (rootStoreId && params.stage !== "lost") {
    try {
      const { dispatchServerSidePixelConversion } = await import("./omnichannel-attribution.server");
      const eventMap: Record<Exclude<B2bOnboardingStageKey, "lost">, "Lead" | "QualifiedLead" | "Purchase"> = {
        lead_captured: "Lead",
        workspace_created: "QualifiedLead",
        onboarding_in_progress: "QualifiedLead",
        onboarding_completed: "QualifiedLead",
        paid_subscriber: "Purchase",
      };
      if (params.stage !== "onboarding_in_progress") {
        const entityKey = params.storeId || resolvedLaunchLeadId || cleanPhone || String(Date.now());
        await dispatchServerSidePixelConversion(db, {
          storeId: rootStoreId,
          eventName: eventMap[params.stage],
          eventId: `b2b_${params.stage}_${entityKey}`,
          eventSource: `b2b_onboarding_${params.stage}`,
          actionSource: params.stage === "lead_captured" || params.stage === "workspace_created" ? "website" : "system_generated",
          email: cleanEmail || matchedLead?.email || null,
          phone: cleanPhone || matchedLead?.whatsapp || null,
          fullName: params.name || matchedLead?.name || null,
          fbp,
          fbc,
          gclid,
          gbraid,
          wbraid,
          clientIpAddress: params.clientIpAddress || null,
          clientUserAgent: params.clientUserAgent || null,
          campaignId: mergedAttr.campaignId || mergedAttr.campaign_id || null,
          adId: mergedAttr.adId || mergedAttr.ad_id || null,
          sourceUrl: mergedAttr.landingUrl || null,
          customData: {
            value: Number(params.estimatedMrrCents || matchedLead?.estimated_mrr_cents || 0) / 100,
            currency: "BRL",
            b2b_stage: params.stage,
            niche: params.niche || matchedLead?.niche || undefined,
            plan_tier: params.planTier || matchedLead?.plan_tier || "free",
          },
        });
      }
    } catch (err) { console.warn("[marketing-credentials.server] non-blocking operation failed:", err); }
  }

  return { launchLeadId: resolvedLaunchLeadId, rootStoreId };
}
