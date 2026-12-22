/**
 * affiliate-ledger.functions.ts
 *
 * BFF Server Functions para o Livro-Razão de Afiliados, Faturas de Lojistas e Hub de Campanhas Globais
 * Padrão Méliuz (Escrow, Maturação e Clawback) + Phia (1-Click Curadoria & Campanhas Externas)
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { loadStoreCommercialPolicyServer } from "@/services/commercial-policies.functions";
import { reconcileAffiliatePartnerTotalsServer } from "@/services/commission-orchestrator.server";
import {
  calculateCommissionSplit,
  calculateMonthlyInvoiceTotals,
  computeCommissionMaturityDate,
  applyClawbackOnOrderCancellation,
  generatePhiaCuratedAffiliateLink,
} from "@/lib/affiliate/affiliate-ledger-engine";

type ServerSupabase = ReturnType<typeof getServerClient>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Recomputa de forma determinística os totais de uma fatura mensal diretamente
 * a partir do livro-razão `affiliate_commission_ledger` (elimina race conditions e double-counts).
 */
export async function recomputeMerchantAffiliateInvoiceServer(
  supabase: ServerSupabase,
  invoiceId: string,
): Promise<void> {
  if (!invoiceId) return;
  const { data: rows, error } = await supabase
    .from("affiliate_commission_ledger")
    .select("total_commission_cents, order_gross_cents, status")
    .eq("invoice_id", invoiceId);

  if (error || !Array.isArray(rows)) return;

  const totals = calculateMonthlyInvoiceTotals(
    rows.map((r: any) => ({
      totalCommissionCents: Math.max(0, Number(r.total_commission_cents || 0)),
      orderGrossCents: Math.max(0, Number(r.order_gross_cents || 0)),
      status: r.status,
    })),
  );

  await supabase
    .from("merchant_affiliate_invoices")
    .update({
      total_tracked_sales_cents: totals.totalTrackedSalesCents,
      total_valid_commission_cents: totals.totalValidCommissionCents,
      total_cancelled_commission_cents: totals.totalCancelledCommissionCents,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoiceId);
}

/**
 * Helper autoritativo server-side para rastrear comissão de afiliado no checkout.
 * - Lê `store_id` e `total_cents`/`subtotal_cents` exclusivamente da tabela `orders` no banco (Zero Client Trust).
 * - Respeita `store_commercial_policies.commissions_enabled` e taxa configurada sem fallback hardcoded `|| 5`.
 * - Idempotente por `(store_id, order_id, affiliate_user_id)` — impede duplicação de ledger e fatura.
 */
export async function trackOrderCommissionServer(
  supabase: ServerSupabase,
  params: { orderId: string; referralHandle: string },
): Promise<{
  success: boolean;
  replayed?: boolean;
  ledgerId?: string;
  commissionCents?: number;
  affiliateShareCents?: number;
  customerCashbackCents?: number;
  reason?: string;
  error?: string;
}> {
  const cleanRef = String(params.referralHandle || "").trim();
  if (!params.orderId || !cleanRef) {
    return { success: false, reason: "Pedido ou código de indicação ausente." };
  }

  // 1. Carrega pedido autoritativo do banco (proíbe confiar em valores enviados pelo cliente)
  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select("id, store_id, subtotal_cents, total_cents")
    .eq("id", params.orderId)
    .maybeSingle();

  if (orderErr || !order?.store_id) {
    return { success: false, reason: "Pedido não encontrado para atribuição de afiliado." };
  }

  const authoritativeStoreId = order.store_id;
  const authoritativeGrossCents = Math.max(
    0,
    Number(order.subtotal_cents ?? order.total_cents ?? 0),
  );
  if (authoritativeGrossCents <= 0) {
    return { success: true, commissionCents: 0, reason: "Valor comissionável zerado." };
  }

  // 2. Verifica política comercial SSOT da loja
  const policy = await loadStoreCommercialPolicyServer(supabase, authoritativeStoreId);
  if (!policy.commissions_enabled) {
    return {
      success: true,
      commissionCents: 0,
      reason: "Comissões desativadas na política comercial da loja.",
    };
  }

  // 3. Localiza parceiro por handle ou UUID
  const partnerQuery = supabase
    .from("affiliate_partners")
    .select("id, user_id, handle, commission_rate_percent, status");

  const { data: partner } = UUID_PATTERN.test(cleanRef)
    ? await partnerQuery.eq("id", cleanRef).maybeSingle()
    : await partnerQuery.eq("handle", cleanRef.toLowerCase()).maybeSingle();

  if (!partner || partner.status !== "active") {
    return { success: false, reason: "Parceiro inativo ou inexistente" };
  }

  // 4. Guarda de idempotência antes de tocar na fatura mensal da loja
  const { data: existingEntry } = await supabase
    .from("affiliate_commission_ledger")
    .select("id, affiliate_share_cents, customer_cashback_cents, total_commission_cents")
    .eq("store_id", authoritativeStoreId)
    .eq("order_id", order.id)
    .eq("affiliate_user_id", partner.user_id)
    .maybeSingle();

  if (existingEntry?.id) {
    return {
      success: true,
      replayed: true,
      ledgerId: existingEntry.id,
      commissionCents: Number(existingEntry.total_commission_cents || 0),
      affiliateShareCents: Number(existingEntry.affiliate_share_cents || 0),
      customerCashbackCents: Number(existingEntry.customer_cashback_cents || 0),
    };
  }

  // 5. Resolve taxa exclusivamente das configurações SSOT (zero fallback || 5)
  let commissionRate = Math.max(0, Number(partner.commission_rate_percent ?? 0));

  const { data: partnership } = await supabase
    .from("affiliate_store_partnerships")
    .select("custom_commission_pct, status")
    .eq("store_id", authoritativeStoreId)
    .eq("affiliate_user_id", partner.user_id)
    .maybeSingle();

  if (
    partnership &&
    partnership.status === "approved" &&
    partnership.custom_commission_pct !== null &&
    partnership.custom_commission_pct !== undefined
  ) {
    commissionRate = Math.max(0, Number(partnership.custom_commission_pct));
  }

  // 6. Calcula o split em centavos inteiros
  const split = calculateCommissionSplit({
    orderGrossCents: authoritativeGrossCents,
    commissionRatePct: commissionRate,
  });

  if (split.totalCommissionCents <= 0) {
    return { success: true, commissionCents: 0, reason: "Taxa de comissão igual a 0%." };
  }

  // 7. Insere PRIMEIRO no Livro-Razão com trava de unicidade (impede inflar fatura em replay concorrente)
  const { data: ledgerEntry, error } = await supabase
    .from("affiliate_commission_ledger")
    .insert({
      order_id: order.id,
      store_id: authoritativeStoreId,
      affiliate_user_id: partner.user_id,
      invoice_id: null,
      source_type: "internal_store",
      referral_handle: partner.handle || cleanRef.toLowerCase(),
      order_gross_cents: authoritativeGrossCents,
      commission_rate_pct: commissionRate,
      total_commission_cents: split.totalCommissionCents,
      affiliate_share_cents: split.affiliateShareCents,
      platform_fee_cents: split.platformFeeCents,
      customer_cashback_cents: split.customerCashbackCents,
      status: "tracked_pending",
    })
    .select()
    .single();

  if (error) {
    if (String(error.code) === "23505") {
      return { success: true, replayed: true, commissionCents: split.totalCommissionCents };
    }
    console.error("[affiliate-ledger] Erro ao gravar ledger de comissão:", error);
    return { success: false, error: error.message };
  }

  // 8. Localiza ou cria a fatura mensal aberta da loja (YYYY-MM), vincula ao ledger e recomputa do SSOT
  const now = new Date();
  const referenceMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  let { data: invoice } = await supabase
    .from("merchant_affiliate_invoices")
    .select("id")
    .eq("store_id", authoritativeStoreId)
    .eq("reference_month", referenceMonth)
    .maybeSingle();

  if (!invoice) {
    const { data: createdInvoice, error: invCreateErr } = await supabase
      .from("merchant_affiliate_invoices")
      .insert({
        store_id: authoritativeStoreId,
        reference_month: referenceMonth,
        total_tracked_sales_cents: authoritativeGrossCents,
        total_valid_commission_cents: split.totalCommissionCents,
        total_cancelled_commission_cents: 0,
        status: "open_accumulating",
      })
      .select("id")
      .single();

    if (invCreateErr && String(invCreateErr.code) === "23505") {
      const { data: refetchedInvoice } = await supabase
        .from("merchant_affiliate_invoices")
        .select("id")
        .eq("store_id", authoritativeStoreId)
        .eq("reference_month", referenceMonth)
        .maybeSingle();
      invoice = refetchedInvoice;
    } else {
      invoice = createdInvoice;
    }
  }

  if (invoice?.id) {
    await supabase
      .from("affiliate_commission_ledger")
      .update({ invoice_id: invoice.id, updated_at: new Date().toISOString() })
      .eq("id", ledgerEntry.id);

    await recomputeMerchantAffiliateInvoiceServer(supabase, invoice.id);
  }

  await reconcileAffiliatePartnerTotalsServer(supabase, partner.user_id).catch(() => null);

  return {
    success: true,
    replayed: false,
    ledgerId: ledgerEntry.id,
    commissionCents: split.totalCommissionCents,
    affiliateShareCents: split.affiliateShareCents,
    customerCashbackCents: split.customerCashbackCents,
  };
}

// ---------------------------------------------------------------------------
// 1. RASTREAMENTO E REGISTRO DE COMISSÃO NO CHECKOUT (ORDEM PENDENTE)
// ---------------------------------------------------------------------------

export const trackOrderCommissionInput = z.object({
  orderId: z.string().uuid("ID do pedido inválido"),
  storeId: z.string().uuid("ID da loja inválido"),
  referralHandle: z.string().min(1, "Código ou handle de referência obrigatório"),
  orderGrossCents: z.number().int().nonnegative(),
});

/**
 * Registra a comissão da venda no exato momento da criação do pedido.
 * Nasce em estado 'tracked_pending' e vincula-se à fatura mensal aberta da loja.
 */
export const trackOrderCommissionOnCheckout = createServerFn({ method: "POST" })
  .validator(trackOrderCommissionInput)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    if (!identity.id && !identity.customer_id && !identity.store_id) {
      throw new Error("Unauthorized: Identidade requerida para rastrear comissão.");
    }
    const supabase = getServerClient();
    return trackOrderCommissionServer(supabase, {
      orderId: input.orderId,
      referralHandle: input.referralHandle,
    });
  });

// ---------------------------------------------------------------------------
// 2. SINCRONIZAÇÃO DE STATUS DO PEDIDO & CLAWBACK (MÉLIUZ)
// ---------------------------------------------------------------------------

export const syncCommissionOnOrderStatusChange = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid("ID do pedido inválido"),
      newStatus: z.string(),
      cancellationReason: z.string().optional(),
    })
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Unauthorized: Identidade requerida para sincronizar comissão.");
    }
    const { isPlatformAdminIdentity } = await import("@/lib/identity-core");
    const supabase = getServerClient();

    // 1. Busca comissões associadas a este pedido
    const { data: commissions } = await supabase
      .from("affiliate_commission_ledger")
      .select("*")
      .eq("order_id", input.orderId);

    if (!commissions || commissions.length === 0) {
      return { syncedCount: 0 };
    }

    const ALLOWED_SYNC_ROLES = ["owner", "admin", "manager", "finance", "seller", "cashier"];
    for (const comm of commissions) {
      if (!isPlatformAdminIdentity(identity)) {
        assertStoreAccess(identity, ALLOWED_SYNC_ROLES, comm.store_id);
      }
      // Pedido cancelado ou devolvido -> Clawback Méliuz imediato
      if (["cancelled", "refunded", "returned", "payment_failed"].includes(input.newStatus)) {
        const clawback = applyClawbackOnOrderCancellation({
          currentCommissionStatus: comm.status,
          affiliateShareCents: comm.affiliate_share_cents,
          totalCommissionCents: comm.total_commission_cents,
          cancellationReason: input.cancellationReason || "Cancelamento do pedido no sistema",
        });

        if (clawback.isEligibleForClawback) {
          const { data: cancelledRow } = await supabase
            .from("affiliate_commission_ledger")
            .update({
              status: "cancelled_refunded",
              cancellation_reason: clawback.reason,
              cancelled_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", comm.id)
            .eq("status", comm.status)
            .select("id")
            .maybeSingle();

          // Recomputa a fatura da loja diretamente do ledger (evita lost update)
          if (cancelledRow?.id && comm.invoice_id) {
            await recomputeMerchantAffiliateInvoiceServer(supabase, comm.invoice_id);
          }
        }
      }
      // Pedido entregue -> entra na contagem regressiva de maturação (escrow)
      else if (["delivered", "completed"].includes(input.newStatus)) {
        if (comm.status === "tracked_pending") {
          const maturesAt = computeCommissionMaturityDate(new Date(), 7); // 7 dias legais
          await supabase
            .from("affiliate_commission_ledger")
            .update({
              status: "awaiting_escrow",
              matures_at: maturesAt.toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", comm.id);
        }
      }

      if (comm.affiliate_user_id) {
        await reconcileAffiliatePartnerTotalsServer(supabase, comm.affiliate_user_id).catch(() => null);
      }
    }

    return { syncedCount: commissions.length };
  });

// ---------------------------------------------------------------------------
// 2B. MATURAÇÃO DE ESCROW (awaiting_escrow -> available)
// ---------------------------------------------------------------------------

/**
 * Promove para `available` todas as comissões em `awaiting_escrow` cujo `matures_at <= now()`.
 * Quando `storeId` é omitido (execução via cron diário global), processa todas as lojas.
 */
export async function matureEligibleAffiliateCommissionsServer(
  supabase: ServerSupabase,
  storeId?: string | null,
): Promise<{
  maturedCount: number;
  totalMaturedCents: number;
  affectedUsersCount: number;
}> {
  const nowIso = new Date().toISOString();
  let query = supabase
    .from("affiliate_commission_ledger")
    .update({
      status: "available",
      updated_at: nowIso,
    })
    .eq("status", "awaiting_escrow")
    .lte("matures_at", nowIso);

  if (storeId) {
    query = query.eq("store_id", storeId);
  }

  const { data: maturedRows, error } = await query.select(
    "id, affiliate_user_id, affiliate_share_cents",
  );

  if (error) {
    throw new Error(`Falha ao maturar comissões em garantia: ${error.message}`);
  }

  const affectedUsers = Array.from(
    new Set((maturedRows || []).map((r: any) => String(r.affiliate_user_id || "")).filter(Boolean)),
  );
  for (const uid of affectedUsers) {
    await reconcileAffiliatePartnerTotalsServer(supabase, uid).catch(() => null);
  }

  const totalMaturedCents = (maturedRows || []).reduce(
    (acc: number, r: any) => acc + Math.max(0, Number(r.affiliate_share_cents || 0)),
    0,
  );

  return {
    maturedCount: maturedRows?.length || 0,
    totalMaturedCents,
    affectedUsersCount: affectedUsers.length,
  };
}

export const matureEligibleAffiliateCommissions = createServerFn({ method: "POST" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);
  const supabase = getServerClient();
  const res = await matureEligibleAffiliateCommissionsServer(supabase, identity.store_id);
  return {
    maturedCount: res.maturedCount,
    totalMaturedCents: res.totalMaturedCents,
  };
});

// ---------------------------------------------------------------------------
// 3. EXTRATO DE COMISSÕES PARA O AFILIADO (MÉLIUZ STYLE)
// ---------------------------------------------------------------------------

export const listAffiliateCommissionsForPartner = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();

  if (!identity?.id) {
    return {
      summary: {
        pendingTrackingCents: 0,
        awaitingEscrowCents: 0,
        availableCents: 0,
        totalPaidOutCents: 0,
        cancelledCents: 0,
      },
      items: [],
    };
  }

  const { data: commissions, error } = await supabase
    .from("affiliate_commission_ledger")
    .select(`
      id,
      order_id,
      store_id,
      source_type,
      order_gross_cents,
      commission_rate_pct,
      affiliate_share_cents,
      customer_cashback_cents,
      status,
      matures_at,
      cancellation_reason,
      created_at,
      stores (
        name,
        slug,
        logo_url
      )
    `)
    .eq("affiliate_user_id", identity.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !commissions) {
    return {
      summary: {
        pendingTrackingCents: 0,
        awaitingEscrowCents: 0,
        availableCents: 0,
        totalPaidOutCents: 0,
        cancelledCents: 0,
      },
      items: [],
    };
  }

  let pendingTrackingCents = 0;
  let awaitingEscrowCents = 0;
  let availableCents = 0;
  let totalPaidOutCents = 0;
  let cancelledCents = 0;

  for (const c of commissions) {
    const val = Number(c.affiliate_share_cents) || 0;
    if (c.status === "tracked_pending") pendingTrackingCents += val;
    else if (c.status === "awaiting_escrow") awaitingEscrowCents += val;
    else if (c.status === "available") availableCents += val;
    else if (c.status === "paid_out") totalPaidOutCents += val;
    else if (c.status === "cancelled_refunded") cancelledCents += val;
  }

  return {
    summary: {
      pendingTrackingCents,
      awaitingEscrowCents,
      availableCents,
      totalPaidOutCents,
      cancelledCents,
    },
    items: commissions,
  };
});

// ---------------------------------------------------------------------------
// 4. FATURAS MENSAIS E CONCILIAÇÃO PARA A EMPRESA (WORKSPACE LOJA)
// ---------------------------------------------------------------------------

export const listMerchantAffiliateInvoices = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

  const { data, error } = await supabase
    .from("merchant_affiliate_invoices")
    .select("*")
    .eq("store_id", identity.store_id)
    .order("reference_month", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data;
});

// ---------------------------------------------------------------------------
// 5. HUB DE CAMPANHAS EXTERNAS (BOOKING, PRODUTOS NATURAIS, ETC. - PHIA STYLE)
// ---------------------------------------------------------------------------

export const listExternalAffiliateCampaigns = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();

  const { data, error } = await supabase
    .from("external_affiliate_campaigns")
    .select("*")
    .eq("is_active", true)
    .order("default_commission_pct", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data;
});

/**
 * Adiciona uma campanha externa curada (Booking.com, Produtos Naturais, etc.)
 * diretamente na vitrine do criador com 1 clique (Phia Style).
 */
export const addExternalCampaignToCreatorShowcase = createServerFn({ method: "POST" })
  .validator(
    z.object({
      campaignId: z.string().uuid("ID de campanha inválido"),
      customTitle: z.string().max(120).optional(),
      customDescription: z.string().max(300).optional(),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity?.id) {
      throw new Error("Não autenticado.");
    }

    // 1. Busca perfil de criador do usuário
    const { data: creator } = await supabase
      .from("creator_profiles")
      .select("id, handle")
      .eq("user_id", identity.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!creator) {
      throw new Error("Crie primeiro sua vitrine de criador para adicionar campanhas.");
    }

    // 2. Busca campanha externa
    const { data: campaign } = await supabase
      .from("external_affiliate_campaigns")
      .select("*")
      .eq("id", input.campaignId)
      .maybeSingle();

    if (!campaign) {
      throw new Error("Campanha não encontrada.");
    }

    // 3. Gera link de afiliação curado Phia com subid
    const curatedLink = generatePhiaCuratedAffiliateLink({
      baseUrl: campaign.base_url,
      paramTemplate: campaign.affiliate_param_template,
      affiliateHandle: creator.handle,
      affiliateUserId: identity.id,
    });

    // 4. Grava em creator_showcase_products como item curado
    const { data: savedItem, error } = await supabase
      .from("creator_showcase_products")
      .insert({
        creator_profile_id: creator.id,
        custom_title: input.customTitle || campaign.partner_name,
        custom_description: input.customDescription || campaign.headline,
        external_url: curatedLink,
        is_external_campaign: true,
        campaign_id: campaign.id,
        is_pinned: true,
      })
      .select()
      .single();

    if (error) {
      console.error("[affiliate-ledger] Erro ao adicionar campanha à vitrine:", error);
      throw new Error("Falha ao adicionar campanha à vitrine.");
    }

    return {
      success: true,
      curatedLink,
      item: savedItem,
    };
  });

// ---------------------------------------------------------------------------
// 6. AUTORIZAÇÃO BILATERAL LOJA <-> AFILIADO
// ---------------------------------------------------------------------------

export const requestStoreAffiliatePartnership = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid("ID da loja inválido"),
      notes: z.string().max(300).optional(),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity?.id) {
      throw new Error("Não autenticado.");
    }

    const { data: storeRow } = await supabase
      .from("stores")
      .select("id, settings")
      .eq("id", input.storeId)
      .maybeSingle();

    if (!storeRow) {
      throw new Error("Loja não encontrada.");
    }

    const autoApprove = Boolean((storeRow.settings as any)?.affiliate_auto_approve === true);

    const { data, error } = await supabase
      .from("affiliate_store_partnerships")
      .upsert(
        {
          store_id: input.storeId,
          affiliate_user_id: identity.id,
          status: autoApprove ? "approved" : "pending",
          notes: input.notes || null,
          approved_at: autoApprove ? new Date().toISOString() : null,
        },
        { onConflict: "store_id, affiliate_user_id" }
      )
      .select()
      .single();

    if (error) {
      throw new Error("Falha ao registrar parceria com a loja.");
    }

    return { success: true, partnership: data };
  });

export const listStoreAffiliatePartnerships = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

  const primaryRes = await supabase
    .from("affiliate_store_partnerships")
    .select("id, store_id, affiliate_user_id, custom_commission_pct, status, visibility_status, notes, approved_at, created_at")
    .eq("store_id", identity.store_id)
    .order("created_at", { ascending: false });

  let rows: any[] | null = primaryRes.data as any[] | null;
  let error = primaryRes.error;
  if (error && /visibility_status/i.test(error.message)) {
    const fallbackRes = await supabase
      .from("affiliate_store_partnerships")
      .select("id, store_id, affiliate_user_id, custom_commission_pct, status, notes, approved_at, created_at")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false });
    rows = fallbackRes.data as any[] | null;
    error = fallbackRes.error;
  }

  if (error || !rows) return [];

  const userIds = Array.from(new Set(rows.map((r: any) => r.affiliate_user_id).filter(Boolean)));
  const partnerMap = new Map<string, { handle: string; display_name: string }>();
  if (userIds.length > 0) {
    const { data: partners } = await supabase
      .from("affiliate_partners")
      .select("user_id, handle, display_name")
      .in("user_id", userIds);
    for (const p of (partners || []) as any[]) {
      partnerMap.set(p.user_id, {
        handle: p.handle || "",
        display_name: p.display_name || p.handle || "Afiliado",
      });
    }
  }

  return rows.map((r: any) => ({
    ...r,
    affiliateName: partnerMap.get(r.affiliate_user_id)?.display_name || "Afiliado",
    affiliateHandle: partnerMap.get(r.affiliate_user_id)?.handle || "",
  }));
});

export const reviewStoreAffiliatePartnership = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnershipId: z.string().uuid(),
      status: z.enum(["approved", "rejected", "pending", "revoked"]),
      visibilityStatus: z.enum(["visible", "hidden", "blocked"]).optional(),
      customCommissionPct: z.number().min(0).max(100).nullable().optional(),
      notes: z.string().max(300).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const patch: Record<string, any> = {
      status: input.status,
      approved_at: input.status === "approved" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (input.visibilityStatus !== undefined) {
      patch.visibility_status = input.visibilityStatus;
    }
    if (input.customCommissionPct !== undefined) {
      patch.custom_commission_pct = input.customCommissionPct;
    }
    if (input.notes !== undefined) {
      patch.notes = input.notes;
    }

    let { data: updated, error } = await supabase
      .from("affiliate_store_partnerships")
      .update(patch)
      .eq("id", input.partnershipId)
      .eq("store_id", identity.store_id)
      .select("*")
      .single();

    if (error && /visibility_status/i.test(error.message)) {
      delete patch.visibility_status;
      const retry = await supabase
        .from("affiliate_store_partnerships")
        .update(patch)
        .eq("id", input.partnershipId)
        .eq("store_id", identity.store_id)
        .select("*")
        .single();
      updated = retry.data;
      error = retry.error;
    }

    if (error || !updated) {
      throw new Error("Falha ao atualizar parceria de afiliado.");
    }
    return { success: true, partnership: updated };
  });

/**
 * Permite ao admin/gerente/empresário ativar, ocultar ou bloquear o perfil de afiliado vinculado à loja
 * e ajustar a taxa de comissão individual server-side.
 */
export const updateStoreAffiliatePartnerControl = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnerId: z.string().uuid(),
      status: z.enum(["active", "suspended", "inactive"]).optional(),
      commissionRatePercent: z.number().min(0).max(100).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const patch: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (input.status !== undefined) {
      patch.status = input.status;
    }
    if (input.commissionRatePercent !== undefined) {
      patch.commission_rate_percent = input.commissionRatePercent;
    }

    const { data: updated, error } = await supabase
      .from("affiliate_partners")
      .update(patch)
      .eq("id", input.partnerId)
      .eq("store_id", identity.store_id)
      .select("id, handle, display_name, status, commission_rate_percent")
      .single();

    if (error || !updated) {
      throw new Error("Parceiro não encontrado nesta loja ou falha ao atualizar controle.");
    }

    return { success: true, partner: updated };
  });

/**
 * Cadastro/ativação manual de afiliado ou parceiro pelo admin/gerente da empresa.
 * Vincula usuário existente (por @handle ou e-mail) à loja com taxa de comissão individual e status aprovado.
 */
export const createStoreAffiliatePartnershipByHandle = createServerFn({ method: "POST" })
  .validator(
    z.object({
      handle: z
        .string()
        .min(2, "Informe o @handle do afiliado/criador")
        .max(40),
      customCommissionPct: z.number().min(0).max(100).nullable().optional(),
      notes: z.string().max(300).optional(),
      autoApprove: z.boolean().default(true),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const cleanHandle = input.handle.toLowerCase().trim().replace(/^@/, "");
    const { data: partner } = await supabase
      .from("affiliate_partners")
      .select("id, user_id, handle, display_name")
      .eq("handle", cleanHandle)
      .maybeSingle();

    let targetUserId = partner?.user_id || null;
    if (!targetUserId) {
      const { data: creator } = await supabase
        .from("creator_profiles")
        .select("user_id")
        .eq("handle", cleanHandle)
        .maybeSingle();
      targetUserId = creator?.user_id || null;
    }

    if (!targetUserId) {
      throw new Error(`Nenhum perfil de afiliado/criador encontrado com @${cleanHandle}.`);
    }

    const status = input.autoApprove ? "approved" : "pending";
    const { data: saved, error } = await supabase
      .from("affiliate_store_partnerships")
      .upsert(
        {
          store_id: identity.store_id,
          affiliate_user_id: targetUserId,
          status,
          custom_commission_pct: input.customCommissionPct ?? null,
          notes: input.notes?.trim() || null,
          approved_at: status === "approved" ? new Date().toISOString() : null,
        },
        { onConflict: "store_id, affiliate_user_id" },
      )
      .select("*")
      .single();

    if (error || !saved) {
      throw new Error("Falha ao vincular afiliado à empresa.");
    }

    return { success: true, partnership: saved, handle: cleanHandle };
  });

/**
 * Registra cobrança real de verba de marketing / ad-spend / taxa de parceria.
 * Se a tabela `affiliate_marketing_charges` estiver disponível, persiste como cobrança
 * rastreável (pending -> paid/cancelled); quando `markAsPaidNow=true`, lança também no financeiro.
 */
export const recordAffiliateMarketingCharge = createServerFn({ method: "POST" })
  .validator(
    z.object({
      amountCents: z.number().int().positive("Valor deve ser maior que zero"),
      description: z.string().min(3, "Descrição obrigatória").max(200),
      partnerHandle: z.string().max(40).optional(),
      dueDate: z.string().max(20).optional(),
      chargeType: z.enum(["receita_verba_marketing", "despesa_verba_marketing"]).default("receita_verba_marketing"),
      markAsPaidNow: z.boolean().default(true),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const cleanHandle = input.partnerHandle ? input.partnerHandle.toLowerCase().trim().replace(/^@/, "") : null;
    const isRevenue = input.chargeType === "receita_verba_marketing";
    const signedAmountCents = isRevenue ? input.amountCents : -input.amountCents;
    const labelPrefix = cleanHandle
      ? `[Verba Marketing @${cleanHandle}] `
      : "[Verba Marketing Afiliados] ";

    let affiliateUserId: string | null = null;
    if (cleanHandle) {
      const { data: partnerRow } = await supabase
        .from("affiliate_partners")
        .select("user_id")
        .eq("handle", cleanHandle)
        .maybeSingle();
      affiliateUserId = partnerRow?.user_id || null;
    }

    let createdTx: any = null;
    if (input.markAsPaidNow) {
      const { data: tx, error } = await supabase
        .from("financial_transactions")
        .insert({
          store_id: identity.store_id,
          type: isRevenue ? "income_other" : "expense_other",
          amount_cents: signedAmountCents,
          category: "verba_marketing_afiliados",
          description: `${labelPrefix}${input.description.trim()}`,
          reference_date: new Date().toISOString().slice(0, 10),
          created_by: identity.id,
        })
        .select("id, amount_cents, category, description, reference_date")
        .single();

      if (error || !tx) {
        throw new Error(`Falha ao lançar verba de marketing: ${error?.message || "Erro desconhecido"}`);
      }
      createdTx = tx;
    }

    let createdCharge: any = null;
    const chargeInsert = await supabase
      .from("affiliate_marketing_charges")
      .insert({
        store_id: identity.store_id,
        affiliate_user_id: affiliateUserId,
        affiliate_handle: cleanHandle,
        description: input.description.trim(),
        amount_cents: input.amountCents,
        due_date: input.dueDate || null,
        status: input.markAsPaidNow ? "paid" : "pending",
        paid_at: input.markAsPaidNow ? new Date().toISOString() : null,
        financial_transaction_id: createdTx?.id || null,
        created_by: identity.id,
      })
      .select("id, affiliate_handle, description, amount_cents, due_date, status, paid_at, created_at")
      .single();

    if (!chargeInsert.error) {
      createdCharge = chargeInsert.data;
    } else if (!/affiliate_marketing_charges|does not exist|schema cache/i.test(chargeInsert.error.message)) {
      throw new Error(`Falha ao registrar cobrança de verba de marketing: ${chargeInsert.error.message}`);
    }

    return { success: true, transaction: createdTx, charge: createdCharge };
  });

export const listAffiliateMarketingCharges = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

  const { data, error } = await supabase
    .from("affiliate_marketing_charges")
    .select("id, affiliate_handle, description, amount_cents, due_date, status, paid_at, created_at")
    .eq("store_id", identity.store_id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !data) return [];
  return data;
});

export const updateAffiliateMarketingChargeStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      chargeId: z.string().uuid(),
      status: z.enum(["paid", "cancelled"]),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from("affiliate_marketing_charges")
      .update({
        status: input.status,
        paid_at: input.status === "paid" ? nowIso : null,
        updated_at: nowIso,
      })
      .eq("id", input.chargeId)
      .eq("store_id", identity.store_id)
      .in("status", ["pending", "overdue"])
      .select("id, affiliate_handle, description, amount_cents, status")
      .maybeSingle();

    if (error || !updated) {
      throw new Error("Cobrança não encontrada ou já processada.");
    }

    if (input.status === "paid") {
      const labelPrefix = updated.affiliate_handle
        ? `[Verba Marketing @${updated.affiliate_handle}] `
        : "[Verba Marketing Afiliados] ";
      const { data: tx, error: txErr } = await supabase
        .from("financial_transactions")
        .insert({
          store_id: identity.store_id,
          type: "income_other",
          amount_cents: Math.abs(Number(updated.amount_cents || 0)),
          category: "verba_marketing_afiliados",
          description: `${labelPrefix}${updated.description}`,
          reference_date: nowIso.slice(0, 10),
          created_by: identity.id,
        })
        .select("id")
        .single();

      if (txErr) {
        await supabase
          .from("affiliate_marketing_charges")
          .update({ status: "pending", paid_at: null, updated_at: new Date().toISOString() })
          .eq("id", updated.id)
          .eq("store_id", identity.store_id);
        throw new Error(`Falha ao lançar recebimento no financeiro: ${txErr.message}`);
      }

      if (tx?.id) {
        await supabase
          .from("affiliate_marketing_charges")
          .update({ financial_transaction_id: tx.id })
          .eq("id", updated.id)
          .eq("store_id", identity.store_id);
      }
    }

    return { success: true, charge: updated };
  });

export const recomputeMerchantAffiliateInvoice = createServerFn({ method: "POST" })
  .validator(z.object({ invoiceId: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const { data: inv, error } = await supabase
      .from("merchant_affiliate_invoices")
      .select("id")
      .eq("id", input.invoiceId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (error || !inv) {
      throw new Error("Fatura não encontrada nesta loja.");
    }

    await recomputeMerchantAffiliateInvoiceServer(supabase, inv.id);
    return { success: true, invoiceId: inv.id };
  });

export const markMerchantAffiliateInvoicePaid = createServerFn({ method: "POST" })
  .validator(z.object({ invoiceId: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from("merchant_affiliate_invoices")
      .update({
        status: "reconciled_paid",
        paid_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", input.invoiceId)
      .eq("store_id", identity.store_id)
      .in("status", ["open_accumulating", "closed_pending_payment", "overdue"])
      .select("id, status, paid_at")
      .maybeSingle();

    if (error || !updated) {
      throw new Error("Fatura não encontrada ou já liquidada.");
    }

    return { success: true, invoice: updated };
  });
