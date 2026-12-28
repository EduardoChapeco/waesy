import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Utensils, Plus, Send, Check, Users, Clock, DollarSign, Search, ArrowLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { listRestaurantTables, updateRestaurantTableStatus } from "@/services/pdv.functions";
import { addItemsToTableComanda } from "@/services/order.functions";
import { listAdminProducts } from "@/services/admin-catalog.functions";
import { formatMoney } from "@/lib/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getUserSession } from "@/services/auth.functions";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";

export const Route = createFileRoute("/_store/garcom")({
  head: () => ({ meta: [{ title: "App do Garçom | Terminal Móvel" }] }),
  beforeLoad: async ({ location }) => {
    let session: any = null;
    try {
      session = await getUserSession();
    } catch {
      session = null;
    }

    if (!session?.user) {
      throw redirect({
        to: "/entrar",
        search: { returnUrl: location.pathname },
      });
    }

    const hasStore = (session?.memberships && session.memberships.length > 0) || Boolean(session?.store_id) || session?.role === "store_owner" || session?.role === "owner" || session?.role === "platform_admin" || session?.role === "master";

    if (!hasStore) {
      throw redirect({ to: "/criar-negocio" });
    }

    return { session };
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      icon={Utensils}
      title="Instabilidade no Terminal do Garçom"
      description="Não foi possível sincronizar o status das mesas e comandas no PDV."
    />
  ),
  component: GarcomTerminalPage,
});

function GarcomTerminalPage() {
 const queryClient = useQueryClient();
 const [selectedTable, setSelectedTable] = useState<any | null>(null);
 const [guestsCount, setGuestsCount] = useState(2);
 const [cartItems, setCartItems] = useState<
   Array<{
     productId: string;
     variantId: string | null;
     name: string;
     unitPriceCents: number;
     quantity: number;
     notes: string;
   }>
 >([]);
 const [selectedProductId, setSelectedProductId] = useState("");
 const [newItemName, setNewItemName] = useState("");
 const [newItemNotes, setNewItemNotes] = useState("");

 const { data: tables = [], isLoading, isError, refetch } = useQuery({
 queryKey: ["garcom-tables"],
 queryFn: () => listRestaurantTables(),
 refetchIntervalInBackground: false,
 refetchInterval: 20_000,
 refetchOnWindowFocus: false,
 });

 const { data: catalog = [] } = useQuery({
   queryKey: ["garcom-catalog-products"],
   queryFn: () => listAdminProducts().catch(() => []),
   enabled: Boolean(selectedTable),
   staleTime: 60_000,
 });

 const occupyTableMutation = useMutation({
 mutationFn: (tableId: string) =>
 updateRestaurantTableStatus({
 data: {
 tableId,
 status: "occupied",
 currentGuestsCount: guestsCount,
 },
 }),
 onSuccess: () => {
 toast.success("Mesa aberta com sucesso!");
 queryClient.invalidateQueries({ queryKey: ["garcom-tables"] });
 },
 });

 const sendToKitchenMutation = useMutation({
   mutationFn: () => {
     if (!selectedTable || cartItems.length === 0) {
       throw new Error("Adicione ao menos um item para enviar.");
     }
     return addItemsToTableComanda({
       data: {
         tableNumber: String(selectedTable.table_number),
         items: cartItems.map((item) => ({
           productId: item.productId,
           variantId: item.variantId,
           productTitle: item.name,
           qty: item.quantity,
           unitPriceCents: item.unitPriceCents,
           totalCents: item.unitPriceCents * item.quantity,
           notes: item.notes || null,
         })),
       },
     });
   },
   onSuccess: () => {
     toast.success("Itens persistidos e enviados para o KDS da Cozinha!");
     setCartItems([]);
     queryClient.invalidateQueries({ queryKey: ["garcom-tables"] });
     queryClient.invalidateQueries({ queryKey: ["salon-tables-overview"] });
   },
   onError: (err: any) => {
     toast.error(err?.message || "Falha ao enviar itens para a cozinha.");
   },
 });

 const addItemToComanda = () => {
   if (selectedProductId) {
     const prod = (catalog as any[]).find((p) => p.id === selectedProductId);
     if (prod) {
       const firstVar = Array.isArray(prod.product_variants) ? prod.product_variants[0] : null;
       setCartItems((prev) => [
         ...prev,
         {
           productId: prod.id,
           variantId: firstVar?.id || null,
           name: prod.title || "Item",
           unitPriceCents: Number(firstVar?.price_override_cents ?? prod.price_cents ?? 0),
           quantity: 1,
           notes: newItemNotes.trim(),
         },
       ]);
       setSelectedProductId("");
       setNewItemNotes("");
       return;
     }
   }
   if (!newItemName.trim()) return;
   setCartItems((prev) => [
     ...prev,
     {
       productId: `custom_${Date.now()}`,
       variantId: null,
       name: newItemName.trim(),
       unitPriceCents: 0,
       quantity: 1,
       notes: newItemNotes.trim(),
     },
   ]);
   setNewItemName("");
   setNewItemNotes("");
 };

 return (
 <div className="min-h-screen bg-background text-foreground pb-20">
 {/* Header Fixo Mobile-First */}
 <div className="sticky top-0 z-30 bg-background border-b border-border px-4 py-4 flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold">
 <Utensils className="h-4 w-4" />
 </div>
 <div>
 <h1 className="font-bold text-sm leading-tight">Comandas</h1>
 <p className="text-2xs text-muted-foreground">Terminal do Garçom</p>
 </div>
 </div>

 {selectedTable && (
 <Button 
 variant="ghost" 
 size="sm" 
 onClick={() => setSelectedTable(null)}
 className="min-h-11 h-11 px-3 text-xs font-semibold gap-2"
 aria-label="Voltar ao Mapa"
 >
 <ArrowLeft className="size-4" />
 <span className="hidden sm:inline">Voltar ao Mapa</span>
 </Button>
 )}
 </div>

 <div className="max-w-4xl mx-auto px-0 py-4 sm:p-4 space-y-4">
 {!selectedTable ? (
 <div>
 <h2 className="font-bold text-sm text-muted-foreground uppercase tracking-wider mb-3">
 Mapa de Mesas do Salão
 </h2>

 {isLoading ? (
 <div className="p-8 text-center text-muted-foreground text-sm">Carregando mapa de mesas...</div>
 ) : isError ? (
 <div className="bg-card border border-destructive p-8 rounded-lg text-center space-y-3">
   <p className="text-sm font-semibold text-destructive">Falha ao carregar mesas do salão.</p>
   <Button type="button" size="sm" variant="outline" onClick={() => refetch()} className="h-11 sm:h-9 text-xs font-bold">
     Tentar Novamente
   </Button>
 </div>
 ) : tables.length === 0 ? (
 <div className="bg-card border border-border p-8 rounded-lg text-center text-sm text-muted-foreground">
 Nenhuma mesa cadastrada no sistema de PDV.
 </div>
 ) : (
 <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
 {tables.map((table: any) => {
 const isOccupied = table.status === "occupied";
 const isBilling = table.status === "billing";
 const isAvailable = table.status === "available";

 return (
 <button
 key={table.id}
 onClick={() => setSelectedTable(table)}
 className={`p-4 rounded-lg border text-left transition-colors duration-200 min-h-28 flex flex-col justify-between ${
 isOccupied 
 ? "bg-warning/10 border-warning/30 text-warning-strong " 
 : isBilling 
 ? "bg-purple-500/10 border-purple-500/30 text-purple-600 dark:text-purple-400"
 : "bg-card border-border hover:border-primary/50 text-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <div className="flex items-center justify-between">
 <span className="font-black text-lg">Mesa {table.table_number}</span>
 <Badge variant="outline" className="text-3xs uppercase font-bold py-1 px-2 rounded-md">
 {table.status}
 </Badge>
 </div>

 <div className="flex items-center justify-between text-xs text-muted-foreground">
 <span className="capitalize">{table.zone}</span>
 <span className="flex items-center gap-1 font-mono">
 <Users className="h-3 w-3" /> {table.current_guests_count || table.capacity}
 </span>
 </div>
 </button>
 );
 })}
 </div>
 )}
 </div>
 ) : (
 <div className="space-y-4">
 {/* Detalhe da Mesa Selecionada */}
 <div className="bg-card border border-border rounded-lg p-5 space-y-3">
 <div className="flex items-center justify-between">
 <div>
 <h2 className="font-black text-2xl">Mesa {selectedTable.table_number}</h2>
 <p className="text-xs text-muted-foreground">Zona: {selectedTable.zone} • Capacidade: {selectedTable.capacity} pessoas</p>
 </div>
 <Badge variant="outline" className="text-xs font-bold py-1 px-3 rounded-lg uppercase">
 {selectedTable.status}
 </Badge>
 </div>

 {selectedTable.status === "available" ? (
 <div className="pt-2">
 <p className="text-xs text-muted-foreground mb-2">Mesa livre. Clique para abrir comanda:</p>
 <Button
 onClick={() => occupyTableMutation.mutate(selectedTable.id)}
 className="w-full min-h-12 rounded-lg font-bold bg-primary text-primary-foreground"
 >
 Abrir Mesa para {guestsCount} Pessoas
 </Button>
 </div>
 ) : (
 <div className="pt-2 space-y-4">
 {/* Formulário Rápido de Adição de Itens para Cozinha */}
 <div className="space-y-2 bg-muted/40 p-4 rounded-lg border border-border">
 <h3 className="font-bold text-xs text-foreground">Lançar Item para a Cozinha</h3>
 <Select value={selectedProductId} onValueChange={setSelectedProductId}>
   <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Selecionar item do cardápio">
     <SelectValue placeholder="Escolher do cardápio..." />
   </SelectTrigger>
   <SelectContent>
     {(catalog as any[]).map((p) => (
       <SelectItem key={p.id} value={p.id}>
         {p.title} — {formatMoney(Number(p.price_cents || 0))}
       </SelectItem>
     ))}
   </SelectContent>
 </Select>
 <div className="flex gap-2">
 <Input
 placeholder="Ou digite um item avulso"
 value={newItemName}
 onChange={(e) => setNewItemName(e.target.value)}
 className="min-h-11 rounded-lg text-sm"
 />
 <Button onClick={addItemToComanda} disabled={!selectedProductId && !newItemName.trim()} className="min-h-11 rounded-lg px-4">
 <Plus className="h-4 w-4" />
 </Button>
 </div>
 <Input
 placeholder="Observações (ex: sem cebola, gelo e limão)"
 value={newItemNotes}
 onChange={(e) => setNewItemNotes(e.target.value)}
 className="min-h-11 sm:min-h-9 rounded-lg text-xs"
 />
 </div>

 {/* Itens na Comanda Atual */}
 {cartItems.length > 0 && (
 <div className="space-y-2">
 <h4 className="text-xs font-semibold text-muted-foreground">Itens Prontos para Enviar:</h4>
 {cartItems.map((item, idx) => (
 <div key={idx} className="flex items-center justify-between p-3 rounded-lg bg-card border border-border">
 <div>
 <div className="font-bold text-sm">{item.name}</div>
 {item.notes && <div className="text-2xs text-muted-foreground">Obs: {item.notes}</div>}
 </div>
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setCartItems(cartItems.filter((_, i) => i !== idx))}
 className="text-destructive size-9 p-0 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Trash2 className="h-4 w-4" />
 </Button>
 </div>
 ))}

 <Button
   disabled={sendToKitchenMutation.isPending}
   onClick={() => sendToKitchenMutation.mutate()}
   className="w-full h-11 min-h-11 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
 >
   <Send className="h-4 w-4 mr-2" />
   {sendToKitchenMutation.isPending
     ? "Enviando..."
     : `Enviar ${cartItems.length} Itens para a Cozinha (KDS)`}
 </Button>
 </div>
 )}
 </div>
 )}
 </div>
 </div>
 )}
 </div>
 </div>
 );
}
