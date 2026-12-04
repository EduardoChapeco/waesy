/**
 * email-html-sanitizer.ts — Sanitizador HTML Allowlist-Only & Bloqueador de Trackers
 * Edge / Cloudflare Worker safe (zero dependência de DOM/jsdom).
 */

export interface EmailHtmlSanitizeResult {
  sanitizedHtml: string;
  trackersBlocked: number;
  blockedTrackerUrls: string[];
  remoteImagesCount: number;
  deceptiveLinks: Array<{ visibleText: string; href: string }>;
  hiddenTextAnomalies: string[];
}

const ALLOWED_EMAIL_TAGS = new Set([
  "p", "div", "span", "br", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "u", "s", "del", "small", "sub", "sup",
  "ul", "ol", "li", "blockquote", "pre", "code",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col", "caption",
  "a", "img", "center",
]);

const STRIP_WITH_CONTENT_TAGS =
  /<\s*(script|iframe|object|embed|applet|svg|math|form|textarea|select|option|noscript|template|style|title|head)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const STRIP_VOID_DANGEROUS_TAGS =
  /<\s*(script|iframe|object|embed|applet|svg|math|form|input|button|meta|base|link)\b[^>]*\/?>/gi;

const TRACKER_URL_PATTERNS = [
  /\/(open|track|tracking|pixel|beacon|imp|impression|click)\b/i,
  /[?&](eid|uid|cid|rid|pixel|open|track|utm_open)=/i,
  /(spacer|pixel|1x1|blank|clear|dot)\.(gif|png|jpg)/i,
  /sendgrid\.net\/wf\/open/i,
  /mailchimp\.com\/track/i,
  /mandrillapp\.com\/track/i,
  /list-manage\.com\/track/i,
  /hubspotlinks\.com/i,
];

function decodeBasicEntities(val: string): string {
  return val
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripControlAndSpaceChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    if (raw.charCodeAt(i) > 0x20) out += raw[i];
  }
  return out;
}

function isSafeHttpOrMailtoUrl(raw: string): boolean {
  const cleaned = stripControlAndSpaceChars(decodeBasicEntities(raw)).trim().toLowerCase();
  if (!cleaned) return false;
  if (
    cleaned.startsWith("javascript:") ||
    cleaned.startsWith("vbscript:") ||
    cleaned.startsWith("data:") ||
    cleaned.startsWith("file:")
  ) {
    return false;
  }
  return (
    cleaned.startsWith("https://") ||
    cleaned.startsWith("http://") ||
    cleaned.startsWith("mailto:") ||
    cleaned.startsWith("tel:") ||
    cleaned.startsWith("#")
  );
}

function isSafeImageSrc(raw: string): boolean {
  const cleaned = stripControlAndSpaceChars(decodeBasicEntities(raw)).trim().toLowerCase();
  if (!cleaned) return false;
  if (cleaned.startsWith("https://") || cleaned.startsWith("http://")) return true;
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(cleaned)) {
    return true;
  }
  return false;
}

function sanitizeEmailInlineStyle(rawStyle: string): {
  style: string;
  isHiddenElement: boolean;
} {
  if (!rawStyle) return { style: "", isHiddenElement: false };
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior\s*:|-moz-binding/i.test(rawStyle)) {
    return { style: "", isHiddenElement: false };
  }

  let isHiddenElement = false;
  const safeParts: string[] = [];

  for (const decl of rawStyle.split(";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!prop || !val) continue;

    if (prop === "display" && val.toLowerCase() === "none") {
      isHiddenElement = true;
      continue;
    }
    if (prop === "visibility" && val.toLowerCase() === "hidden") {
      isHiddenElement = true;
      continue;
    }
    if (prop === "opacity" && Number.parseFloat(val) === 0) {
      isHiddenElement = true;
      continue;
    }
    if (prop === "font-size") {
      const m = /^(\d+(?:\.\d+)?)(px|pt|em|rem)?$/i.exec(val);
      if (m && Number.parseFloat(m[1]) <= 1) {
        isHiddenElement = true;
        continue;
      }
    }

    if (
      (prop === "color" || prop === "background-color" || prop === "border-color") &&
      /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|transparent|inherit)$/i.test(val)
    ) {
      safeParts.push(`${prop}:${val}`);
    } else if (prop === "text-align" && /^(left|center|right|justify)$/i.test(val)) {
      safeParts.push(`text-align:${val.toLowerCase()}`);
    } else if (prop === "font-weight" && /^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) {
      safeParts.push(`font-weight:${val.toLowerCase()}`);
    } else if (prop === "font-style" && /^(normal|italic)$/i.test(val)) {
      safeParts.push(`font-style:${val.toLowerCase()}`);
    } else if (prop === "text-decoration" && /^(none|underline|line-through)$/i.test(val)) {
      safeParts.push(`text-decoration:${val.toLowerCase()}`);
    } else if (
      (prop === "margin" || prop === "margin-top" || prop === "margin-bottom" || prop === "margin-left" || prop === "margin-right" ||
       prop === "padding" || prop === "padding-top" || prop === "padding-bottom" || prop === "padding-left" || prop === "padding-right") &&
      /^(\d+(?:\.\d+)?(px|rem|em|%)|0|auto)(\s+(\d+(?:\.\d+)?(px|rem|em|%)|0|auto)){0,3}$/i.test(val)
    ) {
      safeParts.push(`${prop}:${val.toLowerCase()}`);
    } else if (
      (prop === "width" || prop === "max-width" || prop === "height") &&
      /^(\d+(?:\.\d+)?(px|%)|auto)$/i.test(val)
    ) {
      safeParts.push(`${prop}:${val.toLowerCase()}`);
    } else if (prop === "border-collapse" && /^(collapse|separate)$/i.test(val)) {
      safeParts.push(`border-collapse:${val.toLowerCase()}`);
    } else if (prop === "border-radius" && /^(\d+(?:\.\d+)?(px|%)|0)$/.test(val)) {
      safeParts.push(`border-radius:${val.toLowerCase()}`);
    } else if (prop === "line-height" && /^(\d+(?:\.\d+)?(px|em|%)?|normal)$/i.test(val)) {
      safeParts.push(`line-height:${val.toLowerCase()}`);
    } else if (prop === "font-size") {
      const m = /^(\d+(?:\.\d+)?)(px|rem|em|pt)$/i.exec(val);
      if (m) {
        const num = Number.parseFloat(m[1]);
        const unit = m[2].toLowerCase();
        if ((unit === "px" || unit === "pt" ? num >= 8 && num <= 64 : num >= 0.6 && num <= 4)) {
          safeParts.push(`font-size:${num}${unit}`);
        }
      }
    }
  }

  return { style: safeParts.join(";"), isHiddenElement };
}

function getAttr(attrsRaw: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = re.exec(attrsRaw);
  if (!m) return null;
  return decodeBasicEntities(m[1] ?? m[2] ?? m[3] ?? "");
}

function parseNumericDim(val: string | null): number | null {
  if (!val) return null;
  const m = /^(\d+(?:\.\d+)?)(px)?$/i.exec(val.trim());
  return m ? Number.parseFloat(m[1]) : null;
}

function isTrackingPixel(attrsRaw: string, src: string, isHiddenStyle: boolean): boolean {
  if (isHiddenStyle) return true;
  const w = parseNumericDim(getAttr(attrsRaw, "width"));
  const h = parseNumericDim(getAttr(attrsRaw, "height"));
  if ((w !== null && w <= 3) || (h !== null && h <= 3)) return true;
  if (/width\s*:\s*[0-3]px|height\s*:\s*[0-3]px/i.test(attrsRaw)) return true;
  return TRACKER_URL_PATTERNS.some((re) => re.test(src));
}

function extractHostname(urlStr: string): string | null {
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function sanitizeEmailHtml(
  rawHtml: string | null | undefined,
  options?: { blockRemoteImages?: boolean },
): EmailHtmlSanitizeResult {
  const blockRemoteImages = options?.blockRemoteImages !== false;
  let html = String(rawHtml ?? "");
  if (!html.trim()) {
    return {
      sanitizedHtml: "",
      trackersBlocked: 0,
      blockedTrackerUrls: [],
      remoteImagesCount: 0,
      deceptiveLinks: [],
      hiddenTextAnomalies: [],
    };
  }

  // Remove HTML comments (can hide prompt injection payloads)
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  // Strip dangerous tags with content
  html = html.replace(STRIP_WITH_CONTENT_TAGS, "");
  html = html.replace(STRIP_VOID_DANGEROUS_TAGS, "");

  const blockedTrackerUrls: string[] = [];
  const hiddenTextAnomalies: string[] = [];
  const deceptiveLinks: Array<{ visibleText: string; href: string }> = [];
  let trackersBlocked = 0;
  let remoteImagesCount = 0;

  // Detect hidden text blocks (potential indirect prompt injection) before stripping
  html = html.replace(
    /<([a-z0-9]+)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (full, tag: string, attrs: string, inner: string) => {
      const styleVal = getAttr(attrs, "style") || "";
      const { isHiddenElement } = sanitizeEmailInlineStyle(styleVal);
      if (isHiddenElement) {
        const plainInner = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (plainInner.length > 0) {
          hiddenTextAnomalies.push(plainInner.slice(0, 200));
        }
        if (tag.toLowerCase() !== "img") {
          return "";
        }
      }
      return full;
    },
  );

  // Detect deceptive links <a href="...">visible</a>
  html = html.replace(
    /<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
    (_full, attrs: string, inner: string) => {
      const href = getAttr(attrs, "href") || "";
      if (!isSafeHttpOrMailtoUrl(href)) {
        return inner.replace(/<[^>]+>/g, "");
      }
      const visiblePlain = inner.replace(/<[^>]+>/g, "").trim();
      const hrefHost = extractHostname(href);
      const textUrlMatch = visiblePlain.match(/\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,})/i);
      let isDeceptive = false;
      if (hrefHost && textUrlMatch) {
        const textHost = textUrlMatch[1].toLowerCase();
        if (textHost !== hrefHost && !hrefHost.endsWith(`.${textHost}`)) {
          isDeceptive = true;
          deceptiveLinks.push({ visibleText: visiblePlain.slice(0, 120), href: href.slice(0, 240) });
        }
      }
      const styleRes = sanitizeEmailInlineStyle(getAttr(attrs, "style") || "");
      const styleAttr = styleRes.style ? ` style="${escapeAttr(styleRes.style)}"` : "";
      const deceptiveAttr = isDeceptive ? ` data-deceptive-link="1"` : "";
      return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer nofollow"${styleAttr}${deceptiveAttr}>${inner}</a>`;
    },
  );

  // Allowlist tag processor
  html = html.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (match, rawTag: string, attrsRaw: string) => {
    const tag = rawTag.toLowerCase();
    const isClosing = match.startsWith("</");

    if (!ALLOWED_EMAIL_TAGS.has(tag)) {
      return "";
    }
    if (isClosing) {
      return `</${tag}>`;
    }
    if (tag === "br" || tag === "hr") {
      return `<${tag} />`;
    }
    if (tag === "a") {
      // Already processed above; keep safe attributes if nested
      return match;
    }

    const styleRaw = getAttr(attrsRaw, "style") || "";
    const { style, isHiddenElement } = sanitizeEmailInlineStyle(styleRaw);

    if (tag === "img") {
      const src = getAttr(attrsRaw, "src") || "";
      if (!isSafeImageSrc(src)) return "";

      if (isTrackingPixel(attrsRaw, src, isHiddenElement)) {
        trackersBlocked += 1;
        blockedTrackerUrls.push(src.slice(0, 200));
        return "";
      }

      const alt = escapeAttr((getAttr(attrsRaw, "alt") || "").slice(0, 140));
      const w = parseNumericDim(getAttr(attrsRaw, "width"));
      const h = parseNumericDim(getAttr(attrsRaw, "height"));
      const dimAttrs = `${w ? ` width="${w}"` : ""}${h ? ` height="${h}"` : ""}`;
      const styleAttr = style ? ` style="${escapeAttr(style)}"` : "";

      const isRemote = src.toLowerCase().startsWith("http");
      if (isRemote) {
        remoteImagesCount += 1;
        if (blockRemoteImages) {
          return `<img data-blocked-src="${escapeAttr(src)}" data-email-img-blocked="1" alt="${alt}"${dimAttrs}${styleAttr} />`;
        }
      }
      return `<img src="${escapeAttr(src)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer"${dimAttrs}${styleAttr} />`;
    }

    const outAttrs: string[] = [];
    if (style) outAttrs.push(`style="${escapeAttr(style)}"`);

    if (tag === "td" || tag === "th") {
      const colspan = parseNumericDim(getAttr(attrsRaw, "colspan"));
      const rowspan = parseNumericDim(getAttr(attrsRaw, "rowspan"));
      if (colspan && colspan >= 1 && colspan <= 20) outAttrs.push(`colspan="${Math.trunc(colspan)}"`);
      if (rowspan && rowspan >= 1 && rowspan <= 50) outAttrs.push(`rowspan="${Math.trunc(rowspan)}"`);
    }
    if (tag === "table") {
      const cellpadding = parseNumericDim(getAttr(attrsRaw, "cellpadding"));
      const cellspacing = parseNumericDim(getAttr(attrsRaw, "cellspacing"));
      if (cellpadding !== null && cellpadding <= 32) outAttrs.push(`cellpadding="${Math.trunc(cellpadding)}"`);
      if (cellspacing !== null && cellspacing <= 32) outAttrs.push(`cellspacing="${Math.trunc(cellspacing)}"`);
    }

    return outAttrs.length > 0 ? `<${tag} ${outAttrs.join(" ")}>` : `<${tag}>`;
  });

  return {
    sanitizedHtml: html.trim(),
    trackersBlocked,
    blockedTrackerUrls,
    remoteImagesCount,
    deceptiveLinks,
    hiddenTextAnomalies,
  };
}
