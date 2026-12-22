/**
 * travel-ai-extractor.functions.ts — Motor de Extração Inteligente de Anúncios de Viagem por Mídia/Prints
 * e Matching no Banco Central de Hotéis e Destinos.
 * Padrão BigTech | Zero Mocks | Integração com executeUnifiedAiCall
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requireStaff } from "@/lib/server-access";
import { enforceRateLimit } from "@/lib/rate-limiter";
import {
  ocrNullishInt,
  ocrNullishString,
  ocrNullishStringArray,
} from "@/lib/ai/ocr-payload-sanitizer";
import { executeUnifiedAiCall } from "./api-orchestrator.functions";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import { getDefaultCity } from "@/lib/brand.config";
import { getHotelByNameOrSlug, normalizeHotelName } from "@/lib/data/hotels-resorts-catalog";
import { internalEvaluateOfferMatches } from "./travel-commercial-intelligence.functions";
import {
  matchQuotedRoom,
  resolveCanonicalHotel,
  upsertCanonicalHotelAndRooms,
} from "./hotel-canonical-resolver.server";

// ============================================================
// Schemas e Contratos de Dados
// ============================================================

export const ExtractedTravelAdSchema = z.object({
  title: ocrNullishString().transform((v) => v || "Pacote de Viagem"),
  destination_city: ocrNullishString().transform((v) => v || "Destino"),
  destination_state: ocrNullishString(),
  destination_country: ocrNullishString().transform((v) => v || "Brasil"),
  departure_city: ocrNullishString(),
  departure_iata: ocrNullishString(),
  arrival_iata: ocrNullishString(),
  dates_text: ocrNullishString(),
  departure_date: ocrNullishString(),
  return_date: ocrNullishString(),
  duration_text: ocrNullishString(),
  hotel_name: ocrNullishString(),
  hotel_address: ocrNullishString(),
  hotel_cnpj: ocrNullishString(),
  room_name: ocrNullishString(),
  meal_plan: ocrNullishString(),
  hotels: z
    .array(
      z.object({
        hotel_name: ocrNullishString().transform((v) => v || "Hotel"),
        city: ocrNullishString(),
        checkin_date: ocrNullishString(),
        checkout_date: ocrNullishString(),
        nights_count: ocrNullishInt(),
        room_type: ocrNullishString(),
        board_basis: ocrNullishString(),
      }),
    )
    .optional()
    .default([]),
  transfers: z
    .array(
      z.object({
        name: ocrNullishString().transform((v) => v || "Traslado"),
        kind: ocrNullishString(),
        date: ocrNullishString(),
        vehicle: ocrNullishString(),
      }),
    )
    .optional()
    .default([]),
  itinerary_days: z
    .array(
      z.object({
        day_number: z.coerce.number().int().min(1).catch(1),
        date: ocrNullishString(),
        city: ocrNullishString(),
        title: ocrNullishString().transform((v) => v || "Dia de Roteiro"),
        description: ocrNullishString().transform((v) => v || ""),
        hotel_name: ocrNullishString(),
        included_meals: ocrNullishStringArray().transform((v) => v || []),
      }),
    )
    .optional()
    .default([]),
  transport_type: z.enum(["airplane", "bus", "cruise", "combo", "car", "hotel_only"]).catch("airplane").default("airplane"),
  inclusions: ocrNullishStringArray().transform((v) => v || []),
  highlights: ocrNullishStringArray().transform((v) => v || []),
  price_cents: z.number().int().nonnegative().optional().nullable(),
  max_installments: z.number().int().min(1).max(36).default(12),
  installment_cents: z.number().int().nonnegative().optional().nullable(),
  pricing_mode: z.enum(["per_person", "total_package"]).default("per_person"),
  visibility: z.enum(["public", "unlisted"]).default("public"),
  package_id: z.string().uuid().optional().nullable(),
  suggested_background_url: z.string().optional().nullable(),
  matched_hotel_id: z.string().optional().nullable(),
  matched_global_hotel_id: z.string().optional().nullable(),
  matched_hotel_slug: z.string().optional().nullable(),
  matched_room_name: z.string().optional().nullable(),
  matched_room_snapshot: z
    .object({
      id: z.string().optional(),
      name: z.string().optional(),
      description: z.string().optional(),
      size_m2: z.number().optional(),
      bedding: z.string().optional(),
      max_guests: z.number().optional(),
      amenities: z.array(z.string()).optional(),
      cover_photo_url: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  matched_destination_id: z.string().optional().nullable(),
  confidence_score: z.number().min(0).max(1).default(0),
  raw_notes: z.string().optional().nullable(),
});

export type ExtractedTravelAdDTO = z.infer<typeof ExtractedTravelAdSchema>;
export type TravelParsedData = ExtractedTravelAdDTO;

const TravelMediaBatchFileSchema = z.object({
  fileBase64: z.string().max(12_000_000, "Arquivo de mídia excede o limite de 9 MB.").optional(),
  fileMime: z.string().trim().max(120).optional(),
  fileName: z.string().max(240).optional(),
  rawText: z.string().max(100_000, "Texto de extração excede o limite permitido.").optional(),
});

export const ParseTravelMediaInputSchema = z.object({
  fileBase64: z.string().max(12_000_000, "Arquivo de mídia excede o limite de 9 MB.").optional(),
  fileMime: z.string().trim().max(120).optional(),
  fileName: z.string().max(240).optional(),
  rawText: z.string().max(100_000, "Texto de extração excede o limite permitido.").optional(),
  files: z.array(TravelMediaBatchFileSchema).max(12).optional(),
  destinationHint: z.string().trim().max(160).optional(),
  packageId: z.string().uuid().optional().nullable(),
  visibility: z.enum(["public", "unlisted"]).optional().default("public"),
}).refine(
  (value) =>
    Boolean(
      value.rawText?.trim() ||
        (value.fileBase64 && value.fileMime) ||
        (Array.isArray(value.files) &&
          value.files.some((f) => Boolean(f.rawText?.trim() || f.fileBase64))),
    ),
  { message: "Informe uma imagem com MIME ou um texto para extração." },
);

/**
 * 1. Extração Inteligente por Visão Computacional / OCR
 * Lê prints, PDFs ou imagens de folders de agências/operadoras e extrai dados estruturados
 * compatíveis com o CMS de Viagens e o Gerador de Imagens Promocionais.
 */
export const parseTravelMediaAI = createServerFn({ method: "POST" })
  .validator(ParseTravelMediaInputSchema)
  .handler(async ({ data }): Promise<{ success: boolean; data: ExtractedTravelAdDTO }> => {
    const identity = await requireStaff();
    enforceRateLimit(`${identity.store_id}:${identity.id}`, "ai_generation");
    const supabase = getServerClient();

    const systemPrompt = `Você é o Agente Especialista de Inteligência de Viagens e Turismo da Plataforma Waesy.
Sua missão é realizar OCR e Visão Computacional de alta precisão em prints, folders, fotos ou textos de promoções de turismo.

DIRETRIZES FUNDAMENTAIS (RIGOR BIGTECH - ZERO ALUCINAÇÃO):
1. Extraia o destino principal (ex: 'João Pessoa', 'Santiago', 'Bariloche', 'Porto de Galinhas', 'Fortaleza', 'Vila Galé Cumbuco').
2. Identifique as inclusões confirmadas:
   - Aéreo (e cidade de saída/embarque, ex: 'Chapecó', 'São Paulo').
   - Hospedagem e regime alimentar (ex: 'Café da Manhã', 'All Inclusive', 'Pensão Completa').
   - Traslados / Transfer In/Out.
   - Passeios marcantes (ex: 'Beach Park incluso', 'City tour', 'Machu Picchu').
3. Identifique o preço:
   - Extraia o valor por pessoa ('per_person') ou o valor do pacote fechado.
   - Extraia a quantidade de parcelas (ex: '12x', '10x') e o valor de cada parcela em centavos.
   - Converta sempre para centavos de Real (ex: R$ 2.787,60 = 278760).
4. Nome do Hotel ou Resort (se houver, ex: 'Vila Galé Cumbuco', 'Carmel Taíba', 'Hotel Solar do Imperador').
5. Datas da viagem (texto livre e formato ISO YYYY-MM-DD quando houver).
6. Tipo de transporte ('airplane', 'bus', 'cruise', 'combo', 'hotel_only').

Retorne ESTRITAMENTE um JSON minificado compatível com este formato:
{
  "title": "Título atraente da viagem (ex: João Pessoa com Aéreo)",
  "destination_city": "Cidade de Destino",
  "destination_state": "UF ou null",
  "destination_country": "País (Brasil, Chile, Argentina, etc.)",
  "departure_city": "Cidade de Origem (ex: Chapecó)",
  "dates_text": "Ex: Outubro / 2026 ou 23/10 a 27/10",
  "departure_date": "YYYY-MM-DD ou null",
  "return_date": "YYYY-MM-DD ou null",
  "duration_text": "Ex: 5D / 4N ou 7 dias",
  "hotel_name": "Nome do Hotel/Resort principal ou null",
  "hotel_address": "Endereço do hotel se visível ou null",
  "hotel_cnpj": "CNPJ do hotel se visível ou null",
  "room_name": "Categoria/nome do quarto cotado (ex: Gran Standard, Superior, Suíte Luxo) ou null",
  "hotels": [
    {
      "hotel_name": "Nome do Hotel",
      "city": "Cidade",
      "checkin_date": "YYYY-MM-DD",
      "checkout_date": "YYYY-MM-DD",
      "nights_count": 3,
      "room_type": "Standard",
      "board_basis": "Café da Manhã"
    }
  ],
  "transfers": [
    {
      "name": "Transfer Aeroporto / Hotel Regular",
      "kind": "round_trip",
      "date": "YYYY-MM-DD",
      "vehicle": "Van Executiva"
    }
  ],
  "itinerary_days": [
    {
      "day_number": 1,
      "date": "YYYY-MM-DD",
      "city": "Cidade",
      "title": "Embarque e Chegada",
      "description": "Descrição das atividades do dia",
      "hotel_name": "Nome do Hotel",
      "included_meals": ["Café da Manhã"]
    }
  ],
  "meal_plan": "Café da Manhã, All Inclusive ou null",
  "transport_type": "airplane",
  "inclusions": ["Aéreo desde Chapecó", "Hospedagem com café", "Traslados ao aeroporto"],
  "highlights": ["Piscina panorâmica", "Pé na areia"],
  "price_cents": 278760,
  "max_installments": 12,
  "installment_cents": 23230,
  "pricing_mode": "per_person",
  "confidence_score": 0.95,
  "raw_notes": "Notas ou resumo"
}`;

    const { prepareHybridDocumentBatch } = await import("./hybrid-document-ocr.server");
    const { mergeHybridOcrPayloads, sanitizeOcrPayloadDeep } = await import(
      "@/lib/ai/ocr-payload-sanitizer"
    );

    const batchInputs: Array<{ base64?: string; mimeType?: string; fileName?: string; rawText?: string }> = [];
    if (Array.isArray(data.files) && data.files.length > 0) {
      for (const f of data.files.slice(0, 12)) {
        if (f.fileBase64 || f.rawText?.trim()) {
          batchInputs.push({
            base64: f.fileBase64,
            mimeType: f.fileMime,
            fileName: f.fileName,
            rawText: f.rawText,
          });
        }
      }
    } else if (data.fileBase64 || data.rawText?.trim()) {
      batchInputs.push({
        base64: data.fileBase64,
        mimeType: data.fileMime,
        fileName: data.fileName,
        rawText: data.rawText,
      });
    }

    const batch = await prepareHybridDocumentBatch(batchInputs, {
      minCharsSinglePage: 40,
      maxFiles: 12,
    });

    let extracted: any = null;
    const resolvedRawText = [data.rawText?.trim(), batch.combinedMechanicalText]
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .join("\n\n")
      .trim();
    const originalVisionPayloads = batch.allOriginalVisualPayloads;
    const canUseFastText = Boolean(resolvedRawText) && !batch.preferVisionDirectly;

    if (canUseFastText) {
      try {
        const aiRes = await executeUnifiedAiCall({
          systemPrompt,
          userPrompt: `Analise o seguinte texto de promoção/cotação turística:\n\n${resolvedRawText.slice(0, 20000)}${data.destinationHint ? `\nDica de destino: ${data.destinationHint}` : ""}`,
          taskType: "fast_json",
          feature: "travel_text_extractor",
          storeId: identity.store_id || undefined,
          ownerId: identity.id || undefined,
          preferredProvider: "groq",
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });

        const parsedText =
          aiRes?.parsedJson ??
          extractJsonFromAiText(aiRes?.text || aiRes?.content || "");
        if (parsedText && typeof parsedText === "object") {
          extracted = sanitizeOcrPayloadDeep(parsedText);
        }
      } catch (err: any) {
        console.warn("[parseTravelMediaAI] Falha no texto:", err?.message);
      }
    }

    const flyerTextIncomplete =
      !extracted ||
      !extracted.destination_city ||
      (!extracted.hotel_name && !extracted.price_cents);

    if (flyerTextIncomplete && originalVisionPayloads.length > 0) {
      const runFlyerVision = async (payloads: Array<{ mimeType: string; base64: string }>) => {
        const aiRes = await executeUnifiedAiCall({
          systemPrompt,
          userPrompt: `Analise cuidadosamente os arquivos/prints/PDFs de viagem anexados (${batch.fileNames.join(", ") || "mídia"}) e extraia os dados com fidelidade absoluta.${
            data.destinationHint ? ` Dica de destino: ${data.destinationHint}` : ""
          }${resolvedRawText ? `\n\nTexto auxiliar:\n${resolvedRawText.slice(0, 12000)}` : ""}`,
          images: payloads.slice(0, 12),
          taskType: "ocr",
          feature: "travel_ocr_extractor",
          storeId: identity.store_id || undefined,
          ownerId: identity.id || undefined,
          preferredProvider: "gemini",
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });

        const parsedVision =
          aiRes?.parsedJson ??
          extractJsonFromAiText(aiRes?.text || aiRes?.content || "");
        return parsedVision && typeof parsedVision === "object"
          ? (sanitizeOcrPayloadDeep(parsedVision) as Record<string, any>)
          : null;
      };

      try {
        let parsedVision: Record<string, any> | null = null;
        try {
          parsedVision = await runFlyerVision(originalVisionPayloads);
        } catch (primaryErr) {
          if (batch.fallbackImagePages.length > 0) {
            parsedVision = await runFlyerVision(batch.fallbackImagePages.slice(0, 8));
          } else {
            throw primaryErr;
          }
        }
        if (parsedVision) {
          extracted = mergeHybridOcrPayloads(extracted, parsedVision);
        }
      } catch (err: any) {
        console.warn("[parseTravelMediaAI] Falha na chamada de visão:", err?.message);
      }
    }

    // Proibido fabricar placeholder "Destino a Definir" com success: true em erro de IA.
    if (!extracted) {
      throw new Error(
        "O provedor de IA não conseguiu extrair dados estruturados desta mídia/texto no momento. Verifique o arquivo ou tente novamente.",
      );
    }

    // ============================================================
    // Matching Inteligente no Banco Central de Destinos & Hotéis
    // ============================================================
    let matchedDestinationId: string | null = null;
    let matchedHotelId: string | null = null;
    let matchedGlobalHotelId: string | null = null;
    let matchedHotelSlug: string | null = null;
    let matchedRoomName: string | null = extracted.room_name || null;
    let matchedRoomSnapshot: ExtractedTravelAdDTO["matched_room_snapshot"] = null;
    let suggestedBackgroundUrl: string | null = null;

    const searchDestination = extracted.destination_city || data.destinationHint;
    if (searchDestination) {
      const { data: matchedDest } = await supabase
        .from("destinations")
        .select("id, name, cover_image_url, gallery_urls")
        .ilike("name", `%${searchDestination.split(",")[0].trim()}%`)
        .limit(1)
        .maybeSingle();

      if (matchedDest) {
        matchedDestinationId = matchedDest.id;
        suggestedBackgroundUrl = matchedDest.cover_image_url || matchedDest.gallery_urls?.[0] || null;
      }
    }

    if (extracted.hotel_name) {
      const canonicalHit = await resolveCanonicalHotel(supabase, {
        name: extracted.hotel_name,
        city: extracted.destination_city || data.destinationHint || null,
        cnpj: extracted.hotel_cnpj || null,
        storeId: identity?.store_id || null,
      });

      if (canonicalHit) {
        matchedGlobalHotelId = canonicalHit.global_hotel_id;
        matchedHotelSlug = canonicalHit.canonical_slug;
        matchedHotelId = canonicalHit.hotels_bank_id || canonicalHit.global_hotel_id;

        if (canonicalHit.global_hotel_id) {
          const { data: ghDetails } = await supabase
            .from("global_hotels")
            .select("cover_photo_url")
            .eq("id", canonicalHit.global_hotel_id)
            .maybeSingle();
          if (ghDetails?.cover_photo_url && !suggestedBackgroundUrl) {
            suggestedBackgroundUrl = ghDetails.cover_photo_url;
          }

          if (extracted.room_name) {
            const { data: hotelRooms } = await supabase
              .from("hotel_rooms")
              .select("id, name, normalized_name, description, size_m2, bedding, max_guests, amenities, cover_photo_url")
              .eq("global_hotel_id", canonicalHit.global_hotel_id)
              .eq("is_active", true);
            const matchedRoom = matchQuotedRoom(extracted.room_name, hotelRooms || []);
            if (matchedRoom) {
              matchedRoomName = matchedRoom.name;
              matchedRoomSnapshot = {
                id: matchedRoom.id,
                name: matchedRoom.name,
                description: (matchedRoom as any).description || "",
                size_m2: Number((matchedRoom as any).size_m2 || 0),
                bedding: (matchedRoom as any).bedding || "",
                max_guests: Number((matchedRoom as any).max_guests || 2),
                amenities: Array.isArray((matchedRoom as any).amenities) ? (matchedRoom as any).amenities : [],
                cover_photo_url: (matchedRoom as any).cover_photo_url || null,
              };
            }
          }
        }
      }

      if (!matchedHotelId) {
        const { data: matchedHotel } = await supabase
          .from("hotels_bank")
          .select("id, name, cover_photo_url, photos, regime_options, room_categories")
          .ilike("name", `%${extracted.hotel_name.trim()}%`)
          .limit(1)
          .maybeSingle();

        if (matchedHotel) {
          matchedHotelId = matchedHotel.id;
          if (matchedHotel.cover_photo_url || matchedHotel.photos?.[0]) {
            suggestedBackgroundUrl = matchedHotel.cover_photo_url || matchedHotel.photos[0];
          }
          if (matchedHotel.regime_options?.length > 0 && !extracted.meal_plan) {
            extracted.meal_plan = matchedHotel.regime_options[0];
          }
          if (extracted.room_name && Array.isArray(matchedHotel.room_categories)) {
            const matchedRoom = matchQuotedRoom(extracted.room_name, matchedHotel.room_categories);
            if (matchedRoom) matchedRoomName = matchedRoom.name;
          }
        } else {
          const staticHotel = getHotelByNameOrSlug(extracted.hotel_name);
          if (staticHotel) {
            matchedHotelId = `canonical-${normalizeHotelName(staticHotel.name)}`;
            if (staticHotel.cover_photo_url || staticHotel.photos?.[0]) {
              suggestedBackgroundUrl = staticHotel.cover_photo_url || staticHotel.photos[0];
            }
            if (staticHotel.regime_options?.length > 0 && !extracted.meal_plan) {
              extracted.meal_plan = staticHotel.regime_options[0];
            }
          } else if (identity?.store_id && extracted.hotel_name.trim().length >= 3) {
            try {
              const cityClean = (extracted.destination_city || data.destinationHint || "Destino").split(",")[0].trim();
              const canonicalCreated = await upsertCanonicalHotelAndRooms(supabase, {
                name: extracted.hotel_name.trim(),
                city: cityClean,
                state: extracted.destination_state || null,
                country: extracted.destination_country || "Brasil",
                address: extracted.hotel_address || null,
                cnpj: extracted.hotel_cnpj || null,
                room_categories: extracted.room_name ? [{ name: extracted.room_name.trim() }] : [],
                profileId: identity.id || null,
              });
              matchedGlobalHotelId = canonicalCreated?.global_hotel_id || null;
              matchedHotelSlug = canonicalCreated?.canonical_slug || null;

              let existingBankHotel: { id: string } | null = null;
              if (matchedGlobalHotelId) {
                const { data: foundByGlobal } = await supabase
                  .from("hotels_bank")
                  .select("id")
                  .eq("store_id", identity.store_id)
                  .eq("global_hotel_id", matchedGlobalHotelId)
                  .limit(1)
                  .maybeSingle();
                existingBankHotel = foundByGlobal;
              }

              if (existingBankHotel?.id) {
                matchedHotelId = existingBankHotel.id;
              } else {
                const { data: autoCreatedHotel } = await supabase
                  .from("hotels_bank")
                  .insert({
                    store_id: identity.store_id,
                    created_by_profile_id: identity.id || null,
                    global_hotel_id: matchedGlobalHotelId,
                    destination_id: matchedDestinationId,
                    name: extracted.hotel_name.trim(),
                    city: cityClean,
                    state: extracted.destination_state || null,
                    country: extracted.destination_country || "Brasil",
                    stars: 4,
                    regime_options: extracted.meal_plan ? [extracted.meal_plan] : ["Café da Manhã"],
                    description: `Catalogado automaticamente via OCR: ${extracted.title || extracted.hotel_name}`,
                    badges: ["Catalogado via OCR"],
                    is_active: true,
                  })
                  .select("id")
                  .maybeSingle();
                if (autoCreatedHotel?.id) {
                  matchedHotelId = autoCreatedHotel.id;
                }
              }
            } catch (autoHotelErr: any) {
              console.warn("[parseTravelMediaAI] Notice auto-cataloging hotel:", autoHotelErr?.message);
            }
          }
        }
      }
    }



    // Cálculo exato de parcela se houver preço total
    let finalInstallmentCents = extracted.installment_cents;
    if (!finalInstallmentCents && extracted.price_cents && extracted.max_installments) {
      finalInstallmentCents = Math.round(extracted.price_cents / extracted.max_installments);
    }

    const finalResult: ExtractedTravelAdDTO = {
      title: extracted.title || `${extracted.destination_city || "Viagem"} Especial`,
      destination_city: extracted.destination_city || "Destino a Definir",
      destination_state: extracted.destination_state || null,
      destination_country: extracted.destination_country || "Brasil",
      departure_city: getDefaultCity(extracted.departure_city),
      departure_iata: extracted.departure_iata || null,
      arrival_iata: extracted.arrival_iata || null,
      dates_text: extracted.dates_text || null,
      departure_date: extracted.departure_date || null,
      return_date: extracted.return_date || null,
      duration_text: extracted.duration_text || null,
      hotel_name: extracted.hotel_name || null,
      hotel_address: extracted.hotel_address || null,
      hotel_cnpj: extracted.hotel_cnpj || null,
      room_name: extracted.room_name || null,
      meal_plan: extracted.meal_plan || null,
      hotels: Array.isArray(extracted.hotels) ? extracted.hotels : [],
      transfers: Array.isArray(extracted.transfers) ? extracted.transfers : [],
      itinerary_days: Array.isArray(extracted.itinerary_days) ? extracted.itinerary_days : [],
      transport_type: extracted.transport_type || "airplane",
      inclusions: Array.isArray(extracted.inclusions) ? extracted.inclusions : [],
      highlights: Array.isArray(extracted.highlights) ? extracted.highlights : [],
      price_cents: extracted.price_cents ?? null,
      max_installments: extracted.max_installments ?? 1,
      installment_cents: finalInstallmentCents ?? null,
      pricing_mode: extracted.pricing_mode || "per_person",
      visibility: data.visibility || extracted.visibility || "public",
      package_id: data.packageId || extracted.package_id || null,
      suggested_background_url: suggestedBackgroundUrl,
      matched_hotel_id: matchedHotelId,
      matched_global_hotel_id: matchedGlobalHotelId,
      matched_hotel_slug: matchedHotelSlug,
      matched_room_name: matchedRoomName,
      matched_room_snapshot: matchedRoomSnapshot,
      matched_destination_id: matchedDestinationId,
      confidence_score: extracted.confidence_score ?? 0,
      raw_notes: extracted.raw_notes || null,
    };

    if (data.packageId && typeof finalResult.price_cents === "number") {
      try {
        let daysToDeparture: number | null = null;
        if (finalResult.departure_date) {
          const depTime = new Date(finalResult.departure_date).getTime();
          const now = Date.now();
          if (!Number.isNaN(depTime) && depTime > now) {
            daysToDeparture = Math.ceil((depTime - now) / (1000 * 60 * 60 * 24));
          }
        }
        const todayIso = new Date().toISOString().slice(0, 10);
        const { data: existingSnap } = await supabase
          .from("travel_price_history")
          .select("id")
          .eq("package_id", data.packageId)
          .eq("snapshot_date", todayIso)
          .eq("price_cents", finalResult.price_cents)
          .limit(1)
          .maybeSingle();

        if (!existingSnap) {
          await supabase.from("travel_price_history").insert({
            package_id: data.packageId,
            store_id: identity.store_id || null,
            snapshot_date: todayIso,
            price_cents: finalResult.price_cents,
            days_to_departure: daysToDeparture,
            notes: `OCR extraction: ${finalResult.title}`,
          });
        }
      } catch (err: any) {
        console.warn("[parseTravelMediaAI] Erro ao gravar histórico de preço:", err?.message);
      }
    }

    return {
      success: true,
      data: finalResult,
    };
  });

export const RecordTravelPriceSnapshotSchema = z.object({
  packageId: z.string().uuid(),
  priceCents: z.number().int().nonnegative(),
  departureDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const recordTravelPriceSnapshot = createServerFn({ method: "POST" })
  .validator(RecordTravelPriceSnapshotSchema)
  .handler(async ({ data }): Promise<{ success: boolean; id: string }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    let daysToDeparture: number | null = null;
    if (data.departureDate) {
      const depTime = new Date(data.departureDate).getTime();
      const now = Date.now();
      if (!Number.isNaN(depTime) && depTime > now) {
        daysToDeparture = Math.ceil((depTime - now) / (1000 * 60 * 60 * 24));
      }
    }

    const { data: inserted, error } = await supabase
      .from("travel_price_history")
      .insert({
        package_id: data.packageId,
        store_id: identity.store_id || null,
        snapshot_date: new Date().toISOString().slice(0, 10),
        price_cents: data.priceCents,
        days_to_departure: daysToDeparture,
        notes: data.notes || null,
      })
      .select("id")
      .single();

    if (error) {
      throw new Error(`Falha ao registrar histórico de preço: ${error.message}`);
    }

    return { success: true, id: inserted.id };
  });

export const getTravelPriceHistory = createServerFn({ method: "GET" })
  .validator(z.object({ packageId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const { data: rows, error } = await supabase
      .from("travel_price_history")
      .select("id, package_id, snapshot_date, price_cents, days_to_departure, notes, created_at")
      .eq("package_id", data.packageId)
      .order("snapshot_date", { ascending: true });

    if (error) {
      throw new Error(`Falha ao buscar histórico de preços: ${error.message}`);
    }

    return rows || [];
  });

/**
 * 5. Auto-Publicação de Pacote Extraído por OCR no Catálogo de Viagens & Disparo do Radar de Oportunidades
 * Recebe os dados estruturados do OCR, cruza com o Banco Soberano de Hotéis/Resorts,
 * publica o pacote ativo em `classifieds` e executa `internalEvaluateOfferMatches`
 * para destacar automaticamente clientes/leads que aguardam oportunidades compatíveis.
 */
export const publishExtractedTravelPackageToCatalogAndMatchRadar = createServerFn({ method: "POST" })
  .validator(ExtractedTravelAdSchema)
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const {
      title,
      destination_city,
      destination_state = null,
      destination_country = "Brasil",
      departure_city = null,
      departure_iata = null,
      arrival_iata = null,
      dates_text = null,
      departure_date = null,
      return_date = null,
      duration_text = null,
      hotel_name = null,
      meal_plan = null,
      transport_type = "airplane",
      inclusions = [],
      highlights = [],
      price_cents = null,
      max_installments = 12,
      installment_cents = null,
      pricing_mode = "per_person",
      visibility = "public",
      suggested_background_url = null,
      matched_hotel_id = null,
      matched_destination_id = null,
      raw_notes = null,
    } = data ?? {};

    // 1. Enriquece fotos e dados da hospedagem no banco soberano
    let hotelRecord: any = null;
    if (matched_hotel_id) {
      const { data: hRow } = await supabase
        .from("hotels_bank")
        .select("*")
        .eq("id", matched_hotel_id)
        .maybeSingle();
      hotelRecord = hRow;
    } else if (hotel_name) {
      const { data: hRow } = await supabase
        .from("hotels_bank")
        .select("*")
        .ilike("name", `%${hotel_name.trim()}%`)
        .limit(1)
        .maybeSingle();
      hotelRecord = hRow;
    }

    const staticHotel = hotel_name ? getHotelByNameOrSlug(hotel_name) : undefined;
    const resolvedPhotos: string[] = [
      ...(Array.isArray(hotelRecord?.photos) ? hotelRecord.photos : []),
      ...(staticHotel?.photos || []),
      ...(suggested_background_url ? [suggested_background_url] : []),
    ].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);

    const priceInReais = price_cents && price_cents > 0 ? Number((price_cents / 100).toFixed(2)) : 0;
    const baseSlug = `${title || destination_city}-${Date.now().toString(36)}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const descriptionParts = [
      hotel_name ? `Hospedagem: ${hotel_name}${meal_plan ? ` (${meal_plan})` : ""}` : null,
      dates_text ? `Período: ${dates_text}` : null,
      inclusions.length > 0 ? `Incluso: ${inclusions.join(", ")}` : null,
      raw_notes || null,
    ].filter(Boolean);

    const dynamicFields = {
      package_type: transport_type === "bus" ? "rodoviario" : transport_type === "cruise" ? "cruzeiro" : "aereo",
      destination: destination_state ? `${destination_city}, ${destination_state}` : destination_city,
      destination_country,
      origin_city: departure_city || getDefaultCity(),
      departure_iata,
      arrival_iata,
      departure_date,
      return_date,
      duration_days: duration_text || "Sob consulta",
      hotel_id: hotelRecord?.id || matched_hotel_id || null,
      hotel_name: hotelRecord?.name || staticHotel?.name || hotel_name || "",
      hotel_stars: hotelRecord?.stars || staticHotel?.stars || 4,
      meal_plan: meal_plan || hotelRecord?.regime_default || staticHotel?.regime_options?.[0] || "Café da Manhã",
      inclusions,
      highlights,
      pricing_mode,
      max_installments,
      installment_cents,
      visibility,
      matched_destination_id,
      extracted_via_ocr: true,
      hotels: Array.isArray(data.hotels) ? data.hotels : [],
      transfers: Array.isArray(data.transfers) ? data.transfers : [],
      itinerary_days: Array.isArray(data.itinerary_days) ? data.itinerary_days : [],
    };

    const effectiveListingTitle = title || `Pacote ${destination_city}`;
    const { data: existingOffer } = await supabase
      .from("classifieds")
      .select("id, title, city, price_cents")
      .eq("store_id", identity.store_id)
      .eq("category", "turismo")
      .eq("status", "active")
      .eq("title", effectiveListingTitle)
      .limit(1)
      .maybeSingle();

    let createdOffer = existingOffer;
    if (!createdOffer) {
      const { data: insertedOffer, error: insertError } = await supabase
        .from("classifieds")
        .insert({
          store_id: identity.store_id,
          user_id: identity.id,
          title: effectiveListingTitle,
          slug: baseSlug,
          description: descriptionParts.join("\n\n") || `Pacote completo para ${destination_city}.`,
          category_slug: "turismo",
          subcategory_slug: "pacotes-viagens",
          price: priceInReais,
          price_cents: price_cents || 0,
          city_name: destination_city || getDefaultCity(),
          images: resolvedPhotos,
          status: "active",
          dynamic_fields: dynamicFields,
        })
        .select("id, title, slug, city_name, price_cents")
        .single();

      if (insertError || !insertedOffer) {
        throw new Error(`Falha ao autopublicar pacote no catálogo: ${insertError?.message}`);
      }
      createdOffer = {
        ...insertedOffer,
        city: insertedOffer.city_name,
      };
    }

    if (!createdOffer) {
      throw new Error("Falha ao resolver oferta publicada no catálogo.");
    }

    // 2. Dispara o motor de cruzamento de oportunidades (Travel Interests Radar)
    const matchStats = await internalEvaluateOfferMatches(
      identity.store_id,
      createdOffer.id,
      supabase,
    );

    // 3. Executa também o motor unificado contra leads ativos do Kanban CRM e persiste oportunidades reais
    let matchedLeads: Array<{
      id: string;
      name: string;
      phone: string | null;
      destination: string | null;
      status: string;
      matchScore?: number;
      requiresChildRequote?: boolean;
      effectiveTotalCents?: number;
    }> = [];
    try {
      const [{ internalEvaluateSupplyAgainstAllLeads }, { normalizeLegacyOfferToCanonical }] = await Promise.all([
        import("./opportunity-radar.functions"),
        import("@/lib/travel/opportunity-matching-engine"),
      ]);
      const canonicalOffer = normalizeLegacyOfferToCanonical({
        id: createdOffer.id,
        source_type: "ocr_quote",
        title: createdOffer.title,
        destination_city: destination_city || title,
        destination_iata: arrival_iata || null,
        origin_city: departure_city || null,
        origin_iata: departure_iata || null,
        departure_date: departure_date || null,
        return_date: return_date || null,
        total_cents: price_cents || 0,
        adults_count: 2,
        children_count: 0,
        inclusions,
        meal_plan: dynamicFields.meal_plan,
        hotel_stars: dynamicFields.hotel_stars,
      });
      const radarRes = await internalEvaluateSupplyAgainstAllLeads({
        storeId: identity.store_id,
        offer: canonicalOffer,
        sourceClassifiedId: createdOffer.id,
      });
      matchedLeads = radarRes.matchedLeads
        .filter((m) => Boolean(m.leadId))
        .slice(0, 20)
        .map((m) => ({
          id: String(m.leadId),
          name: m.fullName,
          phone: m.whatsapp,
          destination: m.destinationRequested,
          status: m.matchTier,
          matchScore: m.matchScore,
          requiresChildRequote: m.requiresChildRequote,
          effectiveTotalCents: m.effectiveTotalCents,
        }));
    } catch {
      // Fallback defensivo caso alguma tabela auxiliar não exista
    }

    return {
      success: true,
      offer: createdOffer,
      hotelMatched: Boolean(hotelRecord || staticHotel),
      hotelName: hotelRecord?.name || staticHotel?.name || hotel_name || null,
      photosCount: resolvedPhotos.length,
      radarMatchesFound: matchStats.matchesFound,
      newOpportunitiesCreated: matchStats.newOpportunitiesCreated,
      matchedCrmLeadsCount: matchedLeads.length,
      matchedCrmLeads: matchedLeads,
    };
  });
