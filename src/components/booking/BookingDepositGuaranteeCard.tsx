import { Calendar, Check, Clock, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export type DepositGuaranteeStage = "pre_reserved" | "awaiting_deposit" | "confirmed";

export interface BookingDepositGuaranteeCardProps {
  serviceTitle: string;
  clientName?: string | null;
  scheduleLabel?: string | null;
  depositCents: number;
  balanceCents?: number;
  stage?: DepositGuaranteeStage;
  isPreview?: boolean;
  ctaLabel?: string;
  onCtaClick?: () => void;
  ctaDisabled?: boolean;
  className?: string;
}

interface StepDef {
  id: string;
  label: string;
  icon: typeof Clock;
}

const STEPS: StepDef[] = [
  { id: "pre_reserved", label: "Pré-reservado", icon: Clock },
  { id: "awaiting_deposit", label: "Pagar Sinal", icon: CreditCard },
  { id: "confirmed", label: "Confirmado", icon: Check },
];

export function BookingDepositGuaranteeCard({
  serviceTitle,
  clientName,
  scheduleLabel,
  depositCents,
  balanceCents = 0,
  stage = "awaiting_deposit",
  isPreview = false,
  ctaLabel,
  onCtaClick,
  ctaDisabled = false,
  className,
}: BookingDepositGuaranteeCardProps) {
  const stageIndex = stage === "pre_reserved" ? 0 : stage === "awaiting_deposit" ? 1 : 2;
  const formattedDeposit = formatMoney(depositCents);

  return (
    <div
      className={cn(
        "rounded-xl border border-border/70 bg-card overflow-hidden",
        className,
      )}
    >
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <CreditCard className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-foreground">
                Garantia de Horário com Sinal
              </h4>
              {isPreview && (
                <span className="text-2xs font-semibold px-2 py-1 rounded-full bg-muted text-muted-foreground">
                  Prévia
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-snug break-words">
              {clientName ? `Cliente: ${clientName} | ` : ""}
              Serviço: <span className="font-semibold text-foreground">{serviceTitle || "Seu serviço"}</span>
            </p>
          </div>
        </div>

        {scheduleLabel && (
          <div className="flex items-center gap-2 text-xs text-foreground font-medium">
            <Calendar className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span>{scheduleLabel}</span>
          </div>
        )}

        <p className="text-xs text-muted-foreground leading-relaxed">
          {stage === "confirmed"
            ? `Sinal de ${formattedDeposit} confirmado. Seu horário está garantido na agenda.`
            : stage === "pre_reserved"
              ? `Ao reservar, seu horário ficará pré-reservado. Realize o pagamento do sinal de ${formattedDeposit} para confirmar o atendimento e evitar cancelamentos de última hora.`
              : `Seu horário está pré-reservado. Realize o pagamento do sinal de ${formattedDeposit} para confirmar o atendimento e evitar cancelamentos de última hora.`}
        </p>

        {/* Stepper horizontal em 3 etapas: Pré-reservado -> Pagar Sinal -> Confirmado */}
        <ol className="flex items-start justify-between gap-2 pt-1" aria-label="Etapas da garantia de horário">
          {STEPS.map((step, index) => {
            const StepIcon = step.icon;
            const isCompleted = index < stageIndex || stage === "confirmed";
            const isActive = index === stageIndex && stage !== "confirmed";
            const isConnectorDone = index < stageIndex || stage === "confirmed";

            return (
              <li key={step.id} className="flex-1 flex flex-col items-center relative">
                <div className="flex items-center w-full">
                  <div
                    className={cn(
                      "flex-1 h-1",
                      index === 0 ? "bg-transparent" : isConnectorDone ? "bg-success" : "bg-border",
                    )}
                    aria-hidden="true"
                  />
                  <div
                    className={cn(
                      "size-9 rounded-full flex items-center justify-center shrink-0 transition-colors motion-reduce:transition-none",
                      isCompleted
                        ? "bg-success text-success-foreground"
                        : isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    <StepIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div
                    className={cn(
                      "flex-1 h-1",
                      index === STEPS.length - 1
                        ? "bg-transparent"
                        : index < stageIndex || stage === "confirmed"
                          ? "bg-success"
                          : "bg-border",
                    )}
                    aria-hidden="true"
                  />
                </div>
                <span
                  className={cn(
                    "mt-2 text-2xs sm:text-xs font-semibold text-center leading-tight",
                    isCompleted
                      ? "text-success"
                      : isActive
                        ? "text-primary"
                        : "text-muted-foreground",
                  )}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="px-4 sm:px-5 py-3 border-t border-border/60 bg-muted/30 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-foreground">
            Valor do Sinal:{" "}
            <span className="font-bold font-mono tabular-nums text-sm">
              {formattedDeposit}
            </span>
          </div>
          {balanceCents > 0 && (
            <span className="text-2xs text-muted-foreground font-mono tabular-nums block">
              Saldo no atendimento: {formatMoney(balanceCents)}
            </span>
          )}
        </div>

        {onCtaClick && ctaLabel && (
          <Button
            type="button"
            disabled={ctaDisabled}
            onClick={onCtaClick}
            className="h-11 min-h-11 px-5 rounded-full font-bold text-xs bg-success text-success-foreground hover:bg-success/90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ctaLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
