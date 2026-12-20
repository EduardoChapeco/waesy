import { getServerClient } from "@/lib/supabase";
import { getEnvVar } from "@/lib/env";
import { hasValidWorkerToken } from "@/lib/ai/worker-auth";
import {
  computeNextRunFromCron,
  executeSingleScheduledTaskRecord,
} from "@/services/ai-scheduled-tasks.functions";
import { runCopilotReactOrchestrator } from "@/services/copilot-react-orchestrator";
import { finalizeResumedCopilotExchange } from "@/services/ai-conversations.functions";
import {
  processCorporateEmailOutbox,
  runEmailAutomationsForStore,
} from "@/services/corporate-email.functions";
import { resolveEvolutionGatewayAccess } from "@/services/whatsapp-evolution-config.server";
import {
  reapStaleWhatsAppSyncJobs,
  reconcileEvolutionWebhookIfNeeded,
  runEvolutionDeltaSyncForInstance,
} from "@/services/whatsapp-evolution-sync.server";
import { classifyWhatsAppSessionHealth } from "@/services/whatsapp-channel-instances.functions";
import { runWhatsAppOutboxWorker } from "@/services/whatsapp-outbox.worker";
import { retryPendingWhatsAppMediaHydration } from "@/services/whatsapp-media.server";

export async function runCronScheduledTasks(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return Response.json(
      { error: "Token de cron inválido ou ausente." },
      { status: 401 },
    );
  }

  const db = getServerClient();
  const nowIso = new Date().toISOString();

  const { data: dueTasks, error } = await db
    .from("ai_scheduled_tasks")
    .select("*")
    .eq("is_active", true)
    .or(`next_run_at.is.null,next_run_at.lte.${nowIso}`)
    .order("next_run_at", { ascending: true, nullsFirst: true })
    .limit(3);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const executed: Array<{
    taskId: string;
    status: "completed" | "failed";
    nextRunAt?: string;
    error?: string;
  }> = [];

  for (const task of dueTasks || []) {
    try {
      const outcome = await executeSingleScheduledTaskRecord(db, task, {
        triggeredManually: false,
      });
      executed.push({
        taskId: task.id,
        status: "completed",
        nextRunAt: outcome.nextRunAt,
      });
    } catch (err: any) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const nextFallback = computeNextRunFromCron(task.cron_expression);
      await db
        .from("ai_scheduled_tasks")
        .update({
          last_run_at: new Date().toISOString(),
          next_run_at: nextFallback,
          updated_at: new Date().toISOString(),
        })
        .eq("id", task.id);
      executed.push({
        taskId: task.id,
        status: "failed",
        nextRunAt: nextFallback,
        error: errMsg.slice(0, 200),
      });
    }
  }

  let marketingTick: Record<string, unknown> | null = null;
  let marketingTickError: string | null = null;
  try {
    const { processDueCadencesAndFollowUpsAndOutbox } = await import("@/services/marketing-cadence.server");
    marketingTick = await processDueCadencesAndFollowUpsAndOutbox(db, { batchLimit: 25 });
  } catch (err: any) {
    marketingTickError = String(err?.message || err);
    console.error("[cron:ai-scheduled-tasks] marketingTick failed:", marketingTickError);
  }

  let regulatoryRemindersTick: Record<string, unknown> | null = null;
  let regulatoryRemindersTickError: string | null = null;
  try {
    const { processUpcomingRegulatoryDeadlinesTick } = await import("@/services/travel-regulatory-reminders.server");
    regulatoryRemindersTick = (await processUpcomingRegulatoryDeadlinesTick(db)) as unknown as Record<string, unknown>;
  } catch (err: any) {
    regulatoryRemindersTickError = String(err?.message || err);
    console.error("[cron:ai-scheduled-tasks] regulatoryRemindersTick failed:", regulatoryRemindersTickError);
  }

  return Response.json({
    success: !marketingTickError && !regulatoryRemindersTickError,
    checkedAt: nowIso,
    executedCount: executed.length,
    marketingTickError,
    regulatoryRemindersTickError,
    executed,
    marketingTick,
    regulatoryRemindersTick,
  });
}

export async function runCronAiTasks(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return Response.json(
      { error: "Token de cron inválido ou ausente." },
      { status: 401 },
    );
  }

  const db = getServerClient();
  const { data: rows, error } = await db
    .from("copilot_executions")
    .select("id, thread_id, user_id, store_id, state")
    .eq("status", "paused")
    .eq("current_phase", "PARTIAL_RESULT")
    .order("updated_at", { ascending: true })
    .limit(3);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const candidates = (rows || []).filter(
    (r: any) =>
      r?.state?.autoResume === true &&
      r?.state?.pauseRequested !== true &&
      typeof r?.user_id === "string" &&
      typeof r?.thread_id === "string",
  );

  const processed: Array<{
    executionId: string;
    status: "completed" | "checkpoint" | "failed";
    error?: string;
  }> = [];

  for (const row of candidates.slice(0, 2)) {
    try {
      const prompt = String(row.state?.userPrompt || "Continuar execução").trim();
      const outcome = await runCopilotReactOrchestrator({
        userPrompt: prompt,
        context: {
          userId: row.user_id,
          storeId: row.store_id || undefined,
          threadId: row.thread_id,
          continueExecutionId: row.id,
          streamReact: true,
          workerBypass: true,
        },
      });

      if (outcome.checkpoint?.hasMore) {
        processed.push({ executionId: row.id, status: "checkpoint" });
      } else {
        await finalizeResumedCopilotExchange({
          threadId: row.thread_id,
          userId: row.user_id,
          storeId: row.store_id || null,
          userPrompt: prompt,
          execution: outcome,
        });
        processed.push({ executionId: row.id, status: "completed" });
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      await db
        .from("copilot_executions")
        .update({
          status: "failed_retryable",
          last_error: msg.slice(0, 240),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      processed.push({
        executionId: row.id,
        status: "failed",
        error: msg.slice(0, 200),
      });
    }
  }

  return Response.json({
    success: true,
    checkedCount: (rows || []).length,
    resumedCount: processed.length,
    processed,
  });
}

export async function runCronEmailAutomations(request: Request): Promise<Response> {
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

export async function runCronWhatsAppSync(request: Request): Promise<Response> {
  if (!hasValidWorkerToken(request)) {
    return Response.json(
      { error: "Token de cron inválido ou ausente." },
      { status: 401 },
    );
  }

  const allowAutonomousCron =
    getEnvVar("ENABLE_AUTONOMOUS_WHATSAPP_CRON") === "true" ||
    (typeof process !== "undefined" && process.env?.ENABLE_AUTONOMOUS_WHATSAPP_CRON === "true") ||
    request.headers.get("x-waesy-manual-trigger") === "true";
  let manualTriggerFromBody = false;
  if (!allowAutonomousCron && request.method === "POST") {
    const body = (await request.clone().json().catch(() => ({}))) as Record<string, unknown>;
    manualTriggerFromBody = body?.manualTrigger === true || body?.source === "manual";
  }
  if (!allowAutonomousCron && !manualTriggerFromBody) {
    return Response.json({
      ok: true,
      skipped: true,
      reason: "autonomous_whatsapp_cron_disabled_ears_res_01",
      checkedAt: new Date().toISOString(),
    });
  }

  const db = getServerClient();
  const startedAt = new Date().toISOString();

  const { reapStaleProcessingWebhookEvents, replayPendingWebhookEvents } = await import(
    "@/services/whatsapp-provider-webhook.server"
  );

  const reapedJobs = await reapStaleWhatsAppSyncJobs(db).catch(() => 0);
  const reapedWebhookEvents = await reapStaleProcessingWebhookEvents(db).catch(() => 0);

  const outboxResult = await runWhatsAppOutboxWorker({
    batchSize: 25,
    workerId: "cron-whatsapp-sync",
  }).catch((err: any) => ({
    error: err?.message || "outbox_worker_error",
    processed: 0,
  }));

  const webhookReplay = await replayPendingWebhookEvents({ db, limit: 15 }).catch(
    (err: any) => ({
      error: err?.message || "webhook_replay_error",
      checked: 0,
      replayed: 0,
      resolvedDuplicates: 0,
      expired: 0,
      failed: 0,
    }),
  );
  const mediaRetry = await retryPendingWhatsAppMediaHydration(db, { limit: 15 }).catch(() => ({
    checked: 0,
    hydrated: 0,
    rescheduled: 0,
    failedPermanent: 0,
  }));

  const { data: candidateInstances } = await db
    .from("whatsapp_channel_instances")
    .select(
      "id, store_id, instance_key, external_instance_id, provider, status, sync_mode, webhook_url, public_config, secret_payload_encrypted, last_health_check_at, last_error_code",
    )
    .eq("provider", "evolution_api")
    .eq("is_active", true)
    .in("status", ["connected", "pending", "disconnected", "degraded"])
    .order("last_health_check_at", { ascending: true, nullsFirst: true })
    .limit(3);

  const instanceOutcomes: Array<{
    instanceId: string;
    storeId: string;
    instanceKey: string;
    liveState: string | null;
    webhookReconciled: boolean;
    deltaSync: {
      ran: boolean;
      importedChats: number;
      importedMessages: number;
      skipped?: boolean;
      error?: string;
    };
  }> = [];

  for (const inst of candidateInstances || []) {
    const nowIso = new Date().toISOString();
    const { baseUrl, apiKey, externalName } = resolveEvolutionGatewayAccess(inst as any);
    let liveState: string | null = null;
    let stateHttpStatus: number | null = null;
    let fetchRec: Record<string, unknown> | null = null;
    let probeNetErr: string | null = null;
    let webhookReconciled = false;

    if (baseUrl && apiKey && externalName) {
      try {
        const [stRes, infoRes] = await Promise.all([
          fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(externalName)}`, {
            method: "GET",
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(4500),
          }),
          fetch(`${baseUrl}/instance/fetchInstances?instanceName=${encodeURIComponent(externalName)}`, {
            method: "GET",
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(4500),
          }).catch(() => null),
        ]);
        stateHttpStatus = stRes.status;
        if (stRes.ok) {
          const stJson = (await stRes.json().catch(() => ({}))) as Record<string, any>;
          liveState = String(stJson?.instance?.state || stJson?.state || "").toLowerCase() || null;
        }
        if (infoRes && infoRes.ok) {
          const infoList = await infoRes.json().catch(() => []);
          const first = (Array.isArray(infoList) ? infoList[0] : infoList) as Record<string, unknown> | undefined;
          if (first && typeof first === "object") fetchRec = first;
        }
      } catch (err: any) {
        liveState = null;
        probeNetErr = err?.message || "network_error";
      }

      const pub = (inst.public_config && typeof inst.public_config === "object"
        ? inst.public_config
        : {}) as Record<string, unknown>;
      const health = classifyWhatsAppSessionHealth({
        connectionStateStatus: liveState,
        connectionStateHttpStatus: stateHttpStatus,
        fetchInstancesRecord: fetchRec,
        lastWebhookState: typeof pub.last_webhook_state === "string" ? pub.last_webhook_state : null,
        lastWebhookAt: typeof pub.last_webhook_at === "string" ? pub.last_webhook_at : null,
        lastConnectedAt: typeof pub.last_connected_at === "string" ? pub.last_connected_at : null,
        lastSuccessfulSendAt: typeof pub.last_successful_send_at === "string" ? pub.last_successful_send_at : null,
        lastSendFailureCode: (inst as any).last_error_code || null,
        lastSendFailureAt: typeof pub.last_send_failure_at === "string" ? pub.last_send_failure_at : null,
        networkError: probeNetErr,
      });

      if (health.isHealthy && health.dbStatus === "connected") {
        if (inst.status !== "connected") {
          await db
            .from("whatsapp_channel_instances")
            .update({
              status: "connected",
              last_error_code: null,
              last_error_message: null,
              public_config: {
                ...pub,
                last_connected_at: nowIso,
                last_synced_state: "open",
                diagnostic_state: health.diagnosticState,
                diagnostic_reason: health.reason,
                session_revoked: false,
              },
              last_health_check_at: nowIso,
              updated_at: nowIso,
            })
            .eq("id", inst.id);
        } else {
          await db
            .from("whatsapp_channel_instances")
            .update({ last_health_check_at: nowIso })
            .eq("id", inst.id);
        }

        const whRes = await reconcileEvolutionWebhookIfNeeded(db, inst as any, false).catch(() => null);
        webhookReconciled = Boolean(whRes?.reconciled);

        const lastAutoMs =
          typeof pub.last_auto_sync_at === "string" || typeof pub.last_synced_at === "string"
            ? Date.parse(String(pub.last_auto_sync_at || pub.last_synced_at || 0)) || 0
            : 0;

        if (!lastAutoMs || Date.now() - lastAutoMs > 55_000 || inst.status !== "connected") {
          const syncRes = await runEvolutionDeltaSyncForInstance({
            db,
            instance: { ...inst, status: "connected" } as any,
            storeId: String(inst.store_id),
            mode: "delta",
            maxChats: 10,
            messagesPerChat: 8,
            force: inst.status !== "connected",
          }).catch((err: any) => ({
            success: false,
            skipped: false,
            importedChats: 0,
            importedMessages: 0,
            error: err?.message,
          }));

          instanceOutcomes.push({
            instanceId: inst.id,
            storeId: inst.store_id,
            instanceKey: inst.instance_key,
            liveState,
            webhookReconciled,
            deltaSync: {
              ran: !syncRes.skipped,
              importedChats: syncRes.importedChats || 0,
              importedMessages: syncRes.importedMessages || 0,
              skipped: syncRes.skipped,
              ...(syncRes.error ? { error: syncRes.error } : {}),
            },
          });
          continue;
        }
      } else {
        await db
          .from("whatsapp_channel_instances")
          .update({
            status: health.dbStatus,
            last_error_code: health.diagnosticState.toUpperCase(),
            last_error_message: health.reason,
            public_config: {
              ...pub,
              diagnostic_state: health.diagnosticState,
              diagnostic_reason: health.reason,
              ...(health.diagnosticState === "session_revoked" ? { session_revoked: true } : {}),
            },
            last_health_check_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", inst.id);
      }
    }

    instanceOutcomes.push({
      instanceId: inst.id,
      storeId: inst.store_id,
      instanceKey: inst.instance_key,
      liveState,
      webhookReconciled,
      deltaSync: { ran: false, importedChats: 0, importedMessages: 0 },
    });
  }

  const overflowOutcomes: Array<{
    storeId: string;
    transferredThreads: number;
    escalatedThreads: number;
    transferredTickets: number;
    escalatedTickets: number;
  }> = [];
  try {
    const { sweepIdleAttendanceOverflow } = await import(
      "@/services/attendance-routing-engine.server"
    );
    const { data: openThreadStores } = await db
      .from("chat_threads")
      .select("store_id")
      .eq("status", "open")
      .not("store_id", "is", null)
      .order("updated_at", { ascending: false })
      .limit(25);
    const uniqueStoreIds = Array.from(
      new Set([
        ...(candidateInstances || []).map((i: any) => String(i.store_id || "")),
        ...((openThreadStores as any[]) || []).map((t: any) => String(t.store_id || "")),
      ].filter(Boolean)),
    ).slice(0, 8);
    for (const sid of uniqueStoreIds) {
      const res = await sweepIdleAttendanceOverflow({ db, storeId: sid }).catch(() => null);
      if (res) {
        overflowOutcomes.push({
          storeId: sid,
          transferredThreads: res.transferredThreads,
          escalatedThreads: res.escalatedThreads,
          transferredTickets: res.transferredTickets,
          escalatedTickets: res.escalatedTickets,
        });
      }
    }
  } catch (overflowErr) {
    console.warn("[api.cron.whatsapp-sync] Erro no transbordo automático:", overflowErr);
  }

  return Response.json({
    ok: true,
    startedAt,
    completedAt: new Date().toISOString(),
    reapedJobs,
    reapedWebhookEvents,
    outbox: outboxResult,
    webhookReplay,
    mediaRetry,
    instances: instanceOutcomes,
    overflowSweep: overflowOutcomes,
  });
}
