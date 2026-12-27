import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import {
  LifeBuoy,
  Plus,
  MessageSquare,
  Clock,
  CheckCircle2,
  Send,
  Link as LinkIcon,
  Paperclip,
  ShieldCheck,
  Headphones,
  Kanban,
  Table2,
  ListTodo,
  ArrowRight,
  Pause,
  Play,
  Lock,
  Star,
  Inbox,
  AlertTriangle,
  SlidersHorizontal,
  BarChart3,
  Mail,
  Package,
  BookOpen,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/state/states";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TaskMediaAttachmentsPanel } from "@/components/tasks/task-media-and-links";
import type { TaskAttachmentItem } from "@/lib/tasks/pipe-engine";

import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getIdentity } from "@/services/identity.functions";
import {
  listSupportTickets,
  listSupportMacros,
  getSupportTicketDetails,
  createSupportTicket,
  addSupportTicketMessage,
  updateSupportTicketStatus,
  toggleSupportTicketSlaPause,
  submitSupportTicketCsat,
  linkSupportTicketToTask,
  computePausableSlaState,
  computeDualSlaState,
  listCustomerSuccessOnboardingSheet,
  listSupportInboundInquiries,
  type SupportTicketItem,
  type SupportMessageItem,
  type SupportMacroItem,
  type SupportInboundInquiryDTO,
  type TicketCategory,
  type TicketChannel,
  type TicketPriority,
  type TicketStatus,
  type CustomerSuccessSheetRowDTO,
} from "@/services/support-tickets.functions";
import { listStoreRmaRequests } from "@/services/rma.functions";
import {
  HELPDESK_CATEGORY_LABELS,
  HELPDESK_CHANNEL_LABELS,
  HELPDESK_PRIORITY_SLA_MINUTES,
  HELPDESK_STATUS_META,
  getCategoriesForNiche,
} from "@/lib/support/helpdesk-engine";
import {
  CustomerIdentityTagPill,
  SAC_FUNCTION_ROLES,
  type SacFunctionRoleKey,
} from "@/lib/entity-trace-hash";
import { CustomerSuccessOnboardingSheet } from "@/components/support/CustomerSuccessOnboardingSheet";
import { HelpdeskTriPaneWorkspace } from "@/components/support/HelpdeskTriPaneWorkspace";
import { SupportMacrosAndSupervisionSheet } from "@/components/support/support-macros-and-supervision-sheet";
import { SupportSubmoduleNavigation } from "@/components/support/SupportSubmoduleNavigation";
import { SupportKpiStrip, SupportDashboardPanel } from "@/components/support/SupportDashboardPanel";
import {
  SupportInboundFormsPanel,
  SupportRmaPanel,
  SupportKnowledgePanel,
} from "@/components/support/SupportKbAndFormsPanels";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { FullViewportKanban, type KanbanColumnDefinition } from "@/components/workspace/kanban/full-viewport-kanban";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/workspace/suporte")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Suporte & Helpdesk | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>): { ticketId?: string } => ({
    ticketId: typeof search.ticketId === "string" ? search.ticketId : undefined,
  }),
  loader: async ({ context }) => {
    try {
      const [store, identity] = await Promise.all([
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
        getIdentity(),
      ]);
      const storeId = store?.id || "";
      const [tickets, sheetRows, macros, kanbanStages] = await Promise.all([
        storeId ? listSupportTickets({ data: { store_id: storeId } }) : [],
        storeId ? listCustomerSuccessOnboardingSheet({ data: { store_id: storeId } }) : [],
        storeId ? listSupportMacros({ data: { store_id: storeId } }) : [],
        storeId ? listKanbanStages({ data: { storeId, module: "support_tickets" } }) : [],
      ]);
      return {
        store,
        currentUserId: identity?.id || null,
        currentUserName: identity?.fullName || identity?.name || null,
        initialTickets: (tickets || []) as SupportTicketItem[],
        initialSheetRows: (sheetRows || []) as CustomerSuccessSheetRowDTO[],
        initialMacros: (macros || []) as SupportMacroItem[],
        initialKanbanStages: (kanbanStages || []) as KanbanStageDTO[],
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.suporte] Unhandled loader error:", err);
      return {
        store: null,
        currentUserId: null,
        currentUserName: null,
        initialTickets: [] as SupportTicketItem[],
        initialSheetRows: [] as CustomerSuccessSheetRowDTO[],
        initialMacros: [] as SupportMacroItem[],
        initialKanbanStages: [] as KanbanStageDTO[],
        loadError: err?.message || "Não foi possível carregar os chamados de Suporte e Helpdesk.",
      };
    }
  },
  component: WorkspaceSupportPage,
});

function WorkspaceSupportPage() {
  const {
    store,
    currentUserId,
    currentUserName,
    initialTickets,
    initialSheetRows,
    initialMacros,
    initialKanbanStages = [],
    loadError,
  } = (Route.useLoaderData as any)() || {};
  const router = useRouter();
  const routeSearch = (Route.useSearch as any)?.() || {};
  const storeId = store?.id || "";
  const storeName = store?.name || "Suporte";
  const categoryOptions = useMemo(
    () => getCategoriesForNiche(store?.segment || store?.niche || null),
    [store?.segment, store?.niche],
  );

  const [tickets, setTickets] = useState<SupportTicketItem[]>(initialTickets || []);
  const [sheetRows, setSheetRows] = useState<CustomerSuccessSheetRowDTO[]>(initialSheetRows || []);
  const [macros, setMacros] = useState<SupportMacroItem[]>(initialMacros || []);
  const [supportStages, setSupportStages] = useState<KanbanStageDTO[]>(initialKanbanStages || []);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [macrosSheetOpen, setMacrosSheetOpen] = useState(false);
  const [operationMode, setOperationMode] = useState<
    "inbox_tri_pane" | "pepinos_kanban" | "cs_sheet" | "dashboard" | "forms" | "rma" | "kb"
  >("inbox_tri_pane");
  const [inquiries, setInquiries] = useState<SupportInboundInquiryDTO[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [inquiriesError, setInquiriesError] = useState<string | null>(null);
  const [rmaRows, setRmaRows] = useState<any[]>([]);
  const [rmaLoading, setRmaLoading] = useState(false);
  const [rmaError, setRmaError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<"all" | SacFunctionRoleKey>("all");
  const [activeTab, setActiveTab] = useState<"all" | "open" | "in_progress" | "waiting_customer" | "resolved">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);

  // Novo Ticket Sheet
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<TicketCategory>(categoryOptions[0]?.value || "other");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [channel, setChannel] = useState<TicketChannel>("web_portal");
  const [message, setMessage] = useState("");
  const [linkType, setLinkType] = useState<"none" | "tour" | "order" | "customer">("none");
  const [linkRef, setLinkRef] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [newAttachments, setNewAttachments] = useState<TaskAttachmentItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Detalhe / Thread Drawer (usado no modo Kanban SAC)
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(null);
  const [threadMessages, setThreadMessages] = useState<SupportMessageItem[]>([]);
  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [togglingSla, setTogglingSla] = useState(false);
  const [linkingTask, setLinkingTask] = useState(false);
  const [csatDraftScore, setCsatDraftScore] = useState<number>(5);
  const [csatDraftComment, setCsatDraftComment] = useState("");
  const [savingCsat, setSavingCsat] = useState(false);

  const reloadTickets = async () => {
    if (!storeId) return;
    try {
      const [data, updatedSheet] = await Promise.all([
        listSupportTickets({ data: { store_id: storeId } }),
        listCustomerSuccessOnboardingSheet({ data: { store_id: storeId } }),
      ]);
      setTickets(data);
      setSheetRows(updatedSheet);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar chamados");
    }
  };

  const reloadInquiries = async () => {
    if (!storeId) return;
    setInquiriesLoading(true);
    setInquiriesError(null);
    try {
      const rows = await listSupportInboundInquiries({ data: { store_id: storeId } });
      setInquiries(rows || []);
    } catch (err: any) {
      setInquiriesError(err?.message || "Erro ao carregar solicitações de formulário.");
    } finally {
      setInquiriesLoading(false);
    }
  };

  const reloadRmas = async () => {
    if (!storeId) return;
    setRmaLoading(true);
    setRmaError(null);
    try {
      const rows = await listStoreRmaRequests({ data: { storeId } });
      setRmaRows(rows || []);
    } catch (err: any) {
      setRmaError(err?.message || "Erro ao carregar trocas e devoluções.");
    } finally {
      setRmaLoading(false);
    }
  };

  useEffect(() => {
    if (!storeId) return;
    if (operationMode === "forms" || operationMode === "dashboard") {
      void reloadInquiries();
    }
    if (operationMode === "rma" || operationMode === "dashboard") {
      void reloadRmas();
    }
  }, [operationMode, storeId]);

  useEffect(() => {
    const deepTicketId = routeSearch?.ticketId;
    if (deepTicketId && storeId && selectedTicketId !== deepTicketId) {
      setOperationMode("pepinos_kanban");
      void handleOpenTicketDetails(deepTicketId);
    }
  }, [routeSearch?.ticketId, storeId]);

  const handleQuickCreateTaskFromTicket = async (t: SupportTicketItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!storeId) return;
    try {
      const res = await linkSupportTicketToTask({
        data: {
          ticket_id: t.id,
          title: `Resolver SAC ${t.ticket_code || `#${t.ticket_number}`}: ${t.subject}`,
          priority: t.priority === "urgent" ? "urgent" : t.priority === "high" ? "high" : "medium",
          assigned_sector: (t.sac_function_role as SacFunctionRoleKey) || "sac_pepinos",
          assignee_id: t.assigned_to_profile_id || null,
        },
      });
      toast.success(`Tarefa ${res.task.task_code} vinculada ao chamado no Pipe de Tarefas`);
      await reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar tarefa vinculada");
    }
  };

  const handleQuickMoveTicketStatus = async (t: SupportTicketItem, nextStatus: TicketStatus, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await updateSupportTicketStatus({ data: { ticket_id: t.id, status: nextStatus } });
      setTickets((prev) => prev.map((item) => (item.id === t.id ? { ...item, status: nextStatus } : item)));
      toast.success("Status atualizado");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível mover chamado");
    }
  };

  const handleOpenTicketDetails = async (ticketId: string) => {
    try {
      setSelectedTicketId(ticketId);
      setActiveTicket(null);
      setThreadMessages([]);
      const data = await getSupportTicketDetails({ data: { ticket_id: ticketId, store_id: storeId } });
      setActiveTicket(data.ticket);
      setThreadMessages(data.messages);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar chamado");
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return toast.error("Informe o assunto do chamado");
    if (!message.trim()) return toast.error("Descreva a solicitação");

    try {
      setSubmitting(true);
      const slaCfg = HELPDESK_PRIORITY_SLA_MINUTES[priority] || HELPDESK_PRIORITY_SLA_MINUTES.normal;
      await createSupportTicket({
        data: {
          store_id: storeId,
          subject: subject.trim(),
          category,
          priority,
          channel,
          initial_message: message.trim(),
          customer_name: customerName.trim() || undefined,
          customer_phone: customerPhone.trim() || undefined,
          order_id: linkType === "order" && linkRef.trim() ? linkRef.trim() : undefined,
          tour_id: linkType === "tour" && linkRef.trim() ? linkRef.trim() : undefined,
          customer_id: linkType === "customer" && linkRef.trim() ? linkRef.trim() : undefined,
          attachments: newAttachments.length > 0 ? newAttachments : undefined,
          sla_minutes: slaCfg.resolutionMinutes,
        },
      });

      toast.success("Chamado aberto com protocolo e prazo de atendimento");
      setNewModalOpen(false);
      setSubject("");
      setMessage("");
      setLinkType("none");
      setLinkRef("");
      setCustomerName("");
      setCustomerPhone("");
      setNewAttachments([]);
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao abrir chamado");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedTicketId) return;
    try {
      setSendingReply(true);
      const newMsg = await addSupportTicketMessage({
        data: { ticket_id: selectedTicketId, message: replyText.trim(), is_internal: isInternalNote },
      });
      setThreadMessages((prev) => [...prev, newMsg as any]);
      setReplyText("");
      toast.success(isInternalNote ? "Nota interna registrada" : "Resposta enviada");
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mensagem");
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleSlaPause = async () => {
    if (!activeTicket || !selectedTicketId) return;
    const shouldPause = !activeTicket.sla_paused_at;
    try {
      setTogglingSla(true);
      const updated = await toggleSupportTicketSlaPause({
        data: {
          ticket_id: selectedTicketId,
          pause: shouldPause,
          reason: shouldPause ? "Aguardando retorno do cliente" : undefined,
        },
      });
      setActiveTicket(updated);
      toast.success(shouldPause ? "Prazo pausado" : "Prazo retomado");
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alterar prazo de atendimento");
    } finally {
      setTogglingSla(false);
    }
  };

  const handleLinkTicketToTask = async () => {
    if (!activeTicket || !selectedTicketId) return;
    try {
      setLinkingTask(true);
      const res = await linkSupportTicketToTask({ data: { ticket_id: selectedTicketId } });
      setActiveTicket((prev) => (prev ? { ...prev, linked_task_id: res.linked_task_id } : prev));
      toast.success(`Tarefa ${res.task.task_code} vinculada`);
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao vincular tarefa");
    } finally {
      setLinkingTask(false);
    }
  };

  const handleSubmitCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    try {
      setSavingCsat(true);
      const updated = await submitSupportTicketCsat({
        data: { ticket_id: selectedTicketId, score: csatDraftScore, comment: csatDraftComment.trim() || undefined },
      });
      setActiveTicket(updated);
      setCsatDraftComment("");
      toast.success(`CSAT ${csatDraftScore}/5 registrado`);
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar CSAT");
    } finally {
      setSavingCsat(false);
    }
  };

  const handleUpdateStatus = async (status: TicketStatus) => {
    if (!selectedTicketId) return;
    try {
      await updateSupportTicketStatus({ data: { ticket_id: selectedTicketId, status } });
      toast.success("Status atualizado");
      if (activeTicket) setActiveTicket({ ...activeTicket, status });
      void reloadTickets();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar status");
    }
  };

  // Métricas reais de Helpdesk
  const metricsSummary = useMemo(() => {
    const openCount = tickets.filter((t) => t.status === "open").length;
    const inProgressCount = tickets.filter((t) => t.status === "in_progress").length;
    const waitingCount = tickets.filter((t) => t.status === "waiting_customer").length;
    const resolvedCount = tickets.filter((t) => t.status === "resolved" || t.status === "closed").length;
    const criticalSlaCount = tickets.filter(
      (t) => t.status !== "resolved" && t.status !== "closed" && computeDualSlaState(t).isCritical,
    ).length;
    const rated = tickets.filter((t) => typeof t.csat_score === "number" && t.csat_score > 0);
    const avgCsat =
      rated.length > 0
        ? (rated.reduce((acc, t) => acc + Number(t.csat_score || 0), 0) / rated.length).toFixed(1)
        : null;
    return { openCount, inProgressCount, waitingCount, resolvedCount, criticalSlaCount, avgCsat, ratedCount: rated.length };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (activeTab !== "all" && t.status !== activeTab) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (roleFilter !== "all" && t.sac_function_role !== roleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesSubject = t.subject.toLowerCase().includes(q);
        const matchesCode = t.ticket_code?.toLowerCase().includes(q) || String(t.ticket_number).includes(q);
        const matchesCustomer = t.customer_name?.toLowerCase().includes(q);
        const matchesHash = t.trace_hash?.toLowerCase().includes(q) || t.entity_trace_hash?.toLowerCase().includes(q);
        if (!matchesSubject && !matchesCode && !matchesCustomer && !matchesHash) return false;
      }
      return true;
    });
  }, [tickets, activeTab, categoryFilter, roleFilter, searchQuery]);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState title="Erro ao carregar suporte" description={loadError} onRetry={() => router.invalidate()} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-4 w-full px-0 sm:px-4 md:px-0",
        operationMode === "pepinos_kanban"
          ? "flex-1 min-h-0 sm:h-full sm:overflow-hidden pt-3 pb-3"
          : "flex-1 min-h-0 overflow-y-auto scrollbar-waesy pt-3 pb-8",
      )}
    >
      <SupportSubmoduleNavigation
        activeModule="tickets"
        openTicketsCount={metricsSummary.openCount + metricsSummary.inProgressCount}
        criticalSlaCount={metricsSummary.criticalSlaCount}
      />

      <SupportKpiStrip
        tickets={tickets}
        onFilterCritical={() => {
          setOperationMode("pepinos_kanban");
          setActiveTab("open");
        }}
      />

      {/* ── 0. Barra Silenciosa de Alternância de Modo ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
        <div className="overflow-x-auto scrollbar-none max-w-full"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <SegmentedControl
            size="sm"
            value={operationMode}
            onChange={(id) => setOperationMode(id as any)}
            options={[
              {
                id: "inbox_tri_pane",
                label: "Inbox",
                icon: <Inbox className="size-3.5" />,
                badge: tickets.length > 0 ? String(tickets.length) : undefined,
              },
              {
                id: "pepinos_kanban",
                label: "Kanban SAC",
                icon: <Kanban className="size-3.5" />,
              },
              {
                id: "cs_sheet",
                label: "Planilha CS",
                icon: <Table2 className="size-3.5" />,
                badge: sheetRows.length > 0 ? String(sheetRows.length) : undefined,
              },
              {
                id: "dashboard",
                label: "Dashboard",
                icon: <BarChart3 className="size-3.5" />,
              },
              {
                id: "forms",
                label: "Formulários",
                icon: <Mail className="size-3.5" />,
                badge: inquiries.length > 0 ? String(inquiries.length) : undefined,
              },
              {
                id: "rma",
                label: "Trocas & RMA",
                icon: <Package className="size-3.5" />,
                badge: rmaRows.length > 0 ? String(rmaRows.length) : undefined,
              },
              {
                id: "kb",
                label: "Base & FAQ",
                icon: <BookOpen className="size-3.5" />,
              },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMacrosSheetOpen(true)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
          >
            <SlidersHorizontal className="size-4 text-primary" />
            <span>Macros & Supervisão</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsDashboardOpen(true)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
          >
            <ShieldCheck className="size-4 text-primary" />
            <span>Métricas de Prazo</span>
            {metricsSummary.criticalSlaCount > 0 && (
              <span className="px-2 py-1 rounded bg-destructive/15 text-destructive font-mono text-xs">
                {metricsSummary.criticalSlaCount}
              </span>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setNewModalOpen(true)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
          >
            <Plus className="size-4" />
            <span>Novo Chamado</span>
          </Button>
        </div>
      </div>

      {/* ── 1. Inbox Tri-Painel de Helpdesk (Modo Principal) ── */}
      {operationMode === "inbox_tri_pane" && (
        <HelpdeskTriPaneWorkspace
          storeId={storeId}
          storeName={storeName}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          tickets={tickets}
          macros={macros}
          onTicketsChanged={reloadTickets}
          onNewTicketClick={() => setNewModalOpen(true)}
        />
      )}

      {/* ── 1B. Dashboard Consolidado ── */}
      {operationMode === "dashboard" && (
        <SupportDashboardPanel
          tickets={tickets}
          formsCount={inquiries.length}
          rmaCount={rmaRows.length}
        />
      )}

      {/* ── 1C. Solicitações de Formulários ── */}
      {operationMode === "forms" && (
        <SupportInboundFormsPanel
          storeId={storeId}
          inquiries={inquiries}
          loading={inquiriesLoading}
          error={inquiriesError}
          onRefresh={() => void reloadInquiries()}
          onTicketCreated={(ticketId) => {
            void reloadTickets();
            setOperationMode("pepinos_kanban");
            void handleOpenTicketDetails(ticketId);
          }}
        />
      )}

      {/* ── 1D. Trocas & Devoluções (RMA) ── */}
      {operationMode === "rma" && (
        <SupportRmaPanel
          rmaRows={rmaRows}
          loading={rmaLoading}
          error={rmaError}
          onRefresh={() => void reloadRmas()}
        />
      )}

      {/* ── 1E. Base de Conhecimento & FAQ ── */}
      {operationMode === "kb" && <SupportKnowledgePanel storeId={storeId} />}

      {/* ── 2A. Planilha Viva CS ── */}
      {operationMode === "cs_sheet" && (
        <CustomerSuccessOnboardingSheet
          storeId={storeId}
          rows={sheetRows}
          onRefresh={reloadTickets}
          onOpenNewTicketForRow={(row) => {
            setCustomerName(row.customer_name);
            setCustomerPhone(row.customer_phone || "");
            setCategory(row.entity_type === "trip" || row.entity_type === "dossier" ? "tourism" : "other");
            setLinkType(row.entity_type === "trip" || row.entity_type === "dossier" ? "tour" : row.entity_type === "order" ? "order" : "customer");
            setLinkRef(row.trip_id || row.entity_id);
            setSubject(`${row.entity_trace_hash} · ${row.title}`);
            setNewModalOpen(true);
          }}
        />
      )}

      {/* ── 2B. Modo Kanban de Resolução SAC ── */}
      {operationMode === "pepinos_kanban" && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 sm:h-full sm:overflow-hidden">
          <WorkspaceCanonicalToolbar
            tabs={[
              { id: "all", label: "Todos", icon: Headphones, count: tickets.length },
              { id: "open", label: "Abertos", icon: Clock, count: metricsSummary.openCount },
              { id: "in_progress", label: "Em Atendimento", icon: MessageSquare, count: metricsSummary.inProgressCount },
              { id: "waiting_customer", label: "Aguardando", icon: Pause, count: metricsSummary.waitingCount },
              { id: "resolved", label: "Resolvidos", icon: CheckCircle2, count: metricsSummary.resolvedCount },
            ]}
            activeTab={activeTab}
            onTabChange={(id) => setActiveTab(id as any)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Buscar por protocolo, assunto ou cliente..."
            filters={[
              {
                id: "category",
                label: "Motivo",
                value: categoryFilter,
                options: [
                  { label: "Todos os Motivos", value: "all" },
                  ...categoryOptions.map((o) => ({ label: o.label, value: o.value })),
                ],
                onChange: setCategoryFilter,
              },
              {
                id: "role",
                label: "Setor",
                value: roleFilter,
                options: [
                  { label: "Todos os Setores", value: "all" },
                  ...SAC_FUNCTION_ROLES.map((r) => ({ label: r.shortLabel, value: r.key })),
                ],
                onChange: (v) => setRoleFilter(v as any),
              },
            ]}
            onMetricsClick={() => setIsDashboardOpen(true)}
          />

          {(() => {
            const defaultSupportCols: { key: TicketStatus; title: string; color: string }[] = [
              { key: "open", title: "Abertos", color: "var(--warning)" },
              { key: "in_progress", title: "Em Atendimento", color: "var(--info)" },
              { key: "waiting_customer", title: "Aguardando Cliente", color: "var(--muted-foreground)" },
              { key: "resolved", title: "Resolvidos", color: "var(--success)" },
            ];
            const activeStageCols =
              supportStages.length > 0
                ? supportStages
                    .filter((s) => s.is_visible !== false)
                    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                    .map((s) => ({
                      key: (s.stage_key === "archived" ? "closed" : s.stage_key) as TicketStatus,
                      title: s.title,
                      color: s.color || "var(--primary)",
                    }))
                : defaultSupportCols;
            const knownTicketStatuses = new Set(activeStageCols.map((c) => c.key));

            const kanbanColumns: KanbanColumnDefinition<SupportTicketItem>[] = activeStageCols.map((col, colIdx) => {
              const colItems = filteredTickets.filter((t) =>
                col.key === "resolved"
                  ? t.status === "resolved" || (t.status === "closed" && !knownTicketStatuses.has("closed"))
                  : t.status === col.key || (colIdx === 0 && !knownTicketStatuses.has(t.status)),
              );
              return {
                id: col.key,
                title: col.title,
                color: col.color,
                items: colItems,
                emptyState: (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    Sem chamados nesta coluna.
                  </div>
                ),
                renderItem: (t) => {
                  const sla = computeDualSlaState(t);
                  return (
                    <div
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/waesy-kanban-id", t.id);
                        e.dataTransfer.setData("text/plain", t.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onClick={() => void handleOpenTicketDetails(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          void handleOpenTicketDetails(t.id);
                        }
                      }}
                      className="p-3 rounded-xl border border-border/70 bg-card hover:border-border transition-colors cursor-grab active:cursor-grabbing space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-primary">
                          {t.ticket_code || `#${t.ticket_number}`}
                        </span>
                        <Badge variant="outline" className={cn("text-xs font-mono", sla.resolution.toneClass)}>
                          {sla.resolution.label}
                        </Badge>
                      </div>

                      <p className="text-xs font-semibold text-foreground line-clamp-2">{t.subject}</p>

                      {(t.customer_name || t.trace_hash) && (
                        <CustomerIdentityTagPill
                          name={t.customer_name || "Cliente"}
                          avatarUrl={t.customer_avatar_url || null}
                          traceHash={t.trace_hash || null}
                          subtitle={t.entity_trace_hash || null}
                        />
                      )}

                      <div className="flex items-center justify-between gap-1 pt-2 border-t border-border/50">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={(e) => void handleQuickCreateTaskFromTicket(t, e)}
                          className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs gap-1"
                        >
                          <ListTodo className="size-3 text-primary" />
                          <span>+ Tarefa</span>
                        </Button>

                        {t.status === "open" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(e) => void handleQuickMoveTicketStatus(t, "in_progress", e)}
                            className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs text-info border-info/30 hover:bg-info/10 gap-1"
                          >
                            <span>Assumir</span>
                            <ArrowRight className="size-3" />
                          </Button>
                        )}
                        {(t.status === "in_progress" || t.status === "waiting_customer") && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(e) => void handleQuickMoveTicketStatus(t, "resolved", e)}
                            className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs text-success border-success/30 hover:bg-success/10 gap-1"
                          >
                            <CheckCircle2 className="size-3" />
                            <span>Resolver</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                },
              };
            });

            return (
              <FullViewportKanban
                fitViewport
                columns={kanbanColumns}
                onDropItem={(ticketId, targetStatus) => {
                  const found = tickets.find((item) => item.id === ticketId);
                  if (!found || found.status === targetStatus) return;
                  void updateSupportTicketStatus({
                    data: { ticket_id: found.id, status: targetStatus as TicketStatus },
                  })
                    .then(() => {
                      setTickets((prev) =>
                        prev.map((item) =>
                          item.id === found.id ? { ...item, status: targetStatus as TicketStatus } : item,
                        ),
                      );
                      toast.success("Status do chamado atualizado");
                    })
                    .catch((err: any) => {
                      toast.error(err?.message || "Não foi possível mover chamado");
                    });
                }}
              />
            );
          })()}
        </div>
      )}

      {/* ── 3. Painel de Métricas SLA & CSAT ── */}
      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Métricas de Suporte"
        description="Filas, prazos de resposta e resolução e avaliação de atendimento."
        contextualModule="suporte"
        metrics={[
          {
            id: "open",
            label: "Abertos",
            value: metricsSummary.openCount,
            icon: Clock,
          },
          {
            id: "in_progress",
            label: "Em Atendimento",
            value: metricsSummary.inProgressCount,
            icon: MessageSquare,
          },
          {
            id: "waiting",
            label: "Aguardando Cliente (Prazo Pausado)",
            value: metricsSummary.waitingCount,
            icon: Pause,
          },
          {
            id: "critical",
            label: "Prazo Crítico / Vencido",
            value: metricsSummary.criticalSlaCount,
            icon: AlertTriangle,
          },
          {
            id: "resolved",
            label: "Resolvidos",
            value: metricsSummary.resolvedCount,
            icon: CheckCircle2,
          },
          {
            id: "csat",
            label: "CSAT Médio",
            value: metricsSummary.avgCsat ? `${metricsSummary.avgCsat}/5` : "—",
            subtext: metricsSummary.ratedCount > 0 ? `${metricsSummary.ratedCount} avaliações` : "Sem avaliações",
            icon: Star,
          },
        ]}
      />

      {/* ── 4. Sheet Lateral de Novo Chamado ── */}
      <Sheet open={newModalOpen} onOpenChange={setNewModalOpen}>
        <SheetContent
          side="right"
          size="wide"
          className="sm:max-w-2xl w-full max-sm:h-dvh max-sm:inset-0 max-sm:rounded-none border-l p-0 overflow-y-auto no-scrollbar bg-card flex flex-col h-full"
        >
          <SheetHeader className="pl-6 pr-16 pt-5 pt-safe-modal pb-4 border-b border-border/60 bg-background">
            <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <LifeBuoy className="size-4 text-primary" />
              <span>Novo Chamado</span>
            </SheetTitle>
          </SheetHeader>

          <form onSubmit={handleCreateTicket} className="flex-1 flex flex-col justify-between p-0">
            <div className="flex-1 overflow-y-auto no-scrollbar px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="new-tk-cat" className="text-xs font-semibold text-foreground">
                    Motivo / Categoria
                  </label>
                  <select
                    id="new-tk-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TicketCategory)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {categoryOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-tk-prio" className="text-xs font-semibold text-foreground">
                    Prioridade e Prazo
                  </label>
                  <select
                    id="new-tk-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TicketPriority)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="urgent">Urgente (15m / 2h)</option>
                    <option value="high">Alta (1h / 4h)</option>
                    <option value="normal">Normal (4h / 24h)</option>
                    <option value="low">Baixa (8h / 48h)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-tk-chan" className="text-xs font-semibold text-foreground">
                    Canal de Origem
                  </label>
                  <select
                    id="new-tk-chan"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as TicketChannel)}
                    className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {(Object.entries(HELPDESK_CHANNEL_LABELS) as [TicketChannel, string][]).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-tk-subj" className="text-xs font-semibold text-foreground">
                  Assunto *
                </label>
                <Input
                  id="new-tk-subj"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ex: Solicitação de remarcação ou estorno"
                  className="h-11 min-h-11 sm:h-10 sm:min-h-0 text-xs rounded-lg"
                  required
                  autoFocus
                />
              </div>

              <div className="pt-3 border-t border-border/50 space-y-3">
                <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <LinkIcon className="size-3 text-primary" />
                  <span>Cliente e Vínculo Operacional</span>
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="new-tk-cust" className="text-xs text-muted-foreground">
                      Nome do Cliente
                    </label>
                    <Input
                      id="new-tk-cust"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Ex: João da Silva"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-tk-phone" className="text-xs text-muted-foreground">
                      WhatsApp / Telefone
                    </label>
                    <Input
                      id="new-tk-phone"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="(49) 99999-0000"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="new-tk-link-type" className="text-xs text-muted-foreground">
                      Entidade Vinculada
                    </label>
                    <select
                      id="new-tk-link-type"
                      value={linkType}
                      onChange={(e) => setLinkType(e.target.value as any)}
                      className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="none">Nenhum</option>
                      <option value="tour">Viagem / Pacote</option>
                      <option value="order">Pedido</option>
                      <option value="customer">Cliente</option>
                    </select>
                  </div>

                  {linkType !== "none" && (
                    <div className="space-y-1">
                      <label htmlFor="new-tk-link-ref" className="text-xs text-muted-foreground">
                        Código / Referência
                      </label>
                      <Input
                        id="new-tk-link-ref"
                        value={linkRef}
                        onChange={(e) => setLinkRef(e.target.value)}
                        placeholder="Código do registro"
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg font-mono"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-border/50">
                <TaskMediaAttachmentsPanel
                  storeId={storeId}
                  bucket="support-attachments"
                  compact
                  attachments={newAttachments}
                  onChange={setNewAttachments}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-tk-msg" className="text-xs font-semibold text-foreground">
                  Descrição Inicial *
                </label>
                <textarea
                  id="new-tk-msg"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Descreva o ocorrido ou solicitação..."
                  className="w-full h-28 p-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none leading-relaxed"
                  required
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border/60 bg-background flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewModalOpen(false)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submitting || !subject.trim() || !message.trim()}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold cursor-pointer"
              >
                {submitting ? "Abrindo..." : "Abrir Chamado"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* ── 5. Drawer de Thread Rápida (para visualização a partir do Kanban SAC) ── */}
      <Sheet open={Boolean(selectedTicketId)} onOpenChange={(open) => !open && setSelectedTicketId(null)}>
        <SheetContent
          side="right"
          size="wide"
          className="sm:max-w-3xl w-full max-sm:h-dvh max-sm:inset-0 max-sm:rounded-none border-l p-0 flex flex-col h-full bg-card"
        >
          <SheetHeader className="pl-6 pr-16 pt-4 pt-safe-modal pb-4 border-b border-border/60 bg-background">
            <SheetTitle className="text-base font-bold text-foreground flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-xs text-primary font-bold shrink-0">
                  {activeTicket?.ticket_code || `#${activeTicket?.ticket_number}`}
                </span>
                <span className="truncate">{activeTicket?.subject}</span>
              </div>
              {activeTicket && (
                <Badge variant="outline" className={cn("text-xs shrink-0", HELPDESK_STATUS_META[activeTicket.status]?.toneClass)}>
                  {HELPDESK_STATUS_META[activeTicket.status]?.label}
                </Badge>
              )}
            </SheetTitle>

            {activeTicket && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground font-mono text-xs">
                  <span>{HELPDESK_CATEGORY_LABELS[activeTicket.category] || activeTicket.category}</span>
                  {activeTicket.sla_due_at && (() => {
                    const sla = computePausableSlaState(activeTicket);
                    return (
                      <span className={cn("font-semibold", sla.isPaused ? "text-muted-foreground" : sla.isBreached ? "text-destructive" : "text-warning-strong")}>
                        {sla.isPaused ? "SLA Pausado" : "SLA Ativo"}
                      </span>
                    );
                  })()}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeTicket.status !== "resolved" && activeTicket.status !== "closed" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={togglingSla}
                      onClick={() => void handleToggleSlaPause()}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
                    >
                      {activeTicket.sla_paused_at ? <Play className="size-3" /> : <Pause className="size-3" />}
                      <span>{activeTicket.sla_paused_at ? "Retomar SLA" : "Pausar SLA"}</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={linkingTask}
                    onClick={() => void handleLinkTicketToTask()}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
                  >
                    <ListTodo className="size-3 text-primary" />
                    <span>{linkingTask ? "Vinculando..." : "Ticket ⇄ Tarefa"}</span>
                  </Button>

                  {activeTicket.status !== "resolved" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleUpdateStatus("resolved")}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold gap-1 rounded-lg text-success cursor-pointer"
                    >
                      <CheckCircle2 className="size-3" />
                      <span>Resolver</span>
                    </Button>
                  )}
                </div>
              </div>
            )}
          </SheetHeader>

          <div className="flex-1 overflow-y-auto no-scrollbar p-6 space-y-3">
            {threadMessages.map((m) => {
              const isInternal = Boolean(m.is_internal || m.message.startsWith("[NOTA INTERNA]"));
              return (
                <div
                  key={m.id}
                  className={cn(
                    "p-4 rounded-lg text-xs space-y-1 max-w-md border",
                    isInternal
                      ? "bg-warning/10 text-foreground border-warning/40 mx-auto"
                      : m.is_staff_reply
                        ? "bg-primary/10 text-foreground border-primary/20 ml-auto"
                        : "bg-muted/40 text-foreground border-border/60 mr-auto",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground font-mono">
                    <span className="inline-flex items-center gap-1">
                      {isInternal && <Lock className="size-3 text-warning-strong" />}
                      <span>{isInternal ? "Nota Interna (Equipe)" : m.is_staff_reply ? "Atendimento" : "Cliente"}</span>
                    </span>
                    <span>{new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {m.message.replace(/^\[NOTA INTERNA\]\s*/i, "")}
                  </p>
                  {m.attachment_url && (
                    <a
                      href={m.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary underline inline-flex items-center gap-1 pt-1"
                    >
                      <Paperclip className="size-3" />
                      <span>Ver Anexo</span>
                    </a>
                  )}
                </div>
              );
            })}

            {activeTicket && (activeTicket.status === "resolved" || activeTicket.status === "closed") && (
              <div className="mt-4 p-4 rounded-lg border border-border bg-muted/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Star className="size-4 text-warning-strong" />
                    <span>Pesquisa de Satisfação (CSAT)</span>
                  </span>
                  {activeTicket.csat_score && (
                    <Badge variant="secondary" className="font-mono text-xs">
                      Nota {activeTicket.csat_score}/5
                    </Badge>
                  )}
                </div>
                {activeTicket.csat_score ? (
                  <p className="text-xs text-muted-foreground">
                    {activeTicket.csat_comment || "Avaliação CSAT registrada."}
                  </p>
                ) : (
                  <form onSubmit={handleSubmitCsat} className="space-y-3">
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((score) => (
                        <Button
                          key={score}
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => setCsatDraftScore(score)}
                          aria-label={`Nota CSAT ${score} de 5`}
                          className={cn(
                            "text-xs font-bold",
                            csatDraftScore >= score
                              ? "border-warning bg-warning/15 text-warning-strong"
                              : "border-border bg-background text-muted-foreground",
                          )}
                        >
                          {score}
                        </Button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={csatDraftComment}
                        onChange={(e) => setCsatDraftComment(e.target.value)}
                        placeholder="Feedback sobre o atendimento (opcional)..."
                        className="h-11 rounded-lg text-xs flex-1"
                      />
                      <Button type="submit" disabled={savingCsat} className="h-11 px-4 rounded-lg text-xs font-semibold">
                        {savingCsat ? "Salvando..." : "Salvar CSAT"}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          <form onSubmit={handleSendReply} className="p-4 border-t border-border/60 bg-background space-y-2">
            <SegmentedControl
              size="sm"
              value={isInternalNote ? "internal" : "reply"}
              onChange={(val) => setIsInternalNote(val === "internal")}
              options={[
                { id: "reply", label: "Resposta ao Cliente" },
                { id: "internal", label: "Nota Interna", icon: <Lock className="size-3" /> },
              ]}
            />
            <div className="flex items-center gap-2">
              <Input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={isInternalNote ? "Nota interna da equipe..." : "Digite sua resposta..."}
                className="h-11 rounded-lg text-xs flex-1"
              />
              <Button
                type="submit"
                disabled={sendingReply || !replyText.trim()}
                aria-label="Enviar resposta"
                className="size-11 rounded-lg shrink-0 cursor-pointer"
              >
                <Send className="size-4" />
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
      <SupportMacrosAndSupervisionSheet
        open={macrosSheetOpen}
        onOpenChange={setMacrosSheetOpen}
        storeId={storeId}
        macros={macros}
        onMacrosChange={setMacros}
        activeTicket={activeTicket}
        onTicketUpdated={reloadTickets}
      />
      {storeId && (
        <KanbanColumnCustomizerModal
          open={isCustomizerOpen}
          onOpenChange={setIsCustomizerOpen}
          storeId={storeId}
          module="support_tickets"
          currentStages={supportStages}
          onStagesUpdated={(saved: any) => setSupportStages(saved)}
        />
      )}
    </div>
  );
}
