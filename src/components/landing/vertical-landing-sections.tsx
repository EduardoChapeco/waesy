import { useState } from "react";
import { ArrowRight, CheckCircle2, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { VerticalLandingSectionDTO } from "@/lib/vertical-landing-types";
import { LandingSplitHighlightStack } from "@/components/builder/blocks/LandingSplitHighlightStack";
import { LandingWaveDualCards } from "@/components/builder/blocks/LandingWaveDualCards";
import { LandingIntroCarouselSplit } from "@/components/builder/blocks/LandingIntroCarouselSplit";
import { LandingProcessTimeline } from "@/components/builder/blocks/LandingProcessTimeline";
import { LandingPlatformTabsShowcase } from "@/components/builder/blocks/LandingPlatformTabsShowcase";
import { LandingChecklistIllustration } from "@/components/builder/blocks/LandingChecklistIllustration";
import { LandingConversionBanner } from "@/components/builder/blocks/LandingConversionBanner";
import { FaqCleanAccordion } from "@/components/builder/blocks/FaqCleanAccordion";

export interface VerticalLandingSectionsProps {
  sections: VerticalLandingSectionDTO[];
  defaultSignupHref: string;
}

export function VerticalLandingSections({
  sections,
  defaultSignupHref,
}: VerticalLandingSectionsProps) {
  const [playingVideoIds, setPlayingVideoIds] = useState<Record<string, boolean>>({});
  const activeSections = sections.filter((s) => s.is_active);
  if (activeSections.length === 0) {
    return null;
  }

  return (
    <div className="space-y-12">
      {activeSections.map((section) => {
        const hasMedia = Boolean(section.media_desktop_url || section.media_mobile_url || section.video_url);
        const isSplitLeft = section.layout_variant === "split_left";

        if (section.section_type === "feature_split" && section.layout_variant === "bento" && section.items_json.length > 0) {
          return (
            <LandingSplitHighlightStack
              key={section.id}
              id={`section-${section.id}`}
              data={{
                title: section.title,
                subtitle: section.subtitle || undefined,
                highlightTitle: section.body || section.title,
                highlightImageUrl: section.media_desktop_url || section.media_mobile_url || null,
                highlightTone: "accent",
                items: section.items_json,
              }}
            />
          );
        }

        if (section.section_type === "media_showcase" && section.layout_variant === "grid_2" && section.items_json.length > 0) {
          return (
            <LandingWaveDualCards
              key={section.id}
              id={`section-${section.id}`}
              data={{
                surfaceTone: "dark",
                waveEnabled: true,
                title: section.title,
                subtitle: section.subtitle || undefined,
                cards: section.items_json,
                ctaLabel: section.cta_label || undefined,
                ctaHref: section.cta_href || defaultSignupHref,
              }}
            />
          );
        }

        if (section.section_type === "media_showcase" && (section.layout_variant === "banner_wide" || section.layout_variant === "grid_3") && section.items_json.length > 0) {
          return (
            <LandingIntroCarouselSplit
              key={section.id}
              id={`section-${section.id}`}
              data={{
                layout: section.layout_variant === "banner_wide" ? "sticky_left" : "header_controls",
                title: section.title,
                subtitle: section.subtitle || undefined,
                ctaLabel: section.cta_label || undefined,
                ctaHref: section.cta_href || defaultSignupHref,
                slides: section.items_json,
              }}
            />
          );
        }

        if (section.section_type === "workflow_steps" && section.items_json.length > 0) {
          return (
            <LandingProcessTimeline
              key={section.id}
              id={`section-${section.id}`}
              data={{
                title: section.title,
                subtitle: section.subtitle || undefined,
                steps: section.items_json,
              }}
            />
          );
        }

        if (section.section_type === "modules_grid" && section.layout_variant === "bento" && section.items_json.length > 0) {
          return (
            <LandingPlatformTabsShowcase
              key={section.id}
              id={`section-${section.id}`}
              data={{
                surfaceTone: "dark",
                title: section.title,
                subtitle: section.subtitle || undefined,
                tabs: section.items_json.map((item) => ({
                  label: item.badge || item.title,
                  title: item.title,
                  description: item.description,
                  highlights: Array.isArray((item as any).highlights) ? (item as any).highlights : undefined,
                  imageUrl: item.imageUrl || section.media_desktop_url || null,
                  linkLabel: section.cta_label || undefined,
                  linkHref: section.cta_href || defaultSignupHref,
                })),
              }}
            />
          );
        }

        if (section.section_type === "feature_split" && section.layout_variant === "split_right" && section.items_json.length >= 4 && !section.video_url) {
          return (
            <LandingChecklistIllustration
              key={section.id}
              id={`section-${section.id}`}
              data={{
                title: section.title,
                subtitle: section.subtitle || undefined,
                items: section.items_json,
                ctaLabel: section.cta_label || undefined,
                ctaHref: section.cta_href || defaultSignupHref,
                disclaimerText: section.body || undefined,
                illustrationUrl: section.media_desktop_url || section.media_mobile_url || null,
              }}
            />
          );
        }

        if (section.section_type === "faq_accordion" && section.items_json.length > 0) {
          return (
            <FaqCleanAccordion
              key={section.id}
              id={`section-${section.id}`}
              data={{
                title: section.title,
                subtitle: section.subtitle || undefined,
                variant: section.layout_variant === "banner_wide" ? "dark_dividers" : "soft_cards",
                items: section.items_json.map((it, idx) => ({
                  id: `${section.id}-${idx}`,
                  question: it.title,
                  answer: it.description || "",
                })),
              }}
            />
          );
        }

        if (section.section_type === "cta_banner") {
          return (
            <LandingConversionBanner
              key={section.id}
              id={`section-${section.id}`}
              data={{
                variant: section.layout_variant === "banner_wide" ? "brand_notch" : "centered_pill",
                badgeText: section.badge_tag || undefined,
                title: section.title,
                subtitle: section.subtitle || undefined,
                primaryCtaLabel: section.cta_label || "Começar agora",
                primaryCtaHref: section.cta_href || defaultSignupHref,
              }}
            />
          );
        }

        if (section.section_type === "video_demo" && section.video_url) {
          const isPlaying = Boolean(playingVideoIds[section.id]);
          const posterUrl = section.media_desktop_url || section.media_mobile_url || undefined;
          return (
            <section key={section.id} id={`section-${section.id}`} className="py-10 sm:py-14 space-y-6">
              <div className="text-center max-w-2xl mx-auto space-y-3">
                <div className="mx-auto h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  {section.title}
                </h2>
                {section.subtitle && (
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    {section.subtitle}
                  </p>
                )}
              </div>

              <div className="max-w-3xl mx-auto rounded-2xl overflow-hidden border border-border bg-muted aspect-video relative">
                {isPlaying || !posterUrl ? (
                  <video
                    src={section.video_url}
                    poster={posterUrl}
                    controls
                    autoPlay={isPlaying}
                    playsInline
                    preload="metadata"
                    className="size-full object-cover"
                  />
                ) : (
                  <>
                    <img src={posterUrl} alt={section.title} className="size-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPlayingVideoIds((prev) => ({ ...prev, [section.id]: true }))}
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-11 min-h-11 px-6 rounded-full bg-background text-foreground font-semibold text-sm inline-flex items-center gap-2 hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Play className="size-4 text-primary" />
                      <span>Ver</span>
                    </button>
                  </>
                )}
              </div>
            </section>
          );
        }

        const isGrid =
          section.layout_variant === "grid_2" ||
          section.layout_variant === "grid_3" ||
          section.layout_variant === "bento";

        if (isGrid && section.items_json.length > 0) {
          const colsClass =
            section.layout_variant === "grid_2"
              ? "grid grid-cols-1 md:grid-cols-2 gap-4"
              : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4";
          return (
            <section key={section.id} className="space-y-5">
              <div className="space-y-1">
                {section.badge_tag && (
                  <Badge variant="outline" className="text-2xs font-mono">
                    {section.badge_tag}
                  </Badge>
                )}
                <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                  {section.title}
                </h2>
                {section.subtitle && (
                  <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
                    {section.subtitle}
                  </p>
                )}
              </div>

              <div className={colsClass}>
                {section.items_json.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border bg-card p-5 space-y-3"
                  >
                    {item.imageUrl && (
                      <div className="rounded-lg overflow-hidden border border-border/60 aspect-video bg-muted">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="size-full object-cover"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      {item.badge && (
                        <Badge variant="secondary" className="text-2xs font-mono">
                          {item.badge}
                        </Badge>
                      )}
                      <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                      {item.description && (
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        }

        return (
          <section
            key={section.id}
            className="py-8 border-b border-border/50 last:border-b-0 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            <div
              className={`${hasMedia ? "lg:col-span-6" : "lg:col-span-12"} space-y-4 ${
                isSplitLeft && hasMedia ? "lg:order-2" : "lg:order-1"
              }`}
            >
              {section.badge_tag && (
                <Badge variant="outline" className="text-2xs font-mono">
                  {section.badge_tag}
                </Badge>
              )}
              <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                {section.title}
              </h2>
              {section.subtitle && (
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {section.subtitle}
                </p>
              )}
              {section.body && (
                <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed whitespace-pre-line">
                  {section.body}
                </p>
              )}

              {section.items_json.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {section.items_json.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-foreground">
                      <CheckCircle2 className="size-4 text-primary shrink-0 mt-1" />
                      <div>
                        <span className="font-semibold">{item.title}</span>
                        {item.description && (
                          <span className="text-muted-foreground"> — {item.description}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {section.cta_label && (
                <div className="pt-2">
                  <Button asChild variant="outline" className="h-11 min-h-11 px-5 text-xs font-semibold gap-2">
                    <a href={section.cta_href || defaultSignupHref}>
                      <span>{section.cta_label}</span>
                      <ArrowRight className="size-3.5" />
                    </a>
                  </Button>
                </div>
              )}
            </div>

            {hasMedia && (
              <div className={`lg:col-span-6 ${isSplitLeft ? "lg:order-1" : "lg:order-2"}`}>
                {section.video_url ? (
                  <div className="rounded-2xl overflow-hidden border border-border bg-muted aspect-video relative">
                    <video
                      src={section.video_url}
                      poster={section.media_desktop_url || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="size-full object-cover"
                    />
                    <span className="sr-only">
                      <Play className="size-4" />
                    </span>
                  </div>
                ) : (
                  <div className="rounded-2xl overflow-hidden border border-border bg-muted aspect-video">
                    {(section.media_desktop_url || section.media_mobile_url) && (
                      <img
                        src={section.media_desktop_url || section.media_mobile_url || ""}
                        alt={section.title}
                        className="hidden sm:block size-full object-cover"
                      />
                    )}
                    {(section.media_mobile_url || section.media_desktop_url) && (
                      <img
                        src={section.media_mobile_url || section.media_desktop_url || ""}
                        alt={section.title}
                        className="sm:hidden size-full object-cover"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
