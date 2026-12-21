/**
 * multi-store.functions.ts — BFF Server Functions para Gestão Multi-Lojas,
 * Unidades/Filiais Próprias, Estoque/Equipe por Unidade, Clonagem de Configurações
 * e Overrides de Catálogo por Loja.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { logAuditAction } from "@/services/audit.functions";

export const StoreContactPhoneSchema = z.object({
  type: z.enum(["landline", "mobile", "whatsapp", "delivery_desk"]).default("mobile"),
  countryCode: z.string().max(6).default("+55"),
  number: z.string().min(6).max(24),
});

export const UpsertStoreUnitProfileSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().min(2, "Informe o nome da loja/unidade").max(100),
  slug: z.string().max(80).optional().nullable(),
  isPrimary: z.boolean().optional().default(false),
  cnpj: z.string().max(20).optional().nullable(),
  managerName: z.string().max(100).optional().nullable(),
  description: z.string().max(600).optional().nullable(),
  logoUrl: z.string().max(500).optional().nullable(),
  coverUrl: z.string().max(500).optional().nullable(),
  city: z.string().min(2, "Cidade obrigatória").max(100),
  state: z.string().min(2).max(4).default("SC"),
  street: z.string().max(180).optional().nullable(),
  number: z.string().max(24).optional().nullable(),
  complement: z.string().max(120).optional().nullable(),
  neighborhood: z.string().max(120).optional().nullable(),
  zipcode: z.string().max(16).optional().nullable(),
  contactPhones: z.array(StoreContactPhoneSchema).max(3).optional().default([]),
  whatsappNumber: z.string().max(24).optional().nullable(),
  minOrderCents: z.number().int().min(0).default(0),
  operationalStatus: z.enum(["online", "paused", "closed", "inactive"]).default("online"),
  autoAcceptOrders: z.boolean().default(false),
  autoPrintOrders: z.boolean().default(false),
  prepTimeOverrideMinutes: z.number().int().min(0).max(360).nullable().optional(),
  deliveryRadiusKm: z.number().min(0).max(200).optional().default(10),
  acceptsPickup: z.boolean().default(true),
  acceptsDelivery: z.boolean().default(true),
  exposeInBrandApp: z.boolean().default(true),
  workingHours: z.record(z.any()).optional().nullable(),
  appProfileConfig: z.record(z.any()).optional().nullable(),
});

export const CopyStoreUnitSettingsSchema = z.object({
  sourceLocationId: z.string().uuid(),
  targetLocationIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma loja de destino"),
  blocks: z.object({
    workingHours: z.boolean().default(true),
    deliveryAndMinOrder: z.boolean().default(true),
    orderAutomation: z.boolean().default(true),
    appProfile: z.boolean().default(false),
    catalogOverrides: z.boolean().default(false),
  }),
});

export const ToggleStoreUnitStatusSchema = z.object({
  locationId: z.string().uuid(),
  operationalStatus: z.enum(["online", "paused", "closed", "inactive"]),
  pauseMinutes: z.number().int().min(5).max(1440).optional(),
});

export const AssignStaffToUnitsSchema = z.object({
  memberId: z.string().uuid(),
  allowedLocationIds: z.array(z.string().uuid()).nullable(),
});

export const UpsertLocationProductOverrideSchema = z.object({
  locationId: z.string().uuid(),
  productId: z.string().uuid(),
  variantId: z.string().uuid().nullable().optional(),
  isAvailable: z.boolean().default(true),
  pausedUntil: z.string().nullable().optional(),
  priceOverrideCents: z.number().int().min(0).nullable().optional(),
  prepTimeMinutes: z.number().int().min(0).max(360).nullable().optional(),
});

function slugifyUnit(input: string): string {
  return (
    String(input || "unidade")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "unidade"
  );
}

export const listStoreUnitsOverviewFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        search: z.string().optional(),
        city: z.string().optional(),
        status: z.enum(["all", "online", "paused", "closed", "inactive"]).optional().default("all"),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const db = getServerClient();
    const storeId = identity.store_id;

    const [{ data: store }, { data: unitsRows, error }, { data: membersRows }] = await Promise.all([
      db
        .from("stores")
        .select("id, name, slug, city, state, logo_url, banner_url, organization_id, settings")
        .eq("id", storeId)
        .maybeSingle(),
      db
        .from("store_locations")
        .select("*")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .order("created_at", { ascending: true }),
      db
        .from("workspace_members")
        .select("id, profile_id, role, allowed_location_ids, is_active")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .then((r) => r, () => ({ data: [] as any[] })),
    ]);

    if (error) {
      throw new Error(`Falha ao carregar unidades da loja: ${error.message}`);
    }

    const units = ((unitsRows || []) as any[]).map((u) => {
      const pauseUntilMs = u.emergency_pause_until ? new Date(u.emergency_pause_until).getTime() : 0;
      const effectiveStatus =
        u.operational_status === "inactive" || u.operational_status === "closed"
          ? u.operational_status
          : u.operational_status === "paused" || pauseUntilMs > Date.now()
            ? "paused"
            : "online";

      const staffCount = ((membersRows || []) as any[]).filter((m) => {
        if (!Array.isArray(m.allowed_location_ids) || m.allowed_location_ids.length === 0) {
          return true;
        }
        return m.allowed_location_ids.includes(u.id);
      }).length;

      return {
        ...u,
        effective_status: effectiveStatus,
        staff_count: staffCount,
      };
    });

    const totalCount = units.length;
    const pausedOrClosedCount = units.filter((u) => u.effective_status !== "online").length;
    const onlineCount = totalCount - pausedOrClosedCount;
    const connectedPercent = totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0;

    const searchClean = String(data?.search || "").trim().toLowerCase();
    const cityClean = String(data?.city || "").trim().toLowerCase();
    const statusFilter = data?.status || "all";

    const filteredUnits = units.filter((u) => {
      if (statusFilter !== "all" && u.effective_status !== statusFilter) return false;
      if (cityClean && String(u.city || "").toLowerCase() !== cityClean) return false;
      if (searchClean) {
        const hay = `${u.label || ""} ${u.id || ""} ${u.slug || ""} ${u.city || ""} ${u.cnpj || ""}`.toLowerCase();
        if (!hay.includes(searchClean)) return false;
      }
      return true;
    });

    const cities = Array.from(
      new Set(units.map((u) => String(u.city || "").trim()).filter(Boolean)),
    ).sort();

    return {
      store,
      kpis: {
        totalCount,
        pausedOrClosedCount,
        onlineCount,
        connectedPercent,
      },
      cities,
      units: filteredUnits,
      allUnitsCount: totalCount,
    };
  });

export const getStoreUnitDetailFn = createServerFn({ method: "GET" })
  .validator(z.object({ locationId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const db = getServerClient();

    const [{ data: unit, error }, { data: store }, { data: members }] = await Promise.all([
      db
        .from("store_locations")
        .select("*")
        .eq("id", data.locationId)
        .eq("store_id", identity.store_id)
        .single(),
      db
        .from("stores")
        .select("id, name, slug, logo_url, banner_url, description, city, state, phone, settings")
        .eq("id", identity.store_id)
        .maybeSingle(),
      db
        .from("workspace_members")
        .select("id, profile_id, role, allowed_location_ids, is_active, profiles(full_name, email, avatar_url)")
        .eq("store_id", identity.store_id)
        .eq("is_active", true)
        .then((r) => r, () => ({ data: [] as any[] })),
    ]);

    if (error || !unit) {
      throw new Error("Unidade não encontrada para esta empresa.");
    }

    return {
      unit,
      store,
      members: members || [],
    };
  });

export const upsertStoreUnitProfileFn = createServerFn({ method: "POST" })
  .validator(UpsertStoreUnitProfileSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();
    const storeId = identity.store_id;

    const unitSlug = slugifyUnit(data.slug || data.label);
    const nowIso = new Date().toISOString();

    let inventoryLocationId: string | null = null;
    if (data.id) {
      const { data: existing } = await db
        .from("store_locations")
        .select("inventory_location_id")
        .eq("id", data.id)
        .eq("store_id", storeId)
        .maybeSingle();
      inventoryLocationId = existing?.inventory_location_id || null;
    }

    // Garante vínculo 1:1 com inventory_locations para estoque segregado por unidade
    if (!inventoryLocationId) {
      const { data: createdInvLoc } = await db
        .from("inventory_locations")
        .insert({
          store_id: storeId,
          name: data.label.trim(),
          slug: unitSlug,
          type: "storefront",
          is_default: Boolean(data.isPrimary),
          is_active: true,
          address: [data.street, data.number].filter(Boolean).join(", ") || null,
          city: data.city.trim(),
          state: data.state.trim().toUpperCase().slice(0, 2),
          postal_code: data.zipcode || null,
          dispatch_radius_km: data.deliveryRadiusKm ?? 10,
        })
        .select("id")
        .single();
      inventoryLocationId = createdInvLoc?.id || null;
    } else {
      await db
        .from("inventory_locations")
        .update({
          name: data.label.trim(),
          city: data.city.trim(),
          state: data.state.trim().toUpperCase().slice(0, 2),
          address: [data.street, data.number].filter(Boolean).join(", ") || null,
          postal_code: data.zipcode || null,
          dispatch_radius_km: data.deliveryRadiusKm ?? 10,
          updated_at: nowIso,
        })
        .eq("id", inventoryLocationId)
        .eq("store_id", storeId);
    }

    const payload: Record<string, any> = {
      store_id: storeId,
      label: data.label.trim(),
      slug: unitSlug,
      is_primary: Boolean(data.isPrimary),
      inventory_location_id: inventoryLocationId,
      cnpj: data.cnpj || null,
      manager_name: data.managerName || null,
      description: data.description || null,
      logo_url: data.logoUrl || null,
      cover_url: data.coverUrl || null,
      city: data.city.trim(),
      state: data.state.trim().toUpperCase().slice(0, 2),
      street: data.street || null,
      number: data.number || null,
      complement: data.complement || null,
      neighborhood: data.neighborhood || null,
      zipcode: data.zipcode || null,
      contact_phones: data.contactPhones || [],
      whatsapp_number: data.whatsappNumber || null,
      min_order_cents: data.minOrderCents ?? 0,
      operational_status: data.operationalStatus,
      auto_accept_orders: data.autoAcceptOrders,
      auto_print_orders: data.autoPrintOrders,
      prep_time_override_minutes: data.prepTimeOverrideMinutes ?? null,
      delivery_radius_km: data.deliveryRadiusKm ?? 10,
      accepts_pickup: data.acceptsPickup,
      accepts_delivery: data.acceptsDelivery,
      expose_in_brand_app: data.exposeInBrandApp,
      ...(data.workingHours !== undefined ? { working_hours: data.workingHours } : {}),
      ...(data.appProfileConfig !== undefined ? { app_profile_config: data.appProfileConfig } : {}),
      is_active: true,
      updated_at: nowIso,
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("store_locations")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", storeId)
        .select("*")
        .single();
      if (error) throw new Error(`Erro ao atualizar unidade: ${error.message}`);
      return updated;
    }

    // Evita colisão de slug na mesma loja
    const { data: existingSlug } = await db
      .from("store_locations")
      .select("id")
      .eq("store_id", storeId)
      .eq("slug", unitSlug)
      .maybeSingle();
    if (existingSlug) {
      payload.slug = `${unitSlug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const { data: inserted, error } = await db
      .from("store_locations")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw new Error(`Erro ao criar unidade: ${error.message}`);

    // Promove organização para modo multi_store se já houver > 1 unidade ativa
    const { count: unitsCount } = await db
      .from("store_locations")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId)
      .eq("is_active", true);

    if ((unitsCount || 0) > 1) {
      const { data: storeRow } = await db
        .from("stores")
        .select("organization_id")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow?.organization_id) {
        await db
          .from("organizations")
          .update({ network_mode: "multi_store", updated_at: nowIso })
          .eq("id", storeRow.organization_id)
          .eq("network_mode", "single");
      }
    }

    return inserted;
  });

export const toggleStoreUnitStatusFn = createServerFn({ method: "POST" })
  .validator(ToggleStoreUnitStatusSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();

    const pauseUntil =
      data.operationalStatus === "paused" && data.pauseMinutes
        ? new Date(Date.now() + data.pauseMinutes * 60 * 1000).toISOString()
        : null;

    const { data: updated, error } = await db
      .from("store_locations")
      .update({
        operational_status: data.operationalStatus,
        emergency_pause_until: pauseUntil,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.locationId)
      .eq("store_id", identity.store_id)
      .select("*")
      .single();

    if (error) throw new Error(`Erro ao alterar status da unidade: ${error.message}`);
    return updated;
  });

export const copyStoreUnitSettingsFn = createServerFn({ method: "POST" })
  .validator(CopyStoreUnitSettingsSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();
    const storeId = identity.store_id;

    const { data: source, error: srcErr } = await db
      .from("store_locations")
      .select("*")
      .eq("id", data.sourceLocationId)
      .eq("store_id", storeId)
      .single();

    if (srcErr || !source) {
      throw new Error("Unidade de origem não encontrada.");
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.blocks.workingHours) {
      patch.working_hours = source.working_hours;
    }
    if (data.blocks.deliveryAndMinOrder) {
      patch.min_order_cents = source.min_order_cents;
      patch.delivery_radius_km = source.delivery_radius_km;
      patch.accepts_pickup = source.accepts_pickup;
      patch.accepts_delivery = source.accepts_delivery;
    }
    if (data.blocks.orderAutomation) {
      patch.auto_accept_orders = source.auto_accept_orders;
      patch.auto_print_orders = source.auto_print_orders;
      patch.prep_time_override_minutes = source.prep_time_override_minutes;
    }
    if (data.blocks.appProfile) {
      patch.app_profile_config = source.app_profile_config;
      patch.expose_in_brand_app = source.expose_in_brand_app;
    }

    const targets = data.targetLocationIds.filter((id) => id !== data.sourceLocationId);
    if (targets.length === 0) {
      return { copiedUnits: 0 };
    }

    const { error: updErr } = await db
      .from("store_locations")
      .update(patch)
      .eq("store_id", storeId)
      .in("id", targets);

    if (updErr) {
      throw new Error(`Erro ao copiar configurações: ${updErr.message}`);
    }

    if (data.blocks.catalogOverrides) {
      const { data: sourceOverrides } = await db
        .from("location_product_overrides")
        .select("product_id, variant_id, is_available, price_override_cents, prep_time_minutes, availability_schedule")
        .eq("store_id", storeId)
        .eq("location_id", data.sourceLocationId);

      if (sourceOverrides && sourceOverrides.length > 0) {
        for (const targetLocId of targets) {
          const rows = sourceOverrides.map((ov: any) => ({
            store_id: storeId,
            location_id: targetLocId,
            product_id: ov.product_id,
            variant_id: ov.variant_id || null,
            is_available: ov.is_available,
            price_override_cents: ov.price_override_cents,
            prep_time_minutes: ov.prep_time_minutes,
            availability_schedule: ov.availability_schedule || {},
            updated_at: new Date().toISOString(),
          }));
          await db.from("location_product_overrides").upsert(rows);
        }
      }
    }

    await logAuditAction({
      store_id: storeId,
      actor_id: identity.id,
      action: "copy_store_unit_settings",
      entity_type: "store_locations",
      entity_id: data.sourceLocationId,
      after_redacted: { targets, blocks: data.blocks },
    }).catch(() => {});

    return { copiedUnits: targets.length };
  });

export const assignStaffToStoreUnitsFn = createServerFn({ method: "POST" })
  .validator(AssignStaffToUnitsSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();

    const { error } = await db
      .from("workspace_members")
      .update({
        allowed_location_ids:
          data.allowedLocationIds && data.allowedLocationIds.length > 0
            ? data.allowedLocationIds
            : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.memberId)
      .eq("store_id", identity.store_id);

    if (error) {
      throw new Error(`Erro ao atualizar escopo de lojas do colaborador: ${error.message}`);
    }
    return { success: true };
  });

export const upsertLocationProductOverrideFn = createServerFn({ method: "POST" })
  .validator(UpsertLocationProductOverrideSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "stock", "content"]);
    const db = getServerClient();

    const payload = {
      store_id: identity.store_id,
      location_id: data.locationId,
      product_id: data.productId,
      variant_id: data.variantId ?? null,
      is_available: data.isAvailable,
      paused_until: data.pausedUntil ?? null,
      price_override_cents: data.priceOverrideCents ?? null,
      prep_time_minutes: data.prepTimeMinutes ?? null,
      updated_at: new Date().toISOString(),
    };

    const { data: row, error } = await db
      .from("location_product_overrides")
      .upsert(payload)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Erro ao salvar disponibilidade da unidade: ${error.message}`);
    }
    return row;
  });

export const listLocationProductOverridesFn = createServerFn({ method: "GET" })
  .validator(z.object({ locationId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const db = getServerClient();

    const [{ data: products }, { data: overrides }, { data: unit }] = await Promise.all([
      db
        .from("products")
        .select("id, title, slug, price_cents, status")
        .eq("store_id", identity.store_id)
        .neq("status", "archived")
        .order("title", { ascending: true })
        .limit(300),
      db
        .from("location_product_overrides")
        .select("*")
        .eq("store_id", identity.store_id)
        .eq("location_id", data.locationId)
        .is("variant_id", null)
        .then((r) => r, () => ({ data: [] as any[] })),
      db
        .from("store_locations")
        .select("id, inventory_location_id")
        .eq("id", data.locationId)
        .eq("store_id", identity.store_id)
        .maybeSingle(),
    ]);

    const invMap = new Map<string, number>();
    if (unit?.inventory_location_id) {
      const { data: invRows } = await db
        .from("product_location_inventories")
        .select("product_id, stock_qty")
        .eq("store_id", identity.store_id)
        .eq("location_id", unit.inventory_location_id)
        .then((r) => r, () => ({ data: [] as any[] }));
      for (const r of (invRows || []) as any[]) {
        invMap.set(r.product_id, (invMap.get(r.product_id) || 0) + Number(r.stock_qty || 0));
      }
    }

    const ovMap = new Map<string, any>(((overrides || []) as any[]).map((o) => [o.product_id, o]));
    return ((products || []) as any[]).map((p) => {
      const ov = ovMap.get(p.id) || null;
      return {
        productId: p.id,
        title: p.title,
        slug: p.slug,
        basePriceCents: p.price_cents || 0,
        status: p.status,
        unitStockQty: invMap.has(p.id) ? invMap.get(p.id)! : null,
        isAvailable: ov ? ov.is_available !== false : true,
        pausedUntil: ov?.paused_until || null,
        priceOverrideCents: ov?.price_override_cents ?? null,
        prepTimeMinutes: ov?.prep_time_minutes ?? null,
      };
    });
  });

export const batchUpdateStoreUnitsHoursFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      locationIds: z.array(z.string().uuid()).min(1),
      workingHours: z.record(z.any()),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();

    const { error } = await db
      .from("store_locations")
      .update({
        working_hours: data.workingHours,
        updated_at: new Date().toISOString(),
      })
      .eq("store_id", identity.store_id)
      .in("id", data.locationIds);

    if (error) {
      throw new Error(`Erro ao atualizar horários em lote: ${error.message}`);
    }
    return { updatedCount: data.locationIds.length };
  });

export const setStoreUnitAutoAcceptFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      locationId: z.string().uuid().optional().nullable(),
      autoAcceptOrders: z.boolean(),
      autoPrintOrders: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    if (data.locationId) {
      const patch: Record<string, any> = {
        auto_accept_orders: data.autoAcceptOrders,
        updated_at: nowIso,
      };
      if (data.autoPrintOrders !== undefined) patch.auto_print_orders = data.autoPrintOrders;
      const { error } = await db
        .from("store_locations")
        .update(patch)
        .eq("id", data.locationId)
        .eq("store_id", identity.store_id);
      if (error) throw new Error(`Erro ao salvar auto-aceite da unidade: ${error.message}`);
      return { success: true, autoAcceptOrders: data.autoAcceptOrders };
    }

    const { data: storeRow } = await db
      .from("stores")
      .select("settings")
      .eq("id", identity.store_id)
      .single();
    const nextSettings = {
      ...((storeRow?.settings as Record<string, any>) || {}),
      auto_accept_orders: data.autoAcceptOrders,
      ...(data.autoPrintOrders !== undefined ? { auto_print_orders: data.autoPrintOrders } : {}),
    };
    const { error } = await db
      .from("stores")
      .update({ settings: nextSettings, updated_at: nowIso })
      .eq("id", identity.store_id);
    if (error) throw new Error(`Erro ao salvar auto-aceite da loja: ${error.message}`);

    await db
      .from("store_locations")
      .update({ auto_accept_orders: data.autoAcceptOrders, updated_at: nowIso })
      .eq("store_id", identity.store_id)
      .eq("is_primary", true)
      .then(() => {}, () => {});

    return { success: true, autoAcceptOrders: data.autoAcceptOrders };
  });
