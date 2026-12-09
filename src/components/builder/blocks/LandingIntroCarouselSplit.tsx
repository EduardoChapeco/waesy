import React, { useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingIntroCarouselSlide {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

export interface LandingIntroCarouselSplitData {
  layout?: "sticky_left" | "header_controls";
  title: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaHref?: string;
  slides: LandingIntroCarouselSlide[];
}

export interface LandingIntroCarouselSplitProps {
  id?: string;
  data: LandingIntroCarouselSplitData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingIntroCarouselSplit: React.FC<LandingIntroCarouselSplitProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeDot, setActiveDot] = useState(0);
  const slides = Array.isArray(data?.slides) ? data.slides : [];
  const isStickyLeft = (data?.layout || "sticky_left") === "sticky_left" && !isMobile;
  const ctaHref = getSafeBuilderHref(data?.ctaHref || "#") || "#";

  const scrollByCard = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.75));
    el.scrollBy({ left: dir * step, behavior: "smooth" });
    setActiveDot((prev) => Math.max(0, Math.min(slides.length - 1, prev + dir)));
  };

  if (slides.length === 0) return null;

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("w-full py-12 sm:py-16 bg-background", sectionStyle.className, className)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div
          className={cn(
            "grid gap-8 items-start",
            isStickyLeft ? "grid-cols-1 lg:grid-cols-12" : "grid-cols-1",
          )}
        >
          <div
            className={cn(
              "space-y-4",
              isStickyLeft
                ? "lg:col-span-4"
                : "flex flex-col sm:flex-row sm:items-end justify-between gap-4",
            )}
          >
            <div className="space-y-3 max-w-xl">
              <div className="h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {data?.title || "Explore as possibilidades"}
              </h2>
              {data?.subtitle && (
                <p className="text-sm text-muted-foreground leading-relaxed">{data.subtitle}</p>
              )}
              {isStickyLeft && data?.ctaLabel && (
                <div className="pt-2">
                  <Button asChild variant="default" className="h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2">
                    <a href={ctaHref}>
                      <span>{data.ctaLabel}</span>
                      <ArrowRight className="size-4" />
                    </a>
                  </Button>
                </div>
              )}
            </div>

            {!isStickyLeft && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => scrollByCard(-1)}
                  aria-label="Anterior"
                  className="size-11 min-h-11 min-w-11 rounded-full border border-border bg-card flex items-center justify-center hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollByCard(1)}
                  aria-label="Seguinte"
                  className="size-11 min-h-11 min-w-11 rounded-full border border-border bg-card flex items-center justify-center hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowRight className="size-4" />
                </button>
              </div>
            )}
          </div>

          <div className={cn("space-y-4 min-w-0", isStickyLeft && "lg:col-span-8")}>
            <div
              ref={trackRef}
              className={cn(
                "grid gap-4",
                isMobile ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
              )}
            >
              {slides.slice(activeDot, activeDot + (isMobile ? 1 : 3)).map((slide, idx) => (
                <article
                  key={idx}
                  className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
                >
                  {slide.imageUrl && (
                    <div className="aspect-video w-full bg-muted overflow-hidden">
                      <img
                        src={slide.imageUrl}
                        alt={slide.title}
                        className="size-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-2 flex-1">
                    <h3 className="text-sm sm:text-base font-bold text-foreground">{slide.title}</h3>
                    {slide.description && (
                      <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        {slide.description}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {isStickyLeft && slides.length > 1 && (
              <div className="flex items-center justify-center gap-1 pt-1">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Ir para slide ${idx + 1}`}
                    onClick={() => setActiveDot(idx)}
                    className="size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className={cn(
                        "h-3 w-3 rounded-full transition-colors",
                        activeDot === idx ? "bg-primary" : "bg-border",
                      )}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
