import type { CSSProperties } from "react";
import type { ProposalCardSurfaceStyle } from "@/lib/tourism/proposal-normalization";

export interface ShowcaseSurfaceTokens {
  styleMode: ProposalCardSurfaceStyle;
  isDarkTheme: boolean;
  cardClassName: string;
  cardStyle: CSSProperties;
  subtleClassName: string;
  subtleStyle: CSSProperties;
  chipClassName: string;
  chipStyle: CSSProperties;
  dividerClassName: string;
}

/**
 * Resolve o modo de superfície e borda da Página Web de proposta.
 * - `borderless`: sem bordas cinza visíveis; separação apenas por contraste tonal (`--p-surface` / `--p-subtle`).
 * - `tinted_border`: borda tonal derivada da cor do card/tema (`--p-brand-border`).
 * - `hairline`: fio sutil (`--p-border`) para layouts executivos/corporativos.
 */
export function resolveProposalCardSurfaceStyle(
  configured?: ProposalCardSurfaceStyle | null,
  themePreset?: string | null,
): ProposalCardSurfaceStyle {
  if (configured === "borderless" || configured === "tinted_border" || configured === "hairline") {
    return configured;
  }
  if (themePreset === "editorial" || themePreset === "boutique") {
    return "borderless";
  }
  if (themePreset === "dark") {
    return "tinted_border";
  }
  return "borderless";
}

export function buildShowcaseSurfaceTokens({
  cardSurfaceStyle,
  themePreset,
  isDarkTheme,
  cssVars,
}: {
  cardSurfaceStyle?: ProposalCardSurfaceStyle | null;
  themePreset?: string | null;
  isDarkTheme: boolean;
  cssVars: Record<string, string>;
}): ShowcaseSurfaceTokens {
  const styleMode = resolveProposalCardSurfaceStyle(cardSurfaceStyle, themePreset);

  const surfaceBg = isDarkTheme ? undefined : cssVars["--p-surface"];
  const subtleBg = isDarkTheme ? undefined : cssVars["--p-subtle"];
  const brandBorder = cssVars["--p-brand-border"];
  const hairlineBorder = cssVars["--p-border"];

  const borderStyle: CSSProperties =
    styleMode === "borderless"
      ? { borderColor: "transparent" }
      : styleMode === "tinted_border"
        ? { borderColor: brandBorder }
        : { borderColor: hairlineBorder };

  const cardClassName =
    styleMode === "borderless"
      ? isDarkTheme
        ? "rounded-2xl bg-foreground text-background"
        : "rounded-2xl bg-card text-foreground"
      : isDarkTheme
        ? "rounded-2xl border bg-foreground text-background"
        : "rounded-2xl border bg-card text-foreground";

  const subtleClassName =
    styleMode === "borderless"
      ? isDarkTheme
        ? "rounded-xl bg-background/10"
        : "rounded-xl bg-muted/45"
      : isDarkTheme
        ? "rounded-xl border bg-background/10"
        : "rounded-xl border bg-muted/35";

  const chipClassName =
    styleMode === "tinted_border"
      ? "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
      : "inline-flex items-center gap-2 rounded-full bg-muted/60 px-3 py-1 text-xs font-semibold";

  return {
    styleMode,
    isDarkTheme,
    cardClassName,
    cardStyle: {
      ...(surfaceBg ? { backgroundColor: surfaceBg } : {}),
      ...(styleMode !== "borderless" ? borderStyle : {}),
    },
    subtleClassName,
    subtleStyle: {
      ...(subtleBg ? { backgroundColor: subtleBg } : {}),
      ...(styleMode !== "borderless" ? borderStyle : {}),
    },
    chipClassName,
    chipStyle:
      styleMode === "tinted_border"
        ? { backgroundColor: cssVars["--p-brand-soft"], borderColor: brandBorder }
        : {},
    dividerClassName:
      styleMode === "tinted_border" ? "border-t border-primary/20" : "border-t border-border/50",
  };
}
