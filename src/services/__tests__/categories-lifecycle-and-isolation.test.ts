import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSingle = vi.fn();
const mockMaybeSingle = vi.fn();
const mockEqCalls: Array<[string, string, unknown]> = [];
const mockUpdateCalls: Array<[string, unknown]> = [];
const mockDeleteCalls: string[] = [];

function makeBuilder(table: string, result: any = { data: [], error: null }) {
  const b: any = {
    select: vi.fn(() => b),
    order: vi.fn(() => b),
    limit: vi.fn(() => b),
    eq: vi.fn((col: string, val: unknown) => {
      mockEqCalls.push([table, col, val]);
      return b;
    }),
    update: vi.fn((payload: unknown) => {
      mockUpdateCalls.push([table, payload]);
      return b;
    }),
    delete: vi.fn(() => {
      mockDeleteCalls.push(table);
      return b;
    }),
    single: vi.fn(() => mockSingle()),
    maybeSingle: vi.fn(() => mockMaybeSingle()),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return b;
}

const mockFrom = vi.fn();

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({ from: mockFrom }),
  getServerClientOrThrow: () => ({ from: mockFrom }),
  SupabaseUnconfiguredError: class SupabaseUnconfiguredError extends Error {},
}));

vi.mock("@/lib/server-access", () => ({
  requireAdmin: vi.fn().mockResolvedValue({ user_id: "u-1", role: "owner", store_id: "store-a" }),
  getServerIdentity: vi.fn().mockResolvedValue({ user_id: "u-1", role: "owner", store_id: "store-a" }),
}));

import {
  _listCategories,
  _getCategoryById,
  _updateCategory,
  _deleteCategory,
  _reorderCategories,
} from "../admin-catalog.functions";

describe("Categories Lifecycle & Multi-Tenant Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEqCalls.length = 0;
    mockUpdateCalls.length = 0;
    mockDeleteCalls.length = 0;
  });

  it("lists categories scoped by store_id with cover_url and product_count", async () => {
    mockFrom.mockImplementation((table: string) =>
      makeBuilder(table, {
        data: [
          {
            id: "cat-1",
            name: "Pacotes Nacionais",
            slug: "pacotes-nacionais",
            cover_url: "https://cdn.waesy.com.br/c1.jpg",
            status: "active",
            sort_order: 0,
            parent_id: null,
            product_categories: [{ count: 3 }],
          },
        ],
        error: null,
      }),
    );

    const rows = await _listCategories("store-a");
    expect(rows).toHaveLength(1);
    expect(rows?.[0].cover_url).toBe("https://cdn.waesy.com.br/c1.jpg");
    expect((rows?.[0] as any).product_count).toBe(3);
    expect(mockEqCalls).toContainEqual(["categories", "store_id", "store-a"]);
  });

  it("scopes _getCategoryById by store_id to prevent cross-tenant IDOR", async () => {
    mockSingle.mockResolvedValueOnce({ data: { id: "cat-1", store_id: "store-a" }, error: null });
    mockFrom.mockImplementation((table: string) => makeBuilder(table));

    const cat = await _getCategoryById("cat-1", "store-a");
    expect(cat.id).toBe("cat-1");
    expect(mockEqCalls).toContainEqual(["categories", "id", "cat-1"]);
    expect(mockEqCalls).toContainEqual(["categories", "store_id", "store-a"]);
  });

  it("blocks self-parenting in _updateCategory", async () => {
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    await expect(
      _updateCategory({ id: "cat-1", parent_id: "cat-1" }, "store-a"),
    ).rejects.toThrow("Uma categoria não pode ser pai dela mesma.");
  });

  it("promotes child categories, unlinks products and deletes category inside store_id", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: "cat-1", name: "Cruzeiros", store_id: "store-a" },
      error: null,
    });
    mockFrom.mockImplementation((table: string) => makeBuilder(table, { error: null }));

    const res = await _deleteCategory("cat-1", "store-a");
    expect(res).toEqual({ deleted: true, id: "cat-1", name: "Cruzeiros" });
    expect(mockUpdateCalls).toContainEqual(["categories", { parent_id: null }]);
    expect(mockDeleteCalls).toContain("product_categories");
    expect(mockDeleteCalls).toContain("categories");
    expect(mockEqCalls).toContainEqual(["categories", "store_id", "store-a"]);
  });

  it("refuses deleting a category belonging to another store", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockFrom.mockImplementation((table: string) => makeBuilder(table));

    await expect(_deleteCategory("cat-other", "store-a")).rejects.toThrow(
      "Categoria não encontrada nesta loja.",
    );
    expect(mockDeleteCalls).toHaveLength(0);
  });

  it("reorders categories with deduplicated IDs scoped by store_id", async () => {
    mockFrom.mockImplementation((table: string) => makeBuilder(table, { error: null }));
    const res = await _reorderCategories(["cat-2", "cat-1", "cat-2"], "store-a");
    expect(res).toEqual({ ok: true, count: 2 });
    expect(mockUpdateCalls).toEqual([
      ["categories", { sort_order: 0 }],
      ["categories", { sort_order: 1 }],
    ]);
    expect(mockEqCalls.filter(([t, c, v]) => t === "categories" && c === "store_id" && v === "store-a")).toHaveLength(2);
  });
});
