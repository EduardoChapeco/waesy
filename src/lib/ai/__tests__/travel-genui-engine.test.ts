import { describe, expect, it } from "vitest";
import {
  buildCanonicalPlaceHref,
  buildNavigationDeepLinks,
  estimateLegBetweenPlaces,
  extractPlaceIdsFromBlocks,
  GenuiStreamEventSchema,
  haversineDistanceKm,
  hydrateVisualPlaceDto,
  slugifyCanonicalPlace,
  UIArtifactBlockSchema,
  type HydratedCanonicalPlaceDTO,
} from "@/lib/ai/genui-travel-schema";
import {
  canPersistField,
  getFieldPermission,
  isPlaceFreshnessValid,
} from "@/lib/ai/source-policy-registry";
import { adaptVisualArtifactToWhatsAppText } from "@/lib/ai/visual-document-whatsapp";
import { composeDeterministicDestinationGuide } from "@/services/canonical-places.functions";
import {
  buildGoogleCalendarEventUrl,
  generateTripIcsContent,
} from "@/services/travel-calendar-export";
import { listRuntimeSkills } from "@/lib/ai/skill-registry";

const UUID = {
  city: "11111111-1111-4111-8111-111111111101",
  pelourinho: "11111111-1111-4111-8111-111111111102",
  elevador: "11111111-1111-4111-8111-111111111103",
  beach1: "11111111-1111-4111-8111-111111111104",
  beach2: "11111111-1111-4111-8111-111111111105",
  island: "11111111-1111-4111-8111-111111111106",
  gem: "11111111-1111-4111-8111-111111111107",
  itin: "22222222-2222-4222-8222-222222222201",
};

function makePlace(overrides: Partial<HydratedCanonicalPlaceDTO>): HydratedCanonicalPlaceDTO {
  return hydrateVisualPlaceDto({
    id: UUID.pelourinho,
    entity_type: "attraction",
    canonical_slug: "pelourinho",
    name: "Pelourinho",
    neighborhood: "Centro Histórico",
    city_name: "Salvador",
    state_code: "BA",
    latitude: -12.9718,
    longitude: -38.5089,
    visual_assets: { cover_image_url: "https://example.com/pelo.jpg" },
    factual_data: { free_entry: true, avg_duration_minutes: 120 },
    editorial_data: { short_summary: "Centro histórico colorido e patrimônio da humanidade." },
    ...overrides,
  });
}

describe("Travel Generative UI Engine & Canonical Destination Graph", () => {
  it("valida todos os 14 schemas de UIArtifactBlockSchema e eventos de streaming", () => {
    const samples = [
      { type: "hero_mosaic", title: "Salvador", destinationPlaceId: UUID.city, photoPlaceIds: [UUID.pelourinho] },
      { type: "hero_entity_banner", placeId: UUID.pelourinho, showLogo: true, showStars: true, showPriceTier: true, actions: ["view_map", "directions"] },
      { type: "interactive_circuit_map", title: "Circuitos", groups: [{ groupId: "g1", label: "Centro", placeIds: [UUID.pelourinho, UUID.elevador], transportMode: "walk", drawRoutePolyline: true }] },
      { type: "logistics_matrix_table", rows: [{ circuitLabel: "C1", region: "Centro", movementEstimate: "1,2 km a pé" }] },
      { type: "section_bento_strip", indexNumber: 1, title: "Centro", photoPlaceIds: [UUID.pelourinho] },
      { type: "place_card_grid_2col", items: [{ placeId: UUID.pelourinho }] },
      { type: "featured_full_card", placeId: UUID.beach1 },
      { type: "compact_horizontal_list", items: [{ placeId: UUID.gem, badge: { label: "Novidade", tone: "secret" } }] },
      { type: "hotel_detail_card", placeId: UUID.elevador },
      { type: "restaurant_detail_card", placeId: UUID.gem },
      { type: "decision_comparison_table", title: "Praias", columns: ["Praia", "Melhor para"], rows: [{ placeId: UUID.beach1, cells: ["Porto da Barra", "Águas calmas"] }] },
      { type: "insider_secret_callout", tone: "secret_tip", title: "Dicas", bullets: ["Chegue cedo"] },
      { type: "priority_ranking_card", title: "Top", items: [{ rank: 1, placeId: UUID.pelourinho, label: "Pelourinho", reason: "Essencial" }] },
      { type: "day_by_day_planner_board", itineraryId: UUID.itin },
    ];
    for (const s of samples) {
      expect(UIArtifactBlockSchema.safeParse(s).success).toBe(true);
    }

    expect(
      GenuiStreamEventSchema.safeParse({
        event: "thinking_step",
        stepId: "s1",
        phase: "checking_canonical_db",
        label: "Consultando base canônica...",
      }).success,
    ).toBe(true);
  });

  it("reutiliza rotas canônicas globais existentes sem duplicar páginas", () => {
    expect(
      buildCanonicalPlaceHref({
        entity_type: "hotel",
        canonical_slug: "fasano-salvador",
        global_hotel_id: UUID.city,
      }),
    ).toBe("/turismo/hoteis/fasano-salvador");

    expect(
      buildCanonicalPlaceHref({
        entity_type: "city",
        canonical_slug: "salvador",
        destination_id: UUID.city,
      }),
    ).toBe("/turismo/destinos/salvador");

    expect(
      buildCanonicalPlaceHref({
        entity_type: "restaurant",
        canonical_slug: "casa-de-tereza",
        directory_listing_id: UUID.city,
      }),
    ).toBe("/places/casa-de-tereza");

    expect(
      buildCanonicalPlaceHref({
        entity_type: "beach",
        canonical_slug: "porto-da-barra",
      }),
    ).toBe("/turismo/lugares/porto-da-barra");
  });

  it("trata travessia marítima sem traçar rota rodoviária falsa e lida com coords ausentes", () => {
    const pelo = makePlace({});
    const elev = makePlace({ id: UUID.elevador, name: "Elevador Lacerda", latitude: -12.9746, longitude: -38.5131 });
    const ilha = makePlace({ id: UUID.island, name: "Ilha dos Frades", latitude: -12.785, longitude: -38.636 });
    const semCoord = makePlace({ id: UUID.gem, name: "Galeria Secreta", latitude: null, longitude: null });

    expect(estimateLegBetweenPlaces(pelo, elev).mode).toBe("walk");
    expect(estimateLegBetweenPlaces(pelo, ilha).mode).toBe("boat");
    expect(estimateLegBetweenPlaces(pelo, semCoord).mode).toBe("unavailable");
    expect(haversineDistanceKm(pelo.latitude, pelo.longitude, semCoord.latitude, semCoord.longitude)).toBeNull();
  });

  it("gera deep links seguros para Google Maps, Waze e Apple Maps", () => {
    const links = buildNavigationDeepLinks({ name: "Pelourinho", latitude: -12.9718, longitude: -38.5089 });
    expect(links.google_maps).toContain("-12.9718,-38.5089");
    expect(links.waze).toContain("-12.9718,-38.5089");
    expect(links.apple_maps).toContain("-12.9718,-38.5089");
  });

  it("aplica Source Policy Registry (default deny e TTL diferenciado)", () => {
    expect(canPersistField("google_places", "google_place_id")).toBe(true);
    expect(canPersistField("google_places", "reviews")).toBe(false);
    expect(getFieldPermission("google_places", "unknown_field")).toBe("deny");
    expect(getFieldPermission("reddit", "author_pii")).toBe("deny");
    expect(canPersistField("official_site", "hours")).toBe(true);

    const fresh = isPlaceFreshnessValid({
      editorial_updated_at: new Date().toISOString(),
      factual_updated_at: new Date().toISOString(),
      volatile_updated_at: new Date().toISOString(),
    });
    expect(fresh.needsRefresh).toBe(false);

    const stale = isPlaceFreshnessValid({
      editorial_updated_at: new Date().toISOString(),
      factual_updated_at: new Date().toISOString(),
      volatile_updated_at: "2020-01-01T00:00:00.000Z",
    });
    expect(stale.volatile).toBe(false);
    expect(stale.needsRefresh).toBe(true);
  });

  it("compõe guia visual completo de Salvador com 0 tokens de LLM e deduplica IDs", () => {
    const city = makePlace({ id: UUID.city, entity_type: "city", canonical_slug: "salvador", name: "Salvador" });
    const places = [
      makePlace({ id: UUID.pelourinho, name: "Pelourinho", neighborhood: "Centro Histórico" }),
      makePlace({ id: UUID.elevador, name: "Elevador Lacerda", neighborhood: "Centro Histórico", latitude: -12.9746, longitude: -38.5131 }),
      makePlace({ id: UUID.beach1, entity_type: "beach", name: "Porto da Barra", neighborhood: "Barra", latitude: -13.0033, longitude: -38.5328 }),
      makePlace({ id: UUID.beach2, entity_type: "beach", name: "Praia do Flamengo", neighborhood: "Orla Norte", latitude: -12.9277, longitude: -38.3204 }),
      makePlace({ id: UUID.island, entity_type: "beach", name: "Ilha dos Frades", neighborhood: "Baía de Todos os Santos", latitude: -12.785, longitude: -38.636 }),
      makePlace({ id: UUID.gem, entity_type: "hidden_gem", name: "Galeria Mercado", neighborhood: "Comércio", editorial_data: { is_hidden_gem: true, insider_secret_tip: "Subsolo com arte contemporânea." } }),
    ];

    const blocks = composeDeterministicDestinationGuide({ destinationPlace: city, places });
    const types = blocks.map((b) => b.type);

    expect(types).toContain("hero_mosaic");
    expect(types).toContain("interactive_circuit_map");
    expect(types).toContain("logistics_matrix_table");
    expect(types).toContain("section_bento_strip");
    expect(types).toContain("decision_comparison_table");
    expect(types).toContain("compact_horizontal_list");
    expect(types).toContain("insider_secret_callout");
    expect(types).toContain("priority_ranking_card");

    const mapBlock = blocks.find((b) => b.type === "interactive_circuit_map");
    if (mapBlock && mapBlock.type === "interactive_circuit_map") {
      const islandGroup = mapBlock.groups.find((g) => g.placeIds.includes(UUID.island));
      expect(islandGroup?.transportMode).toBe("boat_ferry");
      expect(islandGroup?.drawRoutePolyline).toBe(false);
    }

    const extracted = extractPlaceIdsFromBlocks(blocks);
    expect(new Set(extracted).size).toBe(extracted.length);
    expect(extracted).toContain(UUID.pelourinho);
    expect(slugifyCanonicalPlace("Santo Antônio Além do Carmo")).toBe("santo-antonio-alem-do-carmo");
  });

  it("adapta artifact visual para WhatsApp e exporta roteiro dia a dia para .ics / Google Agenda", () => {
    const place = makePlace({ id: UUID.pelourinho, name: "Pelourinho" });
    const waText = adaptVisualArtifactToWhatsAppText(
      {
        artifactType: "destination_guide",
        schemaVersion: 1,
        title: "Guia de Salvador",
        blocks: [{ type: "place_card_grid_2col", items: [{ placeId: UUID.pelourinho, allowQuickActions: true }] }],
        placesById: { [UUID.pelourinho]: place },
      },
      { shareUrl: "https://turis.waesy.com.br/viajante/viagem/123" },
    );
    expect(waText).toContain("*Guia de Salvador*");
    expect(waText).toContain("Pelourinho");
    expect(waText).toContain("https://turis.waesy.com.br/viajante/viagem/123");
    expect(waText).not.toContain("<div");

    const ics = generateTripIcsContent({
      reservationCode: "TRIP123",
      destination: "Salvador",
      operatorName: "Waesy",
      travelStartDate: "2026-12-22",
      itineraryStops: [
        {
          id: "stop-1",
          title: "Pelourinho",
          date: "2026-12-22",
          startTime: "09:30",
          durationMinutes: 120,
          location: "Centro Histórico, Salvador",
        },
      ],
    });
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("SUMMARY:Pelourinho");
    expect(ics).toContain("DTSTART:20261222T093000");
    expect(ics).toContain("DTEND:20261222T113000");

    const gcal = buildGoogleCalendarEventUrl({
      title: "Pelourinho",
      date: "2026-12-22",
      startTime: "09:30",
      durationMinutes: 90,
      location: "Salvador, BA",
    });
    expect(gcal).toContain("calendar.google.com/calendar/render");
    expect(gcal).toContain("dates=20261222T093000%2F20261222T110000");
  });

  it("registra as novas skills canônicas no skill-registry", () => {
    const slugs = listRuntimeSkills("copilot").map((s) => s.slug);
    expect(slugs).toContain("travel-canonical-research");
    expect(slugs).toContain("genui-visual-composition");
  });
});
