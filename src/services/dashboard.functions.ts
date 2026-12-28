import { createServerFn } from "@tanstack/react-start";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import {
  getServerIdentity,
  assertStoreAccess,
  assertLocationAccess,
  getAllowedLocationIds,
} from "@/lib/server-access";
import { getOnboardingStatus } from "@/services/onboarding.functions";

export type DashboardPeriod = "today" | "7d" | "30d" | "60d" | "month" | "custom";

export interface DashboardRankingItem {
  id: string;
  label: string;
  revenueCents: number;
  operationsCount: number;
  city?: string | null;
}

export interface DashboardStatusSegment {
  key: string;
  label: string;
  count: number;
  tone: "success" | "primary" | "warning" | "destructive" | "muted";
}

export interface DashboardActivity {
 id: string;
 type: "order" | "booking" | "payment" | "quote" | "proposal" | "service_order" | "travel";
 title: string;
 subtitle: string;
 timeDisplay: string;
 status: string;
 totalCents?: number;
 targetRoute?: string;
}

export interface DashboardSalesSeriesPoint {
 bucket: string;
 label: string;
 revenueCents: number;
 netRevenueCents: number;
 count: number;
 cancelledCount: number;
 averageTicketCents: number;
}

export interface DashboardPeriodPerformance {
 period: DashboardPeriod;
 comparisonLabel: string;
 comparisonWindowLabel: string;
 grossRevenueCents: number;
 prevGrossRevenueCents: number;
 grossRevenueDeltaPct: number | null;
 netRevenueCents: number;
 prevNetRevenueCents: number;
 completedCount: number;
 prevCompletedCount: number;
 completedDeltaPct: number | null;
 averageTicketCents: number;
 prevAverageTicketCents: number;
 averageTicketDeltaPct: number | null;
 cancelledCount: number;
 prevCancelledCount: number;
 cancelledDeltaPct: number | null;
 cancelledLossCents: number;
 prevCancelledLossCents: number;
 cancellationRatePct: number;
 averagePrepMinutes: number | null;
 delayedCount: number;
 customersInPeriodCount: number;
 prevCustomersInPeriodCount: number;
 customersDeltaPct: number | null;
 statusSegments: DashboardStatusSegment[];
 updatedAt: string;
}

export interface DashboardStoreUnitSummary {
 id: string;
 label: string;
 slug?: string | null;
 city?: string | null;
 state?: string | null;
 isPrimary: boolean;
 operationalStatus: string;
 isPausedNow: boolean;
}

export interface NicheAggregatedMetrics {
  occupancyRatePercentage?: number;
  todayAppointmentsCount?: number;
  noShowsTodayCount?: number;
  vgvActiveCents?: number;
  stagnantPropertiesCount?: number;
  activeProposalsCount?: number;
  averageTicketTodayCents?: number;
  openTablesCount?: number;
  tourismQuotesCount?: number;
  tourismOpenProposalsCount?: number;
  tourismSalesCount?: number;
  tourismRevenueCents?: number;
  tourismCommissionCents?: number;
  tourismConversionRatePct?: number | null;
  tourismUpcomingGroupsCount?: number;
  appointmentNoShowRatePct?: number | null;
  appointmentAttendanceRatePct?: number | null;
  openServiceOrdersCount?: number;
  waitingApprovalOsCount?: number;
  openServiceOrdersValueCents?: number;
  serviceOrderCompletionRatePct?: number | null;
  eventTicketsSoldCount?: number;
  eventCheckinsCount?: number;
}

export interface DashboardFinancialSummary {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netProfitCents: number;
}

export interface DashboardCatalogSummary {
  totalProductsCount: number;
  activeProductsCount: number;
  outOfStockCount: number;
}

export interface DashboardMetrics {
  nicheMetrics?: NicheAggregatedMetrics;
  financialSummary?: DashboardFinancialSummary;
  catalogSummary?: DashboardCatalogSummary;
  periodPerformance?: DashboardPeriodPerformance;
  salesSeries?: DashboardSalesSeriesPoint[];
  storeLocationsSummary?: {
    totalUnitsCount: number;
    onlineUnitsCount: number;
    inactiveUnitsCount: number;
    topUnitLabel?: string | null;
    topUnitRevenueCents?: number;
    units: DashboardStoreUnitSummary[];
  };
  unitRanking?: DashboardRankingItem[];
 salesTodayCents: number;
 salesMonthCents: number;
 salesLastMonthCents: number;
 growthPercentage: number | null;
 ordersTodayCount: number;
 ordersMonthCount: number;
 ordersBreakdown: {
 awaitingPayment: number;
 needsSeparation: number;
 shippedOrReady: number;
 completed: number;
 cancelled: number;
 pendingBackorders: number;
 };
 lowStockItems: Array<{
 id: string;
 sku: string;
 productTitle: string;
 stockOnHand: number;
 }>;
 criticalStockCount: number;
 newCustomers30d: number;
	newLeads30d?: number;
	abandonedCartsCount: number;
 recentActivities: DashboardActivity[];
 activeCashRegister: {
 isOpen: boolean;
 openedAt?: string;
 initialBalanceCents?: number;
 currentBalanceCents?: number;
 openedByName?: string;
 } | null;
 setupChecklist: Array<{
 id: string;
 label: string;
 description: string;
 completed: boolean;
 targetRoute: string;
 }>;
 setupProgressPercentage: number;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

const WEEKDAY_LAST_PT = [
  "Dom. passado",
  "Seg. passada",
  "Ter. passada",
  "Qua. passada",
  "Qui. passada",
  "Sex. passada",
  "Sáb. passado",
];

const MONTH_SHORT_PT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function formatShortDatePt(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  const mon = MONTH_SHORT_PT[d.getMonth()] || "";
  return `${day} ${mon}, ${d.getFullYear()}`;
}

function buildComparisonWindowLabel(prevStart: Date, prevEnd: Date): string {
  return `${formatShortDatePt(prevStart)} – ${formatShortDatePt(prevEnd)}`;
}

function resolvePeriodWindows(
  period: DashboardPeriod,
  now: Date,
  customFrom?: string | null,
  customTo?: string | null,
) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

  if (period === "custom" && customFrom && customTo) {
    const parsedFrom = new Date(`${customFrom}T00:00:00`);
    const parsedTo = new Date(`${customTo}T23:59:59.999`);
    if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime()) && parsedTo >= parsedFrom) {
      const spanMs = Math.max(24 * 60 * 60 * 1000, parsedTo.getTime() - parsedFrom.getTime());
      const prevEnd = new Date(parsedFrom.getTime() - 1);
      const prevStart = new Date(prevEnd.getTime() - spanMs);
      return {
        currentStart: parsedFrom,
        currentEnd: parsedTo,
        prevStart,
        prevEnd,
        comparisonLabel: "Período ant.",
        comparisonWindowLabel: buildComparisonWindowLabel(prevStart, prevEnd),
        bucketMode: spanMs <= 36 * 60 * 60 * 1000 ? ("hour" as const) : ("day" as const),
      };
    }
  }

  if (period === "today") {
    const prevStart = new Date(startOfToday.getTime() - 7 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(prevStart.getTime() + (now.getTime() - startOfToday.getTime()));
    return {
      currentStart: startOfToday,
      currentEnd: now,
      prevStart,
      prevEnd,
      comparisonLabel: WEEKDAY_LAST_PT[now.getDay()],
      comparisonWindowLabel: formatShortDatePt(prevStart),
      bucketMode: "hour" as const,
    };
  }
  if (period === "7d") {
    const currentStart = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
    const prevStart = new Date(currentStart.getTime() - 7 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(currentStart.getTime() - 1);
    return {
      currentStart,
      currentEnd: now,
      prevStart,
      prevEnd,
      comparisonLabel: "7 dias ant.",
      comparisonWindowLabel: buildComparisonWindowLabel(prevStart, prevEnd),
      bucketMode: "day" as const,
    };
  }
  if (period === "30d") {
    const currentStart = new Date(startOfToday.getTime() - 29 * 24 * 60 * 60 * 1000);
    const prevStart = new Date(currentStart.getTime() - 30 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(currentStart.getTime() - 1);
    return {
      currentStart,
      currentEnd: now,
      prevStart,
      prevEnd,
      comparisonLabel: "30 dias ant.",
      comparisonWindowLabel: buildComparisonWindowLabel(prevStart, prevEnd),
      bucketMode: "day" as const,
    };
  }
  if (period === "60d") {
    const currentStart = new Date(startOfToday.getTime() - 59 * 24 * 60 * 60 * 1000);
    const prevStart = new Date(currentStart.getTime() - 60 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(currentStart.getTime() - 1);
    return {
      currentStart,
      currentEnd: now,
      prevStart,
      prevEnd,
      comparisonLabel: "60 dias ant.",
      comparisonWindowLabel: buildComparisonWindowLabel(prevStart, prevEnd),
      bucketMode: "day" as const,
    };
  }
  return {
    currentStart: startOfMonth,
    currentEnd: now,
    prevStart: startOfLastMonth,
    prevEnd: endOfLastMonth,
    comparisonLabel: "Mês anterior",
    comparisonWindowLabel: buildComparisonWindowLabel(startOfLastMonth, endOfLastMonth),
    bucketMode: "day" as const,
  };
}

function buildEmptySeries(
  bucketMode: "hour" | "day",
  start: Date,
  end: Date,
): Map<string, DashboardSalesSeriesPoint> {
  const map = new Map<string, DashboardSalesSeriesPoint>();
  if (bucketMode === "hour") {
    const maxHour = Math.max(8, end.getHours());
    for (let h = 0; h <= maxHour; h++) {
      const key = String(h).padStart(2, "0");
      map.set(key, {
        bucket: key,
        label: `${key}h`,
        revenueCents: 0,
        netRevenueCents: 0,
        count: 0,
        cancelledCount: 0,
        averageTicketCents: 0,
      });
    }
    return map;
  }
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const limit = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let guard = 0;
  while (cursor <= limit && guard < 95) {
    const key = cursor.toISOString().slice(0, 10);
    const label = `${String(cursor.getDate()).padStart(2, "0")}/${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    map.set(key, {
      bucket: key,
      label,
      revenueCents: 0,
      netRevenueCents: 0,
      count: 0,
      cancelledCount: 0,
      averageTicketCents: 0,
    });
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  return map;
}

async function _getDashboardData(
  targetStoreId?: string | null,
  period: DashboardPeriod = "today",
  locationId?: string | null,
  customFrom?: string | null,
  customTo?: string | null,
): Promise<DashboardMetrics> {
  const identity = await getServerIdentity();
  assertStoreAccess(
    identity,
    [
      "owner",
      "admin",
      "manager",
      "seller",
      "finance",
      "stock",
      "content",
      "support",
    ],
    targetStoreId
  );

 const db = getServerClient();
 const storeId = identity.store_id;
 const allowedLocs = getAllowedLocationIds(identity, storeId);
 const effectiveLocationId = locationId || (allowedLocs && allowedLocs.length === 1 ? allowedLocs[0] : null);
 if (effectiveLocationId) {
   assertLocationAccess(identity, effectiveLocationId, storeId);
 }

 if (!storeId) {
 return {
 salesTodayCents: 0,
 salesMonthCents: 0,
 salesLastMonthCents: 0,
 growthPercentage: null,
 ordersTodayCount: 0,
 ordersMonthCount: 0,
 ordersBreakdown: {
 awaitingPayment: 0,
 needsSeparation: 0,
 shippedOrReady: 0,
 completed: 0,
 cancelled: 0,
 pendingBackorders: 0,
 },
 lowStockItems: [],
 criticalStockCount: 0,
 newCustomers30d: 0,
		newLeads30d: 0,
		abandonedCartsCount: 0,
 recentActivities: [],
 activeCashRegister: { isOpen: false },
 setupChecklist: [],
 setupProgressPercentage: 100,
 };
 }

 const now = new Date();
 const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
 const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
 const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
 const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).toISOString();
 const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
 const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

 const windows = resolvePeriodWindows(period, now, customFrom, customTo);
 const earliestOrderDateIso = new Date(
   Math.min(
     windows.prevStart.getTime(),
     new Date(startOfLastMonth).getTime(),
     now.getTime() - 62 * 24 * 60 * 60 * 1000,
   ),
 ).toISOString();

 // 0. Store metadata & active store_locations (for niche-native queries & multi-unit summary)
 const [{ data: storeMeta }, { data: storeLocationsRows }] = await Promise.all([
   db
     .from("stores")
     .select("id, primary_niche_id, settings")
     .eq("id", storeId)
     .maybeSingle(),
   db
     .from("store_locations")
     .select("id, label, slug, city, state, is_primary, is_active, operational_status, emergency_pause_until, inventory_location_id, working_hours")
     .eq("store_id", storeId)
     .eq("is_active", true)
     .order("is_primary", { ascending: false })
     .order("created_at", { ascending: true })
     .then((res) => res, () => ({ data: [] as any[] })),
 ]);

 const visibleLocationRows = ((storeLocationsRows || []) as any[]).filter((u) =>
   !allowedLocs ? true : allowedLocs.includes(u.id),
 );
 const selectedUnitRow = effectiveLocationId
   ? visibleLocationRows.find((u) => u.id === effectiveLocationId) || null
   : null;

 const rawStoreNiche = String(
   storeMeta?.primary_niche_id ||
     (storeMeta?.settings as any)?.niche ||
     (storeMeta?.settings as any)?.segment ||
     (storeMeta?.settings as any)?.type ||
     "retail",
 ).toLowerCase();

 // 1. Fetch Orders metrics with bounded date window (eliminating unbounded full-history scans)
 let ordersQuery = db
 .from("orders")
 .select(
 "id, status, total_cents, cost_breakdown, created_at, location_id, prep_started_at, ready_at, shipped_at, prep_time_sla_minutes, customer_snapshot, payments(status, amount_cents), order_items(product_variants(allow_backorder, stock_on_hand))",
 )
 .eq("store_id", storeId)
 .gte("created_at", earliestOrderDateIso)
 .order("created_at", { ascending: false })
 .limit(1500);

 if (effectiveLocationId) {
   ordersQuery = (ordersQuery as any).eq("location_id", effectiveLocationId);
 } else if (allowedLocs && allowedLocs.length > 0) {
   ordersQuery = (ordersQuery as any).in("location_id", allowedLocs);
 }

 const { data: ordersData } = await ordersQuery.then(
   (res) => res,
   async () => {
     // Graceful fallback if location_id column is not yet migrated in target DB
     const fallback = await db
       .from("orders")
       .select(
         "id, status, total_cents, cost_breakdown, created_at, prep_started_at, ready_at, shipped_at, prep_time_sla_minutes, customer_snapshot, payments(status, amount_cents), order_items(product_variants(allow_backorder, stock_on_hand))",
       )
       .eq("store_id", storeId)
       .gte("created_at", earliestOrderDateIso)
       .order("created_at", { ascending: false })
       .limit(1500);
     return fallback;
   },
 );

 const validOrders = ordersData ?? [];

 let salesTodayCents = 0;
 let salesMonthCents = 0;
 let salesLastMonthCents = 0;
 let ordersTodayCount = 0;
 let ordersMonthCount = 0;

 // Real period comparison accumulators
 let grossRevenueCents = 0;
 let prevGrossRevenueCents = 0;
 let netRevenueCents = 0;
 let prevNetRevenueCents = 0;
 let completedCount = 0;
 let prevCompletedCount = 0;
 let cancelledCount = 0;
 let prevCancelledCount = 0;
 let cancelledLossCents = 0;
 let prevCancelledLossCents = 0;
 let totalInPeriodOrders = 0;
 let delayedCount = 0;
 const prepDurationsMin: number[] = [];

 const seriesMap = buildEmptySeries(windows.bucketMode, windows.currentStart, windows.currentEnd);

 const ordersBreakdown = {
 awaitingPayment: 0,
 needsSeparation: 0,
 shippedOrReady: 0,
 completed: 0,
 cancelled: 0,
 pendingBackorders: 0,
 };

 const currentStartMs = windows.currentStart.getTime();
 const currentEndMs = windows.currentEnd.getTime();
 const prevStartMs = windows.prevStart.getTime();
 const prevEndMs = windows.prevEnd.getTime();

 for (const order of validOrders) {
 const createdMs = new Date(order.created_at).getTime();
 const isToday = order.created_at >= startOfToday;
 const isThisMonth = order.created_at >= startOfMonth;
 const isLastMonth = order.created_at >= startOfLastMonth && order.created_at <= endOfLastMonth;
 const isInCurrentPeriod = createdMs >= currentStartMs && createdMs <= currentEndMs;
 const isInPrevPeriod = createdMs >= prevStartMs && createdMs <= prevEndMs;

 const payments = Array.isArray(order.payments)
 ? order.payments
 : order.payments
 ? [order.payments]
 : [];
 const isPaid =
 order.status === "paid" ||
 order.status === "completed" ||
 order.status === "delivered" ||
 order.status === "shipped" ||
 payments.some((p: any) => p.status === "approved" || p.status === "settled");

 const isCancelled = order.status === "cancelled" || order.status === "payment_failed";
 const approvedPayment = payments.find(
 (p: any) => p.status === "approved" || p.status === "settled",
 );
 const amountToSum = approvedPayment?.amount_cents ?? order.total_cents ?? 0;
 const costBreakdown = (order as any).cost_breakdown as { seller_net_cents?: number } | null;
 const netAmount =
   typeof costBreakdown?.seller_net_cents === "number" && costBreakdown.seller_net_cents > 0
     ? costBreakdown.seller_net_cents
     : amountToSum;

 if (!isCancelled) {
 if (isToday) ordersTodayCount++;
 if (isThisMonth) ordersMonthCount++;
 }

 if (isPaid) {
 if (isToday) salesTodayCents += amountToSum;
 if (isThisMonth) salesMonthCents += amountToSum;
 if (isLastMonth) salesLastMonthCents += amountToSum;
 }

 // Active SLA delay check
 if (!["delivered", "completed", "cancelled", "payment_failed", "refunded"].includes(order.status)) {
   const slaMins = Number((order as any).prep_time_sla_minutes || 30);
   if (Math.floor((now.getTime() - createdMs) / 60000) > slaMins) {
     delayedCount++;
   }
 }

 // Period performance & time-series aggregation
 if (isInCurrentPeriod) {
   totalInPeriodOrders++;
   const createdDate = new Date(order.created_at);
   const bucketKey =
     windows.bucketMode === "hour"
       ? String(createdDate.getHours()).padStart(2, "0")
       : createdDate.toISOString().slice(0, 10);
   const pt = seriesMap.get(bucketKey);

   if (isCancelled) {
     cancelledCount++;
     cancelledLossCents += Number(order.total_cents || 0);
     if (pt) pt.cancelledCount++;
   } else if (isPaid) {
     grossRevenueCents += amountToSum;
     netRevenueCents += netAmount;
     completedCount++;
     if (pt) {
       pt.revenueCents += amountToSum;
       pt.netRevenueCents += netAmount;
       pt.count++;
     }
   }

   if ((order as any).prep_started_at && ((order as any).ready_at || (order as any).shipped_at)) {
     const prepStart = new Date((order as any).prep_started_at).getTime();
     const prepEnd = new Date((order as any).ready_at || (order as any).shipped_at).getTime();
     const mins = Math.round((prepEnd - prepStart) / 60000);
     if (mins > 0 && mins <= 240) prepDurationsMin.push(mins);
   }
 } else if (isInPrevPeriod) {
   if (isCancelled) {
     prevCancelledCount++;
     prevCancelledLossCents += Number(order.total_cents || 0);
   } else if (isPaid) {
     prevGrossRevenueCents += amountToSum;
     prevNetRevenueCents += netAmount;
     prevCompletedCount++;
   }
 }

 if (isCancelled) {
 ordersBreakdown.cancelled++;
 } else if (order.status === "completed" || order.status === "delivered") {
 ordersBreakdown.completed++;
 } else if (order.status === "ready_for_pickup" || order.status === "shipped") {
 ordersBreakdown.shippedOrReady++;
 } else if (order.status === "processing" || order.status === "paid" || isPaid) {
 const items = Array.isArray(order.order_items)
 ? order.order_items
 : order.order_items
 ? [order.order_items]
 : [];
 const hasBackorder = items.some((item: any) => {
 const variant = item.product_variants;
 if (!variant) return false;
 const v = Array.isArray(variant) ? variant[0] : variant;
 return v && v.allow_backorder && v.stock_on_hand <= 0;
 });

 if (hasBackorder) {
 ordersBreakdown.pendingBackorders++;
 } else {
 ordersBreakdown.needsSeparation++;
 }
 } else {
 ordersBreakdown.awaitingPayment++;
 }
 }

 let growthPercentage: number | null = null;
 if (salesLastMonthCents > 0) {
 growthPercentage = Math.round(((salesMonthCents - salesLastMonthCents) / salesLastMonthCents) * 100);
 }

 // 2. Recent Activities (Real orders)
 const recentActivities: DashboardActivity[] = validOrders
 .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
 .slice(0, 5)
 .map((o) => {
 const date = new Date(o.created_at);
 const isOderToday = o.created_at >= startOfToday;
 const timeDisplay = isOderToday
 ? `Hoje às ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
 : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

 const customerSnapshot = (o as any).customer_snapshot as Record<string, any> | null;
      const customerLabel =
        (o as any).customer_name ||
        customerSnapshot?.name ||
        (o as any).customer_email ||
        customerSnapshot?.email ||
        "Cliente da Loja";

 let statusLabel = "Pedido Criado";
 if (o.status === "paid" || o.status === "processing") statusLabel = "Venda Confirmada (Pago)";
 else if (o.status === "shipped") statusLabel = "Em Rota de Entrega";
 else if (o.status === "completed" || o.status === "delivered") statusLabel = "Pedido Concluído";
 else if (o.status === "cancelled") statusLabel = "Pedido Cancelado";

 return {
 id: o.id,
 type: "order",
 title: statusLabel,
 subtitle: `${customerLabel} • Pedido #${o.id.slice(0, 8)}`,
 timeDisplay,
 status: o.status,
 totalCents: o.total_cents,
 };
 });

 // 3. Low stock items + real total critical stock count (unit-scoped when locationId selected)
 let lowStockItems: DashboardMetrics["lowStockItems"] = [];
 let exactCriticalStockCount: number | null = null;

 if (selectedUnitRow?.inventory_location_id) {
   const [{ data: locRows }, { count: locCritCount }] = await Promise.all([
     db
       .from("product_location_inventories")
       .select("id, stock_qty, variant_id, product_variants(id, sku), products(title)")
       .eq("store_id", storeId)
       .eq("location_id", selectedUnitRow.inventory_location_id)
       .lte("stock_qty", 5)
       .order("stock_qty", { ascending: true })
       .limit(5)
       .then((r) => r, () => ({ data: [] as any[] })),
     db
       .from("product_location_inventories")
       .select("id", { count: "exact", head: true })
       .eq("store_id", storeId)
       .eq("location_id", selectedUnitRow.inventory_location_id)
       .lte("stock_qty", 5)
       .then((r) => r, () => ({ count: 0 })),
   ]);
   lowStockItems = ((locRows || []) as any[]).map((row) => {
     const pv = Array.isArray(row.product_variants) ? row.product_variants[0] : row.product_variants;
     const prod = Array.isArray(row.products) ? row.products[0] : row.products;
     return {
       id: pv?.id || row.variant_id || row.id,
       sku: pv?.sku ?? "Sem SKU",
       productTitle: prod?.title ?? "Produto",
       stockOnHand: row.stock_qty ?? 0,
     };
   });
   exactCriticalStockCount = locCritCount ?? lowStockItems.length;
 } else {
   const [{ data: variantRows }, { count: globalCritCount }] = await Promise.all([
     db
       .from("product_variants")
       .select("id, sku, stock_on_hand, products!inner(title, store_id)")
       .eq("products.store_id", storeId)
       .lte("stock_on_hand", 5)
       .order("stock_on_hand", { ascending: true })
       .limit(5),
     db
       .from("product_variants")
       .select("id, products!inner(store_id)", { count: "exact", head: true })
       .eq("products.store_id", storeId)
       .lte("stock_on_hand", 5),
   ]);
   lowStockItems = ((variantRows ?? []) as any[]).map((v) => ({
     id: v.id,
     sku: v.sku ?? "Sem SKU",
     productTitle: Array.isArray(v.products)
       ? (v.products[0]?.title ?? "Produto")
       : (v.products?.title ?? "Produto"),
     stockOnHand: v.stock_on_hand ?? 0,
   }));
   exactCriticalStockCount = globalCritCount ?? lowStockItems.length;
 }

 // 3.5 Niche-Native Real Aggregators (Tourism, Appointments, Service Orders, High-Value, Gastronomy)
 const nicheMetrics: NicheAggregatedMetrics = {};
 const nicheActivities: Array<DashboardActivity & { sortMs: number }> = [];
 const formatActTime = (iso: string) => {
   const d = new Date(iso);
   return iso >= startOfToday
     ? `Hoje às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
     : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
 };

 if (rawStoreNiche === "tourism") {
   const [quotesRes, proposalsRes, salesRes, groupsRes] = await Promise.all([
     (effectiveLocationId
       ? (db
           .from("travel_quotes")
           .select("id, title, client_name, status, total_cents, created_at")
           .eq("store_id", storeId) as any)
           .eq("location_id", effectiveLocationId)
       : db
           .from("travel_quotes")
           .select("id, title, client_name, status, total_cents, created_at")
           .eq("store_id", storeId))
       .gte("created_at", earliestOrderDateIso)
       .order("created_at", { ascending: false })
       .limit(200)
       .then((r: any) => r, () => ({ data: [] as any[] })),
     db
       .from("travel_proposals")
       .select("id, title, client_name, canonical_status, total_cents, created_at")
       .eq("store_id", storeId)
       .gte("created_at", earliestOrderDateIso)
       .order("created_at", { ascending: false })
       .limit(200)
       .then((r) => r, () => ({ data: [] as any[] })),
     (effectiveLocationId
       ? (db
           .from("travel_sales")
           .select("id, title, customer_name, status, total_cents, commission_cents, created_at")
           .eq("store_id", storeId) as any)
           .eq("location_id", effectiveLocationId)
       : db
           .from("travel_sales")
           .select("id, title, customer_name, status, total_cents, commission_cents, created_at")
           .eq("store_id", storeId))
       .gte("created_at", earliestOrderDateIso)
       .order("created_at", { ascending: false })
       .limit(300)
       .then((r: any) => r, () => ({ data: [] as any[] })),
     db
       .from("group_tours")
       .select("id, title, departure_date, status")
       .eq("store_id", storeId)
       .gte("departure_date", startOfToday)
       .limit(50)
       .then((r) => r, () => ({ data: [] as any[] })),
   ]);

   const tQuotes = (quotesRes?.data || []) as any[];
   const tProposals = (proposalsRes?.data || []) as any[];
   const tSales = (salesRes?.data || []) as any[];
   const tGroups = (groupsRes?.data || []) as any[];

   nicheMetrics.tourismQuotesCount = tQuotes.length;
   nicheMetrics.tourismOpenProposalsCount = tProposals.filter(
     (p) => !["accepted", "approved", "converted", "cancelled", "rejected"].includes(String(p.canonical_status || "")),
   ).length;
   nicheMetrics.tourismUpcomingGroupsCount = tGroups.length;

   let tSalesCount = 0;
   let tRevCents = 0;
   let tCommissionCents = 0;
   for (const s of tSales) {
     const ms = new Date(s.created_at).getTime();
     const amt = Number(s.total_cents || 0);
     const comm = Number(s.commission_cents || 0);
     const net = comm > 0 ? comm : amt;
     const isCanc = String(s.status || "").toLowerCase().includes("cancel");
     if (ms >= currentStartMs && ms <= currentEndMs) {
       totalInPeriodOrders++;
       const createdDate = new Date(s.created_at);
       const bucketKey =
         windows.bucketMode === "hour"
           ? String(createdDate.getHours()).padStart(2, "0")
           : createdDate.toISOString().slice(0, 10);
       const pt = seriesMap.get(bucketKey);
       if (isCanc) {
         cancelledCount++;
         cancelledLossCents += amt;
         if (pt) pt.cancelledCount++;
       } else {
         tSalesCount++;
         tRevCents += amt;
         tCommissionCents += comm;
         grossRevenueCents += amt;
         netRevenueCents += net;
         completedCount++;
         if (pt) {
           pt.revenueCents += amt;
           pt.netRevenueCents += net;
           pt.count++;
         }
       }
     } else if (ms >= prevStartMs && ms <= prevEndMs) {
       if (isCanc) {
         prevCancelledCount++;
         prevCancelledLossCents += amt;
       } else {
         prevGrossRevenueCents += amt;
         prevNetRevenueCents += net;
         prevCompletedCount++;
       }
     }
     if (!isCanc) {
       if (s.created_at >= startOfToday) {
         salesTodayCents += amt;
         ordersTodayCount++;
       }
       if (s.created_at >= startOfMonth) {
         salesMonthCents += amt;
         ordersMonthCount++;
       }
       if (s.created_at >= startOfLastMonth && s.created_at <= endOfLastMonth) {
         salesLastMonthCents += amt;
       }
     }
   }
   nicheMetrics.tourismSalesCount = tSalesCount;
   nicheMetrics.tourismRevenueCents = tRevCents;
   nicheMetrics.tourismCommissionCents = tCommissionCents;
   nicheMetrics.tourismConversionRatePct =
     tProposals.length > 0 ? Math.round((tSalesCount / tProposals.length) * 100) : null;

   for (const s of tSales.slice(0, 4)) {
     nicheActivities.push({
       id: `tsale-${s.id}`,
       type: "travel",
       title: s.title || "Venda de Viagem",
       subtitle: `${s.customer_name || "Viajante"} • Turismo`,
       timeDisplay: formatActTime(s.created_at),
       status: s.status || "confirmed",
       totalCents: Number(s.total_cents || 0),
       targetRoute: "/workspace/turismo/viagens",
       sortMs: new Date(s.created_at).getTime(),
     });
   }
   for (const q of tQuotes.slice(0, 3)) {
     nicheActivities.push({
       id: `tquote-${q.id}`,
       type: "quote",
       title: q.title || "Cotação de Viagem",
       subtitle: `${q.client_name || "Lead"} • Cotação`,
       timeDisplay: formatActTime(q.created_at),
       status: q.status || "open",
       totalCents: q.total_cents ? Number(q.total_cents) : undefined,
       targetRoute: "/workspace/turismo/cotacoes",
       sortMs: new Date(q.created_at).getTime(),
     });
   }
 } else if (
   [
     "beauty_salon",
     "barbershop",
     "aesthetics_clinic",
     "healthcare",
     "dental",
     "psychology",
     "vet_petshop",
     "services",
     "education",
   ].includes(rawStoreNiche)
 ) {
   const { data: appts } = await (effectiveLocationId
     ? (db
         .from("booking_appointments")
         .select("id, status, scheduled_at, total_cents, customer_name, created_at")
         .eq("store_id", storeId) as any)
         .eq("location_id", effectiveLocationId)
     : db
         .from("booking_appointments")
         .select("id, status, scheduled_at, total_cents, customer_name, created_at")
         .eq("store_id", storeId))
     .gte("scheduled_at", earliestOrderDateIso)
     .order("scheduled_at", { ascending: false })
     .limit(300)
     .then((r: any) => r, () => ({ data: [] as any[] }));

   const list = (appts || []) as any[];
   const todayAppts = list.filter((a) => String(a.scheduled_at || "") >= startOfToday);
   nicheMetrics.todayAppointmentsCount = todayAppts.filter((a) => a.status !== "cancelled").length;
   nicheMetrics.noShowsTodayCount = todayAppts.filter((a) => a.status === "no_show").length;

   let apptDoneOrConf = 0;
   let apptNoShow = 0;
   for (const a of list) {
     const refIso = a.scheduled_at || a.created_at;
     const ms = new Date(refIso).getTime();
     const amt = Number(a.total_cents || 0);
     const isCanc = a.status === "cancelled" || a.status === "no_show";
     if (ms >= currentStartMs && ms <= currentEndMs) {
       if (a.status === "no_show") apptNoShow++;
       else if (["completed", "confirmed", "checked_in"].includes(a.status)) apptDoneOrConf++;
       totalInPeriodOrders++;
       const refDate = new Date(refIso);
       const bucketKey =
         windows.bucketMode === "hour"
           ? String(refDate.getHours()).padStart(2, "0")
           : refDate.toISOString().slice(0, 10);
       const pt = seriesMap.get(bucketKey);
       if (isCanc) {
         cancelledCount++;
         cancelledLossCents += amt;
         if (pt) pt.cancelledCount++;
       } else if (["completed", "confirmed", "checked_in"].includes(a.status)) {
         completedCount++;
         grossRevenueCents += amt;
         netRevenueCents += amt;
         if (pt) {
           pt.revenueCents += amt;
           pt.netRevenueCents += amt;
           pt.count++;
         }
       }
     } else if (ms >= prevStartMs && ms <= prevEndMs) {
       if (isCanc) {
         prevCancelledCount++;
         prevCancelledLossCents += amt;
       } else if (["completed", "confirmed", "checked_in"].includes(a.status)) {
         prevCompletedCount++;
         prevGrossRevenueCents += amt;
         prevNetRevenueCents += amt;
       }
     }
   }
   const apptTracked = apptDoneOrConf + apptNoShow;
   nicheMetrics.appointmentNoShowRatePct =
     apptTracked > 0 ? Math.round((apptNoShow / apptTracked) * 100) : null;
   nicheMetrics.appointmentAttendanceRatePct =
     apptTracked > 0 ? Math.round((apptDoneOrConf / apptTracked) * 100) : null;

   for (const a of list.slice(0, 5)) {
     nicheActivities.push({
       id: `appt-${a.id}`,
       type: "booking",
       title: a.status === "no_show" ? "Falta Registrada" : "Agendamento",
       subtitle: `${a.customer_name || "Cliente"} • Agenda`,
       timeDisplay: formatActTime(a.scheduled_at || a.created_at),
       status: a.status || "confirmed",
       totalCents: a.total_cents ? Number(a.total_cents) : undefined,
       targetRoute: "/workspace/agenda",
       sortMs: new Date(a.scheduled_at || a.created_at).getTime(),
     });
   }
 } else if (["automotive", "tech_repair", "accounting"].includes(rawStoreNiche)) {
   const { data: osRows } = await (effectiveLocationId
     ? (db
         .from("service_orders")
         .select("id, client_name, equipment_name, status, total_cost_cents, created_at")
         .eq("store_id", storeId) as any)
         .eq("location_id", effectiveLocationId)
     : db
         .from("service_orders")
         .select("id, client_name, equipment_name, status, total_cost_cents, created_at")
         .eq("store_id", storeId))
     .gte("created_at", earliestOrderDateIso)
     .order("created_at", { ascending: false })
     .limit(200)
     .then((r: any) => r, () => ({ data: [] as any[] }));

   const osList = (osRows || []) as any[];
   const openOs = osList.filter(
     (o) => !["delivered", "completed", "cancelled"].includes(o.status),
   );
   nicheMetrics.openServiceOrdersCount = openOs.length;
   nicheMetrics.waitingApprovalOsCount = osList.filter((o) => o.status === "waiting_approval").length;
   nicheMetrics.openServiceOrdersValueCents = openOs.reduce(
     (sum, o) => sum + Number(o.total_cost_cents || 0),
     0,
   );

   let osDone = 0;
   let osCancelled = 0;
   for (const o of osList) {
     const ms = new Date(o.created_at).getTime();
     const amt = Number(o.total_cost_cents || 0);
     const isCanc = o.status === "cancelled";
     const isDone = o.status === "delivered" || o.status === "completed";
     if (ms >= currentStartMs && ms <= currentEndMs) {
       if (isCanc) osCancelled++;
       else if (isDone) osDone++;
       totalInPeriodOrders++;
       const createdDate = new Date(o.created_at);
       const bucketKey =
         windows.bucketMode === "hour"
           ? String(createdDate.getHours()).padStart(2, "0")
           : createdDate.toISOString().slice(0, 10);
       const pt = seriesMap.get(bucketKey);
       if (isCanc) {
         cancelledCount++;
         cancelledLossCents += amt;
         if (pt) pt.cancelledCount++;
       } else if (isDone) {
         completedCount++;
         grossRevenueCents += amt;
         netRevenueCents += amt;
         if (pt) {
           pt.revenueCents += amt;
           pt.netRevenueCents += amt;
           pt.count++;
         }
       }
     } else if (ms >= prevStartMs && ms <= prevEndMs) {
       if (isCanc) {
         prevCancelledCount++;
         prevCancelledLossCents += amt;
       } else if (isDone) {
         prevCompletedCount++;
         prevGrossRevenueCents += amt;
         prevNetRevenueCents += amt;
       }
     }
   }
   nicheMetrics.serviceOrderCompletionRatePct =
     osDone + osCancelled > 0 ? Math.round((osDone / (osDone + osCancelled)) * 100) : null;

   for (const o of osList.slice(0, 5)) {
     nicheActivities.push({
       id: `os-${o.id}`,
       type: "service_order",
       title: o.equipment_name ? `OS: ${o.equipment_name}` : "Ordem de Serviço",
       subtitle: `${o.client_name || "Cliente"} • ${o.status}`,
       timeDisplay: formatActTime(o.created_at),
       status: o.status || "open",
       totalCents: o.total_cost_cents ? Number(o.total_cost_cents) : undefined,
       targetRoute: "/workspace/ordens-servico",
       sortMs: new Date(o.created_at).getTime(),
     });
   }
 } else if (rawStoreNiche === "gastronomy") {
   const { count: openTablesCount } = await db
     .from("restaurant_tables")
     .select("id", { count: "exact", head: true })
     .eq("store_id", storeId)
     .eq("status", "occupied")
     .then((r) => r, () => ({ count: 0 }));
   nicheMetrics.openTablesCount = openTablesCount ?? 0;
   nicheMetrics.averageTicketTodayCents =
     ordersTodayCount > 0 ? Math.round(salesTodayCents / ordersTodayCount) : 0;
 }

 const mergedActivities: DashboardActivity[] = [
   ...recentActivities.map((act, idx) => ({
     ...act,
     sortMs: validOrders[idx] ? new Date(validOrders[idx].created_at).getTime() : 0,
   })),
   ...nicheActivities,
 ]
   .sort((a, b) => b.sortMs - a.sortMs)
   .slice(0, 6)
   .map(({ sortMs: _s, ...rest }) => rest);

 // Finalize series average ticket
 const salesSeries: DashboardSalesSeriesPoint[] = Array.from(seriesMap.values()).map((pt) => ({
   ...pt,
   averageTicketCents: pt.count > 0 ? Math.round(pt.revenueCents / pt.count) : 0,
 }));

 const averageTicketCents =
   completedCount > 0 ? Math.round(grossRevenueCents / completedCount) : 0;
 const prevAverageTicketCents =
   prevCompletedCount > 0 ? Math.round(prevGrossRevenueCents / prevCompletedCount) : 0;
 const cancellationRatePct =
   totalInPeriodOrders > 0 ? Math.round((cancelledCount / totalInPeriodOrders) * 1000) / 10 : 0;
 const averagePrepMinutes =
   prepDurationsMin.length > 0
     ? Math.round(prepDurationsMin.reduce((a, b) => a + b, 0) / prepDurationsMin.length)
     : null;

 const statusSegments: DashboardStatusSegment[] = [
   { key: "completed", label: "Concluídos", count: ordersBreakdown.completed, tone: "success" },
   {
     key: "in_progress",
     label: "Em andamento",
     count: ordersBreakdown.needsSeparation + ordersBreakdown.shippedOrReady,
     tone: "primary",
   },
   { key: "awaiting", label: "Aguardando", count: ordersBreakdown.awaitingPayment, tone: "warning" },
   { key: "cancelled", label: "Cancelados", count: ordersBreakdown.cancelled, tone: "destructive" },
 ];

 // 4. New Customers (30d legacy + real current vs previous period comparison)
 const [{ count: newCustomers30d }, { count: customersInPeriodCount }, { count: prevCustomersInPeriodCount }] =
   await Promise.all([
     db
       .from("customers_crm")
       .select("id", { count: "exact", head: true })
       .eq("store_id", storeId)
       .gte("created_at", last30Days),
     db
       .from("customers_crm")
       .select("id", { count: "exact", head: true })
       .eq("store_id", storeId)
       .gte("created_at", windows.currentStart.toISOString())
       .lte("created_at", windows.currentEnd.toISOString()),
     db
       .from("customers_crm")
       .select("id", { count: "exact", head: true })
       .eq("store_id", storeId)
       .gte("created_at", windows.prevStart.toISOString())
       .lte("created_at", windows.prevEnd.toISOString()),
   ]);

 const periodPerformance: DashboardPeriodPerformance = {
   period,
   comparisonLabel: windows.comparisonLabel,
   comparisonWindowLabel: windows.comparisonWindowLabel,
   grossRevenueCents,
   prevGrossRevenueCents,
   grossRevenueDeltaPct: computeDeltaPct(grossRevenueCents, prevGrossRevenueCents),
   netRevenueCents,
   prevNetRevenueCents,
   completedCount,
   prevCompletedCount,
   completedDeltaPct: computeDeltaPct(completedCount, prevCompletedCount),
   averageTicketCents,
   prevAverageTicketCents,
   averageTicketDeltaPct: computeDeltaPct(averageTicketCents, prevAverageTicketCents),
   cancelledCount,
   prevCancelledCount,
   cancelledDeltaPct: computeDeltaPct(cancelledCount, prevCancelledCount),
   cancelledLossCents,
   prevCancelledLossCents,
   cancellationRatePct,
   averagePrepMinutes,
   delayedCount,
   customersInPeriodCount: customersInPeriodCount ?? 0,
   prevCustomersInPeriodCount: prevCustomersInPeriodCount ?? 0,
   customersDeltaPct: computeDeltaPct(customersInPeriodCount ?? 0, prevCustomersInPeriodCount ?? 0),
   statusSegments,
   updatedAt: now.toISOString(),
 };

 const mappedUnits: DashboardStoreUnitSummary[] = visibleLocationRows.map((u) => {
   const opStatus = String(u.operational_status || "online");
   const pauseUntil = u.emergency_pause_until ? new Date(u.emergency_pause_until).getTime() : 0;
   const isPausedNow = opStatus === "paused" || opStatus === "inactive" || pauseUntil > Date.now();
   return {
     id: u.id,
     label: u.label || "Matriz",
     slug: u.slug || null,
     city: u.city || null,
     state: u.state || null,
     isPrimary: Boolean(u.is_primary),
     operationalStatus: opStatus,
     isPausedNow,
   };
 });

 // Unit ranking in current period (revenue + operations count)
 const unitStatsMap = new Map<string, { revenueCents: number; operationsCount: number }>();
 for (const o of validOrders) {
   const oLocId = (o as any).location_id as string | undefined;
   const ms = new Date(o.created_at).getTime();
   if (oLocId && ms >= currentStartMs && ms <= currentEndMs && ["paid", "completed", "delivered", "shipped"].includes(o.status)) {
     const prev = unitStatsMap.get(oLocId) || { revenueCents: 0, operationsCount: 0 };
     unitStatsMap.set(oLocId, {
       revenueCents: prev.revenueCents + Number(o.total_cents || 0),
       operationsCount: prev.operationsCount + 1,
     });
   }
 }
 const unitRanking: DashboardRankingItem[] = mappedUnits
   .map((u) => {
     const st = unitStatsMap.get(u.id) || { revenueCents: 0, operationsCount: 0 };
     return {
       id: u.id,
       label: u.label,
       city: u.city || null,
       revenueCents: st.revenueCents,
       operationsCount: st.operationsCount,
     };
   })
   .sort((a, b) => b.revenueCents - a.revenueCents || b.operationsCount - a.operationsCount)
   .slice(0, 5);

 const topUnit = unitRanking[0];
 const topUnitLabel: string | null = topUnit && topUnit.revenueCents > 0 ? topUnit.label : null;
 const topUnitRevenueCents = topUnit?.revenueCents || 0;

 const storeLocationsSummary = {
   totalUnitsCount: mappedUnits.length,
   onlineUnitsCount: mappedUnits.filter((u) => !u.isPausedNow).length,
   inactiveUnitsCount: mappedUnits.filter((u) => u.isPausedNow).length,
   topUnitLabel,
   topUnitRevenueCents,
   units: mappedUnits,
 };

 // 4.1. New Leads CRM (last 30d)
	const { count: newLeads30d } = await db
		.from("leads_crm")
		.select("id", { count: "exact", head: true })
		.eq("store_id", storeId)
		.gte("created_at", last30Days);

	// 5. Abandoned Carts (last 7d - Strict Scoped to Store)
	const { count: abandonedCartsCount } = await db
		.from("carts")
		.select("id", { count: "exact", head: true })
		.eq("store_id", storeId)
		.gte("updated_at", last7Days);

 // 6. Active Cash Register (unit-scoped when locationId provided)
 let cashQuery = db
   .from("cash_registers")
   .select("id, opened_at, initial_balance_cents, opened_by")
   .eq("store_id", storeId)
   .eq("status", "open")
   .order("opened_at", { ascending: false })
   .limit(1);
 if (effectiveLocationId) {
   cashQuery = (cashQuery as any).eq("location_id", effectiveLocationId);
 }
 const { data: activeRegister } = await cashQuery.maybeSingle().then(
   (r) => r,
   async () =>
     db
       .from("cash_registers")
       .select("id, opened_at, initial_balance_cents, opened_by")
       .eq("store_id", storeId)
       .eq("status", "open")
       .order("opened_at", { ascending: false })
       .limit(1)
       .maybeSingle(),
 );

 let activeCashRegister: DashboardMetrics["activeCashRegister"] = null;

 if (activeRegister) {
 const { data: entries } = await db
 .from("cash_register_entries")
 .select("amount_cents")
 .eq("cash_register_id", activeRegister.id);

 const initial = activeRegister.initial_balance_cents ?? 0;
 const entriesTotal = (entries ?? []).reduce((acc, curr) => acc + (curr.amount_cents ?? 0), 0);

 activeCashRegister = {
 isOpen: true,
 openedAt: activeRegister.opened_at,
 initialBalanceCents: initial,
 currentBalanceCents: initial + entriesTotal,
 };
 } else {
 activeCashRegister = { isOpen: false };
 }

 // 6.5 Superconjunto Financeiro Real (financial_transactions) + Saúde do Catálogo + VGV/Eventos
 const [finTxRes, catalogSummaryRes, quotesCountRes, eventsTicketsRes] = await Promise.all([
   db
     .from("financial_transactions")
     .select("amount_cents, type")
     .eq("store_id", storeId)
     .gte("created_at", windows.currentStart.toISOString())
     .lte("created_at", windows.currentEnd.toISOString())
     .limit(2000)
     .then((r) => r, () => ({ data: [] as any[] })),
   db
     .from("products")
     .select("id, status, price_cents, product_variants(allow_backorder, stock_on_hand)")
     .eq("store_id", storeId)
     .limit(500)
     .then((r) => r, () => ({ data: [] as any[] })),
   db
     .from("quotes")
     .select("id", { count: "exact", head: true })
     .eq("store_id", storeId)
     .in("status", ["draft", "sent", "pending", "analyzing"])
     .then((r) => r, () => ({ count: 0 })),
   db
     .from("events")
     .select("id, event_ticket_batches(quantity_sold), event_checkins(id)")
     .eq("store_id", storeId)
     .limit(50)
     .then((r) => r, () => ({ data: [] as any[] })),
 ]);

 let finIncomeCents = 0;
 let finExpenseCents = 0;
 for (const tx of (finTxRes?.data || []) as any[]) {
   const amt = Number(tx.amount_cents || 0);
   if (tx.type === "revenue_sale" || tx.type === "revenue_pos_sale" || tx.type === "income") {
     finIncomeCents += amt;
   } else if (
     tx.type === "expense_shipping" ||
     tx.type === "expense_fee" ||
     tx.type === "expense_other" ||
     tx.type === "refund" ||
     tx.type === "expense"
   ) {
     finExpenseCents += amt;
   }
 }
 if (finIncomeCents === 0 && periodPerformance.grossRevenueCents > 0) {
   finIncomeCents = periodPerformance.grossRevenueCents;
 }
 const financialSummary: DashboardFinancialSummary = {
   totalIncomeCents: finIncomeCents,
   totalExpenseCents: finExpenseCents,
   netProfitCents: finIncomeCents - finExpenseCents,
 };

 const catRows = (catalogSummaryRes?.data || []) as any[];
 let activeProductsCount = 0;
 let outOfStockCount = 0;
 let vgvActiveCents = 0;
 for (const prod of catRows) {
   if (prod.status === "active" || prod.status === "published") {
     activeProductsCount++;
     vgvActiveCents += Number(prod.price_cents || 0);
   }
   const variants = Array.isArray(prod.product_variants) ? prod.product_variants : [];
   const qty =
     variants.length > 0
       ? variants.reduce((s: number, v: any) => s + (v.allow_backorder ? 1 : Math.max(0, Number(v.stock_on_hand || 0))), 0)
       : prod.status === "out_of_stock"
         ? 0
         : 1;
   if (qty <= 0 || prod.status === "out_of_stock") {
     outOfStockCount++;
   }
 }
 const catalogSummary: DashboardCatalogSummary = {
   totalProductsCount: catRows.length,
   activeProductsCount,
   outOfStockCount,
 };

 const eventRows = (eventsTicketsRes?.data || []) as any[];
 let eventTicketsSoldCount = 0;
 let eventCheckinsCount = 0;
 for (const ev of eventRows) {
   const batches = Array.isArray(ev.event_ticket_batches) ? ev.event_ticket_batches : [];
   for (const b of batches) {
     eventTicketsSoldCount += Number(b.quantity_sold || 0);
   }
   const checkins = Array.isArray(ev.event_checkins) ? ev.event_checkins : [];
   eventCheckinsCount += checkins.length;
 }
 nicheMetrics.vgvActiveCents = nicheMetrics.vgvActiveCents || vgvActiveCents;
 nicheMetrics.activeProposalsCount =
   nicheMetrics.activeProposalsCount ?? Number(quotesCountRes?.count || 0);
 nicheMetrics.eventTicketsSoldCount = eventTicketsSoldCount;
 nicheMetrics.eventCheckinsCount = eventCheckinsCount;

 // 7. Setup Checklist
 const onboarding = await getOnboardingStatus();
 const coreIds = ["profile", "logo", "categories", "first_product", "payment", "shipping"];

 const setupChecklist = onboarding.steps
 .filter((s) => coreIds.includes(s.id))
 .map((s) => ({
 id: s.id,
 label: s.label,
 description: s.description,
 completed: s.status === "completed",
 targetRoute: s.targetRoute,
 }));

 const setupCompletedCount = setupChecklist.filter((c) => c.completed).length;
 const setupProgressPercentage =
 setupChecklist.length > 0 ? Math.round((setupCompletedCount / setupChecklist.length) * 100) : 100;

 return {
 nicheMetrics,
 financialSummary,
 catalogSummary,
 periodPerformance,
 salesSeries,
 storeLocationsSummary,
 unitRanking,
 salesTodayCents,
 salesMonthCents,
 salesLastMonthCents,
 growthPercentage,
 ordersTodayCount,
 ordersMonthCount,
 ordersBreakdown,
 lowStockItems,
 criticalStockCount: exactCriticalStockCount ?? lowStockItems.length,
 newCustomers30d: newCustomers30d ?? 0,
		newLeads30d: newLeads30d ?? 0,
		abandonedCartsCount: abandonedCartsCount ?? 0,
 recentActivities: mergedActivities,
 activeCashRegister,
 setupChecklist,
 setupProgressPercentage,
 };
}

export const getDashboardData = createServerFn({ method: "GET" })
  .validator(
    (d?: {
      storeId?: string | null;
      period?: DashboardPeriod;
      locationId?: string | null;
      from?: string | null;
      to?: string | null;
    }) => d,
  )
  .handler(async ({ data }) => {
    try {
      const res = await _getDashboardData(
        data?.storeId,
        data?.period || "today",
        data?.locationId || null,
        data?.from || null,
        data?.to || null,
      );
      return res;
 } catch (e: unknown) {
 if (e instanceof SupabaseUnconfiguredError) throw e;
 console.error("[dashboard.functions] getDashboardData error:", e);
 throw new Error(e instanceof Error ? e.message : "Erro ao carregar dados do painel.");
 }
});
