import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listExchanges, updateExchangeStatus } from "@/services/exchanges.functions";
import { inspectRmaItem } from "@/services/rma.functions";
import { formatMoney } from "@/lib/money";
import { EmptyState } from "@/components/state/states";
import { KanbanSquare, Table as TableIcon, CheckCircle2, Gift, RefreshCw, Banknote, XCircle, FileSpreadsheet, RotateCcw, Clock, ShieldCheck, ShieldAlert, AlertTriangle, Camera, ExternalLink, BarChart3 } from "lucide-react";
import { CurrencyField } from "@/components/ui/currency-field";
import { formatDate } from "@/lib/datetime";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { playCashRegisterSound, playWarningAlert } from "@/lib/audio-chimes";

export const Route = createFileRoute("/workspace/pedidos/trocas")({
  head: () => ({ meta: [{ title: "Trocas e Devoluções | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const data = await listExchanges();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error("[loader:workspace.pedidos.trocas] Unhandled loader error:", err);
      return [];
    }
  },
  component: ExchangesDashboardPage,
});

function translateStatus(status: string) {
  const map: Record<string, string> = {
    requested: "Solicitada",
    approved: "Em Andamento",
    completed: "Concluída",
    rejected: "Rejeitada",
  };
  return map[status] || status;
}

function getStatusBadge(
  status: string,
): "default" | "secondary" | "destructive" | "outline" | "success" {
  switch (status) {
    case "requested":
      return "secondary";
    case "approved":
      return "default";
    case "completed":
      return "success";
    case "rejected":
      return "destructive";
    default:
      return "outline";
  }
}

function getExchangeChannelBadge(channel?: string) {
  switch (channel) {
    case "mercadolivre":
      return (
        <Badge variant="outline" className="text-xs font-medium bg-warning/10 text-warning-strong  border-warning/30">
          Mercado Livre
        </Badge>
      );
    case "ifood":
      return (
        <Badge variant="outline" className="text-xs font-medium bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30">
          iFood
        </Badge>
      );
    case "amazon":
      return (
        <Badge variant="outline" className="text-xs font-medium bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/30">
          Amazon
        </Badge>
      );
    case "whatsapp":
      return (
        <Badge variant="outline" className="text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
          WhatsApp
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-xs font-medium text-muted-foreground border-border/60">
          Balcão / Loja
        </Badge>
      );
  }
}

const KANBAN_COLUMNS = [
  { id: "requested", title: "Novas" },
  { id: "approved", title: "Em Andamento" },
  { id: "completed", title: "Concluídas" },
  { id: "rejected", title: "Rejeitadas" },
];

function ResolutionDrawer({
  exchange,
  isOpen,
  onClose,
  onResolved,
}: {
  exchange: any;
  isOpen: boolean;
  onClose: () => void;
  onResolved: () => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resolutionType, setResolutionType] = useState<"store_credit" | "refund" | "replacement">(
    "store_credit",
  );
  const [refundCents, setRefundCents] = useState<number>(exchange?.orderTotal || 0);
  const [inspectingItemId, setInspectingItemId] = useState<string | null>(null);
  const [inspectedItemIds, setInspectedItemIds] = useState<Record<string, boolean>>({});
  const [inspectionCondition, setInspectionCondition] = useState<"perfect" | "damaged" | "wrong_item">("perfect");
  const [inspectionDestination, setInspectionDestination] = useState<"restock" | "discard" | "return_to_supplier" | "quarantine">("restock");

  useEffect(() => {
    if (exchange?.orderTotal) {
      setRefundCents(exchange.orderTotal);
    }
    setInspectedItemIds({});
  }, [exchange]);

  const handleDockInspectItem = async (item: { id: string; qty: number; qtyReceived?: number }) => {
    const remainingQty = Math.max(1, Number(item.qty || 1) - Number(item.qtyReceived || 0));
    setInspectingItemId(item.id);
    try {
      await inspectRmaItem({
        data: {
          rmaItemId: item.id,
          qty: remainingQty,
          condition: inspectionCondition,
          destination: inspectionDestination,
          notes: "Conferência física na doca via Trocas",
        },
      });
      setInspectedItemIds((prev) => ({ ...prev, [item.id]: true }));
      toast.success("Inspeção física na doca registrada.");
      onResolved();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao registrar inspeção na doca.");
    } finally {
      setInspectingItemId(null);
    }
  };

  const handleResolve = async () => {
    if (refundCents < 0) {
      toast.error("Valor inválido");
      return;
    }

    setIsSubmitting(true);
    try {
      await updateExchangeStatus({
        data: {
          exchangeId: exchange.id,
          status: "completed",
          resolutionType,
          refundCents,
        },
      });
      playCashRegisterSound();
      toast.success("Troca / Devolução concluída com sucesso!");
      onResolved();
      onClose();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao concluir troca");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={(val) => !val && onClose()}>
      <SheetContent size="wide" className="sm:max-w-xl md:max-w-2xl flex flex-col h-full bg-background border-l border-border/60">
        <SheetHeader>
          <SheetTitle>Finalizar Troca</SheetTitle>
          <SheetDescription>
            Pedido #{exchange?.orderToken} — Defina a resolução.
          </SheetDescription>
        </SheetHeader>

        <div className="py-6 space-y-6 flex-1 overflow-y-auto">
          <div className="p-4 bg-muted/30 border border-border/60 rounded-lg space-y-2">
            <h4 className="font-semibold text-sm text-foreground">Resumo da Solicitação</h4>
            <p className="text-xs text-muted-foreground">Motivo: {exchange?.reason}</p>
            <p className="text-xs text-muted-foreground font-bold font-mono">
              Valor do Pedido: {formatMoney(exchange?.orderTotal || 0)}
            </p>
          </div>

          {/* Evidência Fotográfica & Perícia Visual de IA */}
          {exchange?.claimPhotoUrl ? (
            <div className="p-4 bg-muted/20 border border-border/60 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <Camera className="size-4 text-primary" />
                  Evidência Fotográfica da Avaria
                </Label>
                <a
                  href={exchange.claimPhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold focus-visible:ring-2 focus-visible:ring-primary/20 rounded"
                >
                  <span>Ver Alta Resolução</span>
                  <ExternalLink className="size-3" />
                </a>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <img
                  src={exchange.claimPhotoUrl}
                  alt="Evidência do produto"
                  className="w-full sm:w-36 h-28 object-cover rounded-lg border border-border/70 shrink-0"
                />
                <div className="space-y-2 flex-1">
                  {exchange.forensicStatus === "flagged" || exchange.isAiFlagged ? (
                    <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-xs space-y-1">
                      <div className="flex items-center gap-2 font-bold text-destructive">
                        <ShieldAlert className="size-4 shrink-0" />
                        <span>Alerta de Imagem Gerada por IA</span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        Risco alto: padrões visuais ou fonte de imagem indicam possível geração por IA ou foto da web.
                        Recomenda-se conferência física no balcão antes de liberar estorno.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs space-y-1">
                      <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="size-4 shrink-0" />
                        <span>Selo de Autenticidade: Foto Autêntica Verificada</span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        Metadados e artefatos visuais consistentes com fotografia real do produto pelo consumidor.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-muted/20 border border-border/40 rounded-lg text-xs text-muted-foreground flex items-center gap-2">
              <Camera className="size-4 text-muted-foreground" />
              <span>Nenhuma foto de avaria anexada pelo cliente.</span>
            </div>
          )}

          {/* Conferência Física na Doca (inspect_rma_item) */}
          {Array.isArray(exchange?.rmaItems) && exchange.rmaItems.length > 0 && (
            <div className="p-4 bg-muted/20 border border-border/60 rounded-lg space-y-3">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                Conferência Física na Doca (RMA)
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Condição física do item"
                  value={inspectionCondition}
                  onChange={(e) => setInspectionCondition(e.target.value as any)}
                  className="h-11 rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="perfect">Condição: Perfeito</option>
                  <option value="damaged">Condição: Avariado</option>
                  <option value="wrong_item">Condição: Item Divergente</option>
                </select>
                <select
                  aria-label="Destino de estoque"
                  value={inspectionDestination}
                  onChange={(e) => setInspectionDestination(e.target.value as any)}
                  className="h-11 rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="restock">Destino: Reestocar</option>
                  <option value="quarantine">Destino: Quarentena</option>
                  <option value="return_to_supplier">Destino: Fornecedor</option>
                  <option value="discard">Destino: Descarte</option>
                </select>
              </div>
              <div className="space-y-2">
                {exchange.rmaItems.map((it: any) => {
                  const isDone = Boolean(inspectedItemIds[it.id] || Number(it.qtyReceived || 0) >= Number(it.qty || 1));
                  return (
                    <div key={it.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-background border border-border/50 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{it.productTitle}</p>
                        <p className="text-muted-foreground">
                          Qtd: {it.qtyReceived || 0}/{it.qty} • {it.reason || "Devolução"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={isDone ? "secondary" : "outline"}
                        disabled={isDone || inspectingItemId === it.id}
                        onClick={() => handleDockInspectItem(it)}
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isDone ? "Inspecionado" : inspectingItemId === it.id ? "Salvando..." : "Registrar Doca"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <Label className="text-xs font-semibold mb-2 block text-muted-foreground uppercase tracking-wider">
                Tipo de Resolução
              </Label>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setResolutionType("store_credit")}
                  className={`flex items-center gap-3 p-4 border rounded-lg text-left transition-colors cursor-pointer ${
                    resolutionType === "store_credit"
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border/70 hover:bg-muted/30"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <Gift
                    className={`size-5 shrink-0 ${resolutionType === "store_credit" ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <div>
                    <p className="font-semibold text-sm text-foreground">Vale-Compras (Recomendado)</p>
                    <p className="text-xs text-muted-foreground">
                      Gera automaticamente um Gift Card com saldo para o cliente reutilizar na loja
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setResolutionType("refund")}
                  className={`flex items-center gap-3 p-4 border rounded-lg text-left transition-colors cursor-pointer ${
                    resolutionType === "refund"
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border/70 hover:bg-muted/30"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <Banknote
                    className={`size-5 shrink-0 ${resolutionType === "refund" ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <div>
                    <p className="font-semibold text-sm text-foreground">Estorno Financeiro</p>
                    <p className="text-xs text-muted-foreground">
                      Devolução integral ou parcial do valor pago via Pix ou Cartão
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setResolutionType("replacement")}
                  className={`flex items-center gap-3 p-4 border rounded-lg text-left transition-colors cursor-pointer ${
                    resolutionType === "replacement"
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border/70 hover:bg-muted/30"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <RefreshCw
                    className={`size-5 shrink-0 ${resolutionType === "replacement" ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <div>
                    <p className="font-semibold text-sm text-foreground">Substituição por Outro Item</p>
                    <p className="text-xs text-muted-foreground">
                      Entrega de novo produto com compensação de saldo direto no balcão
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {(resolutionType === "store_credit" || resolutionType === "refund") && (
              <div className="space-y-2 pt-2">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Valor da Resolução
                </Label>
                <CurrencyField
                  value={refundCents}
                  onChange={(val) => setRefundCents(val ?? 0)}
                  className="font-mono font-bold text-lg h-12 bg-background border-border/80 rounded-lg"
                />
              </div>
            )}

            <Button
              className="w-full mt-4 font-bold rounded-lg h-11 cursor-pointer"
              onClick={handleResolve}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Finalizando..." : "Concluir Troca"}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ExchangesDashboardPage() {
  const rawExchanges = Route.useLoaderData();
  const exchanges = Array.isArray(rawExchanges) ? rawExchanges : [];
  const router = useRouter();
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");
  const [viewMode, setViewMode] = useState<"table" | "kanban">("kanban");
  const [searchQuery, setSearchQuery] = useState("");
  const [resolvingExchange, setResolvingExchange] = useState<any>(null);

  // ── KPIS DE TROCAS E DEVOLUÇÕES ──────────────────────────────────────────
  const kpis = useMemo(() => {
    let pendingCount = 0;
    let completedCount = 0;
    let refundedCents = 0;
    let storeCreditCents = 0;

    exchanges.forEach((ex: any) => {
      if (ex.status === "requested" || ex.status === "approved") {
        pendingCount += 1;
      } else if (ex.status === "completed") {
        completedCount += 1;
        if (ex.resolutionType === "refund") {
          refundedCents += ex.refundCents || ex.orderTotal || 0;
        } else if (ex.resolutionType === "store_credit") {
          storeCreditCents += ex.refundCents || ex.orderTotal || 0;
        }
      }
    });

    return {
      total: exchanges.length,
      pendingCount,
      completedCount,
      refundedCents,
      storeCreditCents,
    };
  }, [exchanges]);

  // ── EXPORTAÇÃO CSV CONTÁBIL ──────────────────────────────────────────────
  const handleExportCsv = () => {
    if (exchanges.length === 0) {
      toast.info("Nenhuma solicitação de troca para exportar.");
      return;
    }

    const headers = [
      "ID Pedido",
      "Cliente",
      "Canal",
      "Motivo da Troca",
      "Data da Solicitação",
      "Status",
      "Tipo de Resolução",
      "Valor da Troca (R$)",
    ];

    const rows = exchanges.map((ex: any) => {
      const channelName = ex.channel || ex.origin_channel || "Balcão";
      const resolution =
        ex.resolutionType === "store_credit"
          ? "Vale-Compras"
          : ex.resolutionType === "refund"
            ? "Estorno Financeiro"
            : ex.resolutionType === "replacement"
              ? "Substituição"
              : "Pendente";

      return [
        `"#${ex.orderToken || ""}"`,
        `"${(ex.customerName || "Cliente").replace(/"/g, '""')}"`,
        `"${channelName}"`,
        `"${(ex.reason || "").replace(/"/g, '""')}"`,
        formatDate(ex.requestedAt),
        translateStatus(ex.status),
        `"${resolution}"`,
        ((ex.refundCents || ex.orderTotal || 0) / 100).toFixed(2),
      ].join(";");
    });

    const csvContent = [headers.join(";"), ...rows].join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `trocas_devolucoes_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    playCashRegisterSound();
    toast.success("Relatório de trocas e devoluções exportado com sucesso!");
  };

  const filteredExchanges = exchanges.filter((ex: any) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      ex.orderToken?.toLowerCase().includes(q) ||
      ex.customerName?.toLowerCase().includes(q) ||
      ex.reason?.toLowerCase().includes(q)
    );
  });

  const handleUpdateStatus = async (exchangeId: string, status: "approved" | "rejected") => {
    setProcessingId(exchangeId);
    try {
      await updateExchangeStatus({ data: { exchangeId, status } });
      if (status === "approved") {
        playCashRegisterSound();
      } else {
        playWarningAlert();
      }
      toast.success(`Troca ${status === "approved" ? "aprovada para triagem" : "rejeitada"} com sucesso!`);
      router.invalidate();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao atualizar troca.");
    } finally {
      setProcessingId(null);
    }
  };

  const getActionButtons = (exchange: any) => {
    return (
      <div className="flex flex-wrap gap-2">
        {exchange.status === "requested" && (
          <>
            <Button
              size="sm"
              variant="default"
              className="rounded-lg h-8 text-xs font-semibold cursor-pointer min-h-11 sm:min-h-0"
              onClick={() => handleUpdateStatus(exchange.id, "approved")}
              disabled={processingId === exchange.id}
            >
              Aprovar Recebimento
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-lg h-8 text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer min-h-11 sm:min-h-0"
              onClick={() => handleUpdateStatus(exchange.id, "rejected")}
              disabled={processingId === exchange.id}
            >
              <XCircle className="size-3.5 mr-1" /> Rejeitar
            </Button>
          </>
        )}
        {exchange.status === "approved" && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-lg h-8 text-xs font-semibold bg-emerald-600 text-foreground hover:bg-emerald-700 cursor-pointer min-h-11 sm:min-h-0"
            onClick={() => setResolvingExchange(exchange)}
            disabled={processingId === exchange.id}
          >
            <CheckCircle2 className="size-3.5 mr-1" /> Finalizar Resolução
          </Button>
        )}
      </div>
    );
  };

  return (
    <div
      className={
        activeView === "operacao" && viewMode === "kanban" && filteredExchanges.length > 0
          ? "w-full px-0 sm:px-4 flex-1 min-h-0 flex flex-col gap-4 pb-20 sm:pb-0 sm:h-full sm:overflow-hidden animate-in fade-in duration-200"
          : "w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200"
      }
    >
      <WorkspaceCanonicalToolbar
        title="Trocas"
        tabs={[
          { id: "kanban", label: "Kanban", icon: KanbanSquare, count: filteredExchanges.length },
          { id: "table", label: "Tabela", icon: TableIcon, count: filteredExchanges.length },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeView === "dashboard" ? "dashboard" : viewMode}
        onTabChange={(tabId) => {
          if (tabId === "dashboard") {
            setActiveView("dashboard");
          } else {
            setActiveView("operacao");
            setViewMode(tabId as "table" | "kanban");
          }
        }}
        searchValue={activeView === "operacao" ? searchQuery : undefined}
        onSearchChange={activeView === "operacao" ? setSearchQuery : undefined}
        searchPlaceholder="Buscar por pedido, cliente ou motivo..."
        secondaryAction={{
          label: "Exportar CSV",
          icon: FileSpreadsheet,
          onClick: handleExportCsv,
          variant: "outline",
        }}
      />

      {activeView === "dashboard" ? (
        <div className="space-y-6">
          {/* ── ALERTA DE SOLICITAÇÕES PENDENTES ── */}
          {kpis.pendingCount > 0 && (
            <div className="flex items-center justify-between p-4 rounded-lg bg-warning/10 border border-warning/30 text-warning-strong text-xs">
              <div className="flex items-center gap-3">
                <AlertTriangle className="size-4 shrink-0 text-warning-strong" />
                <span>
                  <strong>Atenção operacional:</strong> Você possui <strong>{kpis.pendingCount} solicitação(ões) de troca/devolução</strong> aguardando análise de recebimento ou resolução.
                </span>
              </div>
            </div>
          )}

          {/* ── KPIS OPERACIONAIS & FINANCEIROS ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-card border border-border/80 space-y-1">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <RotateCcw className="size-3.5 text-blue-600" />
                Total de Solicitações
              </span>
              <div className="text-2xl font-mono font-bold text-foreground">
                {kpis.total}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                {kpis.completedCount} concluídas com êxito
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border/80 space-y-1">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <Clock className="size-3.5 text-warning-strong" />
                Em Triagem / Pendentes
              </span>
              <div className="text-2xl font-mono font-bold text-warning-strong">
                {kpis.pendingCount}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                {kpis.pendingCount > 0 ? "Aguardando conferência física" : "Todas as solicitações atendidas"}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border/80 space-y-1">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <Gift className="size-3.5 text-purple-600" />
                Vale-Compras Gerados
              </span>
              <div className="text-2xl font-mono font-bold text-purple-600 dark:text-purple-400">
                {formatMoney(kpis.storeCreditCents)}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Retenção de crédito na loja
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-card border border-border/80 space-y-1">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <Banknote className="size-3.5 text-rose-600" />
                Total Estornado
              </span>
              <div className="text-2xl font-mono font-bold text-rose-600 dark:text-rose-400">
                {formatMoney(kpis.refundedCents)}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                Reembolsos via Pix / Cartão
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* ── ALERTA DE SOLICITAÇÕES PENDENTES ── */}
          {kpis.pendingCount > 0 && (
            <div className="flex items-center justify-between p-4 rounded-lg bg-warning/10 border border-warning/30 text-warning-strong text-xs">
              <div className="flex items-center gap-3">
                <AlertTriangle className="size-4 shrink-0 text-warning-strong" />
                <span>
                  <strong>Atenção operacional:</strong> Você possui <strong>{kpis.pendingCount} solicitação(ões) de troca/devolução</strong> aguardando análise de recebimento ou resolução.
                </span>
              </div>
            </div>
          )}

          {filteredExchanges.length === 0 ? (
        <EmptyState
          title="Nenhuma solicitação de troca encontrada"
          description="Nenhuma troca ou devolução corresponde à busca atual ou todas as solicitações já foram concluídas."
        />
      ) : viewMode === "table" ? (
        <div className="rounded-2xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-border/40 bg-muted/20">
                <TableHead className="text-xs font-bold">Pedido e Origem</TableHead>
                <TableHead className="text-xs font-bold">Cliente</TableHead>
                <TableHead className="text-xs font-bold">Motivo da Devolução</TableHead>
                <TableHead className="text-xs font-bold">Data</TableHead>
                <TableHead className="text-xs font-bold font-mono">Valor Total</TableHead>
                <TableHead className="text-xs font-bold">Status</TableHead>
                <TableHead className="text-xs font-bold text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredExchanges.map((ex: any) => (
                <TableRow key={ex.id} className="border-border/40 hover:bg-muted/30 transition-colors">
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-xs text-foreground">#{ex.orderToken}</span>
                      {getExchangeChannelBadge(ex.channel || ex.origin_channel)}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-medium text-foreground">{ex.customerName}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-xs truncate" title={ex.reason}>
                    <div className="flex items-center gap-2">
                      {ex.claimPhotoUrl && (
                        <Camera className="size-4 text-primary shrink-0" />
                      )}
                      {ex.forensicStatus === "flagged" ? (
                        <ShieldAlert className="size-4 text-destructive shrink-0" />
                      ) : ex.forensicStatus === "verified" ? (
                        <ShieldCheck className="size-4 text-emerald-600 shrink-0" />
                      ) : null}
                      <span className="truncate">{ex.reason}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground font-mono">
                    {formatDate(ex.requestedAt)}
                  </TableCell>
                  <TableCell className="text-xs font-bold font-mono text-foreground">
                    {formatMoney(ex.orderTotal || 0)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusBadge(ex.status)} className="text-xs">
                      {translateStatus(ex.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">{getActionButtons(ex)}</div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban waesy-kanban-strip pb-2 flex-1 min-h-0 items-stretch">
          {KANBAN_COLUMNS.map((col, colIdx) => {
            const knownExchangeStatuses = new Set(KANBAN_COLUMNS.map((c) => c.id));
            const columnExchanges = filteredExchanges.filter(
              (r: any) => r.status === col.id || (colIdx === 0 && !knownExchangeStatuses.has(r.status)),
            );
            return (
              <div
                key={col.id}
                className="min-w-72 sm:min-w-80 w-72 sm:w-80 min-h-96 sm:min-h-0 sm:h-full border border-border/50 bg-muted/35 dark:bg-muted/25 flex flex-col rounded-2xl overflow-hidden"
              >
                <div className="flex justify-between items-center px-4 py-3 border-b border-border/40 shrink-0">
                  <span className="font-semibold text-xs text-foreground">{col.title}</span>
                  <Badge variant="outline" className="bg-background/80 border-border/50 text-muted-foreground font-mono text-2xs tabular-nums h-5 px-2 rounded-md">
                    {columnExchanges.length}
                  </Badge>
                </div>
                <div className="p-3 flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy">
                {columnExchanges.length === 0 ? (
                  <div className="min-h-24 flex items-center justify-center text-xs text-muted-foreground/70 py-6 px-3 text-center select-none">
                    Sem solicitações
                  </div>
                ) : (
                  <div className="space-y-3">
                    {columnExchanges.map((ex: any) => (
                      <div
                        key={ex.id}
                        className="bg-card p-4 rounded-2xl space-y-3 overflow-hidden min-w-0"
                      >
                        <div className="flex justify-between items-start gap-2 min-w-0">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <span className="font-bold font-mono text-xs text-foreground">#{ex.orderToken}</span>
                              {getExchangeChannelBadge(ex.channel || ex.origin_channel)}
                            </div>
                            <p className="text-xs text-muted-foreground font-medium truncate">{ex.customerName}</p>
                          </div>
                          <Badge variant={getStatusBadge(ex.status)} className="text-xs shrink-0">
                            {translateStatus(ex.status)}
                          </Badge>
                        </div>

                        <div className="text-xs text-foreground p-2 bg-muted/50 rounded-xl space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-muted-foreground">Motivo:</span>
                            {ex.forensicStatus === "flagged" ? (
                              <Badge variant="destructive" className="text-xs px-2 py-0 h-4 font-semibold">
                                <ShieldAlert className="size-3 mr-1" /> IA Suspeita
                              </Badge>
                            ) : ex.forensicStatus === "verified" ? (
                              <Badge variant="outline" className="text-xs px-2 py-0 h-4 font-semibold text-emerald-600 bg-muted">
                                <ShieldCheck className="size-3 mr-1" /> Foto Real
                              </Badge>
                            ) : null}
                          </div>
                          <p className="line-clamp-2">{ex.reason}</p>
                          {ex.claimPhotoUrl && (
                            <div className="pt-1 flex items-center gap-2">
                              <img
                                src={ex.claimPhotoUrl}
                                alt="Avaria"
                                className="size-8 rounded object-cover shrink-0"
                              />
                              <span className="text-xs text-muted-foreground truncate">Foto anexada</span>
                            </div>
                          )}
                        </div>

                        <div className="flex justify-between items-center text-xs text-muted-foreground font-mono">
                          <span>{formatMoney(ex.orderTotal || 0)}</span>
                          <span>{formatDate(ex.requestedAt)}</span>
                        </div>

                        {ex.status !== "completed" && ex.status !== "rejected" && (
                          <div className="pt-2 border-t border-border/40 flex flex-col gap-2">
                            {getActionButtons(ex)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {resolvingExchange && (
        <ResolutionDrawer
          exchange={resolvingExchange}
          isOpen={!!resolvingExchange}
          onClose={() => setResolvingExchange(null)}
          onResolved={() => {
            router.invalidate();
          }}
        />
      )}
    </div>
  );
}
