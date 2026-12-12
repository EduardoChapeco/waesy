/**
 * auto-routing-schedule.ts — Motor Puro de Horários por Setor/Atendente e Roteamento Automático
 * Compatível com Cloudflare Workers (zero dependências Node) e testável deterministicamente.
 */

import { hasAvailableConcurrencyCapacity } from "@/lib/atendimento/concurrency-limits";

export interface ScheduleShift {
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
}

export interface ScheduleHolidayException {
  date: string; // "YYYY-MM-DD"
  label: string;
  closed: boolean;
  shifts?: ScheduleShift[];
}

export interface CompanyScheduleConfig {
  timeZone?: string;
  /** Mapa 0 (Dom) .. 6 (Sáb) com múltiplos turnos */
  weekdays: Record<number, { active: boolean; shifts: ScheduleShift[] }>;
  holidays?: ScheduleHolidayException[];
}

export interface SectorScheduleRule {
  id: string;
  sectorKey: string;
  sectorName: string;
  /** 0 = Domingo, 1 = Segunda ... 6 = Sábado */
  days: number[];
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  shifts?: ScheduleShift[];
  inheritCompanySchedule?: boolean;
  routingMode?: "round_robin" | "least_load";
  idleOverflowMinutes?: number;
  aiOffHoursEnabled?: boolean;
  active: boolean;
  fallbackSectorKey?: string | null;
  awayMessage?: string | null;
}

export type AttendancePresenceStatus = "online" | "busy" | "away" | "offline";

export interface AgentScheduleRule {
  id: string;
  agentProfileId: string;
  agentName: string;
  sectorKey: string;
  days: number[];
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
  shifts?: ScheduleShift[];
  active: boolean;
  attendancePresence?: AttendancePresenceStatus;
  /** `null` significa ilimitado; `undefined` aplica o padrão (10). */
  maxConcurrentChats?: number | null;
  /** `null` significa ilimitado; `undefined` herda `maxConcurrentChats` ou padrão (10). */
  maxConcurrentTickets?: number | null;
}

export const DEFAULT_COMPANY_SCHEDULE: CompanyScheduleConfig = {
  timeZone: "America/Sao_Paulo",
  weekdays: {
    0: { active: false, shifts: [] },
    1: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }, { startTime: "13:30", endTime: "18:00" }] },
    2: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }, { startTime: "13:30", endTime: "18:00" }] },
    3: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }, { startTime: "13:30", endTime: "18:00" }] },
    4: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }, { startTime: "13:30", endTime: "18:00" }] },
    5: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }, { startTime: "13:30", endTime: "18:00" }] },
    6: { active: true, shifts: [{ startTime: "08:00", endTime: "12:00" }] },
  },
  holidays: [],
};

export function parseDepartmentScheduleDays(raw?: string | null): number[] {
  const s = String(raw || "").toLowerCase().trim();
  if (!s) return [1, 2, 3, 4, 5];
  if (s.includes("24") || s.includes("todos") || (s.includes("dom") && s.includes("sáb")) || (s.includes("dom") && s.includes("sab"))) {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  if (s.includes("seg") && (s.includes("sáb") || s.includes("sab"))) {
    return [1, 2, 3, 4, 5, 6];
  }
  if (s.includes("seg") && s.includes("sex")) {
    return [1, 2, 3, 4, 5];
  }
  const days: number[] = [];
  if (s.includes("dom")) days.push(0);
  if (s.includes("seg")) days.push(1);
  if (s.includes("ter")) days.push(2);
  if (s.includes("qua")) days.push(3);
  if (s.includes("qui")) days.push(4);
  if (s.includes("sex")) days.push(5);
  if (s.includes("sáb") || s.includes("sab")) days.push(6);
  return days.length > 0 ? days : [1, 2, 3, 4, 5];
}

export function normalizeDepartmentRoutingMode(raw?: string | null): "round_robin" | "least_load" {
  return raw === "round_robin" ? "round_robin" : "least_load";
}

export interface AutoRoutingDecision {
  routed: boolean;
  mode: "agent" | "sector_queue" | "fallback_sector" | "after_hours";
  sectorKey: string | null;
  sectorName: string | null;
  assignedAgentId: string | null;
  assignedAgentName: string | null;
  awayMessage: string | null;
  activateAiOffHours: boolean;
  reason: string;
}

function parseMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!match) return -1;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

function getLocalDateParts(
  date: Date,
  timeZone: string,
): { day: number; minutes: number; dateIso: string } {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const weekdayStr = parts.find((p) => p.type === "weekday")?.value || "Mon";
    const yearStr = parts.find((p) => p.type === "year")?.value || String(date.getUTCFullYear());
    const monthStr = parts.find((p) => p.type === "month")?.value || "01";
    const dayStr = parts.find((p) => p.type === "day")?.value || "01";
    const hourNum = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
    const minNum = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return {
      day: dayMap[weekdayStr] ?? date.getUTCDay(),
      minutes: hourNum * 60 + minNum,
      dateIso: `${yearStr}-${monthStr}-${dayStr}`,
    };
  } catch {
    return {
      day: date.getUTCDay(),
      minutes: date.getUTCHours() * 60 + date.getUTCMinutes(),
      dateIso: date.toISOString().slice(0, 10),
    };
  }
}

function isMinuteWithinShift(minutes: number, startTime: string, endTime: string): boolean {
  const startMin = parseMinutes(startTime);
  const endMin = parseMinutes(endTime);
  if (startMin < 0 || endMin < 0) return false;
  if (endMin >= startMin) {
    return minutes >= startMin && minutes <= endMin;
  }
  return minutes >= startMin || minutes <= endMin;
}

export function isTimeWithinWindow(
  nowDate: Date,
  days: number[],
  startTime: string,
  endTime: string,
  timeZone: string = "America/Sao_Paulo",
  shifts?: ScheduleShift[],
  holidays?: ScheduleHolidayException[],
): boolean {
  const { day, minutes, dateIso } = getLocalDateParts(nowDate, timeZone);

  if (Array.isArray(holidays) && holidays.length > 0) {
    const holiday = holidays.find((h) => h.date === dateIso);
    if (holiday) {
      if (holiday.closed) return false;
      if (Array.isArray(holiday.shifts) && holiday.shifts.length > 0) {
        return holiday.shifts.some((s) => isMinuteWithinShift(minutes, s.startTime, s.endTime));
      }
    }
  }

  if (!Array.isArray(days) || days.length === 0) return false;
  if (!days.includes(day)) return false;

  if (Array.isArray(shifts) && shifts.length > 0) {
    return shifts.some((s) => isMinuteWithinShift(minutes, s.startTime, s.endTime));
  }

  return isMinuteWithinShift(minutes, startTime, endTime);
}

export function isCompanyOpenAt(
  nowDate: Date,
  companySchedule?: CompanyScheduleConfig | null,
  timeZone: string = "America/Sao_Paulo",
): boolean {
  if (!companySchedule) return true;
  const tz = companySchedule.timeZone || timeZone;
  const { day, minutes, dateIso } = getLocalDateParts(nowDate, tz);
  const holiday = (companySchedule.holidays || []).find((h) => h.date === dateIso);
  if (holiday) {
    if (holiday.closed) return false;
    if (Array.isArray(holiday.shifts) && holiday.shifts.length > 0) {
      return holiday.shifts.some((s) => isMinuteWithinShift(minutes, s.startTime, s.endTime));
    }
  }
  const dayCfg = companySchedule.weekdays?.[day];
  if (!dayCfg || !dayCfg.active || !Array.isArray(dayCfg.shifts) || dayCfg.shifts.length === 0) {
    return false;
  }
  return dayCfg.shifts.some((s) => isMinuteWithinShift(minutes, s.startTime, s.endTime));
}

function pickAvailableAgentForSector(
  sectorKey: string,
  agentSchedules: AgentScheduleRule[],
  activeLoadByAgentId: Record<string, number>,
  now: Date,
  timeZone: string,
  options?: {
    routingMode?: "round_robin" | "least_load";
    lastAssignedAgentId?: string | null;
    excludeAgentId?: string | null;
    holidays?: ScheduleHolidayException[];
    workloadKind?: "chat" | "ticket";
  },
): AgentScheduleRule | null {
  const candidates = agentSchedules.filter((agent) => {
    if (!agent.active) return false;
    if (agent.sectorKey !== sectorKey) return false;
    if (options?.excludeAgentId && agent.agentProfileId === options.excludeAgentId) return false;
    if (agent.attendancePresence && agent.attendancePresence !== "online") return false;
    if (
      !isTimeWithinWindow(
        now,
        agent.days,
        agent.startTime,
        agent.endTime,
        timeZone,
        agent.shifts,
        options?.holidays,
      )
    ) {
      return false;
    }
    const load = activeLoadByAgentId[agent.agentProfileId] ?? 0;
    const rawLimit =
      options?.workloadKind === "ticket"
        ? agent.maxConcurrentTickets !== undefined
          ? agent.maxConcurrentTickets
          : agent.maxConcurrentChats
        : agent.maxConcurrentChats;
    return hasAvailableConcurrencyCapacity(load, rawLimit);
  });

  if (candidates.length === 0) return null;

  if (options?.routingMode === "round_robin" && candidates.length > 1) {
    const ordered = [...candidates].sort((a, b) =>
      a.agentProfileId.localeCompare(b.agentProfileId),
    );
    if (options.lastAssignedAgentId) {
      const prevIdx = ordered.findIndex((c) => c.agentProfileId === options.lastAssignedAgentId);
      if (prevIdx >= 0) {
        return ordered[(prevIdx + 1) % ordered.length] || ordered[0];
      }
    }
    return ordered[0];
  }

  return (
    [...candidates].sort((a, b) => {
      const loadA = activeLoadByAgentId[a.agentProfileId] ?? 0;
      const loadB = activeLoadByAgentId[b.agentProfileId] ?? 0;
      return loadA - loadB;
    })[0] || null
  );
}

export function resolveAutoRouteForIncomingMessage(params: {
  requestedSectorKey?: string | null;
  sectorSchedules: SectorScheduleRule[];
  agentSchedules: AgentScheduleRule[];
  companySchedule?: CompanyScheduleConfig | null;
  holidays?: ScheduleHolidayException[];
  activeLoadByAgentId?: Record<string, number>;
  lastAssignedAgentId?: string | null;
  globalAwayMessage?: string | null;
  now?: Date;
  timeZone?: string;
  workloadKind?: "chat" | "ticket";
}): AutoRoutingDecision {
  const now = params.now || new Date();
  const timeZone = params.companySchedule?.timeZone || params.timeZone || "America/Sao_Paulo";
  const loadMap = params.activeLoadByAgentId || {};
  const sectors = params.sectorSchedules || [];
  const agents = params.agentSchedules || [];
  const holidays = params.holidays || params.companySchedule?.holidays || [];

  const targetSector =
    (params.requestedSectorKey
      ? sectors.find((s) => s.sectorKey === params.requestedSectorKey)
      : sectors.find((s) => s.active)) ||
    sectors[0] ||
    null;

  if (!targetSector) {
    return {
      routed: false,
      mode: "after_hours",
      sectorKey: null,
      sectorName: null,
      assignedAgentId: null,
      assignedAgentName: null,
      awayMessage: params.globalAwayMessage || "Nosso atendimento retorna no próximo horário útil.",
      activateAiOffHours: true,
      reason: "Nenhum setor configurado para roteamento.",
    };
  }

  const targetOpen =
    targetSector.active &&
    (targetSector.inheritCompanySchedule && params.companySchedule
      ? isCompanyOpenAt(now, params.companySchedule, timeZone)
      : isTimeWithinWindow(
          now,
          targetSector.days,
          targetSector.startTime,
          targetSector.endTime,
          timeZone,
          targetSector.shifts,
          holidays,
        ));

  if (targetOpen) {
    const agent = pickAvailableAgentForSector(
      targetSector.sectorKey,
      agents,
      loadMap,
      now,
      timeZone,
      {
        routingMode: targetSector.routingMode || "least_load",
        lastAssignedAgentId: params.lastAssignedAgentId,
        holidays,
        workloadKind: params.workloadKind || "chat",
      },
    );
    if (agent) {
      return {
        routed: true,
        mode: "agent",
        sectorKey: targetSector.sectorKey,
        sectorName: targetSector.sectorName,
        assignedAgentId: agent.agentProfileId,
        assignedAgentName: agent.agentName,
        awayMessage: null,
        activateAiOffHours: false,
        reason: `Roteado (${targetSector.routingMode === "round_robin" ? "Round-Robin" : "Menor Carga"}) para ${agent.agentName} no setor ${targetSector.sectorName}.`,
      };
    }
    return {
      routed: true,
      mode: "sector_queue",
      sectorKey: targetSector.sectorKey,
      sectorName: targetSector.sectorName,
      assignedAgentId: null,
      assignedAgentName: null,
      awayMessage: null,
      activateAiOffHours: targetSector.aiOffHoursEnabled !== false,
      reason: `Setor ${targetSector.sectorName} em expediente; sem atendente livre no momento.`,
    };
  }

  // Fallback para setor de plantão/transbordo se configurado e aberto
  if (targetSector.fallbackSectorKey) {
    const fallback = sectors.find((s) => s.sectorKey === targetSector.fallbackSectorKey);
    const fallbackOpen =
      fallback &&
      fallback.active &&
      (fallback.inheritCompanySchedule && params.companySchedule
        ? isCompanyOpenAt(now, params.companySchedule, timeZone)
        : isTimeWithinWindow(
            now,
            fallback.days,
            fallback.startTime,
            fallback.endTime,
            timeZone,
            fallback.shifts,
            holidays,
          ));

    if (fallback && fallbackOpen) {
      const fallbackAgent = pickAvailableAgentForSector(
        fallback.sectorKey,
        agents,
        loadMap,
        now,
        timeZone,
        {
          routingMode: fallback.routingMode || "least_load",
          lastAssignedAgentId: params.lastAssignedAgentId,
          holidays,
          workloadKind: params.workloadKind || "chat",
        },
      );
      return {
        routed: true,
        mode: "fallback_sector",
        sectorKey: fallback.sectorKey,
        sectorName: fallback.sectorName,
        assignedAgentId: fallbackAgent?.agentProfileId || null,
        assignedAgentName: fallbackAgent?.agentName || null,
        awayMessage: null,
        activateAiOffHours: !fallbackAgent && fallback.aiOffHoursEnabled !== false,
        reason: `Setor ${targetSector.sectorName} fechado; transbordo automático para ${fallback.sectorName}.`,
      };
    }
  }

  return {
    routed: false,
    mode: "after_hours",
    sectorKey: targetSector.sectorKey,
    sectorName: targetSector.sectorName,
    assignedAgentId: null,
    assignedAgentName: null,
    awayMessage:
      targetSector.awayMessage ||
      params.globalAwayMessage ||
      "Nosso atendimento retorna no próximo horário útil.",
    activateAiOffHours: targetSector.aiOffHoursEnabled !== false,
    reason: `Setor ${targetSector.sectorName} fora do expediente.`,
  };
}

/**
 * Calcula o timestamp ISO aproximado do início do próximo turno útil para agendar
 * tarefas/pendências criadas fora do expediente (respeitando turnos múltiplos e feriados).
 */
export function computeNextShiftStartIso(params: {
  sector?: SectorScheduleRule | null;
  companySchedule?: CompanyScheduleConfig | null;
  holidays?: ScheduleHolidayException[];
  now?: Date;
  timeZone?: string;
}): string {
  const now = params.now || new Date();
  const timeZone = params.companySchedule?.timeZone || params.timeZone || "America/Sao_Paulo";
  const holidays = params.holidays || params.companySchedule?.holidays || [];
  const sector = params.sector || null;

  const getShiftsForDate = (day: number, dateIso: string): ScheduleShift[] => {
    const holiday = holidays.find((h) => h.date === dateIso);
    if (holiday) {
      if (holiday.closed) return [];
      if (Array.isArray(holiday.shifts) && holiday.shifts.length > 0) return holiday.shifts;
    }
    if (sector && !sector.inheritCompanySchedule) {
      if (!sector.active || !sector.days.includes(day)) return [];
      if (Array.isArray(sector.shifts) && sector.shifts.length > 0) return sector.shifts;
      return [{ startTime: sector.startTime, endTime: sector.endTime }];
    }
    if (params.companySchedule) {
      const cfg = params.companySchedule.weekdays?.[day];
      if (!cfg || !cfg.active || !Array.isArray(cfg.shifts)) return [];
      return cfg.shifts;
    }
    if (sector && sector.active && sector.days.includes(day)) {
      if (Array.isArray(sector.shifts) && sector.shifts.length > 0) return sector.shifts;
      return [{ startTime: sector.startTime, endTime: sector.endTime }];
    }
    return day >= 1 && day <= 5 ? [{ startTime: "08:00", endTime: "18:00" }] : [];
  };

  const baseParts = getLocalDateParts(now, timeZone);

  for (let offsetDays = 0; offsetDays <= 14; offsetDays++) {
    const probe = new Date(now.getTime() + offsetDays * 86_400_000);
    const parts = getLocalDateParts(probe, timeZone);
    const shifts = getShiftsForDate(parts.day, parts.dateIso)
      .map((s) => ({ ...s, startMin: parseMinutes(s.startTime) }))
      .filter((s) => s.startMin >= 0)
      .sort((a, b) => a.startMin - b.startMin);

    for (const shift of shifts) {
      if (offsetDays === 0 && shift.startMin <= baseParts.minutes) continue;
      const deltaMinutes =
        offsetDays * 1440 + (shift.startMin - baseParts.minutes);
      return new Date(now.getTime() + deltaMinutes * 60_000).toISOString();
    }
  }

  return new Date(now.getTime() + 12 * 3_600_000).toISOString();
}

export function resolveAutoRouteForSupportTicket(params: {
  requestedSectorKey?: string | null;
  sectorSchedules: SectorScheduleRule[];
  agentSchedules: AgentScheduleRule[];
  companySchedule?: CompanyScheduleConfig | null;
  holidays?: ScheduleHolidayException[];
  activeTicketLoadByAgentId?: Record<string, number>;
  lastAssignedAgentId?: string | null;
  globalAwayMessage?: string | null;
  now?: Date;
  timeZone?: string;
}): AutoRoutingDecision {
  return resolveAutoRouteForIncomingMessage({
    requestedSectorKey: params.requestedSectorKey,
    sectorSchedules: params.sectorSchedules,
    agentSchedules: params.agentSchedules,
    companySchedule: params.companySchedule,
    holidays: params.holidays,
    activeLoadByAgentId: params.activeTicketLoadByAgentId,
    lastAssignedAgentId: params.lastAssignedAgentId,
    globalAwayMessage: params.globalAwayMessage,
    now: params.now,
    timeZone: params.timeZone,
    workloadKind: "ticket",
  });
}

/**
 * Avalia transbordo automático por ociosidade, pausa, ocupado, fora de turno ou queda para offline do atendente atual.
 */
export function evaluateIdleOverflowTransfer(params: {
  sectorKey: string;
  currentAgentId: string;
  currentAgentPresence?: AttendancePresenceStatus | null;
  idleMinutesSinceCustomerMessage: number;
  idleOverflowMinutes?: number;
  agentSchedules: AgentScheduleRule[];
  activeLoadByAgentId?: Record<string, number>;
  routingMode?: "round_robin" | "least_load";
  fallbackSectorKey?: string | null;
  holidays?: ScheduleHolidayException[];
  workloadKind?: "chat" | "ticket";
  now?: Date;
  timeZone?: string;
}): {
  shouldTransfer: boolean;
  nextAgentId: string | null;
  nextAgentName: string | null;
  nextSectorKey: string;
  escalateToAiOrManager: boolean;
  reason: string;
} {
  const now = params.now || new Date();
  const timeZone = params.timeZone || "America/Sao_Paulo";
  const limitMin = Math.max(1, params.idleOverflowMinutes ?? 5);
  const currentRule = params.agentSchedules.find(
    (a) => a.agentProfileId === params.currentAgentId && a.sectorKey === params.sectorKey,
  );
  const outsideShift =
    currentRule && currentRule.active
      ? !isTimeWithinWindow(
          now,
          currentRule.days,
          currentRule.startTime,
          currentRule.endTime,
          timeZone,
          currentRule.shifts,
          params.holidays,
        )
      : false;
  const agentUnavailable =
    params.currentAgentPresence === "offline" ||
    params.currentAgentPresence === "away" ||
    params.currentAgentPresence === "busy" ||
    outsideShift;
  const idleExceeded = params.idleMinutesSinceCustomerMessage >= limitMin;

  if (!agentUnavailable && !idleExceeded) {
    return {
      shouldTransfer: false,
      nextAgentId: params.currentAgentId,
      nextAgentName: null,
      nextSectorKey: params.sectorKey,
      escalateToAiOrManager: false,
      reason: "Atendente ativo dentro do SLA de resposta.",
    };
  }

  const nextAgent = pickAvailableAgentForSector(
    params.sectorKey,
    params.agentSchedules,
    params.activeLoadByAgentId || {},
    now,
    timeZone,
    {
      routingMode: params.routingMode || "least_load",
      lastAssignedAgentId: params.currentAgentId,
      excludeAgentId: params.currentAgentId,
      holidays: params.holidays,
      workloadKind: params.workloadKind || "chat",
    },
  );

  if (nextAgent) {
    return {
      shouldTransfer: true,
      nextAgentId: nextAgent.agentProfileId,
      nextAgentName: nextAgent.agentName,
      nextSectorKey: params.sectorKey,
      escalateToAiOrManager: false,
      reason: outsideShift
        ? `Atendente anterior fora do turno — redistribuído para ${nextAgent.agentName}.`
        : agentUnavailable
          ? `Atendente anterior (${params.currentAgentPresence}) — redistribuído para ${nextAgent.agentName}.`
          : `Ociosidade acima de ${limitMin}min — transbordo automático para ${nextAgent.agentName}.`,
    };
  }

  if (params.fallbackSectorKey && params.fallbackSectorKey !== params.sectorKey) {
    const fallbackAgent = pickAvailableAgentForSector(
      params.fallbackSectorKey,
      params.agentSchedules,
      params.activeLoadByAgentId || {},
      now,
      timeZone,
      {
        routingMode: params.routingMode || "least_load",
        excludeAgentId: params.currentAgentId,
        holidays: params.holidays,
        workloadKind: params.workloadKind || "chat",
      },
    );
    if (fallbackAgent) {
      return {
        shouldTransfer: true,
        nextAgentId: fallbackAgent.agentProfileId,
        nextAgentName: fallbackAgent.agentName,
        nextSectorKey: params.fallbackSectorKey,
        escalateToAiOrManager: false,
        reason: `Sem atendente livre em ${params.sectorKey} — transbordo para ${fallbackAgent.agentName} (${params.fallbackSectorKey}).`,
      };
    }
  }

  return {
    shouldTransfer: true,
    nextAgentId: null,
    nextAgentName: null,
    nextSectorKey: params.sectorKey,
    escalateToAiOrManager: true,
    reason: `Sem outro atendente ativo no setor ${params.sectorKey}; escalado para gestor / IA de plantão.`,
  };
}
