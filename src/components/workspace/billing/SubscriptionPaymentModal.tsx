import { Link } from "@tanstack/react-router";
import { Check, Copy, QrCode, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";

export interface PaymentModalState {
  open: boolean;
  invoiceId: string | null;
  title: string;
  amountCents: number;
  status: "pending" | "paid" | "failed";
  pixQrCodeBase64: string | null;
  pixCopyPaste: string | null;
  pixKey: string | null;
  beneficiaryName: string | null;
  gatewayMessage: string | null;
}

export const INITIAL_PAYMENT_MODAL_STATE: PaymentModalState = {
  open: false,
  invoiceId: null,
  title: "",
  amountCents: 0,
  status: "pending",
  pixQrCodeBase64: null,
  pixCopyPaste: null,
  pixKey: null,
  beneficiaryName: null,
  gatewayMessage: null,
};

export function SubscriptionPaymentModal({
  modal,
  onOpenChange,
}: {
  modal: PaymentModalState;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={modal.open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md pt-safe-modal">
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <QrCode className="size-4 text-primary" />
            <span>{modal.title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Valor: {formatMoney(modal.amountCents)} — liberação automática após confirmação do pagamento.
          </DialogDescription>
        </DialogHeader>

        {modal.status === "paid" ? (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-xs text-foreground space-y-2">
            <p className="font-bold flex items-center gap-2">
              <Check className="size-4 text-primary" />
              <span>Pagamento confirmado</span>
            </p>
            <p className="text-muted-foreground">
              Os módulos contratados já estão liberados nesta loja.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {modal.pixQrCodeBase64 && (
              <div className="flex justify-center">
                <img
                  src={
                    modal.pixQrCodeBase64.startsWith("data:")
                      ? modal.pixQrCodeBase64
                      : `data:image/png;base64,${modal.pixQrCodeBase64}`
                  }
                  alt="QR Code Pix"
                  className="size-44 rounded-lg border border-border p-2 bg-background object-contain"
                />
              </div>
            )}

            {modal.pixCopyPaste && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground block">
                  Pix Copia e Cola
                </label>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={modal.pixCopyPaste}
                    aria-label="Código Pix Copia e Cola"
                    className="flex-1 h-11 px-3 rounded-lg border border-border bg-muted text-xs font-mono text-foreground"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(modal.pixCopyPaste || "");
                      toast.success("Código Pix copiado!");
                    }}
                    className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                    <span>Copiar</span>
                  </Button>
                </div>
              </div>
            )}

            {!modal.pixCopyPaste && modal.pixKey && (
              <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2 text-xs">
                <p className="font-semibold text-foreground">Chave Pix da Plataforma</p>
                <div className="flex items-center gap-2">
                  <p className="flex-1 font-mono text-foreground break-all">{modal.pixKey}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(modal.pixKey || "");
                      toast.success("Chave Pix copiada!");
                    }}
                    className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                    <span>Copiar</span>
                  </Button>
                </div>
                {modal.beneficiaryName && (
                  <p className="text-muted-foreground">Favorecido: {modal.beneficiaryName}</p>
                )}
              </div>
            )}

            {modal.gatewayMessage && (
              <p className="text-xs text-muted-foreground">{modal.gatewayMessage}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button asChild variant="outline" className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring">
                <Link to="/workspace/financeiro/faturas">Ver Faturas</Link>
              </Button>
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Concluir
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
