import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  TrendingDown,
  Building2,
  Plus,
  Search,
  List,
  LayoutGrid,
  Check,
  Pencil,
  Trash2,
  ShieldCheck,
  MapPin,
  ShoppingBag,
  MoreHorizontal,
  Loader2,
  X,
  Navigation,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  listSellerPortfolioRotaryQueueFn,
  listAvailableCrmCustomersForPortfolioFn,
  upsertPortfolioAssignmentFn,
  recordQuickPortfolioContactFn,
  togglePortfolioAssignmentActiveFn,
  auditCommercialAttentionEvidenceFn,
  addRouteStopFn,
  RotaryQueueCustomerDTO,
  RotarySlaStatus,
  CommercialAttentionAuditDTO,
} from "@/services/b2b-portfolio-routes.functions";

const WEEKDAYS = [
  { id: 1, short: "Seg", label: "Segunda" },
  { id: 2, short: "Ter", label: "Terça" },
  { id: 3, short: "Qua", label: "Quarta" },
  { id: 4, short: "Qui", label: "Quinta" },
  { id: 5, short: "Sex", label: "Sexta" },
  { id: 6, short: "Sáb", label: "Sábado" },
] as const;

const CYCLE_PRESETS = [7, 14, 21, 30] as const;

type DayScope = number | "all" | "urgent";

function getSlaMeta(status: RotarySlaStatus) {
  switch (status) {
    case "on_track":
      return {
        label: "No Prazo",
        badgeVariant: "default" as const,
        dotClass: "bg-success",
        textClass: "text-success",
      };
    case "attention":
      return {
        label: "Atenção",
        badgeVariant: "secondary" as const,
        dotClass: "bg-warning",
        textClass: "text-warning-strong",
      };
    case "risk":
      return {
        label: "Em Risco",
        badgeVariant: "destructive" as const,
        dotClass: "bg-destructive",
        textClass: "text-destructive",
      };
    case "churn_loss":
      return {
        label: "Risco de Perda",
        badgeVariant: "destructive" as const,
        dotClass: "bg-destructive",
        textClass: "text-destructive",
      };
  }
}

function formatWeekdaysShort(days: number[]): string {
  if (!days || days.length === 0) return "Sem dia";
  return days
    .slice()
    .sort((a, b) => a - b)
    .map((d) => WEEKDAYS.find((w) => w.id === d)?.short || String(d))
    .join(", ");
}

function RotaryQueueSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-3 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-12" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-border/60 bg-card divide-y divide-border/40">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-11 w-28 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface RotaryQueueViewProps {
  onOpenCustomer?: (customer: { id: string; name: string }) => void;
  externalSearch?: string;
  hideInternalHeader?: boolean;
  addModalOpenTrigger?: number;
}

export function RotaryQueueView({
  onOpenCustomer,
  externalSearch,
  hideInternalHeader = false,
  addModalOpenTrigger = 0,
}: RotaryQueueViewProps = {}) {
  const queryClient = useQueryClient();
  const todayWeekday = new Date().getDay() === 0 ? 7 : new Date().getDay();

  const [dayScope, setDayScope] = useState<DayScope>(() =>
    todayWeekday >= 1 && todayWeekday <= 6 ? todayWeekday : 1
  );
  const [slaFilter, setSlaFilter] = useState<RotarySlaStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const effectiveSearch = externalSearch !== undefined ? externalSearch : searchQuery;

  // Modal: Adicionar / Editar Cliente na Carteira
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RotaryQueueCustomerDTO | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCrmCustomerId, setSelectedCrmCustomerId] = useState<string>("");
  const [formWeekdays, setFormWeekdays] = useState<number[]>([
    todayWeekday >= 1 && todayWeekday <= 6 ? todayWeekday : 1,
  ]);
  const [formRepurchaseDays, setFormRepurchaseDays] = useState<number>(14);
  const [formNotes, setFormNotes] = useState<string>("");

  // Modal: Registrar Contato / Pedido Rápido
  const [contactTarget, setContactTarget] = useState<RotaryQueueCustomerDTO | null>(null);
  const [contactNotes, setContactNotes] = useState("");
  const [markOrderPlaced, setMarkOrderPlaced] = useState(false);

  // Sheet: Auditoria de Evidência Comercial (GPS + WhatsApp + Pedidos)
  const [auditTarget, setAuditTarget] = useState<RotaryQueueCustomerDTO | null>(null);
  const [auditResult, setAuditResult] = useState<CommercialAttentionAuditDTO | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);

  const numericTargetWeekday =
    typeof dayScope === "number" ? dayScope : todayWeekday >= 1 && todayWeekday <= 6 ? todayWeekday : 1;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seller-rotary-queue", numericTargetWeekday],
    queryFn: () =>
      listSellerPortfolioRotaryQueueFn({
        data: { targetWeekday: numericTargetWeekday },
      }),
  });

  const { data: availableCustomers = [], isLoading: isLoadingAvailable } = useQuery({
    queryKey: ["available-crm-customers-portfolio", customerSearch],
    queryFn: () =>
      listAvailableCrmCustomersForPortfolioFn({
        data: { query: customerSearch.trim() || undefined },
      }),
    enabled: assignModalOpen && !editingItem,
  });

  const invalidateRotary = () => {
    void queryClient.invalidateQueries({ queryKey: ["seller-rotary-queue"] });
    void queryClient.invalidateQueries({ queryKey: ["available-crm-customers-portfolio"] });
  };

  const upsertMutation = useMutation({
    mutationFn: () =>
      upsertPortfolioAssignmentFn({
        data: {
          ...(editingItem ? { portfolioId: editingItem.portfolioId } : { crmCustomerId: selectedCrmCustomerId }),
          visitWeekdays: formWeekdays,
          avgRepurchaseDays: formRepurchaseDays,
          visitFrequencyDays: formRepurchaseDays,
          notes: formNotes.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(res.mode === "created" ? "Cliente adicionado à carteira." : "Carteira atualizada.");
      setAssignModalOpen(false);
      setEditingItem(null);
      invalidateRotary();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível salvar na carteira.");
    },
  });

  const contactMutation = useMutation({
    mutationFn: () =>
      recordQuickPortfolioContactFn({
        data: {
          portfolioId: contactTarget!.portfolioId,
          notes: contactNotes.trim() || undefined,
          markOrderPlaced,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.orderSynced
          ? "Contato e pedido registrados. Ciclo reiniciado."
          : "Contato registrado na carteira."
      );
      setContactTarget(null);
      setContactNotes("");
      setMarkOrderPlaced(false);
      invalidateRotary();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível registrar o contato.");
    },
  });

  const handleRemoveFromPortfolio = async (cust: RotaryQueueCustomerDTO) => {
    try {
      await togglePortfolioAssignmentActiveFn({
        data: { portfolioId: cust.portfolioId, active: false },
      });
      invalidateRotary();
      toast.success(`${cust.customerName} removido do Dia a Dia.`, {
        action: {
          label: "Desfazer",
          onClick: () => {
            void togglePortfolioAssignmentActiveFn({
              data: { portfolioId: cust.portfolioId, active: true },
            })
              .then(() => invalidateRotary())
              .catch(() => toast.error("Não foi possível desfazer a remoção."));
          },
        },
      });
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível remover o cliente.");
    }
  };

  const handleSendToRoute = async (cust: RotaryQueueCustomerDTO) => {
    try {
      await addRouteStopFn({
        data: {
          weekday: numericTargetWeekday,
          ...(cust.crmCustomerId
            ? { crmCustomerId: cust.crmCustomerId }
            : { customerId: cust.customerId }),
          address: cust.customerCity || null,
        },
      });
      void queryClient.invalidateQueries({ queryKey: ["today-seller-route-stops"] });
      toast.success(`${cust.customerName} adicionado à Rota GPS.`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar para a rota.");
    }
  };

  const handleOpenAudit = async (cust: RotaryQueueCustomerDTO) => {
    setAuditTarget(cust);
    setAuditResult(null);
    setIsAuditing(true);
    try {
      const res = await auditCommercialAttentionEvidenceFn({
        data: { customerId: cust.customerId },
      });
      setAuditResult(res);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao auditar evidências.");
    } finally {
      setIsAuditing(false);
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setSelectedCrmCustomerId("");
    setCustomerSearch("");
    setFormWeekdays([typeof dayScope === "number" ? dayScope : todayWeekday >= 1 && todayWeekday <= 6 ? todayWeekday : 1]);
    setFormRepurchaseDays(14);
    setFormNotes("");
    setAssignModalOpen(true);
  };

  const openEditModal = (cust: RotaryQueueCustomerDTO) => {
    setEditingItem(cust);
    setSelectedCrmCustomerId(cust.crmCustomerId || cust.customerId);
    setFormWeekdays(cust.visitWeekdays?.length ? cust.visitWeekdays : [1]);
    setFormRepurchaseDays(cust.avgRepurchaseDays || 14);
    setFormNotes(cust.notes || "");
    setAssignModalOpen(true);
  };

  const toggleFormWeekday = (dayId: number) => {
    setFormWeekdays((prev) => {
      if (prev.includes(dayId)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayId) : prev;
      }
      return [...prev, dayId].sort((a, b) => a - b);
    });
  };

  const allCustomers = data?.all || [];
  const dayCustomers = data?.todayQueue || [];
  const urgentCustomers = data?.urgentQueue || [];

  const scopedCustomers = useMemo(() => {
    if (dayScope === "all") return allCustomers;
    if (dayScope === "urgent") return urgentCustomers;
    return dayCustomers;
  }, [dayScope, allCustomers, dayCustomers, urgentCustomers]);

  const onTrackCount = scopedCustomers.filter((c) => c.slaStatus === "on_track").length;
  const attentionCount = scopedCustomers.filter((c) => c.slaStatus === "attention").length;
  const riskCount = scopedCustomers.filter((c) => c.slaStatus === "risk").length;
  const churnCount = scopedCustomers.filter((c) => c.slaStatus === "churn_loss").length;

  const filteredCustomers = useMemo(() => {
    let list = scopedCustomers;
    if (slaFilter !== "all") {
      list = list.filter((c) => c.slaStatus === slaFilter);
    }
    const q = effectiveSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.customerName.toLowerCase().includes(q) ||
          (c.customerPhone && c.customerPhone.toLowerCase().includes(q)) ||
          (c.customerCity && c.customerCity.toLowerCase().includes(q))
      );
    }
    return list;
  }, [scopedCustomers, slaFilter, effectiveSearch]);

  useEffect(() => {
    if (addModalOpenTrigger > 0) {
      openAddModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addModalOpenTrigger]);

  if (isError) {
    return (
      <ErrorState
        title="Falha ao carregar carteira"
        description="Não foi possível consultar os clientes da fila operacional."
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* ── 1. Cabeçalho Limpo (omitido quando unificado ao WorkspaceCanonicalToolbar) ── */}
      {!hideInternalHeader && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Dia a Dia
            </h2>
            <Badge variant="outline" className="text-xs font-medium tabular-nums">
              {scopedCustomers.length} {scopedCustomers.length === 1 ? "cliente" : "clientes"}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center rounded-lg border border-border/60 bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="Visualização em lista"
                className={cn(
                  "h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-md text-xs font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "list"
                    ? "bg-card text-foreground border border-border/70"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <List className="size-4" />
                <span>Lista</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Visualização em grade"
                className={cn(
                  "h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-md text-xs font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "grid"
                    ? "bg-card text-foreground border border-border/70"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <LayoutGrid className="size-4" />
                <span>Grade</span>
              </button>
            </div>

            <Button
              type="button"
              variant="default"
              onClick={openAddModal}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Adicionar Cliente</span>
            </Button>
          </div>
        </div>
      )}

      {/* ── 2. Seletor de Dias da Semana + (Busca ou Lista/Grade quando integrado) ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="waesy-tab-strip flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
          {WEEKDAYS.map((wd) => {
            const isSelected = dayScope === wd.id;
            const isToday = todayWeekday === wd.id;
            return (
              <button
                key={wd.id}
                type="button"
                onClick={() => setDayScope(wd.id)}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer flex items-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-muted border border-border text-foreground"
                    : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                <span>{wd.short}</span>
                {isToday ? (
                  <span
                    className={cn(
                      "size-1.5 rounded-full shrink-0",
                      isSelected ? "bg-foreground" : "bg-success"
                    )}
                    title="Hoje"
                  />
                ) : null}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setDayScope("urgent")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer flex items-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dayScope === "urgent"
                ? "bg-destructive text-destructive-foreground"
                : "bg-muted/40 text-foreground hover:bg-muted"
            )}
          >
            <AlertTriangle className="size-3.5" />
            <span>Urgentes</span>
            {urgentCustomers.length > 0 ? (
              <span className="tabular-nums font-mono text-xs opacity-90">
                ({urgentCustomers.length})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => setDayScope("all")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer flex items-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dayScope === "all"
                ? "bg-muted border border-border text-foreground"
                : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted"
            )}
          >
            <span>Todos</span>
            <span className="tabular-nums font-mono text-xs opacity-80">
              ({allCustomers.length})
            </span>
          </button>

          {hideInternalHeader && (
            <Badge variant="outline" className="text-xs font-medium tabular-nums shrink-0 h-8 px-2">
              {scopedCustomers.length} {scopedCustomers.length === 1 ? "cliente" : "clientes"}
            </Badge>
          )}
        </div>

        {hideInternalHeader ? (
          <div className="hidden sm:flex items-center rounded-lg border border-border/60 bg-muted/40 p-1 shrink-0 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="Visualização em lista"
              className={cn(
                "h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-md text-xs font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewMode === "list"
                  ? "bg-card text-foreground border border-border/70"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <List className="size-4" />
              <span>Lista</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Visualização em grade"
              className={cn(
                "h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-md text-xs font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewMode === "grid"
                  ? "bg-card text-foreground border border-border/70"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutGrid className="size-4" />
              <span>Grade</span>
            </button>
          </div>
        ) : (
          <div className="relative w-full lg:w-80 shrink-0">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar cliente, tel. ou cidade..."
              aria-label="Buscar cliente na fila Dia a Dia"
              className="h-11 min-h-11 pl-9 pr-9 text-sm"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 size-11 min-h-11 min-w-11 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        )}
      </div>

      {isLoading ? (
        <RotaryQueueSkeleton />
      ) : (
        <>
          {/* ── 3. Indicadores Clicáveis de SLA (Filtros Silenciosos) ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                {
                  id: "on_track" as RotarySlaStatus,
                  label: "No Prazo",
                  count: onTrackCount,
                  icon: CheckCircle2,
                  iconClass: "text-success",
                  valueClass: "text-foreground",
                },
                {
                  id: "attention" as RotarySlaStatus,
                  label: "Atenção",
                  count: attentionCount,
                  icon: Clock,
                  iconClass: "text-warning-strong",
                  valueClass: "text-warning-strong",
                },
                {
                  id: "risk" as RotarySlaStatus,
                  label: "Em Risco",
                  count: riskCount,
                  icon: AlertTriangle,
                  iconClass: "text-destructive",
                  valueClass: "text-destructive",
                },
                {
                  id: "churn_loss" as RotarySlaStatus,
                  label: "Risco de Perda",
                  count: churnCount,
                  icon: TrendingDown,
                  iconClass: "text-destructive",
                  valueClass: "text-destructive",
                },
              ] as const
            ).map((kpi) => {
              const Icon = kpi.icon;
              const isActive = slaFilter === kpi.id;
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => setSlaFilter(isActive ? "all" : kpi.id)}
                  className={cn(
                    "min-h-11 rounded-xl border bg-card p-3 text-left transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border/60 hover:bg-muted/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {kpi.label}
                    </span>
                    <Icon className={cn("size-4 shrink-0", kpi.iconClass)} />
                  </div>
                  <p className={cn("text-xl font-bold font-mono tabular-nums mt-1", kpi.valueClass)}>
                    {kpi.count}
                  </p>
                </button>
              );
            })}
          </div>

          {/* ── 4. Listagem / Grade de Clientes ── */}
          {filteredCustomers.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={
                searchQuery || slaFilter !== "all"
                  ? "Nenhum cliente encontrado"
                  : "Nenhum cliente agendado"
              }
              description={
                searchQuery || slaFilter !== "all"
                  ? "Ajuste a busca ou limpe o filtro de SLA para ver os registros."
                  : "Adicione clientes do CRM à carteira rotativa para organizar contatos e recompra."
              }
              action={
                searchQuery || slaFilter !== "all" ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setSlaFilter("all");
                    }}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold"
                  >
                    Limpar filtros
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={openAddModal}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold"
                  >
                    Adicionar Cliente
                  </Button>
                )
              }
            />
          ) : viewMode === "list" ? (
            /* ── Modo Lista Densa (Padrão Desktop e Mobile Native) ── */
            <div className="rounded-xl border border-border/60 bg-card divide-y divide-border/40 overflow-hidden">
              {filteredCustomers.map((cust) => {
                const phoneDigits = cust.customerPhone ? cust.customerPhone.replace(/\D/g, "") : "";
                const sla = getSlaMeta(cust.slaStatus);

                return (
                  <div
                    key={cust.portfolioId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/30 transition-colors motion-reduce:transition-none"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={sla.badgeVariant} className="text-xs font-medium">
                          {sla.label}
                        </Badge>
                        {onOpenCustomer ? (
                          <button
                            type="button"
                            onClick={() => onOpenCustomer({ id: cust.customerId, name: cust.customerName })}
                            className="text-sm font-semibold text-foreground hover:text-primary text-left break-words whitespace-normal leading-tight cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                          >
                            {cust.customerName}
                          </button>
                        ) : (
                          <h3 className="text-sm font-semibold text-foreground break-words whitespace-normal leading-tight">
                            {cust.customerName}
                          </h3>
                        )}
                        {cust.customerCity ? (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <MapPin className="size-3 shrink-0" />
                            {cust.customerCity}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          Sem comprar:{" "}
                          <strong className="text-foreground font-mono">
                            {cust.daysSinceLastOrder === 999
                              ? "sem pedidos"
                              : `${cust.daysSinceLastOrder}d`}
                          </strong>
                        </span>
                        <span className="tabular-nums">
                          Ciclo: <strong className="text-foreground font-mono">{cust.avgRepurchaseDays}d</strong>
                        </span>
                        <span>Dias: {formatWeekdaysShort(cust.visitWeekdays)}</span>
                        {cust.priceTableName ? (
                          <span className="flex items-center gap-1">
                            <Building2 className="size-3.5 text-primary shrink-0" />
                            {cust.priceTableName}
                          </span>
                        ) : null}
                        {cust.totalSpentCents && cust.totalSpentCents > 0 ? (
                          <span className="tabular-nums font-mono text-foreground">
                            LTV {formatMoney(cust.totalSpentCents)}
                          </span>
                        ) : null}
                      </div>

                      {cust.notes ? (
                        <p className="text-xs text-muted-foreground line-clamp-2">{cust.notes}</p>
                      ) : null}
                    </div>

                    {/* Ações Táteis */}
                    <div className="flex items-center gap-2 shrink-0">
                      {phoneDigits ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            trackAndOpenWhatsApp(
                              phoneDigits,
                              `Olá ${cust.customerName}! Tudo bem? Estou entrando em contato para acompanhar sua reposição.`
                            )
                          }
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <MessageCircle className="size-4" />
                          <span>WhatsApp</span>
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setContactTarget(cust);
                          setContactNotes("");
                          setMarkOrderPlaced(false);
                        }}
                        className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Check className="size-4" />
                        <span>Registrar</span>
                      </Button>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Mais ações para ${cust.customerName}`}
                            className="h-11 w-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {onOpenCustomer ? (
                            <DropdownMenuItem
                              onClick={() => onOpenCustomer({ id: cust.customerId, name: cust.customerName })}
                            >
                              <Building2 className="size-4 mr-2" />
                              Cadastro do Cliente
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem onClick={() => void handleSendToRoute(cust)}>
                            <Navigation className="size-4 mr-2" />
                            Enviar para Rota GPS
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void handleOpenAudit(cust)}>
                            <ShieldCheck className="size-4 mr-2" />
                            Auditar Evidências
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openEditModal(cust)}>
                            <Pencil className="size-4 mr-2" />
                            Editar Carteira
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => void handleRemoveFromPortfolio(cust)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="size-4 mr-2" />
                            Remover da Fila
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ── Modo Grade (Máximo 2 Colunas para Cards Densos — DL-32) ── */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCustomers.map((cust) => {
                const phoneDigits = cust.customerPhone ? cust.customerPhone.replace(/\D/g, "") : "";
                const sla = getSlaMeta(cust.slaStatus);

                return (
                  <div
                    key={cust.portfolioId}
                    className="rounded-xl border border-border/60 bg-card p-4 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={sla.badgeVariant} className="text-xs font-medium">
                          {sla.label}
                        </Badge>
                        <span className="text-xs font-mono tabular-nums text-muted-foreground">
                          Ciclo: {cust.avgRepurchaseDays}d · {formatWeekdaysShort(cust.visitWeekdays)}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-foreground break-words whitespace-normal leading-tight">
                        {cust.customerName}
                      </h3>

                      <div className="text-xs text-muted-foreground space-y-1">
                        {cust.priceTableName ? (
                          <p className="flex items-center gap-2 break-words whitespace-normal">
                            <Building2 className="size-3.5 text-primary shrink-0" />
                            <span>
                              Tabela: <strong className="text-foreground">{cust.priceTableName}</strong>
                            </span>
                          </p>
                        ) : null}
                        <p className="flex items-center gap-2">
                          <Clock className="size-3.5 text-muted-foreground shrink-0" />
                          <span>
                            Sem comprar há{" "}
                            <strong className="text-foreground font-mono tabular-nums">
                              {cust.daysSinceLastOrder === 999
                                ? "sem pedidos"
                                : `${cust.daysSinceLastOrder} dias`}
                            </strong>
                          </span>
                        </p>
                        {cust.notes ? (
                          <p className="text-xs text-muted-foreground line-clamp-2 pt-1">
                            {cust.notes}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-border/40">
                      {phoneDigits ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            trackAndOpenWhatsApp(
                              phoneDigits,
                              `Olá ${cust.customerName}! Tudo bem? Estou passando para verificar a reposição do seu estoque.`
                            )
                          }
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <MessageCircle className="size-4" />
                          <span>WhatsApp</span>
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setContactTarget(cust);
                          setContactNotes("");
                          setMarkOrderPlaced(false);
                        }}
                        className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Check className="size-4" />
                        <span>Registrar</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditModal(cust)}
                        aria-label={`Editar ${cust.customerName}`}
                        className="h-11 w-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Pencil className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Modal: Adicionar / Editar Cliente na Carteira ── */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingItem ? "Editar Carteira" : "Adicionar à Carteira"}
            </DialogTitle>
            <DialogDescription>
              {editingItem
                ? editingItem.customerName
                : "Selecione um cliente do CRM e defina os dias de atendimento."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {!editingItem ? (
              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">Cliente do CRM</label>
                <Input
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Filtrar por nome, telefone ou cidade..."
                  className="h-11 min-h-11 text-sm"
                />
                <div className="max-h-44 overflow-y-auto rounded-lg border border-border divide-y divide-border/40">
                  {isLoadingAvailable ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      Carregando clientes...
                    </div>
                  ) : availableCustomers.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      Nenhum cliente encontrado no CRM.
                    </div>
                  ) : (
                    availableCustomers.map((c: any) => {
                      const isPicked = selectedCrmCustomerId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCrmCustomerId(c.id)}
                          className={cn(
                            "w-full min-h-11 px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isPicked ? "bg-primary/10" : "hover:bg-muted/50"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground break-words whitespace-normal">
                              {c.fullName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {[c.phone, c.city].filter(Boolean).join(" · ") || "Sem telefone"}
                            </p>
                          </div>
                          {c.alreadyInPortfolio ? (
                            <Badge variant="outline" className="text-xs shrink-0">
                              Na fila
                            </Badge>
                          ) : isPicked ? (
                            <Check className="size-4 text-primary shrink-0" />
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Dias de Atendimento</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((wd) => {
                  const active = formWeekdays.includes(wd.id);
                  return (
                    <button
                      key={wd.id}
                      type="button"
                      onClick={() => toggleFormWeekday(wd.id)}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-foreground hover:bg-muted/80"
                      )}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">
                Ciclo Médio de Recompra (dias)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {CYCLE_PRESETS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setFormRepurchaseDays(days)}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold font-mono tabular-nums transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      formRepurchaseDays === days
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-foreground hover:bg-muted/80"
                    )}
                  >
                    {days}d
                  </button>
                ))}
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={formRepurchaseDays}
                  onChange={(e) => setFormRepurchaseDays(Math.max(1, Number(e.target.value) || 1))}
                  className="h-11 min-h-11 w-24 text-sm font-mono tabular-nums"
                  aria-label="Dias personalizados do ciclo"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Observações</label>
              <Textarea
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Preferências de pedido, horário ideal ou condições..."
                rows={2}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAssignModalOpen(false)}
              className="h-11 min-h-11 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={
                upsertMutation.isPending ||
                (!editingItem && !selectedCrmCustomerId) ||
                formWeekdays.length === 0
              }
              onClick={() => upsertMutation.mutate()}
              className="h-11 min-h-11 gap-2 cursor-pointer"
            >
              {upsertMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>Salvar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Registrar Contato / Pedido ── */}
      <Dialog open={Boolean(contactTarget)} onOpenChange={(o) => !o && setContactTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar Contato</DialogTitle>
            <DialogDescription>{contactTarget?.customerName}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Resumo do Contato</label>
              <Textarea
                value={contactNotes}
                onChange={(e) => setContactNotes(e.target.value)}
                placeholder="Ex: Cliente solicitou cotação para terça-feira..."
                rows={3}
              />
            </div>

            <button
              type="button"
              onClick={() => setMarkOrderPlaced((v) => !v)}
              className={cn(
                "w-full min-h-11 p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                markOrderPlaced ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
              )}
            >
              <div className="flex items-center gap-3">
                <ShoppingBag className="size-4 text-primary shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">Pedido fechado hoje</p>
                  <p className="text-xs text-muted-foreground">
                    Reinicia o ciclo de recompra automaticamente
                  </p>
                </div>
              </div>
              <div
                className={cn(
                  "size-5 rounded-md border flex items-center justify-center shrink-0",
                  markOrderPlaced
                    ? "bg-primary border-primary text-primary-foreground"
                    : "border-border"
                )}
              >
                {markOrderPlaced ? <Check className="size-3.5" /> : null}
              </div>
            </button>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setContactTarget(null)}
              className="h-11 min-h-11 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={contactMutation.isPending}
              onClick={() => contactMutation.mutate()}
              className="h-11 min-h-11 gap-2 cursor-pointer"
            >
              {contactMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>Confirmar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Sheet: Auditoria de Evidências (GPS + WhatsApp + Pedidos) ── */}
      <Sheet open={Boolean(auditTarget)} onOpenChange={(o) => !o && setAuditTarget(null)}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Evidências de Hoje</SheetTitle>
            <SheetDescription>{auditTarget?.customerName}</SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-4">
            {isAuditing ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : auditResult ? (
              <>
                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Diagnóstico</p>
                  <p className="text-sm font-semibold text-foreground">{auditResult.summary}</p>
                </div>

                <div className="divide-y divide-border/40 rounded-xl border border-border bg-card">
                  <div className="p-3 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Check-in GPS</span>
                    <span className="font-medium text-foreground">
                      {auditResult.hasGpsCheckIn
                        ? auditResult.distanceToCustomerMeters !== null
                          ? `${auditResult.distanceToCustomerMeters}m`
                          : "Registrado"
                        : "Não registrado"}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Mensagens WhatsApp</span>
                    <span className="font-mono font-medium tabular-nums text-foreground">
                      {auditResult.messagesCount}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Pedido Emitido</span>
                    <span className="font-medium text-foreground">
                      {auditResult.hasOrderPlaced ? "Sim" : "Não"}
                    </span>
                  </div>
                  {auditResult.inferredObjection ? (
                    <div className="p-3 flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Objeção Detectada</span>
                      <Badge variant="outline" className="text-xs">
                        {auditResult.inferredObjection}
                      </Badge>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
