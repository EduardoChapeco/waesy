import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { encryptSecret, maskSecret, verifyOAuthState } from "@/lib/crypto-vault.server";
import { discoverExternalMcpTools, exchangeMcpOAuthCode } from "@/lib/ai/mcp-client";

import type {} from "@tanstack/react-start";

function sanitizeReturnPath(raw: unknown): string {
  if (typeof raw !== "string") return "/workspace/marketing/anuncios";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\") || trimmed.includes("://")) {
    return "/workspace/marketing/anuncios";
  }
  return trimmed;
}

/**
 * Callback OAuth 2.1 + PKCE para conectores remotos (incluindo Meta Ads MCP https://mcp.facebook.com/ads).
 * Valida state HMAC-SHA256, troca authorization code + code_verifier, cifra tokens em repouso
 * com AES-256-GCM e sincroniza o catalogo de acoes disponiveis.
 */
export const Route = createFileRoute("/api/auth/mcp/callback")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const stateRaw = url.searchParams.get("state") || "";
        const oauthError = url.searchParams.get("error");
        const oauthErrorDesc = url.searchParams.get("error_description");

        const decoded = verifyOAuthState<{
          serverId?: string;
          userId?: string;
          storeId?: string;
          codeVerifier?: string;
          tokenEndpoint?: string;
          clientId?: string;
          returnTo?: string;
          isMetaPreset?: boolean;
        }>(stateRaw);

        const returnTo = sanitizeReturnPath(decoded?.returnTo);
        const redirectWith = (params: Record<string, string>) => {
          const target = new URL(returnTo, url.origin);
          if (target.origin !== url.origin) {
            return Response.redirect(new URL("/workspace/marketing/anuncios", url.origin).toString(), 302);
          }
          for (const [k, v] of Object.entries(params)) {
            target.searchParams.set(k, v);
          }
          return Response.redirect(target.toString(), 302);
        };

        if (oauthError) {
          return redirectWith({ remote_oauth_error: oauthErrorDesc || oauthError });
        }

        if (!decoded?.serverId || !decoded?.userId || !decoded?.codeVerifier || !decoded?.tokenEndpoint || !code) {
          return redirectWith({ remote_oauth_error: "Estado de autorizacao invalido ou expirado." });
        }

        const supabase = getServerClient();
        const redirectUri = new URL("/api/auth/mcp/callback", url.origin).toString();

        try {
          let clientSecret: string | null = null;
          if (decoded.isMetaPreset && decoded.storeId) {
            const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
            const creds = await resolveMarketingCredentials(supabase, decoded.storeId).catch(() => null);
            clientSecret = creds?.meta?.appSecret || null;
          }

          const exchanged = await exchangeMcpOAuthCode({
            tokenEndpoint: decoded.tokenEndpoint,
            code,
            redirectUri,
            codeVerifier: decoded.codeVerifier,
            clientId: decoded.clientId || null,
            clientSecret,
          });

          const expiresAtIso = exchanged.expiresInSeconds
            ? new Date(Date.now() + exchanged.expiresInSeconds * 1000).toISOString()
            : null;

          const { data: srvRow } = await (supabase as any)
            .from("ai_mcp_servers")
            .select("id, endpoint_url, transport")
            .eq("id", decoded.serverId)
            .eq("user_id", decoded.userId)
            .maybeSingle();

          if (!srvRow?.id) {
            return redirectWith({ remote_oauth_error: "Conector remoto nao encontrado." });
          }

          let toolsManifest: any[] = [];
          let healthStatus: "healthy" | "degraded" | "error" = "healthy";
          let lastError: string | null = null;
          try {
            toolsManifest = await discoverExternalMcpTools({
              endpointUrl: String(srvRow.endpoint_url),
              transport: srvRow.transport || "streamable_http",
              authType: "oauth2_pkce",
              secret: exchanged.accessToken,
            });
            healthStatus = toolsManifest.length > 0 ? "healthy" : "degraded";
          } catch (syncErr: any) {
            healthStatus = "degraded";
            lastError = syncErr?.message || "Conectado, aguardando primeira sincronizacao de catalogo.";
          }

          await (supabase as any)
            .from("ai_mcp_servers")
            .update({
              encrypted_secret: encryptSecret(exchanged.accessToken),
              key_hint: maskSecret(exchanged.accessToken),
              ...(exchanged.refreshToken
                ? { encrypted_refresh_token: encryptSecret(exchanged.refreshToken) }
                : {}),
              token_expires_at: expiresAtIso,
              tools_manifest: toolsManifest,
              tool_count: toolsManifest.length,
              health_status: healthStatus,
              last_error: lastError,
              last_synced_at: new Date().toISOString(),
              is_active: true,
            })
            .eq("id", decoded.serverId)
            .eq("user_id", decoded.userId);

          return redirectWith({
            remote_oauth_connected: "1",
            tools_count: String(toolsManifest.length),
          });
        } catch (err: any) {
          return redirectWith({
            remote_oauth_error: err?.message || "Falha ao concluir autenticacao OAuth 2.1.",
          });
        }
      },
    },
  },
} as never);
