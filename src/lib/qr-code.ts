import { encode, renderSVG } from "uqr";
import { TOKEN_HEX } from "@/lib/design-tokens";

/**
 * Utilitário Soberano para Geração de QR Code 100% Offline (Sem APIs de terceiros).
 * Garante privacidade absoluta (zero vazamento de dados), resiliência em locais sem internet
 * e renderização vetorial cristalina com SVG e exportação PNG de alta resolução.
 */

export interface QrCodeOptions {
  border?: number;
  whiteColor?: string;
  blackColor?: string;
}

export type QrDotStyle = "square" | "rounded" | "dots" | "diamond";
export type QrEyeStyle = "square" | "rounded" | "circle";

export interface StyledQrCodeOptions {
  ecc?: "L" | "M" | "Q" | "H";
  border?: number;
  dotStyle?: QrDotStyle;
  eyeStyle?: QrEyeStyle;
  fgColor?: string;
  fgColorEnd?: string | null;
  bgColor?: string;
  logoUrl?: string | null;
  logoLabel?: string | null;
  showCenterLogo?: boolean;
  size?: number;
}

export interface QrStylePreset {
  id: string;
  label: string;
  fgColor: string;
  fgColorEnd: string | null;
  bgColor: string;
  dotStyle: QrDotStyle;
  eyeStyle: QrEyeStyle;
}

export const QR_STYLE_PRESETS: readonly QrStylePreset[] = [
  {
    id: "classic",
    label: "Clássico",
    fgColor: TOKEN_HEX.neutral900,
    fgColorEnd: null,
    bgColor: TOKEN_HEX.white,
    dotStyle: "square",
    eyeStyle: "square",
  },
  {
    id: "cobalt",
    label: "Cobalto",
    fgColor: TOKEN_HEX.blue600,
    fgColorEnd: TOKEN_HEX.blue700,
    bgColor: TOKEN_HEX.white,
    dotStyle: "rounded",
    eyeStyle: "rounded",
  },
  {
    id: "sunset",
    label: "Solar",
    fgColor: TOKEN_HEX.red500,
    fgColorEnd: TOKEN_HEX.amber500,
    bgColor: TOKEN_HEX.white,
    dotStyle: "dots",
    eyeStyle: "circle",
  },
  {
    id: "emerald",
    label: "Esmeralda",
    fgColor: TOKEN_HEX.green600,
    fgColorEnd: TOKEN_HEX.green700,
    bgColor: TOKEN_HEX.white,
    dotStyle: "rounded",
    eyeStyle: "circle",
  },
  {
    id: "editorial",
    label: "Editorial",
    fgColor: TOKEN_HEX.neutral950,
    fgColorEnd: TOKEN_HEX.neutral700,
    bgColor: TOKEN_HEX.white,
    dotStyle: "diamond",
    eyeStyle: "rounded",
  },
  {
    id: "accent",
    label: "Destaque",
    fgColor: TOKEN_HEX.accentDefault,
    fgColorEnd: TOKEN_HEX.blue600,
    bgColor: TOKEN_HEX.white,
    dotStyle: "dots",
    eyeStyle: "rounded",
  },
] as const;

function escapeXml(raw: string): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeQrColor(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^(white|black|transparent)$/i.test(trimmed)) return trimmed;
  return null;
}

export function isSafeQrLogoUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(trimmed)) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function isInsideFinderPattern(r: number, c: number, moduleCount: number): boolean {
  const inTopLeft = r < 7 && c < 7;
  const inTopRight = r < 7 && c >= moduleCount - 7;
  const inBottomLeft = r >= moduleCount - 7 && c < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function renderFinderEyeSvg(
  ox: number,
  oy: number,
  eyeStyle: QrEyeStyle,
  paint: string,
  bgColor: string,
): string {
  if (eyeStyle === "circle") {
    const cx = ox + 3.5;
    const cy = oy + 3.5;
    return [
      `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${paint}" />`,
      `<circle cx="${cx}" cy="${cy}" r="2.5" fill="${bgColor}" />`,
      `<circle cx="${cx}" cy="${cy}" r="1.5" fill="${paint}" />`,
    ].join("");
  }
  const outerRx = eyeStyle === "rounded" ? 1.6 : 0;
  const midRx = eyeStyle === "rounded" ? 1.0 : 0;
  const innerRx = eyeStyle === "rounded" ? 0.7 : 0;
  return [
    `<rect x="${ox}" y="${oy}" width="7" height="7" rx="${outerRx}" fill="${paint}" />`,
    `<rect x="${ox + 1}" y="${oy + 1}" width="5" height="5" rx="${midRx}" fill="${bgColor}" />`,
    `<rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" rx="${innerRx}" fill="${paint}" />`,
  ].join("");
}

/**
 * Gera o conteúdo XML/SVG de um QR Code clássico.
 */
export function generateQrCodeSvg(text: string, options?: QrCodeOptions): string {
  if (!text) return "";
  try {
    return renderSVG(text, {
      border: options?.border ?? 2,
      whiteColor: options?.whiteColor ?? "white",
      blackColor: options?.blackColor ?? "black",
    });
  } catch (err) {
    console.error("[qr-code] Erro ao renderizar SVG do QR Code:", err);
    return "";
  }
}

/**
 * Gera SVG vetorial estilizado (estilo Instagram/Apple: gradientes, módulos arredondados/pontos,
 * olhos customizados e logo central seguro com correção de erro H).
 */
export function generateStyledQrCodeSvg(text: string, options?: StyledQrCodeOptions): string {
  if (!text) return "";
  try {
    const dotStyle: QrDotStyle = options?.dotStyle ?? "rounded";
    const eyeStyle: QrEyeStyle = options?.eyeStyle ?? "rounded";
    const fgColor = isSafeQrColor(options?.fgColor) ?? TOKEN_HEX.neutral900;
    const fgColorEnd = isSafeQrColor(options?.fgColorEnd);
    const bgColor = isSafeQrColor(options?.bgColor) ?? TOKEN_HEX.white;
    const border = Math.max(0, Math.min(8, Math.round(options?.border ?? 2)));
    const sizePx = Math.max(160, Math.min(2048, Math.round(options?.size ?? 512)));
    const safeLogoUrl = options?.showCenterLogo && isSafeQrLogoUrl(options?.logoUrl)
      ? options!.logoUrl!.trim()
      : null;
    const centerInitial =
      options?.showCenterLogo && !safeLogoUrl && options?.logoLabel
        ? options.logoLabel.trim().slice(0, 2).toUpperCase()
        : "";
    const hasCenter = Boolean(safeLogoUrl || centerInitial);
    const ecc = hasCenter ? "H" : options?.ecc ?? "M";

    const qr = encode(text, { ecc, border: 0 });
    const count = qr.size;
    const totalUnits = count + border * 2;
    const centerStart = count / 2;
    const cutoutRadius = hasCenter ? Math.max(2.6, count * 0.13) : 0;

    const gradId = `qr-grad-${count}-${border}`;
    const clipId = `qr-logo-clip-${count}-${border}`;
    const paint = fgColorEnd ? `url(#${gradId})` : fgColor;

    const defs: string[] = [];
    if (fgColorEnd) {
      defs.push(
        `<linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">` +
          `<stop offset="0%" stop-color="${escapeXml(fgColor)}" />` +
          `<stop offset="100%" stop-color="${escapeXml(fgColorEnd)}" />` +
          `</linearGradient>`,
      );
    }

    const shapes: string[] = [];
    for (let r = 0; r < count; r++) {
      const row = qr.data[r];
      if (!row) continue;
      for (let c = 0; c < count; c++) {
        if (!row[c]) continue;
        if (isInsideFinderPattern(r, c, count)) continue;
        if (hasCenter) {
          const dx = c + 0.5 - centerStart;
          const dy = r + 0.5 - centerStart;
          if (Math.abs(dx) < cutoutRadius && Math.abs(dy) < cutoutRadius) continue;
        }
        const x = c + border;
        const y = r + border;
        if (dotStyle === "dots") {
          shapes.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.44" fill="${paint}" />`);
        } else if (dotStyle === "rounded") {
          shapes.push(`<rect x="${x + 0.05}" y="${y + 0.05}" width="0.9" height="0.9" rx="0.28" fill="${paint}" />`);
        } else if (dotStyle === "diamond") {
          shapes.push(
            `<polygon points="${x + 0.5},${y + 0.02} ${x + 0.98},${y + 0.5} ${x + 0.5},${y + 0.98} ${x + 0.02},${y + 0.5}" fill="${paint}" />`,
          );
        } else {
          shapes.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${paint}" />`);
        }
      }
    }

    const eyes = [
      renderFinderEyeSvg(border, border, eyeStyle, paint, bgColor),
      renderFinderEyeSvg(border + count - 7, border, eyeStyle, paint, bgColor),
      renderFinderEyeSvg(border, border + count - 7, eyeStyle, paint, bgColor),
    ].join("");

    let centerOverlay = "";
    if (hasCenter) {
      const centerPos = totalUnits / 2;
      const badgeSize = cutoutRadius * 1.7;
      const badgeX = centerPos - badgeSize / 2;
      const badgeY = centerPos - badgeSize / 2;
      const innerSize = badgeSize * 0.82;
      const innerX = centerPos - innerSize / 2;
      const innerY = centerPos - innerSize / 2;
      const badgeRx = eyeStyle === "square" ? badgeSize * 0.14 : badgeSize * 0.28;
      const innerRx = eyeStyle === "square" ? innerSize * 0.12 : innerSize * 0.24;

      if (safeLogoUrl) {
        defs.push(
          `<clipPath id="${clipId}"><rect x="${innerX.toFixed(2)}" y="${innerY.toFixed(2)}" width="${innerSize.toFixed(2)}" height="${innerSize.toFixed(2)}" rx="${innerRx.toFixed(2)}" /></clipPath>`,
        );
        centerOverlay =
          `<rect x="${badgeX.toFixed(2)}" y="${badgeY.toFixed(2)}" width="${badgeSize.toFixed(2)}" height="${badgeSize.toFixed(2)}" rx="${badgeRx.toFixed(2)}" fill="${bgColor}" stroke="${escapeXml(fgColor)}" stroke-opacity="0.14" stroke-width="0.22" />` +
          `<image href="${escapeXml(safeLogoUrl)}" x="${innerX.toFixed(2)}" y="${innerY.toFixed(2)}" width="${innerSize.toFixed(2)}" height="${innerSize.toFixed(2)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />`;
      } else if (centerInitial) {
        centerOverlay =
          `<rect x="${badgeX.toFixed(2)}" y="${badgeY.toFixed(2)}" width="${badgeSize.toFixed(2)}" height="${badgeSize.toFixed(2)}" rx="${badgeRx.toFixed(2)}" fill="${paint}" />` +
          `<text x="${centerPos.toFixed(2)}" y="${(centerPos + innerSize * 0.2).toFixed(2)}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="${(innerSize * 0.52).toFixed(2)}" fill="${bgColor}">${escapeXml(centerInitial)}</text>`;
      }
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalUnits} ${totalUnits}" width="${sizePx}" height="${sizePx}" role="img" shape-rendering="geometricPrecision">`,
      defs.length > 0 ? `<defs>${defs.join("")}</defs>` : "",
      `<rect width="${totalUnits}" height="${totalUnits}" fill="${escapeXml(bgColor)}" />`,
      shapes.join(""),
      eyes,
      centerOverlay,
      `</svg>`,
    ].join("");
  } catch (err) {
    console.error("[qr-code] Erro ao renderizar QR Code estilizado:", err);
    return generateQrCodeSvg(text, {
      border: options?.border,
      whiteColor: options?.bgColor,
      blackColor: options?.fgColor,
    });
  }
}

/**
 * Gera Data URI (`data:image/svg+xml;utf8,...`) para uso direto em elementos <img>.
 */
export function generateQrCodeDataUri(text: string, options?: QrCodeOptions): string {
  const svg = generateQrCodeSvg(text, options);
  if (!svg) return "";
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Gera Data URI de um QR Code estilizado para visualização imediata em <img>.
 */
export function generateStyledQrCodeDataUri(text: string, options?: StyledQrCodeOptions): string {
  const svg = generateStyledQrCodeSvg(text, options);
  if (!svg) return "";
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Faz download offline do SVG vetorial puro (ideal para gráficas e adesivos).
 */
export function downloadQrCodeAsSvg(svg: string, filename: string): boolean {
  if (!svg || typeof document === "undefined") return false;
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".svg") ? filename : `${filename}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/**
 * Converte o SVG real do QR Code em PNG de alta resolução (1024px padrão) via Canvas 2D offline.
 */
export async function downloadQrCodeAsPng(
  svg: string,
  filename: string,
  options?: { size?: number; bgColor?: string },
): Promise<boolean> {
  if (!svg || typeof document === "undefined") return false;
  const size = Math.max(256, Math.min(2048, options?.size ?? 1024));
  const bgColor = isSafeQrColor(options?.bgColor) ?? TOKEN_HEX.white;

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const finish = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };

    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return finish(false);
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const pngUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = pngUrl;
        link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        finish(true);
      } catch {
        finish(false);
      }
    };
    img.onerror = () => finish(false);
    img.src = url;
  });
}
