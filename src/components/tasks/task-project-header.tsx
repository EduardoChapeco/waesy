import React from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  ListTodo,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  CARD_COLOR_PRESETS,
  detectProjectTimelineConflicts,
} from "@/lib/tasks/card-appearance";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import type {
  WorkspaceProject,
  WorkspaceStaffMember,
  WorkspaceTask,
} from "./task-types";

export type ProjectSubTab = "tasks" | "details" | "timeline" | "members";

interface TaskProjectHeaderProps {
  project: WorkspaceProject;
  tasks: WorkspaceTask[];
  stages: KanbanStageDTO[];
  staff: WorkspaceStaffMember[];
  activeSubTab: ProjectSubTab;
  inboxCount?: number;
  onSubTabChange: (tab: ProjectSubTab) => void;
  onOpenInbox?: () => void;
  onEditProject: (project: WorkspaceProject) => void;
  onNewTaskClick: () => void;
}

const PROJECT_STATUS_LABEL: Record<WorkspaceProject["status"], string> = {
  active: "Em Andamento",
  paused: "Pausado",
  completed: "Concluído",
  archived: "Arquivado",
};

export function TaskProjectHeader({
  project,
  tasks,
  stages,
  staff,
  activeSubTab,
  inboxCount = 0,
  onSubTabChange,
  onOpenInbox,
  onEditProject,
  onNewTaskClick,
}: TaskProjectHeaderProps) {
  const preset = CARD_COLOR_PRESETS[project.color_token] || CARD_COLOR_PRESETS.primary;
  const memberList = (project.member_ids || [])
    .map((id) => staff.find((s) => s.id === id))
    .filter((x): x is WorkspaceStaffMember => Boolean(x));

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="rounded-2xl border border-border/60 bg-card overflow-hidden shrink-0">
      {project.cover_image_url ? (
        <div className="w-full h-28 bg-muted overflow-hidden border-b border-border/50">
          <img
            src={project.cover_image_url}
            alt={project.name}
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className={cn("h-2 w-full", preset.headerBarClass)} />
      )}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground font-mono">
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3" />
                <span>
                  Criado em {new Date(project.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                </span>
              </span>
              {project.due_date && (
                <span>
                  · Prazo {new Date(project.due_date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                </span>
              )}
              <Badge variant="secondary" className="text-3xs px-2 py-0">
                {PROJECT_STATUS_LABEL[project.status] || project.status}
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-foreground tracking-tight break-words">
                {project.name}
              </h1>
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => onEditProject(project)}
                aria-label="Editar projeto"
                className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-foreground shrink-0"
              >
                <Pencil className="size-3.5" />
              </Button>
            </div>

            {project.description && (
              <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
                {project.description}
              </p>
            )}

            {(project.linked_travel_project_id ||
              project.linked_copilot_project_id ||
              project.linked_studio_project_id) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {project.linked_travel_project_id && (
                  <a
                    href="/workspace/turismo"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/60 bg-muted/40 hover:bg-muted text-2xs font-medium text-foreground transition-colors"
                  >
                    <span>Projeto de Viagem</span>
                    <ExternalLink className="size-3 text-muted-foreground" />
                  </a>
                )}
                {project.linked_copilot_project_id && (
                  <a
                    href="/workspace/copilot"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/60 bg-muted/40 hover:bg-muted text-2xs font-medium text-foreground transition-colors"
                  >
                    <span>Base IA Copilot</span>
                    <ExternalLink className="size-3 text-muted-foreground" />
                  </a>
                )}
                {project.linked_studio_project_id && (
                  <a
                    href="/workspace/studio"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/60 bg-muted/40 hover:bg-muted text-2xs font-medium text-foreground transition-colors"
                  >
                    <span>Projeto Studio</span>
                    <ExternalLink className="size-3 text-muted-foreground" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {memberList.length > 0 && (
              <div className="flex items-center -space-x-1">
                {memberList.slice(0, 4).map((m) => (
                  <span
                    key={m.id}
                    title={m.full_name}
                    className="size-8 rounded-full border-2 border-card bg-muted text-foreground text-2xs font-bold inline-flex items-center justify-center overflow-hidden"
                  >
                    {m.avatar_url ? (
                      <img src={m.avatar_url} alt={m.full_name} className="size-full object-cover" />
                    ) : (
                      m.full_name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                ))}
                {memberList.length > 4 && (
                  <span className="size-8 rounded-full border-2 border-card bg-muted text-muted-foreground text-3xs font-mono font-bold inline-flex items-center justify-center">
                    +{memberList.length - 4}
                  </span>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onNewTaskClick}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Nova Tarefa</span>
            </Button>
          </div>
        </div>

        {/* Barra de Abas Estilo Taskapp */}
        <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-3 flex-wrap">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: "details", label: "Detalhes do Projeto", icon: FileText },
                { id: "tasks", label: "Tarefas", icon: ListTodo },
                { id: "timeline", label: "Timeline", icon: Calendar },
                { id: "members", label: "Membros", icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSubTabChange(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-2 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  <Icon className="size-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
            {onOpenInbox && (
              <button
                type="button"
                onClick={onOpenInbox}
                className="inline-flex items-center gap-2 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Inbox className="size-3.5" />
                <span>Inbox</span>
                {inboxCount > 0 && (
                  <span className="px-2 py-0 h-5 inline-flex items-center rounded-md bg-primary/15 text-primary text-3xs font-mono font-bold tabular-nums">
                    {inboxCount}
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-2xs font-mono text-muted-foreground tabular-nums">
            <CheckCircle2 className="size-3.5 text-success" />
            <span>
              {doneCount}/{tasks.length} ({pct}%)
            </span>
            <div className="w-20 h-1.5 rounded-full bg-muted overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Sub-views internas: Detalhes do Projeto ou Membros */}
      {activeSubTab === "details" && (
        <div className="px-5 pb-5 pt-2 border-t border-border/50 grid grid-cols-1 md:grid-cols-3 gap-4 bg-muted/10">
          <div className="space-y-1">
            <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Progresso por Fase
            </span>
            <div className="space-y-2 pt-1">
              {stages.filter((s) => s.is_visible !== false).map((stage) => {
                const count = tasks.filter((t) => (t.kanban_column_id || t.status) === stage.stage_key).length;
                return (
                  <div key={stage.stage_key} className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{stage.title}</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Cronograma
            </span>
            <p className="text-xs text-foreground">
              Início: {project.start_date ? new Date(project.start_date).toLocaleDateString("pt-BR") : "Não definido"}
            </p>
            <p className="text-xs text-foreground">
              Entrega: {project.due_date ? new Date(project.due_date).toLocaleDateString("pt-BR") : "Não definida"}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Resumo
            </span>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {project.description || "Sem descrição cadastrada. Clique no lápis acima para definir o escopo."}
            </p>
          </div>
        </div>
      )}

      {activeSubTab === "timeline" && (
        <div className="px-5 pb-5 pt-3 border-t border-border/50 bg-muted/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              Cronograma de Entregas ({tasks.filter((t) => Boolean(t.start_date || t.due_date)).length} agendada(s))
            </span>
            <span className="text-2xs font-mono text-muted-foreground">
              {project.start_date ? new Date(project.start_date).toLocaleDateString("pt-BR") : "Início aberto"} →{" "}
              {project.due_date ? new Date(project.due_date).toLocaleDateString("pt-BR") : "Sem prazo final"}
            </span>
          </div>
          {(() => {
            const dated = tasks.filter((t) => Boolean(t.start_date || t.due_date));
            const conflicts = detectProjectTimelineConflicts(tasks, project.due_date);
            const conflictTaskIds = new Set(conflicts.flatMap((c) => c.taskIds));
            if (dated.length === 0) {
              return (
                <p className="text-xs text-muted-foreground">
                  Defina Data de Início ou Entrega nas tarefas deste projeto para visualizar a linha do tempo.
                </p>
              );
            }
            const timestamps = dated.flatMap((t) => [
              t.start_date ? new Date(t.start_date).getTime() : null,
              t.due_date ? new Date(t.due_date).getTime() : null,
            ]).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
            const minTs = Math.min(...timestamps);
            const maxTs = Math.max(...timestamps, minTs + 24 * 60 * 60 * 1000);
            const span = Math.max(1, maxTs - minTs);

            return (
              <div className="space-y-3">
                {conflicts.length > 0 && (
                  <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-warning-strong">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>{conflicts.length} conflito(s) detectado(s) no cronograma</span>
                    </div>
                    <ul className="space-y-1 text-2xs text-foreground">
                      {conflicts.slice(0, 4).map((c, idx) => (
                        <li key={idx}>• {c.message}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-2">
                  {dated.slice(0, 12).map((t) => {
                    const sTs = t.start_date ? new Date(t.start_date).getTime() : new Date(t.due_date!).getTime();
                    const eTs = t.due_date ? new Date(t.due_date).getTime() : sTs + 24 * 60 * 60 * 1000;
                    const leftPct = Math.max(0, Math.min(92, Math.round(((Math.min(sTs, eTs) - minTs) / span) * 100)));
                    const widthPct = Math.max(8, Math.min(100 - leftPct, Math.round((Math.max(eTs - sTs, 86_400_000) / span) * 100)));
                    const hasConflict = conflictTaskIds.has(t.id);
                    return (
                      <div key={t.id} className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 text-xs">
                        <span className="sm:col-span-4 font-medium text-foreground truncate flex items-center gap-1">
                          {hasConflict && <AlertTriangle className="size-3 text-warning-strong shrink-0" />}
                          <span className="truncate">{t.title}</span>
                        </span>
                        <div className="sm:col-span-8 h-6 rounded-md bg-muted/60 border border-border/50 relative overflow-hidden">
                          <div
                            className={cn(
                              "absolute top-1 bottom-1 rounded-sm flex items-center px-2 text-3xs font-mono font-semibold truncate",
                              t.status === "done"
                                ? "bg-success text-success-foreground"
                                : hasConflict
                                  ? "bg-warning text-warning-foreground"
                                  : "bg-primary text-primary-foreground",
                            )}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          >
                            {t.due_date ? new Date(t.due_date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : ""}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {activeSubTab === "members" && (
        <div className="px-5 pb-5 pt-3 border-t border-border/50 bg-muted/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              Equipe do Projeto ({memberList.length})
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEditProject(project)}
              className="h-11 sm:h-8 text-xs"
            >
              Gerenciar Membros
            </Button>
          </div>
          {memberList.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhum membro atribuído ao projeto ainda.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {memberList.map((member) => {
                const memberTasks = tasks.filter(
                  (t) =>
                    t.assigned_to_profile_id === member.id ||
                    (Array.isArray(t.assignee_ids) && t.assignee_ids.includes(member.id)),
                );
                const memberDone = memberTasks.filter((t) => t.status === "done").length;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-border/60 bg-card"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="size-8 rounded-full bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center shrink-0 overflow-hidden">
                        {member.avatar_url ? (
                          <img src={member.avatar_url} alt={member.full_name} className="size-full object-cover" />
                        ) : (
                          member.full_name.slice(0, 1).toUpperCase()
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{member.full_name}</p>
                        <p className="text-2xs text-muted-foreground truncate">{member.role || "Colaborador"}</p>
                      </div>
                    </div>
                    <span className="text-2xs font-mono text-muted-foreground tabular-nums shrink-0">
                      {memberDone}/{memberTasks.length}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
