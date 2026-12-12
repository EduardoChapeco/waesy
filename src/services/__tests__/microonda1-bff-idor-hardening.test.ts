import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });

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

const STORE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STORE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_1 = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";
const USER_3 = "33333333-3333-4333-8333-333333333333";
const ID_1 = "44444444-4444-4444-8444-444444444444";
const ID_2 = "55555555-5555-4555-8555-555555555555";
const ID_3 = "66666666-6666-4666-8666-666666666666";

const mockGetServerIdentity = vi.fn();
const mockRequirePlatformAdmin = vi.fn();
const mockRequireOwner = vi.fn();
const mockRequireManager = vi.fn();
const mockRequireFinance = vi.fn();
const mockRequireAdmin = vi.fn();
const mockRequireStaff = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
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
    requirePlatformAdmin: (...args: unknown[]) => mockRequirePlatformAdmin(...args),
    requireOwner: (...args: unknown[]) => mockRequireOwner(...args),
    requireManager: (...args: unknown[]) => mockRequireManager(...args),
    requireFinance: (...args: unknown[]) => mockRequireFinance(...args),
    requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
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
    in: vi.fn(() => obj),
    or: vi.fn(() => obj),
    lt: vi.fn(() => obj),
    not: vi.fn(() => obj),
    is: vi.fn(() => obj),
    order: vi.fn(() => obj),
    limit: vi.fn(() => obj),
    single: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: (v: any) => void) => resolve(result),
  };
  return obj;
}

describe("Micro-Onda 1.1 — BFF Multi-Tenant IDOR, Zero-Auth & Privilege Hardening", () => {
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
    mockRequirePlatformAdmin.mockRejectedValue(new Error("Acesso negado: platform_admin obrigatório."));
    mockRequireOwner.mockResolvedValue({
      id: USER_2,
      role: "owner",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "owner" }],
      isPlatformAdmin: false,
    });
    mockRequireManager.mockResolvedValue({
      id: USER_2,
      role: "manager",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "manager" }],
      isPlatformAdmin: false,
    });
    mockRequireAdmin.mockResolvedValue({
      id: USER_2,
      role: "admin",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "admin" }],
      isPlatformAdmin: false,
    });
    mockRequireStaff.mockResolvedValue({
      id: USER_2,
      role: "seller",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "seller" }],
      isPlatformAdmin: false,
    });
  });

  it("travel-commission: bloqueia escalada de regra global por owner de loja", async () => {
    const { saveTravelCommissionRule } = await import("@/services/travel-commission.functions");
    await expect(
      saveTravelCommissionRule({
        data: {
          scope: "global",
          name: "Global Hijack",
          basis: "gross",
          ratePercent: 50,
        },
      }),
    ).rejects.toThrow();
  });

  it("travel-commission: bloqueia manager da Loja B de sobrescrever regra da Loja A por ID", async () => {
    const { saveTravelCommissionRule } = await import("@/services/travel-commission.functions");
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: ID_1, store_id: STORE_A, scope: "store" }, error: null }));

    await expect(
      saveTravelCommissionRule({
        data: {
          id: ID_1,
          scope: "store",
          name: "IDOR Overwrite",
          basis: "gross",
          ratePercent: 99,
        },
      }),
    ).rejects.toThrow();
  });

  it("carona: bloqueia usuário não participante em sendCaronaChatMessage", async () => {
    const { sendCaronaChatMessage } = await import("@/services/carona.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: USER_3,
      role: "customer",
      store_id: null,
      memberships: [],
      isPlatformAdmin: false,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "carona_segment_bookings") {
        return chainWithResult({
          data: {
            id: ID_1,
            ride_id: ID_2,
            passenger_id: USER_1,
            chat_messages: [],
            agreed_price_cents: 5000,
            status: "confirmed",
          },
          error: null,
        });
      }
      if (table === "carona_rides") {
        return chainWithResult({ data: { id: ID_2, driver_id: USER_2 }, error: null });
      }
      return chainWithResult({ data: null, error: null });
    });

    await expect(
      sendCaronaChatMessage({
        data: { bookingId: ID_1, message: "hacked", proposedPriceCents: 100 },
      }),
    ).rejects.toThrow();
  });

  it("fipe: bloqueia cacheFipeVehicle sem autenticação", async () => {
    const { cacheFipeVehicle } = await import("@/services/fipe.functions");
    await expect(
      cacheFipeVehicle({
        data: {
          fipeCode: "001001-1",
          brand: "Fiat",
          model: "Uno",
          modelYear: 2020,
          priceCents: 3000000,
        },
      }),
    ).rejects.toThrow();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("events: bloqueia saveEventTicketBatch e saveEventTicketAffiliate anônimos ou de outro tenant", async () => {
    const { saveEventTicketBatch, saveEventTicketAffiliate } = await import("@/services/events.functions");
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: ID_1, store_id: STORE_A }, error: null }));

    await expect(
      saveEventTicketBatch({
        data: {
          eventId: ID_1,
          batchName: "Lote Grátis Hack",
          priceCents: 0,
          quantityAvailable: 999,
        },
      }),
    ).rejects.toThrow();

    await expect(
      saveEventTicketAffiliate({
        data: {
          eventId: ID_1,
          promoterProfileId: USER_2,
          code: "FREE100",
          commissionPercent: 100,
        },
      }),
    ).rejects.toThrow();
  });

  it("service-packages: bloqueia savePackageCommission e savePackageRecurrence anônimos ou de outro tenant", async () => {
    const { savePackageCommission, savePackageRecurrence } = await import("@/services/service-packages.functions");
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: ID_1, store_id: STORE_A }, error: null }));

    await expect(
      savePackageCommission({
        data: {
          packageId: ID_1,
          professionalId: USER_2,
          commissionPercent: 100,
        },
      }),
    ).rejects.toThrow();

    await expect(
      savePackageRecurrence({
        data: {
          customerPassId: ID_2,
          packageId: ID_1,
          customerId: USER_1,
          storeId: STORE_A,
          nextBillingDate: "2027-01-01",
        },
      }),
    ).rejects.toThrow();
  });

  it("mining: bloqueia updateMinedProductFn e deleteMinedProductFn para gerente de loja (exige platform_admin)", async () => {
    const { updateMinedProductFn, deleteMinedProductFn } = await import("@/services/mining.functions");
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: ID_1 }, error: null }));

    await expect(
      updateMinedProductFn({ data: { id: ID_1, title: "Tampered" } }),
    ).rejects.toThrow();

    await expect(
      deleteMinedProductFn({ data: { id: ID_1 } }),
    ).rejects.toThrow();
  });

  it("news: bloqueia reviewPressAccreditation para role='admin' de loja sem platform_admin", async () => {
    const { reviewPressAccreditation } = await import("@/services/news.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: USER_2,
      role: "admin",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "admin" }],
      isPlatformAdmin: false,
    });
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: STORE_B }, error: null }));

    await expect(
      reviewPressAccreditation({ data: { storeId: STORE_B, status: "approved" } }),
    ).rejects.toThrow();
  });

  it("mobility: bloqueia não-motorista em recordArrivalAndStartTimer, cancelByCustomerNoShow e updateCourierDeliveryStatus", async () => {
    const {
      recordArrivalAndStartTimer,
      cancelByCustomerNoShow,
      updateCourierDeliveryStatus,
    } = await import("@/services/mobility.functions");

    mockGetServerIdentity.mockResolvedValue({
      id: USER_3,
      role: "customer",
      store_id: null,
      memberships: [],
      isPlatformAdmin: false,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "mobility_requests") {
        return chainWithResult({
          data: {
            id: ID_1,
            customer_id: USER_1,
            courier_profile_id: ID_2,
            status: "accepted",
            estimated_price_cents: 2500,
          },
          error: null,
        });
      }
      if (table === "courier_profiles") {
        return chainWithResult({ data: null, error: null });
      }
      if (table === "orders") {
        return chainWithResult({
          data: { id: ID_3, store_id: STORE_A, driver_id: ID_2, courier_profile_id: ID_2, status: "shipped" },
          error: null,
        });
      }
      return chainWithResult({ data: null, error: null });
    });

    await expect(recordArrivalAndStartTimer({ data: { requestId: ID_1 } })).rejects.toThrow();
    await expect(cancelByCustomerNoShow({ data: { requestId: ID_1 } })).rejects.toThrow();
    await expect(updateCourierDeliveryStatus({ data: { orderId: ID_3, status: "delivered" } })).rejects.toThrow();
  });

  it("waesy-go: bloqueia recordCourierArrival anônimo com courierId forjado sem token nem sessão", async () => {
    const { recordCourierArrival } = await import("@/services/waesy-go.functions");
    mockRpc.mockResolvedValue({ data: { success: true }, error: null });

    await expect(
      recordCourierArrival({
        data: { orderId: ID_1, courierId: USER_2 },
      }),
    ).rejects.toThrow();
  });

  it("quotes: bloqueia approveQuote cross-tenant (Loja B aprovando orçamento da Loja A)", async () => {
    const { approveQuote } = await import("@/services/quotes.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: USER_2,
      role: "manager",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "manager" }],
      isPlatformAdmin: false,
    });
    mockFrom.mockImplementation(() => chainWithResult({ data: { id: ID_1, store_id: STORE_A }, error: null }));
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });

    await expect(approveQuote({ data: { quote_id: ID_1 } })).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("hr: bloqueia acknowledgeCompanyDocumentRead anônimo ou forjando outro employeeId", async () => {
    const { acknowledgeCompanyDocumentRead } = await import("@/services/hr.functions");
    await expect(
      acknowledgeCompanyDocumentRead({ data: { documentId: ID_1, employeeId: USER_1 } }),
    ).rejects.toThrow();
  });

  it("curadoria: bloqueia submitAuditReview por auditor que não pertence à missão", async () => {
    const { submitAuditReview } = await import("@/services/curadoria.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: USER_2,
      role: "customer",
      store_id: null,
      memberships: [],
      isPlatformAdmin: false,
    });
    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          order: () =>
            Promise.resolve({
              data: [
                {
                  id: ID_1,
                  user_id: USER_1,
                  payload_snapshot: { id: ID_1, auditor_user_id: USER_1, status: "delivered" },
                },
              ],
              error: null,
            }),
        }),
      }),
      update: () => chainWithResult({ data: null, error: null }),
    }));

    await expect(
      submitAuditReview({
        data: {
          audit_id: ID_1,
          rating_overall: 1,
          rating_packaging: 1,
          rating_temperature: 1,
          rating_punctuality: 1,
          review_text: "Sabotage attempt from outsider user",
        },
      }),
    ).rejects.toThrow();
  });

  it("travel-pax-anamnesis: bloqueia homologatePaxDocumentsByAgent cross-tenant", async () => {
    const { homologatePaxDocumentsByAgent } = await import("@/services/travel-pax-anamnesis.functions");
    mockFrom.mockImplementation((table: string) => {
      if (table === "corporate_travelers") {
        return chainWithResult({
          data: {
            id: ID_1,
            full_name: "Pax A",
            metadata: { document_status: "draft" },
            company_id: ID_2,
          },
          error: null,
        });
      }
      if (table === "corporate_travel_accounts") {
        return chainWithResult({
          data: { id: ID_2, agency_id: STORE_A, company_id: STORE_A },
          error: null,
        });
      }
      return chainWithResult({ data: null, error: null });
    });

    await expect(
      homologatePaxDocumentsByAgent({
        data: {
          paxId: ID_1,
          tripId: ID_3,
          documentStatus: "locked_immutable",
        },
      }),
    ).rejects.toThrow();
  });

  it("unified-listing: bloqueia moderateListingAction e autoExpireClassifiedsJobAction sem platform_admin", async () => {
    const { moderateListingAction, autoExpireClassifiedsJobAction } = await import("@/services/unified-listing.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: USER_2,
      role: "owner",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "owner" }],
      isPlatformAdmin: false,
    });

    await expect(
      moderateListingAction({
        data: {
          listing_id: ID_1,
          action: "reject",
          reason: "Unauthorized ban",
        },
      }),
    ).rejects.toThrow();

    await expect(autoExpireClassifiedsJobAction()).rejects.toThrow();
  });

  it("security: bloqueia generateTransactionCertificate sem sessão autenticada nem guest session", async () => {
    const { generateTransactionCertificate } = await import("@/services/security.functions");
    await expect(
      generateTransactionCertificate({
        data: {
          entityType: "order",
          entityId: ID_1,
          payloadSnapshot: { tampered: true },
          deviceFingerprint: "anon-bot",
        },
      }),
    ).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("caminho positivo: permite operações legítimas quando tenant/participante/role são autorizados", async () => {
    const { saveTravelCommissionRule } = await import("@/services/travel-commission.functions");
    const { saveEventTicketBatch } = await import("@/services/events.functions");
    const { approveQuote } = await import("@/services/quotes.functions");
    const { reviewPressAccreditation } = await import("@/services/news.functions");
    const { sendCaronaChatMessage } = await import("@/services/carona.functions");

    // 1. Travel commission update dentro da própria Loja B
    mockFrom.mockImplementation((table: string) => {
      if (table === "travel_commission_rules") {
        return chainWithResult({ data: { id: ID_1, store_id: STORE_B, scope: "store" }, error: null });
      }
      if (table === "travel_commission_audit") {
        return chainWithResult({ data: { id: ID_2 }, error: null });
      }
      if (table === "events") {
        return chainWithResult({ data: { id: ID_1, store_id: STORE_B }, error: null });
      }
      if (table === "event_ticket_batches") {
        return chainWithResult({ data: { id: ID_2, event_id: ID_1, price_cents: 5000 }, error: null });
      }
      if (table === "quotes") {
        return chainWithResult({ data: { id: ID_1, store_id: STORE_B, lead_id: null, guest_phone: null }, error: null });
      }
      if (table === "stores") {
        return chainWithResult({ data: { id: STORE_B, is_press_consortium: true }, error: null });
      }
      if (table === "carona_segment_bookings") {
        return chainWithResult({
          data: {
            id: ID_1,
            ride_id: ID_2,
            passenger_id: USER_1,
            chat_messages: [],
            agreed_price_cents: 5000,
            status: "confirmed",
          },
          error: null,
        });
      }
      if (table === "carona_rides") {
        return chainWithResult({ data: { id: ID_2, driver_id: USER_2 }, error: null });
      }
      return chainWithResult({ data: null, error: null });
    });

    const rule = await saveTravelCommissionRule({
      data: { id: ID_1, scope: "store", name: "Comissão Loja B", basis: "gross", ratePercent: 10 },
    });
    expect((rule as any).store_id).toBe(STORE_B);

    mockGetServerIdentity.mockResolvedValue({
      id: USER_2,
      role: "owner",
      store_id: STORE_B,
      memberships: [{ store_id: STORE_B, role: "owner" }],
      isPlatformAdmin: false,
    });
    const batch = await saveEventTicketBatch({
      data: { eventId: ID_1, batchName: "Lote 1", priceCents: 5000, quantityAvailable: 50 },
    });
    expect((batch as any).price_cents).toBe(5000);

    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    const approved = await approveQuote({ data: { quote_id: ID_1 } });
    expect(approved).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith("approve_quote", { p_quote_id: ID_1 });

    mockRequirePlatformAdmin.mockResolvedValueOnce({
      id: USER_1,
      role: "platform_admin",
      store_id: null,
      memberships: [],
      isPlatformAdmin: true,
    });
    const press = await reviewPressAccreditation({ data: { storeId: STORE_B, status: "approved" } });
    expect((press as any).is_press_consortium).toBe(true);

    // 5. Carona chat com participante legítimo (passageiro USER_1) enviando proposta não envia agreed_price_cents no patch
    const bookingUpdateSpy = vi.fn(() => chainWithResult({
      data: {
        id: ID_1,
        ride_id: ID_2,
        passenger_id: USER_1,
        chat_messages: [],
        agreed_price_cents: 5000,
        status: "confirmed",
      },
      error: null,
    }));
    mockFrom.mockImplementation((table: string) => {
      if (table === "carona_segment_bookings") {
        return {
          select: () =>
            chainWithResult({
              data: {
                id: ID_1,
                ride_id: ID_2,
                passenger_id: USER_1,
                chat_messages: [],
                agreed_price_cents: 5000,
                status: "confirmed",
              },
              error: null,
            }),
          update: bookingUpdateSpy,
        };
      }
      if (table === "carona_rides") {
        return chainWithResult({ data: { id: ID_2, driver_id: USER_2 }, error: null });
      }
      return chainWithResult({ data: null, error: null });
    });

    mockGetServerIdentity.mockResolvedValue({
      id: USER_1,
      role: "customer",
      store_id: null,
      memberships: [],
      isPlatformAdmin: false,
    });
    const chatRes = await sendCaronaChatMessage({
      data: { bookingId: ID_1, message: "Chego às 14h", proposedPriceCents: 3500 },
    });
    expect(chatRes.success).toBe(true);
    expect(bookingUpdateSpy).toHaveBeenCalledTimes(1);
    const sentPatch = bookingUpdateSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(sentPatch.proposed_price_cents).toBe(3500);
    expect(sentPatch.agreed_price_cents).toBeUndefined();
  });
});
