import { describe, expect, it } from "vitest";
import {
  buildDefaultChannelsForNiche,
  isChannelApiSyncActive,
  mergeApiPayloadRespectingManualLocks,
  normalizeChannelKey,
  normalizeStoreCommercialPolicy,
  reconcileGlobalGoalMetricsFromChannels,
} from "@/lib/commercial/commercial-policies";
import {
  calculateTravelSaleCommissionBreakdown,
  resolveTierForAccumulatedVolume,
  type TravelAgentCommissionRuleProfile,
} from "@/lib/travel/commission-engine";
import {
  calculateInlineSaleSpreadsheetRow,
  resolveAgentCommissionTier,
} from "@/services/travel-pre-boarding-and-commissions.functions";

const AGENT_WITH_TIERS: TravelAgentCommissionRuleProfile = {
  agentId: "agent-1",
  profileId: "11111111-1111-4111-8111-111111111111",
  agentName: "Consultora Carla",
  isCommissionEnabled: true,
  baseCommissionEnabled: true,
  overCommissionEnabled: true,
  tiersEnabled: true,
  goalEvaluationBasis: "gross_sale",
  commissionCalculationBasis: "net_sale_plus_over",
  baseCommissionPct: 1.0,
  defaultOverCommissionPct: 25,
  tiers: [
    {
      tierName: "Faixa 1",
      minMonthlyRevenueCents: 0,
      maxMonthlyRevenueCents: 9_999_999,
      commissionPct: 1.0,
      overCommissionPct: 25,
      isActive: true,
    },
    {
      tierName: "Faixa 2 (Desativada)",
      minMonthlyRevenueCents: 10_000_000,
      maxMonthlyRevenueCents: null,
      commissionPct: 2.0,
      overCommissionPct: 40,
      isActive: false,
    },
  ],
};

describe("Commercial Policies, Channel Catalog & Commission Switches (SSOT)", () => {
  it("seeds tourism channels without retail marketplaces (Mercado Livre / Amazon / iFood)", () => {
    const tourismChannels = buildDefaultChannelsForNiche("tourism");
    const keys = tourismChannels.map((c) => c.channel_key);
    expect(keys).toContain("meta_ads");
    expect(keys).toContain("whatsapp");
    expect(keys).toContain("indicacao");
    expect(keys).not.toContain("mercadolivre");
    expect(keys).not.toContain("amazon");
    expect(keys).not.toContain("ifood");
  });

  it("normalizes custom channel keys cleanly without accents or spaces", () => {
    expect(normalizeChannelKey("Instagram Orgânico / Grupos")).toBe("instagram_organico_grupos");
    expect(normalizeChannelKey("  Feiras & Eventos 2026 ")).toBe("feiras_eventos_2026");
  });

  it("honors global and per-channel API sync switches and manual-only mode", () => {
    const defaultPolicy = normalizeStoreCommercialPolicy(null);
    expect(
      isChannelApiSyncActive(defaultPolicy, {
        data_source_mode: "hybrid",
        sync_provider: "meta_ads",
        is_sync_enabled: true,
      }),
    ).toBe(true);

    // Desativar sync no proprio canal
    expect(
      isChannelApiSyncActive(defaultPolicy, {
        data_source_mode: "hybrid",
        sync_provider: "meta_ads",
        is_sync_enabled: false,
      }),
    ).toBe(false);

    // Canal em modo manual nunca puxa API
    expect(
      isChannelApiSyncActive(defaultPolicy, {
        data_source_mode: "manual",
        sync_provider: "meta_ads",
        is_sync_enabled: true,
      }),
    ).toBe(false);

    // Desativar Meta Ads na politica global desliga o canal mesmo se ativo localmente
    const pausedMetaPolicy = normalizeStoreCommercialPolicy({
      sync_policies: {
        ...defaultPolicy.sync_policies,
        meta_ads: { enabled: false, mode: "hybrid" },
      },
    });
    expect(
      isChannelApiSyncActive(pausedMetaPolicy, {
        data_source_mode: "hybrid",
        sync_provider: "meta_ads",
        is_sync_enabled: true,
      }),
    ).toBe(false);

    // Modo manual_only global bloqueia qualquer API
    const manualOnlyPolicy = normalizeStoreCommercialPolicy({
      conflict_resolution_mode: "manual_only",
    });
    expect(
      isChannelApiSyncActive(manualOnlyPolicy, {
        data_source_mode: "api_auto",
        sync_provider: "google_ads",
        is_sync_enabled: true,
      }),
    ).toBe(false);
  });

  it("preserves manually locked fields during API sync when conflictMode is preserve_manual", () => {
    const existing = {
      id: "sheet-1",
      gross_sale_cents: 1_500_000,
      commission_final_cents: 180_000,
      manual_locked_fields: ["commission_final_cents", "agency_revenue_cents"],
    };

    const incoming = {
      gross_sale_cents: 1_600_000,
      commission_final_cents: 120_000,
      agency_revenue_cents: 120_000,
      destination: "Cancún",
    };

    const preserved = mergeApiPayloadRespectingManualLocks({
      existingRow: existing,
      incomingPayload: incoming,
      conflictMode: "preserve_manual",
    });

    expect(preserved.shouldUpdate).toBe(true);
    expect(preserved.mergedPatch).toEqual({
      gross_sale_cents: 1_600_000,
      destination: "Cancún",
    });
    expect(preserved.skippedLockedFields).toContain("commission_final_cents");
    expect(preserved.skippedLockedFields).toContain("agency_revenue_cents");

    const manualOnly = mergeApiPayloadRespectingManualLocks({
      existingRow: existing,
      incomingPayload: incoming,
      conflictMode: "manual_only",
    });
    expect(manualOnly.shouldUpdate).toBe(false);
    expect(manualOnly.mergedPatch).toEqual({});

    const apiWins = mergeApiPayloadRespectingManualLocks({
      existingRow: existing,
      incomingPayload: incoming,
      conflictMode: "api_wins",
    });
    expect(apiWins.shouldUpdate).toBe(true);
    expect(apiWins.mergedPatch.commission_final_cents).toBe(120_000);
  });

  it("zeros all commissions when master commissionsEnabled switch is OFF", () => {
    const res = calculateTravelSaleCommissionBreakdown({
      grossSaleCents: 1_500_000,
      operatorTablePriceCents: 1_400_000,
      taxesAndFeesCents: 100_000,
      baseCommissionPct: 10,
      overPaymentMethod: "pix_direto_agencia",
      cumulativeMonthlyGoalVolumeCents: 5_000_000,
      agentProfile: AGENT_WITH_TIERS,
      commissionsEnabled: false,
    });

    expect(res.baseCommissionGrossCents).toBe(0);
    expect(res.overGrossCents).toBe(0);
    expect(res.overNetCents).toBe(0);
    expect(res.agencyRevenueCents).toBe(0);
    expect(res.agentBaseCommissionCents).toBe(0);
    expect(res.agentOverCommissionCents).toBe(0);
    expect(res.agentCommissionTotalCents).toBe(0);
  });

  it("allows disabling seller commission, over, or individual tiers independently", () => {
    // 1. Faixa 2 desativada nao e aplicada mesmo com volume >= 100k
    const tierInfo = resolveTierForAccumulatedVolume(AGENT_WITH_TIERS, 15_000_000);
    expect(tierInfo.tierName).toBe("Faixa 1");
    expect(tierInfo.commissionPct).toBe(1.0);

    // 2. Comissao do vendedor desligada mantem receita da agencia mas zera repasse ao vendedor
    const noSellerComm = calculateTravelSaleCommissionBreakdown({
      grossSaleCents: 1_500_000,
      operatorTablePriceCents: 1_400_000,
      taxesAndFeesCents: 100_000,
      baseCommissionPct: 10,
      overPaymentMethod: "pix_direto_agencia",
      agentProfile: { ...AGENT_WITH_TIERS, isCommissionEnabled: false },
    });
    expect(noSellerComm.baseCommissionGrossCents).toBe(130_000);
    expect(noSellerComm.overNetCents).toBe(100_000);
    expect(noSellerComm.agentCommissionTotalCents).toBe(0);

    // 3. Over desligado zera Over mas preserva comissao base
    const noOver = calculateTravelSaleCommissionBreakdown({
      grossSaleCents: 1_500_000,
      operatorTablePriceCents: 1_400_000,
      taxesAndFeesCents: 100_000,
      baseCommissionPct: 10,
      overPaymentMethod: "pix_direto_agencia",
      agentProfile: AGENT_WITH_TIERS,
      overEnabled: false,
    });
    expect(noOver.baseCommissionGrossCents).toBe(130_000);
    expect(noOver.overGrossCents).toBe(0);
    expect(noOver.agentOverCommissionCents).toBe(0);
    expect(noOver.agentBaseCommissionCents).toBe(13_000);
  });

  it("never injects hidden 30% Over fallback when agentProfile has no tiers and 0% configured", () => {
    const res = calculateTravelSaleCommissionBreakdown({
      grossSaleCents: 1_500_000,
      operatorTablePriceCents: 1_400_000,
      taxesAndFeesCents: 0,
      baseCommissionPct: 10,
      overPaymentMethod: "pix_direto_agencia",
      agentProfile: null,
    });
    expect(res.appliedOverCommissionPct).toBe(0);
    expect(res.agentOverCommissionCents).toBe(0);
    expect(res.agentCommissionTotalCents).toBe(0);
  });

  it("respects inline spreadsheet switches without hidden 1%/30% defaults", () => {
    const disabledAgent = resolveAgentCommissionTier({
      agentId: "ag-off",
      agentName: "Sem Comissão",
      isCommissionEnabled: false,
      baseCommissionPct: 5,
      defaultOverCommissionPct: 30,
      currentMonthAgencyRevenueCents: 20_000_000,
      tiers: [
        {
          tierName: "Ouro",
          minMonthlyRevenueCents: 0,
          maxMonthlyRevenueCents: null,
          commissionPct: 5,
          overCommissionPct: 30,
          bonusFixedCents: 50_000,
          isActive: true,
        },
      ],
    });
    expect(disabledAgent.tierName).toBe("Comissão Desativada");
    expect(disabledAgent.commissionPct).toBe(0);
    expect(disabledAgent.overCommissionPct).toBe(0);

    const rowWithoutAgent = calculateInlineSaleSpreadsheetRow({
      id: "row-1",
      saleDate: "2026-12-18",
      clientName: "Cliente",
      passengersCount: 2,
      operatorName: "Orinter",
      operatorPackageCode: "LOC-1",
      contractSigned: true,
      bookingStatus: "confirmada",
      grossSaleCents: 1_500_000,
      operatorTablePriceCents: 1_400_000,
      taxesAndFeesCents: 100_000,
      baseCommissionPct: 10,
      overRetentionFeePct: 0,
      paid100PctViaOperator: false,
      overPaymentMethod: "pix_direto_agencia",
      agentId: "",
      agentName: "",
      agentCommissionPctOverride: null,
      agentOverCommissionPctOverride: null,
      agentCommissionCentsOverride: null,
    });
    expect(rowWithoutAgent.effectiveAgentCommissionPct).toBe(0);
    expect(rowWithoutAgent.effectiveAgentOverCommissionPct).toBe(0);
    expect(rowWithoutAgent.agentCommissionTotalCents).toBe(0);

    const rowWithSwitchesOff = calculateInlineSaleSpreadsheetRow(
      {
        ...rowWithoutAgent,
        commissionEnabled: false,
        overEnabled: false,
        sellerCommissionEnabled: false,
      },
      {
        agentId: "ag-on",
        agentName: "Ativo",
        isCommissionEnabled: true,
        baseCommissionPct: 10,
        defaultOverCommissionPct: 20,
        currentMonthAgencyRevenueCents: 1_000_000,
        tiers: [],
      },
    );
    expect(rowWithSwitchesOff.baseCommissionGrossCents).toBe(0);
    expect(rowWithSwitchesOff.overNetCents).toBe(0);
    expect(rowWithSwitchesOff.totalAgencyNetCommissionCents).toBe(0);
    expect(rowWithSwitchesOff.agentCommissionTotalCents).toBe(0);
  });

  it("reconciles global goal KPIs when channels are deactivated, excluded, or overridden manually", () => {
    const res = reconcileGlobalGoalMetricsFromChannels({
      isPersonalScope: false,
      channels: [
        {
          is_active: true,
          include_in_global_goal: true,
          realized_cents: 1_500_000,
          order_count: 5,
          manual_realized_cents: 1_500_000,
          manual_orders_count: 5,
        },
        {
          is_active: false,
          include_in_global_goal: true,
          realized_cents: 400_000,
          order_count: 2,
        },
        {
          is_active: true,
          include_in_global_goal: false,
          realized_cents: 300_000,
          order_count: 1,
        },
      ],
      monthlyGoalCents: 3_000_000,
      elapsedDays: 10,
      remainingDays: 20,
      statisticalRealizedGrossCents: 1_000_000,
      statisticalRealizedSalesCount: 4,
      statisticalAverageTicketCents: 250_000,
      statisticalP50GrossCents: 2_500_000,
      statisticalDailyVelocityCents: 100_000,
      statisticalRequiredDailyCents: 100_000,
    });

    expect(res.adjusted).toBe(true);
    expect(res.realizedCents).toBe(1_500_000);
    expect(res.ordersCount).toBe(5);
    expect(res.averageTicketCents).toBe(300_000);
    expect(res.percentAchieved).toBe(50);
    expect(res.projectedClosingCents).toBe(3_000_000);
    expect(res.dailyRunRateCents).toBe(150_000);
    expect(res.requiredDailyRunRateCents).toBe(75_000);
    expect(res.status).toBe("on_track");
  });
});
