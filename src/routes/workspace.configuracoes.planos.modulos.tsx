import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/commerce/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/state/states";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getStorePlanOverview } from "@/services/store-modules.functions";
import { formatMoney } from "@/lib/money";
import { SubscriptionModuleNav } from "@/components/workspace/billing/SubscriptionModuleNav";
import { SubscriptionPendingBanner, type PendingUpgradeInfo } from "@/components/workspace/billing/SubscriptionPendingBanner";
import { SubscriptionPaymentModal } from "@/components/workspace/billing/SubscriptionPaymentModal";
import { useSubscriptionActions } from "@/components/workspace/billing/use-subscription-actions";

export const Route = createFileRoute("/workspace/configuracoes/planos/modulos")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Módulos e Add-ons | Workspace Waesy" }] }),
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
        error: err instanceof Error ? err.message : "Erro ao carregar módulos.",
      };
    }
  },
  component: WorkspaceModulosPage,
});

function WorkspaceModulosPage() {
  const { overview: initialOverview, error } = Route.useLoaderData() as {
    overview: Awaited<ReturnType<typeof getStorePlanOverview>> | null;
    error: string | null;
  };

  const storeId = initialOverview?.store?.id || "";
  const billingCycle = ((initialOverview?.store as any)?.billingCycle as "monthly" | "annual") || "monthly";
  const {
    checkoutBusyKey,
    cancellingUpgrade,
    paymentModal,
    setPaymentModal,
    handlePayExistingInvoice,
    handleStartCheckout,
    handleCancelPendingUpgrade,
  } = useSubscriptionActions(storeId, billingCycle);

  if (error || !initialOverview) {
    return (
      <div className="space-y-6 w-full px-0 sm:px-4 md:px-0">
        <PageHeader title="Módulos e Add-ons" />
        <ErrorState
          title="Não foi possível carregar os módulos"
          description={error || "Verifique sua conexão e tente novamente."}
        />
      </div>
    );
  }

  const { store, invoices, modules } = initialOverview;
  const openInvoices = (invoices || []).filter(
    (inv: any) => inv.status === "pending" || inv.status === "overdue",
  );
  const pendingUpgrade = (initialOverview as any)?.pendingPlanUpgrade as PendingUpgradeInfo | null | undefined;
  const primaryPendingInvoice =
    openInvoices.find((inv: any) => inv.id === pendingUpgrade?.invoice_id) || openInvoices[0] || null;

  const activeModules = modules.filter((m) => m.isActive);
  const availableAddons = modules.filter((m) => !m.isActive);

  return (
    <div className="space-y-6 w-full px-0 sm:px-4 md:px-0 pb-20">
      <PageHeader title="Módulos e Add-ons" />
      <SubscriptionModuleNav openInvoicesCount={openInvoices.length} />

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

      {/* Módulos Habilitados na Loja */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Check className="size-4 text-primary" />
          <h2 className="text-base font-bold text-foreground">Módulos Ativos na Loja</h2>
        </div>
        {activeModules.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Nenhum módulo adicional ativo"
            description="Você está no plano base. Contrate módulos avulsos abaixo ou faça upgrade de plano."
          />
        ) : (
          <div className="rounded-lg border border-border bg-card divide-y divide-border/60">
            {activeModules.map((mod) => (
              <div key={mod.id} className="p-4 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{mod.name}</span>
                    {mod.isIncludedInPlan ? (
                      <Badge variant="secondary" className="text-3xs bg-primary/10 text-primary border-primary/20">
                        Incluso no Plano
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-3xs border-success/40 text-success bg-success/10">
                        Add-on Ativo
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{mod.tagline}</p>
                </div>
                <Badge variant="secondary" className="text-2xs font-mono shrink-0">
                  Habilitado
                </Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add-ons Disponíveis para Contratação */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h2 className="text-base font-bold text-foreground">Add-ons Disponíveis</h2>
        </div>
        {availableAddons.length === 0 ? (
          <EmptyState
            icon={Check}
            title="Todos os módulos estão ativos"
            description="Sua loja já possui todos os módulos comerciais disponíveis habilitados."
          />
        ) : (
          <div className="rounded-lg border border-border bg-card divide-y divide-border/60">
            {availableAddons.map((mod) => (
              <div key={mod.id} className="p-4 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <span className="text-sm font-bold text-foreground block">{mod.name}</span>
                  <p className="text-xs text-muted-foreground">{mod.tagline}</p>
                  <p className="text-2xs font-mono text-muted-foreground">
                    {formatMoney(mod.monthlyPriceCents)}/mês avulso
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  disabled={checkoutBusyKey === `addon_${mod.id}` || store.isExempt}
                  onClick={() =>
                    handleStartCheckout({
                      targetType: "addon",
                      targetId: mod.id,
                      title: mod.name,
                    })
                  }
                  className="h-11 min-h-11 px-4 text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {checkoutBusyKey === `addon_${mod.id}` ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <span>Contratar</span>
                  )}
                </Button>
              </div>
            ))}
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
