/**
 * ai-copilot.schema.ts — Contratos puros da Onda 14 (Copiloto IA, Onboarding & Chat Transacional).
 * Saída de IA é sempre dado NÃO confiável: validada contra Zod, tenant, registry e revisão antes de aplicar.
 */

import { z } from "zod";
import { APP_VERTICAL_LIST, AppActionSchema } from "./app-document.schema";

export const ArchitectureRequestSchema = z.object({
  storeId: z.string().uuid(),
  brief: z.string().trim().min(3).max(2000),
  vertical: z.enum(APP_VERTICAL_LIST).default("general"),
  enabledCapabilities: z.array(z.string().max(48)).max(32).default([]),
});
export type ArchitectureRequest = z.infer<typeof ArchitectureRequestSchema>;

export const ArchitecturePatchOpSchema = z.object({
  op: z.enum(["add_section", "update_theme", "set_chrome", "set_navigation"]),
  targetId: z.string().min(1).max(120).optional(),
  payload: z.record(z.unknown()),
});

export const ArchitecturePatchSchema = z.object({
  baseRevision: z.number().int().nonnegative(),
  summary: z.string().min(1).max(400),
  operations: z.array(ArchitecturePatchOpSchema).min(1).max(20),
});
export type ArchitecturePatch = z.infer<typeof ArchitecturePatchSchema>;

export const GenerationEventSchema = z.object({
  jobId: z.string().min(1).max(120),
  stepId: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  status: z.enum(["pending", "running", "completed", "failed", "cancelled"]),
  sequence: z.number().int().nonnegative(),
  timestamp: z.string().datetime(),
  errorCode: z.string().max(64).nullable().optional(),
});
export type GenerationEvent = z.infer<typeof GenerationEventSchema>;

export const ChatResultCardSchema = z.object({
  entityRef: z.string().min(1).max(160),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(180).optional(),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  validUntil: z.string().datetime().nullable().optional(),
  action: AppActionSchema,
});
export type ChatResultCard = z.infer<typeof ChatResultCardSchema>;

const FORBIDDEN_AI_PAYLOAD_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "serviceRoleKey",
  "rawSql",
  "dangerouslySetInnerHTML",
]);

export function validateAiPatchSafety(
  patch: ArchitecturePatch,
  currentRevision: number,
): { safe: boolean; reason?: "revision_conflict" | "forbidden_key" } {
  if (patch.baseRevision !== currentRevision) {
    return { safe: false, reason: "revision_conflict" };
  }
  for (const op of patch.operations) {
    for (const key of Object.keys(op.payload)) {
      if (FORBIDDEN_AI_PAYLOAD_KEYS.has(key)) {
        return { safe: false, reason: "forbidden_key" };
      }
    }
  }
  return { safe: true };
}
