import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { inflateSync, inflateRawSync } from "node:zlib";
import { inferMimeTypeFromFileName, normalizeMultimodalMedia } from "@/lib/ai/multimodal-payload";

function hexToUtf16String(hex: string): string {
  let out = "";
  const normalized = hex.length % 2 === 1 ? `0${hex}` : hex;
  if (normalized.length <= 2) {
    const code = parseInt(normalized, 16);
    return code >= 32 ? String.fromCharCode(code) : (code === 10 || code === 13 || code === 9 ? " " : "");
  }
  for (let i = 0; i + 3 < normalized.length; i += 4) {
    const code = parseInt(normalized.substring(i, i + 4), 16);
    if (code >= 32 && code <= 65535) {
      out += String.fromCharCode(code);
    } else if (code === 10 || code === 13 || code === 9) {
      out += " ";
    }
  }
  return out;
}

function parseToUnicodeCMap(source: string, cmap: Map<string, string>): void {
  if (!source.includes("beginbfchar") && !source.includes("beginbfrange")) return;

  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let block: RegExpExecArray | null;
  while ((block = bfCharRegex.exec(source)) !== null) {
    const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRegex.exec(block[1])) !== null) {
      const srcHex = p[1].toLowerCase();
      const dstStr = hexToUtf16String(p[2]);
      if (dstStr) cmap.set(srcHex, dstStr);
    }
  }

  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((block = bfRangeRegex.exec(source)) !== null) {
    const lineRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]+)\])/g;
    let r: RegExpExecArray | null;
    while ((r = lineRegex.exec(block[1])) !== null) {
      const startCode = parseInt(r[1], 16);
      const endCode = parseInt(r[2], 16);
      const padLen = r[1].length;
      if (Number.isNaN(startCode) || Number.isNaN(endCode) || endCode < startCode || endCode - startCode > 2048) {
        continue;
      }
      if (r[3]) {
        const baseDst = parseInt(r[3], 16);
        for (let offset = 0; offset <= endCode - startCode; offset++) {
          const srcHex = (startCode + offset).toString(16).padStart(padLen, "0").toLowerCase();
          const dstHex = (baseDst + offset).toString(16).padStart(r[3].length, "0");
          const dstStr = hexToUtf16String(dstHex);
          if (dstStr) cmap.set(srcHex, dstStr);
        }
      } else if (r[4]) {
        const arrMatches = r[4].match(/<([0-9a-fA-F]+)>/g) || [];
        for (let offset = 0; offset < arrMatches.length && offset <= endCode - startCode; offset++) {
          const srcHex = (startCode + offset).toString(16).padStart(padLen, "0").toLowerCase();
          const dstHex = arrMatches[offset].slice(1, -1);
          const dstStr = hexToUtf16String(dstHex);
          if (dstStr) cmap.set(srcHex, dstStr);
        }
      }
    }
  }
}

function decodeHexPdfString(hex: string, cmap?: Map<string, string>): string {
  if (!hex) return "";
  const lowerHex = hex.toLowerCase();

  if (cmap && cmap.size > 0) {
    const step = lowerHex.length >= 4 && lowerHex.length % 4 === 0 ? 4 : 2;
    let mapped = "";
    let hits = 0;
    let total = 0;
    for (let i = 0; i + step <= lowerHex.length; i += step) {
      total += 1;
      const key = lowerHex.substring(i, i + step);
      const hit = cmap.get(key) ?? (step === 4 && key.startsWith("00") ? cmap.get(key.slice(2)) : undefined);
      if (hit !== undefined) {
        hits += 1;
        mapped += hit;
      }
    }
    if (total > 0 && hits / total >= 0.5 && mapped.trim().length > 0) {
      return mapped;
    }
  }

  // Se for múltiplo de 4 e parecer UTF-16BE (caractere nulo no byte alto ou BOM)
  if (hex.length >= 4 && (lowerHex.startsWith("feff") || lowerHex.startsWith("00"))) {
    let utf16 = "";
    const startIdx = lowerHex.startsWith("feff") ? 4 : 0;
    for (let i = startIdx; i < hex.length; i += 4) {
      const code = parseInt(hex.substring(i, i + 4), 16);
      if (code >= 32 && code <= 65535) {
        utf16 += String.fromCharCode(code);
      } else if (code === 10 || code === 13 || code === 9) {
        utf16 += " ";
      }
    }
    if (utf16.trim().length > 0) return utf16;
  }
  // Padrão ASCII / Latin1 de 2 dígitos hexadecimais
  let latin = "";
  for (let i = 0; i < hex.length; i += 2) {
    const code = parseInt(hex.substring(i, i + 2), 16);
    if (code >= 32 && code <= 255) {
      latin += String.fromCharCode(code);
    } else if (code === 10 || code === 13 || code === 9) {
      latin += " ";
    }
  }
  return latin;
}

function unescapePdfLiteralString(str: string): string {
  if (!str) return "";
  const unescaped = str
    // 1. Decodificar sequências octais \ddd (ex: \341 = á, \351 = é, \363 = ó, \347 = ç, \343 = ã, \040 = espaço)
    .replace(/\\([0-7]{1,3})/g, (_, oct) => {
      const code = parseInt(oct, 8);
      return String.fromCharCode(code);
    })
    // 2. Decodificar escapes de controle padrão do PDF
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\b/g, "\b")
    .replace(/\\f/g, "\f")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");

  // Suporte a strings literais UTF-16BE com BOM (\xFE\xFF)
  if (unescaped.length >= 4 && unescaped.charCodeAt(0) === 0xfe && unescaped.charCodeAt(1) === 0xff) {
    let utf16 = "";
    for (let i = 2; i + 1 < unescaped.length; i += 2) {
      const code = (unescaped.charCodeAt(i) << 8) | unescaped.charCodeAt(i + 1);
      if (code >= 32 && code <= 65535) {
        utf16 += String.fromCharCode(code);
      } else if (code === 10 || code === 13 || code === 9) {
        utf16 += " ";
      }
    }
    return utf16;
  }
  return unescaped;
}

function extractOuterStreamDictionary(streamHeader: string): string {
  const closeIdx = streamHeader.lastIndexOf(">>");
  if (closeIdx === -1) return streamHeader;
  let depth = 0;
  for (let i = closeIdx; i >= 1; i--) {
    if (streamHeader[i] === ">" && streamHeader[i - 1] === ">") {
      depth++;
      i--;
    } else if (streamHeader[i] === "<" && streamHeader[i - 1] === "<") {
      depth--;
      if (depth === 0) {
        return streamHeader.slice(i - 1, closeIdx + 2);
      }
      i--;
    }
  }
  const lastDictIdx = streamHeader.lastIndexOf("<<");
  return lastDictIdx !== -1 ? streamHeader.slice(lastDictIdx) : streamHeader;
}

export function isMeaningfulExtractedText(text: string, minAlnum = 40): boolean {
  if (!text) return false;
  const nonWs = text.replace(/\s+/g, "");
  if (nonWs.length < minAlnum) return false;
  const alnumMatches = nonWs.match(/[A-Za-zÀ-ÿ0-9]/g);
  const alnumCount = alnumMatches ? alnumMatches.length : 0;
  if (alnumCount < minAlnum) return false;
  const printableMatches = nonWs.match(/[A-Za-zÀ-ÿ0-9.,;:!?()[\]{}\-_/\\@#$%&*+=°ºª'"<>|]/g);
  const printableCount = printableMatches ? printableMatches.length : 0;
  return printableCount / nonWs.length >= 0.65;
}

function decodeAscii85(input: Buffer): Buffer | null {
  try {
    const str = input.toString("latin1").replace(/^\s*<~/, "").replace(/~>\s*$/, "");
    const out: number[] = [];
    let tuple = 0;
    let count = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code <= 32) continue;
      if (code === 122 && count === 0) {
        // 'z' represents four zero bytes
        out.push(0, 0, 0, 0);
        continue;
      }
      if (code < 33 || code > 117) return null;
      tuple = tuple * 85 + (code - 33);
      count++;
      if (count === 5) {
        out.push((tuple >>> 24) & 0xff, (tuple >>> 16) & 0xff, (tuple >>> 8) & 0xff, tuple & 0xff);
        tuple = 0;
        count = 0;
      }
    }
    if (count > 0) {
      for (let i = count; i < 5; i++) {
        tuple = tuple * 85 + 84;
      }
      for (let i = 0; i < count - 1; i++) {
        out.push((tuple >>> (24 - i * 8)) & 0xff);
      }
    }
    return Buffer.from(out);
  } catch {
    return null;
  }
}

function decompressPdfStream(rawStream: string, streamHeader: string): string | null {
  let buf: Buffer = Buffer.from(rawStream, "latin1");
  const hasAscii85 = /\/ASCII85Decode\b/.test(streamHeader);
  const hasFlate = /\/FlateDecode\b/.test(streamHeader);

  if (hasAscii85) {
    const decoded85 = decodeAscii85(buf);
    if (decoded85) buf = decoded85;
  }

  if (hasFlate || !hasAscii85) {
    try {
      return inflateSync(buf).toString("latin1");
    } catch {
      try {
        return inflateRawSync(buf).toString("latin1");
      } catch {
        return hasAscii85 ? buf.toString("latin1") : null;
      }
    }
  }
  return buf.toString("latin1");
}

function extractObjStmSubObjects(body: string, firstOffsetHint?: number): string[] {
  // /ObjStm begins with pairs of integers: objNum1 off1 objNum2 off2 ...
  const headerMatch = body.match(/^\s*((?:\d+\s+\d+\s+)+)/);
  if (!headerMatch) return [body];
  const headerLen = headerMatch[0].length;
  const startOffset =
    typeof firstOffsetHint === "number" && firstOffsetHint >= headerLen && firstOffsetHint < body.length
      ? firstOffsetHint
      : headerLen;
  const payload = body.slice(startOffset);
  return payload ? [payload, body] : [body];
}

export function countPdfPagesPureNode(pdfBuffer: Buffer): number {
  if (!pdfBuffer || pdfBuffer.length < 8) return 1;
  const sampleLimit = Math.min(pdfBuffer.length, 4 * 1024 * 1024);
  const ascii = pdfBuffer.subarray(0, sampleLimit).toString("latin1");
  const countMatches = [...ascii.matchAll(/\/Type\s*\/Pages\b[\s\S]{0,240}?\/Count\s+(\d+)/g)];
  if (countMatches.length > 0) {
    const counts = countMatches.map((m) => Number(m[1])).filter((n) => Number.isFinite(n) && n >= 1 && n <= 300);
    if (counts.length > 0) return Math.max(...counts);
  }
  const leafPages = ascii.match(/\/Type\s*\/Page\b(?!s)/g);
  return leafPages && leafPages.length > 0 ? Math.min(300, leafPages.length) : 1;
}

export function extractPdfTextPureNode(pdfBuffer: Buffer): string {
  const chunks: string[] = [];
  const rawLatin = pdfBuffer.toString("latin1");
  const streamRegex = /stream[ \t]*(?:\r\n|\n|\r)([\s\S]*?)(?:\r\n|\n|\r)?endstream/g;
  const cmap = new Map<string, string>();
  const contentSources: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(rawLatin)) !== null) {
    const streamHeaderStart = Math.max(0, match.index - 1024);
    const streamHeader = rawLatin.slice(streamHeaderStart, match.index);
    const effectiveHeader = extractOuterStreamDictionary(streamHeader);
    if (
      /\/Subtype\s*\/Image\b/.test(effectiveHeader) ||
      /\/Filter\s*(?:\[[^\]]*)?\/(?:DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)\b/.test(effectiveHeader)
    ) {
      continue;
    }

    const rawStream = match[1];
    if (rawStream.length > 4 * 1024 * 1024) {
      continue;
    }

    const decompressed = decompressPdfStream(rawStream, effectiveHeader);
    const body = decompressed ?? rawStream;

    if (/\/Type\s*\/ObjStm\b/.test(effectiveHeader)) {
      const firstMatch = effectiveHeader.match(/\/First\s+(\d+)/);
      const firstHint = firstMatch ? Number(firstMatch[1]) : undefined;
      for (const sub of extractObjStmSubObjects(body, firstHint)) {
        if (sub.includes("beginbfchar") || sub.includes("beginbfrange")) {
          parseToUnicodeCMap(sub, cmap);
        }
        if (sub.includes("Tj") || sub.includes("TJ") || sub.includes("BT")) {
          contentSources.push(sub);
        }
      }
      continue;
    }

    if (body.includes("beginbfchar") || body.includes("beginbfrange")) {
      parseToUnicodeCMap(body, cmap);
    } else if (body.includes("Tj") || body.includes("TJ") || body.includes("BT")) {
      contentSources.push(body);
    }
  }

  // Também verifica CMaps fora de streams comprimidos
  if (rawLatin.includes("beginbfchar") || rawLatin.includes("beginbfrange")) {
    parseToUnicodeCMap(rawLatin, cmap);
  }

  const extractStringsFromContent = (content: string) => {
    // Scanner espacial de operadores de texto (preserva linhas e colunas de tabelas Orinter/Infotera/CVC)
    const opRegex =
      /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")|<([0-9a-fA-F]+)>\s*(?:Tj|'|")|\[([^\]]+)\]\s*TJ|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:Td|TD)|-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm\b|(\bT\*|\bET\b|\bBT\b)/g;
    type TextSpan = { x: number; y: number; text: string; seq: number };
    const spans: TextSpan[] = [];
    let curX = 0;
    let curY = 0;
    let hasCoords = false;
    let seq = 0;
    let m: RegExpExecArray | null;
    while ((m = opRegex.exec(content)) !== null) {
      if (m[1] !== undefined) {
        const txt = unescapePdfLiteralString(m[1]);
        if (txt) spans.push({ x: curX, y: curY, text: txt, seq: seq++ });
      } else if (m[2] !== undefined) {
        const decoded = decodeHexPdfString(m[2], cmap);
        if (decoded) spans.push({ x: curX, y: curY, text: decoded, seq: seq++ });
      } else if (m[3] !== undefined) {
        const inner = m[3];
        const tokenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F]+)>|(-?\d+(?:\.\d+)?)/g;
        let sm: RegExpExecArray | null;
        const lineParts: string[] = [];
        while ((sm = tokenRegex.exec(inner)) !== null) {
          if (sm[1] !== undefined) {
            lineParts.push(unescapePdfLiteralString(sm[1]));
          } else if (sm[2] !== undefined) {
            const decoded = decodeHexPdfString(sm[2], cmap);
            if (decoded) lineParts.push(decoded);
          } else if (sm[3] !== undefined) {
            const kern = parseFloat(sm[3]);
            if (kern < -150) {
              lineParts.push(" ");
            }
          }
        }
        const joinedPart = lineParts.join("");
        if (joinedPart) spans.push({ x: curX, y: curY, text: joinedPart, seq: seq++ });
      } else if (m[4] !== undefined && m[5] !== undefined) {
        const dx = parseFloat(m[4]);
        const dy = parseFloat(m[5]);
        curX += dx;
        curY += dy;
        hasCoords = true;
      } else if (m[6] !== undefined && m[7] !== undefined) {
        curX = parseFloat(m[6]);
        curY = parseFloat(m[7]);
        hasCoords = true;
      } else if (m[8] === "T*") {
        curY -= 12;
      } else if (m[8] === "BT") {
        curX = 0;
        curY = 0;
      }
    }

    if (spans.length === 0) return;
    if (!hasCoords) {
      chunks.push(spans.map((s) => s.text).join(" "));
      chunks.push("\n");
      return;
    }

    // Agrupa spans pela mesma linha visual (tolerância de 3pt em Y) e ordena Y desc, X asc
    const sorted = [...spans].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
      if (Math.abs(a.x - b.x) > 1) return a.x - b.x;
      return a.seq - b.seq;
    });

    let currentLineY = sorted[0].y;
    let lineBuf: string[] = [];
    for (const sp of sorted) {
      if (Math.abs(sp.y - currentLineY) > 3) {
        if (lineBuf.length > 0) {
          chunks.push(lineBuf.join(" "));
          chunks.push("\n");
        }
        lineBuf = [sp.text];
        currentLineY = sp.y;
      } else {
        lineBuf.push(sp.text);
      }
    }
    if (lineBuf.length > 0) {
      chunks.push(lineBuf.join(" "));
      chunks.push("\n");
    }
  };

  for (const src of contentSources) {
    extractStringsFromContent(src);
  }

  // Fallback: Se streams inflados não forneceram texto suficiente, varre blocos BT ... ET no rawLatin
  if (chunks.length === 0) {
    const btRegex = /BT([\s\S]*?)ET/g;
    let btm: RegExpExecArray | null;
    while ((btm = btRegex.exec(rawLatin)) !== null) {
      if (btm[1].length <= 512 * 1024) {
        extractStringsFromContent(btm[1]);
      }
    }
  }

  const joined = chunks
    .join(" ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ");
  return normalizeText(joined);
}


const execFileAsync = promisify(execFile);

export interface MechanicalDocumentExtraction {
  method: "pdftotext" | "tesseract" | "pure_node" | "embedded_jpeg" | "unavailable";
  text: string;
  pageCount?: number;
  imageBuffer?: Buffer;
  imageMime?: string;
  imageBase64?: string;
  imagePages?: Array<{ mimeType: string; base64: string }>;
  metadata: Record<string, string | number | boolean | undefined>;
  needsVisionModel: boolean;
}

export function extractAllEmbeddedJpegsFromPdf(pdfBuffer: Buffer, maxImages = 5): Buffer[] {
  const soi = Buffer.from([0xff, 0xd8, 0xff]);
  const eoi = Buffer.from([0xff, 0xd9]);
  const results: Buffer[] = [];
  const seenSignatures = new Set<string>();

  let startIdx = pdfBuffer.indexOf(soi);
  while (startIdx !== -1 && results.length < maxImages) {
    const endIdx = pdfBuffer.indexOf(eoi, startIdx + 3);
    if (endIdx === -1) break;
    const jpegLen = endIdx + 2 - startIdx;
    if (jpegLen >= 8192 && jpegLen <= 12 * 1024 * 1024) {
      const slice = pdfBuffer.subarray(startIdx, endIdx + 2);
      const sig = `${jpegLen}:${slice.subarray(0, 32).toString("hex")}:${slice.subarray(Math.max(0, jpegLen - 32)).toString("hex")}`;
      if (!seenSignatures.has(sig)) {
        seenSignatures.add(sig);
        results.push(slice);
      }
    }
    startIdx = pdfBuffer.indexOf(soi, endIdx + 2);
  }
  return results;
}

export function extractFirstEmbeddedJpegFromPdf(pdfBuffer: Buffer): Buffer | null {
  return extractAllEmbeddedJpegsFromPdf(pdfBuffer, 1)[0] ?? null;
}

function normalizeText(value: string): string {
  return value
    .replace(new RegExp(String.fromCharCode(0), "g"), "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extração local, sem provider externo. Falhas retornam indisponibilidade explícita;
 * nunca são mascaradas por texto inventado.
 */
export async function extractDocumentMechanically(input: {
  base64: string;
  mimeType: string;
  name?: string;
}): Promise<MechanicalDocumentExtraction> {
  const normMedia = normalizeMultimodalMedia({
    base64: input.base64 || "",
    mimeType: inferMimeTypeFromFileName(input.name, input.mimeType),
    filename: input.name,
  });
  const resolvedMime = normMedia.mimeType;
  const allowedMimeTypes = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/tiff",
  ]);
  if (!allowedMimeTypes.has(resolvedMime)) {
    return { method: "unavailable", text: "", metadata: { reason: "unsupported_mime_type", mimeType: resolvedMime }, needsVisionModel: true };
  }
  const bytes = Buffer.from(normMedia.base64, "base64");
  if (!bytes.length) {
    return { method: "unavailable", text: "", metadata: { reason: "empty_file" }, needsVisionModel: true };
  }
  if (bytes.length > 25 * 1024 * 1024) {
    return { method: "unavailable", text: "", metadata: { reason: "file_too_large", maxBytes: 25 * 1024 * 1024 }, needsVisionModel: true };
  }

  const isPdf = resolvedMime === "application/pdf" || bytes.subarray(0, 1024).includes("%PDF-");
  if (isPdf) {
    const pageCount = countPdfPagesPureNode(bytes);
    const isEncrypted = /\/Encrypt\b/.test(bytes.subarray(0, Math.min(bytes.length, 512 * 1024)).toString("latin1"));
    // Via Rápida em Memória (<10ms): decodifica streams + ObjStm + ASCII85 + ToUnicode CMap sem spawnar processos nem I/O em disco
    const pureText = extractPdfTextPureNode(bytes);
    if (isMeaningfulExtractedText(pureText)) {
      return {
        method: "pure_node",
        text: pureText,
        pageCount,
        metadata: {
          fileName: input.name,
          mimeType: input.mimeType,
          extractedCharacters: pureText.length,
          engine: "pure_node_cmap_zlib_objstm",
          encrypted: isEncrypted,
        },
        needsVisionModel: false,
      };
    }

    // Verifica se há imagens JPEG embutidas (multi-página) antes de tentar binários externos (indisponíveis em Workers)
    const embeddedJpegs = extractAllEmbeddedJpegsFromPdf(bytes, 5);
    if (embeddedJpegs.length > 0) {
      const imagePages = embeddedJpegs.map((buf) => ({
        mimeType: "image/jpeg",
        base64: buf.toString("base64"),
      }));
      return {
        method: "embedded_jpeg",
        text: pureText,
        pageCount,
        imageBuffer: embeddedJpegs[0],
        imageMime: "image/jpeg",
        imageBase64: imagePages[0].base64,
        imagePages,
        metadata: {
          fileName: input.name,
          mimeType: input.mimeType,
          engine: "embedded_jpeg_stream",
          jpegCount: embeddedJpegs.length,
          jpegBytes: embeddedJpegs[0].length,
          encrypted: isEncrypted,
        },
        needsVisionModel: true,
      };
    }
  }

  // Fallback opcional para binários locais (somente quando sistema operacional suportar fs/child_process com binários instalados)
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "waesy-doc-"));
    const extension = isPdf ? ".pdf" : ".img";
    const source = join(dir, `source${extension}`);
    const output = join(dir, "extracted.txt");
    await writeFile(source, bytes, { mode: 0o600 });
    if (isPdf) {
      const pageCount = countPdfPagesPureNode(bytes);
      try {
        const { stdout: info } = await execFileAsync("pdfinfo", [source], { timeout: 10_000, maxBuffer: 256 * 1024 });
        const pages = info.match(/^Pages:\s+(\d+)/m)?.[1];
        if (pages && Number(pages) > 100) {
          return { method: "unavailable", text: "", pageCount: Number(pages), metadata: { fileName: input.name, mimeType: input.mimeType, reason: "page_limit_exceeded" }, needsVisionModel: true };
        }
        await execFileAsync("pdftotext", ["-layout", "-enc", "UTF-8", source, output], { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 });
        const text = normalizeText(await readFile(output, "utf8"));
        const hasText = isMeaningfulExtractedText(text);
        return {
          method: "pdftotext",
          text,
          pageCount: pages ? Number(pages) : pageCount,
          metadata: { fileName: input.name, mimeType: input.mimeType, extractedCharacters: text.length },
          needsVisionModel: !hasText,
        };
      } catch (error) {
        return {
          method: "unavailable",
          text: "",
          pageCount,
          metadata: {
            fileName: input.name,
            mimeType: input.mimeType,
            reason: error instanceof Error ? error.message.slice(0, 160) : "pdf_engine_failed",
          },
          needsVisionModel: true,
        };
      }
    }

    try {
      await execFileAsync("tesseract", [source, output.replace(/\.txt$/, ""), "-l", "por+eng"], { timeout: 45_000, maxBuffer: 2 * 1024 * 1024 });
      const text = normalizeText(await readFile(output, "utf8"));
      return {
        method: "tesseract",
        text,
        metadata: { fileName: input.name, mimeType: input.mimeType, extractedCharacters: text.length },
        needsVisionModel: text.length < 40,
      };
    } catch (error) {
      return {
        method: "unavailable",
        text: "",
        metadata: { fileName: input.name, mimeType: input.mimeType, reason: error instanceof Error ? error.message.slice(0, 160) : "ocr_engine_unavailable" },
        needsVisionModel: true,
      };
    }
  } catch (fsErr) {
    return {
      method: "unavailable",
      text: "",
      pageCount: isPdf ? countPdfPagesPureNode(bytes) : undefined,
      metadata: {
        fileName: input.name,
        mimeType: input.mimeType,
        reason: fsErr instanceof Error ? fsErr.message.slice(0, 160) : "workers_fs_unavailable",
      },
      needsVisionModel: true,
    };
  } finally {
    if (dir) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
