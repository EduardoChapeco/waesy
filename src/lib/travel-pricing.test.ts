import { describe, expect, it } from "vitest";
import {
  calculateInternalProposalPricing,
  calculateNormalizedPricing,
  convertInternalPricingMode,
  detectApiOfferPricingMode,
  distributeOverAndDiscountsToItems,
  resolveSupplierChannelMarkup,
} from "./travel-pricing";
import { calculateTravelSaleCommissionBreakdown } from "./travel/commission-engine";

describe("calculateNormalizedPricing", () => {
  it("aplica 10% quando o markup não é informado", () => {
    expect(calculateNormalizedPricing({ netAmountCents: 10000 }).selling_total_cents).toBe(11000);
  });

  it("preserva markup zero como regra financeira válida", () => {
    expect(
      calculateNormalizedPricing({
        netAmountCents: 10000,
        agencyMarkupPercent: 0,
        taxAmountCents: 1000,
        agencyFixedFeeCents: 500,
      }).selling_total_cents,
    ).toBe(11500);
  });

  it("normaliza taxas negativas sem reduzir o total", () => {
    const pricing = calculateNormalizedPricing({
      netAmountCents: 10000,
      taxAmountCents: -100,
      supplierFeeCents: -200,
      agencyMarkupPercent: 0,
      agencyFixedFeeCents: -300,
    });

    expect(pricing.tax_amount_cents).toBe(0);
    expect(pricing.supplier_fee_cents).toBe(0);
    expect(pricing.service_fee_cents).toBe(0);
    expect(pricing.selling_total_cents).toBe(10000);
  });
});

describe("detectApiOfferPricingMode & gross_plus_over", () => {
  it("detecta automaticamente tarifa gross quando API informa commissionPercent > 0 sem duplicar markup", () => {
    const detected = detectApiOfferPricingMode({
      grossTotalCents: 550000,
      taxesCents: 50000,
      commissionPercent: 10,
      channel: "agency",
      supplierPolicy: {
        agency_markup_percent: 14,
        fare_pricing_mode: "net",
      },
    });

    expect(detected.pricingSource).toBe("api_gross");
    expect(detected.farePricingMode).toBe("gross");
    expect(detected.effectiveMarkupPercent).toBe(0);
    expect(detected.embeddedCommissionCents).toBe(50000);

    const pricing = calculateNormalizedPricing({
      netAmountCents: detected.netAmountCents,
      taxAmountCents: 50000,
      agencyMarkupPercent: detected.effectiveMarkupPercent,
      farePricingMode: detected.farePricingMode,
    });
    expect(pricing.selling_total_cents).toBe(550000);
  });

  it("mantém markup do canal quando API não envia comissão e fornecedor está em net", () => {
    const detected = detectApiOfferPricingMode({
      grossTotalCents: 100000,
      taxesCents: 10000,
      commissionPercent: 0,
      channel: "agency",
      supplierPolicy: {
        agency_markup_percent: 14,
        fare_pricing_mode: "net",
      },
    });

    expect(detected.pricingSource).toBe("api_net");
    expect(detected.farePricingMode).toBe("net");
    expect(detected.effectiveMarkupPercent).toBe(14);
  });

  it("suporta regime híbrido gross_plus_over preservando comissão e somando Over", () => {
    const res = resolveSupplierChannelMarkup({
      channel: "agency",
      supplier: {
        fare_pricing_mode: "gross_plus_over",
        over_markup_percent: 4,
      },
    });
    expect(res.farePricingMode).toBe("gross_plus_over");
    expect(res.effectiveMarkupPercent).toBe(4);
  });
});

describe("calculateInternalProposalPricing & commission-engine discounts", () => {
  it("não reduz margem da agência em desconto subsidiado pela operadora e abate quando bancado pela agência", () => {
    const calc = calculateInternalProposalPricing({
      pricingSource: "api_gross",
      farePricingMode: "gross",
      operatorTablePriceCents: 1000000,
      supplierNetCents: 880000,
      taxesAndFeesCents: 0,
      embeddedCommissionPct: 12,
      agencyMarkupOverPct: 0,
      agencyServiceFeeCents: 0,
      discounts: [
        {
          id: "d1",
          label: "PIX Operadora",
          funding_source: "supplier_pix",
          discount_type: "fixed_cents",
          value: 20000,
          computed_cents: 20000,
        },
        {
          id: "d2",
          label: "Desconto Agência",
          funding_source: "agency_funded",
          discount_type: "fixed_cents",
          value: 50000,
          computed_cents: 50000,
          reason: "Cobrir concorrência",
        },
      ],
      actorRole: "consultant",
    });

    expect(calc.total_discount_cents).toBe(70000);
    expect(calc.supplier_funded_discount_cents).toBe(20000);
    expect(calc.agency_funded_discount_cents).toBe(50000);
    expect(calc.final_selling_price_cents).toBe(930000);
    expect(calc.net_agency_margin_cents).toBe(70000);
    expect(calc.policy_status).toBe("requires_manager_approval");
  });

  it("propaga descontos abaixo da tabela no commission-engine sem mascarar operatorTablePriceCents", () => {
    const breakdown = calculateTravelSaleCommissionBreakdown({
      grossSaleCents: 93000,
      operatorTablePriceCents: 100000,
      taxesAndFeesCents: 0,
      baseCommissionPct: 12,
      supplierFundedDiscountCents: 2000,
      agencyFundedDiscountCents: 3000,
      agentFundedDiscountCents: 2000,
      agentProfile: {
        agentId: "a1",
        agentName: "Consultor",
        goalEvaluationBasis: "gross_sale",
        commissionCalculationBasis: "net_sale_plus_over",
        baseCommissionPct: 5,
        defaultOverCommissionPct: 30,
        tiers: [],
      },
    });

    expect(breakdown.operatorTablePriceCents).toBe(100000);
    expect(breakdown.discountFromTableCents).toBe(7000);
    expect(breakdown.baseCommissionGrossCents).toBe(12000);
    expect(breakdown.agencyRevenueCents).toBe(9000);
    expect(breakdown.agentCommissionTotalCents).toBe(3000);
  });

  it("regressão R$ 5.052,98 -> R$ 310,90: preserva base líquida ao trocar de gross para net", () => {
    const initialGross = calculateInternalProposalPricing({
      pricingSource: "manual_gross",
      farePricingMode: "gross",
      operatorTablePriceCents: 505298,
      supplierNetCents: 0,
      taxesAndFeesCents: 31080,
      embeddedCommissionPct: 14,
      agencyMarkupOverPct: 0,
      agencyServiceFeeCents: 0,
      discounts: [],
    });
    expect(initialGross.final_selling_price_cents).toBe(505298);
    expect(initialGross.supplier_net_cents).toBe(407827);

    const switchedToNet = convertInternalPricingMode({
      current: initialGross,
      nextMode: "net",
    });
    expect(switchedToNet.fare_pricing_mode).toBe("net");
    expect(switchedToNet.supplier_net_cents).toBe(407827);
    expect(switchedToNet.embedded_commission_pct).toBe(0);
    expect(switchedToNet.final_selling_price_cents).toBeGreaterThanOrEqual(505250);
    expect(switchedToNet.final_selling_price_cents).toBeLessThanOrEqual(505350);
  });

  it("dilui Over/RAV proporcionalmente ou em item específico sem perder centavos", () => {
    const proportional = distributeOverAndDiscountsToItems({
      flightsCents: 200000,
      hotelsCents: 200000,
      groundCents: 100000,
      taxesCents: 31080,
      overCents: 50000,
      serviceFeeCents: 10000,
      totalDiscountCents: 0,
      target: "proportional",
      showItemizedPrices: true,
    });
    expect(proportional.total_client_cents).toBe(591080);
    expect(
      proportional.flights_cents +
        proportional.hotels_cents +
        proportional.ground_cents +
        proportional.taxes_cents,
    ).toBe(591080);

    const inFlights = distributeOverAndDiscountsToItems({
      flightsCents: 200000,
      hotelsCents: 200000,
      groundCents: 100000,
      taxesCents: 31080,
      overCents: 50000,
      serviceFeeCents: 0,
      totalDiscountCents: 0,
      target: "flights",
      showItemizedPrices: true,
    });
    expect(inFlights.flights_cents).toBe(250000);
    expect(inFlights.hotels_cents).toBe(200000);
    expect(inFlights.total_client_cents).toBe(581080);
  });
});
