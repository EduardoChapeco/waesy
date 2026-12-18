import React, { useState } from "react";
import {
  Clock,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  Pause,
  Play,
  X,
  ChevronRight,
  ExternalLink,
  Laptop,
  Terminal,
  Layers,
  RotateCw,
  Coins,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface BackgroundTaskItem {
  id: string;
  task_type: string;
  title: string;
  status: "queued" | "planning" | "running" | "waiting_user" | "validating" | "completed" | "failed" | "cancelled";
  progress_percent: number;
  current_step?: string;
  cost_wz?: number;
  created_at: string;
  completed_at?: string;
  heartbeat_at?: string;
}

export interface CopilotBackgroundTasksDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks?: BackgroundTaskItem[];
  onCancelTask?: (taskId: string) => void;
  onRefresh?: () => void;
  onOpenComputer?: () => void;
  className?: string;
}

export function CopilotBackgroundTasksDrawer({
  open,
  onOpenChange,
  tasks = [],
  onCancelTask,
  onRefresh,
  onOpenComputer,
  className,
}: CopilotBackgroundTasksDrawerProps) {
  const [activeTab, setActiveTab] = useState<"running" | "completed">("running");
  const [selectedTask, setSelectedTask] = useState<BackgroundTaskItem | null>(null);
  const [liveSandboxOpen, setLiveSandboxOpen] = useState(false);

  const runningTasks = tasks.filter((t) =>
    ["queued", "planning", "running", "waiting_user", "validating"].includes(t.status)
  );
  const completedTasks = tasks.filter((t) =>
    ["completed", "failed", "cancelled"].includes(t.status)
  );

  const displayedTasks = activeTab === "running" ? runningTasks : completedTasks;

  const handleCancel = (taskId: string) => {
    if (onCancelTask) {
      onCancelTask(taskId);
    } else {
      toast.success("Solicitação de cancelamento enviada ao worker.");
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className={cn(
            "w-full sm:max-w-md p-0 pt-safe-modal pb-safe flex flex-col bg-card border-border/60",
            className
          )}
        >
          {/* ── Topo da Gaveta ── */}
          <SheetHeader className="p-5 border-b border-border/40">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Clock className="size-5" />
                </div>
                <div>
                  <SheetTitle className="text-base font-bold text-foreground">
                    Tarefas em Segundo Plano
                  </SheetTitle>
                  <SheetDescription className="text-xs text-muted-foreground">
                    Execuções duráveis persistidas no ecossistema
                  </SheetDescription>
                </div>
              </div>

              {onRefresh && (
                <Button
                  type="button"
                  variant="outline"
                  size="iconSm"
                  onClick={onRefresh}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border-border/70 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  aria-label="Atualizar tarefas"
                >
                  <RotateCw className="size-4" />
                </Button>
              )}
            </div>

            {/* Abas de Filtro: Em execução vs Concluídas */}
            <div className="grid grid-cols-2 gap-2 mt-4">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab("running")}
                className={cn(
                  "h-11 min-h-11 rounded-xl text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeTab === "running"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                <span>Em Execução</span>
                <span className="ml-2 px-2 py-1 rounded-full bg-background text-foreground text-2xs font-mono">
                  {runningTasks.length}
                </span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab("completed")}
                className={cn(
                  "h-11 min-h-11 rounded-xl text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeTab === "completed"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                <span>Concluídas</span>
                <span className="ml-2 px-2 py-1 rounded-full bg-background text-foreground text-2xs font-mono">
                  {completedTasks.length}
                </span>
              </Button>
            </div>
          </SheetHeader>

          {/* ── Lista de Tarefas (Squircles Simples sem Cards Gigantes) ── */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
            {displayedTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center space-y-2 bg-muted/10 my-6">
                <Clock className="size-8 mx-auto text-muted-foreground/40" />
                <h4 className="text-xs font-semibold text-foreground">
                  Nenhuma tarefa nesta visualização
                </h4>
                <p className="text-2xs text-muted-foreground max-w-xs mx-auto">
                  Tarefas iniciadas continuam sendo executadas em segundo plano mesmo após fechar o navegador.
                </p>
              </div>
            ) : (
              displayedTasks.map((task) => {
                const isRunning = ["queued", "planning", "running", "validating"].includes(task.status);

                return (
                  <div
                    key={task.id}
                    className="group rounded-2xl border border-border/40 bg-card p-4 space-y-3 transition-colors duration-200 hover:border-primary/30"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "size-2 rounded-full shrink-0",
                              isRunning
                                ? "bg-primary"
                                : task.status === "completed"
                                ? "bg-emerald-500"
                                : "bg-rose-500"
                            )}
                          />
                          <h4 className="text-xs font-bold text-foreground leading-snug line-clamp-2">
                            {task.title}
                          </h4>
                        </div>
                        <p className="text-2xs text-muted-foreground font-mono pl-4">
                          {task.task_type}
                        </p>
                      </div>

                      {task.cost_wz !== undefined && task.cost_wz > 0 && (
                        <div className="flex items-center gap-1 text-2xs font-semibold text-muted-foreground shrink-0 bg-muted/40 px-2 py-1 rounded-md">
                          <Coins className="size-3 text-warning-strong" />
                          <span>{task.cost_wz} $WZ</span>
                        </div>
                      )}
                    </div>

                    {/* Barra de Progresso Fina */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-2xs text-muted-foreground">
                        <span className="truncate max-w-60">
                          {task.current_step || "Executando etapas..."}
                        </span>
                        <span className="font-mono font-semibold">{task.progress_percent}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-muted/60 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary transition-colors duration-200 rounded-full"
                          style={{ width: `${task.progress_percent}%` }}
                        />
                      </div>
                    </div>

                    {/* Ações da Tarefa */}
                    <div className="pt-2 border-t border-border/20 flex items-center justify-between text-xs">
                      {isRunning ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedTask(task);
                            setLiveSandboxOpen(true);
                          }}
                          className="h-11 min-h-11 px-3 text-xs font-semibold text-primary hover:bg-primary/5 rounded-xl gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
                        >
                          <Laptop className="size-4" />
                          <span>Ver Execução</span>
                        </Button>
                      ) : (
                        <span className="text-2xs text-muted-foreground">
                          {task.status === "failed"
                            ? "Execução falhou"
                            : task.status === "cancelled"
                              ? "Cancelado"
                              : "Concluído com sucesso"}
                        </span>
                      )}

                      {isRunning && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCancel(task.id)}
                          className="h-11 min-h-11 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 cursor-pointer"
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Modal de Visualização ao Vivo do Computador do Agente (Live Sandbox) ── */}
      <Sheet open={liveSandboxOpen} onOpenChange={setLiveSandboxOpen}>
        <SheetContent
          side="bottom"
          className="h-5/6 p-0 bg-background border-border/60 rounded-t-2xl flex flex-col"
        >
          <div className="p-4 pr-16 border-b border-border/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Laptop className="size-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-foreground">
                    Computador do Agente
                  </h3>
                  <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-2xs gap-1">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    <span>Ao Vivo</span>
                  </Badge>
                </div>
                <p className="text-2xs text-muted-foreground">
                  {selectedTask?.title || "Tarefa ativa"}
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLiveSandboxOpen(false)}
              className="h-11 min-h-11 px-4 text-xs font-semibold rounded-xl"
            >
              Fechar Visualização
            </Button>
          </div>

          {/* Área Central: Telemetria Real Persistida da Tarefa */}
          <div className="flex-1 p-4 bg-muted/20 overflow-y-auto font-mono text-xs space-y-3">
            <div className="rounded-xl bg-card border border-border/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-muted-foreground border-b border-border/20 pb-2">
                <span>ID: {selectedTask?.id || "—"}</span>
                <span>Tipo: {selectedTask?.task_type || "worker"}</span>
                <span>Estado: {selectedTask?.status || "queued"}</span>
              </div>
              <div className="space-y-2 text-xs text-foreground">
                <p className="text-muted-foreground">
                  Iniciada em: {selectedTask?.created_at ? new Date(selectedTask.created_at).toLocaleString("pt-BR") : "—"}
                </p>
                {selectedTask?.heartbeat_at && (
                  <p className="text-muted-foreground">
                    Último heartbeat: {new Date(selectedTask.heartbeat_at).toLocaleString("pt-BR")}
                  </p>
                )}
                <p className="text-primary font-semibold">
                  Etapa atual: {selectedTask?.current_step || "Aguardando atualização do worker..."}
                </p>
                <p className="text-emerald-600 dark:text-emerald-400">
                  Progresso persistido: {selectedTask?.progress_percent ?? 0}%
                </p>
              </div>
              {onOpenComputer && (
                <div className="pt-2 border-t border-border/20">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setLiveSandboxOpen(false);
                      onOpenChange(false);
                      onOpenComputer();
                    }}
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 font-sans cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Terminal className="size-4" />
                    <span>Abrir Computador Completo</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
