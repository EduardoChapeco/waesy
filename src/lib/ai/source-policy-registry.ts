/**
 * source-policy-registry.ts
 * Registro declarativo de direitos, TTL e atribuição obrigatória por provedor/fonte.
 * Padrão Zero-Trust: operação/campo não declarado => "deny".
 */

export type SourceType =
  | "google_places"
  | "tripadvisor"
  | "booking"
  | "official_site"
  | "reddit"
  | "blog_editorial"
  | "community"
  | "osm"
  | "internal_catalog";

export type FieldPermissionOutcome =
  | "allow"
  | "reference_only"
  | "transient_only"
  | "deny";

export interface SourcePolicy {
  policyRef: string;
  sourceType: SourceType;
  label: string;
  attributionRequired: boolean;
  attributionLabel: string;
  canGenerateEmbeddings: boolean;
  canMirrorMedia: boolean;
  canExportPdf: boolean;
  /** TTL em dias por camada de dado */
  ttlDays: {
    editorial: number;
    factual: number;
    volatile: number;
  };
  fieldPermissions: Record<string, FieldPermissionOutcome>;
  defaultPermission: FieldPermissionOutcome;
}

export const SOURCE_POLICY_REGISTRY: Record<SourceType, SourcePolicy> = {
  internal_catalog: {
    policyRef: "waesy-internal-v1",
    sourceType: "internal_catalog",
    label: "Base Waesy",
    attributionRequired: false,
    attributionLabel: "Curadoria Waesy",
    canGenerateEmbeddings: true,
    canMirrorMedia: true,
    canExportPdf: true,
    ttlDays: { editorial: 365, factual: 90, volatile: 14 },
    fieldPermissions: {
      name: "allow",
      coordinates: "allow",
      description: "allow",
      media: "allow",
      pricing: "allow",
      hours: "allow",
      reviews: "allow",
    },
    defaultPermission: "allow",
  },
  official_site: {
    policyRef: "official-public-facts-v1",
    sourceType: "official_site",
    label: "Portal Oficial",
    attributionRequired: true,
    attributionLabel: "Fonte Oficial",
    canGenerateEmbeddings: true,
    canMirrorMedia: false,
    canExportPdf: true,
    ttlDays: { editorial: 180, factual: 45, volatile: 7 },
    fieldPermissions: {
      name: "allow",
      coordinates: "allow",
      description: "allow",
      hours: "allow",
      pricing: "allow",
      media: "reference_only",
      reviews: "deny",
    },
    defaultPermission: "reference_only",
  },
  osm: {
    policyRef: "osm-odbl-v1",
    sourceType: "osm",
    label: "OpenStreetMap",
    attributionRequired: true,
    attributionLabel: "© OpenStreetMap contributors",
    canGenerateEmbeddings: true,
    canMirrorMedia: false,
    canExportPdf: true,
    ttlDays: { editorial: 180, factual: 60, volatile: 14 },
    fieldPermissions: {
      name: "allow",
      coordinates: "allow",
      address: "allow",
      hours: "allow",
      media: "deny",
      pricing: "deny",
    },
    defaultPermission: "reference_only",
  },
  google_places: {
    policyRef: "google-places-restricted-v1",
    sourceType: "google_places",
    label: "Google Maps",
    attributionRequired: true,
    attributionLabel: "Google Maps",
    canGenerateEmbeddings: false,
    canMirrorMedia: false,
    canExportPdf: false,
    ttlDays: { editorial: 0, factual: 30, volatile: 1 },
    fieldPermissions: {
      google_place_id: "allow",
      name: "transient_only",
      coordinates: "transient_only",
      address: "transient_only",
      hours: "transient_only",
      rating: "transient_only",
      media: "reference_only",
      reviews: "deny",
    },
    defaultPermission: "deny",
  },
  booking: {
    policyRef: "booking-partner-restricted-v1",
    sourceType: "booking",
    label: "Booking.com",
    attributionRequired: true,
    attributionLabel: "Booking.com",
    canGenerateEmbeddings: false,
    canMirrorMedia: false,
    canExportPdf: false,
    ttlDays: { editorial: 0, factual: 7, volatile: 1 },
    fieldPermissions: {
      external_id: "allow",
      star_rating: "transient_only",
      amenities: "transient_only",
      pricing: "transient_only",
      media: "reference_only",
      reviews: "deny",
    },
    defaultPermission: "deny",
  },
  tripadvisor: {
    policyRef: "tripadvisor-partner-restricted-v1",
    sourceType: "tripadvisor",
    label: "TripAdvisor",
    attributionRequired: true,
    attributionLabel: "TripAdvisor",
    canGenerateEmbeddings: false,
    canMirrorMedia: false,
    canExportPdf: false,
    ttlDays: { editorial: 0, factual: 7, volatile: 1 },
    fieldPermissions: {
      external_id: "allow",
      rating: "transient_only",
      tags: "transient_only",
      media: "reference_only",
      reviews: "deny",
    },
    defaultPermission: "deny",
  },
  blog_editorial: {
    policyRef: "editorial-citation-v1",
    sourceType: "blog_editorial",
    label: "Guia Editorial",
    attributionRequired: true,
    attributionLabel: "Fonte Editorial",
    canGenerateEmbeddings: false,
    canMirrorMedia: false,
    canExportPdf: true,
    ttlDays: { editorial: 90, factual: 30, volatile: 7 },
    fieldPermissions: {
      name: "allow",
      tips: "reference_only",
      description: "reference_only",
      media: "deny",
      pricing: "transient_only",
    },
    defaultPermission: "reference_only",
  },
  reddit: {
    policyRef: "reddit-discovery-themes-v1",
    sourceType: "reddit",
    label: "Comunidade Local",
    attributionRequired: true,
    attributionLabel: "Relato de comunidade (verificar)",
    canGenerateEmbeddings: false,
    canMirrorMedia: false,
    canExportPdf: false,
    ttlDays: { editorial: 30, factual: 7, volatile: 3 },
    fieldPermissions: {
      candidate_name: "allow",
      themes: "transient_only",
      tips: "transient_only",
      media: "deny",
      reviews: "deny",
      author_pii: "deny",
    },
    defaultPermission: "deny",
  },
  community: {
    policyRef: "waesy-community-v1",
    sourceType: "community",
    label: "Comunidade Waesy",
    attributionRequired: true,
    attributionLabel: "Viajantes Waesy",
    canGenerateEmbeddings: true,
    canMirrorMedia: true,
    canExportPdf: true,
    ttlDays: { editorial: 180, factual: 60, volatile: 14 },
    fieldPermissions: {
      reviews: "allow",
      tips: "allow",
      media: "allow",
      tags: "allow",
    },
    defaultPermission: "allow",
  },
};

export function getSourcePolicy(sourceType: SourceType): SourcePolicy {
  return SOURCE_POLICY_REGISTRY[sourceType];
}

export function getFieldPermission(
  sourceType: SourceType,
  field: string,
): FieldPermissionOutcome {
  const policy = SOURCE_POLICY_REGISTRY[sourceType];
  if (!policy) return "deny";
  return policy.fieldPermissions[field] ?? policy.defaultPermission;
}

export function canPersistField(sourceType: SourceType, field: string): boolean {
  return getFieldPermission(sourceType, field) === "allow";
}

export function isFreshByTtl(
  updatedAtIso: string | null | undefined,
  layer: "editorial" | "factual" | "volatile",
  sourceType: SourceType = "internal_catalog",
  nowMs: number = Date.now(),
): boolean {
  if (!updatedAtIso) return false;
  const parsed = Date.parse(updatedAtIso);
  if (!Number.isFinite(parsed)) return false;
  const ttlDays = SOURCE_POLICY_REGISTRY[sourceType]?.ttlDays[layer] ?? 7;
  if (ttlDays <= 0) return false;
  return nowMs - parsed <= ttlDays * 24 * 60 * 60 * 1000;
}

export function isPlaceFreshnessValid(place: {
  editorial_updated_at?: string | null;
  factual_updated_at?: string | null;
  volatile_updated_at?: string | null;
}, nowMs: number = Date.now()): {
  editorial: boolean;
  factual: boolean;
  volatile: boolean;
  needsRefresh: boolean;
} {
  const editorial = isFreshByTtl(place.editorial_updated_at, "editorial", "official_site", nowMs);
  const factual = isFreshByTtl(place.factual_updated_at, "factual", "official_site", nowMs);
  const volatile = isFreshByTtl(place.volatile_updated_at, "volatile", "official_site", nowMs);
  return { editorial, factual, volatile, needsRefresh: !editorial || !factual || !volatile };
}
