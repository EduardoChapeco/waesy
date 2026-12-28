import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Navigation,
  Package,
  Phone,
  Printer,
  Search,
  ShieldCheck,
  User,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChannelBadge } from "@/components/commerce/channel-badge";
import { formatMoney } from "@/lib/money";
import { formatHumanOrderId } from "@/lib/order-id";
import {
  dispatchOrderFulfillment,
  extendOrderPrepTime,
  getCustomerOrderRecurrence,
  partialCancelOrderItems,
} from "@/services/order.functions";
import { getDeliveryTrackingForOrder } from "@/services/dispatch.functions";
import { getCompanyDeliverySettings } from "@/services/company-delivery.functions";
import { listDrivers } from "@/services/shipping.functions";
import { parseReaisToCents } from "@/lib/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { NicheSemantics } from "@/lib/niches/niche-semantics";
import { cn } from "@/lib/utils";
import { useWindowSizeClass } from "@/hooks/use-mobile";

export interface OrdersSplitViewWorkbenchProps {
  orders: any[];
  semantics: NicheSemantics;
  autoAccept: boolean;
  autoAcceptPending?: boolean;
  onToggleAutoAccept: (next: boolean) => Promise<void> | void;
  autoPrint?: boolean;
  onToggleAutoPrint?: (next: boolean) => Promise<void> | void;
  storeUnits?: Array<{ id: string; label: string }>;
  selectedLocationId?: string;
  onLocationChange?: (id: string) => void;
  hasOmnichannelInbox?: boolean;
  onStatusChange: (orderId: string, nextStatus: string) => Promise<void> | void;
  onOrdersMutated?: () => void;
  onOpenShippingLabel?: (orderId: string) => void;
  onGenerateContract?: (orderId: string) => void;
}

type TopPhaseTab = "preparing" | "delivering" | "cancelled" | "after_sales";
type SubFilterPill = "all" | "new" | "preparing" | "ready";

const TIMELINE_STEPS_BY_DOMAIN: Record<string, string[]> = {
  gastronomy: [
    "Recebido",
    "Preparando",
    "Pronto",
    "Em entrega",
    "No cliente",
    "Entregue",
  ],
  tourism: [
    "Reserva criada",
    "Confirmado",
    "Emitindo",
    "Voucher pronto",
    "Em viagem",
    "Concluído",
  ],
  services: [
    "Solicitado",
    "Confirmado",
    "Em execução",
    "Revisão",
    "Finalizando",
    "Concluído",
  ],
  default: [
    "Recebido",
    "Separação",
    "Embalado",
    "Em transporte",
    "Em entrega",
    "Entregue",
  ],
};

function resolveTimelineIndex(status: string): number {
  if (status === "draft" || status === "awaiting_payment" || status === "payment_processing") return 0;
  if (status === "paid" || status === "confirmed") return 1;
  if (status === "processing" || status === "kitchen_prep") return 1;
  if (status === "ready_for_pickup") return 2;
  if (status === "shipped") return 3;
  if (status === "delivered" || status === "completed") return 5;
  return 0;
}

function getSlaRemainingMinutes(order: any): { remaining: number; targetTimeStr: string } {
  const createdMs = new Date(order.created_at).getTime();
  const slaMins = Number(order.prep_time_sla_minutes || 25);
  const targetMs = createdMs + slaMins * 60000;
  const remaining = Math.round((targetMs - Date.now()) / 60000);
  const targetTimeStr = new Date(targetMs).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return { remaining, targetTimeStr };
}

export function OrdersSplitViewWorkbench({
  orders,
  semantics,
  autoAccept,
  autoAcceptPending = false,
  onToggleAutoAccept,
  autoPrint = false,
  onToggleAutoPrint,
  storeUnits = [],
  selectedLocationId = "all",
  onLocationChange,
  hasOmnichannelInbox = true,
  onStatusChange,
  onOrdersMutated,
  onOpenShippingLabel,
  onGenerateContract,
}: OrdersSplitViewWorkbenchProps) {
  const { isCompact: isMobile } = useWindowSizeClass();
  const [phaseTab, setPhaseTab] = useState<TopPhaseTab>("preparing");
  const [subPill, setSubPill] = useState<SubFilterPill>("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    () => orders[0]?.id || null,
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Modal Cancelar apenas o que está em falta
  const [partialCancelOpen, setPartialCancelOpen] = useState(false);
  const [selectedMissingIds, setSelectedMissingIds] = useState<string[]>([]);
  const [pauseMissingProducts, setPauseMissingProducts] = useState(true);
  const [partialCancelReason, setPartialCancelReason] = useState("Item em falta no estoque");

  // Modal Despacho Unificado (Waesy Go / Frota Própria / Retirada + PIN + Magic Link + Taxa por Bairro)
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchMode, setDispatchMode] = useState<"waesy_go" | "own_fleet" | "customer_pickup">("waesy_go");
  const [dispatchDriverId, setDispatchDriverId] = useState<string>("manual");
  const [dispatchDriverName, setDispatchDriverName] = useState("");
  const [dispatchCourierPhone, setDispatchCourierPhone] = useState("");
  const [dispatchFeeReais, setDispatchFeeReais] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");

  const timelineSteps = useMemo(() => {
    if (semantics.nicheId === "gastronomy") return TIMELINE_STEPS_BY_DOMAIN.gastronomy;
    if (semantics.nicheId === "tourism") return TIMELINE_STEPS_BY_DOMAIN.tourism;
    if (semantics.nicheId === "services") return TIMELINE_STEPS_BY_DOMAIN.services;
    return TIMELINE_STEPS_BY_DOMAIN.default;
  }, [semantics.nicheId]);

  const counts = useMemo(() => {
    let preparing = 0;
    let delivering = 0;
    let cancelled = 0;
    let afterSales = 0;
    for (const o of orders) {
      if (["cancelled", "payment_failed", "refunded"].includes(o.status)) cancelled++;
      else if (["return_requested", "returned"].includes(o.status)) afterSales++;
      else if (["shipped", "delivered", "completed"].includes(o.status)) delivering++;
      else preparing++;
    }
    return { preparing, delivering, cancelled, afterSales };
  }, [orders]);

  const queueOrders = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (phaseTab === "cancelled" && !["cancelled", "payment_failed", "refunded"].includes(o.status)) {
        return false;
      }
      if (phaseTab === "after_sales" && !["return_requested", "returned"].includes(o.status)) {
        return false;
      }
      if (phaseTab === "delivering" && !["shipped", "delivered", "completed"].includes(o.status)) {
        return false;
      }
      if (
        phaseTab === "preparing" &&
        ["shipped", "delivered", "completed", "cancelled", "payment_failed", "refunded", "return_requested", "returned"].includes(o.status)
      ) {
        return false;
      }

      if (phaseTab === "preparing") {
        if (subPill === "new" && !["draft", "awaiting_payment", "payment_processing", "paid"].includes(o.status)) {
          return false;
        }
        if (subPill === "preparing" && !["processing", "kitchen_prep"].includes(o.status)) {
          return false;
        }
        if (subPill === "ready" && o.status !== "ready_for_pickup") {
          return false;
        }
      }

      if (q) {
        const hay = `${o.order_number || ""} ${o.public_token || ""} ${o.id || ""} ${o.customer_snapshot?.name || ""} ${o.customer_snapshot?.phone || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, phaseTab, subPill, queueSearch]);

  const activeOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = queueOrders.find((o) => o.id === selectedOrderId) || orders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return queueOrders[0] || null;
  }, [selectedOrderId, queueOrders, orders]);

  // Recorrência real do cliente ("Pedido N vez(es)")
  const { data: customerRecurrence } = useQuery({
    queryKey: [
      "order-customer-recurrence",
      activeOrder?.customer_id || activeOrder?.customer_snapshot?.email || activeOrder?.customer_snapshot?.phone || "none",
    ],
    queryFn: () =>
      getCustomerOrderRecurrence({
        data: {
          customerId: activeOrder?.customer_id || null,
          customerEmail: activeOrder?.customer_snapshot?.email || null,
          customerPhone: activeOrder?.customer_snapshot?.phone || null,
        },
      }),
    enabled: Boolean(activeOrder),
    staleTime: 60_000,
  });

  const extendPrepMutation = useMutation({
    mutationFn: (extraMinutes: number) =>
      extendOrderPrepTime({
        data: {
          orderId: activeOrder.id,
          extraMinutes,
        },
      }),
    onSuccess: (res) => {
      toast.success(`SLA estendido! Novo prazo de preparo: ${res.prepTimeSlaMinutes} min.`);
      onOrdersMutated?.();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao estender prazo."),
  });

  const partialCancelMutation = useMutation({
    mutationFn: () =>
      partialCancelOrderItems({
        data: {
          orderId: activeOrder.id,
          orderItemIds: selectedMissingIds,
          reason: partialCancelReason,
          pauseOutOfStockProducts: pauseMissingProducts,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.pausedProductsCount > 0
          ? `Itens removidos e ${res.pausedProductsCount} produto(s) pausado(s) no catálogo.`
          : "Itens em falta removidos do pedido com sucesso.",
      );
      setPartialCancelOpen(false);
      setSelectedMissingIds([]);
      onOrdersMutated?.();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao remover itens em falta."),
  });

  // Telemetria GPS, PIN e Magic Link da entrega ativa (Superconjunto dispatch.functions.ts)
  const { data: deliveryTracking, refetch: refetchTracking } = useQuery({
    queryKey: ["order-delivery-tracking", activeOrder?.id || "none"],
    queryFn: () => getDeliveryTrackingForOrder({ data: { orderId: activeOrder.id } }),
    enabled: Boolean(activeOrder?.id),
    staleTime: 15_000,
  });

  // Taxas por bairro e regras de entrega própria (company-delivery.functions.ts)
  const { data: deliverySettingsRes } = useQuery({
    queryKey: ["company-delivery-settings-orders"],
    queryFn: () => getCompanyDeliverySettings({ data: {} }),
    staleTime: 120_000,
  });

  // Entregadores cadastrados da loja (shipping.functions.ts -> delivery_drivers)
  const { data: registeredDrivers = [] } = useQuery({
    queryKey: ["workspace-orders-registered-drivers"],
    queryFn: () => listDrivers().catch(() => []),
    enabled: dispatchOpen,
    staleTime: 120_000,
  });

  const dispatchMutation = useMutation({
    mutationFn: () =>
      dispatchOrderFulfillment({
        data: {
          orderId: activeOrder.id,
          mode: dispatchMode,
          driverId:
            dispatchMode !== "customer_pickup" && dispatchDriverId !== "manual"
              ? dispatchDriverId
              : null,
          driverName: dispatchMode === "customer_pickup" ? null : dispatchDriverName.trim() || null,
          courierPhone: dispatchMode === "customer_pickup" ? null : dispatchCourierPhone.trim() || null,
          deliveryFeeCents:
            dispatchMode !== "customer_pickup" && dispatchFeeReais.trim() !== ""
              ? parseReaisToCents(dispatchFeeReais)
              : null,
          neighborhood: activeOrder?.shipping_address?.neighborhood || null,
          notes: dispatchNotes.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.mode === "customer_pickup"
          ? "Pedido liberado para retirada no local."
          : res.pinCode
            ? `Despachado com sucesso! PIN de entrega: ${res.pinCode}`
            : "Pedido despachado com sucesso.",
      );
      setDispatchOpen(false);
      setDispatchDriverId("manual");
      setDispatchDriverName("");
      setDispatchCourierPhone("");
      setDispatchFeeReais("");
      setDispatchNotes("");
      refetchTracking();
      onOrdersMutated?.();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao despachar pedido."),
  });

  const getPrimaryNextAction = (order: any): { label: string; nextStatus: string } | null => {
    if (["draft", "awaiting_payment", "payment_processing", "paid", "confirmed"].includes(order.status)) {
      return {
        label: semantics.nicheId === "gastronomy" ? "Iniciar Preparo" : "Iniciar Operação",
        nextStatus: "processing",
      };
    }
    if (order.status === "processing" || order.status === "kitchen_prep") {
      return {
        label: semantics.nicheId === "gastronomy" ? "Pedido Preparado" : "Marcar Pronto",
        nextStatus: "ready_for_pickup",
      };
    }
    if (order.status === "ready_for_pickup") {
      return {
        label: order.shipping_method === "pickup" ? "Entregar no Balcão" : "Saiu para Entrega",
        nextStatus: order.shipping_method === "pickup" ? "delivered" : "shipped",
      };
    }
    if (order.status === "shipped") {
      return {
        label: "Confirmar Entrega",
        nextStatus: "delivered",
      };
    }
    return null;
  };

  const renderOrderDetailContent = (order: any) => {
    const items = Array.isArray(order.order_items) && order.order_items.length > 0
      ? order.order_items
      : Array.isArray(order.items_snapshot)
        ? order.items_snapshot
        : [];
    const sla = getSlaRemainingMinutes(order);
    const stepIndex = resolveTimelineIndex(order.status);
    const primaryAction = getPrimaryNextAction(order);
    const phoneDigits = String(order.customer_snapshot?.phone || "").replace(/\D/g, "");
    const addressObj = order.shipping_address;
    const addressLine =
      typeof addressObj === "string"
        ? addressObj
        : addressObj
          ? [addressObj.street, addressObj.number, addressObj.complement, addressObj.neighborhood, addressObj.city]
              .filter(Boolean)
              .join(", ")
          : null;

    return (
      <div className="flex flex-col h-full min-h-0">
        {/* Cabeçalho do Pedido */}
        <div className="p-4 sm:p-5 border-b border-border/50 flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold font-mono tabular-nums text-foreground">
                {order.order_number || formatHumanOrderId(order.public_token || order.id)}
              </h2>
              <ChannelBadge source={order.channel_origin || order.origin_channel || "app"} />
              <Badge variant="outline" className="text-xs">
                {order.shipping_method === "pickup" ? "Retirada" : "Entrega"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground font-mono tabular-nums">
              Recebido às{" "}
              {new Date(order.created_at).toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              • Prazo estimado: {sla.targetTimeStr}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="icon"
              aria-label="Imprimir recibo"
              className="h-11 w-11 sm:h-9 sm:w-9 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link
                to="/workspace/pedidos/$id/recibo"
                params={{ id: order.id }}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer className="size-4" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
                <span>Ficha Completa</span>
                <ExternalLink className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Corpo (scroll único global no desktop; scroll interno apenas no Sheet mobile) */}
        <div className="flex-1 p-4 sm:p-5 space-y-5">
          {/* Card Cliente + Recorrência + Entregador */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-muted/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="size-8 rounded-full bg-card flex items-center justify-center shrink-0">
                    <User className="size-4 text-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">
                      {order.customer_snapshot?.name || "Cliente"}
                    </p>
                    <Badge variant="secondary" className="text-2xs mt-1">
                      Pedido {customerRecurrence?.totalOrders ?? 1} vez(es)
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {hasOmnichannelInbox ? (
                    <Button
                      asChild
                      size="icon"
                      variant="ghost"
                      aria-label="Abrir conversa no atendimento Waesy"
                      title="Abrir conversa no atendimento interno Waesy"
                      className="size-11 min-h-11 min-w-11 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Link
                        to="/workspace/atendimento/chat"
                        search={{
                          phone: phoneDigits || undefined,
                          orderId: order.id,
                        } as any}
                      >
                        <MessageCircle className="size-4 text-primary" />
                      </Link>
                    </Button>
                  ) : null}
                  {phoneDigits && (
                    <>
                      {!hasOmnichannelInbox && (
                        <Button
                          asChild
                          size="icon"
                          variant="ghost"
                          aria-label="WhatsApp externo do cliente"
                          className="size-11 min-h-11 min-w-11 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <a
                            href={`https://wa.me/55${phoneDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="size-4 text-success-strong" />
                          </a>
                        </Button>
                      )}
                      <Button
                        asChild
                        size="icon"
                        variant="ghost"
                        aria-label="Ligar para o cliente"
                        className="size-11 min-h-11 min-w-11 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <a href={`tel:+55${phoneDigits}`}>
                          <Phone className="size-4 text-foreground" />
                        </a>
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {addressLine && (
                <p className="text-2xs text-muted-foreground flex items-start gap-1">
                  <MapPin className="size-3 shrink-0 mt-1" />
                  <span className="break-words">{addressLine}</span>
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-muted/40 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="size-8 rounded-full bg-card flex items-center justify-center shrink-0">
                    <Bike className="size-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground">
                      {order.shipping_method === "pickup" ? "Retirada no Local" : "Despacho & Entrega"}
                    </p>
                    <p className="text-2xs text-muted-foreground truncate">
                      {(deliveryTracking as any)?.courier_name || order.custom_fields?.driver_name
                        ? `Entregador: ${(deliveryTracking as any)?.courier_name || order.custom_fields?.driver_name}`
                        : order.custom_fields?.dispatch_mode === "waesy_go"
                          ? "Despachado via Waesy Go"
                          : order.status === "shipped"
                            ? "Em rota de entrega"
                            : order.status === "delivered"
                              ? "Entrega concluída"
                              : "Aguardando atribuição / despacho"}
                    </p>
                  </div>
                </div>
                {!["delivered", "completed", "cancelled"].includes(order.status) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDispatchMode(order.shipping_method === "pickup" ? "customer_pickup" : "waesy_go");
                      setDispatchOpen(true);
                    }}
                    className="h-11 min-h-11 sm:h-9 px-3 rounded-lg text-2xs font-semibold shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Despachar
                  </Button>
                )}
              </div>
              {((deliveryTracking as any)?.pin_code || order.custom_fields?.delivery_pin || (deliveryTracking as any)?.magic_token || order.custom_fields?.delivery_token) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
                  <div className="flex flex-wrap items-center gap-2">
                    {((deliveryTracking as any)?.pin_code || order.custom_fields?.delivery_pin) && (
                      <Badge variant="secondary" className="text-2xs font-mono gap-1">
                        <ShieldCheck className="size-3 text-primary" />
                        PIN {(deliveryTracking as any)?.pin_code || order.custom_fields?.delivery_pin}
                      </Badge>
                    )}
                    {(deliveryTracking as any)?.current_lat != null && (
                      <Badge variant="outline" className="text-2xs gap-1">
                        <Navigation className="size-3 text-success-strong" />
                        GPS ao vivo
                      </Badge>
                    )}
                  </div>
                  {((deliveryTracking as any)?.magic_token || order.custom_fields?.delivery_token) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const tk = (deliveryTracking as any)?.magic_token || order.custom_fields?.delivery_token;
                        const url = `${window.location.origin}/entrega/${tk}`;
                        navigator.clipboard?.writeText(url).catch(() => {});
                        toast.success("Link mágico do entregador copiado!");
                      }}
                      className="h-11 min-h-11 sm:h-9 px-2 text-2xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Copy className="size-3" />
                      <span>Copiar Link Entregador</span>
                    </Button>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between text-2xs text-muted-foreground pt-1 border-t border-border/40">
                <span>Total do pedido</span>
                <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                  {formatMoney(order.total_cents || 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Timeline Horizontal de 6 Etapas + Estender Tempo */}
          <div className="p-4 rounded-xl bg-muted/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-muted-foreground" />
                <span className="text-xs font-bold text-foreground">
                  {sla.remaining >= 0
                    ? `Pronto em ${sla.remaining} min (até ${sla.targetTimeStr})`
                    : `Atrasado ${Math.abs(sla.remaining)} min`}
                </span>
              </div>
              {!["delivered", "completed", "cancelled"].includes(order.status) && (
                <div className="flex items-center gap-1">
                  {[10, 15, 20].map((mins) => (
                    <Button
                      key={mins}
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={extendPrepMutation.isPending}
                      onClick={() => extendPrepMutation.mutate(mins)}
                      className="h-11 min-h-11 px-3 text-2xs font-semibold text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      +{mins}m
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1">
              {timelineSteps.map((stepLabel, idx) => {
                const done = idx <= stepIndex && order.status !== "cancelled";
                const current = idx === stepIndex && order.status !== "cancelled";
                return (
                  <div key={stepLabel} className="space-y-1 text-center">
                    <div
                      className={cn(
                        "h-2 rounded-full transition-colors motion-reduce:transition-none",
                        done ? "bg-primary" : "bg-muted",
                      )}
                    />
                    <span
                      className={cn(
                        "text-2xs block leading-tight",
                        current
                          ? "font-bold text-foreground"
                          : done
                            ? "font-medium text-muted-foreground"
                            : "text-muted-foreground/60",
                      )}
                    >
                      {stepLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Observações em Destaque */}
          {order.notes && (
            <div className="p-3 rounded-xl bg-success/10 border border-success/30 space-y-1">
              <p className="text-xs font-bold text-success-strong">Observações do cliente</p>
              <p className="text-xs text-foreground break-words">{order.notes}</p>
            </div>
          )}

          {/* Itens, Modificadores & Cancelamento Parcial de Item em Falta */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Itens e modificadores ({items.length})
              </h3>
              {!["delivered", "completed", "cancelled"].includes(order.status) &&
                Array.isArray(order.order_items) &&
                order.order_items.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedMissingIds([]);
                      setPartialCancelOpen(true);
                    }}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AlertTriangle className="size-3.5 text-warning-strong" />
                    <span>Cancelar item em falta</span>
                  </Button>
                )}
            </div>

            <div className="divide-y divide-border/40 rounded-xl bg-muted/30 overflow-hidden">
              {items.map((item: any, idx: number) => {
                const options = Array.isArray(item.selected_options) ? item.selected_options : [];
                return (
                  <div key={item.id || idx} className="p-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-foreground break-words">
                        <span className="font-mono mr-2">{item.qty || 1}x</span>
                        {item.product_title || item.title || item.product_name || "Item"}
                      </p>
                      {options.length > 0 && (
                        <div className="pl-5 space-y-1">
                          {options.map((opt: any, oIdx: number) => (
                            <p key={oIdx} className="text-2xs text-muted-foreground">
                              + {opt.label || opt.name || String(opt)}
                              {opt.price_cents ? ` (${formatMoney(opt.price_cents)})` : ""}
                            </p>
                          ))}
                        </div>
                      )}
                      {item.notes && (
                        <p className="pl-5 text-2xs text-warning-strong font-medium">
                          Obs: {item.notes}
                        </p>
                      )}
                    </div>
                    <span className="text-xs font-bold font-mono tabular-nums text-foreground shrink-0">
                      {formatMoney(item.total_cents ?? (item.unit_price_cents || 0) * (item.qty || 1))}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rodapé Fixo de Ações (1 CTA Primário + Menu Mais Opções) */}
        <div className="p-4 border-t border-border/50 bg-card flex items-center justify-between gap-3 shrink-0 pb-safe">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="size-4" />
                <span>Mais opções</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52 rounded-xl">
              {onOpenShippingLabel && (
                <DropdownMenuItem
                  onClick={() => onOpenShippingLabel(order.id)}
                  className="min-h-11 text-xs cursor-pointer"
                >
                  <Package className="size-3.5 mr-2" />
                  Etiqueta de Envio
                </DropdownMenuItem>
              )}
              {onGenerateContract && (
                <DropdownMenuItem
                  onClick={() => onGenerateContract(order.id)}
                  className="min-h-11 text-xs cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5 mr-2" />
                  Gerar Contrato
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {!["cancelled", "delivered", "completed"].includes(order.status) && (
                <DropdownMenuItem
                  onClick={() => onStatusChange(order.id, "cancelled")}
                  className="min-h-11 text-xs text-destructive focus:text-destructive cursor-pointer"
                >
                  <XCircle className="size-3.5 mr-2" />
                  Cancelar Pedido Completo
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {primaryAction && (
            <Button
              type="button"
              onClick={() => onStatusChange(order.id, primaryAction.nextStatus)}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              {primaryAction.label}
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl bg-card border border-border/60 overflow-hidden flex flex-col">
      {/* Barra Superior de Fases (1 linha única sem quebra) + Controles & Busca */}
      <div className="p-3 sm:p-4 border-b border-border/50 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="waesy-tab-strip flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          {[
            { id: "preparing" as TopPhaseTab, label: "Preparando", count: counts.preparing },
            { id: "delivering" as TopPhaseTab, label: "Entregando", count: counts.delivering },
            { id: "cancelled" as TopPhaseTab, label: "Cancelamentos", count: counts.cancelled },
            { id: "after_sales" as TopPhaseTab, label: "Pós-vendas", count: counts.afterSales },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPhaseTab(tab.id)}
              className={cn(
                "h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                phaseTab === tab.id
                  ? "bg-muted text-foreground border border-border/70"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
              )}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          {storeUnits.length > 1 && onLocationChange && (
            <Select value={selectedLocationId} onValueChange={onLocationChange}>
              <SelectTrigger className="h-11 sm:h-9 w-44 rounded-lg text-xs">
                <SelectValue placeholder="Todas as unidades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as unidades</SelectItem>
                {storeUnits.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0">
            <Switch
              checked={autoAccept}
              disabled={autoAcceptPending}
              onCheckedChange={(checked) => void onToggleAutoAccept(checked)}
            />
            <span>Aceitar auto</span>
          </label>
          {onToggleAutoPrint && (
            <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0">
              <Switch
                checked={autoPrint}
                disabled={autoAcceptPending}
                onCheckedChange={(checked) => void onToggleAutoPrint(checked)}
              />
              <span>Auto-imprimir</span>
            </label>
          )}
          <div className="relative w-full sm:w-56 shrink-0">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Nº pedido ou nome..."
              className="h-11 sm:h-9 pl-9 rounded-lg text-xs"
            />
          </div>
        </div>
      </div>

      {/* Sub-pills quando em Preparando (neutras — sem roubar bg-primary do CTA) */}
      {phaseTab === "preparing" && (
        <div className="waesy-tab-strip px-4 py-2 border-b border-border/40 flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar bg-muted/20">
          {[
            { id: "all" as SubFilterPill, label: "Tudo" },
            { id: "new" as SubFilterPill, label: "Novos" },
            { id: "preparing" as SubFilterPill, label: "Preparando" },
            { id: "ready" as SubFilterPill, label: "Pronto" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSubPill(p.id)}
              className={cn(
                "h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                subPill === p.id
                  ? "bg-card text-foreground border-border"
                  : "bg-transparent text-muted-foreground border-transparent hover:text-foreground hover:bg-muted/60",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {/* Split-View Master-Detail (scroll único global da página — sem scrollbox aninhado) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-64">
        {/* Coluna Esquerda: Fila */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-border/50 divide-y divide-border/40">
          {queueOrders.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <Clock className="size-6 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-semibold text-muted-foreground">
                Nenhum pedido nesta fila
              </p>
            </div>
          ) : (
            queueOrders.map((o) => {
              const isSelected = activeOrder?.id === o.id;
              const sla = getSlaRemainingMinutes(o);
              const nextAct = getPrimaryNextAction(o);

              return (
                <div
                  key={o.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedOrderId(o.id);
                    if (isMobile) setMobileDetailOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedOrderId(o.id);
                      if (isMobile) setMobileDetailOpen(true);
                    }
                  }}
                  className={cn(
                    "p-4 space-y-2 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isSelected ? "bg-primary/10" : "hover:bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                      {o.order_number || formatHumanOrderId(o.public_token || o.id)}
                    </span>
                    <span className="text-xs font-bold font-mono tabular-nums text-foreground">
                      {formatMoney(o.total_cents || 0)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-foreground truncate">
                    {o.customer_snapshot?.name || "Cliente"}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground">
                    <span className={sla.remaining < 0 ? "text-destructive font-semibold" : ""}>
                      {sla.remaining >= 0
                        ? `Pronto até ${sla.targetTimeStr}`
                        : `Atrasado ${Math.abs(sla.remaining)}m`}
                    </span>
                    <ChannelBadge source={o.channel_origin || o.origin_channel || "app"} />
                  </div>
                  {nextAct && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatusChange(o.id, nextAct.nextStatus);
                      }}
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {nextAct.label}
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Coluna Direita (Desktop): Detalhes */}
        <div className="hidden lg:flex lg:col-span-8 flex-col min-w-0">
          {activeOrder ? (
            renderOrderDetailContent(activeOrder)
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center gap-2 text-muted-foreground">
              <Package className="size-8 opacity-40" />
              <p className="text-xs font-semibold">Selecione um pedido na fila à esquerda</p>
            </div>
          )}
        </div>
      </div>

      {/* Sheet Mobile (<840px) */}
      <Sheet open={isMobile && mobileDetailOpen && Boolean(activeOrder)} onOpenChange={setMobileDetailOpen}>
        <SheetContent side="bottom" className="h-screen-dvh p-0 flex flex-col pt-safe-modal">
          <SheetHeader className="sr-only">
            <SheetTitle>Detalhes do pedido</SheetTitle>
          </SheetHeader>
          {activeOrder && renderOrderDetailContent(activeOrder)}
        </SheetContent>
      </Sheet>

      {/* Modal Cancelar Apenas Itens em Falta */}
      <Dialog open={partialCancelOpen} onOpenChange={setPartialCancelOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Cancelar apenas itens em falta
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(activeOrder?.order_items || []).map((item: any) => {
                const checked = selectedMissingIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-muted/40 cursor-pointer min-h-11"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(c) =>
                          setSelectedMissingIds((prev) =>
                            c ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                          )
                        }
                      />
                      <span className="text-xs font-semibold text-foreground truncate">
                        {item.qty || 1}x {item.product_title}
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground shrink-0">
                      {formatMoney(item.total_cents || 0)}
                    </span>
                  </label>
                );
              })}
            </div>

            <Input
              value={partialCancelReason}
              onChange={(e) => setPartialCancelReason(e.target.value)}
              placeholder="Motivo para notificar o cliente"
              className="h-11 rounded-xl text-xs"
            />

            <label className="flex items-center gap-3 cursor-pointer min-h-11">
              <Checkbox
                checked={pauseMissingProducts}
                onCheckedChange={(c) => setPauseMissingProducts(Boolean(c))}
              />
              <span className="text-xs text-foreground">
                Pausar automaticamente estes itens no catálogo / cardápio
              </span>
            </label>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPartialCancelOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={partialCancelMutation.isPending || selectedMissingIds.length === 0}
              onClick={() => partialCancelMutation.mutate()}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {partialCancelMutation.isPending
                ? "Removendo..."
                : `Remover ${selectedMissingIds.length} item(ns)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Despacho Unificado */}
      <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Despachar Pedido</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2">
              {[
                {
                  id: "waesy_go" as const,
                  title: "Waesy Go",
                  desc: "Aciona logística parceira Waesy (taxa fixa R$ 0,99).",
                },
                {
                  id: "own_fleet" as const,
                  title: "Frota Própria",
                  desc: "Atribui entregador da própria loja e marca em rota.",
                },
                {
                  id: "customer_pickup" as const,
                  title: "Retirada no Balcão",
                  desc: "Libera o pedido como pronto para retirada pelo cliente.",
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDispatchMode(opt.id)}
                  className={cn(
                    "p-3 rounded-xl border text-left transition-colors min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    dispatchMode === opt.id
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-card hover:bg-muted/40",
                  )}
                >
                  <p className="text-xs font-bold text-foreground">{opt.title}</p>
                  <p className="text-2xs text-muted-foreground">{opt.desc}</p>
                </button>
              ))}
            </div>

            {dispatchMode !== "customer_pickup" && (
              <div className="space-y-3">
                {(registeredDrivers as any[]).length > 0 && (
                  <Select
                    value={dispatchDriverId}
                    onValueChange={(val) => {
                      setDispatchDriverId(val);
                      const drv = (registeredDrivers as any[]).find((d) => d.id === val);
                      if (drv) {
                        setDispatchDriverName(drv.name || "");
                        if (drv.phone) setDispatchCourierPhone(drv.phone);
                      }
                    }}
                  >
                    <SelectTrigger className="h-11 rounded-xl text-xs">
                      <SelectValue placeholder="Selecionar entregador cadastrado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Informar entregador manualmente</SelectItem>
                      {(registeredDrivers as any[]).map((drv) => (
                        <SelectItem key={drv.id} value={drv.id}>
                          {drv.name} {drv.vehicle_type ? `(${drv.vehicle_type})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    value={dispatchDriverName}
                    onChange={(e) => setDispatchDriverName(e.target.value)}
                    placeholder="Nome do entregador (opcional)"
                    className="h-11 rounded-xl text-xs"
                  />
                  <Input
                    value={dispatchCourierPhone}
                    onChange={(e) => setDispatchCourierPhone(e.target.value)}
                    placeholder="WhatsApp do entregador"
                    className="h-11 rounded-xl text-xs"
                  />
                </div>
                <Input
                  value={dispatchFeeReais}
                  onChange={(e) => setDispatchFeeReais(e.target.value)}
                  placeholder={`Taxa de entrega R$ (padrão ${formatMoney((deliverySettingsRes as any)?.settings?.fixed_delivery_fee_cents || activeOrder?.shipping_cents || 0)})`}
                  className="h-11 rounded-xl text-xs font-mono"
                />
                <p className="text-2xs text-muted-foreground">
                  Gera automaticamente Link Mágico com rastreamento GPS, comprovação fotográfica e PIN de 4 dígitos para validação na entrega.
                </p>
              </div>
            )}

            <Input
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              placeholder="Observação de expedição (opcional)"
              className="h-11 rounded-xl text-xs"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDispatchOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={dispatchMutation.isPending}
              onClick={() => dispatchMutation.mutate()}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {dispatchMutation.isPending ? "Despachando..." : "Confirmar Despacho"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
