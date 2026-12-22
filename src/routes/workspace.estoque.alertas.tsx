import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, BellRing, Search, FileSpreadsheet, Plus, Boxes, Flame, ShieldAlert, PackageCheck, CheckCircle2, BarChart3 } from "lucide-react";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/state/states";
import { LoadingState } from "@/components/state/loading";
import { getStockLevels, adjustStock } from "@/services/stock.functions";
import { listSupplies } from "@/services/gastronomy-supplies.functions";
import { Link } from "@tanstack/react-router";
import { getWaitlistDemandCounts } from "@/services/waitlist.functions";
import { playCashRegisterSound, playWarningAlert } from "@/lib/audio-chimes";
import { useWindowSizeClass } from "@/hooks/use-mobile";

export const Route = createFileRoute("/workspace/estoque/alertas")({
  head: () => ({ meta: [{ title: "Alertas de Estoque | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const res = await getStockLevels({ data: {} });
      // Filtrar produtos com estoque baixo (saldo <= 5) ou esgotados
      return (res || []).filter((v: any) => v.stock_on_hand <= 5);
    } catch (err) {
      console.error("[loader:workspace.estoque.alertas] Unhandled loader error:", err);
      return [];
    }
  },
  component: StockAlertsPage,
});

interface StockAlertsViewProps {
  filteredVariants: any[];
  waitlistCounts: Record<string, number>;
  adjustingId: string | null;
  onQuickRefill: (variantId: string, qty: number) => Promise<void>;
  onOpenCustomModal: (variant: any, defaultQty: number) => void;
}

function StockAlertsMobileView({
  filteredVariants,
  waitlistCounts,
  adjustingId,
  onQuickRefill,
  onOpenCustomModal,
}: StockAlertsViewProps) {
  return (
    <div className="space-y-3">
      {filteredVariants.map((v: any) => {
        const available = v.stock_on_hand || 0;
        const waitingCount =
          (waitlistCounts as any)[v.id] ||
          (waitlistCounts as any)[v.product_id] ||
          0;
        const isItemAdjusting = adjustingId === v.id;

        return (
          <div
            key={v.id}
            className="rounded-lg border border-border/70 bg-card p-4 space-y-4 shadow-2xs"
          >
            {/* Topo do Card: SKU, Nível e Fila de Espera */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold px-2 py-1 rounded-md bg-muted/60 text-foreground border border-border/40">
                {v.sku || "Sem SKU"}
              </span>

              <div className="flex items-center gap-2">
                {waitingCount > 0 && (
                  <Badge variant="outline" className="gap-1 text-blue-600 border-blue-200 bg-blue-50/50 dark:bg-blue-950/30 font-bold text-xs px-2 py-1">
                    <BellRing className="size-3" />
                    <span>{waitingCount} na fila</span>
                  </Badge>
                )}

                {available <= 0 ? (
                  <Badge variant="destructive" className="gap-1 text-xs font-bold px-2 py-1">
                    <Flame className="size-3" />
                    Esgotado
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-1 text-xs font-bold text-warning-strong bg-warning/10   px-2 py-1">
                    <AlertTriangle className="size-3 text-warning-strong" />
                    Crítico
                  </Badge>
                )}
              </div>
            </div>

            {/* Nome do Produto */}
            <div>
              <h3 className="font-bold text-base text-foreground leading-snug break-words text-wrap whitespace-normal">
                {v.products?.title || "Produto sem título"}
              </h3>
            </div>

            {/* Saldo em Mãos */}
            <div className="flex items-baseline justify-between pt-2 border-t border-border/30">
              <span className="text-xs font-medium text-muted-foreground">Saldo atual em mãos</span>
              <span className={`text-xl font-mono font-black ${available <= 0 ? "text-destructive" : "text-warning-strong "}`}>
                {available}{" "}
                <span className="text-xs font-normal text-muted-foreground">un.</span>
              </span>
            </div>

            {/* Ações de Reposição Touch Ergonomic (44px) */}
            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onQuickRefill(v.id, 5)}
                disabled={isItemAdjusting}
                className="h-11 min-h-11 flex-1 text-xs font-bold rounded-lg cursor-pointer"
              >
                +5 un
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onQuickRefill(v.id, 10)}
                disabled={isItemAdjusting}
                className="h-11 min-h-11 flex-1 text-xs font-bold rounded-lg cursor-pointer"
              >
                +10 un
              </Button>

              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => {
                  onOpenCustomModal(v, waitingCount > 0 ? waitingCount * 2 : 20);
                }}
                className="h-11 min-h-11 flex-2 text-xs font-bold rounded-lg gap-2 bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Repor</span>
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StockAlertsDesktopView({
  filteredVariants,
  waitlistCounts,
  adjustingId,
  onQuickRefill,
  onOpenCustomModal,
}: StockAlertsViewProps) {
  return (
    <div className="rounded-lg border border-border/70 bg-card overflow-hidden shadow-2xs">
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 bg-muted/20">
            <TableHead className="text-xs font-bold">Produto</TableHead>
            <TableHead className="text-xs font-bold font-mono">SKU</TableHead>
            <TableHead className="text-xs font-bold text-center">Saldo em Mãos</TableHead>
            <TableHead className="text-xs font-bold text-center">Gravidade</TableHead>
            <TableHead className="text-xs font-bold text-center">Fila de Espera</TableHead>
            <TableHead className="text-xs font-bold text-right">Reposição Rápida</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredVariants.map((v: any) => {
            const available = v.stock_on_hand || 0;
            const waitingCount =
              (waitlistCounts as any)[v.id] ||
              (waitlistCounts as any)[v.product_id] ||
              0;
            const isItemAdjusting = adjustingId === v.id;

            return (
              <TableRow key={v.id} className="border-border/40 hover:bg-muted/30 transition-colors">
                <TableCell className="font-semibold text-xs text-foreground break-words text-wrap leading-tight whitespace-normal">
                  {v.products?.title || "Produto sem título"}
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {v.sku || "—"}
                </TableCell>
                <TableCell className="text-center font-mono font-bold text-sm tabular-nums">
                  <span className={available <= 0 ? "text-destructive" : "text-warning-strong "}>
                    {available} un
                  </span>
                </TableCell>
                <TableCell className="text-center">
                  {available <= 0 ? (
                    <Badge variant="destructive" className="gap-1 text-xs font-bold">
                      <Flame className="size-3" />
                      Esgotado
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="gap-1 text-xs font-bold text-warning-strong bg-warning/10  ">
                      <AlertTriangle className="size-3 text-warning-strong" />
                      Crítico ({available} un)
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-center">
                  {waitingCount > 0 ? (
                    <Badge variant="outline" className="gap-1 text-blue-600 border-blue-200 bg-blue-50/50 dark:bg-blue-950/30 font-bold text-xs">
                      <BellRing className="size-3" />
                      <span>{waitingCount} {waitingCount === 1 ? "cliente" : "clientes"}</span>
                    </Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground/60 font-mono">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onQuickRefill(v.id, 5)}
                      disabled={isItemAdjusting}
                      className="h-11 min-h-11 text-xs font-bold px-3 rounded-lg cursor-pointer"
                    >
                      +5
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onQuickRefill(v.id, 10)}
                      disabled={isItemAdjusting}
                      className="h-11 min-h-11 text-xs font-bold px-3 rounded-lg cursor-pointer"
                    >
                      +10
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onOpenCustomModal(v, waitingCount > 0 ? waitingCount * 2 : 20);
                      }}
                      className="h-11 min-h-11 text-xs font-bold px-3 rounded-lg gap-1 cursor-pointer"
                    >
                      <Plus className="size-3" />
                      Personalizado
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function StockAlertsPage() {
  const rawVariants = Route.useLoaderData();
  const variants = Array.isArray(rawVariants) ? rawVariants : [];
  const router = useRouter();
  const { isCompact } = useWindowSizeClass();
  const isMobile = isCompact;

  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterSeverity, setFilterSeverity] = useState<"all" | "out_of_stock" | "low_stock" | "with_waitlist">("all");

  // Estado do Modal de Reposição Customizada
  const [customModalItem, setCustomModalItem] = useState<any | null>(null);
  const [customQuantity, setCustomQuantity] = useState<number>(20);
  const [customNote, setCustomNote] = useState<string>("Entrada de reposição de estoque");
  const [isSubmittingCustom, setIsSubmittingCustom] = useState(false);

  const { data: waitlistCounts = {}, isLoading: isWaitlistLoading, isError: isWaitlistError } = useQuery({
    queryKey: ["waitlist-demand-counts"],
    queryFn: () => getWaitlistDemandCounts(),
  });

  const { data: lowSupplies = [] } = useQuery({
    queryKey: ["stock-alerts-low-supplies"],
    queryFn: () => listSupplies({ data: { lowStockOnly: true } }),
  });

  // KPIs de Ruptura e Alertas
  const kpis = useMemo(() => {
    let outOfStock = 0;
    let lowStock = 0;
    let totalWaitlist = 0;

    variants.forEach((v: any) => {
      const available = v.stock_on_hand || 0;
      if (available <= 0) {
        outOfStock++;
      } else {
        lowStock++;
      }
      const waiting = (waitlistCounts as any)[v.id] || (waitlistCounts as any)[v.product_id] || 0;
      totalWaitlist += waiting;
    });

    return {
      outOfStock,
      lowStock,
      totalWaitlist,
      totalAtRisk: variants.length,
    };
  }, [variants, waitlistCounts]);

  // Filtros combinados de busca e gravidade
  const filteredVariants = useMemo(() => {
    return variants.filter((v: any) => {
      const available = v.stock_on_hand || 0;
      const waiting = (waitlistCounts as any)[v.id] || (waitlistCounts as any)[v.product_id] || 0;
      const title = (v.products?.title || "").toLowerCase();
      const sku = (v.sku || "").toLowerCase();
      const q = searchQuery.toLowerCase().trim();

      if (q && !title.includes(q) && !sku.includes(q)) {
        return false;
      }

      if (filterSeverity === "out_of_stock" && available > 0) return false;
      if (filterSeverity === "low_stock" && available <= 0) return false;
      if (filterSeverity === "with_waitlist" && waiting === 0) return false;

      return true;
    });
  }, [variants, searchQuery, filterSeverity, waitlistCounts]);
  if (isWaitlistLoading && variants.length === 0) {
    return <LoadingState label="Carregando alertas de estoque…" />;
  }
  if (isWaitlistError && variants.length === 0) {
    return <ErrorState title="Não foi possível carregar a demanda" description="Os alertas de estoque estão temporariamente indisponíveis." />;
  }

  const handleQuickRefill = async (variantId: string, qty: number) => {
    setAdjustingId(variantId);
    try {
      await adjustStock({
        data: {
          variantId,
          qty,
          movementType: "purchase",
          note: `Reposição rápida de +${qty} unidades via alertas`,
        },
      });
      playCashRegisterSound();
      toast.success(`${qty} unidades adicionadas ao estoque com sucesso.`);
      router.invalidate();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao repor estoque");
    } finally {
      setAdjustingId(null);
    }
  };

  const handleConfirmCustomRefill = async () => {
    if (!customModalItem || customQuantity <= 0) {
      toast.error("Informe uma quantidade válida maior que zero.");
      return;
    }

    setIsSubmittingCustom(true);
    try {
      await adjustStock({
        data: {
          variantId: customModalItem.id,
          qty: customQuantity,
          movementType: "purchase",
          note: customNote.trim() || "Entrada de reposição de estoque",
        },
      });

      playCashRegisterSound();
      toast.success(`${customQuantity} unidades reabastecidas com sucesso!`);
      setCustomModalItem(null);
      setCustomQuantity(20);
      setCustomNote("Entrada de reposição de estoque");
      router.invalidate();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao registrar reposição.");
    } finally {
      setIsSubmittingCustom(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Produto",
      "SKU",
      "Saldo em Estoque",
      "Status de Gravidade",
      "Clientes na Fila de Espera",
      "Sugestão de Compra",
    ];

    const rows = filteredVariants.map((v: any) => {
      const available = v.stock_on_hand || 0;
      const waiting = (waitlistCounts as any)[v.id] || (waitlistCounts as any)[v.product_id] || 0;
      const statusLabel = available <= 0 ? "Esgotado (Ruptura)" : "Estoque Baixo";
      const suggestion = Math.max(15, waiting * 2);

      return [
        `"${(v.products?.title || "Item sem título").replace(/"/g, '""')}"`,
        `"${v.sku || "-"}"`,
        available,
        `"${statusLabel}"`,
        waiting,
        suggestion,
      ].join(";");
    });

    const csvContent = [headers.join(";"), ...rows].join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `lista_reposicao_estoque_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    playCashRegisterSound();
    toast.success("Lista de compras e reposição exportada em CSV com sucesso!");
  };

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Alertas Críticos de Reposição"
        tabs={[
          { id: "all", label: "Todos", count: variants.length },
          { id: "out_of_stock", label: "Esgotados", count: kpis.outOfStock },
          { id: "low_stock", label: "Críticos", count: kpis.lowStock },
          {
            id: "with_waitlist",
            label: "Com Espera",
            count: variants.filter((v: any) => ((waitlistCounts as any)[v.id] || 0) > 0).length,
          },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeView === "dashboard" ? "dashboard" : filterSeverity}
        onTabChange={(tabId) => {
          if (tabId === "dashboard") {
            setActiveView("dashboard");
          } else {
            setActiveView("operacao");
            setFilterSeverity(tabId as "all" | "out_of_stock" | "low_stock" | "with_waitlist");
          }
        }}
        searchPlaceholder="Buscar por produto ou SKU..."
        searchValue={activeView === "operacao" ? searchQuery : undefined}
        onSearchChange={activeView === "operacao" ? setSearchQuery : undefined}
        primaryAction={{
          label: "Exportar Pedido CSV",
          icon: FileSpreadsheet,
          onClick: handleExportCsv,
          disabled: variants.length === 0,
          variant: "outline",
        }}
      />

      {activeView === "dashboard" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Flame className="size-3.5 text-destructive" />
              Itens Esgotados
            </span>
            <div className="text-2xl font-mono font-bold text-destructive">
              {kpis.outOfStock}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Ruptura total (saldo zero)
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle className="size-3.5 text-warning-strong" />
              Nível Crítico
            </span>
            <div className="text-2xl font-mono font-bold text-warning-strong ">
              {kpis.lowStock}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Saldo entre 1 e 5 unidades
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <BellRing className="size-3.5 text-blue-600" />
              Fila de Espera (Waitlist)
            </span>
            <div className="text-2xl font-mono font-bold text-blue-600 dark:text-blue-400">
              {kpis.totalWaitlist}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Clientes aguardando aviso
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Boxes className="size-3.5 text-foreground" />
              Total SKUs em Risco
            </span>
            <div className="text-2xl font-mono font-bold text-foreground">
              {kpis.totalAtRisk}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Itens monitorados pelo sistema
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* ── BANNER DE ALERTA SE HOUVER CLIENTES ESPERANDO ITENS ESGOTADOS ── */}
          {kpis.totalWaitlist > 0 && (
            <div className="p-4 rounded-lg bg-warning/10 border border-warning/30 flex items-start gap-3 shadow-2xs">
              <ShieldAlert className="size-5 text-warning-strong shrink-0 mt-1" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-warning-strong ">
                  Demanda Reprimida Identificada: {kpis.totalWaitlist} {kpis.totalWaitlist === 1 ? "cliente aguardando" : "clientes aguardando"}
                </h3>
                <p className="text-xs text-warning-strong/80 ">
                  Existem compradores cadastrados na lista de espera aguardando notificação assim que esses itens forem repostos.
                </p>
              </div>
            </div>
          )}

          {/* ── TABELA ANALÍTICA DE ALERTAS ── */}
          {filteredVariants.length === 0 ? (
            <EmptyState
              title={
                variants.length === 0
                  ? "Estoque 100% abastecido"
                  : "Nenhum produto encontrado com os filtros atuais"
              }
              description={
                variants.length === 0
                  ? "Parabéns! Todos os produtos da loja estão com níveis de suprimento saudáveis."
                  : "Tente limpar o termo de busca ou alterar o filtro de gravidade."
              }
            />
          ) : (
            isMobile ? (
            <StockAlertsMobileView
              filteredVariants={filteredVariants}
              waitlistCounts={waitlistCounts as any}
              adjustingId={adjustingId}
              onQuickRefill={handleQuickRefill}
              onOpenCustomModal={(v, defaultQty) => {
                setCustomModalItem(v);
                setCustomQuantity(defaultQty);
              }}
            />
          ) : (
            <StockAlertsDesktopView
              filteredVariants={filteredVariants}
              waitlistCounts={waitlistCounts as any}
              adjustingId={adjustingId}
              onQuickRefill={handleQuickRefill}
              onOpenCustomModal={(v, defaultQty) => {
                setCustomModalItem(v);
                setCustomQuantity(defaultQty);
              }}
            />
          )
          )}

          {/* ── INSUMOS / MATERIAIS EM ALERTA OU ESGOTADOS ── */}
          {Array.isArray(lowSupplies) && lowSupplies.length > 0 && (
            <section className="space-y-3 pt-4 border-t border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Insumos Críticos ({lowSupplies.length})
                </h2>
                <Link
                  to="/workspace/estoque"
                  className="inline-flex items-center h-11 min-h-11 px-4 rounded-lg border border-border text-xs font-bold text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Gerenciar Insumos
                </Link>
              </div>
              <div className="rounded-lg border border-border/70 bg-card overflow-x-auto"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/20">
                      <TableHead className="text-xs font-bold">Insumo</TableHead>
                      <TableHead className="text-xs font-bold text-right">Saldo Atual</TableHead>
                      <TableHead className="text-xs font-bold text-right">Mínimo</TableHead>
                      <TableHead className="text-xs font-bold text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(lowSupplies as any[]).map((s: any) => (
                      <TableRow key={s.id}>
                        <TableCell className="text-xs font-semibold text-foreground">{s.name}</TableCell>
                        <TableCell className="text-xs font-mono text-right">{s.stock_on_hand} {s.unit}</TableCell>
                        <TableCell className="text-xs font-mono text-right text-muted-foreground">{s.min_stock_alert} {s.unit}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant={s.is_out_of_stock ? "destructive" : "secondary"} className="text-xs font-bold">
                            {s.is_out_of_stock ? "Esgotado" : "Crítico"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          )}
        </>
      )}

      {/* ── MODAL DE ENTRADA CUSTOMIZADA DE REPOSIÇÃO ── */}
      <Dialog open={Boolean(customModalItem)} onOpenChange={(open) => !open && setCustomModalItem(null)}>
        <DialogContent className="sm:max-w-md bg-background border-border/80 rounded-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <PackageCheck className="size-4 text-emerald-600" />
              Repor Estoque de Produto
            </DialogTitle>
            <DialogDescription className="text-xs">
              {customModalItem?.products?.title} ({customModalItem?.sku})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">
                Quantidade a Adicionar ao Estoque
              </Label>
              <Input
                type="number"
                min={1}
                value={customQuantity}
                onChange={(e) => setCustomQuantity(parseInt(e.target.value, 10) || 1)}
                className="font-mono font-bold text-sm h-11 rounded-lg bg-background border-border/80"
              />
              <p className="text-xs text-muted-foreground">
                Saldo atual: <strong>{customModalItem?.stock_on_hand || 0} un</strong>  Novo saldo:{" "}
                <strong className="text-emerald-600">
                  {(customModalItem?.stock_on_hand || 0) + customQuantity} un
                </strong>
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">
                Nota / Justificativa de Entrada
              </Label>
              <Input
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Ex: NF 1042 / Fornecedor XPTO"
                className="text-xs h-10 rounded-lg bg-background border-border/80"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCustomModalItem(null)}
              className="rounded-lg text-xs font-bold h-11 min-h-11 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleConfirmCustomRefill}
              disabled={isSubmittingCustom}
              className="rounded-lg text-xs font-bold h-11 min-h-11 cursor-pointer"
            >
              {isSubmittingCustom ? "Registrando..." : "Confirmar Entrada"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
