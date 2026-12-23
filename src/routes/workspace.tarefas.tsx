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
  X,
  Archive,
  Download,
  Timer,
  Square,
  UserCheck,
  SlidersHorizontal,
  ArrowUpDown,
  Check,
  RefreshCw,
  RotateCcw,
  FolderKanban,
  Inbox,
  LayoutList,
} from "lucide-react";

import { EmptyState, ErrorState } from "@/components/state/states";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useWindowSizeClass } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { MANAGER_ROLES } from "@/lib/identity-core";
import { getBrowserClient } from "@/lib/supabase";
import { CARD_COLOR_PRESETS } from "@/lib/tasks/card-appearance";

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
  restoreWorkspaceTask,
  stopTaskTimer,
  updateWorkspaceTask,
  reorderTasksInColumn,
} from "@/services/tasks.functions";
import {
  listWorkspaceProjects,
  listWorkspaceTaskLabels,
  listTaskInboxItems,
  convertInboxItemToTask,
  dismissTaskInboxItem,
} from "@/services/task-projects-and-inbox.functions";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import { useWorkspaceViewMode } from "@/components/workspace/view-modes";

import {
  CONTEXT_TYPE_LABELS,
  type TaskInboxItem,
  type TaskPriority,
  type WorkspaceProject,
  type WorkspaceTask,
  type WorkspaceTaskLabel,
  type TaskWorkspaceResources,
} from "@/components/tasks/task-types";
import { TaskKanbanBoard } from "@/components/tasks/task-kanban";
import { TaskListSpreadsheet } from "@/components/tasks/task-list-spreadsheet";
import { TaskGroupedListView } from "@/components/tasks/task-grouped-list-view";
import { TaskProjectsSidebar } from "@/components/tasks/task-projects-sidebar";
import { TaskProjectHeader, type ProjectSubTab } from "@/components/tasks/task-project-header";
import { TaskInboxDock } from "@/components/tasks/task-inbox-dock";
import { NewTaskModal } from "@/components/tasks/new-task-modal";
import { TaskDetailSheet } from "@/components/tasks/task-detail-sheet";
import { TaskCalendarView } from "@/components/tasks/task-calendar-view";
import {
  evaluatePhaseTransition,
  resolveCanonicalStatusForPhase,
  shouldHideCardInStage,
} from "@/lib/tasks/pipe-engine";
import { computeTasksAnalyticsMetrics } from "@/lib/support/helpdesk-engine";
import { SAC_FUNCTION_ROLES } from "@/lib/entity-trace-hash";

import { FilterBottomSheet, type FilterGroup } from "@/components/workspace/filter-bottom-sheet";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";

const PRIORITY_FILTER_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "urgent", label: "Urgente" },
  { value: "high", label: "Alta" },
  { value: "medium", label: "Média" },
  { value: "low", label: "Baixa" },
] as const;

const DUE_FILTER_OPTIONS = [
  { value: "all", label: "Todos" },
  { value: "overdue", label: "Atrasadas" },
  { value: "today", label: "Vence Hoje" },
  { value: "week", label: "Próximos 7 dias" },
  { value: "expired", label: "Expiradas" },
  { value: "no_date", label: "Sem data" },
] as const;

const SORT_OPTIONS = [
  { value: "default", label: "Ordem do Pipe" },
  { value: "due_asc", label: "Prazo mais próximo" },
  { value: "priority_desc", label: "Maior prioridade" },
  { value: "newest", label: "Mais recentes" },
] as const;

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
    projectId?: string;
    tab?: "my-day" | "all" | "urgent" | "done" | "archived";
    view?: "kanban" | "grouped" | "table" | "calendar";
    due?: "all" | "overdue" | "today" | "week" | "expired" | "no_date";
  } => ({
    taskId: typeof search.taskId === "string" ? search.taskId : undefined,
    projectId: typeof search.projectId === "string" ? search.projectId : undefined,
    tab:
      search.tab === "my-day" ||
      search.tab === "all" ||
      search.tab === "urgent" ||
      search.tab === "done" ||
      search.tab === "archived"
        ? search.tab
        : undefined,
    view:
      search.view === "kanban" ||
      search.view === "grouped" ||
      search.view === "table" ||
      search.view === "calendar"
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
      const [tasks, digest, stages, resources, projects, labels, inboxItems] = await Promise.all([
        storeId ? listWorkspaceTasks({ data: { store_id: storeId, include_archived: true } }) : [],
        storeId ? getDailyTaskDigest({ data: { store_id: storeId } }) : null,
        storeId ? listKanbanStages({ data: { storeId, module: "tasks" } }) : [],
        storeId
          ? listTaskWorkspaceResources({ data: { store_id: storeId } }).catch((err) => {
              console.warn("[loader:workspace.tarefas] Falha ao carregar recursos:", err);
              return EMPTY_RESOURCES;
            })
          : EMPTY_RESOURCES,
        storeId ? listWorkspaceProjects({ data: { store_id: storeId } }) : [],
        storeId ? listWorkspaceTaskLabels({ data: { store_id: storeId } }) : [],
        storeId ? listTaskInboxItems({ data: { store_id: storeId, limit: 30 } }) : [],
      ]);
      return {
        store,
        currentUserId: (session?.id as string | undefined) || null,
        canPermanentDelete,
        initialTasks: (tasks || []) as WorkspaceTask[],
        initialDigest: digest,
        initialStages: (stages || []) as KanbanStageDTO[],
        initialResources: (resources || EMPTY_RESOURCES) as TaskWorkspaceResources,
        initialProjects: (projects || []) as WorkspaceProject[],
        initialLabels: (labels || []) as WorkspaceTaskLabel[],
        initialInboxItems: (inboxItems || []) as TaskInboxItem[],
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
        initialProjects: [] as WorkspaceProject[],
        initialLabels: [] as WorkspaceTaskLabel[],
        initialInboxItems: [] as TaskInboxItem[],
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
    initialProjects = [],
    initialLabels = [],
    initialInboxItems = [],
    loadError,
  } = (Route.useLoaderData as any)() || {};
  const router = useRouter();
  const routeSearch = (Route.useSearch as any)?.() || {};
  const storeId = store?.id || "";

  const [tasks, setTasks] = useState<WorkspaceTask[]>(initialTasks || []);
  const [stages, setStages] = useState<KanbanStageDTO[]>(initialStages || []);
  const [projects, setProjects] = useState<WorkspaceProject[]>(initialProjects || []);
  const [labelsCatalog, setLabelsCatalog] = useState<WorkspaceTaskLabel[]>(initialLabels || []);
  const [inboxItems, setInboxItems] = useState<TaskInboxItem[]>(initialInboxItems || []);
  const [resources] = useState<TaskWorkspaceResources>(initialResources || EMPTY_RESOURCES);
  const [digest, setDigest] = useState(initialDigest);
  const [isReloading, setIsReloading] = useState(false);

  const [projectsSidebarOpen, setProjectsSidebarOpen] = useState(false);
  const [projectsHomeOpen, setProjectsHomeOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    routeSearch?.projectId || null,
  );
  const [projectSubTab, setProjectSubTab] = useState<ProjectSubTab>("tasks");
  const [editingProject, setEditingProject] = useState<WorkspaceProject | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [boardPresenceByTaskId, setBoardPresenceByTaskId] = useState<
    Record<string, { id: string; name: string }>
  >({});

  useEffect(() => {
    setTasks(initialTasks || []);
  }, [initialTasks]);

  useEffect(() => {
    setStages(initialStages || []);
  }, [initialStages]);

  useEffect(() => {
    setDigest(initialDigest);
  }, [initialDigest]);

  useEffect(() => {
    setProjects(initialProjects || []);
  }, [initialProjects]);

  useEffect(() => {
    setLabelsCatalog(initialLabels || []);
  }, [initialLabels]);

  useEffect(() => {
    setInboxItems(initialInboxItems || []);
  }, [initialInboxItems]);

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
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const { isCompact } = useWindowSizeClass();

  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [sectorFilter, setSectorFilter] = useState<string>("all");
  const [dueFilter, setDueFilter] = useState<string>(routeSearch?.due || "all");
  const [contextFilter, setContextFilter] = useState<string>("all");
  const [projectLinkFilter, setProjectLinkFilter] = useState<"all" | "standalone" | "with_project">("all");
  const [showAutoHidden, setShowAutoHidden] = useState(false);
  const [sortBy, setSortBy] = useState<"default" | "due_asc" | "priority_desc" | "newest">("default");

  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [bulkWorking, setBulkWorking] = useState(false);

  const syncUrlSearch = (patch: {
    projectId?: string | null;
    taskId?: string | null;
    tab?: "my-day" | "all" | "urgent" | "done" | "archived";
    view?: "kanban" | "grouped" | "table" | "calendar";
  }) => {
    try {
      void router.navigate({
        to: "/workspace/tarefas",
        search: (prev: any) => ({
          ...prev,
          ...(patch.projectId !== undefined ? { projectId: patch.projectId || undefined } : {}),
          ...(patch.taskId !== undefined ? { taskId: patch.taskId || undefined } : {}),
          ...(patch.tab !== undefined ? { tab: patch.tab } : {}),
          ...(patch.view !== undefined ? { view: patch.view } : {}),
        }),
        replace: true,
      });
    } catch {
      // ignora em ambiente sem router ativo
    }
  };

  useEffect(() => {
    if (routeSearch?.projectId !== undefined) {
      setSelectedProjectId(routeSearch.projectId || null);
    }
  }, [routeSearch?.projectId]);

  useEffect(() => {
    if (routeSearch?.tab) setActiveTab(routeSearch.tab);
  }, [routeSearch?.tab]);

  useEffect(() => {
    if (routeSearch?.due) setDueFilter(routeSearch.due);
  }, [routeSearch?.due]);

  useEffect(() => {
    if (routeSearch?.view) setViewMode(routeSearch.view);
  }, [routeSearch?.view, setViewMode]);

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskInitialDueDate, setNewTaskInitialDueDate] = useState<string | undefined>(undefined);
  const [newTaskInitialStageKey, setNewTaskInitialStageKey] = useState<string | undefined>(undefined);
  const [selectedTask, setSelectedTask] = useState<WorkspaceTask | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const overdueSweepDoneRef = useRef<string | null>(null);
  const deepLinkOpenedRef = useRef<string | null>(null);

  // Presença Real-Time no Quadro Kanban (propaga active_editor nos cards para colegas da loja)
  useEffect(() => {
    if (!storeId || typeof window === "undefined") return;
    let supabase: any = null;
    try {
      supabase = getBrowserClient();
    } catch {
      return;
    }
    if (!supabase) return;

    const channel = supabase
      .channel(`tasks-board-presence:${storeId}`, {
        config: { presence: { key: currentUserId || "viewer" } },
      })
      .on("presence", { event: "sync" }, () => {
        try {
          const state = channel.presenceState() || {};
          const map: Record<string, { id: string; name: string }> = {};
          for (const entries of Object.values(state) as any[]) {
            for (const entry of entries || []) {
              if (entry?.taskId && entry?.userId && entry.userId !== currentUserId) {
                map[String(entry.taskId)] = {
                  id: String(entry.userId),
                  name: String(entry.userName || "Equipe"),
                };
              }
            }
          }
          setBoardPresenceByTaskId(map);
        } catch {
          // ignore malformed presence state
        }
      })
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED" && currentUserId && detailOpen && selectedTask?.id) {
          const me = (resources.staff || []).find((s) => s.id === currentUserId);
          void channel.track({
            taskId: selectedTask.id,
            userId: currentUserId,
            userName: me?.full_name || "Equipe",
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [storeId, currentUserId, detailOpen, selectedTask?.id, resources.staff]);
  const toolbarContainerRef = useRef<HTMLDivElement | null>(null);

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
        toolbarContainerRef.current?.querySelector<HTMLInputElement>('input[placeholder*="Buscar tarefa"]')?.focus();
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
      const [updatedTasks, updatedDigest, updatedInbox] = await Promise.all([
        listWorkspaceTasks({ data: { store_id: storeId, include_archived: true } }),
        getDailyTaskDigest({ data: { store_id: storeId } }),
        listTaskInboxItems({ data: { store_id: storeId, limit: 30 } }).catch(() => inboxItems),
      ]);
      const nextList = (updatedTasks || []) as WorkspaceTask[];
      setTasks(nextList);
      setDigest(updatedDigest);
      setInboxItems((updatedInbox || []) as TaskInboxItem[]);
      setSelectedTask((prev) => (prev ? nextList.find((t) => t.id === prev.id) || prev : null));
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar tarefas");
    } finally {
      setIsReloading(false);
    }
  };

  const handleConvertInboxItem = async (
    item: { kind: "email" | "form" | "draft"; sourceId: string; title?: string },
    opts?: { targetStageKey?: string; dueDate?: string },
  ) => {
    if (!storeId) return;
    try {
      const firstStageKey = stages.find((s) => s.is_visible !== false)?.stage_key || "todo";
      const res = await convertInboxItemToTask({
        data: {
          store_id: storeId,
          kind: item.kind,
          source_id: item.sourceId,
          project_id: selectedProjectId || null,
          target_stage_key: opts?.targetStageKey || firstStageKey,
          due_date: opts?.dueDate || null,
        },
      });
      toast.success(
        res?.alreadyExisted
          ? "Item já estava no quadro de tarefas."
          : opts?.dueDate
            ? "Demanda agendada no calendário!"
            : "Demanda movida do Inbox para o Pipe!",
      );
      await reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao converter item do Inbox");
    }
  };

  const handleDropInboxPayload = (rawPayload: string, opts: { targetStageKey?: string; dueDate?: string }) => {
    try {
      const parsed = JSON.parse(rawPayload) as {
        kind: "email" | "form" | "draft";
        sourceId: string;
        title?: string;
      };
      if (parsed?.kind && parsed?.sourceId) {
        void handleConvertInboxItem(parsed, opts);
      }
    } catch {
      // payload ignorado
    }
  };

  const handleRescheduleCalendarTask = async (taskId: string, dueIso: string) => {
    if (!storeId) return;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: taskId, due_date: dueIso },
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, due_date: dueIso } : t)));
      toast.success("Prazo reagendado");
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao reagendar tarefa");
    }
  };

  const handleDismissInboxItem = async (item: TaskInboxItem) => {
    if (!storeId) return;
    try {
      await dismissTaskInboxItem({
        data: { store_id: storeId, kind: item.kind, source_id: item.sourceId },
      });
      setInboxItems((prev) => prev.filter((x) => x.id !== item.id));
      toast.success("Item dispensado do Inbox");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao dispensar item do Inbox");
    }
  };

  const handleReorderTaskInStage = async (stageKey: string, orderedTaskIds: string[]) => {
    if (!storeId || orderedTaskIds.length === 0) return;
    const rankMap = new Map(orderedTaskIds.map((id, idx) => [id, idx]));
    setTasks((prev) =>
      prev
        .map((t) => (rankMap.has(t.id) ? { ...t, sort_order: rankMap.get(t.id) } : t))
        .sort((a, b) => (a.sort_order ?? 9999) - (b.sort_order ?? 9999)),
    );
    try {
      await reorderTasksInColumn({
        data: { store_id: storeId, stage_key: stageKey, ordered_task_ids: orderedTaskIds },
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar ordenação");
      void reloadTasks();
    }
  };

  const savedTemplates = useMemo(
    () => tasks.filter((t) => Boolean(t.is_template) && t.status !== "archived"),
    [tasks],
  );

  // Mover fase no Pipe (com validação de regras/WIP e automações server-side)
  const handleMoveTaskPhase = async (
    task: WorkspaceTask,
    targetStageKey: string,
    orderedTaskIdsAfterMove?: string[],
  ) => {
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
    const rankMap = orderedTaskIdsAfterMove
      ? new Map(orderedTaskIdsAfterMove.map((id, idx) => [id, idx]))
      : null;

    setTasks((prev) =>
      prev
        .map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: nextStatus,
                kanban_column_id: targetStageKey,
                phase_entered_at: new Date().toISOString(),
                ...(rankMap?.has(t.id) ? { sort_order: rankMap.get(t.id) } : {}),
              }
            : rankMap?.has(t.id)
              ? { ...t, sort_order: rankMap.get(t.id) }
              : t,
        )
        .sort((a, b) => (rankMap ? (a.sort_order ?? 9999) - (b.sort_order ?? 9999) : 0)),
    );

    try {
      const res = await moveTaskToPhase({
        data: {
          store_id: storeId,
          task_id: task.id,
          target_stage_key: targetStageKey,
        },
      });
      if (orderedTaskIdsAfterMove && orderedTaskIdsAfterMove.length > 0 && storeId) {
        await reorderTasksInColumn({
          data: {
            store_id: storeId,
            stage_key: targetStageKey,
            ordered_task_ids: orderedTaskIdsAfterMove,
          },
        });
      }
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

  const handleQuickAdd = async (params: {
    title: string;
    priority?: TaskPriority;
    stageKey?: string;
  }) => {
    const cleanTitle = params.title.trim();
    if (!cleanTitle || !storeId) return;
    const firstStage = stages.find((s) => s.is_visible !== false);
    const targetStageKey = params.stageKey || firstStage?.stage_key || "todo";
    const targetStage = stages.find((s) => s.stage_key === targetStageKey);
    const resolvedStatus = resolveCanonicalStatusForPhase(targetStageKey, targetStage?.purpose);
    const effectivePriority: TaskPriority =
      params.priority || (activeTab === "urgent" ? "urgent" : "medium");

    try {
      await createWorkspaceTask({
        data: {
          store_id: storeId,
          title: cleanTitle,
          priority: effectivePriority,
          status: resolvedStatus,
          kanban_column_id: targetStageKey,
          project_id: selectedProjectId || null,
          is_my_day: activeTab === "my-day",
        },
      });
      if (activeTab === "done" && resolvedStatus !== "done") {
        setActiveTab("all");
      }
      toast.success("Tarefa criada");
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar tarefa rápida");
      throw err;
    }
  };

  const handleRestoreTask = async (task: WorkspaceTask) => {
    if (!storeId) return;
    const firstStage = stages.find((s) => s.is_visible !== false);
    const fallbackStatus = resolveCanonicalStatusForPhase(
      firstStage?.stage_key || "todo",
      firstStage?.purpose,
    );
    try {
      await restoreWorkspaceTask({
        data: {
          store_id: storeId,
          task_id: task.id,
          previous_status: fallbackStatus,
        },
      });
      toast.success("Tarefa restaurada");
      void reloadTasks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao restaurar tarefa");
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
    action: "move_phase" | "set_priority" | "toggle_my_day" | "assign" | "archive" | "restore",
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
      const raw = String(val ?? "");
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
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
      const cf = (t.custom_fields || {}) as Record<string, any>;
      if ((t.inbox_status || cf.inbox_status) === "inbox") return false;

      const taskProjectId = t.project_id || cf.project_id || null;
      if (selectedProjectId) {
        if (taskProjectId !== selectedProjectId) return false;
      } else if (projectLinkFilter === "standalone" && taskProjectId) {
        return false;
      } else if (projectLinkFilter === "with_project" && !taskProjectId) {
        return false;
      }

      if (!showAutoHidden && activeTab !== "archived") {
        const stageKey = t.kanban_column_id || t.status || "todo";
        const stageCfg = stages.find((s) => s.stage_key === stageKey);
        if (
          shouldHideCardInStage({
            card: t as any,
            stage: stageCfg || null,
            actorId: currentUserId || null,
          })
        ) {
          return false;
        }
      }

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

      if (labelFilter !== "all") {
        const ids = Array.isArray(t.label_ids) && t.label_ids.length > 0
          ? t.label_ids
          : Array.isArray(cf.label_ids)
            ? cf.label_ids
            : [];
        if (!ids.includes(labelFilter)) return false;
      }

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
    selectedProjectId,
    projectLinkFilter,
    showAutoHidden,
    stages,
    currentUserId,
    labelFilter,
    activeTab,
    priorityFilter,
    contextFilter,
    assigneeFilter,
    sectorFilter,
    dueFilter,
    searchQuery,
    sortBy,
  ]);

  const autoHiddenCount = useMemo(() => {
    if (activeTab === "archived") return 0;
    return tasks.filter((t) => {
      const cf = (t.custom_fields || {}) as Record<string, any>;
      if ((t.inbox_status || cf.inbox_status) === "inbox" || t.status === "archived") return false;
      const stageKey = t.kanban_column_id || t.status || "todo";
      const stageCfg = stages.find((s) => s.stage_key === stageKey);
      return shouldHideCardInStage({
        card: t as any,
        stage: stageCfg || null,
        actorId: currentUserId || null,
      });
    }).length;
  }, [tasks, stages, currentUserId, activeTab]);

  // Higieniza seleção em lote sempre que a coleção visível ou aba mudar
  useEffect(() => {
    setSelectedTaskIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleIds = new Set(filteredTasks.map((t) => t.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [filteredTasks]);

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

  const clearFacetFilters = () => {
    setAssigneeFilter("all");
    setPriorityFilter("all");
    setDueFilter("all");
    setSectorFilter("all");
    setContextFilter("all");
    setProjectLinkFilter("all");
    setLabelFilter("all");
  };

  const clearAllFilters = () => {
    setSearchQuery("");
    clearFacetFilters();
    setSortBy("default");
  };

  const totalFacetFiltersCount = [
    assigneeFilter !== "all",
    priorityFilter !== "all",
    dueFilter !== "all",
    sectorFilter !== "all",
    contextFilter !== "all",
    projectLinkFilter !== "all",
    labelFilter !== "all",
  ].filter(Boolean).length;

  const popoverBadgeCount = [
    assigneeFilter !== "all" && assigneeFilter !== currentUserId,
    priorityFilter !== "all",
    dueFilter !== "all" && dueFilter !== "overdue",
    sectorFilter !== "all",
    contextFilter !== "all",
    projectLinkFilter !== "all",
    labelFilter !== "all",
  ].filter(Boolean).length;

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId],
  );

  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label || "Ordem";

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = [];
    if (assigneeFilter !== "all" && assigneeFilter !== currentUserId) {
      const staffName =
        assigneeFilter === "unassigned"
          ? "Sem responsável"
          : (resources.staff || []).find((s) => s.id === assigneeFilter)?.full_name || "Responsável";
      chips.push({
        id: "assignee",
        label: `Responsável: ${staffName}`,
        onRemove: () => setAssigneeFilter("all"),
      });
    }
    if (priorityFilter !== "all") {
      const label =
        PRIORITY_FILTER_OPTIONS.find((opt) => opt.value === priorityFilter)?.label || priorityFilter;
      chips.push({
        id: "priority",
        label: `Prioridade: ${label}`,
        onRemove: () => setPriorityFilter("all"),
      });
    }
    if (dueFilter !== "all" && dueFilter !== "overdue") {
      const label = DUE_FILTER_OPTIONS.find((opt) => opt.value === dueFilter)?.label || dueFilter;
      chips.push({
        id: "due",
        label: `Prazo: ${label}`,
        onRemove: () => setDueFilter("all"),
      });
    }
    if (sectorFilter !== "all") {
      const label =
        SAC_FUNCTION_ROLES.find((r) => r.key === sectorFilter)?.shortLabel || sectorFilter;
      chips.push({
        id: "sector",
        label: `Setor: ${label}`,
        onRemove: () => setSectorFilter("all"),
      });
    }
    if (contextFilter !== "all") {
      const label =
        CONTEXT_TYPE_LABELS[contextFilter as keyof typeof CONTEXT_TYPE_LABELS] || contextFilter;
      chips.push({
        id: "context",
        label: `Contexto: ${label}`,
        onRemove: () => setContextFilter("all"),
      });
    }
    if (projectLinkFilter !== "all") {
      chips.push({
        id: "projectLink",
        label: projectLinkFilter === "standalone" ? "Vínculo: Sem projeto" : "Vínculo: Com projeto",
        onRemove: () => setProjectLinkFilter("all"),
      });
    }
    return chips;
  }, [assigneeFilter, currentUserId, resources.staff, priorityFilter, dueFilter, sectorFilter, contextFilter, projectLinkFilter]);

  const mobileFilterGroups: FilterGroup[] = useMemo(
    () => [
      {
        id: "assignee",
        label: "Responsável",
        value: assigneeFilter,
        onChange: setAssigneeFilter,
        options: [
          { value: "all", label: "Todos" },
          { value: "unassigned", label: "Sem responsável" },
          ...(resources.staff || []).map((s) => ({ value: s.id, label: s.full_name })),
        ],
      },
      {
        id: "priority",
        label: "Prioridade",
        value: priorityFilter,
        onChange: setPriorityFilter,
        options: PRIORITY_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
      },
      {
        id: "due",
        label: "Prazo",
        value: dueFilter,
        onChange: setDueFilter,
        options: DUE_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
      },
      {
        id: "sector",
        label: "Setor",
        value: sectorFilter,
        onChange: setSectorFilter,
        options: [
          { value: "all", label: "Todos" },
          ...SAC_FUNCTION_ROLES.map((r) => ({ value: r.key, label: r.shortLabel })),
        ],
      },
      {
        id: "context",
        label: "Contexto",
        value: contextFilter,
        onChange: setContextFilter,
        options: [
          { value: "all", label: "Todos" },
          ...Object.entries(CONTEXT_TYPE_LABELS).map(([value, label]) => ({ value, label })),
        ],
      },
      {
        id: "projectLink",
        label: "Vínculo com Projeto",
        value: projectLinkFilter,
        onChange: (v) => setProjectLinkFilter(v as "all" | "standalone" | "with_project"),
        options: [
          { value: "all", label: "Todas" },
          { value: "standalone", label: "Sem projeto (avulsas)" },
          { value: "with_project", label: "Vinculadas a projeto" },
        ],
      },
    ],
    [assigneeFilter, priorityFilter, dueFilter, sectorFilter, contextFilter, projectLinkFilter, resources.staff],
  );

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
      ref={toolbarContainerRef}
      className={cn(
        "flex flex-col gap-3 flex-1 min-h-0",
        viewMode === "kanban" && "sm:h-full sm:overflow-hidden",
      )}
    >
      {/* ── 1. Toolbar Canônica Unificada do Workspace ── */}
      <WorkspaceCanonicalToolbar
        className="shrink-0"
        title="Tarefas"
        tabs={[
          {
            id: "my-day",
            label: "Meu Dia",
            icon: Sun,
            count: activeNonArchivedTasks.filter((t) => t.is_my_day && t.status !== "done").length,
          },
          {
            id: "all",
            label: "Todas",
            icon: ListTodo,
            count: activeNonArchivedTasks.filter((t) => t.status !== "done").length,
          },
          {
            id: "urgent",
            label: "Urgentes",
            icon: Flame,
            count: activeNonArchivedTasks.filter((t) => (t.priority === "urgent" || t.priority === "high") && t.status !== "done").length,
          },
          {
            id: "done",
            label: "Concluídas",
            icon: CheckCircle2,
            count: activeNonArchivedTasks.filter((t) => t.status === "done").length,
          },
          {
            id: "archived",
            label: "Arquivadas",
            icon: Archive,
            count: tasks.filter((t) => t.status === "archived").length,
          },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as any)}
        viewModes={[
          { id: "kanban", label: "Kanban", icon: Kanban },
          { id: "grouped", label: "Projetos", icon: LayoutList },
          { id: "table", label: "Planilha", icon: ListTodo },
          { id: "calendar", label: "Calendário", icon: Calendar },
        ]}
        activeViewMode={viewMode}
        onViewModeChange={(id) => setViewMode(id as any)}
        searchPlaceholder="Buscar tarefa, código, cliente..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenDashboard={() => setIsDashboardOpen(true)}
        dashboardLabel="Métricas"
        onConfigureColumns={
          activeTab !== "archived" && viewMode !== "calendar"
            ? () => setIsCustomizerOpen(true)
            : undefined
        }
        secondaryActions={[
          {
            label: "Atualizar",
            icon: RefreshCw,
            onClick: () => void reloadTasks(),
            disabled: isReloading,
          },
          {
            label: `Exportar CSV (${filteredTasks.length})`,
            icon: Download,
            onClick: handleExportCsv,
            disabled: filteredTasks.length === 0,
          },
        ]}
        primaryAction={{
          label: "Nova Tarefa",
          icon: Plus,
          onClick: () => openNewTask(),
        }}
        filterSlot={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={projectsSidebarOpen || Boolean(selectedProjectId) ? "secondary" : "outline"}
              size="sm"
              onClick={() => setProjectsSidebarOpen((v) => !v)}
              aria-pressed={projectsSidebarOpen}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FolderKanban className="size-4 text-primary" />
              <span className="max-w-28 truncate">{activeProject ? activeProject.name : "Projetos"}</span>
              {projects.length > 0 && !activeProject && (
                <span className="px-2 h-4 inline-flex items-center rounded bg-muted text-muted-foreground text-3xs font-mono font-bold tabular-nums">
                  {projects.length}
                </span>
              )}
            </Button>

            <Button
              type="button"
              variant={inboxOpen ? "secondary" : "outline"}
              size="sm"
              onClick={() => setInboxOpen((v) => !v)}
              aria-pressed={inboxOpen}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Inbox className="size-4 text-primary" />
              <span>Inbox</span>
              {inboxItems.length > 0 && (
                <span className="px-2 h-5 min-w-5 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground text-3xs font-mono font-bold tabular-nums">
                  {inboxItems.length}
                </span>
              )}
            </Button>

            {currentUserId && (
              <Button
                type="button"
                variant={assigneeFilter === currentUserId ? "secondary" : "outline"}
                size="sm"
                onClick={() => setAssigneeFilter((prev) => (prev === currentUserId ? "all" : currentUserId))}
                aria-pressed={assigneeFilter === currentUserId}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <UserCheck className="size-4" />
                <span>Minhas</span>
              </Button>
            )}

            <Button
              type="button"
              variant={dueFilter === "overdue" ? "destructive" : "outline"}
              size="sm"
              onClick={() => setDueFilter((prev) => (prev === "overdue" ? "all" : "overdue"))}
              aria-pressed={dueFilter === "overdue"}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AlertCircle className="size-4" />
              <span>Atrasadas</span>
            </Button>

            {isCompact ? (
              <Button
                type="button"
                variant={popoverBadgeCount > 0 ? "secondary" : "outline"}
                size="sm"
                onClick={() => setIsFiltersOpen(true)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SlidersHorizontal className="size-4" />
                <span>Filtros</span>
                {popoverBadgeCount > 0 && (
                  <span className="px-1 h-5 min-w-5 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground text-xs font-mono font-bold tabular-nums">
                    {popoverBadgeCount}
                  </span>
                )}
              </Button>
            ) : (
              <Popover open={isFiltersOpen} onOpenChange={setIsFiltersOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant={popoverBadgeCount > 0 ? "secondary" : "outline"}
                    size="sm"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <SlidersHorizontal className="size-4 text-muted-foreground" />
                    <span>Filtros</span>
                    {popoverBadgeCount > 0 && (
                      <span className="px-1 h-5 min-w-5 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground text-xs font-mono font-bold tabular-nums">
                        {popoverBadgeCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <span className="text-xs font-semibold text-foreground">Filtros</span>
                    {totalFacetFiltersCount > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearFacetFilters}
                        className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Limpar
                      </Button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Responsável</span>
                      <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
                        <SelectTrigger
                          aria-label="Filtrar por responsável"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todos" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all" className="text-xs">Todos</SelectItem>
                          <SelectItem value="unassigned" className="text-xs">Sem responsável</SelectItem>
                          {(resources.staff || []).map((s) => (
                            <SelectItem key={s.id} value={s.id} className="text-xs">
                              {s.full_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Prioridade</span>
                        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                          <SelectTrigger
                            aria-label="Filtrar por prioridade"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <SelectValue placeholder="Todas" />
                          </SelectTrigger>
                          <SelectContent>
                            {PRIORITY_FILTER_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Prazo</span>
                        <Select value={dueFilter} onValueChange={setDueFilter}>
                          <SelectTrigger
                            aria-label="Filtrar por prazo"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <SelectValue placeholder="Todos" />
                          </SelectTrigger>
                          <SelectContent>
                            {DUE_FILTER_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Setor</span>
                        <Select value={sectorFilter} onValueChange={setSectorFilter}>
                          <SelectTrigger
                            aria-label="Filtrar por setor"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <SelectValue placeholder="Todos" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all" className="text-xs">Todos</SelectItem>
                            {SAC_FUNCTION_ROLES.map((r) => (
                              <SelectItem key={r.key} value={r.key} className="text-xs">
                                {r.shortLabel}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Contexto</span>
                        <Select value={contextFilter} onValueChange={setContextFilter}>
                          <SelectTrigger
                            aria-label="Filtrar por contexto"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <SelectValue placeholder="Todos" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all" className="text-xs">Todos</SelectItem>
                            {Object.entries(CONTEXT_TYPE_LABELS).map(([value, label]) => (
                              <SelectItem key={value} value={value} className="text-xs">
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Vínculo com Projeto</span>
                      <Select
                        value={projectLinkFilter}
                        onValueChange={(v) =>
                          setProjectLinkFilter(v as "all" | "standalone" | "with_project")
                        }
                      >
                        <SelectTrigger
                          aria-label="Filtrar por vínculo com projeto"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todas" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all" className="text-xs">Todas</SelectItem>
                          <SelectItem value="standalone" className="text-xs">Sem projeto (avulsas)</SelectItem>
                          <SelectItem value="with_project" className="text-xs">Vinculadas a projeto</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {labelsCatalog.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Etiqueta (Label)</span>
                        <Select value={labelFilter} onValueChange={setLabelFilter}>
                          <SelectTrigger
                            aria-label="Filtrar por etiqueta"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <SelectValue placeholder="Todas" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all" className="text-xs">Todas</SelectItem>
                            {labelsCatalog.map((lbl) => (
                              <SelectItem key={lbl.id} value={lbl.id} className="text-xs">
                                {lbl.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={sortBy !== "default" ? "secondary" : "outline"}
                  size="sm"
                  aria-label="Ordenar tarefas"
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUpDown className="size-4 text-muted-foreground" />
                  <span>{sortBy === "default" ? "Ordem" : activeSortLabel}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                  Ordenar por
                </DropdownMenuLabel>
                {SORT_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={opt.value}
                    onSelect={() => setSortBy(opt.value)}
                    className="text-xs justify-between cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    {sortBy === opt.value && <Check className="size-4 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      >
        {/* Barra Auxiliar Condicional: só aparece quando há cronômetro ativo ou chips de filtro */}
        {(activeTimerTask || activeFilterChips.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                <div className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 h-11 min-h-11 sm:h-8 sm:min-h-8 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTask(activeTimerTask);
                      setDetailOpen(true);
                    }}
                    className="inline-flex items-center gap-2 font-mono font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 min-h-11 sm:min-h-0"
                    title={`Timer ativo: ${activeTimerTask.title}`}
                  >
                    <Timer className="size-4 animate-pulse motion-reduce:animate-none" />
                    <span className="tabular-nums">{clock}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStopActiveTimer}
                    aria-label="Pausar cronômetro ativo"
                    title="Pausar cronômetro"
                    className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-md text-primary hover:bg-primary/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Square className="size-3 fill-current" />
                  </button>
                </div>
              );
            })()}

            {activeFilterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remover filtro ${chip.label}`}
                className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-full border border-border/80 bg-muted/50 hover:bg-muted text-xs font-medium text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{chip.label}</span>
                <X className="size-3 text-muted-foreground" />
              </button>
            ))}

            {activeFilterChips.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" />
                <span>Limpar filtros</span>
              </Button>
            )}
          </div>
        )}
      </WorkspaceCanonicalToolbar>

      {/* ── 2. Área Principal de Visualização (Sidebar Projetos + Inbox Dock + Kanban / Agrupado / Planilha / Calendário) ── */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {projectsSidebarOpen && !isCompact && (
          <TaskProjectsSidebar
            storeId={storeId}
            projects={projects}
            tasks={tasks}
            staff={resources.staff || []}
            selectedProjectId={selectedProjectId}
            inboxCount={inboxItems.length}
            inboxOpen={inboxOpen}
            onSelectProject={(pid) => {
              setProjectsHomeOpen(false);
              setSelectedProjectId(pid);
              setProjectSubTab("tasks");
              syncUrlSearch({ projectId: pid });
            }}
            onOpenProjectsHome={() => {
              setSelectedProjectId(null);
              setProjectsHomeOpen(true);
              syncUrlSearch({ projectId: null });
            }}
            projectsHomeOpen={projectsHomeOpen}
            onSelectMyDay={() => {
              setProjectsHomeOpen(false);
              setSelectedProjectId(null);
              setActiveTab("my-day");
              syncUrlSearch({ projectId: null, tab: "my-day" });
            }}
            onToggleInbox={() => setInboxOpen((v) => !v)}
            onProjectsChanged={setProjects}
            onCollapse={() => setProjectsSidebarOpen(false)}
            editingProject={editingProject}
            onClearEditingProject={() => setEditingProject(null)}
          />
        )}

        {isCompact && (
          <Sheet open={projectsSidebarOpen} onOpenChange={setProjectsSidebarOpen}>
            <SheetContent side="left" className="w-80 max-w-full p-0 overflow-y-auto pt-safe-modal">
              <SheetHeader className="sr-only">
                <SheetTitle>Projetos do Workspace</SheetTitle>
              </SheetHeader>
              <TaskProjectsSidebar
                storeId={storeId}
                projects={projects}
                tasks={tasks}
                staff={resources.staff || []}
                selectedProjectId={selectedProjectId}
                inboxCount={inboxItems.length}
                inboxOpen={inboxOpen}
                onSelectProject={(pid) => {
                  setProjectsHomeOpen(false);
                  setSelectedProjectId(pid);
                  setProjectSubTab("tasks");
                  syncUrlSearch({ projectId: pid });
                  setProjectsSidebarOpen(false);
                }}
                onOpenProjectsHome={() => {
                  setSelectedProjectId(null);
                  setProjectsHomeOpen(true);
                  syncUrlSearch({ projectId: null });
                  setProjectsSidebarOpen(false);
                }}
                projectsHomeOpen={projectsHomeOpen}
                onSelectMyDay={() => {
                  setProjectsHomeOpen(false);
                  setSelectedProjectId(null);
                  setActiveTab("my-day");
                  syncUrlSearch({ projectId: null, tab: "my-day" });
                  setProjectsSidebarOpen(false);
                }}
                onToggleInbox={() => {
                  setInboxOpen((v) => !v);
                  setProjectsSidebarOpen(false);
                }}
                onProjectsChanged={setProjects}
                onCollapse={() => setProjectsSidebarOpen(false)}
                editingProject={editingProject}
                onClearEditingProject={() => setEditingProject(null)}
              />
            </SheetContent>
          </Sheet>
        )}

        {inboxOpen && !isCompact && (
          <TaskInboxDock
            storeId={storeId}
            items={inboxItems}
            loading={isReloading}
            activeProjectId={selectedProjectId}
            onRefresh={() => void reloadTasks()}
            onConvertItem={(item) => handleConvertInboxItem(item)}
            onDismissItem={handleDismissInboxItem}
            onQuickCaptureCreated={() => void reloadTasks()}
            onClose={() => setInboxOpen(false)}
          />
        )}

        {isCompact && (
          <Sheet open={inboxOpen} onOpenChange={setInboxOpen}>
            <SheetContent
              side="bottom"
              className="max-h-dvh p-0 overflow-y-auto pt-safe-modal pb-safe"
            >
              <SheetHeader className="sr-only">
                <SheetTitle>Inbox de Demandas</SheetTitle>
              </SheetHeader>
              <TaskInboxDock
                storeId={storeId}
                items={inboxItems}
                loading={isReloading}
                activeProjectId={selectedProjectId}
                onRefresh={() => void reloadTasks()}
                onConvertItem={async (item) => {
                  await handleConvertInboxItem(item);
                  setInboxOpen(false);
                }}
                onDismissItem={handleDismissInboxItem}
                onQuickCaptureCreated={() => void reloadTasks()}
                onClose={() => setInboxOpen(false)}
              />
            </SheetContent>
          </Sheet>
        )}

        <div
          className={cn(
            "flex-1 min-w-0 min-h-0 flex flex-col gap-3",
            viewMode === "kanban" && activeTab !== "archived" && "sm:overflow-hidden",
            viewMode !== "kanban" && "overflow-y-auto scrollbar-waesy",
          )}
        >
          {activeProject && (
            <TaskProjectHeader
              project={activeProject}
              tasks={filteredTasks}
              stages={stages}
              staff={resources.staff || []}
              activeSubTab={projectSubTab}
              inboxCount={inboxItems.length}
              onSubTabChange={(sub) => {
                setProjectSubTab(sub);
                if (sub === "timeline") setViewMode("calendar");
                else if (sub === "tasks" && viewMode === "calendar") setViewMode("kanban");
              }}
              onOpenInbox={() => setInboxOpen(true)}
              onEditProject={(proj) => {
                setProjectsSidebarOpen(true);
                setEditingProject(proj);
              }}
              onNewTaskClick={() => openNewTask()}
            />
          )}

          {projectsHomeOpen ? (
            <div className="space-y-4 overflow-y-auto pb-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-foreground">Projetos do Workspace</h2>
                  <p className="text-xs text-muted-foreground">
                    {projects.length} projeto(s) ativo(s)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setProjectsHomeOpen(false)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs"
                  >
                    Voltar ao Quadro
                  </Button>
                </div>
              </div>

              {projects.length === 0 ? (
                <EmptyState
                  title="Nenhum projeto criado"
                  description="Abra a barra lateral de Projetos para criar o primeiro projeto multi-etapas."
                  actionLabel="Abrir Projetos"
                  onAction={() => setProjectsSidebarOpen(true)}
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {projects.map((proj) => {
                    const projTasks = tasks.filter(
                      (t) =>
                        t.status !== "archived" &&
                        (t.project_id || (t.custom_fields as any)?.project_id) === proj.id,
                    );
                    const done = projTasks.filter((t) => t.status === "done").length;
                    const overdue = projTasks.filter(
                      (t) =>
                        t.status !== "done" &&
                        t.due_date &&
                        new Date(t.due_date).getTime() < Date.now(),
                    ).length;
                    const pct = projTasks.length > 0 ? Math.round((done / projTasks.length) * 100) : 0;
                    const preset = CARD_COLOR_PRESETS[proj.color_token] || CARD_COLOR_PRESETS.primary;
                    const projMembers = (proj.member_ids || [])
                      .map((id) => (resources.staff || []).find((s) => s.id === id))
                      .filter(Boolean);

                    return (
                      <div
                        key={proj.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setProjectsHomeOpen(false);
                          setSelectedProjectId(proj.id);
                          setProjectSubTab("tasks");
                          syncUrlSearch({ projectId: proj.id });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setProjectsHomeOpen(false);
                            setSelectedProjectId(proj.id);
                            setProjectSubTab("tasks");
                            syncUrlSearch({ projectId: proj.id });
                          }
                        }}
                        className="rounded-2xl border border-border/60 bg-card hover:border-primary/40 transition-colors overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {proj.cover_image_url ? (
                          <div className="w-full h-24 bg-muted overflow-hidden border-b border-border/40">
                            <img
                              src={proj.cover_image_url}
                              alt={proj.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className={cn("h-2 w-full", preset.headerBarClass)} />
                        )}
                        <div className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-foreground truncate">{proj.name}</h3>
                              {proj.description && (
                                <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                                  {proj.description}
                                </p>
                              )}
                            </div>
                            {overdue > 0 && (
                              <span className="px-2 py-1 rounded-md bg-destructive/15 text-destructive text-3xs font-mono font-semibold shrink-0">
                                {overdue} atrasada(s)
                              </span>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-2xs font-mono text-muted-foreground tabular-nums">
                              <span>
                                {done}/{projTasks.length} concluída(s)
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                              <div
                                className={cn("h-full rounded-full", pct === 100 ? "bg-success" : "bg-primary")}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 text-2xs text-muted-foreground">
                            <span>
                              {proj.due_date
                                ? `Prazo ${new Date(proj.due_date).toLocaleDateString("pt-BR")}`
                                : "Sem prazo definido"}
                            </span>
                            <span>{projMembers.length} membro(s)</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : isReloading && tasks.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Skeleton className="h-64 rounded-2xl" />
              <Skeleton className="h-64 rounded-2xl" />
              <Skeleton className="h-64 rounded-2xl" />
              <Skeleton className="h-64 rounded-2xl" />
            </div>
          ) : (viewMode as string) === "calendar" && activeTab !== "archived" ? (
            <TaskCalendarView
              tasks={filteredTasks}
              onSelectTask={(task) => {
                setSelectedTask(task);
                setDetailOpen(true);
              }}
              onAddTaskOnDate={(dateStr) => openNewTask({ dueDate: dateStr })}
              onDropInboxItemOnDate={(payload, dueIso) =>
                handleDropInboxPayload(payload, { dueDate: dueIso })
              }
              onRescheduleTask={(taskId, dueIso) => void handleRescheduleCalendarTask(taskId, dueIso)}
            />
          ) : (viewMode as string) === "grouped" && activeTab !== "archived" ? (
            <TaskGroupedListView
              tasks={filteredTasks}
              stages={stages}
              labelsCatalog={labelsCatalog}
              onToggleStatus={handleToggleStatus}
              onToggleMyDay={handleToggleMyDay}
              onSelectTask={(t) => {
                setSelectedTask(t);
                setDetailOpen(true);
                syncUrlSearch({ taskId: t.id });
              }}
              onAddTaskInStage={(stageKey) => openNewTask({ stageKey })}
              onQuickAddTask={handleQuickAdd}
            />
          ) : viewMode === "kanban" && activeTab !== "archived" ? (
            filteredTasks.length === 0 && (searchQuery.trim().length > 0 || totalFacetFiltersCount > 0) ? (
              <EmptyState
                title="Nenhuma tarefa encontrada"
                description="Ajuste a busca ou os filtros aplicados para visualizar tarefas no quadro."
                actionLabel="Limpar filtros"
                onAction={clearAllFilters}
              />
            ) : (
              <div className="space-y-2">
                {autoHiddenCount > 0 && (
                  <div className="flex items-center justify-end px-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAutoHidden((prev) => !prev)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showAutoHidden
                        ? `Ocultar automáticos (${autoHiddenCount})`
                        : `Mostrar ocultos (${autoHiddenCount})`}
                    </Button>
                  </div>
                )}
              <TaskKanbanBoard
                tasks={filteredTasks.map((t) =>
                  boardPresenceByTaskId[t.id]
                    ? { ...t, active_editor: boardPresenceByTaskId[t.id] }
                    : t,
                )}
                stages={stages}
                labelsCatalog={labelsCatalog}
                projectsCatalog={projects}
                showProjectBadges={!selectedProjectId}
                defaultQuickPriority={activeTab === "urgent" ? "urgent" : "medium"}
                onToggleStatus={handleToggleStatus}
                onToggleMyDay={handleToggleMyDay}
                onSelectTask={(task) => {
                  setSelectedTask(task);
                  setDetailOpen(true);
                }}
                onMoveTaskPhase={handleMoveTaskPhase}
                onReorderTaskInStage={(stageKey, orderedIds) =>
                  void handleReorderTaskInStage(stageKey, orderedIds)
                }
                onDropInboxItem={(payload, targetStageKey) =>
                  handleDropInboxPayload(payload, { targetStageKey })
                }
                onNewTaskClick={(stageKey) => openNewTask({ stageKey })}
                onQuickAddTask={handleQuickAdd}
              />
              </div>
            )
          ) : (
          <div className="flex flex-col gap-3 flex-1 min-h-0">
            {selectedTaskIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-primary/30 bg-primary/5">
                <span className="text-xs font-semibold text-foreground">
                  {selectedTaskIds.size} selecionada(s)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {activeTab === "archived" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bulkWorking}
                      onClick={() => void handleBulkAction("restore")}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Restaurar</span>
                    </Button>
                  ) : (
                    <>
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

                      {(resources.staff || []).length > 0 && (
                        <select
                          aria-label="Atribuir responsável às selecionadas"
                          defaultValue=""
                          disabled={bulkWorking}
                          onChange={(e) => {
                            if (e.target.value) {
                              void handleBulkAction("assign", {
                                assignee_id: e.target.value === "__none__" ? null : e.target.value,
                              });
                              e.target.value = "";
                            }
                          }}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/80 bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="">Atribuir...</option>
                          <option value="__none__">Remover responsável</option>
                          {(resources.staff || []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.full_name}
                            </option>
                          ))}
                        </select>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={bulkWorking}
                        onClick={() => void handleBulkAction("toggle_my_day", { is_my_day: true })}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium gap-1 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Archive className="size-3.5" />
                        <span>Arquivar</span>
                      </Button>
                    </>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTaskIds(new Set())}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              onRestoreTask={handleRestoreTask}
              onSelectTask={(t) => {
                setSelectedTask(t);
                setDetailOpen(true);
              }}
              emptyTitle={
                activeTab === "archived"
                  ? "Nenhuma tarefa arquivada"
                  : activeTab === "my-day"
                    ? "Nenhuma tarefa focada hoje"
                    : "Nenhuma tarefa encontrada"
              }
              emptyDescription={
                activeTab === "archived"
                  ? "Tarefas arquivadas aparecem aqui e podem ser restauradas a qualquer momento."
                  : "Ajuste os filtros ativos ou crie uma nova tarefa para iniciar o fluxo."
              }
            />
          </div>
        )}
        </div>
      </div>

      {/* ── 3. Painel de Métricas Sob Demanda (Lead Time, Atrasos & Produtividade por Membro) ── */}
      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Métricas de Tarefas"
        description="Lead time, cumprimento de prazos e produtividade por membro."
        metrics={dashboardMetrics}
        contextualModule="tarefas"
        projectId={selectedProjectId}
      >
        {analytics.byMember.length > 0 && (
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Produtividade por Membro
            </h3>
            <div className="w-full overflow-x-auto table-container border-y border-border/60">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-xs uppercase tracking-wider text-muted-foreground">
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
        initialProjectId={selectedProjectId}
        stages={stages}
        resources={resources}
        projectsCatalog={projects}
        labelsCatalog={labelsCatalog}
        onLabelsCatalogUpdated={setLabelsCatalog}
        onTaskCreated={reloadTasks}
      />

      {/* ── 6. Dossiê Completo de Visualização & Edição ── */}
      <TaskDetailSheet
        task={selectedTask}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        storeId={storeId}
        currentUserId={currentUserId}
        stages={stages}
        allTasks={tasks}
        resources={resources}
        projectsCatalog={projects}
        labelsCatalog={labelsCatalog}
        onLabelsCatalogUpdated={setLabelsCatalog}
        canPermanentDelete={canPermanentDelete}
        onTaskUpdated={reloadTasks}
      />

      {/* ── 7. Bottom Sheet Nativo de Filtros no Mobile (< 600px) ── */}
      {isCompact && (
        <FilterBottomSheet
          open={isFiltersOpen}
          onOpenChange={setIsFiltersOpen}
          title="Filtros de Tarefas"
          description="Refine o quadro por responsável, prioridade, prazo, setor ou contexto."
          filters={mobileFilterGroups}
          onReset={clearFacetFilters}
        />
      )}
    </div>
  );
}
