import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Layers,
  Users,
  Smartphone,
  Receipt,
  Check,
  ShieldCheck,
  ArrowRight,
  Package,
  Bot,
  CreditCard,
  QrCode,
  Copy,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/commerce/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState, EmptyState } from "@/components/state/states";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  cancelPendingPlanUpgrade,
  getStorePlanOverview,
  requestStorePlanCheckout,
} from "@/services/store-modules.functions";
import { initiateStoreInvoicePayment } from "@/services/invoices.functions";
import { formatMoney } from "@/lib/money";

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

function formatBrDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("pt-BR");
  } catch {
    return "—";
  }
}

function WorkspaceConfiguracoesPlanosPage() {
  const { overview: initialOverview, error } = Route.useLoaderData() as {
    overview: Awaited<ReturnType<typeof getStorePlanOverview>> | null;
    error: string | null;
  };
  const search = Route.useSearch();
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(
    ((initialOverview?.store as any)?.billingCycle as "monthly" | "annual") || "monthly",
  );
  const [checkoutBusyKey, setCheckoutBusyKey] = useState<string | null>(null);
  const [cancellingUpgrade, setCancellingUpgrade] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{
    open: boolean;
    invoiceId: string | null;
    title: string;
    amountCents: number;
    status: "pending" | "paid" | "failed";
    pixQrCodeBase64: string | null;
    pixCopyPaste: string | null;
    pixKey: string | null;
    beneficiaryName: string | null;
    gatewayMessage: string | null;
  }>({
    open: false,
    invoiceId: null,
    title: "",
    amountCents: 0,
    status: "pending",
    pixQrCodeBase64: null,
    pixCopyPaste: null,
    pixKey: null,
    beneficiaryName: null,
    gatewayMessage: null,
  });

  const openInvoices = (initialOverview?.invoices || []).filter(
    (inv: any) => inv.status === "pending" || inv.status === "overdue",
  );
  const pendingUpgrade = (initialOverview as any)?.pendingPlanUpgrade as
    | {
        target_tier?: string;
        vertical_sku?: string;
        module_id?: string;
        billing_cycle?: "monthly" | "annual";
        amount_cents?: number;
        invoice_id?: string;
      }
    | null
    | undefined;

  const primaryPendingInvoice =
    openInvoices.find((inv: any) => inv.id === search.invoice) ||
    openInvoices.find((inv: any) => inv.id === pendingUpgrade?.invoice_id) ||
    openInvoices[0] ||
    null;

  const handlePayExistingInvoice = async (inv: any) => {
    setCheckoutBusyKey(`inv_${inv.id}`);
    try {
      const res = await initiateStoreInvoicePayment({
        data: { invoiceId: inv.id, method: "pix" },
      });
      setPaymentModal({
        open: true,
        invoiceId: res.invoiceId,
        title: inv.description || "Fatura de Assinatura",
        amountCents: res.amountCents,
        status: res.status,
        pixQrCodeBase64: res.pixQrCodeBase64,
        pixCopyPaste: res.pixCopyPaste,
        pixKey: res.pixKey,
        beneficiaryName: res.beneficiaryName,
        gatewayMessage: res.gatewayMessage,
      });
      if (res.status === "paid") {
        toast.success("Pagamento confirmado! Plano ativado.");
        await router.invalidate();
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao iniciar pagamento da fatura.");
    } finally {
      setCheckoutBusyKey(null);
    }
  };

  const handleStartCheckout = async (params: {
    targetType: "tier" | "vertical" | "addon";
    targetId: string;
    title: string;
  }) => {
    if (!initialOverview?.store?.id) return;
    const key = `${params.targetType}_${params.targetId}`;
    setCheckoutBusyKey(key);
    try {
      const res = await requestStorePlanCheckout({
        data: {
          storeId: initialOverview.store.id,
          targetType: params.targetType,
          targetId: params.targetId,
          billingCycle,
          paymentMethod: "pix",
        },
      });
      setPaymentModal({
        open: true,
        invoiceId: res.invoiceId,
        title: res.description || params.title,
        amountCents: res.amountCents,
        status: res.status,
        pixQrCodeBase64: res.pixQrCodeBase64,
        pixCopyPaste: res.pixCopyPaste,
        pixKey: res.pixKey,
        beneficiaryName: res.beneficiaryName,
        gatewayMessage: res.gatewayMessage,
      });
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar a cobrança.");
    } finally {
      setCheckoutBusyKey(null);
    }
  };

  const handleCancelPendingUpgrade = async () => {
    if (!initialOverview?.store?.id) return;
    setCancellingUpgrade(true);
    try {
      await cancelPendingPlanUpgrade({ data: { storeId: initialOverview.store.id } });
      toast.success("Solicitação pendente cancelada.");
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível cancelar a pendência.");
    } finally {
      setCancellingUpgrade(false);
    }
  };

  useEffect(() => {
    if (search.invoice && primaryPendingInvoice && !paymentModal.open) {
      void handlePayExistingInvoice(primaryPendingInvoice);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.invoice]);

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
    availablePlans,
    availableVerticalPlans = [],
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

  return (
    <div className="space-y-8 w-full px-0 sm:px-4 md:px-0 pb-20">
      <PageHeader
        title="Plano e Módulos"
        actions={
          <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Link to="/workspace/financeiro/faturas">
              <Receipt className="size-4" />
              <span>Faturas</span>
            </Link>
          </Button>
        }
      />

      {/* Pendência de Pagamento / Ativação de Plano do Onboarding */}
      {(pendingUpgrade || primaryPendingInvoice) && !store.isExempt && (
        <section
          aria-label="Pendência de pagamento do plano"
          className="rounded-lg border border-primary bg-primary/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <AlertCircle className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-bold text-foreground">
                Ativação Pendente de Assinatura
              </h2>
              <Badge variant="secondary" className="text-3xs font-mono uppercase">
                Aguardando Pagamento
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {primaryPendingInvoice
                ? `${primaryPendingInvoice.description} — ${formatMoney(Number(primaryPendingInvoice.amount_cents || pendingUpgrade?.amount_cents || 0))}`
                : `Plano selecionado: ${pendingUpgrade?.target_tier || pendingUpgrade?.vertical_sku || "Upgrade"} (${formatMoney(Number(pendingUpgrade?.amount_cents || 0))})`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {primaryPendingInvoice ? (
              <Button
                type="button"
                variant="default"
                disabled={checkoutBusyKey === `inv_${primaryPendingInvoice.id}`}
                onClick={() => handlePayExistingInvoice(primaryPendingInvoice)}
                className="h-11 min-h-11 px-5 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {checkoutBusyKey === `inv_${primaryPendingInvoice.id}` ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <CreditCard className="size-4" />
                )}
                <span>Pagar Agora</span>
              </Button>
            ) : pendingUpgrade?.target_tier ? (
              <Button
                type="button"
                variant="secondary"
                disabled={checkoutBusyKey === `tier_${pendingUpgrade.target_tier}`}
                onClick={() =>
                  handleStartCheckout({
                    targetType: "tier",
                    targetId: pendingUpgrade.target_tier!,
                    title: `Plano ${pendingUpgrade.target_tier}`,
                  })
                }
                className="h-11 min-h-11 px-5 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CreditCard className="size-4" />
                <span>Gerar Pagamento</span>
              </Button>
            ) : null}
            {pendingUpgrade && (
              <Button
                type="button"
                variant="outline"
                disabled={cancellingUpgrade}
                onClick={handleCancelPendingUpgrade}
                className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar Solicitação
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Resumo de Assinatura & Cotas Atuais */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Sistema Ativo</span>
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
            <Badge variant="outline" className="text-3xs font-mono uppercase">
              {store.isExempt ? "Isento" : store.subscriptionStatus || "active"}
            </Badge>
            {store.trialEndsAt && store.subscriptionStatus === "trialing" && (
              <span>Trial até {formatBrDate(store.trialEndsAt)}</span>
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

      {/* Planos da Plataforma (Alinhados com o Onboarding) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Planos da Plataforma</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={billingCycle === "monthly" ? "secondary" : "outline"}
              onClick={() => setBillingCycle("monthly")}
              className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Mensal
            </Button>
            <Button
              type="button"
              variant={billingCycle === "annual" ? "secondary" : "outline"}
              onClick={() => setBillingCycle("annual")}
              className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Anual (-15%)
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {availablePlans.map((tierDef) => {
            const isCurrent = tierDef.tier === store.tier && !store.verticalSku;
            const isPendingTarget = pendingUpgrade?.target_tier === tierDef.tier;
            const displayPriceCents =
              tierDef.monthlyPriceCents === 0
                ? 0
                : billingCycle === "annual"
                  ? Math.round(tierDef.monthlyPriceCents * 0.85)
                  : tierDef.monthlyPriceCents;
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
                        Plano Atual
                      </Badge>
                    ) : isPendingTarget ? (
                      <Badge variant="outline" className="text-3xs font-mono uppercase">
                        Pendente
                      </Badge>
                    ) : null}
                  </div>
                  <div className="text-xl font-bold font-mono text-foreground">
                    {formatMoney(displayPriceCents)}
                    <span className="text-xs font-normal text-muted-foreground">/mês</span>
                  </div>
                  <ul className="space-y-2 text-xs text-muted-foreground pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>
                        {tierDef.maxStaffUsers >= 999
                          ? "Usuários ilimitados"
                          : `Até ${tierDef.maxStaffUsers} colaborador(es)`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>
                        {tierDef.maxWhatsAppInstances >= 999
                          ? "Instâncias ilimitadas"
                          : `Até ${tierDef.maxWhatsAppInstances} instância(s) WhatsApp`}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span>{tierDef.includedModules.length} módulo(s) incluso(s)</span>
                    </li>
                  </ul>
                </div>

                <div className="pt-3 border-t border-border/60 text-xs">
                  {isCurrent ? (
                    <span className="font-semibold text-primary inline-flex items-center gap-2 h-11">
                      <Check className="size-3.5" />
                      {store.isExempt ? "Ativo via Licença Master" : "Plano contratado"}
                    </span>
                  ) : tierDef.tier === "free" ? (
                    <span className="text-muted-foreground inline-flex items-center h-11">
                      Piso inicial da plataforma
                    </span>
                  ) : isPendingTarget && primaryPendingInvoice ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={checkoutBusyKey === `inv_${primaryPendingInvoice.id}`}
                      onClick={() => handlePayExistingInvoice(primaryPendingInvoice)}
                      className="w-full h-11 min-h-11 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CreditCard className="size-4" />
                      <span>Concluir Pagamento</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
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
                      {isBusy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CreditCard className="size-4" />}
                      <span>Assinar {tierDef.name}</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Sistema da Vertical & Expansão (Isolado por Vertical) */}
      {availableVerticalPlans.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Sistema da Vertical</h2>
          </div>

          <div className={`grid grid-cols-1 ${availableVerticalPlans.length > 1 ? "md:grid-cols-2" : ""} gap-4`}>
            {availableVerticalPlans.map((vp: any) => {
              const isCurrentVertical = Boolean(
                verticalPlan && (store.verticalSku === vp.sku || verticalPlan.sku === vp.sku),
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
                    <div className="text-2xl font-bold font-mono text-foreground pt-1">
                      {formatMoney(displayPriceCents)}
                      <span className="text-xs font-normal text-muted-foreground">/mês</span>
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
                        {store.isExempt ? "Ativo via Licença Master" : "Sistema contratado"}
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
                        {isBusy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CreditCard className="size-4" />}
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

      {/* Módulos Comerciais & Add-ons */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h2 className="text-base font-bold text-foreground">Módulos e Add-ons</h2>
        </div>
        <div className="rounded-lg border border-border bg-card divide-y divide-border/60">
          {modules.map((mod) => {
            return (
              <div key={mod.id} className="p-4 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{mod.name}</span>
                    {mod.isIncludedInPlan && (
                      <Badge variant="secondary" className="text-3xs bg-primary/10 text-primary border-primary/20">
                        Incluso no Plano
                      </Badge>
                    )}
                    {!mod.isIncludedInPlan && mod.isSubscribedAsAddon && (
                      <Badge variant="outline" className="text-3xs border-success/40 text-success bg-success/10">
                        Add-on Ativo
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{mod.tagline}</p>
                  <p className="text-2xs font-mono text-muted-foreground">
                    {formatMoney(mod.monthlyPriceCents)}/mês avulso
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {mod.isActive ? (
                    <Badge variant="secondary" className="text-2xs font-mono">
                      Habilitado
                    </Badge>
                  ) : (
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
                      className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {checkoutBusyKey === `addon_${mod.id}` ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <span>Contratar</span>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Faturas Recentes da Loja */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Faturas Recentes</h2>
          </div>
          <Link to="/workspace/financeiro/faturas" className="text-xs font-semibold text-primary hover:underline">
            Abrir central financeira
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
                {invoices.map((inv: any) => {
                  const isOpen = inv.status === "pending" || inv.status === "overdue";
                  return (
                    <tr key={inv.id}>
                      <td className="p-3 font-medium text-foreground">{inv.description}</td>
                      <td className="p-3 font-mono text-muted-foreground">{formatBrDate(inv.due_date)}</td>
                      <td className="p-3">
                        <Badge
                          variant={inv.status === "paid" ? "secondary" : inv.status === "overdue" ? "destructive" : "outline"}
                          className="text-3xs uppercase font-mono"
                        >
                          {inv.status}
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

      {/* Modal de Pagamento / Checkout da Fatura */}
      <Dialog
        open={paymentModal.open}
        onOpenChange={(open) => setPaymentModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">{paymentModal.title}</DialogTitle>
            <DialogDescription className="text-xs">
              Valor: <span className="font-mono font-bold text-foreground">{formatMoney(paymentModal.amountCents)}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {paymentModal.pixQrCodeBase64 && (
              <div className="flex justify-center p-4 rounded-lg border border-border bg-background">
                <img
                  src={
                    paymentModal.pixQrCodeBase64.startsWith("data:")
                      ? paymentModal.pixQrCodeBase64
                      : `data:image/png;base64,${paymentModal.pixQrCodeBase64}`
                  }
                  alt="QR Code Pix"
                  className="size-44 object-contain"
                />
              </div>
            )}

            {paymentModal.pixCopyPaste && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-foreground block">Pix Copia e Cola</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-2xs font-mono break-all line-clamp-3">
                    {paymentModal.pixCopyPaste}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(paymentModal.pixCopyPaste || "");
                      toast.success("Código Pix copiado!");
                    }}
                    className="h-11 min-h-11 px-3 shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
            )}

            {!paymentModal.pixCopyPaste && paymentModal.pixKey && (
              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
                <span className="text-xs font-semibold text-foreground block">Chave Pix Oficial</span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-foreground break-all">{paymentModal.pixKey}</span>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(paymentModal.pixKey || "");
                      toast.success("Chave Pix copiada!");
                    }}
                    className="h-11 min-h-11 px-3 shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
                {paymentModal.beneficiaryName && (
                  <p className="text-2xs text-muted-foreground">
                    Favorecido: {paymentModal.beneficiaryName}
                  </p>
                )}
              </div>
            )}

            {paymentModal.gatewayMessage && (
              <p className="text-xs text-muted-foreground">{paymentModal.gatewayMessage}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 flex-1 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link to="/workspace/financeiro/faturas">
                  <Receipt className="size-4 mr-2" />
                  Enviar Comprovante
                </Link>
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  setPaymentModal((prev) => ({ ...prev, open: false }));
                  await router.invalidate();
                }}
                className="h-11 min-h-11 flex-1 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Atualizar Status
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
