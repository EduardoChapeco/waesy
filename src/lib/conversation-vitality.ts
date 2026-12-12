/**
 * conversation-vitality.ts
 *
 * SSOT pura para Engine de Vitalidade de Conversas e Leads (Quem parou de responder?).
 * Separa de forma determinística e humana:
 *  - team_forgot / team_delayed / awaiting_team: cliente mandou a última mensagem e a equipe não respondeu
 *  - awaiting_client / lead_cooling / client_no_return: equipe/IA mandou a última mensagem e o cliente parou de responder
 *  - non_commercial_exempt: grupos, canais, equipe interna, fornecedores, ignorados, encerrados ou duplicatas mescladas
 *  - empty_unhydrated: conversas sem mensagens reais (nunca gera falso positivo de esquecido)
 *
 * Substitui jargões frios ("SLA +7101m", "SLA estourado") por rótulos humanos acionáveis em qualquer nicho.
 */

export type ConversationVitalityState =
  | "non_commercial_exempt"
  | "empty_unhydrated"
  | "awaiting_team"
  | "team_delayed"
  | "team_forgot"
  | "awaiting_client"
  | "lead_cooling"
  | "client_no_return"
  | "historical_stale";

export type ConversationVitalityOwner = "team" | "client" | "none";

export type ConversationVitalityTone = "neutral" | "info" | "warning" | "danger" | "muted";

export interface ConversationVitalityAiSummary {
  whoStopped:
    | "team_forgot"
    | "client_stopped"
    | "client_asked_wait"
    | "naturally_closed"
    | "active_exchange";
  urgency: "critical" | "high" | "medium" | "low";
  reason: string;
  suggestedNextStep: string;
  suggestedFollowUpMessage?: string | null;
  analyzedAt?: string;
  analysisSource?: "ai" | "deterministic_rules";
}

export interface ConversationVitalityInput {
  status?: string | null;
  threadType?: string | null;
  contextType?: string | null;
  entityId?: string | null;
  isGroup?: boolean | null;
  isChannel?: boolean | null;
  contactScope?: string | null;
  suppressLeadCapture?: boolean | null;
  isMergedDuplicate?: boolean | null;
  totalMessages?: number | null;
  lastCustomerMessageAt?: string | null;
  lastStaffReplyAt?: string | null;
  lastMessageAt?: string | null;
  isLastReplyStaff?: boolean | null;
  responseTargetMinutes?: number | null;
  /** Limite em minutos para classificar como "Cliente esquecido" (padrão: max(responseTarget * 2, 60)) */
  forgottenThresholdMinutes?: number | null;
  /** Limite em horas sem resposta do cliente para "Lead esfriando" (padrão: 24h) */
  coolingThresholdHours?: number | null;
  /** Limite em horas sem resposta do cliente para "Lead sem retorno" (padrão: 72h / 3 dias) */
  noReturnThresholdHours?: number | null;
  /** Janela máxima ativa em dias para alertas vivos de fila (padrão: 30 dias) */
  activeAlertWindowDays?: number | null;
  vitalityAi?: ConversationVitalityAiSummary | null;
  nowMs?: number;
}

export interface ConversationVitalityResult {
  state: ConversationVitalityState;
  owner: ConversationVitalityOwner;
  /** Rótulo humano curto para badge na lista de conversas (null = não exibir badge) */
  badgeLabel: string | null;
  /** Descrição clara de quem parou de responder */
  description: string;
  tone: ConversationVitalityTone;
  /** Duração legível ("12m", "3h", "5d") */
  elapsedLabel: string;
  elapsedMinutes: number;
  /** Compatibilidade estrutural com filtros/contadores existentes */
  waitingForTeamReply: boolean;
  waitingMinutes: number;
  responseTargetMinutes: number;
  isTeamDelayed: boolean;
  isTeamForgot: boolean;
  isLeadCooling: boolean;
  isClientNoReturn: boolean;
  isExempt: boolean;
  /** Diagnóstico IA caso disponível */
  aiDiagnosis?: ConversationVitalityAiSummary | null;
}

const EXEMPT_THREAD_TYPES = new Set(["group", "channel", "ai_assistant", "copilot", "project"]);
const EXEMPT_STATUSES = new Set(["closed", "resolved", "archived", "deleted"]);
const EXEMPT_CONTACT_SCOPES = new Set(["ignored", "internal_team", "supplier", "stakeholder", "team", "staff"]);
const TERMINAL_LEAD_STATUSES = new Set(["won", "lost", "converted", "closed", "archived", "ignored", "disqualified"]);

export function formatHumanElapsedDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  if (safe < 1) return "agora";
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  if (hours < 24) {
    const remMin = safe % 60;
    return hours < 3 && remMin >= 15 ? `${hours}h${remMin}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mês${months > 1 ? "es" : ""}`.replace("mêses", "meses");
}

function parseTs(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function isThreadExemptFromVitality(input: {
  status?: string | null;
  threadType?: string | null;
  contextType?: string | null;
  entityId?: string | null;
  isGroup?: boolean | null;
  isChannel?: boolean | null;
  contactScope?: string | null;
  suppressLeadCapture?: boolean | null;
  isMergedDuplicate?: boolean | null;
  metadata?: Record<string, any> | null;
}): boolean {
  const status = String(input.status || "open").trim().toLowerCase();
  if (EXEMPT_STATUSES.has(status)) return true;

  const meta = (input.metadata && typeof input.metadata === "object" ? input.metadata : {}) as Record<string, any>;
  if (
    input.isMergedDuplicate ||
    Boolean(meta.merged_into || meta.merged_into_thread_id || meta.is_merged_duplicate)
  ) {
    return true;
  }

  const threadType = String(input.threadType || "").trim().toLowerCase();
  const contextType = String(input.contextType || "").trim().toLowerCase();
  const entityId = String(input.entityId || "").trim().toLowerCase();

  if (
    Boolean(input.isGroup) ||
    Boolean(input.isChannel) ||
    Boolean(meta.is_group) ||
    Boolean(meta.is_channel) ||
    EXEMPT_THREAD_TYPES.has(threadType) ||
    EXEMPT_THREAD_TYPES.has(contextType) ||
    entityId.endsWith("@g.us") ||
    entityId.endsWith("@newsletter")
  ) {
    return true;
  }

  const scope = String(input.contactScope || meta.contact_scope || "").trim().toLowerCase();
  if (EXEMPT_CONTACT_SCOPES.has(scope)) return true;
  if (input.suppressLeadCapture === true || meta.suppress_lead_capture === true) return true;

  return false;
}

export function computeConversationVitality(
  input: ConversationVitalityInput,
): ConversationVitalityResult {
  const nowMs = input.nowMs ?? Date.now();
  const responseTargetMinutes =
    typeof input.responseTargetMinutes === "number" && input.responseTargetMinutes > 0
      ? Math.round(input.responseTargetMinutes)
      : 15;
  const forgottenThresholdMinutes =
    typeof input.forgottenThresholdMinutes === "number" && input.forgottenThresholdMinutes > 0
      ? Math.round(input.forgottenThresholdMinutes)
      : Math.max(responseTargetMinutes * 2, 60);
  const coolingThresholdMinutes = Math.round((input.coolingThresholdHours ?? 24) * 60);
  const noReturnThresholdMinutes = Math.round((input.noReturnThresholdHours ?? 72) * 60);
  const activeWindowMs = (input.activeAlertWindowDays ?? 30) * 24 * 60 * 60 * 1000;

  if (isThreadExemptFromVitality(input)) {
    return {
      state: "non_commercial_exempt",
      owner: "none",
      badgeLabel: null,
      description: "Conversa isenta de alerta comercial (grupo, interno ou encerrada).",
      tone: "muted",
      elapsedLabel: "",
      elapsedMinutes: 0,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: true,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  let customerMs = parseTs(input.lastCustomerMessageAt);
  let staffMs = parseTs(input.lastStaffReplyAt);
  const lastMsgMs = parseTs(input.lastMessageAt);

  // Proteção contra conversas recém-criadas/não hidratadas sem nenhuma mensagem real
  const hasZeroMessages =
    typeof input.totalMessages === "number" &&
    input.totalMessages === 0 &&
    customerMs === 0 &&
    staffMs === 0;
  if (hasZeroMessages || (customerMs === 0 && staffMs === 0 && lastMsgMs === 0)) {
    return {
      state: "empty_unhydrated",
      owner: "none",
      badgeLabel: null,
      description: "Conversa sem mensagens registradas ainda.",
      tone: "muted",
      elapsedLabel: "",
      elapsedMinutes: 0,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  // Reconciliação autoritativa de direção (corrige BUG-01/BUG-02/BUG-03):
  // Se isLastReplyStaff === true (da última mensagem real em chat_messages) mas lastStaffReplyAt ficou NULL
  // ou defasado por resposta no celular/Evolution sync, promovemos staffMs com lastMsgMs.
  if (input.isLastReplyStaff === true) {
    const inferredStaffMs = Math.max(staffMs, lastMsgMs, customerMs > 0 ? customerMs + 1 : 0);
    if (inferredStaffMs > 0) staffMs = inferredStaffMs;
  } else if (input.isLastReplyStaff === false && customerMs === 0 && lastMsgMs > 0) {
    customerMs = lastMsgMs;
  } else if (customerMs === 0 && staffMs === 0 && lastMsgMs > 0) {
    // Sem flag explícita de direção e sem timestamps por ator: não presumir breach sem evidência
    return {
      state: "empty_unhydrated",
      owner: "none",
      badgeLabel: null,
      description: "Aguardando sincronização do histórico de mensagens.",
      tone: "muted",
      elapsedLabel: "",
      elapsedMinutes: 0,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  // Se diagnóstico IA classificou explicitamente como "naturally_closed", respeita sem gerar falso alerta
  if (input.vitalityAi?.whoStopped === "naturally_closed") {
    const refMs = Math.max(customerMs, staffMs, lastMsgMs);
    const elapsedMin = Math.max(0, Math.round((nowMs - refMs) / 60_000));
    return {
      state: "awaiting_client",
      owner: "none",
      badgeLabel: null,
      description: input.vitalityAi.reason || "Conversa concluída naturalmente segundo análise de IA.",
      tone: "muted",
      elapsedLabel: formatHumanElapsedDuration(elapsedMin),
      elapsedMinutes: elapsedMin,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi,
    };
  }

  // CASO 1: Cliente falou por último -> responsabilidade da EQUIPE responder!
  const clientSpokeLast =
    customerMs > 0 && (staffMs === 0 || customerMs > staffMs) && input.isLastReplyStaff !== true;

  if (clientSpokeLast) {
    const elapsedMs = Math.max(0, nowMs - customerMs);
    const elapsedMinutes = Math.round(elapsedMs / 60_000);
    const elapsedLabel = formatHumanElapsedDuration(elapsedMinutes);

    // Se conversa tiver mais de 30 dias sem interação, marca como histórico antigo (não polui fila viva)
    if (elapsedMs > activeWindowMs) {
      return {
        state: "historical_stale",
        owner: "none",
        badgeLabel: `Histórico · ${elapsedLabel}`,
        description: `Conversa antiga sem retorno há ${elapsedLabel} (fora da janela ativa).`,
        tone: "muted",
        elapsedLabel,
        elapsedMinutes,
        waitingForTeamReply: false,
        waitingMinutes: elapsedMinutes,
        responseTargetMinutes,
        isTeamDelayed: false,
        isTeamForgot: false,
        isLeadCooling: false,
        isClientNoReturn: false,
        isExempt: false,
        aiDiagnosis: input.vitalityAi ?? null,
      };
    }

    // Se a IA identificou que o cliente pediu tempo ("depois te chamo", "depois ela explica"), rebaixa urgência
    if (input.vitalityAi?.whoStopped === "client_asked_wait") {
      return {
        state: "awaiting_client",
        owner: "client",
        badgeLabel: `Aguardando cliente · ${elapsedLabel}`,
        description: input.vitalityAi.reason || `Cliente pediu para aguardar (${elapsedLabel}).`,
        tone: "info",
        elapsedLabel,
        elapsedMinutes,
        waitingForTeamReply: false,
        waitingMinutes: 0,
        responseTargetMinutes,
        isTeamDelayed: false,
        isTeamForgot: false,
        isLeadCooling: elapsedMinutes >= coolingThresholdMinutes,
        isClientNoReturn: false,
        isExempt: false,
        aiDiagnosis: input.vitalityAi,
      };
    }

    if (elapsedMinutes >= forgottenThresholdMinutes) {
      return {
        state: "team_forgot",
        owner: "team",
        badgeLabel: `Esquecido · ${elapsedLabel}`,
        description: `Cliente aguardando nossa resposta há ${elapsedLabel}.`,
        tone: "danger",
        elapsedLabel,
        elapsedMinutes,
        waitingForTeamReply: true,
        waitingMinutes: elapsedMinutes,
        responseTargetMinutes,
        isTeamDelayed: true,
        isTeamForgot: true,
        isLeadCooling: false,
        isClientNoReturn: false,
        isExempt: false,
        aiDiagnosis: input.vitalityAi ?? null,
      };
    }

    if (elapsedMinutes >= responseTargetMinutes) {
      return {
        state: "team_delayed",
        owner: "team",
        badgeLabel: `Sem resposta · ${elapsedLabel}`,
        description: `Cliente enviou mensagem há ${elapsedLabel} e ainda aguarda atendimento.`,
        tone: "warning",
        elapsedLabel,
        elapsedMinutes,
        waitingForTeamReply: true,
        waitingMinutes: elapsedMinutes,
        responseTargetMinutes,
        isTeamDelayed: true,
        isTeamForgot: false,
        isLeadCooling: false,
        isClientNoReturn: false,
        isExempt: false,
        aiDiagnosis: input.vitalityAi ?? null,
      };
    }

    return {
      state: "awaiting_team",
      owner: "team",
      badgeLabel: elapsedMinutes >= 2 ? `Aguardando · ${elapsedLabel}` : "Nova mensagem",
      description: `Cliente respondeu há ${elapsedLabel}.`,
      tone: "info",
      elapsedLabel,
      elapsedMinutes,
      waitingForTeamReply: true,
      waitingMinutes: elapsedMinutes,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  // CASO 2: Equipe / IA falou por último -> bola está com o CLIENTE (lead esfriando ou sem retorno)
  const effectiveStaffMs = staffMs > 0 ? staffMs : lastMsgMs;
  const elapsedMs = Math.max(0, nowMs - effectiveStaffMs);
  const elapsedMinutes = Math.round(elapsedMs / 60_000);
  const elapsedLabel = formatHumanElapsedDuration(elapsedMinutes);

  if (elapsedMs > activeWindowMs) {
    return {
      state: "historical_stale",
      owner: "client",
      badgeLabel: null,
      description: `Sem retorno do cliente há ${elapsedLabel} (histórico antigo).`,
      tone: "muted",
      elapsedLabel,
      elapsedMinutes,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: false,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  if (elapsedMinutes >= noReturnThresholdMinutes) {
    return {
      state: "client_no_return",
      owner: "client",
      badgeLabel: `Lead sem retorno · ${elapsedLabel}`,
      description: `Nós respondemos há ${elapsedLabel} e o cliente não retornou. Bom momento para reativação.`,
      tone: "warning",
      elapsedLabel,
      elapsedMinutes,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: true,
      isClientNoReturn: true,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  if (elapsedMinutes >= coolingThresholdMinutes) {
    return {
      state: "lead_cooling",
      owner: "client",
      badgeLabel: `Lead esfriando · ${elapsedLabel}`,
      description: `Respondido por nossa equipe há ${elapsedLabel}; cliente ainda não voltou a responder.`,
      tone: "warning",
      elapsedLabel,
      elapsedMinutes,
      waitingForTeamReply: false,
      waitingMinutes: 0,
      responseTargetMinutes,
      isTeamDelayed: false,
      isTeamForgot: false,
      isLeadCooling: true,
      isClientNoReturn: false,
      isExempt: false,
      aiDiagnosis: input.vitalityAi ?? null,
    };
  }

  return {
    state: "awaiting_client",
    owner: "client",
    badgeLabel: null,
    description: `Respondido por nós há ${elapsedLabel}. Aguardando retorno do cliente.`,
    tone: "neutral",
    elapsedLabel,
    elapsedMinutes,
    waitingForTeamReply: false,
    waitingMinutes: 0,
    responseTargetMinutes,
    isTeamDelayed: false,
    isTeamForgot: false,
    isLeadCooling: false,
    isClientNoReturn: false,
    isExempt: false,
    aiDiagnosis: input.vitalityAi ?? null,
  };
}

export interface LeadVitalityInput {
  status?: string | null;
  pipeline_stage?: string | null;
  staleness_status?: string | null;
  last_contacted_at?: string | null;
  follow_up_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  custom_fields?: Record<string, any> | null;
  linkedThread?: {
    last_customer_message_at?: string | null;
    last_staff_reply_at?: string | null;
    last_message_at?: string | null;
    is_last_reply_staff?: boolean | null;
    status?: string | null;
    metadata?: Record<string, any> | null;
  } | null;
  nowMs?: number;
}

export interface LeadVitalityResult {
  state: "terminal" | "team_forgot" | "followup_overdue" | "lead_cooling" | "client_no_return" | "cold_inactive" | "healthy";
  owner: ConversationVitalityOwner;
  label: string | null;
  tone: ConversationVitalityTone;
  daysInactive: number;
  hoursInactive: number;
  isStale: boolean;
  isCold: boolean;
  isTeamForgot: boolean;
  isClientStopped: boolean;
}

export function computeLeadVitality(input: LeadVitalityInput): LeadVitalityResult {
  const nowMs = input.nowMs ?? Date.now();
  const statusNorm = String(input.status || "").trim().toLowerCase();
  const stageNorm = String(
    input.custom_fields?.kanban_stage_key || input.pipeline_stage || input.status || "",
  )
    .trim()
    .toLowerCase();

  if (
    TERMINAL_LEAD_STATUSES.has(statusNorm) ||
    TERMINAL_LEAD_STATUSES.has(stageNorm) ||
    input.custom_fields?.ignored_as_non_lead === true
  ) {
    return {
      state: "terminal",
      owner: "none",
      label: null,
      tone: "muted",
      daysInactive: 0,
      hoursInactive: 0,
      isStale: false,
      isCold: false,
      isTeamForgot: false,
      isClientStopped: false,
    };
  }

  // 1. Se existe conversa WhatsApp vinculada, a direção real da conversa é fonte primária
  if (input.linkedThread) {
    const conv = computeConversationVitality({
      status: input.linkedThread.status || "open",
      lastCustomerMessageAt: input.linkedThread.last_customer_message_at,
      lastStaffReplyAt: input.linkedThread.last_staff_reply_at,
      lastMessageAt: input.linkedThread.last_message_at,
      isLastReplyStaff: input.linkedThread.is_last_reply_staff,
      vitalityAi: input.linkedThread.metadata?.vitality_ai || input.custom_fields?.vitality_ai || null,
      nowMs,
    });

    const days = Math.floor(conv.elapsedMinutes / 1440);
    const hours = Math.floor(conv.elapsedMinutes / 60);

    if (conv.isTeamForgot || conv.isTeamDelayed) {
      return {
        state: "team_forgot",
        owner: "team",
        label: `Cliente aguardando · ${conv.elapsedLabel}`,
        tone: conv.isTeamForgot ? "danger" : "warning",
        daysInactive: days,
        hoursInactive: hours,
        isStale: true,
        isCold: days >= 10,
        isTeamForgot: true,
        isClientStopped: false,
      };
    }

    if (conv.isClientNoReturn) {
      return {
        state: "client_no_return",
        owner: "client",
        label: `Lead sem retorno · ${conv.elapsedLabel}`,
        tone: days >= 10 ? "danger" : "warning",
        daysInactive: days,
        hoursInactive: hours,
        isStale: true,
        isCold: days >= 10,
        isTeamForgot: false,
        isClientStopped: true,
      };
    }

    if (conv.isLeadCooling) {
      return {
        state: "lead_cooling",
        owner: "client",
        label: `Lead esfriando · ${conv.elapsedLabel}`,
        tone: "warning",
        daysInactive: days,
        hoursInactive: hours,
        isStale: days >= 2,
        isCold: false,
        isTeamForgot: false,
        isClientStopped: true,
      };
    }
  }

  // 2. Follow-up agendado vencido -> responsabilidade da equipe
  const followUpMs = parseTs(input.follow_up_at);
  if (followUpMs > 0 && followUpMs < nowMs) {
    const overdueMin = Math.round((nowMs - followUpMs) / 60_000);
    const label = formatHumanElapsedDuration(overdueMin);
    return {
      state: "followup_overdue",
      owner: "team",
      label: `Retorno atrasado · ${label}`,
      tone: "danger",
      daysInactive: Math.floor(overdueMin / 1440),
      hoursInactive: Math.floor(overdueMin / 60),
      isStale: true,
      isCold: overdueMin >= 10 * 1440,
      isTeamForgot: true,
      isClientStopped: false,
    };
  }

  // 3. Fallback por atividade do lead (corrige bug de Math.abs / Math.ceil off-by-one)
  const lastActivityMs = Math.max(
    parseTs(input.last_contacted_at),
    parseTs(input.updated_at),
    parseTs(input.created_at),
  );
  if (lastActivityMs === 0 || lastActivityMs > nowMs) {
    return {
      state: "healthy",
      owner: "none",
      label: null,
      tone: "neutral",
      daysInactive: 0,
      hoursInactive: 0,
      isStale: false,
      isCold: false,
      isTeamForgot: false,
      isClientStopped: false,
    };
  }

  const diffMs = Math.max(0, nowMs - lastActivityMs);
  const elapsedMin = Math.round(diffMs / 60_000);
  const hoursInactive = Math.floor(diffMs / 3_600_000);
  const daysInactive = Math.floor(diffMs / 86_400_000);

  // Lead ainda em "new" sem ter sido movido há mais de 2 horas -> provável esquecimento da equipe
  if (stageNorm === "new" && hoursInactive >= 2) {
    return {
      state: "team_forgot",
      owner: "team",
      label: `Novo sem abordagem · ${formatHumanElapsedDuration(elapsedMin)}`,
      tone: hoursInactive >= 24 ? "danger" : "warning",
      daysInactive,
      hoursInactive,
      isStale: true,
      isCold: daysInactive >= 10,
      isTeamForgot: true,
      isClientStopped: false,
    };
  }

  if (daysInactive >= 10) {
    return {
      state: "cold_inactive",
      owner: "client",
      label: `Lead frio · ${daysInactive}d`,
      tone: "danger",
      daysInactive,
      hoursInactive,
      isStale: true,
      isCold: true,
      isTeamForgot: false,
      isClientStopped: true,
    };
  }

  if (daysInactive >= 5) {
    return {
      state: "client_no_return",
      owner: "client",
      label: `Lead sem retorno · ${daysInactive}d`,
      tone: "warning",
      daysInactive,
      hoursInactive,
      isStale: true,
      isCold: false,
      isTeamForgot: false,
      isClientStopped: true,
    };
  }

  if (daysInactive >= 2) {
    return {
      state: "lead_cooling",
      owner: "client",
      label: `Lead esfriando · ${daysInactive}d`,
      tone: "warning",
      daysInactive,
      hoursInactive,
      isStale: false,
      isCold: false,
      isTeamForgot: false,
      isClientStopped: true,
    };
  }

  return {
    state: "healthy",
    owner: "none",
    label: null,
    tone: "neutral",
    daysInactive,
    hoursInactive,
    isStale: false,
    isCold: false,
    isTeamForgot: false,
    isClientStopped: false,
  };
}
