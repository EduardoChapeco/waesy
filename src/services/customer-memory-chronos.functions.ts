/**
 * customer-memory-chronos.functions.ts — Chronos Long-Term Semantic Customer Memory BFF.
 *
 * Security Invariant (per AGENTS.md & `18fef1c8`):
 * - Strict tenant isolation via `assertStoreAccess`.
 * - Enforces internal-margin denylist whenever `publicSafeOnly` is requested
 *   (never leaks commission, over, markup, net cost, or internal tokens).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";

const INTERNAL_LEAK_PATTERNS =
  /\b(margem|over|comiss[aã]o|markup|custo\s+net|net_cents|api[_\s]?key|secret|token\s+privado)\b/i;

export function isFactSafeForPublicAi(text: string): boolean {
  return !INTERNAL_LEAK_PATTERNS.test(text);
}

export const saveCustomerChronosMemory = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      customerId: z.string().uuid(),
      memoryType: z.enum([
        "preference",
        "restriction",
        "budget_sensitivity",
        "past_incident",
        "route_preference",
        "loyalty_note",
      ]),
      factText: z.string().min(3).max(1000),
      confidence: z.number().min(0).max(1).optional(),
      sourceRef: z.string().max(255).optional().nullable(),
      isPublicSafe: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para gravar memória Chronos.");
    }

    const safeFlag = Boolean(data.isPublicSafe) && isFactSafeForPublicAi(data.factText);

    const supabase = getServerClient();
    const { data: customerOwner, error: ownerErr } = await supabase
      .from("customers_crm")
      .select("id")
      .eq("id", data.customerId)
      .eq("store_id", targetStoreId)
      .maybeSingle();
    if (ownerErr || !customerOwner) {
      throw new Error("Cliente não encontrado para esta loja.");
    }

    const { data: saved, error } = await supabase
      .from("customer_semantic_memories")
      .insert({
        store_id: targetStoreId,
        customer_id: data.customerId,
        memory_type: data.memoryType,
        fact_text: data.factText.trim(),
        confidence: data.confidence ?? 0.85,
        source_ref: data.sourceRef?.trim() ?? null,
        is_public_safe: safeFlag,
        created_by: identity.id,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Falha ao gravar memória Chronos: ${error.message}`);
    }
    return saved;
  });

export const listCustomerChronosMemories = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      customerId: z.string().uuid(),
      publicSafeOnly: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para consultar memórias Chronos.");
    }

    const supabase = getServerClient();
    let query = supabase
      .from("customer_semantic_memories")
      .select("id, memory_type, fact_text, confidence, source_ref, is_public_safe, updated_at")
      .eq("store_id", targetStoreId)
      .eq("customer_id", data.customerId)
      .order("updated_at", { ascending: false })
      .limit(data.limit ?? 30);

    if (data.publicSafeOnly) {
      query = query.eq("is_public_safe", true);
    }

    const { data: rows, error } = await query;
    if (error) {
      throw new Error(`Falha ao consultar memórias Chronos: ${error.message}`);
    }

    const list = rows ?? [];
    return data.publicSafeOnly
      ? list.filter((row) => isFactSafeForPublicAi(String(row.fact_text || "")))
      : list;
  });
