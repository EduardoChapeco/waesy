import { Copy, CreditCard, Download, ExternalLink, QrCode, Upload } from "lucide-react";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import type { TripInstallmentBoletoDTO } from "@/services/travel-ecosystem-engines.functions";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { type SectionPolicyPayload } from "@/components/turismo/trip-policies-and-penalty-modal";
import {
  formatPortalDateBr,
  toSafePortalHref,
} from "@/lib/tourism/traveler-portal-normalization";

interface TravelerFinancialTabProps {
  trip: any;
  destination: string;
  cancellationRulesText: string;
  totalTripCents: number;
  totalPaidCents: number;
  pendingCents: number;
  installments: TripInstallmentBoletoDTO[];
  declaredReceiptAmount: string;
  isUploadingReceipt: boolean;
  paymentGuidance: { headline: string; instructionsPt: string };
  onDeclaredReceiptAmountChange: (value: string) => void;
  onUploadReceipt: (file: File | undefined) => Promise<void>;
  onOpenCancelSimulator: (payload: SectionPolicyPayload) => void;
}

export function TravelerFinancialTab({
  trip,
  destination,
  cancellationRulesText,
  totalTripCents,
  totalPaidCents,
  pendingCents,
  installments,
  declaredReceiptAmount,
  isUploadingReceipt,
  paymentGuidance,
  onDeclaredReceiptAmountChange,
  onUploadReceipt,
  onOpenCancelSimulator,
}: TravelerFinancialTabProps) {
  const paidPercent =
    totalTripCents > 0
      ? Math.min(100, Math.round((totalPaidCents / totalTripCents) * 100))
      : 0;
  const isFullyPaid = totalTripCents > 0 && pendingCents <= 0 && installments.length > 0;
  const paymentMethodLabel = (() => {
    const method = String(trip?.financial_details?.payment_method || "").toLowerCase();
    if (method.includes("pix")) return "PIX";
    if (method.includes("boleto") || method.includes("carne") || method.includes("carnê")) return "Boleto / Carnê";
    if (method.includes("card") || method.includes("cart")) return "Cartão";
    if (method.includes("hybrid") || method.includes("hibr")) return "Pagamento Híbrido";
    return installments.length > 1 ? "Parcelado / Carnê" : null;
  })();

  return (
    <div className="space-y-6">
      {/* 1. RESUMO FINANCEIRO + PROGRESSO */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <CreditCard className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Financeiro & Pagamentos
              </h2>
              <p className="text-xs text-muted-foreground">
                Acompanhamento de parcelas, boletos, recibo e conciliação
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {paymentMethodLabel && (
              <Badge variant="outline" className="text-xs font-semibold">
                {paymentMethodLabel}
              </Badge>
            )}
            <Badge variant={isFullyPaid ? "default" : "secondary"} className="text-xs font-mono tabular-nums">
              {isFullyPaid ? "Quitado" : `${paidPercent}% liquidado`}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Valor Total da Viagem
            </span>
            <p className="text-xl font-bold text-foreground tabular-nums">
              {formatMoney(totalTripCents)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-500/10 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Total Liquidado
            </span>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {formatMoney(totalPaidCents)}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-muted/40 space-y-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Saldo a Conciliar
            </span>
            <p className="text-xl font-bold text-foreground tabular-nums">
              {formatMoney(pendingCents)}
            </p>
          </div>
        </div>
      </section>

      <TripPaymentReceiptCard
        financialDetails={trip?.financial_details}
        operatorName={trip?.operator_name}
        totalTripCents={totalTripCents}
      />

      {/* 2. ENVIO DE COMPROVANTE COM AUTO-MATCH OCR (oculto se totalmente quitado) */}
      {!isFullyPaid && (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground">
              Enviar Comprovante de Pagamento
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {paymentGuidance.headline}: {paymentGuidance.instructionsPt}
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3 shrink-0">
            <div className="space-y-1">
              <Label htmlFor="receipt-amount-input" className="text-xs font-semibold">
                Valor pago (R$)
              </Label>
              <Input
                id="receipt-amount-input"
                type="text"
                inputMode="decimal"
                value={declaredReceiptAmount}
                onChange={(e) => onDeclaredReceiptAmountChange(e.target.value)}
                className="h-11 w-36 rounded-xl text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="receipt-file-upload" className="text-xs font-semibold block">
                Anexar comprovante
              </Label>
              <label
                htmlFor="receipt-file-upload"
                className={`h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring ${
                  isUploadingReceipt ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                <Upload className="size-4 shrink-0" />
                <span>{isUploadingReceipt ? "Enviando..." : "Enviar PDF / Imagem"}</span>
                <input
                  id="receipt-file-upload"
                  type="file"
                  accept="application/pdf,image/*"
                  disabled={isUploadingReceipt}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void onUploadReceipt(f);
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* 3. PARCELAS E BOLETOS */}
      {installments.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-foreground">
            Parcelas e Boletos ({installments.length})
          </h3>

          <div className="divide-y divide-border/60">
            {installments.map((inst) => (
              <div
                key={inst.id}
                className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">
                      Parcela {inst.installmentNumber} de {inst.totalInstallments}
                    </span>
                    <Badge
                      variant={inst.status === "reconciled" ? "default" : "secondary"}
                      className="text-2xs"
                    >
                      {inst.status === "reconciled"
                        ? "Pago / Conciliado"
                        : inst.status === "receipt_uploaded"
                          ? "Comprovante Enviado"
                          : "Pendente"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground tabular-nums">
                    Vencimento: {formatPortalDateBr(inst.dueDate)} · Valor:{" "}
                    <strong className="text-foreground">{formatMoney(inst.amountCents)}</strong>
                  </p>
                  {inst.pixCopiaECola && inst.status !== "reconciled" && (
                    <div className="pt-2 flex items-center gap-3">
                      <img
                        src={generateQrCodeDataUri(inst.pixCopiaECola)}
                        alt={`QR Code PIX da parcela ${inst.installmentNumber}`}
                        className="size-16 rounded-lg bg-background p-1 shrink-0"
                      />
                      <span className="text-2xs text-muted-foreground break-words">
                        Escaneie o QR Code ou toque em Copiar PIX para pagar instantaneamente.
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {inst.pixCopiaECola && (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(inst.pixCopiaECola || "");
                        toast.success("Código PIX Copia e Cola copiado.");
                      }}
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                    >
                      <QrCode className="size-4" />
                      <span>Copiar PIX</span>
                    </Button>
                  )}
                  {toSafePortalHref(inst.externalPaymentLink) && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                    >
                      <a
                        href={toSafePortalHref(inst.externalPaymentLink)!}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="size-4" />
                        <span>Pagar Agora</span>
                      </a>
                    </Button>
                  )}
                  {toSafePortalHref(inst.boletoPdfUrl) && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                    >
                      <a
                        href={toSafePortalHref(inst.boletoPdfUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="size-4" />
                        <span>Boleto PDF</span>
                      </a>
                    </Button>
                  )}
                  {inst.digitableLine && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(inst.digitableLine || "");
                        toast.success("Linha digitável copiada.");
                      }}
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                    >
                      <Copy className="size-4" />
                      <span>Copiar Código</span>
                    </Button>
                  )}
                  {toSafePortalHref(inst.receiptFileUrl) && (
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                    >
                      <a
                        href={toSafePortalHref(inst.receiptFileUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="size-4" />
                        <span>Comprovante</span>
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
