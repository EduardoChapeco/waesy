import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  compileBlankContractForStudio,
  compileCrmCustomerForStudio,
  compileTravelProposalForStudio,
} from "./travel-contract-autofill";

describe("Prompt 8 — Auto-preenchimento de Contrato de Viagem e Unificação com Studio Full-Page", () => {
  it("compila Proposta Aprovada preservando 100% de destino, datas, passageiros, roteiro, voos/hotéis, valores e política de cancelamento", () => {
    const result = compileTravelProposalForStudio({
      proposal: {
        id: "prop-100",
        lead_id: "lead-55",
        title: "Gramado Encantado 2026",
        destination_city: "Gramado, RS",
        client_name: "Ana Carolina Mendes",
        client_document: "123.456.789-00",
        client_whatsapp: "(49) 99999-1111",
        client_email: "ana@example.com",
        travel_start_date: "2026-12-10",
        travel_end_date: "2026-12-15",
        flights: [{ airline_name: "LATAM", origin_iata: "XAP", destination_iata: "POA" }],
        hotels: [{ hotel_name: "Hotel Serra Azul", room_type: "Suíte Luxo" }],
        includes: ["Café da manhã", "Transfer privativo"],
        passengers: [
          { name: "Ana Carolina Mendes", document: "123.456.789-00" },
          { name: "Lucas Mendes", document: "987.654.321-11" },
        ],
        itinerary: [
          { day_number: 1, title: "Chegada e Lago Negro", description: "Transfer in e passeio ao Lago Negro." },
          { day_number: 2, title: "Canela e Cascata do Caracol", description: "Tour panorâmico." },
        ],
        pricing: {
          total_price_cents: 845000,
          payment_conditions: "Entrada 20% via Pix + 10x sem juros no cartão.",
          custom_fields: { regime_alimentacao: "Café da Manhã" },
        },
      },
      storeInfo: {
        name: "Excelência Tour",
        cnpj: "12.345.678/0001-99",
        city: "São Miguel do Oeste",
        state: "SC",
      },
      cancellationPolicy: {
        policyKey: "flex_30",
        policyName: "Política Flexível 30d",
        defaultFinePct: 20,
        freeCancellationWindowDays: 7,
        fineTiers: [{ daysBeforeDeparture: 30, finePct: 10, label: "Antecipado" }],
      },
    });

    expect(result.category).toBe("tourism_package");
    expect(result.title).toContain("Gramado Encantado 2026");
    expect(result.signer0).toEqual({
      name: "Ana Carolina Mendes",
      email: "ana@example.com",
      phone: "(49) 99999-1111",
      cpf: "123.456.789-00",
      dispatchChannel: "whatsapp",
    });
    expect(result.linkedContext).toEqual({
      entityType: "travel_proposal",
      entityId: "prop-100",
      dealId: "lead-55",
    });
    expect(result.metadata.destination).toBe("Gramado, RS");
    expect(result.metadata.total_value_cents).toBe(845000);
    expect(Array.isArray(result.metadata.passengers)).toBe(true);
    expect((result.metadata.passengers as any[]).length).toBe(2);
    expect(result.contentMarkdown).toContain("Gramado, RS");
    expect(result.contentMarkdown).toContain("Lucas Mendes");
    expect(result.contentMarkdown).toContain("Chegada e Lago Negro");
    expect(result.contentMarkdown).toContain("Hotel Serra Azul");
    expect(result.contentMarkdown).toContain("Política Flexível 30d");
  });

  it("compila Cliente do CRM preservando qualificação civil completa e signatário #1", () => {
    const result = compileCrmCustomerForStudio({
      customer: {
        id: "cust-77",
        fullName: "Roberto Carlos Silva",
        document: "111.222.333-44",
        phone: "(49) 98888-2222",
        email: "roberto@example.com",
        addressLine: "Av. Getúlio Vargas, 500",
        city: "Chapecó",
        state: "SC",
      },
      storeInfo: { name: "Excelência Tour", cnpj: "12.345.678/0001-99" },
      isTourism: true,
    });

    expect(result.category).toBe("tourism_package");
    expect(result.title).toContain("Roberto Carlos Silva");
    expect(result.signer0.name).toBe("Roberto Carlos Silva");
    expect(result.signer0.cpf).toBe("111.222.333-44");
    expect(result.linkedContext).toEqual({ entityType: "customer", entityId: "cust-77" });
    expect(result.contentMarkdown).toContain("Roberto Carlos Silva");
    expect(result.contentMarkdown).toContain("111.222.333-44");
  });

  it("compila minuta em branco de Turismo pronta para edição no Studio Full-Page", () => {
    const result = compileBlankContractForStudio({
      storeInfo: { name: "Excelência Tour", cnpj: "12.345.678/0001-99" },
      isTourism: true,
    });

    expect(result.category).toBe("tourism_package");
    expect(result.contentMarkdown).toContain("Excelência Tour");
    expect(result.clauses.length).toBeGreaterThanOrEqual(5);
  });

  it("elimina AI-Smell e unifica NewTravelContractSheet com Studio Full-Page (/workspace/contratos/novo)", () => {
    const sheetSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/contract/new-travel-contract-sheet.tsx"),
      "utf8",
    );
    const studioSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/contracts/contract-workspace-studio.tsx"),
      "utf8",
    );
    const routeNovoSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.contratos.novo.tsx"),
      "utf8",
    );
    const routeIndexSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.contratos.index.tsx"),
      "utf8",
    );

    expect(sheetSrc).not.toContain("VALIDADE JURÍDICA");
    expect(sheetSrc).not.toContain("Minuta com validade civil");
    expect(sheetSrc).not.toContain("Importar Proposta Aprovada do Studio");
    expect(sheetSrc).toContain("/workspace/contratos/novo");
    expect(sheetSrc).toContain("De Proposta");
    expect(sheetSrc).toContain("Do CRM");
    expect(sheetSrc).toContain("Em Branco");

    expect(studioSrc).toContain("WaesyDocumentEditor");
    expect(studioSrc).toContain("De Proposta");
    expect(studioSrc).toContain("Do CRM");
    expect(studioSrc).toContain("Em Branco");
    expect(studioSrc).not.toContain("<Sparkles");

    expect(routeNovoSrc).toContain("initialProposalId");
    expect(routeNovoSrc).toContain("initialCustomerId");
    expect(routeIndexSrc).not.toContain("Abrir Studio");
  });
});
