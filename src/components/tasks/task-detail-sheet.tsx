import React, { useCallback, useState, useEffect, useRef } from "react";
import {
  X,
  Calendar,
  Star,
  CheckSquare,
  MessageSquare,
  Archive,
  Send,
  Clock,
  Check,
  Plus,
  Play,
  Pause,
  RotateCcw,
  Copy,
  Tag,
  Repeat,
  Link2,
  Paperclip,
  Trash2,
  ArrowUp,
  ArrowDown,
  Users,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Briefcase,
  AtSign,
  History,
  CopyPlus,
  ExternalLink,
  Loader2,
  Eye,
  EyeOff,
  Palette,
  MapPin,
  UserPlus,
  FolderKanban,
  Bookmark,
  Share2,
  CheckCircle2,
  Mail,
  ClipboardList,
  Lock,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components/segmented-control";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import type {
  WorkspaceTask,
  TaskPriority,
  TaskStatus,
  TaskChecklistItem,
  TaskCommentItem,
  TaskAttachmentItem,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskQuickDocument,
  TaskWorkspaceResources,
  TaskContextType,
  TaskCardCover,
  TaskLocationData,
  WorkspaceProject,
  WorkspaceTaskLabel,
} from "./task-types";
import { CONTEXT_TYPE_LABELS, PRIORITY_LABELS } from "./task-types";
import {
  getTaskDetails,
  updateWorkspaceTask,
  moveTaskToPhase,
  toggleTaskMyDay,
  deleteWorkspaceTask,
  permanentlyDeleteWorkspaceTask,
  restoreWorkspaceTask,
  duplicateWorkspaceTask,
  toggleChecklistItem,
  addChecklistItem,
  deleteChecklistItem,
  deleteChecklistGroup,
  renameChecklistGroup,
  reorderChecklistItems,
  addTaskComment,
  startTaskTimer,
  stopTaskTimer,
  resetTaskTimer,
  searchTaskLinkableEntities,
  recordTaskApproval,
  copyChecklistFromTemplate,
} from "@/services/tasks.functions";
import {
  uploadStoreMedia,
  promotePrivateAttachmentToPublicCover,
} from "@/services/storage.functions";
import { getBrowserClient } from "@/lib/supabase";
import {
  TASK_FILE_ACCEPT_ATTR,
  computeTaskSlaState,
  evaluateCardEditPermission,
  evaluatePhaseTransition,
  extractMentionedProfileIds,
  resolveTagTokenClasses,
  validateTaskAttachmentFile,
  validateTaskExternalUrl,
} from "@/lib/tasks/pipe-engine";
import {
  TaskMediaAttachmentsPanel,
  TaskReferenceLinksPanel,
} from "./task-media-and-links";
import { TaskDocumentsPanel } from "./task-documents-panel";
import { KanbanCardIconBadge, TaskCardCoverPicker } from "./task-card-cover-picker";
import { TaskLabelPicker } from "./task-label-picker";
import { TaskLocationPicker } from "./task-location-picker";
import {
  CARD_COLOR_PRESETS,
  COVER_HEIGHT_CLASSES,
  COVER_OBJECT_POSITION_CLASSES,
  buildGoogleMapsSearchUrl,
  getCoverSurfaceStyle,
  groupChecklistItems,
  normalizeTaskCardCover,
  normalizeTaskLocation,
  resolveCardAnimationClass,
  resolveCardColorPreset,
} from "@/lib/tasks/card-appearance";
import { SAC_FUNCTION_ROLES, type SacFunctionRoleKey } from "@/lib/entity-trace-hash";

interface TaskDetailSheetProps {
  task: WorkspaceTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  currentUserId?: string | null;
  stages?: KanbanStageDTO[];
  allTasks?: WorkspaceTask[];
  resources?: TaskWorkspaceResources;
  projectsCatalog?: WorkspaceProject[];
  labelsCatalog?: WorkspaceTaskLabel[];
  onLabelsCatalogUpdated?: (next: WorkspaceTaskLabel[]) => void;
  canPermanentDelete?: boolean;
  onTaskUpdated: () => void;
}

const formatTimer = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) {
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
};

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskDetailSheet({
  task,
  open,
  onOpenChange,
  storeId,
  currentUserId = null,
  stages = [],
  allTasks = [],
  resources,
  projectsCatalog = [],
  labelsCatalog = [],
  onLabelsCatalogUpdated,
  canPermanentDelete = false,
  onTaskUpdated,
}: TaskDetailSheetProps) {
  const [currentTask, setCurrentTask] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editable core fields
  const [titleDraft, setTitleDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [startDateInput, setStartDateInput] = useState("");
  const [dueDateTimeInput, setDueDateTimeInput] = useState("");
  const [expiresAtInput, setExpiresAtInput] = useState("");
  const [tagInput, setTagInput] = useState("");

  // Checklists múltiplos + ocultar concluídos
  const [newChecklistTitle, setNewChecklistTitle] = useState("");
  const [newChecklistGroup, setNewChecklistGroup] = useState("Checklist");
  const [customChecklistGroups, setCustomChecklistGroups] = useState<string[]>([]);
  const [addingNewGroup, setAddingNewGroup] = useState(false);
  const [newGroupNameDraft, setNewGroupNameDraft] = useState("");
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameGroupDraft, setRenameGroupDraft] = useState("");
  const [hideCompletedByGroup, setHideCompletedByGroup] = useState<Record<string, boolean>>({});
  const [draftItemByGroup, setDraftItemByGroup] = useState<Record<string, string>>({});

  // Comments, mentions & timeline
  const [timelineFilter, setTimelineFilter] = useState<"all" | "comments" | "activity">("all");
  const [newCommentText, setNewCommentText] = useState("");
  const [commentAttachments, setCommentAttachments] = useState<TaskAttachmentItem[]>([]);
  const [commentLinks, setCommentLinks] = useState<TaskLinkItem[]>([]);
  const [commentLinkInput, setCommentLinkInput] = useState("");
  const [showCommentLinkInput, setShowCommentLinkInput] = useState(false);
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [uploadingCommentFile, setUploadingCommentFile] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const commentFileRef = useRef<HTMLInputElement>(null);

  // Timer & saving states
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [savingField, setSavingField] = useState(false);
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [isDeletingPermanently, setIsDeletingPermanently] = useState(false);
  const [activeEditors, setActiveEditors] = useState<Array<{ id: string; name: string }>>([]);
  const [approvalNotes, setApprovalNotes] = useState("");
  const [submittingApproval, setSubmittingApproval] = useState(false);

  const visibleStages = stages.length > 0
    ? stages.filter((s) => s.is_visible !== false)
    : [
        { stage_key: "todo", title: "A Fazer", purpose: "inbox" as const, color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
        { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress" as const, color: "var(--primary)", sort_order: 1, is_visible: true },
        { stage_key: "review", title: "Em Revisão", purpose: "review" as const, color: "var(--warning)", sort_order: 2, is_visible: true },
        { stage_key: "done", title: "Concluído", purpose: "won" as const, color: "var(--success)", sort_order: 3, is_visible: true },
      ];

  const [leadOptionCache, setLeadOptionCache] = useState<Record<string, SearchableOption>>({});
  const [customerOptionCache, setCustomerOptionCache] = useState<Record<string, SearchableOption>>({});

  const searchLeadsForDetail = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      if (!storeId) return [];
      const rows = await searchTaskLinkableEntities({
        data: { store_id: storeId, kind: "lead", query, limit: 25 },
      });
      setLeadOptionCache((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.value] = r;
        return next;
      });
      return rows;
    },
    [storeId],
  );

  const searchCustomersForDetail = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      if (!storeId) return [];
      const rows = await searchTaskLinkableEntities({
        data: { store_id: storeId, kind: "customer", query, limit: 25 },
      });
      setCustomerOptionCache((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.value] = r;
        return next;
      });
      return rows;
    },
    [storeId],
  );

  const loadDetails = async (taskId: string) => {
    try {
      setLoading(true);
      setLoadError(null);
      setPhaseError(null);
      setConfirmPermanentDelete(false);
      const data = await getTaskDetails({
        data: { store_id: storeId, task_id: taskId },
      });
      setCurrentTask(data);
      setTitleDraft(data?.title || "");
      setDescDraft(data?.description || "");
      setStartDateInput(data?.start_date ? String(data.start_date).slice(0, 10) : "");
      setDueDateTimeInput(toLocalDateTimeInput(data?.due_date));
      const cf = (data?.custom_fields || {}) as Record<string, any>;
      const expRaw = data?.expires_at || cf.expires_at || "";
      setExpiresAtInput(expRaw ? String(expRaw).slice(0, 10) : "");
    } catch (err: any) {
      setLoadError(err?.message || "Erro ao carregar detalhes da atividade");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (task && open) {
      void loadDetails(task.id);
    } else if (!open) {
      setCurrentTask(null);
      setLoadError(null);
      setPhaseError(null);
    }
  }, [task?.id, open]);

  // Feed em tempo real na tarefa (comentários, menções, auditoria e mudanças de fase)
  useEffect(() => {
    if (!open || !task?.id || typeof window === "undefined") return;
    let supabase: any = null;
    try {
      supabase = getBrowserClient();
    } catch {
      return;
    }
    if (!supabase) return;

    const channel = supabase
      .channel(`task-dossier-live:${task.id}`, {
        config: { presence: { key: currentUserId || "viewer" } },
      })
      .on("presence", { event: "sync" }, () => {
        try {
          const state = channel.presenceState() || {};
          const peers: Array<{ id: string; name: string }> = [];
          for (const entries of Object.values(state) as any[]) {
            for (const entry of entries || []) {
              if (entry?.id && entry.id !== currentUserId) {
                peers.push({ id: String(entry.id), name: String(entry.name || "Equipe") });
              }
            }
          }
          setActiveEditors(peers);
        } catch {
          // ignore malformed presence payload
        }
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "workspace_task_comments",
          filter: `task_id=eq.${task.id}`,
        },
        () => {
          void loadDetails(task.id);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "workspace_tasks",
          filter: `id=eq.${task.id}`,
        },
        () => {
          void loadDetails(task.id);
        },
      )
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED" && currentUserId) {
          const me = staffList.find((s) => s.id === currentUserId);
          void channel.track({
            id: currentUserId,
            name: me?.full_name || "Equipe",
          });
        }
      });

    return () => {
      setActiveEditors([]);
      supabase.removeChannel(channel);
    };
  }, [open, task?.id]);

  useEffect(() => {
    if (currentTask) {
      let initialSecs = currentTask.timer_seconds || 0;
      if (currentTask.is_timer_running && currentTask.timer_started_at) {
        const diff = Math.floor((Date.now() - new Date(currentTask.timer_started_at).getTime()) / 1000);
        initialSecs += Math.max(0, diff);
      }
      setTimerSeconds(initialSecs);
      setIsTimerRunning(Boolean(currentTask.is_timer_running));
    }
  }, [currentTask]);

  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => setTimerSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  if (!task) return null;

  const activeTask = currentTask || task;
  const isDone = activeTask.status === "done";
  const currentPhaseKey: string = activeTask.kanban_column_id || activeTask.status || "todo";
  const currentPriority: TaskPriority = activeTask.priority || "medium";
  const checklists: TaskChecklistItem[] = activeTask.workspace_task_checklists || [];
  const comments: TaskCommentItem[] = activeTask.workspace_task_comments || [];
  const customFields = (activeTask.custom_fields || {}) as Record<string, any>;

  const taskAttachments: TaskAttachmentItem[] =
    Array.isArray(activeTask.workspace_task_attachments) && activeTask.workspace_task_attachments.length > 0
      ? activeTask.workspace_task_attachments
      : Array.isArray(customFields.attachments)
        ? customFields.attachments
        : [];
  const taskLinks: TaskLinkItem[] = Array.isArray(customFields.links) ? customFields.links : [];
  const linkedDocuments: TaskLinkedDocument[] = Array.isArray(customFields.linked_documents)
    ? customFields.linked_documents
    : [];
  const quickDocuments: TaskQuickDocument[] = (() => {
    if (Array.isArray(customFields.quick_documents) && customFields.quick_documents.length > 0) {
      return customFields.quick_documents;
    }
    if (typeof customFields.quick_doc_html === "string" && customFields.quick_doc_html.trim()) {
      return [
        {
          id: "legacy-quick-doc",
          title: "Documento Rápido",
          archetype: "briefing" as const,
          html: customFields.quick_doc_html,
          updatedAt: activeTask.updated_at || new Date().toISOString(),
        },
      ];
    }
    return [];
  })();

  const assigneeIds: string[] = Array.isArray(activeTask.assignee_ids)
    ? activeTask.assignee_ids
    : Array.isArray(customFields.assignee_ids)
      ? customFields.assignee_ids
      : activeTask.assigned_to_profile_id
        ? [activeTask.assigned_to_profile_id]
        : [];

  const staffList = resources?.staff || [];
  const currentStage = visibleStages.find((s) => s.stage_key === currentPhaseKey);
  const slaState = computeTaskSlaState(activeTask, currentStage?.sla_minutes);

  const completedCount = checklists.filter((c) => c.is_completed).length;
  const progressPercent = checklists.length > 0 ? Math.round((completedCount / checklists.length) * 100) : 0;

  const resolvedCover = normalizeTaskCardCover(activeTask.card_cover || customFields.card_cover);
  const coverPreset = resolvedCover?.colorToken ? resolveCardColorPreset(resolvedCover.colorToken) : null;
  const coverAnimClass = resolveCardAnimationClass(resolvedCover?.animationPreset);
  const coverBarStyle = getCoverSurfaceStyle(resolvedCover, "bar");
  const coverFullStyle = getCoverSurfaceStyle(resolvedCover, "full");
  const coverStripeStyle = getCoverSurfaceStyle(resolvedCover, "stripe");
  const hasCustomBar = Boolean(coverBarStyle);
  const editPermission = evaluateCardEditPermission({
    card: activeTask,
    stage: currentStage || null,
    actorId: currentUserId || null,
  });
  const resolvedLocation = normalizeTaskLocation(activeTask.location || customFields.location);
  const effectiveLabelsCatalog = labelsCatalog.length > 0 ? labelsCatalog : (resources?.labels || []);
  const effectiveProjectsCatalog = projectsCatalog.length > 0 ? projectsCatalog : (resources?.projects || []);
  const activeLabelIds: string[] = Array.isArray(activeTask.label_ids) && activeTask.label_ids.length > 0
    ? activeTask.label_ids
    : Array.isArray(customFields.label_ids)
      ? customFields.label_ids
      : [];
  const resolvedLabels = activeLabelIds
    .map((id) => effectiveLabelsCatalog.find((l) => l.id === id))
    .filter((x): x is WorkspaceTaskLabel => Boolean(x));

  const watcherIds: string[] = Array.isArray(activeTask.watcher_ids) && activeTask.watcher_ids.length > 0
    ? activeTask.watcher_ids
    : Array.isArray(customFields.watcher_ids)
      ? customFields.watcher_ids
      : [];
  const isWatching = Boolean(currentUserId && watcherIds.includes(currentUserId));
  const isCurrentUserAssigned = Boolean(currentUserId && assigneeIds.includes(currentUserId));
  const activeProjectId: string = activeTask.project_id || customFields.project_id || "";
  const activeProject = effectiveProjectsCatalog.find((p) => p.id === activeProjectId) || null;
  const checklistGroups = (() => {
    const grouped = groupChecklistItems(checklists);
    const existingNames = new Set(grouped.map((g) => g.groupName));
    for (const extraName of customChecklistGroups) {
      if (!existingNames.has(extraName)) {
        grouped.push({ groupName: extraName, items: [], completedCount: 0, pct: 0 });
      }
    }
    return grouped;
  })();

  const filteredTimeline = comments.filter((c) => {
    const isActivity = Boolean(c.event_type && c.event_type !== "comment");
    if (timelineFilter === "comments") return !isActivity;
    if (timelineFilter === "activity") return isActivity;
    return true;
  });

  const handleCopyCode = () => {
    const code = activeTask.task_code || `TSK-${task.id.substring(0, 6).toUpperCase()}`;
    navigator.clipboard.writeText(code);
    toast.success(`Código ${code} copiado`);
  };

  const handleMovePhase = async (targetStageKey: string) => {
    const targetStage = visibleStages.find((s) => s.stage_key === targetStageKey);
    const targetCount = allTasks.filter(
      (t) => t.id !== task.id && (t.kanban_column_id || t.status) === targetStageKey,
    ).length;

    const preflight = evaluatePhaseTransition({
      task: activeTask,
      targetStage: targetStage || null,
      targetStageCurrentCount: targetCount,
    });

    if (!preflight.allowed) {
      const msg = preflight.violations.join(" ");
      setPhaseError(msg);
      toast.error(msg);
      return;
    }

    setPhaseError(null);
    try {
      setSavingField(true);
      const updated = await moveTaskToPhase({
        data: {
          store_id: storeId,
          task_id: task.id,
          target_stage_key: targetStageKey,
        },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        status: updated.status,
        kanban_column_id: updated.kanban_column_id,
        completed_at: updated.completed_at,
      }));
      toast.success(`Movida para ${targetStage?.title || targetStageKey}`);
      onTaskUpdated();
      void loadDetails(task.id);
    } catch (err: any) {
      const msg = err?.message || "Movimentação bloqueada pelas regras da fase.";
      setPhaseError(msg);
      toast.error(msg);
    } finally {
      setSavingField(false);
    }
  };

  const handleSaveTitleAndDesc = async () => {
    const cleanTitle = titleDraft.trim();
    if (!cleanTitle) return;
    if (cleanTitle === activeTask.title && descDraft === (activeTask.description || "")) return;

    try {
      setSavingField(true);
      await updateWorkspaceTask({
        data: {
          store_id: storeId,
          task_id: task.id,
          title: cleanTitle,
          description: descDraft.trim() || null,
        },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), title: cleanTitle, description: descDraft.trim() || null }));
      onTaskUpdated();
      toast.success("Alterações salvas");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar alterações");
    } finally {
      setSavingField(false);
    }
  };

  const persistCustomFieldsPatch = async (patch: Record<string, any>, successMsg?: string) => {
    try {
      setSavingField(true);
      const nextCustomFields = { ...customFields, ...patch };
      await updateWorkspaceTask({
        data: {
          store_id: storeId,
          task_id: task.id,
          custom_fields: nextCustomFields,
          ...(Array.isArray(patch.attachments) ? { attachments: patch.attachments } : {}),
        },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        custom_fields: nextCustomFields,
        ...(Array.isArray(patch.attachments) ? { workspace_task_attachments: patch.attachments } : {}),
      }));
      onTaskUpdated();
      if (successMsg) toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar tarefa");
    } finally {
      setSavingField(false);
    }
  };

  const handleToggleAssignee = async (memberId: string) => {
    const nextIds = assigneeIds.includes(memberId)
      ? assigneeIds.filter((id) => id !== memberId)
      : [...assigneeIds, memberId];
    try {
      setSavingField(true);
      await updateWorkspaceTask({
        data: {
          store_id: storeId,
          task_id: task.id,
          assignee_ids: nextIds,
          assigned_to_profile_id: nextIds[0] || null,
        },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        assignee_ids: nextIds,
        assigned_to_profile_id: nextIds[0] || null,
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar responsáveis");
    } finally {
      setSavingField(false);
    }
  };

  const handlePriorityChange = async (newPriority: TaskPriority) => {
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, priority: newPriority },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), priority: newPriority }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar prioridade");
    }
  };

  const handleDueDateChange = async (nextLocalDateTime: string) => {
    setDueDateTimeInput(nextLocalDateTime);
    const isoVal = nextLocalDateTime ? new Date(nextLocalDateTime).toISOString() : null;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, due_date: isoVal },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), due_date: isoVal }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar entrega");
    }
  };

  const handleExpiresAtChange = async (nextDate: string) => {
    setExpiresAtInput(nextDate);
    const isoVal = nextDate ? new Date(`${nextDate}T23:59:59`).toISOString() : null;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, expires_at: isoVal },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        expires_at: isoVal,
        custom_fields: { ...customFields, expires_at: isoVal },
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar validade");
    }
  };

  const handleRecurrenceChange = async (rec: "none" | "daily" | "weekly" | "monthly" | "weekdays") => {
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, recurrence: rec },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), recurrence: rec }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar recorrência");
    }
  };

  const handleMyDayToggle = async () => {
    try {
      const nextValue = !activeTask.is_my_day;
      await toggleTaskMyDay({
        data: { store_id: storeId, task_id: task.id, is_my_day: nextValue },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), is_my_day: nextValue }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar Meu Dia");
    }
  };

  const handleToggleChecklist = async (item: TaskChecklistItem) => {
    const nextCompleted = !item.is_completed;
    try {
      await toggleChecklistItem({
        data: {
          store_id: storeId,
          task_id: task.id,
          checklist_id: item.id,
          is_completed: nextCompleted,
        },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        workspace_task_checklists: (prev?.workspace_task_checklists || checklists).map((c: any) =>
          c.id === item.id ? { ...c, is_completed: nextCompleted } : c,
        ),
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar subtarefa");
    }
  };

  const handleStartDateChange = async (nextDate: string) => {
    setStartDateInput(nextDate);
    const isoVal = nextDate ? new Date(`${nextDate}T09:00:00`).toISOString() : null;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, start_date: isoVal },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        start_date: isoVal,
        custom_fields: { ...customFields, start_date: isoVal },
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar data de início");
    }
  };

  const handleToggleWatch = async () => {
    if (!currentUserId) return;
    const nextWatchers = isWatching
      ? watcherIds.filter((id) => id !== currentUserId)
      : [...watcherIds, currentUserId];
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, watcher_ids: nextWatchers },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        watcher_ids: nextWatchers,
        custom_fields: { ...customFields, watcher_ids: nextWatchers },
      }));
      toast.success(isWatching ? "Você deixou de observar este card" : "Observando atualizações deste card");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar observadores");
    }
  };

  const handleCardCoverChange = async (nextCover: TaskCardCover | null) => {
    try {
      setSavingField(true);
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, card_cover: nextCover },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        card_cover: nextCover,
        custom_fields: { ...customFields, card_cover: nextCover },
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar capa do card");
    } finally {
      setSavingField(false);
    }
  };

  const handleToggleLabel = async (labelId: string) => {
    const nextIds = activeLabelIds.includes(labelId)
      ? activeLabelIds.filter((id) => id !== labelId)
      : [...activeLabelIds, labelId];
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, label_ids: nextIds },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        label_ids: nextIds,
        custom_fields: { ...customFields, label_ids: nextIds },
      }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar etiquetas");
    }
  };

  const handleLocationChange = async (nextLocation: TaskLocationData | null) => {
    try {
      setSavingField(true);
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, location: nextLocation },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        location: nextLocation,
        custom_fields: { ...customFields, location: nextLocation },
      }));
      toast.success(nextLocation ? "Localização salva" : "Localização removida");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar localização");
    } finally {
      setSavingField(false);
    }
  };

  const handleProjectChange = async (nextProjectId: string) => {
    const resolvedId = nextProjectId || null;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, project_id: resolvedId },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        project_id: resolvedId,
        custom_fields: { ...customFields, project_id: resolvedId },
      }));
      toast.success(resolvedId ? "Tarefa vinculada ao projeto" : "Tarefa desvinculada do projeto");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar projeto");
    }
  };

  const handleToggleTemplate = async () => {
    const next = !activeTask.is_template;
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, is_template: next },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        is_template: next,
        custom_fields: { ...customFields, is_template: next },
      }));
      toast.success(next ? "Card salvo como modelo reutilizável" : "Card removido dos modelos");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar modelo");
    }
  };

  const handleCopyShareLink = () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/workspace/tarefas?taskId=${encodeURIComponent(task.id)}`;
    navigator.clipboard.writeText(url);
    toast.success("Link direto da tarefa copiado");
  };

  const handleAddChecklistToGroup = async (groupName: string, rawTitle: string) => {
    const clean = rawTitle.trim();
    if (!clean) return;
    try {
      const created = await addChecklistItem({
        data: { store_id: storeId, task_id: task.id, title: clean, group_name: groupName },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        workspace_task_checklists: [...(prev?.workspace_task_checklists || checklists), created],
      }));
      setDraftItemByGroup((prev) => ({ ...prev, [groupName]: "" }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar subtarefa");
    }
  };

  const handleAddChecklist = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newChecklistTitle.trim()) return;
    await handleAddChecklistToGroup(newChecklistGroup, newChecklistTitle);
    setNewChecklistTitle("");
  };

  const handleReorderChecklist = async (index: number, direction: "up" | "down") => {
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= checklists.length) return;
    const reordered = [...checklists];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setCurrentTask((prev: any) => ({ ...(prev || activeTask), workspace_task_checklists: reordered }));
    try {
      await reorderChecklistItems({
        data: {
          store_id: storeId,
          task_id: task.id,
          ordered_ids: reordered.map((c) => c.id),
        },
      });
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao reordenar checklist");
      void loadDetails(task.id);
    }
  };

  const handleDeleteChecklistWithUndo = async (item: TaskChecklistItem) => {
    const previous = [...checklists];
    setCurrentTask((prev: any) => ({
      ...(prev || activeTask),
      workspace_task_checklists: checklists.filter((c) => c.id !== item.id),
    }));
    try {
      await deleteChecklistItem({
        data: { store_id: storeId, task_id: task.id, checklist_id: item.id },
      });
      onTaskUpdated();
      toast("Subtarefa removida", {
        description: item.title,
        action: {
          label: "Desfazer",
          onClick: async () => {
            try {
              const recreated = await addChecklistItem({
                data: { store_id: storeId, task_id: task.id, title: item.title },
              });
              setCurrentTask((prev: any) => ({
                ...(prev || activeTask),
                workspace_task_checklists: [...(prev?.workspace_task_checklists || previous), recreated],
              }));
              onTaskUpdated();
            } catch {
              void loadDetails(task.id);
            }
          },
        },
      });
    } catch (err: any) {
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), workspace_task_checklists: previous }));
      toast.error(err?.message || "Erro ao remover subtarefa");
    }
  };

  const handleCommentFileUpload = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setUploadingCommentFile(true);
    try {
      for (const file of files) {
        const check = validateTaskAttachmentFile({ name: file.name, type: file.type, size: file.size });
        if (!check.valid) {
          toast.error(`${file.name}: ${check.error}`);
          continue;
        }
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("Erro ao ler arquivo"));
          reader.onload = () => resolve(String(reader.result || ""));
          reader.readAsDataURL(file);
        });
        const res = await uploadStoreMedia({
          data: {
            fileName: file.name,
            fileType: check.normalizedMime,
            base64Data,
            bucket: "task-attachments",
            storeId,
          },
        });
        if (res?.url) {
          setCommentAttachments((prev) => [
            ...prev,
            {
              id: `catt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              url: res.url,
              mimeType: check.normalizedMime,
              sizeBytes: file.size,
              mediaKind: check.mediaKind,
              storageBucket: "task-attachments",
              storagePath: res.path,
            },
          ]);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao anexar mídia no comentário");
    } finally {
      setUploadingCommentFile(false);
      if (commentFileRef.current) commentFileRef.current.value = "";
    }
  };

  const handleAddCommentLink = () => {
    const check = validateTaskExternalUrl(commentLinkInput);
    if (!check.valid) {
      toast.error(check.error);
      return;
    }
    setCommentLinks((prev) => [
      ...prev,
      { id: `clnk_${Date.now()}`, label: check.domain, url: check.url, domain: check.domain },
    ]);
    setCommentLinkInput("");
    setShowCommentLinkInput(false);
  };

  const handleInsertMention = (memberName: string) => {
    const first = memberName.trim().split(/\s+/)[0] || memberName;
    setNewCommentText((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${first} `);
    setShowMentionPicker(false);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() && commentAttachments.length === 0 && commentLinks.length === 0) return;

    const text = newCommentText.trim() || "Anexo enviado no comentário";
    const mentionedIds = extractMentionedProfileIds(text, staffList);

    try {
      setSubmittingComment(true);
      const created = await addTaskComment({
        data: {
          store_id: storeId,
          task_id: task.id,
          comment_text: text,
          mentions: mentionedIds,
          attachments: commentAttachments.length > 0 ? commentAttachments : undefined,
          links: commentLinks.length > 0 ? commentLinks : undefined,
        },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        workspace_task_comments: [created, ...(prev?.workspace_task_comments || comments)],
      }));
      setNewCommentText("");
      setCommentAttachments([]);
      setCommentLinks([]);
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar comentário");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleAddTag = async (rawTag: string) => {
    const clean = rawTag.trim();
    const currentTags: string[] = Array.isArray(activeTask.tags) ? activeTask.tags : [];
    if (!clean || currentTags.includes(clean)) return;
    const nextTags = [...currentTags, clean];
    setTagInput("");
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, tags: nextTags },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), tags: nextTags }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar etiqueta");
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    const currentTags: string[] = Array.isArray(activeTask.tags) ? activeTask.tags : [];
    const nextTags = currentTags.filter((t) => t !== tagToRemove);
    try {
      await updateWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, tags: nextTags },
      });
      setCurrentTask((prev: any) => ({ ...(prev || activeTask), tags: nextTags }));
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover etiqueta");
    }
  };

  const handleToggleTimer = async () => {
    try {
      if (isTimerRunning) {
        const res = await stopTaskTimer({ data: { store_id: storeId, task_id: task.id } });
        setIsTimerRunning(false);
        setTimerSeconds(res.timer_seconds || 0);
      } else {
        await startTaskTimer({ data: { store_id: storeId, task_id: task.id } });
        setIsTimerRunning(true);
      }
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro no cronômetro");
    }
  };

  const handleResetTimer = async () => {
    const previousSeconds = timerSeconds;
    try {
      await resetTaskTimer({ data: { store_id: storeId, task_id: task.id } });
      setIsTimerRunning(false);
      setTimerSeconds(0);
      onTaskUpdated();
      toast("Cronômetro zerado", {
        action: {
          label: "Desfazer",
          onClick: async () => {
            await updateWorkspaceTask({
              data: { store_id: storeId, task_id: task.id, timer_seconds: previousSeconds },
            });
            setTimerSeconds(previousSeconds);
            onTaskUpdated();
          },
        },
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao zerar cronômetro");
    }
  };

  const handleDuplicate = async () => {
    try {
      await duplicateWorkspaceTask({ data: { store_id: storeId, task_id: task.id } });
      toast.success("Tarefa duplicada");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao duplicar tarefa");
    }
  };

  const handleRestoreArchived = async () => {
    try {
      await restoreWorkspaceTask({
        data: { store_id: storeId, task_id: task.id, previous_status: "todo" },
      });
      toast.success("Tarefa restaurada");
      onOpenChange(false);
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao restaurar tarefa");
    }
  };

  // Ação destrutiva reversível: arquivamento imediato com Desfazer via toast (AGENTS.md B.8)
  const handleArchiveWithUndo = async () => {
    const prevStatus: TaskStatus = activeTask.status || "todo";
    try {
      await deleteWorkspaceTask({ data: { store_id: storeId, task_id: task.id } });
      onOpenChange(false);
      onTaskUpdated();
      toast("Tarefa arquivada", {
        description: activeTask.title,
        action: {
          label: "Desfazer",
          onClick: async () => {
            await restoreWorkspaceTask({
              data: { store_id: storeId, task_id: task.id, previous_status: prevStatus },
            });
            onTaskUpdated();
          },
        },
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao arquivar tarefa");
    }
  };

  const handlePermanentDelete = async () => {
    if (!canPermanentDelete || isDeletingPermanently) return;
    setIsDeletingPermanently(true);
    try {
      await permanentlyDeleteWorkspaceTask({ data: { store_id: storeId, task_id: task.id } });
      setConfirmPermanentDelete(false);
      onOpenChange(false);
      onTaskUpdated();
      toast.success("Tarefa excluída definitivamente");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao excluir tarefa definitivamente");
    } finally {
      setIsDeletingPermanently(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        size="2xl"
        className="p-0 gap-0 flex flex-col h-full overflow-hidden bg-card border-l border-border/70 overscroll-contain max-sm:inset-0 max-sm:h-dvh max-sm:rounded-none"
      >
        {/* Capa Visual do Card (Imagem com altura/foco configuráveis ou Faixa/Borda Semântica/Gradiente/Animação) */}
        {resolvedCover && resolvedCover.kind === "image" && resolvedCover.imageUrl && (
          <div
            className={cn(
              "relative w-full bg-muted overflow-hidden border-b border-border/60 shrink-0",
              resolvedCover.coverHeight === "tall"
                ? "h-48 sm:h-56"
                : resolvedCover.coverHeight === "compact"
                  ? "h-24 sm:h-28"
                  : "h-36 sm:h-40",
            )}
          >
            <img
              src={resolvedCover.imageUrl}
              alt={activeTask.title}
              className={cn(
                "w-full h-full object-cover",
                COVER_OBJECT_POSITION_CLASSES[resolvedCover.objectPosition || "center"],
              )}
            />
            {(hasCustomBar || (resolvedCover.colorToken && resolvedCover.colorToken !== "none" && coverPreset)) && (
              <div
                style={coverBarStyle as React.CSSProperties | undefined}
                className={cn(
                  "absolute inset-x-0 bottom-0 h-1.5",
                  hasCustomBar ? "waesy-dyn-bg" : coverPreset?.headerBarClass,
                  coverAnimClass,
                )}
              />
            )}
            {(resolvedCover.iconToken || resolvedCover.iconImageUrl) && (
              <div className="absolute right-4 bottom-3">
                <KanbanCardIconBadge
                  iconToken={resolvedCover.iconToken}
                  iconImageUrl={resolvedCover.iconImageUrl}
                  label={resolvedCover.iconLabel}
                />
              </div>
            )}
            <div className="absolute bottom-3 left-4">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 bg-background/90 text-foreground border border-border/80 cursor-pointer"
                  >
                    <Palette className="size-3.5" />
                    <span>Capa</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 p-4 max-h-96 overflow-y-auto">
                  <TaskCardCoverPicker
                    storeId={storeId}
                    value={resolvedCover}
                    attachments={taskAttachments}
                    onChange={(next) => void handleCardCoverChange(next)}
                    disabled={savingField}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
        )}
        {resolvedCover &&
          resolvedCover.kind === "color" &&
          (hasCustomBar || coverPreset) && (
            <div
              style={
                (resolvedCover.mode === "full"
                  ? coverFullStyle
                  : resolvedCover.mode === "stripe"
                    ? coverStripeStyle
                    : coverBarStyle) as React.CSSProperties | undefined
              }
              className={cn(
                resolvedCover.mode === "full" ? "h-8 w-full shrink-0 border-b border-border/50" : "h-3 w-full shrink-0",
                hasCustomBar
                  ? "waesy-dyn-bg"
                  : resolvedCover.mode === "full"
                    ? coverPreset?.fullCardClass
                    : coverPreset?.headerBarClass,
                coverAnimClass,
              )}
            />
          )}
        {!editPermission.canEdit && editPermission.reason && (
          <div className="px-6 py-2 bg-warning/15 border-b border-warning/30 flex items-center gap-2 text-xs font-medium text-warning-strong shrink-0">
            <Lock className="size-3.5 shrink-0" />
            <span>{editPermission.reason}</span>
          </div>
        )}

        {/* Header com folga pr-16 e safe-area (zero colisão com botão <X>) */}
        <SheetHeader className="pl-6 pr-16 pt-4 pt-safe-modal pb-4 border-b border-border/60 bg-background flex flex-row items-center justify-between gap-3 shrink-0 space-y-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                const doneStage = visibleStages.find((s) => s.purpose === "won" || s.stage_key === "done");
                const inboxStage = visibleStages.find((s) => s.purpose === "inbox" || s.stage_key === "todo");
                void handleMovePhase(isDone ? (inboxStage?.stage_key || "todo") : (doneStage?.stage_key || "done"));
              }}
              aria-label={isDone ? "Reabrir tarefa" : "Concluir tarefa"}
              className={cn(
                "size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isDone
                  ? "bg-primary border-primary text-primary-foreground"
                  : "border-border bg-background hover:border-primary text-transparent hover:text-primary/50",
              )}
            >
              <Check className="size-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <SheetTitle className="sr-only">
                {activeTask.title || "Dossiê da Tarefa"}
              </SheetTitle>
              <select
                aria-label="Fase atual no Pipe"
                value={currentPhaseKey}
                disabled={savingField}
                onChange={(e) => void handleMovePhase(e.target.value)}
                className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-md border border-border/80 bg-muted/40 text-xs font-semibold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {visibleStages.map((st) => (
                  <option key={st.stage_key} value={st.stage_key}>
                    {st.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCopyCode}
                title="Copiar código"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted text-2xs font-mono font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="size-3" />
                <span>{activeTask.task_code || `TSK-${task.id.substring(0, 6).toUpperCase()}`}</span>
              </button>
              {slaState && (
                <Badge variant="outline" className={cn("text-2xs px-2 py-0", slaState.toneClass)}>
                  {slaState.label}
                </Badge>
              )}
              {(activeTask.source_email_thread_id || customFields.source_email_thread_id) && (
                <a
                  href={`/workspace/atendimento/email?threadId=${encodeURIComponent(
                    activeTask.source_email_thread_id || customFields.source_email_thread_id,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-info/40 bg-info/15 text-2xs font-medium text-info hover:bg-info/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Mail className="size-3" />
                  <span>E-mail de Origem</span>
                  <ExternalLink className="size-3" />
                </a>
              )}
              {(activeTask.source_form_submission_id || customFields.source_form_submission_id) && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-primary/30 bg-primary/10 text-2xs font-medium text-primary">
                  <ClipboardList className="size-3" />
                  <span>{customFields.form_title || "Formulário"}</span>
                </span>
              )}
              {typeof customFields.linked_ticket_id === "string" && customFields.linked_ticket_id && (
                <a
                  href={`/workspace/suporte?ticketId=${encodeURIComponent(customFields.linked_ticket_id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-primary/30 bg-primary/10 text-2xs font-medium text-primary hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Chamado {customFields.linked_ticket_code || ""}</span>
                  <ExternalLink className="size-3" />
                </a>
              )}
              {activeEditors.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-success/10 text-success text-2xs font-mono font-semibold">
                  <span className="size-2 rounded-full bg-success shrink-0" />
                  <span>{activeEditors[0].name.split(" ")[0]} editando</span>
                </span>
              )}
              {typeof customFields.thread_id === "string" && customFields.thread_id && (
                <a
                  href={`/workspace/atendimento/chat?threadId=${encodeURIComponent(customFields.thread_id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-muted/60 text-2xs font-medium text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MessageSquare className="size-3 text-primary" />
                  <span>Chat</span>
                  <ExternalLink className="size-3 text-muted-foreground" />
                </a>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {currentUserId && (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => void handleToggleWatch()}
                title={isWatching ? "Deixar de observar" : "Observar atualizações"}
                aria-label={isWatching ? "Deixar de observar" : "Observar atualizações"}
                aria-pressed={isWatching}
                className={cn(
                  isWatching
                    ? "text-primary bg-primary/10 hover:bg-primary/15"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {isWatching ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={() => void handleMyDayToggle()}
              title={activeTask.is_my_day ? "Remover de Meu Dia" : "Adicionar ao Meu Dia"}
              aria-label={activeTask.is_my_day ? "Remover de Meu Dia" : "Adicionar ao Meu Dia"}
              className={cn(
                activeTask.is_my_day
                  ? "text-warning-strong bg-warning/10 hover:bg-warning/20"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Star className={cn("size-4", activeTask.is_my_day && "fill-warning")} />
            </Button>

            {activeTask.status === "archived" ? (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => void handleRestoreArchived()}
                title="Restaurar tarefa"
                aria-label="Restaurar tarefa"
                className="text-primary hover:bg-primary/10"
              >
                <RotateCcw className="size-4" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => void handleArchiveWithUndo()}
                title="Arquivar tarefa"
                aria-label="Arquivar tarefa"
                className="text-muted-foreground hover:text-warning-strong hover:bg-warning/10"
              >
                <Archive className="size-4" />
              </Button>
            )}

            {canPermanentDelete && (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                onClick={() => setConfirmPermanentDelete((prev) => !prev)}
                title="Excluir tarefa definitivamente"
                aria-label="Excluir tarefa definitivamente"
                className={cn(
                  confirmPermanentDelete
                    ? "text-destructive bg-destructive/15"
                    : "text-muted-foreground hover:text-destructive hover:bg-destructive/10",
                )}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </SheetHeader>

        {confirmPermanentDelete && canPermanentDelete && (
          <div className="px-6 py-3 bg-destructive/10 border-b border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-foreground space-y-1">
              <p className="font-semibold text-destructive">Excluir esta tarefa definitivamente?</p>
              <p className="text-muted-foreground">
                Remove a tarefa do banco e dos relatórios sem deixar resíduos.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDeletingPermanently}
                onClick={() => setConfirmPermanentDelete(false)}
                className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isDeletingPermanently}
                onClick={() => void handlePermanentDelete()}
                className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 text-xs font-semibold gap-2"
              >
                {isDeletingPermanently ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                <span>Excluir definitivamente</span>
              </Button>
            </div>
          </div>
        )}

        {/* Estado Loading */}
        {loading && !currentTask ? (
          <div className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-4">
              <Skeleton className="h-8 w-3/4 rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
            <div className="lg:col-span-4 space-y-4">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          </div>
        ) : loadError ? (
          <div className="flex-1 p-6">
            <ErrorState
              title="Erro ao carregar dossiê"
              description={loadError}
              onRetry={() => void loadDetails(task.id)}
            />
          </div>
        ) : (
          /* Dossiê em 2 Colunas com Scroll Interno Independente por Coluna */
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden overscroll-contain scrollbar-waesy">
            {/* COLUNA ESQUERDA (lg:w-8/12) */}
            <div className="w-full lg:w-8/12 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overscroll-contain scrollbar-waesy px-6 py-5 pb-8 space-y-6 lg:border-r lg:border-border/60">
              {phaseError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive flex items-start gap-2"
                >
                  <ShieldAlert className="size-4 shrink-0 mt-1" />
                  <span>{phaseError}</span>
                </div>
              )}

              {/* Título & Descrição Editáveis */}
              <div className="space-y-3">
                <Input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void handleSaveTitleAndDesc()}
                  aria-label="Título da tarefa"
                  className={cn(
                    "h-11 min-h-11 px-3 rounded-lg border-transparent hover:border-border focus:border-input bg-transparent text-base sm:text-lg font-semibold tracking-tight",
                    isDone && "line-through text-muted-foreground",
                  )}
                />

                {/* Faixa Inline Estilo Trello: Membros, Etiquetas, Prazo, Projeto e Localização */}
                <div className="flex flex-wrap items-start gap-4 pt-1">
                  {/* Membros */}
                  <div className="space-y-1">
                    <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                      Membros
                    </span>
                    <div className="flex items-center gap-1">
                      {assigneeIds.slice(0, 4).map((aid) => {
                        const member = staffList.find((s) => s.id === aid);
                        const name = member?.full_name || "Membro";
                        return (
                          <span
                            key={aid}
                            title={name}
                            className="size-7 rounded-full border border-border bg-muted text-foreground text-2xs font-bold inline-flex items-center justify-center overflow-hidden"
                          >
                            {member?.avatar_url ? (
                              <img src={member.avatar_url} alt={name} className="size-full object-cover" />
                            ) : (
                              name.slice(0, 1).toUpperCase()
                            )}
                          </span>
                        );
                      })}
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label="Gerenciar membros"
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-full border border-dashed border-border bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-64 p-3 space-y-2">
                          <span className="text-xs font-semibold text-foreground block">Membros da Tarefa</span>
                          <div className="space-y-1 max-h-48 overflow-y-auto scrollbar-waesy">
                            {staffList.map((member) => {
                              const active = assigneeIds.includes(member.id);
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  onClick={() => void handleToggleAssignee(member.id)}
                                  className={cn(
                                    "w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    active ? "bg-primary/10 text-primary font-semibold" : "hover:bg-muted text-foreground",
                                  )}
                                >
                                  <span className="truncate">{member.full_name}</span>
                                  {active && <Check className="size-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                            {staffList.length === 0 && (
                              <p className="text-xs text-muted-foreground py-2">Nenhum membro cadastrado.</p>
                            )}
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {/* Etiquetas (Labels) */}
                  <div className="space-y-1">
                    <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                      Etiquetas
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {resolvedLabels.map((lbl) => {
                        const lp = CARD_COLOR_PRESETS[lbl.color_token] || CARD_COLOR_PRESETS.primary;
                        return (
                          <span
                            key={lbl.id}
                            className={cn(
                              "inline-flex items-center gap-2 px-3 h-7 rounded-md border text-xs font-semibold",
                              lp.labelPillClass,
                            )}
                          >
                            <span className={cn("size-2 rounded-full shrink-0", lp.dotClass)} />
                            <span>{lbl.name}</span>
                          </span>
                        );
                      })}
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label="Adicionar ou gerenciar etiquetas"
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-md border border-dashed border-border bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-72 p-3">
                          <TaskLabelPicker
                            storeId={storeId}
                            availableLabels={effectiveLabelsCatalog}
                            selectedLabelIds={activeLabelIds}
                            onToggleLabel={(id) => void handleToggleLabel(id)}
                            onCatalogUpdated={(next) => onLabelsCatalogUpdated?.(next)}
                            disabled={savingField}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {/* Prazo Inline com Checkbox de Conclusão */}
                  {activeTask.due_date && (
                    <div className="space-y-1">
                      <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Entrega
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const doneStage = visibleStages.find((s) => s.purpose === "won" || s.stage_key === "done");
                          const inboxStage = visibleStages.find((s) => s.purpose === "inbox" || s.stage_key === "todo");
                          void handleMovePhase(isDone ? (inboxStage?.stage_key || "todo") : (doneStage?.stage_key || "done"));
                        }}
                        className="inline-flex items-center gap-2 h-11 min-h-11 sm:h-7 sm:min-h-0 px-3 rounded-md border border-border bg-muted/40 hover:bg-muted text-xs font-mono text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <CheckCircle2 className={cn("size-3.5 shrink-0", isDone ? "text-success" : "text-muted-foreground")} />
                        <span>
                          {new Date(activeTask.due_date).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {isDone ? (
                          <span className="px-2 py-0 rounded bg-success/15 text-success text-3xs font-bold uppercase">
                            Concluído
                          </span>
                        ) : slaState && (slaState.code === "overdue" || slaState.code === "expired") ? (
                          <span className="px-2 py-0 rounded bg-destructive/15 text-destructive text-3xs font-bold uppercase">
                            Atrasado
                          </span>
                        ) : null}
                      </button>
                    </div>
                  )}

                  {/* Projeto Vinculado */}
                  {activeProject && (
                    <div className="space-y-1">
                      <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                        Projeto
                      </span>
                      <span className="inline-flex items-center gap-2 h-7 px-3 rounded-md border border-border bg-muted/40 text-xs font-medium text-foreground">
                        <FolderKanban className="size-3.5 text-primary" />
                        <span>{activeProject.name}</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Localização vinculada (se houver) */}
                {resolvedLocation && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/60 bg-muted/20 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="size-4 text-primary shrink-0" />
                      <div className="min-w-0">
                        {resolvedLocation.label && (
                          <span className="font-semibold text-foreground mr-2">{resolvedLocation.label}</span>
                        )}
                        <span className="text-muted-foreground break-words">
                          {[resolvedLocation.address, resolvedLocation.city].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    </div>
                    <a
                      href={buildGoogleMapsSearchUrl(resolvedLocation)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-2xs font-semibold text-primary hover:underline shrink-0"
                    >
                      <span>Mapa</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </div>
                )}

                <Textarea
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onBlur={() => void handleSaveTitleAndDesc()}
                  placeholder="Adicione descrição, instruções ou critérios de aceite..."
                  aria-label="Descrição da tarefa"
                  className="min-h-20 rounded-lg text-xs sm:text-sm bg-muted/20 border-border/60 resize-y"
                />
              </div>

              {/* Checklists Múltiplos Nomeados + Ocultar Concluídos */}
              <div className="space-y-4 pt-4 border-t border-border/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <CheckSquare className="size-4 text-primary" />
                    <span>Checklists ({completedCount}/{checklists.length})</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {allTasks.some((t) => Boolean(t.is_template) && t.id !== activeTask.id && t.status !== "archived") && (
                      <select
                        aria-label="Copiar checklist de um modelo"
                        defaultValue=""
                        onChange={(e) => {
                          const templateId = e.target.value;
                          e.target.value = "";
                          if (!templateId || !task?.id) return;
                          void copyChecklistFromTemplate({
                            data: {
                              store_id: storeId,
                              target_task_id: task.id,
                              template_task_id: templateId,
                            },
                          })
                            .then((res) => {
                              const added = Array.isArray(res?.copied) ? res.copied : [];
                              if (added.length === 0) {
                                toast.info("Este modelo não possui itens de checklist.");
                                return;
                              }
                              setCurrentTask((prev: any) => ({
                                ...(prev || activeTask),
                                workspace_task_checklists: [...checklists, ...added],
                              }));
                              toast.success(`${added.length} item(ns) copiado(s) do modelo`);
                              onTaskUpdated();
                            })
                            .catch((err: any) => {
                              toast.error(err?.message || "Erro ao copiar checklist do modelo");
                            });
                        }}
                        className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md border border-border/70 bg-background text-2xs font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">Copiar de modelo...</option>
                        {allTasks
                          .filter((t) => Boolean(t.is_template) && t.id !== activeTask.id && t.status !== "archived")
                          .map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.title}
                            </option>
                          ))}
                      </select>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAddingNewGroup((v) => !v)}
                      className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 text-2xs font-semibold text-primary gap-1 cursor-pointer"
                    >
                      <Plus className="size-3" />
                      <span>Novo Checklist</span>
                    </Button>
                  </div>
                </div>

                {addingNewGroup && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleanName = newGroupNameDraft.trim();
                      if (!cleanName) return;
                      setCustomChecklistGroups((prev) => (prev.includes(cleanName) ? prev : [...prev, cleanName]));
                      setNewChecklistGroup(cleanName);
                      setNewGroupNameDraft("");
                      setAddingNewGroup(false);
                    }}
                    className="flex gap-2 p-2 rounded-lg border border-border/70 bg-muted/20"
                  >
                    <Input
                      value={newGroupNameDraft}
                      onChange={(e) => setNewGroupNameDraft(e.target.value)}
                      placeholder="Nome do novo checklist (ex: Documentos, Revisão)..."
                      autoFocus
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!newGroupNameDraft.trim()}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold"
                    >
                      Criar
                    </Button>
                  </form>
                )}

                {checklistGroups.length === 0 ? (
                  <form onSubmit={handleAddChecklist} className="flex gap-2">
                    <Input
                      value={newChecklistTitle}
                      onChange={(e) => setNewChecklistTitle(e.target.value)}
                      placeholder="Adicionar subtarefa e pressionar Enter..."
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      disabled={!newChecklistTitle.trim()}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs shrink-0 cursor-pointer"
                    >
                      <Plus className="size-3.5 mr-1" />
                      <span>Adicionar</span>
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    {checklistGroups.map((group) => {
                      const hideDone = Boolean(hideCompletedByGroup[group.groupName]);
                      const visibleItems = hideDone
                        ? group.items.filter((i) => !i.is_completed)
                        : group.items;
                      const groupDraft = draftItemByGroup[group.groupName] || "";

                      return (
                        <div key={group.groupName} className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {renamingGroup === group.groupName ? (
                              <div className="flex items-center gap-2 flex-1 min-w-44">
                                <Input
                                  value={renameGroupDraft}
                                  onChange={(e) => setRenameGroupDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                      setRenamingGroup(null);
                                      setRenameGroupDraft("");
                                    } else if (e.key === "Enter") {
                                      e.preventDefault();
                                      const nextName = renameGroupDraft.trim();
                                      if (!nextName || nextName === group.groupName) {
                                        setRenamingGroup(null);
                                        return;
                                      }
                                      void renameChecklistGroup({
                                        data: {
                                          store_id: storeId,
                                          task_id: task.id,
                                          old_group_name: group.groupName,
                                          new_group_name: nextName,
                                        },
                                      })
                                        .then(() => {
                                          setCustomChecklistGroups((prev) =>
                                            prev.map((g) => (g === group.groupName ? nextName : g)),
                                          );
                                          setCurrentTask((prev: any) => ({
                                            ...(prev || activeTask),
                                            workspace_task_checklists: checklists.map((c) =>
                                              (c.group_name || "Checklist") === group.groupName
                                                ? { ...c, group_name: nextName }
                                                : c,
                                            ),
                                          }));
                                          setRenamingGroup(null);
                                          setRenameGroupDraft("");
                                          toast.success(`Checklist renomeado para "${nextName}"`);
                                          onTaskUpdated();
                                        })
                                        .catch((err: any) => {
                                          toast.error(err?.message || "Erro ao renomear checklist");
                                        });
                                    }
                                  }}
                                  autoFocus
                                  className="h-11 min-h-11 sm:h-8 sm:min-h-0 text-xs flex-1"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={async () => {
                                    const nextName = renameGroupDraft.trim();
                                    if (!nextName || nextName === group.groupName) {
                                      setRenamingGroup(null);
                                      return;
                                    }
                                    try {
                                      await renameChecklistGroup({
                                        data: {
                                          store_id: storeId,
                                          task_id: task.id,
                                          old_group_name: group.groupName,
                                          new_group_name: nextName,
                                        },
                                      });
                                      setCustomChecklistGroups((prev) =>
                                        prev.map((g) => (g === group.groupName ? nextName : g)),
                                      );
                                      setCurrentTask((prev: any) => ({
                                        ...(prev || activeTask),
                                        workspace_task_checklists: checklists.map((c) =>
                                          (c.group_name || "Checklist") === group.groupName
                                            ? { ...c, group_name: nextName }
                                            : c,
                                        ),
                                      }));
                                      setRenamingGroup(null);
                                      setRenameGroupDraft("");
                                      toast.success(`Checklist renomeado para "${nextName}"`);
                                      onTaskUpdated();
                                    } catch (err: any) {
                                      toast.error(err?.message || "Erro ao renomear checklist");
                                    }
                                  }}
                                  className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-2xs"
                                >
                                  Salvar
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-foreground">{group.groupName}</span>
                            )}
                            <div className="flex items-center gap-2">
                              {renamingGroup !== group.groupName && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingGroup(group.groupName);
                                    setRenameGroupDraft(group.groupName);
                                  }}
                                  aria-label={`Renomear checklist ${group.groupName}`}
                                  className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md border border-border/70 bg-background hover:bg-muted text-2xs font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  Renomear
                                </button>
                              )}
                              {group.completedCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setHideCompletedByGroup((prev) => ({
                                      ...prev,
                                      [group.groupName]: !prev[group.groupName],
                                    }))
                                  }
                                  className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md border border-border/70 bg-background hover:bg-muted text-2xs font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {hideDone
                                    ? `Mostrar concluídos (${group.completedCount})`
                                    : "Ocultar concluídos"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await deleteChecklistGroup({
                                      data: { store_id: storeId, task_id: task.id, group_name: group.groupName },
                                    });
                                    setCustomChecklistGroups((prev) => prev.filter((g) => g !== group.groupName));
                                    setCurrentTask((prev: any) => ({
                                      ...(prev || activeTask),
                                      workspace_task_checklists: checklists.filter(
                                        (c) => (c.group_name || "Checklist") !== group.groupName,
                                      ),
                                    }));
                                    toast.success(`Checklist "${group.groupName}" removido`);
                                    onTaskUpdated();
                                  } catch (err: any) {
                                    toast.error(err?.message || "Erro ao excluir checklist");
                                  }
                                }}
                                aria-label={`Excluir checklist ${group.groupName}`}
                                className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md border border-border/70 bg-background hover:bg-destructive/10 text-2xs font-medium text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                Excluir
                              </button>
                              <span className="text-xs font-mono font-semibold text-muted-foreground tabular-nums">
                                {group.pct}%
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className={cn(
                                "h-full transition-colors duration-200 rounded-full",
                                group.pct === 100 ? "bg-success" : "bg-primary",
                              )}
                              style={{ width: `${group.pct}%` }}
                            />
                          </div>

                          {visibleItems.length > 0 && (
                            <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                              {visibleItems.map((item) => {
                                const globalIdx = checklists.findIndex((c) => c.id === item.id);
                                return (
                                  <div key={item.id} className="flex items-center gap-2 px-3 py-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleChecklist(item)}
                                      aria-label={item.is_completed ? `Desmarcar ${item.displayTitle}` : `Concluir ${item.displayTitle}`}
                                      className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                                    >
                                      <span
                                        className={cn(
                                          "size-5 rounded border flex items-center justify-center transition-colors",
                                          item.is_completed
                                            ? "bg-primary border-primary text-primary-foreground"
                                            : "border-border bg-background text-transparent",
                                        )}
                                      >
                                        <Check className="size-3" />
                                      </span>
                                    </button>
                                    <span
                                      className={cn(
                                        "text-xs flex-1 min-w-0 break-words",
                                        item.is_completed && "line-through text-muted-foreground",
                                      )}
                                    >
                                      {item.displayTitle}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={globalIdx <= 0}
                                        onClick={() => void handleReorderChecklist(globalIdx, "up")}
                                        aria-label="Mover subtarefa para cima"
                                        className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        <ArrowUp className="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={globalIdx < 0 || globalIdx >= checklists.length - 1}
                                        onClick={() => void handleReorderChecklist(globalIdx, "down")}
                                        aria-label="Mover subtarefa para baixo"
                                        className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        <ArrowDown className="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteChecklistWithUndo(item)}
                                        aria-label={`Remover subtarefa ${item.displayTitle}`}
                                        className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        <Trash2 className="size-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleAddChecklistToGroup(group.groupName, groupDraft);
                            }}
                            className="flex gap-2"
                          >
                            <Input
                              value={groupDraft}
                              onChange={(e) =>
                                setDraftItemByGroup((prev) => ({
                                  ...prev,
                                  [group.groupName]: e.target.value,
                                }))
                              }
                              placeholder={`Adicionar item em ${group.groupName}...`}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
                            />
                            <Button
                              type="submit"
                              variant="outline"
                              size="sm"
                              disabled={!groupDraft.trim()}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs shrink-0 cursor-pointer"
                            >
                              <Plus className="size-3.5 mr-1" />
                              <span>Adicionar</span>
                            </Button>
                          </form>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Mídias & Anexos */}
              <div className="pt-4 border-t border-border/50">
                <TaskMediaAttachmentsPanel
                  storeId={storeId}
                  attachments={taskAttachments}
                  currentCoverUrl={resolvedCover?.kind === "image" ? resolvedCover.imageUrl : null}
                  onSetAsCover={async (att) => {
                    try {
                      let permanentUrl = att.url;
                      const isPrivateAttachment =
                        Boolean(att.storagePath) &&
                        (att.storageBucket === "task-attachments" ||
                          att.url.includes("/storage/v1/object/sign/"));
                      if (isPrivateAttachment && att.storagePath) {
                        const promoted = await promotePrivateAttachmentToPublicCover({
                          data: {
                            storeId,
                            sourceBucket: att.storageBucket || "task-attachments",
                            sourcePath: att.storagePath,
                            fileName: att.name || "cover",
                          },
                        });
                        if (promoted?.url) permanentUrl = promoted.url;
                      }
                      await handleCardCoverChange({
                        mode: "header",
                        kind: "image",
                        imageUrl: permanentUrl,
                        attachmentId: att.id,
                        colorToken: resolvedCover?.colorToken || "primary",
                      });
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao definir anexo como capa");
                    }
                  }}
                  onChange={(next) => persistCustomFieldsPatch({ attachments: next }, "Anexos atualizados")}
                  disabled={savingField}
                />
              </div>

              {/* Links de Referência */}
              <div className="pt-4 border-t border-border/50">
                <TaskReferenceLinksPanel
                  links={taskLinks}
                  onChange={(next) => persistCustomFieldsPatch({ links: next }, "Links atualizados")}
                  disabled={savingField}
                />
              </div>

              {/* Documentos Vinculados & Documento Rápido */}
              <div className="pt-4 border-t border-border/50">
                <TaskDocumentsPanel
                  linkedDocuments={linkedDocuments}
                  quickDocuments={quickDocuments}
                  availableDocuments={resources?.documents || []}
                  onChangeLinked={(next) =>
                    persistCustomFieldsPatch({ linked_documents: next }, "Documentos vinculados atualizados")
                  }
                  onChangeQuickDocs={(next) =>
                    persistCustomFieldsPatch(
                      { quick_documents: next, quick_doc_html: next[0]?.html || "" },
                      "Documento salvo na tarefa",
                    )
                  }
                  disabled={savingField}
                />
              </div>

              {/* Governança e Linha do Tempo de Aprovações (real, persistida em banco) */}
              <div className="space-y-3 pt-4 border-t border-border/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <ShieldCheck className="size-4 text-success" />
                    <span>Aprovações e Governança</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submittingApproval}
                      onClick={async () => {
                        if (!task?.id) return;
                        setSubmittingApproval(true);
                        try {
                          const res = await recordTaskApproval({
                            data: {
                              store_id: storeId,
                              task_id: task.id,
                              action: "approved",
                              notes: approvalNotes.trim() || null,
                            },
                          });
                          setCurrentTask((prev: any) => ({
                            ...(prev || activeTask),
                            custom_fields: {
                              ...((prev || activeTask)?.custom_fields || {}),
                              approvals: res.approvals,
                            },
                          }));
                          setApprovalNotes("");
                          toast.success("Aprovação registrada na timeline.");
                          onTaskUpdated();
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao aprovar entrega.");
                        } finally {
                          setSubmittingApproval(false);
                        }
                      }}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold text-success border-success/40 hover:bg-success/10 gap-1"
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span>Aprovar</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submittingApproval}
                      onClick={async () => {
                        if (!task?.id) return;
                        setSubmittingApproval(true);
                        try {
                          const res = await recordTaskApproval({
                            data: {
                              store_id: storeId,
                              task_id: task.id,
                              action: "requested_changes",
                              notes: approvalNotes.trim() || null,
                            },
                          });
                          setCurrentTask((prev: any) => ({
                            ...(prev || activeTask),
                            custom_fields: {
                              ...((prev || activeTask)?.custom_fields || {}),
                              approvals: res.approvals,
                            },
                          }));
                          setApprovalNotes("");
                          toast.success("Solicitação de ajustes registrada.");
                          onTaskUpdated();
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao registrar revisão.");
                        } finally {
                          setSubmittingApproval(false);
                        }
                      }}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold text-warning-strong border-warning/40 hover:bg-warning/10 gap-1"
                    >
                      <ShieldAlert className="size-3.5" />
                      <span>Solicitar Ajustes</span>
                    </Button>
                  </div>
                </div>

                <Input
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  placeholder="Observação opcional de aprovação ou revisão..."
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs"
                />

                {Array.isArray(customFields.approvals) && customFields.approvals.length > 0 && (
                  <div className="space-y-2">
                    {customFields.approvals.slice(0, 5).map((ap: any) => (
                      <div
                        key={ap.id}
                        className="flex items-start justify-between gap-2 p-3 rounded-lg border border-border/60 bg-muted/20 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{ap.author_name}</span>
                            <span
                              className={cn(
                                "px-2 py-0 h-5 inline-flex items-center rounded text-3xs font-semibold uppercase",
                                ap.action === "approved"
                                  ? "bg-success/15 text-success"
                                  : ap.action === "requested_changes"
                                    ? "bg-warning/20 text-warning-strong"
                                    : "bg-destructive/15 text-destructive",
                              )}
                            >
                              {ap.action === "approved"
                                ? "Aprovado"
                                : ap.action === "requested_changes"
                                  ? "Ajustes"
                                  : "Rejeitado"}
                            </span>
                          </div>
                          {ap.notes && <p className="text-muted-foreground">{ap.notes}</p>}
                        </div>
                        <span className="text-3xs font-mono text-muted-foreground shrink-0">
                          {ap.timestamp ? new Date(ap.timestamp).toLocaleDateString("pt-BR") : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Comentários, Menções (@membro) & Timeline de Atividade */}
              <div className="space-y-4 pt-4 border-t border-border/50 pb-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <MessageSquare className="size-4 text-primary" />
                    <span>Comentários e Atividade</span>
                  </span>
                  <SegmentedControl
                    size="sm"
                    value={timelineFilter}
                    onChange={(next) => setTimelineFilter(next as "all" | "comments" | "activity")}
                    options={[
                      { id: "all", label: "Tudo" },
                      { id: "comments", label: "Comentários" },
                      { id: "activity", label: "Timeline" },
                    ]}
                  />
                </div>

                {/* Composer com @membro, Mídia e Link */}
                <form onSubmit={handleAddComment} className="space-y-2">
                  <Textarea
                    value={newCommentText}
                    onChange={(e) => {
                      setNewCommentText(e.target.value);
                      if (e.target.value.endsWith("@") && staffList.length > 0) {
                        setShowMentionPicker(true);
                      }
                    }}
                    placeholder="Escreva um comentário ou use @nome para mencionar um membro..."
                    className="min-h-20 rounded-lg text-xs resize-none"
                  />

                  {showMentionPicker && staffList.length > 0 && (
                    <div className="flex flex-wrap gap-1 p-2 rounded-lg border border-border bg-background">
                      {staffList.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleInsertMention(m.full_name)}
                          className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-md bg-muted/60 hover:bg-primary hover:text-primary-foreground text-2xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          @{m.full_name.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                  )}

                  {showCommentLinkInput && (
                    <div className="flex gap-2">
                      <Input
                        value={commentLinkInput}
                        onChange={(e) => setCommentLinkInput(e.target.value)}
                        placeholder="https://..."
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-mono"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddCommentLink}
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs cursor-pointer"
                      >
                        Anexar Link
                      </Button>
                    </div>
                  )}

                  {(commentAttachments.length > 0 || commentLinks.length > 0) && (
                    <div className="flex flex-wrap gap-2">
                      {commentAttachments.map((att) => (
                        <Badge key={att.id} variant="secondary" className="gap-1 text-2xs">
                          <Paperclip className="size-3" />
                          <span className="max-w-32 truncate">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setCommentAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                            aria-label="Remover anexo do comentário"
                            className="hover:text-destructive cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-3" />
                          </button>
                        </Badge>
                      ))}
                      {commentLinks.map((lnk) => (
                        <Badge key={lnk.id} variant="secondary" className="gap-1 text-2xs">
                          <Link2 className="size-3" />
                          <span className="max-w-32 truncate">{lnk.label}</span>
                          <button
                            type="button"
                            onClick={() => setCommentLinks((prev) => prev.filter((l) => l.id !== lnk.id))}
                            aria-label="Remover link do comentário"
                            className="hover:text-destructive cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}

                  <input
                    ref={commentFileRef}
                    type="file"
                    multiple
                    accept={TASK_FILE_ACCEPT_ATTR}
                    onChange={(e) => void handleCommentFileUpload(e.target.files)}
                    className="hidden"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={staffList.length === 0}
                        onClick={() => setShowMentionPicker((v) => !v)}
                        title="Mencionar colaborador (@membro)"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <AtSign className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={uploadingCommentFile}
                        onClick={() => commentFileRef.current?.click()}
                        title="Anexar mídia no comentário"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {uploadingCommentFile ? (
                          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Paperclip className="size-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowCommentLinkInput((v) => !v)}
                        title="Anexar link no comentário"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Link2 className="size-3.5" />
                      </Button>
                    </div>

                    <Button
                      type="submit"
                      size="sm"
                      disabled={
                        submittingComment ||
                        (!newCommentText.trim() && commentAttachments.length === 0 && commentLinks.length === 0)
                      }
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                    >
                      <Send className="size-3" />
                      <span>Comentar</span>
                    </Button>
                  </div>
                </form>

                {/* Feed de Comentários e Auditoria */}
                <div className="space-y-2">
                  {filteredTimeline.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      Nenhum registro encontrado nesta visão.
                    </p>
                  ) : (
                    filteredTimeline.map((entry) => {
                      const isAudit = Boolean(entry.event_type && entry.event_type !== "comment");
                      const entryAtts = Array.isArray(entry.attachments) ? entry.attachments : [];
                      const entryLinks = Array.isArray(entry.links) ? entry.links : [];

                      if (isAudit) {
                        return (
                          <div
                            key={entry.id}
                            className="flex items-start gap-2 py-2 px-3 rounded-lg bg-muted/20 text-xs text-muted-foreground"
                          >
                            <History className="size-4 shrink-0 mt-1 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-foreground">{entry.author_name || "Sistema"}</span>{" "}
                              <span>{entry.comment_text}</span>
                            </div>
                            <span className="text-2xs font-mono shrink-0">
                              {new Date(entry.created_at).toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={entry.id}
                          className="p-3 rounded-xl border border-border/60 bg-background space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="size-6 rounded-full bg-muted text-foreground font-semibold inline-flex items-center justify-center overflow-hidden shrink-0">
                                {entry.author_avatar_url ? (
                                  <img
                                    src={entry.author_avatar_url}
                                    alt={entry.author_name || "Operador"}
                                    className="size-full object-cover"
                                  />
                                ) : (
                                  (entry.author_name || "O").slice(0, 1).toUpperCase()
                                )}
                              </span>
                              <span className="font-semibold text-foreground truncate">
                                {entry.author_name || "Operador"}
                              </span>
                            </div>
                            <span className="font-mono shrink-0">
                              {new Date(entry.created_at).toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>

                          <p className="text-foreground whitespace-pre-wrap leading-relaxed">
                            {entry.comment_text}
                          </p>

                          {(entryAtts.length > 0 || entryLinks.length > 0) && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {entryAtts.map((att) => (
                                <a
                                  key={att.id || att.url}
                                  href={att.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-muted/30 text-2xs text-foreground hover:text-primary"
                                >
                                  <Paperclip className="size-3" />
                                  <span className="max-w-40 truncate">{att.name}</span>
                                </a>
                              ))}
                              {entryLinks.map((lnk) => (
                                <a
                                  key={lnk.id || lnk.url}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-muted/30 text-2xs text-primary hover:underline"
                                >
                                  <ExternalLink className="size-3" />
                                  <span className="max-w-40 truncate">{lnk.label}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* COLUNA DIREITA — Adicionar ao Card & Metadados com Scroll Interno Independente */}
            <aside className="w-full lg:w-4/12 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overscroll-contain scrollbar-waesy px-6 py-5 pb-8 divide-y divide-border/50 bg-muted/10">
              {/* Sugerido (Join) & Adicionar ao Card (Estilo Trello) */}
              <div className="pb-4 space-y-2">
                {currentUserId && !isCurrentUserAssigned && (
                  <div className="space-y-1 pb-2">
                    <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                      Sugerido
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleToggleAssignee(currentUserId)}
                      className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 justify-start gap-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <UserPlus className="size-3.5 text-primary" />
                      <span>Entrar na tarefa</span>
                    </Button>
                  </div>
                )}

                <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                  Adicionar ao Card
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 justify-start gap-2 rounded-lg text-xs font-medium cursor-pointer"
                      >
                        <Palette className="size-3.5 text-primary" />
                        <span>Capa e Cor</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 p-4 max-h-96 overflow-y-auto">
                      <TaskCardCoverPicker
                        storeId={storeId}
                        value={resolvedCover}
                        attachments={taskAttachments}
                        onChange={(next) => void handleCardCoverChange(next)}
                        disabled={savingField}
                      />
                    </PopoverContent>
                  </Popover>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 justify-start gap-2 rounded-lg text-xs font-medium cursor-pointer"
                      >
                        <Tag className="size-3.5 text-primary" />
                        <span>Etiquetas</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 p-3">
                      <TaskLabelPicker
                        storeId={storeId}
                        availableLabels={effectiveLabelsCatalog}
                        selectedLabelIds={activeLabelIds}
                        onToggleLabel={(id) => void handleToggleLabel(id)}
                        onCatalogUpdated={(next) => onLabelsCatalogUpdated?.(next)}
                        disabled={savingField}
                      />
                    </PopoverContent>
                  </Popover>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 justify-start gap-2 rounded-lg text-xs font-medium cursor-pointer"
                      >
                        <MapPin className="size-3.5 text-primary" />
                        <span>Localização</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 p-4">
                      <TaskLocationPicker
                        value={resolvedLocation}
                        onChange={(next) => void handleLocationChange(next)}
                        disabled={savingField}
                      />
                    </PopoverContent>
                  </Popover>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddingNewGroup(true)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 justify-start gap-2 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    <CheckSquare className="size-3.5 text-primary" />
                    <span>Checklist</span>
                  </Button>
                </div>

                {effectiveProjectsCatalog.length > 0 && (
                  <div className="pt-2 space-y-1">
                    <label htmlFor="detail-project" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <FolderKanban className="size-3" />
                      <span>Projeto</span>
                    </label>
                    <select
                      id="detail-project"
                      value={activeProjectId}
                      onChange={(e) => void handleProjectChange(e.target.value)}
                      className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Sem projeto (Geral)</option>
                      {effectiveProjectsCatalog.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Fase do Pipe & Prioridade */}
              <div className="py-4 space-y-3">
                <div className="space-y-1">
                  <label htmlFor="detail-phase" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Layers className="size-3" />
                    <span>Fase do Pipe</span>
                  </label>
                  <select
                    id="detail-phase"
                    value={currentPhaseKey}
                    disabled={savingField}
                    onChange={(e) => void handleMovePhase(e.target.value)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {visibleStages.map((st) => (
                      <option key={st.stage_key} value={st.stage_key}>
                        {st.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Regras da fase atual se houver */}
                {currentStage?.phase_rules &&
                  Object.values(currentStage.phase_rules).some(Boolean) && (
                    <div className="flex flex-wrap items-center gap-1 text-3xs text-muted-foreground">
                      <ShieldCheck className="size-3 text-primary shrink-0" />
                      <span>Regras ativas nesta fase</span>
                    </div>
                  )}

                <div className="space-y-1">
                  <label htmlFor="detail-priority" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                    Prioridade
                  </label>
                  <select
                    id="detail-priority"
                    value={currentPriority}
                    onChange={(e) => void handlePriorityChange(e.target.value as TaskPriority)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {(Object.entries(PRIORITY_LABELS) as [TaskPriority, string][]).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Múltiplos Responsáveis */}
              <div className="py-4 space-y-2">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Users className="size-3" />
                  <span>Responsáveis ({assigneeIds.length})</span>
                </span>
                {staffList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {activeTask.assigned_to_name || "Sem responsável definido"}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {staffList.map((member) => {
                      const active = assigneeIds.includes(member.id);
                      return (
                        <Button
                          key={member.id}
                          type="button"
                          variant={active ? "secondary" : "outline"}
                          size="sm"
                          onClick={() => void handleToggleAssignee(member.id)}
                          aria-pressed={active}
                          className={cn(
                            "px-2 rounded-lg text-xs font-medium gap-2",
                            active && "border-primary text-primary bg-primary/10 hover:bg-primary/15",
                          )}
                        >
                          <span className="size-5 rounded-full bg-muted text-foreground text-3xs font-bold inline-flex items-center justify-center shrink-0 overflow-hidden">
                            {member.avatar_url ? (
                              <img src={member.avatar_url} alt={member.full_name} className="size-full object-cover" />
                            ) : (
                              member.full_name.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <span className="truncate max-w-28">{member.full_name.split(" ")[0]}</span>
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Prazos, Início, Validade & Recorrência */}
              <div className="py-4 space-y-3">
                <div className="space-y-1">
                  <label htmlFor="detail-start" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Calendar className="size-3" />
                    <span>Data de Início</span>
                  </label>
                  <Input
                    id="detail-start"
                    type="date"
                    value={startDateInput}
                    onChange={(e) => void handleStartDateChange(e.target.value)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="detail-due" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Calendar className="size-3" />
                    <span>Entrega (Data e Hora)</span>
                  </label>
                  <Input
                    id="detail-due"
                    type="datetime-local"
                    value={dueDateTimeInput}
                    onChange={(e) => void handleDueDateChange(e.target.value)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="detail-reminder" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Clock className="size-3" />
                    <span>Lembrete de Prazo</span>
                  </label>
                  <select
                    id="detail-reminder"
                    value={String(customFields.due_reminder_minutes || 0)}
                    onChange={(e) => {
                      const mins = Number(e.target.value) || 0;
                      void persistCustomFieldsPatch(
                        {
                          due_reminder_minutes: mins > 0 ? mins : null,
                          due_reminder_notified_for: null,
                        },
                        mins > 0 ? "Lembrete de prazo configurado" : "Lembrete de prazo removido",
                      );
                    }}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="0">Sem lembrete antecipado</option>
                    <option value="15">15 minutos antes</option>
                    <option value="60">1 hora antes</option>
                    <option value="120">2 horas antes</option>
                    <option value="1440">1 dia antes</option>
                    <option value="2880">2 dias antes</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="detail-exp" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <ShieldAlert className="size-3" />
                    <span>Validade / Expiração</span>
                  </label>
                  <Input
                    id="detail-exp"
                    type="date"
                    value={expiresAtInput}
                    onChange={(e) => void handleExpiresAtChange(e.target.value)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="detail-rec" className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Repeat className="size-3" />
                    <span>Recorrência</span>
                  </label>
                  <select
                    id="detail-rec"
                    value={activeTask.recurrence || "none"}
                    onChange={(e) => void handleRecurrenceChange(e.target.value as any)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="none">Única</option>
                    <option value="daily">Diária</option>
                    <option value="weekdays">Dias úteis</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                  </select>
                </div>
              </div>

              {/* Cronômetro */}
              <div className="py-4 space-y-2">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Clock className="size-3" />
                  <span>Tempo Rastreado</span>
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-foreground">
                    {formatTimer(timerSeconds)}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant={isTimerRunning ? "destructive" : "outline"}
                      size="sm"
                      onClick={() => void handleToggleTimer()}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
                    >
                      {isTimerRunning ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      <span>{isTimerRunning ? "Pausar" : "Iniciar"}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={timerSeconds === 0 && !isTimerRunning}
                      onClick={() => void handleResetTimer()}
                      aria-label="Zerar cronômetro"
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Vínculo CRM / Cliente / Setor */}
              <div className="py-4 space-y-3">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Briefcase className="size-3" />
                  <span>Vínculo CRM e Setor</span>
                </span>

                <div className="space-y-1">
                  <span className="text-2xs font-medium text-muted-foreground block">
                    Lead CRM
                  </span>
                  <SearchableSelect
                    ariaLabel="Lead CRM vinculado"
                    value={activeTask.crm_lead_id || customFields.crm_lead_id || ""}
                    onChange={async (val) => {
                      const leadId = val || null;
                      try {
                        await updateWorkspaceTask({
                          data: { store_id: storeId, task_id: task.id, crm_lead_id: leadId },
                        });
                        setCurrentTask((prev: any) => ({ ...(prev || activeTask), crm_lead_id: leadId }));
                        onTaskUpdated();
                      } catch (err: any) {
                        toast.error(err?.message || "Erro ao vincular lead CRM");
                      }
                    }}
                    onSearch={searchLeadsForDetail}
                    selectedOptionFallback={(() => {
                      const curId = activeTask.crm_lead_id || customFields.crm_lead_id || "";
                      if (!curId) return null;
                      if (leadOptionCache[curId]) return leadOptionCache[curId];
                      const found = resources?.leads?.find((l) => l.id === curId);
                      if (found) {
                        return { value: found.id, label: found.full_name, sublabel: found.destination || undefined };
                      }
                      return { value: curId, label: customFields.customer_name || "Lead vinculado" };
                    })()}
                    placeholder="Sem lead CRM"
                    searchPlaceholder="Buscar lead por nome ou destino..."
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <span className="text-2xs font-medium text-muted-foreground block">
                    Cliente CRM
                  </span>
                  <SearchableSelect
                    ariaLabel="Cliente CRM vinculado"
                    value={activeTask.customer_id || customFields.customer_id || ""}
                    onChange={async (val) => {
                      const nextCustId = val || null;
                      const cached = nextCustId ? customerOptionCache[nextCustId] : undefined;
                      const found = nextCustId ? resources?.customers?.find((c) => c.id === nextCustId) : undefined;
                      const resolvedName = cached?.label || found?.full_name || customFields.customer_name || null;
                      const nextCf = {
                        ...customFields,
                        customer_id: nextCustId,
                        customer_name: nextCustId ? resolvedName : customFields.customer_name || null,
                      };
                      try {
                        await updateWorkspaceTask({
                          data: {
                            store_id: storeId,
                            task_id: task.id,
                            customer_id: nextCustId,
                            custom_fields: nextCf,
                          },
                        });
                        setCurrentTask((prev: any) => ({
                          ...(prev || activeTask),
                          customer_id: nextCustId,
                          custom_fields: nextCf,
                        }));
                        onTaskUpdated();
                      } catch (err: any) {
                        toast.error(err?.message || "Erro ao vincular cliente CRM");
                      }
                    }}
                    onSearch={searchCustomersForDetail}
                    selectedOptionFallback={(() => {
                      const curId = activeTask.customer_id || customFields.customer_id || "";
                      if (!curId) return null;
                      if (customerOptionCache[curId]) return customerOptionCache[curId];
                      const found = resources?.customers?.find((c) => c.id === curId);
                      if (found) {
                        return { value: found.id, label: found.full_name, sublabel: found.phone || undefined };
                      }
                      return { value: curId, label: customFields.customer_name || "Cliente vinculado" };
                    })()}
                    placeholder="Sem cliente CRM"
                    searchPlaceholder="Buscar cliente por nome ou telefone..."
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                  />
                </div>

                <select
                  aria-label="Setor responsável"
                  value={(customFields.assigned_sector as SacFunctionRoleKey) || "customer_success"}
                  onChange={(e) => void persistCustomFieldsPatch({ assigned_sector: e.target.value })}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {SAC_FUNCTION_ROLES.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Contexto operacional"
                  value={activeTask.context_type || "general"}
                  onChange={async (e) => {
                    const nextCtx = e.target.value as TaskContextType;
                    try {
                      await updateWorkspaceTask({
                        data: { store_id: storeId, task_id: task.id, context_type: nextCtx },
                      });
                      setCurrentTask((prev: any) => ({ ...(prev || activeTask), context_type: nextCtx }));
                      onTaskUpdated();
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao atualizar contexto");
                    }
                  }}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.entries(CONTEXT_TYPE_LABELS) as [TaskContextType, string][]).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tags Coloridas por Token */}
              <div className="py-4 space-y-2">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Tag className="size-3" />
                  <span>Etiquetas</span>
                </span>
                <div className="flex flex-wrap gap-1">
                  {(activeTask.tags || []).map((tag: string) => (
                    <span
                      key={tag}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded-md border text-2xs font-medium",
                        resolveTagTokenClasses(tag),
                      )}
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveTag(tag)}
                        aria-label={`Remover tag ${tag}`}
                        className="hover:opacity-70 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddTag(tagInput);
                      }
                    }}
                    placeholder="Nova tag + Enter"
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!tagInput.trim()}
                    onClick={() => void handleAddTag(tagInput)}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs cursor-pointer"
                  >
                    +Tag
                  </Button>
                </div>
              </div>

              {/* Ações Rápidas */}
              <div className="pt-4 space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyShareLink}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium justify-start gap-2 cursor-pointer"
                >
                  <Share2 className="size-4" />
                  <span>Copiar Link Direto</span>
                </Button>
                <Button
                  type="button"
                  variant={activeTask.is_template ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => void handleToggleTemplate()}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium justify-start gap-2 cursor-pointer"
                >
                  <Bookmark className="size-4" />
                  <span>{activeTask.is_template ? "Salvo como Modelo" : "Salvar como Modelo"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDuplicate()}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium justify-start gap-2 cursor-pointer"
                >
                  <CopyPlus className="size-4" />
                  <span>Duplicar Tarefa</span>
                </Button>
                {activeTask.status === "archived" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleRestoreArchived()}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium justify-start gap-2 text-primary hover:bg-primary/10 cursor-pointer"
                  >
                    <RotateCcw className="size-4" />
                    <span>Restaurar Tarefa</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleArchiveWithUndo()}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium justify-start gap-2 text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Archive className="size-4" />
                    <span>Arquivar Tarefa</span>
                  </Button>
                )}
              </div>
            </aside>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
