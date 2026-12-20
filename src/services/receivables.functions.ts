import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getIdentity } from "./identity.functions";
import { getServerIdentity, assertStoreAccess, assertManagerAccess, requirePlatformAdmin, requireStaff } from "@/lib/server-access";
import { recordLedgerEntryCore } from "@/services/immutable-ledger.functions";
import { buildBrandedClientPortalUrl } from "@/lib/branded-app-links";
import { sanitizePhoneDigits } from "@/lib/phone-match";
import { normalizePaymentMethod } from "@/lib/payments/tender";
import {
  issueOrReuseCustomerAppTokenInternal,
  resolveScopedClientPortalToken,
} from "@/services/branded-app.functions";

// ==============================================================================
// 1. FUNÇÕES LEGADAS / COMPATIBILIDADE DE NEGOCIAÇÕES DIRETAS
// ==============================================================================

export const listUserReceivables = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) throw new Error("Não autenticado");

  const { data, error } = await supabase
    .from("receivables")
    .select(
      `
      *,
      creditor:creditor_id (id, full_name, avatar_url),
      debtor:debtor_id (id, full_name, avatar_url),
      store:store_id (id, name, logo_url),
      contract:contract_id (id, title, status, verification_code),
      installments:receivable_installments (*)
    `,
    )
    .or(`creditor_id.eq.${identity.id},debtor_id.eq.${identity.id}`)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[receivables] listUserReceivables error:", error);
    throw new Error("Erro ao carregar cobranças e parcelas.");
  }

  return data || [];
});

export const registerInstallmentPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      paymentMethod: z.string().default("PIX"),
      paymentProofUrl: z.string().optional(),
      notes: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    // Fetch installment
    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");

    const receivable = inst.receivable as any;
    if (receivable.creditor_id !== identity.id && receivable.debtor_id !== identity.id) {
      throw new Error("Acesso negado.");
    }

    if (inst.status === "paid") throw new Error("Esta parcela já está quitada.");
    if (!input.paymentProofUrl) {
      throw new Error("O comprovante é obrigatório. A quitação só ocorre após conciliação da loja.");
    }

    // O cliente envia evidência; somente a conciliação da loja executa a baixa financeira.
    const { data: updatedInst, error: upErr } = await supabase
      .from("receivable_installments")
      .update({
        conciliation_status: "pending",
        payment_method: input.paymentMethod,
        payment_proof_url: input.paymentProofUrl,
        conciliation_proof_url: input.paymentProofUrl,
        notes: input.notes || inst.notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inst.id)
      .neq("status", "paid")
      .select()
      .single();

    if (upErr || !updatedInst) throw new Error("Erro ao enviar a parcela para conciliação.");

    return updatedInst;
  });

// ==============================================================================
// 2. CARNÊ DIGITAL DO CLIENTE (/conta/carnes)
// ==============================================================================

export interface ClientCarneMetric {
  totalDebtCents: number;
  totalPaidCents: number;
  activeCarnesCount: number;
  overdueInstallmentsCount: number;
  pendingConciliationCount: number;
  nextDueInstallment: {
    carneTitle: string;
    storeName: string;
    installmentNumber: number;
    amountCents: number;
    dueDate: string;
    isLate: boolean;
  } | null;
}

export const listClientCarnes = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) throw new Error("Usuário não autenticado");

  const { data: carnes, error } = await supabase
    .from("receivables")
    .select(
      `
      *,
      creditor:creditor_id (id, full_name, avatar_url, phone),
      store:store_id (id, name, logo_url, phone),
      contract:contract_id (id, title, status, verification_code),
      installments:receivable_installments (*)
    `,
    )
    .eq("debtor_id", identity.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[receivables] listClientCarnes error:", error);
    throw new Error("Erro ao carregar seus carnês digitais.");
  }

  // Resiliência relacional: buscar ordens associadas
  const orderIds = (carnes || []).map((c: any) => c.order_id).filter(Boolean);
  const orderMap = new Map();
  if (orderIds.length > 0) {
    try {
      const { data: orders } = await supabase
        .from("orders")
        .select("id, order_number, status, total_cents")
        .in("id", orderIds);
      (orders || []).forEach((o: any) => orderMap.set(o.id, o));
    } catch (orderErr) {
      console.warn("[receivables] Aviso ao carregar ordens vinculadas:", orderErr);
    }
  }

  const now = new Date();
  let totalDebtCents = 0;
  let totalPaidCents = 0;
  let activeCarnesCount = 0;
  let overdueInstallmentsCount = 0;
  let pendingConciliationCount = 0;
  let nextDueCandidate: any = null;

  const enrichedCarnes = (carnes || []).map((carne: any) => {
    const rawInstallments = (carne.installments || []).sort(
      (a: any, b: any) => a.installment_number - b.installment_number,
    );

    let carnePaidCents = 0;
    let carneRemainingCents = 0;
    let carnePaidCount = 0;
    let carneLateCount = 0;

    const installments = rawInstallments.map((inst: any) => {
      const isPaid = inst.status === "paid";
      const isPendingConciliation = inst.conciliation_status === "pending";
      const dueDate = new Date(inst.due_date);
      const isOverdue = !isPaid && dueDate < now;

      let fineCents = Number(inst.fine_cents || 0);
      let interestAccruedCents = Number(inst.interest_accrued_cents || 0);
      let lateDays = Number(inst.late_days || 0);
      const originalAmt = Number(inst.original_amount_cents || inst.amount_cents || 0);

      if (!isPaid && isOverdue) {
        const diffMs = now.getTime() - dueDate.getTime();
        lateDays = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
        const graceDays = Number(carne.grace_days || 0);

        if (lateDays > graceDays) {
          if (Number(carne.fine_percent || 0) > 0) {
            fineCents = Math.round((originalAmt * Number(carne.fine_percent)) / 100);
          }
          if (Number(carne.interest_rate_monthly || 0) > 0) {
            interestAccruedCents = Math.round(
              originalAmt * (Number(carne.interest_rate_monthly) / 30 / 100) * lateDays,
            );
          }
        }
      }

      const discountAmt = Number(inst.discount_cents || 0);
      const computedFinalAmt = isPaid
        ? Number(inst.paid_amount_cents || inst.final_amount_cents || originalAmt)
        : Math.max(0, originalAmt + fineCents + interestAccruedCents - discountAmt);

      if (isPaid) {
        carnePaidCents += computedFinalAmt;
        totalPaidCents += computedFinalAmt;
        carnePaidCount++;
      } else {
        carneRemainingCents += computedFinalAmt;
        totalDebtCents += computedFinalAmt;

        if (isOverdue || inst.status === "late") {
          carneLateCount++;
          overdueInstallmentsCount++;
        }

        if (isPendingConciliation) {
          pendingConciliationCount++;
        }

        if (!nextDueCandidate || dueDate < new Date(nextDueCandidate.dueDate)) {
          nextDueCandidate = {
            carneTitle: carne.title,
            storeName: carne.store?.name || carne.creditor?.full_name || "Loja",
            installmentNumber: inst.installment_number,
            amountCents: computedFinalAmt,
            dueDate: inst.due_date,
            isLate: isOverdue,
          };
        }
      }

      return {
        ...inst,
        late_days: lateDays,
        fine_cents: fineCents,
        interest_accrued_cents: interestAccruedCents,
        final_amount_cents: computedFinalAmt,
        is_overdue: isOverdue,
      };
    });

    if (carne.status === "active") {
      activeCarnesCount++;
    }

    return {
      ...carne,
      order: carne.order_id ? orderMap.get(carne.order_id) || null : null,
      installments,
      summary: {
        paidCents: carnePaidCents,
        remainingCents: carneRemainingCents,
        paidCount: carnePaidCount,
        totalCount: installments.length,
        lateCount: carneLateCount,
        progressPercent:
          installments.length > 0 ? Math.round((carnePaidCount / installments.length) * 100) : 0,
      },
    };
  });

  // Reconciliação unificada de boletos de viagens (travel_trip_installment_boletos) no Carnê Digital do Cliente
  try {
    const { data: userProfile } = await supabase
      .from("profiles")
      .select("cpf")
      .eq("id", identity.id)
      .maybeSingle();
    const userEmail = String((identity as any).email || "").trim().toLowerCase();
    const userCpf = String((userProfile as any)?.cpf || "").replace(/\D/g, "");

    const tripFilters: string[] = [`customer_id.eq.${identity.id}`];
    if (userEmail && userEmail.includes("@")) tripFilters.push(`client_email.ilike.${userEmail}`);
    if (userCpf.length >= 9) tripFilters.push(`client_document.ilike.%${userCpf}%`);

    const { data: userTrips } = await supabase
      .from("tourism_trips")
      .select("id, store_id, title, destination_city, trip_number, total_cents, stores!tourism_trips_store_id_fkey(id, name, logo_url, phone)")
      .or(tripFilters.join(","))
      .limit(40);

    const tripMap = new Map((userTrips || []).map((t: any) => [t.id, t]));
    const tripIds = Array.from(tripMap.keys());
    const boletoOrFilters: string[] = [`client_profile_id.eq.${identity.id}`];
    if (tripIds.length > 0) boletoOrFilters.push(`trip_id.in.(${tripIds.join(",")})`);

    const { data: travelBoletos } = await supabase
      .from("travel_trip_installment_boletos")
      .select("*")
      .or(boletoOrFilters.join(","))
      .order("installment_number", { ascending: true });

    const boletosByTrip = new Map<string, any[]>();
    for (const bol of travelBoletos || []) {
      const list = boletosByTrip.get(bol.trip_id) || [];
      list.push(bol);
      boletosByTrip.set(bol.trip_id, list);
    }

    for (const [tripId, tripBoletos] of boletosByTrip.entries()) {
      const tripInfo: any = tripMap.get(tripId) || {
        id: tripId,
        title: `Viagem #${tripId.slice(0, 8)}`,
        destination_city: "Turismo",
      };
      let tPaid = 0;
      let tRem = 0;
      let tPaidCount = 0;
      let tLateCount = 0;

      const mappedInsts = tripBoletos.map((b: any) => {
        const isPaid = b.status === "reconciled" || b.status === "waived";
        const isPendingConc = b.status === "receipt_uploaded";
        const dueDate = new Date(b.due_date);
        const isOverdue = !isPaid && b.due_date && dueDate < now;
        const amt = Number(b.amount_cents || 0);

        if (isPaid) {
          tPaid += amt;
          totalPaidCents += amt;
          tPaidCount++;
        } else {
          tRem += amt;
          totalDebtCents += amt;
          if (isOverdue || b.status === "overdue") {
            tLateCount++;
            overdueInstallmentsCount++;
          }
          if (isPendingConc) pendingConciliationCount++;
          if (!nextDueCandidate || dueDate < new Date(nextDueCandidate.dueDate)) {
            nextDueCandidate = {
              carneTitle: tripInfo.title || `Viagem ${tripInfo.destination_city}`,
              storeName: tripInfo.stores?.name || "Agência de Turismo",
              installmentNumber: b.installment_number,
              amountCents: amt,
              dueDate: b.due_date,
              isLate: Boolean(isOverdue),
            };
          }
        }

        return {
          id: b.id,
          receivable_id: `trip-${tripId}`,
          installment_number: b.installment_number,
          due_date: b.due_date,
          original_amount_cents: amt,
          final_amount_cents: amt,
          amount_cents: amt,
          paid_amount_cents: isPaid ? amt : 0,
          status: isPaid ? "paid" : isOverdue ? "late" : "pending",
          conciliation_status: isPendingConc ? "pending" : isPaid ? "approved" : null,
          boleto_pdf_url: b.boleto_pdf_url || null,
          digitable_line: b.digitable_line || null,
          pix_copy_paste: b.pix_copia_e_cola || null,
          external_payment_link: b.external_payment_link || null,
          proof_url: b.receipt_file_url || null,
          is_overdue: Boolean(isOverdue),
        };
      });

      const isAllPaid = tRem === 0 && mappedInsts.length > 0;
      if (!isAllPaid) activeCarnesCount++;

      enrichedCarnes.push({
        id: `trip-carne-${tripId}`,
        title: `${tripInfo.title || tripInfo.destination_city} (${tripInfo.trip_number || "Viagem"})`,
        description: `Parcelamento de viagem · Portal: /viajante/viagem/${tripId}`,
        status: isAllPaid ? "settled" : "active",
        total_cents: mappedInsts.reduce((acc, i) => acc + i.amount_cents, 0),
        installments_count: mappedInsts.length,
        origin_type: "tourism_trip",
        trip_id: tripId,
        store: tripInfo.stores || null,
        creditor: null,
        contract: null,
        order: null,
        installments: mappedInsts,
        created_at: tripBoletos[0]?.created_at || new Date().toISOString(),
        summary: {
          paidCents: tPaid,
          remainingCents: tRem,
          paidCount: tPaidCount,
          totalCount: mappedInsts.length,
          lateCount: tLateCount,
          progressPercent:
            mappedInsts.length > 0 ? Math.round((tPaidCount / mappedInsts.length) * 100) : 0,
        },
      });
    }
  } catch (travelCarneErr) {
    console.warn("[receivables] Aviso ao sincronizar boletos de viagens no carnê:", travelCarneErr);
  }

  const metrics: ClientCarneMetric = {
    totalDebtCents,
    totalPaidCents,
    activeCarnesCount,
    overdueInstallmentsCount,
    pendingConciliationCount,
    nextDueInstallment: nextDueCandidate,
  };

  return { carnes: enrichedCarnes, metrics };
});

export const submitInstallmentProof = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      proofUrl: z.string().url("URL de comprovante inválida"),
      notes: z.string().optional(),
      storeId: z.string().uuid().optional(),
      accessToken: z.string().trim().max(240).optional().nullable(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();

    // Fetch installment + receivable to verify debtor (via account session OR store-scoped Magic Token)
    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");

    const rec = inst.receivable as any;
    let authorizedActorId: string | null = null;

    if (input.accessToken && rec?.store_id) {
      const targetStoreId = input.storeId || rec.store_id;
      if (targetStoreId !== rec.store_id) {
        throw new Error("Você não tem autorização para anexar comprovante a esta parcela.");
      }
      const tokenRow = await resolveScopedClientPortalToken(supabase, rec.store_id, input.accessToken);
      if (tokenRow) {
        const directIdMatch =
          (tokenRow.customer_id && tokenRow.customer_id === rec.debtor_id) ||
          (tokenRow.crm_customer_id && tokenRow.crm_customer_id === rec.debtor_id);
        if (directIdMatch) {
          authorizedActorId = rec.debtor_id;
        } else if (tokenRow.customer_phone_digits && rec.debtor_id) {
          const { data: debtorProf } = await supabase
            .from("profiles")
            .select("phone")
            .eq("id", rec.debtor_id)
            .maybeSingle();
          const debtorDigits = sanitizePhoneDigits(debtorProf?.phone);
          const tokDigits = sanitizePhoneDigits(tokenRow.customer_phone_digits);
          if (
            debtorDigits.length >= 8 &&
            tokDigits.length >= 8 &&
            debtorDigits.slice(-8) === tokDigits.slice(-8)
          ) {
            authorizedActorId = rec.debtor_id;
          }
        }
      }
    }

    if (!authorizedActorId) {
      const identity = await getIdentity();
      if (!identity?.id) throw new Error("Usuário não autenticado");
      if (rec.debtor_id !== identity.id) {
        throw new Error("Você não tem autorização para anexar comprovante a esta parcela.");
      }
      authorizedActorId = identity.id;
    }

    if (inst.status === "paid") {
      throw new Error("Esta parcela já se encontra quitada.");
    }

    // Atualiza status para pending conciliation
    const { data: updated, error: updateErr } = await supabase
      .from("receivable_installments")
      .update({
        conciliation_status: "pending",
        conciliation_proof_url: input.proofUrl,
        payment_proof_url: input.proofUrl,
        notes: input.notes || inst.notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inst.id)
      .select()
      .single();

    if (updateErr) {
      console.error("[receivables] submitInstallmentProof error:", updateErr);
      throw new Error("Erro ao enviar comprovante para análise.");
    }

    // Notificar o lojista/credor sobre o comprovante
    try {
      const creditorTargetId = rec.creditor_id;
      if (creditorTargetId && creditorTargetId !== authorizedActorId) {
        await supabase.from("notifications").insert({
          user_id: creditorTargetId,
          type: "receivable_proof_submitted",
          title: "Novo Comprovante de Pagamento",
          message: `O cliente enviou o comprovante da Parcela ${inst.installment_number} de "${rec.title}". Acesse o Workspace para conciliar.`,
          link_url: "/workspace/financeiro/recebiveis",
        });
      }
    } catch (notifErr) {
      console.warn("[receivables] Failed to dispatch creditor notification:", notifErr);
    }

    return { success: true, installment: updated };
  });

export const getClientCarneDossier = createServerFn({ method: "GET" })
  .validator(z.object({ receivableId: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: carne, error } = await supabase
      .from("receivables")
      .select(
        `
        *,
        creditor:creditor_id (id, full_name, avatar_url, phone),
        debtor:debtor_id (id, full_name, avatar_url, phone, cpf),
        store:store_id (id, name, logo_url, phone),
        contract:contract_id (id, title, status, verification_code),
        installments:receivable_installments (*)
      `,
      )
      .eq("id", input.receivableId)
      .single();

    if (error || !carne) {
      throw new Error("Carnê não localizado.");
    }

    if (carne.debtor_id !== identity.id && carne.creditor_id !== identity.id) {
      throw new Error("Acesso negado a este carnê.");
    }

    // Ordens associadas
    let order = null;
    if (carne.order_id) {
      const { data: orderData } = await supabase
        .from("orders")
        .select("id, order_number, status, total_cents, created_at")
        .eq("id", carne.order_id)
        .maybeSingle();
      order = orderData;
    }

    // Log de renegociação
    const { data: adjustments } = await supabase
      .from("receivable_adjustment_log")
      .select("*")
      .eq("receivable_id", carne.id)
      .order("created_at", { ascending: false });

    return {
      ...carne,
      order,
      adjustments: adjustments || [],
    };
  });

export const calculateEarlySettlement = createServerFn({ method: "POST" })
  .validator(
    z.object({
      receivableId: z.string().uuid(),
      installmentIds: z.array(z.string().uuid()).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: carne, error } = await supabase
      .from("receivables")
      .select("*, store:store_id(id, name, phone), installments:receivable_installments(*)")
      .eq("id", input.receivableId)
      .single();

    if (error || !carne) throw new Error("Carnê não encontrado.");
    if (carne.debtor_id !== identity.id && carne.creditor_id !== identity.id) {
      throw new Error("Acesso negado.");
    }

    const targetInstallments = (carne.installments || []).filter((inst: any) => {
      if (inst.status === "paid") return false;
      if (input.installmentIds && input.installmentIds.length > 0) {
        return input.installmentIds.includes(inst.id);
      }
      return true;
    });

    if (targetInstallments.length === 0) {
      throw new Error("Nenhuma parcela pendente elegível para quitação antecipada.");
    }

    const now = new Date();
    let totalNominalCents = 0;
    let totalFineCents = 0;
    let totalInterestCents = 0;
    let totalDiscountCents = 0;

    targetInstallments.forEach((inst: any) => {
      const orig = Number(inst.original_amount_cents || inst.amount_cents || 0);
      totalNominalCents += orig;
      const dueDate = new Date(inst.due_date);

      if (dueDate < now) {
        const lateDays = Math.max(1, Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));
        if (lateDays > Number(carne.grace_days || 0)) {
          totalFineCents += Math.round((orig * Number(carne.fine_percent || 0)) / 100);
          totalInterestCents += Math.round(
            orig * (Number(carne.interest_rate_monthly || 0) / 30 / 100) * lateDays,
          );
        }
      } else {
        const discountRate = carne.discount_percent !== null && carne.discount_percent !== undefined ? Number(carne.discount_percent) : 0;
        const disc = Math.round((orig * Math.max(0, discountRate)) / 100);
        totalDiscountCents += disc;
      }
    });

    const netPayoffCents = Math.max(0, totalNominalCents + totalFineCents + totalInterestCents - totalDiscountCents);
    const storePhone = carne.store?.phone || "";

    return {
      receivableId: carne.id,
      title: carne.title,
      storeName: carne.store?.name || "Loja Credora",
      targetInstallmentIds: targetInstallments.map((i: any) => i.id),
      installmentsCount: targetInstallments.length,
      totalNominalCents,
      totalFineCents,
      totalInterestCents,
      totalDiscountCents,
      netPayoffCents,
      storePhone,
    };
  });

export const renegotiateCarne = createServerFn({ method: "POST" })
  .validator(
    z.object({
      receivableId: z.string().uuid(),
      newInstallmentsCount: z.number().int().min(1).max(72),
      firstDueDate: z.string(),
      interestRateMonthly: z.number().min(0).default(0),
      finePercent: z.number().min(0).default(0),
      agreedTotalCents: z.number().int().positive().optional(),
      reason: z.string().min(5, "Justificativa obrigatória da renegociação"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const { data: oldCarne, error } = await supabase
      .from("receivables")
      .select("*, installments:receivable_installments(*)")
      .eq("id", input.receivableId)
      .single();

    if (error || !oldCarne) throw new Error("Carnê não encontrado.");

    if (oldCarne.store_id) {
      assertManagerAccess(serverIdentity, oldCarne.store_id);
    } else if (oldCarne.creditor_id !== serverIdentity.id) {
      throw new Error("Acesso negado.");
    }

    let remainingDebtCents = 0;
    (oldCarne.installments || []).forEach((inst: any) => {
      if (inst.status !== "paid") {
        remainingDebtCents += Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0);
      }
    });

    const newTotalCents = input.agreedTotalCents || remainingDebtCents;
    if (newTotalCents <= 0) {
      throw new Error("O saldo devedor para renegociação deve ser maior que zero.");
    }

    // 1. Cancelar parcelas abertas do carnê anterior
    await supabase
      .from("receivable_installments")
      .update({
        status: "waived",
        notes: `Cancelada por renegociação em ${new Date().toLocaleDateString("pt-BR")}.`,
        updated_at: new Date().toISOString(),
      })
      .eq("receivable_id", oldCarne.id)
      .neq("status", "paid");

    // 2. Marcar carnê anterior como cancelled
    await supabase
      .from("receivables")
      .update({
        status: "cancelled",
        updated_at: new Date().toISOString(),
      })
      .eq("id", oldCarne.id);

    // 3. Emitir novo carnê via RPC
    const { data: newCarneRes, error: newCarneErr } = await supabase.rpc("create_receivable_with_installments", {
      p_creditor_id: oldCarne.creditor_id,
      p_debtor_id: oldCarne.debtor_id,
      p_store_id: oldCarne.store_id || null,
      p_contract_id: oldCarne.contract_id || null,
      p_deal_id: oldCarne.deal_id || null,
      p_title: `Renegociação — ${oldCarne.title}`,
      p_description: `Refinanciamento de dívida do carnê #${oldCarne.id.slice(0, 8)}. Motivo: ${input.reason}`,
      p_total_cents: newTotalCents,
      p_installments_count: input.newInstallmentsCount,
      p_first_due_date: new Date(input.firstDueDate).toISOString(),
      p_interest_rate_monthly: input.interestRateMonthly,
      p_fine_percent: input.finePercent,
      p_grace_days: oldCarne.grace_days || 0,
    });

    if (newCarneErr) {
      throw new Error("Erro ao criar novo plano de pagamento: " + newCarneErr.message);
    }

    const newCarneId = (newCarneRes as any)?.receivable_id;

    if (newCarneId) {
      await supabase
        .from("receivables")
        .update({
          origin_type: "renegotiation",
          renegotiated_from_id: oldCarne.id,
        })
        .eq("id", newCarneId);
    }

    // Registrar no log de ajustes
    await supabase.from("receivable_adjustment_log").insert({
      receivable_id: oldCarne.id,
      installment_id: (oldCarne.installments || [])[0]?.id || oldCarne.id,
      adjusted_by: serverIdentity.id,
      adjustment_type: "manual_override",
      previous_amount_cents: remainingDebtCents,
      new_amount_cents: newTotalCents,
      reason: `Renegociação formalizada: ${input.reason}. Novo carnê: ${newCarneId}`,
    });

    // Notificar cliente
    try {
      await supabase.from("notifications").insert({
        user_id: oldCarne.debtor_id,
        type: "carne_renegotiated",
        title: "Acordo de Renegociação Concluído",
        message: `Seu carnê "${oldCarne.title}" foi renegociado em ${input.newInstallmentsCount} novas parcelas. Acesse seus carnês para conferir o novo cronograma.`,
        link_url: "/conta/carnes",
      });
    } catch (notifErr) {
      console.warn("[receivables] Falha ao notificar devedor:", notifErr);
    }

    return {
      success: true,
      oldReceivableId: oldCarne.id,
      newReceivableId: newCarneId,
      newTotalCents,
    };
  });

// ==============================================================================
// 3. GESTÃO DE CARNÊS NO WORKSPACE DA LOJA (/workspace/financeiro/recebiveis)
// ==============================================================================

export const listStoreCarnes = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      filter: z.enum(["all", "due_soon", "late", "pending_conciliation", "settled"]).default("all"),
      search: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const targetStoreId = input.storeId || serverIdentity.store_id;
    if (targetStoreId) {
      assertStoreAccess(serverIdentity, undefined, targetStoreId);
    }

    let query = supabase
      .from("receivables")
      .select(
        `
        *,
        debtor:debtor_id (id, full_name, avatar_url, phone, username, cpf),
        creditor:creditor_id (id, full_name, avatar_url),
        contract:contract_id (id, title, status, verification_code),
        installments:receivable_installments (*)
      `,
      )
      .order("created_at", { ascending: false });

    if (targetStoreId) {
      query = query.eq("store_id", targetStoreId);
    } else {
      query = query.eq("creditor_id", serverIdentity.id);
    }

    const { data: carnes, error } = await query;
    if (error) {
      console.error("[receivables] listStoreCarnes error:", error);
      throw new Error("Erro ao listar contas e carnês da loja.");
    }

    const now = new Date();
    const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const enriched = (carnes || []).map((carne: any) => {
      const installments = (carne.installments || []).sort(
        (a: any, b: any) => a.installment_number - b.installment_number,
      );

      let pendingConciliationCount = 0;
      let lateCount = 0;
      let dueSoonCount = 0;
      let paidCount = 0;

      installments.forEach((i: any) => {
        const dueDate = new Date(i.due_date);
        if (i.status === "paid") {
          paidCount++;
        } else {
          if (i.conciliation_status === "pending") pendingConciliationCount++;
          if (dueDate < now || i.status === "late") lateCount++;
          if (dueDate >= now && dueDate <= sevenDaysAhead) dueSoonCount++;
        }
      });

      return {
        ...carne,
        installments,
        stats: {
          pendingConciliationCount,
          lateCount,
          dueSoonCount,
          paidCount,
          totalCount: installments.length,
        },
      };
    });

    // Filtros
    let filtered = enriched;
    if (input.filter === "due_soon") {
      filtered = enriched.filter((c: any) => c.stats.dueSoonCount > 0);
    } else if (input.filter === "late") {
      filtered = enriched.filter((c: any) => c.stats.lateCount > 0);
    } else if (input.filter === "pending_conciliation") {
      filtered = enriched.filter((c: any) => c.stats.pendingConciliationCount > 0);
    } else if (input.filter === "settled") {
      filtered = enriched.filter((c: any) => c.status === "settled");
    }

    // Busca textual por título ou devedor
    if (input.search && input.search.trim() !== "") {
      const term = input.search.toLowerCase().trim();
      filtered = filtered.filter(
        (c: any) =>
          c.title?.toLowerCase().includes(term) ||
          c.debtor?.full_name?.toLowerCase().includes(term) ||
          c.debtor?.username?.toLowerCase().includes(term) ||
          c.debtor?.phone?.includes(term),
      );
    }

    return filtered;
  });

export const approveInstallmentPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      finalAmountCents: z.number().int().positive().optional(),
      waiveInterest: z.boolean().default(false),
      discountCents: z.number().int().min(0).default(0),
      paymentMethod: z.string().default("pix"),
      notes: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    // 1. Obter a parcela e validar permissão da loja
    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");

    const rec = inst.receivable as any;
    if (rec.store_id) {
      assertManagerAccess(serverIdentity, rec.store_id);
    } else if (rec.creditor_id !== serverIdentity.id) {
      throw new Error("Apenas o credor ou a equipe da loja pode aprovar a conciliação.");
    }

    // 2. Chamar a Stored Procedure RPC atômica (clamped >= 0)
    const rawFinalAmount =
      input.finalAmountCents !== undefined
        ? input.finalAmountCents
        : (input.waiveInterest
            ? inst.original_amount_cents || inst.amount_cents
            : inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents) -
          input.discountCents;
    const finalAmount = Math.max(0, Math.round(rawFinalAmount || 0));

    const canonicalPaymentMethod = normalizePaymentMethod(input.paymentMethod);

    const { data: rpcResult, error: rpcErr } = await supabase.rpc(
      "approve_installment_conciliation",
      {
        p_installment_id: inst.id,
        p_approved_by: serverIdentity.id,
        p_final_amount_cents: finalAmount,
        p_payment_method: canonicalPaymentMethod,
        p_notes: input.notes || null,
      },
    );

    if (rpcErr) {
      console.error("[receivables] approve_installment_conciliation error:", rpcErr);
      throw new Error("Falha na transação atômica de conciliação: " + rpcErr.message);
    }

    // 3. Registrar no log de ajustes se houve isenção de juros ou desconto
    if (input.waiveInterest || input.discountCents > 0) {
      await supabase.from("receivable_adjustment_log").insert({
        receivable_id: rec.id,
        installment_id: inst.id,
        adjusted_by: serverIdentity.id,
        adjustment_type: input.waiveInterest ? "waive_interest" : "discount",
        previous_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
        new_amount_cents: finalAmount,
        reason: input.notes || "Desconto/Isenção concedida na conciliação pela loja",
      });
    }

    // 4. Notificar o devedor
    try {
      await supabase.from("notifications").insert({
        user_id: rec.debtor_id,
        type: "installment_paid_approved",
        title: "Pagamento Confirmado!",
        message: `Seu pagamento da Parcela ${inst.installment_number} de "${rec.title}" foi aprovado pela loja. O comprovante foi arquivado no seu Financeiro Pessoal.`,
        link_url: "/conta/carnes",
      });
    } catch (notifErr) {
      console.warn("[receivables] Error notifying debtor:", notifErr);
    }

    // 5. Registro Criptográfico no Ledger Imutável (Bacen / SHA-256)
    try {
      await recordLedgerEntryCore({
        transactionType: "carne_installment_paid",
        amountCents: finalAmount,
        senderId: rec.debtor_id || null,
        receiverId: rec.creditor_id || null,
        storeId: rec.store_id || null,
        actorId: serverIdentity.id,
        actorRole: serverIdentity.role,
        referenceEntityType: "receivable_installments",
        referenceEntityId: inst.id,
        metadata: {
          receivable_id: rec.id,
          installment_number: inst.installment_number,
          payment_method: canonicalPaymentMethod,
          discount_cents: input.discountCents,
          waived_interest: input.waiveInterest,
        },
      });
    } catch (ledgerErr) {
      console.warn("[receivables] Falha ao selar parcela no ledger imutável:", ledgerErr);
    }

    return rpcResult;
  });

export const rejectInstallmentPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      reason: z.string().min(3, "Informe a justificativa da recusa"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");

    const rec = inst.receivable as any;
    if (rec.store_id) {
      assertManagerAccess(serverIdentity, rec.store_id);
    } else if (rec.creditor_id !== serverIdentity.id) {
      throw new Error("Acesso negado.");
    }

    // Reverte o status de conciliação para rejected
    const { data: updated, error: updateErr } = await supabase
      .from("receivable_installments")
      .update({
        conciliation_status: "rejected",
        conciliation_notes: input.reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inst.id)
      .select()
      .single();

    if (updateErr) throw new Error("Erro ao recusar comprovante.");

    // Registrar no log
    await supabase.from("receivable_adjustment_log").insert({
      receivable_id: rec.id,
      installment_id: inst.id,
      adjusted_by: serverIdentity.id,
      adjustment_type: "rejected_reopen",
      previous_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
      new_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
      reason: input.reason,
    });

    // Notificar devedor sobre a recusa
    try {
      await supabase.from("notifications").insert({
        user_id: rec.debtor_id,
        type: "installment_proof_rejected",
        title: "Comprovante Recusado",
        message: `O comprovante da Parcela ${inst.installment_number} de "${rec.title}" não foi aceito. Motivo: ${input.reason}. Por favor, envie um novo comprovante.`,
        link_url: "/conta/carnes",
      });
    } catch (notifErr) {
      console.warn("[receivables] Error notifying debtor:", notifErr);
    }

    return updated;
  });

export const adjustInstallmentAmount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      discountCents: z.number().int().min(0).default(0),
      waiveInterest: z.boolean().default(false),
      reason: z.string().min(3, "Justificativa obrigatória"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");

    const rec = inst.receivable as any;
    if (rec.store_id) {
      assertManagerAccess(serverIdentity, rec.store_id);
    } else if (rec.creditor_id !== serverIdentity.id) {
      throw new Error("Acesso negado.");
    }

    const previousAmount = inst.final_amount_cents || inst.original_amount_cents;
    let newInterest = inst.interest_accrued_cents || 0;
    let newFine = inst.fine_cents || 0;

    if (input.waiveInterest) {
      newInterest = 0;
      newFine = 0;
    }

    const newFinalAmount = Math.max(
      0,
      Number(inst.original_amount_cents || inst.amount_cents) +
        newInterest +
        newFine -
        input.discountCents,
    );

    const { data: updated, error: updateErr } = await supabase
      .from("receivable_installments")
      .update({
        interest_accrued_cents: newInterest,
        fine_cents: newFine,
        discount_cents: input.discountCents,
        final_amount_cents: newFinalAmount,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inst.id)
      .select()
      .single();

    if (updateErr) throw new Error("Erro ao renegociar valor da parcela.");

    // Auditoria
    await supabase.from("receivable_adjustment_log").insert({
      receivable_id: rec.id,
      installment_id: inst.id,
      adjusted_by: serverIdentity.id,
      adjustment_type: input.waiveInterest ? "waive_interest" : "discount",
      previous_amount_cents: previousAmount,
      new_amount_cents: newFinalAmount,
      reason: input.reason,
    });

    return updated;
  });

export const sendMassBillingReminders = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma parcela"),
      template: z.enum(["friendly", "due_warning", "overdue_discount", "custom"]),
      customMessage: z.string().optional(),
      discountOfferedPercent: z.number().min(0).max(100).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    // Fetch installments with debtor info
    const { data: installments, error } = await supabase
      .from("receivable_installments")
      .select("id, installment_number, due_date, final_amount_cents, original_amount_cents, amount_cents, receivable:receivable_id(id, title, store_id, creditor_id, debtor_id, debtor:debtor_id(id, full_name))")
      .in("id", input.installmentIds);

    if (error || !installments) {
      throw new Error("Erro ao localizar parcelas selecionadas.");
    }

    let sentCount = 0;
    const notificationsToInsert: any[] = [];

    const authorizedInstallmentIds: string[] = [];

    for (const inst of installments) {
      const rec = inst.receivable as any;
      if (!rec || !rec.debtor_id) continue;
      const isStoreOwner = Boolean(serverIdentity.store_id && rec.store_id === serverIdentity.store_id);
      const isCreditor = rec.creditor_id === serverIdentity.id;
      if (!isStoreOwner && !isCreditor) continue;
      authorizedInstallmentIds.push(inst.id);

      let title = "Lembrete de Vencimento";
      let message = "";

      const amountFormatted = (
        Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents) / 100
      ).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

      if (input.template === "friendly") {
        title = "Lembrete de Parcela";
        message = `Olá! A Parcela ${inst.installment_number} de "${rec.title}" (${amountFormatted}) vence em breve. Você pode emitir o PIX ou anexar o comprovante direto no seu Carnê Digital.`;
      } else if (input.template === "due_warning") {
        title = "Aviso de Vencimento";
        message = `Sua Parcela ${inst.installment_number} de "${rec.title}" no valor de ${amountFormatted} está com vencimento próximo/vencida. Evite juros adicionais regularizando pelo aplicativo.`;
      } else if (input.template === "overdue_discount") {
        const disc = input.discountOfferedPercent || 10;
        title = `Desconto Especial de ${disc}% para Quitação`;
        message = `Regularize a Parcela ${inst.installment_number} de "${rec.title}" com ${disc}% de desconto oferecido pela loja! Envie seu comprovante pelo app.`;
      } else {
        title = "Mensagem da Loja sobre seu Carnê";
        message =
          input.customMessage ||
          `Aviso sobre a Parcela ${inst.installment_number} de "${rec.title}" (${amountFormatted}).`;
      }

      notificationsToInsert.push({
        user_id: rec.debtor_id,
        type: "billing_reminder",
        title,
        message,
        link_url: "/conta/carnes",
      });
      sentCount++;
    }

    if (notificationsToInsert.length > 0 && authorizedInstallmentIds.length > 0) {
      await supabase.from("notifications").insert(notificationsToInsert);
      await supabase
        .from("receivable_installments")
        .update({
          last_reminder_sent_at: new Date().toISOString(),
        })
        .in("id", authorizedInstallmentIds);
    }

    return { success: true, sentCount };
  });

export const generateInstallmentWhatsAppReminder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      template: z.enum(["friendly", "due_warning", "overdue_discount", "custom"]).default("friendly"),
      customMessage: z.string().optional(),
      discountOfferedPercent: z.number().min(0).max(100).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const { data: inst, error } = await supabase
      .from("receivable_installments")
      .select(`
        id, installment_number, due_date, status, late_days,
        final_amount_cents, original_amount_cents, amount_cents, pix_copy_paste,
        reminders_sent_count,
        receivable:receivable_id(
          id, title, store_id, creditor_id, debtor_id,
          store:store_id(id, name, slug, phone, custom_domain, settings),
          debtor:debtor_id(id, full_name, phone)
        )
      `)
      .eq("id", input.installmentId)
      .single();

    if (error || !inst) throw new Error("Parcela não encontrada.");

    const rec = inst.receivable as any;
    const isStoreOwner = Boolean(serverIdentity.store_id && rec?.store_id === serverIdentity.store_id);
    const isCreditor = rec?.creditor_id === serverIdentity.id;
    if (!isStoreOwner && !isCreditor) {
      throw new Error("Sem permissão para acessar ou cobrar parcelas de outra loja.");
    }
    const debtor = rec?.debtor;
    const store = rec?.store;

    const clientName = debtor?.full_name || "Cliente";
    const rawPhone = debtor?.phone || "";
    const cleanPhone = rawPhone.replace(/\D/g, "");

    const finalAmount = Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0);
    const amountFormatted = (finalAmount / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const dueDateFormatted = new Date(inst.due_date).toLocaleDateString("pt-BR");

    const storeName = store?.name || "Nossa Loja";
    const storePixKey = store?.phone || "";
    const storeSettings = (store?.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;

    let portalUrl = "https://waesy.com.br/conta/carnes";
    if (rec?.store_id && store?.slug) {
      let issuedAccess: { portal_url?: string | null; magic_token?: string | null; client_code?: string | null } | null = null;
      if (debtor?.id || rawPhone) {
        try {
          issuedAccess = await issueOrReuseCustomerAppTokenInternal(supabase, {
            storeId: rec.store_id,
            customerId: debtor?.id || null,
            customerName: clientName,
            customerPhone: rawPhone || null,
            createdBy: serverIdentity.id,
          });
        } catch {
          issuedAccess = null;
        }
      }
      portalUrl =
        issuedAccess?.portal_url ||
        buildBrandedClientPortalUrl({
          slug: store.slug,
          customDomain: store.custom_domain || null,
          customDomainStatus: storeSettings?.custom_domain_status || null,
          magicToken: issuedAccess?.magic_token || null,
          clientCode: issuedAccess?.client_code || null,
          fallbackOrigin: "https://waesy.com.br",
        });
    }

    let messageText = "";
    if (input.template === "friendly") {
      messageText = `Olá, *${clientName}*! Tudo bem?\n\nPassando para lembrar que a Parcela *${inst.installment_number}* de *"${rec.title}"* no valor de *${amountFormatted}* vence em *${dueDateFormatted}*.\n\n` +
        (storePixKey ? `*Chave PIX da Loja:* \`${storePixKey}\`\n\n` : "") +
        `Você pode acessar e anexar seu comprovante pelo App Oficial de *${storeName}*:\n${portalUrl}\n\nQualquer dúvida estamos à disposição! — *${storeName}*`;
    } else if (input.template === "due_warning") {
      messageText = `Olá, *${clientName}*!\n\nAviso importante: a Parcela *${inst.installment_number}* de *"${rec.title}"* no valor de *${amountFormatted}* venceu/está com vencimento em *${dueDateFormatted}*.\n\n` +
        `Para regularizar sem juros adicionais e manter sua conta em dia, utilize a chave PIX ou envie seu comprovante pelo aplicativo:\n` +
        (storePixKey ? `*Chave PIX:* \`${storePixKey}\`\n` : "") +
        `${portalUrl}\n\nObrigado! — *${storeName}*`;
    } else if (input.template === "overdue_discount") {
      const disc = input.discountOfferedPercent || 10;
      messageText = `Olá, *${clientName}*! Condição especial de quitação:\n\nA *${storeName}* preparou um desconto exclusivo de *${disc}%* para a quitação da Parcela *${inst.installment_number}* de *"${rec.title}"* hoje!\n\n` +
        (storePixKey ? `*Pague via PIX:* \`${storePixKey}\`\n` : "") +
        `Envie o comprovante pelo link do App Oficial:\n${portalUrl}\n\nAproveite essa oportunidade!`;
    } else {
      messageText = input.customMessage || `Olá, ${clientName}! Informamos sobre a Parcela ${inst.installment_number} de "${rec.title}" (${amountFormatted}) com vencimento em ${dueDateFormatted}.`;
    }

    // Registra envio atualizando last_reminder_sent_at e contador
    await supabase
      .from("receivable_installments")
      .update({
        last_reminder_sent_at: new Date().toISOString(),
        reminders_sent_count: (Number(inst.reminders_sent_count) || 0) + 1,
      })
      .eq("id", inst.id);

    // Registra notificação in-app
    if (debtor?.id) {
      await supabase.from("notifications").insert({
        user_id: debtor.id,
        type: "billing_reminder",
        title: "Lembrete de Cobrança da Loja",
        message: `Lembrete sobre a Parcela ${inst.installment_number} de "${rec.title}" (${amountFormatted}).`,
        link_url: store?.slug ? `/app/${store.slug}?tab=minha_area` : "/conta/carnes",
      });
    }

    const whatsappUrl = cleanPhone ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(messageText)}` : null;

    return {
      success: true,
      whatsappUrl,
      messageText,
      clientName,
      clientPhone: rawPhone,
      amountFormatted,
      dueDateFormatted,
      pixCopyPaste: inst.pix_copy_paste || storePixKey || null,
    };
  });

export const createStoreCarne = createServerFn({ method: "POST" })
  .validator(
    z.object({
      debtorId: z.string().uuid("Selecione um cliente válido"),
      title: z.string().min(2, "Título do carnê é obrigatório"),
      description: z.string().optional(),
      totalCents: z.number().int().positive("Valor total deve ser positivo"),
      installmentsCount: z.number().int().min(1).max(72, "Máximo de 72 parcelas"),
      firstDueDate: z.string(),
      interestRateMonthly: z.number().min(0).default(0),
      finePercent: z.number().min(0).default(0),
      graceDays: z.number().int().min(0).default(0),
      contractId: z.string().uuid().optional(),
      dealId: z.string().uuid().optional(),
      storeId: z.string().uuid().optional(),
      orderId: z.string().uuid().optional(),
      originType: z.enum(["order", "deal_p2p", "store_pos", "condicional_conversion", "renegotiation"]).default("store_pos"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const storeId = input.storeId || serverIdentity.store_id;
    if (storeId) {
      assertStoreAccess(serverIdentity, undefined, storeId);
    }

    const { data: result, error } = await supabase.rpc("create_receivable_with_installments", {
      p_creditor_id: serverIdentity.id,
      p_debtor_id: input.debtorId,
      p_store_id: storeId || null,
      p_contract_id: input.contractId || null,
      p_deal_id: input.dealId || null,
      p_title: input.title,
      p_description: input.description || null,
      p_total_cents: input.totalCents,
      p_installments_count: input.installmentsCount,
      p_first_due_date: new Date(input.firstDueDate).toISOString(),
      p_interest_rate_monthly: input.interestRateMonthly,
      p_fine_percent: input.finePercent,
      p_grace_days: input.graceDays,
    });

    if (error) {
      console.error("[receivables] create_receivable_with_installments error:", error);
      throw new Error("Erro ao emitir carnê digital: " + error.message);
    }

    const recId = (result as any)?.receivable_id;
    if (recId && (input.orderId || input.originType)) {
      await supabase
        .from("receivables")
        .update({
          order_id: input.orderId || null,
          origin_type: input.originType || (input.orderId ? "order" : "store_pos"),
        })
        .eq("id", recId);
    }

    // Notificar o devedor sobre o novo carnê gerado
    try {
      await supabase.from("notifications").insert({
        user_id: input.debtorId,
        type: "carne_created",
        title: "Novo Carnê Disponível",
        message: `A loja gerou um carnê de ${input.installmentsCount} parcelas para você: "${input.title}". Acompanhe seus vencimentos no menu Carnês & Parcelamentos.`,
        link_url: "/conta/carnes",
      });
    } catch (notifErr) {
      console.warn("[receivables] Error notifying debtor of new carne:", notifErr);
    }

    // Registro Criptográfico no Ledger Imutável (Bacen / SHA-256)
    try {
      await recordLedgerEntryCore({
        transactionType: "carne_issued",
        amountCents: input.totalCents,
        senderId: input.debtorId,
        receiverId: serverIdentity.id,
        storeId: storeId || null,
        actorId: serverIdentity.id,
        actorRole: serverIdentity.role,
        referenceEntityType: "receivables",
        referenceEntityId: result && typeof result === "object" && "id" in result ? String(result.id) : null,
        metadata: {
          title: input.title,
          installments_count: input.installmentsCount,
          interest_rate_monthly: input.interestRateMonthly,
          fine_percent: input.finePercent,
        },
      });
    } catch (ledgerErr) {
      console.warn("[receivables] Falha ao selar emissão de carnê no ledger imutável:", ledgerErr);
    }

    return result;
  });

export const getCarnesReportSummary = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const serverIdentity = await getServerIdentity();
    if (!serverIdentity?.id) throw new Error("Não autenticado");

    const storeId = input.storeId || serverIdentity.store_id;
    if (storeId) {
      assertStoreAccess(serverIdentity, undefined, storeId);
    }

    let query = supabase
      .from("receivables")
      .select("*, installments:receivable_installments(*)");

    if (storeId) {
      query = query.eq("store_id", storeId);
    } else {
      query = query.eq("creditor_id", serverIdentity.id);
    }

    const { data: carnes, error } = await query;
    if (error) {
      throw new Error("Erro ao calcular métricas financeiras.");
    }

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    let totalReceivableCents = 0;
    let overdueAmountCents = 0;
    let overdueCount = 0;
    let receivedThisMonthCents = 0;
    let dueSoon7DaysCents = 0;
    let pendingConciliationCount = 0;
    let totalNominalCents = 0;

    const agingBuckets = {
      current: 0,
      days_1_30: 0,
      days_31_60: 0,
      days_61_90: 0,
      days_90_plus: 0,
    };

    (carnes || []).forEach((c: any) => {
      (c.installments || []).forEach((inst: any) => {
        const amt = Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0);
        totalNominalCents += amt;

        if (inst.status === "paid") {
          if (inst.paid_at) {
            const pDate = new Date(inst.paid_at);
            if (pDate.getMonth() === currentMonth && pDate.getFullYear() === currentYear) {
              receivedThisMonthCents += amt;
            }
          }
        } else {
          totalReceivableCents += amt;
          const dueDate = new Date(inst.due_date);

          if (inst.conciliation_status === "pending") {
            pendingConciliationCount++;
          }

          if (dueDate < now || inst.status === "late") {
            overdueAmountCents += amt;
            overdueCount++;
            const diffDays = Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
            if (diffDays <= 30) agingBuckets.days_1_30 += amt;
            else if (diffDays <= 60) agingBuckets.days_31_60 += amt;
            else if (diffDays <= 90) agingBuckets.days_61_90 += amt;
            else agingBuckets.days_90_plus += amt;
          } else {
            agingBuckets.current += amt;
            if (dueDate <= sevenDaysAhead) {
              dueSoon7DaysCents += amt;
            }
          }
        }
      });
    });

    const defaultRatePercent =
      totalReceivableCents > 0
        ? Math.min(100, Math.round((overdueAmountCents / totalReceivableCents) * 100))
        : 0;

    return {
      totalReceivableCents,
      overdueAmountCents,
      overdueCount,
      receivedThisMonthCents,
      dueSoon7DaysCents,
      pendingConciliationCount,
      defaultRatePercent,
      agingBuckets,
    };
  });

export const searchCustomersForCarne = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().min(1).max(80) }))
  .handler(async ({ data: input }) => {
    const identity = await requireStaff();
    if (!identity?.store_id) {
      throw new Error("Acesso negado: loja autenticada obrigatória.");
    }
    const sanitized = input.query.replace(/[,%()'"]/g, "").trim();
    if (!sanitized) return [];
    const supabase = getServerClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, phone, username, avatar_url")
      .or(`full_name.ilike.%${sanitized}%,username.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`)
      .limit(10);
    return data || [];
  });

// ==============================================================================
// 4. GOVERNANÇA BILATERAL ADMIN MASTER (/admin-master/carnes)
// ==============================================================================

export const listMasterCarnes = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      status: z.enum(["all", "active", "settled", "overdue", "pending_conciliation"]).default("all"),
      search: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    await requirePlatformAdmin();
    const supabase = getServerClient();

    let query = supabase
      .from("receivables")
      .select(
        `
        *,
        debtor:debtor_id (id, full_name, avatar_url, phone, username, cpf),
        creditor:creditor_id (id, full_name, avatar_url),
        store:store_id (id, name, logo_url, phone),
        contract:contract_id (id, title, status, verification_code),
        installments:receivable_installments (*)
      `,
      )
      .order("created_at", { ascending: false });

    if (input.storeId) {
      query = query.eq("store_id", input.storeId);
    }

    const { data: carnes, error } = await query;
    if (error) {
      console.error("[receivables] listMasterCarnes error:", error);
      throw new Error("Erro ao carregar todos os carnês da rede.");
    }

    const now = new Date();
    const enriched = (carnes || []).map((carne: any) => {
      const installments = (carne.installments || []).sort(
        (a: any, b: any) => a.installment_number - b.installment_number,
      );

      let pendingConciliationCount = 0;
      let lateCount = 0;
      let paidCount = 0;
      let totalOverdueCents = 0;

      installments.forEach((i: any) => {
        const dueDate = new Date(i.due_date);
        const isLate = i.status === "late" || (i.status !== "paid" && dueDate < now);
        if (i.status === "paid") {
          paidCount++;
        } else {
          if (i.conciliation_status === "pending") pendingConciliationCount++;
          if (isLate) {
            lateCount++;
            totalOverdueCents += Number(i.final_amount_cents || i.original_amount_cents || i.amount_cents || 0);
          }
        }
      });

      return {
        ...carne,
        installments,
        stats: {
          pendingConciliationCount,
          lateCount,
          paidCount,
          totalCount: installments.length,
          totalOverdueCents,
        },
      };
    });

    let filtered = enriched;
    if (input.status === "active") {
      filtered = enriched.filter((c: any) => c.status === "active");
    } else if (input.status === "settled") {
      filtered = enriched.filter((c: any) => c.status === "settled");
    } else if (input.status === "overdue") {
      filtered = enriched.filter((c: any) => c.stats.lateCount > 0);
    } else if (input.status === "pending_conciliation") {
      filtered = enriched.filter((c: any) => c.stats.pendingConciliationCount > 0);
    }

    if (input.search && input.search.trim() !== "") {
      const term = input.search.toLowerCase().trim();
      filtered = filtered.filter(
        (c: any) =>
          c.title?.toLowerCase().includes(term) ||
          c.store?.name?.toLowerCase().includes(term) ||
          c.debtor?.full_name?.toLowerCase().includes(term) ||
          c.debtor?.username?.toLowerCase().includes(term) ||
          c.debtor?.phone?.includes(term),
      );
    }

    return filtered;
  });

export const getMasterCarnesOverview = createServerFn({ method: "GET" }).handler(async () => {
  await requirePlatformAdmin();
  const supabase = getServerClient();

  const { data: carnes, error } = await supabase
    .from("receivables")
    .select(
      `
      id, store_id, total_cents, status,
      store:store_id (id, name, logo_url),
      installments:receivable_installments (id, amount_cents, original_amount_cents, final_amount_cents, status, conciliation_status, due_date, paid_at)
    `,
    );

  if (error) {
    throw new Error("Erro ao compilar visão financeira global de carnês.");
  }

  const now = new Date();
  let totalIssuedCents = 0;
  let totalSettledCents = 0;
  let totalOutstandingCents = 0;
  let totalOverdueCents = 0;
  let pendingConciliationCount = 0;
  const storeMap: Record<string, any> = {};

  (carnes || []).forEach((c: any) => {
    totalIssuedCents += Number(c.total_cents || 0);
    if (c.status === "settled") {
      totalSettledCents += Number(c.total_cents || 0);
    }

    const storeId = c.store_id || "direto_acordo";
    const storeName = c.store?.name || "Acordo Comercial Direto";

    if (!storeMap[storeId]) {
      storeMap[storeId] = {
        storeId,
        storeName,
        logoUrl: c.store?.logo_url,
        totalIssuedCents: 0,
        totalOverdueCents: 0,
        activeCarnesCount: 0,
        pendingConciliationCount: 0,
      };
    }
    storeMap[storeId].totalIssuedCents += Number(c.total_cents || 0);
    if (c.status === "active") storeMap[storeId].activeCarnesCount++;

    (c.installments || []).forEach((inst: any) => {
      const amt = Number(inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents || 0);
      const isPaid = inst.status === "paid";
      const isLate = !isPaid && new Date(inst.due_date) < now;

      if (!isPaid) {
        totalOutstandingCents += amt;
        if (isLate) {
          totalOverdueCents += amt;
          storeMap[storeId].totalOverdueCents += amt;
        }
        if (inst.conciliation_status === "pending") {
          pendingConciliationCount++;
          storeMap[storeId].pendingConciliationCount++;
        }
      }
    });
  });

  const globalDefaultRatePercent =
    totalOutstandingCents > 0
      ? Math.min(100, Math.round((totalOverdueCents / totalOutstandingCents) * 100))
      : 0;

  const storeRankings = Object.values(storeMap).sort(
    (a: any, b: any) => b.totalOverdueCents - a.totalOverdueCents,
  );

  return {
    totalIssuedCents,
    totalSettledCents,
    totalOutstandingCents,
    totalOverdueCents,
    globalDefaultRatePercent,
    pendingConciliationCount,
    totalCarnesCount: carnes?.length || 0,
    storeRankings,
  };
});

export const forceMasterConciliation = createServerFn({ method: "POST" })
  .validator(
    z.object({
      installmentId: z.string().uuid(),
      action: z.enum(["force_approve", "force_reject", "reopen"]),
      finalAmountCents: z.number().int().min(0).optional(),
      reason: z.string().min(5, "Justificativa obrigatória da intervenção master"),
    }),
  )
  .handler(async ({ data: input }) => {
    const admin = await requirePlatformAdmin();
    const supabase = getServerClient();

    // 1. Obter parcela e carnê
    const { data: inst, error: instErr } = await supabase
      .from("receivable_installments")
      .select("*, receivable:receivable_id(*)")
      .eq("id", input.installmentId)
      .single();

    if (instErr || !inst) throw new Error("Parcela não encontrada.");
    const rec = inst.receivable as any;

    if (input.action === "force_approve") {
      const finalAmount = input.finalAmountCents || inst.final_amount_cents || inst.original_amount_cents || inst.amount_cents;
      const { data: rpcRes, error: rpcErr } = await supabase.rpc("approve_installment_conciliation", {
        p_installment_id: inst.id,
        p_approved_by: admin.id,
        p_final_amount_cents: finalAmount,
        p_payment_method: "pix",
        p_notes: `[INTERVENÇÃO MASTER ADMIN] ${input.reason}`,
      });

      if (rpcErr) throw new Error("Erro na aprovação master: " + rpcErr.message);

      // Log de intervenção
      await supabase.from("receivable_adjustment_log").insert({
        receivable_id: rec.id,
        installment_id: inst.id,
        adjusted_by: admin.id,
        adjustment_type: "manual_override",
        previous_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
        new_amount_cents: finalAmount,
        reason: `[INTERVENÇÃO SUPER-ADMIN MASTER] ${input.reason}`,
      });

      // Notificar cliente e credor
      await supabase.from("notifications").insert([
        {
          user_id: rec.debtor_id,
          type: "master_conciliation_approved",
          title: "Intervenção Master: Parcela Liquidada",
          message: `O Administrador Master da plataforma aprovou a quitação da Parcela ${inst.installment_number} de "${rec.title}". Motivo: ${input.reason}`,
          link_url: "/conta/carnes",
        },
        {
          user_id: rec.creditor_id,
          type: "master_conciliation_approved",
          title: "Intervenção Master: Parcela Liquidada",
          message: `A administração da plataforma liquidou a Parcela ${inst.installment_number} de "${rec.title}". Justificativa: ${input.reason}`,
          link_url: "/workspace/financeiro/recebiveis",
        },
      ]);

      return { success: true, action: "force_approve", result: rpcRes };
    } else if (input.action === "force_reject") {
      await supabase
        .from("receivable_installments")
        .update({
          conciliation_status: "rejected",
          conciliation_notes: `[RECUSA MASTER ADMIN] ${input.reason}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", inst.id);

      await supabase.from("receivable_adjustment_log").insert({
        receivable_id: rec.id,
        installment_id: inst.id,
        adjusted_by: admin.id,
        adjustment_type: "rejected_reopen",
        previous_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
        new_amount_cents: inst.final_amount_cents || inst.original_amount_cents,
        reason: `[RECUSA MASTER ADMIN] ${input.reason}`,
      });

      return { success: true, action: "force_reject" };
    } else {
      // Reopen
      await supabase
        .from("receivable_installments")
        .update({
          status: "pending",
          conciliation_status: "none",
          conciliation_notes: `[REABERTO MASTER] ${input.reason}`,
          paid_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", inst.id);

      return { success: true, action: "reopen" };
    }
  });
