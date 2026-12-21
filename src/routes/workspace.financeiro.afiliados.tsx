import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Users, Search, CheckCircle2, Clock, Banknote, MoreVertical, Loader2, TrendingUp, BarChart3, SlidersHorizontal, ShieldCheck, RefreshCw, Plus, ExternalLink, Ban, DollarSign, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { AffiliateModuleNav } from "@/components/workspace/affiliates/AffiliateModuleNav";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import { ErrorState } from "@/components/state/states";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getAffiliatePerformance, getCommissionSummary, payAffiliateCommission } from "@/services/affiliates.functions";
import {
  createStoreAffiliatePartnershipByHandle,
  listAffiliateMarketingCharges,
  listStoreAffiliatePartnerships,
  matureEligibleAffiliateCommissions,
  recordAffiliateMarketingCharge,
  reviewStoreAffiliatePartnership,
  updateAffiliateMarketingChargeStatus,
  updateStoreAffiliatePartnerControl,
} from "@/services/affiliate-ledger.functions";
import { formatMoney, parseReaisToCents } from "@/lib/money";

export const Route = createFileRoute("/workspace/financeiro/afiliados")({
 validateSearch: (search: Record<string, unknown>): { tab?: "painel" | "parcerias" | "politicas" } => {
   const raw = typeof search.tab === "string" ? search.tab : "";
   if (raw === "parcerias" || raw === "politicas" || raw === "painel") {
     return { tab: raw };
   }
   return { tab: "painel" };
 },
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
  const searchParams = (Route.useSearch?.() as { tab?: "painel" | "parcerias" | "politicas" }) || {};
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"painel" | "parcerias" | "politicas">(
    searchParams.tab || "painel",
  );

  useEffect(() => {
    if (searchParams.tab && searchParams.tab !== activeTab) {
      setActiveTab(searchParams.tab);
    }
  }, [searchParams.tab]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteHandle, setInviteHandle] = useState("");
  const [inviteRate, setInviteRate] = useState("");
  const [inviteNotes, setInviteNotes] = useState("");
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [chargeOpen, setChargeOpen] = useState(false);
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeDesc, setChargeDesc] = useState("");
  const [chargeHandle, setChargeHandle] = useState("");
  const [chargeDueDate, setChargeDueDate] = useState("");
  const [chargePaidNow, setChargePaidNow] = useState(true);

  const { data: marketingCharges = [] } = useQuery({
    queryKey: ["affiliate-marketing-charges"],
    queryFn: () => listAffiliateMarketingCharges(),
    staleTime: 30_000,
  });

  const updateChargeStatusMutation = useMutation({
    mutationFn: updateAffiliateMarketingChargeStatus,
    onSuccess: () => {
      toast.success("Status da cobrança atualizado.");
      queryClient.invalidateQueries({ queryKey: ["affiliate-marketing-charges"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar cobrança."),
  });

  const inviteMutation = useMutation({
    mutationFn: () => {
      const rateNum = inviteRate.trim() ? Number(inviteRate.replace(",", ".")) : null;
      if (rateNum !== null && (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100)) {
        throw new Error("Informe uma taxa válida entre 0 e 100%.");
      }
      return createStoreAffiliatePartnershipByHandle({
        data: {
          handle: inviteHandle.trim(),
          customCommissionPct: rateNum,
          notes: inviteNotes.trim() || undefined,
          autoApprove: true,
        },
      });
    },
    onSuccess: (res) => {
      toast.success(`Parceiro @${res.handle} vinculado e aprovado!`);
      setInviteOpen(false);
      setInviteHandle("");
      setInviteRate("");
      setInviteNotes("");
      queryClient.invalidateQueries({ queryKey: ["store-affiliate-partnerships"] });
      queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
      queryClient.invalidateQueries({ queryKey: ["affiliates-performance"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao cadastrar parceiro."),
  });

  const partnerControlMutation = useMutation({
    mutationFn: updateStoreAffiliatePartnerControl,
    onSuccess: () => {
      toast.success("Status do perfil atualizado.");
      queryClient.invalidateQueries({ queryKey: ["affiliates-performance"] });
      queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar perfil do parceiro."),
  });

  const chargeMutation = useMutation({
    mutationFn: () => {
      const cents = parseReaisToCents(chargeAmount);
      if (cents === null || cents <= 0) {
        throw new Error("Informe um valor válido maior que zero.");
      }
      return recordAffiliateMarketingCharge({
        data: {
          amountCents: cents,
          description: chargeDesc.trim(),
          partnerHandle: chargeHandle.trim() || undefined,
          dueDate: chargeDueDate || undefined,
          chargeType: "receita_verba_marketing",
          markAsPaidNow: chargePaidNow,
        },
      });
    },
    onSuccess: () => {
      toast.success(
        chargePaidNow
          ? "Cobrança de verba de marketing lançada como paga no financeiro."
          : "Cobrança de verba de marketing registrada como pendente.",
      );
      setChargeOpen(false);
      setChargeAmount("");
      setChargeDesc("");
      setChargeHandle("");
      setChargeDueDate("");
      setChargePaidNow(true);
      queryClient.invalidateQueries({ queryKey: ["affiliate-marketing-charges"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao lançar verba de marketing."),
  });

  const matureMutation = useMutation({
    mutationFn: () => matureEligibleAffiliateCommissions(),
    onSuccess: (res) => {
      if (res.maturedCount > 0) {
        toast.success(`${res.maturedCount} comissão(ões) maturadas (${formatMoney(res.totalMaturedCents)}).`);
      } else {
        toast.info("Nenhuma comissão atingiu o prazo de maturação ainda.");
      }
      queryClient.invalidateQueries({ queryKey: ["affiliates-summary"] });
      queryClient.invalidateQueries({ queryKey: ["affiliates-performance"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao maturar comissões.");
    },
  });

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
      <AffiliateModuleNav activeTabOverride={activeTab} />

      <WorkspaceCanonicalToolbar
        title="Comissões de Parceiros"
        tabs={[
          { id: "painel", label: "Painel & Repasses", icon: BarChart3, count: (performance as any[])?.length || 0 },
          { id: "parcerias", label: "Parcerias Bilaterais", icon: Users, count: Array.isArray(partnerships) ? partnerships.length : 0 },
          { id: "politicas", label: "Políticas & Regras", icon: SlidersHorizontal },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as "painel" | "parcerias" | "politicas")}
        searchValue={activeTab === "painel" ? search : undefined}
        onSearchChange={activeTab === "painel" ? setSearch : undefined}
        searchPlaceholder="Buscar por parceiro..."
        primaryAction={
          activeTab === "parcerias"
            ? {
                label: "Cadastrar Parceiro",
                icon: Plus,
                onClick: () => setInviteOpen(true),
              }
            : undefined
        }
        secondaryActions={
          activeTab === "painel"
            ? [
                {
                  label: matureMutation.isPending ? "Liberando..." : "Liberar Maturadas",
                  icon: RefreshCw,
                  onClick: () => matureMutation.mutate(),
                },
                {
                  label: "Cobrar Verba Mkt",
                  icon: DollarSign,
                  onClick: () => setChargeOpen(true),
                },
              ]
            : undefined
        }
      />

      {activeTab === "politicas" && (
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
      )}

      {activeTab === "painel" && (
        <>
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="size-4 text-primary" />
            <h2 className="text-xs font-semibold text-muted-foreground">Disponível (Maturado)</h2>
          </div>
          {isSummaryLoading ? (
            <div className="h-8 bg-muted animate-pulse motion-reduce:animate-none rounded-lg w-32 mt-1" />
          ) : (
            <p className="text-2xl font-bold text-foreground font-mono">
              {formatMoney((summary as any)?.totalAvailableCents ?? 0)}
            </p>
          )}
        </div>
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="size-4 text-warning" />
            <h2 className="text-xs font-semibold text-muted-foreground">Em Garantia / Pendente</h2>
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
 <th className="px-4 py-3 font-medium text-right">Disponível</th>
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
 {p.isExternal && (
 <Badge variant="secondary" className="text-xs h-5">
 Externo
 </Badge>
 )}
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
 {p.availableCommissionCents > 0 ? (
 <span className="text-emerald-600 font-medium">
 {formatMoney(p.availableCommissionCents)}
 </span>
 ) : (
 <span className="text-muted-foreground">R$ 0,00</span>
 )}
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
 <DropdownMenuContent align="end" className="w-52">
 <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
 disabled={p.isExternal || (p.availableCommissionCents ?? p.pendingCommissionCents) === 0 || payoutMutation.isPending}
 onClick={() => payoutMutation.mutate({ data: { sellerId: p.sellerId } })}
 >
 {payoutMutation.isPending ? (
 <Loader2 className="size-4 mr-2 animate-spin motion-reduce:animate-none" />
 ) : (
 <Banknote className="size-4 mr-2" />
 )}
 Gerar Fatura (Payout)
 </DropdownMenuItem>
 {p.handle && (
 <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo" expiry:"2027-12-31" */
 onClick={() => window.open(`/u/${p.handle}?modo=comercial`, "_blank", "noopener,noreferrer")}
 >
 <ExternalLink className="size-4 mr-2" />
 Ver Vitrine Pública
 </DropdownMenuItem>
 )}
 {!p.isExternal && (
 <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo" expiry:"2027-12-31" */
 disabled={partnerControlMutation.isPending}
 onClick={() => partnerControlMutation.mutate({ data: { partnerId: p.sellerId, status: "suspended" } })}
 >
 <Ban className="size-4 mr-2 text-destructive" />
 Bloquear Perfil
 </DropdownMenuItem>
 )}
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
      {Array.isArray(marketingCharges) && marketingCharges.length > 0 && (
        <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-foreground">Verbas de Marketing</h2>
            <Badge variant="secondary" className="text-xs font-mono">
              {marketingCharges.length} lançamento(s)
            </Badge>
          </div>
          <div className="divide-y divide-border/60">
            {marketingCharges.map((c: any) => (
              <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{c.description}</p>
                    <Badge variant={c.status === "paid" ? "secondary" : "outline"} className="text-xs">
                      {c.status === "paid" ? "Paga" : c.status === "cancelled" ? "Cancelada" : "Pendente"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">
                    {formatMoney(Number(c.amount_cents || 0))}
                    {c.affiliate_handle ? ` · @${c.affiliate_handle}` : ""}
                    {c.due_date ? ` · Venc: ${c.due_date}` : ""}
                  </p>
                </div>
                {(c.status === "pending" || c.status === "overdue") && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updateChargeStatusMutation.isPending}
                      onClick={() => updateChargeStatusMutation.mutate({ data: { chargeId: c.id, status: "paid" } })}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold focus-visible:ring-2"
                    >
                      Marcar Paga
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={updateChargeStatusMutation.isPending}
                      onClick={() => updateChargeStatusMutation.mutate({ data: { chargeId: c.id, status: "cancelled" } })}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold text-destructive focus-visible:ring-2"
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
        </>
      )}

      {activeTab === "parcerias" && (
        Array.isArray(partnerships) && partnerships.length > 0 ? (
 <div className="rounded-lg border border-border/70 bg-card p-4 space-y-3">
 <div className="flex items-center justify-between gap-2">
 <h2 className="text-sm font-bold text-foreground">Parcerias Bilaterais da Loja</h2>
 <Badge variant="secondary" className="text-xs font-mono">
 {partnerships.length} vínculo(s)
 </Badge>
 </div>
 <div className="divide-y divide-border/60">
 {partnerships.map((p: any) => {
 const draftValue = rateDrafts[p.id] ?? (p.custom_commission_pct != null ? String(p.custom_commission_pct) : "");
 const statusLabel =
 p.status === "approved"
 ? "Aprovado"
 : p.status === "rejected"
 ? "Recusado"
 : p.status === "revoked"
 ? "Bloqueado"
 : "Pendente";
 return (
 <div key={p.id} className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
 <div className="space-y-1">
 <div className="flex items-center gap-2 flex-wrap">
 <p className="text-sm font-semibold text-foreground">
 {p.affiliateName} {p.affiliateHandle ? `(@${p.affiliateHandle})` : ""}
 </p>
 <Badge variant={p.status === "approved" ? "secondary" : "outline"} className="text-xs">
 {statusLabel}
 </Badge>
 {p.visibility_status === "hidden" && (
 <Badge variant="outline" className="text-xs text-muted-foreground">
 Oculta
 </Badge>
 )}
 </div>
 {p.affiliateHandle && (
 <a
 href={`/u/${p.affiliateHandle}?modo=comercial`}
 target="_blank"
 rel="noreferrer"
 className="text-xs text-primary inline-flex items-center gap-1 hover:underline"
 >
 Abrir vitrine própria <ExternalLink className="size-3" />
 </a>
 )}
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <div className="flex items-center gap-1">
 <Input
 type="number"
 min={0}
 max={100}
 step="0.5"
 placeholder="% loja"
 value={draftValue}
 onChange={(e) => setRateDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
 className="w-24 h-11 sm:h-9 text-xs font-mono"
 aria-label={`Taxa de comissão de ${p.affiliateName}`}
 />
 <Button
 type="button"
 size="sm"
 variant="outline"
 disabled={reviewPartnershipMutation.isPending}
 onClick={() => {
 const raw = draftValue.trim();
 const parsed = raw === "" ? null : Number(raw.replace(",", "."));
 if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0 || parsed > 100)) {
 toast.error("Taxa inválida (use 0 a 100).");
 return;
 }
 reviewPartnershipMutation.mutate({
 data: { partnershipId: p.id, status: p.status, customCommissionPct: parsed },
 });
 }}
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold focus-visible:ring-2"
 >
 Salvar Taxa
 </Button>
 </div>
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
 {p.status !== "revoked" && (
 <Button
 type="button"
 size="sm"
 variant="ghost"
 disabled={reviewPartnershipMutation.isPending}
 onClick={() =>
 reviewPartnershipMutation.mutate({
 data: {
 partnershipId: p.id,
 status: p.status,
 visibilityStatus: p.visibility_status === "hidden" ? "visible" : "hidden",
 },
 })
 }
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-1 focus-visible:ring-2"
 >
 {p.visibility_status === "hidden" ? (
 <>
 <Eye className="size-3.5" /> Exibir
 </>
 ) : (
 <>
 <EyeOff className="size-3.5" /> Ocultar
 </>
 )}
 </Button>
 )}
 {p.status !== "revoked" && (
 <Button
 type="button"
 size="sm"
 variant="ghost"
 disabled={reviewPartnershipMutation.isPending}
 onClick={() =>
 reviewPartnershipMutation.mutate({
 data: { partnershipId: p.id, status: "revoked" },
 })
 }
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold text-destructive focus-visible:ring-2"
 >
 Bloquear
 </Button>
 )}
 {p.status === "pending" && (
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
 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold text-muted-foreground focus-visible:ring-2"
 >
 Recusar
 </Button>
 )}
 </div>
 </div>
 );
 })}
 </div>
 </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center rounded-lg bg-muted/10 gap-3">
            <Users className="size-10 text-muted-foreground/30" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Nenhuma parceria bilateral registrada.</p>
              <p className="text-sm text-muted-foreground">
                Cadastre um afiliado pelo @handle ou aguarde novas inscrições para aprovar.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setInviteOpen(true)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <Plus className="size-4" /> Cadastrar Parceiro
            </Button>
          </div>
        )
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle>Cadastrar / Vincular Parceiro</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="invite-handle" className="text-xs font-semibold">@handle do Afiliado ou Criador</Label>
              <Input
                id="invite-handle"
                placeholder="ex: maria.silva"
                value={inviteHandle}
                onChange={(e) => setInviteHandle(e.target.value)}
                className="h-11 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="invite-rate" className="text-xs font-semibold">Comissão Individual (%) — opcional</Label>
              <Input
                id="invite-rate"
                type="number"
                min={0}
                max={100}
                step="0.5"
                placeholder="Deixe vazio para usar padrão"
                value={inviteRate}
                onChange={(e) => setInviteRate(e.target.value)}
                className="h-11 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="invite-notes" className="text-xs font-semibold">Observações</Label>
              <Input
                id="invite-notes"
                placeholder="Ex: campanha verão, cupom exclusivo"
                value={inviteNotes}
                onChange={(e) => setInviteNotes(e.target.value)}
                className="h-11 rounded-lg text-sm"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)} className="h-11 min-h-11 text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!inviteHandle.trim() || inviteMutation.isPending}
              onClick={() => inviteMutation.mutate()}
              className="h-11 min-h-11 text-xs font-semibold"
            >
              {inviteMutation.isPending ? "Salvando..." : "Vincular e Aprovar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={chargeOpen} onOpenChange={setChargeOpen}>
        <DialogContent className="sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle>Cobrar Verba de Marketing</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="charge-amount" className="text-xs font-semibold">Valor (R$)</Label>
              <Input
                id="charge-amount"
                placeholder="Ex: 500,00"
                value={chargeAmount}
                onChange={(e) => setChargeAmount(e.target.value)}
                className="h-11 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="charge-handle" className="text-xs font-semibold">@handle do Parceiro (opcional)</Label>
              <Input
                id="charge-handle"
                placeholder="ex: parceiro.oficial"
                value={chargeHandle}
                onChange={(e) => setChargeHandle(e.target.value)}
                className="h-11 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="charge-desc" className="text-xs font-semibold">Descrição da Cobrança</Label>
              <Input
                id="charge-desc"
                placeholder="Ex: Cota de impulsionamento mensal"
                value={chargeDesc}
                onChange={(e) => setChargeDesc(e.target.value)}
                className="h-11 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="charge-due-date" className="text-xs font-semibold">Vencimento (opcional)</Label>
              <Input
                id="charge-due-date"
                type="date"
                value={chargeDueDate}
                onChange={(e) => setChargeDueDate(e.target.value)}
                className="h-11 rounded-lg text-sm font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={chargePaidNow}
                onChange={(e) => setChargePaidNow(e.target.checked)}
                className="size-4 rounded accent-primary cursor-pointer"
              />
              <span>Baixar imediatamente no financeiro como recebida</span>
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setChargeOpen(false)} className="h-11 min-h-11 text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!chargeAmount.trim() || !chargeDesc.trim() || chargeMutation.isPending}
              onClick={() => chargeMutation.mutate()}
              className="h-11 min-h-11 text-xs font-semibold"
            >
              {chargeMutation.isPending ? "Lançando..." : "Lançar no Financeiro"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
 </div>
 );
}
