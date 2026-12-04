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

export function shouldRenderKanbanStageNavigator(params: {
  stageCount: number;
  showOnDesktop?: boolean;
  onlyWhenOverflow?: boolean;
  hasHorizontalOverflow?: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
}): boolean {
  if (params.stageCount <= 1) return false;
  if (!params.showOnDesktop) return true;
  if (params.onlyWhenOverflow === false) return true;
  const hasOverflow =
    params.hasHorizontalOverflow ?? (params.canScrollLeft || params.canScrollRight);
  return hasOverflow;
}

export function useKanbanHorizontalScroll(columnCount: number) {
  const elRef = React.useRef<HTMLDivElement | null>(null);
  const [containerEl, setContainerEl] = React.useState<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);
  const [hasOverflow, setHasOverflow] = React.useState(false);
  const [activeStageId, setActiveStageId] = React.useState<string | null>(null);

  const scrollContainerRef = React.useCallback((node: HTMLDivElement | null) => {
    elRef.current = node;
    setContainerEl(node);
  }, []);

  const updateScrollBounds = React.useCallback(() => {
    const el = elRef.current;
    if (!el) {
      setHasOverflow(false);
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setHasOverflow(el.scrollWidth > el.clientWidth + 8);
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  React.useEffect(() => {
    updateScrollBounds();
    const rafId =
      typeof window !== "undefined"
        ? window.requestAnimationFrame(() => updateScrollBounds())
        : 0;
    const el = containerEl;
    if (!el) {
      return () => {
        if (rafId && typeof window !== "undefined") window.cancelAnimationFrame(rafId);
      };
    }
    const onScroll = () => updateScrollBounds();
    el.addEventListener("scroll", onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => updateScrollBounds());
      ro.observe(el);
    }
    window.addEventListener("resize", updateScrollBounds);
    return () => {
      if (rafId && typeof window !== "undefined") window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollBounds);
      ro?.disconnect();
    };
  }, [columnCount, containerEl, updateScrollBounds]);

  const scrollByStep = React.useCallback((direction: "left" | "right") => {
    const el = elRef.current;
    if (!el) return;
    const step = Math.max(320, Math.round(el.clientWidth * 0.7));
    el.scrollBy({ left: direction === "left" ? -step : step, behavior: "smooth" });
  }, []);

  const scrollToColumn = React.useCallback((stageId: string) => {
    setActiveStageId(stageId);
    const container = elRef.current;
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
    hasOverflow,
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
  /** Por padrão false: no desktop as colunas já exibem seus cabeçalhos (evita faixa duplicada); no mobile mantém abas táteis. */
  showOnDesktop?: boolean;
  /** Aplicado apenas quando showOnDesktop=true: oculta se não houver overflow horizontal. */
  onlyWhenOverflow?: boolean;
  /** Sinalizador explícito de overflow horizontal calculado pelo container de rolagem. */
  hasHorizontalOverflow?: boolean;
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
  showOnDesktop = false,
  onlyWhenOverflow = true,
  hasHorizontalOverflow,
  onSelectStage,
  onScrollLeft,
  onScrollRight,
  className,
}: KanbanStageNavigatorBarProps) {
  if (
    !shouldRenderKanbanStageNavigator({
      stageCount: stages.length,
      showOnDesktop,
      onlyWhenOverflow,
      hasHorizontalOverflow,
      canScrollLeft,
      canScrollRight,
    })
  ) {
    return null;
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 w-full min-w-0",
        !showOnDesktop && "sm:hidden",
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
                "shrink-0 inline-flex items-center gap-2 h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-xl border text-xs font-semibold transition-colors motion-reduce:transition-none whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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

      {showOnDesktop && (canScrollLeft || canScrollRight) && (
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onScrollLeft}
            disabled={!canScrollLeft}
            aria-label="Rolar funil para esquerda"
            className="h-11 w-11 min-h-11 sm:h-9 sm:w-9 sm:min-h-9 rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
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
            className="h-11 w-11 min-h-11 sm:h-9 sm:w-9 sm:min-h-9 rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

export interface KanbanEdgeScrollControlsProps {
  canScrollLeft: boolean;
  canScrollRight: boolean;
  onScrollLeft: () => void;
  onScrollRight: () => void;
}

/** Setas laterais discretas (0px de altura extra no topo) para rolar quadros Kanban com 5+ colunas no desktop. */
export function KanbanEdgeScrollControls({
  canScrollLeft,
  canScrollRight,
  onScrollLeft,
  onScrollRight,
}: KanbanEdgeScrollControlsProps) {
  if (!canScrollLeft && !canScrollRight) return null;

  return (
    <>
      {canScrollLeft && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onScrollLeft}
          aria-label="Rolar colunas para esquerda"
          className="hidden sm:inline-flex absolute left-2 top-1/2 -translate-y-1/2 z-20 h-11 w-11 min-h-11 sm:h-9 sm:w-9 sm:min-h-9 rounded-full bg-background/95 border-border text-foreground hover:bg-muted cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-4" />
        </Button>
      )}
      {canScrollRight && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onScrollRight}
          aria-label="Rolar colunas para direita"
          className="hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 z-20 h-11 w-11 min-h-11 sm:h-9 sm:w-9 sm:min-h-9 rounded-full bg-background/95 border-border text-foreground hover:bg-muted cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight className="size-4" />
        </Button>
      )}
    </>
  );
}
