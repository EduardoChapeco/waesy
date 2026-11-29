import React from "react";
import { HeroBlockData, OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { ArrowRight, Play, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";
import { resolveMediaVisualProps } from "@/lib/builder/media-styling-utils";
import { cn } from "@/lib/utils";

export interface HeroMinimalSplitProps {
  id?: string;
  data: HeroBlockData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const HeroMinimalSplit: React.FC<HeroMinimalSplitProps> = ({ id, data, styling, className = "" }) => {
  const { isMobile, isMedium } = useEffectiveViewport();
  const brandScope = useBrandedAppScope();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const primaryHref = brandScope.isBrandedApp
    ? data?.primaryCta?.href
      ? sanitizeBrandedAppHref(data.primaryCta.href, { storeSlug: brandScope.storeSlug }) ?? undefined
      : undefined
    : data?.primaryCta?.href
      ? getSafeBuilderHref(data.primaryCta.href) ?? "#"
      : "#";
  const secondaryHref = brandScope.isBrandedApp
    ? data?.secondaryCta?.href
      ? sanitizeBrandedAppHref(data.secondaryCta.href, { storeSlug: brandScope.storeSlug }) ?? undefined
      : undefined
    : data?.secondaryCta?.href
      ? getSafeBuilderHref(data.secondaryCta.href) ?? "#"
      : undefined;
  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={`relative w-full bg-background text-foreground overflow-hidden border-b border-border/40 ${sectionStyle.className} ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className={
            isMobile
              ? "grid grid-cols-1 gap-8 items-center"
              : isMedium
                ? "grid grid-cols-1 gap-10 items-center"
                : "grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          }
        >

          {/* Lado Esquerdo: 60% da Largura Útil (7 de 12 colunas) */}
          <div className={isMobile || isMedium ? "col-span-1 flex flex-col items-start text-left" : "col-span-1 lg:col-span-7 flex flex-col items-start text-left"}>
            {/* Pílula de Contexto Superior */}
            {data.badgeText && (
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-muted/60 border border-border/80 text-xs font-semibold tracking-wider uppercase text-muted-foreground mb-6">
                <Star className="size-3.5 text-primary" />
                <span>{data.badgeText}</span>
              </div>
            )}

            {/* Título Display Monumental */}
            <h1
              className={
                isMobile
                  ? "text-3xl font-black tracking-tighter leading-tight text-foreground mb-4 [text-wrap:balance]"
                  : "text-4xl sm:text-5xl lg:text-6xl font-black tracking-tighter leading-tight text-foreground mb-6 [text-wrap:balance]"
              }
            >
              {data.title}
            </h1>

            {/* Subtítulo Relaxado */}
            <p className="text-base sm:text-lg lg:text-xl text-muted-foreground leading-relaxed max-w-xl mb-8">
              {data.subtitle}
            </p>

            {/* Cluster de Ações Primária e Secundária */}
            <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
              {(data.primaryCta as any)?.onClick || (brandScope.isBrandedApp && !primaryHref) ? (
                <Button
                  type="button"
                  size="lg"
                  className="h-12 min-h-11 px-7 text-base font-semibold rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-transform active:scale-95 group  cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={
                    (data.primaryCta as any)?.onClick ||
                    (() => brandScope.onOpenCatalog?.())
                  }
                >
                  <span className="flex items-center gap-2">
                    {data.primaryCta.label}
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </Button>
              ) : (
                <Button
                  asChild
                  size="lg"
                  className="h-12 min-h-11 px-7 text-base font-semibold rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-transform active:scale-95 group  cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <a href={primaryHref} className="flex items-center gap-2">
                    {data.primaryCta.label}
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </a>
                </Button>
              )}

              {data.secondaryCta && (
                (data.secondaryCta as any)?.onClick || (brandScope.isBrandedApp && !secondaryHref) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="h-12 min-h-11 px-6 text-base font-medium rounded-lg border-border hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={
                      (data.secondaryCta as any)?.onClick ||
                      (() => brandScope.onOpenCatalog?.())
                    }
                  >
                    <span className="flex items-center gap-2">
                      <Play className="size-4 fill-current opacity-80" />
                      {data.secondaryCta.label}
                    </span>
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-12 min-h-11 px-6 text-base font-medium rounded-lg border-border hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <a href={secondaryHref} className="flex items-center gap-2">
                      <Play className="size-4 fill-current opacity-80" />
                      {data.secondaryCta.label}
                    </a>
                  </Button>
                )
              )}
            </div>
          </div>

          {/* Lado Direito: 40% da Largura Útil (5 de 12 colunas) */}
          {(() => {
            const mediaVisuals = resolveMediaVisualProps(styling, {
              defaultShape: "original",
              defaultFit: "cover",
              defaultItemBorder: true,
              defaultItemBackgroundMode: "filled",
            });
            return (
              <div className={isMobile || isMedium ? "col-span-1 relative" : "col-span-1 lg:col-span-5 relative"}>
                <div
                  style={mediaVisuals.itemSurfaceStyle}
                  className={cn(
                    "relative mx-auto max-w-md lg:max-w-none overflow-hidden shadow-xs",
                    styling?.mediaShape ? mediaVisuals.shapeClass : "rounded-lg aspect-4/5 sm:aspect-square lg:aspect-4/5",
                    mediaVisuals.itemSurfaceClass,
                  )}
                >
                  {data.imageUrl ? (
                    <img
                      src={data.imageUrl}
                      alt={data.imageAlt || data.title}
                      style={mediaVisuals.imgStyle}
                      className={cn("w-full h-full", mediaVisuals.fitClass, mediaVisuals.effectClass)}
                    />
                  ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-muted/30 text-muted-foreground p-8 text-center">
                  <div className="size-16 rounded-lg bg-background border border-border/80 flex items-center justify-center mb-3">
                    <Star className="size-8 text-primary" />
                  </div>
                  <span className="text-sm font-semibold text-foreground">Vitrine Digital Waesy</span>
                  <span className="text-xs text-muted-foreground mt-1">Carregue sua mídia ou selecione do catálogo</span>
                </div>
              )}

              {/* Card Flutuante Fosco com Indicador Pulsante */}
              {data.floatingStat && (
                <div className="absolute bottom-6 left-6 right-6 sm:right-auto sm:min-w-60 bg-card border border-border rounded-lg p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground block mb-1">
                        {data.floatingStat.label}
                      </span>
                      <span className="text-xl font-black text-foreground">
                        {data.floatingStat.value}
                      </span>
                    </div>
                    {data.floatingStat.statusDot && (
                      <span className="relative flex size-3">
                        <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full size-3 bg-emerald-500" />
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
            );
          })()}

        </div>
      </div>
    </section>
  );
};
