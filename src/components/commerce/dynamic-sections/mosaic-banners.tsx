import { Link } from "@tanstack/react-router";
import { ImageOff } from "lucide-react";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { useBrandedAppScope } from "@/lib/branded-app-scope-context";
import { cn } from "@/lib/utils";
import {
  resolveMediaShapeClass,
  resolveMediaVisualProps,
} from "@/lib/builder/media-styling-utils";
import type { OmniBlockStyling } from "@/types/omni-builder";

export function MosaicBanners({
  content,
  design_tokens,
}: {
  content: Record<string, unknown>;
  design_tokens?: Partial<OmniBlockStyling>;
}) {
  const brandScope = useBrandedAppScope();
  const banners = (Array.isArray(content.banners) ? content.banners : []) as any[];
  const visuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "square",
    defaultFit: "cover",
    defaultItemBorder: false,
    defaultItemBackgroundMode: "filled",
  });
  const shapeClass = design_tokens?.mediaShape
    ? resolveMediaShapeClass(design_tokens.mediaShape)
    : "aspect-16/10 @md:aspect-square rounded-lg";

  if (banners.length === 0) return null;

  const renderBanner = (banner: any, index: number) => {
    const title = String(banner.title || "");
    const bg_url = String(banner.image_url || "");
    const rawLink = String(banner.link || "");
    const link = brandScope.isBrandedApp
      ? sanitizeBrandedAppHref(rawLink, { storeSlug: brandScope.storeSlug })
      : rawLink;

    const inner = (
      <div
        style={visuals.itemSurfaceStyle}
        className={cn(
          "group relative overflow-hidden transition-opacity hover:opacity-95 motion-reduce:transition-none flex items-center justify-center",
          shapeClass,
          visuals.isTransparentItem ? "bg-transparent" : "bg-muted",
          visuals.hasItemBorder ? "border border-border/60" : "border-0",
        )}
      >
        {bg_url ? (
          <>
            {!visuals.isTransparentItem && (
              <img
                src={bg_url}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 size-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none select-none"
              />
            )}
            <img
              src={bg_url}
              alt={title || `Banner ${index + 1}`}
              loading="lazy"
              style={visuals.imgStyle}
              className={cn(
                "relative size-full transition-transform duration-200 motion-reduce:transition-none motion-reduce:transform-none group-hover:scale-105 select-none",
                design_tokens?.mediaObjectFit ? visuals.fitClass : "object-contain @md:object-cover",
                visuals.effectClass,
              )}
            />
          </>
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-3 text-muted-foreground">
            <ImageOff className="size-10" aria-hidden />
          </div>
        )}
        {title && (
          <div className="absolute bottom-0 left-0 p-6 @md:p-8 z-10 pointer-events-none">
            <h3 className="text-xl sm:text-2xl font-semibold text-foreground">{title}</h3>
          </div>
        )}
      </div>
    );

    if (link) {
      return brandScope.isBrandedApp ? (
        <a key={index} href={link} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {inner}
        </a>
      ) : (
        <Link key={index} to={link as any} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {inner}
        </Link>
      );
    }

    return <div key={index}>{inner}</div>;
  };

  return (
    <section className="mx-auto max-w-screen-xl px-4 py-8 @md:px-6">
      {design_tokens?.layoutVariant === "marquee" ? (
        <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
          <div className={cn("waesy-marquee-track flex w-max items-stretch", visuals.gapClass)}>
            {[...banners, ...banners].map((banner, idx) => (
              <div key={`mb-mq-${idx}`} className="w-72 shrink-0">
                {renderBanner(banner, idx)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "grid",
            visuals.gapClass,
            banners.length === 1 ? "grid-cols-1" : banners.length === 2 ? "@md:grid-cols-2" : "@md:grid-cols-3",
          )}
        >
          {banners.slice(0, 3).map((banner, index) => renderBanner(banner, index))}
        </div>
      )}
    </section>
  );
}
