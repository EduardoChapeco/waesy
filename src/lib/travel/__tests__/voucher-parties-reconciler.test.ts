import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compileTripForStudio } from "@/lib/contracts/travel-contract-autofill";
import {
  cleanDisplayPersonName,
  formatCpfCnpj,
  harvestPersonEvidenceFromRawText,
  reconcileContractBatchParties,
  reconcileVoucherParties,
  type ReconcilableVoucherPayload,
} from "../voucher-parties-reconciler";

describe("Voucher Parties Reconciler — End-to-End Completeness & Anti-Leak Suite", () => {
  it("1. Regressão do print: preenche CPF, nascimento e origem nos 4 contratantes a partir dos 7 passageiros sem cruzar homônimos de sobrenome", () => {
    const payload: ReconcilableVoucherPayload = {
      client_name: "JOCIANE ANGÉLICA DE LASARI",
      client_whatsapp: "(49) 99143-3646",
      client_document: null,
      contractors: [
        { name: "JOCIANE ANGÉLICA DE LASARI", cpf: "", phone: "(49) 99143-3646" },
        { name: "SANTO DE LASARI", cpf: "", phone: "" },
        { name: "JURANDIR CARLOS BISON", cpf: "", phone: "" },
        { name: "GELSON BAZZO", cpf: "", phone: "" },
      ],
      passengers: [
        {
          name: "JOCIANE ANGÉLICA DE LASARI",
          document_type: "cpf",
          document: "061.645.859-17",
          ticket_number: "9572315171486",
          birth_date: "1987-04-12",
          age: 39,
          age_category: "Adulto",
          is_lead: true,
        },
        {
          name: "SANTO DE LASARI",
          document_type: "cpf",
          document: "389.112.459-04",
          ticket_number: "9572315171487",
          birth_date: "1960-08-21",
          is_lead: false,
        },
        {
          name: "MARIA DE LASARI",
          document_type: "cpf",
          document: "512.748.969-15",
          ticket_number: "9572315171488",
          birth_date: "1964-02-10",
          is_lead: false,
        },
        {
          name: "JURANDIR CARLOS BISON",
          document_type: "cpf",
          document: "714.928.359-87",
          ticket_number: "9572315171489",
          birth_date: "1972-11-03",
          is_lead: false,
        },
        {
          name: "GELSON BAZZO",
          document_type: "cpf",
          document: "825.631.499-68",
          ticket_number: "9572315171490",
          birth_date: "1975-06-18",
          is_lead: false,
        },
        {
          name: "ANA BAZZO",
          document_type: "cpf",
          document: "936.142.589-20",
          ticket_number: "9572315171491",
          is_lead: false,
        },
        {
          name: "LUCAS BISON",
          document_type: "passport",
          document: "9572315171492", // ETK colocado indevidamente em document deve ser descartado!
          ticket_number: "9572315171492",
          is_lead: false,
        },
      ],
      financial_details: {
        total_amount_cents: 2800000,
        payment_splits: [
          {
            payer_name: "JOCIANE ANGÉLICA DE LASARI",
            payer_document: null,
            payment_method: "pix",
            custody_holder: "agency",
            amount_cents: 700000,
            status: "paid",
          },
          {
            payer_name: "Agência - Faturado",
            payer_document: null,
            payment_method: "faturado",
            custody_holder: "operator",
            amount_cents: 500000,
            status: "billed",
          },
        ],
      },
    };

    const { reconciled, completeness } = reconcileVoucherParties(payload);

    expect(reconciled.contractors).toHaveLength(4);
    expect(reconciled.contractors?.[0].cpf).toBe("061.645.859-17");
    expect(reconciled.contractors?.[0].birth_date).toBe("1987-04-12");
    expect(reconciled.contractors?.[0].phone).toBe("(49) 99143-3646");
    expect(reconciled.contractors?.[0].payment_share_cents).toBe(700000);
    expect(reconciled.contractors?.[0].is_also_passenger).toBe(true);
    expect(reconciled.contractors?.[0].enrichment_sources).toContain("passenger");

    expect(reconciled.contractors?.[1].cpf).toBe("389.112.459-04");
    expect(reconciled.contractors?.[1].birth_date).toBe("1960-08-21");
    expect(reconciled.contractors?.[1].phone).toBeNull(); // NÃO pode herdar telefone da Jociane!

    expect(reconciled.contractors?.[2].cpf).toBe("714.928.359-87");
    expect(reconciled.contractors?.[3].cpf).toBe("825.631.499-68");

    // Back-propagation para payment_splits, passageiro e client_*
    expect(reconciled.financial_details?.payment_splits?.[0].payer_document).toBe("061.645.859-17");
    expect(reconciled.passengers[0].phone).toBe("(49) 99143-3646");
    expect(reconciled.client_document).toBe("061.645.859-17");

    // Anti-poluição: ETK de 13 dígitos não vira documento do 7º passageiro
    expect(reconciled.passengers[6].document).toBeNull();

    // "Agência - Faturado" não vira contratante
    expect(reconciled.contractors?.some((c) => /ag[êe]ncia|faturado/i.test(c.name))).toBe(false);

    expect(completeness.contractorsWithCpf).toBe(4);
    expect(completeness.enrichedFromPassengersCount).toBe(4);
  });

  it("2. Reconhece formato GDS SOBRENOME/NOME, acentuação divergente e colhe evidências no texto bruto sem vazamento entre pessoas", () => {
    expect(cleanDisplayPersonName("DE LASARI/JOCIANE ANGELICA MRS")).toBe("JOCIANE ANGELICA DE LASARI");
    expect(cleanDisplayPersonName("02. BISON/JURANDIR CARLOS MR")).toBe("JURANDIR CARLOS BISON");

    const rawText = `
      FICHA DE CONTRATANTES — EXCELÊNCIA TOUR
      1. SANTO DE LASARI
      RG: 2.345.678
      Telefone: (49) 99811-2233
      E-mail: santo.lasari@gmail.com
      Data de Nascimento: 21/08/1960
      Endereço: Rua das Flores, 450 - Centro, São Miguel do Oeste - SC

      2. GELSON BAZZO
      WhatsApp: (49) 99122-3344
      E-mail: gelson.bazzo@uol.com.br
      Endereço: Av. Willy Barth, 1200 - São Miguel do Oeste - SC
    `;

    const evidence = harvestPersonEvidenceFromRawText(rawText, ["SANTO DE LASARI", "GELSON BAZZO"]);
    expect(evidence.get("SANTO DE LASARI")?.phone).toBe("(49) 99811-2233");
    expect(evidence.get("SANTO DE LASARI")?.email).toBe("santo.lasari@gmail.com");
    expect(evidence.get("SANTO DE LASARI")?.rg).toBe("2.345.678");
    expect(evidence.get("SANTO DE LASARI")?.birth_date).toBe("1960-08-21");

    expect(evidence.get("GELSON BAZZO")?.phone).toBe("(49) 99122-3344");
    expect(evidence.get("GELSON BAZZO")?.email).toBe("gelson.bazzo@uol.com.br");
    expect(evidence.get("GELSON BAZZO")?.rg).toBeUndefined(); // Não vazou o RG do Santo!

    const { reconciled } = reconcileVoucherParties(
      {
        contractors: [{ name: "SANTO DE LASARI" }, { name: "GELSON BAZZO" }],
        passengers: [
          { name: "DE LASARI/SANTO MR", document_type: "cpf", document: "38911245904" },
          { name: "BAZZO/GELSON MR", document_type: "cpf", document: "82563149968" },
        ],
      },
      { rawText },
    );

    expect(reconciled.contractors?.[0].cpf).toBe("389.112.459-04");
    expect(reconciled.contractors?.[0].phone).toBe("(49) 99811-2233");
    expect(reconciled.contractors?.[0].email).toBe("santo.lasari@gmail.com");
    expect(reconciled.contractors?.[0].rg).toBe("2.345.678");
    expect(reconciled.contractors?.[0].enrichment_sources).toContain("document_text");

    expect(reconciled.contractors?.[1].cpf).toBe("825.631.499-68");
    expect(reconciled.contractors?.[1].phone).toBe("(49) 99122-3344");
    expect(reconciled.contractors?.[1].email).toBe("gelson.bazzo@uol.com.br");
  });

  it("3. Enriquece lacunas com CRM tenant-scoped sem sobrescrever dados já extraídos do voucher e exclui a própria agência", () => {
    const { reconciled, completeness } = reconcileVoucherParties(
      {
        contractors: [
          { name: "EXCELÊNCIA TOUR VIAGENS", cpf: "12.345.678/0001-90" },
          { name: "JURANDIR CARLOS BISON", phone: "(49) 99999-0001" },
          { name: "GELSON BAZZO" },
        ],
        passengers: [{ name: "JURANDIR CARLOS BISON" }],
      },
      {
        excludedStore: {
          name: "Excelência Tour Viagens",
          cnpj: "12.345.678/0001-90",
          email: "contato@excelenciatour.com.br",
        },
        crmMatches: [
          {
            id: "crm-jurandir-1",
            full_name: "Jurandir Carlos Bison",
            document: "71492835987",
            phone: "(49) 98888-7777", // NÃO deve sobrescrever o telefone já extraído!
            email: "jurandir@empresa.com.br",
            address: "Rua Marcílio Dias, 80",
            city: "São Miguel do Oeste",
            state: "SC",
            source: "customers_crm",
          },
          {
            id: "crm-gelson-2",
            full_name: "Gelson Bazzo",
            document: "82563149968",
            phone: "49991112222",
            email: "gelson@bazzo.com.br",
            source: "customers_crm",
          },
        ],
      },
    );

    // Agência excluída da lista de contratantes
    expect(reconciled.contractors).toHaveLength(2);
    expect(reconciled.contractors?.[0].name).toBe("JURANDIR CARLOS BISON");
    expect(reconciled.contractors?.[0].cpf).toBe("714.928.359-87");
    expect(reconciled.contractors?.[0].phone).toBe("(49) 99999-0001"); // preservado!
    expect(reconciled.contractors?.[0].email).toBe("jurandir@empresa.com.br");
    expect(reconciled.contractors?.[0].crm_customer_id).toBe("crm-jurandir-1");
    expect(reconciled.contractors?.[0].enrichment_sources).toContain("crm");

    // Passageiro correspondente também recebeu o CPF/e-mail/telefone via sincronização reversa
    expect(reconciled.passengers[0].cpf).toBe("714.928.359-87");
    expect(reconciled.passengers[0].document).toBe("714.928.359-87");
    expect(reconciled.passengers[0].email).toBe("jurandir@empresa.com.br");

    expect(reconciled.contractors?.[1].cpf).toBe("825.631.499-68");
    expect(reconciled.contractors?.[1].phone).toBe("(49) 99111-2222");
    expect(completeness.completeContractors).toBe(2);
    expect(completeness.enrichedFromCrmCount).toBe(2);
  });

  it("4. Caso negativo (segurança): recusa pareamento ambíguo quando há dois homônimos parciais no lote", () => {
    const { reconciled } = reconcileVoucherParties({
      contractors: [{ name: "CARLOS SILVA" }],
      passengers: [
        { name: "CARLOS EDUARDO SILVA", document_type: "cpf", document: "111.222.333-44" },
        { name: "CARLOS HENRIQUE SILVA", document_type: "cpf", document: "555.666.777-88" },
      ],
    });

    expect(reconciled.contractors?.[0].cpf).toBeNull();
    expect(reconciled.contractors?.[0].is_also_passenger).toBe(false);
  });

  it("5. Validação de formatCpfCnpj estrito rejeita telefone de 11 dígitos como CPF", () => {
    expect(formatCpfCnpj("49991433646", { strictMod11: true })).toBeNull();
  });

  it("6. Paridade de OCR de Contratos (reconcileContractBatchParties) cruza pagadores, viajantes e CRM", () => {
    const res = reconcileContractBatchParties({
      payers: [
        {
          personType: "pf",
          name: "JOCIANE ANGÉLICA DE LASARI",
          legalName: "",
          document: "",
          rg: "",
          birthDate: "",
          phone: "",
          email: "",
          address: "",
          cityState: "",
          legalRepresentativeName: "",
          legalRepresentativeCpf: "",
          isAlsoTraveler: false,
        },
      ],
      passengers: [
        {
          name: "JOCIANE ANGÉLICA DE LASARI",
          document: "061.645.859-17",
          birthDate: "1987-04-12",
          boardingPoint: "Chapecó",
        },
      ],
      crmMatches: [
        {
          full_name: "Jociane Angélica de Lasari",
          document: "061.645.859-17",
          phone: "49991433646",
          email: "jociane@lasari.com.br",
          source: "customers_crm",
        },
      ],
    });

    expect(res.payers[0].document).toBe("061.645.859-17");
    expect(res.payers[0].birthDate).toBe("1987-04-12");
    expect(res.payers[0].phone).toBe("(49) 99143-3646");
    expect(res.payers[0].email).toBe("jociane@lasari.com.br");
    expect(res.payers[0].isAlsoTraveler).toBe(true);
  });

  it("7. Contrato BFF: travel-lifecycle.functions.ts inclui contractors no prompt, reconcilia no OCR/apply e expõe updateTripContractors", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/services/travel-lifecycle.functions.ts"),
      "utf8",
    );
    expect(src).toContain('"contractors": [');
    expect(src).toContain("reconcileVoucherParties");
    expect(src).toContain("fetchTenantCrmMatchesForParties");
    expect(src).toContain("syncContractorsToCrmServer");
    expect(src).toContain("export const updateTripContractors");
  });

  it("8. Hidratação integral de voucher: deriva datas, noites, localizador, idade, total financeiro, prazo de multa e inclusões CMS", () => {
    const { reconciled } = reconcileVoucherParties({
      operator_name: "FRT Operadora",
      destination_city: "",
      trip_title: "",
      general_locator: "",
      travel_start_date: null,
      travel_end_date: null,
      contractors: [{ name: "JOCIANE ANGÉLICA DE LASARI", phone: "49991433646" }],
      passengers: [
        {
          name: "JOCIANE ANGÉLICA DE LASARI",
          document_type: "cpf",
          document: "06164585917",
          birth_date: "1987-04-12",
        },
      ],
      flights: [
        {
          airline: "LATAM",
          flight_number: "LA3412",
          origin: "XAP",
          destination: "MCZ",
          date: "09/01/2027",
          locator: "SWBDQT",
          baggage: "1x Mala 23kg despachada",
        },
      ],
      hotels: [
        {
          name: "Jatiúca Resort",
          city: "Maceió",
          checkin: "09/01/2027",
          checkout: "16/01/2027",
          meal_plan: "All Inclusive",
        },
      ],
      transfers: [{ type: "In/Out Regular", origin: "MCZ", destination: "Jatiúca Resort" }],
      tours: [{ title: "Passeio Praia do Francês" }],
      tariff_rules: {
        penalty_tiers: [
          { label: "Grátis até 10/12/2026", ends_at: "2026-12-10T23:59:59", penalty_type: "free" },
        ],
      },
      financial_details: {
        fare_cents: 800000,
        taxes_cents: 90000,
        receipt: {
          receipt_number: "REC-991",
          card_brand: "Visa",
          card_masked: "4111******1111",
          authorization_code: "AUTH77",
          installments_count: 10,
        },
      },
    } as any);

    expect(reconciled.destination_city).toBe("Maceió");
    expect(reconciled.trip_title).toBe("Viagem para Maceió");
    expect(reconciled.general_locator).toBe("SWBDQT");
    expect(reconciled.travel_start_date).toBe("2027-01-09");
    expect(reconciled.travel_end_date).toBe("2027-01-16");
    expect((reconciled as any).hotels[0].nights).toBe(7);
    expect(reconciled.passengers[0].age).toBe(39);
    expect(reconciled.passengers[0].age_category).toBe("Adulto");
    expect(reconciled.passengers[0].is_lead).toBe(true);
    expect(reconciled.financial_details?.total_amount_cents).toBe(890000);
    expect(reconciled.financial_details?.installments_count).toBe(10);
    expect(reconciled.financial_details?.receipt_info).toContain("Recibo REC-991");
    expect((reconciled as any).tariff_rules?.cancellation_deadline).toBe("2026-12-10");
    expect((reconciled as any).tariff_rules?.baggage_rules).toContain("23kg");
    expect((reconciled as any).includes?.length).toBeGreaterThanOrEqual(4);
    expect((reconciled as any).excludes?.length).toBeGreaterThanOrEqual(1);
  });

  it("9. Integração Reserva → Studio de Contratos (compileTripForStudio): pré-preenche 4 contratantes completos e 7 passageiros", () => {
    const prefill = compileTripForStudio({
      trip: {
        id: "trip-123",
        trip_number: "TRIP-2027-ABC",
        title: "Viagem para Maceió",
        destination_city: "Maceió",
        travel_start_date: "2027-01-09",
        travel_end_date: "2027-01-16",
        operator_name: "FRT Operadora",
        total_cents: 2800000,
        payment_method: "Pix + Cartão 10x",
        installments_count: 10,
        includes: ["Passagem aérea LATAM", "Hospedagem 7 noites All Inclusive"],
        financial_details: {
          contractors: [
            { name: "JOCIANE ANGÉLICA DE LASARI", cpf: "061.645.859-17", phone: "(49) 99143-3646", email: "jociane@lasari.com.br" },
            { name: "SANTO DE LASARI", cpf: "389.112.459-04", phone: "(49) 99811-2233" },
            { name: "JURANDIR CARLOS BISON", cpf: "714.928.359-87", phone: "(49) 99999-0001" },
            { name: "GELSON BAZZO", cpf: "825.631.499-68", phone: "(49) 99122-3344" },
          ],
        },
      },
      passengers: [
        { id: "p1", full_name: "JOCIANE ANGÉLICA DE LASARI", document: "061.645.859-17", is_lead_passenger: true },
        { id: "p2", full_name: "SANTO DE LASARI", document: "389.112.459-04" },
        { id: "p3", full_name: "MARIA DE LASARI", document: "512.748.969-15" },
        { id: "p4", full_name: "JURANDIR CARLOS BISON", document: "714.928.359-87" },
        { id: "p5", full_name: "GELSON BAZZO", document: "825.631.499-68" },
        { id: "p6", full_name: "ANA BAZZO", document: "936.142.589-20" },
        { id: "p7", full_name: "LUCAS BISON", document: "412.536.789-01" },
      ],
      storeInfo: { name: "Excelência Tour", cnpj: "12.345.678/0001-90", city: "São Miguel do Oeste", state: "SC" },
    });

    expect(prefill.payers).toHaveLength(4);
    expect(prefill.passengers).toHaveLength(7);
    expect(prefill.payers?.[0].document).toBe("061.645.859-17");
    expect(prefill.payers?.[3].document).toBe("825.631.499-68");
    expect(prefill.signer0.cpf).toBe("061.645.859-17");
    expect(prefill.contentMarkdown).toContain("JOCIANE ANGÉLICA DE LASARI");
    expect(prefill.contentMarkdown).toContain("GELSON BAZZO");
    expect(prefill.contentMarkdown).toContain("825.631.499-68");
    expect(prefill.linkedContext.entityType).toBe("trip");
    expect(prefill.linkedContext.entityId).toBe("trip-123");
  });
});
