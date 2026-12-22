import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeSupplierPaymentPolicy,
  resolveMaxInstallmentsFromOptions,
} from "@/lib/tourism/payment-policy";
import { calculateQuoteTotals } from "@/lib/tourism/pricing";
import { resolveProposalCommercialOffer } from "@/lib/tourism/proposal-payment-calc";
import { resolveStorePaymentPolicy } from "@/lib/pricing/payment-policy";

describe("Lote 2 — Fallbacks Zero-Fake & Gift Checkout Guardrails", () => {
  it("normalizeSupplierPaymentPolicy e resolveMaxInstallmentsFromOptions não fabricam 12x quando não configurados", () => {
    const emptyPolicy = normalizeSupplierPaymentPolicy({});
    expect(emptyPolicy.maxCardInstallments).toBe(1);
    expect(emptyPolicy.maxBoletoInstallments).toBe(1);
    expect(emptyPolicy.pixDiscountPct).toBe(0);

    const resolved = resolveMaxInstallmentsFromOptions([]);
    expect(resolved.maxInstallments).toBe(1);
    expect(resolved.maxCardInstallments).toBe(1);
    expect(resolved.maxBoletoInstallments).toBe(1);
  });

  it("calculateQuoteTotals e resolveCommercialOffer não fabricam 10x quando parcelas não foram configuradas", () => {
    const totals = calculateQuoteTotals({
      pricing: {
        total_price_cents: 500000,
        installments_options: [],
      },
      adults_count: 2,
    } as any);
    expect(totals.parcelasCartao).toBe(1);
    expect(totals.descontoPixPercentual).toBe(0);

    const offer = resolveProposalCommercialOffer({
      totalCents: 500000,
      pricingInstallments: [],
      paymentDisplayConfig: {},
    });
    expect(offer.maxInstallments).toBe(1);
    expect(offer.pixDiscountPercent).toBe(0);
    expect(offer.pixFinalCents).toBe(500000);
  });

  it("guardrail estático: gift-campaigns.functions.ts expõe preview e alocação pós-aceite Zero-Trust", () => {
    const fnPath = path.resolve(process.cwd(), "src/services/gift-campaigns.functions.ts");
    const content = fs.readFileSync(fnPath, "utf8");
    expect(content).toContain("export const getPublicProposalGiftPreview");
    expect(content).toContain("export const allocatePublicProposalAcceptedGifts");
    expect(content).toContain('prop.status !== "accepted"');
  });

  it("guardrail estático: TravelProposalCheckoutModal integra preview e liberação de brindes sem fallback 12x", () => {
    const modalPath = path.resolve(
      process.cwd(),
      "src/components/tourism/studio/travel-proposal-checkout-modal.tsx",
    );
    const content = fs.readFileSync(modalPath, "utf8");
    expect(content).toContain("getPublicProposalGiftPreview");
    expect(content).toContain("allocatePublicProposalAcceptedGifts");
    expect(content).not.toContain("?.maxInstallments || 12");
  });

  it("guardrail estático: workspace.turismo.fornecedores.tsx não fabrica markups 12/14/8%", () => {
    const routePath = path.resolve(
      process.cwd(),
      "src/routes/workspace.turismo.fornecedores.tsx",
    );
    const content = fs.readFileSync(routePath, "utf8");
    expect(content).not.toContain("app_markup_percent ?? 12");
    expect(content).not.toContain("agency_markup_percent ?? 14");
    expect(content).not.toContain("corporate_markup_percent ?? 8");
  });

  it("resolveStorePaymentPolicy não fabrica 12x, 3x sem juros ou 10% sinal quando a loja não configurou", () => {
    const emptyPolicy = resolveStorePaymentPolicy({ settings: {} });
    expect(emptyPolicy.channels.online_store.methods.credit_card.max_installments).toBe(1);
    expect(emptyPolicy.channels.online_store.methods.credit_card.interest_free_installments).toBe(0);
    expect(emptyPolicy.channels.online_store.methods.credit_card.monthly_interest_rate_bps).toBe(0);
    expect(emptyPolicy.channels.online_store.methods.pix.max_discount_bps).toBe(0);
    expect(emptyPolicy.deposit_policy.default_deposit_bps).toBe(0);
  });

  it("guardrail estático: serviços de loja/fatura/catálogo não fabricam 12x, 3x ou 2.99% juros", () => {
    const files = [
      "src/services/store.functions.ts",
      "src/services/commercial-invoices.functions.ts",
      "src/services/unified-listing.functions.ts",
      "src/services/travel-suppliers.functions.ts",
      "src/services/travel-catalog.functions.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).not.toContain("max_installments ?? 12");
      expect(content).not.toContain("interest_free_installments ?? 3");
      expect(content).not.toContain("installment_interest_rate ?? 2.99");
      expect(content).not.toContain("max_card_installments ?? 12");
    }
  });

  it("guardrail estático: entrega de brinde lança despesa real no DRE (financial_transactions) e pedidos montam SourceGiftsPanel", () => {
    const giftFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/gift-campaigns.functions.ts"),
      "utf8",
    );
    expect(giftFn).toContain('.from("financial_transactions").insert(');
    expect(giftFn).toContain('category: "marketing_brindes"');
    expect(giftFn).toContain("export const listGiftsForSource");

    const orderRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.pedidos.$id.tsx"),
      "utf8",
    );
    expect(orderRoute).toContain("SourceGiftsPanel");
    expect(orderRoute).toContain('sourceType="order"');

    const tripRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.turismo.viagens.$id.tsx"),
      "utf8",
    );
    expect(tripRoute).toContain("SourceGiftsPanel");
    expect(tripRoute).toContain('sourceType="tourism_trip"');
  });

  it("guardrail estático: tourism-quote-copilot consulta tourism_experiences.status = active e travel-package-form sem fallback 10% sinal", () => {
    const copilotFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/tourism-quote-copilot.functions.ts"),
      "utf8",
    );
    expect(copilotFn).toContain('.eq("status", "active")');
    expect(copilotFn).not.toContain('.eq("is_active", true)');

    const pkgForm = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/commerce/travel/travel-package-form.tsx"),
      "utf8",
    );
    expect(pkgForm).not.toContain("depositPercent || 10");
  });
});
