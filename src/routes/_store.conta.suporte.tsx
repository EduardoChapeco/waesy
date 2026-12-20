import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { MessagesSquare, Send, ChevronLeft, Lock, Plus, CheckCircle2, Paperclip, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/lib/datetime";
import { getBrowserClient } from "@/lib/supabase";
import { TaskMediaAttachmentsPanel } from "@/components/tasks/task-media-and-links";
import type { TaskAttachmentItem } from "@/lib/tasks/pipe-engine";
import {
  getTicketThread,
  sendTicketMessage,
  listCustomerTickets,
  listCustomerSupportContextOptions,
  createCustomerTicket,
  closeCustomerTicket,
  submitCustomerTicketCsat,
  filterPublicSupportMessages,
} from "@/services/support-tickets.functions";
import { NativeMobileHeader } from "@/components/navigation/native-mobile-header";
import { ErrorState } from "@/components/state/states";

export const Route = createFileRoute("/_store/conta/suporte")({
  head: () => ({ meta: [{ title: "Atendimento e Suporte | Waesy" }] }),
  loader: async () => {
    try {
      const [ticketsRes, contextRes] = await Promise.allSettled([
        listCustomerTickets(),
        listCustomerSupportContextOptions(),
      ]);
      const loadError =
        ticketsRes.status === "rejected"
          ? ticketsRes.reason instanceof Error
            ? ticketsRes.reason.message
            : "Não foi possível carregar seus chamados."
          : null;
      return {
        tickets: ticketsRes.status === "fulfilled" ? ticketsRes.value || [] : [],
        contextOptions:
          contextRes.status === "fulfilled" && contextRes.value
            ? contextRes.value
            : { orders: [], stores: [] },
        loadError,
      };
    } catch (err) {
      console.error("[loader:_store.conta.suporte] Unhandled loader error:", err);
      return {
        tickets: [] as any[],
        contextOptions: { orders: [] as any[], stores: [] as any[] },
        loadError: err instanceof Error ? err.message : "Erro inesperado ao carregar atendimentos.",
      };
    }
  },
  component: CustomerSupportPage,
});

function CustomerSupportPage() {
  const loaderData = Route.useLoaderData() as any;
  const tickets = Array.isArray(loaderData) ? loaderData : (loaderData?.tickets || []);
  const loadError: string | null = !Array.isArray(loaderData) ? loaderData?.loadError || null : null;
  const supportContextOptions = (!Array.isArray(loaderData) && loaderData?.contextOptions) || { orders: [], stores: [] };
  const router = useRouter();

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [thread, setThread] = useState<any>(null);
  const [message, setMessage] = useState("");
  const [replyAttachments, setReplyAttachments] = useState<TaskAttachmentItem[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);

  // CSAT cliente ao encerrar/resolver
  const [csatScore, setCsatScore] = useState(5);
  const [csatComment, setCsatComment] = useState("");
  const [savingCsat, setSavingCsat] = useState(false);

  // Modal de Novo Chamado
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newContextType, setNewContextType] = useState<"general" | "order" | "rma">("general");
  const [newStoreId, setNewStoreId] = useState<string>("");
  const [newOrderId, setNewOrderId] = useState<string>("");
  const [newMessage, setNewMessage] = useState("");
  const [creatingTicket, setCreatingTicket] = useState(false);

  useEffect(() => {
    if (selectedTicketId) {
      void loadThread(selectedTicketId);
    }
  }, [selectedTicketId]);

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
      .channel(`customer-ticket-live:${selectedTicketId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "ticket_messages", filter: `ticket_id=eq.${selectedTicketId}` },
        () => {
          void loadThread(selectedTicketId);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedTicketId]);

  const loadThread = async (id: string) => {
    setLoadingThread(true);
    try {
      const data = await getTicketThread({ data: { ticketId: id } });
      setThread(data);
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao carregar atendimento");
      setSelectedTicketId(null);
    } finally {
      setLoadingThread(false);
    }
  };

  const handleSend = async () => {
    if ((!message.trim() && replyAttachments.length === 0) || !selectedTicketId) return;

    setSending(true);
    try {
      await sendTicketMessage({
        data: {
          ticketId: selectedTicketId,
          content: message.trim() || "Anexo enviado pelo cliente.",
          isInternal: false,
          attachments: replyAttachments.length > 0 ? replyAttachments : undefined,
        },
      });
      setMessage("");
      setReplyAttachments([]);
      setShowAttach(false);
      await loadThread(selectedTicketId);
      router.invalidate();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao enviar mensagem");
    } finally {
      setSending(false);
    }
  };

  const handleSaveCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId) return;
    setSavingCsat(true);
    try {
      const res = await submitCustomerTicketCsat({
        data: { ticketId: selectedTicketId, score: csatScore, comment: csatComment.trim() || undefined },
      });
      setThread((prev: any) => (prev ? { ...prev, csat: res } : prev));
      setCsatComment("");
      toast.success(`Avaliação ${csatScore}/5 registrada`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar avaliação");
    } finally {
      setSavingCsat(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim() || !newMessage.trim()) {
      toast.error("Preencha o assunto e a mensagem do chamado.");
      return;
    }

    setCreatingTicket(true);
    try {
      const selectedOrderObj = (supportContextOptions.orders || []).find((o: any) => o.id === newOrderId);
      const effectiveTargetStoreId = selectedOrderObj?.storeId || newStoreId || undefined;
      const created = await createCustomerTicket({
        data: {
          storeId: effectiveTargetStoreId,
          subject: newSubject.trim(),
          message: newMessage.trim(),
          contextType: newContextType,
          contextId: (newContextType === "order" || newContextType === "rma") && newOrderId ? newOrderId : undefined,
        },
      });

      toast.success("Chamado aberto com sucesso!");
      setIsNewTicketOpen(false);
      setNewSubject("");
      setNewMessage("");
      setNewStoreId("");
      setNewOrderId("");
      setNewContextType("general");
      await router.invalidate();
      if (created?.id) {
        setSelectedTicketId(created.id);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao abrir chamado.");
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleCloseTicket = async () => {
    if (!selectedTicketId) return;
    try {
      await closeCustomerTicket({ data: { ticketId: selectedTicketId } });
      toast.success("Chamado encerrado.");
      await loadThread(selectedTicketId);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao encerrar chamado.");
    }
  };

  const selectedTicket = tickets.find((t: any) => t.id === selectedTicketId);

  const newTicketButton = (
    <Button
      size="sm"
      onClick={() => setIsNewTicketOpen(true)}
      className="font-bold gap-2 h-11 min-h-11 sm:h-9 rounded-lg text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Plus className="size-4 shrink-0" />
      <span>Novo Chamado</span>
    </Button>
  );

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-6 pb-safe pb-24 px-0 sm:px-4 md:px-0 flex flex-col flex-1 min-h-96">
      {/* ── 0. Native Mobile Header (<768px) ── */}
      <NativeMobileHeader
        title={selectedTicketId ? (thread?.subject || selectedTicket?.subject || "Atendimento") : "Atendimento"}
        fallbackHref="/conta"
        onBack={selectedTicketId ? () => setSelectedTicketId(null) : undefined}
        mobileOnly
        rightAction={!selectedTicketId ? newTicketButton : undefined}
      />

      {/* ── 1. Clean Minimalist Header (Desktop >=768px) ── */}
      <div className="hidden md:flex items-center justify-between gap-4 border-b border-border/40 pb-3 pt-1">
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Atendimento
          </h1>
          {Array.isArray(tickets) && tickets.length > 0 && (
            <Badge variant="secondary" className="text-xs font-mono font-bold px-2 py-1 rounded-full">
              {tickets.length}
            </Badge>
          )}
        </div>

        {newTicketButton}
      </div>

      <div className="flex-1 bg-card rounded-lg border border-border/60 overflow-hidden flex flex-col md:flex-row">
        {/* Ticket List - Responsive hide when a ticket is selected on mobile */}
        <div
          className={`w-full md:w-80 border-r border-border/40 bg-muted/5 flex flex-col ${selectedTicketId ? "hidden md:flex" : "flex"}`}
        >
          <div className="p-4 border-b border-border/40 text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
            Chamados Abertos
          </div>
          <div className="flex-1 overflow-y-auto no-scrollbar">
            {loadError ? (
              <div className="p-4">
                <ErrorState
                  title="Falha ao carregar chamados"
                  description={loadError}
                  onRetry={() => void router.invalidate()}
                />
              </div>
            ) : tickets.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center mt-10 p-4 space-y-3">
                <p>Você ainda não possui nenhum atendimento aberto.</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsNewTicketOpen(true)}
                  className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Plus className="size-4" />
                  <span>Abrir Chamado</span>
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border/20">
                {tickets.map((t: any) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`w-full text-left p-4 hover:bg-muted/40 active:bg-muted/60 transition-colors cursor-pointer ${
                      selectedTicketId === t.id ? "bg-muted/60 border-l-2 border-l-primary" : "border-l-2 border-l-transparent"
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-semibold text-xs text-foreground truncate pr-2">{t.subject}</span>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <span className="text-xs text-muted-foreground font-mono">
                        {formatDate(t.updated_at)}
                      </span>
                      {t.status === "open" && (
                        <Badge variant="secondary" className="text-xs px-2 py-0">
                          Aguardando Loja
                        </Badge>
                      )}
                      {t.status === "pending" && (
                        <Badge variant="destructive" className="text-xs px-2 py-0 font-bold">
                          Sua Vez
                        </Badge>
                      )}
                      {t.status === "resolved" && (
                        <Badge variant="outline" className="text-xs px-2 py-0 text-emerald-600 border-emerald-500/30">
                          Resolvido
                        </Badge>
                      )}
                      {t.status === "closed" && (
                        <Badge variant="outline" className="text-xs px-2 py-0">
                          Encerrado
                        </Badge>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Chat Area */}
        <div
          className={`flex-1 flex flex-col bg-background/50 relative ${!selectedTicketId ? "hidden md:flex" : "flex"}`}
        >
          {!selectedTicketId ? (
            <div className="flex-1 flex flex-col justify-center items-center p-6 text-center">
              <MessagesSquare className="size-10 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-semibold text-foreground">Selecione um Chamado</p>
              <p className="text-xs text-muted-foreground max-w-xs mt-1">
                Escolha um atendimento na lista à esquerda ou inicie um novo chamado para falar com o suporte.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="p-3 sm:p-4 border-b bg-card flex justify-between items-center gap-3">
                <div className="flex items-center gap-2 truncate">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="md:hidden size-11 min-h-11 min-w-11"
                    onClick={() => setSelectedTicketId(null)}
                    aria-label="Voltar para lista de chamados"
                  >
                    <ChevronLeft className="size-5" />
                  </Button>
                  {loadingThread ? (
                    <div className="animate-pulse motion-reduce:animate-none h-4 bg-muted rounded w-40"></div>
                  ) : (
                    <div>
                      <div className="flex items-center gap-2">
                        {thread?.protocolCode && (
                          <span className="font-mono text-2xs font-bold text-primary">
                            {thread.protocolCode}
                          </span>
                        )}
                        <h3 className="font-semibold text-xs sm:text-sm text-foreground truncate">
                          {thread?.subject || selectedTicket?.subject}
                        </h3>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {thread?.storeName || selectedTicket?.storeName || "Suporte Waesy"}
                      </span>
                    </div>
                  )}
                </div>

                {thread?.ticketStatus !== "closed" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCloseTicket}
                    className="h-11 min-h-11 sm:h-8 px-3 text-xs text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
                  >
                    Encerrar
                  </Button>
                )}
              </div>

              {/* Messages Area */}
              <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-3">
                {/* Indicativo de Segurança Visual */}
                <div className="flex justify-center my-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-muted/40 text-xs text-muted-foreground select-none">
                    <Lock className="size-3 text-muted-foreground shrink-0" strokeWidth={1.75} />
                    <span>Mensagens protegidas com criptografia de ponta a ponta</span>
                  </div>
                </div>

                {filterPublicSupportMessages(thread?.messages || [])
                  .map((m: any) => (
                    <div key={m.id} className={`flex ${m.isMe ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-xs sm:max-w-md px-4 py-3 text-xs sm:text-sm leading-relaxed border-none ${
                          m.isMe
                            ? "bg-primary/10 text-foreground rounded-lg rounded-tr-xs"
                            : "bg-muted/70 text-foreground rounded-lg rounded-tl-xs"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            {m.attachments.map((att: any) => (
                              <a
                                key={att.id || att.url}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-background text-2xs text-primary hover:underline"
                              >
                                <Paperclip className="size-3" />
                                <span className="max-w-40 truncate">{att.name}</span>
                              </a>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 mt-1 text-xs text-muted-foreground">
                          <span>{m.isMe ? "Você" : m.senderName || "Atendimento"}</span>
                          <span>
                            {new Date(m.createdAt).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}

                {/* Pesquisa CSAT automática ao resolver ou encerrar */}
                {(thread?.ticketStatus === "resolved" || thread?.ticketStatus === "closed") && (
                  <div className="p-4 rounded-xl border border-border/70 bg-card space-y-3 mt-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground inline-flex items-center gap-2">
                        <Star className="size-4 text-warning-strong" />
                        <span>Avalie este atendimento (CSAT)</span>
                      </span>
                      {thread?.csat?.score && (
                        <Badge variant="secondary" className="font-mono text-xs">
                          {thread.csat.score}/5
                        </Badge>
                      )}
                    </div>
                    {thread?.csat?.score ? (
                      <p className="text-xs text-muted-foreground">
                        {thread.csat.comment || "Obrigado pela sua avaliação."}
                      </p>
                    ) : (
                      <form onSubmit={handleSaveCsat} className="space-y-3">
                        <div className="flex items-center gap-2">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setCsatScore(s)}
                              aria-label={`Nota ${s} de 5`}
                              className={`size-11 min-h-11 min-w-11 rounded-lg border text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                csatScore >= s
                                  ? "border-warning bg-warning/15 text-warning-strong"
                                  : "border-border bg-background text-muted-foreground"
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <Input
                            value={csatComment}
                            onChange={(e) => setCsatComment(e.target.value)}
                            placeholder="Comentário opcional..."
                            className="h-11 min-h-11 rounded-lg text-xs flex-1"
                          />
                          <Button type="submit" disabled={savingCsat} className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer">
                            {savingCsat ? "Enviando..." : "Enviar"}
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Message Input */}
              {thread?.ticketStatus !== "closed" ? (
                <div className="p-2 sm:p-3 border-t border-border/40 bg-background space-y-2">
                  {showAttach && thread?.storeId && (
                    <TaskMediaAttachmentsPanel
                      storeId={thread.storeId}
                      bucket="support-attachments"
                      compact
                      attachments={replyAttachments}
                      onChange={setReplyAttachments}
                    />
                  )}
                  <div className="flex items-center gap-2">
                    {thread?.storeId && (
                      <button
                        type="button"
                        onClick={() => setShowAttach((v) => !v)}
                        aria-label="Anexar arquivo"
                        className="size-11 min-h-11 min-w-11 flex items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:text-foreground cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Paperclip className="size-4" />
                      </button>
                    )}
                    <input
                      placeholder="Digite sua resposta..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleSend();
                      }}
                      className="flex-1 h-11 min-h-11 rounded-lg bg-muted/50 px-4 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary/20 transition-colors duration-200 border border-border/40"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      disabled={sending || (!message.trim() && replyAttachments.length === 0)}
                      className="size-11 min-h-11 min-w-11 flex items-center justify-center text-primary disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-80 transition-opacity cursor-pointer shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title="Enviar"
                      aria-label="Enviar mensagem"
                    >
                      <Send className="size-5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-muted/20 border-t border-border/30 text-center text-xs text-muted-foreground font-medium flex items-center justify-center gap-2">
                  <CheckCircle2 className="size-4 text-success" />
                  <span>Este atendimento foi encerrado.</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Dialog de Novo Chamado ── */}
      <Dialog open={isNewTicketOpen} onOpenChange={setIsNewTicketOpen}>
        <DialogContent className="sm:max-w-md p-5 sm:p-6 pt-safe-modal">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Novo Chamado</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateTicket} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="ticket-subject" className="text-xs font-semibold">
                Assunto do Chamado *
              </Label>
              <Input
                id="ticket-subject"
                required
                placeholder="Ex: Dúvida sobre pedido, entrega ou cancelamento"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                className="text-xs h-11 min-h-11 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ticket-category" className="text-xs font-semibold">
                Tipo de Atendimento
              </Label>
              <select
                id="ticket-category"
                value={newContextType}
                onChange={(e) => setNewContextType(e.target.value as any)}
                className="w-full h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="general">Geral / Dúvidas</option>
                <option value="order">Referente a um Pedido</option>
                <option value="rma">Troca ou Devolução (RMA)</option>
              </select>
            </div>

            {(newContextType === "order" || newContextType === "rma") && (supportContextOptions.orders || []).length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="ticket-order" className="text-xs font-semibold">
                  Pedido Relacionado
                </Label>
                <select
                  id="ticket-order"
                  value={newOrderId}
                  onChange={(e) => {
                    const ordId = e.target.value;
                    setNewOrderId(ordId);
                    const matched = (supportContextOptions.orders || []).find((o: any) => o.id === ordId);
                    if (matched?.storeId) setNewStoreId(matched.storeId);
                  }}
                  className="w-full h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Selecionar pedido recente...</option>
                  {(supportContextOptions.orders || []).map((ord: any) => (
                    <option key={ord.id} value={ord.id}>
                      #{ord.orderNumber} — {ord.storeName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(supportContextOptions.stores || []).length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="ticket-store" className="text-xs font-semibold">
                  Destino do Atendimento
                </Label>
                <select
                  id="ticket-store"
                  value={newStoreId}
                  onChange={(e) => setNewStoreId(e.target.value)}
                  className="w-full h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Suporte Plataforma Waesy</option>
                  {(supportContextOptions.stores || []).map((st: any) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="ticket-message" className="text-xs font-semibold">
                Mensagem Inicial *
              </Label>
              <Textarea
                id="ticket-message"
                required
                rows={4}
                placeholder="Descreva detalhadamente o que aconteceu para agilizar o atendimento..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="text-xs resize-none rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsNewTicketOpen(false)}
                className="text-xs h-11 min-h-11 px-4 rounded-lg"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={creatingTicket}
                className="font-bold text-xs h-11 min-h-11 px-4 rounded-lg focus-visible:ring-2 focus-visible:ring-primary"
              >
                {creatingTicket ? "Abrindo Chamado..." : "Enviar Chamado"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
