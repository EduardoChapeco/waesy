/**
 * entity-form-binding.schema.ts — Contratos Zod para vínculo polimórfico de lead_forms (Onda 3).
 * Suporta produtos, serviços, experiências de turismo, eventos, classificados e itens CMS.
 */

import { z } from "zod";
import { EntityKindForAppSchema, FormPlacementForAppSchema } from "./app-data-bindings.schema";

export const EntityFormBindingSchema = z
  .object({
    id: z.string().uuid().optional(),
    store_id: z.string().uuid(),
    entity_kind: EntityKindForAppSchema,
    entity_id: z.string().uuid(),
    form_id: z.string().uuid(),
    placement: FormPlacementForAppSchema,
    button_label: z.string().trim().max(48).nullable().optional(),
    is_required_before_action: z.boolean().default(false),
    is_active: z.boolean().default(true),
    sort_order: z.number().int().min(0).max(100).default(0),
  })
  .refine(
    (b) => !(b.placement === "post_checkout" && b.is_required_before_action),
    {
      message: "Um formulário pós-checkout não pode ser obrigatório antes da mesma ação.",
      path: ["is_required_before_action"],
    },
  );
export type EntityFormBinding = z.infer<typeof EntityFormBindingSchema>;

export const EntityFormGateCheckSchema = z.object({
  requiredBindingIds: z.array(z.string().uuid()),
  satisfiedBindingIds: z.array(z.string().uuid()),
});

/**
 * Verificação pura usada pelo servidor antes de concluir checkout/reserva/solicitação.
 * Nunca confia em boolean vindo do cliente.
 */
export function evaluateEntityFormGate(
  requiredBindingIds: string[],
  satisfiedBindingIds: string[],
): { allowed: boolean; missingBindingIds: string[] } {
  const satisfied = new Set(satisfiedBindingIds);
  const missingBindingIds = requiredBindingIds.filter((id) => !satisfied.has(id));
  return {
    allowed: missingBindingIds.length === 0,
    missingBindingIds,
  };
}
