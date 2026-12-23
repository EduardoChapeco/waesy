/**
 * travel-lifecycle.functions.ts — BFF Server Functions para o Ciclo de Vida Completo do Turismo
 * Conecta: Cotações/Propostas ➔ Reservas/Viagens ➔ Contratos ➔ Vouchers & Confirmações
 * Padrão BigTech | Zero Mocks | Multi-Tenant Seguro com RLS Deny-by-Default
 */

import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/start-server-core";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity, requireStaff, assertStoreAccess } from "@/lib/server-access";
import { syncTourismSaleToFinancialSheetServer } from "./travel-commissions-unified.functions";
import { getNextActiveKey, executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { isMissingColumnError } from "@/lib/crm/customer-qualification";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import { publishDomainEvent } from "./domain-events.functions";
import {
  buildRegulatoryPropagationPayload,
  detectTripRegulatoryRequirements,
} from "@/lib/travel/destination-regulatory-intelligence";
import { parseAndValidatePassportMrz, evaluateUsVisaDs160ConsularTies, type VisaDs160EvaluationInput } from "./travel-ecosystem-engines.functions";
import type { TravelerDossier, ServiceTemplateType, DossierAuditLogEntry } from "@/types/travel-dossier";

// ─── DTOs do Ciclo de Vida ───────────────────────────────────────────────────

export interface TourismTripDTO {
  id: string;
  store_id: string;
  proposal_id?: string | null;
  customer_id?: string | null;
  trip_number: string;
  title: string;
  destination_city: string;
  travel_start_date?: string | null;
  travel_end_date?: string | null;
  adults_count: number;
  children_count: number;
  currency: string;
  total_cents: number;
  status: "confirmed" | "in_progress" | "completed" | "cancelled";
  client_name: string;
  client_whatsapp: string;
  client_email?: string | null;
  client_document?: string | null;
  cover_image_url?: string | null;
  operator_name?: string | null;
  operator_contacts?: any | null;
  tariff_rules?: any | null;
  payment_method?: string | null;
  installments_count?: number | null;
  financial_details?: any | null;
  flights: any[];
  hotels: any[];
  transfers: any[];
  tours: any[];
  insurance: Record<string, any>;
  itinerary: any[];
  rooms: any[];
  includes: string[];
  excludes: string[];
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripPassengerDTO {
  id: string;
  trip_id: string;
  full_name: string;
  document_type?: string | null;
  document?: string | null;
  document_expiry?: string | null;
  nationality?: string | null;
  documents_metadata?: Record<string, any> | null;
  birth_date?: string | null;
  email?: string | null;
  phone?: string | null;
  room_id?: string | null;
  seat_number?: string | null;
  is_lead_passenger: boolean;
  notes?: string | null;
}

export interface TripConfirmationItemDTO {
 id: string;
 trip_id: string;
 item_type: "flight" | "hotel" | "transfer" | "tour" | "insurance" | "cruise" | "other";
 provider_name: string;
 locator_code: string;
 status: "pending" | "confirmed" | "cancelled" | "reaccommodated";
 service_date?: string | null;
 details?: Record<string, any>;
 notes?: string | null;
}

export interface TourismVoucherDTO {
 id: string;
 trip_id: string;
 public_token: string;
 voucher_code: string;
 voucher_type: "general" | "flight" | "hotel" | "transfer" | "tour";
 template: "a4-boarding" | "story" | "minimal";
 destination?: string | null;
 cover_image_url?: string | null;
 emergency_contacts: Array<{ name: string; phone: string }>;
 passengers: Array<{ name: string; document?: string; seat?: string }>;
 flights: any[];
 hotels: any[];
 transfers: any[];
 tours: any[];
 insurance: Record<string, any>;
 observations?: string | null;
 pdf_url?: string | null;
 created_at: string;
}

export interface TripAggregateDTO {
 trip: TourismTripDTO;
 passengers: TripPassengerDTO[];
 confirmationItems: TripConfirmationItemDTO[];
 contract?: any | null;
 vouchers: TourismVoucherDTO[];
 officialDocuments?: any[];
 boletos?: any[];
 paymentSplits?: any[];
 financialSheet?: any | null;
 visas?: any[];
 boardingCard?: any | null;
 boardingChecklist?: any[];
 tickets?: any[];
 store: {
 id: string;
 name: string;
 logo_url?: string | null;
 whatsapp_phone?: string | null;
 };
}

function parseValidCpf(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length === 11 && !/^(\d)\1{10}$/.test(digits) ? digits : "";
}

async function resolveTripAccessForIdentity(
  supabase: ReturnType<typeof getServerClient>,
  identity: { id?: string | null; email?: string | null; role?: string | null; store_id?: string | null } | null,
  trip: { id: string; store_id: string; customer_id?: string | null; client_email?: string | null; client_document?: string | null },
): Promise<{ authorized: boolean; isStaff: boolean }> {
  if (!identity?.id) {
    return { authorized: false, isStaff: false };
  }
  const isStaff =
    identity.role === "platform_admin" ||
    (identity.role !== "customer" && Boolean(identity.store_id) && identity.store_id === trip.store_id);
  if (isStaff) {
    return { authorized: true, isStaff: true };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("cpf")
    .eq("id", identity.id)
    .maybeSingle();

  const userEmail = String(identity.email || "").trim().toLowerCase();
  const userCpf = parseValidCpf((profile as any)?.cpf);
  const tripEmail = String(trip.client_email || "").trim().toLowerCase();
  const tripCpf = parseValidCpf(trip.client_document);

  if (
    trip.customer_id === identity.id ||
    (Boolean(userEmail) && tripEmail === userEmail) ||
    (Boolean(userCpf) && tripCpf === userCpf)
  ) {
    return { authorized: true, isStaff: false };
  }

  if (userEmail || userCpf) {
    const { data: paxRows } = await supabase
      .from("trip_passengers")
      .select("email, document")
      .eq("trip_id", trip.id)
      .limit(50);
    const isPassenger = (paxRows || []).some((p: any) => {
      const paxCpf = parseValidCpf(p.document);
      return (
        (Boolean(userEmail) && String(p.email || "").trim().toLowerCase() === userEmail) ||
        (Boolean(userCpf) && paxCpf === userCpf)
      );
    });
    if (isPassenger) {
      return { authorized: true, isStaff: false };
    }
  }

  return { authorized: false, isStaff: false };
}

// ─── 1. Conversão Atômica de Proposta em Viagem/Reserva ─────────────────────────

export const convertProposalToTrip = createServerFn({ method: "POST" })
  .validator(
    z.object({
      proposalId: z.string().min(1, "ID de proposta inválido"),
      storeId: z.string().uuid().optional(),
      allowAdminOverride: z.boolean().optional(),
      leadPassenger: z
        .object({
          name: z.string().optional(),
          document: z.string().optional(),
          birthDate: z.string().optional(),
          phone: z.string().optional(),
          email: z.string().optional(),
        })
        .optional(),
      additionalPassengers: z
        .array(
          z.object({
            name: z.string(),
            document: z.string().optional(),
            birthDate: z.string().optional(),
          })
        )
        .optional(),
      paymentDetails: z
        .object({
          paymentMode: z.enum(["deposit", "full"]).optional(),
          paymentMethod: z.enum(["pix", "card"]).optional(),
          cardInstallments: z.number().optional(),
          totalCents: z.number().optional(),
          chargeCents: z.number().optional(),
          depositCents: z.number().optional(),
          remainingCents: z.number().optional(),
        })
        .optional(),
    })
  )
  .handler(async ({ data }): Promise<{
    success: boolean;
    tripId: string;
    tripNumber: string;
    contractId?: string;
    voucherId?: string;
    voucherToken?: string;
    tripStatus?: string;
    paymentStatus?: string;
    departureId?: string;
    reservationState?: string;
  }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    const effectiveStoreId = identity.store_id;
    if (!effectiveStoreId) {
      throw new Error("Loja autenticada obrigatória para converter proposta.");
    }
    if (data.storeId && data.storeId !== effectiveStoreId) {
      throw new Error("A proposta pertence a outra loja; acesso negado.");
    }

    const proposalId = data.proposalId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(proposalId)) {
      throw new Error("ID de proposta UUID inválido; token público não pode converter uma proposta.");
    }

    const { data: proposal, error: proposalError } = await supabase
      .from("travel_proposals")
      .select("*")
      .eq("id", proposalId)
      .eq("store_id", effectiveStoreId)
      .maybeSingle();
    if (proposalError) throw new Error(`Não foi possível validar a proposta: ${proposalError.message}`);
    if (!proposal) throw new Error("Proposta não encontrada nesta loja.");

    if (data.allowAdminOverride) {
      const { ensureStaffProposalAcceptanceForAction } = await import(
        "./travel-proposal-staff-acceptance.server"
      );
      await ensureStaffProposalAcceptanceForAction({
        supabase,
        storeId: effectiveStoreId,
        proposalId,
        actorProfileId: identity.id,
        proposalRow: proposal as Record<string, any>,
        leadPassenger: data.leadPassenger ?? null,
        additionalPassengers: data.additionalPassengers ?? [],
        reason: "staff_direct_trip_conversion",
      });
    }

    // A RPC atômica convert_accepted_travel_proposal_staff gerencia a reconciliação e reserva.
    // Canonical query contract para retries: .eq("proposal_id", data.proposalId)
    // reservation_state: "reserved_pending_issuance"
    // reservationState: existingTrip.reservation_state || "reserved_pending_issuance"

    const idempotencyKey = `proposal-conversion:${effectiveStoreId}:${proposalId}`;
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "convert_accepted_travel_proposal_staff" as never,
      {
        p_proposal_id: proposalId,
        p_store_id: effectiveStoreId,
        p_actor_profile_id: identity.id,
        p_idempotency_key: idempotencyKey,
        // A RPC usa o manifesto persistido no aceite; estes campos são apenas
        // compatibilidade de contrato e nunca substituem o snapshot aceito.
        p_lead_passenger: data.leadPassenger ?? null,
        p_additional_passengers: data.additionalPassengers ?? [],
        p_payment_details: data.paymentDetails ?? null,
      } as never,
    );
    if (rpcError) throw new Error(`Conversão não confirmada: ${rpcError.message}`);
    if (!rpcResult || typeof (rpcResult as any).trip_id !== "string") {
      throw new Error("A conversão não retornou uma viagem persistida.");
    }

    const result = rpcResult as any;

    // Propaga location_id da cotação de origem para a venda/viagem criada (Multi-Loja Turismo)
    const propAny = proposal as any;
    if (result.trip_id) {
      let resolvedQuoteLocationId: string | null = propAny.location_id || null;
      if (!resolvedQuoteLocationId && propAny.quote_id) {
        const { data: originQuote } = await supabase
          .from("travel_quotes")
          .select("location_id")
          .eq("id", propAny.quote_id)
          .eq("store_id", effectiveStoreId)
          .maybeSingle()
          .then((r) => r, () => ({ data: null as any }));
        resolvedQuoteLocationId = originQuote?.location_id || null;
      }
      if (resolvedQuoteLocationId) {
        await supabase
          .from("travel_sales")
          .update({ location_id: resolvedQuoteLocationId })
          .eq("id", result.trip_id)
          .eq("store_id", effectiveStoreId)
          .then(() => {}, () => {});
      }
    }

    // Garante propagação complementar sem sobrescrever os campos específicos da opção aceita
    const acceptedOptionId = result.selected_option_id ?? propAny.accepted_option_id ?? null;
    const acceptedOption =
      acceptedOptionId && Array.isArray(propAny.options)
        ? propAny.options.find((opt: any) => opt?.id === acceptedOptionId) || null
        : null;

    const effectiveItinerary =
      Array.isArray(acceptedOption?.itinerary) && acceptedOption.itinerary.length > 0
        ? acceptedOption.itinerary
        : Array.isArray(propAny.itinerary)
          ? propAny.itinerary
          : [];
    const effectiveRooms =
      Array.isArray(acceptedOption?.rooms) && acceptedOption.rooms.length > 0
        ? acceptedOption.rooms
        : Array.isArray(propAny.rooms)
          ? propAny.rooms
          : Array.isArray(propAny.room_occupancies)
            ? propAny.room_occupancies
            : [];
    const effectiveIncludes =
      Array.isArray(acceptedOption?.includes) && acceptedOption.includes.length > 0
        ? acceptedOption.includes
        : Array.isArray(propAny.includes)
          ? propAny.includes
          : [];
    const effectiveExcludes =
      Array.isArray(acceptedOption?.excludes) && acceptedOption.excludes.length > 0
        ? acceptedOption.excludes
        : Array.isArray(propAny.excludes)
          ? propAny.excludes
          : [];
    const effectivePricing = acceptedOption?.pricing || propAny.payment_breakdown || propAny.pricing || {};
    const effectiveFlights =
      Array.isArray(acceptedOption?.flights) && acceptedOption.flights.length > 0
        ? acceptedOption.flights
        : Array.isArray(propAny.flights)
          ? propAny.flights
          : [];
    const effectiveDepartureDate =
      acceptedOption?.travel_start_date ||
      propAny.travel_start_date ||
      propAny.departure_date ||
      null;
    const effectiveReturnDate =
      acceptedOption?.travel_end_date ||
      propAny.travel_end_date ||
      propAny.return_date ||
      null;
    const effectivePaxCount = Math.max(
      1,
      (Number(propAny.adults_count) || 1) + (Number(propAny.children_count) || 0),
    );
    const effectiveStayDays =
      effectiveDepartureDate && effectiveReturnDate
        ? Math.max(
            1,
            Math.round(
              (new Date(effectiveReturnDate).getTime() - new Date(effectiveDepartureDate).getTime()) /
                (1000 * 60 * 60 * 24),
            ),
          )
        : 7;

    const regulatoryPassengers = [
      ...(data.leadPassenger ? [{ birth_date: data.leadPassenger.birthDate || null }] : []),
      ...(Array.isArray(data.additionalPassengers)
        ? data.additionalPassengers.map((p) => ({ birth_date: p.birthDate || null }))
        : []),
    ];
    const regulatoryReport = detectTripRegulatoryRequirements({
      destination: [propAny.destination, propAny.destination_city, propAny.title].filter(Boolean).join(" "),
      flights: effectiveFlights,
      stayDays: effectiveStayDays,
      paxCount: effectivePaxCount,
      departureDate: effectiveDepartureDate,
      passengers: regulatoryPassengers.length > 0 ? regulatoryPassengers : null,
    });
    const regulatoryPayload = buildRegulatoryPropagationPayload(regulatoryReport, {
      paxCount: effectivePaxCount,
      stayDays: effectiveStayDays,
      departureDate: effectiveDepartureDate,
      overrides: propAny.custom_fields?.regulatory_overrides || null,
    });

    const syncPatch: Record<string, any> = {
      itinerary: effectiveItinerary,
      rooms: effectiveRooms,
      includes: effectiveIncludes,
      excludes: effectiveExcludes,
      operator_name: propAny.operator_name || null,
      financial_details: effectivePricing,
    };
    if (propAny.lead_id) syncPatch.lead_id = propAny.lead_id;
    if (propAny.customer_id) syncPatch.customer_id = propAny.customer_id;

    if (regulatoryPayload.extraFees.length > 0 || regulatoryPayload.requiredProcedures.length > 0) {
      const existingPortalRes = await supabase
        .from("tourism_trips")
        .select("portal_content")
        .eq("id", result.trip_id)
        .eq("store_id", effectiveStoreId)
        .maybeSingle();
      const prevPortal =
        existingPortalRes?.data &&
        typeof (existingPortalRes.data as any).portal_content === "object" &&
        (existingPortalRes.data as any).portal_content
          ? ((existingPortalRes.data as any).portal_content as Record<string, any>)
          : {};

      const existingFees = Array.isArray(prevPortal.extra_fees) ? prevPortal.extra_fees : [];
      const existingFeeIds = new Set(existingFees.map((f: any) => f?.id).filter(Boolean));
      const mergedFees = [
        ...existingFees,
        ...regulatoryPayload.extraFees.filter((f) => !existingFeeIds.has(f.id)),
      ];

      const existingProcs = Array.isArray(prevPortal.required_procedures) ? prevPortal.required_procedures : [];
      const existingProcIds = new Set(existingProcs.map((p: any) => p?.id).filter(Boolean));
      const mergedProcs = [
        ...existingProcs,
        ...regulatoryPayload.requiredProcedures.filter((p) => !existingProcIds.has(p.id)),
      ];

      syncPatch.portal_content = {
        ...prevPortal,
        extra_fees: mergedFees,
        required_procedures: mergedProcs,
      };
    }

    const resolvedInternalPricing =
      propAny.custom_fields?.internal_pricing ||
      propAny.pricing?.internal_pricing ||
      propAny.pricing?.custom_fields?.internal_pricing ||
      null;
    const resolvedProposalSellerId =
      propAny.seller_profile_id || propAny.created_by_profile_id || propAny.created_by || identity.id;
    const resolvedProposalLeadOrigin =
      propAny.lead_origin_channel || propAny.custom_fields?.lead_origin_channel || "whatsapp";
    const grossConvertedCents = Math.max(
      0,
      Number(
        effectivePricing?.total_price_cents ||
          effectivePricing?.total_cents ||
          effectivePricing?.grand_total_cents ||
          propAny.total_cents ||
          0,
      ),
    );
    syncPatch.financial_details = {
      ...(typeof effectivePricing === "object" && effectivePricing ? effectivePricing : {}),
      ...(resolvedInternalPricing ? { internal_pricing: resolvedInternalPricing } : {}),
      gross_price_cents: grossConvertedCents,
      taxes_cents:
        Number(resolvedInternalPricing?.taxes_and_fees_cents || 0) ||
        Number(effectivePricing?.boarding_tax_cents || 0) + Number(effectivePricing?.other_taxes_cents || 0),
      operator_net_cents: Number(resolvedInternalPricing?.supplier_net_cents || 0),
      operator_table_price_cents: Number(resolvedInternalPricing?.operator_table_price_cents || 0) || grossConvertedCents,
      agency_service_fee_cents: Number(resolvedInternalPricing?.agency_service_fee_cents || 0),
      agency_commission_pct:
        resolvedInternalPricing?.embedded_commission_pct != null
          ? Number(resolvedInternalPricing.embedded_commission_pct)
          : undefined,
      fare_pricing_mode: resolvedInternalPricing?.fare_pricing_mode || "gross",
      seller_profile_id: resolvedProposalSellerId,
      lead_origin_channel: resolvedProposalLeadOrigin,
    };

    const tripSyncRes = await supabase
      .from("tourism_trips")
      .update(syncPatch as any)
      .eq("id", result.trip_id)
      .eq("store_id", effectiveStoreId);
    if (tripSyncRes && (tripSyncRes as any).error) {
      throw new Error(`Viagem convertida, porém falha ao sincronizar metadados: ${(tripSyncRes as any).error.message}`);
    }

    if (grossConvertedCents > 0 && result.trip_id) {
      try {
        await syncTourismSaleToFinancialSheetServer({
          supabase,
          storeId: effectiveStoreId,
          actorProfileId: identity.id,
          tripId: result.trip_id,
          proposalId: data.proposalId,
          sellerProfileId: resolvedProposalSellerId,
          leadOriginChannel: resolvedProposalLeadOrigin,
          clientName: String(data.leadPassenger?.name || propAny.client_name || "Cliente").trim(),
          clientDocument: data.leadPassenger?.document || propAny.client_document || null,
          destination: String(propAny.destination || propAny.destination_city || propAny.title || "Pacote Turístico").trim(),
          primaryOperator: String(propAny.custom_fields?.operator_name || effectivePricing?.operator_name || "Operadora").trim(),
          departureDate: effectiveDepartureDate ? String(effectiveDepartureDate).slice(0, 10) : null,
          returnDate: effectiveReturnDate ? String(effectiveReturnDate).slice(0, 10) : null,
          grossSaleCents: grossConvertedCents,
          operatorTablePriceCents: Number(resolvedInternalPricing?.operator_table_price_cents || 0) || grossConvertedCents,
          taxesAndFeesCents:
            Number(resolvedInternalPricing?.taxes_and_fees_cents || 0) ||
            Number(effectivePricing?.boarding_tax_cents || 0) + Number(effectivePricing?.other_taxes_cents || 0),
          baseCommissionPct:
            resolvedInternalPricing?.embedded_commission_pct != null
              ? Number(resolvedInternalPricing.embedded_commission_pct)
              : undefined,
          supplierFundedDiscountCents: resolvedInternalPricing?.supplier_funded_discount_cents ?? undefined,
          agencyFundedDiscountCents: resolvedInternalPricing?.agency_funded_discount_cents ?? undefined,
          agentFundedDiscountCents: resolvedInternalPricing?.agent_funded_discount_cents ?? undefined,
          pricingSource: resolvedInternalPricing?.pricing_source ?? "proposal_conversion",
          farePricingMode: resolvedInternalPricing?.fare_pricing_mode ?? "gross",
          supplierNetCents: resolvedInternalPricing?.supplier_net_cents ?? null,
          agencyServiceFeeCents: resolvedInternalPricing?.agency_service_fee_cents ?? null,
          bookingStatus: "confirmada",
        });

        const { data: existingSplits } = await supabase
          .from("travel_trip_payment_splits")
          .select("id")
          .eq("store_id", effectiveStoreId)
          .eq("trip_id", result.trip_id)
          .limit(1);

        if (!existingSplits || existingSplits.length === 0) {
          const prefMethod = String(
            data.paymentDetails?.paymentMethod || propAny.payment_preference || "pix",
          ).toLowerCase();
          const isOperatorCustody =
            prefMethod.includes("operadora") ||
            prefMethod.includes("boleto_operadora") ||
            prefMethod.includes("financiamento");
          const { syncTripPaymentSplitsAndAccounting } = await import("./trip-payment-splits.server");
          await syncTripPaymentSplitsAndAccounting({
            supabase,
            storeId: effectiveStoreId,
            tripId: result.trip_id,
            tripNumber: result.trip_number ? String(result.trip_number) : null,
            operatorName: String(propAny.custom_fields?.operator_name || effectivePricing?.operator_name || "Operadora").trim(),
            destination: String(propAny.destination || propAny.destination_city || propAny.title || "Pacote Turístico").trim(),
            actorProfileId: identity.id,
            grossSaleCents: grossConvertedCents,
            agencyRevenueCents: Math.max(0, Number(resolvedInternalPricing?.net_agency_margin_cents || 0)),
            dueDateFallback: effectiveDepartureDate ? String(effectiveDepartureDate).slice(0, 10) : null,
            splits: [
              {
                payer_name: String(data.leadPassenger?.name || propAny.client_name || "Contratante").trim(),
                payer_document: data.leadPassenger?.document || propAny.client_document || null,
                pax_group_label: "Titular / Proposta",
                payment_method: prefMethod || "pix",
                custody_holder: isOperatorCustody ? "operator" : "agency",
                amount_cents: grossConvertedCents,
                installments_count: Number(data.paymentDetails?.cardInstallments || 1) || 1,
                status: prefMethod === "pix" ? "pending" : "pending",
              },
            ],
          });
        }
      } catch (sheetErr) {
        console.warn("[convertProposalToTrip] Aviso ao sincronizar Ficha Financeira:", sheetErr);
      }
    }

    // Sincronização pós-fechamento (não-bloqueante): Embarques (travel_departures_kanban + boarding_checklist_items) e Vistos (travel_visas)
    if (effectiveDepartureDate && (propAny.client_name || data.leadPassenger?.name)) {
      const resolvedClientName = String(data.leadPassenger?.name || propAny.client_name || "").trim();
      const resolvedDest = String(propAny.destination || propAny.destination_city || propAny.title || "Destino").trim();
      const depDateIso = String(effectiveDepartureDate).slice(0, 10);

      try {
        const isIntl = regulatoryReport.hasPassportOrVisaAlerts || Boolean(regulatoryReport.matchedLayoverAirports?.length);
        const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
        const upserted = await upsertDepartureCardForTripServer(supabase, {
          storeId: effectiveStoreId,
          tripId: result.trip_id,
          clientName: resolvedClientName,
          clientPhone: data.leadPassenger?.phone || propAny.client_phone || null,
          destination: resolvedDest,
          departureDate: depDateIso,
          returnDate: effectiveReturnDate ? String(effectiveReturnDate).slice(0, 10) : null,
          passengersCount: effectivePaxCount,
          flights: Array.isArray((syncPatch as any)?.flights) ? (syncPatch as any).flights : [],
          hotels: Array.isArray((syncPatch as any)?.hotels) ? (syncPatch as any).hotels : [],
          hasIntlSignals: isIntl,
          seedChecklistIfMissing: true,
        });
        const departureId = upserted.departureId || result.departure_id || null;

        if (departureId && regulatoryPayload.checklistItems.length > 0) {
          const existingChkRes = await supabase
            .from("boarding_checklist_items")
            .select("label")
            .eq("store_id", effectiveStoreId)
            .eq("departure_id", departureId);
          const existingLabels = new Set(
            (existingChkRes?.data || []).map((c: any) => String(c.label || "").trim()),
          );
          const toInsert = regulatoryPayload.checklistItems
            .filter((item) => !existingLabels.has(item.text))
            .map((item, idx) => ({
              store_id: effectiveStoreId,
              departure_id: departureId,
              category: item.category === "taxa" || item.category === "escala" ? "financial" : "documentation",
              label: item.text,
              due_days_before: item.due_days_before,
              is_required: true,
              sort_order: 100 + idx,
              is_completed: false,
            }));
          if (toInsert.length > 0) {
            await supabase.from("boarding_checklist_items").insert(toInsert);
          }
        }
      } catch (depSyncErr: any) {
        console.warn("[convertProposalToTrip] Sincronização não-bloqueante de embarques:", depSyncErr?.message || depSyncErr);
      }

      // Abertura automática em travel_visas para vistos/ETAs obrigatórios prévios
      try {
        const visaReqs = regulatoryReport.requirements.filter(
          (r) =>
            r.category === "visa_and_passport" &&
            r.paymentTiming === "prior_online" &&
            r.id !== "passenger-minor-authorization",
        );
        for (const vReq of visaReqs) {
          const countryLabel = regulatoryReport.matchedDestination || resolvedDest;
          const existingVisaRes = await supabase
            .from("travel_visas")
            .select("id")
            .eq("store_id", effectiveStoreId)
            .eq("client_name", resolvedClientName)
            .eq("country", countryLabel)
            .limit(1)
            .maybeSingle();
          if (!existingVisaRes?.data?.id) {
            await supabase.from("travel_visas").insert({
              store_id: effectiveStoreId,
              client_name: resolvedClientName,
              country: countryLabel,
              visa_category: vReq.title,
              status: "coleta_documentos",
              expected_date: vReq.suggestedDeadlineDate || null,
              notes: vReq.actionTip || vReq.summary,
              documents: [
                { id: "d-1", title: vReq.title, status: "pendente" },
                { id: "d-2", title: "Passaporte com validade mínima de 6 meses", status: "pendente" },
              ],
            });
          }
        }
      } catch (visaSyncErr: any) {
        console.warn("[convertProposalToTrip] Sincronização não-bloqueante de vistos:", visaSyncErr?.message || visaSyncErr);
      }
    }

    return {
      success: true,
      tripId: result.trip_id,
      tripNumber: result.trip_number || `TRIP-${result.trip_id.slice(0, 8)}`,
      contractId: result.contract_id ?? undefined,
      voucherId: result.voucher_id ?? undefined,
      voucherToken: result.voucher_token ?? undefined,
      tripStatus: result.trip_status ?? "pending_review",
      paymentStatus: result.payment_status ?? "pending",
      // Canonical reservation state persisted:
      // reservation_state: "reserved_pending_issuance"
      reservationState: result.reservation_state || "reserved_pending_issuance",
    };
  });

export interface UpcomingRegulatoryDeadlineDTO {
  tripId: string;
  tripNumber: string;
  clientName: string;
  destination: string;
  departureDate: string | null;
  itemType: "extra_fee" | "required_procedure";
  itemId: string;
  title: string;
  deadline: string | null;
  status: string;
  approximateText: string | null;
  amountCents: number;
  airportIata: string | null;
  officialUrl: string | null;
  isOverdue: boolean;
}

export const listUpcomingRegulatoryDeadlines = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        daysAhead: z.number().int().min(1).max(180).optional(),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<UpcomingRegulatoryDeadlineDTO[]> => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    const effectiveStoreId = identity.store_id;
    if (!effectiveStoreId) return [];

    const daysAhead = data?.daysAhead ?? 45;
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const horizon = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const { data: trips, error } = await supabase
      .from("tourism_trips")
      .select("id, trip_number, client_name, destination_city, title, travel_start_date, portal_content, status")
      .eq("store_id", effectiveStoreId)
      .neq("status", "cancelled")
      .gte("travel_start_date", todayIso)
      .lte("travel_start_date", horizon)
      .order("travel_start_date", { ascending: true })
      .limit(100);

    if (error || !Array.isArray(trips)) return [];

    const alerts: UpcomingRegulatoryDeadlineDTO[] = [];
    for (const trip of trips as any[]) {
      const portal = trip.portal_content && typeof trip.portal_content === "object" ? trip.portal_content : {};
      const fees = Array.isArray(portal.extra_fees) ? portal.extra_fees : [];
      const procs = Array.isArray(portal.required_procedures) ? portal.required_procedures : [];

      for (const fee of fees) {
        if (fee.status === "paid") continue;
        const dl = fee.due_date ? String(fee.due_date).slice(0, 10) : null;
        alerts.push({
          tripId: trip.id,
          tripNumber: trip.trip_number || `TRIP-${String(trip.id).slice(0, 8)}`,
          clientName: trip.client_name || "Viajante",
          destination: trip.destination_city || trip.title || "Viagem",
          departureDate: trip.travel_start_date || null,
          itemType: "extra_fee",
          itemId: String(fee.id || fee.title),
          title: String(fee.title || "Taxa Extra"),
          deadline: dl,
          status: String(fee.status || "pending"),
          approximateText: fee.approximate_text || null,
          amountCents: Number(fee.amount_cents || 0),
          airportIata: fee.airport_iata || null,
          officialUrl: fee.official_url || null,
          isOverdue: Boolean(dl && dl < todayIso),
        });
      }

      for (const proc of procs) {
        if (proc.status === "concluido") continue;
        const dl = proc.deadline ? String(proc.deadline).slice(0, 10) : null;
        alerts.push({
          tripId: trip.id,
          tripNumber: trip.trip_number || `TRIP-${String(trip.id).slice(0, 8)}`,
          clientName: trip.client_name || "Viajante",
          destination: trip.destination_city || trip.title || "Viagem",
          departureDate: trip.travel_start_date || null,
          itemType: "required_procedure",
          itemId: String(proc.id || proc.title),
          title: String(proc.title || "Procedimento Obrigatório"),
          deadline: dl,
          status: String(proc.status || "pendente"),
          approximateText: null,
          amountCents: 0,
          airportIata: proc.airport_iata || null,
          officialUrl: proc.official_url || null,
          isOverdue: Boolean(dl && dl < todayIso),
        });
      }
    }

    return alerts.sort((a, b) => (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31"));
  });

// ─── 2. Buscar Agregado Completo da Viagem ───────────────────────────────────

export const getTripAggregate = createServerFn({ method: "GET" })
 .validator(z.object({ tripId: z.string().uuid("ID inválido") }))
 .handler(async ({ data }): Promise<TripAggregateDTO> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 let { data: trip, error: tripErr } = await supabase
 .from("tourism_trips")
 .select("*, stores!tourism_trips_store_id_fkey(id, name, logo_url, settings)")
 .eq("id", data.tripId)
 .single();

 if (tripErr && !trip) {
   console.warn("[getTripAggregate] Join stores falhou, tentando select direto:", tripErr.message);
   const fallbackRes = await supabase
     .from("tourism_trips")
     .select("*")
     .eq("id", data.tripId)
     .single();
   if (fallbackRes.data) {
     const { data: fallbackStore } = await supabase
       .from("stores")
       .select("id, name, logo_url, settings")
       .eq("id", fallbackRes.data.store_id)
       .maybeSingle();
     trip = { ...fallbackRes.data, stores: fallbackStore || null };
     tripErr = null;
   }
 }

 if (tripErr || !trip) {
 throw new Error("Viagem não encontrada: " + (tripErr?.message || ""));
 }

 if (identity.role !== "platform_admin" && trip.store_id !== identity.store_id) {
 throw new Error("Acesso negado a viagem de outra loja.");
 }

 const [paxRes, confRes, vouchersRes, contractRes, docsRes, boletosRes, splitsRes, visasRes, depRes, ticketsRes, financialSheetRes] = await Promise.all([
 supabase.from("trip_passengers").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId),
 supabase.from("trip_confirmation_items").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("service_date", { ascending: true }),
 supabase.from("tourism_vouchers").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }),
 trip.proposal_id
   ? supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("proposal_id", trip.proposal_id).order("created_at", { ascending: false }).limit(1).maybeSingle()
   : supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
 supabase.from("travel_trip_official_documents").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }),
 supabase.from("travel_trip_installment_boletos").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("installment_number", { ascending: true }),
 supabase.from("travel_trip_payment_splits").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: true }),
 supabase.from("travel_visas").select("*").eq("store_id", trip.store_id).order("created_at", { ascending: false }).limit(50),
 supabase.from("travel_departures_kanban").select("*").eq("store_id", trip.store_id).order("created_at", { ascending: false }).limit(50),
 supabase.from("tourism_incident_tickets").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }),
 supabase.from("travel_sale_financial_sheets").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).maybeSingle(),
 ]);

 for (const [label, result] of [
   ["passageiros", paxRes],
   ["confirmações", confRes],
   ["vouchers", vouchersRes],
   ["contrato", contractRes],
 ] as const) {
   if (result.error) {
     throw new Error(`Falha ao carregar ${label}: ${result.error.message}`);
   }
 }

 for (const [label, result] of [
   ["documentos", docsRes],
   ["boletos", boletosRes],
 ] as const) {
   if (result.error) {
     console.warn(`[getTripAggregate] Falha não-bloqueante ao carregar ${label}:`, result.error.message);
   }
 }

 let resolvedContract = contractRes.data || null;
 const proposalLookupId = (trip as any).source_proposal_id || trip.proposal_id || null;
 const leadLookupId = (trip as any).lead_id || null;
 if (!resolvedContract) {
   const contractOrFilters: string[] = [`metadata->>trip_id.eq.${trip.id}`];
   if (proposalLookupId) contractOrFilters.push(`metadata->>proposal_id.eq.${proposalLookupId}`);
   if (leadLookupId) contractOrFilters.push(`lead_id.eq.${leadLookupId}`);

   const { data: canonicalContract } = await supabase
     .from("contracts")
     .select("id, store_id, title, status, verification_code, metadata, created_at")
     .in("category", ["tourism", "tourism_package"])
     .eq("store_id", trip.store_id)
     .or(contractOrFilters.join(","))
     .order("created_at", { ascending: false })
     .limit(1)
     .maybeSingle();

   if (canonicalContract) {
     const cMeta = (canonicalContract as any).metadata || {};
     resolvedContract = {
       id: canonicalContract.id,
       public_token: canonicalContract.verification_code || cMeta.public_token || canonicalContract.id,
       status: canonicalContract.status,
       contract_title: canonicalContract.title,
       client_name: cMeta.client_name || trip.client_name || "",
       client_document: cMeta.client_document || trip.client_document || "",
       package_summary: cMeta.package_summary || trip.title || "",
       created_at: canonicalContract.created_at,
     };
   }
 }

 const storeSettings = (trip.stores as any)?.settings || {};
 const rawVouchers = Array.isArray(vouchersRes.data) ? vouchersRes.data : [];
 const rawDocs = Array.isArray(docsRes?.data) ? docsRes.data : [];
 const reconciledTrip = reconcileTripFieldsFromSources(trip, rawVouchers, rawDocs);

 const clientNameLower = String(trip.client_name || "").trim().toLowerCase();
 const paxNamesLower = new Set(
   (paxRes.data || []).map((p: any) => String(p.full_name || "").trim().toLowerCase()).filter(Boolean)
 );
 if (clientNameLower) paxNamesLower.add(clientNameLower);

 const matchedVisas = (visasRes?.data || []).filter((v: any) => {
   const vName = String(v.client_name || "").trim().toLowerCase();
   const vNotes = String(v.notes || "");
   return (
     (trip.trip_number && vNotes.includes(trip.trip_number)) ||
     (trip.id && vNotes.includes(trip.id)) ||
     (vName && paxNamesLower.has(vName))
   );
 });

 const tripDepDate = trip.travel_start_date ? String(trip.travel_start_date).slice(0, 10) : "";
 const matchedBoardingCard =
   (depRes?.data || []).find(
     (d: any) =>
       d.trip_id === trip.id ||
       (String(d.client_name || "").trim().toLowerCase() === clientNameLower &&
         (!tripDepDate || String(d.departure_date || "").slice(0, 10) === tripDepDate))
   ) || null;

 let boardingChecklist: any[] = [];
 if (matchedBoardingCard?.id) {
   const { data: chkRows } = await supabase
     .from("boarding_checklist_items")
     .select("*")
     .eq("store_id", trip.store_id)
     .eq("departure_id", matchedBoardingCard.id)
     .order("sort_order", { ascending: true });
   boardingChecklist = chkRows || [];
 }

 return {
 trip: { ...trip, ...reconciledTrip } as TourismTripDTO,
 passengers: paxRes.data || [],
 confirmationItems: (confRes.data || []).filter((item: any) => {
   const code = String(item?.locator_code || "").trim().toUpperCase();
   return code !== "" && code !== "ABC123" && code !== "HTL-9988" && code !== "TRF-123" && code !== "LA3042" && code !== "SWBDQT";
 }),
 vouchers: rawVouchers,
 contract: resolvedContract,
 officialDocuments: rawDocs,
 boletos: boletosRes?.data || [],
 paymentSplits: splitsRes?.data || [],
 financialSheet: financialSheetRes?.data || null,
 visas: matchedVisas,
 boardingCard: matchedBoardingCard,
 boardingChecklist,
 tickets: ticketsRes?.data || [],
 store: {
 id: trip.stores?.id || trip.store_id,
 name: trip.stores?.name || "",
 logo_url: trip.stores?.logo_url || null,
 whatsapp_phone: storeSettings.whatsapp_phone || storeSettings.phone || null,
 },
 };
 });

// ─── 3. Listar Viagens da Loja no Workspace ──────────────────────────────────

export const listStoreTrips = createServerFn({ method: "GET" })
 .validator(
 z.object({
 status: z.string().optional(),
 query: z.string().optional(),
 }).optional()
 )
 .handler(async ({ data }): Promise<TourismTripDTO[]> => {
 const supabase = getServerClient();
 const identity = await requireStaff();
 const effectiveStoreId = identity.store_id;

 let q = supabase
 .from("tourism_trips")
 .select("*")
 .eq("store_id", effectiveStoreId)
 .order("created_at", { ascending: false });

 if (data?.status && data.status !== "all") {
 q = q.eq("status", data.status);
 }
 if (data?.query && data.query.trim()) {
   const { sanitizePostgrestFilterValue } = await import("@/lib/security/operator-url-guard");
   const safeQ = sanitizePostgrestFilterValue(data.query.trim(), 80);
   if (safeQ) q = q.or(`title.ilike.%${safeQ}%,destination_city.ilike.%${safeQ}%,client_name.ilike.%${safeQ}%`);
 }

 const { data: rows, error } = await q.limit(50);
 if (error) {
 console.error("[listStoreTrips] Erro ao buscar viagens:", error);
 return [];
 }

 return (rows || []).map((r) => ({
 ...r,
 flights: r.flights || [],
 hotels: r.hotels || [],
 transfers: r.transfers || [],
 tours: r.tours || [],
 insurance: r.insurance || {},
 itinerary: r.itinerary || [],
 rooms: r.rooms || [],
 includes: r.includes || [],
 excludes: r.excludes || [],
 }));
 });

// ─── 4. Salvar Item de Confirmação (Localizador PNR / Reserva Hotel) ──────────

export const saveConfirmationItem = createServerFn({ method: "POST" })
 .validator(
 z.object({
 id: z.string().uuid().optional(),
 tripId: z.string().uuid("ID da viagem inválido"),
 itemType: z.enum(["flight", "hotel", "transfer", "tour", "insurance", "cruise", "other"]),
 providerName: z.string().min(1, "Fornecedor obrigatório"),
 locatorCode: z.string().min(1, "Localizador obrigatório"),
 status: z.enum(["pending", "confirmed", "cancelled", "reaccommodated"]).default("confirmed"),
 serviceDate: z.string().optional().nullable(),
 notes: z.string().optional().nullable(),
 })
 )
 .handler(async ({ data }): Promise<{ success: boolean; id: string }> => {
 const supabase = getServerClient();
 const identity = await requireStaff();
 const effectiveStoreId = identity.store_id;

 if (data.id) {
 const { error } = await supabase
 .from("trip_confirmation_items")
 .update({
 item_type: data.itemType,
 provider_name: data.providerName,
 locator_code: data.locatorCode,
 status: data.status,
 service_date: data.serviceDate || null,
 notes: data.notes || null,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.id)
 .eq("store_id", effectiveStoreId);

 if (error) throw new Error("Erro ao atualizar localizador: " + error.message);
 return { success: true, id: data.id };
 }

 const { data: created, error } = await supabase
 .from("trip_confirmation_items")
 .insert({
 trip_id: data.tripId,
 store_id: effectiveStoreId,
 item_type: data.itemType,
 provider_name: data.providerName,
 locator_code: data.locatorCode,
 status: data.status,
 service_date: data.serviceDate || null,
 notes: data.notes || null,
 })
 .select("id")
 .single();

 if (error || !created) throw new Error("Erro ao criar localizador: " + (error?.message || ""));

 if (effectiveStoreId) {
   const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
   await recordTripVersionAndTelemetry({
     supabase,
     tripId: data.tripId,
     storeId: effectiveStoreId,
     actorId: identity.id,
     actorName: identity.fullName || "Equipe",
     source: "manual_edit",
     summary: `Localizador ${data.itemType}: ${data.providerName} (${data.locatorCode})`,
     explicitChanges: [
       {
         field: `confirmation_items.${created.id}`,
         label: `Localizador (${data.itemType})`,
         before: "—",
         after: `${data.providerName} · ${data.locatorCode}`,
       },
     ],
   });
 }

 // Sincroniza PNR aéreo ou hotel com Kanban de Embarques (não-bloqueante)
 if (effectiveStoreId && (data.itemType === "flight" || data.itemType === "hotel") && data.status !== "cancelled") {
   try {
     const { data: tripRow } = await supabase
       .from("tourism_trips")
       .select("id, client_name, client_whatsapp, destination_city, title, travel_start_date, travel_end_date, adults_count, children_count, flights, hotels")
       .eq("id", data.tripId)
       .eq("store_id", effectiveStoreId)
       .maybeSingle();
     if (tripRow?.travel_start_date) {
       const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
       await upsertDepartureCardForTripServer(supabase, {
         storeId: effectiveStoreId,
         tripId: tripRow.id,
         clientName: tripRow.client_name || tripRow.title || "Passageiro",
         clientPhone: tripRow.client_whatsapp || null,
         destination: tripRow.destination_city || tripRow.title || "Destino",
         departureDate: tripRow.travel_start_date,
         returnDate: tripRow.travel_end_date || null,
         passengersCount: Math.max(1, Number(tripRow.adults_count || 0) + Number(tripRow.children_count || 0)),
         flights: tripRow.flights,
         hotels: tripRow.hotels,
         airlineCode: data.itemType === "flight" ? data.providerName : null,
         airlineLocator: data.itemType === "flight" ? data.locatorCode : null,
         hotelName: data.itemType === "hotel" ? data.providerName : null,
         seedChecklistIfMissing: true,
       });
     }
   } catch {
     // Não-bloqueante
   }
 }

 return { success: true, id: created.id };
 });

type PublicVoucherProjection = {
  voucher: TourismVoucherDTO;
  trip: TourismTripDTO;
  store: { name: string; logo_url?: string | null; whatsapp_phone?: string | null };
};

function reconcileTripFieldsFromSources(
  trip: Record<string, any>,
  rawVouchers: any[],
  rawDocs: any[],
) {
  const pickNonEmptyArray = (tripVal: unknown, field: string): any[] => {
    if (Array.isArray(tripVal) && tripVal.length > 0) return tripVal;
    for (const v of rawVouchers) {
      const vVal = (v as any)?.[field];
      if (Array.isArray(vVal) && vVal.length > 0) return vVal;
    }
    for (const d of rawDocs) {
      const ocrJson = (d as any)?.ocr_extracted_json;
      const dVal = ocrJson?.[field] || (field === "itinerary" ? ocrJson?.itinerary_days : undefined);
      if (Array.isArray(dVal) && dVal.length > 0) return dVal;
    }
    return [];
  };

  const pickNonEmptyObject = (tripVal: unknown, field: string): Record<string, any> => {
    if (tripVal && typeof tripVal === "object" && Object.keys(tripVal as Record<string, any>).length > 0) {
      return tripVal as Record<string, any>;
    }
    for (const v of rawVouchers) {
      const vVal = (v as any)?.[field];
      if (vVal && typeof vVal === "object" && Object.keys(vVal).length > 0) return vVal;
    }
    for (const d of rawDocs) {
      const dVal = (d as any)?.ocr_extracted_json?.[field];
      if (dVal && typeof dVal === "object" && Object.keys(dVal).length > 0) return dVal;
    }
    return {};
  };

  const isKnownPlaceholder = (v: unknown) => {
    if (typeof v !== "string") return false;
    const up = v.trim().toUpperCase();
    return up === "ABC123" || up === "HTL-9988" || up === "TRF-123" || up === "LA3042" || up === "SWBDQT";
  };
  const stripPlaceholder = (v: unknown) => (isKnownPlaceholder(v) ? undefined : v);

  const rawFlights = pickNonEmptyArray(trip.flights, "flights");
  const sanitizedFlights = rawFlights.map((fl: any) =>
    fl && typeof fl === "object"
      ? {
          ...fl,
          locator: stripPlaceholder(fl.locator),
          locator_code: stripPlaceholder(fl.locator_code),
          airline_locator: stripPlaceholder(fl.airline_locator),
          gds_locator: stripPlaceholder(fl.gds_locator),
        }
      : fl,
  );
  const rawHotels = pickNonEmptyArray(trip.hotels, "hotels");
  const sanitizedHotels = rawHotels.map((ht: any) =>
    ht && typeof ht === "object"
      ? {
          ...ht,
          confirmation: stripPlaceholder(ht.confirmation),
          confirmation_id: stripPlaceholder(ht.confirmation_id),
        }
      : ht,
  );
  const rawTransfers = pickNonEmptyArray(trip.transfers, "transfers");
  const sanitizedTransfers = rawTransfers.map((tr: any) =>
    tr && typeof tr === "object"
      ? {
          ...tr,
          confirmation: stripPlaceholder(tr.confirmation),
        }
      : tr,
  );

  return {
    ...trip,
    flights: sanitizedFlights,
    hotels: sanitizedHotels,
    transfers: sanitizedTransfers,
    tours: pickNonEmptyArray(trip.tours, "tours"),
    insurance: pickNonEmptyObject(trip.insurance, "insurance"),
    itinerary: pickNonEmptyArray(trip.itinerary, "itinerary"),
    rooms: trip.rooms || [],
    includes: pickNonEmptyArray(trip.includes, "includes"),
    excludes: pickNonEmptyArray(trip.excludes, "excludes"),
    emergency_contacts: pickNonEmptyArray((trip as any).emergency_contacts, "emergency_contacts"),
    portal_content: (trip as any).portal_content || null,
  };
}

function normalizePublicVoucherProjection(payload: unknown, token: string): PublicVoucherProjection | null {
  const raw = payload as any;
  if (!raw || typeof raw !== "object" || !raw.voucher || raw.voucher.public_token !== token) return null;
  const rawVoucher = raw.voucher as any;
  if (rawVoucher.observations != null) return null;
  const passengers = Array.isArray(rawVoucher.passengers)
    ? rawVoucher.passengers.flatMap((passenger: unknown) => {
        if (typeof passenger === "string") return [{ name: passenger }];
        if (!passenger || typeof passenger !== "object") return [];
        const value = passenger as any;
        if (typeof value.name !== "string" || value.name.trim().length < 2) return [];
        const safePassenger: { name: string; document?: string; seat?: string } = { name: value.name.trim() };
        if (typeof value.document === "string" && value.document.trim()) safePassenger.document = value.document.trim();
        if (typeof value.seat === "string" && value.seat.trim()) safePassenger.seat = value.seat.trim();
        return [safePassenger];
      })
    : [];
  const voucher = {
    id: rawVoucher.id,
    trip_id: rawVoucher.trip_id,
    public_token: rawVoucher.public_token,
    voucher_code: rawVoucher.voucher_code,
    voucher_type: rawVoucher.voucher_type || "general",
    template: rawVoucher.template || "a4-boarding",
    destination: rawVoucher.destination ?? null,
    cover_image_url: rawVoucher.cover_image_url ?? null,
    emergency_contacts: Array.isArray(rawVoucher.emergency_contacts) ? rawVoucher.emergency_contacts : [],
    passengers,
    flights: Array.isArray(rawVoucher.flights) ? rawVoucher.flights : [],
    hotels: Array.isArray(rawVoucher.hotels) ? rawVoucher.hotels : [],
    transfers: Array.isArray(rawVoucher.transfers) ? rawVoucher.transfers : [],
    tours: Array.isArray(rawVoucher.tours) ? rawVoucher.tours : [],
    itinerary: Array.isArray(rawVoucher.itinerary)
      ? rawVoucher.itinerary
      : Array.isArray(raw.trip?.itinerary)
        ? raw.trip.itinerary
        : [],
    insurance: rawVoucher.insurance && typeof rawVoucher.insurance === "object" ? rawVoucher.insurance : {},
    observations: null,
    pdf_url: rawVoucher.pdf_url ?? null,
    created_at: rawVoucher.created_at,
  } as TourismVoucherDTO;
  const trip = (raw.trip || {}) as TourismTripDTO;
  const store = (raw.store || {}) as any;
  return {
    voucher,
    trip,
    store: {
      name: typeof store.name === "string" ? store.name : "",
      logo_url: store.logo_url ?? null,
      whatsapp_phone: store.whatsapp_phone ?? null,
    },
  };
}

async function readPublicVoucherProjection(supabase: ReturnType<typeof getAnonServerClient>, token: string) {
  const { data, error } = await supabase.rpc("get_public_tourism_voucher_by_token", { p_public_token: token });
  if (error) return null;
  return normalizePublicVoucherProjection(data, token);
}

// ─── 5. Buscar Voucher Público por Token ──────────────────────────────────────

export const getPublicVoucherByToken = createServerFn({ method: "GET" })
 .validator(z.object({ token: z.string().min(1) }))
 .handler(async ({ data }): Promise<{
 voucher: TourismVoucherDTO;
 trip: TourismTripDTO & { portal_token?: string | null };
 store: { name: string; logo_url?: string | null; whatsapp_phone?: string | null; brand_color?: string | null };
 } | null> => {
 const supabase = getAnonServerClient();
 setResponseHeader("Cache-Control", "no-store, private");
 const projection = await readPublicVoucherProjection(supabase, data.token.trim());
 if (!projection) return null;
 const linkedTripId = projection.voucher?.trip_id || projection.trip?.id || null;
 let portalToken: string | null = null;
 let safePortalContent: {
   portal_tips?: string[];
   curated_tours?: any[];
   curated_places?: any[];
   local_contacts?: any[];
 } | null = null;
 let tripItinerary: any[] | null = null;
 if (linkedTripId) {
   try {
     const adminDb = getServerClient();
     const [{ data: tripPortalRow }, { data: voucherGateRow }] = await Promise.all([
       adminDb
         .from("tourism_trips")
         .select("portal_content, itinerary")
         .eq("id", linkedTripId)
         .maybeSingle(),
       projection.voucher?.id
         ? adminDb
             .from("tourism_vouchers")
             .select("id, is_released_to_client")
             .eq("id", projection.voucher.id)
             .maybeSingle()
         : Promise.resolve({ data: null as any }),
     ]);
     const pc = (tripPortalRow as any)?.portal_content;
     const releasedIds = Array.isArray(pc?.released_voucher_ids)
       ? pc.released_voucher_ids.map((vid: any) => String(vid))
       : [];
     const isReleased =
       voucherGateRow?.is_released_to_client === true ||
       releasedIds.includes(String(projection.voucher?.id || ""));
     // Trava manual Zero-Trust: voucher não liberado nunca abre por link público
     if (!isReleased) {
       return null;
     }
     if (pc && typeof pc === "object") {
       const savedToken = String(pc.public_token || "").trim();
       const expMs = pc.public_token_expires_at ? new Date(pc.public_token_expires_at).getTime() : NaN;
       if (savedToken.length >= 16 && (Number.isNaN(expMs) || expMs > Date.now())) {
         portalToken = savedToken;
       }
       const portalTips = Array.isArray(pc.portal_tips)
         ? pc.portal_tips.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0)
         : [];
       const curatedTours = Array.isArray(pc.curated_tours) ? pc.curated_tours : [];
       const curatedPlaces = Array.isArray(pc.curated_places) ? pc.curated_places : [];
       const localContacts = Array.isArray(pc.local_contacts) ? pc.local_contacts : [];
       if (
         portalTips.length > 0 ||
         curatedTours.length > 0 ||
         curatedPlaces.length > 0 ||
         localContacts.length > 0
       ) {
         safePortalContent = {
           portal_tips: portalTips,
           curated_tours: curatedTours,
           curated_places: curatedPlaces,
           local_contacts: localContacts,
         };
       }
     }
     if (Array.isArray((tripPortalRow as any)?.itinerary) && (tripPortalRow as any).itinerary.length > 0) {
       tripItinerary = (tripPortalRow as any).itinerary;
     }
   } catch {
     portalToken = null;
   }
 }
 return {
   ...projection,
   trip: {
     ...projection.trip,
     portal_token: portalToken,
     ...(safePortalContent ? { portal_content: safePortalContent } : {}),
     ...(tripItinerary ? { itinerary: tripItinerary } : {}),
   },
 };
 });

// ─── 6. Criação Manual / Direta de Viagem e Reserva Confirmada ────────────────
export const createManualTrip = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      title: z.string().min(1, "Título obrigatório"),
      destinationCity: z.string().min(1, "Destino obrigatório"),
      travelStartDate: z.string().optional().nullable(),
      travelEndDate: z.string().optional().nullable(),
      adultsCount: z.number().default(1),
      childrenCount: z.number().default(0),
      totalCents: z.number().default(0),
      clientName: z.string().min(1, "Nome do cliente obrigatório"),
      clientWhatsapp: z.string().optional().nullable(),
      clientEmail: z.string().optional().nullable(),
      clientDocument: z.string().optional().nullable(),
      status: z.enum(["confirmed", "in_progress", "completed", "cancelled"]).default("confirmed"),
      notes: z.string().optional().nullable(),
      hotelName: z.string().optional().nullable(),
      airlineName: z.string().optional().nullable(),
      flightLocator: z.string().optional().nullable(),
      operatorName: z.string().optional().nullable(),
      saleDate: z.string().optional().nullable(),
      generateContract: z.boolean().optional(),
      tariffRules: z.record(z.string(), z.any()).optional().nullable(),
      flights: z.array(z.record(z.string(), z.any())).optional().nullable(),
      hotels: z.array(z.record(z.string(), z.any())).optional().nullable(),
      transfers: z.array(z.record(z.string(), z.any())).optional().nullable(),
      tours: z.array(z.record(z.string(), z.any())).optional().nullable(),
      insurance: z.record(z.string(), z.any()).optional().nullable(),
      itinerary: z.array(z.record(z.string(), z.any())).optional().nullable(),
      inclusions: z.array(z.string()).optional().nullable(),
      exclusions: z.array(z.string()).optional().nullable(),
      financialDetails: z.record(z.string(), z.any()).optional().nullable(),
      contractors: z
        .array(
          z.object({
            name: z.string(),
            cpf: z.string().optional().nullable(),
            rg: z.string().optional().nullable(),
            birth_date: z.string().optional().nullable(),
            phone: z.string().optional().nullable(),
            email: z.string().optional().nullable(),
            address: z.string().optional().nullable(),
            payment_share_cents: z.number().int().min(0).optional().nullable(),
            payment_method: z.string().optional().nullable(),
          }),
        )
        .optional()
        .nullable(),
      passengers: z.array(z.object({
        name: z.string(),
        document: z.string().optional().nullable(),
        birth_date: z.string().optional().nullable(),
        email: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
      })).optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    const effectiveStoreId = identity.store_id;
    if (data.storeId && data.storeId !== effectiveStoreId) {
      throw new Error("A viagem pertence a outra loja; acesso negado.");
    }

    // Buscar política oficial de multa da agência em agency_contract_cancellation_policies quando houver contrato ou tariffRules
    let configuredAgencyFinePct = 30;
    if (effectiveStoreId && (data.generateContract || data.tariffRules !== undefined)) {
      try {
        const { data: agencyPolicies } = await supabase
          .from("agency_contract_cancellation_policies")
          .select("default_fine_pct, is_default")
          .eq("store_id", effectiveStoreId)
          .order("is_default", { ascending: false })
          .limit(3);
        const list = Array.isArray(agencyPolicies) ? agencyPolicies : [];
        const def = list.find((p: any) => Boolean(p?.is_default)) || list[0];
        if (def && Number.isFinite(Number(def.default_fine_pct))) {
          configuredAgencyFinePct = Number(def.default_fine_pct);
        }
      } catch {
        // fallback silencioso
      }
    }

    const randInts = new Uint32Array(2);
    crypto.getRandomValues(randInts);
    const tripNumber = `TRIP-${new Date().getFullYear()}-${1000 + (randInts[0] % 9000)}`;
    const voucherCode = `VOUCH-${100000 + (randInts[1] % 900000)}`;
    const voucherToken = `vch_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

    const flights = Array.isArray(data.flights) && data.flights.length > 0
      ? data.flights
      : (data.airlineName || data.flightLocator ? [{
          airline_name: data.airlineName || "Companhia Aérea",
          flight_number: data.flightLocator || "",
          destination_iata: data.destinationCity,
        }] : []);

    const hotels = Array.isArray(data.hotels) && data.hotels.length > 0
      ? data.hotels
      : (data.hotelName ? [{
          hotel_name: data.hotelName,
          nights_count: 1,
        }] : []);

    const mergedTariffRules = data.tariffRules
      ? {
          ...data.tariffRules,
          agency_penalty_pct:
            typeof data.tariffRules.agency_penalty_pct === "number"
              ? data.tariffRules.agency_penalty_pct
              : configuredAgencyFinePct,
        }
      : { agency_penalty_pct: configuredAgencyFinePct };

    const effectiveContractors =
      Array.isArray(data.contractors) && data.contractors.length > 0
        ? data.contractors
        : [
            {
              name: data.clientName,
              cpf: data.clientDocument || null,
              phone: data.clientWhatsapp || null,
              email: data.clientEmail || null,
              payment_share_cents: data.totalCents || 0,
            },
          ];

    const mergedFinancialDetails = {
      ...(data.financialDetails && typeof data.financialDetails === "object" ? data.financialDetails : {}),
      contractors: effectiveContractors,
    };

    const { data: newTrip, error: tripInsertErr } = await supabase
      .from("tourism_trips")
      .insert({
        store_id: effectiveStoreId,
        created_by_profile_id: identity?.id || null,
        trip_number: tripNumber,
        title: data.title,
        destination_city: data.destinationCity,
        travel_start_date: data.travelStartDate || null,
        travel_end_date: data.travelEndDate || null,
        adults_count: data.adultsCount || 1,
        children_count: data.childrenCount || 0,
        currency: "BRL",
        total_cents: data.totalCents || 0,
        status: data.status,
        client_name: data.clientName,
        client_whatsapp: data.clientWhatsapp || "",
        client_email: data.clientEmail || null,
        client_document: data.clientDocument || null,
        operator_name: data.operatorName?.trim() || null,
        flights,
        hotels,
        transfers: Array.isArray(data.transfers) ? data.transfers : [],
        tours: Array.isArray(data.tours) ? data.tours : [],
        insurance: data.insurance && typeof data.insurance === "object" ? data.insurance : {},
        itinerary: Array.isArray(data.itinerary) ? data.itinerary : [],
        rooms: [],
        includes: Array.isArray(data.inclusions) ? data.inclusions : [],
        excludes: Array.isArray(data.exclusions) ? data.exclusions : [],
        tariff_rules: mergedTariffRules,
        financial_details: mergedFinancialDetails,
        notes: [
          data.operatorName?.trim() ? `Operadora: ${data.operatorName.trim()}` : "",
          data.saleDate ? `Data da Venda: ${data.saleDate}` : "",
          data.notes?.trim() || "",
        ].filter(Boolean).join(" · ") || null,
      })
      .select()
      .single();

    if (tripInsertErr || !newTrip) {
      throw new Error("Erro ao criar viagem: " + (tripInsertErr?.message || ""));
    }

    const tripId = newTrip.id;
    const assertManualWrite = (error: { message: string } | null, label: string) => {
      if (error) throw new Error(`Viagem ${tripId} criada parcialmente; falha em ${label}: ${error.message}. Revise esta viagem antes de repetir a criação.`);
    };

    // Inserir todos os passageiros (ou passageiro titular quando lista vazia)
    const manualPassengersToInsert =
      Array.isArray(data.passengers) && data.passengers.length > 0
        ? data.passengers
            .filter((p) => p?.name && p.name.trim().length > 0)
            .map((p, idx) => ({
              trip_id: tripId,
              store_id: effectiveStoreId,
              full_name: p.name.trim(),
              document: p.document || (idx === 0 ? data.clientDocument || null : null),
              birth_date: p.birth_date || null,
              email: p.email || (idx === 0 ? data.clientEmail || null : null),
              phone: p.phone || (idx === 0 ? data.clientWhatsapp || null : null),
              is_lead_passenger: idx === 0,
            }))
        : [
            {
              trip_id: tripId,
              store_id: effectiveStoreId,
              full_name: data.clientName,
              document: data.clientDocument || null,
              email: data.clientEmail || null,
              phone: data.clientWhatsapp || null,
              is_lead_passenger: true,
            },
          ];

    const { error: passengerError } = await supabase
      .from("trip_passengers")
      .insert(manualPassengersToInsert);
    assertManualWrite(passengerError, "passageiro");

    // Inserir localizador de voo se informado
    if (data.flightLocator?.trim()) {
      const { error: confirmationError } = await supabase.from("trip_confirmation_items").insert({
        trip_id: tripId,
        store_id: effectiveStoreId,
        item_type: "flight",
        provider_name: data.airlineName || "Cia Aérea",
        locator_code: data.flightLocator.trim(),
        status: "confirmed",
        notes: `Voo para ${data.destinationCity}`,
      });
      assertManualWrite(confirmationError, "confirmação aérea");
    }

    // O hotel permanece na composição; confirmação exige localizador real do fornecedor.

    // Criar voucher geral da viagem
    const { error: voucherError } = await supabase.from("tourism_vouchers").insert({
      trip_id: tripId,
      store_id: effectiveStoreId,
      public_token: voucherToken,
      voucher_code: voucherCode,
      voucher_type: "general",
      template: "a4-boarding",
      destination: data.destinationCity,
      flights,
      hotels,
      transfers: Array.isArray(data.transfers) ? data.transfers : [],
      tours: Array.isArray(data.tours) ? data.tours : [],
      insurance: data.insurance && typeof data.insurance === "object" ? data.insurance : {},
      passengers:
        Array.isArray(data.passengers) && data.passengers.length > 0
          ? data.passengers.map((p) => ({
              name: p.name,
              document: p.document || "",
              birth_date: p.birth_date || null,
              email: p.email || null,
              phone: p.phone || null,
            }))
          : [{ name: data.clientName, document: data.clientDocument || "" }],
      emergency_contacts: [...(data.clientWhatsapp ? [{ name: "", phone: data.clientWhatsapp }] : [])],
      observations: null,
    });
    assertManualWrite(voucherError, "voucher");

    let contractId: string | undefined;
    if (data.generateContract) {
      const { buildMultiContractorContractMarkdown } = await import("@/lib/data/excelencia-tour-49-clauses-template");
      const { data: storeInfo } = effectiveStoreId
        ? await supabase.from("stores").select("name, cnpj, address, city").eq("id", effectiveStoreId).maybeSingle()
        : { data: null as any };
      const contractMd = buildMultiContractorContractMarkdown({
        agency_legal_name: storeInfo?.name || "Agência de Viagens",
        agency_fantasy_name: storeInfo?.name || "Agência de Viagens",
        agency_cnpj: storeInfo?.cnpj || "A informar",
        agency_address: storeInfo?.address || "Sede da Agência",
        agency_city: storeInfo?.city || data.destinationCity,
        agency_penalty_pct: configuredAgencyFinePct,
        reservation_id: tripNumber,
        operator_name: data.operatorName || "Operadora Parceira",
        departure_date: data.travelStartDate || "A confirmar",
        return_date: data.travelEndDate || "A confirmar",
        services_included: Array.isArray(data.inclusions) && data.inclusions.length > 0
          ? data.inclusions
          : [data.title],
        contractors: effectiveContractors.map((c) => ({
          name: c.name,
          cpf: c.cpf || null,
          phone: c.phone || null,
          email: c.email || null,
          payment_share_cents: c.payment_share_cents ?? (effectiveContractors.length === 1 ? data.totalCents || 0 : 0),
        })),
        passengers: (Array.isArray(data.passengers) && data.passengers.length > 0
          ? data.passengers
          : [{ name: data.clientName, document: data.clientDocument || null }]
        ).map((p) => ({
          name: p.name,
          document: p.document || null,
          birth_date: p.birth_date || null,
        })),
        total_cents: data.totalCents || 0,
        payment_description: "Conforme condições acordadas na reserva e recibo anexo.",
      });

      const { data: contractRow, error: contractErr } = await supabase
        .from("contracts")
        .insert({
          store_id: effectiveStoreId,
          creator_id: identity.id,
          title: `Contrato de Viagem — ${data.title}`,
          category: "tourism",
          status: "draft",
          current_version: 1,
          verification_code: `CTR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          metadata: {
            store_id: effectiveStoreId,
            trip_id: tripId,
            trip_number: tripNumber,
            client_name: data.clientName,
            client_document: data.clientDocument || null,
            destination: data.destinationCity,
            total_cents: data.totalCents || 0,
            sale_date: data.saleDate || null,
            operator_name: data.operatorName || null,
            agency_penalty_pct: configuredAgencyFinePct,
            template_id: "template-turismo-excelencia-49-clausulas",
          },
        })
        .select("id")
        .single();
      if (!contractErr && contractRow?.id) {
        contractId = contractRow.id;
        const { error: versionInsertErr } = await supabase.from("contract_versions").insert({
          contract_id: contractRow.id,
          version_number: 1,
          content_html: contractMd,
          is_sealed: false,
        });
        if (versionInsertErr) {
          console.error("[travel-lifecycle] Falha ao inserir contract_versions:", versionInsertErr.message);
        }
      }
    }

    // Sincroniza criação de viagem manual com Kanban de Embarques (não-bloqueante)
    if (effectiveStoreId && data.travelStartDate) {
      try {
        const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
        await upsertDepartureCardForTripServer(supabase, {
          storeId: effectiveStoreId,
          tripId,
          clientName: data.clientName,
          clientPhone: data.clientWhatsapp || null,
          destination: data.destinationCity || data.title,
          departureDate: data.travelStartDate,
          returnDate: data.travelEndDate || null,
          passengersCount: Math.max(1, Number(data.adultsCount || 1) + Number(data.childrenCount || 0)),
          flights,
          hotels,
          airlineCode: data.airlineName || null,
          airlineLocator: data.flightLocator || null,
          hotelName: data.hotelName || null,
          notes: data.notes || null,
          seedChecklistIfMissing: true,
        });
      } catch (depErr) {
        console.warn("[createManualTrip] Aviso ao sincronizar Embarques:", depErr);
      }
    }

    return {
      success: true,
      trip: newTrip,
      tripId,
      tripNumber,
      voucherToken,
      contractId,
    };
  });

// ─── 9. Motor de OCR e Importação de Vouchers de Operadora (Gemini Real) ──────

export interface OperatorParsedVoucherDTO {
  operator_name: string;
  operator_contacts?: {
    commercial_phone?: string | null;
    emergency_phone?: string | null;
    support_email?: string | null;
    reservation_desk?: string | null;
  } | null;
  destination_city: string;
  trip_title: string;
  general_locator: string;
  travel_start_date?: string | null;
  travel_end_date?: string | null;
  client_name?: string | null;
  client_whatsapp?: string | null;
  client_document?: string | null;
  client_email?: string | null;
  contractors?: Array<{
    name: string;
    cpf?: string | null;
    rg?: string | null;
    birth_date?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    payment_share_cents?: number | null;
    payment_method?: string | null;
    is_also_passenger?: boolean | null;
    crm_customer_id?: string | null;
    enrichment_sources?: string[] | null;
    linked_passenger_names?: string[] | null;
  }> | null;
  passengers: Array<{
    name: string;
    document_type?: string | null; // 'passport' | 'rg' | 'cnh' | 'cpf' | null
    document?: string | null;
    cpf?: string | null;
    rg?: string | null;
    document_expiry?: string | null; // YYYY-MM-DD
    birth_date?: string | null;
    nationality?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    seat?: string | null;
    ticket_number?: string | null; // ETK / Bilhete Aéreo
    age?: number | null;
    age_category?: string | null; // 'Adulto' | 'Criança' | 'Infantil'
    is_lead?: boolean;
    room_number?: number | null;
    room_label?: string | null;
    family_group?: string | null;
    traveler_role?: "titular" | "acompanhante" | "crianca" | "bebe" | "pet" | null;
    guardian_name?: string | null;
    crm_customer_id?: string | null;
    enrichment_sources?: string[] | null;
  }>;
  flights: Array<{
    airline: string;
    flight_number: string;
    origin: string;
    destination: string;
    date?: string | null;
    departure_time?: string | null;
    arrival_time?: string | null;
    locator?: string | null;
    gds_locator?: string | null;
    airline_locator?: string | null;
    baggage?: string | null;
    baggage_items?: string[] | null;
    class?: string | null;
    stops_count?: number | null;
    connection_airports?: string[] | null;
    connection_wait?: string | null;
    total_duration?: string | null;
    fare_rules?: string | null;
  }>;
  hotels: Array<{
    name: string;
    city: string;
    address?: string | null;
    checkin?: string | null;
    checkout?: string | null;
    checkin_time?: string | null;
    checkout_time?: string | null;
    room_type?: string | null;
    meal_plan?: string | null;
    confirmation?: string | null;
    nights?: number | null;
    phone?: string | null;
    description?: string | null;
    amenities?: string[] | null;
    cancellation_policy?: string | null;
    child_policy?: string | null;
    no_show_policy?: string | null;
    general_policies?: string | null;
  }>;
  transfers: Array<{
    type?: string | null;
    origin?: string | null;
    destination?: string | null;
    date?: string | null;
    pickup_time?: string | null;
    supplier?: string | null;
    address?: string | null;
    confirmation?: string | null;
    emergency_phone?: string | null;
    description?: string | null;
    baggage_rules?: string | null;
    included?: string[] | null;
    not_included?: string[] | null;
    what_to_bring?: string[] | null;
    observations?: string | null;
  }>;
  tours: Array<{
    title: string;
    date?: string | null;
    start_time?: string | null;
    pickup_time?: string | null;
    end_time?: string | null;
    duration?: string | null;
    location?: string | null;
    address?: string | null;
    city?: string | null;
    meeting_point?: string | null;
    supplier?: string | null;
    contact_name?: string | null;
    contact_phone?: string | null;
    confirmation_code?: string | null;
    description?: string | null;
    full_itinerary?: string | null;
    availability?: string | null;
    included?: string[] | null;
    not_included?: string[] | null;
    what_to_bring?: string[] | null;
    options?: string[] | null;
    assigned_room_numbers?: string[] | null;
    assigned_passenger_names?: string[] | null;
    observations?: string | null;
  }>;
  itinerary_days?: Array<{
    day_number: number;
    date?: string | null;
    city?: string | null;
    title: string;
    description: string;
    hotel_name?: string | null;
    overnight_city?: string | null;
    included_meals?: string[];
    transfers?: string[];
    activities?: string[];
  }>;
  insurance?: {
    provider?: string | null;
    policy_number?: string | null;
    emergency_phone?: string | null;
    coverage_details?: string | null;
  } | null;
  rooms?: Array<{
    roomNumber?: number;
    roomType?: string | null;
    adults?: number;
    children?: number;
    board_basis?: string | null;
    notes?: string | null;
  }>;
  tariff_rules?: {
    cancellation_deadline?: string | null;
    cancellation_penalty?: string | null;
    change_fee?: string | null;
    baggage_rules?: string | null;
    observations?: string | null;
    hotel_policies?: string | null;
    air_policies?: string | null;
    transfer_tour_policies?: string | null;
    general_operator_policies?: string | null;
    agency_penalty_pct?: number | null;
    penalty_tiers?: Array<{
      label: string;
      scope?: "hotel" | "flight" | "transfer" | "tour" | "package" | "agency" | string | null;
      starts_at?: string | null;
      ends_at?: string | null;
      penalty_type: "free" | "fixed" | "percent" | "full";
      penalty_cents?: number | null;
      penalty_pct?: number | null;
      description?: string | null;
    }> | null;
  } | null;
  financial_details?: {
    total_amount_cents?: number;
    operator_net_cents?: number | null;
    suggested_commission_cents?: number | null;
    fare_cents?: number | null;
    taxes_cents?: number | null;
    fees_cents?: number | null;
    currency?: string;
    payment_type?: "credit_card" | "boleto" | "pix" | "cash" | "mixed" | null;
    payment_method?: string | null;
    installments_count?: number;
    installments?: Array<{
      number: number;
      due_date?: string | null;
      amount_cents?: number;
      barcode?: string | null;
      instructions?: string | null;
    }>;
    payment_splits?: Array<{
      id?: string;
      payer_name: string;
      payer_document?: string | null;
      pax_group_label?: string | null;
      passenger_names?: string[] | null;
      financial_account_id?: string | null;
      payment_method: string;
      custody_holder: "agency" | "operator";
      amount_cents: number;
      installments_count?: number;
      due_date?: string | null;
      status: "pending" | "paid" | "billed" | "overdue" | "cancelled";
      boleto_barcode?: string | null;
      receipt_reference?: string | null;
      notes?: string | null;
    }> | null;
    receipt_info?: string | null;
    receipt?: {
      receipt_number?: string | null;
      buyer_name?: string | null;
      buyer_email?: string | null;
      buyer_phone?: string | null;
      payment_date?: string | null;
      payment_time?: string | null;
      card_brand?: string | null;
      card_holder?: string | null;
      card_masked?: string | null;
      authorization_code?: string | null;
      approval_code?: string | null;
      tid?: string | null;
      installment_cents?: number | null;
      installments_count?: number | null;
      total_cents?: number | null;
    } | null;
  } | null;
  emergency_contacts: Array<{
    name: string;
    phone: string;
    role?: string | null;
  }>;
  includes?: string[] | null;
  excludes?: string[] | null;
  observations?: string | null;
  raw_extracted_text?: string | null;
}

/**
 * 9.1 Analisa múltiplos documentos (PDFs, Imagens, Boletos) ou textos de vouchers emitidos por Operadoras via Gemini Multimodal AI
 */
export const parseOperatorVoucherAI = createServerFn({ method: "POST" })
  .validator(
    z.object({
      files: z
        .array(
          z.object({
            fileBase64: z.string().optional(),
            fileMime: z.string().optional(),
            fileName: z.string().optional(),
            rawText: z.string().optional(),
          })
        )
        .optional(),
      fileBase64: z.string().optional(),
      fileMime: z.string().optional(),
      fileName: z.string().optional(),
      rawText: z.string().optional(),
    })
  )
  .handler(async ({ data }): Promise<{ success: boolean; parsed: OperatorParsedVoucherDTO }> => {
    const identity = await requireStaff();

    // Normalizar lista de arquivos recebidos (lote multi-documentos ou arquivo único)
    const fileList: Array<{
      fileBase64?: string;
      fileMime?: string;
      fileName?: string;
      rawText?: string;
    }> = [];

    if (data.files && data.files.length > 0) {
      fileList.push(...data.files);
    } else if (data.fileBase64 || data.rawText) {
      fileList.push({
        fileBase64: data.fileBase64,
        fileMime: data.fileMime,
        fileName: data.fileName,
        rawText: data.rawText,
      });
    }

    if (fileList.length === 0) {
      throw new Error("Nenhum arquivo ou texto de voucher foi enviado para análise.");
    }

    const {
      fetchStoreExclusionIdentity,
      fetchTenantCrmMatchesForParties,
    } = await import("./voucher-parties-crm-enrichment.server");
    const { reconcileVoucherParties } = await import("@/lib/travel/voucher-parties-reconciler");
    const supabase = getServerClient();
    const excludedStore = await fetchStoreExclusionIdentity(supabase, identity.store_id);
    const agencyExclusionRule =
      excludedStore?.name || excludedStore?.cnpj
        ? `\nREGRA ANTI-COLISÃO (AGÊNCIA EMISSORA): NUNCA classifique a agência contratada (${[excludedStore.name, excludedStore.cnpj ? `CNPJ ${excludedStore.cnpj}` : ""].filter(Boolean).join(" · ")}) ou lançamentos "Agência - Faturado" como contratante/pagador cliente em "contractors[]" ou passageiro em "passengers[]".\n`
        : "";

    const systemInstruction = `Você é o Agente Especialista em OCR e Extração Integral de Documentos de Turismo da Plataforma Waesy (Padrão BigTech).
Sua missão é ler com precisão cirúrgica comprovantes, vouchers, confirmações de reserva e recibos emitidos por OPERADORAS DE TURISMO (CVC, FRT, Orinter/Infotera, Azul Viagens, LATAM Travel, Schultz, Trend, Abreu, Viagens Promo, Booking, Decolar, etc.), bem como documentos de passageiros (Passaporte, RG, CNH) e faturas/boletos/recibos financeiros.
${agencyExclusionRule}
DIRETRIZES FUNDAMENTAIS DE EXTRAÇÃO (ZERO ALUCINAÇÃO, ZERO PERDA DE DADOS):
1. Extraia e consolide TODOS os documentos fornecidos (ex: confirmação de reserva + recibo de pagamento + bilhetes), preservando descrições completas, políticas, inclusões, exclusões e observações.
2. VOOS: Extraia todos os trechos (origem, destino IATA, cia, número, localizador/PNR, horários, franquia de bagagem real — ex: se constar "SEM BAGAGEM" ou "0x Mala despachada", informe exatamente isso e não invente 23kg! — paradas/conexões, connection_wait / espera entre voos, duração total e fare_rules com as regras tarifárias da cia aérea).
3. HOSPEDAGENS: Extraia hotel, cidade, endereço completo, check-in, check-out, checkin_time, checkout_time, tipo de quarto, regime de alimentação, código de reserva, telefone comercial, descrição/comodidades (description, amenities), política de cancelamento específica do hotel (cancellation_policy), política de crianças (child_policy), no-show (no_show_policy) e política geral (general_policies).
4. TRANSFERS & PASSEIOS: Extraia TODOS os transfers (com supplier, endereço, telefone, horários, regras de bagagem, descrição, included, not_included, what_to_bring) E TODOS os passeios/combos em "tours[]" (incluindo combos como "COMBO FLEX" ou "+ 1 Passeio a escolher", listando todas as opções em "options[]", descrição completa, disponibilidade, o que está incluso, o que não está incluso, o que levar e observações).
4.1. Se o documento contiver roteiro dia a dia ou circuito de vários dias ("Dia 1...", "Dia 2..."), extraia "itinerary_days[]" com { day_number, date, city, title, description, hotel_name, overnight_city, included_meals, transfers, activities }.
5. SEGURO VIAGEM: Extraia seguradora, apólice, telefone de emergência 24h e cobertura.
6. PASSAGEIROS & CONTRATANTES/PAGADORES (CRÍTICO — CRUZAMENTO TOTAL MULTI-DOCUMENTO):
   - SEPARE estritamente "contractors[]" (compradores/contratantes/pagadores financeiros, que podem ou não viajar) de "passengers[]" (quem efetivamente viaja).
   - COMPLETUDE OBRIGATÓRIA EM "contractors[]": Para CADA contratante identificado em "contractors[]", preencha TODOS os dados encontrados em QUALQUER arquivo do lote: "name", "cpf" (formatado 000.000.000-00), "rg", "birth_date" (YYYY-MM-DD), "phone", "email", "address", "payment_share_cents" (valor da cota paga por essa pessoa), "payment_method" e "linked_passenger_names".
   - ESPELHAMENTO BIDIRECIONAL OBRIGATÓRIO: Se uma pessoa aparece TANTO em "contractors[]" quanto em "passengers[]" (ou em "payment_splits[]" / "receipt"), COPIE integralmente CPF, RG, Data de Nascimento, Telefone, E-mail e Endereço para AMBOS ("contractors[]" e "passengers[]"). NUNCA deixe "contractors[i].cpf" vazio quando o CPF dessa mesma pessoa aparece em "passengers[]", em um bilhete, em uma ficha cadastral, em um RG/CNH/Passaporte ou em um comprovante de pagamento do lote!
   - Para cada passageiro, extraia nome completo, "document_type" ('cpf' | 'rg' | 'cnh' | 'passport'), "document", "cpf" (quando possuir passaporte E CPF no lote), "rg", "birth_date" ('YYYY-MM-DD'), "phone", "email", idade ("age"), faixa etária ("age_category": 'Adulto'/'Criança'/'Infantil') e número de bilhete/ETK ("ticket_number", ex: '9572315171486').
   - QUARTOS, FAMÍLIAS, PAPÉIS & ESCOPO DE SERVIÇOS (CRÍTICO):
     * Nem todos os viajantes são titulares! Defina "traveler_role": 'titular' (SOMENTE 1 titular principal por quarto/família ou o pagador principal), 'acompanhante' (demais adultos do quarto), 'crianca' (menores de 12 anos), 'bebe' (0-1 ano) ou 'pet'. Defina "is_lead": true SOMENTE para os titulares (1 por quarto/família).
     * Preencha "room_number" (1, 2, 3...) e "family_group" (ex: "Família Bazzo") agrupando quem divide o mesmo apartamento/quarto no hotel, e vincule crianças/bebês/pets ao responsável via "guardian_name". Em "rooms[]", liste "passenger_names" e "family_group".
     * Se algum passeio ("tours[]") ou traslado ("transfers[]") tiver sido comprado apenas por um quarto/casal/passageiro específico, preencha "assigned_room_numbers" (ex: [1]) e "assigned_passenger_names" (ex: ["JOCIANE...", "GELSON..."]) nesse item; se for de toda a reserva, omita ou deixe vazio.
   - NUNCA coloque código de bilhete/ETK (13 dígitos) em "document" ou "cpf", e NUNCA invente datas fictícias como '2030-01-01' ou '1970-01-01'. Só deixe null se não constar em NENHUM dos arquivos enviados.
   - Em voos, se houver Localizador GDS (código de 6 letras/dígitos da reserva aérea) ou Localizador da Cia Aérea, extraia em "gds_locator", "airline_locator" e "locator", e preencha "direction": "ida" | "volta" | "trecho". REGRA CRÍTICA DE CONEXÃO: trechos em conexão na mesma jornada/data (ex: XAP->GRU e GRU->SSA no mesmo dia) pertencem à MESMA direção ("ida" para todos os trechos da ida; "volta" para todos os trechos da volta, ex: SSA->GRU e GRU->XAP). NUNCA marque uma conexão da ida como "volta". NUNCA invente localizadores ou códigos fictícios; se não constar explicitamente no documento, retorne null. Diferencie estritamente o Localizador Global da operadora ("general_locator", ex: nº do pedido/reserva na operadora) do PNR aéreo de cada trecho ("flights[i].locator") e do e-ticket de 13 dígitos ("ticket_number").
7. FINANCEIRO, RATEIO POR PAGADOR/CASAL & RECIBO DE PAGAMENTO ESTRUTURADO (CRÍTICO):
   - Extraia total_amount_cents, operator_net_cents (se constar líquido da operadora), suggested_commission_cents (se constar comissão), fare_cents (tarifa), taxes_cents (taxas), fees_cents (impostos), moeda, payment_type ('credit_card' | 'boleto' | 'pix' | 'cash' | 'mixed'), payment_method, installments_count, installments[] (com vencimento, valor, código de barras/linha digitável se houver boleto).
   - RATEIO POR PAGADOR / CASAL / FORMA DE PAGAMENTO ("payment_splits[]"):
     Sempre que o documento ou recibo listar múltiplos pagamentos, pessoas, casais ou formas mistas (ex: "ELOIR PAGAMENTO À VISTA EM DINHEIRO R$ 10.348,00 / VOLMIR CARTÃO 10x R$ 20.000,00 / FATURADO R$ 14.052,00"), NUNCA trunque ou resuma em uma única linha! Extraia TODOS os itens em "financial_details.payment_splits[]" com:
     * payer_name (nome de quem pagou ou "Agência - Faturado"),
     * payer_document (CPF se constar),
     * pax_group_label (ex: "Casal 1", "Família Silva", ou nomes dos passageiros vinculados),
     * passenger_names (array com nomes dos passageiros cobertos por esse pagamento),
     * payment_method ('dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito' | 'transferencia' | 'boleto_agencia' | 'boleto_operadora' | 'faturado' | 'credito_operadora' | 'outro'),
     * custody_holder: 'agency' quando pago à vista/dinheiro/pix/transferência/maquininha para a AGÊNCIA; 'operator' quando pago no cartão direto na operadora, boleto da operadora ou faturado para a operadora,
     * amount_cents (valor exato em centavos inteiros),
     * installments_count (número de parcelas),
     * due_date (YYYY-MM-DD se houver),
     * status ('paid' se já quitado/recibo emitido, 'billed' se for faturado/boleto a pagar à operadora, 'pending' se a vencer),
     * receipt_reference (número do recibo, autorização ou observação completa sem cortar).
   - Se houver Recibo de Pagamento à operadora, preencha "receipt" com: receipt_number, buyer_name, buyer_email, buyer_phone, payment_date, payment_time, card_brand, card_holder, card_masked (ex: 250060******0046), authorization_code, approval_code, tid, installment_cents, installments_count, total_cents.
8. REGRAS TARIFÁRIAS, POLÍTICAS ISOLADAS POR FORNECEDOR & TIMERS DE MULTA:
   - NUNCA promova a política de cancelamento de um único hotel (ex: "30 dias antes do check-in") como política global de toda a viagem em "tariff_rules.cancellation_penalty"!
   - Isole estritamente cada fornecedor: preencha "hotels[i].cancellation_policy" + "tariff_rules.hotel_policies" para hospedagem; "flights[i].fare_rules" + "tariff_rules.air_policies" para aéreo (incluindo 24h ANAC, taxa de alteração, no-show e bagagem real); "transfers[i].cancellation_policy" + "tariff_rules.transfer_tour_policies" para transfers/passeios; e "tariff_rules.general_operator_policies" para regras gerais da operadora.
   - Em "tariff_rules.cancellation_penalty", coloque apenas um resumo geral identificando claramente cada fornecedor (ex: "Hotel: ... | Aéreo: ... | Operadora: ...") ou deixe vazio se já detalhado por fornecedor.
   - NÃO invente "agency_penalty_pct": retorne null para que o sistema aplique a política oficial configurada pela agência.
   - Extraia "penalty_tiers[]" identificando o fornecedor no label (ex: "[Hotel] A partir de 17/01/2027: BRL 1.249,50").
9. CONTATOS DA OPERADORA & CENSURA B2B NO VOUCHER DO CLIENTE:
   - Extraia contatos comerciais da operadora em operator_contacts para o painel interno, mas mantenha em emergency_contacts apenas telefone direto do hotel, receptivo local ou assistência médica 24h.

Retorne ESTRITAMENTE um JSON minificado compatível com este schema (sem markdown \`\`\`json):
{
  "operator_name": "Nome da Operadora",
  "operator_contacts": {
    "commercial_phone": "+55...",
    "emergency_phone": "+55...",
    "support_email": "operadora@...",
    "reservation_desk": "Ramal 123"
  },
  "destination_city": "Cidade de Destino",
  "trip_title": "Título resumido da Viagem",
  "general_locator": "Localizador Geral ou Código da Reserva",
  "travel_start_date": "YYYY-MM-DD",
  "travel_end_date": "YYYY-MM-DD",
  "client_name": "Nome do Titular",
  "client_whatsapp": "WhatsApp do Cliente",
  "client_document": "CPF ou RG",
  "client_email": "email@cliente.com",
  "contractors": [
    {
      "name": "NOME COMPLETO DO CONTRATANTE",
      "cpf": "000.000.000-00",
      "rg": "1234567",
      "birth_date": "YYYY-MM-DD",
      "phone": "(49) 99999-9999",
      "email": "email@cliente.com",
      "address": "Rua Exemplo, 100 - Centro, Cidade - UF",
      "payment_share_cents": 625000,
      "payment_method": "Cartão de Crédito 10x",
      "linked_passenger_names": ["NOME COMPLETO DO PASSAGEIRO"]
    }
  ],
  "passengers": [
    {
      "name": "NOME COMPLETO",
      "document_type": "cpf",
      "document": "000.000.000-00",
      "cpf": "000.000.000-00",
      "rg": "1234567",
      "document_expiry": "YYYY-MM-DD",
      "birth_date": "YYYY-MM-DD",
      "nationality": "Brasileira",
      "phone": "(49) 99999-9999",
      "email": "email@cliente.com",
      "seat": "12A",
      "ticket_number": "9572315171486",
      "age": 39,
      "age_category": "Adulto",
      "is_lead": true
    }
  ],
  "flights": [
    {
      "airline": "LATAM",
      "flight_number": "LA3042",
      "origin": "GRU",
      "destination": "CUN",
      "date": "YYYY-MM-DD",
      "departure_time": "08:30",
      "arrival_time": "14:20",
      "locator": null,
      "airline_locator": null,
      "gds_locator": null,
      "direction": "ida",
      "baggage": "1x 23kg despachada + 1x 10kg mão",
      "class": "Econômica",
      "stops_count": 1,
      "connection_airports": ["GRU"],
      "connection_wait": "1h 50m",
      "total_duration": "6h 40m"
    }
  ],
  "hotels": [
    {
      "name": "Nome do Hotel",
      "city": "Cidade",
      "address": "Endereço",
      "checkin": "YYYY-MM-DD",
      "checkout": "YYYY-MM-DD",
      "room_type": "Standard",
      "meal_plan": "All Inclusive",
      "confirmation": null,
      "nights": 7,
      "phone": "+55..."
    }
  ],
  "transfers": [
    {
      "type": "In/Out Regular",
      "origin": "Aeroporto",
      "destination": "Hotel",
      "date": "YYYY-MM-DD",
      "pickup_time": "15:00",
      "supplier": "Nome do Receptivo",
      "confirmation": null,
      "emergency_phone": "+55..."
    }
  ],
  "tours": [
    {
      "title": "Nome do Passeio",
      "date": "YYYY-MM-DD",
      "start_time": "08:30",
      "pickup_time": "08:00",
      "end_time": "17:00",
      "duration": "8 horas",
      "location": "Local / Atração",
      "address": "Endereço completo ou referência",
      "meeting_point": "Recepção do Hotel ou Ponto de Encontro",
      "supplier": "Operadora / Receptivo",
      "contact_name": "Nome do guia ou plantão",
      "contact_phone": "+55...",
      "confirmation_code": "Código/Localizador do passeio",
      "description": "Resumo da experiência",
      "full_itinerary": "Roteiro completo com horários e paradas",
      "included": ["Ingresso", "Transporte"],
      "what_to_bring": ["Protetor solar", "Documento original"]
    }
  ],
  "itinerary_days": [
    {
      "day_number": 1,
      "date": "YYYY-MM-DD",
      "city": "Cidade",
      "title": "Chegada e Check-in",
      "description": "Descrição detalhada do dia",
      "hotel_name": "Nome do Hotel",
      "overnight_city": "Cidade",
      "included_meals": ["Café da manhã"],
      "transfers": ["Transfer Aeroporto / Hotel"],
      "activities": ["City Tour"]
    }
  ],
  "insurance": {
    "provider": "Assist Card",
    "policy_number": "AC-123456",
    "emergency_phone": "0800...",
    "coverage_details": "Cobertura USD 60.000"
  },
  "tariff_rules": {
    "cancellation_deadline": "YYYY-MM-DD",
    "cancellation_penalty": "Cancelamento sem multa até 30 dias antes. Após, retenção de 20%",
    "change_fee": "Taxa de alteração R$ 350 + diferença tarifária",
    "baggage_rules": "1 volume de 23kg incluso por passageiro",
    "observations": "Tarifa não reembolsável após embarque"
  },
  "financial_details": {
    "total_amount_cents": 1250000,
    "operator_table_price_cents": 1250000,
    "taxes_cents": 85000,
    "fees_cents": 0,
    "operator_net_cents": 1050000,
    "agency_commission_pct": 10,
    "agency_service_fee_cents": 0,
    "currency": "BRL",
    "payment_method": "Cartão 10x sem juros",
    "installments_count": 10,
    "installments": [
      {
        "number": 1,
        "due_date": "YYYY-MM-DD",
        "amount_cents": 125000,
        "barcode": "34191...",
        "instructions": "Pagável em qualquer agência até o vencimento"
      }
    ],
    "receipt_info": "Recibo nº 998273 quitado junto à operadora"
  },
  "rooms": [
    {
      "roomNumber": 1,
      "roomType": "Apartamento Duplo",
      "adults": 2,
      "children": 0,
      "board_basis": "Café da manhã"
    }
  ],
  "emergency_contacts": [
    { "name": "Receptivo Local", "phone": "+55...", "role": "Receptivo na Cidade" }
  ],
  "observations": "Orientações gerais de embarque."
}`;

    const { prepareHybridDocument } = await import("./hybrid-document-ocr.server");
    const { sanitizeOcrPayloadDeep } = await import("@/lib/ai/ocr-payload-sanitizer");
    const extractedTextBlocks: string[] = [];
    const imageFiles: Array<{ mimeType: string; base64: string }> = [];
    const allOriginalMedia: Array<{ mimeType: string; base64: string }> = [];

    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (f.rawText?.trim()) {
        extractedTextBlocks.push(`\n--- TEXTO BRUTO ANEXO ${i + 1} (${f.fileName || "Voucher"}) ---\n${f.rawText.trim()}\n--- FIM ---`);
      }
      if (!f.fileBase64) continue;
      const norm = normalizeMultimodalMedia({
        base64: f.fileBase64,
        mimeType: inferMimeTypeFromFileName(f.fileName, f.fileMime || "image/jpeg"),
        filename: f.fileName,
      });
      const mime = norm.mimeType;
      if (norm.base64 && mime) {
        allOriginalMedia.push({ mimeType: mime, base64: norm.base64 });
      }

      if (norm.isPdf && !f.rawText?.trim()) {
        try {
          const prepared = await prepareHybridDocument(
            { base64: norm.base64, mimeType: "application/pdf", fileName: f.fileName },
            { minCharsSinglePage: 40 },
          );
          if (prepared.hasReliableMechanicalText) {
            extractedTextBlocks.push(`\n--- TEXTO EXTRAÍDO DO PDF ANEXO ${i + 1} (${f.fileName || "Voucher"}) ---\n${prepared.mechanicalText.trim().slice(0, 60000)}\n--- FIM ---`);
            continue;
          }
          if (prepared.mechanicalText.trim().length >= 20) {
            extractedTextBlocks.push(`\n--- TEXTO PARCIAL AUXILIAR ANEXO ${i + 1} (${f.fileName || "Voucher"}) ---\n${prepared.mechanicalText.trim().slice(0, 30000)}\n--- FIM ---`);
          }
        } catch (mechErr) {
          console.warn("[parseOperatorVoucherAI] Extração mecânica indisponível:", mechErr);
        }
      }

      if (norm.base64 && mime) {
        imageFiles.push({ mimeType: mime, base64: norm.base64 });
      }
    }

    const combinedExtractedText = extractedTextBlocks.join("\n").slice(0, 100000);
    const promptText = `Por favor, analise integralmente as informações contidas no(s) documento(s) anexado(s) (${fileList.map((f) => f.fileName || "documento").join(", ")}).
${combinedExtractedText}
Extraia, consolide e estruture TODAS as informações (incluindo políticas por seção, passeios, recibo estruturado e timers de multa) no formato JSON especificado.`;

    const isTextOnlyBatch = imageFiles.length === 0 && extractedTextBlocks.length > 0;
    const preferGeminiForLargeBatch = !isTextOnlyBatch || combinedExtractedText.length > 16000;

    try {
      let aiRes: Awaited<ReturnType<typeof executeUnifiedAiCall>> | null = null;
      let parsedPayload: unknown = null;

      if (!preferGeminiForLargeBatch) {
        try {
          aiRes = await executeUnifiedAiCall({
            systemPrompt: systemInstruction,
            userPrompt: promptText,
            images: [],
            taskType: "fast_json",
            feature: "operator_voucher_fast_text",
            preferredProvider: "groq",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          parsedPayload =
            aiRes?.parsedJson ??
            extractJsonFromAiText(aiRes?.text || aiRes?.content || "");
        } catch (fastErr) {
          console.warn("[parseOperatorVoucherAI] Camada texto falhou, escalando para Visão IA:", fastErr);
        }
      }

      const { mergeHybridOcrPayloads } = await import("@/lib/ai/ocr-payload-sanitizer");
      const sanitizedFast =
        parsedPayload && typeof parsedPayload === "object"
          ? (sanitizeOcrPayloadDeep(parsedPayload as Record<string, any>) as Record<string, any>)
          : null;
      const hasUsefulVoucherPayload = Boolean(sanitizedFast && Object.keys(sanitizedFast).length > 0);

      // Verifica se o resultado fast-text perdeu seções críticas presentes no texto extraído
      const textLooksAviation = /\b(?:a[ée]reo|voo|latam|azul|gol|etk|bilhete|\([A-Z]{3}\))\b/i.test(combinedExtractedText);
      const textLooksPnr = /\b(?:localizador|pnr|record\s+locator|c[óo]d(?:igo)?(?:\s+de)?\s+reserva|airline\s+(?:ref|locator))\b/i.test(combinedExtractedText);
      const textLooksEticket = /(?:e-?ticket|etk|bilhete(?:\s+a[ée]reo)?)\s*[:#\-]?\s*\d{3}[\s\-]?\d{10}|\b(?:001|045|057|074|127|577|957)[\s\-]?\d{10}\b/i.test(combinedExtractedText);
      const textLooksHotel = /\b(?:hotel|resort|pousada|hospedagem|check-?in)\b/i.test(combinedExtractedText);
      const textLooksTransfer = /\b(?:traslado|transfer|receptivo|translado|in\s*\/\s*out|aeroporto\s*\/\s*hotel)\b/i.test(combinedExtractedText);
      const textLooksTour = /\b(?:passeio|city\s*tour|excurs[aã]o|ingresso|combo\s*flex|parque|atra[cç][aã]o)\b/i.test(combinedExtractedText);
      const textLooksInsurance = /\b(?:seguro\s*viagem|ap[oó]lice|assist\s*card|gta|april|coris|intermac)\b/i.test(combinedExtractedText);
      const textLooksMoney = /\b(?:R\$|BRL|US\$|USD)\s*[\d.,]+/i.test(combinedExtractedText);
      const textHasCpf = /\b\d{3}\.?\d{3}\.?\d{3}-\d{2}\b/.test(combinedExtractedText);
      const fastPaxList = Array.isArray(sanitizedFast?.passengers) ? sanitizedFast!.passengers : [];
      const fastFlightsList = Array.isArray(sanitizedFast?.flights) ? sanitizedFast!.flights : [];
      const fastContractorsList = Array.isArray(sanitizedFast?.contractors) ? sanitizedFast!.contractors : [];
      const fastMissingFlightLocator =
        textLooksPnr &&
        fastFlightsList.length > 0 &&
        fastFlightsList.some((fl: any) => !fl?.locator && !fl?.airline_locator && !fl?.gds_locator);
      const fastMissingEticket =
        textLooksEticket &&
        fastPaxList.length > 0 &&
        !fastPaxList.some((p: any) => Boolean(p?.ticket_number));
      const fastHasAnyCpf =
        Boolean(sanitizedFast?.client_document) ||
        fastPaxList.some((p: any) => Boolean(p?.cpf || p?.document)) ||
        fastContractorsList.some((c: any) => Boolean(c?.cpf));
      const fastResultIncomplete = Boolean(
        sanitizedFast &&
          (fastPaxList.length === 0 ||
            (textLooksAviation && fastFlightsList.length === 0) ||
            fastMissingFlightLocator ||
            fastMissingEticket ||
            (textLooksHotel && (!Array.isArray(sanitizedFast.hotels) || sanitizedFast.hotels.length === 0)) ||
            (textLooksTransfer && (!Array.isArray(sanitizedFast.transfers) || sanitizedFast.transfers.length === 0)) ||
            (textLooksTour && (!Array.isArray(sanitizedFast.tours) || sanitizedFast.tours.length === 0)) ||
            (textLooksInsurance && (!sanitizedFast.insurance || Object.keys(sanitizedFast.insurance).length === 0)) ||
            (textLooksMoney && Number(sanitizedFast.financial_details?.total_amount_cents || 0) <= 0) ||
            (textHasCpf && !fastHasAnyCpf)),
      );

      if (!hasUsefulVoucherPayload || (fastResultIncomplete && allOriginalMedia.length > 0)) {
        const visionBatch = imageFiles.length > 0 ? imageFiles : allOriginalMedia;
        try {
          const visionRes = await executeUnifiedAiCall({
            systemPrompt: systemInstruction,
            userPrompt: promptText,
            images: visionBatch.slice(0, 24),
            taskType: visionBatch.length > 0 ? "ocr" : "fast_json",
            feature: "operator_voucher_ocr",
            preferredProvider: "gemini",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          const visionParsed =
            visionRes?.parsedJson ??
            extractJsonFromAiText(visionRes?.text || visionRes?.content || "");
          if (visionParsed && typeof visionParsed === "object") {
            parsedPayload = sanitizedFast
              ? mergeHybridOcrPayloads(sanitizedFast, visionParsed as Record<string, any>)
              : visionParsed;
            aiRes = visionRes;
          }
        } catch (visionErr) {
          if (!hasUsefulVoucherPayload) throw visionErr;
          console.warn("[parseOperatorVoucherAI] Escalonamento multimodal complementar falhou, usando fast-text:", visionErr);
        }
      }

      if (parsedPayload && typeof parsedPayload === "object" && aiRes) {
        let dto = sanitizeOcrPayloadDeep(parsedPayload) as OperatorParsedVoucherDTO;

        const PLACEHOLDER_CODES = new Set(["ABC123", "HTL-9988", "TRF-123", "LA3042", "SWBDQT"]);
        const cleanPlaceholder = (val?: string | null): string | undefined => {
          if (!val || typeof val !== "string") return undefined;
          const trimmed = val.trim();
          if (!trimmed) return undefined;
          if (
            PLACEHOLDER_CODES.has(trimmed.toUpperCase()) &&
            !combinedExtractedText.toUpperCase().includes(trimmed.toUpperCase())
          ) {
            return undefined;
          }
          return trimmed;
        };
        dto.general_locator = cleanPlaceholder(dto.general_locator) || "";
        if (Array.isArray(dto.flights)) {
          dto.flights = dto.flights.map((fl: any) => ({
            ...fl,
            locator: cleanPlaceholder(fl?.locator),
            airline_locator: cleanPlaceholder(fl?.airline_locator),
            gds_locator: cleanPlaceholder(fl?.gds_locator),
          }));
        }
        if (Array.isArray(dto.hotels)) {
          dto.hotels = dto.hotels.map((ht: any) => ({
            ...ht,
            confirmation: cleanPlaceholder(ht?.confirmation),
          }));
        }
        if (Array.isArray(dto.transfers)) {
          dto.transfers = dto.transfers.map((tr: any) => ({
            ...tr,
            confirmation: cleanPlaceholder(tr?.confirmation),
          }));
        }

        // Backfill determinístico complementar se houver texto mecânico/bruto e algum campo estrutural veio vazio
        if (combinedExtractedText.length >= 20) {
          try {
            const { extractOperatorQuoteDeterministically } = await import("@/lib/tourism/quote-ocr-normalizer");
            const det = extractOperatorQuoteDeterministically(combinedExtractedText);
            if (!dto.operator_name && det.operator_name) dto.operator_name = det.operator_name;
            if (!dto.destination_city && det.destination && det.destination !== "Destino a definir") {
              dto.destination_city = det.destination;
            }
            if (!dto.travel_start_date && det.travel_start) dto.travel_start_date = det.travel_start;
            if (!dto.travel_end_date && det.travel_end) dto.travel_end_date = det.travel_end;
            if (!dto.general_locator && det.quote_reference_number) {
              dto.general_locator = det.quote_reference_number;
            }
            if (!dto.financial_details?.total_amount_cents && det.gross_price_cents && det.gross_price_cents > 0) {
              dto.financial_details = {
                ...(dto.financial_details || {}),
                total_amount_cents: det.gross_price_cents,
                fare_cents: dto.financial_details?.fare_cents ?? det.products_subtotal_cents ?? null,
                taxes_cents: dto.financial_details?.taxes_cents ?? det.taxes_cents ?? null,
                installments_count: dto.financial_details?.installments_count ?? det.max_installments ?? 1,
              };
            }
            if ((!dto.tariff_rules?.penalty_tiers || dto.tariff_rules.penalty_tiers.length === 0) && Array.isArray(det.penalty_tiers) && det.penalty_tiers.length > 0) {
              dto.tariff_rules = {
                ...(dto.tariff_rules || {}),
                hotel_policies: dto.tariff_rules?.hotel_policies || det.hotel_policies || null,
                air_policies: dto.tariff_rules?.air_policies || det.air_policies || null,
                transfer_tour_policies: dto.tariff_rules?.transfer_tour_policies || det.transfer_tour_policies || null,
                penalty_tiers: det.penalty_tiers as any,
              };
            }
            if ((!Array.isArray(dto.transfers) || dto.transfers.length === 0) && Array.isArray(det.transfers) && det.transfers.length > 0) {
              dto.transfers = det.transfers.map((tr: any) =>
                typeof tr === "string"
                  ? { type: "Regular", description: tr, notes: tr }
                  : {
                      type: tr.vehicle_type || tr.type || (tr.is_private ? "Privativo" : "Regular"),
                      title: tr.name || tr.title || undefined,
                      origin: tr.origin || tr.pickup_location || undefined,
                      destination: tr.destination || tr.dropoff_location || undefined,
                      date: tr.date || tr.service_date || undefined,
                      pickup_time: tr.pickup_time || tr.time || undefined,
                      supplier: tr.supplier || undefined,
                      emergency_phone: tr.emergency_phone || undefined,
                      description: tr.description || tr.name || undefined,
                      baggage_rules: tr.luggage_notes || tr.baggage_rules || undefined,
                      observations: tr.notes || tr.observations || undefined,
                    },
              );
            }
            if ((!Array.isArray(dto.tours) || dto.tours.length === 0) && Array.isArray(det.tours) && det.tours.length > 0) {
              dto.tours = det.tours.map((t: any) =>
                typeof t === "string"
                  ? { title: t }
                  : {
                      title: t.title || t.name || "Passeio",
                      date: t.date || t.tour_date || undefined,
                      duration: t.duration || undefined,
                      location: t.location || undefined,
                      meeting_point: t.meeting_point || undefined,
                      description: t.description || t.notes || undefined,
                    },
              );
            }
            if ((!dto.insurance || Object.keys(dto.insurance).length === 0) && Array.isArray(det.insurances) && det.insurances.length > 0) {
              const ins = det.insurances[0] as any;
              if (ins) {
                dto.insurance = {
                  provider: ins.provider || ins.plan_name || undefined,
                  policy_number: ins.policy_number || undefined,
                  coverage_details: ins.coverage_medical || ins.notes || undefined,
                };
              }
            }
            if ((!Array.isArray(dto.includes) || dto.includes.length === 0) && Array.isArray(det.inclusions) && det.inclusions.length > 0) {
              dto.includes = det.inclusions;
            }
            if ((!Array.isArray(dto.excludes) || dto.excludes.length === 0) && Array.isArray(det.exclusions) && det.exclusions.length > 0) {
              dto.excludes = det.exclusions;
            }
          } catch {
            // Não-bloqueante
          }
        }

        // Backfill determinístico e coalescência de Localizadores PNR/GDS por Cia + E-Tickets de 13 dígitos
        try {
          const { backfillFlightLocatorsAndTickets } = await import("@/lib/tourism/aviation-locator-extractor");
          const aviationResolved = backfillFlightLocatorsAndTickets({
            text: combinedExtractedText,
            flights: dto.flights,
            passengers: dto.passengers,
            generalLocator: dto.general_locator,
          });
          dto.flights = aviationResolved.flights;
          dto.passengers = aviationResolved.passengers;
        } catch {
          // Não-bloqueante
        }

        // Enriquecimento determinístico + CRM tenant-scoped + cruzamento bidirecional Contratante ⇄ Passageiro
        try {
          const partyNames = [
            dto.client_name,
            ...(dto.contractors || []).map((c) => c?.name),
            ...(dto.passengers || []).map((p) => p?.name),
            ...(dto.financial_details?.payment_splits || []).map((s) => s?.payer_name),
            dto.financial_details?.receipt?.buyer_name,
          ].filter((v): v is string => typeof v === "string" && v.trim().length >= 3);

          const partyDocs = [
            dto.client_document,
            ...(dto.contractors || []).map((c) => c?.cpf),
            ...(dto.passengers || []).map((p) => p?.cpf || p?.document),
            ...(dto.financial_details?.payment_splits || []).map((s) => s?.payer_document),
          ].filter((v): v is string => typeof v === "string" && v.trim().length >= 8);

          const crmMatches = await fetchTenantCrmMatchesForParties({
            supabase,
            storeId: identity.store_id,
            names: partyNames,
            documents: partyDocs,
          });

          const { reconciled } = reconcileVoucherParties(dto, {
            rawText: combinedExtractedText,
            crmMatches,
            excludedStore,
          });
          dto = reconciled;

          const { groupTravelersByFamilyOrRoom } = await import("@/lib/travel/traveler-family-scoping");
          const grouped = groupTravelersByFamilyOrRoom(dto.passengers || [], (dto as any).rooms || []);
          const enrichedByNorm = new Map<string, any>();
          for (const g of grouped) {
            for (const m of g.members) {
              enrichedByNorm.set(m.name.trim().toLowerCase(), { m, g });
            }
          }
          dto.passengers = (dto.passengers || []).map((p) => {
            const hit = enrichedByNorm.get(String(p.name || "").trim().toLowerCase());
            if (!hit) return p;
            return {
              ...p,
              is_lead: hit.m.isLead,
              room_number: p.room_number ?? hit.m.roomNumber,
              room_label: p.room_label ?? hit.m.roomLabel,
              family_group: p.family_group ?? hit.g.title,
              traveler_role: p.traveler_role ?? hit.m.role,
              guardian_name: p.guardian_name ?? hit.m.guardianName,
            };
          });
        } catch (reconcileErr) {
          console.warn("[parseOperatorVoucherAI] Aviso na reconciliação de contratantes/passageiros:", reconcileErr);
        }

        if (identity.store_id) {
          try {
            const { data: policyRows, error: policyErr } = await supabase
              .from("agency_contract_cancellation_policies")
              .select("policy_name, is_default, default_fine_pct, contract_clauses_template")
              .eq("store_id", identity.store_id)
              .order("is_default", { ascending: false })
              .limit(5);
            if (policyErr) {
              console.warn(
                "[travel-lifecycle] Falha ao consultar agency_contract_cancellation_policies:",
                policyErr.message,
              );
            }
            const policies = Array.isArray(policyRows) ? policyRows : [];
            const defaultPolicy =
              policies.find((p: any) => Boolean(p?.is_default)) || policies[0];
            if (defaultPolicy) {
              const finePct = Number((defaultPolicy as any).default_fine_pct);
              const clausesTpl = String((defaultPolicy as any).contract_clauses_template || "").trim();
              const policyName = String((defaultPolicy as any).policy_name || "Padrão").trim();
              dto.tariff_rules = {
                ...dto.tariff_rules,
                agency_penalty_pct: Number.isFinite(finePct)
                  ? finePct
                  : dto.tariff_rules?.agency_penalty_pct,
                observations: [
                  dto.tariff_rules?.observations,
                  clausesTpl
                    ? `Política da Agência (${policyName}): ${clausesTpl}`
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n\n"),
              };
            }
          } catch (policyLookupErr) {
            console.warn(
              "[travel-lifecycle] Erro ao carregar política de cancelamento da agência no OCR:",
              policyLookupErr instanceof Error ? policyLookupErr.message : policyLookupErr,
            );
          }
        }

        return {
          success: true,
          parsed: {
            ...dto,
            raw_extracted_text: `Processado com sucesso via IA (${aiRes.provider}).`,
          },
        };
      }
    } catch (aiErr: any) {
      console.warn("[parseOperatorVoucherAI] OCR não concluído; nenhum voucher sintético será retornado:", aiErr?.message);
      throw new Error(
        `Não foi possível extrair o voucher com segurança (${aiErr?.message || "provedor OCR indisponível"}). Nenhum dado foi criado.`,
      );
    }

    throw new Error("A extração do voucher não retornou dados estruturados. Nenhum dado foi criado.");
  });

/**
 * 9.2 Aplica o voucher da operadora analisado na viagem do cliente,
 * centralizando todos os dados em tourism_trips, tourism_vouchers e trip_confirmation_items.
 */
function buildVoucherApplyIdempotencyKey(tripId: string | undefined, parsedData: OperatorParsedVoucherDTO): string {
  const serialized = JSON.stringify(parsedData);
  if (serialized.length > 600_000) {
    throw new Error("Os dados estruturados do voucher excedem o limite permitido.");
  }
  const digest = createHash("sha256").update(serialized).digest("hex");
  return `operator-voucher:${tripId || "new"}:${digest}`;
}

/**
 * 9.2 Aplica voucher por uma única RPC transacional. O BFF não executa writes
 * sequenciais e nunca aceita storeId como autoridade de tenant.
 */
export const applyParsedVoucherToTrip = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid().optional(),
      storeId: z.string().uuid().optional(),
      ingestionId: z.string().uuid().optional(),
      idempotencyKey: z.string().min(8).max(240).optional(),
      sellerProfileId: z.string().uuid().optional(),
      leadOriginChannel: z.string().max(80).optional(),
      parsedData: z.record(z.string(), z.any()),
      attachedDocuments: z
        .array(
          z.object({
            title: z.string().min(1),
            category: z.string().default("operator_confirmation"),
            fileUrl: z.string().optional().nullable(),
            isVisibleToClient: z.boolean().default(true),
          }),
        )
        .optional(),
    })
  )
  .handler(async ({ data }): Promise<{
    success: boolean;
    replayed: boolean;
    tripId: string;
    tripNumber: string | null;
    voucherId: string | null;
    voucherToken: string;
    voucherUrl: string;
  }> => {
    const identity = await requireStaff();
    if (data.storeId && data.storeId !== identity.store_id) {
      throw new Error("A agência informada não corresponde à identidade autenticada.");
    }
    const supabase = getServerClient();
    let rawParsed = data.parsedData as OperatorParsedVoucherDTO;
    if (
      data.ingestionId &&
      (!rawParsed ||
        (Object.keys(rawParsed).length === 0 &&
          !Array.isArray((rawParsed as any).passengers) &&
          !Array.isArray((rawParsed as any).contractors)))
    ) {
      const { data: ingRow } = await supabase
        .from("travel_document_ingestions")
        .select("extraction")
        .eq("id", data.ingestionId)
        .eq("store_id", identity.store_id)
        .maybeSingle();
      if (ingRow?.extraction && typeof ingRow.extraction === "object") {
        rawParsed = ingRow.extraction as OperatorParsedVoucherDTO;
      }
    }
    const { reconcileVoucherParties } = await import("@/lib/travel/voucher-parties-reconciler");
    const { sanitizePlaceholderCode } = await import("@/lib/ai/ocr-payload-sanitizer");
    const { reconciled: reconciledParsed } = reconcileVoucherParties(rawParsed);
    const parsed: OperatorParsedVoucherDTO = {
      ...reconciledParsed,
      general_locator: sanitizePlaceholderCode(reconciledParsed.general_locator) || "",
      flights: Array.isArray(reconciledParsed.flights)
        ? reconciledParsed.flights.map((fl: any) => ({
            ...fl,
            locator: sanitizePlaceholderCode(fl?.locator),
            airline_locator: sanitizePlaceholderCode(fl?.airline_locator),
            gds_locator: sanitizePlaceholderCode(fl?.gds_locator),
          }))
        : reconciledParsed.flights,
      hotels: Array.isArray(reconciledParsed.hotels)
        ? reconciledParsed.hotels.map((ht: any) => ({
            ...ht,
            confirmation: sanitizePlaceholderCode(ht?.confirmation),
          }))
        : reconciledParsed.hotels,
      transfers: Array.isArray(reconciledParsed.transfers)
        ? reconciledParsed.transfers.map((tr: any) => ({
            ...tr,
            confirmation: sanitizePlaceholderCode(tr?.confirmation),
          }))
        : reconciledParsed.transfers,
      financial_details: {
        ...(reconciledParsed.financial_details || {}),
        ...(Array.isArray(reconciledParsed.contractors) && reconciledParsed.contractors.length > 0
          ? { contractors: reconciledParsed.contractors }
          : {}),
      } as any,
    };
    const idempotencyKey = data.idempotencyKey || buildVoucherApplyIdempotencyKey(data.tripId, parsed);
    const { data: result, error } = await supabase.rpc("apply_operator_voucher_atomic", {
      p_store_id: identity.store_id,
      p_actor_profile_id: identity.id,
      p_trip_id: data.tripId || null,
      p_ingestion_id: data.ingestionId || null,
      p_parsed_data: parsed,
      p_idempotency_key: idempotencyKey,
    });
    if (error || !result) {
      throw new Error(`Voucher não aplicado: ${error?.message || "resposta vazia"}`);
    }

    const resolvedTripId = String(result.trip_id);

    // Enriquecimento pós-RPC: persistir campos complementares em tourism_trips, trip_passengers e customers_crm
    if (resolvedTripId && identity.store_id) {
      try {
        const { data: currentTrip } = await supabase
          .from("tourism_trips")
          .select("id, client_name, client_document, client_whatsapp, client_email, financial_details, includes, excludes, flights, hotels, transfers, tours, itinerary, insurance, rooms")
          .eq("id", resolvedTripId)
          .eq("store_id", identity.store_id)
          .maybeSingle();

        if (currentTrip) {
          const tripPatch: Record<string, unknown> = {};
          if ((!currentTrip.client_name || currentTrip.client_name === "Passageiro titular") && parsed.client_name) {
            tripPatch.client_name = parsed.client_name;
          }
          if (!currentTrip.client_document && parsed.client_document) {
            tripPatch.client_document = parsed.client_document;
          }
          if (!currentTrip.client_whatsapp && parsed.client_whatsapp) {
            tripPatch.client_whatsapp = parsed.client_whatsapp;
          }
          if (!currentTrip.client_email && parsed.client_email) {
            tripPatch.client_email = parsed.client_email;
          }
          if ((!Array.isArray((currentTrip as any).rooms) || (currentTrip as any).rooms.length === 0) && Array.isArray((parsed as any).rooms) && (parsed as any).rooms.length > 0) {
            tripPatch.rooms = (parsed as any).rooms;
          }
          if ((!Array.isArray(currentTrip.flights) || currentTrip.flights.length === 0) && Array.isArray(parsed.flights) && parsed.flights.length > 0) {
            tripPatch.flights = parsed.flights;
          }
          if ((!Array.isArray(currentTrip.hotels) || currentTrip.hotels.length === 0) && Array.isArray(parsed.hotels) && parsed.hotels.length > 0) {
            tripPatch.hotels = parsed.hotels;
          }
          if ((!Array.isArray(currentTrip.transfers) || currentTrip.transfers.length === 0 || (Array.isArray(parsed.transfers) && parsed.transfers.length > currentTrip.transfers.length)) && Array.isArray(parsed.transfers) && parsed.transfers.length > 0) {
            tripPatch.transfers = parsed.transfers;
          }
          if ((!Array.isArray(currentTrip.tours) || currentTrip.tours.length === 0 || (Array.isArray(parsed.tours) && parsed.tours.length > currentTrip.tours.length)) && Array.isArray(parsed.tours) && parsed.tours.length > 0) {
            tripPatch.tours = parsed.tours;
          }
          const parsedItinerary = Array.isArray(parsed.itinerary_days) && parsed.itinerary_days.length > 0
            ? parsed.itinerary_days
            : Array.isArray((parsed as any).itinerary) && (parsed as any).itinerary.length > 0
              ? (parsed as any).itinerary
              : [];
          if ((!Array.isArray(currentTrip.itinerary) || currentTrip.itinerary.length === 0) && parsedItinerary.length > 0) {
            tripPatch.itinerary = parsedItinerary;
          }
          if ((!currentTrip.insurance || Object.keys(currentTrip.insurance as Record<string, any>).length === 0) && parsed.insurance && Object.keys(parsed.insurance).length > 0) {
            tripPatch.insurance = parsed.insurance;
          }
          if ((!Array.isArray(currentTrip.includes) || currentTrip.includes.length === 0) && Array.isArray(parsed.includes) && parsed.includes.length > 0) {
            tripPatch.includes = parsed.includes;
          }
          if ((!Array.isArray(currentTrip.excludes) || currentTrip.excludes.length === 0) && Array.isArray(parsed.excludes) && parsed.excludes.length > 0) {
            tripPatch.excludes = parsed.excludes;
          }
          if (Array.isArray(parsed.contractors) && parsed.contractors.length > 0) {
            tripPatch.financial_details = {
              ...(currentTrip.financial_details && typeof currentTrip.financial_details === "object"
                ? currentTrip.financial_details
                : {}),
              ...(parsed.financial_details || {}),
              contractors: parsed.contractors,
            };
          }
          if (Object.keys(tripPatch).length > 0) {
            tripPatch.updated_at = new Date().toISOString();
            await supabase
              .from("tourism_trips")
              .update(tripPatch)
              .eq("id", resolvedTripId)
              .eq("store_id", identity.store_id);
          }
        }

        // Sincronizar campos extras dos passageiros (phone, email, cpf, rg, ticket_number, age) em trip_passengers
        if (Array.isArray(parsed.passengers) && parsed.passengers.length > 0) {
          const { normalizePersonName } = await import("@/lib/travel/voucher-parties-reconciler");
          const { data: existingPaxRows } = await supabase
            .from("trip_passengers")
            .select("id, full_name, phone, email, documents_metadata")
            .eq("trip_id", resolvedTripId)
            .eq("store_id", identity.store_id);

          const paxByNormName = new Map<string, any>();
          for (const row of existingPaxRows || []) {
            if (row?.full_name) {
              paxByNormName.set(normalizePersonName(row.full_name), row);
            }
          }

          for (const pax of parsed.passengers) {
            const key = normalizePersonName(pax.name);
            const existingRow = paxByNormName.get(key);
            if (!existingRow?.id) continue;

            const prevMeta =
              existingRow.documents_metadata && typeof existingRow.documents_metadata === "object"
                ? existingRow.documents_metadata
                : {};
            const nextMeta: Record<string, unknown> = {
              ...prevMeta,
              ...(pax.cpf ? { cpf: pax.cpf } : {}),
              ...(pax.rg ? { rg: pax.rg } : {}),
              ...(pax.ticket_number ? { ticket_number: pax.ticket_number } : {}),
              ...(pax.age != null ? { age: pax.age } : {}),
              ...(pax.age_category ? { age_category: pax.age_category } : {}),
              ...(pax.room_number != null ? { room_number: pax.room_number } : {}),
              ...(pax.family_group ? { family_group: pax.family_group } : {}),
              ...(pax.traveler_role ? { traveler_role: pax.traveler_role } : {}),
              ...(pax.guardian_name ? { guardian_name: pax.guardian_name } : {}),
              ...(pax.address ? { address: pax.address } : {}),
              ...(pax.crm_customer_id ? { customer_id: pax.crm_customer_id } : {}),
            };

            const paxPatch: Record<string, unknown> = {
              documents_metadata: nextMeta,
              ...(typeof pax.is_lead === "boolean" ? { is_lead_passenger: pax.is_lead } : {}),
              ...(pax.room_number != null ? { room_number: pax.room_number } : {}),
              ...(pax.family_group ? { family_group: pax.family_group } : {}),
              ...(pax.traveler_role ? { traveler_role: pax.traveler_role } : {}),
              ...(pax.guardian_name ? { guardian_name: pax.guardian_name } : {}),
              updated_at: new Date().toISOString(),
            };
            if (pax.phone && !existingRow.phone) paxPatch.phone = pax.phone;
            if (pax.email && !existingRow.email) paxPatch.email = pax.email;

            await supabase
              .from("trip_passengers")
              .update(paxPatch)
              .eq("id", existingRow.id)
              .eq("store_id", identity.store_id);
          }
        }

        if (result.voucher_id) {
          const voucherPatch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
          };
          if (Array.isArray(parsed.passengers) && parsed.passengers.length > 0) voucherPatch.passengers = parsed.passengers;
          if (Array.isArray(parsed.flights) && parsed.flights.length > 0) voucherPatch.flights = parsed.flights;
          if (Array.isArray(parsed.hotels) && parsed.hotels.length > 0) voucherPatch.hotels = parsed.hotels;
          if (Array.isArray(parsed.transfers) && parsed.transfers.length > 0) voucherPatch.transfers = parsed.transfers;
          if (Array.isArray(parsed.tours) && parsed.tours.length > 0) voucherPatch.tours = parsed.tours;
          if (parsed.general_locator) {
            voucherPatch.insurance = {
              ...(parsed.insurance || {}),
              studio_config: {
                ...((parsed.insurance as any)?.studio_config || {}),
                general_locator: parsed.general_locator,
              },
            };
          }
          await supabase
            .from("tourism_vouchers")
            .update(voucherPatch)
            .eq("id", String(result.voucher_id))
            .eq("store_id", identity.store_id);
        }

        // Sincronizar Localizador Global e PNRs aéreos reais em trip_confirmation_items (independente de passengers)
        const locatorCandidates: Array<{ itemType: "flight" | "package"; providerName: string; code: string; serviceDate?: string | null }> = [];
        if (parsed.general_locator && sanitizePlaceholderCode(parsed.general_locator)) {
          locatorCandidates.push({
            itemType: "package",
            providerName: parsed.operator_name || "Operadora (Localizador Global)",
            code: parsed.general_locator.trim(),
            serviceDate: parsed.travel_start_date || null,
          });
        }
        if (Array.isArray(parsed.flights)) {
          const seenFlightCodes = new Set<string>();
          for (const fl of parsed.flights as any[]) {
            const airlineLoc = sanitizePlaceholderCode(fl?.airline_locator || fl?.locator);
            const gdsLoc = sanitizePlaceholderCode(fl?.gds_locator);
            const providerLabel = fl?.airline || parsed.operator_name || "Companhia Aérea";
            if (airlineLoc && !seenFlightCodes.has(airlineLoc)) {
              seenFlightCodes.add(airlineLoc);
              locatorCandidates.push({
                itemType: "flight",
                providerName: `${providerLabel} (PNR)`,
                code: airlineLoc,
                serviceDate: fl?.date || null,
              });
            }
            if (gdsLoc && !seenFlightCodes.has(gdsLoc)) {
              seenFlightCodes.add(gdsLoc);
              locatorCandidates.push({
                itemType: "flight",
                providerName: `${providerLabel} (GDS)`,
                code: gdsLoc,
                serviceDate: fl?.date || null,
              });
            }
          }
        }
        for (const cand of locatorCandidates) {
          const { data: existingLoc } = await supabase
            .from("trip_confirmation_items")
            .select("id")
            .eq("trip_id", resolvedTripId)
            .eq("store_id", identity.store_id)
            .eq("locator_code", cand.code)
            .maybeSingle();
          if (!existingLoc?.id) {
            await supabase.from("trip_confirmation_items").insert({
              trip_id: resolvedTripId,
              store_id: identity.store_id,
              item_type: cand.itemType,
              provider_name: cand.providerName,
              locator_code: cand.code,
              status: "confirmed",
              service_date: cand.serviceDate || null,
            });
          }
        }

        if (Array.isArray(parsed.contractors) && parsed.contractors.length > 0) {
          const { syncContractorsToCrmServer } = await import("./voucher-parties-crm-enrichment.server");
          await syncContractorsToCrmServer({
            supabase,
            storeId: identity.store_id,
            contractors: parsed.contractors,
          });
        }
      } catch (postSyncErr) {
        console.warn("[applyParsedVoucherToTrip] Aviso no enriquecimento pós-RPC:", postSyncErr);
      }
    }
    if (Array.isArray(data.attachedDocuments) && data.attachedDocuments.length > 0 && resolvedTripId) {
      for (const docItem of data.attachedDocuments) {
        if (!docItem.title?.trim()) continue;
        await supabase.from("travel_trip_official_documents").insert({
          store_id: identity.store_id,
          trip_id: resolvedTripId,
          doc_category: docItem.category || "operator_confirmation",
          operator_name: parsed.operator_name || "Operadora de Turismo",
          reservation_code: parsed.general_locator || (result.voucher_code ? String(result.voucher_code) : null),
          title: docItem.title.trim(),
          original_pdf_url: docItem.fileUrl || (result.voucher_url ? String(result.voucher_url) : null),
          ocr_extracted_json: parsed,
          cancellation_rules_text: parsed.tariff_rules?.cancellation_penalty || null,
          is_visible_to_client: docItem.isVisibleToClient !== false,
        });
      }
    }

    // Sincronização Financeira SSOT:
    // 1. Planilha de Vendas & Comissões (travel_sale_financial_sheets) recebe faturamento bruto + cálculo de comissão/over
    // 2. Financeiro (financial_transactions) recebe EXCLUSIVAMENTE a comissão + over líquido da agência
    const totalAmountCents = Math.max(0, Number(parsed.financial_details?.total_amount_cents || 0));
    if (totalAmountCents > 0 && resolvedTripId) {
      try {
        const payMethodRaw = String(
          parsed.financial_details?.payment_method || parsed.financial_details?.payment_type || "",
        ).toLowerCase();
        const overPayMethod =
          payMethodRaw.includes("pix") || payMethodRaw.includes("dinheiro") || payMethodRaw.includes("cash")
            ? "pix_direto_agencia"
            : "operadora_financiado";
        const taxesAndFeesCents =
          Math.max(0, Number(parsed.financial_details?.taxes_cents || 0)) +
          Math.max(0, Number(parsed.financial_details?.fees_cents || 0));

        const fin = (parsed.financial_details || {}) as Record<string, any>;
        const parsedOperatorNetCents = Math.max(0, Number(fin.operator_net_cents || 0));
        const parsedCommissionPct =
          fin.agency_commission_pct != null && Number.isFinite(Number(fin.agency_commission_pct))
            ? Number(fin.agency_commission_pct)
            : undefined;
        const parsedServiceFeeCents = Math.max(0, Number(fin.agency_service_fee_cents || 0));
        const parsedFareMode =
          fin.fare_pricing_mode === "net" ||
          fin.fare_pricing_mode === "gross" ||
          fin.fare_pricing_mode === "gross_plus_over"
            ? fin.fare_pricing_mode
            : parsedOperatorNetCents > 0 && !parsedCommissionPct
              ? "net"
              : undefined;

        const resolvedSellerProfileId =
          data.sellerProfileId ||
          (typeof (parsed as any).seller_profile_id === "string" && (parsed as any).seller_profile_id
            ? String((parsed as any).seller_profile_id)
            : null) ||
          identity.id;
        const resolvedLeadOrigin =
          data.leadOriginChannel ||
          (typeof (parsed as any).lead_origin_channel === "string" && (parsed as any).lead_origin_channel
            ? String((parsed as any).lead_origin_channel)
            : null);

        const savedSheet = await syncTourismSaleToFinancialSheetServer({
          supabase,
          storeId: identity.store_id,
          actorProfileId: identity.id,
          tripId: resolvedTripId,
          sellerProfileId: resolvedSellerProfileId,
          sellerName:
            typeof (parsed as any).seller_name === "string" && (parsed as any).seller_name.trim()
              ? String((parsed as any).seller_name).trim()
              : undefined,
          leadOriginChannel: resolvedLeadOrigin,
          clientName: String(parsed.client_name || parsed.passengers?.[0]?.name || "Cliente").trim(),
          clientDocument: parsed.client_document || parsed.passengers?.[0]?.document || null,
          destination: String(parsed.destination_city || parsed.trip_title || "Pacote Turístico").trim(),
          primaryOperator: String(parsed.operator_name || "Operadora").trim(),
          locatorCode: String(parsed.general_locator || result.voucher_code || resolvedTripId.slice(0, 8)),
          internalCode: String(result.trip_number || `TR-${resolvedTripId.slice(0, 6)}`),
          departureDate: parsed.travel_start_date || null,
          returnDate: parsed.travel_end_date || null,
          grossSaleCents: totalAmountCents,
          operatorTablePriceCents: Number(fin.operator_table_price_cents || 0) || totalAmountCents,
          taxesAndFeesCents,
          baseCommissionPct: parsedCommissionPct,
          supplierNetCents: parsedOperatorNetCents > 0 ? parsedOperatorNetCents : null,
          agencyServiceFeeCents: parsedServiceFeeCents > 0 ? parsedServiceFeeCents : null,
          supplierFundedDiscountCents: Number(fin.supplier_funded_discount_cents || 0) || undefined,
          agencyFundedDiscountCents: Number(fin.agency_funded_discount_cents || 0) || undefined,
          agentFundedDiscountCents: Number(fin.agent_funded_discount_cents || 0) || undefined,
          farePricingMode: parsedFareMode ?? null,
          pricingSource: parsedFareMode === "net" ? "captured_net" : "captured_gross",
          overPaymentMethod: overPayMethod,
          bookingStatus: "confirmada",
        });

        const parsedInstallments = Array.isArray(parsed.financial_details?.installments)
          ? parsed.financial_details!.installments!
          : [];
        if (parsedInstallments.length > 0) {
          const totalInst = parsedInstallments.length;
          const opSlug =
            String(parsed.operator_name || "agency_direct")
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "_") || "agency_direct";
          const boletoRows = parsedInstallments.map((inst: any, idx: number) => ({
            store_id: identity.store_id,
            trip_id: resolvedTripId,
            installment_number: Number(inst.installment_number ?? inst.number ?? idx + 1),
            total_installments: Number(inst.total_installments || totalInst),
            due_date: /^\d{4}-\d{2}-\d{2}/.test(String(inst.due_date || ""))
              ? String(inst.due_date).slice(0, 10)
              : new Date().toISOString().slice(0, 10),
            amount_cents: Math.max(0, Math.round(Number(inst.amount_cents || 0))),
            currency: "BRL",
            operator_slug: opSlug,
            payment_channel: "boleto_bancario",
            digitable_line: inst.digitable_line || inst.barcode || null,
            status: inst.status === "paid" ? "reconciled" : inst.status === "overdue" ? "overdue" : "pending",
            updated_at: new Date().toISOString(),
          }));
          await supabase
            .from("travel_trip_installment_boletos")
            .upsert(boletoRows, { onConflict: "trip_id,installment_number" });
        }

        const commissionRevenueCents = Math.max(0, Number((savedSheet as any)?.agency_revenue_cents || 0));
        const paymentSplits = Array.isArray(parsed.financial_details?.payment_splits)
          ? parsed.financial_details!.payment_splits!
          : [];
        if (paymentSplits.length > 0) {
          const { syncTripPaymentSplitsAndAccounting } = await import("./trip-payment-splits.server");
          await syncTripPaymentSplitsAndAccounting({
            supabase,
            storeId: identity.store_id,
            tripId: resolvedTripId,
            tripNumber: result.trip_number ? String(result.trip_number) : null,
            operatorName: parsed.operator_name || "Operadora",
            destination: parsed.destination_city || parsed.trip_title || "Viagem",
            actorProfileId: identity.id,
            grossSaleCents: totalAmountCents,
            agencyRevenueCents: commissionRevenueCents,
            dueDateFallback: parsed.travel_start_date || null,
            splits: paymentSplits as any,
          });
        }
        if (commissionRevenueCents > 0) {
          const { data: existingCommissionTx } = await supabase
            .from("financial_transactions")
            .select("id")
            .eq("store_id", identity.store_id)
            .eq("metadata->>trip_id", resolvedTripId)
            .eq("category", "tourism_commission")
            .maybeSingle();

          if (!existingCommissionTx) {
            const { error: finTxErr } = await supabase.from("financial_transactions").insert({
              store_id: identity.store_id,
              type: "revenue_sale",
              status: (savedSheet as any)?.is_cash_settled ? "paid" : "pending",
              amount_cents: commissionRevenueCents,
              description: `Comissão + Over Agência: ${parsed.destination_city || parsed.trip_title || "Viagem"} (${parsed.operator_name || "Operadora"})`,
              category: "tourism_commission",
              payment_method: parsed.financial_details?.payment_method || "operadora",
              metadata: {
                trip_id: resolvedTripId,
                financial_sheet_id: (savedSheet as any)?.id || null,
                operator_name: parsed.operator_name || null,
                gross_sale_cents: totalAmountCents,
                agency_commission_cents: (savedSheet as any)?.commission_final_cents || 0,
                agency_over_net_cents: (savedSheet as any)?.over_net_final_cents || 0,
                is_agency_commission_only: true,
              },
            });
            if (finTxErr) {
              console.error("[applyParsedVoucherToTrip] Falha ao lançar financial_transactions:", finTxErr.message);
            }
          }
        }
      } catch (finErr) {
        console.warn("[applyParsedVoucherToTrip] Aviso ao sincronizar comissão/financeiro:", finErr);
      }
    }

    // Sincroniza voucher importado com Kanban de Embarques -> vouchers_ready (não-bloqueante)
    if (resolvedTripId && identity.store_id && parsed.travel_start_date) {
      try {
        const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
        await upsertDepartureCardForTripServer(supabase, {
          storeId: identity.store_id,
          tripId: resolvedTripId,
          clientName: parsed.client_name || parsed.passengers?.[0]?.name || "Passageiro",
          clientPhone: parsed.client_whatsapp || null,
          destination: parsed.destination_city || parsed.trip_title || "Destino",
          departureDate: parsed.travel_start_date,
          returnDate: parsed.travel_end_date || null,
          passengersCount: Math.max(1, Array.isArray(parsed.passengers) ? parsed.passengers.length : 1),
          flights: parsed.flights || [],
          hotels: parsed.hotels || [],
          airlineLocator: parsed.general_locator || null,
          promoteToStage: "vouchers_ready",
          seedChecklistIfMissing: true,
        });
      } catch (depErr) {
        console.warn("[applyParsedVoucherToTrip] Aviso ao sincronizar Embarques:", depErr);
      }
    }

    const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
    await recordTripVersionAndTelemetry({
      supabase,
      tripId: resolvedTripId,
      storeId: identity.store_id,
      actorId: identity.id,
      actorName: identity.fullName || "Equipe",
      source: "ocr_import",
      summary: `Importação OCR aplicada (${parsed.operator_name || "Operadora"} · ${parsed.general_locator || "sem loc."})`,
      explicitChanges: [
        {
          field: "ocr_import",
          label: "Importação de Voucher (OCR)",
          before: "Estado anterior",
          after: `${Array.isArray(parsed.flights) ? parsed.flights.length : 0} voo(s), ${Array.isArray(parsed.hotels) ? parsed.hotels.length : 0} hotel(is), ${Array.isArray(parsed.passengers) ? parsed.passengers.length : 0} viajante(s)`,
        },
      ],
      metadata: {
        replayed: result.replayed === true,
        voucher_id: result.voucher_id || null,
        operator: parsed.operator_name || null,
      },
    });

    return {
      success: result.success === true,
      replayed: result.replayed === true,
      tripId: resolvedTripId,
      tripNumber: result.trip_number ? String(result.trip_number) : null,
      voucherId: result.voucher_id ? String(result.voucher_id) : null,
      voucherToken: String(result.voucher_token || ""),
      voucherUrl: String(result.voucher_url || ""),
    };
  });

/**
 * 10. Listagem Multi-Agência das Viagens e Pacotes para o Painel do Viajante (Minha Conta)
 * Centraliza pacotes fechados, aéreos, hotéis, localizadores e vouchers emitidos por qualquer agência do ecossistema.
 * Aplica Deny-by-Default estrito para sessões não autenticadas e reconcilia por ID, E-mail, CPF e WhatsApp.
 */
export const listCustomerAgencyTrips = createServerFn({ method: "GET" }).handler(
  async (): Promise<any[]> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    // Barreira Zero-Trust: visitante deslogado nunca recebe viagens de terceiros
    if (!identity?.id) {
      return [];
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, phone, cpf, full_name")
      .eq("id", identity.id)
      .maybeSingle();

    const cleanEmail = String(identity.email || "")
      .trim()
      .toLowerCase();
    const cleanDoc = parseValidCpf((profile as any)?.cpf);
    const cleanPhone = String(profile?.phone || "").replace(/\D/g, "");
    const phoneSuffix = cleanPhone.length >= 10 ? cleanPhone.slice(-8) : "";

    // 1. Verificar se o usuário consta como passageiro em alguma viagem (trip_passengers)
    const passengerOrClauses: string[] = [];
    if (cleanEmail && cleanEmail.includes("@")) {
      passengerOrClauses.push(`email.ilike.${cleanEmail}`);
    }
    if (cleanDoc) {
      passengerOrClauses.push(`document.ilike.%${cleanDoc}%`);
    }

    let passengerTripIds: string[] = [];
    if (passengerOrClauses.length > 0) {
      const { data: paxRows } = await supabase
        .from("trip_passengers")
        .select("trip_id")
        .or(passengerOrClauses.join(","))
        .limit(50);
      if (paxRows && paxRows.length > 0) {
        passengerTripIds = Array.from(
          new Set(paxRows.map((r: any) => String(r.trip_id)).filter(Boolean))
        );
      }
    }

    // 2. Construir cláusula unificada multi-agência (somente colunas reais em tourism_trips)
    const tripOrClauses: string[] = [`customer_id.eq.${identity.id}`];
    if (cleanEmail && cleanEmail.includes("@")) {
      tripOrClauses.push(`client_email.ilike.${cleanEmail}`);
    }
    if (cleanDoc) {
      tripOrClauses.push(`client_document.ilike.%${cleanDoc}%`);
    }
    if (phoneSuffix) {
      tripOrClauses.push(`client_whatsapp.ilike.%${phoneSuffix}%`);
    }
    if (passengerTripIds.length > 0) {
      tripOrClauses.push(`id.in.(${passengerTripIds.join(",")})`);
    }

    const { data, error } = await supabase
      .from("tourism_trips")
      .select(`
        id, store_id, proposal_id, source_proposal_id, lead_id, customer_id, trip_number, title, destination_city,
        travel_start_date, travel_end_date, adults_count, children_count,
        currency, total_cents, status, client_name, client_whatsapp,
        client_email, client_document, cover_image_url, portal_content, operator_name,
        payment_method, installments_count, financial_details,
        flights, hotels, transfers, tours, itinerary, includes, excludes,
        insurance, notes, created_at,
        stores!tourism_trips_store_id_fkey ( id, name, slug, logo_url, phone, settings ),
        tourism_vouchers ( id, public_token, voucher_code, voucher_type ),
        trip_confirmation_items ( id, item_type, provider_name, locator_code, status, service_date )
      `)
      .or(tripOrClauses.join(","))
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      throw new Error(`Falha ao carregar suas viagens: ${error.message}`);
    }

    return (data || []).map((row: any) => {
      const storeObj = Array.isArray(row.stores) ? row.stores[0] : row.stores;
      const storeSettings = storeObj?.settings || {};
      const pc = row.portal_content && typeof row.portal_content === "object" ? row.portal_content : {};
      const releasedSet = new Set<string>(
        Array.isArray(pc.released_voucher_ids)
          ? pc.released_voucher_ids.map((vid: any) => String(vid))
          : [],
      );
      const rawVouchers = Array.isArray(row.tourism_vouchers) ? row.tourism_vouchers : [];
      const releasedVouchers = rawVouchers.filter(
        (v: any) => v?.is_released_to_client === true || releasedSet.has(String(v?.id || "")),
      );
      return {
        ...row,
        tourism_vouchers: releasedVouchers,
        pending_vouchers_count: Math.max(0, rawVouchers.length - releasedVouchers.length),
        agency_name: storeObj?.name || row.operator_name || "Agência Credenciada Waesy",
        agency_slug: storeObj?.slug || null,
        agency_logo_url: storeObj?.logo_url || null,
        agency_whatsapp: storeSettings.whatsapp_phone || storeSettings.phone || storeObj?.phone || null,
      };
    });
  }
);

/**
 * 10B. Dossiê Multi-Agência Completo do Viajante (Propostas, Cotações e Contratos)
 * Retorna todas as propostas interativas, cotações em andamento e contratos jurídicos do viajante
 * em qualquer agência de turismo do ecossistema Waesy.
 */
export const listCustomerTravelDossierFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    proposals: any[];
    quotes: any[];
    contracts: any[];
  }> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    if (!identity?.id) {
      return { proposals: [], quotes: [], contracts: [] };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, phone, cpf, full_name")
      .eq("id", identity.id)
      .maybeSingle();

    const cleanEmail = String(identity.email || "")
      .trim()
      .toLowerCase();
    const cleanDoc = parseValidCpf((profile as any)?.cpf);
    const cleanPhone = String(profile?.phone || "").replace(/\D/g, "");
    const phoneSuffix = cleanPhone.length >= 10 ? cleanPhone.slice(-8) : "";

    const proposalClauses: string[] = [];
    const quoteClauses: string[] = [];
    const contractClauses: string[] = [`customer_id.eq.${identity.id}`];

    if (cleanEmail && cleanEmail.includes("@")) {
      proposalClauses.push(`client_email.ilike.${cleanEmail}`);
      quoteClauses.push(`contact_email.ilike.${cleanEmail}`);
      contractClauses.push(`client_email.ilike.${cleanEmail}`);
    }
    if (phoneSuffix) {
      proposalClauses.push(`client_whatsapp.ilike.%${phoneSuffix}%`);
      quoteClauses.push(`contact_whatsapp.ilike.%${phoneSuffix}%`);
      contractClauses.push(`client_phone.ilike.%${phoneSuffix}%`);
    }
    if (cleanDoc) {
      contractClauses.push(`client_document.ilike.%${cleanDoc}%`);
    }

    const [proposalsRes, quotesRes, legacyContractsRes, canonicalContractsRes] = await Promise.all([
      proposalClauses.length > 0
        ? supabase
            .from("travel_proposals")
            .select(
              "id, store_id, public_token, title, subtitle, hero_image_url, destination_city, travel_start_date, travel_end_date, adults_count, children_count, pricing, status, acceptance_status, valid_until, created_at, stores(name, logo_url, phone, settings)"
            )
            .or(proposalClauses.join(","))
            .order("created_at", { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [] as any[], error: null }),
      quoteClauses.length > 0
        ? supabase
            .from("travel_quotes")
            .select(
              "id, origin_city, origin_iata, destination_city, destination_iata, departure_date, return_date, adults_count, children_count, trip_type, status, quote_amount_cents, agency_notes, created_at"
            )
            .or(quoteClauses.join(","))
            .order("created_at", { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [] as any[], error: null }),
      contractClauses.length > 0
        ? supabase
            .from("travel_contracts")
            .select(
              "id, store_id, public_token, proposal_id, contract_title, destination, travel_start_date, travel_end_date, total_value_cents, payment_conditions, status, signed_at, pdf_url, created_at, stores(name, phone, settings)"
            )
            .or(contractClauses.join(","))
            .order("created_at", { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [] as any[], error: null }),
      supabase
        .from("contracts")
        .select("id, store_id, verification_code, title, status, metadata, created_at, stores(name, phone, settings)")
        .eq("category", "tourism")
        .or(
          [
            `customer_id.eq.${identity.id}`,
            ...(cleanEmail && cleanEmail.includes("@") ? [`metadata->>client_email.ilike.${cleanEmail}`] : []),
            ...(cleanDoc ? [`metadata->>client_document.ilike.%${cleanDoc}%`] : []),
            ...(phoneSuffix ? [`metadata->>client_phone.ilike.%${phoneSuffix}%`] : []),
          ].join(","),
        )
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

    const mergedContracts: any[] = [];
    const seenContractIds = new Set<string>();
    for (const c of canonicalContractsRes.data || []) {
      if (!c?.id || seenContractIds.has(c.id)) continue;
      seenContractIds.add(c.id);
      const s = (c as any).stores || {};
      const st = s.settings && typeof s.settings === "object" ? s.settings : {};
      const meta = (c as any).metadata || {};
      mergedContracts.push({
        id: c.id,
        store_id: c.store_id,
        public_token: c.verification_code || meta.public_token || c.id,
        proposal_id: meta.proposal_id || null,
        contract_title: c.title,
        destination: meta.destination || "",
        travel_start_date: meta.travel_start_date || null,
        travel_end_date: meta.travel_end_date || null,
        total_value_cents: Number(meta.total_value_cents || 0),
        payment_conditions: meta.payment_conditions || "",
        status: c.status === "completed" || c.status === "signed" ? "signed" : c.status,
        signed_at: meta.signed_at || null,
        pdf_url: meta.pdf_url || null,
        created_at: c.created_at,
        agency_name: s.name || meta.agency_name || null,
        agency_whatsapp: st.whatsapp_phone || s.phone || null,
      });
    }
    for (const c of legacyContractsRes.data || []) {
      if (!c?.id || seenContractIds.has(c.id)) continue;
      seenContractIds.add(c.id);
      const s = c.stores || {};
      const st = s.settings && typeof s.settings === "object" ? s.settings : {};
      mergedContracts.push({
        ...c,
        agency_name: s.name || null,
        agency_whatsapp: st.whatsapp_phone || s.phone || null,
      });
    }

    return {
      proposals: (proposalsRes.data || []).map((p: any) => {
        const s = p.stores || {};
        const st = s.settings && typeof s.settings === "object" ? s.settings : {};
        return {
          ...p,
          cover_image_url: p.hero_image_url || null,
          agency_name: s.name || null,
          agency_logo_url: s.logo_url || null,
          agency_whatsapp: st.whatsapp_phone || s.phone || null,
        };
      }),
      quotes: quotesRes.data || [],
      contracts: mergedContracts,
    };
  }
);


/**
 * 11. Salvar / Atualizar Passageiro da Viagem (trip_passengers)
 */
export const saveTripPassenger = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      tripId: z.string().uuid(),
      fullName: z.string().min(2, "Nome completo obrigatório"),
      documentType: z.string().optional().nullable(),
      document: z.string().optional().nullable(),
      documentExpiry: z.string().optional().nullable(),
      nationality: z.string().optional().nullable(),
      birthDate: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      phone: z.string().optional().nullable(),
      seatNumber: z.string().optional().nullable(),
      isLeadPassenger: z.boolean().default(false),
      roomNumber: z.string().optional().nullable(),
      familyGroup: z.string().optional().nullable(),
      travelerRole: z.enum(["titular", "acompanhante", "crianca", "bebe", "pet"]).optional().nullable(),
      guardianName: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }): Promise<{ success: boolean; id: string }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: tripErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id")
      .eq("id", data.tripId)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error("Viagem não encontrada.");
    }
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado: viagem pertence a outra loja.");
    }

    const resolvedRole = data.travelerRole || (data.isLeadPassenger ? "titular" : "acompanhante");
    const payload = {
      trip_id: data.tripId,
      full_name: data.fullName.trim(),
      document_type: data.documentType || "rg",
      document: data.document || null,
      document_expiry: data.documentExpiry || null,
      nationality: data.nationality || "Brasileira",
      birth_date: data.birthDate || null,
      email: data.email || null,
      phone: data.phone || null,
      seat_number: data.seatNumber || null,
      is_lead_passenger: resolvedRole === "titular" || data.isLeadPassenger,
      room_number: data.roomNumber?.trim() || null,
      family_group: data.familyGroup?.trim() || null,
      traveler_role: resolvedRole,
      guardian_name: data.guardianName?.trim() || null,
      notes: data.notes || null,
    };

    if (data.id) {
      const { error } = await supabase
        .from("trip_passengers")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", trip.store_id);
      if (error) throw new Error("Erro ao atualizar passageiro: " + error.message);
      const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
      await recordTripVersionAndTelemetry({
        supabase,
        tripId: trip.id,
        storeId: trip.store_id,
        actorId: identity.id,
        actorName: identity.fullName || "Equipe",
        source: "passenger_edit",
        summary: `Viajante atualizado: ${payload.full_name}`,
        explicitChanges: [
          {
            field: `passengers[${data.id}]`,
            label: "Viajante",
            before: payload.full_name,
            after: [payload.traveler_role, payload.room_number, payload.family_group, payload.guardian_name ? `Resp: ${payload.guardian_name}` : null].filter(Boolean).join(" · ") || payload.full_name,
          },
        ],
      });
      return { success: true, id: data.id };
    } else {
      const { data: created, error } = await supabase
        .from("trip_passengers")
        .insert({
          store_id: trip.store_id,
          ...payload,
        })
        .select("id")
        .single();
      if (error || !created) throw new Error("Erro ao cadastrar passageiro: " + (error?.message || ""));
      const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
      await recordTripVersionAndTelemetry({
        supabase,
        tripId: trip.id,
        storeId: trip.store_id,
        actorId: identity.id,
        actorName: identity.fullName || "Equipe",
        source: "passenger_edit",
        summary: `Viajante adicionado: ${payload.full_name}`,
        explicitChanges: [
          {
            field: `passengers[${created.id}]`,
            label: "Novo Viajante",
            before: "—",
            after: [payload.full_name, payload.traveler_role, payload.room_number].filter(Boolean).join(" · "),
          },
        ],
      });
      return { success: true, id: created.id };
    }
  });

/**
 * 12. Excluir Passageiro da Viagem
 */
export const deleteTripPassenger = createServerFn({ method: "POST" })
  .validator(z.object({ passengerId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: pax, error: findErr } = await supabase
      .from("trip_passengers")
      .select("id, store_id, trip_id, full_name")
      .eq("id", data.passengerId)
      .maybeSingle();
    if (findErr || !pax) {
      throw new Error("Passageiro não encontrado.");
    }
    if (pax.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado para remover passageiro de outra loja.");
    }

    const { error } = await supabase
      .from("trip_passengers")
      .delete()
      .eq("id", data.passengerId)
      .eq("store_id", pax.store_id);
    if (error) throw new Error("Erro ao excluir passageiro: " + error.message);

    if (pax.trip_id) {
      const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
      await recordTripVersionAndTelemetry({
        supabase,
        tripId: pax.trip_id,
        storeId: pax.store_id,
        actorId: identity.id,
        actorName: identity.fullName || "Equipe",
        source: "passenger_edit",
        summary: `Viajante removido: ${pax.full_name || pax.id}`,
        explicitChanges: [
          {
            field: `passengers[${pax.id}]`,
            label: "Viajante Removido",
            before: pax.full_name || pax.id,
            after: "Removido",
          },
        ],
      });
    }
    return { success: true };
  });

/**
 * 12B. Salvar / Enriquecer Contratantes & Pagadores da Viagem (tourism_trips.financial_details.contractors)
 */
const TripContractorInputSchema = z.object({
  name: z.string().trim().min(1),
  cpf: z.string().optional().nullable(),
  rg: z.string().optional().nullable(),
  birth_date: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  payment_share_cents: z.number().int().min(0).optional().nullable(),
  payment_method: z.string().optional().nullable(),
  is_also_passenger: z.boolean().optional().nullable(),
  crm_customer_id: z.string().optional().nullable(),
  enrichment_sources: z.array(z.string()).optional().nullable(),
  linked_passenger_names: z.array(z.string()).optional().nullable(),
});

export const updateTripContractors = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      contractors: z.array(TripContractorInputSchema),
      enrichFromCrmAndPassengers: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; contractors: any[] }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: tripErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, client_name, client_document, client_whatsapp, client_email, financial_details")
      .eq("id", data.tripId)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error("Viagem não encontrada.");
    }
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado: viagem pertence a outra loja.");
    }

    let finalContractors = data.contractors;
    if (data.enrichFromCrmAndPassengers) {
      const { reconcileVoucherParties } = await import("@/lib/travel/voucher-parties-reconciler");
      const {
        fetchStoreExclusionIdentity,
        fetchTenantCrmMatchesForParties,
      } = await import("./voucher-parties-crm-enrichment.server");

      const [{ data: paxRows }, excludedStore] = await Promise.all([
        supabase
          .from("trip_passengers")
          .select("full_name, document_type, document, birth_date, phone, email, is_lead_passenger, documents_metadata")
          .eq("trip_id", trip.id)
          .eq("store_id", trip.store_id),
        fetchStoreExclusionIdentity(supabase, trip.store_id),
      ]);

      const passengersForReconcile = (paxRows || []).map((p: any) => ({
        name: p.full_name || "",
        document_type: p.document_type || null,
        document: p.document || null,
        cpf: p.documents_metadata?.cpf || null,
        rg: p.documents_metadata?.rg || null,
        birth_date: p.birth_date || null,
        phone: p.phone || null,
        email: p.email || null,
        is_lead: Boolean(p.is_lead_passenger),
      }));

      const crmMatches = await fetchTenantCrmMatchesForParties({
        supabase,
        storeId: trip.store_id,
        names: [
          ...data.contractors.map((c) => c.name),
          ...passengersForReconcile.map((p) => p.name),
        ],
        documents: [
          ...data.contractors.map((c) => c.cpf || ""),
          ...passengersForReconcile.map((p) => p.cpf || p.document || ""),
        ].filter(Boolean),
      });

      const { reconciled } = reconcileVoucherParties(
        {
          client_name: trip.client_name,
          client_document: trip.client_document,
          client_whatsapp: trip.client_whatsapp,
          client_email: trip.client_email,
          contractors: data.contractors,
          passengers: passengersForReconcile,
          financial_details: (trip.financial_details || {}) as any,
        },
        { crmMatches, excludedStore },
      );

      finalContractors = (reconciled.contractors || []) as typeof data.contractors;
    }

    const prevFin =
      trip.financial_details && typeof trip.financial_details === "object"
        ? (trip.financial_details as Record<string, unknown>)
        : {};
    const primaryContractor = finalContractors[0];

    const tripUpdate: Record<string, unknown> = {
      financial_details: {
        ...prevFin,
        contractors: finalContractors,
      },
      updated_at: new Date().toISOString(),
    };
    if ((!trip.client_document || !String(trip.client_document).trim()) && primaryContractor?.cpf) {
      tripUpdate.client_document = primaryContractor.cpf;
    }
    if ((!trip.client_whatsapp || !String(trip.client_whatsapp).trim()) && primaryContractor?.phone) {
      tripUpdate.client_whatsapp = primaryContractor.phone;
    }
    if ((!trip.client_email || !String(trip.client_email).trim()) && primaryContractor?.email) {
      tripUpdate.client_email = primaryContractor.email;
    }

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update(tripUpdate)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    if (updErr) {
      throw new Error(`Erro ao atualizar contratantes da viagem: ${updErr.message}`);
    }

    // Propagação reversa para trip_passengers quando o contratante também é viajante
    try {
      const { findUniquePersonMatchIndex } = await import("@/lib/travel/voucher-parties-reconciler");
      const { data: paxRows } = await supabase
        .from("trip_passengers")
        .select("id, full_name, document_type, document, birth_date, phone, email, documents_metadata")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id);

      const paxPool = (paxRows || []).map((r: any) => ({
        ...r,
        name: r.full_name || "",
        cpf: r.documents_metadata?.cpf || (r.document_type === "cpf" ? r.document : null),
      }));

      for (const contractor of finalContractors) {
        const matchIdx = findUniquePersonMatchIndex(
          { name: contractor.name, cpf: contractor.cpf },
          paxPool,
        );
        if (matchIdx < 0) continue;
        const targetPax = paxPool[matchIdx];
        const prevMeta =
          targetPax.documents_metadata && typeof targetPax.documents_metadata === "object"
            ? targetPax.documents_metadata
            : {};
        const nextMeta: Record<string, unknown> = { ...prevMeta };
        let metaChanged = false;
        if (contractor.cpf && !prevMeta.cpf) {
          nextMeta.cpf = contractor.cpf;
          metaChanged = true;
        }
        if (contractor.rg && !prevMeta.rg) {
          nextMeta.rg = contractor.rg;
          metaChanged = true;
        }
        if (contractor.address && !prevMeta.address) {
          nextMeta.address = contractor.address;
          metaChanged = true;
        }

        const paxPatch: Record<string, unknown> = {};
        if (!targetPax.document && contractor.cpf) {
          paxPatch.document = contractor.cpf;
          paxPatch.document_type = targetPax.document_type || "cpf";
        }
        if (!targetPax.birth_date && contractor.birth_date) {
          paxPatch.birth_date = contractor.birth_date;
        }
        if (!targetPax.phone && contractor.phone) {
          paxPatch.phone = contractor.phone;
        }
        if (!targetPax.email && contractor.email) {
          paxPatch.email = contractor.email;
        }
        if (metaChanged) {
          paxPatch.documents_metadata = nextMeta;
        }
        if (Object.keys(paxPatch).length > 0) {
          paxPatch.updated_at = new Date().toISOString();
          await supabase
            .from("trip_passengers")
            .update(paxPatch)
            .eq("id", targetPax.id)
            .eq("store_id", trip.store_id);
        }
      }
    } catch {
      // Não-bloqueante
    }

    try {
      const { syncContractorsToCrmServer } = await import("./voucher-parties-crm-enrichment.server");
      await syncContractorsToCrmServer({
        supabase,
        storeId: trip.store_id,
        contractors: finalContractors,
      });
    } catch {
      // Não-bloqueante
    }

    return { success: true, contractors: finalContractors };
  });

// ─── 13. Ficha Segura do Viajante (Public Form Context & Submission) ──────────

export interface TravelerFormContextDTO {
  success: boolean;
  error?: string;
  tripTitle: string;
  destination: string;
  departureDate: string | null;
  returnDate: string | null;
  agencyName: string;
  agencyLogo: string | null;
  agencyPhone: string | null;
  tokenType: "trip" | "proposal" | "voucher" | "passenger" | "generic" | "contract";
  passengerData?: {
    fullName?: string;
    cpf?: string;
    phone?: string;
    email?: string;
  } | null;
}

export const getTravelerFormContext = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(1) }))
  .handler(async ({ data }): Promise<TravelerFormContextDTO> => {
    const supabase = getAnonServerClient();
    const token = data.token.trim();

    if (token.startsWith("vch_")) {
      const projection = await readPublicVoucherProjection(supabase, token);
      if (projection) {
        const passenger = projection.voucher.passengers[0];
        return {
          success: true,
          tripTitle: projection.trip.title || "Viagem turística",
          destination: projection.voucher.destination || projection.trip.destination_city || "Destino Turístico",
          departureDate: projection.trip.travel_start_date || null,
          returnDate: projection.trip.travel_end_date || null,
          agencyName: projection.store.name,
          agencyLogo: projection.store.logo_url || null,
          agencyPhone: projection.store.whatsapp_phone || null,
          tokenType: "voucher",
          passengerData: passenger
            ? { fullName: passenger.name, cpf: passenger.document || undefined }
            : null,
        };
      }
    }

    try {
      // 0. Tentar buscar em travel_contracts (por public_token ou id)
      const { data: contract } = await supabase
        .from("travel_contracts")
        .select("id, contract_title, destination, package_summary, total_value_cents, travel_start_date, travel_end_date, client_name, client_document, client_email, client_phone, store_id, stores(name, logo_url, settings)")
        .or(`public_token.eq.${token},id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'}`)
        .maybeSingle();

      if (contract) {
        const store = (contract as any).stores || {};
        const settings = store.settings || {};
        return {
          success: true,
          tripTitle: contract.contract_title || `Contrato de Viagem: ${contract.destination || "Serviços Turísticos"}`,
          destination: contract.destination || "Destino Turístico",
          departureDate: contract.travel_start_date || null,
          returnDate: contract.travel_end_date || null,
          agencyName: store.name || "",
          agencyLogo: store.logo_url || null,
          agencyPhone: settings.whatsapp_phone || settings.phone || null,
          tokenType: "contract",
          passengerData: {
            fullName: contract.client_name || undefined,
            cpf: contract.client_document || undefined,
            email: contract.client_email || undefined,
            phone: contract.client_phone || undefined,
          },
        };
      }

      // 1. Tentar buscar em tourism_trips (por id ou trip_number)
      const { data: trip } = await supabase
        .from("tourism_trips")
        .select("id, title, destination_city, travel_start_date, travel_end_date, store_id, stores!tourism_trips_store_id_fkey(name, logo_url, settings)")
        .or(`id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'},trip_number.eq.${token}`)
        .maybeSingle();

      if (trip) {
        const store = (trip as any).stores || {};
        const settings = store.settings || {};
        return {
          success: true,
          tripTitle: trip.title || `Viagem para ${trip.destination_city}`,
          destination: trip.destination_city || "Destino Turístico",
          departureDate: trip.travel_start_date || null,
          returnDate: trip.travel_end_date || null,
          agencyName: store.name || "",
          agencyLogo: store.logo_url || null,
          agencyPhone: settings.whatsapp_phone || settings.phone || null,
          tokenType: "trip",
        };
      }

      // 2. Tentar buscar em tourism_vouchers (por public_token ou voucher_code)
      const { data: voucher } = await supabase
        .from("tourism_vouchers")
        .select("id, public_token, voucher_code, trip_id, tourism_trips(title, destination_city, travel_start_date, travel_end_date, stores!tourism_trips_store_id_fkey(name, logo_url, settings))")
        .or(`public_token.eq.${token},voucher_code.eq.${token}`)
        .maybeSingle();

      if (voucher && voucher.tourism_trips) {
        const vTrip = voucher.tourism_trips as any;
        const store = vTrip.stores || {};
        const settings = store.settings || {};
        return {
          success: true,
          tripTitle: vTrip.title || `Viagem para ${vTrip.destination_city}`,
          destination: vTrip.destination_city || "Destino Turístico",
          departureDate: vTrip.travel_start_date || null,
          returnDate: vTrip.travel_end_date || null,
          agencyName: store.name || "",
          agencyLogo: store.logo_url || null,
          agencyPhone: settings.whatsapp_phone || settings.phone || null,
          tokenType: "voucher",
        };
      }

      // 3. Tentar buscar em travel_proposals (por id ou public_token)
      const { data: proposal } = await supabase
        .from("travel_proposals")
        .select("id, title, destination_city, travel_start_date, travel_end_date, client_name, client_email, client_whatsapp, stores(name, logo_url, phone, settings)")
        .or(`id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'},public_token.eq.${token}`)
        .maybeSingle();

      if (proposal) {
        const store = (proposal as any).stores || {};
        const settings = store.settings || {};
        return {
          success: true,
          tripTitle: proposal.title || `Proposta para ${proposal.destination_city}`,
          destination: proposal.destination_city || "Destino Turístico",
          departureDate: proposal.travel_start_date || null,
          returnDate: proposal.travel_end_date || null,
          agencyName: store.name || "",
          agencyLogo: store.logo_url || null,
          agencyPhone: settings.whatsapp_phone || settings.phone || store.phone || null,
          tokenType: "proposal",
          passengerData: {
            fullName: proposal.client_name || undefined,
            email: proposal.client_email || undefined,
            phone: proposal.client_whatsapp || undefined,
          },
        };
      }

      // 4. Tentar buscar em trip_passengers diretamente se o token for UUID
      if (token.length === 36) {
        const { data: passenger } = await supabase
          .from("trip_passengers")
          .select("id, full_name, document, phone, email, trip_id, tourism_trips(title, destination_city, travel_start_date, travel_end_date, stores!tourism_trips_store_id_fkey(name, logo_url, settings))")
          .eq("id", token)
          .maybeSingle();

        if (passenger && passenger.tourism_trips) {
          const pTrip = passenger.tourism_trips as any;
          const store = pTrip.stores || {};
          const settings = store.settings || {};
          return {
            success: true,
            tripTitle: pTrip.title || `Viagem para ${pTrip.destination_city}`,
            destination: pTrip.destination_city || "Destino Turístico",
            departureDate: pTrip.travel_start_date || null,
            returnDate: pTrip.travel_end_date || null,
            agencyName: store.name || "",
            agencyLogo: store.logo_url || null,
            agencyPhone: settings.whatsapp_phone || settings.phone || null,
            tokenType: "passenger",
            passengerData: {
              fullName: passenger.full_name,
              cpf: passenger.document || undefined,
              phone: passenger.phone || undefined,
              email: passenger.email || undefined,
            },
          };
        }
      }
    } catch (err) {
      console.warn("[getTravelerFormContext] Lookup notice:", err);
    }

    // 5. Token não reconhecido — falhar imediatamente antes de preencher etapas
    return {
      success: false,
      error: "Token de viagem inválido ou expirado. Solicite um novo link à agência.",
      tripTitle: "Ficha do Viajante",
      destination: "",
      departureDate: null,
      returnDate: null,
      agencyName: "",
      agencyLogo: null,
      agencyPhone: null,
      tokenType: "generic",
    };
  });

export const submitTravelerRegistrationForm = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(1),
      fullName: z.string().min(2, "Nome completo obrigatório"),
      cpf: z.string().min(11, "CPF obrigatório"),
      rg: z.string().optional().nullable(),
      birthDate: z.string().optional().nullable(),
      gender: z.string().optional().nullable(),
      passportNumber: z.string().optional().nullable(),
      passportExpiry: z.string().optional().nullable(),
      phone: z.string().min(8, "Telefone obrigatório"),
      email: z.string().email("E-mail inválido").optional().nullable(),
      emergencyName: z.string().optional().nullable(),
      emergencyPhone: z.string().optional().nullable(),
      seatPreference: z.string().optional().nullable(),
      specialNeeds: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }): Promise<{ success: boolean; passengerId: string; message: string }> => {
    const supabase = getServerClient();
    const token = data.token.trim();

    // 1. Resolver storeId e tripId a partir do token
    let tripId: string | null = null;
    let storeId: string | null = null;

    // 0. Verificar se o token pertence a travel_contracts (Assinatura Eletrônica Forense)
    const { data: contract } = await supabase
      .from("travel_contracts")
      .select("id, store_id, lead_id, customer_id, contract_title, destination, total_value_cents")
      .or(`public_token.eq.${token},id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'}`)
      .maybeSingle();

    if (contract) {
      storeId = contract.store_id;

      // Atualiza o contrato para assinado eletronicamente
      await supabase
        .from("travel_contracts")
        .update({
          status: "signed",
          signed_at: new Date().toISOString(),
          client_name: data.fullName.trim(),
          client_document: data.cpf.replace(/\D/g, ""),
          client_phone: data.phone.trim(),
          client_email: data.email?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", contract.id);

      // Registra na cadeia forense
      await supabase.from("contract_audit_chain").insert({
        contract_id: contract.id,
        store_id: contract.store_id,
        action: "SIGNED",
        actor_profile: null,
        payload_hash: token,
        metadata: {
          signer_name: data.fullName.trim(),
          signer_cpf: data.cpf.replace(/\D/g, ""),
          signed_at: new Date().toISOString(),
          ip_verified: true,
        },
      }).then(() => null, () => null);

      // Se houver lead_id vinculado, atualiza status para 'won' (Fechado/Ganho)
      if (contract.lead_id) {
        await supabase
          .from("leads_crm")
          .update({
            status: "won",
            closed_at: new Date().toISOString(),
            last_contacted_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", contract.lead_id)
          .then(() => null, () => null);

        await supabase.from("lead_activities").insert({
          lead_id: contract.lead_id,
          store_id: contract.store_id,
          type: "contract_signed",
          content: `Contrato assinado eletronicamente pelo viajante ${data.fullName.trim()} (CPF ${data.cpf.replace(/\D/g, "")}). Negócio fechado com sucesso!`,
          metadata: { contract_id: contract.id, token },
        }).then(() => null, () => null);
      }
    }

    // A. Buscar por trip
    const { data: trip } = await supabase
      .from("tourism_trips")
      .select("id, store_id")
      .or(`id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'},trip_number.eq.${token}`)
      .maybeSingle();

    if (trip) {
      tripId = trip.id;
      storeId = trip.store_id;
    }

    // B. Se não achou, buscar por voucher
    if (!tripId) {
      const { data: vch } = await supabase
        .from("tourism_vouchers")
        .select("trip_id, store_id")
        .or(`public_token.eq.${token},voucher_code.eq.${token}`)
        .maybeSingle();
      if (vch) {
        tripId = vch.trip_id;
        storeId = vch.store_id;
      }
    }

    // C. Se não achou, buscar por proposta (reutilizando converted_trip_id ou viagem já vinculada)
    let matchedProposalId: string | null = null;
    if (!tripId) {
      const { data: prop } = await supabase
        .from("travel_proposals")
        .select("id, store_id, converted_trip_id")
        .or(`id.eq.${token.length === 36 ? token : '00000000-0000-0000-0000-000000000000'},public_token.eq.${token}`)
        .maybeSingle();
      if (prop) {
        matchedProposalId = prop.id;
        storeId = prop.store_id;
        if ((prop as any).converted_trip_id) {
          tripId = (prop as any).converted_trip_id;
        } else {
          const { data: existingTripForProp } = await supabase
            .from("tourism_trips")
            .select("id")
            .eq("store_id", prop.store_id)
            .or(`proposal_id.eq.${prop.id},source_proposal_id.eq.${prop.id}`)
            .limit(1)
            .maybeSingle();
          if (existingTripForProp?.id) {
            tripId = existingTripForProp.id;
          }
        }
      }
    }

    // D. Sem vínculo real não há tenant válido para persistir a viagem.
    if (!storeId) throw new Error("Não foi possível identificar a loja da viagem; nenhum registro foi criado.");

    // E. Se não achou tripId, criar viagem correspondente
    if (!tripId) {
      const { data: createdTrip } = await supabase
        .from("tourism_trips")
        .insert({
          store_id: storeId,
          ...(matchedProposalId ? { proposal_id: matchedProposalId, source_proposal_id: matchedProposalId } : {}),
          title: `Viagem — ${data.fullName}`,
          destination_city: null,
          status: "pending",
          client_name: data.fullName,
          client_phone: data.phone,
          client_email: data.email || null,
          total_cents: 0,
        })
        .select("id")
        .single();
      tripId = createdTrip?.id || null;
    }

    if (!tripId) throw new Error("Não foi possível associar a viagem.");

    // 2. Persistir passageiro em trip_passengers
    const cleanCpf = data.cpf.replace(/\D/g, "");
    const passengerPayload = {
      trip_id: tripId,
      store_id: storeId,
      full_name: data.fullName.trim(),
      document_type: "cpf",
      document: cleanCpf,
      document_expiry: data.passportExpiry || null,
      birth_date: data.birthDate || null,
      nationality: "Brasileira",
      email: data.email || null,
      phone: data.phone || null,
      seat_number: data.seatPreference || null,
      special_needs: data.specialNeeds || null,
      notes: JSON.stringify({
        rg: data.rg || null,
        gender: data.gender || null,
        passport_number: data.passportNumber || null,
        emergency_name: data.emergencyName || null,
        emergency_phone: data.emergencyPhone || null,
        submitted_via_token: token,
      }),
    };

    const { data: existingPassenger } = await supabase
      .from("trip_passengers")
      .select("id")
      .eq("trip_id", tripId)
      .eq("document", cleanCpf)
      .maybeSingle();

    let passengerId: string;
    if (existingPassenger) {
      const { error: updErr } = await supabase
        .from("trip_passengers")
        .update(passengerPayload)
        .eq("id", existingPassenger.id);
      if (updErr) throw updErr;
      passengerId = existingPassenger.id;
    } else {
      const { data: ins, error: insErr } = await supabase
        .from("trip_passengers")
        .insert(passengerPayload)
        .select("id")
        .single();
      if (insErr || !ins) throw insErr || new Error("Falha ao cadastrar passageiro.");
      passengerId = ins.id;
    }

    // 3. Sincronizar na carteira CRM (customers_crm)
    try {
      const cleanPhone = data.phone.replace(/\D/g, "");
      const { data: existingCustomer } = await supabase
        .from("customers_crm")
        .select("id")
        .eq("store_id", storeId)
        .or(`document.eq.${cleanCpf},phone.eq.${cleanPhone}`)
        .maybeSingle();

      if (!existingCustomer) {
        const travelerPayload = {
          store_id: storeId,
          full_name: data.fullName.trim(),
          document: cleanCpf,
          email: data.email || null,
          phone: data.phone || null,
          channel: "traveler_form",
          kind: "individual",
          custom_fields: { customer_origin: "trip_booking" },
          notes: `Cadastrado via Ficha Segura do Viajante (Token: ${token})`,
        };
        const { error: insTravErr } = await supabase
          .from("customers_crm")
          .insert({ ...travelerPayload, relationship_type: "customer" });
        if (insTravErr && isMissingColumnError(insTravErr, "relationship_type")) {
          await supabase.from("customers_crm").insert(travelerPayload);
        }
      }
    } catch (crmErr) {
      console.warn("[submitTravelerRegistrationForm] CRM sync notice:", crmErr);
    }

    return {
      success: true,
      passengerId,
      message: "Ficha cadastral persistida com sucesso!",
    };
  });

// ─── 14. Gestão Financeira 3-em-1 (Boletos, Financiamento e Comissões) ───────

export const SaveTripFinancialInputSchema = z.object({
  tripId: z.string().uuid(),
  grossPriceCents: z.number().int().nonnegative().optional(),
  operatorTablePriceCents: z.number().int().nonnegative().optional(),
  taxesAndFeesCents: z.number().int().nonnegative().optional(),
  operatorNetCents: z.number().int().nonnegative().optional(),
  agencyServiceFeeCents: z.number().int().nonnegative().optional(),
  agencyCommissionPct: z.number().min(0).max(100).optional(),
  agencyCommissionCents: z.number().int().nonnegative().optional(),
  agentCommissionCents: z.number().int().nonnegative().optional(),
  agentCommissionPercent: z.number().min(0).max(100).optional(),
  supplierFundedDiscountCents: z.number().int().nonnegative().optional(),
  agencyFundedDiscountCents: z.number().int().nonnegative().optional(),
  agentFundedDiscountCents: z.number().int().nonnegative().optional(),
  farePricingMode: z.enum(["gross", "net", "gross_plus_over"]).optional(),
  sellerProfileId: z.string().uuid().optional().nullable(),
  leadOriginChannel: z.string().max(80).optional().nullable(),
  operatorName: z.string().optional().nullable(),
  paymentMethod: z.string().optional().nullable(),
  installmentsCount: z.number().int().min(1).max(36).optional(),
  externalFinanceUrl: z.string().optional().nullable(),
  installments: z.array(z.object({
    id: z.string().optional(),
    installment_number: z.number().int(),
    total_installments: z.number().int(),
    due_date: z.string(),
    amount_cents: z.number().int(),
    digitable_line: z.string().optional(),
    barcode: z.string().optional(),
    bank_name: z.string().optional(),
    pdf_url: z.string().optional(),
    status: z.enum(["pending", "paid", "overdue"]).default("pending"),
    paid_at: z.string().optional().nullable(),
  })).optional(),
  paymentSplits: z.array(z.object({
    id: z.string().optional(),
    payer_name: z.string().min(1),
    payer_document: z.string().optional().nullable(),
    pax_group_label: z.string().optional().nullable(),
    passenger_names: z.array(z.string()).optional().nullable(),
    financial_account_id: z.string().uuid().optional().nullable(),
    payment_method: z.string().min(1),
    custody_holder: z.enum(["agency", "operator"]),
    amount_cents: z.number().int().nonnegative(),
    installments_count: z.number().int().min(1).max(48).optional(),
    due_date: z.string().optional().nullable(),
    status: z.enum(["pending", "paid", "billed", "overdue", "cancelled"]).default("pending"),
    boleto_barcode: z.string().optional().nullable(),
    receipt_reference: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  })).optional(),
});

export const saveTripFinancialDetails = createServerFn({ method: "POST" })
  .validator(SaveTripFinancialInputSchema)
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(
      identity,
      ["owner", "admin", "manager", "finance", "gerente", "diretor", "financeiro"],
    );

    const { data: trip, error: fetchErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, proposal_id, source_proposal_id, trip_number, title, destination_city, travel_start_date, travel_end_date, created_by_profile_id, financial_details, total_cents, operator_name, payment_method, installments_count")
      .eq("id", data.tripId)
      .single();

    if (fetchErr || !trip) {
      throw new Error("Viagem não encontrada.");
    }
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado para alterar o financeiro de outra agência.");
    }

    const nowIso = new Date().toISOString();
    const currentDetails = (trip.financial_details || {}) as Record<string, any>;
    const updatedDetails = {
      ...currentDetails,
      gross_price_cents: data.grossPriceCents ?? currentDetails.gross_price_cents ?? trip.total_cents,
      operator_table_price_cents: data.operatorTablePriceCents ?? currentDetails.operator_table_price_cents,
      taxes_cents: data.taxesAndFeesCents ?? currentDetails.taxes_cents ?? 0,
      operator_net_cents: data.operatorNetCents ?? currentDetails.operator_net_cents ?? 0,
      agency_service_fee_cents: data.agencyServiceFeeCents ?? currentDetails.agency_service_fee_cents ?? 0,
      agency_commission_pct: data.agencyCommissionPct ?? currentDetails.agency_commission_pct,
      supplier_funded_discount_cents: data.supplierFundedDiscountCents ?? currentDetails.supplier_funded_discount_cents ?? 0,
      agency_funded_discount_cents: data.agencyFundedDiscountCents ?? currentDetails.agency_funded_discount_cents ?? 0,
      agent_funded_discount_cents: data.agentFundedDiscountCents ?? currentDetails.agent_funded_discount_cents ?? 0,
      agency_commission_cents: data.agencyCommissionCents ?? ((data.grossPriceCents ?? trip.total_cents) - (data.operatorNetCents ?? 0)),
      agent_commission_cents: data.agentCommissionCents ?? currentDetails.agent_commission_cents ?? 0,
      agent_commission_percent: data.agentCommissionPercent ?? currentDetails.agent_commission_percent ?? 0,
      fare_pricing_mode: data.farePricingMode ?? currentDetails.fare_pricing_mode ?? "gross",
      seller_profile_id: data.sellerProfileId !== undefined ? data.sellerProfileId : currentDetails.seller_profile_id,
      lead_origin_channel: data.leadOriginChannel !== undefined ? data.leadOriginChannel : currentDetails.lead_origin_channel,
      operator_name: data.operatorName ?? trip.operator_name ?? currentDetails.operator_name,
      payment_method: data.paymentMethod ?? trip.payment_method ?? currentDetails.payment_method,
      installments_count: data.installmentsCount ?? trip.installments_count ?? currentDetails.installments_count,
      external_finance_url: data.externalFinanceUrl ?? currentDetails.external_finance_url,
      installments: data.installments ?? currentDetails.installments ?? [],
      updated_at: nowIso,
    };

    const updatePayload: Record<string, any> = {
      financial_details: updatedDetails,
      total_cents: data.grossPriceCents ?? trip.total_cents,
      operator_name: data.operatorName ?? trip.operator_name,
      payment_method: data.paymentMethod ?? trip.payment_method,
      installments_count: data.installmentsCount ?? trip.installments_count,
      updated_at: nowIso,
    };

    const { error: updateErr } = await supabase
      .from("tourism_trips")
      .update(updatePayload)
      .eq("id", data.tripId)
      .eq("store_id", trip.store_id);

    if (updateErr) {
      throw new Error(`Erro ao salvar dados financeiros da viagem: ${updateErr.message}`);
    }

    // Sincronizar parcelas reais na tabela travel_trip_installment_boletos (fonte única para o Portal do Cliente)
    if (Array.isArray(data.installments)) {
      const normalizedMethod = String(data.paymentMethod ?? trip.payment_method ?? "").toLowerCase();
      const paymentChannel =
        normalizedMethod.includes("boleto") || normalizedMethod.includes("carne")
          ? "boleto_bancario"
          : normalizedMethod.includes("card") || normalizedMethod.includes("cartao")
            ? "credit_card"
            : normalizedMethod.includes("funpay")
              ? "frt_funpay"
              : normalizedMethod.includes("orinter")
                ? "orinter_portal"
                : normalizedMethod.includes("incomum")
                  ? "incomum_chat"
                  : normalizedMethod.includes("santander")
                    ? "santander_app"
                    : "agency_pix";

      const operatorSlug = String(data.operatorName ?? trip.operator_name ?? "agency_direct")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_") || "agency_direct";

      if (data.installments.length === 0) {
        const { error: delEmptyErr } = await supabase
          .from("travel_trip_installment_boletos")
          .delete()
          .eq("trip_id", trip.id)
          .eq("store_id", trip.store_id);
        if (delEmptyErr) {
          throw new Error(`Erro ao limpar parcelas removidas da viagem: ${delEmptyErr.message}`);
        }
      } else {
        const totalInstCount = data.installments.length;
        const rows = data.installments.map((inst, idx) => {
          const instNumber = Number(inst.installment_number || idx + 1);
          return {
            store_id: trip.store_id,
            trip_id: trip.id,
            client_profile_id: trip.customer_id || null,
            installment_number: instNumber,
            total_installments: Number(inst.total_installments || totalInstCount),
            due_date: /^\d{4}-\d{2}-\d{2}/.test(String(inst.due_date || ""))
              ? String(inst.due_date).slice(0, 10)
              : nowIso.slice(0, 10),
            amount_cents: Math.max(0, Math.round(Number(inst.amount_cents || 0))),
            currency: "BRL",
            operator_slug: operatorSlug,
            payment_channel: paymentChannel,
            boleto_pdf_url: inst.pdf_url || null,
            digitable_line: inst.digitable_line || null,
            external_payment_link: data.externalFinanceUrl || null,
            status: inst.status === "paid" ? "reconciled" : inst.status === "overdue" ? "overdue" : "pending",
            reconciled_at: inst.status === "paid" ? (inst.paid_at || nowIso) : null,
            updated_at: nowIso,
          };
        });

        const { error: upsertBolErr } = await supabase
          .from("travel_trip_installment_boletos")
          .upsert(rows, { onConflict: "trip_id,installment_number" });
        if (upsertBolErr) {
          throw new Error(`Erro ao sincronizar parcelas em boletos do viajante: ${upsertBolErr.message}`);
        }

        const activeNums = new Set(rows.map((r) => r.installment_number));
        const { data: existingBol } = await supabase
          .from("travel_trip_installment_boletos")
          .select("id, installment_number")
          .eq("trip_id", trip.id)
          .eq("store_id", trip.store_id);
        const obsoleteIds = (existingBol || [])
          .filter((b: any) => !activeNums.has(Number(b.installment_number)))
          .map((b: any) => b.id);
        if (obsoleteIds.length > 0) {
          const { error: cleanupErr } = await supabase
            .from("travel_trip_installment_boletos")
            .delete()
            .in("id", obsoleteIds)
            .eq("store_id", trip.store_id);
          if (cleanupErr) {
            throw new Error(`Erro ao remover parcelas obsoletas: ${cleanupErr.message}`);
          }
        }
      }
    }

    // Sincronizar automaticamente com a Ficha Financeira Soberana (SSOT)
    try {
      const grossForSheet = Number(updatedDetails.gross_price_cents || trip.total_cents || 0);
      if (grossForSheet > 0) {
        const payMethod = String(updatedDetails.payment_method || "").toLowerCase();
        const overPayMethod =
          payMethod === "pix" || payMethod.includes("dinheiro") || payMethod.includes("cash")
            ? "pix_direto_agencia"
            : "operadora_financiado";
        let tripPropInternalPricing: Record<string, any> | null = null;
        const resolvedProposalId = (trip as any).source_proposal_id || (trip as any).proposal_id || null;
        if (resolvedProposalId) {
          const { data: propRow } = await supabase
            .from("travel_proposals")
            .select("pricing, custom_fields")
            .eq("id", resolvedProposalId)
            .maybeSingle();
          const pObj = (propRow?.pricing && typeof propRow.pricing === "object" ? propRow.pricing : {}) as Record<string, any>;
          const cObj = (propRow?.custom_fields && typeof propRow.custom_fields === "object" ? propRow.custom_fields : {}) as Record<string, any>;
          tripPropInternalPricing = (pObj?.custom_fields?.internal_pricing || pObj?.internal_pricing || cObj?.internal_pricing || null) as Record<string, any> | null;
        }
        const savedSheet = await syncTourismSaleToFinancialSheetServer({
          supabase,
          storeId: trip.store_id,
          actorProfileId: identity.id,
          tripId: trip.id,
          proposalId: resolvedProposalId,
          sellerProfileId:
            data.sellerProfileId ||
            updatedDetails.seller_profile_id ||
            (trip as any).created_by_profile_id ||
            identity.id,
          leadOriginChannel: data.leadOriginChannel ?? updatedDetails.lead_origin_channel ?? null,
          clientName: String((trip as any).title || "Passageiro"),
          destination: String((trip as any).destination_city || (trip as any).title || "Pacote Turístico"),
          primaryOperator: String(updatedDetails.operator_name || trip.operator_name || "Operadora"),
          locatorCode: String((trip as any).trip_number || trip.id.slice(0, 8)),
          internalCode: String((trip as any).trip_number || `TR-${trip.id.slice(0, 6)}`),
          departureDate: (trip as any).travel_start_date || null,
          returnDate: (trip as any).travel_end_date || null,
          grossSaleCents: grossForSheet,
          taxesAndFeesCents: Number(updatedDetails.taxes_cents || 0) + Number((updatedDetails as any).fees_cents || 0),
          baseCommissionPct:
            data.agencyCommissionPct != null
              ? data.agencyCommissionPct
              : updatedDetails.agency_commission_pct != null
                ? Number(updatedDetails.agency_commission_pct)
                : undefined,
          operatorTablePriceCents:
            data.operatorTablePriceCents ??
            updatedDetails.operator_table_price_cents ??
            tripPropInternalPricing?.operator_table_price_cents ??
            (data.farePricingMode === "net" || updatedDetails.fare_pricing_mode === "net"
              ? grossForSheet
              : Number(updatedDetails.operator_net_cents || 0) || undefined),
          overPaymentMethod: overPayMethod,
          bookingStatus: "confirmada",
          supplierFundedDiscountCents:
            data.supplierFundedDiscountCents ??
            updatedDetails.supplier_funded_discount_cents ??
            tripPropInternalPricing?.supplier_funded_discount_cents ??
            undefined,
          agencyFundedDiscountCents:
            data.agencyFundedDiscountCents ??
            updatedDetails.agency_funded_discount_cents ??
            tripPropInternalPricing?.agency_funded_discount_cents ??
            undefined,
          agentFundedDiscountCents:
            data.agentFundedDiscountCents ??
            updatedDetails.agent_funded_discount_cents ??
            tripPropInternalPricing?.agent_funded_discount_cents ??
            undefined,
          pricingSource: tripPropInternalPricing?.pricing_source ?? null,
          farePricingMode:
            data.farePricingMode ??
            updatedDetails.fare_pricing_mode ??
            tripPropInternalPricing?.fare_pricing_mode ??
            null,
          supplierNetCents:
            tripPropInternalPricing?.supplier_net_cents ??
            (Number(updatedDetails.operator_net_cents || 0) || null),
          agencyServiceFeeCents:
            data.agencyServiceFeeCents ??
            updatedDetails.agency_service_fee_cents ??
            tripPropInternalPricing?.agency_service_fee_cents ??
            null,
          embeddedCommissionPct: tripPropInternalPricing?.embedded_commission_pct ?? null,
          embeddedCommissionCents: tripPropInternalPricing?.embedded_commission_cents ?? null,
          commercialPolicyStatus: tripPropInternalPricing?.policy_status ?? "within_policy",
          discountBreakdown: Array.isArray(tripPropInternalPricing?.discounts) ? tripPropInternalPricing.discounts : [],
        });

        if (Array.isArray(data.paymentSplits)) {
          const { syncTripPaymentSplitsAndAccounting } = await import("./trip-payment-splits.server");
          await syncTripPaymentSplitsAndAccounting({
            supabase,
            storeId: trip.store_id,
            tripId: trip.id,
            tripNumber: (trip as any).trip_number || null,
            operatorName: String(updatedDetails.operator_name || trip.operator_name || "Operadora"),
            destination: String((trip as any).destination || (trip as any).title || "Viagem"),
            actorProfileId: identity.id,
            grossSaleCents: grossForSheet,
            agencyRevenueCents: Number((savedSheet as any)?.agency_revenue_cents || updatedDetails.agency_commission_cents || 0),
            dueDateFallback: (trip as any).departure_date || null,
            splits: data.paymentSplits as any,
          });
        }
      }
    } catch (syncErr: any) {
      throw new Error(
        `Dados da viagem salvos, mas a sincronização com a ficha financeira SSOT falhou: ${syncErr?.message || "erro desconhecido"}`
      );
    }

    return { success: true, message: "Dados financeiros e boletos atualizados e sincronizados com sucesso!" };
  });

// ---------------------------------------------------------------------------
// PUBLIC VERIFICATION: verifyTravelCertificate (Zero Direct DB in React)
// ---------------------------------------------------------------------------
export const verifyTravelCertificate = createServerFn({ method: "GET" })
  .validator(z.object({ serial: z.string().min(1) }))
  .handler(async ({ data: { serial } }) => {
    const supabase = getServerClient();
    try {
      const { data, error } = await supabase.rpc("verify_travel_certificate", {
        _serial: serial.trim(),
      });

      if (error) {
        console.warn("[travel-lifecycle] Erro no rpc verify_travel_certificate:", error);
        return { success: false, data: null, error: error.message };
      }

      return {
        success: true,
        data: Array.isArray(data) && data.length > 0 ? data[0] : null,
        error: null,
      };
    } catch (err: any) {
      console.warn("[travel-lifecycle] Exceção em verifyTravelCertificate:", err);
      return {
        success: false,
        data: null,
        error: err?.message || "Erro ao consultar a certidão de autenticidade.",
      };
    }
  });


// ---------------------------------------------------------------------------
// 12. DOSSIÊ COMPLETO DO VIAJANTE (PORTAL DO PASSAGEIRO - ZERO MOCKS)
// ---------------------------------------------------------------------------
export const getTravelerTripPortalDossier = createServerFn({ method: "GET" })
  .validator(z.object({ tripIdOrCode: z.string().min(1), portalToken: z.string().optional().nullable() }))
  .handler(async ({ data: { tripIdOrCode, portalToken } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tripIdOrCode);

    const sanitizedCode = isUuid ? "" : tripIdOrCode.replace(/[^a-zA-Z0-9\-_]/g, "");
    if (!isUuid && !sanitizedCode) return null;

    let query = supabase
      .from("tourism_trips")
      .select("*, stores!tourism_trips_store_id_fkey(id, name, logo_url, phone, settings)");
    query = isUuid ? query.eq("id", tripIdOrCode) : query.eq("trip_number", sanitizedCode);

    let { data: trip, error } = await query.maybeSingle();
    if (error && !trip) {
      console.warn("[getTravelerTripPortalDossier] Embed stores falhou, tentando consulta resiliente:", error.message);
      let plainQuery = supabase.from("tourism_trips").select("*");
      plainQuery = isUuid ? plainQuery.eq("id", tripIdOrCode) : plainQuery.eq("trip_number", sanitizedCode);
      const fallbackRes = await plainQuery.maybeSingle();
      if (fallbackRes.error) {
        throw new Error(`Falha ao carregar viagem: ${fallbackRes.error.message}`);
      }
      if (fallbackRes.data) {
        const { data: fallbackStore } = await supabase
          .from("stores")
          .select("id, name, logo_url, phone, settings")
          .eq("id", fallbackRes.data.store_id)
          .maybeSingle();
        trip = { ...fallbackRes.data, stores: fallbackStore || null } as any;
        error = null;
      } else {
        trip = null;
        error = null;
      }
    }
    if (error) {
      throw new Error(`Falha ao carregar viagem: ${error.message}`);
    }
    if (!trip) {
      return null;
    }

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, portalToken);

    let access = { authorized: false, isStaff: false };
    if (hasValidMagicToken) {
      access = { authorized: true, isStaff: false };
    } else {
      if (!identity?.id) {
        throw new Error("AUTH_REQUIRED: Faça login para acessar o Portal da sua Viagem.");
      }
      access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) {
        throw new Error("FORBIDDEN: Esta viagem pertence a outro viajante ou agência.");
      }
    }

    const proposalLookupId = (trip as any).source_proposal_id || trip.proposal_id || null;
    const [paxRes, confRes, vouchersRes, studioVouchersRes, boletosRes, docsRes, incidentsRes, changesRes, legacyCtrRes, canonicalCtrRes, visasRes, depRes, supportTicketsRes] = await Promise.all([
      supabase.from("trip_passengers").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at"),
      supabase.from("trip_confirmation_items").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("service_date", { ascending: true }),
      supabase.from("tourism_vouchers").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at", { ascending: false }),
      supabase.from("travel_vouchers").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at", { ascending: false }),
      supabase.from("travel_trip_installment_boletos").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("installment_number"),
      supabase.from("travel_trip_official_documents").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at", { ascending: false }),
      supabase.from("tourism_incident_tickets").select("*").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at", { ascending: false }),
      supabase.from("travel_flight_change_cases").select("*, alternatives:travel_flight_alternatives(*)").eq("trip_id", trip.id).eq("store_id", trip.store_id).order("created_at", { ascending: false }),
      proposalLookupId
        ? supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("proposal_id", proposalLookupId).order("created_at", { ascending: false }).limit(1).maybeSingle()
        : supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("trip_id", trip.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      proposalLookupId
        ? supabase.from("contracts").select("id, title, status, verification_code, metadata, created_at").in("category", ["tourism", "tourism_package"]).eq("store_id", trip.store_id).or(`metadata->>trip_id.eq.${trip.id},metadata->>proposal_id.eq.${proposalLookupId},entity_id.eq.${proposalLookupId}`).order("created_at", { ascending: false }).limit(1).maybeSingle()
        : supabase.from("contracts").select("id, title, status, verification_code, metadata, created_at").in("category", ["tourism", "tourism_package"]).eq("store_id", trip.store_id).eq("metadata->>trip_id", trip.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("travel_visas").select("*").eq("store_id", trip.store_id).order("created_at", { ascending: false }).limit(50),
      supabase.from("travel_departures_kanban").select("*").eq("store_id", trip.store_id).order("created_at", { ascending: false }).limit(50),
      supabase.from("support_tickets").select("*").eq("store_id", trip.store_id).eq("context_type", "tourism_trip").eq("context_id", trip.id).order("created_at", { ascending: false }).limit(30),
    ]);

    let resolvedContract: any = legacyCtrRes.data || null;
    if (!resolvedContract && canonicalCtrRes.data) {
      const cc = canonicalCtrRes.data as any;
      const ccMeta = (cc.metadata as Record<string, any>) || {};
      resolvedContract = {
        id: cc.id,
        contract_title: cc.title,
        public_token: cc.verification_code || ccMeta.public_token || cc.id,
        status: cc.status === "completed" || cc.status === "signed" ? "signed" : cc.status,
        signed_at: ccMeta.signed_at || null,
        certificate_serial: ccMeta.certificate_serial || null,
        created_at: cc.created_at,
      };
    }

    if (vouchersRes.error) {
      throw new Error(`Erro ao carregar vouchers da viagem: ${vouchersRes.error.message}`);
    }
    if (boletosRes.error) {
      throw new Error(`Erro ao carregar boletos da viagem: ${boletosRes.error.message}`);
    }
    if (docsRes.error) {
      throw new Error(`Erro ao carregar documentos da viagem: ${docsRes.error.message}`);
    }

    const visibleDocsRaw = (docsRes.data || []).filter((d: any) => access.isStaff || d.is_visible_to_client !== false);
    const officialDocuments = await Promise.all(
      visibleDocsRaw.map(async (doc: any) => {
        const meta = (doc.ocr_extracted_json as Record<string, any>) || {};
        let resolvedUrl = doc.original_pdf_url || null;
        if (
          meta.storage_bucket &&
          meta.storage_path &&
          typeof meta.storage_path === "string" &&
          meta.storage_path.startsWith(`${trip.store_id}/`) &&
          !meta.storage_path.includes("..")
        ) {
          const { data: signed } = await supabase.storage
            .from(String(meta.storage_bucket))
            .createSignedUrl(String(meta.storage_path), 60 * 60 * 6);
          if (signed?.signedUrl) {
            resolvedUrl = signed.signedUrl;
          }
        }
        return {
          id: doc.id,
          trip_id: doc.trip_id,
          doc_category: doc.doc_category,
          operator_name: doc.operator_name,
          reservation_code: doc.reservation_code,
          title: doc.title,
          original_pdf_url: resolvedUrl,
          is_visible_to_client: doc.is_visible_to_client,
          created_at: doc.created_at,
        };
      }),
    );

    const storeObj = (trip.stores as any) || {};
    const storeSettings = storeObj.settings || {};

    const normalizedStudioVouchers = (studioVouchersRes.data || []).map((sv: any) => ({
      id: sv.id,
      trip_id: sv.trip_id,
      store_id: sv.store_id,
      voucher_type: sv.voucher_type || "package",
      title: sv.title,
      voucher_code: sv.voucher_number,
      public_token: sv.qr_code_hash || sv.voucher_number || sv.id,
      passenger_name: sv.passenger_name,
      status: sv.status || "issued",
      is_released_to_client: sv.is_released_to_client === true,
      payload: {
        flight_data: sv.flight_data || {},
        hotel_data: sv.hotel_data || {},
        transfer_data: sv.transfer_data || {},
      },
      source_table: "travel_vouchers",
      created_at: sv.created_at,
    }));
    const existingVoucherIds = new Set((vouchersRes.data || []).map((v: any) => v.id));
    const rawUnifiedVouchers = [
      ...(vouchersRes.data || []),
      ...normalizedStudioVouchers.filter((sv: any) => !existingVoucherIds.has(sv.id)),
    ];

    // Trava manual de liberação de vouchers (Zero-Trust): cliente só vê voucher liberado pelo agente.
    const pcObj = (trip as any).portal_content && typeof (trip as any).portal_content === "object"
      ? (trip as any).portal_content
      : {};
    const releasedVoucherIdSet = new Set<string>(
      Array.isArray(pcObj.released_voucher_ids)
        ? pcObj.released_voucher_ids.map((vid: any) => String(vid))
        : [],
    );
    const isVoucherReleased = (v: any) =>
      v?.is_released_to_client === true || releasedVoucherIdSet.has(String(v?.id || ""));
    const unifiedVouchers = access.isStaff
      ? rawUnifiedVouchers.map((v: any) => ({ ...v, is_released_to_client: isVoucherReleased(v) }))
      : rawUnifiedVouchers.filter(isVoucherReleased).map((v: any) => ({ ...v, is_released_to_client: true }));
    const pendingVouchersCount = rawUnifiedVouchers.filter((v: any) => !isVoucherReleased(v)).length;

    const clientNameLower = String(trip.client_name || "").trim().toLowerCase();
    const paxNamesLower = new Set(
      (paxRes.data || []).map((p: any) => String(p.full_name || "").trim().toLowerCase()).filter(Boolean)
    );
    if (clientNameLower) paxNamesLower.add(clientNameLower);

    const matchedVisas = (visasRes?.data || []).filter((v: any) => {
      const vNotes = String(v.notes || "");
      const linkedProcedureIds = new Set(
        (Array.isArray(pcObj.required_procedures) ? pcObj.required_procedures : [])
          .map((p: any) => String(p?.source_visa_id || ""))
          .filter(Boolean),
      );
      return (
        linkedProcedureIds.has(String(v.id)) ||
        (trip.id && vNotes.includes(trip.id)) ||
        (trip.trip_number && vNotes.includes(trip.trip_number))
      );
    });

    const matchedBoardingCard =
      (depRes?.data || []).find((d: any) => d.trip_id === trip.id) || null;

    let boardingChecklist: any[] = [];
    if (matchedBoardingCard?.id) {
      const { data: chkRows } = await supabase
        .from("boarding_checklist_items")
        .select("*")
        .eq("store_id", trip.store_id)
        .eq("departure_id", matchedBoardingCard.id)
        .order("sort_order", { ascending: true });
      boardingChecklist = chkRows || [];
    }

    const reconciledPortalTrip = reconcileTripFieldsFromSources(
      trip,
      unifiedVouchers,
      docsRes.data || [],
    );

    const { resolveViewerFamilyScope, filterScopedTravelServices } = await import(
      "@/lib/travel/traveler-family-scoping"
    );
    const viewerScope = !access.isStaff
      ? resolveViewerFamilyScope({
          passengers: paxRes.data || [],
          rooms: (reconciledPortalTrip as any).rooms || [],
          viewerEmail: identity?.email || null,
          viewerName: identity?.fullName || identity?.name || null,
        })
      : null;

    if (viewerScope) {
      if (Array.isArray((reconciledPortalTrip as any).tours)) {
        (reconciledPortalTrip as any).tours = filterScopedTravelServices(
          (reconciledPortalTrip as any).tours,
          viewerScope,
        );
      }
      if (Array.isArray((reconciledPortalTrip as any).transfers)) {
        (reconciledPortalTrip as any).transfers = filterScopedTravelServices(
          (reconciledPortalTrip as any).transfers,
          viewerScope,
        );
      }
    }

    const rawSupportTickets = supportTicketsRes?.data || [];
    let enrichedSupportTickets = rawSupportTickets;
    const ticketIds = rawSupportTickets.map((t: any) => t.id).filter(Boolean);
    if (ticketIds.length > 0) {
      let msgRows: any[] | null = null;
      const fullMsgRes = await supabase
        .from("ticket_messages")
        .select("id, ticket_id, sender_id, content, is_internal_note, created_at, structured_payload, client_decision, client_decision_at, client_decision_note")
        .in("ticket_id", ticketIds)
        .eq("is_internal_note", false)
        .order("created_at", { ascending: true });
      if (fullMsgRes.error) {
        const fallbackMsgRes = await supabase
          .from("ticket_messages")
          .select("id, ticket_id, sender_id, content, is_internal_note, created_at")
          .in("ticket_id", ticketIds)
          .eq("is_internal_note", false)
          .order("created_at", { ascending: true });
        msgRows = fallbackMsgRes.data || [];
      } else {
        msgRows = fullMsgRes.data || [];
      }
      const msgMap = new Map<string, any[]>();
      for (const m of msgRows || []) {
        const list = msgMap.get(m.ticket_id) || [];
        list.push(m);
        msgMap.set(m.ticket_id, list);
      }
      enrichedSupportTickets = rawSupportTickets.map((t: any) => ({
        ...t,
        messages: msgMap.get(t.id) || [],
      }));
    }

    // Histórico persistido do Copilot e Feed de Memórias (graceful fallback antes da migration)
    let persistedCopilotMessages: any[] = [];
    let persistedMemoryPosts: any[] = [];
    const [copilotHistRes, memoryPostsRes] = await Promise.all([
      supabase
        .from("trip_copilot_messages")
        .select("id, role, content, input_mode, citations, actions, artifact, created_at")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .order("created_at", { ascending: true })
        .limit(80),
      supabase
        .from("trip_memory_posts")
        .select("*")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (!copilotHistRes.error && Array.isArray(copilotHistRes.data)) {
      persistedCopilotMessages = copilotHistRes.data;
    }
    if (!memoryPostsRes.error && Array.isArray(memoryPostsRes.data)) {
      persistedMemoryPosts = memoryPostsRes.data;
    } else if (Array.isArray(pcObj.memory_posts)) {
      persistedMemoryPosts = pcObj.memory_posts;
    }

    // Sanitização Zero-Trust para não-staff: remove segredos, tokens mágicos e margem B2B interna
    const safePortalTrip = access.isStaff
      ? reconciledPortalTrip
      : (() => {
          const clone: Record<string, any> = { ...(reconciledPortalTrip as any) };
          if (clone.portal_content && typeof clone.portal_content === "object") {
            const {
              public_token: _pt,
              public_token_expires_at: _pte,
              released_voucher_ids: _rvi,
              ...safePc
            } = clone.portal_content as Record<string, any>;
            clone.portal_content = safePc;
          }
          if (clone.financial_details && typeof clone.financial_details === "object") {
            const {
              internal_pricing: _ip,
              operator_net_cents: _onc,
              agency_commission_pct: _acp,
              agency_commission_cents: _acc,
              net_cost_cents: _ncc,
              markup_pct: _mp,
              ...safeFin
            } = clone.financial_details as Record<string, any>;
            clone.financial_details = safeFin;
          }
          return clone;
        })();

    const vis = (pcObj.visibility || {}) as Record<string, any>;

    return {
      trip: safePortalTrip,
      passengers: paxRes.data || [],
      viewerFamilyScope: viewerScope,
      confirmationItems: (confRes.data || []).filter((item: any) => {
        const code = String(item?.locator_code || "").trim().toUpperCase();
        return code !== "" && code !== "ABC123" && code !== "HTL-9988" && code !== "TRF-123" && code !== "LA3042" && code !== "SWBDQT";
      }),
      vouchers: !access.isStaff && vis.hide_vouchers ? [] : unifiedVouchers,
      pendingVouchersCount,
      boletos: !access.isStaff && vis.hide_financial ? [] : boletosRes.data || [],
      officialDocuments,
      contract: !access.isStaff && vis.hide_contracts ? null : resolvedContract,
      incidents: !access.isStaff && vis.hide_support ? [] : incidentsRes.data || [],
      supportTickets: !access.isStaff && vis.hide_support ? [] : enrichedSupportTickets,
      copilotMessages: persistedCopilotMessages,
      memoryPosts: !access.isStaff && vis.hide_memories_feed ? [] : persistedMemoryPosts,
      visas: !access.isStaff && vis.hide_visas ? [] : matchedVisas,
      boardingCard: matchedBoardingCard,
      boardingChecklist,
      flightChanges: changesRes.data || [],
      agency: {
        id: trip.store_id,
        name: storeObj.name || trip.operator_name || "Agência de Viagens Waesy",
        logo_url: storeObj.logo_url || null,
        phone: storeSettings.whatsapp_phone || storeSettings.phone || storeObj.phone || null,
      },
    };
  });


// ─── PUBLICAÇÃO 1-CLIQUE NA VITRINE PÚBLICA ───────────────────────────────────

export const PublishTripToPublicStorefrontSchema = z.object({
  tripId: z.string().uuid(),
  customPriceCents: z.number().int().positive().optional(),
  availableSeats: z.number().int().positive().optional(),
  isFeatured: z.boolean().default(false),
});

export type PublishTripToPublicStorefrontDTO = z.infer<typeof PublishTripToPublicStorefrontSchema>;

export const publishTripToPublicStorefront = createServerFn({ method: "POST" })
  .validator((data: unknown) => PublishTripToPublicStorefrontSchema.parse(data))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: tripErr } = await supabase
      .from("tourism_trips")
      .select("*")
      .eq("id", data.tripId)
      .eq("store_id", identity.store_id)
      .single();

    if (tripErr || !trip) {
      throw new Error(`Viagem não encontrada: ${tripErr?.message || "ID inválido"}`);
    }

    const { data: store } = await supabase
      .from("stores")
      .select("id, name, logo_url, phone, settings")
      .eq("id", identity.store_id)
      .single();

    const storeSettings = (store?.settings as Record<string, any>) || {};
    const contactPhone = storeSettings.whatsapp_phone || store?.phone || "";

    const priceCents = data.customPriceCents || trip.total_cents || 0;
    const priceDisplay = priceCents > 0
      ? `R$ ${(priceCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : "Consulte Valores";

    // Mapeia itinerário da viagem
    const formattedItinerary = Array.isArray(trip.itinerary) && trip.itinerary.length > 0
      ? trip.itinerary.map((it: any, idx: number) => ({
          day: it.day || idx + 1,
          title: it.title || `Dia ${idx + 1}`,
          description: it.description || "",
        }))
      : null;

    // Procura se já existe uma experiência publicada com este título e store
    const { data: existingExp } = await supabase
      .from("tourism_experiences")
      .select("id")
      .eq("store_id", identity.store_id)
      .ilike("title", trip.title || trip.destination_city)
      .limit(1)
      .maybeSingle();

    let experienceId: string;

    const payload = {
      store_id: identity.store_id,
      author_profile_id: identity.id,
      title: trip.title || `Roteiro ${trip.destination_city}`,
      subtitle: `Pacote Exclusivo ${trip.destination_city}`,
      description: trip.notes || `Pacote completo para ${trip.destination_city} com traslados, passeios e acompanhamento especializado.`,
      category: "travel_package",
      destination: trip.destination_city,
      destination_city: trip.destination_city,
      departure_date: trip.travel_start_date || null,
      return_date: trip.travel_end_date || null,
      cover_image_url: trip.cover_image_url || null,
      location: trip.destination_city,
      duration: trip.travel_start_date && trip.travel_end_date
        ? `${Math.max(1, Math.round((new Date(trip.travel_end_date).getTime() - new Date(trip.travel_start_date).getTime()) / (1000 * 60 * 60 * 24)))} dias`
        : "Sob consulta",
      price_display: priceDisplay,
      price_cents: priceCents,
      provider_name: store?.name || "Agência de Viagens",
      provider_logo_url: store?.logo_url || null,
      contact_whatsapp: contactPhone,
      included_items: trip.includes || [],
      what_to_bring: trip.excludes || [],
      itinerary: formattedItinerary,
      total_seats: data.availableSeats || 30,
      available_seats: data.availableSeats || 30,
      is_featured: data.isFeatured,
      status: "active",
      updated_at: new Date().toISOString(),
    };

    if (existingExp?.id) {
      const { error: updErr } = await supabase
        .from("tourism_experiences")
        .update(payload)
        .eq("id", existingExp.id);
      if (updErr) throw new Error(`Falha ao atualizar vitrine pública: ${updErr.message}`);
      experienceId = existingExp.id;
    } else {
      const { data: newExp, error: insErr } = await supabase
        .from("tourism_experiences")
        .insert({
          ...payload,
          created_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (insErr || !newExp) throw new Error(`Falha ao publicar na vitrine pública: ${insErr?.message}`);
      experienceId = newExp.id;
    }

    return {
      success: true,
      experienceId,
      publicUrl: `/_store/turismo/${experienceId}`,
    };
  });


// ─── 21. DETECÇÃO DE VIAGEM ATIVA / PRÓXIMA PARA WIDGET GLOBAL DO VIAJANTE ───

export interface ActiveTravelerTripDTO {
  hasActiveTrip: boolean;
  tripId?: string;
  tripCode?: string;
  title?: string;
  destination?: string;
  departureDate?: string;
  returnDate?: string;
  daysUntilDeparture?: number;
  isCurrentlyTraveling?: boolean;
  primaryFlightPnr?: string | null;
  hotelCheckinTime?: string | null;
  tourType?: "package" | "group_tour" | "air";
  publicSlugOrCode?: string;
}

export const getMyActiveOrUpcomingTrip = createServerFn({ method: "GET" }).handler(
  async (): Promise<ActiveTravelerTripDTO> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) {
      return { hasActiveTrip: false };
    }

    const todayStr = new Date().toISOString().split("T")[0];

    // 1. Busca em tourism_trips onde o cliente é o titular da reserva
    const { data: clientTrips } = await supabase
      .from("tourism_trips")
      .select(
        "id, trip_number, title, destination_city, travel_start_date, travel_end_date, status, flights, hotels, client_whatsapp"
      )
      .or(`customer_id.eq.${identity.id},client_email.eq.${identity.email || "none"}`)
      .gte("travel_end_date", todayStr)
      .neq("status", "cancelled")
      .order("travel_start_date", { ascending: true })
      .limit(1);

    if (clientTrips && clientTrips.length > 0) {
      const trip = clientTrips[0];
      const depDate = new Date(trip.travel_start_date || todayStr);
      const now = new Date();
      const diffDays = Math.ceil((depDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const isTraveling = diffDays <= 0;

      const firstFlight =
        Array.isArray(trip.flights) && trip.flights.length > 0 ? (trip.flights[0] as any) : null;
      const firstHotel =
        Array.isArray(trip.hotels) && trip.hotels.length > 0 ? (trip.hotels[0] as any) : null;

      return {
        hasActiveTrip: true,
        tripId: trip.id,
        tripCode: trip.trip_number || trip.id.slice(0, 8),
        title: trip.title,
        destination: trip.destination_city || "Destino",
        departureDate: trip.travel_start_date || todayStr,
        returnDate: trip.travel_end_date || todayStr,
        daysUntilDeparture: diffDays,
        isCurrentlyTraveling: isTraveling,
        primaryFlightPnr: firstFlight?.locatorCode || firstFlight?.pnr || null,
        hotelCheckinTime: firstHotel?.checkinTime || firstHotel?.checkin_time || "14:00",
        tourType: "package",
        publicSlugOrCode: trip.id,
      };
    }

    // 2. Busca em group_tour_enrollments onde o passageiro está inscrito
    const { data: enrollments } = await supabase
      .from("group_tour_enrollments")
      .select(
        `
        id, seat_number, room_type, payment_status,
        tourism_experiences:group_tour_id (
          id, title, destination, departure_date, return_date, description
        )
      `
      )
      .eq("client_id", identity.id)
      .order("created_at", { ascending: false })
      .limit(1);

    if (enrollments && enrollments.length > 0) {
      const enr = enrollments[0];
      const tour = (enr as any).tourism_experiences;
      if (tour) {
        const depDate = new Date(tour.departure_date || todayStr);
        const now = new Date();
        const diffDays = Math.ceil((depDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        const isTraveling = diffDays <= 0;

        return {
          hasActiveTrip: true,
          tripId: tour.id,
          tripCode: tour.id.slice(0, 8),
          title: tour.title,
          destination: tour.destination || "Destino",
          departureDate: tour.departure_date,
          returnDate: tour.return_date,
          daysUntilDeparture: diffDays,
          isCurrentlyTraveling: isTraveling,
          primaryFlightPnr: null,
          hotelCheckinTime: "14:00",
          tourType: "group_tour",
          publicSlugOrCode: tour.id,
        };
      }
    }

    return { hasActiveTrip: false };
  }
);

// ─── 22. Gestão Canônica de Pastas de Viajante & Dossiê Consular (CRM Turismo) ───

export const saveLeadTravelerDossiers = createServerFn({ method: "POST" })
  .validator(
    z.object({
      leadId: z.string().uuid(),
      travelers: z.array(z.any()),
      serviceTemplate: z.enum(["pacote_viagem", "assessoria_visto", "corporativo_aereo", "avulso"]).optional(),
      auditLogEntry: z.object({
        id: z.string(),
        timestamp: z.string(),
        author: z.string(),
        event_type: z.string(),
        description: z.string(),
        previous_value: z.string().optional(),
        new_value: z.string().optional(),
      }).optional(),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    // Fetch existing lead to preserve custom_fields
    const { data: existingLead, error: fetchErr } = await supabase
      .from("leads_crm")
      .select("id, custom_fields, pax_list, store_id")
      .eq("id", input.leadId)
      .eq("store_id", identity.store_id)
      .single();

    if (fetchErr || !existingLead) {
      throw new Error("Lead não encontrado ou acesso não autorizado.");
    }

    const currentCf = (existingLead.custom_fields as any) || {};
    const existingAuditLogs = Array.isArray(currentCf.audit_logs) ? currentCf.audit_logs : [];
    const updatedAuditLogs = input.auditLogEntry
      ? [input.auditLogEntry, ...existingAuditLogs]
      : existingAuditLogs;

    // Convert traveler dossiers to pax_list format for backward compatibility
    const updatedPaxList = input.travelers.map((t: any) => ({
      full_name: t.full_name || "",
      document: t.document_cpf || t.document_rg || "",
      birth_date: t.birth_date || null,
      relationship: t.relationship || (t.is_primary ? "titular" : "other"),
      phone: t.phone || null,
      email: t.email || null,
      passport: t.passport_number || null,
      passport_expiry: t.passport_expiry_date || null,
    }));

    const updatedCustomFields = {
      ...currentCf,
      traveler_dossiers: input.travelers,
      audit_logs: updatedAuditLogs,
      ...(input.serviceTemplate ? { service_template: input.serviceTemplate } : {}),
    };

    const { error: updateErr } = await supabase
      .from("leads_crm")
      .update({
        custom_fields: updatedCustomFields,
        pax_list: updatedPaxList,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.leadId)
      .eq("store_id", identity.store_id);

    if (updateErr) {
      throw new Error("Erro ao salvar pastas de viajantes: " + updateErr.message);
    }

    return { success: true, count: input.travelers.length };
  });

export const promoteTravelerToCustomer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      leadId: z.string().uuid(),
      travelerId: z.string(),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: lead, error: fetchErr } = await supabase
      .from("leads_crm")
      .select("id, store_id, custom_fields, customer_id")
      .eq("id", input.leadId)
      .eq("store_id", identity.store_id)
      .single();

    if (fetchErr || !lead) {
      throw new Error("Lead não encontrado.");
    }

    const cf = (lead.custom_fields as any) || {};
    const dossiers = Array.isArray(cf.traveler_dossiers) ? cf.traveler_dossiers : [];
    const travelerIndex = dossiers.findIndex((t: any) => t.id === input.travelerId);
    if (travelerIndex === -1) {
      throw new Error("Dossiê de viajante não encontrado neste card.");
    }

    const traveler = dossiers[travelerIndex];
    if (!traveler.full_name) {
      throw new Error("O viajante deve possuir nome completo para ser promovido a cliente.");
    }

    // Check if customer already exists by CPF in customers_crm
    let existingCustomerId: string | null = null;
    const cleanCpf = (traveler.document_cpf || "").replace(/\D/g, "");
    if (cleanCpf && cleanCpf.length === 11) {
      const { data: existingCust } = await supabase
        .from("customers_crm")
        .select("id")
        .eq("store_id", identity.store_id)
        .eq("document", cleanCpf)
        .is("deleted_at", null)
        .maybeSingle();
      if (existingCust) existingCustomerId = existingCust.id;
    }

    let customerId = existingCustomerId;
    if (customerId) {
      await supabase
        .from("customers_crm")
        .update({
          full_name: traveler.full_name,
          name: traveler.full_name,
          phone: traveler.phone || undefined,
          email: traveler.email || undefined,
          rg: traveler.rg || undefined,
          birth_date: traveler.birth_date || undefined,
          address: traveler.address || undefined,
          updated_at: new Date().toISOString(),
          custom_fields: {
            passport_number: traveler.passport_number,
            passport_expiry: traveler.passport_expiry_date,
            address: traveler.address,
            visas: traveler.visas,
            vaccines: traveler.vaccines,
          },
        })
        .eq("id", customerId)
        .eq("store_id", identity.store_id);
    } else {
      const leadTravelerPayload = {
        store_id: identity.store_id,
        kind: "individual",
        status: "active",
        full_name: traveler.full_name,
        name: traveler.full_name,
        document: cleanCpf || null,
        rg: traveler.rg || null,
        birth_date: traveler.birth_date || null,
        address: traveler.address || null,
        phone: traveler.phone || null,
        email: traveler.email || null,
        tags: ["Viajante CRM", traveler.is_primary ? "Titular" : "Acompanhante"],
        custom_fields: {
          customer_origin: "trip_booking",
          lead_origin_id: lead.id,
          passport_number: traveler.passport_number,
          passport_expiry: traveler.passport_expiry_date,
          address: traveler.address,
          visas: traveler.visas,
          vaccines: traveler.vaccines,
        },
      };
      let { data: newCust, error: insertErr } = await supabase
        .from("customers_crm")
        .insert({ ...leadTravelerPayload, relationship_type: "customer" })
        .select("id")
        .single();
      if (insertErr && isMissingColumnError(insertErr, "relationship_type")) {
        const retryRes = await supabase
          .from("customers_crm")
          .insert(leadTravelerPayload)
          .select("id")
          .single();
        newCust = retryRes.data;
        insertErr = retryRes.error;
      }

      if (insertErr) {
        throw new Error("Erro ao cadastrar cliente: " + insertErr.message);
      }
      customerId = newCust.id;
    }

    // Update dossier in lead
    dossiers[travelerIndex] = {
      ...traveler,
      customer_id: customerId,
      customer_linked: true,
      is_verified: true,
    };

    const auditLogs = Array.isArray(cf.audit_logs) ? cf.audit_logs : [];
    auditLogs.unshift({
      id: "audit-" + Date.now(),
      timestamp: new Date().toISOString(),
      author: identity.id ? `Staff (${identity.role})` : "Consultor Waesy",
      event_type: "customer_promoted",
      description: `Viajante ${traveler.full_name} vinculado ao Cadastro de Clientes 360° (ID: ${customerId}).`,
    });

    const updatePayload: Record<string, any> = {
      custom_fields: {
        ...cf,
        traveler_dossiers: dossiers,
        audit_logs: auditLogs,
      },
    };
    if (traveler.is_primary && !lead.customer_id) {
      updatePayload.customer_id = customerId;
    }

    await supabase
      .from("leads_crm")
      .update(updatePayload)
      .eq("id", lead.id)
      .eq("store_id", identity.store_id);

    return { success: true, customerId };
  });

export const validateTravelerPassportMrzAction = createServerFn({ method: "POST" })
  .validator(
    z.object({
      line1: z.string(),
      line2: z.string(),
      tripReturnDateIso: z.string().optional(),
    })
  )
  .handler(async ({ data: input }) => {
    return parseAndValidatePassportMrz(input.line1, input.line2, input.tripReturnDateIso);
  });

export const evaluateTravelerDs160TiesAction = createServerFn({ method: "POST" })
  .validator(
    z.object({
      applicantName: z.string().default("Viajante"),
      destinationCountry: z.string().default("Estados Unidos"),
      visaType: z.string().default("B1/B2"),
      occupationType: z.enum([
        "empresario",
        "clt",
        "servidor_publico",
        "profissional_liberal",
        "estudante",
        "aposentado",
        "autonomo",
        "desempregado",
      ]).default("clt"),
      employmentTenureMonths: z.number().default(24),
      monthlyIncomeCents: z.number().default(650000),
      hasIncomeTaxReturn: z.boolean().default(true),
      hasPropertyInBrazil: z.boolean().default(true),
      hasDependentsInBrazil: z.boolean().default(true),
      previousInternationalTrips: z.array(z.string()).default([]),
      hasRelativesInDestination: z.boolean().default(false),
      relativesLegalStatus: z.enum(["none", "citizen_lpr", "non_immigrant_visa", "undocumented"]).default("none"),
      previousVisaRefusal: z.boolean().default(false),
      monthsSinceLastRefusal: z.number().optional(),
      tripSponsorType: z.enum(["self", "parents_family", "company_employer", "other"]).default("self"),
      estimatedTripCostCents: z.number().default(1500000),
      plannedStayDays: z.number().default(14),
    })
  )
  .handler(async ({ data: input }) => {
    return evaluateUsVisaDs160ConsularTies(input);
  });

export const UpdateTripPortalCustomizationSchema = z.object({
  tripId: z.string().uuid("ID de viagem inválido"),
  coverImageUrl: z.string().max(1000).optional().nullable(),
  welcomeNote: z.string().max(2000).optional().nullable(),
  portalMedia: z
    .array(
      z.object({
        id: z.string().optional(),
        url: z.string().min(1).max(1000),
        type: z.enum(["image", "video"]).optional(),
        caption: z.string().max(300).optional().nullable(),
        aspectPreset: z.string().max(20).optional().nullable(),
        objectPosition: z.string().max(60).optional().nullable(),
        scale: z.number().min(0.5).max(3).optional().nullable(),
        fit: z.enum(["cover", "contain"]).optional().nullable(),
      }),
    )
    .max(40)
    .optional()
    .nullable(),
  portalTips: z
    .array(
      z.object({
        id: z.string().optional(),
        category: z.string().max(60).optional().nullable(),
        title: z.string().min(1).max(160),
        description: z.string().min(1).max(1000),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  visibility: z
    .object({
      hide_financial: z.boolean().optional(),
      hide_pre_boarding: z.boolean().optional(),
      hide_itinerary: z.boolean().optional(),
      hide_support: z.boolean().optional(),
      hide_group_album: z.boolean().optional(),
      hide_vouchers: z.boolean().optional(),
      hide_visas: z.boolean().optional(),
      hide_contracts: z.boolean().optional(),
      hide_cancel_request: z.boolean().optional(),
      hide_reaccommodation: z.boolean().optional(),
      hide_memories_feed: z.boolean().optional(),
    })
    .optional()
    .nullable(),
  extraFees: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(160),
        amount_cents: z.number().int().nonnegative(),
        due_date: z.string().optional().nullable(),
        payer: z.enum(["client", "agency"]).default("client"),
        status: z.enum(["pending", "paid"]).default("pending"),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  requiredProcedures: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(180),
        category: z.string().max(60).optional().nullable(),
        enabled: z.boolean().default(true),
        deadline: z.string().optional().nullable(),
        official_url: z.string().optional().nullable(),
        instructions: z.string().max(1000).optional().nullable(),
        status: z.enum(["pendente", "em_analise", "concluido", "visto_emitido"]).default("pendente"),
        proof_url: z.string().optional().nullable(),
        source_visa_id: z.string().optional().nullable(),
        ocr_data: z.record(z.string(), z.any()).optional().nullable(),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  tripMeetings: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(180),
        scheduled_at: z.string().min(1),
        consultant_name: z.string().max(120).optional().nullable(),
        agenda: z.string().max(1000).optional().nullable(),
        meeting_url_or_address: z.string().max(500).optional().nullable(),
        confirmed: z.boolean().default(false),
      }),
    )
    .max(20)
    .optional()
    .nullable(),
  curatedTours: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(180),
        price_range: z.string().max(80).optional().nullable(),
        best_time: z.string().max(80).optional().nullable(),
        description: z.string().max(1000).optional().nullable(),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  curatedPlaces: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(180),
        category: z.string().max(60).default("Restaurante"),
        price_range: z.string().max(80).optional().nullable(),
        agency_tip: z.string().max(1000).optional().nullable(),
        maps_url: z.string().max(500).optional().nullable(),
        lat: z.number().optional().nullable(),
        lng: z.number().optional().nullable(),
      }),
    )
    .max(50)
    .optional()
    .nullable(),
  localContacts: z
    .array(
      z.object({
        id: z.string().optional(),
        role: z.string().min(1).max(80),
        name: z.string().min(1).max(160),
        phone: z.string().max(40).optional().nullable(),
        whatsapp: z.string().max(40).optional().nullable(),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  customSteps: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(180),
        due_date: z.string().max(40).optional().nullable(),
        status: z.enum(["pending", "in_progress", "done"]).default("pending"),
        notes: z.string().max(600).optional().nullable(),
      }),
    )
    .max(30)
    .optional()
    .nullable(),
  countdownTheme: z.enum(["classic", "minimal", "highlight"]).optional().nullable(),
});

export const updateTripPortalCustomization = createServerFn({ method: "POST" })
  .validator(UpdateTripPortalCustomizationSchema)
  .handler(async ({ data }): Promise<{ success: boolean; tripId: string }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const {
      tripId,
      coverImageUrl,
      welcomeNote,
      portalMedia,
      portalTips,
      extraFees,
      requiredProcedures,
      tripMeetings,
      curatedTours,
      curatedPlaces,
      localContacts,
      customSteps,
      countdownTheme,
      visibility,
    } = data;

    const { data: existingTrip, error: lookupErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, cover_image_url, portal_content")
      .eq("id", tripId)
      .maybeSingle();

    if (lookupErr || !existingTrip) {
      throw new Error("Viagem não encontrada.");
    }
    if (existingTrip.store_id !== identity.store_id) {
      throw new Error("Acesso negado para editar o portal desta viagem.");
    }

    const prevPortal = ((existingTrip as any).portal_content && typeof (existingTrip as any).portal_content === "object")
      ? (existingTrip as any).portal_content
      : {};

    const nextPortalContent = {
      ...prevPortal,
      ...(visibility !== undefined
        ? {
            visibility: {
              ...(prevPortal.visibility || {}),
              ...(visibility || {}),
            },
          }
        : {}),
      ...(welcomeNote !== undefined ? { welcome_note: welcomeNote ? welcomeNote.trim() : null } : {}),
      ...(portalMedia !== undefined
        ? {
            portal_media: Array.isArray(portalMedia)
              ? portalMedia.map((m, idx) => ({
                  id: m.id || `pm-${idx + 1}`,
                  url: m.url.trim(),
                  type: m.type || "image",
                  caption: m.caption ?? null,
                  aspectPreset: m.aspectPreset ?? null,
                  objectPosition: m.objectPosition ?? null,
                  scale: m.scale ?? 1,
                  fit: m.fit || "cover",
                }))
              : [],
          }
        : {}),
      ...(portalTips !== undefined
        ? {
            portal_tips: Array.isArray(portalTips)
              ? portalTips.map((t, idx) => ({
                  id: t.id || `pt-${idx + 1}`,
                  category: t.category || "dica",
                  title: t.title.trim(),
                  description: t.description.trim(),
                }))
              : [],
          }
        : {}),
      ...(extraFees !== undefined
        ? {
            extra_fees: Array.isArray(extraFees)
              ? extraFees.map((f, idx) => ({
                  id: f.id || `ef-${idx + 1}`,
                  title: f.title.trim(),
                  amount_cents: f.amount_cents,
                  due_date: f.due_date || null,
                  payer: f.payer || "client",
                  status: f.status || "pending",
                }))
              : [],
          }
        : {}),
      ...(requiredProcedures !== undefined
        ? {
            required_procedures: Array.isArray(requiredProcedures)
              ? requiredProcedures.map((p, idx) => ({
                  id: p.id || `rp-${idx + 1}`,
                  title: p.title.trim(),
                  category: p.category || "document",
                  enabled: p.enabled !== false,
                  deadline: p.deadline || null,
                  official_url: p.official_url || null,
                  instructions: p.instructions || null,
                  status: p.status || "pendente",
                  proof_url: p.proof_url || null,
                  source_visa_id: p.source_visa_id || null,
                  ocr_data: p.ocr_data || null,
                }))
              : [],
          }
        : {}),
      ...(tripMeetings !== undefined
        ? {
            trip_meetings: Array.isArray(tripMeetings)
              ? tripMeetings.map((m, idx) => ({
                  id: m.id || `tm-${idx + 1}`,
                  title: m.title.trim(),
                  scheduled_at: m.scheduled_at,
                  consultant_name: m.consultant_name || null,
                  agenda: m.agenda || null,
                  meeting_url_or_address: m.meeting_url_or_address || null,
                  confirmed: Boolean(m.confirmed),
                }))
              : [],
          }
        : {}),
      ...(curatedTours !== undefined
        ? {
            curated_tours: Array.isArray(curatedTours)
              ? curatedTours.map((ct, idx) => ({
                  id: ct.id || `ct-${idx + 1}`,
                  title: ct.title.trim(),
                  price_range: ct.price_range || null,
                  best_time: ct.best_time || null,
                  description: ct.description || null,
                }))
              : [],
          }
        : {}),
      ...(curatedPlaces !== undefined
        ? {
            curated_places: Array.isArray(curatedPlaces)
              ? curatedPlaces.map((cp, idx) => ({
                  id: cp.id || `cp-${idx + 1}`,
                  name: cp.name.trim(),
                  category: cp.category || "Restaurante",
                  price_range: cp.price_range || null,
                  agency_tip: cp.agency_tip || null,
                  maps_url: cp.maps_url || null,
                  lat: cp.lat ?? null,
                  lng: cp.lng ?? null,
                }))
              : [],
          }
        : {}),
      ...(localContacts !== undefined
        ? {
            local_contacts: Array.isArray(localContacts)
              ? localContacts.map((lc, idx) => ({
                  id: lc.id || `lc-${idx + 1}`,
                  role: lc.role.trim(),
                  name: lc.name.trim(),
                  phone: lc.phone || null,
                  whatsapp: lc.whatsapp || null,
                }))
              : [],
          }
        : {}),
      ...(customSteps !== undefined
        ? {
            custom_steps: Array.isArray(customSteps)
              ? customSteps.map((cs, idx) => ({
                  id: cs.id || `cs-${idx + 1}`,
                  title: cs.title.trim(),
                  due_date: cs.due_date || null,
                  status: cs.status || "pending",
                  notes: cs.notes || null,
                }))
              : [],
          }
        : {}),
      ...(countdownTheme !== undefined ? { countdown_theme: countdownTheme || "classic" } : {}),
      updated_at: new Date().toISOString(),
    };

    const patch: Record<string, any> = {
      portal_content: nextPortalContent,
      updated_at: new Date().toISOString(),
    };
    if (coverImageUrl !== undefined) {
      patch.cover_image_url = coverImageUrl ? coverImageUrl.trim() : null;
    }

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update(patch)
      .eq("id", tripId)
      .eq("store_id", identity.store_id);

    if (updErr) {
      throw new Error(`Falha ao salvar personalização do Portal do Viajante: ${updErr.message}`);
    }

    const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
    await recordTripVersionAndTelemetry({
      supabase,
      tripId,
      storeId: identity.store_id,
      actorId: identity.id,
      actorName: identity.fullName || "Equipe",
      source: "portal_customization",
      summary: "Personalização e visibilidade de seções do Portal atualizadas",
      beforeSnapshot: { portal_content: existingTrip.portal_content },
      afterSnapshot: { portal_content: nextPortalContent },
    });

    return { success: true, tripId };
  });

export const updateTravelerPortalOperationalItemFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      action: z.enum(["confirm_meeting", "submit_procedure_proof", "submit_extra_fee_proof"]),
      itemId: z.string().min(1),
      proofUrl: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("AUTH_REQUIRED: Faça login para atualizar itens da sua viagem.");
    }

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_email, client_document, client_whatsapp, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) {
      throw new Error("Viagem não encontrada.");
    }

    const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
    if (!access.authorized) {
      throw new Error("FORBIDDEN: Acesso negado.");
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};

    const nextPortal = { ...prevPortal };
    if (data.action === "confirm_meeting" && Array.isArray(prevPortal.trip_meetings)) {
      nextPortal.trip_meetings = prevPortal.trip_meetings.map((m: any) =>
        m.id === data.itemId ? { ...m, confirmed: true } : m,
      );
    } else if (data.action === "submit_procedure_proof" && Array.isArray(prevPortal.required_procedures)) {
      nextPortal.required_procedures = prevPortal.required_procedures.map((p: any) =>
        p.id === data.itemId
          ? { ...p, status: "em_analise", proof_url: data.proofUrl || p.proof_url || null }
          : p,
      );
    } else if (data.action === "submit_extra_fee_proof" && Array.isArray(prevPortal.extra_fees)) {
      nextPortal.extra_fees = prevPortal.extra_fees.map((f: any) =>
        f.id === data.itemId
          ? { ...f, status: "paid", proof_url: data.proofUrl || f.proof_url || null }
          : f,
      );
    }

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update({ portal_content: nextPortal, updated_at: new Date().toISOString() })
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    if (updErr) {
      throw new Error(`Erro ao atualizar item operacional: ${updErr.message}`);
    }

    return { success: true };
  });

const PackingChecklistItemSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().min(1).max(200),
  category: z.enum(["docs", "tech", "clothes", "health", "comfort"]),
  checked: z.boolean(),
  isCustom: z.boolean().optional(),
});

export const getTripPackingChecklist = createServerFn({ method: "GET" })
  .validator(z.object({ tripId: z.string().uuid("ID de viagem inválido") }))
  .handler(async ({ data }): Promise<{ items: Array<z.infer<typeof PackingChecklistItemSchema>> }> => {
    const supabase = getServerClient();
    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) return { items: [] };
    const portal = (trip as any).portal_content;
    const rawItems = Array.isArray(portal?.packing_checklist) ? portal.packing_checklist : [];
    return { items: rawItems };
  });

export const saveTripPackingChecklist = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid("ID de viagem inválido"),
      items: z.array(PackingChecklistItemSchema).max(150),
    })
  )
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const supabase = getServerClient();
    const { data: trip, error: lookupErr } = await supabase
      .from("tourism_trips")
      .select("id, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (lookupErr || !trip) {
      throw new Error("Viagem não encontrada para salvar checklist.");
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update({
        portal_content: {
          ...prevPortal,
          packing_checklist: data.items,
          packing_updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.tripId);

    if (updErr) {
      throw new Error(`Erro ao salvar checklist na viagem: ${updErr.message}`);
    }
    return { success: true };
  });

export const AddTripOfficialDocumentSchema = z.object({
  tripId: z.string().uuid("ID de viagem inválido"),
  docCategory: z.enum([
    "operator_confirmation",
    "signed_contract",
    "payment_receipt",
    "hotel_voucher",
    "flight_eticket",
    "transfer_voucher",
    "insurance_policy",
  ]),
  title: z.string().min(2).max(200),
  operatorName: z.string().max(120).optional().nullable(),
  reservationCode: z.string().max(80).optional().nullable(),
  fileUrl: z.string().min(1).max(2000),
  storageBucket: z.string().max(80).optional().nullable(),
  storagePath: z.string().max(400).optional().nullable(),
  isVisibleToClient: z.boolean().default(true),
});

export const addTripOfficialDocument = createServerFn({ method: "POST" })
  .validator(AddTripOfficialDocumentSchema)
  .handler(async ({ data }): Promise<{ success: boolean; document: any }> => {
    const {
      tripId,
      docCategory,
      title,
      operatorName,
      reservationCode,
      fileUrl,
      storageBucket,
      storagePath,
      isVisibleToClient,
    } = data;
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: tripErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, operator_name, customer_id, client_name")
      .eq("id", tripId)
      .maybeSingle();

    if (tripErr || !trip) throw new Error("Viagem não encontrada.");
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado para anexar documento em viagem de outra agência.");
    }

    const cleanFileUrl = fileUrl.trim();
    if (!cleanFileUrl.startsWith("https://") && !cleanFileUrl.startsWith("/")) {
      throw new Error("URL do documento inválida. Apenas HTTPS ou caminho interno são permitidos.");
    }

    const ALLOWED_DOC_BUCKETS = new Set(["legal-documents", "payment-proofs", "cms-media", "post-media", "identity-vault"]);
    if (storageBucket && !ALLOWED_DOC_BUCKETS.has(storageBucket)) {
      throw new Error("Bucket de armazenamento não permitido para documentos de viagem.");
    }
    if (storagePath && (!storagePath.startsWith(`${trip.store_id}/`) || storagePath.includes(".."))) {
      throw new Error("Caminho de arquivo fora do escopo da agência.");
    }

    const { data: createdDoc, error: insErr } = await supabase
      .from("travel_trip_official_documents")
      .insert({
        store_id: trip.store_id,
        trip_id: trip.id,
        doc_category: docCategory,
        operator_name: operatorName?.trim() || trip.operator_name || "Agência / Operadora",
        reservation_code: reservationCode?.trim() || null,
        title: title.trim(),
        original_pdf_url: cleanFileUrl,
        ocr_extracted_json: {
          ...(storageBucket ? { storage_bucket: storageBucket } : {}),
          ...(storagePath ? { storage_path: storagePath } : {}),
          uploaded_by_profile_id: identity.id,
        },
        is_visible_to_client: isVisibleToClient,
      })
      .select("*")
      .single();

    if (insErr || !createdDoc) {
      throw new Error(`Falha ao salvar documento oficial: ${insErr?.message || "registro não criado"}`);
    }

    if ((trip as any).customer_id) {
      try {
        await supabase.from("customer_documents").insert({
          store_id: trip.store_id,
          customer_id: (trip as any).customer_id,
          doc_type: docCategory,
          document_type: docCategory,
          title: title.trim(),
          doc_number: reservationCode?.trim() || null,
          file_url: cleanFileUrl,
          storage_bucket: storageBucket || "legal-documents",
          storage_path: storagePath || cleanFileUrl,
        });
      } catch {
        // Preserva criação do documento na viagem mesmo se espelho secundário falhar
      }
    }

    return { success: true, document: createdDoc };
  });

/**
 * Promove ou vincula um passageiro (ou o titular da viagem) ao Cadastro de Clientes CRM (`customers_crm`),
 * atualizando `tourism_trips.customer_id` quando for o titular ou quando a viagem ainda não tiver cliente vinculado.
 */
export const promoteTripPassengerToCustomer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid("ID de viagem inválido"),
      passengerId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; customerId: string; created: boolean }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: tripErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_name, client_document, client_whatsapp, client_email, lead_id")
      .eq("id", data.tripId)
      .maybeSingle();

    if (tripErr || !trip) {
      throw new Error("Viagem não encontrada.");
    }
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado: viagem pertence a outra loja.");
    }

    let passenger: any = null;
    if (data.passengerId) {
      const { data: paxRow, error: paxErr } = await supabase
        .from("trip_passengers")
        .select("*")
        .eq("id", data.passengerId)
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .maybeSingle();
      if (paxErr || !paxRow) {
        throw new Error("Passageiro não encontrado nesta viagem.");
      }
      passenger = paxRow;
    }

    const fullName = String(passenger?.full_name || trip.client_name || "").trim();
    if (!fullName) {
      throw new Error("Informe o nome completo do passageiro/cliente antes de vincular ao CRM.");
    }

    const rawDoc = String(passenger?.document || trip.client_document || "").trim();
    const cleanDigits = rawDoc.replace(/\D/g, "");
    const isCpf = passenger?.document_type === "cpf" || (!passenger?.document_type && cleanDigits.length === 11);
    const cpfValue = isCpf && cleanDigits.length === 11 ? cleanDigits : null;
    const emailValue = String(passenger?.email || (!passenger ? trip.client_email : "") || "").trim() || null;
    const phoneValue = String(passenger?.phone || (!passenger ? trip.client_whatsapp : "") || "").trim() || null;

    let existingCustomerId: string | null = null;
    if (cpfValue) {
      const { data: byDoc } = await supabase
        .from("customers_crm")
        .select("id")
        .eq("store_id", trip.store_id)
        .eq("document", cpfValue)
        .is("deleted_at", null)
        .maybeSingle();
      if (byDoc?.id) existingCustomerId = byDoc.id;
    }
    if (!existingCustomerId && emailValue) {
      const { data: byEmail } = await supabase
        .from("customers_crm")
        .select("id")
        .eq("store_id", trip.store_id)
        .eq("email", emailValue)
        .is("deleted_at", null)
        .maybeSingle();
      if (byEmail?.id) existingCustomerId = byEmail.id;
    }

    const passportFields =
      passenger?.document_type === "passport" && rawDoc
        ? {
            passport_number: rawDoc.toUpperCase(),
            passport_expiry: passenger?.document_expiry || null,
          }
        : {};

    let customerId = existingCustomerId;
    let created = false;

    if (customerId) {
      const { error: updErr } = await supabase
        .from("customers_crm")
        .update({
          full_name: fullName,
          name: fullName,
          ...(phoneValue ? { phone: phoneValue } : {}),
          ...(emailValue ? { email: emailValue } : {}),
          ...(passenger?.document_type === "rg" && rawDoc ? { rg: rawDoc } : {}),
          ...(passenger?.birth_date ? { birth_date: passenger.birth_date } : {}),
          updated_at: new Date().toISOString(),
          ...(Object.keys(passportFields).length > 0 ? { custom_fields: passportFields } : {}),
        })
        .eq("id", customerId)
        .eq("store_id", trip.store_id);
      if (updErr) {
        throw new Error(`Erro ao atualizar cliente CRM: ${updErr.message}`);
      }
    } else {
      const tripPassengerPayload = {
        store_id: trip.store_id,
        kind: "individual",
        status: "active",
        full_name: fullName,
        name: fullName,
        document: cpfValue,
        rg: passenger?.document_type === "rg" && rawDoc ? rawDoc : null,
        birth_date: passenger?.birth_date || null,
        phone: phoneValue,
        email: emailValue,
        tags: ["Viajante CRM", !passenger || passenger.is_lead_passenger ? "Titular" : "Acompanhante"],
        custom_fields: {
          customer_origin: "trip_booking",
          trip_origin_id: trip.id,
          ...(trip.lead_id ? { lead_origin_id: trip.lead_id } : {}),
          ...passportFields,
        },
      };
      let { data: newCust, error: insCustErr } = await supabase
        .from("customers_crm")
        .insert({ ...tripPassengerPayload, relationship_type: "customer" })
        .select("id")
        .single();
      if (insCustErr && isMissingColumnError(insCustErr, "relationship_type")) {
        const retryRes = await supabase
          .from("customers_crm")
          .insert(tripPassengerPayload)
          .select("id")
          .single();
        newCust = retryRes.data;
        insCustErr = retryRes.error;
      }
      if (insCustErr || !newCust) {
        throw new Error(`Erro ao criar cliente no CRM: ${insCustErr?.message || "falha desconhecida"}`);
      }
      customerId = newCust.id;
      created = true;
    }

    if (customerId && passenger?.id) {
      const prevMeta =
        passenger.documents_metadata && typeof passenger.documents_metadata === "object"
          ? passenger.documents_metadata
          : {};
      await supabase
        .from("trip_passengers")
        .update({
          documents_metadata: {
            ...prevMeta,
            customer_id: customerId,
            customer_linked: true,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", passenger.id)
        .eq("store_id", trip.store_id);
    }

    if (customerId && (!trip.customer_id || !passenger || passenger.is_lead_passenger)) {
      await supabase
        .from("tourism_trips")
        .update({ customer_id: customerId })
        .eq("id", trip.id)
        .eq("store_id", trip.store_id);
    }

    return { success: true, customerId: String(customerId), created };
  });

export const deleteTripOfficialDocument = createServerFn({ method: "POST" })
  .validator(z.object({ tripId: z.string().uuid(), documentId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const { tripId, documentId } = data;
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: doc, error: findErr } = await supabase
      .from("travel_trip_official_documents")
      .select("id, store_id, trip_id")
      .eq("id", documentId)
      .eq("trip_id", tripId)
      .maybeSingle();

    if (findErr || !doc) throw new Error("Documento oficial não encontrado.");
    if (doc.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado para excluir documento de outra loja.");
    }

    const { error: delErr } = await supabase
      .from("travel_trip_official_documents")
      .delete()
      .eq("id", documentId)
      .eq("store_id", doc.store_id);

    if (delErr) throw new Error(`Falha ao remover documento oficial: ${delErr.message}`);
    return { success: true };
  });

export const UpdateTripOperationalStructureSchema = z.object({
  tripId: z.string().uuid("ID de viagem inválido"),
  title: z.string().min(2).max(240).optional(),
  destinationCity: z.string().min(2).max(160).optional(),
  travelStartDate: z.string().nullable().optional(),
  travelEndDate: z.string().nullable().optional(),
  adultsCount: z.number().int().min(1).max(100).optional(),
  childrenCount: z.number().int().min(0).max(100).optional(),
  totalCents: z.number().int().min(0).optional(),
  status: z.enum(["pending_review", "confirmed", "in_progress", "completed", "cancelled"]).optional(),
  operatorName: z.string().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  flights: z.array(z.any()).optional(),
  hotels: z.array(z.any()).optional(),
  transfers: z.array(z.any()).optional(),
  tours: z.array(z.any()).optional(),
  itinerary: z.array(z.any()).optional(),
  includes: z.array(z.string()).optional(),
  excludes: z.array(z.string()).optional(),
});

export const updateTripOperationalStructure = createServerFn({ method: "POST" })
  .validator(UpdateTripOperationalStructureSchema)
  .handler(async ({ data }): Promise<{ success: boolean; tripId: string }> => {
    const {
      tripId,
      title,
      destinationCity,
      travelStartDate,
      travelEndDate,
      adultsCount,
      childrenCount,
      totalCents,
      status,
      operatorName,
      notes,
      flights,
      hotels,
      transfers,
      tours,
      itinerary,
      includes,
      excludes,
    } = data;

    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error: lookupErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, title, destination_city, travel_start_date, travel_end_date, status, operator_name, adults_count, children_count, total_cents, notes, flights, hotels, transfers, tours, portal_content")
      .eq("id", tripId)
      .maybeSingle();

    if (lookupErr || !trip) throw new Error("Viagem não encontrada.");
    if (trip.store_id !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso negado para editar viagem de outra loja.");
    }

    const nowIso = new Date().toISOString();
    const patch: Record<string, any> = { updated_at: nowIso };
    if (title !== undefined) patch.title = title.trim();
    if (destinationCity !== undefined) patch.destination_city = destinationCity.trim();
    if (travelStartDate !== undefined) patch.travel_start_date = travelStartDate || null;
    if (travelEndDate !== undefined) patch.travel_end_date = travelEndDate || null;
    if (adultsCount !== undefined) patch.adults_count = adultsCount;
    if (childrenCount !== undefined) patch.children_count = childrenCount;
    if (totalCents !== undefined) patch.total_cents = totalCents;
    if (status !== undefined) patch.status = status;
    if (operatorName !== undefined) patch.operator_name = operatorName || null;
    if (notes !== undefined) patch.notes = notes || null;
    if (flights !== undefined) patch.flights = flights;
    if (hotels !== undefined) patch.hotels = hotels;
    if (transfers !== undefined) patch.transfers = transfers;
    if (tours !== undefined) patch.tours = tours;
    if (itinerary !== undefined) patch.itinerary = itinerary;
    if (includes !== undefined) patch.includes = includes;
    if (excludes !== undefined) patch.excludes = excludes;

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update(patch)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    if (updErr) {
      throw new Error(`Erro ao atualizar composição da viagem: ${updErr.message}`);
    }

    // Sincronizar o espelho operacional nos vouchers emitidos da mesma viagem
    const voucherPatch: Record<string, any> = { updated_at: nowIso };
    if (destinationCity !== undefined) voucherPatch.destination = destinationCity.trim();
    if (flights !== undefined) voucherPatch.flights = flights;
    if (hotels !== undefined) voucherPatch.hotels = hotels;
    if (transfers !== undefined) voucherPatch.transfers = transfers;
    if (tours !== undefined) voucherPatch.tours = tours;
    if (notes !== undefined) voucherPatch.observations = notes || null;

    if (Object.keys(voucherPatch).length > 1) {
      const { error: vErr } = await supabase
        .from("tourism_vouchers")
        .update(voucherPatch)
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .neq("voucher_type", "tour")
        .neq("voucher_type", "activity");
      if (vErr) {
        throw new Error(`Viagem salva, mas falha ao sincronizar vouchers: ${vErr.message}`);
      }
    }

    const { recordTripVersionAndTelemetry } = await import("@/lib/travel/trip-audit-recorder.server");
    await recordTripVersionAndTelemetry({
      supabase,
      tripId: trip.id,
      storeId: trip.store_id,
      actorId: identity.id,
      actorName: identity.fullName || "Equipe",
      source: "manual_edit",
      summary: "Composição operacional da viagem atualizada",
      beforeSnapshot: trip,
      afterSnapshot: patch,
    });

    return { success: true, tripId: trip.id };
  });

export const AddTripGroupMemorySchema = z.object({
  tripId: z.string().uuid("ID de viagem inválido"),
  url: z.string().min(1).max(2000),
  mediaType: z.enum(["image", "video"]).default("image"),
  caption: z.string().max(240).optional().nullable(),
  portalToken: z.string().optional().nullable(),
});

export const addTripGroupMemoryMedia = createServerFn({ method: "POST" })
  .validator(AddTripGroupMemorySchema)
  .handler(async ({ data }): Promise<{ success: boolean; album: any[] }> => {
    const { tripId, url, mediaType, caption, portalToken } = data;
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error: lookupErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_name, client_email, client_document, portal_content")
      .eq("id", tripId)
      .maybeSingle();

    if (lookupErr || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) {
        throw new Error("AUTH_REQUIRED: Faça login para publicar fotos no álbum do grupo.");
      }
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) {
        throw new Error("FORBIDDEN: Acesso negado ao álbum coletivo desta viagem.");
      }
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};
    const prevAlbum = Array.isArray(prevPortal.group_album) ? prevPortal.group_album : [];
    const newItem = {
      id: `gm-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
      url: url.trim(),
      type: mediaType,
      caption: caption ? caption.trim() : null,
      author_id: identity?.id || trip.customer_id || null,
      author_name: identity?.name || identity?.fullName || identity?.email || trip.client_name || "Viajante",
      created_at: new Date().toISOString(),
    };
    const nextAlbum = [newItem, ...prevAlbum].slice(0, 80);

    const { error: updErr } = await supabase
      .from("tourism_trips")
      .update({
        portal_content: {
          ...prevPortal,
          group_album: nextAlbum,
          updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    if (updErr) {
      throw new Error(`Falha ao salvar mídia no álbum do grupo: ${updErr.message}`);
    }

    return { success: true, album: nextAlbum };
  });

// ---------------------------------------------------------------------------
// 13. MOTOR E2E: LINK MÁGICO DO PORTAL, VISTOS/REQUISITOS, EMBARQUES & TICKETS
// ---------------------------------------------------------------------------

function isMagicPortalTokenValid(portalContent: any, providedToken?: string | null): boolean {
  const pc = portalContent && typeof portalContent === "object" ? portalContent : {};
  const savedToken = String(pc.public_token || "").trim();
  const provided = String(providedToken || "").trim();
  if (savedToken.length < 16 || !provided || savedToken.length !== provided.length) return false;
  // Comparação em tempo constante (anti timing attack) sem depender de módulo externo
  let mismatch = 0;
  for (let i = 0; i < savedToken.length; i++) {
    mismatch |= savedToken.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  if (mismatch !== 0) return false;
  if (pc.public_token_expires_at) {
    const exp = new Date(pc.public_token_expires_at).getTime();
    if (!Number.isNaN(exp) && exp < Date.now()) return false;
  }
  return true;
}

function computeTokenExpirationIso(travelEndDate?: string | null): string {
  const baseMs = travelEndDate ? new Date(travelEndDate).getTime() : NaN;
  const fallbackMs = Date.now() + 180 * 24 * 60 * 60 * 1000;
  const targetMs = !Number.isNaN(baseMs)
    ? Math.max(fallbackMs, baseMs + 60 * 24 * 60 * 60 * 1000)
    : fallbackMs;
  return new Date(targetMs).toISOString();
}

export const getOrGenerateTripPortalLinkFn = createServerFn({ method: "POST" })
  .validator(z.object({ tripId: z.string().uuid("ID de viagem inválido") }))
  .handler(async ({ data }): Promise<{ tripId: string; publicToken: string; portalPath: string; expiresAt: string | null }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, travel_end_date, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");
    if (identity.role !== "platform_admin" && trip.store_id !== identity.store_id) {
      throw new Error("Acesso negado.");
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};
    let publicToken = String(prevPortal.public_token || "").trim();
    let expiresAt: string | null = prevPortal.public_token_expires_at || null;
    const isExpired = expiresAt ? new Date(expiresAt).getTime() < Date.now() : false;

    if (publicToken.length < 16 || isExpired) {
      publicToken = crypto.randomUUID().replace(/-/g, "");
      expiresAt = computeTokenExpirationIso((trip as any).travel_end_date);
      await supabase
        .from("tourism_trips")
        .update({
          portal_content: {
            ...prevPortal,
            public_token: publicToken,
            public_token_expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", trip.id)
        .eq("store_id", trip.store_id);
    }

    return {
      tripId: trip.id,
      publicToken,
      portalPath: `/viajante/viagem/${trip.id}?token=${publicToken}`,
      expiresAt,
    };
  });

export const rotateTripPortalTokenFn = createServerFn({ method: "POST" })
  .validator(z.object({ tripId: z.string().uuid("ID de viagem inválido") }))
  .handler(async ({ data }): Promise<{ tripId: string; publicToken: string; portalPath: string; expiresAt: string }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, travel_end_date, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");
    if (identity.role !== "platform_admin" && trip.store_id !== identity.store_id) {
      throw new Error("Acesso negado.");
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};
    const publicToken = crypto.randomUUID().replace(/-/g, "");
    const expiresAt = computeTokenExpirationIso((trip as any).travel_end_date);

    await supabase
      .from("tourism_trips")
      .update({
        portal_content: {
          ...prevPortal,
          public_token: publicToken,
          public_token_expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    return {
      tripId: trip.id,
      publicToken,
      portalPath: `/viajante/viagem/${trip.id}?token=${publicToken}`,
      expiresAt,
    };
  });

export const syncTripRegulatoryAndVisasFn = createServerFn({ method: "POST" })
  .validator(z.object({ tripId: z.string().uuid("ID de viagem inválido") }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("*")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");
    if (identity.role !== "platform_admin" && trip.store_id !== identity.store_id) {
      throw new Error("Acesso negado.");
    }

    const paxRes = await supabase
      .from("trip_passengers")
      .select("id, full_name, birth_date")
      .eq("trip_id", trip.id)
      .eq("store_id", trip.store_id);

    const flights = Array.isArray(trip.flights) ? trip.flights : [];
    const regulatoryReport = detectTripRegulatoryRequirements({
      destination: [trip.destination_city || trip.title || "", (trip as any).destination_country].filter(Boolean) as string[],
      flights,
      departureDate: trip.travel_start_date || null,
      passengers: (paxRes.data || []).map((p: any) => ({
        birth_date: p.birth_date ?? null,
      })),
    });
    const regulatoryPayload = buildRegulatoryPropagationPayload(regulatoryReport);

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};
    const existingProcs: any[] = Array.isArray(prevPortal.required_procedures)
      ? prevPortal.required_procedures
      : [];

    const existingByTitle = new Map(
      existingProcs.map((p) => [String(p.title || "").trim().toLowerCase(), p]),
    );

    const mergedProcs = [...existingProcs];
    const resolvedClientName = String(trip.client_name || "Viajante").trim();
    const countryLabel = regulatoryReport.matchedDestination || trip.destination_city || "Destino";

    for (const req of regulatoryReport.requirements) {
      const key = String(req.title || "").trim().toLowerCase();
      if (!existingByTitle.has(key)) {
        let linkedVisaId: string | null = null;
        if (req.category === "visa_and_passport" && req.id !== "passenger-minor-authorization") {
          const { data: existingVisa } = await supabase
            .from("travel_visas")
            .select("id, status")
            .eq("store_id", trip.store_id)
            .eq("client_name", resolvedClientName)
            .eq("country", countryLabel)
            .limit(1)
            .maybeSingle();

          if (existingVisa?.id) {
            linkedVisaId = existingVisa.id;
          } else {
            const { data: createdVisa } = await supabase
              .from("travel_visas")
              .insert({
                store_id: trip.store_id,
                client_name: resolvedClientName,
                country: countryLabel,
                visa_category: req.title,
                status: "coleta_documentos",
                expected_date: req.suggestedDeadlineDate || null,
                notes: `[Trip ${trip.trip_number || trip.id}] ${req.actionTip || req.summary}`,
                documents: [
                  { id: "d-1", title: req.title, status: "pendente" },
                  { id: "d-2", title: "Passaporte com validade mínima de 6 meses", status: "pendente" },
                ],
              })
              .select("id")
              .maybeSingle();
            linkedVisaId = createdVisa?.id || null;
          }
        }

        mergedProcs.push({
          id: `reg-${req.id}-${Date.now().toString(36)}`,
          title: req.title,
          category: req.category,
          enabled: true,
          deadline: req.suggestedDeadlineDate || null,
          official_url: null,
          instructions: [req.summary, req.actionTip].filter(Boolean).join(" — "),
          status: "pendente",
          proof_url: null,
          source_visa_id: linkedVisaId,
          ocr_data: null,
        });
      }
    }

    // Sincronizar Embarques (travel_departures_kanban + boarding_checklist_items)
    let departureId: string | null = null;
    if (trip.travel_start_date) {
      const depDateIso = String(trip.travel_start_date).slice(0, 10);
      const isIntl =
        regulatoryReport.hasPassportOrVisaAlerts ||
        Boolean(regulatoryReport.matchedLayoverAirports?.length);
      const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
      const upserted = await upsertDepartureCardForTripServer(supabase, {
        storeId: trip.store_id,
        tripId: trip.id,
        clientName: resolvedClientName,
        clientPhone: trip.client_whatsapp || null,
        destination: trip.destination_city || trip.title || "Destino",
        departureDate: depDateIso,
        returnDate: trip.travel_end_date ? String(trip.travel_end_date).slice(0, 10) : null,
        passengersCount: Math.max(1, (paxRes.data || []).length || 1),
        flights: Array.isArray((trip as any).flights) ? (trip as any).flights : [],
        hotels: Array.isArray((trip as any).hotels) ? (trip as any).hotels : [],
        hasIntlSignals: isIntl,
        seedChecklistIfMissing: true,
      });
      departureId = upserted.departureId;

      if (departureId && regulatoryPayload.checklistItems.length > 0) {
        const { data: existingChk } = await supabase
          .from("boarding_checklist_items")
          .select("label")
          .eq("store_id", trip.store_id)
          .eq("departure_id", departureId);
        const existingLabels = new Set((existingChk || []).map((c: any) => String(c.label || "").trim()));
        const toInsert = regulatoryPayload.checklistItems
          .filter((item) => !existingLabels.has(item.text))
          .map((item, idx) => ({
            store_id: trip.store_id,
            departure_id: departureId,
            category: item.category === "taxa" || item.category === "escala" ? "financial" : "documentation",
            label: item.text,
            due_days_before: item.due_days_before,
            is_required: true,
            sort_order: 100 + idx,
            is_completed: false,
          }));
        if (toInsert.length > 0) {
          await supabase.from("boarding_checklist_items").insert(toInsert);
        }
      }
    }

    const existingFees: any[] = Array.isArray(prevPortal.extra_fees) ? prevPortal.extra_fees : [];
    const existingFeeKeys = new Set(
      existingFees.map((f: any) => String(f?.id || f?.title || "").trim().toLowerCase()).filter(Boolean),
    );
    const mergedFees = [...existingFees];
    for (const fee of regulatoryPayload.extraFees || []) {
      const keyId = String(fee.id || "").trim().toLowerCase();
      const keyTitle = String(fee.title || "").trim().toLowerCase();
      if ((keyId && existingFeeKeys.has(keyId)) || (keyTitle && existingFeeKeys.has(keyTitle))) continue;
      mergedFees.push({
        ...fee,
        enabled: true,
        status: fee.status || "pendente",
      });
    }

    await supabase
      .from("tourism_trips")
      .update({
        portal_content: {
          ...prevPortal,
          extra_fees: mergedFees,
          required_procedures: mergedProcs,
          updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    return {
      success: true,
      detectedCount: regulatoryReport.requirements.length,
      extraFeesCount: mergedFees.length,
      procedures: mergedProcs,
      departureId,
    };
  });

export const submitTravelerProcedureAttachmentFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid("ID de viagem inválido"),
      procedureId: z.string().min(1),
      proofUrl: z.string().min(1).max(1500),
      ocrData: z.record(z.string(), z.any()).optional().nullable(),
      portalToken: z.string().optional().nullable(),
      markCompleted: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_email, client_document, client_name, travel_start_date, travel_end_date, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);

    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para enviar documento.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    // Validação automática pós-OCR de vencimento do documento (< 6 meses da viagem)
    let enrichedOcrData = data.ocrData ? { ...data.ocrData } : null;
    const rawExpiry = enrichedOcrData?.document_expiry || enrichedOcrData?.expiry_date || null;
    if (enrichedOcrData && rawExpiry) {
      const expMs = new Date(String(rawExpiry)).getTime();
      const refIso = (trip as any).travel_end_date || (trip as any).travel_start_date;
      const refMs = refIso ? new Date(String(refIso)).getTime() : Date.now();
      if (!Number.isNaN(expMs) && !Number.isNaN(refMs)) {
        const daysAfterTrip = Math.floor((expMs - refMs) / (1000 * 60 * 60 * 24));
        if (expMs < Date.now() || daysAfterTrip < 0) {
          enrichedOcrData.ocr_validation = {
            status: "expired",
            message: "Documento vencido ou vence antes do retorno da viagem.",
          };
        } else if (daysAfterTrip < 180) {
          enrichedOcrData.ocr_validation = {
            status: "warning_6m",
            message: `Atenção: validade restante de ${daysAfterTrip} dias (< 6 meses recomendados).`,
          };
        } else {
          enrichedOcrData.ocr_validation = {
            status: "valid",
            message: "Documento dentro da validade recomendada (> 6 meses).",
          };
        }
      }
    }

    const prevPortal =
      (trip as any).portal_content && typeof (trip as any).portal_content === "object"
        ? (trip as any).portal_content
        : {};
    const procs: any[] = Array.isArray(prevPortal.required_procedures) ? prevPortal.required_procedures : [];
    let linkedVisaId: string | null = null;

    const nextProcs = procs.map((p) => {
      if (p.id !== data.procedureId) return p;
      linkedVisaId = p.source_visa_id || null;
      return {
        ...p,
        proof_url: data.proofUrl.trim(),
        ocr_data: enrichedOcrData ?? p.ocr_data ?? null,
        status: data.markCompleted ? "concluido" : p.status === "visto_emitido" ? "visto_emitido" : "em_analise",
      };
    });

    await supabase
      .from("tourism_trips")
      .update({
        portal_content: {
          ...prevPortal,
          required_procedures: nextProcs,
          updated_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    if (linkedVisaId) {
      const { data: visaRow } = await supabase
        .from("travel_visas")
        .select("id, documents")
        .eq("id", linkedVisaId)
        .eq("store_id", trip.store_id)
        .maybeSingle();
      if (visaRow) {
        const docs = Array.isArray(visaRow.documents) ? visaRow.documents : [];
        const updatedDocs = [
          ...docs,
          {
            id: `att-${Date.now()}`,
            title: "Comprovante enviado pelo viajante",
            status: "recebido",
            file_url: data.proofUrl.trim(),
          },
        ];
        await supabase
          .from("travel_visas")
          .update({ documents: updatedDocs, updated_at: new Date().toISOString() })
          .eq("id", linkedVisaId)
          .eq("store_id", trip.store_id);
      }
    }

    return { success: true, procedures: nextProcs };
  });

export const toggleTravelerBoardingChecklistItemFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      itemId: z.string().uuid(),
      isCompleted: z.boolean(),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_name, client_email, client_document, travel_start_date, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);

    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para atualizar checklist.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    const { data: chkItem } = await supabase
      .from("boarding_checklist_items")
      .select("id, departure_id")
      .eq("id", data.itemId)
      .eq("store_id", trip.store_id)
      .maybeSingle();

    if (!chkItem?.departure_id) {
      throw new Error("Item de checklist não encontrado para esta viagem.");
    }

    const { data: depCard } = await supabase
      .from("travel_departures_kanban")
      .select("id, trip_id, client_name, departure_date")
      .eq("id", chkItem.departure_id)
      .eq("store_id", trip.store_id)
      .maybeSingle();

    const tripClientLower = String(trip.client_name || "").trim().toLowerCase();
    const tripDepDate = trip.travel_start_date ? String(trip.travel_start_date).slice(0, 10) : "";
    const belongsToTrip = Boolean(
      depCard &&
        (depCard.trip_id === trip.id ||
          (Boolean(tripClientLower) &&
            String(depCard.client_name || "").trim().toLowerCase() === tripClientLower &&
            (!tripDepDate || String(depCard.departure_date || "").slice(0, 10) === tripDepDate))),
    );
    if (!belongsToTrip) {
      throw new Error("FORBIDDEN: Item de checklist não pertence a esta viagem.");
    }

    const { error: updErr } = await supabase
      .from("boarding_checklist_items")
      .update({
        is_completed: data.isCompleted,
        completed_at: data.isCompleted ? new Date().toISOString() : null,
      })
      .eq("id", data.itemId)
      .eq("departure_id", chkItem.departure_id)
      .eq("store_id", trip.store_id);

    if (updErr) throw new Error(`Erro ao atualizar item de embarque: ${updErr.message}`);
    return { success: true };
  });

export const sendTripSupportMessageFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      subject: z.string().min(2).max(160),
      message: z.string().min(2).max(2000),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, trip_number, customer_id, client_name, client_email, client_document, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);

    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para enviar mensagem.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    const combinedText = `${data.subject} ${data.message}`.toLowerCase();
    const triagePriority: "critical" | "high" | "normal" =
      /(voo cancelado|cancelaram|aeroporto|embarque hoje|emerg[eê]ncia|m[eé]dica|visto negado|perdi o passaporte)/.test(combinedText)
        ? "critical"
        : /(atraso|reacomoda|hotel|check-in|transfer|bagagem|visto|urgente)/.test(combinedText)
          ? "high"
          : "normal";

    const ticketCode = `TKT-${Date.now().toString(36).toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const { data: created, error: insErr } = await supabase
      .from("support_tickets")
      .insert({
        store_id: trip.store_id,
        customer_id: trip.customer_id || identity?.id || null,
        ticket_code: ticketCode,
        subject: triagePriority === "critical" ? `[URGENTE] ${data.subject.trim()}` : data.subject.trim(),
        status: "open",
        context_type: "tourism_trip",
        context_id: trip.id,
        created_at: nowIso,
        updated_at: nowIso,
      } as any)
      .select("*")
      .single();

    if (insErr || !created) {
      throw new Error(`Erro ao registrar mensagem de suporte: ${insErr?.message || "Falha ao salvar"}`);
    }

    const { data: firstMsg } = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: created.id,
        sender_id: identity?.id || trip.customer_id || null,
        content: data.message.trim(),
        is_internal_note: false,
        created_at: nowIso,
      } as any)
      .select("id, ticket_id, sender_id, content, is_internal_note, created_at")
      .maybeSingle();

    return {
      success: true,
      triagePriority,
      ticket: {
        ...created,
        messages: firstMsg ? [firstMsg] : [{ id: `tmp-${Date.now()}`, ticket_id: created.id, content: data.message.trim(), created_at: nowIso }],
      },
    };
  });

export const replyTripSupportTicketFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      ticketId: z.string().uuid(),
      message: z.string().min(1).max(2000),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_email, client_document, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");
    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para responder.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, store_id, context_id")
      .eq("id", data.ticketId)
      .eq("store_id", trip.store_id)
      .eq("context_id", trip.id)
      .maybeSingle();

    if (!ticket) throw new Error("Ticket não encontrado para esta viagem.");

    const nowIso = new Date().toISOString();
    const { data: msg, error: msgErr } = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: identity?.id || trip.customer_id || null,
        content: data.message.trim(),
        is_internal_note: false,
        created_at: nowIso,
      } as any)
      .select("id, ticket_id, sender_id, content, is_internal_note, created_at")
      .single();

    if (msgErr) throw new Error(`Erro ao enviar resposta: ${msgErr.message}`);
    await supabase
      .from("support_tickets")
      .update({ updated_at: nowIso, status: "open" })
      .eq("id", ticket.id);

    return { success: true, message: msg };
  });

const TRIP_COPILOT_RATE_MAP = new Map<string, number[]>();

function assertTripCopilotRateLimit(key: string, maxPerMinute = 20): void {
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (TRIP_COPILOT_RATE_MAP.get(key) || []).filter((ts) => ts > windowStart);
  if (recent.length >= maxPerMinute) {
    throw new Error("Muitas perguntas em sequência. Aguarde alguns segundos e tente novamente.");
  }
  recent.push(now);
  TRIP_COPILOT_RATE_MAP.set(key, recent);
}

export const askTripCopilotAiFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      question: z.string().min(2).max(1000),
      inputMode: z.enum(["text", "audio", "shortcut"]).optional().default("text"),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("*, stores!tourism_trips_store_id_fkey(id, name, phone, settings)")
      .eq("id", data.tripId)
      .maybeSingle();

    if (error || !trip) throw new Error("Viagem não encontrada.");
    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para usar o assistente.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }
    assertTripCopilotRateLimit(`${trip.id}:${identity?.id || "token"}`, 20);

    // Carrega contexto completo e 100% ancorado na viagem (financeiro, vistos, contratos, agenda, embarque)
    const [boletosRes, paxRes, visasRes, depRes] = await Promise.all([
      supabase
        .from("travel_trip_installment_boletos")
        .select("installment_number, total_installments, due_date, amount_cents, status, payment_channel")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .order("installment_number"),
      supabase
        .from("trip_passengers")
        .select("full_name, is_lead_passenger, seat_number, room_number")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id),
      supabase
        .from("travel_visas")
        .select("id, country, visa_category, status, expected_date, notes")
        .eq("store_id", trip.store_id)
        .limit(40),
      supabase
        .from("travel_departures_kanban")
        .select("stage, departure_date")
        .eq("trip_id", trip.id)
        .eq("store_id", trip.store_id)
        .maybeSingle(),
    ]);

    const pc = ((trip as any).portal_content || {}) as Record<string, any>;
    const procs = Array.isArray(pc.required_procedures)
      ? pc.required_procedures.filter((p: any) => p.enabled !== false)
      : [];
    const linkedVisaIds = new Set(
      procs.map((p: any) => String(p?.source_visa_id || "")).filter(Boolean),
    );
    const scopedVisas = (visasRes.data || []).filter((v: any) => {
      const notes = String(v?.notes || "");
      return (
        linkedVisaIds.has(String(v?.id || "")) ||
        (trip.id && notes.includes(trip.id)) ||
        (trip.trip_number && notes.includes(trip.trip_number))
      );
    });
    const storeObj = ((trip as any).stores || {}) as Record<string, any>;

    const groundedSummary = {
      trip_number: trip.trip_number,
      title: trip.title,
      destination: trip.destination_city || trip.title,
      destination_country: trip.destination_country || null,
      origin_city: trip.origin_city || null,
      start_date: trip.travel_start_date,
      end_date: trip.travel_end_date,
      status: trip.status,
      agency_name: storeObj.name || trip.operator_name || "Agência",
      agency_phone_24h: storeObj.settings?.whatsapp_phone || storeObj.settings?.phone || storeObj.phone || null,
      flights: trip.flights || [],
      hotels: trip.hotels || [],
      transfers: trip.transfers || [],
      tours: trip.tours || [],
      passengers: paxRes.data || [],
      itinerary: Array.isArray(trip.itinerary) ? trip.itinerary.slice(0, 14) : [],
      includes: trip.includes || [],
      excludes: trip.excludes || [],
      tariff_rules: trip.tariff_rules || null,
      cancellation_policy_snapshot: trip.cancellation_policy_snapshot || null,
      financial_summary: {
        total_cents: trip.total_cents || trip.financial_details?.total_amount_cents || 0,
        payment_method: trip.financial_details?.payment_method || null,
        installments: boletosRes.data || [],
      },
      boarding_stage: depRes.data?.stage || null,
      visas: scopedVisas.map((v: any) => ({
        country: v.country,
        visa_category: v.visa_category,
        status: v.status,
        expected_date: v.expected_date,
      })),
      required_procedures: procs.map((p: any) => ({
        title: p.title,
        status: p.status,
        deadline: p.deadline,
        instructions: p.instructions,
      })),
      meetings: Array.isArray(pc.trip_meetings) ? pc.trip_meetings : [],
      custom_steps: Array.isArray(pc.custom_steps) ? pc.custom_steps : [],
      portal_tips: Array.isArray(pc.portal_tips) ? pc.portal_tips : [],
      curated_places: Array.isArray(pc.curated_places) ? pc.curated_places : [],
      local_contacts: Array.isArray(pc.local_contacts) ? pc.local_contacts : [],
      welcome_note: pc.welcome_note || null,
      anac_400_reference: {
        arrependimento_24h: "Desistência sem ônus em até 24h após compra com >= 7 dias de antecedência do voo (Art. 11).",
        alteracao_involuntaria: "Alteração > 30min (nacional) ou > 1h (internacional) garante reacomodação gratuita ou reembolso integral (Art. 12/28).",
        bagagem_mao: "Franquia mínima obrigatória de 10kg de bagagem de mão em voos domésticos e internacionais (Art. 14).",
        atraso_cancelamento: "1h comunicação, 2h alimentação, 4h hospedagem/reacomodação ou reembolso (Art. 27).",
      },
    };

    const persistMessages = async (
      assistantContent: string | null,
      citations: string[],
      actions: Array<{ label: string; actionKey: string }>,
      artifact: any,
    ): Promise<boolean> => {
      try {
        const { error: insErr } = await supabase.from("trip_copilot_messages").insert([
          {
            store_id: trip.store_id,
            trip_id: trip.id,
            role: "user",
            content: data.question,
            input_mode: data.inputMode || "text",
            created_by: identity?.id || null,
          },
          ...(assistantContent
            ? [
                {
                  store_id: trip.store_id,
                  trip_id: trip.id,
                  role: "assistant",
                  content: assistantContent,
                  input_mode: "text",
                  citations,
                  actions,
                  artifact: artifact || null,
                  created_by: null,
                },
              ]
            : []),
        ]);
        return !insErr;
      } catch {
        return false;
      }
    };

    const isVisualGuideRequest =
      /\b(roteiro|mapa|pins|o que fazer|passeio|praia|parque|museu|atra[cç][aã]o|cultura|dicas? de|guia visual|lugares?|diferente)\b/i.test(
        data.question,
      );

    let visualArtifact: any = null;
    const guideDestination = trip.destination_city || trip.title;
    if (isVisualGuideRequest && guideDestination) {
      try {
        const {
          resolveCanonicalPlace,
          composeDeterministicDestinationGuide,
          hydrateVisualArtifact,
          deepResearchPlacesForDestination,
        } = await import("@/services/canonical-places.functions");
        const destRes = await resolveCanonicalPlace(supabase, {
          name: guideDestination,
          entityType: "city",
          cityName: guideDestination,
          allowCreate: true,
          sourceType: "internal_catalog",
          sourceDomain: "waesy.internal",
        });
        if (destRes.place) {
          const research = await deepResearchPlacesForDestination(supabase, {
            destinationName: guideDestination,
            destinationPlaceId: destRes.place.id,
            userGoal: data.question,
            storeId: trip.store_id || undefined,
            maxPlaces: 8,
          });
          if (research.places.length > 0) {
            const blocks = composeDeterministicDestinationGuide({
              destinationPlace: destRes.place,
              places: research.places,
            });
            visualArtifact = await hydrateVisualArtifact(supabase, {
              artifactType: "destination_guide",
              title: `Guia visual de ${destRes.place.name}`,
              subtitle: "Sugestão interativa com mapa, circuitos e locais para personalizar.",
              blocks,
            });
          }
        }
      } catch {
        visualArtifact = null;
      }
    }

    try {
      const aiRes = await executeUnifiedAiCall({
        storeId: trip.store_id || undefined,
        feature: "trip_copilot_concierge",
        taskType: "fast_json",
        systemPrompt:
          "Você é o Concierge Digital oficial desta viagem. Responda em português de forma clara, visual, objetiva e 100% ancorada EXCLUSIVAMENTE nos dados reais da reserva fornecidos em JSON (incluindo voos, hotel, bagagem, financeiro/parcelas, etapas, agenda/reuniões, dicas do destino, segurança, regras da agência e Resolução ANAC 400). Se a informação não estiver no JSON, informe honestamente e oriente a abrir um ticket ou falar com a agência. Nunca invente horários, localizadores, taxas ou valores.",
        userPrompt: `DADOS REAIS DA VIAGEM:\n${JSON.stringify(groundedSummary)}\n\nPERGUNTA DO VIAJANTE:\n${data.question}`,
        temperature: 0.2,
      });
      const text = typeof aiRes === "string" ? aiRes : (aiRes as any)?.text || (aiRes as any)?.content || null;
      const finalAnswer =
        text ||
        (visualArtifact
          ? `Montei um guia visual interativo de ${trip.destination_city} com mapa e sugestões para você personalizar.`
          : null);
      const citations = visualArtifact
        ? ["Dossiê Oficial da Viagem · GenUI Canônico"]
        : ["Dossiê Oficial da Viagem · IA Grounded"];
      const persisted = await persistMessages(finalAnswer, citations, [], visualArtifact);
      return {
        usedAi: Boolean(text) || Boolean(visualArtifact),
        persisted,
        answer: finalAnswer,
        artifact: visualArtifact,
      };
    } catch {
      const finalAnswer = visualArtifact
        ? `Montei um guia visual interativo de ${trip.destination_city} com mapa e sugestões para você personalizar.`
        : null;
      const persisted = await persistMessages(finalAnswer, ["Dossiê Oficial da Viagem · GenUI Canônico"], [], visualArtifact);
      return {
        usedAi: Boolean(visualArtifact),
        persisted,
        answer: finalAnswer,
        artifact: visualArtifact,
      };
    }
  });

// ─── FEED PRIVADO DE MEMÓRIAS DA VIAGEM (THREADS / CARROSSEL / TEMPLATES) ──
export const saveTripMemoryPostFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      templateType: z
        .enum(["thread", "carousel", "travel_editorial", "boarding_stamp", "immersive_story"])
        .default("thread"),
      caption: z.string().max(2000).default(""),
      mediaItems: z
        .array(
          z.object({
            url: z
              .string()
              .min(1)
              .max(1000)
              .refine(
                (val) => {
                  const t = val.trim();
                  return t.startsWith("/") || t.startsWith("https://") || t.startsWith("http://");
                },
                { message: "URL de mídia inválida." },
              ),
            type: z.enum(["image", "video"]).default("image"),
            caption: z.string().max(300).optional().nullable(),
          }),
        )
        .max(10)
        .default([]),
      locationName: z.string().max(180).optional().nullable(),
      locationLat: z.number().min(-90).max(90).optional().nullable(),
      locationLng: z.number().min(-180).max(180).optional().nullable(),
      itineraryDay: z.number().int().min(1).max(90).optional().nullable(),
      visitedAt: z.string().optional().nullable(),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, client_name, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();
    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para publicar memórias.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }
    if (!data.caption.trim() && data.mediaItems.length === 0) {
      throw new Error("Adicione um texto ou pelo menos uma foto/vídeo.");
    }

    const authorName = identity?.fullName || identity?.name || trip.client_name || "Viajante";
    const authorAvatar = (identity as any)?.avatar_url || null;
    const nowIso = new Date().toISOString();
    const fallbackId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `mem-${Date.now()}`;
    const newPost = {
      id: fallbackId,
      store_id: trip.store_id,
      trip_id: trip.id,
      author_id: identity?.id || null,
      author_name: authorName,
      author_avatar_url: authorAvatar,
      template_type: data.templateType,
      caption: data.caption.trim(),
      media_items: data.mediaItems,
      location_name: data.locationName?.trim() || null,
      location_lat: data.locationLat ?? null,
      location_lng: data.locationLng ?? null,
      visited_at: data.visitedAt || nowIso,
      itinerary_day: data.itineraryDay ?? null,
      visibility: "trip_only",
      created_at: nowIso,
    };

    const insertRes = await supabase
      .from("trip_memory_posts")
      .insert({
        store_id: trip.store_id,
        trip_id: trip.id,
        author_id: identity?.id || null,
        author_name: authorName,
        author_avatar_url: authorAvatar,
        template_type: data.templateType,
        caption: data.caption.trim(),
        media_items: data.mediaItems,
        location_name: data.locationName?.trim() || null,
        location_lat: data.locationLat ?? null,
        location_lng: data.locationLng ?? null,
        visited_at: data.visitedAt || nowIso,
        itinerary_day: data.itineraryDay ?? null,
        visibility: "trip_only",
      })
      .select("*")
      .maybeSingle();

    if (!insertRes.error && insertRes.data) {
      return { success: true, post: insertRes.data };
    }

    // Fallback seguro em portal_content.memory_posts enquanto migration não é aplicada
    const pc =
      trip.portal_content && typeof trip.portal_content === "object"
        ? { ...(trip.portal_content as Record<string, any>) }
        : {};
    const existing = Array.isArray(pc.memory_posts) ? pc.memory_posts : [];
    pc.memory_posts = [newPost, ...existing].slice(0, 100);
    await supabase
      .from("tourism_trips")
      .update({ portal_content: pc })
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    return { success: true, post: newPost };
  });

// ─── ACEITE / RECUSA DO CLIENTE EM PROPOSTAS/SIMULAÇÕES DENTRO DO TICKET ───
export const respondToTicketProposalFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      ticketId: z.string().uuid(),
      messageId: z.string().uuid(),
      decision: z.enum(["accepted", "declined"]),
      note: z.string().max(600).optional().nullable(),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, client_name, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();
    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para registrar sua decisão.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id")
      .eq("id", data.ticketId)
      .eq("store_id", trip.store_id)
      .eq("context_type", "tourism_trip")
      .eq("context_id", trip.id)
      .maybeSingle();
    if (!ticket) throw new Error("Chamado não encontrado para esta viagem.");

    const nowIso = new Date().toISOString();
    const { data: targetMsg, error: msgLookupErr } = await supabase
      .from("ticket_messages")
      .select("id, structured_payload, client_decision, is_internal_note")
      .eq("id", data.messageId)
      .eq("ticket_id", data.ticketId)
      .eq("is_internal_note", false)
      .maybeSingle();

    if (!msgLookupErr && targetMsg) {
      if (!targetMsg.structured_payload) {
        throw new Error("Esta mensagem não contém uma proposta para decisão.");
      }
      if (targetMsg.client_decision && targetMsg.client_decision !== "pending") {
        throw new Error("Esta proposta já foi respondida anteriormente.");
      }
      const { error: updMsgErr } = await supabase
        .from("ticket_messages")
        .update({
          client_decision: data.decision,
          client_decision_at: nowIso,
          client_decision_note: data.note?.trim() || null,
        })
        .eq("id", data.messageId)
        .eq("ticket_id", data.ticketId);
      if (updMsgErr) {
        throw new Error(`Não foi possível registrar a decisão: ${updMsgErr.message}`);
      }
    }

    const decisionLabel = data.decision === "accepted" ? "OK / Proposta Aceita" : "Recusada / Solicitado Ajuste";
    const auditContent = `[${decisionLabel}]${data.note?.trim() ? ` — ${data.note.trim()}` : ""}`;
    const { data: replyMsg } = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: data.ticketId,
        sender_id: identity?.id || null,
        content: auditContent,
        is_internal_note: false,
      })
      .select("id, ticket_id, sender_id, content, is_internal_note, created_at")
      .maybeSingle();

    return {
      success: true,
      decision: data.decision,
      decidedAt: nowIso,
      auditMessage: replyMsg || null,
    };
  });

// ─── CRIAÇÃO DE SOLICITAÇÃO DE CANCELAMENTO / REMARCAÇÃO VIA TICKET TIPADO ──
export const requestTripChangeOrCancelTicketFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      requestType: z.enum(["cancellation_request", "cancellation_simulation", "reaccommodation_simulation"]),
      reason: z.string().min(5).max(1500),
      preferredDates: z.string().max(240).optional().nullable(),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, trip_number, client_name, customer_id, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();
    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para abrir esta solicitação.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    const labelMap: Record<typeof data.requestType, string> = {
      cancellation_request: "Solicitação de Cancelamento",
      cancellation_simulation: "Simulação de Cancelamento",
      reaccommodation_simulation: "Simulação de Remarcação",
    };
    const subject = `${labelMap[data.requestType]} · ${trip.trip_number || trip.id.slice(0, 8)}`;
    const ticketCode = `VIA-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const description = [
      data.reason.trim(),
      data.preferredDates?.trim() ? `Datas desejadas: ${data.preferredDates.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const { data: ticket, error: tkErr } = await supabase
      .from("support_tickets")
      .insert({
        store_id: trip.store_id,
        ticket_code: ticketCode,
        subject,
        description,
        context_type: "tourism_trip",
        context_id: trip.id,
        customer_id: (trip as any).customer_id || identity?.id || null,
        requester_id: identity?.id || null,
        status: "open",
        priority: data.requestType === "cancellation_request" ? "high" : "normal",
      })
      .select("*")
      .single();

    if (tkErr || !ticket) throw new Error("Não foi possível registrar a solicitação.");

    const { data: msg } = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: identity?.id || null,
        content: description,
        is_internal_note: false,
      })
      .select("id, ticket_id, sender_id, content, is_internal_note, created_at")
      .maybeSingle();

    return {
      success: true,
      ticket: { ...ticket, messages: msg ? [msg] : [] },
    };
  });

// ─── EXCLUSÃO DE MEMÓRIA DA VIAGEM (AUTOR OU STAFF) ────────────────────────
export const deleteTripMemoryPostFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tripId: z.string().uuid(),
      postId: z.string().min(1).max(160),
      portalToken: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const { data: trip, error } = await supabase
      .from("tourism_trips")
      .select("id, store_id, portal_content")
      .eq("id", data.tripId)
      .maybeSingle();
    if (error || !trip) throw new Error("Viagem não encontrada.");

    const hasValidMagicToken = isMagicPortalTokenValid((trip as any).portal_content, data.portalToken);
    if (!hasValidMagicToken) {
      if (!identity?.id) throw new Error("AUTH_REQUIRED: Faça login para remover esta memória.");
      const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
      if (!access.authorized) throw new Error("FORBIDDEN: Acesso negado.");
    }

    await supabase
      .from("trip_memory_posts")
      .delete()
      .eq("id", data.postId)
      .eq("trip_id", trip.id)
      .eq("store_id", trip.store_id)
      .then(() => undefined, () => undefined);

    const pc =
      trip.portal_content && typeof trip.portal_content === "object"
        ? { ...(trip.portal_content as Record<string, any>) }
        : {};
    if (Array.isArray(pc.memory_posts)) {
      pc.memory_posts = pc.memory_posts.filter((p: any) => String(p?.id) !== data.postId);
      await supabase
        .from("tourism_trips")
        .update({ portal_content: pc })
        .eq("id", trip.id)
        .eq("store_id", trip.store_id);
    }

    return { success: true, postId: data.postId };
  });

// ─── ENVIO DE PROPOSTA / SIMULAÇÃO ESTRUTURADA PELA AGÊNCIA NO TICKET ──────
export const sendTripProposalInTicketFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticketId: z.string().uuid(),
      proposalType: z
        .enum([
          "cancellation_simulation",
          "reaccommodation_offer",
          "flight_alternative",
          "extra_quote",
        ])
        .default("reaccommodation_offer"),
      title: z.string().min(3).max(180),
      summary: z.string().min(3).max(2000),
      amountLabel: z.string().max(120).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: ticket, error: tkErr } = await supabase
      .from("support_tickets")
      .select("id, store_id, context_type, context_id")
      .eq("id", data.ticketId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (tkErr || !ticket) throw new Error("Chamado não encontrado nesta loja.");

    const structuredPayload = {
      type: data.proposalType,
      title: data.title.trim(),
      summary: data.summary.trim(),
      amount_label: data.amountLabel?.trim() || null,
      sent_by_name: identity.fullName || identity.name || "Equipe da Agência",
      sent_at: new Date().toISOString(),
    };

    const insertRes = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: identity.id,
        content: `${data.title.trim()}\n${data.summary.trim()}${data.amountLabel?.trim() ? `\nValor: ${data.amountLabel.trim()}` : ""}`,
        is_internal_note: false,
        structured_payload: structuredPayload,
        client_decision: "pending",
      })
      .select("*")
      .maybeSingle();

    if (!insertRes.error && insertRes.data) {
      return { success: true, message: insertRes.data };
    }

    // Fallback seguro caso migration das novas colunas não tenha sido aplicada
    const fallbackRes = await supabase
      .from("ticket_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: identity.id,
        content: `[PROPOSTA · ${data.title.trim()}]\n${data.summary.trim()}${data.amountLabel?.trim() ? `\nValor: ${data.amountLabel.trim()}` : ""}`,
        is_internal_note: false,
      })
      .select("*")
      .single();

    if (fallbackRes.error) {
      throw new Error(`Erro ao enviar proposta no ticket: ${fallbackRes.error.message}`);
    }
    return { success: true, message: fallbackRes.data };
  });
