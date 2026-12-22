/**
 * ai-connectors-vault.functions.ts — Central de Conectores Seguros de IA (Server-Side Secret Vault)
 * Gerencia credenciais e tokens de integração externa (Google, Microsoft, Slack, Notion, GitHub, Vercel, E-mail)
 * com blindagem Zero-Trust: tokens nunca são transmitidos para o frontend.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";

const ConnectorProviderSchema = z.enum([
  "google",
  "microsoft",
  "slack",
  "notion",
  "github",
  "vercel",
  "email",
  "custom",
]);

export type ConnectorProvider = z.infer<typeof ConnectorProviderSchema>;

export interface PublicConnectorDTO {
  id: string;
  provider: ConnectorProvider;
  status: "connected" | "disconnected" | "error" | "needs_reauth";
  scopes: string[];
  accountIdentifier?: string | null;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

const saveConnectorSchema = z.object({
  provider: ConnectorProviderSchema,
  accountIdentifier: z.string().min(2),
  scopes: z.array(z.string()).default([]),
  credentials: z.record(z.any()),
});

const providerOnlySchema = z.object({
  provider: ConnectorProviderSchema,
});

/**
 * Lista todos os conectores do usuário (retornando apenas dados públicos e mascarados)
 */
export const listUserConnectors = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicConnectorDTO[]> => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    if (!identity?.id) return [];

    const { data: rows, error } = await db
      .from("ai_connectors")
      .select("id, provider, status, scopes, account_identifier, last_synced_at, created_at, updated_at")
      .eq("user_id", identity.id);

    if (error || !rows) return [];

    return rows.map((r: any) => ({
      id: r.id,
      provider: r.provider,
      status: r.status,
      scopes: r.scopes || [],
      accountIdentifier: r.account_identifier,
      lastSyncedAt: r.last_synced_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },
);

async function probeConnectorCredentials(params: {
  provider: string;
  credentials: Record<string, any>;
  accountIdentifier?: string | null;
  storeId?: string | null;
  db: ReturnType<typeof getServerClient>;
}): Promise<{ ok: boolean; message: string; resolvedAccount?: string }> {
  const { extractConnectorToken } = await import("./ai-connectors-secrets.server");
  const token = extractConnectorToken(params.credentials);

  if (params.provider === "email") {
    // Integração 100% nativa com o módulo de E-mail Corporativo do Waesy
    if (!params.storeId) {
      return {
        ok: false,
        message: "Nenhuma loja ativa vinculada. Abra uma loja com E-mail Corporativo configurado em /workspace/atendimento/email.",
      };
    }
    const [{ data: storeRow }, { data: aliases }] = await Promise.all([
      params.db.from("stores").select("id, name, slug, custom_domain, settings").eq("id", params.storeId).maybeSingle(),
      params.db
        .from("corporate_email_aliases")
        .select("alias_address")
        .eq("store_id", params.storeId)
        .eq("is_active", true)
        .limit(10),
    ]);
    const settings = ((storeRow?.settings as any) || {}) as Record<string, any>;
    const configuredAccounts = Array.isArray(settings.corporate_email_accounts)
      ? settings.corporate_email_accounts
      : [];
    const primaryMailbox =
      params.accountIdentifier?.trim() ||
      configuredAccounts[0]?.address ||
      aliases?.[0]?.alias_address ||
      null;

    const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
    if (!primaryMailbox && configuredAccounts.length === 0 && (aliases || []).length === 0) {
      return {
        ok: false,
        message: "Configure ao menos uma caixa ou alias em /workspace/atendimento/email antes de conectar o Waesy Mail.",
      };
    }
    return {
      ok: true,
      resolvedAccount: primaryMailbox || `${storeRow?.slug || "loja"}@waesy.com.br`,
      message: `Waesy Corporate Mail nativo vinculado (${primaryMailbox || "caixa da loja"}${hasResend ? " • Resend ativo" : " • leitura/rascunho ativo"}).`,
    };
  }

  if (params.provider === "github") {
    if (!token) return { ok: false, message: "Personal Access Token GitHub obrigatório." };
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Waesy-Copilot-Agent/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, message: `GitHub rejeitou o token (HTTP ${res.status}).` };
    const gh = (await res.json()) as { login?: string };
    return { ok: true, resolvedAccount: gh.login || params.accountIdentifier || undefined, message: `GitHub autenticado como @${gh.login || "usuario"}.` };
  }

  if (params.provider === "vercel") {
    if (!token) return { ok: false, message: "API Token Vercel obrigatório." };
    const res = await fetch("https://api.vercel.com/v2/user", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, message: `Vercel rejeitou o token (HTTP ${res.status}).` };
    const vc = (await res.json()) as { user?: { username?: string } };
    return { ok: true, resolvedAccount: vc.user?.username || params.accountIdentifier || undefined, message: `Vercel autenticada (${vc.user?.username || "conta"}).` };
  }

  if (params.provider === "notion") {
    if (!token) return { ok: false, message: "Internal Integration Token do Notion obrigatório." };
    const res = await fetch("https://api.notion.com/v1/users/me", {
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, message: `Notion rejeitou o token (HTTP ${res.status}).` };
    return { ok: true, message: "Integração Notion validada com sucesso." };
  }

  if (params.provider === "slack") {
    if (!token) return { ok: false, message: "Bot Token Slack obrigatório." };
    const res = await fetch("https://slack.com/api/auth.test", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    const slackJson = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; team?: string };
    if (!res.ok || !slackJson?.ok) {
      return { ok: false, message: slackJson?.error || `Slack rejeitou o token (HTTP ${res.status}).` };
    }
    return { ok: true, resolvedAccount: slackJson.team || params.accountIdentifier || undefined, message: `Slack conectado ao workspace ${slackJson.team || "ativo"}.` };
  }

  if (params.provider === "google") {
    if (!token) return { ok: false, message: "Token OAuth Google obrigatório. Não é possível conectar apenas com e-mail." };
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, message: `Google OAuth rejeitou o token (HTTP ${res.status}).` };
    const gUser = (await res.json()) as { email?: string; name?: string };
    return { ok: true, resolvedAccount: gUser.email || gUser.name || undefined, message: `Google Workspace conectado (${gUser.email || gUser.name || "conta"}).` };
  }

  if (params.provider === "microsoft") {
    if (!token) return { ok: false, message: "Token OAuth Microsoft Graph obrigatório. Não é possível conectar apenas com e-mail." };
    const res = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, message: `Microsoft Graph rejeitou o token (HTTP ${res.status}).` };
    const mUser = (await res.json()) as { mail?: string; userPrincipalName?: string };
    return { ok: true, resolvedAccount: mUser.mail || mUser.userPrincipalName || undefined, message: `Microsoft 365 conectado (${mUser.mail || mUser.userPrincipalName || "conta"}).` };
  }

  return { ok: false, message: `Validação ativa não suportada para o provedor "${params.provider}".` };
}

/**
 * Salva ou atualiza as credenciais de um conector no cofre criptografado SOMENTE após validação real
 */
export const saveConnectorCredentials = createServerFn({ method: "POST" })
  .validator(saveConnectorSchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    if (!identity?.id) {
      throw new Error("Usuário não autenticado");
    }

    const probe = await probeConnectorCredentials({
      provider: data.provider,
      credentials: data.credentials,
      accountIdentifier: data.accountIdentifier,
      storeId: identity.store_id || null,
      db,
    });

    if (!probe.ok) {
      throw new Error(`Falha de autenticação do conector ${data.provider}: ${probe.message}`);
    }

    const { encryptSecretPayload } = await import("./ai-connectors-secrets.server");
    const encrypted = encryptSecretPayload({
      ...data.credentials,
      ...(data.provider === "email" ? { nativeWaesyMail: true, storeId: identity.store_id } : {}),
    });

    const { data: saved, error } = await db
      .from("ai_connectors")
      .upsert(
        {
          user_id: identity.id,
          provider: data.provider,
          status: "connected",
          scopes: data.scopes,
          account_identifier: probe.resolvedAccount || data.accountIdentifier,
          encrypted_credentials: encrypted,
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,provider" },
      )
      .select("id, provider, status, scopes, account_identifier, updated_at")
      .single();

    if (error || !saved) {
      throw new Error(`Falha ao registrar conector no cofre: ${error?.message || "erro"}`);
    }

    return {
      success: true,
      connector: saved,
      message: probe.message,
    };
  });

/**
 * Testa conectividade real da credencial salva no cofre criptografado
 */
export const testAiConnectorConnection = createServerFn({ method: "POST" })
  .validator(providerOnlySchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Usuário não autenticado");
    }

    const { getDecryptedConnectorCredentialsForUser } = await import(
      "./ai-connectors-secrets.server"
    );
    const record = await getDecryptedConnectorCredentialsForUser(identity.id, data.provider);
    if (!record && data.provider !== "email") {
      return {
        ok: false,
        status: "disconnected" as const,
        message: `Conector "${data.provider}" não está configurado.`,
      };
    }

    let ok = false;
    let message = "";
    try {
      const probe = await probeConnectorCredentials({
        provider: data.provider,
        credentials: record?.credentials || {},
        accountIdentifier: record?.accountIdentifier || null,
        storeId: identity.store_id || null,
        db,
      });
      ok = probe.ok;
      message = probe.message;
    } catch (err: any) {
      ok = false;
      message = err?.message || `Falha ao validar ${data.provider}.`;
    }

    if (record) {
      await db
        .from("ai_connectors")
        .update({
          status: ok ? "connected" : "error",
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", identity.id)
        .eq("provider", data.provider);
    }

    return {
      ok,
      status: ok ? ("connected" as const) : ("error" as const),
      message,
    };
  });

/**
 * Desconecta e revoga as credenciais de um conector
 */
export const disconnectConnector = createServerFn({ method: "POST" })
  .validator(providerOnlySchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    if (!identity?.id) {
      throw new Error("Usuário não autenticado");
    }

    const { error } = await db
      .from("ai_connectors")
      .update({
        status: "disconnected",
        encrypted_credentials: null,
        account_identifier: null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", identity.id)
      .eq("provider", data.provider);

    if (error) {
      throw new Error("Falha ao desconectar conector");
    }

    return { success: true };
  });

export const disconnectUserConnector = disconnectConnector;
