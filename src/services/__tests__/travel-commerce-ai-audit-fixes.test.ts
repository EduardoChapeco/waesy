import { describe, expect, it, vi } from "vitest";
import { canonicalizeJsonForHash } from "@/services/travel-quote-session.service";
import {
  clearInfoteraSearchCacheForTests,
  InfoteraB2cAdapterConfigSchema,
  streamInfoteraAvailabilityOffers,
} from "@/services/infotera-b2c-adapter.server";
import { mirrorExternalImageToStorage } from "@/services/hotel-canonical-resolver.server";

const STREAM_CFG = InfoteraB2cAdapterConfigSchema.parse({
  enabled: true,
  providerCode: "infotravel_travelmenu",
  baseUrl: "https://portal.example.org/b2c",
  agencyId: "12345",
  allowedHosts: ["portal.example.org"],
  timeoutMs: 5_000,
});

const STREAM_QUERY = {
  start: "2027-02-20",
  end: "2027-02-26",
  origin: { iata: "XAP", id: 8226, type: "A" as const },
  destination: { iata: "MCZ", id: 8289, type: "A" as const, name: "Maceió" },
  occupancy: "2",
  packageType: "dynamic" as const,
  limit: 21,
  cursor: 0,
};

function makeHotelJsonlLine(id: number, name: string, amount: number, nextCursor: number | null) {
  return JSON.stringify({
    json: [
      3,
      0,
      [
        [
          {
            package: {
              totalCount: 2,
              totalFiltered: 2,
              nextCursor,
              packageAvails: [
                {
                  hotel: {
                    hotelAvail: [
                      {
                        provider: "OMNIBEES",
                        checkIn: "2027-02-20",
                        checkOut: "2027-02-26",
                        hotel: {
                          id,
                          externalCode: `EXT-${id}`,
                          name,
                          address: { city: { name: "Maceió", country: { code: "BR" } } },
                          images: [{ large: `https://media.omnibees.com/h/${id}/lg.jpg` }],
                        },
                        lowestFare: { fares: [{ price: { currency: "BRL", amount } }] },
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
}

describe("Travel Commerce AI — Fixes de Auditoria Fase 0 + Streaming Real (t0..t8)", () => {
  it("canonicalizeJsonForHash gera hash idêntico independente da ordem das chaves", () => {
    const a = canonicalizeJsonForHash({ origin: "XAP", dest: "MCZ", nested: { z: 1, a: 2 }, skip: undefined });
    const b = canonicalizeJsonForHash({ nested: { a: 2, z: 1 }, dest: "MCZ", origin: "XAP" });
    expect(a).toBe(b);
    expect(a).not.toContain("skip");
  });

  it("streaming real JSONL (ReadableStream + UTF-8 partido): Hotel A chega ANTES do chunk B ser emitido", async () => {
    clearInfoteraSearchCacheForTests();
    const encoder = new TextEncoder();
    const line1 = makeHotelJsonlLine(1, "Hotel Maceió A", 2100.5, 1) + "\r\n";
    const line2 = makeHotelJsonlLine(2, "Hotel Maceió B", 3200.0, null) + "\n";
    const bytes1 = encoder.encode(line1);
    const bytes2 = encoder.encode(line2);
    // Corta no meio de um caractere UTF-8 multi-byte ('ó' em Maceió)
    const cutIdx = line1.indexOf("ó") + 1;
    let secondChunkEmittedAt = 0;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(bytes1.slice(0, cutIdx));
        controller.enqueue(bytes1.slice(cutIdx));
        await new Promise((r) => setTimeout(r, 120));
        secondChunkEmittedAt = performance.now();
        controller.enqueue(bytes2);
        controller.close();
      },
    });

    const fetchMock = vi.fn(async () => new Response(stream, { status: 200 }));
    const received: Array<{ type: string; atMs: number; name?: string }> = [];

    for await (const evt of streamInfoteraAvailabilityOffers(STREAM_CFG, STREAM_QUERY, {
      fetchImpl: fetchMock as any,
    })) {
      if (evt.type === "offer_batch") {
        received.push({ type: evt.type, atMs: evt.atMs, name: evt.hotels[0]?.hotel.name });
      } else {
        received.push({ type: evt.type, atMs: evt.atMs });
      }
    }

    const batches = received.filter((e) => e.type === "offer_batch");
    expect(batches).toHaveLength(2);
    expect(batches[0].name).toBe("Hotel Maceió A");
    expect(batches[1].name).toBe("Hotel Maceió B");
    // Prova temporal real: Hotel A processado e emitido ANTES do chunk B existir no stream!
    expect(batches[0].atMs).toBeLessThan(secondChunkEmittedAt);
    expect(batches[1].atMs).toBeGreaterThanOrEqual(secondChunkEmittedAt);
  });

  it("streaming real falha fechado em enabled=false e em redirect 302", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302 }));
    const gen1 = streamInfoteraAvailabilityOffers(
      InfoteraB2cAdapterConfigSchema.parse({ enabled: false }),
      STREAM_QUERY,
      { fetchImpl: fetchMock as any },
    );
    await expect(gen1.next()).rejects.toThrow("INFOTERA_ADAPTER_DISABLED");
    expect(fetchMock).not.toHaveBeenCalled();

    const gen2 = streamInfoteraAvailabilityOffers(STREAM_CFG, STREAM_QUERY, {
      fetchImpl: fetchMock as any,
    });
    await expect(gen2.next()).rejects.toThrow("INFOTERA_REDIRECT_BLOCKED");
  });

  it("mirrorExternalImageToStorage bloqueia HTTP, loopback/SSRF, SVG e redirects", async () => {
    const fakeSupabase = { storage: { from: () => ({ upload: vi.fn() }) } };
    expect(await mirrorExternalImageToStorage(fakeSupabase, "http://example.com/a.jpg", "hotels")).toBeNull();
    expect(await mirrorExternalImageToStorage(fakeSupabase, "https://127.0.0.1/a.jpg", "hotels")).toBeNull();
    expect(await mirrorExternalImageToStorage(fakeSupabase, "https://169.254.169.254/latest", "hotels")).toBeNull();
    expect(await mirrorExternalImageToStorage(fakeSupabase, "javascript:alert(1)", "hotels")).toBeNull();

    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(
        async () => new Response("<svg/>", { status: 200, headers: { "content-type": "image/svg+xml" } }),
      ) as any;
      expect(await mirrorExternalImageToStorage(fakeSupabase, "https://cdn.example.org/x.svg", "hotels")).toBeNull();

      globalThis.fetch = vi.fn(async () => new Response(null, { status: 302 })) as any;
      expect(await mirrorExternalImageToStorage(fakeSupabase, "https://cdn.example.org/x.jpg", "hotels")).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
