import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight, Plus, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/state/states";
import { cn } from "@/lib/utils";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import {
  CARD_COLOR_PRESETS,
  type WorkspaceTaskLabel,
} from "@/lib/tasks/card-appearance";
import { PRIORITY_LABELS, type TaskPriority, type WorkspaceTask } from "./task-types";

interface TaskGroupedListViewProps {
  tasks: WorkspaceTask[];
  stages: KanbanStageDTO[];
  labelsCatalog?: WorkspaceTaskLabel[];
  onToggleStatus: (task: WorkspaceTask) => void;
  onToggleMyDay: (task: WorkspaceTask) => void;
  onSelectTask: (task: WorkspaceTask) => void;
  onAddTaskInStage: (stageKey: string) => void;
  onQuickAddTask?: (params: { title: string; stageKey: string }) => Promise<void>;
}

const PRIORITY_BADGE_CLASS: Record<TaskPriority, string> = {
  urgent: "bg-destructive/15 text-destructive border-destructive/30",
  high: "bg-warning/20 text-warning-strong border-warning/40",
  medium: "bg-info/15 text-info border-info/30",
  low: "bg-muted text-muted-foreground border-border",
};

function resolveStageStripeClass(purpose?: string): string {
  switch (purpose) {
    case "won":
      return "bg-success";
    case "review":
      return "bg-warning";
    case "in_progress":
      return "bg-primary";
    case "lost":
      return "bg-destructive";
    default:
      return "bg-info";
  }
}

export function TaskGroupedListView({
  tasks,
  stages,
  labelsCatalog = [],
  onToggleStatus,
  onToggleMyDay,
  onSelectTask,
  onAddTaskInStage,
  onQuickAddTask,
}: TaskGroupedListViewProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [quickAddStage, setQuickAddStage] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [submittingQuick, setSubmittingQuick] = useState(false);

  const handleSubmitQuick = async (stageKey: string) => {
    const clean = quickTitle.trim();
    if (!clean || !onQuickAddTask || submittingQuick) return;
    setSubmittingQuick(true);
    try {
      await onQuickAddTask({ title: clean, stageKey });
      setQuickTitle("");
      setQuickAddStage(null);
    } finally {
      setSubmittingQuick(false);
    }
  };

  const visibleStages =
    stages.length > 0
      ? stages.filter((s) => s.is_visible !== false).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      : [
          { stage_key: "todo", title: "A Fazer", purpose: "inbox" as const, color: "var(--info)", sort_order: 0, is_visible: true },
          { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress" as const, color: "var(--primary)", sort_order: 1, is_visible: true },
          { stage_key: "review", title: "Em Revisão", purpose: "review" as const, color: "var(--warning)", sort_order: 2, is_visible: true },
          { stage_key: "done", title: "Concluído", purpose: "won" as const, color: "var(--success)", sort_order: 3, is_visible: true },
        ];

  const knownKeys = new Set(visibleStages.map((s) => s.stage_key));
  const fallbackKey = visibleStages[0]?.stage_key || "todo";

  if (tasks.length === 0 && !onQuickAddTask) {
    return (
      <EmptyState
        title="Nenhuma tarefa nesta visão"
        description="Crie a primeira tarefa ou ajuste os filtros ativos."
      />
    );
  }

  return (
    <div className="space-y-4">
      {visibleStages.map((stage) => {
        const groupTasks = tasks.filter((t) => {
          const candidate = t.kanban_column_id || t.status || fallbackKey;
          const resolved = knownKeys.has(candidate)
            ? candidate
            : knownKeys.has(t.status)
              ? t.status
              : fallbackKey;
          return resolved === stage.stage_key;
        });
        const isCollapsed = Boolean(collapsedGroups[stage.stage_key]);
        const stripeClass = resolveStageStripeClass(stage.purpose);

        return (
          <section
            key={stage.stage_key}
            className="rounded-2xl border border-border/60 bg-card overflow-hidden"
          >
            {/* Cabeçalho do Grupo (Estilo Taskapp com Barra Lateral Colorida) */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/50 bg-muted/15">
              <button
                type="button"
                onClick={() =>
                  setCollapsedGroups((prev) => ({
                    ...prev,
                    [stage.stage_key]: !prev[stage.stage_key],
                  }))
                }
                className="flex items-center gap-2 min-h-11 sm:min-h-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg pr-2"
              >
                {isCollapsed ? (
                  <ChevronRight className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" />
                )}
                <span className={cn("w-1 h-4 rounded-full shrink-0", stripeClass)} />
                <span className="text-xs sm:text-sm font-semibold text-foreground">
                  {stage.title}
                </span>
                <span className="px-2 py-0 h-5 inline-flex items-center rounded-md bg-muted text-muted-foreground text-2xs font-mono font-semibold tabular-nums">
                  {groupTasks.length}
                </span>
              </button>

              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => onAddTaskInStage(stage.stage_key)}
                title={`Nova tarefa em ${stage.title}`}
                aria-label={`Nova tarefa em ${stage.title}`}
                className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-foreground"
              >
                <Plus className="size-4" />
              </Button>
            </div>

            {!isCollapsed && (
              <div className="divide-y divide-border/50">
                {/* Cabeçalho das Colunas no Desktop */}
                {groupTasks.length > 0 && (
                  <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted/5">
                    <span className="col-span-6">Nome da Tarefa</span>
                    <span className="col-span-2">Prazo</span>
                    <span className="col-span-2">Responsável</span>
                    <span className="col-span-2 text-right">Prioridade</span>
                  </div>
                )}

                {groupTasks.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-muted-foreground">
                    Sem tarefas em {stage.title}.
                  </div>
                ) : (
                  groupTasks.map((task) => {
                    const isDone = task.status === "done";
                    const cf = (task.custom_fields || {}) as Record<string, any>;
                    const assigneeName =
                      task.assignees?.[0]?.full_name || task.assigned_to_name || "Sem responsável";
                    const ids = Array.isArray(task.label_ids) && task.label_ids.length > 0
                      ? task.label_ids
                      : Array.isArray(cf.label_ids)
                        ? cf.label_ids
                        : [];
                    const taskLabels = ids
                      .map((id) => labelsCatalog.find((l) => l.id === id))
                      .filter((x): x is WorkspaceTaskLabel => Boolean(x));

                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectTask(task)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectTask(task);
                          }
                        }}
                        className={cn(
                          "grid grid-cols-1 md:grid-cols-12 items-center gap-2 md:gap-3 px-4 py-2 hover:bg-muted/25 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          isDone && "opacity-65",
                        )}
                      >
                        <div className="md:col-span-6 flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleStatus(task);
                            }}
                            aria-label={isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                          >
                            <span
                              className={cn(
                                "size-4 rounded border flex items-center justify-center transition-colors",
                                isDone
                                  ? "bg-primary border-primary text-primary-foreground"
                                  : "border-border bg-background text-transparent",
                              )}
                            >
                              <Check className="size-3" />
                            </span>
                          </button>

                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={cn(
                                "text-xs sm:text-sm font-medium text-foreground break-words",
                                isDone && "line-through text-muted-foreground",
                              )}
                            >
                              {task.title}
                            </p>
                            {taskLabels.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {taskLabels.slice(0, 3).map((lbl) => {
                                  const lp = CARD_COLOR_PRESETS[lbl.color_token] || CARD_COLOR_PRESETS.primary;
                                  return (
                                    <span
                                      key={lbl.id}
                                      className={cn(
                                        "inline-flex items-center gap-1 px-2 py-0 h-4 rounded border text-3xs font-semibold",
                                        lp.labelPillClass,
                                      )}
                                    >
                                      <span className={cn("size-1.5 rounded-full", lp.dotClass)} />
                                      <span>{lbl.name}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="md:col-span-2 text-xs font-mono text-muted-foreground tabular-nums">
                          {task.due_date
                            ? new Date(task.due_date).toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "short",
                              })
                            : "Sem prazo"}
                        </div>

                        <div className="md:col-span-2 text-xs text-foreground truncate">
                          {assigneeName}
                        </div>

                        <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-3xs uppercase font-bold px-2 py-1 rounded-md",
                              PRIORITY_BADGE_CLASS[task.priority] || PRIORITY_BADGE_CLASS.medium,
                            )}
                          >
                            {PRIORITY_LABELS[task.priority] || task.priority}
                          </Badge>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleMyDay(task);
                            }}
                            aria-label={task.is_my_day ? "Remover de Meu Dia" : "Adicionar a Meu Dia"}
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-warning-strong cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Star className={cn("size-3.5", task.is_my_day && "fill-warning text-warning-strong")} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                {onQuickAddTask && (
                  <div className="px-4 py-2 bg-muted/10">
                    {quickAddStage === stage.stage_key ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          value={quickTitle}
                          onChange={(e) => setQuickTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSubmitQuick(stage.stage_key);
                            } else if (e.key === "Escape") {
                              setQuickAddStage(null);
                              setQuickTitle("");
                            }
                          }}
                          placeholder={`Nova tarefa em ${stage.title}...`}
                          autoFocus
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 flex-1 min-w-48 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={!quickTitle.trim() || submittingQuick}
                          onClick={() => void handleSubmitQuick(stage.stage_key)}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-semibold"
                        >
                          Adicionar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setQuickAddStage(null);
                            setQuickTitle("");
                          }}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs"
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickAddStage(stage.stage_key);
                          setQuickTitle("");
                        }}
                        className="inline-flex items-center gap-2 h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Plus className="size-3.5" />
                        <span>Adicionar tarefa rápida em {stage.title}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
