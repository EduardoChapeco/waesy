import { createFileRoute } from "@tanstack/react-router";
import {
  executeMcpToolCall,
  readMcpResource,
  getMcpPrompt,
  getFilteredMcpToolsForCaller,
  getFilteredMcpResourcesForCaller,
  McpToolCallRequestSchema,
  MCP_TOOLS_MANIFEST,
  MCP_PROMPTS_MANIFEST,
} from "@/services/mcp-server.functions";
import {
  buildAgentApiHeaders,
  buildStructuredApiErrorResponse,
} from "@/lib/agentic/agentic-readiness-engine";
import { AI_TOOLS_RISK_REGISTRY } from "@/registries/ai-tools-risk-registry";
import { isWriteScopeOrAction } from "@/lib/mcp/mcp-policy-engine";
import { extractClientIp } from "@/lib/rate-limiter";

import type {} from "@tanstack/react-start";

function extractInboundMcpAuthToken(request: Request): string | undefined {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const apiKey = request.headers.get("x-api-key") || request.headers.get("x-mcp-token") || "";
  return apiKey.trim() || undefined;
}
export const Route = createFileRoute("/api/mcp/v1/tools/call")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const accept = (request.headers.get("accept") || "").toLowerCase();
        if (accept.includes("text/event-stream")) {
          const sseBody = [
            `event: endpoint`,
            `data: /api/mcp/v1/tools/call`,
            ``,
            `event: message`,
            `data: ${JSON.stringify({
              jsonrpc: "2.0",
              method: "notifications/serverInfo",
              params: {
                name: "Waesy MCP Server",
                version: "2.2.0",
                protocolVersion: "2025-03-26",
              },
            })}`,
            ``,
          ].join("\n");

          return new Response(sseBody, {
            status: 200,
            headers: buildAgentApiHeaders({
              extraHeaders: {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache",
              },
            }),
          });
        }

        return new Response(
          JSON.stringify(
            {
              jsonrpc: "2.0",
              name: "Waesy MCP Server",
              version: "2.2.0",
              protocolVersion: "2025-03-26",
              supportedProtocolVersions: ["2025-03-26", "2024-11-05"],
              transport: "streamable-http",
              endpoint: "/api/mcp/v1/tools/call",
              oauthMetadata: "/api/oauth/mcp/metadata",
              manifest: "/api/webmcp.json",
              openapi: "/api/openapi.json",
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false },
                prompts: { listChanged: false },
              },
              toolsCount: MCP_TOOLS_MANIFEST.length,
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
      POST: async ({ request }: { request: Request }) => {
        try {
          const body = await request.json();
          const inboundAuthToken = extractInboundMcpAuthToken(request);
          const clientIp = extractClientIp(request);

          // 1. Suporte Nativo a JSON-RPC 2.0 (MCP Streamable HTTP Handshake: initialize, tools/list, tools/call, etc.)
          if (body && typeof body === "object" && (body.jsonrpc === "2.0" || typeof body.method === "string")) {
            const rpcId = body.id !== undefined ? body.id : 1;
            const method = String(body.method || "");

            if (method === "initialize") {
              const supportedVersions = ["2025-03-26", "2024-11-05"];
              const requestedVersion =
                typeof body.params?.protocolVersion === "string" &&
                supportedVersions.includes(body.params.protocolVersion)
                  ? body.params.protocolVersion
                  : "2025-03-26";
              return new Response(
                JSON.stringify(
                  {
                    jsonrpc: "2.0",
                    id: rpcId,
                    result: {
                      protocolVersion: requestedVersion,
                      capabilities: {
                        tools: { listChanged: false },
                        resources: { subscribe: false, listChanged: false },
                        prompts: { listChanged: false },
                      },
                      serverInfo: {
                        name: "Waesy MCP Server",
                        version: "2.2.0",
                      },
                      instructions:
                        "Use search_catalog_products, get_store_directory_info, or check_delivery_coverage for public local commerce and verified CNPJ business queries in Brazil.",
                    },
                  },
                  null,
                  2,
                ),
                {
                  status: 200,
                  headers: buildAgentApiHeaders(),
                },
              );
            }

            if (method === "notifications/initialized" || method === "initialized") {
              // Spec MCP Streamable HTTP 2025-03-26: notificações retornam 202 sem corpo JSON-RPC
              return new Response(null, {
                status: 202,
                headers: buildAgentApiHeaders(),
              });
            }

            if (method === "ping") {
              return new Response(
                JSON.stringify({ jsonrpc: "2.0", id: rpcId, result: {} }),
                {
                  status: 200,
                  headers: buildAgentApiHeaders(),
                },
              );
            }

            if (method === "tools/list") {
              const filteredTools = await getFilteredMcpToolsForCaller(inboundAuthToken);
              return new Response(
                JSON.stringify(
                  {
                    jsonrpc: "2.0",
                    id: rpcId,
                    result: {
                      tools: filteredTools.map((t) => {
                        const risk = AI_TOOLS_RISK_REGISTRY[t.name];
                        const isWrite = isWriteScopeOrAction((t as any).requiredScope);
                        const isReadOnly = risk ? risk.riskTier === "READ" : !isWrite;
                        const isDestructive = risk
                          ? risk.riskTier === "IRREVERSIBLE" || risk.riskTier === "FINANCIAL"
                          : false;
                        const isOpenWorld = risk ? risk.riskTier === "EXTERNAL_WRITE" : false;
                        return {
                          name: t.name,
                          description: t.description,
                          inputSchema: t.inputSchema,
                          annotations: {
                            readOnlyHint: isReadOnly,
                            destructiveHint: isDestructive,
                            idempotentHint: t.idempotent ?? isReadOnly,
                            openWorldHint: isOpenWorld,
                          },
                        };
                      }),
                    },
                  },
                  null,
                  2,
                ),
                {
                  status: 200,
                  headers: buildAgentApiHeaders(),
                },
              );
            }

            if (method === "resources/list") {
              const filteredResources = await getFilteredMcpResourcesForCaller(inboundAuthToken);
              return new Response(
                JSON.stringify(
                  {
                    jsonrpc: "2.0",
                    id: rpcId,
                    result: {
                      resources: filteredResources,
                    },
                  },
                  null,
                  2,
                ),
                {
                  status: 200,
                  headers: buildAgentApiHeaders(),
                },
              );
            }

            if (method === "resources/read") {
              const uri = typeof body.params?.uri === "string" ? body.params.uri.trim() : "";
              const storeId = typeof body.params?.storeId === "string" ? body.params.storeId.trim() : undefined;
              if (!uri) {
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      error: {
                        code: -32602,
                        message: "Missing required param 'uri' for resources/read",
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 400,
                    headers: buildAgentApiHeaders(),
                  },
                );
              }
              try {
                const resource = await readMcpResource(uri, storeId, inboundAuthToken);
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      result: {
                        contents: [
                          {
                            uri: resource.uri,
                            mimeType: resource.mimeType,
                            text:
                              typeof resource.content === "string"
                                ? resource.content
                                : JSON.stringify(resource.content),
                          },
                        ],
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 200,
                    headers: buildAgentApiHeaders(),
                  },
                );
              } catch (resErr: any) {
                const msg = resErr?.message || "Falha ao ler recurso MCP.";
                const isUnauthorized = msg.includes("401 Unauthorized") || msg.includes("not authenticated");
                const isForbidden =
                  msg.includes("403 Forbidden") ||
                  msg.includes("Insufficient permissions") ||
                  msg.includes("No active store context");
                const status = isUnauthorized ? 401 : isForbidden ? 403 : 400;
                const code = isUnauthorized ? -32001 : isForbidden ? -32003 : -32602;
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      error: { code, message: msg },
                    },
                    null,
                    2,
                  ),
                  {
                    status,
                    headers: buildAgentApiHeaders(),
                  },
                );
              }
            }

            if (method === "prompts/list") {
              return new Response(
                JSON.stringify(
                  {
                    jsonrpc: "2.0",
                    id: rpcId,
                    result: {
                      prompts: MCP_PROMPTS_MANIFEST,
                    },
                  },
                  null,
                  2,
                ),
                {
                  status: 200,
                  headers: buildAgentApiHeaders(),
                },
              );
            }

            if (method === "prompts/get") {
              const promptName = typeof body.params?.name === "string" ? body.params.name.trim() : "";
              const promptArgs =
                body.params?.arguments && typeof body.params.arguments === "object"
                  ? body.params.arguments
                  : {};
              if (!promptName) {
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      error: {
                        code: -32602,
                        message: "Missing required param 'name' for prompts/get",
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 400,
                    headers: buildAgentApiHeaders(),
                  },
                );
              }
              try {
                const promptData = await getMcpPrompt(promptName, promptArgs);
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      result: {
                        description: promptData.description,
                        messages: [
                          {
                            role: "user",
                            content: {
                              type: "text",
                              text: promptData.prompt,
                            },
                          },
                        ],
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 200,
                    headers: buildAgentApiHeaders(),
                  },
                );
              } catch (promptErr: any) {
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      error: {
                        code: -32602,
                        message: promptErr?.message || "Prompt MCP não encontrado.",
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 400,
                    headers: buildAgentApiHeaders(),
                  },
                );
              }
            }

            if (method === "tools/call") {
              const toolName = body.params?.name || body.params?.tool;
              const toolArgs = body.params?.arguments || {};
              const storeId = body.params?.storeId || toolArgs?.storeId;
              const parsedRpc = McpToolCallRequestSchema.safeParse({
                tool: toolName,
                arguments: toolArgs,
                ...(storeId ? { storeId } : {}),
                ...(inboundAuthToken ? { authToken: inboundAuthToken } : {}),
              });

              if (!parsedRpc.success) {
                return new Response(
                  JSON.stringify(
                    {
                      jsonrpc: "2.0",
                      id: rpcId,
                      error: {
                        code: -32602,
                        message: "Invalid MCP tools/call params",
                        data: parsedRpc.error.issues,
                      },
                    },
                    null,
                    2,
                  ),
                  {
                    status: 400,
                    headers: buildAgentApiHeaders(),
                  },
                );
              }

              const rpcResult = await executeMcpToolCall({ ...parsedRpc.data, clientIp });
              const rpcErrText = rpcResult.status === "error" ? rpcResult.content?.[0]?.text || "" : "";
              const origin = new URL(request.url).origin;
              const isUnauthorized = rpcErrText.includes("401 Unauthorized");
              const isForbidden = rpcErrText.includes("403 Forbidden");
              const isRateLimited = rpcErrText.includes("429") || rpcErrText.includes("Rate Limit Exceeded");
              const rpcHttpStatus = isUnauthorized
                ? 401
                : isForbidden
                  ? 403
                  : isRateLimited
                    ? 429
                    : 200;
              return new Response(
                JSON.stringify(
                  {
                    jsonrpc: "2.0",
                    id: rpcId,
                    result: {
                      content: rpcResult.content,
                      isError: rpcResult.status === "error",
                      structuredContent: rpcResult,
                    },
                  },
                  null,
                  2,
                ),
                {
                  status: rpcHttpStatus,
                  headers: buildAgentApiHeaders(
                    isUnauthorized
                      ? {
                          extraHeaders: {
                            "WWW-Authenticate": `Bearer resource_metadata="${origin}/api/oauth/mcp/metadata"`,
                          },
                        }
                      : undefined,
                  ),
                },
              );
            }

            return new Response(
              JSON.stringify(
                {
                  jsonrpc: "2.0",
                  id: rpcId,
                  error: {
                    code: -32601,
                    message: `Method '${method}' not found. Supported methods: initialize, ping, tools/list, tools/call, resources/list, resources/read, prompts/list, prompts/get.`,
                  },
                },
                null,
                2,
              ),
              {
                status: 400,
                headers: buildAgentApiHeaders(),
              },
            );
          }

          // 2. Suporte Direto REST ({ tool, arguments, storeId }) — token SOMENTE via header
          const rawBodyObj = body && typeof body === "object" ? { ...body } : {};
          delete (rawBodyObj as Record<string, unknown>).authToken;
          const parsed = McpToolCallRequestSchema.safeParse({
            ...rawBodyObj,
            ...(inboundAuthToken ? { authToken: inboundAuthToken } : {}),
          });

          if (!parsed.success) {
            return new Response(
              JSON.stringify(
                {
                  status: "error",
                  error: "Invalid MCP Tool Call Payload",
                  details: parsed.error.issues,
                  hint: "Provide { tool: string, arguments: object } or a valid JSON-RPC 2.0 MCP message.",
                },
                null,
                2,
              ),
              {
                status: 400,
                headers: buildAgentApiHeaders(),
              },
            );
          }

          const result = await executeMcpToolCall({ ...parsed.data, clientIp });
          const isError = result.status === "error";

          let httpStatus = 200;
          const origin = new URL(request.url).origin;
          let extraHeaders: Record<string, string> | undefined;
          if (isError) {
            const errorText = result.content?.[0]?.text || "";
            if (errorText.includes("403 Forbidden") || errorText.includes("multi-tenant")) {
              httpStatus = 403;
            } else if (errorText.includes("401 Unauthorized")) {
              httpStatus = 401;
              extraHeaders = {
                "WWW-Authenticate": `Bearer resource_metadata="${origin}/api/oauth/mcp/metadata"`,
              };
            } else if (errorText.includes("429") || errorText.includes("Rate Limit Exceeded")) {
              httpStatus = 429;
            } else {
              httpStatus = 400;
            }
          }

          return new Response(JSON.stringify(result, null, 2), {
            status: httpStatus,
            headers: buildAgentApiHeaders(extraHeaders ? { extraHeaders } : undefined),
          });
        } catch (err: any) {
          return buildStructuredApiErrorResponse({
            status: 500,
            code: "MCP_DISPATCH_ERROR",
            message: err?.message || "Erro interno ao despachar ferramenta MCP.",
          });
        }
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
