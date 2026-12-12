import { describe, expect, it } from "vitest";
import { compileContractDocument } from "./contract-compiler";
import {
  sanitizeAiExtractionPayload,
  syncSignersFromPayersAndTravelers,
  type ContractPassengerDraft,
  type ContractPayerDraft,
} from "./contract-parties-model";
import { FULL_TOURISM_49_CLAUSES } from "./tourism-audited-clauses";
import { compileLeadForStudio } from "./travel-contract-autofill";

describe("Contratos Avançados E2E — Pagador PF/PJ ≠ Viajantes, OCR Sanitizer e 49 Cláusulas", () => {
  it("compila múltiplos pagadores (PF + PJ) separados dos múltiplos viajantes sem hardcode de agência", () => {
    const compiled = compileContractDocument({
      title: "Contrato Corporativo & Família — Orlando",
      nicheHint: "tourism",
      issuer: {
        name: "Horizonte Viagens Ltda",
        document: "12.345.678/0001-99",
        address: "Av. Central, 100",
        cityState: "Florianópolis - SC",
      },
      customer: {
        name: "Empresa Pagadora S/A",
        document: "98.765.432/0001-10",
      },
      payers: [
        {
          personType: "pj",
          name: "Empresa Pagadora S/A",
          legalName: "Empresa Pagadora Tecnologia S/A",
          document: "98.765.432/0001-10",
          legalRepresentativeName: "Mariana Costa",
          legalRepresentativeCpf: "111.222.333-44",
          legalRepresentativeRole: "Diretora",
          email: "financeiro@empresapagadora.com.br",
        },
        {
          personType: "pf",
          name: "Carlos Eduardo",
          document: "555.666.777-88",
          phone: "48999990000",
        },
      ],
      passengers: [
        { name: "Lucas Costa", document: "RG 998877", birthDate: "1995-03-10" },
        { name: "Sofia Costa", document: "Passaporte BR12345", birthDate: "2016-08-22" },
      ],
      totalValueCents: 2_450_000,
      extraClauses: FULL_TOURISM_49_CLAUSES,
    });

    expect(compiled.contentMarkdown).toContain("Horizonte Viagens Ltda");
    expect(compiled.contentMarkdown).toContain("12.345.678/0001-99");
    expect(compiled.contentMarkdown).toContain("CONTRATANTE 1 (PJ)");
    expect(compiled.contentMarkdown).toContain("Empresa Pagadora Tecnologia S/A");
    expect(compiled.contentMarkdown).toContain("Rep. Legal: Mariana Costa");
    expect(compiled.contentMarkdown).toContain("CONTRATANTE 2 (PF)");
    expect(compiled.contentMarkdown).toContain("Carlos Eduardo");
    expect(compiled.contentMarkdown).toContain("Lucas Costa");
    expect(compiled.contentMarkdown).toContain("Sofia Costa");
    expect(compiled.contentMarkdown).toContain("Florianópolis - SC");
    expect(compiled.clauses).toHaveLength(49);
    expect(compiled.contentMarkdown).not.toContain("36.620.341/0001-07");
    expect(compiled.contentMarkdown).not.toContain("Evellyn");
  });

  it("sincroniza signatários a partir de pagadores PJ/PF e viajantes sem duplicar identidades", () => {
    const payers: ContractPayerDraft[] = [
      {
        id: "p1",
        personType: "pj",
        name: "Acme Corp",
        legalName: "Acme Comércio Ltda",
        document: "11.222.333/0001-44",
        rg: "",
        birthDate: "",
        phone: "11988887777",
        email: "juridico@acme.com",
        address: "Rua A, 10",
        cityState: "São Paulo - SP",
        legalRepresentativeName: "Ana Paula",
        legalRepresentativeCpf: "123.456.789-00",
        legalRepresentativeRole: "Sócia",
        isAlsoTraveler: false,
      },
    ];
    const passengers: ContractPassengerDraft[] = [
      {
        id: "pax1",
        name: "Ana Paula",
        document: "123.456.789-00",
        birthDate: "1988-05-01",
        boardingPoint: "GRU",
        role: "Passageiro",
        signContract: true,
      },
      {
        id: "pax2",
        name: "João Pedro",
        document: "999.888.777-66",
        birthDate: "1990-09-15",
        boardingPoint: "GRU",
        role: "Passageiro",
        signContract: true,
      },
    ];

    const signers = syncSignersFromPayersAndTravelers(payers, passengers, [], ["#2563eb", "#16a34a"]);
    expect(signers).toHaveLength(2);
    expect(signers[0].name).toBe("Ana Paula");
    expect(signers[0].role).toBe("legal_representative");
    expect(signers[1].name).toBe("João Pedro");
    expect(signers[1].role).toBe("traveler");
  });

  it("compila lead PJ/PF do CRM preservando CNPJ, endereço e pax_list", () => {
    const prefill = compileLeadForStudio({
      lead: {
        id: "lead_1",
        title: "Grupo Corporativo Cancún",
        full_name: "Tech Sul Ltda",
        phone: "49999991111",
        email: "viagens@techsul.com",
        estimated_value_cents: 1_800_000,
        custom_fields: {
          cnpj: "44.555.666/0001-77",
          razao_social: "Tech Sul Sistemas Ltda",
          representante_legal: "Roberto Lima",
          endereco: "Rua das Flores, 500",
          pax_list: [
            { name: "Fernanda Alves", document: "222.333.444-55" },
            { name: "Rafael Souza", document: "333.444.555-66" },
          ],
        },
      },
      storeInfo: {
        name: "Agência Destino",
        cnpj: "99.888.777/0001-66",
        city: "Curitiba",
        state: "PR",
      },
      isTourism: true,
      clausePreset: "full_49",
    });

    expect(prefill.payers?.[0].personType).toBe("pj");
    expect(prefill.payers?.[0].legalRepresentativeName).toBe("Roberto Lima");
    expect(prefill.passengers).toHaveLength(2);
    expect(prefill.clauses).toHaveLength(49);
    expect(prefill.contentMarkdown).toContain("Fernanda Alves");
    expect(prefill.contentMarkdown).toContain("Curitiba - PR");
  });

  it("higieniza valores literais null e undefined vindos de OCR", () => {
    const cleaned = sanitizeAiExtractionPayload({
      name: "null",
      document: "undefined",
      nested: { city: " Chapecó ", empty: "" },
      list: ["null", "Válido"],
    });
    expect(cleaned).toEqual({
      name: "",
      document: "",
      nested: { city: "Chapecó", empty: "" },
      list: ["", "Válido"],
    });
  });
});
