/**
 * home-service-rules.ts — SSOT Puro de Atendimento a Domicílio / In-Loco
 *
 * Centraliza:
 * 1. Gating condicional de `Rotas GPS` (oculta em negócios 100% presenciais).
 * 2. Bifurcação de documento operacional por nicho (Comanda vs OS vs Reserva).
 * 3. Precificação de taxa de deslocamento (fixa, raio grátis + km, zonas/faixas, isenção).
 * 4. Herança de horário de atendimento a domicílio (padrão da loja vs override do profissional).
 */

import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

export type ServiceExecutionModality = "in_store" | "at_home" | "online";

export type ExecutionDocumentKind = "comanda" | "service_order" | "booking";

export type HomeServicePricingModel =
  | "fixed"
  | "free_radius_plus_per_km"
  | "distance_zones"
  | "quote";

export interface HomeServiceDistanceZone {
  id: string;
  label: string;
  maxKm: number;
  feeCents: number;
}

export interface HomeServiceWeeklyHour {
  dayOfWeek: number; // 0 = Dom .. 6 = Sáb
  enabled: boolean;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface HomeServicePolicyConfig {
  enabled: boolean;
  pricingModel: HomeServicePricingModel;
  baseFeeCents: number;
  freeRadiusKm: number;
  perKmCents: number;
  maxRadiusKm: number | null;
  minOrderFreeCents: number | null;
  zones: HomeServiceDistanceZone[];
  defaultHours: HomeServiceWeeklyHour[];
}

export interface ProfessionalHomeServiceConfig {
  offers_home_service?: boolean | null;
  home_service_use_store_hours?: boolean | null;
  home_service_hours?: HomeServiceWeeklyHour[] | null;
  home_service_base_fee_cents?: number | null;
  home_service_per_km_cents?: number | null;
  home_service_radius_km?: number | null;
  home_service_zones?: HomeServiceDistanceZone[] | null;
}

const COMANDA_NICHES = new Set([
  "beauty_salon",
  "barbershop",
  "aesthetics_clinic",
  "healthcare",
  "dental",
  "psychology",
  "vet_petshop",
  "pet",
]);

const SERVICE_ORDER_NICHES = new Set([
  "automotive",
  "tech_repair",
  "rental",
  "rental_events",
  "services",
]);

const ALWAYS_FIELD_SALES_NICHES = new Set([
  "wholesale",
  "b2b",
  "real_estate",
]);

const HOME_SERVICE_ELIGIBLE_NICHES = new Set([
  "beauty_salon",
  "barbershop",
  "aesthetics_clinic",
  "healthcare",
  "dental",
  "psychology",
  "vet_petshop",
  "pet",
  "services",
  "automotive",
  "tech_repair",
  "rental",
  "rental_events",
]);

function extractRawNicheHint(storeOrNiche?: string | Record<string, any> | null): string {
  if (typeof storeOrNiche === "string") {
    const raw = storeOrNiche.trim().toLowerCase();
    if (
      COMANDA_NICHES.has(raw) ||
      SERVICE_ORDER_NICHES.has(raw) ||
      ALWAYS_FIELD_SALES_NICHES.has(raw)
    ) {
      return raw;
    }
    return resolveUnifiedNicheId({ primary_niche_id: raw });
  }
  if (!storeOrNiche || typeof storeOrNiche !== "object") {
    return "";
  }
  const settings = (storeOrNiche.settings as Record<string, any> | null) || {};
  const rawHint = String(
    storeOrNiche.primary_niche_id ||
      settings.niche ||
      settings.segment ||
      settings.type ||
      "",
  )
    .trim()
    .toLowerCase();
  if (
    COMANDA_NICHES.has(rawHint) ||
    SERVICE_ORDER_NICHES.has(rawHint) ||
    ALWAYS_FIELD_SALES_NICHES.has(rawHint)
  ) {
    return rawHint;
  }
  return resolveUnifiedNicheId(storeOrNiche);
}

/**
 * Define o documento operacional gerado quando o atendimento é executado no local do cliente.
 */
export function resolveNicheExecutionDocumentKind(
  storeOrNiche?: string | Record<string, any> | null,
): ExecutionDocumentKind {
  const niche = extractRawNicheHint(storeOrNiche);

  if (COMANDA_NICHES.has(niche)) return "comanda";
  if (SERVICE_ORDER_NICHES.has(niche)) return "service_order";
  return "booking";
}

export function isHomeServiceEligibleNiche(
  storeOrNiche?: string | Record<string, any> | null,
): boolean {
  const niche = extractRawNicheHint(storeOrNiche);
  return HOME_SERVICE_ELIGIBLE_NICHES.has(niche);
}

/**
 * Indica se a loja ativou atendimento a domicílio / in-loco em `stores.settings`.
 */
export function isHomeServiceEnabled(storeSettings?: Record<string, any> | null): boolean {
  if (!storeSettings || typeof storeSettings !== "object") return false;
  const orderTypes = storeSettings.order_types || {};
  const homeCfg = storeSettings.home_service || {};
  return Boolean(
    homeCfg.enabled === true ||
      orderTypes.at_home === true ||
      orderTypes.in_loco === true ||
      storeSettings.business_model === "service_at_client",
  );
}

/**
 * Regra canônica de visibilidade da aba `Rotas GPS` no CRM:
 * - Salões, barbearias, clínicas, oficinas e assistência técnica SÓ veem `Rotas GPS`
 *   quando `at_home` / `in_loco` estiver explicitamente habilitado na loja.
 * - Venda externa B2B / Atacado / Imobiliária mantêm `Rotas GPS` disponível.
 */
export function shouldShowGpsRoutesTab(params: {
  storeSettings?: Record<string, any> | null;
  store?: Record<string, any> | null;
  nicheId?: string | null;
}): boolean {
  const settings = params.storeSettings || params.store?.settings || null;
  const niche = String(
    params.nicheId || (params.store ? extractRawNicheHint(params.store) : ""),
  )
    .trim()
    .toLowerCase();

  if (isHomeServiceEnabled(settings)) return true;
  if (ALWAYS_FIELD_SALES_NICHES.has(niche)) return true;
  if (params.store && ALWAYS_FIELD_SALES_NICHES.has(extractRawNicheHint(params.store))) return true;
  return false;
}

export interface TravelFeeCalculationResult {
  allowed: boolean;
  reason?: string;
  feeCents: number;
  appliedSource: "free_waiver" | "zone" | "fixed" | "distance" | "quote";
  appliedOwner: "professional" | "store" | "service";
}

/**
 * Calcula a taxa de deslocamento seguindo precedência BigTech:
 * Profissional (override se configurado) -> Serviço (se informado) -> Padrão da Loja.
 */
export function calculateHomeServiceTravelFeeCents(params: {
  distanceKm: number;
  orderSubtotalCents?: number;
  storePolicy: Partial<HomeServicePolicyConfig>;
  serviceOverride?: {
    travel_fee_cents?: number | null;
    travel_fee_per_km_cents?: number | null;
    travel_radius_km?: number | null;
  } | null;
  professionalOverride?: ProfessionalHomeServiceConfig | null;
}): TravelFeeCalculationResult {
  const rawDistance = Number(params.distanceKm);
  if (!Number.isFinite(rawDistance) || rawDistance < 0) {
    return {
      allowed: false,
      reason: "Distância inválida para cálculo de deslocamento.",
      feeCents: 0,
      appliedSource: "distance",
      appliedOwner: "store",
    };
  }
  const distanceKm = rawDistance;
  const subtotal = Math.max(0, Math.round(Number(params.orderSubtotalCents || 0)));
  const prof = params.professionalOverride;
  const svc = params.serviceOverride;
  const store = params.storePolicy || {};

  if (prof && prof.offers_home_service === false) {
    return {
      allowed: false,
      reason: "Este profissional não realiza atendimento a domicílio.",
      feeCents: 0,
      appliedSource: "fixed",
      appliedOwner: "professional",
    };
  }

  const maxRadiusKm =
    prof?.home_service_radius_km ??
    svc?.travel_radius_km ??
    store.maxRadiusKm ??
    null;

  if (maxRadiusKm !== null && maxRadiusKm !== undefined && distanceKm > maxRadiusKm) {
    return {
      allowed: false,
      reason: `Fora do raio máximo de atendimento (${maxRadiusKm} km).`,
      feeCents: 0,
      appliedSource: "distance",
      appliedOwner: prof?.home_service_radius_km != null ? "professional" : "store",
    };
  }

  if (
    store.minOrderFreeCents !== null &&
    store.minOrderFreeCents !== undefined &&
    store.minOrderFreeCents > 0 &&
    subtotal >= store.minOrderFreeCents
  ) {
    return {
      allowed: true,
      feeCents: 0,
      appliedSource: "free_waiver",
      appliedOwner: "store",
    };
  }

  const hasProfFeeOverride =
    prof?.home_service_base_fee_cents != null ||
    prof?.home_service_per_km_cents != null ||
    (Array.isArray(prof?.home_service_zones) && prof.home_service_zones.length > 0);
  const hasSvcFeeOverride =
    !hasProfFeeOverride &&
    ((svc?.travel_fee_cents !== null && svc?.travel_fee_cents !== undefined) ||
      (svc?.travel_fee_per_km_cents !== null && svc?.travel_fee_per_km_cents !== undefined));

  const appliedOwner: "professional" | "store" | "service" = hasProfFeeOverride
    ? "professional"
    : hasSvcFeeOverride
      ? "service"
      : "store";

  const zones =
    (prof?.home_service_zones && prof.home_service_zones.length > 0
      ? prof.home_service_zones
      : store.zones) || [];

  if (
    zones.length > 0 &&
    (store.pricingModel === "distance_zones" || (prof?.home_service_zones?.length || 0) > 0)
  ) {
    const sorted = [...zones].sort((a, b) => a.maxKm - b.maxKm);
    const matched = sorted.find((z) => distanceKm <= z.maxKm);
    if (matched) {
      return {
        allowed: true,
        feeCents: Math.max(0, Math.round(matched.feeCents)),
        appliedSource: "zone",
        appliedOwner,
      };
    }
    return {
      allowed: false,
      reason: "Endereço fora das faixas de atendimento configuradas.",
      feeCents: 0,
      appliedSource: "zone",
      appliedOwner,
    };
  }

  if (store.pricingModel === "quote" && !hasProfFeeOverride && !hasSvcFeeOverride) {
    return {
      allowed: true,
      feeCents: 0,
      appliedSource: "quote",
      appliedOwner: "store",
    };
  }

  const baseFeeCents = Math.max(
    0,
    Math.round(
      prof?.home_service_base_fee_cents ??
        (hasSvcFeeOverride ? svc?.travel_fee_cents : undefined) ??
        store.baseFeeCents ??
        0,
    ),
  );
  const perKmCents = Math.max(
    0,
    Math.round(
      prof?.home_service_per_km_cents ??
        (hasSvcFeeOverride ? svc?.travel_fee_per_km_cents : undefined) ??
        store.perKmCents ??
        0,
    ),
  );
  const freeRadiusKm = Math.max(0, Number(store.freeRadiusKm || 0));

  if (perKmCents > 0) {
    const billableKm = Math.max(0, distanceKm - freeRadiusKm);
    const total = baseFeeCents + Math.round(billableKm * perKmCents);
    return {
      allowed: true,
      feeCents: total,
      appliedSource: "distance",
      appliedOwner,
    };
  }

  return {
    allowed: true,
    feeCents: baseFeeCents,
    appliedSource: "fixed",
    appliedOwner,
  };
}

/**
 * Resolve o horário efetivo de atendimento a domicílio para um profissional:
 * - Se `home_service_use_store_hours !== false` ou não houver grade própria: herda padrão da loja.
 * - Caso contrário: usa a grade dedicada de domicílio do profissional.
 */
export function resolveEffectiveHomeServiceHours(
  storeDefaultHours: HomeServiceWeeklyHour[] | null | undefined,
  professional?: ProfessionalHomeServiceConfig | null,
): { source: "professional" | "store"; hours: HomeServiceWeeklyHour[] } {
  const safeStore = Array.isArray(storeDefaultHours) ? storeDefaultHours : [];
  if (!professional || professional.offers_home_service === false) {
    return { source: "store", hours: [] };
  }
  if (professional.home_service_use_store_hours === false) {
    return {
      source: "professional",
      hours: Array.isArray(professional.home_service_hours)
        ? professional.home_service_hours
        : [],
    };
  }
  return { source: "store", hours: safeStore };
}

/**
 * Calcula distância em linha reta (Haversine, em km) entre duas coordenadas geográficas.
 * Utilizado no servidor quando há coordenadas reais da loja e do cliente.
 */
export function haversineDistanceKm(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Calcula distância real de condução (km) via OSRM (OpenStreetMap, 100% open source/gratuito).
 * Cai automaticamente para Haversine se o endpoint público não responder dentro do timeout.
 */
export async function resolveOpenSourceDrivingDistanceKm(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  timeoutMs = 3500,
): Promise<{ distanceKm: number; engine: "osrm" | "haversine"; durationMinutes: number | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "WaesyPlatform/1.0" },
    });
    if (res.ok) {
      const json = (await res.json()) as any;
      const route = json?.routes?.[0];
      if (route && Number.isFinite(Number(route.distance)) && Number(route.distance) >= 0) {
        return {
          distanceKm: Math.round((Number(route.distance) / 1000) * 100) / 100,
          engine: "osrm",
          durationMinutes: Number.isFinite(Number(route.duration))
            ? Math.max(1, Math.round(Number(route.duration) / 60))
            : null,
        };
      }
    }
  } catch {
    // Fallback determinístico Haversine (sem dependência paga)
  } finally {
    clearTimeout(timer);
  }
  return {
    distanceKm: haversineDistanceKm(from, to),
    engine: "haversine",
    durationMinutes: null,
  };
}
