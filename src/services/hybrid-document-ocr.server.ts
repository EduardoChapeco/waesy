/**
 * hybrid-document-ocr.server.ts — Motor Híbrido Canônico de Leitura de Documentos da Waesy.
 *
 * Arquitetura em 3 Camadas com Fallback e Reforço Automático:
 *  - Camada 1 (Scripts / Visão Mecânica Local): decodificação pure-JS de PDF (CMap, Flate, ObjStm,
 *    coordenadas X/Y) + pdftotext/tesseract quando disponíveis + checagem de densidade textual por página.
 *  - Camada 2 (IA Estruturadora Rápida): quando há texto mecânico denso e confiável, chama Groq/fast_json
 *    em sub-segundo com custo mínimo.
 *  - Camada 3 (Visão Computacional IA Multimodal): dispara automaticamente como fallback OU reforço
 *    quando o arquivo é imagem, PDF escaneado/baixa densidade, ou quando a Camada 2 falha ou retorna
 *    resultado incompleto — preservando SEMPRE o PDF nativo original para Gemini/Claude/OpenAI/OpenRouter
 *    em vez de substituí-lo por logotipos/fotos JPEG embutidos.
 */

import { executeUnifiedAiCall, type ApiProvider } from "./api-orchestrator.functions";
import {
  extractDocumentMechanically,
  type MechanicalDocumentExtraction,
} from "./mechanical-document-extractor.server";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import {
  mergeHybridOcrPayloads,
  sanitizeOcrPayloadDeep,
} from "@/lib/ai/ocr-payload-sanitizer";

export interface HybridDocumentInput {
  base64?: string;
  mimeType?: string;
  fileName?: string;
  rawText?: string;
}

export interface PreparedHybridDocument {
  normalizedBase64?: string;
  normalizedMime: string;
  fileName?: string;
  isPdf: boolean;
  mechanical: MechanicalDocumentExtraction | null;
  mechanicalText: string;
  /**
   * Indica se o texto mecânico tem densidade suficiente por página para tentar
   * primeiro a Camada 2 (IA texto rápida) sem pular direto para Visão IA.
   */
  hasReliableMechanicalText: boolean;
  /**
   * Payloads primários para Visão Computacional IA (Camada 3).
   * Para PDFs, preserva o `application/pdf` original (suportado nativamente por Gemini,
   * Anthropic, OpenAI e OpenRouter) para nunca substituir um documento inteiro por um
   * logo/foto JPEG embutido.
   */
  primaryVisionPayloads: Array<{ mimeType: string; base64: string }>;
  /**
   * Fallback secundário de imagens extraídas (caso o PDF nativo falhe em algum provedor).
   */
  fallbackImagePages: Array<{ mimeType: string; base64: string }>;
}

/**
 * Avalia se o texto mecânico extraído realmente cobre o documento inteiro.
 * Evita falso-positivo em PDFs escaneados multi-página que possuem apenas um
 * carimbo/rodapé de 45 caracteres pesquisáveis.
 */
export function isMechanicalTextDenseEnough(
  mech: MechanicalDocumentExtraction | null,
  minCharsSinglePage = 40,
  minCharsPerAdditionalPage = 50,
): boolean {
  if (!mech || mech.needsVisionModel) return false;
  const trimmed = (mech.text || "").trim();
  if (trimmed.length < minCharsSinglePage) return false;
  const pages = Math.max(1, Number(mech.pageCount || 1));
  if (pages > 1) {
    const requiredChars = Math.min(400, minCharsSinglePage + (pages - 1) * minCharsPerAdditionalPage);
    if (trimmed.length < requiredChars) {
      return false;
    }
  }
  return true;
}

/**
 * Executa a Camada 1 (scripts / extração mecânica local) para um documento individual
 * e prepara os payloads seguros para as Camadas 2 (IA texto) e 3 (Visão IA).
 */
export async function prepareHybridDocument(
  input: HybridDocumentInput,
  options?: { minCharsSinglePage?: number },
): Promise<PreparedHybridDocument> {
  const minChars = options?.minCharsSinglePage ?? 40;
  const rawTextTrimmed = input.rawText?.trim() || "";

  const normalizedMedia = input.base64
    ? normalizeMultimodalMedia({
        base64: input.base64,
        mimeType: inferMimeTypeFromFileName(input.fileName, input.mimeType || "application/pdf"),
        filename: input.fileName,
      })
    : null;

  const normalizedBase64 = normalizedMedia?.base64;
  const normalizedMime =
    normalizedMedia?.mimeType ||
    inferMimeTypeFromFileName(input.fileName, input.mimeType || "application/pdf");
  const isPdf = Boolean(normalizedMedia?.isPdf);

  let mechanical: MechanicalDocumentExtraction | null = null;
  let mechanicalText = rawTextTrimmed;
  let fallbackImagePages: Array<{ mimeType: string; base64: string }> = [];

  if (normalizedBase64 && !rawTextTrimmed) {
    try {
      mechanical = await extractDocumentMechanically({
        base64: normalizedBase64,
        mimeType: normalizedMime,
        name: input.fileName,
      });
      if (mechanical?.text && mechanical.text.trim().length > 0) {
        mechanicalText = mechanical.text.trim();
      }
      if (mechanical?.imagePages && mechanical.imagePages.length > 0) {
        fallbackImagePages = mechanical.imagePages;
      } else if (mechanical?.imageBase64) {
        fallbackImagePages = [
          {
            mimeType: mechanical.imageMime || "image/jpeg",
            base64: mechanical.imageBase64,
          },
        ];
      }
    } catch (err) {
      console.warn("[hybrid-document-ocr] Camada mecânica indisponível:", err);
    }
  }

  const hasReliableMechanicalText =
    Boolean(rawTextTrimmed) || isMechanicalTextDenseEnough(mechanical, minChars);

  // Para PDFs: envia o PDF nativo original como payload primário de Visão IA (Gemini/Claude/OpenAI/OpenRouter
  // renderizam todas as páginas, tabelas e vetores sem perder texto ou pegar apenas o logo do cabeçalho).
  const primaryVisionPayloads: Array<{ mimeType: string; base64: string }> = normalizedBase64
    ? [{ mimeType: normalizedMime, base64: normalizedBase64 }]
    : [];

  return {
    normalizedBase64,
    normalizedMime,
    fileName: input.fileName,
    isPdf,
    mechanical,
    mechanicalText,
    hasReliableMechanicalText,
    primaryVisionPayloads,
    fallbackImagePages,
  };
}

export interface PreparedHybridDocumentBatch {
  documents: PreparedHybridDocument[];
  combinedMechanicalText: string;
  allOriginalVisualPayloads: Array<{ mimeType: string; base64: string }>;
  visionNeededPayloads: Array<{ mimeType: string; base64: string }>;
  fallbackImagePages: Array<{ mimeType: string; base64: string }>;
  allMechanicallyReadable: boolean;
  /**
   * Quando há imagens/scans OU texto consolidado acima de 16KB (lote multi-documento),
   * roteia diretamente para Visão/Contexto longo (Gemini) para evitar truncamento no Groq.
   */
  preferVisionDirectly: boolean;
  fileNames: string[];
}

export const LARGE_FAST_TEXT_THRESHOLD_CHARS = 16_000;

/**
 * Prepara um lote de múltiplos documentos (1..12 PDFs/imagens/textos) aplicando Camada 1
 * mecânica em cada arquivo, consolidando textos com cabeçalhos numerados e preservando
 * 100% dos binários originais para fallback/reforço de Visão IA.
 */
export async function prepareHybridDocumentBatch(
  inputs: HybridDocumentInput[],
  options?: { minCharsSinglePage?: number; maxFiles?: number; maxCombinedTextChars?: number },
): Promise<PreparedHybridDocumentBatch> {
  const maxFiles = options?.maxFiles ?? 12;
  const maxCombinedTextChars = options?.maxCombinedTextChars ?? 80_000;
  const slice = inputs.slice(0, maxFiles);

  const documents = await Promise.all(
    slice.map((doc) => prepareHybridDocument(doc, { minCharsSinglePage: options?.minCharsSinglePage })),
  );

  const textBlocks: string[] = [];
  const allOriginalVisualPayloads: Array<{ mimeType: string; base64: string }> = [];
  const visionNeededPayloads: Array<{ mimeType: string; base64: string }> = [];
  const fallbackImagePages: Array<{ mimeType: string; base64: string }> = [];
  const fileNames: string[] = [];

  documents.forEach((doc, idx) => {
    const label = doc.fileName || `documento_${idx + 1}`;
    fileNames.push(label);

    if (doc.mechanicalText) {
      textBlocks.push(
        documents.length > 1
          ? `--- DOCUMENTO ${idx + 1}: ${label} ---\n${doc.mechanicalText}\n--- FIM DOCUMENTO ${idx + 1} ---`
          : doc.mechanicalText,
      );
    }

    for (const p of doc.primaryVisionPayloads) {
      allOriginalVisualPayloads.push(p);
      if (!doc.hasReliableMechanicalText) {
        visionNeededPayloads.push(p);
      }
    }

    for (const img of doc.fallbackImagePages) {
      fallbackImagePages.push(img);
    }
  });

  const combinedMechanicalText = textBlocks.join("\n\n").slice(0, maxCombinedTextChars);
  const allMechanicallyReadable =
    documents.length > 0 && documents.every((d) => d.hasReliableMechanicalText);
  const preferVisionDirectly =
    !allMechanicallyReadable ||
    visionNeededPayloads.length > 0 ||
    combinedMechanicalText.length > LARGE_FAST_TEXT_THRESHOLD_CHARS;

  return {
    documents,
    combinedMechanicalText,
    allOriginalVisualPayloads: allOriginalVisualPayloads.slice(0, 24),
    visionNeededPayloads: visionNeededPayloads.slice(0, 24),
    fallbackImagePages: fallbackImagePages.slice(0, 24),
    allMechanicallyReadable,
    preferVisionDirectly,
    fileNames,
  };
}

export type HybridOcrEngineSource =
  | "mechanical_plus_llm_text"
  | "hybrid_text_plus_vision"
  | "llm_vision"
  | "deterministic_fallback";

export interface RunHybridJsonOcrOptions {
  document: HybridDocumentInput;
  systemPrompt: string;
  buildTextUserPrompt: (extractedText: string) => string;
  buildVisionUserPrompt: (auxiliaryText: string) => string;
  feature: string;
  storeId?: string;
  ownerId?: string;
  temperature?: number;
  maxTokens?: number;
  minCharsSinglePage?: number;
  preferredTextProvider?: ApiProvider;
  preferredVisionProvider?: ApiProvider;
  /**
   * Avalia se o JSON retornado pela Camada 2 (texto rápido) está suficientemente completo.
   * Retornar `false` dispara automaticamente o reforço da Camada 3 (Visão IA) e mescla ambos.
   */
  isTextResultComplete?: (
    parsedJson: Record<string, any>,
    context: { mechanicalText: string; prepared: PreparedHybridDocument },
  ) => boolean;
}

export interface RunHybridJsonOcrResult {
  rawJson: Record<string, any> | null;
  prepared: PreparedHybridDocument;
  engineSource: HybridOcrEngineSource;
  layersExecuted: Array<"mechanical" | "llm_text" | "llm_vision">;
  provider?: string;
  model?: string;
}

/**
 * Orquestra o pipeline híbrido completo (Camada 1 Mecânica → Camada 2 IA Texto → Camada 3 Visão IA)
 * para qualquer extrator JSON estruturado da plataforma.
 */
export async function runHybridJsonDocumentOcr(
  options: RunHybridJsonOcrOptions,
): Promise<RunHybridJsonOcrResult> {
  const prepared = await prepareHybridDocument(options.document, {
    minCharsSinglePage: options.minCharsSinglePage,
  });

  const layersExecuted: Array<"mechanical" | "llm_text" | "llm_vision"> = [];
  if (prepared.mechanical || prepared.mechanicalText) {
    layersExecuted.push("mechanical");
  }

  let rawJson: Record<string, any> | null = null;
  let engineSource: HybridOcrEngineSource = "deterministic_fallback";
  let usedProvider: string | undefined;
  let usedModel: string | undefined;

  // Camada 2: IA Rápida sobre Texto Mecânico (quando o texto local é denso e confiável)
  if (prepared.hasReliableMechanicalText && prepared.mechanicalText.length > 0) {
    try {
      layersExecuted.push("llm_text");
      const textRes = await executeUnifiedAiCall({
        preferredProvider: options.preferredTextProvider ?? "groq",
        taskType: "fast_json",
        feature: `${options.feature}_fast_text`,
        storeId: options.storeId,
        ownerId: options.ownerId,
        systemPrompt: options.systemPrompt,
        userPrompt: options.buildTextUserPrompt(prepared.mechanicalText),
        responseFormat: "json_object",
        expectJson: true,
        temperature: options.temperature ?? 0.1,
        maxTokens: options.maxTokens,
      });

      const parsed =
        textRes?.parsedJson ??
        extractJsonFromAiText(textRes?.text || textRes?.content || "");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rawJson = sanitizeOcrPayloadDeep(parsed as Record<string, any>);
        engineSource = "mechanical_plus_llm_text";
        usedProvider = textRes?.provider;
        usedModel = textRes?.model;
      }
    } catch (textErr) {
      console.warn(`[hybrid-document-ocr:${options.feature}] Camada 2 (IA texto) falhou, escalando para Visão IA:`, textErr);
    }
  }

  const textComplete =
    rawJson !== null &&
    (options.isTextResultComplete
      ? options.isTextResultComplete(rawJson, {
          mechanicalText: prepared.mechanicalText,
          prepared,
        })
      : Object.keys(rawJson).length > 0);

  // Camada 3: Visão Computacional IA Multimodal (Fallback ou Reforço Híbrido)
  const hasVisualSource = prepared.primaryVisionPayloads.length > 0;
  if ((!rawJson || !textComplete) && hasVisualSource) {
    layersExecuted.push("llm_vision");
    const tryVisionPayloads = async (payloads: Array<{ mimeType: string; base64: string }>) => {
      const visionRes = await executeUnifiedAiCall({
        preferredProvider: options.preferredVisionProvider ?? "gemini",
        taskType: "ocr",
        feature: `${options.feature}_vision`,
        storeId: options.storeId,
        ownerId: options.ownerId,
        systemPrompt: options.systemPrompt,
        userPrompt: options.buildVisionUserPrompt(prepared.mechanicalText),
        images: payloads,
        responseFormat: "json_object",
        expectJson: true,
        temperature: options.temperature ?? 0.1,
        maxTokens: options.maxTokens,
      });
      const parsed =
        visionRes?.parsedJson ??
        extractJsonFromAiText(visionRes?.text || visionRes?.content || "");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return {
          parsed: sanitizeOcrPayloadDeep(parsed as Record<string, any>),
          provider: visionRes?.provider,
          model: visionRes?.model,
        };
      }
      return null;
    };

    try {
      let visionHit = await tryVisionPayloads(prepared.primaryVisionPayloads).catch((primaryErr) => {
        console.warn(`[hybrid-document-ocr:${options.feature}] Visão IA no arquivo original falhou:`, primaryErr);
        return null;
      });

      // Fallback secundário: se o PDF nativo falhou mas temos páginas JPEG embutidas, tenta elas
      if (!visionHit && prepared.isPdf && prepared.fallbackImagePages.length > 0) {
        visionHit = await tryVisionPayloads(prepared.fallbackImagePages).catch((imgErr) => {
          console.warn(`[hybrid-document-ocr:${options.feature}] Visão IA nas páginas JPEG embutidas falhou:`, imgErr);
          return null;
        });
      }

      if (visionHit) {
        const hadTextLayer = rawJson !== null;
        rawJson = mergeHybridOcrPayloads(rawJson, visionHit.parsed);
        engineSource = hadTextLayer ? "hybrid_text_plus_vision" : "llm_vision";
        usedProvider = visionHit.provider;
        usedModel = visionHit.model;
      }
    } catch (visionErr) {
      console.warn(`[hybrid-document-ocr:${options.feature}] Camada 3 (Visão IA) falhou:`, visionErr);
    }
  }

  return {
    rawJson,
    prepared,
    engineSource,
    layersExecuted,
    provider: usedProvider,
    model: usedModel,
  };
}
