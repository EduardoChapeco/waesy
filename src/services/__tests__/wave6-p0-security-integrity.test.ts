import { describe, it, expect, vi, beforeEach } from "vitest";

const mockIdentity = {
  id: "11111111-1111-4111-8111-111111111111",
  store_id: "22222222-2222-4222-8222-222222222222",
  role: "owner",
  isPlatformAdmin: false,
};

let mockDbResolver: (table: string) => any;

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: () => chain,
      handler: (fn: any) => (input: any) => fn({ data: input?.data ?? input }),
    };
    return chain;
  },
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => new Request("https://waesy.com.br/"),
  getRequestHeader: () => "",
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: vi.fn(async () => mockIdentity),
  requirePlatformAdmin: vi.fn(async () => {
    throw new Error("Admin only");
  }),
  assertStoreAccess: vi.fn((identity: any, _roles?: any, storeId?: string) => {
    if (storeId && identity?.store_id !== storeId && !identity?.isPlatformAdmin) {
      throw new Error("Acesso negado para esta loja.");
    }
  }),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => mockDbResolver(table),
    rpc: vi.fn(async () => ({ data: null, error: null })),
  }),
}));

function makeQueryChain(result: { data?: any; error?: any }) {
  const chain: any = {
    select: () => chain,
    insert: () => chain,
    update: () => chain,
    delete: () => chain,
    eq: () => chain,
    neq: () => chain,
    in: () => chain,
    is: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => result,
    single: async () => result,
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe("Wave 6 P0 Security & Integrity Regression Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("recordStaffActionLog blocks cross-tenant store_id injection", async () => {
    const { recordStaffActionLog } = await import("@/services/admin-360-governance.functions");
    mockDbResolver = () => makeQueryChain({ data: null, error: null });

    await expect(
      recordStaffActionLog({
        data: {
          storeId: "99999999-9999-4999-8999-999999999999",
          module: "orders",
          action: "forged_action",
        },
      }),
    ).rejects.toThrow(/Acesso negado/i);
  });

  it("listAiArtifactVersions returns empty array for artifact owned by another user/workspace", async () => {
    const { listAiArtifactVersions } = await import("@/services/ai-artifact-compiler.functions");
    mockDbResolver = (table) => {
      if (table === "ai_artifacts") {
        return makeQueryChain({
          data: {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            user_id: "77777777-7777-4777-8777-777777777777",
            workspace_id: "99999999-9999-4999-8999-999999999999",
          },
          error: null,
        });
      }
      return makeQueryChain({ data: [{ id: "should-not-leak" }], error: null });
    };

    const res = await listAiArtifactVersions({
      data: { artifactId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    });
    expect(res).toEqual([]);
  });

  it("validateCredentialCheckin blocks cross-tenant eventId", async () => {
    const { validateCredentialCheckin } = await import("@/services/events.functions");
    mockDbResolver = (table) => {
      if (table === "events") {
        return makeQueryChain({
          data: {
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            store_id: "99999999-9999-4999-8999-999999999999",
          },
          error: null,
        });
      }
      return makeQueryChain({ data: null, error: null });
    };

    await expect(
      validateCredentialCheckin({
        data: {
          eventId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          qrCode: "CRED-123",
        },
      }),
    ).rejects.toThrow(/Acesso negado/i);
  });

  it("listPassengerCheckins rejects tour_id belonging to another store", async () => {
    const { listPassengerCheckins } = await import("@/services/group-tour-boarding.functions");
    mockDbResolver = (table) => {
      if (table === "tourism_experiences") {
        return makeQueryChain({
          data: {
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            store_id: "99999999-9999-4999-8999-999999999999",
          },
          error: null,
        });
      }
      return makeQueryChain({ data: [], error: null });
    };

    await expect(
      listPassengerCheckins({
        data: {
          store_id: mockIdentity.store_id,
          tour_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        },
      }),
    ).rejects.toThrow(/não pertence/i);
  });

  it("processPosMultiPayment rejects payment sum lower than order total_cents", async () => {
    const { processPosMultiPayment } = await import("@/services/pdv.functions");
    mockDbResolver = (table) => {
      if (table === "orders") {
        return makeQueryChain({
          data: {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            total_cents: 5000,
            status: "draft",
          },
          error: null,
        });
      }
      return makeQueryChain({ data: null, error: null });
    };

    await expect(
      processPosMultiPayment({
        data: {
          orderId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          payments: [{ paymentMethod: "pix", amountCents: 100 }],
        },
      }),
    ).rejects.toThrow(/inferior ao total/i);
  });

  it("cancelByCustomerNoShow enforces 3-minute arrival tolerance", async () => {
    const { cancelByCustomerNoShow } = await import("@/services/mobility.functions");
    const arrivedJustNow = new Date(Date.now() - 30 * 1000).toISOString();
    mockDbResolver = (table) => {
      if (table === "courier_profiles") {
        return makeQueryChain({ data: { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }, error: null });
      }
      if (table === "mobility_requests") {
        return makeQueryChain({
          data: {
            id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
            courier_profile_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            status: "accepted",
            notes: `Chegada registrada em ${arrivedJustNow} (GPS: -26.7, -53.5).`,
          },
          error: null,
        });
      }
      return makeQueryChain({ data: null, error: null });
    };

    await expect(
      cancelByCustomerNoShow({
        data: { requestId: "ffffffff-ffff-4fff-8fff-ffffffffffff" },
      }),
    ).rejects.toThrow(/tolerância mínima de 3 minutos/i);
  });
});
