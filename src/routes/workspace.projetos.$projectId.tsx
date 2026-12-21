import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  AlertTriangle,
  ExternalLink,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  listWorkspaceProjects,
  updateWorkspaceProject,
} from "@/services/task-projects-and-inbox.functions";
import { listWorkspaceTasks } from "@/services/tasks.functions";
import { ContextualMetricsDashboard } from "@/components/workspace/metrics/ContextualMetricsDashboard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/workspace/projetos/$projectId")({
  loader: async () => {
    const store = await ensureWorkspaceStoreSettings().catch(() => null);
    return { store };
  },
  component: WorkspaceProjectDetailHubPage,
});

type ProjectHubTab = "overview" | "tasks" | "metrics";

function WorkspaceProjectDetailHubPage() {
  const { projectId } = Route.useParams();
  const { store } = Route.useLoaderData() as { store: any };
  const storeId: string = store?.id || "";
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<ProjectHubTab>("overview");
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "paused" | "completed" | "archived">(
    "active",
  );

  const { data: projects = [], isLoading: loadingProj } = useQuery({
    queryKey: ["workspace-projects", storeId, true],
    enabled: Boolean(storeId),
    queryFn: () =>
      listWorkspaceProjects({
        data: { store_id: storeId, include_archived: true },
      }),
  });

  const project = useMemo(
    () => projects.find((p) => p.id === projectId) || null,
    [projects, projectId],
  );

  const { data: tasksData, isLoading: loadingTasks } = useQuery({
    queryKey: ["workspace-project-tasks", storeId, projectId],
    enabled: Boolean(storeId && projectId),
    queryFn: () =>
      listWorkspaceTasks({
        data: { store_id: storeId, limit: 500 } as any,
      }).catch(() => [] as any[]),
  });

  const projectTasks = useMemo(() => {
    const list = Array.isArray(tasksData) ? tasksData : (tasksData as any)?.items || [];
    return list.filter((t: any) => t?.project_id === projectId && t.status !== "archived");
  }, [tasksData, projectId]);

  const stats = useMemo(() => {
    const now = Date.now();
    const total = projectTasks.length;
    const done = projectTasks.filter((t: any) => t.status === "done").length;
    const open = total - done;
    const overdue = projectTasks.filter(
      (t: any) => t.status !== "done" && t.due_date && new Date(t.due_date).getTime() < now,
    ).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, open, overdue, pct };
  }, [projectTasks]);

  const updateMutation = useMutation({
    mutationFn: () =>
      updateWorkspaceProject({
        data: {
          store_id: storeId,
          project_id: projectId,
          name: editName.trim(),
          description: editDesc.trim() || null,
          status: editStatus,
        },
      }),
    onSuccess: () => {
      toast.success("Projeto atualizado.");
      setEditOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar projeto."),
  });

  const openEdit = () => {
    if (!project) return;
    setEditName(project.name);
    setEditDesc(project.description || "");
    setEditStatus((project.status as any) || "active");
    setEditOpen(true);
  };

  if (loadingProj) {
    return (
      <div className="px-0 sm:px-4 py-6 max-w-7xl mx-auto space-y-4">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="px-0 sm:px-4 py-12 max-w-3xl mx-auto text-center space-y-4">
        <FolderKanban className="size-10 text-muted-foreground mx-auto" />
        <h1 className="text-lg font-bold text-foreground">Projeto não encontrado</h1>
        <Button asChild variant="outline" className="h-11 sm:h-9 rounded-xl">
          <Link to="/workspace/projetos">Voltar para Projetos</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="px-0 sm:px-4 py-4 sm:py-6 space-y-6 max-w-7xl mx-auto pb-32 pb-safe">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <Link
            to="/workspace/projetos"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            <span>Projetos</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
              {project.name}
            </h1>
            <Badge variant={project.status === "active" ? "default" : "secondary"}>
              {project.status === "active"
                ? "Ativo"
                : project.status === "paused"
                  ? "Pausado"
                  : project.status === "completed"
                    ? "Concluído"
                    : "Arquivado"}
            </Badge>
          </div>
          {project.description && (
            <p className="text-xs text-muted-foreground max-w-2xl">{project.description}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openEdit}
            className="h-11 sm:h-9 rounded-xl gap-2 text-xs font-semibold"
          >
            <Settings2 className="size-4" />
            <span>Configurar</span>
          </Button>
          <Button asChild size="sm" className="h-11 sm:h-9 rounded-xl gap-2 text-xs font-semibold">
            <Link to="/workspace/tarefas" search={{ projectId } as any}>
              <ExternalLink className="size-4" />
              <span>Abrir Kanban</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Abas */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-waesy">
        {[
          { id: "overview" as const, label: "Visão Geral", icon: FolderKanban },
          { id: "tasks" as const, label: `Tarefas (${stats.total})`, icon: ClipboardList },
          { id: "metrics" as const, label: "Métricas", icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 h-11 sm:h-9 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-muted/40 space-y-1">
              <span className="text-xs text-muted-foreground">Progresso</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-primary">
                {stats.pct}%
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-muted/40 space-y-1">
              <span className="text-xs text-muted-foreground">Em aberto</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {stats.open}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-muted/40 space-y-1">
              <span className="text-xs text-muted-foreground">Concluídas</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-success">
                {stats.done}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-muted/40 space-y-1">
              <span className="text-xs text-muted-foreground">Atrasadas</span>
              <div
                className={`text-2xl font-bold font-mono tabular-nums ${
                  stats.overdue > 0 ? "text-destructive" : "text-foreground"
                }`}
              >
                {stats.overdue}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-muted/30 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-foreground">Andamento das Entregas</span>
              <span className="font-mono tabular-nums text-muted-foreground">
                {stats.done}/{stats.total}
              </span>
            </div>
            <div className="h-3 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
            {project.due_date && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Calendar className="size-3.5" />
                Prazo alvo: {new Date(project.due_date).toLocaleDateString("pt-BR")}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-3">
          {loadingTasks ? (
            <Skeleton className="h-48 rounded-2xl" />
          ) : projectTasks.length === 0 ? (
            <div className="p-8 rounded-2xl bg-muted/30 text-center space-y-3">
              <ClipboardList className="size-8 text-muted-foreground mx-auto" />
              <p className="text-sm font-semibold text-foreground">
                Nenhuma tarefa vinculada ainda
              </p>
              <Button asChild size="sm" className="h-11 sm:h-9 rounded-xl">
                <Link to="/workspace/tarefas" search={{ projectId } as any}>
                  Criar Tarefas no Kanban
                </Link>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card overflow-hidden">
              {projectTasks.map((t: any) => {
                const isOverdue =
                  t.status !== "done" &&
                  t.due_date &&
                  new Date(t.due_date).getTime() < Date.now();
                return (
                  <Link
                    key={t.id}
                    to="/workspace/tarefas"
                    search={{ taskId: t.id, projectId } as any}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {t.status === "done" ? (
                        <CheckCircle2 className="size-4 text-success shrink-0" />
                      ) : isOverdue ? (
                        <AlertTriangle className="size-4 text-destructive shrink-0" />
                      ) : (
                        <ClipboardList className="size-4 text-muted-foreground shrink-0" />
                      )}
                      <span
                        className={`text-sm font-medium truncate ${
                          t.status === "done"
                            ? "line-through text-muted-foreground"
                            : "text-foreground"
                        }`}
                      >
                        {t.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.due_date && (
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            isOverdue ? "text-destructive font-semibold" : "text-muted-foreground"
                          }`}
                        >
                          {new Date(t.due_date).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {t.status}
                      </Badge>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "metrics" && (
        <ContextualMetricsDashboard
          module="tarefas"
          projectId={projectId}
          showFullPageLink
        />
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md pt-safe-modal">
          <DialogHeader>
            <DialogTitle>Configurar Projeto</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-proj-name">Nome</Label>
              <Input
                id="edit-proj-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-11 rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-proj-desc">Descrição</Label>
              <Textarea
                id="edit-proj-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                rows={3}
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-proj-status">Status</Label>
              <select
                id="edit-proj-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as any)}
                className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="active">Ativo</option>
                <option value="paused">Pausado</option>
                <option value="completed">Concluído</option>
                <option value="archived">Arquivado</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditOpen(false)}
              className="h-11 sm:h-9 rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={editName.trim().length < 2 || updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
              className="h-11 sm:h-9 rounded-xl"
            >
              {updateMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
