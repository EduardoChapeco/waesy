/**
 * destination-pins.functions.ts
 * BFF para Pontos Turísticos, Praias, Restaurantes e Lojas Parceiras com Desconto Exclusivo
 * em "Minha Viagem" (Ônibus, Cruzeiro, Avião) e páginas de Destinos.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, STAFF_ROLES } from "@/lib/server-access";

export type DestinationPinType =
  | "attraction"
  | "beach"
  | "restaurant"
  | "store"
  | "hotel"
  | "boarding"
  | "port"
  | "airport";

export interface DestinationCuratedPinDTO {
  id: string;
  store_id: string;
  destination_slug?: string | null;
  city: string;
  state?: string | null;
  country: string;
  pin_type: DestinationPinType;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  latitude: number;
  longitude: number;
  address?: string | null;
  cover_image_url?: string | null;
  media?: Array<{ type: "image" | "video"; url: string; caption?: string }>;
  video_url?: string | null;
  price_label?: string | null;
  suggested_day?: number | null;
  suggested_time?: string | null;
  is_included_in_tour: boolean;
  partner_store_id?: string | null;
  partner_menu_url?: string | null;
  exclusive_discount_label?: string | null;
  exclusive_coupon_code?: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface PlatformPartnerStoreDTO {
  id: string;
  name: string;
  slug: string;
  category?: string | null;
  city?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  description?: string | null;
}

const SafeUrlSchema = z
  .string()
  .max(2048)
  .refine(
    (u) => !u || u.startsWith("https://") || u.startsWith("http://") || u.startsWith("/"),
    "URL deve iniciar com https://, http:// ou /",
  );

function escapeIlikePattern(val: string): string {
  return val.trim().replace(/[%_\\]/g, "\\$&");
}

export const UpsertDestinationPinSchema = z.object({
  id: z.string().uuid().optional(),
  destinationSlug: z.string().max(160).optional().nullable(),
  city: z.string().min(2).max(120),
  state: z.string().max(60).optional().nullable(),
  country: z.string().max(80).default("Brasil"),
  pinType: z.enum(["attraction", "beach", "restaurant", "store", "hotel", "boarding", "port", "airport"]),
  title: z.string().min(2).max(160),
  subtitle: z.string().max(240).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().max(300).optional().nullable(),
  coverImageUrl: SafeUrlSchema.optional().nullable(),
  media: z
    .array(
      z.object({
        type: z.enum(["image", "video"]),
        url: SafeUrlSchema,
        caption: z.string().max(240).optional(),
      }),
    )
    .max(20)
    .default([]),
  videoUrl: SafeUrlSchema.optional().nullable(),
  priceLabel: z.string().max(120).optional().nullable(),
  suggestedDay: z.number().int().min(1).max(60).optional().nullable(),
  suggestedTime: z.string().max(40).optional().nullable(),
  isIncludedInTour: z.boolean().default(false),
  partnerStoreId: z.string().uuid().optional().nullable(),
  partnerMenuUrl: SafeUrlSchema.optional().nullable(),
  exclusiveDiscountLabel: z.string().max(120).optional().nullable(),
  exclusiveCouponCode: z.string().max(60).optional().nullable(),
  sortOrder: z.number().int().default(0),
});

export const listDestinationCuratedPinsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      city: z.string().optional(),
      destinationSlug: z.string().optional(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }): Promise<DestinationCuratedPinDTO[]> => {
    const db = getServerClient();
    let isAuthenticatedViewer = false;
    try {
      const id = await getServerIdentity();
      isAuthenticatedViewer = Boolean(id?.id);
    } catch {
      isAuthenticatedViewer = false;
    }

    let query = db
      .from("destination_curated_pins")
      .select(
        "id, store_id, destination_slug, city, state, country, pin_type, title, subtitle, description, latitude, longitude, address, cover_image_url, media, video_url, price_label, suggested_day, suggested_time, is_included_in_tour, partner_store_id, partner_menu_url, exclusive_discount_label, exclusive_coupon_code, sort_order, is_active",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (data.storeId) query = query.eq("store_id", data.storeId);
    if (data.destinationSlug) {
      query = query.eq("destination_slug", data.destinationSlug);
    } else if (data.city) {
      query = query.ilike("city", `%${escapeIlikePattern(data.city)}%`);
    }

    const { data: rows, error } = await query.limit(100);
    if (error) return [];
    // Cupom exclusivo é revelado apenas para viajantes/staff autenticados (visitantes anônimos veem o selo de benefício)
    return (rows || []).map((row: any) => ({
      ...row,
      exclusive_coupon_code: isAuthenticatedViewer ? row.exclusive_coupon_code : null,
    })) as DestinationCuratedPinDTO[];
  });

export const upsertDestinationCuratedPinFn = createServerFn({ method: "POST" })
  .validator(UpsertDestinationPinSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);
    const db = getServerClient();

    const payload = {
      store_id: identity.store_id,
      destination_slug: data.destinationSlug || null,
      city: data.city.trim(),
      state: data.state?.trim() || null,
      country: data.country.trim(),
      pin_type: data.pinType,
      title: data.title.trim(),
      subtitle: data.subtitle?.trim() || null,
      description: data.description?.trim() || null,
      latitude: data.latitude,
      longitude: data.longitude,
      address: data.address?.trim() || null,
      cover_image_url: data.coverImageUrl || null,
      media: data.media,
      video_url: data.videoUrl || null,
      price_label: data.priceLabel?.trim() || null,
      suggested_day: data.suggestedDay ?? null,
      suggested_time: data.suggestedTime?.trim() || null,
      is_included_in_tour: data.isIncludedInTour,
      partner_store_id: data.partnerStoreId || null,
      partner_menu_url: data.partnerMenuUrl?.trim() || null,
      exclusive_discount_label: data.exclusiveDiscountLabel?.trim() || null,
      exclusive_coupon_code: data.exclusiveCouponCode?.trim() || null,
      sort_order: data.sortOrder,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("destination_curated_pins")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select("*")
        .single();
      if (error) throw new Error(`Erro ao atualizar ponto do destino: ${error.message}`);
      return updated as DestinationCuratedPinDTO;
    }

    const { data: created, error } = await db
      .from("destination_curated_pins")
      .insert({ ...payload, created_by_profile_id: identity.id })
      .select("*")
      .single();
    if (error) throw new Error(`Erro ao criar ponto do destino: ${error.message}`);
    return created as DestinationCuratedPinDTO;
  });

export const deleteDestinationCuratedPinFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);
    const db = getServerClient();

    const { error } = await db
      .from("destination_curated_pins")
      .delete()
      .eq("id", data.id)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(`Erro ao remover ponto do destino: ${error.message}`);
    return { success: true };
  });

/**
 * Busca restaurantes, bares, delivery e lojas cadastradas na plataforma Waesy na cidade do destino
 * para exibir aos viajantes com acesso direto ao cardápio/vitrine e descontos exclusivos.
 */
export const listPlatformPartnerStoresByCityFn = createServerFn({ method: "GET" })
  .validator(z.object({ city: z.string().min(2) }))
  .handler(async ({ data }): Promise<PlatformPartnerStoreDTO[]> => {
    const db = getServerClient();
    const { data: stores, error } = await db
      .from("stores")
      .select("id, name, slug, city, description, avatar_url, primary_niche_id, settings")
      .ilike("city", `%${escapeIlikePattern(data.city)}%`)
      .limit(24);

    if (error) return [];
    return (stores || []).map((st: any) => ({
      id: st.id,
      name: st.name,
      slug: st.slug,
      category: st.primary_niche_id || st.settings?.category || "Parceiro Local",
      city: st.city || null,
      logo_url: st.avatar_url || st.settings?.logo_url || null,
      cover_url: st.settings?.cover_url || null,
      description: st.description || null,
    })) as PlatformPartnerStoreDTO[];
  });
