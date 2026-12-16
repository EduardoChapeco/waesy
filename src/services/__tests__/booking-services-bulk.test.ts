import { describe, it, expect } from "vitest";
import {
  upsertBookingServiceSchema,
  bulkBookingServicesActionSchema,
  computeAdjustedServicePriceCents,
} from "../booking.functions";

describe("Workspace Agenda Services — Persistence & Bulk Actions", () => {
  it("valida upsertBookingServiceSchema com todos os campos persistentes e vínculos de recursos", () => {
    const valid = upsertBookingServiceSchema.safeParse({
      title: "Corte Visagista + Barba",
      description: "Atendimento completo com toalha quente",
      duration_minutes: 60,
      price_cents: 9500,
      category: "barbearia",
      gender_target: "masculino",
      modality: "in_store",
      status: "active",
      included_items: ["Lavagem capilar", "Finalização matte"],
      buffer_minutes_before: 5,
      buffer_minutes_after: 10,
      allows_overbooking: false,
      guidelines: "Chegar 5 min antes",
      cancellation_policy: "Cancelamento gratuito até 2h antes",
      resource_ids: ["123e4567-e89b-12d3-a456-426614174000"],
    });

    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.modality).toBe("in_store");
      expect(valid.data.included_items).toHaveLength(2);
      expect(valid.data.buffer_minutes_after).toBe(10);
      expect(valid.data.resource_ids).toHaveLength(1);
    }
  });

  it("rejeita upsertBookingServiceSchema com duração menor que 5 min ou título inválido", () => {
    const invalid = upsertBookingServiceSchema.safeParse({
      title: "A",
      duration_minutes: 2,
      price_cents: 1000,
    });
    expect(invalid.success).toBe(false);
  });

  it("valida bulkBookingServicesActionSchema para todas as ações em lote", () => {
    const id1 = "123e4567-e89b-12d3-a456-426614174001";
    const id2 = "123e4567-e89b-12d3-a456-426614174002";

    expect(
      bulkBookingServicesActionSchema.safeParse({
        service_ids: [id1, id2],
        action: "duplicate",
      }).success,
    ).toBe(true);

    expect(
      bulkBookingServicesActionSchema.safeParse({
        service_ids: [id1],
        action: "update_fields",
        patch: {
          modality: "at_home",
          price_adjustment_type: "percent",
          price_adjustment_value: 15,
        },
      }).success,
    ).toBe(true);

    expect(
      bulkBookingServicesActionSchema.safeParse({
        service_ids: [id1, id2],
        action: "assign_resources",
        resource_ids: ["123e4567-e89b-12d3-a456-426614174099"],
        resource_mode: "add",
      }).success,
    ).toBe(true);

    expect(
      bulkBookingServicesActionSchema.safeParse({
        service_ids: [],
        action: "delete",
      }).success,
    ).toBe(false);
  });

  it("calcula corretamente o ajuste de preço em lote sem gerar valores negativos", () => {
    expect(computeAdjustedServicePriceCents(10000, "percent", 10)).toBe(11000);
    expect(computeAdjustedServicePriceCents(10000, "percent", -25)).toBe(7500);
    expect(computeAdjustedServicePriceCents(5000, "fixed_cents", 1500)).toBe(6500);
    expect(computeAdjustedServicePriceCents(5000, "fixed_cents", -8000)).toBe(0);
    expect(computeAdjustedServicePriceCents(5000, "set_cents", 7990)).toBe(7990);
  });
});
