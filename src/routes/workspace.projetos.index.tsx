import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  AlertTriangle,
  Calendar,
  ArrowUpRight,
  Archive,
  Clock,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  createWorkspaceProject,
  listWorkspaceProjects,
  updateWorkspaceProject,
} from "@/services/task-projects-and-inbox.functions";
import { listWorkspaceTasks } from "@/services/tasks.functions";
import {
  PROJECT_STATUS_LABELS,
  PROJECT_TYPE_LABELS,
  PROJECT_VISIBILITY_LABELS,
  STATUS_LABELS,
  type WorkspaceProjectType,
  type WorkspaceProjectVisibility,
} from "@/components/tasks/task-types";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { ContextualMetricsSheet } from "@/components/workspace/metrics/ContextualMetricsDashboard";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ErrorState } from "@/components/state/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/workspace/projetos/")({
  loader: async () => {
    const store = await ensureWorkspaceStoreSettings().catch(() => null);
    return { store };
  },
  component: WorkspaceProjectsSuperModulePage,
});

const STATUS_META: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  active: { label: PROJECT_STATUS_LABELS.active, variant: "default" },
  paused: { label: PROJECT_STATUS_LABELS.paused, variant: "secondary" },
  completed: { label: PROJECT_STATUS_LABELS.completed, variant: "outline" },
  archived: { label: PROJECT_STATUS_LABELS.archived, variant: "outline" },
};

function WorkspaceProjectsSuperModulePage() {
  const { store } = Route.useLoaderData() as { store: any };
  const storeId: string = store?.id || "";
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState<WorkspaceProjectType>("internal");
  const [newVisibility, setNewVisibility] = useState<WorkspaceProjectVisibility>("store");
  const [newBudget, setNewBudget] = useState("");
  const [newStartDate, setNewStartDate] = useState("");
  const [newDueDate, setNewDueDate] = useState("");

  const {
    data: projects = [],
    isLoading,
    isError: isProjectsError,
    error: projectsError,
    refetch: refetchProjects,
  } = useQuery({
    queryKey: ["workspace-projects", storeId, true],
    enabled: Boolean(storeId),
    queryFn: () =>
      listWorkspaceProjects({
        data: { store_id: storeId, include_archived: true },
      }),
  });

  // Estritamente tarefas vinculadas a projetos (project_id IS NOT NULL)
  const {
    data: linkedTasks = [],
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ["workspace-projects-linked-tasks", storeId],
    enabled: Boolean(storeId),
    queryFn: () =>
      listWorkspaceTasks({
        data: { store_id: storeId, scope: "project_only", limit: 1000 },
      }),
  });

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) map.set(p.id, p.name);
    return map;
  }, [projects]);

  const createMutation = useMutation({
    mutationFn: () => {
      const budgetCents = newBudget.trim() ? parseReaisToCents(newBudget) : 0;
      if (newBudget.trim() && (budgetCents === null || budgetCents < 0)) {
        throw new Error("Informe um orçamento válido.");
      }
      return createWorkspaceProject({
        data: {
          store_id: storeId,
          name: newName.trim(),
          description: newDesc.trim() || null,
          project_type: newType,
          visibility: newVisibility,
          budget_cents: budgetCents ?? 0,
          start_date: newStartDate || null,
          due_date: newDueDate || null,
          color_token: "primary",
          icon: "folder",
        },
      });
    },
    onSuccess: (created) => {
      toast.success("Projeto criado.");
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setNewType("internal");
      setNewVisibility("store");
      setNewBudget("");
      setNewStartDate("");
      setNewDueDate("");
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-projects-linked-tasks", storeId] });
      if (created?.id) {
        navigate({ to: "/workspace/projetos/$projectId", params: { projectId: created.id } });
      }
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao criar projeto."),
  });

  const archiveMutation = useMutation({
    mutationFn: (projectId: string) =>
      updateWorkspaceProject({
        data: { store_id: storeId, project_id: projectId, status: "archived" },
      }),
    onSuccess: () => {
      toast.success("Projeto arquivado.");
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao arquivar projeto."),
  });

  const taskStatsByProject = useMemo(() => {
    const map = new Map<string, { total: number; done: number; overdue: number; open: number }>();
    const list = Array.isArray(linkedTasks) ? linkedTasks : [];
    const now = Date.now();
    for (const t of list) {
      if (!t?.project_id || t.status === "archived") continue;
      const curr = map.get(t.project_id) || { total: 0, done: 0, overdue: 0, open: 0 };
      curr.total += 1;
      if (t.status === "done") curr.done += 1;
      else {
        curr.open += 1;
        if (t.due_date && new Date(t.due_date).getTime() < now) curr.overdue += 1;
      }
      map.set(t.project_id, curr);
    }
    return map;
  }, [linkedTasks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (activeTab !== "all" && activeTab !== "dashboard" && p.status !== activeTab) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        String(p.description || "").toLowerCase().includes(q)
      );
    });
  }, [projects, search, activeTab]);

  // Estritamente entregas vinculadas a um projeto existente
  const upcomingProjectDeliverables = useMemo(() => {
    const list = Array.isArray(linkedTasks) ? linkedTasks : [];
    const now = Date.now();
    return list
      .filter(
        (t: any) =>
          Boolean(t?.project_id) &&
          projectNameById.has(t.project_id) &&
          t.status !== "done" &&
          t.status !== "archived",
      )
      .sort((a: any, b: any) => {
        const ta = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      })
      .slice(0, 6)
      .map((t: any) => ({
        ...t,
        projectName: projectNameById.get(t.project_id) || "Projeto",
        isOverdue: Boolean(t.due_date && new Date(t.due_date).getTime() < now),
      }));
  }, [linkedTasks, projectNameById]);

  const activeProjectsOverview = useMemo(
    () => projects.filter((p) => p.status === "active").slice(0, 4),
    [projects],
  );

  const summary = useMemo(() => {
    const activeCount = projects.filter((p) => p.status === "active").length;
    const pausedCount = projects.filter((p) => p.status === "paused").length;
    const completedCount = projects.filter((p) => p.status === "completed").length;
    const archivedCount = projects.filter((p) => p.status === "archived").length;
    let openTasks = 0;
    let overdueTasks = 0;
    let totalBudgetCents = 0;
    for (const p of projects) {
      if (p.status !== "archived") {
        totalBudgetCents += Number(p.budget_cents || 0);
      }
    }
    taskStatsByProject.forEach((s) => {
      openTasks += s.open;
      overdueTasks += s.overdue;
    });
    return {
      activeCount,
      pausedCount,
      completedCount,
      archivedCount,
      openTasks,
      overdueTasks,
      totalBudgetCents,
    };
  }, [projects, taskStatsByProject]);

  if (isProjectsError || isTasksError) {
    return (
      <div className="mx-auto max-w-2xl py-16 px-4">
        <ErrorState
          title="Erro ao carregar projetos"
          description={
            (projectsError instanceof Error ? projectsError.message : null) ||
            (tasksError instanceof Error ? tasksError.message : null) ||
            "Não foi possível carregar o portfólio de projetos."
          }
          onRetry={() => {
            void refetchProjects();
            void refetchTasks();
          }}
        />
      </div>
    );
  }

  return (
    <div className="w-full px-0 sm:px-4 md:px-0 space-y-6 pb-32 pb-safe animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Projetos"
        tabs={[
          { id: "dashboard", label: "Portfólio", icon: BarChart3 },
          { id: "all", label: "Todos", count: projects.length },
          { id: "active", label: "Ativos", count: summary.activeCount },
          { id: "paused", label: "Pausados", count: summary.pausedCount },
          { id: "completed", label: "Concluídos", count: summary.completedCount },
          { id: "archived", label: "Arquivados", count: summary.archivedCount },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchValue={activeTab !== "dashboard" ? search : undefined}
        onSearchChange={activeTab !== "dashboard" ? setSearch : undefined}
        searchPlaceholder="Buscar projeto..."
        primaryAction={{
          label: "Novo Projeto",
          icon: Plus,
          onClick: () => setCreateOpen(true),
        }}
        secondaryActions={[
          {
            label: "Métricas",
            icon: BarChart3,
            onClick: () => setMetricsOpen(true),
          },
        ]}
      />

      {/* Faixa KPI do Portfólio */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Projetos ativos</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-primary">
            {summary.activeCount}
          </div>
        </div>
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Entregas em aberto</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
            {summary.openTasks}
          </div>
        </div>
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Entregas atrasadas</span>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              summary.overdueTasks > 0 ? "text-destructive" : "text-foreground"
            }`}
          >
            {summary.overdueTasks}
          </div>
        </div>
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Concluídos</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-success">
            {summary.completedCount}
          </div>
        </div>
      </div>

      {activeTab === "dashboard" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {/* Projetos em Andamento */}
            <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderKanban className="size-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Saúde do Portfólio</h2>
                </div>
                {projects.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("all")}
                    className="h-11 sm:h-9 text-xs font-semibold"
                  >
                    Ver todos
                  </Button>
                )}
              </div>

              {isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 rounded-lg" />
                  <Skeleton className="h-14 rounded-lg" />
                </div>
              ) : activeProjectsOverview.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <FolderKanban className="size-8 text-muted-foreground/40 mx-auto" />
                  <p className="text-xs font-medium text-foreground">
                    Nenhum projeto ativo no momento
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Crie um projeto para agrupar entregas, equipe, orçamento e cronograma.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {activeProjectsOverview.map((proj) => {
                    const st = taskStatsByProject.get(proj.id) || {
                      total: proj.total_tasks || 0,
                      done: proj.done_tasks || 0,
                      overdue: proj.overdue_tasks || 0,
                      open: proj.open_tasks || 0,
                    };
                    const pct = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0;
                    const typeLabel =
                      PROJECT_TYPE_LABELS[proj.project_type || "internal"] || "Interno";
                    return (
                      <Link
                        key={proj.id}
                        to="/workspace/projetos/$projectId"
                        params={{ projectId: proj.id }}
                        className="py-3 flex flex-col gap-2 hover:bg-muted/30 px-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold text-foreground truncate">
                              {proj.name}
                            </span>
                            <Badge variant="outline" className="text-3xs shrink-0">
                              {typeLabel}
                            </Badge>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-foreground shrink-0">
                            {st.done}/{st.total} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Entregas Vinculadas a Projetos */}
            <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="size-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Entregas de Projetos</h2>
                </div>
                <span className="text-xs text-muted-foreground font-mono">
                  Apenas vinculadas
                </span>
              </div>
              {upcomingProjectDeliverables.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <ClipboardList className="size-8 text-muted-foreground/40 mx-auto" />
                  <p className="text-xs text-muted-foreground">
                    Nenhuma entrega vinculada a projetos pendente no momento.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {upcomingProjectDeliverables.map((t: any) => (
                    <Link
                      key={t.id}
                      to="/workspace/projetos/$projectId"
                      params={{ projectId: t.project_id }}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-muted/30 px-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        {t.isOverdue ? (
                          <AlertTriangle className="size-4 text-destructive shrink-0" />
                        ) : (
                          <ClipboardList className="size-4 text-muted-foreground shrink-0" />
                        )}
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-foreground truncate block">
                            {t.title}
                          </span>
                          <span className="text-2xs text-muted-foreground truncate block">
                            {t.projectName}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {t.due_date && (
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              t.isOverdue ? "text-destructive font-semibold" : "text-muted-foreground"
                            }`}
                          >
                            {new Date(t.due_date).toLocaleDateString("pt-BR")}
                          </span>
                        )}
                        <Badge variant="outline" className="text-xs">
                          {STATUS_LABELS[t.status as keyof typeof STATUS_LABELS] || t.status}
                        </Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Ações do Portfólio */}
          <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-foreground">Ações do Portfólio</h2>
            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(true)}
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <Plus className="size-4 text-primary" />
                <span>Criar Novo Projeto</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveTab("active")}
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <FolderKanban className="size-4 text-primary" />
                <span>Ver Projetos Ativos ({summary.activeCount})</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveTab("paused")}
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <Clock className="size-4 text-muted-foreground" />
                <span>Projetos Pausados ({summary.pausedCount})</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMetricsOpen(true)}
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <BarChart3 className="size-4 text-primary" />
                <span>Métricas do Portfólio</span>
              </Button>
            </div>
            {summary.totalBudgetCents > 0 && (
              <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs">
                <span className="text-muted-foreground inline-flex items-center gap-1">
                  <Wallet className="size-3.5" />
                  Orçamento total
                </span>
                <span className="font-mono font-bold text-foreground">
                  {formatMoney(summary.totalBudgetCents)}
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-end">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 shrink-0">
              <button
                type="button"
                aria-label="Visualização em grade"
                onClick={() => setViewMode("grid")}
                className={`size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-lg flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  viewMode === "grid" ? "bg-background text-foreground" : "text-muted-foreground"
                }`}
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Visualização em lista"
                onClick={() => setViewMode("list")}
                className={`size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-lg flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  viewMode === "list" ? "bg-background text-foreground" : "text-muted-foreground"
                }`}
              >
                <List className="size-4" />
              </button>
            </div>
          </div>

          {/* Lista / Grade de Projetos */}
          {isLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-40 rounded-lg" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 rounded-lg bg-muted/30 text-center space-y-3">
              <FolderKanban className="size-10 text-muted-foreground mx-auto" />
              <p className="text-sm font-semibold text-foreground">Nenhum projeto encontrado</p>
              <p className="text-xs text-muted-foreground">
                Crie seu primeiro projeto para organizar tarefas, prazos e entregas.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateOpen(true)}
                className="h-11 sm:h-9 rounded-lg gap-2"
              >
                <Plus className="size-4" />
                <span>Criar Projeto</span>
              </Button>
            </div>
          ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((project) => {
            const st = taskStatsByProject.get(project.id) || {
              total: 0,
              done: 0,
              overdue: 0,
              open: 0,
            };
            const pct = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0;
            const meta = STATUS_META[project.status] || STATUS_META.active;
            return (
              <div
                key={project.id}
                className="p-5 rounded-2xl border border-border/60 bg-card flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to="/workspace/projetos/$projectId"
                        params={{ projectId: project.id }}
                        className="text-base font-bold text-foreground hover:text-primary transition-colors truncate block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                      >
                        {project.name}
                      </Link>
                      {project.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {project.description}
                        </p>
                      )}
                    </div>
                    <Badge variant={meta.variant} className="shrink-0 text-xs">
                      {meta.label}
                    </Badge>
                  </div>

                  {/* Progresso */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground flex items-center gap-2">
                        <CheckCircle2 className="size-3.5 text-success" />
                        {st.done}/{st.total} tarefas concluídas
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-foreground">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {project.project_type && (
                      <Badge variant="outline" className="text-3xs">
                        {PROJECT_TYPE_LABELS[project.project_type] || project.project_type}
                      </Badge>
                    )}
                    {typeof project.members_count === "number" && project.members_count > 0 && (
                      <span className="flex items-center gap-1 font-mono tabular-nums">
                        <Users className="size-3.5" />
                        {project.members_count}
                      </span>
                    )}
                    {project.due_date && (
                      <span className="flex items-center gap-1 font-mono tabular-nums">
                        <Calendar className="size-3.5" />
                        {new Date(project.due_date).toLocaleDateString("pt-BR")}
                      </span>
                    )}
                    {st.overdue > 0 && (
                      <span className="flex items-center gap-1 text-destructive font-semibold">
                        <AlertTriangle className="size-3.5" />
                        {st.overdue} atrasada(s)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {project.status !== "archived" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Arquivar ${project.name}`}
                        onClick={() => archiveMutation.mutate(project.id)}
                        className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg text-muted-foreground hover:text-foreground"
                      >
                        <Archive className="size-4" />
                      </Button>
                    )}
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-xl gap-2 text-xs font-semibold"
                    >
                      <Link
                        to="/workspace/projetos/$projectId"
                        params={{ projectId: project.id }}
                      >
                        <span>Abrir Hub</span>
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card overflow-hidden">
          {filtered.map((project) => {
            const st = taskStatsByProject.get(project.id) || {
              total: 0,
              done: 0,
              overdue: 0,
              open: 0,
            };
            const pct = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0;
            const meta = STATUS_META[project.status] || STATUS_META.active;
            return (
              <Link
                key={project.id}
                to="/workspace/projetos/$projectId"
                params={{ projectId: project.id }}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground truncate">
                      {project.name}
                    </span>
                    <Badge variant={meta.variant} className="text-xs">
                      {meta.label}
                    </Badge>
                  </div>
                  {project.description && (
                    <p className="text-xs text-muted-foreground truncate mt-1">
                      {project.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0">
                  <span className="text-muted-foreground">
                    {st.done}/{st.total} ({pct}%)
                  </span>
                  {st.overdue > 0 && (
                    <span className="text-destructive font-semibold">{st.overdue} atras.</span>
                  )}
                  <ArrowUpRight className="size-4 text-muted-foreground" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Sheet de Métricas Contextuais */}
      <ContextualMetricsSheet
        open={metricsOpen}
        onOpenChange={setMetricsOpen}
        module="projetos"
      />

      {/* Modal de Novo Projeto */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md pt-safe-modal">
          <DialogHeader>
            <DialogTitle>Novo Projeto</DialogTitle>
            <DialogDescription>
              Organize tarefas, metas, documentos e métricas em um único hub.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="proj-name">Nome do projeto</Label>
              <Input
                id="proj-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Lançamento Q1 2027"
                className="h-11 rounded-xl"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="proj-desc">Descrição (opcional)</Label>
              <Textarea
                id="proj-desc"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Objetivo e escopo do projeto..."
                rows={3}
                className="rounded-xl"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="proj-type">Tipo</Label>
                <select
                  id="proj-type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as WorkspaceProjectType)}
                  className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(PROJECT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="proj-visibility">Visibilidade</Label>
                <select
                  id="proj-visibility"
                  value={newVisibility}
                  onChange={(e) => setNewVisibility(e.target.value as WorkspaceProjectVisibility)}
                  className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(PROJECT_VISIBILITY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="proj-budget">Orçamento previsto (R$, opcional)</Label>
              <Input
                id="proj-budget"
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                placeholder="0,00"
                className="h-11 rounded-xl font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="proj-start">Início (opcional)</Label>
                <Input
                  id="proj-start"
                  type="date"
                  value={newStartDate}
                  onChange={(e) => setNewStartDate(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="proj-due">Prazo alvo (opcional)</Label>
                <Input
                  id="proj-due"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              className="h-11 sm:h-9 rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={newName.trim().length < 2 || createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className="h-11 sm:h-9 rounded-xl"
            >
              {createMutation.isPending ? "Criando..." : "Criar Projeto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
