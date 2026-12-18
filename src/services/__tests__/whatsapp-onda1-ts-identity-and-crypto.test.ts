import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "99999999-9999-4999-8999-999999999999";

const dbRef: { current: any } = { current: null };

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => dbRef.current,
  getAnonServerClient: () => dbRef.current,
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: vi.fn(async () => ({
    id: STAFF_ID,
    role: "owner",
    store_id: STORE_ID,
    memberships: [{ store_id: STORE_ID, role: "owner" }],
  })),
  assertStoreAccess: vi.fn(() => true),
  assertManagerAccess: vi.fn(() => true),
  STAFF_ROLES: ["owner", "admin", "manager", "seller", "support"],
  MANAGER_ROLES: ["owner", "admin", "manager"],
}));

import { encryptConversationMessageForThread } from "@/lib/conversation-crypto.server";
import { getChatMessages } from "@/services/chat.functions";
import { claimWhatsAppLead, listWhatsAppLeads } from "@/services/crm.functions";
import { upsertCanonicalChatThreadSafe } from "@/services/whatsapp-thread-canonical.server";
import { mergeDuplicateChatThreadsSafe } from "@/services/whatsapp-thread-merge.server";

function createContractDb(seed?: {
  threads?: any[];
  messages?: any[];
  keys?: any[];
  leads_crm?: any[];
  whatsapp_leads?: any[];
  rpcHandler?: (fn: string, params: any) => Promise<any>;
}) {
  const tables: Record<string, any[]> = {
    chat_threads: [...(seed?.threads || [])],
    chat_messages: [...(seed?.messages || [])],
    chat_conversation_keys: [...(seed?.keys || [])],
    whatsapp_outbox: [],
    whatsapp_scheduled_messages: [],
    leads_crm: [...(seed?.leads_crm || [])],
    whatsapp_leads: [...(seed?.whatsapp_leads || [])],
  };
  const mutations: Array<{ table: string; op: string; payload?: any }> = [];
  const rpcCalls: Array<{ fn: string; params: any }> = [];
  let seqCounter = 1;

  const makeBuilder = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    let action: "select" | "insert" | "update" | "delete" = "select";
    let payload: any = null;
    let limitN: number | null = null;
    let orderCol: string | null = null;
    let orderAsc = true;

    const getList = () => {
      if (!tables[table]) tables[table] = [];
      return tables[table];
    };

    const exec = async () => {
      const list = getList();
      if (action === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = items.map((item) => {
          const row = {
            id: item.id || `00000000-0000-4000-8000-${String(seqCounter++).padStart(12, "0")}`,
            ...item,
          };
          list.push(row);
          return row;
        });
        mutations.push({ table, op: "insert", payload });
        return { data: Array.isArray(payload) ? inserted : inserted[0], error: null };
      }
      if (action === "update") {
        const updated: any[] = [];
        for (const r of list) {
          if (filters.every((f) => f(r))) {
            Object.assign(r, payload);
            updated.push(r);
          }
        }
        mutations.push({ table, op: "update", payload });
        return { data: updated, error: null };
      }
      if (action === "delete") {
        const matched = list.filter((r) => filters.every((f) => f(r)));
        const ids = new Set(matched.map((r) => r.id));
        tables[table] = list.filter((r) => !ids.has(r.id));
        mutations.push({ table, op: "delete" });
        return { data: matched, error: null };
      }
      let out = list.filter((r) => filters.every((f) => f(r)));
      if (orderCol) {
        const col = orderCol;
        out = [...out].sort((a, b) => {
          const av = String(a?.[col] ?? "");
          const bv = String(b?.[col] ?? "");
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitN !== null) out = out.slice(0, limitN);
      return { data: out, error: null };
    };

    const chain: any = {
      select: () => chain,
      insert: (p: any) => {
        action = "insert";
        payload = p;
        return chain;
      },
      update: (p: any) => {
        action = "update";
        payload = p;
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return chain;
      },
      not: (col: string, op: string, val: any) => {
        if (op === "in" && typeof val === "string") {
          const items = val
            .replace(/^\(|\)$/g, "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const set = new Set(items);
          filters.push((r) => !set.has(String(r[col] ?? "")));
        } else if (op === "is" && val === null) {
          filters.push((r) => r[col] != null);
        } else {
          filters.push((r) => r[col] !== val);
        }
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return chain;
      },
      filter: (colExpr: string, op: string, val: any) => {
        if (colExpr.includes("->>") && op === "eq") {
          const [col, key] = colExpr.split("->>");
          filters.push((r) => String(r?.[col]?.[key] ?? "") === String(val));
        }
        return chain;
      },
      or: () => chain,
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return chain;
      },
      limit: (n: number) => {
        limitN = n;
        return chain;
      },
      maybeSingle: async () => {
        const res = await exec();
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return { data: row, error: res.error };
      },
      single: async () => {
        const res = await exec();
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return { data: row, error: res.error };
      },
      then: (res: any, rej: any) => exec().then(res, rej),
    };
    return chain;
  };

  return {
    tables,
    mutations,
    rpcCalls,
    from: (t: string) => makeBuilder(t),
    rpc: async (fn: string, params: any) => {
      rpcCalls.push({ fn, params });
      if (seed?.rpcHandler) return seed.rpcHandler(fn, params);
      return { data: null, error: { code: "42883", message: "rpc unavailable" } };
    },
  };
}

describe("Onda 1 Track B — Crypto AAD, Multi-hop Merge, Canonical Thread & Legacy Write Removal", () => {
  beforeEach(() => {
    process.env.VAULT_MASTER_KEY = "waesy-onda1-test-master-key-32-chars!!";
  });

  it("1. mergeDuplicateChatThreadsSafe preserves crypto_aad_thread_id across multi-hop merges (A -> B -> C) and keeps orphan DEKs", async () => {
    const THREAD_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const THREAD_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const THREAD_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const db = createContractDb({
      threads: [
        { id: THREAD_A, store_id: STORE_ID, status: "open", metadata: {} },
        { id: THREAD_B, store_id: STORE_ID, status: "open", metadata: {} },
        { id: THREAD_C, store_id: STORE_ID, status: "open", metadata: {} },
      ],
    });
    dbRef.current = db;

    const cipherA = await encryptConversationMessageForThread(STORE_ID, THREAD_A, "msg origem A");
    const cipherB = await encryptConversationMessageForThread(STORE_ID, THREAD_B, "msg origem B");
    db.tables.chat_messages.push(
      { id: "msg-a", store_id: STORE_ID, thread_id: THREAD_A, message: cipherA, is_encrypted: true, encryption_version: 2, payload: {}, ingested_seq: 1, created_at: "2026-12-01T10:00:00.000Z" },
      { id: "msg-b", store_id: STORE_ID, thread_id: THREAD_B, message: cipherB, is_encrypted: true, encryption_version: 2, payload: {}, ingested_seq: 2, created_at: "2026-12-01T10:01:00.000Z" },
    );

    const hop1 = await mergeDuplicateChatThreadsSafe(db, THREAD_B, THREAD_A);
    expect(hop1).toEqual({ merged: true, method: "fallback" });
    expect(db.tables.chat_messages.find((m) => m.id === "msg-a")?.crypto_aad_thread_id).toBe(THREAD_A);

    const hop2 = await mergeDuplicateChatThreadsSafe(db, THREAD_C, THREAD_B);
    expect(hop2).toEqual({ merged: true, method: "fallback" });
    expect(db.tables.chat_messages.find((m) => m.id === "msg-a")?.crypto_aad_thread_id).toBe(THREAD_A);
    expect(db.tables.chat_messages.find((m) => m.id === "msg-b")?.crypto_aad_thread_id).toBe(THREAD_B);
    expect(db.tables.chat_conversation_keys.some((k) => k.thread_id === THREAD_A)).toBe(true);
    expect(db.tables.chat_conversation_keys.some((k) => k.thread_id === THREAD_B)).toBe(true);

    const readRes = await getChatMessages({ data: { threadId: THREAD_C } });
    expect(readRes.messages.map((m: any) => m.message)).toEqual(["msg origem A", "msg origem B"]);
    // Ciphertext in DB is NEVER overwritten with plaintext
    expect(db.tables.chat_messages.find((m) => m.id === "msg-a")?.message).toBe(cipherA);
    expect(db.tables.chat_messages.find((m) => m.id === "msg-b")?.message).toBe(cipherB);
  });

  it("2. getChatMessages never overwrites corrupted/unreadable waesy-msg:v2: ciphertext with '[Mensagem]' in DB", async () => {
    const THREAD_X = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const brokenCipher = "waesy-msg:v2:99:invalidiv:invalidtag:invalidcipher";
    const db = createContractDb({
      threads: [
        {
          id: THREAD_X,
          store_id: STORE_ID,
          context_type: "whatsapp",
          thread_type: "store",
          status: "open",
          metadata: { history_bootstrap_done: true },
        },
      ],
      messages: [
        {
          id: "msg-broken",
          store_id: STORE_ID,
          thread_id: THREAD_X,
          message: brokenCipher,
          message_type: "text",
          is_encrypted: true,
          encryption_version: 2,
          payload: {},
          attachments: [],
          created_at: "2026-12-01T10:00:00.000Z",
        },
      ],
    });
    dbRef.current = db;

    const res = await getChatMessages({ data: { threadId: THREAD_X } });
    expect(res.messages[0]?.message).toBe("[Mensagem]");
    expect((res.messages[0] as any)?.decryption_failed).toBe(true);
    expect(db.tables.chat_messages[0]?.message).toBe(brokenCipher);
    expect(db.mutations.filter((m) => m.table === "chat_messages" && m.op === "update")).toHaveLength(0);
  });

  it("3. upsertCanonicalChatThreadSafe uses RPC when available and JS fallback when RPC is missing", async () => {
    const rpcThreadId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const rpcDb = createContractDb({
      threads: [{ id: rpcThreadId, store_id: STORE_ID, status: "open", canonical_key: `${STORE_ID}|dm|5549999123456` }],
      rpcHandler: async (fn) => {
        if (fn === "upsert_canonical_chat_thread") {
          return {
            data: {
              thread_id: rpcThreadId,
              crm_customer_id: "cust-1",
              canonical_key: `${STORE_ID}|dm|5549999123456`,
              created: false,
            },
            error: null,
          };
        }
        return { data: null, error: { code: "42883", message: "missing" } };
      },
    });

    const rpcResult = await upsertCanonicalChatThreadSafe(rpcDb, {
      storeId: STORE_ID,
      channel: "whatsapp",
      phoneRaw: "554999123456",
      contactName: "Maria",
    });
    expect(rpcResult.method).toBe("rpc");
    expect(rpcResult.thread_id).toBe(rpcThreadId);
    expect(rpcDb.rpcCalls[0]?.fn).toBe("upsert_canonical_chat_thread");

    const fallbackDb = createContractDb();
    const fb1 = await upsertCanonicalChatThreadSafe(fallbackDb, {
      storeId: STORE_ID,
      channel: "whatsapp",
      externalChatId: "12345@lid",
      lid: "12345@lid",
      contactName: "Contato LID",
    });
    expect(fb1.method).toBe("fallback");
    expect(fb1.created).toBe(true);
    expect(fb1.thread?.primary_phone_e164).toBeNull();
  });

  it("4. claimWhatsAppLead writes canonically to leads_crm (zero writes to whatsapp_leads) while listWhatsAppLeads remains SELECT-only", async () => {
    const LEAD_ID = "12121212-1212-4121-8121-121212121212";
    const db = createContractDb({
      leads_crm: [
        { id: LEAD_ID, store_id: STORE_ID, status: "new", assigned_to: null, owner_id: null },
      ],
      whatsapp_leads: [
        { id: LEAD_ID, store_id: STORE_ID, name: "Lead Legado", phone: "+5549999123456", status: "new" },
      ],
    });
    dbRef.current = db;

    const listed = await listWhatsAppLeads({ data: { status: "all" } });
    expect(listed).toHaveLength(1);

    const claimed = await claimWhatsAppLead({ data: { leadId: LEAD_ID } });
    expect(claimed?.assigned_to).toBe(STAFF_ID);
    expect(claimed?.owner_id).toBe(STAFF_ID);
    expect(claimed?.status).toBe("contacted");

    const legacyWrites = db.mutations.filter((m) => m.table === "whatsapp_leads");
    expect(legacyWrites).toHaveLength(0);
    const canonicalUpdates = db.mutations.filter((m) => m.table === "leads_crm" && m.op === "update");
    expect(canonicalUpdates).toHaveLength(1);
  });
});
