/**
 * user-itinerary.functions.ts
 * Engine do Roteiro Vivo do Viajante (Instância Privada e Editável Dia a Dia).
 * Nunca modifica ou apaga entidades globais de canonical_places:
 * ocultar/remover aplica soft-hide (status = 'hidden') apenas na instância do viajante.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { enforceRateLimit } from "@/lib/rate-limiter";
import {
  estimateLegBetweenPlaces,
  hydrateVisualPlaceDto,
  PlaceTimeSlotSchema,
  type HydratedCanonicalPlaceDTO,
  type PlaceTimeSlot,
} from "@/lib/ai/genui-travel-schema";
import {
  deepResearchPlacesForDestination,
  resolveCanonicalPlace,
} from "@/services/canonical-places.functions";

export interface UserItineraryItemDTO {
  id: string;
  itinerary_id: string;
  day_id: string | null;
  place_id: string;
  time_slot: PlaceTimeSlot;
  sort_order: number;
  status: "active" | "hidden" | "completed";
  origin: "canonical_template" | "user_added" | "ai_suggested";
  locked: boolean;
  custom_duration_minutes: number | null;
  user_notes: string | null;
  travel_from_previous: {
    mode?: "walk" | "drive" | "boat" | "unavailable";
    distance_km?: number | null;
    duration_min?: number | null;
    label?: string;
  };
  place: HydratedCanonicalPlaceDTO | null;
}

export interface UserItineraryDayDTO {
  id: string;
  itinerary_id: string;
  day_number: number;
  date_value: string | null;
  title: string | null;
  circuit_theme: string | null;
  notes: string | null;
}

export interface UserItineraryDTO {
  id: string;
  user_id: string | null;
  tenant_id: string | null;
  tourism_trip_id: string | null;
  destination_place_id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  revision: number;
  days: UserItineraryDayDTO[];
  items: UserItineraryItemDTO[];
}

async function assertItineraryWriteAccess(
  db: any,
  itineraryId: string,
): Promise<{ ok: boolean; itinerary: any }> {
  const identity = await getServerIdentity().catch(() => null);
  if (!identity?.id) {
    throw new Error("AUTH_REQUIRED: Faça login para editar seu roteiro pessoal.");
  }

  const { data: itin } = await db
    .from("user_itineraries")
    .select("*")
    .eq("id", itineraryId)
    .maybeSingle();

  if (!itin) {
    throw new Error("Roteiro não encontrado.");
  }

  if (itin.user_id && itin.user_id === identity.id) {
    return { ok: true, itinerary: itin };
  }

  const { data: profile } = await db
    .from("profiles")
    .select("role")
    .eq("id", identity.id)
    .maybeSingle();
  if (
    profile?.role &&
    ["master", "admin", "platform_admin", "superadmin"].includes(profile.role)
  ) {
    return { ok: true, itinerary: itin };
  }

  if (itin.tenant_id) {
    const { data: wm } = await db
      .from("workspace_members")
      .select("role")
      .eq("store_id", itin.tenant_id)
      .eq("profile_id", identity.id)
      .maybeSingle();
    if (wm && ["owner", "admin", "manager", "staff"].includes(wm.role)) {
      return { ok: true, itinerary: itin };
    }
  }

  throw new Error("FORBIDDEN: Sem permissão para editar este roteiro.");
}

async function loadFullUserItinerary(
  db: any,
  itineraryId: string,
): Promise<UserItineraryDTO | null> {
  const { data: itin } = await db
    .from("user_itineraries")
    .select("*")
    .eq("id", itineraryId)
    .maybeSingle();
  if (!itin) return null;

  const [daysRes, itemsRes] = await Promise.all([
    db
      .from("user_itinerary_days")
      .select("*")
      .eq("itinerary_id", itineraryId)
      .order("day_number", { ascending: true }),
    db
      .from("user_itinerary_items")
      .select("*")
      .eq("itinerary_id", itineraryId)
      .order("sort_order", { ascending: true }),
  ]);

  const rawItems = itemsRes.data || [];
  const placeIds = Array.from(new Set(rawItems.map((i: any) => i.place_id).filter(Boolean)));
  const placeMap = new Map<string, HydratedCanonicalPlaceDTO>();

  if (placeIds.length > 0) {
    const { data: placeRows } = await db
      .from("canonical_places")
      .select("*")
      .in("id", placeIds);
    for (const r of placeRows || []) {
      const dto = hydrateVisualPlaceDto(r);
      placeMap.set(dto.id, dto);
    }
  }

  return {
    id: itin.id,
    user_id: itin.user_id,
    tenant_id: itin.tenant_id,
    tourism_trip_id: itin.tourism_trip_id,
    destination_place_id: itin.destination_place_id,
    title: itin.title,
    start_date: itin.start_date,
    end_date: itin.end_date,
    revision: Number(itin.revision || 1),
    days: (daysRes.data || []) as UserItineraryDayDTO[],
    items: rawItems.map((item: any) => ({
      ...item,
      travel_from_previous: item.travel_from_previous || {},
      place: placeMap.get(item.place_id) || null,
    })),
  };
}

/**
 * Recalcula distâncias e tempos apenas para os itens ativos do dia informado.
 */
async function recalculateDayTravelLegs(
  db: any,
  itineraryId: string,
  dayId: string | null,
): Promise<void> {
  if (!dayId) return;
  const { data: items } = await db
    .from("user_itinerary_items")
    .select("id, place_id, sort_order")
    .eq("itinerary_id", itineraryId)
    .eq("day_id", dayId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  if (!items || items.length === 0) return;

  const placeIds = Array.from(new Set(items.map((i: any) => i.place_id)));
  const { data: placeRows } = await db
    .from("canonical_places")
    .select("id, name, entity_type, latitude, longitude")
    .in("id", placeIds);

  const byId = new Map<string, any>();
  for (const r of placeRows || []) byId.set(r.id, r);

  for (let i = 0; i < items.length; i++) {
    if (i === 0) {
      await db
        .from("user_itinerary_items")
        .update({ travel_from_previous: {} })
        .eq("id", items[i].id);
    } else {
      const prevPlace = byId.get(items[i - 1].place_id);
      const currPlace = byId.get(items[i].place_id);
      const leg = prevPlace && currPlace ? estimateLegBetweenPlaces(prevPlace, currPlace) : {};
      await db
        .from("user_itinerary_items")
        .update({ travel_from_previous: leg })
        .eq("id", items[i].id);
    }
  }
}

async function assertDayBelongsToItinerary(
  db: any,
  itineraryId: string,
  dayId: string | null | undefined,
): Promise<void> {
  if (!dayId) return;
  const { data: dayRow } = await db
    .from("user_itinerary_days")
    .select("id")
    .eq("id", dayId)
    .eq("itinerary_id", itineraryId)
    .maybeSingle();
  if (!dayRow) {
    throw new Error("FORBIDDEN: O dia informado não pertence a este roteiro.");
  }
}

async function incrementPlaceAddedCount(db: any, placeId: string, delta: number): Promise<void> {
  try {
    const { data: row } = await db
      .from("canonical_places")
      .select("times_added_count")
      .eq("id", placeId)
      .maybeSingle();
    if (!row) return;
    const next = Math.max(0, Number(row.times_added_count || 0) + delta);
    await db
      .from("canonical_places")
      .update({ times_added_count: next })
      .eq("id", placeId);
  } catch {
    // Telemetria de popularidade não bloqueia o salvamento do roteiro
  }
}

export const getOrInitUserItineraryFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      destinationName: z.string().min(2).max(120),
      tourismTripId: z.string().uuid().optional().nullable(),
      storeId: z.string().uuid().optional().nullable(),
      startDate: z.string().max(20).optional().nullable(),
      endDate: z.string().max(20).optional().nullable(),
      suggestedDays: z.number().int().min(1).max(14).default(3),
      seedPlaceIds: z.array(z.string().uuid()).max(30).optional(),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("AUTH_REQUIRED: Faça login para personalizar e salvar seu roteiro dia a dia.");
    }
    const db = getServerClient();

    // Anti-IDOR: validar membership quando storeId for informado
    let verifiedTenantId: string | null = null;
    const { data: profileRow } = await db
      .from("profiles")
      .select("role, email")
      .eq("id", identity.id)
      .maybeSingle();
    const isGlobalAdmin = Boolean(
      profileRow?.role &&
        ["master", "admin", "platform_admin", "superadmin"].includes(profileRow.role),
    );

    if (data.storeId) {
      if (isGlobalAdmin) {
        verifiedTenantId = data.storeId;
      } else {
        const { data: wm } = await db
          .from("workspace_members")
          .select("role")
          .eq("store_id", data.storeId)
          .eq("profile_id", identity.id)
          .maybeSingle();
        if (wm && ["owner", "admin", "manager", "staff"].includes(wm.role)) {
          verifiedTenantId = data.storeId;
        }
      }
    }

    // Anti-IDOR: validar acesso real à viagem quando tourismTripId for informado
    if (data.tourismTripId) {
      const { data: tripRow } = await db
        .from("tourism_trips")
        .select("id, store_id, customer_id, client_email")
        .eq("id", data.tourismTripId)
        .maybeSingle();
      if (!tripRow) {
        throw new Error("Viagem não encontrada.");
      }

      const isTripStaff =
        isGlobalAdmin ||
        (Boolean(tripRow.store_id) &&
          verifiedTenantId === tripRow.store_id);
      let isTripOwner = tripRow.customer_id === identity.id;
      const userEmail = String(profileRow?.email || identity.email || "").trim().toLowerCase();
      if (
        !isTripStaff &&
        !isTripOwner &&
        userEmail &&
        String(tripRow.client_email || "").trim().toLowerCase() === userEmail
      ) {
        isTripOwner = true;
      }
      if (!isTripStaff && !isTripOwner && userEmail) {
        const { data: paxRows } = await db
          .from("trip_passengers")
          .select("email")
          .eq("trip_id", tripRow.id)
          .limit(50);
        isTripOwner = (paxRows || []).some(
          (p: any) => String(p.email || "").trim().toLowerCase() === userEmail,
        );
      }

      if (!isTripStaff && !isTripOwner) {
        throw new Error("FORBIDDEN: Sem permissão para vincular roteiro a esta viagem.");
      }
      if (!verifiedTenantId && tripRow.store_id) {
        verifiedTenantId = tripRow.store_id;
      }
    }

    // Se já existe roteiro para esta viagem/usuário, retorna imediatamente
    if (data.tourismTripId) {
      const { data: existing } = await db
        .from("user_itineraries")
        .select("id")
        .eq("tourism_trip_id", data.tourismTripId)
        .eq("user_id", identity.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existing?.id) {
        const loaded = await loadFullUserItinerary(db, existing.id);
        if (loaded) return loaded;
      }
    }

    const destRes = await resolveCanonicalPlace(db, {
      name: data.destinationName,
      entityType: "city",
      cityName: data.destinationName,
      allowCreate: true,
      sourceType: "internal_catalog",
      sourceDomain: "waesy.internal",
    });
    if (!destRes.place) {
      throw new Error("Não foi possível resolver o destino canônico.");
    }

    const { data: created, error } = await db
      .from("user_itineraries")
      .insert({
        user_id: identity.id,
        tenant_id: verifiedTenantId,
        tourism_trip_id: data.tourismTripId || null,
        destination_place_id: destRes.place.id,
        title: `Meu Roteiro — ${destRes.place.name}`,
        start_date: data.startDate || null,
        end_date: data.endDate || null,
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new Error(`Erro ao criar roteiro pessoal: ${error?.message || "desconhecido"}`);
    }

    // Cria os dias iniciais
    const dayRows = Array.from({ length: data.suggestedDays }, (_, idx) => {
      let dateVal: string | null = null;
      if (data.startDate && /^\d{4}-\d{2}-\d{2}$/.test(data.startDate)) {
        const dt = new Date(`${data.startDate}T12:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() + idx);
        dateVal = dt.toISOString().slice(0, 10);
      }
      return {
        itinerary_id: created.id,
        day_number: idx + 1,
        date_value: dateVal,
        title: `Dia ${idx + 1}`,
      };
    });

    const { data: insertedDays } = await db
      .from("user_itinerary_days")
      .insert(dayRows)
      .select("id, day_number")
      .order("day_number", { ascending: true });

    // Clona referências leves (apenas place_id) para os dias iniciais
    const seedIds = data.seedPlaceIds || [];
    if (seedIds.length > 0 && insertedDays && insertedDays.length > 0) {
      const slotCycle: PlaceTimeSlot[] = ["morning", "afternoon", "sunset"];
      const itemInserts = seedIds.map((placeId, idx) => {
        const dayIdx = Math.min(
          insertedDays.length - 1,
          Math.floor(idx / 3),
        );
        return {
          itinerary_id: created.id,
          day_id: insertedDays[dayIdx].id,
          place_id: placeId,
          time_slot: slotCycle[idx % slotCycle.length],
          sort_order: (idx % 3) + 1,
          status: "active",
          origin: "canonical_template",
        };
      });
      await db.from("user_itinerary_items").insert(itemInserts);
      for (const d of insertedDays) {
        await recalculateDayTravelLegs(db, created.id, d.id);
      }
    }

    const full = await loadFullUserItinerary(db, created.id);
    if (!full) throw new Error("Falha ao carregar roteiro recém-criado.");
    return full;
  });

export const addItemToUserItineraryFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      placeId: z.string().uuid(),
      dayId: z.string().uuid().optional().nullable(),
      timeSlot: PlaceTimeSlotSchema.default("anytime"),
      origin: z.enum(["canonical_template", "user_added", "ai_suggested"]).default("user_added"),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO | null> => {
    const db = getServerClient();
    await assertItineraryWriteAccess(db, data.itineraryId);
    await assertDayBelongsToItinerary(db, data.itineraryId, data.dayId);

    const { data: placeRow } = await db
      .from("canonical_places")
      .select("id")
      .eq("id", data.placeId)
      .neq("status", "retired")
      .maybeSingle();
    if (!placeRow) {
      throw new Error("Local canônico não encontrado ou indisponível.");
    }

    const { data: existing } = await db
      .from("user_itinerary_items")
      .select("id, status")
      .eq("itinerary_id", data.itineraryId)
      .eq("place_id", data.placeId)
      .limit(1)
      .maybeSingle();

    if (existing) {
      await db
        .from("user_itinerary_items")
        .update({
          day_id: data.dayId ?? null,
          time_slot: data.timeSlot,
          status: "active",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
      if (existing.status === "hidden") {
        await incrementPlaceAddedCount(db, data.placeId, 1);
      }
    } else {
      let countQuery = db
        .from("user_itinerary_items")
        .select("id", { count: "exact", head: true })
        .eq("itinerary_id", data.itineraryId);
      countQuery = data.dayId ? countQuery.eq("day_id", data.dayId) : countQuery.is("day_id", null);
      const { count } = await countQuery;

      await db.from("user_itinerary_items").insert({
        itinerary_id: data.itineraryId,
        day_id: data.dayId ?? null,
        place_id: data.placeId,
        time_slot: data.timeSlot,
        sort_order: Number(count || 0) + 1,
        status: "active",
        origin: data.origin,
      });
      await incrementPlaceAddedCount(db, data.placeId, 1);
    }

    await recalculateDayTravelLegs(db, data.itineraryId, data.dayId ?? null);
    return loadFullUserItinerary(db, data.itineraryId);
  });

export const moveUserItineraryItemFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      itemId: z.string().uuid(),
      targetDayId: z.string().uuid().nullable(),
      targetTimeSlot: PlaceTimeSlotSchema.optional(),
      targetSortOrder: z.number().int().min(0).max(500).optional(),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO | null> => {
    const db = getServerClient();
    await assertItineraryWriteAccess(db, data.itineraryId);
    await assertDayBelongsToItinerary(db, data.itineraryId, data.targetDayId);

    const { data: current } = await db
      .from("user_itinerary_items")
      .select("day_id, time_slot, sort_order")
      .eq("id", data.itemId)
      .eq("itinerary_id", data.itineraryId)
      .maybeSingle();

    if (!current) throw new Error("Parada não encontrada neste roteiro.");

    await db
      .from("user_itinerary_items")
      .update({
        day_id: data.targetDayId,
        time_slot: data.targetTimeSlot ?? current.time_slot,
        sort_order: data.targetSortOrder ?? current.sort_order,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.itemId);

    if (current.day_id && current.day_id !== data.targetDayId) {
      await recalculateDayTravelLegs(db, data.itineraryId, current.day_id);
    }
    await recalculateDayTravelLegs(db, data.itineraryId, data.targetDayId);
    return loadFullUserItinerary(db, data.itineraryId);
  });

export const setUserItineraryItemStatusFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      itemId: z.string().uuid(),
      status: z.enum(["active", "hidden", "completed"]),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO | null> => {
    const db = getServerClient();
    await assertItineraryWriteAccess(db, data.itineraryId);

    const { data: updated } = await db
      .from("user_itinerary_items")
      .update({
        status: data.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.itemId)
      .eq("itinerary_id", data.itineraryId)
      .select("day_id")
      .maybeSingle();

    if (updated?.day_id) {
      await recalculateDayTravelLegs(db, data.itineraryId, updated.day_id);
    }
    return loadFullUserItinerary(db, data.itineraryId);
  });

export const updateUserItineraryItemFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      itemId: z.string().uuid(),
      locked: z.boolean().optional(),
      customDurationMinutes: z.number().int().min(5).max(1440).nullable().optional(),
      userNotes: z.string().max(600).nullable().optional(),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO | null> => {
    const db = getServerClient();
    await assertItineraryWriteAccess(db, data.itineraryId);

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof data.locked === "boolean") patch.locked = data.locked;
    if (data.customDurationMinutes !== undefined) {
      patch.custom_duration_minutes = data.customDurationMinutes;
    }
    if (data.userNotes !== undefined) patch.user_notes = data.userNotes;

    await db
      .from("user_itinerary_items")
      .update(patch)
      .eq("id", data.itemId)
      .eq("itinerary_id", data.itineraryId);

    return loadFullUserItinerary(db, data.itineraryId);
  });

export const addUserItineraryDayFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      title: z.string().max(120).optional(),
    }),
  )
  .handler(async ({ data }): Promise<UserItineraryDTO | null> => {
    const db = getServerClient();
    const { itinerary } = await assertItineraryWriteAccess(db, data.itineraryId);

    const { data: days } = await db
      .from("user_itinerary_days")
      .select("day_number")
      .eq("itinerary_id", data.itineraryId)
      .order("day_number", { ascending: false })
      .limit(1);

    const nextNum = Number(days?.[0]?.day_number || 0) + 1;
    let dateVal: string | null = null;
    if (itinerary.start_date && /^\d{4}-\d{2}-\d{2}$/.test(itinerary.start_date)) {
      const dt = new Date(`${itinerary.start_date}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + nextNum - 1);
      dateVal = dt.toISOString().slice(0, 10);
    }

    await db.from("user_itinerary_days").insert({
      itinerary_id: data.itineraryId,
      day_number: nextNum,
      date_value: dateVal,
      title: data.title?.trim() || `Dia ${nextNum}`,
    });

    return loadFullUserItinerary(db, data.itineraryId);
  });

export const suggestMorePlacesWithAiFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      itineraryId: z.string().uuid(),
      destinationName: z.string().min(2).max(120),
      requestText: z.string().min(3).max(400),
      targetDayId: z.string().uuid().optional().nullable(),
      maxSuggestions: z.number().int().min(1).max(6).default(3),
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      itinerary: UserItineraryDTO | null;
      addedPlaces: HydratedCanonicalPlaceDTO[];
      usedAi: boolean;
    }> => {
      const db = getServerClient();
      const { itinerary } = await assertItineraryWriteAccess(db, data.itineraryId);
      await assertDayBelongsToItinerary(db, data.itineraryId, data.targetDayId);
      enforceRateLimit(`itinerary-ai:${itinerary.user_id || data.itineraryId}`, "ai_generation");

      const research = await deepResearchPlacesForDestination(db, {
        destinationName: data.destinationName,
        destinationPlaceId: itinerary.destination_place_id,
        userGoal: data.requestText,
        storeId: itinerary.tenant_id || undefined,
        maxPlaces: data.maxSuggestions + 2,
      });

      const { data: existingItems } = await db
        .from("user_itinerary_items")
        .select("place_id")
        .eq("itinerary_id", data.itineraryId);
      const existingIds = new Set((existingItems || []).map((i: any) => i.place_id));

      const toAdd = research.places
        .filter((p) => !existingIds.has(p.id))
        .slice(0, data.maxSuggestions);

      for (const p of toAdd) {
        await db.from("user_itinerary_items").insert({
          itinerary_id: data.itineraryId,
          day_id: data.targetDayId ?? null,
          place_id: p.id,
          time_slot: "anytime",
          sort_order: 50,
          status: "active",
          origin: "ai_suggested",
        });
      }

      if (data.targetDayId && toAdd.length > 0) {
        await recalculateDayTravelLegs(db, data.itineraryId, data.targetDayId);
      }

      return {
        itinerary: await loadFullUserItinerary(db, data.itineraryId),
        addedPlaces: toAdd,
        usedAi: research.usedAi,
      };
    },
  );
