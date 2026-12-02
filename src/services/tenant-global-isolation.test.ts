import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("@/lib/tenant.server");

const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ limit: vi.fn(() => ({ maybeSingle: mockMaybeSingle })) }));
const mockFrom = vi.fn(() => ({ select: vi.fn(() => ({ eq: mockEq })) }));

const mockHeaders = new Map<string, string>();
const mockCookies = new Map<string, string>();

vi.mock("@tanstack/start-server-core", () => ({
  getRequestHeader: (key: string) => mockHeaders.get(key.toLowerCase()) || undefined,
  getCookie: (key: string) => mockCookies.get(key) || undefined,
}));

vi.mock("@/lib/supabase", () => ({
  getAnonServerClient: () => ({ from: mockFrom }),
  getServerClient: () => ({ from: mockFrom }),
}));

describe("W1-ISO-001: Zero-Leakage Global Platform vs Tenant Context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHeaders.clear();
    mockCookies.clear();
  });

  it("ignores workspace tenant cookie on PLATFORM_GLOBAL host in resolveTenantHostStoreId", async () => {
    const { resolveTenantHostStoreId, resolveTenantStoreId } = await import("@/lib/tenant.server");
    mockHeaders.set("host", "usewaesy.com");
    mockHeaders.set("cookie", "waesy_active_tenant=excelencia-tour-uuid; waesy_store_id=excelencia-tour-uuid");
    mockCookies.set("waesy_active_tenant", "excelencia-tour-uuid");

    const hostStoreId = await resolveTenantHostStoreId();
    const workspaceStoreId = await resolveTenantStoreId();

    expect(hostStoreId).toBeNull();
    expect(workspaceStoreId).toBe("excelencia-tour-uuid");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("resolves tenant store only when explicitly addressed by tenant subdomain", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: "excelencia-tour-uuid" }, error: null });
    const { resolveTenantHostStoreId } = await import("@/lib/tenant.server");

    const hostStoreId = await resolveTenantHostStoreId({ host: "excelencia-tour.usewaesy.com" });

    expect(hostStoreId).toBe("excelencia-tour-uuid");
    expect(mockFrom).toHaveBeenCalledWith("stores");
    expect(mockEq).toHaveBeenCalledWith("slug", "excelencia-tour");
  });

  it("never resolves reserved platform subdomains (www, app, admin, api) as tenant stores", async () => {
    const { resolveTenantHostStoreId } = await import("@/lib/tenant.server");

    for (const host of ["www.usewaesy.com", "app.usewaesy.com", "admin.usewaesy.com", "localhost:3000"]) {
      const id = await resolveTenantHostStoreId({ host });
      expect(id).toBeNull();
    }
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
