import { createServerFn } from "@tanstack/react-start";
import { sanitizePostgrestFilterValue } from "@/lib/postgrest-sanitize";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requireRole } from "@/lib/auth-guards.server";
import { getServerIdentity } from "@/lib/identity.server";
import { assertStoreAccess } from "@/lib/identity-core";
import { throwIfQueryFailed } from "@/lib/supabase-errors";

// ==============================================================================
// TIPOS E SCHEMAS CANÔNICOS DE B2B E ROTAS
// ==============================================================================

export type RotarySlaStatus = "on_track" | "attention" | "risk" | "churn_loss";

export interface RotaryQueueCustomerDTO {
  portfolioId: string;
  customerId: string;
  crmCustomerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerCity?: string | null;
  customerAddress?: string | null;
  customerLat?: number | null;
  customerLng?: number | null;
  sellerProfileId: string;
  catalogId?: string | null;
  priceTableId?: string | null;
  priceTableName?: string | null;
  visitWeekdays: number[];
  visitFrequencyDays: number;
  avgRepurchaseDays: number;
  lastVisitAt?: string | null;
  lastOrderAt?: string | null;
  daysSinceLastOrder: number;
  nextAttentionDate?: string | null;
  slaStatus: RotarySlaStatus;
  churnRiskScore: number;
  totalOrders?: number;
  totalSpentCents?: number;
  notes?: string | null;
}

export type RouteAttentionChannel =
  | "presencial"
  | "whatsapp"
  | "site"
  | "telefone"
  | "reagendado"
  | "nao_visitado";

export interface RouteStopDTO {
  stopId: string;
  stopOrder: number;
  plannedTime?: string | null;
  status: "pending" | "in_transit" | "completed" | "skipped" | "cancelled";
  customerId: string | null;
  crmCustomerId?: string | null;
  isExternal: boolean;
  customerName: string;
  customerPhone?: string | null;
  customerAddress?: string | null;
  lat?: number | null;
  lng?: number | null;
  attentionChannel: RouteAttentionChannel;
  skipReason?: string | null;
  resolutionNotes?: string | null;
  resolvedAt?: string | null;
}

// ==============================================================================
// HELPERS MATEMÁTICOS E DE GEOFENCE (HAVERSINE)
// ==============================================================================

/**
 * Calcula a distância ortodrômica em metros entre dois pontos geográficos (fórmula de Haversine).
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Raio médio da Terra em metros
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Calcula o próximo ciclo de atenção com base na data do último pedido e frequência média.
 */
export function computeNextAttentionCycle(
  lastOrderAt: string | null | undefined,
  avgRepurchaseDays: number
): { nextAttentionDate: string; daysSinceLastOrder: number; slaStatus: RotarySlaStatus } {
  const now = new Date();
  if (!lastOrderAt) {
    return {
      nextAttentionDate: new Date(now.getTime() + avgRepurchaseDays * 86400000).toISOString().split("T")[0],
      daysSinceLastOrder: 999,
      slaStatus: "risk",
    };
  }

  const lastOrderDate = new Date(lastOrderAt);
  const diffTime = Math.max(0, now.getTime() - lastOrderDate.getTime());
  const daysSinceLastOrder = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  const nextAttention = new Date(lastOrderDate.getTime() + avgRepurchaseDays * 86400000);
  const nextAttentionDate = nextAttention.toISOString().split("T")[0];

  let slaStatus: RotarySlaStatus = "on_track";
  const ratio = daysSinceLastOrder / Math.max(1, avgRepurchaseDays);

  if (ratio > 1.5) {
    slaStatus = "churn_loss";
  } else if (ratio >= 1.0) {
    slaStatus = "risk";
  } else if (ratio >= 0.8) {
    slaStatus = "attention";
  }

  return { nextAttentionDate, daysSinceLastOrder, slaStatus };
}

// ==============================================================================
// RESOLVER SOBERANO DE PREÇO B2B (SERVER-SIDE ZERO-TRUST)
// ==============================================================================

export const resolveEffectiveCustomerOfferFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      customerId: z.string().uuid().optional(),
      productId: z.string().uuid(),
      quantity: z.number().int().min(1).default(1),
      storeId: z.string().uuid().optional(),
    })
  )
  .handler(async ({ data: { customerId, productId, quantity, storeId: explicitStoreId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    // 1. Busca produto base
    const { data: product, error: prodErr } = await supabase
      .from("products")
      .select("id, title, price_cents, min_order_quantity, store_id")
      .eq("id", productId)
      .single();

    throwIfQueryFailed(prodErr, "Produto não encontrado para resolução de preço.");
    if (!product) throw new Error("Produto não encontrado.");

    const targetStoreId = explicitStoreId || identity.store_id || product.store_id;
    if (!targetStoreId) {
      throw new Error("Loja ativa não identificada.");
    }

    if (customerId && customerId !== identity.id) {
      assertStoreAccess(identity, undefined, targetStoreId);
    } else if (explicitStoreId && explicitStoreId !== identity.store_id && identity.role !== "customer") {
      assertStoreAccess(identity, undefined, targetStoreId);
    }

    const resolvedCustomerId = customerId || identity.id;
    const basePrice = Number(product.price_cents ?? (product as any).price ?? 0);
    const productName = product.title || (product as any).name || "Produto";

    let effectivePrice = basePrice;
    let appliedTable: { id: string; name: string; discountPercentage?: number } | null = null;
    let isWholesale = false;

    // 2. Se houver cliente, verificar se possui tabela associada em customer_price_table_assignments
    if (resolvedCustomerId) {
      const { data: assignment } = await supabase
        .from("customer_price_table_assignments")
        .select("price_table_id, price_tables(id, name, adjustment_type, adjustment_value, active, valid_until)")
        .eq("customer_id", resolvedCustomerId)
        .eq("store_id", targetStoreId)
        .maybeSingle();

      const table = assignment?.price_tables as any;
      if (table && table.active && (!table.valid_until || new Date(table.valid_until) >= new Date())) {
        // Verificar se há item específico na tabela
        const { data: tableItem } = await supabase
          .from("price_table_items")
          .select("custom_price, min_quantity, max_quantity")
          .eq("price_table_id", table.id)
          .eq("product_id", productId)
          .maybeSingle();

        if (tableItem && quantity >= (tableItem.min_quantity || 1)) {
          effectivePrice = Number(tableItem.custom_price || 0);
          appliedTable = { id: table.id, name: table.name };
          isWholesale = true;
        } else if (table.adjustment_type === "percentage_discount" && Number(table.adjustment_value) > 0) {
          const pct = Number(table.adjustment_value);
          const discount = Math.round(basePrice * (pct / 100));
          effectivePrice = Math.max(0, basePrice - discount);
          appliedTable = {
            id: table.id,
            name: table.name,
            discountPercentage: pct,
          };
          isWholesale = true;
        }
      }
    }

    return {
      productId: product.id,
      productName,
      basePrice,
      effectivePrice,
      totalPrice: effectivePrice * quantity,
      quantity,
      isWholesale,
      appliedTable,
    };
  });

// ==============================================================================
// FILA OPERACIONAL DIÁRIA (CARTEIRA ROTATIVA)
// ==============================================================================

export const listSellerPortfolioRotaryQueueFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      targetWeekday: z.number().int().min(1).max(7).optional(),
    }).optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;

    let rows: any[] | null = null;
    const primaryRes = await supabase
      .from("seller_portfolio_assignments")
      .select(`
        id, customer_id, crm_customer_id, seller_profile_id, catalog_id, price_table_id,
        visit_weekdays, visit_frequency_days, avg_repurchase_days,
        last_visit_at, last_order_at, next_attention_date, churn_risk_score, notes,
        profiles!seller_portfolio_assignments_customer_id_fkey(full_name, phone),
        customers_crm(id, full_name, phone, city, total_orders, total_spent_cents, last_order_at),
        price_tables(id, name)
      `)
      .eq("store_id", storeId)
      .eq("active", true);

    if (primaryRes.error && primaryRes.error.message?.includes("crm_customer_id")) {
      const fallbackRes = await supabase
        .from("seller_portfolio_assignments")
        .select(`
          id, customer_id, seller_profile_id, catalog_id, price_table_id,
          visit_weekdays, visit_frequency_days, avg_repurchase_days,
          last_visit_at, last_order_at, next_attention_date, churn_risk_score, notes,
          profiles!seller_portfolio_assignments_customer_id_fkey(full_name, phone),
          price_tables(id, name)
        `)
        .eq("store_id", storeId)
        .eq("active", true);
      throwIfQueryFailed(fallbackRes.error, "Falha ao consultar carteira rotativa de clientes.");
      rows = fallbackRes.data;
    } else {
      throwIfQueryFailed(primaryRes.error, "Falha ao consultar carteira rotativa de clientes.");
      rows = primaryRes.data;
    }

    const todayWeekday = new Date().getDay() === 0 ? 7 : new Date().getDay(); // 1=Seg..7=Dom
    const requestedWeekday = data?.targetWeekday ?? todayWeekday;

    const slaPriority: Record<RotarySlaStatus, number> = {
      churn_loss: 0,
      risk: 1,
      attention: 2,
      on_track: 3,
    };

    const parsed: RotaryQueueCustomerDTO[] = (rows || []).map((r: any) => {
      const crm = r.customers_crm || null;
      const prof = r.profiles || null;
      const effectiveLastOrderAt = r.last_order_at || crm?.last_order_at || null;
      const calc = computeNextAttentionCycle(effectiveLastOrderAt, r.avg_repurchase_days || 14);
      const resolvedCustomerId = r.crm_customer_id || r.customer_id;

      return {
        portfolioId: r.id,
        customerId: resolvedCustomerId,
        crmCustomerId: r.crm_customer_id || null,
        customerName: crm?.full_name || prof?.full_name || "Cliente sem Nome",
        customerPhone: crm?.phone || prof?.phone || null,
        customerCity: crm?.city || null,
        customerAddress: null,
        sellerProfileId: r.seller_profile_id,
        catalogId: r.catalog_id,
        priceTableId: r.price_table_id,
        priceTableName: r.price_tables?.name || null,
        visitWeekdays: r.visit_weekdays || [1],
        visitFrequencyDays: r.visit_frequency_days || 14,
        avgRepurchaseDays: r.avg_repurchase_days || 14,
        lastVisitAt: r.last_visit_at || null,
        lastOrderAt: effectiveLastOrderAt,
        daysSinceLastOrder: calc.daysSinceLastOrder,
        nextAttentionDate: calc.nextAttentionDate,
        slaStatus: calc.slaStatus,
        churnRiskScore: Number(r.churn_risk_score || 0),
        totalOrders: Number(crm?.total_orders || 0),
        totalSpentCents: Number(crm?.total_spent_cents || 0),
        notes: r.notes,
      };
    });

    parsed.sort((a, b) => {
      const pDiff = slaPriority[a.slaStatus] - slaPriority[b.slaStatus];
      if (pDiff !== 0) return pDiff;
      return b.daysSinceLastOrder - a.daysSinceLastOrder;
    });

    // Filtra ou agrupa por dia solicitado e hoje
    const todayQueue = parsed.filter((c) => c.visitWeekdays.includes(requestedWeekday));
    const urgentQueue = parsed.filter((c) => c.slaStatus === "risk" || c.slaStatus === "churn_loss");

    return {
      all: parsed,
      todayQueue,
      urgentQueue,
      currentWeekday: todayWeekday,
    };
  });

export const listAvailableCrmCustomersForPortfolioFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      query: z.string().max(120).optional(),
    }).optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;

    let qb = supabase
      .from("customers_crm")
      .select("id, full_name, phone, city, status, last_order_at, total_orders")
      .eq("store_id", storeId)
      .is("deleted_at", null)
      .order("full_name", { ascending: true })
      .limit(60);

    const q = sanitizePostgrestFilterValue(data?.query);
    if (q) {
      qb = qb.or(`full_name.ilike.%${q}%,phone.ilike.%${q}%,city.ilike.%${q}%`);
    }

    const { data: customers, error } = await qb;
    throwIfQueryFailed(error, "Falha ao listar clientes do CRM.");

    const { data: activeAssignments } = await supabase
      .from("seller_portfolio_assignments")
      .select("customer_id, crm_customer_id")
      .eq("store_id", storeId)
      .eq("seller_profile_id", auth.id)
      .eq("active", true);

    const assignedSet = new Set<string>();
    for (const row of activeAssignments || []) {
      if ((row as any).crm_customer_id) assignedSet.add((row as any).crm_customer_id);
      if ((row as any).customer_id) assignedSet.add((row as any).customer_id);
    }

    return (customers || []).map((c: any) => ({
      id: c.id,
      fullName: c.full_name || "Cliente sem Nome",
      phone: c.phone || null,
      city: c.city || null,
      status: c.status || "active",
      lastOrderAt: c.last_order_at || null,
      totalOrders: Number(c.total_orders || 0),
      alreadyInPortfolio: assignedSet.has(c.id),
    }));
  });

export const upsertPortfolioAssignmentSchema = z.object({
  portfolioId: z.string().uuid().optional(),
  crmCustomerId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  visitWeekdays: z.array(z.number().int().min(1).max(7)).min(1, "Selecione ao menos um dia da semana"),
  avgRepurchaseDays: z.number().int().min(1).max(365).default(14),
  visitFrequencyDays: z.number().int().min(1).max(365).optional(),
  notes: z.string().max(2000).optional().nullable(),
});

export const upsertPortfolioAssignmentFn = createServerFn({ method: "POST" })
  .validator(upsertPortfolioAssignmentSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const sellerProfileId = auth.id;

    const visitFrequency = data.visitFrequencyDays ?? data.avgRepurchaseDays;
    const nowIso = new Date().toISOString();

    if (data.portfolioId) {
      const { data: updated, error } = await supabase
        .from("seller_portfolio_assignments")
        .update({
          visit_weekdays: data.visitWeekdays,
          avg_repurchase_days: data.avgRepurchaseDays,
          visit_frequency_days: visitFrequency,
          notes: data.notes ?? null,
          active: true,
          updated_at: nowIso,
        })
        .eq("id", data.portfolioId)
        .eq("store_id", storeId)
        .select("id")
        .single();

      throwIfQueryFailed(error, "Falha ao atualizar cliente na carteira.");
      if (!updated) throw new Error("Cliente na carteira não encontrado.");
      return { portfolioId: updated.id, mode: "updated" as const };
    }

    if (!data.crmCustomerId && !data.customerId) {
      throw new Error("Informe um cliente para adicionar à carteira rotativa.");
    }

    if (data.crmCustomerId) {
      const { data: crmRow } = await supabase
        .from("customers_crm")
        .select("id, last_order_at")
        .eq("id", data.crmCustomerId)
        .eq("store_id", storeId)
        .maybeSingle();

      if (!crmRow) {
        throw new Error("Cliente não encontrado nesta loja.");
      }

      const { data: existing } = await supabase
        .from("seller_portfolio_assignments")
        .select("id")
        .eq("store_id", storeId)
        .eq("crm_customer_id", data.crmCustomerId)
        .eq("seller_profile_id", sellerProfileId)
        .maybeSingle();

      const nextAttention = crmRow.last_order_at
        ? calculateNextOrderCycle(crmRow.last_order_at, data.avgRepurchaseDays)
        : calculateNextOrderCycle(nowIso, data.avgRepurchaseDays);

      if (existing) {
        const { data: reactivated, error } = await supabase
          .from("seller_portfolio_assignments")
          .update({
            visit_weekdays: data.visitWeekdays,
            avg_repurchase_days: data.avgRepurchaseDays,
            visit_frequency_days: visitFrequency,
            notes: data.notes ?? null,
            active: true,
            updated_at: nowIso,
          })
          .eq("id", existing.id)
          .eq("store_id", storeId)
          .select("id")
          .single();

        throwIfQueryFailed(error, "Falha ao atualizar vínculo na carteira.");
        if (!reactivated) throw new Error("Falha ao reativar vínculo na carteira.");
        return { portfolioId: reactivated.id, mode: "updated" as const };
      }

      const { data: inserted, error } = await supabase
        .from("seller_portfolio_assignments")
        .insert({
          store_id: storeId,
          crm_customer_id: data.crmCustomerId,
          customer_id: null,
          seller_profile_id: sellerProfileId,
          visit_weekdays: data.visitWeekdays,
          avg_repurchase_days: data.avgRepurchaseDays,
          visit_frequency_days: visitFrequency,
          last_order_at: crmRow.last_order_at ?? null,
          next_attention_date: nextAttention,
          notes: data.notes ?? null,
          active: true,
        })
        .select("id")
        .single();

      throwIfQueryFailed(error, "Falha ao adicionar cliente à carteira rotativa.");
      if (!inserted) throw new Error("Falha ao inserir cliente na carteira rotativa.");
      return { portfolioId: inserted.id, mode: "created" as const };
    }

    // Fallback para profiles.id legado
    const { data: existingProf } = await supabase
      .from("seller_portfolio_assignments")
      .select("id")
      .eq("store_id", storeId)
      .eq("customer_id", data.customerId!)
      .eq("seller_profile_id", sellerProfileId)
      .maybeSingle();

    if (existingProf) {
      const { data: reactivated, error } = await supabase
        .from("seller_portfolio_assignments")
        .update({
          visit_weekdays: data.visitWeekdays,
          avg_repurchase_days: data.avgRepurchaseDays,
          visit_frequency_days: visitFrequency,
          notes: data.notes ?? null,
          active: true,
          updated_at: nowIso,
        })
        .eq("id", existingProf.id)
        .eq("store_id", storeId)
        .select("id")
        .single();

      throwIfQueryFailed(error, "Falha ao atualizar cliente na carteira.");
      if (!reactivated) throw new Error("Falha ao reativar cliente na carteira.");
      return { portfolioId: reactivated.id, mode: "updated" as const };
    }

    const { data: insertedProf, error } = await supabase
      .from("seller_portfolio_assignments")
      .insert({
        store_id: storeId,
        customer_id: data.customerId!,
        seller_profile_id: sellerProfileId,
        visit_weekdays: data.visitWeekdays,
        avg_repurchase_days: data.avgRepurchaseDays,
        visit_frequency_days: visitFrequency,
        notes: data.notes ?? null,
        active: true,
      })
      .select("id")
      .single();

    throwIfQueryFailed(error, "Falha ao adicionar cliente à carteira.");
    if (!insertedProf) throw new Error("Falha ao inserir perfil na carteira.");
    return { portfolioId: insertedProf.id, mode: "created" as const };
  });

export const recordQuickPortfolioContactFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      portfolioId: z.string().uuid(),
      notes: z.string().max(2000).optional().nullable(),
      markOrderPlaced: z.boolean().optional().default(false),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const nowIso = new Date().toISOString();

    const { data: current, error: fetchErr } = await supabase
      .from("seller_portfolio_assignments")
      .select("id, avg_repurchase_days, visit_frequency_days, notes")
      .eq("id", data.portfolioId)
      .eq("store_id", storeId)
      .single();

    throwIfQueryFailed(fetchErr, "Vínculo na carteira não encontrado.");
    if (!current) throw new Error("Vínculo na carteira não encontrado.");

    const updatePayload: Record<string, any> = {
      last_visit_at: nowIso,
      updated_at: nowIso,
    };

    if (data.notes !== undefined && data.notes !== null && data.notes.trim() !== "") {
      updatePayload.notes = data.notes.trim();
    }

    if (data.markOrderPlaced) {
      const avgDays = current.avg_repurchase_days || current.visit_frequency_days || 14;
      updatePayload.last_order_at = nowIso;
      updatePayload.next_attention_date = calculateNextOrderCycle(nowIso, avgDays);
      updatePayload.churn_risk_score = 0.0;
    }

    const { error: upErr } = await supabase
      .from("seller_portfolio_assignments")
      .update(updatePayload)
      .eq("id", data.portfolioId)
      .eq("store_id", storeId);

    throwIfQueryFailed(upErr, "Falha ao registrar contato na carteira.");

    return {
      portfolioId: data.portfolioId,
      lastVisitAt: nowIso,
      orderSynced: Boolean(data.markOrderPlaced),
      nextAttentionDate: updatePayload.next_attention_date ?? null,
    };
  });

export const togglePortfolioAssignmentActiveFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      portfolioId: z.string().uuid(),
      active: z.boolean(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;

    const { error } = await supabase
      .from("seller_portfolio_assignments")
      .update({
        active: data.active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.portfolioId)
      .eq("store_id", storeId);

    throwIfQueryFailed(error, "Falha ao atualizar status do cliente na carteira.");
    return { portfolioId: data.portfolioId, active: data.active };
  });

// ==============================================================================
// ROTEIRIZAÇÃO E CHECK-IN DE CAMPO COM HAVERSINE GEOFENCE
// ==============================================================================

export const listTodaySellerRouteWithStopsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      targetWeekday: z.number().int().min(1).max(7).optional(),
    }).optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const userId = auth.id;

    const todayWeekday = new Date().getDay() === 0 ? 7 : new Date().getDay();
    const requestedWeekday = data?.targetWeekday ?? todayWeekday;

    // 1. Busca rota ativa do dia para o vendedor (não retorna cedo: paradas at_home existem mesmo sem rota B2B)
    const { data: route } = await supabase
      .from("sales_routes")
      .select("id, name, weekday, active")
      .eq("store_id", storeId)
      .eq("seller_profile_id", userId)
      .eq("weekday", requestedWeekday)
      .eq("active", true)
      .maybeSingle();

    // 2. Busca paradas da rota com dados do cliente (CRM, Profile ou Externo)
    let stops: any[] | null = [];
    if (route) {
      const primaryStops = await supabase
        .from("sales_route_stops")
        .select(`
          id, stop_order, planned_time, status, customer_id, crm_customer_id,
          external_name, external_phone, address, lat, lng,
          attention_channel, skip_reason, resolution_notes, resolved_at,
          profiles!sales_route_stops_customer_id_fkey(full_name, phone),
          customers_crm(id, full_name, phone, address, city)
        `)
        .eq("route_id", route.id)
        .order("stop_order", { ascending: true });

      if (primaryStops.error && primaryStops.error.message?.includes("crm_customer_id")) {
        const fallbackStops = await supabase
          .from("sales_route_stops")
          .select(`
            id, stop_order, planned_time, status, customer_id,
            profiles!sales_route_stops_customer_id_fkey(full_name, phone)
          `)
          .eq("route_id", route.id)
          .order("stop_order", { ascending: true });
        throwIfQueryFailed(fallbackStops.error, "Falha ao carregar paradas da rota do dia.");
        stops = fallbackStops.data;
      } else {
        throwIfQueryFailed(primaryStops.error, "Falha ao carregar paradas da rota do dia.");
        stops = primaryStops.data;
      }
    }

    const formattedStops: RouteStopDTO[] = (stops || []).map((s: any) => {
      const crm = s.customers_crm || null;
      const prof = s.profiles || null;
      const isExternal = Boolean(!s.crm_customer_id && !s.customer_id && s.external_name);
      const crmAddr = [crm?.address, crm?.city].filter(Boolean).join(", ");

      return {
        stopId: s.id,
        stopOrder: s.stop_order,
        plannedTime: s.planned_time,
        status: s.status,
        customerId: s.customer_id || null,
        crmCustomerId: s.crm_customer_id || null,
        isExternal,
        customerName:
          s.external_name || crm?.full_name || prof?.full_name || "Cliente sem Nome",
        customerPhone: s.external_phone || crm?.phone || prof?.phone || null,
        customerAddress: s.address || crmAddr || null,
        lat: s.lat !== null && s.lat !== undefined ? Number(s.lat) : null,
        lng: s.lng !== null && s.lng !== undefined ? Number(s.lng) : null,
        attentionChannel: (s.attention_channel || "presencial") as RouteAttentionChannel,
        skipReason: s.skip_reason || null,
        resolutionNotes: s.resolution_notes || null,
        resolvedAt: s.resolved_at || null,
      };
    });

    // Anexa paradas reais de atendimentos e OS com modality = 'at_home' (defensivo pré-migration)
    const todayIso = new Date().toISOString().slice(0, 10);
    const inLocoStops: RouteStopDTO[] = [];
    try {
      const apptRes = await supabase
        .from("booking_appointments")
        .select("id, guest_name, guest_phone, scheduled_at, status, service_address, service_title")
        .eq("store_id", storeId)
        .eq("modality", "at_home")
        .gte("scheduled_at", `${todayIso}T00:00:00.000Z`)
        .lte("scheduled_at", `${todayIso}T23:59:59.999Z`)
        .neq("status", "cancelled")
        .order("scheduled_at", { ascending: true });

      if (!apptRes.error && Array.isArray(apptRes.data)) {
        for (const appt of apptRes.data as any[]) {
          const addr = appt.service_address;
          const addrText =
            addr && typeof addr === "object"
              ? [addr.street, addr.number, addr.neighborhood, addr.city].filter(Boolean).join(", ")
              : null;
          inLocoStops.push({
            stopId: `appt-${appt.id}`,
            stopOrder: formattedStops.length + inLocoStops.length + 1,
            plannedTime: appt.scheduled_at ? String(appt.scheduled_at).slice(11, 16) : null,
            status: appt.status === "completed" ? "completed" : "pending",
            customerId: null,
            crmCustomerId: null,
            isExternal: true,
            customerName: `${appt.guest_name || "Cliente"} · ${appt.service_title || "Atendimento"}`,
            customerPhone: appt.guest_phone || null,
            customerAddress: addrText || "Endereço in-loco não informado",
            lat: addr?.lat != null ? Number(addr.lat) : null,
            lng: addr?.lng != null ? Number(addr.lng) : null,
            attentionChannel: "presencial",
            skipReason: null,
            resolutionNotes: null,
            resolvedAt: null,
          });
        }
      }
    } catch {
      // Colunas pré-migration ausentes: ignora silenciosamente
    }

    try {
      const osRes = await supabase
        .from("service_orders")
        .select("id, client_name, client_phone, equipment_name, status, service_address")
        .eq("store_id", storeId)
        .eq("modality", "at_home")
        .not("status", "in", "(cancelled,delivered,completed)")
        .order("created_at", { ascending: false })
        .limit(20);

      if (!osRes.error && Array.isArray(osRes.data)) {
        for (const os of osRes.data as any[]) {
          const addr = os.service_address;
          const addrText =
            addr && typeof addr === "object"
              ? [addr.street, addr.number, addr.neighborhood, addr.city].filter(Boolean).join(", ")
              : null;
          inLocoStops.push({
            stopId: `os-${os.id}`,
            stopOrder: formattedStops.length + inLocoStops.length + 1,
            plannedTime: null,
            status: "pending",
            customerId: null,
            crmCustomerId: null,
            isExternal: true,
            customerName: `${os.client_name || "Cliente"} · OS ${os.equipment_name || "In-Loco"}`,
            customerPhone: os.client_phone || null,
            customerAddress: addrText || "Endereço in-loco não informado",
            lat: addr?.lat != null ? Number(addr.lat) : null,
            lng: addr?.lng != null ? Number(addr.lng) : null,
            attentionChannel: "presencial",
            skipReason: null,
            resolutionNotes: null,
            resolvedAt: null,
          });
        }
      }
    } catch {
      // Colunas pré-migration ausentes: ignora silenciosamente
    }

    return { route: route || null, stops: [...formattedStops, ...inLocoStops], currentWeekday: todayWeekday };
  });

const WEEKDAY_NAMES: Record<number, string> = {
  1: "Segunda-feira",
  2: "Terça-feira",
  3: "Quarta-feira",
  4: "Quinta-feira",
  5: "Sexta-feira",
  6: "Sábado",
  7: "Domingo",
};

export const addRouteStopSchema = z
  .object({
    weekday: z.number().int().min(1).max(7),
    routeName: z.string().max(120).optional(),
    crmCustomerId: z.string().uuid().optional().nullable(),
    customerId: z.string().uuid().optional().nullable(),
    externalName: z.string().max(160).optional().nullable(),
    externalPhone: z.string().max(40).optional().nullable(),
    address: z.string().max(300).optional().nullable(),
    lat: z.number().min(-90).max(90).optional().nullable(),
    lng: z.number().min(-180).max(180).optional().nullable(),
    plannedTime: z.string().max(10).optional().nullable(),
  })
  .refine(
    (d) => Boolean(d.crmCustomerId || d.customerId || (d.externalName && d.externalName.trim().length >= 2)),
    { message: "Selecione um cliente do CRM ou informe o nome do cliente externo." }
  );

export const addRouteStopFn = createServerFn({ method: "POST" })
  .validator(addRouteStopSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const sellerProfileId = auth.id;

    // 1. Garante rota ativa para o dia da semana
    let { data: route } = await supabase
      .from("sales_routes")
      .select("id, name")
      .eq("store_id", storeId)
      .eq("seller_profile_id", sellerProfileId)
      .eq("weekday", data.weekday)
      .eq("active", true)
      .maybeSingle();

    if (!route) {
      const defaultName =
        data.routeName?.trim() || `Rota de ${WEEKDAY_NAMES[data.weekday] || "Campo"}`;
      const { data: newRoute, error: routeErr } = await supabase
        .from("sales_routes")
        .insert({
          store_id: storeId,
          seller_profile_id: sellerProfileId,
          name: defaultName,
          weekday: data.weekday,
          active: true,
        })
        .select("id, name")
        .single();
      throwIfQueryFailed(routeErr, "Falha ao criar rota do dia.");
      route = newRoute;
    } else if (data.routeName?.trim() && data.routeName.trim() !== route.name) {
      await supabase
        .from("sales_routes")
        .update({ name: data.routeName.trim(), updated_at: new Date().toISOString() })
        .eq("id", route.id);
    }

    // 2. Determina próxima ordem de parada
    const { data: maxStop } = await supabase
      .from("sales_route_stops")
      .select("stop_order")
      .eq("route_id", route!.id)
      .order("stop_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextOrder = (maxStop?.stop_order || 0) + 1;

    const { data: inserted, error: stopErr } = await supabase
      .from("sales_route_stops")
      .insert({
        route_id: route!.id,
        customer_id: data.customerId ?? null,
        crm_customer_id: data.crmCustomerId ?? null,
        external_name: data.externalName?.trim() || null,
        external_phone: data.externalPhone?.trim() || null,
        address: data.address?.trim() || null,
        lat: data.lat ?? null,
        lng: data.lng ?? null,
        planned_time: data.plannedTime?.trim() || null,
        stop_order: nextOrder,
        status: "pending",
        attention_channel: "presencial",
      })
      .select("id, stop_order")
      .single();

    throwIfQueryFailed(stopErr, "Falha ao adicionar parada à rota.");
    return { routeId: route!.id, stopId: inserted!.id, stopOrder: inserted!.stop_order };
  });

export const updateRouteStopResolutionSchema = z.object({
  stopId: z.string().uuid(),
  attentionChannel: z.enum([
    "presencial",
    "whatsapp",
    "site",
    "telefone",
    "reagendado",
    "nao_visitado",
  ]),
  skipReason: z.string().max(500).optional().nullable(),
  resolutionNotes: z.string().max(2000).optional().nullable(),
});

export const updateRouteStopResolutionFn = createServerFn({ method: "POST" })
  .validator(updateRouteStopResolutionSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const nowIso = new Date().toISOString();

    const { data: stop, error: stopFetchErr } = await supabase
      .from("sales_route_stops")
      .select("id, route_id, customer_id, crm_customer_id, sales_routes!inner(store_id)")
      .eq("id", data.stopId)
      .single();

    throwIfQueryFailed(stopFetchErr, "Parada da rota não encontrada.");
    if ((stop as any).sales_routes?.store_id !== storeId) {
      throw new Error("Acesso negado a esta parada de rota.");
    }

    const nextStatus =
      data.attentionChannel === "nao_visitado" || data.attentionChannel === "reagendado"
        ? "skipped"
        : "completed";

    const { error: upErr } = await supabase
      .from("sales_route_stops")
      .update({
        status: nextStatus,
        attention_channel: data.attentionChannel,
        skip_reason: data.skipReason?.trim() || null,
        resolution_notes: data.resolutionNotes?.trim() || null,
        resolved_at: nowIso,
      })
      .eq("id", data.stopId);

    throwIfQueryFailed(upErr, "Falha ao atualizar atendimento da parada.");

    // Propagação automática para o módulo Dia a Dia (seller_portfolio_assignments)
    const isAttended =
      data.attentionChannel === "whatsapp" ||
      data.attentionChannel === "site" ||
      data.attentionChannel === "telefone" ||
      data.attentionChannel === "presencial";

    const targetCustomerId = (stop as any).crm_customer_id || (stop as any).customer_id;
    if (isAttended && targetCustomerId) {
      const notePrefix = `[Rota ${data.attentionChannel.toUpperCase()}]`;
      const combinedNote = data.resolutionNotes?.trim()
        ? `${notePrefix} ${data.resolutionNotes.trim()}`
        : undefined;

      await supabase
        .from("seller_portfolio_assignments")
        .update({
          last_visit_at: nowIso,
          ...(combinedNote ? { notes: combinedNote } : {}),
          updated_at: nowIso,
        })
        .eq("store_id", storeId)
        .or(`customer_id.eq.${targetCustomerId},crm_customer_id.eq.${targetCustomerId}`);
    }

    return {
      stopId: data.stopId,
      status: nextStatus,
      attentionChannel: data.attentionChannel,
      propagatedToPortfolio: Boolean(isAttended && targetCustomerId),
    };
  });

export const updateRouteStopCoordsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      stopId: z.string().uuid(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      address: z.string().max(300).optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const { data: stop } = await supabase
      .from("sales_route_stops")
      .select("id, sales_routes!inner(store_id)")
      .eq("id", data.stopId)
      .single();

    if (!stop || (stop as any).sales_routes?.store_id !== auth.store_id) {
      throw new Error("Parada não encontrada.");
    }

    const { error } = await supabase
      .from("sales_route_stops")
      .update({
        lat: data.lat,
        lng: data.lng,
        ...(data.address !== undefined ? { address: data.address?.trim() || null } : {}),
      })
      .eq("id", data.stopId);

    throwIfQueryFailed(error, "Falha ao salvar coordenadas da parada.");
    return { stopId: data.stopId, lat: data.lat, lng: data.lng };
  });

export const reorderRouteStopFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      stopId: z.string().uuid(),
      direction: z.enum(["up", "down"]),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);

    const { data: current } = await supabase
      .from("sales_route_stops")
      .select("id, route_id, stop_order, sales_routes!inner(store_id)")
      .eq("id", data.stopId)
      .single();

    if (!current || (current as any).sales_routes?.store_id !== auth.store_id) {
      throw new Error("Parada não encontrada.");
    }

    const { data: allStops } = await supabase
      .from("sales_route_stops")
      .select("id, stop_order")
      .eq("route_id", current.route_id)
      .order("stop_order", { ascending: true });

    const list = allStops || [];
    const idx = list.findIndex((s) => s.id === current.id);
    const swapIdx = data.direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) {
      return { swapped: false };
    }

    const other = list[swapIdx];
    const tempOrder = -Math.floor(Math.random() * 1000000) - 1;

    await supabase.from("sales_route_stops").update({ stop_order: tempOrder }).eq("id", current.id);
    await supabase.from("sales_route_stops").update({ stop_order: current.stop_order }).eq("id", other.id);
    await supabase.from("sales_route_stops").update({ stop_order: other.stop_order }).eq("id", current.id);

    return { swapped: true };
  });

export const removeRouteStopFn = createServerFn({ method: "POST" })
  .validator(z.object({ stopId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);

    const { data: current } = await supabase
      .from("sales_route_stops")
      .select("id, sales_routes!inner(store_id)")
      .eq("id", data.stopId)
      .single();

    if (!current || (current as any).sales_routes?.store_id !== auth.store_id) {
      throw new Error("Parada não encontrada.");
    }

    const { error } = await supabase.from("sales_route_stops").delete().eq("id", data.stopId);
    throwIfQueryFailed(error, "Falha ao remover parada.");
    return { deleted: true };
  });

export const importPortfolioDayToRouteFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      weekday: z.number().int().min(1).max(7),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const sellerProfileId = auth.id;

    // 1. Busca clientes ativos da carteira agendados para o dia
    const { data: portfolioRows, error: portErr } = await supabase
      .from("seller_portfolio_assignments")
      .select("id, customer_id, crm_customer_id, visit_weekdays")
      .eq("store_id", storeId)
      .eq("active", true);

    throwIfQueryFailed(portErr, "Falha ao consultar carteira Dia a Dia.");

    const dayRows = (portfolioRows || []).filter(
      (r: any) => Array.isArray(r.visit_weekdays) && r.visit_weekdays.includes(data.weekday)
    );

    if (dayRows.length === 0) {
      return { importedCount: 0, skippedCount: 0 };
    }

    // 2. Garante rota ativa para o dia
    let { data: route } = await supabase
      .from("sales_routes")
      .select("id")
      .eq("store_id", storeId)
      .eq("seller_profile_id", sellerProfileId)
      .eq("weekday", data.weekday)
      .eq("active", true)
      .maybeSingle();

    if (!route) {
      const { data: newRoute, error: routeErr } = await supabase
        .from("sales_routes")
        .insert({
          store_id: storeId,
          seller_profile_id: sellerProfileId,
          name: `Rota de ${WEEKDAY_NAMES[data.weekday] || "Campo"}`,
          weekday: data.weekday,
          active: true,
        })
        .select("id")
        .single();
      throwIfQueryFailed(routeErr, "Falha ao criar rota do dia.");
      route = newRoute;
    }

    // 3. Evita duplicidade com paradas já existentes na rota
    const { data: existingStops } = await supabase
      .from("sales_route_stops")
      .select("customer_id, crm_customer_id, stop_order")
      .eq("route_id", route!.id)
      .order("stop_order", { ascending: false });

    const existingSet = new Set<string>();
    let nextOrder = 1;
    if (existingStops && existingStops.length > 0) {
      nextOrder = (existingStops[0].stop_order || 0) + 1;
      for (const s of existingStops) {
        if ((s as any).crm_customer_id) existingSet.add((s as any).crm_customer_id);
        if ((s as any).customer_id) existingSet.add((s as any).customer_id);
      }
    }

    const toInsert: any[] = [];
    let skippedCount = 0;

    for (const r of dayRows as any[]) {
      const key = r.crm_customer_id || r.customer_id;
      if (!key || existingSet.has(key)) {
        skippedCount++;
        continue;
      }
      existingSet.add(key);
      toInsert.push({
        route_id: route!.id,
        customer_id: r.customer_id ?? null,
        crm_customer_id: r.crm_customer_id ?? null,
        stop_order: nextOrder++,
        status: "pending",
        attention_channel: "presencial",
      });
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from("sales_route_stops").insert(toInsert);
      throwIfQueryFailed(insErr, "Falha ao importar clientes para a rota.");
    }

    return { importedCount: toInsert.length, skippedCount };
  });

export const recordFieldVisitCheckInSchema = z
  .object({
    customerId: z.string().uuid().optional().nullable(),
    crmCustomerId: z.string().uuid().optional().nullable(),
    externalName: z.string().max(160).optional().nullable(),
    routeStopId: z.string().uuid().optional().nullable(),
    lat: z.number(),
    lng: z.number(),
    accuracyMeters: z.number().optional().nullable(),
    customerExpectedLat: z.number().optional().nullable(),
    customerExpectedLng: z.number().optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
    voiceAudioUrl: z.string().max(1000).optional().nullable(),
    voiceTranscript: z.string().max(4000).optional().nullable(),
  })
  .refine(
    (d) => Boolean(d.customerId || d.crmCustomerId || (d.externalName && d.externalName.trim().length > 0)),
    { message: "Identifique o cliente ou nome externo para registrar o check-in." }
  );

export const recordFieldVisitCheckInFn = createServerFn({ method: "POST" })
  .validator(recordFieldVisitCheckInSchema)
  .handler(
    async ({
      data: {
        customerId,
        crmCustomerId,
        externalName,
        routeStopId,
        lat,
        lng,
        accuracyMeters,
        customerExpectedLat,
        customerExpectedLng,
        notes,
        voiceAudioUrl,
        voiceTranscript,
      },
    }) => {
      const supabase = getServerClient();
      const auth = await requireRole(["owner", "admin", "manager", "seller"]);
      const storeId = auth.store_id;
      const sellerProfileId = auth.id;
      const nowIso = new Date().toISOString();

      let distanceMeters: number | null = null;
      let geofenceStatus: "within_geofence" | "outside_geofence" | "no_coords" = "no_coords";

      if (
        customerExpectedLat !== undefined &&
        customerExpectedLat !== null &&
        customerExpectedLng !== undefined &&
        customerExpectedLng !== null
      ) {
        distanceMeters = calculateHaversineDistanceMeters(lat, lng, customerExpectedLat, customerExpectedLng);
        geofenceStatus = distanceMeters <= 200 ? "within_geofence" : "outside_geofence";
      }

      // Insere log de visita (suportando profile, crm_customer_id ou cliente externo)
      const { data: log, error: logErr } = await supabase
        .from("sales_visit_logs")
        .insert({
          store_id: storeId,
          seller_profile_id: sellerProfileId,
          customer_id: customerId ?? null,
          crm_customer_id: crmCustomerId ?? null,
          external_name: externalName?.trim() || null,
          route_stop_id: routeStopId ?? null,
          lat,
          lng,
          accuracy_meters: accuracyMeters ?? null,
          distance_to_customer_meters: distanceMeters,
          geofence_status: geofenceStatus,
          notes: notes ?? null,
          voice_audio_url: voiceAudioUrl ?? null,
          voice_transcript: voiceTranscript ?? null,
        })
        .select("id, checkin_at, geofence_status, distance_to_customer_meters")
        .single();

      throwIfQueryFailed(logErr, "Falha ao registrar check-in de visita em campo.");
      if (!log) {
        throw new Error("Falha ao registrar check-in de visita em campo.");
      }

      // Se houver parada da rota, valida pertencimento ao tenant antes de marcar como concluída
      if (routeStopId) {
        const { data: stopCheck } = await supabase
          .from("sales_route_stops")
          .select("id, sales_routes!inner(store_id)")
          .eq("id", routeStopId)
          .eq("sales_routes.store_id", storeId)
          .maybeSingle();

        if (stopCheck?.id) {
          await supabase
            .from("sales_route_stops")
            .update({
              status: "completed",
              attention_channel: "presencial",
              resolution_notes: notes?.trim() || null,
              resolved_at: nowIso,
            })
            .eq("id", routeStopId);
        }
      }

      // Propaga data da última visita para a carteira Dia a Dia
      const targetId = crmCustomerId || customerId;
      if (targetId) {
        await supabase
          .from("seller_portfolio_assignments")
          .update({
            last_visit_at: nowIso,
            updated_at: nowIso,
          })
          .eq("store_id", storeId)
          .or(`customer_id.eq.${targetId},crm_customer_id.eq.${targetId}`)
          .eq("seller_profile_id", sellerProfileId);
      }

      return {
        visitLogId: log.id,
        checkinAt: log.checkin_at,
        geofenceStatus: log.geofence_status,
        distanceToCustomerMeters: log.distance_to_customer_meters,
      };
    }
  );

// ==============================================================================
// CRUZAMENTO IA + WHATSAPP + GPS & ATUALIZAÇÃO DE CICLO PÓS-PEDIDO
// ==============================================================================

export type CommercialAttentionNature =
  | "presencial_gps_validado"
  | "presencial_sem_gps_evidencia_chat"
  | "digital_whatsapp_confirmado"
  | "marcado_manual_sem_evidencia"
  | "divergencia_alerta";

export function classifyCommercialAttentionNature(params: {
  hasValidGps: boolean;
  distanceToCustomerMeters?: number | null;
  hasChatEvidenceOfVisit?: boolean;
  hasVoiceTranscript?: boolean;
  messagesCount: number;
}): { nature: CommercialAttentionNature; summary: string } {
  if (params.hasValidGps) {
    return {
      nature: "presencial_gps_validado",
      summary: `Visita presencial comprovada por GPS dentro do geofence (${params.distanceToCustomerMeters || 0}m).`,
    };
  }
  if (params.hasChatEvidenceOfVisit || params.hasVoiceTranscript) {
    return {
      nature: "presencial_sem_gps_evidencia_chat",
      summary: "Visita presencial confirmada por evidência semântica de áudio/WhatsApp.",
    };
  }
  if (params.messagesCount > 0) {
    return {
      nature: "digital_whatsapp_confirmado",
      summary: `Atendimento realizado via canal digital WhatsApp (${params.messagesCount} mensagens).`,
    };
  }
  if (params.distanceToCustomerMeters && params.distanceToCustomerMeters > 500) {
    return {
      nature: "divergencia_alerta",
      summary: `Alerta: Check-in a mais de ${params.distanceToCustomerMeters}m do cliente sem contato digital.`,
    };
  }
  return {
    nature: "marcado_manual_sem_evidencia",
    summary: "Atendimento registrado sem evidência telemétrica ou digital.",
  };
}

export function calculateNextOrderCycle(orderDateIso: string, avgRepurchaseDays: number): string {
  const avgDays =
    typeof avgRepurchaseDays === "number" && !isNaN(avgRepurchaseDays)
      ? Math.max(1, avgRepurchaseDays)
      : 14;
  const nextDate = new Date(new Date(orderDateIso).getTime() + avgDays * 86400000);
  return nextDate.toISOString().split("T")[0];
}

export interface CommercialAttentionAuditDTO {
  customerId: string;
  date: string;
  auditedNature: CommercialAttentionNature;
  hasGpsCheckIn: boolean;
  distanceToCustomerMeters: number | null;
  hasWhatsAppInteraction: boolean;
  messagesCount: number;
  hasOrderPlaced: boolean;
  orderId?: string | null;
  inferredObjection?: string | null;
  summary: string;
}

export const auditCommercialAttentionEvidenceFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      customerId: z.string().uuid(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      sellerProfileId: z.string().uuid().optional(),
    })
  )
  .handler(async ({ data: { customerId, date, sellerProfileId } }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const targetDate = date || new Date().toISOString().split("T")[0];
    const startOfDay = `${targetDate}T00:00:00.000Z`;
    const endOfDay = `${targetDate}T23:59:59.999Z`;

    // 1. Busca logs de visita com GPS
    let visits: any[] | null = null;
    let visitQuery = supabase
      .from("sales_visit_logs")
      .select("id, geofence_status, distance_to_customer_meters, checkin_at, notes, voice_transcript")
      .eq("store_id", storeId)
      .or(`customer_id.eq.${customerId},crm_customer_id.eq.${customerId}`)
      .gte("checkin_at", startOfDay)
      .lte("checkin_at", endOfDay);

    if (sellerProfileId) {
      visitQuery = visitQuery.eq("seller_profile_id", sellerProfileId);
    }
    const visitPrimary = await visitQuery;
    if (visitPrimary.error && visitPrimary.error.message?.includes("crm_customer_id")) {
      let fallbackVisitQuery = supabase
        .from("sales_visit_logs")
        .select("id, geofence_status, distance_to_customer_meters, checkin_at, notes, voice_transcript")
        .eq("store_id", storeId)
        .eq("customer_id", customerId)
        .gte("checkin_at", startOfDay)
        .lte("checkin_at", endOfDay);
      if (sellerProfileId) {
        fallbackVisitQuery = fallbackVisitQuery.eq("seller_profile_id", sellerProfileId);
      }
      const visitFallback = await fallbackVisitQuery;
      visits = visitFallback.data;
    } else {
      visits = visitPrimary.data;
    }
    const hasValidGps = (visits || []).some((v) => v.geofence_status === "within_geofence");
    const bestVisit = (visits || [])[0];

    // 2. Busca mensagens WhatsApp do dia (suportando customer_id legado e crm_customer_id)
    const { data: threads } = await supabase
      .from("chat_threads")
      .select("id")
      .eq("store_id", storeId)
      .or(`customer_id.eq.${customerId},crm_customer_id.eq.${customerId}`)
      .limit(1);

    let messagesCount = 0;
    let hasChatEvidenceOfVisit = false;
    let chatTextAgg = "";

    if (threads && threads.length > 0) {
      const threadId = threads[0].id;
      const { data: msgs } = await supabase
        .from("chat_messages")
        .select("message, created_at, is_staff_reply")
        .eq("thread_id", threadId)
        .gte("created_at", startOfDay)
        .lte("created_at", endOfDay)
        .limit(30);

      messagesCount = msgs?.length || 0;
      if (msgs && msgs.length > 0) {
        chatTextAgg = msgs.map((m: any) => m.message || "").join(" ").toLowerCase();
        const arrivalKeywords = ["aqui na frente", "cheguei", "passando aí", "na loja", "estou aqui", "estou na porta"];
        hasChatEvidenceOfVisit = arrivalKeywords.some((kw) => chatTextAgg.includes(kw));
      }
    }

    // 3. Busca pedidos emitidos no dia
    const { data: orders } = await supabase
      .from("orders")
      .select("id, total_cents, status")
      .eq("store_id", storeId)
      .eq("customer_id", customerId)
      .gte("created_at", startOfDay)
      .lte("created_at", endOfDay)
      .limit(1);

    const hasOrder = Boolean(orders && orders.length > 0);
    const orderId = hasOrder ? orders![0].id : null;

    // 4. Classificação da Natureza Auditada
    const { nature: auditedNature, summary } = classifyCommercialAttentionNature({
      hasValidGps,
      distanceToCustomerMeters: bestVisit?.distance_to_customer_meters ?? null,
      hasChatEvidenceOfVisit,
      hasVoiceTranscript: Boolean(bestVisit?.voice_transcript),
      messagesCount,
    });

    // Extrai motivo de não-compra se não houve pedido
    let inferredObjection: string | null = null;
    if (!hasOrder && chatTextAgg) {
      if (chatTextAgg.includes("estoque") || chatTextAgg.includes("cheio")) {
        inferredObjection = "estoque_cheio";
      } else if (chatTextAgg.includes("caro") || chatTextAgg.includes("preco") || chatTextAgg.includes("concorrente")) {
        inferredObjection = "preco_concorrencia";
      } else if (chatTextAgg.includes("semana que vem") || chatTextAgg.includes("depois")) {
        inferredObjection = "postergado";
      }
    }

    return {
      customerId,
      date: targetDate,
      auditedNature,
      hasGpsCheckIn: Boolean(visits && visits.length > 0),
      distanceToCustomerMeters: bestVisit?.distance_to_customer_meters ?? null,
      hasWhatsAppInteraction: messagesCount > 0,
      messagesCount,
      hasOrderPlaced: hasOrder,
      orderId,
      inferredObjection,
      summary,
    };
  });

export const syncCustomerOrderCycleFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      customerId: z.string().uuid(),
      orderDate: z.string().optional(),
    })
  )
  .handler(async ({ data: { customerId, orderDate } }) => {
    const supabase = getServerClient();
    const auth = await requireRole(["owner", "admin", "manager", "seller"]);
    const storeId = auth.store_id;
    const nowIso = orderDate || new Date().toISOString();

    let assignments: any[] | null = null;
    const primaryAssign = await supabase
      .from("seller_portfolio_assignments")
      .select("id, visit_frequency_days, avg_repurchase_days, last_order_at")
      .eq("store_id", storeId)
      .or(`customer_id.eq.${customerId},crm_customer_id.eq.${customerId}`);

    if (primaryAssign.error && primaryAssign.error.message?.includes("crm_customer_id")) {
      const fallbackAssign = await supabase
        .from("seller_portfolio_assignments")
        .select("id, visit_frequency_days, avg_repurchase_days, last_order_at")
        .eq("store_id", storeId)
        .eq("customer_id", customerId);
      assignments = fallbackAssign.data;
    } else {
      assignments = primaryAssign.data;
    }

    if (!assignments || assignments.length === 0) {
      return { updatedCount: 0, nextAttentionDate: null };
    }

    let updatedCount = 0;
    for (const a of assignments) {
      const avgDays = a.avg_repurchase_days || a.visit_frequency_days || 14;
      const nextDateStr = calculateNextOrderCycle(nowIso, avgDays);

      const { error: upErr } = await supabase
        .from("seller_portfolio_assignments")
        .update({
          last_order_at: nowIso,
          next_attention_date: nextDateStr,
          churn_risk_score: 0.0,
          updated_at: new Date().toISOString(),
        })
        .eq("id", a.id);

      if (!upErr) updatedCount++;
    }

    const firstAvg = assignments[0]?.avg_repurchase_days || 14;
    const calculatedNext = calculateNextOrderCycle(nowIso, firstAvg);

    return { updatedCount, nextAttentionDate: calculatedNext };
  });
