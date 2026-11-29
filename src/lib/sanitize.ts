const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const XML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/**
 * Escapamento HTML canônico anti-XSS para impressão térmica, PDF e HTML5 (W03).
 */
export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => HTML_ESCAPE_MAP[ch] || ch
  );
}

/**
 * Escapamento XML canônico para feeds e sitemaps.
 */
export function escapeXml(value: string | number | null | undefined): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => XML_ESCAPE_MAP[ch] || ch
  );
}

const SAFE_DOC_TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "del",
  "br", "hr", "ul", "ol", "li", "blockquote", "table", "thead", "tbody",
  "tfoot", "tr", "th", "td", "colgroup", "col", "a", "img", "span", "div",
  "code", "pre",
]);

const SAFE_DOC_CLASSES = new Set([
  "waesy-page-break",
  "waesy-task-list",
  "waesy-task-item",
  "waesy-doc-callout",
]);

function sanitizeSafeInlineStyle(rawStyle: string): string {
  if (!rawStyle || /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/i.test(rawStyle)) {
    return "";
  }
  const declarations = rawStyle.split(";");
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const value = decl.slice(colonIdx + 1).trim();
    if (!prop || !value) continue;

    if (prop === "text-align" && /^(left|center|right|justify)$/i.test(value)) {
      safeParts.push(`text-align:${value.toLowerCase()}`);
    } else if (prop === "line-height") {
      if (value.toLowerCase() === "normal") {
        safeParts.push("line-height:normal");
      } else {
        const num = Number.parseFloat(value);
        if (/^\d+(\.\d+)?$/.test(value) && Number.isFinite(num) && num >= 0.8 && num <= 3) {
          safeParts.push(`line-height:${num}`);
        }
      }
    } else if (
      (prop === "margin-top" || prop === "margin-bottom") &&
      /^(0|\d+(\.\d+)?(px|rem|em))$/.test(value)
    ) {
      safeParts.push(`${prop}:${value.toLowerCase()}`);
    } else if (
      (prop === "color" || prop === "background-color") &&
      /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|var\(--[a-z0-9-]+\)|transparent|inherit)$/i.test(
        value,
      )
    ) {
      safeParts.push(`${prop}:${value}`);
    } else if (
      prop === "font-family" &&
      /^[a-zA-Z0-9,\s"'_-]{1,120}$/.test(value)
    ) {
      safeParts.push(`font-family:${value}`);
    } else if (prop === "font-size") {
      const m = /^(\d+(?:\.\d+)?)(px|rem|em|pt)$/i.exec(value);
      if (m) {
        const num = Number.parseFloat(m[1]);
        const unit = m[2].toLowerCase();
        const validRange =
          unit === "px" || unit === "pt"
            ? num >= 8 && num <= 72
            : num >= 0.5 && num <= 5;
        if (validRange) {
          safeParts.push(`font-size:${num}${unit}`);
        }
      }
    } else if (prop === "width" && /^(\d+(?:\.\d+)?(px|%)|auto)$/i.test(value)) {
      safeParts.push(`width:${value.toLowerCase()}`);
    }
  }

  return safeParts.join(";");
}

/**
 * Sanitizador estrito allowlist-only para documentos ricos TipTap (Edge/Browser safe).
 * Remove scripts, iframes, handlers on* e protocolos perigosos, preservando apenas
 * estrutura tipográfica, tabelas, estilos inline seguros e mídia segura.
 */
export function sanitizeRichDocumentHtml(rawHtml: string | null | undefined): string {
  let html = String(rawHtml ?? "");
  if (!html.trim()) return "";

  // Remove blocos perigosos por completo (inclusive conteúdo interno)
  html = html
    .replace(/<(script|style|iframe|object|embed|svg|math|form|textarea|template)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|button|meta|link|base)\b[^>]*\/?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Filtra todas as tags restantes por allowlist estrita de tag e atributos
  return html.replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, (_match, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!SAFE_DOC_TAGS.has(tag)) return "";
    if (slash) return `</${tag}>`;

    const safeAttrs: string[] = [];
    const attrRegex = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const name = (attrMatch[1] || "").toLowerCase();
      const val = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "").trim();
      if (!name || name.startsWith("on")) continue;

      if (tag === "a" && name === "href") {
        if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(val)) {
          safeAttrs.push(`href="${escapeHtml(val)}" rel="noopener noreferrer" target="_blank"`);
        }
      } else if (tag === "img" && name === "src") {
        if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(val)) {
          safeAttrs.push(`src="${escapeHtml(val)}"`);
        }
      } else if (tag === "img" && (name === "alt" || name === "title")) {
        safeAttrs.push(`${name}="${escapeHtml(val)}"`);
      } else if ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan")) {
        const num = Number.parseInt(val, 10);
        if (Number.isFinite(num) && num >= 1 && num <= 20) {
          safeAttrs.push(`${name}="${num}"`);
        }
      } else if (tag === "hr" && name === "data-page-break" && val === "true") {
        safeAttrs.push('data-page-break="true"');
      } else if ((tag === "ul" || tag === "li") && name === "data-type" && (val === "taskList" || val === "taskItem")) {
        safeAttrs.push(`data-type="${val}"`);
      } else if (tag === "li" && name === "data-checked" && (val === "true" || val === "false")) {
        safeAttrs.push(`data-checked="${val}"`);
      } else if (name === "class") {
        const filtered = val
          .split(/\s+/)
          .filter((cls) => SAFE_DOC_CLASSES.has(cls));
        if (filtered.length > 0) {
          safeAttrs.push(`class="${filtered.join(" ")}"`);
        }
      } else if (name === "style") {
        const safeStyle = sanitizeSafeInlineStyle(val);
        if (safeStyle) {
          safeAttrs.push(`style="${escapeHtml(safeStyle)}"`);
        }
      }
    }

    const selfClosing = tag === "br" || tag === "hr" || tag === "img" || tag === "col";
    const attrsStr = safeAttrs.length > 0 ? ` ${safeAttrs.join(" ")}` : "";
    return selfClosing ? `<${tag}${attrsStr} />` : `<${tag}${attrsStr}>`;
  });
}
