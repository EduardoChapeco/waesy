import React, { useMemo, useState } from "react";
import { Image as ImageIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  sanitizeVisualMediaUrl,
  type VisualMediaGalleryBlockData,
} from "@/lib/ai/visual-blocks";

export interface MediaGalleryBlockProps {
  data: VisualMediaGalleryBlockData;
  className?: string;
}

export function MediaGalleryBlock({ data, className }: MediaGalleryBlockProps) {
  const validItems = useMemo(() => {
    const raw = Array.isArray(data?.items) ? data.items : [];
    const normalized: Array<{ id: string; url: string; alt: string; caption?: string }> = [];
    raw.forEach((item, idx) => {
      const safeUrl = sanitizeVisualMediaUrl(item?.url);
      if (!safeUrl) return;
      normalized.push({
        id: item.id || `media-${idx}`,
        url: safeUrl,
        alt: item.alt || `Imagem ${idx + 1}`,
        ...(item.caption ? { caption: item.caption } : {}),
      });
    });
    return normalized;
  }, [data?.items]);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (validItems.length === 0) return null;

  const activeItem = activeIndex !== null ? validItems[activeIndex] || null : null;

  return (
    <div className={cn("w-full space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="size-4 text-primary shrink-0" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {data.title || "Galeria de Imagens"}
          </h4>
        </div>
        <span className="text-xs font-mono text-muted-foreground">{validItems.length} fotos</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {validItems.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveIndex(idx)}
            className="group relative aspect-video w-full rounded-xl overflow-hidden border border-border bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ampliar ${item.alt}`}
          >
            <img
              src={item.url}
              alt={item.alt}
              className="w-full h-full object-cover"
              loading="lazy"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          </button>
        ))}
      </div>

      <Dialog open={activeIndex !== null} onOpenChange={(open) => !open && setActiveIndex(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              {activeItem?.alt || "Visualizacao"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeItem?.caption || `${(activeIndex ?? 0) + 1} de ${validItems.length}`}
            </DialogDescription>
          </DialogHeader>

          {activeItem && (
            <div className="space-y-3">
              <div className="w-full aspect-video rounded-xl overflow-hidden bg-muted border border-border">
                <img
                  src={activeItem.url}
                  alt={activeItem.alt}
                  className="w-full h-full object-contain"
                />
              </div>

              {validItems.length > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setActiveIndex((prev) =>
                        prev === null ? 0 : (prev - 1 + validItems.length) % validItems.length,
                      )
                    }
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ChevronLeft className="size-4" />
                    <span>Anterior</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setActiveIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % validItems.length,
                      )
                    }
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Proxima</span>
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
