import React, { useEffect, useState } from "react";
import { MediaGalleryBlockData, OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { Image as ImageIcon, X, ZoomIn } from "lucide-react";
import {
  resolveDesktopGridColumnsClass,
  resolveMediaShapeClass,
  resolveMediaVisualProps,
} from "@/lib/builder/media-styling-utils";
import { cn } from "@/lib/utils";

export interface MediaGalleryMosaicProps {
  id: string;
  data: MediaGalleryBlockData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const MediaGalleryMosaic: React.FC<MediaGalleryMosaicProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile, isMedium } = useEffectiveViewport();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedImage]);

  const radiusClass = {
    none: "rounded-none",
    sm: "rounded-sm",
    md: "rounded-md",
    lg: "rounded-lg",
    xl: "rounded-lg",
    "2xl": "rounded-lg",
    full: "rounded-lg",
  }[styling?.borderRadius || "xl"];

  const sectionStyleResult = getSectionStyle(styling, isMobile);
  const activeLayout = styling?.layoutVariant || data.layout || "mosaic";
  const visuals = resolveMediaVisualProps(styling, {
    defaultShape: "square",
    defaultFit: "cover",
    defaultItemBorder: true,
    defaultItemBackgroundMode: "filled",
  });
  const explicitShapeClass = styling?.mediaShape ? resolveMediaShapeClass(styling.mediaShape) : "";

  const items = (data.items || []).filter((item) => !!item.imageUrl);

  return (
    <section
      id={id}
      style={sectionStyleResult.style}
      className={`relative w-full ${sectionStyleResult.className} border-b border-border/40 ${className}`.trim()}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Cabeçalho da Seção */}
        {(data.title || data.subtitle) && (
          <div className="text-center max-w-2xl mx-auto mb-12">
            {data.title && (
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground mb-3">
                {data.title}
              </h2>
            )}
            {data.subtitle && (
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                {data.subtitle}
              </p>
            )}
          </div>
        )}

        {/* Grade Mosaico Dinâmica ou Estado Vazio Honesto */}
        {items.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed border-border/80 p-12 text-center flex flex-col items-center justify-center bg-muted/10">
            <div className="size-14 rounded-lg bg-muted/60 flex items-center justify-center text-muted-foreground mb-3">
              <ImageIcon className="size-7" />
            </div>
            <h3 className="text-sm font-bold text-foreground">Galeria de Mídia Pronta</h3>
            <p className="text-xs text-muted-foreground max-w-sm mt-1">
              Adicione fotos reais de produtos, espaço ou serviços no painel lateral de Conteúdo para compor a galeria.
            </p>
          </div>
        ) : activeLayout === "marquee" ? (
          <div className="waesy-marquee-container relative w-full overflow-hidden py-2">
            <div className="waesy-marquee-track flex w-max items-stretch gap-4">
              {[...items, ...items].map((item, idx) => (
                <button
                  type="button"
                  key={`${item.id}-mq-${idx}`}
                  onClick={() => setSelectedImage(item.imageUrl)}
                  aria-label={item.title || "Ampliar imagem da galeria"}
                  style={visuals.itemSurfaceStyle}
                  className={cn(
                    "group relative w-64 shrink-0 overflow-hidden cursor-pointer transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none",
                    explicitShapeClass || `${radiusClass} aspect-square`,
                    visuals.itemSurfaceClass,
                  )}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title || "Imagem da galeria"}
                    style={visuals.imgStyle}
                    className={cn(
                      "w-full h-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none",
                      visuals.fitClass,
                      visuals.effectClass,
                    )}
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div
            className={
              activeLayout === "list"
                ? "max-w-3xl mx-auto flex flex-col gap-4"
                : activeLayout === "carousel"
                  ? "flex gap-4 overflow-x-auto scroll-area-carousel pb-2"
                  : isMobile
                    ? "grid grid-cols-1 gap-4"
                    : isMedium
                      ? "grid grid-cols-2 gap-4"
                      : activeLayout === "grid" || activeLayout === "grid_3"
                        ? cn("grid gap-6", resolveDesktopGridColumnsClass(styling?.gridColumns, 3))
                        : cn("grid gap-6", resolveDesktopGridColumnsClass(styling?.gridColumns, 4))
            }
          >
          {items.map((item, index) => {
            const isFeatured = activeLayout === "mosaic" && index === 0;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => setSelectedImage(item.imageUrl)}
                aria-label={item.title || "Ampliar imagem da galeria"}
                style={visuals.itemSurfaceStyle}
                className={cn(
                  "group relative overflow-hidden cursor-pointer transition-colors duration-300 hover:border-foreground/20 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none",
                  visuals.itemSurfaceClass,
                  explicitShapeClass || radiusClass,
                  activeLayout === "carousel"
                    ? "w-72 shrink-0 aspect-square"
                    : activeLayout === "list"
                      ? "w-full aspect-video"
                      : explicitShapeClass
                        ? ""
                        : isFeatured && !isMobile
                          ? "col-span-1 sm:col-span-2 aspect-video"
                          : "aspect-square",
                )}
              >
                <img
                  src={item.imageUrl}
                  alt={item.title || "Imagem da galeria"}
                  style={visuals.imgStyle}
                  className={cn(
                    "w-full h-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none",
                    visuals.fitClass,
                    visuals.effectClass,
                  )}
                  loading="lazy"
                />
                <div className="absolute inset-x-0 bottom-0 bg-card opacity-0 group-hover:opacity-100 transition-opacity duration-300 motion-reduce:transition-none flex flex-col justify-end p-4 border-t border-border text-foreground">
                  {item.title && (
                    <span className="text-sm sm:text-base font-bold tracking-tight text-foreground">{item.title}</span>
                  )}
                  {item.caption && (
                    <span className="text-xs text-muted-foreground mt-1">{item.caption}</span>
                  )}
                  <div className="absolute top-4 right-4 size-8 rounded-full bg-muted border border-border flex items-center justify-center text-foreground">
                    <ZoomIn className="size-4" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Visualização ampliada"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          {/* Backdrop Button */}
          <button
            type="button"
            onClick={() => setSelectedImage(null)}
            aria-label="Fechar visualização ampliada"
            className="fixed inset-0 bg-overlay cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />

          <button
            type="button"
            onClick={() => setSelectedImage(null)}
            aria-label="Fechar visualização ampliada"
            className="absolute top-6 right-6 z-10 size-11 min-h-11 rounded-full bg-card border border-border hover:bg-muted text-foreground flex items-center justify-center transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <X className="size-5" />
          </button>
          <img
            src={selectedImage}
            alt="Visualização ampliada"
            className="relative z-10 max-w-full max-h-screen-dvh rounded-lg object-contain cursor-default"
          />
        </div>
      )}
    </section>
  );
};