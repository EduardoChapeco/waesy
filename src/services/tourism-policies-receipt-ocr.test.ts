import { describe, it, expect } from "vitest";
import { OperatorQuoteExtractionResultSchema } from "./travel-operator-ocr.functions";
import { calculateTripCancellationPenalties } from "@/lib/travel/cancellation-penalty-calculator";
import {
  EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE,
  buildMultiContractorContractMarkdown,
  formatContractCurrency,
} from "@/lib/data/excelencia-tour-49-clauses-template";
import { calculateAnacRights } from "./travel-reaccommodation.functions";
import { extractOperatorQuoteDeterministically } from "@/lib/tourism/quote-ocr-normalizer";

describe("Tourism End-to-End: OCR Policies, Penalty Tiers, Receipt & 49-Clause Contract", () => {
  it("valida schema de cotação com políticas por seção, penalty_tiers e faq_items", () => {
    const parsed = OperatorQuoteExtractionResultSchema.parse({
      destination: "Porto de Galinhas",
      hotel_policies: "Check-in 14:00, Check-out 12:00. Cortesia 1 criança até 3 anos.",
      air_policies: "Tarifa Azul sem bagagem despachada. Direito de arrependimento 24h ANAC.",
      transfer_tour_policies: "Luck Recife regular, 1 mala 23kg.",
      agency_penalty_pct: 30,
      penalty_tiers: [
        {
          label: "Cancelamento gratuito até 30 dias antes",
          scope: "hotel",
          ends_at: "2027-01-17T20:59:59",
          penalty_type: "free",
        },
        {
          label: "Penalidade fixa após 17/01/2027 21:00",
          scope: "hotel",
          starts_at: "2027-01-17T21:00:00",
          penalty_type: "fixed",
          penalty_cents: 124950,
        },
      ],
      faq_items: [
        {
          question: "O que acontece se eu cancelar após a emissão?",
          answer: "Incide multa de 30% da agência + multas dos fornecedores.",
        },
      ],
    });

    expect(parsed.hotel_policies).toContain("Check-in 14:00");
    expect(parsed.penalty_tiers).toHaveLength(2);
    expect(parsed.penalty_tiers?.[1].penalty_cents).toBe(124950);
    expect(parsed.faq_items).toHaveLength(1);
  });

  it("UC-05: compara simulação de cancelamento antes vs depois do deadline do hotel + 30% agência", () => {
    const baseInput = {
      totalPackageCents: 645000, // R$ 6.450,00 (recibo 14092497)
      issuedAt: "2026-05-11T17:27:45Z",
      departureDate: "2027-02-17",
      flights: {
        baseFareCents: 210000,
        boardingTaxesCents: 25033,
        isRefundableFare: false,
        airlineCancellationPenaltyCents: 0,
      },
      hotel: {
        totalHotelCents: 280000,
        freeCancellationUntil: "2027-01-17T21:00:00Z",
        penaltyIfAfterDeadlineCents: 124950,
        isNonRefundableRate: false,
      },
      transfers: {
        totalTransferCents: 129967,
      },
      agencyServiceFeePct: 30,
      operatorRefundFeePct: 15,
    };

    const beforeDeadline = calculateTripCancellationPenalties({
      ...baseInput,
      requestedAt: "2027-01-10T12:00:00Z",
    });
    const afterDeadline = calculateTripCancellationPenalties({
      ...baseInput,
      requestedAt: "2027-01-20T12:00:00Z",
    });

    expect(beforeDeadline.isHotelFreeCancellationActive).toBe(true);
    expect(beforeDeadline.hotelPenaltyCents).toBe(0);
    expect(beforeDeadline.agencyRetainedServiceCents).toBe(193500);

    expect(afterDeadline.isHotelFreeCancellationActive).toBe(false);
    expect(afterDeadline.hotelPenaltyCents).toBe(124950);
    expect(afterDeadline.agencyRetainedServiceCents).toBe(193500);
    expect(afterDeadline.totalPenaltiesAndRetentionsCents).toBeGreaterThan(
      beforeDeadline.totalPenaltiesAndRetentionsCents,
    );
  });

  it("UC-01: gera contrato de 49 cláusulas com 4 contratantes distintos de 7 passageiros e sem duplicação R$ R$", () => {
    expect(EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE.clauses).toHaveLength(49);
    const formatted = formatContractCurrency(2866251);
    expect(formatted).not.toContain("R$ R$");
    expect(formatted).toContain("28.662,51");

    const md = buildMultiContractorContractMarkdown({
      agency_legal_name: "EXCELÊNCIA TOUR VIAGENS E TURISMO LTDA",
      agency_fantasy_name: "EXCELÊNCIA TOUR CHAPECÓ",
      agency_cnpj: "12.345.678/0001-90",
      agency_address: "Rua Exemplo, 100 - Centro",
      agency_city: "Chapecó - SC",
      agency_penalty_pct: 30,
      reservation_id: "FRT-688208",
      operator_name: "FRT Operadora",
      departure_date: "17/02/2027",
      return_date: "24/02/2027",
      services_included: ["Aéreo Ida e Volta", "Resort All Inclusive 7 noites", "Transfer In/Out"],
      contractors: [
        { name: "Rafael Silva", cpf: "111.111.111-11", payment_share_cents: 716563 },
        { name: "Jakson Souza", cpf: "222.222.222-22", payment_share_cents: 716563 },
        { name: "Neusa Pereira", cpf: "333.333.333-33", payment_share_cents: 716563 },
        { name: "Valdir Oliveira", cpf: "444.444.444-44", payment_share_cents: 716562 },
      ],
      passengers: [
        { name: "Passageiro 1" },
        { name: "Passageiro 2" },
        { name: "Passageiro 3" },
        { name: "Passageiro 4" },
        { name: "Passageiro 5" },
        { name: "Passageiro 6" },
        { name: "Passageiro 7" },
      ],
      total_cents: 2866251,
      payment_description: "Entrada + Financiamento dividido entre 4 contratantes",
    });

    expect(md).toContain("Contratante / Pagador 4: Valdir Oliveira");
    expect(md).toContain("| Passageiro 7 |");
    expect(md).toContain("CLÁUSULA 45ª");
    expect(md).toContain("30%");
    expect(md).toContain("CLÁUSULA 49ª");
    expect(md).toContain("CONTRATANTE 4:");
    expect(md).not.toContain("R$ R$");
  });

  it("Subsistema 6: calcula elegibilidade de reembolso integral ANAC 400 em alteração/cancelamento compulsório", () => {
    const cancelledRights = calculateAnacRights("flight_cancelled", 0);
    expect(cancelledRights.reaccommodation_options.full_refund_eligible).toBe(true);
    expect(cancelledRights.reaccommodation_options.competitor_flights).toBe(true);

    const scheduleChangeRights = calculateAnacRights("schedule_change", 1);
    expect(scheduleChangeRights.reaccommodation_options.full_refund_eligible).toBe(true);
  });

  it("extrai deterministicamente tokens GDS Orinter, datas-limite de multa, check-in online, ECA e locação", () => {
    const sampleDoc = `
      CONFIRMAÇÃO DE RESERVA ID:14109636
      Prazo de reserva 08/11/2026 13:36
      Vila Gale Mares Resort - All Inclusive — Não reembolsável
      A partir de 15/06/2027 às 21:00:00 será cobrado BRL 776,10 de penalização.
      Check-in Online: https://reservas.vilagale.com/checkin-online/
      CHANGE_PDE_TRUE_BRL_400_0 - BRL 400.00
      REFUND_PDE_TRUE_PERCENT_90 - PERCENT 90
      SEM BAGAGEM
      Limite de tempo para espera no aeroporto para o transfer in: Média de 40 min. após apresentação.
      Política de Viagem & Hospedagem de Menores: artigo 82 do ECA exige autorização judicial ou firma reconhecida.
      Taxas locais (Resort Fee, Taxa de Turismo ou Taxas Municipais) pagas no balcão.
      Cancelamento com 72 horas de antecedência do horário reservado para retirada - SEM COBRANÇAS TAXAS
    `;

    const extracted = extractOperatorQuoteDeterministically(sampleDoc);
    expect(extracted.booking_emission_deadline).toBe("2026-11-08T13:36:00");
    expect(extracted.online_checkin_url).toBe("https://reservas.vilagale.com/checkin-online/");
    expect(extracted.hotel_policies).toContain("não reembolsável");
    expect(extracted.air_policies).toContain("400,00");
    expect(extracted.air_policies).toContain("90%");
    expect(extracted.air_policies).toContain("sem mala despachada");
    expect(extracted.transfer_tour_policies).toContain("40 min");
    expect(extracted.car_rental_policies).toContain("72h");
    expect(extracted.minor_travel_policy).toContain("ECA");
    expect(extracted.local_hotel_fees).toContain("Resort Fee");
    expect(extracted.penalty_tiers?.some((t) => t.penalty_cents === 77610)).toBe(true);
    expect(extracted.penalty_tiers?.some((t) => t.scope === "flight" && t.penalty_pct === 90)).toBe(true);
  });
});
