/**
 * mcp-admin-tool-registry.ts — Registry Exclusivo do Admin Master Global (/api/mcp/admin/v1)
 *
 * Isolamento absoluto:
 * - Este registry NUNCA é importado ou exposto no servidor de tenant (/api/mcp/v1/tools/call).
 * - Todas as ferramentas exigem `profiles.role IN ('platform_admin', 'master')` e escopo `admin:*`.
 */

import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  DEFAULT_MCP_GLOBAL_CONTROLS,
  DEFAULT_MCP_PLAN_POLICIES,
} from "@/lib/mcp/mcp-policy-engine";

export interface AdminMcpExecutionContext {
  actorId: string;
  actorRole: string;
  authVia: "oauth_admin" | "cookie_session";
  oauthClientId?: string;
}

export interface AdminMcpToolDefinition {
  name: string;
  description: string;
  requiredScope:
    | "admin:read"
    | "admin:plans:write"
    | "admin:tenants:write"
    | "admin:cms:write"
    | "admin:security:write";
  readOnlyHint: boolean;
  destructiveHint: boolean;
  inputSchema: Record<string, any>;
  inputZodSchema: z.ZodTypeAny;
  handler: (args: any, ctx: AdminMcpExecutionContext) => Promise<any>;
}

export const ADMIN_MCP_TOOL_REGISTRY: AdminMcpToolDefinition[] = [
  {
    name: "admin_mcp_get_plan_policies",
    description: "Lista todas as políticas de limites, cotas e módulos MCP configuradas por plano + kill-switches globais.",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: { type: "object", properties: {}, required: [] },
    inputZodSchema: z.object({}).passthrough(),
    handler: async () => {
      const supabase = getServerClient();
      const [plansRes, globalRes] = await Promise.all([
        (supabase.from("mcp_plan_policies") as any).select("*").order("daily_calls_limit", { ascending: true }),
        (supabase.from("mcp_global_controls") as any).select("*").eq("id", "global").maybeSingle(),
      ]);
      return {
        planPolicies: plansRes.data?.length ? plansRes.data : Object.values(DEFAULT_MCP_PLAN_POLICIES),
        globalControls: globalRes.data || DEFAULT_MCP_GLOBAL_CONTROLS,
      };
    },
  },
  {
    name: "admin_mcp_update_plan_policy",
    description: "Atualiza limites diários, RPM, clientes OAuth, permissão de escrita e módulos permitidos para um plano.",
    requiredScope: "admin:plans:write",
    readOnlyHint: false,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: {
        planTier: { type: "string", enum: ["free", "basic", "ultra_basic", "starter", "professional", "enterprise", "master_full"] },
        allowExternalOauth: { type: "boolean" },
        allowWriteTools: { type: "boolean" },
        dailyCallsLimit: { type: "number" },
        rpmLimit: { type: "number" },
        maxOauthClients: { type: "number" },
        allowedModules: { type: "array", items: { type: "string" } },
        blockedTools: { type: "array", items: { type: "string" } },
      },
      required: ["planTier", "allowExternalOauth", "allowWriteTools", "dailyCallsLimit", "rpmLimit", "maxOauthClients", "allowedModules"],
    },
    inputZodSchema: z.object({
      planTier: z.enum(["free", "basic", "ultra_basic", "starter", "professional", "enterprise", "master_full"]),
      allowExternalOauth: z.boolean(),
      allowWriteTools: z.boolean(),
      dailyCallsLimit: z.number().int().min(0).max(5_000_000),
      rpmLimit: z.number().int().min(1).max(10_000),
      maxOauthClients: z.number().int().min(0).max(500),
      allowedModules: z.array(z.string().trim().min(1)),
      blockedTools: z.array(z.string().trim().min(1)).default([]),
    }),
    handler: async (args, ctx) => {
      const supabase = getServerClient();
      const { error } = await (supabase.from("mcp_plan_policies") as any).upsert(
        {
          plan_tier: args.planTier,
          allow_external_oauth: args.allowExternalOauth,
          allow_write_tools: args.allowWriteTools,
          daily_calls_limit: args.dailyCallsLimit,
          rpm_limit: args.rpmLimit,
          max_oauth_clients: args.maxOauthClients,
          allowed_modules: args.allowedModules,
          blocked_tools: args.blockedTools,
          updated_by: ctx.actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "plan_tier" },
      );
      if (error) throw new Error(error.message);
      return { updated: true, planTier: args.planTier };
    },
  },
  {
    name: "admin_mcp_set_store_override",
    description: "Define override individual de limites, módulos extras ou bloqueio MCP para uma loja específica.",
    requiredScope: "admin:plans:write",
    readOnlyHint: false,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        isMcpBlocked: { type: "boolean" },
        allowExternalOauth: { type: "boolean" },
        allowWriteTools: { type: "boolean" },
        dailyCallsLimit: { type: "number" },
        rpmLimit: { type: "number" },
        maxOauthClients: { type: "number" },
        extraAllowedModules: { type: "array", items: { type: "string" } },
        blockedModules: { type: "array", items: { type: "string" } },
        blockedTools: { type: "array", items: { type: "string" } },
        notes: { type: "string" },
      },
      required: ["storeId"],
    },
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      isMcpBlocked: z.boolean().default(false),
      allowExternalOauth: z.boolean().nullable().optional(),
      allowWriteTools: z.boolean().nullable().optional(),
      dailyCallsLimit: z.number().int().min(0).max(5_000_000).nullable().optional(),
      rpmLimit: z.number().int().min(1).max(10_000).nullable().optional(),
      maxOauthClients: z.number().int().min(0).max(500).nullable().optional(),
      extraAllowedModules: z.array(z.string().trim().min(1)).default([]),
      blockedModules: z.array(z.string().trim().min(1)).default([]),
      blockedTools: z.array(z.string().trim().min(1)).default([]),
      notes: z.string().max(500).nullable().optional(),
    }),
    handler: async (args, ctx) => {
      const supabase = getServerClient();
      const { error } = await (supabase.from("mcp_store_overrides") as any).upsert(
        {
          store_id: args.storeId,
          is_mcp_blocked: args.isMcpBlocked,
          allow_external_oauth: args.allowExternalOauth ?? null,
          allow_write_tools: args.allowWriteTools ?? null,
          daily_calls_limit: args.dailyCallsLimit ?? null,
          rpm_limit: args.rpmLimit ?? null,
          max_oauth_clients: args.maxOauthClients ?? null,
          extra_allowed_modules: args.extraAllowedModules,
          blocked_modules: args.blockedModules,
          blocked_tools: args.blockedTools,
          notes: args.notes ?? null,
          updated_by: ctx.actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id" },
      );
      if (error) throw new Error(error.message);
      return { saved: true, storeId: args.storeId };
    },
  },
  {
    name: "admin_mcp_update_global_controls",
    description: "Aciona ou desativa kill-switches globais do ecossistema MCP (OAuth externo, escrita global, lista de tools bloqueadas).",
    requiredScope: "admin:security:write",
    readOnlyHint: false,
    destructiveHint: true,
    inputSchema: {
      type: "object",
      properties: {
        externalOauthEnabled: { type: "boolean" },
        writeToolsEnabled: { type: "boolean" },
        adminMcpEnabled: { type: "boolean" },
        globallyBlockedTools: { type: "array", items: { type: "string" } },
        confirmDestructiveAction: { type: "boolean" },
      },
      required: ["externalOauthEnabled", "writeToolsEnabled"],
    },
    inputZodSchema: z.object({
      externalOauthEnabled: z.boolean(),
      writeToolsEnabled: z.boolean(),
      adminMcpEnabled: z.boolean().default(true),
      globallyBlockedTools: z.array(z.string().trim().min(1)).default([]),
      confirmDestructiveAction: z.boolean().default(false),
    }),
    handler: async (args, ctx) => {
      if (!args.confirmDestructiveAction) {
        return {
          status: "awaiting_confirmation",
          requiresHumanApproval: true,
          message: "Confirme explicitamente com confirmDestructiveAction=true para alterar kill-switches globais.",
          preview: {
            externalOauthEnabled: args.externalOauthEnabled,
            writeToolsEnabled: args.writeToolsEnabled,
            adminMcpEnabled: args.adminMcpEnabled,
            globallyBlockedTools: args.globallyBlockedTools,
          },
        };
      }
      const supabase = getServerClient();
      const { error } = await (supabase.from("mcp_global_controls") as any).upsert(
        {
          id: "global",
          external_oauth_enabled: args.externalOauthEnabled,
          write_tools_enabled: args.writeToolsEnabled,
          admin_mcp_enabled: args.adminMcpEnabled,
          globally_blocked_tools: args.globallyBlockedTools,
          updated_by: ctx.actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
      if (error) throw new Error(error.message);
      return { updated: true, controls: args };
    },
  },
  {
    name: "admin_mcp_list_oauth_sessions",
    description: "Lista sessões OAuth 2.1 ativas (Tenant e Admin) com último uso, expiração e escopos.",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: {
        audience: { type: "string", enum: ["all", "waesy-mcp-tenant", "waesy-mcp-admin"] },
        limit: { type: "number" },
      },
      required: [],
    },
    inputZodSchema: z.object({
      audience: z.enum(["all", "waesy-mcp-tenant", "waesy-mcp-admin"]).default("all"),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    handler: async (args) => {
      const supabase = getServerClient();
      let q = (supabase.from("mcp_oauth_tokens") as any)
        .select("id, client_id, user_id, store_id, audience, scopes, expires_at, last_used_at, created_at")
        .is("revoked_at", null)
        .order("created_at", { ascending: false })
        .limit(args.limit);
      if (args.audience !== "all") {
        q = q.eq("audience", args.audience);
      }
      const { data } = await q;
      return { sessions: data || [] };
    },
  },
  {
    name: "admin_mcp_revoke_oauth_session",
    description: "Revoga imediatamente uma sessão OAuth MCP por tokenId ou todas as sessões de uma loja.",
    requiredScope: "admin:security:write",
    readOnlyHint: false,
    destructiveHint: true,
    inputSchema: {
      type: "object",
      properties: {
        tokenId: { type: "string" },
        storeId: { type: "string" },
        confirmDestructiveAction: { type: "boolean" },
      },
      required: [],
    },
    inputZodSchema: z
      .object({
        tokenId: z.string().uuid().optional(),
        storeId: z.string().uuid().optional(),
        confirmDestructiveAction: z.boolean().default(false),
      })
      .refine((v) => Boolean(v.tokenId || v.storeId), "Informe tokenId ou storeId."),
    handler: async (args) => {
      if (!args.confirmDestructiveAction) {
        return {
          status: "awaiting_confirmation",
          requiresHumanApproval: true,
          message: "Confirme explicitamente com confirmDestructiveAction=true para revogar sessões OAuth.",
          preview: { tokenId: args.tokenId || null, storeId: args.storeId || null },
        };
      }
      const supabase = getServerClient();
      const now = new Date().toISOString();
      if (args.tokenId) {
        await (supabase.from("mcp_oauth_tokens") as any).update({ revoked_at: now }).eq("id", args.tokenId);
      } else if (args.storeId) {
        await (supabase.from("mcp_oauth_tokens") as any)
          .update({ revoked_at: now })
          .eq("store_id", args.storeId)
          .is("revoked_at", null);
      }
      return { revoked: true };
    },
  },
  {
    name: "admin_list_stores_health",
    description: "Lista lojas da plataforma com plano, status ativo, cidade e consumo MCP de hoje.",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string" },
        planTier: { type: "string" },
        limit: { type: "number" },
      },
      required: [],
    },
    inputZodSchema: z.object({
      search: z.string().trim().max(100).optional(),
      planTier: z.string().trim().max(40).optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    handler: async (args) => {
      const supabase = getServerClient();
      let q = supabase
        .from("stores")
        .select("id, name, slug, city, state, plan_tier, is_active, created_at")
        .order("created_at", { ascending: false })
        .limit(args.limit);
      if (args.planTier) q = q.eq("plan_tier", args.planTier);
      if (args.search) {
        const escaped = String(args.search).replace(/[\\%_]/g, "\\$&");
        q = q.ilike("name", `%${escaped}%`);
      }
      const { data } = await q;
      return { stores: data || [] };
    },
  },
  {
    name: "admin_get_store_diagnostics",
    description: "Retorna diagnóstico consolidado de uma loja (plano, overrides MCP, uso diário e chaves ativas).",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: { storeId: { type: "string" } },
      required: ["storeId"],
    },
    inputZodSchema: z.object({ storeId: z.string().uuid() }),
    handler: async (args) => {
      const supabase = getServerClient();
      const today = new Date().toISOString().slice(0, 10);
      const [storeRes, overrideRes, usageRes, keysRes] = await Promise.all([
        supabase.from("stores").select("id, name, slug, plan_tier, is_active, city, state").eq("id", args.storeId).maybeSingle(),
        (supabase.from("mcp_store_overrides") as any).select("*").eq("store_id", args.storeId).maybeSingle(),
        (supabase.from("mcp_usage_daily") as any).select("*").eq("store_id", args.storeId).eq("usage_date", today).maybeSingle(),
        supabase.from("store_mcp_api_keys").select("id, name, key_prefix, scopes, is_active, last_used_at").eq("store_id", args.storeId).limit(20),
      ]);
      return {
        store: storeRes.data,
        mcpOverride: overrideRes.data || null,
        todayUsage: usageRes.data || null,
        apiKeys: keysRes.data || [],
      };
    },
  },
  {
    name: "admin_update_store_plan_tier",
    description: "Altera o plan_tier de uma loja na plataforma.",
    requiredScope: "admin:tenants:write",
    readOnlyHint: false,
    destructiveHint: true,
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        planTier: { type: "string", enum: ["free", "basic", "ultra_basic", "starter", "professional", "enterprise", "master_full"] },
        confirmDestructiveAction: { type: "boolean" },
      },
      required: ["storeId", "planTier"],
    },
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      planTier: z.enum(["free", "basic", "ultra_basic", "starter", "professional", "enterprise", "master_full"]),
      confirmDestructiveAction: z.boolean().default(false),
    }),
    handler: async (args) => {
      if (!args.confirmDestructiveAction) {
        return {
          status: "awaiting_confirmation",
          requiresHumanApproval: true,
          message: "Confirme explicitamente com confirmDestructiveAction=true para alterar plan_tier da loja.",
          preview: { storeId: args.storeId, planTier: args.planTier },
        };
      }
      const supabase = getServerClient();
      const { error } = await supabase
        .from("stores")
        .update({ plan_tier: args.planTier, updated_at: new Date().toISOString() })
        .eq("id", args.storeId);
      if (error) throw new Error(error.message);
      return { updated: true, storeId: args.storeId, planTier: args.planTier };
    },
  },
  {
    name: "admin_list_marketplace_surfaces",
    description: "Lista superfícies CMS globais de vitrines e hotpages ativas.",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: { type: "object", properties: { limit: { type: "number" } }, required: [] },
    inputZodSchema: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
    handler: async (args) => {
      const supabase = getServerClient();
      const { data } = await (supabase.from("marketplace_surfaces") as any)
        .select("id, slug, title, is_active, updated_at")
        .order("updated_at", { ascending: false })
        .limit(args.limit);
      return { surfaces: data || [] };
    },
  },
  {
    name: "admin_get_ai_finops_summary",
    description: "Consolida telemetria recente de custos, tokens e chamadas IA na plataforma (últimos 7 dias).",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: { type: "object", properties: { days: { type: "number" } }, required: [] },
    inputZodSchema: z.object({ days: z.number().int().min(1).max(90).default(7) }),
    handler: async (args) => {
      const supabase = getServerClient();
      const since = new Date(Date.now() - args.days * 86_400_000).toISOString();
      const { data } = await (supabase.from("ai_telemetry_logs") as any)
        .select("provider, model, total_tokens, cost_usd, status")
        .gte("created_at", since)
        .limit(500);
      const rows = Array.isArray(data) ? data : [];
      const totalTokens = rows.reduce((s, r) => s + Number(r.total_tokens || 0), 0);
      const totalCostUsd = rows.reduce((s, r) => s + Number(r.cost_usd || 0), 0);
      return {
        windowDays: args.days,
        sampledCalls: rows.length,
        totalTokens,
        totalCostUsd: Number(totalCostUsd.toFixed(4)),
      };
    },
  },
  {
    name: "admin_list_mcp_audit_logs",
    description: "Consulta trilha append-only de execuções MCP (tenant e admin) em system_audit_logs.",
    requiredScope: "admin:read",
    readOnlyHint: true,
    destructiveHint: false,
    inputSchema: {
      type: "object",
      properties: {
        subsystem: { type: "string", enum: ["all", "webmcp", "mcp_admin"] },
        limit: { type: "number" },
      },
      required: [],
    },
    inputZodSchema: z.object({
      subsystem: z.enum(["all", "webmcp", "mcp_admin"]).default("all"),
      limit: z.number().int().min(1).max(100).default(40),
    }),
    handler: async (args) => {
      const supabase = getServerClient();
      let q = supabase
        .from("system_audit_logs")
        .select("id, severity, subsystem, route, message, error_payload, created_at")
        .order("created_at", { ascending: false })
        .limit(args.limit);
      if (args.subsystem === "all") {
        q = q.in("subsystem", ["webmcp", "mcp_admin"]);
      } else {
        q = q.eq("subsystem", args.subsystem);
      }
      const { data } = await q;
      return { logs: data || [] };
    },
  },
];

export function getAdminMcpToolByName(name: string): AdminMcpToolDefinition | undefined {
  return ADMIN_MCP_TOOL_REGISTRY.find((t) => t.name === name);
}
