/**
 * attendance-routing-engine.server.ts — Motor Único Enterprise de Expediente (3 Níveis),
 * Distribuição Automática (Round-Robin / Menor Carga), Transbordo Anti-Fila Parada e
 * Handoff IA <-> Humano conectado à escala real.
 */
import {
  extractGovernanceAgentPermission,
  resolveEffectiveConcurrencyLimit,
} from "@/lib/atendimento/concurrency-limits";
import { isContactScopeSuppressed } from "@/lib/whatsapp-contact-scope";
import { buildCanonicalPhoneVariants } from "@/lib/whatsapp-canonical-phone";
import {
  computeNextShiftStartIso,
  DEFAULT_COMPANY_SCHEDULE,
  evaluateIdleOverflowTransfer,
  normalizeDepartmentRoutingMode,
  parseDepartmentScheduleDays,
  resolveAutoRouteForIncomingMessage,
  resolveAutoRouteForSupportTicket,
  type AgentScheduleRule,
  type AttendancePresenceStatus,
  type AutoRoutingDecision,
  type CompanyScheduleConfig,
  type ScheduleHolidayException,
  type ScheduleShift,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";

export interface StoreRoutingSnapshot {
  storeId: string;
  autoRoutingEnabled: boolean;
  autoReplyEnabled: boolean;
  globalAwayMessage: string;
  companySchedule: CompanyScheduleConfig;
  holidays: ScheduleHolidayException[];
  sectors: SectorScheduleRule[];
  departmentsBySlug: Map<string, any>;
  departmentsByInstanceId: Map<string, any>;
  agentSchedules: AgentScheduleRule[];
  presenceByAgentId: Map<string, AttendancePresenceStatus>;
  memberNameById: Map<string, string>;
  managerIds: string[];
  chatLoadByAgentId: Record<string, number>;
  ticketLoadByAgentId: Record<string, number>;
}

function asArray<T = any>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

function normalizePresence(raw: unknown): AttendancePresenceStatus {
  if (raw === "online" || raw === "busy" || raw === "away" || raw === "offline") {
    return raw;
  }
  return "online";
}

function normalizeShifts(raw: unknown): ScheduleShift[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .map((item: any) => ({
      startTime: String(item?.startTime || item?.start || "").trim(),
      endTime: String(item?.endTime || item?.end || "").trim(),
    }))
    .filter((s) => /^\d{1,2}:\d{2}$/.test(s.startTime) && /^\d{1,2}:\d{2}$/.test(s.endTime));
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeCompanySchedule(
  rawCompany: unknown,
  legacySupportSchedules: unknown,
  holidays: ScheduleHolidayException[],
): CompanyScheduleConfig {
  const obj = asObject(rawCompany);
  if (obj.weekdays && typeof obj.weekdays === "object") {
    const weekdays: CompanyScheduleConfig["weekdays"] = {};
    for (let d = 0; d <= 6; d++) {
      const entry = asObject(obj.weekdays[d] ?? obj.weekdays[String(d)]);
      const shifts = normalizeShifts(entry.shifts) || [];
      weekdays[d] = {
        active: Boolean(entry.active) && shifts.length > 0,
        shifts,
      };
    }
    return {
      timeZone: typeof obj.timeZone === "string" && obj.timeZone.trim() ? obj.timeZone.trim() : "America/Sao_Paulo",
      weekdays,
      holidays: holidays.length > 0 ? holidays : asArray<ScheduleHolidayException>(obj.holidays),
    };
  }

  // Fallback retrocompatível a partir das linhas legadas support_schedules
  const legacy = asArray<{ day?: string; hours?: string; active?: boolean }>(legacySupportSchedules);
  if (legacy.length > 0) {
    const weekdays: CompanyScheduleConfig["weekdays"] = {};
    for (let d = 0; d <= 6; d++) {
      weekdays[d] = { active: false, shifts: [] };
    }
    for (const row of legacy) {
      if (!row?.active) continue;
      const days = parseDepartmentScheduleDays(row.day);
      const matches = [...String(row.hours || "").matchAll(/(\d{1,2}:\d{2})\s*(?:às|as|-|–|até|ate)\s*(\d{1,2}:\d{2})/gi)];
      const shifts: ScheduleShift[] = matches.map((m) => ({
        startTime: m[1].padStart(5, "0"),
        endTime: m[2].padStart(5, "0"),
      }));
      const effectiveShifts = shifts.length > 0 ? shifts : [{ startTime: "08:00", endTime: "18:00" }];
      for (const d of days) {
        weekdays[d] = { active: true, shifts: effectiveShifts };
      }
    }
    return {
      timeZone: "America/Sao_Paulo",
      weekdays,
      holidays,
    };
  }

  return {
    ...DEFAULT_COMPANY_SCHEDULE,
    holidays,
  };
}

export async function loadStoreRoutingSnapshot(
  db: any,
  storeId: string,
): Promise<StoreRoutingSnapshot> {
  const openChatsQuery = db
    .from("chat_threads")
    .select("assigned_to_profile_id")
    .eq("store_id", storeId)
    .eq("status", "open");
  const openTicketsQuery = db
    .from("operator_support_tickets")
    .select("assigned_to_profile_id")
    .eq("store_id", storeId)
    .in("status", ["open", "in_progress"]);

  const [storeRes, deptRes, membersRes, openChatsRes, openTicketsRes] = await Promise.all([
    db.from("stores").select("id, settings").eq("id", storeId).maybeSingle(),
    db
      .from("chat_departments")
      .select(
        "id, store_id, slug, name, is_active, routing_mode, whatsapp_instance_id, schedule_start, schedule_end, schedule_days, away_message, auto_greeting_message, ai_sdr_enabled, round_robin_enabled, assigned_agent_ids, inherit_company_schedule, schedule_shifts, idle_overflow_minutes, ai_off_hours_enabled, fallback_sector_slug, last_assigned_agent_id, schedule_timezone",
      )
      .eq("store_id", storeId)
      .order("created_at", { ascending: true }),
    db
      .from("workspace_members")
      .select(
        "profile_id, role, is_active, is_attendance_agent, attendance_presence, max_concurrent_chats, max_concurrent_tickets, attendance_schedule, department_id, default_department_slug, profiles(full_name)",
      )
      .eq("store_id", storeId)
      .eq("is_active", true),
    (typeof openChatsQuery.not === "function"
      ? openChatsQuery.not("assigned_to_profile_id", "is", null)
      : openChatsQuery
    ).limit(2000),
    (typeof openTicketsQuery.not === "function"
      ? openTicketsQuery.not("assigned_to_profile_id", "is", null)
      : openTicketsQuery
    ).limit(2000),
  ]);

  const settings = asObject(storeRes?.data?.settings);
  const supportSettings = asObject(settings.support_settings);
  const rawHolidays = asArray<ScheduleHolidayException>(supportSettings.holidays);
  const companySchedule = normalizeCompanySchedule(
    supportSettings.company_schedule,
    supportSettings.support_schedules,
    rawHolidays,
  );
  const holidays = companySchedule.holidays || rawHolidays;

  const departments = asArray<any>(deptRes?.data);
  const departmentsBySlug = new Map<string, any>();
  const departmentsById = new Map<string, any>();
  const departmentsByInstanceId = new Map<string, any>();

  for (const d of departments) {
    if (d?.slug) departmentsBySlug.set(String(d.slug), d);
    if (d?.id) departmentsById.set(String(d.id), d);
    if (d?.whatsapp_instance_id) departmentsByInstanceId.set(String(d.whatsapp_instance_id), d);
  }

  const rawSettingsSectors = asArray<SectorScheduleRule>(supportSettings.sector_schedules);
  const settingsSectorByKey = new Map<string, SectorScheduleRule>();
  for (const sec of rawSettingsSectors) {
    if (sec?.sectorKey) settingsSectorByKey.set(sec.sectorKey, sec);
  }

  // Unified Level 2 Sectors: chat_departments is SSOT, enriched by any sector_schedules overrides
  const sectors: SectorScheduleRule[] = [];
  const seenSectorKeys = new Set<string>();

  for (const d of departments) {
    const slug = String(d.slug || "").trim();
    if (!slug) continue;
    seenSectorKeys.add(slug);
    const extra = settingsSectorByKey.get(slug);
    const deptShifts = normalizeShifts(d.schedule_shifts) || normalizeShifts(extra?.shifts);
    const startTime = String(d.schedule_start || extra?.startTime || "08:00");
    const endTime = String(d.schedule_end || extra?.endTime || "18:00");
    const days =
      Array.isArray(extra?.days) && extra.days.length > 0
        ? extra.days
        : parseDepartmentScheduleDays(d.schedule_days);
    const routingMode =
      d.routing_mode === "round_robin" || d.round_robin_enabled === true
        ? "round_robin"
        : extra?.routingMode
          ? normalizeDepartmentRoutingMode(extra.routingMode)
          : normalizeDepartmentRoutingMode(d.routing_mode);

    sectors.push({
      id: String(d.id || extra?.id || slug),
      sectorKey: slug,
      sectorName: String(d.name || extra?.sectorName || slug),
      days,
      startTime,
      endTime,
      shifts: deptShifts,
      inheritCompanySchedule:
        typeof d.inherit_company_schedule === "boolean"
          ? d.inherit_company_schedule
          : Boolean(extra?.inheritCompanySchedule),
      routingMode,
      idleOverflowMinutes: Math.max(1, Number(d.idle_overflow_minutes ?? extra?.idleOverflowMinutes ?? 5)),
      aiOffHoursEnabled:
        typeof d.ai_off_hours_enabled === "boolean"
          ? d.ai_off_hours_enabled
          : extra?.aiOffHoursEnabled !== false,
      active: d.is_active !== false,
      fallbackSectorKey: d.fallback_sector_slug || extra?.fallbackSectorKey || null,
      awayMessage: d.away_message || extra?.awayMessage || null,
    });
  }

  for (const extra of rawSettingsSectors) {
    if (!extra?.sectorKey || seenSectorKeys.has(extra.sectorKey)) continue;
    seenSectorKeys.add(extra.sectorKey);
    sectors.push({
      ...extra,
      routingMode: normalizeDepartmentRoutingMode(extra.routingMode),
      idleOverflowMinutes: Math.max(1, Number(extra.idleOverflowMinutes ?? 5)),
    });
  }

  // Unified Level 3 Agents: workspace_members + explicit agent_schedules
  const members = asArray<any>(membersRes?.data);
  const memberById = new Map<string, any>();
  const presenceByAgentId = new Map<string, AttendancePresenceStatus>();
  const memberNameById = new Map<string, string>();
  const managerIds: string[] = [];

  for (const m of members) {
    const pid = String(m.profile_id || "");
    if (!pid) continue;
    memberById.set(pid, m);
    presenceByAgentId.set(pid, normalizePresence(m.attendance_presence));
    const prof = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    memberNameById.set(pid, String(prof?.full_name || "Atendente"));
    if (["owner", "admin", "manager"].includes(String(m.role || ""))) {
      managerIds.push(pid);
    }
  }

  const rawAgentSchedules = asArray<AgentScheduleRule>(supportSettings.agent_schedules);
  const agentSchedules: AgentScheduleRule[] = [];
  const coveredAgentSectorPairs = new Set<string>();

  // 1) Explicit agent_schedules from support_settings, intersected with live workspace_members status
  for (const rule of rawAgentSchedules) {
    const pid = String(rule.agentProfileId || "");
    if (!pid) continue;
    const member = memberById.get(pid);
    // Respect is_attendance_agent === false
    if (member && member.is_attendance_agent === false) continue;

    const govPerm = extractGovernanceAgentPermission(settings, pid);
    const resolvedMaxChats = resolveEffectiveConcurrencyLimit(
      member?.max_concurrent_chats,
      govPerm?.maxConcurrentChats !== undefined ? govPerm.maxConcurrentChats : rule.maxConcurrentChats,
    );
    const resolvedMaxTickets = resolveEffectiveConcurrencyLimit(
      member?.max_concurrent_tickets,
      govPerm?.maxConcurrentTickets !== undefined ? govPerm.maxConcurrentTickets : rule.maxConcurrentTickets,
    );

    coveredAgentSectorPairs.add(`${pid}::${rule.sectorKey}`);
    agentSchedules.push({
      ...rule,
      agentName: memberNameById.get(pid) || rule.agentName || "Atendente",
      attendancePresence: member ? normalizePresence(member.attendance_presence) : normalizePresence(rule.attendancePresence),
      maxConcurrentChats: resolvedMaxChats,
      maxConcurrentTickets: resolvedMaxTickets,
      shifts: normalizeShifts(rule.shifts),
    });
  }

  // 2) Active attendance members from workspace_members (using their own attendance_schedule or department schedule)
  for (const m of members) {
    const pid = String(m.profile_id || "");
    if (!pid || m.is_attendance_agent === false) continue;
    const presence = normalizePresence(m.attendance_presence);
    const govPerm = extractGovernanceAgentPermission(settings, pid);
    const maxChats = resolveEffectiveConcurrencyLimit(
      m.max_concurrent_chats,
      govPerm?.maxConcurrentChats,
    );
    const maxTickets = resolveEffectiveConcurrencyLimit(
      m.max_concurrent_tickets,
      govPerm?.maxConcurrentTickets,
    );
    const agentName = memberNameById.get(pid) || "Atendente";

    // Determine all sectors this member belongs to
    const memberSectors = new Set<string>();
    if (m.department_id && departmentsById.has(String(m.department_id))) {
      memberSectors.add(String(departmentsById.get(String(m.department_id)).slug));
    }
    if (m.default_department_slug) {
      memberSectors.add(String(m.default_department_slug));
    }
    for (const d of departments) {
      const assigned = asArray<string>(d.assigned_agent_ids);
      if (assigned.includes(pid) && d.slug) {
        memberSectors.add(String(d.slug));
      }
    }
    if (memberSectors.size === 0 && sectors.length > 0) {
      memberSectors.add(sectors[0].sectorKey);
    }

    const memberOwnSchedule = asArray<any>(m.attendance_schedule);

    for (const sectorKey of memberSectors) {
      if (coveredAgentSectorPairs.has(`${pid}::${sectorKey}`)) continue;
      coveredAgentSectorPairs.add(`${pid}::${sectorKey}`);

      const secRule = sectors.find((s) => s.sectorKey === sectorKey);
      // Extract personal shift windows from workspace_members.attendance_schedule if configured
      const personalActiveEntries = memberOwnSchedule.filter(
        (entry) => entry && entry.active !== false && Array.isArray(entry.days) && entry.days.length > 0,
      );

      if (personalActiveEntries.length > 0) {
        for (let idx = 0; idx < personalActiveEntries.length; idx++) {
          const entry = personalActiveEntries[idx];
          const shifts = normalizeShifts(entry.shifts);
          agentSchedules.push({
            id: `wm_${pid}_${sectorKey}_${idx}`,
            agentProfileId: pid,
            agentName,
            sectorKey,
            days: entry.days.map(Number).filter((n: number) => n >= 0 && n <= 6),
            startTime: String(entry.startTime || shifts?.[0]?.startTime || "08:00"),
            endTime: String(entry.endTime || shifts?.[0]?.endTime || "18:00"),
            shifts,
            active: true,
            attendancePresence: presence,
            maxConcurrentChats: maxChats,
            maxConcurrentTickets: maxTickets,
          });
        }
      } else {
        agentSchedules.push({
          id: `wm_${pid}_${sectorKey}`,
          agentProfileId: pid,
          agentName,
          sectorKey,
          days: secRule?.days && secRule.days.length > 0 ? secRule.days : [0, 1, 2, 3, 4, 5, 6],
          startTime: secRule?.startTime || "00:00",
          endTime: secRule?.endTime || "23:59",
          shifts: secRule?.shifts,
          active: true,
          attendancePresence: presence,
          maxConcurrentChats: maxChats,
          maxConcurrentTickets: maxTickets,
        });
      }
    }
  }

  const chatLoadByAgentId: Record<string, number> = {};
  for (const row of asArray<{ assigned_to_profile_id?: string }>(openChatsRes?.data)) {
    const id = row.assigned_to_profile_id;
    if (id) chatLoadByAgentId[id] = (chatLoadByAgentId[id] || 0) + 1;
  }

  const ticketLoadByAgentId: Record<string, number> = {};
  for (const row of asArray<{ assigned_to_profile_id?: string }>(openTicketsRes?.data)) {
    const id = row.assigned_to_profile_id;
    if (id) ticketLoadByAgentId[id] = (ticketLoadByAgentId[id] || 0) + 1;
  }

  return {
    storeId,
    autoRoutingEnabled: supportSettings.auto_routing_enabled !== false,
    autoReplyEnabled: Boolean(supportSettings.auto_reply_enabled),
    globalAwayMessage:
      typeof supportSettings.away_message === "string" && supportSettings.away_message.trim()
        ? supportSettings.away_message.trim()
        : "Nosso atendimento retorna no próximo horário útil.",
    companySchedule,
    holidays,
    sectors,
    departmentsBySlug,
    departmentsByInstanceId,
    agentSchedules,
    presenceByAgentId,
    memberNameById,
    managerIds,
    chatLoadByAgentId,
    ticketLoadByAgentId,
  };
}

export async function recordRoutingEvent(
  db: any,
  payload: {
    storeId: string;
    entityType: "chat_thread" | "support_ticket";
    entityId: string;
    eventType:
      | "auto_assigned"
      | "idle_overflow"
      | "offline_overflow"
      | "after_hours_ai"
      | "after_hours_task"
      | "fallback_sector"
      | "manual_transfer"
      | "sla_escalation";
    departmentSlug?: string | null;
    fromProfileId?: string | null;
    toProfileId?: string | null;
    reason: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await db.from("chat_thread_routing_events").insert({
      store_id: payload.storeId,
      entity_type: payload.entityType,
      entity_id: payload.entityId,
      event_type: payload.eventType,
      department_slug: payload.departmentSlug || null,
      from_profile_id: payload.fromProfileId || null,
      to_profile_id: payload.toProfileId || null,
      reason: payload.reason,
      metadata: payload.metadata || {},
    });
  } catch (err) {
    console.warn("[attendance-routing-engine] Falha ao registrar evento de roteamento:", err);
  }
}

async function persistDepartmentLastAssignedAgent(
  db: any,
  storeId: string,
  sectorKey: string | null,
  agentId: string | null,
): Promise<void> {
  if (!sectorKey || !agentId) return;
  try {
    await db
      .from("chat_departments")
      .update({ last_assigned_agent_id: agentId, updated_at: new Date().toISOString() })
      .eq("store_id", storeId)
      .eq("slug", sectorKey);
  } catch (err) {
    console.warn("[attendance-routing-engine] Falha ao atualizar ponteiro round-robin:", err);
  }
}

async function shouldSkipOffHoursTaskForContact(params: {
  db: any;
  storeId: string;
  threadId: string;
  customerPhone?: string | null;
  customerId?: string | null;
  leadId?: string | null;
}): Promise<string | null> {
  try {
    const { data: storeRow } = await params.db
      .from("stores")
      .select("settings")
      .eq("id", params.storeId)
      .maybeSingle();
    const supportSettings = (storeRow?.settings as any)?.support_settings || {};
    if (supportSettings.auto_off_hours_tasks_enabled === false) {
      return "auto_off_hours_tasks_disabled";
    }

    const { data: threadRow } = await params.db
      .from("chat_threads")
      .select("thread_type, metadata")
      .eq("id", params.threadId)
      .eq("store_id", params.storeId)
      .maybeSingle();
    const threadMeta = (threadRow?.metadata || {}) as Record<string, any>;
    if (
      threadRow?.thread_type === "internal" ||
      threadMeta.suppress_lead_capture === true ||
      isContactScopeSuppressed(threadMeta.contact_scope)
    ) {
      return "thread_internal_or_suppressed";
    }

    if (params.leadId) {
      const { data: leadRow } = await params.db
        .from("leads_crm")
        .select("status, custom_fields")
        .eq("id", params.leadId)
        .eq("store_id", params.storeId)
        .maybeSingle();
      if (
        leadRow?.status === "ignored" ||
        (leadRow?.custom_fields as any)?.ignored_as_non_lead === true ||
        isContactScopeSuppressed((leadRow?.custom_fields as any)?.contact_scope)
      ) {
        return "lead_ignored_or_suppressed";
      }
    }

    if (params.customerPhone) {
      const variants = buildCanonicalPhoneVariants(params.customerPhone).slice(0, 8);
      if (variants.length > 0) {
        const { data: identityRows } = await params.db
          .from("whatsapp_contact_identities")
          .select("contact_scope, suppress_lead_capture")
          .eq("store_id", params.storeId)
          .in("phone_e164", variants)
          .limit(5);
        for (const idRow of identityRows || []) {
          if (idRow?.suppress_lead_capture === true || isContactScopeSuppressed(idRow?.contact_scope)) {
            return "identity_internal_or_suppressed";
          }
        }
      }

      const incomingDigits = String(params.customerPhone).replace(/\D/g, "").slice(-8);
      if (incomingDigits.length === 8) {
        const { data: teamRows } = await params.db
          .from("store_team_members")
          .select("profile_id, profiles ( phone )")
          .eq("store_id", params.storeId)
          .eq("is_active", true);
        for (const member of teamRows || []) {
          const memberPhone = String((member as any)?.profiles?.phone || "").replace(/\D/g, "").slice(-8);
          if (memberPhone && memberPhone === incomingDigits) {
            return "team_member_phone";
          }
        }
      }
    }
  } catch {
    // Falha na verificação defensiva não deve quebrar o roteamento principal
  }
  return null;
}

/**
 * Cria tarefa pendente idempotente no início do próximo turno útil quando uma conversa
 * entra fora do expediente ou sem atendentes ativos disponíveis.
 */
export async function ensureOffHoursNextShiftTask(params: {
  db: any;
  storeId: string;
  threadId: string;
  sector: SectorScheduleRule | null;
  companySchedule: CompanyScheduleConfig;
  holidays: ScheduleHolidayException[];
  customerName?: string | null;
  customerPhone?: string | null;
  customerId?: string | null;
  leadId?: string | null;
  managerIds?: string[];
  now?: Date;
}): Promise<{ created: boolean; taskId?: string; dueDate: string; skippedReason?: string }> {
  const dueDate = computeNextShiftStartIso({
    sector: params.sector,
    companySchedule: params.companySchedule,
    holidays: params.holidays,
    now: params.now,
  });

  const skipReason = await shouldSkipOffHoursTaskForContact({
    db: params.db,
    storeId: params.storeId,
    threadId: params.threadId,
    customerPhone: params.customerPhone,
    customerId: params.customerId,
    leadId: params.leadId,
  });
  if (skipReason) {
    return { created: false, dueDate, skippedReason: skipReason };
  }

  try {
    const { data: existing } = await params.db
      .from("workspace_tasks")
      .select("id")
      .eq("store_id", params.storeId)
      .in("status", ["todo", "in_progress", "review"])
      .contains("custom_fields", { thread_id: params.threadId, off_hours_next_shift: true })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      return { created: false, taskId: existing.id, dueDate };
    }

    const sectorLabel = params.sector?.sectorName || "Atendimento";
    const contactLabel = params.customerName || params.customerPhone || "Cliente";
    const assigneeId = params.managerIds?.[0] || null;
    const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data: created } = await params.db
      .from("workspace_tasks")
      .insert({
        store_id: params.storeId,
        task_code: taskCode,
        assigned_to_profile_id: assigneeId,
        assignee_ids: assigneeId ? [assigneeId] : [],
        title: `Retornar ${contactLabel} (${sectorLabel} — próximo turno)`,
        description: `Conversa recebida fora do expediente ou sem atendente ativo no setor ${sectorLabel}. Retomar no início do próximo turno útil.`,
        priority: "high",
        status: "todo",
        kanban_column_id: "todo",
        due_date: dueDate,
        context_type: params.leadId ? "lead" : "customer",
        context_id: params.leadId || params.customerId || params.threadId,
        context_label: contactLabel,
        crm_lead_id: params.leadId || null,
        customer_id: params.customerId || null,
        tags: ["plantao", "fora-expediente", params.sector?.sectorKey || "atendimento"],
        custom_fields: {
          thread_id: params.threadId,
          assigned_sector: params.sector?.sectorKey || null,
          off_hours_next_shift: true,
        },
      })
      .select("id")
      .maybeSingle();

    if (created?.id) {
      await recordRoutingEvent(params.db, {
        storeId: params.storeId,
        entityType: "chat_thread",
        entityId: params.threadId,
        eventType: "after_hours_task",
        departmentSlug: params.sector?.sectorKey || null,
        toProfileId: assigneeId,
        reason: `Tarefa ${taskCode} agendada para o início do próximo turno (${dueDate}).`,
        metadata: { task_id: created.id, due_date: dueDate },
      });
      return { created: true, taskId: created.id, dueDate };
    }
  } catch (err) {
    console.warn("[attendance-routing-engine] Falha ao criar tarefa de próximo turno:", err);
  }

  return { created: false, dueDate };
}

export async function routeIncomingChatConversation(params: {
  db: any;
  storeId: string;
  threadId?: string | null;
  channelInstanceId?: string | null;
  requestedSectorSlug?: string | null;
  currentAssignedAgentId?: string | null;
  currentDepartment?: string | null;
  lastCustomerMessageAt?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerId?: string | null;
  leadId?: string | null;
  isNewThread?: boolean;
  now?: Date;
}): Promise<{
  department: string;
  assignedAgentId: string | null;
  assignedAgentName: string | null;
  decision: AutoRoutingDecision;
  overflowed: boolean;
  routingMetadata: Record<string, unknown>;
  nextShiftTaskDueDate: string | null;
}> {
  const now = params.now || new Date();
  const snapshot = await loadStoreRoutingSnapshot(params.db, params.storeId);

  const instanceDept = params.channelInstanceId
    ? snapshot.departmentsByInstanceId.get(params.channelInstanceId)
    : null;
  const resolvedRequestedSector =
    params.requestedSectorSlug ||
    instanceDept?.slug ||
    params.currentDepartment ||
    null;

  const targetDeptRow = resolvedRequestedSector
    ? snapshot.departmentsBySlug.get(resolvedRequestedSector)
    : snapshot.sectors[0]
      ? snapshot.departmentsBySlug.get(snapshot.sectors[0].sectorKey)
      : null;

  // Caso 1: Thread existente já atribuída -> verificar se agente atual ficou offline/away/busy/fora de turno ou ocioso
  if (!params.isNewThread && params.currentAssignedAgentId) {
    const sectorKey = resolvedRequestedSector || snapshot.sectors[0]?.sectorKey || "geral";
    const secRule = snapshot.sectors.find((s) => s.sectorKey === sectorKey) || null;
    const currentPresence = snapshot.presenceByAgentId.get(params.currentAssignedAgentId) ?? "offline";
    const idleMinutes = params.lastCustomerMessageAt
      ? Math.max(0, (now.getTime() - new Date(params.lastCustomerMessageAt).getTime()) / 60_000)
      : 0;

    const overflow = evaluateIdleOverflowTransfer({
      sectorKey,
      currentAgentId: params.currentAssignedAgentId,
      currentAgentPresence: currentPresence,
      idleMinutesSinceCustomerMessage: idleMinutes,
      idleOverflowMinutes: secRule?.idleOverflowMinutes ?? 5,
      agentSchedules: snapshot.agentSchedules,
      activeLoadByAgentId: snapshot.chatLoadByAgentId,
      routingMode: secRule?.routingMode || "least_load",
      fallbackSectorKey: secRule?.fallbackSectorKey || null,
      holidays: snapshot.holidays,
      workloadKind: "chat",
      now,
      timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
    });

    if (!overflow.shouldTransfer) {
      return {
        department: sectorKey,
        assignedAgentId: params.currentAssignedAgentId,
        assignedAgentName: snapshot.memberNameById.get(params.currentAssignedAgentId) || null,
        overflowed: false,
        decision: {
          routed: true,
          mode: "agent",
          sectorKey,
          sectorName: secRule?.sectorName || sectorKey,
          assignedAgentId: params.currentAssignedAgentId,
          assignedAgentName: snapshot.memberNameById.get(params.currentAssignedAgentId) || null,
          awayMessage: null,
          activateAiOffHours: false,
          reason: overflow.reason,
        },
        routingMetadata: {},
        nextShiftTaskDueDate: null,
      };
    }

    if (overflow.nextAgentId) {
      await persistDepartmentLastAssignedAgent(params.db, params.storeId, overflow.nextSectorKey, overflow.nextAgentId);
      if (params.threadId) {
        await recordRoutingEvent(params.db, {
          storeId: params.storeId,
          entityType: "chat_thread",
          entityId: params.threadId,
          eventType: currentPresence !== "online" ? "offline_overflow" : "idle_overflow",
          departmentSlug: overflow.nextSectorKey,
          fromProfileId: params.currentAssignedAgentId,
          toProfileId: overflow.nextAgentId,
          reason: overflow.reason,
        });
      }
    }

    let nextShiftTaskDueDate: string | null = null;
    if (overflow.escalateToAiOrManager && params.threadId) {
      const taskRes = await ensureOffHoursNextShiftTask({
        db: params.db,
        storeId: params.storeId,
        threadId: params.threadId,
        sector: secRule,
        companySchedule: snapshot.companySchedule,
        holidays: snapshot.holidays,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerId: params.customerId,
        leadId: params.leadId,
        managerIds: snapshot.managerIds,
        now,
      });
      nextShiftTaskDueDate = taskRes.dueDate;
    }

    return {
      department: overflow.nextSectorKey,
      assignedAgentId: overflow.nextAgentId,
      assignedAgentName: overflow.nextAgentName,
      overflowed: true,
      decision: {
        routed: Boolean(overflow.nextAgentId),
        mode: overflow.nextAgentId ? "agent" : "after_hours",
        sectorKey: overflow.nextSectorKey,
        sectorName: secRule?.sectorName || overflow.nextSectorKey,
        assignedAgentId: overflow.nextAgentId,
        assignedAgentName: overflow.nextAgentName,
        awayMessage: overflow.escalateToAiOrManager ? (secRule?.awayMessage || snapshot.globalAwayMessage) : null,
        activateAiOffHours: overflow.escalateToAiOrManager && secRule?.aiOffHoursEnabled !== false,
        reason: overflow.reason,
      },
      routingMetadata: {
        auto_routing_mode: overflow.nextAgentId ? "overflow_reassigned" : "overflow_escalated",
        auto_routing_reason: overflow.reason,
        ai_off_hours_active: overflow.escalateToAiOrManager && secRule?.aiOffHoursEnabled !== false,
        sector_away_message: overflow.escalateToAiOrManager ? (secRule?.awayMessage || snapshot.globalAwayMessage) : null,
        ...(overflow.escalateToAiOrManager ? { handoff_mode: "ai_plantao" } : {}),
      },
      nextShiftTaskDueDate,
    };
  }

  // Caso 2: Nova conversa ou conversa sem responsável -> roteamento em 3 níveis
  if (!snapshot.autoRoutingEnabled || snapshot.sectors.length === 0) {
    const fallbackDept = resolvedRequestedSector || "geral";
    return {
      department: fallbackDept,
      assignedAgentId: null,
      assignedAgentName: null,
      overflowed: false,
      decision: {
        routed: false,
        mode: "sector_queue",
        sectorKey: fallbackDept,
        sectorName: targetDeptRow?.name || fallbackDept,
        assignedAgentId: null,
        assignedAgentName: null,
        awayMessage: null,
        activateAiOffHours: false,
        reason: "Roteamento automático desativado ou sem setores configurados.",
      },
      routingMetadata: {},
      nextShiftTaskDueDate: null,
    };
  }

  const decision = resolveAutoRouteForIncomingMessage({
    requestedSectorKey: resolvedRequestedSector,
    sectorSchedules: snapshot.sectors,
    agentSchedules: snapshot.agentSchedules,
    companySchedule: snapshot.companySchedule,
    holidays: snapshot.holidays,
    activeLoadByAgentId: snapshot.chatLoadByAgentId,
    lastAssignedAgentId: targetDeptRow?.last_assigned_agent_id || null,
    globalAwayMessage: snapshot.globalAwayMessage,
    now,
    timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
    workloadKind: "chat",
  });

  const finalDept = decision.sectorKey || resolvedRequestedSector || "geral";
  const matchedSector = snapshot.sectors.find((s) => s.sectorKey === finalDept) || null;

  if (decision.assignedAgentId) {
    await persistDepartmentLastAssignedAgent(params.db, params.storeId, finalDept, decision.assignedAgentId);
    if (params.threadId) {
      await recordRoutingEvent(params.db, {
        storeId: params.storeId,
        entityType: "chat_thread",
        entityId: params.threadId,
        eventType: decision.mode === "fallback_sector" ? "fallback_sector" : "auto_assigned",
        departmentSlug: finalDept,
        toProfileId: decision.assignedAgentId,
        reason: decision.reason,
      });
    }
  }

  let nextShiftTaskDueDate: string | null = null;
  if ((decision.mode === "after_hours" || (!decision.assignedAgentId && decision.activateAiOffHours)) && params.threadId) {
    const taskRes = await ensureOffHoursNextShiftTask({
      db: params.db,
      storeId: params.storeId,
      threadId: params.threadId,
      sector: matchedSector,
      companySchedule: snapshot.companySchedule,
      holidays: snapshot.holidays,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      customerId: params.customerId,
      leadId: params.leadId,
      managerIds: snapshot.managerIds,
      now,
    });
    nextShiftTaskDueDate = taskRes.dueDate;
  }

  return {
    department: finalDept,
    assignedAgentId: decision.assignedAgentId,
    assignedAgentName: decision.assignedAgentName,
    overflowed: decision.mode === "fallback_sector",
    decision,
    routingMetadata: {
      auto_routing_mode: decision.mode,
      auto_routing_reason: decision.reason,
      ai_off_hours_active: decision.activateAiOffHours,
      sector_away_message: decision.awayMessage,
      ...(decision.activateAiOffHours ? { handoff_mode: "ai_plantao" } : {}),
    },
    nextShiftTaskDueDate,
  };
}

export function resolveDepartmentSlugForSupportCategory(
  category: string | null | undefined,
  sectors: SectorScheduleRule[],
): string | null {
  if (sectors.length === 0) return null;
  const cat = String(category || "").toLowerCase();
  const findByKeywords = (keywords: string[]) =>
    sectors.find((s) =>
      keywords.some(
        (kw) =>
          s.sectorKey.toLowerCase().includes(kw) || s.sectorName.toLowerCase().includes(kw),
      ),
    )?.sectorKey || null;

  if (cat.includes("billing") || cat.includes("financ") || cat.includes("refund")) {
    return findByKeywords(["financ", "cobranc", "fatur"]) || sectors[0].sectorKey;
  }
  if (cat.includes("urgent") || cat.includes("emerg") || cat.includes("embarq") || cat.includes("reacomod")) {
    return findByKeywords(["plant", "emerg", "embarq"]) || findByKeywords(["suport"]) || sectors[0].sectorKey;
  }
  if (cat.includes("sales") || cat.includes("comerc") || cat.includes("cotac")) {
    return findByKeywords(["comerc", "vend"]) || sectors[0].sectorKey;
  }
  return findByKeywords(["suport", "pos", "help", "sac"]) || sectors[0].sectorKey;
}

export async function routeSupportTicketAutomatically(params: {
  db: any;
  storeId: string;
  departmentSlug?: string | null;
  category?: string | null;
  preferredAssigneeId?: string | null;
  now?: Date;
}): Promise<{
  departmentSlug: string | null;
  assignedToProfileId: string | null;
  assignedAgentName: string | null;
  decision: AutoRoutingDecision;
}> {
  const snapshot = await loadStoreRoutingSnapshot(params.db, params.storeId);
  const requestedSector =
    params.departmentSlug ||
    resolveDepartmentSlugForSupportCategory(params.category, snapshot.sectors);

  // Se foi passado um responsável explícito que existe e está ativo, honra a escolha manual
  if (params.preferredAssigneeId) {
    return {
      departmentSlug: requestedSector,
      assignedToProfileId: params.preferredAssigneeId,
      assignedAgentName: snapshot.memberNameById.get(params.preferredAssigneeId) || null,
      decision: {
        routed: true,
        mode: "agent",
        sectorKey: requestedSector,
        sectorName: requestedSector,
        assignedAgentId: params.preferredAssigneeId,
        assignedAgentName: snapshot.memberNameById.get(params.preferredAssigneeId) || null,
        awayMessage: null,
        activateAiOffHours: false,
        reason: "Responsável selecionado manualmente na abertura do ticket.",
      },
    };
  }

  const deptRow = requestedSector ? snapshot.departmentsBySlug.get(requestedSector) : null;
  const decision = resolveAutoRouteForSupportTicket({
    requestedSectorKey: requestedSector,
    sectorSchedules: snapshot.sectors,
    agentSchedules: snapshot.agentSchedules,
    companySchedule: snapshot.companySchedule,
    holidays: snapshot.holidays,
    activeTicketLoadByAgentId: snapshot.ticketLoadByAgentId,
    lastAssignedAgentId: deptRow?.last_assigned_agent_id || null,
    globalAwayMessage: snapshot.globalAwayMessage,
    now: params.now,
    timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
  });

  if (decision.assignedAgentId) {
    await persistDepartmentLastAssignedAgent(
      params.db,
      params.storeId,
      decision.sectorKey || requestedSector,
      decision.assignedAgentId,
    );
  }

  return {
    departmentSlug: decision.sectorKey || requestedSector,
    assignedToProfileId: decision.assignedAgentId,
    assignedAgentName: decision.assignedAgentName,
    decision,
  };
}

/**
 * Varredura periódica ou sob demanda de transbordo automático anti-fila parada
 * para conversas de Chat e Tickets de Suporte cujo atendente esteja ocioso, offline,
 * em pausa, ocupado ou fora de turno.
 */
export async function sweepIdleAttendanceOverflow(params: {
  db: any;
  storeId: string;
  now?: Date;
}): Promise<{
  checkedThreads: number;
  transferredThreads: number;
  escalatedThreads: number;
  checkedTickets: number;
  transferredTickets: number;
  escalatedTickets: number;
}> {
  const now = params.now || new Date();
  const snapshot = await loadStoreRoutingSnapshot(params.db, params.storeId);
  let checkedThreads = 0;
  let transferredThreads = 0;
  let escalatedThreads = 0;
  let checkedTickets = 0;
  let transferredTickets = 0;
  let escalatedTickets = 0;

  if (!snapshot.autoRoutingEnabled || snapshot.sectors.length === 0) {
    return {
      checkedThreads,
      transferredThreads,
      escalatedThreads,
      checkedTickets,
      transferredTickets,
      escalatedTickets,
    };
  }

  // 1. Conversas abertas aguardando resposta do atendente (exclui grupos, canais, IA, duplicatas mescladas e equipe)
  let openThreadsQuery = params.db
    .from("chat_threads")
    .select(
      "id, status, thread_type, context_type, entity_id, department, assigned_to_profile_id, last_customer_message_at, last_staff_reply_at, last_message_is_staff, metadata, guest_name, guest_phone, customer_id, lead_id",
    )
    .eq("store_id", params.storeId)
    .eq("status", "open");
  if (typeof openThreadsQuery.not === "function") {
    openThreadsQuery = openThreadsQuery
      .not("assigned_to_profile_id", "is", null)
      .not("last_customer_message_at", "is", null);
  }
  const { data: openThreads } = await openThreadsQuery.limit(200);

  const { isThreadExemptFromVitality } = await import("@/lib/conversation-vitality");
  for (const thread of asArray<any>(openThreads)) {
    if (
      isThreadExemptFromVitality({
        status: thread.status,
        threadType: thread.thread_type,
        contextType: thread.context_type,
        entityId: thread.entity_id,
        metadata: asObject(thread.metadata),
      })
    ) {
      continue;
    }
    if (!thread.assigned_to_profile_id || !thread.last_customer_message_at) continue;
    if (thread.last_message_is_staff === true) continue;
    const lastCustMs = new Date(thread.last_customer_message_at).getTime();
    const lastStaffMs = thread.last_staff_reply_at ? new Date(thread.last_staff_reply_at).getTime() : 0;
    if (!Number.isFinite(lastCustMs) || lastStaffMs >= lastCustMs) continue;

    checkedThreads++;
    const sectorKey = String(thread.department || snapshot.sectors[0]?.sectorKey || "geral");
    const secRule = snapshot.sectors.find((s) => s.sectorKey === sectorKey) || snapshot.sectors[0] || null;
    const currentAgentId = String(thread.assigned_to_profile_id);
    const currentPresence = snapshot.presenceByAgentId.get(currentAgentId) ?? "offline";
    const idleMinutes = Math.max(0, (now.getTime() - lastCustMs) / 60_000);

    const overflow = evaluateIdleOverflowTransfer({
      sectorKey,
      currentAgentId,
      currentAgentPresence: currentPresence,
      idleMinutesSinceCustomerMessage: idleMinutes,
      idleOverflowMinutes: secRule?.idleOverflowMinutes ?? 5,
      agentSchedules: snapshot.agentSchedules,
      activeLoadByAgentId: snapshot.chatLoadByAgentId,
      routingMode: secRule?.routingMode || "least_load",
      fallbackSectorKey: secRule?.fallbackSectorKey || null,
      holidays: snapshot.holidays,
      workloadKind: "chat",
      now,
      timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
    });

    if (!overflow.shouldTransfer) continue;

    const currentMeta = asObject(thread.metadata);
    const nextMeta = {
      ...currentMeta,
      auto_routing_mode: overflow.nextAgentId ? "overflow_reassigned" : "overflow_escalated",
      auto_routing_reason: overflow.reason,
      last_overflow_at: now.toISOString(),
      ...(overflow.escalateToAiOrManager && secRule?.aiOffHoursEnabled !== false
        ? { ai_off_hours_active: true, handoff_mode: "ai_plantao" }
        : {}),
    };

    await params.db
      .from("chat_threads")
      .update({
        department: overflow.nextSectorKey,
        assigned_to_profile_id: overflow.nextAgentId,
        metadata: nextMeta,
        updated_at: now.toISOString(),
      })
      .eq("id", thread.id)
      .eq("store_id", params.storeId);

    // Nota interna (whisper) visível apenas para a equipe no Chat
    await params.db.from("chat_messages").insert({
      store_id: params.storeId,
      thread_id: thread.id,
      is_staff_reply: true,
      message_type: "system_whisper",
      message: `[Transbordo Automático] ${overflow.reason}`,
      payload: { is_internal: true, is_whisper: true, overflow_event: true },
      occurred_at: now.toISOString(),
    });

    await recordRoutingEvent(params.db, {
      storeId: params.storeId,
      entityType: "chat_thread",
      entityId: thread.id,
      eventType: overflow.escalateToAiOrManager
        ? "sla_escalation"
        : currentPresence !== "online"
          ? "offline_overflow"
          : "idle_overflow",
      departmentSlug: overflow.nextSectorKey,
      fromProfileId: currentAgentId,
      toProfileId: overflow.nextAgentId,
      reason: overflow.reason,
    });

    if (overflow.nextAgentId) {
      transferredThreads++;
      snapshot.chatLoadByAgentId[currentAgentId] = Math.max(0, (snapshot.chatLoadByAgentId[currentAgentId] || 1) - 1);
      snapshot.chatLoadByAgentId[overflow.nextAgentId] = (snapshot.chatLoadByAgentId[overflow.nextAgentId] || 0) + 1;
      await persistDepartmentLastAssignedAgent(params.db, params.storeId, overflow.nextSectorKey, overflow.nextAgentId);

      try {
        await params.db.from("notifications").insert({
          user_id: overflow.nextAgentId,
          type: "chat_overflow_assigned",
          title: "Conversa redirecionada por transbordo",
          message: overflow.reason,
          link_url: `/workspace/atendimento/chat?threadId=${thread.id}`,
        });
      } catch (err) { console.warn("[attendance-routing-engine.server] non-blocking operation failed:", err); }
    } else if (overflow.escalateToAiOrManager) {
      escalatedThreads++;
      await ensureOffHoursNextShiftTask({
        db: params.db,
        storeId: params.storeId,
        threadId: thread.id,
        sector: secRule,
        companySchedule: snapshot.companySchedule,
        holidays: snapshot.holidays,
        customerName: thread.guest_name,
        customerPhone: thread.guest_phone,
        customerId: thread.customer_id,
        leadId: thread.lead_id,
        managerIds: snapshot.managerIds,
        now,
      });

      for (const managerId of snapshot.managerIds.slice(0, 3)) {
        try {
          await params.db.from("notifications").insert({
            user_id: managerId,
            type: "chat_sla_escalation",
            title: "Escalonamento automático de atendimento",
            message: overflow.reason,
            link_url: `/workspace/atendimento/chat?threadId=${thread.id}`,
          });
        } catch (err) { console.warn("[attendance-routing-engine.server] non-blocking operation failed:", err); }
      }
    }
  }

  // 2. Tickets de Suporte abertos sem 1ª resposta cujo atendente ficou offline/ocioso
  let openTicketsSweepQuery = params.db
    .from("operator_support_tickets")
    .select("id, ticket_code, subject, category, department_slug, assigned_to_profile_id, created_at, updated_at, first_responded_at")
    .eq("store_id", params.storeId)
    .in("status", ["open", "in_progress"]);
  if (typeof openTicketsSweepQuery.is === "function") {
    openTicketsSweepQuery = openTicketsSweepQuery.is("first_responded_at", null);
  }
  if (typeof openTicketsSweepQuery.not === "function") {
    openTicketsSweepQuery = openTicketsSweepQuery.not("assigned_to_profile_id", "is", null);
  }
  const { data: openTickets } = await openTicketsSweepQuery.limit(100);

  for (const ticket of asArray<any>(openTickets)) {
    if (ticket.first_responded_at || !ticket.assigned_to_profile_id) continue;
    checkedTickets++;
    const sectorKey =
      ticket.department_slug ||
      resolveDepartmentSlugForSupportCategory(ticket.category, snapshot.sectors) ||
      snapshot.sectors[0]?.sectorKey ||
      "suporte";
    const secRule = snapshot.sectors.find((s) => s.sectorKey === sectorKey) || snapshot.sectors[0] || null;
    const currentAgentId = String(ticket.assigned_to_profile_id);
    const currentPresence = snapshot.presenceByAgentId.get(currentAgentId) ?? "offline";
    const idleMinutes = Math.max(
      0,
      (now.getTime() - new Date(ticket.updated_at || ticket.created_at).getTime()) / 60_000,
    );

    const overflow = evaluateIdleOverflowTransfer({
      sectorKey,
      currentAgentId,
      currentAgentPresence: currentPresence,
      idleMinutesSinceCustomerMessage: idleMinutes,
      idleOverflowMinutes: Math.max(15, secRule?.idleOverflowMinutes ?? 15),
      agentSchedules: snapshot.agentSchedules,
      activeLoadByAgentId: snapshot.ticketLoadByAgentId,
      routingMode: secRule?.routingMode || "least_load",
      fallbackSectorKey: secRule?.fallbackSectorKey || null,
      holidays: snapshot.holidays,
      workloadKind: "ticket",
      now,
      timeZone: snapshot.companySchedule.timeZone || "America/Sao_Paulo",
    });

    if (!overflow.shouldTransfer) continue;

    await params.db
      .from("operator_support_tickets")
      .update({
        department_slug: overflow.nextSectorKey,
        assigned_to_profile_id: overflow.nextAgentId,
        updated_at: now.toISOString(),
      })
      .eq("id", ticket.id)
      .eq("store_id", params.storeId);

    await params.db.from("operator_support_messages").insert({
      ticket_id: ticket.id,
      is_staff_reply: true,
      is_internal: true,
      author_name: "Roteamento Automático",
      message: `[Transbordo Automático] ${overflow.reason}`,
    });

    await recordRoutingEvent(params.db, {
      storeId: params.storeId,
      entityType: "support_ticket",
      entityId: ticket.id,
      eventType: overflow.escalateToAiOrManager ? "sla_escalation" : "idle_overflow",
      departmentSlug: overflow.nextSectorKey,
      fromProfileId: currentAgentId,
      toProfileId: overflow.nextAgentId,
      reason: overflow.reason,
    });

    if (overflow.nextAgentId) {
      transferredTickets++;
      snapshot.ticketLoadByAgentId[currentAgentId] = Math.max(0, (snapshot.ticketLoadByAgentId[currentAgentId] || 1) - 1);
      snapshot.ticketLoadByAgentId[overflow.nextAgentId] = (snapshot.ticketLoadByAgentId[overflow.nextAgentId] || 0) + 1;
      try {
        await params.db.from("notifications").insert({
          user_id: overflow.nextAgentId,
          type: "ticket_overflow_assigned",
          title: `Chamado ${ticket.ticket_code || ""} redirecionado`,
          message: `${ticket.subject}: ${overflow.reason}`,
          link_url: `/workspace/suporte?ticketId=${ticket.id}`,
        });
      } catch (err) { console.warn("[attendance-routing-engine.server] non-blocking operation failed:", err); }
    } else if (overflow.escalateToAiOrManager) {
      escalatedTickets++;
      for (const managerId of snapshot.managerIds.slice(0, 3)) {
        try {
          await params.db.from("notifications").insert({
            user_id: managerId,
            type: "ticket_sla_escalation",
            title: `Escalonamento de chamado ${ticket.ticket_code || ""}`,
            message: `${ticket.subject}: ${overflow.reason}`,
            link_url: `/workspace/suporte?ticketId=${ticket.id}`,
          });
        } catch (err) { console.warn("[attendance-routing-engine.server] non-blocking operation failed:", err); }
      }
    }
  }

  return {
    checkedThreads,
    transferredThreads,
    escalatedThreads,
    checkedTickets,
    transferredTickets,
    escalatedTickets,
  };
}
