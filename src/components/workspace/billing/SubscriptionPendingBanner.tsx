import { AlertCircle, CreditCard, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";

export interface PendingUpgradeInfo {
  target_tier?: string;
  vertical_sku?: string;
  module_id?: string;
  billing_cycle?: "monthly" | "annual";
  amount_cents?: number;
  invoice_id?: string;
}

interface SubscriptionPendingBannerProps {
  pendingUpgrade?: PendingUpgradeInfo | null;
  primaryPendingInvoice?: any | null;
  isExempt?: boolean;
  checkoutBusyKey: string | null;
  cancellingUpgrade: boolean;
  onPayExistingInvoice: (invoice: any) => void;
  onStartTierCheckout: (tier: string) => void;
  onCancelPendingUpgrade: () => void;
}

export function SubscriptionPendingBanner({
  pendingUpgrade,
  primaryPendingInvoice,
  isExempt,
  checkoutBusyKey,
  cancellingUpgrade,
  onPayExistingInvoice,
  onStartTierCheckout,
  onCancelPendingUpgrade,
}: SubscriptionPendingBannerProps) {
  if (isExempt || (!pendingUpgrade && !primaryPendingInvoice)) {
    return null;
  }

  return (
    <section
      aria-label="Pendência de pagamento do plano"
      className="rounded-lg border border-primary bg-primary/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle className="size-4 text-primary shrink-0" />
          <h2 className="text-sm font-bold text-foreground">
            Ativação Pendente de Assinatura
          </h2>
          <Badge variant="secondary" className="text-3xs font-mono uppercase">
            Aguardando Pagamento
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {primaryPendingInvoice
            ? `${primaryPendingInvoice.description} — ${formatMoney(Number(primaryPendingInvoice.amount_cents || pendingUpgrade?.amount_cents || 0))}`
            : `Plano selecionado: ${pendingUpgrade?.target_tier || pendingUpgrade?.vertical_sku || "Upgrade"} (${formatMoney(Number(pendingUpgrade?.amount_cents || 0))})`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {primaryPendingInvoice ? (
          <Button
            type="button"
            variant="default"
            disabled={checkoutBusyKey === `inv_${primaryPendingInvoice.id}`}
            onClick={() => onPayExistingInvoice(primaryPendingInvoice)}
            className="h-11 min-h-11 px-5 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {checkoutBusyKey === `inv_${primaryPendingInvoice.id}` ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <CreditCard className="size-4" />
            )}
            <span>Pagar Pix Agora</span>
          </Button>
        ) : pendingUpgrade?.target_tier ? (
          <Button
            type="button"
            variant="secondary"
            disabled={checkoutBusyKey === `tier_${pendingUpgrade.target_tier}`}
            onClick={() => onStartTierCheckout(pendingUpgrade.target_tier!)}
            className="h-11 min-h-11 px-5 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CreditCard className="size-4" />
            <span>Gerar Pagamento</span>
          </Button>
        ) : null}
        {pendingUpgrade && (
          <Button
            type="button"
            variant="outline"
            disabled={cancellingUpgrade}
            onClick={onCancelPendingUpgrade}
            className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancelar Solicitação
          </Button>
        )}
      </div>
    </section>
  );
}
