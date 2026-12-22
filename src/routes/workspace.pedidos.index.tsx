import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { ShoppingBag, Search, MoreVertical, Eye, CheckCircle2, Truck, PackageCheck, XCircle, ReceiptText, Clock, Filter, Volume2, VolumeX, Printer, LayoutGrid, List, ChefHat, ArrowRight, Plane, Compass, FileText, Layers, Users, Calendar, MessageCircle, Store, Ticket, BadgeAlert, ArrowUpRight, SlidersHorizontal, X, BarChart3 } from 'lucide-react';

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { FullViewportKanban } from "@/components/workspace/kanban/full-viewport-kanban";
import { formatHumanOrderId } from "@/lib/order-id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ChannelBadge } from "@/components/commerce/channel-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState } from "@/components/state/states";
import { FilterBottomSheet, FilterTriggerButton } from "@/components/workspace/filter-bottom-sheet";
import { StatTile, SegmentedControl } from "@/design-system/components";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { listOrders, getOrderById, updateOrderStatus } from "@/services/order.functions";
import { listStoreUnitsOverviewFn, setStoreUnitAutoAcceptFn } from "@/services/multi-store.functions";
import { normalizeStoreUnitsList } from "@/lib/multi-store-units";
import { getBrowserClient } from "@/lib/supabase";
import { playNewOrderAlert } from "@/lib/audio-chimes";
import { approvePayment } from "@/services/payment.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getNicheSemantics, isFoodDeliveryNiche, isPhysicalLogisticsNiche, isServicesLikeNiche } from "@/lib/niches/niche-semantics";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/datetime";
import { ShippingLabelModal } from "@/components/commerce/shipping-label-modal";
import { generateContractFromOrder } from "@/services/contracts.functions";
import { KDSPage } from "@/components/workspace/orders/kds-order-manager";
import { OrdersSplitViewWorkbench } from "@/components/workspace/orders/OrdersSplitViewWorkbench";
import { Kanban, Columns2 } from "lucide-react";

export const Route = createFileRoute("/workspace/pedidos/")({
 staleTime: 60_000,
 gcTime: 300_000,
 head: () => ({ meta: [{ title: "Pedidos | Workspace Waesy" }] }),
 loader: async ({ context }) => {
   try {
 let loadError: string | null = null;
 const [orders, store, storeUnitsRaw] = await Promise.all([
 listOrders().catch((err: any) => {
   loadError = err?.message || "Falha ao carregar lista de pedidos.";
   return [];
 }),
 ensureWorkspaceStoreSettings((context as any)?.queryClient),
 listStoreUnitsOverviewFn().catch(() => ({ units: [] })),
 ]);
 const storeUnits = normalizeStoreUnitsList(storeUnitsRaw);
 return { orders: Array.isArray(orders) ? orders : [], store, storeUnits, loadError };
   } catch (err: any) {
     console.error("[loader:workspace.pedidos.index] Unhandled loader error:", err);
     return { orders: [], store: null, storeUnits: [], loadError: err?.message || "Erro ao carregar pedidos." };
   }
 },
 component: AdminOrdersPage,
});

type ViewMode = "split_live" | "dashboard" | "emissions" | "picking" | "service_flow" | "table" | "kanban";

function getStatusLabel(status: string, semantics?: any) {
 const isGastro = semantics?.nicheId === "gastronomy";
 const isTourism = semantics?.nicheId === "tourism";
 const isServices = semantics?.nicheId === "services";
 const isRealEstate = semantics?.nicheId === "real_estate";
 const isLegal = semantics?.nicheId === "legal";

 const map: Record<
 string,
 {
 label: string;
 variant: "default" | "secondary" | "destructive" | "outline" | "info" | "success" | "warning";
 }
 > = {
 draft: { label: "Rascunho", variant: "secondary" },
 awaiting_payment: { label: isRealEstate ? "Proposta em Análise" : isLegal ? "Honorários Pendentes" : isTourism ? "Aguardando Pagamento" : "Aguardando Pagto", variant: "warning" },
 payment_processing: { label: "Processando Pagto", variant: "info" },
 paid: { label: isRealEstate ? "Sinal / Reserva Paga" : isLegal ? "Honorários Pagos" : isTourism ? "Confirmado / Pago" : "Pago", variant: "success" },
 processing: {
 label: isGastro ? "Em Preparo" : isTourism ? "Em Emissão de Vouchers" : isServices ? "Em Execução" : "Em Separação",
 variant: "secondary",
 },
 ready_for_pickup: {
 label: isGastro ? "Pronto p/ Retirada" : isTourism ? "Voucher Pronto / Embarque" : isServices ? "Concluído" : "Pronto p/ Retirada",
 variant: "success",
 },
 shipped: {
 label: isGastro ? "Em Entrega" : isTourism ? "Viagem em Andamento" : isServices ? "Em Atendimento" : "Em Transporte",
 variant: "info",
 },
 delivered: {
 label: isTourism ? "Viagem Concluída" : isServices ? "Finalizado" : "Entregue",
 variant: "success",
 },
 cancelled: { label: "Cancelado", variant: "destructive" },
 };
 return map[status] || { label: status, variant: "outline" };
}

function AdminOrdersPage() {
  const { isCompact: isMobile } = useWindowSizeClass();
  const loaderData = (Route.useLoaderData() as any) || {};
  const initialOrders = useMemo(
    () => (Array.isArray(loaderData.orders) ? loaderData.orders : []),
    [loaderData.orders],
  );
  const store = loaderData.store ?? null;
  const storeUnits = useMemo(
    () => normalizeStoreUnitsList(loaderData.storeUnits),
    [loaderData.storeUnits],
  );
  const loadError = loaderData.loadError ?? null;
  const semantics = useMemo(() => getNicheSemantics(store), [store]);
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>(initialOrders);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusTab, setStatusTab] = useState<string>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [isChannelSheetOpen, setIsChannelSheetOpen] = useState(false);
  const [autoAcceptPending, setAutoAcceptPending] = useState(false);

  const activeUnitRecord = useMemo(() => {
    if (locationFilter !== "all") {
      return (storeUnits as any[]).find((u) => u.id === locationFilter) || null;
    }
    return (storeUnits as any[]).find((u) => u.is_primary) || (storeUnits as any[])[0] || null;
  }, [storeUnits, locationFilter]);

  const [autoAccept, setAutoAccept] = useState<boolean>(() =>
    Boolean(activeUnitRecord?.auto_accept_orders ?? (store as any)?.settings?.auto_accept_orders),
  );
  const [autoPrint, setAutoPrint] = useState<boolean>(() =>
    Boolean(activeUnitRecord?.auto_print_orders ?? (store as any)?.settings?.auto_print_orders),
  );

  useEffect(() => {
    setOrders(initialOrders);
  }, [initialOrders]);

  useEffect(() => {
    setAutoAccept(
      Boolean(activeUnitRecord?.auto_accept_orders ?? (store as any)?.settings?.auto_accept_orders),
    );
    setAutoPrint(
      Boolean(activeUnitRecord?.auto_print_orders ?? (store as any)?.settings?.auto_print_orders),
    );
  }, [
    activeUnitRecord?.id,
    activeUnitRecord?.auto_accept_orders,
    activeUnitRecord?.auto_print_orders,
    (store as any)?.settings?.auto_accept_orders,
    (store as any)?.settings?.auto_print_orders,
  ]);

  const handleToggleAutoAccept = async (next: boolean) => {
    setAutoAccept(next);
    setAutoAcceptPending(true);
    try {
      await setStoreUnitAutoAcceptFn({
        data: {
          locationId: locationFilter !== "all" ? locationFilter : null,
          autoAcceptOrders: next,
          autoPrintOrders: autoPrint,
        },
      });
      toast.success(next ? "Aceite automático ativado e persistido." : "Aceite automático desativado.");
      router.invalidate();
    } catch (err: any) {
      setAutoAccept(!next);
      toast.error(err?.message || "Erro ao salvar aceite automático.");
    } finally {
      setAutoAcceptPending(false);
    }
  };

  const handleToggleAutoPrint = async (next: boolean) => {
    setAutoPrint(next);
    setAutoAcceptPending(true);
    try {
      await setStoreUnitAutoAcceptFn({
        data: {
          locationId: locationFilter !== "all" ? locationFilter : null,
          autoAcceptOrders: autoAccept,
          autoPrintOrders: next,
        },
      });
      toast.success(next ? "Auto-impressão ativada para novos pedidos." : "Auto-impressão desativada.");
      router.invalidate();
    } catch (err: any) {
      setAutoPrint(!next);
      toast.error(err?.message || "Erro ao salvar auto-impressão.");
    } finally {
      setAutoAcceptPending(false);
    }
  };

  const isTourism = semantics.nicheId === "tourism";
  const isGastro = isFoodDeliveryNiche(semantics);
  const isServices = isServicesLikeNiche(semantics);
  const isPhysicalRetail = isPhysicalLogisticsNiche(semantics) && !isGastro;
  const isRetail = isPhysicalRetail || semantics.nicheId === "retail" || semantics.nicheId === "supermarket" || semantics.nicheId === "wholesale";

  // Determina os modos de visualização permitidos para o nicho (Tabela de Vendas é primária)
  const availableViewModes = useMemo(() => {
    if (isTourism) {
      return [
        { id: "split_live" as ViewMode, label: "Painel Ao Vivo", icon: Columns2 },
        { id: "dashboard" as ViewMode, label: "Dashboard", icon: BarChart3 },
        { id: "table" as ViewMode, label: "Tabela de Vendas", icon: List },
        { id: "emissions" as ViewMode, label: "Kanban de Emissões", icon: Compass },
      ];
    }
    if (isGastro) {
      return [
        { id: "split_live" as ViewMode, label: "Painel Ao Vivo", icon: Columns2 },
        { id: "dashboard" as ViewMode, label: "Dashboard", icon: BarChart3 },
        { id: "kanban" as ViewMode, label: "Quadro KDS", icon: Kanban },
        { id: "table" as ViewMode, label: "Lista e Notas Fiscais", icon: List },
      ];
    }
    if (isRetail) {
      return [
        { id: "split_live" as ViewMode, label: "Painel Ao Vivo", icon: Columns2 },
        { id: "dashboard" as ViewMode, label: "Dashboard", icon: BarChart3 },
        { id: "picking" as ViewMode, label: "Separação", icon: PackageCheck },
        { id: "table" as ViewMode, label: "Tabela de Vendas", icon: List },
      ];
    }
    if (isServices) {
      return [
        { id: "split_live" as ViewMode, label: "Painel Ao Vivo", icon: Columns2 },
        { id: "dashboard" as ViewMode, label: "Dashboard", icon: BarChart3 },
        { id: "table" as ViewMode, label: "Tabela de Atendimentos", icon: List },
        { id: "service_flow" as ViewMode, label: "Fila de Atendimento", icon: Layers },
      ];
    }
    return [
      { id: "split_live" as ViewMode, label: "Painel Ao Vivo", icon: Columns2 },
      { id: "dashboard" as ViewMode, label: "Dashboard", icon: BarChart3 },
      { id: "table" as ViewMode, label: "Tabela Geral", icon: List },
    ];
  }, [isTourism, isGastro, isRetail, isServices]);

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (isTourism) return "emissions";
    if (isGastro) return "split_live";
    if (isRetail) return "picking";
    if (isServices) return "service_flow";
    return "table";
  });

  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [isProcessing, setIsProcessing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedShippingLabelOrderId, setSelectedShippingLabelOrderId] = useState<string | null>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);

  // Supabase Realtime: hidratação completa de order_items no INSERT e sync no UPDATE
  useEffect(() => {
    const storeId = (store as any)?.id;
    if (!storeId) return;
    let channel: any = null;
    try {
      const sb = getBrowserClient();
      channel = sb
        .channel(`workspace-orders-live-${storeId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "orders", filter: `store_id=eq.${storeId}` },
          async (payload: any) => {
            const newRow = payload?.new;
            if (!newRow?.id) return;
            try {
              const hydrated = await getOrderById({ data: { orderId: newRow.id } });
              setOrders((prev) => {
                if (prev.some((o) => o.id === hydrated.id)) return prev;
                return [hydrated, ...prev];
              });
            } catch {
              setOrders((prev) => {
                if (prev.some((o) => o.id === newRow.id)) return prev;
                return [newRow, ...prev];
              });
            }
            if (soundEnabled) {
              try {
                playNewOrderAlert();
              } catch {}
            }
            if (autoPrint && typeof window !== "undefined") {
              try {
                window.open(`/workspace/pedidos/${newRow.id}/recibo`, "_blank", "noopener,noreferrer");
              } catch {}
            }
            toast.info(`Novo pedido recebido (${newRow.order_number || formatHumanOrderId(newRow.public_token || newRow.id)})`);
          },
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "orders", filter: `store_id=eq.${storeId}` },
          (payload: any) => {
            const updated = payload?.new;
            if (!updated?.id) return;
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)),
            );
          },
        )
        .subscribe();
    } catch {
      // Realtime indisponível em ambiente sem chaves
    }
    return () => {
      if (channel) {
        try {
          getBrowserClient().removeChannel(channel);
        } catch {}
      }
    };
  }, [(store as any)?.id, soundEnabled, autoPrint]);

  // Filter orders by search, status tab, sales channel & unit (location_id)
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (locationFilter !== "all" && order.location_id !== locationFilter) {
        return false;
      }
      const tokenStr = `${order.order_number || ""} #${order.public_token || ""}`.toLowerCase();
      const customerName = (order.customer_snapshot?.name || "").toLowerCase();
      const customerEmail = (order.customer_snapshot?.email || "").toLowerCase();
      const customerPhone = (order.customer_snapshot?.phone || "").toLowerCase();
      const itemsStr = (order.items_snapshot || [])
        .map((i: any) => i.title || i.product_name || "")
        .join(" ")
        .toLowerCase();
      const query = searchQuery.toLowerCase();

      const matchesSearch =
        tokenStr.includes(query) ||
        customerName.includes(query) ||
        customerEmail.includes(query) ||
        customerPhone.includes(query) ||
        itemsStr.includes(query);

      let matchesTab = true;
      if (statusTab === "awaiting")
        matchesTab = order.status === "awaiting_payment" || order.status === "payment_processing";
      else if (statusTab === "processing")
        matchesTab = order.status === "processing" || order.status === "paid";
      else if (statusTab === "shipped")
        matchesTab = order.status === "shipped" || order.status === "ready_for_pickup";
      else if (statusTab === "delivered") matchesTab = order.status === "delivered";
      else if (statusTab === "cancelled") matchesTab = order.status === "cancelled";

      let matchesChannel = true;
      if (channelFilter !== "all") {
        const rawChannel = (order.origin_channel || order.channel_source || order.metadata?.channel || "pos").toLowerCase();
        if (channelFilter === "waesy_app") matchesChannel = rawChannel.includes("waesy") || rawChannel === "app";
        else if (channelFilter === "whatsapp") matchesChannel = rawChannel.includes("whatsapp") || rawChannel.includes("zap");
        else if (channelFilter === "mercadolivre") matchesChannel = rawChannel.includes("mercado") || rawChannel === "ml";
        else if (channelFilter === "ifood") matchesChannel = rawChannel.includes("ifood");
        else if (channelFilter === "shopee") matchesChannel = rawChannel.includes("shopee");
        else if (channelFilter === "amazon") matchesChannel = rawChannel.includes("amazon");
        else if (channelFilter === "magalu") matchesChannel = rawChannel.includes("magalu") || rawChannel.includes("luiza");
        else if (channelFilter === "online_store") matchesChannel = rawChannel.includes("online") || rawChannel.includes("store") || rawChannel.includes("vitrine");
        else if (channelFilter === "pos") matchesChannel = rawChannel.includes("pos") || rawChannel.includes("pdv") || rawChannel.includes("balcao") || rawChannel === "manual";
      }

      return matchesSearch && matchesTab && matchesChannel;
    });
  }, [orders, searchQuery, statusTab, channelFilter, locationFilter]);

 // Update status action
 const handleStatusChange = async (orderId: string, newStatus: any) => {
 setIsProcessing(true);
 try {
 const res = await updateOrderStatus({ data: { orderId, status: newStatus } });
 if (res) {
 setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
 toast.success(`Status alterado para ${getStatusLabel(newStatus, semantics).label}!`);
 router.invalidate();
 } else {
 toast.error((res as any).message || "Erro ao atualizar status.");
 }
 } catch {
 toast.error("Erro ao atualizar o pedido.");
 } finally {
 setIsProcessing(false);
 }
 };

 // Quick Approve Payment
 const handleQuickApprove = async (orderId: string) => {
 setIsProcessing(true);
 try {
 const res = await approvePayment({ data: { orderId, receivedMethod: "cash" } });
 if (res) {
 toast.success(
 isTourism
 ? "Reserva confirmada e enviada para emissão de bilhetes!"
 : "Pedido aceito e enviado para preparo!",
 );
 setOrders((prev) =>
 prev.map((o) => (o.id === orderId ? { ...o, status: "processing" } : o)),
 );
 router.invalidate();
 } else {
 toast.error((res as any).message || "Erro ao aprovar pagamento.");
 }
 } catch {
 toast.error("Erro ao aprovar pagamento.");
 } finally {
 setIsProcessing(false);
 }
 };

   const handleGenerateContract = async (orderId: string) => {
    setIsProcessing(true);
    try {
      toast.loading("Gerando contrato do pedido...", { id: "order-contract" });
      const res = await generateContractFromOrder({ data: { orderId } });
      toast.success("Contrato gerado com sucesso!", { id: "order-contract" });
      if (res.whatsappLink) {
        window.open(res.whatsappLink, "_blank");
      }
      router.navigate({
        to: "/workspace/contratos/$id/editor",
        params: { id: res.contract.id },
      });
    } catch (err: any) {
      toast.error(err.message || "Erro ao gerar contrato do pedido.", { id: "order-contract" });
    } finally {
      setIsProcessing(false);
    }
  };

  // Grupos de pedidos para Kanban de Turismo e Cozinha
 const newOrders = orders.filter(
 (o) => o.status === "awaiting_payment" || o.status === "payment_processing",
 );
 const processingOrders = orders.filter(
 (o) => o.status === "processing" || o.status === "paid",
 );
 const readyOrders = orders.filter(
 (o) => o.status === "ready_for_pickup" || o.status === "shipped",
 );
 const completedOrders = orders.filter((o) => o.status === "delivered");

 // Título e Eyebrow contextuais por nicho
 const pageTitle = isTourism
 ? "Emissões & Vendas de Viagens"
 : isGastro
 ? "Histórico de Pedidos"
 : isServices
 ? "Ordens de Serviço & Atendimentos"
 : semantics.ordersLabel || "Pedidos & Vendas";

 const pageEyebrow = isTourism
 ? "Turismo & Emissões"
 : isGastro
 ? "Gastronomia & Delivery"
 : isServices
 ? "Serviços & Atendimento"
 : "Vendas";

 return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-12 overflow-x-hidden">
 {loadError && (
  <ErrorState
   title="Erro ao carregar pedidos"
   description={loadError}
   onRetry={() => router.invalidate()}
  />
 )}
 {/* ── Toolbar Canônica do Workspace (AGENTS.md B.26 & NC-001) ── */}
 <WorkspaceCanonicalToolbar
  title={pageTitle}
  viewModes={availableViewModes.map((m) => ({
   id: m.id,
   label: m.label,
   icon: m.icon,
  }))}
  activeViewMode={viewMode}
  onViewModeChange={(m) => setViewMode(m as ViewMode)}
  primaryAction={
   isTourism ? (
    <div className="flex items-center gap-2">
     <Button
      asChild
      variant="outline"
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 border-border bg-card hover:bg-muted"
     >
      <Link to="/workspace/turismo/grupos">
       <Users className="size-4 text-primary" />
       <span>Grupos e Excursões</span>
      </Link>
     </Button>
     <Button
      asChild
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 bg-primary text-primary-foreground"
     >
      <Link to="/workspace/turismo/propostas" search={{ new: true }}>
       <Layers className="size-4" />
       <span>+ Nova Proposta</span>
      </Link>
     </Button>
    </div>
   ) : isServices ? (
    <Button
     asChild
     size="sm"
     className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 bg-primary text-primary-foreground"
    >
     <Link to="/workspace/agenda">
      <Calendar className="size-4" />
      <span>Grade de Agendamentos</span>
     </Link>
    </Button>
   ) : isGastro ? (
    <div className="flex items-center gap-2">
     <Button
      asChild
      variant="outline"
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 border-border bg-card hover:bg-muted"
     >
      <Link to="/workspace/pdv/cozinha">
       <ChefHat className="size-4 text-primary" />
       <span>KDS Praças de Cozinha</span>
      </Link>
     </Button>
     <Button
      asChild
      variant="outline"
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 border-border bg-card hover:bg-muted"
     >
      <Link to="/workspace/pdv">
       <Store className="size-4 text-primary" />
       <span>Frente de Caixa (PDV)</span>
      </Link>
     </Button>
    </div>
   ) : (
    <div className="flex items-center gap-2">
     <Button
      asChild
      variant="outline"
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 border-border bg-card hover:bg-muted"
     >
       <Link to="/workspace/pedidos/expedicao">
        <PackageCheck className="size-4 text-primary" />
        <span>Separação e Envio</span>
       </Link>
     </Button>
     <Button
      asChild
      variant="outline"
      size="sm"
      className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 border-border bg-card hover:bg-muted"
     >
      <Link to="/workspace/pdv">
       <Store className="size-4 text-primary" />
       <span>Frente de Caixa (PDV)</span>
      </Link>
     </Button>
    </div>
   )
  }
 >
  <Button
   variant="outline"
   size="sm"
   onClick={() => setSoundEnabled(!soundEnabled)}
   className={`h-11 min-h-11 sm:h-9 rounded-lg text-xs gap-2 font-bold ${soundEnabled ? "border-primary/40 text-primary" : "text-muted-foreground"}`}
  >
   {soundEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
   <span>{soundEnabled ? "Notificações On" : "Mudo"}</span>
  </Button>
 </WorkspaceCanonicalToolbar>

 {/* ── KPIs Operacionais de Pedidos via StatTile ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile
          label={isTourism ? "Total de Reservas" : "Total de Pedidos"}
          value={orders.length}
          sublabel="Registrados no período"
          trend="neutral"
        />
        <StatTile
          label="Aguardando Pagto"
          value={newOrders.length}
          sublabel="Ação imediata"
          trend={newOrders.length > 0 ? "down" : "neutral"}
          trendValue={newOrders.length > 0 ? "Pendente" : "Zero"}
        />
        <StatTile
          label={isTourism ? "Em Emissão" : "Em Preparo"}
          value={processingOrders.length}
          sublabel="Fila operacional ativa"
          trend="up"
          trendValue="Em fila"
        />
        <StatTile
          label="Receita Filtrada"
          value={formatMoney(filteredOrders.reduce((sum, o) => sum + (o.total_cents || 0), 0))}
          sublabel={`${filteredOrders.length} registro(s) listados`}
          trend="up"
        />
      </div>

      {/* ── MODO SPLIT-VIEW AO VIVO (MASTER-DETAIL) ── */}
      {viewMode === "split_live" ? (
        <OrdersSplitViewWorkbench
          orders={filteredOrders}
          semantics={semantics}
          autoAccept={autoAccept}
          autoAcceptPending={autoAcceptPending}
          onToggleAutoAccept={handleToggleAutoAccept}
          autoPrint={autoPrint}
          onToggleAutoPrint={handleToggleAutoPrint}
          storeUnits={(storeUnits as any[]).map((u) => ({ id: u.id, label: u.label || u.name }))}
          selectedLocationId={locationFilter}
          onLocationChange={setLocationFilter}
          hasOmnichannelInbox={true}
          onStatusChange={handleStatusChange}
          onOrdersMutated={() => router.invalidate()}
          onOpenShippingLabel={(id) => setSelectedShippingLabelOrderId(id)}
          onGenerateContract={(id) => handleGenerateContract(id)}
        />
      ) : null}

      {/* ── MODO DASHBOARD DE PEDIDOS (SPEC-WORKSPACE-MODULE-DASHBOARD-AND-TOOLBAR-STANDARDIZATION) ── */}
      {viewMode === "dashboard" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Ticket Médio</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {formatMoney(
                  filteredOrders.length > 0
                    ? Math.round(
                        filteredOrders.reduce((s, o) => s + Number(o.total_cents || 0), 0) /
                          filteredOrders.length,
                      )
                    : 0,
                )}
              </p>
              <p className="text-2xs text-muted-foreground">{filteredOrders.length} pedidos analisados</p>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Entregues / Concluídos</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-success-strong">
                {filteredOrders.filter((o) => ["delivered", "completed"].includes(o.status)).length}
              </p>
              <p className="text-2xs text-muted-foreground">Taxa de conclusão efetiva</p>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Cancelamentos</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-destructive">
                {filteredOrders.filter((o) => ["cancelled", "payment_failed", "refunded"].includes(o.status)).length}
              </p>
              <p className="text-2xs text-muted-foreground">
                Perda:{" "}
                {formatMoney(
                  filteredOrders
                    .filter((o) => ["cancelled", "payment_failed", "refunded"].includes(o.status))
                    .reduce((s, o) => s + Number(o.total_cents || 0), 0),
                )}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Unidades Ativas</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {(storeUnits as any[]).length || 1}
              </p>
              <p className="text-2xs text-muted-foreground">
                Auto-aceite: {autoAccept ? "Ativo" : "Manual"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-card border border-border/60 space-y-3">
              <h3 className="text-sm font-bold text-foreground">Distribuição por Canal</h3>
              <div className="space-y-2">
                {Object.entries(
                  filteredOrders.reduce<Record<string, { count: number; revenue: number }>>((acc, o) => {
                    const ch = String(o.channel_origin || o.origin_channel || "app").toLowerCase();
                    if (!acc[ch]) acc[ch] = { count: 0, revenue: 0 };
                    acc[ch].count += 1;
                    acc[ch].revenue += Number(o.total_cents || 0);
                    return acc;
                  }, {}),
                ).map(([ch, stats]) => (
                  <div
                    key={ch}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-muted/40"
                  >
                    <ChannelBadge source={ch} />
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-xs font-bold text-foreground block">
                        {formatMoney(stats.revenue)}
                      </span>
                      <span className="text-2xs text-muted-foreground">{stats.count} pedido(s)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-card border border-border/60 space-y-3">
              <h3 className="text-sm font-bold text-foreground">Desempenho por Unidade</h3>
              {(storeUnits as any[]).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Operação em unidade única. Configure filiais em Lojas para comparar unidades.
                </p>
              ) : (
                <div className="space-y-2">
                  {(storeUnits as any[]).map((u) => {
                    const unitOrders = orders.filter((o) => o.location_id === u.id);
                    const unitRev = unitOrders.reduce((s, o) => s + Number(o.total_cents || 0), 0);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl bg-muted/40"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">{u.label || u.name}</p>
                          <p className="text-2xs text-muted-foreground">{u.city || "Unidade"}</p>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <span className="text-xs font-bold text-foreground block">
                            {formatMoney(unitRev)}
                          </span>
                          <span className="text-2xs text-muted-foreground">{unitOrders.length} pedido(s)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* ── MODO 0: GESTOR MULTICANAL COMPLETO (KANBAN / KDS / MOTOBOYS / ETIQUETAS / CONTRATOS) ── */}
      {viewMode === "kanban" ? (
        <KDSPage
          embedded
          initialOrdersProp={orders}
          storeProp={store}
          storeIdProp={store?.id ?? null}
          onOpenShippingLabel={(id) => setSelectedShippingLabelOrderId(id)}
          onGenerateContract={(id) => handleGenerateContract(id)}
        />
      ) : null}

      {/* ── MODO 1: KANBAN DE EMISSÕES & VIAGENS (TURISMO) ── */}
 {viewMode === "emissions" && isTourism ? (
 <FullViewportKanban
 columns={[
 {
 id: "awaiting_payment",
 title: "Novas Reservas",
 color: "var(--warning)",
 items: newOrders,
 emptyState: (
 <div className="min-h-24 flex items-center justify-center py-6 px-3 text-center text-xs text-muted-foreground/70 select-none">
 Sem novas reservas
 </div>
 ),
 renderItem: (order) => {
 const customerPhone = order.customer_snapshot?.phone;
 const items = order.items_snapshot || [];
 const firstItem = items[0]?.title || items[0]?.product_name || "Pacote de Viagem";
 return (
 <div
 key={order.id}
 draggable
 onDragStart={(e) => {
 e.dataTransfer.setData("text/waesy-kanban-id", order.id);
 e.dataTransfer.setData("text/plain", order.id);
 e.dataTransfer.effectAllowed = "move";
 }}
 className="p-4 rounded-2xl bg-card space-y-3 transition-colors overflow-hidden min-w-0 cursor-grab active:cursor-grabbing"
 >
 <div className="flex items-start justify-between gap-2 min-w-0">
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-2">
 <span className="font-mono font-black text-sm text-foreground">
 {order.order_number || ("#" + (order.public_token || order.id.slice(0, 6)))}
 </span>
 <Badge variant="outline" className="text-xs font-bold shrink-0">
 {order.payment_method?.toUpperCase() || "PIX / RESERVA"}
 </Badge>
 </div>
 <p className="font-bold text-xs text-foreground mt-1 truncate">
 {order.customer_snapshot?.name || "Passageiro Titular"}
 </p>
 <p className="text-xs text-muted-foreground line-clamp-1 mt-1">
 {firstItem}
 </p>
 </div>
 <div className="text-right shrink-0">
 <span className="text-xs font-black text-foreground whitespace-nowrap tabular-nums">
 {formatMoney(order.total_cents)}
 </span>
 <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground mt-1">
 <Clock className="size-3" />
 <span>Hoje</span>
 </div>
 </div>
 </div>
 <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40 min-w-0">
 <Button
 size="sm"
 onClick={() => handleQuickApprove(order.id)}
 disabled={isProcessing}
 className="flex-1 min-w-0 rounded-lg font-bold bg-foreground text-background text-xs h-11 min-h-11 sm:h-9 sm:min-h-9"
 >
 Confirmar Reserva
 </Button>
 {customerPhone && (
 <Button
 asChild
 variant="outline"
 size="icon"
 className="size-11 sm:size-9 rounded-lg shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 title="WhatsApp do Cliente"
 >
 <a
 href={`https://wa.me/55${customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${order.customer_snapshot?.name || ""}, confirmamos o recebimento do seu pedido ${formatHumanOrderId(order.custom_fields?.short_id || order.public_token)}!`)}`}
 target="_blank"
 rel="noopener noreferrer"
 >
 <MessageCircle className="size-4" />
 </a>
 </Button>
 )}
 <Button
 asChild
 variant="outline"
 size="icon"
 className="size-11 sm:size-9 rounded-lg shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 title="Ver Ficha do Passageiro"
 >
 <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
 <Eye className="size-4" />
 </Link>
 </Button>
 </div>
 </div>
 );
 },
 },
 {
 id: "processing",
 title: "Em Emissão",
 color: "var(--primary)",
 items: processingOrders,
 emptyState: (
 <div className="min-h-24 flex items-center justify-center py-6 px-3 text-center text-xs text-muted-foreground/70 select-none">
 Sem viagens em emissão
 </div>
 ),
 renderItem: (order) => {
 const items = order.items_snapshot || [];
 const firstItem = items[0]?.title || items[0]?.product_name || "Pacote & Roteiro";
 return (
 <div
 key={order.id}
 draggable
 onDragStart={(e) => {
 e.dataTransfer.setData("text/waesy-kanban-id", order.id);
 e.dataTransfer.setData("text/plain", order.id);
 e.dataTransfer.effectAllowed = "move";
 }}
 className="p-4 rounded-2xl bg-card space-y-3 transition-colors overflow-hidden min-w-0 cursor-grab active:cursor-grabbing"
 >
 <div className="flex items-start justify-between gap-2 min-w-0">
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-2">
 <span className="font-mono font-black text-sm text-foreground">
 #{order.public_token || order.id.slice(0, 6)}
 </span>
 <span className="inline-block px-2 py-1 rounded-md text-xs font-bold bg-muted text-foreground uppercase shrink-0">
 Emitindo Bilhetes
 </span>
 </div>
 <p className="font-bold text-xs text-foreground mt-1 truncate">
 {order.customer_snapshot?.name || "Passageiro"}
 </p>
 <p className="text-xs text-muted-foreground line-clamp-1 mt-1">
 {firstItem}
 </p>
 </div>
 <span className="text-xs font-black text-foreground shrink-0 whitespace-nowrap tabular-nums">
 {formatMoney(order.total_cents)}
 </span>
 </div>
 <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40 min-w-0">
 <Button
 size="sm"
 onClick={() => handleStatusChange(order.id, "ready_for_pickup")}
 disabled={isProcessing}
 className="flex-1 min-w-0 rounded-lg font-bold bg-primary text-primary-foreground text-xs h-11 min-h-11 sm:h-9 sm:min-h-9 gap-1"
 >
 <span>Liberar Voucher</span>
 <ArrowRight className="size-4" />
 </Button>
 <Button
 asChild
 variant="outline"
 size="icon"
 className="size-11 sm:size-9 rounded-lg shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 title="Imprimir Contrato"
 >
 <Link to="/workspace/pedidos/$id/recibo" params={{ id: order.id }} target="_blank">
 <Printer className="size-4" />
 </Link>
 </Button>
 </div>
 </div>
 );
 },
 },
 {
 id: "ready_for_pickup",
 title: "Vouchers Emitidos",
 color: "var(--success)",
 items: readyOrders,
 emptyState: (
 <div className="min-h-24 flex items-center justify-center py-6 px-3 text-center text-xs text-muted-foreground/70 select-none">
 Sem vouchers pendentes
 </div>
 ),
 renderItem: (order) => (
 <div
 key={order.id}
 draggable
 onDragStart={(e) => {
 e.dataTransfer.setData("text/waesy-kanban-id", order.id);
 e.dataTransfer.setData("text/plain", order.id);
 e.dataTransfer.effectAllowed = "move";
 }}
 className="p-4 rounded-2xl bg-card space-y-3 overflow-hidden min-w-0 cursor-grab active:cursor-grabbing"
 >
 <div className="flex items-start justify-between gap-2 min-w-0">
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-2">
 <span className="font-mono font-black text-sm text-foreground">
 #{order.public_token || order.id.slice(0, 6)}
 </span>
 <span className="inline-block px-2 py-1 rounded-md text-xs font-bold bg-muted text-success-strong uppercase shrink-0">
 Pronto p/ Embarque
 </span>
 </div>
 <p className="font-bold text-xs text-foreground mt-1 truncate">
 {order.customer_snapshot?.name || "Passageiro"}
 </p>
 </div>
 <span className="text-xs font-black text-foreground shrink-0 whitespace-nowrap tabular-nums">
 {formatMoney(order.total_cents)}
 </span>
 </div>
 <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40 min-w-0">
 <Button
 size="sm"
 variant="outline"
 onClick={() => handleStatusChange(order.id, "delivered")}
 disabled={isProcessing}
 className="flex-1 min-w-0 rounded-lg font-bold text-xs h-11 min-h-11 sm:h-9 sm:min-h-9 border-success/40 text-success hover:bg-success/10"
 >
 <CheckCircle2 className="size-4 mr-1" />
 Concluir Viagem
 </Button>
 <Button
 asChild
 variant="outline"
 size="icon"
 className="size-11 sm:size-9 rounded-lg shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 title="Ver Voucher Digital"
 >
 <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
 <Eye className="size-4" />
 </Link>
 </Button>
 </div>
 </div>
 ),
 },
 {
 id: "delivered",
 title: "Viagens Concluídas",
 color: "var(--primary)",
 items: completedOrders.slice(0, 20),
 count: completedOrders.length,
 emptyState: (
 <div className="min-h-24 flex items-center justify-center py-6 px-3 text-center text-xs text-muted-foreground/70 select-none">
 Sem viagens concluídas
 </div>
 ),
 renderItem: (order) => (
 <div
 key={order.id}
 className="p-4 rounded-2xl bg-card space-y-2 opacity-90 hover:opacity-100 transition-opacity overflow-hidden min-w-0"
 >
 <div className="flex items-start justify-between gap-2 min-w-0">
 <div className="min-w-0 flex-1">
 <span className="font-mono font-bold text-xs text-muted-foreground">
 {order.order_number || ("#" + (order.public_token || order.id.slice(0, 6)))}
 </span>
 <p className="font-bold text-xs text-foreground mt-1 truncate">
 {order.customer_snapshot?.name || "Passageiro"}
 </p>
 </div>
 <span className="text-xs font-black text-foreground shrink-0 whitespace-nowrap tabular-nums">
 {formatMoney(order.total_cents)}
 </span>
 </div>
 <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
 <span>Realizada com sucesso</span>
 <Link
 to="/workspace/pedidos/$id"
 params={{ id: order.id }}
 className="text-primary font-bold hover:underline"
 >
 Ver Detalhes →
 </Link>
 </div>
 </div>
 ),
 },
 ]}
 onDropItem={(orderId, targetStatus) => {
 const found = orders.find((o) => o.id === orderId);
 if (!found || found.status === targetStatus) return;
 if (targetStatus === "processing" && (found.status === "awaiting_payment" || found.status === "payment_processing")) {
 void handleQuickApprove(found.id);
 } else {
 void handleStatusChange(found.id, targetStatus);
 }
 }}
 />
 ) : null}

 {/* ── MODO 3: SEPARAÇÃO RÁPIDA (CONEXÃO DIRETA COM CENTRAL WMS) ── */}
 {viewMode === "picking" && isRetail ? (
 <div className="space-y-6">
  {/* Banner de Bifurcação Direta para Central Avançada de Expedição WMS */}
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-primary/5 border border-primary/20 shadow-2xs">
   <div className="flex items-center gap-3">
    <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
     <PackageCheck className="size-5" />
    </div>
    <div>
     <h3 className="text-sm font-bold text-foreground">
      Central de Separação e Envio
     </h3>
     <p className="text-xs text-muted-foreground">
      Lotes de separação, conferência por código de barras, romaneios e impressão térmica de etiquetas.
     </p>
    </div>
   </div>
   <Button
    asChild
    size="sm"
    className="h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 bg-primary text-primary-foreground shrink-0 cursor-pointer"
   >
    <Link to="/workspace/pedidos/expedicao">
     <span>Abrir Separação e Envio</span>
     <ArrowRight className="size-4" />
    </Link>
   </Button>
  </div>

 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-card border border-border">
 <div className="flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
 <ShoppingBag className="size-5" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">
 Separação e Conferência
 </h2>
 <p className="text-xs text-muted-foreground">
 Conferência de itens para entrega
 </p>
 </div>
 </div>

 <Badge variant="outline" className="font-mono text-xs font-bold">
 {processingOrders.length + newOrders.length} pedidos pendentes de separação
 </Badge>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
 {[...newOrders, ...processingOrders].length === 0 ? (
 <div className="col-span-2 py-16 text-center space-y-2 bg-muted/10 rounded-lg p-8">
 <PackageCheck className="size-10 text-muted-foreground/40 mx-auto" />
 <p className="text-sm font-bold text-foreground">Todos os pedidos foram separados!</p>
 <p className="text-xs text-muted-foreground">Nenhuma encomenda pendente de conferência no momento.</p>
 </div>
 ) : (
 [...newOrders, ...processingOrders].map((order) => {
 const items = order.items_snapshot || [];
 const totalItems = items.length || 1;
 const checkedCount = items.filter((_: any, idx: number) => checkedItems[`${order.id}-${idx}`]).length;
 const isAllChecked = checkedCount === totalItems && totalItems > 0;
 const customerPhone = order.customer_snapshot?.phone;

 return (
 <div
 key={order.id}
 className="p-5 rounded-lg bg-card border border-border space-y-4 flex flex-col justify-between"
 >
 <div className="space-y-3">
 <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/40">
 <div>
 <div className="flex items-center gap-2">
 <span className="font-mono font-black text-base text-foreground">
 #{order.public_token || order.id.slice(0, 6)}
 </span>
 <Badge variant="secondary" className="font-mono text-xs uppercase">
 {order.shipping_method === "pickup" ? "Retirada Balcão" : "Entrega Agendada"}
 </Badge>
 </div>
 <p className="text-xs font-bold text-foreground mt-1">
 {order.customer_snapshot?.name || "Cliente Waesy"}
 </p>
 <p className="text-xs text-muted-foreground">
 {order.customer_snapshot?.address_city || "Localidade não informada"}
 </p>
 </div>

 <div className="text-right">
 <span className="font-mono font-black text-sm text-foreground">
 {formatMoney(order.total_cents)}
 </span>
 <p className="text-xs text-muted-foreground font-mono mt-1">
 {checkedCount}/{totalItems} itens conferidos
 </p>
 </div>
 </div>

 <div className="space-y-2 max-h-60 overflow-y-auto overscroll-contain scrollbar-waesy pr-1">
 {items.length > 0 ? (
 items.map((item: any, idx: number) => {
 const itemKey = `${order.id}-${idx}`;
 const isChecked = !!checkedItems[itemKey];

 return (
 <div
    key={idx}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setCheckedItems((prev) => ({
          ...prev,
          [itemKey]: !prev[itemKey],
        }));
      }
    }}
    onClick={() =>
      setCheckedItems((prev) => ({
        ...prev,
        [itemKey]: !prev[itemKey],
      }))
    }
    className={`flex items-center justify-between p-3 rounded-lg border transition-colors duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
 isChecked
 ? "bg-success/10 border-success/30 text-foreground"
 : "bg-muted/30 border-border text-muted-foreground hover:bg-muted/60"
 }`}
 >
 <div className="flex items-center gap-3 min-w-0">
 <div
 className={`size-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
 isChecked
 ? "bg-success border-success text-foreground"
 : "border-border bg-card"
 }`}
 >
 {isChecked && <CheckCircle2 className="size-4" />}
 </div>
 <div className="min-w-0">
 <p
 className={`text-xs font-bold truncate ${
 isChecked ? "line-through opacity-70" : "text-foreground"
 }`}
 >
 {item.title || item.product_name || `Item #${idx + 1}`}
 </p>
 <p className="text-xs text-muted-foreground font-mono">
 Qtd: {item.quantity || 1} • {formatMoney(item.unit_price_cents || item.price_cents || 0)}
 </p>
 </div>
 </div>

 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={(e) => {
 e.stopPropagation();
 if (customerPhone) {
 window.open(
 `https://wa.me/55${customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${order.customer_snapshot?.name}, sobre o item "${item.title || "produto"}" do seu pedido ${formatHumanOrderId(order.custom_fields?.short_id || order.public_token)}: gostaríamos de propor uma substituição.`)}`,
 "_blank",
 );
 } else {
 toast.info(`Item ${item.title} marcado para substituição.`);
 }
 }}
 className="h-11 min-h-11 px-3 text-xs font-bold text-primary hover:bg-primary/10 rounded-lg shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
 >
 Substituir
 </Button>
 </div>
 );
 })
 ) : (
 <div className="p-3 bg-muted/20 rounded-lg text-xs text-muted-foreground text-center">
 Ver detalhes do pedido na comanda
 </div>
 )}
 </div>
 </div>

 <div className="pt-3 border-t border-border/40 flex items-center gap-2">
 <Button
 size="sm"
 onClick={() => handleStatusChange(order.id, "ready_for_pickup")}
 disabled={isProcessing}
 className={`flex-1 rounded-lg font-bold text-xs h-10 transition-colors duration-200 ${
 isAllChecked
 ? "bg-success hover:bg-success/90 text-foreground"
 : "bg-foreground text-background"
 } min-h-11 sm:min-h-0`}
 >
 <CheckCircle2 className="size-4 mr-2" />
 <span>
 {isAllChecked
 ? "Concluir Separação & Despachar"
 : `Concluir (${checkedCount}/${totalItems})`}
 </span>
 </Button>

 <Button
 asChild
 variant="outline"
 size="icon"
 className="size-10 rounded-lg shrink-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 title="Ver Comanda Completa"
 >
 <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
 <Eye className="size-4" />
 </Link>
 </Button>
 </div>
 </div>
 );
 })
 )}
 </div>
 </div>
 ) : null}

 {/* ── MODO 4: TABELA ANALÍTICA (DISPONÍVEL EM TODOS OS NICHOS) ── */}
 {viewMode === "table" ? (
 <div className="space-y-4">
 {/* Barra de Filtros e Busca */}
 <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-card border border-border rounded-lg px-4 py-3 min-w-0">
 <Tabs
 defaultValue="all"
 value={statusTab}
 onValueChange={setStatusTab}
 className="min-w-0 max-w-full"
 >
 <TabsList className="waesy-tab-strip items-center justify-start gap-1 h-11 min-h-11 p-1 bg-muted/60 rounded-lg w-full max-w-full">
 <TabsTrigger value="all" className="text-xs h-9 min-h-9 px-3 shrink-0 whitespace-nowrap rounded-lg">
 Todos ({orders.length})
 </TabsTrigger>
 <TabsTrigger value="awaiting" className="text-xs shrink-0 whitespace-nowrap">
 {isTourism ? "Reservas Pendentes" : "Aguardando Pagto"} ({newOrders.length})
 </TabsTrigger>
 <TabsTrigger value="processing" className="text-xs shrink-0 whitespace-nowrap">
 {isTourism ? "Em Emissão" : "Em Preparo / Pago"} ({processingOrders.length})
 </TabsTrigger>
 <TabsTrigger value="shipped" className="text-xs shrink-0 whitespace-nowrap">
 {isTourism ? "Vouchers Prontos" : "Prontos / Em Rota"} ({readyOrders.length})
 </TabsTrigger>
 <TabsTrigger value="delivered" className="text-xs shrink-0 whitespace-nowrap">
 {isTourism ? "Viagens Concluídas" : "Entregues"} ({completedOrders.length})
 </TabsTrigger>
 </TabsList>
 </Tabs>

 <div className="flex items-center gap-2 w-full lg:w-auto min-w-0">
              {/* Input de busca flexível */}
              <div className="relative flex-1 min-w-0 sm:w-64 sm:flex-initial">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  placeholder={isTourism ? "Buscar passageiro ou token..." : "Buscar por código ou cliente..."}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs rounded-lg w-full"
                />
              </div>

              {/* Botão de Filtros no Desktop (Popover canônico — sem select solto) */}
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant={channelFilter !== "all" ? "secondary" : "outline"}
                      size="sm"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium border-border/70 gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <SlidersHorizontal className="size-3.5 text-muted-foreground" />
                      <span>Filtros</span>
                      {channelFilter !== "all" && (
                        <span className="px-1 h-5 min-w-5 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground text-3xs font-mono font-bold tabular-nums">
                          1
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-border/60 pb-2">
                      <span className="text-xs font-semibold text-foreground">Filtros</span>
                      {channelFilter !== "all" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setChannelFilter("all")}
                          className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Limpar
                        </Button>
                      )}
                    </div>
                    <div className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">Canal de Venda</span>
                      <Select value={channelFilter} onValueChange={setChannelFilter}>
                        <SelectTrigger
                          aria-label="Filtrar por canal de venda"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs rounded-lg bg-card border-border/70 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <SelectValue placeholder="Todos os Canais" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          <SelectItem value="all" className="text-xs">Todos os Canais</SelectItem>
                          <SelectItem value="waesy_app" className="text-xs">App Waesy</SelectItem>
                          <SelectItem value="whatsapp" className="text-xs">WhatsApp</SelectItem>
                          {isPhysicalLogisticsNiche(semantics) && (
                            <>
                              <SelectItem value="mercadolivre" className="text-xs">Mercado Livre</SelectItem>
                              {isGastro && <SelectItem value="ifood" className="text-xs">iFood</SelectItem>}
                              <SelectItem value="shopee" className="text-xs">Shopee</SelectItem>
                              <SelectItem value="amazon" className="text-xs">Amazon</SelectItem>
                              <SelectItem value="magalu" className="text-xs">Magalu</SelectItem>
                            </>
                          )}
                          <SelectItem value="online_store" className="text-xs">Loja Online</SelectItem>
                          <SelectItem value="pos" className="text-xs">Balcão / PDV</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </PopoverContent>
                </Popover>
                {channelFilter !== "all" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setChannelFilter("all")}
                    aria-label="Limpar filtro de canal"
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                  >
                    <X className="size-3.5" />
                    <span>Limpar</span>
                  </Button>
                )}
              </div>

              {/* Botão de Filtros no Mobile (Abre Bottom Sheet) */}
              <div className="sm:hidden">
                <FilterTriggerButton
                  onClick={() => setIsChannelSheetOpen(true)}
                  activeCount={channelFilter !== "all" ? 1 : 0}
                  className="h-11 min-h-11 px-4 text-xs rounded-lg border border-border shrink-0 shadow-none"
                />
              </div>
            </div>
          </div>

        {isMobile ? (
          /* ── VISÃO MOBILE (< 600px): Cards estruturados de alta legibilidade com Sheet para detalhes ── */
          <div className="space-y-3">
          {filteredOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-xl border border-border/70">
              Nenhum registro encontrado para este filtro.
            </div>
          ) : (
            filteredOrders.map((order) => {
              const badgeInfo = getStatusLabel(order.status, semantics);
              const items = order.items_snapshot || [];
              const firstItem = items[0]?.title || items[0]?.product_name || "Serviço / Pacote";
              const orderCode = order.order_number || ("#" + (order.public_token || order.id.slice(0, 6)));

              return (
                <div
                  key={order.id}
                  className="p-4 rounded-xl border border-border/70 bg-card space-y-3 shadow-2xs hover:border-primary/40 transition-colors"
                >
                  {/* Top Bar: Order ID + Channel + Status */}
                  <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono tabular-nums font-bold text-sm text-foreground truncate">
                        {orderCode}
                      </span>
                      <ChannelBadge source={order.origin_channel || order.channel_source || order.metadata?.channel} />
                    </div>
                    <Badge variant={badgeInfo.variant} className="text-xs font-bold shrink-0">
                      {badgeInfo.label}
                    </Badge>
                  </div>

                  {/* Informações Centrais: Cliente & Itens */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-foreground truncate">
                        {order.customer_snapshot?.name || (isTourism ? "Passageiro Titular" : "Cliente")}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-muted-foreground shrink-0">
                        {formatDateTime(order.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {order.customer_snapshot?.phone || order.customer_snapshot?.email || "Sem contato informado"}
                    </p>
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-muted-foreground truncate max-w-56 font-medium">
                        {firstItem} {items.length > 1 ? `(+ ${items.length - 1} item)` : ""}
                      </span>
                      <span className="font-bold font-mono tabular-nums text-sm text-foreground">
                        {formatMoney(order.total_cents)}
                      </span>
                    </div>
                  </div>

                  {/* Botões de Ação Táteis (Piso 44px) */}
                  <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSelectedOrderDetail(order)}
                      className="flex-1 h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Eye className="size-4 text-primary" />
                      <span>Ver Detalhes</span>
                    </Button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          className="size-11 min-w-11 min-h-11 p-0 rounded-lg flex items-center justify-center cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label="Ações rápidas do pedido"
                        >
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel className="text-xs">
                          Ações de Gestão
                        </DropdownMenuLabel>
                        <DropdownMenuItem asChild>
                          <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
                            <Eye className="size-4 mr-2" />
                            {isTourism ? "Ver Ficha do Passageiro" : "Ver Detalhes do Pedido"}
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link
                            to="/workspace/pedidos/$id/recibo"
 params={{ id: order.id }}
                            target="_blank"
                          >
                            <ReceiptText className="size-4 mr-2" />
                            {isTourism ? "Imprimir Contrato / Voucher" : "Imprimir Recibo / Comprovante"}
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => setSelectedShippingLabelOrderId(order.id)}>
                          <Printer className="size-4 mr-2 text-primary" />
                          {isTourism ? "Emitir Voucher / Etiqueta" : "Etiqueta de Envio & Declaração"}
                        </DropdownMenuItem>
                        <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => handleGenerateContract(order.id)}>
                          <FileText className="size-4 mr-2 text-primary" />
                          Gerar Contrato e Assinatura Digital
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />

                        {order.status === "awaiting_payment" && (
                          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => handleQuickApprove(order.id)}>
                            <CheckCircle2 className="size-4 mr-2 text-success" />
                            {isTourism ? "Aprovar Pagamento da Reserva" : "Aprovar Pagamento"}
                          </DropdownMenuItem>
                        )}

                        {(order.status === "paid" || order.status === "processing") && (
                          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                            onClick={() => handleStatusChange(order.id, "ready_for_pickup")}
                          >
                            <CheckCircle2 className="size-4 mr-2 text-primary" />
                            {isTourism ? "Liberar Voucher p/ Embarque" : "Pronto p/ Retirada"}
                          </DropdownMenuItem>
                        )}

                        {(order.status === "shipped" || order.status === "ready_for_pickup") && (
                          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                            onClick={() => handleStatusChange(order.id, "delivered")}
                          >
                            <PackageCheck className="size-4 mr-2 text-success" />
                            {isTourism ? "Confirmar Viagem Concluída" : "Confirmar Entrega"}
                          </DropdownMenuItem>
                        )}

                        {order.status !== "cancelled" && order.status !== "delivered" && (
                          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                            onClick={() => handleStatusChange(order.id, "cancelled")}
                            className="text-destructive focus:text-destructive"
                          >
                            <XCircle className="size-4 mr-2" />
                            Cancelar
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              );
            })
          )}
        </div>
        ) : (
          /* ── VISÃO DESKTOP (>= 840px): Tabela Analítica de Alta Densidade com Rolagem Interna Independente ── */
          <div className="flex flex-col bg-card overflow-hidden rounded-xl border border-border/70 shadow-2xs flex-1 min-h-0">
          <div className="overflow-x-auto scroll-area-carousel overflow-y-auto native-scroll flex-1 flex-1 min-h-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>{isTourism ? "Reserva" : "Pedido"}</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Data e Hora</TableHead>
                  <TableHead>{isTourism ? "Passageiro" : "Cliente"}</TableHead>
                  <TableHead>{isTourism ? "Roteiro" : "Meio"}</TableHead>
                  <TableHead className="text-right">Total Final</TableHead>
                  <TableHead className="text-center">Status da Emissão</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredOrders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="h-32 text-center text-xs text-muted-foreground">
                      Nenhum registro encontrado para este filtro.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredOrders.map((order) => {
                    const badgeInfo = getStatusLabel(order.status, semantics);
                    const items = order.items_snapshot || [];
                    const firstItem = items[0]?.title || items[0]?.product_name || "Serviço / Pacote";

                    return (
                      <TableRow key={order.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="font-mono tabular-nums text-xs font-bold text-foreground">
                          {order.order_number || ("#" + (order.public_token || order.id.slice(0, 6)))}
                        </TableCell>

                        <TableCell>
                          <ChannelBadge source={order.origin_channel || order.channel_source || order.metadata?.channel} />
                        </TableCell>

                        <TableCell className="text-xs font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                          {formatDateTime(order.created_at)}
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-bold text-sm text-foreground">
                              {order.customer_snapshot?.name || "Passageiro Titular"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {order.customer_snapshot?.email ||
                                order.customer_snapshot?.phone ||
                                "Sem contato informado"}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-xs text-muted-foreground">
                          <div className="flex flex-col max-w-52">
                            <span className="font-semibold text-foreground truncate">
                              {firstItem}
                            </span>
                            <span className="text-xs text-muted-foreground uppercase">
                              {order.payment_method || "Pix / Boleto"}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-right font-extrabold font-mono tabular-nums text-sm text-foreground">
                          {formatMoney(order.total_cents)}
                        </TableCell>

                        <TableCell className="text-center">
                          <Badge variant={badgeInfo.variant} className="text-xs font-bold">
                            {badgeInfo.label}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-11 min-w-11 min-h-11 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label="Ações do pedido"
                              >
                                <MoreVertical className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              <DropdownMenuLabel className="text-xs">
                                Ações de Gestão
                              </DropdownMenuLabel>
                              <DropdownMenuItem asChild>
                                <Link to="/workspace/pedidos/$id" params={{ id: order.id }}>
                                  <Eye className="size-4 mr-2" />
                                  {isTourism ? "Ver Ficha do Passageiro" : "Ver Detalhes do Pedido"}
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <Link
                                  to="/workspace/pedidos/$id/recibo"
 params={{ id: order.id }}
                                  target="_blank"
                                >
                                  <ReceiptText className="size-4 mr-2" />
                                  {isTourism ? "Imprimir Contrato / Voucher" : "Imprimir Recibo / Comprovante"}
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => setSelectedShippingLabelOrderId(order.id)}>
                                <Printer className="size-4 mr-2 text-primary" />
                                {isTourism ? "Emitir Voucher / Etiqueta" : "Etiqueta de Envio & Declaração"}
                              </DropdownMenuItem>
                              <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => handleGenerateContract(order.id)}>
                                <FileText className="size-4 mr-2 text-primary" />
                                Gerar Contrato e Assinatura Digital
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />

                              {order.status === "awaiting_payment" && (
                                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => handleQuickApprove(order.id)}>
                                  <CheckCircle2 className="size-4 mr-2 text-success" />
                                  {isTourism ? "Aprovar Pagamento da Reserva" : "Aprovar Pagamento"}
                                </DropdownMenuItem>
                              )}

                              {(order.status === "paid" || order.status === "processing") && (
                                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                                  onClick={() => handleStatusChange(order.id, "ready_for_pickup")}
                                >
                                  <CheckCircle2 className="size-4 mr-2 text-primary" />
                                  {isTourism ? "Liberar Voucher p/ Embarque" : "Pronto p/ Retirada"}
                                </DropdownMenuItem>
                              )}

                              {(order.status === "shipped" || order.status === "ready_for_pickup") && (
                                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                                  onClick={() => handleStatusChange(order.id, "delivered")}
                                >
                                  <PackageCheck className="size-4 mr-2 text-success" />
                                  {isTourism ? "Confirmar Viagem Concluída" : "Confirmar Entrega"}
                                </DropdownMenuItem>
                              )}

                              {order.status !== "cancelled" && order.status !== "delivered" && (
                                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                                  onClick={() => handleStatusChange(order.id, "cancelled")}
                                  className="text-destructive focus:text-destructive"
                                >
                                  <XCircle className="size-4 mr-2" />
                                  Cancelar
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
        )}
      </div>
      ) : null}

      {/* Sheet Canônico de Detalhes do Pedido para Mobile */}
      <Sheet open={!!selectedOrderDetail} onOpenChange={(open) => !open && setSelectedOrderDetail(null)}>
        <SheetContent side="bottom" className="sm:max-w-lg mx-auto rounded-t-2xl max-h-screen overflow-y-auto p-6 space-y-4">
          {selectedOrderDetail && (
            <>
              <SheetHeader className="pb-3 border-b border-border/40">
                <div className="flex items-center justify-between gap-2">
                  <SheetTitle className="text-base font-mono tabular-nums font-bold">
                    {selectedOrderDetail.order_number || ("#" + (selectedOrderDetail.public_token || selectedOrderDetail.id.slice(0, 6)))}
                  </SheetTitle>
                  <Badge variant={getStatusLabel(selectedOrderDetail.status, semantics).variant} className="text-xs font-bold">
                    {getStatusLabel(selectedOrderDetail.status, semantics).label}
                  </Badge>
                </div>
                <SheetDescription className="text-xs text-muted-foreground flex items-center gap-2">
                  <ChannelBadge source={selectedOrderDetail.origin_channel || selectedOrderDetail.channel_source || selectedOrderDetail.metadata?.channel} />
                  <span>•</span>
                  <span className="font-mono tabular-nums">{formatDateTime(selectedOrderDetail.created_at)}</span>
                </SheetDescription>
              </SheetHeader>

              {/* Dados do Cliente */}
              <div className="p-3 rounded-lg bg-muted/30 border border-border/50 space-y-1 text-xs">
                <span className="text-3xs uppercase font-bold text-muted-foreground tracking-wider block">
                  {isTourism ? "Passageiro Titular" : "Cliente"}
                </span>
                <p className="font-bold text-sm text-foreground">
                  {selectedOrderDetail.customer_snapshot?.name || "Sem nome informado"}
                </p>
                <p className="text-muted-foreground font-mono">
                  {selectedOrderDetail.customer_snapshot?.phone || selectedOrderDetail.customer_snapshot?.email || "Sem contato informado"}
                </p>
              </div>

              {/* Itens */}
              <div className="space-y-2">
                <span className="text-3xs uppercase font-bold text-muted-foreground tracking-wider block">
                  Itens da Ordem
                </span>
                <div className="divide-y divide-border/40 rounded-lg border border-border/50 overflow-hidden bg-card">
                  {(selectedOrderDetail.items_snapshot || []).map((item: any, idx: number) => (
                    <div key={idx} className="p-3 flex items-center justify-between text-xs">
                      <div className="space-y-1 min-w-0 pr-2">
                        <p className="font-medium text-foreground truncate">{item.title || item.product_name || "Item"}</p>
                        <p className="text-muted-foreground font-mono tabular-nums">{item.quantity || 1}x {formatMoney(item.unit_price_cents || item.price_cents || 0)}</p>
                      </div>
                      <span className="font-bold font-mono tabular-nums text-foreground shrink-0">
                        {formatMoney((item.quantity || 1) * (item.unit_price_cents || item.price_cents || 0))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Total & Pagamento */}
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between text-xs">
                <div>
                  <span className="text-muted-foreground">Forma de Pagamento:</span>
                  <p className="font-semibold text-foreground uppercase">{selectedOrderDetail.payment_method || "Não especificado"}</p>
                </div>
                <div className="text-right">
                  <span className="text-muted-foreground">Valor Total:</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-foreground">
                    {formatMoney(selectedOrderDetail.total_cents)}
                  </p>
                </div>
              </div>

              {/* Ações no Sheet */}
              <div className="pt-2 flex flex-col gap-2">
                <Button
                  asChild
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/pedidos/$id" params={{ id: selectedOrderDetail.id }}>
                    <Eye className="size-4" />
                    <span>Ver Ficha Completa 360</span>
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 border-border focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link to="/workspace/pedidos/$id/recibo" params={{ id: selectedOrderDetail.id }} target="_blank">
                    <ReceiptText className="size-4" />
                    <span>Imprimir Recibo / Comprovante</span>
                  </Link>
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

  {selectedShippingLabelOrderId && (
 <ShippingLabelModal
 orderId={selectedShippingLabelOrderId}
 isOpen={!!selectedShippingLabelOrderId}
 onClose={() => setSelectedShippingLabelOrderId(null)}
 onDispatchSuccess={() => {
 router.invalidate();
 }}
 />
 )}

      {/* Bottom Sheet de Filtros no Mobile (Omni-Hub ERP) */}
      <FilterBottomSheet
        open={isChannelSheetOpen}
        onOpenChange={setIsChannelSheetOpen}
        title="Filtrar por Canal"
        filters={[
          {
            id: "channel",
            label: "Canal de Venda",
            value: channelFilter,
            defaultValue: "all",
            onChange: (val) => setChannelFilter(val),
            options: [
              { label: "Todos os Canais", value: "all" },
              { label: "App Waesy", value: "waesy_app" },
              { label: "WhatsApp", value: "whatsapp" },
              { label: "Mercado Livre", value: "mercadolivre" },
              { label: "iFood", value: "ifood" },
              { label: "Shopee", value: "shopee" },
              { label: "Amazon", value: "amazon" },
              { label: "Magalu", value: "magalu" },
              { label: "Loja Online", value: "online_store" },
              { label: "Balcão / PDV", value: "pos" },
            ],
          },
        ]}
      />
 </div>
 );
}
