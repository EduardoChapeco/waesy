import type { Options as Html2CanvasOptions } from "html2canvas";
import {
  applyCorsSafeImageMapToClone,
  collectCorsSafeImageMap,
  forceLoadElementImages,
} from "@/lib/canvas/cors-safe-image";

const UNSUPPORTED_COLOR_FN_RE = /(?<![a-zA-Z0-9_-])(oklch|oklab|color-mix|lch|lab|color)\s*\(/i;
const sanitizedStylesheetCache = new Map<string, string>();

function isGoogleFontsHref(href: string): boolean {
  return /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(href);
}

function convertCssColorFunctionToRgb(inner: string): string | null {
  // Suporta `color(srgb r g b / a)` e `color(display-p3 r g b / a)`
  const [coordsPart, alphaPart] = inner.split("/");
  const tokens = coordsPart.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 4) return null;
  const space = tokens[0].toLowerCase();
  if (space !== "srgb" && space !== "srgb-linear" && space !== "display-p3") return null;
  const parseChannel = (tok: string) => {
    const trimmed = tok.trim();
    if (trimmed.endsWith("%")) {
      return Math.max(0, Math.min(1, (Number.parseFloat(trimmed.slice(0, -1)) || 0) / 100));
    }
    return Math.max(0, Math.min(1, Number.parseFloat(trimmed) || 0));
  };
  const rVal = parseChannel(tokens[1]);
  const gVal = parseChannel(tokens[2]);
  const bVal = parseChannel(tokens[3]);
  const r = space === "srgb-linear" ? linearSrgbChannelToSrgb(rVal) : clampByte(rVal * 255);
  const g = space === "srgb-linear" ? linearSrgbChannelToSrgb(gVal) : clampByte(gVal * 255);
  const b = space === "srgb-linear" ? linearSrgbChannelToSrgb(bVal) : clampByte(bVal * 255);
  const alpha = parseAlphaToken(alphaPart);
  return alpha < 0.999 ? `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})` : `rgb(${r}, ${g}, ${b})`;
}

const COLOR_STYLE_PROPERTIES = [
  "color",
  "backgroundColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "outlineColor",
  "textDecorationColor",
  "columnRuleColor",
  "caretColor",
  "fill",
  "stroke",
] as const;

const COMPOSITE_COLOR_PROPERTIES = [
  "backgroundImage",
  "boxShadow",
  "textShadow",
] as const;

export interface SafeHtml2CanvasOptions {
  scale?: number;
  width?: number;
  height?: number;
  backgroundColor?: string | null;
  imageTimeout?: number;
  windowWidth?: number;
  windowHeight?: number;
  onclone?: (clonedDoc: Document, clonedElement: HTMLElement) => void;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function linearSrgbChannelToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const srgb =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(srgb * 255);
}

function parseAlphaToken(token?: string): number {
  if (!token) return 1;
  const trimmed = token.trim();
  if (trimmed.endsWith("%")) {
    const val = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(val) ? Math.max(0, Math.min(1, val / 100)) : 1;
  }
  const val = Number.parseFloat(trimmed);
  return Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 1;
}

function parseLightnessToken(token: string): number {
  const trimmed = token.trim();
  if (trimmed.endsWith("%")) {
    const val = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(val) ? Math.max(0, Math.min(1, val / 100)) : 0.5;
  }
  const val = Number.parseFloat(trimmed);
  if (!Number.isFinite(val)) return 0.5;
  return val > 1 ? Math.max(0, Math.min(1, val / 100)) : Math.max(0, Math.min(1, val));
}

function parseAngleDegrees(token: string): number {
  const trimmed = token.trim().toLowerCase();
  if (trimmed === "none") return 0;
  if (trimmed.endsWith("deg")) return Number.parseFloat(trimmed) || 0;
  if (trimmed.endsWith("rad")) return ((Number.parseFloat(trimmed) || 0) * 180) / Math.PI;
  if (trimmed.endsWith("grad")) return (Number.parseFloat(trimmed) || 0) * 0.9;
  if (trimmed.endsWith("turn")) return (Number.parseFloat(trimmed) || 0) * 360;
  return Number.parseFloat(trimmed) || 0;
}

/**
 * Converte cor OKLab (L, a, b, alpha) para sRGB (`rgb(...)` ou `rgba(...)`).
 */
export function oklabValuesToRgbString(
  L: number,
  a: number,
  b: number,
  alpha = 1
): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const r = linearSrgbChannelToSrgb(rLin);
  const g = linearSrgbChannelToSrgb(gLin);
  const bl = linearSrgbChannelToSrgb(bLin);

  if (alpha < 0.999) {
    return `rgba(${r}, ${g}, ${bl}, ${Number(alpha.toFixed(3))})`;
  }
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Converte string `oklch(...)` ou `oklab(...)` em matemática pura para `rgb(...)`/`rgba(...)`,
 * garantindo compatibilidade tanto em navegadores quanto em runtimes headless / Vitest.
 */
function convertOklchOrOklabExpression(fnName: string, inner: string): string | null {
  const [coordsPart, alphaPart] = inner.split("/");
  const parts = coordsPart.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 3) return null;

  const alpha = parseAlphaToken(alphaPart);
  const L = parseLightnessToken(parts[0]);

  if (fnName === "oklch") {
    const rawC = parts[1].trim();
    const C = rawC.endsWith("%")
      ? (Number.parseFloat(rawC.slice(0, -1)) || 0) * 0.004
      : Number.parseFloat(rawC) || 0;
    const hRad = (parseAngleDegrees(parts[2]) * Math.PI) / 180;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);
    return oklabValuesToRgbString(L, a, b, alpha);
  }

  if (fnName === "oklab") {
    const parseAb = (tok: string) => {
      const t = tok.trim();
      if (t.endsWith("%")) return ((Number.parseFloat(t.slice(0, -1)) || 0) / 100) * 0.4;
      return Number.parseFloat(t) || 0;
    };
    const a = parseAb(parts[1]);
    const b = parseAb(parts[2]);
    return oklabValuesToRgbString(L, a, b, alpha);
  }

  return null;
}

function parseRgbChannels(rgbStr: string): [number, number, number, number] | null {
  const m = rgbStr.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    return [
      Number.parseFloat(m[1]),
      Number.parseFloat(m[2]),
      Number.parseFloat(m[3]),
      m[4] !== undefined ? Number.parseFloat(m[4]) : 1,
    ];
  }
  const hex = rgbStr.trim().match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    const raw = hex[1];
    if (raw.length === 3) {
      return [
        Number.parseInt(raw[0] + raw[0], 16),
        Number.parseInt(raw[1] + raw[1], 16),
        Number.parseInt(raw[2] + raw[2], 16),
        1,
      ];
    }
    if (raw.length >= 6) {
      return [
        Number.parseInt(raw.slice(0, 2), 16),
        Number.parseInt(raw.slice(2, 4), 16),
        Number.parseInt(raw.slice(4, 6), 16),
        raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1,
      ];
    }
  }
  return null;
}

function resolveSimpleColorMix(inner: string, fallback: string): string {
  // Ex.: `in oklab, rgb(15, 23, 42) 15%, transparent`
  const cleaned = inner.replace(/^in\s+[a-z0-9-]+(?:\s+[a-z0-9-]+\s+hue)?\s*,/i, "").trim();
  const segments: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      segments.push(cleaned.slice(start, i).trim());
      start = i + 1;
    }
  }
  segments.push(cleaned.slice(start).trim());
  if (segments.length < 2) return fallback;

  const parseSegment = (seg: string) => {
    const pctMatch = seg.match(/\s+([\d.]+)%\s*$/);
    const weight = pctMatch ? Number.parseFloat(pctMatch[1]) / 100 : undefined;
    const colorToken = (pctMatch ? seg.slice(0, pctMatch.index) : seg).trim();
    const resolved = normalizeCssColorsForHtml2Canvas(colorToken, fallback);
    if (resolved === "transparent") return { rgba: [0, 0, 0, 0] as [number, number, number, number], weight };
    if (resolved === "white") return { rgba: [255, 255, 255, 1] as [number, number, number, number], weight };
    if (resolved === "black") return { rgba: [0, 0, 0, 1] as [number, number, number, number], weight };
    return { rgba: parseRgbChannels(resolved), weight };
  };

  const first = parseSegment(segments[0]);
  const second = parseSegment(segments[1]);
  if (!first.rgba && !second.rgba) return fallback;
  const c1 = first.rgba ?? [0, 0, 0, 0];
  const c2 = second.rgba ?? [0, 0, 0, 0];

  let w1 = first.weight ?? (second.weight !== undefined ? 1 - second.weight : 0.5);
  let w2 = second.weight ?? 1 - w1;
  const total = w1 + w2;
  if (total <= 0) return fallback;
  const alphaMultiplier = Math.min(1, total);
  w1 /= total;
  w2 /= total;

  const aOut = (c1[3] * w1 + c2[3] * w2) * alphaMultiplier;
  if (aOut <= 0.001) return "rgba(0, 0, 0, 0)";
  const r = clampByte((c1[0] * c1[3] * w1 + c2[0] * c2[3] * w2) / (c1[3] * w1 + c2[3] * w2 || 1));
  const g = clampByte((c1[1] * c1[3] * w1 + c2[1] * c2[3] * w2) / (c1[3] * w1 + c2[3] * w2 || 1));
  const b = clampByte((c1[2] * c1[3] * w1 + c2[2] * c2[3] * w2) / (c1[3] * w1 + c2[3] * w2 || 1));

  return aOut < 0.999 ? `rgba(${r}, ${g}, ${b}, ${Number(aOut.toFixed(3))})` : `rgb(${r}, ${g}, ${b})`;
}

let cachedCanvasCtx: CanvasRenderingContext2D | null | undefined;
function tryResolveColorViaBrowserCanvas(colorExpr: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    if (cachedCanvasCtx === undefined) {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      cachedCanvasCtx = canvas.getContext("2d");
    }
    const ctx = cachedCanvasCtx;
    if (!ctx) return null;
    const sentinel = "rgb(1, 2, 3)";
    ctx.fillStyle = sentinel;
    ctx.fillStyle = colorExpr;
    const out = String(ctx.fillStyle || "").trim();
    if (!out || (out === sentinel && !colorExpr.includes("1, 2, 3"))) return null;
    if (UNSUPPORTED_COLOR_FN_RE.test(out)) return null;
    return out;
  } catch {
    return null;
  }
}

export function hasUnsupportedCssColorFunction(value: string | null | undefined): boolean {
  if (!value) return false;
  return UNSUPPORTED_COLOR_FN_RE.test(value);
}

/**
 * Normaliza qualquer string CSS substituindo `oklch(...)`, `oklab(...)`,
 * `color-mix(...)`, `lab(...)` e `lch(...)` por `rgb(...)`/`rgba(...)` compatíveis com `html2canvas`.
 */
export function normalizeCssColorsForHtml2Canvas(
  input: string,
  fallbackColor = "rgb(15, 23, 42)"
): string {
  if (!input || !UNSUPPORTED_COLOR_FN_RE.test(input)) return input;

  let result = "";
  let i = 0;

  while (i < input.length) {
    const prevChar = i > 0 ? input[i - 1] : "";
    const rest = input.slice(i);
    const match =
      /[a-zA-Z0-9_-]/.test(prevChar)
        ? null
        : rest.match(/^(oklch|oklab|color-mix|lch|lab|color)\s*\(/i);
    if (!match) {
      result += input[i];
      i++;
      continue;
    }

    const fnName = match[1].toLowerCase();
    const openIdx = i + match[0].length - 1;
    let depth = 1;
    let j = openIdx + 1;
    while (j < input.length && depth > 0) {
      if (input[j] === "(") depth++;
      else if (input[j] === ")") depth--;
      j++;
    }

    if (depth !== 0) {
      result += input.slice(i);
      break;
    }

    const fullCall = input.slice(i, j);
    const inner = input.slice(openIdx + 1, j - 1);

    let resolved: string | null = null;
    if (fnName === "color-mix") {
      // Para color-mix, primeiro tenta normalizar tokens internos recursivamente e resolver via browser ou mix matemático
      const innerNormalized = normalizeCssColorsForHtml2Canvas(inner, fallbackColor);
      resolved =
        tryResolveColorViaBrowserCanvas(`color-mix(${innerNormalized})`) ||
        resolveSimpleColorMix(innerNormalized, fallbackColor);
    } else if (fnName === "oklch" || fnName === "oklab") {
      resolved =
        tryResolveColorViaBrowserCanvas(fullCall) ||
        convertOklchOrOklabExpression(fnName, inner);
    } else if (fnName === "color") {
      resolved =
        tryResolveColorViaBrowserCanvas(fullCall) ||
        convertCssColorFunctionToRgb(inner);
    } else {
      resolved = tryResolveColorViaBrowserCanvas(fullCall);
    }

    result += resolved || fallbackColor;
    i = j;
  }

  return result;
}

/**
 * Extrai e sanitiza folhas de estilo externas (`<link rel="stylesheet">`) do documento vivo,
 * eliminando funções de cor Tailwind CSS v4 (`oklch`/`oklab`/`color-mix`) antes de injetar no clone.
 */
export async function collectSanitizedExternalStylesheets(
  doc?: Document | null,
): Promise<string[]> {
  if (!doc || typeof window === "undefined") return [];
  const results: string[] = [];
  const processedHrefs = new Set<string>();

  // 1. Tenta ler regras já carregadas em `document.styleSheets` (rápido e síncrono)
  const sheets = Array.from(doc.styleSheets || []);
  for (const sheet of sheets) {
    const href = sheet.href || "";
    if (!href || isGoogleFontsHref(href)) continue;
    if (processedHrefs.has(href)) continue;

    const cached = sanitizedStylesheetCache.get(href);
    if (cached !== undefined) {
      if (cached) results.push(cached);
      processedHrefs.add(href);
      continue;
    }

    try {
      const rules = Array.from(sheet.cssRules || []);
      if (rules.length > 0) {
        const rawCss = rules.map((r) => r.cssText).join("\n");
        const sanitized = normalizeCssColorsForHtml2Canvas(rawCss, "rgb(15, 23, 42)");
        sanitizedStylesheetCache.set(href, sanitized);
        results.push(sanitized);
        processedHrefs.add(href);
      }
    } catch {
      // SecurityError em folha cross-origin — tentará fetch se same-origin abaixo
    }
  }

  // 2. Fallback via fetch para `<link rel="stylesheet">` same-origin que não expôs cssRules
  const links = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
  for (const link of links) {
    const href = link.href || link.getAttribute("href") || "";
    if (!href || isGoogleFontsHref(href) || processedHrefs.has(href)) continue;

    const cached = sanitizedStylesheetCache.get(href);
    if (cached !== undefined) {
      if (cached) results.push(cached);
      processedHrefs.add(href);
      continue;
    }

    let isSameOrigin = false;
    try {
      isSameOrigin = new URL(href, window.location.origin).origin === window.location.origin;
    } catch {
      isSameOrigin = false;
    }
    if (!isSameOrigin) continue;

    try {
      const res = await fetch(href, { mode: "same-origin" });
      if (res.ok) {
        const rawCss = await res.text();
        const sanitized = normalizeCssColorsForHtml2Canvas(rawCss, "rgb(15, 23, 42)");
        sanitizedStylesheetCache.set(href, sanitized);
        results.push(sanitized);
        processedHrefs.add(href);
      }
    } catch {
      // Ignore network errors — cores computadas inline ainda protegem o clone
    }
  }

  return results;
}

export interface SanitizeCloneOptions {
  preCollectedCss?: string[];
  corsImageMap?: ReadonlyMap<string, string | null>;
}

/**
 * Copia cores computadas já normalizadas em `rgb(...)` do DOM vivo para o clone,
 * substitui `<link rel="stylesheet">` não sanitizados por `<style>` seguros
 * e sanitiza tags `<style>` dentro do documento clonado para impedir crash do `html2canvas`
 * com CSS Tailwind CSS v4 (`oklch`/`oklab`/`color-mix`/`color(...)`).
 */
export function sanitizeCloneStylesForHtml2Canvas(
  clonedDoc: Document,
  clonedElement: HTMLElement,
  liveElement?: HTMLElement,
  options: SanitizeCloneOptions = {},
): void {
  // 1. Sanitizar declarações inline em `<style>` no documento clonado
  const styleTags = clonedDoc.querySelectorAll("style");
  styleTags.forEach((styleTag) => {
    const css = styleTag.textContent || "";
    if (UNSUPPORTED_COLOR_FN_RE.test(css)) {
      styleTag.textContent = normalizeCssColorsForHtml2Canvas(css, "rgb(15, 23, 42)");
    }
  });

  // 2. Substituir `<link rel="stylesheet">` (exceto Google Fonts) por `<style>` sanitizado
  // Em produção Vite/Tailwind v4, os estilos vêm em `<link rel="stylesheet">`, que o html2canvas
  // parseia diretamente e falha em `oklch`/`oklab`/`color-mix` se o `<link>` permanecer no clone.
  const externalCssChunks: string[] = [...(options.preCollectedCss || [])];
  if (externalCssChunks.length === 0) {
    const sourceDoc = liveElement?.ownerDocument || clonedDoc;
    const sheets = Array.from(sourceDoc?.styleSheets || []);
    for (const sheet of sheets) {
      const href = sheet.href || "";
      if (!href || isGoogleFontsHref(href)) continue;
      try {
        const rules = Array.from(sheet.cssRules || []);
        if (rules.length > 0) {
          const rawCss = rules.map((r) => r.cssText).join("\n");
          externalCssChunks.push(normalizeCssColorsForHtml2Canvas(rawCss, "rgb(15, 23, 42)"));
        }
      } catch {
        // Ignora SecurityError
      }
    }
  }

  const linkTags = Array.from(
    clonedDoc.querySelectorAll?.('link[rel="stylesheet"]') || [],
  ) as HTMLLinkElement[];
  let removedAnyLink = false;
  for (const link of linkTags) {
    const href = link.href || link.getAttribute?.("href") || "";
    if (href && isGoogleFontsHref(href)) continue;
    if (typeof link.remove === "function") {
      link.remove();
      removedAnyLink = true;
    } else if (link.parentNode) {
      link.parentNode.removeChild(link);
      removedAnyLink = true;
    }
  }

  if ((removedAnyLink || externalCssChunks.length > 0) && externalCssChunks.length > 0 && clonedDoc.head && typeof clonedDoc.createElement === "function") {
    const injectedStyle = clonedDoc.createElement("style");
    injectedStyle.setAttribute("data-html2canvas-sanitized", "true");
    injectedStyle.textContent = externalCssChunks.join("\n");
    clonedDoc.head.appendChild(injectedStyle);
  }

  // 3. Aplicar Data URIs CORS-safe no clone (sem mutar DOM React vivo)
  if (options.corsImageMap) {
    applyCorsSafeImageMapToClone(clonedElement, options.corsImageMap);
  }

  // 4. Mapear elementos ao vivo -> elementos clonados para congelar cores computadas em RGB
  const liveNodes = liveElement
    ? [liveElement, ...Array.from(liveElement.querySelectorAll<HTMLElement>("*"))]
    : [];
  const cloneNodes = [
    clonedElement,
    ...Array.from(clonedElement.querySelectorAll<HTMLElement>("*")),
  ];

  const liveView = liveElement?.ownerDocument?.defaultView || (typeof window !== "undefined" ? window : null);
  const cloneView = clonedDoc.defaultView || liveView;

  const normalizeContainer = (node: HTMLElement, referenceNode?: HTMLElement) => {
    const view = referenceNode && liveView ? liveView : cloneView;
    if (!view || !node.style) return;
    let computed: CSSStyleDeclaration;
    try {
      computed = view.getComputedStyle(referenceNode || node);
    } catch {
      return;
    }

    for (const prop of COLOR_STYLE_PROPERTIES) {
      const value = computed[prop];
      if (!value) continue;
      if (UNSUPPORTED_COLOR_FN_RE.test(value)) {
        const normalized = normalizeCssColorsForHtml2Canvas(
          value,
          prop === "backgroundColor" ? "transparent" : "rgb(15, 23, 42)"
        );
        node.style[prop] = normalized;
      } else if (
        prop === "color" ||
        prop === "backgroundColor" ||
        prop === "borderTopColor" ||
        prop === "borderRightColor" ||
        prop === "borderBottomColor" ||
        prop === "borderLeftColor"
      ) {
        if (value !== "rgba(0, 0, 0, 0)" || prop === "color") {
          node.style[prop] = value;
        }
      }
    }

    for (const prop of COMPOSITE_COLOR_PROPERTIES) {
      const value = computed[prop];
      if (value && UNSUPPORTED_COLOR_FN_RE.test(value)) {
        node.style[prop] = normalizeCssColorsForHtml2Canvas(value, "rgb(15, 23, 42)");
      }
    }
  };

  // Root / body também podem carregar `--background` / `color` em `oklch` no Tailwind v4
  if (clonedDoc.documentElement) {
    normalizeContainer(clonedDoc.documentElement, liveElement?.ownerDocument?.documentElement);
  }
  if (clonedDoc.body) {
    normalizeContainer(clonedDoc.body, liveElement?.ownerDocument?.body);
  }

  // Garante visibilidade e escala 1:1 no elemento clonado mesmo se oculto em modo offscreen
  if (clonedElement.style) {
    if (clonedElement.style.opacity === "0" || cloneView?.getComputedStyle?.(clonedElement)?.opacity === "0") {
      clonedElement.style.opacity = "1";
    }
    clonedElement.style.transition = "none";
  }

  const liveByH2cId = new Map<string, HTMLElement>();
  if (liveNodes.length > 0) {
    for (const ln of liveNodes) {
      const h2cId = ln.getAttribute?.("data-h2c-id");
      if (h2cId) liveByH2cId.set(h2cId, ln);
    }
  }
  for (let idx = 0; idx < cloneNodes.length; idx++) {
    const cloneNode = cloneNodes[idx];
    const h2cId = cloneNode.getAttribute?.("data-h2c-id");
    const matchingLiveNode =
      (h2cId ? liveByH2cId.get(h2cId) : undefined) ??
      (liveNodes.length === cloneNodes.length ? liveNodes[idx] : undefined);
    normalizeContainer(cloneNode, matchingLiveNode);
  }
}

/**
 * Monta opções canônicas e seguras para `html2canvas` sem tainted canvas
 * (`allowTaint: false`) e com sanitização automática de cores Tailwind v4.
 */
export function buildSafeHtml2CanvasConfig(
  liveElement: HTMLElement,
  options: SafeHtml2CanvasOptions & SanitizeCloneOptions = {}
): Partial<Html2CanvasOptions> {
  const userOnClone = options.onclone;
  const computedWindowWidth =
    options.windowWidth ?? Math.max(liveElement.scrollWidth || 0, liveElement.offsetWidth || 0, 1);
  return {
    scale:
      options.scale ??
      Math.max(
        2,
        Math.min(3, typeof window !== "undefined" ? window.devicePixelRatio || 2 : 2)
      ),
    ...(options.width ? { width: options.width } : {}),
    ...(options.height ? { height: options.height } : {}),
    windowWidth: computedWindowWidth,
    ...(options.windowHeight ? { windowHeight: options.windowHeight } : {}),
    scrollX: 0,
    scrollY: 0,
    useCORS: true,
    allowTaint: false,
    backgroundColor:
      options.backgroundColor === undefined ? "#ffffff" : options.backgroundColor,
    logging: false,
    imageTimeout: options.imageTimeout ?? 15000,
    ignoreElements: (el: Element) => el.tagName === "IFRAME",
    onclone: (clonedDoc: Document, clonedEl: HTMLElement) => {
      sanitizeCloneStylesForHtml2Canvas(clonedDoc, clonedEl, liveElement, {
        preCollectedCss: options.preCollectedCss,
        corsImageMap: options.corsImageMap,
      });
      if (userOnClone) {
        userOnClone(clonedDoc, clonedEl);
      }
    },
  };
}

/**
 * Captura um elemento DOM para `<canvas>` com conversão prévia CORS de mídias
 * e neutralização completa de cores `oklch` / `oklab` / `color-mix` / `color(...)`
 * tanto em `<style>` quanto em `<link rel="stylesheet">`.
 */
export async function renderElementToCanvasSafe(
  element: HTMLElement,
  options: SafeHtml2CanvasOptions = {}
): Promise<HTMLCanvasElement> {
  await forceLoadElementImages(element);

  const [corsImageMap, preCollectedCss] = await Promise.all([
    collectCorsSafeImageMap(element),
    collectSanitizedExternalStylesheets(element.ownerDocument),
  ]);

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  }

  const html2canvas = (await import("html2canvas")).default;
  const config = buildSafeHtml2CanvasConfig(element, {
    ...options,
    preCollectedCss,
    corsImageMap,
  });

  const stampedNodes: HTMLElement[] = [];
  const allLive = [element, ...Array.from(element.querySelectorAll<HTMLElement>("*"))];
  for (let i = 0; i < allLive.length; i++) {
    const node = allLive[i];
    if (!node.hasAttribute("data-h2c-id")) {
      node.setAttribute("data-h2c-id", String(i));
      stampedNodes.push(node);
    }
  }

  try {
    const canvas = await html2canvas(element, config);
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
      throw new Error("Canvas gerado vazio durante a renderização.");
    }
    return canvas;
  } catch (firstErr) {
    console.warn("[renderElementToCanvasSafe] Primeira tentativa falhou, aplicando retry defensivo:", firstErr);
    const retryCanvas = await html2canvas(element, {
      ...config,
      scale: Math.min(2, Number(config.scale || 2)),
      ignoreElements: (el: Element) =>
        el.tagName === "IFRAME" || el.tagName === "VIDEO" || el.classList?.contains("no-print"),
    });
    if (!retryCanvas || retryCanvas.width <= 0 || retryCanvas.height <= 0) {
      throw firstErr;
    }
    return retryCanvas;
  } finally {
    for (const node of stampedNodes) {
      node.removeAttribute("data-h2c-id");
    }
  }
}

/**
 * Dispara o download de um `<canvas>` como arquivo PNG em alta resolução.
 */
export function downloadCanvasAsPng(
  canvas: HTMLCanvasElement,
  filename = "arte-waesy.png"
): string {
  const dataUrl = canvas.toDataURL("image/png", 1.0);
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return dataUrl;
}
