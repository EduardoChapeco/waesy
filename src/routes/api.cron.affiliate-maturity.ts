import { createFileRoute } from "@tanstack/react-router";
import { noStoreJsonResponse as json } from "@/lib/utils";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { getServerClient } from "@/lib/supabase";
import { matureEligibleAffiliateCommissionsServer } from "@/services/affiliate-ledger.functions";

/**
 * Rota de Cron diário para maturação automática de comissões de afiliados em escrow:
 * Promove lançamentos `awaiting_escrow` com `matures_at <= now()` para `available`
 * e reconcilia os totais em `affiliate_partners`.
 * Suporta `?storeId=<uuid>` (loja específica) ou varredura global.
 */
export async function handleAffiliateMaturityCron(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return json({ error: "Unauthorized cron trigger" }, 401);
  }

  try {
    const url = new URL(request.url);
    const storeId = url.searchParams.get("storeId")?.trim() || null;
    const supabase = getServerClient();
    const result = await matureEligibleAffiliateCommissionsServer(supabase, storeId);

    return json({
      ok: true,
      mode: storeId ? "single_store" : "global_daily",
      storeId,
      executedAt: new Date().toISOString(),
      ...result,
    });
  } catch (err: any) {
    console.error("[api.cron.affiliate-maturity] Falha na maturação automática:", err);
    return json(
      { ok: false, error: err?.message || "Erro interno na maturação de comissões." },
      500,
    );
  }
}

export const Route = createFileRoute("/api/cron/affiliate-maturity")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleAffiliateMaturityCron(request),
      POST: async ({ request }: { request: Request }) => handleAffiliateMaturityCron(request),
    },
  },
} as never);
