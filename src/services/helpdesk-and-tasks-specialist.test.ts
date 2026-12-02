import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  HELPDESK_DEFAULT_MACROS,
  buildDeterministicKbReplySuggestion,
  computeDualSlaState,
  computeTasksAnalyticsMetrics,
  filterPublicSupportMessages,
  formatTicketProtocol,
  getCategoriesForNiche,
  interpolateSupportMacro,
  isInternalSupportMessage,
} from "../lib/support/helpdesk-engine";
import { assertStoreAccess, STAFF_ROLES, type ServerIdentity } from "../lib/identity-core";

const ROOT = process.cwd();
function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Helpdesk Specialist Engine — Protocol, Categories & Dual Pausable SLA", () => {
  it("formata protocolo legível #TK-YYYY-NNNN com ano e zero-padding", () => {
    expect(formatTicketProtocol(42, "2026-11-23T10:00:00Z")).toBe("#TK-2026-0042");
    expect(formatTicketProtocol("105", "2026-03-10T12:00:00Z")).toBe("#TK-2026-0105");
    expect(formatTicketProtocol("ab9f", "2026-05-01T00:00:00Z")).toBe("#TK-2026-0009");
  });

  it("prioriza categorias específicas por nicho sem perder categorias universais", () => {
    const tourismCats = getCategoriesForNiche("Agência de Turismo & Viagens");
    expect(tourismCats.slice(0, 4).map((c) => c.value)).toEqual([
      "flight_change",
      "baggage",
      "refund",
      "reschedule",
    ]);

    const commerceCats = getCategoriesForNiche("Loja de Varejo e Moda");
    expect(commerceCats.slice(0, 2).map((c) => c.value)).toEqual([
      "refund",
      "defect_exchange",
    ]);
  });

  it("detecta estouro de 1ª resposta urgente e marca met após first_responded_at", () => {
    const createdAt = "2026-11-23T10:00:00.000Z";
    const nowAfter30Min = new Date("2026-11-23T10:30:00.000Z").getTime();

    const breached = computeDualSlaState(
      {
        status: "open",
        priority: "urgent",
        created_at: createdAt,
        first_responded_at: null,
      },
      nowAfter30Min,
    );
    expect(breached.isPaused).toBe(false);
    expect(breached.firstResponse.status).toBe("breached");
    expect(breached.isCritical).toBe(true);
    expect(breached.resolution.status).toBe("ok");

    const answered = computeDualSlaState(
      {
        status: "in_progress",
        priority: "urgent",
        created_at: createdAt,
        first_responded_at: "2026-11-23T10:10:00.000Z",
      },
      nowAfter30Min,
    );
    expect(answered.firstResponse.status).toBe("met");
    expect(answered.isCritical).toBe(false);
  });

  it("congela ambos relógios de SLA em Aguardando Cliente ou pausa manual", () => {
    const createdAt = "2026-11-23T08:00:00.000Z";
    const pausedAt = "2026-11-23T09:00:00.000Z";
    const nowMuchLater = new Date("2026-11-23T20:00:00.000Z").getTime();

    const waiting = computeDualSlaState(
      {
        status: "waiting_customer",
        priority: "high",
        created_at: createdAt,
        sla_due_at: "2026-11-23T12:00:00.000Z",
        sla_paused_at: pausedAt,
        sla_paused_total_seconds: 1800,
      },
      nowMuchLater,
    );

    expect(waiting.isPaused).toBe(true);
    expect(waiting.pauseReason).toBe("waiting_customer");
    expect(waiting.firstResponse.status).toBe("paused");
    expect(waiting.resolution.status).toBe("paused");
    expect(waiting.resolution.remainingMinutes).toBe(180); // 12:00 - 09:00 frozen
    expect(waiting.pausedTotalMinutes).toBe(690); // 30m base + 660m active
    expect(waiting.isCritical).toBe(false);
  });

  it("marca SLA de resolução como warning e breached quando ativo e vencendo/estourado", () => {
    const now = new Date("2026-11-23T14:30:00.000Z").getTime();

    const warning = computeDualSlaState(
      {
        status: "in_progress",
        priority: "normal",
        first_responded_at: "2026-11-23T10:00:00.000Z",
        sla_due_at: "2026-11-23T15:00:00.000Z",
      },
      now,
    );
    expect(warning.resolution.status).toBe("warning");
    expect(warning.isCritical).toBe(true);

    const breached = computeDualSlaState(
      {
        status: "in_progress",
        priority: "normal",
        first_responded_at: "2026-11-23T10:00:00.000Z",
        sla_due_at: "2026-11-23T14:00:00.000Z",
      },
      now,
    );
    expect(breached.resolution.status).toBe("breached");
    expect(breached.isCritical).toBe(true);
  });
});

describe("Helpdesk Anti-Leakage Barrier — Zero Notas Internas no Portal Público", () => {
  it("bloqueia todas as variantes de nota interna, sussurro e alertas internos", () => {
    const rawThread = [
      { id: "1", message: "Olá, preciso alterar meu voo.", is_internal: false },
      { id: "2", message: "Verificar tarifa na operadora antes de responder.", is_internal: true },
      { id: "3", message: "Nota via flag camelCase", isInternal: true },
      { id: "4", message: "Nota via tabela ticket_messages", is_internal_note: true },
      { id: "5", message: "Payload interno", payload: { is_internal: true } },
      { id: "6", message: "Sussurro", payload: { is_whisper: true } },
      { id: "7", message: "[NOTA INTERNA] Cliente VIP aguardando confirmação." },
      { id: "8", message: "[TRANSFERÊNCIA DE ATENDIMENTO] Passando para Maria." },
      { id: "9", message: "[ALERTA DE ESCALAÇÃO DE SLA] Estouro detectado." },
      { id: "10", message: "Já verificamos as opções de remarcação e enviamos abaixo.", is_internal: false },
    ];

    expect(isInternalSupportMessage(rawThread[1])).toBe(true);
    expect(isInternalSupportMessage(rawThread[6])).toBe(true);
    expect(isInternalSupportMessage(rawThread[0])).toBe(false);

    const safe = filterPublicSupportMessages(rawThread);
    expect(safe.map((m) => m.id)).toEqual(["1", "10"]);
  });
});

describe("Helpdesk Macros & Sugestão Determinística de IA via Base de Conhecimento", () => {
  it("interpola variáveis dinâmicas em macros de atendimento", () => {
    const macro = HELPDESK_DEFAULT_MACROS[0];
    const rendered = interpolateSupportMacro(macro.body, {
      cliente: "Ana Paula",
      protocolo: "#TK-2026-0088",
      empresa: "Excelência Tour",
    });
    expect(rendered).toContain("Ana Paula");
    expect(rendered).toContain("#TK-2026-0088");
    expect(rendered).toContain("Excelência Tour");
    expect(rendered).not.toContain("{{");
  });

  it("recupera trechos aderentes da base de conhecimento da loja e faz fallback limpo quando vazia", () => {
    const kb = `
Política de Bagagem: Cada passageiro tem direito a 1 mala de mão de até 10kg sem custo adicional em voos nacionais.

Política de Reembolso: Pedidos de cancelamento realizados com até 7 dias de antecedência recebem estorno integral via PIX em até 5 dias úteis.
    `;

    const matched = buildDeterministicKbReplySuggestion({
      subject: "Solicitação de reembolso cancelamento",
      lastCustomerMessage: "Quero saber o prazo do estorno via PIX",
      customerName: "Carlos",
      protocolCode: "#TK-2026-0091",
      storeName: "Excelência Tour",
      knowledgeBase: kb,
    });
    expect(matched.source).toBe("knowledge_base");
    expect(matched.matchedSnippets[0]).toContain("Política de Reembolso");
    expect(matched.suggestedReply).toContain("Carlos");
    expect(matched.suggestedReply).toContain("#TK-2026-0091");

    const fallback = buildDeterministicKbReplySuggestion({
      subject: "Dúvida geral",
      customerName: "Bruna",
      protocolCode: "#TK-2026-0092",
      storeName: "Loja Alfa",
      knowledgeBase: "",
    });
    expect(fallback.source).toBe("template");
    expect(fallback.matchedSnippets).toEqual([]);
    expect(fallback.suggestedReply).toContain("Bruna");
  });
});

describe("Tasks Analytics — Lead Time Médio, Atrasos & Produtividade por Membro", () => {
  it("calcula lead time médio, taxa no prazo, atrasos e ranking por membro ignorando arquivadas", () => {
    const now = new Date("2026-11-23T18:00:00.000Z").getTime();
    const metrics = computeTasksAnalyticsMetrics(
      [
        {
          id: "t1",
          status: "done",
          created_at: "2026-11-23T10:00:00.000Z",
          completed_at: "2026-11-23T14:00:00.000Z", // 4h lead time
          due_date: "2026-11-23T16:00:00.000Z", // on time
          assignees: [{ id: "u1", full_name: "Lucas" }],
        },
        {
          id: "t2",
          status: "done",
          created_at: "2026-11-23T08:00:00.000Z",
          completed_at: "2026-11-23T16:00:00.000Z", // 8h lead time
          due_date: "2026-11-23T15:00:00.000Z", // late
          assignees: [{ id: "u1", full_name: "Lucas" }],
        },
        {
          id: "t3",
          status: "in_progress",
          created_at: "2026-11-22T10:00:00.000Z",
          due_date: "2026-11-23T12:00:00.000Z", // overdue
          assigned_to_profile_id: "u2",
          assigned_to_name: "Mariana",
        },
        {
          id: "t4",
          status: "todo",
          created_at: "2026-11-23T12:00:00.000Z",
          due_date: "2026-11-24T12:00:00.000Z", // on time
          assigned_to_profile_id: "u2",
          assigned_to_name: "Mariana",
        },
        {
          id: "t5",
          status: "archived",
          created_at: "2026-11-01T10:00:00.000Z",
          due_date: "2026-11-02T10:00:00.000Z",
          assigned_to_profile_id: "u2",
        },
      ],
      [
        { id: "u1", full_name: "Lucas" },
        { id: "u2", full_name: "Mariana" },
      ],
      now,
    );

    expect(metrics.completedTotal).toBe(2);
    expect(metrics.avgLeadTimeHours).toBe(6); // (4 + 8) / 2
    expect(metrics.avgLeadTimeLabel).toBe("6h");
    expect(metrics.overdueCount).toBe(1);
    expect(metrics.onTimeRatePct).toBe(50); // 2 on time (t1, t4) / 4 evaluated

    expect(metrics.byMember[0]).toMatchObject({
      memberId: "u1",
      memberName: "Lucas",
      completedCount: 2,
      openCount: 0,
      overdueCount: 0,
      avgLeadTimeHours: 6,
    });
    expect(metrics.byMember[1]).toMatchObject({
      memberId: "u2",
      memberName: "Mariana",
      completedCount: 0,
      openCount: 2,
      overdueCount: 1,
    });
  });
});

describe("Multi-Tenant Isolation & Bidirectional Helpdesk ⇄ Tasks Contracts", () => {
  it("bloqueia acesso cross-tenant entre loja A e loja B via assertStoreAccess", () => {
    const staffStoreA: ServerIdentity = {
      id: "user-staff-a",
      role: "support",
      store_id: "store-a",
      memberships: [{ store_id: "store-a", role: "support" }],
    };

    expect(() => assertStoreAccess(staffStoreA, STAFF_ROLES, "store-a")).not.toThrow();
    expect(() => assertStoreAccess(staffStoreA, STAFF_ROLES, "store-b")).toThrow();

    const unauth: ServerIdentity = {
      id: null,
      role: "customer",
      store_id: null,
      memberships: [],
    };
    expect(() => assertStoreAccess(unauth, STAFF_ROLES, "store-a")).toThrow();
  });

  it("valida contratos de segurança BFF, auto-pausa SLA, notas internas e integração bidirecional", () => {
    const supportBff = readRel("src/services/support-tickets.functions.ts");
    // Proibido assertStoreAccess sem store_id alvo
    expect(supportBff).not.toMatch(/assertStoreAccess\(identity\);/);
    expect(supportBff).toContain("requireSupportStoreAccess");
    expect(supportBff).toContain("is_staff_reply: true");
    expect(supportBff).toContain("filterPublicSupportMessages");
    expect(supportBff).toContain("waiting_customer");
    expect(supportBff).toContain("assignSupportTicket");
    expect(supportBff).toContain("getSupportCustomerDossier");
    expect(supportBff).toContain("suggestSupportReplyFromKb");
    expect(supportBff).toContain("createSupportTicketFromChatThread");
    expect(supportBff).toContain("getUnifiedPublicTicketPortal");
    expect(supportBff).toContain("postPublicPortalTicketMessage");
    expect(supportBff).toContain("submitUnifiedPublicTicketCsat");

    const tasksBff = readRel("src/services/tasks.functions.ts");
    expect(tasksBff).toContain("support_ticket_notified");
    expect(tasksBff).toContain("is_internal: true");
    expect(tasksBff).toContain("linked_ticket_id");

    const storageBff = readRel("src/services/storage.functions.ts");
    expect(storageBff).toContain('"support-attachments"');
    expect(storageBff).toContain('"task-attachments"');

    const appPortalBff = readRel("src/services/branded-app-portal-actions.functions.ts");
    expect(appPortalBff).toContain("getClientAppTicketThreadFn");
    expect(appPortalBff).toContain("sendClientAppTicketReplyFn");
    expect(appPortalBff).toContain("submitClientAppTicketCsatFn");
    expect(appPortalBff).toContain("filterPublicSupportMessages");
  });

  it("valida hardening SQL/RLS retrocompatível e Storage bucket de anexos do Helpdesk", () => {
    const migration = readRel(
      "supabase/migrations/20270629000000_helpdesk_specialist_sla_macros_rls.sql",
    );
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.support_macros");
    expect(migration).toContain("FORCE ROW LEVEL SECURITY");
    expect(migration).toContain("WITH CHECK");
    expect(migration).toContain("is_internal = false");
    expect(migration).toContain("support-attachments");
    expect(migration).toContain("'waiting_customer'");
  });

  it("valida presença da UI Tri-Painel, Portal Público com CSAT, App Oficial, Waesy Talk e Métricas de Tarefas", () => {
    const workspaceSuporte = readRel("src/routes/workspace.suporte.tsx");
    expect(workspaceSuporte).toContain("HelpdeskTriPaneWorkspace");
    expect(workspaceSuporte).toContain("inbox_tri_pane");

    const triPane = readRel("src/components/support/HelpdeskTriPaneWorkspace.tsx");
    expect(triPane).toContain("bucket=\"support-attachments\"");
    expect(triPane).toContain("suggestSupportReplyFromKb");
    expect(triPane).toContain("getSupportCustomerDossier");
    expect(triPane).toContain("linkSupportTicketToTask");

    const publicPortal = readRel("src/routes/_store.chamado.$ticketId.tsx");
    expect(publicPortal).toContain("getUnifiedPublicTicketPortal");
    expect(publicPortal).toContain("postPublicPortalTicketMessage");
    expect(publicPortal).toContain("submitUnifiedPublicTicketCsat");
    expect(publicPortal).toContain("filterPublicSupportMessages");

    const accountPortal = readRel("src/routes/_store.conta.suporte.tsx");
    expect(accountPortal).toContain("submitCustomerTicketCsat");
    expect(accountPortal).toContain("filterPublicSupportMessages");

    const appPortal = readRel("src/components/branded-app/app-client-portal-chat-and-tickets.tsx");
    expect(appPortal).toContain("getClientAppTicketThreadFn");
    expect(appPortal).toContain("sendClientAppTicketReplyFn");
    expect(appPortal).toContain("submitClientAppTicketCsatFn");

    const waesyTalk = readRel("src/components/atendimento/AtendimentoChatWorkspace.tsx");
    expect(waesyTalk).toContain("createSupportTicketFromChatThread");
    expect(waesyTalk).toContain("Abrir Ticket no Helpdesk");

    const workspaceTarefas = readRel("src/routes/workspace.tarefas.tsx");
    expect(workspaceTarefas).toContain("computeTasksAnalyticsMetrics");
    expect(workspaceTarefas).toContain("Lead Time Médio");
    expect(workspaceTarefas).toContain("Produtividade por Membro");
  });

  it("permite exclusão definitiva de tarefas apenas para administradores e bloqueia geração de tarefas para contatos internos", () => {
    const tasksFnSrc = readRel("src/services/tasks.functions.ts");
    expect(tasksFnSrc).toContain("export const permanentlyDeleteWorkspaceTask");
    expect(tasksFnSrc).toContain("assertStoreAccess(identity, MANAGER_ROLES, data.store_id)");
    expect(tasksFnSrc).toMatch(/\.from\("workspace_tasks"\)\s*\.delete\(\)/);

    const detailSheetSrc = readRel("src/components/tasks/task-detail-sheet.tsx");
    expect(detailSheetSrc).toContain("canPermanentDelete");
    expect(detailSheetSrc).toContain("permanentlyDeleteWorkspaceTask");
    expect(detailSheetSrc).toContain("Excluir definitivamente");

    const tarefasSrc = readRel("src/routes/workspace.tarefas.tsx");
    expect(tarefasSrc).toContain("canPermanentDelete");
    expect(tarefasSrc).toContain('id: "archived"');
    expect(tarefasSrc).toContain("activeNonArchivedTasks");

    const routingSrc = readRel("src/services/attendance-routing-engine.server.ts");
    expect(routingSrc).toContain("shouldSkipOffHoursTaskForContact");
    expect(routingSrc).toContain("auto_off_hours_tasks_enabled === false");
    expect(routingSrc).toContain("isContactScopeSuppressed");
    expect(routingSrc).toContain("team_member_phone");

    const identityFnSrc = readRel("src/services/whatsapp-contact-identity.functions.ts");
    expect(identityFnSrc).toContain("off_hours_next_shift: true");

    const horariosSrc = readRel("src/routes/workspace.atendimento.horarios.tsx");
    expect(horariosSrc).toContain("auto_off_hours_tasks_enabled");
    expect(horariosSrc).toContain("gov-offhours-tasks");
  });
});
