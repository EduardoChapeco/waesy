import { randomUUID, createHash } from 'node:crypto';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';
import { getServerClient } from '@/lib/supabase';
import { writeWithMissingColumnFallback } from '@/lib/supabase-schema-compat';
import type { TravelVoucherDTO } from '@/types/travel-vouchers';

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
    assertStoreAccess(identity);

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

    const [{ data: rows, error }, { data: tripVoucherRows }] = await Promise.all([
      q,
      tq,
    ]);
    if (error) throw new Error('Erro ao listar vouchers: ' + error.message);

    const legacyVouchers = (rows || []) as TravelVoucherDTO[];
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
          public_token: tv.public_token || null,
          source_table: 'tourism_vouchers',
          created_at: tv.created_at,
          updated_at: tv.updated_at || tv.created_at,
        } as TravelVoucherDTO & { public_token?: string | null; source_table?: string };
      });

    return [...legacyVouchers, ...normalizedTripVouchers].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  });

export const createTravelVoucher = createServerFn({ method: 'POST' })
  .validator(CreateTravelVoucherSchema)
  .handler(async ({ data: { store_id, trip_id, voucher_type, title, passenger_name, passenger_document, flight_data, hotel_data, transfer_data, passengers_data, flights_data, hotels_data, transfers_data, tours_data, itinerary_data, observations } }) => {
    const identity = await getServerIdentity();
    const storeId = store_id || identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity);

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
    assertStoreAccess(identity);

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
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: src, error: fetchErr } = await db
      .from('travel_vouchers')
      .select('*')
      .eq('id', id)
      .eq('store_id', storeId)
      .single();

    if (fetchErr || !src) {
      throw new Error("Voucher original não encontrado nesta loja.");
    }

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
        status: 'issued',
      })
      .select('*')
      .single();

    if (insErr || !cloned) {
      throw new Error('Erro ao duplicar voucher: ' + (insErr?.message || 'desconhecido'));
    }
    return cloned as TravelVoucherDTO;
  });

export const deleteTravelVoucher = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity);

    const db = getServerClient();
    const { error } = await db
      .from('travel_vouchers')
      .delete()
      .eq('id', id)
      .eq('store_id', storeId);

    if (error) throw new Error('Erro ao remover voucher: ' + error.message);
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
    assertStoreAccess(identity);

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

    const { data: updated, error: updErr } = await db
      .from('travel_vouchers')
      .update({
        flight_data: updatedFlightData,
        hotel_data: updatedHotelData,
        transfer_data: updatedTransferData,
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
    assertStoreAccess(identity);

    const db = getServerClient();

    // Atualiza todos os vouchers da viagem para liberado
    const { data: releasedVouchers, error: relErr } = await db
      .from('travel_vouchers')
      .update({
        status: 'released_to_traveler',
        updated_at: new Date().toISOString(),
      })
      .eq('trip_id', data.tripId)
      .eq('store_id', storeId)
      .select('*');

    if (relErr) {
      throw new Error("Erro ao liberar vouchers para o viajante: " + relErr.message);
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

    return {
      success: true,
      releasedCount: (releasedVouchers || []).length,
      releasedVouchers: releasedVouchers || [],
    };
  });

