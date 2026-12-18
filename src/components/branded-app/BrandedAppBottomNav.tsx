/**
 * BrandedAppBottomNav.tsx — Barra inferior nativa mobile do App Próprio.
 * Suporta 3 estilos configuráveis (floating_pill, solid, minimal) em z-30 (< z-50 overlays),
 * com seleção no Modo Construtor e touch targets >= 44px.
 */

import React from "react";
import { cn } from "@/lib/utils";
import type {
  AppBottomNavStyle,
  AppNavTabConfig,
  BrandedAppSelectedTarget,
} from "@/types/branded-app";

export interface BrandedAppBottomNavProps {
  tabs: AppNavTabConfig[];
  activeTabId?: string;
  themeColor: string;
  navStyle?: AppBottomNavStyle;
  showLabels?: boolean;
  builderMode: boolean;
  selectedTarget: BrandedAppSelectedTarget;
  onTabClick: (tab: AppNavTabConfig) => void;
  renderTabIcon: (kind: AppNavTabConfig["kind"], className?: string) => React.ReactNode;
}

export function BrandedAppBottomNav({
  tabs,
  activeTabId,
  themeColor,
  navStyle = "floating_pill",
  showLabels = true,
  builderMode,
  selectedTarget,
  onTabClick,
  renderTabIcon,
}: BrandedAppBottomNavProps) {
  if (tabs.length === 0) return null;

  const isFloating = navStyle === "floating_pill";
  const isMinimal = navStyle === "minimal";

  return (
    <>
      <div className="md:hidden pb-24" aria-hidden="true" />
      <nav
        data-app-chrome="bottom_nav"
        data-bottom-nav-style={navStyle}
        data-bottom-nav-labels={showLabels ? "visible" : "hidden"}
        aria-label="Navegação inferior do aplicativo"
        className={cn(
          "md:hidden fixed bottom-0 inset-x-0 z-30 transition-colors",
          isFloating
            ? "px-3 pb-3 safe-area-bottom pb-safe pointer-events-none"
            : "bg-card/95 backdrop-blur border-t border-border safe-area-bottom pb-safe",
          builderMode && "cursor-pointer",
          !isFloating && builderMode && selectedTarget?.kind === "bottom_nav"
            ? "outline-2 outline-offset-2 outline-primary"
            : !isFloating && builderMode
              ? "hover:outline-1 hover:outline-primary/40"
              : undefined,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-around transition-colors",
            isFloating
              ? cn(
                  "pointer-events-auto mx-auto max-w-md rounded-2xl border border-border/80 waesy-app-glass-pill px-2 py-2 gap-1",
                  builderMode && selectedTarget?.kind === "bottom_nav"
                    ? "outline-2 outline-offset-2 outline-primary"
                    : builderMode
                      ? "hover:outline-1 hover:outline-primary/40"
                      : undefined,
                )
              : "px-1 py-2",
          )}
        >
          {tabs.map((tab) => {
            const isSelected = activeTabId === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-label={tab.label}
                aria-current={isSelected ? "page" : undefined}
                onClick={() => onTabClick(tab)}
                style={
                  isSelected && !isFloating
                    ? ({ "--dyn-fg": themeColor } as React.CSSProperties)
                    : undefined
                }
                className={cn(
                  "relative min-h-11 flex-1 px-2 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isFloating && isSelected
                    ? "bg-primary text-primary-foreground font-bold"
                    : isSelected
                      ? "waesy-dyn-fg font-extrabold"
                      : "text-muted-foreground hover:text-foreground font-medium",
                )}
              >
                {!isFloating && !isMinimal && isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-primary"
                  />
                )}
                {tab.icon_url ? (
                  <img
                    src={tab.icon_url}
                    alt=""
                    aria-hidden="true"
                    className="size-5 object-contain shrink-0 rounded-sm"
                  />
                ) : (
                  renderTabIcon(tab.kind, "size-5 shrink-0")
                )}
                {tab.badge_text && (
                  <span className="absolute top-1 right-2 px-1 rounded-full bg-destructive text-destructive-foreground text-2xs font-bold leading-tight">
                    {tab.badge_text}
                  </span>
                )}
                {showLabels && (
                  <span className="truncate max-w-18 leading-tight">{tab.label}</span>
                )}
                {isMinimal && isSelected && (
                  <span
                    aria-hidden="true"
                    className="size-1 rounded-full bg-primary"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
