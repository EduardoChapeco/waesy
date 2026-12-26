import { createFileRoute } from "@tanstack/react-router";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";

import { matchMcpScope } from "@/lib/mcp/mcp-policy-engine";
import { resolveMcpOAuthAccessToken } from "@/services/mcp-oauth-provider.server";
import {
  ADMIN_MCP_TOOL_REGISTRY,
  getAdminMcpToolByName,
} from "@/registries/mcp-admin-tool-registry";

import type {} from "@tanstack/react-start";

function extractBearerToken(request: Request): string | undefined {
  const auth = request.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return undefined;
}

/**
 * Resolve estritamente identidade de Admin Master Global.
 * Fail-closed absoluto: qualquer usuário sem `platform_admin`/`master` ou token de audiência errada
 * retorna `null` e recebe 403 imediato antes mesmo do handshake MCP.
 */
async function resolveStrictAdminMcpCaller(request: Request): Promise<{
  actorId: string;
  actorRole: string;
  authVia: "oauth_admin" | "cookie_session";
  scopes: string[];
  oauthClientId?: string;
} | null> {
  const bearer = extractBearerToken(request);
  if (bearer) {
    // Rejeita matematicamente qualquer token que não seja `waesy-mcp-admin`
    const oauthAdmin = await resolveMcpOAuthAccessToken(bearer, "waesy-mcp-admin");
    if (!oauthAdmin || !oauthAdmin.isPlatformAdmin) return null;
    return {
      actorId: oauthAdmin.id,
      actorRole: oauthAdmin.role,
      authVia: "oauth_admin",
      scopes: oauthAdmin.mcpScopes,
      oauthClientId: oauthAdmin.oauthClientId,
    };
  }

  try {
    const session = await getServerIdentity();
    const isAdmin =
      Boolean((session as any)?.isPlatformAdmin) ||
      ["platform_admin", "master"].includes(String(session?.role || ""));
    if (!session?.id || !isAdmin) return null;
    return {
      actorId: session.id,
      actorRole: String(session.role),
      authVia: "cookie_session",
      scopes: ["admin:read", "admin:plans:write", "admin:tenants:write", "admin:cms:write", "admin:security:write"],
    };
  } catch {
    return null;
  }
}

function buildAdminHeaders(request?: Request): Record<string, string> {
  const origin = request ? request.headers.get("origin") : null;
  const reqOrigin = request ? new URL(request.url).origin : null;
  const allowOrigin = origin && reqOrigin && origin === reqOrigin ? origin : "";
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
    ...(allowOrigin
      ? {
          "Access-Control-Allow-Origin": allowOrigin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, MCP-Protocol-Version",
          "Access-Control-Allow-Credentials": "true",
        }
      : {}),
  };
}

function isSameOriginCookieRequest(request: Request): boolean {
  const secFetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const origin = request.headers.get("origin");
  if (!origin) {
    return secFetchSite === "same-origin";
  }
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function forbiddenResponse(request?: Request): Response {
  return new Response(
    JSON.stringify({
      error: "forbidden",
      message: "Acesso negado.",
    }),
    { status: 403, headers: buildAdminHeaders(request) },
  );
}

async function logAdminMcpAudit(params: {
  actorId: string;
  authVia: string;
  oauthClientId?: string;
  tool: string;
  status: "success" | "error";
  durationMs: number;
  error?: string;
}) {
  try {
    const supabase = getServerClient();
    await supabase.from("system_audit_logs").insert({
      severity: params.status === "success" ? "INFO" : "WARN",
      subsystem: "mcp_admin",
      route: "/api/mcp/admin/v1",
      message: `Admin MCP: ${params.tool} (${params.status})`,
      error_payload: {
        actorId: params.actorId,
        authVia: params.authVia,
        oauthClientId: params.oauthClientId || null,
        tool: params.tool,
        status: params.status,
        durationMs: params.durationMs,
        error: params.error || null,
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    // Telemetria não bloqueia execução
  }
}

/**
 * Servidor MCP Exclusivo do Admin Master Global (`/api/mcp/admin/v1`).
 * Não é anunciado em `/api/webmcp.json`. Exige `platform_admin`/`master` em TODAS as requisições.
 */
export const Route = createFileRoute("/api/mcp/admin/v1")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const caller = await resolveStrictAdminMcpCaller(request);
        if (!caller) return forbiddenResponse(request);
        if (caller.authVia === "cookie_session" && !isSameOriginCookieRequest(request)) {
          return forbiddenResponse(request);
        }

        return new Response(
          JSON.stringify(
            {
              jsonrpc: "2.0",
              name: "Waesy Admin Master MCP Server",
              version: "1.0.0",
              protocolVersion: "2025-03-26",
              audience: "waesy-mcp-admin",
              toolsCount: ADMIN_MCP_TOOL_REGISTRY.length,
            },
            null,
            2,
          ),
          { status: 200, headers: buildAdminHeaders(request) },
        );
      },
      POST: async ({ request }: { request: Request }) => {
        const caller = await resolveStrictAdminMcpCaller(request);
        if (!caller) return forbiddenResponse(request);
        if (caller.authVia === "cookie_session" && !isSameOriginCookieRequest(request)) {
          return forbiddenResponse(request);
        }

        const { enforceRateLimit } = await import("@/lib/rate-limiter");
        try {
          enforceRateLimit(`mcp_admin:${caller.actorId}`, "webmcp_tool_call_staff", {
            maxAllowed: 30,
          });
        } catch {
          return new Response(
            JSON.stringify({ jsonrpc: "2.0", error: { code: -32029, message: "Rate limit exceeded" } }),
            { status: 429, headers: buildAdminHeaders(request) },
          );
        }

        // Verifica kill-switch global de Admin MCP (sessão cookie pode sempre reativar)
        if (caller.authVia === "oauth_admin") {
          const supabase = getServerClient();
          const { data: ctrl } = await (supabase.from("mcp_global_controls") as any)
            .select("admin_mcp_enabled")
            .eq("id", "global")
            .maybeSingle();
          if (ctrl && ctrl.admin_mcp_enabled === false) {
            return forbiddenResponse();
          }
        }

        const body = await request.json().catch(() => ({}));
        const rpcId = body?.id !== undefined ? body.id : 1;
        const method = String(body?.method || "");

        if (method === "initialize") {
          return new Response(
            JSON.stringify(
              {
                jsonrpc: "2.0",
                id: rpcId,
                result: {
                  protocolVersion: body?.params?.protocolVersion || "2025-03-26",
                  capabilities: { tools: { listChanged: false } },
                  serverInfo: {
                    name: "Waesy Admin Master MCP Server",
                    version: "1.0.0",
                  },
                },
              },
              null,
              2,
            ),
            { status: 200, headers: buildAdminHeaders(request) },
          );
        }

        if (method === "ping" || method === "notifications/initialized" || method === "initialized") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: rpcId, result: {} }), {
            status: 200,
            headers: buildAdminHeaders(request),
          });
        }

        if (method === "tools/list") {
          const allowedTools = ADMIN_MCP_TOOL_REGISTRY.filter((t) =>
            matchMcpScope(caller.scopes, t.requiredScope),
          );
          return new Response(
            JSON.stringify(
              {
                jsonrpc: "2.0",
                id: rpcId,
                result: {
                  tools: allowedTools.map((t) => ({
                    name: t.name,
                    description: t.description,
                    inputSchema: t.inputSchema,
                    annotations: {
                      readOnlyHint: t.readOnlyHint,
                      destructiveHint: t.destructiveHint,
                      idempotentHint: t.readOnlyHint,
                      openWorldHint: false,
                    },
                  })),
                },
              },
              null,
              2,
            ),
            { status: 200, headers: buildAdminHeaders(request) },
          );
        }

        if (method === "tools/call") {
          const start = Date.now();
          const toolName = String(body?.params?.name || body?.params?.tool || "").trim();
          const toolArgs = body?.params?.arguments || {};
          const tool = getAdminMcpToolByName(toolName);

          if (!tool) {
            return new Response(
              JSON.stringify({
                jsonrpc: "2.0",
                id: rpcId,
                error: { code: -32601, message: `Admin tool "${toolName}" não encontrada.` },
              }),
              { status: 404, headers: buildAdminHeaders(request) },
            );
          }

          if (!matchMcpScope(caller.scopes, tool.requiredScope)) {
            await logAdminMcpAudit({
              actorId: caller.actorId,
              authVia: caller.authVia,
              oauthClientId: caller.oauthClientId,
              tool: toolName,
              status: "error",
              durationMs: Date.now() - start,
              error: `Missing scope ${tool.requiredScope}`,
            });
            return forbiddenResponse();
          }

          const parsed = tool.inputZodSchema.safeParse(toolArgs);
          if (!parsed.success) {
            return new Response(
              JSON.stringify({
                jsonrpc: "2.0",
                id: rpcId,
                error: {
                  code: -32602,
                  message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
                },
              }),
              { status: 400, headers: buildAdminHeaders(request) },
            );
          }

          try {
            const output = await tool.handler(parsed.data, {
              actorId: caller.actorId,
              actorRole: caller.actorRole,
              authVia: caller.authVia,
              oauthClientId: caller.oauthClientId,
            });
            await logAdminMcpAudit({
              actorId: caller.actorId,
              authVia: caller.authVia,
              oauthClientId: caller.oauthClientId,
              tool: toolName,
              status: "success",
              durationMs: Date.now() - start,
            });
            return new Response(
              JSON.stringify(
                {
                  jsonrpc: "2.0",
                  id: rpcId,
                  result: {
                    content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
                    isError: false,
                    structuredContent: output,
                  },
                },
                null,
                2,
              ),
              { status: 200, headers: buildAdminHeaders(request) },
            );
          } catch (err: any) {
            await logAdminMcpAudit({
              actorId: caller.actorId,
              authVia: caller.authVia,
              oauthClientId: caller.oauthClientId,
              tool: toolName,
              status: "error",
              durationMs: Date.now() - start,
              error: err?.message,
            });
            return new Response(
              JSON.stringify({
                jsonrpc: "2.0",
                id: rpcId,
                result: {
                  content: [{ type: "text", text: err?.message || "Erro na ferramenta Admin MCP." }],
                  isError: true,
                },
              }),
              { status: 200, headers: buildAdminHeaders(request) },
            );
          }
        }

        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpcId,
            error: { code: -32601, message: `Method '${method}' not found.` },
          }),
          { status: 400, headers: buildAdminHeaders(request) },
        );
      },
      OPTIONS: async ({ request }: { request: Request }) =>
        new Response(null, { status: 204, headers: buildAdminHeaders(request) }),
    },
  },
} as never);
