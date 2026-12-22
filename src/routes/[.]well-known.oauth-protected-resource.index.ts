import { createFileRoute } from "@tanstack/react-router";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import { TENANT_MCP_SCOPE_CATALOG } from "@/services/mcp-oauth-provider.server";

import type {} from "@tanstack/react-start";

/**
 * RFC 9728 OAuth 2.0 Protected Resource Metadata (/.well-known/oauth-protected-resource).
 * Index route so sibling sub-paths (e.g. /api/mcp/v1/chatgpt) never inherit a parent handler.
 */
export const Route = createFileRoute("/.well-known/oauth-protected-resource/")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const origin = new URL(request.url).origin;
        return new Response(
          JSON.stringify(
            {
              resource: `${origin}/api/mcp/v1/tools/call`,
              authorization_servers: [origin],
              bearer_methods_supported: ["header"],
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
