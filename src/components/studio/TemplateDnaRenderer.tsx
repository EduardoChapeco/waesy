/**
 * TemplateDnaRenderer.tsx — Lightweight Declarative Renderer for SimsCanvas 102+ Templates.
 *
 * Strictly additive: preserves all 18 existing React components in `src/components/social-templates/`.
 * Renders normalized 0–100% coordinate layers stored in Postgres (`studio_template_variants`)
 * with Brand Kit hydration and optional image crop/zoom/fit controls.
 */

import React, { useState } from "react";
import { cn } from "@/lib/utils";

export type TemplateDnaLayerType = "text" | "image" | "badge" | "shape" | "cta" | "logo";

export interface TemplateDnaLayer {
  id: string;
  type: TemplateDnaLayerType;
  fieldKey?: string;
  /** Normalized percentages 0..100 relative to artboard. */
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
  text?: string;
  imageUrl?: string;
  objectFit?: "cover" | "contain";
  focalX?: number;
  focalY?: number;
  zoom?: number;
  maskShape?: "none" | "rounded" | "pill" | "oval";
  align?: "left" | "center" | "right";
  weight?: "normal" | "medium" | "semibold" | "bold";
  sizeToken?: "xs" | "sm" | "base" | "lg" | "xl" | "2xl" | "3xl";
  tone?: "primary" | "surface" | "foreground" | "muted" | "accent" | "destructive";
  opacity?: number;
}

export interface TemplateDnaVariantData {
  id: string;
  name: string;
  aspect_ratio: "1:1" | "4:5" | "9:16" | "16:9" | "a4_portrait" | "a4_landscape";
  layers_json: TemplateDnaLayer[];
  default_copy_json?: Record<string, string>;
}

export interface TemplateDnaRendererProps {
  variant: TemplateDnaVariantData;
  values?: Record<string, string | undefined>;
  brandLogoUrl?: string | null;
  brandName?: string;
  className?: string;
  onSelectLayer?: (layerId: string) => void;
  selectedLayerId?: string | null;
}

const ASPECT_CLASS_MAP: Record<TemplateDnaVariantData["aspect_ratio"], string> = {
  "1:1": "aspect-square",
  "4:5": "aspect-4/5",
  "9:16": "aspect-9/16",
  "16:9": "aspect-video",
  a4_portrait: "aspect-3/4",
  a4_landscape: "aspect-4/3",
};

const TEXT_SIZE_MAP: Record<NonNullable<TemplateDnaLayer["sizeToken"]>, string> = {
  xs: "text-xs leading-tight",
  sm: "text-sm leading-snug",
  base: "text-base leading-snug",
  lg: "text-lg leading-tight",
  xl: "text-xl leading-tight",
  "2xl": "text-2xl leading-none",
  "3xl": "text-3xl leading-none",
};

const TONE_SURFACE_MAP: Record<NonNullable<TemplateDnaLayer["tone"]>, string> = {
  primary: "bg-primary text-primary-foreground",
  surface: "bg-card text-card-foreground",
  foreground: "bg-foreground text-background",
  muted: "bg-muted text-foreground",
  accent: "bg-accent text-accent-foreground",
  destructive: "bg-destructive text-destructive-foreground",
};

const TONE_TEXT_MAP: Record<NonNullable<TemplateDnaLayer["tone"]>, string> = {
  primary: "text-primary",
  surface: "text-card-foreground",
  foreground: "text-foreground",
  muted: "text-muted-foreground",
  accent: "text-accent-foreground",
  destructive: "text-destructive",
};

const MASK_MAP: Record<NonNullable<TemplateDnaLayer["maskShape"]>, string> = {
  none: "rounded-none",
  rounded: "rounded-xl",
  pill: "rounded-full",
  oval: "rounded-full",
};

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

function sanitizeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  return undefined;
}

export function TemplateDnaRenderer({
  variant,
  values = {},
  brandLogoUrl,
  brandName,
  className,
  onSelectLayer,
  selectedLayerId,
}: TemplateDnaRendererProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const layers = Array.isArray(variant.layers_json) ? variant.layers_json : [];
  const defaults = variant.default_copy_json || {};

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-xl border border-border bg-card select-none",
        ASPECT_CLASS_MAP[variant.aspect_ratio] ?? "aspect-square",
        className,
      )}
      data-template-dna-id={variant.id}
      aria-label={variant.name}
    >
      {layers.map((layer) => {
        const isSelected = selectedLayerId === layer.id;
        const resolvedText =
          (layer.fieldKey ? values[layer.fieldKey] ?? defaults[layer.fieldKey] : undefined) ??
          layer.text ??
          (layer.type === "logo" ? brandName : "");
        const rawImage =
          (layer.fieldKey ? values[layer.fieldKey] : undefined) ??
          layer.imageUrl ??
          (layer.type === "logo" ? brandLogoUrl ?? undefined : undefined);
        const resolvedImage = failedImages[layer.id] ? undefined : sanitizeImageUrl(rawImage);

        const posStyle: React.CSSProperties = {
          left: `${clampPct(layer.x)}%`,
          top: `${clampPct(layer.y)}%`,
          width: `${clampPct(layer.w)}%`,
          height: `${clampPct(layer.h)}%`,
          zIndex: layer.zIndex ?? 1,
          opacity: layer.opacity ?? 1,
        };

        const alignClass =
          layer.align === "center"
            ? "text-center items-center justify-center"
            : layer.align === "right"
              ? "text-right items-center justify-end"
              : "text-left items-center justify-start";

        const weightClass =
          layer.weight === "bold"
            ? "font-bold"
            : layer.weight === "semibold"
              ? "font-semibold"
              : layer.weight === "medium"
                ? "font-medium"
                : "font-normal";

        const interactiveClass = onSelectLayer ? "cursor-pointer" : "";

        return (
          <div
            key={layer.id}
            style={posStyle}
            role={onSelectLayer ? "button" : undefined}
            tabIndex={onSelectLayer ? 0 : undefined}
            onClick={onSelectLayer ? () => onSelectLayer(layer.id) : undefined}
            onKeyDown={
              onSelectLayer
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectLayer(layer.id);
                    }
                  }
                : undefined
            }
            className={cn(
              "absolute flex overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              MASK_MAP[layer.maskShape ?? "none"],
              interactiveClass,
              isSelected && "ring-2 ring-primary",
            )}
          >
            {layer.type === "image" || (layer.type === "logo" && resolvedImage) ? (
              resolvedImage ? (
                <img
                  src={resolvedImage}
                  alt={resolvedText || variant.name}
                  onError={() =>
                    setFailedImages((prev) =>
                      prev[layer.id] ? prev : { ...prev, [layer.id]: true },
                    )
                  }
                  className={cn(
                    "h-full w-full",
                    layer.objectFit === "contain" ? "object-contain" : "object-cover",
                  )}
                  style={{
                    objectPosition: `${layer.focalX ?? 50}% ${layer.focalY ?? 50}%`,
                    transform: layer.zoom && layer.zoom !== 1 ? `scale(${layer.zoom})` : undefined,
                  }}
                />
              ) : null
            ) : layer.type === "shape" ? (
              <div
                className={cn(
                  "h-full w-full",
                  TONE_SURFACE_MAP[layer.tone ?? "muted"],
                )}
              />
            ) : layer.type === "badge" || layer.type === "cta" ? (
              <div
                className={cn(
                  "flex h-full w-full px-3 py-1",
                  alignClass,
                  weightClass,
                  TEXT_SIZE_MAP[layer.sizeToken ?? "xs"],
                  TONE_SURFACE_MAP[layer.tone ?? "primary"],
                )}
              >
                <span className="break-words">{resolvedText}</span>
              </div>
            ) : (
              <div
                className={cn(
                  "flex h-full w-full",
                  alignClass,
                  weightClass,
                  TEXT_SIZE_MAP[layer.sizeToken ?? "base"],
                  TONE_TEXT_MAP[layer.tone ?? "foreground"],
                )}
              >
                <span className="break-words whitespace-pre-line">{resolvedText}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
