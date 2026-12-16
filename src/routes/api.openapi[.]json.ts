import { createFileRoute } from "@tanstack/react-router";
import { MCP_TOOLS_MANIFEST } from "@/services/mcp-server.functions";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import { buildOpenApiDocument } from "@/lib/agentic/openapi-catalog";

import type {} from "@tanstack/react-start";
export const Route = createFileRoute("/api/openapi.json")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const openapiSpec = buildOpenApiDocument(url.origin, MCP_TOOLS_MANIFEST.length);

        return new Response(JSON.stringify(openapiSpec, null, 2), {
          status: 200,
          headers: buildAgentApiHeaders({
            extraHeaders: {
              "Cache-Control": "public, max-age=3600",
            },
          }),
        });
      },
      OPTIONS: async () => {
        return new Response(null, {
          status: 204,
          headers: buildAgentApiHeaders(),
        });
      },
    },
  },
} as never)
