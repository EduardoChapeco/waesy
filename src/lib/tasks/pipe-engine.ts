/**
 * pipe-engine.ts — Motor Puro de Pipe Estilo Pipefy, Validação de Fases, SLA, Recorrência & Mídia
 * Compartilhado entre BFF (tasks.functions.ts) e UI (src/components/tasks/*).
 * Zero dependências de servidor | Zero cores literais (tokens semânticos).
 */

export type TaskMediaKind = "image" | "pdf" | "document" | "audio" | "video";

export interface TaskAttachmentItem {
  id: string;
  name: string;
  url: string;
  mimeType?: string;
  sizeBytes?: number;
  mediaKind?: TaskMediaKind;
  storageBucket?: string;
  storagePath?: string;
  addedAt?: string;
  uploadedByName?: string | null;
}

export interface TaskLinkItem {
  id: string;
  label: string;
  url: string;
  domain?: string;
  addedAt?: string;
}

export type QuickDocArchetype = "note_sop" | "meeting_minutes" | "briefing" | "contract_receipt_draft";

export interface TaskQuickDocument {
  id: string;
  title: string;
  archetype: QuickDocArchetype;
  html: string;
  updatedAt: string;
  authorName?: string | null;
}

export interface TaskLinkedDocument {
  id: string;
  kind: "contract" | "briefing" | "travel_proposal";
  title: string;
  code?: string | null;
  status?: string | null;
  href: string;
  linkedAt?: string;
}

export interface TaskPhaseRules {
  require_assignee?: boolean;
  require_attachment?: boolean;
  require_checklist_complete?: boolean;
  require_due_date?: boolean;
  require_description?: boolean;
  require_comment?: boolean;
  /** Bloqueia edição apenas aos responsáveis do card na etapa */
  lock_editing_to_assignees?: boolean;
  /** Lista explícita de perfis autorizados a editar quando o card está nesta etapa */
  allowed_editor_profile_ids?: string[];
  /** Cargos autorizados a editar (ex: owner, admin, manager) */
  allowed_editor_roles?: string[];
  /** Marca a etapa como etapa de revisão/aprovação */
  is_review_stage?: boolean;
  /** Aprovadores designados para esta etapa de revisão */
  review_approver_profile_ids?: string[];
  /** Oculta o card automaticamente ao entrar nesta etapa */
  auto_hide_on_enter?: boolean;
  /** Oculta automaticamente após N dias na etapa */
  auto_hide_after_days?: number | null;
  /** Oculta o card para usuários que não são responsáveis nem aprovadores */
  hide_from_non_assignees?: boolean;
}

export type StageAutoAssignMode = "keep" | "replace" | "append";

export interface TaskPhaseAutomations {
  notify_assignees?: boolean;
  notify_whatsapp?: boolean;
  spawn_next_recurrence?: boolean;
  sync_crm_lead_status?: string | null;
  /** Perfis atribuídos automaticamente quando o card entra na etapa */
  auto_assign_profile_ids?: string[];
  /** Como aplicar os novos responsáveis ao entrar na etapa */
  auto_assign_mode?: StageAutoAssignMode;
  /** Se true, ao entrar na etapa o card é marcado como oculto automaticamente */
  auto_hide_on_enter?: boolean;
}

export interface WorkspaceStaffMember {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  role?: string | null;
  phone?: string | null;
}

export interface TaskSlaIndicator {
  code: "done" | "overdue" | "expired" | "sla_breached" | "due_today" | "due_soon" | "on_track";
  label: string;
  toneClass: string;
}

export const TASK_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024; // 20 MB

export const TASK_ALLOWED_MIME_PREFIXES = ["image/", "audio/", "video/"] as const;

export const TASK_ALLOWED_EXACT_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/rtf",
  "application/zip",
]);

export const TASK_ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "avif", "svg",
  "pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "md", "ppt", "pptx", "rtf",
  "mp3", "wav", "ogg", "opus", "m4a", "aac", "webm",
  "mp4", "mov", "mkv", "avi",
]);

export const TASK_FILE_ACCEPT_ATTR =
  "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,audio/*,video/*";

export const QUICK_DOC_TEMPLATES: Record<
  QuickDocArchetype,
  { label: string; defaultTitle: string; initialHtml: string }
> = {
  note_sop: {
    label: "Nota / SOP",
    defaultTitle: "Procedimento Operacional (SOP)",
    initialHtml:
      "<h2>Objetivo</h2><p>Descreva o objetivo desta atividade.</p><h3>Passo a passo</h3><ol><li>Conferir requisitos iniciais</li><li>Executar entrega e anexar comprovante</li></ol>",
  },
  meeting_minutes: {
    label: "Ata de Reunião",
    defaultTitle: "Ata de Alinhamento",
    initialHtml:
      "<h2>Pauta</h2><p>Pontos discutidos com a equipe ou cliente.</p><h3>Decisões e Próximos Passos</h3><ul><li>Responsável e prazo acordado</li></ul>",
  },
  briefing: {
    label: "Briefing",
    defaultTitle: "Briefing Operacional",
    initialHtml:
      "<h2>Resumo da Demanda</h2><p>Contexto do cliente, metas e restrições.</p><h3>Entregáveis Esperados</h3><ul><li>Item principal</li></ul>",
  },
  contract_receipt_draft: {
    label: "Rascunho Contrato / Recibo",
    defaultTitle: "Rascunho Comercial",
    initialHtml:
      "<h2>Condições Comerciais</h2><p>Partes envolvidas, escopo, valores e prazo de validade.</p><p><strong>Observação:</strong> Rascunho interno sujeito à formalização no SignFlow.</p>",
  },
};

export function classifyTaskMediaKind(mimeType?: string | null, fileNameOrUrl?: string | null): TaskMediaKind {
  const cleanMime = String(mimeType || "").toLowerCase().split(";")[0].trim();
  if (cleanMime.startsWith("image/")) return "image";
  if (cleanMime === "application/pdf") return "pdf";
  if (cleanMime.startsWith("audio/")) return "audio";
  if (cleanMime.startsWith("video/")) return "video";

  const cleanRef = String(fileNameOrUrl || "").split("?")[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif|avif|svg)$/.test(cleanRef)) return "image";
  if (/\.pdf$/.test(cleanRef)) return "pdf";
  if (/\.(mp3|wav|ogg|opus|m4a|aac)$/.test(cleanRef)) return "audio";
  if (/\.(mp4|mov|webm|mkv|avi)$/.test(cleanRef)) return "video";
  return "document";
}

export function validateTaskAttachmentFile(file: {
  name: string;
  type?: string | null;
  size: number;
}): { valid: true; mediaKind: TaskMediaKind; normalizedMime: string } | { valid: false; error: string } {
  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: "Arquivo vazio ou inválido." };
  }
  if (size > TASK_ATTACHMENT_MAX_BYTES) {
    return { valid: false, error: "O arquivo excede o limite de 20 MB." };
  }

  const rawMime = String(file.type || "").toLowerCase().split(";")[0].trim();
  const ext = String(file.name || "").split(".").pop()?.toLowerCase().trim() || "";
  const mimeAllowed =
    TASK_ALLOWED_MIME_PREFIXES.some((p) => rawMime.startsWith(p)) ||
    TASK_ALLOWED_EXACT_MIMES.has(rawMime);
  const extAllowed = Boolean(ext && TASK_ALLOWED_EXTENSIONS.has(ext));

  if (!mimeAllowed && !extAllowed) {
    return {
      valid: false,
      error: `Tipo não suportado (${rawMime || ext || "desconhecido"}). Use imagens, PDF, DOCX, XLSX, CSV, áudio ou vídeo.`,
    };
  }

  const normalizedMime = rawMime || (ext === "pdf" ? "application/pdf" : "application/octet-stream");
  const mediaKind = classifyTaskMediaKind(normalizedMime, file.name);
  return { valid: true, mediaKind, normalizedMime };
}

export function validateTaskExternalUrl(rawUrl: string):
  | { valid: true; url: string; domain: string }
  | { valid: false; error: string } {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { valid: false, error: "Informe a URL do recurso." };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "Use apenas links http:// ou https://." };
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return { valid: false, error: "Domínio inválido na URL informada." };
    }
    return {
      valid: true,
      url: parsed.toString(),
      domain: parsed.hostname.replace(/^www\./i, ""),
    };
  } catch {
    return { valid: false, error: "URL inválida. Exemplo: https://exemplo.com.br" };
  }
}

export interface PhaseTransitionCandidate {
  id: string;
  description?: string | null;
  due_date?: string | null;
  assigned_to_profile_id?: string | null;
  assignee_ids?: string[] | null;
  kanban_column_id?: string | null;
  status?: string | null;
  custom_fields?: Record<string, any> | null;
  workspace_task_checklists?: Array<{ is_completed?: boolean }>;
  workspace_task_comments?: Array<{ id?: string; event_type?: string | null }>;
  workspace_task_attachments?: Array<{ id?: string }>;
}

export interface TargetPhaseContract {
  stage_key: string;
  title: string;
  purpose?: string;
  wip_limit?: number | null;
  phase_rules?: TaskPhaseRules | null;
}

export function evaluatePhaseTransition(params: {
  task: PhaseTransitionCandidate;
  targetStage: TargetPhaseContract | null | undefined;
  targetStageCurrentCount?: number;
}): { allowed: boolean; violations: string[] } {
  const { task, targetStage, targetStageCurrentCount = 0 } = params;
  if (!targetStage) return { allowed: true, violations: [] };

  const currentPhaseKey = task.kanban_column_id || task.status || "todo";
  if (currentPhaseKey === targetStage.stage_key) {
    return { allowed: true, violations: [] };
  }

  const violations: string[] = [];

  const wipLimit = Number(targetStage.wip_limit || 0);
  if (wipLimit > 0 && targetStageCurrentCount >= wipLimit) {
    violations.push(
      `Limite WIP atingido na fase "${targetStage.title}" (${targetStageCurrentCount}/${wipLimit} cards).`,
    );
  }

  const rules = targetStage.phase_rules || {};
  const cf = (task.custom_fields || {}) as Record<string, any>;

  const assignees = Array.from(
    new Set(
      [
        ...(Array.isArray(task.assignee_ids) ? task.assignee_ids : []),
        ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
        ...(task.assigned_to_profile_id ? [task.assigned_to_profile_id] : []),
      ].filter(Boolean),
    ),
  );

  if (rules.require_assignee && assignees.length === 0) {
    violations.push(`Defina ao menos um responsável antes de mover para "${targetStage.title}".`);
  }

  const attachmentsCount =
    (Array.isArray(task.workspace_task_attachments) ? task.workspace_task_attachments.length : 0) +
    (Array.isArray(cf.attachments) ? cf.attachments.length : 0);
  if (rules.require_attachment && attachmentsCount === 0) {
    violations.push(`Anexe ao menos uma mídia ou comprovante antes de mover para "${targetStage.title}".`);
  }

  if (rules.require_checklist_complete) {
    const checklist = Array.isArray(task.workspace_task_checklists) ? task.workspace_task_checklists : [];
    if (checklist.length === 0) {
      violations.push(`Adicione e conclua o checklist antes de mover para "${targetStage.title}".`);
    } else if (checklist.some((c) => !c.is_completed)) {
      const done = checklist.filter((c) => c.is_completed).length;
      violations.push(
        `Conclua 100% do checklist (${done}/${checklist.length}) antes de mover para "${targetStage.title}".`,
      );
    }
  }

  if (rules.require_due_date && !task.due_date) {
    violations.push(`Defina a data de entrega antes de mover para "${targetStage.title}".`);
  }

  if (rules.require_description && !String(task.description || "").trim()) {
    violations.push(`Preencha a descrição da tarefa antes de mover para "${targetStage.title}".`);
  }

  if (rules.require_comment) {
    const realComments = (task.workspace_task_comments || []).filter(
      (c) => !c.event_type || c.event_type === "comment",
    );
    if (realComments.length === 0) {
      violations.push(`Registre ao menos um comentário antes de mover para "${targetStage.title}".`);
    }
  }

  return {
    allowed: violations.length === 0,
    violations,
  };
}

export function resolveCanonicalStatusForPhase(
  stageKey: string,
  purpose?: string | null,
): "todo" | "in_progress" | "review" | "done" | "archived" {
  if (purpose === "won") return "done";
  if (purpose === "archived" || purpose === "lost") return "archived";
  if (purpose === "review") return "review";
  if (purpose === "inbox") return "todo";
  if (purpose === "in_progress") return "in_progress";

  if (stageKey === "done" || stageKey === "completed") return "done";
  if (stageKey === "archived") return "archived";
  if (stageKey === "review") return "review";
  if (stageKey === "in_progress") return "in_progress";
  return "todo";
}

export function computeTaskSlaState(
  task: {
    status?: string | null;
    due_date?: string | null;
    expires_at?: string | null;
    phase_entered_at?: string | null;
    updated_at?: string | null;
    custom_fields?: Record<string, any> | null;
  },
  stageSlaMinutes?: number | null,
  nowMs = Date.now(),
): TaskSlaIndicator | null {
  if (task.status === "done") {
    return {
      code: "done",
      label: "Concluída",
      toneClass: "bg-success/10 text-success border-success/30",
    };
  }

  const expiresRaw = task.expires_at || (task.custom_fields as any)?.expires_at || null;
  if (expiresRaw) {
    const expMs = new Date(expiresRaw).getTime();
    if (Number.isFinite(expMs) && expMs < nowMs) {
      return {
        code: "expired",
        label: "Expirada",
        toneClass: "bg-destructive/10 text-destructive border-destructive/30",
      };
    }
  }

  if (stageSlaMinutes && stageSlaMinutes > 0) {
    const enteredRaw =
      task.phase_entered_at ||
      (task.custom_fields as any)?.phase_entered_at ||
      task.updated_at ||
      null;
    if (enteredRaw) {
      const enteredMs = new Date(enteredRaw).getTime();
      if (Number.isFinite(enteredMs) && nowMs - enteredMs > stageSlaMinutes * 60_000) {
        return {
          code: "sla_breached",
          label: "SLA Excedido",
          toneClass: "bg-destructive/10 text-destructive border-destructive/30",
        };
      }
    }
  }

  if (!task.due_date) return null;
  const dueMs = new Date(task.due_date).getTime();
  if (!Number.isFinite(dueMs)) return null;

  const nowDate = new Date(nowMs);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

  if (dueMs < nowMs && dueMs < startOfToday) {
    return {
      code: "overdue",
      label: "Atrasado",
      toneClass: "bg-destructive/10 text-destructive border-destructive/30",
    };
  }
  if (dueMs <= endOfToday) {
    return {
      code: "due_today",
      label: dueMs < nowMs ? "Atrasado" : "Vence Hoje",
      toneClass:
        dueMs < nowMs
          ? "bg-destructive/10 text-destructive border-destructive/30"
          : "bg-warning/10 text-warning-strong border-warning/30",
    };
  }
  const diffDays = Math.ceil((dueMs - endOfToday) / (24 * 60 * 60 * 1000));
  if (diffDays <= 2) {
    return {
      code: "due_soon",
      label: `Em ${diffDays}d`,
      toneClass: "bg-warning/10 text-warning-strong border-warning/30",
    };
  }
  return {
    code: "on_track",
    label: "No Prazo",
    toneClass: "bg-success/10 text-success border-success/30",
  };
}

export function computeNextRecurrenceDate(
  baseIso: string | null | undefined,
  recurrence: "none" | "daily" | "weekly" | "monthly" | "weekdays",
): string | null {
  if (!recurrence || recurrence === "none") return null;
  const base = baseIso ? new Date(baseIso) : new Date();
  const next = new Date(Number.isFinite(base.getTime()) ? base.getTime() : Date.now());

  if (recurrence === "daily") {
    next.setDate(next.getDate() + 1);
  } else if (recurrence === "weekdays") {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() === 0 || next.getDay() === 6);
  } else if (recurrence === "weekly") {
    next.setDate(next.getDate() + 7);
  } else if (recurrence === "monthly") {
    next.setMonth(next.getMonth() + 1);
  }
  return next.toISOString();
}

export function extractMentionedProfileIds(
  text: string,
  staffMembers: WorkspaceStaffMember[],
): string[] {
  if (!text || !staffMembers.length) return [];
  const lower = text.toLowerCase();
  const matched = new Set<string>();
  for (const member of staffMembers) {
    const full = member.full_name.trim().toLowerCase();
    if (!full) continue;
    const first = full.split(/\s+/)[0];
    const handle = full.replace(/\s+/g, "");
    if (
      lower.includes(`@${full}`) ||
      (first.length >= 2 && lower.includes(`@${first}`)) ||
      (handle.length >= 3 && lower.includes(`@${handle}`))
    ) {
      matched.add(member.id);
    }
  }
  return Array.from(matched);
}

const TAG_TOKEN_PALETTE = [
  "bg-primary/10 text-primary border-primary/25",
  "bg-info/10 text-info border-info/25",
  "bg-success/10 text-success border-success/25",
  "bg-warning/10 text-warning-strong border-warning/25",
  "bg-destructive/10 text-destructive border-destructive/25",
  "bg-muted text-foreground border-border",
] as const;

export function resolveTagTokenClasses(tag: string): string {
  const clean = String(tag || "").trim().toLowerCase();
  if (!clean) return TAG_TOKEN_PALETTE[5];
  if (/(urgent|cr[ií]tic|bloq|atras)/i.test(clean)) return TAG_TOKEN_PALETTE[4];
  if (/(financ|pag|pix|fatur|comiss)/i.test(clean)) return TAG_TOKEN_PALETTE[2];
  if (/(p[oó]s-?venda|cliente|vip|suporte)/i.test(clean)) return TAG_TOKEN_PALETTE[0];
  if (/(reuni[aã]o|alerta|revis)/i.test(clean)) return TAG_TOKEN_PALETTE[3];
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return TAG_TOKEN_PALETTE[hash % TAG_TOKEN_PALETTE.length];
}

export function formatFileSizeLabel(bytes?: number | null): string {
  const val = Number(bytes || 0);
  if (!Number.isFinite(val) || val <= 0) return "";
  if (val < 1024) return `${val} B`;
  if (val < 1024 * 1024) return `${(val / 1024).toFixed(0)} KB`;
  return `${(val / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Governança por Etapa: Multi-Responsáveis, Bloqueio de Edição, Revisão e Auto-Ocultação ──

export function collectCardAssigneeIds(card: {
  assigned_to_profile_id?: string | null;
  assigned_to?: string | null;
  assignee_ids?: string[] | null;
  custom_fields?: Record<string, any> | null;
}): string[] {
  const cf = (card.custom_fields || {}) as Record<string, any>;
  return Array.from(
    new Set(
      [
        ...(Array.isArray(card.assignee_ids) ? card.assignee_ids : []),
        ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
        ...(card.assigned_to_profile_id ? [card.assigned_to_profile_id] : []),
        ...(card.assigned_to ? [card.assigned_to] : []),
      ].filter((v): v is string => typeof v === "string" && v.trim().length > 0),
    ),
  );
}

export function resolveStageAutoAssignees(params: {
  currentAssigneeIds: string[];
  automations?: TaskPhaseAutomations | null;
}): string[] {
  const { currentAssigneeIds, automations } = params;
  const targets = Array.isArray(automations?.auto_assign_profile_ids)
    ? automations.auto_assign_profile_ids.filter((v) => typeof v === "string" && v.trim().length > 0)
    : [];
  if (targets.length === 0) return currentAssigneeIds;
  const mode: StageAutoAssignMode = automations?.auto_assign_mode || "append";
  if (mode === "keep") return currentAssigneeIds;
  if (mode === "replace") return Array.from(new Set(targets));
  return Array.from(new Set([...currentAssigneeIds, ...targets]));
}

export function evaluateCardEditPermission(params: {
  card: {
    assigned_to_profile_id?: string | null;
    assigned_to?: string | null;
    assignee_ids?: string[] | null;
    custom_fields?: Record<string, any> | null;
  };
  stage?: {
    title?: string;
    purpose?: string;
    phase_rules?: TaskPhaseRules | null;
  } | null;
  actorId?: string | null;
  actorRole?: string | null;
  isPlatformAdmin?: boolean;
}): { canEdit: boolean; isLocked: boolean; reason: string | null } {
  const { card, stage, actorId, actorRole, isPlatformAdmin = false } = params;
  if (!stage?.phase_rules) return { canEdit: true, isLocked: false, reason: null };

  const rules = stage.phase_rules;
  const hasAssigneeLock = Boolean(rules.lock_editing_to_assignees);
  const explicitEditors = Array.isArray(rules.allowed_editor_profile_ids)
    ? rules.allowed_editor_profile_ids.filter(Boolean)
    : [];
  const allowedRoles = Array.isArray(rules.allowed_editor_roles)
    ? rules.allowed_editor_roles.filter(Boolean).map((r) => r.toLowerCase())
    : [];
  const hasAnyLock = hasAssigneeLock || explicitEditors.length > 0 || allowedRoles.length > 0;

  if (!hasAnyLock) return { canEdit: true, isLocked: false, reason: null };
  if (isPlatformAdmin) return { canEdit: true, isLocked: true, reason: null };

  const normalizedRole = String(actorRole || "").toLowerCase();
  const assignees = collectCardAssigneeIds(card);
  const approvers = Array.isArray(rules.review_approver_profile_ids)
    ? rules.review_approver_profile_ids.filter(Boolean)
    : [];

  const isRoleAllowed =
    allowedRoles.length > 0
      ? allowedRoles.includes(normalizedRole)
      : ["owner", "admin"].includes(normalizedRole) && explicitEditors.length === 0;
  const isExplicitEditor = Boolean(actorId && explicitEditors.includes(actorId));
  const isAssignee = Boolean(actorId && assignees.includes(actorId));
  const isApprover = Boolean(actorId && approvers.includes(actorId));

  if (explicitEditors.length > 0) {
    if (isExplicitEditor || isApprover || isRoleAllowed) {
      return { canEdit: true, isLocked: true, reason: null };
    }
    return {
      canEdit: false,
      isLocked: true,
      reason: `Edição bloqueada na etapa "${stage.title || "atual"}": apenas editores autorizados podem alterar este card.`,
    };
  }

  if (hasAssigneeLock) {
    if (isAssignee || isApprover || (allowedRoles.length > 0 && isRoleAllowed)) {
      return { canEdit: true, isLocked: true, reason: null };
    }
    if (assignees.length === 0 && isRoleAllowed) {
      return { canEdit: true, isLocked: true, reason: null };
    }
    return {
      canEdit: false,
      isLocked: true,
      reason: `Edição bloqueada na etapa "${stage.title || "atual"}": somente os responsáveis pelo card podem editar.`,
    };
  }

  if (allowedRoles.length > 0 && !isRoleAllowed && !isApprover) {
    return {
      canEdit: false,
      isLocked: true,
      reason: `Edição bloqueada na etapa "${stage.title || "atual"}": cargo sem permissão de edição.`,
    };
  }

  return { canEdit: true, isLocked: true, reason: null };
}

export function shouldHideCardInStage(params: {
  card: {
    assigned_to_profile_id?: string | null;
    assigned_to?: string | null;
    assignee_ids?: string[] | null;
    is_auto_hidden?: boolean | null;
    phase_entered_at?: string | null;
    stage_entered_at?: string | null;
    updated_at?: string | null;
    custom_fields?: Record<string, any> | null;
  };
  stage?: {
    phase_rules?: TaskPhaseRules | null;
    automations?: TaskPhaseAutomations | null;
  } | null;
  actorId?: string | null;
  isPlatformAdmin?: boolean;
  nowMs?: number;
}): boolean {
  const { card, stage, actorId, isPlatformAdmin = false, nowMs = Date.now() } = params;
  const cf = (card.custom_fields || {}) as Record<string, any>;
  if (card.is_auto_hidden === true || cf.is_auto_hidden === true) return true;
  if (!stage?.phase_rules && !stage?.automations) return false;

  const rules = stage.phase_rules || {};
  const autos = stage.automations || {};
  if (rules.auto_hide_on_enter || autos.auto_hide_on_enter) return true;

  if (rules.hide_from_non_assignees && !isPlatformAdmin) {
    const assignees = collectCardAssigneeIds(card);
    const approvers = Array.isArray(rules.review_approver_profile_ids)
      ? rules.review_approver_profile_ids.filter(Boolean)
      : [];
    if (assignees.length > 0 && (!actorId || (!assignees.includes(actorId) && !approvers.includes(actorId)))) {
      return true;
    }
  }

  const afterDays = Number(rules.auto_hide_after_days || 0);
  if (afterDays > 0) {
    const enteredRaw =
      card.phase_entered_at ||
      card.stage_entered_at ||
      cf.phase_entered_at ||
      card.updated_at ||
      null;
    if (enteredRaw) {
      const enteredMs = new Date(enteredRaw).getTime();
      if (Number.isFinite(enteredMs) && nowMs - enteredMs >= afterDays * 86_400_000) {
        return true;
      }
    }
  }

  return false;
}

const RESERVED_CUSTOM_FIELD_KEYS = new Set([
  "is_auto_hidden",
  "hidden_at",
  "proposal_status",
  "proposal_sent_at",
  "proposal_detection_source",
  "billing_policy",
  "subscription_status",
  "trial_ends_at",
  "trial_expired_at",
  "grace_ends_at",
  "blocked_due_to_debt",
  "debt_block_type",
  "debt_block_reason",
  "debt_unblocked_at",
  "master_license",
  "all_modules_enabled",
]);

/**
 * Remove chaves reservadas de governança/faturamento/detecção de proposta de payloads
 * `custom_fields` enviados pelo cliente (previne mass assignment / privilege escalation).
 */
export function stripReservedCustomFieldKeys(
  raw: Record<string, any> | null | undefined,
): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(raw)) {
    const lower = key.toLowerCase();
    if (RESERVED_CUSTOM_FIELD_KEYS.has(lower) || lower.startsWith("billing_") || lower.startsWith("debt_")) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}
