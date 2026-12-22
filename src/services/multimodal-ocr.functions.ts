/**
 * multimodal-ocr.functions.ts — Motor Universal de OCR e Visão Multimodal
 * da Plataforma Waesy (Padrão BigTech).
 *
 * Suporta extração de múltiplos documentos (PDF, imagens, fotos de vouchers,
 * recibos de balcão, CRLV, contratos de locação e fichas de serviço) e compila
 * diretamente para a estrutura canônica do DigitalCompanionCard 9:16 e formulários de nicho.
 */

import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import { z } from "zod";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import {
  LARGE_FAST_TEXT_THRESHOLD_CHARS,
  prepareHybridDocumentBatch,
  runHybridJsonDocumentOcr,
} from "./hybrid-document-ocr.server";
import {
  formatUserFacingOcrError,
  mergeHybridOcrPayloads,
  ocrNullishString,
  sanitizeOcrPayloadDeep,
} from "@/lib/ai/ocr-payload-sanitizer";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import type {
  CompanionCardNiche,
  CompanionCardSectionItem,
  CompanionRuleItem,
  CompanionContactItem,
} from "@/types/digital-companion";

export interface UniversalOcrResult {
  niche: CompanionCardNiche;
  title: string;
  subtitle?: string;
  code?: string;
  companyName: string;
  companyLogoUrl?: string | null;
  participantsLabel?: string;
  participants: string[];
  sections: CompanionCardSectionItem[];
  rules: CompanionRuleItem[];
  emergencyContacts: CompanionContactItem[];
  customWhatsAppText?: string;
  observations?: string;
  financials?: {
    totalCents?: number;
    pixKey?: string;
    dueDate?: string;
    installmentsCount?: number;
  };
  clientName?: string;
  clientDocument?: string;
  clientPhone?: string;
  providerName?: string;
  providerDocument?: string;
  destinationCity?: string;
  financial?: {
    totalAmountCents?: number;
    paymentMethod?: string;
    installments?: number;
    installmentAmountCents?: number;
  };
  rulesAndNotes?: string[];
  dates?: {
    departure?: string;
    return?: string;
  };
  flightSegments?: Array<{
    airline?: string;
    flightNumber?: string;
    locator?: string;
    origin?: string;
    destination?: string;
    departureTime?: string;
    arrivalTime?: string;
    stopsCount?: number;
    connectionAirports?: string[];
    connectionWait?: string;
    totalDuration?: string;
  }>;
  hotel?: {
    name?: string;
    checkIn?: string;
    checkOut?: string;
    address?: string;
  };
  hotels?: Array<{
    name?: string;
    city?: string;
    checkIn?: string;
    checkOut?: string;
    nights?: number;
    roomType?: string;
    mealPlan?: string;
    confirmation?: string;
    address?: string;
  }>;
  transfers?: Array<{
    name?: string;
    type?: string;
    origin?: string;
    destination?: string;
    date?: string;
    pickupTime?: string;
    vehicle?: string;
  }>;
  itinerary_days?: Array<{
    day_number: number;
    date?: string;
    city?: string;
    title: string;
    description: string;
    hotel_name?: string;
    included_meals?: string[];
    transfers?: string[];
    activities?: string[];
  }>;
  rawExtracted?: Record<string, any>;
  confidence: "high" | "medium" | "low";
}

export type UniversalOcrMimeType = "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | "image/tiff";

const SYSTEM_INSTRUCTION_OCR = `Você é um motor especializado de OCR e Extração de Documentos da Plataforma Waesy.
Analise os documentos fornecidos (vouchers de turismo, passagens aéreas, reservas de hotel, contratos de locação, fichas de serviço, vistorias).
Extraia e retorne EXCLUSIVAMENTE um JSON estruturado com as propriedades:
- niche: "tourism" | "real_estate" | "service" | "auto" | "retail" | "health"
- title: string
- subtitle?: string
- code?: string (localizador, PNR ou código do documento; em voos com conexão na mesma data/jornada, ex: XAP->GRU->SSA, mantenha a mesma direção "ida" para todos os trechos da ida; em vouchers de passeios extras, capture horários, ponto de encontro, endereço, contatos/WhatsApp, localizador, inclusões e roteiro completo em details/rawText)
- companyName: string (companhia aérea, agência, hotel ou emissora)
- clientName?: string (nome do passageiro principal/titular)
- clientPhone?: string (telefone ou WhatsApp)
- destinationCity?: string (cidade de destino)
- dates?: { departure?: string, return?: string }
- flightSegments?: array de { airline, flightNumber, locator, origin, destination, departureTime, arrivalTime, stopsCount, connectionAirports, connectionWait, totalDuration }
- hotel?: { name, checkIn, checkOut, address }
- hotels?: array de { name, city, checkIn, checkOut, nights, roomType, mealPlan, confirmation, address } (para circuitos com múltiplos hotéis)
- transfers?: array de { name, type, origin, destination, date, pickupTime, vehicle }
- itinerary_days?: array de { day_number, date, city, title, description, hotel_name, included_meals, transfers, activities } (para circuitos multi-dia)
- participants: array de strings com nomes dos participantes/passageiros
- sections: array de seções canônicas de DigitalCompanionCard
- rules: array de regras (bagagem, check-in, multas, cancelamento)
- emergencyContacts: array de contatos de emergência
- financials?: { totalCents?: number, paymentMethod?: string, installmentsCount?: number, pixKey?: string, dueDate?: string }
- confidence: "high" | "medium" | "low"`;

const FileItemSchema = z.object({
  base64: z.string().min(16).max(35_000_000),
  mimeType: z.string().max(120).default("application/pdf"),
  name: z.string().max(255).optional(),
});

export const parseUniversalDocumentOCR = createServerFn({ method: "POST" })
  .validator(
    z.object({
      files: z.array(FileItemSchema).min(1),
      nicheHint: z
        .enum(["tourism", "real_estate", "service", "auto", "retail", "health", "general"])
        .optional()
        .default("general"),
      contextHint: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }): Promise<UniversalOcrResult> => {
    const { files, nicheHint, contextHint } = input;
    const validatedNiche = validateNiche(nicheHint, "tourism");

    const normalizedFiles = files.slice(0, 12).map((file) => {
      const inferredMime = inferMimeTypeFromFileName(file.name, file.mimeType);
      const norm = normalizeMultimodalMedia({
        base64: file.base64,
        mimeType: inferredMime,
        filename: file.name,
      });
      return {
        ...file,
        base64: norm.base64,
        mimeType: norm.mimeType,
        name: file.name || norm.filename,
      };
    });

    // Motor Híbrido Unificado (Camada 1 Mecânica + Camada 2 Texto IA + Camada 3 Visão IA com fallback em páginas)
    const batch = await prepareHybridDocumentBatch(
      normalizedFiles.map((f) => ({ base64: f.base64, mimeType: f.mimeType, fileName: f.name })),
      { minCharsSinglePage: 40 },
    );
    const mechanicalText = (batch?.combinedMechanicalText || "").slice(0, 80_000);
    const allMechanicallyReadable = Boolean(batch?.allMechanicallyReadable);
    const originalVisualPayloads =
      Array.isArray(batch?.allOriginalVisualPayloads) && batch.allOriginalVisualPayloads.length > 0
        ? batch.allOriginalVisualPayloads
        : normalizedFiles.map((f) => ({ mimeType: f.mimeType, base64: f.base64 }));
    const fallbackEmbeddedImages = Array.isArray(batch?.fallbackImagePages) ? batch.fallbackImagePages : [];

    const isParsedResultEmpty = (res: UniversalOcrResult | null) =>
      !res ||
      (res.sections.length === 0 &&
        res.participants.length === 0 &&
        res.rules.length === 0 &&
        (!res.flightSegments || res.flightSegments.length === 0) &&
        !res.hotel?.name &&
        (!res.hotels || res.hotels.length === 0) &&
        (!res.code || res.title === "Documento Carregado"));

    // Tokenomics: Cobra tokens via Tollbooth ACID se executado no contexto de loja/agência
    const identity = await getServerIdentity().catch(() => null);
    let rawMergedPayload: Record<string, any> | null = null;
    let parsedOcrResult: UniversalOcrResult | null = null;
    let lastError: unknown = null;

    // Camada 2 (IA rápida sobre texto mecânico) quando todos os arquivos têm texto denso e cabem na janela rápida
    if (allMechanicallyReadable && !batch.preferVisionDirectly && mechanicalText.length <= LARGE_FAST_TEXT_THRESHOLD_CHARS) {
      try {
        const aiRes = await executeUnifiedAiCall({
          systemInstruction: SYSTEM_INSTRUCTION_OCR,
          userPrompt: `Analise cuidadosamente todos os documentos/páginas anexados (${contextHint || "documento geral"}). Extraia todas as pernas de viagem, itens de serviço, regras, contatos e datas estruturadas.
Texto extraído mecanicamente:${mechanicalText}`,
          images: [],
          taskType: "fast_json",
          feature: "universal_document_ocr_fast_text",
          storeId: identity?.store_id || undefined,
          ownerId: identity?.id || undefined,
          temperature: 0.1,
          expectJson: true,
          responseFormat: "json_object",
          preferredProvider: "groq",
        });
        const rawText =
          aiRes.parsedJson ?? extractJsonFromAiText(aiRes.text || aiRes.content || "");
        if (rawText && typeof rawText === "object") {
          rawMergedPayload = sanitizeOcrPayloadDeep(rawText as Record<string, any>);
          parsedOcrResult = parseOcrResponse(rawMergedPayload, validatedNiche);
        }
      } catch (err) {
        lastError = err;
        console.warn("[multimodal-ocr] Camada 2 (IA texto) falhou, escalando para Visão IA:", err);
      }
    }

    // Camada 3 (Visão Computacional IA Multimodal): executa direto para scans/imagens/lotes grandes OU como fallback
    // automático caso a Camada 2 falhe ou retorne resultado vazio/incompleto.
    const textHasFlightLocatorHint = /\b(?:localizador|pnr|record\s+locator|c[óo]d(?:igo)?(?:\s+de)?\s+reserva)\b/i.test(mechanicalText);
    const fastMissingFlightLocator =
      textHasFlightLocatorHint &&
      Array.isArray(parsedOcrResult?.flightSegments) &&
      parsedOcrResult.flightSegments.length > 0 &&
      parsedOcrResult.flightSegments.some((seg) => !seg.locator);

    if ((isParsedResultEmpty(parsedOcrResult) || fastMissingFlightLocator) && originalVisualPayloads.length > 0) {
      const callVisionUniversal = async (imgs: Array<{ mimeType: string; base64: string }>) => {
        const aiRes = await executeUnifiedAiCall({
          systemInstruction: SYSTEM_INSTRUCTION_OCR,
          userPrompt: `Analise cuidadosamente todos os documentos/páginas anexados (${contextHint || "documento geral"}). Extraia todas as pernas de viagem, itens de serviço, regras, contatos e datas estruturadas.
Texto extraído mecanicamente (fonte auxiliar; valide visualmente contra o documento):${mechanicalText || "\n[nenhum texto mecânico disponível]"}`,
          images: imgs,
          taskType: "ocr",
          feature: "universal_document_ocr_vision",
          storeId: identity?.store_id || undefined,
          ownerId: identity?.id || undefined,
          temperature: 0.1,
          expectJson: true,
          responseFormat: "json_object",
          preferredProvider: "gemini",
        });
        const rawVision =
          aiRes.parsedJson ?? extractJsonFromAiText(aiRes.text || aiRes.content || "");
        return rawVision && typeof rawVision === "object"
          ? sanitizeOcrPayloadDeep(rawVision as Record<string, any>)
          : null;
      };

      try {
        const primaryImages =
          originalVisualPayloads.length > 0 ? originalVisualPayloads : fallbackEmbeddedImages.slice(0, 16);
        let visionRaw = await callVisionUniversal(primaryImages).catch((err) => {
          lastError = err;
          console.warn("[multimodal-ocr] Erro no pool de visão unificada:", err?.message || err);
          return null;
        });

        if (!visionRaw && fallbackEmbeddedImages.length > 0) {
          visionRaw = await callVisionUniversal(fallbackEmbeddedImages.slice(0, 16)).catch((err) => {
            lastError = err;
            return null;
          });
        }

        if (visionRaw) {
          rawMergedPayload = mergeHybridOcrPayloads(rawMergedPayload, visionRaw);
          parsedOcrResult = parseOcrResponse(rawMergedPayload, validatedNiche);
        }
      } catch (err: any) {
        lastError = err;
        console.warn("[multimodal-ocr] Erro no pool de visão unificada:", err?.message);
      }
    }

    if (!parsedOcrResult) {
      throw new Error(formatUserFacingOcrError(lastError));
    }

    if (isParsedResultEmpty(parsedOcrResult)) {
      throw new Error(
        "A leitura OCR não conseguiu extrair dados legíveis deste arquivo. Envie um PDF ou imagem mais nítida.",
      );
    }

    if (mechanicalText && Array.isArray(parsedOcrResult.flightSegments) && parsedOcrResult.flightSegments.length > 0) {
      try {
        const { backfillFlightLocatorsAndTickets } = await import("@/lib/tourism/aviation-locator-extractor");
        const resolved = backfillFlightLocatorsAndTickets({
          text: mechanicalText,
          flights: parsedOcrResult.flightSegments,
          passengers: [],
          generalLocator: parsedOcrResult.code,
        });
        parsedOcrResult.flightSegments = resolved.flights;
      } catch {
        // Não-bloqueante
      }
    }

    // Cobra tokens somente após extração real confirmada (evita cobrança por erro de IA).
    if (identity?.store_id) {
      const db = getServerClient();
      const fingerprint = crypto.createHash("sha256")
        .update(files.map((file) => `${file.mimeType}:${file.name || ""}:${file.base64}`).join("|"))
        .update(`|${nicheHint}|${contextHint || ""}`)
        .digest("hex");
      const idempotencyKey = `ocr_${identity.store_id}_${fingerprint}`;
      const { data: chargeRes, error: chargeErr } = await db.rpc("charge_token_tollbooth", {
        p_store_id: identity.store_id,
        p_tokens_to_consume: 5,
        p_action_type: "multimodal_ocr_parse",
        p_description: `OCR Inteligente de Documento (${contextHint || "proposta/cotação"}) via Visão Computacional`,
        p_idempotency_key: idempotencyKey,
        p_service_category: "ai_vision",
        p_time_saved_minutes: 15,
        p_metadata: {
          actor_id: identity.id,
          file_count: files.length,
          niche: nicheHint,
        },
      });

      if (chargeErr) {
        console.warn("[multimodal-ocr] Aviso no Ledger de Tokens:", chargeErr.message);
      } else if (chargeRes && !(chargeRes as any).success) {
        throw new Error((chargeRes as any).message || "Saldo de tokens insuficiente para processamento de OCR.");
      }
    }

    return parsedOcrResult;
  });

function parseOcrResponse(raw: any, defaultNiche: CompanionCardNiche): UniversalOcrResult {
  let parsed = raw;
  if (typeof raw === "string") {
    const extracted = extractJsonFromAiText(raw);
    if (!extracted || typeof extracted !== "object") {
      return buildGracefulFallback(defaultNiche, "Falha ao processar o formato estruturado.");
    }
    parsed = extracted;
  }

  if (!parsed || typeof parsed !== "object") {
    return buildGracefulFallback(defaultNiche, "IA não retornou dados textuais legíveis.");
  }

  return {
    niche: validateNiche(parsed.niche, defaultNiche),
    title: parsed.title || "Documento Digital Identificado",
    subtitle: parsed.subtitle || undefined,
    code: parsed.code || undefined,
    companyName: parsed.companyName || "Não identificado",
    companyLogoUrl: null,
    participantsLabel: parsed.participantsLabel || "Participantes",
    participants: Array.isArray(parsed.participants) ? parsed.participants.filter(Boolean) : [],
    sections: Array.isArray(parsed.sections) ? parsed.sections : [],
    rules: Array.isArray(parsed.rules) ? parsed.rules : [],
    emergencyContacts: Array.isArray(parsed.emergencyContacts) ? parsed.emergencyContacts : [],
    observations: parsed.observations || undefined,
    financials: parsed.financials || (parsed.financial ? {
      totalCents: parsed.financial.totalAmountCents || parsed.financial.totalCents,
      paymentMethod: parsed.financial.paymentMethod,
      installmentsCount: parsed.financial.installments || parsed.financial.installmentsCount,
    } : undefined),
    financial: parsed.financial || (parsed.financials ? {
      totalAmountCents: parsed.financials.totalCents,
      paymentMethod: parsed.financials.paymentMethod,
      installments: parsed.financials.installmentsCount,
    } : undefined),
    clientName: parsed.clientName || (Array.isArray(parsed.participants) && parsed.participants[0]) || undefined,
    clientDocument: parsed.clientDocument || undefined,
    clientPhone: parsed.clientPhone || undefined,
    destinationCity: parsed.destinationCity || undefined,
    dates: parsed.dates || undefined,
    flightSegments: Array.isArray(parsed.flightSegments) ? parsed.flightSegments : undefined,
    hotel: parsed.hotel || undefined,
    hotels: Array.isArray(parsed.hotels) ? parsed.hotels : undefined,
    transfers: Array.isArray(parsed.transfers) ? parsed.transfers : undefined,
    itinerary_days: Array.isArray(parsed.itinerary_days) ? parsed.itinerary_days : undefined,
    rawExtracted: parsed,
    confidence: parsed.confidence || "high",
  };
}

function validateNiche(niche: any, fallback: CompanionCardNiche): CompanionCardNiche {
  const valid: CompanionCardNiche[] = [
    "tourism",
    "real_estate",
    "service",
    "auto",
    "retail",
    "health",
  ];
  if (valid.includes(niche)) return niche;
  if (valid.includes(fallback)) return fallback;
  return "tourism";
}

function buildGracefulFallback(niche: CompanionCardNiche, reason: string): UniversalOcrResult {
  return {
    niche: validateNiche(niche, "tourism"),
    title: "Documento Carregado",
    subtitle: "Revisão manual necessária",
    code: undefined,
    companyName: "Não identificado",
    participantsLabel: "Titular",
    participants: [],
    sections: [
      {
        type: "custom",
        badge: "Atenção",
        title: "Reconhecimento Parcial",
        subtitle: reason,
        details: [
          {
            label: "Instrução",
            value: "Preencha ou ajuste os dados deste documento diretamente no editor.",
            highlight: true,
          },
        ],
      },
    ],
    rules: [
      {
        title: "Verificação de Dados",
        description: "Confira as datas, horários e números do documento com a via impressa oficial.",
        badge: "Conferência",
        highlight: true,
      },
    ],
    emergencyContacts: [],
    confidence: "low",
  };
}

export const IdentityDocumentOcrResultSchema = z.object({
  full_name: ocrNullishString(),
  document_type: z.preprocess((val) => {
    if (typeof val !== "string") return "rg";
    const low = val.trim().toLowerCase();
    if (low === "passport" || low === "passaporte") return "passport";
    if (low === "cnh" || low === "habilitacao" || low === "habilitação") return "cnh";
    if (low === "cpf") return "cpf";
    return "rg";
  }, z.enum(["passport", "rg", "cnh", "cpf"]).default("rg")),
  document_number: ocrNullishString(),
  cpf: ocrNullishString(),
  document_expiry: ocrNullishString(),
  birth_date: ocrNullishString(),
  nationality: ocrNullishString(),
  confidence: z.preprocess((val) => {
    if (typeof val !== "string") return "medium";
    const low = val.trim().toLowerCase();
    if (low === "high" || low === "alta") return "high";
    if (low === "low" || low === "baixa") return "low";
    return "medium";
  }, z.enum(["high", "medium", "low"]).default("medium")),
});

export type IdentityDocumentOcrResult = z.infer<typeof IdentityDocumentOcrResultSchema>;

/**
 * Extrai dados cadastrais de documentos de identidade (RG, CNH, Passaporte, CPF)
 * usando o motor híbrido 3 camadas (texto mecânico -> Groq -> Visão IA).
 */
export const extractIdentityDocumentOcr = createServerFn({ method: "POST" })
  .validator(
    z.object({
      base64: z.string().min(16).max(35_000_000),
      mimeType: z.string().max(120).default("image/jpeg"),
      fileName: z.string().max(255).optional(),
      tripId: z.string().uuid().optional().nullable(),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data: input }): Promise<IdentityDocumentOcrResult> => {
    const identity = await getServerIdentity().catch(() => null);
    let tokenStoreId: string | undefined;

    if (!identity) {
      if (input.tripId && input.portalToken) {
        const db = getServerClient();
        const { data: trip } = await db
          .from("tourism_trips")
          .select("id, store_id, portal_content")
          .eq("id", input.tripId)
          .maybeSingle();
        const pc = ((trip as any)?.portal_content && typeof (trip as any).portal_content === "object")
          ? (trip as any).portal_content
          : {};
        const savedToken = String(pc.public_token || "").trim();
        const expAt = pc.public_token_expires_at ? new Date(pc.public_token_expires_at).getTime() : null;
        const expired = Boolean(expAt && !Number.isNaN(expAt) && expAt < Date.now());
        if (!trip || expired || savedToken.length < 16 || savedToken !== String(input.portalToken).trim()) {
          throw new Error("Autenticação necessária para executar OCR de documentos.");
        }
        tokenStoreId = trip.store_id;
      } else {
        throw new Error("Autenticação necessária para executar OCR de documentos.");
      }
    }

    const inferredMime = inferMimeTypeFromFileName(input.fileName, input.mimeType);
    const norm = normalizeMultimodalMedia({
      base64: input.base64,
      mimeType: inferredMime,
      filename: input.fileName,
    });

    const systemPrompt = `Você é um motor de OCR especializado em documentos de identificação brasileiros e internacionais (RG, CNH, Passaporte, CPF).
Extraia EXCLUSIVAMENTE um JSON válido com:
- full_name: nome completo do titular (sem abreviações)
- document_type: "passport" | "rg" | "cnh" | "cpf"
- document_number: número principal do documento (passaporte, RG, registro CNH ou CPF)
- cpf: CPF somente dígitos ou formatado, se constar no documento
- document_expiry: data de validade no formato YYYY-MM-DD (se houver)
- birth_date: data de nascimento no formato YYYY-MM-DD (se houver)
- nationality: nacionalidade (ex: "Brasileira")
- confidence: "high" | "medium" | "low"`;

    const result = await runHybridJsonDocumentOcr({
      document: {
        base64: norm.base64,
        mimeType: norm.mimeType,
        fileName: input.fileName || norm.filename,
      },
      systemPrompt,
      buildTextUserPrompt: (extractedText) =>
        `Extraia os dados do documento de identidade abaixo e retorne apenas JSON:\n\n${extractedText.slice(0, 15_000)}`,
      buildVisionUserPrompt: (auxiliaryText) =>
        `Leia este documento de identidade (RG, CNH, Passaporte ou CPF) e retorne apenas o JSON estruturado.${
          auxiliaryText ? `\n\nTexto auxiliar:\n${auxiliaryText.slice(0, 8_000)}` : ""
        }`,
      feature: "identity_document_ocr",
      storeId: identity?.store_id || tokenStoreId || undefined,
      ownerId: identity?.id || undefined,
      minCharsSinglePage: 25,
      isTextResultComplete: (parsed) => Boolean(parsed?.full_name || parsed?.document_number || parsed?.cpf),
    });

    if (!result.rawJson) {
      return {
        document_type: "rg",
        confidence: "low",
      };
    }

    const parsed = IdentityDocumentOcrResultSchema.safeParse(sanitizeOcrPayloadDeep(result.rawJson));
    if (!parsed.success) {
      return {
        document_type: "rg",
        confidence: "low",
      };
    }

    return parsed.data;
  });
