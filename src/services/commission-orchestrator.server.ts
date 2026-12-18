/**
 * commission-orchestrator.server.ts
 *
 * Orquestrador Server-Side Canônico e Idempotente de Comissões (SSOT Multi-Vertical).
 * - Conecta todos os produtores transacionais (Pedidos, PDV/Comandas, Agendamentos,
 *   Ordens de Serviço, Faturas Comerciais e Eventos) à tabela canônica `public.commissions`.
 * - Aplica estritamente `store_commercial_policies`, `workspace_members`, `dynamic_commission_rules`,
 *   `service_collaborator_splits` e `workspace_partner_agreements`.
 * - Garante idempotência contra replays/concorrência e ciclo reverso (estorno/clawback) atômico.
 * - Reconcilia totais de `affiliate_partners` diretamente do ledger SSOT `affiliate_commission_ledger`.
 */

import type { getServerClient } from "@/lib/supabase";
import { loadStoreCommercialPolicyServer } from "@/services/commercial-policies.functions";
import { recordLedgerEntryCore } from "@/services/immutable-ledger.functions";
import {
  calculateTransactionalCommission,
  type CommissionSourceType,
  type DynamicCommissionRuleCandidate,
  type PartnerAgreementDeductionConfig,
  type ServiceCollaboratorSplitRule,
} from "@/lib/commercial/commission-calculator";

type ServerSupabase = ReturnType<typeof getServerClient>;

export interface RecordTransactionalCommissionParams {
  storeId: string;
  employeeId: string;
  sourceType: CommissionSourceType;
  sourceId: string;
  orderId?: string | null;
  grossBaseCents: number;
  discountCents?: number;
  gatewayFeeCents?: number;
  consumedProductsCostCents?: number;
  productIds?: string[];
  serviceId?: string | null;
  explicitRatePctOverride?: number | null;
  explicitFixedAmountCentsOverride?: number | null;
  actorId?: string | null;
  actorRole?: string | null;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface RecordTransactionalCommissionResult {
  recorded: boolean;
  replayed?: boolean;
  commissionId?: string | null;
  commissionAmountCents: number;
  commissionRatePercent: number;
  ruleOrigin: string;
  reason: string;
}

function isMissingColumnError(error: any): boolean {
  const msg = String(error?.message || error || "");
  const code = String(error?.code || "");
  return code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(msg);
}

/**
 * Calcula e persiste de forma idempotente uma comissão transacional em `public.commissions`.
 * Nunca inventa taxa quando não configurada e respeita cascata de switches ON/OFF.
 */
export async function recordTransactionalCommissionServer(
  supabase: ServerSupabase,
  params: RecordTransactionalCommissionParams,
): Promise<RecordTransactionalCommissionResult> {
  const { storeId, employeeId, sourceType, sourceId } = params;
  if (!storeId || !employeeId || !sourceId) {
    return {
      recorded: false,
      commissionAmountCents: 0,
      commissionRatePercent: 0,
      ruleOrigin: "unconfigured_zero",
      reason: "Parâmetros mínimos (storeId, employeeId, sourceId) ausentes.",
    };
  }

  const idempotencyKey =
    params.idempotencyKey || `${sourceType}:${sourceId}:${employeeId}`;

  // 1. Checagem rápida de idempotência (evita trabalho redundante em replay)
  const existingCheck = await supabase
    .from("commissions")
    .select("id, commission_amount_cents, commission_rate_percent")
    .eq("store_id", storeId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (!existingCheck.error && existingCheck.data?.id) {
    return {
      recorded: true,
      replayed: true,
      commissionId: existingCheck.data.id,
      commissionAmountCents: Number(existingCheck.data.commission_amount_cents || 0),
      commissionRatePercent: Number(existingCheck.data.commission_rate_percent || 0),
      ruleOrigin: "idempotent_replay",
      reason: "Comissão já registrada anteriormente para esta transação.",
    };
  }

  // Fallback de idempotência por order_id + employee_id caso coluna idempotency_key ainda não exista
  if (params.orderId && isMissingColumnError(existingCheck.error)) {
    const legacyExisting = await supabase
      .from("commissions")
      .select("id, commission_amount_cents, commission_rate_percent")
      .eq("store_id", storeId)
      .eq("order_id", params.orderId)
      .eq("employee_id", employeeId)
      .neq("status", "reversed")
      .maybeSingle();
    if (!legacyExisting.error && legacyExisting.data?.id) {
      return {
        recorded: true,
        replayed: true,
        commissionId: legacyExisting.data.id,
        commissionAmountCents: Number(legacyExisting.data.commission_amount_cents || 0),
        commissionRatePercent: Number(legacyExisting.data.commission_rate_percent || 0),
        ruleOrigin: "idempotent_replay",
        reason: "Comissão já registrada anteriormente para este pedido.",
      };
    }
  }

  // 2. Carregar política comercial SSOT + dados do membro + regras dinâmicas / serviço em paralelo
  const [policy, memberRes, profileRes, dynamicRulesRes, serviceSplitsRes, partnerAgreementRes] =
    await Promise.all([
      loadStoreCommercialPolicyServer(supabase, storeId),
      (async () => {
        const res = await supabase
          .from("workspace_members")
          .select("commission_enabled, store_commission_rate")
          .eq("store_id", storeId)
          .eq("profile_id", employeeId)
          .maybeSingle();
        if (res.error && isMissingColumnError(res.error)) {
          return supabase
            .from("workspace_members")
            .select("profile_id")
            .eq("store_id", storeId)
            .eq("profile_id", employeeId)
            .maybeSingle();
        }
        return res;
      })(),
      supabase
        .from("profiles")
        .select("commission_rate")
        .eq("id", employeeId)
        .maybeSingle(),
      supabase
        .from("dynamic_commission_rules")
        .select("id, seller_id, product_id, rate_percentage, status, valid_until")
        .eq("store_id", storeId)
        .eq("status", "active"),
      params.serviceId
        ? supabase
            .from("service_collaborator_splits")
            .select(
              "employee_id, commission_type, commission_value, discount_source, establishment_split_ratio, calculation_base",
            )
            .eq("store_id", storeId)
            .eq("service_id", params.serviceId)
        : Promise.resolve({ data: null as any[] | null, error: null }),
      params.serviceId || sourceType === "booking"
        ? supabase
            .from("workspace_partner_agreements")
            .select(
              "receives_commission, gateway_fee_bearer, discount_bearer, consumed_products_deduction, admin_fee_active, admin_fee_percentage, admin_fee_base",
            )
            .eq("store_id", storeId)
            .eq("employee_id", employeeId)
            .maybeSingle()
        : Promise.resolve({ data: null as any, error: null }),
    ]);

  // Escolhe split específico do colaborador ou split padrão (employee_id IS NULL) do serviço
  let matchedServiceSplit: ServiceCollaboratorSplitRule | null = null;
  if (Array.isArray(serviceSplitsRes?.data) && serviceSplitsRes.data.length > 0) {
    matchedServiceSplit =
      (serviceSplitsRes.data.find((s: any) => s.employee_id === employeeId) as ServiceCollaboratorSplitRule) ||
      (serviceSplitsRes.data.find((s: any) => !s.employee_id) as ServiceCollaboratorSplitRule) ||
      null;
  }

  const memberRow = memberRes?.data as any;
  const calc = calculateTransactionalCommission({
    grossBaseCents: params.grossBaseCents,
    discountCents: params.discountCents,
    gatewayFeeCents: params.gatewayFeeCents,
    consumedProductsCostCents: params.consumedProductsCostCents,
    policy,
    memberCommissionEnabled: memberRow?.commission_enabled,
    memberStoreCommissionRatePct: memberRow?.store_commission_rate ?? null,
    profileFallbackRatePct: (profileRes?.data as any)?.commission_rate ?? null,
    explicitRatePctOverride: params.explicitRatePctOverride ?? null,
    explicitFixedAmountCentsOverride: params.explicitFixedAmountCentsOverride ?? null,
    dynamicRules: (dynamicRulesRes?.data || []) as DynamicCommissionRuleCandidate[],
    sellerId: employeeId,
    productIds: params.productIds,
    serviceSplitRule: matchedServiceSplit,
    partnerAgreement: (partnerAgreementRes?.data || null) as PartnerAgreementDeductionConfig | null,
  });

  if (!calc.enabled || calc.commissionAmountCents <= 0) {
    return {
      recorded: false,
      commissionAmountCents: 0,
      commissionRatePercent: calc.commissionRatePercent,
      ruleOrigin: calc.ruleOrigin,
      reason: calc.reason,
    };
  }

  const basePayload = {
    store_id: storeId,
    order_id: params.orderId || null,
    employee_id: employeeId,
    commission_base_cents: calc.commissionBaseCents,
    commission_rate_percent: calc.commissionRatePercent,
    commission_amount_cents: calc.commissionAmountCents,
    status: "pending",
  };

  const extendedPayload = {
    ...basePayload,
    source_type: sourceType,
    source_id: sourceId,
    idempotency_key: idempotencyKey,
    metadata: {
      ...(params.metadata || {}),
      rule_origin: calc.ruleOrigin,
      gross_commission_cents: calc.grossCommissionCents,
      deductions_cents: calc.deductionsCents,
    },
  };

  let insertRes = await supabase
    .from("commissions")
    .insert(extendedPayload)
    .select("id")
    .single();

  // Compatibilidade se o banco ainda não aplicou a migration 20270824000000
  if (insertRes.error && isMissingColumnError(insertRes.error)) {
    insertRes = await supabase
      .from("commissions")
      .insert(basePayload)
      .select("id")
      .single();
  }

  // Concorrência: índice único de idempotência capturou replay simultâneo
  if (insertRes.error && String(insertRes.error.code) === "23505") {
    return {
      recorded: true,
      replayed: true,
      commissionId: null,
      commissionAmountCents: calc.commissionAmountCents,
      commissionRatePercent: calc.commissionRatePercent,
      ruleOrigin: "idempotent_replay",
      reason: "Comissão já gravada concorrentemente (idempotência garantida).",
    };
  }

  if (insertRes.error || !insertRes.data) {
    throw new Error(
      `Falha ao gravar comissão (${sourceType}:${sourceId}): ${insertRes.error?.message || "Erro desconhecido"}`,
    );
  }

  // Registro no ledger criptográfico imutável
  await recordLedgerEntryCore({
    transactionType: "commission_accrual",
    amountCents: calc.commissionAmountCents,
    storeId,
    receiverId: employeeId,
    referenceEntityType: "commission",
    referenceEntityId: insertRes.data.id,
    actorId: params.actorId || employeeId,
    actorRole: params.actorRole || "system",
    metadata: {
      source_type: sourceType,
      source_id: sourceId,
      order_id: params.orderId || null,
      rule_origin: calc.ruleOrigin,
      commission_rate_percent: calc.commissionRatePercent,
    },
  }).catch((err) => {
    console.error("[commission-orchestrator] Falha no immutable ledger (accrual):", err);
  });

  return {
    recorded: true,
    replayed: false,
    commissionId: insertRes.data.id,
    commissionAmountCents: calc.commissionAmountCents,
    commissionRatePercent: calc.commissionRatePercent,
    ruleOrigin: calc.ruleOrigin,
    reason: calc.reason,
  };
}

/**
 * Ciclo Reverso Canônico: estorna comissões pendentes (status -> 'reversed') e gera
 * lançamento compensatório negativo idempotente para comissões já pagas (`paid`).
 */
export async function reverseTransactionalCommissionsServer(
  supabase: ServerSupabase,
  params: {
    storeId: string;
    sourceType: CommissionSourceType;
    sourceId: string;
    orderId?: string | null;
    reason: string;
    actorId?: string | null;
    actorRole?: string | null;
  },
): Promise<{ reversedCount: number; clawbackCount: number }> {
  const { storeId, sourceType, sourceId, orderId, reason } = params;
  if (!storeId || (!sourceId && !orderId)) {
    return { reversedCount: 0, clawbackCount: 0 };
  }

  let rowsRes = orderId
    ? await supabase
        .from("commissions")
        .select("*")
        .eq("store_id", storeId)
        .eq("order_id", orderId)
        .neq("source_type", "reversal")
    : await supabase
        .from("commissions")
        .select("*")
        .eq("store_id", storeId)
        .eq("source_type", sourceType)
        .eq("source_id", sourceId);

  if (rowsRes.error && isMissingColumnError(rowsRes.error) && orderId) {
    rowsRes = await supabase
      .from("commissions")
      .select("*")
      .eq("store_id", storeId)
      .eq("order_id", orderId);
  }

  const rows = rowsRes.data || [];
  let reversedCount = 0;
  let clawbackCount = 0;
  const nowIso = new Date().toISOString();

  for (const comm of rows as any[]) {
    const amountCents = Number(comm.commission_amount_cents ?? 0);
    if (amountCents <= 0) continue;

    if (comm.status === "pending" || comm.status === "available") {
      let upd = await supabase
        .from("commissions")
        .update({
          status: "reversed",
          reversal_reason: reason,
          updated_at: nowIso,
        })
        .eq("id", comm.id)
        .eq("store_id", storeId)
        .in("status", ["pending", "available"])
        .select("id")
        .maybeSingle();

      if (upd.error && isMissingColumnError(upd.error)) {
        upd = await supabase
          .from("commissions")
          .update({ status: "reversed", updated_at: nowIso })
          .eq("id", comm.id)
          .eq("store_id", storeId)
          .in("status", ["pending", "available"])
          .select("id")
          .maybeSingle();
      }

      if (!upd.error && upd.data?.id) {
        reversedCount += 1;
      }
    } else if (comm.status === "paid") {
      const reversalKey = `reversal:${comm.id}`;
      const existingReversal = await supabase
        .from("commissions")
        .select("id")
        .eq("store_id", storeId)
        .eq("idempotency_key", reversalKey)
        .maybeSingle();

      if (!existingReversal.error && existingReversal.data?.id) {
        continue;
      }

      const clawbackPayload = {
        store_id: storeId,
        order_id: comm.order_id || orderId || null,
        employee_id: comm.employee_id,
        commission_base_cents: Number(comm.commission_base_cents || 0),
        commission_rate_percent: Number(comm.commission_rate_percent || 0),
        commission_amount_cents: -Math.abs(amountCents),
        status: "pending",
        source_type: "reversal",
        source_id: sourceId || comm.order_id || comm.id,
        reversed_commission_id: comm.id,
        reversal_reason: reason,
        idempotency_key: reversalKey,
      };

      let ins = await supabase
        .from("commissions")
        .insert(clawbackPayload)
        .select("id")
        .maybeSingle();

      if (ins.error && isMissingColumnError(ins.error)) {
        ins = await supabase
          .from("commissions")
          .insert({
            store_id: storeId,
            order_id: comm.order_id || orderId || null,
            employee_id: comm.employee_id,
            commission_base_cents: Number(comm.commission_base_cents || 0),
            commission_rate_percent: Number(comm.commission_rate_percent || 0),
            commission_amount_cents: -Math.abs(amountCents),
            status: "pending",
          })
          .select("id")
          .maybeSingle();
      }

      if (!ins.error && ins.data?.id) {
        clawbackCount += 1;
        await recordLedgerEntryCore({
          transactionType: "commission_reversal",
          amountCents: Math.abs(amountCents),
          storeId,
          receiverId: comm.employee_id,
          referenceEntityType: "commission",
          referenceEntityId: ins.data.id,
          actorId: params.actorId || undefined,
          actorRole: params.actorRole || "system",
          metadata: {
            reversed_commission_id: comm.id,
            source_type: sourceType,
            source_id: sourceId,
            reason,
          },
        }).catch(() => null);
      }
    }
  }

  return { reversedCount, clawbackCount };
}

/**
 * Reconcilia os contadores materializados de `affiliate_partners` diretamente
 * a partir do ledger SSOT `affiliate_commission_ledger` (elimina divergência de saldo).
 */
export async function reconcileAffiliatePartnerTotalsServer(
  supabase: ServerSupabase,
  affiliateUserId: string,
): Promise<{
  totalOrders: number;
  totalGmvCents: number;
  totalCommissionCents: number;
  paidCommissionCents: number;
  availableCents: number;
  trackedPendingCents: number;
  awaitingEscrowCents: number;
}> {
  const { data: ledgerRows, error } = await supabase
    .from("affiliate_commission_ledger")
    .select("order_gross_cents, affiliate_share_cents, status")
    .eq("affiliate_user_id", affiliateUserId);

  if (error || !Array.isArray(ledgerRows)) {
    return {
      totalOrders: 0,
      totalGmvCents: 0,
      totalCommissionCents: 0,
      paidCommissionCents: 0,
      availableCents: 0,
      trackedPendingCents: 0,
      awaitingEscrowCents: 0,
    };
  }

  let totalOrders = 0;
  let totalGmvCents = 0;
  let totalCommissionCents = 0;
  let paidCommissionCents = 0;
  let availableCents = 0;
  let trackedPendingCents = 0;
  let awaitingEscrowCents = 0;

  for (const row of ledgerRows as any[]) {
    if (row.status === "cancelled_refunded") continue;
    const share = Math.max(0, Number(row.affiliate_share_cents || 0));
    const gross = Math.max(0, Number(row.order_gross_cents || 0));
    totalOrders += 1;
    totalGmvCents += gross;
    totalCommissionCents += share;

    if (row.status === "paid_out") paidCommissionCents += share;
    else if (row.status === "available") availableCents += share;
    else if (row.status === "awaiting_escrow") awaitingEscrowCents += share;
    else if (row.status === "tracked_pending") trackedPendingCents += share;
  }

  // Persiste os contadores reconciliados no perfil do parceiro (mantendo paid_commission_cents consistente com saques aprovados)
  const { data: paidRequests } = await supabase
    .from("affiliate_payout_requests")
    .select("amount_cents")
    .eq("user_id", affiliateUserId)
    .eq("status", "paid");

  const paidViaRequestsCents = (paidRequests || []).reduce(
    (sum: number, r: any) => sum + Math.max(0, Number(r.amount_cents || 0)),
    0,
  );
  const reconciledPaidCents = Math.max(paidCommissionCents, paidViaRequestsCents);

  await supabase
    .from("affiliate_partners")
    .update({
      total_orders: totalOrders,
      total_gmv_cents: totalGmvCents,
      total_commission_cents: totalCommissionCents,
      paid_commission_cents: reconciledPaidCents,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", affiliateUserId);

  return {
    totalOrders,
    totalGmvCents,
    totalCommissionCents,
    paidCommissionCents: reconciledPaidCents,
    availableCents: Math.max(0, availableCents - paidViaRequestsCents),
    trackedPendingCents,
    awaitingEscrowCents,
  };
}
