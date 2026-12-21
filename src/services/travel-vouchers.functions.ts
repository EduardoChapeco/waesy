import { randomUUID, createHash } from 'node:crypto';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';
import { getServerClient } from '@/lib/supabase';
import { writeWithMissingColumnFallback } from '@/lib/supabase-schema-compat';
import type {
  TravelVoucherDTO,
  VoucherStudioConfig,
  VoucherStudioDTO,
  VoucherPdfTemplateId,
} from '@/types/travel-vouchers';

const voucherTypeEnum = z.enum([
  'flight',
  'hotel',
  'transfer',
  'package',
  'insurance',
  'tour',
  'car_rental',
  'activity',
  'other',
]);

export const ListTravelVouchersSchema = z.object({
  store_id: z.string().uuid().optional(),
  type: z.string().optional(),
}).optional();

export const CreateTravelVoucherSchema = z.object({
  store_id: z.string().uuid().optional(),
  trip_id: z.string().uuid().nullable().optional(),
  voucher_type: voucherTypeEnum.default('flight'),
  title: z.string().min(2),
  passenger_name: z.string().min(2),
  passenger_document: z.string().nullable().optional(),
  flight_data: z.record(z.any()).optional().default({}),
  hotel_data: z.record(z.any()).optional().default({}),
  transfer_data: z.record(z.any()).optional().default({}),
  passengers_data: z.array(z.record(z.any())).optional().default([]),
  flights_data: z.array(z.record(z.any())).optional().default([]),
  hotels_data: z.array(z.record(z.any())).optional().default([]),
  transfers_data: z.array(z.record(z.any())).optional().default([]),
  tours_data: z.array(z.record(z.any())).optional().default([]),
  itinerary_data: z.array(z.record(z.any())).optional().default([]),
  observations: z.string().nullable().optional(),
});

export const listTravelVouchers = createServerFn({ method: 'GET' })
  .validator(ListTravelVouchersSchema)
  .handler(async ({ data }) => {
    const { store_id, type } = data || {};
    const identity = await getServerIdentity();
    const storeId = store_id || identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    let q = db
      .from('travel_vouchers')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });

    if (type && type !== 'all') {
      q = q.eq('voucher_type', type);
    }

    let tq = db
      .from('tourism_vouchers')
      .select('*, tourism_trips(title, client_name, destination_city)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });

    if (type && type !== 'all') {
      tq = tq.eq('voucher_type', type);
    }

    const { data: tripVoucherRows } = await tq;
    const rowsResult = await q;
    const rows = rowsResult.data;
    const error = rowsResult.error;
    if (error) throw new Error('Erro ao listar vouchers: ' + error.message);

    // Mapa de vouchers liberados via espelho portal_content.released_voucher_ids
    const relatedTripIds = Array.from(
      new Set([...(rows || []), ...(tripVoucherRows || [])].map((r: any) => r.trip_id).filter(Boolean)),
    );
    const releasedMirrorSet = new Set<string>();
    if (relatedTripIds.length > 0) {
      const { data: tripPortalRows } = await db
        .from('tourism_trips')
        .select('id, portal_content')
        .in('id', relatedTripIds)
        .eq('store_id', storeId);
      for (const tr of tripPortalRows || []) {
        const list = (tr as any)?.portal_content?.released_voucher_ids;
        if (Array.isArray(list)) {
          for (const vid of list) releasedMirrorSet.add(String(vid));
        }
      }
    }

    const legacyVouchers = (rows || []).map((lv: any) => ({
      ...lv,
      is_released_to_client: Boolean(lv.is_released_to_client || releasedMirrorSet.has(String(lv.id))),
    })) as TravelVoucherDTO[];
    const seenTripVoucherIds = new Set(
      legacyVouchers.map((v: any) => v.tourism_voucher_id).filter(Boolean),
    );

    const normalizedTripVouchers: TravelVoucherDTO[] = (tripVoucherRows || [])
      .filter((tv: any) => !seenTripVoucherIds.has(tv.id))
      .map((tv: any) => {
        const paxList = Array.isArray(tv.passengers) ? tv.passengers : [];
        const flightsList = Array.isArray(tv.flights) ? tv.flights : [];
        const hotelsList = Array.isArray(tv.hotels) ? tv.hotels : [];
        const transfersList = Array.isArray(tv.transfers) ? tv.transfers : [];
        const firstPax = paxList[0] || {};
        const tripMeta = tv.tourism_trips || {};
        return {
          id: tv.id,
          store_id: tv.store_id,
          trip_id: tv.trip_id,
          voucher_number: tv.voucher_code || `VCH-${String(tv.id).slice(0, 6).toUpperCase()}`,
          voucher_type: (tv.voucher_type || 'package') as any,
          title: tv.destination || tripMeta.title || tripMeta.destination_city || 'Voucher de Viagem',
          passenger_name: firstPax.name || tripMeta.client_name || 'Viajante',
          passenger_document: firstPax.document || null,
          qr_code_hash: tv.public_token || tv.id,
          flight_data: flightsList[0] || {},
          hotel_data: hotelsList[0] || {},
          transfer_data: transfersList[0] || {},
          passengers_data: paxList,
          flights_data: flightsList,
          hotels_data: hotelsList,
          transfers_data: transfersList,
          tours_data: Array.isArray(tv.tours) ? tv.tours : [],
          itinerary_data: Array.isArray(tv.itinerary) ? tv.itinerary : [],
          observations: tv.observations || null,
          status: 'issued',
          is_released_to_client: Boolean(tv.is_released_to_client || releasedMirrorSet.has(String(tv.id))),
          public_token: tv.public_token || null,
          source_table: 'tourism_vouchers',
          created_at: tv.created_at,
          updated_at: tv.updated_at || tv.created_at,
        } as TravelVoucherDTO & { public_token?: string | null; source_table?: string };
      });

    return [...legacyVouchers, ...normalizedTripVouchers].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
    );
  });

export const createTravelVoucher = createServerFn({ method: 'POST' })
  .validator(CreateTravelVoucherSchema)
  .handler(async ({ data: { store_id, trip_id, voucher_type, title, passenger_name, passenger_document, flight_data, hotel_data, transfer_data, passengers_data, flights_data, hotels_data, transfers_data, tours_data, itinerary_data, observations } }) => {
    const identity = await getServerIdentity();
    const storeId = store_id || identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const effectiveType = voucher_type || 'flight';
    const db = getServerClient();
    const resolvedFlightData = (flight_data && Object.keys(flight_data).length > 0) ? flight_data : (flights_data?.[0] || {});
    const resolvedHotelData = (hotel_data && Object.keys(hotel_data).length > 0) ? hotel_data : (hotels_data?.[0] || {});
    const resolvedTransferData = (transfer_data && Object.keys(transfer_data).length > 0) ? transfer_data : (transfers_data?.[0] || {});

    // Idempotência Atômica / Deduplicação Estrita: Previne duplicatas concorrentes com ou sem trip_id
    const locator = (resolvedFlightData?.locator || resolvedHotelData?.confirmationCode || resolvedTransferData?.confirmationCode || "") as string;
    let existingQuery = db
      .from('travel_vouchers')
      .select('*')
      .eq('store_id', storeId)
      .eq('voucher_type', effectiveType)
      .eq('passenger_name', passenger_name)
      .eq('status', 'issued');

    if (trip_id) {
      existingQuery = existingQuery.eq('trip_id', trip_id);
    } else if (locator && typeof locator === 'string' && locator.trim().length >= 3) {
      existingQuery = existingQuery.or(`flight_data->>locator.eq.${locator.trim()},hotel_data->>confirmationCode.eq.${locator.trim()}`);
    } else {
      existingQuery = existingQuery.eq('title', title);
    }

    const { data: existing } = await existingQuery.maybeSingle();
    if (existing) {
      return existing as TravelVoucherDTO;
    }

    // Geração Criptográfica Canônica de Código e Hash (Zero Math.random)
    const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    const voucherNumber = `VCH-${randomSuffix}-${Date.now().toString().slice(-4)}`;
    const qrHash = createHash('sha256')
      .update(`${storeId}_${voucherNumber}_${Date.now()}`)
      .digest('hex');

    const insertPayload = {
      store_id: storeId,
      trip_id: trip_id || null,
      voucher_number: voucherNumber,
      voucher_type: effectiveType,
      title,
      passenger_name,
      passenger_document: passenger_document || null,
      qr_code_hash: qrHash,
      flight_data: resolvedFlightData,
      hotel_data: resolvedHotelData,
      transfer_data: resolvedTransferData,
      passengers_data: passengers_data || [],
      flights_data: flights_data && flights_data.length > 0 ? flights_data : (Object.keys(resolvedFlightData).length > 0 ? [resolvedFlightData] : []),
      hotels_data: hotels_data && hotels_data.length > 0 ? hotels_data : (Object.keys(resolvedHotelData).length > 0 ? [resolvedHotelData] : []),
      transfers_data: transfers_data && transfers_data.length > 0 ? transfers_data : (Object.keys(resolvedTransferData).length > 0 ? [resolvedTransferData] : []),
      tours_data: tours_data || [],
      itinerary_data: itinerary_data || [],
      observations: observations || null,
      status: 'issued',
    };

    const { result: { data: row, error } } = await writeWithMissingColumnFallback(
      insertPayload,
      (payload) => db.from('travel_vouchers').insert(payload).select('*').single(),
    );

    if (error) throw new Error('Erro ao emitir voucher: ' + error.message);

    // Sincronização bidirecional com tourism_vouchers quando vinculado a uma viagem
    if (trip_id && row) {
      const publicToken = randomUUID().replace(/-/g, '').slice(0, 16);
      const syncedPassengers = passengers_data && passengers_data.length > 0
        ? passengers_data
        : [{ name: passenger_name, document: passenger_document || undefined }];
      await db.from('tourism_vouchers').insert({
        store_id: storeId,
        trip_id,
        public_token: publicToken,
        voucher_code: voucherNumber,
        voucher_type: effectiveType,
        template: 'a4-boarding',
        destination: title,
        passengers: syncedPassengers,
        flights: insertPayload.flights_data,
        hotels: insertPayload.hotels_data,
        transfers: insertPayload.transfers_data,
        tours: tours_data || [],
        itinerary: itinerary_data || [],
        observations: observations || null,
      }).then(() => {});
    }

    return row as TravelVoucherDTO;
  });

export const UpdateTravelVoucherSchema = z.object({
  id: z.string().uuid(),
  trip_id: z.string().uuid().nullable().optional(),
  voucher_type: voucherTypeEnum.optional(),
  title: z.string().min(2).optional(),
  passenger_name: z.string().min(2).optional(),
  passenger_document: z.string().nullable().optional(),
  flight_data: z.record(z.any()).optional(),
  hotel_data: z.record(z.any()).optional(),
  transfer_data: z.record(z.any()).optional(),
  passengers_data: z.array(z.record(z.any())).optional(),
  flights_data: z.array(z.record(z.any())).optional(),
  hotels_data: z.array(z.record(z.any())).optional(),
  transfers_data: z.array(z.record(z.any())).optional(),
  tours_data: z.array(z.record(z.any())).optional(),
  itinerary_data: z.array(z.record(z.any())).optional(),
  observations: z.string().nullable().optional(),
});

export const updateTravelVoucher = createServerFn({ method: 'POST' })
  .validator(UpdateTravelVoucherSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (data.trip_id !== undefined) updatePayload.trip_id = data.trip_id;
    if (data.voucher_type !== undefined) updatePayload.voucher_type = data.voucher_type;
    if (data.title !== undefined) updatePayload.title = data.title.trim();
    if (data.passenger_name !== undefined) updatePayload.passenger_name = data.passenger_name.trim();
    if (data.passenger_document !== undefined) updatePayload.passenger_document = data.passenger_document || null;
    if (data.flight_data !== undefined) updatePayload.flight_data = data.flight_data;
    if (data.hotel_data !== undefined) updatePayload.hotel_data = data.hotel_data;
    if (data.transfer_data !== undefined) updatePayload.transfer_data = data.transfer_data;
    if (data.passengers_data !== undefined) updatePayload.passengers_data = data.passengers_data;
    if (data.flights_data !== undefined) {
      updatePayload.flights_data = data.flights_data;
      if (data.flights_data[0] && data.flight_data === undefined) updatePayload.flight_data = data.flights_data[0];
    }
    if (data.hotels_data !== undefined) {
      updatePayload.hotels_data = data.hotels_data;
      if (data.hotels_data[0] && data.hotel_data === undefined) updatePayload.hotel_data = data.hotels_data[0];
    }
    if (data.transfers_data !== undefined) {
      updatePayload.transfers_data = data.transfers_data;
      if (data.transfers_data[0] && data.transfer_data === undefined) updatePayload.transfer_data = data.transfers_data[0];
    }
    if (data.tours_data !== undefined) updatePayload.tours_data = data.tours_data;
    if (data.itinerary_data !== undefined) updatePayload.itinerary_data = data.itinerary_data;
    if (data.observations !== undefined) updatePayload.observations = data.observations;

    const { result: { data: updated, error } } = await writeWithMissingColumnFallback(
      updatePayload,
      (payload) =>
        db
          .from('travel_vouchers')
          .update(payload)
          .eq('id', data.id)
          .eq('store_id', storeId)
          .select('*')
          .single(),
    );

    if (error || !updated) {
      // Fallback: voucher pode residir diretamente em tourism_vouchers (gerado via proposta/OCR)
      const tvPayload: Record<string, any> = {};
      if (data.voucher_type !== undefined) tvPayload.voucher_type = data.voucher_type;
      if (data.title !== undefined) tvPayload.destination = data.title.trim();
      if (data.passengers_data !== undefined) tvPayload.passengers = data.passengers_data;
      if (data.flights_data !== undefined) tvPayload.flights = data.flights_data;
      if (data.hotels_data !== undefined) tvPayload.hotels = data.hotels_data;
      if (data.transfers_data !== undefined) tvPayload.transfers = data.transfers_data;
      if (data.tours_data !== undefined) tvPayload.tours = data.tours_data;
      if (data.itinerary_data !== undefined) tvPayload.itinerary = data.itinerary_data;
      if (data.observations !== undefined) tvPayload.observations = data.observations;

      const { data: tvUpdated, error: tvErr } = await db
        .from('tourism_vouchers')
        .update(tvPayload)
        .eq('id', data.id)
        .eq('store_id', storeId)
        .select('*')
        .maybeSingle();

      if (tvErr || !tvUpdated) {
        throw new Error('Erro ao atualizar voucher: ' + (error?.message || tvErr?.message || 'não encontrado'));
      }
      return {
        ...tvUpdated,
        voucher_number: tvUpdated.voucher_code || tvUpdated.id,
        title: tvUpdated.destination || data.title || 'Voucher',
        passenger_name: tvUpdated.passengers?.[0]?.name || data.passenger_name || 'Viajante',
        flights_data: tvUpdated.flights || [],
        hotels_data: tvUpdated.hotels || [],
        transfers_data: tvUpdated.transfers || [],
        passengers_data: tvUpdated.passengers || [],
        tours_data: tvUpdated.tours || [],
        itinerary_data: tvUpdated.itinerary || [],
      } as TravelVoucherDTO;
    }
    return updated as TravelVoucherDTO;
  });

export const duplicateTravelVoucher = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: src, error: fetchErr } = await db
      .from('travel_vouchers')
      .select('*')
      .eq('id', id)
      .eq('store_id', storeId)
      .maybeSingle();

    if (src) {
      const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
      const voucherNumber = `VCH-${randomSuffix}-${Date.now().toString().slice(-4)}`;
      const qrHash = createHash('sha256')
        .update(`${storeId}_${voucherNumber}_${Date.now()}`)
        .digest('hex');

      const { data: cloned, error: insErr } = await db
        .from('travel_vouchers')
        .insert({
          store_id: storeId,
          trip_id: src.trip_id || null,
          voucher_number: voucherNumber,
          voucher_type: src.voucher_type || 'flight',
          title: `${src.title} (Cópia)`,
          passenger_name: src.passenger_name,
          passenger_document: src.passenger_document || null,
          qr_code_hash: qrHash,
          flight_data: src.flight_data || {},
          hotel_data: src.hotel_data || {},
          transfer_data: src.transfer_data || {},
          passengers_data: src.passengers_data || [],
          flights_data: src.flights_data || [],
          hotels_data: src.hotels_data || [],
          transfers_data: src.transfers_data || [],
          tours_data: src.tours_data || [],
          itinerary_data: src.itinerary_data || [],
          observations: src.observations || null,
          status: 'issued',
        })
        .select('*')
        .single();

      if (insErr || !cloned) {
        throw new Error('Erro ao duplicar voucher: ' + (insErr?.message || 'desconhecido'));
      }
      return cloned as TravelVoucherDTO;
    }

    // Fallback: duplicar em tourism_vouchers
    const { data: tvSrc, error: tvFetchErr } = await db
      .from('tourism_vouchers')
      .select('*')
      .eq('id', id)
      .eq('store_id', storeId)
      .maybeSingle();

    if (tvFetchErr || !tvSrc) {
      throw new Error("Voucher original não encontrado nesta loja.");
    }

    const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    const voucherCode = `VCH-${randomSuffix}-${Date.now().toString().slice(-4)}`;
    const publicToken = `vch_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

    const { data: tvCloned, error: tvInsErr } = await db
      .from('tourism_vouchers')
      .insert({
        store_id: storeId,
        trip_id: tvSrc.trip_id,
        public_token: publicToken,
        voucher_code: voucherCode,
        voucher_type: tvSrc.voucher_type || 'general',
        template: tvSrc.template || 'a4-boarding',
        destination: tvSrc.destination ? `${tvSrc.destination} (Cópia)` : 'Voucher (Cópia)',
        cover_image_url: tvSrc.cover_image_url || null,
        passengers: tvSrc.passengers || [],
        flights: tvSrc.flights || [],
        hotels: tvSrc.hotels || [],
        transfers: tvSrc.transfers || [],
        tours: tvSrc.tours || [],
        itinerary: tvSrc.itinerary || [],
        emergency_contacts: tvSrc.emergency_contacts || [],
        insurance: tvSrc.insurance || {},
        observations: tvSrc.observations || null,
      })
      .select('*')
      .single();

    if (tvInsErr || !tvCloned) {
      throw new Error('Erro ao duplicar voucher: ' + (tvInsErr?.message || 'desconhecido'));
    }

    return {
      ...tvCloned,
      voucher_number: tvCloned.voucher_code,
      title: tvCloned.destination || 'Voucher',
      passenger_name: tvCloned.passengers?.[0]?.name || 'Viajante',
    } as unknown as TravelVoucherDTO;
  });

export const deleteTravelVoucher = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: deletedLv, error: lvErr } = await db
      .from('travel_vouchers')
      .delete()
      .eq('id', id)
      .eq('store_id', storeId)
      .select('id');

    if (lvErr) throw new Error('Erro ao remover voucher: ' + lvErr.message);

    if (!deletedLv || deletedLv.length === 0) {
      const { error: tvErr } = await db
        .from('tourism_vouchers')
        .delete()
        .eq('id', id)
        .eq('store_id', storeId);
      if (tvErr) throw new Error('Erro ao remover voucher: ' + tvErr.message);
    }
    return { success: true };
  });

export const EnrichVoucherWithAgentPnrsSchema = z.object({
  voucherId: z.string().uuid(),
  pnrCode: z.string().optional(),
  eTicketNumber: z.string().optional(),
  hotelConfirmationCode: z.string().optional(),
  flightData: z.record(z.any()).optional(),
  hotelData: z.record(z.any()).optional(),
  transferData: z.record(z.any()).optional(),
  agentNotes: z.string().max(2000).optional(),
});

export const enrichVoucherWithAgentPnrs = createServerFn({ method: 'POST' })
  .validator(EnrichVoucherWithAgentPnrsSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: voucher, error: fetchErr } = await db
      .from('travel_vouchers')
      .select('*')
      .eq('id', data.voucherId)
      .eq('store_id', storeId)
      .single();

    if (fetchErr || !voucher) {
      throw new Error("Voucher não encontrado nesta agência.");
    }

    const updatedFlightData = {
      ...(voucher.flight_data || {}),
      ...(data.flightData || {}),
      ...(data.pnrCode ? { pnr: data.pnrCode } : {}),
      ...(data.eTicketNumber ? { e_ticket: data.eTicketNumber } : {}),
    };

    const updatedHotelData = {
      ...(voucher.hotel_data || {}),
      ...(data.hotelData || {}),
      ...(data.hotelConfirmationCode ? { confirmation_code: data.hotelConfirmationCode } : {}),
    };

    const updatedTransferData = {
      ...(voucher.transfer_data || {}),
      ...(data.transferData || {}),
    };

    const nextObservations =
      typeof data.agentNotes === "string" && data.agentNotes.trim().length > 0
        ? [voucher.observations, data.agentNotes.trim()].filter(Boolean).join("\n")
        : voucher.observations ?? null;

    const { data: updated, error: updErr } = await db
      .from('travel_vouchers')
      .update({
        flight_data: updatedFlightData,
        hotel_data: updatedHotelData,
        transfer_data: updatedTransferData,
        observations: nextObservations,
        status: 'agent_enriched',
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.voucherId)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (updErr) throw new Error("Erro ao enriquecer voucher com dados do agente: " + updErr.message);

    return {
      success: true,
      voucher: updated,
    };
  });

export const ReleaseTripVouchersSchema = z.object({
  tripId: z.string().uuid(),
  releaseNotes: z.string().optional(),
});

export const releaseTripVouchersToTraveler = createServerFn({ method: 'POST' })
  .validator(ReleaseTripVouchersSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();

    // Atualiza todos os vouchers da viagem para liberado (travel_vouchers + tourism_vouchers)
    const nowIso = new Date().toISOString();
    const { data: releasedVouchers, error: relErr } = await db
      .from('travel_vouchers')
      .update({
        status: 'released_to_traveler',
        updated_at: nowIso,
      })
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .select('*');

    if (relErr) {
      throw new Error("Erro ao liberar vouchers para o viajante: " + relErr.message);
    }

    // Marca coluna dedicada is_released_to_client (graceful caso migration ainda não aplicada)
    await db
      .from('travel_vouchers')
      .update({
        is_released_to_client: true,
        released_to_client_at: nowIso,
        released_by: identity.id,
      })
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .then(() => undefined, () => undefined);

    const { data: releasedTourismVouchers } = await db
      .from('tourism_vouchers')
      .update({ updated_at: nowIso })
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .select('id');

    await db
      .from('tourism_vouchers')
      .update({
        is_released_to_client: true,
        released_to_client_at: nowIso,
        released_by: identity.id,
      })
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .then(() => undefined, () => undefined);

    // Sincroniza espelho em portal_content.released_voucher_ids (garante efeito imediato no portal do cliente)
    const allReleasedIds = [
      ...(releasedVouchers || []).map((v: any) => String(v.id)),
      ...(releasedTourismVouchers || []).map((v: any) => String(v.id)),
    ];
    if (allReleasedIds.length > 0) {
      const { data: tripPcRow } = await db
        .from('tourism_trips')
        .select('portal_content')
        .eq('id', data.tripId)
        .eq('store_id', storeId)
        .maybeSingle();
      const prevPc =
        tripPcRow?.portal_content && typeof tripPcRow.portal_content === 'object'
          ? { ...(tripPcRow.portal_content as Record<string, any>) }
          : {};
      const mergedIds = new Set<string>([
        ...(Array.isArray(prevPc.released_voucher_ids)
          ? prevPc.released_voucher_ids.map((id: any) => String(id))
          : []),
        ...allReleasedIds,
      ]);
      prevPc.released_voucher_ids = Array.from(mergedIds);
      await db
        .from('tourism_trips')
        .update({ portal_content: prevPc })
        .eq('id', data.tripId)
        .eq('store_id', storeId);
    }

    // Registra evento canônico na timeline
    await db.from('travel_timeline_events').insert({
      store_id: storeId,
      trip_id: data.tripId,
      lead_id: null,
      proposal_id: null,
      budget_id: null,
      sale_id: null,
      event_type: "vouchers.released_to_traveler",
      actor_profile_id: identity.id,
      payload: {
        total_vouchers: (releasedVouchers || []).length,
        notes: data.releaseNotes || null,
        released_at: new Date().toISOString(),
      },
    });

    // Sincroniza avanço automático no Kanban de Embarques -> vouchers_ready (não-bloqueante)
    try {
      const { data: tripRow } = await db
        .from('tourism_trips')
        .select('id, client_name, client_whatsapp, destination_city, title, travel_start_date, travel_end_date, adults_count, children_count, flights, hotels')
        .eq('id', data.tripId)
        .eq('store_id', storeId)
        .maybeSingle();

      if (tripRow?.travel_start_date) {
        const { upsertDepartureCardForTripServer } = await import('./travel-departures-sync.server');
        await upsertDepartureCardForTripServer(db, {
          storeId,
          tripId: tripRow.id,
          clientName: tripRow.client_name || tripRow.title || 'Passageiro',
          clientPhone: tripRow.client_whatsapp || null,
          destination: tripRow.destination_city || tripRow.title || 'Destino',
          departureDate: tripRow.travel_start_date,
          returnDate: tripRow.travel_end_date || null,
          passengersCount: Math.max(1, Number(tripRow.adults_count || 0) + Number(tripRow.children_count || 0)),
          flights: tripRow.flights,
          hotels: tripRow.hotels,
          promoteToStage: 'vouchers_ready',
          seedChecklistIfMissing: true,
        });
      }
    } catch (depErr) {
      console.warn('[releaseTripVouchersToTraveler] Aviso ao sincronizar Embarques:', depErr);
    }

    return {
      success: true,
      releasedCount: (releasedVouchers || []).length,
      releasedVouchers: releasedVouchers || [],
    };
  });

const DEFAULT_STUDIO_CONFIG: VoucherStudioConfig = {
  theme_preset: 'editorial',
  hero_layout: 'split',
  brand_color: null,
  canvas_format: 'a4-portrait',
  subtitle: null,
  traveler_notes: null,
  media_gallery: [],
  rules: [],
  show_qr_code: true,
  is_web_published: true,
};

function normalizeStudioTemplate(raw?: string | null): VoucherPdfTemplateId {
  if (raw === 'editorial-clean' || raw === 'executive-dark' || raw === 'story-916') {
    return raw;
  }
  return 'a4-boarding';
}

function mapStudioTemplateToDbColumn(tpl?: string | null): 'a4-boarding' | 'story' | 'minimal' {
  if (tpl === 'story-916' || tpl === 'story') return 'story';
  if (tpl === 'editorial-clean' || tpl === 'executive-dark' || tpl === 'minimal') return 'minimal';
  return 'a4-boarding';
}

function mapVoucherTypeToTourismColumn(raw?: string | null): 'general' | 'flight' | 'hotel' | 'transfer' | 'tour' {
  if (raw === 'flight' || raw === 'hotel' || raw === 'transfer' || raw === 'tour') return raw;
  return 'general';
}

export const getVoucherStudioById = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }): Promise<{
    voucher: VoucherStudioDTO | null;
    availableTrips: Array<{
      id: string;
      trip_number?: string | null;
      title: string;
      destination_city?: string | null;
      client_name?: string | null;
      travel_start_date?: string | null;
      travel_end_date?: string | null;
    }>;
  }> => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();

    const [{ data: storeRow }, { data: tripsRows }] = await Promise.all([
      db.from('stores').select('id, name, slug, logo_url, settings').eq('id', storeId).maybeSingle(),
      db
        .from('tourism_trips')
        .select('id, trip_number, title, destination_city, client_name, travel_start_date, travel_end_date')
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

    const storeSettings = (storeRow as any)?.settings || {};
    const storeInfo = {
      id: storeId,
      name: (storeRow as any)?.name || 'Agência de Viagens',
      slug: (storeRow as any)?.slug || null,
      logo_url: (storeRow as any)?.logo_url || storeSettings.logo_url || storeSettings.logoUrl || null,
      whatsapp_phone: storeSettings.whatsapp_phone || storeSettings.phone || null,
      brand_color: storeSettings.primary_color || storeSettings.brand_color || null,
    };

    const availableTrips = (tripsRows || []).map((t: any) => ({
      id: t.id,
      trip_number: t.trip_number || null,
      title: t.title || t.destination_city || 'Viagem',
      destination_city: t.destination_city || null,
      client_name: t.client_name || null,
      travel_start_date: t.travel_start_date || null,
      travel_end_date: t.travel_end_date || null,
    }));

    // 1. Tentar buscar em tourism_vouchers
    const { data: tv } = await db
      .from('tourism_vouchers')
      .select('*, tourism_trips(id, trip_number, title, destination_city, client_name, travel_start_date, travel_end_date, itinerary)')
      .eq('id', id)
      .eq('store_id', storeId)
      .maybeSingle();

    if (tv) {
      const tripMeta = (tv as any).tourism_trips || null;
      const insuranceObj = tv.insurance && typeof tv.insurance === 'object' ? tv.insurance : {};
      const studioConfig: VoucherStudioConfig = {
        ...DEFAULT_STUDIO_CONFIG,
        ...(insuranceObj.studio_config || {}),
      };
      const itinerary =
        Array.isArray(tv.itinerary) && tv.itinerary.length > 0
          ? tv.itinerary
          : Array.isArray(tripMeta?.itinerary)
            ? tripMeta.itinerary
            : [];

      return {
        voucher: {
          id: tv.id,
          store_id: tv.store_id,
          trip_id: tv.trip_id || null,
          source_table: 'tourism_vouchers',
          public_token: tv.public_token || null,
          voucher_code: tv.voucher_code || `VCH-${String(tv.id).slice(0, 6).toUpperCase()}`,
          voucher_type: tv.voucher_type || 'package',
          template: normalizeStudioTemplate(studioConfig.pdf_template || tv.template),
          destination: tv.destination || tripMeta?.destination_city || tripMeta?.title || 'Viagem',
          cover_image_url: tv.cover_image_url || null,
          passengers: Array.isArray(tv.passengers) ? tv.passengers : [],
          flights: Array.isArray(tv.flights) ? tv.flights : [],
          hotels: Array.isArray(tv.hotels) ? tv.hotels : [],
          transfers: Array.isArray(tv.transfers) ? tv.transfers : [],
          tours: Array.isArray(tv.tours) ? tv.tours : [],
          itinerary,
          emergency_contacts: Array.isArray(tv.emergency_contacts) ? tv.emergency_contacts : [],
          insurance: insuranceObj,
          observations: tv.observations || null,
          studio_config: studioConfig,
          trip: tripMeta
            ? {
                id: tripMeta.id,
                trip_number: tripMeta.trip_number,
                title: tripMeta.title,
                destination_city: tripMeta.destination_city,
                client_name: tripMeta.client_name,
                travel_start_date: tripMeta.travel_start_date,
                travel_end_date: tripMeta.travel_end_date,
              }
            : null,
          store: storeInfo,
          created_at: tv.created_at,
          updated_at: tv.updated_at,
        },
        availableTrips,
      };
    }

    // 2. Fallback: buscar em travel_vouchers
    const { data: lv } = await db
      .from('travel_vouchers')
      .select('*')
      .eq('id', id)
      .eq('store_id', storeId)
      .maybeSingle();

    if (!lv) {
      return { voucher: null, availableTrips };
    }

    let linkedPublicToken: string | null = null;
    let linkedTrip: VoucherStudioDTO['trip'] = null;
    let mirrorStudioConfig: VoucherStudioConfig = { ...DEFAULT_STUDIO_CONFIG };
    let mirrorCoverUrl: string | null = null;
    let mirrorTemplate: VoucherPdfTemplateId = 'a4-boarding';
    let mirrorContacts: any[] = [];
    let mirrorInsurance: Record<string, any> = {};

    if (lv.trip_id) {
      const { data: mirrorTv } = await db
        .from('tourism_vouchers')
        .select('public_token, cover_image_url, template, emergency_contacts, insurance')
        .eq('trip_id', lv.trip_id)
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (mirrorTv) {
        linkedPublicToken = mirrorTv.public_token || null;
        mirrorCoverUrl = mirrorTv.cover_image_url || null;
        const ins = mirrorTv.insurance && typeof mirrorTv.insurance === 'object' ? mirrorTv.insurance : {};
        mirrorInsurance = ins;
        mirrorStudioConfig = { ...DEFAULT_STUDIO_CONFIG, ...(ins.studio_config || {}) };
        mirrorTemplate = normalizeStudioTemplate(mirrorStudioConfig.pdf_template || mirrorTv.template);
        mirrorContacts = Array.isArray(mirrorTv.emergency_contacts) ? mirrorTv.emergency_contacts : [];
      }
      linkedTrip = availableTrips.find((t) => t.id === lv.trip_id) || null;
    }

    const paxList =
      Array.isArray(lv.passengers_data) && lv.passengers_data.length > 0
        ? lv.passengers_data
        : lv.passenger_name
          ? [{ name: lv.passenger_name, document: lv.passenger_document || undefined }]
          : [];

    const flightsList =
      Array.isArray(lv.flights_data) && lv.flights_data.length > 0
        ? lv.flights_data
        : lv.flight_data && Object.keys(lv.flight_data).length > 0
          ? [lv.flight_data]
          : [];

    const hotelsList =
      Array.isArray(lv.hotels_data) && lv.hotels_data.length > 0
        ? lv.hotels_data
        : lv.hotel_data && Object.keys(lv.hotel_data).length > 0
          ? [lv.hotel_data]
          : [];

    const transfersList =
      Array.isArray(lv.transfers_data) && lv.transfers_data.length > 0
        ? lv.transfers_data
        : lv.transfer_data && Object.keys(lv.transfer_data).length > 0
          ? [lv.transfer_data]
          : [];

    return {
      voucher: {
        id: lv.id,
        store_id: lv.store_id,
        trip_id: lv.trip_id || null,
        source_table: 'travel_vouchers',
        public_token: linkedPublicToken,
        voucher_code: lv.voucher_number || `VCH-${String(lv.id).slice(0, 6).toUpperCase()}`,
        voucher_type: lv.voucher_type || 'flight',
        template: mirrorTemplate,
        destination: lv.title || 'Voucher de Viagem',
        cover_image_url: mirrorCoverUrl,
        passengers: paxList,
        flights: flightsList,
        hotels: hotelsList,
        transfers: transfersList,
        tours: Array.isArray(lv.tours_data) ? lv.tours_data : [],
        itinerary: Array.isArray(lv.itinerary_data) ? lv.itinerary_data : [],
        emergency_contacts: mirrorContacts,
        insurance: mirrorInsurance,
        observations: lv.observations || null,
        studio_config: mirrorStudioConfig,
        trip: linkedTrip,
        store: storeInfo,
        created_at: lv.created_at,
        updated_at: lv.updated_at,
      },
      availableTrips,
    };
  });

export const SaveVoucherStudioSchema = z.object({
  id: z.string().uuid(),
  source_table: z.enum(['tourism_vouchers', 'travel_vouchers']).optional(),
  trip_id: z.string().uuid().nullable().optional(),
  voucher_type: z.string().optional(),
  template: z.enum(['a4-boarding', 'editorial-clean', 'executive-dark', 'story-916']).optional(),
  destination: z.string().min(1),
  cover_image_url: z.string().nullable().optional(),
  passengers: z.array(z.record(z.any())).default([]),
  flights: z.array(z.record(z.any())).default([]),
  hotels: z.array(z.record(z.any())).default([]),
  transfers: z.array(z.record(z.any())).default([]),
  tours: z.array(z.record(z.any())).default([]),
  itinerary: z.array(z.record(z.any())).default([]),
  emergency_contacts: z.array(z.record(z.any())).default([]),
  insurance: z.record(z.any()).optional().default({}),
  observations: z.string().nullable().optional(),
  studio_config: z.record(z.any()).optional().default({}),
});

export const saveVoucherStudio = createServerFn({ method: 'POST' })
  .validator(SaveVoucherStudioSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const nowIso = new Date().toISOString();
    const effectiveTemplate = data.template || 'a4-boarding';
    const dbTemplate = mapStudioTemplateToDbColumn(effectiveTemplate);
    const dbVoucherType = mapVoucherTypeToTourismColumn(data.voucher_type);
    const mergedInsurance = {
      ...(data.insurance || {}),
      studio_config: {
        ...DEFAULT_STUDIO_CONFIG,
        ...(data.studio_config || {}),
        pdf_template: effectiveTemplate,
      },
    };

    // 1. Tentar atualizar tourism_vouchers diretamente se for tourism_vouchers
    if (data.source_table !== 'travel_vouchers') {
      const { data: updatedTv, error: tvErr } = await db
        .from('tourism_vouchers')
        .update({
          trip_id: data.trip_id ?? undefined,
          voucher_type: dbVoucherType,
          template: dbTemplate,
          destination: data.destination.trim(),
          cover_image_url: data.cover_image_url ?? null,
          passengers: data.passengers,
          flights: data.flights,
          hotels: data.hotels,
          transfers: data.transfers,
          tours: data.tours,
          itinerary: data.itinerary,
          emergency_contacts: data.emergency_contacts,
          insurance: mergedInsurance,
          observations: data.observations ?? null,
          updated_at: nowIso,
        })
        .eq('id', data.id)
        .eq('store_id', storeId)
        .select('id, public_token, voucher_code')
        .maybeSingle();

      if (updatedTv) {
        return {
          success: true,
          id: updatedTv.id,
          public_token: updatedTv.public_token || null,
          voucher_code: updatedTv.voucher_code,
        };
      }
      if (tvErr && data.source_table === 'tourism_vouchers') {
        throw new Error('Erro ao salvar voucher: ' + tvErr.message);
      }
    }

    // 2. Atualizar travel_vouchers e sincronizar com tourism_vouchers se houver trip_id
    const primaryPax = data.passengers[0] || {};
    const lvPayload: Record<string, any> = {
      trip_id: data.trip_id ?? null,
      voucher_type: data.voucher_type || 'package',
      title: data.destination.trim(),
      passenger_name: String(primaryPax.name || 'Viajante').trim(),
      passenger_document: primaryPax.document || null,
      flight_data: data.flights[0] || {},
      hotel_data: data.hotels[0] || {},
      transfer_data: data.transfers[0] || {},
      passengers_data: data.passengers,
      flights_data: data.flights,
      hotels_data: data.hotels,
      transfers_data: data.transfers,
      tours_data: data.tours,
      itinerary_data: data.itinerary,
      observations: data.observations ?? null,
      updated_at: nowIso,
    };

    const { result: { data: updatedLv, error: lvErr } } = await writeWithMissingColumnFallback(
      lvPayload,
      (payload) =>
        db
          .from('travel_vouchers')
          .update(payload)
          .eq('id', data.id)
          .eq('store_id', storeId)
          .select('id, voucher_number, trip_id, qr_code_hash')
          .maybeSingle(),
    );

    if (lvErr || !updatedLv) {
      throw new Error('Erro ao salvar voucher: ' + (lvErr?.message || 'registro não encontrado'));
    }

    let resolvedPublicToken: string | null = null;
    if (updatedLv.trip_id) {
      const { data: existingMirror } = await db
        .from('tourism_vouchers')
        .select('id, public_token')
        .eq('trip_id', updatedLv.trip_id)
        .eq('store_id', storeId)
        .eq('voucher_code', updatedLv.voucher_number)
        .maybeSingle();

      if (existingMirror) {
        resolvedPublicToken = existingMirror.public_token;
        await db
          .from('tourism_vouchers')
          .update({
            voucher_type: dbVoucherType,
            template: dbTemplate,
            destination: data.destination.trim(),
            cover_image_url: data.cover_image_url ?? null,
            passengers: data.passengers,
            flights: data.flights,
            hotels: data.hotels,
            transfers: data.transfers,
            tours: data.tours,
            itinerary: data.itinerary,
            emergency_contacts: data.emergency_contacts,
            insurance: mergedInsurance,
            observations: data.observations ?? null,
            updated_at: nowIso,
          })
          .eq('id', existingMirror.id);
      } else {
        resolvedPublicToken = `vch_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        await db.from('tourism_vouchers').insert({
          store_id: storeId,
          trip_id: updatedLv.trip_id,
          public_token: resolvedPublicToken,
          voucher_code: updatedLv.voucher_number,
          voucher_type: dbVoucherType,
          template: dbTemplate,
          destination: data.destination.trim(),
          cover_image_url: data.cover_image_url ?? null,
          passengers: data.passengers,
          flights: data.flights,
          hotels: data.hotels,
          transfers: data.transfers,
          tours: data.tours,
          itinerary: data.itinerary,
          emergency_contacts: data.emergency_contacts,
          insurance: mergedInsurance,
          observations: data.observations ?? null,
        });
      }
    }

    return {
      success: true,
      id: updatedLv.id,
      public_token: resolvedPublicToken,
      voucher_code: updatedLv.voucher_number,
    };
  });

export const createDraftVoucherForStudio = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        store_id: z.string().uuid().optional(),
        trip_id: z.string().uuid().nullable().optional(),
        destination: z.string().optional(),
        passenger_name: z.string().optional(),
        voucher_type: voucherTypeEnum.optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    const voucherNumber = `VCH-${randomSuffix}-${Date.now().toString().slice(-4)}`;
    const qrHash = createHash('sha256')
      .update(`${storeId}_${voucherNumber}_${Date.now()}`)
      .digest('hex');

    const title = (data?.destination || 'Novo Voucher de Viagem').trim();
    const passengerName = (data?.passenger_name || 'Viajante Titular').trim();

    if (data?.trip_id) {
      const publicToken = `vch_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const { data: tv, error: tvErr } = await db
        .from('tourism_vouchers')
        .insert({
          store_id: storeId,
          trip_id: data.trip_id,
          public_token: publicToken,
          voucher_code: voucherNumber,
          voucher_type: mapVoucherTypeToTourismColumn(data.voucher_type),
          template: 'a4-boarding',
          destination: title,
          passengers: [{ name: passengerName }],
          flights: [],
          hotels: [],
          transfers: [],
          tours: [],
          itinerary: [],
          emergency_contacts: [],
          insurance: { studio_config: DEFAULT_STUDIO_CONFIG },
        })
        .select('id, voucher_code, public_token')
        .single();

      if (tvErr || !tv) {
        throw new Error('Erro ao criar voucher da viagem: ' + (tvErr?.message || 'desconhecido'));
      }
      return {
        id: tv.id,
        voucher_number: tv.voucher_code,
        public_token: tv.public_token,
      };
    }

    const { data: lv, error: lvErr } = await db
      .from('travel_vouchers')
      .insert({
        store_id: storeId,
        trip_id: null,
        voucher_number: voucherNumber,
        voucher_type: data?.voucher_type || 'package',
        title,
        passenger_name: passengerName,
        qr_code_hash: qrHash,
        flight_data: {},
        hotel_data: {},
        transfer_data: {},
        passengers_data: [{ name: passengerName }],
        status: 'issued',
      })
      .select('id, voucher_number')
      .single();

    if (lvErr || !lv) {
      throw new Error('Erro ao criar rascunho de voucher: ' + (lvErr?.message || 'desconhecido'));
    }

    return {
      id: lv.id,
      voucher_number: lv.voucher_number,
      public_token: null,
    };
  });

export const createAndLinkTripForVoucher = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      voucherId: z.string().uuid(),
      destination: z.string().min(2),
      clientName: z.string().min(2),
      clientEmail: z.string().optional().nullable(),
      clientPhone: z.string().optional().nullable(),
      clientDocument: z.string().optional().nullable(),
      travelStartDate: z.string().optional().nullable(),
      travelEndDate: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const randSuffix = randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
    const tripNumber = `TRIP-${new Date().getFullYear()}-${randSuffix}`;

    const { data: createdTrip, error: tripErr } = await db
      .from('tourism_trips')
      .insert({
        store_id: storeId,
        trip_number: tripNumber,
        title: data.destination.trim(),
        destination_city: data.destination.trim(),
        client_name: data.clientName.trim(),
        client_email: data.clientEmail?.trim() || null,
        client_whatsapp: data.clientPhone?.trim() || null,
        client_document: data.clientDocument?.trim() || null,
        travel_start_date: data.travelStartDate || null,
        travel_end_date: data.travelEndDate || null,
        status: 'confirmed',
      })
      .select('id, trip_number, title, destination_city, client_name, travel_start_date, travel_end_date')
      .single();

    if (tripErr || !createdTrip) {
      throw new Error('Erro ao criar viagem para o cliente: ' + (tripErr?.message || 'desconhecido'));
    }

    // Registrar passageiro titular em trip_passengers para visibilidade automática em Minhas Viagens
    await db
      .from('trip_passengers')
      .insert({
        store_id: storeId,
        trip_id: createdTrip.id,
        full_name: data.clientName.trim(),
        email: data.clientEmail?.trim() || null,
        phone: data.clientPhone?.trim() || null,
        document: data.clientDocument?.trim() || null,
        is_lead: true,
      })
      .then(() => {});

    // Vincular travel_vouchers -> tourism_vouchers
    const { data: lv } = await db
      .from('travel_vouchers')
      .select('*')
      .eq('id', data.voucherId)
      .eq('store_id', storeId)
      .maybeSingle();

    let publicToken: string | null = null;
    if (lv) {
      await db
        .from('travel_vouchers')
        .update({ trip_id: createdTrip.id, updated_at: new Date().toISOString() })
        .eq('id', lv.id);

      publicToken = `vch_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      await db.from('tourism_vouchers').insert({
        store_id: storeId,
        trip_id: createdTrip.id,
        public_token: publicToken,
        voucher_code: lv.voucher_number,
        voucher_type: mapVoucherTypeToTourismColumn(lv.voucher_type),
        template: 'a4-boarding',
        destination: data.destination.trim(),
        passengers: Array.isArray(lv.passengers_data) && lv.passengers_data.length > 0
          ? lv.passengers_data
          : [{ name: data.clientName.trim(), document: data.clientDocument || undefined }],
        flights: lv.flights_data || [],
        hotels: lv.hotels_data || [],
        transfers: lv.transfers_data || [],
        tours: lv.tours_data || [],
        itinerary: lv.itinerary_data || [],
        insurance: { studio_config: DEFAULT_STUDIO_CONFIG },
      });
    } else {
      const { data: tv } = await db
        .from('tourism_vouchers')
        .update({ trip_id: createdTrip.id, updated_at: new Date().toISOString() })
        .eq('id', data.voucherId)
        .eq('store_id', storeId)
        .select('public_token')
        .maybeSingle();
      publicToken = tv?.public_token || null;
    }

    return {
      trip: createdTrip,
      public_token: publicToken,
    };
  });

export const CreateExtraTourVoucherSchema = z.object({
  tripId: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  title: z.string().min(2).max(200),
  tours: z
    .array(
      z.object({
        title: z.string().min(1),
        date: z.string().optional().nullable(),
        start_time: z.string().optional().nullable(),
        pickup_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        duration: z.string().optional().nullable(),
        location: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        city: z.string().optional().nullable(),
        meeting_point: z.string().optional().nullable(),
        supplier: z.string().optional().nullable(),
        contact_name: z.string().optional().nullable(),
        contact_phone: z.string().optional().nullable(),
        confirmation_code: z.string().optional().nullable(),
        description: z.string().optional().nullable(),
        full_itinerary: z.string().optional().nullable(),
        included: z.array(z.string()).optional().nullable(),
        inclusions: z.array(z.string()).optional().nullable(),
        what_to_bring: z.array(z.string()).optional().nullable(),
        recommendations: z.array(z.string()).optional().nullable(),
        assigned_room_numbers: z.array(z.string()).optional().nullable(),
        assigned_passenger_names: z.array(z.string()).optional().nullable(),
        observations: z.string().optional().nullable(),
      }),
    )
    .min(1),
  itinerary: z.array(z.record(z.string(), z.any())).optional().default([]),
  passengers: z.array(z.record(z.string(), z.any())).optional().default([]),
  emergencyContacts: z
    .array(
      z.object({
        name: z.string(),
        category: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
        whatsapp: z.boolean().optional(),
        is24h: z.boolean().optional(),
      }),
    )
    .optional()
    .default([]),
  observations: z.string().optional().nullable(),
  attachedDocument: z
    .object({
      title: z.string().min(1),
      fileUrl: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

/**
 * Emite um Voucher Extra de Passeio / Experiência vinculado a uma viagem existente,
 * preservando integralmente voos, hotéis e o voucher principal, enquanto adiciona o
 * passeio e seus contatos ao dossiê e ao Portal do Viajante.
 */
export const createExtraTourVoucherForTrip = createServerFn({ method: 'POST' })
  .validator(CreateExtraTourVoucherSchema)
  .handler(async ({ data }): Promise<{
    success: boolean;
    voucherId: string;
    voucherCode: string;
    publicToken: string;
    voucherUrl: string;
  }> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: trip, error: tripErr } = await db
      .from('tourism_trips')
      .select('id, store_id, client_name, client_document, destination_city, tours, portal_content')
      .eq('id', data.tripId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error('Viagem não encontrada ou acesso negado.');
    }

    const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    const voucherCode = `VCH-PAS-${randomSuffix}-${Date.now().toString().slice(-4)}`;
    const publicToken = `vch_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const qrHash = createHash('sha256')
      .update(`${storeId}_${voucherCode}_${Date.now()}`)
      .digest('hex');

    const normalizedTours = data.tours.map((t) => ({
      ...t,
      inclusions: t.inclusions?.length ? t.inclusions : t.included || [],
      included: t.included?.length ? t.included : t.inclusions || [],
      recommendations: t.recommendations?.length ? t.recommendations : t.what_to_bring || [],
      what_to_bring: t.what_to_bring?.length ? t.what_to_bring : t.recommendations || [],
    }));

    const leadPaxName =
      (data.passengers?.[0]?.name as string | undefined)?.trim() ||
      trip.client_name ||
      'Viajante';

    const travelVoucherPayload = {
      store_id: storeId,
      trip_id: trip.id,
      voucher_number: voucherCode,
      voucher_type: 'tour',
      title: data.title.trim(),
      passenger_name: leadPaxName,
      passenger_document: trip.client_document || null,
      qr_code_hash: qrHash,
      tours_data: normalizedTours,
      itinerary_data: data.itinerary || [],
      passengers_data: data.passengers || [],
      observations: data.observations || null,
      status: 'issued',
    };

    await writeWithMissingColumnFallback(travelVoucherPayload, (payload) =>
      db.from('travel_vouchers').insert(payload).select('id').single(),
    );

    const tourismVoucherPayload = {
      store_id: storeId,
      trip_id: trip.id,
      public_token: publicToken,
      voucher_code: voucherCode,
      voucher_type: 'tour',
      template: 'a4-boarding',
      destination: data.title.trim() || trip.destination_city || 'Experiência & Passeio',
      passengers: data.passengers || [],
      flights: [],
      hotels: [],
      transfers: [],
      tours: normalizedTours,
      itinerary: data.itinerary || [],
      emergency_contacts: data.emergencyContacts || [],
      notes: data.observations || null,
      status: 'issued',
      insurance: {
        studio_config: {
          ...DEFAULT_STUDIO_CONFIG,
          voucher_title: data.title.trim(),
        },
      },
    };

    const { result: tvRes } = await writeWithMissingColumnFallback(tourismVoucherPayload, (payload) =>
      db.from('tourism_vouchers').insert(payload).select('id, public_token').single(),
    );

    if (tvRes.error || !tvRes.data) {
      throw new Error('Erro ao emitir voucher extra de passeio: ' + (tvRes.error?.message || 'falha desconhecida'));
    }

    // Mescla não-destrutiva em tourism_trips.tours e portal_content.local_contacts
    const existingTours = Array.isArray(trip.tours) ? trip.tours : [];
    const seenKeys = new Set(
      existingTours.map((t: any) => `${String(t?.title || t?.name || '').trim().toLowerCase()}::${String(t?.date || '')}`),
    );
    const mergedTours = [...existingTours];
    for (const nt of normalizedTours) {
      const k = `${nt.title.trim().toLowerCase()}::${String(nt.date || '')}`;
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        mergedTours.push({
          ...nt,
          voucher_code: voucherCode,
          voucher_token: publicToken,
        });
      }
    }

    const portalContent =
      trip.portal_content && typeof trip.portal_content === 'object' ? { ...(trip.portal_content as Record<string, any>) } : {};
    const existingContacts = Array.isArray(portalContent.local_contacts) ? portalContent.local_contacts : [];
    const nextContacts = [...existingContacts];
    for (const nt of normalizedTours) {
      if (nt.contact_phone) {
        nextContacts.push({
          name: nt.contact_name || nt.supplier || nt.title,
          role: 'Receptivo / Passeio',
          phone: nt.contact_phone,
          whatsapp: true,
        });
      }
    }
    for (const ec of data.emergencyContacts || []) {
      if (ec.phone) {
        nextContacts.push({
          name: ec.name,
          role: ec.category || 'Apoio do Passeio',
          phone: ec.phone,
          whatsapp: Boolean(ec.whatsapp),
        });
      }
    }

    await db
      .from('tourism_trips')
      .update({
        tours: mergedTours,
        portal_content: {
          ...portalContent,
          local_contacts: nextContacts,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', trip.id)
      .eq('store_id', storeId);

    if (data.attachedDocument?.fileUrl) {
      await db.from('travel_trip_official_documents').insert({
        store_id: storeId,
        trip_id: trip.id,
        doc_category: 'operator_confirmation',
        reservation_code: voucherCode,
        title: data.attachedDocument.title,
        original_pdf_url: data.attachedDocument.fileUrl,
        is_visible_to_client: true,
      });
    }

    const { recordTripVersionAndTelemetry } = await import('@/lib/travel/trip-audit-recorder.server');
    await recordTripVersionAndTelemetry({
      supabase: db,
      tripId: trip.id,
      storeId,
      actorId: identity.id,
      actorName: identity.fullName || 'Equipe',
      source: 'extra_tour_voucher',
      summary: `Voucher extra de passeio emitido: ${data.title.trim()} (${voucherCode})`,
      explicitChanges: [
        {
          field: `vouchers.${voucherCode}`,
          label: 'Voucher Extra de Passeio',
          before: '—',
          after: normalizedTours.map((t) => t.title).join(', '),
        },
      ],
    });

    return {
      success: true,
      voucherId: tvRes.data.id,
      voucherCode,
      publicToken: tvRes.data.public_token || publicToken,
      voucherUrl: `/voucher/${tvRes.data.public_token || publicToken}`,
    };
  });

export const ReplaceTripReaccommodationSchema = z.object({
  tripId: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  replaceFlights: z.boolean().default(true),
  replaceHotels: z.boolean().default(false),
  replaceTransfers: z.boolean().default(false),
  replaceTours: z.boolean().default(false),
  targetVoucherId: z.string().uuid().optional().nullable(),
  flights: z.array(z.record(z.string(), z.any())).optional().default([]),
  hotels: z.array(z.record(z.string(), z.any())).optional().default([]),
  transfers: z.array(z.record(z.string(), z.any())).optional().default([]),
  tours: z.array(z.record(z.string(), z.any())).optional().default([]),
  passengers: z.array(z.record(z.string(), z.any())).optional().default([]),
  reasonNote: z.string().optional().nullable(),
  attachedDocument: z
    .object({
      title: z.string().min(1),
      fileUrl: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

/**
 * Aplica reacomodação ou substituição seletiva (voos, hotéis, transfers ou voucher alvo)
 * preservando passageiros, financeiro, contratos e vouchers extras de passeios.
 */
export const applyReaccommodationToTrip = createServerFn({ method: 'POST' })
  .validator(ReplaceTripReaccommodationSchema)
  .handler(async ({ data }): Promise<{
    success: boolean;
    tripId: string;
    voucherToken: string;
    voucherUrl: string;
  }> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: trip, error: tripErr } = await db
      .from('tourism_trips')
      .select('id, store_id, notes, flights, hotels, transfers, tours')
      .eq('id', data.tripId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error('Viagem não encontrada ou acesso negado.');
    }

    const nowIso = new Date().toISOString();
    const tripPatch: Record<string, any> = { updated_at: nowIso };
    const voucherPatch: Record<string, any> = { updated_at: nowIso };

    if (data.replaceFlights) {
      tripPatch.flights = data.flights;
      voucherPatch.flights = data.flights;
    }
    if (data.replaceHotels) {
      tripPatch.hotels = data.hotels;
      voucherPatch.hotels = data.hotels;
    }
    if (data.replaceTransfers) {
      tripPatch.transfers = data.transfers;
      voucherPatch.transfers = data.transfers;
    }
    if (data.replaceTours) {
      tripPatch.tours = data.tours;
      voucherPatch.tours = data.tours;
    }
    if (data.reasonNote?.trim()) {
      const existingNotes = trip.notes ? `${trip.notes}\n\n` : '';
      tripPatch.notes = `${existingNotes}[Reacomodação ${nowIso.slice(0, 10)}] ${data.reasonNote.trim()}`;
    }

    const { error: updTripErr } = await db
      .from('tourism_trips')
      .update(tripPatch)
      .eq('id', trip.id)
      .eq('store_id', storeId);

    if (updTripErr) {
      throw new Error('Erro ao substituir dados na viagem: ' + updTripErr.message);
    }

    let voucherToken = '';
    if (data.targetVoucherId) {
      const targetPatch = { ...voucherPatch };
      if (data.passengers.length > 0) targetPatch.passengers = data.passengers;
      const { data: updatedVoucher } = await db
        .from('tourism_vouchers')
        .update(targetPatch)
        .eq('id', data.targetVoucherId)
        .eq('trip_id', trip.id)
        .eq('store_id', storeId)
        .select('public_token')
        .maybeSingle();
      voucherToken = updatedVoucher?.public_token || '';
    } else {
      const { data: mainVouchers } = await db
        .from('tourism_vouchers')
        .update(voucherPatch)
        .eq('trip_id', trip.id)
        .eq('store_id', storeId)
        .neq('voucher_type', 'tour')
        .neq('voucher_type', 'activity')
        .select('public_token');
      voucherToken = mainVouchers?.[0]?.public_token || '';
    }

    // Sincronizar localizadores aéreos atualizados em travel_trip_confirmation_items
    if (data.replaceFlights && data.flights.length > 0) {
      const seenLocators = new Set<string>();
      const flightLocators: Array<{ providerName: string; locatorCode: string }> = [];
      for (const fl of data.flights) {
        for (const cand of [fl?.airline_locator, fl?.gds_locator, fl?.locator]) {
          const code = typeof cand === 'string' ? cand.trim().toUpperCase() : '';
          if (code.length >= 5 && !seenLocators.has(code)) {
            seenLocators.add(code);
            flightLocators.push({
              providerName: String(fl?.airline || fl?.airline_name || 'Cia Aérea'),
              locatorCode: code,
            });
          }
        }
      }
      if (flightLocators.length > 0) {
        await db
          .from('trip_confirmation_items')
          .delete()
          .eq('trip_id', trip.id)
          .eq('store_id', storeId)
          .eq('item_type', 'flight');

        await db.from('trip_confirmation_items').insert(
          flightLocators.map((loc) => ({
            store_id: storeId,
            trip_id: trip.id,
            item_type: 'flight',
            provider_name: loc.providerName,
            locator_code: loc.locatorCode,
            status: 'confirmed',
          })),
        );
      }
    }

    if (data.attachedDocument?.fileUrl) {
      await db.from('travel_trip_official_documents').insert({
        store_id: storeId,
        trip_id: trip.id,
        doc_category: 'operator_confirmation',
        title: data.attachedDocument.title,
        original_pdf_url: data.attachedDocument.fileUrl,
        is_visible_to_client: true,
      });
    }

    const { recordTripVersionAndTelemetry } = await import('@/lib/travel/trip-audit-recorder.server');
    await recordTripVersionAndTelemetry({
      supabase: db,
      tripId: trip.id,
      storeId,
      actorId: identity.id,
      actorName: identity.fullName || 'Equipe',
      source: 'reaccommodation',
      summary: data.reasonNote?.trim() || 'Reacomodação / substituição aplicada via OCR',
      beforeSnapshot: trip,
      afterSnapshot: tripPatch,
    });

    return {
      success: true,
      tripId: trip.id,
      voucherToken,
      voucherUrl: voucherToken ? `/voucher/${voucherToken}` : '',
    };
  });

/**
 * Exclui um voucher obsoleto ou substituído da viagem (tourism_vouchers + travel_vouchers).
 */
export const deleteTripVoucherById = createServerFn({ method: 'POST' })
  .validator(z.object({ tripId: z.string().uuid(), voucherId: z.string().uuid(), storeId: z.string().uuid().optional() }))
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: tv } = await db
      .from('tourism_vouchers')
      .select('id, voucher_code')
      .eq('id', data.voucherId)
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (!tv) throw new Error('Voucher não encontrado.');

    const { error: delErr } = await db
      .from('tourism_vouchers')
      .delete()
      .eq('id', tv.id)
      .eq('store_id', storeId);

    if (delErr) throw new Error('Erro ao excluir voucher: ' + delErr.message);

    if (tv.voucher_code) {
      await db
        .from('travel_vouchers')
        .delete()
        .eq('trip_id', data.tripId)
        .eq('store_id', storeId)
        .eq('voucher_number', tv.voucher_code);
    }

    const { recordTripVersionAndTelemetry } = await import('@/lib/travel/trip-audit-recorder.server');
    await recordTripVersionAndTelemetry({
      supabase: db,
      tripId: data.tripId,
      storeId,
      actorId: identity.id,
      actorName: identity.fullName || 'Equipe',
      source: 'voucher_delete',
      summary: `Voucher removido: ${tv.voucher_code || tv.id}`,
      explicitChanges: [
        {
          field: `vouchers.${tv.voucher_code || tv.id}`,
          label: 'Exclusão de Voucher',
          before: tv.voucher_code || tv.id,
          after: 'Removido',
        },
      ],
    });

    return { success: true };
  });

export const toggleVoucherClientReleaseFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      voucherId: z.string().uuid(),
      sourceTable: z.enum(['tourism_vouchers', 'travel_vouchers']).default('travel_vouchers'),
      tripId: z.string().uuid().optional().nullable(),
      released: z.boolean(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.storeId || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const nowIso = new Date().toISOString();

    let resolvedTripId = data.tripId || null;
    let pairedCode: string | null = null;
    const selectCols = data.sourceTable === 'tourism_vouchers' ? 'id, trip_id, voucher_code' : 'id, trip_id, voucher_number';
    const { data: row, error: lookupErr } = await db
      .from(data.sourceTable)
      .select(selectCols)
      .eq('id', data.voucherId)
      .eq('store_id', storeId)
      .maybeSingle();
    if (lookupErr) throw new Error('Erro ao consultar voucher: ' + lookupErr.message);
    if (!row) throw new Error('Voucher não encontrado.');
    if (!resolvedTripId && (row as any).trip_id) resolvedTripId = (row as any).trip_id;
    pairedCode = (row as any).voucher_code || (row as any).voucher_number || null;

    // Atualiza coluna dedicada (tolera apenas coluna ausente pré-migration 42703)
    const { error: updErr } = await db
      .from(data.sourceTable)
      .update({
        is_released_to_client: data.released,
        released_to_client_at: data.released ? nowIso : null,
        released_by: data.released ? identity.id : null,
      })
      .eq('id', data.voucherId)
      .eq('store_id', storeId);
    if (updErr && updErr.code !== '42703' && !String(updErr.message || '').includes('does not exist')) {
      throw new Error('Erro ao atualizar liberação do voucher: ' + updErr.message);
    }

    // Sincroniza registro espelho na outra tabela (evita dessincronia de trava)
    const syncedIds = new Set<string>([data.voucherId]);
    if (resolvedTripId && pairedCode) {
      const otherTable = data.sourceTable === 'tourism_vouchers' ? 'travel_vouchers' : 'tourism_vouchers';
      const codeCol = otherTable === 'tourism_vouchers' ? 'voucher_code' : 'voucher_number';
      const { data: pairedRows } = await db
        .from(otherTable)
        .select('id')
        .eq('trip_id', resolvedTripId)
        .eq('store_id', storeId)
        .eq(codeCol, pairedCode);
      for (const pr of pairedRows || []) {
        syncedIds.add(String(pr.id));
        await db
          .from(otherTable)
          .update({
            is_released_to_client: data.released,
            released_to_client_at: data.released ? nowIso : null,
            released_by: data.released ? identity.id : null,
          })
          .eq('id', pr.id)
          .eq('store_id', storeId)
          .then(() => undefined, () => undefined);
      }
    }

    // Sincroniza espelho em portal_content.released_voucher_ids (garante funcionamento imediato)
    if (resolvedTripId) {
      const { data: tripRow } = await db
        .from('tourism_trips')
        .select('id, portal_content')
        .eq('id', resolvedTripId)
        .eq('store_id', storeId)
        .maybeSingle();
      if (tripRow) {
        const pc =
          tripRow.portal_content && typeof tripRow.portal_content === 'object'
            ? { ...(tripRow.portal_content as Record<string, any>) }
            : {};
        const currentIds = new Set<string>(
          Array.isArray(pc.released_voucher_ids)
            ? pc.released_voucher_ids.map((id: any) => String(id))
            : [],
        );
        for (const sid of syncedIds) {
          if (data.released) {
            currentIds.add(sid);
          } else {
            currentIds.delete(sid);
          }
        }
        pc.released_voucher_ids = Array.from(currentIds);
        const { error: pcErr } = await db
          .from('tourism_trips')
          .update({ portal_content: pc })
          .eq('id', resolvedTripId)
          .eq('store_id', storeId);
        if (pcErr) throw new Error('Erro ao sincronizar liberação no portal: ' + pcErr.message);
      }
    }

    return {
      success: true,
      voucherId: data.voucherId,
      isReleasedToClient: data.released,
      releasedAt: data.released ? nowIso : null,
    };
  });


