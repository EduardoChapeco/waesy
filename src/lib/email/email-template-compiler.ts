/**
 * email-template-compiler.ts — Compilador HTML Table-Safe (Gmail/Outlook) para Templates & OmniBuilder
 */

import { sanitizeEmailHtml } from "./email-html-sanitizer";
import { renderEmailTemplateVariables } from "./email-correlation";
import { extractPlainTextFromEmailHtml } from "./email-content-extractor";

export interface EmailBuilderBlock {
  id: string;
  type: "header" | "text" | "cta" | "divider" | "footer";
  title?: string;
  content?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  brandColor?: string;
}

function escapeHtmlBasic(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Compila blocos do OmniBuilder / Email Studio em HTML table-based compatível com Gmail, Outlook e Apple Mail.
 */
export function compileEmailBlocksToTableHtml(params: {
  blocks: EmailBuilderBlock[];
  brandName?: string;
  unsubscribeUrl?: string | null;
}): { html: string; text: string } {
  const rows = params.blocks.map((block) => {
    if (block.type === "header") {
      return `<tr><td style="padding:24px 24px 12px 24px;border-bottom:1px solid #e5e7eb;"><h1 style="margin:0;font-size:20px;line-height:1.3;color:#111827;font-family:Inter,Arial,sans-serif;">${escapeHtmlBasic(block.title || params.brandName || "Comunicado")}</h1></td></tr>`;
    }
    if (block.type === "text") {
      const paragraphs = escapeHtmlBasic(block.content || "").replace(/\n/g, "<br/>");
      return `<tr><td style="padding:16px 24px;font-size:15px;line-height:1.6;color:#374151;font-family:Inter,Arial,sans-serif;">${paragraphs}</td></tr>`;
    }
    if (block.type === "cta" && block.buttonLabel && block.buttonUrl) {
      const safeColor = /^#[0-9a-f]{3,6}$/i.test(block.brandColor || "") ? block.brandColor! : "#2563eb";
      return `<tr><td style="padding:16px 24px;" align="left"><a href="${escapeHtmlBasic(block.buttonUrl)}" style="display:inline-block;padding:12px 20px;background-color:${safeColor};color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;font-family:Inter,Arial,sans-serif;">${escapeHtmlBasic(block.buttonLabel)}</a></td></tr>`;
    }
    if (block.type === "divider") {
      return `<tr><td style="padding:8px 24px;"><hr style="border:none;border-top:1px solid #e5e7eb;margin:0;" /></td></tr>`;
    }
    if (block.type === "footer") {
      const unsub = params.unsubscribeUrl
        ? ` · <a href="${escapeHtmlBasic(params.unsubscribeUrl)}" style="color:#6b7280;text-decoration:underline;">Cancelar inscrição</a>`
        : "";
      return `<tr><td style="padding:16px 24px 24px 24px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;font-family:Inter,Arial,sans-serif;">${escapeHtmlBasic(block.content || params.brandName || "")}${unsub}</td></tr>`;
    }
    return "";
  });

  const wrapped = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;padding:24px 12px;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">${rows.join("")}</table></td></tr></table>`;
  const clean = sanitizeEmailHtml(wrapped, { blockRemoteImages: false }).sanitizedHtml;
  const text = extractPlainTextFromEmailHtml(clean);
  return { html: clean, text };
}

export function renderEmailTemplateWithVariables(params: {
  subjectTemplate: string;
  bodyHtmlTemplate: string;
  bodyTextTemplate?: string | null;
  vars: Record<string, string | null | undefined>;
}): { subject: string; html: string; text: string } {
  const subject = renderEmailTemplateVariables(params.subjectTemplate, params.vars);
  const rawHtml = renderEmailTemplateVariables(params.bodyHtmlTemplate, params.vars);
  const html = sanitizeEmailHtml(rawHtml, { blockRemoteImages: false }).sanitizedHtml;
  const text = params.bodyTextTemplate
    ? renderEmailTemplateVariables(params.bodyTextTemplate, params.vars)
    : extractPlainTextFromEmailHtml(html);

  return { subject, html, text };
}
