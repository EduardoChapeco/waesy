import { describe, expect, it } from "vitest";
import {
  buildShowcaseSurfaceTokens,
  resolveProposalCardSurfaceStyle,
} from "../showcase-surface";
import { resolveWebShowcaseTheme } from "@/lib/tourism/proposal-theme-palettes";

describe("showcase-surface — estilo personalizável de cards e bordas", () => {
  it("usa borderless como padrão para editorial/boutique e tinted_border para dark", () => {
    expect(resolveProposalCardSurfaceStyle(undefined, "editorial")).toBe("borderless");
    expect(resolveProposalCardSurfaceStyle(undefined, "boutique")).toBe("borderless");
    expect(resolveProposalCardSurfaceStyle(undefined, "dark")).toBe("tinted_border");
    expect(resolveProposalCardSurfaceStyle("tinted_border", "editorial")).toBe("tinted_border");
    expect(resolveProposalCardSurfaceStyle("hairline", "editorial")).toBe("hairline");
  });

  it("gera tokens sem borda cinza em borderless e com borda da cor do tema em tinted_border", () => {
    const theme = resolveWebShowcaseTheme("editorial", "#0066FF");

    const borderless = buildShowcaseSurfaceTokens({
      cardSurfaceStyle: "borderless",
      themePreset: "editorial",
      isDarkTheme: false,
      cssVars: theme.cssVars,
    });
    expect(borderless.cardClassName).not.toContain(" border ");
    expect(borderless.cardClassName).not.toContain("border-border");
    expect(borderless.cardStyle.backgroundColor).toBe(theme.cssVars["--p-surface"]);

    const tinted = buildShowcaseSurfaceTokens({
      cardSurfaceStyle: "tinted_border",
      themePreset: "editorial",
      isDarkTheme: false,
      cssVars: theme.cssVars,
    });
    expect(tinted.cardClassName).toContain("border");
    expect(tinted.cardStyle.borderColor).toBe(theme.cssVars["--p-brand-border"]);
    expect(tinted.chipStyle.borderColor).toBe(theme.cssVars["--p-brand-border"]);

    const hairline = buildShowcaseSurfaceTokens({
      cardSurfaceStyle: "hairline",
      themePreset: "modern",
      isDarkTheme: false,
      cssVars: theme.cssVars,
    });
    expect(hairline.cardClassName).toContain("border");
    expect(hairline.cardStyle.borderColor).toBe(theme.cssVars["--p-border"]);
  });
});
