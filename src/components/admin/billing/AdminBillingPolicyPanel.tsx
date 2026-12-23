import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Play, Eye, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_PLATFORM_BILLING_POLICY,
  type PlatformBillingPolicy,
} from "@/lib/billing/subscription-lifecycle";
import {
  adminGetPlatformBillingPolicy,
  adminRunBillingLifecycleSweep,
  adminUpdatePlatformBillingPolicy,
} from "@/services/billing-lifecycle.functions";
import type { BillingSweepSummary } from "@/services/billing-lifecycle.server";

interface AdminBillingPolicyPanelProps {
  onSweepComplete?: () => void;
}

export function AdminBillingPolicyPanel({ onSweepComplete }: AdminBillingPolicyPanelProps) {
  const [policy, setPolicy] = useState<PlatformBillingPolicy>(DEFAULT_PLATFORM_BILLING_POLICY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningSweep, setRunningSweep] = useState<"dry" | "live" | null>(null);
  const [lastSummary, setLastSummary] = useState<BillingSweepSummary | null>(null);

  useEffect(() => {
    let active = true;
    adminGetPlatformBillingPolicy()
      .then((res) => {
        if (active && res) setPolicy(res);
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Erro ao carregar política de cobrança.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await adminUpdatePlatformBillingPolicy({ data: policy });
      setPolicy(res.policy);
      toast.success("Política global de trial e bloqueios atualizada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar política.");
    } finally {
      setSaving(false);
    }
  };

  const handleSweep = async (dryRun: boolean) => {
    setRunningSweep(dryRun ? "dry" : "live");
    try {
      const summary = await adminRunBillingLifecycleSweep({ data: { dryRun } });
      setLastSummary(summary);
      toast.success(
        dryRun
          ? "Simulação concluída sem alterar registros."
          : "Varredura de expiração e bloqueios executada.",
      );
      if (!dryRun) {
        onSweepComplete?.();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao executar varredura.");
    } finally {
      setRunningSweep(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        <span>Carregando política global de trial e bloqueios...</span>
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              Política de Trial e Bloqueios
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Regras globais de período de teste, carência, expiração de faturas e bloqueio automático.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={runningSweep !== null}
            onClick={() => void handleSweep(true)}
            className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {runningSweep === "dry" ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Eye className="size-4" />
            )}
            <span>Simular Varredura</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={runningSweep !== null}
            onClick={() => void handleSweep(false)}
            className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {runningSweep === "live" ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Play className="size-4" />
            )}
            <span>Executar Bloqueios Agora</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="space-y-1">
          <Label htmlFor="trial-days" className="text-xs font-semibold">
            Dias de Trial (Onboarding)
          </Label>
          <Input
            id="trial-days"
            type="number"
            min={0}
            max={90}
            value={policy.onboardingTrialDays}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                onboardingTrialDays: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
              }))
            }
            className="h-11 min-h-11 font-mono text-sm"
          />
          <span className="text-2xs text-muted-foreground block">
            0 = sem trial automático
          </span>
        </div>

        <div className="space-y-1">
          <Label htmlFor="trial-grace" className="text-xs font-semibold">
            Carência Pós-Trial (dias)
          </Label>
          <Input
            id="trial-grace"
            type="number"
            min={0}
            max={30}
            value={policy.trialGraceDays}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                trialGraceDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
              }))
            }
            className="h-11 min-h-11 font-mono text-sm"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="invoice-grace" className="text-xs font-semibold">
            Carência Pós-Vencimento (dias)
          </Label>
          <Input
            id="invoice-grace"
            type="number"
            min={0}
            max={30}
            value={policy.invoiceOverdueGraceDays}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                invoiceOverdueGraceDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
              }))
            }
            className="h-11 min-h-11 font-mono text-sm"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="renewal-lead" className="text-xs font-semibold">
            Antecedência Renovação (dias)
          </Label>
          <Input
            id="renewal-lead"
            type="number"
            min={1}
            max={20}
            value={policy.renewalLeadDays}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                renewalLeadDays: Math.max(1, Math.min(20, Number(e.target.value) || 5)),
              }))
            }
            className="h-11 min-h-11 font-mono text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
        {[
          {
            key: "autoBlockOnTrialExpired" as const,
            label: "Bloquear ao expirar trial",
            desc: "Restringe o Workspace após término do trial e carência.",
          },
          {
            key: "autoBlockOnInvoiceOverdue" as const,
            label: "Bloquear por fatura vencida",
            desc: "Aplica bloqueio automático após dias de carência.",
          },
          {
            key: "autoExpireInvoices" as const,
            label: "Marcar faturas como vencidas",
            desc: "Atualiza faturas pendentes com vencimento ultrapassado.",
          },
          {
            key: "autoGenerateTrialInvoice" as const,
            label: "Emitir fatura ao expirar trial",
            desc: "Gera cobrança de conversão do plano ao encerrar trial.",
          },
          {
            key: "autoGenerateRenewalInvoices" as const,
            label: "Emitir faturas de renovação",
            desc: "Gera próxima mensalidade/anuidade automaticamente.",
          },
        ].map((item) => (
          <div
            key={item.key}
            className="flex items-start justify-between gap-3 rounded-lg bg-muted/30 p-3"
          >
            <div className="space-y-1 min-w-0">
              <span className="text-xs font-semibold text-foreground block">{item.label}</span>
              <span className="text-2xs text-muted-foreground block">{item.desc}</span>
            </div>
            <Switch
              checked={policy[item.key]}
              onCheckedChange={(checked) =>
                setPolicy((p) => ({ ...p, [item.key]: checked }))
              }
              aria-label={item.label}
            />
          </div>
        ))}
      </div>

      <div className="flex justify-end pt-2 border-t border-border/60">
        <Button
          type="button"
          variant="default"
          disabled={saving}
          onClick={() => void handleSave()}
          className="h-11 min-h-11 px-5 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Save className="size-4" />
          )}
          <span>Salvar Política</span>
        </Button>
      </div>

      {lastSummary && (
        <div className="rounded-lg bg-muted/30 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant={lastSummary.dryRun ? "outline" : "secondary"} className="text-2xs font-mono uppercase">
                {lastSummary.dryRun ? "Simulação" : "Executado"}
              </Badge>
              <span className="text-muted-foreground font-mono">
                {new Date(lastSummary.executedAt).toLocaleString("pt-BR")}
              </span>
            </div>
            {lastSummary.errors.length > 0 && (
              <Badge variant="destructive" className="text-2xs font-mono">
                {lastSummary.errors.length} erro(s)
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Faturas Vencidas</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.invoicesMarkedOverdue}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Trials Carência</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.trialsMovedToGrace}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Trials Expirados</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.trialsExpired}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Faturas Trial</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.trialInvoicesCreated}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Bloqueios Dívida</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.storesBlockedForDebt}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Renovações</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.renewalInvoicesCreated}</span>
            </div>
            <div>
              <span className="text-muted-foreground uppercase text-3xs font-semibold block">Notificações</span>
              <span className="font-mono font-bold text-foreground">{lastSummary.notificationsSent}</span>
            </div>
          </div>

          {lastSummary.details.length > 0 && (
            <div className="space-y-1 max-h-48 overflow-y-auto pt-2 border-t border-border/50">
              {lastSummary.details.map((d, i) => (
                <div key={`${d.storeId}-${i}`} className="flex flex-wrap items-center gap-2 text-2xs">
                  <span className="font-semibold text-foreground">{d.storeName}</span>
                  <Badge variant="outline" className="text-3xs font-mono">
                    {d.action}
                  </Badge>
                  <span className="text-muted-foreground">{d.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
