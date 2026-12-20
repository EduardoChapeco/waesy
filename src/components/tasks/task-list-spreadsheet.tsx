import React from "react";
import { Check, Star, CheckSquare, Paperclip, Link2, MessageSquare, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/state/states";
import { cn } from "@/lib/utils";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import { computeTaskSlaState, resolveTagTokenClasses } from "@/lib/tasks/pipe-engine";
import { PRIORITY_LABELS, type TaskPriority, type WorkspaceTask } from "./task-types";

interface TaskListSpreadsheetProps {
  tasks: WorkspaceTask[];
  stages: KanbanStageDTO[];
  selectedIds?: Set<string>;
  onToggleSelect?: (taskId: string) => void;
  onToggleSelectAll?: () => void;
  onToggleStatus: (task: WorkspaceTask) => void;
  onToggleMyDay: (task: WorkspaceTask) => void;
  onMovePhase: (task: WorkspaceTask, targetStageKey: string) => void;
  onRestoreTask?: (task: WorkspaceTask) => void;
  onSelectTask: (task: WorkspaceTask) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

const PRIORITY_TONE: Record<TaskPriority, string> = {
  urgent: "bg-destructive/15 text-destructive",
  high: "bg-warning/15 text-warning-strong",
  medium: "bg-info/15 text-info",
  low: "bg-muted text-muted-foreground",
};

export function TaskListSpreadsheet({
  tasks,
  stages,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onToggleStatus,
  onToggleMyDay,
  onMovePhase,
  onRestoreTask,
  onSelectTask,
  emptyTitle = "Nenhuma tarefa encontrada",
  emptyDescription = "Ajuste os filtros ou crie uma nova tarefa para iniciar o fluxo.",
}: TaskListSpreadsheetProps) {
  if (tasks.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const hasSelectionSupport = Boolean(selectedIds && onToggleSelect && onToggleSelectAll);
  const allSelected = hasSelectionSupport && tasks.length > 0 && tasks.every((t) => selectedIds!.has(t.id));

  const activeStages = stages.length > 0
    ? stages.filter((s) => s.is_visible !== false)
    : [
        { stage_key: "todo", title: "A Fazer", purpose: "inbox" as const, color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
        { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress" as const, color: "var(--primary)", sort_order: 1, is_visible: true },
        { stage_key: "review", title: "Em Revisão", purpose: "review" as const, color: "var(--warning)", sort_order: 2, is_visible: true },
        { stage_key: "done", title: "Concluído", purpose: "won" as const, color: "var(--success)", sort_order: 3, is_visible: true },
      ];

  return (
    <div className="w-full overflow-x-auto table-container border-y border-border/60 bg-background">
      <table className="w-full text-left border-collapse min-w-180">
        <thead>
          <tr className="border-b border-border/60 text-2xs uppercase tracking-wider text-muted-foreground font-semibold">
            {hasSelectionSupport && (
              <th className="py-3 pl-3 pr-1 w-11">
                <button
                  type="button"
                  onClick={onToggleSelectAll}
                  aria-label={allSelected ? "Desmarcar todas as tarefas" : "Selecionar todas as tarefas"}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "size-4 rounded border flex items-center justify-center transition-colors",
                      allSelected
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-border bg-background text-transparent",
                    )}
                  >
                    <Check className="size-3" />
                  </span>
                </button>
              </th>
            )}
            <th className="py-3 pl-3 pr-2 w-12">Ok</th>
            <th className="py-3 px-3">Tarefa</th>
            <th className="py-3 px-3 w-44">Fase do Pipe</th>
            <th className="py-3 px-3 w-28">Prioridade</th>
            <th className="py-3 px-3 w-40">Responsáveis</th>
            <th className="py-3 px-3 w-36">Entrega / SLA</th>
            <th className="py-3 px-3 w-28 text-right">Progresso</th>
            <th className="py-3 pl-2 pr-3 w-12 text-right">Foco</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50 text-xs">
          {tasks.map((task) => {
            const isDone = task.status === "done";
            const phaseKey = task.kanban_column_id || task.status || "todo";
            const stageMatch = activeStages.find((s) => s.stage_key === phaseKey);
            const sla = computeTaskSlaState(task, stageMatch?.sla_minutes);
            const checklists = task.workspace_task_checklists || [];
            const doneChecklists = checklists.filter((c) => c.is_completed).length;
            const cf = (task.custom_fields || {}) as Record<string, any>;
            const attachmentsCount =
              (task.workspace_task_attachments?.length || 0) || (Array.isArray(cf.attachments) ? cf.attachments.length : 0);
            const linksCount = Array.isArray(cf.links) ? cf.links.length : 0;
            const commentsCount = (task.workspace_task_comments || []).filter(
              (c) => !c.event_type || c.event_type === "comment",
            ).length;
            const assignees = task.assignees && task.assignees.length > 0
              ? task.assignees
              : task.assigned_to_name
                ? [{ id: task.assigned_to_profile_id || "primary", full_name: task.assigned_to_name, avatar_url: cf.assigned_to_avatar_url || null }]
                : [];

            const isRowSelected = Boolean(hasSelectionSupport && selectedIds!.has(task.id));

            return (
              <tr
                key={task.id}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectTask(task);
                  }
                }}
                onClick={() => onSelectTask(task)}
                className={cn(
                  "hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  isRowSelected && "bg-primary/5",
                  isDone && "opacity-65",
                )}
              >
                {hasSelectionSupport && (
                  <td className="py-2 pl-3 pr-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleSelect!(task.id)}
                      aria-label={isRowSelected ? `Desmarcar ${task.title}` : `Selecionar ${task.title}`}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "size-4 rounded border flex items-center justify-center transition-colors",
                          isRowSelected
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border bg-background text-transparent",
                        )}
                      >
                        <Check className="size-3" />
                      </span>
                    </button>
                  </td>
                )}
                <td className="py-2 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onToggleStatus(task)}
                    aria-label={isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        "size-5 rounded border flex items-center justify-center transition-colors",
                        isDone
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border bg-background text-transparent",
                      )}
                    >
                      <Check className="size-3.5" />
                    </span>
                  </button>
                </td>

                <td className="py-3 px-3 min-w-60">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {task.task_code && (
                        <span className="font-mono text-2xs text-muted-foreground shrink-0">
                          {task.task_code}
                        </span>
                      )}
                      <span
                        className={cn(
                          "font-semibold text-foreground truncate",
                          isDone && "line-through text-muted-foreground",
                        )}
                      >
                        {task.title}
                      </span>
                    </div>
                    {Array.isArray(task.tags) && task.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {task.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className={cn(
                              "px-2 py-0 rounded text-3xs font-medium border",
                              resolveTagTokenClasses(tag),
                            )}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </td>

                <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                  {task.status === "archived" && onRestoreTask ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onRestoreTask(task)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-1 text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Restaurar</span>
                    </Button>
                  ) : (
                    <select
                      aria-label={`Fase de ${task.title}`}
                      value={phaseKey}
                      onChange={(e) => onMovePhase(task, e.target.value)}
                      className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs font-medium text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {activeStages.map((s) => (
                        <option key={s.stage_key} value={s.stage_key}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  )}
                </td>

                <td className="py-3 px-3">
                  <Badge
                    variant="secondary"
                    className={cn("text-2xs px-2 py-0", PRIORITY_TONE[task.priority] || PRIORITY_TONE.medium)}
                  >
                    {PRIORITY_LABELS[task.priority] || "Normal"}
                  </Badge>
                </td>

                <td className="py-3 px-3">
                  {assignees.length > 0 ? (
                    <div className="flex items-center gap-1 min-w-0">
                      <div className="flex -space-x-1 shrink-0">
                        {assignees.slice(0, 3).map((a) => (
                          <span
                            key={a.id}
                            title={a.full_name}
                            className="size-6 rounded-full bg-muted border border-background text-3xs font-semibold text-foreground inline-flex items-center justify-center overflow-hidden"
                          >
                            {a.avatar_url ? (
                              <img src={a.avatar_url} alt={a.full_name} className="size-full object-cover" />
                            ) : (
                              a.full_name.slice(0, 1).toUpperCase()
                            )}
                          </span>
                        ))}
                      </div>
                      <span className="text-xs text-muted-foreground truncate">
                        {assignees.length === 1
                          ? assignees[0].full_name.split(" ")[0]
                          : `${assignees.length} membros`}
                      </span>
                    </div>
                  ) : (
                    <span className="text-2xs text-muted-foreground">—</span>
                  )}
                </td>

                <td className="py-3 px-3 font-mono tabular-nums">
                  <div className="space-y-1">
                    {task.due_date ? (
                      <div className="text-2xs text-foreground">
                        {new Date(task.due_date).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </div>
                    ) : (
                      <span className="text-2xs text-muted-foreground">—</span>
                    )}
                    {sla && sla.code !== "done" && (
                      <span
                        className={cn(
                          "inline-block px-2 py-0 rounded text-3xs font-sans font-medium border",
                          sla.toneClass,
                        )}
                      >
                        {sla.label}
                      </span>
                    )}
                  </div>
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums text-2xs text-muted-foreground">
                  <div className="inline-flex items-center justify-end gap-2">
                    {checklists.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-foreground font-semibold">
                        <CheckSquare className="size-3 text-primary" />
                        {doneChecklists}/{checklists.length}
                      </span>
                    )}
                    {attachmentsCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Paperclip className="size-3" />
                        {attachmentsCount}
                      </span>
                    )}
                    {linksCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="size-3" />
                        {linksCount}
                      </span>
                    )}
                    {commentsCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="size-3" />
                        {commentsCount}
                      </span>
                    )}
                    {checklists.length === 0 && attachmentsCount === 0 && linksCount === 0 && commentsCount === 0 && (
                      <span>—</span>
                    )}
                  </div>
                </td>

                <td className="py-2 pl-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => onToggleMyDay(task)}
                    aria-label={task.is_my_day ? "Remover de Meu Dia" : "Adicionar ao Meu Dia"}
                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-warning-strong cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Star className={cn("size-4", task.is_my_day && "fill-warning text-warning-strong")} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
