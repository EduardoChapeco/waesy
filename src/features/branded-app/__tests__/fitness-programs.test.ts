import { describe, expect, it } from "vitest";
import {
  MembershipPlanDTOSchema,
  OnDemandLessonDTOSchema,
  computeProgramProgress,
  evaluateSlotBookingEligibility,
} from "../model/programs.schema";

describe("Onda 8 — Fitness, Agenda, Planos, Programas e On-Demand", () => {
  it("bloqueia reserva quando slot está lotado, já reservado ou fechado", () => {
    expect(
      evaluateSlotBookingEligibility({ capacity: 25, bookedCount: 25, viewerStatus: "available" }),
    ).toEqual({ canBook: false, reason: "full" });
    expect(
      evaluateSlotBookingEligibility({ capacity: 25, bookedCount: 10, viewerStatus: "booked" }),
    ).toEqual({ canBook: false, reason: "already_booked" });
    expect(
      evaluateSlotBookingEligibility({ capacity: null, bookedCount: null, viewerStatus: "available" }),
    ).toEqual({ canBook: true, reason: "ok" });
  });

  it("distingue preço ausente (sob consulta) de isExplicitlyFree e calcula progresso honesto", () => {
    const plan = MembershipPlanDTOSchema.parse({
      planId: "plan_1",
      name: "Plano Mensal",
      billingCycle: "monthly",
      priceCents: null,
      isExplicitlyFree: false,
    });
    expect(plan.priceCents).toBeNull();
    expect(plan.isExplicitlyFree).toBe(false);

    expect(computeProgramProgress(0, 0).percent).toBeNull();
    expect(computeProgramProgress(3, 10)).toEqual({
      completedCount: 3,
      totalEligible: 10,
      percent: 30,
    });
    expect(computeProgramProgress(99, 10).percent).toBe(100);
  });

  it("protege aula on-demand com requiresEntitlement", () => {
    const lesson = OnDemandLessonDTOSchema.parse({
      lessonId: "les_1",
      title: "Mobilidade articular",
      durationSeconds: 900,
      requiresEntitlement: true,
      isEntitled: false,
    });
    expect(lesson.requiresEntitlement).toBe(true);
    expect(lesson.isEntitled).toBe(false);
  });
});
