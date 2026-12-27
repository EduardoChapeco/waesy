/**
 * comanda-receipt.ts — Builder Puro Multi-Nicho de Recibo & Conferência Térmica
 *
 * Unifica a geração de `ThermalReceiptData` (80mm / 58mm / ESC/POS) para:
 * - Salões de Beleza, Barbearias, Clínicas, Saúde, Odonto, Psicologia e Pet (`salon_comanda`)
 * - Gastronomia, Bares e Restaurantes (`table_comanda`)
 * - Assistências Técnicas, Oficinas e Automotivo (`service_order`)
 * - Varejo, Supermercado, Farmácia e Atacado (`pos_sale`)
 */

import type { ThermalReceiptData, ThermalReceiptItem, ThermalReceiptPayment } from "./thermal-printer";

export type ComandaReceiptKind =
  | "salon_comanda"
  | "table_comanda"
  | "service_order"
  | "pos_sale";

export interface ComandaReceiptBuildInput {
  kind: ComandaReceiptKind;
  isConference?: boolean;
  storeName: string;
  storeCnpj?: string;
  storeAddress?: string;
  storePhone?: string;
  id: string;
  code?: string;
  date?: string | Date;
  customerName?: string;
  customerDoc?: string;
  customerPhone?: string;
  professionalName?: string;
  assistantName?: string;
  tableOrLabel?: string;
  equipmentLabel?: string;
  vehiclePlate?: string;
  hasActivePass?: boolean;
  items: Array<{
    title: string;
    qty: number;
    unitPriceCents: number;
    totalCents?: number;
    sku?: string;
    itemType?: "service" | "product" | "part" | "package";
  }>;
  discountCents?: number;
  tipCents?: number;
  totalCents?: number;
  payments?: Array<{
    method: string;
    amountCents: number;
    payerLabel?: string;
  }>;
  paymentMethod?: string;
  changeCents?: number;
  notes?: string;
  returnReminderAt?: string | null;
}

const PAYMENT_LABEL_MAP: Record<string, string> = {
  pix: "pix",
  credit_card: "credit",
  credit: "credit",
  debit_card: "debit",
  debit: "debit",
  cash: "cash",
  card: "credit",
  package_credit: "voucher",
  voucher: "voucher",
  at_location: "A Pagar",
  other: "Outros",
};

export function normalizeComandaPaymentMethod(raw?: string | null): string {
  const key = String(raw || "").trim().toLowerCase();
  return PAYMENT_LABEL_MAP[key] || (key ? key : "other");
}

export function buildComandaThermalReceipt(input: ComandaReceiptBuildInput): ThermalReceiptData {
  const items: ThermalReceiptItem[] = (input.items || []).map((item) => {
    const qty = Math.max(1, Math.round(Number(item.qty || 1)));
    const unitPriceCents = Math.max(0, Math.round(Number(item.unitPriceCents || 0)));
    const totalCents =
      item.totalCents != null ? Math.max(0, Math.round(Number(item.totalCents))) : qty * unitPriceCents;
    const typeTag =
      item.itemType === "service"
        ? "[SERV] "
        : item.itemType === "product"
          ? "[PROD] "
          : item.itemType === "part"
            ? "[PEÇA] "
            : item.itemType === "package"
              ? "[PCT] "
              : "";
    return {
      title: `${typeTag}${item.title || "Item"}`,
      qty,
      unitPriceCents,
      totalCents,
      sku: item.sku,
    };
  });

  const subtotalCents = items.reduce((sum, i) => sum + i.totalCents, 0);
  const discountCents = Math.min(
    subtotalCents,
    Math.max(0, Math.round(Number(input.discountCents || 0))),
  );
  const tipCents = Math.max(0, Math.round(Number(input.tipCents || 0)));
  const computedTotal = Math.max(0, subtotalCents - discountCents + tipCents);
  const totalCents =
    input.totalCents != null ? Math.max(0, Math.round(Number(input.totalCents))) : computedTotal;

  const payments: ThermalReceiptPayment[] =
    input.payments && input.payments.length > 0
      ? input.payments.map((p) => ({
          method: normalizeComandaPaymentMethod(p.method),
          amountCents: Math.max(0, Math.round(Number(p.amountCents || 0))),
          payerLabel: p.payerLabel,
        }))
      : input.isConference
        ? [{ method: "CONFERÊNCIA (A PAGAR)", amountCents: totalCents }]
        : input.paymentMethod
          ? [{ method: normalizeComandaPaymentMethod(input.paymentMethod), amountCents: totalCents }]
          : [];

  const amountPaidCents = input.isConference
    ? 0
    : payments.reduce((sum, p) => sum + p.amountCents, 0) || totalCents;

  const saleId = input.code || `#${String(input.id || "").slice(0, 8).toUpperCase()}`;

  let serviceMode = "counter";
  let tableOrComanda = saleId;
  if (input.kind === "table_comanda") {
    serviceMode = "table";
    tableOrComanda = input.tableOrLabel || saleId;
  } else if (input.kind === "salon_comanda") {
    serviceMode = "comanda";
    tableOrComanda = input.isConference
      ? `CONFERÊNCIA ${saleId}`
      : input.tableOrLabel || `SALÃO ${saleId}`;
  } else if (input.kind === "service_order") {
    serviceMode = "comanda";
    tableOrComanda = `OS ${saleId}${input.vehiclePlate ? ` • ${input.vehiclePlate.toUpperCase()}` : ""}`;
  }

  const noteParts: string[] = [];
  if (input.isConference) {
    noteParts.push("DOCUMENTO DE CONFERÊNCIA — NÃO QUITA A CONTA.");
  }
  if (input.professionalName) {
    const proLabel = input.kind === "service_order" ? "Técnico" : "Profissional";
    noteParts.push(`${proLabel}: ${input.professionalName}`);
  }
  if (input.assistantName) {
    noteParts.push(`Assistente: ${input.assistantName}`);
  }
  if (input.equipmentLabel) {
    noteParts.push(`Equipamento/Veículo: ${input.equipmentLabel}`);
  }
  if (input.hasActivePass) {
    noteParts.push("Serviço principal coberto por Passe/Pacote ativo.");
  }
  if (tipCents > 0) {
    noteParts.push(`Inclui gorjeta: R$ ${(tipCents / 100).toFixed(2).replace(".", ",")}`);
  }
  if (input.returnReminderAt) {
    noteParts.push(
      `Retorno sugerido: ${new Date(input.returnReminderAt).toLocaleDateString("pt-BR")}`,
    );
  }
  if (input.notes?.trim()) {
    noteParts.push(input.notes.trim());
  }

  return {
    storeName: input.storeName || "Estabelecimento",
    storeCnpj: input.storeCnpj,
    storeAddress: input.storeAddress,
    storePhone: input.storePhone,
    saleId,
    date: input.date || new Date(),
    serviceMode,
    tableOrComanda,
    customerName: input.customerName || "Cliente",
    customerDoc: input.customerDoc,
    items,
    subtotalCents,
    discountCents: discountCents > 0 ? discountCents : undefined,
    totalCents,
    amountPaidCents,
    changeCents: input.changeCents,
    payments,
    notes: noteParts.length > 0 ? noteParts.join(" | ") : undefined,
  };
}
