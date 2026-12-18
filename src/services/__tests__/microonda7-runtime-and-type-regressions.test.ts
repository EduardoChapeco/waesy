import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });

const STORE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_1 = "11111111-1111-4111-8111-111111111111";
const QUOTE_ID = "22222222-2222-4222-8222-222222222222";
const LEAD_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_ID = "44444444-4444-4444-8444-444444444444";
const DOC_ID = "55555555-5555-4555-8555-555555555555";

const mockGetServerIdentity = vi.fn();
const mockFrom = vi.fn();
const mockIngestOmnichannelLead = vi.fn();
const mockCreateCanonicalQuoteSession = vi.fn();
const mockGenerateBatchEmbeddings = vi.fn();
const mockGetIbgeMarketIntelligence = vi.fn();
const mockGeocodeExactLocation = vi.fn();
const mockEnrichStoreCnpjProfile = vi.fn();
const mockFetchMacroEconomicContext = vi.fn();

let mockRequestCookieHeader = "";
let mockResponseHeaders = new Headers();

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schemaOrFn: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated =
          typeof schemaOrFn === "function"
            ? schemaOrFn(args?.data)
            : schemaOrFn && typeof schemaOrFn.parse === "function"
              ? schemaOrFn.parse(args?.data)
              : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () =>
    new Request("https://waesy.local/test", {
      headers: mockRequestCookieHeader ? { cookie: mockRequestCookieHeader } : {},
    }),
  getResponseHeaders: () => mockResponseHeaders,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
  getAnonServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
    requireStaff: async () => {
      const identity = await mockGetServerIdentity();
      if (!identity) {
        throw new Error("Unauthorized: User not authenticated.");
      }
      actual.assertStoreAccess(identity, actual.STAFF_ROLES);
      return identity;
    },
  };
});

vi.mock("@/services/omnichannel-lead-ingestion", () => ({
  ingestOmnichannelLead: (...args: unknown[]) => mockIngestOmnichannelLead(...args),
}));

vi.mock("@/services/travel-quote-session.service", () => ({
  createCanonicalQuoteSession: (...args: unknown[]) => mockCreateCanonicalQuoteSession(...args),
}));

vi.mock("@/lib/notifications/store-staff-notify", () => ({
  notifyStoreStaff: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/services/opportunity-radar.functions", () => ({
  internalEvaluateSupplyAgainstAllLeads: vi.fn().mockResolvedValue({ matchedCount: 0 }),
}));

vi.mock("@/services/ai-embedding-client", () => ({
  generateBatchEmbeddings: (...args: unknown[]) => mockGenerateBatchEmbeddings(...args),
  generateRealEmbedding: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: vi.fn(),
}));

vi.mock("@/services/ibge-market-intelligence.functions", () => ({
  getIbgeMarketIntelligence: (...args: unknown[]) => mockGetIbgeMarketIntelligence(...args),
}));

vi.mock("@/services/mining/viability-real-miner.server", () => ({
  geocodeExactLocation: (...args: unknown[]) => mockGeocodeExactLocation(...args),
  enrichStoreCnpjProfile: (...args: unknown[]) => mockEnrichStoreCnpjProfile(...args),
  fetchMacroEconomicContext: (...args: unknown[]) => mockFetchMacroEconomicContext(...args),
  discoverLocalCompetitorsViaWebAndOsm: vi.fn().mockResolvedValue({ competitors: [], anchors: [] }),
  readGeoIntelligenceCache: vi.fn().mockResolvedValue(null),
  writeGeoIntelligenceCache: vi.fn().mockResolvedValue(undefined),
  queryCachedPoiCatalog: vi.fn().mockResolvedValue([]),
  upsertPoiCatalogObservations: vi.fn().mockResolvedValue(undefined),
  fetchOsmNeighborhoodFlowSignals: vi.fn().mockResolvedValue({ flowScore: 0, signals: [] }),
}));

import {
  createAgencyTravelQuote,
  updateAgencyTravelQuote,
} from "@/services/tourism.functions";
import {
  getStoreViabilityAvgTicketCents,
  runCortexViabilityAndGeomarketingStudy,
} from "@/services/geomarketing-cortex.functions";
import {
  getCompanyCorporateAccount,
  requestCompanyAgencyLink,
} from "@/services/corporate-travel.functions";
import { getOrCreateGuestSession, GUEST_SESSION_COOKIE } from "@/lib/session";
import { upsertStoreKnowledgeDocumentFn } from "@/services/store-knowledge.functions";
import {
  checkSessionVerticalAccess,
  checkStoreVerticalAccess,
} from "@/lib/architecture/vertical-entitlement";
import { normalizeUnofficialIncomingMessage } from "@/services/whatsapp-provider-webhook.server";

/**
 * Helper que simula um PostgrestFilterBuilder real do Supabase:
 * possui `.then()` (thenable), mas NÃO possui `.catch()`!
 */
function createPostgrestThenable<T>(resultOrError: T | Error, shouldReject = false) {
  const builder: any = {
    select: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    upsert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    neq: vi.fn(() => builder),
    gte: vi.fn(() => builder),
    or: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    single: vi.fn(() => builder),
    maybeSingle: vi.fn(() => builder),
    then: (onFulfilled: any, onRejected: any) => {
      const promise = shouldReject
        ? Promise.reject(resultOrError)
        : Promise.resolve(resultOrError);
      return promise.then(onFulfilled, onRejected);
    },
  };
  return builder;
}

describe("Micro-Onda 7.2 — Regressões de Runtime, Type-Safety BFF e Auditoria isImmersiveEditor", () => {
  beforeEach(() => {
    mockGetServerIdentity.mockReset();
    mockFrom.mockReset();
    mockIngestOmnichannelLead.mockReset();
    mockCreateCanonicalQuoteSession.mockReset();
    mockGenerateBatchEmbeddings.mockReset();
    mockGetIbgeMarketIntelligence.mockReset();
    mockGeocodeExactLocation.mockReset();
    mockEnrichStoreCnpjProfile.mockReset();
    mockFetchMacroEconomicContext.mockReset();
    mockRequestCookieHeader = "";
    mockResponseHeaders = new Headers();
  });

  describe("tourism.functions — createAgencyTravelQuote & updateAgencyTravelQuote", () => {
    it("createAgencyTravelQuote (positivo): cria cotação e vincula lead CRM sem ReferenceError em updatedRows/patch/id", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockCreateCanonicalQuoteSession.mockResolvedValue(SESSION_ID);
      mockIngestOmnichannelLead.mockResolvedValue({ success: true, leadId: LEAD_ID });

      const travelQuotesSelectSession = createPostgrestThenable({ data: { id: SESSION_ID }, error: null });
      const travelQuotesRecentDup = createPostgrestThenable({ data: null, error: null });
      const travelQuotesInsert = createPostgrestThenable({ data: { id: QUOTE_ID }, error: null });
      const travelQuotesUpdateLead = createPostgrestThenable({ data: [{ id: QUOTE_ID }], error: null });

      let travelQuotesCallCount = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "travel_quote_sessions") {
          return travelQuotesSelectSession;
        }
        if (table === "travel_quotes") {
          travelQuotesCallCount += 1;
          if (travelQuotesCallCount === 1) return travelQuotesRecentDup;
          if (travelQuotesCallCount === 2) return travelQuotesInsert;
          return travelQuotesUpdateLead;
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      const res = await createAgencyTravelQuote({
        data: {
          store_id: STORE_A,
          contact_name: "Maria Silva",
          contact_whatsapp: "49999998888",
          destination_city: "Cancún",
          origin_city: "Chapecó",
          adults_count: 2,
          children_count: 0,
          rooms_count: 1,
          trip_type: "air_package",
          budget_tier: "standard",
          source: "workspace",
          status: "new",
        },
      });

      expect(res).toMatchObject({
        id: QUOTE_ID,
        leadId: LEAD_ID,
        quoteSessionId: SESSION_ID,
      });
      expect(mockIngestOmnichannelLead).toHaveBeenCalledTimes(1);
    });

    it("createAgencyTravelQuote (deduplicação P2-1): retorna leadId, quoteSessionId, protocol e deduplicated: true", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockCreateCanonicalQuoteSession.mockResolvedValue(SESSION_ID);

      const recentQuoteBuilder = createPostgrestThenable({
        data: {
          id: QUOTE_ID,
          lead_id: LEAD_ID,
          quote_session_id: SESSION_ID,
          protocol_number: "COT-2026-DUP001",
        },
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "travel_quote_sessions") {
          return createPostgrestThenable({ data: { id: SESSION_ID }, error: null });
        }
        if (table === "travel_quotes") {
          return recentQuoteBuilder;
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      const res = await createAgencyTravelQuote({
        data: {
          store_id: STORE_A,
          contact_name: "Maria Silva",
          contact_whatsapp: "49999998888",
          destination_city: "Cancún",
          origin_city: "Chapecó",
          adults_count: 2,
          children_count: 0,
          rooms_count: 1,
          trip_type: "air_package",
          budget_tier: "standard",
          source: "workspace",
          status: "new",
        },
      });

      expect(res).toMatchObject({
        id: QUOTE_ID,
        leadId: LEAD_ID,
        quoteSessionId: SESSION_ID,
        protocol: "COT-2026-DUP001",
        deduplicated: true,
      });
      expect(recentQuoteBuilder.insert).not.toHaveBeenCalled();
      expect(mockIngestOmnichannelLead).not.toHaveBeenCalled();
    });

    it("createAgencyTravelQuote (negativo): rejeita store_id divergente para usuário não-master", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      await expect(
        createAgencyTravelQuote({
          data: {
            store_id: STORE_B,
            contact_name: "João Souza",
            contact_whatsapp: "49988887777",
            destination_city: "Gramado",
          },
        }),
      ).rejects.toThrow("A loja informada não pertence ao contexto autenticado.");

      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("updateAgencyTravelQuote (positivo com lead_id): sincroniza status, pipeline_stage e estimated_value_cents em leads_crm", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      const leadsUpdateBuilder = createPostgrestThenable({ data: [{ id: LEAD_ID }], error: null });
      let travelQuotesCall = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "travel_quotes") {
          travelQuotesCall += 1;
          if (travelQuotesCall === 1) {
            return createPostgrestThenable({ data: [{ id: QUOTE_ID }], error: null });
          }
          return createPostgrestThenable({
            data: { id: QUOTE_ID, lead_id: LEAD_ID, destination_city: "Bariloche", quote_amount_cents: 450000 },
            error: null,
          });
        }
        if (table === "leads_crm") {
          return leadsUpdateBuilder;
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      const res = await updateAgencyTravelQuote({
        data: {
          id: QUOTE_ID,
          status: "quoted",
          quote_amount_cents: 450000,
        },
      });

      expect(res.success).toBe(true);
      expect(leadsUpdateBuilder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "proposal",
          pipeline_stage: "proposal",
          estimated_value_cents: 450000,
        }),
      );
    });

    it("updateAgencyTravelQuote (positivo sem lead_id): conclui sem atualizar leads_crm quando lead_id é nulo", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      const leadsUpdateBuilder = createPostgrestThenable({ data: null, error: null });
      let travelQuotesCall = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "travel_quotes") {
          travelQuotesCall += 1;
          if (travelQuotesCall === 1) {
            return createPostgrestThenable({ data: [{ id: QUOTE_ID }], error: null });
          }
          return createPostgrestThenable({
            data: { id: QUOTE_ID, lead_id: null, destination_city: "Orlando", quote_amount_cents: 0 },
            error: null,
          });
        }
        if (table === "leads_crm") {
          return leadsUpdateBuilder;
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      const res = await updateAgencyTravelQuote({
        data: {
          id: QUOTE_ID,
          status: "analyzing",
        },
      });

      expect(res.success).toBe(true);
      expect(leadsUpdateBuilder.update).not.toHaveBeenCalled();
    });

    it("updateAgencyTravelQuote (negativo): rejeita chamador sem store_id e propaga erro de banco fail-loud", async () => {
      mockGetServerIdentity.mockResolvedValue(null);
      await expect(
        updateAgencyTravelQuote({
          data: { id: QUOTE_ID, status: "quoted" },
        }),
      ).rejects.toThrow("Acesso negado ao contexto da agência.");

      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockFrom.mockImplementation(() =>
        createPostgrestThenable({ data: null, error: { message: "db write failed" } }),
      );

      await expect(
        updateAgencyTravelQuote({
          data: { id: QUOTE_ID, status: "quoted" },
        }),
      ).rejects.toThrow("db write failed");
    });
  });

  describe("geomarketing-cortex.functions — PostgrestBuilder sem .catch() e fallback IBGE", () => {
    it("getStoreViabilityAvgTicketCents (positivo/negativo): funciona com PostgrestBuilder sem .catch() e tolera erro ou rejeição de query", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      // Positivo: PostgrestThenable SEM método .catch(), retornando preços válidos
      mockFrom.mockImplementation((table: string) => {
        if (table === "tourism_experiences") {
          return createPostgrestThenable({ data: [{ price_cents: 10000 }], error: null });
        }
        if (table === "products") {
          return createPostgrestThenable({ data: [{ price_cents: 20000 }], error: null });
        }
        return createPostgrestThenable({ data: null, error: { message: "tabela indisponível" } });
      });

      const okRes = await getStoreViabilityAvgTicketCents({ data: { storeId: STORE_A } });
      expect(okRes).toMatchObject({ avgTicketCents: 15000, offeringsCount: 2 });

      // Negativo: uma query rejeita no await — não pode quebrar com TypeError: .catch is not a function
      mockFrom.mockImplementation(() =>
        createPostgrestThenable(new Error("timeout postgrest"), true),
      );
      const errRes = await getStoreViabilityAvgTicketCents({ data: { storeId: STORE_A } });
      expect(errRes).toEqual({ avgTicketCents: null, offeringsCount: 0 });
    });

    it("runCortexViabilityAndGeomarketingStudy: consulta stores sem .catch() em PostgrestBuilder e aceita fallback IBGE completo", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockGeocodeExactLocation.mockResolvedValue({
        latitude: -26.7253,
        longitude: -53.5181,
        precision: "exact_address",
        source: "nominatim",
        urbanAreaKm2: 18,
      });
      mockGetIbgeMarketIntelligence.mockRejectedValue(new Error("IBGE offline"));
      mockFetchMacroEconomicContext.mockResolvedValue([]);
      mockEnrichStoreCnpjProfile.mockResolvedValue(null);

      // Todas as tabelas retornam PostgrestThenable SEM `.catch`
      mockFrom.mockImplementation((table: string) => {
        if (table === "stores") {
          return createPostgrestThenable(new Error("stores unavailable"), true);
        }
        if (table === "market_competitors" || table === "directory_businesses") {
          return createPostgrestThenable({ data: [], error: null });
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      const study = await runCortexViabilityAndGeomarketingStudy({
        data: {
          storeId: STORE_A,
          businessName: "Agência Horizonte",
          nicheSlug: "turismo",
          ideaDescription: "Agência de viagens personalizadas em São Miguel do Oeste",
          targetAddress: "Rua Almirante Tamandaré, 100",
          city: "São Miguel do Oeste",
          state: "SC",
          radiusKm: 2,
          baseTicketCents: 350000,
          estimatedRentCents: 250000,
        },
      });

      expect(study.city).toBe("São Miguel do Oeste");
      expect(study.ibge_population).toBe(0);
      expect(study.ibge_density_hab_km2).toBeUndefined();
      expect(study.ibge_population_year).toBeNull();
      expect(study.ibge_gdp_year).toBeNull();
    });
  });

  describe("corporate-travel.functions — assertCorporateCompanyOrAgencyAccess", () => {
    it("negativo: lança erro de tenant explícito quando corporate_travel_accounts retorna null sem TypeError", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation(() =>
        createPostgrestThenable({ data: null, error: null }),
      );

      await expect(
        getCompanyCorporateAccount({ data: { companyId: STORE_B } }),
      ).rejects.toThrow("Acesso negado: conta corporativa pertence a outro tenant.");
    });

    it("positivo: permite agência vinculada consultar conta corporativa do cliente", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation(() =>
        createPostgrestThenable({
          data: {
            id: DOC_ID,
            agency_id: STORE_A,
            company_id: STORE_B,
            status: "active",
            stores: { id: STORE_A, name: "Agência Alfa", logo_url: null },
          },
          error: null,
        }),
      );

      const account = await getCompanyCorporateAccount({ data: { companyId: STORE_B } });
      expect(account).toMatchObject({
        id: DOC_ID,
        agency_id: STORE_A,
        company_id: STORE_B,
        agency_name: "Agência Alfa",
      });
    });

    it("requestCompanyAgencyLink (negativo P1-2): rejeita staff de STORE_A solicitando vínculo para companyId STORE_B sem gravar nas tabelas corporativas", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      const accountsBuilder = createPostgrestThenable({ data: { id: DOC_ID }, error: null });
      const membersBuilder = createPostgrestThenable({ data: null, error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "corporate_travel_accounts") return accountsBuilder;
        if (table === "corporate_travel_members") return membersBuilder;
        return createPostgrestThenable({ data: { status: "approved" }, error: null });
      });

      await expect(
        requestCompanyAgencyLink({
          data: {
            companyId: STORE_B,
            agencyId: STORE_A,
          },
        }),
      ).rejects.toThrow(/Unauthorized|Insufficient permissions/i);

      expect(accountsBuilder.upsert).not.toHaveBeenCalled();
      expect(accountsBuilder.insert).not.toHaveBeenCalled();
      expect(membersBuilder.upsert).not.toHaveBeenCalled();
      expect(membersBuilder.insert).not.toHaveBeenCalled();
    });

    it("requestCompanyAgencyLink (positivo P1-2): permite staff de STORE_A vincular sua própria empresa (companyId STORE_A) a agência aprovada", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      const capabilityBuilder = createPostgrestThenable({
        data: { status: "approved" },
        error: null,
      });
      const accountsBuilder = createPostgrestThenable({
        data: { id: DOC_ID },
        error: null,
      });
      const membersBuilder = createPostgrestThenable({
        data: null,
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "agency_corporate_travel_capability") return capabilityBuilder;
        if (table === "corporate_travel_accounts") return accountsBuilder;
        if (table === "corporate_travel_members") return membersBuilder;
        return createPostgrestThenable({ data: null, error: null });
      });

      const res = await requestCompanyAgencyLink({
        data: {
          companyId: STORE_A,
          agencyId: STORE_B,
        },
      });

      expect(res).toEqual({ success: true, accountId: DOC_ID });
      expect(accountsBuilder.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          company_id: STORE_A,
          agency_id: STORE_B,
          status: "pending",
        }),
        { onConflict: "company_id,agency_id" },
      );
      expect(membersBuilder.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          account_id: DOC_ID,
          profile_id: USER_1,
          role: "TRAVEL_ADMIN",
        }),
        { onConflict: "account_id,profile_id" },
      );
    });
  });

  describe("session.ts — getOrCreateGuestSession", () => {
    it("positivo: gera UUID válido e grava cookie quando requisição não possui waesy_guest_session", () => {
      mockRequestCookieHeader = "";
      mockResponseHeaders = new Headers();

      const session = getOrCreateGuestSession();

      expect(session).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      const setCookie = mockResponseHeaders.get("Set-Cookie") || "";
      expect(setCookie).toContain(`${GUEST_SESSION_COOKIE}=${session}`);
    });

    it("positivo: reutiliza cookie existente sem emitir novo Set-Cookie", () => {
      mockRequestCookieHeader = `${GUEST_SESSION_COOKIE}=existing-guest-token`;
      mockResponseHeaders = new Headers();

      const session = getOrCreateGuestSession();

      expect(session).toBe("existing-guest-token");
      expect(mockResponseHeaders.get("Set-Cookie")).toBeNull();
    });
  });

  describe("store-knowledge.functions — upsertStoreKnowledgeDocumentFn", () => {
    it("positivo/negativo: valida limites de título/conteúdo e retorna metadata_json serializável", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_1,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockGenerateBatchEmbeddings.mockResolvedValue({
        embeddings: [[0.1, 0.2, 0.3]],
        provider: "mock-embed",
      });

      const insertedRow = {
        id: DOC_ID,
        store_id: STORE_A,
        title: "Política de Cancelamento",
        source_type: "policy",
        source_ref: null,
        status: "ready",
        version: 1,
        metadata_json: {
          raw_preview: "Cancelamentos gratuitos até 7 dias antes do embarque.",
          char_length: 55,
          chunk_count: 1,
          embedding_provider: "mock-embed",
        },
        created_at: "2026-12-09T10:00:00Z",
        updated_at: "2026-12-09T10:00:00Z",
      };

      mockFrom.mockImplementation((table: string) => {
        if (table === "store_knowledge_documents") {
          return createPostgrestThenable({ data: insertedRow, error: null });
        }
        if (table === "store_knowledge_chunks") {
          return createPostgrestThenable({ data: null, error: null });
        }
        return createPostgrestThenable({ data: null, error: null });
      });

      // Negativo: título curto e conteúdo curto devem ser rejeitados pelo validador Zod
      await expect(
        upsertStoreKnowledgeDocumentFn({
          data: { storeId: STORE_A, title: "A", content: "curto" },
        }),
      ).rejects.toThrow();

      // Positivo: documento válido retorna DTO com metadata_json JSON-serializável
      const saved = await upsertStoreKnowledgeDocumentFn({
        data: {
          storeId: STORE_A,
          title: "Política de Cancelamento",
          source_type: "policy",
          content: "Cancelamentos gratuitos até 7 dias antes do embarque.",
        },
      });

      expect(saved.id).toBe(DOC_ID);
      expect(saved.status).toBe("ready");
      expect(saved.metadata_json).toEqual(
        expect.objectContaining({
          chunk_count: 1,
          embedding_provider: "mock-embed",
        }),
      );
      expect(() => JSON.stringify(saved)).not.toThrow();
    });
  });

  describe("M2-REQ-4 — Guardas verticais e de governança nas rotas isImmersiveEditor", () => {
    it("impõe hasStore, isBlockedByMasterGovernance, checkStoreVerticalAccess e globalDisabledSet antes de renderizar <Outlet /> em isImmersiveEditor", () => {
      const workspaceLayoutSrc = readFileSync(
        resolve(process.cwd(), "src/routes/workspace.tsx"),
        "utf8",
      );

      const hasStoreIdx = workspaceLayoutSrc.indexOf("if (!hasStore)");
      const masterGovIdx = workspaceLayoutSrc.indexOf("if (isBlockedByMasterGovernance)");
      const immersiveIdx = workspaceLayoutSrc.indexOf("if (isImmersiveEditor)");

      expect(hasStoreIdx).toBeGreaterThan(-1);
      expect(masterGovIdx).toBeGreaterThan(-1);
      expect(immersiveIdx).toBeGreaterThan(-1);
      expect(hasStoreIdx).toBeLessThan(immersiveIdx);
      expect(masterGovIdx).toBeLessThan(immersiveIdx);

      // Dentro do bloco isImmersiveEditor, checkStoreVerticalAccess e globalDisabledSet devem preceder <Outlet />
      const immersiveBlock = workspaceLayoutSrc.slice(immersiveIdx);
      const verticalCheckIdx = immersiveBlock.indexOf("checkStoreVerticalAccess(");
      const verticalBlockedIdx = immersiveBlock.indexOf("if (!verticalAccess.allowed)");
      const globalDisabledIdx = immersiveBlock.indexOf("globalDisabledSet");
      const disabledDenyIdx = immersiveBlock.indexOf(
        "immersiveModuleCandidates.some((key) => globalDisabledSet.has(key))",
      );
      const outletIdx = immersiveBlock.indexOf("<Outlet />");

      expect(verticalCheckIdx).toBeGreaterThan(-1);
      expect(verticalBlockedIdx).toBeGreaterThan(verticalCheckIdx);
      expect(globalDisabledIdx).toBeGreaterThan(verticalBlockedIdx);
      expect(disabledDenyIdx).toBeGreaterThan(globalDisabledIdx);
      expect(outletIdx).toBeGreaterThan(disabledDenyIdx);
    });

    it("checkStoreVerticalAccess aplica isolamento estrito (positivo e negativo) para todas as 4 rotas imersivas anteriormente desprotegidas", () => {
      const retailFreeStore = {
        id: STORE_A,
        niche: "retail",
        subscription_tier: "free",
        vertical_sku: "waesy_retail_commerce",
      };
      const retailStore = {
        id: STORE_A,
        niche: "retail",
        subscription_tier: "vertical_standalone",
        vertical_sku: "waesy_retail_commerce",
      };
      const tourismStore = {
        id: STORE_B,
        niche: "tourism",
        subscription_tier: "vertical_standalone",
        vertical_sku: "waesy_tourism_pro",
      };
      const talkStore = {
        id: STORE_B,
        niche: "talk",
        subscription_tier: "vertical_standalone",
        vertical_sku: "waesy_talk",
      };
      const proAllInOneStore = {
        id: STORE_B,
        subscription_tier: "pro",
        vertical_sku: "waesy_bundle_pro",
      };
      const gastronomyStore = {
        id: STORE_B,
        niche: "gastronomy",
        subscription_tier: "vertical_standalone",
        vertical_sku: "waesy_gastro_delivery",
      };

      // 1. /workspace/turismo/propostas/prop-1
      const propRetail = checkStoreVerticalAccess(retailFreeStore, {
        pathname: "/workspace/turismo/propostas/prop-1",
      });
      expect(propRetail.allowed).toBe(false);
      expect(propRetail.targetVertical).toBe("tourism");

      const propTourism = checkStoreVerticalAccess(tourismStore, {
        pathname: "/workspace/turismo/propostas/prop-1",
      });
      expect(propTourism.allowed).toBe(true);

      const propAdmin = checkStoreVerticalAccess(retailFreeStore, {
        pathname: "/workspace/turismo/propostas/prop-1",
        isPlatformAdmin: true,
      });
      expect(propAdmin.allowed).toBe(true);

      // 2. /workspace/turismo/vouchers/vouch-1
      const voucherRetail = checkStoreVerticalAccess(retailStore, {
        pathname: "/workspace/turismo/vouchers/vouch-1",
      });
      expect(voucherRetail.allowed).toBe(false);
      expect(voucherRetail.targetVertical).toBe("tourism");

      const voucherTourism = checkStoreVerticalAccess(tourismStore, {
        pathname: "/workspace/turismo/vouchers/vouch-1",
      });
      expect(voucherTourism.allowed).toBe(true);

      // 3. /workspace/atendimento/chat
      const chatRetailFree = checkStoreVerticalAccess(retailFreeStore, {
        pathname: "/workspace/atendimento/chat",
      });
      expect(chatRetailFree.allowed).toBe(false);
      expect(chatRetailFree.targetVertical).toBe("talk");

      const chatTalk = checkStoreVerticalAccess(talkStore, {
        pathname: "/workspace/atendimento/chat",
      });
      expect(chatTalk.allowed).toBe(true);

      const chatPro = checkStoreVerticalAccess(proAllInOneStore, {
        pathname: "/workspace/atendimento/chat",
      });
      expect(chatPro.allowed).toBe(true);

      // 4. /workspace/estoque (exclusivo retail/gastronomy)
      const pdvTourism = checkStoreVerticalAccess(tourismStore, {
        pathname: "/workspace/estoque",
      });
      expect(pdvTourism.allowed).toBe(false);
      expect(pdvTourism.targetVertical).toBe("retail");

      const pdvRetail = checkStoreVerticalAccess(retailStore, {
        pathname: "/workspace/estoque",
      });
      expect(pdvRetail.allowed).toBe(true);

      const pdvGastro = checkStoreVerticalAccess(gastronomyStore, {
        pathname: "/workspace/estoque",
      });
      expect(pdvGastro.allowed).toBe(true);
    });

    it("não permite bypass de isolamento vertical via host (painel.waesy.com.br, pro.waesy.com.br, turis.waesy.com.br) quando pathname exige outra vertical", () => {
      const retailFreeStore = {
        id: STORE_A,
        niche: "retail",
        subscription_tier: "free",
        vertical_sku: "waesy_retail_commerce",
      };
      const tourismStore = {
        id: STORE_B,
        niche: "tourism",
        subscription_tier: "vertical_standalone",
        vertical_sku: "waesy_tourism_pro",
      };

      const propOnPainelHost = checkStoreVerticalAccess(retailFreeStore, {
        host: "painel.waesy.com.br",
        pathname: "/workspace/turismo/propostas/123",
        isPlatformAdmin: false,
      });
      expect(propOnPainelHost.allowed).toBe(false);
      expect(propOnPainelHost.targetVertical).toBe("tourism");

      const chatOnProHost = checkStoreVerticalAccess(retailFreeStore, {
        host: "pro.waesy.com.br",
        pathname: "/workspace/atendimento/chat",
        isPlatformAdmin: false,
      });
      expect(chatOnProHost.allowed).toBe(false);
      expect(chatOnProHost.targetVertical).toBe("talk");

      const pdvOnTurisHost = checkStoreVerticalAccess(tourismStore, {
        host: "turis.waesy.com.br",
        pathname: "/workspace/estoque",
        isPlatformAdmin: false,
      });
      expect(pdvOnTurisHost.allowed).toBe(false);
      expect(pdvOnTurisHost.targetVertical).toBe("retail");
    });

    it("bloqueia acesso a /workspace/pdv quando loja é undefined / memberships está vazio (sem plano ativo)", () => {
      const noStorePdv = checkStoreVerticalAccess(undefined, {
        pathname: "/workspace/pdv",
        isPlatformAdmin: false,
      });
      expect(noStorePdv.allowed).toBe(false);

      const emptyMembershipsSession = checkSessionVerticalAccess(
        { id: USER_1, role: "owner", store_id: null, memberships: [] },
        { pathname: "/workspace/pdv" },
      );
      expect(emptyMembershipsSession.allowed).toBe(false);
    });
  });

  describe("whatsapp-provider-webhook — normalização case-insensitive de JIDs @lid/@broadcast", () => {
    it("retorna phone null para JID @LID em maiúsculas sem vazar dígitos sintéticos no fallback", () => {
      const msg = normalizeUnofficialIncomingMessage(
        "evolution_api",
        { event: "messages.upsert", timestamp: 1709550600 },
        {
          key: { remoteJid: "988271625@LID", fromMe: false, id: "evo-lid-upper" },
          message: { conversation: "oi" },
        },
      );
      expect(msg?.phone).toBeNull();
    });
  });
});
