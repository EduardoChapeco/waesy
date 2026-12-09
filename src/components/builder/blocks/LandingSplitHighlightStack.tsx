import React from "react";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingSplitHighlightItem {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

export interface LandingSplitHighlightStackData {
  title: string;
  subtitle?: string;
  highlightTitle: string;
  highlightImageUrl?: string | null;
  highlightTone?: "accent" | "primary" | "dark";
  items: LandingSplitHighlightItem[];
}

export interface LandingSplitHighlightStackProps {
  id?: string;
  data: LandingSplitHighlightStackData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingSplitHighlightStack: React.FC<LandingSplitHighlightStackProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const items = Array.isArray(data?.items) ? data.items : [];
  const toneClass =
    data?.highlightTone === "dark"
      ? "bg-foreground text-background"
      : data?.highlightTone === "primary"
        ? "bg-primary text-primary-foreground"
        : "bg-accent text-accent-foreground";

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("w-full py-12 sm:py-16 bg-background", sectionStyle.className, className)}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="mx-auto h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {data?.title || "Como funciona?"}
          </h2>
          {data?.subtitle && (
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              {data.subtitle}
            </p>
          )}
        </div>

        <div className={cn("grid gap-6 items-stretch", isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12")}>
          <div
            className={cn(
              "rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 overflow-hidden",
              toneClass,
              !isMobile && "lg:col-span-5",
            )}
          >
            <h3 className="text-2xl sm:text-3xl font-bold leading-snug max-w-xs">
              {data?.highlightTitle || "Uma nova oportunidade para fazer seu negócio crescer"}
            </h3>
            {data?.highlightImageUrl && (
              <div className="mt-auto pt-2 flex justify-end">
                <img
                  src={data.highlightImageUrl}
                  alt={data.highlightTitle}
                  className="max-h-56 w-auto object-contain rounded-xl"
                />
              </div>
            )}
          </div>

          <div className={cn("space-y-4", !isMobile && "lg:col-span-7")}>
            {items.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum item configurado.</p>
            ) : (
              items.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-border bg-card p-5 sm:p-6 flex items-center gap-4 sm:gap-5"
                >
                  {item.imageUrl && (
                    <div className="size-16 sm:size-20 shrink-0 rounded-xl bg-muted/40 overflow-hidden flex items-center justify-center p-1">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="size-full object-contain"
                      />
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <h4 className="text-sm sm:text-base font-bold text-foreground">{item.title}</h4>
                    {item.description && (
                      <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
