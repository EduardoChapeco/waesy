/**
 * geomarketing-cortex.functions.ts — Motor BFF de Viabilidade Comercial, Geomarketing (GOAT/Geowire/OSM),
 * Matriz Competitiva Comperator, TAM/SAM/SOM (IBGE Censo 2022), Preço Dinâmico Cortex 360 e SimLabs 4.0.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, STAFF_ROLES } from "@/lib/server-access";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import {
  getIbgeMarketIntelligence,
  type IbgeMarketIntelligenceDTO,
} from "@/services/ibge-market-intelligence.functions";
import { resolveNicheStrategicScope } from "@/lib/ai/niche-strategic-scopes";
import {
  MUNICIPALITY_DEMOGRAPHIC_PRESETS,
  generateStratifiedSyntheticCohort,
} from "@/lib/simlab/brazil-demographics";
import {
  computeCohortDescriptiveAndEconometricStats,
  computePersonaAffordabilityAndMcFaddenUtility,
  type CognitivePersonaSignal,
} from "@/lib/simlab/econometric-engine";
import {
  KNOWN_MUNICIPALITY_COORDINATES,
  NICHE_ECONOMIC_BENCHMARKS,
  resolveEconomicBenchmark,
  OPERATING_MODEL_PROFILES,
  calculateHaversineDistanceKm,
  computeCortex360DynamicPrice,
  computeFinancialViabilityMetrics,
  computeGoatGravitationalAccessibility,
  computeHuffAnd2SfcaMarketCapture,
  computeInnovationAndExperienceScore,
  computeRegionalTamSamSom,
  computeViabilityCompleteness,
  findKnownCityCoordinates,
  generateCatchmentRingsFeatureCollection,
  normalizeCityKey,
  type FinancialViabilityResult,
  type GeoPointOfInterest,
  type HuffAnd2SfcaResult,
  type InnovationAndExperienceResult,
  type IsochroneFeatureCollectionGeoJSON,
  type NeighborhoodFlowProfile,
  type ViabilityDataCompletenessReport,
  type ViabilityOperatingModel,
} from "@/lib/geo-analytics";
import { cleanTargetAddress } from "@/lib/viability/smart-prompt-parser";

export interface ComperatorCompetitorRow {
  id: string;
  name: string;
  category: string;
  distanceKm: number;
  latitude: number;
  longitude: number;
  estimatedTicketCents: number | null;
  pricePositioning: "economico" | "intermediario" | "premium" | "nao_informado";
  source: string;
  cnpj?: string | null;
  cnae?: string | null;
  website?: string | null;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  strengths: string[];
  weaknesses: string[];
  featureSupport: Record<string, boolean>;
}

export interface ViabilitySwotMatrix {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
}

export interface ViabilityBusinessModelCanvas {
  key_partners: string[];
  key_activities: string[];
  key_resources: string[];
  value_propositions: string[];
  customer_relationships: string[];
  channels: string[];
  customer_segments: string[];
  cost_structure: string[];
  revenue_streams: string[];
}

export interface SimLabViabilityCohortSynthesis {
  sampleSize: number;
  municipalityPreset: string;
  basePriceApprovalRatePct: number;
  dynamicPriceApprovalRatePct: number;
  meanPurchaseIntentPct: number;
  syntheticNps: number;
  optimalPriceBrl: number;
  modeReservationPriceBrl: number;
  priceElasticityScore: number;
  estimatedMonthlyOrders: number;
  estimatedMonthlyRevenueCents: number;
  rentToRevenueRatioPct: number;
  breakevenOrdersPerMonth: number;
  topObjections: string[];
  personaVerbatims: Array<{
    personaName: string;
    socialClass: string;
    neighborhood: string;
    incomeBrl: number;
    choiceProbabilityPct: number;
    reservationPriceBrl: number;
    pricePerception: string;
    verbatim: string;
  }>;
}

export interface ViabilityPorterForceItem {
  score: number;
  level: "Baixa" | "Moderada" | "Alta";
  diagnosis: string;
}

export interface ViabilityPorterFiveForces {
  rivalry_among_competitors: ViabilityPorterForceItem;
  buyer_bargaining_power: ViabilityPorterForceItem;
  supplier_bargaining_power: ViabilityPorterForceItem;
  threat_of_new_entrants: ViabilityPorterForceItem;
  threat_of_substitutes: ViabilityPorterForceItem;
}

export interface ViabilitySexyCanvas {
  lust_desire: string;
  sloth_convenience: string;
  pride_belonging: string;
  greed_advantage: string;
  security_trust: string;
}

export interface ViabilityDataSourceAudit {
  id: string;
  label: string;
  status: "verified" | "partial" | "unavailable";
  detail: string;
  url?: string;
}

export interface ViabilityMacroIndicatorItem {
  name: string;
  value: number;
  unit: string;
  referenceDate: string;
  source: string;
}

export interface ViabilityCompanyCnpjProfile {
  cnpj: string;
  razaoSocial: string;
  cnaeCode?: string;
  cnaeDescription?: string;
  porte?: string;
  capitalSocial?: number;
  source: string;
}

export interface ViabilityStudyDTO {
  id: string;
  store_id: string | null;
  user_id: string | null;
  business_name: string;
  niche_slug: string;
  idea_description: string;
  target_address: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  geocode_precision?: "user_pin" | "exact_address" | "street" | "cep" | "city_center";
  geocode_source?: string | null;
  radius_km: number;
  base_ticket_cents: number;
  estimated_rent_cents: number;
  viability_score: number;
  verdict: "GO" | "PIVOT" | "NO_GO";
  tam_monthly_cents: number;
  sam_monthly_cents: number;
  som_monthly_cents: number;
  cortex_dynamic_price_cents: number;
  dynamic_price_multiplier: number;
  dynamic_price_rationale: string;
  market_sentiment_alpha: number;
  local_scarcity_beta: number;
  competitor_pressure_gamma: number;
  gravitational_score: number;
  accessibility_index: number;
  competitor_saturation_index: number;
  territorial_diagnosis: string;
  ibge_population: number;
  ibge_per_capita_income_brl: number;
  ibge_gdp_thousand_brl?: number | null;
  ibge_area_km2?: number | null;
  ibge_density_hab_km2?: number;
  ibge_population_year?: string | null;
  ibge_gdp_year?: string | null;
  ibge_source?: string | null;
  ibge_vehicle_fleet?: number;
  ibge_schooling_rate_pct?: number;
  ibge_microregion?: IbgeMarketIntelligenceDTO["microregion"] | null;
  ibge_macroregion?: IbgeMarketIntelligenceDTO["macroregion"] | null;
  macro_indicators?: ViabilityMacroIndicatorItem[];
  company_cnpj_profile?: ViabilityCompanyCnpjProfile | null;
  data_sources?: ViabilityDataSourceAudit[];
  persisted?: boolean;
  persistence_warning?: string | null;
  sexy_canvas?: ViabilitySexyCanvas;
  porter_five_forces?: ViabilityPorterFiveForces;
  tactical_recommendations?: string[];
  report_pdf_url?: string | null;
  operating_model?: ViabilityOperatingModel;
  service_facilities?: string[];
  financial_viability?: FinancialViabilityResult;
  huff_capture?: HuffAnd2SfcaResult;
  neighborhood_flow?: NeighborhoodFlowProfile;
  innovation_experience?: InnovationAndExperienceResult;
  data_completeness?: ViabilityDataCompletenessReport;
  ibge_cempre?: {
    activeCompanies: number | null;
    salariedStaff: number | null;
    year: string | null;
  } | null;
  platform_demand_telemetry?: {
    storeOrdersLast30d: number;
    storeLeadsLast30d: number;
  } | null;
  advisor_history?: Array<{ question: string; answer: string; askedAt: string }>;
  discovered_competitors: GeoPointOfInterest[];
  urban_anchors: GeoPointOfInterest[];
  comperator_matrix: ComperatorCompetitorRow[];
  swot_analysis: ViabilitySwotMatrix;
  bmc_canvas: ViabilityBusinessModelCanvas;
  simlab_synthesis: SimLabViabilityCohortSynthesis;
  isochrone_geojson: IsochroneFeatureCollectionGeoJSON;
  executive_summary: string;
  created_at: string;
}

const runViabilityInputSchema = z.object({
  storeId: z.string().uuid().optional().nullable(),
  businessName: z.string().min(2, "Informe o nome do negócio ou projeto"),
  nicheSlug: z.string().default("gastronomia"),
  ideaDescription: z.string().min(5, "Descreva a proposta de valor do negócio"),
  targetAddress: z.string().default("Centro"),
  city: z.string().default("Chapecó"),
  state: z.string().default("SC"),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  radiusKm: z.number().min(0.3).max(10).default(2.0),
  baseTicketCents: z.number().int().min(100).default(5500),
  estimatedRentCents: z.number().int().min(0).default(350000),
  operatingModel: z
    .enum(["presencial", "delivery", "ecommerce", "hibrido", "consultivo_online"])
    .default("hibrido"),
  serviceFacilities: z.array(z.string()).default([]),
  payrollCents: z.number().int().min(0).optional(),
  otherFixedCents: z.number().int().min(0).optional(),
  cmvPct: z.number().min(0.01).max(0.9).optional(),
  taxAndFeesPct: z.number().min(0).max(0.4).optional(),
  capexCents: z.number().int().min(0).optional(),
  cacCents: z.number().int().min(0).optional(),
});

const saveViabilityCanvasInputSchema = z.object({
  studyId: z.string().uuid(),
  storeId: z.string().uuid().optional().nullable(),
  swotAnalysis: z.object({
    strengths: z.array(z.string()),
    weaknesses: z.array(z.string()),
    opportunities: z.array(z.string()),
    threats: z.array(z.string()),
  }),
  bmcCanvas: z.object({
    key_partners: z.array(z.string()),
    key_activities: z.array(z.string()),
    key_resources: z.array(z.string()),
    value_propositions: z.array(z.string()),
    customer_relationships: z.array(z.string()),
    channels: z.array(z.string()),
    customer_segments: z.array(z.string()),
    cost_structure: z.array(z.string()),
    revenue_streams: z.array(z.string()),
  }),
  executiveSummary: z.string().optional(),
});

const OVERPASS_MIRRORS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];

function computeBoundingBoxFromRadius(
  centerLat: number,
  centerLon: number,
  radiusKm: number,
): string {
  const latDelta = radiusKm / 111.32;
  const lonDelta = radiusKm / Math.max(20, 111.32 * Math.cos((centerLat * Math.PI) / 180));
  const south = (centerLat - latDelta).toFixed(5);
  const west = (centerLon - lonDelta).toFixed(5);
  const north = (centerLat + latDelta).toFixed(5);
  const east = (centerLon + lonDelta).toFixed(5);
  return `${south},${west},${north},${east}`;
}

function resolveOsmCompetitorTags(nicheSlug: string, bbox: string): string {
  const benchmark = resolveEconomicBenchmark(nicheSlug);
  const slugLower = (nicheSlug || "").toLowerCase();
  if (
    slugLower.includes("turism") ||
    slugLower.includes("tourism") ||
    slugLower.includes("viag") ||
    slugLower.includes("hotel")
  ) {
    return (
      `node["office"="travel_agent"](${bbox});way["office"="travel_agent"](${bbox});` +
      `node["amenity"="travel_agency"](${bbox});way["amenity"="travel_agency"](${bbox});` +
      `node["shop"="travel_agency"](${bbox});way["shop"="travel_agency"](${bbox});` +
      `node["tourism"="travel_agency"](${bbox});way["tourism"="travel_agency"](${bbox});`
    );
  }
  const byKey = new Map<string, string[]>();
  for (const tag of benchmark.osmTags || []) {
    const list = byKey.get(tag.key) || [];
    if (!list.includes(tag.value)) list.push(tag.value);
    byKey.set(tag.key, list);
  }
  const clauses: string[] = [];
  for (const [key, values] of byKey.entries()) {
    const pattern = values.join("|");
    clauses.push(`node["${key}"~"${pattern}"](${bbox});way["${key}"~"${pattern}"](${bbox});`);
  }
  return (
    clauses.join("") ||
    `node["amenity"~"restaurant|bar|cafe|fast_food"](${bbox});way["amenity"~"restaurant|bar|cafe|fast_food"](${bbox});`
  );
}

function matchesNicheCategory(rawCategory: string, nicheSlug: string): boolean {
  const cat = normalizeCityKey(rawCategory);
  if (!cat) return true;
  const slug = normalizeCityKey(nicheSlug);
  if (slug.includes("turism") || slug.includes("viag")) {
    return /(turism|viag|excurs|hotel|pousada|travel|passeio|agencia)/.test(cat);
  }
  if (slug.includes("farmac") || slug.includes("pharmac")) {
    return /(farmac|drogaria|manipul|medicamento)/.test(cat);
  }
  if (slug.includes("automot") || slug.includes("oficina")) {
    return /(automot|oficina|mecanica|autope|concessionaria|veicul)/.test(cat);
  }
  if (slug.includes("pet") || slug.includes("vet")) {
    return /(pet|veterin|banho|tosa|racao)/.test(cat);
  }
  if (slug.includes("imob") || slug.includes("real_estate")) {
    return /(imob|locac|corretor|arquitet|construtor)/.test(cat);
  }
  if (slug.includes("fitness")) {
    return /(fitness|academ|pilates|crossfit|esport)/.test(cat);
  }
  if (slug.includes("advoc") || slug.includes("law") || slug.includes("account")) {
    return /(advoc|juridic|contabil|contador|consultoria)/.test(cat);
  }
  if (slug.includes("educac") || slug.includes("educat") || slug.includes("escol")) {
    return /(educac|escola|curso|idioma|ensino|treinamento)/.test(cat);
  }
  if (slug.includes("event")) {
    return /(evento|buffet|festa|producao|espaco)/.test(cat);
  }
  if (slug.includes("belez") || slug.includes("beauty") || slug.includes("barber")) {
    return /(belez|salao|barbear|estetica|manicure|cabeleireir)/.test(cat);
  }
  if (slug.includes("saude") || slug.includes("health") || slug.includes("dental") || slug.includes("psych")) {
    return /(saude|clinic|odont|dentist|medic|psicolog|fisioterap)/.test(cat);
  }
  if (slug.includes("mercad") || slug.includes("market_perish")) {
    return /(mercad|supermercad|padaria|acougue|hortifruti|emporio)/.test(cat);
  }
  if (slug.includes("servic")) {
    return /(servic|lavanderia|assistencia|manutencao)/.test(cat);
  }
  if (slug.includes("varej") || slug.includes("retail")) {
    return /(varej|loja|moda|roupa|calcad|comercio)/.test(cat);
  }
  return /(gastronom|restaur|lanch|pizz|cafe|padaria|bar|food|acai|docer|confeit)/.test(cat);
}

async function queryNominatimSearch(queryText: string): Promise<{ lat: number; lon: number } | null> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(queryText)}&limit=1`,
    {
      headers: {
        "User-Agent": "WaesyGeomarketingCortex/1.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(2500),
    },
  );
  if (!res.ok) return null;
  const items: any[] = await res.json();
  if (items && items.length > 0 && items[0].lat && items[0].lon) {
    const lat = parseFloat(items[0].lat);
    const lon = parseFloat(items[0].lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }
  }
  return null;
}

export interface ReverseGeocodeResultDTO {
  address: string;
  neighborhood: string | null;
  city: string;
  state: string;
  displayName: string;
}

export const reverseGeocodeCoordinates = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<ReverseGeocodeResultDTO> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Não autorizado a consultar endereço da coordenada.");
    }

    const { latitude, longitude } = data;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1`,
        {
          headers: {
            "User-Agent": "WaesyGeomarketingCortex/1.0",
            Accept: "application/json",
            "Accept-Language": "pt-BR,pt;q=0.9",
          },
          signal: AbortSignal.timeout(3000),
        },
      );
      if (res.ok) {
        const json: any = await res.json();
        const addr = json?.address || {};
        const road = addr.road || addr.pedestrian || addr.residential || addr.suburb || "Ponto selecionado";
        const houseNumber = addr.house_number ? `, ${addr.house_number}` : "";
        const neighborhood = addr.suburb || addr.neighbourhood || addr.quarter || null;
        const city =
          addr.city || addr.town || addr.municipality || addr.village || addr.county || "";
        const stateCodeRaw = String(addr["ISO3166-2-lvl4"] || "");
        const stateFromIso = stateCodeRaw.startsWith("BR-") ? stateCodeRaw.slice(3) : "";
        const state = stateFromIso || (addr.state ? String(addr.state).slice(0, 2).toUpperCase() : "SC");
        return {
          address: `${road}${houseNumber}`,
          neighborhood,
          city,
          state,
          displayName: json?.display_name || `${road}${houseNumber}`,
        };
      }
    } catch {
      // Fallback para coordenada textual sem fabricar rua
    }

    return {
      address: `Ponto (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
      neighborhood: null,
      city: "",
      state: "",
      displayName: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    };
  });

export function classifyOsmPoiIsAnchor(amenityOrShop: string, nicheSlug: string): boolean {
  const normalizedTag = (amenityOrShop || "").toLowerCase();
  const slugLower = (nicheSlug || "").toLowerCase();
  const isHealth =
    slugLower.includes("saude") ||
    slugLower.includes("health") ||
    slugLower.includes("farmac") ||
    slugLower.includes("servic") ||
    slugLower.includes("estetica") ||
    slugLower.includes("beleza");
  const isEducation = slugLower.includes("educac") || slugLower.includes("escola");
  const isRetailNiche =
    slugLower.includes("varejo") ||
    slugLower.includes("retail") ||
    slugLower.includes("moda") ||
    slugLower.includes("mercado");

  if (
    normalizedTag === "bank" ||
    normalizedTag === "bus_station" ||
    normalizedTag === "aerodrome" ||
    normalizedTag === "hotel" ||
    normalizedTag === "hostel" ||
    normalizedTag === "guest_house" ||
    normalizedTag === "information"
  ) {
    return true;
  }
  if (normalizedTag === "school" || normalizedTag === "university") {
    return !isEducation;
  }
  if (normalizedTag === "hospital") {
    return !isHealth;
  }
  if (normalizedTag === "pharmacy") {
    return !isHealth;
  }
  if (normalizedTag === "supermarket") {
    return !isRetailNiche;
  }
  return false;
}

async function fetchOverpassJsonFromMirrors(query: string): Promise<any | null> {
  const requests = OVERPASS_MIRRORS.map(async (endpoint) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "WaesyGeomarketingCortex/1.0",
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(4500),
    });
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok || !contentType.includes("json")) {
      throw new Error(`Overpass non-JSON (${res.status})`);
    }
    return res.json();
  });

  try {
    return await Promise.any(requests);
  } catch {
    return null;
  }
}

async function discoverCompetitorsAndUrbanAnchors(params: {
  centerLat: number;
  centerLon: number;
  radiusKm: number;
  city: string;
  state: string;
  nicheSlug: string;
  storeId?: string | null;
  excludeStoreId?: string | null;
  excludeBusinessName?: string | null;
}): Promise<{
  competitors: GeoPointOfInterest[];
  anchors: GeoPointOfInterest[];
}> {
  const {
    centerLat,
    centerLon,
    radiusKm,
    city,
    state,
    nicheSlug,
    storeId,
    excludeStoreId,
    excludeBusinessName,
  } = params;
  const supabase = getServerClient();
  const competitors: GeoPointOfInterest[] = [];
  const anchors: GeoPointOfInterest[] = [];
  const normalizedTargetName = normalizeCityKey(excludeBusinessName || "");

  const addUniquePoi = (poi: GeoPointOfInterest) => {
    const normPoiName = normalizeCityKey(poi.name);
    if (normalizedTargetName && normPoiName === normalizedTargetName) {
      return;
    }
    const bucket = poi.kind === "anchor" ? anchors : competitors;
    const duplicate = bucket.some(
      (existing) =>
        normalizeCityKey(existing.name) === normPoiName &&
        (existing.source === "web_search" ||
          poi.source === "web_search" ||
          calculateHaversineDistanceKm(existing.latitude, existing.longitude, poi.latitude, poi.longitude) <
            0.15),
    );
    if (!duplicate) {
      bucket.push(poi);
    }
  };

  // 1. Consulta Radar da Loja + Diretório Comercial + Lojas Reais no Supabase
  try {
    const radarPromise = storeId
      ? supabase
          .from("market_competitors")
          .select("id, name, website_url, instagram_handle, notes")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .limit(12)
      : Promise.resolve({ data: [] as any[] });

    const [dirRes, storesRes, radarRes] = await Promise.all([
      supabase
        .from("directory_listings")
        .select(
          "id, business_name, category, metadata, city, address, latitude, longitude, rating, reviews_count, website_url, contact_whatsapp, contact_phone, cnpj, cnae",
        )
        .ilike("city", `%${city.trim()}%`)
        .limit(25),
      supabase
        .from("stores")
        .select("id, name, settings, city, address, phone, social_links, google_rating, google_review_count, cnpj")
        .eq("is_active", true)
        .ilike("city", `%${city.trim()}%`)
        .limit(20),
      radarPromise,
    ]);

    const radarRows = (radarRes as any)?.data || [];
    radarRows.forEach((rad: any) => {
      if (!rad?.name) return;
      addUniquePoi({
        id: `radar-${rad.id}`,
        name: rad.name,
        kind: "competitor",
        category: nicheSlug,
        latitude: centerLat,
        longitude: centerLon,
        weight: 1.2,
        avgPriceCents: null,
        rating: null,
        reviewsCount: null,
        source: "market_radar",
        address: city,
        website: rad.website_url || null,
        instagram: rad.instagram_handle || null,
        sourceUrl: rad.website_url || null,
        sourceLabel: "Radar da Loja",
      });
    });

    const dirRows = dirRes.data || [];
    dirRows.forEach((row: any) => {
      const lat = typeof row.latitude === "number" ? row.latitude : Number(row.latitude);
      const lon = typeof row.longitude === "number" ? row.longitude : Number(row.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return;
      const dist = calculateHaversineDistanceKm(centerLat, centerLon, lat, lon);
      if (dist <= radiusKm) {
        const meta = (row.metadata as Record<string, any>) || {};
        const subcat = meta.subcategory || "";
        const catCombined = `${row.category || ""} ${subcat}`.trim();
        const catLower = catCombined.toLowerCase();
        const nicheLower = nicheSlug.toLowerCase();
        const isRetailStudy =
          nicheLower.includes("varejo") ||
          nicheLower.includes("retail") ||
          nicheLower.includes("moda") ||
          nicheLower.includes("mercado");
        const isHealthStudy =
          nicheLower.includes("saude") ||
          nicheLower.includes("health") ||
          nicheLower.includes("servic") ||
          nicheLower.includes("estetica") ||
          nicheLower.includes("beleza");
        const isAnchor =
          (!isRetailStudy && catLower.includes("mercado")) ||
          catLower.includes("banco") ||
          catLower.includes("escola") ||
          catLower.includes("universidade") ||
          (!isHealthStudy && (catLower.includes("farmacia") || catLower.includes("hospital")));

        if (!isAnchor && catCombined && !matchesNicheCategory(catCombined, nicheSlug)) {
          return;
        }

        const realAvgTicket =
          typeof meta.avg_ticket_cents === "number" && meta.avg_ticket_cents > 0
            ? meta.avg_ticket_cents
            : null;
        const realReviewsCount = Number(row.reviews_count || 0);
        const realRating =
          realReviewsCount > 0 && typeof row.rating === "number" ? Number(row.rating) : null;

        addUniquePoi({
          id: `dir-${row.id}`,
          name: row.business_name || row.category || "Estabelecimento local",
          kind: isAnchor ? "anchor" : "competitor",
          category: subcat || row.category || nicheSlug,
          latitude: lat,
          longitude: lon,
          weight: isAnchor ? 1.4 : 1.0,
          avgPriceCents: realAvgTicket,
          rating: realRating,
          reviewsCount: realReviewsCount > 0 ? realReviewsCount : null,
          source: "supabase_directory",
          address: row.address || city,
          website: row.website_url || null,
          whatsapp: row.contact_whatsapp || null,
          phone: row.contact_phone || null,
          cnpj: row.cnpj || null,
          cnae: row.cnae || null,
          sourceUrl: row.website_url || null,
          sourceLabel: "Diretório Municipal",
        });
      }
    });

    const storeRows = storesRes.data || [];
    storeRows.forEach((st: any) => {
      if (excludeStoreId && st.id === excludeStoreId) return;
      if (competitors.length >= 12) return;
      const stSettings = (st.settings as Record<string, any>) || {};
      const stCategory = String(stSettings.category || stSettings.segment || stSettings.niche || "");
      if (stCategory && !matchesNicheCategory(stCategory, nicheSlug)) {
        return;
      }
      const lat = typeof stSettings.latitude === "number" ? stSettings.latitude : Number(stSettings.latitude);
      const lon = typeof stSettings.longitude === "number" ? stSettings.longitude : Number(stSettings.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return;
      const dist = calculateHaversineDistanceKm(centerLat, centerLon, lat, lon);
      if (dist <= radiusKm) {
        const realAvgTicket =
          typeof stSettings.avg_ticket_cents === "number" && stSettings.avg_ticket_cents > 0
            ? stSettings.avg_ticket_cents
            : null;
        const realReviewsCount = Number(st.google_review_count || 0);
        const socials = (st.social_links as Record<string, any>) || {};
        addUniquePoi({
          id: `store-${st.id}`,
          name: st.name,
          kind: "competitor",
          category: stCategory || nicheSlug,
          latitude: lat,
          longitude: lon,
          weight: 1.15,
          avgPriceCents: realAvgTicket,
          rating: realReviewsCount > 0 && typeof st.google_rating === "number" ? Number(st.google_rating) : null,
          reviewsCount: realReviewsCount > 0 ? realReviewsCount : null,
          source: "supabase_store",
          address: st.address || city,
          website: socials.website || null,
          instagram: socials.instagram || null,
          phone: st.phone || null,
          cnpj: st.cnpj || null,
          sourceUrl: socials.website || null,
          sourceLabel: "Vitrine Waesy",
        });
      }
    });
  } catch {
    // Segue para consulta OpenStreetMap Overpass
  }

  // 2. Consulta OpenStreetMap Overpass API via mirrors resilientes com node+way (out center)
  try {
    const safeRadiusKm = Math.min(3.0, Math.max(0.5, radiusKm));
    const bbox = computeBoundingBoxFromRadius(centerLat, centerLon, safeRadiusKm);
    const competitorOsmFilter = resolveOsmCompetitorTags(nicheSlug, bbox);
    const isTourNiche =
      nicheSlug.toLowerCase().includes("turism") || nicheSlug.toLowerCase().includes("viag");
    const tourismAnchorFilter = isTourNiche
      ? `node["tourism"~"hotel|hostel|guest_house|information"](${bbox});way["tourism"~"hotel|hostel|guest_house|information"](${bbox});node["amenity"="bus_station"](${bbox});way["amenity"="bus_station"](${bbox});`
      : "";
    const anchorOsmFilter =
      `node["amenity"~"bank|school|university|hospital|pharmacy"](${bbox});` +
      `way["amenity"~"bank|school|university|hospital|pharmacy"](${bbox});` +
      `node["shop"="supermarket"](${bbox});way["shop"="supermarket"](${bbox});` +
      tourismAnchorFilter;
    const overpassQuery = `[out:json][timeout:6];(${competitorOsmFilter}${anchorOsmFilter});out center 50;`;

    const osmJson = await fetchOverpassJsonFromMirrors(overpassQuery);
    const elements: any[] = osmJson?.elements || [];
    elements.forEach((el) => {
      const lat = Number(el.lat ?? el.center?.lat);
      const lon = Number(el.lon ?? el.center?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !el.tags?.name) return;
      const dist = calculateHaversineDistanceKm(centerLat, centerLon, lat, lon);
      if (dist > safeRadiusKm) return;

      const amenityOrShop =
        el.tags.office === "travel_agent"
          ? "travel_agent"
          : el.tags.amenity || el.tags.shop || el.tags.tourism || el.tags.office || el.tags.leisure || "comercio";
      const isAnchor = classifyOsmPoiIsAnchor(amenityOrShop, nicheSlug);
      const streetPart = el.tags["addr:street"]
        ? `${el.tags["addr:street"]}${el.tags["addr:housenumber"] ? `, ${el.tags["addr:housenumber"]}` : ""}${el.tags["addr:suburb"] ? ` · ${el.tags["addr:suburb"]}` : ""}`
        : city;

      const item: GeoPointOfInterest = {
        id: `osm-${el.type || "n"}-${el.id}`,
        name: el.tags.name,
        kind: isAnchor ? "anchor" : "competitor",
        category: amenityOrShop,
        latitude: lat,
        longitude: lon,
        weight: isAnchor ? 1.5 : 1.0,
        avgPriceCents: null,
        rating: null,
        reviewsCount: null,
        source: "osm_overpass",
        address: streetPart,
        website: el.tags.website || el.tags["contact:website"] || null,
        phone: el.tags.phone || el.tags["contact:phone"] || null,
        whatsapp: el.tags["contact:whatsapp"] || null,
        instagram: el.tags["contact:instagram"] || null,
        openingHours: el.tags.opening_hours || null,
        brand: el.tags.brand || null,
        sourceUrl: el.tags.website || el.tags["contact:website"] || null,
        sourceLabel: "OpenStreetMap",
      };

      if (isAnchor && anchors.length < 15) {
        addUniquePoi(item);
      } else if (!isAnchor && competitors.length < 15) {
        addUniquePoi(item);
      }
    });
  } catch {
    // Sem âncoras ou POIs sintéticos: retorna estritamente dados reais obtidos
  }

  // 3. Mineração Real Web + CNPJ quando as fontes locais/OSM retornarem poucos concorrentes (< 5)
  if (competitors.length < 5) {
    try {
      const { mineRealWebCompetitorsForNiche } = await import(
        "@/services/mining/viability-real-miner.server"
      );
      const webCompetitors = await mineRealWebCompetitorsForNiche({
        nicheSlug,
        city,
        state,
        centerLat,
        centerLon,
        excludeBusinessName,
        maxResults: Math.max(3, 6 - competitors.length),
      });
      webCompetitors.forEach((wc) => addUniquePoi(wc));
    } catch {
      // Silencioso: segue com os dados reais coletados até aqui
    }
  }

  return { competitors, anchors };
}

function buildComperatorMatrix(
  centerLat: number,
  centerLon: number,
  competitors: GeoPointOfInterest[],
  baseTicketCents: number,
): ComperatorCompetitorRow[] {
  return competitors.slice(0, 8).map((comp) => {
    const distKm = calculateHaversineDistanceKm(
      centerLat,
      centerLon,
      comp.latitude,
      comp.longitude,
    );
    const estTicket = typeof comp.avgPriceCents === "number" && comp.avgPriceCents > 0 ? comp.avgPriceCents : null;
    const ratio = estTicket !== null ? estTicket / Math.max(100, baseTicketCents) : null;
    const pricePositioning: ComperatorCompetitorRow["pricePositioning"] =
      ratio === null
        ? "nao_informado"
        : ratio < 0.93
          ? "economico"
          : ratio > 1.08
            ? "premium"
            : "intermediario";

    const strengths =
      pricePositioning === "nao_informado"
        ? []
        : pricePositioning === "economico"
          ? ["Ticket médio inferior ao cenário base informado"]
          : pricePositioning === "premium"
            ? ["Ticket médio superior ao cenário base informado"]
            : ["Posicionamento de preço próximo ao cenário base"];

    const weaknesses: string[] = [];

    return {
      id: comp.id,
      name: comp.name,
      category: comp.category,
      distanceKm: Number(distKm.toFixed(2)),
      latitude: comp.latitude,
      longitude: comp.longitude,
      estimatedTicketCents: estTicket,
      pricePositioning,
      source:
        comp.sourceLabel ||
        (comp.source === "osm_overpass"
          ? "OpenStreetMap"
          : comp.source === "supabase_store"
            ? "Vitrine Waesy"
            : comp.source === "supabase_directory"
              ? "Diretório Municipal"
              : comp.source === "market_radar"
                ? "Radar da Loja"
                : comp.source === "brasilapi_cnpj"
                  ? "BrasilAPI CNPJ"
                  : comp.source === "web_search"
                    ? "Busca Web"
                    : "Malha Territorial"),
      cnpj: comp.cnpj ?? null,
      cnae: comp.cnae ?? null,
      website: comp.website ?? null,
      sourceUrl: comp.sourceUrl ?? comp.website ?? null,
      sourceLabel: comp.sourceLabel ?? null,
      strengths,
      weaknesses,
      featureSupport: {},
    };
  });
}

export function buildNicheObjections(nicheSlug: string, city: string, radiusKm: number): string[] {
  const slug = (nicheSlug || "").toLowerCase();
  if (slug.includes("turism") || slug.includes("viag")) {
    return [
      "Exigência de transparência no roteiro completo, inclusões e políticas de remarcação",
      "Comparação direta com compra online autônoma e necessidade de suporte em viagem",
      `Preferência por condições de parcelamento compatíveis com a renda média de ${city}`,
    ];
  }
  if (slug.includes("imob")) {
    return [
      "Clareza sobre taxas de intermediação, garantias locatícias e vistoria documentada",
      `Comparação com proprietários diretos e imobiliárias tradicionais em ${city}`,
      "Agilidade na visitação e análise cadastral digital sem burocracia",
    ];
  }
  if (slug.includes("fitness")) {
    return [
      `Proximidade do endereço dentro do raio de ${radiusKm} km para adesão à rotina`,
      "Fidelidade contratual versus flexibilidade de cancelamento e horário estendido",
      "Percepção de lotação nos horários de pico e variedade de modalidades",
    ];
  }
  if (slug.includes("servic")) {
    return [
      "Disponibilidade rápida de agenda e cumprimento rigoroso do horário marcado",
      "Confiança técnica respaldada por avaliações verificadas e portfólio real",
      "Transparência de orçamento antes da confirmação do atendimento",
    ];
  }
  if (slug.includes("farmac")) {
    return [
      "Disponibilidade imediata de medicamentos essenciais e entrega rápida no endereço",
      `Comparação de descontos via convênios/PBM frente às redes de ${city}`,
      "Confiança na orientação farmacêutica e horário estendido/plantão",
    ];
  }
  if (slug.includes("automot")) {
    return [
      "Transparência no orçamento detalhado com aprovação antes do reparo",
      "Garantia comprovada de peças e prazo confiável de entrega do veículo",
      `Fácil acesso viário e histórico de reputação na região de ${city}`,
    ];
  }
  if (slug.includes("pet")) {
    return [
      "Cuidado humanizado e segurança no transporte/banho & tosa",
      "Recorrência competitiva em rações e medicamentos veterinários",
      `Conveniência de agendamento digital dentro do raio de ${radiusKm} km`,
    ];
  }
  if (slug.includes("saude")) {
    return [
      "Confiança clínica, pontualidade no atendimento e clareza nos valores/convênios",
      "Facilidade de agendamento e confirmação rápida via WhatsApp",
      "Localização acessível com estacionamento próximo ao consultório",
    ];
  }
  if (slug.includes("belez")) {
    return [
      "Escolha direta do profissional e visualização prévia de portfólio real",
      "Cumprimento do horário agendado e opção de pacotes recorrentes",
      `Proximidade e conveniência de deslocamento no raio de ${radiusKm} km`,
    ];
  }
  if (slug.includes("mercado")) {
    return [
      "Qualidade e frescor diário em hortifrúti, padaria e açougue",
      `Competitividade de preço na cesta semanal frente aos atacarejos de ${city}`,
      "Agilidade no caixa e opção de pedido online para reposição rápida",
    ];
  }
  if (slug.includes("advoc")) {
    return [
      "Clareza sobre honorários, prazos realistas e acompanhamento transparente",
      "Atendimento consultivo ágil (presencial ou vídeo) sem jargão excessivo",
      "Credibilidade técnica e especialização comprovada na demanda",
    ];
  }
  if (slug.includes("educac")) {
    return [
      "Retorno prático percebido na metodologia e qualidade dos docentes",
      "Flexibilidade de horários (presencial/híbrido) e mensalidade previsível",
      "Aula experimental ou diagnóstico inicial antes da matrícula",
    ];
  }
  if (slug.includes("evento")) {
    return [
      "Transparência sobre capacidade, acústica, buffet e taxas de reserva",
      "Facilidade na compra/gestão digital de lotes e check-in sem filas",
      `Logística de acesso e estacionamento para convidados em ${city}`,
    ];
  }
  if (slug.includes("varej")) {
    return [
      "Disponibilidade imediata de estoque para retirada local ou entrega no mesmo dia",
      `Competitividade de preço frente a marketplaces e lojas centrais de ${city}`,
      "Facilidade de troca e condições claras no PIX ou cartão",
    ];
  }
  return [
    `Sensibilidade orçamentária mensal frente a concorrentes num raio de ${radiusKm} km`,
    "Exigência de pedido digital rápido com tempo de entrega previsível",
    "Consistência de padrão e clareza na composição do cardápio",
  ];
}

function buildDynamicPorterFiveForces(params: {
  competitorSaturationIndex: number;
  competitorCount: number;
  anchorCount: number;
  radiusKm: number;
  baseTicketBrl: number;
  monthlyPerCapitaIncomeBrl: number;
  population: number;
  city: string;
  state: string;
  nicheSlug: string;
  rentToRevenueRatioPct: number;
}): ViabilityPorterFiveForces {
  const {
    competitorSaturationIndex,
    competitorCount,
    anchorCount,
    radiusKm,
    baseTicketBrl,
    monthlyPerCapitaIncomeBrl,
    population,
    city,
    state,
    nicheSlug,
    rentToRevenueRatioPct,
  } = params;

  const toLevel = (score: number): "Baixa" | "Moderada" | "Alta" =>
    score >= 65 ? "Alta" : score >= 35 ? "Moderada" : "Baixa";

  const effectiveIncome = Math.max(1200, monthlyPerCapitaIncomeBrl || 2800);
  const buyerScore = Math.min(95, Math.max(20, Math.round((baseTicketBrl / effectiveIncome) * 750)));
  const supplierScore =
    population >= 250000 ? 28 : population >= 80000 ? 40 : population > 0 ? 54 : 50;
  const entrantsScore = Math.min(
    90,
    Math.max(25, Math.round(70 - Math.min(35, rentToRevenueRatioPct * 0.6) + (anchorCount > 3 ? 10 : 0))),
  );
  const substitutesScore = Math.min(
    90,
    Math.max(25, Math.round(35 + Math.min(40, competitorCount * 4) + (nicheSlug === "varejo" ? 10 : 0))),
  );

  return {
    rivalry_among_competitors: {
      score: competitorSaturationIndex,
      level: toLevel(competitorSaturationIndex),
      diagnosis: `${competitorCount} operadores do mesmo segmento mapeados no raio de ${radiusKm} km.`,
    },
    buyer_bargaining_power: {
      score: buyerScore,
      level: toLevel(buyerScore),
      diagnosis:
        monthlyPerCapitaIncomeBrl > 0
          ? `Renda mensal estimada de R$ ${monthlyPerCapitaIncomeBrl}/mês frente ao ticket base de R$ ${baseTicketBrl.toFixed(2)}.`
          : `Ticket base de R$ ${baseTicketBrl.toFixed(2)} avaliado frente ao poder de compra da amostra local.`,
    },
    supplier_bargaining_power: {
      score: supplierScore,
      level: toLevel(supplierScore),
      diagnosis:
        population >= 100000
          ? `Mercado urbano de ${city}/${state} (${population.toLocaleString("pt-BR")} hab.) oferece ampla rede de fornecedores.`
          : `Mercado regional de ${city}/${state} requer planejamento de fornecedores para manter margem.`,
    },
    threat_of_new_entrants: {
      score: entrantsScore,
      level: toLevel(entrantsScore),
      diagnosis: `Peso de ocupação estimado em ${rentToRevenueRatioPct}% da receita e presença de ${anchorCount} âncoras urbanas no raio.`,
    },
    threat_of_substitutes: {
      score: substitutesScore,
      level: toLevel(substitutesScore),
      diagnosis: `${competitorCount} alternativas próximas e canais digitais pressionam diferenciação no segmento.`,
    },
  };
}

export function buildDeterministicSwotAndBmc(params: {
  businessName: string;
  nicheSlug: string;
  ideaDescription: string;
  city: string;
  state: string;
  targetAddress: string;
  baseTicketCents: number;
  dynamicPriceCents: number;
  somMonthlyCents: number;
  competitorCount: number;
  accessibilityIndex: number;
  microregionPopulation?: number | null;
  microregionName?: string | null;
}): {
  swot: ViabilitySwotMatrix;
  bmc: ViabilityBusinessModelCanvas;
  executiveSummary: string;
} {
  const {
    businessName,
    nicheSlug,
    ideaDescription,
    city,
    state,
    targetAddress,
    baseTicketCents,
    dynamicPriceCents,
    somMonthlyCents,
    competitorCount,
    accessibilityIndex,
    microregionPopulation,
    microregionName,
  } = params;

  const benchmark = resolveEconomicBenchmark(nicheSlug);
  const scope = resolveNicheStrategicScope({
    name: businessName,
    city,
    state,
    settings: { niche: nicheSlug, segment: nicheSlug, category: nicheSlug },
  });
  const ticketBrl = (baseTicketCents / 100).toFixed(2);
  const dynamicBrl = (dynamicPriceCents / 100).toFixed(2);
  const somBrl = (somMonthlyCents / 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  const microLabel =
    microregionPopulation && microregionPopulation > 0 && microregionName
      ? ` na microrregião de ${microregionName} (${microregionPopulation.toLocaleString("pt-BR")} hab.)`
      : "";

  const swot: ViabilitySwotMatrix = {
    strengths: [
      `Posicionamento especializado em ${scope.nicheLabel} com operação em ${targetAddress} (${city}/${state}).`,
      `Ticket base (R$ ${ticketBrl}) calibrado com preço ótimo de R$ ${dynamicBrl}.`,
      `${scope.swotLens.strengthsFocus[0] || ideaDescription.slice(0, 90)}.`,
    ],
    weaknesses: [
      scope.swotLens.weaknessesFocus[0] || "Curva inicial de aquisição nos primeiros 60 dias.",
      "Necessidade de giro previsível para diluir o custo fixo de ocupação.",
    ],
    opportunities: [
      `Potencial mensal (SOM) estimado em R$ ${somBrl}/mês em ${city}${microLabel}.`,
      `Acessibilidade local de ${accessibilityIndex}/100 apoiada por âncoras urbanas próximas.`,
      scope.swotLens.opportunitiesFocus[0] || `Captura de demanda regional em ${scope.catalogEntityLabels}.`,
    ],
    threats: [
      `${competitorCount} concorrentes reais mapeados no raio disputando demanda local.`,
      scope.swotLens.threatsFocus[0] || "Sensibilidade a preço fora de períodos promocionais.",
    ],
  };

  const bmc: ViabilityBusinessModelCanvas = {
    key_partners: [
      scope.bmcLens.keyPartnersFocus,
      `Fornecedores e parceiros operacionais de ${city}/${state}`,
    ],
    key_activities: [
      scope.bmcLens.keyActivitiesFocus,
      `Gestão comercial de ${scope.catalogEntityLabels} e atendimento consultivo via WhatsApp`,
    ],
    key_resources: [
      scope.bmcLens.keyResourcesFocus,
      `Base operacional em ${targetAddress}, ${city}/${state}`,
    ],
    value_propositions: [
      `${businessName}: ${ideaDescription}`,
      scope.bmcLens.valuePropositionsFocus,
    ],
    customer_relationships: [
      scope.bmcLens.customerRelationshipsFocus,
      "Atendimento direto sem atrito e acompanhamento pós-venda",
    ],
    channels: [
      scope.bmcLens.channelsFocus,
      `Vitrine digital e atendimento local para moradores de ${city}${microLabel}`,
    ],
    customer_segments: [
      scope.bmcLens.customerSegmentsFocus,
      `Público consumidor de ${city}/${state}${microLabel}`,
    ],
    cost_structure: [
      "Aluguel e manutenção da base operacional",
      scope.bmcLens.costStructureFocus,
    ],
    revenue_streams: [
      scope.bmcLens.revenueStreamsFocus,
      `Receita com ticket base de R$ ${ticketBrl} e preço sugerido de R$ ${dynamicBrl}`,
    ],
  };

  const executiveSummary =
    `Estudo de Viabilidade & Geomarketing para "${businessName}" (${benchmark.label}) em ${targetAddress}, ${city}/${state}${microLabel}. ` +
    `Acessibilidade local de ${accessibilityIndex}/100 com ${competitorCount} concorrentes reais mapeados e potencial mensal estimado em R$ ${somBrl}/mês (preço ótimo R$ ${dynamicBrl}).`;

  return { swot, bmc, executiveSummary };
}

/**
 * 1. Executa o Estudo Completo de Viabilidade Comercial, Geomarketing (GOAT/Geowire/OSM),
 * TAM/SAM/SOM Regional (IBGE Censo 2022), Preço Dinâmico Cortex 360 e Enxame SimLabs 4.0.
 */
export const runCortexViabilityAndGeomarketingStudy = createServerFn({ method: "POST" })
  .validator((d: unknown) => runViabilityInputSchema.parse(d))
  .handler(async ({ data }): Promise<ViabilityStudyDTO> => {
    const {
      storeId,
      businessName,
      nicheSlug,
      ideaDescription,
      targetAddress,
      city,
      state,
      latitude,
      longitude,
      radiusKm,
      baseTicketCents,
      estimatedRentCents,
      operatingModel,
      serviceFacilities,
      payrollCents,
      otherFixedCents,
      cmvPct,
      taxAndFeesPct,
      capexCents,
      cacCents,
    } = data;

    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Não autorizado a executar estudo de viabilidade.");
    }
    const effectiveStoreId = storeId || identity?.store_id || null;
    if (effectiveStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, effectiveStoreId);
    }
    const supabase = getServerClient();

    const cleanedAddress = cleanTargetAddress(targetAddress, city, state);
    const {
      geocodeExactLocation,
      enrichStoreCnpjProfile,
      fetchMacroEconomicContext,
      readGeoIntelligenceCache,
      writeGeoIntelligenceCache,
      queryCachedPoiCatalog,
      upsertPoiCatalogObservations,
      fetchOsmNeighborhoodFlowSignals,
    } = await import("@/services/mining/viability-real-miner.server");

    let storeContextRow: { cnpj?: string | null; zip_code?: string | null } | null = null;
    if (storeId) {
      try {
        const { data: stRow, error: stErr } = await supabase
          .from("stores")
          .select("cnpj, zip_code")
          .eq("id", storeId)
          .maybeSingle();
        if (stErr) {
          console.warn("[geomarketing-cortex] Falha ao buscar contexto da loja:", stErr.message);
        } else {
          storeContextRow = (stRow as { cnpj?: string | null; zip_code?: string | null } | null) || null;
        }
      } catch (stCatchErr) {
        console.warn("[geomarketing-cortex] Exceção ao buscar contexto da loja:", stCatchErr);
      }
    }

    // PASSO 1: Geocodificação Exata (Pin -> Nominatim -> Photon -> CEP -> Catálogo IBGE)
    const coords = await geocodeExactLocation({
      targetAddress: cleanedAddress,
      city,
      state,
      zipCode: storeContextRow?.zip_code || null,
      explicitLat: latitude,
      explicitLon: longitude,
    });
    const isochroneGeojson = generateCatchmentRingsFeatureCollection(
      coords.latitude,
      coords.longitude,
      [2.0, 1.0, 0.5],
    );

    // PASSO 2 & 3 EM PARALELO: Cache Lakehouse + Concorrentes Reais + Fluxo Bairro + IBGE 3 Níveis + BCB + CNPJ
    const ibgeCacheKey = `ibge:${state.toUpperCase()}:${normalizeCityKey(city)}`;
    const macroCacheKey = "bcb:macro_indicators";
    const flowCacheKey = `osm_flow:${coords.latitude.toFixed(3)},${coords.longitude.toFixed(3)}:${radiusKm.toFixed(1)}`;

    const [
      cachedIbgeHit,
      cachedMacroHit,
      cachedFlowHit,
      cachedPoiHits,
    ] = await Promise.all([
      readGeoIntelligenceCache<IbgeMarketIntelligenceDTO>(supabase, ibgeCacheKey),
      readGeoIntelligenceCache<Awaited<ReturnType<typeof fetchMacroEconomicContext>>>(supabase, macroCacheKey),
      readGeoIntelligenceCache<NeighborhoodFlowProfile>(supabase, flowCacheKey),
      queryCachedPoiCatalog(supabase, {
        city,
        state,
        nicheSlug,
        latitude: coords.latitude,
        longitude: coords.longitude,
        radiusKm,
      }),
    ]);

    const [
      discoveredTerritorial,
      ibgeData,
      macroIndicators,
      companyCnpjProfile,
      neighborhoodFlow,
      platformDemandTelemetry,
    ] = await Promise.all([
      discoverCompetitorsAndUrbanAnchors({
        centerLat: coords.latitude,
        centerLon: coords.longitude,
        radiusKm,
        city,
        state,
        nicheSlug,
        storeId,
        excludeStoreId: storeId,
        excludeBusinessName: businessName,
      }),
      cachedIbgeHit?.data
        ? Promise.resolve(cachedIbgeHit.data)
        : getIbgeMarketIntelligence({ data: { cityName: city, state } }).catch(
            (): IbgeMarketIntelligenceDTO => ({
              city,
              state,
              municipioId: 0,
              population: 0,
              populationFormatted: "Indisponível",
              gdpThousandBrl: 0,
              gdpFormatted: "Indisponível",
              perCapitaGdpEstimatedBrl: 0,
              territorialAreaKm2: undefined,
              demographicDensityHabKm2: undefined,
              populationYear: undefined,
              gdpYear: undefined,
              isDataAvailable: false,
              microregion: null,
              macroregion: null,
              source: "IBGE (Indisponível)",
              insight: "",
            }),
          ),
      cachedMacroHit?.data
        ? Promise.resolve(cachedMacroHit.data)
        : fetchMacroEconomicContext().catch(() => []),
      enrichStoreCnpjProfile(storeContextRow?.cnpj).catch(() => null),
      cachedFlowHit?.data
        ? Promise.resolve(cachedFlowHit.data)
        : fetchOsmNeighborhoodFlowSignals({
            latitude: coords.latitude,
            longitude: coords.longitude,
            radiusKm,
            neighborhoodName:
              coords.matchedDisplayName?.split(",")?.[1]?.trim() || cleanedAddress,
            operatingModel,
          }).catch(() => ({
            neighborhoodName: cleanedAddress,
            isMapped: false,
            pedestrianFlowScore: 0,
            transitAccessScore: 0,
            zoneVocation: "baixa_densidade_mapeada" as const,
            zoneVocationLabel: "Microzona sem densidade mapeada no OSM",
            alignmentWithOperatingModelScore: 60,
            busStopsCount: 0,
            parkingCount: 0,
            pedestrianWaysCount: 0,
            arterialWaysCount: 0,
            commercialOrOfficeCount: 0,
            residentialWaysCount: 0,
            educationAndHealthCount: 0,
            diagnosis: "Fluxo urbano do bairro não disponível no momento.",
          })),
      (async (): Promise<{ storeOrdersLast30d: number; storeLeadsLast30d: number } | null> => {
        if (!storeId) return null;
        try {
          const sinceIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
          const [ordersRes, leadsRes] = await Promise.all([
            supabase
              .from("orders")
              .select("id", { count: "exact", head: true })
              .eq("store_id", storeId)
              .gte("created_at", sinceIso),
            supabase
              .from("leads_crm")
              .select("id", { count: "exact", head: true })
              .eq("store_id", storeId)
              .neq("status", "archived")
              .gte("created_at", sinceIso),
          ]);
          return {
            storeOrdersLast30d: Number(ordersRes.count || 0),
            storeLeadsLast30d: Number(leadsRes.count || 0),
          };
        } catch {
          return null;
        }
      })(),
    ]);

    // Mescla POIs frescos com catálogo persistente deduplicando por nome/id
    const poiDedupMap = new Map<string, GeoPointOfInterest>();
    for (const p of [...discoveredTerritorial.competitors, ...discoveredTerritorial.anchors]) {
      poiDedupMap.set(`${p.kind}:${normalizeCityKey(p.name)}`, p);
    }
    for (const cachedPoi of cachedPoiHits) {
      const k = `${cachedPoi.kind}:${normalizeCityKey(cachedPoi.name)}`;
      if (!poiDedupMap.has(k)) {
        poiDedupMap.set(k, cachedPoi);
      }
    }
    const mergedPois = Array.from(poiDedupMap.values());
    const competitors = mergedPois.filter((p) => p.kind === "competitor");
    const anchors = mergedPois.filter((p) => p.kind === "anchor");

    // Grava no Lakehouse persistente em background sem bloquear resposta
    void Promise.allSettled([
      !cachedIbgeHit && ibgeData.population > 0
        ? writeGeoIntelligenceCache(supabase, {
            cacheKey: ibgeCacheKey,
            sourceProvider: "ibge_sidra",
            city,
            state,
            payload: ibgeData,
            completenessScore: 100,
            ttlHours: 24 * 30,
          })
        : Promise.resolve(),
      !cachedMacroHit && macroIndicators.length > 0
        ? writeGeoIntelligenceCache(supabase, {
            cacheKey: macroCacheKey,
            sourceProvider: "bcb_olinda",
            payload: macroIndicators,
            completenessScore: 100,
            ttlHours: 12,
          })
        : Promise.resolve(),
      !cachedFlowHit && neighborhoodFlow.isMapped
        ? writeGeoIntelligenceCache(supabase, {
            cacheKey: flowCacheKey,
            sourceProvider: "osm_overpass",
            city,
            state,
            latitude: coords.latitude,
            longitude: coords.longitude,
            radiusKm,
            payload: neighborhoodFlow,
            completenessScore: 100,
            ttlHours: 24 * 14,
          })
        : Promise.resolve(),
      upsertPoiCatalogObservations(supabase, {
        city,
        state,
        nicheSlug,
        pois: [...discoveredTerritorial.competitors, ...discoveredTerritorial.anchors],
      }),
    ]);

    const allPois: GeoPointOfInterest[] = [...competitors, ...anchors];
    const goatMetrics = computeGoatGravitationalAccessibility(
      coords.latitude,
      coords.longitude,
      allPois,
      1.2,
    );

    const hasRealIbge = ibgeData.population > 0;
    const monthlyPerCapitaIncomeBrl =
      hasRealIbge && ibgeData.perCapitaGdpEstimatedBrl > 0
        ? Math.max(1650, Math.round((ibgeData.perCapitaGdpEstimatedBrl / 12) * 0.68))
        : 0;

    const benchmark = resolveEconomicBenchmark(nicheSlug);
    const opProfile =
      OPERATING_MODEL_PROFILES[operatingModel] || OPERATING_MODEL_PROFILES.hibrido;
    const effectiveCatchmentRadiusKm = Math.max(
      opProfile.minEffectiveRadiusKm,
      radiusKm * opProfile.effectiveRadiusMultiplier,
    );

    const tamSamSom = hasRealIbge
      ? computeRegionalTamSamSom({
          population: ibgeData.population,
          perCapitaIncomeBrl: monthlyPerCapitaIncomeBrl || 2800,
          nicheMonthlySpendShare: benchmark.monthlySpendShare,
          targetAudienceShare: benchmark.targetAudienceShare,
          competitorCountInRadius: competitors.length,
          catchmentRadiusKm: effectiveCatchmentRadiusKm,
          urbanAreaKm2: ibgeData.territorialAreaKm2 || coords.urbanAreaKm2,
        })
      : {
          tamMonthlyCents: 0,
          samMonthlyCents: 0,
          somMonthlyCents: 0,
          estimatedMarketSharePct: 0,
          catchmentPopulation: 0,
          monthlySpendPerCapitaCents: 0,
        };

    const huffCapture = computeHuffAnd2SfcaMarketCapture({
      targetLat: coords.latitude,
      targetLon: coords.longitude,
      competitors,
      catchmentPopulation: tamSamSom.catchmentPopulation,
      effectiveRadiusKm: radiusKm,
      operatingModel,
      facilitiesCount: serviceFacilities.length,
    });

    const innovationExperience = computeInnovationAndExperienceScore({
      operatingModel,
      nicheSlug,
      selectedFacilities: serviceFacilities,
      competitors,
      ideaDescription,
    });

    const normalizedCity = normalizeCityKey(city);
    let presetKey = "Nacional";
    for (const candidateKey of Object.keys(MUNICIPALITY_DEMOGRAPHIC_PRESETS)) {
      if (normalizeCityKey(candidateKey).includes(normalizedCity)) {
        presetKey = candidateKey;
        break;
      }
    }

    const cohortResult = generateStratifiedSyntheticCohort({
      count: 24,
      municipalityFilter: presetKey,
      seed: `${businessName}:${city}:${targetAddress}:${baseTicketCents}`,
    });

    const nicheObjections = buildNicheObjections(nicheSlug, city, radiusKm);
    const baseTicketBrl = baseTicketCents / 100;
    const signals: CognitivePersonaSignal[] = cohortResult.profiles.map((persona, idx) => {
      const accessibilityBoost = (goatMetrics.normalizedAccessibilityIndex - 50) / 35;
      const perceivedValue = Math.min(
        9.6,
        Math.max(4.5, 6.8 + accessibilityBoost - (persona.cynicism_index - 5) * 0.22),
      );
      const trustScore = Math.min(
        9.5,
        Math.max(4.8, 6.9 + (goatMetrics.anchorCountIn1km > 2 ? 0.6 : 0)),
      );
      const wtpMultiplier = 0.82 + (perceivedValue / 10) * 0.45;
      const reservationPriceBrl = Math.round(baseTicketBrl * wtpMultiplier * 100) / 100;

      return {
        perceived_value_score: Number(perceivedValue.toFixed(2)),
        trust_score: Number(trustScore.toFixed(2)),
        ux_friction_score: 2.6,
        reservation_price_brl: reservationPriceBrl,
        primary_objection: nicheObjections[idx % nicheObjections.length],
        natural_speech_verbatim:
          `Moro em ${persona.decision_heuristics?.neighborhood || "Centro"} (${city}). ` +
          `Para contratar ${benchmark.label.split(",")[0].toLowerCase()} na ${businessName} perto de R$ ${reservationPriceBrl.toFixed(0)}, avalio clareza das condições e confiança no atendimento.`,
      };
    });

    const baseEvaluations = cohortResult.profiles.map((persona, idx) =>
      computePersonaAffordabilityAndMcFaddenUtility(
        persona,
        {
          unitPriceBrl: baseTicketBrl,
          maxInstallments: baseTicketBrl >= 150 ? 3 : 1,
          category: nicheSlug,
        },
        signals[idx],
      ),
    );

    const cohortStats = computeCohortDescriptiveAndEconometricStats(
      cohortResult.profiles,
      baseEvaluations,
      signals,
      {
        unitPriceBrl: baseTicketBrl,
        maxInstallments: baseTicketBrl >= 150 ? 3 : 1,
        category: nicheSlug,
      },
    );

    // Sentimento de mercado Alpha (-0.20 a +0.35) derivado do NPS e aprovação da coorte SimLabs
    const marketSentimentAlpha = Number(
      Math.max(
        -0.2,
        Math.min(0.35, ((cohortStats.overall_approval_rate - 50) / 100) * 0.45),
      ).toFixed(4),
    );

    // Equação Cortex 360 de Preço Dinâmico
    const cortexPrice = computeCortex360DynamicPrice({
      basePriceCents: baseTicketCents,
      marketSentimentAlpha,
      localScarcityBeta: goatMetrics.localScarcityBeta,
      competitorPressureGamma: goatMetrics.competitorPressureGamma,
    });

    const dynamicTicketBrl = cortexPrice.dynamicPriceCents / 100;
    const dynamicEvaluations = cohortResult.profiles.map((persona, idx) =>
      computePersonaAffordabilityAndMcFaddenUtility(
        persona,
        {
          unitPriceBrl: dynamicTicketBrl,
          maxInstallments: dynamicTicketBrl >= 150 ? 3 : 1,
          category: nicheSlug,
        },
        signals[idx],
      ),
    );
    const dynamicApprovedCount = dynamicEvaluations.filter(
      (e) => e.choice_probability_percent >= 50,
    ).length;
    const dynamicApprovalRatePct =
      Math.round((dynamicApprovedCount / Math.max(1, dynamicEvaluations.length)) * 1000) / 10;

    // Viabilidade Financeira Real (Unit Economics: Margem, Break-even real, Payback, VPL/SELIC, LTV/CAC)
    const conversionCaptureFactor = Math.max(0.25, cohortStats.mean_intent_percent / 100);
    const huffShareBlend = Math.max(0.15, huffCapture.huffCaptureProbabilityPct / 100);
    const estimatedMonthlyRevenueCents = Math.round(
      tamSamSom.samMonthlyCents > 0
        ? tamSamSom.samMonthlyCents *
            Math.min(0.45, huffShareBlend * 0.4 + (tamSamSom.estimatedMarketSharePct / 100) * 0.6) *
            conversionCaptureFactor
        : tamSamSom.somMonthlyCents * conversionCaptureFactor,
    );
    const estimatedMonthlyOrders = Math.max(
      1,
      Math.round(estimatedMonthlyRevenueCents / Math.max(100, cortexPrice.dynamicPriceCents)),
    );
    const selicIndicator = macroIndicators.find(
      (m) => m.code === 432 || m.name.toLowerCase().includes("selic"),
    );
    const financialViability = computeFinancialViabilityMetrics({
      avgTicketCents: cortexPrice.dynamicPriceCents,
      operatingModel,
      nicheSlug,
      estimatedRentCents,
      payrollCents,
      otherFixedCents,
      cmvPct,
      taxAndFeesPct,
      capexCents,
      cacCents,
      projectedMonthlyOrders: estimatedMonthlyOrders,
      selicAnnualPct: selicIndicator?.value ?? null,
    });
    const rentToRevenueRatioPct =
      estimatedMonthlyRevenueCents > 0
        ? Math.round((estimatedRentCents / estimatedMonthlyRevenueCents) * 1000) / 10
        : 100;
    const breakevenOrdersPerMonth = financialViability.realBreakevenOrdersPerMonth;

    const dataCompleteness = computeViabilityCompleteness([
      {
        id: "geocoding",
        label: "Geocodificação Exata",
        present: coords.precision !== "city_center",
        fromCache: false,
        detail: `${coords.source} (${coords.precision})`,
      },
      {
        id: "ibge",
        label: "Censo IBGE 2022 & PIB",
        present: hasRealIbge,
        fromCache: Boolean(cachedIbgeHit),
        detail: hasRealIbge ? `${ibgeData.populationFormatted} hab.` : "Indisponível",
      },
      {
        id: "macro",
        label: "Indicadores BCB (SELIC/IPCA)",
        present: macroIndicators.length > 0,
        fromCache: Boolean(cachedMacroHit),
        detail: selicIndicator ? `SELIC ${selicIndicator.value}% a.a.` : "Indisponível",
      },
      {
        id: "neighborhood_flow",
        label: "Fluxo Urbano do Bairro (OSM)",
        present: neighborhoodFlow.isMapped,
        fromCache: Boolean(cachedFlowHit),
        detail: neighborhoodFlow.zoneVocationLabel,
      },
      {
        id: "competitors",
        label: "Concorrentes Reais",
        present: competitors.length > 0,
        fromCache: cachedPoiHits.length > 0,
        detail: `${competitors.length} concorrentes + ${anchors.length} âncoras`,
      },
      {
        id: "cnpj",
        label: "CNPJ / CNAE da Empresa",
        present: Boolean(companyCnpjProfile),
        fromCache: false,
        detail: companyCnpjProfile ? companyCnpjProfile.razaoSocial : "Não vinculado",
      },
      {
        id: "unit_economics",
        label: "Estrutura de Custos & Canal",
        present: !financialViability.usesEstimatedCostDefaults,
        fromCache: false,
        detail: financialViability.usesEstimatedCostDefaults
          ? `Benchmarks do canal ${opProfile.shortLabel}`
          : "Custos reais informados",
      },
    ]);

    const simlabSynthesis: SimLabViabilityCohortSynthesis = {
      sampleSize: cohortResult.profiles.length,
      municipalityPreset: cohortResult.preset.municipality,
      basePriceApprovalRatePct: cohortStats.overall_approval_rate,
      dynamicPriceApprovalRatePct: dynamicApprovalRatePct,
      meanPurchaseIntentPct: cohortStats.mean_intent_percent,
      syntheticNps: cohortStats.synthetic_nps,
      optimalPriceBrl: cohortStats.optimal_price_point_brl,
      modeReservationPriceBrl: cohortStats.mode_reservation_price_brl,
      priceElasticityScore: cohortStats.price_elasticity_score,
      estimatedMonthlyOrders,
      estimatedMonthlyRevenueCents,
      rentToRevenueRatioPct,
      breakevenOrdersPerMonth,
      topObjections: buildNicheObjections(nicheSlug, city, radiusKm),
      personaVerbatims: cohortResult.profiles.slice(0, 6).map((p, idx) => ({
        personaName: p.display_name,
        socialClass: p.abep_social_class,
        neighborhood: String(p.decision_heuristics?.neighborhood || "Centro"),
        incomeBrl: Number(p.financial_sheet?.net_monthly_income_brl ?? p.median_income_brl ?? 0),
        choiceProbabilityPct: baseEvaluations[idx].choice_probability_percent,
        reservationPriceBrl: Number(baseEvaluations[idx].reservation_price_brl ?? 0),
        pricePerception: baseEvaluations[idx].price_perception,
        verbatim: baseEvaluations[idx].social_feed_comment || signals[idx].natural_speech_verbatim,
      })),
    };

    // Score Composto de Viabilidade Comercial (0 a 100) calibrado pelo Canal Operacional + Unit Economics
    const locationWeight = opProfile.physicalLocationWeight * 0.3;
    const scoreAccessibility =
      (goatMetrics.normalizedAccessibilityIndex * 0.55 +
        neighborhoodFlow.alignmentWithOperatingModelScore * 0.45) *
      locationWeight;
    const scoreCohort = cohortStats.overall_approval_rate * 0.28;
    const scoreEconomicsHealth =
      (financialViability.npv24MonthsCents > 0 ? 78 : 38) * 0.22 +
      Math.max(0, Math.min(100, 100 - rentToRevenueRatioPct * 2.0)) * 0.14;
    const scoreInnovationFit =
      (innovationExperience.innovationPotentialScore * 0.5 +
        innovationExperience.serviceExperienceScore * 0.5) *
      (0.36 - locationWeight);
    const viabilityScore = Math.round(
      Math.max(
        12,
        Math.min(
          98,
          scoreAccessibility + scoreCohort + scoreEconomicsHealth + scoreInnovationFit,
        ),
      ),
    );

    let verdict: "GO" | "PIVOT" | "NO_GO" = "GO";
    if (
      viabilityScore < 45 ||
      (opProfile.id === "presencial" && rentToRevenueRatioPct > 45) ||
      financialViability.projectedMonthlyProfitCents < -estimatedRentCents
    ) {
      verdict = "NO_GO";
    } else if (
      viabilityScore < 68 ||
      (opProfile.id === "presencial" && rentToRevenueRatioPct > 25) ||
      financialViability.npv24MonthsCents <= 0
    ) {
      verdict = "PIVOT";
    }

    // PASSO 5: Matriz Competitiva Comperator + Síntese Multi-Agente (IA com Fallback Determinístico)
    const comperatorMatrix = buildComperatorMatrix(
      coords.latitude,
      coords.longitude,
      competitors,
      baseTicketCents,
    );

    const deterministicStrategic = buildDeterministicSwotAndBmc({
      businessName,
      nicheSlug,
      ideaDescription,
      city,
      state,
      targetAddress: cleanedAddress,
      baseTicketCents,
      dynamicPriceCents: cortexPrice.dynamicPriceCents,
      somMonthlyCents: tamSamSom.somMonthlyCents,
      competitorCount: competitors.length,
      accessibilityIndex: goatMetrics.normalizedAccessibilityIndex,
      microregionPopulation: ibgeData.microregion?.population ?? null,
      microregionName: ibgeData.microregion?.immediateRegionName ?? null,
    });

    const dataSources: ViabilityDataSourceAudit[] = [
      {
        id: "geocoding",
        label: "Geocodificação Espacial",
        status: coords.precision === "city_center" ? "partial" : "verified",
        detail: `${coords.source} (${coords.precision})`,
      },
      {
        id: "ibge",
        label: "IBGE Censo 2022 + PIB",
        status: hasRealIbge ? "verified" : "unavailable",
        detail: ibgeData.microregion
          ? `${ibgeData.source} · Microrregião ${ibgeData.microregion.immediateRegionName} (${ibgeData.microregion.municipalitiesCount} municípios)`
          : ibgeData.source,
        url: "https://servicodados.ibge.gov.br/",
      },
      {
        id: "competitors",
        label: "Mapeamento Competitivo Real",
        status: competitors.length > 0 ? "verified" : "partial",
        detail:
          competitors.length > 0
            ? `${competitors.length} concorrentes reais via ${Array.from(new Set(competitors.map((c) => c.sourceLabel || c.source))).join(", ")}`
            : "Nenhum concorrente direto retornado pelas fontes públicas neste raio.",
      },
      {
        id: "bcb",
        label: "Banco Central (Olinda / SGS)",
        status: macroIndicators.length > 0 ? "verified" : "unavailable",
        detail:
          macroIndicators.length > 0
            ? `${macroIndicators.length} indicadores macroeconômicos ativos`
            : "Sem resposta recente da API Olinda/BCB",
        url: "https://olinda.bcb.gov.br/",
      },
      {
        id: "cnpj",
        label: "BrasilAPI Receita Federal (CNPJ)",
        status: companyCnpjProfile ? "verified" : "partial",
        detail: companyCnpjProfile
          ? `${companyCnpjProfile.razaoSocial} (${companyCnpjProfile.cnpj})`
          : storeContextRow?.cnpj
            ? "CNPJ da loja não encontrado na base pública"
            : "Loja sem CNPJ vinculado; enriquecimento aplicado apenas aos concorrentes web",
        url: "https://brasilapi.com.br/",
      },
    ];

    let swotAnalysis = deterministicStrategic.swot;
    let bmcCanvas = deterministicStrategic.bmc;
    let executiveSummary = deterministicStrategic.executiveSummary;
    let tacticalRecommendations = [
      `Posicionar oferta principal em R$ ${dynamicTicketBrl.toFixed(2)} para equilibrar margem e aprovação em ${city}.`,
      `Focar captação local no raio de 500m a 1km ao redor de ${cleanedAddress} (${anchors.length} âncoras identificadas).`,
      competitors.length > 0
        ? `Diferenciar atendimento e canais digitais frente aos ${competitors.length} concorrentes reais mapeados na região.`
        : `Consolidar presença digital inicial em ${city} aproveitando a baixa densidade de concorrentes no raio.`,
      ibgeData.microregion
        ? `Capturar demanda da microrregião ${ibgeData.microregion.immediateRegionName} (${ibgeData.microregion.populationFormatted} hab. em ${ibgeData.microregion.municipalitiesCount} cidades) para diluir o aluguel (${rentToRevenueRatioPct}% da receita).`
        : `Estruturar pacotes e recorrência para diluir o aluguel estimado (${rentToRevenueRatioPct}% da receita projetada).`,
      `Validar variações de preço e objeções no Focus-Group antes de ampliar custos fixos.`,
    ];

    try {
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const aiResponse = await Promise.race([
        executeUnifiedAiCall({
          taskType: "fast_json",
          feature: "geomarketing_cortex_viability",
          responseFormat: "json_object",
          temperature: 0.25,
          maxTokens: 1600,
          storeId: storeId || undefined,
          ownerId: identity?.id || undefined,
          systemPrompt:
            "Você é um consultor sênior de expansão comercial e geomarketing. Use exclusivamente os números reais fornecidos no JSON (IBGE municipal, microrregião, macrorregião, Banco Central, CNPJ e concorrentes reais). Não invente dados ou concorrentes. Retorne estritamente um JSON válido com as chaves: executiveSummary (string direta e objetiva sem jargão), tacticalRecommendations (array de 4 a 5 ações específicas ao nicho), swot ({ strengths: string[], weaknesses: string[], opportunities: string[], threats: string[] }) e bmc ({ key_partners: string[], key_activities: string[], key_resources: string[], value_propositions: string[], customer_relationships: string[], channels: string[], customer_segments: string[], cost_structure: string[], revenue_streams: string[] }). Sem markdown extra.",
          userPrompt: JSON.stringify({
            businessName,
            nicheSlug,
            ideaDescription,
            location: `${cleanedAddress}, ${city} - ${state}`,
            geocodeSource: coords.source,
            geocodePrecision: coords.precision,
            ibgePopulation: ibgeData.population,
            ibgeGdpThousandBrl: ibgeData.gdpThousandBrl,
            perCapitaIncomeBrl: monthlyPerCapitaIncomeBrl,
            ibgeMicroregion: ibgeData.microregion
              ? {
                  name: ibgeData.microregion.immediateRegionName,
                  municipalitiesCount: ibgeData.microregion.municipalitiesCount,
                  population: ibgeData.microregion.population,
                }
              : null,
            ibgeMacroregion: ibgeData.macroregion
              ? {
                  name: ibgeData.macroregion.intermediateRegionName,
                  mesoregion: ibgeData.macroregion.mesoregionName,
                }
              : null,
            macroIndicators: macroIndicators.map((m) => `${m.name}: ${m.value} ${m.unit}`),
            companyCnpjProfile: companyCnpjProfile
              ? {
                  razaoSocial: companyCnpjProfile.razaoSocial,
                  cnae: companyCnpjProfile.cnaeDescription,
                  porte: companyCnpjProfile.porte,
                }
              : null,
            baseTicketBrl,
            cortexDynamicPriceBrl: dynamicTicketBrl,
            somMonthlyBrl: Math.round(tamSamSom.somMonthlyCents / 100),
            competitorsInRadius: competitors.slice(0, 8).map((c) => ({
              name: c.name,
              source: c.sourceLabel || c.source,
              cnpj: c.cnpj || null,
            })),
            anchorsInRadius: anchors.slice(0, 6).map((a) => `${a.name} (${a.category})`),
            viabilityScore,
            verdict,
          }),
        }),
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => reject(new Error("AI_TIMEOUT")), 6000);
        }),
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });

      const rawText = (aiResponse.text || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.executiveSummary && typeof parsed.executiveSummary === "string") {
          executiveSummary = parsed.executiveSummary;
        }
        if (Array.isArray(parsed.tacticalRecommendations) && parsed.tacticalRecommendations.length > 0) {
          tacticalRecommendations = parsed.tacticalRecommendations
            .filter((item: unknown) => typeof item === "string" && item.trim().length > 0)
            .slice(0, 5);
        }
        if (parsed.swot && Array.isArray(parsed.swot.strengths)) {
          swotAnalysis = {
            strengths: parsed.swot.strengths.slice(0, 5),
            weaknesses: (parsed.swot.weaknesses || swotAnalysis.weaknesses).slice(0, 5),
            opportunities: (parsed.swot.opportunities || swotAnalysis.opportunities).slice(0, 5),
            threats: (parsed.swot.threats || swotAnalysis.threats).slice(0, 5),
          };
        }
        if (parsed.bmc && Array.isArray(parsed.bmc.value_propositions)) {
          bmcCanvas = {
            key_partners: parsed.bmc.key_partners || bmcCanvas.key_partners,
            key_activities: parsed.bmc.key_activities || bmcCanvas.key_activities,
            key_resources: parsed.bmc.key_resources || bmcCanvas.key_resources,
            value_propositions: parsed.bmc.value_propositions || bmcCanvas.value_propositions,
            customer_relationships:
              parsed.bmc.customer_relationships || bmcCanvas.customer_relationships,
            channels: parsed.bmc.channels || bmcCanvas.channels,
            customer_segments: parsed.bmc.customer_segments || bmcCanvas.customer_segments,
            cost_structure: parsed.bmc.cost_structure || bmcCanvas.cost_structure,
            revenue_streams: parsed.bmc.revenue_streams || bmcCanvas.revenue_streams,
          };
        }
      }
    } catch {
      // Preserva síntese determinística completa sem interromper a experiência
    }

    const studyId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const realDensityHabKm2 =
      typeof ibgeData.demographicDensityHabKm2 === "number" && ibgeData.demographicDensityHabKm2 > 0
        ? ibgeData.demographicDensityHabKm2
        : undefined;
    const realAreaKm2 =
      typeof ibgeData.territorialAreaKm2 === "number" && ibgeData.territorialAreaKm2 > 0
        ? ibgeData.territorialAreaKm2
        : undefined;

    const dto: ViabilityStudyDTO = {
      id: studyId,
      store_id: storeId || identity?.store_id || null,
      user_id: identity?.id || null,
      business_name: businessName,
      niche_slug: nicheSlug,
      idea_description: ideaDescription,
      target_address: cleanedAddress,
      city,
      state,
      latitude: coords.latitude,
      longitude: coords.longitude,
      geocode_precision: coords.precision,
      geocode_source: coords.source,
      radius_km: radiusKm,
      base_ticket_cents: baseTicketCents,
      estimated_rent_cents: estimatedRentCents,
      viability_score: viabilityScore,
      verdict,
      tam_monthly_cents: tamSamSom.tamMonthlyCents,
      sam_monthly_cents: tamSamSom.samMonthlyCents,
      som_monthly_cents: tamSamSom.somMonthlyCents,
      cortex_dynamic_price_cents: cortexPrice.dynamicPriceCents,
      dynamic_price_multiplier: cortexPrice.multiplier,
      dynamic_price_rationale: cortexPrice.rationale,
      market_sentiment_alpha: marketSentimentAlpha,
      local_scarcity_beta: goatMetrics.localScarcityBeta,
      competitor_pressure_gamma: goatMetrics.competitorPressureGamma,
      gravitational_score: goatMetrics.gravitationalScore,
      accessibility_index: goatMetrics.normalizedAccessibilityIndex,
      competitor_saturation_index: goatMetrics.competitorSaturationIndex,
      territorial_diagnosis: goatMetrics.territorialDiagnosis,
      ibge_population: ibgeData.population,
      ibge_per_capita_income_brl: monthlyPerCapitaIncomeBrl,
      ibge_gdp_thousand_brl: ibgeData.gdpThousandBrl > 0 ? ibgeData.gdpThousandBrl : null,
      ibge_area_km2: realAreaKm2 ?? null,
      ibge_density_hab_km2: realDensityHabKm2,
      ibge_population_year: ibgeData.populationYear || null,
      ibge_gdp_year: ibgeData.gdpYear || null,
      ibge_source: ibgeData.source || null,
      ibge_microregion: ibgeData.microregion ?? null,
      ibge_macroregion: ibgeData.macroregion ?? null,
      macro_indicators: macroIndicators,
      company_cnpj_profile: companyCnpjProfile,
      data_sources: dataSources,
      persisted: true,
      persistence_warning: null,
      sexy_canvas: {
        lust_desire: `Posicionamento diferenciado em ${benchmark.label} para o público de ${city}.`,
        sloth_convenience: "Atendimento direto via WhatsApp e catálogo digital para reduzir atrito na contratação.",
        pride_belonging: `Presença consolidada na comunidade de ${city} com prova social local.`,
        greed_advantage: `Relação custo-benefício clara ao redor do ticket ótimo de R$ ${dynamicTicketBrl.toFixed(2)}.`,
        security_trust: "Condições comerciais transparentes, histórico verificável e suporte pós-venda.",
      },
      porter_five_forces: buildDynamicPorterFiveForces({
        competitorSaturationIndex: goatMetrics.competitorSaturationIndex,
        competitorCount: competitors.length,
        anchorCount: anchors.length,
        radiusKm,
        baseTicketBrl,
        monthlyPerCapitaIncomeBrl,
        population: ibgeData.population,
        city,
        state,
        nicheSlug,
        rentToRevenueRatioPct,
      }),
      tactical_recommendations: tacticalRecommendations,
      operating_model: operatingModel,
      service_facilities: serviceFacilities,
      financial_viability: financialViability,
      huff_capture: huffCapture,
      neighborhood_flow: neighborhoodFlow,
      innovation_experience: innovationExperience,
      data_completeness: dataCompleteness,
      ibge_cempre:
        ibgeData.cempreActiveCompanies || ibgeData.cempreSalariedStaff
          ? {
              activeCompanies: ibgeData.cempreActiveCompanies ?? null,
              salariedStaff: ibgeData.cempreSalariedStaff ?? null,
              year: ibgeData.cempreYear ?? null,
            }
          : null,
      platform_demand_telemetry: platformDemandTelemetry,
      advisor_history: [],
      discovered_competitors: competitors,
      urban_anchors: anchors,
      comperator_matrix: comperatorMatrix,
      swot_analysis: swotAnalysis,
      bmc_canvas: bmcCanvas,
      simlab_synthesis: simlabSynthesis,
      isochrone_geojson: isochroneGeojson,
      executive_summary: executiveSummary,
      created_at: nowIso,
    };

    // Persistência em market_viability_studies e store_viability_studies
    try {
      const { data: inserted, error: insertErr } = await supabase
        .from("market_viability_studies")
        .insert({
          id: dto.id,
          store_id: dto.store_id,
          user_id: dto.user_id,
          business_name: dto.business_name,
          niche_slug: dto.niche_slug,
          idea_description: dto.idea_description,
          target_address: dto.target_address,
          city: dto.city,
          state: dto.state,
          latitude: dto.latitude,
          longitude: dto.longitude,
          radius_km: dto.radius_km,
          base_ticket_cents: dto.base_ticket_cents,
          estimated_rent_cents: dto.estimated_rent_cents,
          viability_score: dto.viability_score,
          verdict: dto.verdict,
          tam_monthly_cents: dto.tam_monthly_cents,
          sam_monthly_cents: dto.sam_monthly_cents,
          som_monthly_cents: dto.som_monthly_cents,
          cortex_dynamic_price_cents: dto.cortex_dynamic_price_cents,
          market_sentiment_alpha: dto.market_sentiment_alpha,
          local_scarcity_beta: dto.local_scarcity_beta,
          competitor_pressure_gamma: dto.competitor_pressure_gamma,
          discovered_competitors: [...competitors, ...anchors],
          comperator_matrix: dto.comperator_matrix,
          swot_analysis: dto.swot_analysis,
          bmc_canvas: dto.bmc_canvas,
          simlab_synthesis: {
            ...dto.simlab_synthesis,
            gravitational_score: dto.gravitational_score,
            accessibility_index: dto.accessibility_index,
            competitor_saturation_index: dto.competitor_saturation_index,
            territorial_diagnosis: dto.territorial_diagnosis,
            ibge_population: dto.ibge_population,
            ibge_per_capita_income_brl: dto.ibge_per_capita_income_brl,
            ibge_gdp_thousand_brl: dto.ibge_gdp_thousand_brl,
            ibge_area_km2: dto.ibge_area_km2,
            ibge_density_hab_km2: dto.ibge_density_hab_km2,
            ibge_population_year: dto.ibge_population_year,
            ibge_gdp_year: dto.ibge_gdp_year,
            ibge_source: dto.ibge_source,
            geocode_precision: dto.geocode_precision,
            geocode_source: dto.geocode_source,
            ibge_microregion: dto.ibge_microregion,
            ibge_macroregion: dto.ibge_macroregion,
            macro_indicators: dto.macro_indicators,
            company_cnpj_profile: dto.company_cnpj_profile,
            data_sources: dto.data_sources,
            dynamic_price_multiplier: dto.dynamic_price_multiplier,
            dynamic_price_rationale: dto.dynamic_price_rationale,
            sexy_canvas: dto.sexy_canvas,
            porter_five_forces: dto.porter_five_forces,
            tactical_recommendations: dto.tactical_recommendations,
            operating_model: dto.operating_model,
            service_facilities: dto.service_facilities,
            financial_viability: dto.financial_viability,
            huff_capture: dto.huff_capture,
            neighborhood_flow: dto.neighborhood_flow,
            innovation_experience: dto.innovation_experience,
            data_completeness: dto.data_completeness,
            ibge_cempre: dto.ibge_cempre,
            platform_demand_telemetry: dto.platform_demand_telemetry,
            advisor_history: dto.advisor_history || [],
          },
          isochrone_geojson: dto.isochrone_geojson,
          executive_summary: dto.executive_summary,
          geocode_precision: dto.geocode_precision ?? null,
          geocode_source: dto.geocode_source ?? null,
          ibge_microregion: dto.ibge_microregion ?? null,
          ibge_macroregion: dto.ibge_macroregion ?? null,
          macro_indicators: dto.macro_indicators ?? [],
          company_cnpj_profile: dto.company_cnpj_profile ?? null,
          data_sources: dto.data_sources ?? [],
          operating_model: dto.operating_model ?? null,
          service_facilities: dto.service_facilities ?? [],
          financial_viability: dto.financial_viability ?? {},
          neighborhood_flow: dto.neighborhood_flow ?? {},
          innovation_experience: dto.innovation_experience ?? {},
          data_completeness: dto.data_completeness ?? {},
        })
        .select("id")
        .maybeSingle();

      if (insertErr) {
        dto.persisted = false;
        dto.persistence_warning = insertErr.message;
      } else if (inserted?.id) {
        dto.id = inserted.id;
      }

      const { error: storeUpsertErr } = await supabase.from("store_viability_studies").upsert({
        id: dto.id,
        store_id: dto.store_id,
        user_id: dto.user_id,
        business_name: dto.business_name,
        niche_slug: dto.niche_slug,
        idea_description: dto.idea_description,
        target_address: dto.target_address,
        city: dto.city,
        state: dto.state,
        latitude: dto.latitude,
        longitude: dto.longitude,
        radius_km: dto.radius_km,
        base_ticket_cents: dto.base_ticket_cents,
        estimated_rent_cents: dto.estimated_rent_cents,
        viability_score: dto.viability_score,
        verdict: dto.verdict,
        tam_monthly_cents: dto.tam_monthly_cents,
        sam_monthly_cents: dto.sam_monthly_cents,
        som_monthly_cents: dto.som_monthly_cents,
        cortex_dynamic_price_cents: dto.cortex_dynamic_price_cents,
        market_sentiment_alpha: dto.market_sentiment_alpha,
        local_scarcity_beta: dto.local_scarcity_beta,
        competitor_pressure_gamma: dto.competitor_pressure_gamma,
        ibge_population: dto.ibge_population,
        ibge_per_capita_income_brl: dto.ibge_per_capita_income_brl,
        ibge_density_hab_km2: dto.ibge_density_hab_km2 ?? null,
        ibge_vehicle_fleet: null,
        ibge_schooling_rate_pct: null,
        discovered_competitors: [...competitors, ...anchors],
        comperator_matrix: dto.comperator_matrix,
        swot_analysis: dto.swot_analysis,
        bmc_canvas: dto.bmc_canvas,
        sexy_canvas: dto.sexy_canvas || {},
        porter_five_forces: dto.porter_five_forces || {},
        tactical_recommendations: dto.tactical_recommendations || [],
        operating_model: dto.operating_model || "hibrido",
        service_facilities: dto.service_facilities || [],
        financial_viability: dto.financial_viability || null,
        neighborhood_flow: dto.neighborhood_flow || null,
        innovation_experience: dto.innovation_experience || null,
        data_completeness: dto.data_completeness || null,
        simlab_synthesis: {
          ...dto.simlab_synthesis,
          gravitational_score: dto.gravitational_score,
          accessibility_index: dto.accessibility_index,
          competitor_saturation_index: dto.competitor_saturation_index,
          territorial_diagnosis: dto.territorial_diagnosis,
          ibge_population: dto.ibge_population,
          ibge_per_capita_income_brl: dto.ibge_per_capita_income_brl,
          ibge_gdp_thousand_brl: dto.ibge_gdp_thousand_brl,
          ibge_area_km2: dto.ibge_area_km2,
          ibge_density_hab_km2: dto.ibge_density_hab_km2,
          ibge_population_year: dto.ibge_population_year,
          ibge_gdp_year: dto.ibge_gdp_year,
          ibge_source: dto.ibge_source,
          geocode_precision: dto.geocode_precision,
          geocode_source: dto.geocode_source,
          ibge_microregion: dto.ibge_microregion,
          ibge_macroregion: dto.ibge_macroregion,
          macro_indicators: dto.macro_indicators,
          company_cnpj_profile: dto.company_cnpj_profile,
          data_sources: dto.data_sources,
          dynamic_price_multiplier: dto.dynamic_price_multiplier,
          dynamic_price_rationale: dto.dynamic_price_rationale,
          sexy_canvas: dto.sexy_canvas,
          porter_five_forces: dto.porter_five_forces,
          tactical_recommendations: dto.tactical_recommendations,
          operating_model: dto.operating_model,
          service_facilities: dto.service_facilities,
          financial_viability: dto.financial_viability,
          huff_capture: dto.huff_capture,
          neighborhood_flow: dto.neighborhood_flow,
          innovation_experience: dto.innovation_experience,
          data_completeness: dto.data_completeness,
          ibge_cempre: dto.ibge_cempre,
          platform_demand_telemetry: dto.platform_demand_telemetry,
          advisor_history: dto.advisor_history || [],
        },
        isochrone_geojson: dto.isochrone_geojson,
        executive_summary: dto.executive_summary,
      });
      dto.persisted = !insertErr || !storeUpsertErr;
      if (storeUpsertErr && !insertErr) {
        dto.persistence_warning = storeUpsertErr.message;
      } else if (!storeUpsertErr && insertErr) {
        dto.persistence_warning = null;
      }
    } catch (err: any) {
      dto.persisted = false;
      dto.persistence_warning = err?.message || "Estudo retornado em memória.";
      console.warn("[geomarketing-cortex] Estudo retornado em memória:", err);
    }

    return dto;
  });

/**
 * 2. Lista os Estudos de Viabilidade e Geomarketing salvos pelo empreendedor/loja.
 */
export const listViabilityStudies = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid().optional().nullable(),
        limit: z.number().int().min(1).max(30).default(10),
      })
      .parse(d || {}),
  )
  .handler(async ({ data }): Promise<ViabilityStudyDTO[]> => {
    const { storeId, limit } = data;
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      return [];
    }
    if (storeId) {
      assertStoreAccess(identity, STAFF_ROLES, storeId);
    }
    const supabase = getServerClient();

    try {
      let query = supabase
        .from("market_viability_studies")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (storeId) {
        query = query.eq("store_id", storeId);
      } else {
        query = query.eq("user_id", identity.id);
      }

      const { data: primaryRows, error } = await query;
      let rows = Array.isArray(primaryRows) ? primaryRows : [];
      if (error || rows.length === 0) {
        let fallbackQuery = supabase
          .from("store_viability_studies")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(limit);
        fallbackQuery = storeId
          ? fallbackQuery.eq("store_id", storeId)
          : fallbackQuery.eq("user_id", identity.id);
        const { data: fallbackRows } = await fallbackQuery;
        if (Array.isArray(fallbackRows) && fallbackRows.length > 0) {
          rows = fallbackRows;
        }
      }
      if (!rows || rows.length === 0) return [];

      return rows.map((row: any) => {
        const rawPois: GeoPointOfInterest[] = Array.isArray(row.discovered_competitors)
          ? row.discovered_competitors
          : [];
        const comps = rawPois.filter((p) => p.kind === "competitor");
        const ancs = rawPois.filter((p) => p.kind === "anchor");
        const sim = row.simlab_synthesis || {};

        return {
          id: row.id,
          store_id: row.store_id,
          user_id: row.user_id,
          business_name: row.business_name,
          niche_slug: row.niche_slug,
          idea_description: row.idea_description,
          target_address: row.target_address,
          city: row.city,
          state: row.state,
          latitude: Number(row.latitude),
          longitude: Number(row.longitude),
          geocode_precision: row.geocode_precision || sim.geocode_precision || undefined,
          geocode_source:
            typeof row.geocode_source === "string"
              ? row.geocode_source
              : typeof sim.geocode_source === "string"
                ? sim.geocode_source
                : null,
          radius_km: Number(row.radius_km || 2.0),
          base_ticket_cents: Number(row.base_ticket_cents || 0),
          estimated_rent_cents: Number(row.estimated_rent_cents || 0),
          viability_score: Number(row.viability_score || 0),
          verdict: (row.verdict as "GO" | "PIVOT" | "NO_GO") || "PIVOT",
          tam_monthly_cents: Number(row.tam_monthly_cents || 0),
          sam_monthly_cents: Number(row.sam_monthly_cents || 0),
          som_monthly_cents: Number(row.som_monthly_cents || 0),
          cortex_dynamic_price_cents: Number(row.cortex_dynamic_price_cents || row.base_ticket_cents || 0),
          dynamic_price_multiplier: Number(sim.dynamic_price_multiplier || 1.0),
          dynamic_price_rationale:
            sim.dynamic_price_rationale ||
            "Preço calibrado pela equação de elasticidade e pressão competitiva local.",
          market_sentiment_alpha: Number(row.market_sentiment_alpha || 0),
          local_scarcity_beta: Number(row.local_scarcity_beta || 0),
          competitor_pressure_gamma: Number(row.competitor_pressure_gamma || 0),
          gravitational_score: Number(sim.gravitational_score || 0),
          accessibility_index: Number(sim.accessibility_index || 0),
          competitor_saturation_index: Number(sim.competitor_saturation_index || 0),
          territorial_diagnosis:
            sim.territorial_diagnosis ||
            "Microzona urbana analisada por isócronas concêntricas.",
          ibge_population: Number(sim.ibge_population ?? row.ibge_population ?? 0),
          ibge_per_capita_income_brl: Number(sim.ibge_per_capita_income_brl ?? row.ibge_per_capita_income_brl ?? 0),
          ibge_gdp_thousand_brl:
            typeof sim.ibge_gdp_thousand_brl === "number" ? sim.ibge_gdp_thousand_brl : null,
          ibge_area_km2: typeof sim.ibge_area_km2 === "number" ? sim.ibge_area_km2 : null,
          ibge_density_hab_km2:
            typeof sim.ibge_density_hab_km2 === "number" ? sim.ibge_density_hab_km2 : undefined,
          ibge_vehicle_fleet:
            typeof sim.ibge_vehicle_fleet === "number" && sim.ibge_vehicle_fleet > 0
              ? sim.ibge_vehicle_fleet
              : undefined,
          ibge_population_year:
            typeof sim.ibge_population_year === "string" ? sim.ibge_population_year : null,
          ibge_gdp_year: typeof sim.ibge_gdp_year === "string" ? sim.ibge_gdp_year : null,
          ibge_source: typeof sim.ibge_source === "string" ? sim.ibge_source : null,
          ibge_microregion: row.ibge_microregion ?? sim.ibge_microregion ?? null,
          ibge_macroregion: row.ibge_macroregion ?? sim.ibge_macroregion ?? null,
          macro_indicators: Array.isArray(row.macro_indicators) && row.macro_indicators.length > 0
            ? row.macro_indicators
            : Array.isArray(sim.macro_indicators)
              ? sim.macro_indicators
              : undefined,
          company_cnpj_profile: row.company_cnpj_profile ?? sim.company_cnpj_profile ?? null,
          data_sources: Array.isArray(row.data_sources) && row.data_sources.length > 0
            ? row.data_sources
            : Array.isArray(sim.data_sources)
              ? sim.data_sources
              : undefined,
          report_pdf_url: row.report_pdf_url || sim.report_pdf_url || null,
          persisted: true,
          persistence_warning: null,
          sexy_canvas: sim.sexy_canvas || row.sexy_canvas || undefined,
          porter_five_forces: sim.porter_five_forces || row.porter_five_forces || undefined,
          tactical_recommendations: Array.isArray(sim.tactical_recommendations)
            ? sim.tactical_recommendations
            : Array.isArray(row.tactical_recommendations)
              ? row.tactical_recommendations
              : undefined,
          operating_model: (row.operating_model || sim.operating_model || "hibrido") as ViabilityOperatingModel,
          service_facilities: Array.isArray(row.service_facilities)
            ? row.service_facilities
            : Array.isArray(sim.service_facilities)
              ? sim.service_facilities
              : [],
          financial_viability: row.financial_viability?.contributionMarginCents
            ? row.financial_viability
            : sim.financial_viability || undefined,
          huff_capture: sim.huff_capture || undefined,
          neighborhood_flow: row.neighborhood_flow?.zoneVocation
            ? row.neighborhood_flow
            : sim.neighborhood_flow || undefined,
          innovation_experience: row.innovation_experience?.innovationPotentialScore !== undefined
            ? row.innovation_experience
            : sim.innovation_experience || undefined,
          data_completeness: row.data_completeness?.scorePct !== undefined
            ? row.data_completeness
            : sim.data_completeness || undefined,
          ibge_cempre: sim.ibge_cempre ?? null,
          platform_demand_telemetry: sim.platform_demand_telemetry ?? null,
          advisor_history: Array.isArray(sim.advisor_history) ? sim.advisor_history : [],
          discovered_competitors: comps,
          urban_anchors: ancs,
          comperator_matrix: Array.isArray(row.comperator_matrix) ? row.comperator_matrix : [],
          swot_analysis: row.swot_analysis || {
            strengths: [],
            weaknesses: [],
            opportunities: [],
            threats: [],
          },
          bmc_canvas: row.bmc_canvas || {
            key_partners: [],
            key_activities: [],
            key_resources: [],
            value_propositions: [],
            customer_relationships: [],
            channels: [],
            customer_segments: [],
            cost_structure: [],
            revenue_streams: [],
          },
          simlab_synthesis: sim,
          isochrone_geojson:
            row.isochrone_geojson && row.isochrone_geojson.type === "FeatureCollection"
              ? row.isochrone_geojson
              : generateCatchmentRingsFeatureCollection(
                  Number(row.latitude || KNOWN_MUNICIPALITY_COORDINATES.chapeco.latitude),
                  Number(row.longitude || KNOWN_MUNICIPALITY_COORDINATES.chapeco.longitude),
                ),
          executive_summary: row.executive_summary || "",
          created_at: row.created_at,
        };
      });
    } catch {
      return [];
    }
  });

/**
 * 2b. Exclui um Estudo de Viabilidade salvo (com validação de tenant/autor).
 */
export const deleteViabilityStudy = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        studyId: z.string().uuid(),
        storeId: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const { studyId, storeId } = data;
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para excluir estudo de viabilidade.");
    }

    const supabase = getServerClient();
    let { data: existingStudy, error: fetchErr } = await supabase
      .from("market_viability_studies")
      .select("id, store_id, user_id")
      .eq("id", studyId)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(fetchErr.message || "Falha ao localizar estudo de viabilidade.");
    }
    if (!existingStudy) {
      const fallbackRes = await supabase
        .from("store_viability_studies")
        .select("id, store_id, user_id")
        .eq("id", studyId)
        .maybeSingle();
      if (fallbackRes.error) {
        throw new Error(fallbackRes.error.message || "Falha ao localizar estudo de viabilidade.");
      }
      existingStudy = fallbackRes.data;
    }
    if (!existingStudy) {
      throw new Error("Estudo de viabilidade não encontrado.");
    }

    const scopedStoreId = storeId || existingStudy.store_id;
    if (scopedStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, scopedStoreId);
    } else if (existingStudy.user_id && existingStudy.user_id !== identity.id && !identity.isPlatformAdmin) {
      throw new Error("Acesso não autorizado a este estudo de viabilidade.");
    }

    const { error: deleteErr } = await supabase
      .from("market_viability_studies")
      .delete()
      .eq("id", studyId);
    if (deleteErr) {
      throw new Error(deleteErr.message || "Falha ao excluir estudo de viabilidade.");
    }

    await supabase.from("store_viability_studies").delete().eq("id", studyId);
    return { success: true };
  });

/**
 * 3. Salva edições In-Page do Business Model Canvas (BMC) e da Matriz SWOT do estudo.
 */
export const saveViabilityCanvasAndSwot = createServerFn({ method: "POST" })
  .validator((d: unknown) => saveViabilityCanvasInputSchema.parse(d))
  .handler(async ({ data }): Promise<{ success: boolean; updatedAt: string }> => {
    const { studyId, storeId, swotAnalysis, bmcCanvas, executiveSummary } = data;
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para salvar alterações do estudo de viabilidade.");
    }

    const supabase = getServerClient();
    let { data: existingStudy, error: fetchErr } = await supabase
      .from("market_viability_studies")
      .select("id, store_id, user_id")
      .eq("id", studyId)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(fetchErr.message || "Falha ao localizar estudo de viabilidade.");
    }
    if (!existingStudy) {
      const fallbackRes = await supabase
        .from("store_viability_studies")
        .select("id, store_id, user_id")
        .eq("id", studyId)
        .maybeSingle();
      if (fallbackRes.error) {
        throw new Error(fallbackRes.error.message || "Falha ao localizar estudo de viabilidade.");
      }
      existingStudy = fallbackRes.data;
    }
    if (!existingStudy) {
      throw new Error("Estudo de viabilidade não encontrado.");
    }

    const scopedStoreId = storeId || existingStudy.store_id;
    if (scopedStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, scopedStoreId);
    } else if (existingStudy.user_id && existingStudy.user_id !== identity.id && !identity.isPlatformAdmin) {
      throw new Error("Acesso não autorizado a este estudo de viabilidade.");
    }

    const updatedAt = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      swot_analysis: swotAnalysis,
      bmc_canvas: bmcCanvas,
      updated_at: updatedAt,
    };
    if (executiveSummary !== undefined) {
      updatePayload.executive_summary = executiveSummary;
    }

    const { error: updateErr } = await supabase
      .from("market_viability_studies")
      .update(updatePayload)
      .eq("id", studyId);

    if (updateErr) {
      throw new Error(updateErr.message || "Falha ao salvar Business Model Canvas e SWOT.");
    }

    await supabase
      .from("store_viability_studies")
      .update(updatePayload)
      .eq("id", studyId);

    if (scopedStoreId) {
      const { error: bmcErr } = await supabase
        .from("store_business_model_canvas")
        .upsert(
          {
            store_id: scopedStoreId,
            key_partners: bmcCanvas.key_partners,
            key_activities: bmcCanvas.key_activities,
            key_resources: bmcCanvas.key_resources,
            value_propositions: bmcCanvas.value_propositions,
            customer_relationships: bmcCanvas.customer_relationships,
            channels: bmcCanvas.channels,
            customer_segments: bmcCanvas.customer_segments,
            cost_structure: bmcCanvas.cost_structure,
            revenue_streams: bmcCanvas.revenue_streams,
            updated_at: updatedAt,
          },
          { onConflict: "store_id" },
        );

      if (bmcErr) {
        throw new Error(bmcErr.message || "Falha ao sincronizar Business Model Canvas da loja.");
      }
    }

    return { success: true, updatedAt };
  });

export interface CompetitorWebAuditDTO {
  competitorId: string;
  competitorName: string;
  communicationTone: string | null;
  publicPriceRange: string | null;
  estimatedRating: number | null;
  digitalMaturityScore: number | null;
  channelsDetected: string[];
  strategicWeaknessToExploit: string | null;
}

export const inspectCompetitorWebPresence = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        competitorId: z.string(),
        competitorName: z.string(),
        category: z.string().default("comercio"),
        city: z.string().default("Chapecó"),
        estimatedTicketCents: z.number().nullable().optional(),
        osmMetadata: z
          .object({
            website: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            whatsapp: z.string().nullable().optional(),
            instagram: z.string().nullable().optional(),
            openingHours: z.string().nullable().optional(),
            brand: z.string().nullable().optional(),
          })
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<CompetitorWebAuditDTO> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Não autorizado a auditar concorrentes.");
    }

    const { competitorId, competitorName, category, city, estimatedTicketCents, osmMetadata } = data;
    const supabase = getServerClient();
    const channelsDetected: string[] = [];
    let estimatedRating: number | null = null;
    let publicPriceRange: string | null = null;
    let digitalMaturityScore: number | null = null;
    let communicationTone: string | null = null;
    let strategicWeaknessToExploit: string | null = null;

    if (competitorId.startsWith("store-")) {
      const storeId = competitorId.slice("store-".length);
      const [{ data: storeRow }, { data: prodRows }] = await Promise.all([
        supabase
          .from("stores")
          .select("id, slug, phone, email, social_links, google_rating, google_review_count, is_active, ai_sales_agent_enabled, pix_key")
          .eq("id", storeId)
          .maybeSingle(),
        supabase
          .from("products")
          .select("price_cents")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .limit(30),
      ]);

      if (storeRow) {
        if (storeRow.is_active && storeRow.slug) channelsDetected.push("Vitrine Waesy");
        if (storeRow.phone) channelsDetected.push("WhatsApp Comercial");
        if (storeRow.email) channelsDetected.push("E-mail Comercial");
        const socials = (storeRow.social_links as Record<string, any>) || {};
        if (socials.instagram) channelsDetected.push("Instagram");
        if (socials.website) channelsDetected.push("Site Institucional");
        if (Number(storeRow.google_review_count || 0) > 0) {
          channelsDetected.push("Google Perfil");
          estimatedRating = typeof storeRow.google_rating === "number" ? Number(storeRow.google_rating) : null;
        }
        const activePrices = (prodRows || [])
          .map((p: any) => Number(p.price_cents))
          .filter((v) => Number.isFinite(v) && v > 0);
        if (activePrices.length > 0) {
          const minBrl = Math.round(Math.min(...activePrices) / 100);
          const maxBrl = Math.round(Math.max(...activePrices) / 100);
          publicPriceRange = minBrl === maxBrl ? `R$ ${minBrl}` : `R$ ${minBrl} a R$ ${maxBrl}`;
        }
        const rawScore =
          channelsDetected.length * 16 +
          (activePrices.length > 0 ? 15 : 0) +
          (storeRow.pix_key ? 10 : 0) +
          (storeRow.ai_sales_agent_enabled ? 15 : 0);
        digitalMaturityScore = Math.min(100, rawScore);
        communicationTone = storeRow.ai_sales_agent_enabled
          ? "Atendimento Automatizado"
          : channelsDetected.length > 0
            ? "Presença Digital Ativa"
            : null;
        if (!storeRow.pix_key || activePrices.length === 0) {
          strategicWeaknessToExploit = `${competitorName} em ${city} não possui catálogo transacional completo publicado nesta vitrine.`;
        }
      }
    } else if (competitorId.startsWith("dir-")) {
      const dirId = competitorId.slice("dir-".length);
      const { data: dirRow } = await supabase
        .from("directory_listings")
        .select("id, website_url, contact_whatsapp, contact_phone, contact_email, rating, reviews_count, price_level")
        .eq("id", dirId)
        .maybeSingle();

      if (dirRow) {
        if (dirRow.website_url) channelsDetected.push("Site Institucional");
        if (dirRow.contact_whatsapp) channelsDetected.push("WhatsApp Comercial");
        if (dirRow.contact_phone) channelsDetected.push("Telefone Direto");
        if (dirRow.contact_email) channelsDetected.push("E-mail Comercial");
        if (Number(dirRow.reviews_count || 0) > 0) {
          channelsDetected.push("Avaliações Registradas");
          estimatedRating = typeof dirRow.rating === "number" ? Number(dirRow.rating) : null;
        }
        digitalMaturityScore = Math.min(100, channelsDetected.length * 20);
        if (dirRow.price_level) {
          publicPriceRange = `Faixa cadastrada: ${dirRow.price_level}`;
        }
        if (!dirRow.website_url && !dirRow.contact_whatsapp) {
          strategicWeaknessToExploit = `${competitorName} (${category}) em ${city} não possui site nem WhatsApp verificados no diretório.`;
        }
      }
    } else if (competitorId.startsWith("osm-")) {
      if (osmMetadata?.website) channelsDetected.push("Site Institucional");
      if (osmMetadata?.whatsapp) channelsDetected.push("WhatsApp Comercial");
      if (osmMetadata?.phone) channelsDetected.push("Telefone Direto");
      if (osmMetadata?.instagram) channelsDetected.push("Instagram");
      if (osmMetadata?.openingHours) channelsDetected.push(`Horário (${osmMetadata.openingHours})`);
      if (channelsDetected.length === 0) {
        channelsDetected.push("OpenStreetMap");
      }

      const verifiedCount = [
        osmMetadata?.website,
        osmMetadata?.whatsapp,
        osmMetadata?.phone,
        osmMetadata?.instagram,
        osmMetadata?.openingHours,
      ].filter(Boolean).length;
      digitalMaturityScore = verifiedCount > 0 ? Math.min(100, verifiedCount * 20) : null;
      communicationTone =
        verifiedCount >= 2
          ? "Presença Pública Documentada"
          : verifiedCount === 1
            ? "Presença Básica"
            : null;

      if (!osmMetadata?.website && !osmMetadata?.whatsapp) {
        strategicWeaknessToExploit = `${competitorName} (${category}) em ${city} não possui site nem WhatsApp públicos mapeados no OpenStreetMap.`;
      } else if (!osmMetadata?.whatsapp) {
        strategicWeaknessToExploit = `${competitorName} não expõe atendimento direto via WhatsApp no registro público.`;
      } else {
        strategicWeaknessToExploit = `${competitorName} não possui vitrine transacional com preços públicos na plataforma.`;
      }
    }

    if (!publicPriceRange && typeof estimatedTicketCents === "number" && estimatedTicketCents > 0) {
      const ticketBrl = Math.round(estimatedTicketCents / 100);
      publicPriceRange = `R$ ${ticketBrl}`;
    }

    // Enriquece o Lakehouse persistente para futuras análises na região (sem interpolação em .or)
    try {
      const poiUpdatePayload = {
        website: osmMetadata?.website ?? undefined,
        phone: osmMetadata?.phone ?? undefined,
        whatsapp: osmMetadata?.whatsapp ?? undefined,
        instagram: osmMetadata?.instagram ?? undefined,
        opening_hours: osmMetadata?.openingHours ?? undefined,
        raw_tags: {
          channelsDetected,
          digitalMaturityScore,
          strategicWeaknessToExploit,
        } as any,
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (competitorId.startsWith("osm-")) {
        await supabase
          .from("viability_poi_catalog")
          .update(poiUpdatePayload)
          .eq("osm_id", competitorId);
      } else {
        const poiFingerprint = `${normalizeCityKey(competitorName)}|${normalizeCityKey(city)}|BR`;
        await supabase
          .from("viability_poi_catalog")
          .update(poiUpdatePayload)
          .eq("poi_fingerprint", poiFingerprint);
      }
    } catch {
      // Nunca interrompe auditoria se catálogo não estiver disponível
    }

    return {
      competitorId,
      competitorName,
      communicationTone,
      publicPriceRange,
      estimatedRating,
      digitalMaturityScore,
      channelsDetected,
      strategicWeaknessToExploit,
    };
  });

export const exportViabilityStudyDossier = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        studyId: z.string(),
        storeId: z.string().optional().nullable(),
        htmlContent: z.string().min(10),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ success: boolean; storagePath: string; publicUrl: string | null }> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Não autorizado a exportar dossiê.");
    }
    const { studyId, storeId, htmlContent } = data;
    const supabase = getServerClient();
    const { data: existingStudy } = await supabase
      .from("market_viability_studies")
      .select("id, store_id, user_id")
      .eq("id", studyId)
      .maybeSingle();

    const scopedStoreId = storeId || existingStudy?.store_id || null;
    if (scopedStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, scopedStoreId);
    } else if (
      existingStudy?.user_id &&
      existingStudy.user_id !== identity.id &&
      !identity.isPlatformAdmin
    ) {
      throw new Error("Acesso não autorizado para exportar este estudo.");
    }

    const folder = scopedStoreId || `user-${identity.id}`;
    const storagePath = `${folder}/${studyId}.html`;
    const bytes = new TextEncoder().encode(htmlContent);

    const { error: uploadError } = await supabase.storage
      .from("viability-reports")
      .upload(storagePath, bytes, {
        contentType: "text/html; charset=utf-8",
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Falha ao enviar dossiê para storage: ${uploadError.message}`);
    }

    const { data: pub } = supabase.storage.from("viability-reports").getPublicUrl(storagePath);
    const publicUrl = pub?.publicUrl || null;
    if (publicUrl) {
      const [{ error: storeErr }, { error: marketErr }] = await Promise.all([
        supabase
          .from("store_viability_studies")
          .update({ report_pdf_url: publicUrl })
          .eq("id", studyId),
        supabase
          .from("market_viability_studies")
          .update({ report_pdf_url: publicUrl })
          .eq("id", studyId),
      ]);
      const updateErr = marketErr || storeErr;
      if (updateErr) {
        throw new Error(`Dossiê salvo, porém falhou ao vincular URL ao estudo: ${updateErr.message}`);
      }
    }
    return { success: true, storagePath, publicUrl };
  });

export const promoteViabilityCompetitorToRadar = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid("Selecione uma loja ativa para monitorar o concorrente"),
        name: z.string().min(2).max(160),
        websiteUrl: z.string().optional().nullable(),
        instagramHandle: z.string().optional().nullable(),
        cnpj: z.string().optional().nullable(),
        cnae: z.string().optional().nullable(),
        latitude: z.number().optional().nullable(),
        longitude: z.number().optional().nullable(),
        distanceKm: z.number().optional().nullable(),
        estimatedTicketCents: z.number().int().optional().nullable(),
        sourceLabel: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      success: boolean;
      alreadyTracked: boolean;
      competitorId: string | null;
      message: string;
    }> => {
      const identity = await getServerIdentity().catch(() => null);
      if (!identity?.id) {
        throw new Error("Não autorizado a adicionar concorrente no Radar de Marca.");
      }

      const {
        storeId,
        name,
        websiteUrl,
        instagramHandle,
        cnpj,
        cnae,
        latitude,
        longitude,
        distanceKm,
        estimatedTicketCents,
        sourceLabel,
        notes,
      } = data;
      assertStoreAccess(identity, STAFF_ROLES, storeId);

      const supabase = getServerClient();
      const normalizeName = (val: string) =>
        val
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .trim();

      const targetNormalized = normalizeName(name);
      const { data: existingRows, error: fetchErr } = await supabase
        .from("market_competitors")
        .select("id, name")
        .eq("store_id", storeId)
        .limit(100);

      if (fetchErr) {
        throw new Error(`Falha ao consultar Radar de Marca: ${fetchErr.message}`);
      }

      const duplicate = (existingRows || []).find(
        (r: any) => normalizeName(String(r.name || "")) === targetNormalized,
      );
      if (duplicate?.id) {
        return {
          success: true,
          alreadyTracked: true,
          competitorId: String(duplicate.id),
          message: `${name} já está monitorado no Radar de Marca.`,
        };
      }

      const cleanUrl = websiteUrl && /^https?:\/\//i.test(websiteUrl) ? websiteUrl : null;
      const cleanHandle = instagramHandle ? instagramHandle.replace(/^@+/, "").trim() || null : null;
      const noteParts = [
        sourceLabel ? `Fonte: ${sourceLabel}` : null,
        cnpj ? `CNPJ: ${cnpj}` : null,
        notes ? notes.trim() : null,
      ].filter(Boolean);

      const { data: inserted, error: insertErr } = await supabase
        .from("market_competitors")
        .insert({
          store_id: storeId,
          name: name.trim(),
          website_url: cleanUrl,
          instagram_handle: cleanHandle,
          cnpj: cnpj ? cnpj.trim() : null,
          cnae: cnae ? cnae.trim() : null,
          latitude: typeof latitude === "number" && Number.isFinite(latitude) ? latitude : null,
          longitude: typeof longitude === "number" && Number.isFinite(longitude) ? longitude : null,
          distance_km: typeof distanceKm === "number" && Number.isFinite(distanceKm) ? distanceKm : null,
          avg_price_cents:
            typeof estimatedTicketCents === "number" && estimatedTicketCents > 0
              ? estimatedTicketCents
              : null,
          source_label: sourceLabel || null,
          source_url: cleanUrl,
          notes: noteParts.length > 0 ? noteParts.join(" · ") : "Adicionado via Estudo de Viabilidade Cortex 360",
          is_active: true,
        })
        .select("id")
        .maybeSingle();

      if (insertErr) {
        throw new Error(`Falha ao inserir concorrente no Radar de Marca: ${insertErr.message}`);
      }

      return {
        success: true,
        alreadyTracked: false,
        competitorId: inserted?.id ? String(inserted.id) : null,
        message: `${name} adicionado ao Radar de Marca.`,
      };
    },
  );

export const getStoreViabilityAvgTicketCents = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid().optional().nullable(),
      })
      .parse(d || {}),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      avgTicketCents: number | null;
      offeringsCount: number;
      suggestedOperatingModel?: ViabilityOperatingModel;
    }> => {
    const { storeId } = data;
    if (!storeId) {
      return { avgTicketCents: null, offeringsCount: 0 };
    }

    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      return { avgTicketCents: null, offeringsCount: 0 };
    }
    assertStoreAccess(identity, STAFF_ROLES, storeId);

    const supabase = getServerClient();
    const fetchOfferingPrices = async (
      table: "tourism_experiences" | "products" | "booking_services",
    ): Promise<Array<{ price_cents?: number | null }>> => {
      try {
        const { data: rows, error } = await supabase
          .from(table)
          .select("price_cents")
          .eq("store_id", storeId)
          .limit(30);
        if (error) {
          console.warn(`[geomarketing-cortex] Falha ao consultar ${table}:`, error.message);
          return [];
        }
        return (rows as Array<{ price_cents?: number | null }> | null) || [];
      } catch (err) {
        console.warn(`[geomarketing-cortex] Exceção ao consultar ${table}:`, err);
        return [];
      }
    };

    const [tourRows, prodRows, servRows] = await Promise.all([
      fetchOfferingPrices("tourism_experiences"),
      fetchOfferingPrices("products"),
      fetchOfferingPrices("booking_services"),
    ]);

    const prices = [...tourRows, ...prodRows, ...servRows]
      .map((row) => Number(row?.price_cents || 0))
      .filter((val) => Number.isFinite(val) && val > 0)
      .sort((a, b) => a - b);

    if (prices.length === 0) {
      return { avgTicketCents: null, offeringsCount: 0 };
    }

    const mid = Math.floor(prices.length / 2);
    const medianCents =
      prices.length % 2 === 1
        ? prices[mid]
        : Math.round((prices[mid - 1] + prices[mid]) / 2);

    return {
      avgTicketCents: medianCents > 0 ? Math.round(medianCents) : null,
      offeringsCount: prices.length,
      suggestedOperatingModel: (tourRows.length > 0 && prodRows.length === 0
        ? "consultivo_online"
        : prodRows.length > 0 && servRows.length === 0
          ? "hibrido"
          : "presencial") as ViabilityOperatingModel,
    };
  });

export interface ViabilityAdvisorAnswerDTO {
  answer: string;
  usedAi: boolean;
}

export const askViabilityAdvisor = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        studyId: z.string().min(2),
        storeId: z.string().uuid().optional().nullable(),
        question: z.string().min(3).max(500),
        contextSnapshot: z.object({
          businessName: z.string(),
          nicheSlug: z.string(),
          city: z.string(),
          state: z.string(),
          viabilityScore: z.number(),
          verdict: z.string(),
          baseTicketCents: z.number(),
          dynamicPriceCents: z.number(),
          estimatedRentCents: z.number(),
          somMonthlyCents: z.number(),
          breakevenOrdersPerMonth: z.number(),
          ibgePopulation: z.number(),
          competitors: z.array(z.string()).max(10),
          anchorsCount: z.number(),
          macroSummary: z.array(z.string()).max(5).optional(),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<ViabilityAdvisorAnswerDTO> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para consultar o assistente de viabilidade.");
    }
    if (data.storeId) {
      assertStoreAccess(identity, STAFF_ROLES, data.storeId);
    }

    const ctx = data.contextSnapshot;
    const somBrl = Math.round(ctx.somMonthlyCents / 100).toLocaleString("pt-BR");
    const optBrl = (ctx.dynamicPriceCents / 100).toFixed(2);
    const rentBrl = Math.round(ctx.estimatedRentCents / 100).toLocaleString("pt-BR");
    const deterministicAnswer =
      `Para ${ctx.businessName} em ${ctx.city}/${ctx.state} (${ctx.verdict} · ${ctx.viabilityScore}/100): ` +
      `o ponto de equilíbrio exige ${ctx.breakevenOrdersPerMonth} vendas/mês no preço ótimo de R$ ${optBrl} ` +
      `para cobrir o aluguel de R$ ${rentBrl} frente a um potencial mensal (SOM) de R$ ${somBrl}. ` +
      (ctx.competitors.length > 0
        ? `Priorize diferenciação digital e atendimento rápido frente aos ${ctx.competitors.length} concorrentes mapeados (${ctx.competitors.slice(0, 3).join(", ")}).`
        : `Aproveite as ${ctx.anchorsCount} âncoras urbanas próximas para acelerar aquisição inicial.`);

    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const aiRes = await Promise.race([
        executeUnifiedAiCall({
          taskType: "fast_json",
          feature: "geomarketing_cortex_advisor",
          responseFormat: "json_object",
          temperature: 0.25,
          maxTokens: 600,
          storeId: data.storeId || undefined,
          ownerId: identity.id,
          systemPrompt:
            'Você é o Consultor Sênior de Geomarketing e Expansão da Waesy. Responda à pergunta do empreendedor de forma direta, prática e concisa (máximo 4 frases) usando EXCLUSIVAMENTE os números reais fornecidos no contexto. Nunca invente concorrentes ou estatísticas. Retorne JSON válido {"answer": "..."}.',
          userPrompt: JSON.stringify({
            question: data.question,
            context: ctx,
          }),
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("AI_TIMEOUT")), 6000);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });

      const raw = (aiRes.text || "").trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed?.answer && typeof parsed.answer === "string" && parsed.answer.trim().length > 10) {
          const finalAnswer = parsed.answer.trim();
          await persistAdvisorTurn(data.studyId, data.question, finalAnswer, identity).catch(() => {});
          return { answer: finalAnswer, usedAi: true };
        }
      }
    } catch {
      // Preserva resposta determinística calculada sobre dados reais
    }

    await persistAdvisorTurn(data.studyId, data.question, deterministicAnswer, identity).catch(() => {});
    return { answer: deterministicAnswer, usedAi: false };
  });

async function persistAdvisorTurn(
  studyId: string,
  question: string,
  answer: string,
  identity: { id: string | null; isPlatformAdmin?: boolean; store_id?: string | null; memberships?: any[] },
): Promise<void> {
  const supabase = getServerClient();
  const { data: row } = await supabase
    .from("market_viability_studies")
    .select("simlab_synthesis, store_id, user_id")
    .eq("id", studyId)
    .maybeSingle();
  if (row?.store_id) {
    assertStoreAccess(identity as any, STAFF_ROLES, row.store_id);
  } else if (row?.user_id && row.user_id !== identity.id && !identity.isPlatformAdmin) {
    return;
  }
  const currentSim = (row?.simlab_synthesis as Record<string, any>) || {};
  const history = Array.isArray(currentSim.advisor_history) ? currentSim.advisor_history : [];
  const nextHistory = [
    ...history.slice(-14),
    { question, answer, askedAt: new Date().toISOString() },
  ];
  const updatedAt = new Date().toISOString();
  await Promise.all([
    row
      ? supabase
          .from("market_viability_studies")
          .update({
            simlab_synthesis: { ...currentSim, advisor_history: nextHistory },
            updated_at: updatedAt,
          })
          .eq("id", studyId)
      : Promise.resolve(),
    supabase
      .from("store_viability_studies")
      .update({
        simlab_synthesis: { ...currentSim, advisor_history: nextHistory },
        updated_at: updatedAt,
      })
      .eq("id", studyId),
  ]);
}
