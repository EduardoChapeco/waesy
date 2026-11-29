import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Award,
  Loader2,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { getEmployeeCommercialPerformanceFn } from "@/services/travel-commissions-unified.functions";
import { createOffPayrollAwardReceiptFn } from "@/services/travel-commission-payouts.functions";
import {
  CommissionAwardReceiptModal,
  type OffPayrollReceiptRecord,
} from "./CommissionAwardReceiptModal";

function formatMoney(cents?: number | null) {
  return ((cents || 0) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

interface EmployeeCommercialProfilePanelProps {
  employeeId?: string;
  profileId?: string;
  competenceMonth?: string;
  canManagePayouts?: boolean;
}

export function EmployeeCommercialProfilePanel({
  employeeId,
  profileId,
  competenceMonth: initialMonth,
  canManagePayouts = false,
}: EmployeeCommercialProfilePanelProps) {
  const defaultMonth =
    initialMonth ||
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;

  const [competenceMonth, setCompetenceMonth] = useState(defaultMonth);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<
    ReturnType<typeof getEmployeeCommercialPerformanceFn>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<"pix" | "transfer" | "cash" | "other">("pix");
  const [payoutNature, setPayoutNature] = useState<
    "premiacao_variavel_por_fora" | "bonus_meta" | "repasse_pj_autonomo" | "comissao_sobre_recebimento"
  >("premiacao_variavel_por_fora");
  const [pixKey, setPixKey] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<OffPayrollReceiptRecord | null>(null);

  const loadData = useCallback(async () => {
    if (!employeeId && !profileId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getEmployeeCommercialPerformanceFn({
        data: {
          employeeId,
          profileId,
          competenceMonth,
        },
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar desempenho.");
    } finally {
      setLoading(false);
    }
  }, [employeeId, profileId, competenceMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const eligibleSheets = (data?.sales || []).filter(
    (s: any) =>
      (s.agent_commission_status === "eligible" || s.agent_commission_status === "approved") &&
      !s.agent_payout_receipt_id &&
      Number(s.agent_commission_total_cents || 0) > 0,
  );

  const handleEmitOffPayrollReceipt = async () => {
    if (!data || eligibleSheets.length === 0) return;
    setSubmitting(true);
    try {
      const beneficiaryName = data.employee?.full_name || "Consultor";
      const res = await createOffPayrollAwardReceiptFn({
        data: {
          beneficiaryProfileId: (data as any).profileId || profileId || null,
          beneficiaryEmployeeId: employeeId || data.employee?.id || null,
          beneficiaryName,
          competenceMonth,
          sheetIds: eligibleSheets.map((s: any) => s.id),
          payoutNature,
          payoutChannel: "off_payroll_award",
          paymentMethod: payoutMethod,
          pixKey: pixKey.trim() || undefined,
          markPaidImmediately: true,
          notes: notes.trim() || undefined,
        },
      });
      toast.success(`Recibo ${res.receipt.receipt_code} emitido fora da folha CLT.`);
      setPayoutOpen(false);
      await loadData();
      setActiveReceipt(res.receipt);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar recibo por fora.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 py-2 motion-reduce:transition-none">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
        <div className="h-44 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-8 text-center space-y-3">
        <p className="text-sm text-destructive">{error || "Dados indisponíveis."}</p>
        <Button
          type="button"
          variant="outline"
          className="h-11 min-h-11 focus-visible:ring-2"
          onClick={loadData}
        >
          Recarregar
        </Button>
      </div>
    );
  }

  const tier = data.tier;
  const hasGrowthDelta = Number(data.growthPct || 0) !== 0;
  const growthPositive = data.growthPct > 0;

  return (
    <div className="space-y-6 motion-reduce:transition-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-normal">
            {tier?.tierName || "Faixa Base"}
          </Badge>
          {hasGrowthDelta && (
            <Badge
              variant="secondary"
              className={
                growthPositive
                  ? "text-emerald-700 dark:text-emerald-400 tabular-nums"
                  : "text-destructive tabular-nums"
              }
            >
              {growthPositive ? "+" : ""}
              {data.growthPct.toFixed(1)}%
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="month"
            aria-label="Competência mensal"
            className="h-11 min-h-11 w-44 rounded-lg tabular-nums"
            value={competenceMonth}
            onChange={(e) => setCompetenceMonth(e.target.value)}
          />
          {canManagePayouts && eligibleSheets.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              className="h-11 min-h-11 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setPayoutOpen(true)}
            >
              <Receipt className="size-4 mr-2" />
              Gerar Recibo
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-border/60 divide-y sm:divide-y-0 sm:divide-x divide-border/50">
        <div className="py-4 px-3 space-y-1">
          <p className="text-xs text-muted-foreground">Vendas brutas</p>
          <p className="text-lg font-semibold tabular-nums text-foreground">
            {formatMoney(data.totalGrossCents)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data.salesCount} reserva(s)
          </p>
        </div>

        <div className="py-4 px-3 space-y-1">
          <p className="text-xs text-muted-foreground">Premiação</p>
          <p className="text-lg font-semibold tabular-nums text-foreground">
            {formatMoney(data.totalAwardCents)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {tier ? `${tier.basePct}% Base · ${tier.overPct}% Over` : "Regra ativa"}
          </p>
        </div>

        <div className="py-4 px-3 space-y-1">
          <p className="text-xs text-muted-foreground">Liberado</p>
          <p
            className={
              (data.eligibleAwardCents || 0) > 0
                ? "text-lg font-semibold tabular-nums text-primary"
                : "text-lg font-semibold tabular-nums text-foreground"
            }
          >
            {formatMoney(data.eligibleAwardCents)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {eligibleSheets.length} elegível(is)
          </p>
        </div>

        <div className="py-4 px-3 space-y-1">
          <p className="text-xs text-muted-foreground">Pago</p>
          <p
            className={
              (data.paidAwardCents || 0) > 0
                ? "text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                : "text-lg font-semibold tabular-nums text-foreground"
            }
          >
            {formatMoney(data.paidAwardCents)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data.receipts.length} recibo(s)
          </p>
        </div>
      </div>

      {tier?.nextTier && (
        <div className="p-3 rounded-lg bg-muted/40 border border-border/50 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
          <span>
            Próxima faixa ({tier.nextTier.tierName}): faltam{" "}
            <strong className="text-foreground tabular-nums">
              {formatMoney(tier.remainingToNextTierCents)}
            </strong>
          </span>
          <span className="tabular-nums">
            {tier.nextTier.baseCommissionPct}% Base · {tier.nextTier.overCommissionPct}% Over
          </span>
        </div>
      )}

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-foreground">Lançamentos</h4>
        <div className="overflow-x-auto table-container">
          <table className="w-full text-sm border-collapse">
            <thead className="border-b border-border/60 text-xs text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-3 font-medium">Data</th>
                <th className="text-left px-3 py-3 font-medium">Cliente</th>
                <th className="text-left px-3 py-3 font-medium">Operadora</th>
                <th className="text-right px-3 py-3 font-medium">Bruto</th>
                <th className="text-right px-3 py-3 font-medium">Premiação</th>
                <th className="text-left px-3 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {data.sales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground text-xs">
                    Nenhuma venda nesta competência.
                  </td>
                </tr>
              ) : (
                data.sales.map((sale: any) => (
                  <tr key={sale.id}>
                    <td className="px-3 py-2 text-xs">
                      <div>{sale.sale_date ? new Date(sale.sale_date).toLocaleDateString("pt-BR") : "-"}</div>
                      <div className="font-mono text-muted-foreground">{sale.internal_code}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-foreground">{sale.client_name}</div>
                      <div className="text-xs text-muted-foreground">{sale.destination}</div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{sale.primary_operator}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(sale.gross_sale_cents)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {formatMoney(sale.agent_commission_total_cents)}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={sale.agent_commission_status === "paid" ? "secondary" : "outline"}>
                        {sale.agent_commission_status === "paid"
                          ? "Pago Por Fora"
                          : sale.agent_commission_status === "eligible"
                            ? "Liberado"
                            : "Aguardando"}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-foreground">
          Recibos de Premiação Variável (Externos ao Holerite CLT)
        </h4>
        {data.receipts.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            Nenhum recibo emitido para este colaborador.
          </p>
        ) : (
          <div className="space-y-2">
            {data.receipts.map((rec: any) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-border bg-card"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {rec.receipt_code} • {rec.competence_month}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {rec.sales_count} venda(s) • Emitido em{" "}
                    {new Date(rec.issued_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold tabular-nums">
                    {formatMoney(rec.net_paid_cents)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 min-h-11 focus-visible:ring-2"
                    onClick={() => setActiveReceipt(rec)}
                  >
                    Ver / Imprimir Recibo
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={payoutOpen} onOpenChange={setPayoutOpen}>
        <DialogContent className="pt-safe-modal">
          <DialogHeader>
            <DialogTitle>Emitir Recibo de Premiação Por Fora</DialogTitle>
            <DialogDescription>
              Liquida {eligibleSheets.length} venda(s) elegível(is) totalizando{" "}
              {formatMoney(data.eligibleAwardCents)} sem inclusão na folha CLT.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="award-nature">Enquadramento Contábil</Label>
              <select
                id="award-nature"
                className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm"
                value={payoutNature}
                onChange={(e) => setPayoutNature(e.target.value as any)}
              >
                <option value="premiacao_variavel_por_fora">
                  Premiação Variável Por Fora (Comercial)
                </option>
                <option value="bonus_meta">Bonificação por Alcance de Meta</option>
                <option value="comissao_sobre_recebimento">Comissão sobre Recebimento</option>
                <option value="repasse_pj_autonomo">Repasse Autônomo / PJ</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="award-method">Meio de Pagamento</Label>
                <select
                  id="award-method"
                  className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm"
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as any)}
                >
                  <option value="pix">PIX Direto</option>
                  <option value="transfer">Transferência / TED</option>
                  <option value="cash">Espécie</option>
                  <option value="other">Outro</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="award-pix">Chave PIX (opcional)</Label>
                <Input
                  id="award-pix"
                  className="h-11"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="award-notes">Observações no Recibo</Label>
              <Input
                id="award-notes"
                className="h-11"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11 focus-visible:ring-2"
              onClick={() => setPayoutOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={submitting}
              className="h-11 min-h-11 focus-visible:ring-2"
              onClick={handleEmitOffPayrollReceipt}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin motion-reduce:animate-none" />}
              Emitir e Pagar Por Fora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CommissionAwardReceiptModal
        receipt={activeReceipt}
        open={Boolean(activeReceipt)}
        onOpenChange={(open) => !open && setActiveReceipt(null)}
        canMarkPaid={canManagePayouts}
        canAcknowledge
        onUpdated={loadData}
      />
    </div>
  );
}
