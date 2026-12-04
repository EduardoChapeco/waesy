/**
 * proposal-card-renderer.server.ts — Renderizador Headless de Propostas Visuais (PNG/SVG) para WhatsApp
 * Compatível com Cloudflare Workers / Edge (uses safeEdgeFetch + TOKEN_HEX, zero Puppeteer local).
 */

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { formatMoney } from "@/lib/money";
import { escapeXml } from "@/lib/sanitize";
import { safeEdgeFetch } from "@/lib/safe-edge-fetch";

export interface ProposalVisualCardInput {
  storeName: string;
  title: string;
  destination: string;
  customerName: string;
  totalPriceCents: number;
  installmentLabel?: string | null;
  highlights?: string[];
  validUntilLabel?: string | null;
  proposalUrl: string;
  publicToken: string;
  brandAccentHex?: string | null;
}

export interface RenderedProposalVisualCard {
  mediaUrl: string | null;
  storagePath: string | null;
  format: "png" | "svg";
  mimeType: "image/png" | "image/svg+xml";
  svgMarkup: string;
}

function isSafeHexColor(value?: string | null): string {
  const clean = String(value || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  return TOKEN_HEX.blue600;
}

function truncateLine(text: string, maxLen: number): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Gera card editorial 1080x1350 em SVG vetorial XML-escaped (pronto para rasterização PNG headless
 * ou renderização direta em alta definição).
 */
export function buildProposalCardSvg(input: ProposalVisualCardInput): string {
  const accent = isSafeHexColor(input.brandAccentHex);
  const bgDark = TOKEN_HEX.neutral950;
  const surface = TOKEN_HEX.neutral900;
  const textLight = TOKEN_HEX.white;
  const textMuted = TOKEN_HEX.neutral400;
  const borderCol = TOKEN_HEX.neutral700;

  const storeName = escapeXml(truncateLine(input.storeName || "Waesy Travel", 36));
  const title = escapeXml(truncateLine(input.title || "Proposta Personalizada", 46));
  const destination = escapeXml(truncateLine(input.destination || "Roteiro Sob Medida", 42));
  const customer = escapeXml(truncateLine(input.customerName || "Cliente", 36));
  const priceDisplay = escapeXml(formatMoney(Math.max(0, Math.round(input.totalPriceCents || 0))));
  const installment = escapeXml(
    truncateLine(input.installmentLabel || "Consulte parcelamento ou Pix à vista", 54),
  );
  const validity = escapeXml(truncateLine(input.validUntilLabel || "Sujeito à disponibilidade tarifária", 48));
  const shortUrl = escapeXml(truncateLine(input.proposalUrl.replace(/^https?:\/\//i, ""), 52));

  const safeHighlights = (input.highlights || [])
    .map((h) => truncateLine(h, 58))
    .filter(Boolean)
    .slice(0, 4);

  const highlightsSvg = safeHighlights
    .map((item, idx) => {
      const y = 780 + idx * 66;
      return `
        <rect x="88" y="${y - 36}" width="904" height="52" rx="12" fill="${bgDark}" stroke="${borderCol}" stroke-width="1" />
        <circle cx="118" cy="${y - 10}" r="6" fill="${accent}" />
        <text x="142" y="${y - 2}" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="24" font-weight="500">${escapeXml(item)}</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <rect width="1080" height="1350" fill="${bgDark}" />
  <rect x="48" y="48" width="984" height="1254" rx="32" fill="${surface}" stroke="${borderCol}" stroke-width="2" />
  <rect x="48" y="48" width="984" height="14" rx="7" fill="${accent}" />

  <text x="88" y="136" fill="${textMuted}" font-family="Inter, Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="3">PROPOSTA COMERCIAL</text>
  <text x="88" y="192" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="40" font-weight="800">${storeName}</text>

  <line x1="88" y1="236" x2="992" y2="236" stroke="${borderCol}" stroke-width="1" />

  <text x="88" y="296" fill="${textMuted}" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="600">PREPARADA PARA</text>
  <text x="88" y="340" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700">${customer}</text>

  <text x="88" y="424" fill="${accent}" font-family="Inter, Arial, sans-serif" font-size="26" font-weight="700">${destination}</text>
  <text x="88" y="476" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="42" font-weight="800">${title}</text>

  <rect x="88" y="528" width="904" height="184" rx="24" fill="${bgDark}" stroke="${accent}" stroke-width="2" />
  <text x="124" y="576" fill="${textMuted}" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="600">INVESTIMENTO TOTAL</text>
  <text x="124" y="646" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="58" font-weight="900">${priceDisplay}</text>
  <text x="124" y="688" fill="${textMuted}" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="500">${installment}</text>

  ${highlightsSvg}

  <line x1="88" y1="1120" x2="992" y2="1120" stroke="${borderCol}" stroke-width="1" />
  <text x="88" y="1174" fill="${textMuted}" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="500">Validade: ${validity}</text>
  <rect x="88" y="1204" width="904" height="62" rx="14" fill="${accent}" />
  <text x="540" y="1244" text-anchor="middle" fill="${textLight}" font-family="Inter, Arial, sans-serif" font-size="24" font-weight="700">${shortUrl}</text>
</svg>`;
}

function isPngBinary(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

/**
 * Rasteriza proposta em PNG via serviço headless (Cloudflare Browser Rendering / Worker configurado)
 * com fallback seguro para SVG vetorial em alta definição e faz upload no Storage assinado para WhatsApp.
 */
export async function renderAndUploadProposalVisualCard(params: {
  db: SupabaseClient;
  storeId: string;
  input: ProposalVisualCardInput;
}): Promise<RenderedProposalVisualCard> {
  const svgMarkup = buildProposalCardSvg(params.input);
  let bytes: Uint8Array = new TextEncoder().encode(svgMarkup);
  let format: "png" | "svg" = "svg";
  let mimeType: "image/png" | "image/svg+xml" = "image/svg+xml";

  // Tentativa de rasterização headless PNG via Cloudflare Browser Rendering / Endpoint configurado
  const headlessPngEndpoint =
    (typeof process !== "undefined" ? process.env?.HEADLESS_PNG_RENDER_URL : undefined) ||
    (typeof process !== "undefined" ? process.env?.CLOUDFLARE_BROWSER_RENDER_URL : undefined) ||
    "";

  if (headlessPngEndpoint && /^https:\/\//i.test(headlessPngEndpoint)) {
    try {
      const renderRes = await safeEdgeFetch(headlessPngEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "image/png",
          ...(process.env?.HEADLESS_PNG_RENDER_TOKEN
            ? { Authorization: `Bearer ${process.env.HEADLESS_PNG_RENDER_TOKEN}` }
            : {}),
        },
        body: JSON.stringify({
          html: `<!doctype html><html><body style="margin:0;padding:0;overflow:hidden">${svgMarkup}</body></html>`,
          viewport: { width: 1080, height: 1350 },
          type: "png",
        }),
      });

      if (renderRes.ok) {
        const arr = new Uint8Array(await renderRes.arrayBuffer());
        if (isPngBinary(arr)) {
          bytes = arr;
          format = "png";
          mimeType = "image/png";
        }
      }
    } catch (err: any) {
      console.warn("[proposal-card-renderer] Fallback SVG após erro no headless PNG:", err?.message || err);
    }
  }

  try {
    const ext = format === "png" ? "png" : "svg";
    const storagePath = `${params.storeId}/proposals/${params.input.publicToken || randomUUID()}.${ext}`;
    const { error: uploadErr } = await params.db.storage
      .from("chat-media-private")
      .upload(storagePath, bytes, {
        contentType: mimeType,
        upsert: true,
      });

    if (uploadErr) {
      console.warn("[proposal-card-renderer] Falha no upload do card visual:", uploadErr.message);
      return { mediaUrl: null, storagePath: null, format, mimeType, svgMarkup };
    }

    const { data: signed } = await params.db.storage
      .from("chat-media-private")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 7);

    return {
      mediaUrl: signed?.signedUrl || null,
      storagePath,
      format,
      mimeType,
      svgMarkup,
    };
  } catch (err: any) {
    console.warn("[proposal-card-renderer] Exceção ao salvar card visual:", err?.message || err);
    return { mediaUrl: null, storagePath: null, format, mimeType, svgMarkup };
  }
}
