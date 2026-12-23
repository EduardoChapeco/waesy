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
  Users,
  Wallet,
  MessageSquare,
  Plus,
  Trash2,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  addProjectBudgetEntry,
  convertProjectMessageToTask,
  createProjectTask,
  deleteProjectBudgetEntry,
  linkTaskToProject,
  listProjectBudgetEntries,
  listProjectMembers,
  listProjectMessages,
  listStoreProjectMemberCandidates,
  listWorkspaceProjects,
  removeProjectMember,
  sendProjectMessage,
  updateWorkspaceProject,
  upsertProjectMember,
} from "@/services/task-projects-and-inbox.functions";
import {
  PROJECT_STATUS_LABELS,
  PROJECT_TYPE_LABELS,
  PROJECT_VISIBILITY_LABELS,
  STATUS_LABELS,
  type WorkspaceProjectType,
  type WorkspaceProjectVisibility,
} from "@/components/tasks/task-types";
import { ErrorState } from "@/components/state/states";
import { formatMoney, parseReaisToCents } from "@/lib/money";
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

type ProjectHubTab = "overview" | "tasks" | "team" | "budget" | "chat" | "metrics";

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
  const [editType, setEditType] = useState<WorkspaceProjectType>("internal");
  const [editVisibility, setEditVisibility] = useState<WorkspaceProjectVisibility>("store");
  const [editBudget, setEditBudget] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  // Quick task & link state
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDueDate, setNewTaskDueDate] = useState("");
  const [selectedStandaloneTaskId, setSelectedStandaloneTaskId] = useState("");
  // Team state
  const [newMemberId, setNewMemberId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<"owner" | "manager" | "member" | "viewer">("member");
  const [newMemberAlloc, setNewMemberAlloc] = useState("100");
  // Budget state
  const [budgetType, setBudgetType] = useState<"investment" | "expense" | "revenue">("expense");
  const [budgetDesc, setBudgetDesc] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetCategory, setBudgetCategory] = useState("geral");
  // Chat state
  const [chatText, setChatText] = useState("");

  const {
    data: projects = [],
    isLoading: loadingProj,
    isError: isProjError,
    error: projError,
    refetch: refetchProjects,
  } = useQuery({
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

  // Estritamente tarefas vinculadas a ESTE projeto
  const {
    data: projectTasksData = [],
    isLoading: loadingTasks,
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ["workspace-project-tasks", storeId, projectId],
    enabled: Boolean(storeId && projectId),
    queryFn: () =>
      listWorkspaceTasks({
        data: { store_id: storeId, project_id: projectId, scope: "project_only", limit: 500 },
      }),
  });

  // Tarefas avulsas (sem projeto) apenas para vincular sob demanda
  const { data: standaloneTasks = [] } = useQuery({
    queryKey: ["workspace-standalone-tasks-picker", storeId],
    enabled: Boolean(storeId && tab === "tasks"),
    queryFn: () =>
      listWorkspaceTasks({
        data: { store_id: storeId, scope: "standalone", limit: 200 },
      }),
  });

  const { data: projectMembers = [], isError: isMembersError, error: membersError } = useQuery({
    queryKey: ["workspace-project-members", storeId, projectId],
    enabled: Boolean(storeId && projectId && (tab === "team" || tab === "overview")),
    queryFn: () => listProjectMembers({ data: { store_id: storeId, project_id: projectId } }),
  });

  const { data: memberCandidates = [] } = useQuery({
    queryKey: ["workspace-project-member-candidates", storeId],
    enabled: Boolean(storeId && tab === "team"),
    queryFn: () => listStoreProjectMemberCandidates({ data: { store_id: storeId } }),
  });

  const { data: budgetEntries = [], isError: isBudgetError, error: budgetError } = useQuery({
    queryKey: ["workspace-project-budget", storeId, projectId],
    enabled: Boolean(storeId && projectId && (tab === "budget" || tab === "overview")),
    queryFn: () => listProjectBudgetEntries({ data: { store_id: storeId, project_id: projectId } }),
  });

  const { data: projectMessages = [], isError: isChatError, error: chatError } = useQuery({
    queryKey: ["workspace-project-messages", storeId, projectId],
    enabled: Boolean(storeId && projectId && tab === "chat"),
    queryFn: () => listProjectMessages({ data: { store_id: storeId, project_id: projectId } }),
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      createProjectTask({
        data: {
          store_id: storeId,
          project_id: projectId,
          title: newTaskTitle.trim(),
          due_date: newTaskDueDate || null,
        },
      }),
    onSuccess: () => {
      toast.success("Entrega criada no projeto.");
      setNewTaskTitle("");
      setNewTaskDueDate("");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-tasks", storeId, projectId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-projects-linked-tasks", storeId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao criar entrega."),
  });

  const linkTaskMutation = useMutation({
    mutationFn: (params: { taskId: string; targetProjectId: string | null }) =>
      linkTaskToProject({
        data: {
          store_id: storeId,
          task_id: params.taskId,
          project_id: params.targetProjectId,
        },
      }),
    onSuccess: (_, vars) => {
      toast.success(
        vars.targetProjectId
          ? "Tarefa vinculada ao projeto."
          : "Tarefa desvinculada e mantida no módulo de Tarefas.",
      );
      setSelectedStandaloneTaskId("");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-tasks", storeId, projectId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-standalone-tasks-picker", storeId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-projects", storeId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-projects-linked-tasks", storeId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar vínculo da tarefa."),
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      upsertProjectMember({
        data: {
          store_id: storeId,
          project_id: projectId,
          profile_id: newMemberId,
          role: newMemberRole,
          allocation_pct: Math.max(0, Math.min(100, Number(newMemberAlloc) || 100)),
        },
      }),
    onSuccess: () => {
      toast.success("Colaborador alocado no projeto.");
      setNewMemberId("");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-members", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao adicionar colaborador."),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (profileId: string) =>
      removeProjectMember({ data: { store_id: storeId, project_id: projectId, profile_id: profileId } }),
    onSuccess: () => {
      toast.success("Colaborador removido do projeto.");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-members", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao remover colaborador."),
  });

  const addBudgetMutation = useMutation({
    mutationFn: () => {
      const cents = parseReaisToCents(budgetAmount);
      if (cents === null || cents <= 0) throw new Error("Informe um valor válido maior que zero.");
      return addProjectBudgetEntry({
        data: {
          store_id: storeId,
          project_id: projectId,
          entry_type: budgetType,
          category: budgetCategory.trim() || "geral",
          description: budgetDesc.trim(),
          amount_cents: cents,
        },
      });
    },
    onSuccess: () => {
      toast.success("Lançamento registrado no orçamento.");
      setBudgetDesc("");
      setBudgetAmount("");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-budget", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao registrar lançamento."),
  });

  const deleteBudgetMutation = useMutation({
    mutationFn: (entryId: string) =>
      deleteProjectBudgetEntry({ data: { store_id: storeId, project_id: projectId, entry_id: entryId } }),
    onSuccess: () => {
      toast.success("Lançamento removido.");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-budget", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao remover lançamento."),
  });

  const sendMessageMutation = useMutation({
    mutationFn: () =>
      sendProjectMessage({
        data: { store_id: storeId, project_id: projectId, body: chatText.trim() },
      }),
    onSuccess: () => {
      setChatText("");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-messages", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao enviar mensagem."),
  });

  const convertMsgMutation = useMutation({
    mutationFn: (messageId: string) =>
      convertProjectMessageToTask({ data: { store_id: storeId, project_id: projectId, message_id: messageId } }),
    onSuccess: (res) => {
      toast.success(res.alreadyExisted ? "Esta mensagem já está vinculada a uma tarefa." : "Tarefa criada a partir do chat!");
      queryClient.invalidateQueries({ queryKey: ["workspace-project-messages", storeId, projectId] });
      queryClient.invalidateQueries({ queryKey: ["workspace-project-tasks", storeId, projectId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao gerar tarefa."),
  });

  const budgetSummary = useMemo(() => {
    let investment = 0;
    let expense = 0;
    let revenue = 0;
    for (const e of budgetEntries as any[]) {
      const val = Math.max(0, Number(e.amount_cents || 0));
      if (e.entry_type === "investment") investment += val;
      else if (e.entry_type === "expense") expense += val;
      else if (e.entry_type === "revenue") revenue += val;
    }
    return { investment, expense, revenue, balance: investment + revenue - expense };
  }, [budgetEntries]);

  const projectTasks = useMemo(() => {
    const list = Array.isArray(projectTasksData) ? projectTasksData : [];
    return list.filter((t: any) => t?.project_id === projectId && t.status !== "archived");
  }, [projectTasksData, projectId]);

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
    mutationFn: () => {
      const parsedBudget = editBudget.trim() ? parseReaisToCents(editBudget) : 0;
      if (editBudget.trim() && (parsedBudget === null || parsedBudget < 0)) {
        throw new Error("Informe um orçamento válido.");
      }
      return updateWorkspaceProject({
        data: {
          store_id: storeId,
          project_id: projectId,
          name: editName.trim(),
          description: editDesc.trim() || null,
          status: editStatus,
          project_type: editType,
          visibility: editVisibility,
          budget_cents: parsedBudget ?? 0,
          start_date: editStartDate || null,
          due_date: editDueDate || null,
        },
      });
    },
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
    setEditType((project.project_type as WorkspaceProjectType) || "internal");
    setEditVisibility((project.visibility as WorkspaceProjectVisibility) || "store");
    setEditBudget(
      Number(project.budget_cents || 0) > 0
        ? (Number(project.budget_cents) / 100).toFixed(2).replace(".", ",")
        : "",
    );
    setEditStartDate(project.start_date ? project.start_date.slice(0, 10) : "");
    setEditDueDate(project.due_date ? project.due_date.slice(0, 10) : "");
    setEditOpen(true);
  };

  if (isProjError) {
    return (
      <div className="mx-auto max-w-2xl py-16 px-4">
        <ErrorState
          title="Erro ao carregar projeto"
          description={projError instanceof Error ? projError.message : "Não foi possível carregar este projeto."}
          onRetry={() => void refetchProjects()}
        />
      </div>
    );
  }

  if (loadingProj) {
    return (
      <div className="w-full px-0 sm:px-4 py-6 space-y-4">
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
    <div className="w-full px-0 sm:px-4 py-4 sm:py-6 space-y-6 pb-32 pb-safe">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <Link
            to="/workspace/projetos"
            className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            <span>Projetos</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
              {project.name}
            </h1>
            <Badge variant={project.status === "active" ? "default" : "secondary"}>
              {PROJECT_STATUS_LABELS[project.status] || project.status}
            </Badge>
            <Badge variant="outline" className="text-xs">
              {PROJECT_TYPE_LABELS[project.project_type || "internal"] || "Interno"}
            </Badge>
            <Badge variant="outline" className="text-xs">
              {PROJECT_VISIBILITY_LABELS[project.visibility || "store"] || "Toda a equipe"}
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
      <div className="flex flex-wrap items-center gap-2 pb-1">
        {[
          { id: "overview" as const, label: "Visão Geral", icon: FolderKanban },
          { id: "tasks" as const, label: `Tarefas (${stats.total})`, icon: ClipboardList },
          { id: "team" as const, label: "Equipe", icon: Users },
          { id: "budget" as const, label: "Orçamento", icon: Wallet },
          { id: "chat" as const, label: "Chat", icon: MessageSquare },
          { id: "metrics" as const, label: "Métricas", icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-4 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-1">
              <span className="text-xs text-muted-foreground">Equipe alocada</span>
              <div className="text-lg font-bold font-mono tabular-nums text-foreground">
                {(projectMembers as any[]).length || project.members_count || 0} membro(s)
              </div>
            </div>
            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-1">
              <span className="text-xs text-muted-foreground">Orçamento previsto</span>
              <div className="text-lg font-bold font-mono tabular-nums text-foreground">
                {formatMoney(Number(project.budget_cents || 0))}
              </div>
            </div>
            <div className="p-4 rounded-lg border border-border/70 bg-card space-y-1">
              <span className="text-xs text-muted-foreground">Gasto registrado</span>
              <div className="text-lg font-bold font-mono tabular-nums text-destructive">
                {formatMoney(budgetSummary.expense)}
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
                className="h-full rounded-full bg-primary"
                style={{ width: `${stats.pct}%` }}
              />
            </div>
            {project.due_date && (
              <p className="text-xs text-muted-foreground flex items-center gap-2">
                <Calendar className="size-3.5" />
                Prazo alvo: {new Date(project.due_date).toLocaleDateString("pt-BR")}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-4">
          {/* Criar tarefa já vinculada ou vincular tarefa avulsa existente */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-lg border border-border/70 bg-card p-4 space-y-2">
              <span className="text-xs font-bold text-foreground block">Nova tarefa neste projeto</span>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Título da entrega..."
                  className="h-11 sm:h-9 rounded-lg text-xs flex-1 min-w-44"
                />
                <Input
                  type="date"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  aria-label="Prazo da nova tarefa"
                  className="h-11 sm:h-9 rounded-lg text-xs w-36"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={newTaskTitle.trim().length < 2 || createTaskMutation.isPending}
                  onClick={() => createTaskMutation.mutate()}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-1"
                >
                  <Plus className="size-4" /> Criar
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-card p-4 space-y-2">
              <span className="text-xs font-bold text-foreground block">Vincular tarefa avulsa existente</span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Selecionar tarefa avulsa para vincular"
                  value={selectedStandaloneTaskId}
                  onChange={(e) => setSelectedStandaloneTaskId(e.target.value)}
                  className="flex-1 min-w-44 h-11 sm:h-9 rounded-lg border border-input bg-background px-3 text-xs"
                >
                  <option value="">Selecionar tarefa sem projeto...</option>
                  {(standaloneTasks as any[])
                    .filter((t) => t.status !== "archived")
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!selectedStandaloneTaskId || linkTaskMutation.isPending}
                  onClick={() =>
                    linkTaskMutation.mutate({
                      taskId: selectedStandaloneTaskId,
                      targetProjectId: projectId,
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold"
                >
                  Vincular
                </Button>
              </div>
            </div>
          </div>

          {isTasksError ? (
            <ErrorState
              title="Erro ao carregar tarefas do projeto"
              description={tasksError instanceof Error ? tasksError.message : "Tente novamente."}
              onRetry={() => void refetchTasks()}
            />
          ) : loadingTasks ? (
            <Skeleton className="h-48 rounded-2xl" />
          ) : projectTasks.length === 0 ? (
            <div className="p-8 rounded-2xl bg-muted/30 text-center space-y-2">
              <ClipboardList className="size-8 text-muted-foreground mx-auto" />
              <p className="text-sm font-semibold text-foreground">
                Nenhuma tarefa vinculada ainda
              </p>
              <p className="text-xs text-muted-foreground">
                Crie uma entrega acima ou vincule uma tarefa existente do módulo Tarefas.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card overflow-hidden">
              {projectTasks.map((t: any) => {
                const isOverdue =
                  t.status !== "done" &&
                  t.due_date &&
                  new Date(t.due_date).getTime() < Date.now();
                return (
                  <div
                    key={t.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-muted/40 transition-colors"
                  >
                    <Link
                      to="/workspace/tarefas"
                      search={{ taskId: t.id, projectId } as any}
                      className="flex items-center gap-3 min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                    >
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
                    </Link>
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
                        {STATUS_LABELS[t.status as keyof typeof STATUS_LABELS] || t.status}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={linkTaskMutation.isPending}
                        onClick={() =>
                          linkTaskMutation.mutate({
                            taskId: t.id,
                            targetProjectId: null,
                          })
                        }
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs text-muted-foreground hover:text-destructive"
                      >
                        Desvincular
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "team" && (
        <div className="space-y-4">
          {isMembersError && (
            <ErrorState
              title="Erro ao carregar equipe"
              description={membersError instanceof Error ? membersError.message : "Falha ao consultar membros."}
            />
          )}
          <div className="rounded-lg border border-border/70 bg-card p-4 flex flex-wrap items-end gap-3">
            <div className="space-y-1 flex-1 min-w-48">
              <Label htmlFor="proj-member-select" className="text-xs font-semibold">Colaborador</Label>
              <select
                id="proj-member-select"
                value={newMemberId}
                onChange={(e) => setNewMemberId(e.target.value)}
                className="w-full h-11 sm:h-9 rounded-lg border border-input bg-background px-3 text-xs"
              >
                <option value="">Selecionar membro da equipe...</option>
                {(memberCandidates as any[]).map((c) => (
                  <option key={c.profile_id} value={c.profile_id}>
                    {c.full_name} ({c.store_role})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 w-36">
              <Label htmlFor="proj-member-role" className="text-xs font-semibold">Permissão</Label>
              <select
                id="proj-member-role"
                value={newMemberRole}
                onChange={(e) => setNewMemberRole(e.target.value as any)}
                className="w-full h-11 sm:h-9 rounded-lg border border-input bg-background px-3 text-xs"
              >
                <option value="owner">Dono</option>
                <option value="manager">Gerente</option>
                <option value="member">Membro</option>
                <option value="viewer">Visualizador</option>
              </select>
            </div>
            <div className="space-y-1 w-24">
              <Label htmlFor="proj-member-alloc" className="text-xs font-semibold">Aloc. %</Label>
              <Input
                id="proj-member-alloc"
                type="number"
                min={0}
                max={100}
                value={newMemberAlloc}
                onChange={(e) => setNewMemberAlloc(e.target.value)}
                className="h-11 sm:h-9 rounded-lg text-xs font-mono"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={!newMemberId || addMemberMutation.isPending}
              onClick={() => addMemberMutation.mutate()}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-1"
            >
              <Plus className="size-4" /> Adicionar
            </Button>
          </div>

          {(projectMembers as any[]).length === 0 ? (
            <div className="p-8 rounded-lg bg-muted/30 text-center space-y-1">
              <Users className="size-8 text-muted-foreground mx-auto" />
              <p className="text-sm font-semibold text-foreground">Nenhum membro alocado ainda</p>
              <p className="text-xs text-muted-foreground">Selecione colaboradores acima para definir papéis e alocação.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card">
              {(projectMembers as any[]).map((m) => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{m.full_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      Papel: {m.role} · Alocação: {m.allocation_pct}%
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remover ${m.full_name}`}
                    onClick={() => removeMemberMutation.mutate(m.profile_id)}
                    className="size-11 sm:size-11 text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "budget" && (
        <div className="space-y-4">
          {isBudgetError && (
            <ErrorState
              title="Erro ao carregar orçamento"
              description={budgetError instanceof Error ? budgetError.message : "Falha ao consultar lançamentos."}
            />
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
              <span className="text-xs text-muted-foreground">Investimento</span>
              <div className="text-xl font-bold font-mono tabular-nums text-primary">{formatMoney(budgetSummary.investment)}</div>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
              <span className="text-xs text-muted-foreground">Receitas</span>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600">{formatMoney(budgetSummary.revenue)}</div>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
              <span className="text-xs text-muted-foreground">Gastos</span>
              <div className="text-xl font-bold font-mono tabular-nums text-destructive">{formatMoney(budgetSummary.expense)}</div>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
              <span className="text-xs text-muted-foreground">Saldo do Projeto</span>
              <div className={`text-xl font-bold font-mono tabular-nums ${budgetSummary.balance < 0 ? "text-destructive" : "text-foreground"}`}>
                {formatMoney(budgetSummary.balance)}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-card p-4 flex flex-wrap items-end gap-3">
            <div className="space-y-1 w-36">
              <Label htmlFor="proj-budget-type" className="text-xs font-semibold">Tipo</Label>
              <select
                id="proj-budget-type"
                value={budgetType}
                onChange={(e) => setBudgetType(e.target.value as any)}
                className="w-full h-11 sm:h-9 rounded-lg border border-input bg-background px-3 text-xs"
              >
                <option value="investment">Investimento</option>
                <option value="expense">Gasto</option>
                <option value="revenue">Receita</option>
              </select>
            </div>
            <div className="space-y-1 flex-1 min-w-48">
              <Label htmlFor="proj-budget-desc" className="text-xs font-semibold">Descrição</Label>
              <Input
                id="proj-budget-desc"
                value={budgetDesc}
                onChange={(e) => setBudgetDesc(e.target.value)}
                placeholder="Ex: Tráfego pago, fornecedor..."
                className="h-11 sm:h-9 rounded-lg text-xs"
              />
            </div>
            <div className="space-y-1 w-32">
              <Label htmlFor="proj-budget-cat" className="text-xs font-semibold">Categoria</Label>
              <Input
                id="proj-budget-cat"
                value={budgetCategory}
                onChange={(e) => setBudgetCategory(e.target.value)}
                className="h-11 sm:h-9 rounded-lg text-xs"
              />
            </div>
            <div className="space-y-1 w-32">
              <Label htmlFor="proj-budget-amount" className="text-xs font-semibold">Valor (R$)</Label>
              <Input
                id="proj-budget-amount"
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                placeholder="0,00"
                className="h-11 sm:h-9 rounded-lg text-xs font-mono"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={!budgetDesc.trim() || !budgetAmount.trim() || addBudgetMutation.isPending}
              onClick={() => addBudgetMutation.mutate()}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-1"
            >
              <Plus className="size-4" /> Lançar
            </Button>
          </div>

          {(budgetEntries as any[]).length === 0 ? (
            <div className="p-8 rounded-lg bg-muted/30 text-center space-y-1">
              <Wallet className="size-8 text-muted-foreground mx-auto" />
              <p className="text-sm font-semibold text-foreground">Sem lançamentos no orçamento</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card">
              {(budgetEntries as any[]).map((e) => (
                <div key={e.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-foreground">{e.description}</p>
                      <Badge variant="outline" className="text-xs">
                        {e.entry_type === "investment" ? "Investimento" : e.entry_type === "revenue" ? "Receita" : "Gasto"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground font-mono">
                      {e.category} · {e.reference_date}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-bold font-mono tabular-nums ${e.entry_type === "expense" ? "text-destructive" : "text-emerald-600"}`}>
                      {e.entry_type === "expense" ? "-" : "+"} {formatMoney(Number(e.amount_cents || 0))}
                    </span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Excluir ${e.description}`}
                      onClick={() => deleteBudgetMutation.mutate(e.id)}
                      className="size-11 sm:size-11 text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "chat" && (
        <div className="rounded-lg border border-border/70 bg-card p-4 space-y-4">
          {isChatError && (
            <ErrorState
              title="Erro ao carregar chat"
              description={chatError instanceof Error ? chatError.message : "Falha ao consultar mensagens."}
            />
          )}
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {(projectMessages as any[]).length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <MessageSquare className="size-8 text-muted-foreground/40 mx-auto" />
                <p className="text-sm font-semibold text-foreground">Chat interno vazio</p>
                <p className="text-xs text-muted-foreground">Envie atualizações e transforme qualquer mensagem em tarefa.</p>
              </div>
            ) : (
              (projectMessages as any[]).map((msg) => (
                <div key={msg.id} className="p-3 rounded-lg bg-muted/40 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{msg.author_name}</span>
                    <span className="font-mono">{new Date(msg.created_at).toLocaleString("pt-BR")}</span>
                  </div>
                  <p className="text-sm text-foreground whitespace-pre-line break-words">{msg.body}</p>
                  <div className="flex justify-end">
                    {msg.linked_task_id ? (
                      <Button asChild variant="ghost" size="sm" className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs gap-1">
                        <Link to="/workspace/tarefas" search={{ taskId: msg.linked_task_id, projectId } as any}>
                          <CheckCircle2 className="size-3.5 text-success" />
                          Ver Tarefa
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={convertMsgMutation.isPending}
                        onClick={() => convertMsgMutation.mutate(msg.id)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs gap-1"
                      >
                        <ClipboardList className="size-3.5" />
                        Gerar Tarefa
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-border/60">
            <Input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Escreva no chat interno do projeto..."
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && chatText.trim()) {
                  e.preventDefault();
                  sendMessageMutation.mutate();
                }
              }}
              className="h-11 rounded-lg text-sm flex-1"
            />
            <Button
              type="button"
              disabled={!chatText.trim() || sendMessageMutation.isPending}
              onClick={() => sendMessageMutation.mutate()}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
            >
              <Send className="size-4" />
              Enviar
            </Button>
          </div>
        </div>
      )}

      {tab === "metrics" && (
        <ContextualMetricsDashboard
          module="projetos"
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
            <div className="space-y-2">
              <Label htmlFor="edit-proj-name">Nome</Label>
              <Input
                id="edit-proj-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-11 rounded-xl"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-proj-desc">Descrição</Label>
              <Textarea
                id="edit-proj-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                rows={3}
                className="rounded-xl"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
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
              <div className="space-y-2">
                <Label htmlFor="edit-proj-type">Tipo</Label>
                <select
                  id="edit-proj-type"
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as WorkspaceProjectType)}
                  className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(PROJECT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="edit-proj-visibility">Visibilidade</Label>
                <select
                  id="edit-proj-visibility"
                  value={editVisibility}
                  onChange={(e) => setEditVisibility(e.target.value as WorkspaceProjectVisibility)}
                  className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {Object.entries(PROJECT_VISIBILITY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-proj-budget">Orçamento (R$)</Label>
                <Input
                  id="edit-proj-budget"
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value)}
                  placeholder="0,00"
                  className="h-11 rounded-xl font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="edit-proj-start">Início</Label>
                <Input
                  id="edit-proj-start"
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-proj-due">Prazo alvo</Label>
                <Input
                  id="edit-proj-due"
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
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
