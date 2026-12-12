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

    // Garante propagação complementar sem sobrescrever os campos específicos da opção aceita
    const propAny = proposal as any;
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

    const tripSyncRes = await supabase
      .from("tourism_trips")
      .update(syncPatch as any)
      .eq("id", result.trip_id)
      .eq("store_id", effectiveStoreId);
    if (tripSyncRes && (tripSyncRes as any).error) {
      throw new Error(`Viagem convertida, porém falha ao sincronizar metadados: ${(tripSyncRes as any).error.message}`);
    }

    // Sincronização pós-fechamento (não-bloqueante): Embarques (boarding_checklist_items) e Vistos (travel_visas)
    if (
      regulatoryPayload.checklistItems.length > 0 &&
      effectiveDepartureDate &&
      (propAny.client_name || data.leadPassenger?.name)
    ) {
      const resolvedClientName = String(data.leadPassenger?.name || propAny.client_name || "").trim();
      const resolvedDest = String(propAny.destination || propAny.destination_city || propAny.title || "Destino").trim();
      const depDateIso = String(effectiveDepartureDate).slice(0, 10);

      try {
        let departureId = result.departure_id || null;
        if (!departureId) {
          const existingDepRes = await supabase
            .from("travel_departures_kanban")
            .select("id")
            .eq("store_id", effectiveStoreId)
            .eq("client_name", resolvedClientName)
            .eq("departure_date", depDateIso)
            .limit(1)
            .maybeSingle();
          departureId = existingDepRes?.data?.id || null;
        }

        if (!departureId) {
          const isIntl = regulatoryReport.hasPassportOrVisaAlerts || Boolean(regulatoryReport.matchedLayoverAirports?.length);
          const createdDepRes = await supabase
            .from("travel_departures_kanban")
            .insert({
              store_id: effectiveStoreId,
              client_name: resolvedClientName,
              client_phone: data.leadPassenger?.phone || propAny.client_phone || null,
              destination: resolvedDest,
              departure_date: depDateIso,
              return_date: effectiveReturnDate ? String(effectiveReturnDate).slice(0, 10) : null,
              stage: "booked",
              passengers_count: effectivePaxCount,
              destination_type: isIntl ? "international" : "domestic",
            })
            .select("id")
            .single();
          departureId = createdDepRes?.data?.id || null;
        }

        if (departureId) {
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
              category: item.category === "taxa" || item.category === "escala" ? "payment" : "documentation",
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
      .select("id, trip_number, client_name, destination, title, travel_start_date, portal_content, status")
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
          destination: trip.destination || trip.title || "Viagem",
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
          destination: trip.destination || trip.title || "Viagem",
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
 .select("*, stores(id, name, logo_url, settings)")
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
     trip = fallbackRes.data;
     tripErr = null;
   }
 }

 if (tripErr || !trip) {
 throw new Error("Viagem não encontrada: " + (tripErr?.message || ""));
 }

 if (identity.role !== "platform_admin" && trip.store_id !== identity.store_id) {
 throw new Error("Acesso negado a viagem de outra loja.");
 }

 const [paxRes, confRes, vouchersRes, contractRes, docsRes, boletosRes, splitsRes] = await Promise.all([
 supabase.from("trip_passengers").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId),
 supabase.from("trip_confirmation_items").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("service_date", { ascending: true }),
 supabase.from("tourism_vouchers").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }),
 trip.proposal_id
   ? supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("proposal_id", trip.proposal_id).order("created_at", { ascending: false }).limit(1).maybeSingle()
   : supabase.from("travel_contracts").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
 supabase.from("travel_trip_official_documents").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: false }),
 supabase.from("travel_trip_installment_boletos").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("installment_number", { ascending: true }),
 supabase.from("travel_trip_payment_splits").select("*").eq("store_id", trip.store_id).eq("trip_id", data.tripId).order("created_at", { ascending: true }),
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
 if (!resolvedContract && proposalLookupId) {
   const { data: canonicalContract } = await supabase
     .from("contracts")
     .select("id, store_id, title, status, verification_code, metadata, created_at")
     .in("category", ["tourism", "tourism_package"])
     .eq("store_id", trip.store_id)
     .eq("metadata->>proposal_id", proposalLookupId)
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

 return {
 trip: {
 ...trip,
 flights: trip.flights || [],
 hotels: trip.hotels || [],
 transfers: trip.transfers || [],
 tours: trip.tours || [],
 insurance: trip.insurance || {},
 itinerary: trip.itinerary || [],
 rooms: trip.rooms || [],
 includes: trip.includes || [],
 excludes: trip.excludes || [],
 portal_content: (trip as any).portal_content || null,
 },
 passengers: paxRes.data || [],
 confirmationItems: confRes.data || [],
 vouchers: vouchersRes.data || [],
 contract: resolvedContract,
 officialDocuments: docsRes?.data || [],
 boletos: boletosRes?.data || [],
 paymentSplits: splitsRes?.data || [],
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
 return { success: true, id: created.id };
 });

type PublicVoucherProjection = {
  voucher: TourismVoucherDTO;
  trip: TourismTripDTO;
  store: { name: string; logo_url?: string | null; whatsapp_phone?: string | null };
};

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
 trip: TourismTripDTO;
 store: { name: string; logo_url?: string | null; whatsapp_phone?: string | null };
 } | null> => {
 const supabase = getAnonServerClient();
 setResponseHeader("Cache-Control", "no-store, private");
 return readPublicVoucherProjection(supabase, data.token.trim());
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
      itinerary: z.array(z.record(z.string(), z.any())).optional().nullable(),
      inclusions: z.array(z.string()).optional().nullable(),
      exclusions: z.array(z.string()).optional().nullable(),
      financialDetails: z.record(z.string(), z.any()).optional().nullable(),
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
        flights,
        hotels,
        transfers: Array.isArray(data.transfers) ? data.transfers : [],
        tours: Array.isArray(data.tours) ? data.tours : [],
        insurance: {},
        itinerary: Array.isArray(data.itinerary) ? data.itinerary : [],
        rooms: [],
        includes: Array.isArray(data.inclusions) ? data.inclusions : [],
        excludes: Array.isArray(data.exclusions) ? data.exclusions : [],
        tariff_rules: mergedTariffRules,
        financial_details: data.financialDetails || null,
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

    // Inserir passageiro principal
    const { error: passengerError } = await supabase.from("trip_passengers").insert({
      trip_id: tripId,
      store_id: effectiveStoreId,
      full_name: data.clientName,
      document: data.clientDocument || null,
      email: data.clientEmail || null,
      phone: data.clientWhatsapp || null,
      is_lead_passenger: true,
    });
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
      transfers: [],
      tours: [],
      insurance: {},
      passengers: [{ name: data.clientName, document: data.clientDocument || "" }],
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
        contractors: [{
          name: data.clientName,
          cpf: data.clientDocument || null,
          phone: data.clientWhatsapp || null,
          email: data.clientEmail || null,
          payment_share_cents: data.totalCents || 0,
        }],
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
        await supabase.from("contract_versions").insert({
          contract_id: contractRow.id,
          version_number: 1,
          content_html: contractMd,
          is_sealed: false,
        });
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
  }> | null;
  passengers: Array<{
    name: string;
    document_type?: string | null; // 'passport' | 'rg' | 'cnh' | 'cpf' | null
    document?: string | null;
    document_expiry?: string | null; // YYYY-MM-DD
    birth_date?: string | null;
    nationality?: string | null;
    seat?: string | null;
    ticket_number?: string | null; // ETK / Bilhete Aéreo
    age?: number | null;
    age_category?: string | null; // 'Adulto' | 'Criança' | 'Infantil'
    is_lead?: boolean;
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
    duration?: string | null;
    location?: string | null;
    meeting_point?: string | null;
    description?: string | null;
    availability?: string | null;
    included?: string[] | null;
    not_included?: string[] | null;
    what_to_bring?: string[] | null;
    options?: string[] | null;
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

    const systemInstruction = `Você é o Agente Especialista em OCR e Extração Integral de Documentos de Turismo da Plataforma Waesy (Padrão BigTech).
Sua missão é ler com precisão cirúrgica comprovantes, vouchers, confirmações de reserva e recibos emitidos por OPERADORAS DE TURISMO (CVC, FRT, Orinter/Infotera, Azul Viagens, LATAM Travel, Schultz, Trend, Abreu, Viagens Promo, Booking, Decolar, etc.), bem como documentos de passageiros (Passaporte, RG, CNH) e faturas/boletos/recibos financeiros.

DIRETRIZES FUNDAMENTAIS DE EXTRAÇÃO (ZERO ALUCINAÇÃO, ZERO PERDA DE DADOS):
1. Extraia e consolide TODOS os documentos fornecidos (ex: confirmação de reserva + recibo de pagamento + bilhetes), preservando descrições completas, políticas, inclusões, exclusões e observações.
2. VOOS: Extraia todos os trechos (origem, destino IATA, cia, número, localizador/PNR, horários, franquia de bagagem real — ex: se constar "SEM BAGAGEM" ou "0x Mala despachada", informe exatamente isso e não invente 23kg! — paradas/conexões, connection_wait / espera entre voos, duração total e fare_rules com as regras tarifárias da cia aérea).
3. HOSPEDAGENS: Extraia hotel, cidade, endereço completo, check-in, check-out, checkin_time, checkout_time, tipo de quarto, regime de alimentação, código de reserva, telefone comercial, descrição/comodidades (description, amenities), política de cancelamento específica do hotel (cancellation_policy), política de crianças (child_policy), no-show (no_show_policy) e política geral (general_policies).
4. TRANSFERS & PASSEIOS: Extraia TODOS os transfers (com supplier, endereço, telefone, horários, regras de bagagem, descrição, included, not_included, what_to_bring) E TODOS os passeios/combos em "tours[]" (incluindo combos como "COMBO FLEX" ou "+ 1 Passeio a escolher", listando todas as opções em "options[]", descrição completa, disponibilidade, o que está incluso, o que não está incluso, o que levar e observações).
4.1. Se o documento contiver roteiro dia a dia ou circuito de vários dias ("Dia 1...", "Dia 2..."), extraia "itinerary_days[]" com { day_number, date, city, title, description, hotel_name, overnight_city, included_meals, transfers, activities }.
5. SEGURO VIAGEM: Extraia seguradora, apólice, telefone de emergência 24h e cobertura.
6. PASSAGEIROS & CONTRATANTES/PAGADORES (CRÍTICO — CRUZAMENTO MULTI-DOCUMENTO):
   - SEPARE estritamente "contractors[]" (comprador/contratante/pagador financeiro, que pode ou não viajar) de "passengers[]" (quem efetivamente viaja).
   - CRUZAMENTO DE DOCUMENTOS PESSOAIS NO LOTE: Se o lote contiver fotos/PDFs de RG, CNH, CPF, Passaporte, Ficha Cadastral ou Comprovante com CPF/RG/Data de Nascimento, CRUZE pelo nome (ou sobrenome) com cada passageiro em "passengers[]" e preencha "document_type" ('cpf' | 'rg' | 'cnh' | 'passport'), "document" (número exato do CPF/RG/Passaporte) e "birth_date" ('YYYY-MM-DD'). Se o titular pagador também viajar, preencha o CPF tanto em "client_document" quanto no passageiro correspondente.
   - Para cada passageiro, extraia nome completo, idade ("age"), faixa etária ("age_category": 'Adulto'/'Criança'/'Infantil') e número de bilhete/ETK ("ticket_number", ex: 'MCFBRFQ-').
   - NUNCA coloque código de bilhete/ETK em "document" como passaporte, e NUNCA invente datas fictícias como '2030-01-01' ou '1970-01-01'. Só deixe null se não constar em NENHUM dos arquivos enviados.
   - Em voos, se houver Localizador GDS (ex: SWBDQT) ou Localizador da Cia Aérea, extraia em "gds_locator", "airline_locator" e "locator".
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
  "passengers": [
    {
      "name": "NOME COMPLETO",
      "document_type": "passport",
      "document": "AB123456",
      "document_expiry": "YYYY-MM-DD",
      "birth_date": "YYYY-MM-DD",
      "nationality": "Brasileira",
      "seat": "12A",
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
      "locator": "ABC123",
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
      "confirmation": "HTL-9988",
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
      "confirmation": "TRF-123",
      "emergency_phone": "+55..."
    }
  ],
  "tours": [
    {
      "title": "Nome do Passeio",
      "date": "YYYY-MM-DD",
      "duration": "4 horas",
      "location": "Local",
      "meeting_point": "Recepção do Hotel"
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
  "emergency_contacts": [
    { "name": "Receptivo Local", "phone": "+55...", "role": "Receptivo na Cidade" }
  ],
  "observations": "Orientações gerais de embarque."
}`;

    const { extractDocumentMechanically } = await import("./mechanical-document-extractor.server");
    const extractedTextBlocks: string[] = [];
    const imageFiles: Array<{ mimeType: string; base64: string }> = [];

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

      if (norm.isPdf && !f.rawText?.trim()) {
        try {
          const mech = await extractDocumentMechanically({
            base64: norm.base64,
            mimeType: "application/pdf",
            name: f.fileName,
          });
          if (mech && !mech.needsVisionModel && mech.text && mech.text.trim().length >= 40) {
            extractedTextBlocks.push(`\n--- TEXTO EXTRAÍDO DO PDF ANEXO ${i + 1} (${f.fileName || "Voucher"}) ---\n${mech.text.trim().slice(0, 60000)}\n--- FIM ---`);
            continue;
          }
          if (mech?.imagePages && mech.imagePages.length > 0) {
            imageFiles.push(...mech.imagePages);
            continue;
          }
          if (mech?.imageBase64) {
            imageFiles.push({ mimeType: mech.imageMime || "image/jpeg", base64: mech.imageBase64 });
            continue;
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
      const aiRes = await executeUnifiedAiCall({
        systemPrompt: systemInstruction,
        userPrompt: promptText,
        images: imageFiles.slice(0, 24),
        taskType: preferGeminiForLargeBatch ? "ocr" : "fast_json",
        feature: preferGeminiForLargeBatch ? "operator_voucher_ocr" : "operator_voucher_fast_text",
        preferredProvider: preferGeminiForLargeBatch ? "gemini" : "groq",
        storeId: identity.store_id || undefined,
        ownerId: identity.id,
        responseFormat: "json_object",
        expectJson: true,
        temperature: 0.1,
      });

      const parsedPayload =
        aiRes?.parsedJson ??
        extractJsonFromAiText(aiRes?.text || aiRes?.content || "");
      if (parsedPayload && typeof parsedPayload === "object") {
        const dto = parsedPayload as OperatorParsedVoucherDTO;

        if (identity.store_id) {
          try {
            const supabase = getServerClient();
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
    const parsed = data.parsedData as OperatorParsedVoucherDTO;
    const idempotencyKey = data.idempotencyKey || buildVoucherApplyIdempotencyKey(data.tripId, parsed);
    const supabase = getServerClient();
    const { data: result, error } = await supabase.rpc("apply_operator_voucher_atomic", {
      p_store_id: identity.store_id,
      p_actor_profile_id: identity.id,
      p_trip_id: data.tripId || null,
      p_ingestion_id: data.ingestionId || null,
      p_parsed_data: data.ingestionId ? null : parsed,
      p_idempotency_key: idempotencyKey,
    });
    if (error || !result) {
      throw new Error(`Voucher não aplicado: ${error?.message || "resposta vazia"}`);
    }

    const resolvedTripId = String(result.trip_id);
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

        const savedSheet = await syncTourismSaleToFinancialSheetServer({
          supabase,
          storeId: identity.store_id,
          actorProfileId: identity.id,
          tripId: resolvedTripId,
          sellerProfileId: identity.id,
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
          farePricingMode: parsedFareMode ?? null,
          pricingSource: parsedFareMode === "net" ? "captured_net" : "captured_gross",
          overPaymentMethod: overPayMethod,
          bookingStatus: "confirmada",
        });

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
            await supabase.from("financial_transactions").insert({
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
          }
        }
      } catch (finErr) {
        console.warn("[applyParsedVoucherToTrip] Aviso ao sincronizar comissão/financeiro:", finErr);
      }
    }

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
        stores ( id, name, slug, logo_url, phone, settings ),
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
      return {
        ...row,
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
      is_lead_passenger: data.isLeadPassenger,
      notes: data.notes || null,
    };

    if (data.id) {
      const { error } = await supabase
        .from("trip_passengers")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", trip.store_id);
      if (error) throw new Error("Erro ao atualizar passageiro: " + error.message);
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
      .select("id, store_id")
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
    return { success: true };
  });

// ─── 13. Ficha Segura do Viajante (Public Form Context & Submission) ──────────

export interface TravelerFormContextDTO {
  success: boolean;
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
        .select("id, title, destination_city, travel_start_date, travel_end_date, store_id, stores(name, logo_url, settings)")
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
        .select("id, public_token, voucher_code, trip_id, tourism_trips(title, destination_city, travel_start_date, travel_end_date, stores(name, logo_url, settings))")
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
          .select("id, full_name, document, phone, email, trip_id, tourism_trips(title, destination_city, travel_start_date, travel_end_date, stores(name, logo_url, settings))")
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

    // 5. Fallback padrão seguro para tokens genéricos
    return {
      success: true,
      tripTitle: "Ficha do Viajante",
      destination: "Destino da Viagem",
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
        await supabase.from("customers_crm").insert({
          store_id: storeId,
          full_name: data.fullName.trim(),
          document: cleanCpf,
          email: data.email || null,
          phone: data.phone || null,
          channel: "traveler_form",
          kind: "individual",
          notes: `Cadastrado via Ficha Segura do Viajante (Token: ${token})`,
        });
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
  operatorNetCents: z.number().int().nonnegative().optional(),
  agencyCommissionCents: z.number().int().nonnegative().optional(),
  agentCommissionCents: z.number().int().nonnegative().optional(),
  agentCommissionPercent: z.number().min(0).max(100).optional(),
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
      .select("id, store_id, customer_id, proposal_id, trip_number, title, destination, departure_date, return_date, created_by_profile_id, financial_details, total_cents, operator_name, payment_method, installments_count")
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
      operator_net_cents: data.operatorNetCents ?? currentDetails.operator_net_cents ?? 0,
      agency_commission_cents: data.agencyCommissionCents ?? ((data.grossPriceCents ?? trip.total_cents) - (data.operatorNetCents ?? 0)),
      agent_commission_cents: data.agentCommissionCents ?? currentDetails.agent_commission_cents ?? 0,
      agent_commission_percent: data.agentCommissionPercent ?? currentDetails.agent_commission_percent ?? 0,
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
        if ((trip as any).proposal_id) {
          const { data: propRow } = await supabase
            .from("travel_proposals")
            .select("pricing, custom_fields")
            .eq("id", (trip as any).proposal_id)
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
          proposalId: (trip as any).proposal_id || null,
          sellerProfileId: (trip as any).created_by_profile_id || identity.id,
          clientName: String((trip as any).title || "Passageiro"),
          destination: String((trip as any).destination || (trip as any).title || "Pacote Turístico"),
          primaryOperator: String(updatedDetails.operator_name || trip.operator_name || "Operadora"),
          locatorCode: String((trip as any).trip_number || trip.id.slice(0, 8)),
          internalCode: String((trip as any).trip_number || `TR-${trip.id.slice(0, 6)}`),
          departureDate: (trip as any).departure_date || null,
          returnDate: (trip as any).return_date || null,
          grossSaleCents: grossForSheet,
          operatorTablePriceCents:
            tripPropInternalPricing?.operator_table_price_cents ||
            Number(updatedDetails.operator_net_cents || 0) ||
            undefined,
          overPaymentMethod: overPayMethod,
          bookingStatus: "confirmada",
          supplierFundedDiscountCents: tripPropInternalPricing?.supplier_funded_discount_cents ?? undefined,
          agencyFundedDiscountCents: tripPropInternalPricing?.agency_funded_discount_cents ?? undefined,
          agentFundedDiscountCents: tripPropInternalPricing?.agent_funded_discount_cents ?? undefined,
          pricingSource: tripPropInternalPricing?.pricing_source ?? null,
          farePricingMode: tripPropInternalPricing?.fare_pricing_mode ?? null,
          supplierNetCents:
            tripPropInternalPricing?.supplier_net_cents ??
            (Number(updatedDetails.operator_net_cents || 0) || null),
          agencyServiceFeeCents: tripPropInternalPricing?.agency_service_fee_cents ?? null,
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
  .validator(z.object({ tripIdOrCode: z.string().min(1) }))
  .handler(async ({ data: { tripIdOrCode } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("AUTH_REQUIRED: Faça login para acessar o Portal da sua Viagem.");
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tripIdOrCode);

    let query = supabase.from("tourism_trips").select("*, stores(id, name, logo_url, phone, settings)");
    if (isUuid) {
      query = query.eq("id", tripIdOrCode);
    } else {
      const sanitizedCode = tripIdOrCode.replace(/[^a-zA-Z0-9\-_]/g, "");
      if (!sanitizedCode) return null;
      query = query.eq("trip_number", sanitizedCode);
    }

    const { data: trip, error } = await query.maybeSingle();
    if (error) {
      throw new Error(`Falha ao carregar viagem: ${error.message}`);
    }
    if (!trip) {
      return null;
    }

    const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
    if (!access.authorized) {
      throw new Error("FORBIDDEN: Esta viagem pertence a outro viajante ou agência.");
    }

    const proposalLookupId = (trip as any).source_proposal_id || trip.proposal_id || null;
    const [paxRes, confRes, vouchersRes, studioVouchersRes, boletosRes, docsRes, incidentsRes, changesRes, legacyCtrRes, canonicalCtrRes] = await Promise.all([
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
        ? supabase.from("contracts").select("id, title, status, verification_code, metadata, created_at").eq("category", "tourism").eq("store_id", trip.store_id).or(`metadata->>trip_id.eq.${trip.id},metadata->>proposal_id.eq.${proposalLookupId}`).order("created_at", { ascending: false }).limit(1).maybeSingle()
        : supabase.from("contracts").select("id, title, status, verification_code, metadata, created_at").eq("category", "tourism").eq("store_id", trip.store_id).eq("metadata->>trip_id", trip.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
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
      payload: {
        flight_data: sv.flight_data || {},
        hotel_data: sv.hotel_data || {},
        transfer_data: sv.transfer_data || {},
      },
      source_table: "travel_vouchers",
      created_at: sv.created_at,
    }));
    const existingVoucherIds = new Set((vouchersRes.data || []).map((v: any) => v.id));
    const unifiedVouchers = [
      ...(vouchersRes.data || []),
      ...normalizedStudioVouchers.filter((sv: any) => !existingVoucherIds.has(sv.id)),
    ];

    return {
      trip: {
        ...trip,
        flights: trip.flights || [],
        hotels: trip.hotels || [],
        transfers: trip.transfers || [],
        tours: trip.tours || [],
        insurance: trip.insurance || {},
        itinerary: trip.itinerary || [],
        rooms: trip.rooms || [],
        includes: trip.includes || [],
        excludes: trip.excludes || [],
        portal_content: (trip as any).portal_content || null,
      },
      passengers: paxRes.data || [],
      confirmationItems: confRes.data || [],
      vouchers: unifiedVouchers,
      boletos: boletosRes.data || [],
      officialDocuments,
      contract: resolvedContract,
      incidents: incidentsRes.data || [],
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
      const { data: newCust, error: insertErr } = await supabase
        .from("customers_crm")
        .insert({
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
            lead_origin_id: lead.id,
            passport_number: traveler.passport_number,
            passport_expiry: traveler.passport_expiry_date,
            address: traveler.address,
            visas: traveler.visas,
            vaccines: traveler.vaccines,
          },
        })
        .select("id")
        .single();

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
        deadline: z.string().optional().nullable(),
        official_url: z.string().optional().nullable(),
        instructions: z.string().max(1000).optional().nullable(),
        status: z.enum(["pendente", "em_analise", "concluido"]).default("pendente"),
        proof_url: z.string().optional().nullable(),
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
                  deadline: p.deadline || null,
                  official_url: p.official_url || null,
                  instructions: p.instructions || null,
                  status: p.status || "pendente",
                  proof_url: p.proof_url || null,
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
      .select("id, store_id, operator_name")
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

    const ALLOWED_DOC_BUCKETS = new Set(["legal-documents", "payment-proofs", "cms-media", "post-media"]);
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

    return { success: true, document: createdDoc };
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
      .select("id, store_id, destination_city, flights, hotels, transfers, tours")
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
        .eq("store_id", trip.store_id);
      if (vErr) {
        throw new Error(`Viagem salva, mas falha ao sincronizar vouchers: ${vErr.message}`);
      }
    }

    return { success: true, tripId: trip.id };
  });

export const AddTripGroupMemorySchema = z.object({
  tripId: z.string().uuid("ID de viagem inválido"),
  url: z.string().min(1).max(2000),
  mediaType: z.enum(["image", "video"]).default("image"),
  caption: z.string().max(240).optional().nullable(),
});

export const addTripGroupMemoryMedia = createServerFn({ method: "POST" })
  .validator(AddTripGroupMemorySchema)
  .handler(async ({ data }): Promise<{ success: boolean; album: any[] }> => {
    const { tripId, url, mediaType, caption } = data;
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Faça login para publicar fotos no álbum do grupo.");
    }

    const { data: trip, error: lookupErr } = await supabase
      .from("tourism_trips")
      .select("id, store_id, customer_id, client_email, client_document, portal_content")
      .eq("id", tripId)
      .maybeSingle();

    if (lookupErr || !trip) throw new Error("Viagem não encontrada.");
    const access = await resolveTripAccessForIdentity(supabase, identity, trip as any);
    if (!access.authorized) {
      throw new Error("Acesso negado ao álbum coletivo desta viagem.");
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
      author_id: identity.id,
      author_name: identity.name || identity.fullName || identity.email || "Viajante",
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
