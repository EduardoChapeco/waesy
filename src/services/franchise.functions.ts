/**
 * franchise.functions.ts — BFF Zero-Trust da Franqueadora (Franchise Network)
 *
 * Princípios:
 * - Cada franqueado opera em seu próprio `store_id` 100% isolado.
 * - A franqueadora visualiza apenas KPIs consolidados, status operacional e
 *   apuração de royalties/fundo de marketing de unidades com consentimento ativo
 *   (`data_sharing_consent_at IS NOT NULL`), via RPC SECURITY DEFINER.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { logAuditAction } from "@/services/audit.functions";

export const CreateFranchiseNetworkSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífen"),
  defaultRoyaltyPct: z.number().min(0).max(100).default(5),
  defaultMarketingFundPct: z.number().min(0).max(100).default(2),
  catalogGovernanceMode: z.enum(["locked", "price_band", "flexible"]).default("price_band"),
});

export const LinkFranchiseUnitSchema = z.object({
  networkId: z.string().uuid(),
  targetStoreId: z.string().uuid(),
  unitCode: z.string().min(2).max(32),
  territoryCity: z.string().min(2).max(100),
  territoryState: z.string().min(2).max(4).default("SC"),
  franchiseeLegalName: z.string().max(160).optional(),
  franchiseeCnpj: z.string().max(24).optional(),
  royaltyPctOverride: z.number().min(0).max(100).nullable().optional(),
  marketingFundPctOverride: z.number().min(0).max(100).nullable().optional(),
  grantDataSharingConsent: z.boolean().default(true),
});

export const UpdateFranchiseUnitSchema = z.object({
  unitId: z.string().uuid(),
  status: z.enum(["onboarding", "active", "suspended", "terminated"]).optional(),
  royaltyPctOverride: z.number().min(0).max(100).nullable().optional(),
  marketingFundPctOverride: z.number().min(0).max(100).nullable().optional(),
  exposeInNetworkApp: z.boolean().optional(),
});

export const getFranchiseNetworkConsoleFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        periodDays: z.number().int().min(1).max(365).optional().default(30),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);
    const db = getServerClient();

    const { data: storeRow } = await db
      .from("stores")
      .select("id, name, slug, organization_id")
      .eq("id", identity.store_id)
      .maybeSingle();

    if (!storeRow?.organization_id) {
      return { network: null, overview: null, units: [], store: storeRow };
    }

    const { data: network } = await db
      .from("franchise_networks")
      .select("*")
      .eq("organization_id", storeRow.organization_id)
      .eq("is_active", true)
      .maybeSingle();

    if (!network) {
      return { network: null, overview: null, units: [], store: storeRow };
    }

    const periodDays = data?.periodDays || 30;
    const toDate = new Date();
    const fromDate = new Date(toDate.getTime() - periodDays * 24 * 60 * 60 * 1000);

    const [{ data: overviewRows }, { data: unitsRows }, { data: healthRows }] = await Promise.all([
      db.rpc("get_franchise_network_overview", {
        p_network_id: network.id,
        p_from: fromDate.toISOString(),
        p_to: toDate.toISOString(),
      }),
      db
        .from("franchise_units")
        .select(
          "id, unit_code, brand_label, territory_city, territory_state, franchisee_legal_name, franchisee_cnpj, status, royalty_pct_override, marketing_fund_pct_override, data_sharing_consent_at, expose_in_network_app, store_id, stores(id, name, slug, city, state, settings)",
        )
        .eq("network_id", network.id)
        .order("created_at", { ascending: false }),
      db
        .rpc("list_franchise_units_health", {
          p_network_id: network.id,
          p_from: fromDate.toISOString(),
          p_to: toDate.toISOString(),
        })
        .then((r) => r, () => ({ data: [] as any[] })),
    ]);

    const overview = Array.isArray(overviewRows) ? overviewRows[0] || null : overviewRows || null;
    const healthMap = new Map<string, any>(
      ((Array.isArray(healthRows) ? healthRows : []) as any[]).map((h) => [h.store_id, h]),
    );

    const linkedStoreIds = new Set<string>(((unitsRows || []) as any[]).map((u) => u.store_id));
    const memberStoreIds = (identity.memberships || [])
      .filter((m) => ["owner", "admin"].includes(m.role) && !linkedStoreIds.has(m.store_id))
      .map((m) => m.store_id);

    let linkableStores: Array<{ id: string; name: string; slug: string; city: string | null; state: string | null }> = [];
    if (memberStoreIds.length > 0) {
      const { data: candidateStores } = await db
        .from("stores")
        .select("id, name, slug, city, state")
        .in("id", memberStoreIds)
        .order("name", { ascending: true });
      linkableStores = (candidateStores || []) as any[];
    }

    const units = ((unitsRows || []) as any[]).map((u) => {
      const s = Array.isArray(u.stores) ? u.stores[0] : u.stores;
      const pauseUntil = s?.settings?.emergency_pause_until;
      const isPaused = Boolean(pauseUntil && new Date(pauseUntil).getTime() > Date.now());
      const h = healthMap.get(u.store_id);
      const revenueCents = Number(h?.revenue_cents || 0);
      const ordersCount = Number(h?.orders_count || 0);
      const cancelledCount = Number(h?.cancelled_count || 0);
      const cancellationRatePct = Number(h?.cancellation_rate_pct || 0);
      const avgPrepMinutes = Number(h?.avg_prep_minutes || 0);
      const stockoutProductsCount = Number(h?.stockout_products_count || 0);
      const royaltyPct = Number(u.royalty_pct_override ?? network.default_royalty_pct ?? 0);
      const mktPct = Number(u.marketing_fund_pct_override ?? network.default_marketing_fund_pct ?? 0);

      return {
        id: u.id,
        storeId: u.store_id,
        unitCode: u.unit_code,
        name: s?.name || u.brand_label || u.unit_code,
        slug: s?.slug || null,
        city: u.territory_city || s?.city || "",
        state: u.territory_state || s?.state || "",
        franchiseeLegalName: u.franchisee_legal_name,
        franchiseeCnpj: u.franchisee_cnpj,
        status: u.status,
        isOnline: u.status === "active" && !isPaused,
        hasConsent: Boolean(u.data_sharing_consent_at),
        exposeInNetworkApp: Boolean(u.expose_in_network_app),
        royaltyPct,
        marketingFundPct: mktPct,
        revenueCents,
        ordersCount,
        cancelledCount,
        cancellationRatePct,
        avgPrepMinutes,
        stockoutProductsCount,
        estimatedRoyaltyCents: Math.round((revenueCents * royaltyPct) / 100),
        estimatedMarketingFundCents: Math.round((revenueCents * mktPct) / 100),
      };
    });

    return {
      network,
      overview,
      units,
      linkableStores,
      store: storeRow,
      periodDays,
    };
  });

export const createFranchiseNetworkFn = createServerFn({ method: "POST" })
  .validator(CreateFranchiseNetworkSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const db = getServerClient();

    const { data: storeRow } = await db
      .from("stores")
      .select("id, slug, organization_id")
      .eq("id", identity.store_id)
      .single();

    if (!storeRow?.organization_id) {
      throw new Error("Organização não encontrada para esta loja.");
    }

    const { data: created, error } = await db
      .from("franchise_networks")
      .insert({
        organization_id: storeRow.organization_id,
        name: data.name.trim(),
        slug: data.slug.trim().toLowerCase(),
        master_catalog_store_id: storeRow.id,
        app_slug: storeRow.slug,
        default_royalty_pct: data.defaultRoyaltyPct,
        default_marketing_fund_pct: data.defaultMarketingFundPct,
        catalog_governance_mode: data.catalogGovernanceMode,
        is_active: true,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Falha ao criar rede franqueadora: ${error.message}`);
    }

    await Promise.all([
      db
        .from("organizations")
        .update({ network_mode: "franchise_network", updated_at: new Date().toISOString() })
        .eq("id", storeRow.organization_id),
      db.from("franchise_network_members").upsert(
        {
          network_id: created.id,
          profile_id: identity.id,
          role: "franchisor_owner",
          is_active: true,
        },
        { onConflict: "network_id,profile_id" },
      ),
    ]);

    await logAuditAction({
      store_id: identity.store_id,
      actor_id: identity.id,
      action: "create_franchise_network",
      entity_type: "franchise_networks",
      entity_id: created.id,
      after_redacted: { slug: created.slug, governance: created.catalog_governance_mode },
    }).catch(() => {});

    return created;
  });

export const linkFranchiseUnitFn = createServerFn({ method: "POST" })
  .validator(LinkFranchiseUnitSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const db = getServerClient();

    // Verifica se o operador tem permissão sobre a loja-destino ou é admin global
    assertStoreAccess(identity, ["owner", "admin"], data.targetStoreId);

    const { data: unit, error } = await db
      .from("franchise_units")
      .insert({
        network_id: data.networkId,
        store_id: data.targetStoreId,
        unit_code: data.unitCode.trim().toUpperCase(),
        territory_city: data.territoryCity.trim(),
        territory_state: data.territoryState.trim().toUpperCase().slice(0, 2),
        franchisee_legal_name: data.franchiseeLegalName || null,
        franchisee_cnpj: data.franchiseeCnpj || null,
        royalty_pct_override: data.royaltyPctOverride ?? null,
        marketing_fund_pct_override: data.marketingFundPctOverride ?? null,
        data_sharing_consent_at: data.grantDataSharingConsent ? new Date().toISOString() : null,
        status: "active",
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Falha ao vincular unidade franqueada: ${error.message}`);
    }
    return unit;
  });

export const updateFranchiseUnitGovernanceFn = createServerFn({ method: "POST" })
  .validator(UpdateFranchiseUnitSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const db = getServerClient();

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.status !== undefined) patch.status = data.status;
    if (data.royaltyPctOverride !== undefined) patch.royalty_pct_override = data.royaltyPctOverride;
    if (data.marketingFundPctOverride !== undefined) {
      patch.marketing_fund_pct_override = data.marketingFundPctOverride;
    }
    if (data.exposeInNetworkApp !== undefined) {
      patch.expose_in_network_app = data.exposeInNetworkApp;
    }

    const { data: updated, error } = await db
      .from("franchise_units")
      .update(patch)
      .eq("id", data.unitId)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Erro ao atualizar governança da franquia: ${error.message}`);
    }
    return updated;
  });

export const publishMasterCatalogToFranchiseesFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      networkId: z.string().uuid(),
      targetUnitIds: z.array(z.string().uuid()).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const db = getServerClient();

    const { data: network, error: netErr } = await db
      .from("franchise_networks")
      .select("id, master_catalog_store_id, catalog_governance_mode, organization_id")
      .eq("id", data.networkId)
      .single();

    if (netErr || !network) {
      throw new Error("Rede franqueadora não encontrada.");
    }

    const masterStoreId = network.master_catalog_store_id || identity.store_id;
    let unitsQuery = db
      .from("franchise_units")
      .select("id, store_id, unit_code")
      .eq("network_id", network.id)
      .eq("status", "active");
    if (data.targetUnitIds && data.targetUnitIds.length > 0) {
      unitsQuery = unitsQuery.in("id", data.targetUnitIds);
    }
    const { data: targetUnits } = await unitsQuery;
    const validTargets = ((targetUnits || []) as any[]).filter((u) => u.store_id !== masterStoreId);

    if (validTargets.length === 0) {
      throw new Error("Nenhuma unidade franqueada ativa elegível para sincronização.");
    }

    const { data: masterProducts } = await db
      .from("products")
      .select(
        "id, title, slug, description, status, price_cents, compare_at_cents, brand, is_physical, attributes, product_media(url, alt, sort_order), product_variants(sku, attributes, price_override_cents, stock_on_hand, image_url)",
      )
      .eq("store_id", masterStoreId)
      .eq("status", "published")
      .limit(300);

    const productsList = (masterProducts || []) as any[];
    const governance = String(network.catalog_governance_mode || "price_band");
    let syncedUnitsCount = 0;
    let upsertedProductsCount = 0;

    for (const unit of validTargets) {
      const { data: existingRows } = await db
        .from("products")
        .select("id, slug, price_cents")
        .eq("store_id", unit.store_id);
      const existingBySlug = new Map<string, any>(
        ((existingRows || []) as any[]).map((r) => [r.slug, r]),
      );

      for (const mp of productsList) {
        const existing = existingBySlug.get(mp.slug);
        if (existing) {
          if (governance === "locked") {
            await db
              .from("products")
              .update({
                title: mp.title,
                description: mp.description,
                price_cents: mp.price_cents,
                compare_at_cents: mp.compare_at_cents,
                status: mp.status,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existing.id)
              .eq("store_id", unit.store_id);
            upsertedProductsCount++;
          } else if (governance === "price_band") {
            const minCents = Math.round((mp.price_cents || 0) * 0.85);
            const maxCents = Math.round((mp.price_cents || 0) * 1.15);
            const clamped = Math.min(maxCents, Math.max(minCents, Number(existing.price_cents || 0)));
            await db
              .from("products")
              .update({
                title: mp.title,
                description: mp.description,
                price_cents: clamped,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existing.id)
              .eq("store_id", unit.store_id);
            upsertedProductsCount++;
          }
          continue;
        }

        const { data: inserted } = await db
          .from("products")
          .insert({
            store_id: unit.store_id,
            title: mp.title,
            slug: mp.slug,
            description: mp.description,
            status: "published",
            price_cents: mp.price_cents,
            compare_at_cents: mp.compare_at_cents,
            brand: mp.brand,
            is_physical: mp.is_physical,
            attributes: mp.attributes || {},
          })
          .select("id")
          .maybeSingle();

        if (inserted?.id) {
          upsertedProductsCount++;
          if (Array.isArray(mp.product_media) && mp.product_media.length > 0) {
            await db
              .from("product_media")
              .insert(
                mp.product_media.map((m: any) => ({
                  product_id: inserted.id,
                  url: m.url,
                  alt: m.alt || null,
                  sort_order: m.sort_order ?? 0,
                })),
              )
              .then(() => {}, () => {});
          }
          if (Array.isArray(mp.product_variants) && mp.product_variants.length > 0) {
            await db
              .from("product_variants")
              .insert(
                mp.product_variants.map((v: any, idx: number) => ({
                  product_id: inserted.id,
                  sku: `${unit.unit_code}-${v.sku || idx + 1}`,
                  attributes: v.attributes || {},
                  price_override_cents: v.price_override_cents ?? null,
                  stock_on_hand: 0,
                  image_url: v.image_url || null,
                })),
              )
              .then(() => {}, () => {});
          }
        }
      }
      syncedUnitsCount++;
    }

    await logAuditAction({
      store_id: masterStoreId,
      actor_id: identity.id,
      action: "publish_franchise_master_catalog",
      entity_type: "franchise_networks",
      entity_id: network.id,
      after_redacted: {
        governance,
        syncedUnitsCount,
        upsertedProductsCount,
      },
    }).catch(() => {});

    return {
      success: true,
      governance,
      syncedUnitsCount,
      upsertedProductsCount,
    };
  });
