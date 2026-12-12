import { describe, it, expect } from "vitest";
import {
  auditProposalConsistency,
  buildProposalWhatsappMessage,
  formatBrDateRange,
  resolveBlackGiftByRoomCents,
} from "../proposal-whatsapp-message";
import type { TravelProposalDTO } from "@/services/travel-proposal.functions";

function makeBaseProposal(overrides: Partial<TravelProposalDTO> = {}): TravelProposalDTO {
  return {
    id: "prop-1",
    agency_name: "Excelência Tour",
    quote_id: "q-1",
    public_token: "prop_15e80057766d4498bd2892fe80d65dd9",
    title: "Porto Seguro",
    client_name: "Ana Paula",
    client_whatsapp: "49999999999",
    adults_count: 2,
    children_count: 0,
    canvas_format: "a4-portrait",
    template_theme: "editorial",
    destination_city: "Porto Seguro",
    travel_start_date: "2027-01-15",
    travel_end_date: "2027-01-20",
    flights: [
      {
        type: "outbound",
        airline_name: "LATAM",
        origin_iata: "XAP",
        destination_iata: "BPS",
        departure_date: "2027-01-15",
        departure_time: "13:05",
        arrival_time: "18:45",
      },
      {
        type: "return",
        airline_name: "LATAM",
        origin_iata: "BPS",
        destination_iata: "XAP",
        departure_date: "2027-01-20",
        departure_time: "09:55",
        arrival_time: "17:00",
      },
    ],
    hotels: [
      {
        hotel_name: "Pousada Aldeia Portuguesa",
        board_basis: "Café da manhã",
        check_in: "2027-01-15",
        check_out: "2027-01-20",
        nights_count: 5,
      },
    ],
    itinerary: [
      { day_number: 1, title: "Chegada em Porto Seguro", description: "Check-in e tarde livre" },
      { day_number: 2, title: "Praia de Taperapuã", description: "Dia livre na praia" },
    ],
    transfers: [{ type: "Ida e Volta", vehicle: "Privativo" }],
    tours: [],
    rooms: [{ id: "r1", roomNumber: 1, adults: 2, children: 0, childrenAges: [] }],
    includes: ["Aéreo", "Hospedagem"],
    excludes: [],
    pricing: {
      currency: "BRL",
      base_price_cents: 653720,
      boarding_tax_cents: 0,
      other_taxes_cents: 0,
      discount_cents: 0,
      total_price_cents: 653720,
      price_per_person_cents: 326860,
      installments_max: 10,
      installment_value_cents: 32686,
      installments_options: [],
    },
    status: "draft",
    created_at: "2026-11-30T10:00:00Z",
    updated_at: "2026-11-30T10:00:00Z",
    ...overrides,
  };
}

describe("proposal-whatsapp-message", () => {
  it("formats Brazilian date ranges with nights count", () => {
    expect(formatBrDateRange("2027-01-15", "2027-01-20")).toEqual({
      label: "15 a 20/01/2027",
      nights: 5,
    });
    expect(formatBrDateRange("2027-01-30", "2027-02-04")).toEqual({
      label: "30/01/2027 a 04/02/2027",
      nights: 5,
    });
  });

  it("resolves Black campaign gifts by room value tier", () => {
    expect(resolveBlackGiftByRoomCents(653720)).toBe("bolsa de viagem");
    expect(resolveBlackGiftByRoomCents(700000)).toBe("2 capas de mala");
    expect(resolveBlackGiftByRoomCents(999999)).toBe("2 capas de mala");
    expect(resolveBlackGiftByRoomCents(1000000)).toBe("mala de bordo");
  });

  it("shows per-person pricing for adult-only proposals and applies Black 16x/15x + gift", () => {
    const res = buildProposalWhatsappMessage(makeBaseProposal(), {
      format: "padrao",
      stage: "primeiro_contato",
      profile: "consultivo",
      campaignMode: "black",
      includeBlackGift: true,
      includeLink: true,
      publicUrl: "https://waesy.com.br/proposta/prop_15e80057766d4498bd2892fe80d65dd9",
    });

    expect(res.pricingScopeLabel).toContain("Por pessoa");
    expect(res.message).toContain("3.268,60");
    expect(res.message).toContain("16x de R$");
    expect(res.message).toContain("204,29");
    expect(res.message).toContain("15x de R$");
    expect(res.message).toContain("217,91");
    expect(res.message).toContain("bolsa de viagem");
    expect(res.message).toContain("https://waesy.com.br/proposta/prop_15e80057766d4498bd2892fe80d65dd9");
    expect(res.internalAlerts).toHaveLength(0);
  });

  it("shows total family pricing when children are present and never invents Black terms when outside Black", () => {
    const familyProposal = makeBaseProposal({
      adults_count: 2,
      children_count: 1,
      pricing: {
        currency: "BRL",
        base_price_cents: 850000,
        boarding_tax_cents: 0,
        other_taxes_cents: 0,
        discount_cents: 0,
        total_price_cents: 850000,
        installments_max: 10,
        installment_value_cents: 85000,
        installments_options: [],
      },
    });

    const res = buildProposalWhatsappMessage(familyProposal, {
      format: "curto",
      stage: "ja_interessado",
      profile: "familia",
      campaignMode: "none",
      includeLink: true,
      publicUrl: "https://waesy.com.br/proposta/prop_fam",
    });

    expect(res.pricingScopeLabel).toContain("Total da família");
    expect(res.message).toContain("8.500,00");
    expect(res.message).toContain("10x de");
    expect(res.message).not.toContain("16x");
    expect(res.message).not.toContain("bolsa de viagem");
  });

  it("generates comparative, day-by-day, ultrashort and promo group formats", () => {
    const multiHotel = makeBaseProposal({
      hotels: [
        { hotel_name: "Hotel Praia Mar", board_basis: "Café da manhã", nights_count: 3 },
        { hotel_name: "Pousada Matusa", board_basis: "Café da manhã", nights_count: 2 },
      ],
    });

    const comp = buildProposalWhatsappMessage(multiHotel, {
      format: "comparativo",
      stage: "comparacao",
      profile: "analitico",
      campaignMode: "none",
    });
    expect(comp.message).toContain("Opção 1: Hotel Praia Mar");
    expect(comp.message).toContain("Opção 2: Pousada Matusa");

    const dayByDay = buildProposalWhatsappMessage(multiHotel, {
      format: "dia_a_dia",
      stage: "primeiro_contato",
      profile: "consultivo",
      campaignMode: "none",
    });
    expect(dayByDay.message).toContain("Dia 1:");
    expect(dayByDay.message).toContain("Chegada em Porto Seguro");

    const group = buildProposalWhatsappMessage(multiHotel, {
      format: "grupo_promocional",
      stage: "primeiro_contato",
      profile: "consultivo",
      campaignMode: "black",
    });
    expect(group.message).not.toContain("Ana Paula");
    expect(group.message).toContain("OPORTUNIDADE BLACK");
  });

  it("audits flight/hotel date mismatches into internalAlerts without polluting client message", () => {
    const mismatched = makeBaseProposal({
      flights: [
        {
          type: "outbound",
          origin_iata: "XAP",
          destination_iata: "BPS",
          departure_date: "2027-01-16",
          departure_time: "13:05",
          arrival_time: "18:45",
        },
      ],
    });

    const alerts = auditProposalConsistency(mismatched);
    expect(alerts.some((a) => a.includes("diverge do início da viagem"))).toBe(true);
  });
});
