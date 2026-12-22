import { createFileRoute } from "@tanstack/react-router";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import {
  exchangeMcpOAuthCodeForTokens,
  refreshMcpOAuthTokens,
  sha256Hex,
} from "@/services/mcp-oauth-provider.server";
import { getServerClient } from "@/lib/supabase";
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limiter";

import type {} from "@tanstack/react-start";

async function parseTokenBody(request: Request): Promise<Record<string, string>> {
  const ct = (request.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/x-www-form-urlencoded")) {
    const text = await request.text();
    const params = new URLSearchParams(text);
    const out: Record<string, string> = {};
    params.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  const json = await request.json().catch(() => ({}));
  return json && typeof json === "object" ? (json as Record<string, string>) : {};
}

/**
 * OAuth 2.1 Token & Revocation Endpoint (PKCE S256 obrigatório).
 * Suporta:
 * - grant_type=authorization_code
 * - grant_type=refresh_token (com rotação)
 * - action=revoke (revogação imediata de access_token ou refresh_token)
 */
export const Route = createFileRoute("/api/oauth/mcp/token")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        try {
          enforceRateLimit(`oauth_mcp_token:${extractClientIp(request)}`, "general");
          const body = await parseTokenBody(request);
          const grantType = String(body.grant_type || "").trim();

          if (body.action === "revoke" || (!grantType && body.token)) {
            const rawToken = String(body.token || "").trim();
            const reqClientId = String(body.client_id || "").trim();
            if (rawToken) {
              const hash = sha256Hex(rawToken);
              const supabase = getServerClient();
              let revokeQuery = (supabase.from("mcp_oauth_tokens") as any)
                .update({ revoked_at: new Date().toISOString() })
                .or(`access_token_hash.eq.${hash},refresh_token_hash.eq.${hash}`);
              if (reqClientId) {
                revokeQuery = revokeQuery.eq("client_id", reqClientId);
              }
              await revokeQuery;
            }
            return new Response(JSON.stringify({ revoked: true }), {
              status: 200,
              headers: buildAgentApiHeaders({ extraHeaders: { "Cache-Control": "no-store" } }),
            });
          }

          if (grantType === "authorization_code") {
            const result = await exchangeMcpOAuthCodeForTokens({
              clientId: String(body.client_id || "").trim(),
              code: String(body.code || "").trim(),
              redirectUri: String(body.redirect_uri || "").trim(),
              codeVerifier: String(body.code_verifier || "").trim(),
            });
            return new Response(JSON.stringify(result), {
              status: 200,
              headers: buildAgentApiHeaders({ extraHeaders: { "Cache-Control": "no-store" } }),
            });
          }

          if (grantType === "refresh_token") {
            const result = await refreshMcpOAuthTokens({
              clientId: String(body.client_id || "").trim(),
              refreshToken: String(body.refresh_token || "").trim(),
            });
            return new Response(JSON.stringify(result), {
              status: 200,
              headers: buildAgentApiHeaders({ extraHeaders: { "Cache-Control": "no-store" } }),
            });
          }

          return new Response(
            JSON.stringify({
              error: "unsupported_grant_type",
              error_description: "Use authorization_code ou refresh_token.",
            }),
            { status: 400, headers: buildAgentApiHeaders() },
          );
        } catch (err: any) {
          const msg = err?.message || "Erro no endpoint OAuth.";
          const isGrant = msg.startsWith("invalid_grant");
          return new Response(
            JSON.stringify({
              error: isGrant ? "invalid_grant" : "server_error",
              error_description: msg,
            }),
            { status: isGrant ? 400 : 500, headers: buildAgentApiHeaders() },
          );
        }
      },
      OPTIONS: async () => new Response(null, { status: 204, headers: buildAgentApiHeaders() }),
    },
  },
} as never);
