import { Link } from "@tanstack/react-router";
import { ShieldAlert, CreditCard, Receipt, ArrowLeftRight, Headphones } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatShortBrDate,
  type SubscriptionAccessEvaluation,
} from "@/lib/billing/subscription-lifecycle";

interface SubscriptionLockScreenProps {
  storeName?: string | null;
  evaluation: SubscriptionAccessEvaluation;
}

export function SubscriptionLockScreen({
  storeName,
  evaluation,
}: SubscriptionLockScreenProps) {
  const isTrialBlocked = evaluation.isTrialExpired || evaluation.blockType === "trial_expired";
  const primaryTo = evaluation.ctaTo || (isTrialBlocked ? "/workspace/configuracoes/planos/escolher" : "/workspace/financeiro/faturas");
  const primaryLabel = evaluation.ctaLabel || (isTrialBlocked ? "Ativar Plano" : "Pagar Faturas");

  return (
    <div className="min-h-dvh w-full bg-background flex items-center justify-center p-4">
      <div
        role="alert"
        className="max-w-lg w-full rounded-xl border border-destructive/40 bg-card p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="size-14 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center">
            <ShieldAlert className="size-7" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant="destructive" className="text-2xs font-mono uppercase">
              {evaluation.label}
            </Badge>
            {storeName && (
              <Badge variant="outline" className="text-2xs font-medium">
                {storeName}
              </Badge>
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {isTrialBlocked ? "Período de teste expirado" : "Acesso operacional bloqueado"}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-md">
            {evaluation.reason ||
              "Regularize a assinatura desta empresa para desbloquear os módulos operacionais."}
          </p>
        </div>

        {(evaluation.trialEndsAt || evaluation.daysExpired > 0) && (
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-4 text-xs">
            <div>
              <span className="text-muted-foreground block">Data de referência</span>
              <span className="font-mono font-semibold text-foreground">
                {formatShortBrDate(evaluation.trialEndsAt)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground block">Tempo vencido</span>
              <span className="font-mono font-semibold text-destructive">
                {evaluation.daysExpired > 0 ? `${evaluation.daysExpired} dia(s)` : "Expirado"}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Button
            asChild
            variant="default"
            className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Link to={primaryTo as any}>
              <CreditCard className="size-4" />
              <span>{primaryLabel}</span>
            </Link>
          </Button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Link to="/workspace/financeiro/faturas">
                <Receipt className="size-4" />
                <span>Ver Faturas</span>
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Link to="/workspace/configuracoes/planos">
                <CreditCard className="size-4" />
                <span>Meu Plano</span>
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-border/60 text-xs text-muted-foreground">
          <Link
            to="/auth/portal-selector"
            className="inline-flex items-center gap-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <ArrowLeftRight className="size-3.5" />
            <span>Trocar Empresa</span>
          </Link>
          <Link
            to="/workspace/suporte"
            className="inline-flex items-center gap-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <Headphones className="size-3.5" />
            <span>Suporte</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
