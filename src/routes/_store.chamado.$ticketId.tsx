import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Star,
  ShieldCheck,
  UserCheck,
  MessageSquare,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
  Send,
  Paperclip,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/datetime";
import { getBrowserClient } from "@/lib/supabase";
import { TaskMediaAttachmentsPanel } from "@/components/tasks/task-media-and-links";
import type { TaskAttachmentItem } from "@/lib/tasks/pipe-engine";
import {
  getUnifiedPublicTicketPortal,
  postPublicPortalTicketMessage,
  submitUnifiedPublicTicketCsat,
  filterPublicSupportMessages,
} from "@/services/support-tickets.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/_store/chamado/$ticketId")({
  head: () => ({
    meta: [{ title: "Acompanhamento de Atendimento | Waesy" }],
  }),
  loader: async ({ params }) => {
    try {
      const tracking = await getUnifiedPublicTicketPortal({
        data: { ticketId: params.ticketId },
      });
      return { tracking, error: null };
    } catch (err: any) {
      return {
        tracking: null,
        error: err?.message || "Não foi possível localizar este protocolo de atendimento.",
      };
    }
  },
  component: PublicTicketTrackingPage,
});

function PublicTicketTrackingPage() {
  const loaderData = (Route.useLoaderData() as any) || {};
  const { ticketId } = (Route.useParams() as any) || {};

  const [tracking, setTracking] = useState<any>(loaderData.tracking || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(loaderData.error || null);

  // Envio de mensagem e anexos pelo cliente
  const [replyText, setReplyText] = useState("");
  const [replyAttachments, setReplyAttachments] = useState<TaskAttachmentItem[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);

  const [rating, setRating] = useState<number>(tracking?.csat?.rating || 5);
  const [problemResolved, setProblemResolved] = useState<boolean>(
    tracking?.csat?.problemResolved ?? true,
  );
  const [comment, setComment] = useState<string>(tracking?.csat?.comment || "");
  const [submittingCsat, setSubmittingCsat] = useState(false);

  const handleReload = async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await getUnifiedPublicTicketPortal({ data: { ticketId } });
      setTracking(fresh);
    } catch (err: any) {
      setError(err?.message || "Erro ao recarregar protocolo.");
    } finally {
      setLoading(false);
    }
  };

  // Realtime público (recarrega via BFF blindado contra notas internas)
  useEffect(() => {
    if (!tracking?.id || typeof window === "undefined") return;
    let supabase: any = null;
    try {
      supabase = getBrowserClient();
    } catch {
      return;
    }
    if (!supabase) return;

    const channel = supabase
      .channel(`public-ticket-live:${tracking.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "operator_support_messages", filter: `ticket_id=eq.${tracking.id}` },
        () => {
          void getUnifiedPublicTicketPortal({ data: { ticketId } }).then(setTracking).catch(() => null);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tracking?.id, ticketId]);

  const handleSendPublicMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() && replyAttachments.length === 0) return;
    setSendingMsg(true);
    try {
      await postPublicPortalTicketMessage({
        data: {
          ticketId,
          message: replyText.trim() || "Anexo enviado pelo cliente.",
          attachments: replyAttachments.length > 0 ? replyAttachments : undefined,
        },
      });
      setReplyText("");
      setReplyAttachments([]);
      setShowAttach(false);
      toast.success("Mensagem enviada para a equipe de atendimento");
      await handleReload();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mensagem.");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSubmitCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCsat(true);
    try {
      const res = await submitUnifiedPublicTicketCsat({
        data: {
          ticketId,
          rating,
          comment: comment.trim() || undefined,
          problemResolved,
        },
      });
      setTracking((prev: any) =>
        prev
          ? {
              ...prev,
              status: res.reopened ? "action_required" : "resolved",
              csat: res.csat,
            }
          : prev,
      );
      toast.success(
        problemResolved
          ? "Avaliação registrada! Obrigado por validar o atendimento."
          : "Chamado reaberto! Nossa equipe já foi acionada.",
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar avaliação.");
    } finally {
      setSubmittingCsat(false);
    }
  };

  if (loading && !tracking) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-4">
        <div className="h-24 rounded-2xl bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-64 rounded-2xl bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (error || !tracking) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="size-12 rounded-2xl bg-muted text-foreground flex items-center justify-center mx-auto">
          <AlertTriangle className="size-6" />
        </div>
        <h1 className="text-lg font-bold text-foreground">Protocolo não localizado</h1>
        <p className="text-xs text-muted-foreground">
          {error || "Verifique o link recebido ou tente novamente."}
        </p>
        <div className="flex items-center justify-center gap-2">
          <Button
            type="button"
            onClick={() => void handleReload()}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Atualizar</span>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link to="/conta/suporte">
              <ArrowLeft className="size-4 mr-1" />
              <span>Meus Chamados</span>
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const steps = Array.isArray(tracking.steps) ? tracking.steps : [];
  const publicMessages = filterPublicSupportMessages(
    Array.isArray(tracking.publicMessages) ? tracking.publicMessages : [],
  );

  return (
    <div className="max-w-3xl mx-auto px-0 sm:px-4 py-6 sm:py-10 pb-32 pb-safe space-y-6">
      {/* Cabeçalho do Protocolo */}
      <div className="rounded-2xl bg-card border border-border/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-xs font-mono font-bold px-3 py-1">
              {tracking.protocolCode}
            </Badge>
            <Badge
              variant={tracking.status === "resolved" || tracking.status === "closed" ? "default" : "secondary"}
              className="text-xs font-bold px-3 py-1"
            >
              {tracking.status === "resolved" || tracking.status === "closed"
                ? "Resolvido"
                : tracking.status === "waiting_customer"
                  ? "Aguardando seu retorno"
                  : tracking.status === "action_required"
                    ? "Reaberto / Em Revisão"
                    : "Em Atendimento"}
            </Badge>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleReload()}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Atualizar</span>
          </Button>
        </div>

        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-foreground">{tracking.title}</h1>
          {tracking.description && (
            <p className="text-xs sm:text-sm text-muted-foreground whitespace-pre-line break-words">
              {tracking.description}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="rounded-xl bg-muted/50 p-3 space-y-1">
            <span className="text-xs text-muted-foreground block">Estabelecimento</span>
            <span className="text-xs font-bold text-foreground block truncate">{tracking.storeName}</span>
          </div>
          <div className="rounded-xl bg-muted/50 p-3 space-y-1">
            <span className="text-xs text-muted-foreground block">Categoria</span>
            <span className="text-xs font-bold text-foreground uppercase block truncate">{tracking.department}</span>
          </div>
          <div className="rounded-xl bg-muted/50 p-3 space-y-1">
            <span className="text-xs text-muted-foreground block">Atendente</span>
            <span className="text-xs font-bold text-foreground flex items-center gap-1 truncate">
              <UserCheck className="size-4 text-primary shrink-0" />
              <span>{tracking.assignedAgentName}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Linha do Tempo */}
      <div className="rounded-2xl bg-card border border-border/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Clock className="size-4 text-primary" />
            <span>Linha do Tempo</span>
          </h2>
          <Badge variant="secondary" className="text-xs font-mono">
            {steps.length} {steps.length === 1 ? "etapa" : "etapas"}
          </Badge>
        </div>

        {steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">Chamado recebido e em processamento.</p>
        ) : (
          <div className="space-y-2">
            {steps.map((step: any, idx: number) => (
              <div key={step.id || idx} className="flex items-start gap-3 rounded-xl bg-muted/40 p-3">
                <div className="size-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-mono text-xs font-bold shrink-0">
                  {idx + 1}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-foreground">{step.label}</p>
                  <p className="text-xs text-muted-foreground font-mono">
                    {step.created_at ? formatDate(step.created_at) : "Concluído"}
                  </p>
                </div>
                <CheckCircle2 className="size-4 text-primary shrink-0 mt-1" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mensagens Públicas + Envio de Resposta e Anexos pelo Cliente (Zero Notas Internas) */}
      <div className="rounded-2xl bg-card border border-border/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <MessageSquare className="size-4 text-primary" />
            <span>Conversa do Chamado</span>
          </h2>
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <ShieldCheck className="size-4 text-primary" />
            <span>Registro auditável</span>
          </span>
        </div>

        <div className="space-y-2 max-h-96 overflow-y-auto no-scrollbar">
          {publicMessages.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">
              Envie uma mensagem ou documento abaixo para falar com a equipe.
            </p>
          ) : (
            publicMessages.map((msg: any) => {
              const atts: TaskAttachmentItem[] = Array.isArray(msg.attachments) ? msg.attachments : [];
              return (
                <div
                  key={msg.id}
                  className={`p-3 rounded-xl text-xs space-y-2 ${
                    msg.isStaff ? "bg-muted/60 text-foreground" : "bg-primary/10 text-foreground"
                  }`}
                >
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span className="font-bold text-foreground">
                      {msg.isStaff ? (msg.authorName || tracking.assignedAgentName) : "Você"}
                    </span>
                    <span className="font-mono">{msg.createdAt ? formatDate(msg.createdAt) : ""}</span>
                  </div>
                  <p className="whitespace-pre-line break-words">{msg.message}</p>
                  {atts.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {atts.map((att) => (
                        <a
                          key={att.id || att.url}
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-background text-2xs text-primary hover:underline"
                        >
                          <Paperclip className="size-3" />
                          <span className="max-w-44 truncate">{att.name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {tracking.status !== "closed" && (
          <form onSubmit={handleSendPublicMessage} className="pt-3 border-t border-border/50 space-y-3">
            {showAttach && tracking.storeId && (
              <TaskMediaAttachmentsPanel
                storeId={tracking.storeId}
                bucket="support-attachments"
                compact
                attachments={replyAttachments}
                onChange={setReplyAttachments}
              />
            )}

            <div className="flex items-end gap-2">
              {tracking.storeId && (
                <Button
                  type="button"
                  variant={showAttach || replyAttachments.length > 0 ? "secondary" : "outline"}
                  size="icon"
                  onClick={() => setShowAttach((v) => !v)}
                  aria-label="Anexar arquivo"
                  className="size-11 min-h-11 min-w-11 rounded-lg shrink-0 cursor-pointer"
                >
                  <Paperclip className="size-4" />
                </Button>
              )}
              <Textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={2}
                placeholder="Escreva uma mensagem ou envie informações adicionais..."
                className="text-xs rounded-xl resize-none flex-1 min-h-11"
              />
              <Button
                type="submit"
                disabled={sendingMsg || (!replyText.trim() && replyAttachments.length === 0)}
                aria-label="Enviar mensagem"
                className="size-11 min-h-11 min-w-11 rounded-lg shrink-0 cursor-pointer"
              >
                <Send className="size-4" />
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Avaliação CSAT (1–5 estrelas + comentário + validação) */}
      <form onSubmit={handleSubmitCsat} className="rounded-2xl bg-card border border-border/60 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground">Avaliação CSAT</h2>
          {tracking.csat?.submittedAt && (
            <Badge variant="secondary" className="text-xs font-mono">
              {tracking.csat.rating}/5
            </Badge>
          )}
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-foreground block">
            Sua solicitação foi resolvida?
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setProblemResolved(true)}
              className={`h-11 min-h-11 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                problemResolved ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
              }`}
            >
              <CheckCircle2 className="size-4" />
              <span>Sim, resolvido</span>
            </button>
            <button
              type="button"
              onClick={() => setProblemResolved(false)}
              className={`h-11 min-h-11 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                !problemResolved ? "bg-foreground text-background" : "bg-muted text-foreground"
              }`}
            >
              <AlertTriangle className="size-4" />
              <span>Não, reabrir</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-foreground block">
            Nota do atendimento ({tracking.assignedAgentName})
          </span>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`Dar nota ${star} de 5`}
                className={`size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center font-bold text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  star <= rating ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                <Star className="size-4 fill-current" />
              </button>
            ))}
            <span className="text-xs font-bold text-foreground ml-2 font-mono">
              {rating}/5
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="csat-comment" className="text-xs font-semibold text-foreground block">
            Comentário (opcional)
          </label>
          <Textarea
            id="csat-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            placeholder="Conte como foi seu atendimento..."
            className="text-xs rounded-xl resize-none"
          />
        </div>

        <Button
          type="submit"
          disabled={submittingCsat}
          className="w-full h-11 min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          {submittingCsat
            ? "Registrando..."
            : problemResolved
              ? "Confirmar Resolução e Enviar Nota"
              : "Enviar Avaliação e Reabrir"}
        </Button>
      </form>
    </div>
  );
}
