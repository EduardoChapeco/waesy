import { createFileRoute } from "@tanstack/react-router";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import { TENANT_MCP_SCOPE_CATALOG } from "@/services/mcp-oauth-provider.server";

import type {} from "@tanstack/react-start";

/**
 * RFC 8414 OAuth 2.0 Authorization Server Metadata (/.well-known/oauth-authorization-server).
 * Anuncia exclusivamente o servidor Tenant (`waesy-mcp-tenant`).
 */
export const Route = createFileRoute("/.well-known/oauth-authorization-server")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const origin = new URL(request.url).origin;
        return new Response(
          JSON.stringify(
            {
              issuer: origin,
              authorization_endpoint: `${origin}/oauth/mcp/authorize`,
              token_endpoint: `${origin}/api/oauth/mcp/token`,
              registration_endpoint: `${origin}/api/oauth/mcp/register`,
              revocation_endpoint: `${origin}/api/oauth/mcp/token`,
              response_types_supported: ["code"],
              grant_types_supported: ["authorization_code", "refresh_token"],
              code_challenge_methods_supported: ["S256"],
              token_endpoint_auth_methods_supported: ["none"],
              scopes_supported: TENANT_MCP_SCOPE_CATALOG.map((s) => s.scope),
            },
            null,
            2,
          ),
          { status: 200, headers: buildAgentApiHeaders() },
        );
      },
      OPTIONS: async () => new Response(null, { status: 204, headers: buildAgentApiHeaders() }),
    },
  },
} as never);
