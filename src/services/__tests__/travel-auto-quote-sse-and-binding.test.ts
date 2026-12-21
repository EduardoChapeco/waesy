import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createMessageOfferBinding,
  resolveCustomerOfferReference,
} from "@/lib/travel/offer-reference-binding";
import {
  createQuoteSseResponse,
  formatQuoteSseFrame,
  replayQuoteSseEventsAfter,
  type QuoteSseEnvelope,
} from "@/services/travel-quote-stream.server";
import type { InfoteraStreamEvent } from "@/services/infotera-b2c-adapter.server";

const mockExecuteMultiProviderSearch = vi.fn();
vi.mock("@/services/travel-supply-orchestrator.service", () => ({
  executeMultiProviderSearch: (...args: any[]) => mockExecuteMultiProviderSearch(...args),
}));

import { maybeTriggerAutoQuoteWhatsAppOnLeadCreated } from "@/services/travel-auto-quote-whatsapp.server";

function createAutoQuoteMockDb() {
  const insertedProposals: any[] = [];
  const upsertedOutbox: Array<{ row: any; opts: any }> = [];

  const db = {
    insertedProposals,
    upsertedOutbox,
    from(table: string) {
      if (table === "stores") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "store-1",
                  name: "Agência Teste",
                  slug: "agencia-teste",
                  settings: {
                    whatsapp_auto_quote: {
                      enabled: true,
                      autoQuoteGds: true,
                      sendCarousel: false,
                      sendWebProposalLink: true,
                      gdsProviders: ["infotravel"],
                    },
                  },
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "whatsapp_channel_instances") {
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: { id: "inst-1", provider: "meta_cloud", status: "connected" },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "travel_proposals") {
        return {
          insert: (row: any) => {
            insertedProposals.push(row);
            return {
              select: () => ({
                single: async () => ({
                  data: { id: "prop-1", public_token: row.public_token },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === "whatsapp_outbox") {
        return {
          upsert: async (row: any, opts: any) => {
            upsertedOutbox.push({ row, opts });
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return db;
}

describe("travel-auto-quote-whatsapp.server (Lote 1 P1 fixes)", () => {
  it("salva proposta como draft, seleciona menor preço positivo e versiona idempotency_key por requestRevision", async () => {
    mockExecuteMultiProviderSearch.mockResolvedValueOnce({
      offers: [
        { title: "Opção Cara", sellingTotalCents: 450000 },
        { title: "Opção Inválida Zero", sellingTotalCents: 0 },
        { title: "Opção Mais Barata", sellingTotalCents: 189900 },
        { title: "Opção Intermediária", sellingTotalCents: 299900 },
      ],
    });

    const db = createAutoQuoteMockDb();
    const res = await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "store-1",
      leadId: "lead-99",
      recipientPhone: "+5549999998888",
      recipientName: "Ana",
      destination: "MCZ",
      travelStart: "2027-01-10",
      travelEnd: "2027-01-15",
      paxAdults: 2,
      requestRevision: "rev-2",
    });

    expect(res.dispatched).toBe(true);
    expect(db.insertedProposals).toHaveLength(1);
    expect(db.insertedProposals[0].status).toBe("draft");
    expect(db.insertedProposals[0].total_price_cents).toBe(189900);
    expect(db.insertedProposals[0].metadata.quoted_option).toBe("Opção Mais Barata");
    expect(db.insertedProposals[0].metadata.gds_offers_count).toBe(3);

    expect(db.upsertedOutbox).toHaveLength(1);
    expect(db.upsertedOutbox[0].row.idempotency_key).toBe("auto_quote:store-1:lead-99:rev-2");
    expect(db.upsertedOutbox[0].opts).toEqual({
      onConflict: "store_id,idempotency_key",
      ignoreDuplicates: true,
    });
  });

  it("usa sufixo r1 por padrão e sanitiza caracteres não alfanuméricos de requestRevision", async () => {
    mockExecuteMultiProviderSearch.mockResolvedValueOnce({ offers: [] });
    const db = createAutoQuoteMockDb();

    await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "store-1",
      leadId: "lead-100",
      recipientPhone: "+5549999997777",
      destination: "REC",
      travelStart: "2027-02-01",
      estimatedValueCents: 120000,
    });
    expect(db.upsertedOutbox[0].row.idempotency_key).toBe("auto_quote:store-1:lead-100:r1");

    mockExecuteMultiProviderSearch.mockResolvedValueOnce({ offers: [] });
    await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "store-1",
      leadId: "lead-100",
      recipientPhone: "+5549999997777",
      destination: "REC",
      travelStart: "2027-02-01",
      estimatedValueCents: 120000,
      requestRevision: "rev:3/a!",
    });
    expect(db.upsertedOutbox[1].row.idempotency_key).toBe("auto_quote:store-1:lead-100:rev3a");
  });
});

describe("offer-reference-binding (R16 / T17)", () => {
  const binding = createMessageOfferBinding({
    threadId: "thr-1",
    messageId: "msg-1",
    intentRevision: 2,
    sentAtIso: "2026-12-21T12:00:00.000Z",
    offers: [
      {
        offerSnapshotId: "snap-aaaa1111-0001",
        providerCode: "infotravel",
        title: "Hotel Sol",
        totalCents: 150000,
        currency: "BRL",
        expiresAt: "2026-12-21T13:00:00.000Z",
      },
      {
        offerSnapshotId: "snap-bbbb2222-0002",
        providerCode: "infotravel",
        title: "Hotel Mar",
        totalCents: 210000,
        currency: "BRL",
        expiresAt: "2026-12-21T11:00:00.000Z",
      },
    ],
  });

  it("resolve '2ª opção', 'a segunda' e opaqueRefId contra snapshot imutável", () => {
    const byOrdinal = resolveCustomerOfferReference(binding, "Quero a 2ª opção", {
      currentIntentRevision: 2,
      nowMs: Date.parse("2026-12-21T12:30:00.000Z"),
    });
    expect(byOrdinal.status).toBe("matched");
    if (byOrdinal.status === "matched") {
      expect(byOrdinal.item.offerSnapshotId).toBe("snap-bbbb2222-0002");
      expect(byOrdinal.isStale).toBe(false);
      expect(byOrdinal.isExpired).toBe(true);
    }

    const byWord = resolveCustomerOfferReference(binding, "Pode ser a segunda?");
    expect(byWord.status).toBe("matched");
    if (byWord.status === "matched") {
      expect(byWord.item.title).toBe("Hotel Mar");
    }

    const opaque = binding.items[0].opaqueRefId;
    const byOpaque = resolveCustomerOfferReference(binding, opaque, {
      currentIntentRevision: 5,
      nowMs: Date.parse("2026-12-21T12:30:00.000Z"),
    });
    expect(byOpaque.status).toBe("matched");
    if (byOpaque.status === "matched") {
      expect(byOpaque.item.offerSnapshotId).toBe("snap-aaaa1111-0001");
      expect(byOpaque.isStale).toBe(true);
      expect(byOpaque.isExpired).toBe(false);
    }
  });

  it("retorna ambiguous para '1 ou 2' e not_found para ordinal inexistente", () => {
    expect(resolveCustomerOfferReference(binding, "gostei da 1 ou 2")).toEqual({
      status: "ambiguous",
    });
    expect(resolveCustomerOfferReference(binding, "quero a 5ª opção")).toEqual({
      status: "not_found",
    });
    expect(resolveCustomerOfferReference(null, "1ª")).toEqual({ status: "not_found" });
  });
});

describe("travel-quote-stream.server (R05 / T04)", () => {
  it("formata frames SSE W3C e faz replay estrito após Last-Event-ID", () => {
    const journal: QuoteSseEnvelope[] = [
      { id: 1, sessionId: "qs-1", event: "offer_batch", data: { sequence: 1 } },
      { id: 2, sessionId: "qs-1", event: "offer_batch", data: { sequence: 2 } },
      { id: 3, sessionId: "qs-1", event: "done", data: { total: 2 } },
    ];

    const frame = formatQuoteSseFrame(journal[0]);
    expect(frame).toBe('id: 1\nevent: offer_batch\ndata: {"sessionId":"qs-1","sequence":1}\n\n');

    expect(replayQuoteSseEventsAfter(journal, "1").map((e) => e.id)).toEqual([2, 3]);
    expect(replayQuoteSseEventsAfter(journal, "3")).toEqual([]);
    expect(replayQuoteSseEventsAfter(journal, null).map((e) => e.id)).toEqual([1, 2, 3]);
  });

  it("sanitiza priceNet/comissão no stream público e respeita lastEventId", async () => {
    async function* makeEvents(): AsyncGenerator<InfoteraStreamEvent> {
      yield {
        type: "offer_batch",
        atMs: 100,
        sequence: 1,
        hotels: [
          {
            hotel: {
              externalCode: "H-1",
              giataCode: "G-1",
              name: "Hotel Beira Mar",
              city: "Maceió",
              stars: 4,
              imageUrls: ["https://cdn.exemplo.com/h1.jpg"],
              rooms: [
                {
                  code: "R1",
                  name: "Luxo",
                  priceNetCents: 99900,
                  commissionPayableCents: 12000,
                  priceSellingCents: 125000,
                  currency: "BRL",
                },
              ],
            } as any,
            lowestFareCents: 125000,
            currency: "BRL",
          },
        ] as any,
        flights: [],
        services: [],
      };
      yield {
        type: "done",
        atMs: 250,
        totalHotels: 1,
        totalFlights: 0,
        totalServices: 0,
      } as any;
    }

    const committed: QuoteSseEnvelope[] = [];
    const response = createQuoteSseResponse({
      sessionId: "qs-live",
      source: makeEvents(),
      onEventCommitted: (env) => committed.push(env),
    });

    expect(response.headers.get("Content-Type")).toContain("text/event-stream");
    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
    const body = await response.text();
    expect(body).toContain("id: 1");
    expect(body).toContain("Hotel Beira Mar");
    expect(body).not.toContain("priceNet");
    expect(body).not.toContain("commission");
    expect(committed).toHaveLength(2);
    expect(committed[0].id).toBe(1);
    expect(committed[1].id).toBe(2);

    const replayedResponse = createQuoteSseResponse({
      sessionId: "qs-live",
      source: makeEvents(),
      lastEventId: "1",
    });
    const replayedBody = await replayedResponse.text();
    expect(replayedBody).not.toContain("id: 1\n");
    expect(replayedBody).toContain("id: 2\n");
  });
});

describe("TravelMenuB2cConfigPanel static contract & design lint guard", () => {
  const panelPath = resolve(
    process.cwd(),
    "src/components/tourism/quotes/TravelMenuB2cConfigPanel.tsx",
  );
  const hostPath = resolve(
    process.cwd(),
    "src/components/admin/infotravel-integration-panel.tsx",
  );
  const panelSrc = readFileSync(panelPath, "utf-8");
  const hostSrc = readFileSync(hostPath, "utf-8");

  it("conecta todas as 3 funções BFF e está montado em InfotravelIntegrationPanel", () => {
    expect(panelSrc).toContain("getTravelMenuB2cConfigFn");
    expect(panelSrc).toContain("saveTravelMenuB2cConfigFn");
    expect(panelSrc).toContain("searchTravelMenuLiveQuoteFn");
    expect(hostSrc).toContain("TravelMenuB2cConfigPanel");
  });

  it("não contém credenciais/hosts de terceiros hardcoded nem violações P0/P1 de design lint", () => {
    expect(panelSrc).not.toMatch(/online\.orinter\.com\.br/i);
    expect(panelSrc).not.toMatch(/\b18849\b/);
    expect(panelSrc).not.toMatch(/B23952B8F0A5D154ED5FF89962FE74B4/i);
    expect(panelSrc).not.toMatch(/!important/);
    expect(panelSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(panelSrc).not.toMatch(/-\[\d+px\]/);
    expect(panelSrc).toContain("item.priceCents");
    expect(panelSrc).toContain("item.matchKey");
    expect(panelSrc).toContain("h-11 min-h-11");
    expect(panelSrc).toContain("focus-visible:ring-2");
    expect(panelSrc).toContain("Skeleton");
    expect(panelSrc).toContain('role="alert"');
  });
});
