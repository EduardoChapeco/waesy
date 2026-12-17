import React, { useEffect, useState } from "react";
import {
  Bus,
  Calendar,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Lock,
  Plane,
  Printer,
  QrCode,
  Save,
  Ship,
  Ticket,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import {
  closeGroupTourMonthFn,
  getGroupTourMonthlyClosingFn,
  updateGroupTourSeatPolicyFn,
} from "@/services/group-tour-seats-and-closing.functions";
import type { SeatSelectionMode, TransportMode } from "@/lib/tourism/bus-seat-engine";
import { PAYMENT_METHOD_LABELS, normalizePaymentMethod } from "@/lib/payments/tender";

// ─── 1. Modal de Voucher Digital de Poltrona / Viagem ─────────────────────────

export function GroupTourVoucherDialog({
  open,
  onOpenChange,
  voucher,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voucher: {
    voucherCode: string;
    passengerName: string;
    passengerDocument?: string | null;
    seatLabel: string;
    deck?: number;
    boardingPoint?: string | null;
    tourTitle: string;
    destination: string;
    departureDate?: string | null;
    departureTime?: string | null;
    transportMode?: TransportMode;
    amountPaidCents?: number;
  } | null;
}) {
  if (!voucher) return null;
  const qrUri = generateQrCodeDataUri(voucher.voucherCode);

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(voucher.voucherCode);
      toast.success("Código do voucher copiado!");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-xl p-6 bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Ticket className="size-4 text-primary" />
            <span>Voucher de Embarque</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="rounded-xl border border-primary/40 bg-muted/40 overflow-hidden">
            <div className="px-4 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between text-2xs font-mono uppercase tracking-widest text-primary">
              <span className="font-bold">Selo Holográfico · Voucher Oficial</span>
              <span className="animate-pulse motion-reduce:animate-none font-bold">VERIFICADO</span>
            </div>
            <div className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <Badge variant="outline" className="font-mono text-2xs">
                {voucher.voucherCode}
              </Badge>
              <p className="text-sm font-bold text-foreground truncate">{voucher.passengerName}</p>
              {voucher.passengerDocument && (
                <p className="text-xs font-mono text-muted-foreground">
                  Doc: {voucher.passengerDocument}
                </p>
              )}
            </div>
            {qrUri && (
              <img
                src={qrUri}
                alt={`QR Code ${voucher.voucherCode}`}
                className="size-20 rounded-lg border border-border bg-background p-1 shrink-0"
              />
            )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60">
              <span className="text-muted-foreground block">Viagem</span>
              <strong className="text-foreground">{voucher.tourTitle}</strong>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60">
              <span className="text-muted-foreground block">Destino</span>
              <strong className="text-foreground">{voucher.destination}</strong>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60">
              <span className="text-muted-foreground block">Poltrona / Lugar</span>
              <strong className="font-mono text-foreground">
                {voucher.seatLabel} {voucher.deck === 2 ? "(Piso Sup.)" : "(Piso Inf.)"}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/60">
              <span className="text-muted-foreground block">Embarque</span>
              <strong className="text-foreground">
                {voucher.boardingPoint || "A confirmar"}
              </strong>
            </div>
          </div>

          {typeof voucher.amountPaidCents === "number" && voucher.amountPaidCents > 0 && (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs">
              <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                Valor pago registrado
              </span>
              <strong className="font-mono text-emerald-800 dark:text-emerald-200">
                {formatMoney(voucher.amountPaidCents)}
              </strong>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              className="flex-1 h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <QrCode className="size-4" />
              <span>Copiar Código</span>
            </Button>
            <Button
              type="button"
              onClick={() => typeof window !== "undefined" && window.print()}
              className="flex-1 h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Printer className="size-4" />
              <span>Imprimir</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── 2. Painel de Política de Assentos & Modal (Gestor) ───────────────────────

export function GroupTourSeatPolicyBar({
  tourId,
  initialMode,
  initialSeatMode,
  initialDefaultFeeCents,
  initialRequirePayment,
  initialHoldMinutes,
  onSaved,
}: {
  tourId: string;
  initialMode: TransportMode;
  initialSeatMode: SeatSelectionMode;
  initialDefaultFeeCents: number;
  initialRequirePayment: boolean;
  initialHoldMinutes: number;
  onSaved?: (patch: {
    transport_mode: TransportMode;
    seat_selection_mode: SeatSelectionMode;
    default_seat_fee_cents: number;
    require_payment_to_select_seat: boolean;
    seat_hold_minutes: number;
  }) => void;
}) {
  const [transportMode, setTransportMode] = useState<TransportMode>(initialMode);
  const [seatMode, setSeatMode] = useState<SeatSelectionMode>(initialSeatMode);
  const [feeReais, setFeeReais] = useState((initialDefaultFeeCents / 100).toFixed(2));
  const [requirePayment, setRequirePayment] = useState(initialRequirePayment);
  const [holdMinutes, setHoldMinutes] = useState(String(initialHoldMinutes || 15));
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    try {
      setSaving(true);
      const feeCents = Math.max(0, parseReaisToCents(feeReais, true) ?? 0);
      const holdMin = Math.max(5, Math.min(60, Number(holdMinutes) || 15));
      await updateGroupTourSeatPolicyFn({
        data: {
          tourId,
          transportMode,
          seatSelectionMode: seatMode,
          defaultSeatFeeCents: feeCents,
          requirePaymentToSelectSeat: requirePayment,
          seatHoldMinutes: holdMin,
        },
      });
      onSaved?.({
        transport_mode: transportMode,
        seat_selection_mode: seatMode,
        default_seat_fee_cents: feeCents,
        require_payment_to_select_seat: requirePayment,
        seat_hold_minutes: holdMin,
      });
      toast.success("Regras de modal e marcação de assentos salvas!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar política de assentos.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-muted/20 border border-border space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
            Regras de Marcação de Assentos & Modal
          </h3>
          <p className="text-xs text-muted-foreground">
            Defina se a escolha de poltrona é gratuita ou paga, tempo de bloqueio (15 min) e modal da viagem.
          </p>
        </div>
        <Button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
        >
          <Save className="size-4" />
          <span>{saving ? "Salvando..." : "Salvar Regras"}</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="space-y-2">
          <Label className="text-xs font-bold">Modal da Viagem</Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: "bus", label: "Ônibus", icon: Bus },
                { id: "cruise", label: "Cruzeiro", icon: Ship },
                { id: "flight", label: "Avião", icon: Plane },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = transportMode === opt.id;
              return (
                <Button
                  key={opt.id}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => setTransportMode(opt.id)}
                  className="h-11 min-h-11 px-2 text-2xs font-bold gap-1 rounded-lg focus-visible:ring-2"
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </Button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Marcação de Assento</Label>
          <select
            value={seatMode}
            onChange={(e) => setSeatMode(e.target.value as SeatSelectionMode)}
            className="w-full h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="free">Gratuita</option>
            <option value="paid">Paga (Taxa Fixa)</option>
            <option value="paid_by_category">Paga por Categoria</option>
            <option value="disabled">Sem Marcação Online</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Taxa de Assento (R$)</Label>
          <Input
            type="text"
            inputMode="decimal"
            disabled={seatMode === "free" || seatMode === "disabled"}
            value={feeReais}
            onChange={(e) => setFeeReais(e.target.value)}
            placeholder="0,00"
            className="h-11 text-xs rounded-lg font-mono"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Tempo de Hold (minutos)</Label>
          <Input
            type="number"
            min={5}
            max={60}
            value={holdMinutes}
            onChange={(e) => setHoldMinutes(e.target.value)}
            className="h-11 text-xs rounded-lg font-mono"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/60">
        <div className="space-y-1">
          <span className="text-xs font-bold text-foreground block">
            Restringir confirmação do assento a quem pagar
          </span>
          <span className="text-xs text-muted-foreground">
            Bloqueia o assento por {holdMinutes || 15} min no checkout e só confirma mediante pagamento aprovado.
          </span>
        </div>
        <Switch checked={requirePayment} onCheckedChange={setRequirePayment} />
      </div>
    </div>
  );
}

// ─── 3. Painel de Fechamento Mensal por Viagem (Somente Gestor/Financeiro) ────

export function GroupTourMonthlyClosingPanel({
  tourId,
  defaultCompetenceMonth,
}: {
  tourId: string;
  defaultCompetenceMonth?: string | null;
}) {
  const fallbackMonth =
    defaultCompetenceMonth ||
    `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`;

  const [month, setMonth] = useState(fallbackMonth);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [closingBusy, setClosingBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadClosing = async (targetMonth: string) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await getGroupTourMonthlyClosingFn({
        data: { tourId, competenceMonth: targetMonth },
      });
      setData(res);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao carregar fechamento mensal.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadClosing(month);
  }, [tourId, month]);

  const handleCloseMonth = async () => {
    const isClosed = data?.closing?.status === "closed";
    if (isClosed && reopenReason.trim().length < 5) {
      toast.error("Informe o motivo de auditoria (mín. 5 caracteres) para reconsolidar um mês fechado.");
      return;
    }
    try {
      setClosingBusy(true);
      await closeGroupTourMonthFn({
        data: {
          tourId,
          competenceMonth: month,
          notes: notes || null,
          reopenReason: isClosed ? reopenReason.trim() : null,
        },
      });
      toast.success(`Faturamento da viagem fechado para competência ${month}!`);
      setReopenReason("");
      await loadClosing(month);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível fechar o faturamento mensal.");
    } finally {
      setClosingBusy(false);
    }
  };

  if (errorMsg) {
    return (
      <div className="p-6 rounded-xl border border-destructive/30 bg-destructive/5 text-center space-y-2">
        <Lock className="size-6 mx-auto text-destructive" />
        <p className="text-sm font-bold text-destructive">Acesso Restrito ao Financeiro</p>
        <p className="text-xs text-muted-foreground">{errorMsg}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-muted/30 border border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">Fechamento Mensal da Viagem</h3>
            {data?.closing?.status === "closed" ? (
              <Badge variant="default" className="text-2xs gap-1">
                <CheckCircle2 className="size-3" /> Fechado
              </Badge>
            ) : (
              <Badge variant="outline" className="text-2xs">
                Em aberto (fecha no fim do mês)
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Consolida vendas de pacotes, taxas de marcação de assento, custos operacionais e caixa na competência mensal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-11 text-xs font-mono rounded-lg w-40"
          />
          <Button
            type="button"
            disabled={loading || closingBusy}
            onClick={handleCloseMonth}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <CheckCircle2 className="size-4" />
            <span>
              {closingBusy
                ? "Fechando..."
                : data?.closing?.status === "closed"
                  ? "Reconsolidar Mês"
                  : "Fechar Mês"}
            </span>
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : !data ? (
        <div className="p-6 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground">
          Nenhum dado de fechamento disponível para esta competência.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-card border border-border space-y-1">
              <span className="text-xs text-muted-foreground flex items-center gap-2">
                <DollarSign className="size-3.5 text-primary" /> Receita Pacotes
              </span>
              <p className="text-xl font-black font-mono text-foreground">
                {formatMoney(data.grossPackageRevenueCents)}
              </p>
              <span className="text-2xs text-muted-foreground">
                {data.confirmedSeatsCount} poltrona(s) confirmada(s)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border space-y-1">
              <span className="text-xs text-muted-foreground flex items-center gap-2">
                <CreditCard className="size-3.5 text-emerald-600" /> Taxas de Assento
              </span>
              <p className="text-xl font-black font-mono text-foreground">
                {formatMoney(data.seatFeesRevenueCents)}
              </p>
              <span className="text-2xs text-muted-foreground">
                Recebido total: {formatMoney(data.totalReceivedCents)}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border space-y-1">
              <span className="text-xs text-muted-foreground">Custos + Saídas Caixa</span>
              <p className="text-xl font-black font-mono text-destructive">
                {formatMoney(data.totalOperationalCostsCents + data.totalCashOutflowsCents)}
              </p>
              <span className="text-2xs text-muted-foreground">
                Pendente receber: {formatMoney(data.totalPendingCents)}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-card border border-border space-y-1">
              <span className="text-xs text-muted-foreground flex items-center gap-2">
                <TrendingUp className="size-3.5 text-success" /> Competência × Caixa
              </span>
              <p
                className={`text-xl font-black font-mono tabular-nums ${
                  data.netProfitCents >= 0 ? "text-success" : "text-destructive"
                }`}
              >
                {formatMoney(data.netProfitCents)}
              </p>
              <span className="text-2xs text-muted-foreground font-mono tabular-nums">
                Caixa real: {formatMoney(data.cashNetCents ?? 0)} · {data.competenceMonth}
              </span>
            </div>
        </div>
      )}

      {data?.tendersByMethod && Object.keys(data.tendersByMethod).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {Object.entries(data.tendersByMethod).map(([method, totals]: [string, any]) => (
            <Badge key={method} variant="outline" className="font-mono tabular-nums text-xs px-3 py-1">
              {PAYMENT_METHOD_LABELS[normalizePaymentMethod(method)]}:{" "}
              {formatMoney(Number(totals?.paidCents || 0))}
              {Number(totals?.pendingCents || 0) > 0 ? ` (+${formatMoney(Number(totals.pendingCents))} aberto)` : ""}
            </Badge>
          ))}
        </div>
      )}

      {data?.closing?.status === "closed" && (
        <div className="space-y-2 max-w-xl">
          <Label className="text-xs font-bold">Motivo de Auditoria para Reconsolidar *</Label>
          <Input
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            placeholder="Ex: Ajuste de custo de pedágio confirmado após fechamento"
            className="h-11 text-xs rounded-lg"
          />
        </div>
      )}

      <div className="space-y-2 max-w-xl">
        <Label className="text-xs font-bold">Observações do Fechamento Mensal</Label>
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ex: Conferido com extrato bancário e notas fiscais do mês"
          className="h-11 text-xs rounded-lg"
        />
      </div>
    </div>
  );
}
