import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn({ data: args?.data }),
  }),
}));

const mockState = vi.hoisted(() => ({
  identity: { id: "user-1", role: "owner", store_id: "store-a" } as any,
  requireAdminError: null as Error | null,
  assertStoreError: null as Error | null,
  recordedEqs: [] as Array<{ table: string; col: string; val: any }>,
}));

vi.mock("@/lib/server-access", () => ({
  STAFF_ROLES: ["owner", "admin", "manager", "seller", "cashier", "staff"],
  getServerIdentity: vi.fn(async () => mockState.identity),
  requireAdmin: vi.fn(async () => {
    if (mockState.requireAdminError) throw mockState.requireAdminError;
    return true;
  }),
  assertStoreAccess: vi.fn((identity: any) => {
    if (mockState.assertStoreError) throw mockState.assertStoreError;
    if (!identity?.id || !identity?.store_id) {
      throw new Error("Acesso negado.");
    }
  }),
}));

vi.mock("@/lib/supabase", () => ({
  SupabaseUnconfiguredError: class extends Error {},
  getServerClient: () => ({
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        update: () => chain,
        insert: () => chain,
        eq: (col: string, val: any) => {
          mockState.recordedEqs.push({ table, col, val });
          return chain;
        },
        in: () => chain,
        order: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ data: { id: "ship-1" }, error: null }),
        then: (resolve: any) => resolve({ data: [], error: null }),
      };
      return chain;
    },
  }),
}));

vi.mock("./api-orchestrator.functions", () => ({
  executeUnifiedAiCall: vi.fn(),
}));

import { _listShipments, _getShipmentById, _listPendingFulfillment } from "../fulfillment.functions";
import { getAiQualityDashboardLogic } from "../ai-quality-benchmark.functions";
import { submitAndClassifyHotelReview } from "../travel-reviews.functions";

describe("R0 Dormant Endpoints Zero-Trust Security Hardening", () => {
  beforeEach(() => {
    mockState.identity = { id: "user-1", role: "owner", store_id: "store-a" };
    mockState.requireAdminError = null;
    mockState.assertStoreError = null;
    mockState.recordedEqs = [];
  });

  it("fulfillment reads enforce tenant store_id isolation on shipments and orders", async () => {
    await _listShipments();
    await _getShipmentById("11111111-1111-1111-1111-111111111111");
    await _listPendingFulfillment();

    expect(mockState.recordedEqs).toContainEqual({
      table: "shipments",
      col: "store_id",
      val: "store-a",
    });
    expect(mockState.recordedEqs).toContainEqual({
      table: "orders",
      col: "store_id",
      val: "store-a",
    });
  });

  it("fulfillment reads reject unauthorized or missing store context before querying DB", async () => {
    mockState.identity = { id: null, role: "customer", store_id: null };
    mockState.assertStoreError = new Error("Forbidden");

    await expect(_listShipments()).rejects.toThrow("Forbidden");
    await expect(_getShipmentById("11111111-1111-1111-1111-111111111111")).rejects.toThrow("Forbidden");
    await expect(_listPendingFulfillment()).rejects.toThrow("Forbidden");
    expect(mockState.recordedEqs).toHaveLength(0);
  });

  it("ai-quality-benchmark propagates requireAdmin failure instead of masking inside try/catch", async () => {
    mockState.requireAdminError = new Error("Admin required");
    await expect(getAiQualityDashboardLogic()).rejects.toThrow("Admin required");
  });

  it("submitAndClassifyHotelReview rejects unauthenticated anonymous calls before invoking AI", async () => {
    mockState.identity = { id: null, role: "customer", store_id: null };
    await expect(
      submitAndClassifyHotelReview({
        data: {
          globalHotelId: "11111111-1111-1111-1111-111111111111",
          comment: "Excelente hotel para família",
          hotelRating: 5,
        },
      } as any),
    ).rejects.toThrow("Autenticação obrigatória");
  });
});
