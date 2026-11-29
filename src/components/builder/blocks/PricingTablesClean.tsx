import React, { useState } from "react";
import { PricingBlockData, OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";
import { Check, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";

export interface PricingTablesCleanProps {
  id?: string;
  data: PricingBlockData;
  styling?: OmniBlockStyling;
  className?: string;
  onSelectTier?: (tier: any) => void;
}

export const PricingTablesClean: React.FC<PricingTablesCleanProps> = ({ id, data, styling, className = "", onSelectTier }) => {
  const { isMobile, isMedium } = useEffectiveViewport();
  const brandScope = useBrandedAppScope();
  const [isAnnual, setIsAnnual] = useState(false);
  const sectionStyle = getSectionStyle(styling);
  const rawTiers = Array.isArray(data?.tiers)
    ? data.tiers
    : Array.isArray((data as any)?.plans)
      ? (data as any).plans
      : [];
  const tiers = rawTiers.map((tier: any, index: number) => ({
    ...tier,
    id: tier?.id || `tier-${index}`,
    name: tier?.name || tier?.title || `Plano ${index + 1}`,
    description: tier?.description || tier?.subtitle || "",
    priceMonthlyCents:
      typeof tier?.priceMonthlyCents === "number"
        ? tier.priceMonthlyCents
        : typeof tier?.price === "string"
          ? Math.round(
              (Number(tier.price.replace(/[^\d.,-]/g, "").replace(/\./g, "").replace(",", ".")) || 0) * 100,
            )
          : 0,
    priceAnnualCents: typeof tier?.priceAnnualCents === "number" ? tier.priceAnnualCents : undefined,
    isPopular: Boolean(tier?.isPopular ?? tier?.highlighted),
    features: Array.isArray(tier?.features) ? tier.features : [],
    ctaLabel: tier?.ctaLabel || "Contratar Agora",
    ctaHref: tier?.ctaHref || tier?.href || undefined,
  }));
  const hasAnnualPrices = tiers.length > 0 && tiers.every((tier: any) => typeof tier.priceAnnualCents === "number");

  const formatPrice = (cents: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(cents / 100);
  };

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={`w-full bg-background border-b border-border/40 ${sectionStyle.className} ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Cabeçalho */}
        <div className="max-w-2xl mx-auto text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground mb-4 [text-wrap:balance]">
            {data.title}
          </h2>
          {data.subtitle && (
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mb-8">
              {data.subtitle}
            </p>
          )}

          {/* Toggle Mensal / Anual */}
          {hasAnnualPrices && <div className="inline-flex items-center gap-3 p-2 rounded-full bg-muted/60 border border-border/80 text-xs font-semibold">
            <button
              type="button"
              aria-pressed={!isAnnual}
              onClick={() => setIsAnnual(false)}
              className={`px-4 py-2 rounded-full transition-colors ${
                !isAnnual ? "bg-background text-foreground font-medium" : "text-muted-foreground"
              } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            >
              Faturamento Mensal
            </button>
            <button
              type="button"
              aria-pressed={isAnnual}
              onClick={() => setIsAnnual(true)}
              className={`px-4 py-2 rounded-full transition-colors flex items-center gap-2 ${
                isAnnual ? "bg-background text-foreground font-medium" : "text-muted-foreground"
              } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            >
              <span>Faturamento Anual</span>
            </button>
          </div>}
        </div>

        {/* Grid de 3 Planos */}
        {tiers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Nenhum plano configurado neste bloco.
          </div>
        ) : (
        <div className={isMobile ? "grid grid-cols-1 gap-6 items-stretch" : isMedium ? "grid grid-cols-2 gap-6 items-stretch" : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch"}>
          {tiers.map((tier: any) => {
            const rawPrice = isAnnual && typeof tier.priceAnnualCents === "number" ? tier.priceAnnualCents : tier.priceMonthlyCents;
            const priceFormatted = formatPrice(rawPrice);
            const ctaTarget = tier.ctaHref?.trim() || tier.href?.trim();
            const ctaHref = ctaTarget
              ? brandScope.isBrandedApp
                ? sanitizeBrandedAppHref(ctaTarget, { storeSlug: brandScope.storeSlug })
                : getSafeBuilderHref(ctaTarget)
              : null;

            return (
              <div
                key={tier.id}
                className={`relative rounded-lg ${isMobile ? "p-6" : "p-8 sm:p-10"} flex flex-col justify-between transition-colors ${
                  tier.isPopular
                    ? "bg-foreground text-background ring-1 ring-foreground"
                    : "bg-card text-foreground border border-border/80 hover:border-border"
                }`}
              >
                {/* Badge Popular */}
                {tier.isPopular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs font-medium uppercase tracking-wider px-3 py-1 rounded-full flex items-center gap-2">
                    <Star className="size-3.5 fill-current" />
                    <span>Mais Escolhido</span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xl font-bold tracking-tight">
                      {tier.name}
                    </h3>
                    {tier.badge && !tier.isPopular && (
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-muted text-muted-foreground">
                        {tier.badge}
                      </span>
                    )}
                  </div>

                  <p className={`text-xs sm:text-sm leading-relaxed mb-6 ${
                    tier.isPopular ? "text-background/80" : "text-muted-foreground"
                  }`}>
                    {tier.description}
                  </p>

                  <div className="flex items-baseline gap-2 mb-8">
                    <span className="text-4xl sm:text-5xl font-bold tracking-tight font-mono tabular-nums">
                      {priceFormatted}
                    </span>
                    <span className={`text-xs font-semibold uppercase tracking-wider ${
                      tier.isPopular ? "text-background/60" : "text-muted-foreground"
                    }`}>
                      {isAnnual && hasAnnualPrices ? "/mês (ciclo anual)" : "/mês"}
                    </span>
                  </div>

                  {/* Lista de Recursos */}
                  <div className="space-y-3 mb-8">
                    {tier.features.map((feature: string, idx: number) => (
                      <div key={idx} className="flex items-start gap-3 text-xs sm:text-sm">
                        <Check className={`size-4 shrink-0 mt-1 ${
                          tier.isPopular ? "text-emerald-400" : "text-emerald-600"
                        }`} />
                        <span className={tier.isPopular ? "text-background/90" : "text-foreground"}>
                          {feature}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Botão de Contratação */}
                {onSelectTier ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => onSelectTier(tier)}
                    className={`w-full h-12 min-h-11 rounded-lg text-sm font-bold transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      tier.isPopular
                        ? "bg-background text-foreground hover:bg-background/90"
                        : "bg-foreground text-background hover:bg-foreground/90"
                    }`}
                  >
                    {tier.ctaLabel}
                  </Button>
                ) : ctaHref ? (
                  <Button
                    asChild
                    size="lg"
                    className={`w-full h-12 min-h-11 rounded-lg text-sm font-bold transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      tier.isPopular
                        ? "bg-background text-foreground hover:bg-background/90"
                        : "bg-foreground text-background hover:bg-foreground/90"
                    }`}
                  >
                    <a href={ctaHref}>{tier.ctaLabel}</a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="lg"
                    disabled
                    title="Configure um destino seguro para este CTA."
                    className={`w-full h-12 min-h-11 rounded-lg text-sm font-bold ${
                      tier.isPopular
                        ? "bg-background text-foreground"
                        : "bg-foreground text-background"
                    }`}
                  >
                    {tier.ctaLabel}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        )}

      </div>
    </section>
  );
};
