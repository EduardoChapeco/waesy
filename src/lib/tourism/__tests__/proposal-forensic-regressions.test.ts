import { describe, expect, it } from "vitest";
import { calculateQuoteTotals } from "@/lib/tourism/pricing";
import { resolveProposalCommercialOffer } from "@/lib/tourism/proposal-payment-calc";
import { sanitizePublicProposalWhenLocked } from "@/lib/tourism/proposal-security";
import { computeSmartPdfPageSlices } from "@/lib/pdf-export";

describe("Proposal & Document Forensic Regressions", () => {
  it("does not double-apply PIX discount when discount_cents > 0 and pix_discount_percent is 0 (calculateQuoteTotals)", () => {
    const totals = calculateQuoteTotals({
      pricing: {
        base_price_cents: 1_000_000,
        discount_cents: 100_000,
        total_price_cents: 900_000,
        installments_options: [],
      },
      pix_discount_percent: 0,
      adults_count: 2,
      children_count: 0,
    } as any);

    expect(totals.total).toBe(9000);
    expect(totals.descontoPixPercentual).toBe(0);
    expect(totals.totalPix).toBe(9000);
  });

  it("applies explicit PIX discount and caps it at 50% (calculateQuoteTotals)", () => {
    const totals = calculateQuoteTotals({
      pricing: {
        base_price_cents: 1_000_000,
        total_price_cents: 1_000_000,
        installments_options: [],
      },
      pix_discount_percent: 75,
      adults_count: 2,
    } as any);

    expect(totals.descontoPixPercentual).toBe(50);
    expect(totals.totalPix).toBe(5000);
  });

  it("does not double-apply PIX discount when discountCents > 0 and pix_discount_percent is 0 (resolveProposalCommercialOffer)", () => {
    const offer = resolveProposalCommercialOffer({
      totalCents: 900_000,
      discountCents: 100_000,
      installmentsOptions: [],
      paymentDisplayConfig: { pix_discount_percent: 0 },
    } as any);

    expect(offer.pixDiscountPercent).toBe(0);
    expect(offer.pixFinalCents).toBe(900_000);
  });

  it("handles extreme values >= R$ 1.250.000,00 without losing precision", () => {
    const totals = calculateQuoteTotals({
      pricing: {
        base_price_cents: 125_000_000,
        total_price_cents: 125_000_000,
        installments_options: [],
      },
      pix_discount_percent: 5,
      adults_count: 2,
    } as any);

    expect(totals.total).toBe(1_250_000);
    expect(totals.totalPix).toBe(1_187_500);
    expect(totals.valorPorPessoa).toBe(625_000);
  });

  it("redacts all extended service arrays, map URLs and web_page when proposal is locked", () => {
    const sanitized = sanitizePublicProposalWhenLocked(
      {
        id: "uuid-1",
        public_token: "tok-123",
        store_id: "store-1",
        client_name: "Maria Silva",
        flights: [{ id: "f1" }],
        hotels: [{ id: "h1" }],
        bus_segments: [{ id: "b1" }],
        cruises: [{ id: "c1" }],
        tickets: [{ id: "t1" }],
        insurances: [{ id: "i1" }],
        car_rentals: [{ id: "cr1" }],
        map_image_url: "https://example.com/map.png",
        captured_map_url: "https://example.com/captured.png",
        web_page: { headline: "Secret" },
      } as any,
      "private",
    );

    expect(sanitized.access_locked).toBe(true);
    expect(sanitized.bus_segments).toEqual([]);
    expect(sanitized.cruises).toEqual([]);
    expect(sanitized.tickets).toEqual([]);
    expect(sanitized.insurances).toEqual([]);
    expect(sanitized.car_rentals).toEqual([]);
    expect(sanitized.map_image_url).toBeNull();
    expect(sanitized.captured_map_url).toBeNull();
    expect(sanitized.web_page).toBeNull();
  });

  it("snaps PDF slices before a block that would otherwise split across pages", () => {
    const slices = computeSmartPdfPageSlices(2400, 1000, [
      { top: 100, bottom: 450 },
      { top: 820, bottom: 1320 },
      { top: 1400, bottom: 1800 },
    ]);

    expect(slices.length).toBe(3);
    expect(slices[0]).toEqual({ startY: 0, endY: 820, height: 820 });
    expect(slices[1]).toEqual({ startY: 820, endY: 1820, height: 1000 });
    expect(slices[2]).toEqual({ startY: 1820, endY: 2400, height: 580 });
  });

  it("returns a single PDF slice when total height fits within one page", () => {
    const slices = computeSmartPdfPageSlices(900, 1123, [{ top: 50, bottom: 400 }]);
    expect(slices).toEqual([{ startY: 0, endY: 900, height: 900 }]);
  });

  it("prioritizes pricing.total_price_cents over partial line-item prices (Maceió real bug)", () => {
    const totals = calculateQuoteTotals({
      pricing: {
        base_price_cents: 518_236,
        boarding_tax_cents: 35_216,
        other_taxes_cents: 0,
        discount_cents: 0,
        total_price_cents: 553_452,
        total_cents: 553_452,
        installments_options: [
          { method: "credit_card", installments_count: 10, installment_value_cents: 55_345 },
        ],
      },
      flights: [{ id: "f1", origin: "XAP", destination: "MCZ", price: 0 }],
      hotels: [{ id: "h1", name: "Acqua Inn", price: 1729 }],
      transfers: [{ id: "t1", name: "Transfer IN+OUT", price: 422.22 }],
      adults_count: 2,
      children_count: 0,
    } as any);

    expect(totals.total).toBeCloseTo(5534.52, 2);
    expect(totals.totalPix).toBeCloseTo(5534.52, 2);
    expect(totals.valorParcelaCartao).toBeCloseTo(553.45, 2);
    expect(totals.valorPorPessoa).toBeCloseTo(2767.26, 2);
  });
});
