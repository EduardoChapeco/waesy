/**
 * global-catalog-dedup.ts — Motor puro de deduplicação inteligente e sanitização
 * de mídia por URL (zero download de binários) para o catálogo global de turismo.
 *
 * Reutiliza a convenção de `public.global_hotels`, `public.hotel_aliases` e
 * `public.global_travel_services`.
 */

export interface ExternalImageVariant {
  large?: string | null;
  medium?: string | null;
  small?: string | null;
}

export interface NormalizedMediaUrl {
  url: string;
  canonicalKey: string;
  variant: "large" | "medium" | "small";
  host: string;
}

export interface GlobalHotelCandidate {
  provider: string;
  externalCode: string;
  giataCode?: number | null;
  name: string;
  city: string;
  state?: string | null;
  country?: string | null;
  address?: string | null;
  stars?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  propertyType?: string | null;
  imageVariants?: ExternalImageVariant[];
  imageUrls?: string[];
  facilities?: string[];
  descriptions?: Array<{ type: string; description: string }>;
  ratingScore?: number | null;
  ratingCount?: number | null;
  ratingSource?: string | null;
}

export interface ExistingGlobalHotelRecord {
  id: string;
  name: string;
  normalized_name: string;
  city: string;
  country?: string | null;
  giata_code?: number | null;
  external_refs?: Record<string, string> | null;
  aliases?: string[];
  latitude?: number | null;
  longitude?: number | null;
  stars?: number | null;
  image_urls?: string[] | null;
  facilities_raw?: string[] | null;
  descriptions?: Array<{ type: string; description: string }> | null;
  verified_by_master?: boolean;
}

export type HotelMatchReason =
  | "giata_code"
  | "external_ref"
  | "exact_name_city"
  | "alias_city"
  | "geo_and_name_similarity"
  | "new";

export interface HotelDedupResult {
  action: "merge" | "create";
  matchedId: string | null;
  reason: HotelMatchReason;
  confidence: number;
  normalizedName: string;
  canonicalSlug: string;
  mergedExternalRefs: Record<string, string>;
  mergedImageUrls: string[];
  mergedFacilities: string[];
  mergedDescriptions: Array<{ type: string; description: string }>;
  aliasToRecord: string | null;
}

export type GlobalServiceKind =
  | "ticket"
  | "tour"
  | "transfer"
  | "experience"
  | "insurance"
  | "chip"
  | "service_package"
  | "service_other";

export interface GlobalServiceCandidate {
  provider: string;
  externalCode: string;
  serviceKind: GlobalServiceKind;
  name: string;
  city: string;
  state?: string | null;
  country?: string | null;
  description?: string | null;
  imageUrls?: string[];
  metadata?: Record<string, unknown>;
}

export interface ExistingGlobalServiceRecord {
  id: string;
  service_kind: GlobalServiceKind;
  name: string;
  normalized_name: string;
  city: string;
  country?: string | null;
  external_refs?: Record<string, string> | null;
  image_urls?: string[] | null;
}

const VOLATILE_QUERY_PARAMS = new Set([
  "v",
  "ver",
  "version",
  "t",
  "ts",
  "cache",
  "_",
  "utm_source",
  "utm_medium",
  "utm_campaign",
]);

const HOTEL_STOPWORDS = new Set([
  "hotel",
  "resort",
  "pousada",
  "inn",
  "suites",
  "suite",
  "by",
  "the",
  "de",
  "do",
  "da",
  "dos",
  "das",
  "e",
  "sp",
  "praia",
]);

export function normalizeCatalogText(input?: string | null): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildCatalogSlug(parts: Array<string | null | undefined>): string {
  const raw = parts
    .map((p) => normalizeCatalogText(p))
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return raw || "item";
}

function tokenizeSignificantWords(input?: string | null): Set<string> {
  const words = normalizeCatalogText(input)
    .split(" ")
    .filter((w) => w.length >= 2 && !HOTEL_STOPWORDS.has(w));
  return new Set(words);
}

export function jaccardTokenSimilarity(a?: string | null, b?: string | null): number {
  const setA = tokenizeSignificantWords(a);
  const setB = tokenizeSignificantWords(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function haversineDistanceMeters(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null,
): number | null {
  if (
    typeof lat1 !== "number" ||
    typeof lon1 !== "number" ||
    typeof lat2 !== "number" ||
    typeof lon2 !== "number"
  ) {
    return null;
  }
  if (!Number.isFinite(lat1) || !Number.isFinite(lon1) || !Number.isFinite(lat2) || !Number.isFinite(lon2)) {
    return null;
  }
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Sanitiza e gera chave canônica para URLs externas de imagem.
 * Bloqueia HTTP inseguro, data:, javascript:, blob: e hosts com credenciais.
 */
export function canonicalizeExternalImageUrl(
  rawUrl?: string | null,
): { url: string; canonicalKey: string; host: string } | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;

  const normalizedUrl = new URL(parsed.toString());
  const canonicalUrl = new URL(parsed.toString());
  canonicalUrl.hash = "";
  for (const key of Array.from(canonicalUrl.searchParams.keys())) {
    if (VOLATILE_QUERY_PARAMS.has(key.toLowerCase())) {
      canonicalUrl.searchParams.delete(key);
    }
  }
  canonicalUrl.searchParams.sort();

  return {
    url: normalizedUrl.toString(),
    canonicalKey: `${canonicalUrl.host.toLowerCase()}${canonicalUrl.pathname}${canonicalUrl.search}`,
    host: parsed.host.toLowerCase(),
  };
}

/**
 * Extrai e deduplica apenas URLs HTTPS (preferindo variante `large` > `medium` > `small`).
 * Não baixa nem persiste binários.
 */
export function deduplicateImageUrls(
  variants: ExternalImageVariant[] = [],
  plainUrls: string[] = [],
  existingUrls: string[] = [],
  maxUrls = 24,
): string[] {
  const seenKeys = new Set<string>();
  const result: string[] = [];

  const pushUrl = (raw?: string | null) => {
    if (result.length >= maxUrls) return;
    const clean = canonicalizeExternalImageUrl(raw);
    if (!clean || seenKeys.has(clean.canonicalKey)) return;
    seenKeys.add(clean.canonicalKey);
    result.push(clean.url);
  };

  for (const url of existingUrls) pushUrl(url);
  for (const v of variants) {
    // Escolhe a maior resolução disponível por foto para evitar duplicar 3 tamanhos da mesma imagem
    pushUrl(v?.large || v?.medium || v?.small);
  }
  for (const url of plainUrls) pushUrl(url);

  return result;
}

function mergeUniqueStrings(existing: string[] = [], incoming: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...existing, ...incoming]) {
    const clean = String(item || "").trim();
    const key = normalizeCatalogText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function mergeDescriptions(
  existing: Array<{ type: string; description: string }> = [],
  incoming: Array<{ type: string; description: string }> = [],
): Array<{ type: string; description: string }> {
  const byType = new Map<string, { type: string; description: string }>();
  for (const entry of existing) {
    if (!entry?.description?.trim()) continue;
    byType.set(normalizeCatalogText(entry.type || "general"), {
      type: String(entry.type || "general").trim(),
      description: entry.description.trim(),
    });
  }
  for (const entry of incoming) {
    if (!entry?.description?.trim()) continue;
    const key = normalizeCatalogText(entry.type || "general");
    const prev = byType.get(key);
    if (!prev || entry.description.trim().length > prev.description.length) {
      byType.set(key, {
        type: String(entry.type || "general").trim(),
        description: entry.description.trim(),
      });
    }
  }
  return Array.from(byType.values());
}

/**
 * Deduplica um candidato de hotel contra o catálogo global existente.
 * Ordem de confiança: giataCode > externalRef > nome+cidade > alias+cidade > geo(<=150m)+similaridade(>=0.65).
 */
export function deduplicateGlobalHotel(
  candidate: GlobalHotelCandidate,
  existing: ExistingGlobalHotelRecord[],
): HotelDedupResult {
  const normalizedName = normalizeCatalogText(candidate.name);
  const normalizedCity = normalizeCatalogText(candidate.city);
  const refKey = `${normalizeCatalogText(candidate.provider).replace(/\s+/g, "_")}:${String(candidate.externalCode).trim()}`;
  const providerKey = normalizeCatalogText(candidate.provider).replace(/\s+/g, "_");
  const candidateUrls = deduplicateImageUrls(candidate.imageVariants, candidate.imageUrls);
  const candidateFacilities = mergeUniqueStrings([], candidate.facilities || []);
  const candidateDescriptions = mergeDescriptions([], candidate.descriptions || []);
  const canonicalSlug = buildCatalogSlug([candidate.name, candidate.city, candidate.state || candidate.country || "br"]);

  const buildMerge = (
    match: ExistingGlobalHotelRecord,
    reason: HotelMatchReason,
    confidence: number,
  ): HotelDedupResult => {
    const mergedExternalRefs: Record<string, string> = {
      ...(match.external_refs || {}),
      [providerKey]: String(candidate.externalCode).trim(),
      [refKey]: String(candidate.externalCode).trim(),
    };
    const isDifferentName =
      normalizeCatalogText(match.name) !== normalizedName && Boolean(candidate.name.trim());
    return {
      action: "merge",
      matchedId: match.id,
      reason,
      confidence,
      normalizedName: match.normalized_name || normalizedName,
      canonicalSlug,
      mergedExternalRefs,
      mergedImageUrls: deduplicateImageUrls(
        candidate.imageVariants,
        candidate.imageUrls,
        match.image_urls || [],
      ),
      mergedFacilities: mergeUniqueStrings(match.facilities_raw || [], candidateFacilities),
      mergedDescriptions: mergeDescriptions(match.descriptions || [], candidateDescriptions),
      aliasToRecord: isDifferentName ? candidate.name.trim() : null,
    };
  };

  // 1. Match por GIATA (identificador global padrão da hotelaria)
  if (typeof candidate.giataCode === "number" && candidate.giataCode > 0) {
    const giataMatch = existing.find((h) => h.giata_code === candidate.giataCode);
    if (giataMatch) return buildMerge(giataMatch, "giata_code", 1.0);
  }

  // 2. Match por external_ref do mesmo provedor
  if (candidate.externalCode) {
    const extMatch = existing.find(
      (h) =>
        h.external_refs?.[refKey] === String(candidate.externalCode).trim() ||
        h.external_refs?.[providerKey] === String(candidate.externalCode).trim(),
    );
    if (extMatch) return buildMerge(extMatch, "external_ref", 0.99);
  }

  // 3. Match exato por nome normalizado + cidade
  const exactMatch = existing.find(
    (h) =>
      normalizeCatalogText(h.normalized_name || h.name) === normalizedName &&
      (!normalizedCity || normalizeCatalogText(h.city) === normalizedCity),
  );
  if (exactMatch) return buildMerge(exactMatch, "exact_name_city", 0.96);

  // 4. Match por alias + cidade
  const aliasMatch = existing.find((h) => {
    if (normalizedCity && normalizeCatalogText(h.city) !== normalizedCity) return false;
    return (h.aliases || []).some((a) => normalizeCatalogText(a) === normalizedName);
  });
  if (aliasMatch) return buildMerge(aliasMatch, "alias_city", 0.94);

  // 5. Match por proximidade geográfica (<= 150m) + similaridade lexical (>= 0.65)
  for (const h of existing) {
    const dist = haversineDistanceMeters(
      candidate.latitude,
      candidate.longitude,
      h.latitude,
      h.longitude,
    );
    if (dist !== null && dist <= 150) {
      const sim = jaccardTokenSimilarity(candidate.name, h.name);
      if (sim >= 0.65) {
        return buildMerge(h, "geo_and_name_similarity", Number(Math.min(0.92, 0.7 + sim * 0.2).toFixed(2)));
      }
    }
  }

  return {
    action: "create",
    matchedId: null,
    reason: "new",
    confidence: 1.0,
    normalizedName,
    canonicalSlug,
    mergedExternalRefs: {
      [providerKey]: String(candidate.externalCode).trim(),
      [refKey]: String(candidate.externalCode).trim(),
    },
    mergedImageUrls: candidateUrls,
    mergedFacilities: candidateFacilities,
    mergedDescriptions: candidateDescriptions,
    aliasToRecord: null,
  };
}

/**
 * Deduplica serviços (ingressos, passeios, transfers, seguros, experiências).
 */
export function deduplicateGlobalService(
  candidate: GlobalServiceCandidate,
  existing: ExistingGlobalServiceRecord[],
): {
  action: "merge" | "create";
  matchedId: string | null;
  normalizedName: string;
  canonicalSlug: string;
  mergedExternalRefs: Record<string, string>;
  mergedImageUrls: string[];
} {
  const normalizedName = normalizeCatalogText(candidate.name);
  const normalizedCity = normalizeCatalogText(candidate.city);
  const providerKey = normalizeCatalogText(candidate.provider).replace(/\s+/g, "_");
  const refKey = `${providerKey}:${String(candidate.externalCode).trim()}`;
  const canonicalSlug = buildCatalogSlug([candidate.serviceKind, candidate.name, candidate.city]);

  const byRef = existing.find(
    (s) =>
      s.service_kind === candidate.serviceKind &&
      (s.external_refs?.[refKey] === String(candidate.externalCode).trim() ||
        s.external_refs?.[providerKey] === String(candidate.externalCode).trim()),
  );
  if (byRef) {
    return {
      action: "merge",
      matchedId: byRef.id,
      normalizedName: byRef.normalized_name || normalizedName,
      canonicalSlug,
      mergedExternalRefs: {
        ...(byRef.external_refs || {}),
        [providerKey]: String(candidate.externalCode).trim(),
        [refKey]: String(candidate.externalCode).trim(),
      },
      mergedImageUrls: deduplicateImageUrls([], candidate.imageUrls || [], byRef.image_urls || []),
    };
  }

  const byNameCity = existing.find(
    (s) =>
      s.service_kind === candidate.serviceKind &&
      normalizeCatalogText(s.normalized_name || s.name) === normalizedName &&
      (!normalizedCity || normalizeCatalogText(s.city) === normalizedCity),
  );
  if (byNameCity) {
    return {
      action: "merge",
      matchedId: byNameCity.id,
      normalizedName: byNameCity.normalized_name || normalizedName,
      canonicalSlug,
      mergedExternalRefs: {
        ...(byNameCity.external_refs || {}),
        [providerKey]: String(candidate.externalCode).trim(),
        [refKey]: String(candidate.externalCode).trim(),
      },
      mergedImageUrls: deduplicateImageUrls([], candidate.imageUrls || [], byNameCity.image_urls || []),
    };
  }

  return {
    action: "create",
    matchedId: null,
    normalizedName,
    canonicalSlug,
    mergedExternalRefs: {
      [providerKey]: String(candidate.externalCode).trim(),
      [refKey]: String(candidate.externalCode).trim(),
    },
    mergedImageUrls: deduplicateImageUrls([], candidate.imageUrls || []),
  };
}
