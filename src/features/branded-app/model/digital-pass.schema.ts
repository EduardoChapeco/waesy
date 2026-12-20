/**
 * digital-pass.schema.ts — Contratos puros da Onda 11 (Portais Privados, Passes QR/PIN, Finanças e Privacidade).
 * QR opaco sem PII; consumo atômico e expiração verificados no servidor.
 */

import { z } from "zod";

export const DigitalPassDTOSchema = z.object({
  passId: z.string().min(1).max(120),
  passKind: z.enum(["event_ticket", "travel_voucher", "gym_checkin", "service_appointment"]),
  publicCode: z.string().min(4).max(32),
  qrOpaqueToken: z.string().min(16).max(256),
  pin6Digits: z.string().regex(/^\d{6}$/).nullable().optional(),
  status: z.enum(["active", "used", "expired", "revoked"]),
  validUntil: z.string().datetime().nullable(),
  holderDisplayName: z.string().max(120).optional(),
});
export type DigitalPassDTO = z.infer<typeof DigitalPassDTOSchema>;

export const CheckInInputSchema = z.object({
  passId: z.string().min(1).max(120),
  tokenOrPin: z.string().min(6).max(256),
  idempotencyKey: z.string().min(8).max(128),
});
export type CheckInInput = z.infer<typeof CheckInInputSchema>;

export const AppPortalFinancialSummaryDTOSchema = z.object({
  period: z.enum(["today", "7d", "30d", "month", "year"]),
  currency: z.string().length(3).default("BRL"),
  availableCents: z.number().int().nullable(),
  pendingCents: z.number().int().nullable(),
  grossRevenueCents: z.number().int().nullable(),
  deltaPercent: z.number().nullable(),
  asOf: z.string().datetime(),
});
export type AppPortalFinancialSummaryDTO = z.infer<typeof AppPortalFinancialSummaryDTOSchema>;

export function evaluatePassRedemption(
  pass: Pick<DigitalPassDTO, "status" | "validUntil">,
  nowMs: number = Date.now(),
): { allowed: boolean; reason: "ok" | "used" | "expired" | "revoked" } {
  if (pass.status === "used") return { allowed: false, reason: "used" };
  if (pass.status === "revoked") return { allowed: false, reason: "revoked" };
  if (pass.status === "expired") return { allowed: false, reason: "expired" };
  if (pass.validUntil && Date.parse(pass.validUntil) < nowMs) {
    return { allowed: false, reason: "expired" };
  }
  return { allowed: true, reason: "ok" };
}

export function maskSensitiveValue(formatted: string, privacyEnabled: boolean): string {
  return privacyEnabled ? "••••••" : formatted;
}
