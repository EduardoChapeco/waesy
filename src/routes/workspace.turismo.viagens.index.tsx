import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plane, FileText, Plus, Calendar, Users, Compass, ArrowUpRight, CheckCircle2, Clock, Luggage, Building2, Check, AlertTriangle, Table2, LayoutGrid, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { NewTripSheet } from "@/components/tourism/trips/new-trip-sheet";
import { OperatorVoucherImportSheet } from "@/components/tourism/vouchers/operator-voucher-import-sheet";
import { listStoreTrips, getOrGenerateTripPortalLinkFn, type TourismTripDTO } from "@/services/travel-lifecycle.functions";
import { toast } from "sonner";
import { listCustomerSuccessOnboardingSheet, type CustomerSuccessSheetRowDTO } from "@/services/support-tickets.functions";
import { CustomerSuccessOnboardingSheet } from "@/components/support/CustomerSuccessOnboardingSheet";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { formatMoney } from "@/lib/money";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import {
  filterTourismTrips,
  getTripStatusMeta,
  hasActiveListFilters,
  normalizeTripStatus,
} from "@/lib/tourism/trip-list-helpers";

export const Route = createFileRoute("/workspace/turismo/viagens/")({
  head: () => ({
    meta: [{ title: "Viagens Confirmadas | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
      const [trips, store] = await Promise.all([
        listStoreTrips({ data: { status: "all" } }),
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
      ]);
      return { trips: trips || [], store, loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.turismo.viagens.index] Unhandled error:", err);
      return {
        trips: [] as TourismTripDTO[],
        store: null,
        loadError: err?.message || "Não foi possível carregar as viagens confirmadas.",
      };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Viagens Confirmadas"
      toolDescription="A carteira de viagens confirmadas e pós-venda é exclusiva para agências de turismo."
    >
      <WorkspaceTripsListPage />
    </NicheOperationalGuard>
  ),
});

type TripStatus = "all" | "confirmed" | "in_progress" | "completed" | "cancelled";

export default function WorkspaceTripsListPage() {
  const { trips: initialTrips, store, loadError } = ((Route.useLoaderData?.() as any) || {});
  const storeId = store?.id || "";
  const navigate = useNavigate();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [activeStatus, setActiveStatus] = useState<TripStatus>("all");
  const [viewLayout, setViewLayout] = useState<"cards" | "cs_sheet">("cards");
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isNewTripOpen, setIsNewTripOpen] = useState(false);
  const [isImportVoucherOpen, setIsImportVoucherOpen] = useState(false);

  const safeInitialTrips = Array.isArray(initialTrips) ? initialTrips : [];

  const {
    data: csSheetRows = [],
    refetch: refetchCsSheet,
    isLoading: isLoadingCsSheet,
  } = useQuery({
    queryKey: ["workspace-tourism-cs-sheet", storeId],
    queryFn: () => listCustomerSuccessOnboardingSheet({ data: { store_id: storeId, niche_filter: "trip" } }),
    enabled: Boolean(storeId),
  });

  const hasActiveFilters = hasActiveListFilters(activeStatus, searchQuery);

  const {
    data: rawTrips = [],
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ["workspace-tourism-trips", storeId, activeStatus, searchQuery],
    queryFn: () =>
      listStoreTrips({
        data: {
          status: activeStatus !== "all" ? activeStatus : undefined,
          query: searchQuery || undefined,
        },
      }),
    initialData: !hasActiveFilters ? safeInitialTrips : undefined,
  });

  const rawTripsList = Array.isArray(rawTrips) ? rawTrips : [];
  const trips = useMemo(
    () =>
      filterTourismTrips(rawTripsList, {
        status: activeStatus,
        query: searchQuery,
      }),
    [rawTripsList, activeStatus, searchQuery],
  );
  const metricsSourceTrips = useMemo(
    () => (hasActiveFilters && safeInitialTrips.length > 0 ? safeInitialTrips : rawTripsList),
    [hasActiveFilters, safeInitialTrips, rawTripsList],
  );

  const mergedCsSheetRows = useMemo<CustomerSuccessSheetRowDTO[]>(() => {
    const baseRowsRaw = Array.isArray(csSheetRows) ? csSheetRows : [];
    const baseRows = hasActiveFilters
      ? baseRowsRaw.filter((r) => {
          const targetStatus = normalizeTripStatus(activeStatus);
          if (targetStatus && targetStatus !== "all" && normalizeTripStatus(r.status) !== targetStatus) {
            return false;
          }
          const q = searchQuery.trim().toLowerCase();
          if (q) {
            const haystack = [
              r.entity_code,
              r.title,
              r.subtitle,
              r.customer_name,
              r.operator_name,
              r.pnr_locator,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        })
      : baseRowsRaw;
    const existingTripIds = new Set(
      baseRows
        .map((r) => r.trip_id || (r.entity_type === "trip" ? r.entity_id : null))
        .filter((v): v is string => Boolean(v))
    );

    const missingTripRows: CustomerSuccessSheetRowDTO[] = trips
      .filter((tr) => tr.status !== "cancelled" && !existingTripIds.has(tr.id))
      .map((tr) => {
        const fin = (tr.financial_details || {}) as Record<string, any>;
        const rawSteps = (fin.cs_onboarding_steps || {}) as Record<string, any>;
        const steps = {
          docs_received: Boolean(rawSteps.docs_received ?? false),
          contract_signed: Boolean(rawSteps.contract_signed ?? false),
          payment_verified: Boolean(rawSteps.payment_verified ?? false),
          issuance_completed: Boolean(
            rawSteps.issuance_completed ??
              (tr.status === "confirmed" || tr.status === "in_progress" || tr.status === "completed")
          ),
          vouchers_sent: Boolean(rawSteps.vouchers_sent ?? false),
          onboarding_ready: Boolean(rawSteps.onboarding_ready ?? false),
          cs_completed: Boolean(rawSteps.cs_completed ?? tr.status === "completed"),
        };
        const completedCount = Object.values(steps).filter(Boolean).length;
        const progressPercent = Math.round((completedCount / 7) * 100);
        const custSeed = String(tr.customer_id || tr.client_whatsapp || tr.client_name || tr.id)
          .replace(/[^a-zA-Z0-9]/g, "")
          .toUpperCase();
        const custTrace = `#CLI-${custSeed.slice(-4) || "0000"}`;
        const entTrace = tr.trip_number
          ? `#${String(tr.trip_number).toUpperCase()}`
          : `#TRP-${tr.id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(-4) || "0000"}`;
        const primaryPnr = fin.pnr_locator || null;

        return {
          id: `trip-${tr.id}`,
          entity_type: "trip",
          entity_id: tr.id,
          entity_code: tr.trip_number || `TRP-${tr.id.slice(0, 4).toUpperCase()}`,
          entity_trace_hash: entTrace,
          title: tr.destination_city || tr.title || "Roteiro de Viagem",
          subtitle: [tr.operator_name, primaryPnr ? `PNR ${primaryPnr}` : null].filter(Boolean).join(" · ") || "Pacote Turístico",
          service_date: tr.travel_start_date || tr.created_at,
          total_cents: Number(tr.total_cents || 0),
          status: tr.status,
          customer_id: tr.customer_id || null,
          customer_name: tr.client_name || "Passageiro",
          customer_phone: tr.client_whatsapp || null,
          customer_avatar_url: null,
          customer_trace_hash: custTrace,
          thread_id: null,
          trip_id: tr.id,
          pnr_locator: primaryPnr,
          operator_package_id: fin.operator_package_id || null,
          operator_name: tr.operator_name || null,
          steps,
          completed_steps_count: completedCount,
          progress_percent: progressPercent,
          linked_tasks_count: 0,
          open_tickets_count: 0,
        };
      });

    return [...missingTripRows, ...baseRows];
  }, [csSheetRows, trips, hasActiveFilters, activeStatus, searchQuery]);

  // Métricas calculadas sobre a carteira carregada (não zeradas por troca de aba)
  const metrics = useMemo(() => {
    const total = metricsSourceTrips.length;
    const confirmed = metricsSourceTrips.filter((t: TourismTripDTO) => normalizeTripStatus(t.status) === "confirmed").length;
    const inProgress = metricsSourceTrips.filter((t: TourismTripDTO) => normalizeTripStatus(t.status) === "in_progress").length;
    const completed = metricsSourceTrips.filter((t: TourismTripDTO) => normalizeTripStatus(t.status) === "completed").length;
    const cancelled = metricsSourceTrips.filter((t: TourismTripDTO) => normalizeTripStatus(t.status) === "cancelled").length;
    const totalRevenueCents = metricsSourceTrips
      .filter((t: TourismTripDTO) => normalizeTripStatus(t.status) !== "cancelled")
      .reduce((acc: number, t: TourismTripDTO) => acc + (t.total_cents || 0), 0);

    return { total, confirmed, inProgress, completed, cancelled, totalRevenueCents };
  }, [metricsSourceTrips]);

  const metricsItems: MetricCardItem[] = [
    {
      label: "Total de Viagens",
      value: `${metrics.total} roteiros`,
      description: "Roteiros e reservas cadastrados",
    },
    {
      label: "Confirmadas",
      value: `${metrics.confirmed} viagens`,
      description: "Vouchers & PNRs emitidos",
    },
    {
      label: "Em Andamento",
      value: `${metrics.inProgress} ativas`,
      description: "Em execução / pré-embarque",
    },
    {
      label: "Faturamento Total",
      value: formatMoney(metrics.totalRevenueCents),
      description: "Volume financeiro bruto",
    },
  ];

  const TABS = [
    { id: "all", label: "Todas as Viagens", icon: Compass, count: metrics.total },
    { id: "confirmed", label: "Confirmadas", icon: CheckCircle2, count: metrics.confirmed },
    { id: "in_progress", label: "Em Andamento", icon: Clock, count: metrics.inProgress },
    { id: "completed", label: "Concluídas", icon: Check, count: metrics.completed },
    { id: "cancelled", label: "Canceladas", icon: AlertTriangle, count: metrics.cancelled },
  ];

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar viagens confirmadas"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── 1. TOOLBAR CANÔNICA PADRÃO Waesy ── */}
      <WorkspaceCanonicalToolbar
        tabs={TABS}
        activeTab={activeStatus}
        onTabChange={(id) => setActiveStatus(id as TripStatus)}
        viewModes={[
          { id: "cs_sheet", label: "Lista", icon: Table2 },
          { id: "cards", label: "Cards", icon: LayoutGrid },
        ]}
        activeViewMode={viewLayout}
        onViewModeChange={(mode) => {
          const next = mode === "cs_sheet" ? "cs_sheet" : "cards";
          setViewLayout(next);
          if (next === "cs_sheet" && storeId) {
            refetchCsSheet();
          }
        }}
        searchPlaceholder="Buscar por número da viagem, destino ou passageiro..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenDashboard={() => setIsDashboardOpen(true)}
        dashboardLabel="Métricas"
        primaryAction={{
          label: "Nova Reserva",
          icon: Plus,
          onClick: () => setIsNewTripOpen(true),
        }}
        secondaryAction={{
          label: "Importar Operadora (OCR)",
          icon: FileText,
          variant: "outline",
          onClick: () => setIsImportVoucherOpen(true),
        }}
        secondaryActions={[
          {
            label: "Cotações",
            icon: Clock,
            onClick: () => navigate({ to: "/workspace/turismo/cotacoes" }),
          },
          {
            label: "Malha Aérea e PNR",
            icon: Plane,
            onClick: () => navigate({ to: "/workspace/turismo/aereos" }),
          },
        ]}
      />

      {/* ── 2. LISTA DE VIAGENS OU MODO PLANILHA ── */}
      {viewLayout === "cs_sheet" ? (
        isLoadingCsSheet && mergedCsSheetRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            Carregando modo planilha...
          </div>
        ) : (
          <CustomerSuccessOnboardingSheet
            storeId={storeId}
            rows={mergedCsSheetRows}
            onRefresh={() => {
              refetch();
              refetchCsSheet();
            }}
            onOpenNewTicketForRow={() => navigate({ to: "/workspace/suporte" })}
          />
        )
      ) : isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">
          Carregando roteiros de viagem...
        </div>
      ) : trips.length === 0 ? (
        <div className="py-16 text-center space-y-4 rounded-lg border border-dashed border-border/80 bg-muted/10">
          <div className="size-12 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
            <Compass className="size-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground">Nenhuma viagem encontrada</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {searchQuery || activeStatus !== "all"
                ? "Nenhuma viagem corresponde aos filtros aplicados."
                : "Registre uma nova reserva ou aprove uma proposta comercial para iniciar a gestão completa."}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsNewTripOpen(true)}
              className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Registrar Viagem</span>
            </Button>
            <Button asChild variant="outline" className="rounded-lg text-xs font-semibold h-11 min-h-11 px-4">
              <Link to="/workspace/turismo/cotacoes">Ver Cotações</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trips.map((trip: TourismTripDTO) => {
            const paxTotal = (trip.adults_count || 1) + (trip.children_count || 0);
            const statusMeta = getTripStatusMeta(trip.status);

            return (
              <div
                key={trip.id}
                className="group relative rounded-2xl border border-border bg-card hover:border-foreground transition-colors duration-200 flex flex-col justify-between overflow-hidden"
              >
                {trip.cover_image_url && (
                  <div className="w-full h-28 bg-muted overflow-hidden">
                    <img
                      src={trip.cover_image_url}
                      alt={trip.destination_city || trip.title}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  </div>
                )}
                <div className="p-4 space-y-3">
                  {/* Topo do Card */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <span className="text-xs font-mono font-bold text-muted-foreground uppercase block">
                        {trip.trip_number}
                      </span>
                      <h3 className="font-bold text-base text-foreground group-hover:text-primary transition-colors">
                        {trip.destination_city || trip.title}
                      </h3>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-xs font-bold uppercase tracking-wider rounded-lg px-2 py-1 ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </Badge>
                  </div>

                  {/* Detalhes do Cliente */}
                  <div className="text-xs text-muted-foreground space-y-1">
                    <div className="flex items-center gap-2">
                      <Users className="size-3.5 text-muted-foreground shrink-0" />
                      <span className="font-medium text-foreground truncate">{trip.client_name}</span>
                      <span className="text-xs text-muted-foreground">({paxTotal} pax previstos)</span>
                    </div>

                    {(trip.travel_start_date || trip.travel_end_date) && (
                      <div className="flex items-center gap-2 text-xs">
                        <Calendar className="size-3.5 text-muted-foreground shrink-0" />
                        <span>
                          {trip.travel_start_date || "—"} até {trip.travel_end_date || "—"}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Resumo de Serviços Inclusos */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {trip.flights?.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground font-medium">
                        <Plane className="size-3 text-sky-500" />
                        {trip.flights.length} voo(s)
                      </span>
                    )}
                    {trip.hotels?.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground font-medium">
                        <Building2 className="size-3 text-warning-strong" />
                        {trip.hotels.length} hotel(s)
                      </span>
                    )}
                    {trip.transfers?.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted/60 text-xs text-muted-foreground font-medium">
                        <Luggage className="size-3 text-emerald-500" />
                        Transfer
                      </span>
                    )}
                  </div>
                </div>

                {/* Rodapé do Card */}
                <div className="p-4 pt-3 border-t border-border/60 bg-muted/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs text-muted-foreground uppercase block font-semibold">
                      Valor Total
                    </span>
                    <span className="text-sm font-bold text-foreground font-mono">
                      {formatMoney(trip.total_cents)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          const res = await getOrGenerateTripPortalLinkFn({ data: { tripId: trip.id } });
                          window.open(res.portalPath, "_blank", "noopener,noreferrer");
                        } catch {
                          toast.error("Não foi possível abrir o Portal Minha Viagem.");
                        }
                      }}
                      className="rounded-lg text-xs font-semibold gap-1 h-11 min-h-11 px-3 cursor-pointer"
                    >
                      <ExternalLink className="size-3.5" />
                      <span>Portal</span>
                    </Button>
                    <Button asChild variant="outline" className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer">
                      <Link to="/workspace/turismo/viagens/$id" params={{ id: trip.id }}>
                        <span>Gerenciar</span>
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── 3. SHEET CANÔNICO PARA REGISTRAR NOVA VIAGEM ── */}
      <OperatorVoucherImportSheet
        open={isImportVoucherOpen}
        onOpenChange={setIsImportVoucherOpen}
        storeId={storeId}
        onSuccess={() => {
          refetch();
          refetchCsSheet();
        }}
      />

      <NewTripSheet
        open={isNewTripOpen}
        onOpenChange={setIsNewTripOpen}
        storeId={storeId}
        onSuccess={() => {
          refetch();
          refetchCsSheet();
        }}
      />

      {/* ── 4. DASHBOARD SHEET DE MÉTRICAS OPERACIONAIS ── */}
      <WorkspaceDashboardSheet
        isOpen={isDashboardOpen}
        onClose={() => setIsDashboardOpen(false)}
        title="Viagens"
        subtitle="Indicadores de Viagem"
        metrics={metricsItems}
      />
    </div>
  );
}
