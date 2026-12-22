import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Star, CornerDownRight, Send, Copy, Check, ShoppingBag, LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { listStoreDealReviews, respondToDealReview } from "@/services/deal-reviews.functions";
import { createSupportTicket } from "@/services/support-tickets.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { useWorkspaceStore } from "@/components/workspace/workspace-store-context";
import { SupportSubmoduleNavigation } from "@/components/support/SupportSubmoduleNavigation";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ErrorState } from "@/components/state/states";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/workspace/avaliacoes")({
  head: () => ({
    meta: [{ title: "Avaliações | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
      const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient).catch(() => null);
      const storeId = store?.id || undefined;
      const data = await listStoreDealReviews({ data: { storeId, limit: 50 } });
      return { initialData: data, initialStoreId: storeId || null };
    } catch (err: any) {
      console.error("[loader:workspace.avaliacoes] error:", err);
      return { initialData: { reviews: [], stats: null }, initialStoreId: null };
    }
  },
  component: WorkspaceReviewsPage,
});

export default function WorkspaceReviewsPage() {
  const { initialData, initialStoreId } = Route.useLoaderData();
  const activeStore = useWorkspaceStore<{ id?: string }>();
  const scopedStoreId = activeStore?.id || initialStoreId || undefined;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Estados de filtro e visão (Operação vs Dashboard)
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");
  const [filterRating, setFilterRating] = useState<"all" | "pending" | "5" | "critical">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const { data = initialData, isError: isReviewsError, error: reviewsError, refetch } = useQuery({
    queryKey: ["store-reviews-list", scopedStoreId || "none"],
    queryFn: () => listStoreDealReviews({ data: { storeId: scopedStoreId, limit: 50 } }),
    initialData: scopedStoreId === (initialStoreId || undefined) ? initialData : undefined,
    enabled: Boolean(scopedStoreId),
  });

  const reviews = data?.reviews || [];
  const stats = data?.stats || {
    average_rating: 0,
    total_reviews: 0,
    count_5_stars: 0,
    count_4_stars: 0,
    count_3_stars: 0,
    count_low_stars: 0,
    verified_percentage: 100,
  };

  // Mutação para responder avaliação
  const respondMutation = useMutation({
    mutationFn: (payload: { reviewId: string; responseComment: string }) =>
      respondToDealReview({ data: payload }),
    onSuccess: () => {
      toast.success("Resposta publicada com sucesso!");
      setReplyingToId(null);
      setReplyText("");
      queryClient.invalidateQueries({ queryKey: ["store-reviews-list", scopedStoreId || "none"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao publicar resposta.");
    },
  });

  const recoveryTicketMutation = useMutation({
    mutationFn: async (review: any) => {
      if (!scopedStoreId) throw new Error("Loja ativa não identificada.");
      return createSupportTicket({
        data: {
          store_id: scopedStoreId,
          subject: `Recuperação de avaliação ${review.rating}/5 — ${review.reviewer?.full_name || "Cliente"}`,
          category: "other",
          priority: review.rating <= 2 ? "high" : "normal",
          channel: "internal",
          customer_name: review.reviewer?.full_name || null,
          initial_message: `Chamado aberto a partir de avaliação crítica (${review.rating}/5)${review.classified?.title ? ` em "${review.classified.title}"` : ""}.\n\nComentário: ${review.comment || "(sem comentário escrito)"}`,
          attachment_urls: [],
        },
      });
    },
    onSuccess: (ticket: any) => {
      toast.success(`Chamado ${ticket?.ticket_code || ""} aberto para recuperação.`);
      if (ticket?.id) {
        void navigate({ to: "/workspace/suporte", search: { ticketId: ticket.id } });
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao abrir chamado de recuperação.");
    },
  });

  const handleSendReply = (reviewId: string) => {
    if (!replyText.trim()) {
      toast.error("Escreva uma resposta para o cliente.");
      return;
    }
    respondMutation.mutate({ reviewId, responseComment: replyText.trim() });
  };

  const handleCopyReviewLink = () => {
    if (typeof window !== "undefined") {
      const storeIdFromReviews = (reviews[0] as any)?.store_id || (data as any)?.storeId || "geral";
      const url = `${window.location.origin}/avaliar/loja-${storeIdFromReviews}`;
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast.success("Link do Review Booster copiado!");
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  // Filtragem de avaliações
  const filteredReviews = useMemo(() => {
    return reviews.filter((r: any) => {
      // Filtro por status / rating
      if (filterRating === "pending" && r.response_comment) return false;
      if (filterRating === "5" && r.rating !== 5) return false;
      if (filterRating === "critical" && (r.rating > 3 || r.rating <= 0)) return false;

      // Filtro por texto
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const clientName = r.reviewer?.full_name?.toLowerCase() || "";
        const comment = r.comment?.toLowerCase() || "";
        const itemTitle = r.classified?.title?.toLowerCase() || "";
        return clientName.includes(query) || comment.includes(query) || itemTitle.includes(query);
      }

      return true;
    });
  }, [reviews, filterRating, searchQuery]);

  const repliedCount = reviews.filter((r: any) => r.response_comment).length;
  const replyRate = reviews.length > 0 ? Math.round((repliedCount / reviews.length) * 100) : 100;

  return (
    <div className="w-full px-0 sm:px-4 md:px-0 py-4 space-y-5">
      <SupportSubmoduleNavigation activeModule="avaliacoes" />
      <WorkspaceCanonicalToolbar
        title="Avaliações"
        tabs={[
          { id: "all", label: "Todas", count: reviews.length },
          { id: "pending", label: "Sem Resposta", count: reviews.filter((r: any) => !r.response_comment).length },
          { id: "5", label: "5 Estrelas", count: stats.count_5_stars },
          { id: "critical", label: "Críticas", count: stats.count_3_stars + stats.count_low_stars },
          { id: "dashboard", label: "Visão Geral" },
        ]}
        activeTab={activeView === "dashboard" ? "dashboard" : filterRating}
        onTabChange={(tabId) => {
          if (tabId === "dashboard") {
            setActiveView("dashboard");
          } else {
            setActiveView("operacao");
            setFilterRating(tabId as any);
          }
        }}
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Buscar por cliente ou produto..."
        secondaryAction={{
          label: copiedLink ? "Link Copiado" : "Copiar Link",
          icon: copiedLink ? Check : Copy,
          onClick: handleCopyReviewLink,
          variant: "outline",
        }}
      />

      {isReviewsError && (
        <ErrorState
          title="Falha ao carregar avaliações"
          description={reviewsError instanceof Error ? reviewsError.message : "Não foi possível consultar as avaliações da loja."}
          onRetry={() => void refetch()}
        />
      )}

      {activeView === "dashboard" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border/60 rounded-xl p-5 space-y-2">
            <span className="text-xs text-muted-foreground font-medium">Nota Média da Loja</span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                {stats.average_rating.toFixed(1)}
              </span>
              <span className="text-xs text-muted-foreground">de 5.0</span>
            </div>
            <div className="flex items-center gap-1 text-warning-strong pt-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={cn(
                    "size-4",
                    s <= Math.round(stats.average_rating) && stats.total_reviews > 0 ? "fill-warning" : "text-muted-foreground/30",
                  )}
                />
              ))}
            </div>
          </div>

          <div className="bg-card border border-border/60 rounded-xl p-5 space-y-2">
            <span className="text-xs text-muted-foreground font-medium">Total de Avaliações</span>
            <div className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {stats.total_reviews}
            </div>
            <p className="text-xs text-muted-foreground">
              {stats.count_5_stars} avaliações 5 estrelas ({stats.total_reviews > 0 ? Math.round((stats.count_5_stars / stats.total_reviews) * 100) : 100}%)
            </p>
          </div>

          <div className="bg-card border border-border/60 rounded-xl p-5 space-y-2">
            <span className="text-xs text-muted-foreground font-medium">Taxa de Resposta</span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-success-strong tabular-nums">
                {replyRate}%
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {repliedCount} de {stats.total_reviews} avaliações respondidas
            </p>
          </div>

          <div className="bg-card border border-border/60 rounded-xl p-4 space-y-2 text-xs">
            <span className="text-xs text-muted-foreground font-medium block mb-1">Distribuição de Notas</span>
            {[
              { stars: 5, count: stats.count_5_stars },
              { stars: 4, count: stats.count_4_stars },
              { stars: 3, count: stats.count_3_stars },
            ].map((row) => {
              const pct = stats.total_reviews > 0 ? Math.round((row.count / stats.total_reviews) * 100) : 0;
              return (
                <div key={row.stars} className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs flex items-center gap-1">
                    {row.stars}
                    <Star className="size-3 fill-warning text-warning-strong" />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{pct}%</span>
                  <span className="w-6 text-right font-mono text-xs text-foreground">{row.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
      <>
      {/* Lista de Avaliações */}
      <div className="space-y-4">
        {filteredReviews.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center bg-card">
            <Star className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-30" />
            <h3 className="text-sm font-semibold text-foreground">Nenhuma avaliação encontrada</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Compartilhe o link da sua loja e produtos para receber depoimentos dos seus clientes.
            </p>
          </div>
        ) : (
          filteredReviews.map((review: any) => (
            <div
              key={review.id}
              className="bg-card border border-border/60 rounded-lg p-5 space-y-4 shadow-xs transition-colors hover:border-border"
            >
              {/* Header da Avaliação */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                    {review.reviewer?.avatar_url ? (
                      <img
                        src={review.reviewer.avatar_url}
                        alt=""
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      review.reviewer?.full_name?.slice(0, 2).toUpperCase() || "CL"
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">
                      {review.reviewer?.full_name || "Cliente Verificado"}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      {new Date(review.created_at).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {review.classified?.title && (
                    <Badge variant="secondary" className="text-xs font-normal gap-1 max-w-xs truncate">
                      <ShoppingBag className="w-3 h-3 text-muted-foreground" />
                      <span className="truncate">{review.classified.title}</span>
                    </Badge>
                  )}
                  <div className="flex items-center gap-1 text-warning-strong">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={cn(
                          "w-4 h-4",
                          star <= review.rating ? "fill-warning" : "text-muted-foreground/30"
                        )}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Comentário do Cliente */}
              {review.comment && (
                <p className="text-sm text-foreground/90 leading-relaxed pl-12">
                  "{review.comment}"
                </p>
              )}

              {/* Bloco de Resposta do Lojista */}
              <div className="pl-12 space-y-3">
                {review.response_comment ? (
                  <div className="bg-muted/40 border border-border/50 rounded-lg p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <div className="flex items-center gap-2 font-medium text-foreground">
                        <CornerDownRight className="w-3.5 h-3.5 text-primary" />
                        <span>Sua Resposta Oficial:</span>
                      </div>
                      <span className="text-xs">
                        {review.responded_at
                          ? new Date(review.responded_at).toLocaleDateString("pt-BR")
                          : "Respondida"}
                      </span>
                    </div>
                    <p className="text-foreground/80 leading-relaxed">
                      {review.response_comment}
                    </p>
                  </div>
                ) : replyingToId === review.id ? (
                  <div className="space-y-2 border border-border rounded-lg p-3 bg-muted/20">
                    <Textarea
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Escreva sua resposta para o cliente..."
                      className="text-xs rounded-lg"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setReplyingToId(null);
                          setReplyText("");
                        }}
                        className="h-8 text-xs rounded-lg min-h-11 sm:min-h-0"
                      >
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleSendReply(review.id)}
                        disabled={respondMutation.isPending}
                        className="h-8 text-xs rounded-lg gap-2 min-h-11 sm:min-h-0"
                      >
                        <Send className="w-3 h-3" />
                        <span>{respondMutation.isPending ? "Enviando..." : "Publicar Resposta"}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReplyingToId(review.id);
                        setReplyText("");
                      }}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs text-muted-foreground hover:text-foreground gap-2"
                    >
                      <CornerDownRight className="w-3.5 h-3.5" />
                      <span>Responder Cliente</span>
                    </Button>
                    {review.rating <= 3 && review.rating > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={recoveryTicketMutation.isPending}
                        onClick={() => recoveryTicketMutation.mutate(review)}
                        className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs gap-2"
                      >
                        <LifeBuoy className="w-3.5 h-3.5" />
                        <span>Abrir Chamado</span>
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
      </>
      )}
    </div>
  );
}
