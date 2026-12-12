import { describe, it, expect } from "vitest";
import { buildUnifiedDomainIntelligence } from "../domain-intelligence-engine";

describe("Unified Multi-Niche Domain Intelligence Engine (SSOT)", () => {
  it("delegates tourism to buildUnifiedTripIntelligence with layover, minor and courtesy override", () => {
    const res = buildUnifiedDomainIntelligence({
      nicheId: "tourism",
      destination: "Cancún",
      flights: [{ origin_iata: "GRU", destination_iata: "CUN", connection_airports: ["LIM"] }],
      referenceDate: "2027-02-12",
      paxCount: 2,
      hasMinor: true,
      overrides: { "cancun-visitax": { courtesyByAgency: true } },
    });

    expect(res.nicheId).toBe("tourism");
    expect(res.obligations.some((o) => o.contextTag === "Escala LIM")).toBe(true);
    expect(res.obligations.some((o) => o.id === "passenger-minor-authorization")).toBe(true);
    const visitax = res.obligations.find((o) => o.id === "cancun-visitax");
    expect(visitax?.courtesyByAgency).toBe(true);
    expect(visitax?.isExternalCost).toBe(false);
    expect(res.portalPayload.extraFees.some((f) => f.id === "reg-fee-cancun-visitax" && f.payer === "agency" && f.status === "paid")).toBe(true);
  });

  it("handles real_estate external ITBI/cartório fees separated from package/commission", () => {
    const res = buildUnifiedDomainIntelligence({
      nicheId: "real_estate",
      referenceDate: "2027-03-20",
    });

    expect(res.obligations.some((o) => o.id === "re-itbi-escritura" && o.isExternalCost)).toBe(true);
    expect(res.obligations.some((o) => o.id === "re-vistoria")).toBe(true);
    expect(res.contractClauseText).toContain("ITBI");
    expect(res.portalPayload.extraFees.length).toBeGreaterThanOrEqual(1);
  });

  it("handles automotive DETRAN transfer fees and 30-day legal deadline", () => {
    const res = buildUnifiedDomainIntelligence({
      nicheId: "automotive",
      referenceDate: "2027-03-10",
    });

    expect(res.obligations.some((o) => o.id === "auto-detran-transfer" && o.isExternalCost)).toBe(true);
    expect(res.obligations.some((o) => o.id === "auto-comunicacao-venda")).toBe(true);
    expect(res.whatsappSummary).toContain("DETRAN");
  });

  it("handles healthcare anamnesis, allergies/PCD and minor guardian consent", () => {
    const res = buildUnifiedDomainIntelligence({
      nicheId: "healthcare",
      referenceDate: "2027-04-05",
      hasMinor: true,
      hasAllergiesOrPcd: true,
      anamnesisNotes: "Alergia a dipirona",
    });

    expect(res.obligations.some((o) => o.id === "health-consent")).toBe(true);
    expect(res.obligations.some((o) => o.id === "niche-minor-guardian")).toBe(true);
    expect(res.obligations.some((o) => o.id === "niche-anamnesis-alert" && o.summary.includes("dipirona"))).toBe(true);
  });

  it("handles law_firm, accounting, events and services cleanly", () => {
    const law = buildUnifiedDomainIntelligence({ nicheId: "law_firm" });
    expect(law.obligations.some((o) => o.id === "law-custas" && o.isExternalCost)).toBe(true);

    const acc = buildUnifiedDomainIntelligence({ nicheId: "accounting" });
    expect(acc.obligations.some((o) => o.id === "acc-taxas-junta" && o.isExternalCost)).toBe(true);

    const evt = buildUnifiedDomainIntelligence({ nicheId: "events" });
    expect(evt.obligations.some((o) => o.id === "events-meia")).toBe(true);

    const svc = buildUnifiedDomainIntelligence({ nicheId: "services" });
    expect(svc.obligations.some((o) => o.id === "svc-warranty")).toBe(true);
  });
});
