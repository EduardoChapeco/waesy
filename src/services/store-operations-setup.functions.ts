import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";

export const StoreLocationInputSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().min(1, "Nome da unidade obrigatório").max(80),
  isPrimary: z.boolean().default(false),
  zipcode: z.string().max(16).optional().nullable(),
  street: z.string().max(160).optional().nullable(),
  number: z.string().max(24).optional().nullable(),
  complement: z.string().max(120).optional().nullable(),
  neighborhood: z.string().max(120).optional().nullable(),
  city: z.string().min(2, "Cidade obrigatória").max(100),
  state: z.string().min(2).max(4).default("SC"),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  referencePoint: z.string().max(160).optional().nullable(),
  acceptsPickup: z.boolean().default(true),
  acceptsDelivery: z.boolean().default(true),
});

export const StoreRoomInputSchema = z.object({
  id: z.string().uuid().optional(),
  locationId: z.string().uuid().optional().nullable(),
  name: z.string().min(1, "Nome da sala obrigatório").max(80),
  code: z.string().max(24).optional().nullable(),
  capacity: z.number().int().min(1).default(1),
  splitMode: z.enum(["percentage", "fixed_monthly", "fixed_per_service"]).default("percentage"),
  splitPartnerPct: z.number().min(0).max(100).default(70),
  fixedFeeCents: z.number().int().min(0).default(0),
});

export const CondoPartnerRulesSchema = z.object({
  operationalModel: z.enum(["single", "condo_salon_partner"]),
  perPartnerFeeCents: z.number().int().min(0).default(0),
  defaultSplitMode: z.enum(["percentage", "fixed_monthly", "fixed_per_service"]).default("percentage"),
  defaultPartnerPct: z.number().min(0).max(100).default(70),
  defaultHostPct: z.number().min(0).max(100).default(30),
  autoSplitPix: z.boolean().default(true),
  notes: z.string().max(500).optional().nullable(),
});

export const listStoreLocations = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity);

  const { data, error } = await db
    .from("store_locations")
    .select("*")
    .eq("store_id", identity.store_id)
    .eq("is_active", true)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) throw new Error("Erro ao listar unidades da empresa: " + error.message);
  return data || [];
});

export const upsertStoreLocation = createServerFn({ method: "POST" })
  .validator(StoreLocationInputSchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const payload = {
      store_id: identity.store_id,
      label: data.label.trim(),
      is_primary: data.isPrimary,
      zipcode: data.zipcode || null,
      street: data.street || null,
      number: data.number || null,
      complement: data.complement || null,
      neighborhood: data.neighborhood || null,
      city: data.city.trim(),
      state: data.state.trim().toUpperCase().slice(0, 2),
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      reference_point: data.referencePoint || null,
      accepts_pickup: data.acceptsPickup,
      accepts_delivery: data.acceptsDelivery,
      is_active: true,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("store_locations")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select("*")
        .single();
      if (error) throw new Error("Erro ao atualizar unidade: " + error.message);
      return updated;
    }

    const { data: inserted, error } = await db
      .from("store_locations")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw new Error("Erro ao criar unidade: " + error.message);
    return inserted;
  });

export const deleteStoreLocation = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { error } = await db
      .from("store_locations")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("store_id", identity.store_id)
      .eq("is_primary", false);
    if (error) throw new Error("Erro ao remover unidade: " + error.message);
    return { success: true };
  });

export const getCondoOperationsConfig = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity);

  const [{ data: rules }, { data: rooms }, { data: store }] = await Promise.all([
    db.from("condo_partner_rules").select("*").eq("store_id", identity.store_id).maybeSingle(),
    db
      .from("store_rooms")
      .select("*")
      .eq("store_id", identity.store_id)
      .eq("is_active", true)
      .order("code", { ascending: true }),
    db.from("stores").select("operational_model").eq("id", identity.store_id).maybeSingle(),
  ]);

  return {
    operationalModel: (rules?.operational_model || store?.operational_model || "single") as
      | "single"
      | "condo_salon_partner",
    rules: rules || null,
    rooms: rooms || [],
  };
});

export const saveCondoPartnerRules = createServerFn({ method: "POST" })
  .validator(CondoPartnerRulesSchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);

    await db
      .from("stores")
      .update({ operational_model: data.operationalModel })
      .eq("id", identity.store_id);

    const { data: saved, error } = await db
      .from("condo_partner_rules")
      .upsert(
        {
          store_id: identity.store_id,
          operational_model: data.operationalModel,
          host_base_fee_cents: 0,
          per_partner_fee_cents: data.perPartnerFeeCents,
          default_split_mode: data.defaultSplitMode,
          default_partner_pct: data.defaultPartnerPct,
          default_host_pct: data.defaultHostPct,
          auto_split_pix: data.autoSplitPix,
          notes: data.notes || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id" },
      )
      .select("*")
      .single();

    if (error) throw new Error("Erro ao salvar regras de Condomínio/Salão-Parceiro: " + error.message);
    return saved;
  });

export const upsertStoreRoom = createServerFn({ method: "POST" })
  .validator(StoreRoomInputSchema)
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const payload = {
      store_id: identity.store_id,
      location_id: data.locationId || null,
      name: data.name.trim(),
      code: data.code?.trim() || null,
      capacity: data.capacity,
      split_mode: data.splitMode,
      split_partner_pct: data.splitPartnerPct,
      fixed_fee_cents: data.fixedFeeCents,
      is_active: true,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("store_rooms")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select("*")
        .single();
      if (error) throw new Error("Erro ao atualizar sala: " + error.message);
      return updated;
    }

    const { data: inserted, error } = await db
      .from("store_rooms")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw new Error("Erro ao criar sala: " + error.message);
    return inserted;
  });

export const deleteStoreRoom = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { error } = await db
      .from("store_rooms")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("store_id", identity.store_id);
    if (error) throw new Error("Erro ao remover sala: " + error.message);
    return { success: true };
  });
