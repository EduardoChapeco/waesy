import { useState } from "react";
import { parseReaisToCents } from "@/lib/money";
import { CreditCard, Plus, Trash2, Users, CheckCircle2, Loader2, BookOpen, Lock, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  upsertSubscriptionPlan,
  deleteSubscriptionPlan,
  type NewsSubscriptionPlanDTO,
  type NewsReaderSubscriptionDTO,
} from "@/services/magazine.functions";
import { toast } from "sonner";

const INTERVAL_LABELS: Record<NewsSubscriptionPlanDTO["billing_interval"], string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  annual: "Anual",
};

interface WorkspaceSubscriptionsManagerProps {
  initialPlans: NewsSubscriptionPlanDTO[];
  initialSubscribers: NewsReaderSubscriptionDTO[];
}

export function WorkspaceSubscriptionsManager({
  initialPlans,
  initialSubscribers,
}: WorkspaceSubscriptionsManagerProps) {
  const [plans, setPlans] = useState<NewsSubscriptionPlanDTO[]>(initialPlans);
  const [subscribers] = useState<NewsReaderSubscriptionDTO[]>(initialSubscribers);

  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceReais, setPriceReais] = useState("19.90");
  const [interval, setInterval] = useState<"monthly" | "quarterly" | "annual">("monthly");
  const [benefitsText, setBenefitsText] = useState("Acesso ilimitado ao portal\nRevista digital mensal inclusa");
  const [includesMagazine, setIncludesMagazine] = useState(true);
  const [includesPaywall, setIncludesPaywall] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const startEditPlan = (plan: NewsSubscriptionPlanDTO) => {
    setEditingPlanId(plan.id);
    setName(plan.name);
    setDescription(plan.description || "");
    setPriceReais((plan.price_cents / 100).toFixed(2));
    setInterval(plan.billing_interval);
    setBenefitsText(Array.isArray(plan.benefits) ? plan.benefits.join("\n") : "");
    setIncludesMagazine(Boolean(plan.includes_digital_magazine));
    setIncludesPaywall(Boolean(plan.includes_portal_paywall));
    setShowPlanForm(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Informe o nome do plano.");
      return;
    }
    const parsedPrice = parseReaisToCents(priceReais) ?? NaN;
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      toast.error("Informe um valor válido.");
      return;
    }

    setIsSaving(true);
    try {
      const benefits = benefitsText
        .split("\n")
        .map((b) => b.trim())
        .filter(Boolean);
      const saved = await upsertSubscriptionPlan({
        data: {
          id: editingPlanId || undefined,
          name: name.trim(),
          description: description.trim() || null,
          price_cents: parsedPrice,
          billing_interval: interval,
          benefits,
          includes_digital_magazine: includesMagazine,
          includes_portal_paywall: includesPaywall,
          is_active: true,
        },
      });
      if (editingPlanId) {
        setPlans(plans.map((p) => (p.id === saved.id ? saved : p)));
        toast.success("Plano atualizado!");
      } else {
        setPlans([...plans, saved]);
        toast.success("Plano de assinatura publicado!");
      }
      setShowPlanForm(false);
      setEditingPlanId(null);
      setName("");
      setDescription("");
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar plano.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await deleteSubscriptionPlan({ data: { id: planId } });
      setPlans(plans.filter((p) => p.id !== planId));
      toast.success("Plano removido.");
    } catch (err: any) {
      toast.error(err.message || "Não foi possível excluir plano com assinantes.");
    }
  };

  const formatMoney = (cents: number) =>
    (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            Assinaturas & Clube de Leitores
          </h2>
          <p className="text-sm text-muted-foreground">
            Crie planos mensais ou anuais para liberar matérias exclusivas (paywall) e edições da revista digital.
          </p>
        </div>
        <Button
          type="button"
          className="h-11 min-h-11 gap-2 rounded-xl"
          onClick={() => setShowPlanForm(!showPlanForm)}
        >
          <Plus className="size-4" />
          Novo Plano de Assinatura
        </Button>
      </div>

      {showPlanForm && (
        <form
          onSubmit={handleSavePlan}
          className="space-y-4 rounded-2xl border border-border bg-card p-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2 sm:col-span-1">
              <Label htmlFor="plan-name">Nome do Plano</Label>
              <Input
                id="plan-name"
                placeholder="Ex: Assinante Digital"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-price">Valor (R$)</Label>
              <Input
                id="plan-price"
                placeholder="19.90"
                value={priceReais}
                onChange={(e) => setPriceReais(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-interval">Periodicidade</Label>
              <select
                id="plan-interval"
                value={interval}
                onChange={(e) => setInterval(e.target.value as "monthly" | "quarterly" | "annual")}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
              >
                <option value="monthly">Mensal</option>
                <option value="quarterly">Trimestral</option>
                <option value="annual">Anual</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="plan-desc">Descrição</Label>
            <Input
              id="plan-desc"
              placeholder="Acesso completo às reportagens especiais e revista mensal."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="plan-benefits">Benefícios (um por linha)</Label>
            <textarea
              id="plan-benefits"
              rows={3}
              value={benefitsText}
              onChange={(e) => setBenefitsText(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-2 text-sm">
              <input
                type="checkbox"
                checked={includesMagazine}
                onChange={(e) => setIncludesMagazine(e.target.checked)}
                className="size-4"
              />
              <BookOpen className="size-4 text-primary" />
              <span>Inclui Revista Digital Mensal</span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-2 text-sm">
              <input
                type="checkbox"
                checked={includesPaywall}
                onChange={(e) => setIncludesPaywall(e.target.checked)}
                className="size-4"
              />
              <Lock className="size-4 text-primary" />
              <span>Libera Matérias Exclusivas</span>
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11"
              onClick={() => setShowPlanForm(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" className="h-11 min-h-11 gap-2" disabled={isSaving}>
              {isSaving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
              Salvar Plano
            </Button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <CreditCard className="size-4 text-primary" />
            Planos Ativos ({plans.length})
          </div>
          {plans.length === 0 ? (
            <EmptyState
              title="Nenhum plano cadastrado"
              description="Crie um plano para monetizar suas matérias exclusivas e edições da revista."
            />
          ) : (
            <div className="space-y-3">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{plan.name}</span>
                      <Badge variant="secondary">{INTERVAL_LABELS[plan.billing_interval]}</Badge>
                      <Badge variant="outline">{formatMoney(plan.price_cents)}</Badge>
                    </div>
                    {plan.description && (
                      <p className="mt-1 text-xs text-muted-foreground">{plan.description}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      {plan.includes_digital_magazine && (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3 text-primary" /> Revista Digital
                        </span>
                      )}
                      {plan.includes_portal_paywall && (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3 text-primary" /> Paywall Portal
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Editar plano"
                      className="h-11 min-h-11 w-11"
                      onClick={() => startEditPlan(plan)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Excluir plano"
                      className="h-11 min-h-11 w-11 text-destructive"
                      onClick={() => handleDeletePlan(plan.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Users className="size-4 text-primary" />
            Assinantes Recentes ({subscribers.length})
          </div>
          {subscribers.length === 0 ? (
            <EmptyState
              title="Nenhum assinante ainda"
              description="Quando os leitores assinarem pelo portal ou App Próprio, eles aparecerão aqui."
            />
          ) : (
            <div className="space-y-2">
              {subscribers.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {sub.subscriber_name || "Leitor"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {sub.plan_name} · Expira em{" "}
                      {new Date(sub.expires_at).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  <Badge variant={sub.status === "active" ? "default" : "secondary"}>
                    {sub.status === "active" ? "Ativo" : sub.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
