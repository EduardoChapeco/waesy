import React from "react";
import { Check, CreditCard, Lock, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/design-system/components";
import {
  COMMERCIAL_MODULE_CATALOG,
  PUBLIC_STORE_PLAN_TIERS,
  STORE_PLANS,
  getStorePlanPricing,
  type StorePlanTier,
} from "@/lib/architecture/module-plan-governance";
import { formatMoney } from "@/lib/money";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { cn } from "@/lib/utils";

interface OnboardingPlanPricingSectionProps {
  niche: string;
  nicheLabel: string;
  selectedPlan: StorePlanTier;
  onSelectPlan: (tier: StorePlanTier) => void;
  billingCycle: "monthly" | "annual";
  onBillingCycleChange: (cycle: "monthly" | "annual") => void;
  paymentMethod: "pix" | "credit_card" | "trial";
  onPaymentMethodChange: (method: "pix" | "credit_card" | "trial") => void;
  adminTrialDays: number;
  planModulesByTier: Partial<Record<StorePlanTier, Array<{ id: string; name: string; tagline: string }>>>;
  isCondoModel: boolean;
}

const TIER_COPY: Partial<Record<StorePlanTier, { summary: string; cta: string; popular?: boolean }>> = {
  free: {
    summary: "Vitrine pública, App Oficial e gestão básica para validar sua operação.",
    cta: "Começar Grátis",
  },
  basic: {
    summary: "Presença profissional com catálogo digital, pedidos e suporte essencial.",
    cta: "Escolher Básico Inicial",
  },
  ultra_basic: {
    summary: "Operação ágil com pedidos, despacho local e atendimento integrado.",
    cta: "Escolher Ultra Básico",
  },
  starter: {
    summary: "WhatsApp Omnichannel, CRM de clientes e catálogo ampliado.",
    cta: "Escolher Licença Padrão",
    popular: true,
  },
  professional: {
    summary: "Copilot IA, ERP Financeiro, Studio Vertical e Domínio Próprio.",
    cta: "Escolher Profissional",
  },
  enterprise: {
    summary: "Multi-unidades, Ads Booster, instâncias ilimitadas e SLA prioritário.",
    cta: "Escolher Enterprise",
  },
};

export function OnboardingPlanPricingSection({
  niche,
  nicheLabel,
  selectedPlan,
  onSelectPlan,
  billingCycle,
  onBillingCycleChange,
  paymentMethod,
  onPaymentMethodChange,
  adminTrialDays,
  planModulesByTier,
  isCondoModel,
}: OnboardingPlanPricingSectionProps) {
  const nicheSpec = getUnifiedNicheSpec(niche);

  return (
    <div className="space-y-6">
      {/* Cabeçalho BigTech + Toggle Mensal / Anual no topo */}
      <div className="flex flex-col items-center text-center space-y-3 pb-2">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Lock className="size-3.5 text-primary" />
          <span>Escolha o plano ideal para {nicheLabel}</span>
        </div>

        <div className="w-full max-w-xs">
          <SegmentedControl
            fullWidth
            value={billingCycle}
            onChange={(val) => onBillingCycleChange(val as "monthly" | "annual")}
            options={[
              { id: "monthly", label: "Mensal" },
              { id: "annual", label: "Anual (até 50% OFF)" },
            ]}
          />
        </div>

        {isCondoModel && (
          <Badge variant="secondary" className="text-xs">
            Modo Condomínio / Salão-Parceiro: Assinatura base R$ 0,00 para o espaço anfitrião
          </Badge>
        )}
      </div>

      {/* Grade Limpa de Planos (BigTech Pricing Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {PUBLIC_STORE_PLAN_TIERS.map((tierId) => {
          const planDef = STORE_PLANS[tierId];
          const copy = TIER_COPY[tierId] || { summary: planDef.tagline, cta: `Escolher ${planDef.name}` };
          const isSelected = selectedPlan === tierId;

          const pricing = getStorePlanPricing(tierId, billingCycle);
          const effectiveCents = isCondoModel ? 0 : pricing.effectiveMonthlyPriceCents;
          const baseCents = pricing.monthlyPriceCents;

          const resolvedModules =
            planModulesByTier[tierId] ||
            planDef.includedModules
              .map((id) => COMMERCIAL_MODULE_CATALOG[id])
              .filter(
                (mod) =>
                  mod &&
                  (mod.applicableVerticals === "all" ||
                    mod.applicableVerticals.includes(nicheSpec.macroVertical)),
              )
              .map((mod) => ({ id: mod.id, name: mod.name, tagline: mod.tagline }));

          return (
            <button
              key={tierId}
              type="button"
              onClick={() => onSelectPlan(tierId)}
              className={cn(
                "relative flex flex-col justify-between p-5 rounded-2xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : copy.popular
                    ? "border-primary/40 bg-background hover:border-primary"
                    : "border-border/80 bg-background hover:bg-muted/30",
              )}
            >
              <div className="space-y-4">
                {/* Título + Badge */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-semibold text-foreground">{planDef.name}</span>
                  {(copy.popular || planDef.badgeLabel) && (
                    <Badge variant={copy.popular ? "default" : "secondary"} className="text-2xs gap-1">
                      {copy.popular && <Sparkles className="size-3" />}
                      <span>{planDef.badgeLabel || "Popular"}</span>
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">{copy.summary}</p>

                {/* Preço Hero */}
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight text-foreground">
                    {formatMoney(effectiveCents)}
                  </span>
                  <span className="text-xs text-muted-foreground">/mês</span>
                  {billingCycle === "annual" && pricing.discountPercent > 0 && baseCents > 0 && !isCondoModel && (
                    <span className="text-xs text-muted-foreground line-through">
                      {formatMoney(baseCents)}
                    </span>
                  )}
                </div>

                {/* CTA visual de seleção */}
                <div
                  className={cn(
                    "h-11 min-h-11 w-full rounded-xl flex items-center justify-center text-xs font-semibold border transition-colors",
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/40 text-foreground border-border/70",
                  )}
                >
                  {isSelected ? "Plano Selecionado" : copy.cta}
                </div>

                {/* Checklist Limpo de Recursos */}
                <div className="pt-3 border-t border-border/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-foreground">
                    <Check className="size-3.5 text-primary shrink-0" />
                    <span>
                      Até {planDef.maxStaffUsers >= 100 ? "Ilimitados" : planDef.maxStaffUsers} membro(s) na equipe
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-foreground">
                    <Check className="size-3.5 text-primary shrink-0" />
                    <span>
                      {planDef.allowsCustomDomain ? "Domínio próprio incluso" : "Subdomínio Waesy incluso"}
                    </span>
                  </div>
                  {resolvedModules.slice(0, 4).map((m) => (
                    <div key={m.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Check className="size-3.5 text-primary shrink-0" />
                      <span className="truncate">{m.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Forma de Pagamento para Planos Pagos (sem Condomínio R$ 0) */}
      {selectedPlan !== "free" && !isCondoModel && (
        <div className="pt-4 border-t border-border/50 space-y-3">
          <div className="flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">Forma de Pagamento da Assinatura</span>
          </div>
          <SegmentedControl
            fullWidth
            value={paymentMethod}
            onChange={(val) => onPaymentMethodChange(val as "pix" | "credit_card" | "trial")}
            options={[
              { id: "pix", label: "Pix Instantâneo" },
              { id: "credit_card", label: "Cartão de Crédito" },
              ...(adminTrialDays > 0 ? [{ id: "trial", label: `Trial (${adminTrialDays}d)` }] : []),
            ]}
          />
          <p className="text-2xs text-muted-foreground">
            {paymentMethod === "trial" && adminTrialDays > 0
              ? `Período de avaliação de ${adminTrialDays} dias autorizado pelo Admin Master.`
              : `Sua empresa é criada imediatamente e a fatura é gerada. Os módulos pagos (${STORE_PLANS[selectedPlan].name}) são liberados após confirmação do pagamento.`}
          </p>
        </div>
      )}
    </div>
  );
}
