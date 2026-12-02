import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Banknote, Loader2, RefreshCw, ShieldCheck, TrendingUp, Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import {
  getStoreCashSafesSummary,
  depositToCashSafe,
  listSupplierInvoicesForD0,
  scheduleSupplierInvoiceD0,
  simulateWorkingCapital,
  type CashSafesSummaryDTO,
  type SupplierInvoiceD0DTO,
  type WorkingCapitalSimulationDTO,
} from "@/services/cash-safes.functions";
import { PaymentReviewDrawer } from "@/components/finance/PaymentReviewDrawer";

export function CashSafesAndWorkingCapitalPanel() {
  const [summary, setSummary] = useState<CashSafesSummaryDTO | null>(null);
  const [invoices, setInvoices] = useState<SupplierInvoiceD0DTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [depositSafeType, setDepositSafeType] = useState<"payroll" | "rent" | "taxes" | "emergency">("emergency");
  const [depositAmountBrl, setDepositAmountBrl] = useState("500");
  const [depositing, setDepositing] = useState(false);

  const [simAmountBrl, setSimAmountBrl] = useState("5000");
  const [simRetentionPct, setSimRetentionPct] = useState("10");
  const [simResult, setSimResult] = useState<WorkingCapitalSimulationDTO | null>(null);
  const [simulating, setSimulating] = useState(false);

  const [reviewInvoice, setReviewInvoice] = useState<SupplierInvoiceD0DTO | null>(null);
  const [schedulingD0, setSchedulingD0] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, invRes] = await Promise.all([
        getStoreCashSafesSummary(),
        listSupplierInvoicesForD0(),
      ]);
      setSummary(sumRes);
      setInvoices(Array.isArray(invRes) ? invRes : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Não foi possível carregar os Cofres Blindados.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleDeposit = async () => {
    const cents = Math.round(Number(depositAmountBrl.replace(",", ".")) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      toast.error("Informe um valor válido para aporte.");
      return;
    }
    setDepositing(true);
    try {
      await depositToCashSafe({
        data: { safeType: depositSafeType, amountCents: cents },
      });
      await loadAll();
      toast.success("Aporte realizado no cofre blindado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao realizar aporte.");
    } finally {
      setDepositing(false);
    }
  };

  const handleSimulate = async () => {
    const cents = Math.round(Number(simAmountBrl.replace(",", ".")) * 100);
    const pct = Number(simRetentionPct) || 10;
    if (!Number.isFinite(cents) || cents <= 0) {
      toast.error("Informe um valor válido para simulação.");
      return;
    }
    setSimulating(true);
    try {
      const res = await simulateWorkingCapital({
        data: { requestedAmountCents: cents, retentionPercentage: pct },
      });
      setSimResult(res);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao simular capital de giro.");
    } finally {
      setSimulating(false);
    }
  };

  const handleConfirmD0 = async () => {
    if (!reviewInvoice) return;
    setSchedulingD0(true);
    try {
      await scheduleSupplierInvoiceD0({ data: { invoiceId: reviewInvoice.id } });
      toast.success(`Liquidação D0 agendada para ${reviewInvoice.supplierName}.`);
      setReviewInvoice(null);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao agendar pagamento D0.");
    } finally {
      setSchedulingD0(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        <span>Carregando Cofres Blindados e Capital de Giro...</span>
      </div>
    );
  }

  if (errorMsg && !summary) {
    return (
      <div className="p-5 rounded-xl border border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3">
        <p className="text-xs text-destructive font-medium">{errorMsg}</p>
        <Button type="button" variant="outline" onClick={loadAll} className="h-11 min-h-11 text-xs rounded-xl">
          Tentar novamente
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1">
          <span className="text-xs text-muted-foreground">Saldo Líquido</span>
          <p className="text-lg font-bold font-mono text-foreground">
            {formatMoney(summary?.liquidBalanceCents || 0)}
          </p>
        </div>
        <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1">
          <span className="text-xs text-muted-foreground">Total nos Cofres (CDI)</span>
          <p className="text-lg font-bold font-mono text-foreground">
            {formatMoney(summary?.totalSafesBalanceCents || 0)}
          </p>
        </div>
        <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1">
          <span className="text-xs text-muted-foreground">Queima Fixa Mensal</span>
          <p className="text-lg font-bold font-mono text-foreground">
            {formatMoney(summary?.monthlyFixedBurnCents || 0)}
          </p>
        </div>
        <div className="p-4 rounded-xl border border-border/70 bg-card space-y-1">
          <span className="text-xs text-muted-foreground">Fôlego de Caixa</span>
          <p className="text-lg font-bold font-mono text-foreground">
            {summary?.tranquilityDays || 0} dias
          </p>
        </div>
      </div>

      {/* Lista de Cofres + Aporte */}
      <div className="p-5 rounded-xl border border-border/70 bg-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
          <div>
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>Cofres Blindados</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Reserva automática para folha, aluguel, impostos e emergência com rendimento CDI.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={loadAll} className="h-11 min-h-11 text-xs rounded-xl px-3">
            <RefreshCw className="size-4 mr-2" />
            Atualizar
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {(summary?.safes || []).map((safe) => (
            <div key={safe.id} className="p-4 rounded-xl bg-muted/20 border border-border/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{safe.title}</span>
                <Badge variant="outline" className="text-xs font-mono">
                  {safe.cdiYieldAnnualPercent}% CDI
                </Badge>
              </div>
              <p className="text-base font-bold font-mono text-foreground">
                {formatMoney(safe.currentAmountCents)}
              </p>
              <p className="text-xs text-muted-foreground">
                Meta: {formatMoney(safe.targetAmountCents)} · Retenção {safe.retentionPercentage}%
              </p>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-border/40 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="space-y-1 flex-1">
            <Label className="text-xs font-semibold">Cofre de Destino</Label>
            <select
              value={depositSafeType}
              onChange={(e) => setDepositSafeType(e.target.value as any)}
              className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs font-semibold"
            >
              <option value="emergency">Reserva de Emergência</option>
              <option value="payroll">Folha de Pagamento</option>
              <option value="taxes">Impostos / DAS</option>
              <option value="rent">Aluguel & Infraestrutura</option>
            </select>
          </div>
          <div className="space-y-1 w-full sm:w-44">
            <Label className="text-xs font-semibold">Valor do Aporte (R$)</Label>
            <Input
              value={depositAmountBrl}
              onChange={(e) => setDepositAmountBrl(e.target.value)}
              className="h-11 min-h-11 text-xs font-mono rounded-xl"
            />
          </div>
          <Button
            type="button"
            disabled={depositing}
            onClick={handleDeposit}
            className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold"
          >
            {depositing ? "Transferindo..." : "Depositar no Cofre"}
          </Button>
        </div>
      </div>

      {/* Antecipação D0 de Fornecedores + Simulador Capital de Giro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-border/70 bg-card space-y-4">
          <div className="pb-3 border-b border-border/40">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Banknote className="size-4 text-primary" />
              <span>Liquidação D0 de Fornecedores</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Revise e pague duplicatas/boletos de operadoras e fornecedores em D0.
            </p>
          </div>
          {invoices.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl">
              Nenhuma fatura pendente para liquidação D0.
            </div>
          ) : (
            <div className="space-y-2">
              {invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="p-4 rounded-xl border border-border/50 bg-muted/20 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-foreground truncate">{inv.supplierName}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      NF {inv.invoiceNumber} · Venc. {inv.dueDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold font-mono">{formatMoney(inv.amountCents)}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={inv.status !== "pending_schedule"}
                      onClick={() => setReviewInvoice(inv)}
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold"
                    >
                      {inv.status === "pending_schedule" ? "Revisar Pix D0" : "Agendado"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl border border-border/70 bg-card space-y-4">
          <div className="pb-3 border-b border-border/40">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Calculator className="size-4 text-primary" />
              <span>Simulador de Capital de Giro</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Simule retenção automática sobre vendas diárias com taxa transparente.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Valor Solicitado (R$)</Label>
              <Input
                value={simAmountBrl}
                onChange={(e) => setSimAmountBrl(e.target.value)}
                className="h-11 min-h-11 text-xs font-mono rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Retenção sobre Vendas (%)</Label>
              <Input
                value={simRetentionPct}
                onChange={(e) => setSimRetentionPct(e.target.value)}
                className="h-11 min-h-11 text-xs font-mono rounded-xl"
              />
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={simulating}
            onClick={handleSimulate}
            className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold"
          >
            <TrendingUp className="size-4 mr-2" />
            {simulating ? "Simulando..." : "Simular Condições"}
          </Button>

          {simResult && (
            <div className="p-4 rounded-xl bg-muted/30 border border-border/60 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Limite Pré-Aprovado</span>
                <span className="font-bold font-mono">{formatMoney(simResult.maxApprovedAmountCents)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Prazo Estimado</span>
                <span className="font-bold font-mono">{simResult.estimatedDaysToPay} dias</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Taxa Mensal</span>
                <span className="font-bold font-mono">{simResult.monthlyRatePercent}% a.m.</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Total a Quitar</span>
                <span className="font-bold font-mono">{formatMoney(simResult.totalRepaymentCents)}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* REG-23: Drawer de Revisão Transacional Pix/P2P */}
      <PaymentReviewDrawer
        open={Boolean(reviewInvoice)}
        onOpenChange={(open) => !open && setReviewInvoice(null)}
        recipientName={reviewInvoice?.supplierName || ""}
        recipientDocumentMasked={reviewInvoice?.supplierCnpj || "***.***.***-**"}
        amountCents={reviewInvoice?.amountCents || 0}
        availableBalanceCents={summary?.liquidBalanceCents || 0}
        onConfirm={handleConfirmD0}
        isProcessing={schedulingD0}
      />
    </div>
  );
}
