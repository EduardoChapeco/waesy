import { describe, expect, it, vi, beforeEach } from "vitest";
import { extractClassifiedLeadContext } from "../lead-forms.functions";
import {
  maybeTriggerAutoQuoteWhatsAppOnLeadCreated,
  normalizeAgencyAutoQuoteSettings,
} from "../travel-auto-quote-whatsapp.server";
import { sendWithWhatsAppAdapter } from "../whatsapp-outbound-adapters.server";

function createMockDb(options: {
  autoQuoteSettings?: Record<string, any> | null;
  hasConnectedInstance?: boolean;
}) {
  const insertedOutbox: any[] = [];
  const insertedProposals: any[] = [];

  const db = {
    insertedOutbox,
    insertedProposals,
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        in() {
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
        async maybeSingle() {
          if (table === "stores") {
            return {
              data: {
                id: "11111111-1111-4111-8111-111111111111",
                name: "Excelência Tour",
                slug: "excelencia-tour",
                settings: options.autoQuoteSettings
                  ? { whatsapp_auto_quote: options.autoQuoteSettings }
                  : {},
              },
              error: null,
            };
          }
          if (table === "whatsapp_channel_instances") {
            return {
              data:
                options.hasConnectedInstance !== false
                  ? { id: "inst-1", provider: "evolution_api", status: "connected" }
                  : null,
              error: null,
            };
          }
          return { data: null, error: null };
        },
        insert(payload: any) {
          if (table === "travel_proposals") {
            insertedProposals.push(payload);
            return {
              select() {
                return {
                  async single() {
                    return {
                      data: { id: "prop-1", public_token: payload.public_token },
                      error: null,
                    };
                  },
                };
              },
            };
          }
          return { data: payload, error: null };
        },
        async upsert(payload: any) {
          if (table === "whatsapp_outbox") {
            insertedOutbox.push(payload);
          }
          return { data: payload, error: null };
        },
      };
    },
  };

  return db;
}

describe("Travel Auto-Quote & WhatsApp Carousel Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("extractClassifiedLeadContext extrai destino, datas, valor e imagens do pacote", () => {
    const ctx = extractClassifiedLeadContext({
      id: "cls-123",
      title: "Cancún All-Inclusive 7 Noites",
      city: "Chapecó",
      price_cents: 689000,
      niche_id: "tourism",
      images: ["https://cdn.example.com/cancun-1.jpg", "https://cdn.example.com/cancun-2.jpg"],
      attributes: {
        destination_city: "Cancún",
        departure_date: "2026-07-15",
        return_date: "2026-07-22",
      },
    });

    expect(ctx).toEqual({
      sourceListingTitle: "Cancún All-Inclusive 7 Noites",
      destination: "Cancún",
      travelStart: "2026-07-15",
      travelEnd: "2026-07-22",
      originCity: "Chapecó",
      estimatedValueCents: 689000,
      nicheId: "tourism",
      packageImages: ["https://cdn.example.com/cancun-1.jpg", "https://cdn.example.com/cancun-2.jpg"],
      packageUrl: "/classificados/cls-123",
    });
  });

  it("não dispara mensagem automática quando toggle da agência está desativado", async () => {
    const db = createMockDb({ autoQuoteSettings: { enabled: false } });
    const res = await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "11111111-1111-4111-8111-111111111111",
      leadId: "lead-1",
      recipientPhone: "+5549999999999",
      recipientName: "Maria",
      destination: "Cancún",
    });

    expect(res.dispatched).toBe(false);
    expect(res.reason).toBe("auto_quote_disabled");
    expect(db.insertedOutbox).toHaveLength(0);
  });

  it("rejeita disparo quando telefone do lead está ausente", async () => {
    const db = createMockDb({ autoQuoteSettings: { enabled: true } });
    const res = await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "11111111-1111-4111-8111-111111111111",
      leadId: "lead-2",
      recipientPhone: "",
      recipientName: "Sem Telefone",
      destination: "Cancún",
    });

    expect(res.dispatched).toBe(false);
    expect(res.reason).toBe("missing_phone");
  });

  it("gera página /proposta/:token e enfileira carrossel com imagens do pacote quando habilitado", async () => {
    const db = createMockDb({
      autoQuoteSettings: {
        enabled: true,
        autoQuoteGds: false,
        sendCarousel: true,
        sendWebProposalLink: true,
        templateShortcut: "carrossel_pacote_viagem",
      },
    });

    const res = await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
      storeId: "11111111-1111-4111-8111-111111111111",
      leadId: "lead-3",
      recipientPhone: "+5549999887766",
      recipientName: "Carlos Silva",
      destination: "Gramado",
      travelStart: "2026-08-10",
      travelEnd: "2026-08-14",
      estimatedValueCents: 245000,
      sourceListingId: "cls-gramado",
      sourceListingTitle: "Gramado Serra Gaúcha 4 Noites",
      customFields: {
        package_images: [
          "https://cdn.example.com/gramado-1.jpg",
          "https://cdn.example.com/gramado-2.jpg",
        ],
        package_url: "/classificados/cls-gramado",
      },
    });

    expect(res.dispatched).toBe(true);
    expect(res.proposalUrl).toContain("/proposta/prop_");
    expect(db.insertedProposals).toHaveLength(1);
    expect(db.insertedOutbox).toHaveLength(1);
    const outbox = db.insertedOutbox[0];
    expect(outbox.message_type).toBe("carousel");
    expect(outbox.payload.cards).toHaveLength(2);
    expect(outbox.payload.text).toContain("Carlos Silva");
    expect(outbox.payload.text).toContain("Gramado Serra Gaúcha 4 Noites");
    expect(outbox.payload.text).toContain(res.proposalUrl);
  });

  it("normalizeAgencyAutoQuoteSettings aplica defaults seguros", () => {
    const norm = normalizeAgencyAutoQuoteSettings(null);
    expect(norm.enabled).toBe(false);
    expect(norm.sendCarousel).toBe(true);
    expect(norm.gdsProviders).toEqual(["infotravel", "wooba"]);
  });

  it("sendWithWhatsAppAdapter envia carrossel via Evolution API com imagens e texto final", async () => {
    process.env.EVOLUTION_API_KEY = "test-key";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ key: { id: "evo_msg_1" } }), { status: 200 }),
    );

    const res = await sendWithWhatsAppAdapter(
      {
        id: "inst-1",
        provider: "evolution_api",
        external_instance_id: "waesy-main",
        public_config: { base_url: "https://evo.example.com" },
      } as any,
      {
        recipientPhone: "+5549999887766",
        messageType: "carousel",
        payload: {
          cards: [
            { title: "Card 1", subtitle: "R$ 2.450,00", imageUrl: "https://cdn.example.com/1.jpg" },
            { title: "Card 2", subtitle: "Hotel 4 estrelas", imageUrl: "https://cdn.example.com/2.jpg" },
          ],
          text: "Veja sua proposta: https://waesy.com.br/proposta/prop_123",
        },
      },
    );

    expect(res.externalMessageId).toBe("evo_msg_1");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
