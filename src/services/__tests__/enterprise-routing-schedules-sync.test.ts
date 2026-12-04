import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeNextShiftStartIso,
  evaluateIdleOverflowTransfer,
  isCompanyOpenAt,
  resolveAutoRouteForIncomingMessage,
  resolveAutoRouteForSupportTicket,
  type AgentScheduleRule,
  type CompanyScheduleConfig,
  type HolidayException,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";
import {
  routeIncomingChatConversation,
  routeSupportTicketAutomatically,
  sweepIdleAttendanceOverflow,
} from "@/services/attendance-routing-engine.server";

function createInMemoryRoutingDb(seed: {
  storeSettings?: Record<string, any>;
  departments?: any[];
  members?: any[];
  threads?: any[];
  tickets?: any[];
  tasks?: any[];
}) {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const tables: Record<string, any[]> = {
    stores: [{ id: storeId, settings: seed.storeSettings || {} }],
    chat_departments: (seed.departments || []).map((d) => ({ store_id: storeId, ...d })),
    workspace_members: (seed.members || []).map((m) => ({ store_id: storeId, is_active: true, ...m })),
    chat_threads: (seed.threads || []).map((t) => ({ store_id: storeId, ...t })),
    operator_support_tickets: (seed.tickets || []).map((t) => ({ store_id: storeId, ...t })),
    workspace_tasks: (seed.tasks || []).map((t) => ({ store_id: storeId, ...t })),
    chat_messages: [],
    operator_support_messages: [],
    chat_thread_routing_events: [],
    notifications: [],
  };

  function makeBuilder(table: string) {
    let op: "select" | "insert" | "update" = "select";
    let payload: any = null;
    const filters: Array<(row: any) => boolean> = [];
    let limitCount: number | null = null;

    const applyFilters = (rows: any[]) => rows.filter((r) => filters.every((fn) => fn(r)));

    const execute = () => {
      const list = tables[table] || (tables[table] = []);
      if (op === "select") {
        const matched = applyFilters(list);
        const sliced = limitCount !== null ? matched.slice(0, limitCount) : matched;
        return { data: sliced, error: null };
      }
      if (op === "insert") {
        const items = (Array.isArray(payload) ? payload : [payload]).map((item, idx) => ({
          id: item.id || `gen-${table}-${list.length + idx + 1}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }));
        list.push(...items);
        return { data: Array.isArray(payload) ? items : items[0], error: null };
      }
      if (op === "update") {
        const matched = applyFilters(list);
        for (const row of matched) Object.assign(row, payload);
        return { data: matched, error: null };
      }
      return { data: null, error: null };
    };

    const builder: any = {
      select: () => builder,
      insert: (val: any) => {
        op = "insert";
        payload = val;
        return builder;
      },
      update: (val: any) => {
        op = "update";
        payload = val;
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r?.[col] === val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r?.[col]));
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r?.[col] == null : r?.[col] === val));
        return builder;
      },
      not: (col: string, operator: string, val: any) => {
        if (operator === "is" && val === null) {
          filters.push((r) => r?.[col] != null);
        }
        return builder;
      },
      contains: (col: string, subset: Record<string, any>) => {
        filters.push((r) => {
          const obj = r?.[col] || {};
          return Object.entries(subset).every(([k, v]) => obj[k] === v);
        });
        return builder;
      },
      order: () => builder,
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      maybeSingle: () => {
        const res = execute();
        const first = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return Promise.resolve({ data: first, error: res.error });
      },
      single: () => {
        const res = execute();
        const first = Array.isArray(res.data) ? res.data[0] || null : res.data || null;
        return Promise.resolve({ data: first, error: res.error });
      },
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
    };
    return builder;
  }

  return {
    storeId,
    tables,
    db: {
      from: (table: string) => makeBuilder(table),
    },
  };
}

describe("Enterprise 3-Level Schedules, Auto-Routing, Overflow & Chat/Suporte/Tarefas/CRM Sync", () => {
  const companySchedule: CompanyScheduleConfig = {
    timeZone: "America/Sao_Paulo",
    weekdays: {
      0: { active: false, shifts: [] },
      1: {
        active: true,
        shifts: [
          { startTime: "08:00", endTime: "12:00" },
          { startTime: "13:30", endTime: "18:00" },
        ],
      },
      2: {
        active: true,
        shifts: [
          { startTime: "08:00", endTime: "12:00" },
          { startTime: "13:30", endTime: "18:00" },
        ],
      },
      3: { active: true, shifts: [{ startTime: "08:00", endTime: "18:00" }] },
      4: { active: true, shifts: [{ startTime: "08:00", endTime: "18:00" }] },
      5: { active: true, shifts: [{ startTime: "08:00", endTime: "18:00" }] },
      6: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }] },
    },
    holidays: [
      { date: "2026-12-25", label: "Natal", closed: true },
      { date: "2026-12-24", label: "Véspera Natal", closed: false, shifts: [{ startTime: "09:00", endTime: "13:00" }] },
    ],
  };

  it("avalia Nível 1 (múltiplos turnos + feriados fechados e especiais) e Nível 2 (herança vs plantão 24h)", () => {
    // Segunda 2026-11-23 10:00 BRT (13:00 UTC) -> turno manhã aberto
    expect(isCompanyOpenAt(new Date("2026-11-23T13:00:00.000Z"), companySchedule)).toBe(true);
    // Segunda 2026-11-23 12:30 BRT (15:30 UTC) -> intervalo de almoço fechado
    expect(isCompanyOpenAt(new Date("2026-11-23T15:30:00.000Z"), companySchedule)).toBe(false);
    // Segunda 2026-11-23 15:00 BRT (18:00 UTC) -> turno tarde aberto
    expect(isCompanyOpenAt(new Date("2026-11-23T18:00:00.000Z"), companySchedule)).toBe(true);
    // Feriado fechado 25/12 10:00 BRT -> fechado
    expect(isCompanyOpenAt(new Date("2026-12-25T13:00:00.000Z"), companySchedule)).toBe(false);
    // Feriado turno especial 24/12 10:00 BRT -> aberto; 15:00 BRT -> fechado
    expect(isCompanyOpenAt(new Date("2026-12-24T13:00:00.000Z"), companySchedule)).toBe(true);
    expect(isCompanyOpenAt(new Date("2026-12-24T18:00:00.000Z"), companySchedule)).toBe(false);

    // Nível 2: Financeiro herda empresa (fechado às 21:00 BRT) enquanto Plantão 24h permanece aberto
    const sectors: SectorScheduleRule[] = [
      {
        id: "s1",
        sectorKey: "financeiro",
        sectorName: "Financeiro",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        inheritCompanySchedule: true,
        active: true,
        awayMessage: "Financeiro retorna às 08h.",
        aiOffHoursEnabled: true,
      },
      {
        id: "s2",
        sectorKey: "plantao",
        sectorName: "Plantão 24h",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "00:00",
        endTime: "23:59",
        inheritCompanySchedule: false,
        active: true,
      },
    ];
    const nightBrt = new Date("2026-11-24T00:00:00.000Z"); // 21:00 BRT de segunda
    const finDecision = resolveAutoRouteForIncomingMessage({
      requestedSectorKey: "financeiro",
      sectorSchedules: sectors,
      agentSchedules: [],
      companySchedule,
      now: nightBrt,
    });
    expect(finDecision.mode).toBe("after_hours");
    expect(finDecision.awayMessage).toBe("Financeiro retorna às 08h.");
    expect(finDecision.activateAiOffHours).toBe(true);

    const plantaoDecision = resolveAutoRouteForIncomingMessage({
      requestedSectorKey: "plantao",
      sectorSchedules: sectors,
      agentSchedules: [],
      companySchedule,
      now: nightBrt,
    });
    expect(plantaoDecision.routed).toBe(true);
    expect(plantaoDecision.mode).toBe("sector_queue");

    // Próximo turno após feriado fechado (25/12 sexta 10:00 BRT) deve pular 25/12 e cair em 26/12 sábado 08:00 BRT (11:00 UTC)
    const nextShiftIso = computeNextShiftStartIso({
      sector: sectors[0],
      companySchedule,
      holidays: companySchedule.holidays,
      now: new Date("2026-12-25T13:00:00.000Z"),
    });
    expect(nextShiftIso).toBe("2026-12-26T11:00:00.000Z");
  });

  it("distribui automaticamente ignorando offline, pausa, ocupado, fora de turno e lotado + rotaciona Round-Robin real", () => {
    const nowMorning = new Date("2026-11-23T13:00:00.000Z"); // Segunda 10:00 BRT
    const sectors: SectorScheduleRule[] = [
      {
        id: "sec-com",
        sectorKey: "comercial",
        sectorName: "Comercial",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        routingMode: "round_robin",
        active: true,
      },
    ];

    const agents: AgentScheduleRule[] = [
      { id: "1", agentProfileId: "a-offline", agentName: "Ana Offline", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "offline", maxConcurrentChats: 5 },
      { id: "2", agentProfileId: "b-away", agentName: "Bruno Pausa", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "away", maxConcurrentChats: 5 },
      { id: "3", agentProfileId: "c-busy", agentName: "Carla Ocupada", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "busy", maxConcurrentChats: 5 },
      { id: "4", agentProfileId: "d-offshift", agentName: "Diego Tarde", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "14:00", endTime: "20:00", active: true, attendancePresence: "online", maxConcurrentChats: 5 },
      { id: "5", agentProfileId: "e-full", agentName: "Eva Lotada", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "online", maxConcurrentChats: 2, maxConcurrentTickets: 1 },
      { id: "6", agentProfileId: "f-ok-1", agentName: "Fábio Ativo", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "online", maxConcurrentChats: 5, maxConcurrentTickets: 5 },
      { id: "7", agentProfileId: "g-ok-2", agentName: "Gabi Ativa", sectorKey: "comercial", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "online", maxConcurrentChats: 5, maxConcurrentTickets: 5 },
    ];

    const first = resolveAutoRouteForIncomingMessage({
      requestedSectorKey: "comercial",
      sectorSchedules: sectors,
      agentSchedules: agents,
      activeLoadByAgentId: { "e-full": 2, "f-ok-1": 1, "g-ok-2": 1 },
      lastAssignedAgentId: null,
      now: nowMorning,
    });
    expect(first.assignedAgentId).toBe("f-ok-1");

    const second = resolveAutoRouteForIncomingMessage({
      requestedSectorKey: "comercial",
      sectorSchedules: sectors,
      agentSchedules: agents,
      activeLoadByAgentId: { "e-full": 2, "f-ok-1": 1, "g-ok-2": 1 },
      lastAssignedAgentId: first.assignedAgentId,
      now: nowMorning,
    });
    expect(second.assignedAgentId).toBe("g-ok-2");

    // Ticket respeita maxConcurrentTickets separado de maxConcurrentChats
    const ticketRoute = resolveAutoRouteForSupportTicket({
      requestedSectorKey: "comercial",
      sectorSchedules: [{ ...sectors[0], routingMode: "least_load" }],
      agentSchedules: agents,
      activeTicketLoadByAgentId: { "e-full": 1, "f-ok-1": 3, "g-ok-2": 0 },
      now: nowMorning,
    });
    expect(ticketRoute.assignedAgentId).toBe("g-ok-2");
  });

  it("executa transbordo automático por ociosidade, pausa, offline, ocupado ou fora de turno e escalona se sem atendente", () => {
    const nowMorning = new Date("2026-11-23T13:00:00.000Z"); // 10:00 BRT
    const agents: AgentScheduleRule[] = [
      { id: "1", agentProfileId: "ag-1", agentName: "Atendente 1", sectorKey: "suporte", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "online", maxConcurrentChats: 5 },
      { id: "2", agentProfileId: "ag-2", agentName: "Atendente 2", sectorKey: "suporte", days: [1, 2, 3, 4, 5], startTime: "08:00", endTime: "18:00", active: true, attendancePresence: "online", maxConcurrentChats: 5 },
    ];

    // 1. Ocioso >= 5 min -> transfere para ag-2
    const idleTransfer = evaluateIdleOverflowTransfer({
      sectorKey: "suporte",
      currentAgentId: "ag-1",
      currentAgentPresence: "online",
      idleMinutesSinceCustomerMessage: 6,
      idleOverflowMinutes: 5,
      agentSchedules: agents,
      now: nowMorning,
    });
    expect(idleTransfer.shouldTransfer).toBe(true);
    expect(idleTransfer.nextAgentId).toBe("ag-2");
    expect(idleTransfer.escalateToAiOrManager).toBe(false);

    // 2. Ocupado -> transfere imediatamente para ag-2
    const busyTransfer = evaluateIdleOverflowTransfer({
      sectorKey: "suporte",
      currentAgentId: "ag-1",
      currentAgentPresence: "busy",
      idleMinutesSinceCustomerMessage: 1,
      idleOverflowMinutes: 5,
      agentSchedules: agents,
      now: nowMorning,
    });
    expect(busyTransfer.shouldTransfer).toBe(true);
    expect(busyTransfer.nextAgentId).toBe("ag-2");

    // 3. Sem outro agente disponível -> escalona para gestor / IA de plantão
    const escalated = evaluateIdleOverflowTransfer({
      sectorKey: "suporte",
      currentAgentId: "ag-1",
      currentAgentPresence: "offline",
      idleMinutesSinceCustomerMessage: 1,
      idleOverflowMinutes: 5,
      agentSchedules: [{ ...agents[0], attendancePresence: "offline" }],
      now: nowMorning,
    });
    expect(escalated.shouldTransfer).toBe(true);
    expect(escalated.nextAgentId).toBeNull();
    expect(escalated.escalateToAiOrManager).toBe(true);
  });

  it("integra orquestrador server: persiste ponteiro Round-Robin, cria tarefa idempotente off-hours e executa sweep de transbordo em Chat + Suporte", async () => {
    const nowMorning = new Date("2026-11-23T13:00:00.000Z"); // Segunda 10:00 BRT
    const nowNight = new Date("2026-11-24T00:00:00.000Z");   // Segunda 21:00 BRT
    const { storeId, tables, db } = createInMemoryRoutingDb({
      storeSettings: {
        support_settings: {
          auto_routing_enabled: true,
          company_schedule: companySchedule,
          holidays: companySchedule.holidays,
          away_message: "Voltamos no próximo turno.",
        },
      },
      departments: [
        {
          id: "dept-com",
          slug: "comercial",
          name: "Comercial",
          is_active: true,
          routing_mode: "round_robin",
          round_robin_enabled: true,
          inherit_company_schedule: true,
          idle_overflow_minutes: 5,
          ai_off_hours_enabled: true,
          assigned_agent_ids: ["u-1", "u-2"],
          last_assigned_agent_id: null,
        },
      ],
      members: [
        { profile_id: "u-1", role: "seller", is_attendance_agent: true, attendance_presence: "online", max_concurrent_chats: 5, max_concurrent_tickets: 5, department_id: "dept-com", profiles: { full_name: "Alice" } },
        { profile_id: "u-2", role: "seller", is_attendance_agent: true, attendance_presence: "online", max_concurrent_chats: 5, max_concurrent_tickets: 5, department_id: "dept-com", profiles: { full_name: "Bruno" } },
        { profile_id: "u-mgr", role: "manager", is_attendance_agent: false, attendance_presence: "offline", profiles: { full_name: "Gestor" } },
      ],
      threads: [
        {
          id: "th-idle",
          department: "comercial",
          assigned_to_profile_id: "u-1",
          status: "open",
          last_customer_message_at: new Date(nowMorning.getTime() - 10 * 60_000).toISOString(),
          last_staff_reply_at: null,
          guest_name: "Cliente Ocioso",
          metadata: {},
        },
      ],
      tickets: [
        {
          id: "tk-idle",
          ticket_code: "SAC-1001",
          subject: "Alteração de voo",
          category: "sales",
          department_slug: "comercial",
          assigned_to_profile_id: "u-1",
          status: "open",
          first_responded_at: null,
          created_at: new Date(nowMorning.getTime() - 20 * 60_000).toISOString(),
          updated_at: new Date(nowMorning.getTime() - 20 * 60_000).toISOString(),
        },
      ],
    });

    // 1. Roteamento Round-Robin persistido entre duas chamadas consecutivas
    const r1 = await routeIncomingChatConversation({
      db,
      storeId,
      threadId: "th-new-1",
      requestedSectorSlug: "comercial",
      isNewThread: true,
      now: nowMorning,
    });
    expect(r1.assignedAgentId).toBe("u-1");
    expect(tables.chat_departments[0].last_assigned_agent_id).toBe("u-1");

    const r2 = await routeIncomingChatConversation({
      db,
      storeId,
      threadId: "th-new-2",
      requestedSectorSlug: "comercial",
      isNewThread: true,
      now: nowMorning,
    });
    expect(r2.assignedAgentId).toBe("u-2");
    expect(tables.chat_departments[0].last_assigned_agent_id).toBe("u-2");

    // 2. Fora do horário cria tarefa pendente idempotente para próximo turno
    const off1 = await routeIncomingChatConversation({
      db,
      storeId,
      threadId: "th-night",
      requestedSectorSlug: "comercial",
      customerName: "Cliente Noite",
      isNewThread: true,
      now: nowNight,
    });
    expect(off1.decision.mode).toBe("after_hours");
    expect(off1.decision.activateAiOffHours).toBe(true);
    expect(tables.workspace_tasks.length).toBe(1);

    // Segunda mensagem na mesma conversa off-hours NÃO duplica a tarefa
    await routeIncomingChatConversation({
      db,
      storeId,
      threadId: "th-night",
      requestedSectorSlug: "comercial",
      customerName: "Cliente Noite",
      isNewThread: true,
      now: nowNight,
    });
    expect(tables.workspace_tasks.length).toBe(1);

    // 3. Roteamento automático de Support Ticket
    const tkRoute = await routeSupportTicketAutomatically({
      db,
      storeId,
      category: "sales",
      now: nowMorning,
    });
    expect(tkRoute.departmentSlug).toBe("comercial");
    expect(["u-1", "u-2"]).toContain(tkRoute.assignedToProfileId);

    // 4. Sweep de transbordo redistribui thread ociosa e ticket ocioso de u-1 -> u-2 com whisper + evento + notificação
    const sweep = await sweepIdleAttendanceOverflow({ db, storeId, now: nowMorning });
    expect(sweep.transferredThreads).toBe(1);
    expect(sweep.transferredTickets).toBe(1);
    expect(tables.chat_threads[0].assigned_to_profile_id).toBe("u-2");
    expect(tables.operator_support_tickets[0].assigned_to_profile_id).toBe("u-2");
    expect(tables.chat_messages.some((m) => m.message.includes("[Transbordo Automático]"))).toBe(true);
    expect(tables.operator_support_messages.some((m) => m.message.includes("[Transbordo Automático]"))).toBe(true);
    expect(tables.chat_thread_routing_events.length).toBeGreaterThanOrEqual(2);
    expect(tables.notifications.some((n) => n.user_id === "u-2")).toBe(true);
  });

  it("valida contratos estruturais de Migration SQL, RLS, comunicação Chat <-> Suporte <-> Tarefas <-> CRM e limpeza visual", () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    // 1. Migration SQL retrocompatível e RLS seguro
    const sql = read("supabase/migrations/20270702000000_enterprise_multilevel_routing_schedules_and_sync.sql");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS last_assigned_agent_id");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS max_concurrent_tickets");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS attendance_schedule");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.chat_thread_routing_events");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/ALTER TABLE public\.store_members/i);
    expect(sql).toContain("NOTIFY pgrst, 'reload schema'");

    // 2. Vínculo vivo Chat <-> Suporte <-> Tarefas <-> CRM
    const suporteRoute = read("src/routes/workspace.suporte.tsx");
    expect(suporteRoute).toContain("linkSupportTicketToTask");
    expect(suporteRoute).not.toContain("createLinkedCustomerTask");
    expect(suporteRoute).toContain("validateSearch");

    const tarefasRoute = read("src/routes/workspace.tarefas.tsx");
    expect(tarefasRoute).toContain("validateSearch");
    expect(tarefasRoute).toContain("deepTaskId");

    const taskDetail = read("src/components/tasks/task-detail-sheet.tsx");
    expect(taskDetail).toContain("customFields.linked_ticket_id");
    expect(taskDetail).toContain("customFields.thread_id");

    const tasksService = read("src/services/tasks.functions.ts");
    expect(tasksService).toContain("store_support_tickets");
    expect(tasksService).toContain("chat_thread_notified");
    expect(tasksService).toContain("/workspace/suporte?ticketId=");

    const transferModal = read("src/components/chat/TransferChatThreadModal.tsx");
    expect(transferModal).toContain("transferChatThread");

    const chatWs = read("src/components/atendimento/AtendimentoChatWorkspace.tsx");
    expect(chatWs).toContain("Abrir Ticket de Suporte");
    expect(chatWs).toContain("departmentLabels={departmentLabels}");
    expect(chatWs).toContain('{ id: "offline", label: "Offline"');

    // 3. Limpeza visual e zero raw <select> em horários/filas/atendentes
    const horarios = read("src/routes/workspace.atendimento.horarios.tsx");
    expect(horarios).not.toContain("<select");
    expect(horarios).not.toContain("Comercial & Vendas");
    expect(horarios).toContain("company_schedule");
    expect(horarios).toContain("runAttendanceOverflowSweep");

    const filas = read("src/routes/workspace.atendimento.filas.tsx");
    expect(filas).not.toContain("Editar Setor & Fila");
    expect(filas).not.toContain('type="checkbox"');
    expect(filas).toContain("inheritCompanySchedule");

    const atendentes = read("src/routes/workspace.atendimento.atendentes.tsx");
    expect(atendentes).toContain("onError");
    expect(atendentes).toContain("maxConcurrentTickets");
  });
});
