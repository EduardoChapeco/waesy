import { describe, it, expect } from "vitest";
import {
  detectDestinationRegulatoryRequirements,
  detectTripRegulatoryRequirements,
  buildRegulatoryPropagationPayload,
  formatDestinationTaxesDisclaimer,
} from "../destination-regulatory-intelligence";

describe("Destination Regulatory & Tax Intelligence Engine", () => {
  it("detects Bonito (MS) mandatory voucher requirements and environmental fees", () => {
    const report = detectDestinationRegulatoryRequirements("Bonito MS com flutuação no Rio da Prata");
    expect(report.matchedDestination).toContain("Bonito");
    expect(report.hasMandatoryFees).toBe(true);
    expect(report.requirements.length).toBeGreaterThanOrEqual(1);

    const voucherReq = report.requirements.find((r) => r.id === "bonito-voucher-unico");
    expect(voucherReq).toBeDefined();
    expect(voucherReq?.category).toBe("voucher_mandatory");
    expect(voucherReq?.severity).toBe("mandatory");
  });

  it("detects Fernando de Noronha TPA and PARNAMAR ICMBio admission with fee estimates", () => {
    const report = detectDestinationRegulatoryRequirements("Fernando de Noronha", 5, 2);
    expect(report.matchedDestination).toContain("Fernando de Noronha");
    expect(report.hasMandatoryFees).toBe(true);

    const tpaReq = report.requirements.find((r) => r.id === "noronha-tpa");
    const parnamarReq = report.requirements.find((r) => r.id === "noronha-parnamar");
    expect(tpaReq).toBeDefined();
    expect(parnamarReq).toBeDefined();

    // 5 days * 2 pax * 9716 cents + 2 pax * 18600 cents
    // (5 * 2 * 9716) = 97160 cents
    // (2 * 18600) = 37200 cents
    // Total = 134360 cents
    expect(report.totalEstimatedFeesCents).toBe(134360);
  });

  it("detects Cancún Visitax, sanitation hotel tax and passport requirements", () => {
    const report = detectDestinationRegulatoryRequirements("Pacote Cancún All Inclusive Resort");
    expect(report.matchedDestination).toContain("Cancún");
    expect(report.hasMandatoryFees).toBe(true);
    expect(report.hasPassportOrVisaAlerts).toBe(true);

    const visitax = report.requirements.find((r) => r.id === "cancun-visitax");
    expect(visitax).toBeDefined();
    expect(visitax?.severity).toBe("mandatory");
  });

  it("detects Chile/Argentina and alerts about CNH invalidity for international Mercosul flights", () => {
    const report = detectDestinationRegulatoryRequirements("Santiago do Chile com Atacama");
    expect(report.matchedDestination).toContain("Chile & Argentina");
    expect(report.hasPassportOrVisaAlerts).toBe(true);

    const rgReq = report.requirements.find((r) => r.id === "mercosul-rg-recent");
    expect(rgReq).toBeDefined();
    expect(rgReq?.actionTip).toContain("CNH não vale");
  });

  it("formats a clean, readable disclaimer text for customer proposals", () => {
    const report = detectDestinationRegulatoryRequirements("Jericoacoara");
    expect(report.disclaimerText).toContain("Preparação da Viagem — Documentação e Taxas Locais:");
    expect(report.disclaimerText).toContain("Taxa de Turismo Sustentável");
  });

  it("gracefully returns empty report for unmonitored or empty destination queries", () => {
    const report = detectDestinationRegulatoryRequirements(null);
    expect(report.matchedDestination).toBeNull();
    expect(report.requirements).toEqual([]);
    expect(report.hasMandatoryFees).toBe(false);

    const genericReport = detectDestinationRegulatoryRequirements("Chapecó SC");
    expect(genericReport.matchedDestination).toBeNull();
    expect(genericReport.requirements).toEqual([]);
  });

  it("detects Brazilian beach fees (Morro de São Paulo TUPA, Bombinhas TPA, Arraial do Cabo)", () => {
    const morro = detectDestinationRegulatoryRequirements("Morro de São Paulo", 4, 2);
    expect(morro.matchedDestination).toContain("Morro de São Paulo");
    expect(morro.totalEstimatedFeesCents).toBe(10000); // 2 pax * R$ 50,00

    const bombinhas = detectDestinationRegulatoryRequirements("Bombinhas SC");
    expect(bombinhas.requirements.some((r) => r.id === "bombinhas-tpa")).toBe(true);

    const arraial = detectDestinationRegulatoryRequirements("Arraial do Cabo", 3, 2);
    expect(arraial.requirements.some((r) => r.id === "arraial-embarque-maritimo")).toBe(true);
    expect(arraial.totalEstimatedFeesCents).toBe(3000);
  });

  it("detects Reino Unido ETA UK separately from Schengen and San Andrés airport Tarjeta + Check-Mig + CIVP", () => {
    const london = detectDestinationRegulatoryRequirements("Londres Inglaterra", 7, 1);
    expect(london.matchedDestination).toContain("Reino Unido");
    expect(london.requirements.some((r) => r.id === "uk-eta")).toBe(true);
    expect(london.requirements.some((r) => r.id === "europe-travel-insurance")).toBe(false);

    const sanAndres = detectDestinationRegulatoryRequirements("San Andrés Colômbia", 5, 2);
    expect(sanAndres.requirements.some((r) => r.id === "colombia-check-mig")).toBe(true);
    expect(sanAndres.requirements.some((r) => r.id === "san-andres-tarjeta-turismo")).toBe(true);
    expect(sanAndres.requirements.some((r) => r.id === "colombia-civp-febre-amarela")).toBe(true);
    expect(sanAndres.totalEstimatedFeesCents).toBe(39000); // 2 pax * R$ 195,00
  });

  it("avoids false positives on short IATA codes inside unrelated words", () => {
    const report = detectDestinationRegulatoryRequirements("Fênix Hotel Centro");
    expect(report.matchedDestination).toBeNull();
  });

  it("detects Cancún destination requirements AND Lima (LIM) TUUA layover fee with scheduled deadlines", () => {
    const report = detectTripRegulatoryRequirements({
      destination: "Cancún",
      flights: [
        {
          origin: "GRU",
          destination: "CUN",
          connection_airports: ["LIM"],
        },
      ],
      stayDays: 7,
      paxCount: 2,
      departureDate: "2027-02-12",
    });

    expect(report.matchedDestination).toContain("Cancún");
    expect(report.matchedLayoverAirports).toContain("LIM");
    expect(report.requirements.some((r) => r.id === "cancun-visitax")).toBe(true);
    const limTuua = report.requirements.find((r) => r.airportIata === "LIM");
    expect(limTuua).toBeDefined();
    expect(limTuua?.sourceContext).toBe("layover");
    expect(limTuua?.title).toContain("TUUA");
    expect(limTuua?.suggestedDeadlineDate).toBe("2027-02-12");

    const visitax = report.requirements.find((r) => r.id === "cancun-visitax");
    expect(visitax?.suggestedDeadlineDate).toBe("2027-02-09"); // 3 days before departure

    const payload = buildRegulatoryPropagationPayload(report, {
      paxCount: 2,
      stayDays: 7,
      departureDate: "2027-02-12",
    });

    expect(payload.extraFees.some((f) => f.id === "reg-fee-cancun-visitax")).toBe(true);
    expect(payload.extraFees.some((f) => f.airport_iata === "LIM")).toBe(true);
    expect(payload.requiredProcedures.some((p) => p.id === "reg-proc-cancun-visitax")).toBe(true);
    expect(payload.checklistItems.some((c) => c.category === "escala" && c.text.includes("LIM"))).toBe(true);
  });

  it("detects minor authorization and foreign passport reciprocity from passenger profiles", () => {
    const report = detectTripRegulatoryRequirements({
      destination: "Cancún",
      departureDate: "2027-02-12",
      passengers: [
        { birth_date: "1990-05-10", nationality: "BR" },
        { birth_date: "2015-08-20", nationality: "AR" },
      ],
    });

    expect(report.requirements.some((r) => r.id === "passenger-minor-authorization")).toBe(true);
    expect(report.requirements.some((r) => r.id === "passenger-foreign-reciprocity")).toBe(true);
  });
});
