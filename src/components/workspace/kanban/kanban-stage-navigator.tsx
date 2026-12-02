import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getKanbanColumnDotClass } from "@/lib/niches/kanban-niche-taxonomy";
import { cn } from "@/lib/utils";

export interface KanbanStageNavItem {
  id: string;
  label: string;
  count: number;
  color?: string | null;
}

export function useKanbanHorizontalScroll(columnCount: number) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);
  const [activeStageId, setActiveStageId] = React.useState<string | null>(null);

  const updateScrollBounds = React.useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  React.useEffect(() => {
    updateScrollBounds();
    const el = scrollContainerRef.current;
    if (!el) return;
    const onScroll = () => updateScrollBounds();
    el.addEventListener("scroll", onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => updateScrollBounds());
      ro.observe(el);
    }
    window.addEventListener("resize", updateScrollBounds);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollBounds);
      ro?.disconnect();
    };
  }, [columnCount, updateScrollBounds]);

  const scrollByStep = React.useCallback((direction: "left" | "right") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(320, Math.round(el.clientWidth * 0.7));
    el.scrollBy({ left: direction === "left" ? -step : step, behavior: "smooth" });
  }, []);

  const scrollToColumn = React.useCallback((stageId: string) => {
    setActiveStageId(stageId);
    const container = scrollContainerRef.current;
    if (!container) return;
    const target = container.querySelector(`[data-kanban-col="${stageId}"]`) as HTMLElement | null;
    if (target) {
      const targetLeft = target.offsetLeft - (container.clientWidth - target.clientWidth) / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
    }
  }, []);

  return {
    scrollContainerRef,
    canScrollLeft,
    canScrollRight,
    activeStageId,
    scrollByStep,
    scrollToColumn,
    updateScrollBounds,
  };
}

export interface KanbanStageNavigatorBarProps {
  stages: KanbanStageNavItem[];
  activeStageId?: string | null;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  onSelectStage: (stageId: string) => void;
  onScrollLeft: () => void;
  onScrollRight: () => void;
  className?: string;
}

export function KanbanStageNavigatorBar({
  stages,
  activeStageId,
  canScrollLeft,
  canScrollRight,
  onSelectStage,
  onScrollLeft,
  onScrollRight,
  className,
}: KanbanStageNavigatorBarProps) {
  if (stages.length <= 1) return null;

  return (
    <div
      className={cn(
        "flex items-center gap-2 w-full min-w-0",
        className,
      )}
    >
      <div
        role="tablist"
        aria-label="Etapas do funil"
        className="scroll-area-carousel flex items-center gap-2 overflow-x-auto flex-1 min-w-0 py-1"
      >
        {stages.map((stage) => {
          const isSelected = activeStageId === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectStage(stage.id)}
              className={cn(
                "shrink-0 inline-flex items-center gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "bg-foreground text-background border-foreground"
                  : stage.count > 0
                  ? "bg-card text-foreground border-border hover:bg-muted/60"
                  : "bg-muted/40 text-muted-foreground border-border/60 hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "size-2 rounded-full shrink-0",
                  isSelected ? "bg-background" : getKanbanColumnDotClass(stage.color),
                )}
              />
              <span>{stage.label}</span>
              <span
                className={cn(
                  "px-2 py-0 h-5 inline-flex items-center rounded-md text-2xs font-mono tabular-nums font-bold",
                  isSelected
                    ? "bg-background/20 text-background"
                    : stage.count > 0
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {stage.count}
              </span>
            </button>
          );
        })}
      </div>

      {(canScrollLeft || canScrollRight) && (
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onScrollLeft}
            disabled={!canScrollLeft}
            aria-label="Rolar funil para esquerda"
            className="h-11 w-11 min-h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onScrollRight}
            disabled={!canScrollRight}
            aria-label="Rolar funil para direita"
            className="h-11 w-11 min-h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
