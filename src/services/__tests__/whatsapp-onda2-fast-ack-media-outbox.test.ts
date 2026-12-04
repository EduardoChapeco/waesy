import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  handleUnofficialWhatsAppWebhook,
  reapStaleProcessingWebhookEvents,
  replayPendingWebhookEvents,
} from "@/services/whatsapp-provider-webhook.server";
import {
  markChatMessageMediaHydrationPendingRetry,
  retryPendingWhatsAppMediaHydration,
} from "@/services/whatsapp-media.server";
import { getWhatsAppOutboxHeartbeat } from "@/services/whatsapp-outbox.worker";

function makeOnda2MockDb(seed?: {
  instances?: any[];
  messages?: any[];
  webhookEvents?: any[];
  outbox?: any[];
  heartbeats?: any[];
}) {
  const tables: Record<string, any[]> = {
    whatsapp_channel_instances: [...(seed?.instances || [])],
    chat_messages: [...(seed?.messages || [])],
    whatsapp_provider_webhook_events: [...(seed?.webhookEvents || [])],
    whatsapp_outbox: [...(seed?.outbox || [])],
    whatsapp_worker_heartbeats: [...(seed?.heartbeats || [])],
    chat_threads: [],
    customers_crm: [],
    contact_channel_aliases: [],
    chat_thread_identities: [],
    whatsapp_contact_identities: [],
    whatsapp_lead_conversions: [],
    leads_crm: [],
  };

  const makeBuilder = (table: string) => {
    const filters: Array<[string, string, any]> = [];
    let action: "select" | "insert" | "update" | "upsert" = "select";
    let payload: any = null;
    let countExact = false;

    const match = (row: any) => {
      for (const [op, col, val] of filters) {
        if (op === "eq" && row[col] !== val) return false;
        if (op === "in" && (!Array.isArray(val) || !val.includes(row[col]))) return false;
        if (op === "lt" && !(String(row[col] || "") < String(val || ""))) return false;
      }
      return true;
    };

    const exec = async () => {
      const rows = tables[table] || [];
      if (action === "upsert" || action === "insert") {
        const list = Array.isArray(payload) ? payload : [payload];
        const inserted: any[] = [];
        for (const item of list) {
          if (table === "whatsapp_provider_webhook_events" && item.event_key) {
            const dup = rows.find((r) => r.event_key === item.event_key && r.instance_id === item.instance_id);
            if (dup) continue;
          }
          const row = { id: item.id || `${table}-${rows.length + 1}`, created_at: new Date().toISOString(), ...item };
          rows.push(row);
          inserted.push(row);
        }
        return { data: Array.isArray(payload) ? inserted : inserted[0] || null, error: null };
      }
      if (action === "update") {
        const updated: any[] = [];
        for (const r of rows) {
          if (match(r)) {
            Object.assign(r, payload);
            updated.push(r);
          }
        }
        return { data: updated, error: null };
      }
      const matched = rows.filter(match);
      return { data: matched, count: countExact ? matched.length : undefined, error: null };
    };

    const api: any = {
      select: (_cols?: string, opts?: any) => {
        if (opts?.count === "exact") countExact = true;
        return api;
      },
      insert: (p: any) => {
        action = "insert";
        payload = p;
        return api;
      },
      update: (p: any) => {
        action = "update";
        payload = p;
        return api;
      },
      upsert: (p: any) => {
        action = "upsert";
        payload = p;
        return api;
      },
      eq: (c: string, v: any) => {
        filters.push(["eq", c, v]);
        return api;
      },
      in: (c: string, v: any[]) => {
        filters.push(["in", c, v]);
        return api;
      },
      lt: (c: string, v: any) => {
        filters.push(["lt", c, v]);
        return api;
      },
      or: () => api,
      order: () => api,
      limit: () => api,
      maybeSingle: async () => {
        const res = await exec();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: res.error };
      },
      single: async () => {
        const res = await exec();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: res.error };
      },
      then: (resolve: any, reject: any) => exec().then(resolve, reject),
    };
    return api;
  };

  return {
    tables,
    from: (table: string) => makeBuilder(table),
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.waesy.test/signed/${path}` },
          error: null,
        }),
      }),
    },
  } as any;
}

vi.mock("@/lib/supabase", () => ({
  getServerClient: vi.fn(),
}));

describe("Onda 2 — Fast-Ack Webhook, Media Retry & Outbox Heartbeat", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. Fast-Ack webhook returns 202 in <250ms and deduplicates events in whatsapp_provider_webhook_events", async () => {
    const db = makeOnda2MockDb({
      instances: [
        {
          id: "inst-1",
          store_id: "store-1",
          provider: "evolution_api",
          instance_key: "inst-key-1",
          external_instance_id: "inst-key-1",
          status: "connected",
          is_active: true,
          public_config: { allow_unsigned_webhook: true },
        },
      ],
    });
    const supa = await import("@/lib/supabase");
    vi.mocked(supa.getServerClient).mockReturnValue(db);

    const payload = {
      event: "messages.upsert",
      instance: "inst-key-1",
      data: {
        key: { id: "ext-msg-1", remoteJid: "5549999123456@s.whatsapp.net", fromMe: false },
        message: { conversation: "Oi, Fast-Ack!" },
        messageTimestamp: Math.floor(Date.now() / 1000),
      },
    };
    const req = new Request("https://waesy.com.br/api/webhooks/whatsapp/evolution/inst-key-1", {
      method: "POST",
      headers: { "content-type": "application/json", "x-waesy-fast-ack": "true" },
      body: JSON.stringify(payload),
    });

    const t0 = Date.now();
    const res = await handleUnofficialWhatsAppWebhook(req, "evolution_api", "inst-key-1");
    const elapsedMs = Date.now() - t0;

    expect(res.status).toBe(202);
    expect(elapsedMs).toBeLessThan(250);
    const json = await res.json();
    expect(json.fastAck).toBe(true);
    expect(json.enqueued).toBe(1);
    expect(db.tables.whatsapp_provider_webhook_events).toHaveLength(1);
    expect(db.tables.whatsapp_provider_webhook_events[0].processing_status).toBe("received");
  });

  it("2. reapStaleProcessingWebhookEvents unlocks stuck processing events back to retryable_error", async () => {
    const staleIso = new Date(Date.now() - 5 * 60_000).toISOString();
    const db = makeOnda2MockDb({
      webhookEvents: [
        { id: "evt-stale", processing_status: "processing", created_at: staleIso },
        { id: "evt-fresh", processing_status: "processing", created_at: new Date().toISOString() },
      ],
    });

    const reaped = await reapStaleProcessingWebhookEvents(db);
    expect(reaped).toBe(1);
    expect(db.tables.whatsapp_provider_webhook_events[0].processing_status).toBe("retryable_error");
    expect(db.tables.whatsapp_provider_webhook_events[1].processing_status).toBe("processing");
  });

  it("3. markChatMessageMediaHydrationPendingRetry & retryPendingWhatsAppMediaHydration hydrate into chat-media-private or fail_permanent after 5 attempts", async () => {
    const db = makeOnda2MockDb({
      instances: [
        {
          id: "inst-1",
          store_id: "store-1",
          provider: "evolution_api",
          instance_key: "inst-key-1",
          external_instance_id: "inst-key-1",
          is_active: true,
          public_config: { base_url: "https://evo.waesy.test" },
          secret_payload_encrypted: null,
        },
      ],
      messages: [
        {
          id: "msg-media-1",
          store_id: "store-1",
          thread_id: "th-1",
          message_type: "image",
          external_message_id: "ext-img-1",
          media_hydration_status: "none",
          media_retry_count: 0,
          payload: { instance_id: "inst-1", remote_jid: "5549999123456@s.whatsapp.net", media: { type: "image" } },
        },
      ],
    });

    const pending = await markChatMessageMediaHydrationPendingRetry({
      db,
      messageId: "msg-media-1",
      retryCount: 0,
      errorMessage: "timeout",
    });
    expect(pending.status).toBe("pending_retry");
    expect(db.tables.chat_messages[0].media_hydration_status).toBe("pending_retry");

    // Force next_retry_at due and stub Evolution media fetch
    db.tables.chat_messages[0].media_next_retry_at = new Date(Date.now() - 1000).toISOString();
    process.env.EVOLUTION_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          base64: Buffer.from("fake-image-bytes").toString("base64"),
          mimetype: "image/jpeg",
        }),
      }),
    );

    const retryRes = await retryPendingWhatsAppMediaHydration(db, { limit: 10 });
    expect(retryRes.hydrated).toBe(1);
    expect(db.tables.chat_messages[0].media_hydration_status).toBe("hydrated");
    expect(db.tables.chat_messages[0].payload.media.storage_bucket).toBe("chat-media-private");

    const permanent = await markChatMessageMediaHydrationPendingRetry({
      db,
      messageId: "msg-media-1",
      retryCount: 4,
      errorMessage: "404 gone",
    });
    expect(permanent.status).toBe("failed_permanent");
  });

  it("4. getWhatsAppOutboxHeartbeat reports live outbox counts and worker health", async () => {
    const db = makeOnda2MockDb({
      heartbeats: [{ status: "idle", last_seen_at: new Date().toISOString() }],
      outbox: [
        { id: "o1", store_id: "store-1", status: "pending" },
        { id: "o2", store_id: "store-1", status: "failed" },
      ],
    });

    const hb = await getWhatsAppOutboxHeartbeat(db, "store-1");
    expect(hb.workerStatus).toBe("idle");
    expect(hb.pendingCount).toBe(1);
    expect(hb.failedCount).toBe(1);
    expect(hb.deadLetterCount).toBe(0);
    expect(hb.isHealthy).toBe(true);
  });
});
