import React from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingWaveDualCardItem {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

export interface LandingWaveDualCardsData {
  surfaceTone?: "dark" | "light";
  waveEnabled?: boolean;
  title: string;
  subtitle?: string;
  cards: LandingWaveDualCardItem[];
  ctaLabel?: string;
  ctaHref?: string;
}

export interface LandingWaveDualCardsProps {
  id?: string;
  data: LandingWaveDualCardsData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingWaveDualCards: React.FC<LandingWaveDualCardsProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const isDark = data?.surfaceTone === "dark";
  const waveEnabled = false;
  const cards = Array.isArray(data?.cards) ? data.cards : [];
  const ctaHref = getSafeBuilderHref(data?.ctaHref || "#") || "#";

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn(
        "relative w-full overflow-hidden border-y border-border/50",
        isDark ? "bg-foreground text-background" : "bg-muted/25 text-foreground",
        sectionStyle.className,
        className,
      )}
    >
      {waveEnabled && (
        <div className="w-full overflow-hidden leading-none bg-background" aria-hidden="true">
          <svg
            viewBox="0 0 1440 72"
            preserveAspectRatio="none"
            className={cn(
              "w-full h-10 sm:h-16 block",
              isDark ? "fill-foreground" : "fill-muted/30",
            )}
          >
            <path d="M0,44 C360,-10 720,84 1080,28 C1260,0 1380,16 1440,36 L1440,72 L0,72 Z" />
          </svg>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="mx-auto h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {data?.title || "O que se encaixa melhor no que você quer fazer?"}
          </h2>
          {data?.subtitle && (
            <p className={cn("text-sm sm:text-base leading-relaxed", isDark ? "text-background/80" : "text-muted-foreground")}>
              {data.subtitle}
            </p>
          )}
        </div>

        {cards.length === 0 ? (
          <p className="text-center text-xs opacity-75">Nenhum card configurado.</p>
        ) : (
          <div className={cn("grid gap-6", isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2")}>
            {cards.map((card, idx) => (
              <article
                key={idx}
                className={cn(
                  "rounded-2xl overflow-hidden bg-card text-card-foreground border border-border/30 grid",
                  isMobile || !card.imageUrl ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
                )}
              >
                {card.imageUrl && (
                  <div className="aspect-video sm:aspect-auto sm:h-full bg-muted overflow-hidden">
                    <img
                      src={card.imageUrl}
                      alt={card.title}
                      className="size-full object-cover"
                    />
                  </div>
                )}
                <div className="p-6 flex flex-col justify-center space-y-2">
                  <h3 className="text-base sm:text-lg font-bold text-foreground">{card.title}</h3>
                  {card.description && (
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {card.description}
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {data?.ctaLabel && (
          <div className="flex justify-center pt-2">
            <Button
              asChild
              variant="default"
              className={cn("h-11 min-h-11 px-7 rounded-lg text-sm font-semibold gap-2", isMobile && "w-full")}
            >
              <a href={ctaHref}>
                <span>{data.ctaLabel}</span>
                <ArrowRight className="size-4" />
              </a>
            </Button>
          </div>
        )}
      </div>

      {waveEnabled && (
        <div className="w-full overflow-hidden leading-none bg-background" aria-hidden="true">
          <svg
            viewBox="0 0 1440 72"
            preserveAspectRatio="none"
            className={cn(
              "w-full h-10 sm:h-16 block",
              isDark ? "fill-foreground" : "fill-muted/30",
            )}
          >
            <path d="M0,0 L1440,0 L1440,28 C1120,76 760,-8 360,44 C180,68 60,52 0,32 Z" />
          </svg>
        </div>
      )}
    </section>
  );
};
