import { describe, expect, it } from "vitest";
import {
  calculateLeadScore,
  evaluateVisibilityRule,
  interpolateVariables,
  isFieldVisible,
  resolveNextStepFromFields,
} from "../logic-engine";

describe("Waesy Forms 2.0 logic-engine", () => {
  it("avalia operadores de visibilidade corretamente", () => {
    expect(
      evaluateVisibilityRule({ field_key: "tipo", operator: "eq", value: "viagem" }, { tipo: "Viagem" }),
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ field_key: "tipo", operator: "neq", value: "imovel" }, { tipo: "viagem" }),
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ field_key: "destino", operator: "contains", value: "cancun" }, { destino: "Viagem Cancun 2026" }),
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ field_key: "orcamento", operator: "gt", value: 5000 }, { orcamento: "R$ 6.500,00" }),
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ field_key: "obs", operator: "is_empty" }, { obs: "" }),
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ field_key: "obs", operator: "not_empty" }, { obs: "hotel" }),
    ).toBe(true);
  });

  it("oculta campo quando visibility_rules não é atendida", () => {
    const field = {
      field_key: "veiculo_troca",
      visibility_rules: [{ field_key: "interesse", operator: "eq" as const, value: "troca" }],
    };
    expect(isFieldVisible(field, { interesse: "compra" })).toBe(false);
    expect(isFieldVisible(field, { interesse: "troca" })).toBe(true);
  });

  it("calcula lead_score somando pontuação das opções selecionadas", () => {
    const fields = [
      {
        field_key: "urgencia",
        options: [
          { label: "Hoje", value: "hoje", score: 40 },
          { label: "Só pesquisando", value: "pesquisa", score: 5 },
        ],
      },
      {
        field_key: "orcamento",
        options: [{ label: "Acima de 10k", value: "10k_plus", score: 35 }],
      },
    ];
    expect(calculateLeadScore(fields, { urgencia: "hoje", orcamento: "10k_plus" })).toBe(75);
  });

  it("respeita skip_to_step e submit_on_select na navegação", () => {
    const fields = [
      {
        field_key: "tipo",
        step_index: 1,
        options: [
          { label: "Urgente", value: "urgente", submit_on_select: true },
          { label: "Personalizado", value: "custom", skip_to_step: 3 },
        ],
      },
      { field_key: "detalhe", step_index: 2 },
      { field_key: "final", step_index: 3 },
    ];
    expect(resolveNextStepFromFields(1, [1, 2, 3], fields, { tipo: "urgente" })).toEqual({
      nextStep: null,
      shouldSubmit: true,
    });
    expect(resolveNextStepFromFields(1, [1, 2, 3], fields, { tipo: "custom" })).toEqual({
      nextStep: 3,
      shouldSubmit: false,
    });
    expect(resolveNextStepFromFields(2, [1, 2, 3], fields, {})).toEqual({
      nextStep: 3,
      shouldSubmit: false,
    });
  });

  it("interpola variáveis simples e duplas sem apagar chaves ausentes", () => {
    expect(
      interpolateVariables("Olá {nome}, cotação para {{destino}} ({extra})", {
        nome: "Ana",
        destino: "Gramado",
      }),
    ).toBe("Olá Ana, cotação para Gramado ({extra})");
  });
});
