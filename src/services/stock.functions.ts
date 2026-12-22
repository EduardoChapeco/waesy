import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";

import {
  getServerIdentity,
  requireAdmin,
  assertLocationAccess,
  assertWorkspaceModulePermission,
} from "@/lib/server-access";
import { _syncStockToMarketplacesInternal } from "./marketplace-hub.functions";

// ---------------------------------------------------------------------------
// Handlers (decoupled for unit testing)
// ---------------------------------------------------------------------------

export async function _getStockLevels(params: { search?: string; locationId?: string }, store_id: string) {
  const db = getServerClient();

  let query = db
    .from("product_variants")
    .select(
      `
      id, sku, stock_on_hand,
      products!inner ( id, title, status, store_id )
      `,
    )
    .eq("products.store_id", store_id)
    .order("sku");

  if (params.search) {
    query = query.ilike("sku", `%${params.search}%`);
  }

  const { data, error } = await query;

  if (error) throw error;
  if (!data || data.length === 0) return [];

  // Se locationId informado, consulta o saldo específico deste armazém
  if (params.locationId && params.locationId !== "all") {
    try {
      const { data: locInventories } = await db
        .from("product_location_inventories")
        .select("variant_id, stock_qty")
        .eq("store_id", store_id)
        .eq("location_id", params.locationId);

      const locMap = new Map((locInventories || []).map((li) => [li.variant_id, li.stock_qty]));

      return data.map((v) => ({
        ...v,
        stock_on_hand: locMap.has(v.id) ? (locMap.get(v.id) as number) : 0,
        total_stock_all_locations: v.stock_on_hand,
      }));
    } catch (locErr) {
      console.warn("[stock] Falha ao consultar saldos por local:", locErr);
    }
  }

  return data || [];
}

export const getStockLevels = createServerFn({ method: "GET" })
 .validator(
 z
 .object({
 search: z.string().optional(),
        locationId: z.string().optional(),
 })
 .default({}),
 )
 .handler(async ({ data: params }) => {
 try {
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const data = await _getStockLevels(params, identity.store_id);
 return data;
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error(
 "[stock.functions] getStockLevels:",
 e instanceof Error ? e.message : String(e),
 );
 throw new Error("Erro ao buscar estoque.");
 }
 });

// ---------------------------------------------------------------------------

export async function _adjustStock(
  params: {
    variantId: string;
    qty: number;
    movementType: "purchase" | "adjustment" | "damage" | "transfer" | "return";
    note?: string;
    locationId?: string;
  },
  store_id: string,
) {
  const db = getServerClient();

  // Verify ownership
  const { data: variant, error: vError } = await db
    .from("product_variants")
    .select("id, products!inner(id, store_id)")
    .eq("id", params.variantId)
    .eq("products.store_id", store_id)
    .single();

  if (vError || !variant) throw new Error("Variante não encontrada ou acesso negado");

  const { error } = await db.rpc("adjust_stock", {
    p_variant_id: params.variantId,
    p_qty: params.qty,
    p_movement_type: params.movementType,
    p_note: params.note || null,
  });

  if (error) throw error;

  // Se um local de estoque específico foi informado, aplica o delta em product_location_inventories
  // sem jamais sobrescrever o saldo local com o saldo global consolidado de product_variants.
  if (params.locationId) {
    try {
      const productId = (variant as any).products?.id as string | undefined;
      if (productId) {
        const { data: existingLocInv } = await db
          .from("product_location_inventories")
          .select("id, stock_qty")
          .eq("store_id", store_id)
          .eq("location_id", params.locationId)
          .eq("product_id", productId)
          .eq("variant_id", params.variantId)
          .maybeSingle();

        const currentLocationQty = Number(existingLocInv?.stock_qty ?? 0);
        const nextLocationQty = Math.max(0, currentLocationQty + Number(params.qty));

        await db
          .from("product_location_inventories")
          .upsert(
            {
              store_id,
              location_id: params.locationId,
              product_id: productId,
              variant_id: params.variantId,
              stock_qty: nextLocationQty,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "location_id,product_id,variant_id" },
          );
      }

      const { data: latestMovement } = await db
        .from("stock_movements")
        .select("id")
        .eq("store_id", store_id)
        .eq("variant_id", params.variantId)
        .is("location_id", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestMovement?.id) {
        await db
          .from("stock_movements")
          .update({ location_id: params.locationId })
          .eq("id", latestMovement.id)
          .eq("store_id", store_id);
      }
    } catch (locErr) {
      console.warn("[stock] Falha ao atualizar estoque por local:", locErr);
    }
  }

  // Disparo assíncrono defensivo de sincronização de estoque com canais de marketplace
  try {
    const productId = (variant as any).products?.id as string | undefined;
    if (productId) {
      const { data: prodVariants } = await db
        .from("product_variants")
        .select("stock_on_hand")
        .eq("product_id", productId);
      const totalProductStock = (prodVariants || []).reduce(
        (acc: number, row: any) => acc + Math.max(0, Number(row.stock_on_hand) || 0),
        0,
      );
      void _syncStockToMarketplacesInternal(store_id, productId, totalProductStock).catch((syncErr) =>
        console.warn("[stock] Falha no sync multi-canal de estoque:", syncErr),
      );
    }
  } catch (syncErr) {
    console.warn("[stock] Falha não impeditiva ao consultar conectores de marketplace:", syncErr);
  }

 return { status: "ok" as const, message: "Estoque ajustado com sucesso." };
}

export const transferStock = createServerFn({ method: "POST" })
  .validator(
    z.object({
      variantId: z.string().uuid(),
      sourceLocationId: z.string().uuid(),
      destinationLocationId: z.string().uuid(),
      qty: z.number().int().positive("A quantidade deve ser maior que zero"),
      note: z.string().optional(),
    }),
  )
  .handler(async ({ data: params }) => {
    try {
      await requireAdmin();
      const identity = await getServerIdentity();
      if (!identity.store_id) throw new Error("Contexto de loja inválido");

      const db = getServerClient();
      const { data, error } = await db.rpc("transfer_stock_between_locations", {
        p_store_id: identity.store_id,
        p_variant_id: params.variantId,
        p_source_location_id: params.sourceLocationId,
        p_dest_location_id: params.destinationLocationId,
        p_qty: params.qty,
        p_note: params.note || null,
      });

      if (error) {
        console.error("[stock.functions] transferStock RPC error:", error);
        throw new Error(error.message || "Falha ao transferir estoque entre armazéns.");
      }

      return data;
    } catch (e: unknown) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[stock.functions] transferStock:", e instanceof Error ? e.message : String(e));
      throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao transferir estoque.");
    }
  });

export const adjustStock = createServerFn({ method: "POST" })
 .validator(
 z.object({
 variantId: z.string().uuid(),
 qty: z.number().int(),
 movementType: z.enum(["purchase", "adjustment", "damage", "transfer", "return"]),
 note: z.string().optional(),
 locationId: z.string().uuid().optional(),
 }),
 )
 .handler(async ({ data: params }) => {
 try {
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 return await _adjustStock(params, identity.store_id);
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error("[stock.functions] adjustStock:", e instanceof Error ? e.message : String(e));
 throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao ajustar estoque.");
 }
 });

// ---------------------------------------------------------------------------

export async function _getStockMovements(limit: number, store_id: string) {
 const db = getServerClient();

 const { data, error } = await db
 .from("stock_movements")
 .select(
 `
 id,
 movement_type,
 qty,
 reference_type,
 note,
 created_at,
 actor_id,
      channel_source,
      channel_origin,
      location_id,
      location:inventory_locations(id, name, slug, type),
 variant:product_variants!inner(
 sku,
 product:products!inner(title, store_id)
 )
 `,
 )
 .eq("variant.product.store_id", store_id)
 .order("created_at", { ascending: false })
 .limit(limit);

 if (error) throw error;
 return data || [];
}

export const getStockMovements = createServerFn({ method: "GET" })
 .validator(
 z
 .object({
 limit: z.number().int().default(50),
 })
 .default({}),
 )
 .handler(async ({ data: { limit } }) => {
 try {
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");

 const data = await _getStockMovements(limit, identity.store_id);
 return data;
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error(
 "[stock.functions] getStockMovements:",
 e instanceof Error ? e.message : String(e),
 );
 throw new Error("Erro ao buscar ledger de estoque.");
 }
 });

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export const performStockAudit = createServerFn({ method: "POST" })
 .validator(
 z.object({
 variantId: z.string().uuid(),
 countedQty: z.number().int().min(0),
 reason: z.enum(["recount", "loss", "damage", "return_defect"]),
 notes: z.string().optional(),
 locationId: z.string().uuid().optional(),
 }),
 )
 .handler(async ({ data: { variantId, countedQty, reason, notes, locationId } }) => {
 try {
 await requireAdmin();
 const identity = await getServerIdentity();
 if (!identity.store_id) throw new Error("Contexto de loja inválido");
 await assertWorkspaceModulePermission(identity, "servicos_produtos", "inline_stock");

 const db = getServerClient();

 // Verify ownership
 const { data: variant, error: vError } = await db
 .from("product_variants")
 .select("id, products!inner(id, store_id)")
 .eq("id", variantId)
 .eq("products.store_id", identity.store_id)
 .single();

 if (vError || !variant) throw new Error("Acesso negado");

 if (locationId) {
   const { data: linkedStoreLoc } = await db
     .from("store_locations")
     .select("id")
     .eq("store_id", identity.store_id)
     .eq("inventory_location_id", locationId)
     .maybeSingle()
     .then((r) => r, () => ({ data: null }));
   if (linkedStoreLoc?.id) {
     assertLocationAccess(identity, linkedStoreLoc.id);
   }
 }

 const { data, error } = await db.rpc("perform_stock_audit", {
 p_variant_id: variantId,
 p_counted_qty: countedQty,
 p_reason: reason,
 p_notes: notes || null,
 });

 if (error) throw error;

 if (locationId) {
   const productId = (variant as any).products?.id as string | undefined;
   if (productId) {
     await db
       .from("product_location_inventories")
       .upsert(
         {
           store_id: identity.store_id,
           location_id: locationId,
           product_id: productId,
           variant_id: variantId,
           stock_qty: Math.max(0, countedQty),
           updated_at: new Date().toISOString(),
         },
         { onConflict: "location_id,product_id,variant_id" },
       )
       .then(() => {}, () => {});
   }
 }

 return data;
 } catch (e: unknown) {
 console.error(
 "[stock.functions] performStockAudit:",
 e instanceof Error ? e.message : String(e),
 );
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao realizar auditoria.",
 );
 }
 });
