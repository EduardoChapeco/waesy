import { describe, expect, it, vi } from "vitest";
import { computeWhatsAppThreadCanonicalKey } from "@/lib/whatsapp-canonical-phone";
import {
  computeInboxThreadDedupeKey,
  deduplicateInboxThreads,
  isValidEvolutionChatRemoteJid,
  normalizeWhatsAppGroupJidCanonical,
} from "@/lib/whatsapp-thread-dedupe";
import { patchThreadListOnThreadUpdate } from "@/lib/chat-thread-realtime";
import { mergeDuplicateChatThreadsSafe } from "@/services/whatsapp-thread-merge.server";
import {
  _listWhatsAppThreadsForLeadPicker,
  _openOrCreateWhatsAppThreadForLead,
} from "@/services/chat-quick-actions.functions";

const STORE_ID = "11111111-1111-4111-8111-111111111111";

describe("WhatsApp Chat & Group Deduplication End-to-End (DEC-591)", () => {
  it("normalizes WhatsApp groups (@g.us and bare 120363... digits) to the exact same canonical key", () => {
    const jidA = "120363401234567890@g.us";
    const bareDigits = "120363401234567890";

    expect(normalizeWhatsAppGroupJidCanonical(jidA)).toBe(jidA);
    expect(normalizeWhatsAppGroupJidCanonical(bareDigits)).toBe(jidA);
    expect(normalizeWhatsAppGroupJidCanonical(`+${bareDigits}`)).toBe(jidA);

    const keyFromJid = computeWhatsAppThreadCanonicalKey({
      storeId: STORE_ID,
      contextType: "whatsapp",
      threadType: "group",
      entityId: jidA,
      groupJid: "",
      whatsappJid: jidA,
      isGroup: true,
    });
    const keyFromBare = computeWhatsAppThreadCanonicalKey({
      storeId: STORE_ID,
      contextType: "whatsapp",
      threadType: "store",
      entityId: bareDigits,
    });
    expect(keyFromJid).toBe(`${STORE_ID}|group|${jidA}`);
    expect(keyFromBare).toBe(keyFromJid);

    // Rejects Prisma CUIDs from Evolution chat.id fallback
    expect(isValidEvolutionChatRemoteJid("cm4abc123def456")).toBe(false);
    expect(isValidEvolutionChatRemoteJid(jidA)).toBe(true);
    expect(isValidEvolutionChatRemoteJid("554991529297@s.whatsapp.net")).toBe(true);
    expect(isValidEvolutionChatRemoteJid("198273645561234@lid")).toBe(true);
    expect(isValidEvolutionChatRemoteJid("status@broadcast")).toBe(false);
  });

  it("collapses duplicate WhatsApp group threads ('Tchurma da excelência') and returns keeper/orphan merge pairs preserving newest preview", () => {
    const groupJid = "120363401234567890@g.us";
    const olderThread = {
      id: "thread-group-old",
      context_type: "whatsapp",
      thread_type: "group",
      is_group: true,
      entity_id: groupJid,
      group_jid: groupJid,
      group_subject: "Tchurma da excelência",
      created_at: "2026-11-20T08:00:00.000Z",
      last_message_at: "2026-11-23T12:00:00.000Z",
      last_message: "okkk",
      total_messages: 4,
      tags: ["vip"],
      metadata: { is_group: true, whatsapp_jid: groupJid, avatar_url: "https://cdn.waesy.com.br/grp.jpg" },
      customer: { full_name: "Tchurma da excelência", avatar_url: "https://cdn.waesy.com.br/grp.jpg" },
    };
    const newerDupThread = {
      id: "thread-group-dup",
      context_type: "whatsapp",
      thread_type: "store",
      is_group: true,
      entity_id: "120363401234567890",
      created_at: "2026-11-23T12:05:00.000Z",
      last_message_at: "2026-11-23T12:09:00.000Z",
      last_message: "kam",
      total_messages: 2,
      tags: ["urgente"],
      metadata: { is_group: true },
      customer: { full_name: "Grupo WhatsApp" },
    };

    expect(computeInboxThreadDedupeKey(olderThread)).toBe(`group|${groupJid}`);
    expect(computeInboxThreadDedupeKey(newerDupThread)).toBe(`group|${groupJid}`);

    const result = deduplicateInboxThreads([newerDupThread, olderThread]);
    expect(result.threads).toHaveLength(1);
    expect(result.threads[0].id).toBe("thread-group-old");
    expect(result.threads[0].last_message).toBe("kam");
    expect(result.threads[0].total_messages).toBe(6);
    expect(result.threads[0].tags).toEqual(expect.arrayContaining(["vip", "urgente"]));
    expect(result.threads[0].customer.full_name).toBe("Tchurma da excelência");
    expect(result.duplicatePairs).toEqual([
      {
        keeperId: "thread-group-old",
        orphanId: "thread-group-dup",
        dedupeKey: `group|${groupJid}`,
      },
    ]);
  });

  it("collapses duplicate DM threads across BR 9th-digit variants and @lid aliases and excludes merged_into rows", () => {
    const dmWith9 = {
      id: "thread-dm-1",
      context_type: "whatsapp",
      thread_type: "store",
      primary_phone_e164: "+5549991529297",
      entity_id: "+5549991529297",
      created_at: "2026-11-20T08:00:00.000Z",
      last_message_at: "2026-11-23T11:00:00.000Z",
      last_message: "Oi",
      metadata: { whatsapp_lid: "99887766554433@lid" },
    };
    const dmWithout9 = {
      id: "thread-dm-2",
      context_type: "whatsapp",
      thread_type: "store",
      primary_phone_e164: "+554991529297",
      entity_id: "554991529297@s.whatsapp.net",
      created_at: "2026-11-21T08:00:00.000Z",
      last_message_at: "2026-11-23T12:00:00.000Z",
      last_message: "Tudo bem?",
      metadata: {},
    };
    const orphanLid = {
      id: "thread-lid-3",
      context_type: "whatsapp",
      thread_type: "store",
      entity_id: "99887766554433@lid",
      created_at: "2026-11-22T08:00:00.000Z",
      last_message_at: "2026-11-23T11:30:00.000Z",
      last_message: "Mensagem LID",
      metadata: { is_lid: true, whatsapp_jid: "99887766554433@lid" },
    };
    const alreadyMerged = {
      id: "thread-archived-4",
      context_type: "whatsapp",
      thread_type: "store",
      entity_id: "+5549991529297",
      metadata: { merged_into: "thread-dm-1" },
    };

    const result = deduplicateInboxThreads([dmWithout9, orphanLid, alreadyMerged, dmWith9]);
    expect(result.threads).toHaveLength(1);
    expect(result.threads[0].id).toBe("thread-dm-1");
    expect(result.threads[0].last_message).toBe("Tudo bem?");
    expect(result.duplicatePairs.map((p) => p.orphanId).sort()).toEqual(["thread-dm-2", "thread-lid-3"]);
  });

  it("removes archived or merged_into threads immediately on Realtime UPDATE in patchThreadListOnThreadUpdate", () => {
    const initial = [
      { id: "t-1", is_group: true, group_jid: "120363401234567890@g.us", status: "open", last_message: "kam" },
      { id: "t-2", is_group: true, group_jid: "120363409999999999@g.us", status: "open", last_message: "oi" },
    ];

    const afterMerged = patchThreadListOnThreadUpdate(initial, {
      id: "t-1",
      status: "archived",
      metadata: { merged_into: "t-keeper" },
    });
    expect(afterMerged.map((t) => t.id)).toEqual(["t-2"]);
  });

  it("merges duplicate threads safely via fallback when RPC is unavailable, deduplicating external_message_id and archiving orphan", async () => {
    const messages = [
      { id: "m-1", thread_id: "keeper-1", external_message_id: "ext-shared", message: "okkk" },
      { id: "m-2", thread_id: "orphan-2", external_message_id: "ext-shared", message: "okkk" },
      { id: "m-3", thread_id: "orphan-2", external_message_id: "ext-unique", message: "kam" },
    ];
    const threads = [
      {
        id: "keeper-1",
        store_id: STORE_ID,
        status: "open",
        last_message_at: "2026-11-23T12:00:00.000Z",
        last_message_text: "okkk",
        tags: ["a"],
        metadata: { whatsapp_jid: "120363401234567890@g.us" },
      },
      {
        id: "orphan-2",
        store_id: STORE_ID,
        status: "open",
        last_message_at: "2026-11-23T12:09:00.000Z",
        last_message_text: "kam",
        tags: ["b"],
        metadata: { group_jid: "120363401234567890@g.us" },
      },
    ];

    const db: any = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "function not found" } }),
      from: (table: string) => {
        const filters: Array<(r: any) => boolean> = [];
        let action: { type: "select" | "update" | "delete"; payload?: any } = { type: "select" };
        const rowsRef = () => (table === "chat_threads" ? threads : table === "chat_messages" ? messages : []);
        const exec = () => {
          const list = rowsRef();
          const matched = list.filter((r) => filters.every((f) => f(r)));
          if (action.type === "delete") {
            const ids = new Set(matched.map((r) => r.id));
            for (let i = list.length - 1; i >= 0; i--) {
              if (ids.has(list[i].id)) list.splice(i, 1);
            }
            return { data: matched, error: null };
          }
          if (action.type === "update") {
            for (const r of matched) Object.assign(r, action.payload);
            return { data: matched, error: null };
          }
          return { data: matched, error: null };
        };
        const chain: any = {
          select: () => chain,
          eq: (c: string, v: any) => {
            filters.push((r) => r[c] === v);
            return chain;
          },
          in: (c: string, vs: any[]) => {
            filters.push((r) => vs.includes(r[c]));
            return chain;
          },
          update: (p: any) => {
            action = { type: "update", payload: p };
            return chain;
          },
          delete: () => {
            action = { type: "delete" };
            return chain;
          },
          maybeSingle: () => {
            const res = exec();
            return Promise.resolve({ data: res.data[0] || null, error: res.error });
          },
          then: (res: any, rej?: any) => Promise.resolve(exec()).then(res, rej),
        };
        return chain;
      },
    };

    const mergeRes = await mergeDuplicateChatThreadsSafe(db, "keeper-1", "orphan-2");
    expect(mergeRes).toEqual({ merged: true, method: "fallback" });

    // Shared message deduplicated (no 23505), unique message moved to keeper-1
    expect(messages).toHaveLength(2);
    expect(messages.every((m) => m.thread_id === "keeper-1")).toBe(true);

    // Orphan archived with merged_into and canonical_key cleared
    const orphan = threads.find((t) => t.id === "orphan-2")!;
    expect(orphan.status).toBe("archived");
    expect((orphan as any).canonical_key).toBeNull();
    expect((orphan.metadata as any).merged_into).toBe("keeper-1");

    // Keeper promoted latest preview and merged tags
    const keeper = threads.find((t) => t.id === "keeper-1")!;
    expect(keeper.last_message_text).toBe("kam");
    expect(keeper.tags).toEqual(expect.arrayContaining(["a", "b"]));
  });

  it("filters archived/merged_into and deduplicates groups in _listWhatsAppThreadsForLeadPicker and redirects/auto-merges in _openOrCreateWhatsAppThreadForLead", async () => {
    const groupJid = "120363401234567890@g.us";
    const leads = [
      {
        id: "22222222-2222-4222-8222-222222222222",
        store_id: STORE_ID,
        full_name: "Eduardo Ramos",
        title: "Eduardo Ramos",
        phone: "+5549991529297",
        email: "eduardo@example.com",
        customer_id: null,
        status: "new",
      },
    ];
    const threads: any[] = [
      {
        id: "33333333-3333-4333-8333-333333333331",
        store_id: STORE_ID,
        context_type: "whatsapp",
        thread_type: "group",
        status: "open",
        entity_id: groupJid,
        group_subject: "Tchurma da excelência",
        created_at: "2026-11-20T08:00:00.000Z",
        last_message_at: "2026-11-23T12:00:00.000Z",
        last_message_text: "okkk",
        metadata: { is_group: true, group_jid: groupJid },
      },
      {
        id: "33333333-3333-4333-8333-333333333332",
        store_id: STORE_ID,
        context_type: "whatsapp",
        thread_type: "store",
        status: "open",
        entity_id: "120363401234567890",
        group_subject: "Tchurma da excelência",
        created_at: "2026-11-23T12:05:00.000Z",
        last_message_at: "2026-11-23T12:09:00.000Z",
        last_message_text: "kam",
        metadata: { is_group: true },
      },
      {
        id: "44444444-4444-4444-8444-444444444441",
        store_id: STORE_ID,
        context_type: "whatsapp",
        thread_type: "store",
        status: "open",
        primary_phone_e164: "+5549991529297",
        entity_id: "+5549991529297",
        created_at: "2026-11-20T09:00:00.000Z",
        last_message_at: "2026-11-23T10:00:00.000Z",
        last_message_text: "Oi",
        metadata: {},
      },
      {
        id: "44444444-4444-4444-8444-444444444442",
        store_id: STORE_ID,
        context_type: "whatsapp",
        thread_type: "store",
        status: "open",
        primary_phone_e164: "+554991529297",
        entity_id: "+554991529297",
        created_at: "2026-11-22T09:00:00.000Z",
        last_message_at: "2026-11-23T11:00:00.000Z",
        last_message_text: "Segunda msg",
        metadata: {},
      },
      {
        id: "44444444-4444-4444-8444-444444444443",
        store_id: STORE_ID,
        context_type: "whatsapp",
        thread_type: "store",
        status: "archived",
        primary_phone_e164: "+5549991529297",
        entity_id: "+5549991529297",
        created_at: "2026-11-23T09:00:00.000Z",
        last_message_at: "2026-11-23T09:30:00.000Z",
        metadata: { merged_into: "44444444-4444-4444-8444-444444444441" },
      },
    ];

    const db: any = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "rpc unavailable" } }),
      from: (table: string) => {
        const filters: Array<(r: any) => boolean> = [];
        let action: { type: "select" | "update" | "delete"; payload?: any } = { type: "select" };
        const rowsRef = () => (table === "chat_threads" ? threads : table === "leads_crm" ? leads : []);
        const exec = () => {
          const list = rowsRef();
          const matched = list.filter((r) => filters.every((f) => f(r)));
          if (action.type === "update") {
            for (const r of matched) Object.assign(r, action.payload);
            return { data: matched, error: null };
          }
          if (action.type === "delete") {
            const ids = new Set(matched.map((r) => r.id));
            for (let i = list.length - 1; i >= 0; i--) {
              if (ids.has(list[i].id)) list.splice(i, 1);
            }
            return { data: matched, error: null };
          }
          return { data: matched, error: null };
        };
        const chain: any = {
          select: () => chain,
          eq: (c: string, v: any) => {
            filters.push((r) => r[c] === v);
            return chain;
          },
          neq: (c: string, v: any) => {
            filters.push((r) => r[c] !== v);
            return chain;
          },
          in: (c: string, vs: any[]) => {
            filters.push((r) => vs.includes(r[c]));
            return chain;
          },
          or: (expr: string) => {
            filters.push((r) =>
              expr.split(",").some((clause) => {
                if (clause.includes(".eq.")) {
                  const [col, val] = clause.split(".eq.");
                  return String(r[col] ?? "") === val;
                }
                return false;
              }),
            );
            return chain;
          },
          order: () => chain,
          limit: () => chain,
          update: (p: any) => {
            action = { type: "update", payload: p };
            return chain;
          },
          delete: () => {
            action = { type: "delete" };
            return chain;
          },
          maybeSingle: () => {
            const res = exec();
            return Promise.resolve({ data: res.data[0] || null, error: res.error });
          },
          then: (res: any, rej?: any) => Promise.resolve(exec()).then(res, rej),
        };
        return chain;
      },
    };

    const staffIdentity = {
      id: "staff-1",
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };

    // 1. Lead picker collapses duplicate groups + duplicate DMs + excludes archived/merged_into
    const pickerRows = await _listWhatsAppThreadsForLeadPicker({ storeId: STORE_ID }, { db, identity: staffIdentity });
    expect(pickerRows).toHaveLength(2);
    expect(pickerRows.map((r: any) => r.id).sort()).toEqual([
      "33333333-3333-4333-8333-333333333331",
      "44444444-4444-4444-8444-444444444441",
    ]);

    // 2. Explicit merged_into threadId redirects cleanly to canonical keeper
    const redirected = await _openOrCreateWhatsAppThreadForLead(
      {
        storeId: STORE_ID,
        leadId: "22222222-2222-4222-8222-222222222222",
        threadId: "44444444-4444-4444-8444-444444444443",
      },
      { db, identity: staffIdentity },
    );
    expect(redirected.threadId).toBe("44444444-4444-4444-8444-444444444441");

    // 3. Phone lookup auto-merges duplicate active DM threads (with/without BR 9th digit)
    const dm1 = threads.find((t) => t.id === "44444444-4444-4444-8444-444444444441")!;
    dm1.lead_id = null;
    const autoMerged = await _openOrCreateWhatsAppThreadForLead(
      {
        storeId: STORE_ID,
        leadId: "22222222-2222-4222-8222-222222222222",
      },
      { db, identity: staffIdentity },
    );
    expect(autoMerged.threadId).toBe("44444444-4444-4444-8444-444444444441");
    const dm2 = threads.find((t) => t.id === "44444444-4444-4444-8444-444444444442")!;
    expect(dm2.status).toBe("archived");
    expect(dm2.metadata.merged_into).toBe("44444444-4444-4444-8444-444444444441");
  });
});
