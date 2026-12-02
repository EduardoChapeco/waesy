/**
 * @fileoverview SSOT de verificação real de conexão WhatsApp (`public.whatsapp_channel_instances`).
 * Regra canônica: `is_active = true` NÃO comprova conexão — exige `status = 'connected'`,
 * sessão não revogada e diagnóstico saudável.
 */

export interface WhatsAppChannelInstanceHealthRow {
  id: string;
  store_id?: string | null;
  display_name?: string | null;
  provider?: string | null;
  connection_mode?: string | null;
  display_phone_number?: string | null;
  phone_number_id?: string | null;
  external_instance_id?: string | null;
  secret_payload_encrypted?: string | null;
  is_active?: boolean | null;
  is_default?: boolean | null;
  status?: string | null;
  public_config?: Record<string, any> | null;
  last_health_check_at?: string | null;
}

const UNHEALTHY_DIAGNOSTIC_STATES = new Set([
  "session_revoked",
  "disconnected",
  "gateway_unreachable",
  "tunnel_unavailable",
]);

/**
 * Avalia deterministicamente se uma instância de `whatsapp_channel_instances` está REALMENTE conectada.
 */
export function isWhatsAppInstanceTrulyConnected(
  instance: WhatsAppChannelInstanceHealthRow | null | undefined,
): boolean {
  if (!instance || !instance.id) return false;
  if (instance.is_active !== true) return false;

  const normalizedStatus = String(instance.status || "")
    .trim()
    .toLowerCase();
  if (normalizedStatus !== "connected") return false;

  const cfg =
    instance.public_config && typeof instance.public_config === "object"
      ? instance.public_config
      : {};

  if (cfg.session_revoked === true || String(cfg.session_revoked || "").toLowerCase() === "true") {
    return false;
  }

  const diagnosticState = String(cfg.diagnostic_state || "")
    .trim()
    .toLowerCase();
  if (diagnosticState && UNHEALTHY_DIAGNOSTIC_STATES.has(diagnosticState)) {
    return false;
  }

  const provider = String(instance.provider || "")
    .trim()
    .toLowerCase();
  if (provider === "meta_cloud_api" && !String(instance.phone_number_id || "").trim()) {
    return false;
  }

  return true;
}

export interface ConnectedWhatsAppResolution {
  connected: boolean;
  instance: WhatsAppChannelInstanceHealthRow | null;
  reason: string | null;
  status: string | null;
}

/**
 * Consulta `public.whatsapp_channel_instances` e retorna apenas uma instância REALMENTE conectada da loja.
 */
export async function getStoreConnectedWhatsAppInstance(
  db: any,
  storeId: string,
  preferredInstanceId?: string | null,
): Promise<ConnectedWhatsAppResolution> {
  if (!storeId) {
    return {
      connected: false,
      instance: null,
      status: null,
      reason: "Empresa não identificada para verificar a conexão do WhatsApp.",
    };
  }

  const selectCols =
    "id, store_id, display_name, provider, connection_mode, display_phone_number, phone_number_id, external_instance_id, is_active, is_default, status, public_config, last_health_check_at";

  if (preferredInstanceId) {
    const { data: preferred } = await db
      .from("whatsapp_channel_instances")
      .select(selectCols)
      .eq("id", preferredInstanceId)
      .eq("store_id", storeId)
      .maybeSingle();

    if (isWhatsAppInstanceTrulyConnected(preferred)) {
      return {
        connected: true,
        instance: preferred,
        status: preferred.status || "connected",
        reason: null,
      };
    }
  }

  const { data: rows, error } = await db
    .from("whatsapp_channel_instances")
    .select(selectCols)
    .eq("store_id", storeId)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(10);

  if (error) {
    return {
      connected: false,
      instance: null,
      status: "error",
      reason: `Não foi possível verificar o status do WhatsApp: ${error.message}`,
    };
  }

  const list = Array.isArray(rows) ? (rows as WhatsAppChannelInstanceHealthRow[]) : [];
  const connected = list.find((inst) => isWhatsAppInstanceTrulyConnected(inst)) || null;
  if (connected) {
    return {
      connected: true,
      instance: connected,
      status: connected.status || "connected",
      reason: null,
    };
  }

  const latest = list[0] || null;
  if (!latest) {
    return {
      connected: false,
      instance: null,
      status: "not_configured",
      reason:
        "Nenhum WhatsApp está conectado nesta empresa. Conecte um número ativo em Atendimento > Canais WhatsApp antes de usar esta função.",
    };
  }

  const latestStatus = String(latest.status || "disconnected").toLowerCase();
  const statusLabels: Record<string, string> = {
    pending: "aguardando leitura do QR Code",
    draft: "rascunho não ativado",
    disconnected: "desconectado",
    revoked: "sessão revogada",
    disabled: "desativado",
    degraded: "instável/degradado",
    error: "com erro de conexão",
  };
  const label = statusLabels[latestStatus] || latestStatus;

  return {
    connected: false,
    instance: null,
    status: latestStatus,
    reason: `O canal WhatsApp (${latest.display_name || latest.provider || "padrão"}) não está conectado (status atual: ${label}). Reconecte em Atendimento > Canais WhatsApp.`,
  };
}

/**
 * Guard server-side obrigatório: falha explicitamente se a loja não possuir WhatsApp REALMENTE conectado.
 */
export async function requireStoreConnectedWhatsApp(
  db: any,
  storeId: string,
  preferredInstanceId?: string | null,
): Promise<WhatsAppChannelInstanceHealthRow> {
  const resolution = await getStoreConnectedWhatsAppInstance(db, storeId, preferredInstanceId);
  if (!resolution.connected || !resolution.instance) {
    throw new Error(
      resolution.reason ||
        "WhatsApp não está conectado nesta empresa. Conecte um canal ativo em Atendimento > Canais WhatsApp.",
    );
  }
  return resolution.instance;
}
