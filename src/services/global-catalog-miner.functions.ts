/**
 * global-catalog-miner.functions.ts — BFF Master-only para ingestão/pré-visualização
 * de snapshots TravelMenu / InfoTravel no Catálogo Global (`global_hotels` e `global_travel_services`).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requirePlatformAdmin } from "@/lib/server-access";
import {
  executeGlobalCatalogMiningBatch,
  parseCatalogSnapshotInput,
  type CatalogMiningSummary,
} from "@/services/global-catalog-miner.server";

export const IngestCatalogSnapshotSchema = z.object({
  providerCode: z.string().trim().min(2).max(60).default("infotravel_travelmenu"),
  destinationLabel: z.string().trim().max(120).optional(),
  snapshotJsonl: z.string().min(2).max(5_000_000),
  dryRun: z.boolean().default(true),
});

export const previewOrCommitGlobalCatalogSnapshotFn = createServerFn({ method: "POST" })
  .validator(IngestCatalogSnapshotSchema)
  .handler(async ({ data }): Promise<CatalogMiningSummary> => {
    await requirePlatformAdmin();
    const db = getServerClient();
    const availability = parseCatalogSnapshotInput(data.snapshotJsonl, {
      providerCode: data.providerCode,
      fallbackCity: data.destinationLabel || "",
    });
    return executeGlobalCatalogMiningBatch(db, {
      providerCode: data.providerCode,
      destinationLabel: data.destinationLabel || null,
      availability,
      dryRun: data.dryRun,
    });
  });

export const listGlobalCatalogSyncRunsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requirePlatformAdmin();
  const db = getServerClient();
  const { data, error } = await db
    .from("global_catalog_sync_runs")
    .select(
      "id, provider, destination_label, dry_run, items_scanned, items_created, items_merged, items_skipped, media_urls_indexed, errors, started_at, finished_at",
    )
    .order("started_at", { ascending: false })
    .limit(50);
  if (error) {
    throw new Error(`Falha ao listar histórico de mineração: ${error.message}`);
  }
  return data || [];
});
