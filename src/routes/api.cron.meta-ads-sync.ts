import { createFileRoute } from "@tanstack/react-router";
import { noStoreJsonResponse as json } from "@/lib/utils";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { runGlobalMetaAdsTwiceDailySync, syncStoreMetaAdsHierarchy } from "@/services/meta-ads-sync.server";

/**
 * Rota de Cron / Sync 2x ao Dia para Meta Ads 360 & Dual-Plane:
 * 1. Sincroniza campanhas, adsets, ads, effective_status e serie diaria (time_increment=1).
 * 2. Marca nos perfis dos leads quando o anuncio de origem foi desativado.
 * 3. Avalia e persiste alertas operacionais estruturados de anomalia (REQ-12) com deduplicacao diaria,
 *    tanto em modo single_store quanto em modo global_twice_daily.
 */
export async function handleMetaAdsSyncCron(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return json({ error: "Unauthorized cron trigger" }, 401);
  }

  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId")?.trim() || null;
  const { processDueCadencesAndFollowUpsAndOutbox } = await import("@/services/marketing-cadence.server");
  const {
    executeComputeStoreMetaDualPlaneDashboard,
    persistOperationalAnomaliesForStore,
  } = await import("@/services/meta-dual-plane.functions");

  if (storeId) {
    const summary = await syncStoreMetaAdsHierarchy({ storeId });
    const cadenceSummary = await processDueCadencesAndFollowUpsAndOutbox(undefined, { storeId, batchLimit: 25 }).catch(() => null);
    const dualPlane = await executeComputeStoreMetaDualPlaneDashboard(undefined, storeId, null, 30).catch(() => null);
    const anomalies = dualPlane?.unitEconomics.anomalies ?? [];
    const persistence = await persistOperationalAnomaliesForStore(undefined, {
      storeId,
      anomalies,
      route: "/api/cron/meta-ads-sync",
      source: "cron_single_store",
    }).catch(() => ({ persistedCount: 0, skippedDuplicates: 0, notifiedManagers: 0 }));

    return json({
      ok: true,
      mode: "single_store",
      summary,
      cadenceSummary,
      anomaliesCount: anomalies.length,
      anomaliesPersisted: persistence.persistedCount,
      anomaliesSkippedDuplicates: persistence.skippedDuplicates,
      managersNotified: persistence.notifiedManagers,
      anomalies,
    });
  }

  const result = await runGlobalMetaAdsTwiceDailySync();
  const cadenceSummary = await processDueCadencesAndFollowUpsAndOutbox(undefined, { batchLimit: 50 }).catch(() => null);

  const storeAnomalies: Array<{
    storeId: string;
    detected: number;
    persisted: number;
    skippedDuplicates: number;
    notifiedManagers: number;
  }> = [];
  let anomaliesDetectedTotal = 0;
  let anomaliesPersistedTotal = 0;

  for (const s of result.summaries) {
    if (!s?.storeId) continue;
    const dualPlane = await executeComputeStoreMetaDualPlaneDashboard(undefined, s.storeId, null, 30).catch(() => null);
    const anomalies = dualPlane?.unitEconomics.anomalies ?? [];
    const persistence = await persistOperationalAnomaliesForStore(undefined, {
      storeId: s.storeId,
      anomalies,
      route: "/api/cron/meta-ads-sync",
      source: "cron_global_twice_daily",
    }).catch(() => ({ persistedCount: 0, skippedDuplicates: 0, notifiedManagers: 0 }));

    anomaliesDetectedTotal += anomalies.length;
    anomaliesPersistedTotal += persistence.persistedCount;
    storeAnomalies.push({
      storeId: s.storeId,
      detected: anomalies.length,
      persisted: persistence.persistedCount,
      skippedDuplicates: persistence.skippedDuplicates,
      notifiedManagers: persistence.notifiedManagers,
    });
  }

  return json({
    ok: true,
    mode: "global_twice_daily",
    ...result,
    cadenceSummary,
    anomaliesDetectedTotal,
    anomaliesPersistedTotal,
    storeAnomalies,
  });
}

export const Route = createFileRoute("/api/cron/meta-ads-sync")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => handleMetaAdsSyncCron(request),
    },
  },
});
