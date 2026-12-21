import { describe, expect, it } from "vitest";
import {
  EDITORIAL_FORMAT_SPECS,
  PRINT_SUBSTRATES,
  formatDimensionsLabel,
  getEditorialFormatSpec,
  getFormatsForCategory,
  resolveDefaultFormatForChannels,
} from "./editorial-domain";

describe("editorial-domain — matriz de formatos e substratos de impressão", () => {
  it("expõe formatos digitais e impressos com dimensões positivas reais", () => {
    expect(EDITORIAL_FORMAT_SPECS.length).toBeGreaterThanOrEqual(12);
    for (const spec of EDITORIAL_FORMAT_SPECS) {
      expect(spec.widthPx).toBeGreaterThan(0);
      expect(spec.heightPx).toBeGreaterThan(0);
    }
  });

  it("resolve formato padrão coerente para cada canal", () => {
    expect(resolveDefaultFormatForChannels(["instagram_reels"])).toBe("ig_reels_9_16");
    expect(resolveDefaultFormatForChannels(["instagram_stories"])).toBe("ig_story_9_16");
    expect(resolveDefaultFormatForChannels(["instagram_feed"], "product_drop")).toBe("ig_feed_4_5");
    expect(resolveDefaultFormatForChannels(["whatsapp_status"])).toBe("wa_status_9_16");
    expect(resolveDefaultFormatForChannels(["whatsapp_campaign"])).toBe("wa_card_16_9");
    expect(resolveDefaultFormatForChannels(["app_vitrine"])).toBe("app_card_16_9");
    expect(resolveDefaultFormatForChannels(["google_business"])).toBe("google_post_4_3");
    expect(resolveDefaultFormatForChannels(["email_marketing"])).toBe("email_600");
  });

  it("inclui formatos de impressão e adesivo com medidas físicas em mm e substratos completos", () => {
    const printFormats = getFormatsForCategory("print");
    expect(printFormats.length).toBeGreaterThanOrEqual(4);

    const a4 = getEditorialFormatSpec("print_a4");
    expect(formatDimensionsLabel(a4)).toContain("210×297 mm");

    const roundSticker = getEditorialFormatSpec("sticker_round");
    expect(roundSticker.defaultCutShape).toBe("circle");
    expect(roundSticker.widthMm).toBe(50);

    const ids = PRINT_SUBSTRATES.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "couche_matte",
        "couche_gloss",
        "offset_natural",
        "kraft",
        "vinyl_white",
        "vinyl_clear",
      ]),
    );
  });
});
