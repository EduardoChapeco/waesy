import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  aspectPresetToCssValue,
  resolveExternalVideoEmbedSrc,
  type ProposalMediaItem,
} from "@/lib/tourism/proposal-normalization";
import { cn } from "@/lib/utils";

interface ProposalMediaCarouselProps {
  items: ProposalMediaItem[];
  titleFallback: string;
  onOpenLightbox?: (item: ProposalMediaItem, index: number) => void;
  aspect?: string;
}

export function ProposalMediaCarousel({
  items,
  titleFallback,
  onOpenLightbox,
  aspect = "4 / 3",
}: ProposalMediaCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  if (!Array.isArray(items) || items.length === 0) return null;

  const safeIdx = Math.min(activeIndex, items.length - 1);
  const current = items[safeIdx];
  const aspectRatio = aspectPresetToCssValue(current.aspectPreset) || aspect;
  const embedSrc = current.type === "video" ? resolveExternalVideoEmbedSrc(current.url) : null;
  const focalPos = current.objectPosition || "50% 50%";
  const focalScale = current.image_scale ?? current.scale;

  return (
    <div className="space-y-2 w-full">
      <div
        className="relative w-full overflow-hidden rounded-xl border border-border bg-muted group"
        style={{ aspectRatio }}
      >
        {current.type === "video" ? (
          embedSrc ? (
            <iframe
              src={embedSrc}
              title={current.caption || titleFallback}
              className="size-full border-0 min-h-48"
              allowFullScreen
            />
          ) : (
            <video
              src={current.url}
              controls
              preload="metadata"
              poster={current.video_poster_url || current.posterUrl}
              className="size-full object-cover"
              style={{
                objectPosition: focalPos,
                ...(focalScale && focalScale > 1 ? { transform: `scale(${focalScale})` } : {}),
              }}
            />
          )
        ) : (
          <img
            src={current.url}
            alt={current.caption || `${titleFallback} ${safeIdx + 1}`}
            className="size-full object-cover transition-transform duration-300"
            style={{
              objectPosition: focalPos,
              ...(focalScale && focalScale > 1 ? { transform: `scale(${focalScale})` } : {}),
            }}
            crossOrigin="anonymous"
          />
        )}

        {current.type === "image" && onOpenLightbox && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={() => onOpenLightbox(current, safeIdx)}
            aria-label="Ampliar imagem"
            className="absolute top-2.5 right-2.5 size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 rounded-full opacity-90 hover:opacity-100 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Maximize2 className="size-4" />
          </Button>
        )}

        {items.length > 1 && (
          <>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => setActiveIndex((prev) => (prev - 1 + items.length) % items.length)}
              aria-label="Mídia anterior"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 rounded-full opacity-90 hover:opacity-100 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => setActiveIndex((prev) => (prev + 1) % items.length)}
              aria-label="Próxima mídia"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 rounded-full opacity-90 hover:opacity-100 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronRight className="size-4" />
            </Button>
            <div className="absolute bottom-2 right-2 px-3 py-1 rounded-full bg-background/85 text-foreground text-xs font-mono font-bold">
              {safeIdx + 1}/{items.length}
            </div>
          </>
        )}
      </div>

      {items.length > 1 && (
        <div className="flex items-center gap-2 flex-wrap pb-1">
          {items.map((m, idx) => (
            <button
              key={m.id || idx}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`Selecionar mídia ${idx + 1}`}
              className={cn(
                "size-12 rounded-lg overflow-hidden border shrink-0 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                idx === safeIdx ? "border-primary ring-2 ring-primary/30 opacity-100" : "border-border opacity-70 hover:opacity-100",
              )}
            >
              {m.type === "video" ? (
                <div className="size-full bg-muted flex items-center justify-center text-2xs font-bold text-muted-foreground">
                  VID
                </div>
              ) : (
                <img src={m.url} alt="" className="size-full object-cover" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
