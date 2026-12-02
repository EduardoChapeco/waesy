import { createFileRoute } from "@tanstack/react-router";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { getServerClient } from "@/lib/supabase";
import {
  processCorporateEmailOutbox,
  runEmailAutomationsForStore,
} from "@/services/corporate-email.functions";

export async function handleCronEmailAutomations(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return Response.json({ error: "Token de cron inválido ou ausente." }, { status: 401 });
  }

  const db = getServerClient();
  const { data: activeStores, error } = await db
    .from("corporate_email_automation_rules")
    .select("store_id")
    .eq("is_active", true)
    .limit(50);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const uniqueStoreIds = Array.from(
    new Set((activeStores || []).map((r: any) => r.store_id).filter(Boolean)),
  );

  const results: Array<{ storeId: string; processedRules: number; sentCount: number }> = [];
  for (const storeId of uniqueStoreIds) {
    const res = await runEmailAutomationsForStore({ db, storeId }).catch(() => ({
      processedRules: 0,
      sentCount: 0,
    }));
    results.push({ storeId, ...res });
  }

  const outboxResult = await processCorporateEmailOutbox(db).catch(() => ({
    processed: 0,
    sentCount: 0,
    failedCount: 0,
  }));

  return Response.json({
    ok: true,
    storesProcessed: results.length,
    outboxResult,
    results,
  });
}

export const Route = createFileRoute("/api/cron/email-automations")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleCronEmailAutomations(request),
      POST: async ({ request }: { request: Request }) => handleCronEmailAutomations(request),
    },
  },
} as never);
