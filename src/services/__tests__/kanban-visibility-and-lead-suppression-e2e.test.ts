import { describe, expect, it } from "vitest";
import {
  doesLeadBelongToStage,
  isArchivedOrIgnoredLead,
  partitionLeadsIntoKanbanColumns,
  getNicheKanbanStages,
  resolveKanbanNicheId,
} from "@/lib/niches/kanban-niche-taxonomy";
import { resolveContactCaptureSuppression } from "@/lib/whatsapp-contact-suppression.server";
import { normalizeUnofficialIncomingMessage } from "@/services/whatsapp-provider-webhook.server";
import { ingestOmnichannelLead } from "@/services/omnichannel-lead-ingestion";
import {
  _archiveOrIgnoreLeadCore,
  _restoreLeadCore,
  _cleanupTeamAndDuplicateLeadsCore,
} from "@/services/crm.functions";

type Row = Record<string, any>;

function createInMemorySupabase(seed: Record<string, Row[]>) {
  const db: Record<string, Row[]> = {};
  for (const [table, rows] of Object.entries(seed)) {
    db[table] = rows.map((r) => ({ ...r }));
  }
  let autoSeq = 1000;

  const applyFilters = (rows: Row[], filters: Array<(r: Row) => boolean>) =>
    rows.filter((row) => filters.every((fn) => fn(row)));

  const parseOrClause = (expr: string): Array<(r: Row) => boolean> => {
    return expr
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const eqIdx = part.indexOf(".eq.");
        if (eqIdx > 0) {
          const col = part.slice(0, eqIdx);
          const val = part.slice(eqIdx + 4);
          return (row: Row) => String(row[col] ?? "") === val;
        }
        const ilikeIdx = part.indexOf(".ilike.");
        if (ilikeIdx > 0) {
          const col = part.slice(0, ilikeIdx);
          const pattern = part.slice(ilikeIdx + 7).replace(/%/g, "").toLowerCase();
          return (row: Row) => String(row[col] ?? "").toLowerCase().includes(pattern);
        }
        return () => false;
      });
  };

  const buildQuery = (table: string) => {
    if (!db[table]) db[table] = [];
    const filters: Array<(r: Row) => boolean> = [];
    let pendingOp: "select" | "update" | "insert" | "delete" = "select";
    let updatePatch: Row | null = null;
    let insertRows: Row[] | null = null;
    let limitCount: number | null = null;
    let orderCol: string | null = null;
    let orderAsc = true;

    const execute = () => {
      const tableRows = db[table];
      if (pendingOp === "insert" && insertRows) {
        const inserted: Row[] = [];
        for (const raw of insertRows) {
          const row: Row = {
            id: raw.id || `${table}-${++autoSeq}`,
            created_at: raw.created_at || new Date().toISOString(),
            updated_at: raw.updated_at || new Date().toISOString(),
            ...raw,
          };
          tableRows.push(row);
          inserted.push({ ...row });
        }
        return { data: inserted, error: null };
      }

      const matched = applyFilters(tableRows, filters);

      if (pendingOp === "update" && updatePatch) {
        const updated: Row[] = [];
        for (const row of matched) {
          Object.assign(row, updatePatch);
          updated.push({ ...row });
        }
        return { data: updated, error: null };
      }

      if (pendingOp === "delete") {
        db[table] = tableRows.filter((r) => !matched.includes(r));
        return { data: matched, error: null };
      }

      let result = matched.map((r) => ({ ...r }));
      if (orderCol) {
        const col = orderCol;
        result.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitCount !== null) {
        result = result.slice(0, limitCount);
      }
      return { data: result, error: null };
    };

    const builder: any = {
      select: () => builder,
      insert: (payload: Row | Row[]) => {
        pendingOp = "insert";
        insertRows = Array.isArray(payload) ? payload : [payload];
        return builder;
      },
      update: (patch: Row) => {
        pendingOp = "update";
        updatePatch = patch;
        return builder;
      },
      delete: () => {
        pendingOp = "delete";
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return builder;
      },
      not: (col: string, op: string, val: any) => {
        if (op === "in") {
          const cleaned = String(val)
            .replace(/^\(|\)$/g, "")
            .split(",")
            .map((s) => s.trim().replace(/^['"]|['"]$/g, ""));
          const set = new Set(cleaned);
          filters.push((r) => !set.has(String(r[col] ?? "")));
        } else if (op === "is" && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        }
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return builder;
      },
      or: (expr: string) => {
        const predicates = parseOrClause(expr);
        if (predicates.length > 0) {
          filters.push((r) => predicates.some((p) => p(r)));
        }
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      maybeSingle: async () => {
        const res = execute();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      single: async () => {
        const res = execute();
        if (!res.data || res.data.length === 0) {
          return { data: null, error: { code: "PGRST116", message: "Row not found" } };
        }
        return { data: res.data[0], error: null };
      },
      then: (onFulfilled: any, onRejected: any) => Promise.resolve(execute()).then(onFulfilled, onRejected),
    };

    return builder;
  };

  return {
    db,
    client: {
      from: (table: string) => buildQuery(table),
      rpc: async () => ({ data: null, error: null }),
    } as any,
  };
}

describe("Kanban Visibility, Stage Persistence & WhatsApp Non-Lead Suppression E2E", () => {
  it("1. partitionLeadsIntoKanbanColumns never loses leads on proposal/won/lost moves, surfaces hidden stages, and never leaks archived/ignored leads into Novos Contatos", () => {
    expect(resolveKanbanNicheId({ primary_niche_id: "turismo", category: "servicos" })).toBe("tourism");

    const tourismStages = getNicheKanbanStages("tourism")
      .filter((s) => s.stage_key !== "lost")
      .map((s) => ({
        stage_key: s.stage_key,
        title: s.title,
        purpose: s.purpose,
        is_visible: true,
      }));

    const leads = [
      { id: "l-new", full_name: "Natasha", status: "new", pipeline_stage: "new", custom_fields: { kanban_stage_key: "new" } },
      { id: "l-won-1", full_name: "Cliente Confirmado 1", status: "won", pipeline_stage: "won", custom_fields: { kanban_stage_key: "won" } },
      { id: "l-won-legacy", full_name: "Cliente Confirmado Legacy", status: "proposal_accepted", custom_fields: {} },
      { id: "l-prop", full_name: "Cliente Proposta", status: "proposal", pipeline_stage: "proposal", custom_fields: { kanban_stage_key: "proposal" } },
      { id: "l-lost-hidden", full_name: "Cliente Perdido Coluna Oculta", status: "lost", pipeline_stage: "lost", custom_fields: { kanban_stage_key: "lost" } },
      { id: "l-orphan", full_name: "Cliente Etapa Antiga Removida", status: "custom_deleted_stage_xyz", custom_fields: {} },
      { id: "l-archived-legacy", full_name: "Arquivado Legado", status: "archived", custom_fields: { kanban_stage_key: "new" } },
      { id: "l-ignored-team", full_name: "Excelência Tur", status: "new", custom_fields: { ignored_as_non_lead: true, contact_scope: "internal_team" } },
    ];

    expect(isArchivedOrIgnoredLead(leads[6])).toBe(true);
    expect(isArchivedOrIgnoredLead(leads[7])).toBe(true);
    expect(doesLeadBelongToStage(leads[6], "new", tourismStages, "tourism")).toBe(false);
    expect(doesLeadBelongToStage(leads[7], "new", tourismStages, "tourism")).toBe(false);

    const partition = partitionLeadsIntoKanbanColumns(leads, tourismStages, "tourism");

    expect(partition.activeCount).toBe(6);
    expect(partition.byStageKey["won"].map((l) => l.id)).toEqual(["l-won-1", "l-won-legacy"]);
    expect(partition.byStageKey["proposal"].map((l) => l.id)).toEqual(["l-prop"]);
    expect(partition.byStageKey["new"].map((l) => l.id)).toEqual(["l-new", "l-orphan"]);
    expect(partition.hiddenStageLeads.map((l) => l.id)).toEqual(["l-lost-hidden"]);

    const visibleSum = Object.values(partition.byStageKey).reduce((acc, arr) => acc + arr.length, 0);
    expect(visibleSum + partition.hiddenStageLeads.length).toBe(partition.activeCount);
  });

  it("2. normalizeUnofficialIncomingMessage never leaks Evolution body.sender into inbound externalUserId, and resolveContactCaptureSuppression blocks own store, instance, and staff numbers across 12/13-digit BR variants", async () => {
    const evoPayload = {
      event: "messages.upsert",
      instance: "excelencia-main",
      sender: "554999711424@s.whatsapp.net",
      data: {
        key: {
          id: "MSG-EVO-1",
          fromMe: false,
          remoteJid: "5549988356583@s.whatsapp.net",
        },
        pushName: "Natasha Hansen",
        message: { conversation: "Olá, quero cotação para Maceió!" },
      },
    };
    const normalized = normalizeUnofficialIncomingMessage("evolution", evoPayload, evoPayload.data);
    expect(normalized).not.toBeNull();
    expect(normalized?.phone).toBe("+5549988356583");

    const lidPayload = {
      event: "messages.upsert",
      instance: "excelencia-main",
      sender: "554999711424@s.whatsapp.net",
      data: {
        key: {
          id: "MSG-LID-1",
          fromMe: false,
          remoteJid: "991122334455@lid",
        },
        pushName: "Contato LID",
        message: { conversation: "Oi!" },
      },
    };
    const lidInbound = normalizeUnofficialIncomingMessage("evolution", lidPayload, lidPayload.data);
    expect(lidInbound).not.toBeNull();
    expect(lidInbound?.externalUserId).toBe("991122334455@lid");
    expect(lidInbound?.phone).toBeNull();

    const storeId = "11111111-1111-4111-8111-111111111111";
    const { client } = createInMemorySupabase({
      stores: [
        {
          id: storeId,
          name: "Excelência Tour",
          phone: "(49) 99971-1424",
          whatsapp: null,
          settings: { whatsapp: "554999711424" },
        },
      ],
      whatsapp_channel_instances: [
        {
          id: "inst-1",
          store_id: storeId,
          display_phone_number: "+554999711424",
          status: "connected",
          public_config: {},
        },
      ],
      workspace_members: [
        { store_id: storeId, profile_id: "prof-agent", role: "agent", status: "active" },
        { store_id: storeId, profile_id: "prof-customer", role: "customer", status: "active" },
      ],
      profiles: [
        { id: "prof-agent", full_name: "Consultora Ana", phone: "49988112233" },
        { id: "prof-customer", full_name: "Cliente Civil", phone: "49977665544" },
      ],
      whatsapp_contact_identities: [],
      whatsapp_groups_directory: [],
      leads_crm: [],
    });

    const ownSuppressed12 = await resolveContactCaptureSuppression(client, {
      storeId,
      phone: "+554999711424",
    });
    expect(ownSuppressed12.suppressed).toBe(true);
    expect(ownSuppressed12.contactScope).toBe("internal_team");

    const ownSuppressed13 = await resolveContactCaptureSuppression(client, {
      storeId,
      phone: "+5549999711424",
    });
    expect(ownSuppressed13.suppressed).toBe(true);

    const staffIngest = await ingestOmnichannelLead(client, {
      storeId,
      source: "whatsapp_official",
      phone: "+554988112233",
      fullName: "Consultora Ana",
    });
    expect(staffIngest.suppressedAsNonLead).toBe(true);
    expect(staffIngest.leadId).toBeNull();

    const customerCheck = await resolveContactCaptureSuppression(client, {
      storeId,
      phone: "+5549977665544",
    });
    expect(customerCheck.suppressed).toBe(false);
  });

  it("3. Ignore / Archive -> Exclude -> Block Re-Ingestion -> Restore round-trip preserves original funnel stage", async () => {
    const storeId = "22222222-2222-4222-8222-222222222222";
    const staffIdentity = { id: "user-admin", role: "owner", store_id: storeId, store_role: "owner" };
    const { client, db } = createInMemorySupabase({
      stores: [{ id: storeId, name: "Agência Teste", phone: "+5511999990000", settings: {} }],
      whatsapp_channel_instances: [],
      workspace_members: [],
      profiles: [],
      whatsapp_groups_directory: [],
      whatsapp_contact_identities: [
        {
          id: "ident-fornecedor",
          store_id: storeId,
          phone_e164: "+5549991234567",
          display_name: "Operadora Parceira",
          metadata: {},
        },
      ],
      chat_threads: [
        {
          id: "thread-fornecedor",
          store_id: storeId,
          context_type: "whatsapp",
          status: "open",
          lead_id: "lead-fornecedor",
          channel_identity_id: "ident-fornecedor",
          primary_phone_e164: "+5549991234567",
          metadata: { phone_e164: "+5549991234567" },
        },
      ],
      leads_crm: [
        {
          id: "lead-fornecedor",
          store_id: storeId,
          full_name: "Operadora Parceira",
          phone: "+5549991234567",
          status: "proposal",
          pipeline_stage: "proposal",
          custom_fields: { kanban_stage_key: "proposal" },
        },
      ],
      kanban_stage_configs: [],
      lead_activities: [],
      domain_events: [],
    });

    const archiveRes = await _archiveOrIgnoreLeadCore(client, staffIdentity, {
      leadId: "lead-fornecedor",
      scope: "supplier",
      reason: "Operadora / Fornecedor",
      suppressContactCapture: true,
    });
    expect(archiveRes.success).toBe(true);
    expect(archiveRes.archivedFromStatus).toBe("proposal");

    const archivedRow = db.leads_crm[0];
    expect(archivedRow.status).toBe("archived");
    expect(archivedRow.pipeline_stage).toBe("archived");
    expect(archivedRow.custom_fields.kanban_stage_key).toBe("archived");
    expect(archivedRow.custom_fields.archived_from_status).toBe("proposal");
    expect(archivedRow.custom_fields.ignored_as_non_lead).toBe(true);
    expect(isArchivedOrIgnoredLead(archivedRow)).toBe(true);

    expect(db.chat_threads[0].status).toBe("open");
    expect(db.chat_threads[0].lead_id).toBeNull();
    expect(db.chat_threads[0].metadata.suppress_lead_capture).toBe(true);

    const blockedIngest = await ingestOmnichannelLead(client, {
      storeId,
      source: "whatsapp_official",
      phone: "+554991234567",
      fullName: "Operadora Parceira",
      messagePreview: "Segue tarifa net atualizada",
    });
    expect(blockedIngest.suppressedAsNonLead).toBe(true);
    expect(db.leads_crm.length).toBe(1);

    const restoreRes = await _restoreLeadCore(client, staffIdentity, "lead-fornecedor");
    expect(restoreRes.success).toBe(true);
    expect(restoreRes.restoredStatus).toBe("proposal");

    const restoredRow = db.leads_crm[0];
    expect(restoredRow.status).toBe("proposal");
    expect(restoredRow.pipeline_stage).toBe("proposal");
    expect(restoredRow.custom_fields.kanban_stage_key).toBe("proposal");
    expect(restoredRow.custom_fields.ignored_as_non_lead).toBeUndefined();
    expect(isArchivedOrIgnoredLead(restoredRow)).toBe(false);
  });

  it("4. _cleanupTeamAndDuplicateLeadsCore archives existing own-store/staff leads and merges 12/13-digit duplicate leads", async () => {
    const storeId = "store-cleanup";
    const staffIdentity = { id: "user-admin", role: "owner", store_id: storeId, store_role: "owner" };
    const { client, db } = createInMemorySupabase({
      stores: [
        {
          id: storeId,
          name: "Excelência Tour",
          phone: "+5549999711424",
          settings: { whatsapp: "+554999711424" },
        },
      ],
      whatsapp_channel_instances: [],
      workspace_members: [{ store_id: storeId, profile_id: "prof-staff", role: "owner", status: "active" }],
      profiles: [{ id: "prof-staff", full_name: "Eduardo Equipe", phone: "49988001122" }],
      whatsapp_contact_identities: [],
      whatsapp_groups_directory: [],
      chat_threads: [],
      customer_touchpoints: [],
      lead_activities: [],
      leads_crm: [
        {
          id: "lead-own-store",
          store_id: storeId,
          full_name: "Excelência Tur",
          phone: "+554999711424",
          status: "new",
          pipeline_stage: "new",
          created_at: "2026-11-24T10:00:00Z",
          updated_at: "2026-11-24T10:00:00Z",
          custom_fields: { kanban_stage_key: "new" },
        },
        {
          id: "lead-client-older-13",
          store_id: storeId,
          full_name: "Janaine Quinot Pinheiro",
          phone: "+5549985020417",
          destination: "Porto Seguro",
          estimated_value_cents: 520000,
          status: "proposal",
          pipeline_stage: "proposal",
          created_at: "2026-11-25T10:00:00Z",
          updated_at: "2026-11-28T10:00:00Z",
          custom_fields: { kanban_stage_key: "proposal" },
        },
        {
          id: "lead-client-dup-12",
          store_id: storeId,
          full_name: "Janaine",
          phone: "+554985020417",
          status: "new",
          pipeline_stage: "new",
          created_at: "2026-11-27T10:00:00Z",
          updated_at: "2026-11-27T10:00:00Z",
          custom_fields: { kanban_stage_key: "new" },
        },
      ],
    });

    const cleanupRes = await _cleanupTeamAndDuplicateLeadsCore(client, staffIdentity);
    expect(cleanupRes.suppressedTeamCount).toBe(1);
    expect(cleanupRes.mergedDuplicatesCount).toBe(1);

    const activeLeadsAfter = db.leads_crm.filter((l) => !isArchivedOrIgnoredLead(l));
    expect(activeLeadsAfter.map((l) => l.id)).toEqual(["lead-client-older-13"]);
    expect(activeLeadsAfter[0].status).toBe("proposal");
  });
});
