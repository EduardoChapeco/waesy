import React from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingHeroImmersiveData {
  variant?: "rounded_card" | "full_bleed_wave";
  logoUrl?: string | null;
  brandName?: string;
  badgeText?: string;
  title: string;
  subtitle?: string;
  desktopImageUrl?: string | null;
  mobileImageUrl?: string | null;
  videoUrl?: string | null;
  primaryCtaLabel?: string;
  primaryCtaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  topActionLabel?: string;
  topActionHref?: string;
  floatingCardBadge?: string;
  floatingCardTitle?: string;
  floatingCardImageUrl?: string | null;
}

export interface LandingHeroImmersiveProps {
  id?: string;
  data: LandingHeroImmersiveData;
  styling?: OmniBlockStyling;
  isEditing?: boolean;
  className?: string;
  fallbackVisual?: React.ReactNode;
}

export const LandingHeroImmersive: React.FC<LandingHeroImmersiveProps> = ({
  id,
  data,
  styling,
  isEditing = false,
  className = "",
  fallbackVisual,
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const variant = data?.variant || "full_bleed_wave";
  const desktopImg = data?.desktopImageUrl || null;
  const mobileImg = data?.mobileImageUrl || desktopImg;
  const activeImg = isMobile ? mobileImg : desktopImg;
  const hasMedia = Boolean(data?.videoUrl || activeImg);
  const primaryHref = getSafeBuilderHref(data?.primaryCtaHref || "#") || "#";
  const secondaryHref = data?.secondaryCtaHref ? getSafeBuilderHref(data.secondaryCtaHref) : null;
  const topHref = data?.topActionHref ? getSafeBuilderHref(data.topActionHref) : null;

  if (!hasMedia && fallbackVisual) {
    return (
      <section
        id={id}
        style={sectionStyle.style}
        className={cn(
          "relative w-full overflow-hidden bg-background text-foreground border-b border-border/60",
          sectionStyle.className,
          className,
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div className={cn("grid gap-8 lg:gap-12 items-center", isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12")}>
            <div className={cn("space-y-5", !isMobile && "lg:col-span-6")}>
              <div className="flex flex-wrap items-center gap-3">
                {data?.logoUrl ? (
                  <img
                    src={data.logoUrl}
                    alt={data.brandName || "Logo"}
                    className="h-8 w-auto max-w-32 object-contain"
                  />
                ) : null}
                {data?.badgeText && (
                  <span className="inline-flex items-center rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-semibold text-primary">
                    {data.badgeText}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <h1
                  className={cn(
                    "font-bold tracking-tight text-foreground leading-tight text-balance",
                    isMobile ? "text-3xl" : "text-3xl sm:text-5xl",
                  )}
                >
                  {data?.title || "Sua operação completa em um só lugar"}
                </h1>
                {data?.subtitle && (
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl">
                    {data.subtitle}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {data?.primaryCtaLabel && (
                  <Button
                    asChild
                    className={cn("h-11 min-h-11 px-6 rounded-xl text-xs font-semibold gap-2", isMobile && "w-full")}
                  >
                    <a href={primaryHref}>
                      <span>{data.primaryCtaLabel}</span>
                      <ArrowRight className="size-4" />
                    </a>
                  </Button>
                )}
                {data?.secondaryCtaLabel && secondaryHref && (
                  <Button
                    asChild
                    variant="outline"
                    className={cn("h-11 min-h-11 px-5 rounded-xl text-xs font-semibold", isMobile && "w-full")}
                  >
                    <a href={secondaryHref}>{data.secondaryCtaLabel}</a>
                  </Button>
                )}
                {data?.topActionLabel && topHref && (
                  <a
                    href={topHref}
                    className="inline-flex h-11 min-h-11 items-center px-3 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                  >
                    {data.topActionLabel}
                  </a>
                )}
              </div>
            </div>

            <div className={cn(!isMobile && "lg:col-span-6")}>{fallbackVisual}</div>
          </div>
        </div>
      </section>
    );
  }

  if (variant === "rounded_card") {
    return (
      <section
        id={id}
        style={sectionStyle.style}
        className={cn("w-full py-4 sm:py-6", sectionStyle.className, className)}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6">
          <div
            className={cn(
              "relative overflow-hidden bg-foreground text-background",
              isMobile ? "rounded-2xl min-h-96 p-6" : "rounded-3xl min-h-96 p-8 lg:p-14",
            )}
          >
            {data?.videoUrl ? (
              <video
                src={data.videoUrl}
                poster={activeImg || undefined}
                autoPlay
                muted
                loop
                playsInline
                className="absolute inset-0 size-full object-cover opacity-50"
              />
            ) : activeImg ? (
              <img
                src={activeImg}
                alt={data.title || "Hero"}
                className="absolute inset-0 size-full object-cover opacity-55"
              />
            ) : null}

            <div className="absolute inset-0 bg-foreground/60" aria-hidden="true" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-8 pt-6 sm:pt-12">
              <div className="max-w-2xl space-y-5">
                {(data?.logoUrl || data?.badgeText) && (
                  <div className="flex items-center gap-3">
                    {data.logoUrl && (
                      <img
                        src={data.logoUrl}
                        alt={data.brandName || "Logo"}
                        className="h-9 w-auto max-w-36 object-contain rounded-lg bg-background/90 px-2 py-1"
                      />
                    )}
                    {data.badgeText && (
                      <span className="inline-flex items-center rounded-full bg-background/15 px-3 py-1 text-xs font-semibold tracking-wide text-background">
                        {data.badgeText}
                      </span>
                    )}
                  </div>
                )}

                <h1
                  className={cn(
                    "font-bold tracking-tight text-background leading-tight",
                    isMobile ? "text-3xl" : "text-4xl sm:text-5xl lg:text-6xl",
                  )}
                >
                  {data?.title || "Sua operação completa em um só lugar"}
                </h1>

                {data?.subtitle && (
                  <p className="text-sm sm:text-lg text-background/90 leading-relaxed max-w-xl">
                    {data.subtitle}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {data?.primaryCtaLabel && (
                    <Button
                      asChild
                      variant="default"
                      className={cn(
                        "h-12 min-h-11 px-7 rounded-2xl text-sm font-semibold gap-2",
                        isMobile && "w-full",
                      )}
                    >
                      <a href={primaryHref}>
                        <span>{data.primaryCtaLabel}</span>
                        <ArrowRight className="size-4" />
                      </a>
                    </Button>
                  )}
                  {data?.secondaryCtaLabel && secondaryHref && (
                    <Button
                      asChild
                      variant="outline"
                      className={cn(
                        "h-12 min-h-11 px-6 rounded-2xl text-sm font-semibold border-background/30 bg-background/10 text-background hover:bg-background/20",
                        isMobile && "w-full",
                      )}
                    >
                      <a href={secondaryHref}>{data.secondaryCtaLabel}</a>
                    </Button>
                  )}
                </div>
              </div>

              {(data?.floatingCardImageUrl || data?.floatingCardTitle) && (
                <div className="w-full sm:w-72 shrink-0 rounded-2xl border border-background/20 bg-background/15 backdrop-blur-md p-3 space-y-2">
                  {data.floatingCardBadge && (
                    <span className="inline-flex items-center rounded-full bg-primary px-3 py-1 text-2xs font-semibold text-primary-foreground">
                      {data.floatingCardBadge}
                    </span>
                  )}
                  {data.floatingCardImageUrl && (
                    <div className="aspect-square rounded-xl overflow-hidden bg-background/10">
                      <img
                        src={data.floatingCardImageUrl}
                        alt={data.floatingCardTitle || "Destaque"}
                        className="size-full object-cover"
                      />
                    </div>
                  )}
                  {data.floatingCardTitle && (
                    <p className="text-xs font-semibold text-background">{data.floatingCardTitle}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("relative w-full overflow-hidden bg-foreground text-background", sectionStyle.className, className)}
    >
      {data?.videoUrl ? (
        <video
          src={data.videoUrl}
          poster={activeImg || undefined}
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 size-full object-cover opacity-55"
        />
      ) : activeImg ? (
        <img
          src={activeImg}
          alt={data.title || "Banner Hero"}
          className="absolute inset-0 size-full object-cover opacity-60"
        />
      ) : null}

      <div
        className="absolute inset-0 bg-foreground/65"
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-16 sm:pb-24 space-y-12 sm:space-y-20">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {data?.logoUrl ? (
              <div className="inline-flex items-center justify-center rounded-xl bg-background/95 p-2">
                <img
                  src={data.logoUrl}
                  alt={data.brandName || "Logo"}
                  className="h-8 w-auto max-w-32 object-contain"
                />
              </div>
            ) : data?.brandName ? (
              <span className="inline-flex items-center rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-foreground">
                {data.brandName}
              </span>
            ) : isEditing ? (
              <span className="inline-flex items-center rounded-xl border border-dashed border-background/40 px-3 py-2 text-xs text-background/70">
                Envie sua logo no inspetor
              </span>
            ) : null}
          </div>

          {data?.topActionLabel && topHref && (
            <Button
              asChild
              variant="secondary"
              className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold"
            >
              <a href={topHref}>{data.topActionLabel}</a>
            </Button>
          )}
        </div>

        <div className="max-w-2xl space-y-5">
          {data?.badgeText && (
            <span className="inline-flex items-center rounded-full bg-background/15 px-3 py-1 text-xs font-semibold text-background">
              {data.badgeText}
            </span>
          )}
          <h1
            className={cn(
              "font-bold tracking-tight text-background leading-tight",
              isMobile ? "text-3xl" : "text-4xl sm:text-5xl",
            )}
          >
            {data?.title || "Seja referência no seu mercado"}
          </h1>
          {data?.subtitle && (
            <p className="text-sm sm:text-lg text-background/90 leading-relaxed max-w-xl">
              {data.subtitle}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {data?.primaryCtaLabel && (
              <Button
                asChild
                variant="secondary"
                className={cn("h-11 min-h-11 px-6 rounded-lg text-sm font-semibold gap-2", isMobile && "w-full")}
              >
                <a href={primaryHref}>
                  <span>{data.primaryCtaLabel}</span>
                  <ArrowRight className="size-4" />
                </a>
              </Button>
            )}
            {data?.secondaryCtaLabel && secondaryHref && (
              <Button
                asChild
                variant="outline"
                className={cn(
                  "h-11 min-h-11 px-5 rounded-lg text-sm font-semibold border-background/30 bg-background/10 text-background hover:bg-background/20",
                  isMobile && "w-full",
                )}
              >
                <a href={secondaryHref}>{data.secondaryCtaLabel}</a>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="relative z-10 w-full overflow-hidden leading-none" aria-hidden="true">
        <svg viewBox="0 0 1440 72" preserveAspectRatio="none" className="w-full h-10 sm:h-16 fill-background block">
          <path d="M0,32 C320,84 640,0 960,32 C1200,56 1360,48 1440,28 L1440,72 L0,72 Z" />
        </svg>
      </div>
    </section>
  );
};
