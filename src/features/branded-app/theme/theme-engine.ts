/**
 * theme-engine.ts — Motor de Tema Puro (SSR + Preview + Runtime) do App Oficial.
 * - Mapeia AppThemeConfig para CSS variables semânticas com escopo no root do app e em Portais.
 * - Suporta light / dark reais (derivação semântica, nunca inversão cega) e 6 surfaceStyles.
 * - Calcula contraste WCAG 2.2 AA (4.5:1 texto normal / 3:1 grande e controles) e emite alertas
 *   acionáveis sem alterar silenciosamente a cor da marca.
 */

import { TOKEN_HEX } from "@/lib/design-tokens";
import type {
  AppButtonShape,
  AppButtonStyleConfig,
  AppSurfaceStyle,
  AppThemeConfig,
} from "../model/app-document.schema";

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export function parseHexToRgb(hex: string): RgbTuple | null {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  return null;
}

export function computeRelativeLuminance(hex: string): number {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return 0.5;
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const lumA = computeRelativeLuminance(hexA);
  const lumB = computeRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function pickAccessibleForeground(bgHex: string): string {
  const contrastWhite = computeContrastRatio(bgHex, TOKEN_HEX.white);
  const contrastDark = computeContrastRatio(bgHex, TOKEN_HEX.neutral900);
  return contrastWhite >= contrastDark ? TOKEN_HEX.white : TOKEN_HEX.neutral900;
}

function rgbToHex({ r, g, b }: RgbTuple): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g).toString(16).padStart(2, "0")}${clamp(b).toString(16).padStart(2, "0")}`;
}

function blendHex(baseHex: string, mixHex: string, ratio: number): string {
  const a = parseHexToRgb(baseHex);
  const b = parseHexToRgb(mixHex);
  if (!a || !b) return baseHex;
  return rgbToHex({
    r: a.r + (b.r - a.r) * ratio,
    g: a.g + (b.g - a.g) * ratio,
    b: a.b + (b.b - a.b) * ratio,
  });
}

export interface ThemeContrastIssue {
  pair: "text_on_background" | "primary_foreground" | "primary_on_background" | "card_text";
  ratio: number;
  minimumRequired: number;
  suggestion: string;
}

export interface ResolvedAppTheme {
  mode: "light" | "dark";
  surfaceStyle: AppSurfaceStyle;
  cssVars: Record<string, string>;
  dataAttributes: {
    "data-builder-canvas-isolated": "true";
    "data-surface-style": AppSurfaceStyle;
    "data-app-theme-mode": "light" | "dark";
    "data-app-density": AppThemeConfig["density"];
  };
  contrastAudit: {
    passedAA: boolean;
    textOnBackgroundRatio: number;
    primaryForegroundRatio: number;
    primaryOnBackgroundRatio: number;
    issues: ThemeContrastIssue[];
  };
}

function resolveButtonRadiusToken(shape: AppButtonShape, baseRadius: string): string {
  switch (shape) {
    case "square":
      return "0.25rem";
    case "pill":
      return "9999px";
    case "underline":
      return "0rem";
    case "rounded":
    default:
      return baseRadius;
  }
}

export function resolveAppThemeTokens(
  theme: AppThemeConfig,
  systemPrefersDark = false,
): ResolvedAppTheme {
  const isDarkLuxury = theme.surfaceStyle === "dark_luxury";
  const resolvedMode: "light" | "dark" =
    isDarkLuxury || theme.mode === "dark" || (theme.mode === "system" && systemPrefersDark)
      ? "dark"
      : "light";

  // Derivação semântica real para Dark vs Light (nunca inversão cega de cor)
  const rawBgLuminance = computeRelativeLuminance(theme.backgroundColor);
  const backgroundHex =
    resolvedMode === "dark"
      ? rawBgLuminance < 0.18
        ? theme.backgroundColor
        : isDarkLuxury
          ? TOKEN_HEX.neutral950
          : TOKEN_HEX.neutral900
      : rawBgLuminance > 0.5
        ? theme.backgroundColor
        : TOKEN_HEX.white;

  const rawTextRatio = computeContrastRatio(theme.textColor, backgroundHex);
  const foregroundHex =
    resolvedMode === "dark"
      ? rawTextRatio >= 4.5
        ? theme.textColor
        : TOKEN_HEX.neutral50
      : rawTextRatio >= 4.5
        ? theme.textColor
        : TOKEN_HEX.neutral900;

  const primaryHex = theme.primaryColor || TOKEN_HEX.neutral900;
  const primaryFgHex = pickAccessibleForeground(primaryHex);

  const cardHex =
    theme.surfaceColor ||
    (resolvedMode === "dark"
      ? TOKEN_HEX.neutral900
      : theme.surfaceStyle === "flat"
        ? backgroundHex
        : TOKEN_HEX.white);

  const cardFgHex = pickAccessibleForeground(cardHex);
  const mutedHex =
    resolvedMode === "dark"
      ? blendHex(backgroundHex, TOKEN_HEX.white, 0.08)
      : blendHex(backgroundHex, TOKEN_HEX.neutral900, 0.045);

  const mutedFgHex =
    resolvedMode === "dark"
      ? blendHex(foregroundHex, backgroundHex, 0.32)
      : blendHex(foregroundHex, backgroundHex, 0.42);

  const borderHex =
    resolvedMode === "dark"
      ? blendHex(backgroundHex, TOKEN_HEX.white, theme.surfaceStyle === "outlined" ? 0.24 : 0.14)
      : blendHex(backgroundHex, TOKEN_HEX.neutral900, theme.surfaceStyle === "outlined" ? 0.22 : 0.11);

  const accentHex =
    theme.accentColor ||
    (resolvedMode === "dark"
      ? blendHex(backgroundHex, primaryHex, 0.22)
      : blendHex(backgroundHex, primaryHex, 0.1));
  const accentFgHex = pickAccessibleForeground(accentHex);

  const secondaryHex = theme.secondaryColor || mutedHex;
  const secondaryFgHex = pickAccessibleForeground(secondaryHex);

  const primaryBtn: AppButtonStyleConfig = theme.buttons?.primary || {
    variant: "filled",
    shape: "rounded",
    borderWidthPx: 1,
    uppercase: false,
    iconPlacement: "left",
  };
  const secondaryBtn: AppButtonStyleConfig = theme.buttons?.secondary || {
    variant: "outline",
    shape: "rounded",
    borderWidthPx: 1,
    uppercase: false,
    iconPlacement: "left",
  };

  const primaryBtnBg = primaryBtn.backgroundColor || primaryHex;
  const primaryBtnFg = primaryBtn.textColor || pickAccessibleForeground(primaryBtnBg);
  const primaryBtnBorder = primaryBtn.borderColor || primaryBtnBg;

  const secondaryBtnBg =
    secondaryBtn.variant === "filled"
      ? secondaryBtn.backgroundColor || secondaryHex
      : "transparent";
  const secondaryBtnFg =
    secondaryBtn.textColor ||
    (secondaryBtn.variant === "filled" ? pickAccessibleForeground(secondaryBtnBg) : foregroundHex);
  const secondaryBtnBorder = secondaryBtn.borderColor || borderHex;

  // Auditoria WCAG 2.2 AA explícita (sem mutação silenciosa da marca)
  const textOnBackgroundRatio = computeContrastRatio(foregroundHex, backgroundHex);
  const primaryForegroundRatio = computeContrastRatio(primaryFgHex, primaryHex);
  const primaryOnBackgroundRatio = computeContrastRatio(primaryHex, backgroundHex);
  const issues: ThemeContrastIssue[] = [];

  if (textOnBackgroundRatio < 4.5) {
    issues.push({
      pair: "text_on_background",
      ratio: textOnBackgroundRatio,
      minimumRequired: 4.5,
      suggestion: `Ajuste a cor do texto para ${pickAccessibleForeground(backgroundHex)} para atingir contraste >= 4.5:1.`,
    });
  }
  if (primaryForegroundRatio < 4.5) {
    issues.push({
      pair: "primary_foreground",
      ratio: primaryForegroundRatio,
      minimumRequired: 4.5,
      suggestion: "Escureça ou clareie ligeiramente a cor primária para garantir leitura em botões.",
    });
  }
  if (primaryOnBackgroundRatio < 3) {
    issues.push({
      pair: "primary_on_background",
      ratio: primaryOnBackgroundRatio,
      minimumRequired: 3,
      suggestion: `A cor primária (${primaryHex}) tem baixo contraste (${primaryOnBackgroundRatio}:1) sobre o fundo (${backgroundHex}).`,
    });
  }

  const cssVars: Record<string, string> = {
    "--primary": primaryHex,
    "--primary-foreground": primaryFgHex,
    "--ring": primaryHex,
    "--background": backgroundHex,
    "--foreground": foregroundHex,
    "--card": cardHex,
    "--card-foreground": cardFgHex,
    "--popover": cardHex,
    "--popover-foreground": cardFgHex,
    "--secondary": secondaryHex,
    "--secondary-foreground": secondaryFgHex,
    "--muted": mutedHex,
    "--muted-foreground": mutedFgHex,
    "--accent": accentHex,
    "--accent-foreground": accentFgHex,
    "--border": borderHex,
    "--input": borderHex,
    "--radius": theme.borderRadius || "0.75rem",
    "--app-primary": primaryHex,
    "--app-bg": backgroundHex,
    "--app-fg": foregroundHex,
    "--app-surface": cardHex,
    "--app-btn-primary-bg": primaryBtnBg,
    "--app-btn-primary-fg": primaryBtnFg,
    "--app-btn-primary-border": primaryBtnBorder,
    "--app-btn-primary-radius": resolveButtonRadiusToken(primaryBtn.shape, theme.borderRadius),
    "--app-btn-primary-border-width": `${primaryBtn.borderWidthPx ?? 1}px`,
    "--app-btn-secondary-bg": secondaryBtnBg,
    "--app-btn-secondary-fg": secondaryBtnFg,
    "--app-btn-secondary-border": secondaryBtnBorder,
    "--app-btn-secondary-radius": resolveButtonRadiusToken(secondaryBtn.shape, theme.borderRadius),
    "--app-btn-secondary-border-width": `${secondaryBtn.borderWidthPx ?? 1}px`,
  };

  if (theme.headingFont?.trim()) {
    cssVars["--font-heading"] = theme.headingFont.trim();
  }
  if (theme.bodyFont?.trim()) {
    cssVars["--font-sans"] = theme.bodyFont.trim();
    cssVars["--font-body"] = theme.bodyFont.trim();
  }

  return {
    mode: resolvedMode,
    surfaceStyle: theme.surfaceStyle,
    cssVars,
    dataAttributes: {
      "data-builder-canvas-isolated": "true",
      "data-surface-style": theme.surfaceStyle,
      "data-app-theme-mode": resolvedMode,
      "data-app-density": theme.density || "comfortable",
    },
    contrastAudit: {
      passedAA: issues.length === 0,
      textOnBackgroundRatio,
      primaryForegroundRatio,
      primaryOnBackgroundRatio,
      issues,
    },
  };
}
