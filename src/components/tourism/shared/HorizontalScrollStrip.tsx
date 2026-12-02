import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface HorizontalScrollStripProps {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  stepPx?: number;
  ariaLabel?: string;
}

/**
 * Faixa de rolagem horizontal acessível para desktop (roda do mouse + setas) e mobile (toque).
 * Exibe controles de navegação apenas quando há conteúdo excedente.
 */
export function HorizontalScrollStrip({
  children,
  className,
  contentClassName,
  stepPx = 220,
  ariaLabel = "Navegação horizontal",
}: HorizontalScrollStripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScrollLeft > 2 && el.scrollLeft < maxScrollLeft - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollState();

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScrollState) : null;
    ro?.observe(el);
    window.addEventListener("resize", updateScrollState);

    return () => {
      el.removeEventListener("wheel", handleWheel);
      ro?.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState, children]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * stepPx, behavior: "smooth" });
  };

  return (
    <div
      className={cn("relative flex items-center gap-1 min-w-0 w-full", className)}
      role="region"
      aria-label={ariaLabel}
    >
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByDirection(-1)}
          aria-label="Rolar para a esquerda"
          className="shrink-0 flex items-center justify-center size-11 rounded-lg border border-border/60 bg-background text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-4" />
        </button>
      )}

      <div
        ref={scrollerRef}
        onScroll={updateScrollState}
        className={cn(
          "flex items-center flex-1 min-w-0 overflow-x-auto carousel snap-x no-scrollbar scroll-smooth",
          contentClassName,
        )}
      >
        {children}
      </div>

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByDirection(1)}
          aria-label="Rolar para a direita"
          className="shrink-0 flex items-center justify-center size-11 rounded-lg border border-border/60 bg-background text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className="size-4" />
        </button>
      )}
    </div>
  );
}
