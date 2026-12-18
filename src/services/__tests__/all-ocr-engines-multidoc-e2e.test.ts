import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  executeUnifiedAiCall: vi.fn(),
  extractDocumentMechanically: vi.fn(),
  getServerIdentity: vi.fn(),
  requireStaff: vi.fn(),
  assertStoreAccess: vi.fn(),
  requireStoreModuleAccess: vi.fn(),
  enforceRateLimit: vi.fn(),
  supabaseFrom: vi.fn(),
  supabaseRpc: vi.fn(),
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
  requireStaff: mocks.requireStaff,
  assertStoreAccess: mocks.assertStoreAccess,
}));

vi.mock("@/lib/auth-guards.server", () => ({
  requireStoreModuleAccess: mocks.requireStoreModuleAccess,
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: mocks.enforceRateLimit,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: mocks.supabaseFrom,
    rpc: mocks.supabaseRpc,
  }),
}));

import {
  extractIdentityDocumentOcr,
  parseUniversalDocumentOCR,
} from "@/services/multimodal-ocr.functions";
import {
  OperatorQuoteExtractionResultSchema,
  processBoletoOcr,
  processOperatorQuoteOcr,
} from "@/services/travel-operator-ocr.functions";
import {
  extractContractDataFromOcr,
  extractContractPackageFromOcrBatch,
} from "@/services/contracts.functions";
import {
  ParseTravelMediaInputSchema,
  parseTravelMediaAI,
} from "@/services/travel-ai-extractor.functions";
import {
  LARGE_FAST_TEXT_THRESHOLD_CHARS,
  prepareHybridDocumentBatch,
} from "@/services/hybrid-document-ocr.server";
import { normalizeFlexibleDateToIso } from "@/lib/travel/trip-dates";

const STORE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

function makeSupabaseStub() {
  const resolvedList = { data: [], error: null };
  const chain: any = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    is: vi.fn(() => chain),
    ilike: vi.fn(() => chain),
    or: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
    single: vi.fn(() => Promise.resolve({ data: null, error: null })),
    insert: vi.fn(() => Promise.resolve({ data: null, error: null })),
    update: vi.fn(() => chain),
    then: (resolve: any, reject?: any) => Promise.resolve(resolvedList).then(resolve, reject),
  };
  return chain;
}

describe("Auditoria Forense OCR Multi-Documento — Todos os Motores da Plataforma", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const staffIdentity = { id: USER_ID, store_id: STORE_ID, role: "owner" };
    mocks.getServerIdentity.mockResolvedValue(staffIdentity);
    mocks.requireStaff.mockResolvedValue(staffIdentity);
    mocks.requireStoreModuleAccess.mockResolvedValue(undefined);
    mocks.enforceRateLimit.mockReturnValue(undefined);
    mocks.supabaseFrom.mockImplementation(() => makeSupabaseStub());
    mocks.supabaseRpc.mockResolvedValue({ data: { success: true }, error: null });
  });

  describe("1. Regressão P0: extractIdentityDocumentOcr (estava quebrado com import inexistente e schema sem ())", () => {
    it("extrai RG/CNH com campos maiúsculos/null via runHybridJsonDocumentOcr sem lançar crash", async () => {
      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "pure_node",
        text: "CARTEIRA NACIONAL DE HABILITACAO NOME JULIANA CASSOL CPF 12345678901 NASCIMENTO 1990-05-14",
        pageCount: 1,
        metadata: {},
        needsVisionModel: false,
      });
      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        parsedJson: {
          full_name: "JULIANA CASSOL",
          document_type: "CNH",
          document_number: 12345678901,
          cpf: "123.456.789-01",
          rg: null,
          birth_date: "1990-05-14",
          nationality: "Brasileira",
          confidence: "HIGH",
        },
        text: "{}",
      });

      const res = await (extractIdentityDocumentOcr as any)({
        data: {
          base64: "data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAA==",
          mimeType: "image/jpeg",
          fileName: "cnh.jpg",
        },
      });

      expect(res.full_name).toBe("JULIANA CASSOL");
      expect(res.document_type).toBe("cnh");
      expect(res.document_number).toBe("12345678901");
      expect(res.confidence).toBe("high");
    });

    it("bloqueia chamada não autenticada em extractIdentityDocumentOcr (teste negativo)", async () => {
      mocks.getServerIdentity.mockResolvedValueOnce(null);
      await expect(
        (extractIdentityDocumentOcr as any)({
          data: { base64: "AAAAAAAAAAAAAAAAAAAAAA==", mimeType: "image/jpeg" },
        }),
      ).rejects.toThrow(/Autenticação/i);
    });
  });

  describe("2. Propostas & Cotações (processOperatorQuoteOcr): multi-documento + >16KB Gemini + coerção Zod", () => {
    it("tolera números, arrays de regras, idades com texto e confidence textual no OperatorQuoteExtractionResultSchema", () => {
      const hostileAiJson = {
        operator_name: "Orinter",
        quote_reference_number: 998877,
        client_phone: 5549999998888,
        client_document: 12345678901,
        destination: "Maragogi",
        adults_count: 2,
        children_count: 1,
        children_ages: [7, "8 anos", "inválido"],
        cancellation_rules: ["Multa de 20% até 15 dias", "Sem reembolso no-show"],
        hotel_policies: ["Check-in 15h", "Check-out 12h"],
        confidence_by_field: {
          destination: "high",
          gross_price_cents: 0.98,
          client_name: "medium",
          unknown: "lixo",
        },
        hotels: [
          {
            hotel_name: "Grand Oca Maragogi",
            stars: 5,
            board_basis: ["All Inclusive"],
            room_policies: ["Criança até 12 anos cortesia"],
          },
        ],
      };

      const parsed = OperatorQuoteExtractionResultSchema.parse(hostileAiJson);
      expect(parsed.quote_reference_number).toBe("998877");
      expect(parsed.client_phone).toBe("5549999998888");
      expect(parsed.children_ages).toEqual([7, 8]);
      expect(parsed.cancellation_rules).toContain("Multa de 20%");
      expect(parsed.cancellation_rules).toContain("Sem reembolso");
      expect(parsed.confidence_by_field?.destination).toBe(0.95);
      expect(parsed.confidence_by_field?.gross_price_cents).toBe(0.98);
      expect(parsed.confidence_by_field?.client_name).toBe(0.7);
      expect(parsed.hotels?.[0]?.board_basis).toBe("All Inclusive");
    });

    it("consolida múltiplos arquivos (files[]) em lote e envia direto ao Gemini quando texto > 16KB", async () => {
      const hugeChunk = "Orinter Cotacao Maragogi ".repeat(450); // > 11KB por arquivo -> > 22KB total
      mocks.extractDocumentMechanically
        .mockResolvedValueOnce({
          method: "pure_node",
          text: `Aereo LATAM XAP->MCZ ${hugeChunk}`,
          pageCount: 2,
          metadata: {},
          needsVisionModel: false,
        })
        .mockResolvedValueOnce({
          method: "pure_node",
          text: `Hotel Grand Oca Maragogi All Inclusive ${hugeChunk}`,
          pageCount: 2,
          metadata: {},
          needsVisionModel: false,
        });

      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          operator_name: "Orinter",
          quote_reference_number: 653720,
          destination: "Maragogi",
          travel_start: "2027-06-02",
          travel_end: "2027-06-07",
          adults_count: 2,
          children_count: 1,
          children_ages: [6],
          gross_price_cents: 1918832,
          hotels: [{ hotel_name: "Grand Oca Maragogi Beach & Leisure Resort", board_basis: "All Inclusive" }],
        },
        text: "{}",
      });

      const res = await (processOperatorQuoteOcr as any)({
        data: {
          files: [
            {
              fileBase64: Buffer.from("%PDF-1.4\nAereo").toString("base64"),
              fileMime: "application/pdf",
              fileName: "aereo-latam.pdf",
            },
            {
              fileBase64: Buffer.from("%PDF-1.4\nHotel").toString("base64"),
              fileMime: "application/pdf",
              fileName: "hotel-grand-oca.pdf",
            },
          ],
          storeId: STORE_ID,
        },
      });

      expect(res.success).toBe(true);
      expect(res.source).toBe("llm_multimodal");
      expect(res.data.destination).toBe("Maragogi");
      expect(res.data.gross_price_cents).toBe(1918832);
      // Como o texto combinado excede 16KB, NÃO deve desperdiçar chamada no Groq fast_json
      expect(mocks.executeUnifiedAiCall).toHaveBeenCalledTimes(1);
      expect(mocks.executeUnifiedAiCall).toHaveBeenCalledWith(
        expect.objectContaining({
          preferredProvider: "gemini",
          taskType: "ocr",
        }),
      );
      const sentImages = mocks.executeUnifiedAiCall.mock.calls[0][0].images;
      expect(sentImages).toHaveLength(2);
    });
  });

  describe("3. Boletos (processBoletoOcr) & Universal OCR (parseUniversalDocumentOCR): multi-doc até 12 arquivos", () => {
    it("processBoletoOcr consolida múltiplos PDFs de parcelas em lote", async () => {
      mocks.extractDocumentMechanically
        .mockResolvedValueOnce({
          method: "pure_node",
          text: "Boleto Parcela 01/02 Vencimento 10/05/2027 Valor R$ 1.500,00 Banco Itau",
          pageCount: 1,
          metadata: {},
          needsVisionModel: false,
        })
        .mockResolvedValueOnce({
          method: "pure_node",
          text: "Boleto Parcela 02/02 Vencimento 10/06/2027 Valor R$ 1.500,00 Banco Itau",
          pageCount: 1,
          metadata: {},
          needsVisionModel: false,
        });

      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        parsedJson: {
          beneficiary_name: "Excelência Tour",
          payer_name: "Juliana Cassol",
          total_amount_cents: 300000,
          total_installments: 2,
          installments: [
            { installment_number: 1, total_installments: 2, due_date: "2027-05-10", amount_cents: 150000, bank_name: "Itaú" },
            { installment_number: 2, total_installments: 2, due_date: "2027-06-10", amount_cents: 150000, bank_name: "Itaú" },
          ],
        },
        text: "{}",
      });

      const res = await (processBoletoOcr as any)({
        data: {
          files: [
            { fileBase64: Buffer.from("%PDF-1.4\nB1").toString("base64"), fileMime: "application/pdf", fileName: "parcela1.pdf" },
            { fileBase64: Buffer.from("%PDF-1.4\nB2").toString("base64"), fileMime: "application/pdf", fileName: "parcela2.pdf" },
          ],
        },
      });

      expect(res.success).toBe(true);
      expect(res.data.installments).toHaveLength(2);
      expect(res.data.total_amount_cents).toBe(300000);
    });

    it("parseUniversalDocumentOCR aceita 6+ arquivos (até 12) sem modelOverride hardcoded e roteia >16KB ao Gemini", async () => {
      const sixFiles = Array.from({ length: 6 }, (_, i) => ({
        base64: Buffer.from(`%PDF-1.4\nDoc ${i + 1}`).toString("base64"),
        mimeType: "application/pdf" as const,
        name: `doc-${i + 1}.pdf`,
      }));
      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "pure_node",
        text: "Conteudo extenso de voucher ".repeat(140), // ~3.8KB x 6 > 22KB
        pageCount: 1,
        metadata: {},
        needsVisionModel: false,
      });
      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          niche: "tourism",
          title: "Pacote Completo 6 Documentos",
          code: "PNR6X",
        },
        text: "{}",
      });

      const res = await (parseUniversalDocumentOCR as any)({
        data: { files: sixFiles, nicheHint: "tourism" },
      });

      expect(res.title).toBe("Pacote Completo 6 Documentos");
      expect(mocks.executeUnifiedAiCall).toHaveBeenCalledTimes(1);
      const callOpts = mocks.executeUnifiedAiCall.mock.calls[0][0];
      expect(callOpts.preferredProvider).toBe("gemini");
      expect(callOpts.modelOverride).toBeUndefined();
      expect(callOpts.images).toHaveLength(6);
    });
  });

  describe("4. Contratos (extractContractDataFromOcr & extractContractPackageFromOcrBatch) + Flyers (parseTravelMediaAI)", () => {
    it("extractContractDataFromOcr remove data URI, sanitiza payload e normaliza documentType/confidence", async () => {
      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "none",
        text: "",
        pageCount: 1,
        metadata: {},
        needsVisionModel: true,
      });
      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          name: "Juliana Cassol",
          document: 12345678901,
          documentType: "RG",
          confidence: "HIGH",
          suggestedClauses: ["Multa rescisória de 15%"],
        },
        text: "{}",
      });

      const res = await (extractContractDataFromOcr as any)({
        data: {
          base64: "data:image/png;base64,iVBORw0KGgo=",
          mimeType: "image/png",
        },
      });

      expect(res.name).toBe("Juliana Cassol");
      expect(res.document).toBe("12345678901");
      expect(res.documentType).toBe("rg");
      expect(res.confidence).toBe("high");
      expect(res.suggestedClauses).toEqual(["Multa rescisória de 15%"]);
      const sentImg = mocks.executeUnifiedAiCall.mock.calls[0][0].images[0];
      expect(sentImg.base64).toBe("iVBORw0KGgo=");
    });

    it("extractContractPackageFromOcrBatch suporta até 12 arquivos e exclui a agência contratada", async () => {
      mocks.supabaseFrom.mockImplementation((table: string) => {
        const chain = makeSupabaseStub();
        if (table === "stores") {
          chain.maybeSingle = vi.fn(() =>
            Promise.resolve({
              data: { name: "Excelência Tour", cnpj: "11.222.333/0001-81", email: "agencia@excelencia.com" },
              error: null,
            }),
          );
        }
        return chain;
      });
      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "none",
        text: "",
        pageCount: 1,
        metadata: {},
        needsVisionModel: true,
      });
      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          payers: [
            { personType: "pj", name: "Excelência Tour", document: "11.222.333/0001-81" },
            { personType: "pf", name: "Juliana Cassol", document: "123.456.789-01", isAlsoTraveler: true },
          ],
          passengers: [{ name: "Juliana Cassol", document: "123.456.789-01", birthDate: "14/05/1990" }],
          package: { destination: "Maragogi", totalCents: 1918832, items: ["Grand Oca Maragogi"] },
        },
        text: "{}",
      });

      const res = await (extractContractPackageFromOcrBatch as any)({
        data: {
          files: [
            { base64: "data:application/pdf;base64,JVBERi0xLjQ=", mimeType: "application/pdf", fileName: "voucher.pdf" },
            { base64: "data:image/jpeg;base64,/9j/4AAQ", mimeType: "image/jpeg", fileName: "cnh.jpg" },
          ],
        },
      });

      expect(res.payers.some((p: any) => p.name.includes("Excelência Tour"))).toBe(false);
      expect(res.payers.some((p: any) => p.name.includes("Juliana Cassol"))).toBe(true);
      expect(res.package.totalCents).toBe(1918832);
    });

    it("parseTravelMediaAI aceita lote multi-documento files[] e preserva rejeição de input vazio", async () => {
      expect(ParseTravelMediaInputSchema.safeParse({}).success).toBe(false);
      expect(
        ParseTravelMediaInputSchema.safeParse({
          files: [
            { fileBase64: "AAAA", fileMime: "image/jpeg", fileName: "print1.jpg" },
            { fileBase64: "BBBB", fileMime: "image/png", fileName: "print2.png" },
          ],
        }).success,
      ).toBe(true);

      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "none",
        text: "",
        pageCount: 1,
        metadata: {},
        needsVisionModel: true,
      });
      mocks.executeUnifiedAiCall.mockResolvedValue({
        provider: "gemini",
        model: "gemini-2.5-flash",
        parsedJson: {
          title: "Maragogi All Inclusive",
          destination_city: "Maragogi",
          transport_type: "air",
          price_cents: 459000,
          highlights: ["All Inclusive", "Aéreo incluso"],
        },
        text: "{}",
      });

      const res = await (parseTravelMediaAI as any)({
        data: {
          files: [
            { fileBase64: "AAAA", fileMime: "image/jpeg", fileName: "print1.jpg" },
            { fileBase64: "BBBB", fileMime: "image/png", fileName: "print2.png" },
          ],
        },
      });

      expect(res.success).toBe(true);
      expect(res.data.destination_city).toBe("Maragogi");
      expect(mocks.executeUnifiedAiCall.mock.calls[0][0].images).toHaveLength(2);
    });
  });

  describe("5. Utilitários Compartilhados e Garantias Estruturais de UI", () => {
    it("prepareHybridDocumentBatch sinaliza preferVisionDirectly acima de 16KB", async () => {
      mocks.extractDocumentMechanically.mockResolvedValue({
        method: "pure_node",
        text: "A".repeat(LARGE_FAST_TEXT_THRESHOLD_CHARS + 500),
        pageCount: 3,
        metadata: {},
        needsVisionModel: false,
      });

      const batch = await prepareHybridDocumentBatch([
        { base64: Buffer.from("%PDF-1.4\nBig").toString("base64"), mimeType: "application/pdf", fileName: "big.pdf" },
      ]);

      expect(batch.allMechanicallyReadable).toBe(true);
      expect(batch.preferVisionDirectly).toBe(true);
    });

    it("normalizeFlexibleDateToIso converte datas BR/ISO/PT corretamente sem erro de tipo", () => {
      expect(normalizeFlexibleDateToIso("2027-06-02")).toBe("2027-06-02");
      expect(normalizeFlexibleDateToIso("02/06/2027")).toBe("2027-06-02");
      expect(normalizeFlexibleDateToIso("02 de junho de 2027")).toBe("2027-06-02");
      expect(normalizeFlexibleDateToIso("2027-06")).toBeNull();
    });

    it("garante upload múltiplo (multiple) em todas as UIs de OCR e elimina bug TDZ de proposalHotels", async () => {
      const [
        unifiedWorkspaceSrc,
        dossierSrc,
        newTripSrc,
        tripDetailSrc,
        reaccSrc,
        webBuilderSrc,
        flyerBannerSrc,
      ] = await Promise.all([
        readFile(new URL("../../components/tourism/unified-proposal-workspace.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../components/tourism/crm/TourismPipeCardDossier.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../components/tourism/trips/new-trip-sheet.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../routes/workspace.turismo.viagens.$id.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../routes/workspace.turismo.reacomodacao.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../components/tourism/studio/proposal-web-page-builder.tsx", import.meta.url), "utf8"),
        readFile(new URL("../../components/tourism/promotional-flyer/travel-ai-importer-banner.tsx", import.meta.url), "utf8"),
      ]);

      // 1. TDZ corrigido: const [proposalHotels, ...] vem ANTES de qualquer uso em useEffect
      const declIdx = unifiedWorkspaceSrc.indexOf("const [proposalHotels, setProposalHotels]");
      const refIdx = unifiedWorkspaceSrc.indexOf("proposalHotels.length");
      expect(declIdx).toBeGreaterThan(-1);
      expect(refIdx).toBeGreaterThan(declIdx);

      // 2. Todas as superfícies OCR têm input multiple
      expect(unifiedWorkspaceSrc).toMatch(/multiple[\s\S]{0,80}ref=\{ocrFileInputRef\}/);
      expect(dossierSrc).toMatch(/multiple[\s\S]{0,80}id="quote-ocr-file-input"/);
      expect(newTripSrc).toMatch(/ref=\{fileInputRef\}[\s\S]{0,200}multiple|multiple[\s\S]{0,200}ref=\{fileInputRef\}/);
      expect(tripDetailSrc).toMatch(/id="boleto-ocr-file"[\s\S]{0,200}multiple|multiple[\s\S]{0,200}id="boleto-ocr-file"/);
      expect(reaccSrc).toMatch(/id="reacc-ocr-input"[\s\S]{0,120}multiple/);
      expect(webBuilderSrc).toMatch(/multiple[\s\S]{0,80}accept="\.pdf,\.txt,application\/pdf,text\/plain"/);
      expect(flyerBannerSrc).toMatch(/multiple[\s\S]{0,80}accept="image\/\*,application\/pdf"/);
    });
  });
});
