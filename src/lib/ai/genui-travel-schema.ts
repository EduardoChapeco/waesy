/**
 * genui-travel-schema.ts
 * Contrato Zod canônico dos 14 componentes GenUI, Streaming Progressivo,
 * DTO de hidratação econômica em tokens, cálculo Haversine e deep links de navegação.
 * Módulo isomorfo: zero imports de DOM, React ou cliente Supabase.
 */

import { z } from "zod";
import { hasValidCoordinates, sanitizeVisualMediaUrl } from "./visual-blocks";

// ------------------------------------------------------------------------------
// 1. Taxonomia & DTOs de Entidade Canônica (Hidratação em Lote)
// ------------------------------------------------------------------------------
export const CanonicalEntityTypeSchema = z.enum([
  "country",
  "state",
  "city",
  "neighborhood",
  "beach",
  "park",
  "hotel",
  "restaurant",
  "bar_cafe",
  "museum_culture",
  "attraction",
  "tour_experience",
  "hidden_gem",
  "transport_hub",
]);

export type CanonicalEntityType = z.infer<typeof CanonicalEntityTypeSchema>;

export const PlaceTimeSlotSchema = z.enum([
  "morning",
  "lunch",
  "afternoon",
  "sunset",
  "dinner",
  "night",
  "anytime",
]);

export type PlaceTimeSlot = z.infer<typeof PlaceTimeSlotSchema>;

export const BadgeToneSchema = z.enum([
  "neutral",
  "culture",
  "nature",
  "food",
  "secret",
  "warning",
  "new",
]);

export const GenuiBadgeSchema = z.object({
  label: z.string().min(1).max(60),
  tone: BadgeToneSchema.default("neutral"),
});

export type GenuiBadge = z.infer<typeof GenuiBadgeSchema>;

export interface HydratedCanonicalPlaceDTO {
  id: string;
  parent_place_id?: string | null;
  entity_type: CanonicalEntityType;
  canonical_slug: string;
  name: string;
  aliases?: string[];
  canonical_href: string;
  destination_id?: string | null;
  global_hotel_id?: string | null;
  directory_listing_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address_formatted?: string | null;
  neighborhood?: string | null;
  city_name?: string | null;
  state_code?: string | null;
  country_code?: string | null;
  visual_assets: {
    logo_url?: string | null;
    cover_image_url?: string | null;
    dominant_color?: string | null;
    gallery?: Array<{
      url: string;
      caption?: string;
      source?: string;
      aspect?: string;
    }>;
  };
  factual_data: {
    star_rating?: number | null;
    price_tier?: "$" | "$$" | "$$$" | "$$$$" | string | null;
    avg_price_brl?: number | null;
    free_entry?: boolean | null;
    booking_required?: boolean | null;
    avg_duration_minutes?: number | null;
    opening_hours?: Record<string, string> | string | null;
    closed_days?: string[];
    amenities?: string[];
    cuisine_types?: string[];
    website_url?: string | null;
    phone?: string | null;
  };
  editorial_data: {
    headline?: string | null;
    short_summary?: string | null;
    full_synthesis?: string | null;
    best_time_to_visit?: string | null;
    insider_secret_tip?: string | null;
    pros?: string[];
    cons?: string[];
    vibe_tags?: string[];
    is_traditional?: boolean;
    is_hidden_gem?: boolean;
    accessibility_notes?: string | null;
  };
  external_rating?: number | null;
  external_review_count?: number;
  community_rating?: number | null;
  community_review_count?: number;
  times_added_count?: number;
  is_verified?: boolean;
  sources?: Array<{
    source_type: string;
    source_domain: string;
    source_url?: string | null;
    fetched_at?: string;
    confidence_score?: number;
  }>;
  navigation_links: {
    google_maps: string;
    waze: string;
    apple_maps: string;
  };
}

// ------------------------------------------------------------------------------
// 2. Contrato dos 14 Componentes GenUI (UIArtifactBlockSchema)
// ------------------------------------------------------------------------------
export const UIArtifactBlockSchema = z.discriminatedUnion("type", [
  // 1. Capa Editorial Assimétrica (3 fotos: 1 grande 2/3 + 2 empilhadas 1/3)
  z.object({
    type: z.literal("hero_mosaic"),
    title: z.string().min(1).max(160),
    subtitle: z.string().max(320).optional(),
    destinationPlaceId: z.string().uuid(),
    photoPlaceIds: z.array(z.string().uuid()).min(1).max(3),
    badges: z.array(GenuiBadgeSchema).max(6).optional(),
  }),

  // 2. Banner de Página Canônica (Hotel, Restaurante, Praia, Atração ou Cidade)
  z.object({
    type: z.literal("hero_entity_banner"),
    placeId: z.string().uuid(),
    showLogo: z.boolean().default(true),
    showStars: z.boolean().default(true),
    showPriceTier: z.boolean().default(true),
    actions: z
      .array(
        z.enum([
          "view_map",
          "directions",
          "add_to_itinerary",
          "save_favorite",
          "review",
        ]),
      )
      .default(["view_map", "directions", "add_to_itinerary"]),
  }),

  // 3. Mapa Interativo de Circuitos / Dias (suporta rotas a pé, carro e travessias de barco)
  z.object({
    type: z.literal("interactive_circuit_map"),
    title: z.string().min(1).max(140),
    groups: z
      .array(
        z.object({
          groupId: z.string().min(1).max(80),
          label: z.string().min(1).max(120),
          placeIds: z.array(z.string().uuid()).max(40),
          transportMode: z.enum(["walk", "drive", "boat_ferry", "mixed"]),
          drawRoutePolyline: z.boolean().default(true),
        }),
      )
      .min(1)
      .max(15),
    footnote: z.string().max(280).optional(),
  }),

  // 4. Tabela Logística de Circuitos / Deslocamentos
  z.object({
    type: z.literal("logistics_matrix_table"),
    title: z.string().max(120).optional(),
    rows: z
      .array(
        z.object({
          circuitLabel: z.string().min(1).max(120),
          region: z.string().min(1).max(120),
          movementEstimate: z.string().min(1).max(140),
        }),
      )
      .min(1)
      .max(20),
    footnote: z.string().max(280).optional(),
  }),

  // 5. Cabeçalho de Circuito / Dia com Faixa de 3 Fotos + Badges
  z.object({
    type: z.literal("section_bento_strip"),
    indexNumber: z.number().int().min(1).max(99).optional(),
    title: z.string().min(1).max(140),
    intro: z.string().max(400).optional(),
    photoPlaceIds: z.array(z.string().uuid()).max(3),
    badges: z.array(GenuiBadgeSchema).max(6).optional(),
  }),

  // 6. Grid 2 Colunas de Cards de Locais
  z.object({
    type: z.literal("place_card_grid_2col"),
    items: z
      .array(
        z.object({
          placeId: z.string().uuid(),
          contextualNote: z.string().max(200).optional(),
          allowQuickActions: z.boolean().default(true),
        }),
      )
      .min(1)
      .max(24),
  }),

  // 7. Card Editorial Full-Width
  z.object({
    type: z.literal("featured_full_card"),
    placeId: z.string().uuid(),
    highlightAngle: z.string().max(200).optional(),
  }),

  // 8. Lista Horizontal Compacta
  z.object({
    type: z.literal("compact_horizontal_list"),
    sectionTitle: z.string().max(120).optional(),
    items: z
      .array(
        z.object({
          placeId: z.string().uuid(),
          badge: GenuiBadgeSchema.optional(),
          contextualSummary: z.string().max(240).optional(),
        }),
      )
      .min(1)
      .max(20),
  }),

  // 9. Card Especializado de Hotel
  z.object({
    type: z.literal("hotel_detail_card"),
    placeId: z.string().uuid(),
    distanceToCenterNote: z.string().max(160).optional(),
  }),

  // 10. Card Especializado de Restaurante
  z.object({
    type: z.literal("restaurant_detail_card"),
    placeId: z.string().uuid(),
    signatureDishNote: z.string().max(180).optional(),
  }),

  // 11. Tabela Comparativa de Decisão
  z.object({
    type: z.literal("decision_comparison_table"),
    title: z.string().min(1).max(140),
    columns: z.union([
      z.tuple([z.string(), z.string()]),
      z.tuple([z.string(), z.string(), z.string()]),
    ]),
    rows: z
      .array(
        z.object({
          placeId: z.string().uuid().optional(),
          cells: z.array(z.string()).min(2).max(3),
        }),
      )
      .min(1)
      .max(20),
  }),

  // 12. Callout de Dica Secreta / Alerta Local
  z.object({
    type: z.literal("insider_secret_callout"),
    tone: z.enum(["secret_tip", "operational_alert", "saving_tip"]),
    title: z.string().min(1).max(140),
    bullets: z.array(z.string().min(1).max(320)).min(1).max(12),
    relatedPlaceIds: z.array(z.string().uuid()).max(10).optional(),
  }),

  // 13. Card Elevado de Prioridades
  z.object({
    type: z.literal("priority_ranking_card"),
    title: z.string().min(1).max(140),
    items: z
      .array(
        z.object({
          rank: z.number().int().min(1).max(20),
          placeId: z.string().uuid().optional(),
          label: z.string().min(1).max(120),
          reason: z.string().min(1).max(240),
        }),
      )
      .min(1)
      .max(12),
    planningWarning: z.string().max(280).optional(),
  }),

  // 14. Board Interativo Dia a Dia
  z.object({
    type: z.literal("day_by_day_planner_board"),
    itineraryId: z.string().uuid(),
    allowDragAndDrop: z.boolean().default(true),
    showHiddenDrawer: z.boolean().default(true),
  }),
]);

export type UIArtifactBlock = z.infer<typeof UIArtifactBlockSchema>;
export type UIArtifactBlockType = UIArtifactBlock["type"];

export const HydratedUIArtifactSchema = z.object({
  artifactType: z.enum([
    "destination_guide",
    "canonical_place_page",
    "custom_itinerary_view",
    "hotel_comparison",
    "sdr_rich_response",
    "copilot_visual_response",
  ]),
  schemaVersion: z.number().int().default(1),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  blocks: z.array(UIArtifactBlockSchema).max(40),
  /** Índice hidratado em lote (Token Economy: nunca reescrito pela LLM) */
  placesById: z.record(z.string(), z.custom<HydratedCanonicalPlaceDTO>()).default({}),
  disclaimer: z.string().optional(),
  tokensSavedEstimate: z.number().int().nonnegative().optional(),
});

export type HydratedUIArtifact = z.infer<typeof HydratedUIArtifactSchema>;

// ------------------------------------------------------------------------------
// 3. Protocolo de Streaming Progressivo (Compatível com src/lib/ai/sse.ts)
// ------------------------------------------------------------------------------
export const GenuiStreamEventSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("thinking_step"),
    stepId: z.string(),
    phase: z.enum([
      "checking_canonical_db",
      "clustering_routes",
      "researching_sources",
      "mining_local_tips",
      "composing_layout",
    ]),
    label: z.string(),
    sourcesCount: z.number().int().nonnegative().optional(),
    discoveredNames: z.array(z.string()).optional(),
  }),
  z.object({
    event: z.literal("skeleton_block"),
    blockId: z.string(),
    component: z.string(),
  }),
  z.object({
    event: z.literal("hydrated_block"),
    blockId: z.string(),
    block: UIArtifactBlockSchema,
    places: z.record(z.string(), z.custom<HydratedCanonicalPlaceDTO>()).optional(),
  }),
  z.object({
    event: z.literal("done"),
    artifactCacheKey: z.string().optional(),
    tokensSavedEstimate: z.number().int().nonnegative().optional(),
  }),
]);

export type GenuiStreamEvent = z.infer<typeof GenuiStreamEventSchema>;

// ------------------------------------------------------------------------------
// 4. Utilitários Puros: Extração de IDs, Deep Links, Haversine & Rota Segura
// ------------------------------------------------------------------------------
export function extractPlaceIdsFromBlocks(blocks: UIArtifactBlock[]): string[] {
  const ids = new Set<string>();
  for (const block of blocks) {
    switch (block.type) {
      case "hero_mosaic":
        ids.add(block.destinationPlaceId);
        block.photoPlaceIds.forEach((id) => ids.add(id));
        break;
      case "hero_entity_banner":
      case "featured_full_card":
      case "hotel_detail_card":
      case "restaurant_detail_card":
        ids.add(block.placeId);
        break;
      case "interactive_circuit_map":
        block.groups.forEach((g) => g.placeIds.forEach((id) => ids.add(id)));
        break;
      case "section_bento_strip":
        block.photoPlaceIds.forEach((id) => ids.add(id));
        break;
      case "place_card_grid_2col":
      case "compact_horizontal_list":
        block.items.forEach((item) => ids.add(item.placeId));
        break;
      case "decision_comparison_table":
        block.rows.forEach((r) => {
          if (r.placeId) ids.add(r.placeId);
        });
        break;
      case "insider_secret_callout":
        block.relatedPlaceIds?.forEach((id) => ids.add(id));
        break;
      case "priority_ranking_card":
        block.items.forEach((item) => {
          if (item.placeId) ids.add(item.placeId);
        });
        break;
      case "logistics_matrix_table":
      case "day_by_day_planner_board":
        break;
    }
  }
  return Array.from(ids);
}

export function buildCanonicalPlaceHref(place: {
  entity_type: CanonicalEntityType | string;
  canonical_slug: string;
  global_hotel_id?: string | null;
  destination_id?: string | null;
  directory_listing_id?: string | null;
}): string {
  const slug = encodeURIComponent(place.canonical_slug);
  if (place.entity_type === "hotel" && place.global_hotel_id) {
    return `/turismo/hoteis/${slug}`;
  }
  if (place.entity_type === "city" && place.destination_id) {
    return `/turismo/destinos/${slug}`;
  }
  if (
    (place.entity_type === "restaurant" || place.entity_type === "bar_cafe") &&
    place.directory_listing_id
  ) {
    return `/places/${slug}`;
  }
  return `/turismo/lugares/${slug}`;
}

export function buildNavigationDeepLinks(params: {
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  city?: string | null;
}): { google_maps: string; waze: string; apple_maps: string } {
  const hasCoords = hasValidCoordinates(params.latitude, params.longitude);
  if (hasCoords) {
    const coords = `${Number(params.latitude)},${Number(params.longitude)}`;
    return {
      google_maps: `https://www.google.com/maps/dir/?api=1&destination=${coords}`,
      waze: `https://waze.com/ul?ll=${coords}&navigate=yes`,
      apple_maps: `https://maps.apple.com/?daddr=${coords}`,
    };
  }
  const q = encodeURIComponent(
    [params.name, params.address, params.city].filter(Boolean).join(", "),
  );
  return {
    google_maps: `https://www.google.com/maps/search/?api=1&query=${q}`,
    waze: `https://waze.com/ul?q=${q}&navigate=yes`,
    apple_maps: `https://maps.apple.com/?q=${q}`,
  };
}

export function haversineDistanceKm(
  lat1: number | null | undefined,
  lng1: number | null | undefined,
  lat2: number | null | undefined,
  lng2: number | null | undefined,
): number | null {
  if (!hasValidCoordinates(lat1, lng1) || !hasValidCoordinates(lat2, lng2)) {
    return null;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) *
      Math.cos(toRad(Number(lat2))) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  return Number((6371 * c).toFixed(2));
}

export function estimateLegBetweenPlaces(
  from: {
    name?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    entity_type?: string | null;
  },
  to: {
    name?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    entity_type?: string | null;
  },
): {
  mode: "walk" | "drive" | "boat" | "unavailable";
  distance_km: number | null;
  duration_min: number | null;
  label: string;
} {
  const fromName = String(from.name || "").toLowerCase();
  const toName = String(to.name || "").toLowerCase();
  const isBoatCrossing =
    /\b(ilha|travessia|ferry|lancha|barco|morro de s[aã]o paulo|boipeba|itaparica)\b/i.test(
      `${fromName} ${toName}`,
    );

  const km = haversineDistanceKm(
    from.latitude,
    from.longitude,
    to.latitude,
    to.longitude,
  );
  if (km === null) {
    return {
      mode: isBoatCrossing ? "boat" : "unavailable",
      distance_km: null,
      duration_min: null,
      label: isBoatCrossing ? "Travessia marítima (confirmar horário)" : "Distância indisponível",
    };
  }

  if (isBoatCrossing) {
    const durationMin = Math.max(20, Math.round((km / 22) * 60));
    return {
      mode: "boat",
      distance_km: km,
      duration_min: durationMin,
      label: `~${km.toFixed(1).replace(".", ",")} km de travessia (~${durationMin} min)`,
    };
  }

  if (km <= 1.8) {
    const walkKm = Number((km * 1.25).toFixed(1));
    const durationMin = Math.max(4, Math.round((walkKm / 4.5) * 60));
    return {
      mode: "walk",
      distance_km: walkKm,
      duration_min: durationMin,
      label: `${walkKm.toFixed(1).replace(".", ",")} km a pé (~${durationMin} min)`,
    };
  }

  const driveKm = Number((km * 1.3).toFixed(1));
  const durationMin = Math.max(8, Math.round((driveKm / 26) * 60));
  return {
    mode: "drive",
    distance_km: driveKm,
    duration_min: durationMin,
    label: `${driveKm.toFixed(1).replace(".", ",")} km de carro (~${durationMin} min)`,
  };
}

export function slugifyCanonicalPlace(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

export function normalizePlaceKey(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hydrateVisualPlaceDto(raw: any): HydratedCanonicalPlaceDTO {
  const visual = raw?.visual_assets && typeof raw.visual_assets === "object" ? raw.visual_assets : {};
  const factual = raw?.factual_data && typeof raw.factual_data === "object" ? raw.factual_data : {};
  const editorial = raw?.editorial_data && typeof raw.editorial_data === "object" ? raw.editorial_data : {};
  const gallery = Array.isArray(visual.gallery)
    ? visual.gallery
        .map((g: any) => {
          const safe = sanitizeVisualMediaUrl(g?.url);
          if (!safe) return null;
          return {
            url: safe,
            caption: typeof g?.caption === "string" ? g.caption : undefined,
            source: typeof g?.source === "string" ? g.source : undefined,
            aspect: typeof g?.aspect === "string" ? g.aspect : undefined,
          };
        })
        .filter(Boolean)
    : [];

  const canonicalSlug = String(raw?.canonical_slug || slugifyCanonicalPlace(raw?.name || "local"));
  const entityType = CanonicalEntityTypeSchema.safeParse(raw?.entity_type).success
    ? (raw.entity_type as CanonicalEntityType)
    : "attraction";

  return {
    id: String(raw?.id || ""),
    parent_place_id: raw?.parent_place_id || null,
    entity_type: entityType,
    canonical_slug: canonicalSlug,
    name: String(raw?.name || "Local"),
    aliases: Array.isArray(raw?.aliases) ? raw.aliases : [],
    canonical_href: buildCanonicalPlaceHref({
      entity_type: entityType,
      canonical_slug: canonicalSlug,
      global_hotel_id: raw?.global_hotel_id || null,
      destination_id: raw?.destination_id || null,
      directory_listing_id: raw?.directory_listing_id || null,
    }),
    destination_id: raw?.destination_id || null,
    global_hotel_id: raw?.global_hotel_id || null,
    directory_listing_id: raw?.directory_listing_id || null,
    latitude: typeof raw?.latitude === "number" ? raw.latitude : raw?.latitude != null ? Number(raw.latitude) : null,
    longitude: typeof raw?.longitude === "number" ? raw.longitude : raw?.longitude != null ? Number(raw.longitude) : null,
    address_formatted: raw?.address_formatted || null,
    neighborhood: raw?.neighborhood || null,
    city_name: raw?.city_name || null,
    state_code: raw?.state_code || null,
    country_code: raw?.country_code || "BR",
    visual_assets: {
      logo_url: sanitizeVisualMediaUrl(visual.logo_url),
      cover_image_url: sanitizeVisualMediaUrl(visual.cover_image_url),
      dominant_color: typeof visual.dominant_color === "string" ? visual.dominant_color : null,
      gallery: gallery as HydratedCanonicalPlaceDTO["visual_assets"]["gallery"],
    },
    factual_data: {
      star_rating: typeof factual.star_rating === "number" ? factual.star_rating : null,
      price_tier: typeof factual.price_tier === "string" ? factual.price_tier : null,
      avg_price_brl: typeof factual.avg_price_brl === "number" ? factual.avg_price_brl : null,
      free_entry: typeof factual.free_entry === "boolean" ? factual.free_entry : null,
      booking_required: typeof factual.booking_required === "boolean" ? factual.booking_required : null,
      avg_duration_minutes: typeof factual.avg_duration_minutes === "number" ? factual.avg_duration_minutes : null,
      opening_hours: factual.opening_hours ?? null,
      closed_days: Array.isArray(factual.closed_days) ? factual.closed_days : [],
      amenities: Array.isArray(factual.amenities) ? factual.amenities : [],
      cuisine_types: Array.isArray(factual.cuisine_types) ? factual.cuisine_types : [],
      website_url: sanitizeVisualMediaUrl(factual.website_url),
      phone: typeof factual.phone === "string" ? factual.phone : null,
    },
    editorial_data: {
      headline: typeof editorial.headline === "string" ? editorial.headline : null,
      short_summary: typeof editorial.short_summary === "string" ? editorial.short_summary : null,
      full_synthesis: typeof editorial.full_synthesis === "string" ? editorial.full_synthesis : null,
      best_time_to_visit: typeof editorial.best_time_to_visit === "string" ? editorial.best_time_to_visit : null,
      insider_secret_tip: typeof editorial.insider_secret_tip === "string" ? editorial.insider_secret_tip : null,
      pros: Array.isArray(editorial.pros) ? editorial.pros : [],
      cons: Array.isArray(editorial.cons) ? editorial.cons : [],
      vibe_tags: Array.isArray(editorial.vibe_tags) ? editorial.vibe_tags : [],
      is_traditional: typeof editorial.is_traditional === "boolean" ? editorial.is_traditional : undefined,
      is_hidden_gem: typeof editorial.is_hidden_gem === "boolean" ? editorial.is_hidden_gem : undefined,
      accessibility_notes: typeof editorial.accessibility_notes === "string" ? editorial.accessibility_notes : null,
    },
    external_rating: raw?.external_rating != null ? Number(raw.external_rating) : null,
    external_review_count: Number(raw?.external_review_count || 0),
    community_rating: raw?.community_rating != null ? Number(raw.community_rating) : null,
    community_review_count: Number(raw?.community_review_count || 0),
    times_added_count: Number(raw?.times_added_count || 0),
    is_verified: Boolean(raw?.is_verified),
    sources: Array.isArray(raw?.sources) ? raw.sources : [],
    navigation_links: buildNavigationDeepLinks({
      name: String(raw?.name || "Local"),
      latitude: raw?.latitude != null ? Number(raw.latitude) : null,
      longitude: raw?.longitude != null ? Number(raw.longitude) : null,
      address: raw?.address_formatted || null,
      city: raw?.city_name || null,
    }),
  };
}
