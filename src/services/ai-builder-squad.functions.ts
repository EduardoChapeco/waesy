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
});

export const orchestrateAiBuilderSquadFn = createServerFn({ method: "POST" })
  .validator(OrchestrateAiBuilderSquadInputSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Não autenticado.");
    }

    if (data.storeId) {
      assertStoreAccess(identity, STAFF_ROLES, data.storeId);
    }

    const { orchestrateAiBuilderSquadWithLlm } = await import("./ai-builder-squad");
    return orchestrateAiBuilderSquadWithLlm({
      userPrompt: data.userPrompt,
      storeId: data.storeId,
      storeName: data.storeName,
      segment: data.segment,
    });
  });
