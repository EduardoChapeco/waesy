/**
 * travel-catalog.functions.ts — BFF para Gestão Centralizada de Destinos e Banco de Hotéis
 * Padrão BigTech | Zero Mocks | Multi-tenant por store_id
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { searchHotelsCatalog, getHotelByNameOrSlug, normalizeHotelName, type HotelRecord } from "@/lib/data/hotels-resorts-catalog";
import { CANONICAL_DESTINATIONS } from "@/lib/tourism/destinations-catalog";
import {
  cleanCnpjDigits,
  enrichHotelCnpjOfficial,
  upsertCanonicalHotelAndRooms,
} from "./hotel-canonical-resolver.server";

// ─── DTOs Canônicos de Destinos & Hotelaria ─────────────────────────────────

export interface DestinationSectionItem {
 id?: string;
 title: string;
 description?: string;
 image_url?: string;
 badge?: string;
}

export interface DestinationSection {
 id: string;
 type: "photo_text" | "title_media_carousel" | "highlights_grid" | "gastronomy_guide" | "travel_tips_cards" | "faq_accordion";
 title: string;
 subtitle?: string;
 content_text?: string;
 layout_variant?: "left" | "right" | "full";
 media_urls?: string[];
 items?: DestinationSectionItem[];
}

export interface DestinationAttraction {
 id: string;
 name: string;
 category: string;
 description: string;
 image_url?: string;
 recommended_duration?: string;
 ticket_required?: boolean;
}

export interface DestinationCatalogReview {
 id: string;
 author_name: string;
 author_avatar_url?: string;
 author_city?: string;
 rating: number; // 1 a 5
 travel_month_year?: string;
 comment: string;
 verified: boolean;
}


export interface DestinationDTO {
 id: string;
 store_id: string | null;
 name: string;
 slug?: string | null;
 country: string;
 city: string;
 state: string;
 region?: string | null;
 description?: string | null;
 best_season?: string | null;
 iata_gateway?: string | null;
 timezone?: string | null;
 climate_type?: string | null;
 weather_summary?: string | null;
 cover_image_url?: string | null;
 gallery_urls: string[];
 tags: string[];
 sections: DestinationSection[];
 attractions: DestinationAttraction[];
 reviews: DestinationCatalogReview[];
 average_rating: number;
 reviews_count: number;
 highlights: string[];
 gastronomy_tip?: string | null;
 travel_tip?: string | null;
 seo_title?: string | null;
 seo_description?: string | null;
 seo_keywords?: string[];
 latitude?: number | null;
 longitude?: number | null;
 is_active: boolean;
 created_at: string;
 updated_at: string;
 hotels_count?: number;
}

export interface HotelRoomCategory {
 id: string;
 name: string;
 description?: string;
 capacity_adults: number;
 capacity_children: number;
 max_guests: number;
 bedding?: string;
 size_m2?: number;
 daily_rate_reference_cents?: number;
 amenities?: string[];
 cover_photo_url?: string;
 photos?: string[];
}

export interface HotelPolicies {
 check_in_time?: string;
 check_out_time?: string;
 children_policy?: string;
 pet_friendly?: boolean;
 pet_policy?: string;
 cancellation_policy?: string;
 voltage?: string;
 accessibility_pcd?: boolean;
 smoking_policy?: string;
}

export interface HotelRestaurant {
 name: string;
 cuisine: string;
 regime: string;
}

export interface HotelStructure {
 pools_count?: number;
 beach_setup?: string;
 kids_club?: boolean;
 kids_club_details?: string;
 spa?: boolean;
 spa_brand?: string;
 gym?: boolean;
 sports?: string[];
 restaurants?: HotelRestaurant[];
}

export interface HotelBankDTO {
 id: string;
 store_id: string | null;
 global_hotel_id?: string | null;
 canonical_slug?: string | null;
 destination_id?: string | null;
 destination_name?: string | null;
 name: string;
 city: string;
 state?: string | null;
 country: string;
 stars: number;
 regime_options: string[];
 description?: string | null;
 bio_bullets?: string[];
 highlights?: Array<{ label: string; imageUrl?: string }>;
 badges?: string[];
 photos?: string[];
 cover_photo_url?: string | null;
 website?: string | null;
 phone?: string | null;
 internal_rating?: number | null;
 address?: string | null;
 airport_distance?: string | null;
 google_maps_url?: string | null;
 location_lat?: number | null;
 location_lng?: number | null;
 max_installments?: number | null;
 room_categories?: HotelRoomCategory[];
 policies?: HotelPolicies;
 structure?: HotelStructure;
 cnpj?: string | null;
 instagram_handle?: string | null;
 why_choose?: string[];
 operating_hours?: Record<string, string>;
 custom_sections?: DestinationSection[];
 is_locked_by_editor?: boolean;
 tags?: string[];
 is_active: boolean;
 created_at: string;
	updated_at: string;
}

export interface GlobalHotelDTO {
 id: string;
 name: string;
 canonical_slug: string;
 city: string;
 state?: string | null;
 country: string;
 address?: string | null;
 stars?: number | null;
 verified_by_master: boolean;
 hotel_score?: number | null;
 destination_score?: number | null;
 agency_service_score?: number | null;
 reviews_count?: number;
}

export interface HotelMediaDTO {
 id: string;
 hotel_id: string;
 category: "facade" | "rooms" | "pool" | "leisure" | "gastronomy" | "spa" | "general";
 media_type: "image" | "video" | "virtual_tour";
 url: string;
 caption?: string | null;
 display_order: number;
 is_featured: boolean;
 created_at: string;
}

export interface HotelAmenityDTO {
 id: string;
 hotel_id: string;
 amenity_key: string;
 name: string;
 category: string;
 is_highlight: boolean;
 is_paid: boolean;
 created_at: string;
}

// ─── 1. SERVIÇOS DE DESTINOS TURÍSTICOS ──────────────────────────────────────

export const listDestinations = createServerFn({ method: "GET" }).handler(async () => {
 const db = getServerClient();
 const identity = await getServerIdentity().catch(() => null);
 const effectiveStoreId = identity?.store_id;

 let query = db
 .from("destinations")
 .select("*, hotels_bank(count)")
 .order("name", { ascending: true });

 if (effectiveStoreId) {
 query = query.or(`store_id.eq.${effectiveStoreId},store_id.is.null`);
 }

 const { data, error } = await query;
 if (error) {
 throw new Error(`[travel-catalog:listDestinations] Falha ao consultar destinations: ${error.message} (code: ${error.code})`);
 }

 return (data || []).map((row: any) => ({
 ...row,
 city: row.city || row.name || "",
 state: row.state || row.region || "SC",
 gallery_urls: row.gallery_urls || [],
 tags: row.tags || [],
 sections: Array.isArray(row.sections) ? row.sections : [],
 attractions: Array.isArray(row.attractions) ? row.attractions : [],
 reviews: Array.isArray(row.reviews) ? row.reviews : [],
 average_rating: row.average_rating ? Number(row.average_rating) : (Array.isArray(row.reviews) && row.reviews.length > 0 ? (row.reviews.reduce((acc: number, r: any) => acc + (Number(r.rating) || 0), 0) / row.reviews.length) : 0),
 reviews_count: Number(row.reviews_count) || (Array.isArray(row.reviews) ? row.reviews.length : 0),
 highlights: row.highlights || [],
 hotels_count: row.hotels_bank?.[0]?.count || 0,
 })) as DestinationDTO[];
});

export const getDestinationById = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data: { id } }) => {
 const db = getServerClient();
 const { data, error } = await db
 .from("destinations")
 .select("*")
 .eq("id", id)
 .maybeSingle();

 if (error) throw new Error(error.message);
 if (!data) throw new Error("Destino não encontrado.");
 return {
 ...data,
 city: data.city || data.name || "",
 state: data.state || data.region || "SC",
 gallery_urls: data.gallery_urls || [],
 tags: data.tags || [],
 sections: Array.isArray(data.sections) ? data.sections : [],
 attractions: Array.isArray(data.attractions) ? data.attractions : [],
 reviews: Array.isArray(data.reviews) ? data.reviews : [],
 average_rating: data.average_rating ? Number(data.average_rating) : (Array.isArray(data.reviews) && data.reviews.length > 0 ? (data.reviews.reduce((acc: number, r: any) => acc + (Number(r.rating) || 0), 0) / data.reviews.length) : 0),
 reviews_count: Number(data.reviews_count) || (Array.isArray(data.reviews) ? data.reviews.length : 0),
 highlights: data.highlights || [],
 } as DestinationDTO;
 });

export const createDestination = createServerFn({ method: "POST" })
 .validator(
 z.object({
 name: z.string().min(2, "Nome do destino deve ter pelo menos 2 caracteres."),
 country: z.string().default("Brasil"),
 city: z.string().optional(),
 state: z.string().default("SC"),
 region: z.string().optional(),
 description: z.string().optional(),
 best_season: z.string().optional(),
 iata_gateway: z.string().optional(),
 timezone: z.string().optional(),
 climate_type: z.string().optional(),
 weather_summary: z.string().optional(),
 cover_image_url: z.string().optional(),
 gallery_urls: z.array(z.string()).optional(),
 tags: z.array(z.string()).optional(),
 sections: z.array(z.any()).optional(),
 attractions: z.array(z.any()).optional(),
 reviews: z.array(z.any()).optional(),
 highlights: z.array(z.string()).optional(),
 gastronomy_tip: z.string().optional(),
 travel_tip: z.string().optional(),
 seo_title: z.string().optional(),
 seo_description: z.string().optional(),
 seo_keywords: z.array(z.string()).optional(),
 })
 )
 .handler(async ({ data }) => {
 const db = getServerClient();
 const { store_id, id: profile_id } = await getServerIdentity();
 if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

 const slug = data.name
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "")
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/(^-|-$)+/g, "");

 const reviews = data.reviews || [];
 const avgRating = reviews.length > 0 
 ? Number((reviews.reduce((acc: number, r: any) => acc + (Number(r.rating) || 5), 0) / reviews.length).toFixed(2))
 : 5.0;

 const city = data.city?.trim() || data.name.trim();
 const state = data.state?.trim() || data.region?.trim() || "SC";

 const { data: existingDest } = await db
 .from("destinations")
 .select("*")
 .eq("store_id", store_id)
 .eq("slug", slug)
 .limit(1)
 .maybeSingle();
 if (existingDest) return existingDest;

 const { data: inserted, error } = await db
 .from("destinations")
 .insert({
 store_id,
 created_by_profile_id: profile_id,
 name: data.name.trim(),
 slug,
 country: data.country.trim(),
 city,
 state,
 region: state,
 description: data.description?.trim() || null,
 best_season: data.best_season?.trim() || null,
 iata_gateway: data.iata_gateway?.trim() || null,
 timezone: data.timezone?.trim() || "America/Sao_Paulo (UTC-3)",
 climate_type: data.climate_type?.trim() || "Tropical / Subtropical",
 weather_summary: data.weather_summary?.trim() || null,
 cover_image_url: data.cover_image_url || null,
 gallery_urls: data.gallery_urls || [],
 tags: data.tags || [],
 sections: data.sections || [],
 attractions: data.attractions || [],
 reviews,
 average_rating: avgRating,
 reviews_count: reviews.length,
 highlights: data.highlights || [],
 gastronomy_tip: data.gastronomy_tip?.trim() || null,
 travel_tip: data.travel_tip?.trim() || null,
 seo_title: data.seo_title?.trim() || null,
 seo_description: data.seo_description?.trim() || null,
 seo_keywords: data.seo_keywords || [],
 is_active: true,
 })
 .select()
 .single();

 if (error) throw new Error(error.message);
 return inserted as DestinationDTO;
 });

export const updateDestination = createServerFn({ method: "POST" })
 .validator(
 z.object({
 id: z.string().uuid(),
 name: z.string().min(2).optional(),
 country: z.string().optional(),
 city: z.string().optional(),
 state: z.string().optional(),
 region: z.string().optional(),
 description: z.string().optional(),
 best_season: z.string().optional(),
 iata_gateway: z.string().optional(),
 timezone: z.string().optional(),
 climate_type: z.string().optional(),
 weather_summary: z.string().optional(),
 cover_image_url: z.string().optional(),
 gallery_urls: z.array(z.string()).optional(),
 tags: z.array(z.string()).optional(),
 sections: z.array(z.any()).optional(),
 attractions: z.array(z.any()).optional(),
 reviews: z.array(z.any()).optional(),
 highlights: z.array(z.string()).optional(),
 gastronomy_tip: z.string().optional(),
 travel_tip: z.string().optional(),
 seo_title: z.string().optional(),
 seo_description: z.string().optional(),
 seo_keywords: z.array(z.string()).optional(),
 is_active: z.boolean().optional(),
 })
 )
 .handler(async ({ data }) => {
 const db = getServerClient();
 const { store_id } = await getServerIdentity();
 const { id, ...updates } = data;

 // Recalcular médias de reviews se atualizados
 const patchPayload: Record<string, any> = { ...updates };
 if (updates.reviews) {
 patchPayload.reviews_count = updates.reviews.length;
 patchPayload.average_rating = updates.reviews.length > 0
 ? Number((updates.reviews.reduce((acc: number, r: any) => acc + (Number(r.rating) || 5), 0) / updates.reviews.length).toFixed(2))
 : 5.0;
 }
 if (updates.state && !updates.region) {
 patchPayload.region = updates.state;
 }

 const { data: updated, error } = await db
 .from("destinations")
 .update({ ...patchPayload, updated_at: new Date().toISOString() })
 .eq("id", id)
 .eq("store_id", store_id)
 .select()
 .single();

 if (error) throw new Error(error.message);
 return updated as DestinationDTO;
 });

export const deleteDestination = createServerFn({ method: "POST" })
 .validator(z.object({ id: z.string().uuid() }))
 .handler(async ({ data: { id } }) => {
 const db = getServerClient();
 const { store_id } = await getServerIdentity();

 const { error } = await db
 .from("destinations")
 .delete()
 .eq("id", id)
 .eq("store_id", store_id);

 if (error) throw new Error(error.message);
 return { success: true };
 });

// ─── 2. SERVIÇOS DO BANCO DE HOTÉIS & RESORTS ───────────────────────────────

export const searchGlobalHotels = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().trim().min(2).max(120) }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const term = data.query.replace(/[,%]/g, " ").trim();
    const pattern = `%${term}%`;
    const { data: rows, error } = await db
      .from("global_hotels")
      .select("id, name, canonical_slug, city, state, country, address, stars, verified_by_master, hotel_score, destination_score, agency_service_score, reviews_count")
      .eq("verified_by_master", true)
      .or(`name.ilike.${pattern},normalized_name.ilike.${pattern},city.ilike.${pattern}`)
      .order("name", { ascending: true })
      .limit(20);

    if (error) {
      throw new Error(`[travel-catalog:searchGlobalHotels] Falha ao buscar hotéis canônicos: ${error.message}`);
    }

    return (rows || []) as GlobalHotelDTO[];
  });

export const ListHotelsBankSchema = z
  .object({
    search: z.string().optional(),
    query: z.string().optional(),
    destination_id: z.string().optional(),
    destinationId: z.string().optional(),
  })
  .optional();

export const listHotelsBank = createServerFn({ method: "GET" })
  .validator(ListHotelsBankSchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const effectiveStoreId = identity?.store_id;

    let query = db
      .from("hotels_bank")
      .select("*, destinations(name)")
      .order("name", { ascending: true });

    if (effectiveStoreId) {
      query = query.or(`store_id.eq.${effectiveStoreId},store_id.is.null`);
    }

    const destId = data?.destination_id || data?.destinationId;
    if (destId) {
      query = query.eq("destination_id", destId);
    }

    const sTerm = data?.search?.trim() || data?.query?.trim();
    if (sTerm) {
      const s = `%${sTerm}%`;
      query = query.or(`name.ilike.${s},city.ilike.${s},state.ilike.${s}`);
    }

    const { data: rows, error } = await query;
    if (error) {
      throw new Error(`[travel-catalog:listHotels] Falha ao consultar hotels_bank: ${error.message} (code: ${error.code})`);
    }

    return (rows || []).map((row: any) => ({
      ...row,
      destination_name: row.destinations?.name || null,
      regime_options: row.regime_options || ["All Inclusive"],
      bio_bullets: row.bio_bullets || [],
      highlights: Array.isArray(row.highlights) ? row.highlights : [],
      badges: row.badges || [],
      photos: row.photos || [],
      room_categories: Array.isArray(row.room_categories) ? row.room_categories : [],
      policies: row.policies && typeof row.policies === "object" ? row.policies : {},
      structure: row.structure && typeof row.structure === "object" ? row.structure : {},
      tags: row.tags || [],
    })) as HotelBankDTO[];
  });

export const searchHotelsBank = listHotelsBank;

export const getHotelById = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data: { id } }) => {
 const db = getServerClient();
 const { data, error } = await db
 .from("hotels_bank")
 .select("*, destinations(name)")
 .eq("id", id)
 .maybeSingle();

 if (error) throw new Error(error.message);
 if (!data) throw new Error("Hotel não encontrado.");

 return {
 ...data,
 destination_name: data.destinations?.name || null,
 regime_options: data.regime_options || ["All Inclusive"],
 bio_bullets: data.bio_bullets || [],
 highlights: Array.isArray(data.highlights) ? data.highlights : [],
 badges: data.badges || [],
 photos: data.photos || [],
 room_categories: Array.isArray(data.room_categories) ? data.room_categories : [],
 policies: data.policies && typeof data.policies === "object" ? data.policies : {},
 structure: data.structure && typeof data.structure === "object" ? data.structure : {},
 tags: data.tags || [],
 } as HotelBankDTO;
 });

export const createHotel = createServerFn({ method: "POST" })
	 .validator(
	 z.object({
	 global_hotel_id: z.string().uuid().optional().nullable(),
	 destination_id: z.string().uuid().optional().nullable(),
 name: z.string().min(2, "Nome do hotel é obrigatório."),
 city: z.string().min(2, "Cidade é obrigatória."),
 state: z.string().optional().nullable(),
 country: z.string().default("Brasil"),
 stars: z.number().int().min(1).max(5).default(4),
 regime_options: z.array(z.string()).default(["All Inclusive"]),
 description: z.string().optional().nullable(),
 bio_bullets: z.array(z.string()).optional(),
 highlights: z.array(z.any()).optional(),
 badges: z.array(z.string()).optional(),
 photos: z.array(z.string()).optional(),
 cover_photo_url: z.string().optional().nullable(),
 website: z.string().optional().nullable(),
 phone: z.string().optional().nullable(),
 internal_rating: z.number().nullable().optional(),
 address: z.string().optional().nullable(),
 airport_distance: z.string().optional().nullable(),
 google_maps_url: z.string().optional().nullable(),
 location_lat: z.number().optional().nullable(),
 location_lng: z.number().optional().nullable(),
 max_installments: z.number().int().min(1).max(36).default(12),
 room_categories: z.array(z.any()).optional(),
 policies: z.record(z.any()).optional(),
 structure: z.record(z.any()).optional(),
 cnpj: z.string().optional().nullable(),
 instagram_handle: z.string().optional().nullable(),
 why_choose: z.array(z.string()).optional(),
 operating_hours: z.record(z.string()).optional(),
 custom_sections: z.array(z.any()).optional(),
 is_locked_by_editor: z.boolean().optional(),
 })
 )
 .handler(async ({ data }) => {
 const db = getServerClient();
 const { store_id, id: profile_id } = await getServerIdentity();
 if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

 const cnpjClean = cleanCnpjDigits(data.cnpj);
 const canonical = await upsertCanonicalHotelAndRooms(db, {
   name: data.name.trim(),
   city: data.city.trim(),
   state: data.state?.trim() || null,
   country: data.country.trim(),
   address: data.address?.trim() || null,
   stars: data.stars,
   cnpj: cnpjClean.length === 14 ? cnpjClean : null,
   instagram_handle: data.instagram_handle?.trim() || null,
   official_website: data.website?.trim() || null,
   phone: data.phone?.trim() || null,
   description: data.description?.trim() || null,
   cover_photo_url: data.cover_photo_url || (data.photos && data.photos[0]) || null,
   why_choose: data.why_choose || data.bio_bullets || [],
   operating_hours: data.operating_hours || {},
   policies: data.policies || {},
   structure: data.structure || {},
   room_categories: data.room_categories || [],
   profileId: profile_id,
 });

 const resolvedGlobalId = data.global_hotel_id || canonical?.global_hotel_id || null;

 if (resolvedGlobalId) {
   const { data: existingBank } = await db
     .from("hotels_bank")
     .select("id")
     .eq("store_id", store_id)
     .eq("global_hotel_id", resolvedGlobalId)
     .limit(1)
     .maybeSingle();

   if (existingBank) {
     const { data: updatedExisting, error: updErr } = await db
       .from("hotels_bank")
       .update({
         name: data.name.trim(),
         city: data.city.trim(),
         state: data.state?.trim() || null,
         country: data.country.trim(),
         stars: data.stars,
         regime_options: data.regime_options,
         description: data.description?.trim() || null,
         bio_bullets: data.bio_bullets || [],
         highlights: data.highlights || [],
         badges: data.badges || ["Eco-friendly", "Pé na Areia"],
         photos: data.photos || [],
         cover_photo_url: data.cover_photo_url || (data.photos && data.photos[0]) || null,
         website: data.website?.trim() || null,
         phone: data.phone?.trim() || null,
         address: data.address?.trim() || null,
         cnpj: cnpjClean.length === 14 ? cnpjClean : null,
         instagram_handle: data.instagram_handle?.trim() || null,
         why_choose: data.why_choose || [],
         operating_hours: data.operating_hours || {},
         custom_sections: data.custom_sections || [],
         is_locked_by_editor: data.is_locked_by_editor ?? true,
         room_categories: data.room_categories || [],
         policies: data.policies || {},
         structure: data.structure || {},
         updated_at: new Date().toISOString(),
       })
       .eq("id", existingBank.id)
       .eq("store_id", store_id)
       .select()
       .single();
     if (updErr) throw new Error(updErr.message);
     return updatedExisting as HotelBankDTO;
   }
 }

 const { data: inserted, error } = await db
	 .from("hotels_bank")
	 .insert({
	 store_id,
	 created_by_profile_id: profile_id,
	 global_hotel_id: resolvedGlobalId,
	 destination_id: data.destination_id || null,
 name: data.name.trim(),
 city: data.city.trim(),
 state: data.state?.trim() || null,
 country: data.country.trim(),
 stars: data.stars,
 regime_options: data.regime_options,
 description: data.description?.trim() || null,
 bio_bullets: data.bio_bullets || [],
 highlights: data.highlights || [],
 badges: data.badges || ["Eco-friendly", "Pé na Areia"],
 photos: data.photos || [],
 cover_photo_url: data.cover_photo_url || (data.photos && data.photos[0]) || null,
 website: data.website?.trim() || null,
 phone: data.phone?.trim() || null,
 internal_rating: data.internal_rating ?? null,
 address: data.address?.trim() || null,
 cnpj: cnpjClean.length === 14 ? cnpjClean : null,
 instagram_handle: data.instagram_handle?.trim() || null,
 why_choose: data.why_choose || [],
 operating_hours: data.operating_hours || {},
 custom_sections: data.custom_sections || [],
 is_locked_by_editor: data.is_locked_by_editor ?? false,
 airport_distance: data.airport_distance?.trim() || null,
 google_maps_url: data.google_maps_url?.trim() || null,
 location_lat: data.location_lat ?? null,
 location_lng: data.location_lng ?? null,
 max_installments: data.max_installments ?? 12,
 room_categories: data.room_categories || [],
 policies: data.policies || {},
 structure: data.structure || {},
 is_active: true,
 })
 .select()
 .single();

 if (error) throw new Error(error.message);
 return inserted as HotelBankDTO;
 });

export const updateHotel = createServerFn({ method: "POST" })
	 .validator(
	 z.object({
	 id: z.string().uuid(),
	 global_hotel_id: z.string().uuid().optional().nullable(),
	 destination_id: z.string().uuid().optional().nullable(),
 name: z.string().min(2).optional(),
 city: z.string().optional(),
 state: z.string().optional().nullable(),
 country: z.string().optional(),
 stars: z.number().int().min(1).max(5).optional(),
 regime_options: z.array(z.string()).optional(),
 description: z.string().optional().nullable(),
 bio_bullets: z.array(z.string()).optional(),
 highlights: z.array(z.any()).optional(),
 badges: z.array(z.string()).optional(),
 photos: z.array(z.string()).optional(),
 cover_photo_url: z.string().optional().nullable(),
 website: z.string().optional().nullable(),
 phone: z.string().optional().nullable(),
 internal_rating: z.number().optional(),
 address: z.string().optional().nullable(),
 airport_distance: z.string().optional().nullable(),
 google_maps_url: z.string().optional().nullable(),
 location_lat: z.number().optional().nullable(),
 location_lng: z.number().optional().nullable(),
 max_installments: z.number().int().min(1).max(36).optional(),
 room_categories: z.array(z.any()).optional(),
 policies: z.record(z.any()).optional(),
 structure: z.record(z.any()).optional(),
 cnpj: z.string().optional().nullable(),
 instagram_handle: z.string().optional().nullable(),
 why_choose: z.array(z.string()).optional(),
 operating_hours: z.record(z.string()).optional(),
 custom_sections: z.array(z.any()).optional(),
 is_locked_by_editor: z.boolean().optional(),
 is_active: z.boolean().optional(),
 })
 )
 .handler(async ({ data }) => {
 const db = getServerClient();
 const { store_id } = await getServerIdentity();
 const { id, ...updates } = data;

 const { data: updated, error } = await db
 .from("hotels_bank")
 .update({ ...updates, updated_at: new Date().toISOString() })
 .eq("id", id)
 .eq("store_id", store_id)
 .select()
 .single();

 if (error) throw new Error(error.message);

 if (updated?.global_hotel_id) {
   await upsertCanonicalHotelAndRooms(db, {
     name: updated.name,
     city: updated.city,
     state: updated.state,
     country: updated.country,
     address: updated.address,
     stars: updated.stars,
     cnpj: updated.cnpj,
     instagram_handle: updated.instagram_handle,
     official_website: updated.website,
     phone: updated.phone,
     description: updated.description,
     cover_photo_url: updated.cover_photo_url,
     why_choose: updated.why_choose || updated.bio_bullets || [],
     operating_hours: updated.operating_hours || {},
     policies: updated.policies || {},
     structure: updated.structure || {},
     room_categories: updated.room_categories || [],
   });
 }

 return updated as HotelBankDTO;
 });

export const lookupHotelCnpjOfficial = createServerFn({ method: "POST" })
  .validator(z.object({ cnpj: z.string().min(14) }))
  .handler(async ({ data }) => {
    await getServerIdentity();
    const enriched = await enrichHotelCnpjOfficial(data.cnpj);
    if (!enriched) {
      throw new Error("CNPJ não localizado ou indisponível nas bases oficiais (BrasilAPI/ReceitaWS).");
    }
    return enriched;
  });

export const duplicateHotel = createServerFn({ method: "POST" })
 .validator(z.object({ id: z.string().uuid() }))
 .handler(async ({ data: { id } }) => {
 const db = getServerClient();
 const { store_id, id: profile_id } = await getServerIdentity();
 if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

 // Busca o hotel original
 const { data: source, error: fetchErr } = await db
 .from("hotels_bank")
 .select("*")
 .eq("id", id)
 .single();

 if (fetchErr || !source) throw new Error("Hotel original não encontrado para duplicação.");

 const { id: _, created_at: __, updated_at: ___, ...rest } = source;
 const { data: duplicated, error: insertErr } = await db
 .from("hotels_bank")
 .insert({
 ...rest,
 name: `${source.name} (Cópia)`,
 store_id,
 created_by_profile_id: profile_id,
 is_active: true,
 })
 .select()
 .single();

 if (insertErr) throw new Error(`Erro ao duplicar hotel: ${insertErr.message}`);
 return duplicated as HotelBankDTO;
 });

export const deleteHotel = createServerFn({ method: "POST" })
 .validator(z.object({ id: z.string().uuid() }))
 .handler(async ({ data: { id } }) => {
 const db = getServerClient();
 const { store_id } = await getServerIdentity();

 const { error } = await db
 .from("hotels_bank")
 .delete()
 .eq("id", id)
 .eq("store_id", store_id);

 if (error) throw new Error(error.message);
 return { success: true };
 });

// ─── 3. HOTEL MEDIA & AMENITIES CRUD ──────────────────────────────────────────

export const listHotelMedia = createServerFn({ method: "GET" })
  .validator(z.object({ hotel_id: z.string().uuid() }))
  .handler(async ({ data: { hotel_id } }) => {
    const db = getServerClient();
    const { data, error } = await db
      .from("hotel_media")
      .select("*")
      .eq("hotel_id", hotel_id)
      .order("display_order", { ascending: true });

    if (error) throw new Error(`[travel-catalog:listHotelMedia] ${error.message}`);
    return (data || []) as HotelMediaDTO[];
  });

export const saveHotelMedia = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      hotel_id: z.string().uuid(),
      category: z.enum(["facade", "rooms", "pool", "leisure", "gastronomy", "spa", "general"]).default("general"),
      media_type: z.enum(["image", "video", "virtual_tour"]).default("image"),
      url: z.string().url("URL de mídia inválida."),
      caption: z.string().optional().nullable(),
      display_order: z.number().int().default(0),
      is_featured: z.boolean().default(false),
    })
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const { store_id } = await getServerIdentity();
    if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

    if (data.id) {
      const { data: updated, error } = await db
        .from("hotel_media")
        .update({
          category: data.category,
          media_type: data.media_type,
          url: data.url,
          caption: data.caption ?? null,
          display_order: data.display_order,
          is_featured: data.is_featured,
        })
        .eq("id", data.id)
        .eq("hotel_id", data.hotel_id)
        .select()
        .single();
      if (error) throw new Error(`Erro ao atualizar mídia: ${error.message}`);
      return updated as HotelMediaDTO;
    } else {
 const { data: inserted, error } = await db
        .from("hotel_media")
        .insert({
          hotel_id: data.hotel_id,
          category: data.category,
          media_type: data.media_type,
          url: data.url,
          caption: data.caption ?? null,
          display_order: data.display_order,
          is_featured: data.is_featured,
        })
        .select()
        .single();
      if (error) throw new Error(`Erro ao inserir mídia: ${error.message}`);
      return inserted as HotelMediaDTO;
    }
  });

export const deleteHotelMedia = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), hotel_id: z.string().uuid() }))
  .handler(async ({ data: { id, hotel_id } }) => {
    const db = getServerClient();
    const { store_id } = await getServerIdentity();
    if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

    const { error } = await db
      .from("hotel_media")
      .delete()
      .eq("id", id)
      .eq("hotel_id", hotel_id);

    if (error) throw new Error(`Erro ao excluir mídia: ${error.message}`);
    return { success: true };
  });

export const listHotelAmenities = createServerFn({ method: "GET" })
  .validator(z.object({ hotel_id: z.string().uuid() }))
  .handler(async ({ data: { hotel_id } }) => {
    const db = getServerClient();
    const { data, error } = await db
      .from("hotel_amenities")
      .select("*")
      .eq("hotel_id", hotel_id)
      .order("name", { ascending: true });

    if (error) throw new Error(`[travel-catalog:listHotelAmenities] ${error.message}`);
    return (data || []) as HotelAmenityDTO[];
  });

export const saveHotelAmenities = createServerFn({ method: "POST" })
  .validator(
    z.object({
      hotel_id: z.string().uuid(),
      amenities: z.array(
        z.object({
          amenity_key: z.string().min(1),
          name: z.string().min(1),
          category: z.string().default("general"),
          is_highlight: z.boolean().default(false),
          is_paid: z.boolean().default(false),
        })
      ),
    })
  )
  .handler(async ({ data: { hotel_id, amenities } }) => {
    const db = getServerClient();
    const { store_id } = await getServerIdentity();
    if (!store_id) throw new Error("Nenhuma loja ativa selecionada.");

    const { error: delErr } = await db
      .from("hotel_amenities")
      .delete()
      .eq("hotel_id", hotel_id);

    if (delErr) throw new Error(`Erro ao atualizar comodidades: ${delErr.message}`);

    if (amenities.length === 0) return [];

    const rows = amenities.map((a) => ({
      hotel_id,
      amenity_key: a.amenity_key,
      name: a.name,
      category: a.category,
      is_highlight: a.is_highlight,
      is_paid: a.is_paid,
    }));

    const { data: inserted, error: insErr } = await db
      .from("hotel_amenities")
      .insert(rows)
      .select();

    if (insErr) throw new Error(`Erro ao salvar comodidades: ${insErr.message}`);
    return (inserted || []) as HotelAmenityDTO[];
  });


// ─── 4. DEDUPLICAÇÃO, PRÉ-VOO & PÁGINAS PÚBLICAS CANÔNICAS ─────────────────────

export interface HotelPreflightMatchDTO {
  hasDuplicate: boolean;
  matchType: "exact" | "alias" | "similar" | "none";
  matchedHotel?: {
    id: string;
    name: string;
    city: string;
    state?: string | null;
    country: string;
    is_canonical: boolean;
  };
  recommendation: string;
}

export const checkHotelPreflightMatch = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(2).max(120),
      city: z.string().trim().max(120).optional(),
      state: z.string().trim().max(80).optional(),
    })
  )
  .handler(async ({ data }): Promise<HotelPreflightMatchDTO> => {
    const db = getServerClient();
    const normalizedInput = normalizeHotelName(data.name);

    const literalPattern = (value: string) => value.replace(/[\\%_]/g, "\\$&");
    let globalQuery = db
      .from("global_hotels")
      .select("id, name, city, state, country, verified_by_master")
      .eq("verified_by_master", true)
      .eq("normalized_name", normalizedInput);
    if (data.city) globalQuery = globalQuery.ilike("city", literalPattern(data.city));
    if (data.state) globalQuery = globalQuery.ilike("state", literalPattern(data.state));
    const { data: globalMatches, error: globalError } = await globalQuery.limit(1);
    if (globalError) throw new Error(`Falha ao verificar hotel: ${globalError.message}`);

    if (globalMatches && globalMatches.length > 0) {
      const match = globalMatches[0];
      return {
        hasDuplicate: true,
        matchType: "exact",
        matchedHotel: {
          id: match.id,
          name: match.name,
          city: match.city,
          state: match.state,
          country: match.country,
          is_canonical: true,
        },
        recommendation: "O hotel \"" + match.name + "\" (" + match.city + ") já existe no Catálogo Central Verificado. Selecione-o para vincular automaticamente.",
      };
    }

    // 2. Busca em hotel_aliases
    let aliasQuery = db
      .from("hotel_aliases")
      .select("global_hotel_id, alias, global_hotels!inner(id, name, city, state, country)")
      .eq("normalized_alias", normalizedInput)
      .eq("global_hotels.verified_by_master", true);
    if (data.city) aliasQuery = aliasQuery.ilike("global_hotels.city", literalPattern(data.city));
    if (data.state) aliasQuery = aliasQuery.ilike("global_hotels.state", literalPattern(data.state));
    const { data: aliasMatches, error: aliasError } = await aliasQuery.limit(1);
    if (aliasError) throw new Error(`Falha ao verificar apelidos do hotel: ${aliasError.message}`);

    if (aliasMatches && aliasMatches.length > 0) {
      const alias = aliasMatches[0] as any;
      const gh = alias.global_hotels;
      return {
        hasDuplicate: true,
        matchType: "alias",
        matchedHotel: {
          id: gh?.id || alias.global_hotel_id,
          name: gh?.name || alias.alias,
          city: gh?.city || "",
          state: gh?.state || "",
          country: gh?.country || "Brasil",
          is_canonical: true,
        },
        recommendation: "A denominação \"" + data.name + "\" é um sinônimo canônico de \"" + (gh?.name || alias.alias) + "\". Recomendamos utilizar o registro oficial.",
      };
    }

    return {
      hasDuplicate: false,
      matchType: "none",
      recommendation: "Nenhum hotel correspondente encontrado no banco central. O cadastro será salvo em sua agência e disponibilizado para revisão canônica.",
    };
  });

export interface PublicHotelViewDTO extends HotelBankDTO {
  destination?: DestinationDTO | null;
  media_items?: HotelMediaDTO[];
  amenities_list?: HotelAmenityDTO[];
  reviews?: Array<{
    id: string;
    source: string;
    author_name: string | null;
    hotel_rating: number | null;
    comment: string;
    created_at: string;
  }>;
  why_choose?: string[];
  operating_hours?: Record<string, string>;
  custom_sections?: DestinationSection[];
  instagram_handle?: string | null;
  cnpj?: string | null;
  related_packages?: any[];
  is_verified_canonical: boolean;
}

export const getPublicHotelBySlug = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1) }))
  .handler(async ({ data: { slug } }): Promise<PublicHotelViewDTO> => {
    const db = getServerClient();
    const cleanSlug = slug.trim().toLowerCase();

    // 1. Busca prioritária em global_hotels por canonical_slug ou id
    let hotel: any = null;
    const { data: gh } = await db
      .from("global_hotels")
      .select("*")
      .or("canonical_slug.eq." + cleanSlug + ",id.eq." + (cleanSlug.length === 36 ? cleanSlug : "00000000-0000-0000-0000-000000000000"))
      .limit(1)
      .maybeSingle();

    if (gh) {
      const { data: linkedBank } = await db
        .from("hotels_bank")
        .select("*, destinations(*)")
        .eq("global_hotel_id", gh.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      hotel = linkedBank
        ? {
            ...linkedBank,
            global_hotel_id: gh.id,
            canonical_slug: gh.canonical_slug,
            location_lat: linkedBank.location_lat ?? gh.latitude ?? null,
            location_lng: linkedBank.location_lng ?? gh.longitude ?? null,
          }
        : {
            id: gh.id,
            global_hotel_id: gh.id,
            canonical_slug: gh.canonical_slug,
            name: gh.name,
            city: gh.city,
            state: gh.state,
            country: gh.country,
            address: gh.address || null,
            location_lat: gh.latitude ?? null,
            location_lng: gh.longitude ?? null,
            stars: gh.stars || null,
            regime_options: gh.regime_options || ["Café da Manhã"],
            description: gh.description || null,
            internal_rating: null,
            is_active: true,
            cover_photo_url: gh.cover_photo_url || null,
            photos: [],
            badges: gh.verified_by_master ? ["Verificado Oficial"] : [],
            bio_bullets: Array.isArray(gh.why_choose) ? gh.why_choose : [],
            why_choose: Array.isArray(gh.why_choose) ? gh.why_choose : [],
            operating_hours: gh.operating_hours || {},
            custom_sections: Array.isArray(gh.custom_sections) ? gh.custom_sections : [],
            instagram_handle: gh.instagram_handle || null,
            website: gh.official_website || null,
            phone: gh.phone || null,
            cnpj: gh.cnpj || null,
            room_categories: [],
            policies: gh.policies || {},
            structure: gh.structure || {},
          };
    }

    // 2. Fallback em hotels_bank por id ou nome
    if (!hotel) {
      const { data: dbHotel } = await db
        .from("hotels_bank")
        .select("*, destinations(*)")
        .or("id.eq." + (cleanSlug.length === 36 ? cleanSlug : "00000000-0000-0000-0000-000000000000") + ",name.ilike.%" + cleanSlug.replace(/-/g, " ") + "%")
        .limit(1)
        .maybeSingle();

      if (dbHotel) {
        hotel = dbHotel;
      }
    }

    // 3. Fallback no catálogo estático SSOT
    if (!hotel) {
      const staticHotel = getHotelByNameOrSlug(cleanSlug.replace(/-/g, " "));
      if (staticHotel) {
        hotel = {
          id: "canonical-" + normalizeHotelName(staticHotel.name),
          name: staticHotel.name,
          city: staticHotel.city,
          state: staticHotel.state,
          country: staticHotel.country,
          stars: staticHotel.stars,
          regime_options: staticHotel.regime_options,
          description: staticHotel.description,
          bio_bullets: staticHotel.bio_bullets,
          badges: staticHotel.badges,
          cover_photo_url: staticHotel.cover_photo_url,
          photos: staticHotel.photos,
          website: staticHotel.website,
          phone: staticHotel.phone,
          internal_rating: staticHotel.internal_rating,
          room_categories: staticHotel.room_categories,
          policies: {
            check_in_time: staticHotel.policies.check_in,
            check_out_time: staticHotel.policies.check_out,
            children_policy: staticHotel.policies.children_policy,
            pet_friendly: staticHotel.policies.pet_friendly,
            cancellation_policy: staticHotel.policies.cancellation,
            voltage: staticHotel.policies.voltage,
          },
          structure: {
            beach_setup: staticHotel.structure.beachfront ? "Pé na areia à beira-mar" : "Próximo à praia",
            kids_club: staticHotel.structure.kids_club,
            spa: staticHotel.structure.spa,
            gym: staticHotel.structure.gym,
            pools_count: staticHotel.structure.water_park ? 3 : 1,
          },
          is_active: true,
        };
      }
    }

    if (!hotel) {
      throw new Error("Hotel não encontrado para o identificador \"" + slug + "\".");
    }

    // Mídias adicionais, quartos normalizados e avaliações
    let mediaItems: HotelMediaDTO[] = [];
    let canonicalReviews: PublicHotelViewDTO["reviews"] = [];
    const globalHotelIdForLookup = hotel.global_hotel_id || (hotel.id && hotel.id.length === 36 ? hotel.id : null);

    if (hotel.id && hotel.id.length === 36) {
      const { data: media } = await db
        .from("hotel_media")
        .select("*")
        .eq("hotel_id", hotel.id)
        .order("display_order", { ascending: true });
      if (media) mediaItems = media as HotelMediaDTO[];
    }

    if (globalHotelIdForLookup) {
      const [{ data: ghSync }, { data: canonicalRooms }, { data: ghReviews }] = await Promise.all([
        db
          .from("global_hotels")
          .select("description, cover_photo_url, why_choose, operating_hours, custom_sections, instagram_handle, official_website, phone, cnpj, policies, structure")
          .eq("id", globalHotelIdForLookup)
          .maybeSingle(),
        db
          .from("hotel_rooms")
          .select("*")
          .eq("global_hotel_id", globalHotelIdForLookup)
          .eq("is_active", true)
          .order("display_order", { ascending: true }),
        db
          .from("hotel_reviews")
          .select("id, source, author_name, hotel_rating, comment, created_at")
          .eq("global_hotel_id", globalHotelIdForLookup)
          .eq("classifier_status", "classified")
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

      if (ghSync) {
        if (!hotel.description && ghSync.description) hotel.description = ghSync.description;
        if (!hotel.cover_photo_url && ghSync.cover_photo_url) hotel.cover_photo_url = ghSync.cover_photo_url;
        if ((!hotel.why_choose || hotel.why_choose.length === 0) && Array.isArray(ghSync.why_choose)) hotel.why_choose = ghSync.why_choose;
        if ((!hotel.operating_hours || Object.keys(hotel.operating_hours).length === 0) && ghSync.operating_hours) hotel.operating_hours = ghSync.operating_hours;
        if ((!hotel.custom_sections || hotel.custom_sections.length === 0) && Array.isArray(ghSync.custom_sections)) hotel.custom_sections = ghSync.custom_sections;
        if (!hotel.instagram_handle && ghSync.instagram_handle) hotel.instagram_handle = ghSync.instagram_handle;
        if (!hotel.website && ghSync.official_website) hotel.website = ghSync.official_website;
        if (!hotel.phone && ghSync.phone) hotel.phone = ghSync.phone;
        if (!hotel.cnpj && ghSync.cnpj) hotel.cnpj = ghSync.cnpj;
      }

      if (Array.isArray(canonicalRooms) && canonicalRooms.length > 0 && (!Array.isArray(hotel.room_categories) || hotel.room_categories.length === 0)) {
        hotel.room_categories = canonicalRooms.map((r: any) => ({
          id: r.id,
          name: r.name,
          description: r.description || "",
          capacity_adults: r.capacity_adults || 2,
          capacity_children: r.capacity_children || 0,
          max_guests: r.max_guests || 2,
          bedding: r.bedding || "",
          size_m2: r.size_m2 || 0,
          daily_rate_reference_cents: r.daily_rate_reference_cents || 0,
          amenities: Array.isArray(r.amenities) ? r.amenities : [],
          cover_photo_url: r.cover_photo_url || null,
          photos: Array.isArray(r.photos) ? r.photos : [],
        }));
      }

      if (Array.isArray(ghReviews)) {
        canonicalReviews = ghReviews;
      }
    }

    // Pacotes ativos da plataforma relacionados
    let relatedPackages: any[] = [];
    const hotelNamePattern = "%" + hotel.name.split(" ")[0] + "%";
    const { data: pkgs } = await db
      .from("products")
      .select("id, title, slug, price_cents, attributes, product_media(url, sort_order), store_id, stores(name, logo_url, slug)")
      .or("title.ilike." + hotelNamePattern + ",description.ilike." + hotelNamePattern)
      .limit(6);

    if (pkgs) {
      relatedPackages = pkgs.map((p: any) => {
        const sortedMedia = Array.isArray(p.product_media)
          ? [...p.product_media].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          : [];
        return {
          id: p.id,
          title: p.title,
          slug: p.slug,
          price_cents: p.price_cents,
          cover_image: sortedMedia[0]?.url || hotel.cover_photo_url || null,
          agency_name: (p.stores as any)?.name || "Agência Parceira",
          agency_slug: (p.stores as any)?.slug || "",
        };
      });
    }

    return {
      ...hotel,
      destination: hotel.destinations || null,
      media_items: mediaItems,
      reviews: canonicalReviews,
      related_packages: relatedPackages,
      is_verified_canonical: Boolean(hotel.global_hotel_id || hotel.badges?.includes("Verificado Oficial")),
    } as PublicHotelViewDTO;
  });

export interface PublicDestinationViewDTO extends DestinationDTO {
  hotels?: HotelBankDTO[];
  related_packages?: any[];
}

export const getPublicDestinationBySlug = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1) }))
  .handler(async ({ data: { slug } }): Promise<PublicDestinationViewDTO> => {
    const db = getServerClient();
    const cleanSlug = slug.trim().toLowerCase();

    // 1. Busca em destinations
    let destination: any = null;
    const { data: dbDest } = await db
      .from("destinations")
      .select("*")
      .or("slug.eq." + cleanSlug + ",name.ilike.%" + cleanSlug.replace(/-/g, " ") + "%")
      .limit(1)
      .maybeSingle();

    if (dbDest) {
      destination = dbDest;
    }

    // 2. Fallback em CANONICAL_DESTINATIONS
    if (!destination) {
      const staticDest = CANONICAL_DESTINATIONS.find(
        (d) =>
          d.id === cleanSlug ||
          d.name.toLowerCase().includes(cleanSlug.replace(/-/g, " ")) ||
          d.city.toLowerCase().includes(cleanSlug.replace(/-/g, " "))
      );
      if (staticDest) {
        destination = {
          id: staticDest.id,
          name: staticDest.name,
          city: staticDest.city,
          state: staticDest.state,
          country: staticDest.country,
          iata_gateway: staticDest.iata,
          best_season: staticDest.bestSeason,
          description: staticDest.description,
          cover_image_url: staticDest.coverImage,
          gallery_urls: staticDest.gallery || [],
          tags: staticDest.tags || [],
          highlights: staticDest.highlights || [],
          gastronomy_tip: staticDest.gastronomyTip,
          travel_tip: staticDest.travelTip,
          sections: staticDest.sections || [],
          attractions: staticDest.attractions || [],
          reviews: staticDest.reviews || [],
          is_active: true,
        };
      }
    }

    if (!destination) {
      throw new Error("Destino não encontrado para o identificador \"" + slug + "\".");
    }

    // Hotéis no destino
    const { data: hotelsInDest } = await db
      .from("hotels_bank")
      .select("*")
      .or("destination_id.eq." + (destination.id.length === 36 ? destination.id : "00000000-0000-0000-0000-000000000000") + ",city.ilike.%" + (destination.city || destination.name) + "%")
      .limit(12);

    return {
      ...destination,
      hotels: hotelsInDest || [],
      related_packages: [],
    } as PublicDestinationViewDTO;
  });

export interface RelatedTravelOfferCardDTO {
  id: string;
  source: "experience" | "classified";
  title: string;
  destination: string;
  subtitle?: string | null;
  image_url?: string | null;
  price_cents: number;
  href?: string | null;
  badge?: string | null;
}

export const getRelatedRealTravelOffersFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional().nullable(),
      destination: z.string().optional().nullable(),
      targetPriceCents: z.number().nonnegative().optional().nullable(),
      excludeTitle: z.string().optional().nullable(),
      limit: z.number().int().min(1).max(8).default(4),
    }),
  )
  .handler(async ({ data }): Promise<RelatedTravelOfferCardDTO[]> => {
    const db = getServerClient();
    const norm = (v?: string | null) =>
      String(v || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

    const targetDest = norm(data.destination);
    const excludeLower = norm(data.excludeTitle);
    const targetPrice = Number(data.targetPriceCents || 0);
    const candidates: Array<{ score: number; item: RelatedTravelOfferCardDTO }> = [];

    const scoreCandidate = (
      title: string,
      dest: string,
      priceCents: number,
      hasImage: boolean,
    ): number => {
      let score = hasImage ? 10 : 0;
      const tNorm = norm(title);
      const dNorm = norm(dest);
      if (targetDest && (dNorm.includes(targetDest) || targetDest.includes(dNorm) || tNorm.includes(targetDest))) {
        score += 50;
      }
      if (targetPrice > 0 && priceCents > 0) {
        const ratio = Math.abs(priceCents - targetPrice) / Math.max(priceCents, targetPrice);
        score += Math.max(0, Math.round((1 - ratio) * 40));
      }
      return score;
    };

    try {
      let expQuery = db
        .from("tourism_experiences")
        .select("id, title, destination, summary, cover_image_url, price_cents, slug, status, is_active, store_id")
        .eq("is_active", true)
        .limit(20);
      if (data.storeId) {
        expQuery = expQuery.eq("store_id", data.storeId);
      }
      const { data: expRows } = await expQuery;
      for (const row of expRows || []) {
        const title = String((row as any).title || "").trim();
        if (!title || (excludeLower && norm(title) === excludeLower)) continue;
        const dest = String((row as any).destination || "").trim();
        const priceCents = Number((row as any).price_cents || 0);
        const img = (row as any).cover_image_url ? String((row as any).cover_image_url) : null;
        candidates.push({
          score: scoreCandidate(title, dest, priceCents, Boolean(img)),
          item: {
            id: `exp-${(row as any).id}`,
            source: "experience",
            title,
            destination: dest || "Experiência",
            subtitle: (row as any).summary ? String((row as any).summary).slice(0, 120) : null,
            image_url: img,
            price_cents: priceCents,
            href: (row as any).slug ? `/experiencias/${(row as any).slug}` : null,
            badge: "Roteiro & Experiência",
          },
        });
      }
    } catch {
      // Tabela opcional ou consulta tolerada defensivamente
    }

    try {
      let clsQuery = db
        .from("classifieds")
        .select("id, title, city, state, description, cover_image_url, images, price_cents, slug, status, niche_id, store_id")
        .eq("niche_id", "tourism")
        .eq("status", "active")
        .limit(20);
      if (data.storeId) {
        clsQuery = clsQuery.eq("store_id", data.storeId);
      }
      const { data: clsRows } = await clsQuery;
      for (const row of clsRows || []) {
        const title = String((row as any).title || "").trim();
        if (!title || (excludeLower && norm(title) === excludeLower)) continue;
        const dest = [
          (row as any).city ? String((row as any).city).trim() : "",
          (row as any).state ? String((row as any).state).trim() : "",
        ].filter(Boolean).join(" - ");
        const priceCents = Number((row as any).price_cents || 0);
        const firstImg = Array.isArray((row as any).images) && (row as any).images[0]
          ? String((row as any).images[0])
          : null;
        const img = (row as any).cover_image_url ? String((row as any).cover_image_url) : firstImg;
        candidates.push({
          score: scoreCandidate(title, dest, priceCents, Boolean(img)),
          item: {
            id: `cls-${(row as any).id}`,
            source: "classified",
            title,
            destination: dest || "Pacote de Viagem",
            subtitle: (row as any).description ? String((row as any).description).slice(0, 120) : null,
            image_url: img,
            price_cents: priceCents,
            href: `/classificados/${(row as any).slug || (row as any).id}`,
            badge: "Pacote do Catálogo",
          },
        });
      }
    } catch {
      // Consulta tolerada defensivamente
    }

    return candidates
      .sort((a, b) => b.score - a.score)
      .slice(0, data.limit)
      .map((c) => c.item);
  });
