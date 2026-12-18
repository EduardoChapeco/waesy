import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import type { PortalTabKey } from "@/lib/tourism/traveler-portal-normalization";

export interface PortalNavTabItem {
  id: PortalTabKey;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface TravelerPortalNavProps {
  tabs: PortalNavTabItem[];
  activeTab: PortalTabKey;
  onSelectTab: (tab: PortalTabKey) => void;
}

export function TravelerPortalNav({
  tabs,
  activeTab,
  onSelectTab,
}: TravelerPortalNavProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateScrollState();
    window.addEventListener("resize", updateScrollState);
    return () => window.removeEventListener("resize", updateScrollState);
  }, [tabs.length]);

  const scrollByAmount = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  return (
    <nav
      aria-label="Navegação da viagem"
      className="w-full sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByAmount(-240)}
            aria-label="Rolar abas para a esquerda"
            className="hidden sm:inline-flex size-11 min-h-11 min-w-11 shrink-0 rounded-xl border border-border bg-card hover:bg-muted items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft className="size-4" />
          </button>
        )}

        <div
          ref={scrollerRef}
          onScroll={updateScrollState}
          role="tablist"
          className="tab-list flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar flex-1 py-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`h-11 min-h-11 px-4 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badgeCount === "number" && tab.badgeCount > 0 && (
                  <span
                    className={`px-2 py-1 rounded-full text-2xs font-bold tabular-nums ${
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-background text-foreground"
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByAmount(240)}
            aria-label="Rolar abas para a direita"
            className="hidden sm:inline-flex size-11 min-h-11 min-w-11 shrink-0 rounded-xl border border-border bg-card hover:bg-muted items-center justify-center text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronRight className="size-4" />
          </button>
        )}
      </div>
    </nav>
  );
}
