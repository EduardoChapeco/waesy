import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildVisualBlocksForSdrContext,
  buildVisualBlocksFromMcpTool,
  buildVisualBlocksFromPlaces,
  buildVisualBlocksFromPlatformCards,
  hasValidCoordinates,
  sanitizeVisualInternalHref,
  sanitizeVisualMediaUrl,
} from "@/lib/ai/visual-blocks";
import { WidgetRegistry } from "@/design-system/copilot/widget-registry";
import { parseSafeVisualFenceBlock } from "@/components/chat/copilot-message-renderer";
import { getNicheChatProfile } from "@/lib/ai/niche-chat-prompts";
import { UNIFIED_NICHE_SPECS, type UnifiedNicheId } from "@/lib/niches/niche-ssot";

describe("SPEC-20261209: Superficies Visuais Generativas E2E para Todas as IAs Waesy", () => {
  it("1. Sanitiza coordenadas, URLs de midia e rotas internas bloqueando XSS e coordenadas falsas", () => {
    expect(hasValidCoordinates(-26.7254, -53.5194)).toBe(true);
    expect(hasValidCoordinates(0, 0)).toBe(false);
    expect(hasValidCoordinates(Number.NaN, -53.5)).toBe(false);
    expect(hasValidCoordinates(95, -53.5)).toBe(false);

    expect(sanitizeVisualMediaUrl("https://cdn.waesy.com/img.webp")).toBe("https://cdn.waesy.com/img.webp");
    expect(sanitizeVisualMediaUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeVisualMediaUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeVisualMediaUrl("//evil.example.com/a.png")).toBeNull();

    expect(sanitizeVisualInternalHref("/loja/excelencia-tour")).toBe("/loja/excelencia-tour");
    expect(sanitizeVisualInternalHref("//evil.example.com")).toBeNull();
    expect(sanitizeVisualInternalHref("/loja/../admin")).toBeNull();
  });

  it("2. buildVisualBlocksFromPlatformCards gera visual_bento_grid + interactive_map apenas quando ha coordenadas reais", () => {
    const blocksWithCoords = buildVisualBlocksFromPlatformCards(
      [
        {
          id: "store:1",
          kind: "store",
          title: "Cafe da Praca",
          category: "Cafeteria",
          address: "Rua XV, 120",
          lat: -26.725,
          lng: -53.519,
          whatsapp: "49999990000",
          verified: true,
          image_url: "https://cdn.waesy.com/cafe.jpg",
          action: { id: "a1", label: "Ver loja", action_type: "navigate", payload: { href: "/loja/cafe-da-praca" } },
        },
        {
          id: "product:2",
          kind: "product",
          title: "Cappuccino Artesanal",
          price_cents: 1800,
          image_url: "javascript:alert(1)",
        },
      ],
      { query: "cafe", city: "Sao Miguel do Oeste" },
    );

    expect(blocksWithCoords.map((b) => b.type)).toEqual(["visual_bento_grid", "interactive_map"]);
    expect(blocksWithCoords[0].data.items[1].image_url).toBeNull();
    expect(blocksWithCoords[1].data.places).toHaveLength(1);
    expect(blocksWithCoords[1].data.places[0].name).toBe("Cafe da Praca");

    const blocksWithoutCoords = buildVisualBlocksFromPlatformCards([
      { id: "product:3", kind: "product", title: "Pacote Serra", price_cents: 129000 },
    ]);
    expect(blocksWithoutCoords.map((b) => b.type)).toEqual(["visual_bento_grid"]);
  });

  it("3. buildVisualBlocksFromPlaces seleciona place_spotlight para 1 local e interactive_map para multiplos locais", () => {
    const single = buildVisualBlocksFromPlaces([
      { id: "s1", name: "Excelencia Tour", address: "Av. Brasil, 500", lat: -26.72, lng: -53.51, slug: "excelencia-tour" },
    ]);
    expect(single).toHaveLength(1);
    expect(single[0].type).toBe("place_spotlight");
    expect(single[0].data.href).toBe("/loja/excelencia-tour");

    const multi = buildVisualBlocksFromPlaces([
      { id: "s1", name: "Local 1", lat: -26.72, lng: -53.51 },
      { id: "s2", name: "Local 2", lat: -26.73, lng: -53.52 },
    ]);
    expect(multi).toHaveLength(1);
    expect(multi[0].type).toBe("interactive_map");
    expect(multi[0].data.places).toHaveLength(2);
  });

  it("4. buildVisualBlocksFromMcpTool traduz ferramentas MCP reais de locais, catalogo e executive_pulse em blocos visuais", () => {
    const placeBlocks = buildVisualBlocksFromMcpTool("geo_search_places", {
      title: "Hoteis em Gramado",
      places: [
        { id: "h1", name: "Hotel Centro", lat: -29.37, lng: -50.87 },
        { id: "h2", name: "Pousada Lago", lat: -29.38, lng: -50.88 },
      ],
    });
    expect(placeBlocks[0].type).toBe("interactive_map");

    const pulseBlocks = buildVisualBlocksFromMcpTool("get_store_executive_pulse", {
      title: "Pulso Executivo",
      totalRevenueCents: 450000,
      ordersCount: 18,
      breakdowns: [
        { label: "Pix", value: 3000, percentage: 67 },
        { label: "Cartao", value: 1500, percentage: 33 },
      ],
    });
    expect(pulseBlocks.map((b) => b.type)).toEqual(["kpi_dashboard", "inline_chart"]);
  });

  it("5. buildVisualBlocksForSdrContext gera blocos visuais ancorados no DB e omite tudo em saudacao simples", () => {
    const casual = buildVisualBlocksForSdrContext({
      userQuestion: "Oi, tudo bem?",
      store: { id: "s1", name: "Loja A" },
    });
    expect(casual).toBeUndefined();

    const loc = buildVisualBlocksForSdrContext({
      userQuestion: "Onde fica e qual o horario de atendimento?",
      store: {
        id: "s1",
        name: "Excelencia Tour",
        slug: "excelencia-tour",
        address: "Rua Central, 100",
        city: "Sao Miguel do Oeste",
        state: "SC",
        lat: -26.725,
        lng: -53.519,
        whatsapp: "49999990000",
      },
      workingHoursSummary: "Seg-Sex 08:00-18:00",
    });
    expect(loc?.blocks[0].type).toBe("place_spotlight");
    expect(loc?.blocks[0].data.working_hours).toBe("Seg-Sex 08:00-18:00");

    const gallery = buildVisualBlocksForSdrContext({
      userQuestion: "Pode mostrar fotos reais do hotel?",
      item: {
        id: "p1",
        title: "Resort Termas",
        images: ["https://cdn.waesy.com/1.jpg", "https://cdn.waesy.com/2.jpg"],
      },
    });
    expect(gallery?.blocks[0].type).toBe("media_gallery");

    const compare = buildVisualBlocksForSdrContext({
      userQuestion: "Compare esse pacote com outras opcoes disponiveis",
      item: { id: "p1", title: "Pacote A", priceCents: 150000 },
      complementaryProducts: [
        { id: "p2", title: "Pacote B", price_cents: 199000, slug: "pacote-b" },
      ],
    });
    expect(compare?.blocks[0].type).toBe("comparison_matrix");

    const payment = buildVisualBlocksForSdrContext({
      userQuestion: "Aceita Pix ou parcelamento no cartao?",
      store: { id: "s1", name: "Loja A", paymentInstructions: "5% off no Pix ou 12x sem juros" },
    });
    expect(payment?.blocks[0].type).toBe("summary_card");
  });

  it("6. WidgetRegistry registra os 7 novos widgets visuais canônicos", () => {
    const names = WidgetRegistry.list();
    for (const expected of [
      "interactive-map",
      "visual-bento-grid",
      "place-spotlight",
      "kpi-dashboard",
      "inline-chart",
      "comparison-matrix",
      "media-gallery",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("7. Consumidores de IA (Copilot, Drawer, SDR, Studio e SSE) integram blocos visuais sem fallback fake", () => {
    const structuredView = fs.readFileSync(
      path.resolve("src/components/chat/structured-message-view.tsx"),
      "utf8",
    );
    expect(structuredView).toContain("InlineInteractiveMapBlock");
    expect(structuredView).toContain("VisualBentoGridBlock");
    expect(structuredView).toContain("PlaceSpotlightBlock");
    expect(structuredView).toContain("InlineKpiDashboardBlock");
    expect(structuredView).toContain("ComparisonMatrixBlock");
    expect(structuredView).toContain("MediaGalleryBlock");
    expect(structuredView).toContain("<MapLibreCanvas");
    expect(structuredView).not.toContain("place.is_open ?? true");

    const chatShell = fs.readFileSync(path.resolve("src/components/chat/ai-chat-shell.tsx"), "utf8");
    expect(chatShell).toContain("isValidWaesyInternalRoute(src.url)");

    const sdrClassified = fs.readFileSync(path.resolve("src/components/commerce/ai-sdr-chat.tsx"), "utf8");
    expect(sdrClassified).toContain("StructuredMessageView");
    expect(sdrClassified).toContain("CopilotMessageRenderer");

    const sdrProduct = fs.readFileSync(path.resolve("src/components/commerce/product-ai-sdr-chat.tsx"), "utf8");
    expect(sdrProduct).toContain("StructuredMessageView");
    expect(sdrProduct).toContain("CopilotMessageRenderer");

    const studioSim = fs.readFileSync(
      path.resolve("src/components/atendimento/ai/AiAgentStudioAndSimulator.tsx"),
      "utf8",
    );
    expect(studioSim).toContain("StructuredMessageView");
    expect(studioSim).toContain("CopilotMessageRenderer");

    const sseRoute = fs.readFileSync(path.resolve("src/routes/api.ai.stream.ts"), "utf8");
    expect(sseRoute).toContain("buildVisualBlocksFromPlatformCards");
  });

  it("8. parseSafeVisualFenceBlock aceita blocos waesy-visual validos e rejeita payloads malformados ou nao permitidos", () => {
    const valid = parseSafeVisualFenceBlock(
      JSON.stringify({
        type: "place_spotlight",
        data: { name: "Hotel Centro", city: "Gramado" },
      }),
    );
    expect(valid).toEqual({
      type: "place_spotlight",
      data: { name: "Hotel Centro", city: "Gramado" },
    });

    expect(parseSafeVisualFenceBlock('{"type":"script_exec","data":{}}')).toBeNull();
    expect(parseSafeVisualFenceBlock("not-json")).toBeNull();
    expect(parseSafeVisualFenceBlock('{"type":"interactive_map","data":[]}')).toBeNull();
  });

  it("9. Contratos SQL BFF: nenhuma query usa location_data, directory_listings.slug ou briefings.company inexistentes", () => {
    const sdrFn = fs.readFileSync(path.resolve("src/services/ai-sdr.functions.ts"), "utf8");
    expect(sdrFn).not.toContain("images, location_data");
    expect(sdrFn).toContain("location_lat, location_lng");

    const orchestrator = fs.readFileSync(
      path.resolve("src/services/copilot-react-orchestrator.ts"),
      "utf8",
    );
    expect(orchestrator).not.toContain(
      '.select("id, store_id, slug, business_name',
    );

    const knowledgeSrv = fs.readFileSync(
      path.resolve("src/services/store-knowledge.server.ts"),
      "utf8",
    );
    expect(knowledgeSrv).not.toContain('.select("company, audience, content")');
    expect(knowledgeSrv).toContain('.select("title, business_model, ideal_customer_profile, competitors")');

    const internalSearch = fs.readFileSync(
      path.resolve("src/services/copilot-internal-search.ts"),
      "utf8",
    );
    expect(internalSearch).toContain("row.location_lat ?? row.latitude ?? row.lat");
  });

  it("10. Propagacao Multi-Nicho SSOT: getNicheChatProfile cobre todos os 21 UnifiedNicheId sem vazamento cross-nicho", () => {
    const allNicheIds = Object.keys(UNIFIED_NICHE_SPECS) as UnifiedNicheId[];
    expect(allNicheIds.length).toBe(21);
    for (const nid of allNicheIds) {
      const profile = getNicheChatProfile(nid);
      expect(profile.nicheId).toBe(nid);
      expect(profile.sdrQuickChips.length).toBeGreaterThanOrEqual(3);
      expect(profile.simulatorPlaceholder.length).toBeGreaterThan(10);
      expect(profile.knowledgeDocTitlePlaceholder.length).toBeGreaterThan(5);
      expect(profile.buildSdrGreeting("Loja Teste", "Item X")).toContain("Loja Teste");

      if (nid !== "tourism") {
        expect(profile.showTourismSourceType).toBe(false);
        expect(profile.simulatorPlaceholder).not.toContain("Gramado");
      } else {
        expect(profile.showTourismSourceType).toBe(true);
      }
    }
  });

  it("11. Superficies UI de IA usam getNicheChatProfile sem hardcode de Gramado/bagagem fora do SSOT", () => {
    const studioSim = fs.readFileSync(
      path.resolve("src/components/atendimento/ai/AiAgentStudioAndSimulator.tsx"),
      "utf8",
    );
    expect(studioSim).toContain("getNicheChatProfile");
    expect(studioSim).not.toContain("Gramado");

    const kbPanel = fs.readFileSync(
      path.resolve("src/components/settings/company-knowledge-base-panel.tsx"),
      "utf8",
    );
    expect(kbPanel).toContain("getNicheChatProfile");
    expect(kbPanel).toContain("nicheChatProfile.showTourismSourceType");
    expect(kbPanel).not.toContain("Manual de Bagagem e Embarque");

    const sdrChat = fs.readFileSync(path.resolve("src/components/commerce/ai-sdr-chat.tsx"), "utf8");
    expect(sdrChat).toContain("getNicheChatProfile");

    const prodSdr = fs.readFileSync(
      path.resolve("src/components/commerce/product-ai-sdr-chat.tsx"),
      "utf8",
    );
    expect(prodSdr).toContain("getNicheChatProfile");
  });

  it("12. Copiloto irmao (classifieds) consome Brand Voice e rota BYOK possui loader try/catch", () => {
    const classifiedsFn = fs.readFileSync(
      path.resolve("src/services/classifieds.functions.ts"),
      "utf8",
    );
    expect(classifiedsFn).toContain("buildOperationalStoreAiBrief");
    expect(classifiedsFn).toContain("BRAND VOICE & RESTRIÇÕES DA EMPRESA");

    const byokRoute = fs.readFileSync(
      path.resolve("src/routes/workspace.configuracoes.ai.tsx"),
      "utf8",
    );
    expect(byokRoute).toContain("loader: async () =>");
    expect(byokRoute).toContain("try {");
  });
});
