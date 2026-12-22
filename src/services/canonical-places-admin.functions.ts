/**
 * canonical-places-admin.functions.ts
 * BFF exclusivo de Admin Master / Platform Admin para curadoria do grafo global:
 *  - CRUD de canonical_places (fila de candidate / needs_review / active)
 *  - Merge auditável com redirect_to_place_id (preserva roteiros, reviews e fontes)
 *  - Gestão e invalidação de canonical_itinerary_templates e ui_artifacts_cache
 *  - Moderação de canonical_place_reviews
 *  - Consulta read-only ao SOURCE_POLICY_REGISTRY (default deny)
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { SOURCE_POLICY_REGISTRY } from "@/lib/ai/source-policy-registry";
import {
  CanonicalEntityTypeSchema,
  hydrateVisualPlaceDto,
  normalizePlaceKey,
  slugifyCanonicalPlace,
  type HydratedCanonicalPlaceDTO,
} from "@/lib/ai/genui-travel-schema";

const MASTER_ROLES = new Set(["master", "admin", "platform_admin", "superadmin"]);

async function requireGlobalMasterAdmin() {
  const identity = await getServerIdentity().catch(() => null);
  if (!identity?.id) {
    throw new Error("AUTH_REQUIRED: Autenticação necessária.");
  }
  const db = getServerClient();
  const { data: profile } = await db
    .from("profiles")
    .select("role")
    .eq("id", identity.id)
    .maybeSingle();
  const role = profile?.role || identity.role || "";
  if (!MASTER_ROLES.has(role)) {
    throw new Error("FORBIDDEN: Recurso restrito ao Admin Master.");
  }
  return { identity, db };
}

function sanitizeSafeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/[^\s<>"'`\\]+$/i.test(trimmed)) return trimmed;
  return null;
}

export const listCanonicalPlacesAdminFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      status: z
        .enum(["all", "candidate", "active", "needs_review", "temporarily_closed", "merged", "retired"])
        .default("all"),
      city: z.string().max(120).optional(),
      query: z.string().max(120).optional(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
  )
  .handler(async ({ data }): Promise<HydratedCanonicalPlaceDTO[]> => {
    const { db } = await requireGlobalMasterAdmin();
    let q = db
      .from("canonical_places")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(data.limit);

    if (data.status !== "all") q = q.eq("status", data.status);
    if (data.city && data.city.trim()) {
      q = q.ilike("city_name", `%${data.city.trim().replace(/[%_\\]/g, "\\$&")}%`);
    }
    if (data.query && data.query.trim()) {
      const esc = data.query.trim().replace(/[%_\\]/g, "\\$&");
      q = q.or(`name.ilike.%${esc}%,neighborhood.ilike.%${esc}%,canonical_slug.ilike.%${esc}%`);
    }
    const { data: rows, error } = await q;
    if (error || !rows) return [];
    return rows.map(hydrateVisualPlaceDto);
  });

export const upsertCanonicalPlaceAdminFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(2).max(160),
      entityType: CanonicalEntityTypeSchema,
      cityName: z.string().min(2).max(120),
      stateCode: z.string().max(10).optional().nullable(),
      neighborhood: z.string().max(120).optional().nullable(),
      addressFormatted: z.string().max(300).optional().nullable(),
      latitude: z.number().min(-90).max(90).optional().nullable(),
      longitude: z.number().min(-180).max(180).optional().nullable(),
      coverImageUrl: z.string().max(2048).optional().nullable(),
      logoUrl: z.string().max(2048).optional().nullable(),
      shortSummary: z.string().max(320).optional().nullable(),
      insiderSecretTip: z.string().max(400).optional().nullable(),
      avgDurationMinutes: z.number().int().min(5).max(1440).optional().nullable(),
      freeEntry: z.boolean().optional().nullable(),
      isHiddenGem: z.boolean().optional(),
      isTraditional: z.boolean().optional(),
      isVerified: z.boolean().default(true),
      status: z
        .enum(["candidate", "active", "needs_review", "temporarily_closed", "retired"])
        .default("active"),
    }),
  )
  .handler(async ({ data }): Promise<HydratedCanonicalPlaceDTO> => {
    const { db } = await requireGlobalMasterAdmin();
    const nowIso = new Date().toISOString();
    const payload = {
      name: data.name.trim(),
      normalized_name: normalizePlaceKey(data.name),
      canonical_slug: slugifyCanonicalPlace(data.name),
      entity_type: data.entityType,
      city_name: data.cityName.trim(),
      state_code: data.stateCode?.trim() || null,
      neighborhood: data.neighborhood?.trim() || null,
      address_formatted: data.addressFormatted?.trim() || null,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      visual_assets: {
        cover_image_url: sanitizeSafeHttpUrl(data.coverImageUrl),
        logo_url: sanitizeSafeHttpUrl(data.logoUrl),
      },
      factual_data: {
        avg_duration_minutes: data.avgDurationMinutes ?? null,
        free_entry: data.freeEntry ?? null,
      },
      editorial_data: {
        short_summary: data.shortSummary?.trim() || null,
        insider_secret_tip: data.insiderSecretTip?.trim() || null,
        is_hidden_gem: Boolean(data.isHiddenGem),
        is_traditional: Boolean(data.isTraditional),
      },
      is_verified: data.isVerified,
      status: data.status,
      editorial_updated_at: nowIso,
      factual_updated_at: nowIso,
      volatile_updated_at: nowIso,
      updated_at: nowIso,
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("canonical_places")
        .update(payload)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error || !updated) throw new Error(`Falha ao atualizar local: ${error?.message || "erro"}`);
      return hydrateVisualPlaceDto(updated);
    }

    const { data: inserted, error } = await db
      .from("canonical_places")
      .insert(payload)
      .select("*")
      .single();
    if (error || !inserted) throw new Error(`Falha ao criar local: ${error?.message || "erro"}`);
    return hydrateVisualPlaceDto(inserted);
  });

export const mergeCanonicalPlacesAdminFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sourcePlaceId: z.string().uuid(),
      targetPlaceId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    if (data.sourcePlaceId === data.targetPlaceId) {
      throw new Error("Origem e destino do merge não podem ser iguais.");
    }
    const { db } = await requireGlobalMasterAdmin();
    const [{ data: sourceRow }, { data: targetRow }] = await Promise.all([
      db.from("canonical_places").select("id, name, aliases").eq("id", data.sourcePlaceId).maybeSingle(),
      db.from("canonical_places").select("id, name, aliases").eq("id", data.targetPlaceId).maybeSingle(),
    ]);
    if (!sourceRow || !targetRow) {
      throw new Error("Entidade de origem ou destino não encontrada.");
    }

    const mergedAliases = Array.from(
      new Set([
        ...(Array.isArray(targetRow.aliases) ? targetRow.aliases : []),
        ...(Array.isArray(sourceRow.aliases) ? sourceRow.aliases : []),
        sourceRow.name,
      ]),
    ).slice(0, 30);

    // Move referências sem apagar dados de usuários
    await Promise.all([
      db
        .from("user_itinerary_items")
        .update({ place_id: data.targetPlaceId })
        .eq("place_id", data.sourcePlaceId),
      db
        .from("canonical_place_sources")
        .update({ place_id: data.targetPlaceId })
        .eq("place_id", data.sourcePlaceId),
      db
        .from("destination_curated_pins")
        .update({ canonical_place_id: data.targetPlaceId })
        .eq("canonical_place_id", data.sourcePlaceId),
    ]);

    await db
      .from("canonical_places")
      .update({ aliases: mergedAliases, updated_at: new Date().toISOString() })
      .eq("id", data.targetPlaceId);

    await db
      .from("canonical_places")
      .update({
        status: "merged",
        is_verified: false,
        redirect_to_place_id: data.targetPlaceId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.sourcePlaceId);

    return { merged: true, sourceId: data.sourcePlaceId, targetId: data.targetPlaceId };
  });

export const listCanonicalTemplatesAdminFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const { db } = await requireGlobalMasterAdmin();
    const { data: rows } = await db
      .from("canonical_itinerary_templates")
      .select("id, destination_place_id, profile_type, title, suggested_days, version, is_active, refreshed_at")
      .order("refreshed_at", { ascending: false })
      .limit(100);
    return rows || [];
  },
);

export const invalidateCanonicalTemplateAdminFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      templateId: z.string().uuid(),
      destinationPlaceId: z.string().uuid(),
      profileType: z.string().max(60),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await requireGlobalMasterAdmin();
    await Promise.all([
      db
        .from("canonical_itinerary_templates")
        .update({ is_active: false })
        .eq("id", data.templateId),
      db
        .from("ui_artifacts_cache")
        .delete()
        .eq("cache_key", `dest_guide:${data.destinationPlaceId}:${data.profileType}`),
    ]);
    return { invalidated: true };
  });

export const listReviewsAdminFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      status: z.enum(["all", "published", "flagged", "hidden"]).default("all"),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await requireGlobalMasterAdmin();
    let q = db
      .from("canonical_place_reviews")
      .select("id, place_id, rating, title, comment, status, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.status !== "all") q = q.eq("status", data.status);
    const { data: rows } = await q;
    return rows || [];
  });

export const moderatePlaceReviewAdminFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      reviewId: z.string().uuid(),
      status: z.enum(["published", "flagged", "hidden"]),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await requireGlobalMasterAdmin();
    const { error } = await db
      .from("canonical_place_reviews")
      .update({ status: data.status, updated_at: new Date().toISOString() })
      .eq("id", data.reviewId);
    if (error) throw new Error(`Falha ao moderar avaliação: ${error.message}`);
    return { updated: true };
  });

export const getSourcePoliciesAdminFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireGlobalMasterAdmin();
  return Object.values(SOURCE_POLICY_REGISTRY);
});
