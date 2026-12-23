import { Badge } from "@/components/ui/badge";
import { CreditCard, Calendar, CheckCircle2 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import type { OrderPaymentTranchePlan } from "@/lib/commerce/commercial-resolution-engine";

const METHOD_LABEL: Record<string, string> = {
  pix: "PIX",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  boleto: "Boleto",
  carne: "Carnê",
  financing: "Financiamento",
  cash: "Dinheiro",
  bank_transfer: "Transferência",
  payment_link: "Link de Pagamento",
  deposit_and_balance: "Sinal + Saldo",
};

export interface PaymentTranchesSummaryProps {
  tranches: OrderPaymentTranchePlan[];
  totalCents: number;
  downpaymentRequiredCents: number;
  balanceDueCents: number;
}

export function PaymentTranchesSummary({
  tranches,
  totalCents,
  downpaymentRequiredCents,
  balanceDueCents,
}: PaymentTranchesSummaryProps) {
  if (!tranches || tranches.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
          <CreditCard className="size-4 text-primary" aria-hidden="true" />
          <span>Condições de Pagamento por Regra do Item</span>
        </div>
        <span className="text-xs font-mono tabular-nums font-bold text-foreground">
          Total: {formatMoney(totalCents)}
        </span>
      </div>

      {downpaymentRequiredCents > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-primary/5 border border-primary/20">
            <p className="text-2xs text-muted-foreground font-medium">Entrada / Sinal Hoje</p>
            <p className="text-base font-black font-mono tabular-nums text-primary mt-1">
              {formatMoney(downpaymentRequiredCents)}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-muted/40 border border-border">
            <p className="text-2xs text-muted-foreground font-medium">Saldo Remanescente</p>
            <p className="text-base font-black font-mono tabular-nums text-foreground mt-1">
              {formatMoney(balanceDueCents)}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {tranches.map((tranche) => (
          <div
            key={tranche.tranche_key}
            className="p-4 rounded-xl bg-card border border-border space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-foreground">{tranche.label}</span>
                  <Badge
                    variant={tranche.tranche_type === "downpayment" ? "default" : "secondary"}
                    className="text-2xs"
                  >
                    {tranche.tranche_type === "downpayment"
                      ? "Entrada Obrigatória"
                      : tranche.tranche_type === "balance"
                      ? "Saldo"
                      : "Integral"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="size-3 text-primary" aria-hidden="true" />
                    Aceita: {tranche.allowed_payment_methods.map((m) => METHOD_LABEL[m] || m).join(", ")}
                  </span>
                  {tranche.due_date_days_offset > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="size-3" aria-hidden="true" />
                      Vence em {tranche.due_date_days_offset} dia(s)
                    </span>
                  )}
                </div>
              </div>
              <span className="text-sm font-black font-mono tabular-nums text-foreground">
                {formatMoney(tranche.amount_cents)}
              </span>
            </div>

            {tranche.item_breakdown.length > 0 && (
              <div className="pt-2 border-t border-border/50 space-y-1">
                {tranche.item_breakdown.map((it) => (
                  <div
                    key={`${tranche.tranche_key}-${it.line_id}`}
                    className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
                  >
                    <span className="truncate">
                      {it.quantity}x {it.title}
                      {it.downpayment_note ? ` — ${it.downpayment_note}` : ""}
                    </span>
                    <span className="font-mono tabular-nums shrink-0 text-foreground">
                      {formatMoney(it.amount_cents)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
