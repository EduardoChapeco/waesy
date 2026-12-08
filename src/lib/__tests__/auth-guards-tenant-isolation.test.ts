import { describe, expect, it, vi, beforeEach } from "vitest";

const mockGetServerIdentity = vi.fn();

vi.mock("@/lib/identity.server", () => ({
  getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
}));

import { requireRole, requireOwner } from "@/lib/auth-guards.server";

describe("auth-guards.server — isolamento multi-tenant em requireRole", () => {
  beforeEach(() => {
    mockGetServerIdentity.mockReset();
  });

  it("rejeita usuário não autenticado", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: null,
      role: "customer",
      store_id: null,
      memberships: [],
    });

    await expect(requireRole(["owner"])).rejects.toThrow("Unauthorized");
  });

  it("bloqueia vazamento cross-tenant quando store_id ativo não pertence às memberships", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: "user-1",
      role: "customer",
      store_id: "store-foreign",
      memberships: [{ store_id: "store-owned", role: "owner" }],
    });

    await expect(requireOwner()).rejects.toThrow("Forbidden");
  });

  it("bloqueia escalação de privilégio via fallback para outra loja quando cargo na loja ativa é insuficiente", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: "user-1",
      role: "customer",
      store_id: "store-a",
      memberships: [
        { store_id: "store-a", role: "seller" },
        { store_id: "store-b", role: "owner" },
      ],
    });

    await expect(requireOwner()).rejects.toThrow("Forbidden");
  });

  it("recupera contexto corporativo quando store_id é nulo e há membership autorizada", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: "user-1",
      role: "customer",
      store_id: null,
      memberships: [{ store_id: "store-a", role: "owner" }],
    });

    await expect(requireOwner()).resolves.toMatchObject({
      id: "user-1",
      role: "owner",
      store_id: "store-a",
    });
  });

  it("permite platform_admin/master globalmente", async () => {
    mockGetServerIdentity.mockResolvedValue({
      id: "admin-1",
      role: "platform_admin",
      store_id: null,
      memberships: [{ store_id: "store-a", role: "owner" }],
    });

    await expect(requireRole(["owner"])).resolves.toMatchObject({
      id: "admin-1",
      role: "platform_admin",
      store_id: "store-a",
    });
  });
});
