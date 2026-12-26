/**
 * flight-scorer.ts — Pure Deterministic Flight Option Scoring Engine (Zero-Token).
 *
 * Nativizes the Chrome Extension `flight-scorer.js` and OMEGA v4.1 Flight Specialist
 * rubric as a zero-cost, transparent TypeScript engine shared across proposals,
 * corporate TMC concierge, GDS aggregator, and the Copilot Sidepanel API.
 */

import { normalizeIataCode } from "@/lib/tourism/flight-route-geometry";

export type TravelerProfilePreset =
  | "balanced"
  | "budget"
  | "executive"
  | "family"
  | "senior";

export interface FlightScorePreferences {
  profile?: TravelerProfilePreset;
  maxPriceCents?: number | null;
  requireCheckedBag?: boolean;
  avoidRedEye?: boolean;
  avoidHubs?: string[];
  preferDirect?: boolean;
}

export interface FlightScoreInput {
  id: string;
  priceCents: number;
  totalDurationMinutes: number;
  stopsCount: number;
  connectionAirports?: string[];
  /** Minimum layover duration across all connections, in minutes. */
  minLayoverMinutes?: number | null;
  /** Departure hour in local origin time (0..23). */
  departureHour?: number | null;
  /** Arrival hour in local destination time (0..23). */
  arrivalHour?: number | null;
  checkedBagIncluded?: boolean;
  carryOnIncluded?: boolean;
  refundable?: boolean;
  policyCompliant?: boolean;
  airlineCode?: string;
}

export interface FlightScoreBreakdown {
  baseScore: number;
  connectionRiskPenalty: number;
  durationPenalty: number;
  pricePenalty: number;
  baggageBonus: number;
  flexibilityBonus: number;
  schedulePenalty: number;
  policyAdjustment: number;
}

export interface RankedFlightOption<T extends FlightScoreInput = FlightScoreInput> {
  option: T;
  score: number;
  tier: "excellent" | "good" | "caution" | "risk";
  rank: number;
  recommended: boolean;
  warnings: string[];
  highlights: string[];
  breakdown: FlightScoreBreakdown;
}

/** Major hubs with higher minimum safe connection times (minutes). */
const CRITICAL_CONNECTION_HUBS: Record<string, { minSafeMinutes: number; reason: string }> = {
  MIA: { minSafeMinutes: 150, reason: "Imigração e reembarque congestionado em Miami (MIA)" },
  JFK: { minSafeMinutes: 150, reason: "Troca de terminal e imigração em Nova York (JFK)" },
  PTY: { minSafeMinutes: 75, reason: "Conexão operacional ajustada no Panamá (PTY)" },
  GRU: { minSafeMinutes: 120, reason: "Troca de terminal (T2/T3) em Guarulhos (GRU)" },
  CDG: { minSafeMinutes: 120, reason: "Terminais distantes em Paris (CDG)" },
  MAD: { minSafeMinutes: 110, reason: "Deslocamento interno longo em Madri (MAD)" },
  LIS: { minSafeMinutes: 105, reason: "Controle de passaporte Schengen em Lisboa (LIS)" },
  EZE: { minSafeMinutes: 120, reason: "Imigração e retirada de bagagem em Ezeiza (EZE)" },
  LHR: { minSafeMinutes: 120, reason: "Troca de terminal em Londres Heathrow (LHR)" },
};

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function resolveTier(score: number): RankedFlightOption["tier"] {
  if (score >= 82) return "excellent";
  if (score >= 65) return "good";
  if (score >= 45) return "caution";
  return "risk";
}

function isRedEyeHour(hour?: number | null): boolean {
  if (hour === null || hour === undefined || !Number.isFinite(hour)) return false;
  return hour >= 0 && hour <= 5;
}

function getProfileWeights(profile: TravelerProfilePreset) {
  switch (profile) {
    case "budget":
      return { priceWeight: 1.45, durationWeight: 0.7, comfortWeight: 0.75 };
    case "executive":
      return { priceWeight: 0.65, durationWeight: 1.35, comfortWeight: 1.25 };
    case "family":
    case "senior":
      return { priceWeight: 0.85, durationWeight: 1.15, comfortWeight: 1.45 };
    default:
      return { priceWeight: 1.0, durationWeight: 1.0, comfortWeight: 1.0 };
  }
}

export function scoreFlightOption(
  option: FlightScoreInput,
  context: {
    minPriceCents: number;
    maxPriceCents: number;
    minDurationMinutes: number;
    preferences?: FlightScorePreferences;
  },
): Omit<RankedFlightOption, "rank" | "recommended"> {
  const prefs = context.preferences ?? {};
  const profile: TravelerProfilePreset = prefs.profile ?? "balanced";
  const weights = getProfileWeights(profile);

  const warnings: string[] = [];
  const highlights: string[] = [];

  const baseScore = 80;
  let connectionRiskPenalty = 0;
  let durationPenalty = 0;
  let pricePenalty = 0;
  let baggageBonus = 0;
  let flexibilityBonus = 0;
  let schedulePenalty = 0;
  let policyAdjustment = 0;

  // 1. Stops & Connection Hub Risk
  const stops = Math.max(0, Math.floor(option.stopsCount || 0));
  if (stops === 0) {
    highlights.push("Voo direto sem risco de conexão");
  } else {
    connectionRiskPenalty += Math.min(28, stops * 8 * weights.comfortWeight);
    if (prefs.preferDirect) {
      connectionRiskPenalty += 8;
      warnings.push(`Possui ${stops} conexão(ões) (preferência por voo direto)`);
    }
    if (stops >= 2) {
      warnings.push(`${stops} conexões elevam risco de atraso e extravio`);
    }
  }

  const normalizedHubs = (option.connectionAirports ?? []).map(normalizeIataCode).filter(Boolean);
  const avoidedSet = new Set((prefs.avoidHubs ?? []).map(normalizeIataCode).filter(Boolean));
  const minLayover =
    typeof option.minLayoverMinutes === "number" && Number.isFinite(option.minLayoverMinutes)
      ? option.minLayoverMinutes
      : null;

  for (const hub of normalizedHubs) {
    if (avoidedSet.has(hub)) {
      connectionRiskPenalty += 18;
      warnings.push(`Passa pelo aeroporto evitado ${hub}`);
    }
    const critical = CRITICAL_CONNECTION_HUBS[hub];
    if (critical && minLayover !== null && minLayover < critical.minSafeMinutes) {
      connectionRiskPenalty += 16;
      warnings.push(
        `Conexão curta (${minLayover} min) em ${hub}: ${critical.reason} (mínimo recomendado ${critical.minSafeMinutes} min)`,
      );
    }
  }

  if (stops > 0 && minLayover !== null) {
    if (minLayover < 55) {
      connectionRiskPenalty += 22;
      warnings.push(`Tempo de conexão crítico (${minLayover} min)`);
    } else if (minLayover >= 90 && minLayover <= 210) {
      highlights.push(`Janela de conexão confortável (${minLayover} min)`);
    } else if (minLayover > 480) {
      connectionRiskPenalty += 10;
      warnings.push(`Espera longa em conexão (${Math.round(minLayover / 60)}h)`);
    }
  }

  // 2. Duration efficiency vs shortest option in search
  const minDur = Math.max(30, context.minDurationMinutes || option.totalDurationMinutes || 60);
  const durDeltaRatio = Math.max(0, (option.totalDurationMinutes - minDur) / minDur);
  durationPenalty = Math.min(26, durDeltaRatio * 20 * weights.durationWeight);
  if (option.totalDurationMinutes <= minDur * 1.05) {
    highlights.push("Entre as opções mais rápidas da pesquisa");
  }

  // 3. Price efficiency vs lowest option in search
  const minPrice = Math.max(1, context.minPriceCents || option.priceCents || 1);
  const priceDeltaRatio = Math.max(0, (option.priceCents - minPrice) / minPrice);
  pricePenalty = Math.min(30, priceDeltaRatio * 25 * weights.priceWeight);
  if (option.priceCents <= minPrice * 1.02) {
    highlights.push("Menor tarifa encontrada");
  }

  if (prefs.maxPriceCents && option.priceCents > prefs.maxPriceCents) {
    pricePenalty += 14;
    warnings.push("Acima do teto de tarifa informado");
  }

  // 4. Baggage & Flexibility
  if (option.checkedBagIncluded) {
    baggageBonus += 8 * weights.comfortWeight;
    highlights.push("Bagagem despachada inclusa");
  } else if (prefs.requireCheckedBag) {
    baggageBonus -= 10;
    warnings.push("Sem bagagem despachada inclusa");
  }

  if (option.carryOnIncluded === false) {
    baggageBonus -= 6;
    warnings.push("Apenas item pessoal (sem mala de mão)");
  }

  if (option.refundable) {
    flexibilityBonus += profile === "executive" ? 10 : 6;
    highlights.push("Tarifa reembolsável / flexível");
  }

  // 5. Biological clock (red-eye penalty)
  const shouldAvoidRedEye =
    prefs.avoidRedEye ?? (profile === "family" || profile === "senior");
  if (isRedEyeHour(option.departureHour) || isRedEyeHour(option.arrivalHour)) {
    const penalty = shouldAvoidRedEye ? 11 : 4;
    schedulePenalty += penalty;
    if (shouldAvoidRedEye) {
      warnings.push("Horário de madrugada pouco indicado para o perfil");
    }
  }

  // 6. Corporate policy compliance
  if (option.policyCompliant === true) {
    policyAdjustment += 5;
    highlights.push("Dentro da política corporativa");
  } else if (option.policyCompliant === false) {
    policyAdjustment -= 16;
    warnings.push("Fora da política corporativa (exige aprovação)");
  }

  const rawScore =
    baseScore -
    connectionRiskPenalty -
    durationPenalty -
    pricePenalty +
    baggageBonus +
    flexibilityBonus -
    schedulePenalty +
    policyAdjustment;

  const score = clampScore(rawScore);

  return {
    option,
    score,
    tier: resolveTier(score),
    warnings,
    highlights,
    breakdown: {
      baseScore,
      connectionRiskPenalty: Number(connectionRiskPenalty.toFixed(1)),
      durationPenalty: Number(durationPenalty.toFixed(1)),
      pricePenalty: Number(pricePenalty.toFixed(1)),
      baggageBonus: Number(baggageBonus.toFixed(1)),
      flexibilityBonus: Number(flexibilityBonus.toFixed(1)),
      schedulePenalty: Number(schedulePenalty.toFixed(1)),
      policyAdjustment: Number(policyAdjustment.toFixed(1)),
    },
  };
}

/**
 * Ranks all flight options by deterministic score (descending), breaking ties by lower price.
 */
export function rankFlights<T extends FlightScoreInput>(
  options: T[],
  preferences?: FlightScorePreferences,
): Array<RankedFlightOption<T>> {
  if (!Array.isArray(options) || options.length === 0) return [];

  const validPrices = options.map((o) => o.priceCents).filter((p) => Number.isFinite(p) && p > 0);
  const validDurations = options
    .map((o) => o.totalDurationMinutes)
    .filter((d) => Number.isFinite(d) && d > 0);

  const minPriceCents = validPrices.length > 0 ? Math.min(...validPrices) : 0;
  const maxPriceCents = validPrices.length > 0 ? Math.max(...validPrices) : 0;
  const minDurationMinutes = validDurations.length > 0 ? Math.min(...validDurations) : 60;

  const scored = options.map((opt) => ({
    ...scoreFlightOption(opt, {
      minPriceCents,
      maxPriceCents,
      minDurationMinutes,
      preferences,
    }),
    option: opt,
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.option.priceCents - b.option.priceCents;
  });

  return scored.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
    recommended: idx === 0 && entry.tier !== "risk",
  }));
}
