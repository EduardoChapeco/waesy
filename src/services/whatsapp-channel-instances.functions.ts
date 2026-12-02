import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, requireStoreVerticalAccess, STAFF_ROLES, MANAGER_ROLES } from "@/lib/server-access";
import { encryptSecret, decryptSecret } from "@/lib/crypto-vault.server";
import { getEnvVar } from "@/lib/env";
import {
  buildEvolutionWebhookConfig,
  buildEvolutionWebhookUrl,
  ensureEvolutionWebhookRegisteredDetailed,
  resolveWebhookOrigin,
} from "./whatsapp-evolution-config.server";
import {
  reconcileEvolutionWebhookIfNeeded,
  runEvolutionDeltaSyncForInstance,
} from "./whatsapp-evolution-sync.server";
import { assertStoreWhatsAppInstanceAvailable } from "@/lib/architecture/module-plan-governance";
import { slugify } from "@/lib/slug-utils";

const ProviderSchema = z.enum(["meta_cloud_api", "evolution_api", "wasender_api", "instagram_graph_api", "render_bridge", "custom_webhook"]);
const ModeSchema = z.enum(["official", "unofficial"]);

export type WhatsAppInstanceEffectivePermissions = {
  can_view: boolean;
  can_reply: boolean;
  can_manage_qr: boolean;
  can_manage_groups: boolean;
  can_sync_history: boolean;
  only_assigned_or_sector: boolean;
  can_transfer: boolean;
  can_close: boolean;
};

export type WhatsAppChannelInstanceDTO = {
  id: string;
  store_id: string;
  display_name: string;
  provider: z.infer<typeof ProviderSchema>;
  connection_mode: z.infer<typeof ModeSchema>;
  instance_key: string;
  status: string;
  is_active: boolean;
  is_default: boolean;
  sync_mode?: "new_only" | "manual_full" | "recent_window";
  phone_number_id: string | null;
  business_account_id: string | null;
  display_phone_number: string | null;
  external_instance_id: string | null;
  webhook_url: string | null;
  public_config: Record<string, any>;
  capabilities: Record<string, any>;
  health_status: Record<string, any>;
  last_health_check_at: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  created_at: string;
  updated_at: string;
  effective_permissions?: WhatsAppInstanceEffectivePermissions;
};

const PublicFields = "id, store_id, display_name, provider, connection_mode, instance_key, status, is_active, is_default, sync_mode, phone_number_id, business_account_id, display_phone_number, external_instance_id, webhook_url, public_config, capabilities, health_status, last_health_check_at, last_error_code, last_error_message, created_at, updated_at";

const ALLOWED_WHATSAPP_SYNC_MODES = new Set(["new_only", "manual_full", "recent_window"]);

function normalizeWhatsAppSyncMode(value: unknown): "new_only" | "manual_full" | "recent_window" {
  const raw = String(value || "").trim().toLowerCase();
  if (ALLOWED_WHATSAPP_SYNC_MODES.has(raw)) {
    return raw as "new_only" | "manual_full" | "recent_window";
  }
  if (raw === "full" || raw === "full_history" || raw === "all" || raw === "retroactive") {
    return "manual_full";
  }
  if (raw === "recent" || raw === "window") {
    return "recent_window";
  }
  return "new_only";
}

async function requireMaster() {
  const identity = await getServerIdentity();
  if (identity.role !== "platform_admin") throw new Error("Acesso restrito ao Admin Master.");
  return identity;
}

async function audit(instanceId: string | null, storeId: string, actorId: string, action: string, severity: "info" | "warning" | "error" = "info", metadata: Record<string, unknown> = {}) {
  try {
    const res = await getServerClient()
      .from("whatsapp_channel_audit_events")
      .insert({ instance_id: instanceId, store_id: storeId, actor_id: actorId || null, action, severity, metadata });
    if (res?.error) {
      console.warn(`[whatsapp-audit] Falha ao persistir evento ${action}:`, res.error.message);
    }
  } catch (err: any) {
    console.warn(`[whatsapp-audit] Exceção ao persistir evento ${action}:`, err?.message || err);
  }
}

export const listWorkspaceWhatsAppInstances = createServerFn({ method: "GET" })
  .validator((input?: { store_id?: string; storeId?: string }) => input)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data?.store_id || data?.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!targetStoreId || !identity.id) return [] as WhatsAppChannelInstanceDTO[];
    assertStoreAccess(identity, STAFF_ROLES, targetStoreId);

    const db = getServerClient();
    const membership = (identity.memberships || []).find((m) => m.store_id === targetStoreId);
    const effectiveRole = membership?.role || identity.role;
    const isSupervisor =
      [...MANAGER_ROLES].includes(effectiveRole as any) ||
      identity.role === "platform_admin" ||
      identity.role === "master";

    const [{ data: list, error }, { data: memberPermRows }] = await Promise.all([
      db.from("whatsapp_channel_instances").select(PublicFields).eq("store_id", targetStoreId).order("created_at", { ascending: false }),
      isSupervisor
        ? Promise.resolve({ data: [] as any[] })
        : db
            .from("whatsapp_instance_member_permissions")
            .select("instance_id, can_view, can_reply, can_manage_qr, can_manage_groups, can_sync_history, only_assigned_or_sector, can_transfer, can_close")
            .eq("store_id", targetStoreId)
            .eq("profile_id", identity.id),
    ]);
    if (error) throw new Error(`Falha ao listar instâncias WhatsApp: ${error.message}`);

    const permMap = new Map<string, any>();
    for (const row of memberPermRows || []) {
      if ((row as any).instance_id) permMap.set(String((row as any).instance_id), row);
    }

    const enriched: WhatsAppChannelInstanceDTO[] = [];
    for (const raw of (list || []) as WhatsAppChannelInstanceDTO[]) {
      if (isSupervisor) {
        enriched.push({
          ...raw,
          effective_permissions: {
            can_view: true,
            can_reply: true,
            can_manage_qr: true,
            can_manage_groups: true,
            can_sync_history: true,
            only_assigned_or_sector: false,
            can_transfer: true,
            can_close: true,
          },
        });
        continue;
      }
      const p = permMap.get(raw.id);
      if (p && p.can_view === false) continue;
      enriched.push({
        ...raw,
        effective_permissions: {
          can_view: p ? Boolean(p.can_view) : true,
          can_reply: p ? Boolean(p.can_reply) : true,
          can_manage_qr: p ? Boolean(p.can_manage_qr) : false,
          can_manage_groups: p ? Boolean(p.can_manage_groups) : false,
          can_sync_history: p ? Boolean(p.can_sync_history) : false,
          only_assigned_or_sector: p ? Boolean(p.only_assigned_or_sector) : false,
          can_transfer: p ? Boolean(p.can_transfer) : true,
          can_close: p ? Boolean(p.can_close) : true,
        },
      });
    }
    return enriched;
  });

export const listMasterWhatsAppInstances = createServerFn({ method: "GET" }).handler(async () => {
  await requireMaster();
  const { data, error } = await getServerClient().from("whatsapp_channel_instances").select(PublicFields).order("store_id").order("created_at", { ascending: false });
  if (error) throw new Error(`Falha ao listar instâncias globais: ${error.message}`);
  return (data || []) as WhatsAppChannelInstanceDTO[];
});

const SaveSchema = z.object({
  storeId: z.string().uuid().optional(),
  id: z.string().uuid().optional(),
  displayName: z.string().trim().min(2).max(100),
  provider: ProviderSchema,
  connectionMode: ModeSchema,
  instanceKey: z.string().trim().min(2).max(100).regex(/^[a-z0-9][a-z0-9_-]*$/),
  isActive: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  phoneNumberId: z.string().trim().max(100).optional(),
  businessAccountId: z.string().trim().max(100).optional(),
  displayPhoneNumber: z.string().trim().max(40).optional(),
  externalInstanceId: z.string().trim().max(150).optional(),
  webhookUrl: z.string().url().optional().or(z.literal("")),
  publicConfig: z.record(z.string(), z.unknown()).default({}),
  capabilities: z.record(z.string(), z.unknown()).default({}),
  secretPayload: z.record(z.string(), z.string()).default({}),
});

async function saveInstance(input: z.infer<typeof SaveSchema>, mode: "workspace" | "master") {
  const identity = mode === "master" ? await requireMaster() : await getServerIdentity();
  if (!identity.id) throw new Error("Identidade autenticada obrigatória para alterar instâncias.");
  const storeId = input.storeId || identity.store_id;
  if (!storeId) throw new Error("Loja obrigatória para a instância.");
  if (mode === "workspace") {
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    await requireStoreVerticalAccess("talk", storeId);
  }
  if (input.connectionMode === "official" && input.provider !== "meta_cloud_api" && input.provider !== "instagram_graph_api") {
    throw new Error("Integração oficial deve usar Meta Cloud API ou Instagram Graph API.");
  }
  if (input.connectionMode === "unofficial" && (input.provider === "meta_cloud_api" || input.provider === "instagram_graph_api")) {
    throw new Error("Integração oficial da Meta não pode ser marcada como não oficial.");
  }

  const db = getServerClient();
  if (mode === "workspace") {
    const [{ data: storeRow }, { data: existingInstances }] = await Promise.all([
      db.from("stores").select("id, name, slug, is_platform_root, plan_tier, settings").eq("id", storeId).single(),
      db.from("whatsapp_channel_instances").select("id, instance_key").eq("store_id", storeId),
    ]);
    const existingList = existingInstances || [];
    const isUpdatingExistingInstance = Boolean(
      (input.id && existingList.some((row: any) => row.id === input.id)) ||
        existingList.some((row: any) => row.instance_key === input.instanceKey)
    );
    assertStoreWhatsAppInstanceAvailable(storeRow, existingList.length, { isUpdatingExistingInstance });
  }
  const secretPayloadEncrypted = Object.keys(input.secretPayload).length > 0 ? encryptSecret(JSON.stringify(input.secretPayload)) : undefined;

  const targetIsDefault = Boolean(input.isDefault && input.isActive);
  if (targetIsDefault) {
    let demoteQuery = db
      .from("whatsapp_channel_instances")
      .update({ is_default: false, updated_at: new Date().toISOString() })
      .eq("store_id", storeId)
      .eq("is_default", true);
    if (input.id) {
      demoteQuery = demoteQuery.neq("id", input.id);
    }
    await demoteQuery;
  }

  const hasOfficialCredentials =
    input.connectionMode === "official" &&
    Boolean(
      (input.secretPayload?.access_token && input.secretPayload.access_token.trim()) ||
        (input.secretPayload?.page_access_token && input.secretPayload.page_access_token.trim()),
    ) &&
    (input.provider === "meta_cloud_api"
      ? Boolean(input.phoneNumberId && input.phoneNumberId.trim())
      : Boolean((input.businessAccountId && input.businessAccountId.trim()) || (input.externalInstanceId && input.externalInstanceId.trim())));

  const row = {
    ...(input.id ? { id: input.id } : {}),
    store_id: storeId,
    display_name: input.displayName,
    provider: input.provider,
    connection_mode: input.connectionMode,
    instance_key: input.instanceKey,
    status: !input.isActive ? "disabled" : hasOfficialCredentials ? "connected" : "pending",
    is_active: input.isActive,
    is_default: targetIsDefault,
    phone_number_id: input.phoneNumberId || null,
    business_account_id: input.businessAccountId || null,
    display_phone_number: input.displayPhoneNumber || null,
    external_instance_id: input.externalInstanceId || null,
    webhook_url: input.webhookUrl || null,
    public_config: input.publicConfig,
    capabilities: input.capabilities,
    ...(secretPayloadEncrypted ? { secret_payload_encrypted: secretPayloadEncrypted } : {}),
    updated_at: new Date().toISOString(),
    created_by: identity.id,
  };
  const { data, error } = await db.from("whatsapp_channel_instances").upsert(row, { onConflict: "store_id,instance_key" }).select(PublicFields).single();
  if (error) throw new Error(`Falha ao salvar instância WhatsApp: ${error.message}`);
  if (!data?.id) throw new Error("Instância salva sem identificador; operação abortada.");
  await audit(String(data.id), storeId, identity.id, input.id ? "instance.updated" : "instance.created", "info", { provider: input.provider, connection_mode: input.connectionMode, is_active: input.isActive });
  return data as WhatsAppChannelInstanceDTO;
}

export const saveWorkspaceWhatsAppInstance = createServerFn({ method: "POST" }).validator(SaveSchema.omit({ storeId: true })).handler(async ({ data }) => saveInstance(data, "workspace"));
export const saveMasterWhatsAppInstance = createServerFn({ method: "POST" }).validator(SaveSchema).handler(async ({ data }) => saveInstance(data, "master"));

const ToggleSchema = z.object({ id: z.string().uuid(), storeId: z.string().uuid().optional(), active: z.boolean() });
async function toggleInstance(input: z.infer<typeof ToggleSchema>, mode: "workspace" | "master") {
  const identity = mode === "master" ? await requireMaster() : await getServerIdentity();
  if (!identity.id) throw new Error("Identidade autenticada obrigatória para alterar instâncias.");
  const actorId = identity.id;
  const storeId = input.storeId || identity.store_id;
  if (!storeId) throw new Error("Loja autenticada obrigatória para alterar instâncias.");
  if (mode === "workspace") {
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    await requireStoreVerticalAccess("talk", storeId);
  }
  const db = getServerClient();
  const updatePayload: Record<string, unknown> = {
    is_active: input.active,
    status: input.active ? "pending" : "disabled",
    updated_at: new Date().toISOString(),
  };
  if (!input.active) {
    updatePayload.is_default = false;
  }
  const { data, error } = await db
    .from("whatsapp_channel_instances")
    .update(updatePayload)
    .eq("id", input.id)
    .eq("store_id", storeId)
    .select(PublicFields)
    .single();
  if (error) throw new Error(`Falha ao alterar status da instância: ${error.message}`);
  await audit(String(input.id), storeId, actorId, input.active ? "instance.enabled" : "instance.disabled", input.active ? "info" : "warning");
  return data as WhatsAppChannelInstanceDTO;
}
export const toggleWorkspaceWhatsAppInstance = createServerFn({ method: "POST" }).validator(ToggleSchema.omit({ storeId: true })).handler(async ({ data }) => toggleInstance(data, "workspace"));
export const toggleMasterWhatsAppInstance = createServerFn({ method: "POST" }).validator(ToggleSchema).handler(async ({ data }) => toggleInstance(data, "master"));

export const listWhatsAppChannelAudit = createServerFn({ method: "GET" }).validator(z.object({ instanceId: z.string().uuid().optional(), storeId: z.string().uuid().optional() }).optional()).handler(async ({ data }) => {
  const identity = await getServerIdentity();
  const db = getServerClient();
  let query = db.from("whatsapp_channel_audit_events").select("id, instance_id, store_id, actor_id, action, severity, request_id, metadata, created_at").order("created_at", { ascending: false }).limit(100);
  if (identity.role === "platform_admin") {
    if (data?.storeId) query = query.eq("store_id", data.storeId);
  } else {
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    query = query.eq("store_id", identity.store_id);
  }
  if (data?.instanceId) query = query.eq("instance_id", data.instanceId);
  const { data: rows, error } = await query;
  if (error) throw new Error(`Falha ao consultar auditoria de canais: ${error.message}`);
  return rows || [];
});


// ─── Integração Direta Evolution API server-side e QR Code ao vivo ───

const rawWebhookOrigin = resolveWebhookOrigin();
const DEFAULT_WEBHOOK_ORIGIN = rawWebhookOrigin;

async function ensureEvolutionWebhookRegistered(
  baseUrl: string,
  apiKey: string,
  externalName: string,
  webhookUrl: string,
): Promise<boolean> {
  if (!baseUrl || !apiKey || !externalName) return false;
  const result = await ensureEvolutionWebhookRegisteredDetailed(
    baseUrl,
    apiKey,
    externalName,
    webhookUrl,
  );
  return result.ok;
}

export async function resolveEvolutionGatewayConfig(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  instance?: { id?: string; public_config?: Record<string, unknown> | null; secret_payload_encrypted?: string | null } | null,
): Promise<{ baseUrl: string; apiKey: string }> {
  let baseUrl = "";
  let apiKey =
    (getEnvVar("EVOLUTION_API_KEY") || (typeof process !== "undefined" ? process.env?.EVOLUTION_API_KEY : "") || "").trim();

  const cfgUrl = typeof instance?.public_config?.base_url === "string" ? instance.public_config.base_url.trim() : "";
  if (cfgUrl && !cfgUrl.includes("147.15.61.45")) {
    baseUrl = cfgUrl.replace(/\/$/, "");
  }
  const envUrl =
    (getEnvVar("EVOLUTION_API_URL") || (typeof process !== "undefined" ? process.env?.EVOLUTION_API_URL : "") || "").trim();
  if (!baseUrl && envUrl && !envUrl.includes("147.15.61.45")) {
    baseUrl = envUrl.replace(/\/$/, "");
  }

  if (instance?.secret_payload_encrypted) {
    try {
      const parsed = JSON.parse(decryptSecret(instance.secret_payload_encrypted)) as Record<string, unknown>;
      if (!apiKey && typeof parsed.api_key === "string" && parsed.api_key.trim()) apiKey = parsed.api_key.trim();
      if (!baseUrl && typeof parsed.base_url === "string" && !parsed.base_url.includes("147.15.61.45")) {
        baseUrl = parsed.base_url.trim().replace(/\/$/, "");
      }
    } catch {
      // ignore
    }
  }

  if (storeId && (!baseUrl || !apiKey)) {
    const { data: rows } = await db
      .from("whatsapp_channel_instances")
      .select("id, store_id, public_config, secret_payload_encrypted")
      .eq("store_id", storeId)
      .eq("provider", "evolution_api")
      .not("secret_payload_encrypted", "is", null)
      .order("is_active", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(5);

    for (const row of rows || []) {
      if (String(row.store_id || "") !== String(storeId)) continue;
      const rCfg = (row.public_config && typeof row.public_config === "object" ? row.public_config : {}) as Record<string, unknown>;
      if (!baseUrl && typeof rCfg.base_url === "string" && rCfg.base_url.trim() && !rCfg.base_url.includes("147.15.61.45")) {
        baseUrl = rCfg.base_url.trim().replace(/\/$/, "");
      }
      if (row.secret_payload_encrypted) {
        try {
          const parsed = JSON.parse(decryptSecret(row.secret_payload_encrypted)) as Record<string, unknown>;
          if (!apiKey && typeof parsed.api_key === "string" && parsed.api_key.trim()) apiKey = parsed.api_key.trim();
          if (!baseUrl && typeof parsed.base_url === "string" && !parsed.base_url.includes("147.15.61.45")) {
            baseUrl = parsed.base_url.trim().replace(/\/$/, "");
          }
        } catch {
          // ignore
        }
      }
      if (baseUrl && apiKey) break;
    }
  }

  if (!baseUrl) {
    throw new Error("EVOLUTION_API_URL não configurada ou aponta para IP legado sem túnel HTTPS.");
  }
  if (!apiKey) {
    throw new Error("EVOLUTION_API_KEY não configurada no ambiente do servidor.");
  }
  return { baseUrl, apiKey };
}

export {
  classifyWhatsAppSessionHealth,
  type WhatsAppDiagnosticSessionState,
  type WhatsAppSessionHealthEvaluation,
} from "@/lib/whatsapp-session-health";
import { classifyWhatsAppSessionHealth } from "@/lib/whatsapp-session-health";

export function normalizeWhatsAppQrDataUri(rawQr: unknown): string | null {
  if (typeof rawQr !== "string") return null;
  const trimmed = rawQr.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) return trimmed;
  if (trimmed.startsWith("<svg")) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`;
  }
  return `data:image/png;base64,${trimmed}`;
}

export function extractEvolutionQrPayload(payload: Record<string, any> | null | undefined): {
  qrCodeBase64: string | null;
  pairingCode: string | null;
} {
  if (!payload || typeof payload !== "object") {
    return { qrCodeBase64: null, pairingCode: null };
  }
  const rawQr =
    payload?.base64 ||
    payload?.qrcode?.base64 ||
    payload?.data?.base64 ||
    payload?.data?.qrcode?.base64 ||
    payload?.qr ||
    null;
  const rawPairing =
    payload?.pairingCode ||
    payload?.qrcode?.pairingCode ||
    payload?.data?.pairingCode ||
    payload?.data?.qrcode?.pairingCode ||
    null;
  return {
    qrCodeBase64: normalizeWhatsAppQrDataUri(rawQr),
    pairingCode: typeof rawPairing === "string" && rawPairing.trim() ? rawPairing.trim() : null,
  };
}

export function normalizePhoneE164FromJid(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/@.*$/, "").replace(/\D/g, "");
  return digits.length >= 8 ? `+${digits}` : null;
}

export const ConnectQrSchema = z.object({
  id: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  mode: z.enum(["create", "reconnect"]).optional(),
  displayName: z.string().trim().min(2).max(100).default("WhatsApp Principal"),
  instanceKey: z.string().trim().min(2).max(80).regex(/^[a-z0-9][a-z0-9_-]*$/).optional(),
  department: z.string().trim().max(60).optional(),
  isGlobalMaster: z.boolean().default(false),
  autoImportHistory: z.boolean().default(false),
  forceNewQr: z.boolean().optional().default(false),
});

export async function _connectWhatsAppQrCodeInstance(data: z.infer<typeof ConnectQrSchema>) {
  const {
    id: instanceId,
    storeId: inputStoreId,
    mode: inputMode,
    displayName,
    instanceKey,
    department,
    isGlobalMaster,
    autoImportHistory,
    forceNewQr = false,
  } = data;

  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória para conectar WhatsApp.");

  const isMaster = identity.role === "platform_admin";
  if (isGlobalMaster && !isMaster) {
    throw new Error("Apenas o Admin Master pode configurar o Número Global da plataforma.");
  }
  const storeId = inputStoreId || identity.store_id;
  if (!storeId) throw new Error("Contexto de loja obrigatório para criar instância WhatsApp.");
  const db = getServerClient();
  const mode: "create" | "reconnect" = inputMode || (instanceId ? "reconnect" : "create");
  if (!isMaster) {
    const targetMembership = (identity.memberships || []).find((m) => m.store_id === storeId);
    const effectiveRole = targetMembership?.role || identity.role;
    const isManager = [...MANAGER_ROLES].includes(effectiveRole as any) || effectiveRole === "master";
    if (!isManager) {
      assertStoreAccess(identity, STAFF_ROLES, storeId);
      if (mode !== "reconnect" || !instanceId) {
        throw new Error("Apenas gerentes ou atendentes autorizados neste canal podem gerenciar pareamento QR.");
      }
      const { data: qrPerm } = await db
        .from("whatsapp_instance_member_permissions")
        .select("can_manage_qr")
        .eq("store_id", storeId)
        .eq("instance_id", instanceId)
        .eq("profile_id", identity.id)
        .maybeSingle();
      if (!qrPerm?.can_manage_qr) {
        throw new Error("Você não possui permissão para parear o QR Code deste canal WhatsApp.");
      }
    }
  }

  let existing: WhatsAppChannelInstanceDTO | null = null;
  if (mode === "reconnect" && instanceId) {
    const { data: found } = await db
      .from("whatsapp_channel_instances")
      .select(PublicFields)
      .eq("id", instanceId)
      .eq("store_id", storeId)
      .maybeSingle();
    if (!found) {
      throw new Error("Instância WhatsApp não encontrada nesta loja.");
    }
    existing = found as WhatsAppChannelInstanceDTO;
  }

  const shortStore = storeId.replace(/-/g, "").slice(0, 8);
  const cleanKey = (instanceKey || existing?.instance_key || `wa_${shortStore}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");

  if (mode === "create") {
    const [{ data: storeRow }, { data: existingInstances }] = await Promise.all([
      db.from("stores").select("id, name, slug, is_platform_root, plan_tier, settings").eq("id", storeId).maybeSingle(),
      db.from("whatsapp_channel_instances").select("id, instance_key, display_name").eq("store_id", storeId),
    ]);
    const existingList = existingInstances || [];
    const keyCollision = existingList.find((row: any) => String(row.instance_key).toLowerCase() === cleanKey);
    if (keyCollision) {
      throw new Error(
        `Já existe um canal WhatsApp com a chave "${cleanKey}" nesta loja (${keyCollision.display_name || cleanKey}). Escolha outro identificador para adicionar um novo número.`,
      );
    }
    if (!isMaster && storeRow) {
      assertStoreWhatsAppInstanceAvailable(storeRow, existingList.length, { isUpdatingExistingInstance: false });
    }
  }

  let externalName = existing?.external_instance_id || `waesy_${shortStore}_${cleanKey}`.slice(0, 48);
  const webhookUrl = buildEvolutionWebhookUrl(cleanKey);

  let qrBase64: string | null = null;
  let pairingCode: string | null = null;
  let connectionState: "connected" | "connecting" | "error" = "connecting";
  let gatewayErrorCode: string | null = null;
  let gatewayErrorMessage: string | null = null;
  let detectedPhone: string | null = existing?.display_phone_number || null;
  const { baseUrl, apiKey } = await resolveEvolutionGatewayConfig(db, storeId, existing as any);

  const fetchInstanceConnectQr = async (
    targetExternalName: string = externalName,
  ): Promise<{ qrCodeBase64: string | null; pairingCode: string | null; reportedOpenState: boolean }> => {
    const connectRes = await fetch(`${baseUrl}/instance/connect/${encodeURIComponent(targetExternalName)}`, {
      method: "GET",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!connectRes.ok) return { qrCodeBase64: null, pairingCode: null, reportedOpenState: false };
    const connectJson = (await connectRes.json().catch(() => ({}))) as Record<string, any>;
    const extracted = extractEvolutionQrPayload(connectJson);
    const stateVal = String(connectJson?.instance?.state || connectJson?.state || "").toLowerCase();
    return {
      ...extracted,
      reportedOpenState: stateVal === "open" && !extracted.qrCodeBase64,
    };
  };

  const purgeEvolutionInstanceSafe = async (targetExternalName: string) => {
    await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(targetExternalName)}`, {
      method: "DELETE",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    await fetch(`${baseUrl}/instance/delete/${encodeURIComponent(targetExternalName)}`, {
      method: "DELETE",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(6000),
    }).catch(() => null);
  };

  const createFreshEvolutionInstanceForQr = async (
    targetExternalName: string,
  ): Promise<{ ok: boolean; status: number; qrCodeBase64: string | null; pairingCode: string | null; rawJson: Record<string, any> }> => {
    const createRes = await fetch(`${baseUrl}/instance/create`, {
      method: "POST",
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instanceName: targetExternalName,
        qrcode: true,
        integration: "WHATSAPP-BAILEYS",
        webhook: buildEvolutionWebhookConfig(webhookUrl, apiKey),
      }),
      signal: AbortSignal.timeout(12000),
    });
    const createJson = (await createRes.json().catch(() => ({}))) as Record<string, any>;
    if (!createRes.ok) {
      return { ok: false, status: createRes.status, qrCodeBase64: null, pairingCode: null, rawJson: createJson };
    }
    const extracted = extractEvolutionQrPayload(createJson);
    return {
      ok: true,
      status: createRes.status,
      qrCodeBase64: extracted.qrCodeBase64,
      pairingCode: extracted.pairingCode,
      rawJson: createJson,
    };
  };

  const rotateAndCreateQr = async () => {
    const previousExternal = externalName;
    await purgeEvolutionInstanceSafe(previousExternal);
    externalName = `waesy_${shortStore}_${cleanKey}_${Date.now().toString(36)}`.slice(0, 48);
    const created = await createFreshEvolutionInstanceForQr(externalName);
    if (!created.ok) {
      throw new Error(
        created.rawJson?.response?.message?.[0] ||
          created.rawJson?.message ||
          `Evolution API HTTP ${created.status}`,
      );
    }
    qrBase64 = created.qrCodeBase64;
    pairingCode = created.pairingCode;
    if (!qrBase64) {
      const followUp = await fetchInstanceConnectQr(externalName);
      qrBase64 = followUp.qrCodeBase64;
      pairingCode = followUp.pairingCode || pairingCode;
    }
  };

  const existingStatusLower = String(existing?.status || "").toLowerCase();
  const existingCfg = ((existing?.public_config && typeof existing.public_config === "object"
    ? existing.public_config
    : {}) as Record<string, unknown>);
  const mustResetAndIssueQr = Boolean(
    forceNewQr ||
      (existing &&
        (existing.is_active === false ||
          existingStatusLower === "disconnected" ||
          existingStatusLower === "revoked" ||
          existingStatusLower === "degraded" ||
          existingStatusLower === "error" ||
          existingCfg.session_revoked === true)),
  );

  // 1. Verificar se a instância já existe na Evolution API (ou forçar reset limpo para emitir QR)
  try {
    if (mustResetAndIssueQr) {
      // Sessão local desconectada/revogada/degradada ou reset explícito:
      // NUNCA validar automaticamente como conectada — purga sessão travada e emite novo QR limpo.
      await purgeEvolutionInstanceSafe(externalName);
      const freshAttempt = await createFreshEvolutionInstanceForQr(externalName);
      if (freshAttempt.ok) {
        qrBase64 = freshAttempt.qrCodeBase64;
        pairingCode = freshAttempt.pairingCode;
        if (!qrBase64) {
          const connectAfterCreate = await fetchInstanceConnectQr(externalName);
          if (connectAfterCreate.reportedOpenState) {
            // Ainda devolveu state=open sem QR (socket zumbi persistente) -> rotaciona identificador
            await rotateAndCreateQr();
          } else {
            qrBase64 = connectAfterCreate.qrCodeBase64;
            pairingCode = connectAfterCreate.pairingCode || pairingCode;
          }
        }
      } else {
        await rotateAndCreateQr();
      }
      if (!qrBase64 && !pairingCode) {
        await rotateAndCreateQr();
      }
      detectedPhone = null;
    } else {
      const stateRes = await fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(externalName)}`, {
        method: "GET",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(8000),
      });

      if (stateRes.ok) {
        const stateJson = (await stateRes.json().catch(() => ({}))) as Record<string, any>;
        let rawState = String(stateJson?.instance?.state || stateJson?.state || "").toLowerCase();

        // Verificação rigorosa anti-zombie alinhada com classifyWhatsAppSessionHealth
        if (rawState === "open") {
          const infoRes = await fetch(`${baseUrl}/instance/fetchInstances?instanceName=${encodeURIComponent(externalName)}`, {
            method: "GET",
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(6000),
          }).catch(() => null);
          const infoList = infoRes && infoRes.ok ? await infoRes.json().catch(() => []) : [];
          const first = (Array.isArray(infoList) ? infoList[0] : infoList) as Record<string, any> | undefined;
          const ownerPhone = normalizePhoneE164FromJid(first?.ownerJid || first?.instance?.owner);
          if (ownerPhone) detectedPhone = ownerPhone;

          const healthCheck = classifyWhatsAppSessionHealth({
            connectionStateStatus: rawState,
            connectionStateHttpStatus: stateRes.status,
            fetchInstancesRecord: first || null,
            lastWebhookState: typeof existingCfg.last_webhook_state === "string" ? existingCfg.last_webhook_state : null,
            lastWebhookAt: typeof existingCfg.last_webhook_at === "string" ? existingCfg.last_webhook_at : null,
            lastConnectedAt: typeof existingCfg.last_connected_at === "string" ? existingCfg.last_connected_at : null,
            lastSuccessfulSendAt: typeof existingCfg.last_successful_send_at === "string" ? existingCfg.last_successful_send_at : null,
            lastSendFailureCode: existing?.last_error_code || null,
            lastSendFailureAt: typeof existingCfg.last_send_failure_at === "string" ? existingCfg.last_send_failure_at : null,
          });

          const isZombieSession =
            !healthCheck.isHealthy ||
            (!ownerPhone && Boolean(first?.disconnectionReasonCode || first?.disconnectionAt));

          if (isZombieSession) {
            rawState = "close";
            detectedPhone = null;
            await rotateAndCreateQr();
          } else {
            connectionState = "connected";
          }
        }

        if (rawState !== "open" && !qrBase64 && !pairingCode) {
          const firstConnect = await fetchInstanceConnectQr(externalName);
          if (firstConnect.reportedOpenState) {
            await rotateAndCreateQr();
          } else {
            qrBase64 = firstConnect.qrCodeBase64;
            pairingCode = firstConnect.pairingCode;
          }

          if (!qrBase64) {
            const freshCreate = await createFreshEvolutionInstanceForQr(externalName);
            if (freshCreate.ok) {
              qrBase64 = freshCreate.qrCodeBase64;
              pairingCode = freshCreate.pairingCode;
            }
            if (!qrBase64) {
              await fetch(`${baseUrl}/instance/restart/${encodeURIComponent(externalName)}`, {
                method: "PUT",
                headers: { apikey: apiKey },
                signal: AbortSignal.timeout(6000),
              }).catch(() => null);
              const retryConnect = await fetchInstanceConnectQr(externalName);
              if (retryConnect.reportedOpenState) {
                await rotateAndCreateQr();
              } else {
                qrBase64 = retryConnect.qrCodeBase64;
                pairingCode = retryConnect.pairingCode || pairingCode;
              }
            }
          }
        }
      } else {
        const created = await createFreshEvolutionInstanceForQr(externalName);
        if (created.ok) {
          qrBase64 = created.qrCodeBase64;
          pairingCode = created.pairingCode;
        } else if (created.status === 403 || created.status === 400 || created.status === 409) {
          const fallbackConnect = await fetchInstanceConnectQr(externalName);
          if (fallbackConnect.reportedOpenState || !fallbackConnect.qrCodeBase64) {
            await rotateAndCreateQr();
          } else {
            qrBase64 = fallbackConnect.qrCodeBase64;
            pairingCode = fallbackConnect.pairingCode;
          }
        } else {
          throw new Error(
            created.rawJson?.response?.message?.[0] ||
              created.rawJson?.message ||
              `Evolution API HTTP ${created.status}`,
          );
        }

        if (!qrBase64) {
          const followUpConnect = await fetchInstanceConnectQr(externalName);
          qrBase64 = followUpConnect.qrCodeBase64;
          pairingCode = followUpConnect.pairingCode || pairingCode;
        }
      }
    }

    if (connectionState !== "connected" && !qrBase64 && !pairingCode) {
      connectionState = "error";
      gatewayErrorCode = "QR_CODE_UNAVAILABLE";
      gatewayErrorMessage =
        "O gateway Evolution API não retornou um QR Code válido. Verifique se a VPS está saudável e tente novamente.";
    }

    // Garante registro completo do webhook (enabled:true, base64:false, headers) em todos os fluxos de conexao/QR
    await ensureEvolutionWebhookRegistered(baseUrl, apiKey, externalName, webhookUrl);
  } catch (err) {
    connectionState = "error";
    gatewayErrorCode = "GATEWAY_QR_ERROR";
    gatewayErrorMessage = `Falha ao comunicar com servidor WhatsApp (${baseUrl}): ${err instanceof Error ? err.message : "Erro de rede"}`;
  }

  // Proteção contra duplicidade caso a sessão recém-pareada já esteja ativa em outro card da loja
  if (connectionState === "connected" && detectedPhone) {
    let dupQuery = db
      .from("whatsapp_channel_instances")
      .select("id, display_name")
      .eq("store_id", storeId)
      .eq("display_phone_number", detectedPhone)
      .eq("status", "connected");
    if (existing?.id) dupQuery = dupQuery.neq("id", existing.id);
    const { data: duplicate } = await dupQuery.maybeSingle();
    if (duplicate) {
      await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(externalName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      connectionState = "error";
      qrBase64 = null;
      pairingCode = null;
      detectedPhone = null;
      gatewayErrorCode = "DUPLICATE_PHONE_CONFLICT";
      gatewayErrorMessage = `Número já conectado em outra instância desta loja (${duplicate.display_name}). Desconecte a outra antes ou escaneie um chip diferente.`;
    }
  }

  const nowIso = new Date().toISOString();
  const isConnected = connectionState === "connected";
  const mappedDbStatus = isConnected ? "connected" : connectionState === "error" ? "error" : "pending";
  const updatedPublicConfig = {
    ...(existing?.public_config || {}),
    base_url: baseUrl,
    qr_code_url: qrBase64,
    pairing_code: pairingCode,
    department: department || existing?.public_config?.department || "Geral",
    is_global_master: isGlobalMaster || Boolean(existing?.public_config?.is_global_master),
    auto_import_history: autoImportHistory ?? (existing?.public_config as any)?.auto_import_history ?? false,
    last_qr_generated_at: nowIso,
    diagnostic_state: isConnected ? "connected" : connectionState === "error" ? "gateway_unreachable" : "connecting",
    diagnostic_reason: isConnected
      ? "Sessão conectada e validada."
      : gatewayErrorMessage || "Aguardando leitura do QR Code.",
    session_revoked: false,
    last_send_failure_at: null,
    ...(isConnected && existing?.status !== "connected" ? { last_connected_at: nowIso } : {}),
    ...(!isConnected ? { last_webhook_state: "connecting" } : {}),
    last_error_message: gatewayErrorMessage,
  };

  const secretEncrypted = encryptSecret(
    JSON.stringify({
      api_key: apiKey,
      base_url: baseUrl,
    }),
  );

  const { data: existingDefault } = await db
    .from("whatsapp_channel_instances")
    .select("id")
    .eq("store_id", storeId)
    .eq("is_default", true)
    .eq("is_active", true)
    .maybeSingle();

  const isThisAlreadyDefault = Boolean(existing?.id && existing.is_default && existingDefault?.id === existing.id);
  const hasOtherActiveDefault = Boolean(existingDefault && existingDefault.id !== existing?.id);
  const shouldBeDefault = (isThisAlreadyDefault || !hasOtherActiveDefault) && mappedDbStatus !== "error";

  if (shouldBeDefault) {
    let demoteDefaultQuery = db
      .from("whatsapp_channel_instances")
      .update({ is_default: false, updated_at: nowIso })
      .eq("store_id", storeId)
      .eq("is_default", true);
    if (existing?.id) {
      demoteDefaultQuery = demoteDefaultQuery.neq("id", existing.id);
    }
    await demoteDefaultQuery;
  }

  const persistPayload = {
    store_id: storeId,
    display_name: displayName || existing?.display_name || "WhatsApp Principal",
    provider: "evolution_api" as const,
    connection_mode: "unofficial" as const,
    instance_key: existing?.instance_key || cleanKey,
    external_instance_id: externalName,
    webhook_url: webhookUrl,
    status: mappedDbStatus,
    is_active: mappedDbStatus !== "error",
    is_default: shouldBeDefault,
    sync_mode: autoImportHistory
      ? "manual_full"
      : normalizeWhatsAppSyncMode((existing as any)?.sync_mode),
    display_phone_number: detectedPhone,
    public_config: updatedPublicConfig,
    secret_payload_encrypted: secretEncrypted,
    last_error_code: gatewayErrorCode,
    last_error_message: gatewayErrorMessage,
    last_health_check_at: nowIso,
    updated_at: nowIso,
    created_by: identity.id,
  };

  const executePersist = async (payloadToSave: typeof persistPayload) => {
    if (existing?.id) {
      return db
        .from("whatsapp_channel_instances")
        .update(payloadToSave)
        .eq("id", existing.id)
        .eq("store_id", storeId)
        .select(PublicFields)
        .single();
    }
    return db
      .from("whatsapp_channel_instances")
      .insert(payloadToSave)
      .select(PublicFields)
      .single();
  };

  let saved: WhatsAppChannelInstanceDTO | null = null;
  const { data: initialSaved, error: initialError } = await executePersist(persistPayload);

  if (initialError) {
    if (
      initialError.message.includes("uq_whatsapp_default_instance_per_store") ||
      ((initialError as any).code === "23505" && initialError.message.includes("default"))
    ) {
      const { data: retrySaved, error: retryError } = await executePersist({ ...persistPayload, is_default: false });
      if (retryError) {
        throw new Error(`Erro ao persistir instância QR Code: ${retryError.message}`);
      }
      saved = retrySaved as WhatsAppChannelInstanceDTO;
    } else if (
      initialError.message.includes("uq_whatsapp_active_phone_per_store") ||
      ((initialError as any).code === "23505" && initialError.message.includes("phone"))
    ) {
      throw new Error("Este número de WhatsApp já está conectado em outro canal ativo desta loja.");
    } else {
      throw new Error(`Erro ao persistir instância QR Code: ${initialError.message}`);
    }
  } else {
    saved = initialSaved as WhatsAppChannelInstanceDTO;
  }

  if (!saved) {
    throw new Error("Erro desconhecido ao registrar instância WhatsApp.");
  }

  if (connectionState === "connected") {
    await runEvolutionDeltaSyncForInstance({
      db,
      instance: {
        ...(saved as any),
        secret_payload_encrypted: secretEncrypted,
      },
      storeId,
      requestedBy: identity.id,
      mode: "auto_connect",
      maxChats: 15,
      messagesPerChat: 10,
      force: existing?.status !== "connected",
    }).catch(() => null);
  }

  await audit(
    String(saved.id),
    storeId,
    identity.id,
    connectionState === "error" ? "instance.qr_error" : "instance.qr_requested",
    connectionState === "error" ? "error" : "info",
    {
      mode,
      external_instance_id: externalName,
      connection_state: connectionState,
      is_global_master: isGlobalMaster,
      error_message: gatewayErrorMessage,
    },
  );

  return {
    instance: saved as WhatsAppChannelInstanceDTO,
    qrCodeBase64: qrBase64,
    pairingCode,
    connectionState,
    errorMessage: gatewayErrorMessage,
  };
}

export const connectWhatsAppQrCodeInstance = createServerFn({ method: "POST" })
  .validator(ConnectQrSchema)
  .handler(async ({ data }) => _connectWhatsAppQrCodeInstance(data));

export const SyncWhatsAppStatusSchema = z
  .object({
    id: z.string().uuid().optional(),
    instanceId: z.string().uuid().optional(),
    storeId: z.string().uuid().optional(),
    store_id: z.string().uuid().optional(),
  })
  .refine((val) => Boolean(val.id || val.instanceId), {
    message: "ID da instância obrigatório para sincronizar status.",
  });

export async function _syncWhatsAppInstanceStatus(data: z.infer<typeof SyncWhatsAppStatusSchema>) {
  const instanceId = data.id || data.instanceId;
  if (!instanceId) throw new Error("ID da instância obrigatório.");
  const inputStoreId = data.storeId || data.store_id;
  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória.");
  const storeId = inputStoreId || identity.store_id;
  if (!storeId) throw new Error("Loja obrigatória.");
  if (identity.role !== "platform_admin") {
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"], storeId);
  }

  const db = getServerClient();
  const { data: instance, error } = await db
    .from("whatsapp_channel_instances")
    .select(PublicFields)
    .eq("id", instanceId)
    .eq("store_id", storeId)
    .single();

  if (error || !instance) throw new Error("Instância WhatsApp não encontrada.");
  if (instance.provider !== "evolution_api") {
    return {
      instance: instance as WhatsAppChannelInstanceDTO,
      state: instance.status,
      qrCodeBase64: normalizeWhatsAppQrDataUri((instance.public_config as any)?.qr_code_url),
      pairingCode: ((instance.public_config as any)?.pairing_code as string) || null,
      errorMessage: instance.last_error_message || null,
    };
  }

  const externalName = instance.external_instance_id || instance.instance_key;
  const { baseUrl, apiKey } = await resolveEvolutionGatewayConfig(db, storeId, instance as any);

  let liveState: string | null = null;
  let stateHttpStatus: number | null = null;
  let fetchRecord: Record<string, unknown> | null = null;
  let connectedPhone: string | null = instance.display_phone_number;
  let qrCodeBase64: string | null = normalizeWhatsAppQrDataUri((instance.public_config as any)?.qr_code_url);
  let pairingCode: string | null = ((instance.public_config as any)?.pairing_code as string) || null;
  let syncErrorMessage: string | null = null;

  try {
    const [stateRes, infoRes] = await Promise.all([
      fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(externalName)}`, {
        method: "GET",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(6000),
      }),
      fetch(`${baseUrl}/instance/fetchInstances?instanceName=${encodeURIComponent(externalName)}`, {
        method: "GET",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(6000),
      }).catch(() => null),
    ]);

    stateHttpStatus = stateRes.status;
    if (stateRes.ok) {
      const json = (await stateRes.json().catch(() => ({}))) as Record<string, any>;
      liveState = String(json?.instance?.state || json?.state || "close").toLowerCase();
    } else {
      syncErrorMessage = `Gateway HTTP ${stateRes.status}`;
    }

    if (infoRes && infoRes.ok) {
      const infoList = await infoRes.json().catch(() => []);
      const first = (Array.isArray(infoList) ? infoList[0] : infoList) as Record<string, any> | undefined;
      if (first && typeof first === "object") {
        fetchRecord = first;
        const parsedPhone = normalizePhoneE164FromJid(first?.ownerJid || first?.instance?.owner);
        if (parsedPhone) connectedPhone = parsedPhone;
      }
    }

    if (liveState === "open") {
      qrCodeBase64 = null;
      pairingCode = null;
      await reconcileEvolutionWebhookIfNeeded(db, instance as any, true).catch(() => null);
    } else if (stateRes.ok) {
      // Busca QR Code atualizado enquanto aguarda leitura
      const connectRes = await fetch(`${baseUrl}/instance/connect/${encodeURIComponent(externalName)}`, {
        method: "GET",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(8000),
      });
      if (connectRes.ok) {
        const connectJson = (await connectRes.json().catch(() => ({}))) as Record<string, any>;
        const extracted = extractEvolutionQrPayload(connectJson);
        if (extracted.qrCodeBase64) qrCodeBase64 = extracted.qrCodeBase64;
        if (extracted.pairingCode) pairingCode = extracted.pairingCode;
      }
    }
  } catch (err) {
    syncErrorMessage = err instanceof Error ? err.message : "Oscilação de rede ao consultar gateway WhatsApp";
  }

  const currentPub = ((instance.public_config as Record<string, unknown>) || {});
  const health = classifyWhatsAppSessionHealth({
    connectionStateStatus: liveState,
    connectionStateHttpStatus: stateHttpStatus,
    fetchInstancesRecord: fetchRecord,
    lastWebhookState: typeof currentPub.last_webhook_state === "string" ? currentPub.last_webhook_state : null,
    lastWebhookAt: typeof currentPub.last_webhook_at === "string" ? currentPub.last_webhook_at : null,
    lastConnectedAt: typeof currentPub.last_connected_at === "string" ? currentPub.last_connected_at : null,
    lastSuccessfulSendAt: typeof currentPub.last_successful_send_at === "string" ? currentPub.last_successful_send_at : null,
    lastSendFailureCode: instance.last_error_code,
    lastSendFailureAt: typeof currentPub.last_send_failure_at === "string" ? currentPub.last_send_failure_at : null,
    hasQrCode: Boolean(qrCodeBase64),
    networkError: syncErrorMessage,
  });

  const mappedStatus = health.dbStatus;
  const nowIso = new Date().toISOString();

  // Proteção contra número duplicado ativo no pareamento da mesma loja
  if (connectedPhone && (mappedStatus === "connected" || mappedStatus === "pending")) {
    const { data: duplicate } = await db
      .from("whatsapp_channel_instances")
      .select("id, display_name")
      .eq("store_id", storeId)
      .eq("display_phone_number", connectedPhone)
      .eq("status", "connected")
      .neq("id", instance.id)
      .maybeSingle();

    if (duplicate) {
      await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(externalName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);

      const conflictMessage = `Número já conectado em outra instância desta loja (${duplicate.display_name}). Desconecte a outra antes ou escaneie um chip diferente.`;
      const { data: conflicted } = await db
        .from("whatsapp_channel_instances")
        .update({
          status: "error",
          is_active: false,
          is_default: false,
          display_phone_number: null,
          public_config: {
            ...currentPub,
            qr_code_url: null,
            pairing_code: null,
            last_error_message: conflictMessage,
            duplicate_conflict_instance_id: duplicate.id,
          },
          last_error_code: "DUPLICATE_PHONE_CONFLICT",
          last_error_message: conflictMessage,
          last_health_check_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", instance.id)
        .select(PublicFields)
        .single();

      await audit(String(instance.id), storeId, identity.id, "instance.duplicate_phone_blocked", "warning", {
        duplicate_instance_id: duplicate.id,
        duplicate_display_name: duplicate.display_name,
        phone: connectedPhone,
      });

      return {
        instance: (conflicted || instance) as WhatsAppChannelInstanceDTO,
        state: "error",
        diagnosticState: "disconnected" as const,
        qrCodeBase64: null,
        pairingCode: null,
        errorMessage: conflictMessage,
      };
    }
  }

  const nextPublicConfig = {
    ...currentPub,
    qr_code_url: mappedStatus === "connected" ? null : qrCodeBase64,
    pairing_code: mappedStatus === "connected" ? null : pairingCode,
    last_synced_state: liveState || "unknown",
    diagnostic_state: health.diagnosticState,
    diagnostic_reason: health.reason,
    ...(mappedStatus === "connected" && instance.status !== "connected" ? { last_connected_at: nowIso } : {}),
    ...(mappedStatus === "connected" ? { session_revoked: false } : {}),
    ...(health.diagnosticState === "session_revoked" ? { session_revoked: true } : {}),
    ...(mappedStatus !== "connected" && qrCodeBase64 ? { last_qr_generated_at: nowIso } : {}),
  };

  const { data: updated } = await db
    .from("whatsapp_channel_instances")
    .update({
      status: mappedStatus,
      is_active: mappedStatus === "connected" || instance.is_active,
      display_phone_number: connectedPhone,
      ...(mappedStatus === "connected"
        ? { webhook_url: buildEvolutionWebhookUrl(instance.instance_key || externalName) }
        : {}),
      public_config: nextPublicConfig,
      last_error_code: mappedStatus === "connected" ? null : health.diagnosticState.toUpperCase(),
      last_error_message: mappedStatus === "connected" ? null : syncErrorMessage || health.reason,
      last_health_check_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", instance.id)
    .select(PublicFields)
    .single();

  // Auto-sync incremental na transicao para connected ou se ultimo sync estiver defasado (> 5 min)
  if (mappedStatus === "connected") {
    const pubRecord = nextPublicConfig as Record<string, unknown>;
    const lastSyncMs = Date.parse(String(pubRecord.last_auto_sync_at || pubRecord.last_synced_at || 0)) || 0;
    const becameConnected = instance.status !== "connected";
    if (becameConnected || Date.now() - lastSyncMs > 5 * 60 * 1000) {
      await runEvolutionDeltaSyncForInstance({
        db,
        instance: {
          ...(updated || instance),
          secret_payload_encrypted: (instance as any).secret_payload_encrypted ?? null,
        } as any,
        storeId,
        requestedBy: identity.id,
        mode: becameConnected ? "auto_connect" : "delta",
        maxChats: 15,
        messagesPerChat: 10,
        force: becameConnected,
      }).catch(() => null);
    }
  }

  return {
    instance: (updated || instance) as WhatsAppChannelInstanceDTO,
    state: mappedStatus,
    diagnosticState: health.diagnosticState,
    qrCodeBase64: mappedStatus === "connected" ? null : qrCodeBase64,
    pairingCode: mappedStatus === "connected" ? null : pairingCode,
    errorMessage: mappedStatus === "connected" ? null : syncErrorMessage || health.reason || null,
  };
}

export const syncWhatsAppInstanceStatus = createServerFn({ method: "POST" })
  .validator(SyncWhatsAppStatusSchema)
  .handler(async ({ data }) => _syncWhatsAppInstanceStatus(data));

export const disconnectWhatsAppInstanceSchema = z.object({
  id: z.string().uuid().optional(),
  instanceId: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  store_id: z.string().uuid().optional(),
  deepDisconnect: z.boolean().optional(),
});

export const disconnectWhatsAppInstance = createServerFn({ method: "POST" })
  .validator(disconnectWhatsAppInstanceSchema)
  .handler(async ({ data }) => {
    const instanceId = data.id || data.instanceId;
    if (!instanceId) throw new Error("ID da instância obrigatório.");
    const inputStoreId = data.storeId || data.store_id;
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const storeId = inputStoreId || identity.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    if (identity.role !== "platform_admin") {
      assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
    }

    const db = getServerClient();
    const { data: instance } = await db
      .from("whatsapp_channel_instances")
      .select(PublicFields)
      .eq("id", instanceId)
      .eq("store_id", storeId)
      .single();

    if (!instance) throw new Error("Instância não localizada.");

    if (instance.provider === "evolution_api") {
      const externalName = instance.external_instance_id || instance.instance_key;
      try {
        const { baseUrl, apiKey } = await resolveEvolutionGatewayConfig(db, storeId, instance as any);
        // 1. Desconecta a sessão atual no WhatsApp Web
        const logoutRes = await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(externalName)}`, {
          method: "DELETE",
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(6000),
        }).catch(() => null);

        // 2. Remove a instância na Evolution API se solicitada desconexão profunda OU se o logout falhou (socket zombie)
        if (data.deepDisconnect || !logoutRes || !logoutRes.ok) {
          await fetch(`${baseUrl}/instance/delete/${encodeURIComponent(externalName)}`, {
            method: "DELETE",
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(6000),
          }).catch(() => null);
        }
      } catch {
        // Permite concluir desconexão local mesmo com gateway temporariamente indisponível
      }
    }

    const nowDisconnectIso = new Date().toISOString();
    const currentConfig = (instance.public_config && typeof instance.public_config === "object" ? instance.public_config : {}) as Record<string, unknown>;
    const { data: updated, error } = await db
      .from("whatsapp_channel_instances")
      .update({
        status: "disconnected",
        is_active: false,
        is_default: false,
        display_phone_number: data.deepDisconnect ? null : instance.display_phone_number,
        last_error_code: null,
        last_error_message: null,
        public_config: {
          ...currentConfig,
          qr_code_url: null,
          pairing_code: null,
          diagnostic_state: "disconnected",
          diagnostic_reason: "Desconectado manualmente pelo operador.",
          session_revoked: false,
          last_webhook_state: "close",
          last_synced_state: "close",
          last_disconnected_at: nowDisconnectIso,
          last_connected_at: null,
          last_send_failure_at: null,
        },
        updated_at: nowDisconnectIso,
      })
      .eq("id", instance.id)
      .select(PublicFields)
      .single();

    if (error) throw new Error(`Falha ao desconectar instância: ${error.message}`);

    // Se a instância desconectada era a padrão da loja, promove outra instância conectada e ativa (se houver)
    if (instance.is_default) {
      const { data: nextActive } = await db
        .from("whatsapp_channel_instances")
        .select("id")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .eq("status", "connected")
        .neq("id", instance.id)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (nextActive?.id) {
        await db
          .from("whatsapp_channel_instances")
          .update({ is_default: true, updated_at: new Date().toISOString() })
          .eq("id", nextActive.id);
      }
    }

    await audit(String(instance.id), storeId, identity.id, "instance.disconnected", "warning");
    return updated as WhatsAppChannelInstanceDTO;
  });

export const DeleteWhatsAppInstanceSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  forcePurge: z.boolean().optional(),
});

export async function _deleteWhatsAppInstance(
  input: z.infer<typeof DeleteWhatsAppInstanceSchema>,
  scope: "workspace" | "master",
) {
  const identity = scope === "master" ? await requireMaster() : await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória para excluir canal WhatsApp.");

  const db = getServerClient();
  let targetStoreId = scope === "master" ? input.storeId : input.storeId || identity.store_id;

  if (scope === "master" && !targetStoreId) {
    const { data: lookup } = await db
      .from("whatsapp_channel_instances")
      .select("store_id")
      .eq("id", input.id)
      .maybeSingle();
    targetStoreId = lookup?.store_id || identity.store_id || undefined;
  }

  if (!targetStoreId) throw new Error("Contexto de loja obrigatório para excluir instância WhatsApp.");

  if (scope === "workspace") {
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);
  }

  const { data: instance, error: findErr } = await db
    .from("whatsapp_channel_instances")
    .select(PublicFields)
    .eq("id", input.id)
    .eq("store_id", targetStoreId)
    .maybeSingle();

  if (findErr || !instance) {
    throw new Error("Instância WhatsApp não encontrada ou não pertence a esta loja.");
  }

  let gatewayCleanupOk = true;
  let gatewayCleanupError: string | null = null;
  if (instance.provider === "evolution_api") {
    try {
      const externalName = instance.external_instance_id || instance.instance_key;
      const { baseUrl, apiKey } = await resolveEvolutionGatewayConfig(db, targetStoreId, instance as any);
      await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(externalName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      const delRes = await fetch(`${baseUrl}/instance/delete/${encodeURIComponent(externalName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(6000),
      });
      if (!delRes.ok && delRes.status !== 404) {
        gatewayCleanupOk = false;
        gatewayCleanupError = `Gateway HTTP ${delRes.status}`;
      }
    } catch (err) {
      gatewayCleanupOk = false;
      gatewayCleanupError = err instanceof Error ? err.message : "Gateway inacessível no momento da exclusão.";
    }
  }

  // Desvincula referências antes de remover definitivamente a instância, preservando histórico de threads e outbox
  await Promise.all([
    db
      .from("workspace_members")
      .update({ whatsapp_instance_id: null })
      .eq("store_id", targetStoreId)
      .eq("whatsapp_instance_id", instance.id),
    db
      .from("chat_threads")
      .update({ channel_instance_id: null })
      .eq("store_id", targetStoreId)
      .eq("channel_instance_id", instance.id),
    db
      .from("whatsapp_outbox")
      .update({ channel_instance_id: null })
      .eq("store_id", targetStoreId)
      .eq("channel_instance_id", instance.id),
    db
      .from("chat_departments")
      .update({ whatsapp_instance_id: null })
      .eq("store_id", targetStoreId)
      .eq("whatsapp_instance_id", instance.id),
  ]);

  await audit(
    String(instance.id),
    targetStoreId,
    identity.id,
    "instance.deleted",
    gatewayCleanupOk ? "info" : "warning",
    {
      deleted_instance_id: instance.id,
      display_name: instance.display_name,
      instance_key: instance.instance_key,
      display_phone_number: instance.display_phone_number,
      provider: instance.provider,
      force_purge: Boolean(input.forcePurge),
      gateway_cleanup_ok: gatewayCleanupOk,
      gateway_cleanup_error: gatewayCleanupError,
    },
  );

  const { error: deleteErr } = await db
    .from("whatsapp_channel_instances")
    .delete()
    .eq("id", instance.id)
    .eq("store_id", targetStoreId);

  if (deleteErr) {
    throw new Error(`Falha ao excluir instância WhatsApp do banco: ${deleteErr.message}`);
  }

  let promotedDefaultInstanceId: string | null = null;
  if (instance.is_default) {
    const { data: nextActive } = await db
      .from("whatsapp_channel_instances")
      .select("id")
      .eq("store_id", targetStoreId)
      .eq("is_active", true)
      .eq("status", "connected")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextActive?.id) {
      await db
        .from("whatsapp_channel_instances")
        .update({ is_default: true, updated_at: new Date().toISOString() })
        .eq("id", nextActive.id)
        .eq("store_id", targetStoreId);
      promotedDefaultInstanceId = String(nextActive.id);
    }
  }

  return {
    deletedId: instance.id,
    storeId: targetStoreId,
    promotedDefaultInstanceId,
    gatewayCleanupOk,
    gatewayCleanupError,
  };
}

export const deleteWorkspaceWhatsAppInstance = createServerFn({ method: "POST" })
  .validator(DeleteWhatsAppInstanceSchema)
  .handler(async ({ data }) => _deleteWhatsAppInstance(data, "workspace"));

export const deleteMasterWhatsAppInstance = createServerFn({ method: "POST" })
  .validator(DeleteWhatsAppInstanceSchema)
  .handler(async ({ data }) => _deleteWhatsAppInstance(data, "master"));

export const UpdateWhatsAppInstanceMetadataSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  displayName: z.string().trim().min(2).max(100).optional(),
  department: z.string().trim().max(60).optional(),
  autoImportHistory: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

export async function _updateWorkspaceWhatsAppInstanceMetadata(
  input: z.infer<typeof UpdateWhatsAppInstanceMetadataSchema>,
) {
  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória.");
  const storeId = input.storeId || identity.store_id;
  if (!storeId) throw new Error("Loja obrigatória.");
  if (identity.role !== "platform_admin") {
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
  }

  const db = getServerClient();
  const { data: current, error: fetchErr } = await db
    .from("whatsapp_channel_instances")
    .select(PublicFields)
    .eq("id", input.id)
    .eq("store_id", storeId)
    .maybeSingle();

  if (fetchErr || !current) throw new Error("Instância WhatsApp não encontrada.");

  const nowIso = new Date().toISOString();
  const nextPublicConfig = {
    ...(current.public_config || {}),
    ...(input.department !== undefined ? { department: input.department } : {}),
    ...(input.autoImportHistory !== undefined ? { auto_import_history: input.autoImportHistory } : {}),
  };

  let nextIsDefault = Boolean(current.is_default);
  if (input.isDefault === true) {
    if (!current.is_active && current.status !== "connected") {
      throw new Error("Conecte e ative este número antes de defini-lo como canal padrão da loja.");
    }
    await db
      .from("whatsapp_channel_instances")
      .update({ is_default: false, updated_at: nowIso })
      .eq("store_id", storeId)
      .eq("is_default", true)
      .neq("id", current.id);
    nextIsDefault = true;
  } else if (input.isDefault === false) {
    nextIsDefault = false;
  }

  const { data: updated, error } = await db
    .from("whatsapp_channel_instances")
    .update({
      ...(input.displayName ? { display_name: input.displayName } : {}),
      is_default: nextIsDefault,
      public_config: nextPublicConfig,
      updated_at: nowIso,
    })
    .eq("id", current.id)
    .eq("store_id", storeId)
    .select(PublicFields)
    .single();

  if (error || !updated) {
    throw new Error(`Falha ao atualizar metadados do canal WhatsApp: ${error?.message || "Erro desconhecido"}`);
  }

  await audit(String(current.id), storeId, identity.id, "instance.metadata_updated", "info", {
    display_name: updated.display_name,
    is_default: updated.is_default,
    department: nextPublicConfig.department,
  });

  return updated as WhatsAppChannelInstanceDTO;
}

export const updateWorkspaceWhatsAppInstanceMetadata = createServerFn({ method: "POST" })
  .validator(UpdateWhatsAppInstanceMetadataSchema)
  .handler(async ({ data }) => _updateWorkspaceWhatsAppInstanceMetadata(data));

// ─── Gestão de Setores (Filas), Atendentes e Permissões RBAC ─────────────────

export const WhatsAppDepartmentSchema = z.object({
  id: z.string().min(1),
  slug: z.string().trim().max(80).optional(),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).optional(),
  color: z.enum(["emerald", "blue", "amber", "purple", "rose", "slate"]).default("emerald"),
  routingMode: z.enum(["ai_sdr_first", "round_robin", "least_busy", "manual_queue"]).default("ai_sdr_first"),
  instanceIds: z.array(z.string()).default([]),
  assignedAgentIds: z.array(z.string()).default([]),
  roundRobinEnabled: z.boolean().default(true),
  aiSdrEnabled: z.boolean().default(true),
  aiSdrSkillPrompt: z.string().trim().max(1500).optional(),
  autoGreetingMessage: z.string().trim().max(1000).optional(),
  slaMinutes: z.number().min(1).max(1440).default(15),
  scheduleStart: z.string().default("08:00"),
  scheduleEnd: z.string().default("18:00"),
  scheduleDays: z.string().default("Seg a Sex"),
  awayMessage: z.string().optional(),
  whatsappInstanceId: z.string().optional(),
  isActive: z.boolean().default(true),
  aiTriageStages: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        instruction: z.string(),
        handoffToHuman: z.boolean().default(false),
      }),
    )
    .optional(),
});

export type WhatsAppDepartmentDTO = z.infer<typeof WhatsAppDepartmentSchema>;

export const ChatDepartmentRecordSchema = z.object({
  id: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).optional().nullable(),
  color: z.string().trim().max(32).default("emerald"),
  routingMode: z.enum(["ai_sdr_first", "round_robin", "least_busy", "least_load", "manual_queue"]).default("ai_sdr_first"),
  slaMinutes: z.number().int().min(1).max(1440).default(15),
  whatsappInstanceId: z.string().uuid().optional().nullable(),
  scheduleStart: z.string().default("08:00"),
  scheduleEnd: z.string().default("18:00"),
  scheduleDays: z.string().default("Seg a Sex"),
  inheritCompanySchedule: z.boolean().optional().default(true),
  scheduleShifts: z.array(z.object({ startTime: z.string(), endTime: z.string() })).optional().default([]),
  idleOverflowMinutes: z.number().int().min(1).max(120).optional().default(5),
  aiOffHoursEnabled: z.boolean().optional().default(true),
  fallbackSectorSlug: z.string().trim().max(80).optional().nullable(),
  scheduleTimezone: z.string().trim().max(64).optional().default("America/Sao_Paulo"),
  awayMessage: z.string().optional().nullable(),
  autoGreetingMessage: z.string().optional().nullable(),
  aiSdrEnabled: z.boolean().default(true),
  aiSdrSkillPrompt: z.string().optional().nullable(),
  roundRobinEnabled: z.boolean().default(true),
  assignedAgentIds: z.array(z.string().uuid()).default([]),
  aiTriageStages: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        instruction: z.string(),
        handoffToHuman: z.boolean().default(false),
      }),
    )
    .default([]),
  isActive: z.boolean().default(true),
});

export type ChatDepartmentDTO = {
  id: string;
  store_id: string;
  slug: string;
  name: string;
  description: string | null;
  color: string;
  routing_mode: "ai_sdr_first" | "round_robin" | "least_busy" | "least_load" | "manual_queue";
  sla_minutes: number;
  whatsapp_instance_id: string | null;
  schedule_start: string;
  schedule_end: string;
  schedule_days: string;
  inherit_company_schedule?: boolean;
  schedule_shifts?: Array<{ startTime: string; endTime: string }>;
  idle_overflow_minutes?: number;
  ai_off_hours_enabled?: boolean;
  fallback_sector_slug?: string | null;
  last_assigned_agent_id?: string | null;
  schedule_timezone?: string;
  away_message: string | null;
  auto_greeting_message: string | null;
  ai_sdr_enabled: boolean;
  ai_sdr_skill_prompt: string | null;
  round_robin_enabled: boolean;
  assigned_agent_ids: string[];
  ai_triage_stages: Array<{ id: string; title: string; instruction: string; handoffToHuman: boolean }>;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
};

function slugifyDepartment(name: string): string {
  return slugify(name).slice(0, 60) || "geral";
}

async function mirrorDepartmentsToGovernanceSettings(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  deptRows: any[],
) {
  const { data: storeRow } = await db.from("stores").select("settings").eq("id", storeId).maybeSingle();
  const currentSettings = ((storeRow?.settings as any) || {}) as Record<string, any>;
  const existingGov = (currentSettings.whatsapp_governance || {}) as Record<string, any>;

  const mappedDepts = deptRows.map((d: any) => ({
    id: d.id,
    slug: d.slug,
    name: d.name,
    description: d.description || undefined,
    color: (["emerald", "blue", "amber", "purple", "rose", "slate"].includes(String(d.color)) ? d.color : "emerald"),
    routingMode: d.routing_mode || "ai_sdr_first",
    slaMinutes: Number(d.sla_minutes || 15),
    whatsappInstanceId: d.whatsapp_instance_id || undefined,
    instanceIds: d.whatsapp_instance_id ? [d.whatsapp_instance_id] : [],
    assignedAgentIds: Array.isArray(d.assigned_agent_ids) ? d.assigned_agent_ids : [],
    roundRobinEnabled: Boolean(d.round_robin_enabled ?? true),
    aiSdrEnabled: Boolean(d.ai_sdr_enabled ?? true),
    aiSdrSkillPrompt: d.ai_sdr_skill_prompt || undefined,
    autoGreetingMessage: d.auto_greeting_message || undefined,
    scheduleStart: d.schedule_start || "08:00",
    scheduleEnd: d.schedule_end || "18:00",
    scheduleDays: d.schedule_days || "Seg a Sex",
    awayMessage: d.away_message || undefined,
    aiTriageStages: Array.isArray(d.ai_triage_stages) ? d.ai_triage_stages : [],
  }));

  await db
    .from("stores")
    .update({
      settings: {
        ...currentSettings,
        whatsapp_governance: {
          ...existingGov,
          departments: mappedDepts,
          updated_at: new Date().toISOString(),
        },
      },
    })
    .eq("id", storeId);
}

export async function _listChatDepartments(storeIdInput?: string): Promise<ChatDepartmentDTO[]> {
  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória.");
  const storeId = storeIdInput || identity.store_id || identity.memberships?.[0]?.store_id;
  if (!storeId) return [];
  if (identity.role !== "platform_admin") {
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support", "cashier", "finance", "content", "stock"], storeId);
  }

  const db = getServerClient();
  const { data: rows, error } = await db
    .from("chat_departments")
    .select("*")
    .eq("store_id", storeId)
    .order("name", { ascending: true });

  if (error) throw new Error(`Falha ao listar setores: ${error.message}`);

  if (rows && rows.length > 0) {
    return rows as ChatDepartmentDTO[];
  }

  // Fallback idempotente para lojas que tinham setores apenas em stores.settings.whatsapp_governance
  const { data: storeRow } = await db.from("stores").select("settings").eq("id", storeId).maybeSingle();
  const govDepts = ((storeRow?.settings as any)?.whatsapp_governance?.departments || []) as any[];
  if (Array.isArray(govDepts) && govDepts.length > 0) {
    const seeded = govDepts.map((d) => ({
      store_id: storeId,
      slug: d.slug || slugifyDepartment(String(d.name || d.id || "geral")),
      name: String(d.name || "Geral"),
      description: d.description || null,
      color: String(d.colorToken || d.color || "emerald"),
      routing_mode: d.routingMode || "ai_sdr_first",
      sla_minutes: Number(d.slaMinutes || 15),
      whatsapp_instance_id: z.string().uuid().safeParse(d.whatsappInstanceId).success ? d.whatsappInstanceId : null,
      schedule_start: d.scheduleStart || "08:00",
      schedule_end: d.scheduleEnd || "18:00",
      schedule_days: d.scheduleDays || "Seg a Sex",
      away_message: d.awayMessage || null,
      auto_greeting_message: d.autoGreetingMessage || null,
      ai_sdr_enabled: Boolean(d.aiSdrEnabled ?? true),
      ai_sdr_skill_prompt: d.aiSdrSkillPrompt || null,
      round_robin_enabled: Boolean(d.roundRobinEnabled ?? true),
      assigned_agent_ids: Array.isArray(d.assignedAgentIds)
        ? d.assignedAgentIds.filter((id: string) => z.string().uuid().safeParse(id).success)
        : [],
      ai_triage_stages: Array.isArray(d.aiTriageStages) ? d.aiTriageStages : [],
      is_active: true,
    }));
    const { data: inserted } = await db
      .from("chat_departments")
      .upsert(seeded, { onConflict: "store_id,slug" })
      .select("*");
    if (inserted) return inserted as ChatDepartmentDTO[];
  }

  return [];
}

export const listChatDepartments = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => _listChatDepartments(data?.storeId));

export async function _upsertChatDepartment(input: z.infer<typeof ChatDepartmentRecordSchema>) {
  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória.");
  const storeId = input.storeId || identity.store_id;
  if (!storeId) throw new Error("Loja obrigatória.");
  if (identity.role !== "platform_admin") {
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
  }

  const db = getServerClient();
  const cleanSlug = slugifyDepartment(input.slug || input.name);
  const nowIso = new Date().toISOString();

  const payload = {
    store_id: storeId,
    slug: cleanSlug,
    name: input.name.trim(),
    description: input.description || null,
    color: input.color,
    routing_mode: input.routingMode,
    sla_minutes: input.slaMinutes,
    whatsapp_instance_id: input.whatsappInstanceId || null,
    schedule_start: input.scheduleStart,
    schedule_end: input.scheduleEnd,
    schedule_days: input.scheduleDays,
    inherit_company_schedule: input.inheritCompanySchedule ?? true,
    schedule_shifts: input.scheduleShifts || [],
    idle_overflow_minutes: input.idleOverflowMinutes ?? 5,
    ai_off_hours_enabled: input.aiOffHoursEnabled ?? true,
    fallback_sector_slug: input.fallbackSectorSlug || null,
    schedule_timezone: input.scheduleTimezone || "America/Sao_Paulo",
    away_message: input.awayMessage || null,
    auto_greeting_message: input.autoGreetingMessage || null,
    ai_sdr_enabled: input.aiSdrEnabled,
    ai_sdr_skill_prompt: input.aiSdrSkillPrompt || null,
    round_robin_enabled: input.routingMode === "round_robin" ? true : input.roundRobinEnabled,
    assigned_agent_ids: input.assignedAgentIds || [],
    ai_triage_stages: input.aiTriageStages || [],
    is_active: input.isActive,
    updated_at: nowIso,
  };

  let saved: ChatDepartmentDTO;
  if (input.id) {
    const { data, error } = await db
      .from("chat_departments")
      .update(payload)
      .eq("id", input.id)
      .eq("store_id", storeId)
      .select("*")
      .single();
    if (error || !data) throw new Error(`Falha ao atualizar setor: ${error?.message || "Setor não encontrado."}`);
    saved = data as ChatDepartmentDTO;
  } else {
    const { data, error } = await db
      .from("chat_departments")
      .upsert(payload, { onConflict: "store_id,slug" })
      .select("*")
      .single();
    if (error || !data) throw new Error(`Falha ao salvar setor: ${error?.message || "Erro desconhecido."}`);
    saved = data as ChatDepartmentDTO;
  }

  // Sincronização bidirecional: garante que membros incluídos em assigned_agent_ids reflitam o setor em workspace_members
  try {
    if (saved?.id && Array.isArray(input.assignedAgentIds) && input.assignedAgentIds.length > 0) {
      await db
        .from("workspace_members")
        .update({ department_id: saved.id, default_department_slug: saved.slug })
        .eq("store_id", storeId)
        .in("profile_id", input.assignedAgentIds)
        .is("department_id", null);
    }
  } catch (syncErr) {
    console.warn("[chat_departments] Aviso na sincronização bidirecional de workspace_members:", syncErr);
  }

  const { data: allRows } = await db
    .from("chat_departments")
    .select("*")
    .eq("store_id", storeId)
    .order("name", { ascending: true });
  if (allRows) {
    await mirrorDepartmentsToGovernanceSettings(db, storeId, allRows);
  }

  return saved;
}

export const upsertChatDepartment = createServerFn({ method: "POST" })
  .validator(ChatDepartmentRecordSchema)
  .handler(async ({ data }) => _upsertChatDepartment(data));

export async function _deleteChatDepartment(input: { id: string; storeId?: string }) {
  const identity = await getServerIdentity();
  if (!identity.id) throw new Error("Autenticação obrigatória.");
  const storeId = input.storeId || identity.store_id;
  if (!storeId) throw new Error("Loja obrigatória.");
  if (identity.role !== "platform_admin") {
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
  }

  const db = getServerClient();
  await db
    .from("workspace_members")
    .update({ department_id: null })
    .eq("store_id", storeId)
    .eq("department_id", input.id);

  const { error } = await db
    .from("chat_departments")
    .delete()
    .eq("id", input.id)
    .eq("store_id", storeId);

  if (error) throw new Error(`Falha ao excluir setor: ${error.message}`);

  const { data: remaining } = await db
    .from("chat_departments")
    .select("*")
    .eq("store_id", storeId)
    .order("name", { ascending: true });
  await mirrorDepartmentsToGovernanceSettings(db, storeId, remaining || []);

  return { deletedId: input.id };
}

export const deleteChatDepartment = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), storeId: z.string().uuid().optional() }))
  .handler(async ({ data }) => _deleteChatDepartment(data));

export const WhatsAppGovernanceConfigSchema = z.object({
  storeId: z.string().uuid().optional(),
  instanceId: z.string().uuid().optional(),
  agentPermissions: z
    .array(
      z.object({
        agentId: z.string(),
        name: z.string().optional(),
        whatsappInstanceId: z.string().optional(),
        onlyAssignedOrSector: z.boolean().default(false),
        canTransfer: z.boolean().default(true),
        canCloseTicket: z.boolean().default(true),
        canManageQr: z.boolean().default(false),
        canView: z.boolean().default(true),
        canReply: z.boolean().default(true),
        canManageGroups: z.boolean().default(false),
        canSyncHistory: z.boolean().default(false),
      }),
    )
    .optional(),
  departments: z.array(WhatsAppDepartmentSchema).optional(),
  permissions: z.object({
    onlyManagersCanViewQr: z.boolean().default(true),
    onlyManagersCanDisconnect: z.boolean().default(true),
    showAgentNamePrefixInMessages: z.boolean().default(true),
    autoConvertIncomingToLead: z.boolean().default(true),
    defaultLeadSource: z.string().default("WhatsApp Orgânico"),
    enableMobilityBookingBot: z.boolean().default(false),
    enableCatalogSalesBot: z.boolean().default(true),
    enableCorporateTravelBot: z.boolean().default(false),
  }),
});

export const saveWhatsAppGovernanceConfig = createServerFn({ method: "POST" })
  .validator(WhatsAppGovernanceConfigSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const storeId =
      identity.role === "platform_admin" && data.storeId
        ? data.storeId
        : identity.store_id || identity.memberships?.[0]?.store_id;
    if (identity.role !== "platform_admin") {
      assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
    }
    if (!storeId) throw new Error("Loja obrigatória.");

    const db = getServerClient();
    const nowIso = new Date().toISOString();

    // Sincroniza 1:1 com public.chat_departments mantendo slug/id consistentes quando enviados
    for (const dept of data.departments || []) {
      const slug = slugifyDepartment(dept.slug || dept.name || dept.id);
      const validUuidAgents = (dept.assignedAgentIds || []).filter((id) => z.string().uuid().safeParse(id).success);
      const prefInstance = dept.whatsappInstanceId && z.string().uuid().safeParse(dept.whatsappInstanceId).success
        ? dept.whatsappInstanceId
        : (dept.instanceIds || []).find((id) => z.string().uuid().safeParse(id).success) || null;

      await db.from("chat_departments").upsert(
        {
          store_id: storeId,
          slug,
          name: dept.name,
          description: dept.description || null,
          color: dept.color,
          routing_mode: dept.routingMode,
          sla_minutes: dept.slaMinutes,
          whatsapp_instance_id: prefInstance,
          schedule_start: dept.scheduleStart,
          schedule_end: dept.scheduleEnd,
          schedule_days: dept.scheduleDays,
          away_message: dept.awayMessage || null,
          auto_greeting_message: dept.autoGreetingMessage || null,
          ai_sdr_enabled: dept.aiSdrEnabled,
          ai_sdr_skill_prompt: dept.aiSdrSkillPrompt || null,
          round_robin_enabled: dept.roundRobinEnabled,
          assigned_agent_ids: validUuidAgents,
          ai_triage_stages: dept.aiTriageStages || [],
          is_active: dept.isActive ?? true,
          updated_at: nowIso,
        },
        { onConflict: "store_id,slug" },
      );
    }

    // Sincroniza vínculos individuais de agentes em workspace_members e whatsapp_instance_member_permissions
    for (const perm of data.agentPermissions || []) {
      if (!z.string().uuid().safeParse(perm.agentId).success) continue;
      const validWa =
        perm.whatsappInstanceId && z.string().uuid().safeParse(perm.whatsappInstanceId).success
          ? perm.whatsappInstanceId
          : null;
      await db
        .from("workspace_members")
        .update({
          ...(perm.whatsappInstanceId !== undefined ? { whatsapp_instance_id: validWa } : {}),
          only_assigned_or_sector: perm.onlyAssignedOrSector,
          can_transfer_chats: perm.canTransfer,
          can_close_chats: perm.canCloseTicket,
          can_manage_whatsapp_qr: perm.canManageQr,
        })
        .eq("store_id", storeId)
        .eq("profile_id", perm.agentId);

      const targetPermInstanceId = data.instanceId || validWa;
      if (targetPermInstanceId) {
        const allowView = perm.canView ?? true;
        try {
          await db
            .from("whatsapp_instance_member_permissions")
            .upsert(
              {
                store_id: storeId,
                instance_id: targetPermInstanceId,
                profile_id: perm.agentId,
                can_view: allowView,
                can_reply: allowView ? (perm.canReply ?? true) : false,
                can_manage_qr: perm.canManageQr,
                can_manage_groups: perm.canManageGroups ?? false,
                can_sync_history: perm.canSyncHistory ?? false,
                only_assigned_or_sector: perm.onlyAssignedOrSector,
                can_transfer: perm.canTransfer,
                can_close: perm.canCloseTicket,
                updated_by: identity.id,
                updated_at: nowIso,
              },
              { onConflict: "instance_id,profile_id" },
            );
        } catch {
          // Schema fallback: tabela opcional em bases legadas
        }
      }
    }

    const { data: storeRow } = await db.from("stores").select("settings").eq("id", storeId).maybeSingle();
    const currentSettings = ((storeRow?.settings as any) || {}) as Record<string, any>;
    const prevGov = (currentSettings.whatsapp_governance || {}) as Record<string, any>;
    const resolvedDepartments =
      data.departments !== undefined ? data.departments : (prevGov.departments || []);
    const resolvedAgentPermissions =
      data.agentPermissions !== undefined ? data.agentPermissions : (prevGov.agentPermissions || []);
    await db
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          whatsapp_governance: {
            departments: resolvedDepartments,
            permissions: data.permissions,
            agentPermissions: resolvedAgentPermissions,
            updated_at: nowIso,
          },
        },
      })
      .eq("id", storeId);

    if (!data.instanceId) {
      return {
        id: storeId,
        store_id: storeId,
        public_config: {
          departments: resolvedDepartments,
          governance_permissions: data.permissions,
          agent_permissions: resolvedAgentPermissions,
        },
      } as unknown as WhatsAppChannelInstanceDTO;
    }

    const { data: current } = await db
      .from("whatsapp_channel_instances")
      .select(PublicFields)
      .eq("id", data.instanceId)
      .eq("store_id", storeId)
      .single();

    if (!current) throw new Error("Instância não encontrada.");

    const updatedConfig = {
      ...(current.public_config || {}),
      departments: resolvedDepartments,
      governance_permissions: data.permissions,
      agent_permissions: resolvedAgentPermissions,
      updated_governance_at: nowIso,
    };

    const { data: saved, error } = await db
      .from("whatsapp_channel_instances")
      .update({
        public_config: updatedConfig,
        updated_at: nowIso,
      })
      .eq("id", data.instanceId)
      .select(PublicFields)
      .single();

    if (error) throw new Error(`Erro ao salvar governança de atendimento: ${error.message}`);
    await audit(data.instanceId, storeId, identity.id, "governance.updated", "info", {
      departments_count: resolvedDepartments.length,
    });
    return saved as WhatsAppChannelInstanceDTO;
  });

export const syncWhatsAppChatsFromEvolution = createServerFn({ method: "POST" })
  .validator(z.object({ instanceId: z.string().uuid().optional(), storeId: z.string().uuid().optional(), store_id: z.string().uuid().optional(), forceImport: z.boolean().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const targetStoreId = data?.storeId || data?.store_id || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!targetStoreId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "support", "agent", "sales"], targetStoreId);
    const storeId = targetStoreId;

    const db = getServerClient();
    let query = db
      .from("whatsapp_channel_instances")
      .select("id, store_id, provider, instance_key, external_instance_id, webhook_url, public_config, secret_payload_encrypted, display_phone_number, sync_mode, status")
      .eq("store_id", storeId)
      .eq("provider", "evolution_api")
      .eq("is_active", true);

    if (data?.instanceId) {
      query = query.eq("id", data.instanceId);
    } else {
      query = query.order("is_default", { ascending: false }).limit(1);
    }

    const { data: instance, error } = await query.maybeSingle();
    if (error || !instance) throw new Error("Nenhuma instância ativa do WhatsApp encontrada.");

    const syncMembership = (identity.memberships || []).find((m) => m.store_id === storeId);
    const syncRole = syncMembership?.role || identity.role;
    const isSyncSupervisor =
      [...MANAGER_ROLES].includes(syncRole as any) ||
      identity.role === "platform_admin" ||
      identity.role === "master";

    if (!isSyncSupervisor && data?.forceImport) {
      const { data: syncPerm } = await db
        .from("whatsapp_instance_member_permissions")
        .select("can_sync_history")
        .eq("store_id", storeId)
        .eq("instance_id", instance.id)
        .eq("profile_id", identity.id)
        .maybeSingle();
      if (!syncPerm?.can_sync_history) {
        throw new Error("Sem permissão para sincronizar histórico retroativo neste canal WhatsApp.");
      }
    }

    const shouldImportHistory = Boolean(
      data?.forceImport ||
        (instance.public_config as any)?.auto_import_history ||
        (instance as any).sync_mode === "manual_full",
    );

    let syncJobRow: { id: string } | null = null;
    try {
      const { data: sj } = await db
        .from("whatsapp_history_sync_jobs")
        .insert({
          store_id: storeId,
          instance_id: instance.id,
          requested_by: identity.id,
          sync_mode: data?.forceImport
            ? "manual_full"
            : normalizeWhatsAppSyncMode((instance as any).sync_mode),
          status: "running",
        })
        .select("id")
        .single();
      syncJobRow = sj;
    } catch {
      syncJobRow = null;
    }

    try {
      const result = await runEvolutionDeltaSyncForInstance({
        db,
        instance: instance as any,
        storeId,
        requestedBy: identity.id,
        existingJobId: syncJobRow?.id || null,
        mode: shouldImportHistory ? "manual_full" : "delta",
        maxChats: shouldImportHistory ? 35 : 15,
        messagesPerChat: shouldImportHistory ? 20 : 12,
        force: true,
      });

      if (!result.success) {
        throw new Error(result.error || "Falha ao sincronizar conversas na Evolution API.");
      }

      const finishedIso = new Date().toISOString();
      if (syncJobRow?.id) {
        await db
          .from("whatsapp_history_sync_jobs")
          .update({
            status: "completed",
            imported_chats: result.importedChats || 0,
            total_found: result.totalFound || 0,
            completed_at: finishedIso,
          })
          .eq("id", syncJobRow.id)
          .eq("store_id", storeId)
          .then(() => null, () => null);
      }

      if (data?.forceImport) {
        await db
          .from("whatsapp_channel_instances")
          .update({ sync_mode: "manual_full", updated_at: finishedIso })
          .eq("id", instance.id);
      }

      return {
        importedCount: result.importedChats,
        importedMessages: result.importedMessages,
        totalFound: result.totalFound,
        connectedPhone: instance.display_phone_number,
        jobId: syncJobRow?.id || result.jobId || null,
        syncedAt: result.syncedAt,
      };
    } catch (syncErr: any) {
      if (syncJobRow?.id) {
        const failIso = new Date().toISOString();
        const errNotes = (syncErr instanceof Error ? syncErr.message : String(syncErr || "Falha na sincronização")).slice(0, 300);
        await db
          .from("whatsapp_history_sync_jobs")
          .update({
            status: "failed",
            notes: errNotes,
            completed_at: failIso,
          })
          .eq("id", syncJobRow.id)
          .eq("store_id", storeId)
          .then(() => null, () => null);
      }
      throw syncErr;
    }
  });

export const syncWhatsAppDeltaNowSchema = z.object({
  storeId: z.string().uuid().optional(),
  instanceId: z.string().uuid().optional(),
  force: z.boolean().optional(),
});

/**
 * Sincronizacao delta leve automatica para auto-cura de conversas, ecos `fromMe` e midias
 * quando a UI abre, reconecta o WebSocket ou recupera foco de aba.
 */
export const syncWhatsAppDeltaNow = createServerFn({ method: "POST" })
  .validator(syncWhatsAppDeltaNowSchema.optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const storeId = data?.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const db = getServerClient();
    let query = db
      .from("whatsapp_channel_instances")
      .select("id, store_id, provider, instance_key, external_instance_id, webhook_url, public_config, secret_payload_encrypted, display_phone_number, sync_mode, status")
      .eq("store_id", storeId)
      .eq("provider", "evolution_api")
      .eq("is_active", true)
      .order("is_default", { ascending: false })
      .limit(2);

    if (data?.instanceId) {
      query = query.eq("id", data.instanceId);
    } else {
      query = query.eq("status", "connected");
    }

    const { data: instances } = await query;
    const list = instances || [];
    if (list.length === 0) {
      return {
        success: true,
        skipped: true,
        reason: "no_connected_instance",
        syncedAt: new Date().toISOString(),
        importedChats: 0,
        importedMessages: 0,
      };
    }

    let importedChats = 0;
    let importedMessages = 0;
    let anyRan = false;
    let latestSyncedAt = new Date().toISOString();

    for (const inst of list) {
      const res = await runEvolutionDeltaSyncForInstance({
        db,
        instance: inst as any,
        storeId,
        requestedBy: identity.id,
        mode: "delta",
        maxChats: 15,
        messagesPerChat: 10,
        force: Boolean(data?.force),
      });
      if (!res.skipped) anyRan = true;
      importedChats += res.importedChats;
      importedMessages += res.importedMessages;
      if (res.syncedAt) latestSyncedAt = res.syncedAt;
    }

    return {
      success: true,
      skipped: !anyRan,
      syncedAt: latestSyncedAt,
      importedChats,
      importedMessages,
    };
  });

export type InstanceMemberPermissionDTO = {
  id?: string;
  store_id: string;
  instance_id: string;
  profile_id: string;
  can_view: boolean;
  can_reply: boolean;
  can_manage_qr: boolean;
  can_manage_groups: boolean;
  can_sync_history: boolean;
  only_assigned_or_sector: boolean;
  can_transfer: boolean;
  can_close: boolean;
};

export const listInstanceMemberPermissions = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional(), instanceId: z.string().uuid().optional(), profileId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!storeId || !identity.id) return [] as InstanceMemberPermissionDTO[];
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const db = getServerClient();
    let query = db
      .from("whatsapp_instance_member_permissions")
      .select("*")
      .eq("store_id", storeId);

    if (data?.instanceId) query = query.eq("instance_id", data.instanceId);
    if (data?.profileId) query = query.eq("profile_id", data.profileId);

    const { data: rows, error } = await query;
    if (error) throw new Error(`Falha ao consultar permissões de canais: ${error.message}`);
    return (rows || []) as InstanceMemberPermissionDTO[];
  });

export const upsertInstanceMemberPermissions = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      instanceId: z.string().uuid(),
      profileId: z.string().uuid(),
      canView: z.boolean().default(true),
      canReply: z.boolean().default(true),
      canManageQr: z.boolean().default(false),
      canManageGroups: z.boolean().default(false),
      canSyncHistory: z.boolean().default(false),
      onlyAssignedOrSector: z.boolean().default(false),
      canTransfer: z.boolean().default(true),
      canClose: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const storeId = data.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    if (identity.role !== "platform_admin") {
      assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
    }

    const db = getServerClient();
    const nowIso = new Date().toISOString();
    const payload = {
      store_id: storeId,
      instance_id: data.instanceId,
      profile_id: data.profileId,
      can_view: data.canView,
      can_reply: data.canView ? data.canReply : false,
      can_manage_qr: data.canManageQr,
      can_manage_groups: data.canManageGroups,
      can_sync_history: data.canSyncHistory,
      only_assigned_or_sector: data.onlyAssignedOrSector,
      can_transfer: data.canTransfer,
      can_close: data.canClose,
      updated_by: identity.id,
      updated_at: nowIso,
    };

    const { data: saved, error } = await db
      .from("whatsapp_instance_member_permissions")
      .upsert(payload, { onConflict: "instance_id,profile_id" })
      .select("*")
      .single();

    if (error) throw new Error(`Falha ao salvar permissão do canal: ${error.message}`);
    await audit(data.instanceId, storeId, identity.id, "instance.member_permission_updated", "info", {
      profile_id: data.profileId,
      can_view: payload.can_view,
      can_reply: payload.can_reply,
    });
    return saved as InstanceMemberPermissionDTO;
  });

export const listWhatsAppHistorySyncJobs = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional(), instanceId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!storeId || !identity.id) return [];
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const db = getServerClient();
    let query = db
      .from("whatsapp_history_sync_jobs")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (data?.instanceId) query = query.eq("instance_id", data.instanceId);
    const { data: rows, error } = await query;
    if (error) throw new Error(`Falha ao listar histórico de sincronizações: ${error.message}`);
    return rows || [];
  });

export const reprocessStoreWhatsAppOutbox = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid().optional(), includeDeadLetter: z.boolean().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Autenticação obrigatória.");
    const storeId = data?.storeId || identity.store_id || identity.memberships?.[0]?.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    if (identity.role !== "platform_admin") {
      assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
    }

    const db = getServerClient();
    const { getStoreConnectedWhatsAppInstance } = await import(
      "@/lib/whatsapp/whatsapp-connection-ssot.server"
    );
    const connected = await getStoreConnectedWhatsAppInstance(db, storeId);
    if (!connected.connected || !connected.instance?.id) {
      throw new Error(
        connected.reason ||
          "Conecte um aparelho WhatsApp ativo antes de reprocessar a fila de envios.",
      );
    }

    const nowIso = new Date().toISOString();
    const statusesToReset = data?.includeDeadLetter ? ["failed", "dead_letter"] : ["failed"];
    const { data: resetRows } = await db
      .from("whatsapp_outbox")
      .update({
        channel_instance_id: connected.instance.id,
        provider: connected.instance.provider || "evolution_api",
        status: "pending",
        attempts: 0,
        next_attempt_at: nowIso,
        locked_by: null,
        locked_at: null,
        last_error_code: null,
        last_error_message: null,
        updated_at: nowIso,
      })
      .eq("store_id", storeId)
      .in("status", statusesToReset)
      .select("id");

    const { runWhatsAppOutboxWorker } = await import("./whatsapp-outbox.worker");
    const worker = await runWhatsAppOutboxWorker({ batchSize: 20 });

    return {
      requeuedCount: Array.isArray(resetRows) ? resetRows.length : 0,
      worker,
    };
  });
