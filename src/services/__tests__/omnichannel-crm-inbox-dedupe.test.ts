import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  listWhatsAppLeads,
  claimWhatsAppLead,
  updateAndDeduplicateLeadContact,
  mergeOmnichannelLeads,
  cleanupTeamAndDuplicateLeadsInStore,
  batchImportLeads,
} from "@/services/crm.functions";
import { ingestOmnichannelLead } from "@/services/omnichannel-lead-ingestion";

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

const STORE_ID = "550e8400-e29b-41d4-a716-446655440001";
const USER_ID = "550e8400-e29b-41d4-a716-446655440099";
const LEAD_WA_ID = "550e8400-e29b-41d4-a716-446655440010";
const LEAD_IG_ID = "550e8400-e29b-41d4-a716-446655440011";

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: vi.fn(async () => ({
    id: USER_ID,
    store_id: STORE_ID,
    role: "owner",
  })),
  assertStoreAccess: vi.fn(() => true),
  assertManagerAccess: vi.fn(() => true),
  STAFF_ROLES: ["owner", "admin", "manager", "seller", "support"],
}));

const dbOps: Array<{ table: string; op: string; payload?: any }> = [];
let mockLeadsData: any[] = [];
let mockThreadsData: any[] = [];

function createMockDb() {
  const makeQuery = (table: string) => {
    let op = "select";
    let pendingPayload: any = null;
    const filters: Array<(row: any) => boolean> = [];

    const builder: any = {
      select: vi.fn(() => builder),
      insert: vi.fn((payload: any) => {
        op = "insert";
        pendingPayload = payload;
        dbOps.push({ table, op, payload });
        return builder;
      }),
      update: vi.fn((payload: any) => {
        op = "update";
        pendingPayload = payload;
        dbOps.push({ table, op, payload });
        return builder;
      }),
      eq: vi.fn((col: string, val: any) => {
        filters.push((r) => r?.[col] === val);
        return builder;
      }),
      neq: vi.fn((col: string, val: any) => {
        filters.push((r) => r?.[col] !== val);
        return builder;
      }),
      not: vi.fn(() => builder),
      in: vi.fn((col: string, vals: any[]) => {
        filters.push((r) => Array.isArray(vals) && vals.includes(r?.[col]));
        return builder;
      }),
      is: vi.fn(() => builder),
      or: vi.fn(() => builder),
      filter: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      single: vi.fn(async () => {
        if (op === "insert") {
          return { data: { id: "550e8400-e29b-41d4-a716-446655440088" }, error: null };
        }
        const rows = table === "leads_crm" ? mockLeadsData : mockThreadsData;
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        return { data: matched[0] || null, error: null };
      }),
      maybeSingle: vi.fn(async () => {
        if (table === "stores") return { data: { id: STORE_ID, settings: {} }, error: null };
        const rows = table === "leads_crm" ? mockLeadsData : mockThreadsData;
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        return { data: matched[0] || null, error: null };
      }),
      then: (resolve: any) => {
        if (op !== "select") {
          return resolve({ data: pendingPayload ? [pendingPayload] : [], error: null, count: 1 });
        }
        const rows = table === "leads_crm" ? mockLeadsData : mockThreadsData;
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        return resolve({ data: matched, error: null });
      },
    };
    return builder;
  };

  return {
    from: vi.fn((table: string) => makeQuery(table)),
    rpc: vi.fn(async () => ({ data: "550e8400-e29b-41d4-a716-446655440077", error: null })),
  };
}

const mockDb = createMockDb();
vi.mock("@/lib/supabase", () => ({
  getServerClient: vi.fn(() => mockDb),
  getAnonServerClient: vi.fn(() => mockDb),
}));

describe("Omnichannel CRM Inbox & Deduplication", () => {
  beforeEach(() => {
    dbOps.length = 0;
    vi.clearAllMocks();
    mockLeadsData = [
      {
        id: LEAD_WA_ID,
        store_id: STORE_ID,
        customer_id: null,
        full_name: "Ana Paula",
        phone: "+5549999998888",
        phone_normalized_digits: "5549999998888",
        canonical_phone_key: "5549999998888",
        email: "ana@exemplo.com",
        source: "whatsapp",
        lead_source_detail: "WhatsApp Atendimento",
        status: "new",
        pipeline_stage: "new",
        tags: ["WhatsApp"],
        custom_fields: { channels_linked: ["whatsapp"] },
        created_at: "2026-12-14T10:00:00Z",
      },
      {
        id: LEAD_IG_ID,
        store_id: STORE_ID,
        customer_id: null,
        full_name: "Ana Paula",
        phone: null,
        phone_normalized_digits: null,
        canonical_phone_key: null,
        email: null,
        source: "instagram",
        lead_source_detail: "Instagram @anapaula",
        status: "contacted",
        pipeline_stage: "contacted",
        tags: [],
        custom_fields: {
          channels_linked: ["instagram"],
          instagram_scoped_id: "ig_12345",
          instagram_username: "anapaula",
        },
        created_at: "2026-12-14T11:00:00Z",
      },
    ];
    mockThreadsData = [
      {
        id: "550e8400-e29b-41d4-a716-446655440050",
        store_id: STORE_ID,
        lead_id: LEAD_WA_ID,
        context_type: "whatsapp",
        last_message_text: "Quero cotar pacote para Cancún",
        last_message_at: "2026-12-14T10:05:00Z",
        metadata: {},
      },
    ];
  });

  it("listWhatsAppLeads lê leads_crm (não whatsapp_leads), detecta duplicados e filtra por canal", async () => {
    const all = await listWhatsAppLeads({ data: { status: "all", channel: "all" } });

    expect(mockDb.from).toHaveBeenCalledWith("leads_crm");
    expect(mockDb.from).not.toHaveBeenCalledWith("whatsapp_leads");
    expect(all).toHaveLength(2);
    expect(all[0].duplicate_candidates_count).toBe(1);
    expect(all[0].last_message_text).toBe("Quero cotar pacote para Cancún");

    const igOnly = await listWhatsAppLeads({ data: { status: "all", channel: "instagram" } });
    expect(igOnly).toHaveLength(1);
    expect(igOnly[0].id).toBe(LEAD_IG_ID);
    expect(igOnly[0].instagram_username).toBe("anapaula");
  });

  it("claimWhatsAppLead atualiza leads_crm e sincroniza chat_threads", async () => {
    await claimWhatsAppLead({ data: { leadId: LEAD_WA_ID } });

    const leadUpdate = dbOps.find((o) => o.table === "leads_crm" && o.op === "update");
    const threadUpdate = dbOps.find((o) => o.table === "chat_threads" && o.op === "update");
    const activityInsert = dbOps.find((o) => o.table === "lead_activities" && o.op === "insert");
    expect(leadUpdate?.payload.status).toBe("contacted");
    expect(leadUpdate?.payload.assigned_to).toBe(USER_ID);
    expect(threadUpdate?.payload.assigned_to_profile_id).toBe(USER_ID);
    expect(activityInsert?.payload.author_id).toBe(USER_ID);
    expect(activityInsert?.payload.created_by).toBeUndefined();
  });

  it("mergeOmnichannelLeads consolida canais, rebinda FKs com store_id e usa author_id", async () => {
    const res = await mergeOmnichannelLeads({
      data: { sourceLeadId: LEAD_IG_ID, targetLeadId: LEAD_WA_ID },
    });

    expect(res.success).toBe(true);
    const targetUpd = dbOps.find(
      (o) => o.table === "leads_crm" && o.op === "update" && o.payload?.custom_fields?.channels_linked,
    );
    expect(targetUpd?.payload?.custom_fields?.channels_linked).toEqual(
      expect.arrayContaining(["whatsapp", "instagram"]),
    );
    const emailRebind = dbOps.find((o) => o.table === "corporate_email_threads" && o.op === "update");
    expect(emailRebind?.payload?.customer_id).toBe(LEAD_WA_ID);
    const mergeActivity = dbOps.find(
      (o) => o.table === "lead_activities" && o.op === "insert" && o.payload?.type === "merge",
    );
    expect(mergeActivity?.payload?.author_id).toBe(USER_ID);
  });

  it("updateAndDeduplicateLeadContact detecta colisão de telefone e mescla quando confirmado", async () => {
    const collisionRes = await updateAndDeduplicateLeadContact({
      data: {
        leadId: LEAD_IG_ID,
        fullName: "Ana Paula",
        phone: "49 99999-8888",
        confirmMergeOnCollision: false,
      },
    });

    expect(collisionRes.status).toBe("collision_detected");
    expect((collisionRes as any).conflictingLead.id).toBe(LEAD_WA_ID);

    const mergedRes = await updateAndDeduplicateLeadContact({
      data: {
        leadId: LEAD_IG_ID,
        fullName: "Ana Paula",
        phone: "49 99999-8888",
        confirmMergeOnCollision: true,
      },
    });
    expect(mergedRes.status).toBe("merged");
    const archiveOp = dbOps.find(
      (o) => o.table === "leads_crm" && o.op === "update" && o.payload?.status === "archived",
    );
    expect(archiveOp?.payload?.custom_fields?.merged_into_lead_id).toBe(LEAD_WA_ID);
  });

  it("ingestOmnichannelLead deduplica por instagram_scoped_id sem criar lead duplicado", async () => {
    const res = await ingestOmnichannelLead(mockDb, {
      storeId: STORE_ID,
      source: "instagram",
      fullName: "Ana Paula",
      message: "Oi pelo Instagram!",
      customFields: {
        instagram_scoped_id: "ig_12345",
        instagram_username: "anapaula",
      },
    });

    expect(res.success).toBe(true);
    expect(res.createdNewLead).toBe(false);
    expect(res.leadId).toBe(LEAD_IG_ID);
    const leadInsert = dbOps.find((o) => o.table === "leads_crm" && o.op === "insert");
    expect(leadInsert).toBeUndefined();
  });

  it("ingestOmnichannelLead deduplica por e-mail sem criar novo card", async () => {
    const res = await ingestOmnichannelLead(mockDb, {
      storeId: STORE_ID,
      source: "email",
      fullName: "Ana Paula",
      email: "ana@exemplo.com",
      message: "Cotação por e-mail",
    });

    expect(res.success).toBe(true);
    expect(res.createdNewLead).toBe(false);
    expect(res.leadId).toBe(LEAD_WA_ID);
  });

  it("cleanupTeamAndDuplicateLeadsInStore consolida duplicados cross-channel por e-mail usando mergeOmnichannelLeadsServer", async () => {
    mockLeadsData = [
      {
        id: LEAD_WA_ID,
        store_id: STORE_ID,
        full_name: "Ana Paula",
        phone: "+5549999998888",
        email: "ana@exemplo.com",
        source: "whatsapp",
        status: "new",
        custom_fields: { channels_linked: ["whatsapp"] },
        created_at: "2026-12-10T10:00:00Z",
      },
      {
        id: LEAD_IG_ID,
        store_id: STORE_ID,
        full_name: "Ana Paula IG",
        phone: null,
        email: "ana@exemplo.com",
        source: "instagram",
        status: "new",
        custom_fields: { instagram_scoped_id: "ig_12345", channels_linked: ["instagram"] },
        created_at: "2026-12-11T10:00:00Z",
      },
    ];

    const res = await cleanupTeamAndDuplicateLeadsInStore();
    expect(res.mergedDuplicatesCount).toBe(1);

    const targetUpdate = dbOps.find(
      (o) => o.table === "leads_crm" && o.op === "update" && o.payload?.custom_fields?.channels_linked?.includes("instagram"),
    );
    expect(targetUpdate).toBeDefined();
    expect(targetUpdate?.payload?.canonical_phone_key).toBe("5549999998888");

    const threadCustomerSync = dbOps.find(
      (o) => o.table === "chat_threads" && o.op === "update" && o.payload?.crm_customer_id === "550e8400-e29b-41d4-a716-446655440077",
    );
    expect(threadCustomerSync).toBeDefined();
  });

  it("ingestOmnichannelLead enriquece lead WhatsApp recorrente quando leadId é informado", async () => {
    const res = await ingestOmnichannelLead(mockDb, {
      storeId: STORE_ID,
      leadId: LEAD_WA_ID,
      source: "whatsapp",
      fullName: "Ana Paula",
      phone: "+5549999998888",
      message: "Nova mensagem com lid_jid",
      customFields: {
        lid_jid: "123456789@lid",
      },
    });

    expect(res.success).toBe(true);
    expect(res.createdNewLead).toBe(false);
    expect(res.leadId).toBe(LEAD_WA_ID);
    const leadUpdate = dbOps.find((o) => o.table === "leads_crm" && o.op === "update" && o.payload?.custom_fields?.lid_jid);
    expect(leadUpdate?.payload?.custom_fields?.lid_jid).toBe("123456789@lid");
  });

  it("claimWhatsAppLead rejeita lead inexistente sem criar atividade órfã", async () => {
    mockLeadsData = [];
    await expect(
      claimWhatsAppLead({ data: { leadId: "550e8400-e29b-41d4-a716-446655449999" } }),
    ).rejects.toThrow("Lead não encontrado nesta loja.");

    const orphanActivity = dbOps.find((o) => o.table === "lead_activities" && o.op === "insert");
    expect(orphanActivity).toBeUndefined();
  });

  it("mergeOmnichannelLeads transfere corporate_email_threads também pelo customer_id do cliente de origem", async () => {
    const CUST_WA = "550e8400-e29b-41d4-a716-446655440201";
    const CUST_IG = "550e8400-e29b-41d4-a716-446655440202";
    mockLeadsData[0].customer_id = CUST_WA;
    mockLeadsData[1].customer_id = CUST_IG;

    const res = await mergeOmnichannelLeads({
      data: { sourceLeadId: LEAD_IG_ID, targetLeadId: LEAD_WA_ID },
    });

    expect(res.success).toBe(true);
    const custEmailRebind = dbOps.find(
      (o) => o.table === "corporate_email_threads" && o.op === "update" && o.payload?.customer_id === CUST_WA,
    );
    expect(custEmailRebind).toBeDefined();
  });

  it("mergeOmnichannelLeads transfere travel_proposals, tourism_trips, store_app_client_tokens e preserva maior valor estimado", async () => {
    mockLeadsData[0].estimated_value_cents = 500000;
    mockLeadsData[1].estimated_value_cents = 1200000;

    const res = await mergeOmnichannelLeads({
      data: { sourceLeadId: LEAD_IG_ID, targetLeadId: LEAD_WA_ID },
    });

    expect(res.success).toBe(true);
    const targetUpd = dbOps.find(
      (o) => o.table === "leads_crm" && o.op === "update" && o.payload?.estimated_value_cents === 1200000,
    );
    expect(targetUpd).toBeDefined();
    expect(dbOps.some((o) => o.table === "travel_proposals" && o.op === "update" && o.payload?.lead_id === LEAD_WA_ID)).toBe(true);
    expect(dbOps.some((o) => o.table === "tourism_trips" && o.op === "update" && o.payload?.lead_id === LEAD_WA_ID)).toBe(true);
    expect(dbOps.some((o) => o.table === "store_app_client_tokens" && o.op === "update" && o.payload?.lead_id === LEAD_WA_ID)).toBe(true);
  });

  it("updateAndDeduplicateLeadContact limpa phone e canonical_phone_key quando telefone é apagado", async () => {
    mockLeadsData = [mockLeadsData[0]];
    const res = await updateAndDeduplicateLeadContact({
      data: {
        leadId: LEAD_WA_ID,
        fullName: "Ana Paula",
        phone: "",
        email: "ana@exemplo.com",
        confirmMergeOnCollision: false,
      },
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe("updated");
    const clearUpd = dbOps.find(
      (o) => o.table === "leads_crm" && o.op === "update" && o.payload?.phone === null && o.payload?.canonical_phone_key === null,
    );
    expect(clearUpd).toBeDefined();
  });

  it("garante zero bypass de ingestOmnichannelLead em E-mail, Chat, Vagas e MCP, e paridade de eventos no Messenger", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = process.cwd();
    const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

    const inboxUi = read("src/components/workspace/crm/whatsapp-leads-inbox.tsx");
    expect(inboxUi).toContain("const [mergeTargetLead, setMergeTargetLead] = useState");

    const messengerWebhook = read("src/routes/api.webhooks.messenger.ts");
    expect(messengerWebhook).toContain("isSuppressedMsContact");
    expect(messengerWebhook).toContain("evt?.read?.watermark");
    expect(messengerWebhook).toContain("evt?.reaction?.mid");

    const emailSvc = read("src/services/corporate-email.functions.ts");
    expect(emailSvc).not.toContain('origin_source: "corporate_email"');
    expect(emailSvc).toMatch(/createLeadFromEmailThread[\s\S]*?ingestOmnichannelLead/);

    const chatSvc = read("src/services/chat.functions.ts");
    expect(chatSvc).not.toContain('source: "Chat Omnichannel"');

    const jobsSvc = read("src/services/jobs.functions.ts");
    expect(jobsSvc).not.toMatch(/\.from\("leads_crm"\)\s*\.insert\(/);

    const mcpSvc = read("src/services/mcp-tools-db.server.ts");
    expect(mcpSvc).toMatch(/crm_create_lead:[\s\S]*?ingestOmnichannelLead/);
  });

  it("batchImportLeads roteia por ingestOmnichannelLead e deduplica contra lead ativo existente sem insert duplicado", async () => {
    const res = await batchImportLeads({
      data: {
        leads: [
          {
            fullName: "Ana Paula Importada",
            phone: "49 99999-8888",
            email: "ana@exemplo.com",
            destination: "Maragogi",
          },
        ],
      },
    });

    expect(res.success).toBe(true);
    expect(res.count).toBe(1);
    // Nao deve inserir um novo registro em leads_crm porque LEAD_WA_ID já existe com o mesmo telefone
    const leadInserts = dbOps.filter((o) => o.table === "leads_crm" && o.op === "insert");
    expect(leadInserts).toHaveLength(0);
    // Deve atualizar o lead existente preservando canonical_phone_key
    const leadUpd = dbOps.find(
      (o) =>
        o.table === "leads_crm" &&
        o.op === "update" &&
        o.payload?.canonical_phone_key === "5549999998888",
    );
    expect(leadUpd).toBeDefined();
  });

  it("ingestOmnichannelLead enriquece o lead vencedor quando recupera colisão concorrente 23505", async () => {
    // Simula que o select inicial não encontrou o lead, mas o insert concorrente bate em 23505
    let insertAttempted = false;
    const collisionDb: any = {
      from: vi.fn((table: string) => {
        let op = "select";
        const builder: any = {
          select: vi.fn(() => builder),
          insert: vi.fn(() => {
            op = "insert";
            insertAttempted = true;
            return builder;
          }),
          update: vi.fn((payload: any) => {
            op = "update";
            dbOps.push({ table, op, payload });
            return builder;
          }),
          eq: vi.fn(() => builder),
          not: vi.fn(() => builder),
          or: vi.fn(() => builder),
          is: vi.fn(() => builder),
          neq: vi.fn(() => builder),
          order: vi.fn(() => builder),
          limit: vi.fn(() => builder),
          maybeSingle: vi.fn(async () => {
            if (table === "stores") return { data: { id: STORE_ID, settings: {} }, error: null };
            if (table === "leads_crm" && insertAttempted) {
              return {
                data: {
                  id: LEAD_WA_ID,
                  customer_id: null,
                  source: "whatsapp",
                  full_name: "Ana Paula",
                  notes: "Nota anterior",
                  custom_fields: { channels_linked: ["whatsapp"] },
                },
                error: null,
              };
            }
            return { data: null, error: null };
          }),
          single: vi.fn(async () => {
            if (op === "insert") {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint uq_leads_crm_active_store_phone" } };
            }
            return { data: null, error: null };
          }),
          then: (resolve: any) => {
            if (table === "leads_crm" && op === "select") {
              return resolve({ data: [], error: null });
            }
            return resolve({ data: [], error: null });
          },
        };
        return builder;
      }),
      rpc: vi.fn(async () => ({ data: "550e8400-e29b-41d4-a716-446655440077", error: null })),
    };

    const res = await ingestOmnichannelLead(collisionDb, {
      storeId: STORE_ID,
      source: "instagram",
      fullName: "Ana Paula IG",
      phone: "+5549999998888",
      message: "Oi pelo Insta!",
      customFields: { instagram_scoped_id: "ig_scoped_99" },
    });

    expect(res.success).toBe(true);
    expect(res.leadId).toBe(LEAD_WA_ID);
    expect(res.createdNewLead).toBe(false);
    const enrichedUpdate = dbOps.find(
      (o) =>
        o.table === "leads_crm" &&
        o.op === "update" &&
        Array.isArray(o.payload?.custom_fields?.channels_linked) &&
        o.payload.custom_fields.channels_linked.includes("instagram") &&
        o.payload.custom_fields.channels_linked.includes("whatsapp") &&
        o.payload.custom_fields.instagram_scoped_id === "ig_scoped_99",
    );
    expect(enrichedUpdate).toBeDefined();
  });

  it("listWhatsAppLeads propaga erro explícito quando a consulta ao banco falha", async () => {
    const origFrom = mockDb.from;
    mockDb.from = vi.fn((table: string) => {
      if (table === "leads_crm") {
        const errBuilder: any = {
          select: vi.fn(() => errBuilder),
          eq: vi.fn(() => errBuilder),
          not: vi.fn(() => errBuilder),
          order: vi.fn(() => errBuilder),
          limit: vi.fn(() => errBuilder),
          then: (resolve: any) => resolve({ data: null, error: { message: "permission denied for table leads_crm" } }),
        };
        return errBuilder;
      }
      return origFrom(table);
    });

    try {
      await expect(listWhatsAppLeads({ data: { status: "all", channel: "all" } })).rejects.toThrow(
        /Falha ao listar leads omnichannel/i,
      );
    } finally {
      mockDb.from = origFrom;
    }
  });
});
