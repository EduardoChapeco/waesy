/**
 * tender.ts — SSOT de meios de pagamento e validação de pagamento multi-forma.
 * Módulo puro (sem UI, DOM ou Supabase). Valores sempre em centavos inteiros.
 * Spec: docs/specs/SPEC-20261216-EXCURSOES-PAGAMENTO-MULTIFORMA.md
 */

export const PAYMENT_METHODS = [
  "cash",
  "pix",
  "debit",
  "credit",
  "transfer",
  "boleto",
  "carne",
  "voucher_credit",
  "operator_billed",
  "other",
] as const;

export type TenderPaymentMethod = (typeof PAYMENT_METHODS)[number];

export type TenderStatus = "paid" | "pending" | "billed" | "cancelled";

export interface PaymentTender {
  method: TenderPaymentMethod;
  amount_cents: number;
  status: TenderStatus;
  installments?: number;
  due_date?: string | null;
  financial_account_id?: string | null;
  payer_name?: string | null;
  payer_document?: string | null;
  external_ref?: string | null;
}

export const PAYMENT_METHOD_LABELS: Record<TenderPaymentMethod, string> = {
  cash: "Dinheiro",
  pix: "PIX",
  debit: "Cartão de débito",
  credit: "Cartão de crédito",
  transfer: "Transferência",
  boleto: "Boleto",
  carne: "Carnê",
  voucher_credit: "Crédito / vale",
  operator_billed: "Faturado operadora",
  other: "Outro",
};

const LEGACY_ALIASES: Record<string, TenderPaymentMethod> = {
  // inglês (reserva manual, checkout, pacotes, caixa PDV)
  cash: "cash",
  pix: "pix",
  credit_card: "credit",
  credit: "credit",
  debit_card: "debit",
  debit: "debit",
  corporate_card: "credit",
  carne: "carne",
  transfer: "transfer",
  boleto: "boleto",
  manual: "other",
  other: "other",
  whatsapp: "other",
  // português (rateio da viagem / comissões)
  dinheiro: "cash",
  cartao_credito: "credit",
  cartao_debito: "debit",
  cartao_operadora: "credit",
  cartao_virtual: "credit",
  transferencia: "transfer",
  deposito_bancario: "transfer",
  boleto_agencia: "boleto",
  boleto_operadora: "boleto",
  boleto_financeira_operadora: "boleto",
  faturado: "operator_billed",
  fatura_abatida: "operator_billed",
  credito_operadora: "voucher_credit",
  voucher_credit: "voucher_credit",
  operator_billed: "operator_billed",
  outro: "other",
};

export function normalizePaymentMethod(raw: string | null | undefined): TenderPaymentMethod {
  const key = String(raw ?? "")
    .trim()
    .toLowerCase();
  return LEGACY_ALIASES[key] ?? "other";
}

/** Vocabulário do caixa PDV / cash_register_entries. */
export function toCashRegisterMethod(
  method: TenderPaymentMethod,
): "cash" | "credit" | "debit" | "pix" | "other" {
  switch (method) {
    case "cash":
    case "pix":
    case "credit":
    case "debit":
      return method;
    default:
      return "other";
  }
}

/** Vocabulário do caixa da viagem (group_tour_cash_ledger). */
export function toTourCashMethod(method: TenderPaymentMethod): "cash" | "pix" | "corporate_card" | "other" {
  switch (method) {
    case "cash":
    case "pix":
      return method;
    case "credit":
    case "debit":
      return "corporate_card";
    default:
      return "other";
  }
}

export interface TenderValidationResult {
  ok: boolean;
  errors: string[];
  totalTendersCents: number;
  remainingCents: number;
}

export function validateTenders(tenders: PaymentTender[], totalCents: number): TenderValidationResult {
  const errors: string[] = [];
  const total = Number.isInteger(totalCents) && totalCents >= 0 ? totalCents : 0;
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    errors.push("Total da venda inválido.");
  }

  let sum = 0;
  tenders.forEach((t, i) => {
    const n = i + 1;
    if (t.status === "cancelled") return;
    if (!Number.isInteger(t.amount_cents)) {
      errors.push(`Forma ${n}: valor deve ser inteiro em centavos.`);
      return;
    }
    if (t.amount_cents <= 0) {
      errors.push(`Forma ${n}: valor deve ser maior que zero.`);
      return;
    }
    const inst = t.installments ?? 1;
    if (!Number.isInteger(inst) || inst < 1 || inst > 48) {
      errors.push(`Forma ${n}: parcelas devem estar entre 1 e 48.`);
    }
    sum += t.amount_cents;
  });

  if (sum > total) {
    errors.push("Soma das formas de pagamento maior que o total.");
  }

  return {
    ok: errors.length === 0,
    errors,
    totalTendersCents: sum,
    remainingCents: Math.max(0, total - sum),
  };
}

export interface TenderSummary {
  paidCents: number;
  pendingCents: number;
  billedCents: number;
  unallocatedCents: number;
}

export function summarizeTenders(tenders: PaymentTender[], totalCents: number): TenderSummary {
  let paid = 0;
  let pending = 0;
  let billed = 0;
  for (const t of tenders) {
    if (t.status === "cancelled") continue;
    const amt = Number.isInteger(t.amount_cents) && t.amount_cents > 0 ? t.amount_cents : 0;
    if (t.status === "paid") paid += amt;
    else if (t.status === "billed" || t.method === "operator_billed") billed += amt;
    else pending += amt;
  }
  return {
    paidCents: paid,
    pendingCents: pending,
    billedCents: billed,
    unallocatedCents: Math.max(0, totalCents - paid - pending - billed),
  };
}

export interface InstallmentSlice {
  number: number;
  amount_cents: number;
  due_date: string;
}

function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function splitInstallments(amountCents: number, count: number, firstDueDate: string): InstallmentSlice[] {
  if (!Number.isInteger(amountCents) || amountCents <= 0) return [];
  if (!Number.isInteger(count) || count < 1 || count > 48) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)) return [];
  const base = Math.floor(amountCents / count);
  const remainder = amountCents - base * count;
  return Array.from({ length: count }, (_, idx) => ({
    number: idx + 1,
    amount_cents: idx === 0 ? base + remainder : base,
    due_date: addMonthsIso(firstDueDate, idx),
  }));
}
