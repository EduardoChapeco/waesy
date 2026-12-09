/**
 * company-ai-context.functions.ts — Endpoints BFF autorizados para leitura
 * do Resumo de Contexto Empresarial e Portfólio Unificado para IAs.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  buildCompanyAiContext,
  summarizeCompanyAiContext,
} from "@/services/company-ai-context.server";
import type {
  CompanyAiContextSummaryDTO,
  UnifiedCatalogOffering,
} from "@/lib/ai/niche-strategic-scopes";

const STRATEGY_STAFF_ROLES = [
  "owner",
  "admin",
  "proprietario",
  "manager",
  "gerente",
  "marketing",
  "content",
];

function resolveAuthorizedStoreId(
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
  requestedStoreId?: string,
): string {
  if (!identity?.id) {
    throw new Error("Autenticação obrigatória.");
  }
  assertStoreAccess(identity, STRATEGY_STAFF_ROLES, requestedStoreId || identity.store_id || undefined);
  const targetStoreId =
    requestedStoreId && identity.role === "platform_admin"
      ? requestedStoreId
      : requestedStoreId || identity.store_id || identity.memberships?.[0]?.store_id;
  if (!targetStoreId) {
    throw new Error("Workspace não identificado para carregar o contexto da empresa.");
  }
  return targetStoreId;
}

export const getCompanyAiContextSummary = createServerFn({ method: "GET" })
  .validator((input?: { storeId?: string }) =>
    z.object({ storeId: z.string().uuid().optional() }).parse(input || {}),
  )
  .handler(async ({ data }): Promise<CompanyAiContextSummaryDTO> => {
    const identity = await getServerIdentity();
    const targetStoreId = resolveAuthorizedStoreId(identity, data?.storeId);
    const ctx = await buildCompanyAiContext({ storeId: targetStoreId });
    return summarizeCompanyAiContext(ctx);
  });

export const listStoreOfferingsUnified = createServerFn({ method: "GET" })
  .validator((input?: { storeId?: string }) =>
    z.object({ storeId: z.string().uuid().optional() }).parse(input || {}),
  )
  .handler(async ({ data }): Promise<UnifiedCatalogOffering[]> => {
    const identity = await getServerIdentity();
    const targetStoreId = resolveAuthorizedStoreId(identity, data?.storeId);
    const ctx = await buildCompanyAiContext({
      storeId: targetStoreId,
      includeIbge: false,
      includeRegionalCompetitors: false,
      includeStrategicMemory: false,
      includeCatalog: true,
    });
    return ctx.offerings;
  });
