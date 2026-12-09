import { useState } from "react";
import { Lock, CheckCircle2, CreditCard, Loader2, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  subscribeToNewsPortal,
  type NewsSubscriptionPlanDTO,
} from "@/services/magazine.functions";
import { toast } from "sonner";

interface NewsPaywallCardProps {
  storeId: string;
  storeName?: string;
  plans: NewsSubscriptionPlanDTO[];
  title?: string;
  description?: string;
  onSubscribed?: () => void;
}

const INTERVAL_LABEL: Record<NewsSubscriptionPlanDTO["billing_interval"], string> = {
  monthly: "/mês",
  quarterly: "/trimestre",
  annual: "/ano",
};

export function NewsPaywallCard({
  storeId,
  storeName,
  plans,
  title = "Conteúdo exclusivo para assinantes",
  description = "Assine este portal para desbloquear todas as reportagens especiais e as edições mensais da revista digital.",
  onSubscribed,
}: NewsPaywallCardProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.id || "");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "card">("pix");
  const [isSubscribing, setIsSubscribing] = useState(false);

  const formatMoney = (cents: number) =>
    (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const handleSubscribe = async () => {
    const planId = selectedPlanId || plans[0]?.id;
    if (!planId) {
      toast.error("Nenhum plano ativo disponível neste portal.");
      return;
    }

    setIsSubscribing(true);
    try {
      await subscribeToNewsPortal({
        data: {
          storeId,
          planId,
          paymentMethod,
        },
      });
      toast.success("Assinatura ativada com sucesso! Conteúdo liberado.");
      onSubscribed?.();
    } catch (err: any) {
      toast.error(
        err.message || "Faça login na sua conta Waesy para concluir a assinatura.",
      );
    } finally {
      setIsSubscribing(false);
    }
  };

  return (
    <div className="my-6 rounded-3xl border border-border bg-card p-6 sm:p-8">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold text-foreground">
            <Lock className="size-3.5 text-primary" />
            <span>{storeName || "Clube de Assinantes"}</span>
          </div>
          <h3 className="text-xl font-bold tracking-tight text-foreground">{title}</h3>
          <p className="max-w-xl text-sm text-muted-foreground">{description}</p>
        </div>
      </div>

      {plans.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
          Este portal ainda não publicou planos de assinatura. Entre em contato com a redação.
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {plans.map((plan) => {
              const isSelected = (selectedPlanId || plans[0]?.id) === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`min-h-11 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{plan.name}</span>
                    {plan.includes_digital_magazine && (
                      <Badge variant="secondary" className="gap-1 text-xs">
                        <BookOpen className="size-3" />
                        Revista
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-foreground">
                      {formatMoney(plan.price_cents)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {INTERVAL_LABEL[plan.billing_interval]}
                    </span>
                  </div>
                  {plan.description && (
                    <p className="mt-1 text-xs text-muted-foreground">{plan.description}</p>
                  )}
                  {Array.isArray(plan.benefits) && plan.benefits.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {plan.benefits.slice(0, 3).map((b, idx) => (
                        <li
                          key={idx}
                          className="flex items-center gap-2 text-xs text-muted-foreground"
                        >
                          <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("pix")}
                className={`h-11 min-h-11 rounded-xl border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  paymentMethod === "pix"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground"
                }`}
              >
                PIX Instantâneo
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("card")}
                className={`h-11 min-h-11 rounded-xl border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  paymentMethod === "card"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground"
                }`}
              >
                Cartão
              </button>
            </div>

            <Button
              type="button"
              disabled={isSubscribing}
              onClick={handleSubscribe}
              className="h-11 min-h-11 gap-2 rounded-xl px-6 font-bold"
            >
              {isSubscribing ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <CreditCard className="size-4" />
              )}
              <span>Assinar e Desbloquear</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
