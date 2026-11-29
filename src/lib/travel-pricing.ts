import type { TravelOfferPricing } from "@/types/corporate-travel";

export type TravelFarePricingMode = "net" | "gross";
export type TravelSalesChannel = "app" | "agency" | "consultant" | "whatsapp" | "corporate";

export interface SupplierChannelMarkupPolicy {
  app_markup_percent?: number | null;
  agency_markup_percent?: number | null;
  corporate_markup_percent?: number | null;
  fare_pricing_mode?: TravelFarePricingMode | null;
  commission_rate?: number | null;
}

export interface NormalizedPricingParams {
  netAmountCents: number;
  taxAmountCents?: number;
  supplierFeeCents?: number;
  agencyMarkupPercent?: number;
  agencyFixedFeeCents?: number;
  farePricingMode?: TravelFarePricingMode;
  currency?: string;
}

/**
 * Resolve o percentual efetivo de markup comercial a partir do cadastro de
 * Fornecedores (`travel_suppliers`) conforme canal de venda e regime da tarifa.
 * Em tarifas `gross` (comissão já embutida no valor bruto da operadora), não
 * aplica markup adicional duplicado sobre o cliente.
 */
export function resolveSupplierChannelMarkup(params: {
  channel: TravelSalesChannel;
  supplier?: SupplierChannelMarkupPolicy | null;
  fallbackPercent?: number;
}): { effectiveMarkupPercent: number; farePricingMode: TravelFarePricingMode } {
  const mode: TravelFarePricingMode =
    params.supplier?.fare_pricing_mode === "gross" ? "gross" : "net";

  if (mode === "gross") {
    return { effectiveMarkupPercent: 0, farePricingMode: "gross" };
  }

  const fallback =
    typeof params.fallbackPercent === "number" &&
    Number.isFinite(params.fallbackPercent) &&
    params.fallbackPercent >= 0
      ? params.fallbackPercent
      : 10;

  let candidate: number | null | undefined;
  if (params.channel === "app") {
    candidate = params.supplier?.app_markup_percent;
  } else if (params.channel === "corporate") {
    candidate = params.supplier?.corporate_markup_percent;
  } else {
    candidate = params.supplier?.agency_markup_percent;
  }

  const resolved =
    typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0 && candidate <= 100
      ? candidate
      : fallback;

  return { effectiveMarkupPercent: resolved, farePricingMode: "net" };
}

/**
 * Normaliza o preço final sem dependência de provider, banco ou runtime server.
 * NET + TAXES + SUPPLIER FEE + AGENCY MARKUP + SERVICE FEE = SELLING TOTAL
 * (Em modo `gross`, a margem da agência já está embutida na tarifa bruta.)
 */
export function calculateNormalizedPricing(params: NormalizedPricingParams): TravelOfferPricing {
  const net = Math.max(0, params.netAmountCents);
  const taxes = Math.max(0, params.taxAmountCents ?? 0);
  const supplierFee = Math.max(0, params.supplierFeeCents ?? 0);

  const isGross = params.farePricingMode === "gross";
  const markupPct = isGross ? 0 : Math.max(0, params.agencyMarkupPercent ?? 10);
  const markupAmount = Math.round((net * markupPct) / 100);
  const serviceFee = Math.max(0, params.agencyFixedFeeCents ?? 0);

  return {
    net_amount_cents: net,
    tax_amount_cents: taxes,
    supplier_fee_cents: supplierFee,
    agency_markup_cents: markupAmount,
    service_fee_cents: serviceFee,
    selling_total_cents: net + taxes + supplierFee + markupAmount + serviceFee,
    currency: params.currency || "BRL",
  };
}
