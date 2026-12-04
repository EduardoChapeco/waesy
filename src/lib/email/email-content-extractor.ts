/**
 * email-content-extractor.ts — Extração Canônica de Texto & Firewall de Contexto IA para E-mails
 */

import { ContextAssembler } from "@/lib/ai/context-firewall";
import { cleanObfuscation } from "@/lib/ai/prompt-shield";
import { extractZipEntryBytes } from "@/lib/contracts/document-file-parser";
import type { EmailAttachmentInput } from "./email-security-scanner";

export function extractPlainTextFromEmailHtml(html: string | null | undefined): string {
  const raw = String(html || "");
  if (!raw.trim()) return "";

  return raw
    .replace(/<\s*(script|style|head|title|svg|noscript)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractSafeTextFromEmailAttachments(
  attachments: EmailAttachmentInput[],
): Promise<Array<{ filename: string; text: string }>> {
  const out: Array<{ filename: string; text: string }> = [];

  for (const att of attachments.slice(0, 5)) {
    const name = String(att.filename || "").toLowerCase();
    const mime = String(att.mimeType || "").toLowerCase();
    const bytes = att.bytes;
    if (!bytes || bytes.length === 0) continue;

    try {
      if (mime.startsWith("text/plain") || mime === "text/csv" || name.endsWith(".txt") || name.endsWith(".csv")) {
        const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 64000)).trim();
        if (text) out.push({ filename: att.filename, text: cleanObfuscation(text).slice(0, 4000) });
      } else if (name.endsWith(".docx") || mime.includes("wordprocessingml")) {
        const docXml = await extractZipEntryBytes(bytes, "word/document.xml").catch(() => null);
        if (docXml) {
          const xmlStr = new TextDecoder("utf-8", { fatal: false }).decode(docXml);
          const plain = xmlStr.replace(/<w:p[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (plain) out.push({ filename: att.filename, text: cleanObfuscation(plain).slice(0, 4000) });
        }
      } else if (name.endsWith(".pdf") || mime === "application/pdf") {
        // Basic ASCII/UTF-8 text stream extraction for lightweight PDFs (Edge-safe)
        const rawPdf = new TextDecoder("latin1").decode(bytes.subarray(0, 262144));
        const textMatches = rawPdf.match(/\(([^()\\]{3,120})\)\s*Tj/g) || [];
        const joined = textMatches
          .map((m) => m.replace(/^\(/, "").replace(/\)\s*Tj$/, ""))
          .join(" ")
          .trim();
        if (joined) out.push({ filename: att.filename, text: cleanObfuscation(joined).slice(0, 4000) });
      }
    } catch {
      // Ignore malformed attachment during passive text extraction
    }
  }

  return out;
}

export function buildSandboxedEmailAiContext(params: {
  storeId: string;
  fromEmail: string;
  subject: string;
  visibleText: string;
  attachmentTexts?: Array<{ filename: string; text: string }>;
  ocrTexts?: string[];
}) {
  const assembler = new ContextAssembler({
    currentUserId: "system-email-triage",
    currentWorkspaceId: params.storeId,
  });

  assembler.addChunk({
    id: "email-header-subject",
    source: "email",
    scope: "workspace",
    workspaceId: params.storeId,
    permission: "read:email",
    trustLevel: "untrusted",
    content: `Remetente: ${params.fromEmail}\nAssunto: ${params.subject}`,
  });

  assembler.addChunk({
    id: "email-body-visible",
    source: "email",
    scope: "workspace",
    workspaceId: params.storeId,
    permission: "read:email",
    trustLevel: "untrusted",
    content: params.visibleText.slice(0, 3500),
  });

  for (const [idx, att] of (params.attachmentTexts || []).entries()) {
    assembler.addChunk({
      id: `email-attachment-${idx}`,
      source: "file_upload",
      scope: "workspace",
      workspaceId: params.storeId,
      permission: "read:email",
      trustLevel: "untrusted",
      content: `[Anexo: ${att.filename}]\n${att.text.slice(0, 1500)}`,
    });
  }

  for (const [idx, ocr] of (params.ocrTexts || []).entries()) {
    assembler.addChunk({
      id: `email-image-ocr-${idx}`,
      source: "file_upload",
      scope: "workspace",
      workspaceId: params.storeId,
      permission: "read:email",
      trustLevel: "untrusted",
      content: `[Texto extraído de imagem ${idx + 1}]\n${ocr.slice(0, 1500)}`,
    });
  }

  return assembler.assemble();
}
