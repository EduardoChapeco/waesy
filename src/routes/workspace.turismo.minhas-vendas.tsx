import { createFileRoute, isRedirect, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import {
  CheckCircle2,
  Loader2,
  Receipt,
  RefreshCw,
  SlidersHorizontal,
  BarChart3,
} from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/state/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getAgencySalesAnalyticsDashboardFn,
  getMySalesAndCommissionsSummaryFn,
  listStoreSalesAgentsFn,
  reassignTravelSaleSellerFn,
  recalculateMonthCommissionsFn,
  upsertAgentCommissionRuleProfileFn,
} from "@/services/travel-commissions-unified.functions";
import type { TravelAgentTierDefinition } from "@/lib/travel/commission-engine";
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
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Minhas Vendas & Premiações"
      toolDescription="O painel comercial de vendas de turismo e comissões é exclusivo para agências de turismo."
    >
      <MySalesAndAgencyDashboardPage />
    </NicheOperationalGuard>
  ),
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
  const [isRuleDialogOpen, setIsRuleDialogOpen] = useState(false);
  const [isSavingRule, setIsSavingRule] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [salesAgentsList, setSalesAgentsList] = useState<Array<{ profileId: string; name: string }>>([]);
  const [reassignTarget, setReassignTarget] = useState<{ sheetId: string; clientName: string; sellerProfileId: string } | null>(null);
  const [isReassigning, setIsReassigning] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    profileId: "",
    employeeId: "" as string | null,
    agentName: "",
    isCommissionEnabled: true,
    baseCommissionEnabled: true,
    overCommissionEnabled: true,
    tiersEnabled: true,
    includeInTeamGoals: true,
    baseCommissionPct: 0,
    defaultOverCommissionPct: 0,
    commissionCalculationBasis: "agency_commission_share" as "net_sale_plus_over" | "agency_commission_share",
    goalEvaluationBasis: "gross_sale" as "gross_sale" | "net_sale" | "agency_revenue",
    releaseTrigger: "no_recebimento_operadora" as
      | "na_emissao"
      | "na_liquidacao_cliente"
      | "no_recebimento_operadora"
      | "pos_embarque",
    payoutMode: "off_payroll_award" as "off_payroll_award" | "pj_repasse",
    hideAgencyNetFromSeller: true,
    pixKey: "",
    tiers: [] as TravelAgentTierDefinition[],
  });

  const openAgentRuleEditor = async (ag: any) => {
    const pid = ag?.profileId || personal?.agent?.profileId || "";
    if (!pid) {
      toast.error("Este lançamento não está vinculado a um usuário da equipe.");
      return;
    }
    try {
      const agentsRes = await listStoreSalesAgentsFn();
      const matched = (agentsRes?.agents || []).find((a: any) => a.profileId === pid);
      const existingRule = matched?.ruleProfile;
      setRuleForm({
        profileId: pid,
        employeeId: ag?.employeeId || matched?.employeeId || null,
        agentName: ag?.agentName || matched?.name || "Consultor",
        isCommissionEnabled: existingRule?.isCommissionEnabled !== false,
        baseCommissionEnabled: existingRule?.baseCommissionEnabled !== false,
        overCommissionEnabled: existingRule?.overCommissionEnabled !== false,
        tiersEnabled: existingRule?.tiersEnabled !== false,
        includeInTeamGoals: existingRule?.includeInTeamGoals !== false,
        baseCommissionPct: Number(existingRule?.baseCommissionPct ?? 0),
        defaultOverCommissionPct: Number(existingRule?.defaultOverCommissionPct ?? 0),
        commissionCalculationBasis: existingRule?.commissionCalculationBasis || "agency_commission_share",
        goalEvaluationBasis: existingRule?.goalEvaluationBasis || "gross_sale",
        releaseTrigger: existingRule?.releaseTrigger || "no_recebimento_operadora",
        payoutMode: existingRule?.payoutMode || "off_payroll_award",
        hideAgencyNetFromSeller: existingRule?.hideAgencyNetFromSeller !== false,
        pixKey: existingRule?.pixKey || "",
        tiers: Array.isArray(existingRule?.tiers) ? existingRule.tiers : [],
      });
      setIsRuleDialogOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar regra do consultor.");
    }
  };

  const handleSaveAgentRule = async () => {
    if (!ruleForm.profileId) return;
    setIsSavingRule(true);
    try {
      await upsertAgentCommissionRuleProfileFn({
        data: {
          profileId: ruleForm.profileId,
          employeeId: ruleForm.employeeId || null,
          agentName: ruleForm.agentName,
          isCommissionEnabled: ruleForm.isCommissionEnabled,
          baseCommissionEnabled: ruleForm.baseCommissionEnabled,
          overCommissionEnabled: ruleForm.overCommissionEnabled,
          tiersEnabled: ruleForm.tiersEnabled,
          includeInTeamGoals: ruleForm.includeInTeamGoals,
          baseCommissionPct: Number(ruleForm.baseCommissionPct) || 0,
          defaultOverCommissionPct: Number(ruleForm.defaultOverCommissionPct) || 0,
          commissionCalculationBasis: ruleForm.commissionCalculationBasis,
          goalEvaluationBasis: ruleForm.goalEvaluationBasis,
          releaseTrigger: ruleForm.releaseTrigger,
          payoutMode: ruleForm.payoutMode,
          hideAgencyNetFromSeller: ruleForm.hideAgencyNetFromSeller,
          tierRetroactiveInMonth: true,
          pixKey: ruleForm.pixKey || null,
          tiers: ruleForm.tiers,
        },
      });
      await recalculateMonthCommissionsFn({ data: { competenceMonth } });
      toast.success("Regra salva e competência recalculada com sucesso.");
      setIsRuleDialogOpen(false);
      await reloadData(competenceMonth, selectedAgentId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar regra de comissão.");
    } finally {
      setIsSavingRule(false);
    }
  };

  const handleRecalculateMonth = async () => {
    setIsRecalculating(true);
    try {
      const res = await recalculateMonthCommissionsFn({ data: { competenceMonth } });
      toast.success(`${res.recalculatedCount} lançamento(s) recalculado(s) em ${competenceMonth}.`);
      await reloadData(competenceMonth, selectedAgentId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao recalcular competência.");
    } finally {
      setIsRecalculating(false);
    }
  };

  const openReassignDialog = async (sale: any) => {
    try {
      if (salesAgentsList.length === 0) {
        const res = await listStoreSalesAgentsFn();
        setSalesAgentsList(res?.agents || []);
      }
      setReassignTarget({
        sheetId: sale.id,
        clientName: sale.clientName || "Venda",
        sellerProfileId: selectedAgentId || personal?.agent?.profileId || "",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar equipe.");
    }
  };

  const handleConfirmReassign = async () => {
    if (!reassignTarget?.sheetId || !reassignTarget?.sellerProfileId) return;
    setIsReassigning(true);
    try {
      await reassignTravelSaleSellerFn({
        data: {
          sheetId: reassignTarget.sheetId,
          sellerProfileId: reassignTarget.sellerProfileId,
        },
      });
      toast.success("Vendedor reatribuído e comissão recalculada.");
      setReassignTarget(null);
      await reloadData(competenceMonth, selectedAgentId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao reatribuir vendedor.");
    } finally {
      setIsReassigning(false);
    }
  };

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
      <WorkspaceCanonicalToolbar
        title={personal?.canInspectAnyAgent ? "Vendas" : "Minhas Vendas"}
        tabs={[
          ...(personal?.canInspectAnyAgent ? [{ id: "agencia", label: "Equipe" }] : []),
          {
            id: "consultor",
            label: selectedAgentId ? personal?.agent?.name || "Consultor" : "Minhas Vendas",
          },
          {
            id: "recibos",
            label: "Recibos",
            count: receipts.length > 0 ? receipts.length : undefined,
          },
          ...(personal?.canEditRules ? [{ id: "regras", label: "Políticas e Regras" }] : []),
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        filterSlot={
          <Input
            type="month"
            aria-label="Competência mensal"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-40 rounded-lg tabular-nums text-xs"
            value={competenceMonth}
            onChange={(e) => {
              const nextMonth = e.target.value;
              setCompetenceMonth(nextMonth);
              void reloadData(nextMonth, selectedAgentId);
            }}
          />
        }
        secondaryActions={[
          {
            label: "Atualizar",
            icon: RefreshCw,
            onClick: () => void reloadData(competenceMonth, selectedAgentId),
            disabled: loading,
            loading,
          },
          ...(selectedAgentId
            ? [
                {
                  label: "Minhas Vendas",
                  onClick: () => {
                    setSelectedAgentId("");
                    void reloadData(competenceMonth, "");
                  },
                },
              ]
            : []),
        ]}
        primaryAction={
          personal?.canEditRules
            ? {
                label: isRecalculating ? "Recalculando..." : "Recalcular Mês",
                icon: SlidersHorizontal,
                onClick: handleRecalculateMonth,
                disabled: isRecalculating,
                loading: isRecalculating,
              }
            : undefined
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsContent value="dashboard" className="space-y-6">
          {personal?.canInspectAnyAgent && agency && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-foreground">Resumo da Agência</h2>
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
            </div>
          )}

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-foreground">
              {selectedAgentId ? personal?.agent?.name || "Consultor" : "Meu Desempenho"}
            </h2>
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
          </div>
        </TabsContent>

        {personal?.canInspectAnyAgent && agency && (
          <TabsContent value="agencia" className="space-y-6">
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
                                {personal?.canEditRules && ag.profileId && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    onClick={() => openAgentRuleEditor(ag)}
                                  >
                                    Regras
                                  </Button>
                                )}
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
                    {personal?.canEditRules && (
                      <th className="text-right px-3 py-3 font-medium">Ação</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(personal?.sales || []).length === 0 ? (
                    <tr>
                      <td colSpan={personal?.canEditRules ? 8 : 7} className="px-3 py-10 text-center text-xs text-muted-foreground">
                        Nenhuma venda nesta competência.
                      </td>
                    </tr>
                  ) : (
                    personal.sales.map((sale: any) => (
                      <tr key={sale.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-3 text-xs tabular-nums">
                          <div>{sale.saleDate ? formatIsoDatePtBr(sale.saleDate) : "—"}</div>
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
                        {personal?.canEditRules && (
                          <td className="px-3 py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              className="h-11 min-h-11 text-xs rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              onClick={() => void openReassignDialog(sale)}
                            >
                              Reatribuir
                            </Button>
                          </td>
                        )}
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

        {personal?.canEditRules && (
          <TabsContent value="regras" className="space-y-6">
            <CommercialPoliciesPanel
              title="Políticas de Comissão e Sincronização"
              description="Controle chaves gerais de comissão, faixas, over e sincronizações de APIs desta agência."
              sections={["comissoes", "sincronizacao"]}
              defaultTab="comissoes"
              onSaved={() => {
                void reloadData(competenceMonth, selectedAgentId);
              }}
            />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={Boolean(reassignTarget)} onOpenChange={(open) => !open && setReassignTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reatribuir Vendedor</DialogTitle>
            <DialogDescription>
              Selecione o consultor responsável por {reassignTarget?.clientName}. A comissão será recalculada para a faixa do consultor.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label className="text-xs font-semibold">Novo Vendedor / Consultor</Label>
            <select
              value={reassignTarget?.sellerProfileId || ""}
              onChange={(e) =>
                setReassignTarget((prev) => (prev ? { ...prev, sellerProfileId: e.target.value } : null))
              }
              className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Selecionar consultor...</option>
              {salesAgentsList.map((ag) => (
                <option key={ag.profileId} value={ag.profileId}>
                  {ag.name}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="h-11 min-h-11" onClick={() => setReassignTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isReassigning || !reassignTarget?.sellerProfileId}
              className="h-11 min-h-11"
              onClick={handleConfirmReassign}
            >
              {isReassigning ? "Reatribuindo..." : "Confirmar Reatribuição"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CommissionAwardReceiptModal
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => !open && setActiveReceipt(null)}
        canMarkPaid={Boolean(personal?.canInspectAnyAgent)}
        canAcknowledge
        onUpdated={() => reloadData(competenceMonth, selectedAgentId)}
      />

      <Dialog open={isRuleDialogOpen} onOpenChange={setIsRuleDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Regra de Comissão — {ruleForm.agentName}</DialogTitle>
            <DialogDescription>
              Configure base de cálculo, percentuais, gatilho de liberação e formato de repasse deste consultor.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="divide-y divide-border/60 border-y border-border/60">
              <div className="py-2 flex items-center justify-between gap-3">
                <Label htmlFor="agent-comm-master" className="text-xs font-semibold">
                  Comissão Ativa para {ruleForm.agentName}
                </Label>
                <Switch
                  id="agent-comm-master"
                  checked={ruleForm.isCommissionEnabled}
                  onCheckedChange={(checked) =>
                    setRuleForm((prev) => ({ ...prev, isCommissionEnabled: checked }))
                  }
                />
              </div>
              <div className="py-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="agent-base-on" className="text-2xs text-muted-foreground">
                    Base
                  </Label>
                  <Switch
                    id="agent-base-on"
                    disabled={!ruleForm.isCommissionEnabled}
                    checked={ruleForm.isCommissionEnabled && ruleForm.baseCommissionEnabled}
                    onCheckedChange={(checked) =>
                      setRuleForm((prev) => ({ ...prev, baseCommissionEnabled: checked }))
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="agent-over-on" className="text-2xs text-muted-foreground">
                    Over
                  </Label>
                  <Switch
                    id="agent-over-on"
                    disabled={!ruleForm.isCommissionEnabled}
                    checked={ruleForm.isCommissionEnabled && ruleForm.overCommissionEnabled}
                    onCheckedChange={(checked) =>
                      setRuleForm((prev) => ({ ...prev, overCommissionEnabled: checked }))
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="agent-tiers-on" className="text-2xs text-muted-foreground">
                    Faixas
                  </Label>
                  <Switch
                    id="agent-tiers-on"
                    disabled={!ruleForm.isCommissionEnabled}
                    checked={ruleForm.isCommissionEnabled && ruleForm.tiersEnabled}
                    onCheckedChange={(checked) =>
                      setRuleForm((prev) => ({ ...prev, tiersEnabled: checked }))
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="agent-goals-on" className="text-2xs text-muted-foreground">
                    Metas
                  </Label>
                  <Switch
                    id="agent-goals-on"
                    checked={ruleForm.includeInTeamGoals}
                    onCheckedChange={(checked) =>
                      setRuleForm((prev) => ({ ...prev, includeInTeamGoals: checked }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Base de Cálculo da Comissão</Label>
                <select
                  value={ruleForm.commissionCalculationBasis}
                  onChange={(e) =>
                    setRuleForm((prev) => ({
                      ...prev,
                      commissionCalculationBasis: e.target.value as any,
                    }))
                  }
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="agency_commission_share">% sobre Receita da Agência</option>
                  <option value="net_sale_plus_over">% sobre Base Vendida + % sobre Over</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Gatilho de Liberação</Label>
                <select
                  value={ruleForm.releaseTrigger}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, releaseTrigger: e.target.value as any }))
                  }
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="no_recebimento_operadora">No Recebimento da Operadora</option>
                  <option value="na_emissao">Na Emissão / Confirmação</option>
                  <option value="na_liquidacao_cliente">Na Liquidação pelo Cliente</option>
                  <option value="pos_embarque">Pós-Embarque</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">% Comissão Base</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={ruleForm.baseCommissionPct}
                  onChange={(e) =>
                    setRuleForm((prev) => ({
                      ...prev,
                      baseCommissionPct: Number(e.target.value || 0),
                    }))
                  }
                  className="h-11 text-xs font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">% sobre Over Líquido</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={ruleForm.defaultOverCommissionPct}
                  onChange={(e) =>
                    setRuleForm((prev) => ({
                      ...prev,
                      defaultOverCommissionPct: Number(e.target.value || 0),
                    }))
                  }
                  className="h-11 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Base de Apuração de Meta</Label>
                <select
                  value={ruleForm.goalEvaluationBasis}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, goalEvaluationBasis: e.target.value as any }))
                  }
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="gross_sale">Faturamento Bruto Vendido</option>
                  <option value="net_sale">Base Comissionável (Sem Taxas)</option>
                  <option value="agency_revenue">Receita da Agência</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Chave PIX para Premiação</Label>
                <Input
                  value={ruleForm.pixKey}
                  onChange={(e) => setRuleForm((prev) => ({ ...prev, pixKey: e.target.value }))}
                  placeholder="CPF, E-mail ou Aleatória"
                  className="h-11 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Modalidade de Repasse</Label>
                <select
                  value={ruleForm.payoutMode}
                  onChange={(e) =>
                    setRuleForm((prev) => ({ ...prev, payoutMode: e.target.value as any }))
                  }
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="off_payroll_award">Premiação Variável (Fora da Folha)</option>
                  <option value="pj_repasse">Repasse PJ / Autônomo</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ruleForm.hideAgencyNetFromSeller}
                    onChange={(e) =>
                      setRuleForm((prev) => ({ ...prev, hideAgencyNetFromSeller: e.target.checked }))
                    }
                    className="size-4 rounded border-input"
                  />
                  Ocultar margem líquida da agência para o vendedor
                </label>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">Faixas Progressivas (Tiers)</Label>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-h-11 text-xs"
                  onClick={() =>
                    setRuleForm((prev) => ({
                      ...prev,
                      tiers: [
                        ...prev.tiers,
                        {
                          tierName: `Faixa ${prev.tiers.length + 1}`,
                          minMonthlyRevenueCents: 0,
                          maxMonthlyRevenueCents: null,
                          commissionPct: prev.baseCommissionPct,
                          overCommissionPct: prev.defaultOverCommissionPct,
                        },
                      ],
                    }))
                  }
                >
                  Adicionar Faixa
                </Button>
              </div>
              {ruleForm.tiers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma faixa progressiva; será aplicado o percentual fixo acima.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {ruleForm.tiers.map((tier, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded-md border border-border bg-muted/20">
                      <div className="sm:col-span-1 flex items-center justify-center">
                        <Switch
                          aria-label={`Ativar faixa ${tier.tierName}`}
                          checked={tier.isActive !== false}
                          onCheckedChange={(checked) => {
                            const next = [...ruleForm.tiers];
                            next[idx] = { ...tier, isActive: checked };
                            setRuleForm((prev) => ({ ...prev, tiers: next }));
                          }}
                        />
                      </div>
                      <Input
                        value={tier.tierName}
                        onChange={(e) => {
                          const next = [...ruleForm.tiers];
                          next[idx] = { ...tier, tierName: e.target.value };
                          setRuleForm((prev) => ({ ...prev, tiers: next }));
                        }}
                        placeholder="Nome"
                        className="sm:col-span-3 h-11 text-xs"
                      />
                      <CurrencyField
                        entryMode="free"
                        value={tier.minMonthlyRevenueCents || 0}
                        onChange={(val) => {
                          const next = [...ruleForm.tiers];
                          next[idx] = {
                            ...tier,
                            minMonthlyRevenueCents: Math.max(0, val ?? 0),
                          };
                          setRuleForm((prev) => ({ ...prev, tiers: next }));
                        }}
                        placeholder="Mín R$"
                        className="sm:col-span-3 h-11 text-xs font-mono"
                      />
                      <Input
                        type="number"
                        step="0.5"
                        value={tier.commissionPct}
                        onChange={(e) => {
                          const next = [...ruleForm.tiers];
                          next[idx] = { ...tier, commissionPct: Number(e.target.value || 0) };
                          setRuleForm((prev) => ({ ...prev, tiers: next }));
                        }}
                        placeholder="Base %"
                        className="sm:col-span-2 h-11 text-xs font-mono"
                      />
                      <Input
                        type="number"
                        step="0.5"
                        value={tier.overCommissionPct}
                        onChange={(e) => {
                          const next = [...ruleForm.tiers];
                          next[idx] = { ...tier, overCommissionPct: Number(e.target.value || 0) };
                          setRuleForm((prev) => ({ ...prev, tiers: next }));
                        }}
                        placeholder="Over %"
                        className="sm:col-span-2 h-11 text-xs font-mono"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        className="sm:col-span-1 h-11 min-h-11 px-2 text-destructive"
                        onClick={() =>
                          setRuleForm((prev) => ({
                            ...prev,
                            tiers: prev.tiers.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11"
              onClick={() => setIsRuleDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isSavingRule}
              className="h-11 min-h-11"
              onClick={handleSaveAgentRule}
            >
              {isSavingRule ? "Salvando..." : "Salvar e Recalcular Mês"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
