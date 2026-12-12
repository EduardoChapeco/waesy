import { beforeEach, describe, expect, it, vi } from "vitest";

const STORE_ID = "a125c626-d853-4746-8308-a87e931d8675";
const INST_ID = "7b0d4612-5207-4796-bae5-799961eacb12";
const THREAD_ID = "1193570b-6833-4349-90e2-f16e79502239";
const MSG_ID = "294329b2-611c-4f1f-a19b-5698004c7251";
const USER_ID = "99999999-9999-4999-8999-999999999999";

const mockState = vi.hoisted(() => ({
  identity: {
    id: "99999999-9999-4999-8999-999999999999",
    role: "owner",
    store_id: "a125c626-d853-4746-8308-a87e931d8675",
    memberships: [{ store_id: "a125c626-d853-4746-8308-a87e931d8675", role: "owner" }],
  },
  instances: [] as any[],
  auditEvents: [] as any[],
  outboxAttempts: [] as any[],
  outbox: [] as any[],
  chatThreads: [] as any[],
  chatMessages: [] as any[],
}));

function makeTableQuery(table: string) {
  const filters: Array<(r: any) => boolean> = [];
  let updatePayload: any = null;
  let insertPayload: any = null;
  let upsertPayload: any = null;

  const getRows = (): any[] => {
    if (table === "whatsapp_channel_instances") return mockState.instances;
    if (table === "whatsapp_channel_audit_events") return mockState.auditEvents;
    if (table === "whatsapp_outbox_attempts") return mockState.outboxAttempts;
    if (table === "whatsapp_outbox") return mockState.outbox;
    if (table === "chat_threads") return mockState.chatThreads;
    if (table === "chat_messages") return mockState.chatMessages;
    return [];
  };

  const applyRead = () => getRows().filter((r) => filters.every((fn) => fn(r)));

  const execute = async (singleMode: "many" | "single" | "maybeSingle" = "many") => {
    const rows = getRows();
    if (insertPayload) {
      const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
      const created = items.map((item, idx) => ({ id: item.id || `gen-${table}-${rows.length + idx + 1}`, ...item }));
      rows.push(...created);
      return { data: singleMode === "many" ? created : created[0] || null, error: null };
    }
    if (upsertPayload) {
      const items = Array.isArray(upsertPayload) ? upsertPayload : [upsertPayload];
      const created = items.map((item, idx) => ({ id: item.id || `up-${table}-${rows.length + idx + 1}`, ...item }));
      rows.push(...created);
      return { data: singleMode === "many" ? created : created[0] || null, error: null };
    }
    if (updatePayload) {
      const matched = applyRead();
      for (const r of matched) Object.assign(r, updatePayload);
      return { data: singleMode === "many" ? matched : matched[0] || null, error: null };
    }
    const matched = applyRead();
    return { data: singleMode === "many" ? matched : matched[0] || null, error: null };
  };

  const builder: any = {
    select: () => builder,
    insert: (p: any) => {
      insertPayload = p;
      return builder;
    },
    upsert: (p: any) => {
      upsertPayload = p;
      return builder;
    },
    update: (p: any) => {
      updatePayload = p;
      return builder;
    },
    eq: (col: string, val: any) => {
      filters.push((r) => r?.[col] === val);
      return builder;
    },
    neq: (col: string, val: any) => {
      filters.push((r) => r?.[col] !== val);
      return builder;
    },
    in: (col: string, vals: any[]) => {
      filters.push((r) => vals.includes(r?.[col]));
      return builder;
    },
    not: () => builder,
    is: () => builder,
    or: () => builder,
    order: () => builder,
    limit: () => builder,
    single: () => execute("single"),
    maybeSingle: () => execute("maybeSingle"),
    then: (resolve: any, reject?: any) => execute("many").then(resolve, reject),
  };
  return builder;
}

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => makeTableQuery(table),
    rpc: vi.fn(async (name: string) => {
      if (name === "claim_whatsapp_outbox") {
        const pending = mockState.outbox.filter((o) => o.status === "pending");
        for (const o of pending) {
          o.status = "processing";
          o.attempts = (o.attempts || 0) + 1;
          o.locked_by = "test-worker";
        }
        return { data: pending, error: null };
      }
      if (name === "acquire_whatsapp_provider_circuit") {
        return { data: [{ allowed: true, circuit_state: "closed", retry_after_seconds: 0 }], error: null };
      }
      if (name === "record_whatsapp_provider_circuit_result") {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
  }),
  getAnonServerClient: () => ({ from: (t: string) => makeTableQuery(t) }),
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: async () => mockState.identity,
  getSSRClient: () => ({}),
  assertStoreAccess: () => true,
  requireStoreVerticalAccess: async () => true,
  STAFF_ROLES: ["owner", "admin", "manager", "seller", "support"],
  MANAGER_ROLES: ["owner", "admin", "manager"],
}));

vi.mock("@/lib/crypto-vault.server", () => ({
  encryptSecret: (v: string) => `enc:${v}`,
  decryptSecret: (v: string) => (v.startsWith("enc:") ? v.slice(4) : v),
  timingSafeCompare: (a: string, b: string) => a === b,
}));

vi.mock("@/services/whatsapp-evolution-sync.server", () => ({
  reconcileEvolutionWebhookIfNeeded: vi.fn(async () => ({ reconciled: false, ok: true, webhookUrl: "" })),
  runEvolutionDeltaSyncForInstance: vi.fn(async () => ({
    success: true,
    importedChats: 0,
    importedMessages: 0,
    totalFound: 0,
    syncedAt: new Date().toISOString(),
  })),
}));

import {
  classifyWhatsAppSessionHealth,
  SyncWhatsAppStatusSchema,
  _connectWhatsAppQrCodeInstance,
} from "../whatsapp-channel-instances.functions";
import { runWhatsAppOutboxWorker } from "../whatsapp-outbox.worker";
import { _retryFailedChatMessage } from "../chat.functions";

describe("WhatsApp Zombie Socket, QR Generation, Outbox Attempts & Chat Retry E2E", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.EVOLUTION_API_URL = "https://evo-test.waesy.com.br";
    process.env.EVOLUTION_API_KEY = "test-evo-key";
    mockState.instances = [];
    mockState.auditEvents = [];
    mockState.outboxAttempts = [];
    mockState.outbox = [];
    mockState.chatThreads = [];
    mockState.chatMessages = [];
  });

  it("reproduces real Evolution v2.3.7 401/403 zombie socket (connectionStatus=open + disconnectionReasonCode=401) and classifies as session_revoked", () => {
    const liveZombie401 = classifyWhatsAppSessionHealth({
      connectionStateStatus: "open",
      connectionStateHttpStatus: 200,
      fetchInstancesRecord: {
        name: "waesy_a125c626_canal_1",
        connectionStatus: "open",
        ownerJid: "554991716233@s.whatsapp.net",
        disconnectionReasonCode: 401,
        disconnectionAt: "2026-11-29T18:32:28.694Z",
        updatedAt: "2026-11-29T18:33:48.168Z",
      },
      lastWebhookState: "close",
      lastWebhookAt: "2026-11-29T17:39:29.914Z",
      lastConnectedAt: "2026-12-01T17:02:04.227Z",
      lastSendFailureCode: "TEMPORARY_SEND_FAILURE",
      lastSendFailureAt: "2026-12-01T16:32:34.389Z",
    });

    expect(liveZombie401.isHealthy).toBe(false);
    expect(liveZombie401.diagnosticState).toBe("session_revoked");
    expect(liveZombie401.dbStatus).toBe("revoked");

    const liveZombie403 = classifyWhatsAppSessionHealth({
      connectionStateStatus: "open",
      connectionStateHttpStatus: 200,
      fetchInstancesRecord: {
        name: "waesy_c6ccd3b2_principal",
        connectionStatus: "open",
        ownerJid: "554936300312@s.whatsapp.net",
        disconnectionReasonCode: 403,
        disconnectionAt: "2026-11-10T15:45:03.430Z",
        updatedAt: "2026-11-10T15:46:28.997Z",
      },
    });

    expect(liveZombie403.isHealthy).toBe(false);
    expect(liveZombie403.diagnosticState).toBe("session_revoked");
    expect(liveZombie403.dbStatus).toBe("revoked");

    // Prova positiva: webhook 'open' posterior ao disconnect confirma reconexão real
    const trulyReconnected = classifyWhatsAppSessionHealth({
      connectionStateStatus: "open",
      connectionStateHttpStatus: 200,
      fetchInstancesRecord: {
        connectionStatus: "open",
        ownerJid: "554991716233@s.whatsapp.net",
        disconnectionReasonCode: 401,
        disconnectionAt: "2026-11-29T18:32:28.694Z",
        updatedAt: "2026-12-01T17:10:00.000Z",
      },
      lastWebhookState: "open",
      lastWebhookAt: "2026-12-01T17:10:00.000Z",
      lastConnectedAt: "2026-12-01T17:10:00.000Z",
    });

    expect(trulyReconnected.isHealthy).toBe(true);
    expect(trulyReconnected.diagnosticState).toBe("connected");
    expect(trulyReconnected.dbStatus).toBe("connected");
  });

  it("never auto-validates a disconnected/zombie instance during QR connect: purges Evolution session and returns live QR", async () => {
    mockState.instances.push({
      id: INST_ID,
      store_id: STORE_ID,
      display_name: "Geral",
      provider: "evolution_api",
      connection_mode: "unofficial",
      instance_key: "canal_1",
      external_instance_id: "waesy_a125c626_canal_1",
      status: "disconnected",
      is_active: false,
      is_default: false,
      display_phone_number: "+554991716233",
      public_config: {
        base_url: "https://evo-test.waesy.com.br",
        diagnostic_state: "connected",
        last_webhook_state: "close",
      },
      secret_payload_encrypted: 'enc:{"api_key":"test-evo-key","base_url":"https://evo-test.waesy.com.br"}',
    });

    const calledUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: any, init?: any) => {
        const url = String(input);
        calledUrls.push(`${init?.method || "GET"} ${url}`);
        if (url.includes("/instance/logout/") || url.includes("/instance/delete/")) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (url.includes("/instance/create")) {
          return new Response(
            JSON.stringify({
              qrcode: { base64: "data:image/png;base64,FRESH_QR_DATA", pairingCode: "ABCD-1234" },
            }),
            { status: 201 },
          );
        }
        if (url.includes("/webhook/set/")) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        // Even if connectionState/connect would have returned open, it must not auto-validate!
        return new Response(JSON.stringify({ instance: { state: "open" } }), { status: 200 });
      }),
    );

    const res = await _connectWhatsAppQrCodeInstance({
      mode: "reconnect",
      id: INST_ID,
      displayName: "Geral",
      instanceKey: "canal_1",
      department: "Atendimento Geral",
      isGlobalMaster: false,
      autoImportHistory: false,
      forceNewQr: false,
    });

    expect(res.connectionState).toBe("connecting");
    expect(res.qrCodeBase64).toBe("data:image/png;base64,FRESH_QR_DATA");
    expect(res.pairingCode).toBe("ABCD-1234");
    expect(res.instance.status).toBe("pending");
    expect(calledUrls.some((c) => c.startsWith("DELETE ") && c.includes("/instance/delete/"))).toBe(true);
    expect(calledUrls.some((c) => c.startsWith("POST ") && c.includes("/instance/create"))).toBe(true);
  });

  it("accepts both { id } and { instanceId } in SyncWhatsAppStatusSchema", () => {
    expect(SyncWhatsAppStatusSchema.safeParse({ id: INST_ID, storeId: STORE_ID }).success).toBe(true);
    expect(SyncWhatsAppStatusSchema.safeParse({ instanceId: INST_ID, storeId: STORE_ID }).success).toBe(true);
    expect(SyncWhatsAppStatusSchema.safeParse({ storeId: STORE_ID }).success).toBe(false);
  });

  it("writes snake_case columns into whatsapp_outbox_attempts during worker execution", async () => {
    mockState.instances.push({
      id: INST_ID,
      store_id: STORE_ID,
      provider: "evolution_api",
      instance_key: "canal_1",
      external_instance_id: "waesy_a125c626_canal_1",
      status: "connected",
      is_active: true,
      public_config: { base_url: "https://evo-test.waesy.com.br" },
      secret_payload_encrypted: 'enc:{"api_key":"test-evo-key","base_url":"https://evo-test.waesy.com.br"}',
    });
    mockState.outbox.push({
      id: "outbox-1",
      store_id: STORE_ID,
      thread_id: THREAD_ID,
      channel_instance_id: INST_ID,
      provider: "evolution_api",
      idempotency_key: `chat_msg:${MSG_ID}`,
      recipient_phone: "+5549991112222",
      message_type: "text",
      payload: { text: "Olá teste", chat_message_id: MSG_ID, origin: "waesy_panel" },
      status: "pending",
      attempts: 0,
      max_attempts: 5,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ key: { id: "BAE5-EXT-123" } }), { status: 200 })),
    );

    const res = await runWhatsAppOutboxWorker({ workerId: "test-worker", batchSize: 5 });
    expect(res.accepted).toBe(1);
    expect(mockState.outboxAttempts).toHaveLength(1);
    const attempt = mockState.outboxAttempts[0];
    expect(attempt.http_status).toBe(200);
    expect(attempt.external_message_id).toBe("BAE5-EXT-123");
    expect(typeof attempt.duration_ms).toBe("number");
    expect("httpStatus" in attempt).toBe(false);
    expect("externalMessageId" in attempt).toBe(false);
    expect("durationMs" in attempt).toBe(false);
  });

  it("recreates missing outbox row on _retryFailedChatMessage after reconnecting WhatsApp and blocks cleanly when offline", async () => {
    mockState.chatThreads.push({
      id: THREAD_ID,
      store_id: STORE_ID,
      context_type: "whatsapp",
      entity_id: "+5549991112222",
      channel_instance_id: null,
      department: "geral",
      metadata: {},
    });
    mockState.chatMessages.push({
      id: MSG_ID,
      thread_id: THREAD_ID,
      message: "Reenvio após reconectar",
      message_type: "text",
      attachments: [],
      delivery_status: "failed",
      error_code: "WHATSAPP_NOT_CONNECTED",
      payload: {},
    });

    const dbProxy = { from: (t: string) => makeTableQuery(t) };

    // Negativo: sem instância conectada, bloqueia com mensagem clara
    await expect(
      _retryFailedChatMessage(
        { threadId: THREAD_ID, messageId: MSG_ID, storeId: STORE_ID },
        { db: dbProxy, identity: mockState.identity },
      ),
    ).rejects.toThrow(/Nenhum WhatsApp está conectado|desconectado|Conecte/i);

    // Positivo: após conectar instância, cria outbox ausente e aciona worker
    mockState.instances.push({
      id: INST_ID,
      store_id: STORE_ID,
      display_name: "Geral",
      provider: "evolution_api",
      status: "connected",
      is_active: true,
      is_default: true,
      public_config: {},
    });

    const workerSpy = vi.fn(async () => ({ accepted: 1, claimed: 1 }));
    const retryRes = await _retryFailedChatMessage(
      { threadId: THREAD_ID, messageId: MSG_ID, storeId: STORE_ID },
      { db: dbProxy, identity: mockState.identity, runWorker: workerSpy },
    );

    expect(retryRes.success).toBe(true);
    expect(workerSpy).toHaveBeenCalledTimes(1);
    expect(mockState.outbox).toHaveLength(1);
    expect(mockState.outbox[0].channel_instance_id).toBe(INST_ID);
    expect(mockState.outbox[0].recipient_phone).toBe("+5549991112222");
  });

  it("exports classifyWhatsAppSessionHealth identically from isomorphic leaf module and enforces groups directory schema contract", async () => {
    const leafMod = await import("@/lib/whatsapp-session-health");
    const svcMod = await import("@/services/whatsapp-channel-instances.functions");
    expect(leafMod.classifyWhatsAppSessionHealth).toBe(svcMod.classifyWhatsAppSessionHealth);

    const fs = await import("node:fs");
    const path = await import("node:path");
    const syncSrc = fs.readFileSync(path.resolve("src/services/whatsapp-evolution-sync.server.ts"), "utf8");
    expect(syncSrc).toContain('onConflict: "store_id,instance_id,group_jid"');
    expect(syncSrc).toContain("last_synced_at: nowIso");
    expect(syncSrc).not.toContain('onConflict: "instance_id,group_jid"');

    const cronSrc = fs.readFileSync(path.resolve("src/routes/api.cron.whatsapp-sync.ts"), "utf8");
    expect(cronSrc).toContain('getEnvVar("ENABLE_AUTONOMOUS_WHATSAPP_CRON")');
  });
});
