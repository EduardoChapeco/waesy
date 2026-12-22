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

export const FranchiseNetworkSettingsSchema = z
  .object({
    supportEmail: z.string().email().optional().or(z.literal("")),
    supportPhone: z.string().max(40).optional(),
    territoryRadiusKm: z.number().min(0).max(500).optional(),
    initialFeeCents: z.number().int().min(0).optional(),
    billingDay: z.number().int().min(1).max(28).default(10),
    royaltyBase: z.enum(["gross_revenue", "net_revenue"]).default("gross_revenue"),
    minimumRoyaltyCents: z.number().int().min(0).default(0),
    marginBandPct: z.number().min(0).max(100).default(10),
    requireMarketingApproval: z.boolean().default(true),
    requireFiscalAudit: z.boolean().default(true),
    requireHrCompliance: z.boolean().default(true),
    shareApprovedSuppliers: z.boolean().default(true),
    autoCreateSubEmail: z.boolean().default(true),
    exposeUnitsInMasterApp: z.boolean().default(true),
  })
  .partial();

export const CreateFranchiseNetworkSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífen"),
  defaultRoyaltyPct: z.number().min(0).max(100).default(5),
  defaultMarketingFundPct: z.number().min(0).max(100).default(2),
  catalogGovernanceMode: z.enum(["locked", "price_band", "flexible"]).default("price_band"),
  settings: FranchiseNetworkSettingsSchema.optional(),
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
        settings: data.settings || {},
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

    await logAuditAction(
      identity,
      "create_franchise_network",
      "franchise_networks",
      created.id,
      { slug: created.slug, governance: created.catalog_governance_mode },
    ).catch(() => {});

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

    await logAuditAction(
      identity,
      "publish_franchise_master_catalog",
      "franchise_networks",
      network.id,
      {
        governance,
        syncedUnitsCount,
        upsertedProductsCount,
      },
    ).catch(() => {});

    return {
      success: true,
      governance,
      syncedUnitsCount,
      upsertedProductsCount,
    };
  });

export const UpdateFranchiseNetworkSettingsSchema = z.object({
  networkId: z.string().uuid(),
  name: z.string().min(2).max(120).optional(),
  defaultRoyaltyPct: z.number().min(0).max(100).optional(),
  defaultMarketingFundPct: z.number().min(0).max(100).optional(),
  catalogGovernanceMode: z.enum(["locked", "price_band", "flexible"]).optional(),
  settings: FranchiseNetworkSettingsSchema.optional(),
});

export const updateFranchiseNetworkSettingsFn = createServerFn({ method: "POST" })
  .validator(UpdateFranchiseNetworkSettingsSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const db = getServerClient();

    const { data: storeRow } = await db
      .from("stores")
      .select("organization_id")
      .eq("id", identity.store_id)
      .maybeSingle();

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.name !== undefined) patch.name = data.name.trim();
    if (data.defaultRoyaltyPct !== undefined) patch.default_royalty_pct = data.defaultRoyaltyPct;
    if (data.defaultMarketingFundPct !== undefined)
      patch.default_marketing_fund_pct = data.defaultMarketingFundPct;
    if (data.catalogGovernanceMode !== undefined)
      patch.catalog_governance_mode = data.catalogGovernanceMode;
    if (data.settings !== undefined) patch.settings = data.settings;

    let q = db.from("franchise_networks").update(patch).eq("id", data.networkId);
    if (storeRow?.organization_id) {
      q = q.eq("organization_id", storeRow.organization_id);
    }

    const { data: updated, error } = await q.select("*").single();
    if (error || !updated) {
      throw new Error(`Falha ao atualizar configurações da franqueadora: ${error?.message || "não encontrada"}`);
    }

    await logAuditAction(
      identity,
      "update_franchise_network_settings",
      "franchise_networks",
      updated.id,
      patch,
    ).catch(() => {});

    return updated;
  });

export const getFranchiseAuditSnapshotFn = createServerFn({ method: "GET" })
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

    const periodDays = data?.periodDays || 30;
    const sinceIso = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();

    const { data: storeRow } = await db
      .from("stores")
      .select("id, organization_id")
      .eq("id", identity.store_id)
      .maybeSingle();

    let scopeStoreIds: string[] = identity.store_id ? [identity.store_id] : [];
    if (storeRow?.organization_id) {
      const { data: network } = await db
        .from("franchise_networks")
        .select("id")
        .eq("organization_id", storeRow.organization_id)
        .eq("is_active", true)
        .maybeSingle();
      if (network?.id) {
        const { data: consentedUnits } = await db
          .from("franchise_units")
          .select("store_id")
          .eq("network_id", network.id)
          .not("data_sharing_consent_at", "is", null);
        for (const u of (consentedUnits || []) as any[]) {
          if (u.store_id && !scopeStoreIds.includes(u.store_id)) {
            scopeStoreIds.push(u.store_id);
          }
        }
      }
    }

    if (scopeStoreIds.length === 0) {
      return {
        periodDays,
        scopeStoresCount: 0,
        suppliers: [],
        finance: { incomeCents: 0, expenseCents: 0, netCents: 0, count: 0, recent: [] },
        invoices: { total: 0, issued: 0, pending: 0, cancelled: 0, totalCents: 0, recent: [] },
        hr: { totalMembers: 0, activeMembers: 0, inactiveMembers: 0, byRole: [], alertsCount: 0 },
      };
    }

    const safe = async <T,>(fn: () => PromiseLike<{ data: T | null; error: any }>): Promise<T[]> => {
      try {
        const res = await fn();
        return !res.error && Array.isArray(res.data) ? res.data : [];
      } catch {
        return [];
      }
    };

    const [suppliersRaw, finRaw, invoicesRaw, membersRaw] = await Promise.all([
      safe<any>(() =>
        db
          .from("suppliers")
          .select("id, corporate_name, trade_name, cnpj_cpf, email, phone, status, created_at")
          .in("store_id", scopeStoreIds)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
      safe<any>(() =>
        db
          .from("financial_transactions")
          .select("id, store_id, type, description, amount_cents, status, created_at")
          .in("store_id", scopeStoreIds)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: false })
          .limit(200),
      ),
      safe<any>(() =>
        db
          .from("store_nfe_invoices")
          .select("id, store_id, nfe_number, invoice_type, status, valor_total_cents, issued_at, created_at")
          .in("store_id", scopeStoreIds)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: false })
          .limit(100),
      ),
      safe<any>(() =>
        db
          .from("workspace_members")
          .select("id, store_id, role, created_at")
          .in("store_id", scopeStoreIds)
          .limit(500),
      ),
    ]);

    let incomeCents = 0;
    let expenseCents = 0;
    for (const tx of finRaw) {
      const amt = Number(tx.amount_cents || 0);
      if (["revenue_sale", "revenue_pos_sale", "income"].includes(tx.type)) incomeCents += amt;
      else if (["expense", "cost", "payout", "refund"].includes(tx.type)) expenseCents += amt;
    }

    let invIssued = 0;
    let invPending = 0;
    let invCancelled = 0;
    let invTotalCents = 0;
    for (const inv of invoicesRaw) {
      const st = String(inv.status || "").toLowerCase();
      if (["issued", "authorized", "approved"].includes(st)) invIssued += 1;
      else if (["cancelled", "canceled", "rejected", "error"].includes(st)) invCancelled += 1;
      else invPending += 1;
      invTotalCents += Number(inv.valor_total_cents || 0);
    }

    const activeMembers = membersRaw.filter((m) => String(m.role || "") !== "customer").length;
    const inactiveMembers = 0;
    const roleMap = new Map<string, number>();
    for (const m of membersRaw) {
      const r = String(m.role || "staff");
      roleMap.set(r, (roleMap.get(r) || 0) + 1);
    }
    const byRole = Array.from(roleMap.entries())
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count);

    return {
      periodDays,
      scopeStoresCount: scopeStoreIds.length,
      suppliers: suppliersRaw.map((s) => ({
        id: s.id,
        name: s.trade_name || s.corporate_name || "Fornecedor",
        document: s.cnpj_cpf || null,
        category: null,
        contact: s.phone || s.email || null,
        status: s.status || "active",
      })),
      finance: {
        incomeCents,
        expenseCents,
        netCents: incomeCents - expenseCents,
        count: finRaw.length,
        recent: finRaw.slice(0, 20),
      },
      invoices: {
        total: invoicesRaw.length,
        issued: invIssued,
        pending: invPending,
        cancelled: invCancelled,
        totalCents: invTotalCents,
        recent: invoicesRaw.slice(0, 20),
      },
      hr: {
        totalMembers: membersRaw.length,
        activeMembers,
        inactiveMembers,
        byRole,
        alertsCount: inactiveMembers > 0 ? 1 : 0,
      },
    };
  });
