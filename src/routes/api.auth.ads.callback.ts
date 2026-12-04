import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { encryptSecret, decryptSecret, verifyOAuthState } from "@/lib/crypto-vault.server";

import type {} from "@tanstack/react-start";

function sanitizeReturnToPath(raw: unknown): string {
  if (typeof raw !== "string") return "/workspace/marketing/anuncios";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\") || trimmed.includes("://")) {
    return "/workspace/marketing/anuncios";
  }
  return trimmed;
}

/**
 * Rota Oficial de Callback OAuth 2.0 One-Click para Meta Ads (Facebook/Instagram) e Google Ads
 * - Suporta troca automática por Long-Lived Token (Meta 60 dias) e Offline Refresh Token (Google Ads).
 * - Valida state assinado via HMAC-SHA256 (anti-CSRF / anti-account-takeover) e sanitiza redirecionamento.
 * - Executa descoberta imediata de Contas de Anúncio (`me/adaccounts` e `customers:listAccessibleCustomers`)
 *   e Pixels (`adspixels`), persistindo os tokens criptografados com AES-256-GCM em `store_ad_accounts`.
 */
export const Route = createFileRoute("/api/auth/ads/callback")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const stateRaw = url.searchParams.get("state") || "";
        const oauthError = url.searchParams.get("error");
        const oauthErrorDesc = url.searchParams.get("error_description");

        let storeId: string | null = null;
        let platform: "meta_ads" | "google_ads" = "meta_ads";
        let returnTo = "/workspace/marketing/anuncios";
        let stateVerified = false;

        if (stateRaw) {
          const decoded = verifyOAuthState<{ storeId?: string; userId?: string; platform?: string; returnTo?: string }>(stateRaw);
          if (decoded?.storeId) {
            storeId = String(decoded.storeId);
            if (decoded.platform === "google_ads" || decoded.platform === "meta_ads") {
              platform = decoded.platform;
            }
            returnTo = sanitizeReturnToPath(decoded.returnTo);
            stateVerified = true;
          }
        }

        const buildRedirect = (params: Record<string, string>) => {
          const target = new URL(sanitizeReturnToPath(returnTo), url.origin);
          if (target.origin !== url.origin) {
            return Response.redirect(new URL("/workspace/marketing/anuncios", url.origin).toString(), 302);
          }
          for (const [k, v] of Object.entries(params)) {
            target.searchParams.set(k, v);
          }
          return Response.redirect(target.toString(), 302);
        };

        if (oauthError) {
          return buildRedirect({
            ads_oauth_error: oauthErrorDesc || oauthError,
            platform,
          });
        }

        if (!stateVerified || !code || !storeId) {
          return buildRedirect({
            ads_oauth_error: "Estado OAuth inválido, expirado ou código de autorização ausente.",
            platform,
          });
        }

        try {
          const supabase = getServerClient();
          const redirectUri = new URL("/api/auth/ads/callback", url.origin).toString();
          const {
            buildGoogleAdsHeaders,
            GOOGLE_ADS_API_VERSION,
            META_GRAPH_API_VERSION,
            resolveMarketingCredentials,
            subscribeMetaPageLeadgenWebhook,
          } = await import("@/services/marketing-credentials.server");
          const resolvedCreds = await resolveMarketingCredentials(supabase, storeId);

          if (platform === "meta_ads") {
            const metaClientId = resolvedCreds.meta.appId;
            const metaClientSecret = resolvedCreds.meta.appSecret;

            if (!metaClientId || !metaClientSecret) {
              return buildRedirect({
                ads_oauth_error: "App ID / App Secret da Meta não configurados no servidor.",
                platform: "meta_ads",
              });
            }

            // 1. Troca code por short-lived access_token
            const tokenUrl = new URL(`https://graph.facebook.com/${META_GRAPH_API_VERSION}/oauth/access_token`);
            tokenUrl.searchParams.set("client_id", metaClientId);
            tokenUrl.searchParams.set("redirect_uri", redirectUri);
            tokenUrl.searchParams.set("client_secret", metaClientSecret);
            tokenUrl.searchParams.set("code", code);

            const tokenRes = await fetch(tokenUrl.toString());
            const tokenJson = await tokenRes.json().catch(() => ({}));
            if (!tokenRes.ok || !tokenJson?.access_token) {
              return buildRedirect({
                ads_oauth_error: tokenJson?.error?.message || "Falha ao trocar código OAuth na Meta.",
                platform: "meta_ads",
              });
            }

            let accessToken = String(tokenJson.access_token);
            let expiresInSec = Number(tokenJson.expires_in) || 5184000;

            // 2. Troca por Long-Lived Token (60 dias)
            try {
              const longUrl = new URL(`https://graph.facebook.com/${META_GRAPH_API_VERSION}/oauth/access_token`);
              longUrl.searchParams.set("grant_type", "fb_exchange_token");
              longUrl.searchParams.set("client_id", metaClientId);
              longUrl.searchParams.set("client_secret", metaClientSecret);
              longUrl.searchParams.set("fb_exchange_token", accessToken);
              const longRes = await fetch(longUrl.toString());
              const longJson = await longRes.json().catch(() => ({}));
              if (longRes.ok && longJson?.access_token) {
                accessToken = String(longJson.access_token);
                expiresInSec = Number(longJson.expires_in) || 5184000;
              }
            } catch {
              // Mantém token inicial se exchange falhar
            }

            // 3. Descoberta automática de Contas de Anúncio (me/adaccounts), Pixels, Páginas e Webhook Lead Ads
            const discoveredAccounts: Array<{ id: string; accountId: string; name: string; currency: string; status: number }> = [];
            let primaryAccountId = "";
            let primaryAccountName = "Meta Business Ads";
            let primaryPixelId: string | null = null;
            let primaryPageId: string | null = null;
            let primaryPageAccessToken = "";
            let webhookSubscribedAt: string | null = null;
            const discoveredPixels: Array<{ id: string; name: string }> = [];
            const discoveredPages: Array<{ id: string; name: string }> = [];
            const discoveredInstagramAccounts: Array<{ pageId: string; pageName: string; igId: string; igUsername?: string }> = [];

            try {
              const adAccRes = await fetch(
                `https://graph.facebook.com/${META_GRAPH_API_VERSION}/me/adaccounts?fields=id,account_id,name,currency,account_status&limit=25&access_token=${encodeURIComponent(accessToken)}`
              );
              const adAccJson = await adAccRes.json().catch(() => ({}));
              const list = Array.isArray(adAccJson?.data) ? adAccJson.data : [];
              for (const item of list) {
                const cleanId = String(item.account_id || item.id || "").replace(/^act_/, "");
                if (!cleanId) continue;
                discoveredAccounts.push({
                  id: `act_${cleanId}`,
                  accountId: cleanId,
                  name: String(item.name || `Conta ${cleanId}`),
                  currency: String(item.currency || "BRL"),
                  status: Number(item.account_status || 1),
                });
              }

              if (discoveredAccounts.length > 0) {
                const activeAcc = discoveredAccounts.find((a) => a.status === 1) || discoveredAccounts[0];
                primaryAccountId = `act_${activeAcc.accountId}`;
                primaryAccountName = activeAcc.name;

                // Busca Pixels da conta principal
                const pixRes = await fetch(
                  `https://graph.facebook.com/${META_GRAPH_API_VERSION}/act_${activeAcc.accountId}/adspixels?fields=id,name&limit=10&access_token=${encodeURIComponent(accessToken)}`
                );
                const pixJson = await pixRes.json().catch(() => ({}));
                if (Array.isArray(pixJson?.data)) {
                  for (const px of pixJson.data) {
                    if (px?.id) {
                      discoveredPixels.push({ id: String(px.id), name: String(px.name || `Pixel ${px.id}`) });
                    }
                  }
                  if (discoveredPixels.length > 0) {
                    primaryPixelId = discoveredPixels[0].id;
                  }
                }
              }

              // Busca Páginas (com Page Access Token para Lead Ads) e Contas do Instagram Business vinculadas
              const pagesRes = await fetch(
                `https://graph.facebook.com/${META_GRAPH_API_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=25&access_token=${encodeURIComponent(accessToken)}`
              );
              const pagesJson = await pagesRes.json().catch(() => ({}));
              if (Array.isArray(pagesJson?.data)) {
                for (const pg of pagesJson.data) {
                  if (pg?.id) {
                    discoveredPages.push({ id: String(pg.id), name: String(pg.name || "Página") });
                    if (!primaryPageId) {
                      primaryPageId = String(pg.id);
                      primaryPageAccessToken = typeof pg.access_token === "string" ? pg.access_token.trim() : "";
                    }
                  }
                  if (pg?.instagram_business_account?.id) {
                    discoveredInstagramAccounts.push({
                      pageId: String(pg.id),
                      pageName: String(pg.name || "Página"),
                      igId: String(pg.instagram_business_account.id),
                      igUsername: pg.instagram_business_account.username,
                    });
                  }
                }
              }

              // Inscreve automaticamente a Página principal no webhook `leadgen` (Meta Lead Ads)
              if (primaryPageId && (primaryPageAccessToken || accessToken)) {
                const subRes = await subscribeMetaPageLeadgenWebhook({
                  pageId: primaryPageId,
                  pageAccessToken: primaryPageAccessToken || accessToken,
                });
                if (subRes.subscribed) {
                  webhookSubscribedAt = new Date().toISOString();
                }
              }
            } catch (discErr) {
              console.warn("[ads-oauth:meta] Aviso na descoberta automática de contas:", discErr);
            }

            if (!primaryAccountId) {
              primaryAccountId = "act_pending_selection";
            }

            const nowIso = new Date().toISOString();
            const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();
            const encryptedToken = encryptSecret(accessToken);
            const encryptedPageToken = primaryPageAccessToken ? encryptSecret(primaryPageAccessToken) : null;

            const { data: existing } = await supabase
              .from("store_ad_accounts")
              .select("id")
              .eq("store_id", storeId)
              .eq("platform", "meta_ads")
              .maybeSingle();

            const metadataPayload = {
              oauth_connected_via: "one_click_oauth",
              discovered_accounts: discoveredAccounts,
              discovered_pixels: discoveredPixels,
              discovered_pages: discoveredPages,
              discovered_instagram_accounts: discoveredInstagramAccounts,
              primary_page_id: primaryPageId,
              ...(encryptedPageToken ? { page_access_token_encrypted: encryptedPageToken } : {}),
              ...(webhookSubscribedAt ? { webhook_subscribed_at: webhookSubscribedAt } : {}),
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
              account_id: primaryAccountId,
              account_name: primaryAccountName,
              oauth_access_token: encryptedToken,
              token_expires_at: expiresAtIso,
              pixel_id: primaryPixelId,
              status: "connected",
              last_api_sync_at: nowIso,
              metadata: metadataPayload,
              updated_at: nowIso,
              ...(primaryPageId ? { page_id: primaryPageId } : {}),
              ...(encryptedPageToken ? { page_access_token_encrypted: encryptedPageToken } : {}),
              ...(webhookSubscribedAt ? { webhook_subscribed_at: webhookSubscribedAt } : {}),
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
              const insPayload = { store_id: storeId, platform: "meta_ads", ...metaSaveRow };
              const ins = await (supabase.from("store_ad_accounts") as any).insert(insPayload);
              if (ins?.error && /column|schema/i.test(ins.error.message || "")) {
                delete (insPayload as any).page_id;
                delete (insPayload as any).page_access_token_encrypted;
                delete (insPayload as any).webhook_subscribed_at;
                await supabase.from("store_ad_accounts").insert(insPayload);
              }
            }

            // Sincroniza page_id e page_access_token em integration_credentials (meta_ads) para roteamento do webhook Lead Ads
            if (primaryPageId) {
              await supabase
                .from("integration_credentials")
                .upsert(
                  {
                    store_id: storeId,
                    provider: "meta_ads",
                    token_payload: {
                      account_id: primaryAccountId,
                      page_id: primaryPageId,
                      ...(primaryPixelId ? { pixel_id: primaryPixelId } : {}),
                    },
                    public_metadata: {
                      account_id: primaryAccountId,
                      page_id: primaryPageId,
                      ...(primaryPixelId ? { pixel_id: primaryPixelId } : {}),
                    },
                    secret_payload_encrypted: encryptSecret(
                      JSON.stringify({
                        access_token: accessToken,
                        ...(primaryPageAccessToken ? { page_access_token: primaryPageAccessToken } : {}),
                      }),
                    ),
                    is_active: true,
                    updated_at: nowIso,
                  },
                  { onConflict: "store_id, provider" },
                )
                .then(() => null, () => null);
            }

            return buildRedirect({
              ads_oauth: "connected",
              platform: "meta_ads",
              accounts_found: String(discoveredAccounts.length),
            });
          }

          // ── FLUXO GOOGLE ADS OAUTH 2.0 + MCP listAccessibleCustomers (v19 + MCC) ──
          const googleClientId = resolvedCreds.google.clientId;
          const googleClientSecret = resolvedCreds.google.clientSecret;

          if (!googleClientId || !googleClientSecret) {
            return buildRedirect({
              ads_oauth_error: "Client ID / Client Secret do Google Ads não configurados no servidor.",
              platform: "google_ads",
            });
          }

          const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              code,
              client_id: googleClientId,
              client_secret: googleClientSecret,
              redirect_uri: redirectUri,
              grant_type: "authorization_code",
            }).toString(),
          });

          const tokenJson = await tokenRes.json().catch(() => ({}));
          if (!tokenRes.ok || !tokenJson?.access_token) {
            return buildRedirect({
              ads_oauth_error: tokenJson?.error_description || tokenJson?.error || "Falha ao trocar código OAuth no Google Ads.",
              platform: "google_ads",
            });
          }

          const accessToken = String(tokenJson.access_token);
          const refreshToken = tokenJson.refresh_token ? String(tokenJson.refresh_token) : null;
          const expiresInSec = Number(tokenJson.expires_in) || 3600;

          // Descoberta oficial Google Ads API v19: customers:listAccessibleCustomers
          const devToken = resolvedCreds.google.developerToken;
          const discoveredCustomers: Array<{ customerId: string; resourceName: string; descriptiveName: string }> = [];

          if (devToken) {
            try {
              const listRes = await fetch(
                `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
                {
                  method: "GET",
                  headers: buildGoogleAdsHeaders({
                    accessToken,
                    developerToken: devToken,
                    loginCustomerId: resolvedCreds.google.loginCustomerId,
                  }),
                }
              );
              const listJson = await listRes.json().catch(() => ({}));
              const resourceNames: string[] = Array.isArray(listJson?.resourceNames)
                ? listJson.resourceNames
                : [];

              for (const rName of resourceNames) {
                const cid = String(rName).replace(/^customers\//, "").replace(/\D/g, "");
                if (!cid) continue;
                discoveredCustomers.push({
                  customerId: cid,
                  resourceName: rName,
                  descriptiveName: `Google Ads (${cid.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")})`,
                });
              }
            } catch (gErr) {
              console.warn("[ads-oauth:google] Aviso ao listar accessible customers:", gErr);
            }
          }

          const primaryCustomerId =
            discoveredCustomers[0]?.customerId || "pending_customer_selection";
          const primaryCustomerName =
            discoveredCustomers[0]?.descriptiveName || "Google Ads Account";

          const nowIso = new Date().toISOString();
          const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();
          const encryptedAccess = encryptSecret(accessToken);
          const encryptedRefresh = refreshToken ? encryptSecret(refreshToken) : null;

          const { data: existing } = await supabase
            .from("store_ad_accounts")
            .select("id, oauth_refresh_token")
            .eq("store_id", storeId)
            .eq("platform", "google_ads")
            .maybeSingle();

          const metadataPayload = {
            oauth_connected_via: "one_click_oauth",
            discovered_customers: discoveredCustomers,
            scopes_granted: ["https://www.googleapis.com/auth/adwords"],
            connected_at: nowIso,
          };

          if (existing?.id) {
            await supabase
              .from("store_ad_accounts")
              .update({
                account_id: primaryCustomerId,
                account_name: primaryCustomerName,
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
              store_id: storeId,
              platform: "google_ads",
              account_id: primaryCustomerId,
              account_name: primaryCustomerName,
              oauth_access_token: encryptedAccess,
              oauth_refresh_token: encryptedRefresh,
              token_expires_at: expiresAtIso,
              status: "connected",
              last_api_sync_at: nowIso,
              metadata: metadataPayload,
            });
          }

          return buildRedirect({
            ads_oauth: "connected",
            platform: "google_ads",
            accounts_found: String(discoveredCustomers.length),
          });
        } catch (err: any) {
          console.error("[api.auth.ads.callback] Erro fatal OAuth Ads:", err);
          return buildRedirect({
            ads_oauth_error: err?.message || "Erro interno ao finalizar OAuth de anúncios.",
            platform,
          });
        }
      },
    },
  },
} as never);
