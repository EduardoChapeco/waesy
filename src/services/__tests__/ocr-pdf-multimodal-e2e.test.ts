import { deflateSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  storageDownload: vi.fn(),
  supabaseFrom: vi.fn(),
  parseUniversalDocumentOCR: vi.fn(),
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

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    storage: {
      from: () => ({
        download: mocks.storageDownload,
      }),
    },
    from: mocks.supabaseFrom,
  }),
}));

vi.mock("@/services/multimodal-ocr.functions", () => ({
  parseUniversalDocumentOCR: mocks.parseUniversalDocumentOCR,
}));

import {
  buildAnthropicUserContent,
  buildOpenAiCompatibleUserContent,
  hasPdfInMedia,
  isKeyQuarantineWorthyStatus,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import {
  buildProviderStreamRequest,
  resolveCandidatesWithModelPreference,
} from "@/services/ai-core-gateway.functions";
import {
  extractAllEmbeddedJpegsFromPdf,
  extractDocumentMechanically,
  extractPdfTextPureNode,
} from "@/services/mechanical-document-extractor.server";
import {
  executeGuestCopilotMessageSchema,
  resolveCopilotAttachments,
} from "@/services/ai-conversations.functions";
import { toolIngestWhatsAppExpenseReceipt } from "@/services/whatsapp-corporate-travel-tools.server";

function encodeAscii85(input: Buffer): Buffer {
  const chars: number[] = [];
  for (let i = 0; i < input.length; i += 4) {
    const chunkLen = Math.min(4, input.length - i);
    let val = 0;
    for (let j = 0; j < 4; j++) {
      val = val * 256 + (j < chunkLen ? input[i + j] : 0);
    }
    if (chunkLen === 4 && val === 0) {
      chars.push(122);
      continue;
    }
    const digits = new Array<number>(5);
    for (let j = 4; j >= 0; j--) {
      digits[j] = (val % 85) + 33;
      val = Math.floor(val / 85);
    }
    for (let j = 0; j < chunkLen + 1; j++) {
      chars.push(digits[j]);
    }
  }
  return Buffer.from(`<~${String.fromCharCode(...chars)}~>`, "latin1");
}

describe("SPEC-20261130 — OCR, PDF & Visão Multimodal E2E", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("EARS-OCR-01: formata PDF nativamente para OpenAI/OpenRouter (file), Anthropic (document) e não quarentena HTTP 400/404", () => {
    const pdfB64 = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF").toString("base64");
    const norm = normalizeMultimodalMedia({ base64: pdfB64 });
    expect(norm.mimeType).toBe("application/pdf");
    expect(norm.isPdf).toBe(true);
    expect(hasPdfInMedia([{ base64: pdfB64 }])).toBe(true);

    const openAiParts = buildOpenAiCompatibleUserContent("Leia este contrato", [
      { mimeType: "application/pdf", base64: pdfB64, filename: "contrato.pdf" },
    ]);
    expect(openAiParts[1]).toEqual({
      type: "file",
      file: {
        filename: "contrato.pdf",
        file_data: `data:application/pdf;base64,${pdfB64}`,
      },
    });

    const anthropicParts = buildAnthropicUserContent("Leia este contrato", [
      { mimeType: "application/pdf", base64: pdfB64 },
    ]);
    expect(anthropicParts[0]).toEqual({
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: pdfB64,
      },
    });

    expect(isKeyQuarantineWorthyStatus(400)).toBe(false);
    expect(isKeyQuarantineWorthyStatus(404)).toBe(false);
    expect(isKeyQuarantineWorthyStatus(422)).toBe(false);
    expect(isKeyQuarantineWorthyStatus(401)).toBe(true);
    expect(isKeyQuarantineWorthyStatus(429)).toBe(true);
    expect(isKeyQuarantineWorthyStatus(503)).toBe(true);
  });

  it("EARS-OCR-01: gateway de chat com mídia remove Groq text-only e configura stream multimodal corretamente", () => {
    const chatWithMediaCandidates = resolveCandidatesWithModelPreference("chat", null, true);
    expect(chatWithMediaCandidates.some((c) => c.provider === "groq")).toBe(false);
    expect(chatWithMediaCandidates[0].provider).toBe("gemini");

    const pdfB64 = Buffer.from("%PDF-1.4\n%%EOF").toString("base64");
    const orReq = buildProviderStreamRequest({
      provider: "openrouter",
      model: "google/gemini-2.5-flash",
      rawKey: "sk-or-test",
      turns: [{ role: "user", content: "Resuma o PDF" }],
      images: [{ mimeType: "application/pdf", base64: pdfB64 }],
    });
    expect(orReq.body.plugins).toEqual([{ id: "file-parser", pdf: { engine: "pdf-text" } }]);
    expect(orReq.body.messages[0].content[1].type).toBe("file");

    const claudeReq = buildProviderStreamRequest({
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      rawKey: "sk-ant-test",
      turns: [{ role: "user", content: "Resuma o PDF" }],
      images: [{ mimeType: "application/pdf", base64: pdfB64 }],
    });
    expect(claudeReq.body.messages[0].content[0].type).toBe("document");
  });

  it("EARS-OCR-02: extrator pure-JS decodifica /ObjStm, /ASCII85Decode + /FlateDecode e extrai múltiplas páginas JPEG", async () => {
    const compressedContent = deflateSync(
      Buffer.from("BT /F1 12 Tf (Cotacao Maceio Total R$ 5.490,00 Passageiro Maria Silva) Tj ET", "latin1"),
    );
    const objStmPayload = Buffer.from(
      "1 0 BT /F1 10 Tf (Clausula Primeira Objeto do Contrato de Viagem Internacional) Tj ET",
      "latin1",
    );
    const compressedObjStm = deflateSync(objStmPayload);

    const ascii85Flate = encodeAscii85(
      deflateSync(Buffer.from("BT /F1 12 Tf (Voucher Confirmado Hotel Jatiuca) Tj ET", "latin1")),
    );

    const pdfMock = Buffer.concat([
      Buffer.from("%PDF-1.5\n1 0 obj\n<< /Type /Pages /Count 2 >>\nendobj\n2 0 obj\n<< /Filter [/FlateDecode] >>\nstream\n", "latin1"),
      compressedContent,
      Buffer.from("\nendstream\nendobj\n3 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >>\nstream\n", "latin1"),
      compressedObjStm,
      Buffer.from("\nendstream\nendobj\n4 0 obj\n<< /Filter [/ASCII85Decode /FlateDecode] >>\nstream\n", "latin1"),
      ascii85Flate,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);

    const extracted = extractPdfTextPureNode(pdfMock);
    expect(extracted).toContain("Cotacao Maceio Total R$ 5.490,00");
    expect(extracted).toContain("Clausula Primeira Objeto do Contrato");
    expect(extracted).toContain("Voucher Confirmado Hotel Jatiuca");

    // Multi-page JPEG PDF (2 distinct JPEGs > 8KB + 1 duplicate logo)
    const jpeg1 = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(9000, 0x11),
      Buffer.from([0xff, 0xd9]),
    ]);
    const jpeg2 = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(9500, 0x22),
      Buffer.from([0xff, 0xd9]),
    ]);
    const scannedPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Pages /Count 2 >>\nendobj\nstream\n", "latin1"),
      jpeg1,
      jpeg1, // duplicata deve ser deduplicada
      jpeg2,
      Buffer.from("\nendstream\n%%EOF", "latin1"),
    ]);

    const jpegs = extractAllEmbeddedJpegsFromPdf(scannedPdf, 5);
    expect(jpegs).toHaveLength(2);

    const mech = await extractDocumentMechanically({
      base64: scannedPdf.toString("base64"),
      mimeType: "application/pdf",
      name: "voucher-escaneado.pdf",
    });
    expect(mech.method).toBe("embedded_jpeg");
    expect(mech.pageCount).toBe(2);
    expect(mech.imagePages).toHaveLength(2);
    expect(mech.needsVisionModel).toBe(true);
  });

  it("EARS-OCR-03: resolveCopilotAttachments baixa de bucket privado e encaminha PDF escaneado sem JPEG para visão multimodal", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    const scannedFlatePdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n2 0 obj\n<< /Subtype /Image /Filter /FlateDecode >>\nstream\n", "latin1"),
      Buffer.from([0x78, 0x9c, 0x01, 0x02, 0x03]),
      Buffer.from("\nendstream\n%%EOF", "latin1"),
    ]);

    // Simula fetch HTTP falhando com 400 (bucket privado) e storage.download retornando o PDF
    const mockFetch = vi.fn().mockResolvedValue(new Response("Bucket not public", { status: 400 }));
    mocks.storageDownload.mockResolvedValue({
      data: new Blob([scannedFlatePdf], { type: "application/pdf" }),
      error: null,
    });

    const resolved = await resolveCopilotAttachments(
      ["https://example.supabase.co/storage/v1/object/public/copilot-uploads/tenants/t1/doc.pdf"],
      mockFetch as unknown as typeof fetch,
    );

    expect(mocks.storageDownload).toHaveBeenCalledWith("tenants/t1/doc.pdf");
    expect(resolved.images).toHaveLength(1);
    expect(resolved.images[0].mimeType).toBe("application/pdf");
    expect(resolved.notes).toHaveLength(0);

    const drawerParsed = executeGuestCopilotMessageSchema.safeParse({
      message: "Analise este contrato de " + "x".repeat(2500),
      attachments: ["https://example.supabase.co/storage/v1/object/sign/copilot-uploads/a.pdf?token=123"],
    });
    expect(drawerParsed.success).toBe(true);
  });

  it("EARS-OCR-05: toolIngestWhatsAppExpenseReceipt baixa imagem/PDF real e mapeia campos canônicos de UniversalOcrResult", async () => {
    const fakePdfBytes = Buffer.from("%PDF-1.4\n%%EOF");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(fakePdfBytes, {
        status: 200,
        headers: { "content-type": "application/pdf" },
      }),
    ) as unknown as typeof fetch;

    mocks.parseUniversalDocumentOCR.mockResolvedValue({
      niche: "tourism",
      title: "Recibo Hotel",
      companyName: "Hotel Copacabana Palace",
      participants: ["Carlos Dias"],
      sections: [],
      rules: [],
      emergencyContacts: [],
      financials: { totalCents: 189000 },
      hotel: { name: "Hotel Copacabana Palace" },
      confidence: "high",
    });

    const insertChain: any = {
      select: vi.fn(() => insertChain),
      single: vi.fn().mockResolvedValue({ data: { id: "exp-1" }, error: null }),
    };
    mocks.supabaseFrom.mockReturnValue({
      insert: vi.fn(() => insertChain),
    });

    try {
      const res = await toolIngestWhatsAppExpenseReceipt({
        companyId: "comp-1",
        travelerId: "trav-1",
        imageUrl: "https://cdn.waesy.test/recibo.pdf",
      });

      expect(res.success).toBe(true);
      expect(res.expenseId).toBe("exp-1");
      expect(res.merchantName).toBe("Hotel Copacabana Palace");
      expect(res.category).toBe("hospedagem");
      expect(mocks.parseUniversalDocumentOCR).toHaveBeenCalledWith({
        data: {
          files: [{ base64: fakePdfBytes.toString("base64"), mimeType: "application/pdf" }],
          nicheHint: "tourism",
          contextHint: "Comprovante de despesa corporativa",
        },
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
