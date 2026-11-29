import * as React from "react";
import { ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  resolveDesktopGridColumnsClass,
  resolveMediaShapeClass,
  resolveMediaVisualProps,
} from "@/lib/builder/media-styling-utils";
import type { OmniBlockStyling } from "@/types/omni-builder";

interface GalleryGridProps {
  content: {
    title?: string;
    columns?: "2" | "3" | "4" | "5" | "6";
    gap?: number;
    images?: Array<{
      image_url?: string;
      url?: string;
      link?: string;
      caption?: string;
      alt?: string;
    }>;
  };
  layout_rules?: {
    variant?: "grid" | "masonry" | "collage" | "slider" | "marquee" | "strip" | "column" | string;
    maxWidth?: string;
    gap?: string;
  };
  design_tokens?: Partial<OmniBlockStyling>;
}

export function GalleryGrid({ content, layout_rules, design_tokens }: GalleryGridProps) {
  const images = content.images || [];
  const variant = design_tokens?.layoutVariant || layout_rules?.variant || "grid";
  const columns = design_tokens?.gridColumns || Number(content.columns || 3);
  const visuals = resolveMediaVisualProps(design_tokens, {
    defaultShape: "square",
    defaultFit: "cover",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });
  const explicitShapeClass = design_tokens?.mediaShape ? resolveMediaShapeClass(design_tokens.mediaShape) : "rounded-lg aspect-square";

  if (images.length === 0) {
    return (
      <section className="w-full max-w-6xl mx-auto px-4 py-8">
        <div className="p-8 rounded-lg text-center text-xs text-muted-foreground border border-dashed border-border/80 bg-muted/20">
          Nenhuma imagem cadastrada na galeria.
        </div>
      </section>
    );
  }

  if (variant === "marquee") {
    return (
      <section className="w-full max-w-6xl mx-auto px-4 py-8 space-y-4">
        {content.title && (
          <h2 className="text-xl @md:text-2xl font-black text-foreground tracking-tight">
            {content.title}
          </h2>
        )}
        <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
          <div className={cn("waesy-marquee-track flex w-max items-stretch", visuals.gapClass)}>
            {[...images, ...images].map((img, idx) => (
              <div
                key={`gg-mq-${idx}`}
                style={visuals.itemSurfaceStyle}
                className={cn(
                  "shrink-0 w-64 overflow-hidden relative group",
                  explicitShapeClass,
                  visuals.itemSurfaceClass,
                )}
              >
                <img
                  src={img.url || img.image_url}
                  alt={img.alt || img.caption || ""}
                  style={visuals.imgStyle}
                  className={cn("size-full", visuals.fitClass, visuals.effectClass)}
                />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

 // 1. Variante Masonry (Cascata Dinâmica)
 if (variant === "masonry") {
 return (
 <section className="w-full max-w-6xl mx-auto px-4 py-8 space-y-4">
 {content.title && (
 <h2 className="text-xl @md:text-2xl font-black text-foreground tracking-tight">
 {content.title}
 </h2>
 )}
 <div className="columns-1 @sm:columns-2 @md:columns-3 gap-4 space-y-4">
 {images.map((img, idx) => (
 <div
 key={idx}
 className="break-inside-avoid rounded-lg overflow-hidden bg-muted/40 relative group cursor-pointer shadow-2xs"
 >
 <img
 src={img.url || img.image_url}
 alt={img.alt || img.caption || ""}
 className="w-full h-auto object-cover group-hover:scale-105 transition-transform duration-300"
 />
 {(img.caption || img.alt) && (
 <div className="absolute inset-0 bg-foreground/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3 text-foreground text-xs font-semibold">
 <p className="line-clamp-2">{img.caption || img.alt}</p>
 </div>
 )}
 </div>
 ))}
 </div>
 </section>
 );
 }

 // 2. Variante Collage (Colagem Editorial)
 if (variant === "collage") {
 return (
 <section className="w-full max-w-6xl mx-auto px-4 py-8 space-y-4">
 {content.title && (
 <h2 className="text-xl @md:text-2xl font-black text-foreground tracking-tight">
 {content.title}
 </h2>
 )}
 <div className="grid grid-cols-1 @md:grid-cols-3 gap-4">
 {images.map((img, idx) => (
 <div
 key={idx}
 className={cn(
 "rounded-lg overflow-hidden bg-muted/40 relative group cursor-pointer shadow-2xs",
 idx === 0 ? "col-span-1 @md:col-span-2 @md:row-span-2 aspect-4/3" : "aspect-square"
 )}
 >
 <img
 src={img.url || img.image_url}
 alt={img.alt || img.caption || ""}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 </div>
 ))}
 </div>
 </section>
 );
 }

 // 3. Variante Slider (Carrossel Horizontal Deslizante)
 if (variant === "slider") {
 return (
 <section className="w-full max-w-6xl mx-auto px-4 py-8 space-y-4">
 {content.title && (
 <h2 className="text-xl @md:text-2xl font-black text-foreground tracking-tight">
 {content.title}
 </h2>
 )}
 <div className="flex gap-4 overflow-x-auto scroll-area-carousel no-scrollbar pb-2 snap-x snap-mandatory">
 {images.map((img, idx) => (
 <div
 key={idx}
 className="shrink-0 w-72 sm:w-80 aspect-square rounded-lg overflow-hidden bg-muted/40 relative group cursor-pointer snap-start shadow-2xs"
 >
 <img
 src={img.url || img.image_url}
 alt={img.alt || img.caption || ""}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 </div>
 ))}
 </div>
 </section>
 );
 }

  // 4. Variante Padrão Grid Regular
  return (
    <section className="w-full max-w-6xl mx-auto px-4 py-8 space-y-6">
      {content.title && (
        <h2 className="text-xl @md:text-2xl font-black text-foreground tracking-tight">
          {content.title}
        </h2>
      )}

      <div className={cn("grid", visuals.gapClass, resolveDesktopGridColumnsClass(columns, 3))}>
        {images.map((img, idx) => {
          const Wrapper = img.link ? "a" : "div";
          const wrapperProps = img.link ? { href: img.link } : {};

          return (
            <Wrapper
              key={idx}
              {...wrapperProps}
              style={visuals.itemSurfaceStyle}
              className={cn(
                "relative group overflow-hidden flex items-center justify-center cursor-pointer transition-colors duration-200 motion-reduce:transition-none",
                explicitShapeClass,
                visuals.itemSurfaceClass,
              )}
            >
              <img
                src={img.url || img.image_url}
                alt={img.alt || img.caption || ""}
                style={visuals.imgStyle}
                className={cn(
                  "w-full h-full transition-transform duration-200 motion-reduce:transition-none motion-reduce:transform-none group-hover:scale-105",
                  visuals.fitClass,
                  visuals.effectClass,
                )}
              />

              <div className="absolute inset-0 bg-foreground/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 motion-reduce:transition-none flex flex-col items-center justify-center p-4 text-center text-foreground">
                <ZoomIn className="size-6 mb-2 scale-75 group-hover:scale-100 transition-transform duration-300 motion-reduce:transition-none" />
                {(img.caption || img.alt) && (
                  <p className="text-xs font-semibold leading-relaxed line-clamp-3">
                    {img.caption || img.alt}
                  </p>
                )}
              </div>
            </Wrapper>
          );
        })}
      </div>
    </section>
  );
}
