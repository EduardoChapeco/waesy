import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const raw = args && typeof args === "object" && "data" in args ? args.data : args;
        const validated = schema && typeof schema.parse === "function" ? schema.parse(raw) : raw;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn(args || {}),
  }),
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => null,
}));

vi.mock("@/lib/rate-limiter", () => ({
  extractClientIp: () => "127.0.0.1",
  enforceRateLimit: vi.fn(async () => true),
}));

vi.mock("@/lib/tenant.server", () => ({
  resolveTenantStoreId: vi.fn(async () => STORE_A),
}));

const STORE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const AGENCY_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ID_1 = "44444444-4444-4444-8444-444444444444";

const mockGetServerIdentity = vi.fn();
const mockRequireStaff = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockStorageFrom = vi.fn();

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    storage: {
      from: (...args: unknown[]) => mockStorageFrom(...args),
    },
  }),
  getAnonServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
    requireStaff: (...args: unknown[]) => mockRequireStaff(...args),
  };
});

function chainWithResult(result: { data?: any; error?: any }) {
  const obj: any = {
    select: vi.fn(() => obj),
    insert: vi.fn(() => obj),
    update: vi.fn(() => obj),
    upsert: vi.fn(() => obj),
    delete: vi.fn(() => obj),
    eq: vi.fn(() => obj),
    neq: vi.fn(() => obj),
    gt: vi.fn(() => obj),
    in: vi.fn(() => obj),
    or: vi.fn(() => obj),
    order: vi.fn(() => obj),
    limit: vi.fn(() => obj),
    single: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: (v: any) => void) => resolve(result),
  };
  return obj;
}

import { uploadCopilotMultimodalAttachment } from "../ai-conversations.functions";
import {
  getAgencyCorporateCapability,
  getCompanyCorporateAccount,
  listCorporateMembers,
  listCompanyTravelers,
  listTravelerDocuments,
  listCompanyTravelProjects,
  getTravelProjectDetail,
  getCompanyTravelPolicy,
  listTravelerTicketCredits,
  getCorporateCreditProfile,
  listCorporateInvoices,
  listReconciliationCases,
  listCompanyApprovalRequests,
  listCompanyCorporateTrips,
  listCompanyAirCredits,
  listCorporateInvoiceItems,
  listCorporateContracts,
  listCorporateTravelBudgets,
  listCorporateTravelAdvances,
  listCorporateTravelExpenses,
} from "../corporate-travel.functions";
import {
  listWorkspaceSubscriptionPlans,
  listWorkspaceSubscribers,
} from "../magazine.functions";
import { listMarketplaceQuestions } from "../marketplace-hub.functions";
import { listStorePublicSponsors } from "../news.functions";
import { getPublicPaymentMethods } from "../payment.functions";

describe("Micro-Onda 3.1 — Fail-Loud BFF, Copilot Storage Privacy & Corporate Travel Tenant Auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerIdentity.mockResolvedValue({
      id: null,
      role: "guest",
      store_id: null,
      memberships: [],
      isPlatformAdmin: false,
      isMaster: false,
    });
    mockRequireStaff.mockResolvedValue({
      id: USER_B,
      role: "owner",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "owner" }],
      isPlatformAdmin: false,
      isMaster: false,
    });
    mockFrom.mockImplementation(() => chainWithResult({ data: [], error: null }));
  });

  describe("1. uploadCopilotMultimodalAttachment (private bucket guarantees)", () => {
    const samplePdfB64 = Buffer.from("%PDF-1.4\nhello", "utf8").toString("base64");

    it("rejeita upload quando não há usuário autenticado", async () => {
      const uploadSpy = vi.fn().mockResolvedValue({ error: null });
      mockStorageFrom.mockImplementation(() => ({
        upload: uploadSpy,
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: "https://signed/ok" }, error: null }),
      }));
      await expect(
        uploadCopilotMultimodalAttachment({
          data: {
            fileName: "contrato.pdf",
            fileType: "application/pdf",
            base64Data: samplePdfB64,
            tenantId: STORE_A,
          },
        }),
      ).rejects.toThrow(/Autentica/i);
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it("NÃO faz fallback para bucket público store-assets quando upload privado em copilot-uploads falha", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      const visitedBuckets: string[] = [];
      mockStorageFrom.mockImplementation((bucket: string) => {
        visitedBuckets.push(bucket);
        if (bucket === "copilot-uploads") {
          return {
            upload: vi.fn().mockResolvedValue({ error: { message: "bucket quota exceeded" } }),
            createSignedUrl: vi.fn(),
            getPublicUrl: vi.fn(),
          };
        }
        return {
          upload: vi.fn().mockResolvedValue({ error: null }),
          getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: "https://public.leak/file.pdf" } }),
        };
      });

      await expect(
        uploadCopilotMultimodalAttachment({
          data: {
            fileName: "relatorio-sigiloso.pdf",
            fileType: "application/pdf",
            base64Data: samplePdfB64,
            tenantId: STORE_A,
          },
        }),
      ).rejects.toThrow();

      expect(visitedBuckets).toEqual(["copilot-uploads"]);
      expect(visitedBuckets).not.toContain("store-assets");
    });

    it("NÃO faz fallback para getPublicUrl em copilot-uploads quando createSignedUrl falha", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      const getPublicUrlMock = vi.fn().mockReturnValue({ data: { publicUrl: "https://broken.public/url" } });
      mockStorageFrom.mockImplementation(() => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: { message: "signing failed" } }),
        getPublicUrl: getPublicUrlMock,
      }));

      await expect(
        uploadCopilotMultimodalAttachment({
          data: {
            fileName: "anexo.csv",
            fileType: "text/csv",
            base64Data: Buffer.from("a,b\n1,2", "utf8").toString("base64"),
            tenantId: STORE_A,
          },
        }),
      ).rejects.toThrow();

      expect(getPublicUrlMock).not.toHaveBeenCalled();
    });

    it("retorna signedUrl válida e isola prefixo do tenant autenticado sem aceitar tenantId de terceiro", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_B,
        role: "owner",
        store_id: STORE_B,
        memberships: [{ store_id: STORE_B, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockStorageFrom.mockImplementation((bucket: string) => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        createSignedUrl: vi
          .fn()
          .mockResolvedValue({ data: { signedUrl: `https://signed.supabase.co/${bucket}/ok?token=123` }, error: null }),
      }));

      const res = await uploadCopilotMultimodalAttachment({
        data: {
          fileName: "nota.txt",
          fileType: "text/plain",
          base64Data: Buffer.from("dados", "utf8").toString("base64"),
          tenantId: STORE_A,
        },
      });

      expect(res.url).toContain("token=123");
      expect(res.storagePath.startsWith(`tenants/${STORE_B}/`)).toBe(true);
    });
  });

  describe("2. corporate-travel.functions.ts (Zero-Auth, IDOR & Fail-Loud)", () => {
    it("bloqueia chamadas não autenticadas em todos os getters corporativos", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "traveler_profiles") {
          return chainWithResult({ data: { id: ID_1, company_id: STORE_A, profile_id: USER_A }, error: null });
        }
        if (table === "corporate_travel_accounts") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "travel_projects") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "corporate_invoices") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        return chainWithResult({ data: [], error: null });
      });

      await expect(getAgencyCorporateCapability({ data: { storeId: AGENCY_A } })).rejects.toThrow();
      await expect(getCompanyCorporateAccount({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateMembers({ data: { accountId: ID_1 } })).rejects.toThrow();
      await expect(listCompanyTravelers({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listTravelerDocuments({ data: { travelerId: ID_1 } })).rejects.toThrow();
      await expect(listCompanyTravelProjects({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(getTravelProjectDetail({ data: { projectId: ID_1 } })).rejects.toThrow();
      await expect(getCompanyTravelPolicy({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listTravelerTicketCredits({ data: { travelerId: ID_1 } })).rejects.toThrow();
      await expect(getCorporateCreditProfile({ data: { companyId: STORE_A, agencyId: AGENCY_A } })).rejects.toThrow();
      await expect(listCorporateInvoices({ data: {} })).rejects.toThrow();
      await expect(listCompanyApprovalRequests({ data: { companyId: STORE_A, status: "all" } })).rejects.toThrow();
      await expect(listCompanyCorporateTrips({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCompanyAirCredits({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateInvoiceItems({ data: { invoiceId: ID_1 } })).rejects.toThrow();
    });

    it("bloqueia IDOR cross-tenant quando usuário autenticado de STORE_B tenta ler dados de STORE_A/AGENCY_A", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_B,
        role: "owner",
        store_id: STORE_B,
        memberships: [{ store_id: STORE_B, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "traveler_profiles") {
          return chainWithResult({ data: { id: ID_1, company_id: STORE_A, profile_id: USER_A }, error: null });
        }
        if (table === "corporate_travel_accounts") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "travel_projects") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "corporate_invoices") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        return chainWithResult({ data: null, error: null });
      });

      await expect(listTravelerDocuments({ data: { travelerId: ID_1 } })).rejects.toThrow(/Acesso negado|negado/i);
      await expect(listCompanyTravelers({ data: { companyId: STORE_A } })).rejects.toThrow(/Acesso negado|negado/i);
      await expect(listCorporateMembers({ data: { accountId: ID_1 } })).rejects.toThrow(/Acesso negado|negado/i);
      await expect(listCorporateInvoices({ data: { companyId: STORE_A } })).rejects.toThrow(/Acesso negado|negado/i);
      await expect(listReconciliationCases({ data: { agencyId: AGENCY_A } })).rejects.toThrow(/negado|permiss/i);
      await expect(
        getCorporateCreditProfile({ data: { companyId: STORE_A, agencyId: AGENCY_A } }),
      ).rejects.toThrow(/Acesso negado|negado/i);
      await expect(listCorporateInvoiceItems({ data: { invoiceId: ID_1 } })).rejects.toThrow(/Acesso negado|negado/i);
      await expect(getTravelProjectDetail({ data: { projectId: ID_1 } })).rejects.toThrow(/Acesso negado|negado/i);
    });

    it("propaga erro SQL (fail-loud) ao invés de retornar [] silencioso quando consulta corporativa falha", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });
      mockRequireStaff.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "traveler_profiles") {
          // Simula que listTravelerDocuments já autorizou e a consulta principal em traveler_documents falha
          return chainWithResult({ data: { id: ID_1, company_id: STORE_A, profile_id: USER_A }, error: { message: "db timeout" } });
        }
        if (table === "corporate_invoices") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: { message: "db timeout" } });
        }
        return chainWithResult({ data: null, error: { message: "db timeout" } });
      });

      await expect(getCompanyCorporateAccount({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listReconciliationCases({ data: { agencyId: STORE_A } })).rejects.toThrow();
      await expect(listCompanyApprovalRequests({ data: { companyId: STORE_A, status: "all" } })).rejects.toThrow();
      await expect(listCompanyCorporateTrips({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCompanyAirCredits({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateContracts({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateTravelBudgets({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateTravelAdvances({ data: { companyId: STORE_A } })).rejects.toThrow();
      await expect(listCorporateTravelExpenses({ data: { companyId: STORE_A } })).rejects.toThrow();
    });

    it("permite acesso positivo da agência vinculada (AGENCY_A) aos viajantes e documentos da empresa (STORE_A)", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: AGENCY_A,
        memberships: [{ store_id: AGENCY_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "corporate_travel_accounts") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "traveler_profiles") {
          return chainWithResult({
            data: [{ id: ID_1, company_id: STORE_A, full_name: "Maria Corporativa", profile_id: USER_A }],
            error: null,
          });
        }
        if (table === "traveler_documents") {
          return chainWithResult({
            data: [{ id: "doc-1", traveler_id: ID_1, doc_type: "passport", status: "valid" }],
            error: null,
          });
        }
        return chainWithResult({ data: [], error: null });
      });

      const travelers = await listCompanyTravelers({ data: { companyId: STORE_A } });
      expect(travelers).toHaveLength(1);
      expect(travelers[0].full_name).toBe("Maria Corporativa");

      mockFrom.mockImplementation((table: string) => {
        if (table === "traveler_profiles") {
          return chainWithResult({ data: { id: ID_1, company_id: STORE_A, profile_id: USER_A }, error: null });
        }
        if (table === "corporate_travel_accounts") {
          return chainWithResult({ data: { id: ID_1, agency_id: AGENCY_A, company_id: STORE_A }, error: null });
        }
        if (table === "traveler_documents") {
          return chainWithResult({
            data: [{ id: "doc-1", traveler_id: ID_1, doc_type: "passport", status: "valid" }],
            error: null,
          });
        }
        return chainWithResult({ data: [], error: null });
      });

      const docs = await listTravelerDocuments({ data: { travelerId: ID_1 } });
      expect(docs).toHaveLength(1);
    });
  });

  describe("3. Demais BFFs Fail-Loud (magazine, marketplace-hub, news, payment)", () => {
    it("propaga erro ao invés de retornar [] silencioso em workspace queries e métodos de pagamento", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: USER_A,
        role: "owner",
        store_id: STORE_A,
        memberships: [{ store_id: STORE_A, role: "owner" }],
        isPlatformAdmin: false,
      });

      mockFrom.mockImplementation(() => chainWithResult({ data: null, error: { message: "postgres unavailable" } }));

      await expect(listWorkspaceSubscriptionPlans()).rejects.toThrow();
      await expect(listWorkspaceSubscribers()).rejects.toThrow();
      await expect(listMarketplaceQuestions({ data: { storeId: STORE_A } })).rejects.toThrow();
      await expect(listStorePublicSponsors({ data: { storeId: STORE_A } })).rejects.toThrow();
      await expect(getPublicPaymentMethods({ data: { storeId: STORE_A } })).rejects.toThrow();
    });
  });
});
