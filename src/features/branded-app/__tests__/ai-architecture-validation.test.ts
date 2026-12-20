import { describe, expect, it } from "vitest";
import {
  ArchitecturePatchSchema,
  GenerationEventSchema,
  validateAiPatchSafety,
} from "../model/ai-copilot.schema";

describe("Onda 14 — Copiloto IA e Validação de Patches", () => {
  it("rejeita chaves proibidas e conflito de revisão em patches gerados por IA", () => {
    const safePatch = ArchitecturePatchSchema.parse({
      baseRevision: 5,
      summary: "Adiciona seção de agenda",
      operations: [{ op: "add_section", payload: { sectionType: "schedule_capacity_list" } }],
    });
    expect(validateAiPatchSafety(safePatch, 5)).toEqual({ safe: true });
    expect(validateAiPatchSafety(safePatch, 6)).toEqual({ safe: false, reason: "revision_conflict" });

    const unsafePatch = ArchitecturePatchSchema.parse({
      baseRevision: 5,
      summary: "Patch suspeito",
      operations: [{ op: "update_theme", payload: { dangerouslySetInnerHTML: "<script>" } }],
    });
    expect(validateAiPatchSafety(unsafePatch, 5)).toEqual({ safe: false, reason: "forbidden_key" });
  });

  it("valida eventos reais de progresso de geração", () => {
    expect(
      GenerationEventSchema.safeParse({
        jobId: "job_1",
        stepId: "home",
        label: "Estruturando tela inicial",
        status: "completed",
        sequence: 1,
        timestamp: "2026-12-19T12:00:00Z",
      }).success,
    ).toBe(true);
  });
});
