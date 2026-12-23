import { describe, it, expect } from "vitest";
import {
  quoteCommercialCart,
  resolveItemUnitPriceCents,
  resolveOptionGroupsTotalCents,
  resolveComboSlotsTotalCents,
  resolveSellerPricingAndFlex,
  isScheduleActiveNow,
  assertItemChannelAccess,
  type SellerAllowanceInput,
} from "../commercial-resolution-engine";

describe("commercial-resolution-engine (Zero-Trust SSOT)", () => {
  it("applies 6-level price precedence deterministically in integer cents", () => {
    const now = new Date("2026-12-23T12:00:00Z");

    expect(
      resolveItemUnitPriceCents({
        base_price_cents: 10000,
        variant_price_override_cents: 12000,
        location_price_override_cents: 11500,
        catalog_price_override_cents: 11000,
        promo_price_cents: 8990,
        promo_active: true,
        quantity: 10,
        price_table: {
          id: "t1",
          name: "Atacado",
          code: "atacado",
          adjustment_type: "percentage_discount",
          adjustment_value: 5,
          active: true,
          custom_item_price_cents: 9500,
          tiers: [{ min_quantity: 5, tier_price_cents: 9100 }],
        },
        now,
      }),
    ).toEqual({ unit_price_cents: 8990, source: "promo_campaign" });

    expect(
      resolveItemUnitPriceCents({
        base_price_cents: 10000,
        catalog_price_override_cents: 11000,
        quantity: 6,
        price_table: {
          id: "t1",
          name: "Atacado",
          code: "atacado",
          adjustment_type: "percentage_discount",
          adjustment_value: 10,
          active: true,
          custom_item_price_cents: 9500,
          tiers: [
            { min_quantity: 5, tier_price_cents: 9000 },
            { min_quantity: 10, tier_price_cents: 8200 },
          ],
        },
        now,
      }),
    ).toEqual({ unit_price_cents: 9000, source: "price_table_tier" });

    expect(
      resolveItemUnitPriceCents({
        base_price_cents: 10000,
        catalog_price_override_cents: 10000,
        quantity: 1,
        price_table: {
          id: "t2",
          name: "iFood +18%",
          code: "ifood",
          adjustment_type: "percentage_markup",
          adjustment_value: 18,
          active: true,
        },
        now,
      }),
    ).toEqual({ unit_price_cents: 11800, source: "price_table_rule" });
  });

  it("enforces Decision 2: NEVER overwrites item rules, generates itemized payment tranches (30% downpayment + 12x card)", () => {
    const quote = quoteCommercialCart({
      catalog_id: "cat-1",
      channel_key: "online_store",
      shipping_cents: 0,
      items: [
        {
          line_id: "line-tour",
          product_id: "prod-tour",
          title: "Pacote Cancún",
          item_kind: "service",
          quantity: 1,
          base_price_cents: 100000,
          store_payment_methods: ["pix", "credit_card", "boleto"],
          item_payment_rule: {
            mode: "custom",
            allowed_methods: ["pix", "credit_card"],
            max_installments: 6,
            interest_free_installments: 6,
            downpayment: {
              mode: "percentage_bps",
              value: 3000,
              allowed_methods: ["pix"],
              balance_allowed_methods: ["credit_card", "boleto"],
              balance_due_days: 15,
              label: "Entrada de 30%",
            },
          },
        },
        {
          line_id: "line-bag",
          product_id: "prod-bag",
          title: "Mala de Bordo",
          item_kind: "product",
          variant_id: "var-bag-1",
          quantity: 1,
          base_price_cents: 50000,
          store_payment_methods: ["pix", "credit_card", "boleto"],
          item_payment_rule: {
            mode: "custom",
            allowed_methods: ["credit_card"],
            max_installments: 12,
            interest_free_installments: 10,
          },
        },
      ],
    });

    expect(quote.subtotal_cents).toBe(150000);
    expect(quote.total_cents).toBe(150000);
    expect(quote.downpayment_required_cents).toBe(30000);
    expect(quote.balance_due_cents).toBe(120000);
    expect(quote.payment_tranches).toHaveLength(3);

    const dpTranche = quote.payment_tranches.find((t) => t.tranche_type === "downpayment");
    expect(dpTranche?.amount_cents).toBe(30000);
    expect(dpTranche?.allowed_payment_methods).toEqual(["pix"]);

    const balTranche = quote.payment_tranches.find((t) => t.tranche_type === "balance");
    expect(balTranche?.amount_cents).toBe(70000);
    expect(balTranche?.due_date_days_offset).toBe(15);

    const fullTranche = quote.payment_tranches.find((t) => t.tranche_type === "full");
    expect(fullTranche?.amount_cents).toBe(50000);
    expect(fullTranche?.max_installments).toBe(12);
    expect(fullTranche?.allowed_payment_methods).toEqual(["credit_card"]);
  });

  it("supports unified modifiers with free_selections_limit, highest, average, and BOM supply deduction (Decision 3)", () => {
    const sumWithFree = resolveOptionGroupsTotalCents([
      {
        group_id: "g1",
        group_title: "Adicionais",
        pricing_strategy: "sum",
        free_selections_limit: 2,
        min_selections: 0,
        max_selections: 4,
        is_required: false,
        selected_values: [
          { value_id: "v1", label: "Bacon", price_cents: 500, quantity: 1, supply_id: "sup-bacon", consume_quantity: 2 },
          { value_id: "v2", label: "Queijo", price_cents: 300, quantity: 1 },
          { value_id: "v3", label: "Ovo", price_cents: 200, quantity: 1 },
        ],
      },
    ]);
    expect(sumWithFree.unit_modifiers_cents).toBe(500);
    expect(sumWithFree.supply_deductions).toEqual([{ supply_id: "sup-bacon", qty: 2 }]);

    const halfHalfHighest = resolveOptionGroupsTotalCents([
      {
        group_id: "g2",
        group_title: "Sabores Meio a Meio",
        pricing_strategy: "highest",
        free_selections_limit: 0,
        min_selections: 2,
        max_selections: 2,
        is_required: true,
        selected_values: [
          { value_id: "s1", label: "Mussarela", price_cents: 4500, quantity: 1 },
          { value_id: "s2", label: "Camarão", price_cents: 6900, quantity: 1 },
        ],
      },
    ]);
    expect(halfHalfHighest.unit_modifiers_cents).toBe(6900);

    const halfHalfAvg = resolveOptionGroupsTotalCents([
      {
        group_id: "g3",
        group_title: "Sabores Média",
        pricing_strategy: "average",
        free_selections_limit: 0,
        min_selections: 2,
        max_selections: 2,
        is_required: true,
        selected_values: [
          { value_id: "s1", label: "Calabresa", price_cents: 4000, quantity: 1 },
          { value_id: "s2", label: "Filet", price_cents: 6000, quantity: 1 },
        ],
      },
    ]);
    expect(halfHalfAvg.unit_modifiers_cents).toBe(5000);
  });

  it("validates combo slots and outputs exact variant deductions for inventory", () => {
    const combo = resolveComboSlotsTotalCents([
      {
        slot_id: "slot-drink",
        title: "Escolha sua Bebida",
        pricing_strategy: "delta",
        free_selections_limit: 0,
        min_selections: 1,
        max_selections: 1,
        is_required: true,
        selected_items: [
          {
            component_product_id: "prod-soda",
            component_variant_id: "var-soda-600",
            label: "Coca 600ml (+R$ 4)",
            quantity: 1,
            component_base_price_cents: 1000,
            price_delta_cents: 400,
          },
        ],
      },
    ]);
    expect(combo.unit_combo_cents).toBe(400);
    expect(combo.variant_deductions).toEqual([{ variant_id: "var-soda-600", qty: 1 }]);
  });

  it("blocks internal groups (pdv/garcom/seller) from leaking into public online_store", () => {
    expect(() =>
      assertItemChannelAccess({
        title: "Dose Interna Garçom",
        channelKey: "online_store",
        categoryAllowedChannels: ["pdv", "garcom", "seller"],
      }),
    ).toThrow(/nao esta liberado/i);

    expect(() =>
      assertItemChannelAccess({
        title: "Dose Interna Garçom",
        channelKey: "garcom",
        categoryAllowedChannels: ["pdv", "garcom", "seller"],
      }),
    ).not.toThrow();
  });

  it("enforces Mercos seller allowance (max_discount_bps + flex_balance_cents) (Decision 4)", () => {
    const seller: SellerAllowanceInput = {
      seller_profile_id: "sp-1",
      member_id: "mem-1",
      allowed_catalog_ids: ["cat-b2b"],
      allowed_price_table_ids: ["tbl-b2b"],
      default_price_table_id: "tbl-b2b",
      allowed_channel_keys: ["seller", "proposal_crm"],
      allowed_payment_methods: ["pix", "boleto", "credit_card"],
      max_discount_bps: 500,
      max_markup_bps: 3000,
      allow_price_override: true,
      flex_enabled: true,
      flex_balance_cents: 1000,
      flex_max_negative_cents: 0,
      can_sell_internal_groups: true,
      require_manager_approval_above_limit: true,
    };

    const above = resolveSellerPricingAndFlex({
      table_unit_price_cents: 10000,
      requested_unit_price_cents: 10800,
      quantity: 2,
      seller,
    });
    expect(above.flex_delta_cents).toBe(1600);
    expect(above.requires_manager_approval).toBe(false);

    const within = resolveSellerPricingAndFlex({
      table_unit_price_cents: 10000,
      requested_discount_bps: 500,
      quantity: 1,
      seller,
    });
    expect(within.discount_cents).toBe(500);
    expect(within.flex_delta_cents).toBe(-500);
    expect(within.requires_manager_approval).toBe(false);

    const exceeded = resolveSellerPricingAndFlex({
      table_unit_price_cents: 10000,
      requested_discount_bps: 2000,
      quantity: 1,
      seller,
    });
    expect(exceeded.discount_cents).toBe(2000);
    expect(exceeded.requires_manager_approval).toBe(true);
  });

  it("handles overnight schedule windows cleanly", () => {
    const overnight = { start_time: "18:00", end_time: "02:00", days_of_week: [5, 6] };
    expect(isScheduleActiveNow(overnight, new Date("2026-12-25T22:30:00"))).toBe(true);
    expect(isScheduleActiveNow(overnight, new Date("2026-12-25T14:00:00"))).toBe(false);
  });
});
