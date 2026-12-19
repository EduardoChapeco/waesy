import { describe, expect, it } from "vitest";
import {
  BUTTON_VISUAL_STYLE_LIST,
  DESIGN_PACK_ID_LIST,
  DESIGN_PACKS,
  ENTRANCE_ANIMATION_LIST,
  ROUNDNESS_LEVEL_LIST,
  getDesignPackById,
  resolveDesignPackTheme,
} from "../theme/design-packs";

describe("Onda 4 — Design Packs Multi-Estilo (WCAG 2.2 AA)", () => {
  it("disponibiliza exatamente os 10 Design Packs canônicos sem IDs duplicados", () => {
    expect(DESIGN_PACKS).toHaveLength(10);
    expect(new Set(DESIGN_PACK_ID_LIST).size).toBe(10);
    expect(ROUNDNESS_LEVEL_LIST).toHaveLength(4);
    expect(BUTTON_VISUAL_STYLE_LIST).toHaveLength(5);
    expect(ENTRANCE_ANIMATION_LIST).toHaveLength(12);
  });

  it("resolve todos os 10 packs no theme-engine garantindo contraste AA (>= 4.5:1 em texto)", () => {
    for (const pack of DESIGN_PACKS) {
      const resolved = resolveDesignPackTheme(pack.id);
      expect(resolved.cssVars["--background"]).toBeTruthy();
      expect(resolved.cssVars["--foreground"]).toBeTruthy();
      expect(resolved.contrastAudit.textOnBackgroundRatio, `Contraste body falhou em ${pack.id}`).toBeGreaterThanOrEqual(4.5);
      expect(resolved.contrastAudit.primaryForegroundRatio, `Contraste primary falhou em ${pack.id}`).toBeGreaterThanOrEqual(4.5);
      expect(resolved.contrastAudit.passedAA, `passedAA falhou em ${pack.id}: ${JSON.stringify(resolved.contrastAudit.issues)}`).toBe(true);
    }
  });

  it("não contém marcas de terceiros em labels ou descrições dos packs", () => {
    const forbidden = /\b(wix|cvc|ifood|decolar|airbnb|apple|stripe|canva|figma|noor|shopify|webflow|sympla)\b/i;
    for (const pack of DESIGN_PACKS) {
      expect(forbidden.test(pack.label), pack.label).toBe(false);
      expect(forbidden.test(pack.description), pack.description).toBe(false);
    }
    expect(getDesignPackById("inexistente")).toBeNull();
  });
});
