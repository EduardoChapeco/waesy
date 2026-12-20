import { describe, expect, it } from "vitest";
import {
  computeGiftCampaignInvestmentCents,
  evaluateGiftCampaigns,
  validateGiftSelectionForTier,
  type GiftCampaignInput,
} from "@/lib/gifts/gift-eligibility-engine";

const mala = {
  id: "gift-mala",
  sku: "MALA-01",
  name: "Mala de Bordo",
  unit_cost_cents: 18_000,
  stock_available: 10,
  stock_reserved: 2,
  is_active: true,
};
const capa = {
  id: "gift-capa",
  sku: "CAPA-01",
  name: "Kit 2 Capas de Mala",
  unit_cost_cents: 5_000,
  stock_available: 20,
  stock_reserved: 0,
  is_active: true,
};
const bolsa = {
  id: "gift-bolsa",
  sku: "BOLSA-01",
  name: "Bolsa de Viagem",
  unit_cost_cents: 4_500,
  stock_available: 15,
  stock_reserved: 0,
  is_active: true,
};

const travelPromoCampaign: GiftCampaignInput = {
  id: "camp-1",
  store_id: "store-1",
  name: "Promo Viagem Premiada",
  is_active: true,
  value_basis: "net",
  stackable: false,
  budget_cap_cents: 500_000,
  spent_cost_cents: 0,
  tiers: [
    {
      id: "tier-gold",
      campaign_id: "camp-1",
      label: "Acima de R$ 10.000",
      min_amount_cents: 1_000_000,
      max_amount_cents: null,
      selection_mode: "auto",
      max_choices: 1,
      items: [{ id: "ti-1", tier_id: "tier-gold", gift_item_id: mala.id, quantity: 1, is_default: true, gift_item: mala }],
    },
    {
      id: "tier-silver",
      campaign_id: "camp-1",
      label: "De R$ 6.000 a R$ 9.999,99",
      min_amount_cents: 600_000,
      max_amount_cents: 999_999,
      selection_mode: "choose_one",
      max_choices: 1,
      items: [
        { id: "ti-2", tier_id: "tier-silver", gift_item_id: capa.id, quantity: 2, is_default: true, gift_item: capa },
        { id: "ti-3", tier_id: "tier-silver", gift_item_id: bolsa.id, quantity: 1, is_default: false, gift_item: bolsa },
      ],
    },
    {
      id: "tier-bronze",
      campaign_id: "camp-1",
      label: "Abaixo de R$ 6.000",
      min_amount_cents: 0,
      max_amount_cents: 599_999,
      selection_mode: "auto",
      max_choices: 1,
      items: [{ id: "ti-4", tier_id: "tier-bronze", gift_item_id: bolsa.id, quantity: 1, is_default: true, gift_item: bolsa }],
    },
  ],
};

describe("Gift Campaigns Tiered Engine (Anti-Fraud & DRE)", () => {
  it("grants Mala automatically for trips >= R$ 10.000", () => {
    const res = evaluateGiftCampaigns([travelPromoCampaign], {
      grossAmountCents: 1_200_000,
      netAmountCents: 1_050_000,
    });
    expect(res.eligible_tiers).toHaveLength(1);
    expect(res.eligible_tiers[0].tier_id).toBe("tier-gold");
    expect(res.eligible_tiers[0].requires_customer_choice).toBe(false);
    expect(res.eligible_tiers[0].auto_granted_items[0].gift_item_id).toBe("gift-mala");
    expect(res.next_tier_hint).toBeNull();
  });

  it("offers choice between 2 capas or bolsa for trips between R$ 6.000 and R$ 9.999,99", () => {
    const res = evaluateGiftCampaigns([travelPromoCampaign], {
      grossAmountCents: 800_000,
      netAmountCents: 800_000,
    });
    expect(res.eligible_tiers).toHaveLength(1);
    expect(res.eligible_tiers[0].tier_id).toBe("tier-silver");
    expect(res.eligible_tiers[0].requires_customer_choice).toBe(true);
    expect(res.next_tier_hint?.missing_cents).toBe(200_000);
  });

  it("blocks customer from stealing Mala when eligible only for Silver tier", () => {
    const res = evaluateGiftCampaigns([travelPromoCampaign], {
      grossAmountCents: 750_000,
      netAmountCents: 750_000,
    });
    const attempt = validateGiftSelectionForTier(res.eligible_tiers[0], [mala.id]);
    expect(attempt.ok).toBe(false);
  });

  it("blocks selecting more than 1 choice on choose_one tier", () => {
    const res = evaluateGiftCampaigns([travelPromoCampaign], {
      grossAmountCents: 750_000,
      netAmountCents: 750_000,
    });
    const attempt = validateGiftSelectionForTier(res.eligible_tiers[0], [capa.id, bolsa.id]);
    expect(attempt.ok).toBe(false);
  });

  it("grants only Bolsa automatically for trips below R$ 6.000", () => {
    const res = evaluateGiftCampaigns([travelPromoCampaign], {
      grossAmountCents: 400_000,
      netAmountCents: 400_000,
    });
    expect(res.eligible_tiers).toHaveLength(1);
    expect(res.eligible_tiers[0].tier_id).toBe("tier-bronze");
    expect(res.eligible_tiers[0].requires_customer_choice).toBe(false);
    expect(res.eligible_tiers[0].auto_granted_items[0].gift_item_id).toBe("gift-bolsa");
  });

  it("computes committed vs realized DRE cost correctly ignoring cancelled allocations", () => {
    const totals = computeGiftCampaignInvestmentCents([
      { unit_cost_snapshot_cents: 18_000, quantity: 1, shipping_cost_cents: 2_500, status: "delivered" },
      { unit_cost_snapshot_cents: 4_500, quantity: 1, shipping_cost_cents: 0, status: "reserved" },
      { unit_cost_snapshot_cents: 18_000, quantity: 1, shipping_cost_cents: 2_000, status: "cancelled" },
    ]);
    expect(totals.realized_dre_cost_cents).toBe(20_500);
    expect(totals.committed_cost_cents).toBe(25_000);
    expect(totals.shipping_total_cents).toBe(2_500);
  });
});
