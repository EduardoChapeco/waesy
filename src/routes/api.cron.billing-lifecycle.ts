import { createFileRoute } from "@tanstack/react-router";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import { getServerClient } from "@/lib/supabase";
import { runBillingLifecycleSweep } from "@/services/billing-lifecycle.server";

export async function handleCronBillingLifecycle(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return Response.json(
      { error: "Token de cron inválido ou ausente." },
      { status: 401 },
    );
  }

  let dryRun = false;
  try {
    const url = new URL(request.url);
    dryRun = url.searchParams.get("dryRun") === "true";
  } catch {
    dryRun = false;
  }

  const db = getServerClient();
  const summary = await runBillingLifecycleSweep(db, {
    dryRun,
    actorRole: "billing_cron",
  });

  return Response.json({
    ok: summary.errors.length === 0,
    ...summary,
  });
}

export const Route = createFileRoute("/api/cron/billing-lifecycle")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleCronBillingLifecycle(request),
      POST: async ({ request }: { request: Request }) => handleCronBillingLifecycle(request),
    },
  },
} as never);
