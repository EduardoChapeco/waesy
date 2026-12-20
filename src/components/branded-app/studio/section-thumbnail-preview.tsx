/**
 * section-thumbnail-preview.tsx — Miniaturas visuais fiéis à anatomia de cada seção
 * e mini-mockups de tela de templates para o App Studio.
 * 100% tokens semânticos, zero hex hardcoded, zero classes arbitrárias.
 */

import React from "react";
import { cn } from "@/lib/utils";
import type { BrandedAppSectionType } from "@/types/branded-app";

export function SectionThumbnailPreview({
  type,
  className,
}: {
  type: BrandedAppSectionType;
  className?: string;
}) {
  const frameCls = cn(
    "w-full h-16 rounded-lg border border-border/80 bg-muted/35 p-2 overflow-hidden flex flex-col justify-between select-none",
    className,
  );

  // Split Banner / Chef Special
  if (type === "split_banner" || type === "chef_special_banner" || type === "landing_split_highlight_stack") {
    return (
      <div className={cn(frameCls, "flex-row gap-2 items-stretch")} aria-hidden="true">
        <div className="flex-1 flex flex-col justify-center gap-1">
          <span className="h-1.5 w-8 rounded-full bg-primary/50" />
          <span className="h-2 w-full rounded-sm bg-foreground/70" />
          <span className="h-1.5 w-10 rounded-full bg-primary" />
        </div>
        <div className="flex-1 rounded-md bg-primary/15 border border-primary/20" />
      </div>
    );
  }

  // Countdown / Flash Sale
  if (type === "countdown_timer" || type === "flash_sale_hero") {
    return (
      <div className={cn(frameCls, "bg-primary/15 border-primary/30")} aria-hidden="true">
        <span className="h-1.5 w-12 rounded-full bg-primary" />
        <div className="flex items-center gap-1">
          <span className="h-5 flex-1 rounded bg-primary/25" />
          <span className="h-5 flex-1 rounded bg-primary/25" />
          <span className="h-5 flex-1 rounded bg-primary/25" />
          <span className="h-5 flex-1 rounded bg-primary/25" />
        </div>
      </div>
    );
  }

  // Tourism Quote Hero / Travel Quoter / Search
  if (type === "tourism_quote_hero" || type === "travel_api_quoter" || type === "search_explore_bar") {
    return (
      <div className={frameCls} aria-hidden="true">
        <span className="h-2 w-16 rounded-sm bg-foreground/70" />
        <div className="flex gap-1">
          <span className="h-4 flex-1 rounded-md border border-border bg-background" />
          <span className="h-4 w-7 rounded-md bg-primary" />
        </div>
        <div className="flex gap-1">
          <span className="h-2 w-6 rounded-full bg-primary/25" />
          <span className="h-2 w-6 rounded-full bg-primary/25" />
          <span className="h-2 w-6 rounded-full bg-primary/25" />
        </div>
      </div>
    );
  }

  // Bento / Mosaic
  if (type === "bento_tetris_grid" || type === "mosaic_banners") {
    return (
      <div className={cn(frameCls, "flex-row gap-1 items-stretch")} aria-hidden="true">
        <div className="flex-2 rounded-md bg-primary/20 border border-primary/30" />
        <div className="flex-1 flex flex-col gap-1">
          <div className="flex-1 rounded-md bg-card border border-border" />
          <div className="flex-1 rounded-md bg-card border border-border" />
        </div>
      </div>
    );
  }

  // Dock / Categories / Pills / CVC Dock
  if (
    type === "buttons_dock" ||
    type === "category_icon_grid" ||
    type === "subcategory_pills" ||
    type === "tourism_cvc_dock" ||
    type === "stories_ring"
  ) {
    const isCircle = type === "stories_ring";
    return (
      <div className={cn(frameCls, "flex-row items-center justify-between gap-2")} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-1">
            <span
              className={cn(
                "size-6 bg-primary/15 border border-primary/30",
                isCircle ? "rounded-full" : "rounded-lg",
              )}
            />
            <span className="h-1 w-5 rounded-full bg-muted-foreground/40" />
          </div>
        ))}
      </div>
    );
  }

  // Pricing / Size Guide Table
  if (type === "service_pricing_table" || type === "size_guide_table") {
    return (
      <div className={cn(frameCls, "flex-row gap-2 items-stretch")} aria-hidden="true">
        <div className="flex-1 rounded-md border border-border bg-card p-1 flex flex-col justify-between">
          <span className="h-1.5 w-8 rounded bg-foreground/60" />
          <span className="h-1 w-full rounded bg-muted" />
          <span className="h-2 w-full rounded bg-muted" />
        </div>
        <div className="flex-1 rounded-md border border-primary/60 bg-primary/10 p-1 flex flex-col justify-between">
          <span className="h-1.5 w-8 rounded bg-primary" />
          <span className="h-1 w-full rounded bg-primary/30" />
          <span className="h-2 w-full rounded bg-primary" />
        </div>
      </div>
    );
  }

  // Before / After Slider
  if (type === "before_after_slider") {
    return (
      <div className={cn(frameCls, "relative flex-row p-0 gap-0")} aria-hidden="true">
        <div className="flex-1 bg-muted" />
        <div className="w-0.5 bg-primary" />
        <div className="flex-1 bg-primary/20" />
      </div>
    );
  }

  // Shop the Look Hotspots
  if (type === "shop_the_look_hotspots") {
    return (
      <div className={cn(frameCls, "relative bg-muted/60")} aria-hidden="true">
        <span className="absolute top-3 left-6 size-3.5 rounded-full bg-primary border border-background" />
        <span className="absolute bottom-3 right-8 size-3.5 rounded-full bg-card border border-primary" />
      </div>
    );
  }

  // Booking Calendar / Forms
  if (
    type === "booking_calendar" ||
    type === "contact_form" ||
    type === "lead_form" ||
    type === "survey_form" ||
    type === "newsletter_capture"
  ) {
    return (
      <div className={frameCls} aria-hidden="true">
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={cn("h-4 flex-1 rounded", i === 0 ? "bg-primary" : "bg-card border border-border")}
            />
          ))}
        </div>
        <span className="h-4 w-full rounded-md bg-primary/20 border border-primary/30" />
      </div>
    );
  }

  // Timeline / FAQ
  if (type === "travel_itinerary_timeline" || type === "faq_accordion" || type === "landing_process_timeline") {
    return (
      <div className={cn(frameCls, "gap-2 justify-center")} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-primary shrink-0" />
            <span className="h-2 flex-1 rounded bg-card border border-border" />
          </div>
        ))}
      </div>
    );
  }

  // Rails / Carousels / Products / Hotels / Testimonials
  if (
    type === "product_rail" ||
    type === "curated_hits_rail" ||
    type === "tourism_destinations_carousel" ||
    type === "travel_hotel_slider" ||
    type === "testimonial_carousel" ||
    type === "classifieds_rail" ||
    type === "events_rail"
  ) {
    return (
      <div className={cn(frameCls, "flex-row gap-2 items-stretch")} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex-1 rounded-md border border-border bg-card p-1 flex flex-col gap-1">
            <span className="flex-1 rounded-sm bg-primary/15" />
            <span className="h-1.5 w-3/4 rounded bg-foreground/60" />
          </div>
        ))}
      </div>
    );
  }

  // Default Hero / Immersive / Banner
  return (
    <div className={cn(frameCls, "bg-primary/10 border-primary/25")} aria-hidden="true">
      <div className="flex items-center justify-between">
        <span className="h-1.5 w-10 rounded-full bg-primary" />
        <span className="size-2 rounded-full bg-primary/50" />
      </div>
      <div className="space-y-1">
        <span className="block h-2 w-24 rounded-sm bg-foreground/75" />
        <span className="block h-1.5 w-16 rounded-sm bg-muted-foreground/50" />
      </div>
    </div>
  );
}

export function TemplatePhoneMiniMockup({
  primaryHex,
  bgHex,
  textHex,
  headerStyle = "immersive",
  sectionTypes,
}: {
  primaryHex: string;
  bgHex: string;
  textHex: string;
  headerStyle?: string;
  sectionTypes: BrandedAppSectionType[];
}) {
  return (
    <div
      style={
        {
          "--dyn-bg": bgHex,
          "--dyn-fg": textHex,
        } as React.CSSProperties
      }
      className="w-full rounded-xl border border-border overflow-hidden waesy-dyn-bg waesy-dyn-fg p-3 space-y-2 select-none"
      aria-hidden="true"
    >
      {/* Mini Header */}
      <div
        className={cn(
          "flex items-center gap-2 pb-2 border-b border-border/40",
          headerStyle === "editorial" ? "justify-center" : "justify-between",
        )}
      >
        <div className="flex items-center gap-2">
          <span
            style={{ "--dyn-bg": primaryHex } as React.CSSProperties}
            className="size-3.5 rounded-full waesy-dyn-bg shrink-0"
          />
          <span className="h-1.5 w-14 rounded-full bg-current opacity-70" />
        </div>
        {headerStyle !== "editorial" && (
          <div className="flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-current opacity-20" />
            <span className="size-2.5 rounded-full bg-current opacity-20" />
          </div>
        )}
      </div>

      {/* Mini Hero Block */}
      <div
        style={{ "--dyn-bg": primaryHex } as React.CSSProperties}
        className="h-11 rounded-lg waesy-dyn-bg p-2 flex flex-col justify-end gap-1 opacity-90"
      >
        <span className="h-1.5 w-16 rounded-full bg-background/90" />
        <span className="h-1 w-10 rounded-full bg-background/60" />
      </div>

      {/* Mini Section Strip */}
      <div className="flex items-stretch gap-1">
        {(sectionTypes.slice(0, 3).length > 0 ? sectionTypes.slice(0, 3) : ["product_rail", "buttons_dock", "faq_accordion"]).map(
          (st, idx) => (
            <div
              key={`${st}-${idx}`}
              className="flex-1 h-7 rounded-md border border-border/50 bg-current/5 p-1 flex flex-col justify-between"
            >
              <span
                style={{ "--dyn-bg": primaryHex } as React.CSSProperties}
                className="h-1 w-5 rounded-full waesy-dyn-bg opacity-70"
              />
              <span className="h-1 w-full rounded-full bg-current opacity-25" />
            </div>
          ),
        )}
      </div>

      {/* Mini Bottom Bar */}
      <div className="flex items-center justify-around pt-1 border-t border-border/30">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={i === 0 ? ({ "--dyn-bg": primaryHex } as React.CSSProperties) : undefined}
            className={cn(
              "h-1.5 rounded-full",
              i === 0 ? "w-5 waesy-dyn-bg" : "w-2 bg-current opacity-25",
            )}
          />
        ))}
      </div>
    </div>
  );
}
