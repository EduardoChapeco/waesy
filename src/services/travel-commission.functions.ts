import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requireFinance, requireManager, requireOwner, requirePlatformAdmin } from "@/lib/server-access";

export const TravelCommissionScopeSchema = z.enum([
  "global",
  "store",
  "collaborator",
  "group",
  "excursion",
]);
export type TravelCommissionScope = z.infer<typeof TravelCommissionScopeSchema>;

const RuleInputSchema = z.object({
  id: z.string().uuid().optional(),
  scope: TravelCommissionScopeSchema,
  beneficiaryProfileId: z.string().uuid().optional().nullable(),
  groupTourId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(3),
  basis: z.enum(["gross", "net", "margin"]).default("gross"),
  ratePercent: z.number().min(0).max(100).default(0),
  fixedAmountCents: z.number().int().min(0).default(0),
  priority: z.number().int().min(0).max(10000).default(100),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional().nullable(),
  isActive: z.boolean().default(true),
  conditions: z.record(z.any()).default({}),
});

export const listTravelCommissionRules = createServerFn({ method: "GET" })
  .handler(async () => {
    const identity = await requireManager();
    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("travel_commission_rules")
      .select("*")
      .or(`store_id.eq.${identity.store_id},store_id.is.null`)
      .order("scope", { ascending: true })
      .order("priority", { ascending: true });
    if (error) throw new Error(`Erro ao listar regras de comissão: ${error.message}`);
    return data || [];
  });

export const saveTravelCommissionRule = createServerFn({ method: "POST" })
  .validator(RuleInputSchema)
  .handler(async ({ data }) => {
    const identity =
      data.scope === "global"
        ? await requirePlatformAdmin()
        : await requireManager();
    if (data.scope === "global" && data.beneficiaryProfileId) {
      throw new Error("Regra global não pode ter beneficiário específico.");
    }
    if (["group", "excursion"].includes(data.scope) && !data.groupTourId) {
      throw new Error("Regra de grupo/excursão exige o grupo ou excursão.");
    }
    if (data.scope === "collaborator" && !data.beneficiaryProfileId) {
      throw new Error("Regra de colaborador exige o beneficiário.");
    }

    const supabase = getServerClient();
    if (data.id) {
      const { data: existingRule, error: existingErr } = await supabase
        .from("travel_commission_rules")
        .select("id, store_id, scope")
        .eq("id", data.id)
        .maybeSingle();
      if (existingErr || !existingRule) {
        throw new Error("Regra de comissão não encontrada.");
      }
      if (data.scope === "global" || existingRule.scope === "global") {
        if (!identity.isPlatformAdmin && identity.role !== "platform_admin" && identity.role !== "master") {
          throw new Error("Apenas administradores da plataforma podem alterar regras globais.");
        }
      } else if (existingRule.store_id !== identity.store_id) {
        throw new Error("Forbidden: regra de comissão pertence a outra agência.");
      }
    }

    const payload = {
      store_id: data.scope === "global" ? null : identity.store_id,
      scope: data.scope,
      beneficiary_profile_id: data.beneficiaryProfileId || null,
      group_tour_id: data.groupTourId || null,
      name: data.name,
      basis: data.basis,
      rate_percent: data.ratePercent,
      fixed_amount_cents: data.fixedAmountCents,
      priority: data.priority,
      valid_from: data.validFrom || new Date().toISOString(),
      valid_until: data.validUntil || null,
      is_active: data.isActive,
      conditions: data.conditions,
      created_by_profile_id: identity.id,
      updated_at: new Date().toISOString(),
    };

    let query;
    if (data.id) {
      let updateQuery = supabase.from("travel_commission_rules").update(payload).eq("id", data.id);
      if (data.scope !== "global") {
        if (!identity.store_id) throw new Error("Loja ativa obrigatória.");
        updateQuery = updateQuery.eq("store_id", identity.store_id);
      }
      query = updateQuery;
    } else {
      query = supabase.from("travel_commission_rules").insert(payload);
    }
    const { data: saved, error } = await query.select().single();
    if (error) throw new Error(`Erro ao salvar regra de comissão: ${error.message}`);

    await supabase.from("travel_commission_audit").insert({
      store_id: identity.store_id || saved?.store_id || null,
      actor_profile_id: identity.id,
      action: data.id ? "rule_updated" : "rule_created",
      after_snapshot: saved,
      correlation_id: `rule:${saved.id}`,
    });
    return saved;
  });

export const calculateTravelSaleCommissions = createServerFn({ method: "POST" })
  .validator(z.object({
    saleId: z.string().uuid(),
    beneficiaryProfileId: z.string().uuid().optional().nullable(),
    groupTourId: z.string().uuid().optional().nullable(),
    idempotencyKey: z.string().min(8).optional(),
  }))
  .handler(async ({ data }) => {
    const identity = await requireManager();
    const supabase = getServerClient();
    const { data: saleRow, error: saleErr } = await supabase
      .from("travel_sales")
      .select("id, store_id")
      .eq("id", data.saleId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (saleErr || !saleRow) {
      throw new Error("Venda não encontrada ou pertence a outra agência.");
    }
    const { loadStoreCommercialPolicyServer } = await import("@/services/commercial-policies.functions");
    const policy = await loadStoreCommercialPolicyServer(supabase, identity.store_id);
    if (!policy.commissions_enabled || !policy.seller_commission_enabled) {
      return {
        success: true,
        replayed: false,
        allocations: [],
        message: "Comissões desativadas na política comercial da agência.",
      };
    }
    const { data: result, error } = await supabase.rpc("calculate_travel_sale_commissions", {
      p_sale_id: data.saleId,
      p_beneficiary_profile_id: data.beneficiaryProfileId || null,
      p_group_tour_id: data.groupTourId || null,
      p_idempotency_key: data.idempotencyKey || `commission:${identity.store_id}:${data.saleId}`,
    });
    if (error) throw new Error(`Erro ao calcular comissão: ${error.message}`);
    return result;
  });

export const listTravelCommissionAllocations = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().optional(), limit: z.number().int().min(1).max(200).default(100) }).default({}))
  .handler(async ({ data }) => {
    const identity = await requireManager();
    const supabase = getServerClient();
    let query = supabase
      .from("travel_commission_allocations")
      .select("*, travel_commission_rules(name, scope), travel_sales(proposal_id, trip_id, total_cents)")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.status) query = query.eq("status", data.status);
    const { data: rows, error } = await query;
    if (error) throw new Error(`Erro ao listar comissões: ${error.message}`);
    return rows || [];
  });

export const settleTravelCommission = createServerFn({ method: "POST" })
  .validator(z.object({ allocationId: z.string().uuid(), reason: z.string().trim().min(5) }))
  .handler(async ({ data }) => {
    const identity = await requireFinance();
    const supabase = getServerClient();
    const { data: allocRow, error: allocErr } = await supabase
      .from("travel_commission_allocations")
      .select("id, store_id, commission_amount_cents, status")
      .eq("id", data.allocationId)
      .eq("store_id", identity.store_id)
      .maybeSingle();
    if (allocErr || !allocRow) {
      throw new Error("Alocação de comissão não encontrada ou pertence a outra agência.");
    }
    const { data: result, error } = await supabase.rpc("settle_travel_commission", {
      p_allocation_id: data.allocationId,
      p_idempotency_key: `commission-payout:${identity.store_id}:${data.allocationId}`,
      p_reason: data.reason,
    });
    if (error) throw new Error(`Erro ao liquidar comissão: ${error.message}`);
    const wasReplayed = Boolean((result as any)?.replayed);
    const amountCents = Number((allocRow as any)?.commission_amount_cents || 0);
    if (!wasReplayed && amountCents > 0) {
      await supabase.from("financial_transactions").insert({
        store_id: identity.store_id,
        type: "expense_other",
        amount_cents: -amountCents,
        category: "comissao_vendas",
        description: `Liquidação de comissão de viagem (${data.allocationId.slice(0, 8)}) — ${data.reason}`,
        reference_date: new Date().toISOString().slice(0, 10),
        created_by: identity.id,
      });
    }
    return result;
  });

export const listTravelCommissionAudit = createServerFn({ method: "GET" })
  .validator(z.object({ allocationId: z.string().uuid().optional(), limit: z.number().int().min(1).max(200).default(100) }).default({}))
  .handler(async ({ data }) => {
    const identity = await requireManager();
    const supabase = getServerClient();
    let query = supabase
      .from("travel_commission_audit")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.allocationId) query = query.eq("allocation_id", data.allocationId);
    const { data: rows, error } = await query;
    if (error) throw new Error(`Erro ao consultar auditoria de comissão: ${error.message}`);
    return rows || [];
  });
