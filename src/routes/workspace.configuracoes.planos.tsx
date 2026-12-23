import { createFileRoute, Link, Outlet, useChildMatches, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  Layers,
  Users,
  Smartphone,
  Receipt,
  ArrowRight,
  Package,
  Bot,
  QrCode,
  ShieldCheck,
  ShieldAlert,
  ArrowUpDown,
} from "lucide-react";
import { PageHeader } from "@/components/commerce/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ErrorState, EmptyState } from "@/components/state/states";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getStorePlanOverview } from "@/services/store-modules.functions";
import { formatMoney } from "@/lib/money";
import { SubscriptionModuleNav } from "@/components/workspace/billing/SubscriptionModuleNav";
import { SubscriptionPendingBanner, type PendingUpgradeInfo } from "@/components/workspace/billing/SubscriptionPendingBanner";
import { SubscriptionPaymentModal } from "@/components/workspace/billing/SubscriptionPaymentModal";
import { useSubscriptionActions } from "@/components/workspace/billing/use-subscription-actions";
import { formatBrDate, translateInvoiceStatus, translateSubscriptionStatus } from "@/components/workspace/billing/billing-utils";
import { evaluateStoreSubscriptionAccess } from "@/lib/billing/subscription-lifecycle";

type PlanosSearch = {
  invoice?: string;
  target?: string;
  upgrade?: string;
};

export const Route = createFileRoute("/workspace/configuracoes/planos")({
  validateSearch: (search: Record<string, unknown>): PlanosSearch => ({
    invoice: typeof search?.invoice === "string" ? search.invoice : undefined,
    target: typeof search?.target === "string" ? search.target : undefined,
    upgrade: typeof search?.upgrade === "string" ? search.upgrade : undefined,
  }),
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Plano e Módulos | Workspace Waesy" }] }),
  loader: async ({ context }) => {
    try {
      const storeSettings = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
      const storeId = (storeSettings as any)?.id || (storeSettings as any)?.store?.id;
      if (!storeId) {
        return { overview: null, error: "Loja ativa não encontrada." };
      }
      const overview = await getStorePlanOverview({ data: { storeId } });
      return { overview, error: null };
    } catch (err: unknown) {
      return {
        overview: null,
        error: err instanceof Error ? err.message : "Erro ao carregar plano e módulos.",
      };
    }
  },
  component: WorkspaceConfiguracoesPlanosPage,
});

function WorkspaceConfiguracoesPlanosPage() {
  const { overview: initialOverview, error } = Route.useLoaderData() as {
    overview: Awaited<ReturnType<typeof getStorePlanOverview>> | null;
    error: string | null;
  };
  const search = Route.useSearch();
  const router = useRouter();
  const childMatches = useChildMatches();
  const billingCycle = ((initialOverview?.store as any)?.billingCycle as "monthly" | "annual") || "monthly";
  const storeId = initialOverview?.store?.id || "";

  const {
    checkoutBusyKey,
    cancellingUpgrade,
    paymentModal,
    setPaymentModal,
    handlePayExistingInvoice,
    handleStartCheckout,
    handleCancelPendingUpgrade,
  } = useSubscriptionActions(storeId, billingCycle);

  const openInvoices = (initialOverview?.invoices || []).filter(
    (inv: any) => inv.status === "pending" || inv.status === "overdue",
  );
  const pendingUpgrade = (initialOverview as any)?.pendingPlanUpgrade as PendingUpgradeInfo | null | undefined;

  const primaryPendingInvoice =
    openInvoices.find((inv: any) => inv.id === search.invoice) ||
    openInvoices.find((inv: any) => inv.id === pendingUpgrade?.invoice_id) ||
    openInvoices[0] ||
    null;

  useEffect(() => {
    if (search.invoice && primaryPendingInvoice && !paymentModal.open) {
      void handlePayExistingInvoice(primaryPendingInvoice);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.invoice]);

  if (childMatches.length > 0) {
    return <Outlet />;
  }

  if (error || !initialOverview) {
    return (
      <div className="mx-auto max-w-2xl py-16 px-4">
        <ErrorState
          title="Plano Indisponível"
          description={error || "Não foi possível carregar as informações do plano desta loja."}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  const {
    store,
    plan,
    verticalPlan,
    usage,
    monthlyTotalCents,
    invoices,
    modules,
  } = initialOverview;
  const staffUnlimited = store.isExempt || usage.maxStaffUsers >= 999;
  const waUnlimited = store.isExempt || usage.maxWhatsAppInstances >= 999;
  const catalogUnlimited = store.isExempt || (usage.maxCatalogItems ?? 99999) >= 50000;
  const staffPct = staffUnlimited ? 0 : Math.min(100, Math.round((usage.staffCount / Math.max(1, usage.maxStaffUsers)) * 100));
  const waPct = waUnlimited ? 0 : Math.min(100, Math.round((usage.whatsAppInstancesCount / Math.max(1, usage.maxWhatsAppInstances)) * 100));
  const catalogPct = catalogUnlimited
    ? 0
    : Math.min(100, Math.round(((usage.catalogItemsCount || 0) / Math.max(1, usage.maxCatalogItems || 100)) * 100));
  const activeSystemName = verticalPlan?.name || store.planName || plan.name;
  const activeModulesCount = modules.filter((m) => m.isActive).length;
  const subscriptionAccess =
    (initialOverview as any)?.subscriptionAccess ||
    evaluateStoreSubscriptionAccess({
      is_platform_root: false,
      subscription_status: store.isExempt ? "exempt" : store.subscriptionStatus,
      trial_ends_at: store.trialEndsAt,
    });
  const overdueInvoicesCount = Number((initialOverview as any)?.overdueInvoicesCount || 0);
  const systemCardLabel = store.isExempt
    ? "Licença Master"
    : subscriptionAccess.isBlocked
      ? "Sistema Bloqueado"
      : subscriptionAccess.isGracePeriod
        ? "Em Carência"
        : subscriptionAccess.isTrial
          ? "Em Avaliação"
          : "Sistema Ativo";

  return (
    <div className="space-y-6 w-full px-0 sm:px-4 md:px-0 pb-20">
      <PageHeader
        title="Meu Plano"
        actions={
          <Button asChild variant="default" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Link to="/workspace/configuracoes/planos/escolher">
              <ArrowUpDown className="size-4" />
              <span>Trocar Plano</span>
            </Link>
          </Button>
        }
      />

      <SubscriptionModuleNav openInvoicesCount={openInvoices.length} />

      {!store.isExempt && subscriptionAccess.shouldShowBanner && (
        <section
          role="alert"
          aria-label="Status da assinatura"
          className={`rounded-lg border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            subscriptionAccess.bannerTone === "destructive"
              ? "border-destructive/50 bg-destructive/10"
              : "border-warning/50 bg-warning/10"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert
                className={`size-4 shrink-0 ${
                  subscriptionAccess.bannerTone === "destructive" ? "text-destructive" : "text-warning-strong"
                }`}
              />
              <h2 className="text-sm font-bold text-foreground">
                {subscriptionAccess.bannerTitle}
              </h2>
              <Badge variant={subscriptionAccess.badgeVariant} className="text-3xs font-mono uppercase">
                {subscriptionAccess.label}
              </Badge>
            </div>
            {(subscriptionAccess.bannerDescription || subscriptionAccess.reason) && (
              <p className="text-xs text-muted-foreground">
                {subscriptionAccess.bannerDescription || subscriptionAccess.reason}
              </p>
            )}
          </div>
          <Button
            asChild
            variant={subscriptionAccess.bannerTone === "destructive" ? "destructive" : "default"}
            className="h-11 min-h-11 px-5 text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link to={subscriptionAccess.ctaTo as any}>
              {subscriptionAccess.ctaLabel}
            </Link>
          </Button>
        </section>
      )}

      <SubscriptionPendingBanner
        pendingUpgrade={pendingUpgrade}
        primaryPendingInvoice={primaryPendingInvoice}
        isExempt={store.isExempt}
        checkoutBusyKey={checkoutBusyKey}
        cancellingUpgrade={cancellingUpgrade}
        onPayExistingInvoice={handlePayExistingInvoice}
        onStartTierCheckout={(tier) =>
          handleStartCheckout({
            targetType: "tier",
            targetId: tier,
            title: `Plano ${tier}`,
          })
        }
        onCancelPendingUpgrade={handleCancelPendingUpgrade}
      />

      {/* Resumo de Assinatura & Cotas Atuais */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          className={`rounded-lg border bg-card p-5 flex flex-col justify-between gap-3 ${
            subscriptionAccess.isBlocked ? "border-destructive/50" : "border-border"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold uppercase tracking-wider ${
                subscriptionAccess.isBlocked ? "text-destructive" : "text-muted-foreground"
              }`}
            >
              {systemCardLabel}
            </span>
            <Badge variant="secondary" className="font-mono text-2xs uppercase">
              {store.isExempt ? "Licença Master" : plan.name}
            </Badge>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-foreground break-words">{activeSystemName}</p>
            <div className="text-2xl font-bold font-mono text-foreground">
              {formatMoney(monthlyTotalCents)}
              <span className="text-xs font-normal text-muted-foreground">/mês</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge
              variant={store.isExempt ? "secondary" : subscriptionAccess.badgeVariant}
              className="text-3xs font-mono uppercase"
            >
              {store.isExempt
                ? "Licença Master"
                : subscriptionAccess.label || translateSubscriptionStatus(store.subscriptionStatus, store.isExempt)}
            </Badge>
            {store.trialEndsAt && subscriptionAccess.isTrial && (
              <span className={subscriptionAccess.isTrialExpired ? "text-destructive font-semibold" : ""}>
                {subscriptionAccess.isTrialExpired
                  ? `Expirou em ${formatBrDate(store.trialEndsAt)} (${subscriptionAccess.daysExpired}d)`
                  : `Trial até ${formatBrDate(store.trialEndsAt)}`}
              </span>
            )}
            {overdueInvoicesCount > 0 && (
              <span className="text-destructive font-semibold">
                {overdueInvoicesCount} fatura(s) vencida(s)
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Users className="size-3.5" />
              <span>Equipe</span>
            </span>
            <span className="text-xs font-mono font-bold text-foreground">
              {usage.staffCount} / {staffUnlimited ? "Ilimitado" : usage.maxStaffUsers}
            </span>
          </div>
          {!staffUnlimited && <Progress value={staffPct} className="h-2" />}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Colaboradores ativos</span>
            <Link to="/workspace/configuracoes/equipe" className="font-semibold text-primary inline-flex items-center gap-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
              <span>Gerenciar</span>
              <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Smartphone className="size-3.5" />
              <span>WhatsApp</span>
            </span>
            <span className="text-xs font-mono font-bold text-foreground">
              {usage.whatsAppInstancesCount} / {waUnlimited ? "Ilimitado" : usage.maxWhatsAppInstances}
            </span>
          </div>
          {!waUnlimited && <Progress value={waPct} className="h-2" />}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Canais conectados</span>
            <Link to="/workspace/atendimento/whatsapp" className="font-semibold text-primary inline-flex items-center gap-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
              <span>Canais</span>
              <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Package className="size-3.5" />
              <span>Catálogo & IA</span>
            </span>
            <span className="text-xs font-mono font-bold text-foreground">
              {usage.catalogItemsCount ?? 0} / {catalogUnlimited ? "Ilimitado" : usage.maxCatalogItems ?? 300}
            </span>
          </div>
          {!catalogUnlimited && <Progress value={catalogPct} className="h-2" />}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Bot className="size-3" />
              {(usage.maxMonthlyAiCalls ?? 1500).toLocaleString("pt-BR")} execuções IA/mês
            </span>
          </div>
        </div>
      </section>

      {/* Atalhos para Páginas Separadas */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/workspace/configuracoes/planos/escolher"
          className="rounded-lg border border-border bg-card p-5 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Layers className="size-4 text-primary" />
              <span>Escolher ou Trocar Plano</span>
            </div>
            <p className="text-xs text-muted-foreground">Compare planos e faça upgrade imediato.</p>
          </div>
          <ArrowRight className="size-4 text-muted-foreground shrink-0" />
        </Link>

        <Link
          to="/workspace/configuracoes/planos/modulos"
          className="rounded-lg border border-border bg-card p-5 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <ShieldCheck className="size-4 text-primary" />
              <span>Módulos & Add-ons ({activeModulesCount})</span>
            </div>
            <p className="text-xs text-muted-foreground">Veja recursos ativos e contrate extras.</p>
          </div>
          <ArrowRight className="size-4 text-muted-foreground shrink-0" />
        </Link>

        <Link
          to="/workspace/financeiro/faturas"
          className="rounded-lg border border-border bg-card p-5 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Receipt className="size-4 text-primary" />
              <span>Faturas & Cobrança ({openInvoices.length} em aberto)</span>
            </div>
            <p className="text-xs text-muted-foreground">Pague via Pix ou envie comprovantes.</p>
          </div>
          <ArrowRight className="size-4 text-muted-foreground shrink-0" />
        </Link>
      </section>

      {/* Faturas Recentes da Loja */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Faturas Recentes</h2>
          </div>
          <Link to="/workspace/financeiro/faturas" className="text-xs font-semibold text-primary hover:underline">
            Ver todas as faturas
          </Link>
        </div>

        {invoices.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="Nenhuma fatura emitida"
            description="As faturas mensais de assinatura e add-ons desta loja aparecerão aqui."
          />
        ) : (
          <div className="rounded-lg border border-border bg-card overflow-x-auto table-scroll-area">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 text-muted-foreground uppercase text-3xs font-semibold border-b border-border/60">
                <tr>
                  <th className="p-3">Descrição</th>
                  <th className="p-3">Vencimento</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {invoices.slice(0, 5).map((inv: any) => {
                  const isOpen = inv.status === "pending" || inv.status === "overdue";
                  const statusInfo = translateInvoiceStatus(inv.status);
                  return (
                    <tr key={inv.id}>
                      <td className="p-3 font-medium text-foreground">{inv.description}</td>
                      <td className="p-3 font-mono text-muted-foreground">{formatBrDate(inv.due_date)}</td>
                      <td className="p-3">
                        <Badge variant={statusInfo.variant} className="text-3xs uppercase font-mono">
                          {statusInfo.label}
                        </Badge>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-foreground">
                        {formatMoney(Number(inv.amount_cents || 0))}
                      </td>
                      <td className="p-3 text-right">
                        {isOpen ? (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={checkoutBusyKey === `inv_${inv.id}`}
                            onClick={() => handlePayExistingInvoice(inv)}
                            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <QrCode className="size-3.5" />
                            <span>Pagar</span>
                          </Button>
                        ) : (
                          <span className="text-2xs text-muted-foreground font-mono">Quitada</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SubscriptionPaymentModal
        modal={paymentModal}
        onOpenChange={(open) => setPaymentModal((prev) => ({ ...prev, open }))}
      />
    </div>
  );
}
