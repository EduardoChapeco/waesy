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
  computeCommissionMaturityDate,
  applyClawbackOnOrderCancellation,
  generatePhiaCuratedAffiliateLink,
} from "@/lib/affiliate/affiliate-ledger-engine";

type ServerSupabase = ReturnType<typeof getServerClient>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  // 7. Localiza ou cria a fatura mensal aberta da loja (YYYY-MM)
  const now = new Date();
  const referenceMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  let { data: invoice } = await supabase
    .from("merchant_affiliate_invoices")
    .select("id, total_tracked_sales_cents, total_valid_commission_cents")
    .eq("store_id", authoritativeStoreId)
    .eq("reference_month", referenceMonth)
    .maybeSingle();

  if (!invoice) {
    const { data: createdInvoice } = await supabase
      .from("merchant_affiliate_invoices")
      .insert({
        store_id: authoritativeStoreId,
        reference_month: referenceMonth,
        total_tracked_sales_cents: authoritativeGrossCents,
        total_valid_commission_cents: split.totalCommissionCents,
        status: "open_accumulating",
      })
      .select()
      .single();
    invoice = createdInvoice;
  } else {
    await supabase
      .from("merchant_affiliate_invoices")
      .update({
        total_tracked_sales_cents:
          (Number(invoice.total_tracked_sales_cents) || 0) + authoritativeGrossCents,
        total_valid_commission_cents:
          (Number(invoice.total_valid_commission_cents) || 0) + split.totalCommissionCents,
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);
  }

  // 8. Insere linha no Livro-Razão de Comissões (affiliate_commission_ledger)
  const { data: ledgerEntry, error } = await supabase
    .from("affiliate_commission_ledger")
    .insert({
      order_id: order.id,
      store_id: authoritativeStoreId,
      affiliate_user_id: partner.user_id,
      invoice_id: invoice?.id || null,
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
          await supabase
            .from("affiliate_commission_ledger")
            .update({
              status: "cancelled_refunded",
              cancellation_reason: clawback.reason,
              cancelled_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", comm.id);

          // Abate da fatura da loja
          if (comm.invoice_id) {
            const { data: invoice } = await supabase
              .from("merchant_affiliate_invoices")
              .select("total_cancelled_commission_cents, total_valid_commission_cents")
              .eq("id", comm.invoice_id)
              .maybeSingle();

            if (invoice) {
              await supabase
                .from("merchant_affiliate_invoices")
                .update({
                  total_cancelled_commission_cents:
                    (Number(invoice.total_cancelled_commission_cents) || 0) + comm.total_commission_cents,
                  total_valid_commission_cents: Math.max(
                    0,
                    (Number(invoice.total_valid_commission_cents) || 0) - comm.total_commission_cents
                  ),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", comm.invoice_id);
            }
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

  const { data: rows, error } = await supabase
    .from("affiliate_store_partnerships")
    .select("id, store_id, affiliate_user_id, custom_commission_pct, status, notes, approved_at, created_at")
    .eq("store_id", identity.store_id)
    .order("created_at", { ascending: false });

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
      status: z.enum(["approved", "rejected", "pending"]),
      customCommissionPct: z.number().min(0).max(100).nullable().optional(),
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
    if (input.customCommissionPct !== undefined) {
      patch.custom_commission_pct = input.customCommissionPct;
    }

    const { data: updated, error } = await supabase
      .from("affiliate_store_partnerships")
      .update(patch)
      .eq("id", input.partnershipId)
      .eq("store_id", identity.store_id)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error("Falha ao atualizar parceria de afiliado.");
    }
    return { success: true, partnership: updated };
  });
