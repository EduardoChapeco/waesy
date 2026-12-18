/**
 * group-tour-seats-and-closing.functions.ts
 * BFF canônico para:
 * - Lock atômico de poltronas (15 min TTL) sem conflitos
 * - Taxa opcional de marcação de assento (gratuito ou pago)
 * - Reserva manual pelo vendedor com emissão imediata de voucher
 * - RBAC estrito (vendedor vê só seus clientes e não vê custos/financeiro da agência)
 * - Integração automática com Caixa da Viagem + Caixa Central
 * - Fechamento Mensal por Viagem (competence_month YYYY-MM, restrito a Gestor/Financeiro)
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  assertStoreAccess,
  getServerIdentity,
  MANAGER_ROLES,
  STAFF_ROLES,
} from "@/lib/server-access";
import {
  maskSeatReservationForViewer,
  resolveSeatFeeCents,
  type SeatPricingPolicy,
  type SeatReservationRecord,
  type SeatViewerRole,
  type VehicleLayoutSnapshot,
} from "@/lib/tourism/bus-seat-engine";
import { syncTourismSaleToFinancialSheetServer } from "@/services/travel-commissions-unified.functions";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  normalizePaymentMethod,
  summarizeTenders,
  toTourCashMethod,
  validateTenders,
  type PaymentTender,
} from "@/lib/payments/tender";

function isManagerOrFinanceRole(role?: string | null, isPlatformAdmin?: boolean): boolean {
  if (isPlatformAdmin) return true;
  if (!role) return false;
  return (MANAGER_ROLES as readonly string[]).includes(role) || role === "finance";
}

function generateVoucherCode(tourId: string, seatNumber: number): string {
  const prefix = tourId.replace(/-/g, "").slice(0, 4).toUpperCase();
  const rand = globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `WSY-${prefix}-P${String(seatNumber).padStart(2, "0")}-${rand}`;
}

function deriveCompetenceMonth(departureDate?: string | null): string {
  if (departureDate && /^\d{4}-\d{2}/.test(departureDate)) {
    return departureDate.slice(0, 7);
  }
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Sincroniza o array legado `travel_group_tours.seats` a partir de uma confirmação ou cancelamento,
 * preservando compatibilidade com manifesto ANTT e telas de embarque existentes.
 */
async function syncLegacySeatsJsonb(
  db: ReturnType<typeof getServerClient>,
  tourId: string,
  seatUpdates: Array<{
    seatNumber: number;
    status: "free" | "reserved";
    passengerName?: string | null;
    passengerDocument?: string | null;
    passengerPhone?: string | null;
    boardingPoint?: string | null;
  }>,
) {
  const { data: tourRow } = await db
    .from("tourism_experiences")
    .select("seats")
    .eq("id", tourId)
    .maybeSingle();

  const currentSeats = Array.isArray(tourRow?.seats) ? [...tourRow.seats] : [];
  if (currentSeats.length === 0) return;

  const updateMap = new Map(seatUpdates.map((u) => [u.seatNumber, u]));
  const nextSeats = currentSeats.map((s: any) => {
    const upd = updateMap.get(Number(s.seat_number));
    if (!upd) return s;
    return {
      ...s,
      status: upd.status,
      passenger_name: upd.status === "reserved" ? upd.passengerName || null : null,
      passenger_document: upd.status === "reserved" ? upd.passengerDocument || null : null,
      passenger_phone: upd.status === "reserved" ? upd.passengerPhone || null : null,
      boarding_point: upd.status === "reserved" ? upd.boardingPoint || null : null,
    };
  });

  const availableCount = nextSeats.filter(
    (s: any) => s.status === "free" || s.status === "available",
  ).length;

  await db
    .from("tourism_experiences")
    .update({
      seats: nextSeats,
      available_seats: availableCount,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tourId);
}

// ─── 1. Listar Reservas de Assentos com RBAC & Auto-Expiração de Holds ────────

export const listGroupTourSeatReservationsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      scope: z.enum(["workspace", "public"]).default("workspace"),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();

    // 1. Liberar holds expirados (> 15 min) antes de ler
    await db.rpc("release_expired_group_tour_seat_holds", { p_tour_id: data.tourId });

    // 2. Determinar papel do visualizador para mascaramento RBAC + validação estrita de tenant (P1-2)
    let viewerRole: SeatViewerRole = "public";
    let viewerProfileId: string | null = null;
    let canViewFinancials = false;
    let scopedStoreId: string | null = null;

    try {
      const identity = await getServerIdentity();
      viewerProfileId = identity.id || null;
      if (data.scope === "workspace") {
        assertStoreAccess(identity, STAFF_ROLES);
        scopedStoreId = identity.store_id || null;
        if (isManagerOrFinanceRole(identity.role, identity.isPlatformAdmin)) {
          viewerRole = "manager";
          canViewFinancials = true;
        } else {
          viewerRole = "seller";
          canViewFinancials = false;
        }
      } else if (identity.id) {
        viewerRole = "customer";
      }
    } catch {
      if (data.scope === "workspace") {
        throw new Error("Acesso negado ao mapa operacional de assentos.");
      }
      viewerRole = "public";
    }

    if (data.scope === "workspace" && scopedStoreId) {
      const { data: tourCheck } = await db
        .from("tourism_experiences")
        .select("id, store_id")
        .eq("id", data.tourId)
        .eq("store_id", scopedStoreId)
        .maybeSingle();
      if (!tourCheck) {
        throw new Error("Excursão não encontrada para esta agência.");
      }
    }

    // Colunas explícitas (nunca retorna hold_session_token)
    let resQuery = db
      .from("group_tour_seat_reservations")
      .select(
        "id, store_id, tour_id, seat_number, seat_label, deck, seat_category, seat_fee_cents, package_price_cents, total_amount_cents, amount_paid_cents, status, payment_status, payment_method, booking_source, hold_expires_at, seller_profile_id, customer_profile_id, passenger_name, passenger_document, passenger_phone, passenger_email, boarding_point, voucher_code, voucher_issued_at",
      )
      .eq("tour_id", data.tourId)
      .in("status", ["held", "confirmed", "boarded"])
      .order("seat_number", { ascending: true });

    if (data.scope === "workspace" && scopedStoreId) {
      resQuery = resQuery.eq("store_id", scopedStoreId);
    }

    const { data: rows, error } = await resQuery;

    if (error) throw new Error(`Erro ao carregar reservas de assentos: ${error.message}`);

    const masked = (rows || []).map((row: any) =>
      maskSeatReservationForViewer(row as SeatReservationRecord, viewerRole, viewerProfileId),
    );

    if (data.scope === "workspace" && scopedStoreId) {
      const visibleIds = masked.filter((r) => !r.masked_for_seller && r.id).map((r) => r.id);
      if (visibleIds.length > 0) {
        const { data: payRows } = await db
          .from("group_tour_reservation_payments")
          .select("id, reservation_id, method, status, amount_cents, installments, due_date")
          .eq("store_id", scopedStoreId)
          .in("reservation_id", visibleIds)
          .in("status", ["paid", "pending", "billed"]);

        if (Array.isArray(payRows) && payRows.length > 0) {
          const byRes = new Map<string, any[]>();
          for (const p of payRows) {
            const arr = byRes.get(p.reservation_id) || [];
            arr.push(p);
            byRes.set(p.reservation_id, arr);
          }
          for (const item of masked) {
            const list = byRes.get(item.id);
            if (list && list.length > 0) {
              item.tenders = list;
            }
          }
        }
      }
    }

    return {
      reservations: masked,
      viewerRole,
      canViewFinancials,
      viewerProfileId,
    };
  });

// ─── 2. Hold Atômico de 15 Minutos (Checkout ou Vendedor) ─────────────────────

export const holdGroupTourSeatsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      seatNumbers: z.array(z.number().int().positive()).min(1).max(10),
      holdSessionToken: z.string().min(8).max(128),
      holdMinutes: z.number().int().min(5).max(30).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();

    let customerProfileId: string | null = null;
    let sellerProfileId: string | null = null;

    try {
      const identity = await getServerIdentity();
      if (identity.id) {
        if ((STAFF_ROLES as readonly string[]).includes(identity.role || "")) {
          sellerProfileId = identity.id;
        } else {
          customerProfileId = identity.id;
        }
      }
    } catch {
      // Visitante autenticado ou sessão de checkout com token
    }

    const { data: result, error } = await db.rpc("hold_group_tour_seats_atomic", {
      p_tour_id: data.tourId,
      p_seat_numbers: data.seatNumbers,
      p_hold_session_token: data.holdSessionToken,
      p_customer_profile_id: customerProfileId,
      p_seller_profile_id: sellerProfileId,
      p_hold_minutes: data.holdMinutes ?? 15,
    });

    if (error) throw new Error(`Falha ao reservar temporariamente poltronas: ${error.message}`);

    const parsed = (result || {}) as {
      success?: boolean;
      error?: string;
      conflict_seats?: number[];
      held_ids?: string[];
      hold_expires_at?: string;
      hold_minutes?: number;
    };

    if (!parsed.success) {
      return {
        success: false as const,
        error: parsed.error || "SEAT_CONFLICT",
        conflictSeats: parsed.conflict_seats || [],
      };
    }

    return {
      success: true as const,
      heldIds: parsed.held_ids || [],
      holdExpiresAt: parsed.hold_expires_at || null,
      holdMinutes: parsed.hold_minutes || 15,
    };
  });

export const releaseGroupTourSeatHoldFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      holdSessionToken: z.string().min(8).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const { data: released, error } = await db.rpc("release_group_tour_seat_hold", {
      p_tour_id: data.tourId,
      p_hold_session_token: data.holdSessionToken,
    });
    if (error) {
      console.error("[releaseGroupTourSeatHoldFn]", error);
      return { success: false as const, releasedCount: 0 };
    }
    return { success: true as const, releasedCount: Number(released || 0) };
  });

// ─── 3. Reserva Manual pelo Vendedor (com Voucher & Lançamento em Caixa) ──────

export const createManualSeatReservationFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      seatNumber: z.number().int().positive(),
      seatLabel: z.string().min(1).max(20).optional(),
      deck: z.number().int().min(1).max(2).default(1),
      seatCategory: z.string().optional(),
      passengerName: z.string().min(2, "Nome do passageiro obrigatório"),
      passengerDocument: z.string().optional().nullable(),
      passengerPhone: z.string().optional().nullable(),
      passengerEmail: z.string().email().optional().or(z.literal("")).nullable(),
      passengerBirthDate: z.string().optional().nullable(),
      documentType: z.string().optional().nullable(),
      documentExpiry: z.string().optional().nullable(),
      documentStatus: z.enum(["missing", "valid", "warning_6m", "expired"]).optional().nullable(),
      ocrMetadata: z.record(z.string(), z.any()).optional().nullable(),
      leadId: z.string().uuid().optional().nullable(),
      customerId: z.string().uuid().optional().nullable(),
      customerProfileId: z.string().uuid().optional().nullable(),
      chatThreadId: z.string().uuid().optional().nullable(),
      boardingPoint: z.string().optional().nullable(),
      paymentMethod: z.enum(["pix", "credit_card", "cash", "corporate_card", "carne", "other"]).default("pix"),
      paymentStatus: z.enum(["pending", "deposit_paid", "paid", "exempt"]).default("paid"),
      amountPaidCents: z.number().int().min(0).default(0),
      tenders: z
        .array(
          z.object({
            method: z.enum(PAYMENT_METHODS),
            amount_cents: z.number().int().positive(),
            status: z.enum(["paid", "pending", "billed"]).default("paid"),
            installments: z.number().int().min(1).max(48).optional(),
            due_date: z.string().optional().nullable(),
            financial_account_id: z.string().uuid().optional().nullable(),
            payer_name: z.string().max(160).optional().nullable(),
          }),
        )
        .max(10)
        .optional(),
      chargeSeatFee: z.boolean().default(true),
      customSeatFeeCents: z.number().int().min(0).optional(),
      syncWithCentralCash: z.boolean().default(true),
      notes: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
    const db = getServerClient();

    // 1. Expirar holds vencidos e buscar excursão do tenant
    await db.rpc("release_expired_group_tour_seat_holds", { p_tour_id: data.tourId });

    const { data: tour, error: tourErr } = await db
      .from("tourism_experiences")
      .select(
        "id, store_id, title, price_cents, seat_selection_mode, default_seat_fee_cents, seat_category_fees, departure_date",
      )
      .eq("id", data.tourId)
      .eq("store_id", identity.store_id)
      .single();

    if (tourErr || !tour) {
      throw new Error("Excursão não encontrada para esta agência.");
    }

    // 2. Verificar se já existe reserva ativa na poltrona
    const { data: existing } = await db
      .from("group_tour_seat_reservations")
      .select("id, seller_profile_id, status")
      .eq("tour_id", data.tourId)
      .eq("seat_number", data.seatNumber)
      .in("status", ["held", "confirmed", "boarded"])
      .maybeSingle();

    const isManager = isManagerOrFinanceRole(identity.role, identity.isPlatformAdmin);
    if (existing && existing.seller_profile_id !== identity.id && !isManager) {
      throw new Error("Esta poltrona já está reservada por outro vendedor.");
    }

    // 3. Calcular taxa de assento e total
    const policy: Partial<SeatPricingPolicy> = {
      seat_selection_mode: (tour.seat_selection_mode || "free") as any,
      default_seat_fee_cents: Number(tour.default_seat_fee_cents || 0),
      seat_category_fees: (tour.seat_category_fees || {}) as Record<string, number>,
    };
    const seatFeeCents = !data.chargeSeatFee
      ? 0
      : typeof data.customSeatFeeCents === "number"
        ? data.customSeatFeeCents
        : resolveSeatFeeCents({ category: data.seatCategory as any }, policy);

    const packagePriceCents = Number(tour.price_cents || 0);
    const totalAmountCents = packagePriceCents + seatFeeCents;

    // Formas de pagamento: lista nova (multi-forma) ou legado (1 método + 1 valor)
    const tenderList: PaymentTender[] = data.tenders?.length
      ? data.tenders.map((t) => ({ ...t, status: t.status }))
      : data.amountPaidCents > 0 && (data.paymentStatus === "paid" || data.paymentStatus === "deposit_paid")
        ? [{ method: normalizePaymentMethod(data.paymentMethod), amount_cents: data.amountPaidCents, status: "paid" as const }]
        : [];
    const tenderCheck = validateTenders(tenderList, totalAmountCents);
    if (!tenderCheck.ok) {
      throw new Error(tenderCheck.errors.join(" "));
    }
    const tenderSummary = summarizeTenders(tenderList, totalAmountCents);
    const effectiveAmountPaidCents = data.tenders?.length ? tenderSummary.paidCents : data.amountPaidCents;
    if (effectiveAmountPaidCents > totalAmountCents) {
      throw new Error("Valor recebido maior que o total da reserva.");
    }
    const effectivePaymentStatus = data.tenders?.length
      ? effectiveAmountPaidCents >= totalAmountCents && totalAmountCents > 0
        ? "paid"
        : effectiveAmountPaidCents > 0
          ? "deposit_paid"
          : "pending"
      : data.paymentStatus;
    const distinctMethods = Array.from(new Set(tenderList.map((t) => t.method)));
    const effectivePaymentMethod = data.tenders?.length
      ? distinctMethods.length === 1
        ? distinctMethods[0]
        : distinctMethods.length > 1
          ? "mixed"
          : data.paymentMethod
      : data.paymentMethod;
    const warnings: string[] = [];
    const voucherCode = generateVoucherCode(data.tourId, data.seatNumber);
    const seatLabel = data.seatLabel || `P-${String(data.seatNumber).padStart(2, "0")}`;
    const nowIso = new Date().toISOString();
    const resolvedDocStatus =
      data.documentStatus ||
      (data.passengerDocument?.trim() ? "valid" : "missing");

    let savedRow: any;
    if (existing) {
      const { data: updated, error: updErr } = await db
        .from("group_tour_seat_reservations")
        .update({
          seat_label: seatLabel,
          deck: data.deck,
          seat_category: data.seatCategory || "executivo",
          seat_fee_cents: seatFeeCents,
          package_price_cents: packagePriceCents,
          total_amount_cents: totalAmountCents,
          amount_paid_cents: effectiveAmountPaidCents,
          status: "confirmed",
          payment_status: effectivePaymentStatus,
          payment_method: effectivePaymentMethod,
          booking_source: "manual_seller",
          hold_expires_at: null,
          lead_id: data.leadId !== undefined ? data.leadId : undefined,
          customer_id: data.customerId !== undefined ? data.customerId : undefined,
          customer_profile_id: data.customerProfileId !== undefined ? data.customerProfileId : undefined,
          chat_thread_id: data.chatThreadId !== undefined ? data.chatThreadId : undefined,
          passenger_name: data.passengerName.trim(),
          passenger_document: data.passengerDocument?.trim() || null,
          passenger_phone: data.passengerPhone?.trim() || null,
          passenger_email: data.passengerEmail?.trim() || null,
          passenger_birth_date: data.passengerBirthDate?.trim() || null,
          document_type: data.documentType?.trim() || null,
          document_expiry: data.documentExpiry?.trim() || null,
          document_status: resolvedDocStatus,
          ocr_metadata: data.ocrMetadata !== undefined ? data.ocrMetadata : undefined,
          boarding_point: data.boardingPoint?.trim() || null,
          notes: data.notes?.trim() || null,
          voucher_code: voucherCode,
          voucher_issued_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (updErr) throw new Error(`Erro ao atualizar reserva manual: ${updErr.message}`);
      savedRow = updated;
    } else {
      const { data: inserted, error: insErr } = await db
        .from("group_tour_seat_reservations")
        .insert({
          store_id: identity.store_id,
          tour_id: data.tourId,
          seat_number: data.seatNumber,
          seat_label: seatLabel,
          deck: data.deck,
          seat_category: data.seatCategory || "executivo",
          seat_fee_cents: seatFeeCents,
          package_price_cents: packagePriceCents,
          total_amount_cents: totalAmountCents,
          amount_paid_cents: effectiveAmountPaidCents,
          status: "confirmed",
          payment_status: effectivePaymentStatus,
          payment_method: effectivePaymentMethod,
          booking_source: "manual_seller",
          seller_profile_id: identity.id,
          lead_id: data.leadId || null,
          customer_id: data.customerId || null,
          customer_profile_id: data.customerProfileId || null,
          chat_thread_id: data.chatThreadId || null,
          passenger_name: data.passengerName.trim(),
          passenger_document: data.passengerDocument?.trim() || null,
          passenger_phone: data.passengerPhone?.trim() || null,
          passenger_email: data.passengerEmail?.trim() || null,
          passenger_birth_date: data.passengerBirthDate?.trim() || null,
          document_type: data.documentType?.trim() || null,
          document_expiry: data.documentExpiry?.trim() || null,
          document_status: resolvedDocStatus,
          ocr_metadata: data.ocrMetadata || null,
          boarding_point: data.boardingPoint?.trim() || null,
          notes: data.notes?.trim() || null,
          voucher_code: voucherCode,
          voucher_issued_at: nowIso,
        })
        .select("*")
        .single();
      if (insErr) throw new Error(`Erro ao registrar reserva manual: ${insErr.message}`);
      savedRow = inserted;
    }

    // 4. Sincronizar cada forma de pagamento recebida no Caixa da Viagem + Caixa Central + group_tour_reservation_payments
    await db
      .from("group_tour_reservation_payments")
      .delete()
      .eq("reservation_id", savedRow.id)
      .eq("store_id", identity.store_id);

    const baseCashDesc = `Reserva Manual ${seatLabel} — ${data.passengerName.trim()}${
      seatFeeCents > 0 ? ` (inclui taxa assento)` : ""
    }`;
    let firstEntryId: string | null = null;
    let firstCentralId: string | null = null;
    const paymentRowsToInsert: any[] = [];

    for (let i = 0; i < tenderList.length; i++) {
      const t = tenderList[i];
      let entryId: string | null = null;
      let centralId: string | null = null;

      if (t.status === "paid") {
        const { data: cashRes, error: cashErr } = await db.rpc("record_group_tour_cash_entry", {
          p_store_id: identity.store_id,
          p_tour_id: data.tourId,
          p_entry_type: "inflow",
          p_category: "passenger_payment",
          p_description: `${baseCashDesc} · ${PAYMENT_METHOD_LABELS[t.method]}`,
          p_amount_cents: t.amount_cents,
          p_payment_method: toTourCashMethod(t.method),
          p_receipt_url: null,
          p_occurred_at: nowIso,
          p_sync_with_central_cash: data.syncWithCentralCash,
          p_idempotency_key: i === 0 ? savedRow.id : `${savedRow.id}:${i}`,
          p_actor_id: identity.id,
          p_actor_role: identity.role || "seller",
        });
        if (cashErr) {
          console.error("[createManualSeatReservationFn] Falha no caixa:", cashErr.message);
          warnings.push(`Lançamento de caixa (${PAYMENT_METHOD_LABELS[t.method]}) não registrado.`);
        } else {
          entryId = (cashRes as any)?.entry?.id || null;
          centralId = (cashRes as any)?.entry?.central_cash_register_entry_id || null;
          if (!firstEntryId) {
            firstEntryId = entryId;
            firstCentralId = centralId;
          }
        }
      }

      paymentRowsToInsert.push({
        store_id: identity.store_id,
        tour_id: data.tourId,
        reservation_id: savedRow.id,
        method: t.method,
        status: t.status === "cancelled" ? "cancelled" : t.status,
        amount_cents: t.amount_cents,
        installments: t.installments || 1,
        due_date: t.due_date || null,
        financial_account_id: t.financial_account_id || null,
        payer_name: t.payer_name || data.passengerName.trim(),
        tour_cash_entry_id: entryId,
        central_cash_entry_id: centralId,
        created_by: identity.id,
        updated_at: nowIso,
      });
    }

    if (paymentRowsToInsert.length > 0) {
      const { error: payInsErr } = await db
        .from("group_tour_reservation_payments")
        .insert(paymentRowsToInsert);
      if (payInsErr) {
        console.error("[createManualSeatReservationFn] Falha ao gravar tenders:", payInsErr.message);
        warnings.push("Detalhes das formas de pagamento não foram gravados.");
      }
    }

    if (firstEntryId) {
      await db
        .from("group_tour_seat_reservations")
        .update({ tour_cash_entry_id: firstEntryId, central_cash_entry_id: firstCentralId })
        .eq("id", savedRow.id);
    }

    // 4B. Sincronizar venda com motor unificado de Comissões & Relatórios Contábeis (travel_sale_financial_sheets)
    try {
      await syncTourismSaleToFinancialSheetServer({
        supabase: db,
        storeId: identity.store_id!,
        actorProfileId: identity.id,
        sellerProfileId: identity.id,
        clientName: data.passengerName.trim(),
        clientDocument: data.passengerDocument?.trim() || null,
        destination: tour.title || "Excursão em Grupo",
        primaryOperator: "Excursão Própria",
        locatorCode: voucherCode,
        internalCode: `${seatLabel}-${voucherCode.slice(-6)}`,
        saleDate: nowIso.slice(0, 10),
        departureDate: tour.departure_date || null,
        grossSaleCents: totalAmountCents,
        taxesAndFeesCents: seatFeeCents,
        pricingSource: "group_tour_manual_seat",
      });
    } catch (syncErr: any) {
      console.error("[createManualSeatReservationFn] Falha ao sincronizar ficha de comissões/DRE:", syncErr?.message || syncErr);
      warnings.push("Reserva salva, mas a sincronização com comissões/DRE falhou. Reconcilie a venda.");
    }

    // 5. Espelhar no JSONB legado `travel_group_tours.seats`
    await syncLegacySeatsJsonb(db, data.tourId, [
      {
        seatNumber: data.seatNumber,
        status: "reserved",
        passengerName: data.passengerName.trim(),
        passengerDocument: data.passengerDocument?.trim() || null,
        passengerPhone: data.passengerPhone?.trim() || null,
        boardingPoint: data.boardingPoint?.trim() || null,
      },
    ]);

    return {
      reservation: savedRow as SeatReservationRecord,
      voucherCode,
      warnings,
    };
  });

// ─── 4. Cancelar / Liberar Poltrona (com RBAC de Vendedor vs Gestor) ──────────

export const cancelGroupTourSeatReservationFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      reservationId: z.string().uuid(),
      seatNumber: z.number().int().positive(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
    const db = getServerClient();

    const { data: existing, error: fetchErr } = await db
      .from("group_tour_seat_reservations")
      .select("id, store_id, seller_profile_id, seat_number, tour_cash_entry_id, voucher_code")
      .eq("id", data.reservationId)
      .eq("tour_id", data.tourId)
      .single();

    if (fetchErr || !existing || existing.store_id !== identity.store_id) {
      throw new Error("Reserva não encontrada.");
    }

    const isManager = isManagerOrFinanceRole(identity.role, identity.isPlatformAdmin);
    if (!isManager && existing.seller_profile_id !== identity.id) {
      throw new Error("Você só pode liberar poltronas reservadas por você.");
    }

    const { error: updErr } = await db
      .from("group_tour_seat_reservations")
      .update({ status: "cancelled", hold_session_token: null, updated_at: new Date().toISOString() })
      .eq("id", data.reservationId);

    if (updErr) throw new Error(`Erro ao liberar poltrona: ${updErr.message}`);

    // Estornar todos os lançamentos no caixa (multi-forma + legado)
    const { data: tenderRows } = await db
      .from("group_tour_reservation_payments")
      .select("id, status, tour_cash_entry_id")
      .eq("reservation_id", existing.id)
      .eq("store_id", identity.store_id);

    const cashIdsToReverse = new Set<string>();
    if (existing.tour_cash_entry_id) cashIdsToReverse.add(existing.tour_cash_entry_id);
    for (const tr of tenderRows || []) {
      if (tr.tour_cash_entry_id) cashIdsToReverse.add(tr.tour_cash_entry_id);
    }

    let revIdx = 0;
    for (const cashEntryId of cashIdsToReverse) {
      try {
        await db.rpc("reverse_group_tour_cash_entry", {
          p_store_id: identity.store_id,
          p_entry_id: cashEntryId,
          p_reason: `Estorno por cancelamento da poltrona P-${String(existing.seat_number).padStart(2, "0")}`,
          p_idempotency_key: revIdx === 0 ? `rev-${existing.id}` : `rev-${existing.id}:${revIdx}`,
          p_actor_id: identity.id,
          p_actor_role: identity.role || "staff",
        });
      } catch {
        // Não bloqueia liberação da poltrona caso já estornado
      }
      revIdx++;
    }

    if ((tenderRows || []).length > 0) {
      await db
        .from("group_tour_reservation_payments")
        .update({ status: "refunded", updated_at: new Date().toISOString() })
        .eq("reservation_id", existing.id)
        .eq("status", "paid");
      await db
        .from("group_tour_reservation_payments")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("reservation_id", existing.id)
        .in("status", ["pending", "billed"]);
    }

    if (existing.voucher_code) {
      await db
        .from("travel_sale_financial_sheets")
        .update({
          booking_status: "cancelada",
          receivable_status: "cancelado",
          agent_commission_status: "cancelled",
          agent_commission_total_cents: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("store_id", identity.store_id)
        .eq("locator_code", existing.voucher_code)
        .neq("agent_commission_status", "paid");

      await db
        .from("travel_sale_financial_sheets")
        .update({
          booking_status: "cancelada",
          receivable_status: "cancelado",
          updated_at: new Date().toISOString(),
        })
        .eq("store_id", identity.store_id)
        .eq("locator_code", existing.voucher_code)
        .eq("agent_commission_status", "paid");
    }

    // Usa sempre existing.seat_number do banco (nunca data.seatNumber do payload)
    await syncLegacySeatsJsonb(db, data.tourId, [{ seatNumber: Number(existing.seat_number), status: "free" }]);

    return { success: true };
  });

// ─── 5. Confirmar Pagamento do Checkout Online (Gate Server-Side Zero-Trust) ──

export const confirmGroupTourCheckoutPaymentFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      holdSessionToken: z.string().min(8).max(128),
      paymentMethod: z.enum(["pix", "credit_card", "carne", "whatsapp"]),
      paymentTransactionId: z.string().uuid().optional().nullable(),
      passengers: z
        .array(
          z.object({
            seatNumber: z.number().int().positive(),
            name: z.string().min(2).max(160),
            document: z.string().max(40).optional().nullable(),
            phone: z.string().max(40).optional().nullable(),
            email: z.string().email().optional().or(z.literal("")).nullable(),
            boardingPoint: z.string().max(160).optional().nullable(),
          }),
        )
        .min(1)
        .max(10),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    await db.rpc("release_expired_group_tour_seat_holds", { p_tour_id: data.tourId });

    const { data: tour, error: tourErr } = await db
      .from("tourism_experiences")
      .select("id, store_id, title, departure_date, require_payment_to_select_seat, price_cents")
      .eq("id", data.tourId)
      .single();

    if (tourErr || !tour) throw new Error("Excursão não encontrada.");

    // P0-1 Zero-Trust: pagamento NUNCA vem como booleano do cliente; é verificado server-side em public.payments
    let verifiedPaidCents = 0;
    let verifiedPaymentOk = false;
    if (data.paymentTransactionId) {
      const { data: tx } = await db
        .from("payments")
        .select("id, status, amount_cents")
        .eq("id", data.paymentTransactionId)
        .maybeSingle();

      if (tx && ["paid", "approved", "succeeded", "confirmed"].includes(String(tx.status || "").toLowerCase())) {
        verifiedPaymentOk = true;
        verifiedPaidCents = Math.max(0, Number(tx.amount_cents || 0));
      }
    }

    const isOfflineOrAgencyFlow = data.paymentMethod === "whatsapp" || data.paymentMethod === "carne";
    if (tour.require_payment_to_select_seat && !verifiedPaymentOk && !isOfflineOrAgencyFlow) {
      throw new Error(
        "PAYMENT_VERIFICATION_REQUIRED: A confirmação definitiva da poltrona exige pagamento aprovado dentro do prazo de 15 minutos.",
      );
    }

    let customerProfileId: string | null = null;
    try {
      const identity = await getServerIdentity();
      customerProfileId = identity.id || null;
    } catch {
      // opcional
    }

    const { data: activeHolds, error: holdsErr } = await db
      .from("group_tour_seat_reservations")
      .select("*")
      .eq("tour_id", data.tourId)
      .eq("hold_session_token", data.holdSessionToken)
      .eq("status", "held");

    if (holdsErr || !activeHolds || activeHolds.length === 0) {
      throw new Error(
        "O tempo limite de 15 minutos da sua reserva expirou. Selecione as poltronas novamente.",
      );
    }

    const nowIso = new Date().toISOString();
    const issuedVouchers: Array<{ seatNumber: number; voucherCode: string; passengerName: string }> = [];
    const legacyUpdates: Array<{
      seatNumber: number;
      status: "reserved";
      passengerName: string;
      passengerDocument?: string | null;
      passengerPhone?: string | null;
      boardingPoint?: string | null;
    }> = [];

    const checkoutMethod = normalizePaymentMethod(data.paymentMethod);
    const totalExpectedCents = data.passengers.reduce((sum, pax) => {
      const h = activeHolds.find((row: any) => Number(row.seat_number) === pax.seatNumber);
      return sum + Math.max(0, Number(h?.total_amount_cents ?? tour.price_cents ?? 0));
    }, 0);
    let remainingPaidToAllocate = verifiedPaymentOk ? verifiedPaidCents : 0;

    for (let pIdx = 0; pIdx < data.passengers.length; pIdx++) {
      const pax = data.passengers[pIdx];
      const hold = activeHolds.find((h: any) => Number(h.seat_number) === pax.seatNumber);
      if (!hold) {
        throw new Error(`Poltrona P-${String(pax.seatNumber).padStart(2, "0")} não está mais reservada para esta sessão.`);
      }
      const seatTotalCents = Math.max(0, Number(hold.total_amount_cents ?? tour.price_cents ?? 0));
      const seatPaidCents = !verifiedPaymentOk
        ? 0
        : pIdx === data.passengers.length - 1
          ? remainingPaidToAllocate
          : totalExpectedCents > 0
            ? Math.min(remainingPaidToAllocate, Math.round((verifiedPaidCents * seatTotalCents) / totalExpectedCents))
            : Math.floor(verifiedPaidCents / data.passengers.length);
      remainingPaidToAllocate = Math.max(0, remainingPaidToAllocate - seatPaidCents);

      const voucherCode = verifiedPaymentOk || isOfflineOrAgencyFlow
        ? generateVoucherCode(data.tourId, pax.seatNumber)
        : null;

      const { error: confErr } = await db
        .from("group_tour_seat_reservations")
        .update({
          status: "confirmed",
          payment_status: verifiedPaymentOk ? "paid" : "pending",
          payment_method: checkoutMethod,
          payment_id: data.paymentTransactionId || null,
          amount_paid_cents: seatPaidCents,
          hold_expires_at: null,
          hold_session_token: null,
          customer_profile_id: customerProfileId || hold.customer_profile_id,
          passenger_name: pax.name.trim(),
          passenger_document: pax.document?.trim() || null,
          passenger_phone: pax.phone?.trim() || null,
          passenger_email: pax.email?.trim() || null,
          document_status: pax.document?.trim() ? "valid" : "missing",
          boarding_point: pax.boardingPoint?.trim() || null,
          voucher_code: voucherCode,
          voucher_issued_at: voucherCode ? nowIso : null,
          updated_at: nowIso,
        })
        .eq("id", hold.id);

      if (confErr) throw new Error(`Erro ao confirmar poltrona ${pax.seatNumber}: ${confErr.message}`);

      if (seatPaidCents > 0 || seatTotalCents > 0) {
        const { error: paymentInsertErr } = await db.from("group_tour_reservation_payments").insert({
          store_id: tour.store_id,
          tour_id: data.tourId,
          reservation_id: hold.id,
          method: checkoutMethod,
          status: verifiedPaymentOk ? "paid" : "pending",
          amount_cents: seatPaidCents > 0 ? seatPaidCents : seatTotalCents,
          installments: 1,
          payer_name: pax.name.trim(),
          external_ref: data.paymentTransactionId || null,
          updated_at: nowIso,
        });
        if (paymentInsertErr) {
          throw new Error(`Erro ao registrar pagamento da poltrona ${pax.seatNumber}: ${paymentInsertErr.message}`);
        }
      }

      if (voucherCode) {
        issuedVouchers.push({
          seatNumber: pax.seatNumber,
          voucherCode,
          passengerName: pax.name.trim(),
        });
      }
      legacyUpdates.push({
        seatNumber: pax.seatNumber,
        status: "reserved",
        passengerName: pax.name.trim(),
        passengerDocument: pax.document?.trim() || null,
        passengerPhone: pax.phone?.trim() || null,
        boardingPoint: pax.boardingPoint?.trim() || null,
      });
    }

    // Lançar recebimento verificado no Caixa da Viagem + Caixa Central (resolvendo ator gestor da loja)
    if (verifiedPaymentOk && verifiedPaidCents > 0 && data.paymentTransactionId) {
      const { data: managerMember } = await db
        .from("workspace_members")
        .select("profile_id, role")
        .eq("store_id", tour.store_id)
        .in("role", ["owner", "admin", "manager", "finance"])
        .limit(1)
        .maybeSingle();

      if (managerMember?.profile_id) {
        const { error: cashErr } = await db.rpc("record_group_tour_cash_entry", {
          p_store_id: tour.store_id,
          p_tour_id: data.tourId,
          p_entry_type: "inflow",
          p_category: "passenger_payment",
          p_description: `Checkout Online (${issuedVouchers.map((v) => `P-${String(v.seatNumber).padStart(2, "0")}`).join(", ")})`,
          p_amount_cents: verifiedPaidCents,
          p_payment_method: data.paymentMethod === "pix" ? "pix" : "other",
          p_receipt_url: null,
          p_occurred_at: nowIso,
          p_sync_with_central_cash: false,
          p_idempotency_key: data.paymentTransactionId,
          p_actor_id: managerMember.profile_id,
          p_actor_role: managerMember.role,
        });
        if (cashErr) {
          console.error("[confirmGroupTourCheckoutPaymentFn] Falha no caixa:", cashErr.message);
        }
      }
    }

    await syncLegacySeatsJsonb(db, data.tourId, legacyUpdates);

    return {
      success: true,
      vouchers: issuedVouchers,
    };
  });

// ─── 6. Atualizar Política de Assentos, Modal & Snapshot 2D (Gestor) ──────────

export const updateGroupTourSeatPolicyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      transportMode: z.enum(["bus", "cruise", "flight", "mixed"]).optional(),
      seatSelectionMode: z.enum(["free", "paid", "paid_by_category", "disabled"]).optional(),
      defaultSeatFeeCents: z.number().int().min(0).optional(),
      seatCategoryFees: z.record(z.string(), z.number().int().min(0)).optional(),
      requirePaymentToSelectSeat: z.boolean().optional(),
      seatHoldMinutes: z.number().int().min(5).max(60).optional(),
      vehicleLayoutId: z.string().uuid().optional().nullable(),
      vehicleLayoutSnapshot: z.any().optional().nullable(),
      competenceMonth: z.string().regex(/^\d{4}-\d{2}$/).optional().nullable(),
      cruiseDetails: z.any().optional().nullable(),
      flightDetails: z.any().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, MANAGER_ROLES);
    const db = getServerClient();

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.transportMode !== undefined) patch.transport_mode = data.transportMode;
    if (data.seatSelectionMode !== undefined) patch.seat_selection_mode = data.seatSelectionMode;
    if (data.defaultSeatFeeCents !== undefined) patch.default_seat_fee_cents = data.defaultSeatFeeCents;
    if (data.seatCategoryFees !== undefined) patch.seat_category_fees = data.seatCategoryFees;
    if (data.requirePaymentToSelectSeat !== undefined)
      patch.require_payment_to_select_seat = data.requirePaymentToSelectSeat;
    if (data.seatHoldMinutes !== undefined) patch.seat_hold_minutes = data.seatHoldMinutes;
    if (data.vehicleLayoutId !== undefined) patch.vehicle_layout_id = data.vehicleLayoutId;
    if (data.vehicleLayoutSnapshot !== undefined)
      patch.vehicle_layout_snapshot = data.vehicleLayoutSnapshot;
    if (data.competenceMonth !== undefined) patch.competence_month = data.competenceMonth;
    if (data.cruiseDetails !== undefined) patch.cruise_details = data.cruiseDetails;
    if (data.flightDetails !== undefined) patch.flight_details = data.flightDetails;

    const { data: updated, error } = await db
      .from("tourism_experiences")
      .update(patch)
      .eq("id", data.tourId)
      .eq("store_id", identity.store_id)
      .select("id, transport_mode, seat_selection_mode, default_seat_fee_cents, require_payment_to_select_seat, seat_hold_minutes, competence_month")
      .single();

    if (error) throw new Error(`Erro ao salvar configuração de assentos/modal: ${error.message}`);
    return updated;
  });

// ─── 7. Fechamento Mensal por Viagem (Restrito a Gestor/Financeiro) ───────────

export const getGroupTourMonthlyClosingFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      competenceMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);

    if (!isManagerOrFinanceRole(identity.role, identity.isPlatformAdmin)) {
      throw new Error("FORBIDDEN_FINANCIAL_ACCESS: Vendedores não têm acesso ao fechamento financeiro e custos da viagem.");
    }

    const db = getServerClient();

    const { data: tour, error: tourErr } = await db
      .from("tourism_experiences")
      .select("id, store_id, title, departure_date, competence_month, monthly_closed_at, price_cents")
      .eq("id", data.tourId)
      .eq("store_id", identity.store_id)
      .single();

    if (tourErr || !tour) throw new Error("Excursão não encontrada.");

    const month = data.competenceMonth || tour.competence_month || deriveCompetenceMonth(tour.departure_date);

    const [resQ, costsQ, cashQ, closingQ, tendersQ] = await Promise.all([
      db
        .from("group_tour_seat_reservations")
        .select("package_price_cents, seat_fee_cents, total_amount_cents, amount_paid_cents, status")
        .eq("tour_id", data.tourId)
        .in("status", ["confirmed", "boarded"]),
      db
        .from("group_tour_costs")
        .select("cost_cents, is_fixed")
        .eq("tour_id", data.tourId),
      db
        .from("group_tour_cash_ledger")
        .select("entry_type, amount_cents, reversed_at")
        .eq("tour_id", data.tourId)
        .eq("store_id", identity.store_id),
      db
        .from("group_tour_monthly_closings")
        .select("*")
        .eq("tour_id", data.tourId)
        .eq("store_id", identity.store_id)
        .eq("competence_month", month)
        .maybeSingle(),
      db
        .from("group_tour_reservation_payments")
        .select("method, status, amount_cents")
        .eq("tour_id", data.tourId)
        .eq("store_id", identity.store_id)
        .in("status", ["paid", "pending", "billed"]),
    ]);

    const confirmedRes = resQ.data || [];
    const grossPackageRevenueCents = confirmedRes.reduce((s, r: any) => s + Number(r.package_price_cents || 0), 0);
    const seatFeesRevenueCents = confirmedRes.reduce((s, r: any) => s + Number(r.seat_fee_cents || 0), 0);
    const totalReceivedCents = confirmedRes.reduce((s, r: any) => s + Number(r.amount_paid_cents || 0), 0);
    const totalPendingCents = Math.max(0, grossPackageRevenueCents + seatFeesRevenueCents - totalReceivedCents);
    const totalOperationalCostsCents = (costsQ.data || []).reduce((s, c: any) => {
      const unit = Number(c.cost_cents || 0);
      return s + (c.is_fixed ? unit : unit * confirmedRes.length);
    }, 0);
    const cashRows = (cashQ.data || []).filter((e: any) => !e.reversed_at);
    const totalCashInflowsCents = cashRows
      .filter((e: any) => e.entry_type === "inflow")
      .reduce((s, e: any) => s + Number(e.amount_cents || 0), 0);
    const totalCashOutflowsCents = cashRows
      .filter((e: any) => e.entry_type === "outflow")
      .reduce((s, e: any) => s + Number(e.amount_cents || 0), 0);

    const netProfitCents =
      grossPackageRevenueCents + seatFeesRevenueCents - totalOperationalCostsCents - totalCashOutflowsCents;
    const cashNetCents = totalReceivedCents + totalCashInflowsCents - totalCashOutflowsCents;

    const tendersByMethod: Record<string, { paidCents: number; pendingCents: number }> = {};
    for (const tr of tendersQ.data || []) {
      const key = String(tr.method || "other");
      const bucket = tendersByMethod[key] || { paidCents: 0, pendingCents: 0 };
      if (tr.status === "paid") bucket.paidCents += Number(tr.amount_cents || 0);
      else bucket.pendingCents += Number(tr.amount_cents || 0);
      tendersByMethod[key] = bucket;
    }

    return {
      competenceMonth: month,
      confirmedSeatsCount: confirmedRes.length,
      grossPackageRevenueCents,
      seatFeesRevenueCents,
      totalReceivedCents,
      totalPendingCents,
      totalOperationalCostsCents,
      totalCashInflowsCents,
      totalCashOutflowsCents,
      netProfitCents,
      cashNetCents,
      tendersByMethod,
      closing: closingQ.data || null,
    };
  });

export const closeGroupTourMonthFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tourId: z.string().uuid(),
      competenceMonth: z.string().regex(/^\d{4}-\d{2}$/),
      notes: z.string().optional().nullable(),
      reopenReason: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);

    if (!isManagerOrFinanceRole(identity.role, identity.isPlatformAdmin)) {
      throw new Error("FORBIDDEN_FINANCIAL_ACCESS: Somente gestores ou financeiro podem fechar o faturamento mensal da viagem.");
    }

    const db = getServerClient();
    const { data: existingClosing } = await db
      .from("group_tour_monthly_closings")
      .select("id, status, reopen_count")
      .eq("store_id", identity.store_id)
      .eq("tour_id", data.tourId)
      .eq("competence_month", data.competenceMonth)
      .maybeSingle();

    const isReopen = existingClosing?.status === "closed";
    const cleanReason = data.reopenReason?.trim() || "";
    if (isReopen && cleanReason.length < 5) {
      throw new Error("Este mês já está fechado. Informe um motivo de auditoria (mínimo 5 caracteres) para reconsolidar.");
    }

    const summary = await getGroupTourMonthlyClosingFn({
      data: { tourId: data.tourId, competenceMonth: data.competenceMonth },
    });

    const nowIso = new Date().toISOString();

    const { data: closing, error } = await db
      .from("group_tour_monthly_closings")
      .upsert(
        {
          store_id: identity.store_id,
          tour_id: data.tourId,
          competence_month: data.competenceMonth,
          gross_package_revenue_cents: summary.grossPackageRevenueCents,
          seat_fees_revenue_cents: summary.seatFeesRevenueCents,
          total_received_cents: summary.totalReceivedCents,
          total_pending_cents: summary.totalPendingCents,
          total_operational_costs_cents: summary.totalOperationalCostsCents,
          total_cash_outflows_cents: summary.totalCashOutflowsCents,
          net_profit_cents: summary.netProfitCents,
          confirmed_seats_count: summary.confirmedSeatsCount,
          status: "closed",
          closed_by_profile_id: identity.id,
          closed_at: nowIso,
          notes: data.notes?.trim() || null,
          ...(isReopen
            ? {
                reopen_reason: cleanReason,
                reopened_at: nowIso,
                reopened_by: identity.id,
                reopen_count: Number(existingClosing?.reopen_count || 0) + 1,
              }
            : {}),
          updated_at: nowIso,
        },
        { onConflict: "store_id,tour_id,competence_month" },
      )
      .select("*")
      .single();

    if (error) throw new Error(`Erro ao fechar faturamento mensal: ${error.message}`);

    await db
      .from("tourism_experiences")
      .update({
        competence_month: data.competenceMonth,
        monthly_closed_at: nowIso,
        monthly_closed_by: identity.id,
      })
      .eq("id", data.tourId)
      .eq("store_id", identity.store_id);

    return closing;
  });

// ─── 8. Minhas Viagens em Grupo (Portal do Passageiro com Voucher & Poltrona) ─

export const listMyGroupTourReservationsFn = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  if (!identity.id) return [];

  const db = getServerClient();
  const { data: reservations, error } = await db
    .from("group_tour_seat_reservations")
    .select(
      `
      id, tour_id, seat_number, seat_label, deck, seat_category, seat_fee_cents,
      total_amount_cents, amount_paid_cents, status, payment_status,
      passenger_name, boarding_point, voucher_code, voucher_issued_at, created_at,
      tourism_experiences (
        id, store_id, title, destination, departure_city, departure_date, departure_time,
        return_date, return_time, transport_mode, bus_company_name, bus_plate,
        driver_name, vehicle_layout_snapshot, cruise_details, flight_details,
        cover_image_url, itinerary,
        stores ( id, name, logo_url, phone, settings )
      )
    `,
    )
    .eq("customer_profile_id", identity.id)
    .in("status", ["confirmed", "boarded"])
    .order("created_at", { ascending: false });

  if (error) return [];
  return reservations || [];
});
