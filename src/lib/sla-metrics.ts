import {
  computeConversationVitality,
  formatHumanElapsedDuration,
  isThreadExemptFromVitality,
  type ConversationVitalityAiSummary,
  type ConversationVitalityOwner,
  type ConversationVitalityResult,
  type ConversationVitalityState,
} from "./conversation-vitality";

export type ThreadSlaStatus = "ok" | "at_risk" | "breached";

export interface ThreadSlaEvaluationInput {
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
  totalMessages?: number | null;
  lastCustomerMessageAt?: string | null;
  lastStaffReplyAt?: string | null;
  lastMessageAt?: string | null;
  isLastReplyStaff?: boolean | null;
  departmentSlaMinutes?: number | null;
  vitalityAi?: ConversationVitalityAiSummary | null;
  nowMs?: number;
}

export interface ThreadSlaEvaluation {
  waitingForReply: boolean;
  waitingMinutes: number;
  slaMinutes: number;
  slaStatus: ThreadSlaStatus;
  isForgottenToday: boolean;
  vitality: ConversationVitalityResult;
}

/**
 * Avalia vitalidade comercial real da conversa delegando para computeConversationVitality.
 * - Exclui automaticamente grupos, canais, contatos internos/ignorados, duplicatas mescladas e conversas vazias.
 * - Separa "Cliente aguardando nossa resposta" de "Lead esfriando / sem retorno" quando a equipe já respondeu.
 */
export function computeThreadSlaStatus(input: ThreadSlaEvaluationInput): ThreadSlaEvaluation {
  const metadata = input.metadata && typeof input.metadata === "object" ? input.metadata : undefined;
  const vitality = computeConversationVitality({
    status: input.status,
    threadType: input.threadType,
    contextType: input.contextType,
    entityId: input.entityId,
    isGroup: input.isGroup,
    isChannel: input.isChannel,
    contactScope: input.contactScope ?? (metadata?.contact_scope as string | undefined),
    suppressLeadCapture: input.suppressLeadCapture ?? Boolean(metadata?.suppress_lead_capture),
    isMergedDuplicate: input.isMergedDuplicate ?? Boolean(metadata?.merged_into),
    totalMessages: input.totalMessages,
    lastCustomerMessageAt: input.lastCustomerMessageAt,
    lastStaffReplyAt: input.lastStaffReplyAt,
    lastMessageAt: input.lastMessageAt,
    isLastReplyStaff: input.isLastReplyStaff,
    responseTargetMinutes: input.departmentSlaMinutes,
    vitalityAi: input.vitalityAi ?? (metadata?.vitality_ai as ConversationVitalityAiSummary | undefined) ?? null,
    nowMs: input.nowMs,
  });

  const slaStatus: ThreadSlaStatus = vitality.isTeamForgot
    ? "breached"
    : vitality.isTeamDelayed
      ? "at_risk"
      : "ok";

  return {
    waitingForReply: vitality.waitingForTeamReply,
    waitingMinutes: vitality.waitingMinutes,
    slaMinutes: vitality.responseTargetMinutes,
    slaStatus,
    isForgottenToday: vitality.isTeamForgot,
    vitality,
  };
}

export interface SlaAlertThreadItem {
  id: string;
  guestName: string;
  phone: string | null;
  department: string;
  waitingMinutes: number;
  elapsedMinutes: number;
  elapsedLabel: string;
  slaMinutes: number;
  slaStatus: ThreadSlaStatus;
  vitalityState: ConversationVitalityState;
  owner: ConversationVitalityOwner;
  badgeLabel: string | null;
  aiReason?: string | null;
  isForgottenToday: boolean;
}

export interface SlaAlertsSummary {
  waitingCount: number;
  atRiskCount: number;
  breachedCount: number;
  forgottenTodayCount: number;
  teamForgotCount: number;
  coolingCount: number;
  noReturnCount: number;
  forgottenLeadsCount: number;
  forgottenThreads: SlaAlertThreadItem[];
  coolingThreads: SlaAlertThreadItem[];
}

export function computeSlaAlertsSummary(
  threads: Array<{
    id: string;
    status?: string | null;
    thread_type?: string | null;
    context_type?: string | null;
    entity_id?: string | null;
    is_group?: boolean | null;
    is_channel?: boolean | null;
    metadata?: Record<string, any> | null;
    customer?: { full_name?: string | null; phone?: string | null } | null;
    department?: string | null;
    waiting_for_reply?: boolean;
    waiting_minutes?: number;
    sla_minutes?: number;
    sla_status?: ThreadSlaStatus;
    is_forgotten_today?: boolean;
    vitality?: ConversationVitalityResult | null;
  }>,
  forgottenLeadsCount = 0,
): SlaAlertsSummary {
  let waitingCount = 0;
  let atRiskCount = 0;
  let breachedCount = 0;
  let forgottenTodayCount = 0;
  let coolingCount = 0;
  let noReturnCount = 0;
  const forgottenThreads: SlaAlertThreadItem[] = [];
  const coolingThreads: SlaAlertThreadItem[] = [];

  for (const t of threads) {
    if (
      isThreadExemptFromVitality({
        status: t.status,
        threadType: t.thread_type,
        contextType: t.context_type,
        entityId: t.entity_id,
        isGroup: t.is_group,
        isChannel: t.is_channel,
        metadata: t.metadata,
      })
    ) {
      continue;
    }

    const v = t.vitality || null;
    const isWaiting = v ? v.waitingForTeamReply : Boolean(t.waiting_for_reply);
    const isTeamForgot = v ? v.isTeamForgot : Boolean(t.is_forgotten_today || t.sla_status === "breached");
    const isTeamDelayed = v ? v.isTeamDelayed && !v.isTeamForgot : t.sla_status === "at_risk";

    if (isWaiting) waitingCount += 1;
    if (isTeamDelayed) atRiskCount += 1;
    if (isTeamForgot) breachedCount += 1;

    if (isTeamForgot || (isWaiting && t.is_forgotten_today)) {
      forgottenTodayCount += 1;
      const mins = Number(v?.elapsedMinutes ?? t.waiting_minutes ?? 0);
      forgottenThreads.push({
        id: t.id,
        guestName: String(t.customer?.full_name || "Cliente"),
        phone: t.customer?.phone || null,
        department: String(t.department || "geral"),
        waitingMinutes: mins,
        elapsedMinutes: mins,
        elapsedLabel: v?.elapsedLabel || formatHumanElapsedDuration(mins),
        slaMinutes: Number(v?.responseTargetMinutes ?? t.sla_minutes ?? 15),
        slaStatus: "breached",
        vitalityState: v?.state || "team_forgot",
        owner: "team",
        badgeLabel: v?.badgeLabel || `Esquecido · ${formatHumanElapsedDuration(mins)}`,
        aiReason: v?.aiDiagnosis?.reason || null,
        isForgottenToday: true,
      });
    } else if (v && (v.isLeadCooling || v.isClientNoReturn)) {
      if (v.isClientNoReturn) noReturnCount += 1;
      else coolingCount += 1;
      coolingThreads.push({
        id: t.id,
        guestName: String(t.customer?.full_name || "Cliente"),
        phone: t.customer?.phone || null,
        department: String(t.department || "geral"),
        waitingMinutes: 0,
        elapsedMinutes: v.elapsedMinutes,
        elapsedLabel: v.elapsedLabel,
        slaMinutes: v.responseTargetMinutes,
        slaStatus: "ok",
        vitalityState: v.state,
        owner: "client",
        badgeLabel: v.badgeLabel,
        aiReason: v.aiDiagnosis?.reason || null,
        isForgottenToday: false,
      });
    }
  }

  forgottenThreads.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
  coolingThreads.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);

  return {
    waitingCount,
    atRiskCount,
    breachedCount,
    forgottenTodayCount,
    teamForgotCount: breachedCount,
    coolingCount,
    noReturnCount,
    forgottenLeadsCount,
    forgottenThreads: forgottenThreads.slice(0, 20),
    coolingThreads: coolingThreads.slice(0, 20),
  };
}
