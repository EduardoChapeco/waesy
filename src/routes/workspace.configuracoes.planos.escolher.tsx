import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, CreditCard, Layers, Loader2 } from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/state/states";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getStorePlanOverview } from "@/services/store-modules.functions";
import { getStorePlanPricing } from "@/lib/architecture/module-plan-governance";
import { formatMoney } from "@/lib/money";
import { SubscriptionModuleNav } from "@/components/workspace/billing/SubscriptionModuleNav";
import { SubscriptionPendingBanner, type PendingUpgradeInfo } from "@/components/workspace/billing/SubscriptionPendingBanner";
import { SubscriptionPaymentModal } from "@/components/workspace/billing/SubscriptionPaymentModal";
import { useSubscriptionActions } from "@/components/workspace/billing/use-subscription-actions";

export const Route = createFileRoute("/workspace/configuracoes/planos/escolher")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({ meta: [{ title: "Escolher Plano | Workspace Waesy" }] }),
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
        error: err instanceof Error ? err.message : "Erro ao carregar planos.",
      };
    }
  },
  component: WorkspaceEscolherPlanoPage,
});

function WorkspaceEscolherPlanoPage() {
  const { overview: initialOverview, error } = Route.useLoaderData() as {
    overview: Awaited<ReturnType<typeof getStorePlanOverview>> | null;
    error: string | null;
  };
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(
    ((initialOverview?.store as any)?.billingCycle as "monthly" | "annual") || "monthly",
  );
  const [activeTab, setActiveTab] = useState<"all" | "plataforma" | "vertical">("all");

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

  if (error || !initialOverview) {
    return (
      <div className="space-y-6 w-full px-0 sm:px-4 md:px-0">
        <WorkspaceCanonicalToolbar title="Escolher Plano" />
        <ErrorState
          title="Não foi possível carregar os planos"
          description={error || "Verifique sua conexão e tente novamente."}
        />
      </div>
    );
  }

  const {
    store,
    verticalPlan,
    invoices,
    availablePlans,
    availableVerticalPlans = [],
  } = initialOverview;

  const openInvoices = (invoices || []).filter(
    (inv: any) => inv.status === "pending" || inv.status === "overdue",
  );
  const pendingUpgrade = (initialOverview as any)?.pendingPlanUpgrade as PendingUpgradeInfo | null | undefined;
  const primaryPendingInvoice =
    openInvoices.find((inv: any) => inv.id === pendingUpgrade?.invoice_id) || openInvoices[0] || null;

  return (
    <div className="space-y-5 w-full">
      <SubscriptionModuleNav openInvoicesCount={openInvoices.length} />
      <WorkspaceCanonicalToolbar
        tabs={[
          {
            id: "all",
            label: "Todos",
            icon: Layers,
            count: availablePlans.length + availableVerticalPlans.length,
          },
          { id: "plataforma", label: "Plataforma", count: availablePlans.length },
          ...(availableVerticalPlans.length > 0
            ? [{ id: "vertical", label: "Sistema da Vertical", count: availableVerticalPlans.length }]
            : []),
        ]}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as "all" | "plataforma" | "vertical")}
        filterSlot={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={billingCycle === "monthly" ? "secondary" : "outline"}
              onClick={() => setBillingCycle("monthly")}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Mensal
            </Button>
            <Button
              type="button"
              variant={billingCycle === "annual" ? "secondary" : "outline"}
              onClick={() => setBillingCycle("annual")}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Anual (até 50% OFF)
            </Button>
          </div>
        }
      />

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

      {/* Planos da Plataforma */}
      {(activeTab === "all" || activeTab === "plataforma") && (
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-primary" />
          <h2 className="text-base font-bold text-foreground">Planos da Plataforma</h2>
        </div>

        {availablePlans.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="Nenhum plano disponível"
            description="Não há planos da plataforma disponíveis para contratação no momento."
          />
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {availablePlans.map((tierDef) => {
            const isCurrent = tierDef.tier === store.tier && !store.verticalSku;
            const isPendingTarget = pendingUpgrade?.target_tier === tierDef.tier;
            const pricing = getStorePlanPricing(tierDef.tier, billingCycle);
            const displayPriceCents = pricing.effectiveMonthlyPriceCents;
            const isBusy = checkoutBusyKey === `tier_${tierDef.tier}`;

            return (
              <div
                key={tierDef.tier}
                className={`rounded-lg border p-5 flex flex-col justify-between gap-4 bg-card ${
                  isCurrent
                    ? "border-primary ring-1 ring-primary/30"
                    : isPendingTarget
                      ? "border-primary/60"
                      : "border-border"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{tierDef.name}</h3>
                    {isCurrent ? (
                      <Badge variant="secondary" className="text-3xs font-mono uppercase">
                        Atual
                      </Badge>
                    ) : isPendingTarget ? (
                      <Badge variant="outline" className="text-3xs font-mono uppercase">
                        Pendente
                      </Badge>
                    ) : tierDef.badgeLabel ? (
                      <Badge variant="outline" className="text-3xs font-semibold">
                        {tierDef.badgeLabel}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{tierDef.tagline}</p>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold font-mono text-foreground">
                      {formatMoney(displayPriceCents)}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">/mês</span>
                    {billingCycle === "annual" && pricing.discountPercent > 0 && (
                      <span className="text-xs text-muted-foreground line-through font-mono">
                        {formatMoney(pricing.monthlyPriceCents)}
                      </span>
                    )}
                  </div>
                  <ul className="space-y-2 text-xs text-muted-foreground pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>
                        {tierDef.maxStaffUsers >= 999
                          ? "Equipe ilimitada"
                          : `Até ${tierDef.maxStaffUsers} membro(s)`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>{tierDef.maxWhatsAppInstances} instância(s) WhatsApp</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>{tierDef.allowsCustomDomain ? "Domínio próprio incluso" : "App Waesy incluso"}</span>
                    </li>
                  </ul>
                </div>

                <div className="pt-3 border-t border-border/60">
                  {isCurrent ? (
                    <span className="h-11 inline-flex items-center gap-2 text-xs font-semibold text-primary">
                      <Check className="size-4" />
                      <span>Plano ativo</span>
                    </span>
                  ) : isPendingTarget && primaryPendingInvoice ? (
                    <Button
                      type="button"
                      variant="default"
                      disabled={checkoutBusyKey === `inv_${primaryPendingInvoice.id}`}
                      onClick={() => handlePayExistingInvoice(primaryPendingInvoice)}
                      className="w-full h-11 min-h-11 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CreditCard className="size-4" />
                      <span>Pagar Fatura Pix</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant={tierDef.tier === "enterprise" ? "default" : "outline"}
                      disabled={isBusy || store.isExempt}
                      onClick={() =>
                        handleStartCheckout({
                          targetType: "tier",
                          targetId: tierDef.tier,
                          title: `Plano ${tierDef.name}`,
                        })
                      }
                      className="w-full h-11 min-h-11 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isBusy ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <CreditCard className="size-4" />
                      )}
                      <span>
                        {tierDef.monthlyPriceCents === 0 ? "Mudar para Gratuito" : `Selecionar ${tierDef.name}`}
                      </span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>
      )}

      {/* Sistema da Vertical */}
      {(activeTab === "all" || activeTab === "vertical") && availableVerticalPlans.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Sistema da Vertical</h2>
          </div>

          <div className={`grid grid-cols-1 ${availableVerticalPlans.length > 1 ? "md:grid-cols-2" : ""} gap-4`}>
            {availableVerticalPlans.map((vp: any) => {
              const isCurrentVertical = Boolean(
                !store.isExempt &&
                  store.tier !== "free" &&
                  verticalPlan &&
                  (store.verticalSku === vp.sku || verticalPlan.sku === vp.sku),
              );
              const displayPriceCents =
                billingCycle === "annual"
                  ? Math.round((vp.annualPriceCents || vp.monthlyPriceCents * 12) / 12)
                  : vp.monthlyPriceCents;
              const isBusy = checkoutBusyKey === `vertical_${vp.sku}`;

              return (
                <div
                  key={vp.sku}
                  className={`rounded-lg border p-5 flex flex-col justify-between gap-4 bg-card ${
                    isCurrentVertical ? "border-primary ring-1 ring-primary/30" : "border-border"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">{vp.name}</h3>
                      {isCurrentVertical ? (
                        <Badge variant="secondary" className="text-3xs font-mono uppercase">
                          Plano Atual
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-3xs font-mono uppercase">
                          Sistema Especializado
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{vp.tagline}</p>
                    <div className="pt-1">
                      <div className="text-2xl font-bold font-mono text-foreground">
                        {formatMoney(displayPriceCents)}
                        <span className="text-xs font-normal text-muted-foreground">/mês</span>
                      </div>
                      {billingCycle === "annual" && (
                        <p className="text-2xs text-muted-foreground">
                          Cobrado anualmente ({formatMoney(vp.annualPriceCents)})
                        </p>
                      )}
                    </div>
                    <ul className="space-y-2 text-xs text-muted-foreground pt-1">
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-primary shrink-0" />
                        <span>
                          {vp.limits.maxTeamMembers >= 999
                            ? "Equipe ilimitada"
                            : `Até ${vp.limits.maxTeamMembers} colaboradores`}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-primary shrink-0" />
                        <span>{vp.limits.maxWhatsappInstances} instâncias WhatsApp</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-primary shrink-0" />
                        <span>
                          {vp.limits.maxCatalogItems >= 50000
                            ? "Catálogo ilimitado"
                            : `Até ${vp.limits.maxCatalogItems} itens no catálogo`}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs">
                    {isCurrentVertical ? (
                      <span className="font-semibold text-primary inline-flex items-center gap-2 h-11">
                        <Check className="size-3.5" />
                        <span>Sistema contratado</span>
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isBusy || store.isExempt}
                        onClick={() =>
                          handleStartCheckout({
                            targetType: "vertical",
                            targetId: vp.sku,
                            title: vp.name,
                          })
                        }
                        className="w-full h-11 min-h-11 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isBusy ? (
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <CreditCard className="size-4" />
                        )}
                        <span>Contratar {vp.name}</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <SubscriptionPaymentModal
        modal={paymentModal}
        onOpenChange={(open) => setPaymentModal((prev) => ({ ...prev, open }))}
      />
    </div>
  );
}
