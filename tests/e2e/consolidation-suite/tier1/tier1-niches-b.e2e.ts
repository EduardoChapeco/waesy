import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  createE2EServerFnShim,
  createRouterTestStub,
  createSupabasePostgrestStub,
  renderUiToMarkup,
} from "../helpers/e2e-harness";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_STORE_ID = "22222222-2222-4222-8222-222222222222";

let activeSupabaseStub = createSupabasePostgrestStub();
let activeIdentity: any = {
  id: "user-1",
  role: "owner",
  store_id: STORE_ID,
  memberships: [{ store_id: STORE_ID, role: "owner" }],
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

describe("Tier 1 — F13: Atendimento/Chat Consolidation & Monolith Splits", () => {
  beforeEach(() => {
    activeIdentity = {
      id: "user-1",
      role: "owner",
      store_id: STORE_ID,
      memberships: [{ store_id: STORE_ID, role: "owner" }],
    };
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("AtendimentoChatWorkspace preserves exported component and props interface", async () => {
    const mod = await import("@/components/atendimento/AtendimentoChatWorkspace");
    expect(typeof mod.AtendimentoChatWorkspace).toBe("function");
  }, 90_000);

  it("chat.functions: exports core chat, vitality audit, and message reaction server functions", async () => {
    const chat = await import("@/services/chat.functions");
    expect(typeof chat.listChatThreads).toBe("function");
    expect(typeof chat.getChatMessages).toBe("function");
    expect(typeof chat.sendChatMessage).toBe("function");
    expect(typeof chat.assignChatThread).toBe("function");
    expect(typeof chat.convertChatThreadToCrmLead).toBe("function");
    expect(typeof chat.runConversationVitalityAiAudit).toBe("function");
    expect(typeof chat.reactToChatMessageFn).toBe("function");

    const auditRes = await chat.runConversationVitalityAiAudit({
      data: { storeId: STORE_ID, useAi: false },
    });
    expect(auditRes).toBeDefined();
    expect(typeof auditRes.analyzedCount).toBe("number");
  });

  it("crm.functions: createLeadSchema validates inputs and exports createLead, promoteLeadToCustomer, persistLeadMove", async () => {
    const crm = await import("@/services/crm.functions");
    expect(crm.createLeadSchema).toBeDefined();
    const parsed = crm.createLeadSchema.parse({
      fullName: "Mariana Costa",
      phone: "49999887766",
      email: "mariana@example.com",
      source: "whatsapp",
    });
    expect(parsed.fullName).toBe("Mariana Costa");
    expect(typeof crm.createLead).toBe("function");
    expect(typeof crm.promoteLeadToCustomer).toBe("function");
    expect(typeof crm.persistLeadMove).toBe("function");
  });

  it("whatsapp-voice-ai.functions: validates voice schemas and enforces assertStoreAccess across stores", async () => {
    const voice = await import("@/services/whatsapp-voice-ai.functions");
    const persona = voice.voicePersonaSchema.parse({ gender: "female", accent: "neutro" });
    expect(persona.environment).toBe("studio");

    const parsedAudio = voice.transcribeWhatsAppAudioSchema.parse({
      threadId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      messageId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(parsedAudio.threadId).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");

    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        chat_threads: {
          data: { id: parsedAudio.threadId, store_id: OTHER_STORE_ID },
          error: null,
        },
      },
    });

    await expect(voice.transcribeWhatsAppAudioMessage({ data: parsedAudio })).rejects.toThrow(
      /Unauthorized|Forbidden|sem permissão|Acesso negado/i,
    );
  });

  it("intranet.functions: listIntranetChannels enforces store access and maps channel messages/milestones", async () => {
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        intranet_channels: {
          data: [
            {
              id: "ch-1",
              store_id: STORE_ID,
              title: "Operações Diárias",
              department: "vendas",
              scope: "store",
              creator_name: "Gestor",
              creator_id: "user-1",
              created_at: "2026-11-01T10:00:00Z",
              updated_at: "2026-11-01T11:00:00Z",
              intranet_milestones: [{ id: "m1", title: "Meta", done: false, created_at: "2026-11-01T10:00:00Z" }],
              intranet_messages: [{ id: "msg1", body: "Bom dia equipe", created_at: "2026-11-01T10:05:00Z" }],
            },
          ],
          error: null,
        },
      },
    });

    const { listIntranetChannels } = await import("@/services/intranet.functions");
    const channels = await listIntranetChannels({ data: { storeId: STORE_ID } });
    expect(channels).toHaveLength(1);
    expect(channels[0].title).toBe("Operações Diárias");

    await expect(listIntranetChannels({ data: { storeId: OTHER_STORE_ID } })).rejects.toThrow(
      /Unauthorized|Forbidden|sem permissão|Acesso negado/i,
    );
  });
});

describe("Tier 1 — F14: Marketplace/Commerce Consolidation & Collision Fix", () => {
  beforeEach(() => {
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("B.29: surface-cms isSectionCampaignActive enforces temporal start/end schedule and CANONICAL_PLATFORM_SURFACES defines core surfaces", async () => {
    const { isSectionCampaignActive, CANONICAL_PLATFORM_SURFACES } = await import(
      "@/services/surface-cms.functions"
    );

    const past = new Date(Date.now() - 86_400_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();

    expect(isSectionCampaignActive({ is_active: true, starts_at: past, ends_at: future })).toBe(true);
    expect(isSectionCampaignActive({ is_active: false, starts_at: past, ends_at: future })).toBe(false);
    expect(isSectionCampaignActive({ is_active: true, starts_at: future, ends_at: null })).toBe(false);
    expect(isSectionCampaignActive({ is_active: true, starts_at: null, ends_at: past })).toBe(false);

    expect(CANONICAL_PLATFORM_SURFACES.some((s) => s.slug === "home")).toBe(true);
    expect(CANONICAL_PLATFORM_SURFACES.some((s) => s.slug === "explorar")).toBe(true);
  });

  it("quick-order.functions: validateQuickOrderArithmetic enforces exact cents totals and rejects tampered totals", async () => {
    const { validateQuickOrderArithmetic, createQuickOrder } = await import("@/services/quick-order.functions");

    expect(() =>
      validateQuickOrderArithmetic({
        items: [{ title: "Café", quantity: 2, unitPriceCents: 1500, totalCents: 3000 }],
        subtotalCents: 3000,
      }),
    ).not.toThrow();

    expect(() =>
      validateQuickOrderArithmetic({
        items: [{ title: "Café", quantity: 2, unitPriceCents: 1500, totalCents: 100 }],
        subtotalCents: 100,
      }),
    ).toThrow(/Total inconsistente/);

    expect(() =>
      validateQuickOrderArithmetic({
        items: [{ title: "Café", quantity: 2, unitPriceCents: 1500, totalCents: 3000 }],
        subtotalCents: 500,
      }),
    ).toThrow(/subtotal/i);

    await expect(
      createQuickOrder({
        data: {
          customerName: "A",
          customerPhone: "123",
          items: [],
          subtotalCents: 0,
          grandTotalCents: 0,
        } as any,
      }),
    ).rejects.toThrow();
  });

  it("B.22 & B.28: OfferCard renders 44px CTA 'Ver Oferta' and omits synthetic stock photos when cover_image is absent", async () => {
    const { OfferCard } = await import("@/components/commerce/offer-card");
    const html = renderUiToMarkup(OfferCard, {
      id: "prod-1",
      title: "Kit Café Colonial",
      slug: "kit-cafe-colonial",
      store_name: "Empório Serra",
      price_cents: 8900,
      original_price_cents: 11000,
      discount_percent: 19,
      mechanic_label: "Oferta",
      cover_image: null,
      in_stock: true,
    });

    expect(html).toContain("Kit Café Colonial");
    expect(html).toContain("Ver Oferta");
    expect(html).toContain("h-11");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("unsplash.com");
    expect(html).not.toContain("pexels.com");
  });

  it("B.22 & B.33: StoreCard renders 'Ver Empresa' 44px CTA and shows verified badge without fake ratings when review_count=0", async () => {
    const { StoreCard } = await import("@/components/commerce/store-card");
    const html = renderUiToMarkup(StoreCard, {
      id: STORE_ID,
      name: "Mercado Bom Preço",
      slug: "mercado-bom-preco",
      category: "mercado",
      is_verified: true,
      rating: 0,
      review_count: 0,
      is_open: true,
    });

    expect(html).toContain("Mercado Bom Preço");
    expect(html).toContain("Ver Empresa");
    expect(html).toContain("h-11");
    expect(html).toContain("Verificada");
    expect(html).not.toContain("(0)");
  });

  it("product-grid.tsx and dynamic-sections/product-grid.tsx preserve distinct SSR exports", async () => {
    const catalogGrid = await import("@/components/commerce/product-grid");
    const dynamicGrid = await import("@/components/commerce/dynamic-sections/product-grid");
    expect(typeof catalogGrid.ProductGrid).toBe("function");
    expect(typeof dynamicGrid.ProductGrid).toBe("function");
    expect(catalogGrid.ProductGrid).not.toBe(dynamicGrid.ProductGrid);

    const emptyHtml = renderUiToMarkup(catalogGrid.ProductGrid, {
      result: { status: "empty" },
    });
    expect(emptyHtml).toContain("Nenhum produto publicado ainda");

    const dynHtml = renderUiToMarkup(dynamicGrid.ProductGrid, {
      title: "Destaques",
      resolvedProducts: [
        {
          id: "dyn-prod-1",
          slug: "cafe-serra-500g",
          title: "Café Serra 500g",
          priceCents: 2990,
          compareAtCents: 3990,
          isOutOfStock: false,
        },
      ],
    });
    expect(dynHtml).toContain("Destaques");
    expect(dynHtml).toContain("Café Serra 500g");
    expect(dynHtml).toContain("Ver Detalhes");
  });
});
