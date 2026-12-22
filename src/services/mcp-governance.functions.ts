import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import {
  DEFAULT_MCP_GLOBAL_CONTROLS,
  DEFAULT_MCP_PLAN_POLICIES,
  type McpAudience,
  type McpGlobalControlsDTO,
  type McpPlanPolicyDTO,
  type McpStoreOverrideDTO,
} from "@/lib/mcp/mcp-policy-engine";
import {
  ADMIN_MCP_SCOPE_CATALOG,
  issueMcpOAuthAuthorizationCode,
  loadEffectiveStoreMcpPolicy,
  TENANT_MCP_SCOPE_CATALOG,
} from "@/services/mcp-oauth-provider.server";
import type { StorePlanTier } from "@/lib/architecture/module-plan-governance";

function assertPlatformAdmin(identity: any) {
  const isAdmin =
    Boolean(identity?.isPlatformAdmin) ||
    ["platform_admin", "master"].includes(String(identity?.role || ""));
  if (!identity?.id || !isAdmin) {
    throw new Error("Acesso negado (403 Forbidden): Exclusivo do Admin Master Global.");
  }
}

// ============================================================================
// 1. OAUTH CONSENT & AUTHORIZATION CODE ISSUANCE
// ============================================================================

export const getMcpOAuthConsentContextFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      clientId: z.string().trim().min(3),
      redirectUri: z.string().url(),
      audience: z.enum(["waesy-mcp-tenant", "waesy-mcp-admin"]).default("waesy-mcp-tenant"),
      requestedScopes: z.array(z.string()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("401 Unauthorized: Faça login para autorizar esta conexão MCP.");
    }

    const supabase = getServerClient();
    const { data: client } = await (supabase.from("mcp_oauth_clients") as any)
      .select("client_id, client_name, redirect_uris, audience, is_active")
      .eq("client_id", data.clientId)
      .eq("is_active", true)
      .maybeSingle();

    if (!client) {
      throw new Error("Cliente OAuth MCP não encontrado ou inativo.");
    }
    if (client.audience !== data.audience) {
      throw new Error("Audiência OAuth divergente do cliente registrado.");
    }
    if (!Array.isArray(client.redirect_uris) || !client.redirect_uris.includes(data.redirectUri)) {
      throw new Error("redirect_uri não autorizado para este cliente OAuth.");
    }

    const isPlatformAdmin =
      Boolean((identity as any).isPlatformAdmin) ||
      ["platform_admin", "master"].includes(String(identity.role || ""));

    if (data.audience === "waesy-mcp-admin") {
      if (!isPlatformAdmin) {
        throw new Error("403 Forbidden: Acesso exclusivo ao Admin Master Global.");
      }
      return {
        clientName: client.client_name as string,
        audience: "waesy-mcp-admin" as McpAudience,
        isPlatformAdmin: true,
        stores: [] as Array<{ id: string; name: string; role: string; planTier: string }>,
        availableScopes: ADMIN_MCP_SCOPE_CATALOG,
        requestedScopes: data.requestedScopes,
      };
    }

    // Lista apenas as lojas nas quais o usuário tem vínculo real ativo
    const { data: memberRows } = await supabase
      .from("workspace_members")
      .select("store_id, role")
      .eq("profile_id", identity.id)
      .eq("is_active", true);

    const storeIds = new Set<string>();
    const roleByStore = new Map<string, string>();
    const hasElevatedRole = ["owner", "admin", "manager", "store_owner", "merchant"].includes(
      String(identity.role || "").toLowerCase(),
    );
    if (identity.store_id && hasElevatedRole) {
      storeIds.add(identity.store_id);
      roleByStore.set(identity.store_id, "owner");
    }
    for (const m of memberRows || []) {
      if (m.store_id) {
        storeIds.add(m.store_id);
        roleByStore.set(m.store_id, String(m.role || "staff"));
      }
    }

    const idList = Array.from(storeIds);
    const { data: storeRows } =
      idList.length > 0
        ? await supabase
            .from("stores")
            .select("id, name, plan_tier")
            .in("id", idList)
        : { data: [] };

    return {
      clientName: client.client_name as string,
      audience: "waesy-mcp-tenant" as McpAudience,
      isPlatformAdmin: false,
      stores: (storeRows || []).map((s: any) => ({
        id: String(s.id),
        name: String(s.name || "Loja"),
        role: roleByStore.get(String(s.id)) || "staff",
        planTier: String(s.plan_tier || "free"),
      })),
      availableScopes: TENANT_MCP_SCOPE_CATALOG,
      requestedScopes: data.requestedScopes,
    };
  });

export const approveMcpOAuthConsentFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      clientId: z.string().trim().min(3),
      redirectUri: z.string().url(),
      audience: z.enum(["waesy-mcp-tenant", "waesy-mcp-admin"]),
      storeId: z.string().uuid().optional().nullable(),
      scopes: z.array(z.string().trim().min(1)).min(1),
      codeChallenge: z.string().trim().min(32).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("401 Unauthorized: Sessão expirada.");
    }

    const supabase = getServerClient();
    const { data: client } = await (supabase.from("mcp_oauth_clients") as any)
      .select("client_id, redirect_uris, audience, is_active")
      .eq("client_id", data.clientId)
      .eq("is_active", true)
      .maybeSingle();

    if (!client) {
      throw new Error("Cliente OAuth MCP não encontrado ou inativo.");
    }
    if (client.audience !== data.audience) {
      throw new Error("Audiência OAuth divergente do cliente registrado.");
    }
    if (!Array.isArray(client.redirect_uris) || !client.redirect_uris.includes(data.redirectUri)) {
      throw new Error("redirect_uri não autorizado para este cliente OAuth.");
    }

    const catalog =
      data.audience === "waesy-mcp-admin" ? ADMIN_MCP_SCOPE_CATALOG : TENANT_MCP_SCOPE_CATALOG;
    const allowedScopeSet = new Set(catalog.map((s) => s.scope));
    const invalidScopes = data.scopes.filter((s) => !allowedScopeSet.has(s));
    if (invalidScopes.length > 0) {
      throw new Error(`Escopos inválidos ou não autorizados: ${invalidScopes.join(", ")}.`);
    }

    if (data.audience === "waesy-mcp-admin") {
      assertPlatformAdmin(identity);
      return issueMcpOAuthAuthorizationCode({
        clientId: data.clientId,
        userId: identity.id,
        storeId: null,
        audience: "waesy-mcp-admin",
        scopes: data.scopes,
        redirectUri: data.redirectUri,
        codeChallenge: data.codeChallenge,
      });
    }

    if (!data.storeId) {
      throw new Error("Selecione a loja (tenant) que receberá acesso OAuth.");
    }
    assertStoreAccess(identity, ["owner", "admin", "manager"], data.storeId);

    // Verifica se o plano da loja permite OAuth externo e escrita
    const { policy } = await loadEffectiveStoreMcpPolicy(data.storeId);
    if (!policy.allowExternalOauth) {
      throw new Error(
        `O plano atual (${policy.planTier}) não permite conexões OAuth MCP externas. Faça upgrade ou solicite liberação ao Admin Master.`,
      );
    }

    const writeScopeSet = new Set(TENANT_MCP_SCOPE_CATALOG.filter((s) => s.write).map((s) => s.scope));
    const requestedWriteScopes = data.scopes.filter((s) => writeScopeSet.has(s));
    if (requestedWriteScopes.length > 0 && !policy.allowWriteTools) {
      throw new Error(
        `O plano atual (${policy.planTier}) não permite escopos de escrita via OAuth (${requestedWriteScopes.join(", ")}).`,
      );
    }

    if (policy.maxOauthClients >= 0) {
      const { data: activeSessions } = await (supabase.from("mcp_oauth_tokens") as any)
        .select("client_id")
        .eq("store_id", data.storeId)
        .eq("audience", "waesy-mcp-tenant")
        .is("revoked_at", null);
      const distinctClients = new Set<string>(
        (activeSessions || []).map((r: any) => String(r.client_id || "")).filter(Boolean),
      );
      if (!distinctClients.has(data.clientId) && distinctClients.size >= policy.maxOauthClients) {
        throw new Error(
          `Limite de clientes OAuth conectados atingido (${policy.maxOauthClients} no plano ${policy.planTier}). Revogue uma conexão existente.`,
        );
      }
    }

    return issueMcpOAuthAuthorizationCode({
      clientId: data.clientId,
      userId: identity.id,
      storeId: data.storeId,
      audience: "waesy-mcp-tenant",
      scopes: data.scopes,
      redirectUri: data.redirectUri,
      codeChallenge: data.codeChallenge,
    });
  });

// ============================================================================
// 2. WORKSPACE TENANT: PAINEL MCP & OAUTH (ESCOLHA DE ESCOPOS E REVOGAÇÃO)
// ============================================================================

export const getWorkspaceMcpOverviewFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const storeId = identity.store_id!;
  const supabase = getServerClient();

  const [{ policy, todayCallsUsed }, keysRes, tokensRes] = await Promise.all([
    loadEffectiveStoreMcpPolicy(storeId),
    supabase
      .from("store_mcp_api_keys")
      .select("id, name, key_prefix, scopes, is_active, expires_at, last_used_at, created_at")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(30),
    (supabase.from("mcp_oauth_tokens") as any)
      .select("id, client_id, scopes, expires_at, last_used_at, created_at")
      .eq("store_id", storeId)
      .eq("audience", "waesy-mcp-tenant")
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  return {
    storeId,
    planTier: policy.planTier,
    isMcpBlocked: policy.isMcpBlocked,
    allowExternalOauth: policy.allowExternalOauth,
    allowWriteTools: policy.allowWriteTools,
    dailyCallsLimit: policy.dailyCallsLimit,
    todayCallsUsed,
    rpmLimit: policy.rpmLimit,
    maxOauthClients: policy.maxOauthClients,
    allowedModules: policy.allowsAllModules ? ["*"] : Array.from(policy.allowedModules),
    apiKeys: keysRes.data || [],
    oauthSessions: tokensRes.data || [],
    scopeCatalog: TENANT_MCP_SCOPE_CATALOG,
  };
});

export const revokeWorkspaceMcpCredentialFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      kind: z.enum(["api_key", "oauth_token"]),
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const storeId = identity.store_id!;
    const supabase = getServerClient();

    if (data.kind === "api_key") {
      await supabase
        .from("store_mcp_api_keys")
        .update({ is_active: false })
        .eq("id", data.id)
        .eq("store_id", storeId);
    } else {
      await (supabase.from("mcp_oauth_tokens") as any)
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("store_id", storeId);
    }
    return { revoked: true };
  });

// ============================================================================
// 3. ADMIN MASTER GLOBAL: GOVERNANÇA DE PLANOS, OVERRIDES E KILL-SWITCHES
// ============================================================================

export const adminGetMcpGovernanceStateFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertPlatformAdmin(identity);
  const supabase = getServerClient();

  const [plansRes, overridesRes, globalRes, sessionsRes] = await Promise.all([
    (supabase.from("mcp_plan_policies") as any).select("*").order("daily_calls_limit", { ascending: true }),
    (supabase.from("mcp_store_overrides") as any).select("*").order("updated_at", { ascending: false }).limit(100),
    (supabase.from("mcp_global_controls") as any).select("*").eq("id", "global").maybeSingle(),
    (supabase.from("mcp_oauth_tokens") as any)
      .select("id, client_id, user_id, store_id, audience, scopes, expires_at, last_used_at, created_at")
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const planRows: McpPlanPolicyDTO[] = (plansRes.data || []).length
    ? (plansRes.data || []).map((r: any) => ({
        planTier: r.plan_tier as StorePlanTier,
        allowExternalOauth: Boolean(r.allow_external_oauth),
        allowWriteTools: Boolean(r.allow_write_tools),
        dailyCallsLimit: Number(r.daily_calls_limit ?? 0),
        rpmLimit: Number(r.rpm_limit ?? 10),
        maxOauthClients: Number(r.max_oauth_clients ?? 0),
        allowedModules: Array.isArray(r.allowed_modules) ? r.allowed_modules : [],
        blockedTools: Array.isArray(r.blocked_tools) ? r.blocked_tools : [],
      }))
    : Object.values(DEFAULT_MCP_PLAN_POLICIES);

  const overrides: McpStoreOverrideDTO[] = (overridesRes.data || []).map((r: any) => ({
    storeId: String(r.store_id),
    isMcpBlocked: Boolean(r.is_mcp_blocked),
    allowExternalOauth: r.allow_external_oauth,
    allowWriteTools: r.allow_write_tools,
    dailyCallsLimit: r.daily_calls_limit,
    rpmLimit: r.rpm_limit,
    maxOauthClients: r.max_oauth_clients,
    extraAllowedModules: Array.isArray(r.extra_allowed_modules) ? r.extra_allowed_modules : [],
    blockedModules: Array.isArray(r.blocked_modules) ? r.blocked_modules : [],
    blockedTools: Array.isArray(r.blocked_tools) ? r.blocked_tools : [],
    notes: r.notes || null,
  }));

  const globalControls: McpGlobalControlsDTO = globalRes.data
    ? {
        externalOauthEnabled: Boolean(globalRes.data.external_oauth_enabled),
        writeToolsEnabled: Boolean(globalRes.data.write_tools_enabled),
        adminMcpEnabled: Boolean(globalRes.data.admin_mcp_enabled),
        globallyBlockedTools: Array.isArray(globalRes.data.globally_blocked_tools)
          ? globalRes.data.globally_blocked_tools
          : [],
      }
    : DEFAULT_MCP_GLOBAL_CONTROLS;

  return {
    planPolicies: planRows,
    storeOverrides: overrides,
    globalControls,
    activeOauthSessions: sessionsRes.data || [],
  };
});

export const adminUpdateMcpPlanPolicyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      planTier: z.enum(["free", "basic", "ultra_basic", "starter", "professional", "enterprise", "master_full"]),
      allowExternalOauth: z.boolean(),
      allowWriteTools: z.boolean(),
      dailyCallsLimit: z.number().int().min(0).max(5_000_000),
      rpmLimit: z.number().int().min(1).max(10_000),
      maxOauthClients: z.number().int().min(0).max(500),
      allowedModules: z.array(z.string().trim().min(1)),
      blockedTools: z.array(z.string().trim().min(1)).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertPlatformAdmin(identity);
    const supabase = getServerClient();

    const { error } = await (supabase.from("mcp_plan_policies") as any).upsert(
      {
        plan_tier: data.planTier,
        allow_external_oauth: data.allowExternalOauth,
        allow_write_tools: data.allowWriteTools,
        daily_calls_limit: data.dailyCallsLimit,
        rpm_limit: data.rpmLimit,
        max_oauth_clients: data.maxOauthClients,
        allowed_modules: data.allowedModules,
        blocked_tools: data.blockedTools,
        updated_by: identity.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "plan_tier" },
    );

    if (error) throw new Error(`Falha ao salvar política MCP do plano: ${error.message}`);
    return { saved: true, planTier: data.planTier };
  });

export const adminUpsertMcpStoreOverrideFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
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
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertPlatformAdmin(identity);
    const supabase = getServerClient();

    const { error } = await (supabase.from("mcp_store_overrides") as any).upsert(
      {
        store_id: data.storeId,
        is_mcp_blocked: data.isMcpBlocked,
        allow_external_oauth: data.allowExternalOauth ?? null,
        allow_write_tools: data.allowWriteTools ?? null,
        daily_calls_limit: data.dailyCallsLimit ?? null,
        rpm_limit: data.rpmLimit ?? null,
        max_oauth_clients: data.maxOauthClients ?? null,
        extra_allowed_modules: data.extraAllowedModules,
        blocked_modules: data.blockedModules,
        blocked_tools: data.blockedTools,
        notes: data.notes ?? null,
        updated_by: identity.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id" },
    );

    if (error) throw new Error(`Falha ao salvar override MCP da loja: ${error.message}`);
    return { saved: true, storeId: data.storeId };
  });

export const adminUpdateMcpGlobalControlsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      externalOauthEnabled: z.boolean(),
      writeToolsEnabled: z.boolean(),
      adminMcpEnabled: z.boolean(),
      globallyBlockedTools: z.array(z.string().trim().min(1)).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertPlatformAdmin(identity);
    const supabase = getServerClient();

    const { error } = await (supabase.from("mcp_global_controls") as any).upsert(
      {
        id: "global",
        external_oauth_enabled: data.externalOauthEnabled,
        write_tools_enabled: data.writeToolsEnabled,
        admin_mcp_enabled: data.adminMcpEnabled,
        globally_blocked_tools: data.globallyBlockedTools,
        updated_by: identity.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

    if (error) throw new Error(`Falha ao atualizar kill-switches MCP: ${error.message}`);
    return { saved: true };
  });

export const adminRevokeMcpOAuthSessionFn = createServerFn({ method: "POST" })
  .validator(z.object({ tokenId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertPlatformAdmin(identity);
    const supabase = getServerClient();

    await (supabase.from("mcp_oauth_tokens") as any)
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.tokenId);

    return { revoked: true };
  });
