/**
 * programs.schema.ts — Contratos puros da Onda 8 (Academia, Estúdios, Cursos e Agenda):
 *  - schedule_capacity_list (horário, duração, modalidade, vagas reais)
 *  - calendar_dots_view (calendário mensal/semanal com indicadores reais)
 *  - membership_pricing_cards (planos com preço explícito ou "consultar")
 *  - programs_challenges_grid (programas/desafios/treinos)
 *  - on_demand_video_library (aulas gravadas com entitlement e progresso real)
 * ZERO vagas, preços, gratuidades ou inscrições inventadas.
 */

import { z } from "zod";

export const ScheduleSlotDTOSchema = z.object({
  slotId: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  instructorName: z.string().max(100).nullable(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  durationMinutes: z.number().int().positive(),
  deliveryMode: z.enum(["in_person", "online", "hybrid"]),
  locationLabel: z.string().max(140).nullable(),
  capacity: z.number().int().positive().nullable(),
  bookedCount: z.number().int().nonnegative().nullable(),
  viewerStatus: z.enum(["available", "booked", "waitlist", "full", "closed"]),
});
export type ScheduleSlotDTO = z.infer<typeof ScheduleSlotDTOSchema>;

export function evaluateSlotBookingEligibility(
  slot: Pick<ScheduleSlotDTO, "capacity" | "bookedCount" | "viewerStatus">,
): { canBook: boolean; reason: "ok" | "already_booked" | "full" | "closed" } {
  if (slot.viewerStatus === "booked") return { canBook: false, reason: "already_booked" };
  if (slot.viewerStatus === "closed") return { canBook: false, reason: "closed" };
  if (slot.viewerStatus === "full") return { canBook: false, reason: "full" };
  if (
    slot.capacity !== null &&
    slot.bookedCount !== null &&
    slot.bookedCount >= slot.capacity
  ) {
    return { canBook: false, reason: "full" };
  }
  return { canBook: true, reason: "ok" };
}

export const MembershipPlanDTOSchema = z.object({
  planId: z.string().min(1).max(120),
  name: z.string().min(1).max(100),
  billingCycle: z.enum(["monthly", "quarterly", "yearly", "one_time", "custom"]),
  /** Preço nulo = "Sob consulta" (nunca convertido em R$ 0,00 ou "Gratuito") */
  priceCents: z.number().int().nonnegative().nullable(),
  isExplicitlyFree: z.boolean().default(false),
  currency: z.string().length(3).default("BRL"),
  benefits: z.array(z.string().max(160)).max(20).default([]),
  validityMonths: z.number().int().positive().nullable().optional(),
  highlightBadge: z.string().max(32).nullable().optional(),
});
export type MembershipPlanDTO = z.infer<typeof MembershipPlanDTOSchema>;

export const ProgramCardDTOSchema = z.object({
  programId: z.string().min(1).max(120),
  collectionId: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(140),
  subtitle: z.string().max(240).nullable().optional(),
  coverImageUrl: z.string().url().nullable().optional(),
  visibility: z.enum(["public", "members_only", "private"]),
  durationLabel: z.string().max(48).nullable().optional(),
  /** Contagem real autorizada; null = omitida na UI */
  enrolledCount: z.number().int().nonnegative().nullable().optional(),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  isExplicitlyFree: z.boolean().default(false),
});
export type ProgramCardDTO = z.infer<typeof ProgramCardDTOSchema>;

export const OnDemandLessonDTOSchema = z.object({
  lessonId: z.string().min(1).max(120),
  title: z.string().min(1).max(140),
  durationSeconds: z.number().int().positive().nullable(),
  posterUrl: z.string().url().nullable().optional(),
  requiresEntitlement: z.boolean().default(true),
  isEntitled: z.boolean().default(false),
  completed: z.boolean().default(false),
  positionSeconds: z.number().int().nonnegative().default(0),
});
export type OnDemandLessonDTO = z.infer<typeof OnDemandLessonDTOSchema>;

/**
 * Calcula progresso real apenas sobre etapas elegíveis.
 * Retorna `percent: null` quando `totalEligible === 0` (não inventa 0% ou 100%).
 */
export function computeProgramProgress(
  completedCount: number,
  totalEligible: number,
): { completedCount: number; totalEligible: number; percent: number | null } {
  if (!Number.isFinite(totalEligible) || totalEligible <= 0) {
    return { completedCount: 0, totalEligible: 0, percent: null };
  }
  const safeCompleted = Math.max(0, Math.min(Math.floor(completedCount), Math.floor(totalEligible)));
  return {
    completedCount: safeCompleted,
    totalEligible: Math.floor(totalEligible),
    percent: Math.round((safeCompleted / totalEligible) * 100),
  };
}
