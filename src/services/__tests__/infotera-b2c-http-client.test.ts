import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildInfoteraAirportSuggestionsRequest,
  buildInfoteraAvailabilityRequest,
  clearInfoteraSearchCacheForTests,
  fetchInfoteraAvailabilityPage,
  InfoteraB2cAdapterConfigSchema,
} from "@/services/infotera-b2c-adapter.server";

const ENABLED_CFG = InfoteraB2cAdapterConfigSchema.parse({
  enabled: true,
  providerCode: "infotravel_travelmenu",
  baseUrl: "https://portal.example.org/b2c",
  agencyId: "12345",
  allowedHosts: ["portal.example.org"],
  searchCacheTtlMs: 60_000,
  timeoutMs: 5_000,
});

const SAMPLE_QUERY = {
  start: "2027-02-20",
  end: "2027-02-26",
  origin: { iata: "XAP", id: 8226, type: "A" as const },
  destination: { iata: "MCZ", id: 8289, type: "A" as const, name: "Maceió" },
  occupancy: "2",
  packageType: "dynamic" as const,
  limit: 21,
  cursor: 0,
};

const SYNTH_RESPONSE_JSONL = [
  JSON.stringify({ json: [1, 0, [[{ result: 0 }], ["result", 0, 2]]] }),
  JSON.stringify({
    json: [
      3,
      0,
      [
        [
          {
            package: {
              totalCount: 42,
              totalFiltered: 42,
              nextCursor: 21,
              packageAvails: [
                {
                  hotel: {
                    hotelAvail: [
                      {
                        provider: "OMNIBEES",
                        checkIn: "2027-02-20",
                        checkOut: "2027-02-26",
                        hotel: {
                          id: 1,
                          externalCode: "H1",
                          name: "Hotel Exemplo",
                          address: { city: { name: "Maceió", country: { code: "BR" } } },
                          images: [{ large: "https://media.omnibees.com/1/lg.jpg" }],
                        },
                        lowestFare: { fares: [{ price: { currency: "BRL", amount: 3000 } }] },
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
  }),
].join("\n");

describe("Infotera/TravelMenu HTTP client server-side (100% fetch simulado local)", () => {
  beforeEach(() => {
    clearInfoteraSearchCacheForTests();
  });

  it("monta requisição tRPC v11 com batch=1, agencyId e headers corretos", () => {
    const req = buildInfoteraAvailabilityRequest(ENABLED_CFG, SAMPLE_QUERY);
    const u = new URL(req.url);
    expect(u.pathname).toBe("/b2c/api/trpc/main.getPackagesAvailabilityInfinite");
    expect(u.searchParams.get("batch")).toBe("1");
    const parsedInput = JSON.parse(u.searchParams.get("input") || "{}");
    expect(parsedInput["0"].json.origin).toEqual({ iata: "XAP", id: 8226, type: "A" });
    expect(parsedInput["0"].json.destination).toEqual({ iata: "MCZ", id: 8289, type: "A" });
    expect(parsedInput["0"].json.cursor).toBe(0);
    expect(req.headers["x-trpc-source"]).toBe("nextjs-react");
    expect(req.headers["x-trpc-client-url"]).toContain("agencyId=12345");
  });

  it("monta requisição de autocomplete sem hardcodar chaves de portal", () => {
    const req = buildInfoteraAirportSuggestionsRequest(ENABLED_CFG, "Chapecó");
    const u = new URL(req.url);
    expect(u.pathname).toBe("/b2c/api/trpc/main.getAirportSuggestions");
    expect(req.url).not.toContain("B23952B8F0A5D154ED5FF89962FE74B4");
  });

  it("bloqueia chamada quando enabled=false sem invocar fetch", async () => {
    const fetchMock = vi.fn();
    await expect(
      fetchInfoteraAvailabilityPage(
        InfoteraB2cAdapterConfigSchema.parse({ enabled: false }),
        SAMPLE_QUERY,
        { fetchImpl: fetchMock as any },
      ),
    ).rejects.toThrow("INFOTERA_ADAPTER_DISABLED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bloqueia redirect 302 (anti-SSRF)", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302 }));
    await expect(
      fetchInfoteraAvailabilityPage(ENABLED_CFG, SAMPLE_QUERY, { fetchImpl: fetchMock as any }),
    ).rejects.toThrow("INFOTERA_REDIRECT_BLOCKED");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("retorna erro honesto em HTTP 429/503 (sem inventar preço)", async () => {
    const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
    await expect(
      fetchInfoteraAvailabilityPage(ENABLED_CFG, SAMPLE_QUERY, { fetchImpl: fetchMock as any }),
    ).rejects.toThrow("INFOTERA_HTTP_ERROR");
  });

  it("rejeita resposta acima de maxResponseBytes", async () => {
    const fetchMock = vi.fn(async () => new Response(SYNTH_RESPONSE_JSONL, { status: 200 }));
    await expect(
      fetchInfoteraAvailabilityPage(ENABLED_CFG, SAMPLE_QUERY, {
        fetchImpl: fetchMock as any,
        maxResponseBytes: 50,
      }),
    ).rejects.toThrow("INFOTERA_RESPONSE_TOO_LARGE");
  });

  it("parseia JSONL paginado e aplica cache curto dentro do TTL", async () => {
    const fetchMock = vi.fn(async () => new Response(SYNTH_RESPONSE_JSONL, { status: 200 }));
    const r1 = await fetchInfoteraAvailabilityPage(ENABLED_CFG, SAMPLE_QUERY, {
      fetchImpl: fetchMock as any,
      nowMs: 1_000,
    });
    expect(r1.fromCache).toBe(false);
    expect(r1.nextCursor).toBe(21);
    expect(r1.availability.hotels[0].lowestFareCents).toBe(300000);

    const r2 = await fetchInfoteraAvailabilityPage(ENABLED_CFG, SAMPLE_QUERY, {
      fetchImpl: fetchMock as any,
      nowMs: 30_000,
    });
    expect(r2.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
