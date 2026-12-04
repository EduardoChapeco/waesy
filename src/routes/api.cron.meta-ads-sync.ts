import { createFileRoute } from "@tanstack/react-router";
import { noStoreJsonResponse as json } from "@/lib/utils";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { runGlobalMetaAdsTwiceDailySync, syncStoreMetaAdsHierarchy } from "@/services/meta-ads-sync.server";

/**
 * Rota de Cron / Sync 2x ao Dia para Meta Ads 360:
 * Sincroniza campanhas, adsets, ads, effective_status e marca nos perfis dos leads
 * quando o anúncio de origem foi desativado.
 */
export const Route = createFileRoute("/api/cron/meta-ads-sync")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        if (!hasValidWorkerToken(request)) {
          return json({ error: "Unauthorized cron trigger" }, 401);
        }

        const url = new URL(request.url);
        const storeId = url.searchParams.get("storeId")?.trim() || null;

        if (storeId) {
          const summary = await syncStoreMetaAdsHierarchy({ storeId });
          const { processDueCadencesAndFollowUpsAndOutbox } = await import("@/services/marketing-cadence.server");
          const cadenceSummary = await processDueCadencesAndFollowUpsAndOutbox(undefined, { storeId, batchLimit: 25 }).catch(() => null);
          const { executeComputeStoreMetaDualPlaneDashboard } = await import("@/services/meta-dual-plane.functions");
          const dualPlane = await executeComputeStoreMetaDualPlaneDashboard(undefined, storeId, null, 30).catch(() => null);
          return json({
            ok: true,
            mode: "single_store",
            summary,
            cadenceSummary,
            anomaliesCount: dualPlane?.unitEconomics.anomalies.length ?? 0,
            anomalies: dualPlane?.unitEconomics.anomalies ?? [],
          });
        }

        const result = await runGlobalMetaAdsTwiceDailySync();
        const { processDueCadencesAndFollowUpsAndOutbox } = await import("@/services/marketing-cadence.server");
        const cadenceSummary = await processDueCadencesAndFollowUpsAndOutbox(undefined, { batchLimit: 50 }).catch(() => null);
        return json({ ok: true, mode: "global_twice_daily", ...result, cadenceSummary });
      },
    },
  },
});
