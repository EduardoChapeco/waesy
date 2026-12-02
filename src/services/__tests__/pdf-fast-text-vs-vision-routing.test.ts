import { describe, expect, it } from "vitest";
import zlib from "node:zlib";
import {
  extractDocumentMechanically,
  extractPdfTextPureNode,
  isMeaningfulExtractedText,
} from "../mechanical-document-extractor.server";
import { extractPdfTextBestEffort } from "../ai-conversations.functions";

function buildToUnicodeCMapPdf(text: string): Buffer {
  // Mapeia cada caractere único para glyph IDs 0001..N via beginbfchar + beginbfrange
  const chars = Array.from(new Set(text.split("")));
  const charToHex = new Map<string, string>();
  const bfcharEntries: string[] = [];

  chars.forEach((ch, idx) => {
    const gid = (idx + 1).toString(16).padStart(4, "0");
    const unicode = ch.charCodeAt(0).toString(16).padStart(4, "0");
    charToHex.set(ch, gid);
    bfcharEntries.push(`<${gid}> <${unicode}>`);
  });

  const cmapStream = zlib.deflateSync(
    Buffer.from(
      `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
${bfcharEntries.length} beginbfchar
${bfcharEntries.join("\n")}
endbfchar
endcmap`,
      "latin1",
    ),
  );

  const encodedHex = text
    .split("")
    .map((ch) => charToHex.get(ch)!)
    .join("");
  const contentStream = zlib.deflateSync(
    Buffer.from(`BT /F1 12 Tf 72 720 Td <${encodedHex}> Tj ET`, "latin1"),
  );

  return Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj << /Filter /FlateDecode >>\nstream\n", "latin1"),
    cmapStream,
    Buffer.from("\nendstream\nendobj\n2 0 obj << /Filter /FlateDecode >>\nstream\n", "latin1"),
    contentStream,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
}

describe("PDF Fast Text-First vs Vision Routing", () => {
  it("extrai texto de PDF moderno com ToUnicode CMap e FlateDecode em memória (needsVisionModel=false)", async () => {
    const sampleQuote =
      "CVC Operadora Cotacao #99412 Destino: Maceio AL Hotel Jatiuca Resort 5 noites R$ 8.450,00";
    const pdfBuf = buildToUnicodeCMapPdf(sampleQuote);

    const pure = extractPdfTextPureNode(pdfBuf);
    expect(pure).toContain("CVC Operadora Cotacao #99412");
    expect(pure).toContain("Maceio AL");
    expect(isMeaningfulExtractedText(pure)).toBe(true);

    const mech = await extractDocumentMechanically({
      base64: pdfBuf.toString("base64"),
      mimeType: "application/pdf",
      name: "greisson.pdf",
    });
    expect(mech.method).toBe("pure_node");
    expect(mech.needsVisionModel).toBe(false);
    expect(mech.text).toContain("Hotel Jatiuca Resort");

    const copilotText = await extractPdfTextBestEffort(pdfBuf);
    expect(copilotText).toContain("CVC Operadora Cotacao #99412");
  });

  it("identifica PDF escaneado com JPEG embutido e encaminha para visão computacional (needsVisionModel=true)", async () => {
    const fakeJpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(9000, 0x42),
      Buffer.from([0xff, 0xd9]),
    ]);
    const scannedPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj << /Subtype /Image >>\nstream\n", "latin1"),
      fakeJpeg,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);

    const mech = await extractDocumentMechanically({
      base64: scannedPdf.toString("base64"),
      mimeType: "application/pdf",
      name: "scan.pdf",
    });

    expect(mech.needsVisionModel).toBe(true);
    expect(mech.method).toBe("embedded_jpeg");
    expect(mech.imageBase64).toBeTruthy();
    expect(await extractPdfTextBestEffort(scannedPdf)).toBe("");
  });

  it("rejeita ruído binário como texto válido em isMeaningfulExtractedText", () => {
    const garbage = "\u0001\u0002\u0003\u0004\u0005\u0006\u0007\u0008\u0010\u0011".repeat(8);
    expect(isMeaningfulExtractedText(garbage)).toBe(false);
  });

  it("preserva quebras de linha Td/T*/ET e ignora streams de imagem DCTDecode sem travar", () => {
    const textStream = zlib.deflateSync(
      Buffer.from(
        "BT (Linha 1: Passageiro Joao Silva) Tj 0 -14 Td (Linha 2: Destino Florianopolis SC) Tj T* (Linha 3: Total R$ 3.200,00) Tj ET",
        "latin1",
      ),
    );
    const fakeImagePayload = Buffer.alloc(12000, 0x28); // cheio de '(' que causaria backtracking se não fosse pulado
    const mixedPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj << /Subtype /Image /Filter /DCTDecode >>\nstream\n", "latin1"),
      fakeImagePayload,
      Buffer.from("\nendstream\nendobj\n2 0 obj << /Filter /FlateDecode >>\nstream\n", "latin1"),
      textStream,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);

    const extracted = extractPdfTextPureNode(mixedPdf);
    expect(extracted).toContain("Linha 1: Passageiro Joao Silva\nLinha 2: Destino Florianopolis SC\nLinha 3: Total R$ 3.200,00");
  });

  it("preserva quebras de linha em operadores Tm (Chrome/React-PDF/iText)", () => {
    const tmStream = zlib.deflateSync(
      Buffer.from(
        "BT 1 0 0 1 72 700 Tm (Voo LA3410) Tj 1 0 0 1 72 684 Tm (Hotel Costao do Santinho) Tj ET",
        "latin1",
      ),
    );
    const tmPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj << /Filter /FlateDecode >>\nstream\n", "latin1"),
      tmStream,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);

    const extracted = extractPdfTextPureNode(tmPdf);
    expect(extracted).toBe("Voo LA3410\nHotel Costao do Santinho");
  });
});
