/**
 * logic-engine.ts — Motor puro de avaliação condicional, pontuação (lead score),
 * interpolação de variáveis e navegação de etapas do Waesy Forms 2.0.
 */

import type { FormSectionConfig, VisibilityRule } from "./schemas";

export interface LogicFieldOptionLike {
  label: string;
  value: string;
  score?: number | null;
  skip_to_step?: number | null;
  submit_on_select?: boolean;
}

export interface LogicFieldLike {
  field_key: string;
  step_index?: number | null;
  skip_to_step?: number | null;
  visibility_rules?: VisibilityRule[] | null;
  options?: LogicFieldOptionLike[] | null;
}

function normalizeStr(val: unknown): string {
  return String(val ?? "").trim().toLowerCase();
}

function parseNumericValue(raw: unknown): number {
  if (typeof raw === "number") return raw;
  const cleaned = String(raw ?? "").replace(/[^\d.,-]/g, "").trim();
  if (!cleaned) return Number.NaN;
  // Formato pt-BR com vírgula decimal: remove pontos de milhar e troca vírgula por ponto
  if (cleaned.includes(",") && cleaned.includes(".")) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }
  if (cleaned.includes(",")) {
    return Number(cleaned.replace(",", "."));
  }
  return Number(cleaned);
}

export function evaluateVisibilityRule(
  rule: VisibilityRule,
  answers: Record<string, unknown>,
): boolean {
  const actual = answers[rule.field_key];
  const expected = rule.value;

  switch (rule.operator) {
    case "is_empty":
      return (
        actual === undefined ||
        actual === null ||
        actual === "" ||
        (Array.isArray(actual) && actual.length === 0)
      );
    case "not_empty":
      return !(
        actual === undefined ||
        actual === null ||
        actual === "" ||
        (Array.isArray(actual) && actual.length === 0)
      );
    case "eq":
      return normalizeStr(actual) === normalizeStr(expected);
    case "neq":
      return normalizeStr(actual) !== normalizeStr(expected);
    case "contains":
      if (Array.isArray(actual)) {
        return actual.some((item) => normalizeStr(item) === normalizeStr(expected));
      }
      return normalizeStr(actual).includes(normalizeStr(expected));
    case "not_contains":
      if (Array.isArray(actual)) {
        return !actual.some((item) => normalizeStr(item) === normalizeStr(expected));
      }
      return !normalizeStr(actual).includes(normalizeStr(expected));
    case "gt": {
      const a = parseNumericValue(actual);
      const b = parseNumericValue(expected);
      return Number.isFinite(a) && Number.isFinite(b) && a > b;
    }
    case "lt": {
      const a = parseNumericValue(actual);
      const b = parseNumericValue(expected);
      return Number.isFinite(a) && Number.isFinite(b) && a < b;
    }
    default:
      return true;
  }
}

export function evaluateVisibilityRules(
  rules: VisibilityRule[] | null | undefined,
  answers: Record<string, unknown>,
): boolean {
  if (!rules || rules.length === 0) return true;
  return rules.every((rule) => evaluateVisibilityRule(rule, answers));
}

export function isFieldVisible(
  field: LogicFieldLike,
  answers: Record<string, unknown>,
): boolean {
  return evaluateVisibilityRules(field.visibility_rules, answers);
}

export function isSectionVisible(
  section: FormSectionConfig,
  answers: Record<string, unknown>,
): boolean {
  return evaluateVisibilityRules(section.visibility_rules, answers);
}

export function calculateLeadScore(
  fields: LogicFieldLike[],
  answers: Record<string, unknown>,
): number {
  let total = 0;
  for (const field of fields) {
    if (!field.options || field.options.length === 0) continue;
    const rawAnswer = answers[field.field_key];
    if (rawAnswer === undefined || rawAnswer === null || rawAnswer === "") continue;

    const selectedValues = Array.isArray(rawAnswer)
      ? rawAnswer.map((v) => String(v))
      : [String(rawAnswer)];

    for (const val of selectedValues) {
      const matched = field.options.find((opt) => opt.value === val || opt.label === val);
      if (matched && typeof matched.score === "number" && Number.isFinite(matched.score)) {
        total += matched.score;
      }
    }
  }
  return Math.round(total);
}

export function resolveNextStepFromFields(
  currentStep: number,
  allSteps: number[],
  fields: LogicFieldLike[],
  answers: Record<string, unknown>,
): { nextStep: number | null; shouldSubmit: boolean } {
  const stepFields = fields.filter(
    (f) => (f.step_index || 1) === currentStep && isFieldVisible(f, answers),
  );

  // Prioridade 1: regra da opção selecionada
  for (const field of stepFields) {
    const rawAnswer = answers[field.field_key];
    if (rawAnswer === undefined || rawAnswer === null || rawAnswer === "") continue;
    const opt = (field.options || []).find(
      (o) => o.value === String(rawAnswer) || o.label === String(rawAnswer),
    );
    if (opt?.submit_on_select) {
      return { nextStep: null, shouldSubmit: true };
    }
    if (opt?.skip_to_step && allSteps.includes(opt.skip_to_step)) {
      return { nextStep: opt.skip_to_step, shouldSubmit: false };
    }
  }

  // Prioridade 2: skip_to_step do campo preenchido
  for (const field of stepFields) {
    if (field.skip_to_step && allSteps.includes(field.skip_to_step)) {
      return { nextStep: field.skip_to_step, shouldSubmit: false };
    }
  }

  // Fluxo sequencial
  const sorted = [...allSteps].sort((a, b) => a - b);
  const next = sorted.find((s) => s > currentStep);
  if (next !== undefined) {
    return { nextStep: next, shouldSubmit: false };
  }
  return { nextStep: null, shouldSubmit: true };
}

export function interpolateVariables(
  template: string,
  variables: Record<string, unknown>,
): string {
  if (!template) return "";
  return template.replace(/\{\{?\s*([a-zA-Z0-9_]+)\s*\}?\}/g, (match, key) => {
    const val = variables[key];
    if (val === undefined || val === null || val === "") return match;
    return String(val);
  });
}
