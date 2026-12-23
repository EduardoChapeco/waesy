import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";

export const getModifiersByProduct = createServerFn({ method: "GET" })
  .validator(z.string().uuid())
  .handler(async ({ data: productId }) => {
    const supabase = getServerClient();

    // Fonte Unica Canonica: option_groups + option_values (Decisao 3 — ZERO perda de features)
    const { data: links, error } = await supabase
      .from("product_option_groups")
      .select(
        `
        sort_order,
        group:option_group_id (
          id, store_id, internal_name, display_name, description, selection_type,
          min_selections, max_selections, is_required, sort_order,
          group_kind, free_selections_limit, pricing_strategy, course_stage, allowed_channel_keys, is_active,
          values:option_values (
            id, group_id, label, description, price_modifier_cents, max_quantity_per_item,
            is_default, is_active, sort_order, image_url, supply_id, recipe_id, consume_quantity, consume_unit
          )
        )
        `,
      )
      .eq("product_id", productId)
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("[modifiers] getModifiersByProduct unified error:", error);
      throw new Error("Erro ao carregar adicionais do produto.");
    }

    const unified = (links || [])
      .map((l: any) => l.group)
      .filter((g: any) => g && g.is_active !== false)
      .map((g: any) => ({
        ...g,
        product_id: productId,
        title: g.display_name || g.internal_name,
        modifiers: (g.values || [])
          .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((v: any) => ({
            ...v,
            title: v.label,
            price_delta_cents: Number(v.price_modifier_cents || 0),
            is_available: v.is_active !== false,
          })),
      }));

    if (unified.length > 0) {
      return unified;
    }

    // Fallback de transicao caso ainda existam registros somente na tabela legada
    const { data: legacyGroups, error: legacyErr } = await supabase
      .from("product_modifier_groups")
      .select(
        `
        *,
        modifiers:product_modifiers (*)
        `,
      )
      .eq("product_id", productId)
      .order("sort_order", { ascending: true });

    if (legacyErr) {
      console.error("[modifiers] getModifiersByProduct legacy error:", legacyErr);
      throw new Error("Erro ao carregar adicionais do produto.");
    }

    return legacyGroups || [];
  });

export const upsertModifierGroup = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      productId: z.string().uuid(),
      title: z.string().min(2),
      description: z.string().optional(),
      minSelections: z.number().int().min(0).default(0),
      maxSelections: z.number().int().min(1).default(1),
      isRequired: z.boolean().default(false),
      sortOrder: z.number().int().default(0),
      groupKind: z
        .enum(["addon", "optional", "customization", "combo_slot", "course_stage", "variation_helper"])
        .optional(),
      freeSelectionsLimit: z.number().int().min(0).optional(),
      pricingStrategy: z.enum(["sum", "highest", "average"]).optional(),
      courseStage: z.enum(["starter", "main", "dessert", "beverage", "general"]).nullable().optional(),
      allowedChannelKeys: z.array(z.string()).nullable().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: product, error: pErr } = await supabase
      .from("products")
      .select("id, store_id")
      .eq("id", input.productId)
      .single();

    if (pErr || !product) {
      throw new Error("Produto não encontrado.");
    }

    assertStoreAccess(identity, ["owner", "admin", "manager"], product.store_id);

    const payload = {
      store_id: product.store_id,
      product_id: input.productId,
      internal_name: input.title,
      display_name: input.title,
      description: input.description || null,
      selection_type: input.maxSelections > 1 ? "multiple" : "single",
      min_selections: input.minSelections,
      max_selections: input.maxSelections,
      is_required: input.isRequired,
      sort_order: input.sortOrder,
      group_kind: input.groupKind || "addon",
      free_selections_limit: input.freeSelectionsLimit ?? 0,
      pricing_strategy: input.pricingStrategy || "sum",
      course_stage: input.courseStage ?? null,
      allowed_channel_keys: input.allowedChannelKeys ?? null,
      is_active: true,
      updated_at: new Date().toISOString(),
    };

    const result = input.id
      ? await supabase.from("option_groups").update(payload).eq("id", input.id).eq("store_id", product.store_id).select().single()
      : await supabase.from("option_groups").insert(payload).select().single();

    if (result.error || !result.data) {
      throw new Error("Erro ao salvar grupo de modificadores unificado.");
    }

    await supabase
      .from("product_option_groups")
      .upsert(
        { product_id: input.productId, option_group_id: result.data.id, sort_order: input.sortOrder },
        { onConflict: "product_id,option_group_id" },
      );

    return {
      ...result.data,
      title: result.data.display_name,
      product_id: input.productId,
    };
  });

export const deleteModifierGroup = createServerFn({ method: "POST" })
  .validator(
    z.object({
      groupId: z.string().uuid(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: unifiedGroup } = await supabase
      .from("option_groups")
      .select("id, store_id")
      .eq("id", input.groupId)
      .maybeSingle();

    if (unifiedGroup) {
      assertStoreAccess(identity, ["owner", "admin", "manager"], unifiedGroup.store_id);
      const { error: delErr } = await supabase
        .from("option_groups")
        .delete()
        .eq("id", input.groupId)
        .eq("store_id", unifiedGroup.store_id);
      if (delErr) throw new Error("Erro ao excluir grupo de modificadores.");
      return { success: true, deletedId: input.groupId };
    }

    const { data: group, error: gErr } = await supabase
      .from("product_modifier_groups")
      .select("id, product_id, store_id")
      .eq("id", input.groupId)
      .single();

    if (gErr || !group) {
      throw new Error("Grupo de modificadores não encontrado.");
    }

    assertStoreAccess(identity, ["owner", "admin", "manager"], group.store_id);

    const { error: delErr } = await supabase
      .from("product_modifier_groups")
      .delete()
      .eq("id", input.groupId);

    if (delErr) {
      console.error("[modifiers] deleteModifierGroup error:", delErr);
      throw new Error("Erro ao excluir grupo de modificadores.");
    }

    return { success: true, deletedId: input.groupId };
  });

export const upsertModifier = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      groupId: z.string().uuid(),
      title: z.string().min(1),
      description: z.string().optional().nullable(),
      priceDeltaCents: z.number().int().min(0).default(0),
      maxQuantityPerItem: z.number().int().min(1).default(1),
      isDefault: z.boolean().default(false),
      isAvailable: z.boolean().default(true),
      sortOrder: z.number().int().default(0),
      imageUrl: z.string().optional().nullable(),
      supplyId: z.string().uuid().optional().nullable(),
      recipeId: z.string().uuid().optional().nullable(),
      consumeQuantity: z.number().min(0).default(1),
      consumeUnit: z.string().default("un"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: unifiedGroup } = await supabase
      .from("option_groups")
      .select("id, store_id")
      .eq("id", input.groupId)
      .maybeSingle();

    if (unifiedGroup) {
      assertStoreAccess(identity, ["owner", "admin", "manager"], unifiedGroup.store_id);

      const unifiedPayload = {
        group_id: input.groupId,
        label: input.title,
        description: input.description ?? null,
        price_modifier_cents: input.priceDeltaCents,
        max_quantity_per_item: input.maxQuantityPerItem,
        is_default: input.isDefault,
        is_active: input.isAvailable,
        sort_order: input.sortOrder,
        image_url: input.imageUrl ?? null,
        supply_id: input.supplyId ?? null,
        recipe_id: input.recipeId ?? null,
        consume_quantity: input.consumeQuantity,
        consume_unit: input.consumeUnit,
        updated_at: new Date().toISOString(),
      };

      const res = input.id
        ? await supabase.from("option_values").update(unifiedPayload).eq("id", input.id).select().single()
        : await supabase.from("option_values").insert(unifiedPayload).select().single();

      if (res.error || !res.data) throw new Error("Erro ao salvar modificador unificado.");
      return {
        ...res.data,
        title: res.data.label,
        price_delta_cents: Number(res.data.price_modifier_cents || 0),
        is_available: res.data.is_active !== false,
      };
    }

    const { data: group, error: gErr } = await supabase
      .from("product_modifier_groups")
      .select("id, store_id, product_id")
      .eq("id", input.groupId)
      .single();

    if (gErr || !group) {
      throw new Error("Grupo de modificadores pai não encontrado.");
    }

    assertStoreAccess(identity, ["owner", "admin", "manager"], group.store_id);

    const payload = {
      group_id: input.groupId,
      title: input.title,
      price_delta_cents: input.priceDeltaCents,
      is_default: input.isDefault,
      is_available: input.isAvailable,
      sort_order: input.sortOrder,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { data, error } = await supabase
        .from("product_modifiers")
        .update(payload)
        .eq("id", input.id)
        .select()
        .single();
      if (error) throw new Error("Erro ao atualizar modificador.");
      return data;
    } else {
      const { data, error } = await supabase
        .from("product_modifiers")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error("Erro ao criar modificador.");
      return data;
    }
  });

export const deleteModifier = createServerFn({ method: "POST" })
  .validator(
    z.object({
      modifierId: z.string().uuid(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: unifiedValue } = await supabase
      .from("option_values")
      .select("id, group:group_id (id, store_id)")
      .eq("id", input.modifierId)
      .maybeSingle();

    if (unifiedValue) {
      const storeId = (unifiedValue.group as any)?.store_id;
      assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);
      const { error: delErr } = await supabase
        .from("option_values")
        .delete()
        .eq("id", input.modifierId);
      if (delErr) throw new Error("Erro ao excluir modificador.");
      return { success: true, deletedId: input.modifierId };
    }

    const { data: modifier, error: mErr } = await supabase
      .from("product_modifiers")
      .select("id, group_id, group:group_id (id, store_id)")
      .eq("id", input.modifierId)
      .single();

    if (mErr || !modifier) {
      throw new Error("Modificador não encontrado.");
    }

    const storeId = (modifier.group as any)?.store_id;
    assertStoreAccess(identity, ["owner", "admin", "manager"], storeId);

    const { error: delErr } = await supabase
      .from("product_modifiers")
      .delete()
      .eq("id", input.modifierId);

    if (delErr) {
      console.error("[modifiers] deleteModifier error:", delErr);
      throw new Error("Erro ao excluir modificador.");
    }

    return { success: true, deletedId: input.modifierId };
  });
