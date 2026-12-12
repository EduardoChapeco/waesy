import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { TrendingUp, TrendingDown, Package, ShoppingBag, Truck, Users, AlertTriangle, ArrowUpRight, Store, Megaphone, Calendar, Layers, ChevronRight, DollarSign, Ticket, Clock, CheckCircle2, Plane, FileSpreadsheet, FileText, Bus, Scale, Wrench, Building2, Briefcase, GraduationCap, Dog, CarFront, Flame, ChefHat, BookOpenCheck, Activity, UtensilsCrossed, CreditCard, QrCode, Loader2, BarChart3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ensureWorkspaceSession } from "@/lib/workspace-route-cache";
import { getDashboardData, type DashboardMetrics } from "@/services/dashboard.functions";
import { toggleStoreOpenStatus } from "@/services/store.functions";
import { StoreShareQrModal } from "@/components/workspace/store-share-qr-modal";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { isStorePlanExempt } from "@/lib/architecture/module-plan-governance";
import { formatMoney } from "@/lib/money";
import { SeasonalMarketingCalendarWidget } from "@/components/admin/marketing/seasonal-marketing-calendar-widget";
import { PolymorphicDashboardRenderer } from "@/components/workspace/dashboard/PolymorphicDashboardRenderer";
import { getWorkspaceDashboardKpisFn } from "@/services/workspace-dashboard.functions";
import { StatTile, SegmentedControl } from "@/design-system/components";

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

      const [dashboardMetrics, workspaceKpis] = await Promise.all([
        getDashboardData({ data: { storeId: resolvedStoreId } }).catch(() => ({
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
        } as DashboardMetrics)),
        getWorkspaceDashboardKpisFn({ data: { period: "30d", storeId: resolvedStoreId } }).catch(() => null),
      ]);

      return {
        session,
        activeStore,
        memberships,
        dashboardMetrics,
        workspaceKpis,
      };
    } catch (err) {
      console.error("[loader:workspace.index] Unhandled loader error:", err);
      return { session: null, activeStore: null, memberships: null, dashboardMetrics: null, workspaceKpis: null };
    }
  },
  component: WorkspaceDashboardPage,
});

export default function WorkspaceDashboardPage() {
  const { activeStore, dashboardMetrics } = ((Route.useLoaderData?.() as any) || {});
  const semantics = getNicheSemantics(activeStore);
  const unifiedNicheId = resolveUnifiedNicheId(activeStore);

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [metricsPeriod, setMetricsPeriod] = useState<string>("today");
  const [isOpenNow, setIsOpenNow] = useState(() => {
    const pauseUntil = activeStore?.settings?.emergency_pause_until;
    if (!pauseUntil) return true;
    return new Date(pauseUntil).getTime() <= Date.now();
  });
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  const operationalStatusCopy = (() => {
    if (semantics.nicheId === "tourism" || unifiedNicheId === "tourism") {
      return {
        openLabel: "Agência Aberta",
        pausedLabel: "Agência Pausada",
        reopenedToast: "Agência reaberta! Recebimento de solicitações ativo.",
        pausedToast: "Agência pausada por 60 min! Novas solicitações pausadas temporariamente.",
        errorToast: "Erro ao alterar status operacional da agência.",
      };
    }
    if (
      unifiedNicheId === "healthcare" ||
      unifiedNicheId === "dental" ||
      unifiedNicheId === "psychology" ||
      unifiedNicheId === "aesthetics_clinic"
    ) {
      return {
        openLabel: "Clínica Aberta",
        pausedLabel: "Clínica Pausada",
        reopenedToast: "Clínica reaberta! Novos agendamentos ativos.",
        pausedToast: "Clínica pausada por 60 min! Novos agendamentos pausados temporariamente.",
        errorToast: "Erro ao alterar status operacional da clínica.",
      };
    }
    if (
      unifiedNicheId === "beauty_salon" ||
      unifiedNicheId === "barbershop" ||
      semantics.nicheId === "services"
    ) {
      return {
        openLabel: "Agenda Aberta",
        pausedLabel: "Agenda Pausada",
        reopenedToast: "Agenda reaberta! Novos horários disponíveis.",
        pausedToast: "Agenda pausada por 60 min! Novos horários pausados temporariamente.",
        errorToast: "Erro ao alterar status da agenda.",
      };
    }
    if (
      semantics.nicheId === "legal" ||
      semantics.nicheId === "real_estate" ||
      unifiedNicheId === "accounting"
    ) {
      return {
        openLabel: "Atendimento Ativo",
        pausedLabel: "Atendimento Pausado",
        reopenedToast: "Atendimento reativado com sucesso.",
        pausedToast: "Atendimento pausado por 60 min.",
        errorToast: "Erro ao alterar status de atendimento.",
      };
    }
    if (semantics.nicheId === "gastronomy") {
      return {
        openLabel: "Restaurante Aberto",
        pausedLabel: "Restaurante Pausado",
        reopenedToast: "Restaurante reaberto! Recebimento de pedidos ativo.",
        pausedToast: "Restaurante pausado por 60 min! Novos pedidos bloqueados temporariamente.",
        errorToast: "Erro ao alterar status operacional do restaurante.",
      };
    }
    return {
      openLabel: "Operação Ativa",
      pausedLabel: "Operação Pausada",
      reopenedToast: "Operação reativada! Novos pedidos ativos.",
      pausedToast: "Operação pausada por 60 min! Novos pedidos bloqueados temporariamente.",
      errorToast: "Erro ao alterar status operacional.",
    };
  })();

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
        nextState ? operationalStatusCopy.reopenedToast : operationalStatusCopy.pausedToast,
      );
    } catch (err: any) {
      toast.error(err.message || operationalStatusCopy.errorToast);
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const criticalStockCount = dashboardMetrics?.criticalStockCount || 0;
  const recentActivities = dashboardMetrics?.recentActivities || [];

  // Mapeia os atalhos de canais e vitrine de forma estritamente contextual por nicho
  const getContextualChannelLinks = () => {
    if (unifiedNicheId === "automotive" || semantics.nicheId === "tech_repair") {
      return [
        { label: "Ordens de Serviço", path: "/workspace/ordens-servico", icon: Wrench },
        { label: "Peças & Itens", path: "/workspace/catalogo/produtos", icon: Package },
        { label: "Orçamentos", path: "/workspace/orcamentos", icon: FileText },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (semantics.nicheId === "vehicles") {
      return [
        { label: "Veículos", path: "/workspace/catalogo/produtos", icon: CarFront },
        { label: "Propostas", path: "/workspace/orcamentos", icon: FileText },
        { label: "Funil CRM", path: "/workspace/crm", icon: Layers },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (unifiedNicheId === "accounting") {
      return [
        { label: "Ordens de Serviço", path: "/workspace/ordens-servico", icon: Wrench },
        { label: "Honorários", path: "/workspace/orcamentos", icon: FileText },
        { label: "Financeiro", path: "/workspace/financeiro/caixa", icon: DollarSign },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (unifiedNicheId === "beauty_salon" || unifiedNicheId === "barbershop" || unifiedNicheId === "aesthetics_clinic") {
      return [
        { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
        { label: "Profissionais", path: "/workspace/agenda/recursos", icon: Users },
        { label: "Serviços", path: "/workspace/agenda/servicos", icon: Layers },
        { label: "Caixa PDV", path: "/workspace/pdv", icon: CreditCard },
        { label: "Pacotes", path: "/workspace/pacotes", icon: Ticket },
      ];
    }
    if (unifiedNicheId === "healthcare" || unifiedNicheId === "dental" || unifiedNicheId === "psychology") {
      return [
        { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
        { label: "Procedimentos", path: "/workspace/agenda/servicos", icon: Layers },
        { label: "Pacientes", path: "/workspace/clientes", icon: Users },
        { label: "Financeiro", path: "/workspace/financeiro/caixa", icon: DollarSign },
      ];
    }

    switch (semantics.nicheId) {
      case "tourism":
        return [
          { label: "Excursões", path: "/workspace/turismo/grupos", icon: Bus },
          { label: "Frota", path: "/workspace/turismo/frota", icon: Bus },
          { label: "Cotações", path: "/workspace/turismo/cotacoes", icon: Plane },
          { label: "Propostas", path: "/workspace/turismo/propostas", icon: FileSpreadsheet },
          { label: "Contratos", path: "/workspace/turismo/contratos", icon: FileText },
        ];
      case "gastronomy":
        return [
          { label: "Cozinha", path: "/workspace/pdv/cozinha", icon: ChefHat },
          { label: "Mesas e Comandas", path: "/workspace/pdv/comandas", icon: UtensilsCrossed },
          { label: "Caixa", path: "/workspace/pdv", icon: CreditCard },
          { label: "Relatórios", path: "/workspace/relatorios/gastronomia", icon: BarChart3 },
          { label: "Delivery", path: "/workspace/pedidos", icon: Store },
        ];
      case "services":
        return [
          { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
          { label: "Serviços", path: "/workspace/agenda/servicos", icon: Layers },
          { label: "Pacotes", path: "/workspace/pacotes", icon: Ticket },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
        ];
      case "legal":
      case "law_firm":
        return [
          { label: "Processos", path: "/workspace/advocacia", icon: Scale },
          { label: "Audiências", path: "/workspace/agenda", icon: Calendar },
          { label: "Honorários", path: "/workspace/orcamentos", icon: FileText },
        ];
      case "real_estate":
        return [
          { label: "Imóveis", path: "/workspace/catalogo/produtos", icon: Building2 },
          { label: "Vistorias", path: "/workspace/imoveis/manutencoes", icon: Wrench },
          { label: "Propostas", path: "/workspace/orcamentos", icon: FileText },
        ];
      case "jobs":
      case "organizations":
        return [
          { label: "Candidaturas", path: "/workspace/empregos/candidatos", icon: Briefcase },
          { label: "Talentos", path: "/workspace/clientes", icon: Users },
          { label: "Carreiras", path: "/workspace/marketing/vitrine", icon: Megaphone },
        ];
      case "education":
        return [
          { label: "Aulas", path: "/workspace/agenda", icon: Calendar },
          { label: "Cursos", path: "/workspace/agenda/servicos", icon: GraduationCap },
          { label: "Alunos", path: "/workspace/clientes", icon: Users },
        ];
      case "events":
        return [
          { label: "Eventos", path: "/workspace/eventos", icon: Ticket },
          { label: "Divulgação", path: "/workspace/marketing/banners", icon: Megaphone },
          { label: "Ingressos", path: "/workspace/financeiro/pagamentos", icon: DollarSign },
        ];
      case "vehicles":
      case "automotive":
        return [
          { label: "Veículos", path: "/workspace/catalogo/produtos", icon: CarFront },
          { label: "Ordens de Serviço", path: "/workspace/ordens-servico", icon: Wrench },
          { label: "Propostas", path: "/workspace/orcamentos", icon: FileText },
          { label: "Leads", path: "/workspace/clientes", icon: Users },
        ];
      case "pet":
      case "vet_petshop":
        return [
          { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
          { label: "Procedimentos", path: "/workspace/agenda/servicos", icon: Layers },
          { label: "Produtos", path: "/workspace/catalogo/produtos", icon: Package },
        ];
      case "pharmacy":
      case "market_perishables":
        return [
          { label: "Caixa", path: "/workspace/pdv", icon: CreditCard },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
          { label: "Catálogo", path: "/workspace/catalogo/produtos", icon: Package },
        ];
      case "retail":
      default:
        return [
          { label: "Banners", path: "/workspace/marketing/banners", icon: Megaphone },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
          { label: "Catálogo", path: "/workspace/catalogo/produtos", icon: Package },
        ];
    }
  };

  const channelLinks = getContextualChannelLinks();

  const getOrdersDestination = () => {
    if (
      unifiedNicheId === "automotive" ||
      unifiedNicheId === "accounting" ||
      semantics.nicheId === "vehicles" ||
      semantics.nicheId === "tech_repair"
    ) {
      return "/workspace/ordens-servico";
    }
    if (semantics.nicheId === "gastronomy") return "/workspace/pedidos";
    if (semantics.nicheId === "tourism") return "/workspace/turismo/cotacoes";
    if (semantics.nicheId === "legal") return "/workspace/advocacia";
    if (semantics.nicheId === "jobs") return "/workspace/empregos/candidatos";
    return "/workspace/pedidos";
  };

  const getCatalogCardDetails = () => {
    if (semantics.nicheId === "gastronomy") {
      return {
        path: "/workspace/catalogo/produtos",
        subtitle: "Cardápio Ativo",
      };
    }
    if (semantics.nicheId === "tourism") {
      return {
        path: "/workspace/turismo/propostas",
        subtitle: "Disponibilidade Ativa",
      };
    }
    if (semantics.nicheId === "services") {
      return {
        path: "/workspace/agenda/servicos",
        subtitle: "Grade Disponível",
      };
    }
    if (semantics.nicheId === "legal") {
      return {
        path: "/workspace/advocacia",
        subtitle: "Prazos em Dia",
      };
    }
    if (semantics.nicheId === "jobs") {
      return {
        path: "/workspace/empregos/candidatos",
        subtitle: "Vagas Publicadas",
      };
    }
    return {
      path: "/workspace/catalogo/produtos",
      subtitle: criticalStockCount === 0 ? "Estoque Regular" : `${criticalStockCount} item(ns) com baixo estoque`,
    };
  };

  const catalogDetails = getCatalogCardDetails();
  const subStatus = activeStore?.subscription_status || activeStore?.settings?.subscription_status;
  const isExemptFromBillingBanner = isStorePlanExempt(activeStore?.store || activeStore);

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-6 animate-in fade-in duration-200">
      {!isExemptFromBillingBanner && (subStatus === "past_due" || subStatus === "trialing") && (
        <div className="rounded-lg border border-border bg-card p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-foreground">
            {subStatus === "past_due" ? (
              <span className="font-semibold text-destructive">
                Assinatura com fatura pendente. Regularize para evitar bloqueio operacional.
              </span>
            ) : (
              <span>
                Período de avaliação ativo
                {activeStore?.trial_ends_at
                  ? ` até ${new Date(activeStore.trial_ends_at).toLocaleDateString("pt-BR")}`
                  : ""}
                . Ative seu plano para manter os módulos liberados.
              </span>
            )}
          </div>
          <Button asChild size="sm" variant="outline" className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs shrink-0">
            <Link to="/workspace/configuracoes/planos">Gerenciar Plano</Link>
          </Button>
        </div>
      )}
      {/* ── 1. Top Header com Identificação do Negócio ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-card min-w-0">
        <div className="space-y-1 min-w-0 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-muted-foreground/80 truncate">
              {activeStore?.name || "Meu Espaço"}
            </span>
            <Badge variant="outline" className="text-xs py-0 px-2 bg-muted font-semibold shrink-0">
              {semantics.name}
            </Badge>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Visão Geral
          </h1>
        </div>

        {/* Quick Top Actions Contextuais */}
        <div className="waesy-tab-strip items-center gap-2 min-w-0 max-w-full">
          {/* Chave de Operação Instantânea Dinâmica por Nicho */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleToggleStoreStatus}
            disabled={isTogglingStatus}
            className="inline-flex items-center gap-2 px-3 rounded-lg text-xs font-semibold text-foreground h-11 min-h-11 shrink-0 whitespace-nowrap"
            title="Status Operacional"
          >
            {isTogglingStatus ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <span className={`size-2 rounded-full ${isOpenNow ? "bg-success" : "bg-destructive"}`} />
            )}
            <span>
              {isOpenNow ? operationalStatusCopy.openLabel : operationalStatusCopy.pausedLabel}
            </span>
          </Button>

          {/* Botão de Divulgação & QR Code */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsShareModalOpen(true)}
            className="rounded-lg text-xs font-semibold gap-2 cursor-pointer border-border/40 hover:bg-muted/50 h-11 min-h-11 shrink-0 whitespace-nowrap"
          >
            <QrCode className="size-3.5 text-primary" />
            <span>Divulgar</span>
          </Button>

          {activeStore?.slug && (
            <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-semibold gap-2 border-border/40 hover:bg-muted/50 h-11 min-h-11 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/app/$slug" params={{ slug: activeStore.slug }} target="_blank" rel="noopener noreferrer">
                <Store className="size-3.5 text-primary" />
                <span>Abrir App</span>
                <ArrowUpRight className="size-3 text-muted-foreground" />
              </Link>
            </Button>
          )}

          <Button asChild size="sm" variant="ghost" className="rounded-lg text-xs font-semibold gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/50 h-11 min-h-11 shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring">
            <Link to="/workspace/configuracoes/pwa" search={{ tab: undefined }}>
              <Layers className="size-3.5" />
              <span>Editar App</span>
            </Link>
          </Button>

          {/* Ação Primária Única da Tela */}
          {semantics.primaryQuickAction ? (
            <Button asChild size="sm" className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground shadow-none h-11 min-h-11 px-4 shrink-0 whitespace-nowrap">
              <Link to={semantics.primaryQuickAction.path as any}>
                {semantics.primaryQuickAction.label}
              </Link>
            </Button>
          ) : (
            <Button asChild size="sm" className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground shadow-none h-11 min-h-11 px-4 shrink-0 whitespace-nowrap">
              <Link to="/workspace/pdv">
                PDV
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* ── 2. Bento Grid Operacional de Alta Performance (12 Colunas) ── */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-4 lg:gap-5 items-stretch">
        {/* Herói de Faturamento do Mês (7/8 cols no Desktop, 12 cols no Mobile) */}
        <div className="col-span-12 lg:col-span-7 xl:col-span-8 p-5 sm:p-6 rounded-2xl bg-card flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                Faturamento da Operação
              </span>
              <SegmentedControl
                options={[
                  { id: "today", label: "Hoje" },
                  { id: "7d", label: "7 Dias" },
                  { id: "30d", label: "30 Dias" },
                  { id: "month", label: "Mês Atual" },
                ]}
                value={metricsPeriod}
                onChange={setMetricsPeriod}
                size="sm"
              />
            </div>
            <div className="space-y-1">
              <div className="text-3xl sm:text-4xl lg:text-5xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {metricsPeriod === "today"
                  ? formatMoney(dashboardMetrics?.salesTodayCents || 0)
                  : formatMoney(dashboardMetrics?.salesMonthCents || 0)}
              </div>
              {dashboardMetrics?.growthPercentage != null && (
                <div className={`inline-flex items-center gap-2 text-xs font-semibold font-mono tabular-nums ${
                  dashboardMetrics.growthPercentage >= 0 ? "text-success-strong" : "text-destructive"
                }`}>
                  {dashboardMetrics.growthPercentage >= 0 ? (
                    <TrendingUp className="size-3.5" />
                  ) : (
                    <TrendingDown className="size-3.5" />
                  )}
                  <span>
                    {dashboardMetrics.growthPercentage >= 0 ? `+${dashboardMetrics.growthPercentage}%` : `${dashboardMetrics.growthPercentage}%`} vs período anterior
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-border/40">
            <Button asChild variant="secondary" size="sm" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold">
              <Link to="/workspace/financeiro/caixa">
                Fluxo de Caixa
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold">
              <Link to={catalogDetails.path as any}>
                {semantics.catalogTitle}
              </Link>
            </Button>
          </div>
        </div>

        {/* 4 Métricas Táticas Integradas com StatTile Canônico (5/4 cols no Desktop, 12 cols no Mobile) */}
        <div className="col-span-12 lg:col-span-5 xl:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3 h-full">
          <Link
            to={getOrdersDestination() as any}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StatTile
              label={semantics.ordersLabel}
              value={`${dashboardMetrics?.ordersTodayCount || 0} hoje`}
              sublabel={dashboardMetrics?.ordersMonthCount ? `${dashboardMetrics.ordersMonthCount} no mês` : "Operação ativa"}
              trend="up"
              className="h-full hover:border-border transition-colors"
            />
          </Link>

          <Link
            to="/workspace/clientes"
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StatTile
              label={semantics.customerLabel}
              value={`+${dashboardMetrics?.newCustomers30d ?? 0}`}
              sublabel="Novos no mês"
              trend="up"
              className="h-full hover:border-border transition-colors"
            />
          </Link>

          <Link
            to="/workspace/financeiro/caixa"
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StatTile
              label="Vendas Hoje"
              value={formatMoney(dashboardMetrics?.salesTodayCents || 0)}
              sublabel="Receita diária"
              trend={dashboardMetrics?.salesTodayCents ? "up" : "neutral"}
              className="h-full hover:border-border transition-colors"
            />
          </Link>

          <Link
            to={catalogDetails.path as any}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StatTile
              label={semantics.stockLabel || semantics.catalogTitle}
              value={criticalStockCount > 0 ? `${criticalStockCount} alertas` : "Regular"}
              sublabel={catalogDetails.subtitle}
              trend={criticalStockCount > 0 ? "down" : "neutral"}
              trendValue={criticalStockCount > 0 ? "Atenção" : "OK"}
              className="h-full hover:border-border transition-colors"
            />
          </Link>
        </div>
      </div>

      {/* ── 3. Calendário Sazonal & Inteligência Comercial ── */}
      <SeasonalMarketingCalendarWidget
        cityName={activeStore?.city}
        stateCode={activeStore?.state}
        sector={semantics.nicheId}
      />

      {/* ── 4. Matriz Bilateral: Atividades Reais & Vitrine / Canais Contextuais ── */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-4 lg:gap-5 items-stretch">
        {/* Atividades Recentes do Banco de Dados (8 cols no Desktop, 12 cols no Mobile) */}
        <Card className="col-span-12 lg:col-span-8 p-5 bg-card rounded-2xl flex flex-col justify-between h-full space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-muted-foreground" />
                <h3 className="font-bold text-sm text-foreground">Atividades</h3>
              </div>
              <Link to={getOrdersDestination() as any} className="text-xs text-foreground font-semibold hover:underline">
                Ver todos os registros
              </Link>
            </div>

            {recentActivities.length === 0 ? (
              <div className="py-8 text-center space-y-1 rounded-2xl bg-muted/40">
                <Clock className="size-6 text-muted-foreground/40 mx-auto mb-1" />
                <p className="text-xs font-semibold text-muted-foreground">Nenhuma atividade recente</p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentActivities.map((act: any) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-muted/40 text-xs hover:bg-muted/70 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center shrink-0">
                        <CheckCircle2 className="size-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-foreground">{act.title}</p>
                        <p className="text-muted-foreground text-xs">{act.subtitle}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-mono tabular-nums text-muted-foreground block">{act.timeDisplay}</span>
                      {act.totalCents != null && (
                        <span className="text-xs font-bold font-mono tabular-nums text-foreground">{formatMoney(act.totalCents)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Vitrine & Ferramentas Contextuais da Empresa (4 cols no Desktop, 12 cols no Mobile) */}
        <Card className="col-span-12 lg:col-span-4 p-5 bg-card rounded-2xl flex flex-col justify-between h-full space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Megaphone className="size-4 text-muted-foreground" />
                <h3 className="font-bold text-sm text-foreground">Canais</h3>
              </div>
              <Badge variant="secondary" className="text-xs">Ativo</Badge>
            </div>

            <div className="space-y-2 pt-1">
              {channelLinks.map((link, idx) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={idx}
                    to={link.path as any}
                    className="flex items-center justify-between p-3 rounded-xl bg-muted/40 hover:bg-muted text-xs font-medium transition-colors group h-11 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="size-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                      <span className="text-foreground">{link.label}</span>
                    </div>
                    <ArrowUpRight className="size-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
                  </Link>
                );
              })}
            </div>
          </div>
        </Card>
      </div>

      {/* ── 5. Departamentos Corporativos Universais (Visão 360° da Empresa) ── */}
      <div className="p-5 rounded-2xl bg-card space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Layers className="size-4 text-muted-foreground" />
            <span>Departamentos</span>
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
          {/* 1. App Oficial & Marca */}
          <Link
            to="/workspace/configuracoes/pwa"
            search={{ tab: undefined }}
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              <Megaphone className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">App Oficial</p>
              <p className="text-xs text-muted-foreground">Marca e Catálogo</p>
            </div>
          </Link>

          {/* 2. Comercial & Vendas */}
          <Link
            to={getOrdersDestination()}
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              <ShoppingBag className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">
                {unifiedNicheId === "automotive" || unifiedNicheId === "accounting" || semantics.nicheId === "vehicles" || semantics.nicheId === "tech_repair"
                  ? "Operação & OS"
                  : semantics.nicheId === "tourism"
                  ? "Comercial"
                  : "Vendas"}
              </p>
              <p className="text-xs text-muted-foreground">
                {unifiedNicheId === "automotive" || unifiedNicheId === "accounting" || semantics.nicheId === "vehicles" || semantics.nicheId === "tech_repair"
                  ? "Ordens de Serviço"
                  : semantics.nicheId === "tourism"
                  ? "Funil & CRM"
                  : "Pedidos & PDV"}
              </p>
            </div>
          </Link>

          {/* 3. Financeiro & Caixa */}
          <Link
            to="/workspace/financeiro/caixa"
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              <DollarSign className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">Financeiro</p>
              <p className="text-xs text-muted-foreground">Caixa e Docs</p>
            </div>
          </Link>

          {/* 4. RH & Equipe */}
          <Link
            to="/workspace/configuracoes/equipe"
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              <Users className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">Equipe</p>
              <p className="text-xs text-muted-foreground">RH e Acessos</p>
            </div>
          </Link>

          {/* 5. Operação Vertical */}
          <Link
            to={semantics.nicheId === "tourism" ? "/workspace/turismo/viagens" : "/workspace/estoque"}
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              {semantics.nicheId === "tourism" ? <Plane className="size-4" /> : <Package className="size-4" />}
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">
                {semantics.nicheId === "tourism" ? "Viagens" : "Logística"}
              </p>
              <p className="text-xs text-muted-foreground">
                {semantics.nicheId === "tourism" ? "Embarques" : "Estoque"}
              </p>
            </div>
          </Link>

          {/* 6. Configurações */}
          <Link
            to="/workspace/configuracoes"
            className="p-4 rounded-2xl bg-muted/40 hover:bg-muted transition-colors text-left group flex flex-col justify-between min-h-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="size-9 rounded-xl bg-card text-foreground flex items-center justify-center mb-3">
              <Store className="size-4" />
            </div>
            <div>
              <p className="font-semibold text-xs text-foreground">Configurações</p>
              <p className="text-xs text-muted-foreground">Empresa</p>
            </div>
          </Link>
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
