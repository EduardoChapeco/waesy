import React from "react";
import {
  Check,
  Star,
  Calendar,
  CheckSquare,
  MessageSquare,
  Paperclip,
  Link2,
  FileText,
  ShieldAlert,
  MapPin,
  Eye,
  Mail,
  ClipboardList,
  FolderKanban,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  CustomerIdentityTagPill,
  buildEntityTraceHash,
  SAC_FUNCTION_ROLES,
} from "@/lib/entity-trace-hash";
import { computeTaskSlaState, resolveTagTokenClasses } from "@/lib/tasks/pipe-engine";
import { KanbanCardIconBadge } from "./task-card-cover-picker";
import {
  CARD_COLOR_PRESETS,
  normalizeTaskLocation,
  resolveCardCoverPresentation,
  type WorkspaceTaskLabel,
} from "@/lib/tasks/card-appearance";
import {
  CONTEXT_TYPE_LABELS,
  type WorkspaceProject,
  type WorkspaceTask,
  type TaskPriority,
} from "./task-types";

interface TaskItemCardProps {
  task: WorkspaceTask;
  stageSlaMinutes?: number | null;
  isStageLocked?: boolean;
  isReviewStage?: boolean;
  labelsCatalog?: WorkspaceTaskLabel[];
  projectsCatalog?: WorkspaceProject[];
  showProjectBadge?: boolean;
  draggableCard?: boolean;
  onToggleStatus: (task: WorkspaceTask) => void;
  onToggleMyDay: (task: WorkspaceTask) => void;
  onClick: (task: WorkspaceTask) => void;
  className?: string;
}

const PRIORITY_CONFIG: Record<TaskPriority, { label: string; className: string }> = {
  urgent: { label: "Urgente", className: "bg-destructive/15 text-destructive" },
  high: { label: "Alta", className: "bg-warning/15 text-warning-strong" },
  medium: { label: "Média", className: "bg-info/15 text-info" },
  low: { label: "Baixa", className: "bg-muted text-muted-foreground" },
};

export function TaskItemCard({
  task,
  stageSlaMinutes,
  isStageLocked = false,
  isReviewStage = false,
  labelsCatalog = [],
  projectsCatalog = [],
  showProjectBadge = false,
  draggableCard = false,
  onToggleStatus,
  onToggleMyDay,
  onClick,
  className,
}: TaskItemCardProps) {
  const isDone = task.status === "done";
  const priorityInfo = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
  const cf = (task.custom_fields || {}) as Record<string, any>;

  const cp = React.useMemo(
    () => resolveCardCoverPresentation(task.card_cover || cf.card_cover),
    [task.card_cover, cf.card_cover],
  );
  const {
    cover: resolvedCover,
    preset: coverPreset,
    animClass: coverAnimClass,
    barStyle: coverBarStyle,
    fullStyle: coverFullStyle,
    stripeStyle: coverStripeStyle,
    hasCustomBar,
    isFullColor: isFullColorCover,
    isStripe: isStripeCover,
  } = cp;

  const resolvedLocation = React.useMemo(
    () => normalizeTaskLocation(task.location || cf.location),
    [task.location, cf.location],
  );

  const resolvedLabels = React.useMemo(() => {
    const ids = Array.isArray(task.label_ids) && task.label_ids.length > 0
      ? task.label_ids
      : Array.isArray(cf.label_ids)
        ? cf.label_ids
        : [];
    if (ids.length === 0 || labelsCatalog.length === 0) return [];
    const byId = new Map(labelsCatalog.map((l) => [l.id, l]));
    return ids.map((id) => byId.get(id)).filter((x): x is WorkspaceTaskLabel => Boolean(x));
  }, [task.label_ids, cf.label_ids, labelsCatalog]);

  const resolvedProject = React.useMemo(() => {
    if (!showProjectBadge) return null;
    const pid = task.project_id || cf.project_id;
    if (!pid) return null;
    return projectsCatalog.find((p) => p.id === pid) || null;
  }, [showProjectBadge, task.project_id, cf.project_id, projectsCatalog]);

  const watchersCount = Array.isArray(task.watcher_ids)
    ? task.watcher_ids.length
    : Array.isArray(cf.watcher_ids)
      ? cf.watcher_ids.length
      : 0;
  const sourceChannel = task.source_channel || cf.source_channel || "manual";

  const checklists = task.workspace_task_checklists || [];
  const completedChecklists = checklists.filter((c) => c.is_completed).length;
  const checklistPct = checklists.length > 0 ? Math.round((completedChecklists / checklists.length) * 100) : 0;

  const commentsCount = (task.workspace_task_comments || []).filter(
    (c) => !c.event_type || c.event_type === "comment",
  ).length;
  const attachmentsCount =
    (task.workspace_task_attachments?.length || 0) || (Array.isArray(cf.attachments) ? cf.attachments.length : 0);
  const linksCount = Array.isArray(cf.links) ? cf.links.length : 0;
  const docsCount =
    (Array.isArray(cf.linked_documents) ? cf.linked_documents.length : 0) +
    (Array.isArray(cf.quick_documents) ? cf.quick_documents.length : 0);

  const formattedDueDate = React.useMemo(() => {
    if (!task.due_date) return null;
    const date = new Date(task.due_date);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  }, [task.due_date]);

  const rawExpires = task.expires_at || (typeof cf.expires_at === "string" ? cf.expires_at : null);
  const formattedExpiryDate = React.useMemo(() => {
    if (!rawExpires) return null;
    const date = new Date(rawExpires);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  }, [rawExpires]);

  const slaState = React.useMemo(
    () => computeTaskSlaState(task, stageSlaMinutes),
    [task, stageSlaMinutes],
  );

  const isOverdue = Boolean(
    slaState && (slaState.code === "overdue" || slaState.code === "expired" || slaState.code === "sla_breached"),
  );

  const assignees = React.useMemo(() => {
    if (Array.isArray(task.assignees) && task.assignees.length > 0) return task.assignees;
    if (task.assigned_to_name) {
      return [
        {
          id: task.assigned_to_profile_id || "primary",
          full_name: task.assigned_to_name,
          avatar_url: (cf.assigned_to_avatar_url as string | null) || null,
        },
      ];
    }
    return [];
  }, [task.assignees, task.assigned_to_name, task.assigned_to_profile_id, cf.assigned_to_avatar_url]);

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={draggableCard}
      onDragStart={(e) => {
        if (!draggableCard) return;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/waesy-kanban-id", task.id);
        e.dataTransfer.setData("text/plain", task.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick(task);
        }
      }}
      onClick={() => onClick(task)}
      style={
        isFullColorCover && coverFullStyle
          ? (coverFullStyle as React.CSSProperties)
          : isStripeCover && coverStripeStyle
            ? (coverStripeStyle as React.CSSProperties)
            : undefined
      }
      className={cn(
        "group relative flex flex-col rounded-2xl border transition-colors motion-reduce:transition-none cursor-pointer select-none overflow-hidden min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isStripeCover && "border-l-4",
        isStripeCover && (coverStripeStyle ? "waesy-dyn-stripe-left" : coverPreset?.fullBorderClass),
        isFullColorCover
          ? coverFullStyle
            ? "waesy-dyn-bg border-border/70"
            : coverPreset
              ? cn(coverPreset.fullCardClass, coverPreset.fullBorderClass)
              : "bg-card border-border/60"
          : "bg-card border-border/60 hover:border-border",
        isFullColorCover && resolvedCover?.kind !== "image" && coverAnimClass,
        task.active_editor && "border-success/50 ring-1 ring-success/30",
        draggableCard && "active:cursor-grabbing",
        isDone && "opacity-60",
        className
      )}
    >
      {/* Capa de Imagem (altura e foco configuráveis => CLS = 0) */}
      {resolvedCover && resolvedCover.kind === "image" && resolvedCover.imageUrl && (
        <div
          className={cn(
            "relative w-full bg-muted overflow-hidden border-b border-border/40",
            cp.heightClass,
          )}
        >
          <img
            src={resolvedCover.imageUrl}
            alt={task.title}
            loading="lazy"
            className={cn(
              "w-full h-full object-cover",
              cp.objectPositionClass,
            )}
          />
          {(hasCustomBar || (resolvedCover.colorToken && resolvedCover.colorToken !== "none" && coverPreset)) && (
            <div
              style={coverBarStyle as React.CSSProperties | undefined}
              className={cn(
                "absolute inset-x-0 bottom-0 h-1.5",
                hasCustomBar ? "waesy-dyn-bg" : coverPreset?.headerBarClass,
                coverAnimClass,
              )}
            />
          )}
          {(resolvedCover.iconToken || resolvedCover.iconImageUrl) && (
            <div className="absolute left-2.5 bottom-2.5">
              <KanbanCardIconBadge
                iconToken={resolvedCover.iconToken}
                iconImageUrl={resolvedCover.iconImageUrl}
                label={resolvedCover.iconLabel}
              />
            </div>
          )}
        </div>
      )}

      {/* Faixa de Capa de Cor no Topo (Header Strip) */}
      {resolvedCover &&
        resolvedCover.mode === "header" &&
        resolvedCover.kind === "color" &&
        (hasCustomBar || (resolvedCover.colorToken !== "none" && coverPreset)) && (
          <div
            style={coverBarStyle as React.CSSProperties | undefined}
            className={cn(
              "h-2 w-full",
              hasCustomBar ? "waesy-dyn-bg" : coverPreset?.headerBarClass,
              coverAnimClass,
            )}
          />
        )}

      {/* Presença em Tempo Real (absorvida do TaskCard widget) */}
      {task.active_editor && (
        <div className="px-4 pt-2 flex items-center gap-1 text-2xs font-mono font-semibold text-success">
          <span className="size-2 rounded-full bg-success shrink-0" />
          <span className="truncate">{task.active_editor.name.split(" ")[0]} editando agora</span>
        </div>
      )}

      <div className="flex items-start justify-between gap-2 p-4">
      {/* Lado Esquerdo: Checkbox Tátil & Conteúdo */}
      <div className="flex items-start gap-2 min-w-0 flex-1">
        {/* Botão de Conclusão com Touch Target 44px */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleStatus(task);
          }}
          title={isDone ? "Marcar como pendente" : "Marcar como concluída"}
          aria-label={isDone ? "Marcar como pendente" : "Marcar como concluída"}
          className="size-11 min-h-11 min-w-11 -ml-2 -mt-2 rounded-lg flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "size-5 rounded-md border flex items-center justify-center transition-colors motion-reduce:transition-none",
              isDone
                ? "bg-primary border-primary text-primary-foreground"
                : "border-border/80 bg-background hover:border-foreground text-transparent hover:text-muted-foreground"
            )}
          >
            <Check className="size-3 stroke-2" />
          </span>
        </button>

        {/* Título e Metadados */}
        <div className="space-y-2 min-w-0 flex-1">
          {/* Etiquetas (Labels) Coloridas por Token */}
          {resolvedLabels.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {resolvedLabels.slice(0, 4).map((lbl) => {
                const lp = CARD_COLOR_PRESETS[lbl.color_token] || CARD_COLOR_PRESETS.primary;
                return (
                  <span
                    key={lbl.id}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0 h-5 rounded-md border text-3xs font-semibold",
                      lp.labelPillClass,
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full shrink-0", lp.dotClass)} />
                    <span className="truncate max-w-28">{lbl.name}</span>
                  </span>
                );
              })}
              {resolvedLabels.length > 4 && (
                <span className="px-2 py-0 h-5 inline-flex items-center rounded-md bg-muted text-muted-foreground text-3xs font-mono font-semibold">
                  +{resolvedLabels.length - 4}
                </span>
              )}
            </div>
          )}

          <div className="flex items-start gap-1 flex-wrap">
            {task.task_code && (
              <span className="px-2 py-0 rounded bg-muted text-muted-foreground font-mono text-2xs font-semibold shrink-0">
                #{task.task_code}
              </span>
            )}
            <p
              className={cn(
                "text-xs sm:text-sm font-semibold text-foreground tracking-tight line-clamp-2 break-words text-anti-truncate",
                isDone && "line-through text-muted-foreground"
              )}
            >
              {task.title}
            </p>
          </div>

          {/* Vínculo Visual de Cliente / Viagem / Pedido & Tags com Tokens */}
          {(() => {
            const custName = cf.customer_name || (task.context_label ? String(task.context_label).split("·")[0]?.trim() : null);
            const traceHash =
              cf.trace_hash ||
              cf.customer_trace_hash ||
              (task.context_id ? buildEntityTraceHash(task.context_type as any, task.context_id) : null);
            const sectorRole = SAC_FUNCTION_ROLES.find((r) => r.key === cf.assigned_sector);
            const visibleTags = Array.isArray(task.tags)
              ? task.tags.filter((tg) => !traceHash || !traceHash.includes(tg)).slice(0, 3)
              : [];

            if (!custName && !traceHash && visibleTags.length === 0) return null;

            return (
              <div className="flex flex-wrap items-center gap-1">
                {(custName || traceHash) && (
                  <CustomerIdentityTagPill
                    name={custName || "Vínculo Operacional"}
                    avatarUrl={cf.customer_avatar_url || null}
                    traceHash={traceHash}
                    subtitle={cf.entity_code || (cf.pnr_locator ? `PNR ${cf.pnr_locator}` : null)}
                    roleLabel={sectorRole?.shortLabel || null}
                  />
                )}
                {visibleTags.map((tg) => (
                  <span
                    key={tg}
                    className={cn(
                      "px-2 py-0 rounded-md border font-mono text-3xs font-medium",
                      resolveTagTokenClasses(tg),
                    )}
                  >
                    {tg}
                  </span>
                ))}
              </div>
            );
          })()}

          {/* Progresso Visual de Checklist */}
          {checklists.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-3xs font-mono text-muted-foreground tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <CheckSquare className="size-3" />
                  <span>
                    {completedChecklists}/{checklists.length}
                  </span>
                </span>
                <span>{checklistPct}%</span>
              </div>
              <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-colors duration-200",
                    checklistPct === 100 ? "bg-success" : "bg-primary",
                  )}
                  style={{ width: `${checklistPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Faixa Inferior: Prioridade, SLA, Datas, Contadores e Múltiplos Responsáveis */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground font-mono">
              <Badge
                variant="secondary"
                className={cn("text-3xs px-2 py-0 rounded-md", priorityInfo.className)}
              >
                {priorityInfo.label}
              </Badge>

              {slaState && slaState.code !== "on_track" && slaState.code !== "done" && (
                <Badge
                  variant="outline"
                  className={cn("text-3xs px-2 py-0 rounded-md", slaState.toneClass)}
                >
                  {slaState.label}
                </Badge>
              )}

              {formattedDueDate && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 tabular-nums",
                    isOverdue ? "text-destructive font-semibold" : "text-muted-foreground"
                  )}
                >
                  <Calendar className="size-3" />
                  {formattedDueDate}
                </span>
              )}

              {formattedExpiryDate && (
                <span
                  className="inline-flex items-center gap-1 text-warning-strong tabular-nums"
                  title="Validade / Expiração"
                >
                  <ShieldAlert className="size-3" />
                  {formattedExpiryDate}
                </span>
              )}

              {attachmentsCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums" title="Anexos">
                  <Paperclip className="size-3" />
                  {attachmentsCount}
                </span>
              )}

              {linksCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums" title="Links">
                  <Link2 className="size-3" />
                  {linksCount}
                </span>
              )}

              {docsCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums" title="Documentos">
                  <FileText className="size-3" />
                  {docsCount}
                </span>
              )}

              {commentsCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums" title="Comentários">
                  <MessageSquare className="size-3" />
                  {commentsCount}
                </span>
              )}

              {resolvedLocation && (
                <span
                  className="inline-flex items-center gap-1 max-w-32 truncate"
                  title={resolvedLocation.label || resolvedLocation.address}
                >
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span className="truncate">{resolvedLocation.label || resolvedLocation.city || resolvedLocation.address}</span>
                </span>
              )}

              {watchersCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums" title={`${watchersCount} observador(es)`}>
                  <Eye className="size-3" />
                  {watchersCount}
                </span>
              )}

              {isStageLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0 rounded-md bg-warning/15 text-warning-strong border border-warning/30 text-3xs font-semibold">
                  <Lock className="size-3" />
                  <span>Restrita</span>
                </span>
              )}

              {isReviewStage && (
                <span className="inline-flex items-center gap-1 px-2 py-0 rounded-md bg-primary/10 text-primary border border-primary/25 text-3xs font-semibold">
                  <span>Revisão</span>
                </span>
              )}

              {sourceChannel === "email" && (
                <span className="inline-flex items-center gap-1 px-2 py-0 rounded-md bg-info/15 text-info text-3xs font-semibold">
                  <Mail className="size-3" />
                  <span>E-mail</span>
                </span>
              )}

              {sourceChannel === "form" && (
                <span className="inline-flex items-center gap-1 px-2 py-0 rounded-md bg-primary/15 text-primary text-3xs font-semibold">
                  <ClipboardList className="size-3" />
                  <span>Formulário</span>
                </span>
              )}

              {resolvedProject && (
                <span className="inline-flex items-center gap-1 px-2 py-0 rounded-md bg-muted text-foreground text-3xs font-medium max-w-28">
                  <FolderKanban className="size-3 shrink-0 text-primary" />
                  <span className="truncate">{resolvedProject.name}</span>
                </span>
              )}

              {task.context_type !== "general" && (
                <span className="px-2 py-0 rounded-md bg-muted/60 text-3xs text-foreground/80">
                  {CONTEXT_TYPE_LABELS[task.context_type] || task.context_type}
                </span>
              )}
            </div>

            {assignees.length > 0 && (
              <div className="flex items-center -space-x-1 shrink-0" title={assignees.map((a) => a.full_name).join(", ")}>
                {assignees.slice(0, 3).map((person) => (
                  <span
                    key={person.id}
                    className="size-6 rounded-full border border-background bg-muted text-foreground text-3xs font-bold inline-flex items-center justify-center overflow-hidden"
                  >
                    {person.avatar_url ? (
                      <img src={person.avatar_url} alt={person.full_name} className="size-full object-cover" />
                    ) : (
                      person.full_name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                ))}
                {assignees.length > 3 && (
                  <span className="size-6 rounded-full border border-background bg-muted text-muted-foreground text-3xs font-mono font-semibold inline-flex items-center justify-center">
                    +{assignees.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lado Direito: Estrela de "Meu Dia" */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMyDay(task);
        }}
        title={task.is_my_day ? "Remover de Meu Dia" : "Adicionar a Meu Dia"}
        aria-label={task.is_my_day ? "Remover de Meu Dia" : "Adicionar a Meu Dia"}
        className="size-11 min-h-11 min-w-11 -mr-2 -mt-2 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Star className={cn("size-4", task.is_my_day && "fill-warning text-warning-strong")} />
      </button>
      </div>
    </div>
  );
}
