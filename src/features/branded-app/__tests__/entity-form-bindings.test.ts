import { describe, expect, it } from "vitest";
import {
  EntityFormBindingSchema,
  evaluateEntityFormGate,
} from "../model/entity-form-binding.schema";

describe("Onda 3 — Vínculos Polimórficos de Formulários (entity_form_bindings)", () => {
  const base = {
    store_id: "11111111-1111-4111-8111-111111111111",
    entity_id: "22222222-2222-4222-8222-222222222222",
    form_id: "33333333-3333-4333-8333-333333333333",
  };

  it("aceita todos os 6 entity_kinds e todos os 6 placements válidos", () => {
    const kinds = [
      "product",
      "booking_service",
      "tourism_experience",
      "event",
      "classified",
      "cms_item",
    ] as const;
    const placements = [
      "inline",
      "drawer",
      "sticky_cta",
      "post_checkout",
      "scroll_trigger",
      "exit_intent",
    ] as const;

    for (const entity_kind of kinds) {
      for (const placement of placements) {
        const res = EntityFormBindingSchema.safeParse({
          ...base,
          entity_kind,
          placement,
          is_required_before_action: false,
        });
        expect(res.success, `${entity_kind}/${placement}`).toBe(true);
      }
    }
  });

  it("bloqueia paradoxo: post_checkout com is_required_before_action = true", () => {
    const res = EntityFormBindingSchema.safeParse({
      ...base,
      entity_kind: "product",
      placement: "post_checkout",
      is_required_before_action: true,
    });
    expect(res.success).toBe(false);
  });

  it("avalia corretamente o gate obrigatório pré-ação no servidor", () => {
    const blocked = evaluateEntityFormGate(
      ["44444444-4444-4444-8444-444444444441", "44444444-4444-4444-8444-444444444442"],
      ["44444444-4444-4444-8444-444444444441"],
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.missingBindingIds).toEqual(["44444444-4444-4444-8444-444444444442"]);

    const ok = evaluateEntityFormGate(
      ["44444444-4444-4444-8444-444444444441"],
      ["44444444-4444-4444-8444-444444444441"],
    );
    expect(ok.allowed).toBe(true);
    expect(ok.missingBindingIds).toEqual([]);
  });
});
