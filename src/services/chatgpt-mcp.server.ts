import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getEnvVar } from "@/lib/env";
import { getAnonServerClient, getServerClient } from "@/lib/supabase";
import { enforceRateLimit } from "@/lib/rate-limiter";
import { resolveStoreWorkspaceCapabilities } from "@/lib/architecture/module-plan-governance";
import { getMcpToolByName } from "@/registries/mcp-tool-registry";
import { evaluateMcpToolPolicy } from "@/lib/mcp/mcp-policy-engine";
import {
  loadEffectiveStoreMcpPolicy,
  recordStoreMcpUsage,
} from "@/services/mcp-oauth-provider.server";
import {
  CHATGPT_MCP_TOOLS,
  authorizeChatGptTool,
  effectiveMcpLevel,
  getChatGptToolPolicy,
  prepareChatGptArguments,
  resolveMcpPlanLevel,
  sanitizeChatGptOutput,
} from "@/lib/ai/mcp-chatgpt-policy";

const uuid = z.string().uuid();
const schema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.record(z.unknown()).optional(),
});
const protocolVersion = "2025-03-26";
const storeColumns =
  "id,name,plan_tier,subscription_tier,subscription_status,trial_ends_at,vertical_sku,primary_niche_id,enabled_niches,enabled_modules,settings,is_active";

export function chatGptMcpConfig() {
  if (
    getEnvVar("WAESY_CHATGPT_MCP_ENABLED") !== "1" ||
    getEnvVar("WAESY_CHATGPT_MCP_SECURITY_READY") !== "1"
  )
    return null;
  const resource = getEnvVar("WAESY_CHATGPT_MCP_RESOURCE");
  const clientId = getEnvVar("WAESY_CHATGPT_MCP_CLIENT_ID");
  const supabaseUrl = getEnvVar("VITE_SUPABASE_URL");
  const anonKey = getEnvVar("VITE_SUPABASE_ANON_KEY");
  if (!resource || !clientId || !supabaseUrl || !anonKey) return null;
  try {
    const url = new URL(resource);
    const auth = new URL(supabaseUrl);
    if (
      url.protocol !== "https:" ||
      url.pathname !== "/api/mcp/v1/chatgpt" ||
      url.search ||
      url.hash ||
      auth.protocol !== "https:" ||
      auth.pathname !== "/" ||
      auth.search ||
      auth.hash ||
      auth.username ||
      auth.password ||
      url.username ||
      url.password
    )
      return null;
    return {
      resource: url.href,
      metadata: url.origin + "/.well-known/oauth-protected-resource/api/mcp/v1/chatgpt",
      issuer: auth.origin + "/auth/v1",
      clientId,
      supabaseUrl: auth.origin,
      anonKey,
    };
  } catch {
    return null;
  }
}
type Config = NonNullable<ReturnType<typeof chatGptMcpConfig>>;
const headers = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };
function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
}
function challenge(config: Config, id: unknown = null) {
  return json(
    { jsonrpc: "2.0", id, error: { code: -32001, message: "Autenticação OAuth necessária." } },
    401,
    {
      "WWW-Authenticate": `Bearer resource_metadata="${config.metadata}", scope="openid"`,
    },
  );
}
function result(id: unknown, data: unknown) {
  return json({ jsonrpc: "2.0", id, result: data });
}
function error(id: unknown, code: number, message: string, status = 200) {
  return json({ jsonrpc: "2.0", id, error: { code, message } }, status);
}
function toolError(id: unknown, message: string) {
  return result(id, { isError: true, content: [{ type: "text", text: message }] });
}

// Validated JWT claims are never derived from a client-provided identity/tenant.
export function validChatGptClaims(
  claims: Record<string, unknown>,
  config: Pick<Config, "issuer" | "resource" | "clientId">,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return (
    claims.iss === config.issuer &&
    audience.length === 1 &&
    audience[0] === config.resource &&
    claims.client_id === config.clientId &&
    claims.role === "authenticated" &&
    uuid.safeParse(claims.sub).success &&
    typeof claims.exp === "number" &&
    claims.exp > now &&
    (claims.nbf === undefined || (typeof claims.nbf === "number" && claims.nbf <= now))
  );
}

async function authenticate(request: Request, config: Config) {
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get("Authorization") || "");
  if (!match || match[1].length > 16000) return null;
  const token = match[1];
  const auth = getAnonServerClient().auth;
  const verified = await auth.getClaims(token);
  const claims = verified.data?.claims as Record<string, unknown> | undefined;
  if (verified.error || !claims || !validChatGptClaims(claims, config)) return null;
  const user = await auth.getUser(token);
  if (user.error || user.data.user?.id !== claims.sub) return null;
  // Tools receive only an authenticated, RLS-scoped client; service role never reaches handlers.
  const supabase = createClient(config.supabaseUrl, config.anonKey, {
    accessToken: async () => token,
  });
  return { userId: String(claims.sub), supabase };
}

export function chatGptMcpMetadata() {
  const config = chatGptMcpConfig();
  if (!config) return json({ error: "MCP não configurado." }, 503);
  return json({
    resource: config.resource,
    authorization_servers: [config.issuer],
    scopes_supported: ["openid"],
    bearer_methods_supported: ["header"],
  });
}

const oauth = [{ type: "oauth2", scopes: ["openid"] }];
function toolMetadata() {
  const tools: Record<string, unknown>[] = [
    {
      name: "waesy_list_authorized_workspaces",
      description:
        "Lista somente empresas com associação ativa e concessão MCP do usuário, incluindo seu nível de acesso.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      securitySchemes: oauth,
      _meta: { securitySchemes: oauth },
    },
  ];
  for (const [name, policy] of Object.entries(CHATGPT_MCP_TOOLS)) {
    const entry = getMcpToolByName(policy.handler);
    if (!entry || entry.tier !== "store_staff") continue;
    const write = policy.level !== "read";
    const original = entry.inputSchema;
    const fields =
      policy.fields ||
      Object.keys(original.properties || {}).filter((k) => !Object.hasOwn(policy.fixed || {}, k));
    const properties = Object.fromEntries(fields.map((k) => [k, original.properties[k]]));
    if (write)
      properties.idempotencyKey = {
        type: "string",
        format: "uuid",
        description:
          "UUID estável e único para esta operação; reutilizar em tentativas da mesma operação.",
      };
    const required = [
      ...new Set([
        ...(original.required || []).filter((k: string) => fields.includes(k)),
        "storeId",
        ...(write ? ["idempotencyKey"] : []),
      ]),
    ];
    const extraRequired: Record<string, string[]> = {
      tasks_create: ["title"],
      tasks_update_status: ["taskId", "status"],
      support_create_ticket: ["subject"],
      support_update_ticket: ["ticketId"],
    };
    required.push(...(extraRequired[name] || []));
    tools.push({
      name,
      description: `[Nível ${policy.level}] ${policy.description || entry.description}`,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      annotations: {
        readOnlyHint: !write,
        destructiveHint: write,
        idempotentHint: !write,
        openWorldHint: false,
      },
      securitySchemes: oauth,
      _meta: { securitySchemes: oauth },
    });
  }
  return tools;
}

export async function handleChatGptMcp(request: Request): Promise<Response> {
  const config = chatGptMcpConfig();
  if (!config) return json({ error: "MCP não configurado." }, 503);
  if (new URL(request.url).origin !== new URL(config.resource).origin)
    return json({ error: "Host inválido." }, 421);
  // Stateless Streamable HTTP server: no unsolicited SSE stream.
  if (request.method !== "POST")
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST", "Cache-Control": "no-store" },
    });
  if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json"))
    return error(null, -32600, "Content-Type inválido.", 415);
  let raw: unknown;
  try {
    const body = await request.text();
    if (body.length > 65536) return error(null, -32600, "Requisição muito grande.", 413);
    raw = JSON.parse(body);
  } catch {
    return error(null, -32700, "JSON inválido.", 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return error(null, -32600, "JSON-RPC inválido.", 400);
  const { id, method, params = {} } = parsed.data;
  if (method === "notifications/initialized" && id === undefined)
    return new Response(null, { status: 202 });
  if (id === undefined) return new Response(null, { status: 202 });
  if (method === "initialize")
    return result(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "Waesy ChatGPT MCP", version: "1.0.0" },
    });
  if (method === "ping") return result(id, {});
  if (method === "tools/list") return result(id, { tools: toolMetadata() });
  if (method !== "tools/call") return error(id, -32601, "Método não suportado.");
  try {
    const auth = await authenticate(request, config);
    if (!auth) return challenge(config, id);
    const db = getServerClient();
    const name = typeof params.name === "string" ? params.name : "";
    const args = z.record(z.unknown()).safeParse(params.arguments ?? {});
    if (!args.success) return toolError(id, "Argumentos inválidos.");
    enforceRateLimit(`chatgpt:${auth.userId}`, "webmcp_tool_call_staff");
    if (name === "waesy_list_authorized_workspaces") {
      if (Object.keys(args.data).length) return toolError(id, "Nenhum argumento esperado.");
      const { data: memberships, error: membershipError } = await db
        .from("workspace_members")
        .select("store_id,role")
        .eq("profile_id", auth.userId)
        .eq("is_active", true)
        .limit(100);
      if (membershipError) return toolError(id, "Não foi possível consultar empresas.");
      const { data: grants, error: grantError } = await db
        .from("store_mcp_oauth_grants")
        .select("store_id,access_level")
        .eq("profile_id", auth.userId)
        .eq("client_id", config.clientId)
        .eq("active", true)
        .gt("expires_at", new Date().toISOString())
        .limit(100);
      if (grantError) return toolError(id, "Não foi possível consultar concessões.");
      const ids = (memberships || [])
        .filter((m) =>
          [
            "owner",
            "admin",
            "manager",
            "seller",
            "stock",
            "finance",
            "content",
            "support",
          ].includes(m.role),
        )
        .map((m) => m.store_id)
        .filter((storeId) => (grants || []).some((g) => g.store_id === storeId));
      if (!ids.length)
        return result(id, {
          content: [{ type: "text", text: "Nenhuma empresa autorizada." }],
          structuredContent: { workspaces: [] },
        });
      const { data: stores, error: storeError } = await db
        .from("stores")
        .select(storeColumns)
        .in("id", ids)
        .eq("is_active", true);
      if (storeError) return toolError(id, "Não foi possível consultar os planos.");
      const workspaces = (stores || [])
        .map((s) => ({
          storeId: s.id,
          name: s.name,
          access: effectiveMcpLevel(
            resolveMcpPlanLevel(s),
            (grants || []).find((g) => g.store_id === s.id)?.access_level,
          ),
        }))
        .filter((s) => s.access !== "none");
      return result(id, {
        content: [{ type: "text", text: JSON.stringify(workspaces) }],
        structuredContent: { workspaces },
      });
    }
    const policy = getChatGptToolPolicy(name);
    const entry = policy && getMcpToolByName(policy.handler);
    if (!policy || !entry || entry.tier !== "store_staff")
      return toolError(id, "Ferramenta não habilitada neste MCP.");
    const storeId = uuid.safeParse(args.data.storeId);
    if (!storeId.success) return toolError(id, "Informe uma empresa autorizada (storeId).");
    const now = new Date().toISOString();
    const [member, grant, store] = await Promise.all([
      db
        .from("workspace_members")
        .select("role")
        .eq("profile_id", auth.userId)
        .eq("store_id", storeId.data)
        .eq("is_active", true)
        .maybeSingle(),
      db
        .from("store_mcp_oauth_grants")
        .select("access_level")
        .eq("profile_id", auth.userId)
        .eq("client_id", config.clientId)
        .eq("store_id", storeId.data)
        .eq("active", true)
        .gt("expires_at", now)
        .maybeSingle(),
      db
        .from("stores")
        .select(storeColumns)
        .eq("id", storeId.data)
        .eq("is_active", true)
        .maybeSingle(),
    ]);
    if (member.error || grant.error || store.error || !member.data || !grant.data || !store.data)
      return toolError(id, "Empresa ou acesso não autorizado.");
    const capabilities = resolveStoreWorkspaceCapabilities(store.data).capabilities;
    if (
      !authorizeChatGptTool(policy, {
        plan: resolveMcpPlanLevel(store.data),
        grant: grant.data.access_level,
        role: member.data.role,
        capabilities,
      })
    )
      return toolError(id, "Seu plano, módulo ou perfil não permite esta ação.");

    // Governança global e por loja (mcp_global_controls / mcp_store_overrides / mcp_usage_daily)
    const { policy: effectiveStorePolicy, todayCallsUsed } = await loadEffectiveStoreMcpPolicy(
      storeId.data,
    );
    const write = policy.level !== "read";
    const govDecision = evaluateMcpToolPolicy({
      toolName: policy.handler,
      toolModule: entry.module,
      toolTier: entry.tier,
      requiredScope: entry.requiredScope,
      isReadOnly: !write,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerIsPlatformAdmin: false,
      callerScopes: entry.requiredScope ? [entry.requiredScope] : ["*"],
      effectiveStorePolicy,
      todayCallsUsed,
      expectedAudience: "waesy-mcp-tenant",
    });
    if (!govDecision.allowed) {
      void recordStoreMcpUsage({
        storeId: storeId.data,
        isExternal: true,
        isWrite: write,
        wasBlocked: true,
      });
      const reason = govDecision.reason || "Operação MCP bloqueada pela política da loja.";
      if (govDecision.httpStatus === 429) {
        return error(id, -32029, reason, 429);
      }
      return toolError(id, reason);
    }
    if (effectiveStorePolicy.rpmLimit > 0) {
      enforceRateLimit(`chatgpt:${storeId.data}:rpm`, "webmcp_tool_call_staff", {
        maxAllowed: effectiveStorePolicy.rpmLimit,
        windowMs: 60_000,
      });
    }
    void recordStoreMcpUsage({
      storeId: storeId.data,
      isExternal: true,
      isWrite: write,
      wasBlocked: false,
    });

    let prepared: Record<string, unknown>;
    try {
      prepared = prepareChatGptArguments(policy, args.data, entry.inputSchema.properties || {});
    } catch {
      return toolError(id, "Argumentos não permitidos nesta ferramenta.");
    }
    const validated = entry.inputZodSchema.safeParse(prepared);
    if (!validated.success) return toolError(id, "Parâmetros inválidos para esta ferramenta.");
    const key = uuid.safeParse(args.data.idempotencyKey);
    if (write && !key.success) return toolError(id, "Operação exige idempotencyKey UUID.");
    const { data: attempt, error: attemptError } = await db
      .from("store_mcp_oauth_attempts")
      .insert({
        store_id: storeId.data,
        profile_id: auth.userId,
        client_id: config.clientId,
        tool: name,
        idempotency_key: write && key.success ? key.data : null,
        status: "started",
      })
      .select("id")
      .single();
    if (attemptError || !attempt)
      return toolError(
        id,
        "Tentativa não registrada ou chave já utilizada. Confira o sistema antes de repetir.",
      );
    const finish = async (status: "succeeded" | "failed") => {
      await db
        .from("store_mcp_oauth_attempts")
        .update({ status, finished_at: new Date().toISOString() })
        .eq("id", attempt.id);
    };
    try {
      const output = await entry.handler(
        {
          supabase: auth.supabase,
          storeId: storeId.data,
          identity: { id: auth.userId, role: member.data.role, store_id: storeId.data },
          signal: request.signal,
        },
        validated.data,
      );
      // The proposal's public bearer token is not needed by ChatGPT.
      const safeOutput = sanitizeChatGptOutput(output);
      await finish("succeeded");
      const structuredContent =
        safeOutput && typeof safeOutput === "object" && !Array.isArray(safeOutput)
          ? safeOutput
          : { data: safeOutput };
      return result(id, {
        content: [{ type: "text", text: JSON.stringify(structuredContent) }],
        structuredContent,
      });
    } catch {
      await finish("failed");
      return toolError(id, "Falha na ferramenta. Confira o Waesy antes de repetir uma operação.");
    }
  } catch (err) {
    if (err && typeof err === "object" && (err as any).name === "RateLimitExceededError") {
      const retryAfterSec = Number((err as any).retryAfterSec || 60);
      return json(
        { jsonrpc: "2.0", id, error: { code: -32029, message: (err as Error).message } },
        429,
        { "Retry-After": String(retryAfterSec) },
      );
    }
    return toolError(id, "Não foi possível concluir a solicitação MCP.");
  }
}
