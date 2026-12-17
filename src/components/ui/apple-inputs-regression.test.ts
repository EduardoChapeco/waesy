import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DateField,
  DateTimeField,
  TimeField,
  combineIsoDateTime,
  formatIsoDateToBr,
  parseBrOrIsoDateToIso,
  parseTimeToHHMM,
  splitIsoDateTime,
} from "./date-time-field";
import { PasswordField } from "./password-field";
import { CurrencyField } from "./currency-field";

describe("Apple HIG Input Primitives — Regressão E2E", () => {
  describe("DateField & TimeField & DateTimeField helpers", () => {
    it("converte ISO YYYY-MM-DD para DD/MM/AAAA e vice-versa", () => {
      expect(formatIsoDateToBr("2026-12-25")).toBe("25/12/2026");
      expect(formatIsoDateToBr("")).toBe("");
      expect(parseBrOrIsoDateToIso("25/12/2026")).toBe("2026-12-25");
      expect(parseBrOrIsoDateToIso("2026-12-25")).toBe("2026-12-25");
      expect(parseBrOrIsoDateToIso("25122026")).toBe("2026-12-25");
    });

    it("rejeita datas inexistentes no calendário", () => {
      expect(parseBrOrIsoDateToIso("31/02/2026")).toBeNull();
      expect(parseBrOrIsoDateToIso("29/02/2025")).toBeNull();
      expect(parseBrOrIsoDateToIso("29/02/2024")).toBe("2024-02-29");
      expect(parseBrOrIsoDateToIso("32/01/2026")).toBeNull();
    });

    it("normaliza horários livres e rejeita inválidos", () => {
      expect(parseTimeToHHMM("9:05")).toBe("09:05");
      expect(parseTimeToHHMM("1430")).toBe("14:30");
      expect(parseTimeToHHMM("23:59")).toBe("23:59");
      expect(parseTimeToHHMM("24:00")).toBeNull();
      expect(parseTimeToHHMM("12:60")).toBeNull();
    });

    it("separa e combina YYYY-MM-DDTHH:MM sem perda", () => {
      expect(splitIsoDateTime("2026-12-25T14:30")).toEqual({
        date: "2026-12-25",
        time: "14:30",
      });
      expect(combineIsoDateTime("2026-12-25", "14:30")).toBe("2026-12-25T14:30");
      expect(combineIsoDateTime("", "14:30")).toBe("");
    });

    it("renderiza DateField, TimeField e DateTimeField com gatilho tátil 44px e focus-visible", () => {
      const dateHtml = renderToStaticMarkup(
        createElement(DateField, { value: "2026-12-25", onChange: () => {} })
      );
      expect(dateHtml).toContain('value="25/12/2026"');
      expect(dateHtml).toContain('aria-label="Abrir calendário"');
      expect(dateHtml).toContain("h-11 w-11 min-h-11");
      expect(dateHtml).toContain("focus-visible:ring-2");

      const timeHtml = renderToStaticMarkup(
        createElement(TimeField, { value: "09:30", onChange: () => {} })
      );
      expect(timeHtml).toContain('value="09:30"');
      expect(timeHtml).toContain('aria-label="Selecionar horário"');

      const dtHtml = renderToStaticMarkup(
        createElement(DateTimeField, { value: "2026-12-25T18:00", onChange: () => {} })
      );
      expect(dtHtml).toContain('value="25/12/2026 18:00"');
      expect(dtHtml).toContain('aria-label="Selecionar data e horário"');
    });
  });

  describe("PasswordField", () => {
    it("renderiza botão acessível de visibilidade com alvo 44x44px", () => {
      const hiddenHtml = renderToStaticMarkup(
        createElement(PasswordField, { value: "secret123", onChange: () => {} })
      );
      expect(hiddenHtml).toContain('type="password"');
      expect(hiddenHtml).toContain('aria-label="Mostrar senha"');
      expect(hiddenHtml).toContain("h-11 w-11 min-h-11");
      expect(hiddenHtml).toContain("focus-visible:ring-2");

      const visibleHtml = renderToStaticMarkup(
        createElement(PasswordField, {
          value: "secret123",
          defaultVisible: true,
          onChange: () => {},
        })
      );
      expect(visibleHtml).toContain('type="text"');
      expect(visibleHtml).toContain('aria-label="Ocultar senha"');
    });
  });

  describe("CurrencyField", () => {
    it("suporta entryMode free para digitação decimal livre e progressive para máscara ATM", () => {
      const freeHtml = renderToStaticMarkup(
        createElement(CurrencyField, {
          entryMode: "free",
          value: 15050,
          onChange: () => {},
        })
      );
      expect(freeHtml).toContain('inputMode="decimal"');

      const progHtml = renderToStaticMarkup(
        createElement(CurrencyField, {
          entryMode: "progressive",
          value: 15050,
          onChange: () => {},
        })
      );
      expect(progHtml).toContain('inputMode="numeric"');
    });
  });
});
