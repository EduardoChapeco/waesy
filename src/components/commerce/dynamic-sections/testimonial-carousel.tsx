import * as React from "react";
import { Star, User, CheckCircle2 } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  resolveAvatarShapeClass,
  resolveDesktopGridColumnsClass,
  resolveMediaFitClass,
  resolveMediaVisualProps,
  type AvatarShapeOption,
} from "@/lib/builder/media-styling-utils";
import type { OmniBlockStyling } from "@/types/omni-builder";

interface TestimonialCarouselProps {
  node_id?: string;
  block_type?: string;
  title?: string;
  subtitle?: string;
  layout?: "carousel" | "grid" | "marquee" | "mosaic" | "list";
  avatarShape?: AvatarShapeOption;
  dataSource?: string;
  testimonials?: Array<any>;
  design_tokens?: Partial<OmniBlockStyling> & { className?: string };
  data_bindings?: { type?: string; source?: string };
  resolvedReviews?: any[];
  transientData?: any;
  resolvedData?: any;
  isEditing?: boolean;
}

export function TestimonialCarousel({
  title,
  subtitle,
  layout,
  avatarShape,
  dataSource,
  testimonials: staticTestimonials,
  design_tokens,
  resolvedReviews,
  resolvedData,
  transientData,
  isEditing,
}: TestimonialCarouselProps) {
  const isExplicitManual = dataSource === "manual";
  const serverReviews: any[] | null = isExplicitManual
    ? null
    : resolvedReviews ??
      resolvedData?.reviews ??
      (Array.isArray(resolvedData) ? resolvedData : null) ??
      transientData?.reviews ??
      null;

  const rawList =
    serverReviews && serverReviews.length > 0
      ? serverReviews
      : staticTestimonials && staticTestimonials.length > 0
        ? staticTestimonials
        : [];

  const testimonials = rawList
    .map((item: any, idx: number) => {
      const authorName = String(item?.name ?? item?.author ?? "").trim();
      const commentText = String(item?.comment ?? item?.content ?? item?.text ?? "").trim();
      const avatar = String(item?.avatarUrl ?? item?.avatar_url ?? "").trim() || undefined;
      const role = String(item?.role ?? item?.subtitle ?? "").trim() || undefined;
      const ratingNum = Number(item?.rating);
      const rating =
        Number.isFinite(ratingNum) && ratingNum >= 1 ? Math.min(5, Math.round(ratingNum)) : 0;
      return {
        id: String(item?.id || `tc_${idx}`),
        name: authorName,
        comment: commentText,
        avatarUrl: avatar,
        role,
        rating,
        verified: Boolean(item?.verified),
      };
    })
    .filter((item) => item.name.length > 0 || item.comment.length > 0);

  if (testimonials.length === 0) {
    if (!isEditing) return null;
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 text-center">
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
          Adicione avaliações reais no painel Conteúdo ou conecte a coleção de avaliações na aba Dados.
        </p>
      </div>
    );
  }

  const activeLayout = design_tokens?.layoutVariant || layout || "carousel";
  const visuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "circle",
    defaultFit: "cover",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });
  const avatarShapeClass = resolveAvatarShapeClass(
    avatarShape || (design_tokens?.mediaShape as AvatarShapeOption | undefined) || "circle",
  );
  const avatarFitClass = resolveMediaFitClass(design_tokens?.mediaObjectFit, "cover");

  const renderItemCard = (item: (typeof testimonials)[number]) => {
    const initial = item.name ? item.name.charAt(0).toUpperCase() : "";
    return (
      <Card
        style={visuals.itemSurfaceStyle}
        className={cn("h-full", visuals.itemSurfaceClass)}
      >
        <CardContent className="flex flex-col h-full p-6">
          <div className="flex gap-1 mb-4 text-warning-strong">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={cn(
                  "size-4",
                  i < item.rating ? "fill-warning text-warning-strong" : "text-muted opacity-30 fill-transparent",
                )}
              />
            ))}
          </div>
          {item.comment && (
            <p className="text-sm @md:text-base leading-relaxed text-foreground flex-1 mb-6">
              {item.comment}
            </p>
          )}
          {(item.name || item.role || item.avatarUrl) && (
            <div className="flex items-center gap-3 mt-auto pt-4 border-t border-border/40">
              {item.avatarUrl ? (
                <img
                  src={item.avatarUrl}
                  alt={item.name || "Cliente"}
                  style={visuals.imgStyle}
                  className={cn(
                    "size-10 border border-border shrink-0",
                    avatarShapeClass,
                    avatarFitClass,
                    visuals.effectClass,
                  )}
                />
              ) : (
                <div
                  className={cn(
                    "size-10 bg-primary/10 flex items-center justify-center font-bold text-primary uppercase shrink-0",
                    avatarShapeClass,
                  )}
                >
                  {initial ? <span>{initial}</span> : <User className="size-4" />}
                </div>
              )}
              <div className="min-w-0">
                {item.name && (
                  <p className="font-semibold text-sm flex items-center gap-2 truncate">
                    <span className="truncate">{item.name}</span>
                    {item.verified && <CheckCircle2 className="size-4 text-success-strong shrink-0" />}
                  </p>
                )}
                {item.role && <p className="text-xs text-muted-foreground truncate">{item.role}</p>}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div
      className={cn("w-full py-12 @md:py-20 overflow-hidden", design_tokens?.className)}
      style={{
        backgroundColor: design_tokens?.backgroundColor,
        color: design_tokens?.textColor,
      }}
    >
      <div className="mx-auto max-w-6xl px-4 @md:px-8">
        {(title || subtitle) && (
          <div className="mb-10 text-center">
            {title && (
              <h2 className="text-3xl @md:text-4xl font-bold tracking-tight mb-3">{title}</h2>
            )}
            {subtitle && (
              <p className="text-muted-foreground text-base @md:text-lg max-w-2xl mx-auto">
                {subtitle}
              </p>
            )}
          </div>
        )}

        {activeLayout === "grid" ? (
          <div className={cn("grid", visuals.gapClass, resolveDesktopGridColumnsClass(design_tokens?.gridColumns, 3))}>
            {testimonials.map((item) => (
              <div key={item.id}>{renderItemCard(item)}</div>
            ))}
          </div>
        ) : activeLayout === "marquee" ? (
          <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
            <div className={cn("waesy-marquee-track flex w-max items-stretch", visuals.gapClass)}>
              {[...testimonials, ...testimonials].map((item, idx) => (
                <div key={`${item.id}-mq-${idx}`} className="w-80 shrink-0">
                  {renderItemCard(item)}
                </div>
              ))}
            </div>
          </div>
        ) : activeLayout === "list" ? (
          <div className={cn("max-w-3xl mx-auto flex flex-col", visuals.gapClass)}>
            {testimonials.map((item) => (
              <div key={item.id}>{renderItemCard(item)}</div>
            ))}
          </div>
        ) : activeLayout === "mosaic" ? (
          <div className={cn("grid grid-cols-1 md:grid-cols-3", visuals.gapClass)}>
            {testimonials.map((item, idx) => (
              <div key={item.id} className={idx === 0 && testimonials.length >= 2 ? "md:col-span-2" : ""}>
                {renderItemCard(item)}
              </div>
            ))}
          </div>
        ) : (
          <Carousel opts={{ align: "start", loop: testimonials.length > 2 }} className="w-full relative">
            <CarouselContent className="-ml-2 @md:-ml-4">
              {testimonials.map((item) => (
                <CarouselItem key={item.id} className="pl-2 @md:pl-4 @md:basis-1/2 @lg:basis-1/3">
                  <div className="p-1 h-full">{renderItemCard(item)}</div>
                </CarouselItem>
              ))}
            </CarouselContent>
            <div className="hidden @md:block">
              <CarouselPrevious className="-left-4 @lg:-left-12 bg-background border-muted hover:bg-background" />
              <CarouselNext className="-right-4 @lg:-right-12 bg-background border-muted hover:bg-background" />
            </div>
          </Carousel>
        )}
      </div>
    </div>
  );
}
