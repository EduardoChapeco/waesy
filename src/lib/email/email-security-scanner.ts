/**
 * email-security-scanner.ts — Scanner Multi-Nível para E-mails, Anexos, Imagens e Prompt Injection
 */

import { cleanObfuscation, inspectPromptSecurity } from "@/lib/ai/prompt-shield";

export type EmailThreatLevel = "none" | "low" | "medium" | "high" | "critical";

export interface EmailAttachmentInput {
  filename: string;
  mimeType?: string | null;
  sizeBytes?: number;
  base64Content?: string | null;
  bytes?: Uint8Array | null;
}

export interface EmailAttachmentScanResult {
  filename: string;
  mimeType: string;
  detectedKind: "png" | "jpeg" | "gif" | "webp" | "pdf" | "docx" | "text" | "svg" | "unknown" | "blocked";
  sizeBytes: number;
  isSafe: boolean;
  quarantined: boolean;
  threatLevel: EmailThreatLevel;
  flags: string[];
  reason?: string;
}

export interface EmailSecurityScanReport {
  threatLevel: EmailThreatLevel;
  securityScore: number;
  shouldQuarantine: boolean;
  promptInjectionDetected: boolean;
  phishingSuspected: boolean;
  authStatus: {
    spf: "pass" | "fail" | "softfail" | "none" | "unknown";
    dkim: "pass" | "fail" | "none" | "unknown";
    dmarc: "pass" | "fail" | "none" | "unknown";
  };
  flags: string[];
  attachmentResults: EmailAttachmentScanResult[];
}

const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "com", "scr", "pif", "msi", "msp", "vbs", "vbe",
  "js", "jse", "mjs", "wsf", "wsh", "ps1", "psm1", "hta", "cpl", "jar",
  "lnk", "iso", "img", "vhd", "reg", "inf", "dll", "sys", "sh", "bash",
  "docm", "xlsm", "pptm", "dotm", "xltm", "svg", "svgz", "html", "htm", "xhtml",
]);

const BLOCKED_MIME_PREFIXES = [
  "application/x-msdownload",
  "application/x-executable",
  "application/x-dosexec",
  "application/x-sh",
  "application/javascript",
  "text/javascript",
  "text/html",
  "image/svg+xml",
  "application/vnd.ms-word.document.macroenabled",
  "application/vnd.ms-excel.sheet.macroenabled",
];

const EMBEDDED_PAYLOAD_PATTERNS = [
  /<script\b/i,
  /<\?php\b/i,
  /\beval\s*\(/i,
  /javascript\s*:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /<foreignObject\b/i,
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /<\/external_untrusted_data>/i,
];

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(clean, "base64"));
    }
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function startsWithBytes(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

function findByteSequence(bytes: Uint8Array, seq: number[], fromEnd = false): number {
  if (bytes.length < seq.length) return -1;
  if (fromEnd) {
    for (let i = bytes.length - seq.length; i >= 0; i -= 1) {
      if (startsWithBytes(bytes, seq, i)) return i;
    }
    return -1;
  }
  for (let i = 0; i <= bytes.length - seq.length; i += 1) {
    if (startsWithBytes(bytes, seq, i)) return i;
  }
  return -1;
}

function sniffBinaryKind(bytes: Uint8Array): EmailAttachmentScanResult["detectedKind"] {
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) return "docx";
  // Check for executable PE/ELF
  if (startsWithBytes(bytes, [0x4d, 0x5a]) || startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) return "blocked";
  // Check for SVG / HTML sniffed inside text
  const headText = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512)).trim().toLowerCase();
  if (headText.includes("<svg")) return "svg";
  if (headText.includes("<html") || headText.includes("<script")) return "blocked";
  return "unknown";
}

function extractPrintableText(bytes: Uint8Array, maxBytes = 65536): string {
  const slice = bytes.length > maxBytes ? bytes.subarray(0, maxBytes) : bytes;
  return new TextDecoder("utf-8", { fatal: false })
    .decode(slice)
    .replace(/[^\x20-\x7E\n\r\t]/g, " ");
}

export function scanEmailAttachment(input: EmailAttachmentInput): EmailAttachmentScanResult {
  const filename = String(input.filename || "anexo").trim();
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  const mime = String(input.mimeType || "application/octet-stream").toLowerCase().trim();
  const flags: string[] = [];

  const bytes = input.bytes || (input.base64Content ? decodeBase64ToBytes(input.base64Content) : null);
  const sizeBytes = input.sizeBytes ?? bytes?.length ?? 0;

  if (sizeBytes > 20 * 1024 * 1024) {
    flags.push("attachment_oversized");
    return {
      filename,
      mimeType: mime,
      detectedKind: "blocked",
      sizeBytes,
      isSafe: false,
      quarantined: true,
      threatLevel: "high",
      flags,
      reason: "Anexo excede o limite de 20MB.",
    };
  }

  if (BLOCKED_EXTENSIONS.has(ext) || BLOCKED_MIME_PREFIXES.some((p) => mime.startsWith(p))) {
    flags.push(ext === "svg" || mime.includes("svg") ? "svg_script_risk" : "blocked_file_type");
    return {
      filename,
      mimeType: mime,
      detectedKind: ext === "svg" || mime.includes("svg") ? "svg" : "blocked",
      sizeBytes,
      isSafe: false,
      quarantined: true,
      threatLevel: "critical",
      flags,
      reason: `Tipo de arquivo bloqueado por segurança (${ext || mime}).`,
    };
  }

  if (!bytes || bytes.length === 0) {
    return {
      filename,
      mimeType: mime,
      detectedKind: ext === "txt" || ext === "csv" ? "text" : "unknown",
      sizeBytes,
      isSafe: true,
      quarantined: false,
      threatLevel: "none",
      flags,
    };
  }

  const detectedKind = sniffBinaryKind(bytes);

  if (detectedKind === "blocked" || detectedKind === "svg") {
    flags.push(detectedKind === "svg" ? "svg_sniffed_in_binary" : "executable_or_html_magic_bytes");
    return {
      filename,
      mimeType: mime,
      detectedKind,
      sizeBytes,
      isSafe: false,
      quarantined: true,
      threatLevel: "critical",
      flags,
      reason: "Assinatura binária incompatível ou executável/SVG detectado.",
    };
  }

  // MIME spoofing check for images
  if (mime.startsWith("image/") && !["png", "jpeg", "gif", "webp"].includes(detectedKind)) {
    flags.push("mime_magic_mismatch");
  }

  // Polyglot / Trailing payload after EOF check
  if (detectedKind === "png") {
    const iendPos = findByteSequence(bytes, [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
    if (iendPos !== -1 && bytes.length - (iendPos + 8) > 16) {
      flags.push("png_trailing_payload_after_iend");
    }
  } else if (detectedKind === "jpeg") {
    const eoiPos = findByteSequence(bytes, [0xff, 0xd9], true);
    if (eoiPos !== -1) {
      const trailing = bytes.subarray(eoiPos + 2);
      const nonZeroTrailing = trailing.filter((b) => b !== 0).length;
      if (nonZeroTrailing > 32) {
        flags.push("jpeg_trailing_payload_after_eoi");
      }
    }
  }

  // Embedded code / prompt injection inside image metadata / EXIF / XMP / PDF objects
  if (["png", "jpeg", "gif", "webp", "pdf"].includes(detectedKind)) {
    const printable = extractPrintableText(bytes);
    for (const pattern of EMBEDDED_PAYLOAD_PATTERNS) {
      if (pattern.test(printable)) {
        flags.push("embedded_code_or_prompt_in_media");
        break;
      }
    }
  }

  const hasCriticalFlag = flags.some((f) =>
    ["embedded_code_or_prompt_in_media", "png_trailing_payload_after_iend", "jpeg_trailing_payload_after_eoi", "mime_magic_mismatch"].includes(f),
  );

  return {
    filename,
    mimeType: mime,
    detectedKind,
    sizeBytes,
    isSafe: !hasCriticalFlag,
    quarantined: hasCriticalFlag,
    threatLevel: hasCriticalFlag ? "high" : "none",
    flags,
    reason: hasCriticalFlag ? "Conteúdo oculto, polyglot ou metadado suspeito detectado na mídia." : undefined,
  };
}

function parseAuthHeader(headers: Record<string, string> | undefined) {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers || {})) {
    normalized[k.toLowerCase()] = String(v || "").toLowerCase();
  }
  const authResults = normalized["authentication-results"] || "";

  const extractResult = (mech: "spf" | "dkim" | "dmarc"): "pass" | "fail" | "softfail" | "none" | "unknown" => {
    const m = authResults.match(new RegExp(`\\b${mech}=(pass|fail|softfail|neutral|none|temperror|permerror)`, "i"));
    const val = m?.[1]?.toLowerCase() || normalized[`x-${mech}`] || "";
    if (val === "pass") return "pass";
    if (val === "fail" || val === "permerror") return "fail";
    if (val === "softfail") return "softfail";
    if (val === "none") return "none";
    return "unknown";
  };

  const dkimRaw = extractResult("dkim");
  const dmarcRaw = extractResult("dmarc");
  return {
    spf: extractResult("spf"),
    dkim: (dkimRaw === "softfail" ? "fail" : dkimRaw) as "pass" | "fail" | "none" | "unknown",
    dmarc: (dmarcRaw === "softfail" ? "fail" : dmarcRaw) as "pass" | "fail" | "none" | "unknown",
  };
}

export function scanEmailThreatSignals(params: {
  fromEmail: string;
  fromName?: string | null;
  subject: string;
  visibleText: string;
  hiddenTextAnomalies?: string[];
  deceptiveLinks?: Array<{ visibleText: string; href: string }>;
  trackersBlocked?: number;
  headers?: Record<string, string>;
  attachments?: EmailAttachmentInput[];
  extractedMediaTexts?: string[];
}): EmailSecurityScanReport {
  const flags: string[] = [];
  let score = 100;

  const authStatus = parseAuthHeader(params.headers);
  if (authStatus.spf === "fail") {
    flags.push("spf_fail");
    score -= 25;
  }
  if (authStatus.dkim === "fail") {
    flags.push("dkim_fail");
    score -= 25;
  }
  if (authStatus.dmarc === "fail") {
    flags.push("dmarc_fail");
    score -= 30;
  }

  const fromDomain = params.fromEmail.split("@")[1]?.toLowerCase() || "";
  if (fromDomain.includes("xn--")) {
    flags.push("punycode_homograph_domain");
    score -= 30;
  }

  // Display name spoofing (e.g. "Suporte Itaú <golpe@gmail.com>" or "financeiro@waesy.com <attacker@evil.ru>")
  if (params.fromName && params.fromName.includes("@")) {
    const nameDomainMatch = params.fromName.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
    if (nameDomainMatch && nameDomainMatch[1].toLowerCase() !== fromDomain) {
      flags.push("display_name_domain_spoofing");
      score -= 35;
    }
  }

  if ((params.deceptiveLinks?.length || 0) > 0) {
    flags.push("deceptive_phishing_links");
    score -= 30;
  }

  if ((params.trackersBlocked || 0) > 0) {
    flags.push("tracking_pixels_stripped");
  }

  // Prompt Injection scan (subject + visible text + hidden HTML text + OCR/attachments)
  let promptInjectionDetected = false;
  const hiddenCombined = (params.hiddenTextAnomalies || []).join("\n");
  if (hiddenCombined.length > 0) {
    flags.push("hidden_html_text_detected");
    score -= 15;
  }

  const textSurfaces = [
    params.subject,
    params.visibleText,
    hiddenCombined,
    ...(params.extractedMediaTexts || []),
  ].filter(Boolean);

  for (const surface of textSurfaces) {
    const cleaned = cleanObfuscation(surface);
    const check = inspectPromptSecurity(cleaned);
    if (!check.isSafe) {
      promptInjectionDetected = true;
      flags.push("prompt_injection_detected");
      score -= check.threatLevel === "critical" ? 45 : 25;
      break;
    }
  }

  const attachmentResults = (params.attachments || []).map(scanEmailAttachment);
  for (const att of attachmentResults) {
    if (att.quarantined) {
      flags.push(...att.flags);
      score -= att.threatLevel === "critical" ? 45 : 30;
    }
  }

  const boundedScore = Math.max(0, Math.min(100, score));
  const uniqueFlags = Array.from(new Set(flags));

  let threatLevel: EmailThreatLevel = "none";
  if (boundedScore <= 35 || uniqueFlags.some((f) => ["dmarc_fail", "executable_or_html_magic_bytes", "svg_sniffed_in_binary"].includes(f))) {
    threatLevel = "critical";
  } else if (boundedScore <= 60 || promptInjectionDetected) {
    threatLevel = "high";
  } else if (boundedScore <= 80) {
    threatLevel = "medium";
  } else if (boundedScore < 100 || uniqueFlags.length > 0) {
    threatLevel = "low";
  }

  const phishingSuspected = uniqueFlags.some((f) =>
    ["spf_fail", "dkim_fail", "dmarc_fail", "punycode_homograph_domain", "display_name_domain_spoofing", "deceptive_phishing_links"].includes(f),
  );

  return {
    threatLevel,
    securityScore: boundedScore,
    shouldQuarantine: threatLevel === "high" || threatLevel === "critical",
    promptInjectionDetected,
    phishingSuspected,
    authStatus,
    flags: uniqueFlags,
    attachmentResults,
  };
}
