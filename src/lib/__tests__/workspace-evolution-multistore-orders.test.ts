import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { UNIFIED_NICHE_SPECS, type UnifiedNicheId } from "@/lib/niches/niche-ssot";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { resolveNicheDashboardConfig } from "@/lib/niches/niche-dashboard-config";
import {
  assertLocationAccess,
  getAllowedLocationIds,
  type ServerIdentity,
} from "@/lib/identity-core";
import { ORDER_STATUS_VALUES } from "@/lib/order-constants";
import { ORDER_STATUSES, ALLOWED_TRANSITIONS, STATUS_LABELS } from "@/types/orders";
import {
  UpsertStoreUnitProfileSchema,
  CopyStoreUnitSettingsSchema,
  UpsertLocationProductOverrideSchema,
} from "@/services/multi-store.functions";
import { CreateFranchiseNetworkSchema, LinkFranchiseUnitSchema } from "@/services/franchise.functions";
import { CANONICAL_INVITE_ROLES, inviteTeamMemberSchema } from "@/services/admin-team.functions";
import { createAppointmentSchema, createManualAppointmentSchema } from "@/services/booking.functions";
import { createServiceOrderSchema } from "@/services/service-orders.functions";
import { CreateChatAppointmentSchema } from "@/services/chat-commerce.functions";
import { MCP_TOOL_REGISTRY } from "@/registries/mcp-tool-registry";

describe("Workspace Evolution: 21-Niche Dashboard Config & Multi-Store/Franchise Contracts", () => {
  const allUnifiedNiches = Object.keys(UNIFIED_NICHE_SPECS) as UnifiedNicheId[];

  it("resolves valid dashboard config for all 21 UnifiedNicheIds without stock leaks on non-commerce niches", () => {
    const nonStockNiches = new Set<string>([
      "tourism",
      "healthcare",
      "dental",
      "psychology",
      "aesthetics_clinic",
      "beauty_salon",
      "barbershop",
      "law_firm",
      "accounting",
      "education",
      "real_estate",
      "events",
      "services",
    ]);

    expect(allUnifiedNiches.length).toBeGreaterThanOrEqual(21);

    for (const nicheId of allUnifiedNiches) {
      const semantics = getNicheSemantics({ primary_niche_id: nicheId, settings: { niche: nicheId } });
      const cfg = resolveNicheDashboardConfig(semantics, nicheId);

      expect(cfg.departments).toHaveLength(6);
      expect(cfg.channelLinks.length).toBeGreaterThanOrEqual(3);
      expect(cfg.kpiLabels.grossRevenue.length).toBeGreaterThan(2);
      expect(cfg.kpiLabels.cancellation.length).toBeGreaterThan(2);

      if (nonStockNiches.has(nicheId)) {
        const hasStockDept = cfg.departments.some((d) => d.path === "/workspace/estoque");
        expect(hasStockDept, `Niche ${nicheId} must not expose /workspace/estoque department`).toBe(false);
      }
    }
  });

  it("routes tourism niche to tourism domain and gastronomy to gastronomy domain", () => {
    const tourismCfg = resolveNicheDashboardConfig(
      getNicheSemantics({ primary_niche_id: "tourism" }),
      "tourism",
    );
    expect(tourismCfg.dataDomain).toBe("tourism");
    expect(tourismCfg.ordersDestination).toBe("/workspace/turismo/cotacoes");
    expect(tourismCfg.departments.some((d) => d.path === "/workspace/turismo/viagens")).toBe(true);

    const gastroCfg = resolveNicheDashboardConfig(
      getNicheSemantics({ primary_niche_id: "gastronomy" }),
      "gastronomy",
    );
    expect(gastroCfg.dataDomain).toBe("gastronomy");
    expect(gastroCfg.ordersDestination).toBe("/workspace/pedidos");
    expect(gastroCfg.departments.some((d) => d.path === "/workspace/pdv/cozinha")).toBe(true);
  });

  it("validates Multi-Store Unit Profile and Copy Settings Zod schemas", () => {
    const parsedUnit = UpsertStoreUnitProfileSchema.parse({
      label: "Unidade Shopping",
      city: "São Miguel do Oeste",
      state: "SC",
      minOrderCents: 2000,
      contactPhones: [{ type: "whatsapp", countryCode: "+55", number: "49999990000" }],
      autoAcceptOrders: true,
    });
    expect(parsedUnit.exposeInBrandApp).toBe(true);
    expect(parsedUnit.operationalStatus).toBe("online");

    const parsedCopy = CopyStoreUnitSettingsSchema.parse({
      sourceLocationId: "11111111-1111-4111-8111-111111111111",
      targetLocationIds: ["22222222-2222-4222-8222-222222222222"],
      blocks: {
        workingHours: true,
        deliveryAndMinOrder: true,
        orderAutomation: false,
        appProfile: false,
        catalogOverrides: true,
      },
    });
    expect(parsedCopy.targetLocationIds).toHaveLength(1);
  });

  it("validates Franchise Network schema and expanded canonical team invite roles", () => {
    const net = CreateFranchiseNetworkSchema.parse({
      name: "Rede Excelência",
      slug: "rede-excelencia",
      defaultRoyaltyPct: 6,
      defaultMarketingFundPct: 2,
      catalogGovernanceMode: "price_band",
    });
    expect(net.catalogGovernanceMode).toBe("price_band");

    for (const role of ["kitchen", "cook", "waiter", "operations", "rh", "accounting"] as const) {
      expect(CANONICAL_INVITE_ROLES).toContain(role);
      const parsed = inviteTeamMemberSchema.parse({
        email: `${role}@waesy.com.br`,
        fullName: `Operador ${role}`,
        role,
        allowedLocationIds: ["11111111-1111-4111-8111-111111111111"],
      });
      expect(parsed.role).toBe(role);
    }
  });

  it("enforces allowed_location_ids Zero-Trust isolation (positive & negative)", () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const locA = "22222222-2222-4222-8222-222222222222";
    const locB = "33333333-3333-4333-8333-333333333333";

    const scopedStaff: ServerIdentity = {
      id: "44444444-4444-4444-8444-444444444444",
      email: "operador@waesy.com.br",
      role: "seller",
      store_id: storeId,
      memberships: [
        { store_id: storeId, role: "seller", allowed_location_ids: [locA] },
      ],
    };

    expect(getAllowedLocationIds(scopedStaff, storeId)).toEqual([locA]);
    expect(() => assertLocationAccess(scopedStaff, locA, storeId)).not.toThrow();
    expect(() => assertLocationAccess(scopedStaff, locB, storeId)).toThrow(/Unauthorized|não possui permissão/i);

    const ownerIdentity: ServerIdentity = {
      id: "55555555-5555-4555-8555-555555555555",
      email: "dono@waesy.com.br",
      role: "owner",
      store_id: storeId,
      memberships: [
        { store_id: storeId, role: "owner", allowed_location_ids: [locA] },
      ],
    };
    expect(getAllowedLocationIds(ownerIdentity, storeId)).toBeNull();
    expect(() => assertLocationAccess(ownerIdentity, locB, storeId)).not.toThrow();
  });

  it("keeps ORDER_STATUSES and ORDER_STATUS_VALUES unified with transitions and labels", () => {
    expect([...ORDER_STATUSES]).toEqual([...ORDER_STATUS_VALUES]);
    expect(ORDER_STATUS_VALUES).toContain("confirmed");
    expect(ORDER_STATUS_VALUES).toContain("kitchen_prep");
    for (const status of ORDER_STATUS_VALUES) {
      expect(ALLOWED_TRANSITIONS[status]).toBeDefined();
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("validates location_product_overrides, franchise link, and vertical location_id schemas", () => {
    const locId = "11111111-1111-4111-8111-111111111111";
    const prodId = "22222222-2222-4222-8222-222222222222";

    const ov = UpsertLocationProductOverrideSchema.parse({
      locationId: locId,
      productId: prodId,
      isAvailable: false,
      priceOverrideCents: 4990,
      prepTimeMinutes: 35,
    });
    expect(ov.isAvailable).toBe(false);
    expect(ov.priceOverrideCents).toBe(4990);

    const link = LinkFranchiseUnitSchema.parse({
      networkId: locId,
      targetStoreId: prodId,
      unitCode: "FRQ-01",
      territoryCity: "Chapecó",
      territoryState: "SC",
      grantDataSharingConsent: true,
    });
    expect(link.grantDataSharingConsent).toBe(true);

    const appt = createAppointmentSchema.parse({
      service_id: prodId,
      guest_name: "Maria Silva",
      guest_phone: "49999990000",
      scheduled_at: "2027-01-10T14:00:00.000Z",
      location_id: locId,
    });
    expect(appt.location_id).toBe(locId);

    const manualAppt = createManualAppointmentSchema.parse({
      service_id: prodId,
      guest_name: "João Souza",
      guest_phone: "49999991111",
      scheduled_at: "2027-01-10T15:00:00.000Z",
      location_id: locId,
    });
    expect(manualAppt.location_id).toBe(locId);

    const os = createServiceOrderSchema.parse({
      store_id: prodId,
      location_id: locId,
      client_name: "Carlos Pereira",
      client_phone: "49999992222",
      equipment_name: "Notebook Pro",
      reported_issue: "Não liga após queda de energia",
    });
    expect(os.location_id).toBe(locId);
  });

  it("verifies Anti-Fake and Zero-Trust structural invariants across migration & UI", () => {
    const root = process.cwd();
    const migrationSql = fs.readFileSync(
      path.join(root, "supabase/migrations/20270914000000_multistore_and_franchise_network.sql"),
      "utf8",
    );
    expect(migrationSql).toContain("FORCE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("public.get_franchise_network_overview");
    expect(migrationSql).toContain("public.list_franchise_units_health");
    expect(migrationSql).toContain("public.partial_cancel_order_items");
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.list_franchise_units_health");
    expect(migrationSql).toContain("store_complement_groups");

    const ordersWorkbenchSrc = fs.readFileSync(
      path.join(root, "src/components/workspace/orders/OrdersSplitViewWorkbench.tsx"),
      "utf8",
    );
    expect(ordersWorkbenchSrc).not.toContain("useState(false); // autoAccept");
    expect(ordersWorkbenchSrc).not.toMatch(/const\s*\[\s*autoAccept\s*,\s*setAutoAccept\s*\]\s*=\s*useState/);
    expect(ordersWorkbenchSrc).toContain("dispatchOrderFulfillment");

    const complementsTabSrc = fs.readFileSync(
      path.join(root, "src/components/commerce/catalog-complements-tab.tsx"),
      "utf8",
    );
    expect(complementsTabSrc).toContain("listOptionGroups");
    expect(complementsTabSrc).toContain("upsertOptionGroup");
    expect(complementsTabSrc).toContain("quickUpdateOptionValue");
    expect(complementsTabSrc).toContain("supply_id");
    expect(complementsTabSrc).not.toContain("listStoreComplementGroups");

    // Prova dos 5 Superconjuntos (Regra Anti-Purga & Anti-Simplificação)
    const orderFnSrc = fs.readFileSync(path.join(root, "src/services/order.functions.ts"), "utf8");
    expect(orderFnSrc).toContain("deductSuppliesForOrder");
    expect(orderFnSrc).toContain("kds_orders");
    expect(orderFnSrc).toContain("delivery_magic_links");
    expect(orderFnSrc).toContain("delivery_runs");
    expect(orderFnSrc).toContain("company_delivery_settings");
    expect(orderFnSrc).toContain("generatePIN4");

    const dashboardFnSrc = fs.readFileSync(path.join(root, "src/services/dashboard.functions.ts"), "utf8");
    expect(dashboardFnSrc).toContain("financial_transactions");
    expect(dashboardFnSrc).toContain("financialSummary");
    expect(dashboardFnSrc).toContain("catalogSummary");
    expect(dashboardFnSrc).toContain("event_ticket_batches");
    expect(dashboardFnSrc).toContain("event_checkins");

    const unitDetailSrc = fs.readFileSync(path.join(root, "src/routes/workspace.lojas.$locationId.tsx"), "utf8");
    expect(unitDetailSrc).toContain("getCondoOperationsConfig");
    expect(unitDetailSrc).toContain("upsertStoreRoom");
    expect(unitDetailSrc).toContain("saveCondoPartnerRules");

    expect(migrationSql).toContain("product_modifier_groups");

    // Prova Fase 2 Completa: MCP Registry, Marketplaces Outbound, SDR Vitrine, Auto-Print, Drivers & Verticais UI
    expect(MCP_TOOL_REGISTRY.list_store_units_and_availability).toBeDefined();
    expect(MCP_TOOL_REGISTRY.orders_extend_prep_sla).toBeDefined();
    expect(MCP_TOOL_REGISTRY.franchise_get_network_health).toBeDefined();
    expect(MCP_TOOL_REGISTRY.search_catalog_products.inputSchema.properties).toHaveProperty("locationId");

    const chatAppt = CreateChatAppointmentSchema.parse({
      serviceId: "11111111-1111-4111-8111-111111111111",
      storeId: "22222222-2222-4222-8222-222222222222",
      locationId: "33333333-3333-4333-8333-333333333333",
      scheduledAt: "2027-01-10T14:00:00.000Z",
    });
    expect(chatAppt.locationId).toBe("33333333-3333-4333-8333-333333333333");

    const mktHubSrc = fs.readFileSync(path.join(root, "src/services/marketplace-hub.functions.ts"), "utf8");
    expect(mktHubSrc).toContain("location_product_overrides");
    expect(mktHubSrc).toContain("product_location_inventories");

    const sdrSrc = fs.readFileSync(path.join(root, "src/services/ai-sdr.functions.ts"), "utf8");
    expect(sdrSrc).toContain("store_locations");

    const travelLifecycleSrc = fs.readFileSync(path.join(root, "src/services/travel-lifecycle.functions.ts"), "utf8");
    expect(travelLifecycleSrc).toContain("resolvedQuoteLocationId");

    const pdvSrc = fs.readFileSync(path.join(root, "src/routes/workspace.pdv.index.tsx"), "utf8");
    expect(pdvSrc).toContain("listStoreUnitsOverviewFn");
    expect(pdvSrc).toContain("locationId: selectedUnitId");

    const bookingModalSrc = fs.readFileSync(path.join(root, "src/components/booking/manual-appointment-modal.tsx"), "utf8");
    expect(bookingModalSrc).toContain("listStoreUnitsOverviewFn");
    expect(bookingModalSrc).toContain("location_id: selectedLocationId");

    const osSrc = fs.readFileSync(path.join(root, "src/routes/workspace.ordens-servico.index.tsx"), "utf8");
    expect(osSrc).toContain("listStoreUnitsOverviewFn");
    expect(osSrc).toContain("location_id: selectedLocationId");

    const pedidosSrc = fs.readFileSync(path.join(root, "src/routes/workspace.pedidos.index.tsx"), "utf8");
    expect(pedidosSrc).toContain("autoPrintOrders");
    expect(ordersWorkbenchSrc).toContain("listDrivers");
    expect(ordersWorkbenchSrc).toContain("onToggleAutoPrint");
  });
});
