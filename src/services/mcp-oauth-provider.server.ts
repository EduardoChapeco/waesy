/**
 * mcp-oauth-provider.server.ts — Provedor OAuth 2.1 + PKCE S256 Dual-Audience
 *
 * Isolamento absoluto:
 * - `waesy-mcp-tenant`: sempre preso a (user_id, store_id, role, scopes). Jamais emite isPlatformAdmin=true.
 * - `waesy-mcp-admin`: exclusivo para profiles.role IN ('platform_admin','master'), TTL curto (30m).
 * Todos os codes e tokens são armazenados exclusivamente como hash SHA-256.
 */

import { createHash, randomBytes } from "node:crypto";
import { getServerClient } from "@/lib/supabase";
import {
  DEFAULT_MCP_GLOBAL_CONTROLS,
  resolveEffectiveStoreMcpPolicy,
  type EffectiveStoreMcpPolicy,
  type McpAudience,
  type McpGlobalControlsDTO,
  type McpPlanPolicyDTO,
  type McpStoreOverrideDTO,
} from "@/lib/mcp/mcp-policy-engine";
import type { CommercialModuleId } from "@/lib/architecture/module-plan-governance";

export function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function computePkceS256Challenge(verifier: string): string {
  return createHash("sha256")
    .update(verifier)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function verifyPkceS256(verifier: string, expectedChallenge: string): boolean {
  if (!verifier || !expectedChallenge) return false;
  return computePkceS256Challenge(verifier) === expectedChallenge;
}

export function isAllowedMcpRedirectUri(rawUri: string): boolean {
  try {
    const parsed = new URL(rawUri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function extractActiveStoreAddons(rawEnabledModules: unknown): CommercialModuleId[] {
  if (Array.isArray(rawEnabledModules)) {
    return rawEnabledModules.filter((m): m is CommercialModuleId => typeof m === "string" && m.trim().length > 0);
  }
  if (rawEnabledModules && typeof rawEnabledModules === "object") {
    return Object.entries(rawEnabledModules as Record<string, unknown>)
      .filter(([, enabled]) => enabled === true)
      .map(([key]) => key as CommercialModuleId);
  }
  return [];
}

export const TENANT_MCP_SCOPE_CATALOG: Array<{ scope: string; label: string; write?: boolean }> = [
  { scope: "catalog:read", label: "Catálogo e Produtos (Leitura)" },
  { scope: "catalog:write", label: "Catálogo e Estoque (Escrita)", write: true },
  { scope: "orders:read", label: "Pedidos e Entregas (Leitura)" },
  { scope: "orders:write", label: "Pedidos e Status (Escrita)", write: true },
  { scope: "crm:read", label: "CRM e Leads (Leitura)" },
  { scope: "crm:write", label: "CRM e Leads (Escrita)", write: true },
  { scope: "editorial:read", label: "Calendário Editorial (Leitura)" },
  { scope: "editorial:write", label: "Calendário Editorial (Escrita)", write: true },
  { scope: "marketing:read", label: "Marketing, Anúncios e Métricas (Leitura)" },
  { scope: "marketing:write", label: "Marketing e Campanhas (Escrita)", write: true },
  { scope: "sponsors:read", label: "Patrocinadores e ROI (Leitura)" },
  { scope: "affiliates:read", label: "Afiliados e Comissões (Leitura)" },
  { scope: "forms:read", label: "Formulários e Submissões (Leitura)" },
  { scope: "tasks:read", label: "Tarefas e Projetos (Leitura)" },
  { scope: "tasks:write", label: "Tarefas e Projetos (Escrita)", write: true },
  { scope: "tourism:read", label: "Turismo, Viagens e Vouchers (Leitura)" },
  { scope: "tourism:write", label: "Turismo e Propostas (Escrita)", write: true },
  { scope: "financial:read", label: "Financeiro e Caixa (Leitura)" },
  { scope: "corporate_email:read", label: "E-mail Corporativo (Leitura)" },
  { scope: "corporate_email:write", label: "E-mail Corporativo (Envio com HITL)", write: true },
  { scope: "builder:read", label: "Builder e App Oficial (Leitura)" },
  { scope: "builder:write", label: "Builder e App Oficial (Escrita)", write: true },
  { scope: "workspace:read", label: "Unidades e Workspace (Leitura)" },
];

export const ADMIN_MCP_SCOPE_CATALOG: Array<{ scope: string; label: string; write?: boolean }> = [
  { scope: "admin:read", label: "Diagnóstico Global, Lojas, FinOps e Auditoria (Leitura)" },
  { scope: "admin:plans:write", label: "Planos, Limites MCP e Overrides de Loja", write: true },
  { scope: "admin:tenants:write", label: "Gestão de Lojas, Módulos e Suspensão (HITL)", write: true },
  { scope: "admin:cms:write", label: "Vitrines, Banners e Hotpages Globais", write: true },
  { scope: "admin:security:write", label: "Kill-Switches, Revogação OAuth e KYC (HITL)", write: true },
];

export async function registerMcpOAuthClient(input: {
  clientName: string;
  redirectUris: string[];
  audience: McpAudience;
  createdBy?: string | null;
}) {
  const supabase = getServerClient();
  const prefix = input.audience === "waesy-mcp-admin" ? "wmcp_adm_cli_" : "wmcp_cli_";
  const clientId = `${prefix}${randomBytes(12).toString("hex")}`;

  const { data, error } = await (supabase.from("mcp_oauth_clients") as any)
    .insert({
      client_id: clientId,
      client_name: input.clientName.trim().slice(0, 120),
      redirect_uris: input.redirectUris,
      audience: input.audience,
      token_endpoint_auth_method: "none",
      is_active: true,
      created_by: input.createdBy || null,
    })
    .select("client_id, client_name, redirect_uris, audience, created_at")
    .single();

  if (error || !data) {
    throw new Error(`Falha ao registrar cliente OAuth MCP: ${error?.message || "unknown"}`);
  }

  return data;
}

export async function issueMcpOAuthAuthorizationCode(input: {
  clientId: string;
  userId: string;
  storeId: string | null;
  audience: McpAudience;
  scopes: string[];
  redirectUri: string;
  codeChallenge: string;
}): Promise<{ code: string; expiresAt: string }> {
  const supabase = getServerClient();
  const cleanScopes = Array.from(
    new Set(input.scopes.map((s) => s.trim()).filter((s) => s.length > 0 && s !== "*")),
  );
  if (cleanScopes.length === 0) {
    throw new Error("Selecione ao menos um escopo explícito (wildcard '*' não é permitido).");
  }
  if (input.audience === "waesy-mcp-tenant" && !input.storeId) {
    throw new Error("OAuth de tenant exige uma loja (store_id) vinculada.");
  }

  const rawCode = `wmcp_code_${randomBytes(24).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString(); // 5 minutos

  const { error } = await (supabase.from("mcp_oauth_codes") as any).insert({
    code_hash: sha256Hex(rawCode),
    client_id: input.clientId,
    user_id: input.userId,
    store_id: input.audience === "waesy-mcp-admin" ? null : input.storeId,
    audience: input.audience,
    scopes: cleanScopes,
    redirect_uri: input.redirectUri,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Falha ao emitir authorization_code OAuth: ${error.message}`);
  }

  return { code: rawCode, expiresAt };
}

export async function exchangeMcpOAuthCodeForTokens(input: {
  clientId: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
}) {
  const supabase = getServerClient();
  const codeHash = sha256Hex(input.code.trim());

  const { data: codeRow, error: readErr } = await (supabase.from("mcp_oauth_codes") as any)
    .select("*")
    .eq("code_hash", codeHash)
    .eq("client_id", input.clientId)
    .maybeSingle();

  if (readErr || !codeRow) {
    throw new Error("invalid_grant: código de autorização inválido.");
  }
  if (codeRow.consumed_at) {
    throw new Error("invalid_grant: código já utilizado.");
  }
  if (new Date(codeRow.expires_at).getTime() <= Date.now()) {
    throw new Error("invalid_grant: código expirado.");
  }
  if (codeRow.redirect_uri !== input.redirectUri) {
    throw new Error("invalid_grant: redirect_uri divergente.");
  }
  if (!verifyPkceS256(input.codeVerifier, codeRow.code_challenge)) {
    throw new Error("invalid_grant: falha na verificação PKCE S256.");
  }

  // Consome atomicamente (impede corrida/replay de authorization_code)
  const { data: consumedRow, error: consumeErr } = await (supabase.from("mcp_oauth_codes") as any)
    .update({ consumed_at: new Date().toISOString() })
    .eq("code_hash", codeHash)
    .is("consumed_at", null)
    .select("code_hash")
    .maybeSingle();

  if (consumeErr || !consumedRow?.code_hash) {
    throw new Error("invalid_grant: código já utilizado ou inválido.");
  }

  const audience = codeRow.audience as McpAudience;
  const isAdmin = audience === "waesy-mcp-admin";
  const accessTtlSec = isAdmin ? 1800 : 7200; // 30min Admin | 2h Tenant
  const refreshTtlSec = isAdmin ? 86400 : 86400 * 14; // 24h Admin | 14d Tenant

  const rawAccess = `${isAdmin ? "wmcp_adm_" : "wmcp_oat_"}${randomBytes(28).toString("hex")}`;
  const rawRefresh = `${isAdmin ? "wmcp_admr_" : "wmcp_oar_"}${randomBytes(28).toString("hex")}`;

  const expiresAt = new Date(Date.now() + accessTtlSec * 1000).toISOString();
  const refreshExpiresAt = new Date(Date.now() + refreshTtlSec * 1000).toISOString();

  const { error: insertErr } = await (supabase.from("mcp_oauth_tokens") as any).insert({
    client_id: codeRow.client_id,
    user_id: codeRow.user_id,
    store_id: isAdmin ? null : codeRow.store_id,
    audience,
    scopes: codeRow.scopes,
    access_token_hash: sha256Hex(rawAccess),
    refresh_token_hash: sha256Hex(rawRefresh),
    expires_at: expiresAt,
    refresh_expires_at: refreshExpiresAt,
  });

  if (insertErr) {
    throw new Error(`server_error: falha ao emitir token OAuth (${insertErr.message})`);
  }

  return {
    access_token: rawAccess,
    token_type: "Bearer",
    expires_in: accessTtlSec,
    refresh_token: rawRefresh,
    scope: (codeRow.scopes || []).join(" "),
    audience,
    ...(codeRow.store_id ? { store_id: codeRow.store_id } : {}),
  };
}

export async function refreshMcpOAuthTokens(input: {
  clientId: string;
  refreshToken: string;
}) {
  const supabase = getServerClient();
  const refreshHash = sha256Hex(input.refreshToken.trim());

  const { data: tokenRow } = await (supabase.from("mcp_oauth_tokens") as any)
    .select("*")
    .eq("refresh_token_hash", refreshHash)
    .eq("client_id", input.clientId)
    .is("revoked_at", null)
    .maybeSingle();

  if (!tokenRow) {
    throw new Error("invalid_grant: refresh_token inválido ou revogado.");
  }
  if (tokenRow.refresh_expires_at && new Date(tokenRow.refresh_expires_at).getTime() <= Date.now()) {
    throw new Error("invalid_grant: refresh_token expirado.");
  }

  const audience = tokenRow.audience as McpAudience;
  const isAdmin = audience === "waesy-mcp-admin";
  const accessTtlSec = isAdmin ? 1800 : 7200;
  const refreshTtlSec = isAdmin ? 86400 : 86400 * 14;

  const rawAccess = `${isAdmin ? "wmcp_adm_" : "wmcp_oat_"}${randomBytes(28).toString("hex")}`;
  const rawRefresh = `${isAdmin ? "wmcp_admr_" : "wmcp_oar_"}${randomBytes(28).toString("hex")}`;

  // Rotaciona atomicamente: impede replay / corrida de múltiplos refreshes simultâneos
  const { data: revokedRow, error: revokeErr } = await (supabase.from("mcp_oauth_tokens") as any)
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", tokenRow.id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (revokeErr || !revokedRow?.id) {
    throw new Error("invalid_grant: refresh_token já utilizado ou revogado.");
  }

  const { error: insertErr } = await (supabase.from("mcp_oauth_tokens") as any).insert({
    client_id: tokenRow.client_id,
    user_id: tokenRow.user_id,
    store_id: tokenRow.store_id,
    audience,
    scopes: tokenRow.scopes,
    access_token_hash: sha256Hex(rawAccess),
    refresh_token_hash: sha256Hex(rawRefresh),
    expires_at: new Date(Date.now() + accessTtlSec * 1000).toISOString(),
    refresh_expires_at: new Date(Date.now() + refreshTtlSec * 1000).toISOString(),
  });

  if (insertErr) {
    throw new Error(`Falha ao emitir novos tokens OAuth MCP: ${insertErr.message}`);
  }

  return {
    access_token: rawAccess,
    token_type: "Bearer",
    expires_in: accessTtlSec,
    refresh_token: rawRefresh,
    scope: (tokenRow.scopes || []).join(" "),
    audience,
    ...(tokenRow.store_id ? { store_id: tokenRow.store_id } : {}),
  };
}

export async function resolveMcpOAuthAccessToken(
  rawToken: string,
  expectedAudience: McpAudience,
): Promise<{
  id: string;
  role: string;
  store_id: string | null;
  storeRole: string | null;
  memberships: Array<{ store_id: string; role: string }>;
  isPlatformAdmin: boolean;
  mcpScopes: string[];
  mcpAudience: McpAudience;
  oauthClientId: string;
  authVia: "oauth_tenant" | "oauth_admin";
} | null> {
  const clean = String(rawToken || "").trim();
  if (!clean) return null;

  const supabase = getServerClient();
  const tokenHash = sha256Hex(clean);

  const { data: row } = await (supabase.from("mcp_oauth_tokens") as any)
    .select("id, client_id, user_id, store_id, audience, scopes, expires_at, revoked_at")
    .eq("access_token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (!row) return null;
  if (row.audience !== expectedAudience) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  const { data: clientRow } = await (supabase.from("mcp_oauth_clients") as any)
    .select("is_active, audience")
    .eq("client_id", row.client_id)
    .maybeSingle();
  if (!clientRow || clientRow.is_active === false || clientRow.audience !== expectedAudience) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", row.user_id)
    .maybeSingle();

  if (!profile?.id) return null;

  // Atualiza telemetria de uso sem bloquear
  void (supabase.from("mcp_oauth_tokens") as any)
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", row.id)
    .then(() => null, () => null);

  if (expectedAudience === "waesy-mcp-admin") {
    const isPlatformAdmin = ["platform_admin", "master"].includes(String(profile.role || ""));
    if (!isPlatformAdmin) return null;
    return {
      id: profile.id,
      role: String(profile.role),
      store_id: null,
      storeRole: null,
      memberships: [],
      isPlatformAdmin: true,
      mcpScopes: Array.isArray(row.scopes) ? row.scopes : [],
      mcpAudience: "waesy-mcp-admin",
      oauthClientId: row.client_id,
      authVia: "oauth_admin",
    };
  }

  // Tenant OAuth: NUNCA eleva para platform_admin, sempre travado em row.store_id
  if (!row.store_id) return null;
  const { data: membership } = await supabase
    .from("workspace_members")
    .select("store_id, role")
    .eq("profile_id", row.user_id)
    .eq("store_id", row.store_id)
    .eq("is_active", true)
    .maybeSingle();

  const resolvedRole = membership?.role || null;
  if (!resolvedRole) return null;

  return {
    id: profile.id,
    role: resolvedRole,
    store_id: row.store_id,
    storeRole: resolvedRole,
    memberships: [{ store_id: row.store_id, role: resolvedRole }],
    isPlatformAdmin: false, // Invariante Zero-Trust: OAuth de tenant nunca concede privilégio global
    mcpScopes: Array.isArray(row.scopes) ? row.scopes : [],
    mcpAudience: "waesy-mcp-tenant",
    oauthClientId: row.client_id,
    authVia: "oauth_tenant",
  };
}

export async function loadEffectiveStoreMcpPolicy(storeId: string): Promise<{
  policy: EffectiveStoreMcpPolicy;
  todayCallsUsed: number;
  globalControls: McpGlobalControlsDTO;
}> {
  const supabase = getServerClient();
  const today = new Date().toISOString().slice(0, 10);

  const [storeRes, overrideRes, globalRes, usageRes] = await Promise.all([
    supabase.from("stores").select("id, plan_tier, enabled_modules").eq("id", storeId).maybeSingle(),
    (supabase.from("mcp_store_overrides") as any).select("*").eq("store_id", storeId).maybeSingle(),
    (supabase.from("mcp_global_controls") as any).select("*").eq("id", "global").maybeSingle(),
    (supabase.from("mcp_usage_daily") as any)
      .select("external_calls, internal_calls")
      .eq("store_id", storeId)
      .eq("usage_date", today)
      .maybeSingle(),
  ]);

  const planTier = storeRes.data?.plan_tier || "free";
  const { data: planPolicyRow } = await (supabase.from("mcp_plan_policies") as any)
    .select("*")
    .eq("plan_tier", String(planTier).toLowerCase())
    .maybeSingle()
    .then((r: any) => r, () => ({ data: null }));

  const hasValidPlanPolicy =
    planPolicyRow &&
    (typeof planPolicyRow.allow_external_oauth === "boolean" ||
      typeof planPolicyRow.daily_calls_limit === "number");
  const planPolicy: Partial<McpPlanPolicyDTO> | null = hasValidPlanPolicy
    ? {
        allowExternalOauth: Boolean(planPolicyRow.allow_external_oauth),
        allowWriteTools: Boolean(planPolicyRow.allow_write_tools),
        dailyCallsLimit: Number(planPolicyRow.daily_calls_limit ?? 50),
        rpmLimit: Number(planPolicyRow.rpm_limit ?? 10),
        maxOauthClients: Number(planPolicyRow.max_oauth_clients ?? 0),
        allowedModules: Array.isArray(planPolicyRow.allowed_modules) ? planPolicyRow.allowed_modules : [],
        blockedTools: Array.isArray(planPolicyRow.blocked_tools) ? planPolicyRow.blocked_tools : [],
      }
    : null;

  const hasValidStoreOverride =
    overrideRes?.data &&
    (typeof overrideRes.data.is_mcp_blocked === "boolean" ||
      Array.isArray(overrideRes.data.blocked_tools) ||
      Array.isArray(overrideRes.data.extra_allowed_modules));
  const storeOverride: McpStoreOverrideDTO | null = hasValidStoreOverride
    ? {
        storeId,
        isMcpBlocked: Boolean(overrideRes.data.is_mcp_blocked),
        allowExternalOauth: overrideRes.data.allow_external_oauth,
        allowWriteTools: overrideRes.data.allow_write_tools,
        dailyCallsLimit: overrideRes.data.daily_calls_limit,
        rpmLimit: overrideRes.data.rpm_limit,
        maxOauthClients: overrideRes.data.max_oauth_clients,
        extraAllowedModules: Array.isArray(overrideRes.data.extra_allowed_modules)
          ? overrideRes.data.extra_allowed_modules
          : [],
        blockedModules: Array.isArray(overrideRes.data.blocked_modules)
          ? overrideRes.data.blocked_modules
          : [],
        blockedTools: Array.isArray(overrideRes.data.blocked_tools)
          ? overrideRes.data.blocked_tools
          : [],
        notes: overrideRes.data.notes || null,
      }
    : null;

  const hasValidGlobalControls =
    globalRes?.data &&
    (typeof globalRes.data.external_oauth_enabled === "boolean" ||
      typeof globalRes.data.write_tools_enabled === "boolean" ||
      typeof globalRes.data.admin_mcp_enabled === "boolean");
  const globalControls: McpGlobalControlsDTO = hasValidGlobalControls
    ? {
        externalOauthEnabled:
          typeof globalRes.data.external_oauth_enabled === "boolean"
            ? globalRes.data.external_oauth_enabled
            : DEFAULT_MCP_GLOBAL_CONTROLS.externalOauthEnabled,
        writeToolsEnabled:
          typeof globalRes.data.write_tools_enabled === "boolean"
            ? globalRes.data.write_tools_enabled
            : DEFAULT_MCP_GLOBAL_CONTROLS.writeToolsEnabled,
        adminMcpEnabled:
          typeof globalRes.data.admin_mcp_enabled === "boolean"
            ? globalRes.data.admin_mcp_enabled
            : DEFAULT_MCP_GLOBAL_CONTROLS.adminMcpEnabled,
        globallyBlockedTools: Array.isArray(globalRes.data.globally_blocked_tools)
          ? globalRes.data.globally_blocked_tools
          : [],
      }
    : DEFAULT_MCP_GLOBAL_CONTROLS;

  const activeAddons: CommercialModuleId[] = extractActiveStoreAddons(
    (storeRes.data as any)?.enabled_modules,
  );

  const policy = resolveEffectiveStoreMcpPolicy({
    planTier,
    planPolicy,
    activeAddons,
    storeOverride,
    globalControls,
  });

  const todayCallsUsed =
    Number(usageRes?.data?.external_calls || 0) + Number(usageRes?.data?.internal_calls || 0);

  return { policy, todayCallsUsed, globalControls };
}

export async function recordStoreMcpUsage(params: {
  storeId: string;
  isExternal: boolean;
  isWrite: boolean;
  wasBlocked?: boolean;
}) {
  try {
    const supabase = getServerClient();
    const today = new Date().toISOString().slice(0, 10);
    const incExternal = params.isExternal && !params.wasBlocked ? 1 : 0;
    const incInternal = !params.isExternal && !params.wasBlocked ? 1 : 0;
    const incWrite = params.isWrite && !params.wasBlocked ? 1 : 0;
    const incBlocked = params.wasBlocked ? 1 : 0;

    if (typeof (supabase as any).rpc === "function") {
      const rpcRes = await (supabase as any).rpc("increment_mcp_usage_daily", {
        p_store_id: params.storeId,
        p_usage_date: today,
        p_external: incExternal,
        p_internal: incInternal,
        p_write: incWrite,
        p_blocked: incBlocked,
      });
      if (!rpcRes?.error) return;
    }

    const { data: existing } = await (supabase.from("mcp_usage_daily") as any)
      .select("external_calls, internal_calls, write_calls, blocked_calls")
      .eq("store_id", params.storeId)
      .eq("usage_date", today)
      .maybeSingle();

    await (supabase.from("mcp_usage_daily") as any).upsert(
      {
        store_id: params.storeId,
        usage_date: today,
        external_calls: Number(existing?.external_calls || 0) + incExternal,
        internal_calls: Number(existing?.internal_calls || 0) + incInternal,
        write_calls: Number(existing?.write_calls || 0) + incWrite,
        blocked_calls: Number(existing?.blocked_calls || 0) + incBlocked,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id,usage_date" },
    );
  } catch {
    // Telemetria nunca bloqueia execução
  }
}
