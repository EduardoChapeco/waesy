import { describe, expect, it, vi } from "vitest";
import {
  computeConversationVitality,
  computeLeadVitality,
  isThreadExemptFromVitality,
} from "@/lib/conversation-vitality";
import { diagnoseConversationVitalityWithAi } from "@/services/conversation-vitality-ai.server";
import { MCP_TOOL_REGISTRY, getMcpToolByName } from "@/registries/mcp-tool-registry";
import { buildRankedToolCatalogPrompt } from "@/services/copilot-react-orchestrator";
import { evaluateTableFormulaCell } from "@/components/chat/artifacts/ArtifactInteractiveTable";

describe("DEC-600 — Engine de Vitalidade Humana & Hub Internal MCP Universal", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const nowMs = Date.parse("2026-11-30T15:00:00.000Z");

  it("isenta grupos WhatsApp, canais, equipe interna/suprimidos, mesclados e threads vazias de falsos alertas", () => {
    const groupRes = computeConversationVitality({
      status: "open",
      entityId: "120363042159@g.us",
      threadType: "whatsapp_group",
      lastCustomerMessageAt: "2026-11-25T10:00:00.000Z",
      lastMessageAt: "2026-11-25T10:00:00.000Z",
      isLastReplyStaff: false,
      nowMs,
    });
    expect(groupRes.isExempt).toBe(true);
    expect(groupRes.badgeLabel).toBeNull();
    expect(groupRes.waitingForTeamReply).toBe(false);

    const staffExempt = isThreadExemptFromVitality({
      status: "open",
      metadata: { contact_scope: "staff" },
    });
    expect(staffExempt).toBe(true);

    const mergedExempt = isThreadExemptFromVitality({
      status: "open",
      metadata: { merged_into_thread_id: "22222222-2222-4222-8222-222222222222" },
    });
    expect(mergedExempt).toBe(true);

    const emptyThread = computeConversationVitality({
      status: "open",
      totalMessages: 0,
      nowMs,
    });
    expect(emptyThread.state).toBe("empty_unhydrated");
    expect(emptyThread.badgeLabel).toBeNull();
  });

  it("distingue 'Esquecido' / 'Sem resposta' (equipe) vs 'Lead esfriando' / 'Lead sem retorno' (cliente) sem jargão 'SLA estourado'", () => {
    const teamDelayed = computeConversationVitality({
      status: "open",
      lastCustomerMessageAt: new Date(nowMs - 20 * 60_000).toISOString(),
      lastMessageAt: new Date(nowMs - 20 * 60_000).toISOString(),
      isLastReplyStaff: false,
      responseTargetMinutes: 15,
      nowMs,
    });
    expect(teamDelayed.owner).toBe("team");
    expect(teamDelayed.badgeLabel).toBe("Sem resposta · 20m");
    expect(teamDelayed.badgeLabel).not.toContain("SLA");

    const teamForgot = computeConversationVitality({
      status: "open",
      lastCustomerMessageAt: new Date(nowMs - 5 * 86_400_000).toISOString(),
      lastMessageAt: new Date(nowMs - 5 * 86_400_000).toISOString(),
      isLastReplyStaff: false,
      nowMs,
    });
    expect(teamForgot.state).toBe("team_forgot");
    expect(teamForgot.isTeamForgot).toBe(true);
    expect(teamForgot.badgeLabel).toBe("Esquecido · 5d");

    // Se a equipe mandou a última mensagem no celular (mesmo antes de preencher lastStaffReplyAt)
    const clientCooling = computeConversationVitality({
      status: "open",
      lastCustomerMessageAt: new Date(nowMs - 36 * 3_600_000).toISOString(),
      lastMessageAt: new Date(nowMs - 30 * 3_600_000).toISOString(),
      isLastReplyStaff: true,
      nowMs,
    });
    expect(clientCooling.owner).toBe("client");
    expect(clientCooling.waitingForTeamReply).toBe(false);
    expect(clientCooling.state).toBe("lead_cooling");
    expect(clientCooling.badgeLabel).toContain("Lead esfriando");

    const clientNoReturn = computeConversationVitality({
      status: "open",
      lastStaffReplyAt: new Date(nowMs - 4 * 86_400_000).toISOString(),
      lastMessageAt: new Date(nowMs - 4 * 86_400_000).toISOString(),
      isLastReplyStaff: true,
      nowMs,
    });
    expect(clientNoReturn.state).toBe("client_no_return");
    expect(clientNoReturn.badgeLabel).toBe("Lead sem retorno · 4d");
  });

  it("computeLeadVitality reconhece estágios ganhos e diferencia lead esfriando de esquecido", () => {
    const wonLead = computeLeadVitality({
      status: "won",
      pipeline_stage: "viagem_confirmada",
      custom_fields: { kanban_stage_key: "viagem_confirmada" },
      last_contacted_at: new Date(nowMs - 10 * 86_400_000).toISOString(),
      nowMs,
    });
    expect(wonLead.state).toBe("terminal");

    const teamForgotLead = computeLeadVitality({
      status: "new",
      pipeline_stage: "new",
      last_contacted_at: new Date(nowMs - 3 * 86_400_000).toISOString(),
      linkedThread: {
        last_customer_message_at: new Date(nowMs - 2 * 3_600_000).toISOString(),
        last_message_at: new Date(nowMs - 2 * 3_600_000).toISOString(),
        is_last_reply_staff: false,
      },
      nowMs,
    });
    expect(teamForgotLead.state).toBe("team_forgot");
  });

  it("diagnoseConversationVitalityWithAi reconhece 'client_asked_wait' e 'naturally_closed' deterministicamente sem inventar", async () => {
    const mockThreads = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        store_id: storeId,
        status: "open",
        thread_type: "whatsapp",
        context_type: "whatsapp",
        entity_id: "5549999990001@s.whatsapp.net",
        department: "geral",
        guest_name: "Natasha",
        primary_phone_e164: "+5549999990001",
        lead_id: null,
        last_message_text: "depois ela explica",
        last_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_customer_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_staff_reply_at: null,
        last_message_is_staff: false,
        metadata: {},
      },
    ];

    const supabaseMock: any = {
      from: (table: string) => {
        const rows =
          table === "chat_threads"
            ? mockThreads
            : [
                {
                  thread_id: mockThreads[0].id,
                  is_staff_reply: false,
                  is_internal: false,
                  message: "depois ela explica",
                  message_type: "text",
                  created_at: mockThreads[0].last_message_at,
                  payload: {},
                },
              ];
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          neq: () => builder,
          in: () => builder,
          order: () => builder,
          limit: () => Promise.resolve({ data: rows, error: null }),
          update: () => builder,
          then: (resolve: any) => resolve({ data: rows, error: null }),
        };
        return builder;
      },
    };

    const res = await diagnoseConversationVitalityWithAi(supabaseMock, {
      storeId,
      useAi: false,
      persistToThreads: false,
      nowMs,
    });
    expect(res.analyzedCount).toBe(1);
    expect(res.items[0].aiDiagnosis.whoStopped).toBe("client_asked_wait");
    expect(res.items[0].aiDiagnosis.analysisSource).toBe("deterministic_rules");
  });

  it("diagnoseConversationVitalityWithAi persiste metadata.vitality_ai via fallback quando PostgREST resolve erro PGRST204 por coluna ausente", async () => {
    const threadId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab";
    const mockThreads = [
      {
        id: threadId,
        store_id: storeId,
        status: "open",
        thread_type: "whatsapp",
        context_type: "whatsapp",
        entity_id: "5549999990009@s.whatsapp.net",
        department: "geral",
        guest_name: "Carlos",
        primary_phone_e164: "+5549999990009",
        lead_id: null,
        last_message_text: "aguardando retorno",
        last_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_customer_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_staff_reply_at: null,
        last_message_is_staff: false,
        metadata: { existingKey: "keep-me" },
      },
    ];

    const updatePayloads: any[] = [];
    const supabaseMock: any = {
      from: (table: string) => {
        const rows =
          table === "chat_threads"
            ? mockThreads
            : [
                {
                  thread_id: threadId,
                  is_staff_reply: false,
                  is_internal: false,
                  message: "depois ela explica",
                  message_type: "text",
                  created_at: mockThreads[0].last_message_at,
                  payload: {},
                },
              ];

        const makeQueryBuilder = (pendingResult?: Promise<any>) => {
          const builder: any = {
            select: () => builder,
            eq: () => builder,
            neq: () => builder,
            in: () => builder,
            order: () => builder,
            limit: () => Promise.resolve({ data: rows, error: null }),
            update: (payload: any) => {
              updatePayloads.push(payload);
              const hasNewCols =
                payload &&
                ("vitality_state" in payload || "vitality_ai_summary" in payload);
              const res = hasNewCols
                ? Promise.resolve({
                    data: null,
                    error: {
                      code: "PGRST204",
                      message:
                        "Could not find the 'vitality_state' column of 'chat_threads' in the schema cache",
                    },
                  })
                : Promise.resolve({ data: null, error: null });
              return makeQueryBuilder(res);
            },
            then: (onFulfilled: any, onRejected?: any) =>
              (pendingResult || Promise.resolve({ data: rows, error: null })).then(
                onFulfilled,
                onRejected,
              ),
          };
          return builder;
        };
        return makeQueryBuilder();
      },
    };

    const res = await diagnoseConversationVitalityWithAi(supabaseMock, {
      storeId,
      useAi: false,
      persistToThreads: true,
      nowMs,
    });
    expect(res.analyzedCount).toBe(1);
    expect(updatePayloads).toHaveLength(2);
    expect(updatePayloads[0]).toHaveProperty("vitality_state");
    expect(updatePayloads[0]).toHaveProperty("vitality_ai_summary");
    expect(updatePayloads[1]).not.toHaveProperty("vitality_state");
    expect(updatePayloads[1]).not.toHaveProperty("vitality_ai_summary");
    expect(updatePayloads[1].metadata).toMatchObject({
      existingKey: "keep-me",
      vitality_ai: res.items[0].aiDiagnosis,
    });
  });

  it("diagnoseConversationVitalityWithAi executa apenas 1 update quando colunas vitality_state e vitality_ai_summary existem", async () => {
    const threadId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac";
    const mockThreads = [
      {
        id: threadId,
        store_id: storeId,
        status: "open",
        thread_type: "whatsapp",
        context_type: "whatsapp",
        entity_id: "5549999990010@s.whatsapp.net",
        department: "geral",
        guest_name: "Fernanda",
        primary_phone_e164: "+5549999990010",
        lead_id: null,
        last_message_text: "fechamos sim",
        last_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_customer_message_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
        last_staff_reply_at: null,
        last_message_is_staff: false,
        metadata: {},
      },
    ];

    const updatePayloads: any[] = [];
    const supabaseMock: any = {
      from: (table: string) => {
        const rows = table === "chat_threads" ? mockThreads : [];
        const makeQueryBuilder = (pendingResult?: Promise<any>) => {
          const builder: any = {
            select: () => builder,
            eq: () => builder,
            neq: () => builder,
            in: () => builder,
            order: () => builder,
            limit: () => Promise.resolve({ data: rows, error: null }),
            update: (payload: any) => {
              updatePayloads.push(payload);
              return makeQueryBuilder(Promise.resolve({ data: null, error: null }));
            },
            then: (onFulfilled: any, onRejected?: any) =>
              (pendingResult || Promise.resolve({ data: rows, error: null })).then(
                onFulfilled,
                onRejected,
              ),
          };
          return builder;
        };
        return makeQueryBuilder();
      },
    };

    const res = await diagnoseConversationVitalityWithAi(supabaseMock, {
      storeId,
      useAi: false,
      persistToThreads: true,
      nowMs,
    });
    expect(res.analyzedCount).toBe(1);
    expect(updatePayloads).toHaveLength(1);
    expect(updatePayloads[0]).toHaveProperty("vitality_state");
    expect(updatePayloads[0]).toHaveProperty("vitality_ai_summary");
    expect(updatePayloads[0].metadata).toHaveProperty("vitality_ai");
  });

  it("registra os 17 novos tools no MCP_TOOL_REGISTRY e executa auditoria de vitalidade & tabela estruturada", async () => {
    const expectedTools = [
      "vitality_audit_forgotten_and_cooling",
      "vitality_diagnose_conversations_ai",
      "attendance_get_sector_overview",
      "attendance_get_thread_conversation",
      "attendance_transfer_or_assign_thread",
      "crm_list_leads",
      "crm_update_lead_stage_or_details",
      "crm_search_customers",
      "support_get_tickets_overview",
      "support_create_or_update_ticket",
      "sales_get_performance_report",
      "tasks_list_and_manage",
      "email_list_corporate_inbox",
      "catalog_manage_products",
      "scheduling_list_appointments",
      "workspace_get_executive_pulse",
      "copilot_build_data_table",
    ];
    for (const toolName of expectedTools) {
      expect(getMcpToolByName(toolName)).toBeDefined();
    }

    const auditTool = MCP_TOOL_REGISTRY.vitality_audit_forgotten_and_cooling;
    const mockDb: any = {
      from: (table: string) => {
        const dataMap: Record<string, any[]> = {
          chat_departments: [{ slug: "geral", name: "Geral", sla_minutes: 15 }],
          chat_threads: [
            {
              id: "t-group",
              status: "open",
              department: "geral",
              entity_id: "99999@g.us",
              thread_type: "whatsapp_group",
              guest_name: "Tchurma",
              last_customer_message_at: new Date(Date.now() - 86_400_000).toISOString(),
              last_message_at: new Date(Date.now() - 86_400_000).toISOString(),
              last_message_is_staff: false,
            },
            {
              id: "t-forgot",
              status: "open",
              department: "geral",
              entity_id: "5549999990002@s.whatsapp.net",
              guest_name: "Jaine",
              primary_phone_e164: "+5549999990002",
              last_customer_message_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
              last_message_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
              last_message_is_staff: false,
            },
            {
              id: "t-cooling",
              status: "open",
              department: "geral",
              entity_id: "5549999990003@s.whatsapp.net",
              guest_name: "Evelin",
              primary_phone_e164: "+5549999990003",
              last_staff_reply_at: new Date(Date.now() - 48 * 3_600_000).toISOString(),
              last_message_at: new Date(Date.now() - 48 * 3_600_000).toISOString(),
              last_message_is_staff: true,
            },
          ],
          leads_crm: [],
        };
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          neq: () => builder,
          order: () => builder,
          limit: () => Promise.resolve({ data: dataMap[table] || [], error: null }),
        };
        return builder;
      },
    };

    const result = await auditTool.handler(
      { supabase: mockDb, storeId, identity: { id: "u-1" } },
      { storeId, focus: "all", includeLeads: false, limit: 50 },
    );

    expect(result.summary.exemptConversationsIgnored).toBe(1);
    expect(result.summary.teamForgotTotal).toBe(1);
    expect(result.summary.clientCoolingTotal).toBe(1);
    expect(result.tableReady.rows.length).toBe(2);

    const tableTool = MCP_TOOL_REGISTRY.copilot_build_data_table;
    const tableRes = await tableTool.handler(
      { supabase: mockDb, storeId },
      {
        title: "Leads Esquecidos",
        headers: ["Nome", "Valor"],
        rows: [
          ["Maria", 1500],
          ["João", 2500],
        ],
        summaryColumns: [1],
      },
    );
    expect(tableRes.rows[2]).toEqual(["Total", 4000]);
  });

  it("bloqueia transact_unified_listing sem autenticação real e serializa args no planner", async () => {
    await expect(
      MCP_TOOL_REGISTRY.transact_unified_listing.handler(
        { supabase: { from: vi.fn() } as any, identity: null },
        { listingId: storeId, origin: "classified", transactionType: "purchase", quantity: 1 },
      ),
    ).rejects.toThrow(/Autenticação obrigatória/);

    const promptCatalog = buildRankedToolCatalogPrompt(
      [MCP_TOOL_REGISTRY.vitality_audit_forgotten_and_cooling],
      [],
      "quais leads foram esquecidos?",
      [],
    );
    expect(promptCatalog).toContain("vitality_audit_forgotten_and_cooling");
    expect(promptCatalog).toContain("Args(req: storeId");
  });

  it("ArtifactInteractiveTable avalia fórmulas A1 e intervalos SUM", () => {
    const headers = ["Item", "Qtd", "Preço", "Subtotal"];
    const rows: (string | number)[][] = [
      ["Pacote Cancún", 2, 3500, "=B1*C1"],
      ["Seguro Viagem", 2, 250, "=B2*C2"],
      ["Total", "", "", "=SUM(D1:D2)"],
    ];
    expect(evaluateTableFormulaCell("=B1*C1", rows, headers)).toBe(7000);
    expect(evaluateTableFormulaCell("=SUM(D1:D2)", rows, headers)).toBe(7500);
  });
});
