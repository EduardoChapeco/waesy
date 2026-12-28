import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Play,
  Plus,
  Printer,
  Receipt,
  Search,
  Settings,
  Ticket,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { buildComandaThermalReceipt } from "@/lib/comanda-receipt";
import { printThermalReceipt } from "@/lib/thermal-printer";
import { PdvSettingsSheet } from "@/components/pos/pdv-settings-and-tables-sheet";
import { getPosSettings } from "@/services/pdv.functions";
import {
  enqueueComandaFiscalEmission,
  listComandasHistory,
  listResources,
  listWorkspaceBookingServices,
  openStandaloneComanda,
  updateAppointmentStatus,
} from "@/services/booking.functions";
import { AppointmentCheckoutModal } from "./appointment-checkout-modal";
import { ManualAppointmentModal } from "./manual-appointment-modal";

type PeriodPreset = "today" | "7d" | "30d" | "month" | "custom";
type ComandaStatusFilter = "open" | "in_service" | "completed" | "cancelled" | "all";

function getPresetDates(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date();
  const toIso = now.toISOString().slice(0, 10);
  if (preset === "today") return { from: toIso, to: toIso };
  if (preset === "7d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: d.toISOString().slice(0, 10), to: toIso };
  }
  if (preset === "30d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { from: d.toISOString().slice(0, 10), to: toIso };
  }
  if (preset === "month") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    return { from: first, to: toIso };
  }
  return { from: toIso, to: toIso };
}

export function SalonComandasBoard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ComandaStatusFilter>("open");
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("today");
  const [dateFrom, setDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [resourceFilter, setResourceFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [checkoutAppt, setCheckoutAppt] = useState<any | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isWalkinOpen, setIsWalkinOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [walkinName, setWalkinName] = useState("");
  const [walkinPhone, setWalkinPhone] = useState("");
  const [walkinServiceId, setWalkinServiceId] = useState("");
  const [walkinResourceId, setWalkinResourceId] = useState("");
  const [walkinNumber, setWalkinNumber] = useState("");

  const { data: posSettings } = useQuery({
    queryKey: ["salon-comandas-pos-settings"],
    queryFn: () => getPosSettings().catch(() => null),
    staleTime: 60_000,
  });

  const { data: servicesRes } = useQuery({
    queryKey: ["salon-comandas-services"],
    queryFn: () => listWorkspaceBookingServices({ data: { status: "active" } }).catch(() => ({ data: [] })),
    enabled: isWalkinOpen,
    staleTime: 60_000,
  });
  const servicesList = (servicesRes as any)?.data || [];

  const configuredPaperWidth: "80mm" | "58mm" =
    (posSettings as any)?.print_paper_width === "58mm" ? "58mm" : "80mm";
  const numberingMode: string = (posSettings as any)?.comanda_numbering_mode || "sequential";
  const fiscalMode: string = (posSettings as any)?.fiscal_emission_mode || "manual";

  const handlePresetChange = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset !== "custom") {
      const range = getPresetDates(preset);
      setDateFrom(range.from);
      setDateTo(range.to);
    }
  };

  const { data: resourcesRes } = useQuery({
    queryKey: ["salon-comandas-resources"],
    queryFn: () => listResources().catch(() => ({ data: [] })),
    staleTime: 120_000,
  });
  const resources = (resourcesRes as any)?.data || [];

  const {
    data: historyRes,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "salon-comandas-appointments",
      dateFrom,
      dateTo,
      statusFilter,
      resourceFilter,
      paymentFilter,
      search.trim(),
    ],
    queryFn: () =>
      listComandasHistory({
        data: {
          date_from: `${dateFrom}T00:00:00.000Z`,
          date_to: `${dateTo}T23:59:59.999Z`,
          status: statusFilter,
          resource_id: resourceFilter !== "all" ? resourceFilter : null,
          payment_method: paymentFilter !== "all" ? paymentFilter : null,
          search: search.trim() || null,
          limit: 150,
        },
      }),
    refetchInterval: periodPreset === "today" ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  const filtered = (historyRes as any)?.data || [];
  const summary = (historyRes as any)?.summary || {
    openCount: 0,
    inServiceCount: 0,
    completedCount: 0,
    cancelledCount: 0,
    totalRevenueCents: 0,
    totalDiscountCents: 0,
    totalTipCents: 0,
    averageTicketCents: 0,
  };

  const quickStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "checked_in" | "in_service" }) =>
      updateAppointmentStatus({ data: payload }),
    onSuccess: () => {
      toast.success("Status da comanda atualizado!");
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar comanda."),
  });

  const walkinMutation = useMutation({
    mutationFn: () =>
      openStandaloneComanda({
        data: {
          guest_name: walkinName.trim(),
          guest_phone: walkinPhone.trim() || null,
          service_id: walkinServiceId || null,
          resource_id: walkinResourceId || null,
          manual_comanda_number: walkinNumber.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.comanda_number
          ? `Comanda ${res.comanda_number} aberta!`
          : "Comanda avulsa aberta!",
      );
      setIsWalkinOpen(false);
      setWalkinName("");
      setWalkinPhone("");
      setWalkinServiceId("");
      setWalkinResourceId("");
      setWalkinNumber("");
      invalidateAll();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao abrir comanda avulsa."),
  });

  const fiscalEmitMutation = useMutation({
    mutationFn: (payload: { appointment_id: string; invoice_type: "NFSe" | "NFCe" }) =>
      enqueueComandaFiscalEmission({ data: payload }),
    onSuccess: (res) => {
      if (res.queued.length > 0) {
        toast.success(
          res.hasActiveProvider
            ? `${res.queued.join(", ")} enfileirada para emissão fiscal.`
            : `${res.queued.join(", ")} registrada na fila fiscal (aguardando emissor SEFAZ).`,
        );
      } else {
        toast.info("Documento fiscal já está na fila para esta comanda.");
      }
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao solicitar emissão fiscal."),
  });

  const handlePrintComanda = (appt: any, isConference: boolean) => {
    const baseTitle = appt.service_title || appt.booking_services?.title || "Atendimento";
    const basePrice = Number(appt.price_cents ?? appt.booking_services?.price_cents ?? 0);
    const extras: any[] = Array.isArray(appt.extra_items) ? appt.extra_items : [];
    const items = [
      {
        title: baseTitle,
        qty: 1,
        unitPriceCents: appt.pass_id ? 0 : basePrice,
        itemType: "service" as const,
      },
      ...extras.map((ex) => ({
        title: ex.title || "Item adicional",
        qty: Number(ex.quantity || 1),
        unitPriceCents: Number(ex.unit_price_cents || 0),
        itemType: (ex.item_type === "product" ? "product" : "service") as "product" | "service",
      })),
    ];

    const receiptData = buildComandaThermalReceipt({
      kind: "salon_comanda",
      isConference,
      storeName: appt.stores?.name || "Estabelecimento",
      storePhone: appt.stores?.phone || undefined,
      id: appt.id,
      code: appt.comanda_number || undefined,
      date: appt.scheduled_at,
      customerName: appt.guest_name || "Cliente",
      professionalName: appt.booking_resources?.name || undefined,
      hasActivePass: Boolean(appt.pass_id),
      items,
      discountCents: Number(appt.discount_cents || 0),
      tipCents: Number(appt.tip_cents || 0),
      totalCents:
        appt.final_total_cents != null ? Number(appt.final_total_cents) : undefined,
      paymentMethod: isConference ? undefined : appt.payment_method || undefined,
      returnReminderAt:
        (posSettings as any)?.print_show_return_reminder === false
          ? null
          : appt.return_reminder_at || null,
      notes:
        [appt.notes, (posSettings as any)?.print_footer_message]
          .filter(Boolean)
          .join(" | ") || undefined,
    });
    printThermalReceipt(receiptData, configuredPaperWidth);
  };

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
    queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    queryClient.invalidateQueries({ queryKey: ["pdv-open-comandas-count"] });
  };

  return (
    <div className="space-y-5">
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "open", label: "Em Aberto", icon: Receipt, count: summary.openCount },
          { id: "in_service", label: "Atendendo", icon: Play, count: summary.inServiceCount },
          { id: "completed", label: "Fechadas", icon: CheckCircle2, count: summary.completedCount },
          { id: "cancelled", label: "Canceladas", icon: XCircle, count: summary.cancelledCount },
          { id: "all", label: "Todas", icon: Clock },
        ]}
        activeTab={statusFilter}
        onTabChange={(mode) => setStatusFilter(mode as ComandaStatusFilter)}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar cliente, serviço, profissional ou #ID..."
        filters={[
          {
            id: "period",
            label: "Período",
            value: periodPreset,
            defaultValue: "today",
            options: [
              { label: "Hoje", value: "today" },
              { label: "7 dias", value: "7d" },
              { label: "30 dias", value: "30d" },
              { label: "Mês atual", value: "month" },
              { label: "Personalizado", value: "custom" },
            ],
            onChange: (val) => handlePresetChange(val as PeriodPreset),
          },
          {
            id: "resource",
            label: "Profissional",
            value: resourceFilter,
            defaultValue: "all",
            options: [
              { label: "Todos os profissionais", value: "all" },
              ...resources.map((r: any) => ({ label: r.name, value: r.id })),
            ],
            onChange: setResourceFilter,
          },
          {
            id: "payment",
            label: "Pagamento",
            value: paymentFilter,
            defaultValue: "all",
            options: [
              { label: "Todas as formas", value: "all" },
              { label: "PIX", value: "pix" },
              { label: "Crédito", value: "credit_card" },
              { label: "Débito", value: "debit_card" },
              { label: "Dinheiro", value: "cash" },
              { label: "Passe / Pacote", value: "package_credit" },
            ],
            onChange: setPaymentFilter,
          },
        ]}
        filterSlot={
          periodPreset === "custom" ? (
            <div className="flex items-center gap-2 shrink-0">
              <Input
                type="date"
                aria-label="Data inicial"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-36 text-xs focus-visible:ring-2"
              />
              <span className="text-xs text-muted-foreground">até</span>
              <Input
                type="date"
                aria-label="Data final"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-36 text-xs focus-visible:ring-2"
              />
            </div>
          ) : undefined
        }
        secondaryActions={[
          { label: "App Prof.", icon: Users, onClick: () => void navigate({ to: "/profissional" as any }) },
          { label: "Configurar", icon: Settings, onClick: () => setIsSettingsOpen(true) },
          { label: "Agenda", icon: Calendar, onClick: () => void navigate({ to: "/workspace/agenda" }) },
        ]}
        primaryAction={{
          label: "Nova Comanda",
          icon: Plus,
          onClick: () => setIsWalkinOpen(true),
        }}
      />

      {/* KPIs do Período (Superfície única sem containeritis DL-31) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Comandas Abertas</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">{summary.openCount}</span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Fechadas no Período</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-primary">{summary.completedCount}</span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Faturamento Líquido</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
            {formatMoney(summary.totalRevenueCents)}
          </span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Ticket Médio</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
            {formatMoney(summary.averageTicketCents)}
          </span>
        </div>
      </div>

      {isError && (
        <ErrorState
          title="Falha ao carregar comandas"
          description={error instanceof Error ? error.message : "Não foi possível consultar as comandas."}
          onRetry={() => void refetch()}
        />
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Nenhuma comanda encontrada"
          description="Ajuste o período ou os filtros acima para consultar atendimentos anteriores ou abra uma nova comanda."
          actionLabel="Abrir Nova Comanda"
          onAction={() => setIsNewModalOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filtered.map((appt: any) => {
            const title = appt.service_title || appt.booking_services?.title || "Atendimento";
            const proName = appt.booking_resources?.name || "Sem profissional";
            const extrasCount = Array.isArray(appt.extra_items) ? appt.extra_items.length : 0;
            const priceCents = Number(
              appt.final_total_cents ?? appt.price_cents ?? appt.booking_services?.price_cents ?? 0,
            );
            const isOpenComanda = ["pending", "confirmed", "checked_in", "in_service"].includes(appt.status);

            return (
              <div
                key={appt.id}
                className="rounded-xl border border-border/70 bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {appt.comanda_number && (
                        <Badge variant="outline" className="text-2xs font-mono font-bold">
                          {appt.comanda_number}
                        </Badge>
                      )}
                      <h3 className="text-sm font-bold text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </h3>
                      <Badge
                        variant={
                          appt.status === "completed"
                            ? "default"
                            : appt.status === "cancelled" || appt.status === "no_show"
                              ? "destructive"
                              : "secondary"
                        }
                        className="text-2xs"
                      >
                        {appt.status === "in_service"
                          ? "Em Atendimento"
                          : appt.status === "checked_in"
                            ? "Na Recepção"
                            : appt.status === "completed"
                              ? "Fechada"
                              : appt.status === "cancelled"
                                ? "Cancelada"
                                : appt.status === "no_show"
                                  ? "Falta"
                                  : "Agendada"}
                      </Badge>
                      {appt.pass_id && (
                        <Badge variant="outline" className="text-2xs gap-1">
                          <Ticket className="size-3" aria-hidden="true" />
                          Passe
                        </Badge>
                      )}
                      {appt.modality === "at_home" && (
                        <Badge variant="outline" className="text-2xs font-mono">
                          In-Loco
                          {Number(appt.travel_fee_cents || 0) > 0
                            ? ` · +${formatMoney(Number(appt.travel_fee_cents))}`
                            : ""}
                        </Badge>
                      )}
                      {extrasCount > 0 && (
                        <Badge variant="outline" className="text-2xs">
                          +{extrasCount} extra{extrasCount > 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-medium text-foreground truncate">{title}</p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {format(new Date(appt.scheduled_at), "dd/MM HH:mm")}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" aria-hidden="true" />
                        {proName}
                      </span>
                      <span className="font-mono text-2xs">#{String(appt.id).slice(0, 8)}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-base font-bold font-mono tabular-nums text-foreground">
                      {formatMoney(priceCents)}
                    </span>
                    {appt.payment_method && appt.status === "completed" && (
                      <span className="block text-2xs text-muted-foreground uppercase">
                        {appt.payment_method}
                      </span>
                    )}
                    {Number(appt.discount_cents || 0) > 0 && (
                      <span className="block text-2xs text-destructive font-mono">
                        -{formatMoney(Number(appt.discount_cents))}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/40">
                  {!isOpenComanda && appt.status === "completed" && fiscalMode !== "disabled" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={fiscalEmitMutation.isPending}
                      onClick={() =>
                        fiscalEmitMutation.mutate({
                          appointment_id: appt.id,
                          invoice_type: "NFSe",
                        })
                      }
                      className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
                    >
                      <FileText className="size-3.5 text-primary" aria-hidden="true" />
                      <span>Emitir NFS-e</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handlePrintComanda(appt, isOpenComanda)}
                    className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
                  >
                    <Printer className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{isOpenComanda ? "Conferência" : "Reimprimir"}</span>
                  </Button>

                  {isOpenComanda && (
                    <>
                      {["pending", "confirmed"].includes(appt.status) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={quickStatusMutation.isPending}
                          onClick={() => quickStatusMutation.mutate({ id: appt.id, status: "checked_in" })}
                          className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
                        >
                          <UserCheck className="size-3.5 text-primary" aria-hidden="true" />
                          <span>Check-in</span>
                        </Button>
                      )}
                      {appt.status === "checked_in" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={quickStatusMutation.isPending}
                          onClick={() => quickStatusMutation.mutate({ id: appt.id, status: "in_service" })}
                          className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2 focus-visible:ring-2"
                        >
                          <Play className="size-3.5 text-primary" aria-hidden="true" />
                          <span>Iniciar</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setCheckoutAppt(appt)}
                        className="h-11 min-h-11 sm:h-9 px-4 text-xs font-bold gap-2 focus-visible:ring-2"
                      >
                        <Receipt className="size-3.5" aria-hidden="true" />
                        <span>Fechar Comanda</span>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AppointmentCheckoutModal
        isOpen={Boolean(checkoutAppt)}
        onClose={() => setCheckoutAppt(null)}
        appointment={checkoutAppt}
        onSuccess={invalidateAll}
      />

      <ManualAppointmentModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSuccess={invalidateAll}
      />

      <Dialog open={isWalkinOpen} onOpenChange={setIsWalkinOpen}>
        <DialogContent className="sm:max-w-md bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">Abrir Comanda Avulsa</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {numberingMode === "random"
                ? "Numeração aleatória automática sem colisão."
                : numberingMode === "manual"
                  ? "Informe o número da comanda manualmente."
                  : "Numeração sequencial automática."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="walkin-name" className="text-xs font-semibold">Cliente</Label>
              <Input
                id="walkin-name"
                value={walkinName}
                onChange={(e) => setWalkinName(e.target.value)}
                placeholder="Nome do cliente"
                className="h-11 min-h-11 text-sm focus-visible:ring-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="walkin-phone" className="text-xs font-semibold">Telefone (opcional)</Label>
                <Input
                  id="walkin-phone"
                  value={walkinPhone}
                  onChange={(e) => setWalkinPhone(e.target.value)}
                  placeholder="(00) 00000-0000"
                  className="h-11 min-h-11 text-xs focus-visible:ring-2"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="walkin-number" className="text-xs font-semibold">
                  Nº Comanda {numberingMode === "manual" ? "*" : "(opcional)"}
                </Label>
                <Input
                  id="walkin-number"
                  value={walkinNumber}
                  onChange={(e) => setWalkinNumber(e.target.value)}
                  placeholder="Ex: 01"
                  className="h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Serviço inicial</Label>
              <Select value={walkinServiceId} onValueChange={setWalkinServiceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2">
                  <SelectValue placeholder="Primeiro serviço ativo" />
                </SelectTrigger>
                <SelectContent>
                  {servicesList.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.title} — {formatMoney(Number(s.price_cents || 0))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Profissional</Label>
              <Select value={walkinResourceId} onValueChange={setWalkinResourceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2">
                  <SelectValue placeholder="Selecionar depois" />
                </SelectTrigger>
                <SelectContent>
                  {resources.map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsWalkinOpen(false);
                setIsNewModalOpen(true);
              }}
              className="h-11 min-h-11 text-xs font-semibold focus-visible:ring-2"
            >
              Agendar Horário
            </Button>
            <Button
              type="button"
              disabled={!walkinName.trim() || walkinMutation.isPending}
              onClick={() => walkinMutation.mutate()}
              className="h-11 min-h-11 text-xs font-bold focus-visible:ring-2"
            >
              {walkinMutation.isPending ? "Abrindo..." : "Abrir Comanda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PdvSettingsSheet open={isSettingsOpen} onOpenChange={setIsSettingsOpen} />
    </div>
  );
}
