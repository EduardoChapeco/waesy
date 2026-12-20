import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, requireStaff } from "@/lib/server-access";
import { processBoletoOcr, processOperatorQuoteOcr } from "./travel-operator-ocr.functions";
import { applyParsedVoucherToTrip, parseOperatorVoucherAI } from "./travel-lifecycle.functions";
import { normalizeOperatorDocument } from "@/lib/travel-operator-sync";
import { inferMimeTypeFromFileName } from "@/lib/ai/multimodal-payload";

const SourceKindSchema = z.enum([
  "operator_quote",
  "reservation_confirmation",
  "payment_receipt",
  "operator_contact",
  "voucher",
  "contract",
  "other",
]);

const DocumentInputSchema = z
  .object({
    fileBase64: z.string().optional(),
    fileMime: z.string().optional(),
    fileName: z.string().optional(),
    rawText: z.string().optional(),
    sourceKind: SourceKindSchema.default("operator_quote"),
    leadId: z.string().uuid().optional().nullable(),
    unitId: z.string().trim().min(1).max(80).optional().nullable(),
    operatorCode: z.string().trim().min(1).max(80).optional().nullable(),
    stableExternalId: z.string().trim().min(2).max(120).optional().nullable(),
  })
  .refine((data) => Boolean(data.fileBase64 || data.rawText?.trim()), {
    message: "Envie um arquivo ou texto para extração.",
  });

const ApplyInputSchema = z.object({
  ingestionId: z.string().uuid(),
  leadId: z.string().uuid().optional().nullable(),
  clientName: z.string().trim().min(2).optional(),
  clientPhone: z.string().trim().optional(),
  clientEmail: z.string().email().optional(),
});

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const ingestTravelDocument = createServerFn({ method: "POST" })
  .validator(DocumentInputSchema)
  .handler(
    async ({
      data,
    }): Promise<{
      success: boolean;
      ingestionId: string;
      requiresReview: boolean;
      sourceKind: string;
      data: Record<string, any>;
      canonical: Record<string, any>;
      isDuplicate?: boolean;
    }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();
    const contentSha256 = await sha256Hex(
      `${data.fileMime || ""}|${data.fileName || ""}|${data.fileBase64 || data.rawText || ""}`,
    );

    // PERSIST-F10 + SPEC-001: Deduplicacao idempotente por hash E por chave composta (store_id, unit_id, operator_code, stable_external_id, source_kind)
    const { data: existingIngestion } = await supabase
      .from("travel_document_ingestions")
      .select("id, extraction_status, extraction, normalized_payload, operator_code, stable_external_id")
      .eq("store_id", identity.store_id)
      .eq("content_sha256", contentSha256)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingIngestion && existingIngestion.extraction_status !== "failed") {
      return {
        success: true,
        ingestionId: existingIngestion.id,
        requiresReview: existingIngestion.extraction_status === "needs_review",
        sourceKind: data.sourceKind,
        data: existingIngestion.extraction,
        canonical: existingIngestion.normalized_payload,
        isDuplicate: true,
      };
    }

    const normalizedUnitId = data.unitId?.trim() || "default";
    const normalizedExternalId = data.stableExternalId?.trim() || null;
    if (normalizedExternalId) {
      let compositeQuery = supabase
        .from("travel_document_ingestions")
        .select("id, extraction_status, extraction, normalized_payload, operator_code, stable_external_id")
        .eq("store_id", identity.store_id)
        .eq("source_kind", data.sourceKind)
        .eq("stable_external_id", normalizedExternalId)
        .neq("extraction_status", "failed");
      if (data.unitId?.trim()) {
        compositeQuery = compositeQuery.eq("unit_id", normalizedUnitId);
      }
      if (data.operatorCode?.trim()) {
        compositeQuery = compositeQuery.eq("operator_code", data.operatorCode.trim().toLowerCase());
      }
      const { data: existingByComposite } = await compositeQuery
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingByComposite) {
        return {
          success: true,
          ingestionId: existingByComposite.id,
          requiresReview: existingByComposite.extraction_status === "needs_review",
          sourceKind: data.sourceKind,
          data: existingByComposite.extraction,
          canonical: existingByComposite.normalized_payload,
          isDuplicate: true,
        };
      }
    }

    const { data: ingestion, error: insertError } = await supabase
      .from("travel_document_ingestions")
      .insert({
        store_id: identity.store_id,
        lead_id: data.leadId || null,
        unit_id: normalizedUnitId,
        operator_code: data.operatorCode?.trim().toLowerCase() || null,
        stable_external_id: normalizedExternalId,
        source_kind: data.sourceKind,
        file_name: data.fileName || null,
        file_mime: data.fileMime || null,
        content_sha256: contentSha256,
        extraction_status: "processing",
        extraction_provider: "waesy-ai-gateway",
        created_by_profile_id: identity.id,
      })
      .select("id")
      .single();

    if (insertError || !ingestion?.id) {
      throw new Error(
        `Não foi possível registrar a ingestão do documento: ${insertError?.message || "ID ausente"}`,
      );
    }

    try {
      const resolvedMime = inferMimeTypeFromFileName(data.fileName, data.fileMime);
      // Os extratores existentes continuam sendo a única porta de IA; esta camada
      // apenas torna cada resultado persistente, revisável e ligado ao tenant correto.
      let extractedPayload: Record<string, unknown>;
      if (data.sourceKind === "operator_quote") {
        const res = await (processOperatorQuoteOcr as any)({
          data: {
            fileBase64: data.fileBase64,
            fileMime: resolvedMime,
            fileName: data.fileName,
            rawText: data.rawText,
          },
        });
        extractedPayload = (res?.data || res?.parsed || {}) as Record<string, unknown>;
      } else if (data.sourceKind === "payment_receipt") {
        const boletoRes = await (processBoletoOcr as any)({
          data: {
            fileBase64: data.fileBase64,
            fileMime: resolvedMime,
            fileName: data.fileName,
            rawText: data.rawText,
          },
        }).catch(() => null);
        if (boletoRes?.success && boletoRes?.data && Array.isArray(boletoRes.data.installments) && boletoRes.data.installments.length > 0) {
          const b = boletoRes.data;
          extractedPayload = {
            operator_name: b.beneficiary_name || "Financeiro / Operadora",
            client_name: b.payer_name || undefined,
            paid_amount_cents: b.total_amount_cents,
            total_installments: b.total_installments,
            payment_method: "boleto",
            financial_details: {
              total_amount_cents: b.total_amount_cents,
              installments_count: b.total_installments || b.installments.length,
              payment_method: "boleto",
              bank_name: b.installments[0]?.bank_name || null,
              barcode_digits: b.installments[0]?.digitable_line || b.installments[0]?.barcode || null,
              installments: b.installments,
            },
          };
        } else {
          const fallbackVoucher = await (parseOperatorVoucherAI as any)({
            data: {
              fileBase64: data.fileBase64,
              fileMime: resolvedMime,
              fileName: data.fileName,
              rawText: data.rawText,
            },
          });
          extractedPayload = (fallbackVoucher?.data || fallbackVoucher?.parsed || {}) as Record<string, unknown>;
        }
      } else {
        const res = await (parseOperatorVoucherAI as any)({
          data: {
            fileBase64: data.fileBase64,
            fileMime: resolvedMime,
            fileName: data.fileName,
            rawText: data.rawText,
          },
        });
        extractedPayload = (res?.data || res?.parsed || {}) as Record<string, unknown>;
      }

      const canonical = normalizeOperatorDocument({
        sourceKind: data.sourceKind,
        ingestionId: ingestion.id,
        extraction: extractedPayload,
      });

      const derivedExternalId =
        normalizedExternalId ||
        String(
          (canonical as any)?.reservation?.locator ||
            (canonical as any)?.quote?.reference_number ||
            (extractedPayload as any)?.quote_reference_number ||
            (extractedPayload as any)?.locator ||
            "",
        ).trim() ||
        null;

      const fieldEvidence = {
        source_kind: data.sourceKind,
        extracted_at: new Date().toISOString(),
        file_name: data.fileName || null,
        operator_code: canonical.operator.code,
        stable_external_id: derivedExternalId,
      };

      const { error: updateError } = await supabase
        .from("travel_document_ingestions")
        .update({
          extraction: extractedPayload,
          operator_code: canonical.operator.code,
          stable_external_id: derivedExternalId,
          field_evidence_json: fieldEvidence,
          normalized_payload: canonical,
          canonical_status: "review_required",
          extraction_status: "needs_review",
          review_status: "pending",
          confidence: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ingestion.id)
        .eq("store_id", identity.store_id);

      if (updateError) throw new Error(`OCR extraído, mas não persistido: ${updateError.message}`);

      // Auto-catalogação deduplicada de Hotel/Resort no hotels_bank da agência
      try {
        const rawExt = extractedPayload as any;
        const hotelCandidate =
          rawExt?.hotel?.name ||
          rawExt?.hotel?.hotel_name ||
          rawExt?.hotel_name ||
          (Array.isArray(rawExt?.hotels) && (rawExt.hotels[0]?.hotel_name || rawExt.hotels[0]?.name)) ||
          null;
        const cityCandidate =
          rawExt?.hotel?.city ||
          rawExt?.destination ||
          rawExt?.destination_city ||
          (Array.isArray(rawExt?.hotels) && rawExt.hotels[0]?.destination) ||
          "Destino";

        if (hotelCandidate && typeof hotelCandidate === "string" && hotelCandidate.trim().length >= 3) {
          const cleanHotelName = hotelCandidate.trim();
          const { data: existingHotel } = await supabase
            .from("hotels_bank")
            .select("id")
            .eq("store_id", identity.store_id)
            .ilike("name", cleanHotelName)
            .limit(1)
            .maybeSingle();

          if (!existingHotel) {
            const mealPlan =
              rawExt?.hotel?.meal_plan ||
              rawExt?.hotel?.board_basis ||
              (Array.isArray(rawExt?.hotels) && rawExt.hotels[0]?.board_basis) ||
              "Café da Manhã";
            await supabase.from("hotels_bank").insert({
              store_id: identity.store_id,
              created_by_profile_id: identity.id,
              name: cleanHotelName,
              city: String(cityCandidate).split(",")[0].trim() || "Destino",
              country: "Brasil",
              stars: Number(rawExt?.hotel?.stars || 4),
              regime_options: [String(mealPlan)],
              address: rawExt?.hotel?.address || null,
              description: "Hotel catalogado automaticamente via ingestão OCR de documento operacional.",
              badges: ["Catalogado via OCR"],
              is_active: true,
            });
          }
        }
      } catch (hotelBankErr) {
        console.warn("[ingestTravelDocumentForReview] Auto-catalog hotel notice:", hotelBankErr);
      }

      return {
        success: true,
        ingestionId: ingestion.id,
        requiresReview: true,
        sourceKind: data.sourceKind,
        data: extractedPayload,
        canonical,
      };
    } catch (error) {
      await supabase
        .from("travel_document_ingestions")
        .update({
          extraction_status: "failed",
          error_message: error instanceof Error ? error.message : "Falha desconhecida no OCR",
          updated_at: new Date().toISOString(),
        })
        .eq("id", ingestion.id)
        .eq("store_id", identity.store_id);
      throw error;
    }
  });

export const listTravelDocumentIngestions = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().optional() }).default({}))
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const supabase = getServerClient();
    let query = supabase
      .from("travel_document_ingestions")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.status) query = query.eq("extraction_status", data.status);
    const { data: rows, error } = await query;
    if (error) throw new Error(`Erro ao listar documentos OCR: ${error.message}`);
    return rows || [];
  });

export const applyTravelOcrToDraft = createServerFn({ method: "POST" })
  .validator(ApplyInputSchema)
  .handler(async ({ data }) => {
    await requireStaff();
    const supabase = getServerClient();
    const { data: result, error } = await supabase.rpc("apply_travel_ocr_to_draft", {
      p_ingestion_id: data.ingestionId,
      p_lead_id: data.leadId || null,
      p_client_name: data.clientName || null,
      p_client_phone: data.clientPhone || null,
      p_client_email: data.clientEmail || null,
    });
    if (error) throw new Error(`Não foi possível aplicar o OCR ao draft: ${error.message}`);
    return result as {
      success: boolean;
      lead_id: string | null;
      budget_id: string;
      proposal_id: string;
      proposal_token: string;
    };
  });

export const recordTravelProposalAcceptance = createServerFn({ method: "POST" })
  .validator(
    z.object({
      proposalId: z.string().uuid(),
      publicToken: z.string().min(8),
      snapshotHash: z.string().min(16),
      idempotencyKey: z.string().min(8),
      acceptedByName: z.string().trim().min(2).optional(),
      acceptedByEmail: z.string().email().optional(),
      termsVersion: z.string().default("travel-v1"),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const { data: result, error } = await supabase.rpc("record_travel_proposal_acceptance", {
      p_proposal_id: data.proposalId,
      p_public_token: data.publicToken,
      p_snapshot_hash: data.snapshotHash,
      p_idempotency_key: data.idempotencyKey,
      p_accepted_by_name: data.acceptedByName || null,
      p_accepted_by_email: data.acceptedByEmail || null,
      p_terms_version: data.termsVersion,
    });
    if (error) throw new Error(`Aceite não registrado: ${error.message}`);
    return result;
  });

export const convertAcceptedTravelProposal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      proposalId: z.string().uuid(),
      idempotencyKey: z.string().min(8),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.store_id) {
      throw new Error("Acesso negado: loja não vinculada à sessão.");
    }
    const supabase = getServerClient();
    const { data: proposalRow, error: proposalErr } = await supabase
      .from("travel_proposals")
      .select("id, store_id")
      .eq("id", data.proposalId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (proposalErr || !proposalRow) {
      throw new Error("Proposta não encontrada para a loja autenticada.");
    }
    const { data: result, error } = await supabase.rpc("convert_accepted_travel_proposal", {
      p_proposal_id: data.proposalId,
      p_idempotency_key: `${identity.store_id}:${data.idempotencyKey}`,
    });
    if (error) throw new Error(`Conversão em viagem não concluída: ${error.message}`);
    return result;
  });

export const applyReviewedTravelDocumentToTrip = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ingestionId: z.string().uuid(),
      tripId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const supabase = getServerClient();
    const { data: ingestion, error: readError } = await supabase
      .from("travel_document_ingestions")
      .select("id, store_id, trip_id, source_kind, extraction_status, extraction")
      .eq("id", data.ingestionId)
      .eq("store_id", identity.store_id)
      .single();
    if (readError || !ingestion) throw new Error("Documento OCR não encontrado nesta agência.");
    if (ingestion.extraction_status === "applied" && ingestion.trip_id === data.tripId) {
      return { success: true, replayed: true, tripId: data.tripId, ingestionId: data.ingestionId };
    }
    if (ingestion.source_kind === "operator_quote") {
      throw new Error("Cotações devem ser aplicadas como draft de orçamento/proposta, não diretamente como reserva.");
    }
    if (!("needs_review" === ingestion.extraction_status || "approved" === ingestion.extraction_status)) {
      throw new Error("O documento precisa estar aguardando revisão antes da aplicação.");
    }

    const result = await applyParsedVoucherToTrip({
      data: {
        tripId: data.tripId,
        storeId: identity.store_id,
        ingestionId: data.ingestionId,
        idempotencyKey: `ocr-trip:${data.ingestionId}:${data.tripId}`,
        parsedData: (ingestion.extraction || {}) as Record<string, unknown>,
      },
    });
    return {
      success: result.success,
      replayed: result.replayed,
      tripId: data.tripId,
      ingestionId: data.ingestionId,
      result,
    };
  });

export const ingestTravelDocumentForReview = ingestTravelDocument;
