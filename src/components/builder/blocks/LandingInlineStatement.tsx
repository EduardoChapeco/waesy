import React from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingInlineStatementSegment {
  text: string;
  imageUrl?: string | null;
}

export interface LandingInlineStatementData {
  segments: LandingInlineStatementSegment[];
  ctaLabel?: string;
  ctaHref?: string;
}

export interface LandingInlineStatementProps {
  id?: string;
  data: LandingInlineStatementData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingInlineStatement: React.FC<LandingInlineStatementProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const segments = Array.isArray(data?.segments) ? data.segments : [];
  const ctaHref = getSafeBuilderHref(data?.ctaHref || "#") || "#";

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("w-full py-12 sm:py-20 bg-background", sectionStyle.className, className)}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-8">
        {segments.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum segmento configurado.</p>
        ) : (
          <h2
            className={cn(
              "font-bold tracking-tight text-foreground leading-tight",
              isMobile ? "text-2xl" : "text-3xl sm:text-5xl",
            )}
          >
            {segments.map((seg, idx) => (
              <React.Fragment key={idx}>
                {seg.imageUrl && (
                  <span className="inline-flex align-middle mx-2 h-9 w-16 sm:h-12 sm:w-24 rounded-full overflow-hidden border border-border bg-muted">
                    <img src={seg.imageUrl} alt={seg.text} className="size-full object-cover" />
                  </span>
                )}
                <span>{seg.text} </span>
              </React.Fragment>
            ))}
          </h2>
        )}

        {data?.ctaLabel && (
          <div className="flex justify-center">
            <Button
              asChild
              variant="default"
              className={cn("h-12 min-h-11 px-7 rounded-2xl text-sm font-semibold gap-2", isMobile && "w-full")}
            >
              <a href={ctaHref}>
                <span>{data.ctaLabel}</span>
                <ArrowRight className="size-4" />
              </a>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
};
