import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { enforceRateLimit } from "@/lib/rate-limiter";
import {
  MCP_TOOL_REGISTRY,
  getAllMcpTools,
  getMcpToolByName,
  type McpToolAccessTier,
  type McpExecutionContext,
} from "@/registries/mcp-tool-registry";
import {
  evaluateMcpToolPolicy,
  isWriteScopeOrAction,
  type McpCallerKind,
} from "@/lib/mcp/mcp-policy-engine";
import {
  TENANT_MCP_SCOPE_CATALOG,
  loadEffectiveStoreMcpPolicy,
  recordStoreMcpUsage,
  resolveMcpOAuthAccessToken,
} from "@/services/mcp-oauth-provider.server";
import type { DynamicRenderableBlock } from "@/types/ad-tech-mcp";
import type { WorkspaceVfsFileEntry } from "@/types/chat";
import type { WorkspaceVfsMap } from "@/lib/ai/workspace-vfs";

export type { McpToolAccessTier };

export interface McpToolDefinition {
  name: string;
  module?: string;
  description: string;
  tier: McpToolAccessTier;
  requiredScope: string;
  idempotent?: boolean;
  inputSchema: Record<string, any>;
  outputSchema?: Record<string, any>;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptArgument {
  name: string;
  description: string;
  required: boolean;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments: McpPromptArgument[];
}

export interface McpToolCallRequest {
  tool: string;
  arguments: Record<string, any>;
  storeId?: string;
  authToken?: string;
  signal?: AbortSignal;
  /** Uso estritamente interno em fluxos server-side (cron / worker sem cookie). Nunca expor em McpToolCallRequestSchema. */
  serverUserId?: string;
  /** IP verificado do cliente HTTP (injetado exclusivamente pelo handler da rota). */
  clientIp?: string;
  /** Identifica o tipo de agente interno quando chamado via executeInternalAgentMcpTool */
  internalCallerKind?: "copilot" | "internal_agent";
  /** Escopos explícitos do agente interno (privilégio mínimo) */
  internalAgentScopes?: string[];
  /** Workspace VFS da execucao Copilot atual (apenas in-memory/server-side). */
  vfsFiles?: WorkspaceVfsMap;
  onVfsMutation?: (file: WorkspaceVfsFileEntry, originalContent: string) => Promise<void> | void;
}

export interface McpToolCallResult {
  tool: string;
  status: "success" | "error";
  content: Array<{
    type: "text" | "json";
    text?: string;
    data?: any;
  }>;
  executionMetrics?: {
    durationMs: number;
    tier: McpToolAccessTier;
    tenantValidated: boolean;
  };
}

/**
 * Derived Tools Manifest (Single Source of Truth from MCP_TOOL_REGISTRY)
 * 94+ domain tools covering catalog, orders, logistics, scheduling, tourism,
 * proposals, contracts, financial, HR, marketing, fiscal, integrations, and support.
 */
export const MCP_TOOLS_MANIFEST: McpToolDefinition[] = getAllMcpTools().map((t) => ({
  name: t.name,
  module: t.module,
  description: t.description,
  tier: t.tier,
  requiredScope: t.requiredScope,
  idempotent: t.idempotent,
  inputSchema: {
    ...t.inputSchema,
    required: Array.isArray(t.inputSchema?.required) ? t.inputSchema.required : [],
  },
  outputSchema: t.outputSchema,
}));

/**
 * Protocol Resources Manifest
 */
export const MCP_RESOURCES_MANIFEST: McpResourceDefinition[] = [
  {
    uri: "store://{storeId}/catalog",
    name: "Catálogo de Produtos da Loja",
    description: "Visão consolidada em JSON de produtos publicados e estoques da loja.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/financial-summary",
    name: "Resumo Financeiro da Loja",
    description: "Consolidado de faturamento, pedidos pagos e status do caixa da loja.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/tourism-manifest",
    name: "Manifesto Geral de Turismo",
    description: "Lista de passageiros, reservas e roteiros das próximas viagens da agência.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/units",
    name: "Unidades e Filiais da Loja",
    description: "Lista de unidades operacionais, horários e configurações de entrega da loja.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/editorial",
    name: "Calendário Editorial da Loja",
    description: "Publicações agendadas, rascunhos, canais de destino e etapas de aprovação.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/leads",
    name: "Pipeline de Leads e Contatos",
    description: "Últimos leads captados via formulários, WhatsApp e campanhas da loja.",
    mimeType: "application/json",
  },
  {
    uri: "store://{storeId}/sponsors",
    name: "Patrocinadores e Campanhas",
    description: "Patrocinadores ativos, criativos e métricas da loja.",
    mimeType: "application/json",
  },
  {
    uri: "public://directory/cities",
    name: "Cidades Atendidas no Diretório",
    description: "Lista canônica de municípios e polos de comércio integrados à rede Waesy.",
    mimeType: "application/json",
  },
];

/**
 * Protocol Prompts Manifest
 */
export const MCP_PROMPTS_MANIFEST: McpPromptDefinition[] = [
  {
    name: "customer_inquiry_assistant",
    description: "Instruções calibradas para triagem inicial de atendimento com consulta a pedidos e catálogo.",
    arguments: [
      { name: "storeName", description: "Nome da loja ou empresa", required: true },
      { name: "customerQuestion", description: "Pergunta ou solicitação do cliente", required: true },
    ],
  },
  {
    name: "product_recommendation_prompt",
    description: "Geração de recomendações contextuais de produtos baseadas em intenção de compra.",
    arguments: [
      { name: "category", description: "Categoria de produto pretendida", required: false },
      { name: "maxBudgetBrl", description: "Orçamento máximo em BRL", required: false },
    ],
  },
  {
    name: "tourism_trip_briefing",
    description: "Gera briefing pré-embarque conciso e elegante para passageiros com base no itinerário.",
    arguments: [
      { name: "tripTitle", description: "Nome da viagem", required: true },
      { name: "destination", description: "Destino da viagem", required: true },
    ],
  },
];

// ─── PURE HELPER GETTERS (COMPATÍVEIS COM TESTES E SERVER) ───────────────────
export function getMcpToolsManifest(): McpToolDefinition[] {
  return MCP_TOOLS_MANIFEST;
}

export function getMcpResourcesManifest(): McpResourceDefinition[] {
  return MCP_RESOURCES_MANIFEST;
}

export function getMcpPromptsManifest(): McpPromptDefinition[] {
  return MCP_PROMPTS_MANIFEST;
}

// ─── 1. LISTAR FERRAMENTAS DO PROTOCOLO MCP ──────────────────────────────────
export const listMcpTools = createServerFn({ method: "GET" }).handler(
  async (): Promise<McpToolDefinition[]> => {
    return getMcpToolsManifest();
  }
);

// ─── 2. LISTAR RECURSOS DO PROTOCOLO MCP ─────────────────────────────────────
export const listMcpResources = createServerFn({ method: "GET" }).handler(
  async (): Promise<McpResourceDefinition[]> => {
    return getMcpResourcesManifest();
  }
);

export function verifyMcpScopeMatch(grantedScopes: string[] | undefined, requiredScope?: string): boolean {
  if (!requiredScope) return true;
  if (!Array.isArray(grantedScopes) || grantedScopes.length === 0) return false;
  if (grantedScopes.includes("*")) return true;
  for (const s of grantedScopes) {
    if (s === requiredScope) return true;
    if (s.endsWith(":*") && requiredScope.startsWith(s.slice(0, -1))) return true;
  }
  return false;
}

export async function resolveMcpCallerIdentity(
  authToken?: string,
  targetStoreId?: string,
  serverUserId?: string,
): Promise<any> {
  const rawToken = String(authToken || "").trim();

  // 1. Token Bearer OAuth 2.1 Tenant-Bound (precedência sobre cookie quando explicitamente enviado)
  if (rawToken && rawToken.startsWith("wmcp_oat_")) {
    const oauthIdentity = await resolveMcpOAuthAccessToken(rawToken, "waesy-mcp-tenant");
    if (!oauthIdentity) return null;
    if (targetStoreId && oauthIdentity.store_id !== targetStoreId) {
      return null;
    }
    return oauthIdentity;
  }

  // Rejeita explicitamente tokens de audiência Admin no servidor Tenant
  if (rawToken && rawToken.startsWith("wmcp_adm_")) {
    return null;
  }

  if (!rawToken) {
    try {
      const cookieIdentity = await getServerIdentity();
      if (cookieIdentity?.id) return { ...cookieIdentity, authVia: "cookie_session" };
    } catch {
      // Sem cookie SSR; tenta autenticar via serverUserId interno ou API Key MCP
    }
  }

  const supabase = getServerClient();

  if (serverUserId) {
    const cleanUserId = String(serverUserId).trim();
    if (cleanUserId) {
      const [{ data: profile }, { data: membershipRows }] = await Promise.all([
        supabase.from("profiles").select("id, role").eq("id", cleanUserId).maybeSingle(),
        supabase
          .from("workspace_members")
          .select("store_id, role")
          .eq("profile_id", cleanUserId)
          .eq("is_active", true),
      ]);
      if (profile?.id) {
        const memberships = Array.isArray(membershipRows)
          ? membershipRows.map((m: any) => ({ store_id: m.store_id, role: m.role }))
          : [];
        return {
          id: profile.id,
          role: profile.role || "user",
          store_id: memberships[0]?.store_id || null,
          memberships,
          isPlatformAdmin: ["platform_admin", "master"].includes(String(profile.role || "")),
          authVia: "server_internal",
        };
      }
    }
  }

  if (!rawToken) return null;

  const { createHash } = await import("node:crypto");
  const keyHash = createHash("sha256").update(rawToken).digest("hex");

  const { data: apiKeyRow } = await supabase
    .from("store_mcp_api_keys")
    .select("id, store_id, created_by, scopes, is_platform_admin, is_active, expires_at")
    .eq("key_hash", keyHash)
    .eq("is_active", true)
    .maybeSingle();

  if (!apiKeyRow) return null;
  if (apiKeyRow.expires_at && new Date(String(apiKeyRow.expires_at)).getTime() <= Date.now()) {
    return null;
  }
  if (targetStoreId && apiKeyRow.store_id !== targetStoreId) {
    return null;
  }

  let resolvedRole = "seller";
  if (apiKeyRow.created_by && apiKeyRow.store_id) {
    const { data: memberRow } = await supabase
      .from("workspace_members")
      .select("role, is_active")
      .eq("store_id", apiKeyRow.store_id)
      .eq("profile_id", apiKeyRow.created_by)
      .eq("is_active", true)
      .maybeSingle();
    if (!memberRow) {
      return null;
    }
    const candidateRole = String(memberRow.role || "seller").toLowerCase();
    // Invariante Zero-Trust: chaves de loja nunca elevam para platform_admin/master
    resolvedRole = ["platform_admin", "master", "admin_master", "superadmin"].includes(candidateRole)
      ? "admin"
      : candidateRole;
  }

  await supabase
    .from("store_mcp_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKeyRow.id)
    .then(() => null, () => null);

  return {
    id: apiKeyRow.created_by || apiKeyRow.id,
    role: resolvedRole,
    store_id: apiKeyRow.store_id,
    storeRole: resolvedRole,
    memberships: apiKeyRow.store_id ? [{ store_id: apiKeyRow.store_id, role: resolvedRole }] : [],
    isPlatformAdmin: false, // Invariante Zero-Trust: chaves de loja nunca elevam para platform_admin
    mcpScopes: Array.isArray(apiKeyRow.scopes) ? apiKeyRow.scopes : [],
    mcpAudience: "waesy-mcp-tenant",
    authVia: "mcp_api_key",
  };
}

// ─── 3. LER RECURSO DO PROTOCOLO MCP ─────────────────────────────────────────
export async function readMcpResource(
  uri: string,
  storeId?: string,
  authToken?: string,
): Promise<{ uri: string; mimeType: string; content: any }> {
  const supabase = getServerClient();

  if (uri.startsWith("public://directory/cities")) {
    enforceRateLimit(String(authToken || "public_cities"), "webmcp_tool_call_public");
    const { data } = await supabase
      .from("stores")
      .select("city, state")
      .eq("is_active", true);

    const uniqueCities = Array.from(new Set((data || []).map((s: any) => `${s.city} - ${s.state}`))).filter(Boolean);

    return {
      uri,
      mimeType: "application/json",
      content: { cities: uniqueCities },
    };
  }

  if (uri.startsWith("store://")) {
    const uriMatch = uri.match(/^store:\/\/([^/]+)(\/.*)$/);
    const rawUriStoreId = uriMatch?.[1]?.trim();
    const uriStoreId =
      rawUriStoreId && rawUriStoreId !== "{storeId}" && rawUriStoreId !== ":storeId"
        ? rawUriStoreId
        : undefined;

    if (uriStoreId && storeId && uriStoreId !== storeId) {
      throw new Error(`Acesso negado (403 Forbidden): storeId divergente no URI MCP "${uri}".`);
    }

    const identity = await resolveMcpCallerIdentity(authToken, uriStoreId || storeId);
    if (!identity?.id) {
      throw new Error(`Acesso negado (401 Unauthorized): Recurso privado "${uri}" exige autenticação verificada.`);
    }

    const resolvedStoreId = uriStoreId || storeId || identity.store_id;
    if (!resolvedStoreId) {
      throw new Error(`Recurso MCP "${uri}" não encontrado ou requer contexto de storeId.`);
    }
    if (
      (identity.authVia === "oauth_tenant" || identity.authVia === "mcp_api_key") &&
      identity.store_id !== resolvedStoreId
    ) {
      throw new Error(`Acesso negado (403 Forbidden): Token restrito à loja "${identity.store_id}".`);
    }

    assertStoreAccess(identity, STAFF_ROLES, resolvedStoreId);

    const resourcePath = uriMatch?.[2] || uri;
    const requiredResourceScope = resourcePath.includes("/catalog")
      ? "catalog:read"
      : resourcePath.includes("/financial")
        ? "financial:read"
        : resourcePath.includes("/tourism")
          ? "tourism:read"
          : resourcePath.includes("/editorial")
            ? "editorial:read"
            : resourcePath.includes("/leads")
              ? "crm:read"
              : resourcePath.includes("/sponsors")
                ? "sponsors:read"
                : "workspace:read";

    if (
      (identity.authVia === "oauth_tenant" || identity.authVia === "mcp_api_key") &&
      !verifyMcpScopeMatch(identity.mcpScopes, requiredResourceScope)
    ) {
      throw new Error(
        `Acesso negado (403 Forbidden): Recurso "${uri}" exige o escopo "${requiredResourceScope}".`,
      );
    }
    if (resourcePath.includes("/catalog")) {
      const { data } = await supabase
        .from("products")
        .select("id, title, slug, price_cents, product_variants(stock_on_hand, allow_backorder)")
        .eq("store_id", resolvedStoreId)
        .in("status", ["published", "active"])
        .limit(100);

      const normalized = (data || []).map((p: any) => {
        const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
        const stockQuantity = variants.reduce(
          (sum: number, v: any) => sum + (v.allow_backorder ? 99 : Math.max(0, Number(v.stock_on_hand || 0))),
          0,
        );
        return {
          id: p.id,
          title: p.title,
          slug: p.slug,
          price_cents: p.price_cents,
          stock_quantity: stockQuantity,
        };
      });

      return {
        uri,
        mimeType: "application/json",
        content: { storeId: resolvedStoreId, products: normalized },
      };
    }

    if (resourcePath.includes("/units")) {
      const { data: units } = await supabase
        .from("store_locations")
        .select("id, label, slug, city, state, address, whatsapp_phone, operational_status, working_hours, accepts_delivery, accepts_pickup, min_order_cents, auto_accept_orders")
        .eq("store_id", resolvedStoreId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .limit(50);

      return {
        uri,
        mimeType: "application/json",
        content: { storeId: resolvedStoreId, units: units || [] },
      };
    }

    if (resourcePath.includes("/financial-summary")) {
      const { data: openRegister } = await supabase
        .from("cash_registers")
        .select("status, initial_balance_cents, expected_closing_balance_cents, opened_at")
        .eq("store_id", resolvedStoreId)
        .eq("status", "open")
        .maybeSingle();

      return {
        uri,
        mimeType: "application/json",
        content: {
          storeId: resolvedStoreId,
          cashRegister: openRegister
            ? {
                ...openRegister,
                current_cash_cents: openRegister.expected_closing_balance_cents ?? openRegister.initial_balance_cents ?? 0,
              }
            : null,
        },
      };
    }

    if (resourcePath.includes("/tourism-manifest")) {
      const [tripsRes, proposalsRes] = await Promise.all([
        supabase
          .from("tourism_trips")
          .select("id, title, destination_city, travel_start_date, travel_end_date, status, client_name")
          .eq("store_id", resolvedStoreId)
          .order("travel_start_date", { ascending: true })
          .limit(50),
        supabase
          .from("travel_proposals")
          .select("id, title, destination_city, status, client_name, travel_start_date, travel_end_date")
          .eq("store_id", resolvedStoreId)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      return {
        uri,
        mimeType: "application/json",
        content: {
          storeId: resolvedStoreId,
          trips: tripsRes.data || [],
          proposals: proposalsRes.data || [],
        },
      };
    }

    if (resourcePath.includes("/editorial")) {
      const { data: posts } = await (supabase.from("editorial_calendar_posts") as any)
        .select("id, title, type, channels, editorial_stage, status, scheduled_for")
        .eq("store_id", resolvedStoreId)
        .order("scheduled_for", { ascending: false })
        .limit(50);

      return {
        uri,
        mimeType: "application/json",
        content: { storeId: resolvedStoreId, posts: posts || [] },
      };
    }

    if (resourcePath.includes("/leads")) {
      const { data: leads } = await (supabase.from("crm_leads") as any)
        .select("id, name, status, source, created_at")
        .eq("store_id", resolvedStoreId)
        .order("created_at", { ascending: false })
        .limit(50);

      return {
        uri,
        mimeType: "application/json",
        content: { storeId: resolvedStoreId, leads: leads || [] },
      };
    }

    if (resourcePath.includes("/sponsors")) {
      const { data: sponsors } = await (supabase.from("sponsors") as any)
        .select("id, name, active, tier, created_at")
        .eq("store_id", resolvedStoreId)
        .order("created_at", { ascending: false })
        .limit(50);

      return {
        uri,
        mimeType: "application/json",
        content: { storeId: resolvedStoreId, sponsors: sponsors || [] },
      };
    }
  }

  throw new Error(`Recurso MCP "${uri}" não encontrado ou requer contexto de storeId.`);
}

// ─── 4. LISTAR PROMPTS DO PROTOCOLO MCP ──────────────────────────────────────
export const listMcpPrompts = createServerFn({ method: "GET" }).handler(
  async (): Promise<McpPromptDefinition[]> => {
    return getMcpPromptsManifest();
  }
);

// ─── 5. RECUPERAR TEMPLATE DE PROMPT MCP ─────────────────────────────────────
export async function getMcpPrompt(name: string, args: Record<string, string>): Promise<{ prompt: string; description: string }> {
  const def = MCP_PROMPTS_MANIFEST.find((p) => p.name === name);
  if (!def) throw new Error(`Prompt MCP "${name}" não cadastrado.`);

  if (name === "customer_inquiry_assistant") {
    return {
      description: def.description,
      prompt: `Você é o assistente virtual oficial da loja "${args.storeName || "Waesy"}".
Responda ao cliente com cortesia, objetividade e clareza.
Pergunta do cliente: "${args.customerQuestion || ""}".
Consulte as ferramentas de catálogo e pedidos conforme necessário sem expor dados confidenciais ou margens.`,
    };
  }

  if (name === "product_recommendation_prompt") {
    return {
      description: def.description,
      prompt: `Recomende produtos do catálogo local Waesy dentro da categoria "${args.category || "Geral"}" com orçamento máximo de R$ ${args.maxBudgetBrl || "ilimitado"}.
Destaque o valor do comércio local e rapidez de entrega.`,
    };
  }

  if (name === "tourism_trip_briefing") {
    return {
      description: def.description,
      prompt: `Prepare um briefing elegante para a viagem "${args.tripTitle || "Roteiro Especial"}" com destino a "${args.destination || "Destino Turístico"}".
Inclua horários recomendados de chegada, documentos essenciais e dicas práticas do destino.`,
    };
  }

  return {
    description: def.description,
    prompt: `Instrução para execução de tarefa: ${JSON.stringify(args)}`,
  };
}

// ─── 6. AUDITORIA APPEND-ONLY TELEMÉTRICA DE CHAMADAS MCP ─────────────────────
async function logMcpAudit(
  tool: string,
  storeId: string | undefined,
  durationMs: number,
  tier: McpToolAccessTier,
  tenantValidated: boolean,
  status: "success" | "error",
  errorMessage?: string
) {
  try {
    const supabase = getServerClient();
    await supabase.from("system_audit_logs").insert({
      severity: status === "success" ? "INFO" : "WARN",
      subsystem: "webmcp",
      route: "/api/mcp/v1/tools/call",
      message: `MCP Tool Execution: ${tool} (${status})`,
      error_payload: {
        tool,
        storeId: storeId || null,
        durationMs,
        tier,
        tenantValidated,
        status,
        error: errorMessage || null,
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    // Falhas de telemetria nunca devem quebrar a resposta de negócio
  }
}

// ─── 7. DESPACHAR EXECUÇÃO DE TOOL VIA PROTOCOLO MCP (COM AI-GUARDS) ──────────
export async function executeMcpToolCall(data: McpToolCallRequest): Promise<McpToolCallResult> {
  const startTime = Date.now();
  if (data.signal?.aborted) {
    throw new Error("Execução MCP cancelada pelo cliente.");
  }
  const toolEntry = getMcpToolByName(data.tool);

  if (!toolEntry) {
    return {
      tool: data.tool,
      status: "error",
      content: [
        {
          type: "text",
          text: `Tool não reconhecida no protocolo WebMCP: "${data.tool}". Consulte a especificação canônica em /api/webmcp.json ou /api/openapi.json.`,
        },
      ],
    };
  }

  // 🛡️ AI-GUARD: ENFORCE DE RATE LIMITING E PROTEÇÃO ANTI-ABUSO CONTRA IAS
  try {
    if (toolEntry.tier === "public") {
      // Nunca usar token arbitrário não verificado como chave de rate-limit público (anti-bypass)
      const callerId = String(data.clientIp || "anonymous_public").trim();
      enforceRateLimit(callerId, toolEntry.rateLimitBucket || "webmcp_tool_call_public");
    } else {
      const storeScope = String(data.storeId || data.arguments?.storeId || "staff_anonymous").trim();
      const actorScope = data.authToken
        ? data.authToken.slice(0, 12)
        : String(data.serverUserId || "session");
      enforceRateLimit(`${storeScope}:${actorScope}`, toolEntry.rateLimitBucket || "webmcp_tool_call_staff");
    }
  } catch (rateErr: any) {
    const durationMs = Date.now() - startTime;
    await logMcpAudit(data.tool, data.storeId, durationMs, toolEntry.tier, false, "error", rateErr.message);

    return {
      tool: data.tool,
      status: "error",
      content: [
        {
          type: "text",
          text: `[Rate Limit Exceeded] Requisição bloqueada pelo Sentinela WebMCP: ${rateErr.message}`,
        },
      ],
      executionMetrics: {
        durationMs,
        tier: toolEntry.tier,
        tenantValidated: false,
      },
    };
  }

  // 🛡️ AI-GUARD DE SEGURANÇA: VALIDAÇÃO MULTI-TENANT + PLANO + QUOTA INVIOLÁVEL
  let tenantValidated = false;
  let callerIdentity: any = null;
  let targetStoreId: string | undefined = data.storeId || data.arguments?.storeId;
  let callerKind: McpCallerKind = "anonymous";

  if (toolEntry.tier === "store_staff" || toolEntry.tier === "admin_only") {
    try {
      const identity = await resolveMcpCallerIdentity(
        data.authToken,
        targetStoreId,
        data.serverUserId,
      );

      if (!identity?.id) {
        const durationMs = Date.now() - startTime;
        await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, false, "error", "Unauthenticated");

        return {
          tool: data.tool,
          status: "error",
          content: [
            {
              type: "text",
              text: `Acesso negado (401 Unauthorized): Chamada não autenticada para a ferramenta restrita "${data.tool}". Faça login OAuth ou forneça credencial MCP válida.`,
            },
          ],
          executionMetrics: {
            durationMs,
            tier: toolEntry.tier,
            tenantValidated: false,
          },
        };
      }

      // Trava storeId no tenant do token OAuth / API Key (impede spoofing de storeId)
      if (identity.authVia === "oauth_tenant" || identity.authVia === "mcp_api_key") {
        if (targetStoreId && identity.store_id && targetStoreId !== identity.store_id) {
          throw new Error(`Token restrito à loja "${identity.store_id}".`);
        }
        targetStoreId = identity.store_id || targetStoreId;
      } else if (!targetStoreId && identity.store_id) {
        targetStoreId = identity.store_id;
      }

      if (!targetStoreId) {
        throw new Error(`A ferramenta "${data.tool}" exige contexto de loja ("storeId") obrigatório.`);
      }

      if (toolEntry.tier === "admin_only") {
        throw new Error("Ferramentas admin_only devem ser invocadas exclusivamente no servidor /api/mcp/admin/v1.");
      }

      // Validação estrita de isolamento de tenant
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);

      callerKind =
        identity.authVia === "oauth_tenant"
          ? "oauth_tenant"
          : identity.authVia === "mcp_api_key"
            ? "mcp_api_key"
            : data.internalCallerKind === "internal_agent"
              ? "internal_agent"
              : identity.authVia === "server_internal"
                ? "copilot"
                : "cookie_session";

      const { policy, todayCallsUsed } = await loadEffectiveStoreMcpPolicy(targetStoreId);
      const isWrite = isWriteScopeOrAction((toolEntry as any).requiredScope);
      const policyDecision = evaluateMcpToolPolicy({
        toolName: data.tool,
        toolModule: toolEntry.module,
        toolTier: toolEntry.tier,
        requiredScope: (toolEntry as any).requiredScope,
        isReadOnly: !isWrite,
        callerKind,
        callerAudience: identity.mcpAudience || "waesy-mcp-tenant",
        callerIsPlatformAdmin: false,
        callerScopes:
          callerKind === "internal_agent"
            ? data.internalAgentScopes
            : identity.mcpScopes,
        effectiveStorePolicy: policy,
        todayCallsUsed,
        expectedAudience: "waesy-mcp-tenant",
      });

      if (!policyDecision.allowed) {
        void recordStoreMcpUsage({
          storeId: targetStoreId,
          isExternal: callerKind === "oauth_tenant" || callerKind === "mcp_api_key",
          isWrite,
          wasBlocked: true,
        });
        const statusTag = policyDecision.httpStatus === 429 ? "429 Too Many Requests" : "403 Forbidden";
        throw new Error(`${statusTag} [${policyDecision.code}]: ${policyDecision.reason}`);
      }

      if (policy.rpmLimit > 0) {
        enforceRateLimit(`${targetStoreId}:rpm`, "webmcp_tool_call_staff", {
          maxAllowed: policy.rpmLimit,
          windowMs: 60 * 1000,
        });
      }

      void recordStoreMcpUsage({
        storeId: targetStoreId,
        isExternal: callerKind === "oauth_tenant" || callerKind === "mcp_api_key",
        isWrite,
        wasBlocked: false,
      });

      callerIdentity = identity;
      tenantValidated = true;
    } catch (authErr: any) {
      const durationMs = Date.now() - startTime;
      await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, false, "error", authErr.message);

      return {
        tool: data.tool,
        status: "error",
        content: [
          {
            type: "text",
            text:
              authErr?.name === "RateLimitExceededError" || authErr?.message?.includes("429")
                ? `[429 Too Many Requests] ${authErr.message}`
                : `Acesso negado (403 Forbidden): ${authErr?.message || `Violação de fronteira multi-tenant na loja "${targetStoreId}".`}`,
          },
        ],
        executionMetrics: {
          durationMs,
          tier: toolEntry.tier,
          tenantValidated: false,
        },
      };
    }
  } else {
    callerIdentity = await resolveMcpCallerIdentity(
      data.authToken,
      targetStoreId,
      data.serverUserId,
    ).catch(() => null);

    // 🛡️ AI-GUARD P0: Ferramentas sensíveis (write, conectores externos, VFS, sandbox remote_exec)
    // nunca podem ignorar autenticação/escopo/política só por estarem em tier "public".
    const isSensitivePublicTool =
      isWriteScopeOrAction((toolEntry as any).requiredScope) ||
      data.tool.startsWith("connector_") ||
      data.tool.startsWith("workspace_vfs_") ||
      (data.tool === "sandbox_compute" && data.arguments?.operation === "remote_exec");

    if (isSensitivePublicTool) {
      if (!callerIdentity?.id) {
        const durationMs = Date.now() - startTime;
        await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, false, "error", "Sensitive public tool unauthenticated");
        return {
          tool: data.tool,
          status: "error",
          content: [
            {
              type: "text",
              text: `Acesso negado (401 Unauthorized): A ferramenta "${data.tool}" exige identidade autenticada.`,
            },
          ],
          executionMetrics: {
            durationMs,
            tier: toolEntry.tier,
            tenantValidated: false,
          },
        };
      }

      const effectiveStoreForPolicy = targetStoreId || callerIdentity.store_id || undefined;
      if (
        (callerIdentity.authVia === "oauth_tenant" || callerIdentity.authVia === "mcp_api_key") &&
        (toolEntry as any).requiredScope &&
        !verifyMcpScopeMatch(callerIdentity.mcpScopes, (toolEntry as any).requiredScope)
      ) {
        const durationMs = Date.now() - startTime;
        await logMcpAudit(data.tool, effectiveStoreForPolicy, durationMs, toolEntry.tier, false, "error", "Scope denied on sensitive public tool");
        return {
          tool: data.tool,
          status: "error",
          content: [
            {
              type: "text",
              text: `Acesso negado (403 Forbidden): Escopo "${(toolEntry as any).requiredScope}" obrigatório para "${data.tool}".`,
            },
          ],
          executionMetrics: {
            durationMs,
            tier: toolEntry.tier,
            tenantValidated: false,
          },
        };
      }

      if (effectiveStoreForPolicy && (callerIdentity.authVia === "oauth_tenant" || callerIdentity.authVia === "mcp_api_key")) {
        const { policy, todayCallsUsed } = await loadEffectiveStoreMcpPolicy(effectiveStoreForPolicy);
        const isWrite = isWriteScopeOrAction((toolEntry as any).requiredScope);
        const decision = evaluateMcpToolPolicy({
          toolName: data.tool,
          toolModule: toolEntry.module,
          toolTier: "store_staff",
          requiredScope: (toolEntry as any).requiredScope,
          isReadOnly: !isWrite,
          callerKind: callerIdentity.authVia === "oauth_tenant" ? "oauth_tenant" : "mcp_api_key",
          callerAudience: callerIdentity.mcpAudience || "waesy-mcp-tenant",
          callerIsPlatformAdmin: false,
          callerScopes: callerIdentity.mcpScopes,
          effectiveStorePolicy: policy,
          todayCallsUsed,
          expectedAudience: "waesy-mcp-tenant",
        });
        if (!decision.allowed) {
          const durationMs = Date.now() - startTime;
          await logMcpAudit(data.tool, effectiveStoreForPolicy, durationMs, toolEntry.tier, false, "error", decision.code);
          return {
            tool: data.tool,
            status: "error",
            content: [
              {
                type: "text",
                text: `${decision.httpStatus === 429 ? "429 Too Many Requests" : "403 Forbidden"} [${decision.code}]: ${decision.reason}`,
              },
            ],
            executionMetrics: {
              durationMs,
              tier: toolEntry.tier,
              tenantValidated: false,
            },
          };
        }
      }
    }
  }

  // 🛡️ VALIDAÇÃO DE ENTRADAS COM SCHEMA ZOD DERIVADO
  // Lock explícito de storeId validado após assertStoreAccess (impede TOCTOU via data.arguments.storeId)
  const mergedArgs = {
    ...(data.arguments || {}),
    ...(targetStoreId ? { storeId: targetStoreId } : {}),
  };
  let validatedArgs: any = mergedArgs;
  if (toolEntry.inputZodSchema) {
    const parseResult = toolEntry.inputZodSchema.safeParse(mergedArgs);
    if (!parseResult.success) {
      const durationMs = Date.now() - startTime;
      const issues = parseResult.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", issues);

      return {
        tool: data.tool,
        status: "error",
        content: [
          {
            type: "text",
            text: `Parâmetros inválidos para "${data.tool}": ${issues}`,
          },
        ],
        executionMetrics: {
          durationMs,
          tier: toolEntry.tier,
          tenantValidated,
        },
      };
    }
    validatedArgs = parseResult.data;
  }

  // 🛡️ GATE HITL GLOBAL (EARS-14 / fail-closed):
  // Tools EXTERNAL_WRITE / FINANCIAL / IRREVERSIBLE exigem aprovação humana explícita
  // verificada e consumida atomicamente no servidor (`copilot_action_approvals`).
  // O flag `approvedExecution: true` enviado pelo chamador/LLM NUNCA dispensa validação no banco.
  {
    const { AI_TOOLS_RISK_REGISTRY } = await import("@/registries/ai-tools-risk-registry");
    const riskDef = AI_TOOLS_RISK_REGISTRY[data.tool];
    if (
      riskDef &&
      (riskDef.riskTier === "EXTERNAL_WRITE" ||
        riskDef.riskTier === "FINANCIAL" ||
        riskDef.riskTier === "IRREVERSIBLE") &&
      riskDef.requiresExplicitConfirmation
    ) {
      const actorId = callerIdentity?.id || data.serverUserId;
      if (!actorId) {
        const durationMs = Date.now() - startTime;
        await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", "HITL actor missing");
        return {
          tool: data.tool,
          status: "error",
          content: [
            {
              type: "text" as const,
              text: `Acesso negado (401 Unauthorized): "${data.tool}" (${riskDef.riskTier}) exige identidade autenticada e aprovação humana.`,
            },
          ],
          executionMetrics: {
            durationMs,
            tier: toolEntry.tier,
            tenantValidated,
          },
        };
      }

      const { createHash } = await import("node:crypto");
      const supabaseHitl = getServerClient();
      const rawArgsObj = (data.arguments || {}) as Record<string, any>;
      const approvalId =
        typeof rawArgsObj.approvalId === "string" && rawArgsObj.approvalId.trim()
          ? rawArgsObj.approvalId.trim()
          : null;
      const sanitizedArgsForHash = { ...validatedArgs };
      delete (sanitizedArgsForHash as any).approvedExecution;
      delete (sanitizedArgsForHash as any).approvalId;
      const payloadHash = createHash("sha256")
        .update(JSON.stringify({ tool: data.tool, storeId: targetStoreId || null, args: sanitizedArgsForHash }))
        .digest("hex");

      if (approvalId) {
        let approvalQuery = supabaseHitl
          .from("copilot_action_approvals")
          .select("id, status, expires_at, payload_sha256, tool_name, store_id, user_id, actor_id")
          .eq("id", approvalId)
          .eq("user_id", actorId);
        if (targetStoreId) {
          approvalQuery = approvalQuery.eq("store_id", targetStoreId);
        }
        const { data: approvalRow, error: approvalReadErr } = await approvalQuery.maybeSingle();

        const isExpired =
          approvalRow?.expires_at && new Date(approvalRow.expires_at).getTime() <= Date.now();
        const hashMatches = Boolean(approvalRow?.payload_sha256) && approvalRow?.payload_sha256 === payloadHash;
        const toolMatches = Boolean(approvalRow?.tool_name) && approvalRow?.tool_name === data.tool;

        if (
          approvalReadErr ||
          !approvalRow ||
          approvalRow.status !== "approved" ||
          isExpired ||
          !hashMatches ||
          !toolMatches
        ) {
          const durationMs = Date.now() - startTime;
          const reason = approvalReadErr
            ? "approval_lookup_error"
            : !approvalRow
              ? "approval_not_found"
              : approvalRow.status !== "approved"
                ? `approval_status_${approvalRow.status}`
                : isExpired
                  ? "approval_expired"
                  : !toolMatches
                    ? "approval_tool_mismatch"
                    : "approval_payload_mismatch";
          await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", reason);
          return {
            tool: data.tool,
            status: "error",
            content: [
              {
                type: "text" as const,
                text: `Ação "${data.tool}" (${riskDef.riskTier}) bloqueada: aprovação inválida ou já utilizada (${reason}).`,
              },
            ],
            executionMetrics: {
              durationMs,
              tier: toolEntry.tier,
              tenantValidated,
            },
          };
        }

        // Consumo atômico (impede replay / dupla execução)
        const { data: consumedRow, error: consumeErr } = await supabaseHitl
          .from("copilot_action_approvals")
          .update({ status: "consumed", updated_at: new Date().toISOString() })
          .eq("id", approvalId)
          .eq("status", "approved")
          .select("id")
          .maybeSingle();

        if (consumeErr || !consumedRow) {
          const durationMs = Date.now() - startTime;
          await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", "approval_consume_conflict");
          return {
            tool: data.tool,
            status: "error",
            content: [
              {
                type: "text" as const,
                text: `Ação "${data.tool}" (${riskDef.riskTier}) bloqueada: conflito ou replay ao consumir aprovação.`,
              },
            ],
            executionMetrics: {
              durationMs,
              tier: toolEntry.tier,
              tenantValidated,
            },
          };
        }
      } else {
        const idempotencyKey = `mcp_${data.tool}_${payloadHash.slice(0, 20)}`;
        const { data: existingRow, error: existingErr } = await supabaseHitl
          .from("copilot_action_approvals")
          .select("id, status, expires_at")
          .eq("user_id", actorId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

        if (existingErr) {
          const durationMs = Date.now() - startTime;
          await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", existingErr.message);
          return {
            tool: data.tool,
            status: "error",
            content: [
              {
                type: "text" as const,
                text: `Falha ao registrar pedido de aprovação para "${data.tool}". Execução bloqueada (fail-closed).`,
              },
            ],
            executionMetrics: {
              durationMs,
              tier: toolEntry.tier,
              tenantValidated,
            },
          };
        }

        // Nunca reabrir aprovação já rejeitada ou consumida
        if (existingRow && (existingRow.status === "rejected" || existingRow.status === "consumed")) {
          const durationMs = Date.now() - startTime;
          return {
            tool: data.tool,
            status: "error",
            content: [
              {
                type: "text" as const,
                text: `Ação "${data.tool}" bloqueada: solicitação anterior já está "${existingRow.status}".`,
              },
            ],
            executionMetrics: {
              durationMs,
              tier: toolEntry.tier,
              tenantValidated,
            },
          };
        }

        let approvalRow = existingRow;
        if (!approvalRow) {
          const { data: insertedRow, error: insertErr } = await supabaseHitl
            .from("copilot_action_approvals")
            .insert({
              user_id: actorId,
              actor_id: actorId,
              store_id: targetStoreId || null,
              action_type: data.tool.slice(0, 120),
              tool_name: data.tool,
              action_tier: riskDef.riskTier === "IRREVERSIBLE" ? "EXTERNAL_WRITE" : riskDef.riskTier,
              target_ref: targetStoreId || data.tool,
              payload: sanitizedArgsForHash,
              payload_sha256: payloadHash,
              status: "pending",
              idempotency_key: idempotencyKey,
            })
            .select("id, status, expires_at")
            .maybeSingle();

          if (insertErr) {
            const durationMs = Date.now() - startTime;
            await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", insertErr.message);
            return {
              tool: data.tool,
              status: "error",
              content: [
                {
                  type: "text" as const,
                  text: `Falha ao persistir aprovação para "${data.tool}". Execução bloqueada (fail-closed).`,
                },
              ],
              executionMetrics: {
                durationMs,
                tier: toolEntry.tier,
                tenantValidated,
              },
            };
          }
          approvalRow = insertedRow;
        }

        const durationMs = Date.now() - startTime;
        return {
          tool: data.tool,
          status: "success",
          content: [
            {
              type: "text" as const,
              text: `Ação "${data.tool}" (${riskDef.riskTier}) pausada aguardando aprovação humana explícita.`,
            },
            {
              type: "json" as const,
              data: {
                status: "awaiting_approval",
                requiresHumanApproval: true,
                approvalId: approvalRow?.id || null,
                riskTier: riskDef.riskTier,
                preview: sanitizedArgsForHash,
              },
            },
          ],
          executionMetrics: {
            durationMs,
            tier: toolEntry.tier,
            tenantValidated,
          },
        };
      }
    }
  }

  // 🚀 EXECUÇÃO VIA REGISTRY HANDLER COM CONTEXTO ESCOPO
  try {
    const supabase = getServerClient();
    const resolvedIdentity =
      callerIdentity?.id
        ? callerIdentity
        : process.env.NODE_ENV === "test" && !data.serverUserId
          ? { id: "test_user", role: "admin" }
          : (await getServerIdentity().catch(() => null)) ||
            (data.serverUserId
              ? { id: data.serverUserId, role: "member" }
              : { id: "", role: "guest" });
    const context: McpExecutionContext = {
      supabase,
      storeId: targetStoreId,
      identity: resolvedIdentity,
      authToken: data.authToken,
      signal: data.signal,
      vfsFiles: data.vfsFiles,
      onVfsMutation: data.onVfsMutation,
    };

    const resultData = await toolEntry.handler(context, validatedArgs);
    const durationMs = Date.now() - startTime;

    // Auditoria append-only assíncrona
    await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "success");

    return {
      tool: data.tool,
      status: "success",
      content: [
        ...(resultData?._summary ? [{ type: "text" as const, text: String(resultData._summary) }] : []),
        {
          type: "json" as const,
          data: resultData,
        },
      ],
      executionMetrics: {
        durationMs,
        tier: toolEntry.tier,
        tenantValidated,
      },
    };
  } catch (err: any) {
    const durationMs = Date.now() - startTime;
    await logMcpAudit(data.tool, targetStoreId, durationMs, toolEntry.tier, tenantValidated, "error", err.message);

    return {
      tool: data.tool,
      status: "error",
      content: [
        {
          type: "text",
          text: `Erro na execução da MCP tool "${data.tool}": ${err.message}`,
        },
      ],
      executionMetrics: {
        durationMs,
        tier: toolEntry.tier,
        tenantValidated,
      },
    };
  }
}

export const McpToolCallRequestSchema = z.object({
  tool: z.string().min(1),
  arguments: z.record(z.any()),
  storeId: z.string().optional(),
  authToken: z.string().optional(),
});

export const executeMcpTool = createServerFn({ method: "POST" })
  .validator(McpToolCallRequestSchema)
  .handler(async ({ data }) => {
    return executeMcpToolCall(data);
  });

export const createStoreMcpApiKeyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(2).max(120),
      scopes: z
        .array(z.string().trim().min(1).max(80))
        .min(1, "Selecione ao menos um escopo explícito.")
        .refine((arr) => !arr.includes("*"), "Escopo wildcard '*' é proibido em chaves de loja."),
      expiresInDays: z.number().int().min(1).max(365).default(90),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = identity.store_id!;

    const { policy } = await loadEffectiveStoreMcpPolicy(storeId);
    if (!policy.allowExternalOauth) {
      throw new Error(`O plano atual (${policy.planTier}) não permite gerar chaves MCP externas.`);
    }

    const allowedScopeSet = new Set(TENANT_MCP_SCOPE_CATALOG.map((s) => s.scope));
    const invalidScopes = data.scopes.filter((s) => !allowedScopeSet.has(s));
    if (invalidScopes.length > 0) {
      throw new Error(`Escopos inválidos para chave MCP de loja: ${invalidScopes.join(", ")}.`);
    }
    const writeScopeSet = new Set(TENANT_MCP_SCOPE_CATALOG.filter((s) => s.write).map((s) => s.scope));
    const requestedWriteScopes = data.scopes.filter((s) => writeScopeSet.has(s));
    if (requestedWriteScopes.length > 0 && !policy.allowWriteTools) {
      throw new Error(
        `O plano atual (${policy.planTier}) não permite escopos de escrita em chaves MCP (${requestedWriteScopes.join(", ")}).`,
      );
    }

    const { createHash, randomBytes } = await import("node:crypto");
    const rawKey = `wmcp_${randomBytes(24).toString("hex")}`;
    const keyPrefix = rawKey.slice(0, 12);
    const keyHash = createHash("sha256").update(rawKey).digest("hex");
    const expiresAt = new Date(Date.now() + data.expiresInDays * 86_400_000).toISOString();

    const supabase = getServerClient();
    const { data: created, error } = await supabase
      .from("store_mcp_api_keys")
      .insert({
        store_id: storeId,
        created_by: identity.id,
        name: data.name,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        scopes: data.scopes,
        is_platform_admin: false, // Invariante Zero-Trust: chaves de loja jamais possuem privilégio global
        is_active: true,
        expires_at: expiresAt,
      })
      .select("id, name, key_prefix, scopes, expires_at, created_at")
      .single();

    if (error || !created) throw new Error(`Falha ao gerar API Key MCP: ${error?.message}`);
    return {
      ...created,
      plainTextKey: rawKey,
    };
  });

/**
 * Filtra tools/list de acordo com o chamador autenticado, seu plano e escopos.
 * Visitantes anônimos enxergam exclusivamente tools `public`.
 */
export async function getFilteredMcpToolsForCaller(authToken?: string): Promise<McpToolDefinition[]> {
  const identity = await resolveMcpCallerIdentity(authToken).catch(() => null);
  if (!identity?.id) {
    return MCP_TOOLS_MANIFEST.filter((t) => t.tier === "public");
  }

  const storeId = identity.store_id || undefined;
  const loaded = storeId ? await loadEffectiveStoreMcpPolicy(storeId).catch(() => null) : null;
  const callerKind: McpCallerKind =
    identity.authVia === "oauth_tenant"
      ? "oauth_tenant"
      : identity.authVia === "mcp_api_key"
        ? "mcp_api_key"
        : "cookie_session";

  return MCP_TOOLS_MANIFEST.filter((t) => {
    if (t.tier === "admin_only") return false;
    if (t.tier === "public") return true;
    if (!storeId) return false;
    const decision = evaluateMcpToolPolicy({
      toolName: t.name,
      toolModule: t.module,
      toolTier: t.tier,
      requiredScope: t.requiredScope,
      isReadOnly: !isWriteScopeOrAction(t.requiredScope),
      callerKind,
      callerAudience: "waesy-mcp-tenant",
      callerIsPlatformAdmin: false,
      callerScopes: identity.mcpScopes,
      effectiveStorePolicy: loaded?.policy ?? null,
      expectedAudience: "waesy-mcp-tenant",
    });
    return decision.allowed;
  });
}

/**
 * Filtra resources/list de acordo com a identidade e escopos do chamador.
 */
export async function getFilteredMcpResourcesForCaller(authToken?: string): Promise<McpResourceDefinition[]> {
  const identity = await resolveMcpCallerIdentity(authToken).catch(() => null);
  if (!identity?.id || !identity.store_id) {
    return MCP_RESOURCES_MANIFEST.filter((r) => r.uri.startsWith("public://"));
  }
  const isScopedCredential =
    identity.authVia === "oauth_tenant" || identity.authVia === "mcp_api_key";
  return MCP_RESOURCES_MANIFEST.filter((r) => {
    if (r.uri.startsWith("public://")) return true;
    if (!isScopedCredential) return true;
    const reqScope = r.uri.includes("/catalog")
      ? "catalog:read"
      : r.uri.includes("/financial")
        ? "financial:read"
        : r.uri.includes("/tourism")
          ? "tourism:read"
          : r.uri.includes("/editorial")
            ? "editorial:read"
            : r.uri.includes("/leads")
              ? "crm:read"
              : r.uri.includes("/sponsors")
                ? "sponsors:read"
                : "workspace:read";
    return verifyMcpScopeMatch(identity.mcpScopes, reqScope);
  }).map((r) =>
    r.uri.includes("{storeId}")
      ? { ...r, uri: r.uri.replace("{storeId}", String(identity.store_id)) }
      : r,
  );
}

/**
 * Barramento Unificado para Agentes Internos (Copilot, SDR, Squads, Crons).
 * Aplica exatamente as mesmas regras de plano, módulos, escopos mínimos, HITL e auditoria.
 */
export async function executeInternalAgentMcpTool(params: {
  agentName: string;
  userId: string;
  storeId: string;
  tool: string;
  arguments: Record<string, any>;
  grantedScopes: string[];
  signal?: AbortSignal;
}): Promise<McpToolCallResult> {
  return executeMcpToolCall({
    tool: params.tool,
    arguments: params.arguments,
    storeId: params.storeId,
    serverUserId: params.userId,
    internalCallerKind: "internal_agent",
    internalAgentScopes: params.grantedScopes,
    signal: params.signal,
  });
}
