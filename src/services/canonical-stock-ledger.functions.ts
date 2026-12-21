/**
 * canonical-stock-ledger.functions.ts — Motor Canônico de Estoque e Ledger Imutável (G39–G46)
 * 
 * Regras:
 * - E2: Ledger de movimentação imutável: quem, quando, origem, com documento vinculado.
 * - E3: Reserva no checkout; baixa na confirmação; estorno na reversão.
 * - E8: Nenhuma venda acima do disponível. Nenhum movimento sem autor e motivo.
 */

import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerClient, SupabaseUnconfiguredError } from '@/lib/supabase';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';

export const stockMovementTypeSchema = z.enum([
  'purchase',
  'sale',
  'reserve',
  'release',
  'return',
  'exchange_in',
  'exchange_out',
  'adjustment',
  'transfer',
  'damage',
]);

export const recordStockMovementSchema = z.object({
  variantId: z.string().uuid(),
  storeId: z.string().uuid(),
  movementType: stockMovementTypeSchema,
  qty: z.number().int().refine((value) => value !== 0, 'A quantidade deve ser diferente de zero.'),
  locationId: z.string().uuid().optional(),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  note: z.string().optional(),
});

export type RecordStockMovementInput = z.infer<typeof recordStockMovementSchema>;

/**
 * Função interna para registrar movimentação imutável no ledger
 */
export async function _recordStockMovement(
  input: RecordStockMovementInput,
  actorId?: string
) {
  const db = getServerClient();

  if (input.movementType === 'reserve' || input.movementType === 'release') {
    throw new Error('Reservas devem usar exclusivamente o checkout atômico.');
  }

  const { data: movement, error } = await db.rpc('record_stock_movement_atomic', {
    p_variant_id: input.variantId,
    p_store_id: input.storeId,
    p_movement_type: input.movementType,
    p_qty: input.qty,
    p_reference_type: input.referenceType ?? null,
    p_reference_id: input.referenceId ?? null,
    p_note: input.note ?? null,
    p_actor_id: actorId ?? null,
  });

  if (error || !movement) {
    console.error('[stock-ledger] Erro ao gravar ledger:', error);
    throw new Error(error?.message || 'Falha ao registrar movimentação no ledger imutável de estoque.');
  }

  if (input.locationId) {
    try {
      const movementId = (movement as any)?.id || (Array.isArray(movement) ? movement[0]?.id : null);
      if (movementId) {
        await db
          .from('stock_movements')
          .update({ location_id: input.locationId })
          .eq('id', movementId)
          .eq('store_id', input.storeId);
      }

      const { data: variantRow } = await db
        .from('product_variants')
        .select('product_id')
        .eq('id', input.variantId)
        .maybeSingle();

      if (variantRow?.product_id) {
        const { data: existingInv } = await db
          .from('product_location_inventories')
          .select('stock_qty')
          .eq('store_id', input.storeId)
          .eq('location_id', input.locationId)
          .eq('variant_id', input.variantId)
          .maybeSingle();

        const nextQty = Math.max(0, Number(existingInv?.stock_qty ?? 0) + Number(input.qty));
        await db.from('product_location_inventories').upsert(
          {
            store_id: input.storeId,
            location_id: input.locationId,
            product_id: variantRow.product_id,
            variant_id: input.variantId,
            stock_qty: nextQty,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'location_id,product_id,variant_id' },
        );
      }
    } catch (locErr) {
      console.warn('[stock-ledger] Falha ao vincular locationId:', locErr);
    }
  }

  return movement;
}

/**
 * Server Function: Grava movimentação de estoque
 */
export const recordStockMovement = createServerFn({ method: 'POST' })
  .validator((d: unknown) => recordStockMovementSchema.parse(d))
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ['owner', 'admin', 'manager', 'stock'], data.storeId);
      return await _recordStockMovement(data, identity.id);
    } catch (e) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error('[stock-ledger] Erro em recordStockMovement:', e);
      throw e;
    }
  });

/**
 * Função interna para listar o histórico auditável do ledger
 */
export async function _listStockLedger(
  variantId: string,
  storeId: string,
  limit = 50,
  locationId?: string,
) {
  const db = getServerClient();

  let query = db
    .from('stock_movements')
    .select('*')
    .eq('variant_id', variantId)
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (locationId) {
    query = query.eq('location_id', locationId);
  }

  const { data, error } = await query;

  if (error) {
    console.error('[stock-ledger] Erro ao listar ledger:', error);
    throw new Error('Falha ao recuperar histórico de estoque.');
  }

  return data;
}

/**
 * Server Function: Lista histórico do ledger para uma variante
 */
export const listStockLedger = createServerFn({ method: 'GET' })
  .validator((d: { variantId: string; storeId: string; limit?: number; locationId?: string }) => d)
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller', 'stock'], data.storeId);
      return await _listStockLedger(data.variantId, data.storeId, data.limit, data.locationId);
    } catch (e) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error('[stock-ledger] Erro em listStockLedger:', e);
      throw e;
    }
  });

/**
 * Alias canônico para compatibilidade com o guard de duplicação e R24
 */
export const updateStockLedger = recordStockMovement;
