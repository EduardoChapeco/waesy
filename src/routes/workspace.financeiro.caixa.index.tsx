import { createFileRoute, Link, useRouter, isRedirect } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Calculator, History, Lock, Play, ReceiptText, DollarSign, AlertTriangle, Plus, Minus, CheckCircle2, Clock, User, ShieldCheck, CreditCard, QrCode, Banknote, MonitorCheck, Layers, ExternalLink, ChevronRight, TrendingUp } from 'lucide-react';

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ModuleTourModal, type TourSlide } from "@/components/ui/module-tour-modal";
import { ErrorState, EmptyState } from "@/components/state/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { addRegisterEntry, closeRegister, getActiveRegister, openRegister, listRegisterHistory, listActiveRegisters, type ActiveRegisterSummaryItem } from "@/services/cash.functions";
import { listLedgerEntries } from "@/services/immutable-ledger.functions";
import { parseCurrencyInputToCents } from "@/lib/cash";
import { formatDateTime } from "@/lib/datetime";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useWindowSizeClass } from "@/hooks/use-mobile";

export const Route = createFileRoute("/workspace/financeiro/caixa/")({
  head: () => ({ meta: [{ title: "Fluxo de Caixa | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [registerRes, historyRes, activeRegistersRes, ledgerRes] = await Promise.all([
        getActiveRegister().catch(() => null),
        listRegisterHistory().catch(() => []),
        listActiveRegisters().catch(() => []),
        listLedgerEntries({ data: { limit: 40 } }).catch(() => ({ entries: [] })),
      ]);
      const rawLedger = (ledgerRes as any)?.entries || [];
      const mappedLedger = rawLedger.map((e: any) => {
        const isDebit =
          Number(e.amount_cents || 0) < 0 ||
          ["token_spend", "wallet_withdraw", "pix_sent", "commission_payout", "escrow_hold"].includes(
            e.transaction_type
          );
        return {
          id: e.id,
          direction: isDebit ? "debit" : "credit",
          entry_type: e.transaction_type,
          description: e.metadata?.description || e.metadata?.notes || e.metadata?.action || e.transaction_type,
          created_at: e.created_at,
          reference_type: e.reference_entity_type || "core",
          amount_cents: Math.abs(Number(e.amount_cents || 0)),
        };
      });
      return {
        register: registerRes,
        history: historyRes || [],
        activeRegisters: activeRegistersRes || [],
        ledger: mappedLedger,
      };
    } catch (err) {
      console.error("[loader:workspace.financeiro.caixa.index] Unhandled loader error:", err);
      return { register: null, history: [], activeRegisters: [], ledger: [] };
    }
  },
  errorComponent: ({ error }) => <CashRegisterError error={error instanceof Error ? error : new Error(String(error))} />,
  component: CashRegisterManagerPage,
});

const OpenRegisterSchema = z.object({
  terminalName: z.string().optional(),
  initialBalance: z.string().min(1, "Informe o troco inicial de abertura"),
  notes: z.string().optional(),
});

const CloseRegisterSchema = z.object({
 countedBalance: z.string().min(1, "Informe o valor total em dinheiro contado na gaveta"),
 notes: z.string().optional(),
});

const SangriaSuprimentoSchema = z.object({
 amount: z.string().min(1, "Informe o valor"),
 type: z.enum(["sangria", "suprimento"]),
 description: z.string().min(3, "Informe o motivo da movimentação"),
});

function CashRegisterError({ error }: { error: Error }) {
 if (isRedirect(error)) {
 throw error;
 }

 return (
 <div className="space-y-6">
 <WorkspaceCanonicalToolbar title="Caixa" />
 <ErrorState title="Falha ao carregar fluxo de caixa" />
 </div>
 );
}

const CAIXA_TOUR_SLIDES: TourSlide[] = [
  {
    title: "Turnos de Caixa",
    description: "Abra turnos com fundo de troco registrado. Todo lançamento em dinheiro, Pix ou cartão fica auditado por operador.",
    icon: Banknote,
    highlightBadge: "Turnos Auditados",
    tip: "Caixas abertos há mais de 24 horas são sinalizados para fechamento e auditoria preventiva.",
  },
  {
    title: "Movimentações Rápidas",
    description: "Lance retiradas de dinheiro (sangrias) ou reforços no caixa (suprimentos) com justificativa e impressão opcional do comprovante.",
    icon: ArrowUpRight,
    highlightBadge: "Movimentações",
    tip: "Use os botões no topo para registrar movimentações em 2 cliques.",
  },
  {
    title: "Fechamento Cego de Turno",
    description: "No encerramento, o operador digita os valores contados sem ver o saldo do sistema. O sistema calcula quebra de caixa automaticamente com precisão de centavos.",
    icon: Lock,
    highlightBadge: "Conferência Cega",
    tip: "O histórico completo de turnos fica preservado na aba 'Histórico de Turnos' com exportação para PDF.",
  },
];

function CashRegisterManagerPage() {
  const { isCompact: isMobile } = useWindowSizeClass();
  const [isTourOpen, setIsTourOpen] = useState(false);
  const loaderData = ((Route.useLoaderData?.() as any) || {});
  const { register: initialRegister, history, activeRegisters = [] } = loaderData;
  const router = useRouter();

  const [activeRegisterData, setActiveRegisterData] = useState<any>(initialRegister);
  const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(initialRegister?.id || null);
  const register = activeRegisterData || initialRegister;

  // Atualiza se o loader recarregar dados
  useEffect(() => {
    setActiveRegisterData(initialRegister);
    if (initialRegister?.id) {
      setSelectedRegisterId(initialRegister.id);
    }
  }, [initialRegister]);

  const handleSelectTerminal = async (targetId: string) => {
    setSelectedRegisterId(targetId);
    try {
      const details = await getActiveRegister({ data: { registerId: targetId } });
      if (details) {
        setActiveRegisterData(details);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alternar terminal de caixa.");
    }
  };

  // Channel filter state
  const [selectedChannel, setSelectedChannel] = useState<string>("all");
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    const entries = (register?.recentEntries || []) as any[];
    if (selectedChannel === "all") return entries;
    return entries.filter((e) => (e.channel || "pos_counter") === selectedChannel);
  }, [register?.recentEntries, selectedChannel]);

  function getChannelBadge(channel?: string) {
    switch (channel) {
      case "mercadolivre":
        return <Badge variant="outline" className="text-xs font-medium bg-warning/10 text-warning-strong  border-warning/30">Mercado Livre</Badge>;
      case "ifood":
        return <Badge variant="outline" className="text-xs font-medium bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30">iFood</Badge>;
      case "amazon":
        return <Badge variant="outline" className="text-xs font-medium bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/30">Amazon</Badge>;
      case "whatsapp":
        return <Badge variant="outline" className="text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">WhatsApp</Badge>;
      case "ecommerce":
        return <Badge variant="outline" className="text-xs font-medium bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30">Loja Virtual</Badge>;
      default:
        return <Badge variant="outline" className="text-xs font-medium text-muted-foreground border-border/60">Balcão / PDV</Badge>;
    }
  }

  // Dialog / Sheet states
  const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [movementType, setMovementType] = useState<"sangria" | "suprimento">("sangria");

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forms
  const openForm = useForm<z.infer<typeof OpenRegisterSchema>>({
    resolver: zodResolver(OpenRegisterSchema),
    defaultValues: { terminalName: "", initialBalance: "0,00", notes: "" },
  });

  const closeForm = useForm<z.infer<typeof CloseRegisterSchema>>({
    resolver: zodResolver(CloseRegisterSchema),
    defaultValues: { countedBalance: "", notes: "" },
  });

  const movementForm = useForm<z.infer<typeof SangriaSuprimentoSchema>>({
    resolver: zodResolver(SangriaSuprimentoSchema),
    defaultValues: { amount: "", type: "sangria", description: "" },
  });

  // Abertura de Turno
  const handleOpenRegister = async (values: z.infer<typeof OpenRegisterSchema>) => {
    setIsSubmitting(true);
    try {
      const cents = parseCurrencyInputToCents(values.initialBalance);
      await openRegister({
        data: {
          initialBalanceCents: cents,
          notes: values.notes || undefined,
          terminalName: values.terminalName || undefined,
        },
      });
      toast.success("Turno de caixa aberto com sucesso!");
      setIsOpenModalOpen(false);
      openForm.reset();
      router.invalidate();
    } catch (e: any) {
      toast.error(e.message || "Erro ao abrir caixa.");
    } finally {
      setIsSubmitting(false);
    }
  };

 // Fechamento de Turno
 const handleCloseRegister = async (values: z.infer<typeof CloseRegisterSchema>) => {
 if (!register) return;
 setIsSubmitting(true);
 try {
 const countedCents = parseCurrencyInputToCents(values.countedBalance);
 const res = await closeRegister({
 data: {
 registerId: register.id,
 countedBalanceCents: countedCents,
 notes: values.notes || undefined,
 },
 });

 if (res.discrepancy) {
 const diff = res.counted - res.expected;
 if (diff > 0) {
 toast.warning(`Caixa fechado com SOBRA de ${formatMoney(diff)}.`);
 } else {
 toast.warning(`Caixa fechado com FALTA de ${formatMoney(Math.abs(diff))}.`);
 }
 } else {
 toast.success("Turno de caixa fechado com sucesso e valores conferidos!");
 }

 setIsCloseModalOpen(false);
 closeForm.reset();
 router.invalidate();
 } catch (e: any) {
 toast.error(e.message || "Erro ao fechar caixa.");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Sangria ou Suprimento
 const handleMovement = async (values: z.infer<typeof SangriaSuprimentoSchema>) => {
 if (!register) return;
 setIsSubmitting(true);
 try {
 const rawCents = parseCurrencyInputToCents(values.amount);
 const finalCents = values.type === "sangria" ? -Math.abs(rawCents) : Math.abs(rawCents);

 await addRegisterEntry({
 data: {
 registerId: register.id,
 amountCents: finalCents,
 method: "cash",
 description: `${values.type === "sangria" ? "[SANGRIA]" : "[SUPRIMENTO]"} ${values.description}`,
 },
 });

 toast.success(
 values.type === "sangria"
 ? "Sangria de dinheiro realizada com sucesso!"
 : "Suprimento de troco registrado com sucesso!",
 );

 setIsMovementModalOpen(false);
 movementForm.reset();
 router.invalidate();
 } catch (e: any) {
 toast.error(e.message || "Erro ao registrar movimentação.");
 } finally {
 setIsSubmitting(false);
 }
 };

 const openMovementDialog = (type: "sangria" | "suprimento") => {
 setMovementType(type);
 movementForm.setValue("type", type);
 movementForm.setValue("amount", "");
 movementForm.setValue("description", "");
 setIsMovementModalOpen(true);
 };

 const isBoxOpen = register?.status === "open";

 return (
 <div className="space-y-6">
 {/* ── Toolbar Canônica do Workspace (AGENTS.md B.26 & NC-001) ── */}
 <WorkspaceCanonicalToolbar
  title="Caixa"
  primaryAction={
   <div className="flex items-center gap-2">
    <Button
     asChild
     size="sm"
     className="rounded-lg font-bold text-xs gap-2 bg-primary text-primary-foreground h-11 min-h-11 sm:h-9 px-4 cursor-pointer shadow-xs"
    >
     <Link to="/workspace/pdv">
      <Layers className="size-3.5" />
      <span>Abrir Terminal PDV</span>
     </Link>
    </Button>
    {isBoxOpen ? (
     <>
      <Button
       onClick={() => openMovementDialog("suprimento")}
       size="sm"
       variant="outline"
       className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-1"
      >
       <ArrowDownLeft className="size-3.5 text-success-strong" />
       <span>Suprimento</span>
      </Button>
      <Button
       onClick={() => openMovementDialog("sangria")}
       size="sm"
       variant="outline"
       className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-1"
      >
       <ArrowUpRight className="size-3.5 text-destructive" />
       <span>Sangria</span>
      </Button>
      <Button
       onClick={() => setIsCloseModalOpen(true)}
       size="sm"
       variant="destructive"
       className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-1"
      >
       <Lock className="size-3.5" />
       <span>Fechar Turno</span>
      </Button>
     </>
    ) : (
     <Button
      onClick={() => setIsOpenModalOpen(true)}
      size="sm"
      variant="outline"
      className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-1 border-success/40 text-success-strong"
     >
      <Play className="size-3.5" />
      <span>Abrir Turno de Caixa</span>
     </Button>
    )}
   </div>
  }
 />

  {/* ── Seletor Soberano de Terminais Ativos (Multi-Caixas / PDV) ── */}
  {activeRegisters && activeRegisters.length > 0 && (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card border border-border rounded-lg p-3">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-area-carousel pb-1 text-xs">
        <span className="text-muted-foreground font-semibold text-xs shrink-0 flex items-center gap-2 mr-1">
          <MonitorCheck className="size-4 text-primary" />
          <span>Terminais ({activeRegisters.length}):</span>
        </span>
        {activeRegisters.map((term: any) => {
          const isSelected = (selectedRegisterId || register?.id) === term.id;
          return (
            <button
              key={term.id}
              type="button"
              onClick={() => handleSelectTerminal(term.id)}
              className={cn(
                "h-11 min-h-11 px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 shrink-0 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "bg-muted text-foreground border-border"
                  : "bg-transparent hover:bg-muted/60 text-muted-foreground hover:text-foreground border-border/50"
              )}
            >
              <span>{term.terminal_name}</span>
              <span className="font-mono text-xs opacity-90">({formatMoney(term.cash_balance_cents)})</span>
              {term.is_mine && (
                <Badge variant="outline" className="text-xs py-0 px-1 border-border text-inherit">
                  Meu
                </Badge>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <span className="text-xs text-muted-foreground hidden lg:inline font-medium">
          Total em Gavetas: <strong className="text-foreground font-mono">{formatMoney(activeRegisters.reduce((acc: number, r: any) => acc + (r.cash_balance_cents || 0), 0))}</strong>
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setIsOpenModalOpen(true)}
          className="h-11 min-h-11 sm:h-9 text-xs font-bold rounded-lg shrink-0 gap-2 cursor-pointer"
        >
          <Plus className="size-3.5 text-primary" />
          <span>Abrir Terminal</span>
        </Button>
      </div>
    </div>
  )}

 {/* ── Card Soberano de Status do Turno Atual ── */}
 <div className="p-6 rounded-lg bg-card border border-border/70 shadow-2xs space-y-4">
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
   <div className="flex items-center gap-3">
    <div
     className={`size-11 rounded-lg flex items-center justify-center font-bold shrink-0 ${
      isBoxOpen
       ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
       : "bg-muted text-muted-foreground border border-border"
     }`}
    >
     {isBoxOpen ? <MonitorCheck className="size-5" /> : <Lock className="size-5" />}
    </div>
    <div>
     <div className="flex items-center gap-2">
      <h2 className="text-base font-bold text-foreground">
       {isBoxOpen
        ? `${register?.terminalName || (register?.notes?.includes("[Terminal:") ? register.notes.match(/\[Terminal:\s*([^\]]+)\]/)?.[1] : "Caixa Balcão")}`
        : "Caixa Fechado"}
      </h2>
      <Badge
       variant={isBoxOpen ? "default" : "secondary"}
       className="text-xs font-bold rounded-lg"
      >
       {isBoxOpen ? (register?.isExpired ? "Expirado (>24h)" : "Aberto") : "Fechado"}
      </Badge>
     </div>
     <p className="text-xs text-muted-foreground mt-1">
      {isBoxOpen
       ? `Aberto por ${register?.opened_by_profile?.full_name || "Operador"} em ${formatDateTime(register?.opened_at)}`
       : "Nenhum turno em andamento. Abra o caixa para registrar vendas e movimentações."}
     </p>
    </div>
   </div>

   <div className="flex items-center gap-3 self-end sm:self-center">
    {isBoxOpen && (
     <div className="text-right">
      <span className="text-xs font-bold uppercase text-muted-foreground tracking-wider block">
       Saldo em Gaveta (Dinheiro)
      </span>
      <span className="text-xl font-mono font-black text-emerald-600 dark:text-emerald-400">
       {formatMoney(register?.cashBalanceCents ?? register?.currentBalanceCents ?? 0)}
      </span>
     </div>
    )}
   </div>
  </div>
 </div>

 {/* ── Grade Soberana de Métricas do Turno por Forma de Pagamento (Anti-Containeritis / DL-31) ── */}
 {isBoxOpen && (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <Banknote className="size-3 text-emerald-500" />
     <span>Dinheiro</span>
    </span>
    <p className="text-sm font-mono font-bold text-foreground">
     {formatMoney(register?.cashBalanceCents ?? 0)}
    </p>
   </div>

   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <QrCode className="size-3 text-cyan-500" />
     <span>PIX</span>
    </span>
    <p className="text-sm font-mono font-bold text-foreground">
     {formatMoney(register?.pixBalanceCents ?? 0)}
    </p>
   </div>

   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <CreditCard className="size-3 text-blue-500" />
     <span>Débito</span>
    </span>
    <p className="text-sm font-mono font-bold text-foreground">
     {formatMoney(register?.debitBalanceCents ?? 0)}
    </p>
   </div>

   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <CreditCard className="size-3 text-indigo-500" />
     <span>Crédito</span>
    </span>
    <p className="text-sm font-mono font-bold text-foreground">
     {formatMoney(register?.creditBalanceCents ?? 0)}
    </p>
   </div>

   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <ArrowUpRight className="size-3 text-rose-500" />
     <span>Sangrias</span>
    </span>
    <p className="text-sm font-mono font-bold text-rose-600 dark:text-rose-400">
     -{formatMoney(register?.sangriaTotalCents ?? 0)}
    </p>
   </div>

   <div className="p-4 rounded-lg bg-card border border-border/70 shadow-2xs space-y-1">
    <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1">
     <ArrowDownLeft className="size-3 text-emerald-500" />
     <span>Suprimentos</span>
    </span>
    <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400">
     +{formatMoney(register?.suprimentoTotalCents ?? 0)}
    </p>
   </div>
  </div>
 )}

 {/* ── Abas de Governança: Extrato do Turno & Histórico ── */}
 <Tabs defaultValue="current" className="space-y-4">
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card border border-border rounded-lg px-4 py-3 min-w-0">
 <TabsList className="waesy-tab-strip items-center justify-start gap-1 h-11 min-h-11 sm:h-10 sm:min-h-10 w-full sm:w-auto max-w-full min-w-0">
 <TabsTrigger value="current" className="text-xs shrink-0 whitespace-nowrap">
 Lançamentos do Turno Atual ({register?.recentEntries?.length || 0})
 </TabsTrigger>
 <TabsTrigger value="history" className="text-xs shrink-0 whitespace-nowrap">
 Turnos ({history.length})
 </TabsTrigger>
 <TabsTrigger value="ledger" className="text-xs font-semibold gap-2 rounded-lg shrink-0 whitespace-nowrap">
 <ShieldCheck className="size-3.5 shrink-0" />
 Ledger ACID ({(loaderData.ledger || []).length})
 </TabsTrigger>
 </TabsList>
 </div>

 {/* ── Conteúdo: Lançamentos do Turno Atual ── */}
 <TabsContent value="current" className="mt-0 space-y-4">
 {!isBoxOpen ? (
 <div className="py-12 text-center space-y-4 border border-dashed border-border/70 rounded-lg bg-card">
 <div className="size-12 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
 <ReceiptText className="size-6" />
 </div>
 <div className="space-y-1">
 <h3 className="text-sm font-bold text-foreground">Nenhum turno aberto</h3>
 <p className="text-xs text-muted-foreground max-w-sm mx-auto">
 Abra um turno de caixa para começar a registrar vendas de balcão e movimentações.
 </p>
 </div>
 <Button
 onClick={() => setIsOpenModalOpen(true)}
 size="sm"
 className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9"
 >
 <Play className="size-3.5 mr-1" />
 Abrir Turno de Caixa
 </Button>
 </div>
 ) : register?.recentEntries && register.recentEntries.length > 0 ? (
 <div className="space-y-3">
      {/* Seletor Rápido de Canal / Origem */}
      <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1 text-xs">
        <span className="text-muted-foreground font-medium text-xs mr-1 shrink-0">Filtrar Canal:</span>
        {[
          { id: "all", label: "Todos os Canais" },
          { id: "pos_counter", label: "Balcão / PDV" },
          { id: "mercadolivre", label: "Mercado Livre" },
          { id: "ifood", label: "iFood" },
          { id: "amazon", label: "Amazon" },
          { id: "whatsapp", label: "WhatsApp" },
          { id: "ecommerce", label: "Loja Virtual" },
        ].map((ch) => (
          <button
            key={ch.id}
            type="button"
            onClick={() => setSelectedChannel(ch.id)}
            className={cn(
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              "px-3 h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border",
              selectedChannel === ch.id
                ? "bg-muted text-foreground border-border font-semibold"
                : "bg-transparent text-muted-foreground border-transparent hover:bg-muted/60 hover:text-foreground"
            )}
          >
            {ch.label}
          </button>
        ))}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground border border-dashed border-border/70 rounded-lg bg-card p-6">
          Nenhuma movimentação registrada no canal selecionado neste turno.
        </div>
      ) : (
        <>
          {/* ── 1. MOBILE (<640px): SILENT WHATSAPP LIST COMPACT ── */}
          <div className="block sm:hidden rounded-lg border border-border/60 bg-card overflow-hidden divide-y divide-border/40">
            {filteredEntries.map((entry: any) => {
              const isNegative = entry.amount_cents < 0;

              return (
                <div
                  key={entry.id}
                  className="p-4 flex items-center justify-between gap-3 min-h-12 active:bg-muted/40 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-foreground truncate">
                        {entry.description || "Lançamento de Caixa"}
                      </span>
                      {getChannelBadge(entry.channel)}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                      <span>{formatDateTime(entry.created_at)}</span>
                      <span>•</span>
                      <span className="uppercase font-semibold">{entry.method}</span>
                      {entry.order_id && (
                        <>
                          <span>•</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">NF-e</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono text-sm font-bold block ${
                        isNegative
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {isNegative ? "-" : "+"}
                      {formatMoney(Math.abs(entry.amount_cents))}
                    </span>
                    {entry.marketplace_fee_cents > 0 && (
                      <span className="text-xs text-muted-foreground font-mono block">
                        Tx: -{formatMoney(entry.marketplace_fee_cents)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── 2. TABLET / FOLD (640px-1024px): BIFURCAÇÃO MASTER-DETAIL EM 2 COLUNAS ── */}
          <div className="hidden sm:grid lg:hidden sm:grid-cols-12 gap-4 items-start">
            {/* Coluna Esquerda (5 cols): WhatsApp List Interativa */}
            <div className="sm:col-span-5 rounded-lg border border-border/60 bg-card overflow-hidden divide-y divide-border/40 max-h-150 overflow-y-auto">
              {filteredEntries.map((entry: any) => {
                const isNegative = entry.amount_cents < 0;
                const isSelected = (selectedEntryId || filteredEntries[0]?.id) === entry.id;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedEntryId(entry.id)}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "w-full text-left p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer",
                      isSelected
                        ? "bg-muted"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-bold text-foreground truncate">
                        {entry.description || "Lançamento"}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                        <span>{formatDateTime(entry.created_at)}</span>
                        <span>•</span>
                        <span className="uppercase">{entry.method}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono text-xs font-bold block ${
                          isNegative ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {isNegative ? "-" : "+"}
                        {formatMoney(Math.abs(entry.amount_cents))}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Coluna Direita (7 cols): Painel Inspetor Detalhado do Lançamento */}
            {(() => {
              const activeEntry = filteredEntries.find((e: any) => e.id === (selectedEntryId || filteredEntries[0]?.id)) || filteredEntries[0];
              if (!activeEntry) return null;
              const isNeg = activeEntry.amount_cents < 0;

              return (
                <div className="sm:col-span-7 rounded-lg border border-border/70 bg-card p-5 space-y-4 sticky top-20 shadow-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-border/40">
                    <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                      Detalhamento do Lançamento
                    </span>
                    {getChannelBadge(activeEntry.channel)}
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground uppercase font-bold">Valor Total</span>
                    <div
                      className={`text-2xl font-mono font-black ${
                        isNeg ? "text-rose-600" : "text-emerald-600"
                      }`}
                    >
                      {isNeg ? "-" : "+"}
                      {formatMoney(Math.abs(activeEntry.amount_cents))}
                    </div>
                    <p className="text-xs text-foreground font-medium pt-1">
                      {activeEntry.description || "Sem descrição"}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground uppercase font-semibold">Método</span>
                      <p className="font-mono font-bold uppercase text-foreground">{activeEntry.method}</p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground uppercase font-semibold">Horário</span>
                      <p className="font-mono text-muted-foreground text-xs">{formatDateTime(activeEntry.created_at)}</p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground uppercase font-semibold">Taxa do Canal</span>
                      <p className="font-mono font-bold text-rose-600">
                        {activeEntry.marketplace_fee_cents ? `-${formatMoney(activeEntry.marketplace_fee_cents)}` : "R$ 0,00"}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground uppercase font-semibold">Líquido Recebido</span>
                      <p className="font-mono font-bold text-emerald-600">
                        {formatMoney(activeEntry.net_payout_cents || (activeEntry.amount_cents - (activeEntry.marketplace_fee_cents || 0)))}
                      </p>
                    </div>
                  </div>

                  {activeEntry.order_id && (
                    <div className="pt-2">
                      <Button asChild variant="outline" size="sm" className="w-full text-xs font-semibold rounded-lg h-11 min-h-11 sm:h-9">
                        <Link to={`/workspace/pedidos/${activeEntry.order_id}` as any}>
                          <span>Ver Pedido Completo</span>
                          <ChevronRight className="size-3.5 ml-1" />
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* ── 3. DESKTOP (>1024px): BENTO DATA TABLE DENSA COM SOFTWARE FEEL ── */}
          <div className="hidden lg:block bg-card border border-border/70 rounded-lg overflow-hidden shadow-2xs">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30 text-xs">
                  <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Horário</TableHead>
                  <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Canal</TableHead>
                  <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Método</TableHead>
                  <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Descrição</TableHead>
                  <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Taxa Canal</TableHead>
                  <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Valor Líquido</TableHead>
                  <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Valor Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEntries.map((entry: any) => {
                  const isNegative = entry.amount_cents < 0;
                  const feeCents = entry.marketplace_fee_cents || 0;
                  const netCents = entry.net_payout_cents || (entry.amount_cents - feeCents);

                  return (
                    <TableRow key={entry.id} className="hover:bg-muted/20 text-xs">
                      <TableCell className="font-mono text-muted-foreground whitespace-nowrap py-4">
                        {formatDateTime(entry.created_at)}
                      </TableCell>
                      <TableCell className="py-4">
                        {getChannelBadge(entry.channel)}
                      </TableCell>
                      <TableCell className="py-4">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={isNegative ? "destructive" : "outline"}
                            className="text-xs font-mono uppercase"
                          >
                            {entry.method}
                          </Badge>
                          {entry.order_id ? (
                            <Badge variant="outline" className="text-xs font-semibold text-emerald-600 border-emerald-500/30 bg-emerald-500/5">
                              NF-e
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs font-mono text-muted-foreground border-border/40">
                              Não Fiscal
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-foreground font-medium py-4">
                        <span>{entry.description || "Venda balcão / Lançamento"}</span>
                      </TableCell>
                      <TableCell className="text-right font-mono py-4 text-muted-foreground">
                        {feeCents > 0 ? `-${formatMoney(feeCents)}` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-4 text-foreground">
                        {formatMoney(netCents)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono font-bold py-4 ${
                          isNegative
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {isNegative ? "-" : "+"}
                        {formatMoney(Math.abs(entry.amount_cents))}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      </div>
    ) : (
      <div className="py-16 text-center space-y-4 border border-border/50 rounded-lg bg-card px-4">
        <div className="size-14 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
          <ReceiptText className="size-6" />
        </div>
        <div className="space-y-2">
          <h3 className="text-base sm:text-lg font-bold text-foreground">Turno Aberto e Pronto para Operação</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Caixa iniciado com troco inicial de {formatMoney(register?.initial_balance_cents || 0)}. Nenhuma venda ou movimentação foi registrada ainda neste turno.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            asChild
            className="rounded-lg text-xs font-bold h-11 px-5 bg-primary text-primary-foreground cursor-pointer shadow-xs"
          >
            <Link to="/workspace/pdv">
              <Layers className="size-4 mr-2" />
              Abrir Frente de Caixa (PDV)
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openMovementDialog("suprimento")}
            className="rounded-lg text-xs font-bold h-11 px-4 cursor-pointer"
          >
            <ArrowDownLeft className="size-4 mr-2 text-emerald-500" />
            Registrar Suprimento
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openMovementDialog("sangria")}
            className="rounded-lg text-xs font-bold h-11 px-4 cursor-pointer"
          >
            <ArrowUpRight className="size-4 mr-2 text-rose-500" />
            Registrar Sangria
          </Button>
        </div>
      </div>
    )}
  </TabsContent>

  {/* ── Conteúdo: Histórico de Turnos Anteriores ── */}
  <TabsContent value="history" className="mt-0 space-y-4">
    {history.length === 0 ? (
      <div className="py-16 text-center space-y-4 border border-border/50 rounded-lg bg-card px-4">
        <div className="size-14 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
          <History className="size-6" />
        </div>
        <div className="space-y-2">
          <h3 className="text-base sm:text-lg font-bold text-foreground">Nenhum histórico disponível</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Quando você fechar os turnos de caixa, o relatório e auditoria ficarão salvos aqui.
          </p>
        </div>
      </div>
    ) : (
      <>
        {isMobile ? (
          /* ── 1. Mobile List Layout para Histórico de Turnos ── */
          <div className="space-y-3">
          {history.map((turn: any) => {
            const diff =
              turn.final_balance_cents !== null && turn.expected_balance_cents !== null
                ? turn.final_balance_cents - turn.expected_balance_cents
                : 0;

            return (
              <div
                key={turn.id}
                className="p-4 rounded-lg bg-card border border-border/50 shadow-2xs space-y-3 transition-colors duration-200"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-foreground">
                      Aberto: {formatDateTime(turn.opened_at)}
                    </h4>
                    {turn.closed_at && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Fechado: {formatDateTime(turn.closed_at)}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      Operador: {turn.opened_by_profile?.full_name || "Operador"}
                    </p>
                  </div>

                  {turn.status === "open" ? (
                    <Badge variant="default" className="text-xs font-semibold px-3 py-1 rounded-full">
                      Aberto
                    </Badge>
                  ) : diff === 0 ? (
                    <Badge variant="outline" className="text-xs font-semibold text-emerald-600 border-emerald-500/30 px-3 py-1 rounded-full">
                      Exato
                    </Badge>
                  ) : diff > 0 ? (
                    <Badge variant="outline" className="text-xs font-semibold text-cyan-600 border-cyan-500/30 px-3 py-1 rounded-full">
                      Sobra +{formatMoney(diff)}
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="text-xs font-semibold px-3 py-1 rounded-full">
                      Falta -{formatMoney(Math.abs(diff))}
                    </Badge>
                  )}
                </div>

                <div className="pt-2 border-t border-border/40 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-lg bg-muted/30">
                    <span className="text-xs text-muted-foreground block">Troco</span>
                    <span className="font-mono font-bold text-foreground">{formatMoney(turn.initial_balance_cents)}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/30">
                    <span className="text-xs text-muted-foreground block">Esperado</span>
                    <span className="font-mono font-bold text-foreground">{formatMoney(turn.expected_balance_cents ?? turn.currentBalanceCents ?? 0)}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/30">
                    <span className="text-xs text-muted-foreground block">Contado</span>
                    <span className="font-mono font-bold text-foreground">
                      {turn.final_balance_cents !== null ? formatMoney(turn.final_balance_cents) : "Em Aberto"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        ) : (
          /* ── 2. Desktop High-Density Table Layout ── */
          <div className="bg-card border border-border/70 rounded-lg overflow-hidden shadow-2xs">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Turno</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Responsáveis</TableHead>
                <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Troco Inicial</TableHead>
                <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Esperado</TableHead>
                <TableHead className="text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Contado</TableHead>
                <TableHead className="text-center font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">Diferença</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((turn: any) => {
                const diff =
                  turn.final_balance_cents !== null && turn.expected_balance_cents !== null
                    ? turn.final_balance_cents - turn.expected_balance_cents
                    : 0;

                return (
                  <TableRow key={turn.id} className="hover:bg-muted/20 text-xs">
                    <TableCell className="font-mono text-muted-foreground whitespace-nowrap py-4">
                      <div>
                        <span className="text-foreground font-semibold">
                          {formatDateTime(turn.opened_at)}
                        </span>
                        {turn.closed_at && (
                          <p className="text-xs text-muted-foreground">
                            Até {formatDateTime(turn.closed_at)}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-4">
                      <div className="text-foreground">
                        <span>{turn.opened_by_profile?.full_name || "Operador"}</span>
                        {turn.closed_by_profile && (
                          <p className="text-xs text-muted-foreground">
                            Fechado por {turn.closed_by_profile.full_name}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono py-4">
                      {formatMoney(turn.initial_balance_cents)}
                    </TableCell>
                    <TableCell className="text-right font-mono py-4">
                      {formatMoney(turn.expected_balance_cents ?? turn.currentBalanceCents ?? 0)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold py-4">
                      {turn.final_balance_cents !== null
                        ? formatMoney(turn.final_balance_cents)
                        : "Em Aberto"}
                    </TableCell>
                    <TableCell className="text-center py-4">
                      {turn.status === "open" ? (
                        <Badge variant="outline" className="text-xs">
                          Aberto
                        </Badge>
                      ) : diff === 0 ? (
                        <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-500/30">
                          Exato (R$ 0,00)
                        </Badge>
                      ) : diff > 0 ? (
                        <Badge variant="outline" className="text-xs text-cyan-600 border-cyan-500/30">
                          Sobra +{formatMoney(diff)}
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="text-xs">
                          Falta -{formatMoney(Math.abs(diff))}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        )}
      </>
    )}
  </TabsContent>

  {/* ── Conteúdo: Livro-Razão Financeiro Imutável (V113 Financial Ledger ACID) ── */}
  <TabsContent value="ledger" className="mt-0 space-y-4">
    {!loaderData.ledger || loaderData.ledger.length === 0 ? (
      <div className="py-12 text-center space-y-2 border border-dashed border-border/70 rounded-lg bg-card">
        <ShieldCheck className="size-8 text-muted-foreground mx-auto" />
        <p className="text-sm font-bold text-foreground">Livro-Razão ACID sem lançamentos</p>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          Todos os débitos de campanhas publicitárias (Ad-Boost), fretes MotoLink e liquidações atômicas aparecem aqui.
        </p>
      </div>
    ) : (
      <div className="bg-card border border-border/70 rounded-lg overflow-hidden shadow-2xs">
        <div className="divide-y divide-border/40">
          {loaderData.ledger.map((row: any) => {
            const isDebit = row.direction === "debit";
            return (
              <div
                key={row.id}
                className="min-h-14 px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Badge
                    variant={isDebit ? "destructive" : "default"}
                    className="text-xs font-mono uppercase shrink-0"
                  >
                    {row.entry_type || row.direction}
                  </Badge>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {row.description || "Transação Atômica ACID"}
                    </p>
                    <p className="text-xs font-mono text-muted-foreground truncate">
                      {formatDateTime(row.created_at)} • Ref: {row.reference_type || "core"}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "text-xs font-mono font-bold shrink-0",
                    isDebit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                  )}
                >
                  {isDebit ? "-" : "+"}
                  {formatMoney(Math.abs(Number(row.amount_cents || 0)))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    )}
  </TabsContent>
</Tabs>

 {/* ── Side Sheet: Abertura de Turno ── */}
 <Sheet open={isOpenModalOpen} onOpenChange={setIsOpenModalOpen}>
 <SheetContent side="right" className="sm:max-w-xl w-full flex flex-col p-0 gap-0 overflow-hidden bg-card border-l border-border">
 <SheetHeader className="p-6 pb-4 border-b border-border/80 bg-muted/20">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
 <Play className="size-4.5" />
 </div>
 <div>
 <SheetTitle className="text-base font-bold text-foreground">
 Abrir Turno de Caixa
 </SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground mt-1">
 Informe o fundo de troco inicial disponível na gaveta.
 </SheetDescription>
 </div>
 </div>
 </SheetHeader>

 <Form {...openForm}>
 <form onSubmit={openForm.handleSubmit(handleOpenRegister)} className="flex-1 flex flex-col justify-between">
 <div className="p-6 space-y-4 overflow-y-auto no-scrollbar">
 <FormField
 control={openForm.control}
 name="terminalName"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Identificação do Terminal / Caixa (Opcional)
 </FormLabel>
 <FormControl>
 <Input
 placeholder="Ex: Balcão 01, Garçom Salão, Caixa Diretoria..."
 {...field}
 className="h-11 min-h-11 text-sm rounded-lg"
 />
 </FormControl>
 <div className="flex flex-wrap items-center gap-2 pt-1">
 {[
   "Balcão 01",
   "Balcão 02",
   "Drive-Thru",
   "Garçom Salão",
   "Caixa Financeiro",
   "Fundo Diretoria",
   "Caixa Geral",
 ].map((preset) => (
   <button
     key={preset}
     type="button"
     onClick={() => openForm.setValue("terminalName", preset)}
     className="px-2 py-1 text-xs rounded-md bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
   >
     {preset}
   </button>
 ))}
 </div>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />

 <FormField
 control={openForm.control}
 name="initialBalance"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Fundo de Troco Inicial (R$) *
 </FormLabel>
 <FormControl>
 <Input
 placeholder="100,00"
 {...field}
 className="h-11 min-h-11 text-sm font-mono rounded-lg"
 autoFocus
 />
 </FormControl>
 <div className="flex flex-wrap items-center gap-2 pt-1">
 {["0,00", "50,00", "100,00", "200,00", "500,00"].map((preset) => (
   <button
     key={preset}
     type="button"
     onClick={() => openForm.setValue("initialBalance", preset)}
     className="px-2 py-1 text-xs rounded-md bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/50 transition-colors cursor-pointer font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
   >
     R$ {preset}
   </button>
 ))}
 </div>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />

 <FormField
 control={openForm.control}
 name="notes"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Observações de Abertura (Opcional)
 </FormLabel>
 <FormControl>
 <Textarea
 placeholder="Ex: Turno da manhã, notas de 10 e 20..."
 {...field}
 rows={3}
 className="text-xs rounded-lg"
 />
 </FormControl>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />
 </div>

 <SheetFooter className="p-4 border-t border-border/80 bg-muted/10 gap-2 sm:gap-0">
 <Button
 type="button"
 variant="outline"
 onClick={() => setIsOpenModalOpen(false)}
 className="h-11 min-h-11 rounded-lg text-xs"
 >
 Cancelar
 </Button>
 <Button
 type="submit"
 disabled={isSubmitting}
 className="h-11 min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground"
 >
 {isSubmitting ? "Abrindo..." : "Confirmar Abertura"}
 </Button>
 </SheetFooter>
 </form>
 </Form>
 </SheetContent>
 </Sheet>

 {/* ── Side Sheet: Fechamento de Turno ── */}
 <Sheet open={isCloseModalOpen} onOpenChange={setIsCloseModalOpen}>
 <SheetContent side="right" className="sm:max-w-xl w-full flex flex-col p-0 gap-0 overflow-hidden bg-card border-l border-border">
 <SheetHeader className="p-6 pb-4 border-b border-border/80 bg-muted/20">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-500 shrink-0">
 <Lock className="size-4.5" />
 </div>
 <div>
 <SheetTitle className="text-base font-bold text-foreground">
 Fechamento de Turno
 </SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground mt-1">
 Faça a contagem cega do dinheiro na gaveta para auditoria.
 </SheetDescription>
 </div>
 </div>
 </SheetHeader>

 <Form {...closeForm}>
 <form onSubmit={closeForm.handleSubmit(handleCloseRegister)} className="flex-1 flex flex-col justify-between">
 <div className="p-6 space-y-4 overflow-y-auto no-scrollbar">
 <div className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-1">
 <span className="text-xs font-bold text-muted-foreground block">
 Saldo Esperado em Dinheiro:
 </span>
 <span className="text-lg font-mono font-bold text-foreground">
 {formatMoney(register?.cashBalanceCents ?? register?.currentBalanceCents ?? 0)}
 </span>
 </div>

 <FormField
 control={closeForm.control}
 name="countedBalance"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Valor Total Contado na Gaveta (R$) *
 </FormLabel>
 <FormControl>
 <Input
 placeholder="Informe o dinheiro contado"
 {...field}
 className="h-11 min-h-11 text-sm font-mono rounded-lg"
 autoFocus
 />
 </FormControl>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />

 <FormField
 control={closeForm.control}
 name="notes"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Justificativa / Observações (Opcional)
 </FormLabel>
 <FormControl>
 <Textarea
 placeholder="Ex: Diferença de troco para cliente, sangria não registrada..."
 {...field}
 rows={3}
 className="text-xs rounded-lg"
 />
 </FormControl>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />
 </div>

 <SheetFooter className="p-4 border-t border-border/80 bg-muted/10 gap-2 sm:gap-0">
 <Button
 type="button"
 variant="outline"
 onClick={() => setIsCloseModalOpen(false)}
 className="h-11 min-h-11 rounded-lg text-xs"
 >
 Cancelar
 </Button>
 <Button
 type="submit"
 disabled={isSubmitting}
 variant="destructive"
 className="h-11 min-h-11 rounded-lg text-xs font-bold"
 >
 {isSubmitting ? "Fechando..." : "Confirmar Fechamento"}
 </Button>
 </SheetFooter>
 </form>
 </Form>
 </SheetContent>
 </Sheet>

 {/* ── Side Sheet: Sangria ou Suprimento ── */}
 <Sheet open={isMovementModalOpen} onOpenChange={setIsMovementModalOpen}>
 <SheetContent side="right" className="sm:max-w-xl w-full flex flex-col p-0 gap-0 overflow-hidden bg-card border-l border-border">
 <SheetHeader className="p-6 pb-4 border-b border-border/80 bg-muted/20">
 <div className="flex items-center gap-3">
 <div
 className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
 movementType === "sangria"
 ? "bg-rose-500/10 text-rose-500"
 : "bg-emerald-500/10 text-emerald-500"
 }`}
 >
 {movementType === "sangria" ? (
 <ArrowUpRight className="size-4.5" />
 ) : (
 <ArrowDownLeft className="size-4.5" />
 )}
 </div>
 <div>
 <SheetTitle className="text-base font-bold text-foreground">
 {movementType === "sangria" ? "Registrar Sangria" : "Registrar Suprimento"}
 </SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground mt-1">
 {movementType === "sangria"
 ? "Retirada de dinheiro da gaveta (depósito ou despesa)."
 : "Reforço ou entrada de troco na gaveta."}
 </SheetDescription>
 </div>
 </div>
 </SheetHeader>

 <Form {...movementForm}>
 <form onSubmit={movementForm.handleSubmit(handleMovement)} className="flex-1 flex flex-col justify-between">
 <div className="p-6 space-y-4 overflow-y-auto no-scrollbar">
 <FormField
 control={movementForm.control}
 name="amount"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">Valor (R$) *</FormLabel>
 <FormControl>
 <Input
 placeholder="Ex: 50,00"
 {...field}
 className="h-11 min-h-11 text-sm font-mono rounded-lg"
 autoFocus
 />
 </FormControl>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />

 <FormField
 control={movementForm.control}
 name="description"
 render={({ field }) => (
 <FormItem>
 <FormLabel className="text-xs font-bold text-foreground">
 Motivo / Justificativa *
 </FormLabel>
 <FormControl>
 <Input
 placeholder={
 movementType === "sangria"
 ? "Ex: Pagamento fornecedor pão, depósito cofre..."
 : "Ex: Troco moedas 1 real, reforço inicial..."
 }
 {...field}
 className="h-11 min-h-11 text-xs rounded-lg"
 />
 </FormControl>
 <FormMessage className="text-xs" />
 </FormItem>
 )}
 />
 </div>

 <SheetFooter className="p-4 border-t border-border/80 bg-muted/10 gap-2 sm:gap-0">
 <Button
 type="button"
 variant="outline"
 onClick={() => setIsMovementModalOpen(false)}
 className="h-11 min-h-11 rounded-lg text-xs"
 >
 Cancelar
 </Button>
 <Button
 type="submit"
 disabled={isSubmitting}
 className="h-11 min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground"
 >
 {isSubmitting ? "Processando..." : "Confirmar Movimentação"}
 </Button>
 </SheetFooter>
 </form>
 </Form>
 </SheetContent>
 </Sheet>
 
      {/* ── ONBOARDING GUIADO DO CAIXA ── */}
      <ModuleTourModal
        moduleId="caixa"
        moduleName="Caixa"
        slides={CAIXA_TOUR_SLIDES}
        isOpen={isTourOpen}
        onOpenChange={setIsTourOpen}
      />
    </div>
 );
}
