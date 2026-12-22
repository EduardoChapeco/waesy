import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { decryptSecret, verifyOAuthState } from "@/lib/crypto-vault.server";
import { sanitizeReturnToPath } from "@/lib/auth-return-path";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import {
  persistGoogleAdsOAuthConnection,
  persistMetaAdsOAuthConnection,
} from "@/services/auth-callbacks.server";

import type {} from "@tanstack/react-start";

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
            // Verify initiating browser session matches state userId / store access
            const caller = await getServerIdentity().catch(() => null);
            if (
              caller?.id &&
              (!decoded.userId || decoded.userId === caller.id)
            ) {
              try {
                assertStoreAccess(caller, ["owner", "admin", "manager"], storeId);
                stateVerified = true;
              } catch {
                stateVerified = false;
              }
            } else {
              stateVerified = false;
            }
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

            await persistMetaAdsOAuthConnection({
              storeId,
              primaryAccountId,
              primaryAccountName,
              primaryPixelId,
              primaryPageId,
              primaryPageAccessToken,
              accessToken,
              expiresInSec,
              webhookSubscribedAt,
              discoveredAccounts,
              discoveredPixels,
              discoveredPages,
              discoveredInstagramAccounts,
            });

            return buildRedirect({
              ads_oauth: "connected",
              platform: "meta_ads",
              accounts_found: String(discoveredAccounts.length),
            });
          }

          // ── FLUXO GOOGLE ADS OAUTH 2.0 + MCP listAccessibleCustomers (v26 + MCC) ──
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

          // Descoberta oficial Google Ads API v26: customers:listAccessibleCustomers
          // Developer tokens foram desativados em 09/09/2026; acesso agora é por projeto Cloud.
          const devToken = resolvedCreds.google.developerToken;
          const discoveredCustomers: Array<{ customerId: string; resourceName: string; descriptiveName: string }> = [];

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

          const primaryCustomerId =
            discoveredCustomers[0]?.customerId || "pending_customer_selection";
          const primaryCustomerName =
            discoveredCustomers[0]?.descriptiveName || "Google Ads Account";

          await persistGoogleAdsOAuthConnection({
            storeId,
            primaryCustomerId,
            primaryCustomerName,
            accessToken,
            refreshToken: refreshToken || null,
            expiresInSec,
            discoveredCustomers,
          });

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
