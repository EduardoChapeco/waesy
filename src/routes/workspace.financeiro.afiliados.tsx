import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Users, Search, CheckCircle2, Clock, Banknote, MoreVertical, Loader2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/commerce/page-header";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import { ErrorState } from "@/components/state/states";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getAffiliatePerformance, getCommissionSummary, payAffiliateCommission } from "@/services/affiliates.functions";
import { listStoreAffiliatePartnerships, reviewStoreAffiliatePartnership } from "@/services/affiliate-ledger.functions";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/financeiro/afiliados")({
 head: () => ({ meta: [{ title: "Comissões de Afiliados | Workspace Waesy" }] }),
 loader: async () => {
   try {
 const [performance, summary] = await Promise.all([
 getAffiliatePerformance({ data: {} }),
 getCommissionSummary(),
 ]);
 return { initialPerformance: performance, initialSummary: summary };
   } catch (err) {
     console.error("[loader:workspace.financeiro.afiliados] Unhandled error:", err);
     return { initialPerformance: null, initialSummary: null };
   }
 },
 component: AfiliadosFinanceiroPage,
});

function AfiliadosFinanceiroPage() {
 const { initialPerformance, initialSummary } = ((Route.useLoaderData?.() as any) || {});
 const queryClient = useQueryClient();
 const [search, setSearch] = useState("");

 const payoutMutation = useMutation({
 mutationFn: payAffiliateCommission,
 onSuccess: (data) => {
 toast.success(
 `Repasse concluído! ${data.paidCount} comissões liquidadas (${formatMoney(data.totalPaidCents)}).`,
 );
 queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
 queryClient.invalidateQueries({ queryKey: ["affiliates-performance"] });
 },
 onError: (err: any) => {
 toast.error(err?.message || "Erro ao processar repasse.");
 },
 });

 const { data: summary, isLoading: isSummaryLoading, isError: isSummaryError, error: summaryError, refetch: refetchSummary } = useQuery({
 queryKey: ["affiliates-summary"],
 queryFn: () => getCommissionSummary(),
 initialData: initialSummary,
 staleTime: 60_000,
 });

 const { data: performance, isLoading: isPerformanceLoading, isError: isPerfError, error: perfError, refetch: refetchPerformance } = useQuery({
 queryKey: ["affiliates-performance"],
 queryFn: () => getAffiliatePerformance({ data: {} }),
 initialData: initialPerformance,
 staleTime: 60_000,
 });

 const { data: partnerships = [] } = useQuery({
 queryKey: ["store-affiliate-partnerships"],
 queryFn: () => listStoreAffiliatePartnerships(),
 staleTime: 30_000,
 });

 const reviewPartnershipMutation = useMutation({
 mutationFn: reviewStoreAffiliatePartnership,
 onSuccess: () => {
 toast.success("Solicitação de parceria atualizada.");
 queryClient.invalidateQueries({ queryKey: ["store-affiliate-partnerships"] });
 queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
 },
 onError: (err: any) => {
 toast.error(err?.message || "Erro ao atualizar parceria.");
 },
 });

  // Client-side search (since list is usually small per tenant)
  const filteredPerformance = (performance as any[])?.filter((p: any) =>
    p.sellerName.toLowerCase().includes(search.toLowerCase()),
  ) || [];

  return (
    <div className="flex flex-col h-full gap-6 w-full px-0 sm:px-4 md:px-0 pb-20 font-sans animate-in fade-in duration-200">
      {/* Header Canônico */}
      <PageHeader
        title="Comissões de Parceiros"
        description="Desempenho e repasses consolidados de vendedores e afiliados."
      />

      <CommercialPoliciesPanel
        title="Políticas de Comissão da Loja"
        description="Ative ou desative o cálculo de comissões de equipe e parceiros desta empresa."
        sections={["comissoes"]}
        defaultTab="comissoes"
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
          queryClient.invalidateQueries({ queryKey: ["affiliates-performance"] });
        }}
      />

      {(isSummaryError || isPerfError) && (
        <ErrorState
          title="Falha ao carregar comissões de parceiros"
          description={
            (summaryError instanceof Error ? summaryError.message : null) ||
            (perfError instanceof Error ? perfError.message : null) ||
            "Não foi possível carregar o resumo de comissões."
          }
          onRetry={() => {
            void refetchSummary();
            void refetchPerformance();
          }}
        />
      )}

      {/* Summary Cards (Clean Paradigm - Apple HIG) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="size-4 text-warning" />
            <h2 className="text-xs font-semibold text-muted-foreground">Comissões Pendentes</h2>
          </div>
          {isSummaryLoading ? (
            <div className="h-8 bg-muted animate-pulse motion-reduce:animate-none rounded-lg w-32 mt-1" />
          ) : (
            <p className="text-2xl font-bold text-foreground font-mono">
              {formatMoney(summary?.totalPendingCents ?? 0)}
            </p>
          )}
        </div>
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <h2 className="text-xs font-semibold text-muted-foreground">Comissões Pagas</h2>
          </div>
          {isSummaryLoading ? (
            <div className="h-8 bg-muted animate-pulse motion-reduce:animate-none rounded-lg w-32 mt-1" />
          ) : (
            <p className="text-2xl font-bold text-foreground font-mono">
              {formatMoney(summary?.totalPaidCents ?? 0)}
            </p>
          )}
        </div>
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <Users className="size-4 text-primary" />
            <h2 className="text-xs font-semibold text-muted-foreground">Parceiros Ativos</h2>
          </div>
          {isSummaryLoading ? (
            <div className="h-8 bg-muted animate-pulse motion-reduce:animate-none rounded-lg w-16 mt-1" />
          ) : (
            <p className="text-2xl font-bold text-foreground font-mono">{summary?.sellerCount ?? 0}</p>
          )}
        </div>
      </div>

 {/* Toolbar */}
 <div className="flex items-center gap-3">
 <div className="relative flex-1 max-w-sm">
 <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
 <input
 type="search"
 placeholder="Buscar por parceiro..."
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 className="w-full pl-9 pr-4 py-2 text-sm bg-background rounded-lg outline-none focus:ring-2 focus:ring-primary/20 transition-colors"
 />
 </div>
 <Button
 variant="outline"
 size="sm"
 onClick={() => {
   if (!filteredPerformance || filteredPerformance.length === 0) return;
   const header = "Parceiro,Pedidos,Faturamento (R$),Comissão (R$),Pendente (R$)";
   const rows = filteredPerformance.map((p: any) =>
     [p.sellerName, p.totalOrders, (p.totalRevenueCents / 100).toFixed(2), (p.totalCommissionCents / 100).toFixed(2), (p.pendingCommissionCents / 100).toFixed(2)].join(",")
   );
   const csv = [header, ...rows].join("\n");
   const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
   const url = URL.createObjectURL(blob);
   const a = document.createElement("a");
   a.href = url;
   a.download = "afiliados.csv";
   a.click();
   URL.revokeObjectURL(url);
 }}
>
 Exportar CSV
</Button>
 </div>

 {/* Table */}
 {isPerformanceLoading && (
 <div className="flex justify-center py-16">
 <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-muted-foreground" />
 </div>
 )}

 {!isPerformanceLoading && filteredPerformance?.length === 0 && (
 <div className="flex flex-col items-center justify-center py-16 text-center border-0 rounded-lg bg-muted/10">
 <Users className="size-10 text-muted-foreground/30 mb-3" />
 <p className="text-sm font-medium text-foreground">Nenhum parceiro encontrado.</p>
 <p className="text-sm text-muted-foreground mt-1">
 As comissões aparecerão aqui quando as vendas forem aprovadas.
 </p>
 </div>
 )}

 {!isPerformanceLoading && filteredPerformance && filteredPerformance.length > 0 && (
 <div className="rounded-lg scroll-area-table overflow-x-auto bg-background">
 <table className="w-full text-sm text-left">
 <thead className="bg-muted/30 text-xs text-muted-foreground uppercase tracking-wider">
 <tr>
 <th className="px-4 py-3 font-medium">Parceiro</th>
 <th className="px-4 py-3 font-medium text-right">Pedidos</th>
 <th className="px-4 py-3 font-medium text-right">Faturamento Gerado</th>
 <th className="px-4 py-3 font-medium text-right">Comissão Total</th>
 <th className="px-4 py-3 font-medium text-right">Pendente</th>
 <th className="px-4 py-3 font-medium w-10"></th>
 </tr>
 </thead>
              <tbody className="divide-y divide-border">
                {filteredPerformance.map((p: any) => (
 <tr key={p.sellerId} className="hover:bg-muted/20 transition-colors group">
 <td className="px-4 py-3">
 <p className="font-medium text-foreground flex items-center gap-2">
 {p.sellerName}
 {p.commissionRate > 0 && (
 <Badge variant="outline" className="text-xs h-5">
 {p.commissionRate}%
 </Badge>
 )}
 </p>
 </td>
 <td className="px-4 py-3 text-right">
 <span className="inline-flex items-center gap-1">
 {p.totalOrders} <TrendingUp className="size-3 text-muted-foreground" />
 </span>
 </td>
 <td className="px-4 py-3 text-right font-medium">
 {formatMoney(p.totalRevenueCents)}
 </td>
 <td className="px-4 py-3 text-right font-medium text-primary">
 {formatMoney(p.totalCommissionCents)}
 </td>
 <td className="px-4 py-3 text-right">
 {p.pendingCommissionCents > 0 ? (
 <span className="text-warning font-medium">
 {formatMoney(p.pendingCommissionCents)}
 </span>
 ) : (
 <span className="text-muted-foreground">R$ 0,00</span>
 )}
 </td>
 <td className="px-4 py-3 text-right">
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button
 variant="ghost"
 size="icon"
 className="size-8 opacity-0 group-hover:opacity-100 transition-opacity min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <MoreVertical className="size-4 text-muted-foreground" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-48">
 <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
 disabled={p.pendingCommissionCents === 0 || payoutMutation.isPending}
 onClick={() => payoutMutation.mutate({ data: { sellerId: p.sellerId } })}
 >
 {payoutMutation.isPending ? (
 <Loader2 className="size-4 mr-2 animate-spin motion-reduce:animate-none" />
 ) : (
 <Banknote className="size-4 mr-2" />
 )}
 Gerar Fatura (Payout)
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}

 {/* Solicitações e Parcerias Bilaterais de Afiliados */}
 {Array.isArray(partnerships) && partnerships.length > 0 && (
 <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
 <div className="flex items-center justify-between">
 <h2 className="text-sm font-bold text-foreground">Parcerias Bilaterais da Loja</h2>
 <Badge variant="secondary" className="text-xs font-mono">
 {partnerships.length} vínculo(s)
 </Badge>
 </div>
 <div className="divide-y divide-border/60">
 {partnerships.map((p: any) => (
 <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
 <div>
 <p className="text-sm font-semibold text-foreground">
 {p.affiliateName} {p.affiliateHandle ? `(@${p.affiliateHandle})` : ""}
 </p>
 <p className="text-xs text-muted-foreground">
 Status: {p.status === "approved" ? "Aprovado" : p.status === "rejected" ? "Recusado" : "Pendente"}
 {p.custom_commission_pct != null ? ` · Taxa: ${p.custom_commission_pct}%` : ""}
 </p>
 </div>
 <div className="flex items-center gap-2">
 {p.status !== "approved" && (
 <Button
 type="button"
 size="sm"
 variant="outline"
 disabled={reviewPartnershipMutation.isPending}
 onClick={() =>
 reviewPartnershipMutation.mutate({
 data: { partnershipId: p.id, status: "approved" },
 })
 }
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold focus-visible:ring-2"
 >
 Aprovar
 </Button>
 )}
 {p.status !== "rejected" && (
 <Button
 type="button"
 size="sm"
 variant="ghost"
 disabled={reviewPartnershipMutation.isPending}
 onClick={() =>
 reviewPartnershipMutation.mutate({
 data: { partnershipId: p.id, status: "rejected" },
 })
 }
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold text-destructive focus-visible:ring-2"
 >
 Recusar
 </Button>
 )}
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 );
}
