import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerIdentity } from "@/lib/server-access";
import { getServerClient } from "@/lib/supabase";
import {
  effectiveMcpLevel,
  resolveMcpPlanLevel,
  type McpAccessLevel,
} from "@/lib/ai/mcp-chatgpt-policy";

function memberDisplayName(value: unknown, fallback: string): string {
  const profile = Array.isArray(value) ? value[0] : value;
  if (
    profile &&
    typeof profile === "object" &&
    "full_name" in profile &&
    typeof profile.full_name === "string" &&
    profile.full_name.trim()
  )
    return profile.full_name;
  return fallback;
}

async function requireMcpGrantManager(expectedStoreId: string) {
  const identity = await getServerIdentity();
  if (!identity?.id || !identity.store_id || identity.store_id !== expectedStoreId)
    throw new Error("Selecione uma empresa.");
  const db = getServerClient();
  const { data: membership, error } = await db
    .from("workspace_members")
    .select("role")
    .eq("profile_id", identity.id)
    .eq("store_id", identity.store_id)
    .eq("is_active", true)
    .maybeSingle();
  if (error || !membership || !["owner", "admin"].includes(membership.role))
    throw new Error("Somente administradores desta empresa gerenciam concessões MCP.");
  const { data: store, error: storeError } = await db
    .from("stores")
    .select("id,plan_tier,subscription_tier,subscription_status,trial_ends_at")
    .eq("id", identity.store_id)
    .eq("is_active", true)
    .maybeSingle();
  if (storeError || !store) throw new Error("Empresa não encontrada.");
  return {
    db,
    actorId: identity.id,
    storeId: identity.store_id,
    maximum: resolveMcpPlanLevel(store),
  };
}

export const getChatGptMcpGrantOverview = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { db, storeId, maximum } = await requireMcpGrantManager(data.storeId);
    const { chatGptMcpConfig } = await import("./chatgpt-mcp.server");
    const config = chatGptMcpConfig();
    if (!config) return { configured: false, maximum, resource: null, grants: [], members: [] };
    const [members, grants] = await Promise.all([
      db
        .from("workspace_members")
        .select("profile_id,role,profile:profiles(full_name)")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .limit(200),
      db
        .from("store_mcp_oauth_grants")
        .select("profile_id,access_level,active,expires_at")
        .eq("store_id", storeId)
        .eq("client_id", config.clientId)
        .limit(200),
    ]);
    if (members.error || grants.error)
      throw new Error("Não foi possível carregar as concessões MCP.");
    return {
      configured: true,
      maximum,
      resource: config.resource,
      members: (members.data || [])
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
        .map((m) => ({
          id: m.profile_id,
          role: m.role,
          name: memberDisplayName(m.profile, m.profile_id),
        })),
      grants: (grants.data || []).map((g) => ({
        profileId: g.profile_id,
        level: g.access_level as McpAccessLevel,
        active: g.active,
        expiresAt: g.expires_at,
      })),
    };
  });

export const setChatGptMcpGrant = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      profileId: z.string().uuid(),
      level: z.enum(["read", "operations", "full"]),
      days: z.number().int().min(1).max(90),
    }),
  )
  .handler(async ({ data }) => {
    const { db, storeId, maximum, actorId } = await requireMcpGrantManager(data.storeId);
    const config = (await import("./chatgpt-mcp.server")).chatGptMcpConfig();
    if (!config) throw new Error("MCP não configurado.");
    if (effectiveMcpLevel(maximum, data.level) !== data.level)
      throw new Error("O plano comercial não permite este nível.");
    const { data: member, error: memberError } = await db
      .from("workspace_members")
      .select("role")
      .eq("profile_id", data.profileId)
      .eq("store_id", storeId)
      .eq("is_active", true)
      .maybeSingle();
    if (
      memberError ||
      !member ||
      !["owner", "admin", "manager", "seller", "stock", "finance", "content", "support"].includes(
        member.role,
      )
    )
      throw new Error("Colaborador não autorizado.");
    const { error } = await db.from("store_mcp_oauth_grants").upsert(
      {
        store_id: storeId,
        profile_id: data.profileId,
        client_id: config.clientId,
        access_level: data.level,
        active: true,
        updated_by: actorId,
        updated_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + data.days * 86400000).toISOString(),
      },
      { onConflict: "store_id,profile_id,client_id" },
    );
    if (error) throw new Error("Não foi possível salvar a concessão MCP.");
    try {
      await db.from("system_audit_logs").insert({
        severity: "INFO",
        subsystem: "chatgpt_mcp_oauth",
        route: "/workspace/configuracoes/integracoes",
        message: `Concessão ChatGPT MCP atualizada (${data.level}, ${data.days}d)`,
        error_payload: {
          storeId,
          actorId,
          targetProfileId: data.profileId,
          clientId: config.clientId,
          accessLevel: data.level,
          days: data.days,
          action: "grant_upsert",
          timestamp: new Date().toISOString(),
        },
      });
    } catch {
      // Telemetria não bloqueia a concessão
    }
    return { success: true };
  });

export const revokeChatGptMcpGrant = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid(), profileId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { db, storeId, actorId } = await requireMcpGrantManager(data.storeId);
    const config = (await import("./chatgpt-mcp.server")).chatGptMcpConfig();
    if (!config) throw new Error("MCP não configurado.");
    const { error } = await db
      .from("store_mcp_oauth_grants")
      .update({ active: false, updated_by: actorId, updated_at: new Date().toISOString() })
      .eq("store_id", storeId)
      .eq("profile_id", data.profileId)
      .eq("client_id", config.clientId);
    if (error) throw new Error("Não foi possível revogar a concessão.");
    try {
      await db.from("system_audit_logs").insert({
        severity: "INFO",
        subsystem: "chatgpt_mcp_oauth",
        route: "/workspace/configuracoes/integracoes",
        message: "Concessão ChatGPT MCP revogada",
        error_payload: {
          storeId,
          actorId,
          targetProfileId: data.profileId,
          clientId: config.clientId,
          action: "grant_revoke",
          timestamp: new Date().toISOString(),
        },
      });
    } catch {
      // Telemetria não bloqueia a revogação
    }
    return { success: true };
  });

/** OAuth consent UI only returns the explicitly registered client and current user. */
export const getChatGptMcpConsentContext = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  if (!identity?.id) return { status: "login" as const };
  const { getEnvVar } = await import("@/lib/env");
  const config = (await import("./chatgpt-mcp.server")).chatGptMcpConfig();
  const callback = getEnvVar("WAESY_CHATGPT_MCP_REDIRECT_URI");
  if (!config || !callback) return { status: "unavailable" as const };
  try {
    const url = new URL(callback);
    if (
      url.origin !== "https://chatgpt.com" ||
      url.username ||
      url.password ||
      url.hash ||
      url.search
    )
      return { status: "unavailable" as const };
  } catch {
    return { status: "unavailable" as const };
  }
  const db = getServerClient();
  const [grants, members] = await Promise.all([
    db
      .from("store_mcp_oauth_grants")
      .select("store_id,access_level")
      .eq("profile_id", identity.id)
      .eq("client_id", config.clientId)
      .eq("active", true)
      .gt("expires_at", new Date().toISOString())
      .limit(100),
    db
      .from("workspace_members")
      .select("store_id,role")
      .eq("profile_id", identity.id)
      .eq("is_active", true)
      .limit(100),
  ]);
  if (grants.error || members.error) return { status: "unavailable" as const };
  const ids = (members.data || [])
    .filter((m) =>
      ["owner", "admin", "manager", "seller", "stock", "finance", "content", "support"].includes(
        m.role,
      ),
    )
    .map((m) => m.store_id)
    .filter((id) => (grants.data || []).some((g) => g.store_id === id));
  if (!ids.length) return { status: "unavailable" as const };
  const { data: stores, error } = await db
    .from("stores")
    .select("id,name,plan_tier,subscription_tier,subscription_status,trial_ends_at")
    .in("id", ids)
    .eq("is_active", true);
  if (error) return { status: "unavailable" as const };
  const workspaces = (stores || [])
    .map((s) => ({
      name: s.name,
      access: effectiveMcpLevel(
        resolveMcpPlanLevel(s),
        grants.data?.find((g) => g.store_id === s.id)?.access_level,
      ),
    }))
    .filter((s) => s.access !== "none");
  if (!workspaces.length) return { status: "unavailable" as const };
  return {
    status: "ready" as const,
    clientId: config.clientId,
    callback,
    userId: identity.id,
    workspaces,
  };
});
