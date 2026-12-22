/**
 * travelmenu-live-quote.functions.ts — BFF autenticado (isolado por store_id)
 * para configurar o endpoint TravelMenu B2C e executar cotações server-side.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requireStaff } from "@/lib/server-access";
import {
  assertSafeInfoteraBaseUrl,
  InfoteraB2cAdapterConfigSchema,
} from "@/services/infotera-b2c-adapter.server";
import {
  quoteTravelMenuLive,
  resolveStoreTravelMenuConfig,
  type TravelMenuLiveQuoteResult,
} from "@/services/travelmenu-live-quote.server";

export const SaveTravelMenuConfigSchema = z.object({
  enabled: z.boolean(),
  providerCode: z.string().trim().min(2).max(60).default("infotravel_travelmenu"),
  baseUrl: z.string().url().optional(),
  agencyId: z.string().trim().min(1).max(80).optional(),
  allowedHosts: z.array(z.string().trim().min(3).max(120)).default([]),
});

export const SearchTravelMenuLiveQuoteSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  originText: z.string().trim().min(2).max(120),
  destinationText: z.string().trim().min(2).max(120),
  originRef: z
    .object({
      iata: z.string().trim().min(2).max(10),
      id: z.number().int().positive(),
      type: z.enum(["A", "C", "H"]).default("A"),
      name: z.string().trim().max(120),
    })
    .optional(),
  destinationRef: z
    .object({
      iata: z.string().trim().min(2).max(10),
      id: z.number().int().positive(),
      type: z.enum(["A", "C", "H"]).default("A"),
      name: z.string().trim().max(120),
    })
    .optional(),
  occupancy: z.string().trim().min(1).max(40).default("2"),
  packageType: z.enum(["dynamic", "allotment", "hotel_only"]).default("dynamic"),
  limit: z.number().int().min(1).max(50).default(21),
  cursor: z.number().int().min(0).default(0),
  bypassCache: z.boolean().optional(),
});

export const getTravelMenuB2cConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await requireStaff();
  const db = getServerClient();
  const cfg = await resolveStoreTravelMenuConfig(db, identity.store_id);
  return {
    enabled: cfg.enabled,
    providerCode: cfg.providerCode,
    baseUrl: cfg.baseUrl || null,
    agencyId: cfg.agencyId || null,
    allowedHosts: cfg.allowedHosts,
  };
});

export const saveTravelMenuB2cConfigFn = createServerFn({ method: "POST" })
  .validator(SaveTravelMenuConfigSchema)
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    if (!["owner", "admin", "manager", "platform_admin", "master", "superadmin"].includes(identity.role)) {
      throw new Error("Apenas administradores ou gerentes da loja podem configurar endpoints.");
    }
    if (data.enabled) {
      if (!data.baseUrl) {
        throw new Error("INFOTERA_MISSING_BASE_URL: Informe a URL HTTPS do portal.");
      }
      assertSafeInfoteraBaseUrl(data.baseUrl, data.allowedHosts);
    }

    const validated = InfoteraB2cAdapterConfigSchema.parse(data);
    const db = getServerClient();
    const { data: storeRow, error: readErr } = await db
      .from("stores")
      .select("settings")
      .eq("id", identity.store_id)
      .single();
    if (readErr) throw new Error(`Falha ao ler configurações da loja: ${readErr.message}`);

    const nextSettings = {
      ...((storeRow?.settings as Record<string, any>) || {}),
      travelmenu_b2c: {
        enabled: validated.enabled,
        providerCode: validated.providerCode,
        baseUrl: validated.baseUrl || null,
        agencyId: validated.agencyId || null,
        allowedHosts: validated.allowedHosts,
      },
    };
    const { error: updErr } = await db
      .from("stores")
      .update({ settings: nextSettings })
      .eq("id", identity.store_id);
    if (updErr) throw new Error(`Falha ao salvar configuração TravelMenu: ${updErr.message}`);

    return { success: true, config: nextSettings.travelmenu_b2c };
  });

export const searchTravelMenuLiveQuoteFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => SearchTravelMenuLiveQuoteSchema.parse(d))
  .handler(async ({ data }): Promise<TravelMenuLiveQuoteResult> => {
    const identity = await requireStaff();
    const db = getServerClient();
    const config = await resolveStoreTravelMenuConfig(db, identity.store_id);
    return quoteTravelMenuLive(db, config, data);
  });
