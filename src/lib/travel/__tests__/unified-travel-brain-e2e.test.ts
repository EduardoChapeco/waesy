import { describe, it, expect, vi } from "vitest";
import {
  buildRegulatoryPropagationPayload,
  buildUnifiedTripIntelligence,
} from "../destination-regulatory-intelligence";
import { buildProposalWhatsappMessage } from "@/lib/tourism/proposal-whatsapp-message";
import { processUpcomingRegulatoryDeadlinesTick } from "@/services/travel-regulatory-reminders.server";

describe("Unified Travel Brain E2E", () => {
  it("builds unified intelligence with Cancún + Lima layover + minor + courtesy override + contract clause", () => {
    const unified = buildUnifiedTripIntelligence({
      destination: "Cancún",
      flights: [
        {
          origin_iata: "GRU",
          destination_iata: "CUN",
          connection_airports: ["LIM"],
        },
      ],
      hotels: [
        {
          id: "h-1",
          name: "Grand Oasis Cancún",
          free_cancellation_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          total_cents: 500000,
        },
      ],
      departureDate: "2027-02-12",
      returnDate: "2027-02-19",
      passengers: [{ birth_date: "2015-05-10", nationality: "BR" }],
      overrides: {
        "cancun-visitax": { courtesyByAgency: true },
      },
      customNote: "Equipe auxilia no E-Ticket antes do embarque.",
    });

    const visitax = unified.requirements.find((r) => r.id === "cancun-visitax");
    expect(visitax?.courtesyByAgency).toBe(true);
    expect(visitax?.approximateEstimateText).toContain("Cortesia");
    expect(unified.requirements.some((r) => r.airportIata === "LIM")).toBe(true);
    expect(unified.requirements.some((r) => r.id === "passenger-minor-authorization")).toBe(true);
    expect(unified.hotelDeadlineAlerts.length).toBe(1);
    expect(unified.whatsappSummary).toContain("Escala LIM");
    expect(unified.contractClauseText).toContain("CONTRATANTE declara ciência prévia");

    const payload = buildRegulatoryPropagationPayload(unified.report, {
      paxCount: 2,
      stayDays: 7,
      departureDate: "2027-02-12",
      overrides: { "cancun-visitax": { courtesyByAgency: true } },
    });

    const feeVisitax = payload.extraFees.find((f) => f.id === "reg-fee-cancun-visitax");
    expect(feeVisitax?.payer).toBe("agency");
    expect(feeVisitax?.status).toBe("paid");
  });

  it("includes regulatory summary in WhatsApp proposal message unless hidden", () => {
    const baseProposal: any = {
      id: "prop-1",
      title: "Cancún Especial",
      destination: "Cancún",
      adults_count: 2,
      children_count: 0,
      travel_start_date: "2027-02-12",
      travel_end_date: "2027-02-19",
      flights: [{ origin_iata: "GRU", destination_iata: "CUN", connection_airports: ["LIM"] }],
      hotels: [{ name: "Resort Cancún", meal_plan: "All Inclusive" }],
      pricing: { total_price_cents: 1200000, currency: "BRL" },
      includes: ["Passagem aérea", "Hotel All Inclusive"],
    };

    const resVisible = buildProposalWhatsappMessage(baseProposal, {
      format: "padrao",
      stage: "primeiro_contato",
      profile: "consultivo",
      campaignMode: "none",
    });
    expect(resVisible.message).toContain("Documentos, Vistos e Taxas Locais");
    expect(resVisible.message).toContain("TUUA");

    const resHidden = buildProposalWhatsappMessage(
      { ...baseProposal, custom_fields: { hide_regulatory_notices: true } },
      {
        format: "padrao",
        stage: "primeiro_contato",
        profile: "consultivo",
        campaignMode: "none",
      },
    );
    expect(resHidden.message).not.toContain("Documentos, Vistos e Taxas Locais");
  });

  it("runs regulatory deadline reminder tick idempotently using last_reminded_at", async () => {
    const now = new Date("2027-02-10T10:00:00Z");
    const updateCalls: any[] = [];
    const tripRow = {
      id: "trip-1",
      store_id: "store-1",
      trip_number: "TRIP-001",
      client_name: "Maria",
      travel_start_date: "2027-02-12",
      status: "confirmed",
      portal_content: {
        extra_fees: [
          { id: "reg-fee-cancun-visitax", title: "Visitax", due_date: "2027-02-11", status: "pending" },
        ],
        required_procedures: [],
      },
    };

    const makeMockDb = (rows: any[]) => ({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
        update: vi.fn((patch: any) => {
          updateCalls.push(patch);
          return {
            eq: vi.fn().mockReturnThis(),
          };
        }),
      }),
    });

    const first = await processUpcomingRegulatoryDeadlinesTick(makeMockDb([tripRow]), { now });
    expect(first.remindersTriggered).toBe(1);
    expect(first.itemsMarked).toBe(1);
    expect(updateCalls.length).toBe(1);

    // Second run on the same day with updated portal_content must not trigger again
    const updatedRow = { ...tripRow, portal_content: updateCalls[0].portal_content };
    const second = await processUpcomingRegulatoryDeadlinesTick(makeMockDb([updatedRow]), { now });
    expect(second.remindersTriggered).toBe(0);
    expect(second.itemsMarked).toBe(0);
  });
});
