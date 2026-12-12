/**
 * multimodal-payload.ts — Formatação canônica de anexos (imagens e PDFs)
 * para Gemini, Anthropic, OpenAI e OpenRouter, além de parsing JSON resiliente.
 */

export interface MultimodalMediaInput {
  mimeType?: string;
  base64: string;
  filename?: string;
}

export interface NormalizedMultimodalMedia {
  mimeType: string;
  base64: string;
  filename: string;
  isPdf: boolean;
}

export function stripBase64DataUrlPrefix(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const match = /^data:[^;]+;base64,(.+)$/is.exec(trimmed);
  if (match) return match[1].replace(/\s+/g, "");
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, "");
  }
  return trimmed.replace(/\s+/g, "");
}

export function inferMimeFromBase64Signature(base64: string, fallbackMime = "image/jpeg"): string {
  if (!base64) return fallbackMime;
  if (base64.startsWith("JVBERi0")) return "application/pdf";
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("iVBORw0KGgo")) return "image/png";
  if (base64.startsWith("UklGR")) return "image/webp";
  if (base64.startsWith("R0lGOD")) return "image/gif";
  return fallbackMime;
}

export function inferMimeTypeFromFileName(fileName?: string, declaredMime?: string): string {
  const cleanDeclared = (declaredMime || "").split(";")[0].trim().toLowerCase();
  if (cleanDeclared && cleanDeclared !== "application/octet-stream") {
    return cleanDeclared === "image/jpg" ? "image/jpeg" : cleanDeclared;
  }
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".tiff") || lower.endsWith(".tif")) return "image/tiff";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  return cleanDeclared || "application/octet-stream";
}

export function parseSupabaseStorageUrl(rawUrl: string): { bucket: string; path: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const match = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/.exec(
      parsed.pathname,
    );
    if (!match) return null;
    return {
      bucket: decodeURIComponent(match[1]),
      path: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

export function normalizeMultimodalMedia(item: MultimodalMediaInput): NormalizedMultimodalMedia {
  const rawMimeFromDataUrl = /^data:([^;,]+)[;,]/i.exec(item.base64 || "")?.[1]?.toLowerCase();
  const base64 = stripBase64DataUrlPrefix(item.base64);
  const rawDeclared = (item.mimeType || rawMimeFromDataUrl || "").split(";")[0].trim().toLowerCase();
  const declaredMime = rawDeclared === "image/jpg" ? "image/jpeg" : rawDeclared;
  const mimeType =
    declaredMime && declaredMime !== "application/octet-stream"
      ? declaredMime
      : inferMimeFromBase64Signature(base64, "image/jpeg");
  const isPdf = mimeType === "application/pdf" || Boolean(item.filename?.toLowerCase().endsWith(".pdf"));
  const resolvedMime = isPdf ? "application/pdf" : mimeType;
  const ext = isPdf ? "pdf" : resolvedMime.split("/")[1]?.replace("jpeg", "jpg") || "bin";
  return {
    mimeType: resolvedMime,
    base64,
    filename: item.filename?.trim() || `document.${ext}`,
    isPdf,
  };
}

export function buildOpenAiCompatibleUserContent(
  text: string,
  media: MultimodalMediaInput[],
): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [{ type: "text", text: text || "Analise os documentos anexados." }];
  for (const item of media) {
    const norm = normalizeMultimodalMedia(item);
    if (!norm.base64) continue;
    if (norm.isPdf) {
      parts.push({
        type: "file",
        file: {
          filename: norm.filename,
          file_data: `data:application/pdf;base64,${norm.base64}`,
        },
      });
    } else {
      parts.push({
        type: "image_url",
        image_url: {
          url: `data:${norm.mimeType};base64,${norm.base64}`,
        },
      });
    }
  }
  return parts;
}

export function buildAnthropicUserContent(
  text: string,
  media: MultimodalMediaInput[],
): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [];
  for (const item of media) {
    const norm = normalizeMultimodalMedia(item);
    if (!norm.base64) continue;
    if (norm.isPdf) {
      parts.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: norm.base64,
        },
      });
    } else {
      parts.push({
        type: "image",
        source: {
          type: "base64",
          media_type: norm.mimeType || "image/jpeg",
          data: norm.base64,
        },
      });
    }
  }
  parts.push({ type: "text", text: text || "Analise os documentos anexados." });
  return parts;
}

export function hasPdfInMedia(media?: MultimodalMediaInput[]): boolean {
  if (!Array.isArray(media) || media.length === 0) return false;
  return media.some((m) => normalizeMultimodalMedia(m).isPdf);
}

export function extractJsonFromAiText(rawContent: string): unknown {
  const content = String(rawContent || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*|\s*```/gi, "")
    .trim();
  if (!content) return undefined;
  try {
    return JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

export function isKeyQuarantineWorthyStatus(statusCode?: number): boolean {
  if (statusCode === undefined) return true;
  if (statusCode === 401 || statusCode === 402 || statusCode === 403 || statusCode === 429) {
    return true;
  }
  return statusCode >= 500;
}
