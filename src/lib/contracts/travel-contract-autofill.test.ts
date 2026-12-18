import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  compileBlankContractForStudio,
  compileCrmCustomerForStudio,
  compileQuoteForStudio,
  compileTravelProposalForStudio,
  compileTripForStudio,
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

  it("hidrata múltiplos pagadores e parcelas de payment_splits ao compilar Reserva (tripId)", () => {
    const prefill = compileTripForStudio({
      trip: {
        id: "trip-1",
        title: "Salvador - BA",
        destination_city: "Salvador - BA",
        client_name: "Jociane Angelica Delasari",
        total_cents: 2264963,
        financial_details: {
          contractors: [{ name: "Jociane Angelica Delasari", cpf: "061.645.059-17", phone: "49991433646" }],
          payment_splits: [
            {
              payer_name: "Jociane Angelica Delasari",
              payment_method: "Cartão de Crédito",
              installments_count: 15,
              amount_cents: 425948,
              status: "paid",
            },
            {
              payer_name: "Santo Delasari",
              payer_document: "346.357.269-91",
              payment_method: "Financiamento",
              installments_count: 15,
              amount_cents: 706533,
              status: "pending",
            },
          ],
        },
      },
      passengers: [
        { full_name: "Jociane Angelica Delasari", documents_metadata: { cpf: "061.645.059-17" } },
        { full_name: "Santo Delasari", documents_metadata: { cpf: "346.357.269-91" } },
      ],
    });

    expect(prefill.payers).toHaveLength(2);
    expect(prefill.payers?.[1]?.name).toBe("Santo Delasari");
    expect(prefill.packageDraft?.paymentConditions).toContain("Santo Delasari");
    expect(prefill.contentMarkdown).toContain("Santo Delasari");
    expect(prefill.contentMarkdown).toContain("Financiamento");
  });

  it("retorna payers, passengers e packageDraft ao compilar Proposta e Orçamento", () => {
    const propPrefill = compileTravelProposalForStudio({
      proposal: {
        id: "prop-1",
        title: "Orlando 2027",
        destination_city: "Orlando",
        client_name: "Carlos Mendes",
        client_document: "111.222.333-44",
        pricing: { total_price_cents: 1500000 },
        passengers: [{ name: "Carlos Mendes" }, { name: "Ana Mendes" }],
      },
    });
    expect(propPrefill.payers).toHaveLength(1);
    expect(propPrefill.passengers).toHaveLength(2);
    expect(propPrefill.packageDraft?.destination).toBe("Orlando");

    const quotePrefill = compileQuoteForStudio({
      quote: {
        id: "quote-1",
        quote_number: "ORC-101",
        total_cents: 350000,
        customer: { name: "Empresa Alfa", document: "12.345.678/0001-90", email: "contato@alfa.com" },
        items: [{ title: "Consultoria", quantity: 1, unit_price_cents: 350000, line_total_cents: 350000 }],
      },
      isTourism: false,
    });
    expect(quotePrefill.payers?.[0]?.personType).toBe("pj");
    expect(quotePrefill.packageDraft?.totalCents).toBe(350000);
    expect(quotePrefill.contentMarkdown).toContain("Empresa Alfa");
  });
});
