import React from "react";
import { ArrowRight, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingConversionBannerData {
  variant?: "brand_notch" | "centered_pill";
  badgeText?: string;
  title: string;
  subtitle?: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
}

export interface LandingConversionBannerProps {
  id?: string;
  data: LandingConversionBannerData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingConversionBanner: React.FC<LandingConversionBannerProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const variant = data?.variant || "brand_notch";
  const primaryHref = getSafeBuilderHref(data?.primaryCtaHref || "#") || "#";
  const secondaryHref = data?.secondaryCtaHref ? getSafeBuilderHref(data.secondaryCtaHref) : null;

  if (variant === "centered_pill") {
    return (
      <section
        id={id}
        style={sectionStyle.style}
        className={cn("w-full py-16 sm:py-24 bg-background", sectionStyle.className, className)}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
          {data?.badgeText && (
            <span className="inline-flex items-center rounded-full bg-accent/20 px-4 py-2 text-xs font-semibold text-foreground">
              {data.badgeText}
            </span>
          )}
          <h2
            className={cn(
              "font-bold tracking-tight text-foreground leading-tight",
              isMobile ? "text-3xl" : "text-4xl sm:text-6xl",
            )}
          >
            {data?.title || "Venda em todo o lado. Gira num só sítio."}
          </h2>
          {data?.subtitle && (
            <p className="text-sm sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mx-auto">
              {data.subtitle}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              asChild
              variant="default"
              className={cn("h-12 min-h-11 px-7 rounded-2xl text-sm font-semibold gap-2", isMobile && "w-full")}
            >
              <a href={primaryHref}>
                <span>{data?.primaryCtaLabel || "Começar agora"}</span>
                <ArrowRight className="size-4" />
              </a>
            </Button>
            {data?.secondaryCtaLabel && secondaryHref && (
              <Button
                asChild
                variant="outline"
                className={cn("h-12 min-h-11 px-7 rounded-2xl text-sm font-semibold", isMobile && "w-full")}
              >
                <a href={secondaryHref}>{data.secondaryCtaLabel}</a>
              </Button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("relative w-full bg-muted/35 border-y border-border/60 text-foreground py-14 sm:py-20", sectionStyle.className, className)}
    >
      <div
        className="absolute left-1/2 -top-4 -translate-x-1/2 size-9 rounded-full border border-border bg-background text-primary flex items-center justify-center"
        aria-hidden="true"
      >
        <ChevronUp className="size-4" />
      </div>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-5">
        <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-foreground">
          {data?.title || "Tudo pronto para começar?"}
        </h2>
        {data?.subtitle && (
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed">
            {data.subtitle}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            asChild
            className={cn("h-11 min-h-11 px-7 rounded-xl text-sm font-semibold gap-2", isMobile && "w-full")}
          >
            <a href={primaryHref}>
              <span>{data?.primaryCtaLabel || "Começar agora"}</span>
              <ArrowRight className="size-4" />
            </a>
          </Button>
          {data?.secondaryCtaLabel && secondaryHref && (
            <Button
              asChild
              variant="outline"
              className={cn("h-11 min-h-11 px-6 rounded-xl text-sm font-semibold bg-background", isMobile && "w-full")}
            >
              <a href={secondaryHref}>{data.secondaryCtaLabel}</a>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
};
