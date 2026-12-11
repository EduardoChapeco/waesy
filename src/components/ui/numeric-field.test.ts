import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  NumericField,
  parseNumericDraft,
  resolveNumericOnBlur,
  sanitizeNumericDraft,
} from "./numeric-field";

describe("NumericField", () => {
  it("permite edição livre de dígitos intermediários sem clamping em tempo real", () => {
    // Usuário com min=5, max=90 apaga o campo e digita '2' para compor '25'
    expect(sanitizeNumericDraft("", false)).toBe("");
    expect(parseNumericDraft("", false)).toBeNull();

    expect(sanitizeNumericDraft("2", false)).toBe("2");
    expect(parseNumericDraft("2", false)).toBe(2);

    expect(sanitizeNumericDraft("25", false)).toBe("25");
    expect(parseNumericDraft("25", false)).toBe(25);
  });

  it("aplica clamping e fallback apenas na resolução de blur", () => {
    expect(
      resolveNumericOnBlur("", { min: 5, max: 90, fallbackValue: 10 })
    ).toBe(10);
    expect(
      resolveNumericOnBlur("2", { min: 5, max: 90, fallbackValue: 10 })
    ).toBe(5);
    expect(
      resolveNumericOnBlur("95", { min: 5, max: 90, fallbackValue: 10 })
    ).toBe(90);
    expect(
      resolveNumericOnBlur("25", { min: 5, max: 90, fallbackValue: 10 })
    ).toBe(25);
  });

  it("suporta decimais com vírgula ou ponto mantendo precisão", () => {
    expect(sanitizeNumericDraft("12,5", true)).toBe("12,5");
    expect(sanitizeNumericDraft("12,5.3", true)).toBe("12,53");
    expect(parseNumericDraft("12,5", true)).toBe(12.5);
    expect(
      resolveNumericOnBlur("12,556", {
        min: 0,
        max: 50,
        allowDecimal: true,
        precision: 2,
      })
    ).toBe(12.56);
    expect(
      resolveNumericOnBlur("75,5", {
        min: 0,
        max: 50,
        allowDecimal: true,
        precision: 2,
      })
    ).toBe(50);
  });

  it("renderiza contrato acessível (spinbutton, aria-valuemin/max/now e min-h-11)", () => {
    const html = renderToStaticMarkup(
      createElement(NumericField, {
        value: 30,
        min: 5,
        max: 90,
        suffix: "%",
        onChange: vi.fn(),
        "aria-label": "Percentual de Sinal Antecipado",
      })
    );

    expect(html).toContain('role="spinbutton"');
    expect(html).toContain('aria-valuemin="5"');
    expect(html).toContain('aria-valuemax="90"');
    expect(html).toContain('aria-valuenow="30"');
    expect(html).toContain("min-h-11");
    expect(html).toContain(">%</span>");
  });
});
