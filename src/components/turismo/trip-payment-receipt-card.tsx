import { CreditCard, Receipt, ShieldCheck, Calendar, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";

export interface StructuredOperatorReceipt {
  receipt_number?: string | null;
  buyer_name?: string | null;
  buyer_email?: string | null;
  buyer_phone?: string | null;
  payment_date?: string | null;
  payment_time?: string | null;
  card_brand?: string | null;
  card_holder?: string | null;
  card_masked?: string | null;
  authorization_code?: string | null;
  approval_code?: string | null;
  tid?: string | null;
  installment_cents?: number | null;
  installments_count?: number | null;
  total_cents?: number | null;
}

export interface FinancialDetailsReceiptInput {
  total_amount_cents?: number | null;
  fare_cents?: number | null;
  taxes_cents?: number | null;
  fees_cents?: number | null;
  payment_type?: "credit_card" | "boleto" | "pix" | "cash" | "mixed" | string | null;
  payment_method?: string | null;
  installments_count?: number | null;
  receipt_info?: string | null;
  receipt?: StructuredOperatorReceipt | null;
}

export function TripPaymentReceiptCard({
  financialDetails,
  operatorName,
  totalTripCents,
}: {
  financialDetails?: FinancialDetailsReceiptInput | null;
  operatorName?: string | null;
  totalTripCents: number;
}) {
  const receipt = financialDetails?.receipt || null;
  const paymentType =
    financialDetails?.payment_type ||
    (receipt?.card_brand || receipt?.tid || receipt?.authorization_code ? "credit_card" : null);

  const hasAnyReceiptData = Boolean(
    receipt?.receipt_number ||
      receipt?.authorization_code ||
      receipt?.tid ||
      receipt?.card_masked ||
      financialDetails?.receipt_info ||
      financialDetails?.fare_cents,
  );

  if (!hasAnyReceiptData) return null;

  const isCard = paymentType === "credit_card";
  const effectiveTotalCents =
    receipt?.total_cents || financialDetails?.total_amount_cents || totalTripCents;
  const effectiveInstallments =
    receipt?.installments_count || financialDetails?.installments_count || 1;
  const effectiveInstallmentCents =
    receipt?.installment_cents ||
    (effectiveInstallments > 0 ? Math.round(effectiveTotalCents / effectiveInstallments) : effectiveTotalCents);

  return (
    <div className="p-5 rounded-xl border border-border bg-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          {isCard ? (
            <CreditCard className="size-4 text-primary shrink-0" />
          ) : (
            <Receipt className="size-4 text-primary shrink-0" />
          )}
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Recibo de Pagamento à Operadora
            </h3>
            <p className="text-xs text-muted-foreground">
              {[operatorName, receipt?.receipt_number ? `Recibo Nº ${receipt.receipt_number}` : null]
                .filter(Boolean)
                .join(" · ") || financialDetails?.receipt_info}
            </p>
          </div>
        </div>
        <Badge variant="secondary" className="text-xs font-semibold gap-1">
          <ShieldCheck className="size-3.5 text-primary" />
          <span>{isCard ? "Cartão de Crédito" : financialDetails?.payment_method || "Quitado / Faturado"}</span>
        </Badge>
      </div>

      {/* Composição Tarifa + Taxas + Impostos */}
      {(financialDetails?.fare_cents || financialDetails?.taxes_cents) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {financialDetails.fare_cents != null && (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-1">
              <span className="text-muted-foreground block">Tarifa Base</span>
              <span className="font-mono font-bold text-foreground">
                {formatMoney(financialDetails.fare_cents)}
              </span>
            </div>
          )}
          {financialDetails.taxes_cents != null && (
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-1">
              <span className="text-muted-foreground block">Taxas e Embarque</span>
              <span className="font-mono font-bold text-foreground">
                {formatMoney(financialDetails.taxes_cents)}
              </span>
            </div>
          )}
          <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 space-y-1">
            <span className="text-muted-foreground block">Total com Taxas</span>
            <span className="font-mono font-bold text-primary">
              {formatMoney(effectiveTotalCents)}
            </span>
          </div>
        </div>
      )}

      {/* Detalhes exclusivos de Transação em Cartão de Crédito */}
      {isCard && receipt && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {receipt.card_holder && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1">
                <UserCheck className="size-3.5" /> Titular do Cartão
              </span>
              <span className="font-bold text-foreground block">{receipt.card_holder}</span>
            </div>
          )}
          {(receipt.card_brand || receipt.card_masked) && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
              <span className="text-muted-foreground block">Cartão Utilizado</span>
              <span className="font-mono font-bold text-foreground block">
                {[receipt.card_brand, receipt.card_masked].filter(Boolean).join(" · ")}
              </span>
            </div>
          )}
          {(receipt.payment_date || receipt.payment_time) && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1">
                <Calendar className="size-3.5" /> Data e Hora da Transação
              </span>
              <span className="font-mono font-bold text-foreground block">
                {[receipt.payment_date, receipt.payment_time].filter(Boolean).join(" às ")}
              </span>
            </div>
          )}
          <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
            <span className="text-muted-foreground block">Parcelamento</span>
            <span className="font-mono font-bold text-foreground block">
              {effectiveInstallments}x de {formatMoney(effectiveInstallmentCents)}
            </span>
          </div>
          {(receipt.authorization_code || receipt.approval_code) && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
              <span className="text-muted-foreground block">Autorização / Aprovação</span>
              <span className="font-mono font-bold text-foreground block">
                {[
                  receipt.authorization_code ? `Aut: ${receipt.authorization_code}` : null,
                  receipt.approval_code ? `Apr: ${receipt.approval_code}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          )}
          {receipt.tid && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
              <span className="text-muted-foreground block">TID da Transação</span>
              <span className="font-mono font-bold text-foreground block break-all">
                {receipt.tid}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Comprador / Contato */}
      {(receipt?.buyer_name || receipt?.buyer_email || receipt?.buyer_phone) && (
        <div className="pt-2 border-t border-border/50 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {receipt.buyer_name && (
            <span>
              <strong className="text-foreground">Comprador:</strong> {receipt.buyer_name}
            </span>
          )}
          {receipt.buyer_email && <span>{receipt.buyer_email}</span>}
          {receipt.buyer_phone && <span>{receipt.buyer_phone}</span>}
        </div>
      )}
    </div>
  );
}
