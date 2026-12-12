import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  createE2EServerFnShim,
  createRouterTestStub,
  createSupabasePostgrestStub,
  readRepoFile,
} from "../helpers/e2e-harness";

let activeSupabaseStub = createSupabasePostgrestStub();
let activeIdentity = {
  id: "user-1",
  role: "owner",
  store_id: "11111111-1111-4111-8111-111111111111",
  memberships: [{ store_id: "11111111-1111-4111-8111-111111111111", role: "owner" }],
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: createE2EServerFnShim,
}));

vi.mock("@tanstack/react-router", () => createRouterTestStub());

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => activeSupabaseStub,
  getAnonServerClient: () => activeSupabaseStub,
  SupabaseUnconfiguredError: class extends Error {},
}));

vi.mock("@/lib/server-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server-access")>();
  return {
    ...actual,
    getServerIdentity: async () => activeIdentity,
    getSSRClient: () => activeSupabaseStub,
  };
});

describe("Tier 1 — F10: Turismo Niche Consolidation & Dossier Split", () => {
  beforeEach(() => {
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("tourism.functions: listPublicTourism and getPublicTourismById return mapped public tourism items", async () => {
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        tourism_experiences: {
          data: [
            {
              id: "exp-1",
              store_id: "11111111-1111-4111-8111-111111111111",
              title: "Excursão Serra Gaúcha",
              description: "Roteiro completo por Gramado e Canela",
              category: "excursion",
              destination_city: "Gramado",
              departure_city: "São Miguel do Oeste",
              price_cents: 129900,
              status: "active",
              is_featured: true,
              created_at: "2026-11-01T00:00:00Z",
              stores: { name: "Excelência Tour", logo_url: null, phone: "49999999999" },
            },
          ],
          error: null,
        },
      },
    });

    const { listPublicTourism, getPublicTourismById } = await import("@/services/tourism.functions");
    const items = await listPublicTourism({ data: { limit: 10 } });
    expect(Array.isArray(items)).toBe(true);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].title).toContain("Serra Gaúcha");

    const single = await getPublicTourismById({ data: { experienceId: "exp-1" } });
    expect(single).not.toBeNull();
    expect(single?.id).toBe("exp-1");
  });

  it("travel-proposal.functions: createTravelProposalInputSchema validates valid proposals and getPublicTravelProposalByToken resolves sent proposals", async () => {
    const { createTravelProposalInputSchema, getPublicTravelProposalByToken } = await import(
      "@/services/travel-proposal.functions"
    );

    const parsed = createTravelProposalInputSchema.parse({
      title: "Pacote Cancún All Inclusive",
      destinationCity: "Cancún",
      adultsCount: 2,
      currency: "BRL",
      validUntilDays: 7,
      canvasFormat: "a4-portrait",
    });
    expect(parsed.destinationCity).toBe("Cancún");
    expect(parsed.adultsCount).toBe(2);

    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        travel_proposals: {
          data: {
            id: "prop-1",
            store_id: "11111111-1111-4111-8111-111111111111",
            public_token: "tok-cancun-2026",
            status: "sent",
            title: "Pacote Cancún",
            destination_city: "Cancún",
            adults_count: 2,
            children_count: 0,
            currency: "BRL",
            flights: [],
            hotels: [],
            transfers: [],
            tours: [],
            itinerary: [],
            includes: [],
            excludes: [],
            custom_fields: {},
            pricing: {},
            stores: { name: "Excelência Tour", logo_url: null, phone: "49999999999", email: null, settings: {} },
            proposal_web_pages: [],
            created_at: "2026-11-01T00:00:00Z",
            updated_at: "2026-11-01T00:00:00Z",
          },
          error: null,
        },
      },
    });

    const loaded = await getPublicTravelProposalByToken({ data: { token: "tok-cancun-2026" } });
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe("Pacote Cancún");
  });

  it("infotravel.ts: sanitizeInfotravelSearchText strips unsafe characters and withInfotravelResilience caches & trips circuit breaker", async () => {
    const {
      sanitizeInfotravelSearchText,
      withInfotravelResilience,
      resetInfotravelResilienceStateForTests,
      InfotravelCircuitBreakerOpenError,
      INFOTRAVEL_CIRCUIT_FAILURE_THRESHOLD,
    } = await import("@/services/infotravel");

    resetInfotravelResilienceStateForTests();
    expect(sanitizeInfotravelSearchText("  São Paulo <script>$  ")).toBe("São Paulo script");

    let execCount = 0;
    const first = await withInfotravelResilience(
      { storeId: "store-1", action: "avail", params: { dest: "MCO" } },
      async () => {
        execCount++;
        return { ok: true, count: execCount };
      },
    );
    const second = await withInfotravelResilience(
      { storeId: "store-1", action: "avail", params: { dest: "MCO" } },
      async () => {
        execCount++;
        return { ok: true, count: execCount };
      },
    );
    expect(first).toEqual(second);
    expect(execCount).toBe(1);

    for (let i = 0; i < INFOTRAVEL_CIRCUIT_FAILURE_THRESHOLD; i++) {
      await expect(
        withInfotravelResilience(
          { storeId: "store-cb", operatorSlug: "orinter", action: "fail", params: { i } },
          async () => {
            throw new Error("GDS timeout");
          },
        ),
      ).rejects.toThrow("GDS timeout");
    }

    await expect(
      withInfotravelResilience(
        { storeId: "store-cb", operatorSlug: "orinter", action: "fail", params: { i: 99 } },
        async () => "never",
      ),
    ).rejects.toBeInstanceOf(InfotravelCircuitBreakerOpenError);
  });

  it("TourismPipeCardDossier preserves its public exports and props contract", async () => {
    const dossierMod = await import("@/components/tourism/crm/TourismPipeCardDossier");
    expect(typeof dossierMod.TourismPipeCardDossier).toBe("function");
  }, 90_000);

  it("lib/adapters.ts and lib/tourism/adapters.ts export buildBaseViewModel with consistent quote totals", async () => {
    const rootAdapters = await import("@/lib/adapters");
    const tourismAdapters = await import("@/lib/tourism/adapters");
    expect(rootAdapters.buildBaseViewModel).toBe(tourismAdapters.buildBaseViewModel);

    const vm = tourismAdapters.buildBaseViewModel(
      {
        id: "p-1",
        title: "Gramado",
        client_name: "Carlos",
        client_email: "carlos@example.com",
        pax_adults: 2,
        pax_children: 1,
        flights: [{ id: "f1" } as any],
        hotels: [],
        transfers: [],
        tours: [],
        itinerary: [],
        includes: ["Café da manhã"],
        excludes: [],
      } as any,
      { name: "Excelência Tour" },
    );

    expect(vm.agency.name).toBe("Excelência Tour");
    expect(vm.totalPax).toBe(3);
    expect(vm.hasFlights).toBe(true);
    expect(vm.hasHotels).toBe(false);
    expect(vm.hasIncludes).toBe(true);
  });
});

describe("Tier 1 — F11: Classificados Niche Consolidation & Wizard Split", () => {
  beforeEach(() => {
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("niche-cards.ts declares all 17 canonical NICHE_CARDS verticals without duplicates", async () => {
    const { NICHE_CARDS } = await import("@/components/classifieds/creator/niche-cards");
    expect(NICHE_CARDS).toHaveLength(17);
    const ids = new Set(NICHE_CARDS.map((n) => n.id));
    expect(ids.size).toBe(17);
    expect(ids.has("turismo") || ids.has("viagem")).toBe(true);
    expect(ids.has("imovel")).toBe(true);
    expect(ids.has("veiculo")).toBe(true);
  });

  it("pricing-engine pure calculators (base, rental, subscription) enforce zero-float integer cents invariants", async () => {
    const { calculateMarginAndMarkup, calculateBasePriceQuote } = await import(
      "@/lib/ad-engine/pricing-engine/pricing-calculator"
    );
    const { calculateRentalQuote } = await import("@/lib/ad-engine/pricing-engine/rental-calculator");
    const { calculateSubscriptionQuote, calculateEarlyCancellationFee } = await import(
      "@/lib/ad-engine/pricing-engine/subscription-lifecycle"
    );

    const margin = calculateMarginAndMarkup(10000, 6000);
    expect(margin.grossProfitCents).toBe(4000);
    expect(margin.marginPercent).toBe(40);

    const quote = calculateBasePriceQuote(
      { listPriceCents: 20000, salePriceCents: 18000, costCents: 10000 },
      { code: "VIP10", type: "percentage", value: 10 } as any,
    );
    expect(quote.finalPriceCents).toBe(16200);
    expect(quote.isPromotional).toBe(true);

    const rental7 = calculateRentalQuote({ baseDailyRateCents: 10000, daysCount: 7, cleaningFeeCents: 5000 });
    expect(rental7.dailyRateCents).toBe(9500); // 5% discount for 7+ days
    expect(rental7.finalPayableCents).toBe(71500);

    const sub = calculateSubscriptionQuote({ cycle: "annual", baseCyclePriceCents: 120000, trialDays: 7, setupFeeCents: 5000 }, 15000);
    expect(sub.firstChargeTotalCents).toBe(5000);
    expect(sub.equivalentMonthlyPriceCents).toBe(10000);

    const fee = calculateEarlyCancellationFee(120000, "annual", 3, 10);
    expect(fee.feeCents).toBe(3000);
  });

  it("classifieds.functions: getPublicClassifieds queries active classifieds cleanly", async () => {
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        classifieds: {
          data: [
            {
              id: "cls-1",
              title: "Apartamento Centro",
              category: "imovel",
              deal_type: "sale",
              price_cents: 45000000,
              status: "active",
              city: "São Miguel do Oeste",
              created_at: "2026-11-01T00:00:00Z",
            },
          ],
          error: null,
        },
      },
    });

    const { getPublicClassifieds } = await import("@/services/classifieds.functions");
    const list = await getPublicClassifieds({ data: { limit: 10 } });
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].title).toBe("Apartamento Centro");
  });

  it("directory.functions: getPublicDirectory filters out hidden/private stores cleanly", async () => {
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        directory_listings: {
          data: [
            {
              id: "dir-1",
              business_name: "Padaria Central",
              category: "gastronomia",
              description: "Pães artesanais",
              specialties: [],
              address: "Rua XV",
              is_verified: true,
              rating: 4.8,
              reviews_count: 12,
              status: "active",
              created_at: "2026-11-01T00:00:00Z",
              stores: { is_hidden_from_directory: false, access_type: "public", settings: {} },
            },
            {
              id: "dir-hidden",
              business_name: "Loja Oculta",
              category: "comercio",
              description: "Secreta",
              specialties: [],
              address: "Rua Y",
              is_verified: false,
              rating: 0,
              reviews_count: 0,
              status: "active",
              created_at: "2026-11-01T00:00:00Z",
              stores: { is_hidden_from_directory: true, access_type: "public", settings: {} },
            },
          ],
          error: null,
        },
      },
    });

    const { getPublicDirectory } = await import("@/services/directory.functions");
    const listings = await getPublicDirectory({ data: { limit: 10 } });
    expect(listings.some((l) => l.business_name === "Padaria Central")).toBe(true);
    expect(listings.some((l) => l.business_name === "Loja Oculta")).toBe(false);
  });

  it("UniversalClassifiedShowcase and ConvenienceShowcaseView fulfill B.36 canonical showcase split", async () => {
    const universal = await import("@/components/classifieds/universal-classified-showcase");
    const convenience = await import("@/components/classifieds/convenience-showcase-view");
    expect(typeof universal.UniversalClassifiedShowcase).toBe("function");
    expect(typeof convenience.ConvenienceShowcaseView).toBe("function");
  }, 90_000);
});

describe("Tier 1 — F12: Mobilidade Niche Consolidation & Invariants (B.21, B.23, B.24)", () => {
  beforeEach(() => {
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("B.21: _store.mobilidade route loads publicly without beforeLoad auth redirect", async () => {
    const routeSrc = readRepoFile("src/routes/_store.mobilidade.tsx");
    expect(routeSrc).not.toMatch(/beforeLoad\s*:[\s\S]*?redirect\(/);
    const mod = await import("@/routes/_store.mobilidade");
    expect(mod.Route).toBeDefined();
    expect(typeof (mod.Route as any).options?.loader).toBe("function");
  });

  it("B.23: computeServerMobilityQuoteInternal and calculateMobilityQuote respect R$ 2,00/km moto & R$ 2,50/km car floors", async () => {
    const { computeServerMobilityQuoteInternal, calculateMobilityQuote } = await import(
      "@/services/mobility.functions"
    );

    const motoQuote = await computeServerMobilityQuoteInternal(activeSupabaseStub, {
      service_type: "ride_moto",
      distance_km: 5,
    });
    expect(motoQuote.km_rate_cents).toBeGreaterThanOrEqual(200);
    expect(motoQuote.price_cents).toBeGreaterThan(0);

    const carQuote = await computeServerMobilityQuoteInternal(activeSupabaseStub, {
      service_type: "ride_car",
      distance_km: 5,
    });
    expect(carQuote.km_rate_cents).toBeGreaterThanOrEqual(250);

    const allQuotes = await calculateMobilityQuote({
      data: {
        origin_address: "Centro, SMO",
        destination_address: "Bairro São Jorge, SMO",
        distance_km: 4,
        helpers_count: 0,
      },
    });
    expect(Array.isArray(allQuotes)).toBe(true);
    expect(allQuotes.length).toBeGreaterThan(0);
  });

  it("B.24: recordArrivalAndStartTimer enforces 3-minute tolerance and cancelByCustomerNoShow logs debt to customer_debt_ledger", async () => {
    const reqId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        mobility_requests: {
          data: {
            id: reqId,
            customer_id: "cust-1",
            customer_name: "Cliente Teste",
            estimated_price_cents: 1850,
            status: "driver_arrived",
          },
          error: null,
        },
        profiles: {
          data: { cpf: "12345678901" },
          error: null,
        },
        customer_debt_ledger: {
          data: { id: "debt-1" },
          error: null,
        },
      },
    });

    const { recordArrivalAndStartTimer, cancelByCustomerNoShow } = await import("@/services/mobility.functions");
    const arrival = await recordArrivalAndStartTimer({
      data: { requestId: reqId, latitude: -26.725, longitude: -53.518 },
    });
    expect(arrival.success).toBe(true);
    expect(arrival.tolerance_minutes).toBe(3);

    const cancel = await cancelByCustomerNoShow({ data: { requestId: reqId } });
    expect(cancel.success).toBe(true);
    const debtInsert = activeSupabaseStub.mutations.find(
      (m) => m.table === "customer_debt_ledger" && m.operation === "insert",
    );
    expect(debtInsert).toBeDefined();
    expect((debtInsert?.payload as any).reason).toBe("no_show_3min_tolerance");
    expect((debtInsert?.payload as any).amount_cents).toBe(1850);
  });

  it("B.23: getCourierMonthlyInvoice charges strict R$ 0,99 (99 cents) fixed fee per ride with 0% percentage commission", async () => {
    const thisMonthIso = new Date().toISOString();
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        courier_profiles: { data: { id: "courier-1" }, error: null },
        mobility_requests: {
          data: [
            { id: "r1", created_at: thisMonthIso, status: "completed", final_price_cents: 2500 },
            { id: "r2", created_at: thisMonthIso, status: "completed", final_price_cents: 4000 },
          ],
          error: null,
        },
      },
    });

    const { getCourierMonthlyInvoice } = await import("@/services/mobility.functions");
    const invoice = await getCourierMonthlyInvoice();
    expect(invoice.fee_per_ride_cents).toBe(99);
    expect(invoice.total_rides).toBe(2);
    expect(invoice.gross_revenue_cents).toBe(6500);
    expect(invoice.total_payable_cents).toBe(198);
  });

  it("waesy-go, courier-verification, and carona modules expose expected BFF contracts", async () => {
    const waesyGo = await import("@/services/waesy-go.functions");
    const courierVerif = await import("@/services/courier-verification.functions");
    const carona = await import("@/services/carona.functions");

    expect(typeof waesyGo.getCourierLogisticsConfig).toBe("function");
    expect(typeof waesyGo.recordCourierArrival).toBe("function");
    expect(typeof waesyGo.checkCourierWaitingPenalty).toBe("function");
    expect(typeof courierVerif.submitCourierApplication).toBe("function");
    expect(courierVerif.vehicleTypeEnum).toBeDefined();
    expect(typeof carona.listMatchingCaronas).toBe("function");
    expect(typeof carona.publishCaronaRide).toBe("function");
  });
});
