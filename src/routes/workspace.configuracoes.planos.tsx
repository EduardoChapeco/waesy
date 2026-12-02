import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Layers, Users, Smartphone, Receipt, Check, ShieldCheck, ArrowRight, Package, Bot } from "lucide-react";
import { PageHeader } from "@/components/commerce/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ErrorState, EmptyState } from "@/components/state/states";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getStorePlanOverview } from "@/services/store-modules.functions";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/configuracoes/planos")({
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
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(
    ((initialOverview?.store as any)?.billingCycle as "monthly" | "annual") || "monthly",
  );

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

      {/* Sistema da Vertical & Expansão (Isolado por Vertical) */}
      {availableVerticalPlans.length > 0 ? (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-primary" />
              <h2 className="text-base font-bold text-foreground">Sistema da Vertical</h2>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={billingCycle === "monthly" ? "secondary" : "outline"}
                onClick={() => setBillingCycle("monthly")}
                className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cobrança Mensal
              </Button>
              <Button
                type="button"
                variant={billingCycle === "annual" ? "secondary" : "outline"}
                onClick={() => setBillingCycle("annual")}
                className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Anual (20% off)
              </Button>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${availableVerticalPlans.length > 1 ? "md:grid-cols-2" : ""} gap-4`}>
            {availableVerticalPlans.map((vp: any) => {
              const isCurrentVertical = store.verticalSku === vp.sku || verticalPlan?.sku === vp.sku;
              const displayPriceCents =
                billingCycle === "annual"
                  ? Math.round((vp.annualPriceCents || vp.monthlyPriceCents * 12) / 12)
                  : vp.monthlyPriceCents;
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
                          Expansão Multi-Vertical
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
                      <span className="font-semibold text-primary inline-flex items-center gap-2">
                        <Check className="size-3.5" />
                        {store.isExempt ? "Ativo via Licença Master" : "Sistema contratado"}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Upgrade gerenciado pelo Admin Master
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Níveis de Licenciamento</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {availablePlans.map((tierDef) => {
              const isCurrent = tierDef.tier === store.tier;
              return (
                <div
                  key={tierDef.tier}
                  className={`rounded-lg border p-5 flex flex-col justify-between gap-4 bg-card ${
                    isCurrent ? "border-primary ring-1 ring-primary/30" : "border-border"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">{tierDef.name}</h3>
                      {isCurrent && (
                        <Badge variant="secondary" className="text-3xs font-mono uppercase">
                          Atual
                        </Badge>
                      )}
                    </div>
                    <div className="text-xl font-bold font-mono text-foreground">
                      {formatMoney(tierDef.monthlyPriceCents)}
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
                      <span className="font-semibold text-primary">
                        {store.isExempt ? "Ativo via Licença Master" : "Plano contratado"}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Disponível via Admin Master</span>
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
                  <Badge variant={mod.isActive ? "default" : "outline"} className="text-2xs font-mono">
                    {mod.isActive ? "Habilitado" : "Inativo"}
                  </Badge>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {invoices.map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="p-3 font-medium text-foreground">{inv.description}</td>
                    <td className="p-3 font-mono text-muted-foreground">{formatBrDate(inv.due_date)}</td>
                    <td className="p-3">
                      <Badge
                        variant={inv.status === "paid" ? "default" : inv.status === "overdue" ? "destructive" : "secondary"}
                        className="text-3xs uppercase font-mono"
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-foreground">
                      {formatMoney(Number(inv.amount_cents || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
