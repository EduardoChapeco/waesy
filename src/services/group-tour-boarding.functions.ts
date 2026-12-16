import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";

// ---------------------------------------------------------------------------
// Types & Schemas
// ---------------------------------------------------------------------------

export interface TourBoardingPoint {
 id: string;
 tour_id: string;
 store_id: string;
 point_name: string;
 scheduled_time: string;
 address?: string | null;
 sort_order: number;
 created_at: string;
}

export interface PassengerCheckinItem {
 id: string;
 tour_id: string;
 seat_number: number;
 passenger_name: string;
 checked_in_at: string;
 boarding_point_id?: string | null;
 status: "checked_in" | "no_show" | "cancelled";
 notes?: string | null;
}

export const CreateBoardingPointSchema = z.object({
 store_id: z.string().uuid(),
 tour_id: z.string().uuid(),
 point_name: z.string().min(2, "Nome do ponto de embarque é obrigatório"),
 scheduled_time: z.string().min(4, "Horário de saída obrigatório"),
 address: z.string().optional().nullable(),
 sort_order: z.number().int().default(0),
});

export const ToggleCheckinSchema = z.object({
 store_id: z.string().uuid(),
 tour_id: z.string().uuid(),
 seat_number: z.number().int(),
 passenger_name: z.string().min(1),
 status: z.enum(["checked_in", "no_show", "cancelled"]),
 boarding_point_id: z.string().uuid().optional().nullable(),
 notes: z.string().optional().nullable(),
});

// ---------------------------------------------------------------------------
// Server Functions
// ---------------------------------------------------------------------------

export const listTourBoardingPoints = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid(), tour_id: z.string().uuid() }))
 .handler(async ({ data }): Promise<TourBoardingPoint[]> => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);
 const effectiveStoreId = (identity as any)?.store_id || (identity as any)?.storeId;
 if (data.store_id !== effectiveStoreId && !(identity as any)?.isPlatformAdmin && identity?.role !== "platform_admin") {
   throw new Error("Acesso não autorizado para esta organização.");
 }

 const db = getServerClient();
 const { data: points, error } = await db
 .from("group_tour_boardings")
 .select("*")
 .eq("tour_id", data.tour_id)
 .eq("store_id", data.store_id)
 .order("sort_order", { ascending: true })
 .order("scheduled_time", { ascending: true });

 if (error) throw error;
 return points || [];
 });

function assertTenantBoardingAccess(identity: any, storeId: string) {
  const effectiveStoreId = identity?.store_id || identity?.storeId;
  const isPlatformAdmin = Boolean(identity?.isPlatformAdmin || identity?.role === "platform_admin");
  if (storeId !== effectiveStoreId && !isPlatformAdmin) {
    throw new Error("Acesso não autorizado para esta organização.");
  }
}

async function assertTourBelongsToStore(db: any, tourId: string, storeId: string) {
  const { data: tour } = await db
    .from("tourism_experiences")
    .select("id, store_id")
    .eq("id", tourId)
    .maybeSingle();
  if (!tour || tour.store_id !== storeId) {
    throw new Error("Excursão não encontrada ou não pertence à organização informada.");
  }
}

export const createTourBoardingPoint = createServerFn({ method: "POST" })
  .validator(CreateBoardingPointSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    assertTenantBoardingAccess(identity, data.store_id);

    const db = getServerClient();
    const { data: created, error } = await db
      .from("group_tour_boardings")
      .insert({
        store_id: data.store_id,
        tour_id: data.tour_id,
        point_name: data.point_name.trim(),
        scheduled_time: data.scheduled_time,
        address: data.address?.trim() || null,
        sort_order: data.sort_order,
      })
      .select()
      .single();

    if (error) throw error;
    return created;
  });

export const deleteTourBoardingPoint = createServerFn({ method: "POST" })
  .validator(z.object({ store_id: z.string().uuid(), point_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    assertTenantBoardingAccess(identity, data.store_id);

    const db = getServerClient();
    const { error } = await db
      .from("group_tour_boardings")
      .delete()
      .eq("id", data.point_id)
      .eq("store_id", data.store_id);

    if (error) throw error;
    return { success: true };
  });

export const listPassengerCheckins = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid(), tour_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<PassengerCheckinItem[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    assertTenantBoardingAccess(identity, data.store_id);

    const db = getServerClient();
    await assertTourBelongsToStore(db, data.tour_id, data.store_id);
    const { data: logs, error } = await db
      .from("passenger_checkin_logs")
      .select("*")
      .eq("tour_id", data.tour_id);

    if (error) throw error;
    return logs || [];
  });

export const togglePassengerCheckin = createServerFn({ method: "POST" })
  .validator(ToggleCheckinSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    assertTenantBoardingAccess(identity, data.store_id);

 const db = getServerClient();
 await assertTourBelongsToStore(db, data.tour_id, data.store_id);

 // Checar se já existe log para esta poltrona
 const { data: existing } = await db
 .from("passenger_checkin_logs")
 .select("id, status")
 .eq("tour_id", data.tour_id)
 .eq("seat_number", data.seat_number)
 .maybeSingle();

 if (existing) {
 if (existing.status === data.status) {
 // Se já estava no status, remover check-in (desfazer)
 await db
 .from("passenger_checkin_logs")
 .delete()
 .eq("id", existing.id);
 await db
 .from("group_tour_seat_reservations")
 .update({ status: "confirmed", updated_at: new Date().toISOString() })
 .eq("tour_id", data.tour_id)
 .eq("seat_number", data.seat_number)
 .eq("status", "boarded");
 return { action: "cleared", id: existing.id };
 } else {
 // Atualizar status
 const { data: updated, error } = await db
 .from("passenger_checkin_logs")
 .update({
 status: data.status,
 checked_in_at: new Date().toISOString(),
 checked_in_by_profile_id: identity.id,
 notes: data.notes || null,
 })
 .eq("id", existing.id)
 .select()
 .single();

 if (error) throw error;
 await db
 .from("group_tour_seat_reservations")
 .update({
 status: data.status === "checked_in" ? "boarded" : "confirmed",
 updated_at: new Date().toISOString(),
 })
 .eq("tour_id", data.tour_id)
 .eq("seat_number", data.seat_number)
 .in("status", ["confirmed", "boarded"]);
 return { action: "updated", item: updated };
 }
 } else {
 // Inserir novo check-in
 const { data: created, error } = await db
 .from("passenger_checkin_logs")
 .insert({
 tour_id: data.tour_id,
 seat_number: data.seat_number,
 passenger_name: data.passenger_name.trim(),
 checked_in_by_profile_id: identity.id,
 boarding_point_id: data.boarding_point_id || null,
 status: data.status,
 notes: data.notes || null,
 })
 .select()
 .single();

 if (error) throw error;
 if (data.status === "checked_in") {
 await db
 .from("group_tour_seat_reservations")
 .update({ status: "boarded", updated_at: new Date().toISOString() })
 .eq("tour_id", data.tour_id)
 .eq("seat_number", data.seat_number)
 .eq("status", "confirmed");
 }
 return { action: "created", item: created };
 }
 });

export const getTourBoardingOverview = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid(), tour_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);
 const effectiveStoreId = (identity as any)?.store_id || (identity as any)?.storeId;
 if (data.store_id !== effectiveStoreId && !(identity as any)?.isPlatformAdmin && identity?.role !== "platform_admin") {
   throw new Error("Acesso não autorizado para esta organização.");
 }

 const db = getServerClient();

 // 1. Carregar Pontos de Embarque
 const { data: points } = await db
 .from("group_tour_boardings")
 .select("*")
 .eq("tour_id", data.tour_id)
 .eq("store_id", data.store_id)
 .order("sort_order", { ascending: true });

 // 2. Carregar Logs de Check-in
 const { data: checkinLogs } = await db
 .from("passenger_checkin_logs")
 .select("*")
 .eq("tour_id", data.tour_id);

 // 3. Carregar Lista de Passageiros (fonte canônica `group_tour_seat_reservations` + merge legado `seats`)
 const [{ data: tourRow }, { data: canonicalRes }] = await Promise.all([
 db
 .from("tourism_experiences")
 .select("id, store_id, title, location, description, seats, boarding_points")
 .eq("id", data.tour_id)
 .eq("store_id", data.store_id)
 .maybeSingle(),
 db
 .from("group_tour_seat_reservations")
 .select("id, seat_number, seat_label, deck, status, payment_status, passenger_name, passenger_document, passenger_phone, passenger_email, boarding_point, voucher_code, document_status, document_expiry")
 .eq("tour_id", data.tour_id)
 .in("status", ["confirmed", "boarded"]),
 ]);

 let seats: any[] = Array.isArray((tourRow as any)?.seats) ? (tourRow as any).seats : [];
 if (seats.length === 0 && tourRow?.description) {
 try {
 const meta = JSON.parse(tourRow.description);
 seats = Array.isArray(meta.seats) ? meta.seats : [];
 } catch {
 seats = [];
 }
 }

 // Mesclar pontos de embarque de `group_tour_boardings` com `tourism_experiences.boarding_points`
 const mergedPoints: any[] = Array.isArray(points) && points.length > 0
   ? points
   : Array.isArray((tourRow as any)?.boarding_points)
     ? (tourRow as any).boarding_points.map((bp: any, idx: number) => ({
         id: bp.id || `exp-bp-${idx}`,
         store_id: data.store_id,
         tour_id: data.tour_id,
         point_name: bp.location || bp.point_name || bp.city || `Ponto ${idx + 1}`,
         address: bp.address || bp.city || null,
         scheduled_time: bp.time || bp.scheduled_time || "00:00",
         sort_order: idx,
         notes: bp.notes || null,
       }))
     : [];

 const bySeatNum = new Map<number, any>();
 for (const s of seats) {
   if (s.status === "reserved" || s.status === "paid" || s.status === "occupied") {
     bySeatNum.set(Number(s.seat_number), s);
   }
 }
 for (const r of canonicalRes || []) {
   const seatNum = Number(r.seat_number);
   const prev = bySeatNum.get(seatNum) || {};
   bySeatNum.set(seatNum, {
     ...prev,
     seat_number: seatNum,
     seat_label: r.seat_label || `P-${String(seatNum).padStart(2, "0")}`,
     floor: r.deck || prev.floor || 1,
     status: r.status === "boarded" ? "boarded" : "reserved",
     passenger_name: r.passenger_name || prev.passenger_name || null,
     passenger_document: r.passenger_document || prev.passenger_document || null,
     passenger_phone: r.passenger_phone || prev.passenger_phone || null,
     boarding_point: r.boarding_point || prev.boarding_point || null,
     voucher_code: r.voucher_code || null,
     payment_status: r.payment_status || null,
     document_status: r.document_status || (r.passenger_document ? "valid" : "missing"),
     document_expiry: r.document_expiry || null,
   });
 }
 const reservedSeats = Array.from(bySeatNum.values()).sort(
   (a, b) => Number(a.seat_number) - Number(b.seat_number),
 );

 const totalReserved = reservedSeats.length;
 const checkedInCount = (checkinLogs || []).filter((l: any) => l.status === "checked_in").length;
 const noShowCount = (checkinLogs || []).filter((l: any) => l.status === "no_show").length;
 const pendingCount = Math.max(0, totalReserved - checkedInCount - noShowCount);

 return {
 points: mergedPoints,
 checkinLogs: checkinLogs || [],
 reservedSeats,
 totalReserved,
 checkedInCount,
 noShowCount,
 pendingCount,
 };
 });
