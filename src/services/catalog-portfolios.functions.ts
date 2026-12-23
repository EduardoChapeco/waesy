/**
 * catalog-portfolios.functions.ts
 * BFF Zero-Trust para Cardapios, Portfolios, Catalogos (Single vs Multi),
 * Distribuicao Bidirecional no Item, Vinculos de Tabelas de Preco
 * e Perfis Comerciais de Vendedores (Mercos: Alcada + Saldo Flex).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, MANAGER_ROLES } from "@/lib/server-access";
import {
  CatalogTypeEnum,
  CommercialPaymentRuleSchema,
  CourseStageEnum,
  ItemKindEnum,
  ScheduleRuleSchema,
} from "@/lib/commerce/commercial-resolution-engine";
import { PaymentMethodCodeEnum } from "@/lib/pricing/payment-policy";

function normalizeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `catalogo-${Date.now()}`
  );
}

export const getCatalogGovernanceFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  if (!identity.store_id) throw new Error("Loja nao identificada.");
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "attendant"], identity.store_id);
  const db = getServerClient();

  const [{ data: store }, { data: catalogs }, { data: pwaConfig }] = await Promise.all([
    db.from("stores").select("id, name, catalog_governance_mode").eq("id", identity.store_id).maybeSingle(),
    db
      .from("store_catalogs")
      .select("*, price_tables:default_price_table_id (id, name, code, adjustment_type, adjustment_value)")
      .eq("store_id", identity.store_id)
      .neq("status", "archived")
      .order("is_default", { ascending: false })
      .order("sort_order", { ascending: true }),
    db
      .from("store_pwa_configs")
      .select("default_catalog_id, allowed_catalog_ids")
      .eq("store_id", identity.store_id)
      .maybeSingle(),
  ]);

  const catalogList = (catalogs || []) as any[];
  const countsMap: Record<string, number> = {};
  if (catalogList.length > 0) {
    const { data: links } = await db
      .from("store_catalog_items")
      .select("catalog_id")
      .eq("store_id", identity.store_id)
      .eq("is_available", true);
    for (const row of links || []) {
      countsMap[row.catalog_id] = (countsMap[row.catalog_id] || 0) + 1;
    }
  }

  return {
    governanceMode: (store?.catalog_governance_mode as "single" | "multi") || "single",
    appDefaultCatalogId: pwaConfig?.default_catalog_id || null,
    appAllowedCatalogIds: (pwaConfig?.allowed_catalog_ids as string[] | null) || null,
    catalogs: catalogList.map((c) => ({ ...c, active_items_count: countsMap[c.id] || 0 })),
  };
});

export const setCatalogGovernanceModeFn = createServerFn({ method: "POST" })
  .validator(z.object({ mode: z.enum(["single", "multi"]) }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { error } = await db
      .from("stores")
      .update({ catalog_governance_mode: data.mode })
      .eq("id", identity.store_id);
    if (error) throw new Error("Erro ao atualizar modo de governanca de catalogo.");
    return { success: true, mode: data.mode };
  });

export const upsertStoreCatalogFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(2).max(120),
      slug: z.string().min(2).max(120).optional(),
      catalog_type: CatalogTypeEnum.default("catalog"),
      description: z.string().max(600).optional().nullable(),
      cover_image_url: z.string().url().optional().nullable().or(z.literal("")),
      is_default: z.boolean().default(false),
      status: z.enum(["active", "paused", "archived"]).default("active"),
      default_price_table_id: z.string().uuid().optional().nullable(),
      allowed_channel_keys: z.array(z.string().min(2)).min(1).default([
        "online_store",
        "app_pwa",
        "marketplace_waesy",
        "pdv",
        "garcom",
        "seller",
        "proposal_crm",
        "whatsapp",
      ]),
      location_ids: z.array(z.string().uuid()).optional().nullable(),
      schedule_rules: ScheduleRuleSchema.optional().nullable(),
      payment_policy_override: CommercialPaymentRuleSchema.optional().nullable(),
      valid_from: z.string().optional().nullable(),
      valid_until: z.string().optional().nullable(),
      sort_order: z.number().int().default(0),
      auto_promote_multi_mode: z.boolean().default(true),
      sync_as_app_default: z.boolean().default(false),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    if (data.is_default) {
      await db
        .from("store_catalogs")
        .update({ is_default: false })
        .eq("store_id", identity.store_id)
        .eq("is_default", true);
    }

    const payload = {
      store_id: identity.store_id,
      name: data.name.trim(),
      slug: normalizeSlug(data.slug || data.name),
      catalog_type: data.catalog_type,
      description: data.description?.trim() || null,
      cover_image_url: data.cover_image_url || null,
      is_default: data.is_default,
      status: data.status,
      default_price_table_id: data.default_price_table_id || null,
      allowed_channel_keys: data.allowed_channel_keys,
      location_ids: data.location_ids && data.location_ids.length > 0 ? data.location_ids : null,
      schedule_rules: data.schedule_rules || {},
      payment_policy_override: data.payment_policy_override || null,
      valid_from: data.valid_from || null,
      valid_until: data.valid_until || null,
      sort_order: data.sort_order,
      updated_at: new Date().toISOString(),
    };

    const result = data.id
      ? await db
          .from("store_catalogs")
          .update(payload)
          .eq("id", data.id)
          .eq("store_id", identity.store_id)
          .select()
          .single()
      : await db.from("store_catalogs").insert(payload).select().single();

    if (result.error) throw new Error(result.error.message || "Erro ao salvar catalogo/cardapio.");

    if (data.auto_promote_multi_mode && !data.id) {
      const { count } = await db
        .from("store_catalogs")
        .select("id", { count: "exact", head: true })
        .eq("store_id", identity.store_id)
        .neq("status", "archived");
      if ((count || 0) > 1) {
        await db.from("stores").update({ catalog_governance_mode: "multi" }).eq("id", identity.store_id);
      }
    }

    if (data.sync_as_app_default && result.data?.id) {
      await db
        .from("store_pwa_configs")
        .update({ default_catalog_id: result.data.id })
        .eq("store_id", identity.store_id);
    }

    return result.data;
  });

export const bindCatalogToBrandedAppFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      default_catalog_id: z.string().uuid().nullable(),
      allowed_catalog_ids: z.array(z.string().uuid()).nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { error } = await db
      .from("store_pwa_configs")
      .update({
        default_catalog_id: data.default_catalog_id,
        allowed_catalog_ids: data.allowed_catalog_ids ?? null,
      })
      .eq("store_id", identity.store_id);

    if (error) throw new Error("Erro ao vincular catalogo ao App Proprio.");
    return { success: true };
  });

export const deleteStoreCatalogFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { data: cat } = await db
      .from("store_catalogs")
      .select("id, is_default")
      .eq("id", data.id)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (!cat) throw new Error("Catalogo nao encontrado.");
    if (cat.is_default) throw new Error("Nao e possivel arquivar o catalogo padrao da loja.");

    const { error } = await db
      .from("store_catalogs")
      .update({ status: "archived", updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("store_id", identity.store_id);
    if (error) throw new Error("Erro ao arquivar catalogo.");
    return { success: true };
  });

export const getProductDistributionConfigFn = createServerFn({ method: "GET" })
  .validator(z.object({ productId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], identity.store_id);
    const db = getServerClient();

    const [
      { data: product },
      { data: catalogs },
      { data: catalogLinks },
      { data: priceTables },
      { data: priceItems },
      { data: comboSlots },
    ] = await Promise.all([
      db
        .from("products")
        .select("id, item_kind, allowed_channel_keys, payment_policy_override, booking_service_id")
        .eq("id", data.productId)
        .eq("store_id", identity.store_id)
        .maybeSingle(),
      db
        .from("store_catalogs")
        .select("id, name, slug, catalog_type, is_default, status, allowed_channel_keys")
        .eq("store_id", identity.store_id)
        .neq("status", "archived")
        .order("is_default", { ascending: false })
        .order("sort_order", { ascending: true }),
      db
        .from("store_catalog_items")
        .select("*")
        .eq("store_id", identity.store_id)
        .eq("product_id", data.productId),
      db
        .from("price_tables")
        .select("id, name, code, adjustment_type, adjustment_value, is_default, active")
        .eq("store_id", identity.store_id)
        .eq("active", true)
        .order("is_default", { ascending: false }),
      db
        .from("price_table_items")
        .select("price_table_id, custom_price_cents, min_quantity, active")
        .eq("product_id", data.productId),
      db
        .from("product_combo_slots")
        .select("*, items:product_combo_slot_items(*)")
        .eq("store_id", identity.store_id)
        .eq("parent_product_id", data.productId)
        .order("sort_order", { ascending: true }),
    ]);

    return {
      product: product || null,
      catalogs: catalogs || [],
      catalogLinks: catalogLinks || [],
      priceTables: priceTables || [],
      priceItems: priceItems || [],
      comboSlots: comboSlots || [],
    };
  });

export const saveProductDistributionConfigFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      productId: z.string().uuid(),
      item_kind: ItemKindEnum.optional(),
      allowed_channel_keys: z.array(z.string()).nullable().optional(),
      payment_policy_override: CommercialPaymentRuleSchema.nullable().optional(),
      catalogs: z
        .array(
          z.object({
            catalog_id: z.string().uuid(),
            is_available: z.boolean().default(true),
            price_override_cents: z.number().int().min(0).nullable().optional(),
            compare_at_override_cents: z.number().int().min(0).nullable().optional(),
            promo_quota_qty: z.number().int().min(0).nullable().optional(),
            allowed_channel_keys: z.array(z.string()).nullable().optional(),
            payment_policy_override: CommercialPaymentRuleSchema.nullable().optional(),
          }),
        )
        .optional(),
      price_overrides: z
        .array(
          z.object({
            price_table_id: z.string().uuid(),
            custom_price_cents: z.number().int().min(0),
            min_quantity: z.number().int().min(1).default(1),
          }),
        )
        .optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { data: product } = await db
      .from("products")
      .select("id")
      .eq("id", data.productId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (!product) throw new Error("Produto nao encontrado neste tenant.");

    const productPatch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.item_kind) productPatch.item_kind = data.item_kind;
    if (data.allowed_channel_keys !== undefined) productPatch.allowed_channel_keys = data.allowed_channel_keys;
    if (data.payment_policy_override !== undefined) {
      productPatch.payment_policy_override = data.payment_policy_override;
    }
    const { error: prodErr } = await db
      .from("products")
      .update(productPatch)
      .eq("id", data.productId)
      .eq("store_id", identity.store_id);
    if (prodErr) throw new Error("Erro ao salvar regras de distribuicao do item.");

    if (Array.isArray(data.catalogs)) {
      const targetIds = data.catalogs.map((c) => c.catalog_id);
      if (targetIds.length === 0) {
        await db
          .from("store_catalog_items")
          .delete()
          .eq("store_id", identity.store_id)
          .eq("product_id", data.productId);
      } else {
        await db
          .from("store_catalog_items")
          .delete()
          .eq("store_id", identity.store_id)
          .eq("product_id", data.productId)
          .not("catalog_id", "in", `(${targetIds.join(",")})`);

        const upserts = data.catalogs.map((c) => ({
          store_id: identity.store_id!,
          catalog_id: c.catalog_id,
          product_id: data.productId,
          is_available: c.is_available,
          price_override_cents: c.price_override_cents ?? null,
          compare_at_override_cents: c.compare_at_override_cents ?? null,
          promo_quota_qty: c.promo_quota_qty ?? null,
          allowed_channel_keys: c.allowed_channel_keys ?? null,
          payment_policy_override: c.payment_policy_override ?? null,
          updated_at: new Date().toISOString(),
        }));
        const { error: linkErr } = await db
          .from("store_catalog_items")
          .upsert(upserts, { onConflict: "catalog_id,product_id" });
        if (linkErr) throw new Error("Erro ao vincular item aos catalogos selecionados.");
      }
    }

    if (Array.isArray(data.price_overrides)) {
      for (const po of data.price_overrides) {
        await db.from("price_table_items").upsert(
          {
            price_table_id: po.price_table_id,
            product_id: data.productId,
            custom_price_cents: po.custom_price_cents,
            min_quantity: po.min_quantity,
            active: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "price_table_id,product_id" },
        );
      }
    }

    return { success: true };
  });

export const updateCategoryChannelGovernanceFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      categoryId: z.string().uuid(),
      allowed_channel_keys: z.array(z.string()).nullable(),
      course_stage: CourseStageEnum.nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { error } = await db
      .from("categories")
      .update({
        allowed_channel_keys: data.allowed_channel_keys,
        course_stage: data.course_stage ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.categoryId)
      .eq("store_id", identity.store_id);

    if (error) throw new Error("Erro ao atualizar governanca de canal da categoria.");
    return { success: true };
  });

export const listSellerCommercialProfilesFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  if (!identity.store_id) throw new Error("Loja nao identificada.");
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], identity.store_id);
  const db = getServerClient();

  const [{ data: members }, { data: profiles }, { data: catalogs }, { data: tables }] = await Promise.all([
    db
      .from("workspace_members")
      .select("id, profile_id, role, profiles:profile_id (full_name, email, avatar_url)")
      .eq("store_id", identity.store_id),
    db.from("seller_commercial_profiles").select("*").eq("store_id", identity.store_id),
    db
      .from("store_catalogs")
      .select("id, name, slug, catalog_type, status")
      .eq("store_id", identity.store_id)
      .neq("status", "archived"),
    db
      .from("price_tables")
      .select("id, name, code, active")
      .eq("store_id", identity.store_id)
      .eq("active", true),
  ]);

  const byMember = new Map((profiles || []).map((p: any) => [p.member_id, p]));
  return {
    sellers: (members || []).map((m: any) => ({
      member_id: m.id,
      profile_id: m.profile_id,
      role: m.role,
      full_name: m.profiles?.full_name || m.profiles?.email || "Vendedor",
      email: m.profiles?.email || "",
      avatar_url: m.profiles?.avatar_url || null,
      commercial_profile: byMember.get(m.id) || null,
    })),
    catalogs: catalogs || [],
    priceTables: tables || [],
  };
});

export const upsertSellerCommercialProfileFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      member_id: z.string().uuid(),
      seller_code: z.string().max(40).optional().nullable(),
      allowed_catalog_ids: z.array(z.string().uuid()).nullable().optional(),
      allowed_price_table_ids: z.array(z.string().uuid()).nullable().optional(),
      default_price_table_id: z.string().uuid().nullable().optional(),
      allowed_channel_keys: z.array(z.string()).default(["seller", "proposal_crm", "whatsapp", "pdv"]),
      allowed_payment_methods: z.array(PaymentMethodCodeEnum).nullable().optional(),
      max_discount_bps: z.number().int().min(0).max(5000).default(0),
      max_markup_bps: z.number().int().min(0).max(5000).default(0),
      allow_price_override: z.boolean().default(false),
      allow_installment_override: z.boolean().default(false),
      require_manager_approval_above_limit: z.boolean().default(true),
      flex_enabled: z.boolean().default(false),
      flex_max_negative_cents: z.number().int().min(0).default(0),
      can_sell_internal_groups: z.boolean().default(true),
      is_active: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { data: member } = await db
      .from("workspace_members")
      .select("id, profile_id")
      .eq("id", data.member_id)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (!member) throw new Error("Membro/vendedor nao encontrado neste tenant.");

    const { data: saved, error } = await db
      .from("seller_commercial_profiles")
      .upsert(
        {
          store_id: identity.store_id,
          member_id: data.member_id,
          profile_id: member.profile_id,
          seller_code: data.seller_code || null,
          allowed_catalog_ids: data.allowed_catalog_ids ?? null,
          allowed_price_table_ids: data.allowed_price_table_ids ?? null,
          default_price_table_id: data.default_price_table_id ?? null,
          allowed_channel_keys: data.allowed_channel_keys,
          allowed_payment_methods: data.allowed_payment_methods ?? null,
          max_discount_bps: data.max_discount_bps,
          max_markup_bps: data.max_markup_bps,
          allow_price_override: data.allow_price_override,
          allow_installment_override: data.allow_installment_override,
          require_manager_approval_above_limit: data.require_manager_approval_above_limit,
          flex_enabled: data.flex_enabled,
          flex_max_negative_cents: data.flex_max_negative_cents,
          can_sell_internal_groups: data.can_sell_internal_groups,
          is_active: data.is_active,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,member_id" },
      )
      .select()
      .single();

    if (error) throw new Error("Erro ao salvar perfil comercial do vendedor.");

    if (Array.isArray(data.allowed_catalog_ids)) {
      await db.from("store_catalog_sellers").delete().eq("store_id", identity.store_id).eq("member_id", data.member_id);
      if (data.allowed_catalog_ids.length > 0) {
        await db.from("store_catalog_sellers").insert(
          data.allowed_catalog_ids.map((cid) => ({
            store_id: identity.store_id!,
            catalog_id: cid,
            member_id: data.member_id,
            price_table_id: data.default_price_table_id ?? null,
            is_active: true,
          })),
        );
      }
    }

    return saved;
  });

export const adjustSellerFlexBalanceFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      seller_profile_id: z.string().uuid(),
      amount_cents: z.number().int().refine((v) => v !== 0, "Valor deve ser diferente de zero."),
      reason: z.string().min(3).max(200),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, MANAGER_ROLES, identity.store_id);
    const db = getServerClient();

    const { data: current } = await db
      .from("seller_commercial_profiles")
      .select("id, flex_balance_cents")
      .eq("id", data.seller_profile_id)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (!current) throw new Error("Perfil de vendedor nao encontrado.");

    const newBalance = Number(current.flex_balance_cents || 0) + data.amount_cents;
    const { error: updErr } = await db
      .from("seller_commercial_profiles")
      .update({ flex_balance_cents: newBalance, updated_at: new Date().toISOString() })
      .eq("id", current.id)
      .eq("store_id", identity.store_id);
    if (updErr) throw new Error("Erro ao ajustar saldo Flex.");

    await db.from("seller_flex_ledger").insert({
      store_id: identity.store_id,
      seller_profile_id: current.id,
      entry_type: "manager_adjustment",
      amount_cents: data.amount_cents,
      balance_after_cents: newBalance,
      reason: data.reason.trim(),
      created_by: identity.id,
    });

    return { success: true, balance_after_cents: newBalance };
  });

export const getOmnichannelCatalogKpisFn = createServerFn({ method: "GET" })
  .validator(z.object({ startDate: z.string().optional(), endDate: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja nao identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"], identity.store_id);
    const db = getServerClient();

    let query = db
      .from("orders")
      .select(
        "id, catalog_id, channel_key, origin_channel, seller_member_id, price_table_id, total_cents, discount_cents, downpayment_required_cents, downpayment_paid_cents, balance_due_cents, status, created_at",
      )
      .eq("store_id", identity.store_id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(1000);

    if (data?.startDate) query = query.gte("created_at", data.startDate);
    if (data?.endDate) query = query.lte("created_at", data.endDate + "T23:59:59-03:00");

    const [{ data: orders }, { data: catalogs }] = await Promise.all([
      query,
      db.from("store_catalogs").select("id, name, catalog_type").eq("store_id", identity.store_id),
    ]);

    const catalogNames = new Map((catalogs || []).map((c: any) => [c.id, c.name]));
    const byCatalog = new Map<string, { label: string; orders: number; total_cents: number; downpayment_cents: number; balance_cents: number }>();
    const byChannel = new Map<string, { label: string; orders: number; total_cents: number; discount_cents: number }>();
    let totalOrders = 0;
    let totalRevenueCents = 0;
    let totalDownpaymentRequiredCents = 0;
    let totalBalanceDueCents = 0;

    for (const o of orders || []) {
      totalOrders += 1;
      const tot = Number(o.total_cents || 0);
      const dp = Number(o.downpayment_required_cents || 0);
      const bal = Number(o.balance_due_cents || 0);
      totalRevenueCents += tot;
      totalDownpaymentRequiredCents += dp;
      totalBalanceDueCents += bal;

      const cKey = o.catalog_id || "default";
      const curCat = byCatalog.get(cKey) || {
        label: (o.catalog_id && catalogNames.get(o.catalog_id)) || "Catalogo Padrao",
        orders: 0,
        total_cents: 0,
        downpayment_cents: 0,
        balance_cents: 0,
      };
      curCat.orders += 1;
      curCat.total_cents += tot;
      curCat.downpayment_cents += dp;
      curCat.balance_cents += bal;
      byCatalog.set(cKey, curCat);

      const chKey = o.channel_key || o.origin_channel || "online_store";
      const curCh = byChannel.get(chKey) || { label: chKey, orders: 0, total_cents: 0, discount_cents: 0 };
      curCh.orders += 1;
      curCh.total_cents += tot;
      curCh.discount_cents += Number(o.discount_cents || 0);
      byChannel.set(chKey, curCh);
    }

    return {
      totalOrders,
      totalRevenueCents,
      totalDownpaymentRequiredCents,
      totalBalanceDueCents,
      byCatalog: Array.from(byCatalog.entries()).map(([id, v]) => ({ id, ...v })),
      byChannel: Array.from(byChannel.entries()).map(([key, v]) => ({ key, ...v })),
    };
  });
