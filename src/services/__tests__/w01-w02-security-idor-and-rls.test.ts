import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const runValidator = (schemaOrFn: any, raw: any) => {
      if (!schemaOrFn) return raw;
      if (typeof schemaOrFn === "function") return schemaOrFn(raw);
      if (typeof schemaOrFn.parse === "function") return schemaOrFn.parse(raw);
      return raw;
    };
    return {
      middleware: () => ({
        validator: (schema: any) => ({
          handler: (fn: any) => async (args: any) => {
            const raw = args && typeof args === "object" && "data" in args ? args.data : args;
            return fn({ data: runValidator(schema, raw) });
          },
        }),
        handler: (fn: any) => async (args: any) => fn(args || {}),
      }),
      validator: (schema: any) => ({
        handler: (fn: any) => async (args: any) => {
          const raw = args && typeof args === "object" && "data" in args ? args.data : args;
          return fn({ data: runValidator(schema, raw) });
        },
      }),
      inputValidator: (schema: any) => ({
        handler: (fn: any) => async (args: any) => {
          const raw = args && typeof args === "object" && "data" in args ? args.data : args;
          return fn({ data: runValidator(schema, raw) });
        },
      }),
      handler: (fn: any) => async (args: any) => fn(args || {}),
    };
  },
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => null,
}));

const STORE_A = "11111111-1111-4111-8111-111111111111";
const STORE_B = "22222222-2222-4222-8222-222222222222";
const USER_STAFF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_CUSTOMER_1 = "cccccccc-cccc-4ccc-8ccc-111111111111";
const USER_ATTACKER = "dddddddd-dddd-4ddd-8ddd-222222222222";
const EXP_B_ID = "eeeeeeee-eeee-4eee-8eee-222222222222";
const EXP_A_ID = "eeeeeeee-eeee-4eee-8eee-111111111111";
const TOUR_ID = "33333333-3333-4333-8333-333333333333";
const DEAL_ID = "44444444-4444-4444-8444-444444444444";
const ORDER_ID = "55555555-5555-4555-8555-555555555555";

const state: {
  identity: any;
  selectCalls: Array<{ table: string; columns: string }>;
  inserts: Array<{ table: string; payload: any }>;
  roomingError: { message: string } | null;
  caronaFromMockSelectCalls: string[];
} = {
  identity: null,
  selectCalls: [],
  inserts: [],
  roomingError: null,
  caronaFromMockSelectCalls: [],
};

function makeQueryChain(table: string, mode: "server" | "anon") {
  let selectCols = "*";
  const filters: Record<string, any> = {};

  const resolveRows = () => {
    if (table === "tourism_experiences") {
      if (filters.id === EXP_B_ID) return [{ id: EXP_B_ID, store_id: STORE_B }];
      if (filters.id === EXP_A_ID) return [{ id: EXP_A_ID, store_id: STORE_A }];
      return [];
    }
    if (table === "trip_seat_reservations") {
      if (mode === "anon") {
        throw new Error("permission denied for table trip_seat_reservations");
      }
      if (filters.seat_number === 10) return [];
      return [
        {
          seat_number: 5,
          status: "confirmed",
          passenger_name: "PII SECRET",
          passenger_doc: "999.999.999-99",
        },
      ];
    }
    if (table === "travel_rooming_allocations") {
      if (state.roomingError) return null;
      return [
        {
          id: "room-1",
          tour_id: TOUR_ID,
          store_id: STORE_B,
          hotel_name: "Hotel Privado B",
          room_number: "101",
          guest_name: "Hóspede Secreto",
          guest_document: "111.222.333-44",
        },
      ];
    }
    if (table === "deals") {
      return [
        {
          id: DEAL_ID,
          buyer_id: USER_CUSTOMER_1,
          seller_id: USER_STAFF_A,
        },
      ];
    }
    if (table === "orders") {
      return [
        {
          id: ORDER_ID,
          store_id: STORE_B,
          customer_id: USER_CUSTOMER_1,
          seller_id: null,
          context_profile_id: null,
          shipping_address: {
            street: "Rua Secreta do Cliente",
            number: "42",
            neighborhood: "Centro",
            city: "Chapecó",
          },
        },
      ];
    }
    if (table === "classified_delivery_dispatches") {
      return [
        {
          id: "disp-1",
          store_id: STORE_B,
          deal_id: DEAL_ID,
          order_id: ORDER_ID,
          courier_id: null,
          confirmation_pin: "7788",
          token: "disp_secret_token",
          courier_name: "Motoboy Teste",
          courier_phone: "49999999999",
          delivery_address: "Rua Secreta, 42",
          status: "in_transit",
        },
      ];
    }
    if (table === "delivery_runs") {
      return [
        {
          id: "run-1",
          order_id: ORDER_ID,
          store_id: STORE_B,
          courier_id: null,
          magic_token: "magic-secret-token",
          pin_code: "9012",
          status: "in_transit",
          current_lat: -27.1,
          current_lng: -52.6,
          last_ping_at: "2026-10-01T12:00:00Z",
          courier_name: "Entregador Real",
          courier_phone: "49999999999",
          delivery_fee_cents: 900,
          created_at: "2026-10-01T11:00:00Z",
          updated_at: "2026-10-01T12:00:00Z",
        },
      ];
    }
    if (table === "delivery_events" || table === "carona_waypoints" || table === "carona_segment_bookings") {
      return [];
    }
    if (table === "stores") {
      return [{ id: STORE_B, name: "Loja B", logo_url: null, phone: "4933333333" }];
    }
    if (table === "carona_rides") {
      return [
        {
          id: "ride-1",
          driver_id: "driver-1",
          status: "open",
          departure_at: "2099-01-01T10:00:00Z",
          available_seats: 3,
          total_seats: 4,
          full_route_price_cents: 5000,
          women_only: false,
          origin_city: "Chapecó",
          destination_city: "Florianópolis",
          profiles: { full_name: "Motorista Teste", avatar_url: null },
        },
      ];
    }
    return [];
  };

  const chain: any = {
    select: (cols = "*") => {
      selectCols = cols;
      state.selectCalls.push({ table, columns: cols });
      if (table === "carona_segment_bookings") {
        state.caronaFromMockSelectCalls.push(cols);
      }
      return chain;
    },
    insert: (payload: any) => {
      state.inserts.push({ table, payload });
      const inserted = { id: "new-row-id", ...(Array.isArray(payload) ? payload[0] : payload) };
      return {
        select: () => ({
          single: async () => ({ data: inserted, error: null }),
        }),
        then: (resolve: any) => resolve({ data: [inserted], error: null }),
      };
    },
    upsert: (payload: any) => {
      state.inserts.push({ table, payload });
      const inserted = { id: "upserted-id", ...payload };
      return {
        select: () => ({
          single: async () => ({ data: inserted, error: null }),
        }),
      };
    },
    eq: (col: string, val: any) => {
      filters[col] = val;
      return chain;
    },
    neq: () => chain,
    in: () => chain,
    gt: () => chain,
    gte: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => {
      const rows = resolveRows();
      if (table === "travel_rooming_allocations" && state.roomingError) {
        return { data: null, error: state.roomingError };
      }
      const row = rows && rows.length > 0 ? rows[0] : null;
      if (row && selectCols === "seat_number, status") {
        return { data: { seat_number: row.seat_number, status: row.status }, error: null };
      }
      return { data: row, error: null };
    },
    single: async () => {
      const rows = resolveRows();
      return { data: rows && rows.length > 0 ? rows[0] : null, error: null };
    },
    then: (resolve: any, reject: any) => {
      try {
        if (table === "travel_rooming_allocations" && state.roomingError) {
          return Promise.resolve({ data: null, error: state.roomingError }).then(resolve, reject);
        }
        const rows = (resolveRows() || []).map((row: any) => {
          if (selectCols === "seat_number, status") {
            return { seat_number: row.seat_number, status: row.status };
          }
          return row;
        });
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      } catch (err) {
        return Promise.reject(err).then(resolve, reject);
      }
    },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({ from: (table: string) => makeQueryChain(table, "server") }),
  getAnonServerClient: () => ({ from: (table: string) => makeQueryChain(table, "anon") }),
}));

vi.mock("@/lib/server-access", async () => {
  const identityCore = await vi.importActual<typeof import("@/lib/identity-core")>("@/lib/identity-core");
  return {
    STAFF_ROLES: identityCore.STAFF_ROLES,
    OWNER_ROLES: identityCore.OWNER_ROLES,
    MANAGER_ROLES: identityCore.MANAGER_ROLES,
    assertStoreAccess: identityCore.assertStoreAccess,
    assertOwnerAccess: identityCore.assertOwnerAccess,
    assertManagerAccess: identityCore.assertManagerAccess,
    getServerIdentity: async () => state.identity,
    requireStaff: async () => {
      if (!state.identity?.id) throw new Error("Unauthorized: User not authenticated.");
      return state.identity;
    },
  };
});

vi.mock("@/services/identity.functions", () => ({
  getIdentity: async () => state.identity,
}));

vi.mock("@/lib/logger", () => ({
  logSystemError: vi.fn(),
}));

describe("W01–W03 Security, IDOR, Column PII & RLS Hardening", () => {
  beforeEach(() => {
    state.identity = {
      id: USER_STAFF_A,
      email: "staff-a@waesy.test",
      role: "owner",
      store_id: STORE_A,
      isPlatformAdmin: false,
      memberships: [{ store_id: STORE_A, role: "owner" }],
    };
    state.selectCalls = [];
    state.inserts = [];
    state.roomingError = null;
    state.caronaFromMockSelectCalls = [];
  });

  it("migrations 20270729000000 & 20270730000000 close permissive policies, SVG MIME and PII column grants", () => {
    const w01Sql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20270729000000_w01_zero_trust_column_rls_and_bucket_hardening.sql"),
      "utf-8",
    );
    const w03Sql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20270730000000_w03_intake_tables_and_moderation_rls_hardening.sql"),
      "utf-8",
    );

    expect(w01Sql).not.toMatch(/allowed_mime_types\s*=\s*ARRAY\[[^\]]*image\/svg\+xml/i);
    expect(w01Sql).toContain('DROP POLICY IF EXISTS "profiles_select_canonical" ON public.profiles;');
    expect(w01Sql).toContain("REVOKE SELECT ON public.profiles FROM anon;");
    expect(w01Sql).toContain("REVOKE SELECT ON public.stores FROM anon, authenticated;");
    expect(w01Sql).toContain("GRANT SELECT (");
    expect(w01Sql).not.toContain("access_password_hash");
    expect(w01Sql).toContain("DROP POLICY IF EXISTS \"Customers can create requests\" ON public.mobility_requests;");
    expect(w01Sql).toContain("DROP POLICY IF EXISTS \"trip_seat_reservations_public_read\" ON public.trip_seat_reservations;");

    expect(w03Sql).toContain('DROP POLICY IF EXISTS "Admins can view and manage moderation reports" ON public.moderation_reports;');
    expect(w03Sql).toContain("public.is_platform_admin()");
    expect(w03Sql).toContain('DROP POLICY IF EXISTS "Qualquer visitante pode enviar uma cotação de viagem" ON public.travel_quotes;');
    expect(w03Sql).toContain('DROP POLICY IF EXISTS "inquiries_public_insert" ON public.directory_inquiries;');
    expect(w03Sql).toContain('DROP POLICY IF EXISTS "Candidatos podem submeter candidaturas" ON public.job_applications;');
    expect(w03Sql).toContain('DROP POLICY IF EXISTS "public_create_reputation_claim" ON public.store_reputation_claims;');
    expect(w03Sql).toContain('DROP POLICY IF EXISTS "event_rsvps_public_read" ON public.event_rsvps;');
    expect(w03Sql).not.toMatch(/TO\s+(public|anon)\s+(?:USING|WITH CHECK)\s*\(\s*true\s*\)/i);
  });

  it("image-upload.tsx rejects SVG in default accept prop & all 7 api.cron routes verify worker tokens", () => {
    const uploadSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/ui/image-upload.tsx"),
      "utf-8",
    );
    expect(uploadSrc).not.toContain("image/svg+xml");

    const cronDir = path.resolve(process.cwd(), "src/routes");
    const cronWorkersSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/cron-workers.server.ts"),
      "utf-8",
    );
    const cronFiles = fs.readdirSync(cronDir).filter((f) => f.startsWith("api.cron."));
    expect(cronFiles.length).toBeGreaterThanOrEqual(7);
    for (const file of cronFiles) {
      const src = fs.readFileSync(path.join(cronDir, file), "utf-8");
      const delegatesToCronWorkers = src.includes("@/services/cron-workers.server");
      const targetSrc = delegatesToCronWorkers ? cronWorkersSrc : src;
      const hasTokenGate = targetSrc.includes("hasValidWorkerToken") || targetSrc.includes("timingSafeCompare");
      expect(hasTokenGate).toBe(true);
    }
  });

  it("savePushSubscription rejects cross-tenant storeId and accepts authorized tenant staff", async () => {
    const { savePushSubscription } = await import("../notifications-push.functions");

    await expect(
      savePushSubscription({
        data: {
          storeId: STORE_B,
          endpoint: "https://push.example.com/sub/123",
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
          auth: "tBHItJI5svbpez7KI4CCXg",
        },
      }),
    ).rejects.toThrow(/Unauthorized/i);

    const okRes = await savePushSubscription({
      data: {
        storeId: STORE_A,
        endpoint: "https://push.example.com/sub/456",
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    });
    expect(okRes.success).toBe(true);
    expect(state.inserts[0]?.payload?.store_id).toBe(STORE_A);
  });

  it("reserveExperienceSeat blocks cross-tenant store experience & listExperienceSeatReservations leaks zero PII", async () => {
    const { reserveExperienceSeat, listExperienceSeatReservations } = await import("../tourism-operations.functions");

    await expect(
      reserveExperienceSeat({
        data: {
          experience_id: EXP_B_ID,
          seat_number: 10,
          passenger_name: "Passageiro Invasor",
          passenger_doc: "12345678901",
        },
      }),
    ).rejects.toThrow(/Unauthorized/i);

    const okSeat = await reserveExperienceSeat({
      data: {
        experience_id: EXP_A_ID,
        seat_number: 10,
        passenger_name: "Passageiro Legítimo",
        passenger_doc: "12345678901",
      },
    });
    expect(okSeat.seat_number).toBe(10);

    const publicSeats = await listExperienceSeatReservations({ data: { experience_id: EXP_A_ID } });
    expect(publicSeats).toEqual([{ seat_number: 5, status: "confirmed" }]);
    expect((publicSeats[0] as any).passenger_name).toBeUndefined();
    expect((publicSeats[0] as any).passenger_doc).toBeUndefined();
  });

  it("listTourRoomingAllocations blocks cross-tenant rooming list & throws on DB error", async () => {
    const { listTourRoomingAllocations } = await import("../tourism.functions");

    await expect(
      listTourRoomingAllocations({ data: { tourId: TOUR_ID } }),
    ).rejects.toThrow(/Unauthorized/i);

    state.identity = {
      id: USER_STAFF_A,
      role: "owner",
      store_id: STORE_B,
      isPlatformAdmin: false,
      memberships: [{ store_id: STORE_B, role: "owner" }],
    };
    const ownRows = await listTourRoomingAllocations({ data: { tourId: TOUR_ID } });
    expect(ownRows).toHaveLength(1);

    state.roomingError = { message: "db connection failure" };
    await expect(
      listTourRoomingAllocations({ data: { tourId: TOUR_ID } }),
    ).rejects.toThrow(/Falha ao listar rooming allocations/i);
  });

  it("createCarRentalBooking requires authenticated user & never trusts client pay_now/totalPriceCents", async () => {
    const { createCarRentalBooking } = await import("../tourism.functions");

    state.identity = { id: null, role: "guest", store_id: null, memberships: [] };
    await expect(
      createCarRentalBooking({
        data: {
          carId: "car-1",
          carTitle: "SUV Executivo",
          days: 5,
          totalPriceCents: 1,
          driverName: "Cliente Atacante",
          driverCpf: "12345678901",
          driverPhone: "49999999999",
          paymentPreference: "pay_now",
        },
      }),
    ).rejects.toThrow(/login/i);

    state.identity = {
      id: USER_CUSTOMER_1,
      email: "cliente@waesy.test",
      role: "customer",
      store_id: null,
      memberships: [],
    };
    const res = await createCarRentalBooking({
      data: {
        carId: "car-1",
        carTitle: "SUV Executivo",
        days: 5,
        totalPriceCents: 1,
        driverName: "Cliente Legítimo",
        driverCpf: "12345678901",
        driverPhone: "49999999999",
        paymentPreference: "pay_now",
      },
    });
    expect(res.success).toBe(true);
    expect(res.status).toBe("pending");
    expect(res.paymentStatus).toBe("pending");

    const inserted = state.inserts.find((i) => i.table === "tourism_inquiries")?.payload;
    expect(inserted.profile_id).toBe(USER_CUSTOMER_1);
    expect(inserted.payment_status).toBe("pending");
    expect(inserted.status).toBe("pending");
    expect(inserted.total_price_cents).toBe(0);
  });

  it("getDispatchByDealId, getDispatchByOrderId & getDeliveryTrackingForOrder block non-participants and permit owners", async () => {
    const { getDispatchByDealId, getDispatchByOrderId } = await import("../company-delivery.functions");
    const { getDeliveryTrackingForOrder } = await import("../dispatch.functions");

    // 1. Unauthenticated must reject
    state.identity = { id: null, role: "guest", store_id: null, memberships: [] };
    await expect(getDispatchByDealId({ data: { dealId: DEAL_ID } })).rejects.toThrow(/Unauthorized/i);
    await expect(getDispatchByOrderId({ data: { orderId: ORDER_ID } })).rejects.toThrow(/Unauthorized/i);
    await expect(getDeliveryTrackingForOrder({ data: { orderId: ORDER_ID } })).rejects.toThrow(/Unauthorized/i);

    // 2. Unrelated authenticated user (IDOR attacker) must reject BEFORE exposing PIN/magic_token/address
    state.identity = { id: USER_ATTACKER, role: "customer", store_id: null, memberships: [] };
    await expect(getDispatchByDealId({ data: { dealId: DEAL_ID } })).rejects.toThrow(/Unauthorized/i);
    await expect(getDispatchByOrderId({ data: { orderId: ORDER_ID } })).rejects.toThrow(/Unauthorized/i);
    await expect(getDeliveryTrackingForOrder({ data: { orderId: ORDER_ID } })).rejects.toThrow(/Unauthorized/i);

    // 3. Deal/Order owner (CUSTOMER_1) succeeds cleanly
    state.identity = { id: USER_CUSTOMER_1, role: "customer", store_id: null, memberships: [] };
    const dealDispatch = await getDispatchByDealId({ data: { dealId: DEAL_ID } });
    expect(dealDispatch.dispatch?.confirmation_pin).toBe("7788");

    const orderDispatch = await getDispatchByOrderId({ data: { orderId: ORDER_ID } });
    expect(orderDispatch.dispatch?.token).toBe("disp_secret_token");

    const trackingRes = await getDeliveryTrackingForOrder({ data: { orderId: ORDER_ID } });
    expect(trackingRes.tracking?.confirmationPin).toBe("9012");
    expect(trackingRes.tracking?.deliveryAddress).toContain("Rua Secreta");
  });

  it("listMatchingCaronas omits passenger_name from public carona_segment_bookings projection & jus uses server client", async () => {
    const { listMatchingCaronas } = await import("../carona.functions");
    await listMatchingCaronas({ data: {} });

    expect(state.caronaFromMockSelectCalls.length).toBeGreaterThan(0);
    for (const cols of state.caronaFromMockSelectCalls) {
      expect(cols).not.toContain("*");
      expect(cols).not.toContain("passenger_name");
    }

    const jusSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/jus.functions.ts"), "utf-8");
    const idx = jusSrc.indexOf("export const listMarketplaceDemands");
    expect(idx).toBeGreaterThan(-1);
    const fnSlice = jusSrc.slice(idx, idx + 800);
    expect(fnSlice).toContain("getServerClient()");
    expect(fnSlice).not.toContain("getAnonServerClient()");

    const { listMarketplaceDemands } = await import("../jus.functions");
    await listMarketplaceDemands({ data: {} });
    const jusSelect = state.selectCalls.find((c) => c.table === "jus_demands")?.columns || "";
    expect(jusSelect).not.toContain("*");
    expect(jusSelect).not.toContain("profile_id");
  });
});
