import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Bot,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Hash,
  Inbox,
  LifeBuoy,
  Link2,
  Loader2,
  Mail,
  MailOpen,
  Megaphone,
  MessageSquare,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/state/states";
import { EmailHtmlFrame } from "./EmailHtmlFrame";
import { EmailSecurityBanner, EmailSecurityBadgeCompact } from "./EmailSecurityBanner";
import { EmailAttachmentsBar } from "./EmailAttachmentsBar";
import { cn } from "@/lib/utils";
import {
  EMAIL_AI_CATEGORY_META,
  EMAIL_URGENCY_META,
  type EmailAiCategory,
  type EmailFolder,
} from "@/lib/email/email-correlation";
import {
  addInternalNoteToEmailThread,
  batchClassifyInboxEmailsWithAi,
  batchUpdateEmailThreads,
  classifyEmailThreadWithAi,
  createLeadFromEmailThread,
  createSupportTicketFromEmail,
  forwardCorporateEmail,
  forwardEmailToWhatsApp,
  generateEmailReplyDraftWithAi,
  getCorporateEmailThreadDetails,
  linkEmailThreadToEntities,
  listCorporateEmailThreads,
  searchLinkableEntitiesForEmail,
  sendCorporateEmail,
  updateCorporateEmailThreadState,
  uploadCorporateEmailAttachment,
} from "@/services/corporate-email.functions";
import { createTaskFromEmailThread } from "@/services/task-projects-and-inbox.functions";
import { CheckSquare } from "lucide-react";

interface CorporateEmailInboxPaneProps {
  storeId?: string;
  initialThreadId?: string;
  initialCompose?: boolean;
  initialComposeSubject?: string;
  initialComposeBody?: string;
  onCountsChange?: (counts: any) => void;
}

export function CorporateEmailInboxPane({
  storeId,
  initialThreadId,
  initialCompose,
  initialComposeSubject,
  initialComposeBody,
  onCountsChange,
}: CorporateEmailInboxPaneProps) {
  const [folder, setFolder] = useState<EmailFolder | "all">("inbox");
  const [category, setCategory] = useState<EmailAiCategory | "all">("all");
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [onlyWithTicket, setOnlyWithTicket] = useState(false);
  const [onlyWithCustomer, setOnlyWithCustomer] = useState(false);
  const [onlyUnlinked, setOnlyUnlinked] = useState(false);
  const [onlyRisk, setOnlyRisk] = useState(false);
  const [onlyWithPnr, setOnlyWithPnr] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creatingLead, setCreatingLead] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [selectedMailbox, setSelectedMailbox] = useState<string>("");
  const [search, setSearch] = useState("");

  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [threads, setThreads] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mailboxes, setMailboxes] = useState<any[]>([]);

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detail, setDetail] = useState<any>(null);

  const [replyText, setReplyText] = useState("");
  const [replyMode, setReplyMode] = useState<"reply" | "internal_note">("reply");
  const [sendingReply, setSendingReply] = useState(false);
  const [notifyWaOnReply, setNotifyWaOnReply] = useState(false);
  const [syncTicketOnReply, setSyncTicketOnReply] = useState(true);

  const [triagingBatch, setTriagingBatch] = useState(false);
  const [triagingThread, setTriagingThread] = useState(false);
  const [generatingDraft, setGeneratingDraft] = useState(false);

  // Compose Modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeCc, setComposeCc] = useState("");
  const [composeBcc, setComposeBcc] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeMailbox, setComposeMailbox] = useState("");
  const [composePnr, setComposePnr] = useState("");
  const [composeOperator, setComposeOperator] = useState("");
  const [composeScheduledAt, setComposeScheduledAt] = useState("");
  const [composeAnonymous, setComposeAnonymous] = useState(false);
  const [composeAttachments, setComposeAttachments] = useState<any[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sendingCompose, setSendingCompose] = useState(false);

  // Forward Modal
  const [forwardMsgId, setForwardMsgId] = useState<string | null>(null);
  const [forwardTo, setForwardTo] = useState("");
  const [forwardNote, setForwardNote] = useState("");
  const [forwardingEmail, setForwardingEmail] = useState(false);

  // Link / Ticket Modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkOptions, setLinkOptions] = useState<{
    customers: any[];
    tickets: any[];
    chatThreads: any[];
  }>({ customers: [], tickets: [], chatThreads: [] });
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [waForwardText, setWaForwardText] = useState("");
  const [forwardingWa, setForwardingWa] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await listCorporateEmailThreads({
        data: {
          storeId,
          folder,
          category,
          onlyStarred,
          onlyUnread,
          onlyWithTicket,
          onlyWithCustomer,
          onlyUnlinked,
          onlyRisk,
          onlyWithPnr,
          mailboxAddress: selectedMailbox || null,
          search: search.trim() || null,
          limit: 60,
        },
      });
      setThreads(res?.threads || []);
      setCounts(res?.counts || {});
      setMailboxes(res?.mailboxes || []);
      onCountsChange?.(res?.counts || {});
    } catch (err: any) {
      setListError(err?.message || "Não foi possível carregar os e-mails.");
    } finally {
      setLoadingList(false);
    }
  }, [
    storeId,
    folder,
    category,
    onlyStarred,
    onlyUnread,
    onlyWithTicket,
    onlyWithCustomer,
    onlyUnlinked,
    onlyRisk,
    onlyWithPnr,
    selectedMailbox,
    search,
    onCountsChange,
  ]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const loadThreadDetail = useCallback(
    async (threadId: string) => {
      setSelectedThreadId(threadId);
      setLoadingDetail(true);
      try {
        const res = await getCorporateEmailThreadDetails({
          data: { storeId, threadId },
        });
        setDetail(res);
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, is_read: true } : t)),
        );
      } catch (err: any) {
        toast.error(err?.message || "Erro ao abrir conversa de e-mail.");
      } finally {
        setLoadingDetail(false);
      }
    },
    [storeId],
  );

  useEffect(() => {
    if (initialThreadId) {
      void loadThreadDetail(initialThreadId);
    }
  }, [initialThreadId, loadThreadDetail]);

  const appliedInitialComposeRef = React.useRef(false);
  useEffect(() => {
    if (!initialCompose || appliedInitialComposeRef.current) return;
    appliedInitialComposeRef.current = true;
    if (initialComposeSubject) setComposeSubject(initialComposeSubject);
    if (initialComposeBody) setComposeBody(initialComposeBody);
    setComposeOpen(true);
  }, [initialCompose, initialComposeSubject, initialComposeBody]);

  const handleBatchAiTriage = async () => {
    setTriagingBatch(true);
    try {
      const res = await batchClassifyInboxEmailsWithAi({
        data: { storeId, limit: 10 },
      });
      toast.success(
        `Triagem IA concluída: ${res.classifiedCount} classificados (${res.urgentFound} urgentes).`,
      );
      await loadThreads();
    } catch (err: any) {
      toast.error(err?.message || "Falha na triagem por IA.");
    } finally {
      setTriagingBatch(false);
    }
  };

  const handleClassifyCurrentThread = async () => {
    if (!selectedThreadId) return;
    setTriagingThread(true);
    try {
      const res = await classifyEmailThreadWithAi({
        data: { storeId, threadId: selectedThreadId },
      });
      toast.success(
        `Classificado como ${EMAIL_AI_CATEGORY_META[res.ai.category]?.shortLabel || res.ai.category}.`,
      );
      await Promise.all([loadThreads(), loadThreadDetail(selectedThreadId)]);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao classificar e-mail com IA.");
    } finally {
      setTriagingThread(false);
    }
  };

  const handleGenerateAiDraft = async () => {
    if (!selectedThreadId) return;
    setGeneratingDraft(true);
    try {
      const res = await generateEmailReplyDraftWithAi({
        data: { storeId, threadId: selectedThreadId },
      });
      setReplyText(res.draft);
      toast.success("Rascunho gerado pela IA.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar resposta com IA.");
    } finally {
      setGeneratingDraft(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.thread || !replyText.trim()) return;
    const t = detail.thread;

    if (replyMode === "internal_note") {
      setSendingReply(true);
      try {
        await addInternalNoteToEmailThread({
          data: { storeId, threadId: t.id, noteText: replyText.trim() },
        });
        setReplyText("");
        toast.success("Nota interna adicionada à conversa.");
        await loadThreadDetail(t.id);
      } catch (err: any) {
        toast.error(err?.message || "Erro ao salvar nota interna.");
      } finally {
        setSendingReply(false);
      }
      return;
    }

    const recipient =
      t.from_email && t.from_email !== t.mailbox_address
        ? t.from_email
        : Array.isArray(t.to_emails) && t.to_emails[0]
          ? t.to_emails[0]
          : "";
    if (!recipient) {
      toast.error("Destinatário não identificado nesta conversa.");
      return;
    }

    setSendingReply(true);
    try {
      const res = await sendCorporateEmail({
        data: {
          storeId,
          replyToThreadId: t.id,
          mailboxAddress: t.mailbox_address || undefined,
          toEmails: [recipient],
          subject: t.subject.startsWith("Re:") ? t.subject : `Re: ${t.subject}`,
          bodyText: replyText.trim(),
          notifyWhatsApp: notifyWaOnReply,
          syncToTicket: syncTicketOnReply,
        },
      });
      setReplyText("");
      if (res.deliveredExternally) {
        toast.success(`Resposta enviada (${res.traceHash}).`);
      } else {
        toast.warning(res.deliveryWarning || "Resposta salva localmente.");
      }
      await Promise.all([loadThreads(), loadThreadDetail(t.id)]);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar resposta.");
    } finally {
      setSendingReply(false);
    }
  };

  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    const toList = composeTo
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    const ccList = composeCc
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    const bccList = composeBcc
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    if (toList.length === 0 || !composeSubject.trim() || !composeBody.trim()) {
      toast.error("Informe destinatário válido, assunto e mensagem.");
      return;
    }

    setSendingCompose(true);
    try {
      const res = await sendCorporateEmail({
        data: {
          storeId,
          mailboxAddress: composeMailbox || undefined,
          toEmails: toList,
          ...(ccList.length > 0 ? { ccEmails: ccList } : {}),
          ...(bccList.length > 0 ? { bccEmails: bccList } : {}),
          subject: composeSubject.trim(),
          bodyText: composeBody.trim(),
          attachments: composeAttachments,
          scheduledAt: composeScheduledAt ? new Date(composeScheduledAt).toISOString() : null,
          anonymousAlias: composeAnonymous,
          pnrLocator: composePnr.trim() || null,
          operatorName: composeOperator.trim() || null,
        },
      });
      setComposeOpen(false);
      setComposeTo("");
      setComposeCc("");
      setComposeBcc("");
      setComposeSubject("");
      setComposeBody("");
      setComposeScheduledAt("");
      setComposeAnonymous(false);
      setComposeAttachments([]);
      setComposePnr("");
      setComposeOperator("");
      if (res.deliveredExternally) {
        toast.success(`E-mail enviado com rastreio ${res.traceHash}.`);
      } else {
        toast.warning(res.deliveryWarning || `Registrado com hash ${res.traceHash}.`);
      }
      await loadThreads();
      if (res.threadId) {
        await loadThreadDetail(res.threadId);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar e-mail.");
    } finally {
      setSendingCompose(false);
    }
  };

  const handleThreadState = async (
    threadId: string,
    patch: {
      isRead?: boolean;
      isStarred?: boolean;
      folder?: EmailFolder;
      aiCategory?: EmailAiCategory;
    },
  ) => {
    try {
      await updateCorporateEmailThreadState({
        data: { storeId, threadId, ...patch },
      });
      await loadThreads();
      if (selectedThreadId === threadId) {
        if (patch.folder && patch.folder !== folder) {
          setSelectedThreadId(null);
          setDetail(null);
        } else {
          await loadThreadDetail(threadId);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar e-mail.");
    }
  };

  const openLinkModal = async () => {
    setLinkModalOpen(true);
    try {
      const res = await searchLinkableEntitiesForEmail({
        data: { storeId, query: linkSearch },
      });
      setLinkOptions(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!linkModalOpen) return;
    const t = setTimeout(() => {
      void searchLinkableEntitiesForEmail({
        data: { storeId, query: linkSearch },
      })
        .then(setLinkOptions)
        .catch(() => null);
    }, 250);
    return () => clearTimeout(t);
  }, [linkModalOpen, linkSearch, storeId]);

  const handleLinkEntity = async (patch: {
    customerId?: string | null;
    ticketId?: string | null;
    chatThreadId?: string | null;
  }) => {
    if (!selectedThreadId) return;
    try {
      await linkEmailThreadToEntities({
        data: { storeId, threadId: selectedThreadId, ...patch },
      });
      toast.success("Vínculo atualizado com sucesso.");
      await Promise.all([loadThreads(), loadThreadDetail(selectedThreadId)]);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao vincular registro.");
    }
  };

  const handleCreateTicketFromEmail = async () => {
    if (!selectedThreadId || !detail?.thread) return;
    setCreatingTicket(true);
    try {
      const res = await createSupportTicketFromEmail({
        data: {
          storeId,
          emailThreadId: selectedThreadId,
          priority: detail.thread.ai_urgency === "critical" ? "urgent" : "high",
          category: "operadora_cia",
        },
      });
      toast.success(`Ticket ${res.ticketCode} criado e vinculado ao e-mail!`);
      await Promise.all([loadThreads(), loadThreadDetail(selectedThreadId)]);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar ticket.");
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleForwardToWhatsApp = async () => {
    if (!selectedThreadId || !detail?.thread?.chat_thread_id) return;
    setForwardingWa(true);
    try {
      await forwardEmailToWhatsApp({
        data: {
          storeId,
          emailThreadId: selectedThreadId,
          chatThreadId: detail.thread.chat_thread_id,
          customNote: waForwardText.trim() || undefined,
          isInternalWhisper: true,
        },
      });
      setWaForwardText("");
      toast.success("Resumo enviado como nota interna no WhatsApp vinculado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar para o WhatsApp.");
    } finally {
      setForwardingWa(false);
    }
  };

  const folderItems: Array<{
    id: EmailFolder;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: "inbox", label: "Entrada", icon: Inbox, count: counts.inboxUnread },
    { id: "sent", label: "Enviados", icon: Send, count: counts.sentTotal },
    { id: "drafts", label: "Rascunhos", icon: PenSquare, count: counts.draftsTotal },
    { id: "archive", label: "Arquivados", icon: Archive, count: counts.archiveTotal },
    { id: "spam", label: "Spam", icon: ShieldAlert, count: counts.spamTotal },
    { id: "trash", label: "Lixeira", icon: Trash2, count: counts.trashTotal },
  ];

  const categoryItems: Array<{
    id: EmailAiCategory;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: "urgent", label: "Urgentes", icon: AlertTriangle, count: counts.urgentTotal },
    { id: "support", label: "Suporte / Operadoras", icon: LifeBuoy, count: counts.supportTotal },
    { id: "commercial", label: "Comercial", icon: Briefcase, count: counts.commercialTotal },
    { id: "financial", label: "Financeiro", icon: Wallet, count: counts.financialTotal },
    { id: "ads", label: "Anúncios / Ads", icon: Megaphone, count: counts.adsTotal },
  ];

  const activeThread = detail?.thread || null;
  const activeMessages: any[] = detail?.messages || [];

  const categoryMeta = useMemo(() => {
    if (!activeThread) return null;
    return (
      EMAIL_AI_CATEGORY_META[activeThread.ai_category as EmailAiCategory] ||
      EMAIL_AI_CATEGORY_META.general
    );
  }, [activeThread]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-background overflow-hidden">
      {/* COLUNA 1: NAVEGAÇÃO GMAIL (Pastas + Categorias IA) */}
      <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-muted/20 p-3 flex flex-col gap-3 overflow-y-auto">
        <Button
          type="button"
          onClick={() => setComposeOpen(true)}
          className="h-11 min-h-11 w-full justify-center gap-2 rounded-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PenSquare className="size-4" />
          <span>Escrever</span>
        </Button>

        {mailboxes.length > 0 && (
          <div className="space-y-1">
            <Label htmlFor="email-mailbox-filter" className="text-xs text-muted-foreground px-1">
              Caixa ativa
            </Label>
            <select
              id="email-mailbox-filter"
              value={selectedMailbox}
              onChange={(e) => setSelectedMailbox(e.target.value)}
              className="w-full h-11 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todas as caixas ({mailboxes.length})</option>
              {mailboxes.map((mb: any) => (
                <option key={mb.id} value={mb.address}>
                  {mb.displayName || mb.address}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav aria-label="Pastas de e-mail" className="space-y-1">
          {folderItems.map((item) => {
            const Icon = item.icon;
            const active = !onlyStarred && folder === item.id && category === "all";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOnlyStarred(false);
                  setCategory("all");
                  setFolder(item.id);
                }}
                className={cn(
                  "w-full h-11 min-h-11 px-3 rounded-lg flex items-center justify-between text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-foreground hover:bg-muted",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {Boolean(item.count) && (
                  <span className="text-xs font-mono tabular-nums text-muted-foreground">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setOnlyStarred(true);
              setCategory("all");
            }}
            className={cn(
              "w-full h-11 min-h-11 px-3 rounded-lg flex items-center justify-between text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              onlyStarred
                ? "bg-primary/10 text-primary font-semibold"
                : "text-foreground hover:bg-muted",
            )}
          >
            <span className="flex items-center gap-2">
              <Star className="size-4 shrink-0" />
              <span>Com estrela</span>
            </span>
            {Boolean(counts.starredTotal) && (
              <span className="text-xs font-mono tabular-nums text-muted-foreground">
                {counts.starredTotal}
              </span>
            )}
          </button>
        </nav>

        <div className="pt-2 border-t border-border space-y-1">
          <p className="px-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Triagem Inteligente IA
          </p>
          {categoryItems.map((item) => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOnlyStarred(false);
                  setFolder("all");
                  setCategory(item.id);
                }}
                className={cn(
                  "w-full h-11 min-h-11 px-3 rounded-lg flex items-center justify-between text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-foreground hover:bg-muted",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {Boolean(item.count) && (
                  <span className="text-xs font-mono tabular-nums text-muted-foreground">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* COLUNA 2: LISTA DE CONVERSAS */}
      <section
        className={cn(
          "flex-1 min-w-0 flex flex-col border-r border-border",
          selectedThreadId ? "hidden lg:flex lg:max-w-md xl:max-w-lg" : "flex",
        )}
      >
        <div className="p-3 border-b border-border space-y-2 bg-background">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por assunto, #EML, #TK, PNR ou cliente..."
                className="h-11 pl-9 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={loadThreads}
              disabled={loadingList}
              aria-label="Atualizar e-mails"
              className="size-11 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className={cn("size-4", loadingList && "animate-spin motion-reduce:animate-none")} />
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              <Button
                type="button"
                variant={onlyUnread ? "default" : "outline"}
                size="sm"
                onClick={() => setOnlyUnread((v) => !v)}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Não lidos
              </Button>
              <Button
                type="button"
                variant={onlyWithTicket ? "default" : "outline"}
                size="sm"
                onClick={() => setOnlyWithTicket((v) => !v)}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Com Ticket
              </Button>
              <Button
                type="button"
                variant={onlyWithCustomer ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setOnlyWithCustomer((v) => !v);
                  setOnlyUnlinked(false);
                }}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Com Cliente
              </Button>
              <Button
                type="button"
                variant={onlyUnlinked ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setOnlyUnlinked((v) => !v);
                  setOnlyWithCustomer(false);
                }}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Sem Vínculo
              </Button>
              <Button
                type="button"
                variant={onlyWithPnr ? "default" : "outline"}
                size="sm"
                onClick={() => setOnlyWithPnr((v) => !v)}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Com PNR
              </Button>
              <Button
                type="button"
                variant={onlyRisk ? "destructive" : "outline"}
                size="sm"
                onClick={() => setOnlyRisk((v) => !v)}
                className="h-11 min-h-11 text-xs rounded-full"
              >
                Em Risco
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBatchAiTriage}
              disabled={triagingBatch}
              className="h-11 min-h-11 text-xs gap-1"
            >
              {triagingBatch ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <SlidersHorizontal className="size-3.5 text-primary" />
              )}
              <span>Triar IA</span>
            </Button>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex items-center justify-between gap-2 flex-wrap rounded-lg border border-border bg-muted/40 px-3 py-2">
              <span className="text-xs font-medium text-foreground">
                {selectedIds.length} selecionado(s)
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { action: "mark_read", label: "Lido" },
                    { action: "archive", label: "Arquivar" },
                    { action: "spam", label: "Spam" },
                    { action: "trash", label: "Lixeira" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.action}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await batchUpdateEmailThreads({
                        data: { storeId, threadIds: selectedIds, action: item.action },
                      });
                      setSelectedIds([]);
                      toast.success("Ação em lote aplicada.");
                      await loadThreads();
                    }}
                    className="h-11 min-h-11 px-2 text-xs"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border">
          {loadingList ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="h-20 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
              ))}
            </div>
          ) : listError ? (
            <div className="p-4">
              <ErrorState
                title="Erro ao carregar e-mails"
                description={listError}
                onRetry={loadThreads}
              />
            </div>
          ) : threads.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Mail}
                title="Caixa vazia"
                description="Nenhum e-mail encontrado neste filtro. Envie uma mensagem ou conecte seu recebimento na aba Configurações."
                actionLabel="Escrever e-mail"
                onAction={() => setComposeOpen(true)}
              />
            </div>
          ) : (
            threads.map((t) => {
              const catMeta =
                EMAIL_AI_CATEGORY_META[t.ai_category as EmailAiCategory] ||
                EMAIL_AI_CATEGORY_META.general;
              const isSelected = selectedThreadId === t.id;
              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => loadThreadDetail(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void loadThreadDetail(t.id);
                    }
                  }}
                  className={cn(
                    "p-3 cursor-pointer transition-colors flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected ? "bg-primary/10" : t.is_read ? "bg-background hover:bg-muted/50" : "bg-muted/30 hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${t.subject}`}
                        checked={selectedIds.includes(t.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, t.id]))
                              : prev.filter((id) => id !== t.id),
                          );
                        }}
                        className="size-4 rounded border-border shrink-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label={t.is_starred ? "Remover estrela" : "Marcar com estrela"}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleThreadState(t.id, { isStarred: !t.is_starred });
                        }}
                        className="size-11 flex items-center justify-center rounded-md hover:bg-muted shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Star
                          className={cn(
                            "size-4",
                            t.is_starred ? "fill-primary text-primary" : "text-muted-foreground",
                          )}
                        />
                      </button>
                      <span
                        className={cn(
                          "text-xs truncate",
                          !t.is_read ? "font-bold text-foreground" : "font-medium text-foreground",
                        )}
                      >
                        {t.from_name || t.from_email}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <EmailSecurityBadgeCompact
                        threatLevel={t.security_threat_level}
                        isQuarantined={t.is_quarantined}
                      />
                      <span className="text-xs text-muted-foreground font-mono">
                        {new Date(t.last_message_at).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>

                  <p
                    className={cn(
                      "text-xs truncate pl-10",
                      !t.is_read ? "font-semibold text-foreground" : "text-foreground",
                    )}
                  >
                    {t.subject}
                  </p>
                  {t.snippet && (
                    <p className="text-xs text-muted-foreground line-clamp-1 pl-10">{t.snippet}</p>
                  )}

                  <div className="flex items-center gap-2 flex-wrap pl-10 pt-1">
                    <Badge variant="outline" className={cn("text-xs", catMeta.badgeClass)}>
                      {catMeta.shortLabel}
                    </Badge>
                    <Badge variant="secondary" className="text-xs font-mono">
                      {t.trace_hash}
                    </Badge>
                    {t.ticket_code && (
                      <Badge variant="outline" className="text-xs font-mono bg-info/10 text-info border-info/30">
                        {t.ticket_code}
                      </Badge>
                    )}
                    {t.chat_thread_id && (
                      <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/30">
                        WhatsApp
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* COLUNA 3: LEITOR GMAIL + VÍNCULOS OMNICHANNEL + RESPOSTA */}
      <section
        className={cn(
          "flex-1 min-w-0 flex flex-col bg-background",
          selectedThreadId ? "flex" : "hidden lg:flex",
        )}
      >
        {!selectedThreadId ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <EmptyState
              icon={MailOpen}
              title="Selecione uma conversa"
              description="Escolha um e-mail na lista para ler, vincular a cliente/ticket/WhatsApp ou responder."
            />
          </div>
        ) : loadingDetail || !activeThread ? (
          <div className="flex-1 flex items-center justify-center p-6 gap-2 text-muted-foreground">
            <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-primary" />
            <span className="text-xs">Carregando conversa...</span>
          </div>
        ) : (
          <>
            {/* Barra de ações estilo Gmail + Omnichannel */}
            <header className="p-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-muted/10">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setSelectedThreadId(null);
                    setDetail(null);
                  }}
                  aria-label="Voltar para a lista"
                  className="lg:hidden size-11"
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleThreadState(activeThread.id, { isRead: false })}
                  className="h-11 min-h-11 gap-1 text-xs"
                >
                  <Mail className="size-4" />
                  <span>Não lido</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleThreadState(activeThread.id, { folder: "archive" })}
                  className="h-11 min-h-11 gap-1 text-xs"
                >
                  <Archive className="size-4" />
                  <span>Arquivar</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleThreadState(activeThread.id, { folder: "spam" })}
                  className="h-11 min-h-11 gap-1 text-xs"
                >
                  <ShieldAlert className="size-4" />
                  <span>Spam</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleThreadState(activeThread.id, { folder: "trash" })}
                  className="h-11 min-h-11 gap-1 text-xs text-destructive"
                >
                  <Trash2 className="size-4" />
                  <span>Excluir</span>
                </Button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Categoria do e-mail"
                  value={activeThread.ai_category || "general"}
                  onChange={(e) =>
                    void handleThreadState(activeThread.id, {
                      aiCategory: e.target.value as EmailAiCategory,
                    })
                  }
                  className="h-11 min-h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="urgent">Urgente</option>
                  <option value="support">Suporte / Operadora</option>
                  <option value="commercial">Comercial</option>
                  <option value="financial">Financeiro</option>
                  <option value="ads">Anúncios / Ads</option>
                  <option value="spam">Spam</option>
                  <option value="general">Geral</option>
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClassifyCurrentThread}
                  disabled={triagingThread}
                  className="h-11 min-h-11 gap-1 text-xs"
                >
                  {triagingThread ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <SlidersHorizontal className="size-4 text-primary" />
                  )}
                  <span>Analisar IA</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openLinkModal}
                  className="h-11 min-h-11 gap-1 text-xs"
                >
                  <Link2 className="size-4" />
                  <span>Vincular</span>
                </Button>

                {!activeThread.customer_id && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={creatingLead}
                    onClick={async () => {
                      setCreatingLead(true);
                      try {
                        const res = await createLeadFromEmailThread({
                          data: { storeId, threadId: activeThread.id },
                        });
                        toast.success(
                          res.alreadyExisted
                            ? "E-mail vinculado ao cadastro existente no CRM."
                            : "Novo lead criado no CRM e vinculado!",
                        );
                        await Promise.all([loadThreads(), loadThreadDetail(activeThread.id)]);
                      } catch (err: any) {
                        toast.error(err?.message || "Erro ao criar lead.");
                      } finally {
                        setCreatingLead(false);
                      }
                    }}
                    className="h-11 min-h-11 gap-1 text-xs"
                  >
                    {creatingLead ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <UserCheck className="size-4 text-primary" />
                    )}
                    <span>Criar Lead</span>
                  </Button>
                )}

                {storeId &&
                  (!activeThread.task_id ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={creatingTask}
                      onClick={async () => {
                        setCreatingTask(true);
                        try {
                          const res = await createTaskFromEmailThread({
                            data: { store_id: storeId, email_thread_id: activeThread.id },
                          });
                          toast.success(
                            res.alreadyExisted
                              ? `Tarefa ${res.task?.task_code || ""} já vinculada a este e-mail.`
                              : `Tarefa ${res.task?.task_code || ""} criada no Pipe de Tarefas!`,
                          );
                          await Promise.all([loadThreadDetail(activeThread.id), loadThreads()]);
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao criar tarefa a partir do e-mail.");
                        } finally {
                          setCreatingTask(false);
                        }
                      }}
                      className="h-11 min-h-11 gap-1 text-xs"
                    >
                      {creatingTask ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <CheckSquare className="size-4 text-primary" />
                      )}
                      <span>Criar Tarefa</span>
                    </Button>
                  ) : (
                    <Button asChild variant="outline" size="sm" className="h-11 min-h-11 gap-1 text-xs">
                      <a
                        href={`/workspace/tarefas?taskId=${activeThread.task_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <CheckSquare className="size-4 text-primary" />
                        <span>Ver Tarefa</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </Button>
                  ))}

                <Button asChild variant="outline" size="sm" className="h-11 min-h-11 gap-1 text-xs">
                  <a
                    href={`/workspace/copilot?prompt=${encodeURIComponent(
                      `Analise o e-mail corporativo "${activeThread.subject || ""}" de ${activeThread.from_email || "remetente"} (protocolo ${activeThread.trace_hash || activeThread.id}) e sugira os próximos passos.`,
                    )}`}
                  >
                    <Bot className="size-4 text-primary" />
                    <span>Abrir no Copilot</span>
                  </a>
                </Button>

                {!activeThread.ticket_id ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCreateTicketFromEmail}
                    disabled={creatingTicket}
                    className="h-11 min-h-11 gap-1 text-xs"
                  >
                    {creatingTicket ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <LifeBuoy className="size-4" />
                    )}
                    <span>Criar Ticket</span>
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm" className="h-11 min-h-11 gap-1 text-xs">
                    <a
                      href={`/workspace/suporte?ticketId=${activeThread.ticket_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <LifeBuoy className="size-4 text-info" />
                      <span>{activeThread.ticket_code || "Ver Ticket"}</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </Button>
                )}
              </div>
            </header>

            {/* Conteúdo rolável da conversa */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <h2 className="text-lg font-semibold text-foreground break-words">
                    {activeThread.subject}
                  </h2>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="font-mono text-xs gap-1">
                      <Hash className="size-3" />
                      <span>{activeThread.trace_hash}</span>
                    </Badge>
                    {categoryMeta && (
                      <Badge variant="outline" className={cn("text-xs", categoryMeta.badgeClass)}>
                        {categoryMeta.label}
                      </Badge>
                    )}
                    {activeThread.ai_urgency && activeThread.ai_urgency !== "normal" && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs",
                          EMAIL_URGENCY_META[activeThread.ai_urgency as keyof typeof EMAIL_URGENCY_META]?.badgeClass,
                        )}
                      >
                        Urgência: {EMAIL_URGENCY_META[activeThread.ai_urgency as keyof typeof EMAIL_URGENCY_META]?.label}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Barra de Vínculos Omnichannel */}
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  {detail?.linkedCustomer && (
                    <Badge variant="outline" className="gap-1 text-xs py-1">
                      <UserCheck className="size-3.5 text-primary" />
                      <span>Cliente: {detail.linkedCustomer.full_name}</span>
                    </Badge>
                  )}
                  {detail?.linkedTicket && (
                    <Badge variant="outline" className="gap-1 text-xs py-1">
                      <LifeBuoy className="size-3.5 text-info" />
                      <span>
                        Ticket {detail.linkedTicket.ticket_code || activeThread.ticket_code} ({detail.linkedTicket.status})
                      </span>
                    </Badge>
                  )}
                  {detail?.linkedChatThread && (
                    <Badge variant="outline" className="gap-1 text-xs py-1">
                      <MessageSquare className="size-3.5 text-primary" />
                      <span>WhatsApp: {detail.linkedChatThread.guest_name || detail.linkedChatThread.primary_phone_e164}</span>
                    </Badge>
                  )}
                  {activeThread.pnr_locator && (
                    <Badge variant="outline" className="font-mono text-xs py-1">
                      PNR: {activeThread.pnr_locator}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Alerta de Segurança & Quarentena */}
              <EmailSecurityBanner
                threatLevel={activeThread.security_threat_level}
                securityScore={activeThread.security_score}
                flags={activeThread.security_flags}
                promptInjectionDetected={activeThread.prompt_injection_detected}
                isQuarantined={activeThread.is_quarantined}
              />

              {/* Resumo & Sugestão da IA */}
              {(activeThread.ai_summary || activeThread.ai_suggested_reply) && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-primary flex items-center gap-2">
                      <Bot className="size-4" />
                      <span>Resumo Inteligente da IA</span>
                    </span>
                    {activeThread.ai_suggested_reply && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setReplyText(activeThread.ai_suggested_reply)}
                        className="h-11 min-h-11 text-xs gap-1"
                      >
                        <SlidersHorizontal className="size-3.5" />
                        <span>Usar Sugestão</span>
                      </Button>
                    )}
                  </div>
                  {activeThread.ai_summary && (
                    <p className="text-xs text-foreground leading-relaxed">{activeThread.ai_summary}</p>
                  )}
                </div>
              )}

              {/* Mensagens da Thread */}
              <div className="space-y-4">
                {activeMessages.map((msg) => {
                  const isOutbound = msg.direction === "outbound";
                  const isInternal = msg.direction === "internal_note";
                  return (
                    <article
                      key={msg.id}
                      className={cn(
                        "rounded-xl border p-4 space-y-2",
                        isInternal
                          ? "border-warning/30 bg-warning/10"
                          : isOutbound
                            ? "border-primary/25 bg-primary/5"
                            : "border-border bg-card",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-foreground">
                              {msg.from_name || msg.from_email}
                            </p>
                            {isInternal && (
                              <Badge variant="outline" className="text-xs bg-warning/15 text-warning-strong border-warning/30">
                                Nota Interna
                              </Badge>
                            )}
                          </div>
                          {!isInternal && (
                            <p className="text-xs text-muted-foreground truncate">
                              De: {msg.from_email} · Para:{" "}
                              {Array.isArray(msg.to_emails) ? msg.to_emails.join(", ") : ""}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {!isInternal && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setForwardMsgId(msg.id);
                                setForwardTo("");
                                setForwardNote("");
                              }}
                              className="h-11 min-h-11 px-2 text-xs gap-1"
                            >
                              <Send className="size-3.5" />
                              <span>Encaminhar</span>
                            </Button>
                          )}
                          <span className="text-xs text-muted-foreground font-mono">
                            {new Date(msg.created_at).toLocaleString("pt-BR")}
                          </span>
                        </div>
                      </div>
                      {msg.body_html || msg.sanitized_html ? (
                        <EmailHtmlFrame
                          html={msg.sanitized_html || msg.body_html}
                          fallbackText={msg.body_text}
                          trackersBlocked={msg.trackers_blocked || 0}
                          isQuarantined={Boolean(activeThread.is_quarantined)}
                        />
                      ) : (
                        <div className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed pt-1">
                          {msg.body_text}
                        </div>
                      )}
                      <EmailAttachmentsBar attachments={msg.attachments} storeId={storeId} />
                    </article>
                  );
                })}
              </div>

              {/* Ação rápida: Enviar para WhatsApp vinculado */}
              {detail?.linkedChatThread && (
                <div className="rounded-xl border border-border bg-muted/20 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Input
                    value={waForwardText}
                    onChange={(e) => setWaForwardText(e.target.value)}
                    placeholder="Enviar nota/atualização deste e-mail para o WhatsApp vinculado..."
                    className="h-11 text-xs flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleForwardToWhatsApp}
                    disabled={forwardingWa}
                    className="h-11 min-h-11 gap-1 text-xs shrink-0"
                  >
                    <MessageSquare className="size-4 text-primary" />
                    <span>Notificar WhatsApp</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Caixa de Resposta Rápida */}
            <form onSubmit={handleSendReply} className="p-3 sm:p-4 border-t border-border bg-muted/10 space-y-3">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={replyMode === "reply" ? "default" : "outline"}
                  onClick={() => setReplyMode("reply")}
                  className="h-11 min-h-11 text-xs"
                >
                  Responder E-mail
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={replyMode === "internal_note" ? "default" : "outline"}
                  onClick={() => setReplyMode("internal_note")}
                  className="h-11 min-h-11 text-xs"
                >
                  Nota Interna (Equipe)
                </Button>
              </div>
              <Textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={
                  replyMode === "internal_note"
                    ? "Adicionar observação interna para o time (não será enviada ao destinatário)..."
                    : `Responder com rastreio automático (${activeThread.trace_hash})...`
                }
                rows={3}
                className="text-sm resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateAiDraft}
                    disabled={generatingDraft}
                    className="h-11 min-h-11 gap-1 text-xs"
                  >
                    {generatingDraft ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <SlidersHorizontal className="size-4 text-primary" />
                    )}
                    <span>Sugerir com IA</span>
                  </Button>
                  {activeThread.ticket_id && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncTicketOnReply}
                        onChange={(e) => setSyncTicketOnReply(e.target.checked)}
                      />
                      <span>Espelhar no Ticket</span>
                    </label>
                  )}
                  {activeThread.chat_thread_id && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notifyWaOnReply}
                        onChange={(e) => setNotifyWaOnReply(e.target.checked)}
                      />
                      <span>Notificar WhatsApp</span>
                    </label>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="h-11 min-h-11 gap-2 px-5 text-xs font-semibold"
                >
                  {sendingReply ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  <span>Enviar Resposta</span>
                </Button>
              </div>
            </form>
          </>
        )}
      </section>

      {/* MODAL ENCAMINHAR E-MAIL */}
      <Dialog open={Boolean(forwardMsgId)} onOpenChange={(open) => !open && setForwardMsgId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Encaminhar E-mail</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!forwardMsgId) return;
              const toList = forwardTo.split(/[,;\s]+/).map((s) => s.trim()).filter((s) => s.includes("@"));
              if (toList.length === 0) {
                toast.error("Informe ao menos um destinatário válido.");
                return;
              }
              setForwardingEmail(true);
              try {
                await forwardCorporateEmail({
                  data: {
                    storeId,
                    sourceMessageId: forwardMsgId,
                    toEmails: toList,
                    note: forwardNote.trim() || undefined,
                  },
                });
                setForwardMsgId(null);
                toast.success("E-mail encaminhado.");
                if (selectedThreadId) await loadThreadDetail(selectedThreadId);
              } catch (err: any) {
                toast.error(err?.message || "Erro ao encaminhar.");
              } finally {
                setForwardingEmail(false);
              }
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label className="text-xs">Para</Label>
              <Input value={forwardTo} onChange={(e) => setForwardTo(e.target.value)} placeholder="destino@empresa.com.br" className="h-11 text-xs" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Nota adicional (opcional)</Label>
              <Textarea value={forwardNote} onChange={(e) => setForwardNote(e.target.value)} rows={3} className="text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForwardMsgId(null)} className="h-11 min-h-11 text-xs">
                Cancelar
              </Button>
              <Button type="submit" disabled={forwardingEmail} className="h-11 min-h-11 text-xs font-semibold">
                {forwardingEmail ? "Encaminhando..." : "Encaminhar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL ESCREVER NOVO E-MAIL */}
      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <PenSquare className="size-4 text-primary" />
              <span>Novo E-mail Corporativo</span>
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSendCompose} className="space-y-4">
            {mailboxes.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="compose-from" className="text-xs">Remetente</Label>
                <select
                  id="compose-from"
                  value={composeMailbox}
                  onChange={(e) => setComposeMailbox(e.target.value)}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-xs"
                >
                  <option value="">Caixa padrão da operação</option>
                  {mailboxes.map((mb: any) => (
                    <option key={mb.id} value={mb.address}>
                      {mb.displayName} ({mb.address})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="compose-to" className="text-xs">Para</Label>
              <Input
                id="compose-to"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="cliente@email.com, atendimento@operadora.com.br"
                className="h-11 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="compose-cc" className="text-xs">CC (opcional)</Label>
                <Input
                  id="compose-cc"
                  value={composeCc}
                  onChange={(e) => setComposeCc(e.target.value)}
                  placeholder="copia@empresa.com.br"
                  className="h-11 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="compose-bcc" className="text-xs">CCO / Cópia Oculta (opcional)</Label>
                <Input
                  id="compose-bcc"
                  value={composeBcc}
                  onChange={(e) => setComposeBcc(e.target.value)}
                  placeholder="oculto@empresa.com.br"
                  className="h-11 text-sm"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="compose-subject" className="text-xs">Assunto</Label>
              <Input
                id="compose-subject"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Assunto do e-mail (o #EML será gerado automaticamente)"
                className="h-11 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="compose-operator" className="text-xs">Operadora / Fornecedor (opcional)</Label>
                <Input
                  id="compose-operator"
                  value={composeOperator}
                  onChange={(e) => setComposeOperator(e.target.value)}
                  placeholder="Ex: CVC, Azul, Orinter"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="compose-pnr" className="text-xs">Localizador PNR (opcional)</Label>
                <Input
                  id="compose-pnr"
                  value={composePnr}
                  onChange={(e) => setComposePnr(e.target.value)}
                  placeholder="Ex: ABC123"
                  className="h-11 text-xs font-mono uppercase"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="compose-body" className="text-xs">Mensagem</Label>
              <Textarea
                id="compose-body"
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                rows={6}
                placeholder="Escreva sua mensagem..."
                className="text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-2">
                <Label htmlFor="compose-schedule" className="text-xs">Agendar envio (opcional)</Label>
                <Input
                  id="compose-schedule"
                  type="datetime-local"
                  value={composeScheduledAt}
                  onChange={(e) => setComposeScheduledAt(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>
              <label className="h-11 px-3 rounded-md border border-border flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>Enviar com Alias Anônimo</span>
                <input
                  type="checkbox"
                  checked={composeAnonymous}
                  onChange={(e) => setComposeAnonymous(e.target.checked)}
                />
              </label>
            </div>

            <div className="space-y-2">
              <Label htmlFor="compose-attach" className="text-xs">Anexar arquivos (verificação anti-malware automática)</Label>
              <Input
                id="compose-attach"
                type="file"
                disabled={uploadingAttachment}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingAttachment(true);
                  try {
                    const b64 = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result || ""));
                      reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
                      reader.readAsDataURL(file);
                    });
                    const uploaded = await uploadCorporateEmailAttachment({
                      data: {
                        storeId,
                        filename: file.name,
                        mimeType: file.type || "application/octet-stream",
                        base64Content: b64,
                      },
                    });
                    setComposeAttachments((prev) => [...prev, uploaded.attachment]);
                    toast.success(`Anexo "${file.name}" verificado e adicionado.`);
                  } catch (err: any) {
                    toast.error(err?.message || "Anexo bloqueado.");
                  } finally {
                    setUploadingAttachment(false);
                    e.target.value = "";
                  }
                }}
                className="h-11 text-xs"
              />
              {composeAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {composeAttachments.map((att, idx) => (
                    <Badge key={`${att.filename}-${idx}`} variant="secondary" className="text-xs">
                      {att.filename}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  if (!composeSubject.trim() || !composeBody.trim()) {
                    toast.error("Informe assunto e mensagem para salvar rascunho.");
                    return;
                  }
                  await sendCorporateEmail({
                    data: {
                      storeId,
                      mailboxAddress: composeMailbox || undefined,
                      toEmails: composeTo.split(/[,;\s]+/).map((s) => s.trim()).filter((s) => s.includes("@")),
                      subject: composeSubject.trim(),
                      bodyText: composeBody.trim(),
                      isDraft: true,
                    },
                  });
                  setComposeOpen(false);
                  toast.success("Rascunho salvo.");
                  await loadThreads();
                }}
                className="h-11 min-h-11 text-xs"
              >
                Salvar Rascunho
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setComposeOpen(false)}
                className="h-11 min-h-11 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={sendingCompose || uploadingAttachment}
                className="h-11 min-h-11 gap-2 text-xs font-semibold"
              >
                {sendingCompose ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Send className="size-4" />
                )}
                <span>{composeScheduledAt ? "Agendar Envio" : "Enviar E-mail"}</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL VINCULAR CLIENTE / TICKET / WHATSAPP */}
      <Dialog open={linkModalOpen} onOpenChange={setLinkModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Link2 className="size-4 text-primary" />
              <span>Vincular E-mail a Cliente, Ticket ou WhatsApp</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="Buscar cliente, #TK-XXXX ou conversa WhatsApp..."
              className="h-11 text-xs"
            />

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Clientes (CRM)</p>
                {linkOptions.customers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleLinkEntity({ customerId: c.id })}
                    className="w-full h-11 px-3 rounded-lg border border-border hover:bg-muted flex items-center justify-between text-xs text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate font-medium">
                      {c.full_name} {c.email ? `(${c.email})` : ""}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground shrink-0" />
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Tickets de Suporte</p>
                {linkOptions.tickets.map((tkt) => (
                  <button
                    key={tkt.id}
                    type="button"
                    onClick={() => handleLinkEntity({ ticketId: tkt.id })}
                    className="w-full h-11 px-3 rounded-lg border border-border hover:bg-muted flex items-center justify-between text-xs text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate font-medium">
                      {tkt.ticket_code || `#${tkt.ticket_number}`} · {tkt.subject}
                    </span>
                    <CheckCircle2 className="size-4 text-muted-foreground shrink-0" />
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Conversas WhatsApp</p>
                {linkOptions.chatThreads.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleLinkEntity({ chatThreadId: ch.id })}
                    className="w-full h-11 px-3 rounded-lg border border-border hover:bg-muted flex items-center justify-between text-xs text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate font-medium">
                      {ch.guest_name || ch.primary_phone_e164 || "Conversa"}
                    </span>
                    <MessageSquare className="size-4 text-muted-foreground shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
