import type React from "react";
import type { OmniBlockStyling } from "@/types/omni-builder";

export type MediaShapeOption = "original" | "square" | "squircle" | "circle" | "landscape";
export type AvatarShapeOption = "circle" | "squircle" | "square";
export type MediaObjectFitOption = "contain" | "cover";
export type MediaSizeOption = "sm" | "md" | "lg";
export type MediaGapOption = "sm" | "md" | "lg";
export type ItemBackgroundModeOption = "transparent" | "filled";

export interface ResolvedMediaVisuals {
  shapeClass: string;
  sizeClass: string;
  gapClass: string;
  fitClass: string;
  effectClass: string;
  imgStyle: React.CSSProperties;
  itemSurfaceClass: string;
  itemSurfaceStyle: React.CSSProperties;
  hasItemBorder: boolean;
  isTransparentItem: boolean;
}

export interface VerifiedStoreSealItem {
  id: string;
  title: string;
  description: string;
  icon: "shield" | "check";
  isAuditedDbSeal: true;
}

const MEDIA_BLOCK_ID_REGEX =
  /(trust_badges|reputation_badges|info_cards|biolink_profile|biolink_action|testimonial|gallery|mosaic|banner|hero|carousel|product|store|tourism|travel|hotel|car_rental|social|stories|video|comparison|hotspot|spotlight|news_promethee|vitrine_|chef_|ingredient_|specialist_|flyer|category_icon|brand|logo)/i;

const MEDIA_PROP_KEY_REGEX =
  /(image|img|logo|avatar|cover|banner|photo|thumb|media|badges|cards|items|slides|posts|testimonials|links|video)/i;

export function resolveAvatarShapeClass(shape?: AvatarShapeOption | MediaShapeOption): string {
  switch (shape) {
    case "squircle":
      return "rounded-2xl";
    case "square":
      return "rounded-none";
    case "circle":
    default:
      return "rounded-full";
  }
}

export function resolveMediaShapeClass(shape?: MediaShapeOption): string {
  switch (shape) {
    case "circle":
      return "rounded-full aspect-square";
    case "squircle":
      return "rounded-2xl aspect-square";
    case "square":
      return "rounded-none aspect-square";
    case "landscape":
      return "rounded-xl aspect-video";
    case "original":
    default:
      return "rounded-lg";
  }
}

export function resolveMediaSizeClass(
  size?: MediaSizeOption,
  shape?: MediaShapeOption,
): string {
  const effectiveSize = size || "md";
  if (shape === "original") {
    if (effectiveSize === "sm") return "h-10 max-w-28";
    if (effectiveSize === "lg") return "h-20 max-w-48";
    return "h-14 max-w-36";
  }
  if (shape === "landscape") {
    if (effectiveSize === "sm") return "w-24 aspect-video";
    if (effectiveSize === "lg") return "w-48 aspect-video";
    return "w-36 aspect-video";
  }
  if (effectiveSize === "sm") return "size-12";
  if (effectiveSize === "lg") return "size-24";
  return "size-16";
}

export function resolveMediaFitClass(
  fit?: MediaObjectFitOption,
  fallback: MediaObjectFitOption = "contain",
): string {
  return (fit || fallback) === "cover" ? "object-cover" : "object-contain";
}

export function resolveMediaGapClass(
  gap?: MediaGapOption,
  fallback: "gap-2" | "gap-4" | "gap-6" = "gap-4",
): string {
  if (gap === "sm") return "gap-2";
  if (gap === "lg") return "gap-6";
  if (gap === "md") return "gap-4";
  return fallback;
}

export function getBlockMediaScopeProps(styling?: Partial<OmniBlockStyling> | null): {
  hasMediaScope: boolean;
  className: string;
  dataAttrs: Record<string, string | undefined>;
  style: React.CSSProperties;
} {
  if (!styling) {
    return { hasMediaScope: false, className: "", dataAttrs: {}, style: {} };
  }
  const hasShape = Boolean(styling.mediaShape && styling.mediaShape !== "original");
  const hasFit = Boolean(styling.mediaObjectFit);
  const hasMono = Boolean(styling.mediaMonochrome);
  const hasOpacity =
    typeof styling.mediaOpacity === "number" &&
    Number.isFinite(styling.mediaOpacity) &&
    styling.mediaOpacity < 100;

  const hasMediaScope = hasShape || hasFit || hasMono || hasOpacity;
  if (!hasMediaScope) {
    return { hasMediaScope: false, className: "", dataAttrs: {}, style: {} };
  }

  const clampedOpacity = hasOpacity
    ? Math.max(30, Math.min(100, styling.mediaOpacity as number)) / 100
    : undefined;

  return {
    hasMediaScope: true,
    className: "waesy-block-media-scope",
    dataAttrs: {
      ...(hasShape ? { "data-media-shape": styling.mediaShape } : {}),
      ...(hasFit ? { "data-media-fit": styling.mediaObjectFit } : {}),
      ...(hasMono ? { "data-media-mono": "true" } : {}),
      ...(hasOpacity ? { "data-media-opacity": "true" } : {}),
    },
    style: clampedOpacity !== undefined
      ? ({ "--waesy-media-opacity": String(clampedOpacity) } as React.CSSProperties)
      : {},
  };
}

export function resolveDesktopGridColumnsClass(columns?: number, fallback = 4): string {
  const cols = Number.isFinite(Number(columns)) ? Math.round(Number(columns)) : fallback;
  switch (cols) {
    case 2:
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2";
    case 3:
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
    case 5:
      return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
    case 6:
      return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6";
    case 4:
    default:
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";
  }
}

export function resolveMediaVisualProps(
  styling?: Partial<OmniBlockStyling> | null,
  defaults?: {
    defaultShape?: MediaShapeOption;
    defaultFit?: MediaObjectFitOption;
    defaultSize?: MediaSizeOption;
    defaultItemBorder?: boolean;
    defaultItemBackgroundMode?: ItemBackgroundModeOption;
  },
): ResolvedMediaVisuals {
  const shape = styling?.mediaShape || defaults?.defaultShape || "original";
  const fit = styling?.mediaObjectFit || defaults?.defaultFit || "contain";
  const size = styling?.mediaSize || defaults?.defaultSize || "md";
  const hasItemBorder =
    typeof styling?.itemBorder === "boolean"
      ? styling.itemBorder
      : (defaults?.defaultItemBorder ?? true);
  const isTransparentItem =
    (styling?.itemBackgroundMode || defaults?.defaultItemBackgroundMode || "filled") ===
    "transparent";

  const rawOpacity =
    typeof styling?.mediaOpacity === "number" && Number.isFinite(styling.mediaOpacity)
      ? Math.max(30, Math.min(100, styling.mediaOpacity))
      : undefined;

  const imgStyle: React.CSSProperties = {};
  if (typeof rawOpacity === "number") {
    imgStyle.opacity = rawOpacity / 100;
  }

  const itemSurfaceStyle: React.CSSProperties = {};
  if (hasItemBorder) {
    if (styling?.itemBorderWidth && styling.itemBorderWidth !== "0") {
      itemSurfaceStyle.borderWidth = `${styling.itemBorderWidth}px`;
      itemSurfaceStyle.borderStyle = "solid";
    }
    if (styling?.itemBorderColor) {
      itemSurfaceStyle.borderColor = styling.itemBorderColor;
    }
  } else {
    itemSurfaceStyle.borderWidth = "0px";
  }

  const itemSurfaceClass = [
    isTransparentItem ? "bg-transparent" : "bg-card",
    hasItemBorder ? "border border-border/60" : "border-0",
  ].join(" ");

  const effectClass = styling?.mediaMonochrome
    ? "grayscale hover:grayscale-0 transition-opacity duration-200 motion-reduce:transition-none"
    : "transition-opacity duration-200 motion-reduce:transition-none";

  return {
    shapeClass: resolveMediaShapeClass(shape),
    sizeClass: resolveMediaSizeClass(size, shape),
    gapClass: resolveMediaGapClass(styling?.mediaGap, "gap-4"),
    fitClass: resolveMediaFitClass(fit, defaults?.defaultFit || "contain"),
    effectClass,
    imgStyle,
    itemSurfaceClass,
    itemSurfaceStyle,
    hasItemBorder,
    isTransparentItem,
  };
}

/**
 * Resolve selos verificados oficiais estritamente a partir de flags auditados no registro da loja.
 * Invariante B.33 (Anti-Fake): nunca exibe selo verificado sem confirmação real no banco.
 */
export function resolveVerifiedStoreSeals(
  storeData: Record<string, any> | null | undefined,
  options: { showVerifiedCnpj?: boolean; showVerifiedWaesy?: boolean },
): VerifiedStoreSealItem[] {
  if (!storeData || typeof storeData !== "object") return [];
  const seals: VerifiedStoreSealItem[] = [];
  const settings =
    storeData.settings && typeof storeData.settings === "object"
      ? (storeData.settings as Record<string, any>)
      : {};

  const hasVerifiedWaesy =
    storeData.waesy_verified === true ||
    storeData.is_verified === true ||
    storeData.verified === true ||
    settings.is_verified === true ||
    Boolean(String(storeData.verified_badge_url || "").trim());

  const hasVerifiedCnpj =
    storeData.cnpj_verified === true ||
    storeData.document_verified === true ||
    storeData.is_cnpj_verified === true ||
    settings.cnpj_verified === true ||
    (Boolean(String(storeData.cnpj || settings.cnpj || "").trim()) && hasVerifiedWaesy);

  if (options.showVerifiedCnpj && hasVerifiedCnpj) {
    seals.push({
      id: "waesy-db-verified-cnpj",
      title: "CNPJ Verificado",
      description: "Documento empresarial auditado na plataforma.",
      icon: "shield",
      isAuditedDbSeal: true,
    });
  }

  if (options.showVerifiedWaesy && hasVerifiedWaesy) {
    seals.push({
      id: "waesy-db-verified-store",
      title: "Empresa Verificada Waesy",
      description: "Identidade comercial confirmada oficialmente.",
      icon: "check",
      isAuditedDbSeal: true,
    });
  }

  return seals;
}

/**
 * Determina se um bloco suporta controles avançados de imagem, logo ou mídia na aba Aparência.
 */
export function blockHasMediaControls(
  blockType: string,
  config?: Record<string, any> | null,
  defaultProps?: Record<string, any> | null,
): boolean {
  if (MEDIA_BLOCK_ID_REGEX.test(blockType)) return true;
  const merged = { ...(defaultProps || {}), ...(config || {}) };
  return Object.keys(merged).some((key) => MEDIA_PROP_KEY_REGEX.test(key));
}
