import { describe, expect, it } from "vitest";
import {
  MobileToolsConfigSchema,
  SectionStyleOverrideSchema,
  validateOptimisticRevision,
} from "../model/studio-editor.schema";

describe("Onda 13 — Studio Minimalista, Overrides e Concorrência", () => {
  it("valida overrides de estilo por seção e utilitários mobile", () => {
    expect(
      SectionStyleOverrideSchema.safeParse({
        designPackId: "playful_sticker",
        roundness: "pill",
        buttonStyle: "contrast_border",
        animation: "fade",
      }).success,
    ).toBe(true);
    expect(MobileToolsConfigSchema.safeParse({ quickActionBarEnabled: true, backToTopEnabled: true }).success).toBe(true);
  });

  it("detecta conflito de revisão otimista", () => {
    expect(validateOptimisticRevision(3, 3)).toEqual({ ok: true, conflict: false });
    expect(validateOptimisticRevision(2, 3)).toEqual({ ok: false, conflict: true });
  });
});
