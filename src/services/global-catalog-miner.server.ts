/**
 * global-catalog-miner.server.ts — Motor idempotente de mineração, diff e persistência
 * URL-only no Catálogo Global de Turismo (`global_hotels`, `hotel_aliases`,
 * `global_travel_services`, `global_catalog_sync_runs`).
 *
 * - Compatível com snapshots da API oficial InfoTravel v1 e do módulo TravelMenu B2C (tRPC JSONL).
 * - Zero download de binários para Storage (`binaryDownloads: 0`).
 * - `dryRun: true` por padrão: simula todo o diff sem gravar no banco.
 * - Nenhuma chamada remota ativa sem autorização explícita (`assertInfoteraLiveSearchReady`).
 */

import {
  buildCatalogSlug,
  deduplicateGlobalHotel,
  deduplicateGlobalService,
  deduplicateImageUrls,
  normalizeCatalogText,
  type ExistingGlobalHotelRecord,
  type ExistingGlobalServiceRecord,
  type GlobalHotelCandidate,
  type GlobalServiceCandidate,
  type GlobalServiceKind,
} from "@/lib/travel/global-catalog-dedup";
import {
  normalizeInfoteraAvailabilityPayloads,
  parseInfoteraTrpcJsonlStream,
  type InfoteraParsedAvailability,
} from "@/services/infotera-b2c-adapter.server";

export interface CatalogMiningSummary {
  provider: string;
  destinationLabel: string | null;
  dryRun: boolean;
  itemsScanned: number;
  itemsCreated: number;
  itemsMerged: number;
  itemsUnchanged: number;
  aliasesCreated: number;
  mediaUrlsIndexed: number;
  binaryDownloads: 0;
  errors: string[];
}

export interface HotelDiffResult {
  hasChanges: boolean;
  changedFields: string[];
  patch: Record<string, any>;
}

/**
 * Calcula diff mínimo entre o estado atual em `global_hotels` e o resultado da deduplicação,
 * evitando writes desnecessários no Postgres.
 */
export function diffGlobalHotelRecord(
  existing: ExistingGlobalHotelRecord,
  candidate: GlobalHotelCandidate,
  merged: {
    mergedExternalRefs: Record<string, string>;
    mergedImageUrls: string[];
    mergedFacilities: string[];
    mergedDescriptions: Array<{ type: string; description: string }>;
  },
): HotelDiffResult {
  const patch: Record<string, any> = {};
  const changedFields: string[] = [];

  if (!existing.giata_code && typeof candidate.giataCode === "number" && candidate.giataCode > 0) {
    patch.giata_code = candidate.giataCode;
    changedFields.push("giata_code");
  }

  const prevRefs = existing.external_refs || {};
  const refsChanged = Object.entries(merged.mergedExternalRefs).some(([k, v]) => prevRefs[k] !== v);
  if (refsChanged) {
    patch.external_refs = merged.mergedExternalRefs;
    changedFields.push("external_refs");
  }

  const prevUrls = existing.image_urls || [];
  if (
    merged.mergedImageUrls.length !== prevUrls.length ||
    merged.mergedImageUrls.some((u, idx) => prevUrls[idx] !== u)
  ) {
    patch.image_urls = merged.mergedImageUrls;
    changedFields.push("image_urls");
  }

  const prevFacs = existing.facilities_raw || [];
  if (merged.mergedFacilities.length > prevFacs.length) {
    patch.facilities_raw = merged.mergedFacilities;
    changedFields.push("facilities_raw");
  }

  const prevDescs = existing.descriptions || [];
  const descChanged =
    merged.mergedDescriptions.length !== prevDescs.length ||
    merged.mergedDescriptions.some(
      (d, idx) =>
        prevDescs[idx]?.type !== d.type || prevDescs[idx]?.description !== d.description,
    );
  if (descChanged) {
    patch.descriptions = merged.mergedDescriptions;
    changedFields.push("descriptions");
  }

  if (!existing.stars && typeof candidate.stars === "number" && candidate.stars >= 1 && candidate.stars <= 5) {
    patch.stars = Math.round(candidate.stars);
    changedFields.push("stars");
  }

  if (existing.latitude == null && typeof candidate.latitude === "number") {
    patch.latitude = candidate.latitude;
    changedFields.push("latitude");
  }
  if (existing.longitude == null && typeof candidate.longitude === "number") {
    patch.longitude = candidate.longitude;
    changedFields.push("longitude");
  }

  return {
    hasChanges: changedFields.length > 0,
    changedFields,
    patch,
  };
}

const STANDALONE_PROCEDURE_KIND_MAP: Record<string, GlobalServiceKind> = {
  getticketsinfinity: "ticket",
  gettourinfinity: "tour",
  gettransfersinfinity: "transfer",
  getinsuranceinfinity: "insurance",
  getexperiencesinfinity: "experience",
  getchipsinfinity: "chip",
  getservicepackagesinfinity: "service_package",
  getserviceothersinfinity: "service_other",
};

/**
 * Faz parse de payloads avulsos retornados pelo batch de serviços do TravelMenu:
 * `getTicketsInfinity`, `getTourInfinity`, `getTransfersInfinity`, `getInsuranceInfinity`,
 * `getChipsInfinity`, `getExperiencesInfinity`, `getServicePackagesInfinity`, `getServiceOthersInfinity`.
 */
export function normalizeInfoteraStandaloneServicesBatch(
  entries: Array<{ procedure: string; payload: unknown }>,
  options?: { providerCode?: string; fallbackCity?: string },
): GlobalServiceCandidate[] {
  const providerCode = options?.providerCode || "infotravel_travelmenu";
  const fallbackCity = options?.fallbackCity || "";
  const out: GlobalServiceCandidate[] = [];

  for (const entry of entries) {
    const cleanProc = String(entry.procedure || "")
      .replace(/^main\./i, "")
      .trim()
      .toLowerCase();
    const serviceKind = STANDALONE_PROCEDURE_KIND_MAP[cleanProc];
    if (!serviceKind) continue;

    const raw = entry.payload as any;
    const rawItems = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw?.results)
          ? raw.results
          : Array.isArray(raw?.data)
            ? raw.data
            : [];

    for (const item of rawItems) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, any>;
      const name = String(obj.name || obj.title || obj.service?.name || "").trim();
      const externalCode = String(obj.externalCode ?? obj.code ?? obj.id ?? "").trim();
      if (!name || !externalCode) continue;

      const imgs: string[] = [];
      if (Array.isArray(obj.images)) {
        for (const im of obj.images) {
          if (typeof im === "string") imgs.push(im);
          else if (im?.large || im?.medium || im?.small) {
            imgs.push(String(im.large || im.medium || im.small));
          }
        }
      } else if (typeof obj.imageUrl === "string") {
        imgs.push(obj.imageUrl);
      }

      out.push({
        provider: providerCode,
        externalCode,
        serviceKind,
        name,
        city: String(obj.city || obj.destination?.name || fallbackCity || "").trim(),
        description: obj.description ? String(obj.description).trim() : null,
        imageUrls: deduplicateImageUrls([], imgs),
        metadata: {
          procedure: entry.procedure,
          rawPriceAmount:
            typeof obj.price?.amount === "number"
              ? obj.price.amount
              : typeof obj.lowestFare?.price?.amount === "number"
                ? obj.lowestFare.price.amount
                : null,
        },
      });
    }
  }

  return out;
}

/**
 * Converte snapshot JSON/JSONL em `InfoteraParsedAvailability`.
 */
export function parseCatalogSnapshotInput(
  rawText: string,
  options?: { providerCode?: string; fallbackCity?: string },
): InfoteraParsedAvailability {
  const payloads = parseInfoteraTrpcJsonlStream(rawText);
  return normalizeInfoteraAvailabilityPayloads(payloads, options);
}

/**
 * Executa mineração idempotente no catálogo global (com `dryRun: true` por padrão).
 * Preserva campos verificados pelo Admin Master e indexa somente URLs HTTPS.
 */
export async function executeGlobalCatalogMiningBatch(
  db: any,
  params: {
    providerCode: string;
    destinationLabel?: string | null;
    availability: InfoteraParsedAvailability;
    standaloneServices?: GlobalServiceCandidate[];
    dryRun?: boolean;
  },
): Promise<CatalogMiningSummary> {
  const dryRun = params.dryRun !== false;
  const errors: string[] = [];
  const allServices = [
    ...params.availability.services,
    ...(params.standaloneServices || []),
  ];

  // Carrega snapshots existentes (sem filtro tenant: catálogo global da plataforma)
  const { data: hotelRows, error: hotelLoadErr } = await db
    .from("global_hotels")
    .select(
      "id, name, normalized_name, city, country, giata_code, external_refs, latitude, longitude, stars, image_urls, facilities_raw, descriptions, verified_by_master",
    )
    .limit(5000);
  if (hotelLoadErr) {
    throw new Error(`Falha ao carregar global_hotels: ${hotelLoadErr.message}`);
  }

  const { data: aliasRows } = await db
    .from("hotel_aliases")
    .select("global_hotel_id, alias")
    .limit(10000);

  const aliasesByHotelId = new Map<string, string[]>();
  for (const row of Array.isArray(aliasRows) ? aliasRows : []) {
    const list = aliasesByHotelId.get(row.global_hotel_id) || [];
    list.push(String(row.alias));
    aliasesByHotelId.set(row.global_hotel_id, list);
  }

  const existingHotels: ExistingGlobalHotelRecord[] = (Array.isArray(hotelRows) ? hotelRows : []).map(
    (r: any) => ({
      ...r,
      aliases: aliasesByHotelId.get(r.id) || [],
    }),
  );

  const { data: serviceRows, error: svcLoadErr } = await db
    .from("global_travel_services")
    .select("id, service_kind, name, normalized_name, city, country, external_refs, image_urls")
    .limit(5000);
  if (svcLoadErr) {
    throw new Error(`Falha ao carregar global_travel_services: ${svcLoadErr.message}`);
  }
  const existingServices: ExistingGlobalServiceRecord[] = Array.isArray(serviceRows) ? serviceRows : [];

  let itemsCreated = 0;
  let itemsMerged = 0;
  let itemsUnchanged = 0;
  let aliasesCreated = 0;
  let mediaUrlsIndexed = 0;
  const nowIso = new Date().toISOString();

  // 1. Hotéis
  for (const offer of params.availability.hotels) {
    const cand = offer.hotel;
    try {
      const decision = deduplicateGlobalHotel(cand, existingHotels);
      mediaUrlsIndexed += decision.mergedImageUrls.length;

      if (decision.action === "create") {
        itemsCreated += 1;
        const uniqueSlug = buildCatalogSlug([cand.name, cand.city, cand.giataCode ? String(cand.giataCode) : cand.externalCode]);
        const newRecord = {
          name: cand.name,
          canonical_slug: uniqueSlug,
          normalized_name: decision.normalizedName,
          city: cand.city || params.destinationLabel || "",
          state: cand.state || null,
          country: cand.country || "Brasil",
          address: cand.address || null,
          stars: cand.stars || null,
          latitude: cand.latitude ?? null,
          longitude: cand.longitude ?? null,
          giata_code: cand.giataCode ?? null,
          external_refs: decision.mergedExternalRefs,
          property_type: cand.propertyType || null,
          descriptions: decision.mergedDescriptions,
          facilities_raw: decision.mergedFacilities,
          image_urls: decision.mergedImageUrls,
          rating_score: cand.ratingScore ?? null,
          rating_count: cand.ratingCount ?? null,
          rating_source: cand.ratingSource || null,
          source_provider: params.providerCode,
          verified_by_master: false,
          last_synced_at: nowIso,
        };

        if (!dryRun) {
          const { data: inserted, error: insErr } = await db
            .from("global_hotels")
            .insert(newRecord)
            .select("id")
            .single();
          if (insErr) {
            errors.push(`hotel:create:${cand.externalCode}:${insErr.message}`);
            continue;
          }
          existingHotels.push({
            id: inserted.id,
            ...newRecord,
            aliases: [],
          });
        } else {
          existingHotels.push({
            id: `dry-${cand.externalCode}`,
            ...newRecord,
            aliases: [],
          });
        }
      } else {
        const current = existingHotels.find((h) => h.id === decision.matchedId);
        if (!current) continue;
        const diff = diffGlobalHotelRecord(current, cand, decision);

        if (!diff.hasChanges && !decision.aliasToRecord) {
          itemsUnchanged += 1;
          continue;
        }
        itemsMerged += 1;

        if (!dryRun && diff.hasChanges) {
          const { error: updErr } = await db
            .from("global_hotels")
            .update({ ...diff.patch, last_synced_at: nowIso, updated_at: nowIso })
            .eq("id", current.id);
          if (updErr) {
            errors.push(`hotel:update:${current.id}:${updErr.message}`);
            continue;
          }
          Object.assign(current, diff.patch);
        }

        if (decision.aliasToRecord) {
          const normAlias = normalizeCatalogText(decision.aliasToRecord);
          const alreadyHas = (current.aliases || []).some((a) => normalizeCatalogText(a) === normAlias);
          if (!alreadyHas) {
            aliasesCreated += 1;
            if (!dryRun) {
              await db.from("hotel_aliases").upsert(
                {
                  global_hotel_id: current.id,
                  alias: decision.aliasToRecord,
                  normalized_alias: normAlias,
                  source: params.providerCode,
                },
                { onConflict: "normalized_alias", ignoreDuplicates: true },
              );
            }
            current.aliases = [...(current.aliases || []), decision.aliasToRecord];
          }
        }
      }
    } catch (err: any) {
      errors.push(`hotel:${cand.externalCode}:${err?.message || "erro"}`);
    }
  }

  // 2. Serviços (ingressos, passeios, transfers, seguros, chips, experiências)
  for (const svc of allServices) {
    try {
      const decision = deduplicateGlobalService(svc, existingServices);
      mediaUrlsIndexed += decision.mergedImageUrls.length;

      if (decision.action === "create") {
        itemsCreated += 1;
        const newSvc = {
          service_kind: svc.serviceKind,
          name: svc.name,
          canonical_slug: buildCatalogSlug([svc.serviceKind, svc.name, svc.city, svc.externalCode]),
          normalized_name: decision.normalizedName,
          city: svc.city || params.destinationLabel || "",
          state: svc.state || null,
          country: svc.country || "Brasil",
          description: svc.description || null,
          external_refs: decision.mergedExternalRefs,
          image_urls: decision.mergedImageUrls,
          metadata: svc.metadata || {},
          source_provider: params.providerCode,
          verified_by_master: false,
          last_synced_at: nowIso,
        };
        if (!dryRun) {
          const { data: inserted, error: insErr } = await db
            .from("global_travel_services")
            .insert(newSvc)
            .select("id")
            .single();
          if (insErr) {
            errors.push(`service:create:${svc.externalCode}:${insErr.message}`);
            continue;
          }
          existingServices.push({ id: inserted.id, ...newSvc });
        } else {
          existingServices.push({ id: `dry-${svc.externalCode}`, ...newSvc });
        }
      } else {
        const current = existingServices.find((s) => s.id === decision.matchedId);
        if (!current) continue;
        const prevRefs = current.external_refs || {};
        const prevUrls = current.image_urls || [];
        const refsChanged = Object.entries(decision.mergedExternalRefs).some(([k, v]) => prevRefs[k] !== v);
        const urlsChanged =
          decision.mergedImageUrls.length !== prevUrls.length ||
          decision.mergedImageUrls.some((u, idx) => prevUrls[idx] !== u);
        if (!refsChanged && !urlsChanged) {
          itemsUnchanged += 1;
          continue;
        }
        itemsMerged += 1;
        if (!dryRun) {
          const { error: updErr } = await db
            .from("global_travel_services")
            .update({
              external_refs: decision.mergedExternalRefs,
              image_urls: decision.mergedImageUrls,
              last_synced_at: nowIso,
              updated_at: nowIso,
            })
            .eq("id", current.id);
          if (updErr) {
            errors.push(`service:update:${current.id}:${updErr.message}`);
            continue;
          }
        }
        current.external_refs = decision.mergedExternalRefs;
        current.image_urls = decision.mergedImageUrls;
      }
    } catch (err: any) {
      errors.push(`service:${svc.externalCode}:${err?.message || "erro"}`);
    }
  }

  const summary: CatalogMiningSummary = {
    provider: params.providerCode,
    destinationLabel: params.destinationLabel || null,
    dryRun,
    itemsScanned: params.availability.hotels.length + allServices.length,
    itemsCreated,
    itemsMerged,
    itemsUnchanged,
    aliasesCreated,
    mediaUrlsIndexed,
    binaryDownloads: 0,
    errors,
  };

  if (!dryRun) {
    await db.from("global_catalog_sync_runs").insert({
      provider: summary.provider,
      destination_label: summary.destinationLabel,
      dry_run: false,
      items_scanned: summary.itemsScanned,
      items_created: summary.itemsCreated,
      items_merged: summary.itemsMerged,
      items_skipped: summary.itemsUnchanged,
      media_urls_indexed: summary.mediaUrlsIndexed,
      errors: summary.errors,
      finished_at: nowIso,
    });
  }

  return summary;
}
