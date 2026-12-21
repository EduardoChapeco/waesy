import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  role: "staff",
  storeId: "store-1",
  storeSettings: {} as Record<string, any>,
};

function createFakeDb() {
  return {
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        ilike: () => chain,
        in: () => chain,
        limit: async () => ({
          data:
            table === "global_hotels"
              ? [
                  {
                    id: "gh-10",
                    name: "Resort Sol Dourado",
                    normalized_name: "resort sol dourado",
                    city: "Maceió",
                    giata_code: 998877,
                    stars: 5,
                    image_urls: ["https://media.omnibees.com/h/10/canonical.jpg"],
                    facilities_raw: ["Piscina", "Spa"],
                    descriptions: [{ type: "general", description: "Pé na areia." }],
                  },
                ]
              : [],
          error: null,
        }),
        maybeSingle: async () => ({ data: { settings: state.storeSettings }, error: null }),
        single: async () => ({ data: { settings: state.storeSettings }, error: null }),
        update: (patch: any) => ({
          eq: async () => {
            if (table === "stores" && patch.settings) {
              state.storeSettings = patch.settings;
            }
            return { error: null };
          },
        }),
      };
      return chain;
    },
  };
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: () => ({ handler: (fn: any) => fn }),
    handler: (fn: any) => fn,
  }),
}));
vi.mock("@/lib/supabase", () => ({ getServerClient: () => createFakeDb() }));
vi.mock("@/lib/server-access", () => ({
  requireStaff: async () => ({ id: "u-1", role: state.role, store_id: state.storeId }),
}));

import {
  clearTravelMenuLocationCacheForTests,
  quoteTravelMenuLive,
  resolveStoreTravelMenuConfig,
} from "@/services/travelmenu-live-quote.server";
import { clearInfoteraSearchCacheForTests } from "@/services/infotera-b2c-adapter.server";
import {
  saveTravelMenuB2cConfigFn,
  searchTravelMenuLiveQuoteFn,
} from "@/services/travelmenu-live-quote.functions";

const AVAIL_JSONL = JSON.stringify({
  json: [
    3,
    0,
    [
      [
        {
          package: {
            totalCount: 1,
            totalFiltered: 1,
            nextCursor: null,
            packageAvails: [
              {
                hotel: {
                  hotelAvail: [
                    {
                      provider: "OMNIBEES",
                      checkIn: "2027-02-20",
                      checkOut: "2027-02-26",
                      hotel: {
                        id: 10,
                        externalCode: "EXT-10",
                        giataCode: 998877,
                        name: "Sol Dourado",
                        address: { city: { name: "Maceió", country: { code: "BR" } } },
                        images: [{ large: "https://media.omnibees.com/h/10/live.jpg" }],
                      },
                      lowestFare: { fares: [{ price: { currency: "BRL", amount: 4123.45 } }] },
                      roomGroups: [],
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    ],
  ],
});

describe("TravelMenu live quote server-side (100% fetch simulado)", () => {
  beforeEach(() => {
    state.role = "staff";
    state.storeSettings = {};
    clearTravelMenuLocationCacheForTests();
    clearInfoteraSearchCacheForTests();
  });

  it("falha fechado quando a loja ainda não ativou o endpoint TravelMenu", async () => {
    const cfg = await resolveStoreTravelMenuConfig(createFakeDb(), "store-1", {});
    expect(cfg.enabled).toBe(false);
    await expect(
      (searchTravelMenuLiveQuoteFn as any)({
        data: {
          start: "2027-02-20",
          end: "2027-02-26",
          originText: "Chapecó",
          destinationText: "Maceió",
        },
      }),
    ).rejects.toThrow("INFOTERA_ADAPTER_DISABLED");
  });

  it("saveTravelMenuB2cConfigFn bloqueia staff comum e bloqueia SSRF/HTTP", async () => {
    await expect(
      (saveTravelMenuB2cConfigFn as any)({
        data: {
          enabled: true,
          baseUrl: "https://portal.example.org/b2c",
          allowedHosts: ["portal.example.org"],
        },
      }),
    ).rejects.toThrow("Apenas administradores ou gerentes");

    state.role = "owner";
    await expect(
      (saveTravelMenuB2cConfigFn as any)({
        data: {
          enabled: true,
          baseUrl: "http://portal.example.org/b2c",
          allowedHosts: ["portal.example.org"],
        },
      }),
    ).rejects.toThrow("INFOTERA_SSRF_BLOCKED");

    const ok = await (saveTravelMenuB2cConfigFn as any)({
      data: {
        enabled: true,
        providerCode: "infotravel_travelmenu",
        baseUrl: "https://portal.example.org/b2c",
        agencyId: "99999",
        allowedHosts: ["portal.example.org"],
      },
    });
    expect(ok.success).toBe(true);
    expect(state.storeSettings.travelmenu_b2c.enabled).toBe(true);
  });

  it("executa fluxo completo: resolve IDs -> consulta disponibilidade -> hidrata com global_hotels", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("main.getAirportSuggestions")) {
        const isOrigin = url.includes("Chapec") || url.includes("XAP");
        const body = JSON.stringify([
          {
            result: {
              data: {
                json: [
                  isOrigin
                    ? { id: 8226, iata: "XAP", type: "A", name: "Chapecó" }
                    : { id: 8289, iata: "MCZ", type: "A", name: "Maceió" },
                ],
              },
            },
          },
        ]);
        return new Response(body, { status: 200 });
      }
      return new Response(AVAIL_JSONL, { status: 200 });
    });

    const res = await quoteTravelMenuLive(
      createFakeDb(),
      {
        enabled: true,
        providerCode: "infotravel_travelmenu",
        baseUrl: "https://portal.example.org/b2c",
        agencyId: "99999",
        allowedHosts: ["portal.example.org"],
        searchCacheTtlMs: 60_000,
        staticHotelCacheTtlMs: 3_600_000,
        timeoutMs: 5_000,
      },
      {
        start: "2027-02-20",
        end: "2027-02-26",
        originText: "Chapecó",
        destinationText: "Maceió",
      },
      { fetchImpl: fetchMock as any },
    );

    expect(fetchMock).toHaveBeenCalledTimes(3); // origem + destino + availability
    expect(res.origin.id).toBe(8226);
    expect(res.destination.id).toBe(8289);
    expect(res.externalBookingAllowed).toBe(false);
    expect(res.hotels).toHaveLength(1);
    expect(res.hotels[0]).toMatchObject({
      hydratedFromGlobalCatalog: true,
      matchKey: "giata_code",
      stars: 5,
      priceCents: 412345,
      facilities: ["Piscina", "Spa"],
    });
    expect(res.hotels[0].imageUrls).toContain("https://media.omnibees.com/h/10/canonical.jpg");
  });
});
