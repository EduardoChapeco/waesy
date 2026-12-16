import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  executeUnifiedAiCall: vi.fn(),
  extractDocumentMechanically: vi.fn(),
  getServerIdentity: vi.fn(),
  assertStoreAccess: vi.fn(),
  requireStoreModuleAccess: vi.fn(),
  supabaseFrom: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const state: { schema?: unknown } = {};
    const builder: any = {
      validator: (schema: unknown) => {
        state.schema = schema;
        return builder;
      },
      handler: (handler: (args: unknown) => unknown) => {
        const invoke = (args: unknown) => handler(args);
        (invoke as any).schema = state.schema;
        return invoke;
      },
    };
    return builder;
  },
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: mocks.executeUnifiedAiCall,
}));

vi.mock("@/services/mechanical-document-extractor.server", () => ({
  extractDocumentMechanically: mocks.extractDocumentMechanically,
}));

vi.mock("@/lib/server-access", () => ({
  getServerIdentity: mocks.getServerIdentity,
  assertStoreAccess: mocks.assertStoreAccess,
}));

vi.mock("@/lib/auth-guards.server", () => ({
  requireStoreModuleAccess: mocks.requireStoreModuleAccess,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: mocks.supabaseFrom,
  }),
}));

import {
  formatUserFacingOcrError,
  mergeHybridOcrPayloads,
  sanitizeOcrPayloadDeep,
} from "@/lib/ai/ocr-payload-sanitizer";
import {
  isMechanicalTextDenseEnough,
  runHybridJsonDocumentOcr,
} from "@/services/hybrid-document-ocr.server";
import {
  BoletoExtractionResultSchema,
  OperatorQuoteExtractionResultSchema,
  processBoletoOcr,
  processOperatorQuoteOcr,
} from "@/services/travel-operator-ocr.functions";
import {
  deriveCanonicalInclusionsAndExclusions,
  normalizeExtractedQuoteResult,
} from "@/lib/tourism/quote-ocr-normalizer";
import {
  buildDoorToDoorTimelineEvents,
  deriveTripDatesAndCities,
  normalizeFlexibleDateToIso,
} from "@/lib/travel/trip-dates";
import {
  buildDefaultWebPageConfig,
  buildWebPageUpsertPayload,
} from "@/lib/tourism/proposal-normalization";
import { resolveProposalCommercialOffer } from "@/lib/tourism/proposal-payment-calc";
import { getStandardizedAirPolicyItems } from "@/lib/travel/cancellation-penalty-calculator";

const STORE_ID = "11111111-1111-4111-8111-111111111111";

describe("SPEC-HYBRID-OCR-RESILIENCE — Blindagem Anti-Null e Motor Híbrido OCR", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerIdentity.mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      store_id: STORE_ID,
      role: "owner",
    });
    mocks.requireStoreModuleAccess.mockResolvedValue(undefined);
    mocks.supabaseFrom.mockReturnValue({
      insert: vi.fn().mockResolvedValue({ error: null }),
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      })),
    });
  });

  it("EARS-HOCR-01 (Regressão exata do print): aceita layover_duration_after: null nas últimas pernas de ida e volta sem ZodError", async () => {
    const aiPayloadWithNulls = {
      operator_name: "Orinter",
      destination: "Maceió",
      origin: "Chapecó (XAP)",
      travel_start: "2027-01-10",
      travel_end: "2027-01-17",
      adults_count: 2,
      children_count: 0,
      gross_price_cents: 890000,
      flights: [
        {
          leg: "ida",
          type: "outbound",
          airline: "LATAM",
          origin_iata: "XAP",
          origin_city: "Chapecó",
          destination_iata: "MCZ",
          destination_city: "Maceió",
          departure_date: "2027-01-10",
          departure_time: "09:40",
          arrival_date: "2027-01-10",
          arrival_time: "16:20",
          connections_count: 1,
          stops_count: 1,
          legs: [
            {
              from_iata: "XAP",
              from_city: "Chapecó",
              departure_date: "2027-01-10",
              departure_time: "09:40",
              to_iata: "GRU",
              to_city: "São Paulo",
              arrival_date: "2027-01-10",
              arrival_time: "11:15",
              airline: "LATAM",
              flight_number: "LA3412",
              cabin_class: null,
              layover_duration_after: "1h 50m",
              layover_notes: null,
            },
            {
              from_iata: "GRU",
              from_city: "São Paulo",
              departure_date: "2027-01-10",
              departure_time: "13:05",
              to_iata: "MCZ",
              to_city: "Maceió",
              arrival_date: "2027-01-10",
              arrival_time: "16:20",
              airline: "LATAM",
              flight_number: "LA3508",
              cabin_class: null,
              layover_duration_after: null,
              layover_notes: null,
            },
          ],
        },
        {
          leg: "volta",
          type: "return",
          airline: "LATAM",
          origin_iata: "MCZ",
          origin_city: "Maceió",
          destination_iata: "XAP",
          destination_city: "Chapecó",
          departure_date: "2027-01-17",
          departure_time: "12:10",
          arrival_date: "2027-01-17",
          arrival_time: "19:30",
          connections_count: 1,
          stops_count: 1,
          legs: [
            {
              from_iata: "MCZ",
              to_iata: "GRU",
              departure_date: "2027-01-17",
              departure_time: "12:10",
              arrival_date: "2027-01-17",
              arrival_time: "15:25",
              airline: "LATAM",
              flight_number: "LA3509",
              layover_duration_after: "2h 15m",
            },
            {
              from_iata: "GRU",
              to_iata: "XAP",
              departure_date: "2027-01-17",
              departure_time: "17:40",
              arrival_date: "2027-01-17",
              arrival_time: "19:30",
              airline: "LATAM",
              flight_number: "LA3415",
              layover_duration_after: null,
            },
          ],
        },
      ],
      transfers: [
        {
          name: "Transfer Regular Aeroporto / Hotel",
          vehicle_type: null,
          date: null,
          notes: null,
          price_cents: null,
        },
      ],
      tours: [
        {
          title: "City Tour Maceió",
          description: null,
          duration: null,
          notes: null,
          price_cents: null,
        },
      ],
    };

    // 1. Normalizer deve higienizar null em legs[]
    const normalized = normalizeExtractedQuoteResult(aiPayloadWithNulls);
    expect(normalized.flights?.[0]?.legs?.[1]?.layover_duration_after).toBeUndefined();
    expect(normalized.flights?.[1]?.legs?.[1]?.layover_duration_after).toBeUndefined();

    // 2. Schema Zod direto deve aceitar o payload com nulls sem lançar erro
    const directParse = OperatorQuoteExtractionResultSchema.parse(aiPayloadWithNulls);
    expect(directParse.flights).toHaveLength(2);
    expect(directParse.flights?.[0]?.legs?.[0]?.layover_duration_after).toBe("1h 50m");
    expect(directParse.flights?.[0]?.legs?.[1]?.layover_duration_after).toBeUndefined();
    expect(directParse.flights?.[1]?.legs?.[1]?.layover_duration_after).toBeUndefined();

    // 3. Fluxo ponta a ponta em processOperatorQuoteOcr
    const pdfBase64 = Buffer.from("%PDF-1.4\nOrçamento Orinter Maceió Voos LATAM\n%%EOF").toString("base64");
    mocks.extractDocumentMechanically.mockResolvedValue({
      method: "pure_node",
      text: "Orinter Operadora Cotação #123456 Origem Chapecó (XAP) Destino Maceió (MCZ) Voos LATAM ida 10/01/2027 volta 17/01/2027 Total R$ 8.900,00",
      pageCount: 1,
      metadata: {},
      needsVisionModel: false,
    });
    mocks.executeUnifiedAiCall.mockResolvedValue({
      provider: "groq",
      model: "llama-3.3-70b-versatile",
      content: JSON.stringify(aiPayloadWithNulls),
      text: JSON.stringify(aiPayloadWithNulls),
      parsedJson: aiPayloadWithNulls,
    });

    const res = await processOperatorQuoteOcr({
      data: {
        fileBase64: pdfBase64,
        fileMime: "application/pdf",
        fileName: "Orcamento (1).pdf",
        storeId: STORE_ID,
      },
    });

    expect(res.success).toBe(true);
    expect(res.data.destination).toBe("Maceió");
    expect(res.data.flights).toHaveLength(2);
    expect(res.data.flights?.[0]?.legs).toHaveLength(2);
    expect(res.data.flights?.[0]?.legs?.[1]?.layover_duration_after).toBeUndefined();
  });

  it("EARS-HOCR-02 e 03: PDF multi-página com texto escasso + logo embedded_jpeg escala para Visão IA com o PDF nativo original", async () => {
    const pdfBase64 = Buffer.from("%PDF-1.4\n%%EOF").toString("base64");
    const fakeLogoJpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]).toString("base64");

    // Simula PDF de 4 páginas onde a extração mecânica só achou 55 chars de rodapé + logo JPEG
    const lowDensityMech = {
      method: "pure_node" as const,
      text: "Página 1 de 4 - Orinter Tour & Travel - Documento Gerado",
      pageCount: 4,
      imagePages: [{ mimeType: "image/jpeg", base64: fakeLogoJpegBase64 }],
      metadata: {},
      needsVisionModel: false,
    };

    expect(isMechanicalTextDenseEnough(lowDensityMech, 40)).toBe(false);

    mocks.extractDocumentMechanically.mockResolvedValue(lowDensityMech);
    mocks.executeUnifiedAiCall.mockResolvedValue({
      provider: "gemini",
      model: "gemini-2.5-flash",
      content: JSON.stringify({
        operator_name: "Orinter",
        destination: "Cancún",
        travel_start: "2027-03-10",
        travel_end: "2027-03-17",
        gross_price_cents: 1450000,
      }),
      text: "",
      parsedJson: {
        operator_name: "Orinter",
        destination: "Cancún",
        travel_start: "2027-03-10",
        travel_end: "2027-03-17",
        gross_price_cents: 1450000,
      },
    });

    const res = await processOperatorQuoteOcr({
      data: {
        fileBase64: pdfBase64,
        fileMime: "application/pdf",
        fileName: "Orcamento (1).pdf",
        storeId: STORE_ID,
      },
    });

    expect(res.success).toBe(true);
    expect(res.source).toBe("llm_multimodal");
    expect(res.data.destination).toBe("Cancún");
    // Deve ter enviado o PDF nativo (application/pdf) à IA Visão, NÃO o logo JPEG!
    expect(mocks.executeUnifiedAiCall).toHaveBeenCalledTimes(1);
    expect(mocks.executeUnifiedAiCall).toHaveBeenCalledWith(
      expect.objectContaining({
        taskType: "ocr",
        preferredProvider: "gemini",
        images: [{ mimeType: "application/pdf", base64: pdfBase64 }],
      }),
    );
  });

  it("EARS-HOCR-02 e 04: motor híbrido reforça Camada 2 (texto incompleto) com Camada 3 (Visão IA) e mescla resultados", async () => {
    const pdfBase64 = Buffer.from("%PDF-1.4\n%%EOF").toString("base64");
    mocks.extractDocumentMechanically.mockResolvedValue({
      method: "pure_node",
      text: "Orçamento FRT Maceió Hotel Jatiúca Resort 5 noites R$ 6.200,00 com Aéreo LATAM",
      pageCount: 1,
      metadata: {},
      needsVisionModel: false,
    });

    mocks.executeUnifiedAiCall
      // Camada 2 (Groq texto) retorna apenas destino e preço, perdendo hotel e voos
      .mockResolvedValueOnce({
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        parsedJson: {
          operator_name: "FRT",
          destination: "Maceió",
          gross_price_cents: 620000,
          hotels: [],
          flights: [],
        },
        text: "",
        content: "",
      })
      // Camada 3 (Gemini Visão) lê visualmente o PDF e devolve hotel + voos
      .mockResolvedValueOnce({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          destination: "Maceió",
          hotels: [{ hotel_name: "Jatiúca Resort", nights_count: 5 }],
          flights: [{ leg: "ida", airline: "LATAM", origin_iata: "XAP", destination_iata: "MCZ" }],
        },
        text: "",
        content: "",
      });

    const hybrid = await runHybridJsonDocumentOcr({
      document: {
        base64: pdfBase64,
        mimeType: "application/pdf",
        fileName: "frt.pdf",
      },
      systemPrompt: "Extraia JSON",
      buildTextUserPrompt: (txt) => txt,
      buildVisionUserPrompt: (txt) => txt,
      feature: "test_hybrid_quote",
      isTextResultComplete: (parsed) =>
        Array.isArray(parsed.hotels) && parsed.hotels.length > 0 && Array.isArray(parsed.flights) && parsed.flights.length > 0,
    });

    expect(hybrid.engineSource).toBe("hybrid_text_plus_vision");
    expect(hybrid.layersExecuted).toEqual(["mechanical", "llm_text", "llm_vision"]);
    expect(hybrid.rawJson?.operator_name).toBe("FRT");
    expect(hybrid.rawJson?.gross_price_cents).toBe(620000);
    expect(hybrid.rawJson?.hotels).toHaveLength(1);
    expect(hybrid.rawJson?.flights).toHaveLength(1);
  });

  it("EARS-HOCR-01 e 02: processBoletoOcr aceita nulls em barcode/beneficiary e faz fallback para Visão IA quando texto volta sem parcelas", async () => {
    const boletoRawWithNulls = {
      beneficiary_name: "Waesy Turismo",
      beneficiary_document: null,
      payer_name: "Juliana Cassol",
      total_amount_cents: 90000,
      total_installments: 2,
      currency: "BRL",
      installments: [
        {
          installment_number: 1,
          total_installments: 2,
          due_date: "2027-02-10",
          amount_cents: 45000,
          digitable_line: "03399.00000 00000.000000 00000.000000 1 00000000045000",
          barcode: null,
          bank_name: "Santander",
          status: null,
        },
      ],
      raw_notes: null,
    };

    const parsedBoletoSchema = BoletoExtractionResultSchema.parse(boletoRawWithNulls);
    expect(parsedBoletoSchema.installments).toHaveLength(1);
    expect(parsedBoletoSchema.installments?.[0]?.barcode).toBeUndefined();

    const pdfBase64 = Buffer.from("%PDF-1.4\nBoleto Santander\n%%EOF").toString("base64");
    mocks.extractDocumentMechanically.mockResolvedValue({
      method: "pure_node",
      text: "Carnê de Viagem Santander Parcela 01 de 02 Vencimento 10/02/2027 Valor R$ 450,00",
      pageCount: 1,
      metadata: {},
      needsVisionModel: false,
    });
    mocks.executeUnifiedAiCall
      // Camada 2 texto retorna vazio
      .mockResolvedValueOnce({
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        parsedJson: { installments: [] },
        text: "",
        content: "",
      })
      // Camada 3 Visão IA lê o boleto e retorna parcelas (com nulls em campos opcionais)
      .mockResolvedValueOnce({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: boletoRawWithNulls,
        text: "",
        content: "",
      });

    const res = await processBoletoOcr({
      data: {
        fileBase64: pdfBase64,
        fileMime: "application/pdf",
        fileName: "carne.pdf",
        storeId: STORE_ID,
      },
    });

    expect(res.success).toBe(true);
    expect(res.data.installments).toHaveLength(1);
    expect(res.data.installments?.[0]?.digitable_line).toBe("03399000000000000000000000000000100000000045000");
    expect(mocks.executeUnifiedAiCall).toHaveBeenCalledTimes(2);
  });

  it("EARS-HOCR-05: sanitizeOcrPayloadDeep e formatUserFacingOcrError jamais vazam JSON bruto de ZodError", () => {
    const cleaned = sanitizeOcrPayloadDeep({
      a: null,
      b: "null",
      c: "N/A",
      d: 0,
      e: false,
      nested: { x: null, y: "ok" },
      list: [null, "valid", "undefined", { onlyNull: null }],
    });
    expect(cleaned).toEqual({
      d: 0,
      e: false,
      nested: { y: "ok" },
      list: ["valid"],
    });

    const merged = mergeHybridOcrPayloads(
      { destination: "Destino a definir", gross_price_cents: 50000, flights: [{ airline: "LATAM" }] },
      { destination: "Maceió", gross_price_cents: 0, hotels: [{ hotel_name: "Hotel Sol" }] },
    );
    expect(merged.destination).toBe("Maceió");
    expect(merged.gross_price_cents).toBe(50000);
    expect(merged.flights).toHaveLength(1);
    expect(merged.hotels).toHaveLength(1);

    const rawZodJsonMsg = JSON.stringify([
      {
        code: "invalid_type",
        expected: "string",
        received: "null",
        path: ["flights", 0, "legs", 1, "layover_duration_after"],
        message: "Expected string, received null",
      },
    ]);
    const friendly = formatUserFacingOcrError(new Error(rawZodJsonMsg));
    expect(friendly).not.toContain('"invalid_type"');
    expect(friendly).toContain("flights.legs.layover_duration_after");
  });

  it("EARS-HOCR-06 (Regressão do print Nova Proposta): deriva ida/volta, origem e destino de voos e hotéis quando travel_start/travel_end vêm vazios ou só YYYY-MM", () => {
    // Rejeita mês parcial (ex: '2027-06' do card Kanban) para nunca virar 01/06
    expect(normalizeFlexibleDateToIso("2027-06")).toBeNull();
    expect(normalizeFlexibleDateToIso("02/06/2027")).toBe("2027-06-02");
    expect(normalizeFlexibleDateToIso("07/06/2027 03:15")).toBe("2027-06-07");

    // Cenário exato do print: lead com período parcial '2027-06', mas voos XAP->MCZ (02/06/2027)
    // e MCZ->XAP (07/06/2027) e hotel Grand Oca Maragogi (02/06/2027 a 07/06/2027)
    const derived = deriveTripDatesAndCities({
      travelStart: "2027-06",
      travelEnd: "",
      origin: null,
      destination: "Destino a definir",
      flights: [
        {
          leg: "ida",
          type: "outbound",
          origin_iata: "XAP",
          destination_iata: "MCZ",
          departure_date: "02/06/2027",
          departure_time: "10:15",
          arrival_time: "17:45",
        },
        {
          leg: "volta",
          type: "return",
          origin_iata: "MCZ",
          destination_iata: "XAP",
          departure_date: "07/06/2027",
          departure_time: "03:15",
          arrival_time: "09:25",
        },
      ],
      hotels: [
        {
          hotel_name: "Grand Oca Maragogi Beach & Leisure Resort",
          city: "Maragogi",
          checkin_date: "2027-06-02",
          checkout_date: "2027-06-07",
        },
      ],
    });

    expect(derived.departureDate).toBe("2027-06-02");
    expect(derived.returnDate).toBe("2027-06-07");
    expect(derived.origin).toBe("Chapecó");
    expect(derived.destination).toBe("Maragogi");
  });

  it("EARS-HOCR-07 (Regressão Inclusões/Exclusões): deriva automaticamente inclusões (incluindo Transfer In/Out) e exclusões sem contradição", () => {
    const incExc = deriveCanonicalInclusionsAndExclusions({
      inclusions: [],
      exclusions: [],
      flights: [
        { leg: "ida", airline: "LATAM", origin_iata: "XAP", destination_iata: "MCZ", baggage: "Apenas bagagem de mão" },
        { leg: "volta", airline: "LATAM", origin_iata: "MCZ", destination_iata: "XAP", baggage: "Apenas bagagem de mão" },
      ],
      hotels: [
        {
          hotel_name: "Grand Oca Maragogi Beach & Leisure Resort",
          city: "Maragogi",
          meal_plan: "All Inclusive",
          nights_count: 5,
        },
      ],
      transfers: [
        {
          name: "Traslados Hoteis em Maragogi ou Japaratinga / Hotel",
          price_cents: 98999,
        },
      ],
      insurances: [],
      tours: [],
    });

    expect(incExc.inclusions).toContain("Passagem aérea ida e volta");
    expect(incExc.inclusions).toContain("Transfer In/Out Aeroporto ↔ Hotel");
    expect(incExc.inclusions.some((i) => i.includes("Grand Oca Maragogi") && i.includes("All Inclusive"))).toBe(true);

    // Exclusões coerentes: não tem seguro, não tem bagagem despachada, despesas pessoais
    expect(incExc.exclusions).toContain("Seguro viagem");
    expect(incExc.exclusions).toContain("Bagagem despachada extra");
    expect(incExc.exclusions).toContain("Despesas de caráter pessoal");
    // Anti-contradição: NÃO pode dizer que exclui transfer nem refeições (pois é All Inclusive e já tem Transfer!)
    expect(incExc.exclusions.some((e) => /traslado|transfer/i.test(e))).toBe(false);
    expect(incExc.exclusions.some((e) => /refei[çc][õo]es/i.test(e))).toBe(false);
  });

  it("EARS-HOCR-08 (Regressão Captura do Mapa MapLibre v6): usa canvasContextAttributes.preserveDrawingBuffer e jamais salva URL blob:", async () => {
    const { readFile } = await import("node:fs/promises");
    const studioMapSrc = await readFile(
      new URL("../../components/tourism/studio/StudioMapWidget.tsx", import.meta.url),
      "utf8",
    );
    const routeMapSrc = await readFile(
      new URL("../../components/tourism/shared/FlightRouteMap.tsx", import.meta.url),
      "utf8",
    );
    const svgMapSrc = await readFile(
      new URL("../../components/tourism/shared/FlightRouteSvgMap.tsx", import.meta.url),
      "utf8",
    );
    const storageSrc = await readFile(
      new URL("../proposal-storage.ts", import.meta.url),
      "utf8",
    );

    expect(studioMapSrc).toContain("canvasContextAttributes");
    expect(studioMapSrc).toContain("preserveDrawingBuffer: true");
    expect(studioMapSrc).toContain("triggerRepaint()");
    expect(routeMapSrc).toContain("canvasContextAttributes");
    expect(svgMapSrc).toContain("onError={() => setImgFailed(true)}");
    expect(storageSrc).not.toContain("URL.createObjectURL");
  });

  it("EARS-HOCR-09 (Regressão Linha do Tempo Porta a Porta): ordena Ida → Traslado IN → Check-in → Check-out → Traslado OUT → Volta sem duplicar 'Regular'", () => {
    const events = buildDoorToDoorTimelineEvents({
      travelStart: "2027-06-02",
      travelEnd: "2027-06-07",
      flights: [
        {
          leg: "ida",
          type: "outbound",
          origin_iata: "XAP",
          destination_iata: "MCZ",
          departure_date: "2027-06-02",
          departure_time: "10:15",
          arrival_time: "17:45",
          airline: "Latam",
        },
        {
          leg: "volta",
          type: "return",
          origin_iata: "MCZ",
          destination_iata: "XAP",
          departure_date: "2027-06-07",
          departure_time: "03:15",
          arrival_time: "09:25",
          airline: "Latam",
        },
      ],
      hotels: [
        {
          hotel_name: "Grand Oca Maragogi Beach & Leisure Resort",
          room_type: "Quarto 1 — Casal",
          board_basis: "All Inclusive",
          checkin_date: "2027-06-02",
          checkout_date: "2027-06-07",
        },
      ],
      transfers: [
        {
          name: "Traslados Hoteis em Maragogi ou Japaratinga - Regular",
          is_private: false,
        },
      ],
    });

    expect(events.map((e) => e.kind)).toEqual([
      "flight_out",
      "transfer_in",
      "hotel_checkin",
      "hotel_checkout",
      "transfer_out",
      "flight_return",
    ]);
    expect(events[0].dateLabel).toBe("02/06/2027 · 10:15");
    expect(events[1].dateLabel).toBe("02/06/2027");
    expect(events[1].detail).not.toContain("Regular · Regular");
    expect(events[5].dateLabel).toBe("07/06/2027 · 03:15");
  });

  it("EARS-HOCR-10 (Regressão Pagamento Web): importa 10x Cartão, 10x Boleto e 4% PIX sem corromper para 1x / Venc. 1d", () => {
    const proposalMock: any = {
      id: "prop-1",
      title: "Viagem em Família All Inclusive",
      pricing: {
        currency: "BRL",
        total_price_cents: 1918832,
        installments_options: [
          { method: "pix", installments_count: 1, installment_value_cents: 1842079, has_interest: false },
          { method: "credit_card", installments_count: 10, installment_value_cents: 191883, has_interest: false },
          { method: "boleto", installments_count: 10, installment_value_cents: 191883, has_interest: false },
        ],
      },
    };

    const defaultWeb = buildDefaultWebPageConfig(proposalMock);
    expect(defaultWeb.payment_display_config?.show_pix).toBe(true);
    expect(defaultWeb.payment_display_config?.pix_discount_percent).toBe(4);
    expect(defaultWeb.payment_display_config?.show_card).toBe(true);
    expect(defaultWeb.payment_display_config?.max_installments).toBe(10);
    expect(defaultWeb.payment_display_config?.show_boleto).toBe(true);
    expect(defaultWeb.payment_display_config?.boleto_max_installments).toBe(10);
    expect(defaultWeb.payment_display_config?.boleto_due_days).toBeNull();

    // Upsert com campos nulos ou 0 jamais pode grampear para 1x ou Venc. 1d
    const payload = buildWebPageUpsertPayload("prop-1", {
      ...defaultWeb,
      payment_display_config: {
        ...defaultWeb.payment_display_config,
        max_installments: 0 as any,
        boleto_due_days: 0 as any,
      },
    });
    expect(payload.payment_display_config?.max_installments).toBeNull();
    expect(payload.payment_display_config?.boleto_due_days).toBeNull();

    // Mesmo em proposta legada corrompida com max_installments: 1 e boleto_due_days: 1, recupera 10x e remove Venc. 1d
    const recoveredOffer = resolveProposalCommercialOffer({
      totalCents: 1918832,
      pricingInstallments: proposalMock.pricing.installments_options,
      paymentDisplayConfig: {
        show_pix: true,
        pix_discount_percent: 4,
        show_card: true,
        max_installments: 1,
        interest_free: true,
        show_boleto: true,
        boleto_due_days: 1,
      },
    });
    expect(recoveredOffer.maxInstallments).toBe(10);
    expect(recoveredOffer.boletoMaxInstallments).toBe(10);
    expect(recoveredOffer.boletoDueDays).toBeNull();
    expect(recoveredOffer.pixDiscountPercent).toBe(4);
  });

  it("EARS-HOCR-11 (Regressão Políticas Aéreas ANAC & Agência): injeta regras padronizadas (24h ANAC + multa agência, inominável/intransferível e erro de dados)", () => {
    const items = getStandardizedAirPolicyItems(30);
    expect(items.length).toBeGreaterThanOrEqual(4);
    const fullText = items.map((i) => `${i.title}: ${i.description}`).join("\n");
    expect(fullText).toContain("24 horas");
    expect(fullText).toContain("30%");
    expect(fullText).toMatch(/nominal.*intransferível/i);
    expect(fullText).toMatch(/erro de grafia.*invalida a passagem/i);

    const webCfg = buildDefaultWebPageConfig({
      id: "prop-air-1",
      title: "Pacote Maragogi",
      flights: [{ airline: "LATAM", origin_iata: "XAP", destination_iata: "MCZ" }],
    });
    expect(webCfg.policies_config?.air_policies).toContain("Bilhete Nominal e Intransferível");
    expect(webCfg.policies_config?.air_policies).toContain("30%");
    expect(webCfg.blocks.some((b) => b.type === "policies")).toBe(true);
  });

  it("EARS-HOCR-12 (Regressão TetrisGrid, Taxas de Embarque Inclusas e Separação Documentos vs Taxas Locais)", async () => {
    const { readFile } = await import("node:fs/promises");
    const commercialSrc = await readFile(
      new URL("../../components/tourism/shared/ProposalCommercialPanel.tsx", import.meta.url),
      "utf8",
    );
    const regulatorySrc = await readFile(
      new URL("../../components/tourism/shared/ProposalRegulatoryNoticesSection.tsx", import.meta.url),
      "utf8",
    );
    const showcaseSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-showcase.tsx", import.meta.url),
      "utf8",
    );

    expect(commercialSrc).toContain("Taxas de embarque inclusas:");
    expect(commercialSrc).toContain("isOddLast && \"col-span-2");
    expect(commercialSrc).toContain("onAskAdvisorClick && whatsappHref ? \"grid-cols-1 sm:grid-cols-2\" : \"grid-cols-1\"");

    expect(regulatorySrc).toContain("Documentos &amp; Preparação para Embarque");
    expect(regulatorySrc).toContain("Taxas Locais &amp; Extras no Destino");
    expect(regulatorySrc).toContain("spanFullOnOdd && \"md:col-span-2\"");

    expect(showcaseSrc).toContain("Taxas de Embarque (Inclusas)");
  });

  it("EARS-HOCR-13 (Regressão Cronômetro: 24 Estilos, Date+Time sem datetime-local e Preview Studio completo)", async () => {
    const {
      COUNTDOWN_STYLE_PRESETS,
      COUNTDOWN_DISPLAY_FORMATS,
      resolveCountdownStylePreset,
    } = await import("@/lib/tourism/proposal-payment-calc");
    const { buildWebPageUpsertPayload, buildDefaultWebPageConfig } = await import(
      "@/lib/tourism/proposal-normalization"
    );
    const { readFile } = await import("node:fs/promises");

    expect(COUNTDOWN_STYLE_PRESETS.length).toBeGreaterThanOrEqual(24);
    expect(COUNTDOWN_DISPLAY_FORMATS.length).toBe(4);
    const resolved = resolveCountdownStylePreset("obsidian_gold", null, null);
    expect(resolved.id).toBe("obsidian_gold");
    expect(resolved.bgHex).toBeTruthy();

    const base = buildDefaultWebPageConfig({ id: "prop-cd-1", title: "Teste" });
    const payload = buildWebPageUpsertPayload("prop-cd-1", {
      ...base,
      countdown_config: {
        enabled: true,
        mode: "custom",
        custom_ends_at: new Date(Date.now() + 3600_000).toISOString(),
        placement: "modal_popup",
        style_preset: "crimson_flash",
        display_format: "scoreboard_cards",
      },
    });
    expect(payload.countdown_config?.style_preset).toBe("crimson_flash");
    expect(payload.countdown_config?.display_format).toBe("scoreboard_cards");

    const builderSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-page-builder.tsx", import.meta.url),
      "utf8",
    );
    expect(builderSrc).not.toContain("datetime-local");
    expect(builderSrc).toContain("countdown-style-preset");
    expect(builderSrc).toContain("countdown-display-format");

    const widgetSrc = await readFile(
      new URL("../../components/tourism/shared/ProposalCountdownWidget.tsx", import.meta.url),
      "utf8",
    );
    expect(widgetSrc).toContain("isStudioPreview");
    expect(widgetSrc).toContain("Preview Popup");
  });

  it("EARS-HOCR-14 (Engine de Selos, Layout do Sticker, Upload de Selos e Salvar Padrão da Agência)", async () => {
    const { resolveProposalCommercialOffer } = await import("@/lib/tourism/proposal-payment-calc");
    const { buildWebPageUpsertPayload, buildDefaultWebPageConfig } = await import(
      "@/lib/tourism/proposal-normalization"
    );
    const { readFile } = await import("node:fs/promises");

    const offer = resolveProposalCommercialOffer({
      totalCents: 500000,
      paymentDisplayConfig: {
        pricing_card_layout: "conversion_top_cta",
        payment_methods_layout: "stack",
        summary_grid_layout: "inline_pills",
      },
      trustBadgesConfig: {
        agency_verified: true,
        guaranteed_booking: true,
        digital_contract: true,
        baggage_protection: true,
        price_lock: true,
        verified_suppliers: true,
        badge_layout: "cards",
        custom_items: ["Emissão Imediata"],
        custom_seal_images: [
          {
            id: "seal-1",
            title: "Cadastur",
            subtitle: "Ministério do Turismo",
            image_url: "https://cdn.example.com/cadastur.png",
          },
        ],
        show_agency_reputation_card: true,
        agency_reputation_highlights: ["Atendimento Humano", "Emissão Auditada", "Suporte 24h"],
      },
    });

    expect(offer.trustBadges.length).toBe(7);
    expect(offer.trustBadges[0]?.description).toBeTruthy();
    expect(offer.badgeLayout).toBe("cards");
    expect(offer.pricingCardLayout).toBe("conversion_top_cta");
    expect(offer.paymentMethodsLayout).toBe("stack");
    expect(offer.summaryGridLayout).toBe("inline_pills");
    expect(offer.customSealImages).toHaveLength(1);
    expect(offer.showAgencyReputationCard).toBe(true);
    expect(offer.agencyReputationHighlights).toEqual([
      "Atendimento Humano",
      "Emissão Auditada",
      "Suporte 24h",
    ]);

    const base = buildDefaultWebPageConfig({ id: "prop-seal-1", title: "Teste Selos" });
    const payload = buildWebPageUpsertPayload("prop-seal-1", {
      ...base,
      payment_display_config: {
        pricing_card_layout: "conversion_top_cta",
        payment_methods_layout: "stack",
        summary_grid_layout: "inline_pills",
      },
      trust_badges_config: {
        agency_verified: true,
        guaranteed_booking: true,
        badge_layout: "cards",
        show_agency_reputation_card: true,
      },
    });
    expect(payload.payment_display_config?.pricing_card_layout).toBe("conversion_top_cta");
    expect(payload.trust_badges_config?.guaranteed_booking).toBe(true);
    expect(payload.trust_badges_config?.show_agency_reputation_card).toBe(true);

    const builderSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-page-builder.tsx", import.meta.url),
      "utf8",
    );
    expect(builderSrc).toContain("Salvar como Padrão da Agência");
    expect(builderSrc).toContain("Aplicar Padrão da Agência");
    expect(builderSrc).toContain("Vincular Selo Visual à Proposta");
  });

  it("EARS-HOCR-15 (Regressão WhatsApp Agente/Agência + Políticas da Agência propagadas end-to-end)", async () => {
    const { buildDefaultWebPageConfig } = await import("@/lib/tourism/proposal-normalization");
    const { savePoliciesSchema } = await import("@/services/store.functions");
    const { readFile } = await import("node:fs/promises");

    const parsedPolicies = savePoliciesSchema.parse({
      agency_policies: "Atendimento VIP 24h",
      general_policies: "Check-in 15h",
      baggage_rules: "10kg mão",
      hotel_policies: "Taxa local paga no destino",
      air_policies: "Regra 24h ANAC + 30% multa agência",
      transfer_tour_policies: "Tolerância 30 min",
      agency_penalty_pct: 30,
    });
    expect(parsedPolicies.agency_policies).toBe("Atendimento VIP 24h");
    expect(parsedPolicies.agency_penalty_pct).toBe(30);

    const webCfg = buildDefaultWebPageConfig({
      id: "prop-wa-1",
      title: "Pacote Teste",
      agent_whatsapp: "5549999112233",
      agency_whatsapp: "554936221100",
      agency_default_policies: {
        agency_policies: "Atendimento VIP 24h",
        hotel_policies: "Check-in 15h",
      },
    } as any);
    expect(webCfg.whatsapp_phone).toBe("5549999112233");
    expect(webCfg.policies_config?.agency_policies).toBe("Atendimento VIP 24h");
    expect(webCfg.policies_config?.hotel_policies).toBe("Check-in 15h");

    const showcaseSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-showcase.tsx", import.meta.url),
      "utf8",
    );
    expect(showcaseSrc).toContain("effectiveWhatsappHref");
    expect(showcaseSrc).toContain("proposal.agent_whatsapp || proposal.agency_whatsapp");
  });

  it("EARS-HOCR-16 (Regressão Seções Ocultas, Promo Banners & Ads Centralizados da Agência)", async () => {
    const { buildDefaultWebPageConfig, buildWebPageUpsertPayload } = await import(
      "@/lib/tourism/proposal-normalization"
    );
    const { readFile } = await import("node:fs/promises");

    const base = buildDefaultWebPageConfig({ id: "prop-ad-1", title: "Pacote Ads" });
    expect(base.blocks.some((b) => b.type === "promo_banner")).toBe(true);

    const payload = buildWebPageUpsertPayload("prop-ad-1", {
      ...base,
      promo_banner_url: "https://cdn.example.com/banner.jpg",
      promo_banner_layout: "carousel_grid",
      promo_banner_title: "Seguro Viagem 20% OFF",
      promo_banner_cta_label: "Aproveitar",
      promo_banner_badge: "Campanha",
      show_agency_promo_banners: true,
    });
    expect(payload.promo_banner_layout).toBe("carousel_grid");
    expect(payload.promo_banner_title).toBe("Seguro Viagem 20% OFF");
    expect(payload.show_agency_promo_banners).toBe(true);

    const showcaseSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-showcase.tsx", import.meta.url),
      "utf8",
    );
    expect(showcaseSrc).toContain("renderPromoBannersSection");
    expect(showcaseSrc).toContain("sidebarPromoBanners");
    expect(showcaseSrc).toContain("!onAcceptClick && !isStudioPreview");
  });

  it("EARS-HOCR-17 (Trava de Nicho Turismo no Studio & Sincronização Bidirecional Geral <-> Página Web)", async () => {
    const { readFile } = await import("node:fs/promises");
    const sidebarSrc = await readFile(
      new URL("../../components/tourism/studio/studio-sidebar-editor.tsx", import.meta.url),
      "utf8",
    );
    const builderSrc = await readFile(
      new URL("../../components/tourism/studio/proposal-web-page-builder.tsx", import.meta.url),
      "utf8",
    );

    expect(sidebarSrc).toContain('const currentNicheId: ProposalNicheId = "tourism"');
    expect(sidebarSrc).not.toContain("Segmento / Nicho da Proposta");
    expect(sidebarSrc).toContain("syncWebPagePatch");
    expect(builderSrc).toContain("proposal.web_page?.headline");
    expect(builderSrc).toContain("proposal.web_page?.subheadline");
  });

  it("EARS-HOCR-18 (Auditoria 360: card_surface_style, header Studio padronizado, borda de auditoria sem badge e WhatsApp público)", async () => {
    const { buildWebPageUpsertPayload, buildDefaultWebPageConfig, mapQuoteBundleToTravelProposal } =
      await import("@/lib/tourism/proposal-normalization");
    const { readFile } = await import("node:fs/promises");

    const base = buildDefaultWebPageConfig({ id: "prop-aud-1", title: "Teste Auditoria" });
    const payload = buildWebPageUpsertPayload("prop-aud-1", {
      ...base,
      card_surface_style: "tinted_border",
    });
    expect(payload.card_surface_style).toBe("tinted_border");

    const bundleProposal = mapQuoteBundleToTravelProposal({
      id: "bundle-1",
      slug: "comp-1",
      title: "Comparativo",
      store: {
        id: "st-1",
        name: "Agência Teste",
        phone: "49999112233",
        settings: {
          whatsapp_phone: "5549999001122",
          agency_promo_banners: [{ id: "b1", title: "Ad", image_url: "https://cdn.example.com/ad.png" }],
        },
      },
      items: [],
    });
    expect(bundleProposal.agency_whatsapp).toBe("5549999001122");
    expect(bundleProposal.agency_promo_banners).toHaveLength(1);

    const internalPricingSrc = await readFile(
      new URL("../../components/tourism/studio/ProposalInternalPricingPanel.tsx", import.meta.url),
      "utf8",
    );
    expect(internalPricingSrc).toContain("border-success/60 bg-success/5");
    expect(internalPricingSrc).not.toContain("<Badge");

    const tokenRouteSrc = await readFile(
      new URL("../../routes/_store.proposta.$token.tsx", import.meta.url),
      "utf8",
    );
    expect(tokenRouteSrc).toContain("proposal.web_page?.whatsapp_phone || proposal.agent_whatsapp || proposal.agency_whatsapp");
  });

  it("EARS-HOCR-19 (Paridade Total dos OCRs: todos os extratores no Motor Híbrido + ExtractedTravelAdSchema null-safe)", async () => {
    const { ExtractedTravelAdSchema } = await import("@/services/travel-ai-extractor.functions");
    const { readFile } = await import("node:fs/promises");

    const parsed = ExtractedTravelAdSchema.parse({
      title: null,
      destination_city: "Maragogi",
      destination_country: null,
      hotels: [{ hotel_name: null, city: "Maragogi", nights_count: null }],
      transfers: [{ name: null, kind: null }],
      itinerary_days: [{ day_number: 1, title: null, description: null, included_meals: null }],
      inclusions: null,
      highlights: null,
    });
    expect(parsed.title).toBe("Pacote de Viagem");
    expect(parsed.destination_country).toBe("Brasil");
    expect(parsed.hotels[0]?.hotel_name).toBe("Hotel");
    expect(parsed.transfers[0]?.name).toBe("Traslado");
    expect(parsed.inclusions).toEqual([]);

    const filesToCheck = [
      "../multimodal-ocr.functions.ts",
      "../multimodal-onboarding.functions.ts",
      "../travel-lifecycle.functions.ts",
      "../whatsapp-media-intelligence.server.ts",
      "../travel-intent-ai.functions.ts",
    ];
    for (const rel of filesToCheck) {
      const src = await readFile(new URL(rel, import.meta.url), "utf8");
      expect(src).not.toContain('await import("./mechanical-document-extractor.server")');
      expect(src).toContain("sanitizeOcrPayloadDeep");
    }
  });
});
