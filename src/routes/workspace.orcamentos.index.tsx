import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { FileText, Plus, ChevronRight, Clock, CheckCircle2, XCircle, Send, AlertTriangle, Loader2, Kanban, List, ArrowRight, TrendingUp, DollarSign, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { listQuotes, updateQuoteStatus, type QuoteSummaryDTO } from "@/services/quotes.functions";
import { formatMoney } from "@/lib/money";
import { formatRelativeTime } from "@/lib/datetime";
import { toast } from "sonner";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";
import {
  KanbanStageNavigatorBar,
  KanbanEdgeScrollControls,
  useKanbanHorizontalScroll,
} from "@/components/workspace/kanban/kanban-stage-navigator";
import { getKanbanColumnDotClass } from "@/lib/niches/kanban-niche-taxonomy";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import { getStoreSettings } from "@/services/store.functions";

export const Route = createFileRoute("/workspace/orcamentos/")({
  head: () => ({ meta: [{ title: "Orçamentos | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings().catch(() => null);
      const [quotesRes, kanbanStages] = await Promise.all([
        listQuotes({ data: { limit: 50 } }).catch(() => ({ items: [], total: 0 })),
        store?.id ? listKanbanStages({ data: { storeId: store.id, module: "quotes" } }).catch(() => []) : [],
      ]);
      return {
        initialData: quotesRes,
        store,
        kanbanStages: (kanbanStages || []) as KanbanStageDTO[],
      };
    } catch (err) {
      console.error("[loader:workspace.orcamentos.index] Unhandled error:", err);
      return { initialData: null, store: null, kanbanStages: [] };
    }
  },
  component: QuotesListPage,
});

// ---- Status config ----
const STATUS_CONFIG: Record<
  string,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: any; color: string }
> = {
  draft: { label: "Rascunho", variant: "outline", icon: FileText, color: "border-border text-muted-foreground" },
  sent: { label: "Enviado", variant: "secondary", icon: Send, color: "border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10" },
  negotiating: { label: "Em Negociação", variant: "secondary", icon: Clock, color: "border-warning/30 text-warning-strong  bg-warning/10" },
  approved: { label: "Aprovado", variant: "default", icon: CheckCircle2, color: "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" },
  rejected: { label: "Recusado", variant: "destructive", icon: XCircle, color: "border-destructive/30 text-destructive bg-destructive/10" },
  expired: { label: "Expirado", variant: "destructive", icon: AlertTriangle, color: "border-destructive/30 text-destructive bg-destructive/10" },
  converted: { label: "Convertido em Pedido", variant: "default", icon: CheckCircle2, color: "border-primary/30 text-primary bg-primary/10" },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, variant: "outline", icon: FileText, color: "" };
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant} className="gap-2 text-xs font-semibold rounded-lg px-2 py-1">
      <Icon className="size-3" />
      {cfg.label}
    </Badge>
  );
}

const KANBAN_COLUMNS = [
  { id: "draft", title: "Rascunhos e Leads", statuses: ["draft"], color: "bg-blue-500" },
  { id: "sent", title: "Enviados", statuses: ["sent"], color: "bg-indigo-500" },
  { id: "negotiating", title: "Em Negociação", statuses: ["negotiating"], color: "bg-warning" },
  { id: "won", title: "Ganhos / Fechados", statuses: ["approved", "converted"], color: "bg-emerald-500" },
  { id: "rejected", title: "Recusados / Expirados", statuses: ["rejected", "expired"], color: "bg-rose-500" },
];

function QuotesListPage() {
  const { initialData, store, kanbanStages = [] } = ((Route.useLoaderData?.() as any) || {});
  const storeId = store?.id || "";
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [draggingQuoteId, setDraggingQuoteId] = useState<string | null>(null);
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null);

  const [stages, setStages] = useState<any[]>(() => {
    if (kanbanStages && kanbanStages.length > 0) {
      return kanbanStages.map((s: any) => ({
        id: s.stage_key,
        title: s.title,
        color: s.color || "var(--primary)",
        statuses:
          s.stage_key === "draft"
            ? ["draft"]
            : s.stage_key === "sent"
              ? ["sent"]
              : s.stage_key === "negotiating"
                ? ["negotiating"]
                : s.stage_key === "approved" || s.stage_key === "won"
                  ? ["approved", "converted"]
                  : s.stage_key === "rejected" || s.stage_key === "lost" || s.stage_key === "expired"
                    ? ["rejected", "expired"]
                    : [s.stage_key],
        is_visible: s.is_visible !== false,
        sla_minutes: s.sla_minutes,
      }));
    }
    return KANBAN_COLUMNS.map((c) => ({ ...c, is_visible: true }));
  });

  const visibleStages = useMemo(() => {
    return stages.filter((s: any) => s.is_visible !== false);
  }, [stages]);

  const {
    scrollContainerRef,
    canScrollLeft,
    canScrollRight,
    scrollByStep,
    scrollToColumn,
  } = useKanbanHorizontalScroll(visibleStages.length);
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["quotes", statusFilter, search],
    queryFn: () =>
      listQuotes({ data: { status: statusFilter as any, search: search || undefined, limit: 50 } }),
    initialData: statusFilter === undefined && !search ? initialData : undefined,
    staleTime: 30_000,
  });

  const updateStatusMutation = useMutation({
    mutationFn: (vars: { quote_id: string; status: "sent" | "negotiating" | "rejected" }) =>
      updateQuoteStatus({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      toast.success("Estágio do orçamento atualizado!");
    },
    onError: () => {
      toast.error("Erro ao atualizar estágio do orçamento.");
    },
  });

  const quotes = data?.items ?? [];

  // Métricas
  const totalVolumeCents = useMemo(
    () => quotes.reduce((acc: number, q: QuoteSummaryDTO) => acc + (q.total_cents || 0), 0),
    [quotes]
  );
  const negotiatingCount = useMemo(
    () => quotes.filter((q: QuoteSummaryDTO) => q.status === "negotiating").length,
    [quotes]
  );
  const approvedCount = useMemo(
    () => quotes.filter((q: QuoteSummaryDTO) => q.status === "approved" || q.status === "converted").length,
    [quotes]
  );
  const sentCount = useMemo(
    () => quotes.filter((q: QuoteSummaryDTO) => q.status === "sent").length,
    [quotes]
  );
  const draftCount = useMemo(
    () => quotes.filter((q: QuoteSummaryDTO) => q.status === "draft").length,
    [quotes]
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-4 flex-1 min-h-0",
        viewMode === "kanban" && !isLoading && !isError && quotes.length > 0
          ? "pb-20 sm:pb-0 sm:h-full sm:overflow-hidden"
          : "pb-20 sm:pb-8",
      )}
    >
      {/* ── 1. Barra Canônica de Operação Silenciosa ── */}
      <WorkspaceCanonicalToolbar
        className="shrink-0"
        tabs={[
          { id: "kanban", label: "Kanban", icon: Kanban, count: quotes.length },
          { id: "list", label: "Lista", icon: List, count: quotes.length },
        ]}
        activeTab={viewMode}
        onTabChange={(id) => setViewMode(id as any)}
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por código, cliente ou anotações..."
        filters={[
          {
            id: "status",
            label: "Status",
            value: statusFilter || "all",
            options: [
              { label: "Todos os Status", value: "all" },
              { label: "Rascunhos", value: "draft" },
              { label: "Enviados", value: "sent" },
              { label: "Em Negociação", value: "negotiating" },
              { label: "Aprovados", value: "approved" },
              { label: "Recusados", value: "rejected" },
            ],
            onChange: (val) => setStatusFilter(val === "all" ? undefined : val),
          },
        ]}
        onMetricsClick={() => setIsDashboardOpen(true)}
        onColumnsClick={viewMode === "kanban" && storeId ? () => setIsCustomizerOpen(true) : undefined}
        secondaryAction={{
          label: "Studio Comercial",
          icon: Receipt,
          onClick: () =>
            router.navigate({
              to: "/workspace/orcamentos/novo",
              search: { mode: "commercial" },
            }),
        }}
        primaryAction={{
          label: "Novo Orçamento",
          icon: Plus,
          onClick: () => router.navigate({ to: "/workspace/orcamentos/novo" }),
        }}
      />

      {/* ── 2. Conteúdo Principal (Kanban ou Lista) ── */}
      {isLoading && (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-muted-foreground" />
        </div>
      )}

      {isError && (
        <div className="flex items-center gap-3 p-4 bg-destructive/5 border border-destructive/20 rounded-lg text-sm text-destructive">
          <XCircle className="size-5 shrink-0" />
          Erro ao carregar orçamentos. Tente novamente.
        </div>
      )}

      {!isLoading && !isError && quotes.length === 0 && (
        <div className="py-12 text-center space-y-4 border border-dashed border-border/70 rounded-lg bg-card">
          <div className="size-12 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
            <FileText className="size-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground">Nenhum orçamento encontrado</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Crie propostas e orçamentos para enviar a clientes e negociar pedidos.
            </p>
          </div>
          <Button asChild size="sm" variant="outline" className="rounded-lg border-border/70 text-xs font-medium h-11 min-h-11 sm:h-9 sm:min-h-9 px-3">
            <Link to="/workspace/orcamentos/novo">
              <Plus className="size-3.5 mr-1" />
              Criar Primeiro Orçamento
            </Link>
          </Button>
        </div>
      )}

      {!isLoading && !isError && quotes.length > 0 && viewMode === "list" && (
        <div className="divide-y divide-border/60 bg-card border border-border/70 rounded-lg overflow-hidden shadow-2xs">
          {quotes.map((q: QuoteSummaryDTO) => (
            <QuoteRow key={q.id} quote={q} />
          ))}
        </div>
      )}

      {!isLoading && !isError && quotes.length > 0 && viewMode === "kanban" && (
        <div className="flex flex-col gap-3 flex-1 min-h-0 sm:overflow-hidden">
          <KanbanStageNavigatorBar
            className="shrink-0"
            stages={visibleStages.map((col: any, idx: number) => {
              const allVisibleStatuses = new Set(visibleStages.flatMap((c: any) => c.statuses || []));
              const count = quotes.filter((q: QuoteSummaryDTO) =>
                col.statuses.includes(q.status) || (idx === 0 && !allVisibleStatuses.has(q.status)),
              ).length;
              return {
                id: col.id,
                label: col.title,
                count,
                color: getKanbanColumnDotClass(col.color),
              };
            })}
            onSelectStage={(stageId) => scrollToColumn(stageId)}
            canScrollLeft={canScrollLeft}
            canScrollRight={canScrollRight}
            onScrollLeft={() => scrollByStep("left")}
            onScrollRight={() => scrollByStep("right")}
          />
          <div className="relative flex-1 min-h-0 flex w-full">
            <KanbanEdgeScrollControls
              canScrollLeft={canScrollLeft}
              canScrollRight={canScrollRight}
              onScrollLeft={() => scrollByStep("left")}
              onScrollRight={() => scrollByStep("right")}
            />
            <div
              ref={scrollContainerRef}
              className="flex gap-4 items-stretch pb-2 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban scroll-smooth flex-1 min-h-0 select-none waesy-kanban-strip"
            >
            {visibleStages.map((col: any, colIdx: number) => {
              const allVisibleStatuses = new Set(visibleStages.flatMap((c: any) => c.statuses || []));
              const colQuotes = quotes.filter(
                (q: QuoteSummaryDTO) =>
                  col.statuses.includes(q.status) || (colIdx === 0 && !allVisibleStatuses.has(q.status)),
              );
              const colTotalCents = colQuotes.reduce((acc: number, q: QuoteSummaryDTO) => acc + q.total_cents, 0);
              const isDragOver = dragOverColumnId === col.id;

              return (
                <div
                  key={col.id}
                  data-kanban-col={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverColumnId !== col.id) setDragOverColumnId(col.id);
                }}
                onDragLeave={(e) => {
                  if (dragOverColumnId === col.id && !e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverColumnId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverColumnId(null);
                  const droppedId = e.dataTransfer.getData("text/plain") || draggingQuoteId;
                  setDraggingQuoteId(null);
                  if (!droppedId) return;
                  const targetQuote = quotes.find((q: QuoteSummaryDTO) => q.id === droppedId);
                  if (!targetQuote || col.statuses.includes(targetQuote.status)) return;
                  if (col.id === "sent" || col.id === "negotiating" || col.id === "rejected") {
                    updateStatusMutation.mutate({ quote_id: droppedId, status: col.id });
                  } else {
                    toast.info("Aprovação ou reabertura é realizada nos detalhes do orçamento.");
                  }
                }}
                className={cn(
                  "border border-border/50 bg-muted/35 dark:bg-muted/25 rounded-2xl flex flex-col w-78 min-w-78 sm:w-83 sm:min-w-83 shrink-0 min-h-96 sm:min-h-0 sm:h-full overflow-hidden transition-colors motion-reduce:transition-none",
                  isDragOver && "ring-2 ring-primary/40 border-primary/40 bg-primary/5"
                )}
              >
                {/* Header da Coluna */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{col.title}</span>
                    <Badge variant="secondary" className="text-2xs font-mono px-2 py-0 h-5 rounded-md border border-border/50 bg-background/80 text-muted-foreground tabular-nums">
                      {colQuotes.length}
                    </Badge>
                  </div>
                  <span className="text-xs font-mono font-semibold text-muted-foreground tabular-nums">
                    {formatMoney(colTotalCents)}
                  </span>
                </div>

                {/* Cards com scroll interno */}
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-3 space-y-3">
                  {colQuotes.length === 0 ? (
                    <div className="min-h-24 flex items-center justify-center text-xs text-muted-foreground/70 py-6 px-3 text-center select-none">
                      Sem orçamentos
                    </div>
                  ) : (
                    colQuotes.map((q: QuoteSummaryDTO) => (
                      <div
                        key={q.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", q.id);
                          e.dataTransfer.effectAllowed = "move";
                          setDraggingQuoteId(q.id);
                        }}
                        onDragEnd={() => {
                          setDraggingQuoteId(null);
                          setDragOverColumnId(null);
                        }}
                        className={cn(
                          "bg-card rounded-2xl p-4 space-y-2 transition-colors group cursor-grab active:cursor-grabbing overflow-hidden min-w-0",
                          draggingQuoteId === q.id && "opacity-50 ring-2 ring-primary/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to="/workspace/orcamentos/$id"
                            params={{ id: q.id }}
                            className="text-xs font-mono font-bold text-foreground hover:text-primary transition-colors"
                          >
                            {q.quote_number}
                          </Link>
                          <StatusBadge status={q.status} />
                        </div>

                        <p className="text-xs text-muted-foreground truncate">
                          {q.customer_name ?? q.customer_email ?? "Cliente não informado"}
                        </p>

                        <div className="flex items-center justify-between pt-1 border-t border-border/40 text-xs">
                          <span className="font-bold text-foreground font-mono tabular-nums">
                            {formatMoney(q.total_cents)}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {formatRelativeTime(q.updated_at)}
                          </span>
                        </div>

                        {/* Ações Rápidas de Estágio */}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          {q.status === "draft" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={updateStatusMutation.isPending}
                              onClick={() => updateStatusMutation.mutate({ quote_id: q.id, status: "sent" })}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 text-xs font-medium rounded-lg border-primary/30 gap-1 text-primary hover:text-primary hover:bg-primary/10"
                            >
                              <span>Enviar</span>
                              <ArrowRight className="size-3" />
                            </Button>
                          )}
                          {q.status === "sent" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={updateStatusMutation.isPending}
                              onClick={() => updateStatusMutation.mutate({ quote_id: q.id, status: "negotiating" })}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 text-xs font-medium rounded-lg border-warning/30 gap-1 text-warning-strong hover:text-warning-strong hover:bg-warning/10"
                            >
                              <span>Negociar</span>
                              <ArrowRight className="size-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
            </div>
          </div>
        </div>
      )}

      {/* ── 3. Painel de Métricas / Dashboard Sob Demanda ── */}
      {storeId && (
        <KanbanColumnCustomizerModal
          open={isCustomizerOpen}
          onOpenChange={setIsCustomizerOpen}
          storeId={storeId}
          module="quotes"
          stages={stages.map((s: any) => ({
            stage_key: s.id || s.stage_key,
            title: s.title,
            purpose: s.purpose || (s.id === "won" ? "won" : s.id === "draft" ? "inbox" : "in_progress"),
            color: s.color || "var(--primary)",
            sort_order: s.sort_order ?? 0,
            is_visible: s.is_visible !== false,
            sla_minutes: s.sla_minutes,
          }))}
          onStagesUpdated={(updated) => {
            setStages(updated.map((s: any) => ({
              id: s.stage_key,
              title: s.title,
              color: s.color || "var(--primary)",
              statuses: s.stage_key === "draft" ? ["draft"] : s.stage_key === "sent" ? ["sent"] : s.stage_key === "negotiating" ? ["negotiating"] : s.stage_key === "approved" || s.stage_key === "won" ? ["approved", "converted"] : [s.stage_key],
              is_visible: s.is_visible !== false,
              sla_minutes: s.sla_minutes,
            })));
            queryClient.invalidateQueries({ queryKey: ["quotes"] });
          }}
        />
      )}

      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Pipeline de Orçamentos"
        description="Indicadores de volume orçado, conversão em pedidos e estágios das propostas comerciais."
        metrics={[
          {
            id: "total_vol",
            label: "Volume Total Orçado",
            value: formatMoney(totalVolumeCents),
            icon: DollarSign,
            trend: { value: "Ativo", direction: "up" },
            description: "Somatório de todos os orçamentos em aberto",
          },
          {
            id: "total_quotes",
            label: "Total de Orçamentos",
            value: quotes.length,
            icon: FileText,
            description: "Contagem de orçamentos registrados",
          },
          {
            id: "negotiating",
            label: "Em Negociação",
            value: negotiatingCount,
            icon: Clock,
            description: "Propostas com contato e negociação ativos",
          },
          {
            id: "approved",
            label: "Aprovados / Ganhos",
            value: approvedCount,
            icon: CheckCircle2,
            trend: { value: "Fechados", direction: "up" },
            description: "Orçamentos aprovados ou convertidos em pedidos",
          },
          {
            id: "sent",
            label: "Aguardando Resposta",
            value: sentCount,
            icon: Send,
            description: "Enviados ao cliente aguardando análise",
          },
        ]}
        breakdown={{
          title: "Distribuição por Estágio",
          items: [
            {
              label: "Aprovados / Convertidos",
              value: approvedCount,
              total: Math.max(quotes.length, 1),
              color: "bg-emerald-500",
            },
            {
              label: "Em Negociação",
              value: negotiatingCount,
              total: Math.max(quotes.length, 1),
              color: "bg-warning",
            },
            {
              label: "Enviados",
              value: sentCount,
              total: Math.max(quotes.length, 1),
              color: "bg-sky-500",
            },
            {
              label: "Rascunhos",
              value: draftCount,
              total: Math.max(quotes.length, 1),
              color: "bg-slate-400",
            },
          ],
        }}
      />
    </div>
  );
}

function QuoteRow({ quote }: { quote: QuoteSummaryDTO }) {
  const isExpiring =
    quote.valid_until &&
    quote.status === "sent" &&
    new Date(quote.valid_until).getTime() - Date.now() < 48 * 60 * 60 * 1000;

  return (
    <Link
      to="/workspace/orcamentos/$id"
      params={{ id: quote.id }}
      className="flex items-center gap-4 px-4 py-4 bg-card hover:bg-muted/30 transition-colors group"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-mono font-bold text-foreground">{quote.quote_number}</span>
          <StatusBadge status={quote.status} />
          {isExpiring && (
            <span className="text-xs text-warning-strong  font-medium flex items-center gap-1">
              <AlertTriangle className="size-3" />
              Vence em breve
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground truncate">
          {quote.customer_name ?? quote.customer_email ?? "Cliente não identificado"}
          {" · "}
          {quote.item_count} {quote.item_count === 1 ? "item" : "itens"}
        </p>
      </div>

      <div className="text-right shrink-0">
        <p className="text-xs font-bold text-foreground font-mono">{formatMoney(quote.total_cents)}</p>
        <p className="text-xs text-muted-foreground">{formatRelativeTime(quote.updated_at)}</p>
      </div>

      <ChevronRight className="size-4 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
    </Link>
  );
}
