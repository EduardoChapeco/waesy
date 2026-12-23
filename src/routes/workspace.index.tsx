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
import { resolveNicheDashboardConfig } from "@/lib/niches/niche-dashboard-config";
import { isStorePlanExempt } from "@/lib/architecture/module-plan-governance";
import { evaluateStoreSubscriptionAccess } from "@/lib/billing/subscription-lifecycle";
import { formatMoney } from "@/lib/money";
import { SeasonalMarketingCalendarWidget } from "@/components/admin/marketing/seasonal-marketing-calendar-widget";
import { DashboardSalesChart } from "@/components/workspace/dashboard/DashboardSalesChart";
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
  const nicheMetrics = dashboardMetrics?.nicheMetrics || {};
  const criticalStockCount = dashboardMetrics?.criticalStockCount || 0;
  const recentActivities = dashboardMetrics?.recentActivities || [];
  const ordersBreakdown = dashboardMetrics?.ordersBreakdown;
  const setupProgress = dashboardMetrics?.setupProgressPercentage ?? 100;
  const pendingSetupSteps = (dashboardMetrics?.setupChecklist || []).filter((s) => !s.completed);
  const subStatus = activeStore?.subscription_status || activeStore?.settings?.subscription_status;
  const isExemptFromBillingBanner = isStorePlanExempt(activeStore?.store || activeStore);
  const subscriptionAccess = evaluateStoreSubscriptionAccess(activeStore?.store || activeStore);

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
    if (!isExemptFromBillingBanner && subscriptionAccess.shouldShowBanner && subscriptionAccess.bannerTitle) {
      return {
        tone: subscriptionAccess.bannerTone === "destructive" ? ("destructive" as const) : ("warning" as const),
        title: subscriptionAccess.bannerTitle,
        ctaLabel: subscriptionAccess.ctaLabel,
        onClick: null,
        to: subscriptionAccess.ctaTo || "/workspace/configuracoes/planos",
      };
    }
    return null;
  })();

  const nicheHighlights = useMemo(() => {
    const items: Array<{ label: string; value: string; sub: string; to: string }> = [];
    if (nicheConfig.dataDomain === "tourism") {
      items.push(
        {
          label: "Cotações no Período",
          value: String(nicheMetrics.tourismQuotesCount ?? 0),
          sub: "Pipeline comercial",
          to: "/workspace/turismo/cotacoes",
        },
        {
          label: "Propostas Abertas",
          value: String(nicheMetrics.tourismOpenProposalsCount ?? 0),
          sub: "Aguardando aprovação",
          to: "/workspace/turismo/propostas",
        },
        {
          label: "Próximos Grupos",
          value: String(nicheMetrics.tourismUpcomingGroupsCount ?? 0),
          sub: "Saídas programadas",
          to: "/workspace/turismo/grupos",
        },
        {
          label: "Viajantes (30d)",
          value: (dashboardMetrics?.newCustomers30d ?? 0) > 0 ? `+${dashboardMetrics?.newCustomers30d}` : "0",
          sub: "Novos clientes na carteira",
          to: "/workspace/clientes",
        },
      );
    } else if (nicheConfig.dataDomain === "appointments") {
      items.push(
        {
          label: "Agendados Hoje",
          value: String(nicheMetrics.todayAppointmentsCount ?? 0),
          sub: "Grade do dia",
          to: "/workspace/agenda",
        },
        {
          label: "Faltas",
          value: String(nicheMetrics.noShowsTodayCount ?? 0),
          sub: "Hoje",
          to: "/workspace/agenda",
        },
        {
          label: "Novos Clientes (30d)",
          value: (dashboardMetrics?.newCustomers30d ?? 0) > 0 ? `+${dashboardMetrics?.newCustomers30d}` : "0",
          sub: "Carteira confirmada",
          to: "/workspace/clientes",
        },
        {
          label: "Novos Leads (30d)",
          value: (dashboardMetrics?.newLeads30d ?? 0) > 0 ? `+${dashboardMetrics?.newLeads30d}` : "0",
          sub: "Captação ativa",
          to: "/workspace/crm",
        },
      );
    } else if (nicheConfig.dataDomain === "service_orders") {
      items.push(
        {
          label: "OS em Aberto",
          value: String(nicheMetrics.openServiceOrdersCount ?? 0),
          sub: "Em bancada / execução",
          to: "/workspace/ordens-servico",
        },
        {
          label: "Aguardando Aprovação",
          value: String(nicheMetrics.waitingApprovalOsCount ?? 0),
          sub: "Orçamentos pendentes",
          to: "/workspace/ordens-servico",
        },
        {
          label: "Peças Críticas",
          value: criticalStockCount > 0 ? `${criticalStockCount} itens` : "Regular",
          sub: "Estoque baixo",
          to: "/workspace/estoque/alertas",
        },
        {
          label: "Clientes (30d)",
          value: (dashboardMetrics?.newCustomers30d ?? 0) > 0 ? `+${dashboardMetrics?.newCustomers30d}` : "0",
          sub: "Novos na carteira",
          to: "/workspace/clientes",
        },
      );
    } else if (nicheConfig.dataDomain === "gastronomy") {
      items.push(
        {
          label: "Mesas Ocupadas",
          value: String(nicheMetrics.openTablesCount ?? 0),
          sub: "Salão agora",
          to: "/workspace/pdv/comandas",
        },
        {
          label: "Em Preparo / Fila",
          value: String(ordersBreakdown?.needsSeparation ?? 0),
          sub: "Cozinha KDS",
          to: "/workspace/pedidos",
        },
        {
          label: "Insumos Críticos",
          value: criticalStockCount > 0 ? `${criticalStockCount} alertas` : "Regular",
          sub: "Despensa e cardápio",
          to: "/workspace/estoque",
        },
        {
          label: "Clientes (30d)",
          value: (dashboardMetrics?.newCustomers30d ?? 0) > 0 ? `+${dashboardMetrics?.newCustomers30d}` : "0",
          sub: "Novos na carteira",
          to: "/workspace/clientes",
        },
      );
    } else {
      items.push(
        {
          label: "Pendentes Separação",
          value: String(ordersBreakdown?.needsSeparation ?? 0),
          sub: "Prontos para expedição",
          to: nicheConfig.ordersDestination,
        },
        {
          label: "Carrinhos Abandonados",
          value: String(dashboardMetrics?.abandonedCartsCount ?? 0),
          sub: "Últimos 7 dias",
          to: "/workspace/crm",
        },
        {
          label: semantics.stockLabel || "Estoque Crítico",
          value: criticalStockCount > 0 ? `${criticalStockCount} alertas` : "Regular",
          sub: nicheConfig.catalogSubtitle(criticalStockCount),
          to: "/workspace/estoque/alertas",
        },
        {
          label: semantics.customerLabel || "Clientes",
          value: (dashboardMetrics?.newCustomers30d ?? 0) > 0 ? `+${dashboardMetrics?.newCustomers30d}` : "0",
          sub: "Novos em 30 dias",
          to: "/workspace/clientes",
        },
      );
    }
    return items;
  }, [nicheConfig, nicheMetrics, dashboardMetrics, criticalStockCount, ordersBreakdown, semantics]);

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
            Visão Geral
          </h1>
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

      {/* ── 3. Faixa "Performance do Período" (5 KPIs Reais + Comparativo Real) ── */}
      <div className="p-5 rounded-2xl bg-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-sm font-bold text-foreground">Performance do Período</h2>
            {isFetching && (
              <Loader2 className="size-3.5 text-muted-foreground animate-spin motion-reduce:animate-none" />
            )}
            {updatedTimeLabel && (
              <span className="text-2xs font-mono tabular-nums text-muted-foreground hidden sm:inline">
                Atualizado às {updatedTimeLabel}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              options={[
                { id: "today", label: "Hoje" },
                { id: "7d", label: "7 Dias" },
                { id: "30d", label: "30 Dias" },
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* KPI 1: Faturamento Bruto */}
          <div className="p-4 rounded-xl bg-muted/40 space-y-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground block">
              {nicheConfig.kpiLabels.grossRevenue}
            </span>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
              {formatMoney(perf?.grossRevenueCents ?? 0)}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-muted-foreground">
              <span>
                {perf?.comparisonLabel || "Anterior"}: {formatMoney(perf?.prevGrossRevenueCents ?? 0)}
              </span>
              {perf?.grossRevenueDeltaPct != null && (
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    perf.grossRevenueDeltaPct >= 0 ? "text-success-strong" : "text-destructive"
                  }`}
                >
                  {perf.grossRevenueDeltaPct >= 0 ? (
                    <TrendingUp className="size-3" />
                  ) : (
                    <TrendingDown className="size-3" />
                  )}
                  {perf.grossRevenueDeltaPct >= 0
                    ? `+${perf.grossRevenueDeltaPct}%`
                    : `${perf.grossRevenueDeltaPct}%`}
                </span>
              )}
            </div>
          </div>

          {/* KPI 2: Receita Líquida */}
          <div className="p-4 rounded-xl bg-muted/40 space-y-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground block">
              {nicheConfig.kpiLabels.netRevenue}
            </span>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
              {formatMoney(perf?.netRevenueCents ?? 0)}
            </div>
            <div className="text-xs font-mono tabular-nums text-muted-foreground">
              {perf?.comparisonLabel || "Anterior"}: {formatMoney(perf?.prevNetRevenueCents ?? 0)}
            </div>
          </div>

          {/* KPI 3: Volume Concluído */}
          <div className="p-4 rounded-xl bg-muted/40 space-y-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground block">
              {nicheConfig.kpiLabels.volume}
            </span>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
              {perf?.completedCount ?? 0}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-muted-foreground">
              <span>
                {perf?.comparisonLabel || "Anterior"}: {perf?.prevCompletedCount ?? 0}
              </span>
              {perf?.completedDeltaPct != null && (
                <span
                  className={`font-semibold ${
                    perf.completedDeltaPct >= 0 ? "text-success-strong" : "text-destructive"
                  }`}
                >
                  {perf.completedDeltaPct >= 0
                    ? `+${perf.completedDeltaPct}%`
                    : `${perf.completedDeltaPct}%`}
                </span>
              )}
            </div>
          </div>

          {/* KPI 4: Ticket Médio */}
          <div className="p-4 rounded-xl bg-muted/40 space-y-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground block">
              {nicheConfig.kpiLabels.averageTicket}
            </span>
            <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
              {formatMoney(perf?.averageTicketCents ?? 0)}
            </div>
            <div className="text-xs font-mono tabular-nums text-muted-foreground">
              {perf?.comparisonLabel || "Anterior"}: {formatMoney(perf?.prevAverageTicketCents ?? 0)}
            </div>
          </div>

          {/* KPI 5: Cancelamentos & Perda */}
          <div className="p-4 rounded-xl bg-muted/40 space-y-2 min-w-0">
            <span className="text-xs font-medium text-muted-foreground block">
              {nicheConfig.kpiLabels.cancellation}
            </span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {perf?.cancelledCount ?? 0}
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-destructive">
                {formatMoney(perf?.cancelledLossCents ?? 0)}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-muted-foreground">
              {nicheConfig.kpiLabels.cancellationLossSub} ({perf?.cancellationRatePct ?? 0}%)
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. Bloco Analítico: Evolução do Período (8 cols) + Resumo Operacional (4 cols) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 min-w-0">
          <DashboardSalesChart
            series={salesSeries}
            title={nicheConfig.kpiLabels.chartTitle}
            revenueLabel={nicheConfig.kpiLabels.grossRevenue}
            netLabel={nicheConfig.kpiLabels.netRevenue}
            volumeLabel={nicheConfig.kpiLabels.volume}
            isLoading={isFetching && salesSeries.length === 0}
          />
        </div>

        <div className="lg:col-span-4 p-5 rounded-2xl bg-card flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-muted-foreground" />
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
                    {dashboardMetrics.catalogSummary.outOfStockCount > 0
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {nicheHighlights.map((item) => (
          <Link
            key={item.label}
            to={item.to as any}
            className="p-4 rounded-2xl bg-card hover:bg-muted/40 transition-colors motion-reduce:transition-none space-y-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="text-xs font-medium text-muted-foreground block">{item.label}</span>
            <div className="text-xl font-bold font-mono tabular-nums text-foreground">
              {item.value}
            </div>
            <span className="text-2xs text-muted-foreground block">{item.sub}</span>
          </Link>
        ))}
      </div>

      {/* ── 5.5 Resumo Multi-Loja & Alertas Acionáveis de Ruptura ── */}
      {((unitsSummary?.totalUnitsCount || 0) > 1 || (dashboardMetrics?.lowStockItems?.length || 0) > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {(unitsSummary?.totalUnitsCount || 0) > 1 && (
            <div className="lg:col-span-6 p-5 rounded-2xl bg-card space-y-3">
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

          {(dashboardMetrics?.lowStockItems?.length || 0) > 0 && (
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
