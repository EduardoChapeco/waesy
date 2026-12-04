/**
 * whatsapp-session-health.ts — Classificador puro e determinístico de saúde de sessão WhatsApp (Evolution/Baileys).
 *
 * Módulo folha isomórfico (zero dependências de servidor ou UI) para uso em BFF, Cron,
 * testes unitários e diagnóstico de sessões zumbi (401/403/440).
 */

export type WhatsAppDiagnosticSessionState =
  | "connected"
  | "connecting"
  | "disconnected"
  | "session_revoked"
  | "gateway_unreachable"
  | "tunnel_unavailable"
  | "unknown"
  | "temporary_send_failure";

export type WhatsAppSessionHealthEvaluation = {
  diagnosticState: WhatsAppDiagnosticSessionState;
  dbStatus: "connected" | "pending" | "disconnected" | "revoked" | "degraded";
  isHealthy: boolean;
  reason: string;
};

const FATAL_BAILEYS_DISCONNECT_CODES = new Set([401, 403, 440]);

export function classifyWhatsAppSessionHealth(input: {
  connectionStateStatus?: string | null;
  connectionStateHttpStatus?: number | null;
  fetchInstancesRecord?: Record<string, unknown> | null;
  lastWebhookState?: string | null;
  lastWebhookAt?: string | null;
  lastConnectedAt?: string | null;
  lastSuccessfulSendAt?: string | null;
  lastSendFailureCode?: string | null;
  lastSendFailureAt?: string | null;
  hasQrCode?: boolean;
  networkError?: string | null;
}): WhatsAppSessionHealthEvaluation {
  const httpStatus = input.connectionStateHttpStatus ?? null;
  const netErr = String(input.networkError || "").toLowerCase();

  if (
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    httpStatus === 530 ||
    netErr.includes("cloudflare") ||
    netErr.includes("1033") ||
    netErr.includes("tunnel")
  ) {
    return {
      diagnosticState: "tunnel_unavailable",
      dbStatus: "degraded",
      isHealthy: false,
      reason: `Túnel com a VPS indisponível (${httpStatus ? `HTTP ${httpStatus}` : input.networkError}).`,
    };
  }

  if (httpStatus === null && netErr) {
    return {
      diagnosticState: "gateway_unreachable",
      dbStatus: "degraded",
      isHealthy: false,
      reason: `Gateway Evolution inacessível: ${input.networkError}`,
    };
  }

  const liveState = String(input.connectionStateStatus || "").toLowerCase();
  const fetchRec = input.fetchInstancesRecord || null;
  const fetchStatus = String(fetchRec?.connectionStatus || fetchRec?.state || "").toLowerCase();
  const disconnectCode = Number(fetchRec?.disconnectionReasonCode ?? 0);
  const disconnectAtMs = fetchRec?.disconnectionAt ? new Date(String(fetchRec.disconnectionAt)).getTime() : 0;
  const updatedAtMs = fetchRec?.updatedAt ? new Date(String(fetchRec.updatedAt)).getTime() : 0;
  const lastConnectedMs = input.lastConnectedAt ? new Date(input.lastConnectedAt).getTime() : 0;
  const lastWebhookMs = input.lastWebhookAt ? new Date(input.lastWebhookAt).getTime() : 0;
  const lastWebhookState = String(input.lastWebhookState || "").toLowerCase();
  const lastSuccessSendMs = input.lastSuccessfulSendAt ? new Date(input.lastSuccessfulSendAt).getTime() : 0;
  const failureMs = input.lastSendFailureAt ? new Date(input.lastSendFailureAt).getTime() : 0;

  const lastWebhookOpenMs = lastWebhookState === "open" ? lastWebhookMs : 0;
  const hasUnresolvedSendFailure =
    failureMs > 0 &&
    Date.now() - failureMs < 24 * 60 * 60 * 1000 &&
    (input.lastSendFailureCode === "TEMPORARY_SEND_FAILURE" ||
      input.lastSendFailureCode === "SESSION_REVOKED" ||
      input.lastSendFailureCode === "SESSION_REVOKED_401") &&
    failureMs > Math.max(lastWebhookOpenMs, lastSuccessSendMs);

  const isFatalDisconnect = FATAL_BAILEYS_DISCONNECT_CODES.has(disconnectCode);
  const hasWebhookReconnectProof =
    disconnectAtMs > 0 &&
    lastWebhookState === "open" &&
    lastWebhookMs > disconnectAtMs + 5000 &&
    !hasUnresolvedSendFailure;
  const hasCleanSustainedReconnectProof =
    disconnectAtMs > 0 &&
    lastWebhookState !== "close" &&
    !hasUnresolvedSendFailure &&
    liveState === "open" &&
    fetchStatus === "open" &&
    lastConnectedMs > disconnectAtMs + 5 * 60 * 1000 &&
    updatedAtMs > disconnectAtMs + 5 * 60 * 1000;
  const reconnectedAfterDisconnect = hasWebhookReconnectProof || hasCleanSustainedReconnectProof;

  if (isFatalDisconnect && !reconnectedAfterDisconnect) {
    return {
      diagnosticState: "session_revoked",
      dbStatus: "revoked",
      isHealthy: false,
      reason: `Sessão desconectada ou revogada pelo aparelho celular (código ${disconnectCode}). Reconecte gerando um novo QR Code.`,
    };
  }

  if (liveState === "open" && fetchStatus === "close" && !reconnectedAfterDisconnect) {
    if (isFatalDisconnect) {
      return {
        diagnosticState: "session_revoked",
        dbStatus: "revoked",
        isHealthy: false,
        reason: `Estado divergente: connectionState reportou open, mas fetchInstances indica sessão revogada (${disconnectCode}).`,
      };
    }
    return {
      diagnosticState: "disconnected",
      dbStatus: "disconnected",
      isHealthy: false,
      reason: "Estado divergente: connectionState reportou open, mas a instância encontra-se fechada no catálogo do gateway.",
    };
  }

  if (liveState === "open") {
    if (hasUnresolvedSendFailure) {
      return {
        diagnosticState: "temporary_send_failure",
        dbStatus: "degraded",
        isHealthy: false,
        reason: "Sessão reportada como aberta na VPS, mas houve falha recente de envio (Connection Closed). Reconecte via QR Code.",
      };
    }
    return {
      diagnosticState: "connected",
      dbStatus: "connected",
      isHealthy: true,
      reason: "Sessão conectada e validada em múltiplos sinais.",
    };
  }

  if (liveState === "connecting" || input.hasQrCode) {
    return {
      diagnosticState: "connecting",
      dbStatus: "pending",
      isHealthy: false,
      reason: "Aguardando leitura do QR Code ou negociação da sessão.",
    };
  }

  if (liveState === "close" || fetchStatus === "close") {
    return {
      diagnosticState: "disconnected",
      dbStatus: "disconnected",
      isHealthy: false,
      reason: "Sessão desconectada.",
    };
  }

  return {
    diagnosticState: "unknown",
    dbStatus: "degraded",
    isHealthy: false,
    reason: "Estado da sessão não pôde ser determinado com segurança.",
  };
}
