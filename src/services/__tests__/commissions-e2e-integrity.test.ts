import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  calculateTransactionalCommission,
  distributeCommissionSplitsExactCents,
  resolveDynamicCommissionRule,
} from "@/lib/commercial/commission-calculator";
import { DEFAULT_STORE_COMMERCIAL_POLICY } from "@/lib/commercial/commercial-policies";
import {
  calculateCommissionSplit,
  applyClawbackOnOrderCancellation,
} from "@/lib/affiliate/affiliate-ledger-engine";

const ROOT = process.cwd();
const readRepoFile = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), "utf8");

describe("Commissions E2E Integrity — Motor Canônico Multi-Vertical (Zero Fallbacks)", () => {
  it("[EARS-1/2] retorna 0 centavos quando nenhuma taxa está configurada (zero fallback 5%/10%/30%/60%)", () => {
    const res = calculateTransactionalCommission({
      grossBaseCents: 150000,
      policy: DEFAULT_STORE_COMMERCIAL_POLICY,
    });
    expect(res.enabled).toBe(false);
    expect(res.ruleOrigin).toBe("unconfigured_zero");
    expect(res.commissionAmountCents).toBe(0);
    expect(res.commissionRatePercent).toBe(0);
  });

  it("[EARS-1] bloqueia comissão quando política global da loja ou seller_commission_enabled está OFF", () => {
    const resGlobalOff = calculateTransactionalCommission({
      grossBaseCents: 200000,
      policy: { ...DEFAULT_STORE_COMMERCIAL_POLICY, commissions_enabled: false, default_seller_commission_pct: 10 },
      memberStoreCommissionRatePct: 12,
      explicitRatePctOverride: 15,
    });
    expect(resGlobalOff.enabled).toBe(false);
    expect(resGlobalOff.ruleOrigin).toBe("disabled_store_policy");
    expect(resGlobalOff.commissionAmountCents).toBe(0);

    const resSellerOff = calculateTransactionalCommission({
      grossBaseCents: 200000,
      policy: { ...DEFAULT_STORE_COMMERCIAL_POLICY, seller_commission_enabled: false, default_seller_commission_pct: 10 },
      memberStoreCommissionRatePct: 12,
    });
    expect(resSellerOff.enabled).toBe(false);
    expect(resSellerOff.commissionAmountCents).toBe(0);
  });

  it("[EARS-1] bloqueia comissão quando membro individual ou acordo de parceiro desativa comissão", () => {
    const resMemberOff = calculateTransactionalCommission({
      grossBaseCents: 100000,
      policy: { ...DEFAULT_STORE_COMMERCIAL_POLICY, default_seller_commission_pct: 8 },
      memberCommissionEnabled: false,
      memberStoreCommissionRatePct: 10,
    });
    expect(resMemberOff.enabled).toBe(false);
    expect(resMemberOff.ruleOrigin).toBe("disabled_member");
    expect(resMemberOff.commissionAmountCents).toBe(0);

    const resPartnerOff = calculateTransactionalCommission({
      grossBaseCents: 100000,
      policy: DEFAULT_STORE_COMMERCIAL_POLICY,
      serviceSplitRule: { commission_type: "percent", commission_value: 50 },
      partnerAgreement: { receives_commission: false },
    });
    expect(resPartnerOff.enabled).toBe(false);
    expect(resPartnerOff.ruleOrigin).toBe("disabled_partner_agreement");
    expect(resPartnerOff.commissionAmountCents).toBe(0);
  });

  it("[EARS-1] aplica precedência determinística de dynamic_commission_rules (seller+product > seller > product > store) e ignora expiradas", () => {
    const rules = [
      { id: "r-store", seller_id: null, product_id: null, rate_percentage: 2, status: "active", valid_until: null },
      { id: "r-prod", seller_id: null, product_id: "prod-1", rate_percentage: 4, status: "active", valid_until: null },
      { id: "r-seller", seller_id: "seller-1", product_id: null, rate_percentage: 6, status: "active", valid_until: null },
      { id: "r-both-exp", seller_id: "seller-1", product_id: "prod-1", rate_percentage: 25, status: "active", valid_until: "2020-01-01T00:00:00Z" },
      { id: "r-both-ok", seller_id: "seller-1", product_id: "prod-2", rate_percentage: 9, status: "active", valid_until: "2030-01-01T00:00:00Z" },
    ];

    const matchSeller = resolveDynamicCommissionRule({
      rules,
      sellerId: "seller-1",
      productIds: ["prod-1"],
      referenceDateIso: "2026-12-18T12:00:00Z",
    });
    expect(matchSeller?.rule.id).toBe("r-seller");
    expect(matchSeller?.origin).toBe("dynamic_rule_seller");

    const matchBoth = resolveDynamicCommissionRule({
      rules,
      sellerId: "seller-1",
      productIds: ["prod-2"],
      referenceDateIso: "2026-12-18T12:00:00Z",
    });
    expect(matchBoth?.rule.id).toBe("r-both-ok");
    expect(matchBoth?.origin).toBe("dynamic_rule_seller_product");
  });

  it("[EARS-3] calcula corretamente service_collaborator_splits + deduções da Lei do Salão Parceiro em integer cents", () => {
    const res = calculateTransactionalCommission({
      grossBaseCents: 20000, // R$ 200,00
      discountCents: 2000, // R$ 20,00
      gatewayFeeCents: 600, // R$ 6,00
      consumedProductsCostCents: 1500, // R$ 15,00
      policy: DEFAULT_STORE_COMMERCIAL_POLICY,
      serviceSplitRule: {
        commission_type: "percent",
        commission_value: 50,
        calculation_base: "gross",
      },
      partnerAgreement: {
        receives_commission: true,
        gateway_fee_bearer: "split_50", // -300
        discount_bearer: "store_100", // 0
        consumed_products_deduction: "pro_commission", // -1500
        admin_fee_active: true,
        admin_fee_percentage: 5, // 5% de 10000 = -500
        admin_fee_base: "net",
      },
    });
    // Gross commission = 50% de 20000 = 10000; Deductions = 300 + 1500 + 500 = 2300; Net = 7700
    expect(res.enabled).toBe(true);
    expect(res.ruleOrigin).toBe("service_split_percent");
    expect(res.grossCommissionCents).toBe(10000);
    expect(res.deductionsCents).toBe(2300);
    expect(res.commissionAmountCents).toBe(7700);
  });

  it("[EARS-3] distribui splits multi-vendedor preservando soma exata em centavos (zero centavo perdido)", () => {
    const splits = distributeCommissionSplitsExactCents(100, [
      { beneficiaryId: "u1", sharePct: 33.33 },
      { beneficiaryId: "u2", sharePct: 33.33 },
      { beneficiaryId: "u3", sharePct: 33.34 },
    ]);
    const total = splits.reduce((acc, s) => acc + s.amountCents, 0);
    expect(total).toBe(100);
    expect(splits.every((s) => Number.isInteger(s.amountCents) && s.amountCents > 0)).toBe(true);
  });

  it("[EARS-3] suporta override fixo em centavos (pacotes/eventos) respeitando teto bruto e política OFF", () => {
    const fixedOn = calculateTransactionalCommission({
      grossBaseCents: 10000,
      policy: DEFAULT_STORE_COMMERCIAL_POLICY,
      explicitFixedAmountCentsOverride: 2500,
    });
    expect(fixedOn.enabled).toBe(true);
    expect(fixedOn.commissionAmountCents).toBe(2500);
    expect(fixedOn.commissionRatePercent).toBe(25);

    const fixedOff = calculateTransactionalCommission({
      grossBaseCents: 10000,
      policy: { ...DEFAULT_STORE_COMMERCIAL_POLICY, commissions_enabled: false },
      explicitFixedAmountCentsOverride: 2500,
    });
    expect(fixedOff.enabled).toBe(false);
    expect(fixedOff.commissionAmountCents).toBe(0);
  });

  it("[EARS-4] clawback de afiliado bloqueia estorno após paid_out e anula integralmente quando pendente/escrow", () => {
    const split = calculateCommissionSplit({ orderGrossCents: 100000, commissionRatePct: 10 });
    expect(split.totalCommissionCents).toBe(10000);
    expect(split.affiliateShareCents + split.platformFeeCents + split.customerCashbackCents).toBe(10000);

    const pendingClawback = applyClawbackOnOrderCancellation({
      currentCommissionStatus: "tracked_pending",
      affiliateShareCents: split.affiliateShareCents,
      totalCommissionCents: split.totalCommissionCents,
    });
    expect(pendingClawback.isEligibleForClawback).toBe(true);
    expect(pendingClawback.newStatus).toBe("cancelled_refunded");

    const paidClawback = applyClawbackOnOrderCancellation({
      currentCommissionStatus: "paid_out",
      affiliateShareCents: split.affiliateShareCents,
      totalCommissionCents: split.totalCommissionCents,
    });
    expect(paidClawback.isEligibleForClawback).toBe(false);
    expect(paidClawback.clawbackAmountCents).toBe(0);
  });
});

describe("Commissions E2E Integrity — Regressão Anti-Fake, Propagação e Segurança Zero-Trust", () => {
  it("[COM-01/COM-02/COM-03] migration 20270824000000 corrige cancel_order, idempotência e bloqueia RPCs/RLS cross-tenant", () => {
    const sql = readRepoFile("supabase/migrations/20270824000000_commissions_e2e_ssot_idempotency_and_rls_hardening.sql");
    // Fix COM-01: cancel_order usa colunas reais employee_id e commission_amount_cents (nunca seller_id / amount_cents)
    expect(sql).toContain("uq_commissions_store_idempotency");
    expect(sql).toContain("uq_affiliate_commission_ledger_order_affiliate");
    expect(sql).toContain("store_commission_rate");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toContain("v_commission.employee_id");
    expect(sql).toContain("v_commission.commission_amount_cents");
    expect(sql).not.toContain("v_commission.seller_id");
    expect(sql).not.toContain("v_order_id");
    // Fix COM-02: REVOKE EXECUTE de authenticated em cancel_order, calculate_travel_sale_commissions e settle_travel_commission
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.cancel_order(UUID, TEXT) FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.calculate_travel_sale_commissions(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.settle_travel_commission(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated");
    // Fix COM-03: RLS multi-tenant estrito em event_ticket_affiliates e service_package_commissions
    expect(sql).toContain('DROP POLICY IF EXISTS "event_ticket_affiliates_access" ON public.event_ticket_affiliates');
    expect(sql).toContain('DROP POLICY IF EXISTS "service_package_commissions_access" ON public.service_package_commissions');
    expect(sql).toContain("public.is_platform_admin()");
  });

  it("[FK-01/FK-02/FK-04/COM-04/COM-06] affiliates.functions.ts erradica minting de 50000 tokens, 8% fake, commissions:[] e double-payout", () => {
    const src = readRepoFile("src/services/affiliates.functions.ts");
    expect(src).not.toContain("balance: 50000");
    expect(src).not.toContain("balance_pending_maturity: 25000");
    expect(src).not.toContain("Math.round((p.price_cents || 0) * 0.08)");
    expect(src).not.toContain("commissions: [],\n    recentClicks:");
    // Contrato getMyCommissionProfile expõe todos os campos esperados por _store.conta.comissoes.tsx
    expect(src).toContain("total_commission_cents: totalCommissionCents");
    expect(src).toContain("paid_commission_cents: paidCommissionCents");
    // Guarda otimista em payAffiliateCommission e adminProcessPayoutRequest
    expect(src).toContain('.eq("paid_commission_cents", prevPaidCents)');
    expect(src).toContain('.in("status", ["pending", "processing"])');
  });

  it("[FK-03/COM-05] affiliate-ledger.functions.ts não força 5% hardcoded, lê pedido do DB e checa store_commercial_policies", () => {
    const src = readRepoFile("src/services/affiliate-ledger.functions.ts");
    expect(src).not.toContain("Number(partner.commission_rate_percent) || 5");
    expect(src).toContain("export async function trackOrderCommissionServer");
    expect(src).toContain("loadStoreCommercialPolicyServer");
    expect(src).toContain("reconcileAffiliatePartnerTotalsServer");
  });

  it("[COM-03] listPackageCommissions e listEventTicketAffiliates exigem identidade e assertStoreAccess", () => {
    const pkgSrc = readRepoFile("src/services/service-packages.functions.ts");
    const pkgBlock = pkgSrc.slice(pkgSrc.indexOf("export const listPackageCommissions"), pkgSrc.indexOf("export const savePackageCommission"));
    expect(pkgBlock).toContain("getServerIdentity()");
    expect(pkgBlock).toContain("assertStoreAccess");

    const evtSrc = readRepoFile("src/services/events.functions.ts");
    const evtBlock = evtSrc.slice(evtSrc.indexOf("export const listEventTicketAffiliates"), evtSrc.indexOf("export const saveEventTicketAffiliate"));
    expect(evtBlock).toContain("getServerIdentity()");
    expect(evtBlock).toContain("assertStoreAccess");
    expect(evtSrc).not.toContain("commissionPercent: z.number().min(0).max(100).default(5.0)");
  });

  it("[COM-07] todos os produtores transacionais (checkout, order, orders, pdv, booking, service-orders, service-packages, classifieds-events, deals, financial-settlement) propagam e estornam comissões", () => {
    expect(readRepoFile("src/services/checkout.functions.ts")).toContain("trackOrderCommissionServer");
    expect(readRepoFile("src/services/quick-order.functions.ts")).toContain("trackOrderCommissionServer");
    expect(readRepoFile("src/services/multi-store-checkout.functions.ts")).toContain("trackOrderCommissionServer");
    expect(readRepoFile("src/services/order.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/order.functions.ts")).toContain("reverseTransactionalCommissionsServer");
    expect(readRepoFile("src/services/group-tour-seats-and-closing.functions.ts")).toContain('agent_commission_status: "cancelled"');
    expect(readRepoFile("src/routes/workspace.turismo.comissoes.tsx")).not.toContain('Number(tsForm.taxRatePct.replace(",", ".")) || 6');
    expect(readRepoFile("src/routes/workspace.financeiro.comissoes.tsx")).not.toContain("parseFloat(editingRate)");
    expect(readRepoFile("src/services/orders.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/orders.functions.ts")).toContain("reverseTransactionalCommissionsServer");
    expect(readRepoFile("src/services/pdv.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/booking.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/booking.functions.ts")).toContain("reverseTransactionalCommissionsServer");
    expect(readRepoFile("src/services/service-orders.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/service-orders.functions.ts")).toContain("reverseTransactionalCommissionsServer");
    expect(readRepoFile("src/services/service-packages.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/classifieds-events.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/deals.functions.ts")).toContain("recordTransactionalCommissionServer");
    expect(readRepoFile("src/services/deals.functions.ts")).toContain("reverseTransactionalCommissionsServer");
    expect(readRepoFile("src/services/financial-settlement.functions.ts")).toContain("recordTransactionalCommissionServer");
    // Downstream RH & Metas sincronizados sem hardcode 0.1
    expect(readRepoFile("src/services/hr.functions.ts")).toContain("pendingCommissionsCents");
    expect(readRepoFile("src/services/revenue-goals.functions.ts")).not.toContain("Math.round(data.monthlyGoalCents * 0.1)");
  });

  it("[FK-05/B.23] mobility.functions.ts não fabrica breakdown sintético 85%/5%/10%", () => {
    const src = readRepoFile("src/services/mobility.functions.ts");
    expect(src).not.toContain("Math.round(totalCents * 0.85)");
    expect(src).not.toContain("Math.round(totalCents * 0.05)");
    expect(src).not.toContain("Math.round(totalCents * 0.1)");
  });

  it("[FK-06..FK-13] UI e componentes de comissões estão livres de fallbacks hardcoded 10%/20%/60%/5000 e parseFloat monetário", () => {
    expect(readRepoFile("src/routes/workspace.configuracoes.parceiros.tsx")).not.toContain("profile?.commissionRate || 10");
    expect(readRepoFile("src/routes/workspace.configuracoes.equipe.tsx")).not.toContain("isTourismStore ? 0 : 60");
    expect(readRepoFile("src/routes/_store.conta.comissoes.tsx")).not.toContain("commission_rate_percent || 10");
    expect(readRepoFile("src/routes/_store.conta.comissoes.tsx")).toContain("parseReaisToCents");
    expect(readRepoFile("src/components/tourism/vouchers/operator-voucher-import-sheet.tsx")).not.toContain("Math.round(gross * 0.1)");
    expect(readRepoFile("src/components/tourism/suppliers/new-supplier-wizard.tsx")).not.toContain("commission_rate ?? 10");
    expect(readRepoFile("src/components/commercial/lead-commission-calculator-sheet.tsx")).not.toContain("|| 5000");
    expect(readRepoFile("src/components/commercial/lead-commission-calculator-sheet.tsx")).not.toContain("initialGross * 0.82");
    expect(readRepoFile("src/components/commercial/lead-commission-calculator-sheet.tsx")).toContain("parseReaisToCents");
  });
});
