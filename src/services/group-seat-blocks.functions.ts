/**
 * group-seat-blocks.functions.ts — BFF for Wholesale Airline Seat Blocks,
 * Group Pricing Models, Internal Installments (no SPC), and D-70/D-65 alerts.
 * Strictly additive alongside `group-tours.functions.ts`.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  buildGroupInstallmentSchedule,
  calculateWholesaleGroupPricing,
  CANONICAL_GROUP_FINANCING_CLAUSES,
  computeDelinquencyRuleDates,
} from "@/lib/tourism/wholesale-group-pricing";

const AirlineCodeSchema = z.enum(["GOL", "LATAM", "AZUL", "VOEPASS", "OTHER"]);
const SeatBlockStatusSchema = z.enum([
  "draft",
  "confirmed",
  "on_sale",
  "nominated",
  "closed",
  "cancelled",
]);

export const listTravelSeatBlocks = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      groupTourId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para listar bloqueios aéreos.");
    }

    const supabase = getServerClient();
    let query = supabase
      .from("travel_seat_blocks")
      .select("*")
      .eq("store_id", targetStoreId)
      .order("departure_date", { ascending: true });

    if (data.groupTourId) {
      query = query.eq("group_tour_id", data.groupTourId);
    }

    const { data: rows, error } = await query;
    if (error) {
      throw new Error(`Falha ao listar bloqueios aéreos: ${error.message}`);
    }
    return rows ?? [];
  });

export const upsertTravelSeatBlock = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      storeId: z.string().uuid().optional(),
      groupTourId: z.string().uuid().optional().nullable(),
      airlineCode: AirlineCodeSchema,
      flightCode: z.string().max(32).optional().nullable(),
      originIata: z.string().length(3),
      destinationIata: z.string().length(3),
      departureDate: z.string().optional().nullable(),
      returnDate: z.string().optional().nullable(),
      fareClass: z.string().max(8).optional(),
      totalSeats: z.number().int().min(1).max(1000),
      soldSeats: z.number().int().min(0).max(1000).optional(),
      unitCostCents: z.number().int().min(0),
      nominationDeadline: z.string().optional().nullable(),
      paymentDeadline: z.string().optional().nullable(),
      blockPnr: z.string().max(32).optional().nullable(),
      specialConditions: z.string().max(4000).optional().nullable(),
      proposalFileUrl: z
        .string()
        .max(2048)
        .refine((u) => /^https?:\/\//i.test(u.trim()), {
          message: "URL deve iniciar com http:// ou https://",
        })
        .optional()
        .nullable(),
      proposalFileName: z.string().max(255).optional().nullable(),
      status: SeatBlockStatusSchema.optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para gerenciar bloqueios aéreos.");
    }

    const supabase = getServerClient();

    if (data.groupTourId) {
      const { data: tourOwner } = await supabase
        .from("travel_group_tours")
        .select("id")
        .eq("id", data.groupTourId)
        .eq("store_id", targetStoreId)
        .maybeSingle();
      if (!tourOwner) {
        throw new Error("Grupo/excursão não pertence a esta loja.");
      }
    }

    if (data.id) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (data.groupTourId !== undefined) patch.group_tour_id = data.groupTourId;
      if (data.airlineCode !== undefined) patch.airline_code = data.airlineCode;
      if (data.flightCode !== undefined) patch.flight_code = data.flightCode?.trim() || null;
      if (data.originIata !== undefined) patch.origin_iata = data.originIata.toUpperCase();
      if (data.destinationIata !== undefined) patch.destination_iata = data.destinationIata.toUpperCase();
      if (data.departureDate !== undefined) patch.departure_date = data.departureDate || null;
      if (data.returnDate !== undefined) patch.return_date = data.returnDate || null;
      if (data.fareClass !== undefined) patch.fare_class = (data.fareClass || "Y").toUpperCase();
      if (data.totalSeats !== undefined) patch.total_seats = data.totalSeats;
      if (data.soldSeats !== undefined) patch.sold_seats = Math.min(data.soldSeats, data.totalSeats);
      if (data.unitCostCents !== undefined) patch.unit_cost_cents = data.unitCostCents;
      if (data.nominationDeadline !== undefined) patch.nomination_deadline = data.nominationDeadline || null;
      if (data.paymentDeadline !== undefined) patch.payment_deadline = data.paymentDeadline || null;
      if (data.blockPnr !== undefined) patch.block_pnr = data.blockPnr?.trim().toUpperCase() || null;
      if (data.specialConditions !== undefined) patch.special_conditions = data.specialConditions?.trim() || null;
      if (data.proposalFileUrl !== undefined) patch.proposal_file_url = data.proposalFileUrl?.trim() || null;
      if (data.proposalFileName !== undefined) patch.proposal_file_name = data.proposalFileName?.trim() || null;
      if (data.status !== undefined) patch.status = data.status;

      const { data: updated, error } = await supabase
        .from("travel_seat_blocks")
        .update(patch)
        .eq("id", data.id)
        .eq("store_id", targetStoreId)
        .select("*")
        .single();
      if (error) throw new Error(`Falha ao atualizar bloqueio aéreo: ${error.message}`);
      return updated;
    }

    const payload = {
      store_id: targetStoreId,
      group_tour_id: data.groupTourId ?? null,
      airline_code: data.airlineCode,
      flight_code: data.flightCode?.trim() || null,
      origin_iata: data.originIata.toUpperCase(),
      destination_iata: data.destinationIata.toUpperCase(),
      departure_date: data.departureDate || null,
      return_date: data.returnDate || null,
      fare_class: (data.fareClass || "Y").toUpperCase(),
      total_seats: data.totalSeats,
      sold_seats: Math.min(data.soldSeats ?? 0, data.totalSeats),
      unit_cost_cents: data.unitCostCents,
      nomination_deadline: data.nominationDeadline || null,
      payment_deadline: data.paymentDeadline || null,
      block_pnr: data.blockPnr?.trim().toUpperCase() || null,
      special_conditions: data.specialConditions?.trim() || null,
      proposal_file_url: data.proposalFileUrl?.trim() || null,
      proposal_file_name: data.proposalFileName?.trim() || null,
      status: data.status ?? "draft",
      updated_at: new Date().toISOString(),
    };

    const { data: inserted, error } = await supabase
      .from("travel_seat_blocks")
      .insert({ ...payload, created_by: identity.id })
      .select("*")
      .single();
    if (error) throw new Error(`Falha ao criar bloqueio aéreo: ${error.message}`);
    return inserted;
  });

export const saveGroupWholesalePricingModel = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      groupTourId: z.string().uuid(),
      seatBlockId: z.string().uuid().optional().nullable(),
      airfareCents: z.number().int().min(0),
      boardingTaxCents: z.number().int().min(0),
      hotelPerNightCents: z.number().int().min(0),
      nights: z.number().int().min(0).max(120),
      transferCents: z.number().int().min(0),
      toursCents: z.number().int().min(0),
      insuranceCents: z.number().int().min(0),
      otherCents: z.number().int().min(0).optional(),
      markupBps: z.number().int().min(0).max(50000),
      delinquencyReserveBps: z.number().int().min(0).max(10000).optional(),
      installmentAdminFeeBps: z.number().int().min(0).max(10000).optional(),
      flexibleTravelAddonBps: z.number().int().min(0).max(10000).optional(),
      downPaymentBps: z.number().int().min(0).max(10000).optional(),
      maxInstallments: z.number().int().min(1).max(24),
      totalSeats: z.number().int().min(1).max(1000),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para precificação wholesale.");
    }

    const calc = calculateWholesaleGroupPricing({
      airfareCents: data.airfareCents,
      boardingTaxCents: data.boardingTaxCents,
      hotelPerNightCents: data.hotelPerNightCents,
      nights: data.nights,
      transferCents: data.transferCents,
      toursCents: data.toursCents,
      insuranceCents: data.insuranceCents,
      otherCents: data.otherCents ?? 0,
      markupBps: data.markupBps,
      delinquencyReserveBps: data.delinquencyReserveBps ?? 1500,
      installmentAdminFeeBps: data.installmentAdminFeeBps ?? 0,
      flexibleTravelAddonBps: data.flexibleTravelAddonBps ?? 1500,
      downPaymentBps: data.downPaymentBps ?? 1500,
      maxInstallments: data.maxInstallments,
      totalSeats: data.totalSeats,
    });

    const supabase = getServerClient();
    const { data: tourOwner } = await supabase
      .from("travel_group_tours")
      .select("id")
      .eq("id", data.groupTourId)
      .eq("store_id", targetStoreId)
      .maybeSingle();
    if (!tourOwner) {
      throw new Error("Grupo/excursão não pertence a esta loja.");
    }
    if (data.seatBlockId) {
      const { data: blockOwner } = await supabase
        .from("travel_seat_blocks")
        .select("id")
        .eq("id", data.seatBlockId)
        .eq("store_id", targetStoreId)
        .maybeSingle();
      if (!blockOwner) {
        throw new Error("Bloqueio aéreo não pertence a esta loja.");
      }
    }

    const { data: saved, error } = await supabase
      .from("travel_group_pricing_models")
      .upsert(
        {
          store_id: targetStoreId,
          group_tour_id: data.groupTourId,
          seat_block_id: data.seatBlockId ?? null,
          airfare_cents: data.airfareCents,
          boarding_tax_cents: data.boardingTaxCents,
          hotel_per_night_cents: data.hotelPerNightCents,
          nights: data.nights,
          transfer_cents: data.transferCents,
          tours_cents: data.toursCents,
          insurance_cents: data.insuranceCents,
          other_cents: data.otherCents ?? 0,
          markup_bps: data.markupBps,
          delinquency_reserve_bps: data.delinquencyReserveBps ?? 1500,
          installment_admin_fee_bps: data.installmentAdminFeeBps ?? 0,
          flexible_travel_addon_bps: data.flexibleTravelAddonBps ?? 1500,
          down_payment_bps: data.downPaymentBps ?? 1500,
          max_installments: data.maxInstallments,
          unit_cost_cents: calc.unitCostCents,
          base_price_cents: calc.basePriceCents,
          final_price_cents: calc.finalPriceCents,
          price_with_flexible_cents: calc.priceWithFlexibleCents,
          down_payment_cents: calc.downPaymentCents,
          installment_amount_cents: calc.installmentAmountCents,
          break_even_seats: calc.breakEvenSeats,
          clause_codes: CANONICAL_GROUP_FINANCING_CLAUSES.map((c) => c.code),
          updated_by: identity.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,group_tour_id" },
      )
      .select("*")
      .single();

    if (error) {
      throw new Error(`Falha ao salvar precificação wholesale: ${error.message}`);
    }
    return { model: saved, calculation: calc, clauses: CANONICAL_GROUP_FINANCING_CLAUSES };
  });

export const generateGroupInstallmentPlan = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      groupTourId: z.string().uuid(),
      seatReservationId: z.string().uuid().optional().nullable(),
      enrollmentRef: z.string().max(120).optional().nullable(),
      customerId: z.string().uuid().optional().nullable(),
      contractId: z.string().uuid().optional().nullable(),
      finalPriceCents: z.number().int().min(1),
      downPaymentBps: z.number().int().min(0).max(10000),
      installmentsCount: z.number().int().min(1).max(24),
      firstDueDateIso: z.string().min(10),
      departureDateIso: z.string().min(10).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para gerar carnê do grupo.");
    }

    const schedule = buildGroupInstallmentSchedule({
      finalPriceCents: data.finalPriceCents,
      downPaymentBps: data.downPaymentBps,
      installmentsCount: data.installmentsCount,
      firstDueDateIso: data.firstDueDateIso,
    });

    const ruleDates = data.departureDateIso
      ? computeDelinquencyRuleDates(data.departureDateIso)
      : null;

    const supabase = getServerClient();
    const { data: tourOwner } = await supabase
      .from("travel_group_tours")
      .select("id")
      .eq("id", data.groupTourId)
      .eq("store_id", targetStoreId)
      .maybeSingle();
    if (!tourOwner) {
      throw new Error("Grupo/excursão não pertence a esta loja.");
    }
    if (data.customerId) {
      const { data: customerOwner } = await supabase
        .from("customers_crm")
        .select("id")
        .eq("id", data.customerId)
        .eq("store_id", targetStoreId)
        .maybeSingle();
      if (!customerOwner) {
        throw new Error("Cliente não pertence a esta loja.");
      }
    }
    if (data.contractId) {
      const { data: contractOwner } = await supabase
        .from("contracts")
        .select("id")
        .eq("id", data.contractId)
        .eq("store_id", targetStoreId)
        .maybeSingle();
      if (!contractOwner) {
        throw new Error("Contrato não pertence a esta loja.");
      }
    }

    if (data.seatReservationId) {
      const { data: seatOwner } = await supabase
        .from("group_tour_seat_reservations")
        .select("id")
        .eq("id", data.seatReservationId)
        .eq("store_id", targetStoreId)
        .maybeSingle();
      if (!seatOwner) {
        throw new Error("Reserva de assento não pertence a esta loja.");
      }
    }

    const inserts = schedule.map((row) => ({
      store_id: targetStoreId,
      group_tour_id: data.groupTourId,
      seat_reservation_id: data.seatReservationId ?? null,
      enrollment_ref: data.enrollmentRef?.trim() || null,
      customer_id: data.customerId ?? null,
      contract_id: data.contractId ?? null,
      installment_number: row.installmentNumber,
      label: row.label,
      due_date: row.dueDate,
      amount_cents: row.amountCents,
      status: "pending",
      notes: ruleDates
        ? `Régua automática: D-70 ${ruleDates.d70WarningDate} | D-65 (Cláusula T2) ${ruleDates.d65BreachDate}`
        : null,
    }));

    const { data: created, error } = await supabase
      .from("travel_group_installments")
      .insert(inserts)
      .select("*");

    if (error) {
      throw new Error(`Falha ao gerar carnê do grupo: ${error.message}`);
    }
    return { installments: created ?? [], ruleDates };
  });
