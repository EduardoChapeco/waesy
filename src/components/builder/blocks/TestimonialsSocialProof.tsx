import React from "react";
import { TestimonialsBlockData, OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { Star, CheckCircle2, User } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  resolveAvatarShapeClass,
  resolveDesktopGridColumnsClass,
  resolveMediaFitClass,
  resolveMediaVisualProps,
} from "@/lib/builder/media-styling-utils";
import { cn } from "@/lib/utils";

export interface TestimonialsSocialProofProps {
  id: string;
  data: TestimonialsBlockData & {
    resolvedReviews?: any[];
  };
  styling?: OmniBlockStyling;
  className?: string;
  resolvedReviews?: any[];
}

interface NormalizedTestimonial {
  id: string;
  name: string;
  role?: string;
  avatarUrl?: string;
  rating: number;
  comment: string;
  verified: boolean;
}

function normalizeTestimonialList(rawList: any[]): NormalizedTestimonial[] {
  return (rawList || [])
    .map((item: any, idx: number) => {
      const name = String(item?.name ?? item?.author ?? "").trim();
      const comment = String(item?.comment ?? item?.content ?? item?.text ?? "").trim();
      const avatarUrl = String(item?.avatarUrl ?? item?.avatar_url ?? "").trim() || undefined;
      const role = String(item?.role ?? item?.subtitle ?? "").trim() || undefined;
      const rawRating = Number(item?.rating);
      const rating = Number.isFinite(rawRating) && rawRating >= 1 ? Math.min(5, Math.round(rawRating)) : 5;
      return {
        id: String(item?.id || `rev_${idx}`),
        name,
        role,
        avatarUrl,
        rating,
        comment,
        verified: Boolean(item?.verified),
      };
    })
    .filter((item) => item.name.length > 0 || item.comment.length > 0);
}

export const TestimonialsSocialProof: React.FC<TestimonialsSocialProofProps> = ({
  id,
  data,
  styling,
  className = "",
  resolvedReviews,
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyleResult = getSectionStyle(styling, isMobile);

  const radiusClass = {
    none: "rounded-none",
    sm: "rounded-sm",
    md: "rounded-md",
    lg: "rounded-lg",
    xl: "rounded-xl",
    "2xl": "rounded-2xl",
    full: "rounded-2xl",
  }[styling?.borderRadius || "xl"];

  const isExplicitManual = (data as any)?.dataSource === "manual";
  const boundReviews =
    !isExplicitManual && Array.isArray(resolvedReviews) && resolvedReviews.length > 0
      ? resolvedReviews
      : !isExplicitManual && Array.isArray(data.resolvedReviews) && data.resolvedReviews.length > 0
        ? data.resolvedReviews
        : null;

  const testimonials = normalizeTestimonialList(boundReviews ?? (data.testimonials ?? []));
  const layout = styling?.layoutVariant || data.layout || "grid";
  const avatarShapeClass = resolveAvatarShapeClass(data.avatarShape || styling?.mediaShape || "circle");
  const avatarFitClass = resolveMediaFitClass(styling?.mediaObjectFit, "cover");
  const visuals = resolveMediaVisualProps(styling, {
    defaultShape: "circle",
    defaultFit: "cover",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });

  const renderCard = (t: NormalizedTestimonial, idx: number, isFeatured = false) => {
    const initial = t.name ? t.name.charAt(0).toUpperCase() : "";
    return (
      <div
        key={t.id}
        style={visuals.itemSurfaceStyle}
        className={cn(
          "p-6 sm:p-8 flex flex-col justify-between transition-colors duration-200 motion-reduce:transition-none h-full",
          radiusClass,
          visuals.itemSurfaceClass,
          visuals.hasItemBorder && "hover:border-foreground/20",
          isFeatured && "md:col-span-2",
        )}
      >
        <div>
          <div className="flex items-center gap-1 mb-4 text-warning-strong">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={`size-4 ${i < t.rating ? "fill-warning text-warning-strong" : "text-muted"}`}
              />
            ))}
          </div>

          {t.comment && (
            <p className="text-sm sm:text-base text-foreground/90 leading-relaxed mb-6">
              {t.comment}
            </p>
          )}
        </div>

        {(t.name || t.role || t.avatarUrl) && (
          <div className="flex items-center gap-4 pt-4 border-t border-border/40">
            {t.avatarUrl ? (
              <img
                src={t.avatarUrl}
                alt={t.name || `Cliente ${idx + 1}`}
                style={visuals.imgStyle}
                className={cn(
                  "size-11 border border-border shrink-0",
                  avatarShapeClass,
                  avatarFitClass,
                  visuals.effectClass,
                )}
              />
            ) : (
              <div
                className={cn(
                  "size-11 bg-primary/10 text-primary font-bold flex items-center justify-center text-sm shrink-0",
                  avatarShapeClass,
                )}
              >
                {initial ? <span>{initial}</span> : <User className="size-4" />}
              </div>
            )}
            <div className="flex flex-col min-w-0">
              {t.name && (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">{t.name}</span>
                  {t.verified && (
                    <span title="Cliente verificado" className="inline-flex items-center shrink-0">
                      <CheckCircle2 className="size-4 text-success-strong" />
                    </span>
                  )}
                </div>
              )}
              {t.role && <span className="text-xs text-muted-foreground truncate">{t.role}</span>}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      id={id}
      style={sectionStyleResult.style}
      className={`relative w-full ${sectionStyleResult.className} border-b border-border/40 ${className}`.trim()}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground mb-3">
            {data.title || "O Que Nossos Clientes Dizem"}
          </h2>
          {data.subtitle && (
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
              {data.subtitle}
            </p>
          )}
        </div>

        {testimonials.length === 0 ? (
          <p
            role="note"
            className="mx-auto max-w-xl rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground"
          >
            Nenhum depoimento foi adicionado. Inclua somente relatos reais e autorizados antes de publicar.
          </p>
        ) : layout === "carousel" ? (
          <Carousel opts={{ align: "start", loop: testimonials.length > 2 }} className="w-full relative">
            <CarouselContent className="-ml-4">
              {testimonials.map((t, idx) => (
                <CarouselItem
                  key={t.id}
                  className={isMobile ? "pl-4 basis-full" : "pl-4 md:basis-1/2 lg:basis-1/3"}
                >
                  {renderCard(t, idx)}
                </CarouselItem>
              ))}
            </CarouselContent>
            {!isMobile && testimonials.length > 1 && (
              <div className="hidden md:block">
                <CarouselPrevious className="-left-4 lg:-left-10 bg-background border-border" />
                <CarouselNext className="-right-4 lg:-right-10 bg-background border-border" />
              </div>
            )}
          </Carousel>
        ) : layout === "marquee" ? (
          <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
            <div className={cn("waesy-marquee-track flex w-max items-stretch", visuals.gapClass)}>
              {[...testimonials, ...testimonials].map((t, idx) => (
                <div key={`${t.id}-mq-${idx}`} className="w-80 shrink-0">
                  {renderCard(t, idx)}
                </div>
              ))}
            </div>
          </div>
        ) : layout === "list" ? (
          <div className={cn("max-w-3xl mx-auto flex flex-col", visuals.gapClass)}>
            {testimonials.map((t, idx) => renderCard(t, idx))}
          </div>
        ) : layout === "mosaic" ? (
          <div className={isMobile ? cn("grid grid-cols-1", visuals.gapClass) : cn("grid grid-cols-1 md:grid-cols-3", visuals.gapClass)}>
            {testimonials.map((t, idx) => renderCard(t, idx, !isMobile && idx === 0 && testimonials.length >= 2))}
          </div>
        ) : (
          <div
            className={
              isMobile
                ? cn("grid grid-cols-1", visuals.gapClass)
                : cn("grid", visuals.gapClass, resolveDesktopGridColumnsClass(styling?.gridColumns, 3))
            }
          >
            {testimonials.map((t, idx) => renderCard(t, idx))}
          </div>
        )}
      </div>
    </section>
  );
};
