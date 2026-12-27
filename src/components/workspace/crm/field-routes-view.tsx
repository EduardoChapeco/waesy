import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Navigation,
  MapPin,
  CheckCircle2,
  Clock,
  LocateFixed,
  Loader2,
  Map as MapIcon,
  List,
  Plus,
  MessageCircle,
  Globe,
  Phone,
  CalendarClock,
  Ban,
  ArrowUp,
  ArrowDown,
  Trash2,
  ExternalLink,
  Columns2,
  UserPlus,
  Building2,
  MoreHorizontal,
} from "lucide-react";
import { MapLibreCanvas } from "@/components/mobility/maplibre-canvas";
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
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState } from "@/components/state/states";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  listTodaySellerRouteWithStopsFn,
  listAvailableCrmCustomersForPortfolioFn,
  addRouteStopFn,
  updateRouteStopResolutionFn,
  updateRouteStopCoordsFn,
  reorderRouteStopFn,
  removeRouteStopFn,
  importPortfolioDayToRouteFn,
  recordFieldVisitCheckInFn,
  RouteStopDTO,
  RouteAttentionChannel,
} from "@/services/b2b-portfolio-routes.functions";

const WEEKDAYS = [
  { id: 1, short: "Seg" },
  { id: 2, short: "Ter" },
  { id: 3, short: "Qua" },
  { id: 4, short: "Qui" },
  { id: 5, short: "Sex" },
  { id: 6, short: "Sáb" },
] as const;

const RESOLUTION_CHANNELS: Array<{
  id: Exclude<RouteAttentionChannel, "presencial">;
  label: string;
  description: string;
  icon: typeof MessageCircle;
}> = [
  {
    id: "whatsapp",
    label: "Atendido via WhatsApp",
    description: "Negociação ou pedido resolvido por mensagem",
    icon: MessageCircle,
  },
  {
    id: "site",
    label: "Atendido via Site / Link",
    description: "Cliente fechou pelo catálogo ou link online",
    icon: Globe,
  },
  {
    id: "telefone",
    label: "Atendido por Telefone",
    description: "Contato realizado via ligação",
    icon: Phone,
  },
  {
    id: "reagendado",
    label: "Reagendar Visita",
    description: "Transferir para outra data ou turno",
    icon: CalendarClock,
  },
  {
    id: "nao_visitado",
    label: "Não Visitado (Justificar)",
    description: "Estabelecimento fechado, ausência ou imprevisto",
    icon: Ban,
  },
];

type StopFilter = "all" | "pending" | "presencial" | "remote";

function getChannelBadge(stop: RouteStopDTO) {
  if (stop.status === "pending" || stop.status === "in_transit") {
    return { label: "Pendente", variant: "secondary" as const };
  }
  switch (stop.attentionChannel) {
    case "presencial":
      return { label: "Visita Presencial", variant: "default" as const };
    case "whatsapp":
      return { label: "WhatsApp", variant: "outline" as const };
    case "site":
      return { label: "Site / Link", variant: "outline" as const };
    case "telefone":
      return { label: "Telefone", variant: "outline" as const };
    case "reagendado":
      return { label: "Reagendada", variant: "secondary" as const };
    case "nao_visitado":
      return { label: "Não Visitada", variant: "destructive" as const };
  }
}

function FieldRoutesSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-3 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-10" />
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-4 flex items-center gap-4">
            <Skeleton className="size-11 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-64" />
            </div>
            <Skeleton className="h-11 w-32 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface FieldRoutesViewProps {
  onOpenCustomer?: (customer: { id: string; name: string }) => void;
}

export function FieldRoutesView({ onOpenCustomer }: FieldRoutesViewProps = {}) {
  const queryClient = useQueryClient();
  const todayWeekday = new Date().getDay() === 0 ? 7 : new Date().getDay();

  const [selectedWeekday, setSelectedWeekday] = useState<number>(() =>
    todayWeekday >= 1 && todayWeekday <= 6 ? todayWeekday : 1
  );
  const [viewMode, setViewMode] = useState<"lista" | "mapa" | "split">("split");
  const [statusFilter, setStatusFilter] = useState<StopFilter>("all");
  const [selectedMarkerStopId, setSelectedMarkerStopId] = useState<string | null>(null);

  // Check-in GPS
  const [selectedStopForCheckIn, setSelectedStopForCheckIn] = useState<RouteStopDTO | null>(null);
  const [checkInNotes, setCheckInNotes] = useState("");
  const [isLocating, setIsLocating] = useState(false);

  // Adicionar Parada (CRM ou Externo)
  const [addStopOpen, setAddStopOpen] = useState(false);
  const [targetType, setTargetType] = useState<"crm" | "external">("crm");
  const [crmSearch, setCrmSearch] = useState("");
  const [selectedCrmId, setSelectedCrmId] = useState<string>("");
  const [externalName, setExternalName] = useState("");
  const [externalPhone, setExternalPhone] = useState("");
  const [stopAddress, setStopAddress] = useState("");
  const [stopPlannedTime, setStopPlannedTime] = useState("");
  const [stopLat, setStopLat] = useState<number | null>(null);
  const [stopLng, setStopLng] = useState<number | null>(null);
  const [isCapturingPin, setIsCapturingPin] = useState(false);

  // Atendimento Remoto / Justificativa
  const [resolveTarget, setResolveTarget] = useState<RouteStopDTO | null>(null);
  const [resolveChannel, setResolveChannel] =
    useState<Exclude<RouteAttentionChannel, "presencial">>("whatsapp");
  const [skipReason, setSkipReason] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["today-seller-route-stops", selectedWeekday],
    queryFn: () =>
      listTodaySellerRouteWithStopsFn({
        data: { targetWeekday: selectedWeekday },
      }),
  });

  const { data: availableCustomers = [], isLoading: isLoadingCrm } = useQuery({
    queryKey: ["available-crm-customers-route", crmSearch],
    queryFn: () =>
      listAvailableCrmCustomersForPortfolioFn({
        data: { query: crmSearch.trim() || undefined },
      }),
    enabled: addStopOpen && targetType === "crm",
  });

  const route = data?.route;
  const stops = data?.stops || [];

  const invalidateRoutesAndPortfolio = () => {
    void queryClient.invalidateQueries({ queryKey: ["today-seller-route-stops"] });
    void queryClient.invalidateQueries({ queryKey: ["seller-rotary-queue"] });
  };

  const addStopMutation = useMutation({
    mutationFn: () =>
      addRouteStopFn({
        data: {
          weekday: selectedWeekday,
          ...(targetType === "crm"
            ? { crmCustomerId: selectedCrmId }
            : {
                externalName: externalName.trim(),
                externalPhone: externalPhone.trim() || null,
              }),
          address: stopAddress.trim() || null,
          plannedTime: stopPlannedTime.trim() || null,
          lat: stopLat,
          lng: stopLng,
        },
      }),
    onSuccess: () => {
      toast.success("Parada adicionada à rota.");
      setAddStopOpen(false);
      setSelectedCrmId("");
      setExternalName("");
      setExternalPhone("");
      setStopAddress("");
      setStopPlannedTime("");
      setStopLat(null);
      setStopLng(null);
      invalidateRoutesAndPortfolio();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível adicionar a parada.");
    },
  });

  const resolveMutation = useMutation({
    mutationFn: () =>
      updateRouteStopResolutionFn({
        data: {
          stopId: resolveTarget!.stopId,
          attentionChannel: resolveChannel,
          skipReason: skipReason.trim() || null,
          resolutionNotes: resolutionNotes.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.propagatedToPortfolio
          ? "Atendimento registrado e propagado para a carteira Dia a Dia."
          : "Justificativa registrada na rota."
      );
      setResolveTarget(null);
      setSkipReason("");
      setResolutionNotes("");
      invalidateRoutesAndPortfolio();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao atualizar parada.");
    },
  });

  const importPortfolioMutation = useMutation({
    mutationFn: () => importPortfolioDayToRouteFn({ data: { weekday: selectedWeekday } }),
    onSuccess: (res) => {
      if (res.importedCount === 0) {
        toast.info("Nenhum cliente pendente no Dia a Dia para importar neste dia.");
      } else {
        toast.success(`${res.importedCount} cliente(s) importado(s) do Dia a Dia.`);
        invalidateRoutesAndPortfolio();
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao importar carteira Dia a Dia.");
    },
  });

  const handleCaptureCurrentGpsForNewStop = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocalização não suportada neste navegador.");
      return;
    }
    setIsCapturingPin(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStopLat(Number(pos.coords.latitude.toFixed(6)));
        setStopLng(Number(pos.coords.longitude.toFixed(6)));
        setIsCapturingPin(false);
        toast.success("Coordenadas GPS capturadas.");
      },
      (err) => {
        setIsCapturingPin(false);
        toast.error(`Erro ao capturar GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleSaveCurrentGpsToStop = (stop: RouteStopDTO) => {
    if (!navigator.geolocation) {
      toast.error("Geolocalização não suportada neste navegador.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await updateRouteStopCoordsFn({
            data: {
              stopId: stop.stopId,
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
            },
          });
          toast.success(`Ponto GPS salvo para ${stop.customerName}.`);
          invalidateRoutesAndPortfolio();
        } catch (err: any) {
          toast.error(err?.message || "Falha ao salvar coordenadas.");
        }
      },
      (err) => toast.error(`Falha ao obter GPS: ${err.message}`),
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handlePerformCheckIn = () => {
    if (!selectedStopForCheckIn) return;
    if (!navigator.geolocation) {
      toast.error("Geolocalização não suportada neste navegador.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await recordFieldVisitCheckInFn({
            data: {
              customerId: selectedStopForCheckIn.customerId ?? null,
              crmCustomerId: selectedStopForCheckIn.crmCustomerId ?? null,
              externalName: selectedStopForCheckIn.isExternal
                ? selectedStopForCheckIn.customerName
                : null,
              routeStopId: selectedStopForCheckIn.stopId,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
              customerExpectedLat: selectedStopForCheckIn.lat ?? null,
              customerExpectedLng: selectedStopForCheckIn.lng ?? null,
              notes: checkInNotes.trim() || undefined,
            },
          });

          if (res.geofenceStatus === "within_geofence") {
            toast.success("Check-in GPS confirmado dentro do raio (200m).");
          } else if (res.geofenceStatus === "outside_geofence") {
            toast.warning(
              `Check-in registrado (${res.distanceToCustomerMeters}m do ponto esperado).`
            );
          } else {
            toast.success("Check-in GPS registrado com sucesso.");
          }

          setSelectedStopForCheckIn(null);
          setCheckInNotes("");
          invalidateRoutesAndPortfolio();
        } catch (err: any) {
          toast.error(err?.message || "Erro ao registrar check-in.");
        } finally {
          setIsLocating(false);
        }
      },
      (err) => {
        setIsLocating(false);
        toast.error(`Falha ao obter coordenadas GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleReorder = async (stopId: string, direction: "up" | "down") => {
    try {
      await reorderRouteStopFn({ data: { stopId, direction } });
      invalidateRoutesAndPortfolio();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível reordenar.");
    }
  };

  const handleRemoveStop = async (stopId: string) => {
    try {
      await removeRouteStopFn({ data: { stopId } });
      toast.success("Parada removida da rota.");
      invalidateRoutesAndPortfolio();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível remover a parada.");
    }
  };

  const pendingCount = stops.filter((s) => s.status === "pending" || s.status === "in_transit").length;
  const presencialCount = stops.filter(
    (s) => s.status === "completed" && s.attentionChannel === "presencial"
  ).length;
  const remoteOrSkippedCount = stops.filter(
    (s) => s.status === "skipped" || (s.status === "completed" && s.attentionChannel !== "presencial")
  ).length;

  const filteredStops = useMemo(() => {
    if (statusFilter === "pending") {
      return stops.filter((s) => s.status === "pending" || s.status === "in_transit");
    }
    if (statusFilter === "presencial") {
      return stops.filter((s) => s.status === "completed" && s.attentionChannel === "presencial");
    }
    if (statusFilter === "remote") {
      return stops.filter(
        (s) => s.status === "skipped" || (s.status === "completed" && s.attentionChannel !== "presencial")
      );
    }
    return stops;
  }, [stops, statusFilter]);

  const mapMarkers = useMemo(
    () =>
      stops
        .filter((s) => s.lat !== null && s.lat !== undefined && s.lng !== null && s.lng !== undefined)
        .map((s) => ({
          id: s.stopId,
          lat: s.lat!,
          lng: s.lng!,
          title: `#${s.stopOrder} ${s.customerName}`,
          category: getChannelBadge(s).label,
        })),
    [stops]
  );

  if (isError) {
    return (
      <ErrorState
        title="Falha ao carregar rota"
        description="Não foi possível consultar as paradas desta rota."
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* ── 1. Barra Unificada: Dias da Semana + Modo + Ações (zero título duplicado) ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="waesy-tab-strip flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
          {WEEKDAYS.map((wd) => {
            const isSelected = selectedWeekday === wd.id;
            const isToday = todayWeekday === wd.id;
            return (
              <button
                key={wd.id}
                type="button"
                onClick={() => setSelectedWeekday(wd.id)}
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
                  />
                ) : null}
              </button>
            );
          })}
          <Badge variant="outline" className="text-xs font-medium tabular-nums shrink-0 h-8 px-2">
            {stops.length} {stops.length === 1 ? "parada" : "paradas"}
          </Badge>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div className="hidden sm:flex items-center rounded-lg border border-border/60 bg-muted/40 p-1">
            {(
              [
                { id: "split", label: "Dividido", icon: Columns2 },
                { id: "lista", label: "Lista", icon: List },
                { id: "mapa", label: "Mapa", icon: MapIcon },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={cn(
                    "h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-md text-xs font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    viewMode === mode.id
                      ? "bg-card text-foreground border border-border/70"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="size-4" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={importPortfolioMutation.isPending}
            onClick={() => importPortfolioMutation.mutate()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {importPortfolioMutation.isPending ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Navigation className="size-4" />
            )}
            <span>Importar Dia a Dia</span>
          </Button>

          <Button
            type="button"
            variant="default"
            onClick={() => setAddStopOpen(true)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Parada</span>
          </Button>
        </div>
      </div>

      {isLoading ? (
        <FieldRoutesSkeleton />
      ) : (
        <>
          {/* ── 3. Indicadores Clicáveis de Progresso ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                { id: "all" as StopFilter, label: "Total na Rota", count: stops.length },
                { id: "pending" as StopFilter, label: "Pendentes", count: pendingCount },
                { id: "presencial" as StopFilter, label: "Presenciais", count: presencialCount },
                { id: "remote" as StopFilter, label: "Remoto / Justif.", count: remoteOrSkippedCount },
              ] as const
            ).map((tile) => {
              const isActive = statusFilter === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => setStatusFilter(isActive && tile.id !== "all" ? "all" : tile.id)}
                  className={cn(
                    "min-h-11 rounded-xl border bg-card p-3 text-left transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive ? "border-primary ring-2 ring-primary/20" : "border-border/60 hover:bg-muted/40"
                  )}
                >
                  <span className="text-xs font-medium text-muted-foreground block">
                    {tile.label}
                  </span>
                  <span className="text-xl font-bold font-mono tabular-nums text-foreground mt-1 block">
                    {tile.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* ── 4. Conteúdo Principal: Lista e/ou Mapa Tático ── */}
          {stops.length === 0 ? (
            <EmptyState
              icon={Navigation}
              title="Nenhuma parada planejada"
              description="Adicione clientes do CRM ou reuniões externas para montar a rota deste dia."
              action={
                <Button type="button" onClick={() => setAddStopOpen(true)} className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold">
                  Adicionar Parada
                </Button>
              }
            />
          ) : (
            <div
              className={cn(
                "gap-4",
                viewMode === "split" ? "grid grid-cols-1 lg:grid-cols-2 items-start" : "space-y-4"
              )}
            >
              {/* Lista de Paradas */}
              {viewMode !== "mapa" ? (
                <div className="space-y-3">
                  {filteredStops.length === 0 ? (
                    <EmptyState
                      icon={MapPin}
                      title="Nenhuma parada neste filtro"
                      description="Selecione outro indicador acima para ver as demais paradas."
                      action={
                        <Button type="button" variant="outline" onClick={() => setStatusFilter("all")} className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold">
                          Ver todas
                        </Button>
                      }
                    />
                  ) : (
                    filteredStops.map((stop, idx) => {
                      const isDone = stop.status === "completed";
                      const isSkipped = stop.status === "skipped";
                      const badge = getChannelBadge(stop);
                      const phoneDigits = stop.customerPhone ? stop.customerPhone.replace(/\D/g, "") : "";
                      const mapsUrl =
                        stop.lat !== null && stop.lng !== null && stop.lat !== undefined && stop.lng !== undefined
                          ? `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`
                          : stop.customerAddress
                          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.customerAddress)}`
                          : null;

                      return (
                        <div
                          key={stop.stopId}
                          className={cn(
                            "rounded-xl border bg-card p-4 space-y-3 transition-colors motion-reduce:transition-none",
                            selectedMarkerStopId === stop.stopId
                              ? "border-primary ring-2 ring-primary/20"
                              : "border-border/60"
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                className={cn(
                                  "flex size-11 min-h-11 min-w-11 items-center justify-center rounded-xl font-mono text-sm font-bold shrink-0 border",
                                  isDone
                                    ? "bg-success/10 text-success border-success/30"
                                    : isSkipped
                                    ? "bg-muted text-muted-foreground border-border"
                                    : "bg-primary/10 text-primary border-primary/20"
                                )}
                              >
                                #{stop.stopOrder}
                              </span>

                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  {onOpenCustomer && (stop.crmCustomerId || stop.customerId) ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenCustomer({
                                          id: (stop.crmCustomerId || stop.customerId)!,
                                          name: stop.customerName,
                                        })
                                      }
                                      className="text-sm font-semibold text-foreground hover:text-primary text-left break-words whitespace-normal leading-tight cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                                    >
                                      {stop.customerName}
                                    </button>
                                  ) : (
                                    <h3 className="text-sm font-semibold text-foreground break-words whitespace-normal leading-tight">
                                      {stop.customerName}
                                    </h3>
                                  )}
                                  <Badge variant={badge.variant} className="text-xs">
                                    {badge.label}
                                  </Badge>
                                  {stop.isExternal ? (
                                    <Badge variant="outline" className="text-xs">
                                      Externo
                                    </Badge>
                                  ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                  <span className="flex items-center gap-1">
                                    <Clock className="size-3.5 shrink-0" />
                                    {stop.plannedTime || "Horário livre"}
                                  </span>
                                  {stop.customerAddress ? (
                                    <span className="flex items-center gap-1 break-words whitespace-normal">
                                      <MapPin className="size-3.5 shrink-0" />
                                      {stop.customerAddress}
                                    </span>
                                  ) : null}
                                  {stop.lat !== null && stop.lng !== null && stop.lat !== undefined ? (
                                    <span className="text-xs text-success font-medium">
                                      GPS mapeado
                                    </span>
                                  ) : null}
                                </div>

                                {stop.skipReason || stop.resolutionNotes ? (
                                  <p className="text-xs text-muted-foreground pt-1">
                                    {[stop.skipReason, stop.resolutionNotes].filter(Boolean).join(" — ")}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            {/* Menu de Reordenação e Coordenadas */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Opções da parada ${stop.customerName}`}
                                  className="h-11 w-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  disabled={idx === 0}
                                  onClick={() => void handleReorder(stop.stopId, "up")}
                                >
                                  <ArrowUp className="size-4 mr-2" />
                                  Mover para cima
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  disabled={idx === filteredStops.length - 1}
                                  onClick={() => void handleReorder(stop.stopId, "down")}
                                >
                                  <ArrowDown className="size-4 mr-2" />
                                  Mover para baixo
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleSaveCurrentGpsToStop(stop)}>
                                  <LocateFixed className="size-4 mr-2" />
                                  Salvar meu GPS aqui
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => void handleRemoveStop(stop.stopId)}
                                  className="text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="size-4 mr-2" />
                                  Remover parada
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          {/* Ações Táteis da Parada */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40">
                            {!isDone ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setSelectedStopForCheckIn(stop)}
                                className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <LocateFixed className="size-4" />
                                <span>Check-in GPS</span>
                              </Button>
                            ) : null}

                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setResolveTarget(stop);
                                setResolveChannel(
                                  stop.attentionChannel !== "presencial"
                                    ? stop.attentionChannel
                                    : "whatsapp"
                                );
                                setSkipReason(stop.skipReason || "");
                                setResolutionNotes(stop.resolutionNotes || "");
                              }}
                              className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <MessageCircle className="size-4" />
                              <span>Remoto / Justificar</span>
                            </Button>

                            {phoneDigits ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  trackAndOpenWhatsApp(
                                    phoneDigits,
                                    `Olá ${stop.customerName}! Tudo bem? Estou organizando meu roteiro de atendimento de hoje.`
                                  )
                                }
                                className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Phone className="size-4" />
                                <span>WhatsApp</span>
                              </Button>
                            ) : null}

                            {mapsUrl ? (
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-2 h-11 min-h-11 px-3 rounded-md border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <ExternalLink className="size-4" />
                                <span>Maps</span>
                              </a>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : null}

              {/* Mapa Tático */}
              {viewMode !== "lista" ? (
                <div className="space-y-2">
                  <div className="h-96 lg:h-116 w-full rounded-xl overflow-hidden border border-border/60 bg-muted/20">
                    {mapMarkers.length > 0 ? (
                      <MapLibreCanvas
                        markers={mapMarkers}
                        selectedMarkerId={selectedMarkerStopId}
                        onMarkerClick={(m) => setSelectedMarkerStopId(m.id)}
                        zoom={13}
                        className="h-full w-full"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                        <MapPin className="size-8 text-muted-foreground" />
                        <p className="text-sm font-medium text-foreground">
                          Nenhuma parada com coordenadas GPS
                        </p>
                        <p className="text-xs text-muted-foreground max-w-xs">
                          Adicione coordenadas ao cadastrar a parada ou use "Salvar meu GPS aqui" no menu da parada.
                        </p>
                      </div>
                    )}
                  </div>
                  {mapMarkers.length > 0 && mapMarkers.length < stops.length ? (
                    <p className="text-xs text-muted-foreground">
                      Exibindo {mapMarkers.length} de {stops.length} paradas com coordenadas mapeadas.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}

      {/* ── Dialog: Adicionar Parada (Cliente CRM ou Externo) ── */}
      <Dialog open={addStopOpen} onOpenChange={setAddStopOpen}>
        <DialogContent className="sm:max-w-lg max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Adicionar Parada</DialogTitle>
            <DialogDescription>
              Selecione um cliente do CRM ou cadastre uma visita/reunião externa.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTargetType("crm")}
                className={cn(
                  "h-11 min-h-11 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  targetType === "crm"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground border-border hover:bg-muted/50"
                )}
              >
                <Building2 className="size-4" />
                <span>Cliente CRM</span>
              </button>
              <button
                type="button"
                onClick={() => setTargetType("external")}
                className={cn(
                  "h-11 min-h-11 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  targetType === "external"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground border-border hover:bg-muted/50"
                )}
              >
                <UserPlus className="size-4" />
                <span>Cliente Externo</span>
              </button>
            </div>

            {targetType === "crm" ? (
              <div className="space-y-2">
                <Input
                  value={crmSearch}
                  onChange={(e) => setCrmSearch(e.target.value)}
                  placeholder="Buscar cliente no CRM..."
                  className="h-11 min-h-11 text-sm"
                />
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border divide-y divide-border/40">
                  {isLoadingCrm ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      Carregando clientes...
                    </div>
                  ) : availableCustomers.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      Nenhum cliente encontrado.
                    </div>
                  ) : (
                    availableCustomers.map((c: any) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCrmId(c.id)}
                        className={cn(
                          "w-full min-h-11 px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selectedCrmId === c.id ? "bg-primary/10" : "hover:bg-muted/50"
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
                        {selectedCrmId === c.id ? (
                          <CheckCircle2 className="size-4 text-primary shrink-0" />
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Nome / Empresa</label>
                  <Input
                    value={externalName}
                    onChange={(e) => setExternalName(e.target.value)}
                    placeholder="Ex: Hotel Centro / João Silva"
                    className="h-11 min-h-11 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Telefone / WhatsApp</label>
                  <Input
                    value={externalPhone}
                    onChange={(e) => setExternalPhone(e.target.value)}
                    placeholder="(49) 99999-0000"
                    className="h-11 min-h-11 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-medium text-foreground">Endereço / Ponto</label>
                <Input
                  value={stopAddress}
                  onChange={(e) => setStopAddress(e.target.value)}
                  placeholder="Rua, número, bairro ou referência..."
                  className="h-11 min-h-11 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Horário</label>
                <Input
                  type="time"
                  value={stopPlannedTime}
                  onChange={(e) => setStopPlannedTime(e.target.value)}
                  className="h-11 min-h-11 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Localização no Mapa (clique para marcar)
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isCapturingPin}
                  onClick={handleCaptureCurrentGpsForNewStop}
                  className="h-11 min-h-11 px-3 text-xs gap-2 cursor-pointer"
                >
                  {isCapturingPin ? (
                    <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <LocateFixed className="size-3.5" />
                  )}
                  <span>Usar meu GPS</span>
                </Button>
              </div>
              <div className="h-44 w-full rounded-xl overflow-hidden border border-border">
                <MapLibreCanvas
                  markers={
                    stopLat !== null && stopLng !== null
                      ? [{ id: "new-stop-pin", lat: stopLat, lng: stopLng, title: "Local da Parada" }]
                      : []
                  }
                  onMapClick={(lat, lng) => {
                    setStopLat(Number(lat.toFixed(6)));
                    setStopLng(Number(lng.toFixed(6)));
                  }}
                  zoom={13}
                  className="h-full w-full"
                />
              </div>
              {stopLat !== null && stopLng !== null ? (
                <p className="text-xs font-mono text-muted-foreground">
                  Pin: {stopLat}, {stopLng}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddStopOpen(false)}
              className="h-11 min-h-11 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={
                addStopMutation.isPending ||
                (targetType === "crm" ? !selectedCrmId : externalName.trim().length < 2)
              }
              onClick={() => addStopMutation.mutate()}
              className="h-11 min-h-11 gap-2 cursor-pointer"
            >
              {addStopMutation.isPending ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : null}
              <span>Adicionar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Atendimento Remoto / Justificar Não-Visita ── */}
      <Dialog open={Boolean(resolveTarget)} onOpenChange={(o) => !o && setResolveTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Atendimento ou Justificativa</DialogTitle>
            <DialogDescription>{resolveTarget?.customerName}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-2">
              {RESOLUTION_CHANNELS.map((ch) => {
                const Icon = ch.icon;
                const active = resolveChannel === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setResolveChannel(ch.id)}
                    className={cn(
                      "w-full min-h-11 p-3 rounded-xl border text-left flex items-center gap-3 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{ch.label}</p>
                      <p className="text-xs text-muted-foreground">{ch.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {resolveChannel === "nao_visitado" || resolveChannel === "reagendado" ? (
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Motivo</label>
                <Input
                  value={skipReason}
                  onChange={(e) => setSkipReason(e.target.value)}
                  placeholder="Ex: Responsável ausente, reagendado para quinta..."
                  className="h-11 min-h-11 text-sm"
                />
              </div>
            ) : null}

            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">Observações (propaga para o CRM)</label>
              <Textarea
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Resumo do atendimento ou próximo passo..."
                rows={2}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setResolveTarget(null)}
              className="h-11 min-h-11 cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={resolveMutation.isPending}
              onClick={() => resolveMutation.mutate()}
              className="h-11 min-h-11 gap-2 cursor-pointer"
            >
              {resolveMutation.isPending ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : null}
              <span>Salvar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Diálogo de Check-in Presencial GPS ── */}
      <Dialog
        open={Boolean(selectedStopForCheckIn)}
        onOpenChange={(open) => !open && setSelectedStopForCheckIn(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar Visita Presencial</DialogTitle>
            <DialogDescription>
              O sistema registrará suas coordenadas GPS e propagará o atendimento para o CRM.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-1">
              <span className="font-semibold text-foreground block">
                {selectedStopForCheckIn?.customerName}
              </span>
              <span className="text-muted-foreground">
                Parada #{selectedStopForCheckIn?.stopOrder}
                {selectedStopForCheckIn?.customerAddress
                  ? ` · ${selectedStopForCheckIn.customerAddress}`
                  : ""}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">
                Observações da Visita
              </label>
              <Textarea
                value={checkInNotes}
                onChange={(e) => setCheckInNotes(e.target.value)}
                placeholder="Ex: Reunião concluída, proposta enviada..."
                rows={3}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isLocating}
                onClick={() => setSelectedStopForCheckIn(null)}
                className="h-11 min-h-11 cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={isLocating}
                onClick={handlePerformCheckIn}
                className="h-11 min-h-11 gap-2 cursor-pointer"
              >
                {isLocating ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Validando GPS...</span>
                  </>
                ) : (
                  <>
                    <LocateFixed className="size-4" />
                    <span>Confirmar Check-in</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
