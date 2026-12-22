import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { recordLedgerEntryCore } from "@/services/immutable-ledger.functions";

export const listCommissions = createServerFn({ method: "GET" }).handler(async () => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance", "seller"]);

 let query = supabase
 .from("commissions")
 .select(
 "*, orders(public_token, total_cents)",
 )
 .eq("store_id", identity.store_id)
 .order("created_at", { ascending: false });

 // Se for apenas seller, restringe às próprias comissões
 if (identity.role === "seller") {
 query = query.eq("employee_id", identity.id);
 }

 const { data: commissions, error } = await query;
 if (error) throw new Error("Erro ao buscar comissões");

 const employeeIds = Array.from(new Set((commissions || []).map((c: any) => c.employee_id).filter(Boolean)));
 const profileMap = new Map<string, string>();
 if (employeeIds.length > 0) {
 const { data: profiles } = await supabase
 .from("profiles")
 .select("id, full_name")
 .in("id", employeeIds);
 for (const p of profiles || []) {
 if (p.full_name) profileMap.set(p.id, p.full_name);
 }
 }

 return commissions.map((c: any) => ({
 id: c.id,
 employeeId: c.employee_id || null,
 amountCents: Number(c.commission_amount_cents ?? c.amount_cents ?? 0),
 baseCents: Number(c.commission_base_cents ?? 0),
 ratePercent: Number(c.commission_rate_percent ?? 0),
 sourceType: c.source_type || "order",
 sourceId: c.source_id || c.order_id || null,
 reversalReason: c.reversal_reason || null,
 status: c.status,
 createdAt: c.created_at,
 paidAt: c.paid_at,
 orderToken: c.orders?.public_token,
 orderTotal: c.orders?.total_cents ?? c.commission_base_cents ?? 0,
 sellerName: (c.employee_id && profileMap.get(c.employee_id)) || "Vendedor desconhecido",
 }));
});

export const payCommission = createServerFn({ method: "POST" })
 .validator(
 z.object({
 commissionId: z.string().uuid(),
 }),
 )
 .handler(async ({ data: { commissionId } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

 const { data: updatedRow, error } = await supabase
 .from("commissions")
 .update({
 status: "paid",
 paid_at: new Date().toISOString(),
 })
 .eq("id", commissionId)
 .eq("store_id", identity.store_id)
 .eq("status", "pending")
 .select("id, commission_amount_cents")
 .maybeSingle();

 if (error) throw new Error("Erro ao pagar comissão");
  if (!updatedRow) {
    throw new Error("Comissão não encontrada ou já liquidada/estornada.");
  }

  const paidAmountCents = Number((updatedRow as any)?.commission_amount_cents ?? 0);
  if (paidAmountCents > 0) {
    const { error: finErr } = await supabase.from("financial_transactions").insert({
      store_id: identity.store_id,
      type: "expense_other",
      amount_cents: -paidAmountCents,
      category: "comissao_vendas",
      description: `Pagamento de comissão comercial (${commissionId.slice(0, 8)})`,
      reference_date: new Date().toISOString().slice(0, 10),
      created_by: identity.id,
    });
    if (finErr) {
      await supabase
        .from("commissions")
        .update({ status: "pending", paid_at: null })
        .eq("id", commissionId)
        .eq("store_id", identity.store_id);
      throw new Error(`Falha ao lançar despesa no caixa/financeiro: ${finErr.message}`);
    }
  }

  // ── Ledger Criptográfico SHA-256 — Desembolso de Comissão ──
  try {
  await recordLedgerEntryCore({
    transactionType: "commission_payout",
    storeId: identity.store_id,
    referenceEntityType: "commission",
    referenceEntityId: commissionId,
    actorId: identity.id,
    actorRole: identity.role ?? "admin",
    metadata: { commission_id: commissionId, action: "single_payout" },
  });
  } catch (ledgerErr) {
  console.error("[commission.functions] Falha no ledger de comissão:", ledgerErr);
  }

 return { status: "success" };
 });

export const payAllPendingCommissionsForSeller = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sellerId: z.string().uuid(),
    }),
  )
  .handler(async ({ data: { sellerId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const { data: updated, error } = await supabase
      .from("commissions")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
      })
      .eq("employee_id", sellerId)
      .eq("store_id", identity.store_id)
      .eq("status", "pending")
      .select("id, commission_amount_cents");

    if (error) throw new Error("Erro ao quitar comissões do vendedor: " + error.message);
    const count = updated?.length || 0;
    const totalSettledCents = (updated || []).reduce(
      (sum, item: any) => sum + Number(item.commission_amount_cents ?? 0),
      0,
    );

    // ── Ledger Criptográfico SHA-256 — Lote de Comissões Quitadas ──
    if (totalSettledCents > 0) {
      const { error: finErr } = await supabase.from("financial_transactions").insert({
        store_id: identity.store_id,
        type: "expense_other",
        amount_cents: -totalSettledCents,
        category: "comissao_vendas",
        description: `Quitação em lote de ${count} comissão(ões) — Vendedor ${sellerId.slice(0, 8)}`,
        reference_date: new Date().toISOString().slice(0, 10),
        created_by: identity.id,
      });

      if (finErr) {
        const updatedIds = (updated || []).map((item: any) => item.id).filter(Boolean);
        if (updatedIds.length > 0) {
          await supabase
            .from("commissions")
            .update({ status: "pending", paid_at: null })
            .in("id", updatedIds)
            .eq("store_id", identity.store_id);
        }
        throw new Error(`Falha ao lançar despesa em lote no financeiro: ${finErr.message}`);
      }

      try {
        await recordLedgerEntryCore({
          transactionType: "commission_payout",
          amountCents: totalSettledCents,
          storeId: identity.store_id,
          receiverId: sellerId,
          actorId: identity.id,
          actorRole: identity.role ?? "admin",
          metadata: { seller_id: sellerId, commission_count: count, action: "bulk_payout" },
        });
      } catch (ledgerErr) {
        console.error("[commission.functions] Falha no ledger em lote:", ledgerErr);
      }
    }

    return {
      status: "success",
      count,
      totalSettledCents,
    };
  });

export const listSellers = createServerFn({ method: "GET" }).handler(async () => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 let { data: members, error } = await supabase
 .from("workspace_members")
 .select("profile_id, role, commission_enabled, include_in_goals, store_commission_rate, profiles(id, full_name, email, commission_rate)")
 .eq("store_id", identity.store_id)
 .in("role", ["seller", "manager", "owner", "admin"]);

 if (error && /commission_enabled|include_in_goals|store_commission_rate|email/i.test(error.message)) {
   const fallback = await supabase
     .from("workspace_members")
     .select("profile_id, role, profiles(id, full_name, commission_rate)")
     .eq("store_id", identity.store_id)
     .in("role", ["seller", "manager", "owner", "admin"]);
   members = fallback.data as any;
   error = fallback.error;
 }

 const sellers =
 members
 ?.map((m: any) => ({
 id: m.profile_id,
 role: m.role,
 full_name: (m.profiles as any)?.full_name || "",
 email: (m.profiles as any)?.email || "",
 commission_rate: m.store_commission_rate ?? (m.profiles as any)?.commission_rate ?? 0,
 commission_enabled: m.commission_enabled !== false,
 include_in_goals: m.include_in_goals !== false,
 }))
 .sort((a, b) => a.full_name.localeCompare(b.full_name)) || [];

 if (error) throw new Error("Erro ao buscar equipe de vendas");
 return sellers;
});

export const toggleSellerCommissionEnabled = createServerFn({ method: "POST" })
  .validator(
    z.object({
      sellerId: z.string().uuid(),
      enabled: z.boolean(),
    }),
  )
  .handler(async ({ data: { sellerId, enabled } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { data: target, error: checkError } = await supabase
      .from("workspace_members")
      .select("store_id")
      .eq("profile_id", sellerId)
      .eq("store_id", identity.store_id)
      .single();

    if (checkError || target.store_id !== identity.store_id) {
      throw new Error("Vendedor não encontrado ou não pertence a esta loja.");
    }

    const { error } = await supabase
      .from("workspace_members")
      .update({ commission_enabled: enabled })
      .eq("profile_id", sellerId)
      .eq("store_id", identity.store_id);

    if (error && !/commission_enabled/i.test(error.message)) {
      throw new Error("Erro ao atualizar status de comissão do vendedor.");
    }

    await supabase
      .from("agency_agent_commission_profiles")
      .update({ is_commission_enabled: enabled, updated_at: new Date().toISOString() })
      .eq("store_id", identity.store_id)
      .eq("profile_id", sellerId)
      .then(() => null, () => null);

    return { status: "success", enabled };
  });

export const updateSellerCommissionRate = createServerFn({ method: "POST" })
 .validator(
 z.object({
 sellerId: z.string().uuid(),
 rate: z.number().min(0).max(100),
 }),
 )
 .handler(async ({ data: { sellerId, rate } }) => {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"]);

 // Ensure the target seller belongs to the same store
 const { data: target, error: checkError } = await supabase
 .from("workspace_members")
 .select("store_id")
 .eq("profile_id", sellerId)
 .eq("store_id", identity.store_id)
 .single();

 if (checkError || target.store_id !== identity.store_id) {
 throw new Error("Vendedor não encontrado ou não pertence a esta loja.");
 }

 // Persiste taxa estritamente escopada ao tenant em workspace_members (evita vazamento cross-tenant em profiles)
 const { error: memberRateErr } = await supabase
 .from("workspace_members")
 .update({ store_commission_rate: rate })
 .eq("profile_id", sellerId)
 .eq("store_id", identity.store_id);

 if (memberRateErr && /store_commission_rate/i.test(memberRateErr.message)) {
   const { error: legacyErr } = await supabase
     .from("profiles")
     .update({ commission_rate: rate })
     .eq("id", sellerId);
   if (legacyErr) throw new Error("Erro ao atualizar taxa de comissão");
 } else if (memberRateErr) {
   throw new Error("Erro ao atualizar taxa de comissão");
 }
 return { status: "success" };
 });

export const getTripCommissionDetails = createServerFn({ method: "GET" })
  .validator(z.object({ tripId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "finance"]);
    const [commRes, suppliersRes] = await Promise.all([
      supabase.from("trip_commissions").select("*").eq("trip_id", data.tripId).eq("store_id", identity.store_id).maybeSingle(),
      supabase.from("travel_suppliers").select("id, name").eq("store_id", identity.store_id).limit(50),
    ]);
    if (commRes.error) {
      throw new Error(`Erro ao carregar comissão da viagem: ${commRes.error.message}`);
    }
    return {
      commission: commRes.data || null,
      suppliers: suppliersRes.data || [],
    };
  });

export const saveTripCommission = createServerFn({ method: "POST" })
  .validator(z.object({
    tripId: z.string().uuid(),
    payload: z.object({
      commission_rate: z.number().min(0).max(100).optional(),
      commission_cents: z.number().int().min(0).optional(),
      commission_amount_cents: z.number().int().min(0).optional(),
      status: z.enum(["pending", "approved", "paid", "cancelled"]).optional(),
      supplier_id: z.string().uuid().optional().nullable(),
      notes: z.string().max(2000).optional().nullable(),
      metadata: z.record(z.any()).optional(),
    }),
  }))
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    // Validação multi-tenant: garante que a viagem pertence à loja ativa
    const { data: tourismTripRow } = await supabase
      .from("tourism_trips")
      .select("id, store_id")
      .eq("id", data.tripId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    let tripFound = Boolean(tourismTripRow);
    if (!tripFound) {
      const { data: corpTripRow } = await supabase
        .from("travel_trips")
        .select("id, agency_id")
        .eq("id", data.tripId)
        .eq("agency_id", identity.store_id)
        .maybeSingle();
      tripFound = Boolean(corpTripRow);
    }

    if (!tripFound) {
      throw new Error("Viagem não encontrada ou pertence a outra agência.");
    }

    const { loadStoreCommercialPolicyServer } = await import("@/services/commercial-policies.functions");
    const policy = await loadStoreCommercialPolicyServer(supabase, identity.store_id);
    const safePayload = policy.commissions_enabled
      ? { ...data.payload }
      : {
          ...data.payload,
          commission_rate: 0,
          commission_cents: 0,
          commission_amount_cents: 0,
        };

    const { data: existing } = await supabase.from("trip_commissions").select("id").eq("trip_id", data.tripId).eq("store_id", identity.store_id).maybeSingle();
    if (existing) {
      const { data: updated, error } = await supabase.from("trip_commissions").update(safePayload).eq("id", existing.id).eq("store_id", identity.store_id).select().single();
      if (error) throw error;
      return updated;
    } else {
      const { data: created, error } = await supabase.from("trip_commissions").insert({ ...safePayload, trip_id: data.tripId, store_id: identity.store_id }).select().single();
      if (error) throw error;
      return created;
    }
  });
