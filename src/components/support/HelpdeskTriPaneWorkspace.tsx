import React, { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Inbox,
  UserCheck,
  UserX,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Search,
  Send,
  Lock,
  Pause,
  Play,
  ListTodo,
  SlidersHorizontal,
  BookMarked,
  Paperclip,
  Headphones,
  ExternalLink,
  Copy,
  Star,
  Package,
  Plane,
  FileText,
  History,
  Plus,
  ChevronLeft,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { cn } from "@/lib/utils";
import { getBrowserClient } from "@/lib/supabase";
import { TaskMediaAttachmentsPanel } from "@/components/tasks/task-media-and-links";
import type { TaskAttachmentItem } from "@/lib/tasks/pipe-engine";
import { SAC_FUNCTION_ROLES, type SacFunctionRoleKey } from "@/lib/entity-trace-hash";
import {
  HELPDESK_CATEGORY_LABELS,
  HELPDESK_CHANNEL_LABELS,
  HELPDESK_PRIORITY_SLA_MINUTES,
  HELPDESK_STATUS_META,
  computeDualSlaState,
  formatTicketProtocol,
  interpolateSupportMacro,
  isInternalSupportMessage,
  type HelpdeskChannel,
  type HelpdeskStatus,
  type SupportMacroItem,
} from "@/lib/support/helpdesk-engine";
import {
  addSupportTicketMessage,
  assignSupportTicket,
  getSupportCustomerDossier,
  getSupportTicketDetails,
  linkSupportTicketToTask,
  submitSupportTicketCsat,
  suggestSupportReplyFromKb,
  toggleSupportTicketSlaPause,
  updateSupportTicketStatus,
  type SupportCustomerDossierDTO,
  type SupportMessageItem,
  type SupportTicketItem,
} from "@/services/support-tickets.functions";
import { sendTripProposalInTicketFn } from "@/services/travel-lifecycle.functions";

export type HelpdeskQueueKey =
  | "all"
  | "mine"
  | "unassigned"
  | "sla_critical"
  | "waiting_customer"
  | "resolved";

export interface HelpdeskTriPaneWorkspaceProps {
  storeId: string;
  storeName: string;
  currentUserId: string | null;
  currentUserName: string | null;
  tickets: SupportTicketItem[];
  macros: SupportMacroItem[];
  onTicketsChanged: () => void;
  onNewTicketClick: () => void;
}

export function HelpdeskTriPaneWorkspace({
  storeId,
  storeName,
  currentUserId,
  currentUserName,
  tickets,
  macros,
  onTicketsChanged,
  onNewTicketClick,
}: HelpdeskTriPaneWorkspaceProps) {
  const [activeQueue, setActiveQueue] = useState<HelpdeskQueueKey>("all");
  const [channelFilter, setChannelFilter] = useState<"all" | HelpdeskChannel>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(tickets[0]?.id || null);
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(null);
  const [threadMessages, setThreadMessages] = useState<SupportMessageItem[]>([]);
  const [linkedEmails, setLinkedEmails] = useState<any[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [dossier, setDossier] = useState<SupportCustomerDossierDTO | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Composer state
  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [replyAttachments, setReplyAttachments] = useState<TaskAttachmentItem[]>([]);
  const [showAttachPanel, setShowAttachPanel] = useState(false);
  const [showMacrosMenu, setShowMacrosMenu] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [loadingAiReply, setLoadingAiReply] = useState(false);
  const [showProposalForm, setShowProposalForm] = useState(false);
  const [proposalType, setProposalType] = useState<"cancellation_simulation" | "reaccommodation_offer" | "flight_alternative" | "extra_quote">("reaccommodation_offer");
  const [proposalTitle, setProposalTitle] = useState("");
  const [proposalAmount, setProposalAmount] = useState("");
  const [proposalSummary, setProposalSummary] = useState("");
  const [sendingProposal, setSendingProposal] = useState(false);

  // Operações rápidas
  const [togglingSla, setTogglingSla] = useState(false);
  const [linkingTask, setLinkingTask] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskTitleDraft, setTaskTitleDraft] = useState("");
  const [taskSectorDraft, setTaskSectorDraft] = useState<SacFunctionRoleKey>("reembolso_financeiro");
  const [taskAssigneeDraft, setTaskAssigneeDraft] = useState("");
  const [csatDraftScore, setCsatDraftScore] = useState(5);
  const [csatDraftComment, setCsatDraftComment] = useState("");
  const [savingCsat, setSavingCsat] = useState(false);

  // Contadores de filas
  const queueCounts = useMemo(() => {
    let mine = 0;
    let unassigned = 0;
    let slaCritical = 0;
    let waitingCustomer = 0;
    let resolved = 0;

    for (const t of tickets) {
      const isClosed = t.status === "resolved" || t.status === "closed";
      if (isClosed) {
        resolved += 1;
      } else {
        if (currentUserId && t.assigned_to_profile_id === currentUserId) mine += 1;
        if (!t.assigned_to_profile_id) unassigned += 1;
        if (t.status === "waiting_customer") waitingCustomer += 1;
        if (computeDualSlaState(t).isCritical) slaCritical += 1;
      }
    }
    return {
      all: tickets.length,
      mine,
      unassigned,
      sla_critical: slaCritical,
      waiting_customer: waitingCustomer,
      resolved,
    };
  }, [tickets, currentUserId]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      const isClosed = t.status === "resolved" || t.status === "closed";
      if (activeQueue === "mine") {
        if (isClosed || !currentUserId || t.assigned_to_profile_id !== currentUserId) return false;
      } else if (activeQueue === "unassigned") {
        if (isClosed || t.assigned_to_profile_id) return false;
      } else if (activeQueue === "sla_critical") {
        if (isClosed || !computeDualSlaState(t).isCritical) return false;
      } else if (activeQueue === "waiting_customer") {
        if (t.status !== "waiting_customer") return false;
      } else if (activeQueue === "resolved") {
        if (!isClosed) return false;
      }

      if (channelFilter !== "all" && (t.channel || "web_portal") !== channelFilter) return false;

      if (q) {
        const hay = [
          t.ticket_code,
          t.subject,
          t.customer_name,
          t.customer_email,
          t.customer_phone,
          t.trace_hash,
          t.entity_trace_hash,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [tickets, activeQueue, channelFilter, searchQuery, currentUserId]);

  const loadSelectedTicket = async (ticketId: string) => {
    setLoadingThread(true);
    setThreadError(null);
    try {
      const details = await getSupportTicketDetails({
        data: { ticket_id: ticketId, store_id: storeId },
      });
      setActiveTicket(details.ticket);
      setThreadMessages(details.messages);
      setLinkedEmails(Array.isArray((details as any).linkedEmails) ? (details as any).linkedEmails : []);

      setLoadingDossier(true);
      try {
        const d = await getSupportCustomerDossier({
          data: {
            store_id: storeId,
            ticket_id: ticketId,
            customer_id: details.ticket.customer_id || null,
            customer_name: details.ticket.customer_name || null,
            customer_phone: details.ticket.customer_phone || null,
          },
        });
        setDossier(d);
      } catch {
        setDossier(null);
      } finally {
        setLoadingDossier(false);
      }
    } catch (err: any) {
      setThreadError(err?.message || "Erro ao carregar chamado.");
    } finally {
      setLoadingThread(false);
    }
  };

  useEffect(() => {
    if (selectedTicketId) {
      void loadSelectedTicket(selectedTicketId);
    } else {
      setActiveTicket(null);
      setThreadMessages([]);
      setDossier(null);
    }
  }, [selectedTicketId]);

  // Realtime na thread do ticket ativo
  useEffect(() => {
    if (!selectedTicketId || typeof window === "undefined") return;
    let supabase: any = null;
    try {
      supabase = getBrowserClient();
    } catch {
      return;
    }
    if (!supabase) return;

    const channel = supabase
      .channel(`helpdesk-ticket-live:${selectedTicketId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "operator_support_messages",
          filter: `ticket_id=eq.${selectedTicketId}`,
        },
        () => {
          void loadSelectedTicket(selectedTicketId);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ticket_messages",
          filter: `ticket_id=eq.${selectedTicketId}`,
        },
        () => {
          void loadSelectedTicket(selectedTicketId);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedTicketId]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    if (!replyText.trim() && replyAttachments.length === 0) return;

    setSendingReply(true);
    try {
      const created = await addSupportTicketMessage({
        data: {
          ticket_id: selectedTicketId,
          message: replyText.trim() || "Anexo enviado no atendimento.",
          is_internal: isInternalNote,
          attachments: replyAttachments.length > 0 ? replyAttachments : undefined,
        },
      });
      setThreadMessages((prev) => [...prev, created]);
      setReplyText("");
      setReplyAttachments([]);
      setShowAttachPanel(false);
      toast.success(isInternalNote ? "Nota interna registrada" : "Resposta enviada ao cliente");
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mensagem");
    } finally {
      setSendingReply(false);
    }
  };

  const handleApplyMacro = (macro: SupportMacroItem) => {
    if (!activeTicket) return;
    const protocol =
      activeTicket.ticket_code || formatTicketProtocol(activeTicket.ticket_number, activeTicket.created_at);
    const interpolated = interpolateSupportMacro(macro.body, {
      cliente: activeTicket.customer_name || dossier?.customer?.name || "Cliente",
      protocolo: protocol,
      empresa: storeName,
      atendente: currentUserName || "Atendimento",
      categoria: HELPDESK_CATEGORY_LABELS[activeTicket.category] || activeTicket.category,
    });
    setReplyText((prev) => (prev.trim() ? `${prev}\n\n${interpolated}` : interpolated));
    setIsInternalNote(false);
    setShowMacrosMenu(false);
  };

  const handleSuggestAiReply = async () => {
    if (!activeTicket || !selectedTicketId) return;
    setLoadingAiReply(true);
    try {
      const lastCustMsg = [...threadMessages]
        .reverse()
        .find((m) => !m.is_staff_reply && !isInternalSupportMessage(m));
      const res = await suggestSupportReplyFromKb({
        data: {
          store_id: storeId,
          ticket_id: selectedTicketId,
          subject: activeTicket.subject,
          protocol_code:
            activeTicket.ticket_code || formatTicketProtocol(activeTicket.ticket_number, activeTicket.created_at),
          customer_name: activeTicket.customer_name || dossier?.customer?.name || null,
          last_customer_message: lastCustMsg?.message || null,
        },
      });
      setReplyText(res.suggestedReply);
      setIsInternalNote(false);
      toast.success(
        res.source === "knowledge_base"
          ? "Sugestão gerada com a Base de Conhecimento da loja"
          : "Sugestão base aplicada (cadastre a Base de Conhecimento para respostas personalizadas)",
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar sugestão");
    } finally {
      setLoadingAiReply(false);
    }
  };

  const handleStatusChange = async (nextStatus: HelpdeskStatus) => {
    if (!selectedTicketId || !activeTicket) return;
    try {
      await updateSupportTicketStatus({
        data: { ticket_id: selectedTicketId, status: nextStatus },
      });
      setActiveTicket((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              sla_paused_at: nextStatus === "waiting_customer" ? new Date().toISOString() : null,
            }
          : prev,
      );
      toast.success(
        nextStatus === "waiting_customer"
          ? "Status atualizado · SLA pausado automaticamente"
          : "Status do chamado atualizado",
      );
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar status");
    }
  };

  const handleToggleSlaPause = async () => {
    if (!activeTicket || !selectedTicketId) return;
    const shouldPause = !activeTicket.sla_paused_at;
    setTogglingSla(true);
    try {
      const updated = await toggleSupportTicketSlaPause({
        data: {
          ticket_id: selectedTicketId,
          pause: shouldPause,
          reason: shouldPause ? "Aguardando retorno externo ou do cliente" : undefined,
        },
      });
      setActiveTicket(updated);
      toast.success(shouldPause ? "Prazo pausado" : "Prazo retomado com compensação");
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alternar prazo");
    } finally {
      setTogglingSla(false);
    }
  };

  const handleAssignOperator = async (assigneeId: string | null) => {
    if (!selectedTicketId) return;
    try {
      await assignSupportTicket({
        data: { ticket_id: selectedTicketId, assignee_id: assigneeId },
      });
      const member = dossier?.staff?.find((s) => s.id === assigneeId);
      setActiveTicket((prev) =>
        prev
          ? {
              ...prev,
              assigned_to_profile_id: assigneeId,
              assigned_to_name: member?.full_name || null,
            }
          : prev,
      );
      toast.success(assigneeId ? "Atendente atribuído" : "Chamado devolvido à fila");
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atribuir atendente");
    }
  };

  const handleCreateInternalTask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeTicket || !selectedTicketId) return;
    setLinkingTask(true);
    try {
      const res = await linkSupportTicketToTask({
        data: {
          ticket_id: selectedTicketId,
          title: taskTitleDraft.trim() || undefined,
          assigned_sector: taskSectorDraft,
          assignee_id: taskAssigneeDraft || null,
        },
      });
      setActiveTicket((prev) => (prev ? { ...prev, linked_task_id: res.linked_task_id } : prev));
      setShowTaskForm(false);
      setTaskTitleDraft("");
      toast.success(`Tarefa interna ${res.task.task_code} criada e vinculada`);
      void loadSelectedTicket(selectedTicketId);
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao escalonar tarefa interna");
    } finally {
      setLinkingTask(false);
    }
  };

  const handleSaveCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    setSavingCsat(true);
    try {
      const updated = await submitSupportTicketCsat({
        data: {
          ticket_id: selectedTicketId,
          score: csatDraftScore,
          comment: csatDraftComment.trim() || undefined,
        },
      });
      setActiveTicket(updated);
      setCsatDraftComment("");
      toast.success(`CSAT ${csatDraftScore}/5 registrado`);
      onTicketsChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar CSAT");
    } finally {
      setSavingCsat(false);
    }
  };

  const activeSla = useMemo(
    () => (activeTicket ? computeDualSlaState(activeTicket) : null),
    [activeTicket],
  );

  const QUEUE_ITEMS: Array<{ key: HelpdeskQueueKey; label: string; icon: React.ElementType; count: number }> = [
    { key: "all", label: "Todos", icon: Inbox, count: queueCounts.all },
    { key: "mine", label: "Meus Tickets", icon: UserCheck, count: queueCounts.mine },
    { key: "unassigned", label: "Não Atribuídos", icon: UserX, count: queueCounts.unassigned },
    { key: "sla_critical", label: "Prazo Crítico", icon: AlertTriangle, count: queueCounts.sla_critical },
    { key: "waiting_customer", label: "Aguardando Cliente", icon: Clock, count: queueCounts.waiting_customer },
    { key: "resolved", label: "Resolvidos", icon: CheckCircle2, count: queueCounts.resolved },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border border-border/60 rounded-xl bg-background overflow-hidden min-h-96 lg:h-vh-75">
      {/* ── PAINEL ESQUERDO (lg:col-span-3): Filas, Canais & Lista de Tickets ── */}
      <aside
        className={cn(
          "lg:col-span-3 border-b lg:border-b-0 lg:border-r border-border/60 flex flex-col min-h-0 overflow-hidden bg-muted/10",
          selectedTicketId ? "hidden lg:flex" : "flex",
        )}
      >
        {/* Filas rápidas */}
        <div className="p-3 border-b border-border/60 space-y-1">
          <div className="flex items-center justify-between gap-2 pb-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Filas
            </span>
            <Button
              type="button"
              size="sm"
              onClick={onNewTicketClick}
              className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
            >
              <Plus className="size-3" />
              <span>Novo</span>
            </Button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
            {QUEUE_ITEMS.map((q) => {
              const Icon = q.icon;
              const isSelected = activeQueue === q.key;
              return (
                <button
                  key={q.key}
                  type="button"
                  onClick={() => setActiveQueue(q.key)}
                  className={cn(
                    "w-full h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Icon className="size-3 shrink-0" />
                    <span className="truncate">{q.label}</span>
                  </span>
                  {q.count > 0 && (
                    <span className="font-mono text-2xs tabular-nums px-1 rounded bg-background border border-border/50">
                      {q.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Busca & Canal */}
        <div className="p-3 border-b border-border/60 space-y-2">
          <div className="relative">
            <Search className="size-3 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Protocolo, cliente ou assunto..."
              aria-label="Buscar chamados"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 pl-8 rounded-lg text-xs"
            />
          </div>
          <select
            aria-label="Filtrar por canal"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as any)}
            className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">Todos os Canais</option>
            {(Object.entries(HELPDESK_CHANNEL_LABELS) as [HelpdeskChannel, string][]).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {/* Lista de Tickets */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy max-h-138 lg:max-h-none divide-y divide-border/50">
          {filteredTickets.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              Nenhum chamado nesta fila.
            </div>
          ) : (
            filteredTickets.map((t) => {
              const sla = computeDualSlaState(t);
              const prio = HELPDESK_PRIORITY_SLA_MINUTES[t.priority] || HELPDESK_PRIORITY_SLA_MINUTES.normal;
              const selected = selectedTicketId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTicketId(t.id)}
                  className={cn(
                    "w-full text-left p-3 space-y-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    selected ? "bg-background border-l-2 border-l-primary" : "hover:bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-2xs font-bold text-primary truncate">
                      {t.ticket_code || formatTicketProtocol(t.ticket_number, t.created_at)}
                    </span>
                    <span className="text-3xs font-mono text-muted-foreground shrink-0">
                      {HELPDESK_CHANNEL_LABELS[(t.channel || "web_portal") as HelpdeskChannel]}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-foreground line-clamp-2">
                    {t.subject}
                  </p>
                  <div className="flex items-center justify-between gap-1 pt-1">
                    <span className="text-2xs text-muted-foreground truncate">
                      {t.customer_name || "Cliente"}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={cn("px-1 py-0 rounded text-3xs font-medium border", prio.toneClass)}>
                        {prio.label}
                      </span>
                      {sla.resolution.status === "breached" && (
                        <span className="px-1 py-0 rounded text-3xs font-semibold bg-destructive/15 text-destructive">
                          Atrasado
                        </span>
                      )}
                      {sla.isPaused && (
                        <span className="px-1 py-0 rounded text-3xs font-medium bg-muted text-muted-foreground">
                          Pausa
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ── PAINEL CENTRAL (lg:col-span-6): Thread Híbrida + Macros + IA + Multi-Anexos ── */}
      <section
        className={cn(
          "lg:col-span-6 flex flex-col bg-background min-h-96 lg:min-h-0 overflow-hidden",
          !selectedTicketId ? "hidden lg:flex" : "flex",
        )}
      >
        {!selectedTicketId ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <EmptyState
              title="Selecione um chamado"
              description="Escolha um protocolo na fila à esquerda ou abra um novo chamado."
            />
          </div>
        ) : loadingThread && !activeTicket ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-10 w-3/4 rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
          </div>
        ) : threadError ? (
          <div className="p-6">
            <ErrorState
              title="Erro ao carregar chamado"
              description={threadError}
              onRetry={() => void loadSelectedTicket(selectedTicketId)}
            />
          </div>
        ) : activeTicket ? (
          <>
            {/* Cabeçalho Operacional do Chamado */}
            <div className="p-4 border-b border-border/60 space-y-3 bg-muted/10">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setSelectedTicketId(null)}
                    aria-label="Voltar para filas"
                    className="lg:hidden size-11 min-h-11 min-w-11 shrink-0 rounded-lg"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">
                        {activeTicket.ticket_code || formatTicketProtocol(activeTicket.ticket_number, activeTicket.created_at)}
                      </span>
                      <Badge variant="outline" className="text-3xs">
                        {HELPDESK_CHANNEL_LABELS[(activeTicket.channel || "web_portal") as HelpdeskChannel]}
                      </Badge>
                      <Badge variant="outline" className="text-3xs">
                        {HELPDESK_CATEGORY_LABELS[activeTicket.category] || activeTicket.category}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/chamado/${activeTicket.id}`;
                          navigator.clipboard.writeText(url);
                          toast.success("Link público do protocolo copiado");
                        }}
                        title="Copiar link do portal do cliente"
                        aria-label="Copiar link do portal do cliente"
                        className="h-11 min-h-11 sm:h-7 sm:min-h-0 px-2 rounded-md text-2xs text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Copy className="size-3" />
                        <span>Portal</span>
                      </button>
                    </div>
                    <h2 className="text-sm font-bold text-foreground break-words mt-1">
                      {activeTicket.subject}
                    </h2>
                  </div>
                </div>

                {/* Seletor de Status (com Pausa Automática em waiting_customer) */}
                <select
                  aria-label="Status do chamado"
                  value={activeTicket.status}
                  onChange={(e) => void handleStatusChange(e.target.value as HelpdeskStatus)}
                  className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs font-semibold text-foreground shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.entries(HELPDESK_STATUS_META) as [HelpdeskStatus, { label: string }][]).map(
                    ([val, meta]) => (
                      <option key={val} value={val}>
                        {meta.label}
                      </option>
                    ),
                  )}
                </select>
              </div>

              {/* Faixa Dual SLA + Ações Rápidas (Pausar SLA / Ticket <-> Tarefa / Atribuir) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {activeSla && (
                    <>
                      <Badge variant="outline" className={cn("text-2xs font-mono", activeSla.firstResponse.toneClass)}>
                        {activeSla.firstResponse.label}
                      </Badge>
                      <Badge variant="outline" className={cn("text-2xs font-mono", activeSla.resolution.toneClass)}>
                        {activeSla.resolution.label}
                      </Badge>
                    </>
                  )}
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
                    onClick={() => setShowTaskForm((v) => !v)}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
                  >
                    <ListTodo className="size-3 text-primary" />
                    <span>Ticket ⇄ Tarefa</span>
                  </Button>
                </div>
              </div>

              {/* Painel Inline para Escalonar Tarefa Interna sem expor o cliente */}
              {showTaskForm && (
                <form
                  onSubmit={handleCreateInternalTask}
                  className="p-3 rounded-lg border border-border/70 bg-background space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Criar Tarefa Interna (vinculada ao chamado)
                    </span>
                    <span className="text-3xs text-muted-foreground">
                      Notifica thread interna ao concluir
                    </span>
                  </div>
                  <Input
                    value={taskTitleDraft}
                    onChange={(e) => setTaskTitleDraft(e.target.value)}
                    placeholder={`[${activeTicket.ticket_code || "#TK"}] ${activeTicket.subject}`}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      aria-label="Setor da tarefa interna"
                      value={taskSectorDraft}
                      onChange={(e) => setTaskSectorDraft(e.target.value as SacFunctionRoleKey)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs"
                    >
                      {SAC_FUNCTION_ROLES.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Responsável pela tarefa interna"
                      value={taskAssigneeDraft}
                      onChange={(e) => setTaskAssigneeDraft(e.target.value)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs"
                    >
                      <option value="">Responsável (opcional)</option>
                      {(dossier?.staff || []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowTaskForm(false)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs cursor-pointer"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={linkingTask}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold cursor-pointer"
                    >
                      {linkingTask ? "Criando..." : "Criar Tarefa Interna"}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Thread Híbrida (Pública vs Nota Interna) */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-4 space-y-3 max-h-128 lg:max-h-none">
              {threadMessages.map((m) => {
                const isInternal = isInternalSupportMessage(m);
                const msgAtts: TaskAttachmentItem[] =
                  Array.isArray(m.attachments) && m.attachments.length > 0
                    ? m.attachments
                    : m.attachment_url
                      ? [{ id: `att-${m.id}`, name: "Anexo", url: m.attachment_url }]
                      : [];
                return (
                  <div
                    key={m.id}
                    className={cn(
                      "p-3 rounded-xl text-xs space-y-2 border",
                      isInternal
                        ? "bg-warning/10 border-warning/40 text-foreground"
                        : m.is_staff_reply
                          ? "bg-primary/5 border-primary/20 text-foreground ml-6"
                          : "bg-muted/40 border-border/60 text-foreground mr-6",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground font-mono">
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                        {isInternal && <Lock className="size-3 text-warning-strong" />}
                        <span>
                          {isInternal
                            ? `Nota Interna · ${m.author_name || "Equipe"}`
                            : m.is_staff_reply
                              ? m.author_name || "Atendimento"
                              : activeTicket.customer_name || "Cliente"}
                        </span>
                      </span>
                      <span>
                        {new Date(m.created_at).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      {String(m.message ?? (m as any).content ?? "").replace(/^\[NOTA INTERNA\]\s*/i, "")}
                    </p>

                    {(m as any).structured_payload && (
                      <div className="p-2 rounded-lg bg-background/80 space-y-1 text-2xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-foreground">
                            {(m as any).structured_payload.title || "Proposta / Simulação"}
                          </span>
                          <Badge
                            variant={
                              (m as any).client_decision === "accepted"
                                ? "default"
                                : (m as any).client_decision === "declined"
                                  ? "destructive"
                                  : "outline"
                            }
                            className="text-2xs"
                          >
                            {(m as any).client_decision === "accepted"
                              ? "Aceito pelo cliente"
                              : (m as any).client_decision === "declined"
                                ? "Ajuste solicitado"
                                : "Aguardando OK"}
                          </Badge>
                        </div>
                        {(m as any).structured_payload.amount_label && (
                          <p className="font-mono font-bold text-primary">
                            {(m as any).structured_payload.amount_label}
                          </p>
                        )}
                      </div>
                    )}

                    {msgAtts.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {msgAtts.map((att) => (
                          <div key={att.id || att.url} className="space-y-1">
                            {att.mediaKind === "image" && (
                              <a href={att.url} target="_blank" rel="noopener noreferrer">
                                <img
                                  src={att.url}
                                  alt={att.name}
                                  loading="lazy"
                                  className="max-h-40 rounded-lg border border-border object-cover"
                                />
                              </a>
                            )}
                            {att.mediaKind === "audio" && (
                              <audio controls src={att.url} className="h-9 max-w-64" />
                            )}
                            {att.mediaKind === "video" && (
                              <video controls src={att.url} className="max-h-44 rounded-lg border border-border" />
                            )}
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-background text-2xs text-primary hover:underline"
                            >
                              <Paperclip className="size-3" />
                              <span className="max-w-44 truncate">{att.name}</span>
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* CSAT pós-resolução */}
              {(activeTicket.status === "resolved" || activeTicket.status === "closed") && (
                <div className="p-4 rounded-xl border border-border/70 bg-muted/20 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground inline-flex items-center gap-2">
                      <Star className="size-4 text-warning-strong" />
                      <span>Pesquisa CSAT</span>
                    </span>
                    {activeTicket.csat_score && (
                      <Badge variant="secondary" className="font-mono text-xs">
                        {activeTicket.csat_score}/5
                      </Badge>
                    )}
                  </div>
                  {activeTicket.csat_score ? (
                    <p className="text-xs text-muted-foreground">
                      {activeTicket.csat_comment || "Avaliação CSAT registrada."}
                    </p>
                  ) : (
                    <form onSubmit={handleSaveCsat} className="space-y-2">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <button
                            key={score}
                            type="button"
                            onClick={() => setCsatDraftScore(score)}
                            aria-label={`Nota CSAT ${score} de 5`}
                            className={cn(
                              "size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg border text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              csatDraftScore >= score
                                ? "border-warning bg-warning/15 text-warning-strong"
                                : "border-border bg-background text-muted-foreground",
                            )}
                          >
                            {score}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Input
                          value={csatDraftComment}
                          onChange={(e) => setCsatDraftComment(e.target.value)}
                          placeholder="Comentário CSAT (opcional)..."
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs flex-1"
                        />
                        <Button
                          type="submit"
                          disabled={savingCsat}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          {savingCsat ? "Salvando..." : "Salvar CSAT"}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* Composer Híbrido: Responder Cliente vs Nota Interna + Macros + IA + Multi-Mídia */}
            <form onSubmit={handleSendReply} className="p-4 border-t border-border/60 bg-muted/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(false)}
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      !isInternalNote
                        ? "bg-primary text-primary-foreground"
                        : "bg-background border border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Responder Cliente
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(true)}
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isInternalNote
                        ? "bg-warning text-foreground"
                        : "bg-background border border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Lock className="size-3" />
                    <span>Nota Interna</span>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowMacrosMenu((v) => !v)}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs gap-1 cursor-pointer"
                  >
                    <BookMarked className="size-3" />
                    <span>Macros</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingAiReply}
                    onClick={() => void handleSuggestAiReply()}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs gap-1 cursor-pointer"
                  >
                    {loadingAiReply ? (
                      <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <SlidersHorizontal className="size-3 text-primary" />
                    )}
                    <span>Sugerir IA</span>
                  </Button>
                  <Button
                    type="button"
                    variant={showProposalForm ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setShowProposalForm((v) => !v)}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Proposta / OK</span>
                  </Button>
                  <Button
                    type="button"
                    variant={showAttachPanel || replyAttachments.length > 0 ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setShowAttachPanel((v) => !v)}
                    aria-label="Anexar mídia"
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs gap-1 cursor-pointer"
                  >
                    <Paperclip className="size-3" />
                    {replyAttachments.length > 0 && (
                      <span className="font-mono">{replyAttachments.length}</span>
                    )}
                  </Button>
                </div>
              </div>

              {showProposalForm && activeTicket && (
                <div className="p-3 rounded-xl border border-primary/30 bg-background space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={proposalType}
                      onChange={(e) => setProposalType(e.target.value as any)}
                      className="h-11 sm:h-9 rounded-lg border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label="Tipo de proposta"
                    >
                      <option value="reaccommodation_offer">Remarcação</option>
                      <option value="flight_alternative">Novo Voo</option>
                      <option value="cancellation_simulation">Simulação Cancelamento</option>
                      <option value="extra_quote">Novo Valor / Extra</option>
                    </select>
                    <Input
                      value={proposalTitle}
                      onChange={(e) => setProposalTitle(e.target.value)}
                      placeholder="Título (ex: Opção Voo 14h)"
                      className="h-11 sm:h-9 text-xs rounded-lg"
                    />
                    <Input
                      value={proposalAmount}
                      onChange={(e) => setProposalAmount(e.target.value)}
                      placeholder="Valor / Diferença (opcional)"
                      className="h-11 sm:h-9 text-xs rounded-lg font-mono"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={proposalSummary}
                    onChange={(e) => setProposalSummary(e.target.value)}
                    placeholder="Descreva os detalhes da simulação, horários ou regras para o cliente aprovar com OK..."
                    className="w-full rounded-lg border border-input bg-background p-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowProposalForm(false)}
                      className="h-11 sm:h-8 px-3 text-xs cursor-pointer"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={sendingProposal || !proposalTitle.trim() || !proposalSummary.trim()}
                      onClick={async () => {
                        setSendingProposal(true);
                        try {
                          const res = await sendTripProposalInTicketFn({
                            data: {
                              ticketId: activeTicket.id,
                              proposalType,
                              title: proposalTitle.trim(),
                              summary: proposalSummary.trim(),
                              amountLabel: proposalAmount.trim() || null,
                            },
                          });
                          if (res?.message) {
                            const rawMsg = res.message as any;
                            const normalizedMsg: SupportMessageItem = {
                              id: String(rawMsg.id),
                              ticket_id: String(rawMsg.ticket_id || activeTicket.id),
                              sender_id: rawMsg.sender_id || null,
                              author_name: "Você (Equipe)",
                              is_staff_reply: true,
                              is_internal: false,
                              message: String(rawMsg.content || rawMsg.message || proposalSummary.trim()),
                              created_at: rawMsg.created_at || new Date().toISOString(),
                              structured_payload: rawMsg.structured_payload || null,
                              client_decision: rawMsg.client_decision || "pending",
                            } as any;
                            setThreadMessages((prev) => [...prev, normalizedMsg]);
                          }
                          setProposalTitle("");
                          setProposalAmount("");
                          setProposalSummary("");
                          setShowProposalForm(false);
                          toast.success("Proposta enviada para aprovação do cliente.");
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao enviar proposta.");
                        } finally {
                          setSendingProposal(false);
                        }
                      }}
                      className="h-11 sm:h-8 px-3 text-xs font-bold cursor-pointer"
                    >
                      {sendingProposal ? "Enviando..." : "Enviar para OK do Cliente"}
                    </Button>
                  </div>
                </div>
              )}

              {showMacrosMenu && (
                <div className="p-2 rounded-lg border border-border bg-background divide-y divide-border/50 max-h-44 overflow-y-auto overscroll-contain scrollbar-waesy">
                  {macros.map((mac) => (
                    <button
                      key={mac.id}
                      type="button"
                      onClick={() => handleApplyMacro(mac)}
                      className="w-full text-left py-2 px-2 hover:bg-muted/50 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{mac.title}</span>
                        {mac.shortcut && (
                          <span className="font-mono text-3xs text-muted-foreground">{mac.shortcut}</span>
                        )}
                      </div>
                      <p className="text-2xs text-muted-foreground line-clamp-1">{mac.body}</p>
                    </button>
                  ))}
                </div>
              )}

              {showAttachPanel && (
                <div className="p-3 rounded-lg border border-border/60 bg-background">
                  <TaskMediaAttachmentsPanel
                    storeId={storeId}
                    bucket="support-attachments"
                    compact
                    attachments={replyAttachments}
                    onChange={setReplyAttachments}
                  />
                </div>
              )}

              <div className="flex items-end gap-2">
                <Textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={2}
                  placeholder={
                    isInternalNote
                      ? "Nota interna visível apenas para a equipe..."
                      : "Responder ao cliente (portal + WhatsApp quando disponível)..."
                  }
                  className={cn(
                    "min-h-16 rounded-lg text-xs resize-none flex-1",
                    isInternalNote && "border-warning/60 bg-warning/5",
                  )}
                />
                <Button
                  type="submit"
                  disabled={sendingReply || (!replyText.trim() && replyAttachments.length === 0)}
                  aria-label={isInternalNote ? "Registrar nota interna" : "Enviar resposta"}
                  className="size-11 min-h-11 min-w-11 rounded-lg shrink-0 cursor-pointer"
                >
                  <Send className="size-4" />
                </Button>
              </div>
            </form>
          </>
        ) : null}
      </section>

      {/* ── PAINEL DIREITO (lg:col-span-3): Dossiê do Cliente & Operação ── */}
      <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-border/60 bg-muted/10 divide-y divide-border/50 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy max-h-160 lg:max-h-none">
        {!activeTicket ? (
          <div className="p-6 text-xs text-muted-foreground text-center">
            Dossiê do cliente exibido ao selecionar um chamado.
          </div>
        ) : loadingDossier && !dossier ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
          </div>
        ) : (
          <>
            {/* Cliente & Responsável */}
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-3">
                <span className="size-10 rounded-full bg-muted text-foreground font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                  {dossier?.customer?.avatarUrl ? (
                    <img
                      src={dossier.customer.avatarUrl}
                      alt={dossier.customer.name}
                      className="size-full object-cover"
                    />
                  ) : (
                    (dossier?.customer?.name || activeTicket.customer_name || "C").slice(0, 1).toUpperCase()
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-foreground truncate">
                    {dossier?.customer?.name || activeTicket.customer_name || "Cliente"}
                  </p>
                  {dossier?.customer?.email && (
                    <p className="text-2xs text-muted-foreground truncate">{dossier.customer.email}</p>
                  )}
                  {(dossier?.customer?.phone || activeTicket.customer_phone) && (
                    <p className="text-2xs font-mono text-muted-foreground truncate">
                      {dossier?.customer?.phone || activeTicket.customer_phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="helpdesk-assignee" className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                  Responsável
                </label>
                <select
                  id="helpdesk-assignee"
                  value={activeTicket.assigned_to_profile_id || ""}
                  onChange={(e) => void handleAssignOperator(e.target.value || null)}
                  className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Não atribuído</option>
                  {(dossier?.staff || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeTicket.customer_name && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs gap-1 rounded-lg flex-1"
                  >
                    <Link
                      to="/workspace/atendimento/chat"
                      search={{ search: activeTicket.customer_name || undefined, threadId: activeTicket.thread_id || undefined }}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Headphones className="size-3" />
                      <span>Chat</span>
                    </Link>
                  </Button>
                )}
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs gap-1 rounded-lg"
                >
                  <Link to="/chamado/$ticketId" params={{ ticketId: activeTicket.id }}>
                    <ExternalLink className="size-3" />
                    <span>Portal</span>
                  </Link>
                </Button>
              </div>

              {linkedEmails.length > 0 && (
                <div className="pt-2 border-t border-border/60 space-y-2">
                  <p className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                    E-mails Vinculados ({linkedEmails.length})
                  </p>
                  <div className="space-y-2">
                    {linkedEmails.map((eml: any) => (
                      <Link
                        key={eml.id}
                        to="/workspace/atendimento/email"
                        search={{ threadId: eml.id }}
                        className="block p-2 rounded-lg border border-border/70 bg-muted/20 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-2xs font-mono font-semibold text-primary">
                            {eml.trace_hash}
                          </span>
                          <span className="text-2xs text-muted-foreground truncate">
                            {eml.from_email}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-foreground truncate mt-1">
                          {eml.subject}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Tarefas Internas Vinculadas */}
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                  <ListTodo className="size-3" />
                  <span>Tarefas ({dossier?.linkedTasks?.length || 0})</span>
                </span>
                <Link
                  to="/workspace/tarefas"
                  className="text-2xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Abrir Pipe
                </Link>
              </div>
              {(dossier?.linkedTasks?.length || 0) === 0 ? (
                <p className="text-2xs text-muted-foreground">Nenhuma tarefa vinculada.</p>
              ) : (
                <div className="space-y-1">
                  {dossier?.linkedTasks?.map((tk) => (
                    <div key={tk.id} className="flex items-center justify-between gap-2 py-1 text-xs">
                      <span className="truncate text-foreground">
                        <strong className="font-mono text-2xs text-muted-foreground mr-1">{tk.taskCode}</strong>
                        {tk.title}
                      </span>
                      <Badge variant="outline" className="text-3xs shrink-0">
                        {tk.status === "done" ? "Concluída" : "Aberta"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Viagens, Pedidos & Propostas */}
            <div className="p-4 space-y-3">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                Histórico Operacional
              </span>

              {(dossier?.trips?.length || 0) > 0 && (
                <div className="space-y-1">
                  <span className="text-3xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                    <Plane className="size-3" />
                    <span>Viagens</span>
                  </span>
                  {dossier?.trips?.map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between gap-2 text-xs py-1">
                      <span className="truncate text-foreground">{tr.title}</span>
                      <span className="font-mono text-3xs text-muted-foreground shrink-0">{tr.code}</span>
                    </div>
                  ))}
                </div>
              )}

              {(dossier?.orders?.length || 0) > 0 && (
                <div className="space-y-1">
                  <span className="text-3xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                    <Package className="size-3" />
                    <span>Pedidos</span>
                  </span>
                  {dossier?.orders?.map((ord) => (
                    <div key={ord.id} className="flex items-center justify-between gap-2 text-xs py-1">
                      <span className="font-mono text-foreground">{ord.code}</span>
                      <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                        {(ord.totalCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {(dossier?.proposals?.length || 0) > 0 && (
                <div className="space-y-1">
                  <span className="text-3xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                    <FileText className="size-3" />
                    <span>Propostas Recentes</span>
                  </span>
                  {dossier?.proposals?.slice(0, 4).map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-xs py-1">
                      <span className="truncate text-foreground">{p.title}</span>
                      <span className="text-3xs text-muted-foreground shrink-0">{p.status}</span>
                    </div>
                  ))}
                </div>
              )}

              {(dossier?.trips?.length || 0) === 0 &&
                (dossier?.orders?.length || 0) === 0 &&
                (dossier?.proposals?.length || 0) === 0 && (
                  <p className="text-2xs text-muted-foreground">
                    Sem pedidos, viagens ou propostas vinculadas.
                  </p>
                )}
            </div>

            {/* Tickets Anteriores do Cliente */}
            <div className="p-4 space-y-2">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                <History className="size-3" />
                <span>Chamados Anteriores</span>
              </span>
              {(dossier?.previousTickets?.length || 0) === 0 ? (
                <p className="text-2xs text-muted-foreground">Primeiro atendimento registrado.</p>
              ) : (
                <div className="space-y-1">
                  {dossier?.previousTickets?.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setSelectedTicketId(pt.id)}
                      className="w-full text-left py-1 px-2 rounded-md hover:bg-muted/60 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="font-mono text-2xs text-primary mr-1">{pt.code}</span>
                      <span className="text-foreground line-clamp-1">{pt.subject}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
