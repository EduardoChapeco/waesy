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
  Zap,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  createWorkspaceProject,
  listWorkspaceProjects,
  updateWorkspaceProject,
} from "@/services/task-projects-and-inbox.functions";
import { listWorkspaceTasks } from "@/services/tasks.functions";
import { ContextualMetricsSheet } from "@/components/workspace/metrics/ContextualMetricsDashboard";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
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

const STATUS_FILTERS = [
  { id: "all", label: "Todos" },
  { id: "active", label: "Ativos" },
  { id: "paused", label: "Pausados" },
  { id: "completed", label: "Concluídos" },
  { id: "archived", label: "Arquivados" },
] as const;

const STATUS_META: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  active: { label: "Ativo", variant: "default" },
  paused: { label: "Pausado", variant: "secondary" },
  completed: { label: "Concluído", variant: "outline" },
  archived: { label: "Arquivado", variant: "outline" },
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
  const [newDueDate, setNewDueDate] = useState("");

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["workspace-projects", storeId, true],
    enabled: Boolean(storeId),
    queryFn: () =>
      listWorkspaceProjects({
        data: { store_id: storeId, include_archived: true },
      }),
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["workspace-projects-tasks-summary", storeId],
    enabled: Boolean(storeId),
    queryFn: () =>
      listWorkspaceTasks({
        data: { store_id: storeId, limit: 1000 } as any,
      }).catch(() => [] as any[]),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createWorkspaceProject({
        data: {
          store_id: storeId,
          name: newName.trim(),
          description: newDesc.trim() || null,
          due_date: newDueDate || null,
          color_token: "primary",
          icon: "folder",
        },
      }),
    onSuccess: (created) => {
      toast.success("Projeto criado.");
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setNewDueDate("");
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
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
    const list = Array.isArray(tasks) ? tasks : (tasks as any)?.items || [];
    const now = Date.now();
    for (const t of list) {
      if (!t?.project_id || t.status === "archived" || t.status === "cancelled") continue;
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
  }, [tasks]);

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

  const upcomingTasks = useMemo(() => {
    const list = Array.isArray(tasks) ? tasks : (tasks as any)?.items || [];
    const now = Date.now();
    return list
      .filter((t: any) => t && t.status !== "done" && t.status !== "archived" && t.status !== "cancelled")
      .sort((a: any, b: any) => {
        const ta = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      })
      .slice(0, 6)
      .map((t: any) => ({
        ...t,
        isOverdue: Boolean(t.due_date && new Date(t.due_date).getTime() < now),
      }));
  }, [tasks]);

  const summary = useMemo(() => {
    const activeCount = projects.filter((p) => p.status === "active").length;
    const pausedCount = projects.filter((p) => p.status === "paused").length;
    const completedCount = projects.filter((p) => p.status === "completed").length;
    const archivedCount = projects.filter((p) => p.status === "archived").length;
    let openTasks = 0;
    let overdueTasks = 0;
    taskStatsByProject.forEach((s) => {
      openTasks += s.open;
      overdueTasks += s.overdue;
    });
    return { activeCount, pausedCount, completedCount, archivedCount, openTasks, overdueTasks };
  }, [projects, taskStatsByProject]);

  return (
    <div className="w-full px-0 sm:px-4 md:px-0 space-y-6 pb-32 pb-safe animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Projetos"
        tabs={[
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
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
          {
            label: "Tarefas / Kanban",
            icon: ClipboardList,
            onClick: () => void navigate({ to: "/workspace/tarefas" }),
          },
          {
            label: "Automações",
            icon: Zap,
            onClick: () => void navigate({ to: "/workspace/automacoes", search: { contexto: "crm" } as any }),
          },
        ]}
      />

      {/* Faixa KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Ativos</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-primary">
            {summary.activeCount}
          </div>
        </div>
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Tarefas em aberto</span>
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
          {/* Próximas Tarefas Reais */}
          <div className="lg:col-span-2 rounded-lg border border-border/70 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">Próximas Tarefas</h2>
              </div>
              <Button asChild variant="ghost" size="sm" className="h-11 text-xs font-semibold">
                <Link to="/workspace/tarefas">Ver todas</Link>
              </Button>
            </div>
            {upcomingTasks.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <ClipboardList className="size-8 text-muted-foreground/40 mx-auto" />
                <p className="text-xs text-muted-foreground">
                  Nenhuma tarefa pendente registrada no momento.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {upcomingTasks.map((t: any) => (
                  <Link
                    key={t.id}
                    to="/workspace/tarefas"
                    search={{ taskId: t.id, projectId: t.project_id } as any}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-muted/30 px-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {t.isOverdue ? (
                        <AlertTriangle className="size-4 text-destructive shrink-0" />
                      ) : (
                        <ClipboardList className="size-4 text-muted-foreground shrink-0" />
                      )}
                      <span className="text-sm font-medium text-foreground truncate">{t.title}</span>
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
                        {t.status}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Atalhos Rápidos */}
          <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
            <h2 className="text-sm font-bold text-foreground">Atalhos Rápidos</h2>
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
                asChild
                variant="outline"
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <Link to="/workspace/tarefas">
                  <ClipboardList className="size-4 text-primary" />
                  <span>Abrir Kanban & Tarefas</span>
                </Link>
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
                asChild
                variant="outline"
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <Link to="/workspace/automacoes" search={{ contexto: "crm" } as any}>
                  <Zap className="size-4 text-primary" />
                  <span>Automações de Fluxo</span>
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMetricsOpen(true)}
                className="h-11 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <BarChart3 className="size-4 text-primary" />
                <span>Métricas de Entrega</span>
              </Button>
            </div>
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
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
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
