export type BookingDepositSource = "fixed" | "percent" | "store_default" | "none";

export interface BookingDepositInput {
  priceCents: number | null | undefined;
  requiresDeposit?: boolean | null;
  depositCents?: number | null;
  depositPercent?: number | null;
  storePaymentPolicy?: string | null;
  storeDepositPercent?: number | null;
  waivedByPass?: boolean;
}

export interface BookingDepositResolution {
  requiresDeposit: boolean;
  depositCents: number;
  balanceCents: number;
  source: BookingDepositSource;
  percentApplied: number | null;
}

/**
 * Resolve de forma determinística o valor do sinal (entrada antecipada) de um agendamento.
 * Prioridade:
 *  1. Passe de pacote selecionado -> dispensa sinal.
 *  2. Serviço com `requires_deposit = true`:
 *     a. `deposit_cents > 0` (valor fixo)
 *     b. `deposit_percent > 0` (percentual do serviço)
 *     c. `storeDepositPercent > 0` (padrão da loja)
 *  3. Política global da loja `deposit_and_balance` com `storeDepositPercent > 0`.
 */
export function resolveBookingDepositCents(input: BookingDepositInput): BookingDepositResolution {
  const safePrice = Math.max(0, Math.round(Number(input.priceCents || 0)));
  if (input.waivedByPass || safePrice <= 0) {
    return {
      requiresDeposit: false,
      depositCents: 0,
      balanceCents: safePrice,
      source: "none",
      percentApplied: null,
    };
  }

  const fixed = Number(input.depositCents || 0);
  const servicePct = Number(input.depositPercent || 0);
  const storePct = Number(input.storeDepositPercent || 0);

  if (input.requiresDeposit) {
    if (fixed > 0) {
      const clamped = Math.min(safePrice, Math.round(fixed));
      return {
        requiresDeposit: clamped > 0,
        depositCents: clamped,
        balanceCents: Math.max(0, safePrice - clamped),
        source: "fixed",
        percentApplied: safePrice > 0 ? Math.round((clamped / safePrice) * 100) : null,
      };
    }

    if (servicePct > 0) {
      const pct = Math.min(100, Math.max(0, servicePct));
      const computed = Math.min(safePrice, Math.round((safePrice * pct) / 100));
      return {
        requiresDeposit: computed > 0,
        depositCents: computed,
        balanceCents: Math.max(0, safePrice - computed),
        source: "percent",
        percentApplied: pct,
      };
    }

    if (storePct > 0) {
      const pct = Math.min(100, Math.max(0, storePct));
      const computed = Math.min(safePrice, Math.round((safePrice * pct) / 100));
      return {
        requiresDeposit: computed > 0,
        depositCents: computed,
        balanceCents: Math.max(0, safePrice - computed),
        source: "store_default",
        percentApplied: pct,
      };
    }
  }

  if (input.storePaymentPolicy === "deposit_and_balance" && storePct > 0) {
    const pct = Math.min(100, Math.max(0, storePct));
    const computed = Math.min(safePrice, Math.round((safePrice * pct) / 100));
    return {
      requiresDeposit: computed > 0,
      depositCents: computed,
      balanceCents: Math.max(0, safePrice - computed),
      source: "store_default",
      percentApplied: pct,
    };
  }

  return {
    requiresDeposit: false,
    depositCents: 0,
    balanceCents: safePrice,
    source: "none",
    percentApplied: null,
  };
}

const BILLING_INTERVAL_LABELS: Record<string, string> = {
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  yearly: "Anual",
};

export function formatBillingIntervalLabel(interval?: string | null): string {
  if (!interval) return "Mensal";
  return BILLING_INTERVAL_LABELS[interval.toLowerCase()] || interval;
}

const RECURRENCE_STATUS_LABELS: Record<string, string> = {
  active: "Ativa",
  paused: "Pausada",
  cancelled: "Cancelada",
  canceled: "Cancelada",
  past_due: "Em atraso",
  expired: "Expirada",
};

export function formatRecurrenceStatusLabel(status?: string | null): string {
  if (!status) return "Indefinido";
  return RECURRENCE_STATUS_LABELS[status.toLowerCase()] || status;
}

const BILLING_ATTEMPT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  processing: "Processando",
  paid: "Paga",
  failed: "Falhou",
  canceled: "Cancelada",
  cancelled: "Cancelada",
};

export function formatBillingAttemptStatusLabel(status?: string | null): string {
  if (!status) return "Pendente";
  return BILLING_ATTEMPT_STATUS_LABELS[status.toLowerCase()] || status;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: "Pix",
  credit_card: "Cartão de Crédito",
  credit: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  debit: "Cartão de Débito",
  cash: "Na Loja",
  carne: "Carnê",
  boleto: "Boleto",
  transfer: "Transferência",
};

export function formatPaymentMethodShort(method?: string | null): string {
  if (!method) return "Pix";
  return PAYMENT_METHOD_LABELS[method.toLowerCase()] || method;
}

export function normalizeToMonthlyCents(amountCents: number, interval?: string | null): number {
  const safe = Math.max(0, Math.round(Number(amountCents || 0)));
  if (safe === 0) return 0;
  switch ((interval || "monthly").toLowerCase()) {
    case "weekly":
      return Math.round(safe * 4.33);
    case "biweekly":
      return Math.round(safe * 2.167);
    case "quarterly":
      return Math.round(safe / 3);
    case "semiannual":
      return Math.round(safe / 6);
    case "yearly":
      return Math.round(safe / 12);
    case "monthly":
    default:
      return safe;
  }
}

export interface RecurrenceRecordLike {
  status?: string | null;
  billing_interval?: string | null;
  next_billing_date?: string | null;
  service_packages?: { price_cents?: number | null } | null;
}

export interface RecurrenceKpis {
  totalCount: number;
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  mrrCents: number;
  dueSoon7dCount: number;
}

export function computeRecurrenceKpis(
  recurrences: RecurrenceRecordLike[],
  nowMs: number = Date.now(),
): RecurrenceKpis {
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let activeCount = 0;
  let pausedCount = 0;
  let cancelledCount = 0;
  let mrrCents = 0;
  let dueSoon7dCount = 0;

  for (const rec of recurrences) {
    const status = (rec.status || "").toLowerCase();
    if (status === "active") {
      activeCount += 1;
      const pkgPrice = Number(rec.service_packages?.price_cents || 0);
      mrrCents += normalizeToMonthlyCents(pkgPrice, rec.billing_interval);
      if (rec.next_billing_date) {
        const dueMs = new Date(rec.next_billing_date).getTime();
        if (!Number.isNaN(dueMs) && dueMs >= nowMs - 24 * 60 * 60 * 1000 && dueMs <= nowMs + sevenDaysMs) {
          dueSoon7dCount += 1;
        }
      }
    } else if (status === "paused") {
      pausedCount += 1;
    } else if (status === "cancelled" || status === "canceled") {
      cancelledCount += 1;
    }
  }

  return {
    totalCount: recurrences.length,
    activeCount,
    pausedCount,
    cancelledCount,
    mrrCents,
    dueSoon7dCount,
  };
}

export interface BillingAttemptRecordLike {
  status?: string | null;
  amount_cents?: number | null;
}

export interface BillingAttemptsKpis {
  totalCount: number;
  pendingCount: number;
  paidCount: number;
  failedCount: number;
  paidTotalCents: number;
  failedTotalCents: number;
}

export function computeBillingAttemptsKpis(attempts: BillingAttemptRecordLike[]): BillingAttemptsKpis {
  let pendingCount = 0;
  let paidCount = 0;
  let failedCount = 0;
  let paidTotalCents = 0;
  let failedTotalCents = 0;

  for (const attempt of attempts) {
    const status = (attempt.status || "").toLowerCase();
    const amount = Math.max(0, Math.round(Number(attempt.amount_cents || 0)));
    if (status === "pending" || status === "processing") {
      pendingCount += 1;
    } else if (status === "paid") {
      paidCount += 1;
      paidTotalCents += amount;
    } else if (status === "failed") {
      failedCount += 1;
      failedTotalCents += amount;
    }
  }

  return {
    totalCount: attempts.length,
    pendingCount,
    paidCount,
    failedCount,
    paidTotalCents,
    failedTotalCents,
  };
}
