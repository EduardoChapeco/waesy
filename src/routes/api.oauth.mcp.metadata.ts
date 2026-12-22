import { createFileRoute } from "@tanstack/react-router";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import { TENANT_MCP_SCOPE_CATALOG } from "@/services/mcp-oauth-provider.server";

import type {} from "@tanstack/react-start";

/**
 * RFC 8414 + RFC 9728 Metadata do Provedor OAuth 2.1 Tenant-Bound do Waesy MCP.
 * Nota de segurança: anuncia exclusivamente o plano Tenant (`waesy-mcp-tenant`).
 * O plano Admin Master (`/api/mcp/admin/v1`) NÃO é anunciado publicamente.
 */
export const Route = createFileRoute("/api/oauth/mcp/metadata")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const origin = new URL(request.url).origin;
        return new Response(
          JSON.stringify(
            {
              issuer: origin,
              resource: `${origin}/api/mcp/v1/tools/call`,
              authorization_servers: [origin],
              authorization_endpoint: `${origin}/oauth/mcp/authorize`,
              token_endpoint: `${origin}/api/oauth/mcp/token`,
              registration_endpoint: `${origin}/api/oauth/mcp/register`,
              revocation_endpoint: `${origin}/api/oauth/mcp/token`,
              response_types_supported: ["code"],
              grant_types_supported: ["authorization_code", "refresh_token"],
              code_challenge_methods_supported: ["S256"],
              token_endpoint_auth_methods_supported: ["none"],
              bearer_methods_supported: ["header"],
              scopes_supported: TENANT_MCP_SCOPE_CATALOG.map((s) => s.scope),
              audience: "waesy-mcp-tenant",
            },
            null,
            2,
          ),
          {
            status: 200,
            headers: buildAgentApiHeaders(),
          },
        );
      },
    },
  },
} as never);
