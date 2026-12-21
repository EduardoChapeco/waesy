import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  allocateTotalCentsAcrossAdults,
  calculateMultiRoomQuoteBreakdown,
  type OperatorPaymentCampaignRule,
} from "@/services/travel-ecosystem-engines.functions";
import { hasMeaningfulOperatorQuoteData } from "@/services/travel-operator-ocr.functions";

const REG_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/shared/ProposalRegulatoryNoticesSection.tsx",
);
const WORKSPACE_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/unified-proposal-workspace.tsx",
);

const DEFAULT_CAMPAIGN: OperatorPaymentCampaignRule = {
  operatorSlug: "test",
  operatorDisplayName: "Teste",
  maxBoletoInstallments: 10,
  boletoMinDownpaymentPct: 0,
  maxCardInstallments: 10,
  pixCashDiscountPct: 0,
};

describe("CRM OCR parcial, centavos exatos (R$ 11.965,76 / 5) e defaults/city tax", () => {
  const regSource = fs.readFileSync(REG_FILE, "utf8");
  const workspaceSource = fs.readFileSync(WORKSPACE_FILE, "utf8");

  it("OCR aceita orçamento parcial só com ingressos ou passeios (sem voo/hotel) e rejeita vazio", () => {
    expect(
      hasMeaningfulOperatorQuoteData({
        destination: "Destino a definir",
        gross_price_cents: 0,
        flights: [],
        hotels: [],
        transfers: [],
        tickets: [{ name: "Parque Temático Sintético" }],
      }),
    ).toBe(true);

    expect(
      hasMeaningfulOperatorQuoteData({
        destination: "Destino a definir",
        gross_price_cents: 0,
        flights: [],
        hotels: [],
        transfers: [],
        tours: [{ title: "City Tour Sintético" }],
      }),
    ).toBe(true);

    expect(
      hasMeaningfulOperatorQuoteData({
        destination: "Destino a definir",
        gross_price_cents: 0,
        flights: [],
        hotels: [],
        transfers: [],
        tours: [],
        tickets: [],
      }),
    ).toBe(false);
  });

  it("preserva centavos exatos no rateio de R$ 11.965,76 para 5 adultos e casos limites", () => {
    // Reproduz perda histórica quando usa apenas Math.round(total / adults):
    const rounded = Math.round(1196576 / 5);
    expect(rounded * 5).toBe(1196575);

    const alloc = allocateTotalCentsAcrossAdults(1196576, 5);
    expect(alloc.baseAdultPriceCents).toBe(239315);
    expect(alloc.remainderCents).toBe(1);
    expect(alloc.exactAdultsTotalCents).toBe(1196576);

    const fixed = calculateMultiRoomQuoteBreakdown(
      [
        {
          roomNumber: 1,
          roomLabel: "Quarto 1",
          roomCategory: "Grupo",
          mealPlan: "Sem refeição",
          adultsCount: 5,
          childrenCount: 0,
          childrenAges: [],
          baseAdultPriceCents: alloc.baseAdultPriceCents,
          exactAdultsTotalCents: alloc.exactAdultsTotalCents,
          baseChildPriceCents: 0,
          addons: [],
        },
      ],
      DEFAULT_CAMPAIGN,
    );
    expect(fixed.grandTotalCents).toBe(1196576);

    // Casos limites: dízima, 1 centavo, zero e 1 adulto
    expect(allocateTotalCentsAcrossAdults(10000, 3)).toEqual({
      baseAdultPriceCents: 3333,
      exactAdultsTotalCents: 10000,
      remainderCents: 1,
    });
    expect(allocateTotalCentsAcrossAdults(1, 2)).toEqual({
      baseAdultPriceCents: 0,
      exactAdultsTotalCents: 1,
      remainderCents: 1,
    });
    expect(allocateTotalCentsAcrossAdults(0, 5)).toEqual({
      baseAdultPriceCents: 0,
      exactAdultsTotalCents: 0,
      remainderCents: 0,
    });
    expect(allocateTotalCentsAcrossAdults(1196576, 1)).toEqual({
      baseAdultPriceCents: 1196576,
      exactAdultsTotalCents: 1196576,
      remainderCents: 0,
    });
  });

  it("oculta city tax / hotel_checkin quando hasLodging={false} em propostas só de ingressos/passeios", () => {
    expect(regSource).toContain("hasLodging?: boolean;");
    expect(regSource).toContain('req.paymentTiming !== "hotel_checkin"');
    expect(workspaceSource).toContain("hasLodging={proposalHotels.length > 0 || Boolean(bundleOptions[0]?.hotelName?.trim())}");
  });
});
