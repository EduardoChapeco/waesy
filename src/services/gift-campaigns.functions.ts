import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaff, assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import { getServerClient } from "@/lib/supabase";
import {
  computeGiftCampaignInvestmentCents,
  evaluateGiftCampaigns,
  validateGiftSelectionForTier,
  type GiftCampaignInput,
} from "@/lib/gifts/gift-eligibility-engine";

function generateSecureClaimToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return (
    "brd_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

const CatalogItemInputSchema = z.object({
  id: z.string().uuid().optional(),
  sku: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  variantLabel: z.string().trim().max(80).optional().nullable(),
  imageUrl: z.string().trim().url().optional().nullable().or(z.literal("")),
  unitCostCents: z.number().int().min(0).max(500_000_000),
  stockAvailable: z.number().int().min(0).max(1_000_000),
  minStockAlert: z.number().int().min(0).max(100_000).default(5),
  isActive: z.boolean().default(true),
});

const TierItemInputSchema = z.object({
  giftItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(50).default(1),
  isDefault: z.boolean().default(false),
  costOverrideCents: z.number().int().min(0).max(500_000_000).optional().nullable(),
});

const TierInputSchema = z.object({
  label: z.string().trim().min(2).max(120),
  minAmountCents: z.number().int().min(0).max(10_000_000_000),
  maxAmountCents: z.number().int().min(0).max(10_000_000_000).optional().nullable(),
  selectionMode: z.enum(["auto", "choose_one", "choose_n"]).default("auto"),
  maxChoices: z.number().int().min(1).max(20).default(1),
  allowedProductIds: z.array(z.string().trim().min(1)).default([]),
  allowedCategories: z.array(z.string().trim().min(1)).default([]),
  priority: z.number().int().min(-100).max(100).default(0),
  items: z.array(TierItemInputSchema).min(1).max(30),
});

const CampaignInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(800).optional().nullable(),
  isActive: z.boolean().default(true),
  startsAt: z.string().trim().optional().nullable(),
  endsAt: z.string().trim().optional().nullable(),
  valueBasis: z.enum(["net", "gross"]).default("net"),
  stackable: z.boolean().default(false),
  budgetCapCents: z.number().int().min(0).max(10_000_000_000).optional().nullable(),
  termsTitle: z.string().trim().min(2).max(140).default("Termo de Concessão de Brinde"),
  termsMarkdown: z.string().max(10_000).default(""),
  brandColor: z.string().trim().max(32).optional().nullable(),
  allowPickup: z.boolean().default(true),
  allowDelivery: z.boolean().default(true),
  pickupInstructions: z.string().trim().max(600).optional().nullable(),
  tiers: z.array(TierInputSchema).min(1).max(20),
});

async function loadStoreCampaignsWithTiers(supabase: ReturnType<typeof getServerClient>, storeId: string): Promise<GiftCampaignInput[]> {
  const { data: campaigns, error: cErr } = await supabase
    .from("gift_campaigns")
    .select("*")
    .eq("store_id", storeId)
    .order("created_at", { ascending: false });
  if (cErr || !campaigns?.length) return [];

  const campaignIds = campaigns.map((c: any) => c.id);
  const { data: tiers } = await supabase
    .from("gift_campaign_tiers")
    .select("*")
    .eq("store_id", storeId)
    .in("campaign_id", campaignIds);

  const tierIds = (tiers || []).map((t: any) => t.id);
  const { data: tierItems } = tierIds.length
    ? await supabase
        .from("gift_campaign_tier_items")
        .select("*, gift_item:gift_catalog_items(*)")
        .eq("store_id", storeId)
        .in("tier_id", tierIds)
    : { data: [] };

  const itemsByTier = new Map<string, any[]>();
  for (const ti of tierItems || []) {
    if (!ti.gift_item) continue;
    const arr = itemsByTier.get(ti.tier_id) || [];
    arr.push({
      id: ti.id,
      tier_id: ti.tier_id,
      gift_item_id: ti.gift_item_id,
      quantity: ti.quantity,
      is_default: ti.is_default,
      cost_override_cents: ti.cost_override_cents,
      gift_item: ti.gift_item,
    });
    itemsByTier.set(ti.tier_id, arr);
  }

  const tiersByCampaign = new Map<string, any[]>();
  for (const t of tiers || []) {
    const arr = tiersByCampaign.get(t.campaign_id) || [];
    arr.push({ ...t, items: itemsByTier.get(t.id) || [] });
    tiersByCampaign.set(t.campaign_id, arr);
  }

  return campaigns.map((c: any) => ({
    ...c,
    tiers: tiersByCampaign.get(c.id) || [],
  }));
}

async function resolveAuthoritativeSourceAmount(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  sourceType: "order" | "travel_proposal" | "tourism_trip" | "purchase" | "manual",
  sourceId: string,
): Promise<{ grossCents: number; netCents: number; reference: string; customerName?: string; customerPhone?: string; customerEmail?: string }> {
  if (sourceType === "travel_proposal") {
    const { data, error } = await supabase
      .from("travel_proposals")
      .select("id, title, client_name, client_whatsapp, client_email, pricing, public_token")
      .eq("id", sourceId)
      .eq("store_id", storeId)
      .single();
    if (error || !data) throw new Error("Proposta não encontrada para esta loja.");
    const pricing = (data.pricing || {}) as Record<string, any>;
    const netCents = Math.max(0, Math.round(Number(pricing.total_price_cents ?? pricing.total_cents ?? 0)));
    const discountCents = Math.max(0, Math.round(Number(pricing.discount_cents ?? 0)));
    return {
      grossCents: netCents + discountCents,
      netCents,
      reference: data.title || `Proposta ${data.public_token}`,
      customerName: data.client_name || undefined,
      customerPhone: data.client_whatsapp || undefined,
      customerEmail: data.client_email || undefined,
    };
  }
  if (sourceType === "tourism_trip") {
    const { data, error } = await supabase
      .from("tourism_trips")
      .select("id, trip_number, title, client_name, client_whatsapp, client_email, total_cents")
      .eq("id", sourceId)
      .eq("store_id", storeId)
      .single();
    if (error || !data) throw new Error("Viagem não encontrada para esta loja.");
    const netCents = Math.max(0, Math.round(Number(data.total_cents ?? 0)));
    return {
      grossCents: netCents,
      netCents,
      reference: data.trip_number || data.title || "Viagem",
      customerName: data.client_name || undefined,
      customerPhone: data.client_whatsapp || undefined,
      customerEmail: data.client_email || undefined,
    };
  }
  if (sourceType === "order") {
    const { data, error } = await supabase
      .from("orders")
      .select("id, order_number, total_cents, subtotal_cents, discount_cents, customer_name, customer_phone, customer_email")
      .eq("id", sourceId)
      .eq("store_id", storeId)
      .single();
    if (error || !data) throw new Error("Pedido não encontrado para esta loja.");
    const netCents = Math.max(0, Math.round(Number((data as any).total_cents ?? 0)));
    const grossCents = Math.max(netCents, Math.round(Number((data as any).subtotal_cents ?? netCents)));
    return {
      grossCents,
      netCents,
      reference: (data as any).order_number || `Pedido ${sourceId.slice(0, 8)}`,
      customerName: (data as any).customer_name || undefined,
      customerPhone: (data as any).customer_phone || undefined,
      customerEmail: (data as any).customer_email || undefined,
    };
  }
  return { grossCents: 0, netCents: 0, reference: sourceId };
}

export const getGiftDashboardOverview = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await requireStaff();
  const storeId = identity.store_id;
  if (!storeId) throw new Error("Loja não selecionada.");
  assertStoreAccess(identity, undefined, storeId);

  const supabase = getServerClient();
  const [{ data: catalog }, campaigns, { data: allocations }, { data: logs }] = await Promise.all([
    supabase.from("gift_catalog_items").select("*").eq("store_id", storeId).order("name"),
    loadStoreCampaignsWithTiers(supabase, storeId),
    supabase
      .from("order_gift_allocations")
      .select("*, gift_item:gift_catalog_items(id, name, sku, variant_label, image_url), fulfillment:order_gift_fulfillments(*)")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("gift_audit_logs")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const investment = computeGiftCampaignInvestmentCents((allocations || []) as any[]);
  const lowStockCount = (catalog || []).filter(
    (item: any) => item.is_active && (item.stock_available - item.stock_reserved) <= item.min_stock_alert,
  ).length;
  const pendingActionCount = (allocations || []).filter((a: any) =>
    ["pending_choice", "pending_address", "reserved"].includes(a.status),
  ).length;

  return {
    catalog: catalog || [],
    campaigns,
    allocations: allocations || [],
    logs: logs || [],
    metrics: {
      ...investment,
      total_allocations: (allocations || []).filter((a: any) => a.status !== "cancelled").length,
      pending_action_count: pendingActionCount,
      low_stock_count: lowStockCount,
    },
  };
});

export const upsertGiftCatalogItem = createServerFn({ method: "POST" })
  .validator(CatalogItemInputSchema)
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const payload = {
      store_id: storeId,
      sku: data.sku.toUpperCase(),
      name: data.name,
      description: data.description || null,
      variant_label: data.variantLabel || null,
      image_url: data.imageUrl || null,
      unit_cost_cents: data.unitCostCents,
      stock_available: data.stockAvailable,
      min_stock_alert: data.minStockAlert,
      is_active: data.isActive,
      updated_at: new Date().toISOString(),
    };

    const query = data.id
      ? supabase.from("gift_catalog_items").update(payload).eq("id", data.id).eq("store_id", storeId)
      : supabase.from("gift_catalog_items").insert(payload);

    const { data: saved, error } = await query.select("*").single();
    if (error || !saved) throw new Error(`Erro ao salvar brinde: ${error?.message || "desconhecido"}`);

    await supabase.from("gift_audit_logs").insert({
      store_id: storeId,
      gift_item_id: saved.id,
      action: data.id ? "catalog_item_updated" : "catalog_item_created",
      actor_id: identity.id,
      actor_role: identity.role,
      after_state: saved,
    });

    return saved;
  });

export const upsertGiftCampaign = createServerFn({ method: "POST" })
  .validator(CampaignInputSchema)
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();

    // Valida que todos os giftItemId pertencem a esta loja (bloqueia injeção cross-tenant)
    const allGiftIds = Array.from(
      new Set(data.tiers.flatMap((t) => t.items.map((i) => i.giftItemId))),
    );
    const { data: ownedItems } = await supabase
      .from("gift_catalog_items")
      .select("id")
      .eq("store_id", storeId)
      .in("id", allGiftIds);
    const ownedSet = new Set((ownedItems || []).map((i: any) => i.id));
    if (allGiftIds.some((id) => !ownedSet.has(id))) {
      throw new Error("Um ou mais brindes selecionados não pertencem a esta loja.");
    }

    const campaignPayload = {
      store_id: storeId,
      name: data.name,
      description: data.description || null,
      is_active: data.isActive,
      starts_at: data.startsAt || null,
      ends_at: data.endsAt || null,
      value_basis: data.valueBasis,
      stackable: data.stackable,
      budget_cap_cents: data.budgetCapCents ?? null,
      terms_title: data.termsTitle,
      terms_markdown: data.termsMarkdown,
      brand_color: data.brandColor || null,
      allow_pickup: data.allowPickup,
      allow_delivery: data.allowDelivery,
      pickup_instructions: data.pickupInstructions || null,
      updated_at: new Date().toISOString(),
    };

    const { data: campaign, error: cErr } = data.id
      ? await supabase
          .from("gift_campaigns")
          .update(campaignPayload)
          .eq("id", data.id)
          .eq("store_id", storeId)
          .select("*")
          .single()
      : await supabase
          .from("gift_campaigns")
          .insert({ ...campaignPayload, created_by: identity.id })
          .select("*")
          .single();

    if (cErr || !campaign) throw new Error(`Erro ao salvar campanha: ${cErr?.message || "desconhecido"}`);

    // Recria faixas de forma limpa dentro do escopo da loja
    await supabase.from("gift_campaign_tiers").delete().eq("campaign_id", campaign.id).eq("store_id", storeId);

    for (const tier of data.tiers) {
      const { data: savedTier, error: tErr } = await supabase
        .from("gift_campaign_tiers")
        .insert({
          campaign_id: campaign.id,
          store_id: storeId,
          label: tier.label,
          min_amount_cents: tier.minAmountCents,
          max_amount_cents: tier.maxAmountCents ?? null,
          selection_mode: tier.selectionMode,
          max_choices: tier.maxChoices,
          allowed_product_ids: tier.allowedProductIds,
          allowed_categories: tier.allowedCategories,
          priority: tier.priority,
        })
        .select("*")
        .single();
      if (tErr || !savedTier) throw new Error(`Erro ao salvar faixa: ${tErr?.message || "desconhecido"}`);

      const tierItemsRows = tier.items.map((item) => ({
        tier_id: savedTier.id,
        store_id: storeId,
        gift_item_id: item.giftItemId,
        quantity: item.quantity,
        is_default: item.isDefault,
        cost_override_cents: item.costOverrideCents ?? null,
      }));
      const { error: tiErr } = await supabase.from("gift_campaign_tier_items").insert(tierItemsRows);
      if (tiErr) throw new Error(`Erro ao vincular brindes da faixa: ${tiErr.message}`);
    }

    await supabase.from("gift_audit_logs").insert({
      store_id: storeId,
      campaign_id: campaign.id,
      action: data.id ? "campaign_updated" : "campaign_created",
      actor_id: identity.id,
      actor_role: identity.role,
      after_state: { name: campaign.name, tiers_count: data.tiers.length },
    });

    return campaign;
  });

export const createManualGiftAllocation = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sourceType: z.enum(["order", "travel_proposal", "tourism_trip", "purchase", "manual"]),
      sourceId: z.string().trim().min(1).max(120),
      sourceReference: z.string().trim().max(160).optional().nullable(),
      giftItemId: z.string().uuid(),
      quantity: z.number().int().min(1).max(50).default(1),
      reason: z.string().trim().min(5, "Informe o motivo da concessão manual.").max(400),
      customerName: z.string().trim().max(140).optional().nullable(),
      customerPhone: z.string().trim().max(40).optional().nullable(),
      customerEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const { data: giftItem, error: gErr } = await supabase
      .from("gift_catalog_items")
      .select("*")
      .eq("id", data.giftItemId)
      .eq("store_id", storeId)
      .single();
    if (gErr || !giftItem) throw new Error("Brinde não encontrado nesta loja.");

    const availableToPromise = giftItem.stock_available - giftItem.stock_reserved;
    if (availableToPromise < data.quantity) {
      throw new Error(`Estoque insuficiente para "${giftItem.name}". Disponível: ${Math.max(0, availableToPromise)}.`);
    }

    const sourceInfo = await resolveAuthoritativeSourceAmount(supabase, storeId, data.sourceType, data.sourceId);
    const claimToken = generateSecureClaimToken();

    const { data: alloc, error: aErr } = await supabase
      .from("order_gift_allocations")
      .insert({
        store_id: storeId,
        gift_item_id: giftItem.id,
        source_type: data.sourceType,
        source_id: data.sourceId,
        source_reference: data.sourceReference || sourceInfo.reference,
        source_amount_cents: sourceInfo.netCents,
        quantity: data.quantity,
        origin: "manual",
        unit_cost_snapshot_cents: giftItem.unit_cost_cents,
        status: "pending_address",
        claim_token: claimToken,
        customer_name: data.customerName || sourceInfo.customerName || null,
        customer_phone: data.customerPhone || sourceInfo.customerPhone || null,
        customer_email: data.customerEmail || sourceInfo.customerEmail || null,
        reason: data.reason,
        created_by: identity.id,
      })
      .select("*")
      .single();
    if (aErr || !alloc) throw new Error(`Falha ao alocar brinde: ${aErr?.message || "desconhecido"}`);

    await supabase
      .from("gift_catalog_items")
      .update({ stock_reserved: giftItem.stock_reserved + data.quantity })
      .eq("id", giftItem.id)
      .eq("store_id", storeId);

    await supabase.from("gift_audit_logs").insert({
      store_id: storeId,
      allocation_id: alloc.id,
      gift_item_id: giftItem.id,
      action: "manual_allocation_created",
      actor_id: identity.id,
      actor_role: identity.role,
      reason: data.reason,
      after_state: { quantity: data.quantity, unit_cost_snapshot_cents: giftItem.unit_cost_cents, source_id: data.sourceId },
    });

    return alloc;
  });

export const updateGiftAllocationStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      allocationId: z.string().uuid(),
      status: z.enum(["delivered", "picked_up", "cancelled"]),
      reason: z.string().trim().max(400).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const { data: alloc, error: aErr } = await supabase
      .from("order_gift_allocations")
      .select("*, gift_item:gift_catalog_items(*)")
      .eq("id", data.allocationId)
      .eq("store_id", storeId)
      .single();
    if (aErr || !alloc) throw new Error("Alocação de brinde não encontrada.");
    if (["delivered", "picked_up", "cancelled"].includes(alloc.status)) {
      throw new Error("Esta alocação já está finalizada.");
    }

    const giftItem = alloc.gift_item;
    const nowIso = new Date().toISOString();
    const patch: Record<string, any> = { status: data.status, updated_at: nowIso };
    if (data.status === "delivered" || data.status === "picked_up") {
      patch.dre_posted_at = nowIso;
    }

    const { data: updated, error: uErr } = await supabase
      .from("order_gift_allocations")
      .update(patch)
      .eq("id", alloc.id)
      .eq("store_id", storeId)
      .select("*")
      .single();
    if (uErr || !updated) throw new Error(`Erro ao atualizar status: ${uErr?.message || "desconhecido"}`);

    if (giftItem) {
      if (data.status === "cancelled") {
        await supabase
          .from("gift_catalog_items")
          .update({ stock_reserved: Math.max(0, giftItem.stock_reserved - alloc.quantity) })
          .eq("id", giftItem.id)
          .eq("store_id", storeId);
      } else {
        await supabase
          .from("gift_catalog_items")
          .update({
            stock_available: Math.max(0, giftItem.stock_available - alloc.quantity),
            stock_reserved: Math.max(0, giftItem.stock_reserved - alloc.quantity),
          })
          .eq("id", giftItem.id)
          .eq("store_id", storeId);
      }
    }

    if ((data.status === "delivered" || data.status === "picked_up") && !alloc.dre_posted_at) {
      const realizedCents = alloc.unit_cost_snapshot_cents * alloc.quantity + (alloc.shipping_cost_cents || 0);
      if (alloc.campaign_id) {
        const { data: camp } = await supabase
          .from("gift_campaigns")
          .select("spent_cost_cents")
          .eq("id", alloc.campaign_id)
          .eq("store_id", storeId)
          .single();
        if (camp) {
          await supabase
            .from("gift_campaigns")
            .update({ spent_cost_cents: Number(camp.spent_cost_cents || 0) + realizedCents })
            .eq("id", alloc.campaign_id)
            .eq("store_id", storeId);
        }
      }
      if (realizedCents > 0) {
        await supabase.from("financial_transactions").insert({
          store_id: storeId,
          type: "expense_other",
          amount_cents: -realizedCents,
          category: "marketing_brindes",
          description: `Custo de brinde (${giftItem?.name || "Brinde"} x${alloc.quantity}) — ${alloc.source_reference || alloc.source_id.slice(0, 8)}`,
          reference_date: nowIso.slice(0, 10),
          created_by: identity.id,
        });
      }
    }

    await supabase.from("gift_audit_logs").insert({
      store_id: storeId,
      allocation_id: alloc.id,
      campaign_id: alloc.campaign_id,
      gift_item_id: alloc.gift_item_id,
      action: `allocation_${data.status}`,
      actor_id: identity.id,
      actor_role: identity.role,
      reason: data.reason || null,
      before_state: { status: alloc.status },
      after_state: { status: data.status, dre_posted_at: patch.dre_posted_at || null },
    });

    return updated;
  });

export const getPublicGiftClaimByToken = createServerFn({ method: "GET" })
  .validator(z.object({ claimToken: z.string().trim().min(8).max(120) }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const { data: alloc, error } = await supabase
      .from("order_gift_allocations")
      .select("*, gift_item:gift_catalog_items(id, name, variant_label, image_url, sku), fulfillment:order_gift_fulfillments(*)")
      .eq("claim_token", data.claimToken)
      .maybeSingle();
    if (error || !alloc) return null;

    const [{ data: rawStore }, campaigns] = await Promise.all([
      supabase.from("stores").select("id, name, logo_url, phone, settings").eq("id", alloc.store_id).maybeSingle(),
      alloc.campaign_id ? loadStoreCampaignsWithTiers(supabase, alloc.store_id) : Promise.resolve([]),
    ]);
    const rawSettings = (rawStore?.settings && typeof rawStore.settings === "object" ? rawStore.settings : {}) as Record<string, any>;
    const store = rawStore
      ? {
          id: rawStore.id,
          name: rawStore.name,
          logo_url: rawStore.logo_url,
          brand_color: (rawSettings.brand_color || rawSettings.primary_color || null) as string | null,
          whatsapp_phone: (rawStore.phone || rawSettings.whatsapp_phone || rawSettings.contact_whatsapp || null) as string | null,
        }
      : null;

    const campaign = campaigns.find((c) => c.id === alloc.campaign_id) || null;
    const evaluation = campaign
      ? evaluateGiftCampaigns([campaign], {
          grossAmountCents: alloc.source_amount_cents,
          netAmountCents: alloc.source_amount_cents,
        })
      : null;

    const matchedTier = evaluation?.eligible_tiers.find((t) => t.tier_id === alloc.tier_id) || evaluation?.eligible_tiers[0] || null;

    return {
      allocation: {
        id: alloc.id,
        status: alloc.status,
        quantity: alloc.quantity,
        source_reference: alloc.source_reference,
        customer_name: alloc.customer_name,
        terms_accepted_at: alloc.terms_accepted_at,
        gift_item: alloc.gift_item,
        fulfillment: Array.isArray(alloc.fulfillment) ? alloc.fulfillment[0] || null : alloc.fulfillment || null,
      },
      store,
      campaign: campaign
        ? {
            name: campaign.name,
            terms_title: (campaign as any).terms_title || "Termo de Concessão de Brinde",
            terms_markdown: (campaign as any).terms_markdown || "",
            terms_version: (campaign as any).terms_version || 1,
            brand_color: (campaign as any).brand_color || store?.brand_color || null,
            allow_pickup: (campaign as any).allow_pickup !== false,
            allow_delivery: (campaign as any).allow_delivery !== false,
            pickup_instructions: (campaign as any).pickup_instructions || null,
          }
        : null,
      eligible_tier: matchedTier,
    };
  });

export const submitPublicGiftClaimByToken = createServerFn({ method: "POST" })
  .validator(
    z.object({
      claimToken: z.string().trim().min(8).max(120),
      selectedGiftItemId: z.string().uuid().optional(),
      fulfillmentMode: z.enum(["pickup", "delivery"]),
      recipientName: z.string().trim().min(2).max(140),
      recipientPhone: z.string().trim().min(8).max(40),
      scheduledDate: z.string().trim().optional().nullable(),
      termsAccepted: z.literal(true, { errorMap: () => ({ message: "Você precisa aceitar o termo do brinde." }) }),
      address: z
        .object({
          cep: z.string().trim().min(8).max(12),
          street: z.string().trim().min(2).max(180),
          number: z.string().trim().min(1).max(30),
          complement: z.string().trim().max(120).optional(),
          neighborhood: z.string().trim().min(2).max(120),
          city: z.string().trim().min(2).max(120),
          state: z.string().trim().length(2),
        })
        .optional()
        .nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    const supabase = getServerClient();

    const { data: alloc, error } = await supabase
      .from("order_gift_allocations")
      .select("*")
      .eq("claim_token", data.claimToken)
      .maybeSingle();
    if (error || !alloc) throw new Error("Link de brinde inválido ou expirado.");
    if (["delivered", "picked_up", "cancelled"].includes(alloc.status)) {
      throw new Error("Este brinde já foi finalizado.");
    }

    if (data.fulfillmentMode === "delivery" && !data.address) {
      throw new Error("Informe o endereço completo para entrega.");
    }

    let nextGiftItemId = alloc.gift_item_id;
    let termsVersion = 1;

    if (alloc.campaign_id && data.selectedGiftItemId) {
      const campaigns = await loadStoreCampaignsWithTiers(supabase, alloc.store_id);
      const campaign = campaigns.find((c) => c.id === alloc.campaign_id);
      if (campaign) {
        termsVersion = (campaign as any).terms_version || 1;
        const evalRes = evaluateGiftCampaigns([campaign], {
          grossAmountCents: alloc.source_amount_cents,
          netAmountCents: alloc.source_amount_cents,
        });
        const tier = evalRes.eligible_tiers.find((t) => t.tier_id === alloc.tier_id) || evalRes.eligible_tiers[0];
        if (!tier) throw new Error("Faixa de brinde não mais elegível para este pedido.");
        const validation = validateGiftSelectionForTier(tier, [data.selectedGiftItemId]);
        if (!validation.ok) throw new Error(validation.error);
        nextGiftItemId = validation.selected[0].gift_item_id;
      }
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from("order_gift_allocations")
      .update({
        gift_item_id: nextGiftItemId,
        origin: data.selectedGiftItemId ? "customer_choice" : alloc.origin,
        status: "scheduled",
        terms_version: termsVersion,
        terms_accepted_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", alloc.id)
      .eq("store_id", alloc.store_id);

    await supabase.from("order_gift_fulfillments").upsert(
      {
        allocation_id: alloc.id,
        store_id: alloc.store_id,
        fulfillment_mode: data.fulfillmentMode,
        recipient_name: data.recipientName,
        recipient_phone: data.recipientPhone,
        address_json: data.fulfillmentMode === "delivery" ? data.address : null,
        scheduled_date: data.scheduledDate || null,
        updated_at: nowIso,
      },
      { onConflict: "allocation_id" },
    );

    await supabase.from("gift_audit_logs").insert({
      store_id: alloc.store_id,
      allocation_id: alloc.id,
      campaign_id: alloc.campaign_id,
      gift_item_id: nextGiftItemId,
      action: "customer_claim_submitted",
      actor_id: identity?.id || null,
      actor_role: identity ? identity.role : "public_claim_token",
      after_state: {
        fulfillment_mode: data.fulfillmentMode,
        terms_version: termsVersion,
        selected_gift_item_id: nextGiftItemId,
      },
    });

    return { success: true, status: "scheduled" };
  });

/**
 * Avalia automaticamente as campanhas ativas contra o valor REAL do registro no banco
 * (Zero-Trust: ignora qualquer valor enviado pelo cliente), reserva estoque e cria
 * alocações idempotentes + tokens de resgate.
 */
export const autoAllocateGiftsForSource = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sourceType: z.enum(["order", "travel_proposal", "tourism_trip"]),
      sourceId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const sourceInfo = await resolveAuthoritativeSourceAmount(supabase, storeId, data.sourceType, data.sourceId);
    const campaigns = await loadStoreCampaignsWithTiers(supabase, storeId);
    const evalRes = evaluateGiftCampaigns(campaigns, {
      grossAmountCents: sourceInfo.grossCents,
      netAmountCents: sourceInfo.netCents,
    });

    if (evalRes.eligible_tiers.length === 0) {
      return { allocated: [], message: "Nenhuma campanha elegível para o valor deste registro.", next_tier_hint: evalRes.next_tier_hint };
    }

    const { data: existingAllocs } = await supabase
      .from("order_gift_allocations")
      .select("campaign_id, tier_id, status")
      .eq("store_id", storeId)
      .eq("source_type", data.sourceType)
      .eq("source_id", data.sourceId)
      .neq("status", "cancelled");

    const existingKeys = new Set(
      (existingAllocs || []).map((a: any) => `${a.campaign_id || ""}:${a.tier_id || ""}`),
    );

    const created: any[] = [];
    for (const tier of evalRes.eligible_tiers) {
      const key = `${tier.campaign_id}:${tier.tier_id}`;
      if (existingKeys.has(key)) continue;

      const defaultOption =
        tier.auto_granted_items[0] ||
        tier.options.find((o) => o.is_default && o.in_stock) ||
        tier.options.find((o) => o.in_stock);
      if (!defaultOption) continue;

      const claimToken = generateSecureClaimToken();
      const initialStatus = tier.requires_customer_choice ? "pending_choice" : "pending_address";

      const { data: alloc, error: aErr } = await supabase
        .from("order_gift_allocations")
        .insert({
          store_id: storeId,
          campaign_id: tier.campaign_id,
          tier_id: tier.tier_id,
          gift_item_id: defaultOption.gift_item_id,
          source_type: data.sourceType,
          source_id: data.sourceId,
          source_reference: sourceInfo.reference,
          source_amount_cents: sourceInfo.netCents,
          quantity: defaultOption.quantity,
          origin: "auto",
          unit_cost_snapshot_cents: defaultOption.effective_unit_cost_cents,
          status: initialStatus,
          claim_token: claimToken,
          customer_name: sourceInfo.customerName || null,
          customer_phone: sourceInfo.customerPhone || null,
          customer_email: sourceInfo.customerEmail || null,
          created_by: identity.id,
        })
        .select("*")
        .single();
      if (aErr || !alloc) continue;

      const { data: itemRow } = await supabase
        .from("gift_catalog_items")
        .select("stock_reserved")
        .eq("id", defaultOption.gift_item_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (itemRow) {
        await supabase
          .from("gift_catalog_items")
          .update({ stock_reserved: Number(itemRow.stock_reserved || 0) + defaultOption.quantity })
          .eq("id", defaultOption.gift_item_id)
          .eq("store_id", storeId);
      }

      await supabase.from("gift_audit_logs").insert({
        store_id: storeId,
        allocation_id: alloc.id,
        campaign_id: tier.campaign_id,
        gift_item_id: defaultOption.gift_item_id,
        action: "auto_allocation_created",
        actor_id: identity.id,
        actor_role: identity.role,
        after_state: {
          source_type: data.sourceType,
          source_id: data.sourceId,
          source_amount_cents: sourceInfo.netCents,
          tier_label: tier.tier_label,
          quantity: defaultOption.quantity,
        },
      });

      created.push(alloc);
    }

    return { allocated: created, next_tier_hint: evalRes.next_tier_hint };
  });

/**
 * Ajuste manual auditado de estoque de brindes (entrada, perda, inventário).
 */
export const adjustGiftCatalogStock = createServerFn({ method: "POST" })
  .validator(
    z.object({
      giftItemId: z.string().uuid(),
      delta: z.number().int().refine((v) => v !== 0, "Informe um ajuste diferente de zero."),
      reason: z.string().trim().min(3).max(300),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const { data: item, error: fErr } = await supabase
      .from("gift_catalog_items")
      .select("*")
      .eq("id", data.giftItemId)
      .eq("store_id", storeId)
      .single();
    if (fErr || !item) throw new Error("Brinde não encontrado nesta loja.");

    const nextAvailable = item.stock_available + data.delta;
    if (nextAvailable < item.stock_reserved) {
      throw new Error(
        `Ajuste inválido: estoque ficaria abaixo das ${item.stock_reserved} unidade(s) já reservadas.`,
      );
    }

    const { data: updated, error: uErr } = await supabase
      .from("gift_catalog_items")
      .update({ stock_available: nextAvailable, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("store_id", storeId)
      .select("*")
      .single();
    if (uErr || !updated) throw new Error(`Falha ao ajustar estoque: ${uErr?.message || "desconhecido"}`);

    await supabase.from("gift_audit_logs").insert({
      store_id: storeId,
      gift_item_id: item.id,
      action: data.delta > 0 ? "stock_entry" : "stock_adjustment_out",
      actor_id: identity.id,
      actor_role: identity.role,
      reason: data.reason,
      before_state: { stock_available: item.stock_available },
      after_state: { stock_available: nextAvailable, delta: data.delta },
    });

    return updated;
  });

function resolveAuthoritativeProposalCents(
  proposalRow: any,
  selectedOptionId?: string | null,
): { grossCents: number; netCents: number } {
  const options: any[] = Array.isArray(proposalRow?.options) ? proposalRow.options : [];
  const selectedOpt = selectedOptionId
    ? options.find((o) => String(o?.id || "") === String(selectedOptionId))
    : null;
  const pricing = (selectedOpt?.pricing || proposalRow?.pricing || {}) as Record<string, any>;
  const netCents = Math.max(
    0,
    Math.round(Number(pricing.total_price_cents ?? pricing.total_cents ?? proposalRow?.total_cents ?? 0) || 0),
  );
  const discountCents = Math.max(0, Math.round(Number(pricing.discount_cents ?? 0) || 0));
  const grossCents = Math.max(netCents, netCents + discountCents);
  return { grossCents, netCents };
}

/**
 * Prévia pública Zero-Trust de brindes elegíveis para uma proposta comercial.
 * Ignora valores do cliente: lê a proposta diretamente no servidor via public_token
 * e devolve apenas metadados seguros (sem custos internos nem PII).
 */
export const getPublicProposalGiftPreview = createServerFn({ method: "GET" })
  .validator(
    z.object({
      token: z.string().trim().min(6).max(120),
      selectedOptionId: z.string().trim().max(120).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const { data: prop } = await supabase
      .from("travel_proposals")
      .select("id, store_id, pricing, options, total_cents, status")
      .eq("public_token", data.token)
      .maybeSingle();
    if (!prop?.id || !prop.store_id) {
      return { eligibleTiers: [], nextTierHint: null };
    }

    const { grossCents, netCents } = resolveAuthoritativeProposalCents(prop, data.selectedOptionId);
    if (netCents <= 0) {
      return { eligibleTiers: [], nextTierHint: null };
    }

    const campaigns = await loadStoreCampaignsWithTiers(supabase, prop.store_id);
    if (campaigns.length === 0) {
      return { eligibleTiers: [], nextTierHint: null };
    }

    const evalRes = evaluateGiftCampaigns(campaigns, {
      grossAmountCents: grossCents,
      netAmountCents: netCents,
    });

    return {
      eligibleTiers: evalRes.eligible_tiers.map((t) => ({
        campaignId: t.campaign_id,
        campaignName: t.campaign_name,
        tierId: t.tier_id,
        tierLabel: t.tier_label,
        selectionMode: t.selection_mode,
        maxChoices: t.max_choices,
        requiresCustomerChoice: t.requires_customer_choice,
        options: t.options
          .filter((o) => o.in_stock)
          .map((o) => ({
            giftItemId: o.gift_item_id,
            name: o.name,
            variantLabel: o.variant_label || null,
            imageUrl: o.image_url || null,
            quantity: o.quantity,
          })),
      })),
      nextTierHint: evalRes.next_tier_hint
        ? {
            campaignName: evalRes.next_tier_hint.campaign_name,
            tierLabel: evalRes.next_tier_hint.next_tier_label,
            missingAmountCents: evalRes.next_tier_hint.missing_cents,
          }
        : null,
    };
  });

/**
 * Alocação pública Zero-Trust pós-aceite de proposta.
 * Valida no servidor que a proposta já foi aceita (`status === 'accepted'`),
 * recalcula elegibilidade sobre o valor autoritativo e devolve os links `/brinde/:claimToken`.
 */
export const allocatePublicProposalAcceptedGifts = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().trim().min(6).max(120),
      selectedOptionId: z.string().trim().max(120).optional().nullable(),
      customerName: z.string().trim().max(160).optional().nullable(),
      customerPhone: z.string().trim().max(40).optional().nullable(),
      customerEmail: z.string().trim().max(160).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const { data: prop } = await supabase
      .from("travel_proposals")
      .select("id, store_id, title, pricing, options, total_cents, status")
      .eq("public_token", data.token)
      .maybeSingle();

    if (!prop?.id || !prop.store_id || prop.status !== "accepted") {
      return { claims: [] };
    }

    const storeId = prop.store_id;
    const { grossCents, netCents } = resolveAuthoritativeProposalCents(prop, data.selectedOptionId);
    if (netCents <= 0) return { claims: [] };

    const campaigns = await loadStoreCampaignsWithTiers(supabase, storeId);
    if (campaigns.length === 0) return { claims: [] };

    const evalRes = evaluateGiftCampaigns(campaigns, {
      grossAmountCents: grossCents,
      netAmountCents: netCents,
    });
    if (evalRes.eligible_tiers.length === 0) return { claims: [] };

    const { data: existingAllocs } = await supabase
      .from("order_gift_allocations")
      .select("id, campaign_id, tier_id, claim_token, status")
      .eq("store_id", storeId)
      .eq("source_type", "travel_proposal")
      .eq("source_id", prop.id)
      .neq("status", "cancelled");

    const existingByKey = new Map<string, any>();
    for (const a of existingAllocs || []) {
      existingByKey.set(`${a.campaign_id || ""}:${a.tier_id || ""}`, a);
    }

    const claims: Array<{
      claimToken: string;
      claimUrl: string;
      campaignName: string;
      tierLabel: string;
      requiresChoice: boolean;
    }> = [];

    for (const tier of evalRes.eligible_tiers) {
      const key = `${tier.campaign_id}:${tier.tier_id}`;
      const existing = existingByKey.get(key);
      if (existing?.claim_token) {
        claims.push({
          claimToken: existing.claim_token,
          claimUrl: `/brinde/${existing.claim_token}`,
          campaignName: tier.campaign_name,
          tierLabel: tier.tier_label,
          requiresChoice: tier.requires_customer_choice,
        });
        continue;
      }

      const defaultOption =
        tier.auto_granted_items[0] ||
        tier.options.find((o) => o.is_default && o.in_stock) ||
        tier.options.find((o) => o.in_stock);
      if (!defaultOption) continue;

      const claimToken = generateSecureClaimToken();
      const initialStatus = tier.requires_customer_choice ? "pending_choice" : "pending_address";

      const { data: alloc, error: aErr } = await supabase
        .from("order_gift_allocations")
        .insert({
          store_id: storeId,
          campaign_id: tier.campaign_id,
          tier_id: tier.tier_id,
          gift_item_id: defaultOption.gift_item_id,
          source_type: "travel_proposal",
          source_id: prop.id,
          source_reference: prop.title || prop.id.slice(0, 8),
          source_amount_cents: netCents,
          quantity: defaultOption.quantity,
          origin: "auto",
          unit_cost_snapshot_cents: defaultOption.effective_unit_cost_cents,
          status: initialStatus,
          claim_token: claimToken,
          customer_name: data.customerName?.trim() || null,
          customer_phone: data.customerPhone?.trim() || null,
          customer_email: data.customerEmail?.trim() || null,
        })
        .select("id, claim_token")
        .single();

      if (aErr || !alloc?.claim_token) continue;

      const { data: itemRow } = await supabase
        .from("gift_catalog_items")
        .select("stock_reserved")
        .eq("id", defaultOption.gift_item_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (itemRow) {
        await supabase
          .from("gift_catalog_items")
          .update({ stock_reserved: Number(itemRow.stock_reserved || 0) + defaultOption.quantity })
          .eq("id", defaultOption.gift_item_id)
          .eq("store_id", storeId);
      }

      await supabase.from("gift_audit_logs").insert({
        store_id: storeId,
        allocation_id: alloc.id,
        campaign_id: tier.campaign_id,
        gift_item_id: defaultOption.gift_item_id,
        action: "public_checkout_gift_allocated",
        actor_role: "customer",
        after_state: {
          source_type: "travel_proposal",
          source_id: prop.id,
          source_amount_cents: netCents,
          tier_label: tier.tier_label,
          quantity: defaultOption.quantity,
        },
      });

      claims.push({
        claimToken: alloc.claim_token,
        claimUrl: `/brinde/${alloc.claim_token}`,
        campaignName: tier.campaign_name,
        tierLabel: tier.tier_label,
        requiresChoice: tier.requires_customer_choice,
      });
    }

    return { claims };
  });

/**
 * Lista brindes alocados para um pedido/proposta/viagem específico + catálogo ativo da loja
 * para permitir alocação automática, vinculação manual e envio do link `/brinde/:claimToken`
 * diretamente de dentro da tela da venda.
 */
export const listGiftsForSource = createServerFn({ method: "GET" })
  .validator(
    z.object({
      sourceType: z.enum(["order", "travel_proposal", "tourism_trip"]),
      sourceId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const supabase = getServerClient();
    const [{ data: allocations }, { data: catalog }] = await Promise.all([
      supabase
        .from("order_gift_allocations")
        .select("*, gift_item:gift_catalog_items(id, name, sku, variant_label), campaign:gift_campaigns(id, name)")
        .eq("store_id", storeId)
        .eq("source_type", data.sourceType)
        .eq("source_id", data.sourceId)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false }),
      supabase
        .from("gift_catalog_items")
        .select("id, sku, name, variant_label, stock_available, stock_reserved, unit_cost_cents")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("name", { ascending: true }),
    ]);

    return {
      allocations: allocations || [],
      catalog: catalog || [],
    };
  });
