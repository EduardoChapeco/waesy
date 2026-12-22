import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Plus,
  QrCode,
  Receipt,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  calculateAppointmentCheckoutTotals,
  type ComandaExtraItem,
} from "@/lib/booking/belasis-booking-rules";
import {
  listWorkspaceBookingServices,
  listWorkspaceTeamForBooking,
  updateAppointmentStatus,
} from "@/services/booking.functions";
import { listWorkspaceProductsForCombo } from "@/services/service-packages.functions";
import { playCashRegisterSound } from "@/lib/audio-chimes";

export interface AppointmentCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointment: any | null;
  onSuccess?: () => void;
}

const PAYMENT_OPTIONS = [
  { id: "pix", label: "PIX", icon: QrCode },
  { id: "credit_card", label: "Crédito", icon: CreditCard },
  { id: "debit_card", label: "Débito", icon: CreditCard },
  { id: "cash", label: "Dinheiro", icon: Banknote },
  { id: "package_credit", label: "Passe / Pacote", icon: Ticket },
] as const;

type CheckoutPaymentMethod = (typeof PAYMENT_OPTIONS)[number]["id"];

export function AppointmentCheckoutModal({
  isOpen,
  onClose,
  appointment,
  onSuccess,
}: AppointmentCheckoutModalProps) {
  const queryClient = useQueryClient();

  const hasPass = Boolean(appointment?.pass_id);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>(
    hasPass ? "package_credit" : "pix",
  );
  const [discountReais, setDiscountReais] = useState("");
  const [tipReais, setTipReais] = useState("");
  const [extraItems, setExtraItems] = useState<ComandaExtraItem[]>([]);
  const [addKind, setAddKind] = useState<"product" | "service">("product");
  const [selectedRefId, setSelectedRefId] = useState<string>("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("auto");

  const { data: products = [] } = useQuery({
    queryKey: ["checkout-homecare-products"],
    queryFn: () => listWorkspaceProductsForCombo().catch(() => []),
    enabled: isOpen,
    staleTime: 60_000,
  });

  const { data: servicesRes } = useQuery({
    queryKey: ["checkout-extra-services"],
    queryFn: () => listWorkspaceBookingServices({ data: { status: "active" } }).catch(() => ({ data: [] })),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const services = (servicesRes as any)?.data || [];

  const { data: teamMembers = [] } = useQuery({
    queryKey: ["checkout-workspace-team"],
    queryFn: () => listWorkspaceTeamForBooking().catch(() => []),
    enabled: isOpen,
    staleTime: 60_000,
  });

  const baseServiceCents = useMemo(() => {
    if (!appointment) return 0;
    const explicit = Number(appointment.price_cents || 0);
    if (explicit > 0) return explicit;
    return Number(appointment.booking_services?.price_cents || 0);
  }, [appointment]);

  const discountCents = Math.max(0, parseReaisToCents(discountReais) ?? 0);
  const tipCents = Math.max(0, parseReaisToCents(tipReais) ?? 0);

  const totals = useMemo(
    () =>
      calculateAppointmentCheckoutTotals({
        baseServiceCents,
        hasActivePass: hasPass,
        extraItems,
        discountCents,
        tipCents,
      }),
    [baseServiceCents, hasPass, extraItems, discountCents, tipCents],
  );

  const handleAddExtraItem = () => {
    if (!selectedRefId) return;
    if (addKind === "product") {
      const prod = (products as any[]).find((p) => p.id === selectedRefId);
      if (!prod) return;
      setExtraItems((prev) => {
        const idx = prev.findIndex((i) => i.item_type === "product" && i.reference_id === prod.id);
        if (idx >= 0) {
          return prev.map((it, i) => (i === idx ? { ...it, quantity: it.quantity + 1 } : it));
        }
        return [
          ...prev,
          {
            id: `prod_${prod.id}_${Date.now()}`,
            item_type: "product",
            reference_id: prod.id,
            title: prod.title || "Produto Homecare",
            quantity: 1,
            unit_price_cents: Number(prod.price_cents || 0),
          },
        ];
      });
    } else {
      const svc = (services as any[]).find((s) => s.id === selectedRefId);
      if (!svc) return;
      setExtraItems((prev) => [
        ...prev,
        {
          id: `svc_${svc.id}_${Date.now()}`,
          item_type: "service",
          reference_id: svc.id,
          title: svc.title || "Serviço Adicional",
          quantity: 1,
          unit_price_cents: Number(svc.price_cents || 0),
        },
      ]);
    }
    setSelectedRefId("");
  };

  const handleRemoveExtraItem = (itemId: string) => {
    setExtraItems((prev) => prev.filter((i) => i.id !== itemId));
  };

  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!appointment?.id) throw new Error("Agendamento inválido.");
      return updateAppointmentStatus({
        data: {
          id: appointment.id,
          status: "completed",
          payment_method: paymentMethod,
          discount_cents: discountCents,
          tip_cents: tipCents,
          extra_items: extraItems,
          professional_employee_id: selectedEmployeeId !== "auto" ? selectedEmployeeId : null,
        },
      });
    },
    onSuccess: () => {
      playCashRegisterSound();
      toast.success("Comanda fechada! Caixa, DRE, insumos e comissão atualizados.");
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-dashboard-overview"] });
      setExtraItems([]);
      setDiscountReais("");
      setTipReais("");
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao fechar comanda do atendimento.");
    },
  });

  if (!appointment) return null;

  const serviceTitle =
    appointment.service_title || appointment.booking_services?.title || "Atendimento";
  const professionalName = appointment.booking_resources?.name || "Profissional da Agenda";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-dvh overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <Receipt className="size-5 text-primary" aria-hidden="true" />
            <span>Fechar Comanda do Atendimento</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {appointment.guest_name || "Cliente"} • {professionalName}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Item Principal da Comanda */}
          <div className="rounded-xl bg-muted/40 p-4 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-foreground truncate">{serviceTitle}</span>
                {hasPass && (
                  <Badge variant="secondary" className="text-xs gap-1">
                    <Ticket className="size-3" aria-hidden="true" />
                    Coberto por Passe
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Serviço principal • Comissão do profissional preservada automaticamente
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                {hasPass ? "R$ 0,00" : formatMoney(baseServiceCents)}
              </span>
              {hasPass && (
                <span className="block text-xs text-muted-foreground line-through font-mono">
                  {formatMoney(baseServiceCents)}
                </span>
              )}
            </div>
          </div>

          {/* Adicionar Produtos Homecare ou Serviços Extras */}
          <div className="space-y-3">
            <Label className="text-xs font-bold text-foreground flex items-center gap-2">
              <ShoppingBag className="size-3.5 text-primary" aria-hidden="true" />
              Adicionar Produtos Homecare ou Serviços Extras
            </Label>

            <div className="flex flex-col sm:flex-row gap-2">
              <Select
                value={addKind}
                onValueChange={(v) => {
                  setAddKind(v as "product" | "service");
                  setSelectedRefId("");
                }}
              >
                <SelectTrigger className="h-11 min-h-11 sm:w-40 text-xs font-semibold focus-visible:ring-2" aria-label="Tipo de item adicional">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="product">Produto Homecare</SelectItem>
                  <SelectItem value="service">Serviço Extra</SelectItem>
                </SelectContent>
              </Select>

              <Select value={selectedRefId} onValueChange={setSelectedRefId}>
                <SelectTrigger className="h-11 min-h-11 flex-1 text-xs focus-visible:ring-2" aria-label="Selecionar item para comanda">
                  <SelectValue
                    placeholder={
                      addKind === "product"
                        ? "Escolha um produto do estoque..."
                        : "Escolha um serviço adicional..."
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {addKind === "product"
                    ? (products as any[]).length === 0
                      ? <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum produto disponível.</div>
                      : (products as any[]).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.title} — {formatMoney(Number(p.price_cents || 0))}
                          </SelectItem>
                        ))
                    : (services as any[]).length === 0
                      ? <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum serviço disponível.</div>
                      : (services as any[]).map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.title} — {formatMoney(Number(s.price_cents || 0))}
                          </SelectItem>
                        ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                onClick={handleAddExtraItem}
                disabled={!selectedRefId}
                className="h-11 min-h-11 px-4 text-xs font-bold gap-2 shrink-0 focus-visible:ring-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Incluir</span>
              </Button>
            </div>

            {extraItems.length > 0 && (
              <div className="divide-y divide-border/50 rounded-xl bg-muted/30 px-3">
                {extraItems.map((item) => (
                  <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <Badge variant="outline" className="text-2xs shrink-0">
                        {item.item_type === "product" ? "Homecare" : "Serviço"}
                      </Badge>
                      <span className="font-semibold text-foreground truncate">
                        {item.quantity}x {item.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold tabular-nums text-foreground">
                        {formatMoney(item.quantity * item.unit_price_cents)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover ${item.title}`}
                        onClick={() => handleRemoveExtraItem(item.id)}
                        className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Profissional para Comissão + Desconto + Gorjeta */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label className="text-xs font-semibold flex items-center gap-1">
                <UserCheck className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Beneficiário Comissão
              </Label>
              <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Profissional beneficiário da comissão">
                  <SelectValue placeholder="Automático" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automático ({professionalName})</SelectItem>
                  {(teamMembers as any[]).map((m) => (
                    <SelectItem key={m.profile_id} value={m.profile_id}>
                      {m.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="comanda-discount" className="text-xs font-semibold">
                Desconto (R$)
              </Label>
              <Input
                id="comanda-discount"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={discountReais}
                onChange={(e) => setDiscountReais(e.target.value)}
                className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="comanda-tip" className="text-xs font-semibold flex items-center gap-1">
                <Sparkles className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Gorjeta (R$)
              </Label>
              <Input
                id="comanda-tip"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={tipReais}
                onChange={(e) => setTipReais(e.target.value)}
                className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
              />
            </div>
          </div>

          {/* Forma de Pagamento */}
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Forma de Recebimento</Label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PAYMENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMethod(opt.id)}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resumo Financeiro */}
          <div className="rounded-xl bg-muted/50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Subtotal a cobrar</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.subtotalCents)}</span>
            </div>
            {totals.discountCents > 0 && (
              <div className="flex items-center justify-between text-destructive">
                <span>Desconto</span>
                <span className="font-mono tabular-nums">-{formatMoney(totals.discountCents)}</span>
              </div>
            )}
            {totals.tipCents > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Gorjeta</span>
                <span className="font-mono tabular-nums">+{formatMoney(totals.tipCents)}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-border/60 text-sm font-bold text-foreground">
              <span>Total da Comanda</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.netChargeCents)}</span>
            </div>
            <div className="flex items-center justify-between text-2xs text-muted-foreground pt-1">
              <span>Base para cálculo de comissão</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.commissionBaseCents)}</span>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={checkoutMutation.isPending}
            onClick={() => checkoutMutation.mutate()}
            className="h-11 min-h-11 px-5 text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span>
              {checkoutMutation.isPending
                ? "Fechando..."
                : `Confirmar Fechamento (${formatMoney(totals.netChargeCents)})`}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
