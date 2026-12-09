import React from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingChecklistItem {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

export interface LandingChecklistIllustrationData {
  title: string;
  subtitle?: string;
  items: LandingChecklistItem[];
  ctaLabel?: string;
  ctaHref?: string;
  disclaimerText?: string;
  illustrationUrl?: string | null;
}

export interface LandingChecklistIllustrationProps {
  id?: string;
  data: LandingChecklistIllustrationData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingChecklistIllustration: React.FC<LandingChecklistIllustrationProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const items = Array.isArray(data?.items) ? data.items : [];
  const ctaHref = getSafeBuilderHref(data?.ctaHref || "#") || "#";

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("w-full py-12 sm:py-16 bg-muted/20", sectionStyle.className, className)}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div
          className={cn(
            "grid gap-8 items-center",
            isMobile || !data?.illustrationUrl ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12",
          )}
        >
          <div className={cn("space-y-6", !isMobile && data?.illustrationUrl && "lg:col-span-7")}>
            <div className="space-y-3">
              <div className="h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {data?.title || "Requisitos para começar"}
              </h2>
              {data?.subtitle && (
                <p className="text-sm text-muted-foreground leading-relaxed">{data.subtitle}</p>
              )}
            </div>

            {items.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum requisito configurado.</p>
            ) : (
              <div className={cn("grid gap-4", isMobile ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                {items.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="size-10 shrink-0 rounded-full border border-border bg-card flex items-center justify-center overflow-hidden p-1">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.title} className="size-full object-contain" />
                      ) : (
                        <CheckCircle2 className="size-4 text-primary" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm font-medium text-foreground">{item.title}</p>
                      {item.description && (
                        <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(data?.ctaLabel || data?.disclaimerText) && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2">
                {data?.ctaLabel && (
                  <Button
                    asChild
                    variant="default"
                    className={cn("h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 shrink-0", isMobile && "w-full")}
                  >
                    <a href={ctaHref}>
                      <span>{data.ctaLabel}</span>
                      <ArrowRight className="size-4" />
                    </a>
                  </Button>
                )}
                {data?.disclaimerText && (
                  <p className="text-2xs sm:text-xs text-muted-foreground leading-relaxed">
                    {data.disclaimerText}
                  </p>
                )}
              </div>
            )}
          </div>

          {data?.illustrationUrl && (
            <div className={cn("flex justify-center", !isMobile && "lg:col-span-5")}>
              <div className="rounded-3xl bg-accent/20 p-4 sm:p-6 max-w-md w-full">
                <img
                  src={data.illustrationUrl}
                  alt={data.title}
                  className="w-full h-auto object-contain rounded-2xl"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
