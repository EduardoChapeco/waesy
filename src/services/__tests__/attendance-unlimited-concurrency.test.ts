import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CONCURRENCY_LIMIT,
  MAX_FINITE_CONCURRENCY_LIMIT,
  formatConcurrencyBadgeSummary,
  formatConcurrencyLimitShort,
  formatConcurrencyScheduleSummary,
  formatConcurrencyTicketsSummary,
  formatConcurrencyUsage,
  hasAvailableConcurrencyCapacity,
  normalizeConcurrencyLimit,
  resolveEffectiveConcurrencyLimit,
} from "@/lib/atendimento/concurrency-limits";
import {
  resolveAutoRouteForIncomingMessage,
  resolveAutoRouteForSupportTicket,
} from "@/lib/atendimento/auto-routing-schedule";
import { ConcurrencyLimitField } from "@/components/atendimento/ConcurrencyLimitField";
import {
  _inviteTeamMember,
  _listTeamMembers,
  _updateTeamMemberProfile,
  teamMemberOperationalFieldsSchema,
} from "@/services/admin-team.functions";
import { agentScheduleRuleSchema } from "@/services/chat.functions";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "22222222-2222-4222-8222-222222222222";
const AGENT_ID = "33333333-3333-4333-8333-333333333333";

function createAdminTeamMockDb(options?: { simulateLegacyConstraint?: boolean }) {
  const tables: Record<string, any[]> = {
    stores: [
      {
        id: STORE_ID,
        name: "Excelência Tour",
        plan_tier: "enterprise",
        subscription_tier: "enterprise",
        is_platform_root: true,
        primary_niche_id: "tourism",
        vertical_sku: "turismo_pro",
        settings: {},
      },
    ],
    workspace_members: [
      {
        profile_id: OWNER_ID,
        store_id: STORE_ID,
        role: "owner",
        is_active: true,
        is_attendance_agent: true,
        attendance_presence: "online",
        max_concurrent_chats: 10,
        max_concurrent_tickets: 10,
        created_at: "2026-01-01T10:00:00Z",
        profiles: { id: OWNER_ID, full_name: "Eduardo Ramos", avatar_url: null, phone: null },
      },
    ],
    profiles: [
      { id: OWNER_ID, full_name: "Eduardo Ramos", avatar_url: null, phone: null },
      { id: AGENT_ID, full_name: "Ana Consultora", avatar_url: null, phone: null },
    ],
    chat_departments: [],
    whatsapp_channel_instances: [],
  };

  function validateLegacyRow(patch: Record<string, any>) {
    if (!options?.simulateLegacyConstraint) return null;
    if ("max_concurrent_chats" in patch) {
      if (patch.max_concurrent_chats === null) {
        return {
          code: "23502",
          message: 'null value in column "max_concurrent_chats" violates not-null constraint',
        };
      }
      if (typeof patch.max_concurrent_chats === "number" && patch.max_concurrent_chats > 200) {
        return {
          code: "23514",
          message: 'new row violates check constraint "workspace_members_max_concurrent_chats_check"',
        };
      }
    }
    if ("max_concurrent_tickets" in patch) {
      if (patch.max_concurrent_tickets === null) {
        return {
          code: "23502",
          message: 'null value in column "max_concurrent_tickets" violates not-null constraint',
        };
      }
      if (typeof patch.max_concurrent_tickets === "number" && patch.max_concurrent_tickets > 200) {
        return {
          code: "23514",
          message: 'new row violates check constraint "workspace_members_max_concurrent_tickets_check"',
        };
      }
    }
    return null;
  }

  function makeChain(tableName: string) {
    const filters: Array<(row: any) => boolean> = [];
    let pendingAction: { type: "select" | "update" | "upsert"; payload?: any } = { type: "select" };

    const applyFilters = () =>
      (tables[tableName] || []).filter((row) => filters.every((fn) => fn(row)));

    const execute = () => {
      if (pendingAction.type === "update") {
        const legacyErr = tableName === "workspace_members" ? validateLegacyRow(pendingAction.payload) : null;
        if (legacyErr) return { data: null, error: legacyErr };
        const matched = applyFilters();
        for (const row of matched) {
          Object.assign(row, pendingAction.payload);
        }
        return { data: matched[0] || null, error: null };
      }
      if (pendingAction.type === "upsert") {
        const legacyErr = tableName === "workspace_members" ? validateLegacyRow(pendingAction.payload) : null;
        if (legacyErr) return { data: null, error: legacyErr };
        const existing = (tables[tableName] || []).find(
          (r) =>
            r.profile_id === pendingAction.payload.profile_id &&
            r.store_id === pendingAction.payload.store_id,
        );
        if (existing) {
          Object.assign(existing, pendingAction.payload);
          return { data: existing, error: null };
        }
        const prof = tables.profiles.find((p) => p.id === pendingAction.payload.profile_id) || null;
        const created = { ...pendingAction.payload, profiles: prof, created_at: new Date().toISOString() };
        tables[tableName].push(created);
        return { data: created, error: null };
      }
      return { data: applyFilters(), error: null };
    };

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      update: (payload: any) => {
        pendingAction = { type: "update", payload };
        return chain;
      },
      upsert: (payload: any) => {
        pendingAction = { type: "upsert", payload };
        return chain;
      },
      single: () => {
        const res = execute();
        if (res.error) return Promise.resolve(res);
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
        return Promise.resolve({ data: row, error: null });
      },
      maybeSingle: () => {
        const res = execute();
        if (res.error) return Promise.resolve(res);
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
        return Promise.resolve({ data: row, error: null });
      },
      then: (resolve: any, reject?: any) => Promise.resolve(execute()).then(resolve, reject),
    };
    return chain;
  }

  return {
    tables,
    db: {
      from: (table: string) => makeChain(table),
      auth: {
        admin: {
          createUser: vi.fn().mockResolvedValue({
            data: { user: { id: AGENT_ID, email: "ana@excelencia.test" } },
            error: null,
          }),
          listUsers: vi.fn().mockResolvedValue({
            data: { users: [{ id: AGENT_ID, email: "ana@excelencia.test" }] },
            error: null,
          }),
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "eduardo@excelencia.test" } } }),
        },
      },
    },
  };
}

describe("Attendance Unlimited Concurrency Limits & Audit (DEC-590)", () => {
  it("normalizes null as Unlimited, respects 1..10000 finite caps, and never turns null into 10", () => {
    expect(normalizeConcurrencyLimit(null)).toBeNull();
    expect(normalizeConcurrencyLimit("unlimited")).toBeNull();
    expect(normalizeConcurrencyLimit("Ilimitado")).toBeNull();
    expect(normalizeConcurrencyLimit(0)).toBeNull();
    expect(normalizeConcurrencyLimit(undefined)).toBe(DEFAULT_CONCURRENCY_LIMIT);
    expect(normalizeConcurrencyLimit(1000)).toBe(1000);
    expect(normalizeConcurrencyLimit(99999)).toBe(MAX_FINITE_CONCURRENCY_LIMIT);

    expect(hasAvailableConcurrencyCapacity(5000, null)).toBe(true);
    expect(hasAvailableConcurrencyCapacity(10, 10)).toBe(false);
    expect(hasAvailableConcurrencyCapacity(9, 10)).toBe(true);
    expect(hasAvailableConcurrencyCapacity(999, 1000)).toBe(true);

    expect(formatConcurrencyLimitShort(null)).toBe("Ilimitado");
    expect(formatConcurrencyUsage(7, null)).toBe("7 / Ilimitado");
    expect(formatConcurrencyTicketsSummary(null)).toBe("Tickets: Ilimitado");
    expect(formatConcurrencyBadgeSummary(null)).toBe("Ilimitado");
    expect(formatConcurrencyScheduleSummary(null)).toBe("chats ilimitados");
    expect(formatConcurrencyUsage(3, 25)).toBe("3/25");
  });

  it("validates null (Unlimited) and values up to 10000 in BFF Zod schemas", () => {
    const parsedUnlimited = teamMemberOperationalFieldsSchema.parse({
      maxConcurrentChats: null,
      maxConcurrentTickets: null,
    });
    expect(parsedUnlimited.maxConcurrentChats).toBeNull();
    expect(parsedUnlimited.maxConcurrentTickets).toBeNull();

    const parsedHigh = teamMemberOperationalFieldsSchema.parse({
      maxConcurrentChats: 1000,
      maxConcurrentTickets: 500,
    });
    expect(parsedHigh.maxConcurrentChats).toBe(1000);
    expect(parsedHigh.maxConcurrentTickets).toBe(500);

    const parsedSchedule = agentScheduleRuleSchema.parse({
      id: "ag-1",
      agentProfileId: OWNER_ID,
      agentName: "Eduardo",
      sectorKey: "geral",
      maxConcurrentChats: null,
      maxConcurrentTickets: null,
    });
    expect(parsedSchedule.maxConcurrentChats).toBeNull();
    expect(parsedSchedule.maxConcurrentTickets).toBeNull();
  });

  it("routes incoming chats and support tickets continuously to Unlimited agents even under 1500+ active load", () => {
    const mondayMorning = new Date("2026-08-10T14:00:00.000Z"); // Monday 11:00 BRT
    const sectors = [
      {
        id: "sec-1",
        sectorKey: "geral",
        sectorName: "Geral",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        routingMode: "least_load" as const,
      },
    ];
    const agents = [
      {
        id: "ag-capped",
        agentProfileId: "agent-capped",
        agentName: "Limitado",
        sectorKey: "geral",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        attendancePresence: "online" as const,
        maxConcurrentChats: 10,
        maxConcurrentTickets: 5,
      },
      {
        id: "ag-unlimited",
        agentProfileId: "agent-unlimited",
        agentName: "Eduardo Ilimitado",
        sectorKey: "geral",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        attendancePresence: "online" as const,
        maxConcurrentChats: null,
        maxConcurrentTickets: null,
      },
    ];

    const chatDecision = resolveAutoRouteForIncomingMessage({
      requestedSectorKey: "geral",
      sectorSchedules: sectors,
      agentSchedules: agents,
      activeLoadByAgentId: { "agent-capped": 10, "agent-unlimited": 1500 },
      now: mondayMorning,
    });
    expect(chatDecision.mode).toBe("agent");
    expect(chatDecision.assignedAgentId).toBe("agent-unlimited");

    const ticketDecision = resolveAutoRouteForSupportTicket({
      requestedSectorKey: "geral",
      sectorSchedules: sectors,
      agentSchedules: agents,
      activeTicketLoadByAgentId: { "agent-capped": 5, "agent-unlimited": 320 },
      now: mondayMorning,
    });
    expect(ticketDecision.mode).toBe("agent");
    expect(ticketDecision.assignedAgentId).toBe("agent-unlimited");
  });

  it("persists Unlimited (null) and >200 limits in _updateTeamMemberProfile & _listTeamMembers both natively and under legacy DB constraints", async () => {
    const identity = {
      id: OWNER_ID,
      store_id: STORE_ID,
      role: "owner",
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };

    // 1) Native post-migration DB (NULL and 1000 stored directly)
    const nativeMock = createAdminTeamMockDb({ simulateLegacyConstraint: false });
    await _updateTeamMemberProfile(
      {
        profileId: OWNER_ID,
        maxConcurrentChats: null,
        maxConcurrentTickets: 1000,
      },
      { db: nativeMock.db, identity },
    );
    const nativeList = await _listTeamMembers({ db: nativeMock.db, identity });
    expect(nativeList[0].max_concurrent_chats).toBeNull();
    expect(nativeList[0].max_concurrent_tickets).toBe(1000);

    // 2) Legacy pre-migration DB (NOT NULL / <=200 constraint) falls back gracefully via governance SSOT without error
    const legacyMock = createAdminTeamMockDb({ simulateLegacyConstraint: true });
    const legacyUpdate = await _updateTeamMemberProfile(
      {
        profileId: OWNER_ID,
        maxConcurrentChats: null,
        maxConcurrentTickets: 1000,
      },
      { db: legacyMock.db, identity },
    );
    expect(legacyUpdate.member.max_concurrent_chats).toBeNull();
    expect(legacyUpdate.member.max_concurrent_tickets).toBe(1000);

    const legacyList = await _listTeamMembers({ db: legacyMock.db, identity });
    expect(legacyList[0].max_concurrent_chats).toBeNull();
    expect(legacyList[0].max_concurrent_tickets).toBe(1000);

    // Also verify resolveEffectiveConcurrencyLimit helper directly
    expect(resolveEffectiveConcurrencyLimit(200, null)).toBeNull();
    expect(resolveEffectiveConcurrencyLimit(200, 1000)).toBe(1000);
    expect(resolveEffectiveConcurrencyLimit(15, null)).toBe(15);

    // 3) _inviteTeamMember persists both maxConcurrentChats and maxConcurrentTickets
    const invited = await _inviteTeamMember(
      {
        email: "ana@excelencia.test",
        fullName: "Ana Consultora",
        role: "seller",
        maxConcurrentChats: null,
        maxConcurrentTickets: null,
      },
      { db: nativeMock.db, identity },
    );
    expect(invited.member.max_concurrent_chats).toBeNull();
    expect(invited.member.max_concurrent_tickets).toBeNull();
  });

  it("renders ConcurrencyLimitField cleanly in both Unlimited and Fixed Limit modes", () => {
    const unlimitedHtml = renderToStaticMarkup(
      React.createElement(ConcurrencyLimitField, {
        id: "chats-limit",
        label: "Limite de Conversas Simultâneas",
        value: null,
        onChange: vi.fn(),
      }),
    );
    expect(unlimitedHtml).toContain("Ilimitado");
    expect(unlimitedHtml).toContain("Sem teto simultâneo");
    expect(unlimitedHtml).not.toContain('type="number"');

    const fixedHtml = renderToStaticMarkup(
      React.createElement(ConcurrencyLimitField, {
        id: "chats-limit",
        label: "Limite de Conversas Simultâneas",
        value: 1000,
        onChange: vi.fn(),
      }),
    );
    expect(fixedHtml).toContain('value="1000"');
    expect(fixedHtml).toContain('max="10000"');
  });
});
