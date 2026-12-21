import React, { useCallback, useEffect, useState } from "react";
import {
  X,
  Calendar,
  Star,
  CheckSquare,
  Trash2,
  Tag,
  Repeat,
  Clock,
  Briefcase,
  Users,
  ArrowUp,
  ArrowDown,
  ShieldAlert,
  Layers,
  Palette,
  MapPin,
  FolderKanban,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { KanbanStageDTO } from "@/services/kanban-config.functions";
import type {
  TaskAttachmentItem,
  TaskCardCover,
  TaskContextType,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskLocationData,
  TaskPriority,
  TaskQuickDocument,
  TaskWorkspaceResources,
  WorkspaceProject,
  WorkspaceTask,
  WorkspaceTaskLabel,
} from "./task-types";
import { TaskCardCoverPicker } from "./task-card-cover-picker";
import { TaskLabelPicker } from "./task-label-picker";
import { TaskLocationPicker } from "./task-location-picker";
import { CARD_COLOR_PRESETS } from "@/lib/tasks/card-appearance";
import { CONTEXT_TYPE_LABELS } from "./task-types";
import {
  createTaskFromTemplate,
  createWorkspaceTask,
  searchTaskLinkableEntities,
} from "@/services/tasks.functions";
import {
  resolveCanonicalStatusForPhase,
  resolveTagTokenClasses,
} from "@/lib/tasks/pipe-engine";
import {
  TaskMediaAttachmentsPanel,
  TaskReferenceLinksPanel,
} from "./task-media-and-links";
import { TaskDocumentsPanel } from "./task-documents-panel";
import {
  SAC_FUNCTION_ROLES,
  buildCompositeTraceHash,
  type SacFunctionRoleKey,
} from "@/lib/entity-trace-hash";

interface NewTaskModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  onTaskCreated: () => void;
  defaultMyDay?: boolean;
  initialDueDate?: string;
  initialStageKey?: string;
  initialProjectId?: string | null;
  stages?: KanbanStageDTO[];
  resources?: TaskWorkspaceResources;
  projectsCatalog?: WorkspaceProject[];
  labelsCatalog?: WorkspaceTaskLabel[];
  savedTemplates?: WorkspaceTask[];
  onLabelsCatalogUpdated?: (next: WorkspaceTaskLabel[]) => void;
  initialCustomerName?: string;
  initialCustomerAvatarUrl?: string | null;
  initialCustomerId?: string | null;
  initialEntityCode?: string;
  initialContextType?: TaskContextType;
}

const COMMON_TAGS = [
  "Compras",
  "Fornecedor",
  "Operação",
  "Financeiro",
  "Cliente",
  "Pós-Venda",
  "Urgente",
  "Reunião",
];

const PRIORITY_CONFIG: Record<TaskPriority, { label: string; ring: string; dot: string }> = {
  urgent: { label: "Urgente", ring: "ring-destructive bg-destructive/10 text-destructive border-destructive/40", dot: "bg-destructive" },
  high: { label: "Alta", ring: "ring-warning bg-warning/10 text-warning-strong border-warning/40", dot: "bg-warning" },
  medium: { label: "Normal", ring: "ring-info bg-info/10 text-info border-info/40", dot: "bg-info" },
  low: { label: "Baixa", ring: "ring-border bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground" },
};

const QUICK_TASK_TEMPLATES: Array<{
  id: string;
  label: string;
  titlePrefix: string;
  priority: TaskPriority;
  tags: string[];
  checklists: string[];
  myDay?: boolean;
}> = [
  {
    id: "followup",
    label: "Follow-up Cliente",
    titlePrefix: "Retornar contato: ",
    priority: "high",
    tags: ["follow-up"],
    checklists: ["Contatar cliente", "Registrar retorno", "Agendar próximo passo"],
  },
  {
    id: "ops",
    label: "Checklist Operacional",
    titlePrefix: "Executar: ",
    priority: "medium",
    tags: ["operacao"],
    checklists: ["Conferir requisitos", "Executar etapa principal", "Anexar comprovante"],
  },
  {
    id: "review",
    label: "Revisão & Aprovação",
    titlePrefix: "Revisar: ",
    priority: "high",
    tags: ["revisao"],
    checklists: ["Revisar documento", "Validar valores e prazos", "Confirmar aprovação"],
  },
  {
    id: "urgent",
    label: "Pendência Urgente",
    titlePrefix: "Resolver: ",
    priority: "urgent",
    tags: ["urgente"],
    checklists: ["Diagnosticar bloqueio", "Executar ação corretiva", "Notificar envolvidos"],
    myDay: true,
  },
];

export function NewTaskModal({
  open,
  onOpenChange,
  storeId,
  onTaskCreated,
  defaultMyDay = false,
  initialDueDate = "",
  initialStageKey = "todo",
  initialProjectId = null,
  stages = [],
  resources,
  projectsCatalog = [],
  labelsCatalog = [],
  savedTemplates = [],
  onLabelsCatalogUpdated,
  initialCustomerName = "",
  initialCustomerAvatarUrl = null,
  initialCustomerId = null,
  initialEntityCode = "",
  initialContextType = "general",
}: NewTaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [stageKey, setStageKey] = useState<string>(initialStageKey || "todo");
  const [projectId, setProjectId] = useState<string>(initialProjectId || "");
  const [startDate, setStartDate] = useState("");
  const [dueDateTime, setDueDateTime] = useState(initialDueDate ? `${initialDueDate}T18:00` : "");
  const [expiresAt, setExpiresAt] = useState("");
  const [cardCover, setCardCover] = useState<TaskCardCover | null>(null);
  const [location, setLocation] = useState<TaskLocationData | null>(null);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [crmLeadId, setCrmLeadId] = useState<string>("");
  const [selectedLeadOpt, setSelectedLeadOpt] = useState<SearchableOption | null>(null);
  const [customerId, setCustomerId] = useState<string>(initialCustomerId || "");
  const [selectedCustomerOpt, setSelectedCustomerOpt] = useState<SearchableOption | null>(
    initialCustomerId && initialCustomerName
      ? { value: initialCustomerId, label: initialCustomerName }
      : null,
  );
  const [leadCache, setLeadCache] = useState<Record<string, SearchableOption>>({});
  const [customerCache, setCustomerCache] = useState<Record<string, SearchableOption>>({});
  const [contextType, setContextType] = useState<TaskContextType>(initialContextType);
  const [contextLabel, setContextLabel] = useState(initialEntityCode);
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [assignedSector, setAssignedSector] = useState<SacFunctionRoleKey>("customer_success");
  const [recurrence, setRecurrence] = useState<"none" | "daily" | "weekly" | "monthly" | "weekdays">("none");
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(0);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [isMyDay, setIsMyDay] = useState(defaultMyDay);
  const [checklists, setChecklists] = useState<string[]>([]);
  const [newChecklistInput, setNewChecklistInput] = useState("");
  const [attachments, setAttachments] = useState<TaskAttachmentItem[]>([]);
  const [links, setLinks] = useState<TaskLinkItem[]>([]);
  const [linkedDocuments, setLinkedDocuments] = useState<TaskLinkedDocument[]>([]);
  const [quickDocuments, setQuickDocuments] = useState<TaskQuickDocument[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const visibleStages = stages.length > 0
    ? stages.filter((s) => s.is_visible !== false)
    : [
        { stage_key: "todo", title: "A Fazer", purpose: "inbox" as const, color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
        { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress" as const, color: "var(--primary)", sort_order: 1, is_visible: true },
        { stage_key: "review", title: "Em Revisão", purpose: "review" as const, color: "var(--warning)", sort_order: 2, is_visible: true },
        { stage_key: "done", title: "Concluído", purpose: "won" as const, color: "var(--success)", sort_order: 3, is_visible: true },
      ];

  useEffect(() => {
    if (open) {
      setIsMyDay(defaultMyDay);
      setDueDateTime(
        initialDueDate
          ? initialDueDate.includes("T")
            ? initialDueDate.slice(0, 16)
            : `${initialDueDate}T18:00`
          : "",
      );
      setStageKey(initialStageKey || visibleStages[0]?.stage_key || "todo");
      setProjectId(initialProjectId || "");
    }
  }, [open, defaultMyDay, initialDueDate, initialStageKey, initialProjectId]);

  const searchLeads = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      if (!storeId) return [];
      const rows = await searchTaskLinkableEntities({
        data: { store_id: storeId, kind: "lead", query, limit: 25 },
      });
      setLeadCache((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.value] = r;
        return next;
      });
      return rows;
    },
    [storeId],
  );

  const searchCustomers = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      if (!storeId) return [];
      const rows = await searchTaskLinkableEntities({
        data: { store_id: storeId, kind: "customer", query, limit: 25 },
      });
      setCustomerCache((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.value] = r;
        return next;
      });
      return rows;
    },
    [storeId],
  );

  const reset = () => {
    setTitle("");
    setDescription("");
    setPriority("medium");
    setStageKey(initialStageKey || "todo");
    setProjectId(initialProjectId || "");
    setStartDate("");
    setDueDateTime("");
    setExpiresAt("");
    setCardCover(null);
    setLocation(null);
    setLabelIds([]);
    setAssigneeIds([]);
    setCrmLeadId("");
    setSelectedLeadOpt(null);
    setCustomerId(initialCustomerId || "");
    setSelectedCustomerOpt(
      initialCustomerId && initialCustomerName
        ? { value: initialCustomerId, label: initialCustomerName }
        : null,
    );
    setContextType(initialContextType);
    setContextLabel(initialEntityCode);
    setCustomerName(initialCustomerName);
    setAssignedSector("customer_success");
    setRecurrence("none");
    setEstimatedMinutes(0);
    setTags([]);
    setChecklists([]);
    setAttachments([]);
    setLinks([]);
    setLinkedDocuments([]);
    setQuickDocuments([]);
    setTagInput("");
    setNewChecklistInput("");
    setIsMyDay(defaultMyDay);
  };

  const handleAddChecklist = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newChecklistInput.trim()) return;
    setChecklists((prev) => [...prev, newChecklistInput.trim()]);
    setNewChecklistInput("");
  };

  const handleMoveChecklist = (index: number, dir: "up" | "down") => {
    const target = dir === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= checklists.length) return;
    setChecklists((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveChecklist = (index: number) => {
    setChecklists((prev) => prev.filter((_, i) => i !== index));
  };

  const handleToggleAssignee = (memberId: string) => {
    setAssigneeIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    );
  };

  const handleAddTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed || tags.includes(trimmed)) return;
    setTags((prev) => [...prev, trimmed]);
    setTagInput("");
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      toast.error("Informe o título da tarefa");
      return;
    }

    try {
      setSubmitting(true);
      const selectedStage = visibleStages.find((s) => s.stage_key === stageKey);
      const resolvedStatus = resolveCanonicalStatusForPhase(stageKey, selectedStage?.purpose);
      const traceHash =
        customerName.trim() || contextLabel.trim()
          ? buildCompositeTraceHash({
              customerId: customerId || initialCustomerId || customerName.trim(),
              entityType: contextType === "group_tour" ? "trip" : (contextType as any),
              entityIdOrCode: contextLabel.trim() || null,
            })
          : null;
      const autoTags = Array.from(
        new Set([...tags, ...(traceHash ? [traceHash.split(" · ")[0]] : [])]),
      );

      await createWorkspaceTask({
        data: {
          store_id: storeId,
          title: title.trim(),
          description: description.trim() || undefined,
          priority,
          status: resolvedStatus,
          kanban_column_id: stageKey,
          project_id: projectId || null,
          start_date: startDate ? new Date(`${startDate}T09:00:00`).toISOString() : null,
          due_date: dueDateTime ? new Date(dueDateTime).toISOString() : null,
          expires_at: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
          label_ids: labelIds,
          card_cover: cardCover,
          location,
          assigned_to_profile_id: assigneeIds[0] || null,
          assignee_ids: assigneeIds,
          crm_lead_id: crmLeadId || null,
          customer_id: customerId || null,
          context_type: contextType,
          context_id: crmLeadId || customerId || initialCustomerId || undefined,
          context_label:
            [customerName.trim(), contextLabel.trim(), traceHash].filter(Boolean).join(" · ") || undefined,
          tags: autoTags,
          is_my_day: isMyDay,
          recurrence,
          estimated_minutes: estimatedMinutes,
          checklists: checklists.length > 0 ? checklists : undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
          custom_fields: {
            customer_id: customerId || initialCustomerId || null,
            customer_name: customerName.trim() || null,
            customer_avatar_url: initialCustomerAvatarUrl || null,
            crm_lead_id: crmLeadId || null,
            entity_code: contextLabel.trim() || null,
            trace_hash: traceHash,
            assigned_sector: assignedSector,
            attachments,
            links,
            linked_documents: linkedDocuments,
            quick_documents: quickDocuments,
            quick_doc_html: quickDocuments[0]?.html || "",
          },
        },
      });

      toast.success("Tarefa criada com sucesso");
      reset();
      onOpenChange(false);
      onTaskCreated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar tarefa");
    } finally {
      setSubmitting(false);
    }
  };

  const staffList = resources?.staff || [];

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <SheetContent
        side="right"
        size="2xl"
        className="border-l p-0 gap-0 flex flex-col h-full overflow-hidden bg-card overscroll-contain max-sm:inset-0 max-sm:h-dvh max-sm:rounded-none"
      >
        {/* Header com folga pr-16 e safe-area (zero colisão com botão <X>) */}
        <SheetHeader className="pl-6 pr-16 pt-5 pt-safe-modal pb-4 border-b border-border/60 bg-background shrink-0 space-y-0">
          <div className="flex items-center justify-between gap-3">
            <SheetTitle className="text-base font-semibold text-foreground truncate">
              Nova Tarefa
            </SheetTitle>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsMyDay((v) => !v)}
              aria-pressed={isMyDay}
              title={isMyDay ? "Remover de Meu Dia" : "Adicionar ao Meu Dia"}
              className={cn(
                "shrink-0 text-xs font-semibold",
                isMyDay
                  ? "bg-warning/15 border-warning/40 text-warning-strong hover:bg-warning/20"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Star className={cn("size-3.5", isMyDay && "fill-warning text-warning-strong")} />
              <span>Meu Dia</span>
            </Button>
          </div>
        </SheetHeader>

        {/* Dossiê em 2 Colunas com Scroll Interno Independente por Coluna */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden overscroll-contain scrollbar-waesy"
        >
          {/* Coluna Esquerda: Conteúdo Principal, Checklist, Mídias, Links e Documentos */}
          <div className="w-full lg:w-7/12 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overscroll-contain scrollbar-waesy px-6 py-5 pb-8 space-y-6 lg:border-r lg:border-border/60">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                Modelos:
              </span>
              {savedTemplates.length > 0 && (
                <div className="w-full flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-2xs font-semibold uppercase tracking-wider text-primary mr-1">
                    Salvos da Loja:
                  </span>
                  {savedTemplates.slice(0, 6).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={submitting}
                      onClick={async () => {
                        setSubmitting(true);
                        try {
                          await createTaskFromTemplate({
                            data: {
                              store_id: storeId,
                              template_task_id: tpl.id,
                              project_id: projectId || null,
                              target_stage_key: stageKey || "todo",
                              due_date: dueDateTime ? new Date(dueDateTime).toISOString() : null,
                            },
                          });
                          toast.success(`Tarefa criada a partir do modelo "${tpl.title}"`);
                          reset();
                          onOpenChange(false);
                          onTaskCreated();
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao usar modelo salvo");
                        } finally {
                          setSubmitting(false);
                        }
                      }}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/15 text-xs font-semibold text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {tpl.title}
                    </button>
                  ))}
                </div>
              )}

              {QUICK_TASK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    if (!title.trim()) setTitle(tpl.titlePrefix);
                    setPriority(tpl.priority);
                    setTags((prev) => Array.from(new Set([...prev, ...tpl.tags])));
                    setChecklists((prev) => (prev.length === 0 ? [...tpl.checklists] : prev));
                    if (tpl.myDay) setIsMyDay(true);
                    toast.success(`Modelo "${tpl.label}" aplicado`);
                  }}
                  className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg border border-border/70 bg-background hover:bg-muted/60 text-2xs font-medium text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="new-task-title" className="text-xs font-semibold text-foreground">
                  Título *
                </label>
                <Input
                  id="new-task-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Emitir voucher aéreo e validar seguro viagem"
                  className="h-11 min-h-11 rounded-lg text-sm font-medium"
                  autoFocus
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-task-desc" className="text-xs font-semibold text-foreground">
                  Descrição e Instruções
                </label>
                <Textarea
                  id="new-task-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Escopo, critérios de aceite ou observações para a equipe..."
                  className="min-h-24 rounded-lg text-xs resize-y"
                />
              </div>
            </div>

            {/* Checklist Reordenável */}
            <div className="space-y-3 pt-4 border-t border-border/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <CheckSquare className="size-4 text-primary" />
                  <span>Checklist de Subtarefas</span>
                </span>
                {checklists.length > 0 && (
                  <span className="text-xs font-mono text-muted-foreground tabular-nums">
                    {checklists.length} {checklists.length === 1 ? "item" : "itens"}
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  value={newChecklistInput}
                  onChange={(e) => setNewChecklistInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddChecklist();
                    }
                  }}
                  placeholder="Digite uma subtarefa e pressione Enter..."
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddChecklist()}
                  disabled={!newChecklistInput.trim()}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs shrink-0 cursor-pointer"
                >
                  Adicionar
                </Button>
              </div>

              {checklists.length > 0 && (
                <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                  {checklists.map((item, idx) => (
                    <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="size-5 rounded bg-muted flex items-center justify-center font-mono text-2xs text-muted-foreground shrink-0">
                          {idx + 1}
                        </span>
                        <span className="truncate text-foreground">{item}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveChecklist(idx, "up")}
                          aria-label="Mover item para cima"
                          className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === checklists.length - 1}
                          onClick={() => handleMoveChecklist(idx, "down")}
                          aria-label="Mover item para baixo"
                          className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveChecklist(idx)}
                          aria-label={`Remover ${item}`}
                          className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Mídias & Anexos (Upload Multi-Arquivo com Preview Inline) */}
            <div className="pt-4 border-t border-border/50">
              <TaskMediaAttachmentsPanel
                storeId={storeId}
                attachments={attachments}
                onChange={setAttachments}
                disabled={submitting}
                compact
              />
            </div>

            {/* Links de Referência */}
            <div className="pt-4 border-t border-border/50">
              <TaskReferenceLinksPanel
                links={links}
                onChange={setLinks}
                disabled={submitting}
              />
            </div>

            {/* Documentos Vinculados & Documento Rápido */}
            <div className="pt-4 border-t border-border/50">
              <TaskDocumentsPanel
                linkedDocuments={linkedDocuments}
                quickDocuments={quickDocuments}
                availableDocuments={resources?.documents || []}
                onChangeLinked={setLinkedDocuments}
                onChangeQuickDocs={setQuickDocuments}
                disabled={submitting}
              />
            </div>
          </div>

          {/* Coluna Direita: Metadados Planos com Scroll Interno Independente */}
          <div className="w-full lg:w-5/12 min-w-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overscroll-contain scrollbar-waesy px-6 py-5 pb-8 divide-y divide-border/50 bg-muted/10">
            {/* Fase do Pipe & Prioridade */}
            <div className="pb-4 space-y-4">
              <div className="space-y-1">
                <label htmlFor="new-task-phase" className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <Layers className="size-3.5 text-muted-foreground" />
                  <span>Fase Inicial do Pipe</span>
                </label>
                <select
                  id="new-task-phase"
                  value={stageKey}
                  onChange={(e) => setStageKey(e.target.value)}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {visibleStages.map((st) => (
                    <option key={st.stage_key} value={st.stage_key}>
                      {st.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-foreground block">Prioridade</span>
                <div className="grid grid-cols-2 gap-2">
                  {(["urgent", "high", "medium", "low"] as TaskPriority[]).map((p) => {
                    const cfg = PRIORITY_CONFIG[p];
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={cn(
                          "h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          priority === p
                            ? `ring-1 ${cfg.ring}`
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <span className={cn("size-2 rounded-full", priority === p ? cfg.dot : "bg-current opacity-40")} />
                        <span>{cfg.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Múltiplos Responsáveis */}
            <div className="py-4 space-y-2">
              <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                <Users className="size-3.5 text-muted-foreground" />
                <span>Responsáveis ({assigneeIds.length})</span>
              </span>
              {staffList.length === 0 ? (
                <p className="text-2xs text-muted-foreground">
                  Nenhum membro adicional cadastrado neste workspace.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {staffList.map((member) => {
                    const active = assigneeIds.includes(member.id);
                    return (
                      <Button
                        key={member.id}
                        type="button"
                        variant={active ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => handleToggleAssignee(member.id)}
                        aria-pressed={active}
                        className={cn(
                          "px-3 rounded-lg text-xs font-medium gap-2",
                          active && "border-primary text-primary bg-primary/10 hover:bg-primary/15",
                        )}
                      >
                        <span className="size-5 rounded-full bg-muted/80 text-foreground text-3xs font-bold inline-flex items-center justify-center shrink-0 overflow-hidden">
                          {member.avatar_url ? (
                            <img src={member.avatar_url} alt={member.full_name} className="size-full object-cover" />
                          ) : (
                            member.full_name.slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <span className="truncate max-w-32">{member.full_name.split(" ")[0]}</span>
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Datas: Início + Entrega com Hora + Validade/Expiração + Recorrência + Estimativa */}
            <div className="py-4 space-y-3">
              {/* Projeto, Capa/Cor, Etiquetas e Localização */}
              <div className="space-y-2 pb-2 border-b border-border/50">
                {(projectsCatalog.length > 0 || (resources?.projects?.length || 0) > 0) && (
                  <div className="space-y-1">
                    <label htmlFor="new-task-project" className="text-xs font-semibold text-foreground flex items-center gap-1">
                      <FolderKanban className="size-3.5 text-muted-foreground" />
                      <span>Projeto</span>
                    </label>
                    <select
                      id="new-task-project"
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Sem projeto (Geral)</option>
                      {(projectsCatalog.length > 0 ? projectsCatalog : resources?.projects || []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant={cardCover ? "secondary" : "outline"}
                        size="sm"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-2xs font-medium gap-1 cursor-pointer"
                      >
                        <Palette className="size-3.5 text-primary" />
                        <span>{cardCover ? "Capa ativa" : "Capa / Cor"}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 p-4">
                      <TaskCardCoverPicker
                        storeId={storeId}
                        value={cardCover}
                        attachments={attachments}
                        onChange={setCardCover}
                      />
                    </PopoverContent>
                  </Popover>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant={labelIds.length > 0 ? "secondary" : "outline"}
                        size="sm"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-2xs font-medium gap-1 cursor-pointer"
                      >
                        <Tag className="size-3.5 text-primary" />
                        <span>{labelIds.length > 0 ? `${labelIds.length} label(s)` : "Etiquetas"}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 p-3">
                      <TaskLabelPicker
                        storeId={storeId}
                        availableLabels={labelsCatalog.length > 0 ? labelsCatalog : resources?.labels || []}
                        selectedLabelIds={labelIds}
                        onToggleLabel={(id) =>
                          setLabelIds((prev) =>
                            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                          )
                        }
                        onCatalogUpdated={(next) => onLabelsCatalogUpdated?.(next)}
                      />
                    </PopoverContent>
                  </Popover>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant={location ? "secondary" : "outline"}
                        size="sm"
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-2xs font-medium gap-1 cursor-pointer"
                      >
                        <MapPin className="size-3.5 text-primary" />
                        <span>{location ? "Local" : "Endereço"}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 p-4">
                      <TaskLocationPicker value={location} onChange={setLocation} />
                    </PopoverContent>
                  </Popover>
                </div>

                {labelIds.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {labelIds.map((id) => {
                      const catalog = labelsCatalog.length > 0 ? labelsCatalog : resources?.labels || [];
                      const lbl = catalog.find((l) => l.id === id);
                      if (!lbl) return null;
                      const lp = CARD_COLOR_PRESETS[lbl.color_token] || CARD_COLOR_PRESETS.primary;
                      return (
                        <span
                          key={lbl.id}
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-0 rounded-md border text-3xs font-semibold",
                            lp.labelPillClass,
                          )}
                        >
                          <span className={cn("size-1.5 rounded-full shrink-0", lp.dotClass)} />
                          <span>{lbl.name}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="new-task-start" className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Calendar className="size-3.5 text-muted-foreground" />
                  <span>Data de Início</span>
                </label>
                <Input
                  id="new-task-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="new-task-due" className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Calendar className="size-3.5 text-muted-foreground" />
                    <span>Entrega (Data e Hora)</span>
                  </label>
                  <Input
                    id="new-task-due"
                    type="datetime-local"
                    value={dueDateTime}
                    onChange={(e) => setDueDateTime(e.target.value)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="new-task-exp" className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <ShieldAlert className="size-3.5 text-muted-foreground" />
                    <span>Validade / Expiração</span>
                  </label>
                  <Input
                    id="new-task-exp"
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="new-task-rec" className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Repeat className="size-3.5 text-muted-foreground" />
                    <span>Recorrência</span>
                  </label>
                  <select
                    id="new-task-rec"
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as any)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="none">Única</option>
                    <option value="daily">Diária</option>
                    <option value="weekdays">Dias úteis</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-task-est" className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Clock className="size-3.5 text-muted-foreground" />
                    <span>Estimativa (min)</span>
                  </label>
                  <Input
                    id="new-task-est"
                    type="number"
                    min={0}
                    step={5}
                    value={estimatedMinutes || ""}
                    onChange={(e) => setEstimatedMinutes(parseInt(e.target.value, 10) || 0)}
                    placeholder="Ex: 30"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Vínculo CRM / Cliente / Operação Multi-Nicho */}
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <Briefcase className="size-3.5 text-muted-foreground" />
                  <span>Vínculo Operacional</span>
                </span>
                <span className="text-2xs text-muted-foreground font-mono">
                  {customerName.trim() || contextLabel.trim()
                    ? buildCompositeTraceHash({
                        customerId: customerId || initialCustomerId || customerName.trim(),
                        entityType: contextType === "group_tour" ? "trip" : (contextType as any),
                        entityIdOrCode: contextLabel.trim() || null,
                      })
                    : "#WZY-SYNC"}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-2xs font-medium text-muted-foreground block">
                  Lead / Oportunidade CRM
                </span>
                <SearchableSelect
                  value={crmLeadId}
                  onChange={(id) => {
                    setCrmLeadId(id);
                    if (!id) {
                      setSelectedLeadOpt(null);
                      return;
                    }
                    const cached = leadCache[id];
                    const fromRes = resources?.leads?.find((l) => l.id === id);
                    const opt: SearchableOption | null =
                      cached ||
                      (fromRes
                        ? {
                            value: fromRes.id,
                            label: fromRes.full_name,
                            sublabel: fromRes.destination || undefined,
                          }
                        : null);
                    setSelectedLeadOpt(opt);
                    if (opt) {
                      setContextType("lead");
                      if (!customerName.trim()) setCustomerName(opt.label);
                    }
                  }}
                  onSearch={searchLeads}
                  selectedOptionFallback={
                    selectedLeadOpt ||
                    (() => {
                      const found = resources?.leads?.find((l) => l.id === crmLeadId);
                      return found
                        ? { value: found.id, label: found.full_name, sublabel: found.destination || undefined }
                        : null;
                    })()
                  }
                  placeholder="Sem lead vinculado"
                  searchPlaceholder="Buscar lead por nome ou destino..."
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-1">
                <span className="text-2xs font-medium text-muted-foreground block">
                  Cliente Cadastrado
                </span>
                <SearchableSelect
                  value={customerId}
                  onChange={(id) => {
                    setCustomerId(id);
                    if (!id) {
                      setSelectedCustomerOpt(null);
                      return;
                    }
                    const cached = customerCache[id];
                    const fromRes = resources?.customers?.find((c) => c.id === id);
                    const opt: SearchableOption | null =
                      cached ||
                      (fromRes
                        ? {
                            value: fromRes.id,
                            label: fromRes.full_name,
                            sublabel: fromRes.phone || undefined,
                          }
                        : null);
                    setSelectedCustomerOpt(opt);
                    if (opt) setCustomerName(opt.label);
                  }}
                  onSearch={searchCustomers}
                  selectedOptionFallback={
                    selectedCustomerOpt ||
                    (() => {
                      const found = resources?.customers?.find((c) => c.id === customerId);
                      return found
                        ? { value: found.id, label: found.full_name, sublabel: found.phone || undefined }
                        : null;
                    })()
                  }
                  placeholder="Selecionar cliente..."
                  searchPlaceholder="Buscar cliente por nome ou telefone..."
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label className="text-2xs font-medium text-muted-foreground">Nome do Cliente</label>
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Opcional"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-2xs font-medium text-muted-foreground">Setor</label>
                  <select
                    value={assignedSector}
                    onChange={(e) => setAssignedSector(e.target.value as SacFunctionRoleKey)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {SAC_FUNCTION_ROLES.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-2xs font-medium text-muted-foreground">Contexto</label>
                  <select
                    value={contextType}
                    onChange={(e) => setContextType(e.target.value as TaskContextType)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {(Object.entries(CONTEXT_TYPE_LABELS) as [TaskContextType, string][]).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-2xs font-medium text-muted-foreground">Código / Referência</label>
                  <Input
                    value={contextLabel}
                    onChange={(e) => setContextLabel(e.target.value)}
                    placeholder="PNR, PED, CTR..."
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Tags Coloridas por Token */}
            <div className="pt-4 space-y-2">
              <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                <Tag className="size-3.5 text-muted-foreground" />
                <span>Etiquetas</span>
              </span>
              <div className="flex gap-2">
                <Input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    }
                  }}
                  placeholder="Nova etiqueta..."
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddTag(tagInput)}
                  disabled={!tagInput.trim()}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs shrink-0 cursor-pointer"
                >
                  +Tag
                </Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {COMMON_TAGS.map((ct) => (
                  <button
                    key={ct}
                    type="button"
                    onClick={() => (tags.includes(ct) ? handleRemoveTag(ct) : handleAddTag(ct))}
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-md text-2xs font-medium border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      tags.includes(ct)
                        ? resolveTagTokenClasses(ct)
                        : "bg-background text-muted-foreground border-border/70 hover:text-foreground",
                    )}
                  >
                    {ct}
                  </button>
                ))}
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {tags.map((tag) => (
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
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remover tag ${tag}`}
                        className="hover:opacity-70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer Fixo */}
        <SheetFooter className="px-6 py-4 pb-safe border-t border-border/60 bg-background flex flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-2xs text-muted-foreground font-mono tabular-nums flex flex-wrap gap-2">
            {checklists.length > 0 && <span>{checklists.length} subtarefa(s)</span>}
            {attachments.length > 0 && <span>· {attachments.length} anexo(s)</span>}
            {links.length > 0 && <span>· {links.length} link(s)</span>}
            {linkedDocuments.length + quickDocuments.length > 0 && (
              <span>· {linkedDocuments.length + quickDocuments.length} doc(s)</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                reset();
                onOpenChange(false);
              }}
              disabled={submitting}
              className="h-11 min-h-11 sm:h-10 sm:min-h-0 px-4 rounded-lg text-xs cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={submitting || !title.trim()}
              className="h-11 min-h-11 sm:h-10 sm:min-h-0 px-6 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {submitting ? "Criando..." : "Criar Tarefa"}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
