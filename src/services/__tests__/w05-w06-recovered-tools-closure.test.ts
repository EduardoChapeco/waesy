import { describe, it, expect, vi, beforeEach } from "vitest";

const STORE_A = "11111111-1111-4111-8111-111111111111";
const STORE_B = "22222222-2222-4222-8222-222222222222";
const TRIP_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-222222222222";
const TRIP_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-111111111111";
const CART_ID = "cccccccc-cccc-4ccc-8ccc-111111111111";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const runValidator = (schemaOrFn: any, raw: any) => {
      if (!schemaOrFn) return raw;
      if (typeof schemaOrFn === "function") return schemaOrFn(raw);
      if (typeof schemaOrFn.parse === "function") return schemaOrFn.parse(raw);
      return raw;
    };
    return {
      validator: (schema: any) => ({
        handler: (fn: any) => async (args: any) => {
          const raw = args && typeof args === "object" && "data" in args ? args.data : args;
          return fn({ data: runValidator(schema, raw) });
        },
      }),
      handler: (fn: any) => async (args: any) => fn(args || {}),
    };
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => null,
}));

const dbState: {
  taxLedger: any[];
  closings: any[];
  carts: any[];
  lastFilters: Record<string, any>;
} = {
  taxLedger: [],
  closings: [],
  carts: [],
  lastFilters: {},
};

let currentIdentity: any = null;

function createTableMock(table: string) {
  const eqFilters: Record<string, any> = {};
  let pendingUpdate: Record<string, any> | null = null;

  const chain: any = {
    select: () => chain,
    eq: (col: string, val: any) => {
      eqFilters[col] = val;
      dbState.lastFilters[`${table}.${col}`] = val;
      return chain;
    },
    or: () => chain,
    order: () => chain,
    insert: (payload: any) => {
      const rows = Array.isArray(payload) ? payload : [payload];
      const created = { id: `${table}-${Date.now()}`, ...rows[0] };
      if (table === "travel_tax_shield_ledger") dbState.taxLedger.push(created);
      return {
        select: () => ({
          single: async () => ({ data: created, error: null }),
        }),
      };
    },
    upsert: (payload: any) => {
      if (table === "travel_monthly_closings") {
        const idx = dbState.closings.findIndex(
          (c) => c.store_id === payload.store_id && c.competence_month === payload.competence_month,
        );
        if (idx >= 0) dbState.closings[idx] = { ...dbState.closings[idx], ...payload };
        else dbState.closings.push({ id: `close-${Date.now()}`, ...payload });
      }
      return Promise.resolve({ data: payload, error: null });
    },
    update: (patch: Record<string, any>) => {
      pendingUpdate = patch;
      return chain;
    },
    maybeSingle: async () => {
      if (table === "tourism_trips") {
        if (eqFilters.id === TRIP_B_ID) return { data: { id: TRIP_B_ID, store_id: STORE_B }, error: null };
        if (eqFilters.id === TRIP_A_ID) return { data: { id: TRIP_A_ID, store_id: STORE_A }, error: null };
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
    single: async () => {
      if (table === "abandoned_carts_log" && pendingUpdate) {
        const hit = dbState.carts.find(
          (c) => c.id === eqFilters.id && c.store_id === eqFilters.store_id,
        );
        if (!hit) return { data: null, error: { message: "Not found or cross-tenant denied" } };
        Object.assign(hit, pendingUpdate);
        return { data: hit, error: null };
      }
      return { data: null, error: null };
    },
    then: (resolve: any, reject: any) => {
      let data: any[] = [];
      if (table === "travel_tax_shield_ledger") {
        data = dbState.taxLedger.filter((r) => !eqFilters.store_id || r.store_id === eqFilters.store_id);
      } else if (table === "travel_monthly_closings") {
        data = dbState.closings.filter((r) => !eqFilters.store_id || r.store_id === eqFilters.store_id);
      }
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({ from: (t: string) => createTableMock(t) }),
  getAnonServerClient: () => ({ from: (t: string) => createTableMock(t) }),
  SupabaseUnconfiguredError: class SupabaseUnconfiguredError extends Error {},
}));

vi.mock("@/lib/server-access", async () => {
  const core = await vi.importActual<typeof import("@/lib/identity-core")>("@/lib/identity-core");
  return {
    STAFF_ROLES: core.STAFF_ROLES,
    OWNER_ROLES: core.OWNER_ROLES,
    MANAGER_ROLES: core.MANAGER_ROLES,
    assertStoreAccess: core.assertStoreAccess,
    getServerIdentity: async () => currentIdentity,
    requireStaff: async () => {
      core.assertStoreAccess(currentIdentity, core.STAFF_ROLES);
      return currentIdentity;
    },
    requireStoreManagerIdentity: async () => {
      core.assertStoreAccess(currentIdentity, [...core.MANAGER_ROLES, "content"]);
      return currentIdentity;
    },
  };
});

describe("W05–W06 Recovered Features End-to-End Closure (REG-07 Tax Shield + REG-28 Abandoned Carts)", () => {
  beforeEach(() => {
    currentIdentity = {
      id: "staff-1",
      role: "owner",
      store_id: STORE_A,
      isPlatformAdmin: false,
      memberships: [{ store_id: STORE_A, role: "owner" }],
    };
    dbState.taxLedger = [];
    dbState.closings = [];
    dbState.carts = [{ id: CART_ID, store_id: STORE_A, status: "abandoned" }];
    dbState.lastFilters = {};
  });

  it("REG-07: recordTaxShieldEntry computes projected_tax_cents server-side, blocks cross-tenant tripId & closes monthly competence", async () => {
    const {
      recordTaxShieldEntry,
      listTaxShieldEntries,
      closeMonthlyCompetence,
      listMonthlyClosings,
    } = await import("../travel-continuous-flow.functions");

    // Cross-tenant tripId MUST be rejected
    await expect(
      recordTaxShieldEntry({
        data: {
          tripId: TRIP_B_ID,
          entryCode: "TS-999",
          operatorName: "CVC",
          operatorLocator: "LOC999",
          clientName: "Cliente X",
          grossOperatorVolumeCents: 1000000,
          operatorCostCents: 850000,
          agencyGrossTakeRateCents: 150000,
          taxableServiceBaseCents: 150000,
          projectedTaxRatePct: 6,
          invoiceStatus: "pending",
        },
      }),
    ).rejects.toThrow(/Unauthorized/i);

    // Valid own-store tripId persists with server-computed projected_tax_cents (6% of R$ 1.500,00 = R$ 90,00 = 9000)
    const created = await recordTaxShieldEntry({
      data: {
        tripId: TRIP_A_ID,
        entryCode: "TS-001",
        operatorName: "CVC",
        operatorLocator: "LOC001",
        clientName: "Maria Silva",
        grossOperatorVolumeCents: 1000000,
        operatorCostCents: 850000,
        agencyGrossTakeRateCents: 150000,
        taxableServiceBaseCents: 150000,
        projectedTaxRatePct: 6,
        invoiceStatus: "pending",
      },
    });
    expect(created.success).toBe(true);
    expect(dbState.taxLedger[0].store_id).toBe(STORE_A);
    expect(dbState.taxLedger[0].projected_tax_cents).toBe(9000);

    const entries = await listTaxShieldEntries({ data: {} });
    expect(entries).toHaveLength(1);
    expect(entries[0].entry_code).toBe("TS-001");

    // Monthly closing transitions to closed scoped to identity.store_id
    await expect(
      closeMonthlyCompetence({ data: { competenceMonth: "invalid-month" } }),
    ).rejects.toThrow();

    const closingRes = await closeMonthlyCompetence({ data: { competenceMonth: "2026-10-01" } });
    expect(closingRes.success).toBe(true);

    const closings = await listMonthlyClosings();
    expect(closings).toHaveLength(1);
    expect(closings[0].status).toBe("closed");
    expect(closings[0].store_id).toBe(STORE_A);
  });

  it("REG-28: updateAbandonedCartStatus scopes by identity.store_id and persists status transitions", async () => {
    const { updateAbandonedCartStatus } = await import("../marketing-engagement.functions");

    // Updated cleanly inside owning store A
    const updated = await updateAbandonedCartStatus({
      data: { id: CART_ID, status: "recovered" },
    });
    expect(updated.status).toBe("recovered");
    expect(dbState.lastFilters["abandoned_carts_log.store_id"]).toBe(STORE_A);

    // Cross-tenant store B cannot mutate store A's cart
    currentIdentity = {
      id: "staff-b",
      role: "owner",
      store_id: STORE_B,
      isPlatformAdmin: false,
      memberships: [{ store_id: STORE_B, role: "owner" }],
    };
    await expect(
      updateAbandonedCartStatus({ data: { id: CART_ID, status: "lost" } }),
    ).rejects.toThrow(/Erro ao atualizar status/i);
    expect(dbState.carts[0].status).toBe("recovered");
  });
});
