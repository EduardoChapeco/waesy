import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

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

const mockDb: any = {
  from: vi.fn(),
  rpc: vi.fn(),
  auth: {
    getUser: vi.fn(),
  },
};

vi.mock("@/lib/supabase", () => {
  class SupabaseUnconfiguredError extends Error {}
  return {
    getServerClient: () => mockDb,
    getAnonServerClient: () => mockDb,
    SupabaseUnconfiguredError,
  };
});

const mockGetServerIdentity = vi.fn();
const mockAssertUserKycVerified = vi.fn(async () => true);
const mockCheckoutIdentity: any = { customer_id: "cust-1", userId: "cust-1", id: "cust-1" };

vi.mock("@/lib/server-access", () => ({
  getSSRClient: async () => mockDb,
  getServerIdentity: (...args: any[]) => mockGetServerIdentity(...args),
  assertStoreAccess: vi.fn(),
  requireAdmin: vi.fn(),
  requireStoreManagerIdentity: vi.fn(),
  getGuestSession: vi.fn(async () => null),
  MANAGER_ROLES: ["owner", "admin", "manager"],
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => ({
    headers: new Headers({ "user-agent": "vitest" }),
  }),
}));

vi.mock("@/lib/http-cookies", () => ({
  readCookieFromRequest: () => null,
}));

vi.mock("@/lib/rate-limiter", () => ({
  enforceRateLimit: vi.fn(),
  extractClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/logger", () => ({
  logSystemError: vi.fn(),
}));

vi.mock("@/services/kyc.functions", () => ({
  assertUserKycVerified: (...args: any[]) => mockAssertUserKycVerified(...args),
}));

vi.mock("@/services/cart-helpers", () => ({
  getCurrentIdentity: vi.fn(async () => mockCheckoutIdentity),
  withDataPayload: (schema: any) => schema,
}));

vi.mock("@/services/security.functions", () => ({
  generateTransactionCertificate: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/services/wz-engine.functions", () => ({
  consumeCheckoutWzAtomic: vi.fn(async () => ({ deductedCents: 0 })),
}));

import {
  resolveBrandedAppTemplateForNiche,
  buildDefaultTabsForTemplate,
  buildDefaultSectionsForTemplate,
  provisionDefaultBrandedAppForStore,
  getPublicBrandedAppBySlugFn,
  getBrandedAppInfiniteCatalogFn,
  saveBrandedAppConfigAndSectionsFn,
  getClientStorePortalSummaryFn,
  generateCustomerAppMagicAccessFn,
  revokeCustomerAppMagicAccessFn,
  unlockClientStorePortalByCodeFn,
} from "./branded-app.functions";
import {
  getScopedAppChatMessagesFn,
  sendScopedAppChatMessageFn,
  listClientAppTicketsFn,
  createClientAppTicketFn,
  getClientAppTicketThreadFn,
  sendClientAppTicketReplyFn,
  submitClientAppTicketCsatFn,
  submitBrandedAppStoreReviewFn,
  applyToBrandedAppJobFn,
  updateBrandedAppClientProfileFn,
  saveBrandedAppClientDocumentFn,
  removeBrandedAppClientDocumentFn,
} from "./branded-app-portal-actions.functions";
import { initiatePaymentTransaction } from "./payment.functions";
import { processCheckout } from "./checkout.functions";
import { resolveBrandedAppNicheTaxonomy } from "@/lib/branded-app-niche-taxonomy";
import {
  buildBrandedAppBaseUrl,
  buildBrandedClientPortalUrl,
  isBlockedGlobalWaesyUrl,
  isBrandedAppSafeOmniBlock,
  isSafeHttpUrl,
  normalizeClientAccessCode,
  resolveBrandedAppOrigin,
  sanitizeBrandedAppHref,
} from "@/lib/branded-app-links";
import { OMNI_APP_BLUEPRINTS } from "./omni-apps-blueprint.functions";
import { getSiteBlockByIdStrict } from "@/components/builder/registry";

describe("Branded App, Catálogo Padronizado, Omni Blueprints & PWA Sync E2E", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolve corretamente os modelos padronizados por nicho sem confundir turismo, delivery e eventos", () => {
    expect(resolveBrandedAppTemplateForNiche("turismo")).toBe("tourism_cvc");
    expect(resolveBrandedAppTemplateForNiche("agencia_viagens")).toBe("tourism_cvc");
    expect(resolveBrandedAppTemplateForNiche("gastronomia")).toBe("delivery_ifood");
    expect(resolveBrandedAppTemplateForNiche("supermercado_delivery")).toBe("delivery_ifood");
    expect(resolveBrandedAppTemplateForNiche("eventos")).toBe("events_sympla");
    expect(resolveBrandedAppTemplateForNiche("salao_beleza")).toBe("services_agenda");
    expect(resolveBrandedAppTemplateForNiche("comercio_varejo")).toBe("ecommerce_retail");
    expect(resolveBrandedAppTemplateForNiche("outros")).toBe("standard_catalog");
  });

  it("gera abas e seções padronizadas com cotação API, botão corporativo, minha área e scroll infinito no turismo", () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const tabs = buildDefaultTabsForTemplate("tourism_cvc", {
      enableApiQuoter: true,
      enableCorporateTravel: true,
      enableClientPortal: true,
    });
    const tabKinds = tabs.map((t) => t.kind);
    expect(tabKinds).toContain("home");
    expect(tabKinds).toContain("catalog");
    expect(tabKinds).toContain("quoter");
    expect(tabKinds).toContain("corporate");
    expect(tabKinds).toContain("client_portal");
    expect(tabKinds).toContain("about");

    const tabsDisabled = buildDefaultTabsForTemplate("tourism_cvc", {
      enableApiQuoter: false,
      enableCorporateTravel: false,
    });
    expect(tabsDisabled.find((t) => t.kind === "quoter")?.enabled).toBe(false);
    expect(tabsDisabled.find((t) => t.kind === "corporate")).toBeUndefined();

    const sections = buildDefaultSectionsForTemplate(storeId, "tourism_cvc", {
      enableApiQuoter: true,
      enableCorporateTravel: true,
    });
    const types = sections.map((s) => s.section_type);
    expect(types).toContain("tourism_cvc_dock");
    expect(types).toContain("travel_api_quoter");
    expect(types).toContain("corporate_travel_cta");
    expect(types).toContain("infinite_feed");
  });

  it("provisionDefaultBrandedAppForStore persiste configuração padrão e seções quando a loja nasce", async () => {
    const insertedTables: string[] = [];
    const chain = (table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: null }),
        insert: async () => {
          insertedTables.push(table);
          return { error: null };
        },
        upsert: async () => {
          insertedTables.push(table);
          return { error: null };
        },
      };
      return q;
    };
    mockDb.from.mockImplementation((table: string) => chain(table));

    const result = await provisionDefaultBrandedAppForStore({
      storeId: "22222222-2222-4222-8222-222222222222",
      storeName: "Agência Horizonte",
      storeSlug: "agencia-horizonte",
      nicheOrCategory: "turismo",
      isAppEnabled: true,
    });

    expect(result.templateId).toBe("tourism_cvc");
    expect(insertedTables).toContain("store_pwa_configs");
    expect(insertedTables).toContain("store_page_sections");
  });

  it("getClientStorePortalSummaryFn retorna estado vazio honesto sem dados fictícios quando não autenticado", async () => {
    mockDb.from.mockImplementation(() => {
      const q: any = {
        select: () => q,
        eq: () => q,
        single: async () => ({ data: null }),
      };
      return q;
    });
    mockGetServerIdentity.mockResolvedValueOnce(null);
    // Força getSSRClient.auth.getUser retornar null
    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };

    const res = await getClientStorePortalSummaryFn({
      data: { storeId: "33333333-3333-4333-8333-333333333333" },
    });

    expect(res.authenticated).toBe(false);
    expect(res.orders).toEqual([]);
    expect(res.appointments).toEqual([]);
    expect(res.trips).toEqual([]);
    expect(res.tickets).toEqual([]);
    expect(res.contracts).toEqual([]);
    expect(res.receivables).toEqual([]);
  });

  it("todos os blocos de todos os blueprints do Omni Builder (incluindo tourism) existem no registry", () => {
    const apps = Object.values(OMNI_APP_BLUEPRINTS);
    expect(apps.some((a) => a.id === "tourism")).toBe(true);

    for (const app of apps) {
      for (const page of app.pages) {
        for (const block of page.initialBlocks) {
          const resolved = getSiteBlockByIdStrict(block.type);
          expect(resolved, `Bloco '${block.type}' do blueprint '${app.id}' não resolveu`).toBeDefined();
        }
      }
    }
  });

  it("SW v6 e cabeçalhos PWA proíbem cache stale em manifestos e rotas dinâmicas /app/*", () => {
    const swContent = fs.readFileSync(path.resolve(process.cwd(), "public/sw.js"), "utf8");
    const headersContent = fs.readFileSync(path.resolve(process.cwd(), "public/_headers"), "utf8");

    expect(swContent).toMatch(/CACHE_NAME = "waesy-v[6789]-app-realtime"/);
    expect(swContent).toContain("PURGE_APP_CACHE");
    expect(swContent).toContain("self.skipWaiting()");
    expect(swContent).toContain("self.clients.claim()");

    expect(headersContent).toContain("/api/pwa/manifest.json");
    expect(headersContent).toContain("/app/*");
    expect(headersContent).toContain("no-store");
  });

  it("elimina mocks hardcoded residuais (ord-101, bill-01, ct-001, apt-001) e login fake no Portal do Cliente", () => {
    const filesToCheck = [
      "src/routes/c.$storeSlug.tsx",
      "src/components/commerce/dynamic-sections/portal-appointments-widget.tsx",
      "src/components/commerce/dynamic-sections/portal-carnes-bills-widget.tsx",
      "src/components/commerce/dynamic-sections/portal-contracts-widget.tsx",
      "src/components/commerce/dynamic-sections/portal-orders-rentals-widget.tsx",
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toContain("ord-101");
      expect(content).not.toContain("bill-01");
      expect(content).not.toContain("ct-001");
      expect(content).not.toContain("apt-001");
      expect(content).not.toContain("WIDER EXPERIENCIAS DIGITAIS");
    }
  });

  it("gera seção featured_services (source: services) automaticamente no modelo Serviços & Agenda", () => {
    const storeId = "44444444-4444-4444-8444-444444444444";
    const sections = buildDefaultSectionsForTemplate(storeId, "services_agenda");
    const serviceSection = sections.find((s) => s.section_type === "featured_services");
    expect(serviceSection).toBeDefined();
    expect(serviceSection?.source_type).toBe("services");
  });

  it("herda Brand Kit na criação do App e sincroniza bidirecionalmente ao salvar com syncBrandKit=true", async () => {
    const storeId = "55555555-5555-4555-8555-555555555555";
    const updatedTables: Record<string, any> = {};
    let pwaLookupCount = 0;

    const createChain = (table: string) => {
      let lastUpdate: any = null;
      const q: any = {
        select: () => q,
        eq: () => q,
        not: () => q,
        in: () => q,
        or: () => q,
        is: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => {
          if (table === "brand_dna_profiles") {
            return {
              data: {
                id: "dna-1",
                archetype: "Sofisticado",
                color_palette: { primary: "#1e40af", background: "#f8fafc" },
                logos: { main_url: "https://cdn.waesy.test/logo.png", icon_url: "https://cdn.waesy.test/icon.png" },
                typography: { heading: "Outfit", body: "Inter" },
              },
            };
          }
          if (table === "brand_kits") {
            return {
              data: {
                id: "bk-1",
                colors: { primary: "#111111" },
                logos: {},
              },
            };
          }
          if (table === "store_pwa_configs") {
            pwaLookupCount += 1;
            return { data: pwaLookupCount === 1 ? null : { cache_version: 2 } };
          }
          return { data: null };
        },
        single: async () => {
          if (table === "stores") {
            return { data: { id: storeId, slug: "clinica-viva", settings: {} } };
          }
          return { data: { id: "pwa-1", store_id: storeId, cache_version: 3 } };
        },
        upsert: (payload: any) => {
          updatedTables[table] = payload;
          return q;
        },
        update: (payload: any) => {
          lastUpdate = payload;
          updatedTables[table] = payload;
          return q;
        },
        insert: (payload: any) => {
          if (!Array.isArray(payload)) {
            updatedTables[table] = payload;
          } else {
            updatedTables[`${table}:insert`] = payload;
          }
          return q;
        },
        delete: () => q,
        then: (resolve: any) => resolve({ data: lastUpdate, error: null }),
      };
      return q;
    };

    mockDb.from.mockImplementation((table: string) => createChain(table));
    mockGetServerIdentity.mockResolvedValue({ user_id: "user-1", store_id: storeId, role: "owner" });

    // 1. Provisionamento herda cores/logo do Brand DNA
    await provisionDefaultBrandedAppForStore({
      storeId,
      storeName: "Clínica Viva",
      storeSlug: "clinica-viva",
      nicheOrCategory: "saude",
      isAppEnabled: true,
    });
    expect(updatedTables.store_pwa_configs.theme_color).toBe("#1e40af");
    expect(updatedTables.store_pwa_configs.logo_square_url).toBe("https://cdn.waesy.test/icon.png");

    // 2. Salvamento com syncBrandKit espelha alterações de volta ao Brand Kit / Brand DNA e loja
    const saveRes = await saveBrandedAppConfigAndSectionsFn({
      data: {
        storeId,
        appName: "Clínica Viva App",
        shortName: "Viva",
        templateId: "services_agenda",
        isAppEnabled: true,
        isPublished: true,
        publishToMarketplace: false,
        themeColor: "#0f766e",
        backgroundColor: "#ffffff",
        logoSquareUrl: "https://cdn.waesy.test/new-logo.png",
        entryAnimation: "pulse",
        displayMode: "standalone",
        orientation: "portrait",
        navigationTabs: [],
        nicheFeatures: {},
        settings: {},
        syncBrandKit: true,
      },
    });

    expect(saveRes.cacheVersion).toBe(3);
    expect(updatedTables.stores.waesy_marketplace_enabled).toBe(false);
    expect(updatedTables.brand_kits.colors.primary).toBe("#0f766e");
    expect(updatedTables.brand_dna_profiles.color_palette.primary).toBe("#0f766e");
    expect(updatedTables.brand_dna_profiles.logos.icon_url).toBe("https://cdn.waesy.test/new-logo.png");
  });

  it("getPublicBrandedAppBySlugFn carrega Brand Kit, Base de Conhecimento, Serviços, Lotes de Eventos e Portfólio por store_id", async () => {
    const storeId = "66666666-6666-4666-8666-666666666666";
    const eqStoreCalls: Array<{ table: string; col: string; val: any }> = [];

    const createBundleChain = (table: string) => {
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          if (col === "store_id") eqStoreCalls.push({ table, col, val });
          return q;
        },
        in: () => q,
        or: () => q,
        is: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => {
          if (table === "stores") {
            return {
              data: {
                id: storeId,
                name: "Agência Sol",
                slug: "agencia-sol",
                ai_knowledge_base: "Atendimento VIP 24h com embarque garantido.",
                ai_sales_agent_enabled: true,
                payment_instructions: "PIX ou até 10x sem juros",
                pix_key: "pix@agenciasol.test",
                settings: { primary_niche_id: "turismo" },
              },
            };
          }
          if (table === "brand_dna_profiles") {
            return {
              data: {
                archetype: "Explorador",
                typography: { heading: "Outfit", body: "Plus Jakarta Sans" },
                color_palette: { primary: "#0369a1" },
              },
            };
          }
          return { data: null };
        },
        then: (resolve: any) => {
          const tableRows: Record<string, any[]> = {
            booking_services: [{ id: "svc-1", title: "Consultoria Personalizada", duration_minutes: 45, price_cents: 15000 }],
            booking_resources: [{ id: "res-1", name: "Consultora Ana" }],
            classifieds: [{ id: "cls-1", title: "Van Executiva 15 Lugares", price_cents: 0, deal_type: "aluguel" }],
            events: [{ id: "ev-1", title: "Feira de Roteiros", cover_image: "https://cdn.waesy.test/ev.jpg", price_min_cents: 5000 }],
            ticket_lots: [{ id: "lot-1", event_id: "ev-1", name: "1º Lote", price_cents: 5000, available_qty: 20 }],
            tourism_experiences: [{ id: "tur-1", title: "Bariloche Inverno", destination: "Bariloche", price_cents: 459000 }],
          };
          return resolve({ data: tableRows[table] || [], error: null });
        },
      };
      return q;
    };

    mockDb.from.mockImplementation((table: string) => createBundleChain(table));

    const bundle = await getPublicBrandedAppBySlugFn({ data: { slug: "agencia-sol" } });

    expect(bundle).not.toBeNull();
    expect(bundle?.brandKit?.archetype).toBe("Explorador");
    expect(bundle?.brandKit?.headingFont).toBe("Outfit");
    expect(bundle?.store.ai_knowledge_base).toBeNull();
    expect(bundle?.store.has_pix_key).toBe(true);
    expect(bundle?.services).toHaveLength(1);
    expect(bundle?.bookingResources).toHaveLength(1);
    expect(bundle?.classifieds).toHaveLength(1);
    expect(bundle?.events[0]?.ticket_lots).toHaveLength(1);
    expect(bundle?.tourismItems).toHaveLength(1);
    expect(eqStoreCalls.some((c) => c.table === "booking_services" && c.val === storeId)).toBe(true);
    expect(eqStoreCalls.some((c) => c.table === "classifieds" && c.val === storeId)).toBe(true);
  });

  it("garante escopo multi-tenant na cotação de turismo e agendamento real no App", () => {
    const travelModalContent = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/travel-quote-modal.tsx"),
      "utf8",
    );
    const serviceBookingContent = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-service-booking-sheet.tsx"),
      "utf8",
    );
    expect(travelModalContent).not.toContain("00000000-0000-0000-0000-000000000000");
    expect(travelModalContent).toContain("storeId");
    expect(serviceBookingContent).toContain("createAppointment");
    expect(serviceBookingContent).toContain("client-store-portal");
  });

  it("migration 20270525 inclui source_type='classifieds' no CHECK e cria o bucket 'store-assets'", () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20270525000000_branded_app_catalog_and_pwa_sync.sql"),
      "utf8",
    );
    expect(sql).toContain("'classifieds'");
    expect(sql).toContain("DROP CONSTRAINT IF EXISTS store_page_sections_source_type_check");
    expect(sql).toContain("INSERT INTO storage.buckets");
    expect(sql).toContain("'store-assets'");
  });

  it("queries BFF e manifesto PWA usam somente colunas SQL existentes e expõem opt-in de Marketplace", () => {
    const bff = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/branded-app.functions.ts"),
      "utf8",
    );
    const manifest = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/api.pwa.manifest[.]json.ts"),
      "utf8",
    );
    const catalogFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/catalog.functions.ts"),
      "utf8",
    );
    const mvpFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/company-mvp.functions.ts"),
      "utf8",
    );

    expect(bff).not.toContain("logo_url, avatar_url, banner_url");
    expect(bff).not.toContain("select(\"id, name, slug, image_url\")");
    expect(bff).not.toContain("client_id.eq");
    expect(bff).not.toContain("select(\"full_name, email\")");
    expect(manifest).not.toContain("logo_url, avatar_url");
    expect(catalogFn).toContain("waesy_marketplace_enabled");
    expect(catalogFn).not.toContain("logo_url, avatar_url, banner_url");
    expect(mvpFn).toContain("corporateAppUrl");
  });

  it("buildBrandedClientPortalUrl desacopla Waesy Pro de /conta?loja= e ignora custom_domain pending_dns", () => {
    expect(normalizeClientAccessCode("#daaf")).toBe("CLI-DAAF");
    expect(
      buildBrandedAppBaseUrl({
        slug: "excelencia-tour",
        customDomain: "app.excelenciatour.com.br",
        customDomainStatus: "pending_dns",
      }),
    ).toBe("https://waesy.com.br/app/excelencia-tour");

    const activeCustomUrl = buildBrandedClientPortalUrl({
      slug: "excelencia-tour",
      customDomain: "app.excelenciatour.com.br",
      customDomainStatus: "active",
      magicToken: "wca_1234567890abcdef1234567890abcdef",
      clientCode: "CLI-DAAF",
    });
    expect(activeCustomUrl).toBe(
      "https://app.excelenciatour.com.br/app/excelencia-tour?tab=minha_area&token=wca_1234567890abcdef1234567890abcdef",
    );
    expect(activeCustomUrl).not.toContain("/conta");
  });

  it("generateCustomerAppMagicAccessFn gera código único e Magic Link escopado no App Oficial (/app/:slug)", async () => {
    const storeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const customerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbdaaf";
    mockGetServerIdentity.mockResolvedValueOnce({
      id: "99999999-9999-4999-8999-999999999999",
      store_id: storeId,
      role: "owner",
    });

    const insertedPayloads: any[] = [];
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        ilike: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        is: () => q,
        gt: () => q,
        or: () => q,
        order: () => q,
        limit: () => q,
        update: () => q,
        insert: (payload: any) => {
          insertedPayloads.push({ table, payload });
          return q;
        },
        single: async () => {
          const last = insertedPayloads[insertedPayloads.length - 1]?.payload;
          return {
            data: {
              client_code: last?.client_code || "CLI-DAAF",
              magic_token: last?.magic_token || "wca_mock",
              expires_at: last?.expires_at || new Date(Date.now() + 86400000).toISOString(),
            },
            error: null,
          };
        },
        maybeSingle: async () => {
          if (table === "stores") {
            return {
              data: {
                id: storeId,
                slug: "excelencia-tour",
                custom_domain: null,
                settings: {},
              },
              error: null,
            };
          }
          if (table === "store_app_client_tokens" && state.client_code) {
            return {
              data: {
                id: "other-token-id",
                customer_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                crm_customer_id: null,
                lead_id: null,
                customer_phone_digits: "5549999990000",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      };
      return q;
    });

    const res = await generateCustomerAppMagicAccessFn({
      data: {
        storeId,
        customerId,
        customerName: "Gabriella",
        customerPhone: "+55 49 99157-1265",
        clientCode: "CLI-DAAF",
        regenerate: false,
      },
    });

    expect(res.success).toBe(true);
    expect(res.client_code.startsWith("CLI-DAAF-")).toBe(true);
    expect(res.magic_token?.startsWith("wca_")).toBe(true);
    expect(res.portal_url).toContain("/app/excelencia-tour?tab=minha_area&token=wca_");
    expect(res.portal_url).not.toContain("/conta");
  });

  it("unlockClientStorePortalByCodeFn exige segundo fator para código curto e bloqueia cross-tenant", async () => {
    const storeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const updatedCounts: number[] = [];

    mockDb.from.mockImplementation((table: string) => {
      let queryStoreFilter: string | null = null;
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          if (col === "store_id") queryStoreFilter = val;
          return q;
        },
        is: () => q,
        gt: () => q,
        update: (payload: any) => {
          updatedCounts.push(Number(payload.access_count || 0));
          return q;
        },
        limit: async () => {
          if (table !== "store_app_client_tokens" || queryStoreFilter !== storeId) {
            return { data: [], error: null };
          }
          return {
            data: [
              {
                id: "tok-1",
                store_id: storeId,
                customer_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbdaaf",
                crm_customer_id: null,
                customer_name: "Gabriella",
                customer_phone_digits: "5549991571265",
                customer_document: "12345678900",
                customer_email: "gabi@teste.com",
                client_code: "CLI-DAAF",
                magic_token: "wca_valid_secret_token_9876543210",
                access_count: 2,
              },
            ],
            error: null,
          };
        },
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    });

    // 1. Segundo fator errado -> deve falhar (bloqueia enumeração de CLI-XXXX)
    await expect(
      unlockClientStorePortalByCodeFn({
        data: {
          storeId,
          clientCodeOrToken: "CLI-DAAF",
          verificationFactor: "9999",
        },
      }),
    ).rejects.toThrow(/inválido|expirado/i);

    // 2. Cross-tenant -> storeId diferente não pode desbloquear o código
    await expect(
      unlockClientStorePortalByCodeFn({
        data: {
          storeId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          clientCodeOrToken: "CLI-DAAF",
          verificationFactor: "1265",
        },
      }),
    ).rejects.toThrow(/inválido|expirado/i);

    // 3. Código + 4 últimos dígitos corretos na loja dona -> libera e incrementa access_count
    const unlocked = await unlockClientStorePortalByCodeFn({
      data: {
        storeId,
        clientCodeOrToken: "#cli-daaf",
        verificationFactor: "1265",
      },
    });
    expect(unlocked.success).toBe(true);
    expect(unlocked.magicToken).toBe("wca_valid_secret_token_9876543210");
    expect(unlocked.clientCode).toBe("CLI-DAAF");
    expect(updatedCounts).toEqual([3]);
  });

  it("getClientStorePortalSummaryFn autentica via Magic Token escopado e falha fechado se token for de outra loja", async () => {
    const storeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const foreignStoreId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const customerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbdaaf";

    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };
    mockDb.from.mockImplementation((table: string) => {
      const filters: Record<string, any> = {};
      const inFilters: Record<string, any[]> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          filters[col] = val;
          return q;
        },
        in: (col: string, vals: any[]) => {
          inFilters[col] = vals;
          return q;
        },
        is: () => q,
        or: () => q,
        order: () => q,
        limit: async () => {
          if (table === "orders" && filters.store_id === storeId) {
            const allOrders = [
              {
                id: "ord-gabi-1",
                customer_id: null,
                order_number: "W-101",
                public_token: "pub-ord-1",
                status: "confirmed",
                total_cents: 45000,
                shipping_method: "digital",
                customer_snapshot: { phone: "+5549991571265" },
                created_at: "2026-11-16T10:00:00Z",
                order_items: [{ id: "oi-1", product_title: "Passeio Termas", item_type: "service" }],
              },
              {
                id: "ord-outro-cliente",
                customer_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
                order_number: "W-999",
                public_token: "pub-ord-999",
                status: "paid",
                total_cents: 99900,
                customer_snapshot: { phone: "+5511988887777" },
                created_at: "2026-11-16T09:00:00Z",
                order_items: [],
              },
            ];
            const filtered = Array.isArray(inFilters.customer_id)
              ? allOrders.filter((o) => o.customer_id && inFilters.customer_id.includes(o.customer_id))
              : allOrders;
            return { data: filtered, error: null };
          }
          if (table === "travel_proposals" && filters.store_id === storeId) {
            return {
              data: [
                {
                  id: "prop-gabi-1",
                  title: "Roteiro Serra Gaúcha VIP",
                  destination_city: "Gramado",
                  public_token: "prop-tok-123",
                  pricing: { total_price_cents: 280000 },
                  status: "sent",
                  created_at: "2026-11-16T11:00:00Z",
                },
              ],
              error: null,
            };
          }
          if (table === "booking_appointments" && filters.store_id === storeId) {
            return {
              data: [
                {
                  id: "apt-gabi-1",
                  scheduled_at: "2026-11-20T14:00:00Z",
                  status: "confirmed",
                  notes: "Atendimento VIP",
                  booking_services: { title: "Consultoria de Roteiro", price_cents: 15000 },
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        maybeSingle: async () => {
          if (
            table === "store_app_client_tokens" &&
            filters.store_id === storeId &&
            filters.magic_token === "wca_valid_secret_token_9876543210"
          ) {
            return {
              data: {
                id: "tok-1",
                store_id: storeId,
                customer_id: null,
                crm_customer_id: customerId,
                lead_id: null,
                thread_id: null,
                customer_name: "Gabriella",
                customer_phone: "+5549991571265",
                customer_phone_digits: "5549991571265",
                customer_document: null,
                customer_email: null,
                client_code: "CLI-DAAF",
                magic_token: "wca_valid_secret_token_9876543210",
                is_active: true,
                expires_at: new Date(Date.now() + 86400000).toISOString(),
                revoked_at: null,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      };
      return q;
    });

    const validRes = await getClientStorePortalSummaryFn({
      data: { storeId, accessToken: "wca_valid_secret_token_9876543210" },
    });
    expect(validRes.authenticated).toBe(true);
    expect(validRes.authMode).toBe("magic_link");
    expect(validRes.clientCode).toBe("CLI-DAAF");
    expect(validRes.orders.map((o) => o.id)).toEqual(["ord-gabi-1"]);
    expect(validRes.orders[0].items?.length).toBe(1);
    expect(validRes.proposals?.map((p) => p.public_token)).toEqual(["prop-tok-123"]);
    expect(validRes.appointments.map((a) => a.id)).toEqual(["apt-gabi-1"]);

    const crossTenantRes = await getClientStorePortalSummaryFn({
      data: { storeId: foreignStoreId, accessToken: "wca_valid_secret_token_9876543210" },
    });
    expect(crossTenantRes.authenticated).toBe(false);
    expect(crossTenantRes.tokenInvalid).toBe(true);
    expect(crossTenantRes.orders).toEqual([]);
  });

  it("revokeCustomerAppMagicAccessFn revoga tokens ativos por loja e clientes/cobranças usam App Oficial", async () => {
    const storeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mockGetServerIdentity.mockResolvedValueOnce({
      id: "99999999-9999-4999-8999-999999999999",
      store_id: storeId,
      role: "owner",
    });

    const updates: any[] = [];
    mockDb.from.mockImplementation((table: string) => {
      const q: any = {
        update: (payload: any) => {
          updates.push({ table, payload });
          return q;
        },
        eq: () => q,
        is: () => q,
        or: async () => ({ error: null }),
      };
      return q;
    });

    const revoked = await revokeCustomerAppMagicAccessFn({
      data: { storeId, customerPhone: "+5549991571265" },
    });
    expect(revoked.success).toBe(true);
    expect(updates[0].table).toBe("store_app_client_tokens");
    expect(updates[0].payload.is_active).toBe(false);
    expect(typeof updates[0].payload.revoked_at).toBe("string");

    const recSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/receivables.functions.ts"), "utf8");
    expect(recSrc).toContain("issueOrReuseCustomerAppTokenInternal");
    expect(recSrc).toContain("resolveScopedClientPortalToken");

    const bffSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/branded-app.functions.ts"), "utf8");
    expect(bffSrc).not.toContain("verification_code, signed_at, created_at");
    expect(bffSrc).toContain('String(insErr.code || "") === "23503"');

    const orderCardSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/chat/order-message-card.tsx"), "utf8");
    expect(orderCardSrc).toContain('/workspace/pedidos');

    const cStoreSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/c.$storeSlug.tsx"), "utf8");
    expect(cStoreSrc).toContain("initialAccessToken={urlPortalParams.token}");
  });

  it("elimina redirecionamentos /conta?loja= do Atendimento C360 e links /conta/* dentro de AppClientPortalTab", () => {
    const filesShouldNotContainGenericConta = [
      "src/services/chat.functions.ts",
      "src/components/chat/customer-360-sidebar.tsx",
      "src/components/branded-app/app-client-portal-tab.tsx",
      "src/components/branded-app/branded-app-shell.tsx",
      "src/components/chat/c360/C360ProfileAndDocsView.tsx",
    ];
    for (const rel of filesShouldNotContainGenericConta) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toContain("/conta?loja=");
      expect(content).not.toContain("https://waesy.com.br/conta");
    }
    const portalTab = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-client-portal-tab.tsx"),
      "utf8",
    );
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
      "utf8",
    );
    const c360DocsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/chat/c360/C360ProfileAndDocsView.tsx"),
      "utf8",
    );
    const sidebarSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/chat/customer-360-sidebar.tsx"),
      "utf8",
    );

    expect(portalTab).not.toContain('to="/conta"');
    expect(portalTab).not.toContain('to="/conta/');
    expect(portalTab).toContain("inspectedOrder");
    expect(portalTab).toContain("inspectedTrip");
    expect(portalTab).toContain("ticketQrState");

    expect(portalTab).toMatch(/export\s+function\s+AppClientPortalTab\b/);
    expect(shellSrc).toMatch(/export\s+function\s+BrandedAppShell\b/);
    expect(c360DocsSrc).toMatch(/export\s+function\s+C360ProfileAndDocsView\b/);
    expect(sidebarSrc).toMatch(/export\s+(?:function|const)\s+Customer360Sidebar\b/);
    expect(sidebarSrc).toContain("buildBrandedClientPortalUrl");
  });

  it("REQ-03: resolveBrandedAppNicheTaxonomy cobre os 5 nichos, aliases PT/legados e fallback seguro", () => {
    const tourism = resolveBrandedAppNicheTaxonomy("tourism_cvc");
    expect(tourism.templateId).toBe("tourism_cvc");
    expect(tourism.portalTabLabel).toBe("Minha Conta");
    expect(tourism.moduleLabels.trips.title).toBe("Minhas Viagens");
    expect(tourism.documentTypes.some((d) => d.value === "passport")).toBe(true);

    const tourismPt = resolveBrandedAppNicheTaxonomy("standard_catalog", "turismo");
    expect(tourismPt.templateId).toBe("tourism_cvc");
    expect(tourismPt.catalogTabLabel).toBe("Pacotes & Roteiros");

    const delivery = resolveBrandedAppNicheTaxonomy("delivery_ifood");
    expect(delivery.templateId).toBe("delivery_ifood");
    expect(delivery.catalogTabLabel).toBe("Cardápio");
    expect(delivery.moduleLabels.orders.title).toBe("Meus Pedidos");

    for (const alias of ["gastronomia", "alimentacao", "restaurante"]) {
      expect(resolveBrandedAppNicheTaxonomy("standard_catalog", alias).templateId).toBe("delivery_ifood");
    }

    const services = resolveBrandedAppNicheTaxonomy("services_agenda");
    expect(services.templateId).toBe("services_agenda");
    expect(services.catalogTabLabel).toBe("Serviços");
    expect(services.moduleLabels.appointments.title).toBe("Meus Agendamentos");

    for (const alias of ["saude", "beleza", "servicos"]) {
      expect(resolveBrandedAppNicheTaxonomy("standard_catalog", alias).templateId).toBe("services_agenda");
    }

    const events = resolveBrandedAppNicheTaxonomy("events_sympla");
    expect(events.templateId).toBe("events_sympla");
    expect(events.catalogTabLabel).toBe("Eventos");
    expect(events.moduleLabels.tickets.title).toBe("Meus Ingressos");
    expect(resolveBrandedAppNicheTaxonomy("standard_catalog", "eventos").templateId).toBe("events_sympla");

    const fallbackNull = resolveBrandedAppNicheTaxonomy("standard_catalog", null);
    expect(fallbackNull.templateId).toBe("standard_catalog");
    expect(fallbackNull.catalogTabLabel).toBe("Catálogo");
    expect(fallbackNull.portalTabLabel).toBe("Minha Conta");

    const fallbackUnknown = resolveBrandedAppNicheTaxonomy("ecommerce_retail", "nicho_desconhecido_xyz");
    expect(fallbackUnknown.templateId).toBe("ecommerce_retail");
    expect(fallbackUnknown.catalogTabLabel).toBe("Catálogo");

    const defaultTabs = buildDefaultTabsForTemplate("standard_catalog");
    expect(defaultTabs.find((t) => t.kind === "client_portal")?.label).toBe("Minha Conta");
  });

  it("REQ-01/04/06: getClientStorePortalSummaryFn falha fechado com accessToken inválido mesmo com cookie ativo e resolve schema real de profiles, workspace_members e corporateAccount", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const otherAgencyId = "22222222-2222-4222-8222-222222222222";
    const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const selectedColsByTable: Record<string, string[]> = {};
    const eqCallsByTable: Array<{ table: string; col: string; val: any }> = [];
    let agencyCapStatus: "approved" | "pending" = "approved";
    let corpAccountStatus: "active" | "pending" = "active";
    let corpAgencyId = storeId;
    let includeCorpMember = true;

    mockDb.auth = {
      getUser: async () => ({
        data: { user: { id: userId, email: "executivo@empresa.com.br" } },
      }),
    };

    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: (cols: string) => {
          selectedColsByTable[table] = selectedColsByTable[table] || [];
          selectedColsByTable[table].push(cols);
          return q;
        },
        eq: (col: string, val: any) => {
          state[col] = val;
          eqCallsByTable.push({ table, col, val });
          return q;
        },
        in: () => q,
        is: () => q,
        or: () => q,
        order: () => q,
        limit: async () => {
          if (table === "corporate_travel_members") {
            if (!includeCorpMember || state.profile_id !== userId) {
              return { data: [], error: null };
            }
            return {
              data: [
                {
                  role: "TRAVEL_ADMIN",
                  account: {
                    id: "corp-acc-1",
                    company_id: "33333333-3333-4333-8333-333333333333",
                    status: corpAccountStatus,
                    agency_id: corpAgencyId,
                    company: {
                      id: "33333333-3333-4333-8333-333333333333",
                      name: "Grupo Horizonte S.A.",
                      cnpj: "12.345.678/0001-90",
                    },
                  },
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        maybeSingle: async () => {
          if (table === "store_app_client_tokens") {
            if (state.magic_token === "wca_valid_magic_token_1234567890" && state.store_id === storeId) {
              return {
                data: {
                  id: "tok-magic-1",
                  store_id: storeId,
                  customer_id: userId,
                  crm_customer_id: null,
                  lead_id: null,
                  thread_id: null,
                  customer_name: "Executivo Magic",
                  customer_phone: "+5549999998888",
                  customer_phone_digits: "5549999998888",
                  customer_email: "executivo@empresa.com.br",
                  client_code: "CLI-EXEC",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          }
          if (table === "agency_corporate_travel_capability") {
            return { data: { status: agencyCapStatus }, error: null };
          }
          if (table === "workspace_members" && state.store_id === storeId && state.profile_id === userId) {
            return { data: { role: "manager" }, error: null };
          }
          if (table === "profiles" && state.id === userId) {
            return {
              data: {
                id: userId,
                full_name: "Ana Executiva",
                phone: "5549999998888",
                cpf: "12345678901",
                birth_date: "1990-05-10",
                city: "Chapecó",
                state: "SC",
                avatar_url: "https://cdn.waesy.test/ana.png",
              },
              error: null,
            };
          }
          if (table === "customers_crm") {
            return {
              data: {
                id: "crm-1",
                custom_fields: {
                  app_documents: [
                    {
                      id: "doc-1",
                      title: "Passaporte",
                      doc_type: "passport",
                      file_url: "https://cdn.waesy.test/passaporte.pdf",
                      status: "submitted",
                      created_at: "2026-11-20T10:00:00Z",
                    },
                  ],
                },
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      };
      return q;
    });

    // 1. Token inválido com cookie ativo NÃO deve cair para cookie -> falha fechado com tokenInvalid: true
    const invalidTokenRes = await getClientStorePortalSummaryFn({
      data: { storeId, accessToken: "wca_forged_or_foreign_token_9999" },
    });
    expect(invalidTokenRes.authenticated).toBe(false);
    expect(invalidTokenRes.tokenInvalid).toBe(true);
    expect(invalidTokenRes.corporateAccount ?? null).toBeNull();

    // 2. Sessão account válida: resolve profile (sem coluna email), workspace_members (sem status) e corporateAccount
    const okRes = await getClientStorePortalSummaryFn({
      data: { storeId },
    });
    expect(okRes.authenticated).toBe(true);
    expect(okRes.authMode).toBe("account");
    expect(okRes.staffRole).toBe("manager");
    expect(okRes.profile?.email).toBe("executivo@empresa.com.br");
    expect(okRes.profile?.full_name).toBe("Ana Executiva");
    expect(okRes.profile?.documents).toHaveLength(1);
    expect(okRes.corporateAgencyApproved).toBe(true);
    expect(okRes.corporateAccount).toEqual({
      id: "corp-acc-1",
      company_id: "33333333-3333-4333-8333-333333333333",
      company_name: "Grupo Horizonte S.A.",
      cnpj: "12.345.678/0001-90",
      status: "active",
      role: "TRAVEL_ADMIN",
    });

    // Garante ausência de colunas SQL inexistentes
    expect(selectedColsByTable.profiles.every((c) => !/\bemail\b/.test(c))).toBe(true);
    expect(eqCallsByTable.some((c) => c.table === "store_members")).toBe(false);
    expect(eqCallsByTable.some((c) => c.table === "corporate_travel_members" && c.col === "status")).toBe(false);
    expect(eqCallsByTable.some((c) => c.table === "corporate_travel_members" && c.col === "user_id")).toBe(false);
    expect(eqCallsByTable.some((c) => c.table === "signature_envelopes" && c.col === "contract_version.contract.store_id")).toBe(true);

    // 3. Negativos REQ-06: magic_link apenas, agência não aprovada, conta de outra agência, usuário sem vínculo
    const magicOnlyRes = await getClientStorePortalSummaryFn({
      data: { storeId, accessToken: "wca_valid_magic_token_1234567890" },
    });
    expect(magicOnlyRes.authenticated).toBe(true);
    expect(magicOnlyRes.authMode).toBe("magic_link");
    expect(magicOnlyRes.corporateAccount).toBeNull();

    corpAgencyId = otherAgencyId;
    const wrongAgencyRes = await getClientStorePortalSummaryFn({ data: { storeId } });
    expect(wrongAgencyRes.corporateAccount).toBeNull();

    corpAgencyId = storeId;
    corpAccountStatus = "pending";
    const pendingCorpRes = await getClientStorePortalSummaryFn({ data: { storeId } });
    expect(pendingCorpRes.corporateAccount).toBeNull();

    corpAccountStatus = "active";
    agencyCapStatus = "pending";
    const unapprovedAgencyRes = await getClientStorePortalSummaryFn({ data: { storeId } });
    expect(unapprovedAgencyRes.corporateAgencyApproved).toBe(false);
    expect(unapprovedAgencyRes.corporateAccount).toBeNull();

    agencyCapStatus = "approved";
    includeCorpMember = false;
    const unlinkedRes = await getClientStorePortalSummaryFn({ data: { storeId } });
    expect(unlinkedRes.corporateAccount).toBeNull();
  });

  it("REQ-02: getScopedAppChatMessagesFn e sendScopedAppChatMessageFn isolam threads e mensagens estritamente por storeId", async () => {
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const insertedThreads: any[] = [];
    const insertedMessages: any[] = [];
    const updatedTokens: any[] = [];
    let storedThreadId: string | null = null;

    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        ilike: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        is: () => q,
        order: () => q,
        limit: async () => {
          if (table === "chat_messages" && state.thread_id === "thread-store-a") {
            return {
              data: insertedMessages.filter((m) => m.thread_id === "thread-store-a"),
              error: null,
            };
          }
          return { data: [], error: null };
        },
        insert: (payload: any) => {
          if (table === "chat_threads") insertedThreads.push(payload);
          if (table === "chat_messages") insertedMessages.push({ id: `msg-${insertedMessages.length + 1}`, ...payload });
          return q;
        },
        update: (payload: any) => {
          if (table === "store_app_client_tokens") {
            updatedTokens.push({ payload, storeId: state.store_id });
            if (payload.thread_id) storedThreadId = payload.thread_id;
          }
          return q;
        },
        single: async () => {
          if (table === "chat_threads") {
            return { data: { id: "thread-store-a" }, error: null };
          }
          const lastMsg = insertedMessages[insertedMessages.length - 1];
          return { data: lastMsg, error: null };
        },
        maybeSingle: async () => {
          if (table === "store_app_client_tokens") {
            if (state.magic_token === "wca_chat_token_store_a_123456" && state.store_id === storeA) {
              return {
                data: {
                  id: "tok-chat-a",
                  store_id: storeA,
                  customer_id: null,
                  crm_customer_id: null,
                  lead_id: null,
                  thread_id: storedThreadId,
                  customer_name: "Cliente Chat A",
                  customer_phone: "+5549991112222",
                  customer_phone_digits: "5549991112222",
                  customer_email: null,
                  client_code: "CLI-CHTA",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          }
          if (table === "chat_threads" && state.id === "thread-store-a" && state.store_id === storeA) {
            return { data: { id: "thread-store-a", store_id: storeA }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: any) => resolve({ data: null, error: null }),
      };
      return q;
    });

    // Token da Loja A NÃO pode acessar nem enviar na Loja B
    const foreignGet = await getScopedAppChatMessagesFn({
      data: { storeId: storeB, accessToken: "wca_chat_token_store_a_123456" },
    });
    expect(foreignGet.authenticated).toBe(false);
    expect(foreignGet.messages).toEqual([]);

    await expect(
      sendScopedAppChatMessageFn({
        data: { storeId: storeB, accessToken: "wca_chat_token_store_a_123456", message: "Oi Loja B" },
      }),
    ).rejects.toThrow(/não autorizado|inválido/i);

    // Envio na Loja A cria thread escopada à Loja A, vincula ao token e retorna ao ler
    const sent = await sendScopedAppChatMessageFn({
      data: { storeId: storeA, accessToken: "wca_chat_token_store_a_123456", message: "Olá Loja A!" },
    });
    expect(sent.success).toBe(true);
    expect(sent.threadId).toBe("thread-store-a");
    expect(insertedThreads[0].store_id).toBe(storeA);
    expect(updatedTokens[0].payload.thread_id).toBe("thread-store-a");

    const loaded = await getScopedAppChatMessagesFn({
      data: { storeId: storeA, accessToken: "wca_chat_token_store_a_123456" },
    });
    expect(loaded.authenticated).toBe(true);
    expect(loaded.threadId).toBe("thread-store-a");
    expect(loaded.messages.map((m) => m.message)).toEqual(["Olá Loja A!"]);
  });

  it("REQ-01 IDOR: submitBrandedAppStoreReviewFn rejeita orderId/tripId de terceiros e aceita transação própria", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const otherUserId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const ownOrderId = "10101010-1010-4010-8010-101010101010";
    const foreignOrderId = "20202020-2020-4020-8020-202020202020";
    const ownTripId = "30303030-3030-4030-8030-303030303030";
    const foreignTripId = "40404040-4040-4040-8040-404040404040";
    const insertedReviews: any[] = [];

    mockDb.auth = { getUser: async () => ({ data: { user: { id: userId, email: "dono@teste.com" } } }) };
    mockDb.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        maybeSingle: async () =>
          table === "profiles" ? { data: { id: userId, full_name: "Dono Real", phone: "5549990001111" } } : { data: null },
        limit: async () => {
          if (table === "orders") {
            return {
              data: [
                { id: foreignOrderId, customer_id: otherUserId, status: "paid", customer_snapshot: { phone: "5511977776666" } },
                { id: ownOrderId, customer_id: userId, status: "paid", customer_snapshot: { phone: "5549990001111" } },
              ],
              error: null,
            };
          }
          if (table === "travel_proposals") {
            return {
              data: [
                { id: foreignTripId, status: "accepted", lead_id: "lead-other", customer_id: otherUserId, client_email: "outro@teste.com", client_whatsapp: "5511977776666" },
                { id: ownTripId, status: "accepted", lead_id: "lead-own", customer_id: userId, client_email: "dono@teste.com", client_whatsapp: "5549990001111" },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        insert: (payload: any) => {
          insertedReviews.push(payload);
          return q;
        },
        single: async () => ({
          data: { id: `rev-${insertedReviews.length}`, ...insertedReviews[insertedReviews.length - 1], created_at: "2026-11-25T00:00:00Z" },
          error: null,
        }),
      };
      return q;
    });

    // IDOR: tentar usar orderId ou tripId de outro usuário deve falhar mesmo tendo compra própria
    await expect(
      submitBrandedAppStoreReviewFn({
        data: { storeId, rating: 5, comment: "Tentativa IDOR pedido alheio", orderId: foreignOrderId },
      }),
    ).rejects.toThrow(/pedido, viagem ou serviço confirmado/i);

    await expect(
      submitBrandedAppStoreReviewFn({
        data: { storeId, rating: 5, comment: "Tentativa IDOR viagem alheia", tripId: foreignTripId },
      }),
    ).rejects.toThrow(/pedido, viagem ou serviço confirmado/i);

    // Pedido próprio funciona
    const ownOrderRes = await submitBrandedAppStoreReviewFn({
      data: { storeId, rating: 5, comment: "Excelente atendimento no pedido!", orderId: ownOrderId },
    });
    expect(ownOrderRes.success).toBe(true);
    expect(insertedReviews[0].order_id).toBe(ownOrderId);
    expect(insertedReviews[0].verified_purchase).toBe(true);

    // Viagem própria funciona
    const ownTripRes = await submitBrandedAppStoreReviewFn({
      data: { storeId, rating: 5, comment: "Viagem incrível com a agência!", tripId: ownTripId },
    });
    expect(ownTripRes.success).toBe(true);
    expect(insertedReviews[1].trip_id).toBe(ownTripId);
  });

  it("REQ-04: updateBrandedAppClientProfileFn bloqueia mutação global de profiles sob magic_link, permite em account e valida URLs de documentos", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const updatesByTable: Array<{ table: string; payload: any; filters: Record<string, any> }> = [];
    let currentDocs: any[] = [];

    mockDb.auth = { getUser: async () => ({ data: { user: { id: userId, email: "cliente@teste.com" } } }) };
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        ilike: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        is: () => q,
        update: (payload: any) => {
          updatesByTable.push({ table, payload, filters: { ...state } });
          if (table === "customers_crm" && Array.isArray(payload?.custom_fields?.app_documents)) {
            currentDocs = payload.custom_fields.app_documents;
          }
          return q;
        },
        maybeSingle: async () => {
          if (table === "store_app_client_tokens" && state.magic_token === "wca_magic_profile_token_12345") {
            return {
              data: {
                id: "tok-prof-1",
                store_id: storeId,
                customer_id: userId,
                crm_customer_id: "crm-magic-1",
                customer_name: "Cliente Magic",
                customer_phone: "5549991112222",
                customer_phone_digits: "5549991112222",
                client_code: "CLI-PROF",
              },
              error: null,
            };
          }
          if (table === "customers_crm") {
            return {
              data: { id: "crm-magic-1", custom_fields: { app_documents: currentDocs } },
              error: null,
            };
          }
          if (table === "profiles") {
            return { data: { id: userId, full_name: "Cliente Conta", phone: "5549991112222" }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: any) => resolve({ data: null, error: null }),
      };
      return q;
    });

    // 1. Magic link NÃO pode mutar tabela global public.profiles
    const magicUpdate = await updateBrandedAppClientProfileFn({
      data: {
        storeId,
        accessToken: "wca_magic_profile_token_12345",
        fullName: "Nome Escopado",
        phone: "49991112222",
      },
    });
    expect(magicUpdate.success).toBe(true);
    expect(magicUpdate.scopedOnly).toBe(true);
    expect(updatesByTable.some((u) => u.table === "profiles")).toBe(false);
    expect(updatesByTable.some((u) => u.table === "customers_crm")).toBe(true);
    expect(updatesByTable.some((u) => u.table === "store_app_client_tokens")).toBe(true);

    // 2. Conta autenticada atualiza profiles e customers_crm
    updatesByTable.length = 0;
    const accountUpdate = await updateBrandedAppClientProfileFn({
      data: { storeId, fullName: "Nome Oficial", phone: "49991113333", city: "Florianópolis", state: "SC" },
    });
    expect(accountUpdate.success).toBe(true);
    expect(accountUpdate.scopedOnly).toBe(false);
    expect(updatesByTable.some((u) => u.table === "profiles" && u.payload.full_name === "Nome Oficial")).toBe(true);

    // 3. Documentos: rejeita javascript:/data: e aceita https:, permitindo remoção escopada
    await expect(
      saveBrandedAppClientDocumentFn({
        data: { storeId, title: "XSS Doc", docType: "other", fileUrl: "javascript:alert(1)" },
      }),
    ).rejects.toThrow();

    await expect(
      saveBrandedAppClientDocumentFn({
        data: { storeId, title: "Data Doc", docType: "other", fileUrl: "data:text/html,<script>alert(1)</script>" },
      }),
    ).rejects.toThrow();

    const savedDoc = await saveBrandedAppClientDocumentFn({
      data: { storeId, title: "RG Frente", docType: "id_cnh", fileUrl: "https://cdn.waesy.test/rg.pdf" },
    });
    expect(savedDoc.success).toBe(true);
    expect(currentDocs).toHaveLength(1);

    const removedDoc = await removeBrandedAppClientDocumentFn({
      data: { storeId, documentId: savedDoc.document.id },
    });
    expect(removedDoc.success).toBe(true);
    expect(currentDocs).toHaveLength(0);
  });

  it("REQ-05: applyToBrandedAppJobFn valida storeId/status ativo, saveBrandedAppConfigAndSectionsFn persiste news_feed/news com tab_id e falha em erro de seção, e catálogo sanitiza .or()", async () => {
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const jobAId = "55555555-5555-4555-8555-555555555555";
    const foreignJobId = "66666666-6666-4666-8666-666666666666";
    const orCalls: string[] = [];
    let simulateSectionDbError = false;

    mockGetServerIdentity.mockResolvedValue({ id: "owner-1", store_id: storeA, role: "owner" });
    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      let lastSectionPayload: any = null;
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        in: () => q,
        not: () => q,
        is: () => q,
        or: (expr: string) => {
          orCalls.push(expr);
          return q;
        },
        order: () => q,
        range: () => q,
        delete: () => q,
        upsert: () => q,
        update: () => q,
        insert: (payload: any) => {
          if (table === "store_page_sections") lastSectionPayload = payload;
          return q;
        },
        maybeSingle: async () => {
          if (table === "jobs") {
            if (state.id === jobAId && state.store_id === storeA) {
              return { data: { id: jobAId, store_id: storeA, title: "Consultor de Viagens", status: "active" }, error: null };
            }
            return { data: null, error: null };
          }
          if (table === "store_pwa_configs") {
            return { data: { cache_version: 1 }, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => {
          if (table === "job_applications") {
            return { data: { id: "app-1", created_at: "2026-11-25T00:00:00Z" }, error: null };
          }
          if (table === "store_page_sections") {
            if (simulateSectionDbError) {
              return { data: null, error: { message: "check constraint violation" } };
            }
            return { data: { id: "sec-news-1", ...lastSectionPayload }, error: null };
          }
          if (table === "stores") {
            return { data: { id: storeA, slug: "agencia-a", settings: {} }, error: null };
          }
          return { data: { id: "pwa-a", store_id: storeA, cache_version: 2 }, error: null };
        },
        then: (resolve: any) => resolve({ data: [], count: 0, error: null }),
      };
      return q;
    });

    // Cross-tenant job rejection
    await expect(
      applyToBrandedAppJobFn({
        data: {
          storeId: storeB,
          jobId: foreignJobId,
          candidateName: "João Silva",
          candidateEmail: "joao@teste.com",
          candidatePhone: "49991112222",
        },
      }),
    ).rejects.toThrow(/Vaga não encontrada/i);

    const jobApplyOk = await applyToBrandedAppJobFn({
      data: {
        storeId: storeA,
        jobId: jobAId,
        candidateName: "João Silva",
        candidateEmail: "joao@teste.com",
        candidatePhone: "49991112222",
      },
    });
    expect(jobApplyOk.success).toBe(true);
    expect(jobApplyOk.applicationId).toBe("app-1");

    // Persistência news_feed / news + tab_id
    const savedNews = await saveBrandedAppConfigAndSectionsFn({
      data: {
        storeId: storeA,
        appName: "Agência A",
        shortName: "Agência A",
        templateId: "tourism_cvc",
        sections: [
          {
            section_type: "news_feed",
            title: "Novidades & Blog",
            is_active: true,
            layout_mode: "grid",
            source_type: "news",
            tab_id: "noticias",
            items_limit: 8,
            config: {},
          },
        ],
      },
    });
    expect(savedNews.sections).toHaveLength(1);
    expect(savedNews.sections[0].section_type).toBe("news_feed");
    expect(savedNews.sections[0].source_type).toBe("news");
    expect(savedNews.sections[0].tab_id).toBe("noticias");

    // Erro de DB em seção não pode ser engolido silenciosamente
    simulateSectionDbError = true;
    await expect(
      saveBrandedAppConfigAndSectionsFn({
        data: {
          storeId: storeA,
          appName: "Agência A",
          shortName: "Agência A",
          templateId: "tourism_cvc",
          sections: [
            {
              section_type: "news_feed",
              title: "Novidades",
              is_active: true,
              layout_mode: "grid",
              source_type: "news",
              tab_id: "noticias",
              items_limit: 8,
              config: {},
            },
          ],
        },
      }),
    ).rejects.toThrow(/check constraint violation/i);

    // Sanitização PostgREST .or() em getBrandedAppInfiniteCatalogFn
    orCalls.length = 0;
    await getBrandedAppInfiniteCatalogFn({
      data: {
        storeId: storeA,
        itemKind: "products",
        search: "pacote,id.eq.123(*)",
      },
    });
    expect(orCalls[0]).toBe("title.ilike.%pacote id.eq.123%,description.ilike.%pacote id.eq.123%");
  });

  it("REQ-04 Tickets: listClientAppTicketsFn e getClientAppTicketThreadFn usam igualdade exata de metadados sem colisão de substring", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const ownTicketId = "77777777-7777-4777-8777-777777777777";
    const collisionTicketId = "88888888-8888-4888-8888-888888888888";
    const createdTickets: any[] = [];

    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        ilike: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        is: () => q,
        order: () => q,
        limit: async () => {
          if (table === "store_support_tickets") {
            return {
              data: [
                {
                  id: ownTicketId,
                  customer_id: null,
                  customer_phone: "5549991234567",
                  ticket_type: "other",
                  title: "Meu Chamado CLI-12",
                  description: "Ajuda com voucher",
                  status: "open",
                  priority: "normal",
                  order_id: null,
                  resolution_notes: JSON.stringify({
                    ticket_code: "SAC-01",
                    client_code: "CLI-12",
                    customer_phone: "5549991234567",
                  }),
                  created_at: "2026-11-25T00:00:00Z",
                },
                {
                  id: collisionTicketId,
                  customer_id: null,
                  customer_phone: "554999123456799",
                  ticket_type: "other",
                  title: "Chamado de Outro Cliente CLI-1234",
                  description: "Não deve vazar para CLI-12",
                  status: "open",
                  priority: "normal",
                  order_id: null,
                  resolution_notes: JSON.stringify({
                    ticket_code: "SAC-02",
                    client_code: "CLI-1234",
                    customer_phone: "554999123456799",
                  }),
                  created_at: "2026-11-25T00:01:00Z",
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        insert: (payload: any) => {
          createdTickets.push(payload);
          return q;
        },
        single: async () => {
          if (table === "store_support_tickets" && state.id === collisionTicketId) {
            return {
              data: {
                id: collisionTicketId,
                store_id: storeId,
                customer_id: null,
                customer_phone: "554999123456799",
                thread_id: null,
                ticket_type: "other",
                title: "Chamado CLI-1234",
                description: "Privado",
                status: "open",
                priority: "normal",
                resolution_notes: JSON.stringify({
                  client_code: "CLI-1234",
                  customer_phone: "554999123456799",
                }),
                created_at: "2026-11-25T00:01:00Z",
              },
              error: null,
            };
          }
          const last = createdTickets[createdTickets.length - 1];
          return {
            data: { id: "ticket-created-1", ...last, created_at: "2026-11-25T00:02:00Z" },
            error: null,
          };
        },
        maybeSingle: async () => {
          if (table === "store_app_client_tokens" && state.magic_token === "wca_ticket_cli_12_token") {
            return {
              data: {
                id: "tok-cli-12",
                store_id: storeId,
                customer_id: null,
                crm_customer_id: null,
                lead_id: null,
                thread_id: null,
                customer_name: "Cliente 12",
                customer_phone: "5549991234567",
                customer_phone_digits: "5549991234567",
                customer_email: null,
                client_code: "CLI-12",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        then: (resolve: any) => resolve({ count: 2, data: null, error: null }),
      };
      return q;
    });

    const tickets = await listClientAppTicketsFn({
      data: { storeId, accessToken: "wca_ticket_cli_12_token" },
    });
    expect(tickets.map((t) => t.id)).toEqual([ownTicketId]);

    await expect(
      getClientAppTicketThreadFn({
        data: { storeId, ticketId: collisionTicketId, accessToken: "wca_ticket_cli_12_token" },
      }),
    ).rejects.toThrow(/Acesso negado/i);

    const created = await createClientAppTicketFn({
      data: {
        storeId,
        accessToken: "wca_ticket_cli_12_token",
        ticketType: "other",
        title: "Novo chamado exato",
        description: "Preciso de ajuda com embarque.",
      },
    });
    expect(created.success).toBe(true);
    expect(createdTickets[0].customer_name).toBe("Cliente 12");
    expect(createdTickets[0].customer_phone).toBe("5549991234567");
  });

  it("R2-01: resolveBrandedAppTemplateForNiche normaliza acentos PT-BR (Alimentação, Saúde & Beleza) e preserva ecommerce_retail", () => {
    expect(resolveBrandedAppTemplateForNiche("Alimentação")).toBe("delivery_ifood");
    expect(resolveBrandedAppTemplateForNiche("Saúde & Beleza")).toBe("services_agenda");
    expect(resolveBrandedAppTemplateForNiche("comercio_varejo")).toBe("ecommerce_retail");
    expect(resolveBrandedAppTemplateForNiche("Pizzaria & Lanches")).toBe("delivery_ifood");
  });

  it("R2-02: branded-app-links sanitiza URLs, bloqueia escapes/XSS/SSRF, protege domínios pendentes e slugs maliciosos", () => {
    // sanitizeBrandedAppHref negativos
    expect(sanitizeBrandedAppHref("/mercado", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/checkout", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/produto/item-1", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/conta/pedidos", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/workspace", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/_store/ofertas", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/./checkout", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/app/minha-loja/../checkout", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("/app/outra-loja", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("//evil.com/phish", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("javascript:alert(1)", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("data:text/html,<script>alert(1)</script>", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("vbscript:msgbox(1)", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("blob:https://waesy.com.br/123", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("http://example.com", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("https://waesy.com.br/mercado", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("https://waesy.com.br/app/outra-loja", { storeSlug: "minha-loja" })).toBeNull();
    expect(sanitizeBrandedAppHref("https://user:pass@example.com", { storeSlug: "minha-loja" })).toBeNull();

    // sanitizeBrandedAppHref positivos
    expect(sanitizeBrandedAppHref("#produtos", { storeSlug: "minha-loja" })).toBe("#produtos");
    expect(sanitizeBrandedAppHref("tel:+554999999999", { storeSlug: "minha-loja" })).toBe("tel:+554999999999");
    expect(sanitizeBrandedAppHref("mailto:oi@loja.com", { storeSlug: "minha-loja" })).toBe("mailto:oi@loja.com");
    expect(sanitizeBrandedAppHref("https://wa.me/554999999999", { storeSlug: "minha-loja" })).toBe("https://wa.me/554999999999");
    expect(sanitizeBrandedAppHref("/app/minha-loja?tab=catalogo", { storeSlug: "minha-loja" })).toBe("/app/minha-loja?tab=catalogo");
    expect(sanitizeBrandedAppHref("https://waesy.com.br/app/minha-loja", { storeSlug: "minha-loja" })).toBe("https://waesy.com.br/app/minha-loja");
    expect(isBlockedGlobalWaesyUrl("/mercado", "minha-loja")).toBe(true);
    expect(isBlockedGlobalWaesyUrl("https://instagram.com/minhaloja", "minha-loja")).toBe(false);
    expect(isSafeHttpUrl("https://cdn.waesy.test/doc.pdf")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);

    // Block allowlist
    expect(isBrandedAppSafeOmniBlock("vitrine_ifood_header")).toBe(false);
    expect(isBrandedAppSafeOmniBlock("vitrine_lateral_drawer")).toBe(false);
    expect(isBrandedAppSafeOmniBlock("vitrine_ecosystem_rail", { moduleType: "stores" })).toBe(false);
    expect(isBrandedAppSafeOmniBlock("vitrine_ecosystem_rail", { moduleType: "events" })).toBe(true);
    expect(isBrandedAppSafeOmniBlock("vitrine_product_shelf")).toBe(true);

    // resolveBrandedAppOrigin & buildBrandedAppBaseUrl hardening
    expect(
      resolveBrandedAppOrigin({
        customDomain: "app.minhaloja.com.br",
        customDomainStatus: "pending",
      }),
    ).toBe("https://waesy.com.br");
    expect(
      resolveBrandedAppOrigin({
        customDomain: "app.minhaloja.com.br",
        customDomainStatus: "unverified",
      }),
    ).toBe("https://waesy.com.br");
    expect(
      resolveBrandedAppOrigin({
        customDomain: "evil.com@waesy.com.br",
        customDomainStatus: "active",
      }),
    ).toBe("https://waesy.com.br");
    expect(
      resolveBrandedAppOrigin({
        customDomain: "app.minhaloja.com.br?x=1",
        customDomainStatus: "active",
      }),
    ).toBe("https://waesy.com.br");
    expect(
      resolveBrandedAppOrigin({
        customDomain: "app.minhaloja.com.br",
        customDomainStatus: "verified",
      }),
    ).toBe("https://app.minhaloja.com.br");
    expect(
      resolveBrandedAppOrigin({
        customDomain: null,
        fallbackOrigin: "javascript:alert(1)",
      }),
    ).toBe("https://waesy.com.br");

    expect(buildBrandedAppBaseUrl({ slug: ".." })).toBe("");
    expect(buildBrandedAppBaseUrl({ slug: "." })).toBe("");
    expect(buildBrandedAppBaseUrl({ slug: "a/b" })).toBe("");
    expect(buildBrandedAppBaseUrl({ slug: "../admin" })).toBe("");
  });

  it("R2-03: getClientStorePortalSummaryFn bloqueia staffRole sob magic_link, impede vazamento cross-DDD, sanitiza .or() e retorna support_tickets_count", async () => {
    const storeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const orFilters: Array<{ table: string; expr: string }> = [];

    mockDb.auth = { getUser: async () => ({ data: { user: null } }) };
    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const inFilters: Record<string, any[]> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        in: (col: string, vals: any[]) => {
          inFilters[col] = vals;
          return q;
        },
        is: () => q,
        or: (expr: string) => {
          orFilters.push({ table, expr });
          return q;
        },
        order: () => q,
        limit: async () => {
          if (table === "orders") {
            const allOrders = [
              {
                id: "ord-same-ddd",
                customer_id: null,
                order_number: "W-49",
                public_token: "pub-49",
                status: "paid",
                total_cents: 10000,
                shipping_method: "pickup",
                customer_snapshot: { phone: "49991571265" },
                created_at: "2026-11-20T10:00:00Z",
                order_items: [],
              },
              {
                id: "ord-other-ddd-bleed",
                customer_id: null,
                order_number: "W-11",
                public_token: "pub-11",
                status: "paid",
                total_cents: 99900,
                shipping_method: "pickup",
                customer_snapshot: { phone: "11991571265" },
                created_at: "2026-11-20T10:00:00Z",
                order_items: [],
              },
            ];
            const filtered = Array.isArray(inFilters.customer_id)
              ? allOrders.filter((o) => o.customer_id && inFilters.customer_id.includes(o.customer_id))
              : allOrders;
            return { data: filtered, error: null };
          }
          if (table === "store_support_tickets") {
            return {
              data: [
                {
                  id: "t-own-1",
                  customer_id: userId,
                  customer_phone: "5549991571265",
                  resolution_notes: JSON.stringify({ client_code: "CLI-DDD49" }),
                },
                {
                  id: "t-other-1",
                  customer_id: "99999999-9999-4999-8999-999999999999",
                  customer_phone: "5511991571265",
                  resolution_notes: JSON.stringify({ client_code: "CLI-OTHER" }),
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        maybeSingle: async () => {
          if (table === "store_app_client_tokens") {
            return {
              data: {
                id: "tok-magic-ddd",
                store_id: storeId,
                customer_id: userId,
                crm_customer_id: null,
                lead_id: null,
                thread_id: null,
                customer_name: "Cliente SC",
                customer_phone: "+5549991571265",
                customer_phone_digits: "5549991571265",
                customer_email: "evil@test.com,id.neq.0",
                client_code: "CLI-DDD49",
              },
              error: null,
            };
          }
          if (table === "workspace_members") {
            return { data: { role: "owner" }, error: null };
          }
          return { data: null, error: null };
        },
      };
      return q;
    });

    const summary = await getClientStorePortalSummaryFn({
      data: { storeId, accessToken: "wca_magic_token_ddd_123456" },
    });

    expect(summary.authenticated).toBe(true);
    expect(summary.authMode).toBe("magic_link");
    expect(summary.staffRole).toBeNull();
    expect(summary.orders.map((o) => o.id)).toEqual(["ord-same-ddd"]);
    expect(summary.support_tickets_count).toBe(1);
    expect(summary.userEmail).toBeNull();
    expect(orFilters.some((f) => f.expr.includes("id.neq.0"))).toBe(false);
  });

  it("R2-04: IDOR e URL/DB error hardening em createClientAppTicketFn, submitBrandedAppStoreReviewFn, sendClientAppTicketReplyFn, submitClientAppTicketCsatFn, applyToBrandedAppJobFn e saveBrandedAppConfigAndSectionsFn", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const foreignOrderId = "20202020-2020-4020-8020-202020202020";
    const ownOrderId = "10101010-1010-4010-8010-101010101010";
    const foreignProductId = "30303030-3030-4030-8030-303030303030";
    const ticketId = "40404040-4040-4040-8040-404040404040";
    const jobId = "50505050-5050-4050-8050-505050505050";

    mockGetServerIdentity.mockResolvedValue({ id: userId, store_id: storeId, role: "owner" });
    mockDb.auth = { getUser: async () => ({ data: { user: { id: userId, email: "cliente@loja.com" } } }) };

    let simulateChatInsertErr = false;
    let simulateTicketUpdateErr = false;

    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        in: () => q,
        not: () => q,
        is: () => q,
        order: () => q,
        limit: async () => {
          if (table === "orders") {
            return {
              data: [{ id: ownOrderId, customer_id: userId, status: "paid", customer_snapshot: { phone: "5549991112222" } }],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        insert: (payload: any) => {
          if (table === "chat_messages" && simulateChatInsertErr) {
            return Promise.resolve({ error: { message: "chat_messages insert failed" } });
          }
          if (table === "store_page_sections") {
            state.__lastInsert = payload;
          }
          return q;
        },
        upsert: () => q,
        update: () => q,
        delete: () => q,
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { id: userId, full_name: "Cliente", phone: "5549991112222" }, error: null };
          }
          if (table === "orders") {
            if (state.id === foreignOrderId) return { data: null, error: null };
            return { data: { id: ownOrderId, store_id: storeId, customer_id: userId, customer_snapshot: {} }, error: null };
          }
          if (table === "products") {
            return { data: null, error: null };
          }
          if (table === "store_pwa_configs") {
            return { data: { cache_version: 1 }, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => {
          if (table === "stores") {
            return { data: { id: storeId, slug: "minha-loja", settings: {} }, error: null };
          }
          if (table === "store_support_tickets") {
            return {
              data: {
                id: ticketId,
                store_id: storeId,
                customer_id: userId,
                customer_phone: "5549991112222",
                thread_id: simulateChatInsertErr ? "thread-1" : null,
                resolution_notes: JSON.stringify({ messages: [] }),
              },
              error: null,
            };
          }
          return { data: { id: "row-1", cache_version: 2 }, error: null };
        },
        then: (resolve: any) => {
          if (table === "store_support_tickets" && simulateTicketUpdateErr) {
            return resolve({ data: null, error: { message: "ticket update failed" } });
          }
          return resolve({ data: null, error: null });
        },
      };
      return q;
    });

    // 1. Foreign orderId in createClientAppTicketFn rejected
    await expect(
      createClientAppTicketFn({
        data: {
          storeId,
          ticketType: "other",
          title: "Pedido de outra loja",
          description: "Tentativa IDOR em pedido",
          orderId: foreignOrderId,
        },
      }),
    ).rejects.toThrow(/Pedido não encontrado/i);

    // 2. Foreign productId in submitBrandedAppStoreReviewFn rejected
    await expect(
      submitBrandedAppStoreReviewFn({
        data: {
          storeId,
          rating: 5,
          comment: "Tentando avaliar produto de outra loja",
          orderId: ownOrderId,
          productId: foreignProductId,
        },
      }),
    ).rejects.toThrow(/Produto não encontrado/i);

    // 3. javascript: / data: URLs rejected in job apply, ticket reply, and saveBrandedAppConfigAndSectionsFn
    await expect(
      applyToBrandedAppJobFn({
        data: {
          storeId,
          jobId,
          candidateName: "Ana",
          candidateEmail: "ana@teste.com",
          candidatePhone: "49991112222",
          resumeUrl: "javascript:alert(1)",
        },
      }),
    ).rejects.toThrow();

    await expect(
      sendClientAppTicketReplyFn({
        data: {
          storeId,
          ticketId,
          message: "Segue anexo",
          attachments: [{ id: "att-1", name: "x", url: "data:text/html,xss" }],
        },
      }),
    ).rejects.toThrow();

    await expect(
      saveBrandedAppConfigAndSectionsFn({
        data: {
          storeId,
          appName: "Minha Loja",
          shortName: "Loja",
          templateId: "standard_catalog",
          sections: [
            {
              section_type: "highlight_cards",
              title: "Destaques",
              is_active: true,
              layout_mode: "grid",
              source_type: "custom",
              tab_id: "home",
              items_limit: 4,
              config: {
                cards: [{ id: "c1", title: "XSS", linkUrl: "javascript:alert(1)" }],
              },
            },
          ],
        },
      }),
    ).rejects.toThrow(/URL inválida/i);

    await expect(
      saveBrandedAppConfigAndSectionsFn({
        data: {
          storeId,
          appName: "Minha Loja",
          shortName: "Loja",
          templateId: "standard_catalog",
          navigationTabs: [
            { id: "t1", label: "Site", icon: "Link", kind: "external_url", enabled: true, order: 1, target_url: "/mercado" },
          ],
        },
      }),
    ).rejects.toThrow(/URL inválida/i);

    // Valid https/anchor/app URLs succeed
    const validSave = await saveBrandedAppConfigAndSectionsFn({
      data: {
        storeId,
        appName: "Minha Loja",
        shortName: "Loja",
        templateId: "standard_catalog",
        logoSquareUrl: "https://cdn.waesy.test/logo.png",
        navigationTabs: [
          { id: "t1", label: "Site", icon: "Link", kind: "external_url", enabled: true, order: 1, target_url: "https://minhaloja.com.br" },
        ],
        sections: [
          {
            section_type: "highlight_cards",
            title: "Destaques",
            is_active: true,
            layout_mode: "grid",
            source_type: "custom",
            tab_id: "home",
            items_limit: 4,
            config: {
              ctaUrl: "#produtos",
              cards: [{ id: "c1", title: "Oferta", linkUrl: "/app/minha-loja?tab=catalogo", imageUrl: "https://cdn.waesy.test/card.jpg" }],
            },
          },
        ],
      },
    });
    expect(validSave.status).toBe("ok");

    // 4. DB { error } surfaced in sendClientAppTicketReplyFn & submitClientAppTicketCsatFn
    simulateChatInsertErr = true;
    await expect(
      sendClientAppTicketReplyFn({
        data: { storeId, ticketId, message: "Oi suporte" },
      }),
    ).rejects.toThrow(/chat_messages insert failed/i);

    simulateChatInsertErr = false;
    simulateTicketUpdateErr = true;
    await expect(
      sendClientAppTicketReplyFn({
        data: { storeId, ticketId, message: "Oi suporte" },
      }),
    ).rejects.toThrow(/ticket update failed/i);

    await expect(
      submitClientAppTicketCsatFn({
        data: { storeId, ticketId, rating: 5, comment: "Bom" },
      }),
    ).rejects.toThrow(/ticket update failed/i);
  });

  it("R2-05: initiatePaymentTransaction (channel=branded_app) omite /conta/verificacao e processCheckout(selectedItemIds) preserva não-selecionados + faz rollback em falha", async () => {
    const cartId = "11111111-1111-4111-8111-111111111111";
    const preservedCartId = "22222222-2222-4222-8222-222222222222";
    const itemA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
    const itemB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";

    // 1. KYC unverified under channel="branded_app" must NOT leak /conta/verificacao
    mockDb.auth = { getUser: async () => ({ data: { user: { id: "user-unverified" } } }) };
    mockAssertUserKycVerified.mockResolvedValueOnce(false);

    await expect(
      initiatePaymentTransaction({
        data: {
          orderId: "33333333-3333-4333-8333-333333333333",
          method: "pix",
          amountCents: 5000,
          channel: "branded_app",
        },
      }),
    ).rejects.toThrow(/verificação de identidade \(KYC\)/i);

    mockAssertUserKycVerified.mockResolvedValueOnce(false);
    try {
      await initiatePaymentTransaction({
        data: {
          orderId: "33333333-3333-4333-8333-333333333333",
          method: "pix",
          amountCents: 5000,
          channel: "branded_app",
        },
      });
      throw new Error("should have thrown");
    } catch (err: any) {
      expect(String(err?.message || "")).not.toContain("/conta");
    }

    // 2. processCheckout with selectedItemIds moves unselected itemB into preservedCartId, and rolls back if RPC fails
    const cartUpdates: Array<{ payload: any; inIds?: string[] }> = [];
    const deletedCartIds: string[] = [];
    let rpcShouldFail = false;

    mockDb.rpc.mockImplementation(async (fnName: string) => {
      if (fnName === "process_checkout_transaction_v2") {
        if (rpcShouldFail) {
          return { data: null, error: { message: "simulated rpc failure" } };
        }
        return {
          data: {
            status: "success",
            orderId: "44444444-4444-4444-8444-444444444444",
            orderToken: "tok-partial-1",
            orderNumber: "W-501",
            is_idempotent_replay: false,
          },
          error: null,
        };
      }
      return { data: { ok: true }, error: null };
    });

    mockDb.from.mockImplementation((table: string) => {
      const state: Record<string, any> = {};
      let lastInIds: string[] | undefined;
      const q: any = {
        select: () => q,
        eq: (col: string, val: any) => {
          state[col] = val;
          return q;
        },
        in: (_col: string, vals: string[]) => {
          lastInIds = vals;
          return q;
        },
        order: () => q,
        or: () => q,
        insert: () => q,
        update: (payload: any) => {
          if (table === "cart_items") {
            cartUpdates.push({ payload, inIds: lastInIds });
          }
          return q;
        },
        delete: () => ({
          eq: async (_col: string, val: string) => {
            if (table === "carts") deletedCartIds.push(val);
            return { error: null };
          },
        }),
        single: async () => {
          if (table === "carts") return { data: { id: preservedCartId }, error: null };
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === "carts") {
            return {
              data: { id: cartId, store_id: "store-1", customer_id: "cust-1", session_token: null, status: "active" },
              error: null,
            };
          }
          if (table === "orders") {
            return { data: { total_cents: 2500, shipping_cents: 0, subtotal_cents: 2500 }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: any) => {
          if (table === "cart_items" && !lastInIds) {
            return resolve({ data: [{ id: itemA }, { id: itemB }], error: null });
          }
          if (table === "customer_debt_ledger") {
            return resolve({ data: [], error: null });
          }
          return resolve({ data: null, error: null });
        },
      };
      // Capture .in() on update chains properly by returning q and resolving via then
      const origUpdate = q.update;
      q.update = (payload: any) => {
        const entry = { payload, inIds: undefined as string[] | undefined };
        if (table === "cart_items") cartUpdates.push(entry);
        const uq: any = {
          eq: () => uq,
          in: (_col: string, vals: string[]) => {
            entry.inIds = vals;
            return uq;
          },
          then: (resolve: any) => resolve({ error: null }),
        };
        return uq;
      };
      void origUpdate;
      return q;
    });

    const okCheckout = await processCheckout({
      data: {
        cartId,
        customerName: "Maria Silva",
        customerEmail: "maria@waesy.com.br",
        shippingMethod: "pickup",
        paymentMethod: "pix",
        selectedItemIds: [itemA],
      },
    } as any);

    expect(okCheckout.status).toBe("success");
    expect(cartUpdates.some((u) => u.payload.cart_id === preservedCartId && u.inIds?.includes(itemB))).toBe(true);
    expect(deletedCartIds).toEqual([]);

    // Rollback on RPC failure
    cartUpdates.length = 0;
    deletedCartIds.length = 0;
    rpcShouldFail = true;

    const failedCheckout = await processCheckout({
      data: {
        cartId,
        customerName: "Maria Silva",
        customerEmail: "maria@waesy.com.br",
        shippingMethod: "pickup",
        paymentMethod: "pix",
        selectedItemIds: [itemA],
      },
    } as any);

    expect(failedCheckout.status).toBe("error");
    expect(cartUpdates.some((u) => u.payload.cart_id === cartId && u.inIds?.includes(itemB))).toBe(true);
    expect(deletedCartIds).toContain(preservedCartId);
  });
});
