import React, { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { getSafeBuilderHref } from "@/lib/builder/safe-href";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingPlatformTabItem {
  label: string;
  title: string;
  description?: string;
  highlights?: string[];
  linkLabel?: string;
  linkHref?: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
}

export interface LandingPlatformTabsShowcaseData {
  surfaceTone?: "dark" | "light";
  title: string;
  subtitle?: string;
  tabs: LandingPlatformTabItem[];
}

export interface LandingPlatformTabsShowcaseProps {
  id?: string;
  data: LandingPlatformTabsShowcaseData;
  styling?: OmniBlockStyling;
  isEditing?: boolean;
  className?: string;
}

export const LandingPlatformTabsShowcase: React.FC<LandingPlatformTabsShowcaseProps> = ({
  id,
  data,
  styling,
  isEditing = false,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const tabs = Array.isArray(data?.tabs) ? data.tabs : [];
  const [activeIdx, setActiveIdx] = useState(0);
  const isDark = data?.surfaceTone !== "light";

  if (tabs.length === 0) return null;
  const activeTab = tabs[Math.min(activeIdx, tabs.length - 1)];
  const activeHref = activeTab.linkHref ? getSafeBuilderHref(activeTab.linkHref) || "#" : "#";
  const hasTabMedia = Boolean(activeTab.videoUrl || activeTab.imageUrl);
  const showMediaSlot = hasTabMedia || isEditing;

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn(
        "w-full py-14 sm:py-20",
        isDark ? "bg-foreground text-background" : "bg-muted/25 text-foreground",
        sectionStyle.className,
        className,
      )}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <h2 className="text-3xl sm:text-5xl font-bold tracking-tight">
            {data?.title || "Uma plataforma. Tudo para vender."}
          </h2>
          {data?.subtitle && (
            <p className={cn("text-sm sm:text-lg leading-relaxed", isDark ? "text-background/75" : "text-muted-foreground")}>
              {data.subtitle}
            </p>
          )}
        </div>

        <div className="flex justify-center">
          <div
            role="tablist"
            aria-label={data?.title || "Recursos da plataforma"}
            className={cn(
              "inline-flex flex-wrap items-center justify-center gap-1 rounded-2xl sm:rounded-full p-1 shrink-0",
              isDark ? "bg-background text-foreground" : "bg-card border border-border text-foreground",
            )}
          >
            {tabs.map((tab, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    "h-11 min-h-11 px-5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "bg-foreground text-background"
                      : "text-foreground hover:bg-muted",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          className={cn("grid gap-6 items-stretch", isMobile ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12")}
        >
          <div
            className={cn(
              "rounded-2xl bg-card text-card-foreground border border-border/50 p-6 sm:p-8 flex flex-col justify-between gap-6",
              !isMobile && (showMediaSlot ? "lg:col-span-5" : "lg:col-span-12"),
            )}
          >
            <div className="space-y-4">
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-snug">
                {activeTab.title}
              </h3>
              {activeTab.description && (
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {activeTab.description}
                </p>
              )}
              {Array.isArray(activeTab.highlights) && activeTab.highlights.length > 0 && (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {activeTab.highlights.map((item, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs font-medium text-foreground">
                      <CheckCircle2 className="size-4 text-primary shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {activeTab.linkLabel && (
              <div className="pt-2">
                <a
                  href={activeHref}
                  className="inline-flex h-11 min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                >
                  <span>{activeTab.linkLabel}</span>
                  <ArrowRight className="size-4" />
                </a>
              </div>
            )}
          </div>

          {showMediaSlot && (
            <div
              className={cn(
                "rounded-2xl overflow-hidden border border-border/30 bg-muted/20 flex items-center justify-center min-h-72",
                !isMobile && "lg:col-span-7",
              )}
            >
              {activeTab.videoUrl ? (
                <video
                  src={activeTab.videoUrl}
                  poster={activeTab.imageUrl || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  className="size-full object-cover aspect-video"
                />
              ) : activeTab.imageUrl ? (
                <img
                  src={activeTab.imageUrl}
                  alt={activeTab.title}
                  className="size-full object-cover aspect-video"
                />
              ) : (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-muted-foreground">
                    {activeTab.label}
                  </p>
                  <p className="text-xs text-muted-foreground/80">
                    Envie uma imagem ou vídeo desta aba no painel CMS.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
