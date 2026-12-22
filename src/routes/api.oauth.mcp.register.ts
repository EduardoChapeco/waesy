import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { buildAgentApiHeaders } from "@/lib/agentic/agentic-readiness-engine";
import { enforceRateLimit } from "@/lib/rate-limiter";
import {
  isAllowedMcpRedirectUri,
  registerMcpOAuthClient,
} from "@/services/mcp-oauth-provider.server";
import { getServerIdentity } from "@/lib/server-access";

import type {} from "@tanstack/react-start";

const RegisterSchema = z.object({
  client_name: z.string().trim().min(2).max(120),
  redirect_uris: z.array(z.string().url()).min(1).max(10),
  audience: z.enum(["waesy-mcp-tenant", "waesy-mcp-admin"]).default("waesy-mcp-tenant"),
});

/**
 * RFC 7591 Dynamic Client Registration para clientes MCP (Claude, Cursor, ChatGPT, agentes).
 * Registro com `audience: "waesy-mcp-admin"` exige sessão ativa de Platform Admin.
 */
export const Route = createFileRoute("/api/oauth/mcp/register")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        try {
          const clientIp =
            request.headers.get("cf-connecting-ip") ||
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            "unknown";
          try {
            enforceRateLimit(`oauth_dcr:${clientIp}`, "webmcp_tool_call_public");
          } catch {
            return new Response(
              JSON.stringify({
                error: "too_many_requests",
                error_description: "Limite de registros OAuth excedido. Tente novamente em instantes.",
              }),
              { status: 429, headers: buildAgentApiHeaders() },
            );
          }

          const body = await request.json();
          const parsed = RegisterSchema.safeParse(body);
          if (!parsed.success) {
            return new Response(
              JSON.stringify({
                error: "invalid_client_metadata",
                error_description: parsed.error.issues.map((i) => i.message).join("; "),
              }),
              { status: 400, headers: buildAgentApiHeaders() },
            );
          }

          const invalidUris = parsed.data.redirect_uris.filter((u) => !isAllowedMcpRedirectUri(u));
          if (invalidUris.length > 0) {
            return new Response(
              JSON.stringify({
                error: "invalid_redirect_uri",
                error_description:
                  "Apenas redirect_uris HTTPS (ou HTTP loopback localhost/127.0.0.1) são permitidos.",
              }),
              { status: 400, headers: buildAgentApiHeaders() },
            );
          }

          let createdBy: string | null = null;
          if (parsed.data.audience === "waesy-mcp-admin") {
            const identity = await getServerIdentity().catch(() => null);
            const isPlatformAdmin =
              Boolean((identity as any)?.isPlatformAdmin) ||
              ["platform_admin", "master"].includes(String(identity?.role || ""));
            if (!identity?.id || !isPlatformAdmin) {
              return new Response(
                JSON.stringify({
                  error: "access_denied",
                  error_description: "Acesso exclusivo ao Admin Master Global.",
                }),
                { status: 403, headers: buildAgentApiHeaders() },
              );
            }
            createdBy = identity.id;
          }

          const created = await registerMcpOAuthClient({
            clientName: parsed.data.client_name,
            redirectUris: parsed.data.redirect_uris,
            audience: parsed.data.audience,
            createdBy,
          });

          return new Response(
            JSON.stringify({
              client_id: created.client_id,
              client_name: created.client_name,
              redirect_uris: created.redirect_uris,
              audience: created.audience,
              token_endpoint_auth_method: "none",
              grant_types: ["authorization_code", "refresh_token"],
              response_types: ["code"],
            }),
            { status: 201, headers: buildAgentApiHeaders() },
          );
        } catch {
          return new Response(
            JSON.stringify({
              error: "server_error",
              error_description: "Falha no registro de cliente OAuth.",
            }),
            { status: 500, headers: buildAgentApiHeaders() },
          );
        }
      },
      OPTIONS: async () => new Response(null, { status: 204, headers: buildAgentApiHeaders() }),
    },
  },
} as never);
