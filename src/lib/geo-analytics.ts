/**
 * geo-analytics.ts — Motor Espacial & Econométrico de Geomarketing (GOAT / Geowire) e Cortex 360
 *
 * Implementa trigonometria esférica determinística (zero dependência externa de Turf),
 * polígonos GeoJSON de isócronas (500m / 1km / 2km), acessibilidade gravitacional GOAT,
 * dimensionamento de mercado TAM/SAM/SOM via Censo IBGE 2022 e Precificação Dinâmica Cortex 360.
 */

import { clamp } from "@/lib/utils";

const EARTH_RADIUS_KM = 6371.0088;

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

export interface IsochroneProperties {
  radiusKm: number;
  areaKm2: number;
  travelMode: "walk_5min" | "walk_10min" | "drive_5min" | "custom";
  label: string;
  estimatedMinutes: number;
}

export interface IsochroneFeatureGeoJSON {
  type: "Feature";
  properties: IsochroneProperties;
  geometry: {
    type: "Polygon";
    coordinates: number[][][];
  };
}

export interface IsochroneFeatureCollectionGeoJSON {
  type: "FeatureCollection";
  features: IsochroneFeatureGeoJSON[];
}

export interface GeoPointOfInterest {
  id: string;
  name: string;
  kind: "competitor" | "anchor" | "partner";
  category: string;
  latitude: number;
  longitude: number;
  weight?: number;
  avgPriceCents?: number | null;
  rating?: number | null;
  reviewsCount?: number | null;
  source?:
    | "supabase_directory"
    | "supabase_store"
    | "osm_overpass"
    | "web_search"
    | "market_radar"
    | "brasilapi_cnpj"
    | "heuristic_local";
  address?: string | null;
  website?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  openingHours?: string | null;
  brand?: string | null;
  cnpj?: string | null;
  cnae?: string | null;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
}

export interface GoatAccessibilityResult {
  gravitationalScore: number;
  normalizedAccessibilityIndex: number; // 0..100
  competitorSaturationIndex: number; // 0..100
  competitorCountIn500m: number;
  competitorCountIn1km: number;
  competitorCountIn2km: number;
  anchorCountIn1km: number;
  localScarcityBeta: number;
  competitorPressureGamma: number;
  territorialDiagnosis: string;
}

export interface RegionalTamSamSomInput {
  population: number;
  perCapitaIncomeBrl: number;
  nicheMonthlySpendShare?: number;
  targetAudienceShare?: number;
  competitorCountInRadius?: number;
  catchmentRadiusKm?: number;
  urbanAreaKm2?: number;
}

export interface RegionalTamSamSomResult {
  tamMonthlyCents: number;
  samMonthlyCents: number;
  somMonthlyCents: number;
  estimatedMarketSharePct: number;
  catchmentPopulation: number;
  monthlySpendPerCapitaCents: number;
}

export interface Cortex360DynamicPriceInput {
  basePriceCents: number;
  marketSentimentAlpha: number;
  localScarcityBeta: number;
  competitorPressureGamma: number;
  sentimentScore?: number;
  scarcityScore?: number;
  competitionScore?: number;
}

export interface Cortex360DynamicPriceResult {
  basePriceCents: number;
  dynamicPriceCents: number;
  multiplier: number;
  sentimentFactor: number;
  scarcityFactor: number;
  competitionFactor: number;
  rationale: string;
}

export const KNOWN_MUNICIPALITY_COORDINATES: Record<
  string,
  { latitude: number; longitude: number; state: string; urbanAreaKm2: number }
> = {
  "sao miguel do oeste": {
    latitude: -26.7253,
    longitude: -53.5183,
    state: "SC",
    urbanAreaKm2: 18.5,
  },
  chapeco: {
    latitude: -27.1004,
    longitude: -52.6152,
    state: "SC",
    urbanAreaKm2: 62.0,
  },
  pinhalzinho: {
    latitude: -26.8481,
    longitude: -52.9911,
    state: "SC",
    urbanAreaKm2: 11.5,
  },
  maravilha: {
    latitude: -26.7619,
    longitude: -53.1736,
    state: "SC",
    urbanAreaKm2: 14.0,
  },
  concordia: {
    latitude: -27.2335,
    longitude: -52.0238,
    state: "SC",
    urbanAreaKm2: 28.0,
  },
  xanxere: {
    latitude: -26.8747,
    longitude: -52.4036,
    state: "SC",
    urbanAreaKm2: 21.0,
  },
  lages: {
    latitude: -27.815,
    longitude: -50.3264,
    state: "SC",
    urbanAreaKm2: 54.0,
  },
  florianopolis: {
    latitude: -27.5949,
    longitude: -48.5482,
    state: "SC",
    urbanAreaKm2: 115.0,
  },
  "sao jose": {
    latitude: -27.6136,
    longitude: -48.6366,
    state: "SC",
    urbanAreaKm2: 48.0,
  },
  "sao paulo": {
    latitude: -23.5505,
    longitude: -46.6333,
    state: "SP",
    urbanAreaKm2: 960.0,
  },
  curitiba: {
    latitude: -25.4284,
    longitude: -49.2733,
    state: "PR",
    urbanAreaKm2: 320.0,
  },
  "porto alegre": {
    latitude: -30.0346,
    longitude: -51.2177,
    state: "RS",
    urbanAreaKm2: 280.0,
  },
};

export const NICHE_ECONOMIC_BENCHMARKS: Record<
  string,
  {
    label: string;
    monthlySpendShare: number;
    targetAudienceShare: number;
    osmTags: Array<{ key: string; value: string }>;
    defaultFeatures: string[];
  }
> = {
  gastronomia: {
    label: "Gastronomia, Restaurantes & Delivery",
    monthlySpendShare: 0.085,
    targetAudienceShare: 0.38,
    osmTags: [
      { key: "amenity", value: "restaurant" },
      { key: "amenity", value: "fast_food" },
      { key: "amenity", value: "cafe" },
    ],
    defaultFeatures: [
      "Pedido Online / Waesy Delivery",
      "Atendimento Presencial",
      "Tempo Médio < 35 min",
      "Programa de Fidelidade / Cashback",
    ],
  },
  varejo: {
    label: "Varejo, Moda & Comércio Especializado",
    monthlySpendShare: 0.065,
    targetAudienceShare: 0.32,
    osmTags: [
      { key: "shop", value: "clothes" },
      { key: "shop", value: "supermarket" },
      { key: "shop", value: "convenience" },
      { key: "shop", value: "department_store" },
    ],
    defaultFeatures: [
      "Catálogo Digital Atualizado",
      "Entrega Expressa MotoLink",
      "Parcelamento PIX / Cartão",
      "Retirada na Loja (Click & Collect)",
    ],
  },
  servicos: {
    label: "Serviços Profissionais, Estética & Clínicas",
    monthlySpendShare: 0.055,
    targetAudienceShare: 0.28,
    osmTags: [
      { key: "amenity", value: "clinic" },
      { key: "shop", value: "beauty" },
      { key: "shop", value: "hairdresser" },
      { key: "office", value: "company" },
    ],
    defaultFeatures: [
      "Agendamento Online 24/7",
      "Avaliações Verificadas",
      "Pacotes Recorrentes / Assinatura",
      "Estacionamento Próprio / Fácil Acesso",
    ],
  },
  turismo: {
    label: "Turismo, Viagens, Hospedagem & Experiências",
    monthlySpendShare: 0.045,
    targetAudienceShare: 0.24,
    osmTags: [
      { key: "office", value: "travel_agent" },
      { key: "shop", value: "travel_agency" },
      { key: "tourism", value: "travel_agency" },
    ],
    defaultFeatures: [
      "Emissão de Vouchers & Passagens",
      "Pacotes & Roteiros Guiados",
      "Tarifário Dinâmico & Disponibilidade",
      "Suporte Concierge WhatsApp",
    ],
  },
  imobiliario: {
    label: "Imobiliário, Locação & Gestão Patrimonial",
    monthlySpendShare: 0.12,
    targetAudienceShare: 0.18,
    osmTags: [
      { key: "office", value: "estate_agent" },
      { key: "office", value: "architect" },
    ],
    defaultFeatures: [
      "Vistoria Digital & Assinatura Eletrônica",
      "Captação Exclusiva na Região",
      "Gestão de Garantias e Locação",
      "Atendimento Consultivo",
    ],
  },
  fitness: {
    label: "Academias, Esportes & Bem-Estar",
    monthlySpendShare: 0.04,
    targetAudienceShare: 0.22,
    osmTags: [
      { key: "leisure", value: "fitness_centre" },
      { key: "leisure", value: "sports_centre" },
    ],
    defaultFeatures: [
      "Horário Estendido",
      "Planos Recorrentes Sem Multa",
      "Avaliação Física Inclusa",
      "Climatização Completa",
    ],
  },
  farmacia: {
    label: "Farmácias, Drogarias & Manipulação",
    monthlySpendShare: 0.048,
    targetAudienceShare: 0.45,
    osmTags: [
      { key: "amenity", value: "pharmacy" },
      { key: "shop", value: "chemist" },
    ],
    defaultFeatures: [
      "Convênio & Programa Fidelidade",
      "Entrega Rápida de Medicamentos",
      "Atenção Farmacêutica",
      "Plantão / Horário Estendido",
    ],
  },
  automotivo: {
    label: "Automotivo, Oficinas, Autopeças & Revendas",
    monthlySpendShare: 0.072,
    targetAudienceShare: 0.26,
    osmTags: [
      { key: "shop", value: "car_repair" },
      { key: "shop", value: "car" },
      { key: "shop", value: "car_parts" },
    ],
    defaultFeatures: [
      "Orçamento Digital & Checklist OS",
      "Garantia em Peças e Mão de Obra",
      "Agendamento de Revisão",
      "Leva e Traz / Guincho Parceiro",
    ],
  },
  pet: {
    label: "Pet Shop, Clínicas Veterinárias & Banho/Tosa",
    monthlySpendShare: 0.038,
    targetAudienceShare: 0.25,
    osmTags: [
      { key: "shop", value: "pet" },
      { key: "amenity", value: "veterinary" },
    ],
    defaultFeatures: [
      "Agendamento de Banho & Tosa",
      "Assinatura de Ração Recorrente",
      "Prontuário Veterinário Digital",
      "Taxi Pet Local",
    ],
  },
  saude: {
    label: "Saúde, Clínicas Médicas, Odontologia & Psicologia",
    monthlySpendShare: 0.068,
    targetAudienceShare: 0.34,
    osmTags: [
      { key: "amenity", value: "clinic" },
      { key: "amenity", value: "dentist" },
      { key: "amenity", value: "doctors" },
    ],
    defaultFeatures: [
      "Agendamento Online & Confirmação WhatsApp",
      "Prontuário Eletrônico & Anamnese",
      "Atendimento Particular e Convênios",
      "Teleconsulta / Retorno Assistido",
    ],
  },
  beleza: {
    label: "Salões de Beleza, Barbearias & Estética",
    monthlySpendShare: 0.042,
    targetAudienceShare: 0.35,
    osmTags: [
      { key: "shop", value: "hairdresser" },
      { key: "shop", value: "beauty" },
    ],
    defaultFeatures: [
      "Reserva por Profissional 24/7",
      "Clube de Assinatura / Recorrência",
      "Portfólio Visual de Procedimentos",
      "Lembrete Automático de Retorno",
    ],
  },
  mercado: {
    label: "Supermercados, Padarias, Açougues & Perecíveis",
    monthlySpendShare: 0.145,
    targetAudienceShare: 0.65,
    osmTags: [
      { key: "shop", value: "supermarket" },
      { key: "shop", value: "bakery" },
      { key: "shop", value: "butcher" },
    ],
    defaultFeatures: [
      "Hortifrúti e Padaria Frescos Diários",
      "Ofertas da Semana & Clube",
      "Compra Online com Retirada/Entrega",
      "Pesagem e Etiquetagem Ágil",
    ],
  },
  advocacia: {
    label: "Advocacia, Contabilidade & Consultoria Jurídica",
    monthlySpendShare: 0.036,
    targetAudienceShare: 0.14,
    osmTags: [
      { key: "office", value: "lawyer" },
      { key: "office", value: "accountant" },
      { key: "office", value: "company" },
    ],
    defaultFeatures: [
      "Triagem Consultiva & Agendamento",
      "Acompanhamento Digital de Processos",
      "Contratos Honorários Transparentes",
      "Atendimento Presencial e Remoto",
    ],
  },
  educacao: {
    label: "Educação, Cursos, Idiomas & Treinamentos",
    monthlySpendShare: 0.052,
    targetAudienceShare: 0.21,
    osmTags: [
      { key: "amenity", value: "school" },
      { key: "amenity", value: "language_school" },
      { key: "amenity", value: "college" },
    ],
    defaultFeatures: [
      "Matrícula Digital & Mensalidade Recorrente",
      "Turmas Presenciais e Híbridas",
      "Aula Experimental Gratuita",
      "Certificação Reconhecida",
    ],
  },
  eventos: {
    label: "Eventos, Buffets, Espaços & Produção Cultural",
    monthlySpendShare: 0.032,
    targetAudienceShare: 0.18,
    osmTags: [
      { key: "amenity", value: "events_venue" },
      { key: "amenity", value: "conference_centre" },
      { key: "amenity", value: "theatre" },
    ],
    defaultFeatures: [
      "Venda de Ingressos por Lote",
      "Orçamento de Eventos Sob Medida",
      "Check-in Digital QR Code",
      "Estrutura Audiovisual & Buffet",
    ],
  },
};

const CANONICAL_TO_BENCHMARK_KEY: Record<string, string> = {
  gastronomy: "gastronomia",
  retail: "varejo",
  services: "servicos",
  tourism: "turismo",
  real_estate: "imobiliario",
  pharmacy: "farmacia",
  automotive: "automotivo",
  vet_petshop: "pet",
  healthcare: "saude",
  dental: "saude",
  psychology: "saude",
  beauty_salon: "beleza",
  barbershop: "beleza",
  aesthetics_clinic: "beleza",
  market_perishables: "mercado",
  law_firm: "advocacia",
  accounting: "advocacia",
  education: "educacao",
  events: "eventos",
  organizations: "servicos",
  generic: "varejo",
};

export function resolveEconomicBenchmark(nicheSlug: string) {
  const key = (nicheSlug || "").trim().toLowerCase();
  const mappedKey = CANONICAL_TO_BENCHMARK_KEY[key] || key;
  return NICHE_ECONOMIC_BENCHMARKS[mappedKey] || NICHE_ECONOMIC_BENCHMARKS.gastronomia;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function normalizeCityKey(cityName: string): string {
  return (cityName || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Lê telemetria geográfica persistida no cliente (`waesy_master_location`).
 */
export function getClientGeoTelemetry() {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem("waesy_master_location");
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.city === "string" && parsed.city !== "Global") {
      return {
        city: parsed.city,
        state: parsed.state,
        lat: parsed.lat,
        lng: parsed.lng,
        source: parsed.source || "gps",
      };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function findKnownCityCoordinates(cityName: string): {
  latitude: number;
  longitude: number;
  state: string;
  urbanAreaKm2: number;
} | null {
  const norm = normalizeCityKey(cityName);
  if (!norm) return null;
  if (KNOWN_MUNICIPALITY_COORDINATES[norm]) {
    return KNOWN_MUNICIPALITY_COORDINATES[norm];
  }
  for (const [key, coords] of Object.entries(KNOWN_MUNICIPALITY_COORDINATES)) {
    if (norm.includes(key) || (norm.length >= 4 && key.includes(norm))) {
      return coords;
    }
  }
  return null;
}

export function resolveKnownCityCoordinates(cityName: string): {
  latitude: number;
  longitude: number;
  state: string;
  urbanAreaKm2: number;
} {
  return findKnownCityCoordinates(cityName) ?? KNOWN_MUNICIPALITY_COORDINATES.chapeco;
}

/**
 * 1. Distância geodésica exata pela Fórmula de Haversine em quilômetros.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return roundTo(EARTH_RADIUS_KM * c, 4);
}

/**
 * 2. Gera polígono GeoJSON determinístico de isócrona/raio de captura sobre a esfera terrestre
 * (estilo plan4better/goat):
 * - 0.5 km: Caminhada 5 min (Área Primária)
 * - 1.0 km: Caminhada 10 min (Área Secundária)
 * - 2.0 km: Deslocamento Motorizado 5 min / Delivery Curto (Área Terciária)
 */
export function generateIsochronePolygonGeoJSON(
  centerLat: number,
  centerLon: number,
  radiusKm: number,
  points: number = 64,
): IsochroneFeatureGeoJSON {
  const safeRadiusKm = Math.max(0.05, Number(radiusKm) || 0.5);
  const safePoints = Math.max(12, Math.min(256, Math.round(points || 64)));
  const angularDistance = safeRadiusKm / EARTH_RADIUS_KM;
  const latRad = toRadians(centerLat);
  const lonRad = toRadians(centerLon);

  const ring: number[][] = [];

  for (let i = 0; i < safePoints; i++) {
    const bearing = (2 * Math.PI * i) / safePoints;
    const sinLat =
      Math.sin(latRad) * Math.cos(angularDistance) +
      Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing);
    const pointLatRad = Math.asin(clamp(sinLat, -1, 1));

    const y = Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad);
    const x = Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(pointLatRad);
    const pointLonRad = lonRad + Math.atan2(y, x);

    ring.push([roundTo(toDegrees(pointLonRad), 6), roundTo(toDegrees(pointLatRad), 6)]);
  }

  // Fecha o anel linear conforme especificação RFC 7946 GeoJSON
  if (ring.length > 0) {
    ring.push([ring[0][0], ring[0][1]]);
  }

  const areaKm2 = roundTo(Math.PI * safeRadiusKm * safeRadiusKm, 3);
  let travelMode: IsochroneProperties["travelMode"] = "custom";
  let label = `Raio ${safeRadiusKm} km`;
  let estimatedMinutes = Math.max(2, Math.round(safeRadiusKm * 8));

  if (Math.abs(safeRadiusKm - 0.5) < 0.08) {
    travelMode = "walk_5min";
    label = "500m (5 min a pé · Fluxo Primário)";
    estimatedMinutes = 5;
  } else if (Math.abs(safeRadiusKm - 1.0) < 0.08) {
    travelMode = "walk_10min";
    label = "1 km (10 min a pé · Vizinhança)";
    estimatedMinutes = 10;
  } else if (Math.abs(safeRadiusKm - 2.0) < 0.15) {
    travelMode = "drive_5min";
    label = "2 km (5 min veículo / Delivery)";
    estimatedMinutes = 5;
  }

  return {
    type: "Feature",
    properties: {
      radiusKm: safeRadiusKm,
      areaKm2,
      travelMode,
      label,
      estimatedMinutes,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

/**
 * Gera a coleção completa dos 3 anéis de captura concêntricos (2km, 1km, 500m).
 */
export function generateCatchmentRingsFeatureCollection(
  centerLat: number,
  centerLon: number,
  radiiKm: number[] = [2.0, 1.0, 0.5],
): IsochroneFeatureCollectionGeoJSON {
  return {
    type: "FeatureCollection",
    features: radiiKm.map((r) => generateIsochronePolygonGeoJSON(centerLat, centerLon, r, 64)),
  };
}

/**
 * 3. Índice de Acessibilidade Gravitacional GOAT & Saturação Competitiva Geowire:
 * Oportunidade Gravitacional = \sum_j w_j * exp(-\beta * d_ij)
 */
export function computeGoatGravitationalAccessibility(
  targetLat: number,
  targetLon: number,
  pois: GeoPointOfInterest[],
  impedanceBeta: number = 1.2,
): GoatAccessibilityResult {
  const beta = Math.max(0.1, Number(impedanceBeta) || 1.2);
  let rawGravity = 0;
  let competitorGravity = 0;

  let competitorCountIn500m = 0;
  let competitorCountIn1km = 0;
  let competitorCountIn2km = 0;
  let anchorCountIn1km = 0;

  for (const poi of pois || []) {
    const distKm = calculateHaversineDistanceKm(
      targetLat,
      targetLon,
      poi.latitude,
      poi.longitude,
    );
    const decay = Math.exp(-beta * distKm);
    const weight = Math.max(0.2, Number(poi.weight ?? 1.0));

    if (poi.kind === "competitor") {
      competitorGravity += weight * decay;
      if (distKm <= 0.5) competitorCountIn500m += 1;
      if (distKm <= 1.0) competitorCountIn1km += 1;
      if (distKm <= 2.0) competitorCountIn2km += 1;
    } else {
      rawGravity += weight * decay;
      if (distKm <= 1.0) anchorCountIn1km += 1;
    }
  }

  // Se a lista tiver apenas POIs genéricos ou âncoras, garante pontuação gravitacional proporcional
  const totalGravitySignal = rawGravity + competitorGravity * 0.35;
  const gravitationalScore = roundTo(totalGravitySignal, 3);

  const normalizedAccessibilityIndex = Math.round(
    clamp(100 * (1 - Math.exp(-0.28 * (rawGravity + anchorCountIn1km * 0.6 + 1.2))), 12, 98),
  );

  const competitorSaturationIndex = Math.round(
    clamp(100 * (1 - Math.exp(-0.35 * (competitorGravity + competitorCountIn1km * 0.5))), 0, 99),
  );

  // Escassez local Beta (-0.20 a +0.45): maior quando há muitas âncoras de fluxo e poucos concorrentes em 1km
  const scarcityRaw =
    (anchorCountIn1km * 0.06 + (normalizedAccessibilityIndex / 100) * 0.22) -
    competitorCountIn1km * 0.055;
  const localScarcityBeta = roundTo(clamp(scarcityRaw, -0.2, 0.45), 4);

  // Pressão competitiva Gamma (0.00 a 0.40): cresce com densidade de concorrentes diretos no raio
  const pressureRaw =
    competitorCountIn500m * 0.065 +
    (competitorCountIn1km - competitorCountIn500m) * 0.035 +
    (competitorCountIn2km - competitorCountIn1km) * 0.015;
  const competitorPressureGamma = roundTo(clamp(pressureRaw, 0, 0.4), 4);

  let territorialDiagnosis =
    "Território com baixa saturação e oportunidade de captura pioneira (Oceano Azul local).";
  if (competitorSaturationIndex >= 70) {
    territorialDiagnosis =
      "Alta densidade competitiva na microzona. Exige forte diferenciação de marca, nicho ou conveniência.";
  } else if (competitorSaturationIndex >= 40) {
    territorialDiagnosis =
      "Polos comerciais consolidados com fluxo ativo de pedestres e competição moderada.";
  }

  return {
    gravitationalScore,
    normalizedAccessibilityIndex,
    competitorSaturationIndex,
    competitorCountIn500m,
    competitorCountIn1km,
    competitorCountIn2km,
    anchorCountIn1km,
    localScarcityBeta,
    competitorPressureGamma,
    territorialDiagnosis,
  };
}

/**
 * 4. Dimensionamento Econômico Regional TAM / SAM / SOM (Market-Intelligence-Agent + IBGE Censo 2022)
 */
export function computeRegionalTamSamSom(
  input: RegionalTamSamSomInput,
): RegionalTamSamSomResult {
  const population = Math.max(1000, Math.round(Number(input.population) || 45000));
  const perCapitaIncomeBrl = Math.max(800, Number(input.perCapitaIncomeBrl) || 3200);
  const nicheMonthlySpendShare = clamp(Number(input.nicheMonthlySpendShare ?? 0.065), 0.005, 0.45);
  const targetAudienceShare = clamp(Number(input.targetAudienceShare ?? 0.32), 0.05, 0.95);
  const competitorCount = Math.max(0, Math.round(Number(input.competitorCountInRadius ?? 3)));
  const catchmentRadiusKm = Math.max(0.3, Number(input.catchmentRadiusKm ?? 2.0));
  const urbanAreaKm2 = Math.max(4, Number(input.urbanAreaKm2 ?? 28));

  const monthlySpendPerCapitaCents = Math.round(
    perCapitaIncomeBrl * nicheMonthlySpendShare * 100,
  );

  // TAM Mensal Municipal: População Total * Gasto Mensal per Capita no Nicho
  const tamMonthlyCents = Math.round(population * monthlySpendPerCapitaCents);

  // Fração territorial da isócrona ponderada por concentração central (fator 1.45 de densidade urbana central)
  const catchmentAreaKm2 = Math.PI * catchmentRadiusKm * catchmentRadiusKm;
  const spatialCaptureRatio = clamp((catchmentAreaKm2 / urbanAreaKm2) * 1.45, 0.18, 1.0);
  const catchmentPopulation = Math.round(population * spatialCaptureRatio);

  // SAM Mensal: Mercado Endereçável Servível (Público-alvo do nicho dentro da bacia de captação/entrega)
  const effectiveSamRatio = clamp(targetAudienceShare * Math.max(0.55, spatialCaptureRatio), 0.08, 0.85);
  const samMonthlyCents = Math.round(tamMonthlyCents * effectiveSamRatio);

  // SOM Mensal: Participação Obtível Realista dividida pelos players no raio com peso de entrante digital
  const totalPlayersAfterEntry = competitorCount + 1;
  const rawShare = 1 / totalPlayersAfterEntry;
  const realisticCaptureCap = clamp(rawShare * 0.85, 0.03, 0.45);
  const somMonthlyCents = Math.round(samMonthlyCents * realisticCaptureCap);
  const estimatedMarketSharePct = roundTo(realisticCaptureCap * 100, 2);

  return {
    tamMonthlyCents,
    samMonthlyCents,
    somMonthlyCents,
    estimatedMarketSharePct,
    catchmentPopulation,
    monthlySpendPerCapitaCents,
  };
}

/**
 * 5. Fórmula Canônica de Precificação Dinâmica Cortex 360:
 * Preço Dinâmico = Preço Base * (1 + \alpha * Sentimento de Mercado) * (1 + \beta * Escassez Local) * (1 - \gamma * Pressão da Concorrência)
 */
export function computeCortex360DynamicPrice(
  input: Cortex360DynamicPriceInput,
): Cortex360DynamicPriceResult {
  const basePriceCents = Math.max(0, Math.round(Number(input.basePriceCents) || 0));
  const alpha = clamp(Number(input.marketSentimentAlpha || 0), -0.5, 0.8);
  const beta = clamp(Number(input.localScarcityBeta || 0), -0.5, 0.8);
  const gamma = clamp(Number(input.competitorPressureGamma || 0), 0, 0.75);

  const sentimentSignal =
    input.sentimentScore !== undefined ? clamp(Number(input.sentimentScore), -1, 1) : 1.0;
  const scarcitySignal =
    input.scarcityScore !== undefined ? clamp(Number(input.scarcityScore), -1, 1) : 1.0;
  const competitionSignal =
    input.competitionScore !== undefined ? clamp(Number(input.competitionScore), 0, 1) : 1.0;

  const sentimentFactor = roundTo(1 + alpha * sentimentSignal, 4);
  const scarcityFactor = roundTo(1 + beta * scarcitySignal, 4);
  const competitionFactor = roundTo(1 - gamma * competitionSignal, 4);

  const rawMultiplier = sentimentFactor * scarcityFactor * competitionFactor;
  const multiplier = roundTo(clamp(rawMultiplier, 0.5, 2.2), 4);
  const dynamicPriceCents = Math.round(basePriceCents * multiplier);

  const deltaPct = roundTo((multiplier - 1) * 100, 1);
  let rationale = "";
  if (deltaPct > 3) {
    rationale = `Prêmio de +${deltaPct}% sustentado por sentimento favorável e baixa saturação na isócrona local.`;
  } else if (deltaPct < -3) {
    rationale = `Ajuste competitivo de ${deltaPct}% recomendado para acelerar penetração frente à pressão de concorrentes no raio.`;
  } else {
    rationale = `Preço base em equilíbrio ótimo (${deltaPct >= 0 ? "+" : ""}${deltaPct}%) com a elasticidade e concorrência local.`;
  }

  return {
    basePriceCents,
    dynamicPriceCents,
    multiplier,
    sentimentFactor,
    scarcityFactor,
    competitionFactor,
    rationale,
  };
}

// ============================================================================
// MOTOR V4 — MODELO OPERACIONAL, UNIT ECONOMICS, HUFF/2SFCA, BAIRRO & INOVAÇÃO
// ============================================================================

export type ViabilityOperatingModel =
  | "presencial"
  | "delivery"
  | "ecommerce"
  | "hibrido"
  | "consultivo_online";

export interface OperatingModelProfile {
  id: ViabilityOperatingModel;
  label: string;
  shortLabel: string;
  effectiveRadiusMultiplier: number;
  minEffectiveRadiusKm: number;
  physicalLocationWeight: number;
  digitalChannelWeight: number;
  defaultDeliveryFeeOrFreightPct: number;
  recommendedFacilities: string[];
}

export const OPERATING_MODEL_PROFILES: Record<
  ViabilityOperatingModel,
  OperatingModelProfile
> = {
  presencial: {
    id: "presencial",
    label: "Presencial / Loja Física",
    shortLabel: "Presencial",
    effectiveRadiusMultiplier: 1.0,
    minEffectiveRadiusKm: 0.5,
    physicalLocationWeight: 0.78,
    digitalChannelWeight: 0.22,
    defaultDeliveryFeeOrFreightPct: 0.0,
    recommendedFacilities: [
      "estacionamento",
      "acessibilidade",
      "pagamento_pix_parcelado",
      "horario_estendido",
    ],
  },
  delivery: {
    id: "delivery",
    label: "Delivery & Retirada (Last-Mile)",
    shortLabel: "Delivery",
    effectiveRadiusMultiplier: 2.25,
    minEffectiveRadiusKm: 4.5,
    physicalLocationWeight: 0.28,
    digitalChannelWeight: 0.72,
    defaultDeliveryFeeOrFreightPct: 0.07,
    recommendedFacilities: [
      "delivery_proprio",
      "retirada_balcao",
      "atendimento_whatsapp_24h",
      "pagamento_pix_parcelado",
    ],
  },
  ecommerce: {
    id: "ecommerce",
    label: "Loja Online / E-commerce",
    shortLabel: "E-commerce",
    effectiveRadiusMultiplier: 4.0,
    minEffectiveRadiusKm: 10.0,
    physicalLocationWeight: 0.12,
    digitalChannelWeight: 0.88,
    defaultDeliveryFeeOrFreightPct: 0.06,
    recommendedFacilities: [
      "pagamento_pix_parcelado",
      "delivery_proprio",
      "garantia_pos_venda",
      "atendimento_whatsapp_24h",
    ],
  },
  hibrido: {
    id: "hibrido",
    label: "Híbrido (Ponto Físico + Digital/Delivery)",
    shortLabel: "Híbrido",
    effectiveRadiusMultiplier: 1.8,
    minEffectiveRadiusKm: 3.0,
    physicalLocationWeight: 0.48,
    digitalChannelWeight: 0.52,
    defaultDeliveryFeeOrFreightPct: 0.035,
    recommendedFacilities: [
      "delivery_proprio",
      "retirada_balcao",
      "atendimento_whatsapp_24h",
      "pagamento_pix_parcelado",
    ],
  },
  consultivo_online: {
    id: "consultivo_online",
    label: "Consultivo / Agência (Presencial + Remoto)",
    shortLabel: "Consultivo",
    effectiveRadiusMultiplier: 3.0,
    minEffectiveRadiusKm: 6.0,
    physicalLocationWeight: 0.25,
    digitalChannelWeight: 0.75,
    defaultDeliveryFeeOrFreightPct: 0.015,
    recommendedFacilities: [
      "agendamento_online",
      "atendimento_whatsapp_24h",
      "pagamento_pix_parcelado",
      "garantia_pos_venda",
    ],
  },
};

export const SERVICE_FACILITIES_CATALOG: Array<{
  id: string;
  label: string;
  weight: number;
}> = [
  { id: "delivery_proprio", label: "Entrega / Delivery Rápido", weight: 14 },
  { id: "retirada_balcao", label: "Retirada Expressa (Click & Collect)", weight: 10 },
  { id: "atendimento_whatsapp_24h", label: "Atendimento Ágil WhatsApp", weight: 15 },
  { id: "agendamento_online", label: "Agendamento / Reserva Online", weight: 14 },
  { id: "pagamento_pix_parcelado", label: "PIX + Parcelamento Flexível", weight: 12 },
  { id: "estacionamento", label: "Estacionamento / Fácil Parada", weight: 12 },
  { id: "acessibilidade", label: "Acessibilidade & Conforto", weight: 10 },
  { id: "horario_estendido", label: "Horário Estendido / Fim de Semana", weight: 13 },
  { id: "garantia_pos_venda", label: "Garantia & Pós-Venda Ativo", weight: 12 },
];

export interface FinancialViabilityInput {
  avgTicketCents: number;
  operatingModel: ViabilityOperatingModel;
  nicheSlug: string;
  estimatedRentCents: number;
  payrollCents?: number;
  otherFixedCents?: number;
  cmvPct?: number;
  taxAndFeesPct?: number;
  capexCents?: number;
  cacCents?: number;
  projectedMonthlyOrders: number;
  selicAnnualPct?: number | null;
}

export interface FinancialViabilityResult {
  operatingModel: ViabilityOperatingModel;
  cmvPctUsed: number;
  taxAndFeesPctUsed: number;
  logisticsFeePctUsed: number;
  contributionMarginCents: number;
  contributionMarginPct: number;
  totalFixedCostsCents: number;
  payrollCentsUsed: number;
  otherFixedCentsUsed: number;
  capexCentsUsed: number;
  cacCentsUsed: number;
  realBreakevenOrdersPerMonth: number;
  realBreakevenRevenueCents: number;
  projectedMonthlyRevenueCents: number;
  projectedMonthlyProfitCents: number;
  paybackMonths: number | null;
  npv24MonthsCents: number;
  estimatedAnnualRoiPct: number;
  ltvCents: number;
  ltvToCacRatio: number;
  selicMonthlyDiscountRatePct: number;
  usesEstimatedCostDefaults: boolean;
}

const NICHE_DEFAULT_ECONOMICS: Record<
  string,
  { cmvPct: number; taxPct: number; repeatPerYear: number; retentionYears: number }
> = {
  gastronomia: { cmvPct: 0.36, taxPct: 0.08, repeatPerYear: 10, retentionYears: 1.5 },
  varejo: { cmvPct: 0.48, taxPct: 0.09, repeatPerYear: 4.5, retentionYears: 2.0 },
  servicos: { cmvPct: 0.22, taxPct: 0.09, repeatPerYear: 5.5, retentionYears: 2.2 },
  turismo: { cmvPct: 0.72, taxPct: 0.07, repeatPerYear: 1.8, retentionYears: 2.5 },
  imobiliario: { cmvPct: 0.25, taxPct: 0.11, repeatPerYear: 1.2, retentionYears: 3.0 },
  fitness: { cmvPct: 0.18, taxPct: 0.08, repeatPerYear: 9.0, retentionYears: 1.4 },
  farmacia: { cmvPct: 0.62, taxPct: 0.08, repeatPerYear: 8.5, retentionYears: 2.2 },
  automotivo: { cmvPct: 0.42, taxPct: 0.09, repeatPerYear: 3.2, retentionYears: 2.5 },
  pet: { cmvPct: 0.44, taxPct: 0.08, repeatPerYear: 7.5, retentionYears: 2.2 },
  saude: { cmvPct: 0.20, taxPct: 0.10, repeatPerYear: 4.0, retentionYears: 2.5 },
  beleza: { cmvPct: 0.24, taxPct: 0.08, repeatPerYear: 8.0, retentionYears: 1.8 },
  mercado: { cmvPct: 0.68, taxPct: 0.07, repeatPerYear: 14.0, retentionYears: 2.0 },
  advocacia: { cmvPct: 0.14, taxPct: 0.12, repeatPerYear: 2.4, retentionYears: 3.0 },
  educacao: { cmvPct: 0.26, taxPct: 0.08, repeatPerYear: 8.5, retentionYears: 1.8 },
  eventos: { cmvPct: 0.45, taxPct: 0.09, repeatPerYear: 2.0, retentionYears: 2.0 },
};

export function computeFinancialViabilityMetrics(
  input: FinancialViabilityInput,
): FinancialViabilityResult {
  const model = OPERATING_MODEL_PROFILES[input.operatingModel] || OPERATING_MODEL_PROFILES.hibrido;
  const rawSlug = (input.nicheSlug || "").trim().toLowerCase();
  const mappedSlug = CANONICAL_TO_BENCHMARK_KEY[rawSlug] || rawSlug;
  const nicheEco =
    NICHE_DEFAULT_ECONOMICS[mappedSlug] || NICHE_DEFAULT_ECONOMICS.varejo;

  const avgTicketCents = Math.max(500, Math.round(Number(input.avgTicketCents) || 5000));
  const rentCents = Math.max(0, Math.round(Number(input.estimatedRentCents) || 0));

  const hasCustomPayroll =
    typeof input.payrollCents === "number" && input.payrollCents >= 0;
  const payrollCentsUsed = hasCustomPayroll
    ? Math.round(input.payrollCents!)
    : model.id === "ecommerce" || model.id === "consultivo_online"
      ? 220000
      : 320000;

  const hasCustomOtherFixed =
    typeof input.otherFixedCents === "number" && input.otherFixedCents >= 0;
  const otherFixedCentsUsed = hasCustomOtherFixed
    ? Math.round(input.otherFixedCents!)
    : Math.max(85000, Math.round(rentCents * 0.35));

  const hasCustomCmv = typeof input.cmvPct === "number" && input.cmvPct > 0;
  const cmvPctUsed = clamp(
    hasCustomCmv ? Number(input.cmvPct) : nicheEco.cmvPct,
    0.05,
    0.85,
  );

  const hasCustomTax =
    typeof input.taxAndFeesPct === "number" && input.taxAndFeesPct >= 0;
  const taxAndFeesPctUsed = clamp(
    hasCustomTax ? Number(input.taxAndFeesPct) : nicheEco.taxPct,
    0.02,
    0.3,
  );

  const logisticsFeePctUsed = model.defaultDeliveryFeeOrFreightPct;
  const variableCostRatio = clamp(
    cmvPctUsed + taxAndFeesPctUsed + logisticsFeePctUsed,
    0.1,
    0.92,
  );
  const contributionMarginPct = roundTo((1 - variableCostRatio) * 100, 1);
  const contributionMarginCents = Math.max(
    100,
    Math.round(avgTicketCents * (1 - variableCostRatio)),
  );

  const totalFixedCostsCents = rentCents + payrollCentsUsed + otherFixedCentsUsed;
  const realBreakevenOrdersPerMonth = Math.max(
    1,
    Math.ceil(totalFixedCostsCents / contributionMarginCents),
  );
  const realBreakevenRevenueCents = realBreakevenOrdersPerMonth * avgTicketCents;

  const capexCentsUsed =
    typeof input.capexCents === "number" && input.capexCents > 0
      ? Math.round(input.capexCents)
      : model.id === "ecommerce" || model.id === "consultivo_online"
        ? Math.max(1500000, rentCents * 6)
        : Math.max(3500000, rentCents * 12);

  const cacCentsUsed =
    typeof input.cacCents === "number" && input.cacCents >= 0
      ? Math.round(input.cacCents)
      : Math.max(1200, Math.round(avgTicketCents * (model.digitalChannelWeight * 0.28)));

  const projectedOrders = Math.max(1, Math.round(Number(input.projectedMonthlyOrders) || 1));
  const projectedMonthlyRevenueCents = projectedOrders * avgTicketCents;
  const monthlyAcquisitionSpendCents = Math.round(projectedOrders * 0.35 * cacCentsUsed);
  const projectedMonthlyProfitCents = Math.round(
    projectedOrders * contributionMarginCents -
      totalFixedCostsCents -
      monthlyAcquisitionSpendCents,
  );

  const paybackMonths =
    projectedMonthlyProfitCents > 0
      ? roundTo(capexCentsUsed / projectedMonthlyProfitCents, 1)
      : null;

  const selicAnnual = clamp(Number(input.selicAnnualPct ?? 12.25) / 100, 0.04, 0.25);
  const selicMonthly = Math.pow(1 + selicAnnual, 1 / 12) - 1;
  const selicMonthlyDiscountRatePct = roundTo(selicMonthly * 100, 2);

  // VPL em 24 meses com curva de rampa real: mês 1 (55%), mês 2 (75%), mês 3 (90%), mês 4..24 (100%)
  let npvCents = -capexCentsUsed;
  for (let m = 1; m <= 24; m++) {
    const ramp = m === 1 ? 0.55 : m === 2 ? 0.75 : m === 3 ? 0.9 : 1.0;
    const monthOrders = Math.round(projectedOrders * ramp);
    const monthProfit =
      monthOrders * contributionMarginCents -
      totalFixedCostsCents -
      Math.round(monthOrders * 0.35 * cacCentsUsed);
    npvCents += monthProfit / Math.pow(1 + selicMonthly, m);
  }
  const npv24MonthsCents = Math.round(npvCents);

  const estimatedAnnualRoiPct =
    capexCentsUsed > 0
      ? roundTo(((projectedMonthlyProfitCents * 12) / capexCentsUsed) * 100, 1)
      : 0;

  const ltvCents = Math.round(
    contributionMarginCents * nicheEco.repeatPerYear * nicheEco.retentionYears,
  );
  const ltvToCacRatio = cacCentsUsed > 0 ? roundTo(ltvCents / cacCentsUsed, 2) : 0;

  return {
    operatingModel: model.id,
    cmvPctUsed: roundTo(cmvPctUsed * 100, 1),
    taxAndFeesPctUsed: roundTo(taxAndFeesPctUsed * 100, 1),
    logisticsFeePctUsed: roundTo(logisticsFeePctUsed * 100, 1),
    contributionMarginCents,
    contributionMarginPct,
    totalFixedCostsCents,
    payrollCentsUsed,
    otherFixedCentsUsed,
    capexCentsUsed,
    cacCentsUsed,
    realBreakevenOrdersPerMonth,
    realBreakevenRevenueCents,
    projectedMonthlyRevenueCents,
    projectedMonthlyProfitCents,
    paybackMonths,
    npv24MonthsCents,
    estimatedAnnualRoiPct,
    ltvCents,
    ltvToCacRatio,
    selicMonthlyDiscountRatePct,
    usesEstimatedCostDefaults:
      !hasCustomPayroll || !hasCustomOtherFixed || !hasCustomCmv || !hasCustomTax,
  };
}

export interface HuffAnd2SfcaInput {
  targetLat: number;
  targetLon: number;
  competitors: GeoPointOfInterest[];
  catchmentPopulation: number;
  effectiveRadiusKm: number;
  operatingModel: ViabilityOperatingModel;
  facilitiesCount: number;
}

export interface HuffAnd2SfcaResult {
  huffCaptureProbabilityPct: number;
  twoSfcaSupplyDemandRatio: number; // moradores potenciais por concorrente efetivo
  effectiveRadiusKm: number;
  avgCompetitorMaturityScore: number;
}

export function computeHuffAnd2SfcaMarketCapture(
  input: HuffAnd2SfcaInput,
): HuffAnd2SfcaResult {
  const profile =
    OPERATING_MODEL_PROFILES[input.operatingModel] || OPERATING_MODEL_PROFILES.hibrido;
  const effectiveRadiusKm = roundTo(
    Math.max(
      profile.minEffectiveRadiusKm,
      Number(input.effectiveRadiusKm || 2) * profile.effectiveRadiusMultiplier,
    ),
    2,
  );

  // Atratividade do novo entrante (base 1.0 + facilidades selecionadas + alinhamento digital)
  const entrantAttractiveness =
    1.1 +
    clamp(input.facilitiesCount, 0, 8) * 0.14 +
    profile.digitalChannelWeight * 0.4;
  const lambdaDecay = profile.id === "ecommerce" ? 0.35 : profile.id === "delivery" ? 0.7 : 1.35;
  const entrantUtility = entrantAttractiveness / Math.pow(0.35, lambdaDecay);

  let competitorUtilitySum = 0;
  let maturityTotal = 0;

  for (const comp of input.competitors) {
    const distKm = Math.max(
      0.25,
      calculateHaversineDistanceKm(
        input.targetLat,
        input.targetLon,
        comp.latitude,
        comp.longitude,
      ),
    );
    const digitalSignals =
      (comp.website ? 0.25 : 0) +
      (comp.whatsapp || comp.phone ? 0.2 : 0) +
      (comp.openingHours ? 0.15 : 0) +
      (comp.brand || comp.cnpj ? 0.25 : 0) +
      (comp.rating && comp.rating >= 4 ? 0.2 : 0);
    const compAttractiveness = 0.85 + digitalSignals;
    maturityTotal += clamp(Math.round(digitalSignals * 95), 10, 100);
    competitorUtilitySum += compAttractiveness / Math.pow(distKm, lambdaDecay);
  }

  const totalUtility = entrantUtility + competitorUtilitySum;
  const huffProb = totalUtility > 0 ? clamp((entrantUtility / totalUtility) * 100, 4, 65) : 35;

  const effectivePlayers = Math.max(1, input.competitors.length + 1);
  const twoSfcaSupplyDemandRatio = Math.round(
    Math.max(0, Number(input.catchmentPopulation) || 0) / effectivePlayers,
  );
  const avgCompetitorMaturityScore =
    input.competitors.length > 0 ? Math.round(maturityTotal / input.competitors.length) : 0;

  return {
    huffCaptureProbabilityPct: roundTo(huffProb, 1),
    twoSfcaSupplyDemandRatio,
    effectiveRadiusKm,
    avgCompetitorMaturityScore,
  };
}

export interface NeighborhoodFlowSignalsInput {
  neighborhoodName?: string | null;
  busStopsCount: number;
  parkingCount: number;
  pedestrianWaysCount: number;
  arterialWaysCount: number;
  residentialWaysCount: number;
  commercialOrOfficeCount: number;
  educationAndHealthCount: number;
  operatingModel: ViabilityOperatingModel;
}

export interface NeighborhoodFlowProfile {
  neighborhoodName: string | null;
  isMapped: boolean;
  pedestrianFlowScore: number;
  transitAccessScore: number;
  zoneVocation:
    | "comercial_intenso"
    | "misto_urbano"
    | "residencial_predominante"
    | "polo_servicos"
    | "baixa_densidade_mapeada";
  zoneVocationLabel: string;
  alignmentWithOperatingModelScore: number;
  busStopsCount: number;
  parkingCount: number;
  pedestrianWaysCount: number;
  arterialWaysCount: number;
  commercialOrOfficeCount: number;
  residentialWaysCount: number;
  educationAndHealthCount: number;
  diagnosis: string;
}

export function computeNeighborhoodFlowProfile(
  signals: NeighborhoodFlowSignalsInput,
): NeighborhoodFlowProfile {
  const totalInfrastructure =
    signals.busStopsCount +
    signals.parkingCount +
    signals.pedestrianWaysCount +
    signals.arterialWaysCount +
    signals.residentialWaysCount +
    signals.commercialOrOfficeCount +
    signals.educationAndHealthCount;

  const isMapped = totalInfrastructure > 0;
  const pedestrianRaw =
    signals.pedestrianWaysCount * 8 +
    signals.busStopsCount * 10 +
    signals.commercialOrOfficeCount * 3 +
    signals.educationAndHealthCount * 7;
  const transitRaw =
    signals.arterialWaysCount * 4 +
    signals.busStopsCount * 12 +
    signals.parkingCount * 10;

  const pedestrianFlowScore = isMapped ? Math.round(clamp(pedestrianRaw, 12, 98)) : 0;
  const transitAccessScore = isMapped ? Math.round(clamp(transitRaw, 10, 98)) : 0;

  let zoneVocation: NeighborhoodFlowProfile["zoneVocation"] = "baixa_densidade_mapeada";
  let zoneVocationLabel = "Microzona sem densidade mapeada no OSM";

  if (isMapped) {
    const commercialSignal =
      signals.commercialOrOfficeCount + signals.arterialWaysCount + signals.parkingCount;
    const residentialSignal = signals.residentialWaysCount * 1.4;
    if (signals.educationAndHealthCount >= 4 && commercialSignal >= 8) {
      zoneVocation = "polo_servicos";
      zoneVocationLabel = "Polo de Serviços, Educação & Fluxo Institucional";
    } else if (commercialSignal >= residentialSignal * 1.35 && commercialSignal >= 10) {
      zoneVocation = "comercial_intenso";
      zoneVocationLabel = "Eixo Comercial Intenso / Alto Fluxo Diurno";
    } else if (residentialSignal > commercialSignal * 1.4) {
      zoneVocation = "residencial_predominante";
      zoneVocationLabel = "Bairro Residencial Predominante";
    } else {
      zoneVocation = "misto_urbano";
      zoneVocationLabel = "Zona Urbana Mista (Comércio + Residência)";
    }
  }

  let alignmentScore = 60;
  if (isMapped) {
    if (signals.operatingModel === "presencial") {
      alignmentScore =
        zoneVocation === "comercial_intenso" || zoneVocation === "polo_servicos"
          ? 88
          : zoneVocation === "misto_urbano"
            ? 74
            : 46;
    } else if (signals.operatingModel === "delivery") {
      alignmentScore =
        zoneVocation === "residencial_predominante" || zoneVocation === "misto_urbano"
          ? 86
          : 72;
    } else {
      alignmentScore = transitAccessScore >= 45 ? 82 : 70;
    }
  }

  const diagnosis = !isMapped
    ? "OSM não retornou vias ou pontos de fluxo detalhados para esta microzona; recomenda-se validar o movimento presencialmente."
    : `${zoneVocationLabel}. Detectados ${signals.busStopsCount} pontos de ônibus, ${signals.parkingCount} estacionamentos, ${signals.arterialWaysCount} vias arteriais e ${signals.commercialOrOfficeCount} polos comerciais/escritórios no entorno.`;

  return {
    neighborhoodName: signals.neighborhoodName || null,
    isMapped,
    pedestrianFlowScore,
    transitAccessScore,
    zoneVocation,
    zoneVocationLabel,
    alignmentWithOperatingModelScore: alignmentScore,
    busStopsCount: signals.busStopsCount,
    parkingCount: signals.parkingCount,
    pedestrianWaysCount: signals.pedestrianWaysCount,
    arterialWaysCount: signals.arterialWaysCount,
    commercialOrOfficeCount: signals.commercialOrOfficeCount,
    residentialWaysCount: signals.residentialWaysCount,
    educationAndHealthCount: signals.educationAndHealthCount,
    diagnosis,
  };
}

export interface InnovationAndExperienceResult {
  innovationPotentialScore: number;
  serviceExperienceScore: number;
  competitorDigitalFrictionPct: number;
  recommendedFacilitiesMissing: string[];
  errcMatrix: {
    eliminate: string[];
    reduce: string[];
    raise: string[];
    create: string[];
  };
}

export function computeInnovationAndExperienceScore(input: {
  operatingModel: ViabilityOperatingModel;
  nicheSlug: string;
  selectedFacilities: string[];
  competitors: GeoPointOfInterest[];
  ideaDescription: string;
}): InnovationAndExperienceResult {
  const profile =
    OPERATING_MODEL_PROFILES[input.operatingModel] || OPERATING_MODEL_PROFILES.hibrido;
  const selectedSet = new Set(input.selectedFacilities || []);
  const facilityById = new Map(SERVICE_FACILITIES_CATALOG.map((f) => [f.id, f]));

  let earnedWeight = 0;
  let maxWeight = 0;
  const missingRecommended: string[] = [];

  for (const recId of profile.recommendedFacilities) {
    const item = facilityById.get(recId);
    const w = item?.weight ?? 12;
    maxWeight += w;
    if (selectedSet.has(recId)) {
      earnedWeight += w;
    } else if (item) {
      missingRecommended.push(item.label);
    }
  }
  // Bônus por facilidades extras além das mínimas do canal
  for (const selId of selectedSet) {
    if (!profile.recommendedFacilities.includes(selId)) {
      earnedWeight += (facilityById.get(selId)?.weight ?? 10) * 0.5;
    }
  }
  const serviceExperienceScore = Math.round(
    clamp(maxWeight > 0 ? (earnedWeight / maxWeight) * 85 + 15 : 55, 25, 98),
  );

  // Índice real de atrito digital dos concorrentes descobertos
  const totalComps = input.competitors.length;
  let withoutWebsite = 0;
  let withoutPhoneOrWa = 0;
  let withoutHours = 0;
  for (const c of input.competitors) {
    if (!c.website) withoutWebsite += 1;
    if (!c.whatsapp && !c.phone) withoutPhoneOrWa += 1;
    if (!c.openingHours) withoutHours += 1;
  }
  const competitorDigitalFrictionPct =
    totalComps > 0
      ? Math.round(
          ((withoutWebsite * 0.45 + withoutPhoneOrWa * 0.35 + withoutHours * 0.2) /
            totalComps) *
            100,
        )
      : 50;

  const hasRichDifferential = (input.ideaDescription || "").trim().length >= 30;
  const innovationPotentialScore = Math.round(
    clamp(
      competitorDigitalFrictionPct * 0.45 +
        serviceExperienceScore * 0.35 +
        (hasRichDifferential ? 18 : 6),
      20,
      97,
    ),
  );

  const eliminate: string[] = [];
  const reduce: string[] = [];
  const raise: string[] = [];
  const create: string[] = [];

  if (withoutPhoneOrWa > 0) {
    eliminate.push("Espera sem resposta em orçamento/atendimento (lacuna em concorrentes locais)");
  } else {
    eliminate.push("Etapas manuais repetitivas no primeiro contato");
  }

  reduce.push(
    input.operatingModel === "delivery" || input.operatingModel === "ecommerce"
      ? "Dependência de ponto comercial caro focado apenas em vitrine de rua"
      : "Fricção na escolha e fechamento do pedido",
  );

  if (withoutWebsite > 0) {
    raise.push(
      `Presença digital verificável (${withoutWebsite} de ${Math.max(1, totalComps)} concorrentes mapeados sem site público)`,
    );
  } else {
    raise.push("Velocidade de resposta e clareza de oferta comercial");
  }

  if (missingRecommended.length > 0) {
    create.push(`Ativar ${missingRecommended[0]} como diferencial de experiência no canal ${profile.shortLabel}`);
  } else {
    create.push(`Jornada omnichannel integrada (${profile.label}) com prova social local`);
  }

  return {
    innovationPotentialScore,
    serviceExperienceScore,
    competitorDigitalFrictionPct,
    recommendedFacilitiesMissing: missingRecommended,
    errcMatrix: { eliminate, reduce, raise, create },
  };
}

export interface ViabilityDataCompletenessItem {
  id: string;
  label: string;
  present: boolean;
  fromCache: boolean;
  detail: string;
}

export interface ViabilityDataCompletenessReport {
  scorePct: number;
  level: "alta" | "moderada" | "parcial";
  items: ViabilityDataCompletenessItem[];
}

export function computeViabilityCompleteness(
  items: ViabilityDataCompletenessItem[],
): ViabilityDataCompletenessReport {
  const total = Math.max(1, items.length);
  const presentCount = items.filter((i) => i.present).length;
  const scorePct = Math.round((presentCount / total) * 100);
  const level: ViabilityDataCompletenessReport["level"] =
    scorePct >= 75 ? "alta" : scorePct >= 50 ? "moderada" : "parcial";
  return { scorePct, level, items };
}
