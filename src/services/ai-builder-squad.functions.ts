/**
 * ai-builder-squad.functions.ts — Wrapper RPC Server-Side para o Omni-Builder AI Squad
 *
 * Isola o acesso a sessão, controle multi-tenant (assertStoreAccess) e orquestração LLM
 * atrás de createServerFn, mantendo o grafo de cliente livre de módulos *.server.ts.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertStoreAccess, getServerIdentity, STAFF_ROLES } from "@/lib/server-access";

const OrchestrateAiBuilderSquadInputSchema = z.object({
  userPrompt: z.string().min(3).max(2000),
  storeId: z.string().min(1).optional(),
  storeName: z.string().max(160).optional(),
  segment: z.string().max(120).optional(),
  mode: z.enum(["full_page", "single_section"]).optional().default("full_page"),
  requireRealLlm: z.boolean().optional().default(true),
});

export const orchestrateAiBuilderSquadFn = createServerFn({ method: "POST" })
  .validator(OrchestrateAiBuilderSquadInputSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Não autenticado.");
    }

    const effectiveStoreId = data.storeId || identity.store_id || undefined;
    if (effectiveStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, effectiveStoreId);
      if (data.mode === "full_page") {
        const { getServerClient } = await import("@/lib/supabase");
        const { resolveC360Entitlements } = await import("@/lib/atendimento/c360-entitlements");
        const { data: storeGov } = await getServerClient()
          .from("stores")
          .select("id, is_platform_root, plan_tier, subscription_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, quota_overrides, settings")
          .eq("id", effectiveStoreId)
          .maybeSingle();
        if (!resolveC360Entitlements(storeGov as any).modules.omnipage) {
          throw new Error("A geração de páginas completas (OmniPage) não está incluída no plano atual.");
        }
      }
    }

    const { orchestrateAiBuilderSquadWithLlm } = await import("./ai-builder-squad");
    const result = await orchestrateAiBuilderSquadWithLlm({
      userPrompt: data.userPrompt,
      storeId: effectiveStoreId,
      storeName: data.storeName,
      segment: data.segment,
    });

    if (!result.success) {
      throw new Error(result.error || "Falha na validação ou geração pelo AI Squad.");
    }

    if (data.requireRealLlm && result.source !== "llm") {
      throw new Error(
        "Nenhum provedor de IA ativo respondeu para gerar a seção. Verifique suas chaves em Configurações > IA ou Pools de APIs.",
      );
    }

    return {
      ...result,
      primaryBlock: result.blocks?.[0],
    };
  });
