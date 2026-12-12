import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

const STORE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_1 = "11111111-1111-4111-8111-111111111111";

const mockGetServerIdentity = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
  };
});

import {
  getWorkspaceViewPreference,
  resetWorkspaceViewPreference,
} from "@/services/workspace-view-preferences.functions";

describe("wave1 security hardening — workspace-view-preferences cross-tenant IDOR", () => {
  beforeEach(() => {
    mockGetServerIdentity.mockReset();
    mockFrom.mockReset();
  });

  it("blocks resetWorkspaceViewPreference when target store_id belongs to another tenant", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: USER_1,
      role: "owner",
      store_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
      isPlatformAdmin: false,
    });

    await expect(
      resetWorkspaceViewPreference({ data: { store_id: STORE_B, module: "clientes" } }),
    ).rejects.toThrow(/unauthorized|insufficient permissions/i);

    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("allows resetWorkspaceViewPreference for authorized store_id", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: USER_1,
      role: "owner",
      store_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
      isPlatformAdmin: false,
    });

    const eqChain = {
      eq: vi.fn().mockReturnThis(),
      then: (resolve: (v: any) => void) => resolve({ error: null }),
    };
    mockFrom.mockReturnValue({ delete: () => eqChain });

    const res = await resetWorkspaceViewPreference({
      data: { store_id: STORE_A, module: "clientes" },
    });

    expect(res.success).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith("workspace_user_view_preferences");
  });

  it("does not query DB in getWorkspaceViewPreference when target store_id is foreign", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: USER_1,
      role: "owner",
      store_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
      isPlatformAdmin: false,
    });

    const res = await getWorkspaceViewPreference({
      data: { store_id: STORE_B, module: "clientes" },
    });

    expect(res.store_id).toBe(STORE_B);
    expect(res.view_mode).toBe("table");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("queries DB in getWorkspaceViewPreference when target store_id is authorized", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: USER_1,
      role: "owner",
      store_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
      isPlatformAdmin: false,
    });

    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        store_id: STORE_A,
        module: "clientes",
        view_mode: "kanban",
        column_settings: {},
        sort_field: null,
        sort_direction: null,
        filters: {},
      },
      error: null,
    });
    const chain = { eq: vi.fn().mockReturnThis(), maybeSingle };
    mockFrom.mockReturnValue({ select: () => chain });

    const res = await getWorkspaceViewPreference({
      data: { store_id: STORE_A, module: "clientes" },
    });

    expect(mockFrom).toHaveBeenCalledWith("workspace_user_view_preferences");
    expect(res.view_mode).toBe("kanban");
  });
});
