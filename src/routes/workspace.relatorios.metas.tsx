import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CurrencyField } from "@/components/ui/currency-field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CommercialPoliciesPanel } from "@/components/commercial/commercial-governance-drawer";
import { formatMoney } from "@/lib/money";
import { playCashRegisterSound } from "@/lib/audio-chimes";
import { Target, TrendingUp, Calendar, DollarSign, ShoppingCart, Receipt, FileSpreadsheet, Settings2, CheckCircle2, AlertCircle, Clock, Star, ArrowUpRight, SlidersHorizontal, ShieldCheck, Users, BarChart3, Plus, Trash2, RefreshCw } from "lucide-react";
import { getRevenueGoalsAndForecast, saveRevenueGoals, generateGoalsAiInsightsFn, type RevenueGoalsAndForecastDTO } from "@/services/revenue-goals.functions";
import {
  toggleCommercialChannelFn,
  upsertCommercialChannelFn,
} from "@/services/commercial-policies.functions";
import { toggleSellerCommissionEnabled } from "@/services/commission.functions";
import {
  DEFAULT_STORE_COMMERCIAL_POLICY,
  normalizeChannelKey,
  type DataSourceMode,
  type StoreCommercialChannel,
  type SyncProvider,
} from "@/lib/commercial/commercial-policies";

export const Route = createFileRoute("/workspace/relatorios/metas")({
  head: () => ({ meta: [{ title: "Metas de Vendas | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const data = await getRevenueGoalsAndForecast();
      return data;
    } catch (err) {
      console.error("[loader:workspace.relatorios.metas] Loader error:", err);
      return null;
    }
  },
  component: RevenueGoalsPage,
});

function RevenueGoalsPage() {
  const router = useRouter();
  const rawData = Route.useLoaderData();
  const [loadedData, setLoadedData] = useState<RevenueGoalsAndForecastDTO | null>(rawData || null);

  const data: RevenueGoalsAndForecastDTO = loadedData || rawData || {
    niche_id: "default",
    is_tourism: false,
    can_edit_goals: false,
    is_personal_scope: true,
    competence_month: `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`,
    month_label: "Mês Atual",
    days_in_month: 30,
    elapsed_days: 1,
    remaining_days: 29,
    monthly_goal_cents: 0,
    agency_revenue_goal_cents: 0,
    realized_cents: 0,
    realized_agency_revenue_cents: 0,
    realized_net_profit_cents: 0,
    percent_achieved: 0,
    projected_closing_cents: 0,
    projected_percent: 0,
    daily_run_rate_cents: 0,
    required_daily_run_rate_cents: 0,
    orders_count: 0,
    orders_goal: 0,
    average_ticket_cents: 0,
    average_ticket_goal_cents: 0,
    status: "on_track",
    policy: DEFAULT_STORE_COMMERCIAL_POLICY,
    channels: [],
    all_channels: [],
    archived_channels: [],
    agents_breakdown: [],
    statistical: {
      daysInMonth: 30,
      elapsedDays: 1,
      remainingDays: 29,
      elapsedBusinessWeightRatio: 0.04,
      realizedGrossCents: 0,
      realizedAgencyRevenueCents: 0,
      realizedNetProfitCents: 0,
      realizedSalesCount: 0,
      averageTicketCents: 0,
      takeRatePct: 0,
      seasonalityFactor: 1,
      simpleLinearGrossCents: 0,
      ewmaDailyVelocityGrossCents: 0,
      ewmaDailyVelocityRevenueCents: 0,
      p10GrossCents: 0,
      p50GrossCents: 0,
      p90GrossCents: 0,
      p10AgencyRevenueCents: 0,
      p50AgencyRevenueCents: 0,
      p90AgencyRevenueCents: 0,
      goalHitProbabilityPct: 0,
      revenueGoalHitProbabilityPct: 0,
      requiredDailyGrossCents: 0,
      requiredBusinessDailyGrossCents: 0,
      requiredDailyRevenueCents: 0,
      momGrowthGrossPct: 0,
      momGrowthRevenuePct: 0,
      pipeline: {
        totalOpenGrossCents: 0,
        weightedExpectedGrossCents: 0,
        weightedExpectedAgencyRevenueCents: 0,
        inMonthClosureFactor: 0,
        topHighImpactDeals: [],
      },
      confidenceScore: 0,
      modelMethodLabel: "Baseada no ritmo recente, histórico da época e propostas em aberto",
    },
  };

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"global" | "canais" | "equipe" | "politicas">("canais");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiInsights, setAiInsights] = useState<Awaited<ReturnType<typeof generateGoalsAiInsightsFn>> | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [competenceMonth, setCompetenceMonth] = useState<string>(data.competence_month);
  const [isSwitchingMonth, setIsSwitchingMonth] = useState(false);
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");
  const [search, setSearch] = useState("");

  const handleMonthChange = async (nextMonth: string) => {
    setCompetenceMonth(nextMonth);
    const [yStr, mStr] = nextMonth.split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    if (!year || !month) return;
    setIsSwitchingMonth(true);
    try {
      const next = await getRevenueGoalsAndForecast({ data: { year, month } });
      setLoadedData(next);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar competência.");
    } finally {
      setIsSwitchingMonth(false);
    }
  };

  const handleAnalyzeWithAi = async () => {
    setIsLoadingAi(true);
    const [yStr, mStr] = competenceMonth.split("-");
    const year = parseInt(yStr, 10) || undefined;
    const month = parseInt(mStr, 10) || undefined;
    try {
      const res = await generateGoalsAiInsightsFn({ data: { year, month } });
      setAiInsights(res);
      setActiveView("dashboard");
      toast.success("Previsão e recomendações atualizadas.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar análise de IA.");
    } finally {
      setIsLoadingAi(false);
    }
  };

  // Estados locais para edição de metas
  const [editMonthlyGoalCents, setEditMonthlyGoalCents] = useState<number>(data.monthly_goal_cents);
  const [editAgencyRevenueGoalCents, setEditAgencyRevenueGoalCents] = useState<number>(
    data.agency_revenue_goal_cents,
  );
  const [editOrdersGoal, setEditOrdersGoal] = useState<number>(data.orders_goal);
  const [editAvgTicketGoalCents, setEditAvgTicketGoalCents] = useState<number>(data.average_ticket_goal_cents);
  const [editChannelGoals, setEditChannelGoals] = useState<Record<string, number>>(
    data.channels.reduce((acc, ch) => ({ ...acc, [ch.channel]: ch.target_cents }), {})
  );
  const [editChannelBenchmarks, setEditChannelBenchmarks] = useState<
    Record<
      string,
      {
        leadsGoal: number;
        adSpendBudgetCents: number;
        benchmarkConversionPct: number;
        manualRealizedCents: number | null;
        manualOrdersCount: number | null;
        manualLeadsCount: number | null;
        manualAdSpendCents: number | null;
      }
    >
  >(
    data.channels.reduce(
      (acc, ch) => ({
        ...acc,
        [ch.channel]: {
          leadsGoal: ch.leads_goal || 0,
          adSpendBudgetCents: ch.ad_spend_budget_cents || 0,
          benchmarkConversionPct: ch.benchmark_conversion_pct || 0,
          manualRealizedCents: ch.manual_realized_cents ?? null,
          manualOrdersCount: ch.manual_orders_count ?? null,
          manualLeadsCount: ch.manual_leads_count ?? null,
          manualAdSpendCents: ch.manual_ad_spend_cents ?? null,
        },
      }),
      {},
    ),
  );
  const [editChannelsCatalog, setEditChannelsCatalog] = useState<StoreCommercialChannel[]>(
    data.all_channels || [],
  );
  const [editAgentGoals, setEditAgentGoals] = useState<Record<string, number>>(
    data.agents_breakdown.reduce(
      (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.gross_goal_cents } : acc),
      {},
    ),
  );
  const [editAgentRevenueGoals, setEditAgentRevenueGoals] = useState<Record<string, number>>(
    data.agents_breakdown.reduce(
      (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.agency_revenue_goal_cents || 0 } : acc),
      {},
    ),
  );
  const [editAgentActive, setEditAgentActive] = useState<Record<string, boolean>>(
    data.agents_breakdown.reduce(
      (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.is_active_in_goals !== false } : acc),
      {},
    ),
  );
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelMode, setNewChannelMode] = useState<DataSourceMode>("manual");

  const reloadCurrentMonth = async () => {
    const [yStr, mStr] = competenceMonth.split("-");
    const refreshed = await getRevenueGoalsAndForecast({
      data: { year: parseInt(yStr, 10) || undefined, month: parseInt(mStr, 10) || undefined },
    }).catch(() => null);
    if (refreshed) {
      setLoadedData(refreshed);
      setEditChannelsCatalog(refreshed.all_channels || []);
    }
    return refreshed;
  };

  const handleOpenSettings = (tab?: "global" | "canais" | "equipe" | "politicas") => {
    if (tab) setSettingsTab(tab);
    setEditMonthlyGoalCents(data.monthly_goal_cents);
    setEditAgencyRevenueGoalCents(data.agency_revenue_goal_cents);
    setEditOrdersGoal(data.orders_goal);
    setEditAvgTicketGoalCents(data.average_ticket_goal_cents);
    setEditChannelGoals(
      data.channels.reduce((acc, ch) => ({ ...acc, [ch.channel]: ch.target_cents }), {})
    );
    setEditChannelBenchmarks(
      data.channels.reduce(
        (acc, ch) => ({
          ...acc,
          [ch.channel]: {
            leadsGoal: ch.leads_goal || 0,
            adSpendBudgetCents: ch.ad_spend_budget_cents || 0,
            benchmarkConversionPct: ch.benchmark_conversion_pct || 0,
            manualRealizedCents: ch.manual_realized_cents ?? null,
            manualOrdersCount: ch.manual_orders_count ?? null,
            manualLeadsCount: ch.manual_leads_count ?? null,
            manualAdSpendCents: ch.manual_ad_spend_cents ?? null,
          },
        }),
        {},
      ),
    );
    setEditChannelsCatalog(
      data.all_channels && data.all_channels.length > 0
        ? data.all_channels
        : data.channels.map((ch, idx) => ({
            channel_key: ch.channel,
            label: ch.channel_label,
            is_active: ch.is_active !== false,
            is_archived: false,
            include_in_global_goal: ch.include_in_global_goal !== false,
            data_source_mode: ch.data_source_mode || "hybrid",
            sync_provider: ch.sync_provider || "none",
            is_sync_enabled: ch.is_sync_enabled !== false,
            track_revenue: ch.track_revenue !== false,
            track_orders: ch.track_orders !== false,
            track_leads: Boolean(ch.track_leads),
            track_conversion: Boolean(ch.track_conversion),
            track_ad_spend: Boolean(ch.track_ad_spend),
            display_order: idx,
          })),
    );
    setEditAgentGoals(
      data.agents_breakdown.reduce(
        (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.gross_goal_cents } : acc),
        {},
      ),
    );
    setEditAgentRevenueGoals(
      data.agents_breakdown.reduce(
        (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.agency_revenue_goal_cents || 0 } : acc),
        {},
      ),
    );
    setEditAgentActive(
      data.agents_breakdown.reduce(
        (acc, ag) => (ag.profile_id ? { ...acc, [ag.profile_id]: ag.is_active_in_goals !== false } : acc),
        {},
      ),
    );
    setNewChannelName("");
    setIsSettingsOpen(true);
  };

  const handleAddChannel = async () => {
    const clean = newChannelName.trim();
    if (!clean) return;
    const key = normalizeChannelKey(clean);
    if (!key) return;
    if (editChannelsCatalog.some((c) => c.channel_key === key)) {
      toast.info("Este canal já existe na lista.");
      return;
    }
    const created: StoreCommercialChannel = {
      channel_key: key,
      label: clean,
      is_active: true,
      is_archived: false,
      include_in_global_goal: true,
      data_source_mode: newChannelMode,
      sync_provider: newChannelMode === "manual" ? "none" : "crm_leads",
      is_sync_enabled: newChannelMode !== "manual",
      track_revenue: true,
      track_orders: true,
      track_leads: false,
      track_conversion: false,
      track_ad_spend: false,
      display_order: editChannelsCatalog.length + 1,
    };
    try {
      await upsertCommercialChannelFn({ data: created });
      setEditChannelsCatalog((prev) => [...prev, created]);
      setEditChannelGoals((prev) => ({ ...prev, [key]: prev[key] || 0 }));
      setNewChannelName("");
      toast.success(`Canal "${clean}" incluído.`);
      await reloadCurrentMonth();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao incluir canal.");
    }
  };

  const handleRemoveChannel = async (ch: StoreCommercialChannel) => {
    try {
      await toggleCommercialChannelFn({
        data: { channelKey: ch.channel_key, is_archived: true, is_active: false },
      });
      setEditChannelsCatalog((prev) => prev.filter((c) => c.channel_key !== ch.channel_key));
      toast.success(`Canal "${ch.label}" retirado.`, {
        action: {
          label: "Desfazer",
          onClick: () => {
            void toggleCommercialChannelFn({
              data: { channelKey: ch.channel_key, is_archived: false, is_active: true },
            }).then(() => reloadCurrentMonth());
          },
        },
      });
      await reloadCurrentMonth();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao retirar canal.");
    }
  };

  const handleQuickToggleChannel = async (
    channelKey: string,
    patch: { is_active?: boolean; is_sync_enabled?: boolean },
    label: string,
  ) => {
    try {
      await toggleCommercialChannelFn({
        data: { channelKey, ...patch },
      });
      if (patch.is_active !== undefined) {
        toast.success(
          patch.is_active ? `Canal "${label}" ativado.` : `Canal "${label}" desativado.`,
        );
      } else if (patch.is_sync_enabled !== undefined) {
        toast.success(
          patch.is_sync_enabled
            ? `Sincronização ativada em "${label}".`
            : `Sincronização pausada em "${label}".`,
        );
      }
      await reloadCurrentMonth();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar canal.");
    }
  };

  const handleQuickToggleAgentCommission = async (
    profileId: string,
    enabled: boolean,
    agentName: string,
  ) => {
    try {
      await toggleSellerCommissionEnabled({ data: { sellerId: profileId, enabled } });
      toast.success(
        enabled
          ? `Comissão ativada para ${agentName}.`
          : `Comissão desativada para ${agentName}.`,
      );
      await reloadCurrentMonth();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar comissão do consultor.");
    }
  };

  const handleSaveGoals = async () => {
    if (editMonthlyGoalCents < 0 || editOrdersGoal < 0) {
      toast.error("Valores de meta não podem ser negativos.");
      return;
    }

    setIsSubmitting(true);
    try {
      await Promise.all(
        editChannelsCatalog.map((ch, idx) =>
          upsertCommercialChannelFn({
            data: {
              ...ch,
              label: ch.label.trim() || ch.channel_key,
              display_order: idx,
            },
          }),
        ),
      );

      const channelBenchmarksPayload = Object.fromEntries(
        editChannelsCatalog.map((ch) => {
          const bm = editChannelBenchmarks[ch.channel_key];
          return [
            ch.channel_key,
            {
              leadsGoal: bm?.leadsGoal || 0,
              adSpendBudgetCents: bm?.adSpendBudgetCents || 0,
              benchmarkConversionPct: bm?.benchmarkConversionPct || 0,
              manualRealizedCents: bm?.manualRealizedCents ?? null,
              manualOrdersCount: bm?.manualOrdersCount ?? null,
              manualLeadsCount: bm?.manualLeadsCount ?? null,
              manualAdSpendCents: bm?.manualAdSpendCents ?? null,
              dataSourceMode: ch.data_source_mode,
              isSyncEnabled: ch.is_sync_enabled,
              isActive: ch.is_active,
            },
          ];
        }),
      );

      const agentGoalsPayload = Object.entries(editAgentGoals)
        .filter(([pid]) => pid)
        .map(([agentProfileId, grossGoalCents]) => ({
          agentProfileId,
          grossGoalCents: Math.max(0, Math.round(grossGoalCents || 0)),
          agencyRevenueGoalCents: Math.max(0, Math.round(editAgentRevenueGoals[agentProfileId] || 0)),
          isActiveInGoals: editAgentActive[agentProfileId] !== false,
        }));

      await saveRevenueGoals({
        data: {
          competenceMonth,
          monthlyGoalCents: editMonthlyGoalCents,
          agencyRevenueGoalCents: editAgencyRevenueGoalCents,
          ordersGoal: editOrdersGoal,
          averageTicketGoalCents: editAvgTicketGoalCents,
          channelGoals: editChannelGoals,
          channelBenchmarks: channelBenchmarksPayload,
          agentGoals: agentGoalsPayload,
        },
      });

      await reloadCurrentMonth();

      playCashRegisterSound();
      toast.success("Metas, canais e sincronizações atualizados!");
      setIsSettingsOpen(false);
      router.invalidate();
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao salvar metas.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Indicador Comercial",
      "Realizado no Mês",
      "Meta Alvo",
      "% Atingimento",
      "Previsão de Fechamento",
    ];

    const rows = [
      [
        "Faturamento Global (R$)",
        (data.realized_cents / 100).toFixed(2),
        (data.monthly_goal_cents / 100).toFixed(2),
        `${data.percent_achieved}%`,
        (data.projected_closing_cents / 100).toFixed(2),
      ].join(";"),
      [
        "Volume de Pedidos",
        data.orders_count,
        data.orders_goal,
        `${data.orders_goal > 0 ? Math.round((data.orders_count / data.orders_goal) * 100) : 0}%`,
        `${Math.round((data.orders_count / data.elapsed_days) * data.days_in_month)} pedidos`,
      ].join(";"),
      [
        "Ticket Médio (R$)",
        (data.average_ticket_cents / 100).toFixed(2),
        (data.average_ticket_goal_cents / 100).toFixed(2),
        `${data.average_ticket_goal_cents > 0 ? Math.round((data.average_ticket_cents / data.average_ticket_goal_cents) * 100) : 0}%`,
        "-",
      ].join(";"),
      [
        "Ritmo Diário Médio (R$)",
        (data.daily_run_rate_cents / 100).toFixed(2),
        (data.required_daily_run_rate_cents / 100).toFixed(2),
        "-",
        "-",
      ].join(";"),
    ];

    // Canais
    if (data.channels.length > 0) {
      rows.push(["", "", "", "", ""].join(";"));
      rows.push(["CANAIS DE VENDA", "Realizado (R$)", "Meta Canal (R$)", "% Atingido", "Pedidos"].join(";"));
      data.channels.forEach((ch) => {
        rows.push([
          `"${ch.channel_label}"`,
          (ch.realized_cents / 100).toFixed(2),
          (ch.target_cents / 100).toFixed(2),
          `${ch.percent_achieved}%`,
          ch.order_count,
        ].join(";"));
      });
    }

    const csvContent = [headers.join(";"), ...rows].join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `metas_vendas_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    playCashRegisterSound();
    toast.success("Relatório de metas exportado com sucesso!");
  };

  const getStatusBadge = () => {
    switch (data.status) {
      case "achieved":
        return (
          <Badge className="bg-primary text-primary-foreground font-bold text-xs gap-2 px-3 py-1">
            <CheckCircle2 className="size-3.5" />
            Meta Mensal Atingida!
          </Badge>
        );
      case "ahead":
        return (
          <Badge className="bg-primary text-primary-foreground font-bold text-xs gap-2 px-3 py-1">
            <Star className="size-3.5" />
            Ritmo Acelerado (+{data.projected_percent - 100}% acima da meta)
          </Badge>
        );
      case "behind":
        return (
          <Badge variant="destructive" className="font-bold text-xs gap-2 px-3 py-1">
            <AlertCircle className="size-3.5" />
            Abaixo do Ritmo Planejado
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="font-bold text-xs gap-2 px-3 py-1">
            <Clock className="size-3.5" />
            No Ritmo Previsto ({data.projected_percent}% projetado)
          </Badge>
        );
    }
  };

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Metas de Vendas"
        tabs={[
          { id: "operacao", label: "Canais & Equipe", count: data.channels.length },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeView}
        onTabChange={(tabId) => setActiveView(tabId as "operacao" | "dashboard")}
        searchPlaceholder="Buscar canal ou consultor..."
        searchValue={activeView === "operacao" ? search : undefined}
        onSearchChange={activeView === "operacao" ? setSearch : undefined}
        filterSlot={
          <div className="flex items-center gap-2">
            <Input
              type="month"
              aria-label="Competência mensal"
              value={competenceMonth}
              disabled={isSwitchingMonth}
              onChange={(e) => void handleMonthChange(e.target.value)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-40 rounded-lg font-mono text-xs"
            />
            {data.is_personal_scope && (
              <Badge variant="outline" className="h-11 sm:h-9 px-3 gap-2 text-xs">
                <ShieldCheck className="size-3.5 text-primary" />
                Somente Leitura
              </Badge>
            )}
          </div>
        }
        secondaryActions={[
          {
            label: isLoadingAi ? "Calculando IA..." : "Analisar com IA",
            icon: SlidersHorizontal,
            onClick: handleAnalyzeWithAi,
            disabled: isLoadingAi,
            loading: isLoadingAi,
          },
          {
            label: "Exportar CSV",
            icon: FileSpreadsheet,
            onClick: handleExportCsv,
          },
        ]}
        primaryAction={
          data.can_edit_goals
            ? {
                label: "Configurar Metas",
                icon: Settings2,
                onClick: () => handleOpenSettings("canais"),
              }
            : undefined
        }
      />

      {!data.policy.goals_enabled && (
        <div className="p-4 rounded-lg border border-warning/40 bg-warning/10 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-foreground">
            <strong>Metas comerciais desativadas</strong> nas políticas desta loja.
          </div>
          {data.can_edit_goals && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleOpenSettings("politicas")}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs focus-visible:ring-2"
            >
              Reativar Metas
            </Button>
          )}
        </div>
      )}

      {activeView === "dashboard" ? (
        <div className="space-y-6">

      {/* ── CARD HERO: PROGRESSO GLOBAL & FORECAST ── */}
      <div className="p-6 rounded-lg bg-card border border-border/70 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/50 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-muted-foreground" />
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {data.month_label}
              </span>
            </div>
            <h2 className="text-xl font-bold text-foreground">
              Progresso do Faturamento Mensal
            </h2>
          </div>
          <div>{getStatusBadge()}</div>
        </div>

        {/* Barra de Progresso Principal */}
        <div className="space-y-2">
          <div className="flex justify-between items-end">
            <div>
              <span className="text-xs text-muted-foreground font-medium">Realizado até hoje:</span>
              <div className="text-2xl sm:text-3xl font-mono font-bold text-foreground">
                {formatMoney(data.realized_cents)}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-muted-foreground font-medium">Meta do Mês:</span>
              <div className="text-xl sm:text-2xl font-mono font-bold text-muted-foreground">
                {formatMoney(data.monthly_goal_cents)}
              </div>
            </div>
          </div>

          <div className="h-4 w-full bg-muted/60 rounded-full overflow-hidden p-1 border border-border/60">
            <div
              className={`h-full rounded-full transition-colors duration-200 ${
                data.percent_achieved >= 100
                  ? "bg-emerald-600"
                  : data.percent_achieved >= 70
                    ? "bg-blue-600"
                    : "bg-warning"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, data.percent_achieved))}%` }}
            />
          </div>

          <div className="flex justify-between items-center text-xs text-muted-foreground font-mono pt-1">
            <span>
              <strong>{data.percent_achieved}%</strong> da meta atingida
            </span>
            <span>
              Dia {data.elapsed_days} de {data.days_in_month} ({data.remaining_days} dias restantes)
            </span>
          </div>
        </div>
      </div>

      {/* ── GRID DE 4 KPIS DE PERFORMANCE E PROJEÇÃO ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <Target className="size-3.5 text-blue-600" />
            Meta Mensal
          </span>
          <div className="text-2xl font-mono font-bold text-foreground">
            {formatMoney(data.monthly_goal_cents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Objetivo global cadastrado
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <DollarSign className="size-3.5 text-emerald-600" />
            Realizado Atual
          </span>
          <div className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {formatMoney(data.realized_cents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            {data.orders_count} {data.is_tourism ? "reservas fechadas" : "pedidos faturados"}
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="size-3.5 text-purple-600" />
            Previsão de Fechamento
          </span>
          <div className="text-2xl font-mono font-bold text-purple-600 dark:text-purple-400">
            {formatMoney(data.projected_closing_cents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono flex items-center gap-1">
            <span>Estimado:</span>
            <strong className={data.projected_percent >= 100 ? "text-emerald-600" : "text-warning-strong"}>
              {data.projected_percent}%
            </strong>
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <ArrowUpRight className="size-3.5 text-warning-strong" />
            Meta Diária Necessária
          </span>
          <div className="text-2xl font-mono font-bold text-warning-strong ">
            {formatMoney(data.required_daily_run_rate_cents)}
            <span className="text-xs font-normal text-muted-foreground">/dia</span>
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Ritmo atual: {formatMoney(data.daily_run_rate_cents)}/dia
          </p>
        </div>
      </div>

      {/* ── SEÇÃO SECUNDÁRIA: PEDIDOS E TICKET MÉDIO ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Volume de Pedidos */}
        <div className="p-5 rounded-lg bg-card border border-border/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <ShoppingCart className="size-4 text-blue-600" />
              {data.is_tourism ? "Volume de Reservas" : "Volume de Pedidos"}
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              {data.orders_goal > 0 ? Math.round((data.orders_count / data.orders_goal) * 100) : 0}% da meta
            </Badge>
          </div>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-xs text-muted-foreground">Realizado:</span>
              <div className="text-2xl font-mono font-bold text-foreground">
                {data.orders_count}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  {data.is_tourism ? "reservas" : "pedidos"}
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-muted-foreground">Meta Alvo:</span>
              <div className="text-xl font-mono font-bold text-muted-foreground">
                {data.orders_goal}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  {data.is_tourism ? "reservas" : "pedidos"}
                </span>
              </div>
            </div>
          </div>
          <div className="h-2 w-full bg-muted/60 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-colors duration-200"
              style={{
                width: `${Math.min(100, data.orders_goal > 0 ? (data.orders_count / data.orders_goal) * 100 : 0)}%`,
              }}
            />
          </div>
        </div>

        {/* Ticket Médio */}
        <div className="p-5 rounded-lg bg-card border border-border/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Receipt className="size-4 text-emerald-600" />
              Ticket Médio
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              {data.average_ticket_goal_cents > 0
                ? Math.round((data.average_ticket_cents / data.average_ticket_goal_cents) * 100)
                : 0}% da meta
            </Badge>
          </div>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-xs text-muted-foreground">Média Realizada:</span>
              <div className="text-2xl font-mono font-bold text-foreground">
                {formatMoney(data.average_ticket_cents)}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-muted-foreground">Meta Alvo:</span>
              <div className="text-xl font-mono font-bold text-muted-foreground">
                {formatMoney(data.average_ticket_goal_cents)}
              </div>
            </div>
          </div>
          <div className="h-2 w-full bg-muted/60 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-colors duration-200"
              style={{
                width: `${Math.min(100, data.average_ticket_goal_cents > 0 ? (data.average_ticket_cents / data.average_ticket_goal_cents) * 100 : 0)}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* ── PREVISÃO DE FECHAMENTO DO MÊS ── */}
      <div className="pt-4 border-t border-border/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="size-4 text-primary" />
              Previsão de Fechamento do Mês
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {data.statistical.modelMethodLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Chance de bater a meta: {data.statistical.goalHitProbabilityPct}%
            </Badge>
            <Badge variant="secondary" className="font-mono text-xs">
              Precisão da previsão: {data.statistical.confidenceScore}%
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-lg border border-border/70 bg-muted/20 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Cenário Conservador</span>
            <div className="text-xl font-mono font-bold text-foreground">
              {formatMoney(data.statistical.p10GrossCents)}
            </div>
          </div>
          <div className="p-4 rounded-lg border border-primary/40 bg-primary/5 space-y-1">
            <span className="text-xs text-primary font-semibold">Fechamento Esperado</span>
            <div className="text-xl font-mono font-bold text-primary">
              {formatMoney(data.statistical.p50GrossCents)}
            </div>
          </div>
          <div className="p-4 rounded-lg border border-border/70 bg-muted/20 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Cenário Otimista</span>
            <div className="text-xl font-mono font-bold text-emerald-700 dark:text-emerald-300">
              {formatMoney(data.statistical.p90GrossCents)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Média Diária Recente</span>
            <strong className="font-mono text-sm text-foreground">
              {formatMoney(data.statistical.ewmaDailyVelocityGrossCents)}
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Tendência da Época</span>
            <strong className="font-mono text-sm text-foreground">
              {data.statistical.seasonalityFactor.toFixed(2)}x
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Propostas em Aberto</span>
            <strong className="font-mono text-sm text-foreground">
              {formatMoney(data.statistical.pipeline.weightedExpectedGrossCents)}
            </strong>
          </div>
          {data.is_tourism ? (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
              <span className="text-muted-foreground block">Receita da Agência</span>
              <strong className="font-mono text-sm text-primary">
                {formatMoney(data.realized_agency_revenue_cents)}
              </strong>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
              <span className="text-muted-foreground block">Comparado ao Mês Anterior</span>
              <strong className="font-mono text-sm text-foreground">
                {data.statistical.momGrowthGrossPct >= 0 ? "+" : ""}
                {data.statistical.momGrowthGrossPct.toFixed(1)}%
              </strong>
            </div>
          )}
        </div>

        {aiInsights && (
          <div className="p-4 rounded-xl border border-primary/30 bg-primary/5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-primary flex items-center gap-2">
                <SlidersHorizontal className="size-3.5" />
                Resumo Inteligente
              </span>
              <Badge variant="outline" className="text-2xs">
                Risco: {aiInsights.riskLevel === "low" ? "Baixo" : aiInsights.riskLevel === "high" ? "Alto" : "Moderado"}
              </Badge>
            </div>
            <p className="text-sm font-medium text-foreground">{aiInsights.headline}</p>
            {aiInsights.recommendations?.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
                {aiInsights.recommendations.map((rec: string, i: number) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

        </div>
      ) : (
        <div className="space-y-6">
          {!data.is_personal_scope && data.agents_breakdown.length > 0 && (
            <div className="rounded-lg border border-border/70 bg-card overflow-hidden space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Users className="size-4 text-primary" />
                    Metas & Realizado por Consultor
                  </h3>
                  {!data.policy.goals_team_enabled && (
                    <Badge variant="outline" className="text-2xs">
                      Metas por equipe desativadas nas políticas
                    </Badge>
                  )}
                </div>
                {data.can_edit_goals && !data.policy.goals_team_enabled && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenSettings("politicas")}
                    className="h-11 min-h-11 sm:h-8 sm:min-h-8 text-xs focus-visible:ring-2"
                  >
                    Reativar nas Políticas
                  </Button>
                )}
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border/60 bg-muted/20">
                    <TableHead className="text-xs font-bold">Consultor</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Vendas</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Faturamento Bruto</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Receita Agência</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Meta Individual</TableHead>
                    <TableHead className="text-xs font-bold text-right">% Meta</TableHead>
                    {data.can_edit_goals && (
                      <TableHead className="text-xs font-bold text-right">Comissão</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.agents_breakdown
                    .filter((ag) => !search.trim() || ag.agent_name.toLowerCase().includes(search.toLowerCase()))
                    .map((ag) => (
                <TableRow
                  key={ag.profile_id || ag.agent_name}
                  className={!ag.is_active_in_goals ? "opacity-60" : undefined}
                >
                  <TableCell className="text-xs font-semibold">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{ag.agent_name}</span>
                      {!ag.is_active_in_goals && (
                        <Badge variant="outline" className="text-2xs">
                          Fora da Meta
                        </Badge>
                      )}
                      {!ag.is_commission_enabled && (
                        <Badge variant="outline" className="text-2xs text-muted-foreground">
                          Sem Comissão
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-mono">{ag.sales_count}</TableCell>
                  <TableCell className="text-xs font-mono font-bold">{formatMoney(ag.gross_realized_cents)}</TableCell>
                  <TableCell className="text-xs font-mono">{formatMoney(ag.agency_revenue_cents)}</TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {ag.gross_goal_cents > 0 ? formatMoney(ag.gross_goal_cents) : "Sem meta"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs font-bold">
                    {ag.gross_goal_cents > 0 ? `${ag.percent_achieved}%` : "-"}
                  </TableCell>
                  {data.can_edit_goals && (
                    <TableCell className="text-right">
                      {ag.profile_id ? (
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-2xs text-muted-foreground">
                            {ag.is_commission_enabled ? "Ativa" : "Off"}
                          </span>
                          <Switch
                            aria-label={`Ativar ou desativar comissão de ${ag.agent_name}`}
                            checked={ag.is_commission_enabled}
                            onCheckedChange={(checked) =>
                              void handleQuickToggleAgentCommission(
                                ag.profile_id!,
                                checked,
                                ag.agent_name,
                              )
                            }
                          />
                        </div>
                      ) : (
                        <span className="text-2xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ── METAS SEGMENTADAS POR CANAL DE VENDA ── */}
      {(() => {
        const showLeadsCol = data.channels.some((ch) => ch.track_leads || ch.track_conversion);
        const showMediaCol = data.channels.some((ch) => ch.track_ad_spend);
        const archivedCount = (data.archived_channels || []).length;
        return (
          <div className="rounded-lg border border-border/70 bg-card overflow-hidden space-y-4 p-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/50 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-foreground">
                    Metas por Canal
                  </h3>
                  {!data.policy.goals_channels_enabled && (
                    <Badge variant="outline" className="text-2xs">
                      Segmentação por canais pausada nas políticas
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Todos os canais ativos e desativados ficam visíveis; controle origem (API ou Manual) e metas.
                </p>
              </div>
              {data.can_edit_goals && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenSettings("politicas")}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs gap-1 focus-visible:ring-2"
                  >
                    <RefreshCw className="size-3.5" />
                    Políticas e Sync
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenSettings("canais")}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs gap-1 focus-visible:ring-2"
                  >
                    <Plus className="size-3.5" />
                    Gerenciar Canais{archivedCount > 0 ? ` (${archivedCount} arq.)` : ""}
                  </Button>
                </div>
              )}
            </div>

            <Table>
              <TableHeader>
                <TableRow className="border-border/60 bg-muted/20">
                  <TableHead className="text-xs font-bold">Canal / Origem</TableHead>
                  <TableHead className="text-xs font-bold">Fonte</TableHead>
                  <TableHead className="text-xs font-bold font-mono">{data.is_tourism ? "Vendas" : "Pedidos"}</TableHead>
                  {showLeadsCol && <TableHead className="text-xs font-bold font-mono">Contatos / Conversão</TableHead>}
                  {showMediaCol && <TableHead className="text-xs font-bold font-mono">Mídia / Custo</TableHead>}
                  <TableHead className="text-xs font-bold font-mono">Realizado</TableHead>
                  <TableHead className="text-xs font-bold font-mono">Meta</TableHead>
                  <TableHead className="text-xs font-bold text-right">% Atingido</TableHead>
                  {data.can_edit_goals && <TableHead className="text-xs font-bold text-right">Sync / Ativo</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.channels.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-8 text-center text-xs text-muted-foreground">
                      Nenhum canal ativo. Clique em Gerenciar Canais para incluir ou reativar.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.channels
                    .filter(
                      (ch) =>
                        !search.trim() ||
                        ch.channel_label.toLowerCase().includes(search.toLowerCase()) ||
                        ch.channel.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((ch) => (
                      <TableRow
                        key={ch.channel}
                        className={`border-border/40 hover:bg-muted/30 transition-colors ${!ch.is_active ? "opacity-60" : ""}`}
                      >
                        <TableCell className="text-xs font-bold text-foreground">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{ch.channel_label}</span>
                            {!ch.is_active && (
                              <Badge variant="outline" className="text-2xs font-medium">
                                Desativado
                              </Badge>
                            )}
                          </div>
                          {!ch.include_in_global_goal && (
                            <span className="text-2xs font-normal text-muted-foreground">
                              Fora da meta global
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={ch.effective_sync_active ? "secondary" : "outline"}
                            className="text-2xs font-medium"
                          >
                            {ch.data_source_mode === "manual"
                              ? "Manual"
                              : ch.effective_sync_active
                                ? ch.data_source_mode === "api_auto"
                                  ? "API Auto"
                                  : "Híbrido"
                                : "Sync Pausado"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {ch.order_count}
                        </TableCell>
                        {showLeadsCol && (
                          <TableCell className="text-xs font-mono text-muted-foreground">
                            {ch.track_leads || ch.track_conversion ? (
                              <>
                                {ch.leads_count || 0}
                                {ch.leads_goal ? ` / ${ch.leads_goal}` : ""} ·{" "}
                                {ch.conversion_rate_pct ?? 0}%
                                {ch.benchmark_conversion_pct ? ` (alvo ${ch.benchmark_conversion_pct}%)` : ""}
                              </>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        {showMediaCol && (
                          <TableCell className="text-xs font-mono text-muted-foreground">
                            {ch.track_ad_spend ? (
                              <>
                                {ch.ad_spend_cents || ch.ad_spend_budget_cents
                                  ? `${formatMoney(ch.ad_spend_cents || 0)} / ${formatMoney(ch.ad_spend_budget_cents || 0)}`
                                  : "—"}
                                {ch.cpl_cents ? ` · CPL ${formatMoney(ch.cpl_cents)}` : ""}
                              </>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        <TableCell className="text-xs font-mono font-bold text-foreground">
                          {formatMoney(ch.realized_cents)}
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {ch.target_cents > 0 ? formatMoney(ch.target_cents) : <span className="text-muted-foreground/60">Sem meta</span>}
                        </TableCell>
                        <TableCell className="text-right">
                          {ch.target_cents > 0 ? (
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-20 h-2 bg-muted/60 rounded-full overflow-hidden hidden sm:block">
                                <div
                                  className={`h-full rounded-full ${
                                    ch.percent_achieved >= 100
                                      ? "bg-emerald-600"
                                      : ch.percent_achieved >= 70
                                        ? "bg-blue-600"
                                        : "bg-warning"
                                  }`}
                                  style={{ width: `${Math.min(100, ch.percent_achieved)}%` }}
                                />
                              </div>
                              <Badge
                                variant={ch.percent_achieved >= 100 ? "default" : "outline"}
                                className="font-mono text-xs"
                              >
                                {ch.percent_achieved}%
                              </Badge>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/60 font-mono">-</span>
                          )}
                        </TableCell>
                        {data.can_edit_goals && (
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              {ch.sync_provider !== "none" && ch.data_source_mode !== "manual" && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    void handleQuickToggleChannel(
                                      ch.channel,
                                      { is_sync_enabled: !ch.is_sync_enabled },
                                      ch.channel_label,
                                    )
                                  }
                                  className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-2xs focus-visible:ring-2"
                                  title="Ativar ou pausar sincronização API deste canal"
                                >
                                  {ch.is_sync_enabled ? "Pausar Sync" : "Ativar Sync"}
                                </Button>
                              )}
                              <Switch
                                aria-label={`Ativar ou desativar canal ${ch.channel_label}`}
                                checked={ch.is_active}
                                onCheckedChange={(checked) =>
                                  void handleQuickToggleChannel(
                                    ch.channel,
                                    { is_active: checked },
                                    ch.channel_label,
                                  )
                                }
                              />
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                )}
              </TableBody>
            </Table>
          </div>
        );
      })()}
        </div>
      )}

      {/* ── SHEET LATERAL DE CONFIGURAÇÃO DE METAS & CANAIS (100% EDITÁVEL) ── */}
      {data.can_edit_goals && (
        <Sheet open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <SheetContent size="wide" className="sm:max-w-2xl flex flex-col h-full bg-background border-l border-border/60">
          <SheetHeader>
            <SheetTitle>Configurar Metas e Canais</SheetTitle>
            <SheetDescription>
              Inclua, renomeie, ative ou desative canais, sincronizações de API e metas.
            </SheetDescription>
          </SheetHeader>

          <Tabs
            value={settingsTab}
            onValueChange={(v) => setSettingsTab(v as typeof settingsTab)}
            className="flex-1 flex flex-col min-h-0 pt-4"
          >
            <TabsList className="flex w-full h-11">
              <TabsTrigger value="canais" className="flex-1 h-9 text-xs">
                Canais ({editChannelsCatalog.length})
              </TabsTrigger>
              <TabsTrigger value="global" className="flex-1 h-9 text-xs">
                Meta Global
              </TabsTrigger>
              <TabsTrigger value="equipe" className="flex-1 h-9 text-xs">
                Equipe ({data.agents_breakdown.length})
              </TabsTrigger>
              <TabsTrigger value="politicas" className="flex-1 h-9 text-xs">
                Políticas e Sync
              </TabsTrigger>
            </TabsList>

            <div className="py-4 space-y-5 flex-1 overflow-y-auto pr-1">
              <TabsContent value="global" className="mt-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                      Meta Mensal de Faturamento Bruto
                    </Label>
                    <CurrencyField
                      value={editMonthlyGoalCents}
                      onChange={(val) => setEditMonthlyGoalCents(val ?? 0)}
                      className="font-mono font-bold text-lg h-12 bg-background border-border/80 rounded-lg"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                      Meta de Receita da Agência
                    </Label>
                    <CurrencyField
                      value={editAgencyRevenueGoalCents}
                      onChange={(val) => setEditAgencyRevenueGoalCents(val ?? 0)}
                      className="font-mono font-bold text-lg h-12 bg-background border-border/80 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                      {data.is_tourism ? "Meta de Reservas" : "Meta de Pedidos"}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      value={editOrdersGoal}
                      onChange={(e) => setEditOrdersGoal(parseInt(e.target.value, 10) || 0)}
                      className="font-mono font-bold text-sm h-11 bg-background border-border/80 rounded-lg"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                      Meta de Ticket Médio
                    </Label>
                    <CurrencyField
                      value={editAvgTicketGoalCents}
                      onChange={(val) => setEditAvgTicketGoalCents(val ?? 0)}
                      className="font-mono font-bold text-sm h-11 bg-background border-border/80 rounded-lg"
                    />
                  </div>
                </div>

                {editChannelsCatalog.some((c) => c.is_active && c.include_in_global_goal) && (
                  <div className="pt-3 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Soma atual dos canais ativos na meta global:{" "}
                      <strong className="font-mono text-foreground">
                        {formatMoney(
                          editChannelsCatalog
                            .filter((c) => c.is_active && c.include_in_global_goal)
                            .reduce((acc, c) => acc + (editChannelGoals[c.channel_key] || 0), 0),
                        )}
                      </strong>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs focus-visible:ring-2"
                      onClick={() => {
                        const summed = editChannelsCatalog
                          .filter((c) => c.is_active && c.include_in_global_goal)
                          .reduce((acc, c) => acc + (editChannelGoals[c.channel_key] || 0), 0);
                        setEditMonthlyGoalCents(summed);
                        toast.success("Meta global atualizada com a soma dos canais ativos.");
                      }}
                    >
                      Aplicar Soma dos Canais
                    </Button>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="canais" className="mt-0 space-y-4">
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="Novo canal (ex: Instagram Orgânico, Grupos, Operadoras)"
                    className="h-11 text-xs flex-1"
                  />
                  <select
                    aria-label="Origem do novo canal"
                    value={newChannelMode}
                    onChange={(e) => setNewChannelMode(e.target.value as DataSourceMode)}
                    className="h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="manual">Manual</option>
                    <option value="hybrid">Híbrido (API + Manual)</option>
                    <option value="api_auto">Automático (API)</option>
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 min-h-11 text-xs shrink-0 gap-1 focus-visible:ring-2"
                    onClick={() => void handleAddChannel()}
                  >
                    <Plus className="size-3.5" />
                    Incluir Canal
                  </Button>
                </div>

                <div className="divide-y divide-border/60 border-y border-border/60">
                  {editChannelsCatalog.map((ch, idx) => {
                    const bm = editChannelBenchmarks[ch.channel_key] || {
                      leadsGoal: 0,
                      adSpendBudgetCents: 0,
                      benchmarkConversionPct: 0,
                      manualRealizedCents: null,
                      manualOrdersCount: null,
                      manualLeadsCount: null,
                      manualAdSpendCents: null,
                    };
                    const updateChannel = (patch: Partial<StoreCommercialChannel>) => {
                      setEditChannelsCatalog((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
                      );
                    };
                    return (
                      <div key={ch.channel_key} className="py-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-1 min-w-44">
                            <Switch
                              aria-label={`Ativar canal ${ch.label}`}
                              checked={ch.is_active}
                              onCheckedChange={(checked) => updateChannel({ is_active: checked })}
                            />
                            <Input
                              aria-label={`Nome do canal ${ch.channel_key}`}
                              value={ch.label}
                              onChange={(e) => updateChannel({ label: e.target.value })}
                              className="h-11 text-xs font-semibold flex-1"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-36">
                              <CurrencyField
                                value={editChannelGoals[ch.channel_key] || 0}
                                onChange={(val) =>
                                  setEditChannelGoals((prev) => ({
                                    ...prev,
                                    [ch.channel_key]: val ?? 0,
                                  }))
                                }
                                className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                              />
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => void handleRemoveChannel(ch)}
                              className="size-11 min-h-11 min-w-11 p-0 text-destructive focus-visible:ring-2"
                              aria-label={`Retirar canal ${ch.label}`}
                              title="Retirar canal"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <span className="text-2xs text-muted-foreground block">Modo de Dados</span>
                            <select
                              value={ch.data_source_mode}
                              onChange={(e) => {
                                const nextMode = e.target.value as DataSourceMode;
                                updateChannel({
                                  data_source_mode: nextMode,
                                  is_sync_enabled: nextMode !== "manual",
                                });
                              }}
                              className="w-full h-11 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="hybrid">Híbrido (API + Manual)</option>
                              <option value="manual">Manual</option>
                              <option value="api_auto">Automático (API)</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <span className="text-2xs text-muted-foreground block">Fonte / Integração</span>
                            <select
                              value={ch.sync_provider}
                              onChange={(e) =>
                                updateChannel({ sync_provider: e.target.value as SyncProvider })
                              }
                              className="w-full h-11 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="none">Nenhuma (Manual)</option>
                              <option value="meta_ads">Meta Ads</option>
                              <option value="google_ads">Google Ads</option>
                              <option value="crm_leads">CRM Leads</option>
                              <option value="whatsapp">WhatsApp</option>
                              <option value="operator_sync">Operadoras</option>
                              <option value="orders">Pedidos da Loja</option>
                              <option value="marketplace">Marketplace</option>
                            </select>
                          </div>
                          <div className="flex items-end justify-between gap-2 pb-2 px-1">
                            <Label className="text-xs font-medium">Sync API</Label>
                            <Switch
                              aria-label={`Sincronização API do canal ${ch.label}`}
                              disabled={ch.data_source_mode === "manual" || ch.sync_provider === "none"}
                              checked={ch.is_sync_enabled && ch.data_source_mode !== "manual"}
                              onCheckedChange={(checked) =>
                                updateChannel({ is_sync_enabled: checked })
                              }
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={ch.include_in_global_goal ? "secondary" : "outline"}
                            onClick={() =>
                              updateChannel({ include_in_global_goal: !ch.include_in_global_goal })
                            }
                            className="h-11 sm:h-8 text-2xs focus-visible:ring-2"
                          >
                            {ch.include_in_global_goal ? "Soma na Meta Global" : "Fora da Meta Global"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={ch.track_leads ? "secondary" : "outline"}
                            onClick={() => updateChannel({ track_leads: !ch.track_leads })}
                            className="h-11 sm:h-8 text-2xs focus-visible:ring-2"
                          >
                            Leads: {ch.track_leads ? "Ativo" : "Oculto"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={ch.track_conversion ? "secondary" : "outline"}
                            onClick={() => updateChannel({ track_conversion: !ch.track_conversion })}
                            className="h-11 sm:h-8 text-2xs focus-visible:ring-2"
                          >
                            Conversão: {ch.track_conversion ? "Ativa" : "Oculta"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={ch.track_ad_spend ? "secondary" : "outline"}
                            onClick={() => updateChannel({ track_ad_spend: !ch.track_ad_spend })}
                            className="h-11 sm:h-8 text-2xs focus-visible:ring-2"
                          >
                            Verba Mídia: {ch.track_ad_spend ? "Ativa" : "Oculta"}
                          </Button>
                        </div>

                        {(ch.track_leads || ch.track_conversion || ch.track_ad_spend) && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {ch.track_leads && (
                              <div>
                                <span className="text-2xs text-muted-foreground block mb-1">Meta Leads</span>
                                <Input
                                  type="number"
                                  min={0}
                                  value={bm.leadsGoal}
                                  onChange={(e) =>
                                    setEditChannelBenchmarks((prev) => ({
                                      ...prev,
                                      [ch.channel_key]: {
                                        ...bm,
                                        leadsGoal: parseInt(e.target.value, 10) || 0,
                                      },
                                    }))
                                  }
                                  className="h-11 text-xs font-mono"
                                />
                              </div>
                            )}
                            {ch.track_conversion && (
                              <div>
                                <span className="text-2xs text-muted-foreground block mb-1">Conv. Alvo (%)</span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.5"
                                  value={bm.benchmarkConversionPct}
                                  onChange={(e) =>
                                    setEditChannelBenchmarks((prev) => ({
                                      ...prev,
                                      [ch.channel_key]: {
                                        ...bm,
                                        benchmarkConversionPct: Number(e.target.value || 0),
                                      },
                                    }))
                                  }
                                  className="h-11 text-xs font-mono"
                                />
                              </div>
                            )}
                            {ch.track_ad_spend && (
                              <div>
                                <span className="text-2xs text-muted-foreground block mb-1">Verba Mídia</span>
                                <CurrencyField
                                  value={bm.adSpendBudgetCents}
                                  onChange={(val) =>
                                    setEditChannelBenchmarks((prev) => ({
                                      ...prev,
                                      [ch.channel_key]: {
                                        ...bm,
                                        adSpendBudgetCents: val ?? 0,
                                      },
                                    }))
                                  }
                                  className="h-11 text-xs font-mono text-right"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 ${ch.data_source_mode === "api_auto" ? "opacity-60" : ""}`}>
                          <div>
                            <span className="text-2xs text-muted-foreground block mb-1">
                              Realizado Manual {ch.data_source_mode === "api_auto" ? "(mude para Manual ou Híbrido)" : "(opcional — sobrescreve API)"}
                            </span>
                            <CurrencyField
                              allowZero={false}
                              disabled={ch.data_source_mode === "api_auto"}
                              placeholder="Automático"
                              value={bm.manualRealizedCents ?? undefined}
                              onChange={(val) =>
                                setEditChannelBenchmarks((prev) => ({
                                  ...prev,
                                  [ch.channel_key]: {
                                    ...bm,
                                    manualRealizedCents: val ?? null,
                                  },
                                }))
                              }
                              className="h-11 text-xs font-mono text-right"
                            />
                          </div>
                          <div>
                            <span className="text-2xs text-muted-foreground block mb-1">
                              {data.is_tourism ? "Vendas Manual (opcional)" : "Pedidos Manual (opcional)"}
                            </span>
                            <Input
                              type="number"
                              min={0}
                              disabled={ch.data_source_mode === "api_auto"}
                              placeholder="Automático"
                              value={bm.manualOrdersCount ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                setEditChannelBenchmarks((prev) => ({
                                  ...prev,
                                  [ch.channel_key]: {
                                    ...bm,
                                    manualOrdersCount: raw === "" ? null : Math.max(0, parseInt(raw, 10) || 0),
                                  },
                                }));
                              }}
                              className="h-11 text-xs font-mono text-right"
                            />
                          </div>
                          <div className={!ch.track_leads ? "opacity-60" : ""}>
                            <span className="text-2xs text-muted-foreground block mb-1">
                              Leads Manual (opcional)
                            </span>
                            <Input
                              type="number"
                              min={0}
                              disabled={ch.data_source_mode === "api_auto" || !ch.track_leads}
                              placeholder="Automático"
                              value={bm.manualLeadsCount ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                setEditChannelBenchmarks((prev) => ({
                                  ...prev,
                                  [ch.channel_key]: {
                                    ...bm,
                                    manualLeadsCount: raw === "" ? null : Math.max(0, parseInt(raw, 10) || 0),
                                  },
                                }));
                              }}
                              className="h-11 text-xs font-mono text-right"
                            />
                          </div>
                          <div className={!ch.track_ad_spend ? "opacity-60" : ""}>
                            <span className="text-2xs text-muted-foreground block mb-1">
                              Gasto Mídia Manual (opcional)
                            </span>
                            <CurrencyField
                              allowZero={false}
                              disabled={ch.data_source_mode === "api_auto" || !ch.track_ad_spend}
                              placeholder="Automático"
                              value={bm.manualAdSpendCents ?? undefined}
                              onChange={(val) =>
                                setEditChannelBenchmarks((prev) => ({
                                  ...prev,
                                  [ch.channel_key]: {
                                    ...bm,
                                    manualAdSpendCents: val ?? null,
                                  },
                                }))
                              }
                              className="h-11 text-xs font-mono text-right"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(data.archived_channels || []).length > 0 && (
                  <div className="pt-3 space-y-2">
                    <span className="text-xs font-semibold text-muted-foreground block">
                      Canais Retirados / Arquivados ({(data.archived_channels || []).length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {(data.archived_channels || []).map((arch) => (
                        <Button
                          key={arch.channel_key}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void toggleCommercialChannelFn({
                              data: {
                                channelKey: arch.channel_key,
                                is_archived: false,
                                is_active: true,
                              },
                            }).then(async () => {
                              toast.success(`Canal "${arch.label}" restaurado.`);
                              await reloadCurrentMonth();
                            })
                          }
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs gap-1 focus-visible:ring-2"
                        >
                          <Plus className="size-3.5" />
                          Restaurar {arch.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="equipe" className="mt-0 space-y-3">
                {data.agents_breakdown.filter((ag) => Boolean(ag.profile_id)).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    Nenhum consultor vinculado à equipe nesta competência.
                  </p>
                ) : (
                  <div className="divide-y divide-border/60 border-y border-border/60">
                    {data.agents_breakdown
                      .filter((ag) => Boolean(ag.profile_id))
                      .map((ag) => {
                        const pid = ag.profile_id!;
                        const isActive = editAgentActive[pid] !== false;
                        return (
                          <div key={pid} className="py-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {ag.agent_name}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-2xs text-muted-foreground">
                                  {isActive ? "Ativo na Meta" : "Fora da Meta"}
                                </span>
                                <Switch
                                  aria-label={`Ativar meta para ${ag.agent_name}`}
                                  checked={isActive}
                                  onCheckedChange={(checked) =>
                                    setEditAgentActive((prev) => ({ ...prev, [pid]: checked }))
                                  }
                                />
                              </div>
                            </div>
                            <div className={`grid grid-cols-2 gap-2 ${!isActive ? "opacity-60" : ""}`}>
                              <div>
                                <span className="text-2xs text-muted-foreground block mb-1">Meta Bruta</span>
                                <CurrencyField
                                  disabled={!isActive}
                                  value={editAgentGoals[pid] || 0}
                                  onChange={(val) =>
                                    setEditAgentGoals((prev) => ({
                                      ...prev,
                                      [pid]: val ?? 0,
                                    }))
                                  }
                                  className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                                />
                              </div>
                              <div>
                                <span className="text-2xs text-muted-foreground block mb-1">Meta Receita Agência</span>
                                <CurrencyField
                                  disabled={!isActive}
                                  value={editAgentRevenueGoals[pid] || 0}
                                  onChange={(val) =>
                                    setEditAgentRevenueGoals((prev) => ({
                                      ...prev,
                                      [pid]: val ?? 0,
                                    }))
                                  }
                                  className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="politicas" className="mt-0">
                <CommercialPoliciesPanel
                  compact
                  initialPolicy={data.policy}
                  sections={["sincronizacao", "metas", "comissoes"]}
                  defaultTab="sincronizacao"
                  onSaved={() => {
                    void reloadCurrentMonth();
                  }}
                />
              </TabsContent>
            </div>
          </Tabs>

          {settingsTab !== "politicas" && (
            <div className="pt-4 border-t border-border/60">
              <Button
                className="w-full font-bold rounded-lg h-11 cursor-pointer focus-visible:ring-2"
                onClick={handleSaveGoals}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Salvando..." : "Salvar Metas e Canais"}
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
      )}
    </div>
  );
}
