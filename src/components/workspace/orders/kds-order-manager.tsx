import { Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ChefHat, Clock, CheckCircle2, Bike, PackageSearch, Maximize, Printer, FileText, MessageCircle, AlertTriangle, TrendingUp, Activity, Kanban, LayoutDashboard, Users, UtensilsCrossed, MapPin, Phone, Navigation, History, Truck, UserCheck } from "lucide-react";

import { getRealtimeChannel } from "@/services/realtime-channel";
import { listOrders, updateOrderStatus } from "@/services/order.functions";
import { assignOrderCourier } from "@/services/kitchen-prep.functions";
import { listDrivers } from "@/services/shipping.functions";
import { formatMoney } from "@/lib/money";
import { playNewOrderAlert, unlockAudioContext } from "@/lib/audio-chimes";
import { formatDateTime } from "@/lib/datetime";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { getStoreSettings } from "@/services/store.functions";


function playOrderChime() {
  playNewOrderAlert();
}

export function KDSPage({
  initialOrdersProp,
  storeProp,
  storeIdProp,
  embedded = false,
  onOpenShippingLabel,
  onGenerateContract,
}: {
  initialOrdersProp?: any[];
  storeProp?: any;
  storeIdProp?: string | null;
  embedded?: boolean;
  onOpenShippingLabel?: (orderId: string) => void;
  onGenerateContract?: (orderId: string) => void;
} = {}) {
  const { isCompact: isMobile } = useWindowSizeClass();
  const router = useRouter();
  const initialOrders = initialOrdersProp ?? [];
  const store = storeProp ?? null;
  const storeId = storeIdProp ?? store?.id ?? null;
  const [orders, setOrders] = useState<any[]>(initialOrders);

  useEffect(() => {
    if (Array.isArray(initialOrdersProp)) {
      setOrders(initialOrdersProp);
    }
  }, [initialOrdersProp]);
 const [viewMode, setViewMode] = useState<"kanban" | "live_dashboard">("kanban");
 const [alertModalOpen, setAlertModalOpen] = useState(false);
 const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

 // Estados de Abas Operacionais (Agora vs Agendados) e Filtros Omnichannel
 const [timingTab, setTimingTab] = useState<"now" | "scheduled">("now");
 const [channelFilter, setChannelFilter] = useState<string>("all");
 const [searchQuery, setSearchQuery] = useState<string>("");
 const [sheetTab, setSheetTab] = useState<"details" | "customer" | "history">("details");
 const [courierModalOpen, setCourierModalOpen] = useState(false);
 const [orderToDispatch, setOrderToDispatch] = useState<any | null>(null);
 const [selectedCourierType, setSelectedCourierType] = useState<"waesy_go" | "own_fleet" | "customer_pickup">("waesy_go");
 const [selectedDriverId, setSelectedDriverId] = useState<string>("");

 const { data: drivers = [], isLoading: isLoadingDrivers } = useQuery({
   queryKey: ["delivery-drivers-gestor"],
   queryFn: () => listDrivers().catch(() => []),
 });

 const { nowCount, scheduledCount } = useMemo(() => {
 let now = 0;
 let sched = 0;
 for (const o of orders) {
 const isSched = Boolean(o.is_scheduled || (o.scheduled_for && new Date(o.scheduled_for).getTime() > Date.now()));
 if (isSched) sched++;
 else now++;
 }
 return { nowCount: now, scheduledCount: sched };
 }, [orders]);

 const getChannelInfo = (order: any) => {
  const ch = String(order.channel_origin || order.origin_channel || "").toLowerCase();
  if (ch === "ifood") {
    return { label: "iFood", color: "bg-destructive/10 text-destructive border-destructive/30" };
  }
  if (ch === "99food") {
    return { label: "99Food", color: "bg-warning/10 text-warning-strong border-warning/30" };
  }
  if (ch === "tridelivery") {
    return { label: "TriDelivery", color: "bg-warning/10 text-warning-strong border-warning/30" };
  }
  if (ch === "amoofertas") {
    return { label: "Amo Ofertas", color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30" };
  }
  if (ch === "amodelivery") {
    return { label: "Amo Delivery", color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30" };
  }
  if (ch === "rappi") {
    return { label: "Rappi", color: "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/30" };
  }
  if (ch === "aiqfome") {
    return { label: "aiqfome", color: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/30" };
  }
  if (ch === "whatsapp") {
    return { label: "WhatsApp", color: "bg-success/10 text-success border-success/30" };
  }
  if (order.origin_type === "table" || order.table_identifier) {
    return {
      label: `Mesa ${order.table_identifier || ""}`,
      color: "bg-info/10 text-info border-info/30",
    };
  }
  if (order.origin_type === "counter" || order.shipping_method === "pickup") {
    return { label: "Balcão", color: "bg-warning/10 text-warning-strong border-warning/30" };
  }
  return { label: "Cardápio Próprio", color: "bg-primary/10 text-primary border-primary/30" };
 };

 const delayedOrders = useMemo(() => {
 return orders.filter(
 (o) =>
 !["delivered", "completed", "cancelled"].includes(o.status) &&
 Math.floor((Date.now() - new Date(o.created_at).getTime()) / 60000) > 30,
 );
 }, [orders]);

 const kpis = useMemo(() => {
 const completed = orders.filter((o) => ["delivered", "completed"].includes(o.status));
 const active = orders.filter(
 (o) => !["delivered", "completed", "cancelled"].includes(o.status),
 );
 const cancelled = orders.filter((o) => ["cancelled", "refunded"].includes(o.status));
 const revenue = completed.reduce((acc, o) => acc + (o.total_cents || 0), 0);
 const avgTicket = completed.length > 0 ? Math.round(revenue / completed.length) : 0;

 const prepDurations: number[] = [];
 const deliveryDurations: number[] = [];
 for (const o of orders) {
   if (o.prep_started_at && (o.ready_at || o.shipped_at)) {
     const startMs = new Date(o.prep_started_at).getTime();
     const endMs = new Date(o.ready_at || o.shipped_at).getTime();
     const mins = Math.round((endMs - startMs) / 60000);
     if (mins > 0 && mins <= 240) prepDurations.push(mins);
   }
   if (o.created_at && o.delivered_at) {
     const startMs = new Date(o.created_at).getTime();
     const endMs = new Date(o.delivered_at).getTime();
     const mins = Math.round((endMs - startMs) / 60000);
     if (mins > 0 && mins <= 360) deliveryDurations.push(mins);
   }
 }

 const avgPrepTime =
   prepDurations.length > 0
     ? Math.round(prepDurations.reduce((a, b) => a + b, 0) / prepDurations.length)
     : null;
 const avgDeliveryTime =
   deliveryDurations.length > 0
     ? Math.round(deliveryDurations.reduce((a, b) => a + b, 0) / deliveryDurations.length)
     : null;

 return {
 total: orders.length,
 completed: completed.length,
 active: active.length,
 cancelled: cancelled.length,
 revenue,
 avgTicket,
 avgPrepTime,
 avgDeliveryTime,
 };
 }, [orders]);

 const topProducts = useMemo(() => {
 const map: Record<string, { title: string; count: number; totalCents: number }> = {};
 for (const ord of orders) {
 if (ord.order_items && Array.isArray(ord.order_items)) {
 for (const item of ord.order_items) {
 const name = item.product_title || "Item";
 if (!map[name]) map[name] = { title: name, count: 0, totalCents: 0 };
 map[name].count += item.qty || 1;
 map[name].totalCents += item.total_cents || 0;
 }
 }
 }
 return Object.values(map)
 .sort((a, b) => b.count - a.count)
 .slice(0, 5);
 }, [orders]);

 const channelStats = useMemo(() => {
 const map: Record<string, { label: string; count: number; totalCents: number }> = {};
 for (const ord of orders) {
 const ch = getChannelInfo(ord).label;
 if (!map[ch]) map[ch] = { label: ch, count: 0, totalCents: 0 };
 map[ch].count++;
 map[ch].totalCents += ord.total_cents || 0;
 }
 return Object.values(map).sort((a, b) => b.count - a.count);
 }, [orders]);  useEffect(() => {
    const handleUnlock = () => {
      unlockAudioContext();
      setAudioUnlocked(true);
    };
    document.addEventListener("click", handleUnlock, { once: true });
    return () => document.removeEventListener("click", handleUnlock);
  }, []);

 function playOrderChime() {
   playNewOrderAlert();
 }

 // Supabase Realtime WebSockets Listener
 useEffect(() => {
 if (!storeId) return;
 const { channel, unsubscribe } = getRealtimeChannel("orders-kds-realtime");
 if (!channel) return;
 channel
 .on(
 "postgres_changes",
 { event: "*", schema: "public", table: "orders", filter: `store_id=eq.${storeId}` },
 async (payload: any) => {
 if (payload.eventType === "INSERT") {
 playOrderChime();
 toast.success(`Novo pedido #${(payload.new as any).id?.slice(0, 6)} recebido na cozinha!`);
 const newOrder = payload.new;
 if (!["draft", "cancelled", "refunded"].includes(newOrder.status)) {
 setOrders((prev) => {
 if (prev.some((o) => o.id === newOrder.id)) return prev;
 return [...prev, newOrder];
 });
 }
 } else if (payload.eventType === "UPDATE") {
 const updatedOrder = payload.new;
 setOrders((prev) => {
 if (["draft", "cancelled", "refunded"].includes(updatedOrder.status)) {
 return prev.filter((o) => o.id !== updatedOrder.id);
 }
 const exists = prev.some((o) => o.id === updatedOrder.id);
 if (exists) {
 return prev.map((o) => (o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o));
 } else {
 return [...prev, updatedOrder];
 }
 });
 }
 },
 )
 .subscribe(async (status: string) => {
 if (status === "SUBSCRIBED") {
 // Catch-up sync: preenche gap de pedidos se o socket reconectar após queda
 try {
 const freshRes = await listOrders();
 const freshActive = (freshRes || []).filter((o: any) => !["draft", "cancelled", "refunded"].includes(o.status));
 setOrders(freshActive);
 } catch (err) {
 console.error("Erro ao sincronizar KDS:", err);
 }
 }
 });

 return () => {
 unsubscribe();
 };
  }, [storeId]);

 const toggleFullscreen = () => {
 if (!document.fullscreenElement) {
 document.documentElement.requestFullscreen().then(() => setIsFullscreen(true));
 } else {
 if (document.exitFullscreen) {
 document.exitFullscreen().then(() => setIsFullscreen(false));
 }
 }
 };

 useEffect(() => {
 const onFullscreenChange = () => {
 setIsFullscreen(!!document.fullscreenElement);
 };
 document.addEventListener("fullscreenchange", onFullscreenChange);
 return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
 }, []);

 const handleStatusChange = async (e: React.MouseEvent, orderId: string, newStatus: string) => {
 e.stopPropagation(); // Previne abrir o detalhe ao clicar na ação rápida
 const res = await updateOrderStatus({ data: { orderId, status: newStatus as any } });
 if (res?.status === "ok") {
 toast.success("Status atualizado!");
 setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
 if (selectedOrder && selectedOrder.id === orderId) {
 setSelectedOrder((prev: any) => ({ ...prev, status: newStatus }));
 }
 } else {
 toast.error("Erro ao atualizar o pedido");
 }
 };

 const handleConfirmDispatch = async () => {
   if (!orderToDispatch) return;
   const driverObj = (drivers as any[]).find((d) => d.id === selectedDriverId);
   try {
     const res = await assignOrderCourier({
       data: {
         orderId: orderToDispatch.id,
         courierType: selectedCourierType,
         driverId: selectedCourierType === "own_fleet" ? selectedDriverId : undefined,
         driverName: selectedCourierType === "own_fleet" ? driverObj?.name : "Waesy Go Express",
       },
     });
     if (res?.success) {
       toast.success(
         selectedCourierType === "customer_pickup"
           ? "Pedido marcado para retirada no balcão!"
           : selectedCourierType === "waesy_go"
           ? "Chamado Waesy Go aberto! (R$ 0,99 taxa fixa)"
           : `Despachado com ${driverObj?.name || "Entregador da Loja"}!`
       );
       setOrders((prev) =>
         prev.map((o) =>
           o.id === orderToDispatch.id
             ? {
                 ...o,
                 status: "shipped",
                 shipping_method: selectedCourierType === "customer_pickup" ? "pickup" : "delivery",
                 assigned_driver_id: selectedDriverId || null,
               }
             : o
         )
       );
       if (selectedOrder && selectedOrder.id === orderToDispatch.id) {
         setSelectedOrder((prev: any) => ({
           ...prev,
           status: "shipped",
           shipping_method: selectedCourierType === "customer_pickup" ? "pickup" : "delivery",
         }));
       }
       setCourierModalOpen(false);
       setOrderToDispatch(null);
     }
   } catch (err: any) {
     toast.error(err.message || "Erro ao despachar pedido.");
   }
 };

 const handleMarkReadyForPickup = async (order: any) => {
   try {
     const res = await assignOrderCourier({
       data: {
         orderId: order.id,
         courierType: "customer_pickup",
       },
     });
     if (res?.success) {
       toast.success("Pedido pronto para retirada no balcão!");
       setOrders((prev) =>
         prev.map((o) => (o.id === order.id ? { ...o, status: "shipped", shipping_method: "pickup" } : o))
       );
       if (selectedOrder && selectedOrder.id === order.id) {
         setSelectedOrder((prev: any) => ({ ...prev, status: "shipped", shipping_method: "pickup" }));
       }
     }
   } catch (err: any) {
     toast.error(err.message || "Erro ao marcar retirada.");
   }
 };

 const handlePrint = () => {
 window.print();
 };

 const handleNotifyCustomerWhatsApp = (order: any, e?: React.MouseEvent) => {
 if (e) e.stopPropagation();
 const phone = order.customer_snapshot?.phone || order.customer?.phone;
 if (!phone) {
 toast.error("Este cliente não possui telefone/WhatsApp cadastrado.");
 return;
 }

 const cleanPhone = phone.replace(/\D/g, "");
 const intlPhone = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
 const orderNum = order.id.split("-")[0].toUpperCase();
 const clientName = order.customer_snapshot?.name || order.customer?.name || "Cliente";

 let statusMsg = "seu pedido foi recebido e já está na fila de preparo da nossa cozinha!";
 if (order.status === "processing") {
 statusMsg = "seu pedido está sendo preparado com todo carinho pela nossa equipe!";
 } else if (order.status === "shipped") {
 statusMsg = order.shipping_method === "pickup"
 ? "seu pedido já está pronto e aguardando você para retirada no balcão!"
 : "seu pedido acabou de sair para entrega com nosso entregador!";
 } else if (order.status === "delivered") {
 statusMsg = "seu pedido foi entregue! Bom apetite e muito obrigado pela preferência!";
 }

 const message = `Olá, ${clientName}! Passando para avisar que o Pedido #${orderNum} foi atualizado: ${statusMsg}`;
 const url = `https://wa.me/${intlPhone}?text=${encodeURIComponent(message)}`;
 window.open(url, "_blank");
 };

 const columns = [
 {
 id: "paid",
 title: "Novos (Pendentes)",
 icon: <PackageSearch className="size-5" />,
 color: "bg-info/10 text-info border-info/20",
 nextStatus: "processing",
 nextLabel: "Iniciar Preparo",
 },
 {
 id: "processing",
 title: "Em Preparo",
 icon: <ChefHat className="size-5" />,
 color: "bg-warning/10 text-warning border-warning/20",
 nextStatus: "shipped",
 nextLabel: "Pronto p/ Entrega",
 },
 {
 id: "shipped",
 title: "Despacho & Retirada",
 icon: <Bike className="size-5" />,
 color: "bg-secondary text-secondary-foreground border-border",
 nextStatus: "delivered",
 nextLabel: "Finalizar (Entregue)",
 },
 {
 id: "delivered",
 title: "Concluídos",
 icon: <CheckCircle2 className="size-5" />,
 color: "bg-success/10 text-success border-success/20",
 nextStatus: null,
 nextLabel: null,
 },
 ];

 return (
 <NicheOperationalGuard
 targetNiche="gastronomy"
 toolTitle="KDS Cozinha"
 toolDescription="O painel KDS (Kitchen Display System) em tempo real, com divisão de praças e tempos de cocção, é projetado especificamente para restaurantes e delivery de alimentação."
 store={store}
 >
 <div className={embedded && !isFullscreen ? "bg-card rounded-xl border border-border/80 flex flex-col overflow-hidden text-foreground" : "fixed inset-0 z-50 bg-background flex flex-col h-screen overflow-hidden text-foreground"}>
 {/* Estilos de Impressão (Bobina 80mm) */}
 <style>{`
 @media print {
 body * {
 visibility: hidden;
 }
 #printable-receipt, #printable-receipt * {
 visibility: visible;
 }
 #printable-receipt {
 position: absolute;
 left: 0;
 top: 0;
 width: 80mm;
 padding: 0;
 margin: 0;
 font-family: monospace;
 color: black;
 background: white;
 }
 .no-print {
 display: none;
 }
 }
 `}</style>

 {/* Topbar */}
 <header className="flex-none h-16 bg-card px-4 flex items-center justify-between no-print">
 <div className="flex items-center gap-4">
 {!isFullscreen && !embedded && (
 <Button variant="ghost" size="icon" asChild>
 <Link to="/workspace/pedidos">
 <ArrowLeft className="size-5" />
 </Link>
 </Button>
 )}
 <div>
 <div className="flex items-center gap-2">
 <h1 className="text-lg font-black tracking-tight leading-none">Gestor de Pedidos</h1>
 <Badge variant="outline" className="text-xs text-muted-foreground/75 uppercase font-mono bg-muted text-muted-foreground border-border/80">
 Balcão e Atendimento
 </Badge>
 </div>
 <p suppressHydrationWarning className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
 <Clock className="size-3" /> Atualizado em {new Date().toLocaleTimeString()}
 </p>
 </div>
 </div>
 <div className="flex items-center gap-2">
 <div className="flex items-center bg-muted/50 p-1 rounded-lg border border-border/80">
 <Button
 variant={viewMode === "kanban" ? "default" : "ghost"}
 size="sm"
 onClick={() => setViewMode("kanban")}
 className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs font-bold rounded-lg gap-2"
 >
 <Kanban className="size-3.5" />
 Quadro Kanban
 </Button>
 <Button
 variant={viewMode === "live_dashboard" ? "default" : "ghost"}
 size="sm"
 onClick={() => setViewMode("live_dashboard")}
 className="h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs font-bold rounded-lg gap-2"
 >
 <LayoutDashboard className="size-3.5" />
 Live Dashboard
 </Button>
 </div>

 <Button
 variant="outline"
 size="sm"
 asChild
 className="gap-2 text-xs font-bold bg-primary/5 text-primary border-primary/20 hover:bg-primary/10"
 >
 <Link to="/workspace/pdv/cozinha">
 <ChefHat className="size-3.5" />
 Abrir KDS Cozinha
 </Link>
 </Button>
        {!audioUnlocked && (
          <Badge
            variant="warning"
            className="cursor-pointer text-xs select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning"
            tabIndex={0}
            role="button"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                unlockAudioContext();
                setAudioUnlocked(true);
              }
            }}
            onClick={() => {
              unlockAudioContext();
              setAudioUnlocked(true);
            }}
          >
            Ativar Áudio
          </Badge>
        )}
 <Button variant="outline" size="sm" onClick={toggleFullscreen} className="h-11 min-h-11 sm:h-9 px-3 gap-2 text-xs font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
 <Maximize className="size-3.5" />
 {isFullscreen ? "Sair" : "Tela Cheia"}
 </Button>
 </div>
 </header>

 {/* Subheader: Abas Operacionais (Agora vs Agendados), Filtros Omnichannel & Busca Instantânea */}
 <div className="flex-none bg-card border-b border-border/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
 {/* Abas Agora vs Agendados */}
 <div className="flex items-center gap-2 bg-muted/50 p-1 rounded-lg border border-border/70">
 <button
 type="button"
 onClick={() => setTimingTab("now")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 px-3 rounded-lg text-xs font-bold transition-colors duration-200 flex items-center gap-2 cursor-pointer",
 timingTab === "now"
 ? "bg-background text-foreground shadow-2xs"
 : "text-muted-foreground hover:text-foreground",
 )}
 >
 <span>Agora</span>
 <Badge variant="secondary" className="font-mono text-xs text-muted-foreground/75 px-2 py-0 h-4">
 {nowCount}
 </Badge>
 </button>

 <button
 type="button"
 onClick={() => setTimingTab("scheduled")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "px-3 py-2 rounded-lg text-xs font-bold transition-colors duration-200 flex items-center gap-2 cursor-pointer",
 timingTab === "scheduled"
 ? "bg-background text-foreground shadow-2xs"
 : "text-muted-foreground hover:text-foreground",
 )}
 >
 <span>Agendados</span>
 <Badge variant="secondary" className="font-mono text-xs text-muted-foreground/75 px-2 py-0 h-4">
 {scheduledCount}
 </Badge>
 </button>
 </div>

 {/* Chips de Canais Omnichannel */}
 {/* design-lint-ignore DL-30 reason:"Barra horizontal de chips de canais com scroll tátil elástico" expiry:"2027-10-30" */}
 <div className="flex items-center gap-1 overflow-x-auto scroll-area-carousel no-scrollbar py-1">
 {[
 { id: "all", label: "Todos os Canais" },
 { id: "ifood", label: "iFood" },
 { id: "99food", label: "99Food" },
 { id: "tridelivery", label: "TriDelivery" },
 { id: "amoofertas", label: "Amo Ofertas" },
 { id: "amodelivery", label: "Amo Delivery" },
 { id: "rappi", label: "Rappi" },
 { id: "aiqfome", label: "aiqfome" },
 { id: "whatsapp", label: "WhatsApp" },
 { id: "web", label: "Cardápio Próprio" },
 { id: "delivery", label: "Delivery" },
 { id: "counter", label: "Balcão / Mesa" },
 ].map((ch) => (
 <button
 key={ch.id}
 type="button"
 onClick={() => setChannelFilter(ch.id)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border flex items-center justify-center",
 channelFilter === ch.id
 ? "bg-foreground text-background border-foreground"
 : "bg-background text-muted-foreground border-border hover:text-foreground hover:border-foreground/40",
 )}
 >
 {ch.label}
 </button>
 ))}
 </div>

 {/* Campo de Busca Rápida */}
 <div className="relative w-full sm:w-64">
 <Input
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 placeholder="Buscar cliente, pedido, rua..."
 className="h-11 min-h-11 sm:h-9 text-xs rounded-lg pl-3 pr-8 bg-background border-border/80"
 />
 {searchQuery && (
 <button
 type="button"
 onClick={() => setSearchQuery("")}
 className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 
 </button>
 )}
 </div>
 </div>

 {/* Alerta Inteligente de SLA Operacional (Tempo Real) */}
 {delayedOrders.length > 0 && (
 <div className="bg-rose-500/10 border-b border-rose-500/30 px-4 py-3 flex items-center justify-between text-xs text-rose-700 dark:text-rose-400 no-print">
 <div className="flex items-center gap-2 font-bold">
 <AlertTriangle className="size-4 text-rose-500 animate-bounce motion-reduce:animate-none" />
 <span>
 Atenção Operacional: {delayedOrders.length} pedido(s) ultrapassou(aram) o tempo ideal de preparo (&gt;30min)!
 </span>
 </div>
 <button
 type="button"
 onClick={() => setAlertModalOpen(true)}
 className="font-bold underline hover:text-rose-900 dark:hover:text-rose-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 Intervir e Avisar Cozinha / Cliente
 </button>
 </div>
 )}

 {/* Live Dashboard Operacional ou Kanban Board */}
 {viewMode === "live_dashboard" ? (
 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-4 sm:p-6 space-y-6 bg-muted/20 no-print">
 {/* 8 KPIs do Turno Operacional */}
 <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground uppercase">Total Pedidos</span>
 <p className="text-2xl font-black text-foreground font-mono">{kpis.total}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-success uppercase">Concluídos</span>
 <p className="text-2xl font-black text-success font-mono">{kpis.completed}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-blue-600 uppercase">Em Fila</span>
 <p className="text-2xl font-black text-blue-600 font-mono">{kpis.active}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-rose-600 uppercase">Cancelados</span>
 <p className="text-2xl font-black text-rose-600 font-mono">{kpis.cancelled}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground uppercase">Faturamento</span>
 <p className="text-lg font-black text-foreground font-mono truncate">{formatMoney(kpis.revenue)}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground uppercase">Ticket Médio</span>
 <p className="text-lg font-black text-foreground font-mono truncate">{formatMoney(kpis.avgTicket)}</p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-warning-strong uppercase">TMP (Preparo)</span>
 <p className="text-xl font-black text-foreground font-mono tabular-nums">
   {kpis.avgPrepTime != null ? `${kpis.avgPrepTime}m` : "--"}
 </p>
 </div>
 <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
 <span className="text-xs text-muted-foreground/75 font-bold text-info uppercase">TME (Entrega)</span>
 <p className="text-xl font-black text-foreground font-mono tabular-nums">
   {kpis.avgDeliveryTime != null ? `${kpis.avgDeliveryTime}m` : "--"}
 </p>
 </div>
 </div>

 {/* Tabela de Operações ao Vivo */}
 <div className="rounded-lg border border-border bg-card overflow-hidden">
 <div className="p-4 border-b border-border/80 flex items-center justify-between">
 <div>
 <h3 className="text-sm font-bold text-foreground">Gestor de Pedidos</h3>
 <p className="text-xs text-muted-foreground">Monitoramento segundo a segundo para eliminação de gargalos operacionais</p>
 </div>
 <Badge variant="outline" className="font-mono text-xs font-bold bg-muted/40">
 {orders.length} pedidos hoje
 </Badge>
 </div>

 {isMobile ? (
 /* ── Visualização Móvel: Cards Verticais Ergonômicos (Apple HIG / Paradigma Clean) ── */
 <div className="divide-y divide-border/60">
 {orders.map((ord) => {
 const elapsed = Math.floor((Date.now() - new Date(ord.created_at).getTime()) / 60000);
 const isLate = elapsed > 30 && !["delivered", "completed", "cancelled"].includes(ord.status);
 const ch = getChannelInfo(ord);

 return (
 <div
    key={ord.id}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setSelectedOrder(ord);
      }
    }}
    onClick={() => setSelectedOrder(ord)}
    className="p-4 space-y-3 bg-card hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
  >
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <span className="font-mono font-bold text-sm text-foreground">
 #{ord.id.split("-")[0].toUpperCase()}
 </span>
 <Badge variant="outline" className={cn("text-xs text-muted-foreground/75 font-bold border", ch.color)}>
 {ch.label}
 </Badge>
 </div>
 <Badge variant="secondary" className="text-xs text-muted-foreground/75 uppercase font-bold">
 {ord.status}
 </Badge>
 </div>

 <div className="flex items-center justify-between gap-2">
 <p className="text-sm font-semibold text-foreground truncate">
 {ord.customer_snapshot?.name || ord.customer?.name || "Cliente Avulso"}
 </p>
 <span className="font-mono font-bold text-base text-foreground shrink-0">
 {formatMoney(ord.total_cents)}
 </span>
 </div>

 <div className="space-y-2 pt-1">
 <div className="flex items-center justify-between text-xs font-mono">
 <span className={isLate ? "text-rose-500 font-bold" : "text-muted-foreground"}>
 {elapsed} min {isLate && "• ATRASO"}
 </span>
 <span className="text-muted-foreground">Meta: 30 min</span>
 </div>
 <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
 <div
 className={cn(
 "h-full transition-colors duration-200",
 isLate ? "bg-destructive" : elapsed > 20 ? "bg-warning" : "bg-primary",
 )}
 style={{ width: `${Math.min(100, Math.round((elapsed / 30) * 100))}%` }}
 />
 </div>
 </div>

 <div /* design-lint-ignore DL-15 reason:"Conteiner nao interativo; onClick apenas isola propagacao de evento" expiry:"2027-12-31" */ className="flex items-center gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
 {(ord.customer_snapshot?.phone || ord.customer?.phone) && (
 <Button
 size="icon"
 variant="outline"
 title="Avisar cliente WhatsApp"
 onClick={(e) => handleNotifyCustomerWhatsApp(ord, e)}
 className="h-11 min-h-11 min-w-11 sm:h-9 sm:min-h-9 sm:min-w-9 size-11 sm:size-9 rounded-lg text-primary border-primary/30 hover:bg-primary/10 cursor-pointer shrink-0"
 >
 <MessageCircle className="size-4" />
 </Button>
 )}
 <Button
 size="sm"
 variant="outline"
 onClick={() => setSelectedOrder(ord)}
 className="flex-1 h-11 sm:h-9 rounded-lg text-xs font-bold cursor-pointer"
 >
 Ver Detalhes
 </Button>
 </div>
 </div>
 );
 })}
 </div>

 ) : (
 /* ── Visualização Desktop: Tabela Analítica de Alta Densidade ── */
 <div>
 <Table>
 <TableHeader>
 <TableRow className="bg-muted/30">
 <TableHead>Pedido</TableHead>
 <TableHead>Canal</TableHead>
 <TableHead>Cliente</TableHead>
 <TableHead>Valor</TableHead>
 <TableHead>Status</TableHead>
 <TableHead className="w-56">Tempo</TableHead>
 <TableHead className="text-right">Ações</TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {orders.map((ord) => {
 const elapsed = Math.floor((Date.now() - new Date(ord.created_at).getTime()) / 60000);
 const isLate = elapsed > 30 && !["delivered", "completed", "cancelled"].includes(ord.status);
 const ch = getChannelInfo(ord);

 return (
 <TableRow
    key={ord.id}
    tabIndex={0}
    role="row"
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setSelectedOrder(ord);
      }
    }}
    className="cursor-pointer hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    onClick={() => setSelectedOrder(ord)}
  >
 <TableCell className="font-mono font-bold text-xs">
 #{ord.id.split("-")[0].toUpperCase()}
 </TableCell>
 <TableCell>
 <Badge variant="outline" className={cn("text-xs text-muted-foreground/75 font-bold border", ch.color)}>
 {ch.label}
 </Badge>
 </TableCell>
 <TableCell className="text-xs font-medium">
 {ord.customer_snapshot?.name || ord.customer?.name || "Cliente Avulso"}
 </TableCell>
 <TableCell className="font-mono font-bold text-xs">
 {formatMoney(ord.total_cents)}
 </TableCell>
 <TableCell>
 <Badge variant="secondary" className="text-xs text-muted-foreground/75 uppercase font-bold">
 {ord.status}
 </Badge>
 </TableCell>
 <TableCell>
 <div className="space-y-1">
 <div className="flex items-center justify-between text-xs text-muted-foreground/75 font-mono">
 <span className={isLate ? "text-rose-500 font-bold" : "text-muted-foreground"}>
 {elapsed} min {isLate && "• ATRASO"}
 </span>
 <span className="text-muted-foreground">Meta: 30 min</span>
 </div>
 <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden">
 <div
 className={cn(
 "h-full transition-colors duration-200",
 isLate ? "bg-destructive" : elapsed > 20 ? "bg-warning" : "bg-primary",
 )}
 style={{ width: `${Math.min(100, Math.round((elapsed / 30) * 100))}%` }}
 />
 </div>
 </div>
 </TableCell>
 <TableCell className="text-right focus-visible:outline-none" onClick={(e) => e.stopPropagation()}>
 <div className="flex items-center justify-end gap-2">
 {(ord.customer_snapshot?.phone || ord.customer?.phone) && (
 <Button
 size="icon"
 variant="ghost"
 title="Avisar cliente WhatsApp"
 onClick={(e) => handleNotifyCustomerWhatsApp(ord, e)}
 className="h-11 min-h-11 min-w-11 sm:h-9 sm:min-h-9 sm:min-w-9 size-11 sm:size-9 rounded-lg text-primary hover:bg-primary/10 cursor-pointer"
 >
 <MessageCircle className="size-4" />
 </Button>
 )}
 <Button
 size="sm"
 variant="outline"
 onClick={() => setSelectedOrder(ord)}
 className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-bold cursor-pointer"
 >
 Detalhes
 </Button>
 </div>
 </TableCell>
 </TableRow>
 );
 })}
 </TableBody>
 </Table>
 </div>
 )}
 </div>

 {/* Relatórios de Curva ABC & Canais do Turno (Diggy / Food Intelligence) */}
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
 {/* Mais Vendidos */}
 <div className="p-5 rounded-lg border border-border bg-card space-y-3">
 <div className="flex items-center justify-between">
 <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">
 Top 5 Mais Vendidos do Turno
 </h4>
 <Badge variant="outline" className="text-xs text-muted-foreground/75 font-mono">
 Curva ABC
 </Badge>
 </div>

 {topProducts.length === 0 ? (
 <p className="text-xs text-muted-foreground py-4 text-center">
 Aguardando pedidos concluídos para consolidação do ranking.
 </p>
 ) : (
 <div className="space-y-2">
 {topProducts.map((prod, idx) => (
 <div key={prod.title} className="flex items-center justify-between p-2 rounded-lg bg-muted/20 text-xs">
 <div className="flex items-center gap-2">
 <span className="size-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs text-muted-foreground/75 font-mono">
 {idx + 1}
 </span>
 <span className="font-semibold text-foreground">{prod.title}</span>
 </div>
 <div className="flex items-center gap-3 font-mono">
 <span className="text-muted-foreground">{prod.count} un</span>
 <span className="font-bold text-foreground">{formatMoney(prod.totalCents)}</span>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>

 {/* Vendas por Canal / Método */}
 <div className="p-5 rounded-lg border border-border bg-card space-y-3">
 <div className="flex items-center justify-between">
 <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">
 Vendas por Canal de Origem
 </h4>
 <Badge variant="outline" className="text-xs text-muted-foreground/75 font-mono">
 Omnichannel
 </Badge>
 </div>

 {channelStats.length === 0 ? (
 <p className="text-xs text-muted-foreground py-4 text-center">
 Nenhuma venda registrada no turno atual.
 </p>
 ) : (
 <div className="space-y-2">
 {channelStats.map((st) => (
 <div key={st.label} className="flex items-center justify-between p-2 rounded-lg bg-muted/20 text-xs">
 <span className="font-semibold text-foreground">{st.label}</span>
 <div className="flex items-center gap-3 font-mono">
 <span className="text-muted-foreground">{st.count} pedido(s)</span>
 <span className="font-bold text-foreground">{formatMoney(st.totalCents)}</span>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 </div>
 ) : (
 /* Kanban Board */
 <main /* design-lint-ignore DL-30 reason:"Quadro Kanban de pedidos com colunas de rolagem horizontal contínua" expiry:"2027-10-30" */ className="flex-1 min-h-0 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban waesy-kanban-strip p-4 flex gap-4 bg-muted/30 no-print">
 {columns.map((col) => {
 const isPrepCol = col.id === "processing";
 const colOrders = orders
 .filter((o) => {
 // 1. Status da coluna
 const matchesStatus = isPrepCol
 ? o.status === "processing" || o.status === "kitchen_prep"
 : o.status === col.id;
 if (!matchesStatus) return false;

 // 2. Aba Agora vs Agendados
 const isSched = Boolean(o.is_scheduled || (o.scheduled_for && new Date(o.scheduled_for).getTime() > Date.now()));
 if (timingTab === "now" && isSched) return false;
 if (timingTab === "scheduled" && !isSched) return false;

 // 3. Filtro por canal
 if (channelFilter !== "all") {
 const orderChannel = String(o.channel_origin || o.origin_channel || "").toLowerCase();
 if (channelFilter === "counter") {
 const isCounter = o.origin_type === "counter" || o.origin_type === "table" || o.shipping_method === "pickup" || o.table_identifier;
 if (!isCounter) return false;
 } else if (channelFilter === "delivery") {
 if (o.shipping_method !== "delivery") return false;
 } else if (channelFilter === "web") {
 const isOwnMenu =
 !orderChannel ||
 ["web", "waesy_app", "vitrine_online", "direct_link"].includes(orderChannel);
 if (!isOwnMenu || o.origin_type === "counter" || o.origin_type === "table") return false;
 } else if (orderChannel !== channelFilter) {
 return false;
 }
 }

 // 4. Busca
 if (searchQuery.trim()) {
 const q = searchQuery.toLowerCase().trim();
 const ordNum = (o.public_token || o.id || "").toLowerCase();
 const cName = (o.customer_snapshot?.name || o.customer?.name || "").toLowerCase();
 const cPhone = o.customer_snapshot?.phone || o.customer?.phone || "";
 const addr = (o.shipping_address?.street || "").toLowerCase();
 if (!ordNum.includes(q) && !cName.includes(q) && !cPhone.includes(q) && !addr.includes(q)) {
 return false;
 }
 }

 return true;
 })
 .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

 return (
 <div key={col.id} className="flex-shrink-0 w-88 min-h-0 h-full rounded-2xl border border-border/50 bg-muted/35 dark:bg-muted/25 flex flex-col overflow-hidden">
 <div
 className="px-4 py-3 border-b border-border/40 flex items-center justify-between shrink-0"
 >
 <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
 {col.icon}
 {col.title}
 </div>
 <Badge variant="secondary" className="font-mono text-2xs tabular-nums h-5 px-2 rounded-md border border-border/50 bg-background/80 text-muted-foreground">
 {colOrders.length}
 </Badge>
 </div>

 <div className="flex-1 min-h-0 p-3 overflow-y-auto overscroll-contain scrollbar-waesy flex flex-col gap-3">
 {colOrders.map((order) => {
 const elapsedMinutes = Math.floor(
 (Date.now() - new Date(order.created_at).getTime()) / 60000,
 );
 const isLate = elapsedMinutes > 30;

 return (
 <div
    key={order.id}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setSelectedOrder(order);
      }
    }}
    className="bg-card rounded-2xl p-4 flex flex-col gap-3 cursor-pointer hover:bg-card/90 transition-colors duration-200 overflow-hidden min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    onClick={() => setSelectedOrder(order)}
  >
 <div className="flex justify-between items-start gap-2 min-w-0">
 <div className="space-y-1 min-w-0 flex-1">
 <div className="flex items-center gap-2">
 <span className="text-xs font-bold text-muted-foreground font-mono">
 #{order.id.split("-")[0].toUpperCase()}
 </span>
 <span
 className={cn(
 "text-xs text-muted-foreground/75 font-semibold px-2 py-1 rounded-md font-mono flex items-center gap-1",
 isLate
 ? "bg-rose-500/10 text-rose-500 border border-rose-500/20"
 : "bg-muted text-muted-foreground",
 )}
 >
 <Clock className="size-3" />
 {elapsedMinutes < 1 ? "< 1 min" : `${elapsedMinutes} min`}
 </span>
 </div>

 <h4 className="font-bold text-sm leading-tight text-foreground truncate">
 {order.customer_snapshot?.name ||
 order.customer?.name ||
 "Cliente Avulso"}
 </h4>

 {/* Canal de Venda & Origem Omnichannel */}
 <div className="flex items-center gap-2 pt-1">
 {(() => {
 const ch = getChannelInfo(order);
 return (
 <Badge
 variant="outline"
 className={cn("text-xs text-muted-foreground/75 px-2 py-0 h-4 font-bold border", ch.color)}
 >
 {ch.label}
 </Badge>
 );
 })()}
 {order.customer_snapshot?.phone && (
 <span className="text-xs text-muted-foreground/75 text-muted-foreground font-mono">
 {order.customer_snapshot.phone}
 </span>
 )}
 </div>

 {/* Barra de Progresso de SLA */}
 <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden mt-1">
 <div
 className={cn(
 "h-full transition-colors duration-200 duration-200",
 elapsedMinutes > 30
 ? "bg-rose-500"
 : elapsedMinutes > 20
 ? "bg-warning"
 : "bg-primary",
 )}
 style={{
 width: `${Math.min(100, Math.round((elapsedMinutes / 30) * 100))}%`,
 }}
 />
 </div>
 </div>

 <Badge variant="outline" className="font-mono bg-muted/40 border-border/80 text-xs font-bold shrink-0">
 {formatMoney(order.total_cents)}
 </Badge>
 </div>

 <div className="py-2 border-y border-border/60 text-xs space-y-2">
 {order.order_items?.map((item: any) => {
 const options = item.selected_options
 ? Object.values(item.selected_options)
 : [];
 return (
 <div key={item.id} className="flex flex-col">
 <div className="flex justify-between items-start">
 <span className="font-medium text-foreground leading-tight">
 <span className="text-primary font-bold mr-1">{item.qty}x</span>
 {item.product_title || item.title || "Item do Pedido"}
 </span>
 </div>
 {options.length > 0 && (
 <div className="text-xs text-muted-foreground/75 text-muted-foreground mt-1 ml-4 pl-2 border-l border-border/60 space-y-1">
 {options.map((opt: any, idx: number) => (
 <div key={idx}>+ {opt.label || opt.name}</div>
 ))}
 </div>
 )}
 </div>
 );
 })}
 </div>

 {/* Ações Rápidas Diretas no Card */}
 <div className="flex flex-wrap items-center gap-2 pt-1 min-w-0">
 {/* Botão Impressão Térmica Rápida 80mm */}
 <Button
 type="button"
 variant="outline"
 size="icon"
 title="Imprimir comanda térmica (80mm)"
 className="h-11 min-h-11 min-w-11 sm:h-8 sm:min-h-8 sm:min-w-8 size-11 sm:size-8 rounded-lg text-foreground/80 border-border/80 hover:bg-muted cursor-pointer shrink-0"
 onClick={(e) => {
 e.stopPropagation();
 setSelectedOrder(order);
 setTimeout(() => window.print(), 100);
 }}
 >
 <Printer className="size-4" />
 </Button>

 {/* Botão Recibo Formal A4 */}
 <Button
 type="button"
 variant="outline"
 size="icon"
 title="Imprimir Recibo"
 className="h-11 min-h-11 min-w-11 sm:h-8 sm:min-h-8 sm:min-w-8 size-11 sm:size-8 rounded-lg text-foreground/80 border-border/80 hover:bg-muted cursor-pointer shrink-0"
 onClick={(e) => {
 e.stopPropagation();
 window.open(`/workspace/pedidos/${order.id}/recibo`, "_blank");
 }}
 >
 <FileText className="size-4" />
 </Button>

 {/* Botão Notificar WhatsApp */}
 {(order.customer_snapshot?.phone || order.customer?.phone) && (
 <Button
 type="button"
 variant="outline"
 size="icon"
 title="Avisar cliente no WhatsApp"
 className="h-11 min-h-11 min-w-11 sm:h-8 sm:min-h-8 sm:min-w-8 size-11 sm:size-8 rounded-lg text-primary border-primary/30 hover:bg-primary/10 cursor-pointer shrink-0"
 onClick={(e) => handleNotifyCustomerWhatsApp(order, e)}
 >
 <MessageCircle className="size-4" />
 </Button>
 )}
 {col.id === "paid" && (
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="flex-1 min-w-0 h-11 sm:h-8 sm:min-h-8 px-2 rounded-lg text-xs font-bold text-rose-500 border-rose-500/20 hover:bg-rose-500/10 cursor-pointer"
 onClick={(e) => {
 e.stopPropagation();
 handleStatusChange(e, order.id, "cancelled");
 }}
 >
 Recusar
 </Button>
 )}
 {col.nextStatus && (
 <Button
 type="button"
 size="sm"
 className="flex-1 min-w-0 h-11 sm:h-8 sm:min-h-8 px-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs cursor-pointer"
 onClick={(e) => {
   if (col.id === "processing") {
     e.stopPropagation();
     if (order.shipping_method === "pickup" || order.origin_type === "counter" || order.origin_type === "table") {
       handleMarkReadyForPickup(order);
     } else {
       setOrderToDispatch(order);
       setSelectedDriverId(order.assigned_driver_id || (drivers[0]?.id || ""));
       setCourierModalOpen(true);
     }
   } else {
     handleStatusChange(e, order.id, col.nextStatus!);
   }
 }}
 >
 {col.id === "processing" ? "Despachar / Pronto" : col.nextLabel}
 </Button>
 )}
 </div>
 </div>
 );
 })}
 {colOrders.length === 0 && (
 <div className="h-24 flex items-center justify-center border-0/60 rounded-lg text-muted-foreground text-sm font-medium bg-surface-paper/50">
 Nenhum pedido nesta fila
 </div>
 )}
 </div>
 </div>
 );
 })}
 </main>
 )}

 {/* Sheet para Detalhes do Pedido (Mobile Fullpage / Desktop Drawer com 3 Abas & Thumb Zone) */}
 <Sheet
 open={!!selectedOrder}
 onOpenChange={(open) => {
 if (!open) {
 setSelectedOrder(null);
 setSheetTab("details");
 }
 }}
 >
 <SheetContent className="w-full sm:max-w-md md:max-w-lg p-0 flex flex-col no-print bg-card border-l border-border h-full">
 {selectedOrder && (
 <>
 {/* Header do Pedido */}
 <SheetHeader className="p-5 pb-3 border-b border-border/60 bg-card shrink-0">
 <div className="flex justify-between items-start">
 <div>
 <div className="flex items-center gap-2">
 <SheetTitle className="text-xl font-black">
 Pedido #{selectedOrder.public_token?.slice(0, 8).toUpperCase() || selectedOrder.id.split("-")[0].toUpperCase()}
 </SheetTitle>
 {(() => {
 const ch = getChannelInfo(selectedOrder);
 return (
 <Badge variant="outline" className={cn("text-xs text-muted-foreground/75 font-bold border", ch.color)}>
 {ch.label}
 </Badge>
 );
 })()}
 </div>
 <p className="text-muted-foreground text-xs mt-1 flex items-center gap-1 font-mono">
 <Clock className="size-3" /> {formatDateTime(selectedOrder.created_at)}
 </p>
 </div>
 <Badge variant="secondary" className="font-bold text-xs uppercase">
 {selectedOrder.status === "paid" && "Pendente"}
 {selectedOrder.status === "processing" && "Em Preparo"}
 {selectedOrder.status === "shipped" && "Pronto / Em Rota"}
 {selectedOrder.status === "delivered" && "Concluído"}
 </Badge>
 </div>

 {/* Segmented Control de 3 Abas (Apple HIG / Nielsen Norman) */}
 <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg mt-3 border border-border/60">
 <button
 type="button"
 onClick={() => setSheetTab("details")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "flex-1 py-2 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer",
 sheetTab === "details"
 ? "bg-background text-foreground shadow-2xs"
 : "text-muted-foreground hover:text-foreground",
 )}
 >
 Detalhes
 </button>
 <button
 type="button"
 onClick={() => setSheetTab("customer")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "flex-1 py-2 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer",
 sheetTab === "customer"
 ? "bg-background text-foreground shadow-2xs"
 : "text-muted-foreground hover:text-foreground",
 )}
 >
 Cliente e Entrega
 </button>
 <button
 type="button"
 onClick={() => setSheetTab("history")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "flex-1 py-2 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer",
 sheetTab === "history"
 ? "bg-background text-foreground shadow-2xs"
 : "text-muted-foreground hover:text-foreground",
 )}
 >
 Histórico
 </button>
 </div>
 </SheetHeader>

 {/* Corpo com Scroll das Abas */}
 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-5 space-y-5 text-xs">
 {/* ── ABA 1: DETALHES DOS ITENS & FINANCEIRO ── */}
 {sheetTab === "details" && (
 <div className="space-y-4">
 {/* Lista de Itens */}
 <div className="space-y-3">
 <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
 Itens Solicitados ({selectedOrder.order_items?.length || 0})
 </span>
 <div className="space-y-2">
 {selectedOrder.order_items?.map((item: any) => {
 const options = item.selected_options
 ? Object.values(item.selected_options)
 : [];
 return (
 <div key={item.id} className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-2">
 <div className="flex justify-between items-start">
 <span className="font-bold text-sm text-foreground">
 <span className="text-primary mr-2">{item.qty}x</span>
 {item.product_title || item.title || "Item"}
 </span>
 <span className="font-mono font-bold text-foreground">
 {formatMoney(item.total_cents)}
 </span>
 </div>
 {/* Complementos e Modificadores */}
 {options.length > 0 && (
 <div className="ml-5 pl-2 border-l border-primary/40 space-y-1 text-xs text-muted-foreground">
 {options.map((opt: any, idx: number) => (
 <div key={idx} className="flex justify-between">
 <span>+ {opt.label || opt.name}</span>
 {opt.price_modifier_cents > 0 && (
 <span className="font-mono font-semibold text-foreground">
 {formatMoney(opt.price_modifier_cents * item.qty)}
 </span>
 )}
 </div>
 ))}
 </div>
 )}
 </div>
 );
 })}
 </div>
 </div>

 {/* Observações da Comanda */}
 {selectedOrder.customer_snapshot?.notes && (
 <div className="p-3 rounded-lg bg-warning/10 border border-warning/20 text-warning-strong  space-y-1">
 <span className="font-bold text-xs text-muted-foreground/75 uppercase">Observações do Cliente:</span>
 <p className="text-xs">{selectedOrder.customer_snapshot.notes}</p>
 </div>
 )}

 {/* Resumo Financeiro */}
 <div className="p-4 rounded-lg bg-muted/30 border border-border/60 space-y-2">
 <div className="flex justify-between text-muted-foreground">
 <span>Subtotal</span>
 <span className="font-mono font-semibold text-foreground">
 {formatMoney(selectedOrder.subtotal_cents || selectedOrder.total_cents)}
 </span>
 </div>
 {selectedOrder.shipping_cents > 0 && (
 <div className="flex justify-between text-muted-foreground">
 <span>Taxa de Entrega</span>
 <span className="font-mono font-semibold text-foreground">
 {formatMoney(selectedOrder.shipping_cents)}
 </span>
 </div>
 )}
 {selectedOrder.discount_cents > 0 && (
 <div className="flex justify-between text-success">
 <span>Desconto</span>
 <span className="font-mono font-semibold">
 -{formatMoney(selectedOrder.discount_cents)}
 </span>
 </div>
 )}
 <Separator className="my-1" />
 <div className="flex justify-between text-sm font-bold text-foreground">
 <span>Total Geral</span>
 <span className="text-primary font-mono text-base">
 {formatMoney(selectedOrder.total_cents)}
 </span>
 </div>
 </div>
 </div>
 )}

 {/* ── ABA 2: CLIENTE & ENTREGA ── */}
 {sheetTab === "customer" && (
 <div className="space-y-4">
 {/* Dados do Cliente */}
 <div className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-2">
 <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground uppercase">Cliente</span>
 <p className="text-base font-bold text-foreground">
 {selectedOrder.customer_snapshot?.name || selectedOrder.customer?.name || "Cliente Avulso"}
 </p>
 {selectedOrder.customer_snapshot?.phone && (
 <p className="font-mono text-muted-foreground flex items-center gap-2">
 <Phone className="size-3.5" />
 {selectedOrder.customer_snapshot.phone}
 </p>
 )}
 </div>

 {/* Modalidade de Expedição */}
 <div className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-3">
 <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground uppercase">
 Tipo de Atendimento
 </span>
 {selectedOrder.shipping_method === "pickup" ? (
 <div className="flex items-center gap-2 text-warning-strong font-bold">
 <Users className="size-4" />
 <span>Retirada no Balcão da Loja</span>
 </div>
 ) : selectedOrder.table_identifier ? (
 <div className="flex items-center gap-2 text-blue-600 font-bold">
 <UtensilsCrossed className="size-4" />
 <span>Consumo Local — Mesa {selectedOrder.table_identifier}</span>
 </div>
 ) : (
 <div className="space-y-3">
 <div className="flex items-center gap-2 text-primary font-bold">
 <Bike className="size-4" />
 <span>Entrega em Domicílio (Delivery)</span>
 </div>
 {selectedOrder.shipping_address && (
 <div className="p-3 bg-background rounded-lg border border-border/80 space-y-1 text-xs">
 <p className="font-semibold text-foreground">
 {selectedOrder.shipping_address.street}, {selectedOrder.shipping_address.number || "S/N"}
 {selectedOrder.shipping_address.complement ? ` - ${selectedOrder.shipping_address.complement}` : ""}
 </p>
 <p className="text-muted-foreground">
 {selectedOrder.shipping_address.neighborhood && `${selectedOrder.shipping_address.neighborhood}, `}
 {selectedOrder.shipping_address.city || ""}
 </p>
 </div>
 )}
 {selectedOrder.shipping_address?.street && (
 <div className="grid grid-cols-2 gap-2 pt-1">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => {
 const addr = encodeURIComponent(`${selectedOrder.shipping_address.street}, ${selectedOrder.shipping_address.number || ""}, ${selectedOrder.shipping_address.city || ""}`);
 window.open(`https://www.google.com/maps/search/?api=1&query=${addr}`, "_blank");
 }}
 className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-semibold gap-2"
 >
 <Navigation className="size-3.5 text-primary" />
 Google Maps
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => {
 const addr = encodeURIComponent(`${selectedOrder.shipping_address.street}, ${selectedOrder.shipping_address.number || ""}, ${selectedOrder.shipping_address.city || ""}`);
 window.open(`https://waze.com/ul?q=${addr}`, "_blank");
 }}
 className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-semibold gap-2"
 >
 <Navigation className="size-3.5 text-info" />
 Waze
 </Button>
 </div>
 )}
 </div>
 )}
 </div>
 </div>
 )}

 {/* ── ABA 3: HISTÓRICO & SLAs ── */}
 {sheetTab === "history" && (
 <div className="space-y-4">
 <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
 Linha do Tempo Operacional
 </span>
 <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
 {/* Checkpoint 1: Criação */}
 <div className="relative">
 <span className="absolute -left-6 top-1 size-3.5 rounded-full bg-primary border-2 border-background" />
 <p className="font-bold text-foreground">Pedido Criado / Confirmado</p>
 <p className="text-xs text-muted-foreground font-mono">
 {formatDateTime(selectedOrder.created_at)}
 </p>
 </div>

 {/* Checkpoint 2: Início do Preparo */}
 <div className="relative">
 <span className={cn(
 "absolute -left-6 top-1 size-3.5 rounded-full border-2 border-background",
 selectedOrder.prep_started_at || selectedOrder.status !== "paid"
 ? "bg-warning"
 : "bg-muted-foreground/40",
 )} />
 <p className="font-bold text-foreground">Início do Preparo na Cozinha</p>
 <p className="text-xs text-muted-foreground font-mono">
 {selectedOrder.prep_started_at ? formatDateTime(selectedOrder.prep_started_at) : "Aguardando início"}
 </p>
 </div>

 {/* Checkpoint 3: Expedição / Pronto */}
 <div className="relative">
 <span className={cn(
 "absolute -left-6 top-1 size-3.5 rounded-full border-2 border-background",
 selectedOrder.shipped_at || ["shipped", "delivered"].includes(selectedOrder.status)
 ? "bg-blue-500"
 : "bg-muted-foreground/40",
 )} />
 <p className="font-bold text-foreground">Pronto para Retirada / Despachado</p>
 <p className="text-xs text-muted-foreground font-mono">
 {selectedOrder.shipped_at ? formatDateTime(selectedOrder.shipped_at) : "Pendente"}
 </p>
 </div>

 {/* Checkpoint 4: Finalizado */}
 <div className="relative">
 <span className={cn(
 "absolute -left-6 top-1 size-3.5 rounded-full border-2 border-background",
 selectedOrder.delivered_at || selectedOrder.status === "delivered"
 ? "bg-primary"
 : "bg-muted-foreground/40",
 )} />
 <p className="font-bold text-foreground">Pedido Entregue / Concluído</p>
 <p className="text-xs text-muted-foreground font-mono">
 {selectedOrder.delivered_at ? formatDateTime(selectedOrder.delivered_at) : "Pendente"}
 </p>
 </div>
 </div>
 </div>
 )}
 </div>

 {/* ── THUMB ZONE FOOTER (Apple HIG / Nielsen Norman: Alvos Mínimos de 44px) ── */}
 <div className="p-4 border-t border-border/80 bg-card flex items-center gap-2 shrink-0">
 <Button
 type="button"
 variant="outline"
 size="icon"
 onClick={handlePrint}
 title="Imprimir comanda térmica 80mm"
 className="size-11 rounded-lg shrink-0 cursor-pointer"
 >
 <Printer className="size-5" />
 </Button>

 <Button
 type="button"
 variant="outline"
 size="icon"
 onClick={() => window.open(`/workspace/pedidos/${selectedOrder.id}/recibo`, "_blank")}
 title="Imprimir Recibo"
 className="size-11 rounded-lg shrink-0 text-foreground/80 hover:bg-muted cursor-pointer"
 >
 <FileText className="size-5" />
 </Button>
 {onOpenShippingLabel && (
 <Button type="button" variant="outline" size="icon" onClick={() => onOpenShippingLabel(selectedOrder.id)} title="Emitir Etiqueta de Envio & Declaração" className="size-11 rounded-lg shrink-0 border-border hover:bg-muted cursor-pointer">
 <Truck className="size-5 text-primary" />
 </Button>
 )}
 <Button type="button" variant="outline" size="icon" onClick={() => onGenerateContract ? onGenerateContract(selectedOrder.id) : window.open(`/workspace/pedidos/${selectedOrder.id}/recibo`, "_blank")} title="Gerar Contrato e Assinatura Digital" className={cn("size-11 rounded-lg shrink-0 border-border hover:bg-muted cursor-pointer", !onGenerateContract && "hidden")}>
 <FileText className="size-5 text-primary" />
 </Button>

 {(selectedOrder.customer_snapshot?.phone || selectedOrder.customer?.phone) && (
 <Button
 type="button"
 variant="outline"
 size="icon"
 onClick={() => handleNotifyCustomerWhatsApp(selectedOrder)}
 title="Avisar cliente no WhatsApp"
 className="size-11 rounded-lg shrink-0 text-primary border-primary/30 hover:bg-primary/10 cursor-pointer"
 >
 <MessageCircle className="size-5" />
 </Button>
 )}

 {selectedOrder.status === "paid" && (
 <Button
 type="button"
 className="flex-1 h-11 rounded-lg font-bold text-xs bg-foreground text-background hover:opacity-90 cursor-pointer"
 onClick={(e) => handleStatusChange(e, selectedOrder.id, "processing")}
 >
 Iniciar Preparo
 </Button>
 )}

 {selectedOrder.status === "processing" && (
 <div className="flex-1 flex items-center gap-2">
 <Button
 type="button"
 variant="outline"
 className="flex-1 h-11 rounded-lg font-bold text-xs border-border/80 hover:bg-muted cursor-pointer"
 onClick={() => handleMarkReadyForPickup(selectedOrder)}
 >
 Pronto p/ Retirada
 </Button>
 <Button
 type="button"
 className="flex-1 h-11 rounded-lg font-bold text-xs bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer gap-2"
 onClick={() => {
 setOrderToDispatch(selectedOrder);
 setSelectedDriverId(selectedOrder.assigned_driver_id || (drivers[0]?.id || ""));
 setCourierModalOpen(true);
 }}
 >
 <Bike className="size-4" />
 Despachar Motoboy
 </Button>
 </div>
 )}

 {selectedOrder.status === "shipped" && (
 <Button
 type="button"
 className="flex-1 h-11 rounded-lg font-bold text-xs bg-foreground text-background hover:opacity-90 cursor-pointer"
 onClick={(e) => handleStatusChange(e, selectedOrder.id, "delivered")}
 >
 Finalizar (Entregue)
 </Button>
 )}

 {(selectedOrder.status === "delivered" || selectedOrder.status === "completed") && (
 <Badge variant="outline" className="flex-1 h-11 justify-center rounded-lg text-xs font-bold text-primary border-primary/30 bg-primary/10">
  Pedido Finalizado
 </Badge>
 )}
 </div>
 </>
 )}
 </SheetContent>
 </Sheet>

 {/* Printable Receipt (Escondido na tela normal) */}
 {selectedOrder && (
 <div id="printable-receipt" className="hidden font-mono">
 <div className="text-center mb-4 pb-2 border-b border-dashed border-current">
 <h2 className="m-0 mb-1 text-base font-bold">
 PEDIDO #{selectedOrder.id.split("-")[0].toUpperCase()}
 </h2>
 <p className="m-0 text-xs">
 {new Date(selectedOrder.created_at).toLocaleString("pt-BR")}
 </p>
 {selectedOrder.origin_type && (
 <p className="m-0 mt-1 text-sm font-bold">
 {selectedOrder.origin_type === "table"
 ? "MESA" + (selectedOrder.table_identifier || "")
 : "BALCÃO"}
 </p>
 )}
 </div>

 <div className="mb-4 pb-2 border-b border-dashed border-current">
 <p className="m-0 mb-1 text-sm font-bold">CLIENTE:</p>
 <p className="m-0 text-sm">
 {selectedOrder.customer_snapshot?.name || selectedOrder.customer?.name || "Avulso"}
 </p>
 </div>

 <div className="mb-4">
 <p className="m-0 mb-2 text-sm font-bold">ITENS:</p>
 {selectedOrder.order_items?.map((item: any) => {
 const options = item.selected_options ? Object.values(item.selected_options) : [];
 return (
 <div key={item.id} className="mb-2">
 <div className="flex justify-between text-sm font-bold">
 <span>
 {item.qty}x {item.product_title}
 </span>
 </div>
 {options.map((opt: any, idx: number) => (
 <div
 key={idx}
 className="text-xs ml-4 mt-1"
 >
 + {opt.label}
 </div>
 ))}
 </div>
 );
 })}
 </div>

 <div className="border-t border-dashed border-current pt-2 flex justify-between text-base font-bold">
 <span>TOTAL:</span>
 <span>{formatMoney(selectedOrder.total_cents)}</span>
 </div>
 </div>
 )}

 {/* ── MODAL DE ALERTA INTELIGENTE DE SLA ── */}
 <Dialog open={alertModalOpen} onOpenChange={setAlertModalOpen}>
 <DialogContent className="sm:max-w-lg">
 <DialogHeader>
 <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
 <AlertTriangle className="size-5" />
 Intervenção Operacional: Pedidos com Estouro de SLA
 </DialogTitle>
 </DialogHeader>

 <div className="space-y-3 py-3 max-h-96 sm:max-h-128 overflow-y-auto overscroll-contain scrollbar-waesy">
 <p className="text-xs text-muted-foreground">
 Estes pedidos ultrapassaram o tempo alvo estabelecido. Acione a equipe de cozinha ou notifique o cliente para garantir a melhor experiência.
 </p>

 <div className="space-y-2">
 {delayedOrders.map((ord) => {
 const elapsed = Math.floor(
 (Date.now() - new Date(ord.created_at).getTime()) / 60000,
 );
 return (
 <div
 key={ord.id}
 className="p-4 rounded-lg bg-muted/30 border border-border/80 flex items-center justify-between gap-3"
 >
 <div className="space-y-1">
 <div className="flex items-center gap-2">
 <span className="font-mono font-bold text-xs">
 #{ord.id.split("-")[0].toUpperCase()}
 </span>
 <Badge variant="destructive" className="text-xs text-muted-foreground/75 font-bold">
 +{elapsed - 30} min atrasado
 </Badge>
 </div>
 <p className="text-xs font-medium text-foreground">
 {ord.customer_snapshot?.name || ord.customer?.name || "Cliente Avulso"}
 </p>
 </div>

 <div className="flex items-center gap-2">
 {(ord.customer_snapshot?.phone || ord.customer?.phone) && (
 <Button
 size="sm"
 variant="outline"
 onClick={() => handleNotifyCustomerWhatsApp(ord)}
 className="h-11 min-h-11 sm:h-9 text-xs font-bold text-primary border-primary/30 hover:bg-primary/10 rounded-lg"
 >
 <MessageCircle className="size-3.5 mr-1" />
 WhatsApp
 </Button>
 )}
 <Button
 size="sm"
 onClick={() => {
 setSelectedOrder(ord);
 setAlertModalOpen(false);
 }}
 className="h-11 min-h-11 sm:h-9 text-xs font-bold rounded-lg"
 >
 Abrir
 </Button>
 </div>
 </div>
 );
 })}
 </div>
 </div>

 <DialogFooter>
 <Button
 variant="outline"
 size="sm"
 onClick={() => setAlertModalOpen(false)}
 className="rounded-lg text-xs font-semibold"
 >
 Fechar
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* Modal de Despacho & Chamado de Motoboy (Waesy Go vs Frota Própria vs Balcão) */}
 <Dialog open={courierModalOpen} onOpenChange={setCourierModalOpen}>
 <DialogContent className="max-w-md p-6 rounded-lg bg-card border border-border shadow-2xs">
 <DialogHeader>
 <DialogTitle className="text-base font-bold flex items-center gap-2">
 <Bike className="size-5 text-primary" />
 <span>Despachar Pedido #{orderToDispatch?.id?.slice(0, 6)?.toUpperCase()}</span>
 </DialogTitle>
 </DialogHeader>

 <div className="space-y-4 py-2">
 <div className="space-y-2">
 <span className="text-xs font-bold text-muted-foreground uppercase">Método de Envio / Logística</span>
 <div className="grid grid-cols-1 gap-2">
 <button
 type="button"
 onClick={() => setSelectedCourierType("waesy_go")}
 className={cn(
 "flex items-start gap-3 p-3 rounded-lg border text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 selectedCourierType === "waesy_go"
 ? "border-primary bg-primary/5 text-foreground"
 : "border-border/80 bg-muted/20 hover:bg-muted/40 text-muted-foreground"
 )}
 >
 <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-1">
 <Bike className="size-4" />
 </div>
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between gap-1">
 <span className="text-xs font-bold text-foreground">Waesy Go Motoboy</span>
 <Badge variant="outline" className="text-2xs font-mono font-bold text-primary border-primary/30">
 R$ 0,99 taxa fixa
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 Chama motoboy parceiro com telemetria GPS e 0% de comissão abusiva.
 </p>
 </div>
 </button>

 <button
 type="button"
 onClick={() => setSelectedCourierType("own_fleet")}
 className={cn(
 "flex items-start gap-3 p-3 rounded-lg border text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 selectedCourierType === "own_fleet"
 ? "border-primary bg-primary/5 text-foreground"
 : "border-border/80 bg-muted/20 hover:bg-muted/40 text-muted-foreground"
 )}
 >
 <div className="size-8 rounded-lg bg-secondary text-secondary-foreground flex items-center justify-center shrink-0 mt-1">
 <Truck className="size-4" />
 </div>
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between gap-1">
 <span className="text-xs font-bold text-foreground">Entregador Próprio / Loja</span>
 <Badge variant="secondary" className="text-2xs font-mono">
 Frota Interna
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 Vincular a um dos motoboys cadastrados na sua equipe.
 </p>
 </div>
 </button>

 <button
 type="button"
 onClick={() => setSelectedCourierType("customer_pickup")}
 className={cn(
 "flex items-start gap-3 p-3 rounded-lg border text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 selectedCourierType === "customer_pickup"
 ? "border-primary bg-primary/5 text-foreground"
 : "border-border/80 bg-muted/20 hover:bg-muted/40 text-muted-foreground"
 )}
 >
 <div className="size-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0 mt-1">
 <UserCheck className="size-4" />
 </div>
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between gap-1">
 <span className="text-xs font-bold text-foreground">Retirada no Balcão</span>
 <Badge variant="outline" className="text-2xs font-mono">
 Salão / Takeout
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 O cliente ou garçom retira diretamente no balcão de expedição.
 </p>
 </div>
 </button>
 </div>
 </div>

 {selectedCourierType === "own_fleet" && (
 <div className="space-y-2 pt-2 border-t border-border/60">
 <span className="text-xs font-bold text-muted-foreground uppercase">Selecione o Entregador</span>
 {drivers.length === 0 ? (
 <p className="text-xs text-muted-foreground">
 Nenhum entregador cadastrado na frota. Acesse Despacho & Motoboys para cadastrar.
 </p>
 ) : (
 <select
 aria-label="Selecionar Entregador da Frota"
 value={selectedDriverId}
 onChange={(e) => setSelectedDriverId(e.target.value)}
 className="w-full h-11 px-3 rounded-lg bg-background border border-border text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <option value="">Selecione um entregador...</option>
 {drivers.map((d: any) => (
 <option key={d.id} value={d.id}>
 {d.name} {d.phone ? `(${d.phone})` : ""} - {d.vehicle_type || "Moto"}
 </option>
 ))}
 </select>
 )}
 </div>
 )}
 </div>

 <DialogFooter className="gap-2 sm:gap-0">
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="h-11 min-h-11 sm:h-9 rounded-lg text-xs"
 onClick={() => setCourierModalOpen(false)}
 >
 Cancelar
 </Button>
 <Button
 type="button"
 size="sm"
 className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90"
 onClick={handleConfirmDispatch}
 >
 Confirmar Despacho
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 </NicheOperationalGuard>
 );
}
