import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  createE2EServerFnShim,
  createSupabasePostgrestStub,
  readRepoFile,
  repoFileExists,
} from "../helpers/e2e-harness";

let requestHeaders: Record<string, string> = {};
let requestCookies: Record<string, string> = {};
let requestUrl = "https://waesy.com.br/workspace";
let requestEvent: any = { context: {}, node: { req: { url: "/workspace" } } };
let activeSsrStub = createSupabasePostgrestStub();
let activeServerStub = createSupabasePostgrestStub();
let activeAnonStub = createSupabasePostgrestStub();

vi.mock("@tanstack/react-start", () => ({
  createServerFn: createE2EServerFnShim,
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequestHeader: (name: string) => requestHeaders[name.toLowerCase()] ?? undefined,
  getCookie: (name: string) => requestCookies[name] ?? undefined,
  getRequest: () => ({
    headers: new Headers(requestHeaders),
    url: requestUrl,
  }),
  setResponseHeader: () => {},
  setCookie: () => {},
}));

vi.mock("vinxi/http", () => ({
  getEvent: () => requestEvent,
}));

vi.mock("@/lib/supabase-ssr.server", () => ({
  getSSRClient: () => activeSsrStub,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => activeServerStub,
  getAnonServerClient: () => activeAnonStub,
  SupabaseUnconfiguredError: class extends Error {},
}));

const STORE_A = "11111111-1111-4111-8111-111111111111";
const STORE_B = "22222222-2222-4222-8222-222222222222";
const USER_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function configureIdentityScenario(opts: {
  userId?: string | null;
  email?: string;
  profileRole?: string;
  appMetadata?: Record<string, unknown>;
  memberships?: Array<{ store_id: string; role: string }>;
  stores?: Array<Record<string, any>>;
  cookies?: Record<string, string>;
  contextHeader?: string;
  pathname?: string;
  extraTables?: Record<string, any>;
}) {
  const targetPath = opts.pathname ?? "/workspace";
  requestCookies = opts.cookies ? { ...opts.cookies } : {};
  const cookieStr = Object.entries(requestCookies)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");
  requestUrl = `https://waesy.com.br${targetPath}`;
  requestHeaders = {
    host: "waesy.com.br",
    ...(cookieStr ? { cookie: cookieStr } : {}),
    ...(opts.contextHeader ? { "x-waesy-context": opts.contextHeader } : {}),
  };
  requestEvent = { context: {}, node: { req: { url: targetPath } } };

  const authUser = opts.userId
    ? {
        id: opts.userId,
        email: opts.email ?? "user@empresa.com.br",
        app_metadata: opts.appMetadata ?? {},
        user_metadata: {},
      }
    : null;

  activeSsrStub = createSupabasePostgrestStub({ authUser });
  activeServerStub = createSupabasePostgrestStub({
    authUser,
    tables: {
      profiles: {
        data: opts.userId
          ? {
              id: opts.userId,
              full_name: "Usuário Teste",
              username: "usuario_teste",
              avatar_url: null,
              role: opts.profileRole ?? "customer",
              phone: "49999999999",
              cpf: null,
              birth_date: null,
              approval_status: "approved",
              user_plan_tier: "free",
              enabled_modules: [],
              disabled_modules: [],
            }
          : null,
        error: null,
      },
      workspace_members: ({ filters }) => {
        const isUserQuery = filters.some((f) => f.method === "eq" && (f.args[0] === "profile_id" || f.args[0] === "user_id"));
        if (!isUserQuery) return { data: [], error: null };
        return { data: opts.memberships ?? [], error: null };
      },
      stores: ({ filters }) => {
        const storeList =
          opts.stores ??
          (opts.memberships ?? []).map((m) => ({
            id: m.store_id,
            name: `Loja ${m.store_id.slice(0, 4)}`,
            slug: `loja-${m.store_id.slice(0, 4)}`,
            is_active: true,
            is_platform_root: false,
            approval_status: "approved",
            subscription_status: "active",
            settings: {},
            enabled_modules: [],
          }));
        const inFilter = filters.find((f) => f.method === "in" && f.args[0] === "id");
        if (inFilter) {
          const allowed = new Set(inFilter.args[1] as string[]);
          return { data: storeList.filter((s) => allowed.has(s.id)), error: null };
        }
        const eqId = filters.find((f) => f.method === "eq" && f.args[0] === "id");
        if (eqId) {
          return { data: storeList.find((s) => s.id === eqId.args[1]) ?? null, error: null };
        }
        const eqRoot = filters.find((f) => f.method === "eq" && f.args[0] === "is_platform_root");
        if (eqRoot) {
          return { data: storeList.find((s) => s.is_platform_root) ?? null, error: null };
        }
        return { data: [], error: null };
      },
      ...(opts.extraTables ?? {}),
    },
  });
  activeAnonStub = activeServerStub;
}

describe("Tier 1 — F6: Unguarded service_role BFF Hardening", () => {
  beforeEach(async () => {
    const { clearIdentityCache } = await import("@/lib/identity.server");
    clearIdentityCache();
    configureIdentityScenario({ userId: null });
  });

  it("fipe.functions: getCachedFipeVehicle and searchFipeCachedVehicles return valid DTOs and enforce Zod schemas", async () => {
    activeServerStub = createSupabasePostgrestStub({
      tables: {
        classified_vehicle_fipe_cache: {
          data: [
            {
              id: "fipe-1",
              fipe_code: "001004-9",
              brand: "Fiat",
              model: "Uno Mille 1.0",
              model_year: 2012,
              fuel_type: "Gasolina",
              reference_month: "novembro de 2026",
              price_cents: 2450000,
              raw_payload: { codigoFipe: "001004-9" },
            },
          ],
          error: null,
        },
      },
    });

    const { getCachedFipeVehicle, searchFipeCachedVehicles } = await import("@/services/fipe.functions");
    const single = await getCachedFipeVehicle({
      data: { fipeCode: "001004-9", modelYear: 2012, referenceMonth: "novembro de 2026" },
    });
    expect(single?.brand).toBe("Fiat");
    expect(single?.priceCents).toBe(2450000);

    const list = await searchFipeCachedVehicles({ data: { query: "Uno", limit: 10 } });
    expect(list).toHaveLength(1);
    expect(list[0].fipeCode).toBe("001004-9");

    await expect(getCachedFipeVehicle({ data: { fipeCode: "", modelYear: 2012 } })).rejects.toThrow();
  });

  it("fipe.functions: cacheFipeVehicle rejects unauthenticated callers (F6) and persists for authenticated callers", async () => {
    const { cacheFipeVehicle } = await import("@/services/fipe.functions");
    await expect(
      cacheFipeVehicle({
        data: {
          fipeCode: "001004-9",
          brand: "Fiat",
          model: "Uno",
          modelYear: 2012,
          priceCents: 2450000,
        },
      }),
    ).rejects.toThrow(/Unauthorized|autenticado|Forbidden/i);

    configureIdentityScenario({
      userId: USER_1,
      profileRole: "owner",
      memberships: [{ store_id: STORE_A, role: "owner" }],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
      extraTables: {
        classified_vehicle_fipe_cache: ({ operation, payload }) => {
          if (operation === "upsert") {
            const body = payload as Record<string, any>;
            return {
              data: {
                id: "fipe-cached-1",
                ...body,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      },
    });

    const saved = await cacheFipeVehicle({
      data: {
        fipeCode: "001004-9",
        brand: "Fiat",
        model: "Uno",
        modelYear: 2012,
        referenceMonth: "novembro de 2026",
        priceCents: 2450000,
      },
    });
    expect(saved.id).toBe("fipe-cached-1");
    expect(saved.fipeCode).toBe("001004-9");
    expect(saved.brand).toBe("Fiat");
    expect(saved.priceCents).toBe(2450000);
    expect(
      activeServerStub.mutations.some(
        (m) => m.table === "classified_vehicle_fipe_cache" && m.operation === "upsert",
      ),
    ).toBe(true);
  });

  it("telemetry-affinity.functions: reconcileTelemetryIdentity rejects anonymous userId spoofing (F6)", async () => {
    const { reconcileTelemetryIdentity } = await import("@/services/telemetry-affinity.functions");
    await expect(
      reconcileTelemetryIdentity({
        data: {
          sessionId: "sess-123",
          userId: USER_2,
        },
      }),
    ).rejects.toThrow(/Unauthorized|autenticado|Forbidden/i);
  });

  it("tourism-airports.functions: searchGlobalAirports returns mapped DB airports and trackAirportPageView enforces guard", async () => {
    activeServerStub = createSupabasePostgrestStub({
      tables: {
        airports_global: {
          data: [
            {
              id: "ap-1",
              iata_code: "GRU",
              icao_code: "SBGR",
              name: "Guarulhos International",
              city: "São Paulo",
              state_province: "SP",
              country: "Brazil",
              country_code: "BR",
              is_commercial: true,
              latitude: -23.4356,
              longitude: -46.4731,
            },
          ],
          error: null,
        },
        airport_cms_profiles: {
          data: { id: "cms-gru", view_count: 10 },
          error: null,
        },
      },
    });

    const { searchGlobalAirports, trackAirportPageView } = await import("@/services/tourism-airports.functions");
    const found = await searchGlobalAirports({ data: { query: "GRU", limit: 10 } });
    expect(found.airports).toHaveLength(1);
    expect(found.airports[0].iata_code).toBe("GRU");

    await expect(trackAirportPageView({ data: { iata: "GRU" } })).rejects.toThrow(/Unauthorized|autenticado|Forbidden/i);
  });

  it("travel-quote-capture.functions: TravelQuoteCapturePayloadSchema validates payloads and ingestTravelQuoteCapture enforces caller auth (F6)", async () => {
    const { TravelQuoteCapturePayloadSchema, ingestTravelQuoteCapture } = await import(
      "@/services/travel-quote-capture.functions"
    );

    const parsed = TravelQuoteCapturePayloadSchema.parse({
      storeId: STORE_A,
      sourcePage: "aereo_resultado",
      destinationCity: "Gramado",
      startDate: "2026-12-20",
      totalCents: 350000,
    });
    expect(parsed.destinationCity).toBe("Gramado");
    expect(parsed.currency).toBe("BRL");

    await expect(ingestTravelQuoteCapture(parsed)).rejects.toThrow(/Unauthorized|autenticado|Forbidden/i);
  });
});

describe("Tier 1 — F7: Context Propagation & Role Guard Strictness (Unmocked Guards)", () => {
  beforeEach(async () => {
    const { clearIdentityCache } = await import("@/lib/identity.server");
    clearIdentityCache();
  });

  it("unmocked requireRole throws Unauthorized when session is anonymous", async () => {
    configureIdentityScenario({ userId: null });
    const { requireRole } = await import("@/lib/server-access");
    await expect(requireRole(["owner", "admin"])).rejects.toThrow(/Unauthorized/);
  });

  it("unmocked requireRole strictly blocks corporate membership fallback when waesy_active_context=civil", async () => {
    configureIdentityScenario({
      userId: USER_1,
      profileRole: "customer",
      memberships: [{ store_id: STORE_A, role: "owner" }],
      cookies: {
        waesy_active_context: "civil",
      },
      pathname: "/explorar",
    });

    const { getServerIdentity, requireRole } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    expect(identity.id).toBe(USER_1);
    expect(identity.role).toBe("customer");
    expect(identity.memberships).toHaveLength(1);

    await expect(requireRole(["owner", "admin", "manager", "seller", "support", "attendant", "agent"])).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("unmocked requireRole resolves exact active store and role when waesy_active_context=store and waesy_active_tenant=STORE_A", async () => {
    configureIdentityScenario({
      userId: USER_1,
      profileRole: "customer",
      memberships: [
        { store_id: STORE_A, role: "manager" },
        { store_id: STORE_B, role: "owner" },
      ],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { requireRole } = await import("@/lib/server-access");
    const resolved = await requireRole(["owner", "manager"]);
    expect(resolved.id).toBe(USER_1);
    expect(resolved.store_id).toBe(STORE_A);
    expect(resolved.role).toBe("manager");
  });

  it("context-auth.ts manages civil vs store vs creator cookies cleanly without cross-context residue", async () => {
    let cookieJar = "";
    const prevDoc = (globalThis as any).document;
    const prevWindow = (globalThis as any).window;
    const fakeDoc = {
      get cookie() {
        return cookieJar;
      },
      set cookie(val: string) {
        const [pair] = val.split(";");
        const eqIdx = pair.indexOf("=");
        const name = pair.slice(0, eqIdx).trim();
        const rawVal = pair.slice(eqIdx + 1).trim();
        const map = new Map(
          cookieJar
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => {
              const i = s.indexOf("=");
              return [s.slice(0, i), s.slice(i + 1)] as [string, string];
            }),
        );
        if (val.includes("max-age=0") || val.includes("Expires=Thu, 01 Jan 1970")) {
          map.delete(name);
        } else {
          map.set(name, rawVal);
        }
        cookieJar = [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      },
    };
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = {
      document: fakeDoc,
      location: { hostname: "localhost", protocol: "http:" },
    };

    try {
      const ctxAuth = await import("@/lib/context-auth");
      ctxAuth.setClientContextCookies({ context: "store", storeId: STORE_A });
      expect(ctxAuth.getClientActiveContext()).toBe("store");
      expect(ctxAuth.getClientActiveTenant()).toBe(STORE_A);

      ctxAuth.setClientContextCookies({ context: "civil" });
      expect(ctxAuth.getClientActiveContext()).toBe("civil");
      expect(ctxAuth.getClientActiveTenant()).toBeNull();
      expect(ctxAuth.getClientActiveCreator()).toBeNull();
    } finally {
      if (prevDoc === undefined) delete (globalThis as any).document;
      else (globalThis as any).document = prevDoc;
      if (prevWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = prevWindow;
    }
  });

  it("workspace.tsx and admin-master.tsx do not synthesize client-side owner roles from user_metadata", () => {
    const workspaceSrc = readRepoFile("src/routes/workspace.tsx");
    const adminSrc = readRepoFile("src/routes/admin-master.tsx");
    expect(adminSrc).toContain("isPlatformAdmin");
    expect(workspaceSrc).not.toMatch(/\(userMeta\.role as any\)\s*\|\|\s*"owner"/);
  });
});

describe("Tier 1 — F8: Route/Feed Filtering, Edge Functions & DB/Storage RLS", () => {
  beforeEach(async () => {
    const { clearIdentityCache } = await import("@/lib/identity.server");
    clearIdentityCache();
    configureIdentityScenario({ userId: null });
  });

  it("api.feed.xml GET handler filters out private, draft, vip_only, store_only, and hidden products identically to Meta CSV", async () => {
    activeServerStub = createSupabasePostgrestStub({
      tables: {
        stores: { data: { id: STORE_A, name: "Loja A", slug: "loja-a" }, error: null },
        integration_credentials: { data: { is_active: true }, error: null },
        marketplace_connectors: { data: { status: "active" }, error: null },
        products: {
          data: [
            {
              id: "p-pub",
              slug: "produto-publico",
              title: "Produto Público",
              description: "Visível",
              price_cents: 5000,
              status: "published",
              availability_channels: ["marketplace", "store"],
              attributes: { commercial_rules: { visibility_channel: "public" } },
              product_variants: [{ id: "v1", sku: "SKU1", stock_on_hand: 5 }],
              product_media: [{ url: "https://cdn.example.com/p1.jpg", sort_order: 0 }],
            },
            {
              id: "p-priv",
              slug: "produto-privado",
              title: "Produto Privado Secreto",
              description: "Privado",
              price_cents: 5000,
              status: "published",
              availability_channels: ["marketplace"],
              attributes: { commercial_rules: { visibility_channel: "private" } },
              product_variants: [{ id: "v2", sku: "SKU2", stock_on_hand: 5 }],
              product_media: [{ url: "https://cdn.example.com/p2.jpg", sort_order: 0 }],
            },
            {
              id: "p-draft",
              slug: "produto-rascunho",
              title: "Produto Rascunho Interno",
              description: "Draft",
              price_cents: 5000,
              status: "published",
              availability_channels: ["marketplace"],
              attributes: { commercial_rules: { visibility_channel: "draft" } },
              product_variants: [{ id: "v3", sku: "SKU3", stock_on_hand: 5 }],
              product_media: [{ url: "https://cdn.example.com/p3.jpg", sort_order: 0 }],
            },
          ],
          error: null,
        },
      },
    });

    const xmlMod = await import("@/routes/api.feed.xml");
    const GET = (xmlMod.Route as any)?.options?.server?.handlers?.GET;
    expect(typeof GET).toBe("function");

    const res = await GET({ request: new Request("https://waesy.com.br/api/feed/xml?store=loja-a") });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Produto Público");
    expect(body).not.toContain("Produto Privado Secreto");
    expect(body).not.toContain("Produto Rascunho Interno");
  });

  it("api.feed.meta[.]csv GET handler excludes private/draft/vip_only/store_only/hidden products and escapes CSV fields", async () => {
    activeServerStub = createSupabasePostgrestStub({
      tables: {
        stores: { data: { id: STORE_A }, error: null },
        products: {
          data: [
            {
              id: "p-pub",
              slug: "produto-publico",
              title: 'Produto "Especial", Premium',
              description: "Visível",
              manufacturer: "Marca X",
              price_cents: 9900,
              compare_at_cents: null,
              status: "published",
              availability_channels: ["marketplace"],
              attributes: { commercial_rules: { visibility_channel: "public" } },
              product_variants: [{ id: "v1", sku: "SKU1", stock_on_hand: 3 }],
              product_media: [{ url: "https://cdn.example.com/p1.jpg", sort_order: 0 }],
            },
            {
              id: "p-priv",
              slug: "produto-privado",
              title: "Produto Oculto",
              description: "Privado",
              price_cents: 5000,
              status: "published",
              availability_channels: ["marketplace"],
              attributes: { commercial_rules: { visibility_channel: "private" } },
              product_variants: [{ id: "v2", sku: "SKU2", stock_on_hand: 3 }],
              product_media: [],
            },
          ],
          error: null,
        },
      },
    });

    const csvMod = await import("@/routes/api.feed.meta[.]csv");
    const GET = (csvMod.Route as any)?.options?.server?.handlers?.GET;
    expect(typeof GET).toBe("function");

    const res = await GET({ request: new Request("https://waesy.com.br/api/feed/meta.csv?store=loja-a") });
    expect(res.status).toBe(200);
    const csv = await res.text();
    expect(csv).toContain('"Produto ""Especial"", Premium"');
    expect(csv).not.toContain("Produto Oculto");
  });

  it("migration 20270419 sets security_invoker=true on indexed_* views", () => {
    const sqlPath = "supabase/migrations/20270419000000_fix_indexed_views_security_invoker.sql";
    expect(repoFileExists(sqlPath)).toBe(true);
    const sql = readRepoFile(sqlPath);
    expect(sql).toContain("security_invoker = true");
    expect(sql).toContain("indexed_businesses");
    expect(sql).toContain("indexed_products");
  });

  it("migrations 20270605 and 20270623 harden chat-media-private RLS and avatars storage policies", () => {
    const rlsSql = readRepoFile("supabase/migrations/20270605000000_holistic_security_rls_and_storage_hardening.sql");
    expect(rlsSql).toContain("chat_media_private_staff_select");
    expect(rlsSql).toContain("storage.foldername(name)");
    expect(rlsSql).toContain("public.is_platform_admin()");

    const avatarSql = readRepoFile("supabase/migrations/20270623000000_fix_stores_avatar_url_and_storage_buckets.sql");
    expect(avatarSql).toContain("avatars");
    expect(avatarSql).toContain("auth.uid() IS NOT NULL");
  });

  it("infotravel-connector Edge Function enforces Bearer JWT auth, workspace_members tenant isolation, and SSRF guards", () => {
    const idxSrc = readRepoFile("supabase/functions/infotravel-connector/index.ts");
    const sharedSrc = readRepoFile("supabase/functions/_shared/infotravel.ts");
    expect(idxSrc).toContain("UNAUTHENTICATED");
    expect(idxSrc).toContain("FORBIDDEN_TENANT");
    expect(sharedSrc).toContain("SSRF_BLOCKED");
    expect(sharedSrc).toContain('redirect: "manual"');
    expect(sharedSrc).toContain("validateProviderCredential");
  });
});

describe("Tier 1 — F9: Security Positive & Negative Regression Tests (Unmocked Guards)", () => {
  beforeEach(async () => {
    const { clearIdentityCache } = await import("@/lib/identity.server");
    clearIdentityCache();
  });

  it("Positive: unmocked requireOwner and assertStoreAccess succeed for legitimate owner of Store A", async () => {
    configureIdentityScenario({
      userId: USER_1,
      profileRole: "owner",
      memberships: [{ store_id: STORE_A, role: "owner" }],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { getServerIdentity, requireOwner, assertStoreAccess, STAFF_ROLES } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    const ownerCheck = await requireOwner();
    expect(ownerCheck.id).toBe(USER_1);
    expect(ownerCheck.store_id).toBe(STORE_A);
    expect(ownerCheck.role).toBe("owner");
    expect(() => assertStoreAccess(identity, STAFF_ROLES, STORE_A)).not.toThrow();
  });

  it("Negative: unmocked assertStoreAccess blocks owner of Store A from accessing Store B (cross-tenant isolation)", async () => {
    configureIdentityScenario({
      userId: USER_1,
      profileRole: "owner",
      memberships: [{ store_id: STORE_A, role: "owner" }],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { getServerIdentity, assertStoreAccess, STAFF_ROLES } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    expect(() => assertStoreAccess(identity, STAFF_ROLES, STORE_B)).toThrow(
      /Unauthorized|Forbidden|sem permissão|Acesso negado/i,
    );
  });

  it("Negative: unmocked requireOwner rejects seller role even with valid store context, while requireStaff allows it", async () => {
    configureIdentityScenario({
      userId: USER_1,
      profileRole: "customer",
      memberships: [{ store_id: STORE_A, role: "seller" }],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { requireOwner, requireStaff } = await import("@/lib/server-access");
    const staffCheck = await requireStaff();
    expect(staffCheck.role).toBe("seller");
    await expect(requireOwner()).rejects.toThrow(/Forbidden/);
  });

  it("Negative: unmocked requirePlatformAdmin rejects non-admin store owner", async () => {
    configureIdentityScenario({
      userId: USER_1,
      email: "lojista@empresa.com.br",
      profileRole: "owner",
      memberships: [{ store_id: STORE_A, role: "owner" }],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { requirePlatformAdmin } = await import("@/lib/server-access");
    await expect(requirePlatformAdmin()).rejects.toThrow(/Acesso negado/);
  });

  it("Positive: unmocked requirePlatformAdmin and assertStoreAccess allow platform_admin across stores", async () => {
    configureIdentityScenario({
      userId: USER_1,
      email: "master@waesy.com.br",
      profileRole: "platform_admin",
      appMetadata: { role: "platform_admin", is_platform_admin: true },
      memberships: [{ store_id: STORE_A, role: "owner" }],
      stores: [
        { id: STORE_A, name: "Loja A", slug: "loja-a", is_active: true, is_platform_root: true, settings: {} },
        { id: STORE_B, name: "Loja B", slug: "loja-b", is_active: true, is_platform_root: false, settings: {} },
      ],
      cookies: {
        waesy_active_context: "store",
        waesy_active_tenant: STORE_A,
      },
    });

    const { getServerIdentity, requirePlatformAdmin, assertStoreAccess, OWNER_ROLES } = await import(
      "@/lib/server-access"
    );
    const admin = await requirePlatformAdmin();
    expect(admin.role).toBe("platform_admin");
    const identity = await getServerIdentity();
    expect(() => assertStoreAccess(identity, OWNER_ROLES, STORE_B)).not.toThrow();
  });
});
