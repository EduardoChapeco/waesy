import { describe, expect, it } from "vitest";
import {
  formatComandaNumber,
  normalizePosComandaSettings,
  pickNextRandomComandaNumber,
  resolveFiscalEmissionPlan,
} from "./comanda-numbering";

describe("comanda-numbering — motor puro de numeração, impressão e plano fiscal", () => {
  it("normaliza defaults seguros e corrige faixas invertidas", () => {
    const s = normalizePosComandaSettings({
      comanda_number_min: 50,
      comanda_number_max: 10,
      comanda_number_padding: 9,
      comanda_numbering_mode: "invalid_mode",
      print_default_copies: 10,
    });
    expect(s.comanda_number_min).toBe(50);
    expect(s.comanda_number_max).toBe(50);
    expect(s.comanda_number_padding).toBe(5);
    expect(s.comanda_numbering_mode).toBe("sequential");
    expect(s.print_default_copies).toBe(3);
  });

  it("formata números com prefixo e padding (#01..#999)", () => {
    expect(formatComandaNumber(1, { prefix: "#", padding: 2 })).toBe("#01");
    expect(formatComandaNumber(42, { prefix: "#", padding: 3 })).toBe("#042");
    expect(formatComandaNumber(999, { prefix: "C-", padding: 3 })).toBe("C-999");
    expect(formatComandaNumber("VIP", { prefix: "#", padding: 2 })).toBe("#VIP");
  });

  it("pickNextRandomComandaNumber evita colisão e retorna null se faixa esgotada", () => {
    const chosen = pickNextRandomComandaNumber({
      min: 1,
      max: 3,
      activeLabels: ["#01", "#03"],
      rng: () => 0, // tenta 1 primeiro (ocupado) e cai para o livre (2)
    });
    expect(chosen).toBe(2);

    const exhausted = pickNextRandomComandaNumber({
      min: 1,
      max: 2,
      activeLabels: ["#01", "#02"],
    });
    expect(exhausted).toBeNull();
  });

  it("resolveFiscalEmissionPlan respeita disabled, manual e auto_on_checkout", () => {
    expect(
      resolveFiscalEmissionPlan({
        settings: {
          fiscal_emission_mode: "manual",
          fiscal_default_doc_type: "nfse",
          fiscal_auto_emit_services_nfse: true,
          fiscal_auto_emit_products_nfce: true,
        },
        hasServices: true,
        hasProducts: true,
      }),
    ).toEqual([]);

    expect(
      resolveFiscalEmissionPlan({
        settings: {
          fiscal_emission_mode: "auto_on_checkout",
          fiscal_default_doc_type: "receipt_non_fiscal",
          fiscal_auto_emit_services_nfse: true,
          fiscal_auto_emit_products_nfce: true,
        },
        hasServices: true,
        hasProducts: true,
      }),
    ).toEqual(["NFSe", "NFCe"]);

    expect(
      resolveFiscalEmissionPlan({
        settings: {
          fiscal_emission_mode: "auto_on_checkout",
          fiscal_default_doc_type: "nfse",
          fiscal_auto_emit_services_nfse: false,
          fiscal_auto_emit_products_nfce: false,
        },
        hasServices: true,
        hasProducts: false,
      }),
    ).toEqual(["NFSe"]);
  });
});
