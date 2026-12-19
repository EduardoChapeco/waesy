/**
 * BrandedAppBottomNav.tsx — Barra inferior nativa mobile do App Próprio.
 * Suporta 12 estilos configuráveis (floating_pill, solid, minimal, chatgpt_dock,
 * instagram_bar, center_fab, glass_morphism, pill_indicator, split_island,
 * underline_modern, vertical_notch, compact_icons) em z-30 (< z-50 overlays),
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
  centerActionKind?: "tab" | "ai_assistant" | "search" | "whatsapp" | "cart" | "account";
  builderMode: boolean;
  selectedTarget: BrandedAppSelectedTarget;
  onTabClick: (tab: AppNavTabConfig) => void;
  onSpecialAction?: (kind: "ai_assistant" | "search" | "whatsapp" | "cart" | "account") => void;
  renderTabIcon: (kind: AppNavTabConfig["kind"], className?: string) => React.ReactNode;
}

export function BrandedAppBottomNav({
  tabs,
  activeTabId,
  themeColor,
  navStyle = "floating_pill",
  showLabels = true,
  centerActionKind = "tab",
  builderMode,
  selectedTarget,
  onTabClick,
  onSpecialAction,
  renderTabIcon,
}: BrandedAppBottomNavProps) {
  if (tabs.length === 0) return null;

  const isFloatingContainer =
    navStyle === "floating_pill" ||
    navStyle === "chatgpt_dock" ||
    navStyle === "glass_morphism" ||
    navStyle === "split_island";
  const isMinimal = navStyle === "minimal";
  const isInstagram = navStyle === "instagram_bar";
  const isCenterFab = navStyle === "center_fab";
  const isPillIndicator = navStyle === "pill_indicator";
  const isUnderline = navStyle === "underline_modern";
  const isNotch = navStyle === "vertical_notch";
  const isChatGpt = navStyle === "chatgpt_dock";
  const isGlass = navStyle === "glass_morphism";
  const isSplitIsland = navStyle === "split_island";
  const effectiveShowLabels = navStyle === "compact_icons" ? false : showLabels;

  const centerIndex = isCenterFab && tabs.length >= 3 ? Math.floor(tabs.length / 2) : -1;
  const splitMainTabs = isSplitIsland && tabs.length >= 3 ? tabs.slice(0, -1) : tabs;
  const splitTailTab = isSplitIsland && tabs.length >= 3 ? tabs[tabs.length - 1] : null;

  const renderTabButton = (tab: AppNavTabConfig, idx: number, inTailIsland = false) => {
    const isSelected = activeTabId === tab.id;
    const isCenterAction = idx === centerIndex && !inTailIsland;
    const useSolidActive =
      (navStyle === "floating_pill" || navStyle === "chatgpt_dock" || navStyle === "glass_morphism") &&
      isSelected;

    return (
      <button
        key={tab.id}
        type="button"
        aria-label={tab.label}
        aria-current={isSelected ? "page" : undefined}
        onClick={() => {
          if (
            (isCenterAction || inTailIsland) &&
            centerActionKind !== "tab" &&
            onSpecialAction &&
            !builderMode
          ) {
            onSpecialAction(centerActionKind);
            return;
          }
          onTabClick(tab);
        }}
        style={
          isSelected && !useSolidActive && !isCenterAction
            ? ({ "--dyn-fg": themeColor } as React.CSSProperties)
            : undefined
        }
        className={cn(
          "relative min-h-11 px-2 py-1 flex flex-col items-center justify-center gap-1 text-2xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          inTailIsland ? "size-12 rounded-full shrink-0" : "flex-1 min-w-0",
          isChatGpt ? "rounded-full" : "rounded-xl",
          isCenterAction &&
            "-mt-5 size-12 rounded-full bg-primary text-primary-foreground border-4 border-background shrink-0 flex-none",
          !isCenterAction && useSolidActive
            ? isChatGpt
              ? "bg-background text-foreground font-bold"
              : "bg-primary text-primary-foreground font-bold"
            : !isCenterAction && isPillIndicator && isSelected
              ? "bg-primary/12 waesy-dyn-fg font-bold"
              : !isCenterAction && isSelected
                ? "waesy-dyn-fg font-extrabold"
                : !isCenterAction && isChatGpt
                  ? "text-background/75 hover:text-background font-medium"
                  : !isCenterAction
                    ? "text-muted-foreground hover:text-foreground font-medium"
                    : undefined,
        )}
      >
        {navStyle === "solid" && isSelected && (
          <span
            aria-hidden="true"
            className="absolute top-0 inset-x-3 h-1 rounded-full bg-primary"
          />
        )}
        {isUnderline && isSelected && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 inset-x-3 h-1 rounded-full bg-primary"
          />
        )}
        <span
          className={cn(
            "relative flex items-center justify-center shrink-0 transition-colors",
            isNotch && isSelected && "size-8 rounded-full bg-primary/12 ring-1 ring-primary/30",
          )}
        >
          {tab.icon_url ? (
            <img
              src={tab.icon_url}
              alt=""
              aria-hidden="true"
              className="size-5 object-contain shrink-0 rounded-sm"
            />
          ) : (
            renderTabIcon(
              tab.kind,
              cn(
                "shrink-0",
                isCenterAction ? "size-5" : isInstagram ? "size-6" : "size-5",
              ),
            )
          )}
          {tab.badge_text && (
            <span className="absolute -top-1 -right-2 px-1 rounded-full bg-destructive text-destructive-foreground text-2xs font-bold leading-tight">
              {tab.badge_text}
            </span>
          )}
        </span>
        {effectiveShowLabels && !isCenterAction && !inTailIsland && (
          <span className="whitespace-nowrap text-center leading-tight max-w-full">
            {tab.label}
          </span>
        )}
        {isMinimal && isSelected && (
          <span
            aria-hidden="true"
            className="size-1 rounded-full bg-primary"
          />
        )}
      </button>
    );
  };

  return (
    <>
      <div className="md:hidden pb-24" aria-hidden="true" />
      <nav
        data-app-chrome="bottom_nav"
        data-bottom-nav-style={navStyle}
        data-bottom-nav-labels={effectiveShowLabels ? "visible" : "hidden"}
        aria-label="Navegação inferior do aplicativo"
        className={cn(
          "md:hidden fixed bottom-0 inset-x-0 z-30 transition-colors",
          isFloatingContainer
            ? "px-3 pb-3 safe-area-bottom pb-safe pointer-events-none"
            : isInstagram
              ? "bg-card border-t border-border/70 safe-area-bottom pb-safe"
              : "bg-card/95 backdrop-blur border-t border-border safe-area-bottom pb-safe",
          builderMode && "cursor-pointer",
          !isFloatingContainer && builderMode && selectedTarget?.kind === "bottom_nav"
            ? "outline-2 outline-offset-2 outline-primary"
            : !isFloatingContainer && builderMode
              ? "hover:outline-1 hover:outline-primary/40"
              : undefined,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-around transition-colors",
            isSplitIsland
              ? "pointer-events-auto mx-auto max-w-md gap-2"
              : isFloatingContainer
                ? cn(
                    "pointer-events-auto mx-auto max-w-md px-2 py-2 gap-1",
                    isChatGpt
                      ? "rounded-full bg-foreground text-background border border-foreground/20"
                      : isGlass
                        ? "rounded-3xl border border-border/60 bg-card/65 backdrop-blur-xl"
                        : "rounded-2xl border border-border/80 waesy-app-glass-pill",
                    builderMode && selectedTarget?.kind === "bottom_nav"
                      ? "outline-2 outline-offset-2 outline-primary"
                      : builderMode
                        ? "hover:outline-1 hover:outline-primary/40"
                        : undefined,
                  )
                : isInstagram
                  ? "px-2 py-2"
                  : "px-1 py-2",
          )}
        >
          {isSplitIsland && splitTailTab ? (
            <>
              <div
                className={cn(
                  "flex-1 min-w-0 flex items-center justify-around rounded-full border border-border/80 bg-card/95 backdrop-blur px-2 py-2 gap-1",
                  builderMode && selectedTarget?.kind === "bottom_nav"
                    ? "outline-2 outline-offset-2 outline-primary"
                    : builderMode
                      ? "hover:outline-1 hover:outline-primary/40"
                      : undefined,
                )}
              >
                {splitMainTabs.map((tab, idx) => renderTabButton(tab, idx))}
              </div>
              <div className="rounded-full border border-border/80 bg-primary text-primary-foreground p-1 shrink-0">
                {renderTabButton(splitTailTab, splitMainTabs.length, true)}
              </div>
            </>
          ) : (
            tabs.map((tab, idx) => renderTabButton(tab, idx))
          )}
        </div>
      </nav>
    </>
  );
}
