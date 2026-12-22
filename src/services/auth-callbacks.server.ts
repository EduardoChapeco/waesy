import { getServerClient } from "@/lib/supabase";
import { encryptSecret } from "@/lib/crypto-vault.server";
import { safeDecryptVaultValue as safeDecryptSecret } from "@/lib/marketplace-vault.server";

export async function findMemberStoreIdForUser(userId: string): Promise<string | null> {
  const adminDb = getServerClient();
  const wmRes = await adminDb
    .from("workspace_members")
    .select("store_id")
    .or(`profile_id.eq.${userId},user_id.eq.${userId}`)
    .limit(1)
    .maybeSingle();
  if (wmRes?.error) {
    console.error("[auth-callbacks] Falha ao consultar workspace_members:", wmRes.error.code || wmRes.error.message);
    return null;
  }
  return wmRes?.data?.store_id ? String(wmRes.data.store_id) : null;
}

export async function ensureOAuthCustomerProfile(params: {
  userId: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}): Promise<void> {
  const adminDb = getServerClient();
  const { error } = await adminDb
    .from("profiles")
    .upsert(
      {
        id: params.userId,
        full_name: params.fullName || "Membro Waesy",
        avatar_url: params.avatarUrl || null,
        role: "customer",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (error) {
    console.error("[auth-callbacks] Falha ao provisionar profile OAuth customer:", error.code || error.message);
  }
}

export async function findMcpServerForUser(serverId: string, userId: string) {
  const supabase = getServerClient();
  const { data } = await (supabase as any)
    .from("ai_mcp_servers")
    .select("id, endpoint_url, transport")
    .eq("id", serverId)
    .eq("user_id", userId)
    .maybeSingle();
  return data as { id: string; endpoint_url: string; transport?: string | null } | null;
}

export async function updateMcpServerOAuthTokens(params: {
  serverId: string;
  userId: string;
  encryptedSecret: string;
  keyHint: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt: string | null;
  toolsManifest: unknown[];
  healthStatus: "healthy" | "degraded" | "error";
  lastError: string | null;
}) {
  const supabase = getServerClient();
  await (supabase as any)
    .from("ai_mcp_servers")
    .update({
      encrypted_secret: params.encryptedSecret,
      key_hint: params.keyHint,
      ...(params.encryptedRefreshToken
        ? { encrypted_refresh_token: params.encryptedRefreshToken }
        : {}),
      token_expires_at: params.tokenExpiresAt,
      tools_manifest: params.toolsManifest,
      tool_count: params.toolsManifest.length,
      health_status: params.healthStatus,
      last_error: params.lastError,
      last_synced_at: new Date().toISOString(),
      is_active: true,
    })
    .eq("id", params.serverId)
    .eq("user_id", params.userId);
}

export async function persistMetaAdsOAuthConnection(params: {
  storeId: string;
  primaryAccountId: string;
  primaryAccountName: string;
  primaryPixelId: string | null;
  primaryPageId: string | null;
  primaryPageAccessToken: string | null;
  accessToken: string;
  expiresInSec: number;
  webhookSubscribedAt: string | null;
  discoveredAccounts: unknown[];
  discoveredPixels: unknown[];
  discoveredPages: unknown[];
  discoveredInstagramAccounts: unknown[];
}) {
  const supabase = getServerClient();
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + params.expiresInSec * 1000).toISOString();
  const encryptedToken = encryptSecret(params.accessToken);
  const encryptedPageToken = params.primaryPageAccessToken
    ? encryptSecret(params.primaryPageAccessToken)
    : null;

  const { data: existing } = await supabase
    .from("store_ad_accounts")
    .select("id")
    .eq("store_id", params.storeId)
    .eq("platform", "meta_ads")
    .maybeSingle();

  const metadataPayload = {
    oauth_connected_via: "one_click_oauth",
    discovered_accounts: params.discoveredAccounts,
    discovered_pixels: params.discoveredPixels,
    discovered_pages: params.discoveredPages,
    discovered_instagram_accounts: params.discoveredInstagramAccounts,
    primary_page_id: params.primaryPageId,
    ...(encryptedPageToken ? { page_access_token_encrypted: encryptedPageToken } : {}),
    ...(params.webhookSubscribedAt ? { webhook_subscribed_at: params.webhookSubscribedAt } : {}),
    scopes_granted: [
      "ads_management",
      "ads_read",
      "business_management",
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_ads",
      "pages_manage_metadata",
      "leads_retrieval",
      "instagram_basic",
      "instagram_content_publish",
    ],
    connected_at: nowIso,
  };

  const metaSaveRow: Record<string, any> = {
    account_id: params.primaryAccountId,
    account_name: params.primaryAccountName,
    oauth_access_token: encryptedToken,
    token_expires_at: expiresAtIso,
    pixel_id: params.primaryPixelId,
    status: "connected",
    last_api_sync_at: nowIso,
    metadata: metadataPayload,
    updated_at: nowIso,
    ...(params.primaryPageId ? { page_id: params.primaryPageId } : {}),
    ...(encryptedPageToken ? { page_access_token_encrypted: encryptedPageToken } : {}),
    ...(params.webhookSubscribedAt ? { webhook_subscribed_at: params.webhookSubscribedAt } : {}),
  };

  if (existing?.id) {
    const upd = await (supabase.from("store_ad_accounts") as any).update(metaSaveRow).eq("id", existing.id);
    if (upd?.error && /column|schema/i.test(upd.error.message || "")) {
      delete metaSaveRow.page_id;
      delete metaSaveRow.page_access_token_encrypted;
      delete metaSaveRow.webhook_subscribed_at;
      await supabase.from("store_ad_accounts").update(metaSaveRow).eq("id", existing.id);
    }
  } else {
    const insPayload = { store_id: params.storeId, platform: "meta_ads", ...metaSaveRow };
    const ins = await (supabase.from("store_ad_accounts") as any).insert(insPayload);
    if (ins?.error && /column|schema/i.test(ins.error.message || "")) {
      delete (insPayload as any).page_id;
      delete (insPayload as any).page_access_token_encrypted;
      delete (insPayload as any).webhook_subscribed_at;
      await supabase.from("store_ad_accounts").insert(insPayload);
    }
  }

  if (params.primaryPageId) {
    await supabase
      .from("integration_credentials")
      .upsert(
        {
          store_id: params.storeId,
          provider: "meta_ads",
          token_payload: {
            account_id: params.primaryAccountId,
            page_id: params.primaryPageId,
            ...(params.primaryPixelId ? { pixel_id: params.primaryPixelId } : {}),
          },
          public_metadata: {
            account_id: params.primaryAccountId,
            page_id: params.primaryPageId,
            ...(params.primaryPixelId ? { pixel_id: params.primaryPixelId } : {}),
          },
          secret_payload_encrypted: encryptSecret(
            JSON.stringify({
              access_token: params.accessToken,
              ...(params.primaryPageAccessToken ? { page_access_token: params.primaryPageAccessToken } : {}),
            }),
          ),
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "store_id, provider" },
      )
      .then(() => null, () => null);
  }
}

export async function persistGoogleAdsOAuthConnection(params: {
  storeId: string;
  primaryCustomerId: string;
  primaryCustomerName: string;
  accessToken: string;
  refreshToken: string | null;
  expiresInSec: number;
  discoveredCustomers: unknown[];
}) {
  const supabase = getServerClient();
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + params.expiresInSec * 1000).toISOString();
  const encryptedAccess = encryptSecret(params.accessToken);
  const encryptedRefresh = params.refreshToken ? encryptSecret(params.refreshToken) : null;

  const { data: existing } = await supabase
    .from("store_ad_accounts")
    .select("id, oauth_refresh_token")
    .eq("store_id", params.storeId)
    .eq("platform", "google_ads")
    .maybeSingle();

  const metadataPayload = {
    oauth_connected_via: "one_click_oauth",
    discovered_customers: params.discoveredCustomers,
    scopes_granted: ["https://www.googleapis.com/auth/adwords"],
    connected_at: nowIso,
  };

  if (existing?.id) {
    await supabase
      .from("store_ad_accounts")
      .update({
        account_id: params.primaryCustomerId,
        account_name: params.primaryCustomerName,
        oauth_access_token: encryptedAccess,
        oauth_refresh_token: encryptedRefresh || existing.oauth_refresh_token || null,
        token_expires_at: expiresAtIso,
        status: "connected",
        last_api_sync_at: nowIso,
        metadata: metadataPayload,
        updated_at: nowIso,
      })
      .eq("id", existing.id);
  } else {
    await supabase.from("store_ad_accounts").insert({
      store_id: params.storeId,
      platform: "google_ads",
      account_id: params.primaryCustomerId,
      account_name: params.primaryCustomerName,
      oauth_access_token: encryptedAccess,
      oauth_refresh_token: encryptedRefresh,
      token_expires_at: expiresAtIso,
      status: "connected",
      last_api_sync_at: nowIso,
      metadata: metadataPayload,
    });
  }
}

export async function loadMarketplaceOAuthContext(storeId: string, platform: string) {
  const supabase = getServerClient();
  const [{ data: existingConn }, { data: masterStore }] = await Promise.all([
    supabase
      .from("marketplace_connectors")
      .select("id, external_account_id, account_nickname, refresh_token, settings")
      .eq("store_id", storeId)
      .eq("platform", platform)
      .maybeSingle(),
    supabase
      .from("stores")
      .select("settings")
      .or("slug.eq.waesy-matriz,is_platform_root.eq.true")
      .limit(1)
      .maybeSingle(),
  ]);
  return { existingConn, masterStore };
}

export async function saveMarketplaceOAuthConnection(params: {
  storeId: string;
  platform: string;
  name: string;
  externalAccountId: string | null;
  accountNickname: string | null;
  encAccessToken: string;
  encRefreshToken: string | null;
  tokenExpiresAt: string | null;
  scope: string | null;
  updatedCredentials: Record<string, any>;
  mergedSettings: Record<string, any>;
}) {
  const supabase = getServerClient();
  const { data: savedConnector, error: upsertErr } = await supabase
    .from("marketplace_connectors")
    .upsert(
      {
        store_id: params.storeId,
        platform: params.platform as any,
        name: params.name,
        external_account_id: params.externalAccountId,
        account_nickname: params.accountNickname,
        access_token: params.encAccessToken,
        refresh_token: params.encRefreshToken,
        token_expires_at: params.tokenExpiresAt,
        scope: params.scope,
        credentials: params.updatedCredentials,
        status: "connected",
        settings: params.mergedSettings,
        last_sync_at: new Date().toISOString(),
        sync_status: "idle",
        error_message: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id,platform" },
    )
    .select("id")
    .maybeSingle();

  if (upsertErr) {
    throw new Error(`Erro ao persistir conector conectado: ${upsertErr.message}`);
  }

  if (savedConnector?.id) {
    await supabase.from("marketplace_sync_logs").insert({
      store_id: params.storeId,
      connector_id: savedConnector.id,
      platform: params.platform,
      sync_type: "full",
      direction: "import",
      status: "completed",
      items_processed: 1,
      items_created: 0,
      items_updated: 1,
      items_failed: 0,
      duration_ms: 50,
      errors: [],
      metadata: {
        action: "oauth_connected",
        external_account_id: params.externalAccountId,
        connected_at: new Date().toISOString(),
      },
    });
  }
}

export async function loadGovBrEnvelopeAndCredentials(signingToken: string) {
  const supabase = getServerClient();
  const { data: envelope, error: envErr } = await supabase
    .from("signature_envelopes")
    .select(`
      id, signing_token, signer_name, signer_cpf,
      contract_version:contract_version_id (
        contract:contract_id (id, store_id)
      )
    `)
    .eq("signing_token", signingToken)
    .maybeSingle();

  if (envErr || !envelope) {
    return { envelope: null, credential: null };
  }

  const storeId = (envelope.contract_version as any)?.contract?.store_id;
  let credential: { token_payload: any; is_active: boolean } | null = null;

  if (storeId) {
    const { data: storeCred } = await supabase
      .from("integration_credentials")
      .select("token_payload, is_active")
      .eq("store_id", storeId)
      .eq("provider", "govbr_signature")
      .eq("is_active", true)
      .maybeSingle();
    if (storeCred) credential = storeCred;
  }

  if (!credential) {
    const { data: masterCred } = await supabase
      .from("integration_credentials")
      .select("token_payload, is_active")
      .is("store_id", null)
      .eq("provider", "govbr_signature")
      .eq("is_active", true)
      .maybeSingle();
    if (masterCred) credential = masterCred;
  }

  return { envelope, credential };
}

export async function loadMarketplaceWebhookSecrets(params: {
  platform: string;
  storeId: string | null;
  externalAccountId?: string;
}) {
  const supabase = getServerClient();
  let resolvedStoreId = params.storeId;
  const candidateSecrets: string[] = [];

  let connectorQuery = supabase
    .from("marketplace_connectors")
    .select("store_id, credentials, settings, metadata")
    .eq("platform", params.platform);

  if (resolvedStoreId) {
    connectorQuery = connectorQuery.eq("store_id", resolvedStoreId);
  } else if (params.externalAccountId) {
    connectorQuery = connectorQuery.eq("external_account_id", params.externalAccountId);
  }

  if (resolvedStoreId || params.externalAccountId) {
    const { data: conn } = await connectorQuery.limit(1).maybeSingle();
    if (conn) {
      if (!resolvedStoreId) resolvedStoreId = conn.store_id;
      const topCreds = ((conn.credentials || {}) as Record<string, any>);
      const creds = ((conn.settings as any)?.credentials || {}) as Record<string, any>;
      const connMeta = ((conn.metadata || {}) as Record<string, any>);
      const foundSecrets = [
        connMeta.webhook_secret,
        topCreds.webhook_secret,
        safeDecryptSecret(topCreds.webhook_secret),
        safeDecryptSecret(creds.webhook_secret),
        safeDecryptSecret(creds.client_secret),
        safeDecryptSecret(creds.api_secret),
        safeDecryptSecret(creds.api_key),
        safeDecryptSecret(creds.partner_key),
      ].filter((s): s is string => typeof s === "string" && s.trim().length > 0);
      candidateSecrets.push(...foundSecrets);
    }
  }

  const { data: masterStore } = await supabase
    .from("stores")
    .select("settings")
    .or("slug.eq.waesy-matriz,is_platform_root.eq.true")
    .limit(1)
    .maybeSingle();

  const masterInt = ((masterStore?.settings as any)?.integrations || {}) as Record<string, any>;
  if (params.platform === "mercadolivre" && masterInt.mercadolivre_client_secret) {
    candidateSecrets.push(safeDecryptSecret(masterInt.mercadolivre_client_secret));
  } else if (params.platform === "ifood" && masterInt.ifood_client_secret) {
    candidateSecrets.push(safeDecryptSecret(masterInt.ifood_client_secret));
  } else if (params.platform === "shopee" && masterInt.shopee_partner_key) {
    candidateSecrets.push(safeDecryptSecret(masterInt.shopee_partner_key));
  } else if (params.platform === "bling" && masterInt.bling_client_secret) {
    candidateSecrets.push(safeDecryptSecret(masterInt.bling_client_secret));
  } else if (params.platform === "magalu" && masterInt.magalu_client_secret) {
    candidateSecrets.push(safeDecryptSecret(masterInt.magalu_client_secret));
  }

  return { resolvedStoreId, candidateSecrets };
}
