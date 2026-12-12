import React from "react";
import { Plus, ArrowRight, ArrowLeft, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WorkspaceTask } from "./task-types";
import { TaskItemCard } from "./task-item-card";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import {
  FullViewportKanban,
  type KanbanColumnDefinition,
} from "@/components/workspace/kanban/full-viewport-kanban";

interface TaskKanbanProps {
  tasks: WorkspaceTask[];
  stages?: KanbanStageDTO[];
  onToggleStatus: (task: WorkspaceTask) => void;
  onToggleMyDay: (task: WorkspaceTask) => void;
  onSelectTask: (task: WorkspaceTask) => void;
  onMoveTaskPhase: (task: WorkspaceTask, targetStageKey: string) => void;
  onNewTaskClick: (stageKey?: string) => void;
}

const DEFAULT_STAGES: KanbanStageDTO[] = [
  { stage_key: "todo", title: "A Fazer", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
  { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
  { stage_key: "review", title: "Em Revisão", purpose: "review", color: "var(--warning)", sort_order: 2, is_visible: true },
  { stage_key: "done", title: "Concluído", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true },
];

export function TaskKanbanBoard({
  tasks,
  stages,
  onToggleStatus,
  onToggleMyDay,
  onSelectTask,
  onMoveTaskPhase,
  onNewTaskClick,
}: TaskKanbanProps) {
  const visibleStages = React.useMemo(() => {
    if (!stages || stages.length === 0) return DEFAULT_STAGES;
    const filtered = [...stages]
      .filter((s) => s.is_visible !== false)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    return filtered.length > 0 ? filtered : DEFAULT_STAGES;
  }, [stages]);
  const normalizedStages: KanbanStageDTO[] = visibleStages;

  const knownStageKeys = React.useMemo(
    () => new Set(normalizedStages.map((s) => s.stage_key)),
    [normalizedStages],
  );
  const fallbackStageKey = normalizedStages[0]?.stage_key || "todo";

  const tasksByStage = React.useMemo(() => {
    const map = new Map<string, WorkspaceTask[]>();
    for (const s of normalizedStages) map.set(s.stage_key, []);
    for (const t of tasks) {
      const candidate = t.kanban_column_id || t.status || fallbackStageKey;
      const resolved = knownStageKeys.has(candidate)
        ? candidate
        : knownStageKeys.has(t.status)
          ? t.status
          : fallbackStageKey;
      const bucket = map.get(resolved) || [];
      bucket.push(t);
      map.set(resolved, bucket);
    }
    return map;
  }, [tasks, normalizedStages, knownStageKeys, fallbackStageKey]);

  const handleDropItem = (itemId: string, targetColumnId: string) => {
    const found = tasks.find((t) => t.id === itemId);
    if (!found) return;
    const currentKey = found.kanban_column_id || found.status;
    if (currentKey === targetColumnId) return;
    onMoveTaskPhase(found, targetColumnId);
  };

  const kanbanColumns: KanbanColumnDefinition<WorkspaceTask>[] = normalizedStages.map((col, colIdx) => {
    const colItems = tasksByStage.get(col.stage_key) || [];
    const wipLimit = col.wip_limit && col.wip_limit > 0 ? col.wip_limit : null;
    const isWipExceeded = wipLimit !== null && colItems.length >= wipLimit;
    const hasRules = Boolean(
      col.phase_rules && Object.values(col.phase_rules).some(Boolean),
    );

    return {
      id: col.stage_key,
      title: col.title,
      color: col.color,
      items: colItems,
      headerAction: (
        <div className="flex items-center gap-1">
          {wipLimit !== null && (
            <span
              title={`Limite WIP: ${colItems.length} de ${wipLimit}`}
              className={cn(
                "px-2 py-0 h-5 inline-flex items-center rounded-md text-3xs font-mono font-semibold border tabular-nums",
                isWipExceeded
                  ? "bg-destructive/15 text-destructive border-destructive/40"
                  : "bg-background text-muted-foreground border-border/60",
              )}
            >
              WIP {colItems.length}/{wipLimit}
            </span>
          )}
          {hasRules && (
            <span
              title="Regras obrigatórias de Pipe ativas nesta fase"
              className="size-6 inline-flex items-center justify-center rounded-md bg-primary/10 text-primary"
            >
              <ShieldCheck className="size-3" />
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onNewTaskClick(col.stage_key)}
            className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
            title={`Adicionar tarefa em ${col.title}`}
            aria-label={`Adicionar tarefa em ${col.title}`}
          >
            <Plus className="size-4" />
          </Button>
        </div>
      ),
      renderItem: (task: WorkspaceTask) => (
        <div className="relative group/card">
          <TaskItemCard
            task={task}
            stageSlaMinutes={col.sla_minutes}
            draggableCard
            onToggleStatus={onToggleStatus}
            onToggleMyDay={onToggleMyDay}
            onClick={onSelectTask}
          />

          {/* Ações Rápidas de Mover Fase (Teclado / Hover / Touch) */}
          <div className="mt-2 flex sm:hidden sm:group-hover/card:flex sm:group-focus-within/card:flex sm:absolute sm:right-2 sm:bottom-2 sm:mt-0 items-center justify-end gap-1 bg-card rounded-xl p-1 border border-border/80">
            {colIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const prevCol = normalizedStages[colIdx - 1];
                  if (prevCol) onMoveTaskPhase(task, prevCol.stage_key);
                }}
                title={`Mover para ${normalizedStages[colIdx - 1]?.title || "fase anterior"}`}
                aria-label="Voltar fase"
                className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 flex items-center justify-center text-muted-foreground hover:text-foreground rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="size-3" />
              </button>
            )}

            {colIdx < normalizedStages.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextCol = normalizedStages[colIdx + 1];
                  if (nextCol) onMoveTaskPhase(task, nextCol.stage_key);
                }}
                title={`Avançar para ${normalizedStages[colIdx + 1]?.title || "próxima fase"}`}
                aria-label="Avançar fase"
                className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 flex items-center justify-center text-muted-foreground hover:text-foreground rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowRight className="size-3" />
              </button>
            )}
          </div>
        </div>
      ),
      emptyState: (
        <span className="text-xs text-muted-foreground/70">Sem tarefas</span>
      ),
      footerAction: (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onNewTaskClick(col.stage_key)}
          className="w-full justify-start h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-background/80 gap-2 cursor-pointer"
        >
          <Plus className="size-3.5 shrink-0" />
          <span>Adicionar tarefa</span>
        </Button>
      ),
    };
  });

  return (
    <FullViewportKanban
      columns={kanbanColumns}
      onDropItem={handleDropItem}
      fitViewport
    />
  );
}
