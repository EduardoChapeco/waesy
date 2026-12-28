import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Save,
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
  validateComandaPaymentSplits,
  type ComandaExtraItem,
  type ComandaPaymentSplit,
} from "@/lib/booking/belasis-booking-rules";
import {
  listWorkspaceBookingServices,
  listWorkspaceTeamForBooking,
  saveAppointmentExtraItems,
  updateAppointmentStatus,
} from "@/services/booking.functions";
import { getPosSettings } from "@/services/pdv.functions";
import { listWorkspaceProductsForCombo } from "@/services/service-packages.functions";
import { ManagerOverrideDialog } from "@/components/admin/pos/manager-override-dialog";
import { buildComandaThermalReceipt } from "@/lib/comanda-receipt";
import { printThermalReceipt } from "@/lib/thermal-printer";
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
  const [discountMode, setDiscountMode] = useState<"brl" | "pct">("brl");
  const [discountInput, setDiscountInput] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [customerDoc, setCustomerDoc] = useState("");
  const [overrideManagerName, setOverrideManagerName] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [tipReais, setTipReais] = useState("");
  const [extraItems, setExtraItems] = useState<ComandaExtraItem[]>([]);
  const [addKind, setAddKind] = useState<"product" | "service">("product");
  const [selectedRefId, setSelectedRefId] = useState<string>("");
  const [selectedExtraEmployeeId, setSelectedExtraEmployeeId] = useState<string>("auto");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("auto");
  const [assistantEmployeeId, setAssistantEmployeeId] = useState<string>("none");
  const [assistantSharePct, setAssistantSharePct] = useState<string>("20");
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState<
    Array<{ id: string; method: CheckoutPaymentMethod; amountReais: string }>
  >([]);

  useEffect(() => {
    if (!isOpen || !appointment) return;
    setPaymentMethod(appointment.pass_id ? "package_credit" : "pix");
    setExtraItems(Array.isArray(appointment.extra_items) ? appointment.extra_items : []);
    setDiscountInput("");
    setDiscountReason("");
    setCustomerDoc("");
    setOverrideManagerName(null);
    setTipReais("");
    setAssistantEmployeeId("none");
    setAssistantSharePct("20");
    setSelectedExtraEmployeeId("auto");
    setIsSplitMode(false);
    setSplitPayments([]);
  }, [isOpen, appointment?.id]);

  const { data: posSettings } = useQuery({
    queryKey: ["checkout-pos-settings"],
    queryFn: () => getPosSettings().catch(() => ({ max_discount_without_pin: 5, require_pin_for_discount: true })),
    enabled: isOpen,
    staleTime: 60_000,
  });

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

  const travelFeeCents = Math.max(0, Number(appointment?.travel_fee_cents || 0));
  const discountableSubtotal =
    (hasPass ? 0 : baseServiceCents) +
    extraItems.reduce((acc, i) => acc + i.quantity * i.unit_price_cents, 0);
  const preDiscountSubtotal = discountableSubtotal + travelFeeCents;

  const discountCents = useMemo(() => {
    if (!discountInput.trim()) return 0;
    if (discountMode === "pct") {
      const pct = Number(discountInput.replace(",", "."));
      if (!Number.isFinite(pct) || pct <= 0) return 0;
      // Desconto percentual incide exclusivamente sobre serviços/produtos, nunca sobre deslocamento
      return Math.round((discountableSubtotal * Math.min(100, pct)) / 100);
    }
    return Math.min(discountableSubtotal, Math.max(0, parseReaisToCents(discountInput) ?? 0));
  }, [discountInput, discountMode, discountableSubtotal]);

  const discountPct = discountableSubtotal > 0 ? (discountCents / discountableSubtotal) * 100 : 0;
  const maxDiscountPctWithoutPin = Number((posSettings as any)?.max_discount_without_pin ?? 5);
  const requirePinForDiscount = Boolean((posSettings as any)?.require_pin_for_discount ?? true);
  const needsManagerOverride =
    requirePinForDiscount && discountPct > maxDiscountPctWithoutPin && !overrideManagerName;

  const tipCents = Math.max(0, parseReaisToCents(tipReais) ?? 0);

  const totals = useMemo(
    () =>
      calculateAppointmentCheckoutTotals({
        baseServiceCents,
        hasActivePass: hasPass,
        extraItems,
        discountCents,
        tipCents,
        travelFeeCents,
      }),
    [baseServiceCents, hasPass, extraItems, discountCents, tipCents, travelFeeCents],
  );

  const handleAddExtraItem = () => {
    if (!selectedRefId) return;
    const assignedEmployeeId =
      selectedExtraEmployeeId !== "auto" ? selectedExtraEmployeeId : null;
    if (addKind === "product") {
      const prod = (products as any[]).find((p) => p.id === selectedRefId);
      if (!prod) return;
      setExtraItems((prev) => {
        const idx = prev.findIndex(
          (i) =>
            i.item_type === "product" &&
            i.reference_id === prod.id &&
            (i.employee_id || null) === assignedEmployeeId,
        );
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
            employee_id: assignedEmployeeId,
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
          employee_id: assignedEmployeeId,
        },
      ]);
    }
    setSelectedRefId("");
    setSelectedExtraEmployeeId("auto");
  };

  const normalizedSplitPayments: ComandaPaymentSplit[] = useMemo(
    () =>
      splitPayments.map((sp) => ({
        method: sp.method,
        amount_cents: Math.max(0, parseReaisToCents(sp.amountReais) ?? 0),
      })),
    [splitPayments],
  );

  const splitValidation = useMemo(
    () =>
      isSplitMode
        ? validateComandaPaymentSplits({
            totalCents: totals.netChargeCents,
            payments: normalizedSplitPayments,
          })
        : null,
    [isSplitMode, totals.netChargeCents, normalizedSplitPayments],
  );

  const handleToggleSplitMode = () => {
    if (!isSplitMode) {
      const half = Math.floor(totals.netChargeCents / 2);
      const rest = totals.netChargeCents - half;
      setSplitPayments([
        {
          id: `sp_1_${Date.now()}`,
          method: "pix",
          amountReais: (half / 100).toFixed(2).replace(".", ","),
        },
        {
          id: `sp_2_${Date.now()}`,
          method: "credit_card",
          amountReais: (rest / 100).toFixed(2).replace(".", ","),
        },
      ]);
      setIsSplitMode(true);
    } else {
      setIsSplitMode(false);
    }
  };

  const handleRemoveExtraItem = (itemId: string) => {
    setExtraItems((prev) => prev.filter((i) => i.id !== itemId));
  };

  const saveDraftMutation = useMutation({
    mutationFn: () => {
      if (!appointment?.id) throw new Error("Agendamento inválido.");
      return saveAppointmentExtraItems({
        data: {
          id: appointment.id,
          extra_items: extraItems,
        },
      });
    },
    onSuccess: () => {
      toast.success("Itens salvos na comanda!");
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar itens."),
  });

  const printReceipt = (isConference: boolean) => {
    if (!appointment) return;
    const svcTitle = appointment.service_title || appointment.booking_services?.title || "Atendimento";
    const paperWidth: "80mm" | "58mm" =
      (posSettings as any)?.print_paper_width === "58mm" ? "58mm" : "80mm";
    const footerMsg = String((posSettings as any)?.print_footer_message || "").trim();
    const receipt = buildComandaThermalReceipt({
      kind: "salon_comanda",
      isConference,
      storeName: appointment.stores?.name || "Estabelecimento",
      storePhone: appointment.stores?.phone || undefined,
      id: appointment.id,
      code: appointment.comanda_number || undefined,
      date: appointment.scheduled_at,
      customerName: appointment.guest_name || "Cliente",
      customerDoc: customerDoc.trim() || undefined,
      professionalName: appointment.booking_resources?.name || undefined,
      hasActivePass: hasPass,
      items: [
        { title: svcTitle, qty: 1, unitPriceCents: hasPass ? 0 : baseServiceCents, itemType: "service" },
        ...extraItems.map((ex) => ({
          title: ex.title,
          qty: ex.quantity,
          unitPriceCents: ex.unit_price_cents,
          itemType: ex.item_type,
        })),
      ],
      discountCents: totals.discountCents,
      tipCents: totals.tipCents,
      totalCents: totals.netChargeCents,
      paymentMethod: isConference ? undefined : paymentMethod,
      payments:
        !isConference && isSplitMode && normalizedSplitPayments.length > 0
          ? normalizedSplitPayments.map((p) => ({
              method: p.method,
              amountCents: p.amount_cents,
            }))
          : undefined,
      notes: footerMsg || undefined,
    });
    printThermalReceipt(receipt, paperWidth);
  };

  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!appointment?.id) throw new Error("Agendamento inválido.");
      if (isSplitMode && splitValidation && !splitValidation.isValid) {
        throw new Error(splitValidation.error || "Revise a divisão de pagamento.");
      }
      return updateAppointmentStatus({
        data: {
          id: appointment.id,
          status: "completed",
          payment_method: isSplitMode && normalizedSplitPayments[0] ? normalizedSplitPayments[0].method : paymentMethod,
          payments: isSplitMode ? normalizedSplitPayments : undefined,
          customer_doc: customerDoc.trim() || null,
          discount_cents: discountCents,
          discount_reason: discountReason.trim() || null,
          override_manager_name: overrideManagerName || null,
          tip_cents: tipCents,
          extra_items: extraItems,
          professional_employee_id: selectedEmployeeId !== "auto" ? selectedEmployeeId : null,
          assistant_employee_id: assistantEmployeeId !== "none" ? assistantEmployeeId : null,
          assistant_share_pct:
            assistantEmployeeId !== "none"
              ? Math.min(50, Math.max(0, Number(assistantSharePct.replace(",", ".")) || 20))
              : null,
        },
      });
    },
    onSuccess: () => {
      playCashRegisterSound();
      if ((posSettings as any)?.print_auto_on_checkout) {
        printReceipt(false);
      }
      const fiscalAuto = (posSettings as any)?.fiscal_emission_mode === "auto_on_checkout";
      toast.success(
        fiscalAuto
          ? "Comanda fechada! Caixa, DRE, Kardex, Ledger e fila fiscal atualizados."
          : "Comanda fechada! Caixa, DRE, Kardex, Ledger e comissão atualizados.",
        {
          action: {
            label: "Imprimir",
            onClick: () => printReceipt(false),
          },
        },
      );
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-dashboard-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pdv-open-comandas-count"] });
      setExtraItems([]);
      setDiscountInput("");
      setDiscountReason("");
      setOverrideManagerName(null);
      setTipReais("");
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao fechar comanda do atendimento.");
    },
  });

  const handleConfirmCheckout = () => {
    if (needsManagerOverride) {
      setOverrideOpen(true);
      return;
    }
    checkoutMutation.mutate();
  };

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

              <Select value={selectedExtraEmployeeId} onValueChange={setSelectedExtraEmployeeId}>
                <SelectTrigger className="h-11 min-h-11 sm:w-44 text-xs focus-visible:ring-2" aria-label="Profissional ou vendedor do item">
                  <SelectValue placeholder="Comissão" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto (principal)</SelectItem>
                  {(teamMembers as any[]).map((m) => (
                    <SelectItem key={m.profile_id} value={m.profile_id}>
                      {m.full_name}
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
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="comanda-discount" className="text-xs font-semibold">
                  Desconto ({discountMode === "pct" ? "%" : "R$"})
                </Label>
                <div className="inline-flex rounded-lg border border-border overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode("brl");
                      setOverrideManagerName(null);
                    }}
                    className={cn(
                      "px-2 py-1 text-2xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      discountMode === "brl" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground",
                    )}
                  >
                    R$
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode("pct");
                      setOverrideManagerName(null);
                    }}
                    className={cn(
                      "px-2 py-1 text-2xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      discountMode === "pct" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground",
                    )}
                  >
                    %
                  </button>
                </div>
              </div>
              <Input
                id="comanda-discount"
                type="text"
                inputMode="decimal"
                placeholder={discountMode === "pct" ? "0" : "0,00"}
                value={discountInput}
                onChange={(e) => {
                  setDiscountInput(e.target.value);
                  setOverrideManagerName(null);
                }}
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

          {discountCents > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="comanda-discount-reason" className="text-xs font-semibold">
                  Motivo do Desconto
                </Label>
                {needsManagerOverride ? (
                  <Badge variant="destructive" className="text-2xs">
                    Requer PIN (acima de {maxDiscountPctWithoutPin}%)
                  </Badge>
                ) : overrideManagerName ? (
                  <Badge variant="secondary" className="text-2xs">
                    Autorizado: {overrideManagerName}
                  </Badge>
                ) : null}
              </div>
              <Input
                id="comanda-discount-reason"
                type="text"
                placeholder="Ex: Fidelidade, pacote, cortesia autorizada..."
                value={discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
            </div>
          )}

          {(posSettings as any)?.fiscal_prompt_cpf_on_checkout !== false && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="comanda-customer-doc" className="text-xs font-semibold">
                  CPF/CNPJ na Nota ou Recibo (opcional)
                </Label>
                <Badge variant="outline" className="text-2xs">
                  {(posSettings as any)?.fiscal_emission_mode === "auto_on_checkout"
                    ? "Fiscal: Automático"
                    : (posSettings as any)?.fiscal_emission_mode === "disabled"
                      ? "Não Fiscal"
                      : "Fiscal: Manual"}
                </Badge>
              </div>
              <Input
                id="comanda-customer-doc"
                type="text"
                placeholder="000.000.000-00"
                value={customerDoc}
                onChange={(e) => setCustomerDoc(e.target.value)}
                className="h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
              />
            </div>
          )}

          {/* Assistente do Serviço Principal (Rateio de Comissão) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-2 sm:col-span-2">
              <Label className="text-xs font-semibold">Assistente no serviço principal (opcional)</Label>
              <Select value={assistantEmployeeId} onValueChange={setAssistantEmployeeId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Assistente do serviço">
                  <SelectValue placeholder="Sem assistente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem assistente (100% principal)</SelectItem>
                  {(teamMembers as any[]).map((m) => (
                    <SelectItem key={m.profile_id} value={m.profile_id}>
                      {m.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {assistantEmployeeId !== "none" && (
              <div className="space-y-2">
                <Label htmlFor="comanda-assistant-pct" className="text-xs font-semibold">
                  Cota Assistente (%)
                </Label>
                <Input
                  id="comanda-assistant-pct"
                  type="text"
                  inputMode="decimal"
                  value={assistantSharePct}
                  onChange={(e) => setAssistantSharePct(e.target.value)}
                  className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
                />
              </div>
            )}
          </div>

          {/* Forma de Pagamento (Única ou Dividida / Split Bill) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-bold text-foreground">Forma de Recebimento</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleSplitMode}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-semibold focus-visible:ring-2"
              >
                {isSplitMode ? "Pagamento Único" : "Dividir Pagamento"}
              </Button>
            </div>

            {!isSplitMode ? (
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
            ) : (
              <div className="space-y-2 rounded-xl bg-muted/30 p-3">
                {splitPayments.map((sp, idx) => (
                  <div key={sp.id} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <Select
                      value={sp.method}
                      onValueChange={(v) =>
                        setSplitPayments((prev) =>
                          prev.map((row) =>
                            row.id === sp.id ? { ...row, method: v as CheckoutPaymentMethod } : row,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="h-11 min-h-11 sm:w-40 text-xs focus-visible:ring-2" aria-label={`Forma da parcela ${idx + 1}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Valor da parcela ${idx + 1}`}
                      value={sp.amountReais}
                      onChange={(e) =>
                        setSplitPayments((prev) =>
                          prev.map((row) =>
                            row.id === sp.id ? { ...row, amountReais: e.target.value } : row,
                          ),
                        )
                      }
                      className="h-11 min-h-11 flex-1 text-sm font-mono focus-visible:ring-2"
                    />
                    {splitPayments.length > 2 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remover parcela"
                        onClick={() =>
                          setSplitPayments((prev) => prev.filter((row) => row.id !== sp.id))
                        }
                        className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSplitPayments((prev) => [
                        ...prev,
                        { id: `sp_${Date.now()}`, method: "cash", amountReais: "0,00" },
                      ])
                    }
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-semibold gap-1 focus-visible:ring-2"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Parcela</span>
                  </Button>
                  {splitValidation && (
                    <span
                      className={cn(
                        "font-mono font-semibold",
                        splitValidation.isValid ? "text-primary" : "text-destructive",
                      )}
                    >
                      {splitValidation.isValid
                        ? splitValidation.changeCents > 0
                          ? `Troco: ${formatMoney(splitValidation.changeCents)}`
                          : "Soma exata"
                        : splitValidation.error}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Resumo Financeiro */}
          <div className="rounded-xl bg-muted/50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Subtotal a cobrar</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.subtotalCents)}</span>
            </div>
            {totals.travelFeeCents > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Taxa de deslocamento (In-Loco)</span>
                <span className="font-mono tabular-nums">+{formatMoney(totals.travelFeeCents)}</span>
              </div>
            )}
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

        <DialogFooter className="gap-2 sm:gap-2 flex-wrap">
          <Button
            type="button"
            variant="outline"
            onClick={() => printReceipt(true)}
            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>Conferência</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saveDraftMutation.isPending}
            onClick={() => saveDraftMutation.mutate()}
            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
          >
            <Save className="size-4" aria-hidden="true" />
            <span>{saveDraftMutation.isPending ? "Salvando..." : "Salvar Itens"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-11 min-h-11 px-4 text-xs font-semibold focus-visible:ring-2"
          >
            Fechar
          </Button>
          <Button
            type="button"
            disabled={checkoutMutation.isPending}
            onClick={handleConfirmCheckout}
            className="h-11 min-h-11 px-5 text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span>
              {checkoutMutation.isPending
                ? "Fechando..."
                : needsManagerOverride
                  ? "Autorizar & Fechar"
                  : `Confirmar Fechamento (${formatMoney(totals.netChargeCents)})`}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
      <ManagerOverrideDialog
        isOpen={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        actionType="discount"
        title="Autorizar Desconto na Comanda"
        description={`Desconto de ${discountPct.toFixed(1)}% excede o limite sem PIN (${maxDiscountPctWithoutPin}%).`}
        onSuccess={(managerName) => {
          setOverrideManagerName(managerName || "Gestor");
          setOverrideOpen(false);
          checkoutMutation.mutate();
        }}
      />
    </Dialog>
  );
}
