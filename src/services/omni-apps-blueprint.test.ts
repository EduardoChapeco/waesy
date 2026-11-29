import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  OMNI_APP_BLUEPRINTS,
  buildCanonicalOmniAppPageSnapshot,
  installOmniApp,
  listOmniAppBlueprints,
} from "./omni-apps-blueprint.functions";
import { OmniAppIdSchema } from "@/types/omni-apps";
import { OmniPageDocumentSchema } from "@/types/omni-builder";
import { getSiteBlockByIdStrict } from "@/components/builder/registry";

const { mockDbRows, mockInsertedVersions, mockGetServerClient } = vi.hoisted(() => {
  const mockDbRows: any[] = [];
  const mockInsertedVersions: any[] = [];

  const createTableMock = (table: string) => {
    const state = {
      filters: {} as Record<string, any>,
      pendingInsert: null as any,
      pendingUpdate: null as any,
    };

    const query: any = {
      select: () => query,
      eq: (col: string, val: any) => {
        state.filters[col] = val;
        return query;
      },
      order: () => query,
      limit: () => query,
      insert: (payload: any) => {
        state.pendingInsert = payload;
        if (table === "experience_versions") {
          mockInsertedVersions.push(payload);
        }
        return query;
      },
      update: (payload: any) => {
        state.pendingUpdate = payload;
        return query;
      },
      maybeSingle: async () => {
        if (table === "experience_documents") {
          const found = mockDbRows.find(
            (r) =>
              (!state.filters.store_id || r.store_id === state.filters.store_id) &&
              (!state.filters.slug || r.slug === state.filters.slug) &&
              (!state.filters.id || r.id === state.filters.id),
          );
          return { data: found || null, error: null };
        }
        if (table === "experience_versions") {
          const versions = mockInsertedVersions.filter(
            (v) => v.document_id === state.filters.document_id,
          );
          const maxV = versions.reduce((acc, v) => Math.max(acc, Number(v.version_number || 0)), 0);
          return { data: maxV > 0 ? { version_number: maxV } : null, error: null };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (table === "experience_documents" && state.pendingInsert) {
          const created = {
            id: `doc-${mockDbRows.length + 1}-${state.pendingInsert.slug}`,
            ...state.pendingInsert,
          };
          mockDbRows.push(created);
          return { data: created, error: null };
        }
        return { data: null, error: null };
      },
      then: (resolve: any) => {
        if (table === "experience_documents" && state.pendingUpdate) {
          const idx = mockDbRows.findIndex((r) => r.id === state.filters.id);
          if (idx !== -1) {
            mockDbRows[idx] = { ...mockDbRows[idx], ...state.pendingUpdate };
          }
          return Promise.resolve({ data: null, error: null }).then(resolve);
        }
        if (table === "experience_documents") {
          const matched = mockDbRows.filter(
            (r) => !state.filters.store_id || r.store_id === state.filters.store_id,
          );
          return Promise.resolve({ data: matched, error: null }).then(resolve);
        }
        return Promise.resolve({ data: null, error: null }).then(resolve);
      },
    };
    return query;
  };

  return {
    mockDbRows,
    mockInsertedVersions,
    mockGetServerClient: vi.fn(() => ({
      from: (table: string) => createTableMock(table),
    })),
  };
});

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: (fn: any) => ({
        handler: (h: any) => async (input: any) => {
          const parsed = fn ? fn(input?.data) : input?.data;
          return h({ data: parsed });
        },
      }),
      middleware: () => chain,
      handler: (h: any) => async (input: any) => h({ data: input?.data }),
    };
    return chain;
  },
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockGetServerClient(),
}));

vi.mock("@/lib/server-access", () => ({
  requireAdmin: vi.fn(async () => undefined),
  STAFF_ROLES: ["owner", "admin", "manager", "editor"],
  assertStoreAccess: vi.fn((identity: any, _roles: any, targetStoreId: string) => {
    if (!identity || identity.store_id !== targetStoreId) {
      throw new Error("IDOR_BLOCKED: acesso negado para loja externa.");
    }
  }),
  getServerIdentity: vi.fn(async () => ({
    id: "profile-admin-1",
    store_id: "11111111-1111-4111-8111-111111111111",
    role: "owner",
  })),
}));

vi.mock("@/lib/logger", () => ({
  logSystemError: vi.fn(),
}));

const STORE_UUID = "11111111-1111-4111-8111-111111111111";

describe("Omni Apps Blueprint Engine (Wix App Market Parity)", () => {
  beforeEach(() => {
    mockDbRows.length = 0;
    mockInsertedVersions.length = 0;
    vi.clearAllMocks();
  });

  it("contém exatamente os 8 pacotes de apps declarativos canônicos sem jargão dev no nome", () => {
    const appIds = Object.keys(OMNI_APP_BLUEPRINTS);
    expect(appIds).toHaveLength(8);
    expect(appIds).toContain("supermarket");
    expect(appIds).toContain("delivery");
    expect(appIds).toContain("tourism");
    expect(appIds).toContain("events");
    expect(appIds).toContain("appointments");
    expect(appIds).toContain("ecommerce");
    expect(appIds).toContain("biolink");
    expect(appIds).toContain("news");
    expect(OMNI_APP_BLUEPRINTS.biolink.name).not.toContain("Hopp Parity");
  });

  it("garante que 100% das páginas de todos os 8 blueprints geram snapshots válidos com blocos não-vazios e registrados no registry", () => {
    for (const [id, blueprint] of Object.entries(OMNI_APP_BLUEPRINTS)) {
      expect(OmniAppIdSchema.safeParse(id).success).toBe(true);
      expect(blueprint.id).toBe(id);
      expect(blueprint.name).toBeDefined();
      expect(blueprint.tagline).toBeDefined();
      expect(blueprint.pages.length).toBeGreaterThanOrEqual(1);

      for (const page of blueprint.pages) {
        const snapshot = buildCanonicalOmniAppPageSnapshot(blueprint.id, blueprint, page, STORE_UUID);
        const parsed = OmniPageDocumentSchema.safeParse(snapshot);
        expect(parsed.success, `${id}/${page.slug} deve passar no OmniPageDocumentSchema`).toBe(true);
        expect(snapshot.blocks.length).toBeGreaterThan(0);
        for (const blk of snapshot.blocks) {
          expect(
            getSiteBlockByIdStrict(blk.type),
            `bloco ${blk.type} em ${id}/${page.slug} deve resolver no registry`,
          ).toBeDefined();
        }
      }
    }
  });

  it("verifica integridade das páginas provisionadas pelo App Supermercado", () => {
    const supermarketApp = OMNI_APP_BLUEPRINTS.supermarket;
    expect(supermarketApp.pages.some((p) => p.isHome)).toBe(true);

    const slugs = supermarketApp.pages.map((p) => p.slug);
    expect(slugs).toContain("mercado");
    expect(slugs).toContain("departamento");
    expect(slugs).toContain("produto");
    expect(slugs).toContain("carrinho");
    expect(slugs).toContain("pedidos");
    expect(slugs).toContain("clube");

    const homePage = supermarketApp.pages.find((p) => p.slug === "mercado")!;
    expect(homePage.initialBlocks.some((b) => b.type === "supermarket_hero_carousel")).toBe(true);
    expect(homePage.initialBlocks.some((b) => b.type === "supermarket_fulfillment_pill")).toBe(true);
    expect(homePage.initialBlocks.some((b) => b.type === "supermarket_category_dock")).toBe(true);
  });

  it("verifica integridade dos botões e navegação nativa do App Gastronomia & Delivery", () => {
    const deliveryApp = OMNI_APP_BLUEPRINTS.delivery;
    expect(deliveryApp.navItems.length).toBeGreaterThanOrEqual(3);
    expect(deliveryApp.dataRequirements.tableManagement).toBe(true);

    const deliverySlugs = deliveryApp.pages.map((p) => p.slug);
    expect(deliverySlugs).toContain("cardapio");
    expect(deliverySlugs).toContain("produto");
    expect(deliverySlugs).toContain("carrinho");
    expect(deliverySlugs).toContain("pedidos");
    expect(deliverySlugs).toContain("acompanhar");
  });

  it("valida que páginas possuem meta SEO completa sem campos vazios", () => {
    for (const app of Object.values(OMNI_APP_BLUEPRINTS)) {
      for (const page of app.pages) {
        expect(page.seo.title.length).toBeGreaterThan(5);
        expect(page.seo.description.length).toBeGreaterThan(10);
        expect(typeof page.seo.allowIndexing).toBe("boolean");
      }
    }
  });

  it("installOmniApp provisiona páginas com blocos não-vazios, retorna página principal em pages[0] e impede duplicação na 2ª chamada", async () => {
    const first = await installOmniApp({ data: { appId: "tourism", storeId: STORE_UUID } });
    expect(first.status).toBe("ok");
    expect(first.alreadyInstalled).toBe(false);
    expect(first.createdCount).toBe(2);
    expect(first.pages).toHaveLength(2);
    expect(first.pages[0].isHome).toBe(true);
    expect(first.pages[0].slug).toBe("turismo");
    expect(first.pages[0].snapshot?.blocks.length).toBeGreaterThanOrEqual(3);
    expect(mockDbRows).toHaveLength(2);
    expect(mockInsertedVersions).toHaveLength(2);

    // 2ª chamada: não duplica linhas e sinaliza alreadyInstalled: true preservando blocos
    const second = await installOmniApp({ data: { appId: "tourism", storeId: STORE_UUID } });
    expect(second.alreadyInstalled).toBe(true);
    expect(second.createdCount).toBe(0);
    expect(second.pages[0].id).toBe(first.pages[0].id);
    expect(second.pages[0].snapshot?.blocks.length).toBeGreaterThanOrEqual(3);
    expect(mockDbRows).toHaveLength(2);
  });

  it("repara automaticamente página legada vazia (0 blocos) sem duplicar experience_documents", async () => {
    mockDbRows.push({
      id: "legacy-empty-turismo",
      store_id: STORE_UUID,
      slug: "turismo",
      title: "Viagens & Pacotes",
      settings: { omni_page_draft: { blocks: [] } },
    });

    const res = await installOmniApp({ data: { appId: "tourism", storeId: STORE_UUID } });
    expect(res.alreadyInstalled).toBe(false);
    expect(res.pages[0].id).toBe("legacy-empty-turismo");
    expect(res.pages[0].snapshot?.blocks.length).toBeGreaterThanOrEqual(3);
    expect(mockDbRows.filter((r) => r.slug === "turismo")).toHaveLength(1);
  });

  it("listOmniAppBlueprints detecta instalação pelo slug principal/installed_app_id sem falso positivo em slugs compartilhados", async () => {
    await installOmniApp({ data: { appId: "delivery", storeId: STORE_UUID } });
    const listed = await listOmniAppBlueprints({ data: { storeId: STORE_UUID } });

    const installedIds = listed.installed.map((i) => i.appId);
    expect(installedIds).toEqual(["delivery"]);
    expect(installedIds).not.toContain("supermarket");
    expect(installedIds).not.toContain("ecommerce");
    expect(installedIds).not.toContain("events");
    expect(installedIds).not.toContain("appointments");
  });

  it("bloqueia instalação cross-tenant (IDOR) quando admin da loja A tenta provisionar app na loja B", async () => {
    const foreignStoreId = "22222222-2222-4222-8222-222222222222";
    await expect(
      installOmniApp({ data: { appId: "tourism", storeId: foreignStoreId } }),
    ).rejects.toThrow(/IDOR_BLOCKED|acesso negado/i);
    expect(mockDbRows).toHaveLength(0);
  });
});
