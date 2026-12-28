import { createFileRoute, useNavigate, Link, isRedirect, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShoppingCart, Search, CreditCard, Banknote, QrCode, MonitorPause, X, Plus, Minus, Receipt, Percent, Utensils, Printer, Barcode, CheckCircle2, Maximize2, Minimize2, ExternalLink, Keyboard, User, Coffee, ShoppingBag, Clock, ArrowUpRight, ArrowDownLeft, Trash2, Layers, Image as ImageIcon, Share2, Loader2, ChefHat, Armchair, Users, FileText, Smartphone, BarChart3, MoreHorizontal } from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ModuleTourModal, type TourSlide } from "@/components/ui/module-tour-modal";
import { DigitalCompanionCard, type CompanionCardSectionItem, type CompanionRuleItem, type CompanionContactItem } from "@/components/documents/digital-companion-card";

const PDV_TOUR_SLIDES: TourSlide[] = [
  {
    title: "Lançamento Rápido de Itens",
    description: "Adicione itens clicando na vitrine, buscando por nome ou bipando o código de barras com leitor USB/Bluetooth. O ticket lateral atualiza em tempo real.",
    icon: ShoppingCart,
    highlightBadge: "Teclado & Scanner",
    tip: "Pressione F2 a qualquer momento para focar diretamente na busca.",
  },
  {
    title: "Atendimento por Balcão, Mesa ou Comanda",
    description: "Alterne instantaneamente o modo de atendimento. Lance pedidos para comandas ou mesas individuais com suporte completo a adicionais e modificadores.",
    icon: Coffee,
    highlightBadge: "Modos Flexíveis",
    tip: "Ao selecionar itens com modificadores, a via da cozinha é impressa automaticamente com as observações.",
  },
  {
    title: "Checkout Ágil em Pix, Cartão e Dinheiro",
    description: "Finalize a venda com cálculo automático de troco, geração de QR Code Pix na tela e divisão de contas em múltiplos métodos de pagamento.",
    icon: CreditCard,
    highlightBadge: "Fechamento F4",
    tip: "Pressione F4 para acionar o checkout de qualquer lugar da tela.",
  },
  {
    title: "Conferência Cega e Sangria / Suprimento",
    description: "Realize retiradas (sangria) ou reforços de caixa (suprimento) com registro de motivo. Ao final do turno, a conferência cega impede vazamento do saldo esperado.",
    icon: Receipt,
    highlightBadge: "Auditoria & Caixa",
    tip: "Use F7 para Sangria rápida e F8 para Suprimento.",
  },
];
import { generateContractFromOrder } from "@/services/contracts.functions";
import { printThermalReceipt, buildEscPosReceipt, sendBytesToSerialPrinter, type ThermalReceiptData } from "@/lib/thermal-printer";
import { getActiveRegister, openRegister, processPOSSale, addRegisterEntry } from "@/services/cash.functions";
import { listAdminProducts } from "@/services/admin-catalog.functions";
import { listWorkspacePackages, sellPackageOrServiceAtPos } from "@/services/service-packages.functions";
import { listBookingServices, listComandasHistory } from "@/services/booking.functions";
import { getSalonTablesOverview } from "@/services/order.functions";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/datetime";
import { playCashRegisterSound } from "@/lib/audio-chimes";
import { parseCurrencyInputToCents } from "@/lib/cash";
import { addItemsToTableComanda } from "@/services/order.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ManagerOverrideDialog } from "@/components/admin/pos/manager-override-dialog";
import { ProductModifiersModal, type SelectedModifier } from "@/components/pos/product-modifiers-modal";
import { PdvSettingsSheet } from "@/components/pos/pdv-settings-and-tables-sheet";
import { processPosMultiPayment } from "@/services/pdv.functions";
import { listPriceTables, type PriceTableDTO } from "@/services/price-tables.functions";
import { getStoreFloorPlan } from "@/services/reservations.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getNicheSemantics, isFoodDeliveryNiche, isServicesLikeNiche } from "@/lib/niches/niche-semantics";
import { resolveStorePaymentPolicy } from "@/lib/pricing/payment-policy";
import { BarcodeScannerModal, useUSBScanner } from "@/components/scanner/barcode-scanner-modal";
import { calcWeightedItemPriceCents, parseWeighableEan13 } from "@/lib/pos/weighable-barcode";
import { listStoreUnitsOverviewFn } from "@/services/multi-store.functions";
import { normalizeStoreUnitsList } from "@/lib/multi-store-units";
import { parseReaisToCents } from "@/lib/money";

function QuickOpenRegisterInlineCard() {
 const router = useRouter();
 const [initialAmountStr, setInitialAmountStr] = useState("100,00");
 const [notes, setNotes] = useState("");
 const [selectedUnitId, setSelectedUnitId] = useState<string>("");
 const [isOpening, setIsOpening] = useState(false);

 const { data: storeUnits = [] } = useQuery({
   queryKey: ["pdv-open-register-units"],
   queryFn: async () => normalizeStoreUnitsList(await listStoreUnitsOverviewFn().catch(() => ({ units: [] }))),
   staleTime: 120_000,
 });

 useEffect(() => {
   if (!selectedUnitId && (storeUnits as any[]).length > 0) {
     const primary = (storeUnits as any[]).find((u) => u.is_primary) || (storeUnits as any[])[0];
     if (primary?.id) setSelectedUnitId(primary.id);
   }
 }, [storeUnits, selectedUnitId]);

 const presets = ["0,00", "50,00", "100,00", "200,00"];

 const handleOpen = async (e: React.FormEvent) => {
 e.preventDefault();
 setIsOpening(true);
 try {
 const initialBalanceCents = parseReaisToCents(initialAmountStr, false) ?? 0;

 await openRegister({
 data: {
 initialBalanceCents,
 notes: notes.trim() || "Abertura rápida no terminal PDV",
 locationId: selectedUnitId || null,
 },
 });

 toast.success("Caixa aberto com sucesso! Iniciando terminal...");
 await router.invalidate();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao abrir o caixa.");
 } finally {
 setIsOpening(false);
 }
 };

  return (
  <div className="flex min-h-140 items-center justify-center w-full sm:px-0 animate-in fade-in duration-200">
  <div className="w-full max-w-md p-6 sm:p-10 bg-card sm:rounded-lg sm:border border-border/60 space-y-6 text-center">
 <div className="size-14 rounded-lg bg-primary/10 text-primary flex items-center justify-center mx-auto">
 <Banknote className="size-7" />
 </div>
 <div className="space-y-1">
 <h2 className="text-xl font-bold text-foreground">Abertura de Caixa</h2>
 <p className="text-muted-foreground text-xs">
 Informe o fundo de troco inicial para liberar as vendas no PDV.
 </p>
 </div>

 <form onSubmit={handleOpen} className="space-y-4 text-left">
 <div className="space-y-2">
 <Label className="text-xs font-bold text-muted-foreground">Fundo de Troco Inicial (R$)</Label>
 <Input
 type="text"
 value={initialAmountStr}
 onChange={(e) => setInitialAmountStr(e.target.value)}
 placeholder="0,00"
 className="text-lg font-bold text-center h-12 rounded-lg"
 autoFocus
 />
 </div>

 <div className="flex items-center justify-center gap-2">
 {presets.map((val) => (
 <button
 key={val}
 type="button"
 onClick={() => setInitialAmountStr(val)}
 className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer border ${
 initialAmountStr === val
 ? "bg-primary text-primary-foreground border-primary"
 : "bg-muted/40 text-muted-foreground hover:text-foreground border-border/40"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 R$ {val}
 </button>
 ))}
 </div>

 {(storeUnits as any[]).length > 1 && (
 <div className="space-y-2">
 <Label className="text-xs font-bold text-muted-foreground">Unidade / Loja do Terminal</Label>
 <Select value={selectedUnitId} onValueChange={setSelectedUnitId}>
 <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
 <SelectValue placeholder="Selecione a unidade" />
 </SelectTrigger>
 <SelectContent>
 {(storeUnits as any[]).map((u) => (
 <SelectItem key={u.id} value={u.id}>
 {u.label || u.name} {u.city ? `• ${u.city}` : ""}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 )}

 <div className="space-y-2">
 <Label className="text-xs font-bold text-muted-foreground">Observação (Opcional)</Label>
 <Input
 type="text"
 value={notes}
 onChange={(e) => setNotes(e.target.value)}
 placeholder="Ex: Turno da Tarde / Balcão 1"
 className="text-xs rounded-lg h-11 min-h-11"
 />
 </div>

 <Button
 type="submit"
 disabled={isOpening}
 className="w-full text-xs font-bold rounded-lg h-11 bg-primary text-primary-foreground gap-2 cursor-pointer"
 >
 {isOpening ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CheckCircle2 className="size-4" />}
 <span>{isOpening ? "Abrindo Turno..." : "Abrir Caixa & Iniciar Vendas"}</span>
 </Button>
 </form>
 </div>
 </div>
 );
}

export const Route = createFileRoute("/workspace/pdv/")({
 staleTime: 60_000,
 gcTime: 300_000,
 validateSearch: (search: Record<string, unknown>): { mesa?: string; orderId?: string } => ({
 mesa: typeof search.mesa === "string" ? search.mesa : undefined,
 orderId: typeof search.orderId === "string" ? search.orderId : undefined,
 }),
 head: () => ({ meta: [{ title: "Frente de Caixa (PDV) Pro | Waesy" }] }),
 loader: async ({ context }) => {
   try {
     const session = (context as any)?.session;
     const activeRegister = await getActiveRegister().catch(() => null);

     const [catalog, priceTables, store, packages, servicesRes] = await Promise.all([
       listAdminProducts().catch(() => []),
       listPriceTables().catch(() => []),
       ensureWorkspaceStoreSettings((context as any)?.queryClient),
       listWorkspacePackages().catch(() => []),
       listBookingServices().catch(() => ({ data: [] })),
     ]);

     return {
       activeRegister: activeRegister || null,
       catalog: catalog || [],
       packages: packages || [],
       services: (servicesRes as any)?.data || [],
       priceTables: priceTables || [],
       store: store || null,
       userRole: session?.role || "seller",
     };
   } catch (err) {
     console.error("[loader:workspace.pdv.index] Unhandled loader error:", err);
     return { activeRegister: null, catalog: [], packages: [], services: [], priceTables: [], store: null, userRole: "seller" };
   }
 },
 errorComponent: ({ error }) => {
 if (isRedirect(error)) {
 throw error;
 }
 if ((error instanceof Error ? error.message : String(error)) === "CAIXA_FECHADO") {
 return <QuickOpenRegisterInlineCard />;
 }
 if (
 (error instanceof Error ? error.message : String(error)) === "CAIXA_EXPIRADO" ||
 (error instanceof Error ? error.message : String(error)).includes("CAIXA_EXPIRADO")
 ) {
  return (
  <div className="flex min-h-140 items-center justify-center w-full sm:px-0">
  <div className="w-full max-w-md text-center bg-card sm:border border-destructive/30 p-8 sm:p-10 sm:rounded-lg space-y-5">
 <div className="size-16 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
 <MonitorPause className="size-8" />
 </div>
 <div className="space-y-1">
 <h2 className="text-xl font-bold text-foreground">Turno Expirado (+24h)</h2>
 <p className="text-muted-foreground text-xs">
 Este caixa está aberto há mais de 24 horas. Feche o turno atual para auditar os valores e continuar operando.
 </p>
 </div>
 <Button
 size="lg"
 className="w-full text-xs font-bold rounded-lg h-11"
 asChild
 >
 <Link to="/workspace/financeiro/caixa">Ir para Fechamento de Turno</Link>
 </Button>
 </div>
 </div>
 );
 }
 return (
 <div className="p-6 text-sm text-destructive font-medium">
 Erro no PDV: {error instanceof Error ? error.message : String(error)}
 </div>
 );
 },
 component: PdvTerminal,
});

interface CartItem {
 id: string;
 product: any;
 variant: any;
 qty: number;
 selectedModifiers: SelectedModifier[];
 notes?: string;
 unitPriceCents: number;
}

interface SplitPayment {
 method: "cash" | "pix" | "credit" | "debit" | "other";
 amountCents: number;
 payerLabel?: string;
}

function PdvTerminal() {
  const { activeRegister, catalog = [], packages = [], services = [], priceTables = [], store, userRole = "seller" } = ((Route.useLoaderData?.() as any) || {});
  const isManager = Boolean(
    userRole === "owner" ||
    userRole === "admin" ||
    userRole === "manager" ||
    userRole === "platform_admin"
  );
  const search = Route.useSearch() as { mesa?: string; orderId?: string };
  const semantics = useMemo(() => getNicheSemantics(store), [store]);
  const availableModes = useMemo(
    () =>
      semantics.posServiceModes && semantics.posServiceModes.length > 0
        ? semantics.posServiceModes
        : [
            { id: "counter", label: "Balcão (Takeout)", placeholder: "Nome do Cliente" },
            { id: "table", label: "Mesa / Salão", placeholder: "Nº da Mesa" },
            { id: "delivery", label: "Delivery", placeholder: "Endereço / Telefone" },
          ],
    [semantics],
  );

  const isServiceSalonNiche = Boolean(store && isServicesLikeNiche(store) && !isFoodDeliveryNiche(store));
  const { data: openComandasCount = 0 } = useQuery({
    queryKey: ["pdv-open-comandas-count", store?.id, isServiceSalonNiche],
    queryFn: async () => {
      if (isServiceSalonNiche) {
        const today = new Date().toISOString().slice(0, 10);
        const res = await listComandasHistory({
          data: {
            date_from: `${today}T00:00:00.000Z`,
            date_to: `${today}T23:59:59.999Z`,
            status: "open",
            limit: 100,
          },
        }).catch(() => null);
        return Number((res as any)?.summary?.openCount || 0);
      }
      const overview = await getSalonTablesOverview().catch(() => null);
      return Number((overview as any)?.activeComandas?.length || 0);
    },
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
    staleTime: 20_000,
  });

  const [activeView, setActiveView] = useState<"terminal" | "dashboard">("terminal");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [posSettingsOpen, setPosSettingsOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [serviceMode, setServiceMode] = useState<string>(() => (search.mesa ? "table" : (availableModes[0]?.id || "counter")));
  const [tableOrComandaNumber, setTableOrComandaNumber] = useState(search.mesa || "");

  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [mobileTicketOpen, setMobileTicketOpen] = useState(false);
  const [modifiersModalOpen, setModifiersModalOpen] = useState(false);
 const [receiptModalOpen, setReceiptModalOpen] = useState(false);
 const [isTourOpen, setIsTourOpen] = useState(false);
  const [contractSigningInfo, setContractSigningInfo] = useState<{ contractId: string; title: string; signingUrl: string; whatsappLink: string | null } | null>(null);
  const [isGeneratingContract, setIsGeneratingContract] = useState(false);
  const [companionCardOpen, setCompanionCardOpen] = useState(false);
  const [isFloorPlanModalOpen, setIsFloorPlanModalOpen] = useState(false);
  const [managerOverrideOpen, setManagerOverrideOpen] = useState(false);
  const [overrideActionType, setOverrideActionType] = useState<"discount" | "void" | "refund" | "price_override">("void");
  const [overrideTitle, setOverrideTitle] = useState("Autorização Gerencial");
  const [overrideDescription, setOverrideDescription] = useState("Digite o PIN do gerente para continuar.");
  const [pendingAction, setPendingAction] = useState<
    | { type: "remove_item"; id: string }
    | { type: "clear_cart" }
    | { type: "discount"; cents: number }
    | null
  >(null);
  const [pendingDiscountCents, setPendingDiscountCents] = useState(0);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [suspendedSales, setSuspendedSales] = useState<
    Array<{ id: string; label: string; items: CartItem[]; createdAt: string }>
  >([]);
  const [suspendedModalOpen, setSuspendedModalOpen] = useState(false);
  const floorPlan = (store as any)?.floor_plan || null;

  const handleRequestRemoveItem = (id: string) => {
    if (isManager) {
      removeItem(id);
      return;
    }
    setPendingAction({ type: "remove_item", id });
    setOverrideActionType("void");
    setOverrideTitle("Autorização para Cancelar Item");
    setOverrideDescription("A exclusão de item do ticket exige validação de PIN de supervisor/gerente.");
    setManagerOverrideOpen(true);
  };

  const handleRequestUpdateQty = (id: string, delta: number) => {
    const item = cart.find((i) => i.id === id);
    if (!item) return;
    if (item.qty + delta <= 0) {
      handleRequestRemoveItem(id);
      return;
    }
    updateQty(id, delta);
  };

  const handleRequestClearCart = () => {
    if (cart.length === 0) return;
    if (isManager) {
      setCart([]);
      return;
    }
    setPendingAction({ type: "clear_cart" });
    setOverrideActionType("void");
    setOverrideTitle("Autorização para Cancelar Ticket");
    setOverrideDescription("O cancelamento de toda a venda em andamento exige validação de PIN de supervisor/gerente.");
    setManagerOverrideOpen(true);
  };

  const handleGenerateContractFromPOS = async (orderId: string) => {
    setIsGeneratingContract(true);
    try {
      toast.loading("Gerando contrato...", { id: "pos-contract" });
      const res = await generateContractFromOrder({ data: { orderId } });
      toast.success("Contrato gerado", { id: "pos-contract" });
      setContractSigningInfo({
        contractId: res.contract.id,
        title: res.contract.title,
        signingUrl: res.signingUrl || "",
        whatsappLink: res.whatsappLink ?? null,
      });
    } catch (err: any) {
      toast.error(err.message || "Erro ao gerar contrato para venda do PDV.", { id: "pos-contract" });
    } finally {
      setIsGeneratingContract(false);
    }
  };
 const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
 const [quickMovementModalOpen, setQuickMovementModalOpen] = useState(false);
 const [quickMovementType, setQuickMovementType] = useState<"sangria" | "suprimento">("sangria");
 const [quickMovementAmount, setQuickMovementAmount] = useState("");
 const [quickMovementReason, setQuickMovementReason] = useState("");

 const [isFullscreen, setIsFullscreen] = useState(false);
 const [paperWidth, setPaperWidth] = useState<"80mm" | "58mm">("80mm");
 const [lastSaleReceipt, setLastSaleReceipt] = useState<any | null>(null);
 const [isPrintingDirectEscPos, setIsPrintingDirectEscPos] = useState(false);

 const [selectedItemForModifiers, setSelectedItemForModifiers] = useState<{
 product: any;
 variant: any;
 } | null>(null);

 const searchInputRef = useRef<HTMLInputElement>(null);

 // Tabelas de Preço & Cliente
 const defaultTable = (priceTables || []).find((t: any) => t.is_default) || (priceTables || [])[0];
 const [selectedTableId, setSelectedTableId] = useState<string>(defaultTable?.id || "default");
 const [customerDoc, setCustomerDoc] = useState("");

 const activeTable = useMemo(() => {
 return (priceTables || []).find((t: any) => t.id === selectedTableId) || defaultTable;
 }, [priceTables, selectedTableId, defaultTable]);

 // Função para calcular o preço ajustado de acordo com a tabela
 const calculateTablePrice = (baseCents: number) => {
 if (!activeTable) return baseCents;
 if (activeTable.adjustment_type === "percentage_discount") {
 const discount = (baseCents * Number(activeTable.adjustment_value || 0)) / 100;
 return Math.max(0, Math.round(baseCents - discount));
 }
 if (activeTable.adjustment_type === "percentage_markup") {
 const markup = (baseCents * Number(activeTable.adjustment_value || 0)) / 100;
 return Math.round(baseCents + markup);
 }
 return baseCents;
 };

 // Múltiplos pagamentos no checkout (respeita a política global do canal PDV)
 const pdvPaymentMethods = useMemo(() => {
   const policy = resolveStorePaymentPolicy(store);
   const pdvMethods = policy.channels.pdv.methods;
   const all = [
     { id: "cash", label: "Dinheiro", icon: Banknote, enabled: pdvMethods.cash.enabled },
     { id: "pix", label: "PIX", icon: QrCode, enabled: pdvMethods.pix.enabled },
     { id: "debit", label: "Débito", icon: CreditCard, enabled: pdvMethods.debit_card.enabled },
     { id: "credit", label: "Crédito", icon: CreditCard, enabled: pdvMethods.credit_card.enabled },
   ];
   const active = all.filter((m) => m.enabled);
   return active.length > 0 ? active : all;
 }, [store]);

 const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<"cash" | "pix" | "credit" | "debit" | "other">(
   () => (pdvPaymentMethods[0]?.id as any) || "cash",
 );
 const [splitPayments, setSplitPayments] = useState<SplitPayment[]>([]);
 const [paymentAmountInput, setPaymentAmountInput] = useState("");
 const [discountInput, setDiscountInput] = useState("");
 const [splitCount, setSplitCount] = useState<number>(1);

 // Categorias extraídas dos produtos, combos e serviços
 const categories = useMemo(() => {
 const set = new Set<string>();
 if ((packages || []).length > 0) set.add("Combos & Pacotes");
 if ((services || []).length > 0) set.add("Serviços");
 (catalog || []).forEach((p: any) => {
 if (p.category?.name) set.add(p.category.name);
 else if (p.category_name) set.add(p.category_name);
 });
 return Array.from(set);
 }, [catalog, packages, services]);

 // Lista achatada de produtos + combos/pacotes + serviços
 const flatProducts = useMemo(() => {
 const flat: any[] = [];
 (catalog || []).forEach((p: any) => {
 const variants = p.product_variants || p.variants || [];
 if (variants.length > 0) {
 variants.forEach((v: any) => {
 flat.push({ product: p, variant: v });
 });
 } else {
 flat.push({
 product: p,
 variant: { id: p.id, sku: p.sku || p.slug, price_override_cents: p.price_cents },
 });
 }
 });
 (packages || [])
   .filter((pkg: any) => pkg.is_active !== false)
   .forEach((pkg: any) => {
     flat.push({
       product: {
         id: pkg.id,
         title: pkg.title,
         slug: pkg.slug || pkg.id,
         price_cents: pkg.price_cents,
         image_url: pkg.cover_image_url || null,
         category_name: "Combos & Pacotes",
         __posKind: "package",
         __rawPackage: pkg,
       },
       variant: {
         id: pkg.id,
         sku: `PKG-${String(pkg.id).slice(0, 6).toUpperCase()}`,
         price_override_cents: pkg.price_cents,
       },
     });
   });
 (services || [])
   .filter((svc: any) => svc.status !== "archived")
   .forEach((svc: any) => {
     flat.push({
       product: {
         id: svc.id,
         title: svc.title,
         slug: svc.id,
         price_cents: svc.price_cents,
         image_url: svc.image_url || null,
         category_name: "Serviços",
         __posKind: "service",
       },
       variant: {
         id: svc.id,
         sku: `SRV-${String(svc.id).slice(0, 6).toUpperCase()}`,
         price_override_cents: svc.price_cents,
       },
     });
   });
 return flat;
 }, [catalog, packages, services]);

 // Contagem O(1) de produtos por categoria
 const categoryCounts = useMemo(() => {
 const map = new Map<string, number>();
 flatProducts.forEach((item: any) => {
 const catName = item.product.category?.name || item.product.category_name;
 if (catName) {
 map.set(catName, (map.get(catName) || 0) + 1);
 }
 });
 return map;
 }, [flatProducts]);

 const cartItemCount = useMemo(() => cart.reduce((acc, i) => acc + i.qty, 0), [cart]);

 // Filtro por busca e categoria
 const filteredProducts = useMemo(() => {
 return flatProducts.filter((item) => {
 const matchCategory =
 selectedCategory === "all" ||
 item.product.category?.name === selectedCategory ||
 item.product.category_name === selectedCategory;

 if (!matchCategory) return false;

 if (!searchQuery) return true;
 const q = searchQuery.toLowerCase();
 return (
 item.product.title.toLowerCase().includes(q) ||
 (item.variant.sku && item.variant.sku.toLowerCase().includes(q))
 );
 });
 }, [flatProducts, searchQuery, selectedCategory]);

 // Atalhos de Teclado Globais (F2, F4, F7, F8, F11, ESC)
 useEffect(() => {
 const handleKeyDown = (e: KeyboardEvent) => {
 if (e.key === "F2") {
 e.preventDefault();
 searchInputRef.current?.focus();
 searchInputRef.current?.select();
 } else if (e.key === "F4") {
 e.preventDefault();
 if (cart.length > 0) {
 handleOpenCheckout();
 }
 } else if (e.key === "F7") {
 e.preventDefault();
 openQuickMovement("sangria");
 } else if (e.key === "F8") {
 e.preventDefault();
 openQuickMovement("suprimento");
 } else if (e.key === "Escape") {
 if (checkoutOpen) setCheckoutOpen(false);
 else if (receiptModalOpen) setReceiptModalOpen(false);
 else if (modifiersModalOpen) setModifiersModalOpen(false);
 else if (shortcutsModalOpen) setShortcutsModalOpen(false);
 }
 };

 window.addEventListener("keydown", handleKeyDown);
 return () => window.removeEventListener("keydown", handleKeyDown);
 }, [cart, checkoutOpen, receiptModalOpen, modifiersModalOpen, shortcutsModalOpen]);

 const toggleFullscreen = () => {
 if (!document.fullscreenElement) {
 document.documentElement.requestFullscreen().catch(() => {});
 setIsFullscreen(true);
 } else {
 if (document.exitFullscreen) {
 document.exitFullscreen().catch(() => {});
 setIsFullscreen(false);
 }
 }
 };

 const handleProductClick = (product: any, variant: any) => {
 const hasModifiers =
 Array.isArray(product.option_groups) && product.option_groups.length > 0;
 if (hasModifiers) {
 setSelectedItemForModifiers({ product, variant });
 setModifiersModalOpen(true);
 } else {
 handleConfirmModifiers(product, variant, []);
 }
 };

 const handleConfirmModifiers = (
 product: any,
 variant: any,
 selectedModifiers: SelectedModifier[],
 notes?: string,
 ) => {
 const rawPrice = variant.price_override_cents ?? product.price_cents ?? 0;
 const basePrice = calculateTablePrice(rawPrice);
 const modifiersDelta = selectedModifiers.reduce((acc, m) => acc + m.priceDeltaCents, 0);
 const unitPriceCents = basePrice + modifiersDelta;

 setCart((prev) => {
 const existingIdx = prev.findIndex(
 (i) =>
 i.product.id === product.id &&
 i.variant.id === variant.id &&
 !notes &&
 selectedModifiers.length === 0,
 );
 if (existingIdx >= 0) {
 const updated = [...prev];
 updated[existingIdx].qty += 1;
 return updated;
 }
 return [
 ...prev,
 {
 id: crypto.randomUUID(),
 product,
 variant,
 qty: 1,
 selectedModifiers,
 notes,
 unitPriceCents,
 },
 ];
 });
 };

 const handlePosBarcodeScan = (rawCode: string) => {
   const trimmed = rawCode.trim();
   if (!trimmed) return;

   const weighable = parseWeighableEan13(trimmed);
   const lookupKey = (weighable?.productCode || trimmed).toLowerCase();

   const matched = flatProducts.find((item) => {
     const sku = String(item.variant?.sku || "").toLowerCase();
     const barcode = String(item.variant?.barcode || item.product?.barcode || "").toLowerCase();
     const slug = String(item.product?.slug || "").toLowerCase();
     return (
       sku === lookupKey ||
       barcode === lookupKey ||
       sku === trimmed.toLowerCase() ||
       barcode === trimmed.toLowerCase() ||
       (weighable !== null && slug.includes(lookupKey))
     );
   });

   if (!matched) {
     setSearchQuery(trimmed);
     toast.info(`Código "${trimmed}" filtrado na busca.`);
     return;
   }

   if (weighable) {
     const rawPrice = matched.variant?.price_override_cents ?? matched.product?.price_cents ?? 0;
     const perKgCents = calculateTablePrice(rawPrice);
     const totalCents = calcWeightedItemPriceCents({
       pricePerKgCents: perKgCents,
       weightKg: weighable.weightKg,
     });
     setCart((prev) => [
       ...prev,
       {
         id: crypto.randomUUID(),
         product: matched.product,
         variant: matched.variant,
         qty: 1,
         selectedModifiers: [],
         notes: `${weighable.weightKg.toFixed(3)} kg × ${formatMoney(perKgCents)}/kg`,
         unitPriceCents: totalCents,
       },
     ]);
     toast.success(
       `${matched.product.title || matched.product.name} (${weighable.weightKg.toFixed(3)} kg) adicionado.`
     );
     return;
   }

   handleProductClick(matched.product, matched.variant);
   toast.success(`${matched.product.title || matched.product.name} adicionado via leitor.`);
 };

 useUSBScanner({
   enabled: !checkoutOpen && !scannerOpen && !managerOverrideOpen && !suspendedModalOpen,
   onScan: (res) => handlePosBarcodeScan(res.raw),
 });

 const handleSuspendCurrentCart = () => {
   if (cart.length === 0) return;
   const nextEntry = {
     id: crypto.randomUUID(),
     label: tableOrComandaNumber?.trim() || `Venda #${suspendedSales.length + 1}`,
     items: cart,
     createdAt: new Date().toLocaleTimeString("pt-BR", {
       hour: "2-digit",
       minute: "2-digit",
     }),
   };
   setSuspendedSales((prev) => [nextEntry, ...prev]);
   setCart([]);
   setTableOrComandaNumber("");
   toast.success(`"${nextEntry.label}" suspensa. Caixa liberado para novo cliente.`);
 };

 const handleResumeSuspendedSale = (entryId: string) => {
   const found = suspendedSales.find((s) => s.id === entryId);
   if (!found) return;
   setCart(found.items);
   setSuspendedSales((prev) => prev.filter((s) => s.id !== entryId));
   setSuspendedModalOpen(false);
   toast.success(`"${found.label}" retomada no ticket.`);
 };

 const updateQty = (id: string, delta: number) => {
 setCart((prev) =>
 prev
 .map((i) => {
 if (i.id === id) {
 const next = i.qty + delta;
 return next > 0 ? { ...i, qty: next } : null;
 }
 return i;
 })
 .filter(Boolean) as CartItem[],
 );
 };

 const removeItem = (id: string) => {
 setCart((prev) => prev.filter((i) => i.id !== id));
 };

 // Totais do Carrinho
 const cartSubtotal = useMemo(() => {
 return cart.reduce((acc, item) => acc + item.unitPriceCents * item.qty, 0);
 }, [cart]);

 const discountCents = useMemo(() => {
 if (!discountInput) return 0;
 return parseCurrencyInputToCents(discountInput);
 }, [discountInput]);

 const cartTotal = Math.max(0, cartSubtotal - discountCents);

 // Múltiplos pagamentos: valor total pago acumulado
 const totalPaidSoFar = useMemo(() => {
 return splitPayments.reduce((acc, p) => acc + p.amountCents, 0);
 }, [splitPayments]);

 const remainingToPay = Math.max(0, cartTotal - totalPaidSoFar);

 const handleOpenCheckout = () => {
   setMobileTicketOpen(false);
   setSplitPayments([]);
   setSplitCount(1);
   setPaymentAmountInput((cartTotal / 100).toFixed(2).replace(".", ","));
   setCheckoutOpen(true);
 };

 const handleSplitBillByPeople = (count: number) => {
   const countClamped = Math.max(1, count);
   setSplitCount(countClamped);
   if (countClamped === 1) {
     setPaymentAmountInput((remainingToPay / 100).toFixed(2).replace(".", ","));
     return;
   }
   const baseTotal = splitPayments.length === 0 ? cartTotal : remainingToPay;
   const remainingSlots = Math.max(1, countClamped - splitPayments.length);
   const shareCents = Math.floor(baseTotal / remainingSlots);
   setPaymentAmountInput((shareCents / 100).toFixed(2).replace(".", ","));
 };

 const handleAddSplitPayment = (customLabel?: string) => {
   const cents = parseCurrencyInputToCents(paymentAmountInput);
   if (cents <= 0) {
     toast.error("Informe um valor válido de pagamento.");
     return;
   }

   const payerLabel =
     customLabel ||
     (splitCount > 1 ? `Pagador ${splitPayments.length + 1}` : undefined);

   setSplitPayments((prev) => [
     ...prev,
     { method: selectedPaymentMethod, amountCents: cents, payerLabel },
   ]);

   const nextRemaining = Math.max(0, remainingToPay - cents);
   if (nextRemaining > 0 && splitCount > 1) {
     const remainingSlots = Math.max(1, splitCount - (splitPayments.length + 1));
     const nextShare = Math.floor(nextRemaining / remainingSlots);
     setPaymentAmountInput((nextShare / 100).toFixed(2).replace(".", ","));
   } else {
     setPaymentAmountInput((nextRemaining / 100).toFixed(2).replace(".", ","));
   }
 };

 const handleRemoveSplitPayment = (index: number) => {
   setSplitPayments((prev) => prev.filter((_, i) => i !== index));
 };

 const handlePrintThermal = (paperWidth: "80mm" | "58mm" = "80mm") => {
   if (!lastSaleReceipt) return;
   const receiptData: ThermalReceiptData = {
     storeName: store?.name || "Comércio Local",
     storeCnpj: store?.cnpj || undefined,
     storeAddress: store?.address || undefined,
     storePhone: store?.phone || undefined,
     saleId: lastSaleReceipt.saleId,
     date: lastSaleReceipt.date,
     serviceMode: lastSaleReceipt.serviceMode,
     tableOrComanda: lastSaleReceipt.tableOrComandaNumber,
     customerDoc: lastSaleReceipt.customerDoc,
     customerName: lastSaleReceipt.customerName,
     items: (lastSaleReceipt.items || []).map((i: any) => ({
       title: i.product?.title || "Item",
       qty: i.qty,
       unitPriceCents: i.unitPriceCents,
       totalCents: i.unitPriceCents * i.qty,
       sku: i.variant?.sku,
       modifiers: (i.selectedModifiers || []).map((m: any) => ({
         label: m.title || m.label,
         priceDeltaCents: m.priceDeltaCents || 0,
       })),
     })),
     subtotalCents: lastSaleReceipt.subtotal,
     discountCents: lastSaleReceipt.discount,
     totalCents: lastSaleReceipt.total,
     amountPaidCents: lastSaleReceipt.amountPaid,
     changeCents: lastSaleReceipt.change,
     payments: (lastSaleReceipt.effectivePayments || []).map((p: any) => ({
       method: p.method,
       amountCents: p.amountCents,
       payerLabel: p.payerLabel,
     })),
   };
   printThermalReceipt(receiptData, paperWidth);
 };

 const handlePrintEscPosDirect = async () => {
   if (!lastSaleReceipt) return;
   setIsPrintingDirectEscPos(true);
   try {
     const receiptData = {
       storeName: store?.name || "Comércio Local",
       storeCnpj: store?.cnpj || undefined,
       storeAddress: store?.address || undefined,
       orderNumber: lastSaleReceipt.saleId,
       orderDate: formatDateTime(lastSaleReceipt.date),
       customerName: lastSaleReceipt.customerName || (lastSaleReceipt.customerDoc ? `CPF: ${lastSaleReceipt.customerDoc}` : "Consumidor Final"),
       customerPhone: store?.phone,
       items: (lastSaleReceipt.items || []).map((i: any) => ({
         name: i.product?.title || i.title || "Item",
         qty: i.qty || 1,
         priceCents: i.unitPriceCents || 0,
       })),
       subtotalCents: lastSaleReceipt.subtotal || 0,
       discountCents: lastSaleReceipt.discount || 0,
       totalCents: lastSaleReceipt.total || 0,
       paymentMethod: (lastSaleReceipt.effectivePayments || []).map((p: any) => p.method?.toUpperCase()).join(" + ") || "DINHEIRO",
       channelSource: `PDV ${lastSaleReceipt.serviceMode?.toUpperCase() || "BALCÃO"}`,
       width: "80mm" as const,
     };

     const bytes = buildEscPosReceipt(receiptData);

     if (typeof navigator !== "undefined" && "serial" in navigator) {
       try {
         await sendBytesToSerialPrinter(bytes);
         toast.success("Cupom impresso diretamente na impressora térmica!");
         return;
       } catch (serialErr: any) {
         if (serialErr.message?.includes("Nenhuma porta")) {
           toast.info("Nenhuma impressora serial selecionada. Abrindo impressão do sistema.");
         } else {
           console.warn("[PDV] Porta serial:", serialErr);
         }
       }
     }

     handlePrintThermal("80mm");
   } catch (err: any) {
     toast.error(err?.message || "Erro ao comunicar com a impressora térmica.");
   } finally {
     setIsPrintingDirectEscPos(false);
   }
 };

 // Finalizar Venda
 const handleFinalizeSale = async () => {
 if (cart.length === 0) {
 toast.error("O ticket está vazio.");
 return;
 }

 const effectivePayments =
 splitPayments.length > 0
 ? splitPayments
 : [{ method: selectedPaymentMethod, amountCents: cartTotal }];

 const totalPaid = effectivePayments.reduce((acc, p) => acc + p.amountCents, 0);

 if (totalPaid < cartTotal) {
 toast.error(
 `Faltam ${formatMoney(cartTotal - totalPaid)} para cobrir o total da venda.`,
 );
 return;
 }

 const primaryPaymentMethod = effectivePayments[0].method;
 const changeCents = primaryPaymentMethod === "cash" ? Math.max(0, totalPaid - cartTotal) : 0;

 setIsProcessing(true);
 try {
 const physicalItems = cart.filter((i) => !i.product.__posKind);
 const serviceOrPackageItems = cart.filter((i) => Boolean(i.product.__posKind));

 let res: any = null;
 if (physicalItems.length > 0) {
 const itemsPayload = physicalItems.map((i) => ({
 variantId: i.variant.id,
 qty: i.qty,
 priceCents: i.unitPriceCents,
 title: i.product.title,
 sku: i.variant.sku || i.product.slug,
 }));

 res = await processPOSSale({
 data: {
 registerId: activeRegister?.id,
 items: itemsPayload,
 paymentMethod: primaryPaymentMethod,
 discountCents: discountCents,
 amountPaidCents: totalPaid,
 customerName: customerDoc.trim()
 ? `${serviceMode.toUpperCase()}: ${tableOrComandaNumber || "Balcão"} | CPF: ${customerDoc}`
 : serviceMode !== "takeout"
 ? `${serviceMode.toUpperCase()} ${tableOrComandaNumber}`
 : "Cliente Avulso Balcão",
 },
 });
 }

 for (const spItem of serviceOrPackageItems) {
 const spRes = await sellPackageOrServiceAtPos({
 data: {
 kind: spItem.product.__posKind,
 item_id: spItem.product.id,
 qty: spItem.qty,
 payment_method: primaryPaymentMethod,
 register_id: activeRegister?.id,
 customer_name: customerDoc.trim() ? `CPF: ${customerDoc}` : "Cliente Balcão PDV",
 discount_cents: physicalItems.length === 0 ? discountCents : 0,
 },
 });
 if (!res?.orderId && spRes?.order_id) {
 res = { orderId: spRes.order_id };
 }
 }

  if (res?.orderId && effectivePayments.length > 1) {
    const mapPosMethod = (
      m: string,
    ): "cash" | "pix" | "credit_card" | "debit_card" | "other" =>
      m === "credit" ? "credit_card" : m === "debit" ? "debit_card" : m === "cash" || m === "pix" ? m : "other";
    await processPosMultiPayment({
      data: {
        orderId: res.orderId,
        cashRegisterId: activeRegister?.id,
        payments: effectivePayments.map((p) => ({
          paymentMethod: mapPosMethod(p.method),
          amountCents: p.amountCents,
          changeCents: p.method === "cash" ? changeCents : 0,
          installments: 1,
          payerName: "payerLabel" in p ? p.payerLabel : undefined,
        })),
      },
    }).catch((multiErr: any) => {
      console.warn("[PDV] Falha ao gravar desdobramento pos_multi_payments:", multiErr?.message || multiErr);
      toast.warning("Venda concluída, mas o desdobramento multi-pagamento precisou de fallback.");
    });
  }

  toast.success("Venda finalizada");
 playCashRegisterSound();

 setLastSaleReceipt({
 orderId: res?.orderId,
		saleId: res?.receiptId || res?.orderId || `PDV${Date.now().toString(36).toUpperCase().slice(-6)}`,
 items: cart,
 subtotal: cartSubtotal,
 discount: discountCents,
 total: cartTotal,
 paymentMethod: primaryPaymentMethod,
 effectivePayments,
 amountPaid: totalPaid,
 change: changeCents,
 customerDoc,
 serviceMode,
 tableOrComandaNumber,
 date: new Date().toISOString(),
 });

 // Limpar ticket
 setCart([]);
 setDiscountInput("");
 setTableOrComandaNumber("");
 setCustomerDoc("");
 setSplitPayments([]);
 setCheckoutOpen(false);
 setReceiptModalOpen(true);
 } catch (err: any) {
 toast.error(err.message || "Erro ao processar venda no PDV.");
 } finally {
 setIsProcessing(false);
 }
 };

 // Envia itens para a comanda de mesa / cozinha sem cobrar agora
 const handleSendItemsToTable = async () => {
 if (cart.length === 0) return;
 if (!tableOrComandaNumber.trim()) {
 toast.error("Informe o número da mesa antes de enviar.");
 return;
 }

 setIsProcessing(true);
 try {
 const itemsPayload = cart.map((i) => ({
 productId: i.product.id,
 variantId: i.variant?.id && i.variant.id !== i.product.id ? i.variant.id : null,
 productTitle: i.product.title,
 qty: i.qty,
 unitPriceCents: i.unitPriceCents,
 totalCents: i.unitPriceCents * i.qty,
 selectedOptions: i.selectedModifiers?.reduce((acc: any, m: any) => {
 acc[m.id] = { label: m.label, price_modifier_cents: m.priceModifierCents };
 return acc;
 }, {}),
 notes: null,
 }));

 await addItemsToTableComanda({
 data: {
 tableNumber: tableOrComandaNumber,
 orderId: search.orderId,
 items: itemsPayload,
 },
 });

 toast.success("Itens enviados à cozinha");
 setCart([]);
 setMobileTicketOpen(false);
 } catch (err: any) {
 toast.error(err.message || "Erro ao lançar itens na mesa.");
 } finally {
 setIsProcessing(false);
 }
 };

 // Movimentação Rápida (Sangria / Suprimento)
 const openQuickMovement = (type: "sangria" | "suprimento") => {
 setQuickMovementType(type);
 setQuickMovementAmount("");
 setQuickMovementReason("");
 setQuickMovementModalOpen(true);
 };

 const handleQuickMovementSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (isProcessing) return;
 const cents = parseCurrencyInputToCents(quickMovementAmount);
 if (cents <= 0) {
 toast.error("Informe um valor válido.");
 return;
 }
 if (!quickMovementReason.trim()) {
 toast.error("Informe a justificativa.");
 return;
 }

 setIsProcessing(true);
 try {
 const finalCents = quickMovementType === "sangria" ? -Math.abs(cents) : Math.abs(cents);
 await addRegisterEntry({
 data: {
 registerId: activeRegister.id,
 amountCents: finalCents,
 method: "cash",
 description: `[${quickMovementType.toUpperCase()}] ${quickMovementReason.trim()}`,
 },
 });

 toast.success(quickMovementType === "sangria" ? "Sangria registrada" : "Suprimento registrado");
 setQuickMovementModalOpen(false);
 } catch (err: any) {
 toast.error(err.message || "Erro na movimentação.");
 } finally {
 setIsProcessing(false);
 }
 };

 const handlePrintBlindClosing = () => {
    if (!activeRegister) {
      toast.error("Nenhum caixa aberto no momento.");
      return;
    }
    const receiptData: ThermalReceiptData = {
      storeName: store?.name || "Terminal PDV Waesy",
      saleId: `TURNO-${activeRegister.id?.slice(0, 8) || "01"}`,
      date: new Date().toISOString(),
      serviceMode: "Conferência Cega de Turno",
      items: [
        {
          title: "Total Vendas do Turno",
          qty: 1,
          unitPriceCents: activeRegister.total_sales_cents || 0,
          totalCents: activeRegister.total_sales_cents || 0,
        },
      ],
      subtotalCents: activeRegister.total_sales_cents || 0,
      totalCents: activeRegister.total_sales_cents || 0,
      amountPaidCents: activeRegister.total_sales_cents || 0,
      payments: [
        {
          method: "Apuracao Cega (Dinheiro / Cartao / Pix)",
          amountCents: activeRegister.total_sales_cents || 0,
        },
      ],
      notes: `Abertura: ${formatDateTime(activeRegister.opened_at || new Date().toISOString())}\nImpressao: ${formatDateTime(new Date().toISOString())}\n--------------------------------\nConferencia fisica obrigatoria\nAssinatura do Operador:\n\n________________________________\nWaesy PDV - Operacao Segura`,
    };
    printThermalReceipt(receiptData, paperWidth);
    toast.success("Conferência cega enviada para impressão térmica!");
  };

  if (!activeRegister) {
    return <QuickOpenRegisterInlineCard />;
  }

  if (activeRegister.isExpired) {
    return (
      <div className="flex min-h-140 items-center justify-center w-full px-4 sm:px-0 animate-in fade-in duration-200">
        <div className="w-full max-w-md p-6 sm:p-10 bg-card sm:rounded-lg sm:border border-border/60 space-y-6 text-center">
          <div className="size-14 rounded-lg bg-warning/10 text-warning-strong flex items-center justify-center mx-auto">
            <Clock className="size-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-foreground">Turno Expirado (+24h)</h2>
            <p className="text-muted-foreground text-xs">
              Este caixa está aberto há mais de 24 horas. Feche o turno atual para auditar os valores e continuar operando.
            </p>
          </div>
          <Button size="lg" className="w-full text-xs font-bold rounded-lg h-11" asChild>
            <Link to="/workspace/financeiro/caixa">Ir para Fechamento de Turno</Link>
          </Button>
        </div>
      </div>
    );
  }

  const renderTicketBody = () => (
    <div className="flex flex-col h-full bg-card min-h-0">
      {/* Header do Ticket */}
      <div className="p-4 border-b border-border/70 flex items-center justify-between bg-muted/20 shrink-0">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-4 text-primary" />
          <div>
            <h2 className="text-xs font-bold text-foreground">Ticket de Venda</h2>
            <p className="text-xs text-muted-foreground">
              {serviceMode === "takeout"
                ? "Balcão"
                : `${serviceMode.toUpperCase()}: ${tableOrComandaNumber || "Sem nº"}`}
            </p>
          </div>
        </div>
        {cart.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRequestClearCart}
            className="h-11 min-h-11 sm:h-11 min-h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer"
          >
            Limpar
          </Button>
        )}
      </div>

      {/* Lista de Itens do Ticket */}
      <ScrollArea className="flex-1 p-3">
        {cart.length === 0 ? (
          <div className="py-24 text-center text-muted-foreground space-y-2">
            <ShoppingCart className="size-10 opacity-20 mx-auto" />
            <p className="text-xs font-bold text-foreground">Ticket Vazio</p>
            <p className="text-xs opacity-70">Toque nos produtos ao lado para adicionar</p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 truncate">
                    <span className="font-bold text-foreground">{item.product.title}</span>
                    {item.variant.sku && item.variant.sku !== "DEFAULT" && (
                      <p className="text-xs text-muted-foreground font-mono">
                        {item.variant.sku}
                      </p>
                    )}
                    {item.selectedModifiers.length > 0 && (
                      <p className="text-xs text-primary font-medium mt-1">
                        + {item.selectedModifiers.map((m) => m.title).join(", ")}
                      </p>
                    )}
                  </div>
                  <span className="font-bold text-foreground font-mono">
                    {formatMoney(item.unitPriceCents * item.qty)}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1 bg-background border border-border rounded-lg p-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 min-h-11 sm:size-8 rounded-lg cursor-pointer"
                      onClick={() => handleRequestUpdateQty(item.id, -1)}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="w-8 text-center font-bold font-mono text-xs">{item.qty}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 min-h-11 sm:size-8 rounded-lg cursor-pointer"
                      onClick={() => updateQty(item.id, 1)}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 min-h-11 sm:size-8 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                    onClick={() => handleRequestRemoveItem(item.id)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>

      {/* Resumo Financeiro & Botão de Cobrança */}
      <div className="p-4 border-t border-border/70 space-y-3 bg-muted/20 shrink-0">
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="font-mono">{formatMoney(cartSubtotal)}</span>
          </div>
          {discountCents > 0 && (
            <div className="flex items-center justify-between text-success-strong font-bold">
              <span>Desconto</span>
              <span className="font-mono">-{formatMoney(discountCents)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-base font-black text-foreground pt-2 border-t border-border/40">
            <span>Total a Cobrar</span>
            <span className="font-mono text-lg">{formatMoney(cartTotal)}</span>
          </div>
        </div>

        {serviceMode === "table" && tableOrComandaNumber ? (
          <div className="space-y-2">
            <Button
              size="lg"
              onClick={handleSendItemsToTable}
              disabled={cart.length === 0 || isProcessing}
              className="w-full h-12 rounded-lg font-bold text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-2 cursor-pointer shadow-xs"
            >
              <Utensils className="size-4" />
              <span>Enviar para a Cozinha (Mesa {tableOrComandaNumber})</span>
              <span className="font-mono ml-auto text-sm">{formatMoney(cartTotal)}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenCheckout}
              disabled={cart.length === 0}
              className="w-full h-11 min-h-11 sm:h-9 rounded-lg font-bold text-xs gap-2 cursor-pointer"
            >
              <CreditCard className="size-3.5" />
              <span>Receber / Cobrar no Balcão [F4]</span>
            </Button>
          </div>
        ) : (
          <Button
            size="lg"
            onClick={handleOpenCheckout}
            disabled={cart.length === 0}
            className="w-full h-12 rounded-lg font-bold text-xs bg-primary text-primary-foreground gap-2 cursor-pointer shadow-xs"
          >
            <CreditCard className="size-4" />
            <span>Cobrar [F4]</span>
            <span className="font-mono ml-auto text-sm">{formatMoney(cartTotal)}</span>
          </Button>
        )}
      </div>
    </div>
  );

 return (
 <div className="flex flex-col h-full max-h-screen overflow-hidden bg-background rounded-lg border border-border/80 shadow-xs">
 {/* ── BARRA CANÔNICA OPERACIONAL (POS Header) ── */}
 <WorkspaceCanonicalToolbar
   title="Frente de Caixa"
   className="px-4 pt-3 pb-2 border-b border-border/70 bg-card shrink-0"
   tabs={[
     { id: "terminal", label: "Terminal PDV", icon: ShoppingCart },
     { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
   ]}
   activeTab={activeView}
   onTabChange={(val) => setActiveView(val as "terminal" | "dashboard")}
   searchValue={searchQuery}
   onSearchChange={setSearchQuery}
   searchPlaceholder={semantics.searchItemPlaceholder || "Buscar por nome ou código de barras... [F2]"}
   filterSlot={
     <div className="flex items-center gap-2 flex-nowrap">
       <Button
         type="button"
         variant="outline"
         onClick={() => setScannerOpen(true)}
         title="Scanner de Código de Barras / Balança EAN-13"
         aria-label="Abrir leitor de código de barras"
         className="h-11 min-h-11 sm:h-9 sm:min-h-0 shrink-0 rounded-lg px-3 gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
       >
         <Barcode className="size-4 text-primary" aria-hidden="true" />
         <span className="hidden 2xl:inline text-xs font-semibold">Leitor</span>
       </Button>

       {/* Seletor de Modo de Atendimento Dinâmico por Nicho */}
       <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-lg border border-border/60 shrink-0">
         {availableModes.map((mode: any) => {
           const isSelected = serviceMode === mode.id;
           return (
             <button
               key={mode.id}
               type="button"
               onClick={() => setServiceMode(mode.id)}
               className={`h-9 min-h-9 sm:h-7 sm:min-h-0 px-3 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors duration-200 cursor-pointer border whitespace-nowrap ${
                 isSelected
                   ? "bg-card text-foreground border-border"
                   : "border-transparent text-muted-foreground hover:text-foreground"
               } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
             >
               <span>{mode.label}</span>
             </button>
           );
         })}
       </div>

       {/* Identificador Dinâmico (ex: Mesa, Comanda, Nome do Viajante, Reserva) */}
       {(() => {
         const currentModeObj = availableModes.find((m: any) => m.id === serviceMode);
         if (currentModeObj && currentModeObj.placeholder) {
           return (
             <div className="w-36 shrink-0">
               <Input
                 placeholder={currentModeObj.placeholder}
                 value={tableOrComandaNumber}
                 onChange={(e) => setTableOrComandaNumber(e.target.value)}
                 className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs rounded-lg font-mono text-center bg-background"
               />
             </div>
           );
         }
         return null;
       })()}

       {suspendedSales.length > 0 ? (
         <Button
           type="button"
           variant="outline"
           size="sm"
           onClick={() => setSuspendedModalOpen(true)}
           className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-2 px-3 border-primary/40 text-primary shrink-0 focus-visible:ring-2"
         >
           <Clock className="size-3.5" aria-hidden="true" />
           <span>Suspensas ({suspendedSales.length})</span>
         </Button>
       ) : null}

       <DropdownMenu>
         <DropdownMenuTrigger asChild>
           <Button
             type="button"
             variant="outline"
             size="sm"
             className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-2 px-3 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
             title="Ações operacionais do caixa"
           >
             <MoreHorizontal className="size-4" aria-hidden="true" />
             <span>Ações</span>
           </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent align="end" className="w-56">
           <DropdownMenuItem onClick={handleSuspendCurrentCart} disabled={cart.length === 0} className="gap-2 min-h-11 sm:min-h-9">
             <MonitorPause className="size-4 text-warning" aria-hidden="true" />
             <span>Suspender atendimento</span>
           </DropdownMenuItem>
           <DropdownMenuItem onClick={() => openQuickMovement("sangria")} className="gap-2 min-h-11 sm:min-h-9">
             <ArrowUpRight className="size-4 text-destructive" aria-hidden="true" />
             <span>Sangria (F7)</span>
           </DropdownMenuItem>
           <DropdownMenuItem onClick={() => openQuickMovement("suprimento")} className="gap-2 min-h-11 sm:min-h-9">
             <ArrowDownLeft className="size-4 text-success" aria-hidden="true" />
             <span>Suprimento (F8)</span>
           </DropdownMenuItem>
           <DropdownMenuSeparator />
           <DropdownMenuItem onClick={() => setPosSettingsOpen(true)} className="gap-2 min-h-11 sm:min-h-9">
             <Percent className="size-4 text-primary" aria-hidden="true" />
             <span>Regras PDV</span>
           </DropdownMenuItem>
           <DropdownMenuItem onClick={handlePrintBlindClosing} className="gap-2 min-h-11 sm:min-h-9">
             <Printer className="size-4 text-primary" aria-hidden="true" />
             <span>Conferência Cega</span>
           </DropdownMenuItem>
           <DropdownMenuItem onClick={() => setShortcutsModalOpen(true)} className="gap-2 min-h-11 sm:min-h-9">
             <Keyboard className="size-4 text-muted-foreground" aria-hidden="true" />
             <span>Atalhos de Teclado</span>
           </DropdownMenuItem>
           <DropdownMenuItem onClick={toggleFullscreen} className="gap-2 min-h-11 sm:min-h-9">
             {isFullscreen ? <Minimize2 className="size-4 text-muted-foreground" aria-hidden="true" /> : <Maximize2 className="size-4 text-muted-foreground" aria-hidden="true" />}
             <span>{isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"}</span>
           </DropdownMenuItem>
           <DropdownMenuItem
             onClick={() => {
               if (typeof window !== "undefined") {
                 const isStandalone = new URLSearchParams(window.location.search).get("view") === "standalone";
                 const url = new URL(window.location.href);
                 if (isStandalone) {
                   url.searchParams.delete("view");
                   window.location.href = url.toString();
                 } else {
                   url.searchParams.set("view", "standalone");
                   window.open(url.toString(), "_blank");
                 }
               }
             }}
             className="gap-2 min-h-11 sm:min-h-9"
           >
             <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
             <span>Janela Dedicada (PDV Puro)</span>
           </DropdownMenuItem>
           {isFoodDeliveryNiche(semantics) && (
             <>
               <DropdownMenuSeparator />
               <DropdownMenuItem asChild className="gap-2 min-h-11 sm:min-h-9">
                 <Link to="/workspace/pdv/cozinha">
                   <ChefHat className="size-4 text-warning" aria-hidden="true" />
                   <span>Cozinha (KDS)</span>
                 </Link>
               </DropdownMenuItem>
               <DropdownMenuItem asChild className="gap-2 min-h-11 sm:min-h-9">
                 <Link to="/workspace/pdv/comandas" className="flex items-center justify-between w-full">
                   <span className="inline-flex items-center gap-2">
                     <Utensils className="size-4 text-warning-strong" aria-hidden="true" />
                     <span>Comandas</span>
                   </span>
                   {openComandasCount > 0 && (
                     <Badge variant="secondary" className="text-2xs font-mono px-2 h-5">
                       {openComandasCount}
                     </Badge>
                   )}
                 </Link>
               </DropdownMenuItem>
               <DropdownMenuItem asChild className="gap-2 min-h-11 sm:min-h-9">
                 <Link to="/workspace/reservas">
                   <Armchair className="size-4 text-primary" aria-hidden="true" />
                   <span>Reservas</span>
                 </Link>
               </DropdownMenuItem>
             </>
           )}
         </DropdownMenuContent>
       </DropdownMenu>

       <Button
         asChild
         variant="outline"
         size="sm"
         className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
       >
         <Link to="/workspace/financeiro/caixa">
           <Clock className="size-3.5 text-success" aria-hidden="true" />
           <span>Turno</span>
         </Link>
       </Button>
     </div>
   }
 />

 {activeView === "dashboard" ? (
   <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-6">
     <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
       <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
         <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Fundo de Troco Inicial</span>
         <p className="text-2xl font-mono font-bold text-foreground">
           {formatMoney(activeRegister?.initial_balance_cents || 0)}
         </p>
         <p className="text-xs text-muted-foreground">Turno ativo no terminal</p>
       </div>
       <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
         <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Itens no Catálogo</span>
         <p className="text-2xl font-mono font-bold text-primary">{flatProducts.length}</p>
         <p className="text-xs text-muted-foreground">{categories.length} categorias disponíveis</p>
       </div>
       <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
         <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Itens no Carrinho</span>
         <p className="text-2xl font-mono font-bold text-foreground">
           {cart.reduce((acc, item) => acc + item.qty, 0)}
         </p>
         <p className="text-xs text-muted-foreground">Subtotal: {formatMoney(cart.reduce((acc, item) => acc + item.unitPriceCents * item.qty, 0))}</p>
       </div>
       <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
         <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Vendas Suspensas</span>
         <p className="text-2xl font-mono font-bold text-warning-strong">{suspendedSales.length}</p>
         <p className="text-xs text-muted-foreground">Aguardando retomada no caixa</p>
       </div>
     </div>
   </div>
 ) : (
 /* ── ÁREA PRINCIPAL DO PDV ── */
 <div className="flex-1 flex flex-row min-h-0 overflow-hidden">
 {/* Coluna Esquerda: Catálogo Tátil de Produtos */}
 <div className="flex-1 flex flex-col min-w-0 border-r border-border/70 overflow-hidden">
 {/* Carrossel Tátil de Categorias */}
 {/* design-lint-ignore DL-30 reason:"Trilho horizontal de categorias de produtos no PDV" expiry:"2027-12-31" */}
 <div className="p-3 sm:p-3 border-b border-border/70 bg-card overflow-x-auto scroll-area-carousel no-scrollbar flex items-center gap-2 shrink-0 snap-x snap-mandatory">
 <button
 type="button"
 onClick={() => setSelectedCategory("all")}
 className={`px-4 py-2 min-h-11 rounded-lg text-xs font-bold shrink-0 snap-start transition-colors duration-200 cursor-pointer ${
 selectedCategory === "all"
 ? "bg-foreground text-background shadow-xs"
 : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted/70 border border-border/40"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 Todos ({flatProducts.length})
 </button>
 {categories.map((cat) => {
 const count = categoryCounts.get(cat) || 0;
 return (
 <button
 key={cat}
 type="button"
 onClick={() => setSelectedCategory(cat)}
 className={`px-4 py-2 min-h-11 rounded-lg text-xs font-bold shrink-0 snap-start transition-colors duration-200 cursor-pointer ${
 selectedCategory === cat
 ? "bg-primary text-primary-foreground shadow-xs"
 : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted/70 border border-border/40"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 {cat} ({count})
 </button>
 );
 })}
 </div>

 {/* Grid de Produtos Táteis com Fotos 1:1 */}
 <div className="flex-1 p-4 overflow-y-auto no-scrollbar">
 {filteredProducts.length === 0 ? (
 <div className="py-24 text-center space-y-3 text-muted-foreground">
 <Search className="size-10 opacity-30 mx-auto" />
 <p className="text-sm font-bold text-foreground">Nenhum produto encontrado</p>
 <p className="text-xs">Tente buscar por outro termo ou mude a categoria acima.</p>
 </div>
 ) : (
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
 {filteredProducts.map(({ product, variant }) => {
 const rawPrice = variant.price_override_cents ?? product.price_cents ?? 0;
 const displayPrice = calculateTablePrice(rawPrice);
 const imageUrl = product.images?.[0] || product.image_url;

 // Quantidade já adicionada no carrinho para este produto
 const inCartQty = cart
 .filter((i) => i.product.id === product.id && i.variant.id === variant.id)
 .reduce((acc, i) => acc + i.qty, 0);

 return (
 <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
 key={`${product.id}-${variant.id || "def"}`}
 onClick={() => handleProductClick(product, variant)}
 className={`relative rounded-lg bg-card border transition-colors duration-200 cursor-pointer flex flex-col justify-between overflow-hidden group select-none hover:shadow-xs hover:border-primary/50 active:scale-95 ${
 inCartQty > 0 ? "border-primary ring-1 ring-primary/40" : "border-border/80"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 {/* Foto 1:1 do Produto */}
 <div className="relative aspect-square w-full bg-muted/40 overflow-hidden flex items-center justify-center">
 {imageUrl ? (
 <img
 src={imageUrl}
 alt={product.title}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
 loading="lazy"
 />
 ) : (
 <div className="size-full flex flex-col items-center justify-center text-muted-foreground/40 bg-muted/20">
 <ImageIcon className="size-8 stroke-1" />
 </div>
 )}

 {/* Badge de Quantidade no Carrinho */}
 {inCartQty > 0 && (
 <span className="absolute top-2 right-2 size-6 rounded-full bg-primary text-primary-foreground font-black text-xs flex items-center justify-center shadow-xs animate-in zoom-in-50">
 {inCartQty}
 </span>
 )}
 </div>

 {/* Informações e Preço */}
 <div className="p-3 space-y-2">
 <h3 className="font-bold text-xs text-foreground line-clamp-2 leading-snug">
 {product.title}
 </h3>
 {variant.sku && variant.sku !== "DEFAULT" && (
 <p className="text-xs text-muted-foreground font-mono truncate">
 {variant.sku}
 </p>
 )}
 <div className="flex items-center justify-between pt-1">
 <span className="font-black text-sm text-foreground font-mono">
 {formatMoney(displayPrice)}
 </span>
 <span className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
 <Plus className="size-3.5" />
 </span>
 </div>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>
 </div>

 {/* ── COLUNA DIREITA: PAINEL TÁTIL DO TICKET / CARRINHO (DESKTOP) ── */}
 <div className="hidden lg:flex lg:w-80 xl:w-96 flex-col h-full bg-card shrink-0">
 {renderTicketBody()}
 </div>
 </div>
 )}

 
      {/* ── DIALOG DE AUTORIZAÇÃO GERENCIAL (CANCELAMENTOS, DESCONTOS, ESTORNOS) ── */}
      <ManagerOverrideDialog
        isOpen={managerOverrideOpen}
        onClose={() => {
          setManagerOverrideOpen(false);
          setPendingAction(null);
        }}
        actionType={overrideActionType}
        title={overrideTitle}
        description={overrideDescription}
        onSuccess={(managerName) => {
          if (pendingAction?.type === "remove_item") {
            removeItem(pendingAction.id);
            toast.success(`Item cancelado com autorização de ${managerName || "Gerente"}`);
          } else if (pendingAction?.type === "clear_cart") {
            setCart([]);
            toast.success(`Venda cancelada com autorização de ${managerName || "Gerente"}`);
          } else if (pendingAction?.type === "discount") {
            setDiscountInput((pendingDiscountCents / 100).toFixed(2));
            toast.success(`Desconto autorizado por ${managerName || "Gerente"}`);
          }
          setPendingAction(null);
        }}
      />

      {/* ── MODAL INTERATIVA DA PLANTA DO SALÃO DE MESAS 2D ── */}
      <Dialog open={isFloorPlanModalOpen} onOpenChange={setIsFloorPlanModalOpen}>
        <DialogContent className="sm:max-w-2xl w-full p-0 gap-0 overflow-hidden rounded-lg bg-card border border-border">
          <DialogHeader className="p-5 pb-3 border-b border-border/80 bg-muted/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Armchair className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    Planta do Salão de Mesas
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Selecione a mesa para vincular o atendimento e comandas em tempo real
                  </DialogDescription>
                </div>
              </div>
              {tableOrComandaNumber && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTableOrComandaNumber("");
                    setServiceMode("counter");
                    setIsFloorPlanModalOpen(false);
                    toast.info("Atendimento alterado para Balcão");
                  }}
                  className="text-xs h-11 min-h-11 sm:h-11 min-h-11 sm:h-9 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Desvincular Mesa
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="p-5 space-y-4 max-h-160 overflow-y-auto">
            {Array.isArray(floorPlan?.tables) && floorPlan.tables.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {floorPlan.tables.map((table: any) => {
                  const isSelected = tableOrComandaNumber === table.label;
                  return (
                    <button
                      key={table.id || table.label}
                      type="button"
                      onClick={() => {
                        setServiceMode("table");
                        setTableOrComandaNumber(table.label);
                        setIsFloorPlanModalOpen(false);
                        toast.success(`${table.label} selecionada para atendimento`);
                      }}
                      className={`flex flex-col items-center justify-center p-4 rounded-lg border text-center transition-colors duration-200 cursor-pointer min-h-24 ${
                        isSelected
                          ? "bg-primary/10 border-primary text-primary shadow-xs ring-2 ring-primary/20"
                          : "bg-card border-border/70 hover:border-primary/50 hover:bg-muted/30 text-foreground"
                      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                    >
                      <Armchair className={`size-6 mb-2 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                      <span className="font-bold text-xs">{table.label}</span>
                      <span className="text-xs text-muted-foreground font-mono mt-1">
                        {table.seats ? `${table.seats} lugares` : "4 lugares"}
                      </span>
                      {isSelected && (
                        <Badge variant="outline" className="mt-1 text-xs font-bold border-primary text-primary px-2 py-0">
                          Ativa
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 text-center space-y-3 rounded-xl border border-dashed border-border/60 bg-muted/10">
                <Armchair className="size-8 text-muted-foreground mx-auto" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-foreground">Nenhuma mesa cadastrada no salão</p>
                  <p className="text-2xs text-muted-foreground">Cadastre as mesas e layout do restaurante nas configurações do salão.</p>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── MODAL TÁTIL DE PAGAMENTO & MÚLTIPLOS MEIOS ── */}
 <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
 <DialogContent className="sm:max-w-xl w-full max-h-overlay-max p-0 gap-0 overflow-y-auto scrollbar-waesy rounded-lg bg-card border border-border">
 <DialogHeader className="p-6 pb-4 border-b border-border/80 bg-muted/20">
 <div className="flex items-center justify-between">
 <div>
 <DialogTitle className="text-lg font-bold text-foreground">
 Finalizar Pagamento
 </DialogTitle>
 <DialogDescription className="text-xs text-muted-foreground mt-1">
 Total da Venda: <strong className="text-foreground font-mono">{formatMoney(cartTotal)}</strong>
 </DialogDescription>
 </div>
 <div className="text-right">
 <span className="text-xs uppercase font-bold text-muted-foreground block">
 Restante
 </span>
 <span className="text-lg font-mono font-black text-primary">
 {formatMoney(remainingToPay)}
 </span>
 </div>
 </div>
 </DialogHeader>

 <div className="p-6 space-y-5">
 {/* Barra de Divisão Rápida de Conta (Split Bill) */}
 <div className="p-3 bg-muted/40 rounded-lg border border-border/70 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 <Users className="size-3.5 text-primary" />
 <span>Dividir Conta entre Pessoas (Split Bill)</span>
 </span>
 {splitCount > 1 && (
 <Badge variant="outline" className="text-xs font-mono border-primary/40 text-primary">
 {splitCount} pessoas (~{formatMoney(Math.round(cartTotal / splitCount))} cada)
 </Badge>
 )}
 </div>
 <div className="flex items-center gap-2">
 {[1, 2, 3, 4, 5].map((count) => (
 <button
 key={count}
 type="button"
 onClick={() => handleSplitBillByPeople(count)}
 className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold font-mono transition-colors duration-200 cursor-pointer border ${
 splitCount === count
 ? "bg-primary text-primary-foreground border-primary shadow-xs"
 : "bg-card border-border/70 hover:bg-muted text-muted-foreground hover:text-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 {count === 1 ? "1x (Total)" : `${count}x`}
 </button>
 ))}
 </div>
 </div>

 {/* Seletor de Meio de Pagamento */}
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {pdvPaymentMethods.map((m) => {
 const Icon = m.icon;
 const active = selectedPaymentMethod === m.id;
 return (
 <button
 key={m.id}
 type="button"
 onClick={() => setSelectedPaymentMethod(m.id as any)}
 className={`p-3 rounded-lg border flex flex-col items-center justify-center gap-2 text-xs font-bold transition-colors duration-200 cursor-pointer ${
 active
 ? "border-primary bg-primary/10 text-primary shadow-xs"
 : "border-border/70 hover:bg-muted/40 text-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <Icon className="size-4" />
 <span>{m.label}</span>
 </button>
 );
 })}
 </div>

 {/* Input de Valor para este Meio */}
 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground">
 Valor para {selectedPaymentMethod.toUpperCase()} (R$)
 </label>
 <div className="flex items-center gap-2">
 <Input
 value={paymentAmountInput}
 onChange={(e) => setPaymentAmountInput(e.target.value)}
 className="h-11 text-base font-mono font-bold rounded-lg"
 placeholder="0,00"
 />
 <Button
 type="button"
 onClick={() => handleAddSplitPayment()}
 className="h-11 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground shrink-0"
 >
 Adicionar Pagamento
 </Button>
 </div>
 </div>

 {/* Botões Rápidos de Cédulas */}
            {selectedPaymentMethod === "cash" && (
              <div className="flex items-center gap-2">
                {[10, 20, 50, 100, 200].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPaymentAmountInput(`${val},00`)}
                    className="flex-1 h-11 min-h-11 sm:h-11 min-h-11 sm:h-9 rounded-lg border border-border/80 text-xs font-bold font-mono hover:bg-muted active:scale-95 transition-transform duration-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    R$ {val}
                  </button>
                ))}
              </div>
            )}

 {/* Lista de Pagamentos Lançados (Divisão de Conta) */}
 {splitPayments.length > 0 && (
 <div className="space-y-2 p-3 bg-muted/40 rounded-lg border border-border/60">
 <span className="text-xs font-bold text-muted-foreground block">
 Pagamentos Adicionados ({splitPayments.length}):
 </span>
 <div className="space-y-2">
 {splitPayments.map((p, idx) => (
 <div
 key={idx}
 className="flex items-center justify-between text-xs p-2 bg-card rounded-lg border border-border/50"
 >
 <div className="flex items-center gap-2">
 {p.payerLabel && (
 <Badge variant="outline" className="text-xs font-bold py-0 h-4 border-primary/30 text-primary">
 {p.payerLabel}
 </Badge>
 )}
 <span className="font-bold uppercase font-mono">{p.method}</span>
 </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{formatMoney(p.amountCents)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 min-h-11 sm:size-8 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                        onClick={() => handleRemoveSplitPayment(idx)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* CPF / CNPJ do Cliente */}
 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground">
 CPF / CNPJ na Nota (Opcional)
 </label>
 <Input
 placeholder="Ex: 000.000.000-00"
 value={customerDoc}
 onChange={(e) => setCustomerDoc(e.target.value)}
 className="h-11 min-h-11 text-xs rounded-lg font-mono"
 />
 </div>
 </div>

 <DialogFooter className="p-4 border-t border-border/80 bg-muted/10 gap-2 sm:gap-0">
 <Button
 variant="outline"
 onClick={() => setCheckoutOpen(false)}
 className="h-11 rounded-lg text-xs font-bold"
 >
 Cancelar
 </Button>
 <Button
 onClick={handleFinalizeSale}
 disabled={isProcessing || (splitPayments.length === 0 && !paymentAmountInput)}
 className="h-11 px-6 rounded-lg font-bold text-xs bg-primary text-primary-foreground"
 >
 {isProcessing ? "Concluindo..." : "Confirmar Venda"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* ── MODAL DE RECIBO & IMPRESSÃO TÉRMICA ── */}
 <Dialog open={receiptModalOpen} onOpenChange={setReceiptModalOpen}>
 <DialogContent className="sm:max-w-md w-full p-6 rounded-lg bg-card border border-border space-y-4">
 <div className="text-center space-y-2">
 <div className="size-12 rounded-full bg-muted text-foreground border border-border/60 flex items-center justify-center mx-auto">
 <CheckCircle2 className="size-6" />
 </div>
 <DialogTitle className="text-lg font-bold text-foreground">
 Venda Concluída!
 </DialogTitle>
 <DialogDescription className="text-xs text-muted-foreground">
 Cupom emitido sob o código #{lastSaleReceipt?.saleId}
 </DialogDescription>
 </div>

 {/* Mini Preview do Cupom Térmico */}
 <div className="p-4 rounded-lg bg-muted/30 border border-dashed border-border font-mono text-xs space-y-2">
 <div className="text-center border-b border-border/60 pb-2">
 <p className="font-bold">WAESY PDV</p>
 <p className="text-xs text-muted-foreground">CUPOM NÃO FISCAL</p>
 <p className="text-xs text-muted-foreground">{lastSaleReceipt?.date && formatDateTime(lastSaleReceipt.date)}</p>
 </div>

 <div className="space-y-1 py-1 border-b border-border/60">
 {lastSaleReceipt?.items?.map((item: any, idx: number) => (
 <div key={idx} className="flex justify-between text-xs">
 <span>{item.qty}x {item.product?.title || item.title}</span>
 <span>{formatMoney(item.unitPriceCents * item.qty)}</span>
 </div>
 ))}
 </div>

 <div className="space-y-1 pt-1 text-xs">
 <div className="flex justify-between">
 <span>Subtotal:</span>
 <span>{formatMoney(lastSaleReceipt?.subtotal || 0)}</span>
 </div>
 {lastSaleReceipt?.discount > 0 && (
 <div className="flex justify-between text-success-strong">
 <span>Desconto:</span>
 <span>-{formatMoney(lastSaleReceipt.discount)}</span>
 </div>
 )}
 <div className="flex justify-between font-bold text-xs pt-1 border-t border-border/60">
 <span>TOTAL:</span>
 <span>{formatMoney(lastSaleReceipt?.total || 0)}</span>
 </div>
 {lastSaleReceipt?.change > 0 && (
 <div className="flex justify-between text-muted-foreground">
 <span>Troco:</span>
 <span>{formatMoney(lastSaleReceipt.change)}</span>
 </div>
 )}
 </div>
 </div>

 <div className="space-y-2 pt-2">{lastSaleReceipt?.orderId && (
						<Button
							onClick={() => handleGenerateContractFromPOS(lastSaleReceipt.orderId)}
							disabled={isGeneratingContract}
							variant="outline"
							className="w-full h-11 rounded-lg text-xs font-bold gap-2 border-primary/30 text-primary hover:bg-primary/10 cursor-pointer shadow-2xs"
						>
							<FileText className="size-4" />
							<span>{isGeneratingContract ? "Gerando Contrato..." : "Gerar Contrato & Assinatura no Balcão"}</span>
						</Button>
					)}

            <Button
              type="button"
              onClick={() => setCompanionCardOpen(true)}
              variant="outline"
              className="w-full h-11 rounded-lg text-xs font-bold gap-2 border-success/30 text-success-strong hover:bg-success/10 cursor-pointer"
            >
              <Smartphone className="size-4" />
              <span>Enviar Comprovante / Carnê 9:16 (WhatsApp)</span>
            </Button>

            <Button
              type="button"
              onClick={handlePrintEscPosDirect}
              disabled={isPrintingDirectEscPos}
              variant="outline"
              className="w-full h-11 rounded-lg text-xs font-bold gap-2 border-primary/40 text-foreground hover:bg-primary/5 cursor-pointer shadow-2xs"
            >
              {isPrintingDirectEscPos ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary" />
              ) : (
                <Printer className="size-4 text-primary" />
              )}
              <span>Imprimir ESC/POS Direto (USB / Serial / Bluetooth)</span>
            </Button>
					
 <div className="grid grid-cols-2 gap-2">
 <Button
 onClick={() => handlePrintThermal("80mm")}
 variant="outline"
 className="h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
 >
 <Printer className="size-4 text-primary" />
 <span>Imprimir 80mm</span>
 </Button>
 <Button
 onClick={() => handlePrintThermal("58mm")}
 variant="outline"
 className="h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
 >
 <Printer className="size-4" />
 <span>Imprimir 58mm</span>
 </Button>
 </div>
 <Button
 onClick={() => setReceiptModalOpen(false)}
 className="w-full h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground cursor-pointer"
 >
 Nova Venda (ESC)
 </Button>
 </div>
 </DialogContent>
 </Dialog>

 {/* ── MODAL DE ATALHOS DE TECLADO ── */}
 <Dialog open={shortcutsModalOpen} onOpenChange={setShortcutsModalOpen}>
 <DialogContent className="sm:max-w-md w-full p-6 rounded-lg bg-card border border-border space-y-4">
 <DialogHeader>
 <DialogTitle className="text-base font-bold flex items-center gap-2">
 <Keyboard className="size-4 text-primary" />
 <span>Atalhos Rápidos de Teclado (PDV)</span>
 </DialogTitle>
 </DialogHeader>

 <div className="space-y-2 text-xs">
 {[
 { key: "F2", action: "Focar na barra de busca / Leitor de código de barras" },
 { key: "F4", action: "Abrir cobrança / Finalizar pagamento" },
 { key: "F7", action: "Realizar sangria rápida de dinheiro" },
 { key: "F8", action: "Inserir suprimento rápido de troco" },
 { key: "F11", action: "Alternar modo tela cheia (Fullscreen)" },
 { key: "ESC", action: "Fechar modais abertos / Cancelar ação" },
 ].map((s) => (
 <div
 key={s.key}
 className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50"
 >
 <kbd className="px-3 py-1 rounded-lg bg-background border border-border font-mono font-bold text-xs shadow-2xs">
 {s.key}
 </kbd>
 <span className="text-muted-foreground">{s.action}</span>
 </div>
 ))}
 </div>

 <DialogFooter>
 <Button
 onClick={() => setShortcutsModalOpen(false)}
 className="w-full h-11 min-h-11 rounded-lg text-xs font-bold"
 >
 Fechar
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* ── MODAL DE MOVIMENTAÇÃO RÁPIDA (SANGRIA / SUPRIMENTO) ── */}
 <Dialog open={quickMovementModalOpen} onOpenChange={setQuickMovementModalOpen}>
 <DialogContent className="sm:max-w-md w-full p-6 rounded-lg bg-card border border-border space-y-4">
 <DialogHeader>
 <DialogTitle className="text-base font-bold">
 {quickMovementType === "sangria" ? "Sangria Rápida [F7]" : "Suprimento Rápido [F8]"}
 </DialogTitle>
 <DialogDescription className="text-xs text-muted-foreground">
 {quickMovementType === "sangria"
 ? "Retirada de dinheiro da gaveta para sangria/despesa."
 : "Entrada de troco/reforço na gaveta."}
 </DialogDescription>
 </DialogHeader>

 <form onSubmit={handleQuickMovementSubmit} className="space-y-4">
 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground">Valor (R$) *</label>
 <Input
 placeholder="Ex: 50,00"
 value={quickMovementAmount}
 onChange={(e) => setQuickMovementAmount(e.target.value)}
 className="h-11 min-h-11 text-sm font-mono rounded-lg"
 autoFocus
 />
 </div>

 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground">Justificativa *</label>
 <Input
 placeholder={
 quickMovementType === "sangria"
 ? "Ex: Pagamento fornecedor, depósito cofre..."
 : "Ex: Troco moedas 1 real..."
 }
 value={quickMovementReason}
 onChange={(e) => setQuickMovementReason(e.target.value)}
 className="h-11 min-h-11 text-xs rounded-lg"
 />
 </div>

 <DialogFooter className="gap-2 sm:gap-0 pt-2">
 <Button
 type="button"
 variant="outline"
 onClick={() => setQuickMovementModalOpen(false)}
 className="h-11 min-h-11 rounded-lg text-xs"
 >
 Cancelar
 </Button>
 <Button
 type="submit"
 className="h-11 min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground"
 >
 Confirmar {quickMovementType === "sangria" ? "Sangria" : "Suprimento"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>

 {/* ── MODAL DE MODIFICADORES / ADICIONAIS ── */}
 {selectedItemForModifiers && (
 <ProductModifiersModal
 open={modifiersModalOpen}
 onOpenChange={setModifiersModalOpen}
 product={selectedItemForModifiers.product}
 variant={selectedItemForModifiers.variant}
 store={store}
 onConfirm={(selectedModifiers, notes) => {
 handleConfirmModifiers(
 selectedItemForModifiers.product,
 selectedItemForModifiers.variant,
 selectedModifiers,
 notes,
 );
 setModifiersModalOpen(false);
 }}
 />
 )}

      {/* ── MODAL DIGITAL COMPANION CARD 9:16 (COMPROVANTE DE BALCÃO / CARNÊ WHATSAPP) ── */}
      <Dialog open={companionCardOpen} onOpenChange={setCompanionCardOpen}>
        <DialogContent className="max-w-4xl max-h-(--spacing-screen-90,90vh) overflow-y-auto p-4 sm:p-6 rounded-lg bg-background border border-border shadow-xs">
          <DialogHeader className="sr-only">
            <DialogTitle>Comprovante Digital 9:16 de Venda</DialogTitle>
          </DialogHeader>
          {lastSaleReceipt && (
            <div className="w-full">
              <DigitalCompanionCard {...getPosCompanionData(lastSaleReceipt, store)} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── TOUR GUIADO INTERATIVO DO PDV ── */}
      <ModuleTourModal
        moduleId="pdv"
        moduleName="Frente de Caixa (PDV)"
        slides={PDV_TOUR_SLIDES}
        isOpen={isTourOpen}
        onOpenChange={setIsTourOpen}
      />

      {/* ── BARRA FLUTUANTE MOBILE (THUMB ZONE) ── */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-3 inset-x-3 z-40 p-3 rounded-lg bg-card border border-border shadow-xs flex items-center justify-between gap-3 animate-in slide-in-from-bottom-3">
          <div className="flex items-center gap-3 min-w-0 pl-1">
            <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ShoppingCart className="size-4" />
            </div>
            <div className="truncate">
              <span className="text-xs font-bold text-foreground block truncate">
                {cartItemCount} {cartItemCount === 1 ? "item" : "itens"} no Ticket
              </span>
              <span className="text-xs font-black font-mono text-primary">
                {formatMoney(cartTotal)}
              </span>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => setMobileTicketOpen(true)}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground shrink-0 gap-2 shadow-xs cursor-pointer"
          >
            <span>Ver Ticket / Cobrar</span>
            <ArrowUpRight className="size-3.5" />
          </Button>
        </div>
      )}

      {/* ── MODAL LEITOR CÓDIGO DE BARRAS & BALANÇA ── */}
      <BarcodeScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScan={(res) => handlePosBarcodeScan(res.raw)}
        title="Leitor PDV (SKU e Balança EAN-13)"
      />

      {/* ── DIALOG VENDAS SUSPENSAS ── */}
      <Dialog open={suspendedModalOpen} onOpenChange={setSuspendedModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Vendas Suspensas</DialogTitle>
            <DialogDescription>
              Retome um ticket em espera ou descarte registros antigos.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {suspendedSales.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhuma venda suspensa no caixa
              </p>
            ) : (
              suspendedSales.map((sale) => {
                const saleTotal = sale.items.reduce(
                  (acc, it) => acc + it.unitPriceCents * it.qty,
                  0
                );
                return (
                  <div
                    key={sale.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {sale.label}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {sale.items.length} itens • {formatMoney(saleTotal)} • {sale.createdAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Descartar ${sale.label}`}
                        onClick={() =>
                          setSuspendedSales((prev) =>
                            prev.filter((s) => s.id !== sale.id)
                          )
                        }
                        className="h-11 w-11 p-0 text-destructive focus-visible:ring-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleResumeSuspendedSale(sale.id)}
                        className="h-11 min-h-11 px-3 focus-visible:ring-2"
                      >
                        Retomar
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── SHEET DESLIZANTE DO TICKET MOBILE ── */}
      <Sheet open={mobileTicketOpen} onOpenChange={setMobileTicketOpen}>
        <SheetContent side="bottom" className="h-5/6 max-h-screen p-0 flex flex-col rounded-t-lg border-t border-border bg-card overscroll-contain">
          <SheetHeader className="sr-only">
            <SheetTitle>Ticket de Venda</SheetTitle>
            <SheetDescription>Itens e finalização do pedido</SheetDescription>
          </SheetHeader>
          {renderTicketBody()}
        </SheetContent>
      </Sheet>

      <PdvSettingsSheet open={posSettingsOpen} onOpenChange={setPosSettingsOpen} />
    </div>
  );
}

function getPosCompanionData(receipt: any, store: any) {
  const storeName = store?.name || "Loja Parceira";
  const items = receipt?.items || [];
  const total = receipt?.total || 0;

  const sections: CompanionCardSectionItem[] = [
    {
      id: "sale-summary",
      type: "custom" as const,
      badge: "Venda Concluída",
      title: "Resumo dos Itens",
      subtitle: `${items.length} produto(s) adquirido(s)`,
      details: [
        { label: "Total Pago", value: formatMoney(total), highlight: true },
        ...items.map((item: any) => ({
          label: `${item.qty}x ${item.product?.title || item.title}`,
          value: formatMoney(item.unitPriceCents * item.qty),
        })),
        ...(receipt?.change > 0 ? [{ label: "Troco", value: formatMoney(receipt.change) }] : []),
      ],
    },
  ];

  const rules: CompanionRuleItem[] = [
    {
      title: "Garantia e Troca",
      description: "Prazo legal de até 30 dias para troca de mercadorias não perecíveis acompanhadas deste comprovante.",
      badge: "Garantia",
      highlight: true,
    },
    {
      title: "Acompanhamento de Crediário",
      description: "Em vendas parceladas no carnê, o titular pode consultar e liquidar parcelas via Pix pelo painel da conta.",
      badge: "Carnê",
    },
    {
      title: "Atendimento no Balcão",
      description: "Apresente o código deste cupom no balcão caso necessite de suporte pós-venda.",
      badge: "Balcão",
    },
  ];

  const storePhone = store?.settings?.whatsapp_phone || store?.phone || store?.whatsapp_phone;

  const emergencyContacts: CompanionContactItem[] = [
    ...(storePhone
      ? [
          {
            name: storeName,
            category: "Atendimento ao Cliente",
            phone: storePhone,
            whatsapp: true,
            is24h: false,
          },
        ]
      : []),
    {
      name: "Central Waesy",
      category: "Suporte da Plataforma",
      phone: "0800 000 0000",
      whatsapp: true,
      is24h: true,
    },
  ];

  return {
    niche: "retail" as const,
    title: "Comprovante de Compra",
    subtitle: `${storeName} · Pedido #${receipt?.saleId || "PDV"}`,
    code: `PDV-${receipt?.saleId || "BALCAO"}`,
    companyName: storeName,
    companyLogoUrl: store?.logo_url,
    participantsLabel: "Cliente",
    participants: [receipt?.customerName || "Cliente do Balcão"].filter(Boolean),
    sections,
    rules,
    emergencyContacts,
  };
}
