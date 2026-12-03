import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Plus,
  Sun,
  ListTodo,
  Kanban,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Clock,
  Flame,
  CheckCheck,
  Search,
  Settings2,
  BarChart3,
  X,
  Archive,
  Download,
  Timer,
  Square,
  UserCheck,
  Zap,
} from "lucide-react";

import { ErrorState } from "@/components/state/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/design-system/components";
import { cn } from "@/lib/utils";
import { MANAGER_ROLES } from "@/lib/identity-core";

import {
  ensureWorkspaceStoreSettings,
  ensureWorkspaceSession,
} from "@/lib/workspace-route-cache";
import {
  listWorkspaceTasks,
  createWorkspaceTask,
  moveTaskToPhase,
  toggleTaskMyDay,
  getDailyTaskDigest,
  listTaskWorkspaceResources,
  processOverdueTaskAutomations,
  bulkUpdateWorkspaceTasks,
  stopTaskTimer,
} from "@/services/tasks.functions";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import { useWorkspaceViewMode } from "@/components/workspace/view-modes";

import {
  CONTEXT_TYPE_LABELS,
  type WorkspaceTask,
  type TaskWorkspaceResources,
} from "@/components/tasks/task-types";
import { TaskKanbanBoard } from "@/components/tasks/task-kanban";
import { TaskListSpreadsheet } from "@/components/tasks/task-list-spreadsheet";
import { NewTaskModal } from "@/components/tasks/new-task-modal";
import { TaskDetailSheet } from "@/components/tasks/task-detail-sheet";
import { TaskCalendarView } from "@/components/tasks/task-calendar-view";
import {
  evaluatePhaseTransition,
  resolveCanonicalStatusForPhase,
} from "@/lib/tasks/pipe-engine";
import { computeTasksAnalyticsMetrics } from "@/lib/support/helpdesk-engine";
import { SAC_FUNCTION_ROLES } from "@/lib/entity-trace-hash";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";

const EMPTY_RESOURCES: TaskWorkspaceResources = {
  staff: [],
  leads: [],
  customers: [],
  documents: [],
};

export const Route = createFileRoute("/workspace/tarefas")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Tarefas | Workspace Waesy" }] }),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    taskId?: string;
    tab?: "my-day" | "all" | "urgent" | "done" | "archived";
    view?: "kanban" | "table" | "calendar";
    due?: "all" | "overdue" | "today" | "week" | "expired" | "no_date";
  } => ({
    taskId: typeof search.taskId === "string" ? search.taskId : undefined,
    tab:
      search.tab === "my-day" ||
      search.tab === "all" ||
      search.tab === "urgent" ||
      search.tab === "done" ||
      search.tab === "archived"
        ? search.tab
        : undefined,
    view:
      search.view === "kanban" || search.view === "table" || search.view === "calendar"
        ? search.view
        : undefined,
    due:
      search.due === "all" ||
      search.due === "overdue" ||
      search.due === "today" ||
      search.due === "week" ||
      search.due === "expired" ||
      search.due === "no_date"
        ? search.due
        : undefined,
  }),
  loader: async ({ context }) => {
    try {
      const [store, session] = await Promise.all([
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
        ensureWorkspaceSession((context as any)?.queryClient).catch((err) => {
          console.warn("[loader:workspace.tarefas] Falha ao carregar sessão:", err);
          return null;
        }),
      ]);
      const storeId = store?.id || "";
      const role = String(session?.role || "").toLowerCase();
      const canPermanentDelete = Boolean(
        session?.isPlatformAdmin ||
          session?.isMaster ||
          (MANAGER_ROLES as readonly string[]).includes(role) ||
          (Array.isArray(session?.memberships) &&
            session.memberships.some(
              (m: any) =>
                m.store_id === storeId &&
                (MANAGER_ROLES as readonly string[]).includes(String(m.role || "").toLowerCase()),
            )),
      );
      const [tasks, digest, stages, resources] = await Promise.all([
        storeId ? listWorkspaceTasks({ data: { store_id: storeId, include_archived: true } }) : [],
        storeId ? getDailyTaskDigest({ data: { store_id: storeId } }) : null,
        storeId ? listKanbanStages({ data: { storeId, module: "tasks" } }) : [],
        storeId
          ? listTaskWorkspaceResources({ data: { store_id: storeId } }).catch((err) => {
              console.warn("[loader:workspace.tarefas] Falha ao carregar recursos:", err);
              return EMPTY_RESOURCES;
            })
          : EMPTY_RESOURCES,
      ]);
      return {
        store,
        currentUserId: (session?.id as string | undefined) || null,
        canPermanentDelete,
        initialTasks: (tasks || []) as WorkspaceTask[],
        initialDigest: digest,
        initialStages: (stages || []) as KanbanStageDTO[],
        initialResources: (resources || EMPTY_RESOURCES) as TaskWorkspaceResources,
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.tarefas] Unhandled loader error:", err);
      return {
        store: null,
        currentUserId: null as string | null,
        canPermanentDelete: false,
        initialTasks: [] as WorkspaceTask[],
        initialDigest: null,
        initialStages: [] as KanbanStageDTO[],
        initialResources: EMPTY_RESOURCES,
        loadError: err?.message || "Não foi possível carregar as tarefas do Workspace.",
      };
    }
  },
  component: WorkspaceTasksPage,
});

function WorkspaceTasksPage() {
  const {
    store,
    currentUserId = null,
    canPermanentDelete = false,
    initialTasks,
    initialDigest,
    initialStages,
    initialResources,
    loadError,
  } = (Route.useLoaderData as any)() || {};
  const router = useRouter();
  const routeSearch = (Route.useSearch as any)?.() || {};
  const storeId = store?.id || "";

  const [tasks, setTasks] = useState<WorkspaceTask[]>(initialTasks || []);
  const [stages, setStages] = useState<KanbanStageDTO[]>(initialStages || []);
  const [resources] = useState<TaskWorkspaceResources>(initialResources || EMPTY_RESOURCES);
  const [digest, setDigest] = useState(initialDigest);
  const [isReloading, setIsReloading] = useState(false);

  useEffect(() => {
    setTasks(initialTasks || []);
  }, [initialTasks]);

  useEffect(() => {
    setStages(initialStages || []);
  }, [initialStages]);

  useEffect(() => {
    setDigest(initialDigest);
  }, [initialDigest]);

  const [activeTab, setActiveTab] = useState<"my-day" | "all" | "urgent" | "done" | "archived">(
    routeSearch?.tab || "all",
  );
  const { currentView: viewMode, setViewMode } = useWorkspaceViewMode({
    module: "tarefas",
    defaultMode: routeSearch?.view || "kanban",
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);

  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [sectorFilter, setSectorFilter] = useState<string>("all");
  const [dueFilter, setDueFilter] = useState<string>(routeSearch?.due || "all");
  const [contextFilter, setContextFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"default" | "due_asc" | "priority_desc" | "newest">("default");

  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<"medium" | "high" | "urgent">("medium");
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [bulkWorking, setBulkWorking] = useState(false);

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskInitialDueDate, setNewTaskInitialDueDate] = useState<string | undefined>(undefined);
  const [newTaskInitialStageKey, setNewTaskInitialStageKey] = useState<string | undefined>(undefined);
  const [selectedTask, setSelectedTask] = useState<WorkspaceTask | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const overdueSweepDoneRef = useRef<string | null>(null);
  const deepLinkOpenedRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeTimerTask = useMemo(
    () => tasks.find((t) => Boolean(t.is_timer_running)) || null,
    [tasks],
  );
  const [timerNowMs, setTimerNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeTimerTask) return;
    setTimerNowMs(Date.now());
    const id = window.setInterval(() => setTimerNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimerTask?.id, activeTimerTask?.is_timer_running]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === "n" || e.key === "N") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        openNewTask();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const deepTaskId = routeSearch?.taskId;
    if (!deepTaskId || deepLinkOpenedRef.current === deepTaskId) return;
    const found = tasks.find((t) => t.id === deepTaskId);
    if (found) {
      deepLinkOpenedRef.current = deepTaskId;
      setSelectedTask(found);
      setDetailOpen(true);
    }
  }, [routeSearch?.taskId, tasks]);

  // Automação idempotente de tarefas com prazo/validade vencidos (1x/dia por tarefa)
  useEffect(() => {
    if (!storeId || (digest?.overdueCount ?? 0) <= 0) return;
    if (overdueSweepDoneRef.current === storeId) return;
    overdueSweepDoneRef.current = storeId;
    void processOverdueTaskAutomations({ data: { store_id: storeId } }).catch((err) => {
      console.warn("[workspace.tarefas] Falha ao processar automações de tarefas vencidas:", err);
    });
  }, [storeId, digest?.overdueCount]);

  const openNewTask = (opts?: { dueDate?: string; stageKey?: string }) => {
    setNewTaskInitialDueDate(opts?.dueDate);
    setNewTaskInitialStageKey(opts?.stageKey);
    setNewTaskOpen(true);
  };

  // Recarregar dados
  const reloadTasks = async () => {
    if (!storeId) return;
    setIsReloading(true);
    try {
      const [updatedTasks, updatedDigest] = await Promise.all([
        listWorkspaceTasks({ data: { store_id: storeId, include_archived: true } }),
        getDailyTaskDigest({ data: { store_id: storeId } }),
      ]);
      const nextList = (updatedTasks || []) as WorkspaceTask[];
      setTasks(nextList);
      setDigest(updatedDigest);
      setSelectedTask((prev) => (prev ? nextList.find((t) => t.id === prev.id) || prev : null));
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar tarefas");
    } finally {
      setIsReloading(false);
    }
  };

  // Mover fase no Pipe (com validação de regras/WIP e automações server-side)
  const handleMoveTaskPhase = async (task: WorkspaceTask, targetStageKey: string) => {
    const targetStage = stages.find((s) => s.stage_key === targetStageKey);
    const targetCurrentCount = tasks.filter(
      (t) => t.id !== task.id && (t.kanban_column_id || t.status) === targetStageKey,
    ).length;

    const evalResult = evaluatePhaseTransition({
      task,
      targetStage: targetStage
        ? {
            stage_key: targetStage.stage_key,
            title: targetStage.title,
            purpose: targetStage.purpose,
            wip_limit: targetStage.wip_limit,
            phase_rules: targetStage.phase_rules,
          }
        : undefined,
      targetStageCurrentCount: targetCurrentCount,
    });

    if (!evalResult.allowed) {
      toast.error(evalResult.violations[0] || "Regras da fase não atendidas");
      return;
    }

    const nextStatus = resolveCanonicalStatusForPhase(targetStageKey, targetStage?.purpose);
    const snapshot = tasks;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              kanban_column_id: targetStageKey,
              phase_entered_at: new Date().toISOString(),
            }
          : t,
      ),
    );

    try {
      const res = await moveTaskToPhase({
        data: {
          store_id: storeId,
          task_id: task.id,
          target_stage_key: targetStageKey,
        },
      });
      if (res?.automations_triggered?.includes("next_recurrence_created")) {
        toast.success("Próxima ocorrência da tarefa recorrente gerada");
      }
      if (res?.automations_triggered?.some((a: string) => a.startsWith("crm_lead_synced:"))) {
        toast.success("Status do Lead CRM sincronizado");
      }
      if (res?.automations_triggered?.includes("support_ticket_notified")) {
        toast.success("Chamado de suporte vinculado notificado internamente");
      }
      void reloadTasks();
    } catch (err: any) {
      setTasks(snapshot);
      toast.error(err?.message || "Erro ao mover tarefa");
    }
  };

  // Alternar conclusão respeitando fases do Pipe
  const handleToggleStatus = async (task: WorkspaceTask) => {
    const isDone = task.status === "done";
    const doneStage = stages.find((s) => s.purpose === "won" || s.stage_key === "done");
    const inboxStage = stages.find((s) => s.purpose === "inbox" || s.stage_key === "todo");
    const targetStageKey = isDone
      ? inboxStage?.stage_key || "todo"
      : doneStage?.stage_key || "done";
    await handleMoveTaskPhase(task, targetStageKey);
  };

  // Alternar Meu Dia
  const handleToggleMyDay = async (task: WorkspaceTask) => {
    const nextValue = !task.is_my_day;
    try {
      await toggleTaskMyDay({
        data: {
          store_id: storeId,
          task_id: task.id,
          is_my_day: nextValue,
        },
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, is_my_day: nextValue } : t)),
      );
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alternar Meu Dia");
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = quickTitle.trim();
    if (!cleanTitle || !storeId || quickSubmitting) return;
    setQuickSubmitting(true);
    try {
      const firstStage = stages.find((s) => s.is_visible !== false);
      await createWorkspaceTask({
        data: {
          store_id: storeId,
          title: cleanTitle,
          priority: quickPriority,
          kanban_column_id: firstStage?.stage_key || "todo",
          is_my_day: activeTab === "my-day",
        },
      });
      setQuickTitle("");
      toast.success("Tarefa criada");
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar tarefa rápida");
    } finally {
      setQuickSubmitting(false);
    }
  };

  const handleStopActiveTimer = async () => {
    if (!activeTimerTask || !storeId) return;
    try {
      await stopTaskTimer({ data: { store_id: storeId, task_id: activeTimerTask.id } });
      toast.success("Cronômetro pausado");
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao pausar cronômetro");
    }
  };

  const handleBulkAction = async (
    action: "move_phase" | "set_priority" | "toggle_my_day" | "assign" | "archive",
    opts?: { target_stage_key?: string; priority?: "low" | "medium" | "high" | "urgent"; is_my_day?: boolean; assignee_id?: string | null },
  ) => {
    if (!storeId || selectedTaskIds.size === 0 || bulkWorking) return;
    setBulkWorking(true);
    try {
      const res = await bulkUpdateWorkspaceTasks({
        data: {
          store_id: storeId,
          task_ids: Array.from(selectedTaskIds),
          action,
          ...opts,
        },
      });
      toast.success(`${res.updated_count} tarefa(s) atualizada(s)`);
      setSelectedTaskIds(new Set());
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao executar ação em lote");
    } finally {
      setBulkWorking(false);
    }
  };

  const handleExportCsv = () => {
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = ["Código", "Título", "Fase", "Prioridade", "Responsável", "Prazo", "Meu Dia", "Tags"];
    const rows = filteredTasks.map((t) => [
      t.task_code || "",
      t.title,
      t.kanban_column_id || t.status,
      t.priority,
      t.assigned_to_name || "",
      t.due_date ? new Date(t.due_date).toLocaleDateString("pt-BR") : "",
      t.is_my_day ? "Sim" : "Não",
      Array.isArray(t.tags) ? t.tags.join(", ") : "",
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsv).join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tarefas-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredTasks.length} tarefa(s) exportada(s)`);
  };

  // Filtros combinados (aba, busca, responsável, prioridade, setor, prazo, contexto)
  const filteredTasks = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
    const endOfWeek = startOfToday + 7 * 24 * 60 * 60 * 1000;
    const q = searchQuery.trim().toLowerCase();

    return tasks.filter((t) => {
      if (activeTab === "archived") {
        if (t.status !== "archived") return false;
      } else {
        if (t.status === "archived") return false;
        if (activeTab === "my-day" && !t.is_my_day) return false;
        if (activeTab === "urgent" && t.priority !== "urgent" && t.priority !== "high") return false;
        if (activeTab === "done" && t.status !== "done") return false;
      }

      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (contextFilter !== "all" && t.context_type !== contextFilter) return false;

      const cf = (t.custom_fields || {}) as Record<string, any>;

      if (assigneeFilter !== "all") {
        const ids = new Set<string>(
          Array.isArray(t.assignee_ids) ? t.assignee_ids : [],
        );
        if (t.assigned_to_profile_id) ids.add(t.assigned_to_profile_id);
        if (assigneeFilter === "unassigned") {
          if (ids.size > 0) return false;
        } else if (!ids.has(assigneeFilter)) {
          return false;
        }
      }

      if (sectorFilter !== "all" && cf.assigned_sector !== sectorFilter) return false;

      if (dueFilter !== "all") {
        const dueMs = t.due_date ? new Date(t.due_date).getTime() : null;
        const expRaw = t.expires_at || (typeof cf.expires_at === "string" ? cf.expires_at : null);
        const expMs = expRaw ? new Date(expRaw).getTime() : null;
        if (dueFilter === "overdue" && !(dueMs !== null && dueMs < now.getTime() && t.status !== "done")) return false;
        if (dueFilter === "today" && !(dueMs !== null && dueMs >= startOfToday && dueMs <= endOfToday)) return false;
        if (dueFilter === "week" && !(dueMs !== null && dueMs >= startOfToday && dueMs <= endOfWeek)) return false;
        if (dueFilter === "expired" && !(expMs !== null && expMs < now.getTime() && t.status !== "done")) return false;
        if (dueFilter === "no_date" && dueMs !== null) return false;
      }

      if (q) {
        const haystack = [
          t.title,
          t.description,
          t.task_code,
          t.assigned_to_name,
          t.context_label,
          cf.customer_name,
          ...(Array.isArray(t.tags) ? t.tags : []),
          ...(Array.isArray(t.assignees) ? t.assignees.map((a) => a.full_name) : []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === "due_asc") {
        const da = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      if (sortBy === "priority_desc") {
        const rank: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1 };
        return (rank[b.priority] || 0) - (rank[a.priority] || 0);
      }
      if (sortBy === "newest") {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      }
      return 0;
    });
  }, [
    tasks,
    activeTab,
    priorityFilter,
    contextFilter,
    assigneeFilter,
    sectorFilter,
    dueFilter,
    searchQuery,
    sortBy,
  ]);

  const activeNonArchivedTasks = useMemo(
    () => tasks.filter((t) => t.status !== "archived"),
    [tasks],
  );

  const analytics = useMemo(
    () => computeTasksAnalyticsMetrics(activeNonArchivedTasks, resources.staff || []),
    [activeNonArchivedTasks, resources.staff],
  );

  // Indicadores do Dashboard Sob Demanda (Lead Time, Atrasos, Produtividade)
  const dashboardMetrics = useMemo(() => {
    return [
      {
        id: "lead-time",
        label: "Lead Time Médio",
        value: analytics.avgLeadTimeLabel,
        icon: Clock,
        subtext: `${analytics.completedTotal} entregas concluídas`,
      },
      {
        id: "on-time",
        label: "No Prazo (SLA)",
        value: `${analytics.onTimeRatePct}%`,
        icon: CheckCheck,
        subtext: analytics.overdueCount > 0 ? `${analytics.overdueCount} atrasadas` : "Sem atrasos",
      },
      {
        id: "my-day",
        label: "Meu Dia",
        value: digest?.myDayCount ?? activeNonArchivedTasks.filter((t) => t.is_my_day && t.status !== "done").length,
        icon: Sun,
      },
      {
        id: "pending",
        label: "Abertas",
        value: digest?.pendingCount ?? activeNonArchivedTasks.filter((t) => t.status !== "done").length,
        icon: ListTodo,
      },
      {
        id: "urgent",
        label: "Alta e Urgente",
        value:
          digest?.urgentCount ??
          activeNonArchivedTasks.filter((t) => (t.priority === "urgent" || t.priority === "high") && t.status !== "done").length,
        icon: Flame,
      },
      {
        id: "overdue",
        label: "Atrasadas",
        value: digest?.overdueCount ?? analytics.overdueCount,
        icon: AlertCircle,
      },
    ];
  }, [digest, tasks, analytics]);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar tarefas"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-4 flex-1 min-h-0",
        viewMode === "kanban" && "sm:h-full sm:overflow-hidden",
      )}
    >
      {/* ── 1. Cabeçalho Alinhado & Barra Unificada (Altura Canônica 36px Desktop / 44px Mobile) ── */}
      <header className="flex flex-col gap-3 w-full min-w-0 shrink-0">
        {/* Linha 1: Abas Segmentadas à Esquerda + Switcher / Utilitários / CTA Primário à Direita */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-3 min-w-0">
          <div className="waesy-tab-strip items-center gap-3 min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-foreground shrink-0">Tarefas</h1>
            <SegmentedControl
              size="sm"
              value={activeTab}
              onChange={(id) => setActiveTab(id as any)}
              options={[
                {
                  id: "my-day",
                  label: "Meu Dia",
                  icon: <Sun className="size-3.5" />,
                  badge:
                    activeNonArchivedTasks.filter((t) => t.is_my_day && t.status !== "done").length > 0
                      ? String(activeNonArchivedTasks.filter((t) => t.is_my_day && t.status !== "done").length)
                      : undefined,
                },
                {
                  id: "all",
                  label: "Todas",
                  icon: <ListTodo className="size-3.5" />,
                  badge:
                    activeNonArchivedTasks.filter((t) => t.status !== "done").length > 0
                      ? String(activeNonArchivedTasks.filter((t) => t.status !== "done").length)
                      : undefined,
                },
                {
                  id: "urgent",
                  label: "Urgentes",
                  icon: <Flame className="size-3.5" />,
                  badge:
                    activeNonArchivedTasks.filter((t) => (t.priority === "urgent" || t.priority === "high") && t.status !== "done").length > 0
                      ? String(activeNonArchivedTasks.filter((t) => (t.priority === "urgent" || t.priority === "high") && t.status !== "done").length)
                      : undefined,
                },
                {
                  id: "done",
                  label: "Concluídas",
                  icon: <CheckCircle2 className="size-3.5" />,
                  badge:
                    activeNonArchivedTasks.filter((t) => t.status === "done").length > 0
                      ? String(activeNonArchivedTasks.filter((t) => t.status === "done").length)
                      : undefined,
                },
                {
                  id: "archived",
                  label: "Arquivadas",
                  icon: <Archive className="size-3.5" />,
                  badge:
                    tasks.filter((t) => t.status === "archived").length > 0
                      ? String(tasks.filter((t) => t.status === "archived").length)
                      : undefined,
                },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SegmentedControl
              size="sm"
              value={viewMode}
              onChange={(id) => setViewMode(id as any)}
              options={[
                { id: "kanban", label: "Kanban", icon: <Kanban className="size-3.5" /> },
                { id: "table", label: "Lista", icon: <ListTodo className="size-3.5" /> },
                { id: "calendar", label: "Calendário", icon: <Calendar className="size-3.5" /> },
              ]}
            />

            {activeTimerTask && (() => {
              const baseSecs = activeTimerTask.timer_seconds || 0;
              const elapsed = activeTimerTask.timer_started_at
                ? Math.max(0, Math.floor((timerNowMs - new Date(activeTimerTask.timer_started_at).getTime()) / 1000))
                : 0;
              const totalSecs = baseSecs + elapsed;
              const hrs = Math.floor(totalSecs / 3600);
              const mins = Math.floor((totalSecs % 3600) / 60);
              const secs = totalSecs % 60;
              const clock = hrs > 0
                ? `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
                : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
              return (
                <div className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTask(activeTimerTask);
                      setDetailOpen(true);
                    }}
                    className="inline-flex items-center gap-2 font-mono font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
                    title={`Timer ativo: ${activeTimerTask.title}`}
                  >
                    <Timer className="size-3.5 animate-pulse motion-reduce:animate-none" />
                    <span className="tabular-nums">{clock}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStopActiveTimer}
                    aria-label="Pausar cronômetro ativo"
                    title="Pausar cronômetro"
                    className="size-8 inline-flex items-center justify-center rounded-md text-primary hover:bg-primary/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Square className="size-3 fill-current" />
                  </button>
                </div>
              );
            })()}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredTasks.length === 0}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0"
              title="Exportar tarefas filtradas em CSV"
            >
              <Download className="size-3.5 text-muted-foreground" />
              <span className="hidden md:inline">CSV</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsCustomizerOpen(true)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0"
            >
              <Settings2 className="size-3.5 text-muted-foreground" />
              <span>Colunas</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDashboardOpen(true)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0"
            >
              <BarChart3 className="size-3.5 text-primary" />
              <span>Métricas</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => openNewTask()}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0"
            >
              <Plus className="size-4" />
              <span>Nova Tarefa</span>
            </Button>
          </div>
        </div>

        {/* Linha 2: Busca + Filtros Alinhados na mesma linha base (0px de desnível) */}
        <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
          <div className="relative flex-1 min-w-56 max-w-sm">
            <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tarefa, código, tag ou cliente... ( / )"
              aria-label="Buscar tarefas"
              className="w-full h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card pl-9 pr-10 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca"
                className="absolute right-0 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>

          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            aria-label="Filtrar por responsável"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Responsável: Todos</option>
            <option value="unassigned">Sem responsável</option>
            {(resources.staff || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filtrar por prioridade"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Prioridade: Todas</option>
            <option value="urgent">Urgente</option>
            <option value="high">Alta</option>
            <option value="medium">Média</option>
            <option value="low">Baixa</option>
          </select>

          <select
            value={dueFilter}
            onChange={(e) => setDueFilter(e.target.value)}
            aria-label="Filtrar por prazo"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Prazo: Todos</option>
            <option value="overdue">Atrasadas</option>
            <option value="today">Vence Hoje</option>
            <option value="week">Próximos 7 dias</option>
            <option value="expired">Expiradas</option>
            <option value="no_date">Sem data</option>
          </select>

          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filtrar por setor"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Setor: Todos</option>
            {SAC_FUNCTION_ROLES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={contextFilter}
            onChange={(e) => setContextFilter(e.target.value)}
            aria-label="Filtrar por contexto"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Contexto: Todos</option>
            {Object.entries(CONTEXT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Ordenar tarefas"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="default">Ordem: Pipe</option>
            <option value="due_asc">Prazo mais próximo</option>
            <option value="priority_desc">Maior prioridade</option>
            <option value="newest">Mais recentes</option>
          </select>

          {currentUserId && (
            <Button
              type="button"
              variant={assigneeFilter === currentUserId ? "secondary" : "outline"}
              size="sm"
              onClick={() => setAssigneeFilter((prev) => (prev === currentUserId ? "all" : currentUserId))}
              aria-pressed={assigneeFilter === currentUserId}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 shrink-0"
            >
              <UserCheck className="size-3.5" />
              <span>Minhas</span>
            </Button>
          )}

          <Button
            type="button"
            variant={dueFilter === "overdue" ? "destructive" : "outline"}
            size="sm"
            onClick={() => setDueFilter((prev) => (prev === "overdue" ? "all" : "overdue"))}
            aria-pressed={dueFilter === "overdue"}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 shrink-0"
          >
            <AlertCircle className="size-3.5" />
            <span>Atrasadas</span>
          </Button>

          {(searchQuery || assigneeFilter !== "all" || priorityFilter !== "all" || dueFilter !== "all" || sectorFilter !== "all" || contextFilter !== "all" || sortBy !== "default") && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setAssigneeFilter("all");
                setPriorityFilter("all");
                setDueFilter("all");
                setSectorFilter("all");
                setContextFilter("all");
                setSortBy("default");
              }}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <X className="size-3.5" />
              <span>Limpar</span>
            </Button>
          )}
        </div>

        {/* Linha 3: Captura Rápida Inline (Enter para criar em 1 segundo) */}
        <form onSubmit={handleQuickAdd} className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full min-w-0">
          <div className="relative flex-1 min-w-56">
            <Zap className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Captura rápida: digite o título e pressione Enter..."
              aria-label="Captura rápida de tarefa"
              className="w-full h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value as any)}
            aria-label="Prioridade da captura rápida"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="medium">Normal</option>
            <option value="high">Alta</option>
            <option value="urgent">Urgente</option>
          </select>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={!quickTitle.trim() || quickSubmitting}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 shrink-0"
          >
            <Plus className="size-3.5" />
            <span>Adicionar</span>
          </Button>
        </form>
      </header>

      {/* ── 2. Área Principal de Visualização (Kanban Pipe / Lista Planilha / Calendário) ── */}
      <div
        className={cn(
          "flex-1 min-h-0 flex flex-col",
          viewMode === "kanban" && "sm:overflow-hidden",
        )}
      >
        {isReloading && tasks.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        ) : (viewMode as string) === "calendar" ? (
          <TaskCalendarView
            tasks={filteredTasks}
            onSelectTask={(task) => {
              setSelectedTask(task);
              setDetailOpen(true);
            }}
            onAddTaskOnDate={(dateStr) => openNewTask({ dueDate: dateStr })}
          />
        ) : viewMode === "kanban" ? (
          <TaskKanbanBoard
            tasks={filteredTasks}
            stages={stages}
            onToggleStatus={handleToggleStatus}
            onToggleMyDay={handleToggleMyDay}
            onSelectTask={(task) => {
              setSelectedTask(task);
              setDetailOpen(true);
            }}
            onMoveTaskPhase={handleMoveTaskPhase}
            onNewTaskClick={(stageKey) => openNewTask({ stageKey })}
          />
        ) : (
          <div className="flex flex-col gap-3 flex-1 min-h-0">
            {selectedTaskIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-primary/30 bg-primary/5">
                <span className="text-xs font-semibold text-foreground">
                  {selectedTaskIds.size} selecionada(s)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Mover selecionadas para fase"
                    defaultValue=""
                    disabled={bulkWorking}
                    onChange={(e) => {
                      if (e.target.value) {
                        void handleBulkAction("move_phase", { target_stage_key: e.target.value });
                        e.target.value = "";
                      }
                    }}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Mover fase...</option>
                    {stages.filter((s) => s.is_visible !== false).map((s) => (
                      <option key={s.stage_key} value={s.stage_key}>
                        {s.title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Alterar prioridade das selecionadas"
                    defaultValue=""
                    disabled={bulkWorking}
                    onChange={(e) => {
                      if (e.target.value) {
                        void handleBulkAction("set_priority", { priority: e.target.value as any });
                        e.target.value = "";
                      }
                    }}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Prioridade...</option>
                    <option value="urgent">Urgente</option>
                    <option value="high">Alta</option>
                    <option value="medium">Média</option>
                    <option value="low">Baixa</option>
                  </select>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={bulkWorking}
                    onClick={() => void handleBulkAction("toggle_my_day", { is_my_day: true })}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1"
                  >
                    <Sun className="size-3.5" />
                    <span>Meu Dia</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={bulkWorking}
                    onClick={() => void handleBulkAction("archive")}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 text-destructive"
                  >
                    <Archive className="size-3.5" />
                    <span>Arquivar</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTaskIds(new Set())}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs"
                  >
                    Limpar
                  </Button>
                </div>
              </div>
            )}

            <TaskListSpreadsheet
              tasks={filteredTasks}
              stages={stages}
              selectedIds={selectedTaskIds}
              onToggleSelect={(taskId) => {
                setSelectedTaskIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(taskId)) next.delete(taskId);
                  else next.add(taskId);
                  return next;
                });
              }}
              onToggleSelectAll={() => {
                setSelectedTaskIds((prev) => {
                  const allSelected = filteredTasks.length > 0 && filteredTasks.every((t) => prev.has(t.id));
                  if (allSelected) return new Set();
                  return new Set(filteredTasks.map((t) => t.id));
                });
              }}
              onToggleStatus={handleToggleStatus}
              onToggleMyDay={handleToggleMyDay}
              onMovePhase={handleMoveTaskPhase}
              onSelectTask={(t) => {
                setSelectedTask(t);
                setDetailOpen(true);
              }}
              emptyTitle={
                activeTab === "my-day"
                  ? "Nenhuma tarefa focada hoje"
                  : "Nenhuma tarefa encontrada"
              }
              emptyDescription="Ajuste os filtros ativos ou crie uma nova tarefa para iniciar o fluxo."
            />
          </div>
        )}
      </div>

      {/* ── 3. Painel de Métricas Sob Demanda (Lead Time, Atrasos & Produtividade por Membro) ── */}
      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Métricas de Tarefas"
        description="Lead time, cumprimento de prazos e produtividade por membro."
        metrics={dashboardMetrics}
      >
        {analytics.byMember.length > 0 && (
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Produtividade por Membro
            </h3>
            <div className="w-full overflow-x-auto table-container border-y border-border/60">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-3 font-semibold">Membro</th>
                    <th className="py-2 px-3 text-right font-semibold">Concluídas</th>
                    <th className="py-2 px-3 text-right font-semibold">Abertas</th>
                    <th className="py-2 px-3 text-right font-semibold">Atrasadas</th>
                    <th className="py-2 pl-3 text-right font-semibold">Lead Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {analytics.byMember.map((m) => (
                    <tr key={m.memberId}>
                      <td className="py-2 pr-3 font-medium text-foreground">{m.memberName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-success font-semibold">
                        {m.completedCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-foreground">
                        {m.openCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-destructive">
                        {m.overdueCount}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums text-muted-foreground">
                        {m.avgLeadTimeHours !== null ? `${m.avgLeadTimeHours}h` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </WorkspaceDashboardSheet>

      {/* ── 4. Modal de Customização do Pipe (Fases, WIP, SLA, Regras & Automações) ── */}
      {storeId && (
        <KanbanColumnCustomizerModal
          open={isCustomizerOpen}
          onOpenChange={setIsCustomizerOpen}
          storeId={storeId}
          module="tasks"
          stages={stages}
          onStagesUpdated={(updated) => setStages(updated)}
        />
      )}

      {/* ── 5. Dossiê de Criação de Tarefa ── */}
      <NewTaskModal
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
        storeId={storeId}
        defaultMyDay={activeTab === "my-day"}
        initialDueDate={newTaskInitialDueDate}
        initialStageKey={newTaskInitialStageKey}
        stages={stages}
        resources={resources}
        onTaskCreated={reloadTasks}
      />

      {/* ── 6. Dossiê Completo de Visualização & Edição ── */}
      <TaskDetailSheet
        task={selectedTask}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        storeId={storeId}
        stages={stages}
        allTasks={tasks}
        resources={resources}
        canPermanentDelete={canPermanentDelete}
        onTaskUpdated={reloadTasks}
      />
    </div>
  );
}
