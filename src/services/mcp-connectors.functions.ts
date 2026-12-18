/**
 * mcp-connectors.functions.ts — Gerenciamento Zero-Trust de Servidores MCP Externos
 * Credenciais cifradas em repouso (AES-256-GCM via crypto-vault.server) na tabela ai_mcp_servers.
 * Expõe descoberta real via JSON-RPC 2.0 `tools/list` e invocação `tools/call` para o Copilot.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, MANAGER_ROLES } from "@/lib/server-access";
import { cleanApiKey, decryptSecret, encryptSecret, maskSecret, signOAuthState } from "@/lib/crypto-vault.server";
import {
  assertSafeExternalMcpUrl,
  discoverExternalMcpOAuthMetadata,
  discoverExternalMcpTools,
  generatePkcePair,
  invokeExternalMcpTool,
  META_ADS_OFFICIAL_MCP_ENDPOINT,
  META_ADS_OFFICIAL_MCP_SCOPES,
  refreshMcpOAuthToken,
  type ExternalMcpAuthType,
  type ExternalMcpToolDescriptor,
  type ExternalMcpTransport,
} from "@/lib/ai/mcp-client";

export interface PublicExternalMcpServerDTO {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  endpointUrl: string;
  transport: ExternalMcpTransport;
  authType: ExternalMcpAuthType;
  authHeaderName: string | null;
  keyHint: string | null;
  oauthConnected: boolean;
  tokenExpiresAt: string | null;
  oauthScopes: string[];
  isActive: boolean;
  toolCount: number;
  toolsManifest: ExternalMcpToolDescriptor[];
  healthStatus: "pending" | "healthy" | "degraded" | "error";
  lastError: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const registerServerSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nome deve ter no mínimo 2 caracteres").max(120),
  description: z.string().trim().max(400).optional(),
  endpointUrl: z.string().trim().url("Informe uma URL HTTPS válida"),
  transport: z.enum(["http_json_rpc", "sse", "streamable_http"]).default("http_json_rpc"),
  authType: z.enum(["none", "bearer", "api_key_header", "basic", "oauth2_pkce"]).default("none"),
  authHeaderName: z.string().trim().max(64).optional(),
  secret: z.string().trim().max(2048).optional(),
  syncOnSave: z.boolean().default(true),
});

const serverIdSchema = z.object({
  id: z.string().uuid(),
});

const toggleServerSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
});

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || `mcp-${Date.now().toString(36)}`;
}

function mapServerRowToPublicDto(row: any): PublicExternalMcpServerDTO {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description || null,
    endpointUrl: row.endpoint_url,
    transport: (row.transport || "http_json_rpc") as ExternalMcpTransport,
    authType: (row.auth_type || "none") as ExternalMcpAuthType,
    authHeaderName: row.auth_header_name || null,
    keyHint: row.key_hint || null,
    oauthConnected: Boolean(row.auth_type === "oauth2_pkce" && (row.key_hint || row.encrypted_secret)),
    tokenExpiresAt: row.token_expires_at || null,
    oauthScopes: Array.isArray(row.oauth_scopes) ? row.oauth_scopes.map((s: unknown) => String(s)) : [],
    isActive: Boolean(row.is_active),
    toolCount: Number(row.tool_count || 0),
    toolsManifest: Array.isArray(row.tools_manifest) ? row.tools_manifest : [],
    healthStatus: row.health_status || "pending",
    lastError: row.last_error || null,
    lastSyncedAt: row.last_synced_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const PUBLIC_MCP_SELECT =
  "id, name, slug, description, endpoint_url, transport, auth_type, auth_header_name, key_hint, token_expires_at, oauth_scopes, is_active, tools_manifest, tool_count, health_status, last_error, last_synced_at, created_at, updated_at";

/**
 * Resolve segredo valido para chamadas MCP externas com refresh transparente OAuth 2.1.
 */
async function resolveFreshExternalMcpSecret(supabase: any, row: any): Promise<string | null> {
  let secret: string | null = row.encrypted_secret ? decryptSecret(row.encrypted_secret) : null;

  if (row.auth_type === "oauth2_pkce" && row.oauth_token_endpoint && row.encrypted_refresh_token) {
    const expiresMs = row.token_expires_at ? Date.parse(String(row.token_expires_at)) : NaN;
    const isNearExpiry = !secret || (Number.isFinite(expiresMs) && expiresMs - Date.now() < 5 * 60_000);
    if (isNearExpiry) {
      try {
        const refreshToken = decryptSecret(String(row.encrypted_refresh_token));
        let clientSecret: string | null = null;
        if (String(row.endpoint_url || "").includes("mcp.facebook.com") && row.store_id) {
          const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
          const creds = await resolveMarketingCredentials(supabase, String(row.store_id)).catch(() => null);
          clientSecret = creds?.meta?.appSecret || null;
        }
        const refreshed = await refreshMcpOAuthToken({
          tokenEndpoint: String(row.oauth_token_endpoint),
          refreshToken,
          clientId: row.oauth_client_id || null,
          clientSecret,
        });
        secret = refreshed.accessToken;
        const nextExpiresAt = refreshed.expiresInSeconds
          ? new Date(Date.now() + refreshed.expiresInSeconds * 1000).toISOString()
          : null;
        await supabase
          .from("ai_mcp_servers")
          .update({
            encrypted_secret: encryptSecret(refreshed.accessToken),
            key_hint: maskSecret(refreshed.accessToken),
            ...(refreshed.refreshToken ? { encrypted_refresh_token: encryptSecret(refreshed.refreshToken) } : {}),
            ...(nextExpiresAt ? { token_expires_at: nextExpiresAt } : {}),
          })
          .eq("id", row.id)
          .then(() => null, () => null);
      } catch {
        // Mantem token anterior para devolver erro honesto do servidor se estiver expirado
      }
    }
  }

  // Se for Meta Ads MCP oficial e nao houver token proprio ainda, reutiliza credencial da loja se disponivel
  if (!secret && String(row.endpoint_url || "").includes("mcp.facebook.com") && row.store_id) {
    try {
      const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
      const creds = await resolveMarketingCredentials(supabase, String(row.store_id));
      if (creds?.meta?.effectiveAccessToken) {
        secret = creds.meta.effectiveAccessToken;
      }
    } catch (err) { console.warn("[mcp-connectors.functions] non-blocking operation failed:", err); }
  }

  return secret;
}

export const listExternalMcpServers = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicExternalMcpServerDTO[]> => {
    const identity = await getServerIdentity();
    if (!identity?.id) return [];

    const supabase = getServerClient();
    const { data, error } = await (supabase as any)
      .from("ai_mcp_servers")
      .select(PUBLIC_MCP_SELECT)
      .eq("user_id", identity.id)
      .order("updated_at", { ascending: false });

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data.map(mapServerRowToPublicDto);
  }
);

export const registerExternalMcpServer = createServerFn({ method: "POST" })
  .validator(registerServerSchema)
  .handler(async ({ data }): Promise<PublicExternalMcpServerDTO> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Acesso negado: faça login para conectar um servidor MCP externo.");
    }

    // Validação rigorosa anti-SSRF antes de qualquer gravação ou chamada HTTP
    const safeUrl = assertSafeExternalMcpUrl(data.endpointUrl);
    const cleanedSecret = data.secret ? cleanApiKey(data.secret) : undefined;

    if (data.authType !== "none" && data.authType !== "oauth2_pkce" && !cleanedSecret && !data.id) {
      throw new Error("Informe o token ou chave de autenticação do servidor MCP.");
    }

    const supabase = getServerClient();
    let existingRow: any = null;
    if (data.id) {
      const { data: found } = await (supabase as any)
        .from("ai_mcp_servers")
        .select("*")
        .eq("id", data.id)
        .eq("user_id", identity.id)
        .maybeSingle();
      if (!found) {
        throw new Error("Servidor MCP não encontrado.");
      }
      existingRow = found;
    }

    let plainSecretForSync: string | null = cleanedSecret || null;
    let encryptedSecretToSave: string | null = existingRow?.encrypted_secret || null;
    let keyHintToSave: string | null = existingRow?.key_hint || null;

    if (data.authType === "none") {
      encryptedSecretToSave = null;
      keyHintToSave = null;
      plainSecretForSync = null;
    } else if (cleanedSecret) {
      encryptedSecretToSave = encryptSecret(cleanedSecret);
      keyHintToSave = maskSecret(cleanedSecret);
    } else if (existingRow?.encrypted_secret) {
      plainSecretForSync = decryptSecret(existingRow.encrypted_secret);
    }

    let toolsManifest: ExternalMcpToolDescriptor[] = Array.isArray(existingRow?.tools_manifest)
      ? existingRow.tools_manifest
      : [];
    let healthStatus: "pending" | "healthy" | "degraded" | "error" = existingRow?.health_status || "pending";
    let lastError: string | null = null;
    let lastSyncedAt: string | null = existingRow?.last_synced_at || null;

    if (data.syncOnSave) {
      try {
        toolsManifest = await discoverExternalMcpTools({
          endpointUrl: safeUrl.toString(),
          transport: data.transport,
          authType: data.authType,
          authHeaderName: data.authHeaderName || null,
          secret: plainSecretForSync,
        });
        healthStatus = toolsManifest.length > 0 ? "healthy" : "degraded";
        lastSyncedAt = new Date().toISOString();
      } catch (syncErr: any) {
        healthStatus = "error";
        lastError = syncErr?.message || "Falha ao consultar tools/list no servidor MCP.";
      }
    }

    const storeId = identity.store_id || (identity as any)?.activeStoreId || (identity as any)?.storeId || null;
    const baseSlug = existingRow?.slug || `${toSlug(data.name)}-${Date.now().toString(36).slice(-4)}`;

    const payload = {
      user_id: identity.id,
      store_id: storeId,
      name: data.name,
      slug: baseSlug,
      description: data.description || null,
      endpoint_url: safeUrl.toString(),
      transport: data.transport,
      auth_type: data.authType,
      auth_header_name: data.authType === "api_key_header" ? data.authHeaderName || "x-api-key" : null,
      encrypted_secret: encryptedSecretToSave,
      key_hint: keyHintToSave,
      is_active: true,
      tools_manifest: toolsManifest,
      tool_count: toolsManifest.length,
      health_status: healthStatus,
      last_error: lastError,
      last_synced_at: lastSyncedAt,
    };

    const query = existingRow
      ? (supabase as any)
          .from("ai_mcp_servers")
          .update(payload)
          .eq("id", existingRow.id)
          .eq("user_id", identity.id)
      : (supabase as any).from("ai_mcp_servers").insert(payload);

    const { data: savedRow, error: saveError } = await query
      .select(
        "id, name, slug, description, endpoint_url, transport, auth_type, auth_header_name, key_hint, is_active, tools_manifest, tool_count, health_status, last_error, last_synced_at, created_at, updated_at"
      )
      .single();

    if (saveError || !savedRow) {
      throw new Error(saveError?.message || "Falha ao salvar configuração do servidor MCP.");
    }

    return mapServerRowToPublicDto(savedRow);
  });

export const syncExternalMcpServerTools = createServerFn({ method: "POST" })
  .validator(serverIdSchema)
  .handler(async ({ data }): Promise<PublicExternalMcpServerDTO> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Acesso negado.");
    }

    const supabase = getServerClient();
    const { data: row, error } = await (supabase as any)
      .from("ai_mcp_servers")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", identity.id)
      .single();

    if (error || !row) {
      throw new Error("Servidor MCP não encontrado.");
    }

    const secret = await resolveFreshExternalMcpSecret(supabase, row);
    let toolsManifest: ExternalMcpToolDescriptor[] = [];
    let healthStatus: "healthy" | "degraded" | "error" = "pending" as any;
    let lastError: string | null = null;

    try {
      toolsManifest = await discoverExternalMcpTools({
        endpointUrl: row.endpoint_url,
        transport: row.transport,
        authType: row.auth_type,
        authHeaderName: row.auth_header_name,
        secret,
      });
      healthStatus = toolsManifest.length > 0 ? "healthy" : "degraded";
    } catch (syncErr: any) {
      healthStatus = "error";
      lastError = syncErr?.message || "Erro na descoberta de ferramentas MCP.";
    }

    const { data: updated, error: updateErr } = await (supabase as any)
      .from("ai_mcp_servers")
      .update({
        tools_manifest: toolsManifest,
        tool_count: toolsManifest.length,
        health_status: healthStatus,
        last_error: lastError,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("user_id", identity.id)
      .select(
        "id, name, slug, description, endpoint_url, transport, auth_type, auth_header_name, key_hint, is_active, tools_manifest, tool_count, health_status, last_error, last_synced_at, created_at, updated_at"
      )
      .single();

    if (updateErr || !updated) {
      throw new Error(updateErr?.message || "Falha ao atualizar manifesto MCP.");
    }

    return mapServerRowToPublicDto(updated);
  });

export const toggleExternalMcpServer = createServerFn({ method: "POST" })
  .validator(toggleServerSchema)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { error } = await (supabase as any)
      .from("ai_mcp_servers")
      .update({ is_active: data.isActive })
      .eq("id", data.id)
      .eq("user_id", identity.id);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteExternalMcpServer = createServerFn({ method: "POST" })
  .validator(serverIdSchema)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { error } = await (supabase as any)
      .from("ai_mcp_servers")
      .delete()
      .eq("id", data.id)
      .eq("user_id", identity.id);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Helper interno server-side para injetar ferramentas MCP externas ativas no prompt do Copilot.
 */
export async function listActiveExternalMcpToolsForUser(
  userId: string,
  opts?: { storeId?: string | null },
): Promise<
  Array<{
    compositeToolName: string;
    serverId: string;
    serverSlug: string;
    serverName: string;
    toolName: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }>
> {
  if (!userId) return [];
  try {
    const supabase = getServerClient();
    const scopedStoreId = opts?.storeId ? String(opts.storeId).trim() : "";
    let query = (supabase as any)
      .from("ai_mcp_servers")
      .select("id, slug, name, store_id, user_id, tools_manifest")
      .eq("is_active", true)
      .neq("health_status", "error");

    if (scopedStoreId) {
      query = query.or(`store_id.eq.${scopedStoreId},and(store_id.is.null,user_id.eq.${userId})`);
    } else {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query.limit(15);

    if (error || !Array.isArray(data)) return [];

    const out: Array<{
      compositeToolName: string;
      serverId: string;
      serverSlug: string;
      serverName: string;
      toolName: string;
      description: string;
      inputSchema: Record<string, unknown>;
    }> = [];

    for (const srv of data) {
      if (scopedStoreId) {
        if (srv.store_id && String(srv.store_id) !== scopedStoreId) continue;
        if (!srv.store_id && String(srv.user_id) !== String(userId)) continue;
      }
      const tools = Array.isArray(srv.tools_manifest) ? srv.tools_manifest : [];
      for (const tool of tools) {
        if (!tool?.name) continue;
        out.push({
          compositeToolName: `mcp_ext:${srv.slug}:${tool.name}`,
          serverId: srv.id,
          serverSlug: srv.slug,
          serverName: srv.name,
          toolName: tool.name,
          description: String(tool.description || tool.name),
          inputSchema: tool.inputSchema || { type: "object", properties: {} },
        });
      }
    }

    return out;
  } catch {
    return [];
  }
}

/**
 * Executa uma tool externa nomeada como `mcp_ext:<slug>:<toolName>` em nome do usuário dono.
 */
export async function invokeExternalMcpToolForUser(
  userId: string,
  compositeToolName: string,
  args: Record<string, unknown>,
  opts?: { storeId?: string | null; db?: ReturnType<typeof getServerClient> },
): Promise<{
  status: "success" | "error";
  serverName?: string;
  toolName: string;
  content: Array<{ type: "text"; text: string }>;
  rawResult?: any;
}> {
  const parts = compositeToolName.split(":");
  if (parts.length < 3 || parts[0] !== "mcp_ext") {
    return {
      status: "error",
      toolName: compositeToolName,
      content: [{ type: "text", text: `Identificador de ferramenta MCP externa inválido: ${compositeToolName}` }],
    };
  }

  const serverSlug = parts[1];
  const realToolName = parts.slice(2).join(":");
  const scopedStoreId = opts?.storeId ? String(opts.storeId).trim() : "";

  const supabase = opts?.db || getServerClient();
  let srvQuery = (supabase as any)
    .from("ai_mcp_servers")
    .select("*")
    .eq("slug", serverSlug)
    .eq("is_active", true);

  if (scopedStoreId) {
    srvQuery = srvQuery.or(`store_id.eq.${scopedStoreId},and(store_id.is.null,user_id.eq.${userId})`);
  } else {
    srvQuery = srvQuery.eq("user_id", userId);
  }

  const { data: srv, error } = await srvQuery.maybeSingle();

  if (error || !srv) {
    return {
      status: "error",
      toolName: realToolName,
      content: [
        {
          type: "text",
          text: `Servidor MCP externo "${serverSlug}" não encontrado ou inativo para o usuário.`,
        },
      ],
    };
  }

  if (scopedStoreId) {
    const isCrossTenant = Boolean(srv.store_id && String(srv.store_id) !== scopedStoreId);
    const isForeignPersonal = Boolean(!srv.store_id && String(srv.user_id) !== String(userId));
    if (isCrossTenant || isForeignPersonal) {
      return {
        status: "error",
        toolName: realToolName,
        content: [
          {
            type: "text",
            text: `Acesso negado: conector remoto "${serverSlug}" não pertence à loja ativa.`,
          },
        ],
      };
    }
  }

  try {
    const secret = await resolveFreshExternalMcpSecret(supabase, srv);
    const result = await invokeExternalMcpTool(
      {
        endpointUrl: srv.endpoint_url,
        transport: srv.transport,
        authType: srv.auth_type,
        authHeaderName: srv.auth_header_name,
        secret,
      },
      realToolName,
      args || {}
    );

    return {
      status: result.status,
      serverName: srv.name,
      toolName: realToolName,
      content: [{ type: "text", text: result.textSummary }],
      rawResult: result.rawResult,
    };
  } catch (err: any) {
    return {
      status: "error",
      serverName: srv.name,
      toolName: realToolName,
      content: [
        {
          type: "text",
          text: `Erro ao invocar ferramenta externa "${realToolName}" em ${srv.name}: ${err?.message || "Falha de conexão"}`,
        },
      ],
    };
  }
}

const startOAuthFlowSchema = z.object({
  preset: z.enum(["meta_ads_official", "custom"]).default("meta_ads_official"),
  storeId: z.string().uuid().optional(),
  endpointUrl: z.string().trim().url().optional(),
  name: z.string().trim().min(2).max(120).optional(),
  clientId: z.string().trim().max(255).optional(),
  scopes: z.array(z.string().trim().min(1)).max(15).optional(),
  returnTo: z.string().trim().max(255).default("/workspace/marketing/anuncios"),
  origin: z.string().trim().url().optional(),
});

/**
 * Inicia fluxo OAuth 2.1 + PKCE para conectar servidor remoto (ex: https://mcp.facebook.com/ads).
 * Gera PKCE S256, assina state HMAC-SHA256 e persiste configuracao inicial em `ai_mcp_servers`.
 */
export const startExternalMcpOAuthFlow = createServerFn({ method: "POST" })
  .validator(startOAuthFlowSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Acesso negado: faca login para iniciar a conexao OAuth.");
    }

    const isMetaPreset = data.preset === "meta_ads_official";
    const endpointUrl = isMetaPreset
      ? META_ADS_OFFICIAL_MCP_ENDPOINT
      : String(data.endpointUrl || "").trim();
    const safeUrl = assertSafeExternalMcpUrl(endpointUrl);

    const serverName = data.name || (isMetaPreset ? "Meta Ads Remoto" : `Conector ${safeUrl.hostname}`);
    const serverSlug = isMetaPreset ? "meta-ads-oficial" : toSlug(serverName);
    const scopes =
      data.scopes && data.scopes.length > 0
        ? data.scopes
        : isMetaPreset
          ? [...META_ADS_OFFICIAL_MCP_SCOPES]
          : [];

    const supabase = getServerClient();
    const storeId =
      data.storeId || identity.store_id || (identity as any)?.activeStoreId || (identity as any)?.storeId || null;
    if (data.storeId) {
      assertStoreAccess(identity, MANAGER_ROLES, data.storeId);
    }

    // Descobre metadados OAuth 2.1 (ou fallback oficial da Meta)
    const oauthMeta = await discoverExternalMcpOAuthMetadata(safeUrl.toString());

    // Resolve Client ID (informado -> Meta App configurado no cofre da loja/master -> env)
    let resolvedClientId = data.clientId || "";
    if (!resolvedClientId && isMetaPreset) {
      try {
        const { resolveMarketingCredentials } = await import("@/services/marketing-credentials.server");
        const creds = await resolveMarketingCredentials(supabase, storeId);
        resolvedClientId = creds?.meta?.appId || "";
      } catch (err) { console.warn("[mcp-connectors.functions] non-blocking operation failed:", err); }
    }

    // Resolve origin para redirect_uri
    let resolvedOrigin = data.origin || "";
    if (!resolvedOrigin) {
      try {
        const { getRequest } = await import("@tanstack/start-server-core");
        const req = getRequest();
        if (req?.url) resolvedOrigin = new URL(req.url).origin;
      } catch (err) { console.warn("[mcp-connectors.functions] non-blocking operation failed:", err); }
    }
    if (!resolvedOrigin) {
      resolvedOrigin = (typeof process !== "undefined" && process.env?.PUBLIC_APP_URL) || "https://waesy.com.br";
    }
    const redirectUri = `${resolvedOrigin.replace(/\/+$/, "")}/api/auth/mcp/callback`;

    // Se servidor suportar RFC 7591 Dynamic Client Registration e ainda nao houver client_id
    if (!resolvedClientId && oauthMeta.registrationEndpoint) {
      try {
        const regUrl = assertSafeExternalMcpUrl(oauthMeta.registrationEndpoint);
        const regRes = await fetch(regUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            client_name: "Waesy Workspace",
            redirect_uris: [redirectUri],
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
            token_endpoint_auth_method: "none",
          }),
          redirect: "manual",
          signal: AbortSignal.timeout(8000),
        });
        if (regRes.ok) {
          const regJson = (await regRes.json().catch(() => ({}))) as Record<string, any>;
          if (typeof regJson.client_id === "string" && regJson.client_id.trim()) {
            resolvedClientId = regJson.client_id.trim();
          }
        }
      } catch {
        // segue para validacao abaixo
      }
    }

    // Upsert do servidor na tabela ai_mcp_servers sem sobrescrever conector de outra loja do mesmo gestor
    let effectiveSlug = serverSlug;
    let existing: { id: string; store_id?: string | null } | null = null;
    const { data: primaryMatch } = await (supabase as any)
      .from("ai_mcp_servers")
      .select("id, store_id")
      .eq("user_id", identity.id)
      .eq("slug", serverSlug)
      .maybeSingle();

    if (primaryMatch?.id && storeId && primaryMatch.store_id && String(primaryMatch.store_id) !== String(storeId)) {
      effectiveSlug = `${serverSlug.slice(0, 50)}-${String(storeId).replace(/-/g, "").slice(0, 8)}`;
      const { data: storeSlugMatch } = await (supabase as any)
        .from("ai_mcp_servers")
        .select("id, store_id")
        .eq("user_id", identity.id)
        .eq("slug", effectiveSlug)
        .maybeSingle();
      existing = storeSlugMatch || null;
    } else {
      existing = primaryMatch || null;
    }

    const baseRow = {
      user_id: identity.id,
      store_id: storeId,
      name: serverName,
      slug: effectiveSlug,
      description: isMetaPreset
        ? "Conector remoto oficial Meta Ads (OAuth 2.1 PKCE)"
        : `Conector remoto OAuth 2.1 (${safeUrl.hostname})`,
      endpoint_url: safeUrl.toString(),
      transport: "streamable_http",
      auth_type: "oauth2_pkce",
      oauth_client_id: resolvedClientId || null,
      oauth_authorization_endpoint: oauthMeta.authorizationEndpoint,
      oauth_token_endpoint: oauthMeta.tokenEndpoint,
      oauth_scopes: scopes,
      oauth_metadata: {
        issuer: oauthMeta.issuer,
        registration_endpoint: oauthMeta.registrationEndpoint,
        preset: data.preset,
      },
      is_active: true,
    };

    const { data: savedServer, error: saveErr } = existing?.id
      ? await (supabase as any)
          .from("ai_mcp_servers")
          .update(baseRow)
          .eq("id", existing.id)
          .eq("user_id", identity.id)
          .select("id")
          .single()
      : await (supabase as any)
          .from("ai_mcp_servers")
          .insert({ ...baseRow, health_status: "pending" })
          .select("id")
          .single();

    if (saveErr || !savedServer?.id) {
      throw new Error(saveErr?.message || "Falha ao preparar conector remoto OAuth.");
    }

    if (!resolvedClientId) {
      return {
        configured: false as const,
        serverId: String(savedServer.id),
        endpointUrl: safeUrl.toString(),
        authUrl: null,
        message:
          "Informe o App ID da Meta nas configuracoes da conta ou conclua o registro do aplicativo para autorizar OAuth 2.1.",
      };
    }

    const pkce = await generatePkcePair();
    const state = signOAuthState({
      serverId: String(savedServer.id),
      userId: identity.id,
      storeId: storeId || "",
      codeVerifier: pkce.codeVerifier,
      tokenEndpoint: oauthMeta.tokenEndpoint,
      clientId: resolvedClientId,
      returnTo: data.returnTo || "/workspace/marketing/anuncios",
      isMetaPreset,
    });

    const authUrlObj = new URL(oauthMeta.authorizationEndpoint);
    authUrlObj.searchParams.set("response_type", "code");
    authUrlObj.searchParams.set("client_id", resolvedClientId);
    authUrlObj.searchParams.set("redirect_uri", redirectUri);
    authUrlObj.searchParams.set("state", state);
    authUrlObj.searchParams.set("code_challenge", pkce.codeChallenge);
    authUrlObj.searchParams.set("code_challenge_method", pkce.codeChallengeMethod);
    if (scopes.length > 0) {
      authUrlObj.searchParams.set("scope", scopes.join(","));
    }

    return {
      configured: true as const,
      serverId: String(savedServer.id),
      endpointUrl: safeUrl.toString(),
      authUrl: authUrlObj.toString(),
      message: null,
    };
  });
