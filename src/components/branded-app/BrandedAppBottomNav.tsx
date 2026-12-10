/**
 * BrandedAppBottomNav.tsx — Barra inferior nativa mobile do App Próprio.
 * Operando em z-30 (< z-50 overlays) com seleção no Modo Construtor e touch targets >= 44px.
 */

import React from "react";
import { cn } from "@/lib/utils";
import type { AppNavTabConfig, BrandedAppSelectedTarget } from "@/types/branded-app";

export interface BrandedAppBottomNavProps {
  tabs: AppNavTabConfig[];
  activeTabId?: string;
  themeColor: string;
  builderMode: boolean;
  selectedTarget: BrandedAppSelectedTarget;
  onTabClick: (tab: AppNavTabConfig) => void;
  renderTabIcon: (kind: AppNavTabConfig["kind"], className?: string) => React.ReactNode;
}

export function BrandedAppBottomNav({
  tabs,
  activeTabId,
  themeColor,
  builderMode,
  selectedTarget,
  onTabClick,
  renderTabIcon,
}: BrandedAppBottomNavProps) {
  if (tabs.length === 0) return null;

  return (
    <>
      <div className="md:hidden pb-20" aria-hidden="true" />
      <nav
        data-app-chrome="bottom_nav"
        aria-label="Navegação inferior do aplicativo"
        className={cn(
          "md:hidden fixed bottom-0 inset-x-0 z-30 bg-card/95 backdrop-blur border-t border-border safe-area-bottom pb-safe transition-colors",
          builderMode && "cursor-pointer",
          builderMode && selectedTarget?.kind === "bottom_nav"
            ? "outline-2 outline-offset-2 outline-primary"
            : builderMode
              ? "hover:outline-1 hover:outline-primary/40"
              : undefined,
        )}
      >
        <div className="flex items-center justify-around px-1 py-2">
          {tabs.map((tab) => {
            const isSelected = activeTabId === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabClick(tab)}
                style={isSelected ? ({ "--dyn-fg": themeColor } as React.CSSProperties) : undefined}
                className={cn(
                  "min-h-11 flex-1 px-2 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected ? "waesy-dyn-fg font-extrabold" : "text-muted-foreground font-medium",
                )}
              >
                {renderTabIcon(tab.kind, "size-5 shrink-0")}
                <span className="truncate max-w-20">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
