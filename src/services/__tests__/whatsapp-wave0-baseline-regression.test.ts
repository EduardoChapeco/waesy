import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const activeDbRef: { current: any } = { current: null };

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

vi.mock("@/lib/supabase", () => ({
  getServerClient: vi.fn(() => activeDbRef.current),
  getAnonServerClient: vi.fn(() => activeDbRef.current),
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@/services/whatsapp-outbox.worker", () => ({
  runWhatsAppOutboxWorker: vi.fn(async () => ({ processed: 0 })),
}));

const aiCallSpy = vi.fn(async () => ({
  content: JSON.stringify({
    suggestedReply: "Posso te ajudar com seu pacote! Para quantas pessoas?",
    buyerIntent: "hot",
    sdrScore: 88,
    detectedObjections: [],
    recommendedNextStep: "Confirmar datas e viajantes",
    catalogMatchTitle: "Pacote Gramado",
    confidence: 0.91,
    fsmState: "discovery",
    slots: { destination: "Gramado" },
  }),
  provider: "openai",
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: aiCallSpy,
  getAllActiveKeysForProvider: vi.fn(async () => [{ rawKey: "sk-vitest-key" }]),
  getNextActiveKey: vi.fn(async () => ({ rawKey: "sk-vitest-key" })),
}));

import { getAnonServerClient, getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import { encryptConversationMessageForThread } from "@/lib/conversation-crypto.server";
import { mergeDuplicateChatThreadsSafe } from "@/services/whatsapp-thread-merge.server";
import { getChatMessages, startStaffWhatsAppThread } from "@/services/chat.functions";
import { persistInboundMessage } from "@/services/whatsapp-provider-webhook.server";
import { dispatchWhatsAppInboundFlows } from "@/services/whatsapp-automation-runtime.server";
import {
  clearAllChatClientCache,
  getCachedThreadMessages,
  getLatestMessageCursor,
  setCachedThreadMessages,
} from "@/lib/chat-client-cache";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "99999999-9999-4999-8999-999999999999";

type TableName =
  | "stores"
  | "chat_threads"
  | "chat_messages"
  | "chat_conversation_keys"
  | "chat_thread_identities"
  | "customers_crm"
  | "contact_channel_aliases"
  | "leads_crm"
  | "whatsapp_channel_instances"
  | "whatsapp_contact_identities"
  | "whatsapp_provider_webhook_events"
  | "whatsapp_outbox"
  | "whatsapp_scheduled_messages"
  | "whatsapp_instance_member_permissions"
  | "store_workflows"
  | "store_knowledge_documents"
  | "store_knowledge_chunks"
  | "ai_conversation_sessions"
  | "ai_message_debounce_buffers"
  | "ai_decision_traces"
  | "whatsapp_smart_templates"
  | "crm_cadence_enrollments"
  | "copilot_semantic_memory"
  | "travel_quotes"
  | "quotes"
  | "products"
  | "orders"
  | "notifications"
  | "chat_departments"
  | "store_members";

function readCol(row: Record<string, any>, col: string): any {
  if (col.includes("->>")) {
    const [jsonCol, key] = col.split("->>");
    const container = row?.[jsonCol];
    if (container && typeof container === "object") {
      return container[key];
    }
    return undefined;
  }
  return row?.[col];
}

function splitTopLevelCommas(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function matchesOrClause(row: Record<string, any>, clause: string): boolean {
  const eqIdx = clause.indexOf(".eq.");
  if (eqIdx > 0) {
    const col = clause.slice(0, eqIdx);
    const val = clause.slice(eqIdx + 4);
    return String(readCol(row, col) ?? "") === val;
  }
  const isIdx = clause.indexOf(".is.");
  if (isIdx > 0) {
    const col = clause.slice(0, isIdx);
    const val = clause.slice(isIdx + 4);
    if (val === "null") return readCol(row, col) == null;
  }
  return false;
}

function createInMemorySupabaseDb(seed?: Partial<Record<TableName, any[]>>) {
  let seqCounter = 1000;
  let idCounter = 1;
  const nextUuid = () => {
    const hex = (idCounter++).toString(16).padStart(12, "0");
    return `00000000-0000-4000-8000-${hex}`;
  };

  const tables: Record<string, any[]> = {
    stores: [],
    chat_threads: [],
    chat_messages: [],
    chat_conversation_keys: [],
    chat_thread_identities: [],
    customers_crm: [],
    contact_channel_aliases: [],
    leads_crm: [],
    whatsapp_channel_instances: [],
    whatsapp_contact_identities: [],
    whatsapp_provider_webhook_events: [],
    whatsapp_outbox: [],
    whatsapp_scheduled_messages: [],
    whatsapp_instance_member_permissions: [],
    store_workflows: [],
    store_knowledge_documents: [],
    store_knowledge_chunks: [],
    ai_conversation_sessions: [],
    ai_message_debounce_buffers: [],
    ai_decision_traces: [],
    whatsapp_smart_templates: [],
    crm_cadence_enrollments: [],
    copilot_semantic_memory: [],
    travel_quotes: [],
    quotes: [],
    products: [],
    orders: [],
    notifications: [],
    chat_departments: [],
    store_members: [],
  };

  if (seed) {
    for (const [k, rows] of Object.entries(seed)) {
      if (Array.isArray(rows)) {
        tables[k] = rows.map((r) => ({ ...r }));
      }
    }
  }

  const rpcCalls: Array<{ fn: string; params: Record<string, any> }> = [];

  function ensureTable(name: string): any[] {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  }

  function makeBuilder(tableName: string) {
    const filters: Array<(row: Record<string, any>) => boolean> = [];
    let orderSpec: { col: string; ascending: boolean } | null = null;
    let limitCount: number | null = null;
    let mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payloadData: any = null;
    let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | undefined;
    let expectSingle = false;
    let expectMaybeSingle = false;
    let returnRowsAfterMutation = false;

    const execute = async (): Promise<{ data: any; error: any; count?: number }> => {
      const table = ensureTable(tableName);

      if (mode === "insert") {
        const rows = Array.isArray(payloadData) ? payloadData : [payloadData];
        const inserted: any[] = [];
        for (const item of rows) {
          const nowIso = new Date().toISOString();
          const row = {
            id: item.id || nextUuid(),
            created_at: item.created_at || nowIso,
            updated_at: item.updated_at || nowIso,
            ...(tableName === "chat_messages" && item.ingested_seq === undefined
              ? { ingested_seq: ++seqCounter }
              : {}),
            ...item,
          };

          if (tableName === "chat_messages" && row.external_message_id) {
            const dup = table.find(
              (r) => r.thread_id === row.thread_id && r.external_message_id === row.external_message_id,
            );
            if (dup) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
            }
          }

          if (tableName === "chat_threads" && row.canonical_key) {
            const dup = table.find((r) => r.canonical_key && r.canonical_key === row.canonical_key);
            if (dup) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint canonical_key" } };
            }
          }

          table.push(row);
          inserted.push({ ...row });
        }

        if (expectSingle) {
          return { data: inserted[0] ?? null, error: null };
        }
        if (expectMaybeSingle) {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: returnRowsAfterMutation ? inserted : inserted, error: null };
      }

      if (mode === "upsert") {
        const rows = Array.isArray(payloadData) ? payloadData : [payloadData];
        const conflictCols = upsertOpts?.onConflict
          ? upsertOpts.onConflict.split(",").map((s) => s.trim()).filter(Boolean)
          : ["id"];
        const outRows: any[] = [];

        for (const item of rows) {
          const existingIdx = table.findIndex((existing) =>
            conflictCols.every((col) => existing[col] !== undefined && existing[col] === item[col]),
          );
          if (existingIdx >= 0) {
            if (upsertOpts?.ignoreDuplicates) {
              continue;
            }
            table[existingIdx] = {
              ...table[existingIdx],
              ...item,
              updated_at: item.updated_at || new Date().toISOString(),
            };
            outRows.push({ ...table[existingIdx] });
          } else {
            const nowIso = new Date().toISOString();
            const created = {
              id: item.id || nextUuid(),
              created_at: item.created_at || nowIso,
              updated_at: item.updated_at || nowIso,
              ...(tableName === "whatsapp_provider_webhook_events" && !item.processing_status
                ? { processing_status: "pending" }
                : {}),
              ...item,
            };
            table.push(created);
            outRows.push({ ...created });
          }
        }

        if (expectSingle) {
          return {
            data: outRows[0] ?? null,
            error: outRows[0] ? null : { code: "PGRST116", message: "No rows returned" },
          };
        }
        if (expectMaybeSingle) {
          return { data: outRows[0] ?? null, error: null };
        }
        return { data: outRows, error: null };
      }

      if (mode === "update") {
        const updated: any[] = [];
        for (let i = 0; i < table.length; i++) {
          if (filters.every((fn) => fn(table[i]))) {
            table[i] = { ...table[i], ...payloadData };
            updated.push({ ...table[i] });
          }
        }
        if (expectSingle) {
          return {
            data: updated[0] ?? null,
            error: updated[0] ? null : { code: "PGRST116", message: "No rows updated" },
          };
        }
        if (expectMaybeSingle) {
          return { data: updated[0] ?? null, error: null };
        }
        return { data: updated, error: null };
      }

      if (mode === "delete") {
        const remaining: any[] = [];
        const deleted: any[] = [];
        for (const row of table) {
          if (filters.every((fn) => fn(row))) {
            deleted.push({ ...row });
          } else {
            remaining.push(row);
          }
        }
        tables[tableName] = remaining;
        return { data: deleted, error: null };
      }

      // mode === "select"
      let rows = table.filter((row) => filters.every((fn) => fn(row))).map((r) => ({ ...r }));
      if (orderSpec) {
        const { col, ascending } = orderSpec;
        rows.sort((a, b) => {
          const av = readCol(a, col);
          const bv = readCol(b, col);
          if (av === bv) return 0;
          if (av == null) return ascending ? -1 : 1;
          if (bv == null) return ascending ? 1 : -1;
          if (typeof av === "number" && typeof bv === "number") {
            return ascending ? av - bv : bv - av;
          }
          return ascending
            ? String(av).localeCompare(String(bv))
            : String(bv).localeCompare(String(av));
        });
      }
      if (typeof limitCount === "number") {
        rows = rows.slice(0, limitCount);
      }
      if (expectSingle) {
        return {
          data: rows[0] ?? null,
          error: rows[0] ? null : { code: "PGRST116", message: "Row not found" },
        };
      }
      if (expectMaybeSingle) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null, count: rows.length };
    };

    const builder: any = {
      select: (_cols?: string) => {
        if (mode !== "select") {
          returnRowsAfterMutation = true;
        }
        return builder;
      },
      insert: (data: any) => {
        mode = "insert";
        payloadData = data;
        return builder;
      },
      update: (data: any) => {
        mode = "update";
        payloadData = data;
        return builder;
      },
      upsert: (data: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) => {
        mode = "upsert";
        payloadData = data;
        upsertOpts = opts;
        return builder;
      },
      delete: () => {
        mode = "delete";
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((row) => readCol(row, col) === val);
        return builder;
      },
      neq: (col: string, val: any) => {
        filters.push((row) => readCol(row, col) !== val);
        return builder;
      },
      gt: (col: string, val: any) => {
        filters.push((row) => {
          const rv = readCol(row, col);
          if (rv == null || val == null) return false;
          if (typeof rv === "number" && typeof val === "number") return rv > val;
          return String(rv) > String(val);
        });
        return builder;
      },
      gte: (col: string, val: any) => {
        filters.push((row) => {
          const rv = readCol(row, col);
          if (rv == null || val == null) return false;
          if (typeof rv === "number" && typeof val === "number") return rv >= val;
          return String(rv) >= String(val);
        });
        return builder;
      },
      lt: (col: string, val: any) => {
        filters.push((row) => {
          const rv = readCol(row, col);
          if (rv == null || val == null) return false;
          if (typeof rv === "number" && typeof val === "number") return rv < val;
          return String(rv) < String(val);
        });
        return builder;
      },
      lte: (col: string, val: any) => {
        filters.push((row) => {
          const rv = readCol(row, col);
          if (rv == null || val == null) return false;
          if (typeof rv === "number" && typeof val === "number") return rv <= val;
          return String(rv) <= String(val);
        });
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(Array.isArray(vals) ? vals : []);
        filters.push((row) => set.has(readCol(row, col)));
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((row) => (val === null ? readCol(row, col) == null : readCol(row, col) === val));
        return builder;
      },
      not: (col: string, op: string, val: any) => {
        if (op === "is" && val === null) {
          filters.push((row) => readCol(row, col) != null);
        } else if (op === "in") {
          const list = Array.isArray(val)
            ? val
            : String(val)
                .replace(/^\(|\)$/g, "")
                .split(",")
                .map((s) => s.trim().replace(/^"|"$/g, ""));
          const set = new Set(list);
          filters.push((row) => !set.has(String(readCol(row, col) ?? "")));
        } else if (op === "eq") {
          filters.push((row) => readCol(row, col) !== val);
        }
        return builder;
      },
      ilike: (col: string, pattern: string) => {
        const escaped = String(pattern)
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*")
          .replace(/_/g, ".");
        const rx = new RegExp(`^${escaped}$`, "i");
        filters.push((row) => rx.test(String(readCol(row, col) ?? "")));
        return builder;
      },
      or: (expr: string) => {
        const clauses = splitTopLevelCommas(expr);
        filters.push((row) => clauses.some((clause) => matchesOrClause(row, clause)));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderSpec = { col, ascending: opts?.ascending !== false };
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      single: () => {
        expectSingle = true;
        return builder;
      },
      maybeSingle: () => {
        expectMaybeSingle = true;
        return builder;
      },
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
      catch: (reject: any) => Promise.resolve(execute()).catch(reject),
    };

    return builder;
  }

  return {
    tables,
    rpcCalls,
    from: (tableName: string) => makeBuilder(tableName),
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.local.test/${path}?token=signed` },
          error: null,
        }),
        upload: async (path: string) => ({ data: { path }, error: null }),
      }),
    },
    rpc: async (fn: string, params: Record<string, any> = {}) => {
      rpcCalls.push({ fn, params });
      if (fn === "upsert_canonical_chat_thread") {
        const storeId = String(params.p_store_id || STORE_ID);
        const channel = String(params.p_channel || "whatsapp");
        const rawPhone = String(params.p_phone_raw || "");
        const rawDigits = rawPhone.replace(/\D/g, "");
        const brNormalized =
          rawDigits.startsWith("55") && rawDigits.length === 12
            ? `${rawDigits.slice(0, 4)}9${rawDigits.slice(4)}`
            : rawDigits;
        const canonicalPhone = brNormalized ? `+${brNormalized}` : null;
        const lid = params.p_lid ? String(params.p_lid) : null;
        const canonicalKey = brNormalized
          ? `${storeId}|dm|${brNormalized}`
          : `${storeId}|lid|${lid || params.p_external_chat_id}`;

        let customer = canonicalPhone
          ? tables.customers_crm.find(
              (c) => c.store_id === storeId && c.canonical_phone_e164 === canonicalPhone && !c.deleted_at,
            )
          : undefined;
        if (!customer && lid) {
          const alias = tables.contact_channel_aliases.find(
            (a) => a.store_id === storeId && a.alias_type === "whatsapp_lid" && a.alias_value === lid,
          );
          if (alias) {
            customer = tables.customers_crm.find((c) => c.id === alias.crm_customer_id);
          }
        }
        if (!customer) {
          customer = {
            id: nextUuid(),
            store_id: storeId,
            name: params.p_contact_name || canonicalPhone || lid || "Contato",
            phone: canonicalPhone,
            canonical_phone_e164: canonicalPhone,
            deleted_at: null,
          };
          tables.customers_crm.push(customer);
        } else if (canonicalPhone && !customer.canonical_phone_e164) {
          customer.canonical_phone_e164 = canonicalPhone;
          customer.phone = canonicalPhone;
        }

        if (canonicalPhone) {
          const hasPhoneAlias = tables.contact_channel_aliases.some(
            (a) => a.store_id === storeId && a.alias_type === "phone_e164" && a.alias_value === canonicalPhone,
          );
          if (!hasPhoneAlias) {
            tables.contact_channel_aliases.push({
              id: nextUuid(),
              store_id: storeId,
              crm_customer_id: customer.id,
              channel,
              alias_type: "phone_e164",
              alias_value: canonicalPhone,
            });
          }
        }
        if (lid) {
          const hasLidAlias = tables.contact_channel_aliases.some(
            (a) => a.store_id === storeId && a.alias_type === "whatsapp_lid" && a.alias_value === lid,
          );
          if (!hasLidAlias) {
            tables.contact_channel_aliases.push({
              id: nextUuid(),
              store_id: storeId,
              crm_customer_id: customer.id,
              channel,
              alias_type: "whatsapp_lid",
              alias_value: lid,
            });
          }
        }

        let thread = tables.chat_threads.find(
          (t) =>
            t.store_id === storeId &&
            t.status !== "archived" &&
            (t.canonical_key === canonicalKey ||
              (canonicalPhone && t.primary_phone_e164 === canonicalPhone) ||
              (lid && t.metadata?.whatsapp_lid === lid)),
        );
        let created = false;
        if (!thread) {
          created = true;
          thread = {
            id: nextUuid(),
            store_id: storeId,
            crm_customer_id: customer.id,
            customer_id: customer.id,
            canonical_key: canonicalKey,
            primary_phone_e164: canonicalPhone,
            entity_id: canonicalPhone || lid || params.p_external_chat_id,
            guest_name: params.p_contact_name || canonicalPhone || "Contato",
            status: "open",
            context_type: "whatsapp",
            thread_type: "store",
            metadata: {
              ...(params.p_metadata || {}),
              ...(lid ? { whatsapp_lid: lid } : {}),
            },
          };
          tables.chat_threads.push(thread);
        } else {
          thread.canonical_key = canonicalKey;
          thread.crm_customer_id = customer.id;
          thread.customer_id = customer.id;
          if (canonicalPhone) thread.primary_phone_e164 = canonicalPhone;
          if (lid) thread.metadata = { ...(thread.metadata || {}), whatsapp_lid: lid };
        }

        return {
          data: {
            thread_id: thread.id,
            crm_customer_id: customer.id,
            canonical_key: canonicalKey,
            created,
          },
          error: null,
        };
      }
      return { data: null, error: { code: "42883", message: `RPC ${fn} not implemented in mock` } };
    },
  };
}

describe("Onda 0 — Baseline Regressions (R1, R2, R4, R5)", () => {
  beforeEach(() => {
    process.env.VAULT_MASTER_KEY = "waesy-vitest-only-not-for-production-2026-10-06";
    aiCallSpy.mockClear();
    clearAllChatClientCache();
    vi.mocked(getServerClient).mockImplementation(() => activeDbRef.current);
    vi.mocked(getAnonServerClient).mockImplementation(() => activeDbRef.current);
    vi.mocked(getServerIdentity).mockResolvedValue({
      id: STAFF_ID,
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    } as any);
    vi.mocked(assertStoreAccess).mockImplementation(() => undefined as any);
  });

  afterEach(() => {
    clearAllChatClientCache();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as any).__waesyBurstLocks;
  });

  it("1. [R1] preserves GCM v2 message legibility after thread merge and never overwrites ciphertext with '[Mensagem]'", async () => {
    const THREAD_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const THREAD_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const MSG_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const plaintext = "Confirmando pacote para Gramado com 2 adultos por R$ 4.890,00";

    const db = createInMemorySupabaseDb({
      chat_threads: [
        {
          id: THREAD_A,
          store_id: STORE_ID,
          context_type: "whatsapp",
          thread_type: "store",
          status: "open",
          entity_id: "198273645561234@lid",
          guest_name: "Lead Origem LID",
          metadata: { history_bootstrap_done: true, whatsapp_lid: "198273645561234@lid" },
          created_at: "2026-12-01T10:00:00.000Z",
          updated_at: "2026-12-01T10:00:00.000Z",
        },
        {
          id: THREAD_B,
          store_id: STORE_ID,
          context_type: "whatsapp",
          thread_type: "store",
          status: "open",
          entity_id: "+5549999123456",
          primary_phone_e164: "+5549999123456",
          guest_name: "Cliente Confirmado",
          metadata: { history_bootstrap_done: true },
          created_at: "2026-12-01T10:05:00.000Z",
          updated_at: "2026-12-01T10:05:00.000Z",
        },
      ],
    });
    activeDbRef.current = db;

    const ciphertext = await encryptConversationMessageForThread(STORE_ID, THREAD_A, plaintext);
    expect(ciphertext.startsWith("waesy-msg:v2:")).toBe(true);

    db.tables.chat_messages.push({
      id: MSG_ID,
      store_id: STORE_ID,
      thread_id: THREAD_A,
      ingested_seq: 1,
      message: ciphertext,
      message_type: "text",
      is_staff_reply: false,
      is_encrypted: true,
      encryption_version: 2,
      payload: {},
      attachments: [],
      delivery_status: "delivered",
      created_at: "2026-12-01T10:01:00.000Z",
    });

    const mergeResult = await mergeDuplicateChatThreadsSafe(db, THREAD_B, THREAD_A);
    expect(mergeResult.merged).toBe(true);

    const res = await getChatMessages({ data: { threadId: THREAD_B } });
    const persistedRow = db.tables.chat_messages.find((m) => m.id === MSG_ID);

    expect(res.messages[0]?.message).toBe(plaintext);
    expect(persistedRow?.message).toMatch(/^waesy-msg:v2:/);
    expect(persistedRow?.message).not.toBe("[Mensagem]");
  });

  it("2. [R1/R4] incremental cursor does not skip message 503 when created_at has negative clock skew (-10s)", async () => {
    const THREAD_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const t0 = "2026-12-01T12:00:10.000Z";
    const tSkewed = "2026-12-01T12:00:00.000Z";

    const msg502 = {
      id: "msg-502",
      store_id: STORE_ID,
      thread_id: THREAD_ID,
      ingested_seq: 502,
      message: "Mensagem anterior 502",
      message_type: "text",
      is_staff_reply: false,
      is_encrypted: false,
      payload: {},
      attachments: [],
      delivery_status: "delivered",
      created_at: t0,
    };
    const msg503 = {
      id: "msg-503",
      store_id: STORE_ID,
      thread_id: THREAD_ID,
      ingested_seq: 503,
      message: "Mensagem 503 com clock skew -10s",
      message_type: "text",
      is_staff_reply: false,
      is_encrypted: false,
      payload: {},
      attachments: [],
      delivery_status: "delivered",
      created_at: tSkewed,
    };

    const db = createInMemorySupabaseDb({
      chat_threads: [
        {
          id: THREAD_ID,
          store_id: STORE_ID,
          context_type: "whatsapp",
          thread_type: "store",
          status: "open",
          entity_id: "+5549999123456",
          metadata: { history_bootstrap_done: true },
        },
      ],
      chat_messages: [msg502, msg503],
    });
    activeDbRef.current = db;

    const afterCreatedAt = getLatestMessageCursor([msg502]);
    expect(afterCreatedAt).toBe(t0);

    const res = await getChatMessages({
      data: {
        threadId: THREAD_ID,
        afterSeq: 502,
        afterCreatedAt,
      } as any,
    });

    expect(res.messages.map((m: any) => m.id)).toEqual(["msg-503"]);
  });

  it("3. [R2] concurrent @lid + E.164/9th-digit inbound and staff start route through upsert_canonical_chat_thread into 1 thread and 1 customers_crm", async () => {
    const INST_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const db = createInMemorySupabaseDb({
      stores: [{ id: STORE_ID, name: "Loja Waesy Teste", settings: {} }],
      whatsapp_channel_instances: [
        {
          id: INST_ID,
          store_id: STORE_ID,
          provider: "wasender_api",
          instance_key: "inst-test",
          is_active: true,
          is_default: true,
          public_config: {},
        },
      ],
    });
    activeDbRef.current = db;

    const instanceRow = db.tables.whatsapp_channel_instances[0];
    const lidJid = "198273645561234@lid";

    await Promise.all([
      persistInboundMessage(
        db as any,
        "wasender_api",
        instanceRow,
        { event: "messages.upsert", data: { key: { remoteJid: lidJid } } },
        {
          externalMessageId: "wamid-lid-1",
          externalUserId: lidJid,
          lidJid,
          phone: null,
          pushName: "Cliente LID",
          text: "Oi via LID",
          messageType: "text",
          attachments: [],
          media: null,
          fromMe: false,
          occurredAt: "2026-12-01T13:00:00.000Z",
          payload: {},
        } as any,
      ),
      persistInboundMessage(
        db as any,
        "wasender_api",
        instanceRow,
        { event: "messages.upsert", data: { key: { remoteJid: "554999123456@s.whatsapp.net" } } },
        {
          externalMessageId: "wamid-e164-2",
          externalUserId: "554999123456@s.whatsapp.net",
          lidJid,
          phone: "554999123456",
          pushName: "Cliente Telefone",
          text: "Oi com 8 digitos",
          messageType: "text",
          attachments: [],
          media: null,
          fromMe: false,
          occurredAt: "2026-12-01T13:00:01.000Z",
          payload: {},
        } as any,
      ),
      startStaffWhatsAppThread({
        data: {
          storeId: STORE_ID,
          phone: "+5549999123456",
          contactName: "Cliente 9o Digito",
          channelInstanceId: INST_ID,
        },
      }),
    ]);

    const activeThreads = db.tables.chat_threads.filter((t) => t.status !== "archived");
    const canonicalRpcCalls = db.rpcCalls.filter((c) => c.fn === "upsert_canonical_chat_thread");

    expect(activeThreads).toHaveLength(1);
    expect(canonicalRpcCalls.length).toBeGreaterThanOrEqual(3);
    expect(db.tables.customers_crm).toHaveLength(1);
  }, 20_000);

  it("4. [R4] rejects null/undefined storeId instead of caching under 'default' key in sessionStorage", () => {
    const storeMap = new Map<string, string>();
    const sessionStorageStub = {
      get length() {
        return storeMap.size;
      },
      key(index: number) {
        return Array.from(storeMap.keys())[index] ?? null;
      },
      getItem(key: string) {
        return storeMap.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        storeMap.set(key, value);
      },
      removeItem(key: string) {
        storeMap.delete(key);
      },
      clear() {
        storeMap.clear();
      },
    };
    vi.stubGlobal("window", { sessionStorage: sessionStorageStub });

    setCachedThreadMessages(null, "thread-1", [
      { id: "m1", message: "Msg isolada", created_at: "2026-12-01T14:00:00.000Z" },
    ]);

    const readBack = getCachedThreadMessages(undefined, "thread-1");
    const keys = Array.from(storeMap.keys());

    expect(readBack).toBeNull();
    expect(keys.some((k) => k.includes(":default:"))).toBe(false);
  });

  it("5. [R5] aggregates 3 burst messages across separate worker isolates into 1 AI turn and 1 outbox reply", async () => {
    // Pre-warm dynamic imports and stub external network fetch before enabling fake timers
    await import("@/lib/ai/niche-agent-engine");
    await import("@/services/whatsapp-ai-orchestrator.server");
    await import("@/services/whatsapp-media-intelligence.server");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({}),
        text: async () => "",
      })),
    );

    vi.useFakeTimers();

    const isolateLocks = new AsyncLocalStorage<Map<string, string>>();
    const fallbackLocks = new Map<string, string>();
    Object.defineProperty(globalThis, "__waesyBurstLocks", {
      configurable: true,
      get() {
        return isolateLocks.getStore() ?? fallbackLocks;
      },
      set() {
        // Ignore global overwrite so each isolate AsyncLocalStorage store remains isolated
      },
    });

    const INST_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const THREAD_ID = "12121212-1212-4121-8121-121212121212";
    const IDENT_ID = "34343434-3434-4343-8343-343434343434";

    const db = createInMemorySupabaseDb({
      stores: [
        {
          id: STORE_ID,
          name: "Agencia Waesy",
          primary_niche_id: "tourism",
          settings: {
            ai_automation_config: {
              mode: "autonomous",
              burst_debounce_ms: 3500,
              humanize_chunks: false,
            },
          },
        },
      ],
      chat_threads: [
        {
          id: THREAD_ID,
          store_id: STORE_ID,
          channel_instance_id: INST_ID,
          channel_identity_id: IDENT_ID,
          guest_name: "Viajante Rajada",
          primary_phone_e164: "+5549999123456",
          context_type: "whatsapp",
          thread_type: "store",
          status: "open",
          metadata: {
            handoff_mode: "ai_triage",
            ai_auto_reply_enabled: true,
          },
        },
      ],
      chat_messages: [
        {
          id: "burst-1",
          store_id: STORE_ID,
          thread_id: THREAD_ID,
          ingested_seq: 1,
          message: "Oi",
          message_type: "text",
          is_staff_reply: false,
          payload: {},
          attachments: [],
          created_at: "2026-12-01T15:00:00.000Z",
        },
        {
          id: "burst-2",
          store_id: STORE_ID,
          thread_id: THREAD_ID,
          ingested_seq: 2,
          message: "Quero cotar",
          message_type: "text",
          is_staff_reply: false,
          payload: {},
          attachments: [],
          created_at: "2026-12-01T15:00:01.000Z",
        },
        {
          id: "burst-3",
          store_id: STORE_ID,
          thread_id: THREAD_ID,
          ingested_seq: 3,
          message: "Pacote para Gramado",
          message_type: "text",
          is_staff_reply: false,
          payload: {},
          attachments: [],
          created_at: "2026-12-01T15:00:02.000Z",
        },
      ],
    });
    activeDbRef.current = db;

    const burstInputs = [
      { eventId: "evt-b1", text: "Oi" },
      { eventId: "evt-b2", text: "Quero cotar" },
      { eventId: "evt-b3", text: "Pacote para Gramado" },
    ];

    let settled = false;
    const runsPromise = Promise.all(
      burstInputs.map((b) =>
        isolateLocks.run(new Map<string, string>(), () =>
          dispatchWhatsAppInboundFlows({
            storeId: STORE_ID,
            instanceId: INST_ID,
            provider: "evolution_api",
            threadId: THREAD_ID,
            identityId: IDENT_ID,
            phone: "+5549999123456",
            text: b.text,
            eventId: b.eventId,
            payload: { fromMe: false, pushName: "Viajante Rajada" },
          }),
        ),
      ),
    ).finally(() => {
      settled = true;
    });

    for (let step = 0; step < 25 && !settled; step++) {
      await vi.advanceTimersByTimeAsync(500);
    }
    await runsPromise;

    expect(aiCallSpy).toHaveBeenCalledTimes(1);
    expect(db.tables.whatsapp_outbox).toHaveLength(1);
  }, 20_000);
});
