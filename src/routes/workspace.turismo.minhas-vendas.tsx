import { createFileRoute, isRedirect, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState } from "@/components/state/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getAgencySalesAnalyticsDashboardFn,
  getMySalesAndCommissionsSummaryFn,
} from "@/services/travel-commissions-unified.functions";
import { createOffPayrollAwardReceiptFn } from "@/services/travel-commission-payouts.functions";
import {
  CommissionAwardReceiptModal,
  type OffPayrollReceiptRecord,
} from "@/components/tourism/CommissionAwardReceiptModal";

export const Route = createFileRoute("/workspace/turismo/minhas-vendas")({
  loader: async () => {
    try {
      const personal = await getMySalesAndCommissionsSummaryFn({ data: {} });
      let agency = null;
      if (personal?.canInspectAnyAgent) {
        agency = await getAgencySalesAnalyticsDashboardFn({
          data: { competenceMonth: personal.competenceMonth },
        }).catch(() => null);
      }
      return { initialPersonal: personal, initialAgency: agency, loadError: null as string | null };
    } catch (error: unknown) {
      if (isRedirect(error)) throw error;
      console.error("[loader:/workspace/turismo/minhas-vendas]", error);
      return {
        initialPersonal: null,
        initialAgency: null,
        loadError:
          error instanceof Error
            ? error.message
            : "Não foi possível carregar suas vendas e premiações comerciais.",
      };
    }
  },
  component: MySalesAndAgencyDashboardPage,
  errorComponent: MySalesErrorState,
});

function MySalesErrorState({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <div className="p-6 space-y-4" role="alert">
      <p className="text-sm text-destructive">
        Não foi possível carregar suas vendas e premiações comerciais.
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-11 min-h-11 focus-visible:ring-2"
        onClick={() => {
          void router.invalidate().then(reset).catch(() => toast.error("Falha ao recarregar."));
        }}
      >
        Tentar Novamente
      </Button>
    </div>
  );
}

function MySalesAndAgencyDashboardPage() {
  const { initialPersonal, initialAgency, loadError: initialLoadError } = Route.useLoaderData();

  const [competenceMonth, setCompetenceMonth] = useState(
    initialPersonal?.competenceMonth ||
      `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`,
  );
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [personal, setPersonal] = useState(initialPersonal);
  const [agency, setAgency] = useState(initialAgency);
  const [loadError, setLoadError] = useState<string | null>(initialLoadError || null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(
    initialPersonal?.canInspectAnyAgent ? "agencia" : "consultor",
  );
  const [activeReceipt, setActiveReceipt] = useState<OffPayrollReceiptRecord | null>(null);
  const [issuingForAgent, setIssuingForAgent] = useState<string | null>(null);

  const reloadData = useCallback(
    async (month = competenceMonth, agentId = selectedAgentId) => {
      setLoading(true);
      setLoadError(null);
      try {
        const nextPersonal = await getMySalesAndCommissionsSummaryFn({
          data: {
            competenceMonth: month,
            ...(agentId ? { agentProfileId: agentId } : {}),
          },
        });
        setPersonal(nextPersonal);
        if (nextPersonal?.canInspectAnyAgent) {
          const nextAgency = await getAgencySalesAnalyticsDashboardFn({
            data: { competenceMonth: month },
          }).catch(() => null);
          setAgency(nextAgency);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Erro ao atualizar vendas.";
        setLoadError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [competenceMonth, selectedAgentId],
  );

  useEffect(() => {
    setPersonal(initialPersonal);
    setAgency(initialAgency);
    setLoadError(initialLoadError || null);
  }, [initialPersonal, initialAgency, initialLoadError]);

  const handlePayAgentOffPayroll = async (agentRow: any) => {
    if (!agentRow?.unpaidEligibleSheetIds?.length) return;
    setIssuingForAgent(agentRow.profileId || agentRow.agentName);
    try {
      const res = await createOffPayrollAwardReceiptFn({
        data: {
          beneficiaryProfileId: agentRow.profileId || null,
          beneficiaryEmployeeId: agentRow.employeeId || null,
          beneficiaryName: agentRow.agentName,
          competenceMonth,
          sheetIds: agentRow.unpaidEligibleSheetIds,
          payoutNature: "premiacao_variavel_por_fora",
          payoutChannel: "off_payroll_award",
          paymentMethod: "pix",
          markPaidImmediately: true,
        },
      });
      toast.success(`Recibo ${res.receipt.receipt_code} emitido fora da folha CLT.`);
      await reloadData(competenceMonth, selectedAgentId);
      setActiveReceipt(res.receipt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao emitir recibo de premiação.");
    } finally {
      setIssuingForAgent(null);
    }
  };

  const summary = personal?.summary;
  const tier = summary?.tier;
  const grossGrowth = summary?.grossGrowth;
  const agencyGrowth = agency?.totals?.growth;
  const hasAgencyComparative = Boolean(agencyGrowth && (agencyGrowth.previousValueCents || 0) > 0);
  const hasPersonalComparative = Boolean(grossGrowth && (grossGrowth.previousValueCents || 0) > 0);
  const receipts = personal?.receipts || [];
  const personalEligibleCents =
    (summary?.eligibleAwardCents || 0) + (summary?.approvedAwardCents || 0);

  if (!personal) {
    return (
      <div className="px-0 sm:px-6 py-4 sm:py-6 space-y-6 w-full">
        <ErrorState
          title="Não foi possível carregar suas vendas"
          description={loadError || "Verifique sua sessão ou tente atualizar os dados."}
          onRetry={() => void reloadData(competenceMonth, selectedAgentId)}
        />
      </div>
    );
  }

  return (
    <div className="px-0 sm:px-6 py-4 sm:py-6 space-y-6 w-full motion-reduce:transition-none">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-4">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
          {personal?.canInspectAnyAgent ? "Vendas" : "Minhas Vendas"}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            aria-label="Competência mensal"
            className="h-11 min-h-11 w-40 rounded-lg tabular-nums"
            value={competenceMonth}
            onChange={(e) => {
              const nextMonth = e.target.value;
              setCompetenceMonth(nextMonth);
              void reloadData(nextMonth, selectedAgentId);
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => reloadData(competenceMonth, selectedAgentId)}
          >
            {loading ? (
              <Loader2 className="size-4 mr-2 animate-spin motion-reduce:animate-none" />
            ) : (
              <RefreshCw className="size-4 mr-2" />
            )}
            Atualizar
          </Button>
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="h-auto p-1 gap-1 justify-start overflow-x-auto carousel w-full sm:w-auto">
          {personal?.canInspectAnyAgent && (
            <TabsTrigger value="agencia" className="h-11 min-h-11 px-4 text-xs font-semibold">
              Equipe
            </TabsTrigger>
          )}
          <TabsTrigger value="consultor" className="h-11 min-h-11 px-4 text-xs font-semibold">
            {selectedAgentId ? personal?.agent?.name || "Consultor" : "Minhas Vendas"}
          </TabsTrigger>
          <TabsTrigger value="recibos" className="h-11 min-h-11 px-4 text-xs font-semibold">
            <span>Recibos</span>
            {receipts.length > 0 && (
              <span className="ml-2 text-2xs tabular-nums text-muted-foreground">
                {receipts.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {personal?.canInspectAnyAgent && agency && (
          <TabsContent value="agencia" className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-border/60 divide-y sm:divide-y-0 sm:divide-x divide-border/50">
              <div className="py-4 px-3 sm:px-4 space-y-1">
                <p className="text-xs text-muted-foreground">Vendas brutas</p>
                <p className="text-xl font-semibold tabular-nums text-foreground">
                  {formatMoney(agency.totals.grossSalesCents)}
                </p>
                <div className="text-xs text-muted-foreground flex items-center justify-between gap-2">
                  <span className="tabular-nums">{agency.totals.salesCount} reserva(s)</span>
                  {hasAgencyComparative && agencyGrowth && (
                    <span
                      className={
                        agencyGrowth.growthPct > 0
                          ? "text-emerald-700 dark:text-emerald-400 font-medium tabular-nums"
                          : agencyGrowth.growthPct < 0
                            ? "text-destructive font-medium tabular-nums"
                            : "text-muted-foreground tabular-nums"
                      }
                    >
                      {agencyGrowth.growthPct > 0 ? "+" : ""}
                      {agencyGrowth.growthPct.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>

              <div className="py-4 px-3 sm:px-4 space-y-1">
                <p className="text-xs text-muted-foreground">Receita agência</p>
                <p className="text-xl font-semibold tabular-nums text-foreground">
                  {formatMoney(agency.totals.agencyRevenueCents)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Líquido: {formatMoney(agency.totals.agencyProfitCents)}
                </p>
              </div>

              <div className="py-4 px-3 sm:px-4 space-y-1">
                <p className="text-xs text-muted-foreground">A pagar</p>
                <p
                  className={
                    (agency.totals.awardsEligibleCents || 0) > 0
                      ? "text-xl font-semibold tabular-nums text-primary"
                      : "text-xl font-semibold tabular-nums text-foreground"
                  }
                >
                  {formatMoney(agency.totals.awardsEligibleCents)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Pendente: {formatMoney(agency.totals.awardsPendingCents)}
                </p>
              </div>

              <div className="py-4 px-3 sm:px-4 space-y-1">
                <p className="text-xs text-muted-foreground">Pago no mês</p>
                <p
                  className={
                    (agency.totals.awardsPaidCents || 0) > 0
                      ? "text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                      : "text-xl font-semibold tabular-nums text-foreground"
                  }
                >
                  {formatMoney(agency.totals.awardsPaidCents)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {agency.receipts.length} recibo(s)
                </p>
              </div>
            </div>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground px-2 sm:px-0">Equipe</h2>
              <div className="overflow-x-auto table-container">
                <table className="w-full text-sm border-collapse">
                  <thead className="border-b border-border/60 text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left px-3 py-3 font-medium">Agente</th>
                      <th className="text-left px-3 py-3 font-medium">Faixa</th>
                      <th className="text-right px-3 py-3 font-medium">Vendas</th>
                      <th className="text-right px-3 py-3 font-medium">Var.</th>
                      <th className="text-right px-3 py-3 font-medium">Receita</th>
                      <th className="text-right px-3 py-3 font-medium">Liberado</th>
                      <th className="text-right px-3 py-3 font-medium">Pago</th>
                      <th className="text-right px-3 py-3 font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {agency.agentsBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-10 text-center text-xs text-muted-foreground">
                          Nenhuma venda registrada nesta competência.
                        </td>
                      </tr>
                    ) : (
                      agency.agentsBreakdown.map((ag: any) => {
                        const hasAgentDelta = Number(ag.prevMonthGrowthPct || 0) !== 0;
                        return (
                          <tr
                            key={ag.profileId || ag.agentName}
                            className="hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-3 py-3">
                              <div className="font-medium text-foreground">{ag.agentName}</div>
                              <div className="text-xs text-muted-foreground tabular-nums">
                                {ag.salesCount} venda(s) · {ag.employmentType.toUpperCase()}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <Badge variant="outline" className="font-normal">
                                {ag.activeTierName}
                              </Badge>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums font-medium text-foreground">
                              {formatMoney(ag.grossSalesCents)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-xs">
                              {hasAgentDelta ? (
                                <span
                                  className={
                                    ag.prevMonthGrowthPct > 0
                                      ? "text-emerald-700 dark:text-emerald-400 font-medium"
                                      : "text-destructive font-medium"
                                  }
                                >
                                  {ag.prevMonthGrowthPct > 0 ? "+" : ""}
                                  {ag.prevMonthGrowthPct.toFixed(1)}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                              {formatMoney(ag.agencyRevenueCents)}
                            </td>
                            <td
                              className={
                                (ag.awardEligibleCents || 0) > 0
                                  ? "px-3 py-3 text-right tabular-nums font-medium text-primary"
                                  : "px-3 py-3 text-right tabular-nums text-muted-foreground"
                              }
                            >
                              {formatMoney(ag.awardEligibleCents)}
                            </td>
                            <td
                              className={
                                (ag.awardPaidCents || 0) > 0
                                  ? "px-3 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400"
                                  : "px-3 py-3 text-right tabular-nums text-muted-foreground"
                              }
                            >
                              {formatMoney(ag.awardPaidCents)}
                            </td>
                            <td className="px-3 py-3 text-right">
                              <div className="flex items-center justify-end gap-2">
                                {ag.profileId && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    onClick={() => {
                                      setSelectedAgentId(ag.profileId);
                                      setActiveTab("consultor");
                                      void reloadData(competenceMonth, ag.profileId);
                                    }}
                                  >
                                    Ver
                                  </Button>
                                )}
                                {ag.unpaidEligibleSheetIds.length > 0 && (
                                  <Button
                                    type="button"
                                    variant="default"
                                    disabled={issuingForAgent === (ag.profileId || ag.agentName)}
                                    className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    onClick={() => handlePayAgentOffPayroll(ag)}
                                  >
                                    <Receipt className="size-4 mr-2" />
                                    Pagar
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </TabsContent>
        )}

        <TabsContent value="consultor" className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-border/60 divide-y sm:divide-y-0 sm:divide-x divide-border/50">
            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Vendas brutas</p>
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {formatMoney(summary?.totalGrossCents)}
              </p>
              <div className="text-xs text-muted-foreground flex items-center justify-between gap-2">
                <span className="tabular-nums">{summary?.salesCount || 0} reserva(s)</span>
                {hasPersonalComparative && grossGrowth && (
                  <span
                    className={
                      grossGrowth.growthPct > 0
                        ? "text-emerald-700 dark:text-emerald-400 font-medium tabular-nums"
                        : grossGrowth.growthPct < 0
                          ? "text-destructive font-medium tabular-nums"
                          : "text-muted-foreground tabular-nums"
                    }
                  >
                    {grossGrowth.growthPct > 0 ? "+" : ""}
                    {grossGrowth.growthPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Premiação</p>
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {formatMoney(summary?.totalAwardCents)}
              </p>
              <p className="text-xs text-muted-foreground">
                Faixa {tier?.tierName || "Base"}
              </p>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">A receber</p>
              <p
                className={
                  personalEligibleCents > 0
                    ? "text-xl font-semibold tabular-nums text-primary"
                    : "text-xl font-semibold tabular-nums text-foreground"
                }
              >
                {formatMoney(personalEligibleCents)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Pendente: {formatMoney(summary?.pendingAwardCents)}
              </p>
            </div>

            <div className="py-4 px-3 sm:px-4 space-y-1">
              <p className="text-xs text-muted-foreground">Recebido</p>
              <p
                className={
                  (summary?.paidAwardCents || 0) > 0
                    ? "text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                    : "text-xl font-semibold tabular-nums text-foreground"
                }
              >
                {formatMoney(summary?.paidAwardCents)}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {tier ? `${tier.basePct}% Base · ${tier.overPct}% Over` : "Regra da agência"}
              </p>
            </div>
          </div>

          {tier?.nextTier && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 rounded-lg bg-muted/40 border border-border/50 text-xs">
              <span className="text-muted-foreground">
                Próxima faixa ({tier.nextTier.tierName}): faltam{" "}
                <strong className="text-foreground tabular-nums">
                  {formatMoney(tier.remainingToNextTierCents)}
                </strong>
              </span>
              <span className="text-muted-foreground tabular-nums">
                {tier.nextTier.baseCommissionPct}% Base · {tier.nextTier.overCommissionPct}% Over
              </span>
            </div>
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground px-2 sm:px-0">Lançamentos</h2>
            <div className="overflow-x-auto table-container">
              <table className="w-full text-sm border-collapse">
                <thead className="border-b border-border/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left px-3 py-3 font-medium">Data</th>
                    <th className="text-left px-3 py-3 font-medium">Cliente</th>
                    <th className="text-left px-3 py-3 font-medium">Operadora</th>
                    <th className="text-right px-3 py-3 font-medium">Bruto</th>
                    <th className="text-right px-3 py-3 font-medium">Base</th>
                    <th className="text-right px-3 py-3 font-medium">Premiação</th>
                    <th className="text-left px-3 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(personal?.sales || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-xs text-muted-foreground">
                        Nenhuma venda nesta competência.
                      </td>
                    </tr>
                  ) : (
                    personal.sales.map((sale: any) => (
                      <tr key={sale.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-3 text-xs tabular-nums">
                          <div>{sale.saleDate ? new Date(sale.saleDate).toLocaleDateString("pt-BR") : "—"}</div>
                          <div className="font-mono text-muted-foreground">{sale.internalCode}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-foreground">{sale.clientName}</div>
                          <div className="text-xs text-muted-foreground">{sale.destination}</div>
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <div>{sale.primaryOperator}</div>
                          {sale.locatorCode && (
                            <div className="font-mono text-muted-foreground">{sale.locatorCode}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-foreground">
                          {formatMoney(sale.grossSaleCents)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {formatMoney(sale.netBaseCents)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-medium text-foreground">
                          <div>{formatMoney(sale.agentCommissionTotalCents)}</div>
                          <div className="text-2xs text-muted-foreground">
                            {sale.agentBaseCommissionPct}% / {sale.agentOverCommissionPct}%
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            variant={sale.agentCommissionStatus === "paid" ? "secondary" : "outline"}
                          >
                            {sale.agentCommissionStatus === "paid"
                              ? "Pago"
                              : sale.agentCommissionStatus === "eligible"
                                ? "Liberado"
                                : "Aguardando"}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="recibos" className="space-y-4">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground px-2 sm:px-0">Recibos</h2>
            {receipts.length === 0 ? (
              <div className="border-t border-border/60 py-10 text-center text-xs text-muted-foreground">
                Nenhum recibo emitido.
              </div>
            ) : (
              <div className="divide-y divide-border/50 border-y border-border/60">
                {receipts.map((rec: any) => (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 px-2 sm:px-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm text-foreground tabular-nums">
                          {rec.receipt_code}
                        </span>
                        <Badge variant="outline" className="tabular-nums">
                          {rec.competence_month}
                        </Badge>
                        {rec.acknowledged_at && (
                          <Badge
                            variant="secondary"
                            className="text-emerald-700 dark:text-emerald-400 gap-1"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Assinado
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {rec.sales_count} reserva(s) ·{" "}
                        {new Date(rec.issued_at).toLocaleDateString("pt-BR")} ·{" "}
                        <strong className="text-foreground">{formatMoney(rec.net_paid_cents)}</strong>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => setActiveReceipt(rec)}
                    >
                      Abrir Recibo
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>
      </Tabs>

      <CommissionAwardReceiptModal
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => !open && setActiveReceipt(null)}
        canMarkPaid={Boolean(personal?.canInspectAnyAgent)}
        canAcknowledge
        onUpdated={() => reloadData(competenceMonth, selectedAgentId)}
      />
    </div>
  );
}
