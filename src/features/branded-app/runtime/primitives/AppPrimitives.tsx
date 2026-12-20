/**
 * AppPrimitives.tsx — Primitives Canônicas de Runtime do App Oficial (Onda 3 & P0 CVC/Uber/Wix).
 * Inclui ButtonElement e ServiceTile com suporte total a imagem/ilustração autoral individual por item,
 * crop/focalPoint, contain/cover, orientação, herança do tema global com override local,
 * alvos táteis >= 44px, zero links/botões aninhados e layout estável em loading/erro.
 */

import React, { useState } from "react";
import {
  AirplaneTilt,
  Bed,
  Compass,
  Car,
  Boat,
  Ticket,
  Sparkle,
  ShoppingBag,
  Calendar,
  MapPin,
  Phone,
  ChatCircleDots,
  Star,
  Storefront,
  Briefcase,
  ArrowRight,
  Image as ImageIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import type {
  AppAction,
  AppAssetMeta,
  AppButtonStyleConfig,
  AppThemeConfig,
  ButtonElementProps,
  NodeStyleOverrides,
  ServiceTileProps,
} from "../../model/app-document.schema";

const PRIMITIVE_ICON_MAP: Record<string, React.ComponentType<{ className?: string; weight?: any }>> = {
  Plane: AirplaneTilt,
  AirplaneTilt,
  Bed,
  Compass,
  Car,
  Ship: Boat,
  Boat,
  Ticket,
  Sparkles: Sparkle,
  Sparkle,
  ShoppingBag,
  Calendar,
  MapPin,
  Phone,
  Chat: ChatCircleDots,
  Star,
  Store: Storefront,
  Briefcase,
  ArrowRight,
};

export function renderPrimitiveIcon(iconName?: string, className = "size-5"): React.ReactNode {
  const Icon = (iconName && PRIMITIVE_ICON_MAP[iconName]) || Sparkle;
  return <Icon className={className} weight="duotone" aria-hidden="true" />;
}

export function resolveAssetUrlFromMap(
  assetId: string | null | undefined,
  fallbackUrl: string | null | undefined,
  assets: Record<string, AppAssetMeta>,
): { url: string | null; alt: string; focalPoint?: { x: number; y: number } } {
  if (assetId && assets[assetId]) {
    const meta = assets[assetId];
    return {
      url: meta.url,
      alt: meta.isDecorative ? "" : meta.alt || "",
      focalPoint: meta.focalPoint,
    };
  }
  return {
    url: fallbackUrl || null,
    alt: "",
    focalPoint: undefined,
  };
}

function buildRadiusClass(radius?: NodeStyleOverrides["borderRadius"]): string {
  switch (radius) {
    case "none":
      return "rounded-none";
    case "sm":
      return "rounded-sm";
    case "md":
      return "rounded-md";
    case "lg":
      return "rounded-lg";
    case "xl":
      return "rounded-xl";
    case "2xl":
      return "rounded-2xl";
    case "full":
      return "rounded-full";
    default:
      return "rounded-xl";
  }
}

function resolveButtonShapeClass(
  shape: ButtonElementProps["shape"],
  inherited: AppButtonStyleConfig["shape"],
): string {
  const effective = shape === "inherit" ? inherited : shape;
  switch (effective) {
    case "square":
      return "rounded-sm";
    case "pill":
      return "rounded-full";
    case "underline":
      return "rounded-none border-x-0 border-t-0 border-b-2";
    case "rounded":
    default:
      return "rounded-xl";
  }
}

function resolveAspectRatioClass(ratio: ServiceTileProps["aspectRatio"]): string {
  switch (ratio) {
    case "1/1":
      return "aspect-square";
    case "4/3":
      return "aspect-4/3";
    case "16/9":
      return "aspect-video";
    case "3/4":
      return "aspect-3/4";
    case "auto":
    default:
      return "";
  }
}

function resolveTileMediaBoxClass(size: ServiceTileProps["imageSize"]): string {
  switch (size) {
    case "sm":
      return "size-11";
    case "lg":
      return "size-20";
    case "full":
      return "w-full h-full";
    case "md":
    default:
      return "size-14";
  }
}

function resolveOrientationClass(orientation: "top" | "bottom" | "left" | "right"): string {
  switch (orientation) {
    case "bottom":
      return "flex-col-reverse items-center text-center";
    case "left":
      return "flex-row items-center text-left";
    case "right":
      return "flex-row-reverse items-center text-left";
    case "top":
    default:
      return "flex-col items-center text-center";
  }
}

export interface ButtonElementViewProps {
  nodeId: string;
  props: ButtonElementProps;
  style?: NodeStyleOverrides;
  theme?: AppThemeConfig;
  assets: Record<string, AppAssetMeta>;
  isSelected?: boolean;
  builderMode?: boolean;
  onAction?: (action: AppAction) => void;
}

/**
 * ButtonElement canônico (inline / filled / outline / ghost / text + imagem/ícone opcional).
 * Herda configuração global de botões do tema com override local e reset limpo.
 */
export function ButtonElementView({
  nodeId,
  props,
  style,
  theme,
  assets,
  isSelected = false,
  builderMode = false,
  onAction,
}: ButtonElementViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedMedia = resolveAssetUrlFromMap(props.imageAssetId, props.imageUrl, assets);
  const focal = props.focalPoint || resolvedMedia.focalPoint;

  const isSecondary = props.variant === "inherit_secondary";
  const globalBtnCfg: AppButtonStyleConfig =
    (isSecondary ? theme?.buttons?.secondary : theme?.buttons?.primary) || {
      variant: isSecondary ? "outline" : "filled",
      shape: "rounded",
      borderWidthPx: 1,
      uppercase: false,
      iconPlacement: "left",
    };

  const effectiveVariant =
    props.variant === "inherit_primary" || props.variant === "inherit_secondary"
      ? globalBtnCfg.variant
      : props.variant;

  const shapeClass = resolveButtonShapeClass(props.shape, globalBtnCfg.shape);
  const isMediaOnly = props.displayMode === "icon_only" || props.displayMode === "image_only";
  const accessibleName = props.accessibleName || props.label || "Ação";

  const inlineStyle: React.CSSProperties = {
    ...(style?.backgroundColor ? { backgroundColor: style.backgroundColor } : {}),
    ...(style?.textColor ? { color: style.textColor } : {}),
    ...(style?.borderColor ? { borderColor: style.borderColor } : {}),
  };

  const variantClass =
    effectiveVariant === "filled"
      ? "bg-primary text-primary-foreground border border-transparent hover:opacity-95"
      : effectiveVariant === "outline"
        ? "bg-transparent text-foreground border border-border hover:bg-muted/60"
        : effectiveVariant === "ghost"
          ? "bg-transparent text-foreground border border-transparent hover:bg-muted/60"
          : "bg-transparent text-primary border border-transparent underline-offset-4 hover:underline px-2";

  const showImage =
    (props.displayMode === "image_only" || props.displayMode === "image_text") &&
    Boolean(resolvedMedia.url) &&
    !imgFailed;
  const showIcon =
    props.displayMode === "icon_only" ||
    props.displayMode === "icon_text" ||
    ((props.displayMode === "image_only" || props.displayMode === "image_text") && !showImage);

  return (
    <button
      type="button"
      data-node-id={nodeId}
      data-node-type="button"
      disabled={props.disabled && !builderMode}
      aria-label={isMediaOnly ? accessibleName : undefined}
      onClick={() => {
        if (builderMode || props.disabled) return;
        onAction?.(props.action);
      }}
      style={inlineStyle}
      className={cn(
        "inline-flex justify-center gap-2 min-h-11 h-11 px-4 font-semibold text-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed",
        resolveOrientationClass(props.orientation),
        shapeClass,
        variantClass,
        globalBtnCfg.uppercase && "uppercase tracking-wide",
        style?.fullWidth && "w-full",
        isMediaOnly && "min-w-11 px-2",
        isSelected && "ring-2 ring-primary ring-offset-2",
      )}
    >
      {showImage && resolvedMedia.url && (
        <img
          src={resolvedMedia.url}
          alt={isMediaOnly ? "" : resolvedMedia.alt}
          onError={() => setImgFailed(true)}
          style={{
            width: `${props.imageSizePx || 24}px`,
            height: `${props.imageSizePx || 24}px`,
            objectPosition: focal ? `${focal.x}% ${focal.y}%` : "50% 50%",
          }}
          className={cn(
            "shrink-0 rounded-md",
            props.imageFit === "cover" ? "object-cover" : "object-contain",
          )}
        />
      )}
      {showIcon && renderPrimitiveIcon(props.iconName, "size-5 shrink-0")}
      {!isMediaOnly && <span className="break-words leading-snug">{props.label}</span>}
      {props.badgeText && (
        <span className="px-2 py-1 rounded-full bg-accent text-accent-foreground text-xs font-bold shrink-0">
          {props.badgeText}
        </span>
      )}
    </button>
  );
}

export interface ServiceTileViewProps {
  nodeId: string;
  props: ServiceTileProps;
  style?: NodeStyleOverrides;
  assets: Record<string, AppAssetMeta>;
  isSelected?: boolean;
  builderMode?: boolean;
  onAction?: (action: AppAction) => void;
}

/**
 * ServiceTile canônico (P0 — padrão CVC Discovery Dock / Uber Go Anywhere).
 * Cada tile possui mídia/ilustração própria independente (PNG/WebP transparente ou foto),
 * nunca recolorindo imagens multicoloridas, com área clicável inteira e zero clipping.
 */
export function ServiceTileView({
  nodeId,
  props,
  style,
  assets,
  isSelected = false,
  builderMode = false,
  onAction,
}: ServiceTileViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedMedia = resolveAssetUrlFromMap(props.imageAssetId, props.imageUrl, assets);
  const focal = props.focalPoint || resolvedMedia.focalPoint;
  const hasRealImage = Boolean(resolvedMedia.url) && !imgFailed;

  const isVisualOnly = props.presentation === "image_only";
  const isBgOverlay = props.presentation === "background_overlay";
  const isThumbnailCard = props.presentation === "thumbnail_card";
  const accessibleName = props.accessibleName || props.label || "Serviço";

  const surfaceClass =
    props.surfaceStyle === "soft_pill"
      ? "bg-muted/70 rounded-full"
      : props.surfaceStyle === "squircle"
        ? "bg-muted/55 rounded-2xl"
        : props.surfaceStyle === "outlined"
          ? "bg-card border border-border rounded-2xl"
          : props.surfaceStyle === "filled"
            ? "bg-primary/10 rounded-2xl"
            : "bg-transparent rounded-xl";

  const customStyle: React.CSSProperties = {
    ...(style?.backgroundColor ? { backgroundColor: style.backgroundColor } : {}),
    ...(style?.textColor ? { color: style.textColor } : {}),
    ...(style?.borderColor ? { borderColor: style.borderColor } : {}),
  };

  if (isBgOverlay) {
    return (
      <button
        type="button"
        data-node-id={nodeId}
        data-node-type="service_tile"
        disabled={props.disabled && !builderMode}
        aria-label={accessibleName}
        onClick={() => {
          if (builderMode || props.disabled) return;
          onAction?.(props.action);
        }}
        style={customStyle}
        className={cn(
          "relative w-full min-h-24 overflow-hidden flex flex-col justify-end p-3 text-left cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          resolveAspectRatioClass(props.aspectRatio),
          buildRadiusClass(style?.borderRadius || "2xl"),
          isSelected && "ring-2 ring-primary ring-offset-2",
        )}
      >
        {hasRealImage && resolvedMedia.url ? (
          <img
            src={resolvedMedia.url}
            alt=""
            aria-hidden="true"
            onError={() => setImgFailed(true)}
            style={{ objectPosition: focal ? `${focal.x}% ${focal.y}%` : "50% 50%" }}
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-muted flex items-center justify-center text-muted-foreground">
            <ImageIcon className="size-6" weight="duotone" aria-hidden="true" />
          </div>
        )}
        <div
          aria-hidden="true"
          style={{ opacity: (style?.overlayOpacity ?? 55) / 100 }}
          className="absolute inset-0 bg-foreground"
        />
        <div className="relative z-10 space-y-1 text-background">
          {props.badgeText && (
            <span className="inline-block px-2 py-1 rounded-full bg-primary text-primary-foreground text-xs font-bold">
              {props.badgeText}
            </span>
          )}
          <span className="block text-sm font-bold leading-tight break-words">{props.label}</span>
          {props.subtitle && (
            <span className="block text-xs opacity-90 leading-snug break-words">
              {props.subtitle}
            </span>
          )}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-node-id={nodeId}
      data-node-type="service_tile"
      disabled={props.disabled && !builderMode}
      aria-label={isVisualOnly ? accessibleName : undefined}
      onClick={() => {
        if (builderMode || props.disabled) return;
        onAction?.(props.action);
      }}
      style={customStyle}
      className={cn(
        "group relative flex gap-2 min-h-11 min-w-11 p-2 cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        resolveOrientationClass(props.orientation),
        buildRadiusClass(style?.borderRadius || "2xl"),
        isThumbnailCard && "w-full border border-border bg-card p-3",
        isSelected && "ring-2 ring-primary ring-offset-2",
      )}
    >
      {props.badgeText && (
        <span className="absolute -top-1 right-1 z-10 px-2 py-1 rounded-full bg-primary text-primary-foreground text-xs font-bold leading-none">
          {props.badgeText}
        </span>
      )}

      {props.presentation !== "text_only" && (
        <div
          className={cn(
            "shrink-0 flex items-center justify-center overflow-hidden",
            isThumbnailCard
              ? cn("w-full", resolveAspectRatioClass(props.aspectRatio || "4/3"), "rounded-xl bg-muted")
              : cn(resolveTileMediaBoxClass(props.imageSize), surfaceClass),
          )}
        >
          {(props.presentation === "image_text" ||
            props.presentation === "image_only" ||
            props.presentation === "thumbnail_card") &&
          hasRealImage &&
          resolvedMedia.url ? (
            <img
              src={resolvedMedia.url}
              alt={isVisualOnly ? "" : resolvedMedia.alt}
              loading="lazy"
              onError={() => setImgFailed(true)}
              style={{ objectPosition: focal ? `${focal.x}% ${focal.y}%` : "50% 50%" }}
              className={cn(
                props.imageFit === "cover"
                  ? "size-full object-cover"
                  : isThumbnailCard
                    ? "size-full object-contain p-2"
                    : "size-4/5 object-contain",
              )}
            />
          ) : (
            <span className="text-primary flex items-center justify-center">
              {renderPrimitiveIcon(props.iconName, "size-6")}
            </span>
          )}
        </div>
      )}

      {!isVisualOnly && (
        <div className="min-w-0 space-y-1">
          <span className="block text-xs font-semibold text-foreground leading-snug break-words">
            {props.label}
          </span>
          {props.subtitle && (
            <span className="block text-xs text-muted-foreground leading-snug break-words">
              {props.subtitle}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

export interface AppServiceDockProps {
  layout: "rail" | "grid";
  columnsMobile?: number;
  columnsDesktop?: number;
  children: React.ReactNode;
}

/**
 * Container responsivo de ServiceTiles:
 * - "rail": trilho horizontal suave com snap e affordance de continuação (padrão CVC) sem overflow da página
 * - "grid": grade 2-5 colunas conforme constraints responsivas (padrão Uber)
 */
export function AppServiceDock({
  layout,
  columnsMobile = 2,
  columnsDesktop = 5,
  children,
}: AppServiceDockProps) {
  if (layout === "rail") {
    return (
      <div className="w-full overflow-x-auto scroll-area-rail snap-x snap-mandatory pb-2">
        <div className="flex items-start gap-3 w-max pr-4">{children}</div>
      </div>
    );
  }

  const mobileCols = columnsMobile <= 1 ? "grid-cols-1" : "grid-cols-2";
  const desktopCols =
    columnsDesktop >= 5
      ? "sm:grid-cols-5"
      : columnsDesktop === 4
        ? "sm:grid-cols-4"
        : columnsDesktop === 3
          ? "sm:grid-cols-3"
          : "sm:grid-cols-2";

  return <div className={cn("grid gap-3 w-full", mobileCols, desktopCols)}>{children}</div>;
}
