import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  ensureWorkspaceSession,
  ensureWorkspaceStoreSettings,
  invalidateWorkspaceRouteCache,
  WORKSPACE_SESSION_QUERY_KEY,
  WORKSPACE_STORE_SETTINGS_QUERY_KEY,
} from "@/lib/workspace-route-cache";

vi.mock("@/services/auth.functions", () => ({
  getUserSession: vi.fn(),
}));

vi.mock("@/services/store.functions", () => ({
  getStoreSettings: vi.fn(),
}));

import { getUserSession } from "@/services/auth.functions";
import { getStoreSettings } from "@/services/store.functions";

describe("workspace-route-cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("caches workspace session across client navigations and invalidates on switch", async () => {
    const queryClient = new QueryClient();
    vi.mocked(getUserSession).mockResolvedValue({ user: { id: "u1" }, store_id: "s1" } as any);

    const first = await ensureWorkspaceSession(queryClient);
    const second = await ensureWorkspaceSession(queryClient);

    expect(first?.user?.id).toBe("u1");
    expect(second?.user?.id).toBe("u1");
    expect(getUserSession).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(WORKSPACE_SESSION_QUERY_KEY)).toBeTruthy();

    invalidateWorkspaceRouteCache(queryClient);
    await ensureWorkspaceSession(queryClient);
    expect(getUserSession).toHaveBeenCalledTimes(2);
  });

  it("caches store settings across child route loaders", async () => {
    const queryClient = new QueryClient();
    vi.mocked(getStoreSettings).mockResolvedValue({ id: "s1", name: "Agencia" } as any);

    const first = await ensureWorkspaceStoreSettings(queryClient);
    const second = await ensureWorkspaceStoreSettings(queryClient);

    expect(first?.id).toBe("s1");
    expect(second?.id).toBe("s1");
    expect(getStoreSettings).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(WORKSPACE_STORE_SETTINGS_QUERY_KEY)).toBeTruthy();

    await ensureWorkspaceStoreSettings(queryClient, "s2");
    await ensureWorkspaceStoreSettings(queryClient, "s2");
    expect(getStoreSettings).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData([...WORKSPACE_STORE_SETTINGS_QUERY_KEY, "s2"])).toBeTruthy();
  });

  it("returns null gracefully when server calls reject", async () => {
    const queryClient = new QueryClient();
    vi.mocked(getUserSession).mockRejectedValue(new Error("network"));
    vi.mocked(getStoreSettings).mockRejectedValue(new Error("network"));

    await expect(ensureWorkspaceSession(queryClient)).resolves.toBeNull();
    await expect(ensureWorkspaceStoreSettings(queryClient)).resolves.toBeNull();
  });
});
