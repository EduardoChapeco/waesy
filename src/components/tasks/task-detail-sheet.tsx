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
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
  reorderChecklistItems,
  addTaskComment,
  startTaskTimer,
  stopTaskTimer,
  resetTaskTimer,
  searchTaskLinkableEntities,
} from "@/services/tasks.functions";
import { uploadStoreMedia } from "@/services/storage.functions";
import { getBrowserClient } from "@/lib/supabase";
import {
  TASK_FILE_ACCEPT_ATTR,
  computeTaskSlaState,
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
import { SAC_FUNCTION_ROLES, type SacFunctionRoleKey } from "@/lib/entity-trace-hash";

interface TaskDetailSheetProps {
  task: WorkspaceTask | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  stages?: KanbanStageDTO[];
  allTasks?: WorkspaceTask[];
  resources?: TaskWorkspaceResources;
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
  stages = [],
  allTasks = [],
  resources,
  canPermanentDelete = false,
  onTaskUpdated,
}: TaskDetailSheetProps) {
  const [currentTask, setCurrentTask] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editable core fields
  const [titleDraft, setTitleDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [dueDateTimeInput, setDueDateTimeInput] = useState("");
  const [expiresAtInput, setExpiresAtInput] = useState("");
  const [tagInput, setTagInput] = useState("");

  // Checklist
  const [newChecklistTitle, setNewChecklistTitle] = useState("");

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
      .channel(`task-dossier-live:${task.id}`)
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
      .subscribe();

    return () => {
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

  const handleAddChecklist = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newChecklistTitle.trim()) return;
    try {
      const created = await addChecklistItem({
        data: { store_id: storeId, task_id: task.id, title: newChecklistTitle.trim() },
      });
      setCurrentTask((prev: any) => ({
        ...(prev || activeTask),
        workspace_task_checklists: [...(prev?.workspace_task_checklists || checklists), created],
      }));
      setNewChecklistTitle("");
      onTaskUpdated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar subtarefa");
    }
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
              <SheetTitle className="text-sm font-semibold text-foreground truncate">
                {currentStage?.title || (isDone ? "Concluída" : "Dossiê da Tarefa")}
              </SheetTitle>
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
                <Textarea
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onBlur={() => void handleSaveTitleAndDesc()}
                  placeholder="Adicione descrição, instruções ou critérios de aceite..."
                  aria-label="Descrição da tarefa"
                  className="min-h-20 rounded-lg text-xs sm:text-sm bg-muted/20 border-border/60 resize-y"
                />
              </div>

              {/* Checklist Reordenável */}
              <div className="space-y-3 pt-4 border-t border-border/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <CheckSquare className="size-4 text-primary" />
                    <span>Checklist de Subtarefas</span>
                  </span>
                  {checklists.length > 0 && (
                    <span className="text-xs font-mono font-semibold text-muted-foreground tabular-nums">
                      {completedCount}/{checklists.length} ({progressPercent}%)
                    </span>
                  )}
                </div>

                {checklists.length > 0 && (
                  <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary transition-colors duration-200 rounded-full"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                )}

                {checklists.length > 0 && (
                  <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                    {checklists.map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleChecklist(item)}
                          aria-label={item.is_completed ? `Desmarcar ${item.title}` : `Concluir ${item.title}`}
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
                          {item.title}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleReorderChecklist(idx, "up")}
                            aria-label="Mover subtarefa para cima"
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === checklists.length - 1}
                            onClick={() => void handleReorderChecklist(idx, "down")}
                            aria-label="Mover subtarefa para baixo"
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteChecklistWithUndo(item)}
                            aria-label={`Remover subtarefa ${item.title}`}
                            className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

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
              </div>

              {/* Mídias & Anexos */}
              <div className="pt-4 border-t border-border/50">
                <TaskMediaAttachmentsPanel
                  storeId={storeId}
                  attachments={taskAttachments}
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

            {/* COLUNA DIREITA — Metadados Planos com Scroll Interno Independente */}
            <aside className="w-full lg:w-4/12 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overscroll-contain scrollbar-waesy px-6 py-5 pb-8 divide-y divide-border/50 bg-muted/10">
              {/* Fase do Pipe & Prioridade */}
              <div className="pb-4 space-y-3">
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

              {/* Prazos, Validade & Recorrência */}
              <div className="py-4 space-y-3">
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
