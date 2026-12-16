import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyField } from "@/components/ui/currency-field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money";
import { playCashRegisterSound } from "@/lib/audio-chimes";
import { Target, TrendingUp, Calendar, DollarSign, ShoppingCart, Receipt, FileSpreadsheet, Settings2, CheckCircle2, AlertCircle, Clock, Star, ArrowUpRight, SlidersHorizontal, Loader2, ShieldCheck, Users, BarChart3 } from "lucide-react";
import { getRevenueGoalsAndForecast, saveRevenueGoals, generateGoalsAiInsightsFn, RevenueGoalsAndForecastDTO } from "@/services/revenue-goals.functions";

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
    channels: [],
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
      modelMethodLabel: "EWMA + Sazonalidade + Pipeline Ponderado",
    },
  };

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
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
      toast.success("Análise estatística e projeção por IA atualizada.");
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
    Record<string, { leadsGoal: number; adSpendBudgetCents: number; benchmarkConversionPct: number }>
  >(
    data.channels.reduce(
      (acc, ch) => ({
        ...acc,
        [ch.channel]: {
          leadsGoal: ch.leads_goal || 0,
          adSpendBudgetCents: ch.ad_spend_budget_cents || 0,
          benchmarkConversionPct: ch.benchmark_conversion_pct || 0,
        },
      }),
      {},
    ),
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
  const [newChannelName, setNewChannelName] = useState("");

  const handleOpenSettings = () => {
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
          },
        }),
        {},
      ),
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
    setNewChannelName("");
    setIsSettingsOpen(true);
  };

  const handleSaveGoals = async () => {
    if (editMonthlyGoalCents < 0 || editOrdersGoal < 0) {
      toast.error("Valores de meta não podem ser negativos.");
      return;
    }

    setIsSubmitting(true);
    try {
      const agentGoalsPayload = Object.entries(editAgentGoals)
        .filter(([pid]) => pid)
        .map(([agentProfileId, grossGoalCents]) => ({
          agentProfileId,
          grossGoalCents: Math.max(0, Math.round(grossGoalCents || 0)),
          agencyRevenueGoalCents: Math.max(0, Math.round(editAgentRevenueGoals[agentProfileId] || 0)),
        }));

      await saveRevenueGoals({
        data: {
          competenceMonth,
          monthlyGoalCents: editMonthlyGoalCents,
          agencyRevenueGoalCents: editAgencyRevenueGoalCents,
          ordersGoal: editOrdersGoal,
          averageTicketGoalCents: editAvgTicketGoalCents,
          channelGoals: editChannelGoals,
          channelBenchmarks: editChannelBenchmarks,
          agentGoals: agentGoalsPayload,
        },
      });

      const [yStr, mStr] = competenceMonth.split("-");
      const refreshed = await getRevenueGoalsAndForecast({
        data: { year: parseInt(yStr, 10) || undefined, month: parseInt(mStr, 10) || undefined },
      }).catch(() => null);
      if (refreshed) setLoadedData(refreshed);

      playCashRegisterSound();
      toast.success("Metas comerciais atualizadas com sucesso!");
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
      "Projeção Fechamento (Forecast)",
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
    link.setAttribute("download", `metas_forecast_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    playCashRegisterSound();
    toast.success("Relatório de metas e forecast exportado com sucesso!");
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
        title={data.is_tourism ? "Metas & Projeção Estatística" : "Metas de Faturamento"}
        tabs={[
          { id: "operacao", label: "Canais & Equipe", count: data.channels.length },
          { id: "dashboard", label: "Dashboard", icon: BarChart3 },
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
                onClick: handleOpenSettings,
              }
            : undefined
        }
      />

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
            Forecast de Fechamento
          </span>
          <div className="text-2xl font-mono font-bold text-purple-600 dark:text-purple-400">
            {formatMoney(data.projected_closing_cents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono flex items-center gap-1">
            <span>Projetado:</span>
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

      {/* ── PROJEÇÃO ESTATÍSTICA REAL (P10 / P50 / P90 + IA) ── */}
      <div className="pt-4 border-t border-border/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="size-4 text-primary" />
              Motor Estatístico Preditivo (EWMA + Sazonalidade + Pipeline)
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {data.statistical.modelMethodLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Chance de Bater Meta: {data.statistical.goalHitProbabilityPct}%
            </Badge>
            <Badge variant="secondary" className="font-mono text-xs">
              Confiança Amostral: {data.statistical.confidenceScore}%
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-lg border border-border/70 bg-muted/20 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Cenário Conservador (P10)</span>
            <div className="text-xl font-mono font-bold text-foreground">
              {formatMoney(data.statistical.p10GrossCents)}
            </div>
          </div>
          <div className="p-4 rounded-lg border border-primary/40 bg-primary/5 space-y-1">
            <span className="text-xs text-primary font-semibold">Fechamento Esperado (P50)</span>
            <div className="text-xl font-mono font-bold text-primary">
              {formatMoney(data.statistical.p50GrossCents)}
            </div>
          </div>
          <div className="p-4 rounded-lg border border-border/70 bg-muted/20 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Cenário Otimista (P90)</span>
            <div className="text-xl font-mono font-bold text-emerald-700 dark:text-emerald-300">
              {formatMoney(data.statistical.p90GrossCents)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Ritmo EWMA / Dia</span>
            <strong className="font-mono text-sm text-foreground">
              {formatMoney(data.statistical.ewmaDailyVelocityGrossCents)}
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Índice Sazonal (S_m)</span>
            <strong className="font-mono text-sm text-foreground">
              {data.statistical.seasonalityFactor.toFixed(2)}x
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
            <span className="text-muted-foreground block">Pipeline Ponderado</span>
            <strong className="font-mono text-sm text-foreground">
              {formatMoney(data.statistical.pipeline.weightedExpectedGrossCents)}
            </strong>
          </div>
          {data.is_tourism ? (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
              <span className="text-muted-foreground block">Receita Agência Realizada</span>
              <strong className="font-mono text-sm text-primary">
                {formatMoney(data.realized_agency_revenue_cents)}
              </strong>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
              <span className="text-muted-foreground block">Crescimento MoM</span>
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
                Diagnóstico Executivo ({aiInsights.provider})
              </span>
              <Badge variant="outline" className="text-2xs">
                Risco: {aiInsights.riskLevel.toUpperCase()}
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
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Users className="size-4 text-primary" />
                Metas & Realizado por Consultor
              </h3>
              <Table>
                <TableHeader>
                  <TableRow className="border-border/60 bg-muted/20">
                    <TableHead className="text-xs font-bold">Consultor</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Vendas</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Faturamento Bruto</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Receita Agência</TableHead>
                    <TableHead className="text-xs font-bold font-mono">Meta Individual</TableHead>
                    <TableHead className="text-xs font-bold text-right">% Meta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.agents_breakdown
                    .filter((ag) => !search.trim() || ag.agent_name.toLowerCase().includes(search.toLowerCase()))
                    .map((ag) => (
                <TableRow key={ag.profile_id || ag.agent_name}>
                  <TableCell className="text-xs font-semibold">{ag.agent_name}</TableCell>
                  <TableCell className="text-xs font-mono">{ag.sales_count}</TableCell>
                  <TableCell className="text-xs font-mono font-bold">{formatMoney(ag.gross_realized_cents)}</TableCell>
                  <TableCell className="text-xs font-mono">{formatMoney(ag.agency_revenue_cents)}</TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {ag.gross_goal_cents > 0 ? formatMoney(ag.gross_goal_cents) : "Sem meta"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs font-bold">
                    {ag.gross_goal_cents > 0 ? `${ag.percent_achieved}%` : "-"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ── METAS SEGMENTADAS POR CANAL DE VENDA ── */}
      <div className="rounded-lg border border-border/70 bg-card overflow-hidden space-y-4 p-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-border/50 pb-3">
          <div>
            <h3 className="text-base font-bold text-foreground">
              Metas de Vendas
            </h3>
            <p className="text-xs text-muted-foreground">
              Acompanhe a contribuição de cada canal comercial no atingimento da meta global da empresa.
            </p>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="border-border/60 bg-muted/20">
              <TableHead className="text-xs font-bold">Canal / Origem</TableHead>
              <TableHead className="text-xs font-bold font-mono">{data.is_tourism ? "Vendas" : "Pedidos"}</TableHead>
              {data.is_tourism && <TableHead className="text-xs font-bold font-mono">Leads / Conv.</TableHead>}
              {data.is_tourism && <TableHead className="text-xs font-bold font-mono">Mídia / CPL</TableHead>}
              <TableHead className="text-xs font-bold font-mono">Faturamento Realizado</TableHead>
              <TableHead className="text-xs font-bold font-mono">Meta do Canal</TableHead>
              <TableHead className="text-xs font-bold text-right">% Atingido</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.channels
              .filter(
                (ch) =>
                  !search.trim() ||
                  ch.channel_label.toLowerCase().includes(search.toLowerCase()) ||
                  ch.channel.toLowerCase().includes(search.toLowerCase()),
              )
              .map((ch) => (
              <TableRow key={ch.channel} className="border-border/40 hover:bg-muted/30 transition-colors">
                <TableCell className="text-xs font-bold text-foreground">
                  {ch.channel_label}
                </TableCell>
                <TableCell className="text-xs font-mono text-muted-foreground">
                  {ch.order_count}
                </TableCell>
                {data.is_tourism && (
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {ch.leads_count || 0}
                    {ch.leads_goal ? ` / ${ch.leads_goal}` : ""} ·{" "}
                    {ch.conversion_rate_pct ?? 0}%
                    {ch.benchmark_conversion_pct ? ` (alvo ${ch.benchmark_conversion_pct}%)` : ""}
                  </TableCell>
                )}
                {data.is_tourism && (
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {ch.ad_spend_cents || ch.ad_spend_budget_cents
                      ? `${formatMoney(ch.ad_spend_cents || 0)} / ${formatMoney(ch.ad_spend_budget_cents || 0)}`
                      : "—"}
                    {ch.cpl_cents ? ` · CPL ${formatMoney(ch.cpl_cents)}` : ""}
                  </TableCell>
                )}
                <TableCell className="text-xs font-mono font-bold text-foreground">
                  {formatMoney(ch.realized_cents)}
                </TableCell>
                <TableCell className="text-xs font-mono text-muted-foreground">
                  {ch.target_cents > 0 ? formatMoney(ch.target_cents) : <span className="text-muted-foreground/60">Sem meta definida</span>}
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
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
        </div>
      )}

      {/* ── SHEET LATERAL DE CONFIGURAÇÃO DE METAS (EXCLUSIVO GESTÃO) ── */}
      {data.can_edit_goals && (
        <Sheet open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <SheetContent size="wide" className="sm:max-w-xl flex flex-col h-full bg-background border-l border-border/60">
          <SheetHeader>
            <SheetTitle>Definir Metas Comerciais</SheetTitle>
            <SheetDescription>
              Configure as metas de faturamento, pedidos e ticket médio da sua loja.
            </SheetDescription>
          </SheetHeader>

          <div className="py-6 space-y-6 flex-1 overflow-y-auto pr-1">
            {/* Meta Global do Mês */}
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

            {/* Volume de Pedidos & Ticket Médio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Meta de Pedidos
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

            {/* Metas por Canal / Origem de Lead */}
            <div className="space-y-3 pt-4 border-t border-border/60">
              <Label className="text-xs font-bold text-foreground uppercase tracking-wider block">
                Metas por Canal / Origem de Lead
              </Label>
              <div className="flex gap-2">
                <Input
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="Novo canal / origem (ex: TikTok Ads, Evento)"
                  className="h-11 text-xs flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-h-11 text-xs shrink-0"
                  onClick={() => {
                    const clean = newChannelName.trim();
                    if (!clean) return;
                    const key = clean
                      .toLowerCase()
                      .normalize("NFD")
                      .replace(/[\u0300-\u036f]/g, "")
                      .replace(/[^a-z0-9]+/g, "_")
                      .replace(/^_|_$/g, "");
                    if (!key) return;
                    setEditChannelGoals((prev) => ({ ...prev, [key]: prev[key] || 0 }));
                    setNewChannelName("");
                  }}
                >
                  Adicionar Canal
                </Button>
              </div>
              <div className="space-y-3">
                {Array.from(
                  new Set([
                    ...data.channels.map((ch) => ch.channel),
                    ...Object.keys(editChannelGoals),
                  ]),
                ).map((chKey) => {
                  const matched = data.channels.find((c) => c.channel === chKey);
                  const bm = editChannelBenchmarks[chKey] || {
                    leadsGoal: 0,
                    adSpendBudgetCents: 0,
                    benchmarkConversionPct: 0,
                  };
                  return (
                    <div key={chKey} className="space-y-2 p-3 rounded-lg bg-muted/20 border border-border/60">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-foreground">
                          {matched?.channel_label || chKey}
                        </span>
                        <div className="w-40">
                          <CurrencyField
                            value={editChannelGoals[chKey] || 0}
                            onChange={(val) =>
                              setEditChannelGoals((prev) => ({
                                ...prev,
                                [chKey]: val ?? 0,
                              }))
                            }
                            className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border/40">
                        <div>
                          <span className="text-xs text-muted-foreground block mb-1">Meta Leads</span>
                          <Input
                            type="number"
                            min={0}
                            value={bm.leadsGoal}
                            onChange={(e) =>
                              setEditChannelBenchmarks((prev) => ({
                                ...prev,
                                [chKey]: { ...bm, leadsGoal: parseInt(e.target.value, 10) || 0 },
                              }))
                            }
                            className="h-11 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground block mb-1">Conv. Alvo (%)</span>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={bm.benchmarkConversionPct}
                            onChange={(e) =>
                              setEditChannelBenchmarks((prev) => ({
                                ...prev,
                                [chKey]: { ...bm, benchmarkConversionPct: Number(e.target.value || 0) },
                              }))
                            }
                            className="h-11 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground block mb-1">Verba Mídia</span>
                          <CurrencyField
                            value={bm.adSpendBudgetCents}
                            onChange={(val) =>
                              setEditChannelBenchmarks((prev) => ({
                                ...prev,
                                [chKey]: { ...bm, adSpendBudgetCents: val ?? 0 },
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
            </div>

            {data.agents_breakdown.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-border/60">
                <Label className="text-xs font-bold text-foreground uppercase tracking-wider block">
                  Metas Individuais por Consultor (Bruto e Receita Agência)
                </Label>
                <div className="space-y-2">
                  {data.agents_breakdown
                    .filter((ag) => Boolean(ag.profile_id))
                    .map((ag) => (
                      <div key={ag.profile_id!} className="space-y-2 p-3 rounded-lg bg-muted/20 border border-border/60">
                        <span className="text-xs font-semibold text-foreground block">
                          {ag.agent_name}
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-xs text-muted-foreground block mb-1">Meta Bruta</span>
                            <CurrencyField
                              value={editAgentGoals[ag.profile_id!] || 0}
                              onChange={(val) =>
                                setEditAgentGoals((prev) => ({
                                  ...prev,
                                  [ag.profile_id!]: val ?? 0,
                                }))
                              }
                              className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                            />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground block mb-1">Meta Receita Agência</span>
                            <CurrencyField
                              value={editAgentRevenueGoals[ag.profile_id!] || 0}
                              onChange={(val) =>
                                setEditAgentRevenueGoals((prev) => ({
                                  ...prev,
                                  [ag.profile_id!]: val ?? 0,
                                }))
                              }
                              className="font-mono text-xs h-11 bg-background border-border/80 rounded-lg text-right"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-border/60">
            <Button
              className="w-full font-bold rounded-lg h-11 cursor-pointer focus-visible:ring-2"
              onClick={handleSaveGoals}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Salvando Metas..." : "Salvar Metas Comerciais"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
      )}
    </div>
  );
}
