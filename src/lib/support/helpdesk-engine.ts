/**
 * helpdesk-engine.ts — Motor Puro do Sistema Especialista de Helpdesk & Métricas de Produtividade
 * Compartilhado entre BFF (support-tickets.functions.ts, tasks.functions.ts) e UI.
 * Zero dependências de servidor | Zero cores literais (tokens semânticos).
 */

export type HelpdeskChannel =
  | "web_portal"
  | "whatsapp"
  | "official_app"
  | "email"
  | "internal";

export type HelpdeskPriority = "low" | "normal" | "high" | "urgent";

export type HelpdeskStatus =
  | "open"
  | "in_progress"
  | "waiting_customer"
  | "resolved"
  | "closed";

export type HelpdeskCategory =
  | "flight_change"
  | "baggage"
  | "refund"
  | "reschedule"
  | "defect_exchange"
  | "finance"
  | "system_bug"
  | "integration"
  | "tourism"
  | "account"
  | "other";

export interface HelpdeskCategoryOption {
  value: HelpdeskCategory;
  label: string;
  niches: string[];
}

export const HELPDESK_CATEGORY_OPTIONS: HelpdeskCategoryOption[] = [
  { value: "flight_change", label: "Alteração de Voo", niches: ["tourism", "all"] },
  { value: "baggage", label: "Bagagem & Assentos", niches: ["tourism", "all"] },
  { value: "refund", label: "Reembolso & Estorno", niches: ["tourism", "commerce", "services", "all"] },
  { value: "reschedule", label: "Reagendamento", niches: ["tourism", "services", "health", "all"] },
  { value: "defect_exchange", label: "Defeito / Troca (RMA)", niches: ["commerce", "all"] },
  { value: "finance", label: "Financeiro & Pagamentos", niches: ["all"] },
  { value: "tourism", label: "Viagem & Hospedagem", niches: ["tourism", "all"] },
  { value: "system_bug", label: "Erro / Incidente Técnico", niches: ["all"] },
  { value: "integration", label: "Integrações & Domínio", niches: ["all"] },
  { value: "account", label: "Conta & Acessos", niches: ["all"] },
  { value: "other", label: "Dúvida Geral", niches: ["all"] },
];

export const HELPDESK_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  HELPDESK_CATEGORY_OPTIONS.map((o) => [o.value, o.label]),
);

export const HELPDESK_CHANNEL_LABELS: Record<HelpdeskChannel, string> = {
  whatsapp: "WhatsApp",
  official_app: "App Oficial",
  web_portal: "Web / Portal",
  email: "E-mail",
  internal: "Interno",
};

export const HELPDESK_STATUS_META: Record<
  HelpdeskStatus,
  { label: string; toneClass: string }
> = {
  open: {
    label: "Aberto",
    toneClass: "bg-warning/10 text-warning-strong border-warning/30",
  },
  in_progress: {
    label: "Em Atendimento",
    toneClass: "bg-info/10 text-info border-info/30",
  },
  waiting_customer: {
    label: "Aguardando Cliente",
    toneClass: "bg-muted text-muted-foreground border-border",
  },
  resolved: {
    label: "Resolvido",
    toneClass: "bg-success/10 text-success border-success/30",
  },
  closed: {
    label: "Encerrado",
    toneClass: "bg-muted text-muted-foreground border-border",
  },
};

export const HELPDESK_PRIORITY_SLA_MINUTES: Record<
  HelpdeskPriority,
  { firstResponseMinutes: number; resolutionMinutes: number; label: string; toneClass: string }
> = {
  urgent: {
    firstResponseMinutes: 15,
    resolutionMinutes: 120,
    label: "Urgente",
    toneClass: "bg-destructive/15 text-destructive border-destructive/30",
  },
  high: {
    firstResponseMinutes: 60,
    resolutionMinutes: 240,
    label: "Alta",
    toneClass: "bg-warning/15 text-warning-strong border-warning/30",
  },
  normal: {
    firstResponseMinutes: 240,
    resolutionMinutes: 1440,
    label: "Normal",
    toneClass: "bg-info/15 text-info border-info/30",
  },
  low: {
    firstResponseMinutes: 480,
    resolutionMinutes: 2880,
    label: "Baixa",
    toneClass: "bg-muted text-muted-foreground border-border",
  },
};

export function getCategoriesForNiche(niche?: string | null): HelpdeskCategoryOption[] {
  const clean = String(niche || "").toLowerCase();
  if (!clean) return HELPDESK_CATEGORY_OPTIONS;
  const isTourism = /turis|viag|hotel|agenc/.test(clean);
  const isCommerce = /varej|loja|moda|eletro|comer|food|restaur/.test(clean);
  const isServices = /serv|saud|clin|educ|imob|jurid/.test(clean);

  const prioritized = HELPDESK_CATEGORY_OPTIONS.filter((opt) => {
    if (isTourism && opt.niches.includes("tourism")) return true;
    if (isCommerce && opt.niches.includes("commerce")) return true;
    if (isServices && opt.niches.includes("services")) return true;
    return false;
  });
  const rest = HELPDESK_CATEGORY_OPTIONS.filter((opt) => !prioritized.includes(opt));
  return [...prioritized, ...rest];
}

export function formatTicketProtocol(
  ticketNumber: number | string | null | undefined,
  createdAt?: string | null,
): string {
  const year = createdAt
    ? new Date(createdAt).getFullYear()
    : new Date().getFullYear();
  const safeYear = Number.isFinite(year) && year >= 2020 ? year : new Date().getFullYear();
  const numeric = typeof ticketNumber === "number"
    ? ticketNumber
    : Number.parseInt(String(ticketNumber || "").replace(/\D/g, ""), 10);
  if (Number.isFinite(numeric) && numeric > 0) {
    return `#TK-${safeYear}-${String(numeric).padStart(4, "0")}`;
  }
  const fallback = String(ticketNumber || "0001")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(-4)
    .padStart(4, "0");
  return `#TK-${safeYear}-${fallback}`;
}

export interface DualSlaAssessment {
  isPaused: boolean;
  pauseReason: "waiting_customer" | "manual" | null;
  pausedTotalMinutes: number;
  firstResponse: {
    status: "met" | "paused" | "breached" | "warning" | "ok" | "none";
    remainingMinutes: number | null;
    label: string;
    toneClass: string;
  };
  resolution: {
    status: "met" | "paused" | "breached" | "warning" | "ok" | "none";
    remainingMinutes: number | null;
    label: string;
    toneClass: string;
  };
  isCritical: boolean;
}

export function formatRemainingMinutesLabel(minutes: number): string {
  const abs = Math.abs(minutes);
  if (abs < 60) return `${abs}min`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${d}d ${remH}h` : `${d}d`;
}

export function computeDualSlaState(
  ticket: {
    status?: string | null;
    priority?: string | null;
    created_at?: string | null;
    sla_due_at?: string | null;
    first_response_sla_due_at?: string | null;
    first_responded_at?: string | null;
    sla_paused_at?: string | null;
    sla_paused_total_seconds?: number | null;
    resolved_at?: string | null;
  },
  nowMs: number = Date.now(),
): DualSlaAssessment {
  const status = String(ticket.status || "open");
  const isClosed = status === "resolved" || status === "closed";
  const isWaitingCustomer = status === "waiting_customer";
  const isPaused = !isClosed && (Boolean(ticket.sla_paused_at) || isWaitingCustomer);
  const pauseReason: "waiting_customer" | "manual" | null = !isPaused
    ? null
    : isWaitingCustomer
      ? "waiting_customer"
      : "manual";

  const basePausedSec = Math.max(0, Number(ticket.sla_paused_total_seconds || 0));
  const activePauseSec =
    Boolean(ticket.sla_paused_at) && !isClosed
      ? Math.max(0, Math.floor((nowMs - new Date(ticket.sla_paused_at!).getTime()) / 1000))
      : 0;
  const pausedTotalMinutes = Math.round((basePausedSec + activePauseSec) / 60);

  const effectiveNow =
    Boolean(ticket.sla_paused_at) && !isClosed
      ? new Date(ticket.sla_paused_at!).getTime()
      : nowMs;

  const priorityKey = (ticket.priority || "normal") as HelpdeskPriority;
  const slaDefaults = HELPDESK_PRIORITY_SLA_MINUTES[priorityKey] || HELPDESK_PRIORITY_SLA_MINUTES.normal;
  const createdMs = ticket.created_at ? new Date(ticket.created_at).getTime() : NaN;

  // 1. SLA de Primeira Resposta
  const firstRespDueIso =
    ticket.first_response_sla_due_at ||
    (Number.isFinite(createdMs)
      ? new Date(createdMs + slaDefaults.firstResponseMinutes * 60_000).toISOString()
      : null);

  let firstResponse: DualSlaAssessment["firstResponse"];
  if (ticket.first_responded_at || isClosed) {
    firstResponse = {
      status: "met",
      remainingMinutes: 0,
      label: "1ª Resp. OK",
      toneClass: "bg-success/10 text-success border-success/30",
    };
  } else if (!firstRespDueIso) {
    firstResponse = {
      status: "none",
      remainingMinutes: null,
      label: "Sem SLA",
      toneClass: "bg-muted text-muted-foreground border-border",
    };
  } else if (isPaused) {
    const rem = Math.floor((new Date(firstRespDueIso).getTime() - effectiveNow) / 60_000);
    firstResponse = {
      status: "paused",
      remainingMinutes: rem,
      label: "1ª Resp. Pausada",
      toneClass: "bg-muted text-muted-foreground border-border",
    };
  } else {
    const rem = Math.floor((new Date(firstRespDueIso).getTime() - effectiveNow) / 60_000);
    if (rem < 0) {
      firstResponse = {
        status: "breached",
        remainingMinutes: rem,
        label: `1ª Resp. -${formatRemainingMinutesLabel(rem)}`,
        toneClass: "bg-destructive/10 text-destructive border-destructive/30",
      };
    } else if (rem <= Math.max(15, Math.round(slaDefaults.firstResponseMinutes * 0.25))) {
      firstResponse = {
        status: "warning",
        remainingMinutes: rem,
        label: `1ª Resp. ${formatRemainingMinutesLabel(rem)}`,
        toneClass: "bg-warning/10 text-warning-strong border-warning/30",
      };
    } else {
      firstResponse = {
        status: "ok",
        remainingMinutes: rem,
        label: `1ª Resp. ${formatRemainingMinutesLabel(rem)}`,
        toneClass: "bg-success/10 text-success border-success/30",
      };
    }
  }

  // 2. SLA de Resolução
  const resolutionDueIso =
    ticket.sla_due_at ||
    (Number.isFinite(createdMs)
      ? new Date(createdMs + slaDefaults.resolutionMinutes * 60_000).toISOString()
      : null);

  let resolution: DualSlaAssessment["resolution"];
  if (isClosed) {
    resolution = {
      status: "met",
      remainingMinutes: 0,
      label: "Resolvido",
      toneClass: "bg-success/10 text-success border-success/30",
    };
  } else if (!resolutionDueIso) {
    resolution = {
      status: "none",
      remainingMinutes: null,
      label: "Sem SLA",
      toneClass: "bg-muted text-muted-foreground border-border",
    };
  } else if (isPaused) {
    const rem = Math.floor((new Date(resolutionDueIso).getTime() - effectiveNow) / 60_000);
    resolution = {
      status: "paused",
      remainingMinutes: rem,
      label: isWaitingCustomer ? "SLA Pausado (Cliente)" : "SLA Pausado",
      toneClass: "bg-muted text-muted-foreground border-border",
    };
  } else {
    const rem = Math.floor((new Date(resolutionDueIso).getTime() - effectiveNow) / 60_000);
    if (rem < 0) {
      resolution = {
        status: "breached",
        remainingMinutes: rem,
        label: `Estourado -${formatRemainingMinutesLabel(rem)}`,
        toneClass: "bg-destructive/10 text-destructive border-destructive/30",
      };
    } else if (rem <= 60) {
      resolution = {
        status: "warning",
        remainingMinutes: rem,
        label: `Vence em ${formatRemainingMinutesLabel(rem)}`,
        toneClass: "bg-warning/10 text-warning-strong border-warning/30",
      };
    } else {
      resolution = {
        status: "ok",
        remainingMinutes: rem,
        label: `No Prazo (${formatRemainingMinutesLabel(rem)})`,
        toneClass: "bg-success/10 text-success border-success/30",
      };
    }
  }

  const isCritical =
    !isClosed &&
    !isPaused &&
    (firstResponse.status === "breached" ||
      firstResponse.status === "warning" ||
      resolution.status === "breached" ||
      resolution.status === "warning");

  return {
    isPaused,
    pauseReason,
    pausedTotalMinutes,
    firstResponse,
    resolution,
    isCritical,
  };
}

/**
 * Guardião único anti-vazamento de notas internas no portal público/cliente.
 * Qualquer flag interna, sussurro ou prefixo [NOTA INTERNA] é descartado.
 */
export function isInternalSupportMessage(msg: {
  is_internal?: boolean | null;
  isInternal?: boolean | null;
  is_internal_note?: boolean | null;
  message?: string | null;
  content?: string | null;
  payload?: Record<string, any> | null;
}): boolean {
  if (msg.is_internal === true) return true;
  if (msg.isInternal === true) return true;
  if (msg.is_internal_note === true) return true;
  if (msg.payload?.is_internal === true || msg.payload?.is_whisper === true) return true;
  const text = String(msg.message ?? msg.content ?? "").trim();
  if (/^\[(?:NOTA INTERNA|TRANSFERÊNCIA DE ATENDIMENTO|ALERTA DE ESCALAÇÃO DE SLA)\]/i.test(text)) {
    return true;
  }
  return false;
}

export function filterPublicSupportMessages<
  T extends {
    is_internal?: boolean | null;
    isInternal?: boolean | null;
    is_internal_note?: boolean | null;
    message?: string | null;
    content?: string | null;
    payload?: Record<string, any> | null;
  },
>(messages: T[]): T[] {
  return (messages || []).filter((m) => !isInternalSupportMessage(m));
}

export interface SupportMacroItem {
  id: string;
  title: string;
  shortcut?: string | null;
  category: string;
  body: string;
}

export const HELPDESK_DEFAULT_MACROS: SupportMacroItem[] = [
  {
    id: "macro-recebido",
    title: "Recebimento & Protocolo",
    shortcut: "/recebido",
    category: "all",
    body: "Olá {{cliente}}, recebemos sua solicitação sob o protocolo {{protocolo}}. Nossa equipe da {{empresa}} já está analisando e retornará em breve.",
  },
  {
    id: "macro-aguardando-docs",
    title: "Solicitar Comprovante / Dados",
    shortcut: "/dados",
    category: "all",
    body: "Olá {{cliente}} (protocolo {{protocolo}}), para avançarmos com seu atendimento, por favor envie por aqui o comprovante ou documento referente à sua solicitação.",
  },
  {
    id: "macro-voo-remarcacao",
    title: "Verificação de Remarcação Aérea",
    shortcut: "/voo",
    category: "flight_change",
    body: "Olá {{cliente}}, sobre o protocolo {{protocolo}}: já consultamos as regras tarifárias da companhia aérea e estamos preparando as opções de remarcação para sua aprovação.",
  },
  {
    id: "macro-reembolso",
    title: "Andamento de Reembolso",
    shortcut: "/reembolso",
    category: "refund",
    body: "Olá {{cliente}}, seu pedido de reembolso ({{protocolo}}) foi encaminhado ao financeiro da {{empresa}}. Assim que o comprovante for emitido, anexaremos nesta conversa.",
  },
  {
    id: "macro-resolvido-csat",
    title: "Encerramento & Pesquisa CSAT",
    shortcut: "/encerrar",
    category: "all",
    body: "Olá {{cliente}}, concluímos seu atendimento do protocolo {{protocolo}}. Se puder, avalie nossa equipe na pesquisa de satisfação logo abaixo. Seguimos à disposição!",
  },
];

export function interpolateSupportMacro(
  template: string,
  vars: {
    cliente?: string | null;
    protocolo?: string | null;
    empresa?: string | null;
    atendente?: string | null;
    categoria?: string | null;
  },
): string {
  const map: Record<string, string> = {
    cliente: vars.cliente?.trim() || "Cliente",
    protocolo: vars.protocolo?.trim() || "#TK",
    empresa: vars.empresa?.trim() || "nossa equipe",
    atendente: vars.atendente?.trim() || "Atendimento",
    categoria: vars.categoria?.trim() || "Suporte",
  };
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const k = key.toLowerCase();
    return map[k] ?? `{{${key}}}`;
  });
}

/**
 * Motor determinístico de sugestão de resposta a partir da Base de Conhecimento da loja.
 * Recupera os parágrafos mais relevantes sem depender de API externa (zero crash).
 */
export function buildDeterministicKbReplySuggestion(params: {
  subject: string;
  lastCustomerMessage?: string | null;
  customerName?: string | null;
  protocolCode: string;
  storeName?: string | null;
  knowledgeBase?: string | null;
}): { suggestedReply: string; matchedSnippets: string[]; source: "knowledge_base" | "template" } {
  const client = params.customerName?.trim() || "Cliente";
  const store = params.storeName?.trim() || "nossa equipe";
  const kb = String(params.knowledgeBase || "").trim();

  if (!kb) {
    return {
      suggestedReply: `Olá ${client}, recebemos seu contato referente a "${params.subject}" (protocolo ${params.protocolCode}). Já estamos verificando os detalhes junto à equipe da ${store} e retornaremos com a solução o quanto antes.`,
      matchedSnippets: [],
      source: "template",
    };
  }

  const queryTerms = `${params.subject} ${params.lastCustomerMessage || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const chunks = kb
    .split(/\n{2,}|(?=\n#{1,3}\s)|(?=\n[-*]\s)/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 20);

  const scored = chunks
    .map((chunk) => {
      const norm = chunk
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      let score = 0;
      for (const term of queryTerms) {
        if (norm.includes(term)) score += 1;
      }
      return { chunk, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  if (scored.length === 0) {
    const excerpt = chunks[0]?.slice(0, 260) || kb.slice(0, 260);
    return {
      suggestedReply: `Olá ${client}, sobre o protocolo ${params.protocolCode} ("${params.subject}"):\n\nConforme nossa política de atendimento na ${store}: ${excerpt}\n\nSe precisar de algum ajuste específico, pode responder por aqui que continuamos te ajudando.`,
      matchedSnippets: [excerpt],
      source: "knowledge_base",
    };
  }

  const matchedSnippets = scored.map((s) => s.chunk.slice(0, 280));
  return {
    suggestedReply: `Olá ${client}, referente ao protocolo ${params.protocolCode} ("${params.subject}"):\n\n${matchedSnippets.join("\n\n")}\n\nQualquer dúvida adicional, estou à disposição pela equipe ${store}.`,
    matchedSnippets,
    source: "knowledge_base",
  };
}

// ---------------------------------------------------------------------------
// Métricas de Tarefas: Lead Time Médio, Atrasos & Produtividade por Membro
// ---------------------------------------------------------------------------

export interface TaskMemberProductivity {
  memberId: string;
  memberName: string;
  completedCount: number;
  openCount: number;
  overdueCount: number;
  avgLeadTimeHours: number | null;
}

export interface TasksAnalyticsMetrics {
  avgLeadTimeHours: number | null;
  avgLeadTimeLabel: string;
  onTimeRatePct: number;
  overdueCount: number;
  completedTotal: number;
  byMember: TaskMemberProductivity[];
}

export function computeTasksAnalyticsMetrics(
  tasks: Array<{
    id: string;
    status: string;
    created_at: string;
    completed_at?: string | null;
    due_date?: string | null;
    assigned_to_profile_id?: string | null;
    assigned_to_name?: string | null;
    assignee_ids?: string[];
    assignees?: Array<{ id: string; full_name: string }>;
  }>,
  staff: Array<{ id: string; full_name: string }> = [],
  nowMs: number = Date.now(),
): TasksAnalyticsMetrics {
  const staffNameById = new Map<string, string>();
  for (const s of staff) staffNameById.set(s.id, s.full_name);

  let leadTimeSumMs = 0;
  let leadTimeCount = 0;
  let overdueCount = 0;
  let evaluatedDueCount = 0;
  let onTimeCount = 0;
  let completedTotal = 0;

  const memberAcc = new Map<
    string,
    {
      memberId: string;
      memberName: string;
      completedCount: number;
      openCount: number;
      overdueCount: number;
      leadSumMs: number;
      leadCount: number;
    }
  >();

  const ensureMember = (id: string, name: string) => {
    let entry = memberAcc.get(id);
    if (!entry) {
      entry = {
        memberId: id,
        memberName: name,
        completedCount: 0,
        openCount: 0,
        overdueCount: 0,
        leadSumMs: 0,
        leadCount: 0,
      };
      memberAcc.set(id, entry);
    }
    return entry;
  };

  for (const t of tasks) {
    if (t.status === "archived") continue;
    const isDone = t.status === "done";
    if (isDone) completedTotal += 1;

    const createdMs = new Date(t.created_at).getTime();
    const completedMs = t.completed_at ? new Date(t.completed_at).getTime() : NaN;
    const dueMs = t.due_date ? new Date(t.due_date).getTime() : NaN;

    let taskLeadMs: number | null = null;
    if (isDone && Number.isFinite(createdMs) && Number.isFinite(completedMs) && completedMs >= createdMs) {
      taskLeadMs = completedMs - createdMs;
      leadTimeSumMs += taskLeadMs;
      leadTimeCount += 1;
    }

    const isTaskOverdue = !isDone && Number.isFinite(dueMs) && dueMs < nowMs;
    if (isTaskOverdue) overdueCount += 1;

    if (Number.isFinite(dueMs)) {
      evaluatedDueCount += 1;
      if (isDone) {
        if (!Number.isFinite(completedMs) || completedMs <= dueMs) onTimeCount += 1;
      } else if (dueMs >= nowMs) {
        onTimeCount += 1;
      }
    }

    const assignedPairs: Array<{ id: string; name: string }> = [];
    if (Array.isArray(t.assignees) && t.assignees.length > 0) {
      for (const a of t.assignees) assignedPairs.push({ id: a.id, name: a.full_name });
    } else if (Array.isArray(t.assignee_ids) && t.assignee_ids.length > 0) {
      for (const id of t.assignee_ids) {
        assignedPairs.push({ id, name: staffNameById.get(id) || "Colaborador" });
      }
    } else if (t.assigned_to_profile_id) {
      assignedPairs.push({
        id: t.assigned_to_profile_id,
        name: t.assigned_to_name || staffNameById.get(t.assigned_to_profile_id) || "Colaborador",
      });
    } else {
      assignedPairs.push({ id: "__unassigned__", name: "Sem responsável" });
    }

    for (const pair of assignedPairs) {
      const m = ensureMember(pair.id, pair.name);
      if (isDone) {
        m.completedCount += 1;
        if (taskLeadMs !== null) {
          m.leadSumMs += taskLeadMs;
          m.leadCount += 1;
        }
      } else {
        m.openCount += 1;
      }
      if (isTaskOverdue) m.overdueCount += 1;
    }
  }

  const avgLeadTimeHours =
    leadTimeCount > 0 ? Math.round((leadTimeSumMs / leadTimeCount / 3_600_000) * 10) / 10 : null;
  const avgLeadTimeLabel =
    avgLeadTimeHours === null
      ? "—"
      : avgLeadTimeHours < 1
        ? `${Math.max(1, Math.round(avgLeadTimeHours * 60))} min`
        : avgLeadTimeHours < 24
          ? `${avgLeadTimeHours}h`
          : `${Math.round((avgLeadTimeHours / 24) * 10) / 10}d`;

  const onTimeRatePct =
    evaluatedDueCount > 0 ? Math.round((onTimeCount / evaluatedDueCount) * 100) : 100;

  const byMember: TaskMemberProductivity[] = Array.from(memberAcc.values())
    .map((m) => ({
      memberId: m.memberId,
      memberName: m.memberName,
      completedCount: m.completedCount,
      openCount: m.openCount,
      overdueCount: m.overdueCount,
      avgLeadTimeHours:
        m.leadCount > 0 ? Math.round((m.leadSumMs / m.leadCount / 3_600_000) * 10) / 10 : null,
    }))
    .sort((a, b) => b.completedCount - a.completedCount || a.openCount - b.openCount);

  return {
    avgLeadTimeHours,
    avgLeadTimeLabel,
    onTimeRatePct,
    overdueCount,
    completedTotal,
    byMember,
  };
}
