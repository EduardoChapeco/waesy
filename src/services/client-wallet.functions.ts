import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerClient } from '@/lib/supabase';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';
import type { ClientWalletPass, TripMemory } from '@/types/client-wallet';

export const listClientWalletPasses = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      clientId: z.string().uuid().optional(),
      tripId: z.string().uuid().optional(),
    }).optional()
  )
  .handler(async ({ data }): Promise<ClientWalletPass[]> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para acessar passes da carteira.");
    }

    const db = getServerClient();
    const isStaffScope =
      Boolean((identity as any).isPlatformAdmin) ||
      identity.role === "platform_admin" ||
      identity.role === "master" ||
      identity.role !== "customer";

    let query = db
      .from('client_wallet_passes')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    if (isStaffScope) {
      const targetStoreId = data?.storeId || identity.store_id;
      if (!targetStoreId) {
        throw new Error("Identificador da loja não fornecido.");
      }
      assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], targetStoreId);
      query = query.eq('store_id', targetStoreId);
    } else {
      query = query.eq('client_id', identity.id);
    }

    if (data?.clientId && isStaffScope) {
      query = query.eq('client_id', data.clientId);
    }
    if (data?.tripId) {
      query = query.eq('trip_id', data.tripId);
    }

    const { data: rows, error } = await query;
    if (error) throw new Error(`Erro ao carregar passes da carteira: ${error.message}`);
    return (rows as any[]) || [];
  });

export const createWalletPass = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      client_id: z.string().uuid().optional().nullable(),
      trip_id: z.string().uuid().optional().nullable(),
      pass_type: z.enum(['boarding_pass', 'ticket', 'insurance', 'voucher']),
      title: z.string().min(2),
      subtitle: z.string().optional().nullable(),
      barcode_value: z.string().min(3),
      color: z.string().default('var(--color-slate-900)'),
      expires_at: z.string().optional().nullable(),
      metadata: z.record(z.any()).optional().default({}),
    })
  )
  .handler(async ({ data }): Promise<ClientWalletPass> => {
    const identity = await getServerIdentity();
    const effectiveStoreId = data.store_id || identity.store_id;
    if (!effectiveStoreId) {
      throw new Error("Identificador da loja não fornecido.");
    }
    assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], effectiveStoreId);

    const db = getServerClient();
    const { data: row, error } = await db
      .from('client_wallet_passes')
      .insert({
        store_id: effectiveStoreId,
        client_id: data.client_id,
        trip_id: data.trip_id,
        pass_type: data.pass_type,
        title: data.title,
        subtitle: data.subtitle,
        barcode_value: data.barcode_value,
        color: data.color,
        status: 'active',
        expires_at: data.expires_at,
        metadata: data.metadata,
      })
      .select()
      .single();

    if (error) throw new Error(`Erro ao emitir passe digital: ${error.message}`);
    return row as any;
  });

export const listTripMemories = createServerFn({ method: 'GET' })
  .validator(z.object({ tripId: z.string().uuid() }))
  .handler(async ({ data }): Promise<TripMemory[]> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para acessar memórias da viagem.");
    }
    const db = getServerClient();
    const { data: trip } = await db
      .from('tourism_trips')
      .select('id, store_id, customer_id, client_email')
      .eq('id', data.tripId)
      .maybeSingle();
    if (!trip) {
      throw new Error("Viagem não encontrada.");
    }
    const isTripCustomer =
      trip.customer_id === identity.id ||
      (Boolean(identity.email) &&
        String(trip.client_email || '').trim().toLowerCase() === String(identity.email).trim().toLowerCase());
    if (!isTripCustomer) {
      assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], trip.store_id);
    }

    const { data: rows, error } = await db
      .from('trip_memories')
      .select('*')
      .eq('trip_id', data.tripId)
      .order('taken_at', { ascending: false });

    if (error) throw new Error(`Erro ao buscar memórias da viagem: ${error.message}`);
    return (rows as any[]) || [];
  });

export const addTripMemory = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      trip_id: z.string().uuid(),
      uploader_name: z.string().default('Viajante'),
      media_url: z.string().url(),
      media_type: z.enum(['image', 'video']).default('image'),
      caption: z.string().optional().nullable(),
      location_name: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }): Promise<TripMemory> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para registrar memória da viagem.");
    }
    const db = getServerClient();
    const { data: trip } = await db
      .from('tourism_trips')
      .select('id, store_id, customer_id, client_email')
      .eq('id', data.trip_id)
      .maybeSingle();
    if (!trip) {
      throw new Error("Viagem não encontrada.");
    }
    const isTripCustomer =
      trip.customer_id === identity.id ||
      (Boolean(identity.email) &&
        String(trip.client_email || '').trim().toLowerCase() === String(identity.email).trim().toLowerCase());
    if (!isTripCustomer) {
      assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], trip.store_id);
    }

    const { data: row, error } = await db
      .from('trip_memories')
      .insert({
        store_id: trip.store_id || null,
        trip_id: data.trip_id,
        uploader_name: data.uploader_name,
        media_url: data.media_url,
        media_type: data.media_type,
        caption: data.caption,
        location_name: data.location_name,
      })
      .select()
      .single();

    if (error) throw new Error(`Erro ao adicionar memória da viagem: ${error.message}`);
    return row as any;
  });
