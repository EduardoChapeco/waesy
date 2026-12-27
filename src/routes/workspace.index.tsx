import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ArrowUpRight,
  Store,
  Megaphone,
  Layers,
  Clock,
  CheckCircle2,
  QrCode,
  Loader2,
  Activity,
  Building2,
  RefreshCw,
  DollarSign,
  Users,
  Calendar,
  Receipt,
  CreditCard,
  BarChart3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ensureWorkspaceSession } from "@/lib/workspace-route-cache";
import {
  getDashboardData,
  type DashboardMetrics,
  type DashboardPeriod,
} from "@/services/dashboard.functions";
import { toggleStoreOpenStatus } from "@/services/store.functions";
import { StoreShareQrModal } from "@/components/workspace/store-share-qr-modal";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import {
  buildNicheEfficiencyKpis,
  resolveNicheDashboardConfig,
} from "@/lib/niches/niche-dashboard-config";
import { isStorePlanExempt } from "@/lib/architecture/module-plan-governance";
import { formatMoney } from "@/lib/money";
import { SeasonalMarketingCalendarWidget } from "@/components/admin/marketing/seasonal-marketing-calendar-widget";
import { DashboardSalesChart } from "@/components/workspace/dashboard/DashboardSalesChart";
import { DashboardKpiCard } from "@/components/workspace/dashboard/DashboardKpiCard";
import { DashboardRankingCard } from "@/components/workspace/dashboard/DashboardRankingCard";
import { SegmentedControl } from "@/design-system/components";

export const Route = createFileRoute("/workspace/")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Operação | Workspace Waesy" }] }),
  validateSearch: (search: Record<string, unknown>): { storeId?: string } => ({
    storeId: typeof search.storeId === "string" ? search.storeId : undefined,
  }),
  loaderDeps: ({ search }) => ({ storeId: search?.storeId }),
  loader: async ({ deps, context }) => {
    try {
      let session: any = null;
      try {
        session = await ensureWorkspaceSession((context as any)?.queryClient);
      } catch {
        session = null;
      }

      const memberships = session?.memberships || [];
      const isPlatformAdmin = Boolean(
        session?.role === "platform_admin" ||
        session?.role === "master" ||
        session?.user?.role === "platform_admin" ||
        session?.user?.user_metadata?.role === "platform_admin"
      );
      const queryStoreId = deps?.storeId;
      const isQueryValid = queryStoreId && (isPlatformAdmin || memberships.some((m: any) => m.store_id === queryStoreId));

      const activeStoreId =
        (isQueryValid ? queryStoreId : null) ||
        session?.store_id ||
        memberships[0]?.store_id ||
        null;

      const activeStore = memberships.find((m: any) => m.store_id === activeStoreId) || memberships[0] || null;
      const resolvedStoreId = activeStore?.store_id || activeStoreId;

      const dashboardMetrics = await getDashboardData({
        data: { storeId: resolvedStoreId, period: "today" },
      }).catch(
        () =>
          ({
            salesTodayCents: 0,
            salesMonthCents: 0,
            salesLastMonthCents: 0,
            growthPercentage: null,
            ordersTodayCount: 0,
            ordersMonthCount: 0,
            ordersBreakdown: {
              awaitingPayment: 0,
              needsSeparation: 0,
              shippedOrReady: 0,
              completed: 0,
              cancelled: 0,
              pendingBackorders: 0,
            },
            lowStockItems: [],
            criticalStockCount: 0,
            newCustomers30d: 0,
            newLeads30d: 0,
            abandonedCartsCount: 0,
            recentActivities: [],
            activeCashRegister: null,
            setupChecklist: [],
            setupProgressPercentage: 100,
          }) as DashboardMetrics,
      );

      return {
        session,
        activeStore,
        resolvedStoreId,
        memberships,
        dashboardMetrics,
      };
    } catch (err) {
      console.error("[loader:workspace.index] Unhandled loader error:", err);
      return {
        session: null,
        activeStore: null,
        resolvedStoreId: null,
        memberships: null,
        dashboardMetrics: null,
      };
    }
  },
  component: WorkspaceDashboardPage,
});

export default function WorkspaceDashboardPage() {
  const {
    activeStore,
    resolvedStoreId,
    dashboardMetrics: initialMetrics,
  } = ((Route.useLoaderData?.() as any) || {});
  const semantics = useMemo(() => getNicheSemantics(activeStore), [activeStore]);
  const unifiedNicheId = useMemo(() => resolveUnifiedNicheId(activeStore), [activeStore]);
  const nicheConfig = useMemo(
    () => resolveNicheDashboardConfig(semantics, unifiedNicheId),
    [semantics, unifiedNicheId],
  );

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [metricsPeriod, setMetricsPeriod] = useState<DashboardPeriod>("today");
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedLocationId, setSelectedLocationId] = useState<string>("all");
  const [isOpenNow, setIsOpenNow] = useState(() => {
    const pauseUntil = activeStore?.settings?.emergency_pause_until;
    if (!pauseUntil) return true;
    return new Date(pauseUntil).getTime() <= Date.now();
  });
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  const {
    data: dashboardMetrics,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: [
      "workspace-dashboard-overview",
      resolvedStoreId,
      metricsPeriod,
      selectedLocationId,
      metricsPeriod === "custom" ? customFrom : null,
      metricsPeriod === "custom" ? customTo : null,
    ],
    queryFn: () =>
      getDashboardData({
        data: {
          storeId: resolvedStoreId,
          period: metricsPeriod,
          locationId: selectedLocationId === "all" ? null : selectedLocationId,
          from: metricsPeriod === "custom" ? customFrom : null,
          to: metricsPeriod === "custom" ? customTo : null,
        },
      }),
    initialData:
      metricsPeriod === "today" && selectedLocationId === "all"
        ? (initialMetrics as DashboardMetrics | undefined)
        : undefined,
    staleTime: 30_000,
  });

  const handleToggleStoreStatus = async () => {
    if (isTogglingStatus) return;
    const nextState = !isOpenNow;
    setIsTogglingStatus(true);
    try {
      await toggleStoreOpenStatus({
        data: {
          isOpen: nextState,
          pauseMinutes: nextState ? undefined : 60,
        },
      });
      setIsOpenNow(nextState);
      toast.success(
        nextState ? nicheConfig.statusCopy.reopenedToast : nicheConfig.statusCopy.pausedToast,
      );
    } catch (err: any) {
      toast.error(err.message || nicheConfig.statusCopy.errorToast);
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const perf = dashboardMetrics?.periodPerformance;
  const salesSeries = dashboardMetrics?.salesSeries || [];
  const unitsSummary = dashboardMetrics?.storeLocationsSummary;
  const unitRanking = dashboardMetrics?.unitRanking || [];
  const nicheMetrics = dashboardMetrics?.nicheMetrics || {};
  const criticalStockCount = dashboardMetrics?.criticalStockCount || 0;
  const recentActivities = dashboardMetrics?.recentActivities || [];
  const ordersBreakdown = dashboardMetrics?.ordersBreakdown;
  const setupProgress = dashboardMetrics?.setupProgressPercentage ?? 100;
  const pendingSetupSteps = (dashboardMetrics?.setupChecklist || []).filter((s) => !s.completed);
  const subStatus = activeStore?.subscription_status || activeStore?.settings?.subscription_status;
  const isExemptFromBillingBanner = isStorePlanExempt(activeStore?.store || activeStore);

  const comparisonCaption = perf?.comparisonWindowLabel
    ? `vs. ${perf.comparisonWindowLabel}`
    : perf?.comparisonLabel
      ? `vs. ${perf.comparisonLabel}`
      : undefined;

  const fourthKpi = useMemo(() => {
    const domain = nicheConfig.dataDomain;
    if (domain === "tourism") {
      return {
        label: "Propostas Abertas",
        value: String(nicheMetrics.tourismOpenProposalsCount ?? 0),
        to: "/workspace/turismo/propostas",
        footnoteLabel: "Cotações",
        footnoteValue: String(nicheMetrics.tourismQuotesCount ?? 0),
      };
    }
    if (domain === "gastronomy") {
      return {
        label: "Mesas Ocupadas",
        value: String(nicheMetrics.openTablesCount ?? 0),
        to: "/workspace/pdv/comandas",
        footnoteLabel: "Em preparo",
        footnoteValue: String(ordersBreakdown?.needsSeparation ?? 0),
      };
    }
    if (domain === "service_orders") {
      return {
        label: "OS em Aberto",
        value: String(nicheMetrics.openServiceOrdersCount ?? 0),
        to: "/workspace/ordens-servico",
        footnoteLabel: "Aguardando aprovação",
        footnoteValue: String(nicheMetrics.waitingApprovalOsCount ?? 0),
      };
    }
    if (domain === "events") {
      return {
        label: "Ingressos Vendidos",
        value: String(nicheMetrics.eventTicketsSoldCount ?? 0),
        to: "/workspace/eventos",
        footnoteLabel: "Check-ins",
        footnoteValue: String(nicheMetrics.eventCheckinsCount ?? 0),
      };
    }
    if (domain === "high_value") {
      return {
        label: "Propostas Ativas",
        value: String(nicheMetrics.activeProposalsCount ?? 0),
        to: "/workspace/orcamentos",
        footnoteLabel: "Carteira",
        footnoteValue: formatMoney(nicheMetrics.vgvActiveCents ?? 0),
      };
    }
    return {
      label: domain === "appointments" ? "Agenda de Hoje" : "Em Andamento",
      value: String(
        domain === "appointments"
          ? nicheMetrics.todayAppointmentsCount ?? 0
          : (ordersBreakdown?.needsSeparation ?? 0) + (ordersBreakdown?.shippedOrReady ?? 0),
      ),
      to: nicheConfig.ordersDestination,
      footnoteLabel: domain === "appointments" ? "Faltas hoje" : "Aguardando pgto.",
      footnoteValue: String(
        domain === "appointments"
          ? nicheMetrics.noShowsTodayCount ?? 0
          : ordersBreakdown?.awaitingPayment ?? 0,
      ),
    };
  }, [nicheConfig, nicheMetrics, ordersBreakdown]);

  const updatedTimeLabel = useMemo(() => {
    if (!perf?.updatedAt) return "";
    return new Date(perf.updatedAt).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [perf?.updatedAt]);

  const activeOperationalBanner = (() => {
    if (!isOpenNow) {
      return {
        tone: "warning" as const,
        title: `${nicheConfig.statusCopy.pausedLabel}. Reative para voltar a receber demanda.`,
        ctaLabel: "Ativar Agora",
        onClick: handleToggleStoreStatus,
        to: null as string | null,
      };
    }
    if ((unitsSummary?.inactiveUnitsCount || 0) > 0) {
      return {
        tone: "warning" as const,
        title: `Você tem ${unitsSummary?.inactiveUnitsCount} unidade(s) inativa(s) ou pausada(s).`,
        ctaLabel: "Gerenciar Lojas",
        onClick: null,
        to: "/workspace/lojas",
      };
    }
    if ((perf?.delayedCount || 0) > 0) {
      return {
        tone: "destructive" as const,
        title: `${perf?.delayedCount} operação(ões) acima do SLA previsto aguardando ação.`,
        ctaLabel: "Abrir Fila",
        onClick: null,
        to: nicheConfig.ordersDestination,
      };
    }
    if (!isExemptFromBillingBanner && (subStatus === "past_due" || subStatus === "trialing")) {
      return {
        tone: subStatus === "past_due" ? ("destructive" as const) : ("warning" as const),
        title:
          subStatus === "past_due"
            ? "Assinatura com fatura pendente. Regularize para manter a operação ativa."
            : "Período de avaliação ativo. Ative seu plano para manter todos os módulos liberados.",
        ctaLabel: "Gerenciar Plano",
        onClick: null,
        to: "/workspace/configuracoes/planos",
      };
    }
    return null;
  })();

  const nicheHighlights = useMemo(
    () =>
      buildNicheEfficiencyKpis(nicheConfig, {
        grossRevenueCents: perf?.grossRevenueCents ?? 0,
        netRevenueCents: perf?.netRevenueCents ?? 0,
        completedCount: perf?.completedCount ?? 0,
        cancelledCount: perf?.cancelledCount ?? 0,
        cancellationRatePct: perf?.cancellationRatePct ?? 0,
        averagePrepMinutes: perf?.averagePrepMinutes ?? null,
        delayedCount: perf?.delayedCount ?? 0,
        newCustomers30d: dashboardMetrics?.newCustomers30d ?? 0,
        newLeads30d: dashboardMetrics?.newLeads30d ?? 0,
        abandonedCartsCount: dashboardMetrics?.abandonedCartsCount ?? 0,
        criticalStockCount,
        ordersNeedsSeparation: ordersBreakdown?.needsSeparation ?? 0,
        activeProductsCount: dashboardMetrics?.catalogSummary?.activeProductsCount ?? 0,
        vgvActiveCents: nicheMetrics.vgvActiveCents ?? 0,
        activeProposalsCount: nicheMetrics.activeProposalsCount ?? 0,
        tourismQuotesCount: nicheMetrics.tourismQuotesCount ?? 0,
        tourismOpenProposalsCount: nicheMetrics.tourismOpenProposalsCount ?? 0,
        tourismUpcomingGroupsCount: nicheMetrics.tourismUpcomingGroupsCount ?? 0,
        tourismSalesCount: nicheMetrics.tourismSalesCount ?? 0,
        tourismCommissionCents: nicheMetrics.tourismCommissionCents ?? 0,
        tourismConversionRatePct: nicheMetrics.tourismConversionRatePct ?? null,
        todayAppointmentsCount: nicheMetrics.todayAppointmentsCount ?? 0,
        noShowsTodayCount: nicheMetrics.noShowsTodayCount ?? 0,
        appointmentNoShowRatePct: nicheMetrics.appointmentNoShowRatePct ?? null,
        appointmentAttendanceRatePct: nicheMetrics.appointmentAttendanceRatePct ?? null,
        openTablesCount: nicheMetrics.openTablesCount ?? 0,
        openServiceOrdersCount: nicheMetrics.openServiceOrdersCount ?? 0,
        waitingApprovalOsCount: nicheMetrics.waitingApprovalOsCount ?? 0,
        openServiceOrdersValueCents: nicheMetrics.openServiceOrdersValueCents ?? 0,
        serviceOrderCompletionRatePct: nicheMetrics.serviceOrderCompletionRatePct ?? null,
        eventTicketsSoldCount: nicheMetrics.eventTicketsSoldCount ?? 0,
        eventCheckinsCount: nicheMetrics.eventCheckinsCount ?? 0,
      }),
    [nicheConfig, perf, nicheMetrics, dashboardMetrics, criticalStockCount, ordersBreakdown],
  );

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-6">
      {/* ── 1. Header Limpo (Sem Duplicar Ações da TopBar) ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-card min-w-0">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-muted-foreground">
              {activeStore?.name || "Meu Espaço"}
            </span>
            <Badge variant="outline" className="text-xs py-0 px-2 bg-muted font-semibold shrink-0">
              {semantics.name}
            </Badge>
            {(unitsSummary?.totalUnitsCount || 0) > 1 && (
              <Badge variant="secondary" className="text-xs py-0 px-2 font-mono shrink-0">
                {unitsSummary?.onlineUnitsCount}/{unitsSummary?.totalUnitsCount} unidades online
              </Badge>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Painel
          </h1>
          <p className="text-xs text-muted-foreground">{nicheConfig.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Seletor de Unidade quando Multi-Loja */}
          {(unitsSummary?.totalUnitsCount || 0) > 1 && (
            <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
              <SelectTrigger
                aria-label="Filtrar por unidade"
                className="h-11 min-h-11 w-48 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Building2 className="size-3.5 text-muted-foreground mr-1 shrink-0" />
                <SelectValue placeholder="Todas as unidades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as unidades ({unitsSummary?.totalUnitsCount})</SelectItem>
                {unitsSummary?.units.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.label} {u.city ? `• ${u.city}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Status Operacional */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleToggleStoreStatus}
            disabled={isTogglingStatus}
            className="inline-flex items-center gap-2 px-3 rounded-lg text-xs font-semibold text-foreground h-11 min-h-11 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isTogglingStatus ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <span className={`size-2 rounded-full ${isOpenNow ? "bg-success" : "bg-destructive"}`} />
            )}
            <span>
              {isOpenNow ? nicheConfig.statusCopy.openLabel : nicheConfig.statusCopy.pausedLabel}
            </span>
          </Button>

          {/* Divulgar / QR Code */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsShareModalOpen(true)}
            className="rounded-lg text-xs font-semibold gap-2 cursor-pointer border-border/60 hover:bg-muted/50 h-11 min-h-11 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring"
          >
            <QrCode className="size-3.5 text-primary" />
            <span>Divulgar</span>
          </Button>

          {/* Única Ação Primária da Tela (B.8) */}
          {semantics.primaryQuickAction ? (
            <Button
              asChild
              size="sm"
              className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground h-11 min-h-11 px-4 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link to={semantics.primaryQuickAction.path as any}>
                {semantics.primaryQuickAction.label}
              </Link>
            </Button>
          ) : (
            <Button
              asChild
              size="sm"
              className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground h-11 min-h-11 px-4 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link to="/workspace/pdv">Abrir PDV</Link>
            </Button>
          )}
        </div>
      </div>

      {/* ── 2. Banner de Alerta Operacional Acionável (Condicional) ── */}
      {activeOperationalBanner && (
        <div
          className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
            activeOperationalBanner.tone === "destructive"
              ? "bg-destructive/10 border-destructive/30 text-foreground"
              : "bg-warning/15 border-warning/40 text-foreground"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle
              className={`size-4 shrink-0 ${
                activeOperationalBanner.tone === "destructive"
                  ? "text-destructive"
                  : "text-warning-strong"
              }`}
            />
            <p className="text-xs font-semibold text-foreground">{activeOperationalBanner.title}</p>
          </div>
          {activeOperationalBanner.to ? (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link to={activeOperationalBanner.to as any}>{activeOperationalBanner.ctaLabel}</Link>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={activeOperationalBanner.onClick || undefined}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              {activeOperationalBanner.ctaLabel}
            </Button>
          )}
        </div>
      )}

      {/* Erro de Rede com Recuperação (DL-13) */}
      {isError && (
        <div className="rounded-2xl p-4 bg-destructive/10 border border-destructive/30 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-foreground">
            Não foi possível atualizar os indicadores em tempo real.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-3.5" />
            <span>Tentar Novamente</span>
          </Button>
        </div>
      )}

      {/* ── 3. Barra de Período & 4 KPIs Executivos (Estilo Painel Belasis) ── */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <SegmentedControl
              options={[
                { id: "today", label: "Hoje" },
                { id: "7d", label: "7 Dias" },
                { id: "30d", label: "30 Dias" },
                { id: "60d", label: "60 Dias" },
                { id: "month", label: "Mês Atual" },
                { id: "custom", label: "Período" },
              ]}
              value={metricsPeriod}
              onChange={(val) => setMetricsPeriod(val as DashboardPeriod)}
              size="sm"
            />
            {metricsPeriod === "custom" && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-11 sm:h-9 px-2 rounded-lg border border-border bg-background text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="text-xs text-muted-foreground">a</span>
                <input
                  type="date"
                  aria-label="Data final"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-11 sm:h-9 px-2 rounded-lg border border-border bg-background text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 min-w-0">
            {perf?.comparisonWindowLabel && (
              <span className="text-xs text-muted-foreground font-mono tabular-nums truncate">
                Comparando com: {perf.comparisonWindowLabel}
              </span>
            )}
            {updatedTimeLabel && (
              <span className="text-2xs font-mono tabular-nums text-muted-foreground hidden md:inline shrink-0">
                {updatedTimeLabel}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="Atualizar indicadores"
              className="size-11 min-h-11 min-w-11 p-0 rounded-xl shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw
                className={`size-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <DashboardKpiCard
            label={nicheConfig.kpiLabels.grossRevenue}
            value={formatMoney(perf?.grossRevenueCents ?? 0)}
            icon={DollarSign}
            deltaPct={perf?.grossRevenueDeltaPct}
            comparisonText={comparisonCaption}
            footnoteLabel="Hoje"
            footnoteValue={formatMoney(dashboardMetrics?.salesTodayCents ?? 0)}
            to="/workspace/financeiro/caixa"
          />

          <DashboardKpiCard
            label={nicheConfig.customersKpiLabel}
            value={String(perf?.customersInPeriodCount ?? dashboardMetrics?.newCustomers30d ?? 0)}
            icon={Users}
            deltaPct={perf?.customersDeltaPct}
            comparisonText={comparisonCaption}
            segments={
              perf?.customersInPeriodCount
                ? [
                    {
                      key: "customers",
                      label: "No período",
                      count: perf.customersInPeriodCount,
                      tone: "primary",
                    },
                  ]
                : undefined
            }
            to="/workspace/clientes"
          />

          <DashboardKpiCard
            label={nicheConfig.kpiLabels.volume}
            value={String(perf?.completedCount ?? 0)}
            icon={Calendar}
            deltaPct={perf?.completedDeltaPct}
            comparisonText={comparisonCaption}
            segments={perf?.statusSegments}
            to={nicheConfig.ordersDestination}
          />

          <DashboardKpiCard
            label={fourthKpi.label}
            value={fourthKpi.value}
            icon={Receipt}
            comparisonText={comparisonCaption}
            footnoteLabel={fourthKpi.footnoteLabel}
            footnoteValue={fourthKpi.footnoteValue}
            segments={
              ordersBreakdown
                ? [
                    {
                      key: "done",
                      label: "Concluídos",
                      count: ordersBreakdown.completed,
                      tone: "primary",
                    },
                    {
                      key: "open",
                      label: "Pendentes",
                      count: ordersBreakdown.awaitingPayment + ordersBreakdown.needsSeparation,
                      tone: "warning",
                    },
                  ]
                : undefined
            }
            to={fourthKpi.to}
          />
        </div>
      </div>

      {/* ── 4. Bloco Analítico: Evolução Diária AreaChart (8 cols) + Ranking (4 cols) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 min-w-0">
          <DashboardSalesChart
            series={salesSeries}
            title={nicheConfig.kpiLabels.chartTitle}
            subtitle={nicheConfig.subtitle}
            revenueLabel={nicheConfig.kpiLabels.grossRevenue}
            netLabel={nicheConfig.kpiLabels.netRevenue}
            volumeLabel={nicheConfig.kpiLabels.volume}
            isLoading={isFetching && salesSeries.length === 0}
          />
        </div>

        <div className="lg:col-span-4 min-w-0">
          <DashboardRankingCard
            title={nicheConfig.rankingTitle}
            revenueLabel={nicheConfig.kpiLabels.grossRevenue}
            countLabel={nicheConfig.rankingCountLabel}
            items={unitRanking}
            actionLabel="Lojas"
            actionTo="/workspace/lojas"
          />
        </div>
      </div>

      {/* ── 4.5 Segunda Linha Executiva: Ticket Médio & Cancelamentos + Resumo Operacional ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-6 p-5 rounded-2xl bg-card border border-border/70 flex flex-col justify-between gap-4 min-w-0">
          <div className="flex items-center gap-2 pb-3 border-b border-border/40">
            <CreditCard className="size-4 text-muted-foreground shrink-0" />
            <h2 className="text-sm font-bold text-foreground">
              {nicheConfig.kpiLabels.averageTicket} & {nicheConfig.kpiLabels.cancellation}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1 min-w-0">
              <span className="text-xs text-muted-foreground block">
                {nicheConfig.kpiLabels.averageTicket} — Período atual
              </span>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
                  {formatMoney(perf?.averageTicketCents ?? 0)}
                </span>
                {perf?.averageTicketDeltaPct != null && (
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      perf.averageTicketDeltaPct >= 0 ? "text-success-strong" : "text-destructive"
                    }`}
                  >
                    {perf.averageTicketDeltaPct >= 0
                      ? `+${perf.averageTicketDeltaPct}%`
                      : `${perf.averageTicketDeltaPct}%`}
                  </span>
                )}
              </div>
              <span className="text-2xs font-mono tabular-nums text-muted-foreground block">
                {comparisonCaption || "Período anterior"}: {formatMoney(perf?.prevAverageTicketCents ?? 0)}
              </span>
            </div>

            <div className="space-y-1 min-w-0">
              <span className="text-xs text-muted-foreground block">
                {nicheConfig.kpiLabels.cancellation}
              </span>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
                  {perf?.cancelledCount ?? 0}
                </span>
                <span className="text-xs font-mono font-semibold tabular-nums text-destructive">
                  {formatMoney(perf?.cancelledLossCents ?? 0)}
                </span>
              </div>
              <span className="text-2xs font-mono tabular-nums text-muted-foreground block">
                {nicheConfig.kpiLabels.cancellationLossSub} ({perf?.cancellationRatePct ?? 0}%)
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-border/40 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{nicheConfig.kpiLabels.netRevenue}</span>
            <span className="font-mono font-bold tabular-nums text-foreground">
              {formatMoney(perf?.netRevenueCents ?? 0)}
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl bg-card border border-border/70 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <BarChart3 className="size-4 text-muted-foreground" />
                <h2 className="text-sm font-bold text-foreground">{nicheConfig.kpiLabels.summaryTitle}</h2>
              </div>
              <Link
                to={nicheConfig.ordersDestination as any}
                className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                Detalhes
              </Link>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Taxa de cancelamento</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {perf?.cancellationRatePct ?? 0}%
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{nicheConfig.kpiLabels.slaLabel}</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {perf?.averagePrepMinutes != null ? `${perf.averagePrepMinutes} min` : "--"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Aguardando pagamento</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {ordersBreakdown?.awaitingPayment ?? 0}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{nicheConfig.kpiLabels.inProgressLabel}</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {(ordersBreakdown?.needsSeparation ?? 0) + (ordersBreakdown?.shippedOrReady ?? 0)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Caixa do dia</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  {dashboardMetrics?.activeCashRegister?.isOpen
                    ? formatMoney(dashboardMetrics.activeCashRegister.currentBalanceCents || 0)
                    : "Fechado"}
                </span>
              </div>

              {dashboardMetrics?.financialSummary && (
                <div className="pt-2 border-t border-border/40 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Resultado do caixa</span>
                    <span
                      className={`font-mono tabular-nums font-bold ${
                        dashboardMetrics.financialSummary.netProfitCents >= 0
                          ? "text-success-strong"
                          : "text-destructive"
                      }`}
                    >
                      {formatMoney(dashboardMetrics.financialSummary.netProfitCents)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
                    <span>Entradas: {formatMoney(dashboardMetrics.financialSummary.totalIncomeCents)}</span>
                    <span>Despesas: {formatMoney(dashboardMetrics.financialSummary.totalExpenseCents)}</span>
                  </div>
                </div>
              )}

              {dashboardMetrics?.catalogSummary && (
                <div className="flex items-center justify-between text-xs pt-2 border-t border-border/40">
                  <span className="text-muted-foreground">{nicheConfig.kpiLabels.catalogActiveLabel}</span>
                  <span className="font-mono tabular-nums font-semibold text-foreground">
                    {dashboardMetrics.catalogSummary.activeProductsCount}/{dashboardMetrics.catalogSummary.totalProductsCount}
                    {nicheConfig.showInventoryAlerts && dashboardMetrics.catalogSummary.outOfStockCount > 0
                      ? ` (${dashboardMetrics.catalogSummary.outOfStockCount} zerados)`
                      : ""}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Checklist Compacto se ainda incompleto */}
          {setupProgress < 100 && pendingSetupSteps.length > 0 && (
            <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  Ativação da loja ({setupProgress}%)
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  Próximo: {pendingSetupSteps[0]?.label}
                </p>
              </div>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link to={(pendingSetupSteps[0]?.targetRoute || "/workspace/configuracoes") as any}>
                  Continuar
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* ── 5. Radar Polimórfico do Nicho + Comando Especializado das 6 Verticais ── */}
      {(unifiedNicheId === "real_estate" || unifiedNicheId === "automotive" || unifiedNicheId === "events") && (
        <div className="p-5 rounded-2xl bg-card flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {unifiedNicheId === "events"
                ? "Bilheteria & Check-ins no Período"
                : unifiedNicheId === "automotive"
                  ? "Valor Geral do Estoque de Veículos (VGV)"
                  : "Valor Geral de Vendas (VGV da Carteira)"}
            </span>
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-foreground">
              {unifiedNicheId === "events"
                ? `${dashboardMetrics?.nicheMetrics?.eventTicketsSoldCount ?? 0} ingresso(s) • ${dashboardMetrics?.nicheMetrics?.eventCheckinsCount ?? 0} check-in(s)`
                : formatMoney(dashboardMetrics?.nicheMetrics?.vgvActiveCents ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              {unifiedNicheId === "events"
                ? "Lotes, ingressos emitidos e portaria sincronizados em tempo real."
                : `${dashboardMetrics?.nicheMetrics?.activeProposalsCount ?? 0} proposta(s) comercial(is) em negociação ativa.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link to={unifiedNicheId === "events" ? "/workspace/eventos" : "/workspace/orcamentos"}>
                {unifiedNicheId === "events" ? "Abrir Eventos" : "Ver Negociações"}
              </Link>
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
            KPIs de Eficiência • {semantics.name}
          </h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {nicheHighlights.map((item) => (
            <Link
              key={item.id}
              to={item.to as any}
              className="p-4 rounded-2xl bg-card border border-border/70 hover:border-primary/40 transition-colors motion-reduce:transition-none space-y-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-xs font-medium text-muted-foreground block">{item.label}</span>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  item.tone === "success"
                    ? "text-success-strong"
                    : item.tone === "warning"
                      ? "text-warning-strong"
                      : item.tone === "destructive"
                        ? "text-destructive"
                        : "text-foreground"
                }`}
              >
                {item.value}
              </div>
              <span className="text-2xs text-muted-foreground block">{item.sub}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* ── 5.5 Resumo Multi-Loja & Alertas Acionáveis de Ruptura (Estritamente por Nicho) ── */}
      {((unitsSummary?.totalUnitsCount || 0) > 1 ||
        (nicheConfig.showInventoryAlerts && (dashboardMetrics?.lowStockItems?.length || 0) > 0)) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {(unitsSummary?.totalUnitsCount || 0) > 1 && (
            <div
              className={`${
                nicheConfig.showInventoryAlerts && (dashboardMetrics?.lowStockItems?.length || 0) > 0
                  ? "lg:col-span-6"
                  : "lg:col-span-12"
              } p-5 rounded-2xl bg-card space-y-3`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/40">
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground">Resumo das Unidades</h2>
                </div>
                <Link
                  to="/workspace/lojas"
                  className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Gerenciar Lojas
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-muted/40">
                  <span className="text-2xs text-muted-foreground block">Online</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-success-strong">
                    {unitsSummary?.onlineUnitsCount ?? 0}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-muted/40">
                  <span className="text-2xs text-muted-foreground block">Pausadas</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-foreground">
                    {unitsSummary?.inactiveUnitsCount ?? 0}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-muted/40 min-w-0">
                  <span className="text-2xs text-muted-foreground block">Destaque</span>
                  <span className="text-xs font-bold text-foreground truncate block mt-1">
                    {unitsSummary?.topUnitLabel || "Empate"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {nicheConfig.showInventoryAlerts && (dashboardMetrics?.lowStockItems?.length || 0) > 0 && (
            <div
              className={`${
                (unitsSummary?.totalUnitsCount || 0) > 1 ? "lg:col-span-6" : "lg:col-span-12"
              } p-5 rounded-2xl bg-card space-y-3`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/40">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-warning-strong" />
                  <h2 className="text-sm font-bold text-foreground">
                    Ruptura de Estoque ({criticalStockCount})
                  </h2>
                </div>
                <Link
                  to="/workspace/estoque/alertas"
                  className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Repor agora
                </Link>
              </div>
              <div className="space-y-2">
                {(dashboardMetrics?.lowStockItems || []).slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-2 rounded-xl bg-muted/40 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{item.productTitle}</p>
                      <p className="text-2xs font-mono text-muted-foreground">{item.sku}</p>
                    </div>
                    <Badge
                      variant={item.stockOnHand <= 0 ? "destructive" : "secondary"}
                      className="font-mono tabular-nums shrink-0"
                    >
                      {item.stockOnHand} un.
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 6. Calendário Sazonal & Inteligência Comercial ── */}
      <SeasonalMarketingCalendarWidget
        cityName={activeStore?.city}
        stateCode={activeStore?.state}
        sector={semantics.nicheId}
      />

      {/* ── 7. Matriz Bilateral: Atividades Reais Multi-Fonte (8 cols) & Canais (4 cols) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 p-5 bg-card rounded-2xl flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-muted-foreground" />
                <h2 className="font-bold text-sm text-foreground">Atividades Recentes</h2>
              </div>
              <Link
                to={nicheConfig.ordersDestination as any}
                className="text-xs text-foreground font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                Ver todos
              </Link>
            </div>

            {recentActivities.length === 0 ? (
              <div className="py-8 text-center space-y-1 rounded-xl bg-muted/40">
                <Clock className="size-6 text-muted-foreground/40 mx-auto mb-1" />
                <p className="text-xs font-semibold text-muted-foreground">
                  Nenhuma atividade recente neste período
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentActivities.map((act) => (
                  <Link
                    key={act.id}
                    to={(act.targetRoute || nicheConfig.ordersDestination) as any}
                    className="flex items-center justify-between p-3 rounded-xl bg-muted/40 text-xs hover:bg-muted/70 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center shrink-0">
                        <CheckCircle2 className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{act.title}</p>
                        <p className="text-muted-foreground text-xs truncate">{act.subtitle}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 pl-2">
                      <span className="text-xs font-mono tabular-nums text-muted-foreground block">
                        {act.timeDisplay}
                      </span>
                      {act.totalCents != null && act.totalCents > 0 && (
                        <span className="text-xs font-bold font-mono tabular-nums text-foreground">
                          {formatMoney(act.totalCents)}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 p-5 bg-card rounded-2xl flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Megaphone className="size-4 text-muted-foreground" />
                <h2 className="font-bold text-sm text-foreground">Canais & Atalhos</h2>
              </div>
              <Badge variant="secondary" className="text-xs">
                Ativo
              </Badge>
            </div>

            <div className="space-y-2 pt-1">
              {nicheConfig.channelLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={link.path + link.label}
                    to={link.path as any}
                    className="flex items-center justify-between p-3 rounded-xl bg-muted/40 hover:bg-muted text-xs font-medium transition-colors motion-reduce:transition-none group h-11 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="size-4 text-muted-foreground group-hover:text-foreground transition-colors motion-reduce:transition-none shrink-0" />
                      <span className="text-foreground truncate">{link.label}</span>
                    </div>
                    <ArrowUpRight className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors motion-reduce:transition-none shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>

          <Link
            to="/workspace/lojas"
            className="flex items-center justify-between p-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold transition-colors motion-reduce:transition-none h-11 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Store className="size-4 text-primary shrink-0" />
              <span className="text-foreground truncate">
                {(unitsSummary?.totalUnitsCount || 0) > 1
                  ? `Gerenciar ${unitsSummary?.totalUnitsCount} Lojas`
                  : "Lojas & Unidades"}
              </span>
            </div>
            <ArrowUpRight className="size-3.5 text-muted-foreground shrink-0" />
          </Link>
        </div>
      </div>

      {/* ── 8. Departamentos 100% Contextuais por Nicho (Zero Vazamento Semântico) ── */}
      <div className="p-5 rounded-2xl bg-card space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Layers className="size-4 text-muted-foreground" />
            <span>Departamentos</span>
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
          {nicheConfig.departments.map((dept) => {
            const DeptIcon = dept.icon;
            return (
              <Link
                key={dept.id}
                to={dept.path as any}
                search={dept.search as any}
                className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors motion-reduce:transition-none text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
                  <DeptIcon className="size-4" />
                </div>
                <div>
                  <p className="font-semibold text-xs text-foreground">{dept.title}</p>
                  <p className="text-xs text-muted-foreground">{dept.subtitle}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Modal Canônico de Divulgação da Loja & QR Code */}
      <StoreShareQrModal
        open={isShareModalOpen}
        onOpenChange={setIsShareModalOpen}
        store={activeStore}
      />
    </div>
  );
}
