import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNIFIED_NICHE_SPECS,
  getNicheOnboardingStepBlueprints,
  type UnifiedNicheId,
} from "@/lib/niches/niche-ssot";
import { ConfigTabSearchSchema } from "@/routes/workspace.configuracoes.index";

const mockGetServerIdentity = vi.fn();
const mockAssertStoreAccess = vi.fn();
const mockGetServerClient = vi.fn();

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
  assertStoreAccess: (...args: unknown[]) => mockAssertStoreAccess(...args),
  clearIdentityCache: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: (...args: unknown[]) => mockGetServerClient(...args),
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@tanstack/start-server-core", () => ({
  setCookie: vi.fn(),
}));

interface MockDbOptions {
  store: Record<string, any>;
  counts?: Record<string, number>;
  brandedApp?: { id: string; is_app_enabled: boolean; template_id?: string } | null;
  theme?: { logo_url?: string | null; favicon_url?: string | null } | null;
}

function createTrackingDbMock(opts: MockDbOptions) {
  const queriedTables: string[] = [];

  const from = (table: string) => {
    queriedTables.push(table);
    const chain: Record<string, any> = {
      select: () => chain,
      eq: () => chain,
      gt: () => chain,
      is: () => chain,
      single: async () => {
        if (table === "stores") {
          return { data: opts.store, error: null };
        }
        return { data: null, error: null };
      },
      maybeSingle: async () => {
        if (table === "theme_settings") {
          return { data: opts.theme ?? null, error: null };
        }
        if (table === "store_pwa_configs") {
          return { data: opts.brandedApp ?? null, error: null };
        }
        return { data: null, error: null };
      },
      then: (resolve: (val: any) => void) => {
        const count = opts.counts?.[table] ?? 0;
        resolve({ count, error: null });
      },
    };
    return chain;
  };

  return {
    db: { from },
    queriedTables,
  };
}

describe("Onboarding Multi-Nicho SSOT & Integridade de Rotas (21 Nichos / 8 Macro-Perfis)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerIdentity.mockResolvedValue({
      id: "user-1",
      store_id: "store-1",
      role: "owner",
    });
    mockAssertStoreAccess.mockImplementation(() => undefined);
  });

  it("Turismo (EXCELENCIA TOUR) nunca retorna frete, estoque por variação ou termos de troca e não consulta shipping_rates nem product_variants", async () => {
    const { db, queriedTables } = createTrackingDbMock({
      store: {
        id: "store-1",
        name: "EXCELENCIA TOUR",
        email: "contato@excelenciatour.com.br",
        phone: "49999999999",
        cnpj: "12345678000199",
        address: "Av. Getulio Vargas, 100",
        city: "São Miguel do Oeste",
        state: "SC",
        zip_code: "89900000",
        logo_url: "https://cdn.waesy.com.br/excelencia-logo.png",
        pix_key: null,
        settings: {
          segment: "tourism",
          niche: "tourism",
        },
      },
      counts: {
        categories: 6,
        products: 2,
        tourism_experiences: 1,
        travel_suppliers: 1,
        travel_proposals: 0,
        orders: 0,
      },
      brandedApp: { id: "pwa-1", is_app_enabled: true, template_id: "cvc_travel" },
    });
    mockGetServerClient.mockReturnValue(db);

    const { _getOnboardingStatus } = await import("./onboarding.functions");
    const result = await _getOnboardingStatus();

    expect(result.storeCategory).toBe("tourism");
    expect(result.steps.length).toBe(10);

    const ids = result.steps.map((s) => s.id);
    const fullText = result.steps.map((s) => `${s.label} ${s.description}`).join(" ").toLowerCase();

    // Proibição absoluta de vazamento de varejo no Turismo
    expect(ids).not.toContain("shipping");
    expect(ids).not.toContain("stock");
    expect(fullText).not.toContain("frete");
    expect(fullText).not.toContain("tamanho/cor");
    expect(fullText).not.toContain("trocas, devoluções");
    expect(fullText).not.toContain("estoque inicial");

    // Deep-links exatos e semânticos de Turismo
    const byId = Object.fromEntries(result.steps.map((s) => [s.id, s]));
    expect(byId.payment.targetRoute).toBe("/workspace/configuracoes?tab=checkout");
    expect(byId.payment.status).toBe("unconfigured");
    expect(byId.address.targetRoute).toBe("/workspace/configuracoes?tab=contato");
    expect(byId.policies.targetRoute).toBe("/workspace/configuracoes?tab=politicas");
    expect(byId.suppliers.targetRoute).toBe("/workspace/turismo/fornecedores");
    expect(byId.suppliers.status).toBe("completed");
    expect(byId.first_sale.targetRoute).toBe("/workspace/turismo/propostas");
    expect(byId.branded_app.status).toBe("completed");

    // Prova negativa de queries: tabelas de frete/estoque nunca são consultadas para turismo
    expect(queriedTables).not.toContain("shipping_rates");
    expect(queriedTables).not.toContain("product_variants");
    expect(queriedTables).toContain("travel_suppliers");
    expect(queriedTables).toContain("tourism_experiences");
    expect(queriedTables).toContain("travel_proposals");
  });

  it("marca etapa payment como completed quando pix_key é configurada em stores.pix_key", async () => {
    const { db } = createTrackingDbMock({
      store: {
        id: "store-1",
        name: "EXCELENCIA TOUR",
        email: "contato@excelenciatour.com.br",
        phone: "49999999999",
        address: "Av. Principal, 50",
        city: "São Miguel do Oeste",
        state: "SC",
        logo_url: "https://cdn.waesy.com.br/logo.png",
        pix_key: "12345678000199",
        settings: { segment: "tourism" },
      },
    });
    mockGetServerClient.mockReturnValue(db);

    const { _getOnboardingStatus } = await import("./onboarding.functions");
    const result = await _getOnboardingStatus();
    const paymentStep = result.steps.find((s) => s.id === "payment");
    expect(paymentStep?.status).toBe("completed");
  });

  it("Varejo (retail) consulta shipping_rates e product_variants e nunca consulta travel_suppliers ou booking_services", async () => {
    const { db, queriedTables } = createTrackingDbMock({
      store: {
        id: "store-2",
        name: "Boutique Moda Sul",
        email: "contato@modasul.com.br",
        phone: "49988887777",
        address: "Rua das Flores, 12",
        city: "Chapecó",
        state: "SC",
        pix_key: "modasul@pix.com.br",
        settings: { segment: "retail" },
      },
      counts: {
        shipping_rates: 2,
        categories: 4,
        products: 10,
        product_variants: 15,
        orders: 1,
      },
    });
    mockGetServerClient.mockReturnValue(db);

    const { _getOnboardingStatus } = await import("./onboarding.functions");
    const result = await _getOnboardingStatus();

    const ids = result.steps.map((s) => s.id);
    expect(ids).toContain("shipping");
    expect(ids).toContain("stock");
    expect(queriedTables).toContain("shipping_rates");
    expect(queriedTables).toContain("product_variants");
    expect(queriedTables).not.toContain("travel_suppliers");
    expect(queriedTables).not.toContain("booking_services");
  });

  it("os 8 macro-perfis retornam etapas coerentes e livres de mistura de nichos", async () => {
    const { _getOnboardingStatus } = await import("./onboarding.functions");

    const cases: Array<{
      niche: UnifiedNicheId;
      mustIncludeIds: string[];
      mustIncludeRoutes: string[];
      forbiddenSubstrings: string[];
      expectedQueriedTables: string[];
      forbiddenQueriedTables: string[];
    }> = [
      {
        niche: "tourism",
        mustIncludeIds: ["suppliers", "first_offering", "first_sale", "policies"],
        mustIncludeRoutes: [
          "/workspace/turismo/fornecedores",
          "/workspace/turismo/propostas",
          "/workspace/configuracoes?tab=checkout",
        ],
        forbiddenSubstrings: ["frete", "talheres", "trocas, devoluções", "estoque inicial"],
        expectedQueriedTables: ["travel_suppliers", "tourism_experiences", "travel_proposals"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "booking_services"],
      },
      {
        niche: "gastronomy",
        mustIncludeIds: ["delivery_zones", "hours", "first_offering", "first_sale"],
        mustIncludeRoutes: [
          "/workspace/configuracoes?tab=entrega",
          "/workspace/configuracoes?tab=horarios",
          "/workspace/pedidos",
        ],
        forbiddenSubstrings: ["wooba", "anac", "creci", "meia-entrada"],
        expectedQueriedTables: ["categories", "products", "orders"],
        forbiddenQueriedTables: ["travel_suppliers", "shipping_rates", "product_variants"],
      },
      {
        niche: "beauty_salon",
        mustIncludeIds: ["hours", "first_offering", "first_sale", "policies"],
        mustIncludeRoutes: [
          "/workspace/agenda/servicos",
          "/workspace/agenda",
          "/workspace/configuracoes?tab=horarios",
        ],
        forbiddenSubstrings: ["frete", "wooba", "estoque inicial", "imóvel"],
        expectedQueriedTables: ["booking_services", "booking_appointments"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "travel_suppliers"],
      },
      {
        niche: "events",
        mustIncludeIds: ["first_offering", "policies", "first_sale"],
        mustIncludeRoutes: ["/workspace/eventos", "/workspace/configuracoes?tab=checkout"],
        forbiddenSubstrings: ["frete", "wooba", "estoque inicial", "trocas, devoluções"],
        expectedQueriedTables: ["events", "orders"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "booking_services"],
      },
      {
        niche: "automotive",
        mustIncludeIds: ["hours", "first_offering", "policies", "first_sale"],
        mustIncludeRoutes: ["/workspace/orcamentos", "/workspace/configuracoes?tab=horarios"],
        forbiddenSubstrings: ["frete", "wooba", "meia-entrada", "cardápio"],
        expectedQueriedTables: ["service_orders", "quotes"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "travel_suppliers"],
      },
      {
        niche: "real_estate",
        mustIncludeIds: ["first_offering", "policies", "first_sale"],
        mustIncludeRoutes: ["/workspace/contratos", "/workspace/configuracoes?tab=politicas"],
        forbiddenSubstrings: ["frete", "cardápio", "estoque inicial", "meia-entrada"],
        expectedQueriedTables: ["classifieds", "contracts"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "travel_suppliers"],
      },
      {
        niche: "law_firm",
        mustIncludeIds: ["hours", "first_offering", "policies", "first_sale"],
        mustIncludeRoutes: ["/workspace/contratos", "/workspace/configuracoes?tab=checkout"],
        forbiddenSubstrings: ["frete", "cardápio", "estoque inicial", "trocas, devoluções"],
        expectedQueriedTables: ["contracts", "booking_services"],
        forbiddenQueriedTables: ["shipping_rates", "product_variants", "travel_suppliers"],
      },
      {
        niche: "retail",
        mustIncludeIds: ["shipping", "stock", "first_product", "first_order"],
        mustIncludeRoutes: [
          "/workspace/logistica/tabelas",
          "/workspace/estoque",
          "/workspace/pedidos",
        ],
        forbiddenSubstrings: ["wooba", "anac", "creci", "meia-entrada"],
        expectedQueriedTables: ["shipping_rates", "product_variants", "orders"],
        forbiddenQueriedTables: ["travel_suppliers", "booking_services", "events"],
      },
    ];

    for (const c of cases) {
      const { db, queriedTables } = createTrackingDbMock({
        store: {
          id: `store-${c.niche}`,
          name: `Empresa ${c.niche}`,
          settings: { segment: c.niche, niche: c.niche },
        },
      });
      mockGetServerClient.mockReturnValue(db);

      const res = await _getOnboardingStatus();
      const ids = res.steps.map((s) => s.id);
      const routes = res.steps.map((s) => s.targetRoute);
      const combinedText = res.steps
        .map((s) => `${s.label} ${s.description}`)
        .join(" ")
        .toLowerCase();

      for (const reqId of c.mustIncludeIds) {
        expect(ids, `${c.niche} deve conter etapa ${reqId}`).toContain(reqId);
      }
      for (const reqRoute of c.mustIncludeRoutes) {
        expect(routes, `${c.niche} deve conter rota ${reqRoute}`).toContain(reqRoute);
      }
      for (const bad of c.forbiddenSubstrings) {
        expect(combinedText, `${c.niche} não pode conter "${bad}"`).not.toContain(bad);
      }
      for (const tbl of c.expectedQueriedTables) {
        expect(queriedTables, `${c.niche} deve consultar ${tbl}`).toContain(tbl);
      }
      for (const badTbl of c.forbiddenQueriedTables) {
        expect(queriedTables, `${c.niche} não deve consultar ${badTbl}`).not.toContain(badTbl);
      }
    }
  });

  it("valida 100% dos targetRoute de todos os 21 nichos em UNIFIED_NICHE_SPECS contra src/routeTree.gen.ts e ConfigTabSearchSchema", () => {
    const routeTreeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routeTree.gen.ts"),
      "utf8",
    );
    const validFullPaths = new Set(
      [...routeTreeSrc.matchAll(/fullPath:\s*'([^']+)'/g)].map((m) =>
        m[1].length > 1 && m[1].endsWith("/") ? m[1].slice(0, -1) : m[1],
      ),
    );

    const allNiches = Object.keys(UNIFIED_NICHE_SPECS) as UnifiedNicheId[];
    expect(allNiches.length).toBe(21);

    for (const nicheId of allNiches) {
      const steps = getNicheOnboardingStepBlueprints(nicheId);
      expect(steps.length, `${nicheId} deve possuir etapas no blueprint`).toBeGreaterThanOrEqual(8);

      for (const step of steps) {
        const [rawPath, rawQuery] = step.targetRoute.split("?");
        const normalizedPath =
          rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;

        expect(
          validFullPaths.has(normalizedPath),
          `Rota inexistente em routeTree.gen.ts: ${step.targetRoute} (nicho=${nicheId}, step=${step.id})`,
        ).toBe(true);

        if (rawQuery && normalizedPath === "/workspace/configuracoes") {
          const params = Object.fromEntries(new URLSearchParams(rawQuery).entries());
          const parsed = ConfigTabSearchSchema.safeParse(params);
          expect(
            parsed.success && Boolean(parsed.data.tab),
            `Parâmetro ?tab inválido em ${step.targetRoute} (nicho=${nicheId}, step=${step.id})`,
          ).toBe(true);
        }
      }
    }
  });
});
