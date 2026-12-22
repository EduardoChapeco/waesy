/**
 * hotel-canonical-resolver.server.ts
 * Resolução canônica anti-duplicação de hotéis, quartos, fontes e validação oficial por CNPJ.
 */

import { fetchBrasilApiCnpj } from "@/lib/mining/cnpj-enrichment.engine";
import { normalizeHotelName, slugifyHotelName } from "@/lib/data/hotels-resorts-catalog";

export { slugifyHotelName };

export type HotelSourceType =
  | "official_site"
  | "zarpo"
  | "booking"
  | "tripadvisor"
  | "google_places"
  | "instagram"
  | "brasilapi_cnpj"
  | "operator";

export interface CanonicalHotelMatch {
  global_hotel_id: string | null;
  hotels_bank_id: string | null;
  canonical_slug: string | null;
  hotel_name: string;
  match_reason: string;
  similarity_score: number;
}

export function normalizeCanonicalKey(raw: string | null | undefined): string {
  if (!raw) return "";
  return normalizeHotelName(raw)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafeExternalHttpsMediaUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export async function mirrorExternalImageToStorage(
  supabase: any,
  imageUrl: string | null | undefined,
  folderPrefix: string,
): Promise<string | null> {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  const trimmed = imageUrl.trim();
  if (!trimmed) return null;
  if (!isSafeExternalHttpsMediaUrl(trimmed)) return null;
  // Evita re-upload se já estiver no Supabase Storage do projeto
  if (trimmed.includes(".supabase.co/storage/")) return trimmed;

  const MAX_BYTES = 8 * 1024 * 1024;
  try {
    const res = await fetch(trimmed, {
      headers: { "User-Agent": "WaesyMediaMirror/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (res.status >= 300 && res.status < 400) return null;
    if (!res.ok) return null;

    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/") || contentType === "image/svg+xml") return null;

    const declaredLength = Number(res.headers.get("content-length") || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) return null;

    // Leitura incremental com teto de bytes antes de acumular na memória
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength > MAX_BYTES) return null;
      chunks.push(buf);
      totalBytes = buf.byteLength;
    }
    if (totalBytes === 0) return null;

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const digest = await crypto.subtle.digest("SHA-256", merged);
    const contentHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 24);
    const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    const fileName = `${folderPrefix}/${contentHash}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("cms-media")
      .upload(fileName, merged, { contentType, upsert: true });

    if (uploadErr) return null;

    const { data: pub } = supabase.storage.from("cms-media").getPublicUrl(fileName);
    return pub?.publicUrl || null;
  } catch {
    return null;
  }
}

export function detectHotelSourceType(url: string | null | undefined): HotelSourceType {
  if (!url) return "official_site";
  const lower = url.toLowerCase();
  if (lower.includes("zarpo.com")) return "zarpo";
  if (lower.includes("booking.com")) return "booking";
  if (lower.includes("tripadvisor.")) return "tripadvisor";
  if (lower.includes("instagram.com")) return "instagram";
  if (lower.includes("google.com/maps") || lower.includes("maps.app.goo.gl")) return "google_places";
  return "official_site";
}

export function cleanCnpjDigits(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "");
}

export async function enrichHotelCnpjOfficial(rawCnpj: string | null | undefined) {
  const digits = cleanCnpjDigits(rawCnpj);
  if (digits.length !== 14) return null;
  try {
    const data = await fetchBrasilApiCnpj(digits);
    if (!data) return null;
    const addressParts = [
      data.endereco?.logradouro,
      data.endereco?.numero,
      data.endereco?.bairro,
    ].filter(Boolean);
    return {
      cnpj: digits,
      razao_social: data.razao_social || null,
      nome_fantasia: data.nome_fantasia || null,
      address: addressParts.length > 0 ? addressParts.join(", ") : null,
      city: data.endereco?.municipio || null,
      state: data.endereco?.uf || null,
      phone: data.telefones?.[0] || null,
      email: data.email || null,
      cnae: data.cnae_principal?.codigo || null,
      data_quality_score: data.dataQualityScore || 90,
    };
  } catch {
    return null;
  }
}

export async function resolveCanonicalHotel(
  supabase: any,
  params: {
    name?: string | null;
    city?: string | null;
    cnpj?: string | null;
    googlePlaceId?: string | null;
    storeId?: string | null;
  },
): Promise<CanonicalHotelMatch | null> {
  const cleanName = params.name?.trim() || "";
  const cleanCity = params.city?.trim() || null;
  const cnpj = cleanCnpjDigits(params.cnpj);
  const placeId = params.googlePlaceId?.trim() || null;

  if (!cleanName && cnpj.length !== 14 && !placeId) return null;

  // 1. Tenta RPC canônica (pg_trgm + alias + CNPJ + place_id)
  try {
    const { data: rpcRows, error: rpcErr } = await supabase.rpc("resolve_canonical_hotel", {
      p_name: cleanName,
      p_city: cleanCity,
      p_cnpj: cnpj.length === 14 ? cnpj : null,
      p_place_id: placeId,
    });
    if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
      const top = rpcRows[0];
      let bankId: string | null = null;
      if (params.storeId && top.global_hotel_id) {
        const { data: bankRow } = await supabase
          .from("hotels_bank")
          .select("id")
          .eq("store_id", params.storeId)
          .eq("global_hotel_id", top.global_hotel_id)
          .limit(1)
          .maybeSingle();
        bankId = bankRow?.id || null;
      }
      return {
        global_hotel_id: top.global_hotel_id,
        hotels_bank_id: bankId,
        canonical_slug: top.canonical_slug,
        hotel_name: top.hotel_name,
        match_reason: top.match_reason || "rpc",
        similarity_score: Number(top.similarity_score || 1),
      };
    }
  } catch {
    // Fallback para query direta caso RPC não esteja disponível
  }

  // 2. Fallback direto em global_hotels e hotel_aliases
  const norm = normalizeCanonicalKey(cleanName);
  if (norm.length >= 3) {
    const { data: aliasHit } = await supabase
      .from("hotel_aliases")
      .select("global_hotel_id, global_hotels(id, name, canonical_slug)")
      .eq("normalized_alias", norm)
      .limit(1)
      .maybeSingle();

    if (aliasHit?.global_hotels) {
      const gh = aliasHit.global_hotels as any;
      return {
        global_hotel_id: gh.id,
        hotels_bank_id: null,
        canonical_slug: gh.canonical_slug,
        hotel_name: gh.name,
        match_reason: "alias_fallback",
        similarity_score: 1,
      };
    }

    const { data: globalHit } = await supabase
      .from("global_hotels")
      .select("id, name, canonical_slug")
      .ilike("name", `%${cleanName}%`)
      .limit(1)
      .maybeSingle();

    if (globalHit) {
      return {
        global_hotel_id: globalHit.id,
        hotels_bank_id: null,
        canonical_slug: globalHit.canonical_slug,
        hotel_name: globalHit.name,
        match_reason: "global_ilike",
        similarity_score: 0.85,
      };
    }
  }

  // 3. Fallback em hotels_bank (tenant)
  if (cleanName.length >= 3) {
    let q = supabase
      .from("hotels_bank")
      .select("id, name, global_hotel_id")
      .ilike("name", `%${cleanName}%`)
      .limit(1);
    if (params.storeId) q = q.eq("store_id", params.storeId);
    const { data: bankHit } = await q.maybeSingle();
    if (bankHit) {
      let canonicalSlug: string | null = null;
      if (bankHit.global_hotel_id) {
        const { data: ghSlug } = await supabase
          .from("global_hotels")
          .select("canonical_slug")
          .eq("id", bankHit.global_hotel_id)
          .maybeSingle();
        canonicalSlug = ghSlug?.canonical_slug || null;
      }
      return {
        global_hotel_id: bankHit.global_hotel_id || null,
        hotels_bank_id: bankHit.id,
        canonical_slug: canonicalSlug || slugifyHotelName(bankHit.name),
        hotel_name: bankHit.name,
        match_reason: "hotels_bank_ilike",
        similarity_score: 0.8,
      };
    }
  }

  return null;
}

export function matchQuotedRoom<T extends { id?: string; name: string; normalized_name?: string }>(
  roomQuery: string | null | undefined,
  rooms: T[],
): T | null {
  if (!roomQuery || !Array.isArray(rooms) || rooms.length === 0) return null;
  const qNorm = normalizeCanonicalKey(roomQuery);
  if (!qNorm) return null;

  // 1) Exato
  const exact = rooms.find((r) => normalizeCanonicalKey(r.normalized_name || r.name) === qNorm);
  if (exact) return exact;

  // 2) Contém / Contido
  const partial = rooms.find((r) => {
    const rNorm = normalizeCanonicalKey(r.normalized_name || r.name);
    return rNorm.includes(qNorm) || qNorm.includes(rNorm);
  });
  if (partial) return partial;

  // 3) Sobreposição de tokens relevantes (>= 50%)
  const qTokens = qNorm.split(" ").filter((t) => t.length >= 3);
  if (qTokens.length === 0) return null;

  let best: T | null = null;
  let bestScore = 0;
  for (const r of rooms) {
    const rTokens = normalizeCanonicalKey(r.normalized_name || r.name)
      .split(" ")
      .filter((t) => t.length >= 3);
    if (rTokens.length === 0) continue;
    const hits = qTokens.filter((t) => rTokens.includes(t)).length;
    const score = hits / Math.max(qTokens.length, rTokens.length);
    if (score > bestScore && score >= 0.4) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

export async function upsertCanonicalHotelAndRooms(
  supabase: any,
  params: {
    name: string;
    city: string;
    state?: string | null;
    country?: string | null;
    address?: string | null;
    stars?: number | null;
    cnpj?: string | null;
    razao_social?: string | null;
    google_place_id?: string | null;
    instagram_handle?: string | null;
    official_website?: string | null;
    phone?: string | null;
    description?: string | null;
    cover_photo_url?: string | null;
    why_choose?: string[];
    highlights?: any[];
    operating_hours?: Record<string, any>;
    policies?: Record<string, any>;
    structure?: Record<string, any>;
    amenities?: string[];
    room_categories?: Array<{
      id?: string;
      name: string;
      description?: string;
      capacity_adults?: number;
      capacity_children?: number;
      max_guests?: number;
      bedding?: string;
      size_m2?: number;
      daily_rate_reference_cents?: number;
      amenities?: string[];
      cover_photo_url?: string | null;
      photos?: string[];
    }>;
    reviews?: Array<{
      source: string;
      external_review_id?: string | null;
      author_name?: string | null;
      rating: number;
      comment: string;
    }>;
    sourceUrl?: string | null;
    sourceType?: HotelSourceType;
    profileId?: string | null;
  },
): Promise<{ global_hotel_id: string; canonical_slug: string } | null> {
  const existing = await resolveCanonicalHotel(supabase, {
    name: params.name,
    city: params.city,
    cnpj: params.cnpj,
    googlePlaceId: params.google_place_id,
  });

  const normalizedName = normalizeCanonicalKey(params.name);
  const cnpjClean = cleanCnpjDigits(params.cnpj);
  let globalHotelId = existing?.global_hotel_id || null;
  let canonicalSlug = existing?.canonical_slug || slugifyHotelName(`${params.name}-${params.city}`);

  if (globalHotelId) {
    const { data: currentRow } = await supabase
      .from("global_hotels")
      .select("id, is_locked_by_editor")
      .eq("id", globalHotelId)
      .maybeSingle();

    if (currentRow && !currentRow.is_locked_by_editor) {
      await supabase
        .from("global_hotels")
        .update({
          address: params.address || undefined,
          stars: params.stars || undefined,
          cnpj: cnpjClean.length === 14 ? cnpjClean : undefined,
          razao_social: params.razao_social || undefined,
          google_place_id: params.google_place_id || undefined,
          instagram_handle: params.instagram_handle || undefined,
          official_website: params.official_website || undefined,
          phone: params.phone || undefined,
          description: params.description || undefined,
          cover_photo_url: params.cover_photo_url || undefined,
          why_choose: params.why_choose?.length ? params.why_choose : undefined,
          highlights: params.highlights?.length ? params.highlights : undefined,
          operating_hours: params.operating_hours && Object.keys(params.operating_hours).length ? params.operating_hours : undefined,
          policies: params.policies && Object.keys(params.policies).length ? params.policies : undefined,
          structure: params.structure && Object.keys(params.structure).length ? params.structure : undefined,
          amenities: params.amenities?.length ? params.amenities : undefined,
          last_enriched_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", globalHotelId);
    }
  } else {
    const { data: inserted, error } = await supabase
      .from("global_hotels")
      .insert({
        name: params.name.trim(),
        canonical_slug: canonicalSlug,
        normalized_name: normalizedName,
        city: params.city.trim(),
        state: params.state?.trim() || null,
        country: params.country?.trim() || "Brasil",
        address: params.address || null,
        stars: params.stars || 4,
        cnpj: cnpjClean.length === 14 ? cnpjClean : null,
        razao_social: params.razao_social || null,
        google_place_id: params.google_place_id || null,
        instagram_handle: params.instagram_handle || null,
        official_website: params.official_website || null,
        phone: params.phone || null,
        description: params.description || null,
        cover_photo_url: params.cover_photo_url || null,
        why_choose: params.why_choose || [],
        highlights: params.highlights || [],
        operating_hours: params.operating_hours || {},
        policies: params.policies || {},
        structure: params.structure || {},
        amenities: params.amenities || [],
        verified_by_master: false,
        created_by_profile_id: params.profileId || null,
        last_enriched_at: new Date().toISOString(),
      })
      .select("id, canonical_slug")
      .single();

    if (error || !inserted) return null;
    globalHotelId = inserted.id;
    canonicalSlug = inserted.canonical_slug;
  }

  if (!globalHotelId) return null;

  // Registra alias para evitar futura duplicação por variação de nome
  if (normalizedName.length >= 3) {
    await supabase
      .from("hotel_aliases")
      .upsert(
        {
          global_hotel_id: globalHotelId,
          alias: params.name.trim(),
          normalized_alias: normalizedName,
          source: params.sourceType || "miner",
        },
        { onConflict: "normalized_alias", ignoreDuplicates: true },
      );
  }

  // Registra fonte externa
  if (params.sourceUrl) {
    await supabase
      .from("hotel_sources")
      .upsert(
        {
          global_hotel_id: globalHotelId,
          source_type: params.sourceType || detectHotelSourceType(params.sourceUrl),
          source_url: params.sourceUrl,
          last_synced_at: new Date().toISOString(),
          sync_status: "synced",
        },
        { onConflict: "global_hotel_id,source_type,source_url" },
      );
  }

  // Upsert de quartos sem sobrescrever quartos travados por edição manual
  if (Array.isArray(params.room_categories) && params.room_categories.length > 0) {
    for (let i = 0; i < params.room_categories.length; i++) {
      const room = params.room_categories[i];
      const roomNorm = normalizeCanonicalKey(room.name);
      if (!roomNorm) continue;

      const { data: existingRoom } = await supabase
        .from("hotel_rooms")
        .select("id, is_locked_by_editor")
        .eq("global_hotel_id", globalHotelId)
        .eq("normalized_name", roomNorm)
        .maybeSingle();

      if (existingRoom?.is_locked_by_editor) continue;

      await supabase.from("hotel_rooms").upsert(
        {
          global_hotel_id: globalHotelId,
          name: room.name.trim(),
          normalized_name: roomNorm,
          canonical_slug: slugifyHotelName(room.name),
          description: room.description || null,
          size_m2: room.size_m2 && room.size_m2 > 0 ? room.size_m2 : null,
          bedding: room.bedding || null,
          capacity_adults: room.capacity_adults || 2,
          capacity_children: room.capacity_children ?? 0,
          max_guests: room.max_guests || (room.capacity_adults || 2),
          amenities: room.amenities || [],
          photos: room.photos || [],
          cover_photo_url: room.cover_photo_url || room.photos?.[0] || null,
          daily_rate_reference_cents: room.daily_rate_reference_cents || 0,
          source: "scraped",
          display_order: i,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "global_hotel_id,normalized_name" },
      );
    }
  }

  // Upsert de reviews externas deduplicadas
  if (Array.isArray(params.reviews) && params.reviews.length > 0) {
    for (const rev of params.reviews) {
      if (!rev.comment?.trim()) continue;
      const extId =
        rev.external_review_id ||
        `${rev.source}:${normalizeCanonicalKey(rev.author_name || "anon")}:${rev.comment.slice(0, 32)}`;
      await supabase.from("hotel_reviews").upsert(
        {
          global_hotel_id: globalHotelId,
          source: rev.source,
          external_review_id: extId,
          author_name: rev.author_name || "Hóspede Verificado",
          hotel_rating: Math.min(5, Math.max(0, Number(rev.rating || 5))),
          comment: rev.comment.trim(),
          classifier_status: "classified",
        },
        { onConflict: "global_hotel_id,source,external_review_id", ignoreDuplicates: true },
      );
    }
  }

  return { global_hotel_id: globalHotelId, canonical_slug: canonicalSlug };
}
