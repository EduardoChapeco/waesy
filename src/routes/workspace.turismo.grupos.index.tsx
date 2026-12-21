import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bus, Plus, Calendar, Users, MapPin, Clock, CheckCircle2, Trash, Building, UserCheck, List, LayoutGrid } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { toast } from "sonner";
import { listAgencyGroupTours, duplicateGroupTour, deleteGroupTour, type GroupTourDTO } from "@/services/group-tours.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { listVehicleLayouts } from "@/services/vehicle-layouts.functions";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { NewGroupTourWizard } from "@/components/tourism/group-tours/NewGroupTourWizard";
import { GROUP_TOUR_STATUS_META } from "@/components/tourism/groups/detail/GroupTourDetailHeader";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/turismo/grupos/")({
  head: () => ({
    meta: [{ title: "Excursões | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
    const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
    const storeId = store?.id || "";
    const [tours, layouts] = await Promise.all([
      listAgencyGroupTours().catch(() => []),
      storeId ? listVehicleLayouts({ data: { store_id: storeId } }).catch(() => []) : [],
    ]);
    return { tours: tours || [], layouts: layouts || [], store };
    } catch (err) {
      console.error("[loader:workspace.turismo.grupos.index] Unhandled error:", err);
      return { tours: null, layouts: null, store: null };
    }
  },
  component: WorkspaceGroupToursIndexPage,
});

interface ToursListViewProps {
  tours: GroupTourDTO[];
  statusLabel: (status: string) => string;
  onDuplicate: (id: string) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}

function tourOccupancy(t: GroupTourDTO) {
  const occupied = (t.seats || []).filter((s) => s.status === "reserved").length;
  const pct = t.total_seats > 0 ? Math.round((occupied / t.total_seats) * 100) : 0;
  return { occupied, pct };
}

function OccupancyBar({ pct }: { pct: number }) {
  return (
    <div className="h-2 w-full rounded-full bg-muted overflow-hidden" aria-hidden="true">
      <div
        className={`h-full waesy-progress-fill ${pct >= 80 ? "bg-success" : pct >= 50 ? "bg-primary" : "bg-warning"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function TourRowActions({ t, onDuplicate, onDelete }: { t: GroupTourDTO } & Pick<ToursListViewProps, "onDuplicate" | "onDelete">) {
  return (
    <div className="flex items-center gap-2">
      <Button asChild className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold focus-visible:ring-2">
        <Link to={`/workspace/turismo/grupos/${t.id}` as any}>Abrir</Link>
      </Button>
      <CrudActionsMenu
        entityName="Excursão"
        editUrl={`/workspace/turismo/grupos/${t.id}`}
        onDuplicate={async () => {
          await onDuplicate(t.id);
        }}
        onDelete={async () => {
          await onDelete(t.id);
        }}
        deleteConfirmTitle={`Excluir excursão "${t.title}"?`}
        deleteConfirmDescription="Esta ação removerá permanentemente a viagem em grupo, suas reservas de poltronas e histórico de embarque."
      />
    </div>
  );
}

function ToursListView({ tours, statusLabel, onDuplicate, onDelete }: ToursListViewProps) {
  const { isCompact } = useWindowSizeClass();

  if (isCompact) {
    return (
      <ul className="divide-y divide-border/60">
        {tours.map((t) => {
          const { occupied, pct } = tourOccupancy(t);
          return (
            <li key={t.id} className="py-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-bold text-foreground break-words">{t.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.destination} · {formatIsoDatePtBr(t.departure_date)} às {t.departure_time}
                  </p>
                </div>
                <Badge variant="outline" className="text-xs shrink-0">{statusLabel(t.status)}</Badge>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{occupied}/{t.total_seats} poltronas</span>
                  <span className="font-mono font-bold text-foreground tabular-nums">{formatMoney(t.price_cents)}</span>
                </div>
                <OccupancyBar pct={pct} />
              </div>
              <TourRowActions t={t} onDuplicate={onDuplicate} onDelete={onDelete} />
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Excursão</TableHead>
          <TableHead>Saída</TableHead>
          <TableHead className="w-56">Ocupação</TableHead>
          <TableHead className="text-right">Valor</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="w-40"><span className="sr-only">Ações</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tours.map((t) => {
          const { occupied, pct } = tourOccupancy(t);
          return (
            <TableRow key={t.id}>
              <TableCell>
                <p className="text-sm font-bold text-foreground break-words">{t.title}</p>
                <p className="text-xs text-muted-foreground">{t.destination}</p>
              </TableCell>
              <TableCell>
                <p className="text-xs text-foreground">{formatIsoDatePtBr(t.departure_date)} às {t.departure_time}</p>
                <p className="text-xs text-muted-foreground">{t.departure_city}</p>
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p className="text-xs font-mono tabular-nums text-foreground">{occupied}/{t.total_seats} ({pct}%)</p>
                  <OccupancyBar pct={pct} />
                </div>
              </TableCell>
              <TableCell className="text-right font-mono font-bold tabular-nums">{formatMoney(t.price_cents)}</TableCell>
              <TableCell><Badge variant="outline" className="text-xs">{statusLabel(t.status)}</Badge></TableCell>
              <TableCell><TourRowActions t={t} onDuplicate={onDuplicate} onDelete={onDelete} /></TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export default function WorkspaceGroupToursIndexPage() {
  const { tours: initialTours, layouts = [], store } = (Route.useLoaderData as any)();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [isNewSheetOpen, setIsNewSheetOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  const hasActiveFilters = selectedStatus !== "all" || Boolean(search.trim());

  const { data: tours, refetch, isLoading } = useQuery({
    queryKey: ["agency-group-tours", selectedStatus, search],
    queryFn: () =>
      listAgencyGroupTours({
        data: {
          status: selectedStatus !== "all" ? selectedStatus : undefined,
          search: search || undefined,
        },
      }),
    initialData: !hasActiveFilters ? initialTours : undefined,
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateGroupTour({ data: { id } }),
    onSuccess: () => {
      toast.success("Excursão duplicada com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["agency-group-tours"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao duplicar excursão."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteGroupTour({ data: { id } }),
    onSuccess: () => {
      toast.success("Excursão excluída com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["agency-group-tours"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao excluir excursão."),
  });

  const toursList = tours || [];
  const metricsSourceTours = useMemo(
    () => (hasActiveFilters && Array.isArray(initialTours) && initialTours.length > 0 ? initialTours : toursList),
    [hasActiveFilters, initialTours, toursList],
  );

  // Métricas Executivas da Frota & Grupos (mantém total base mesmo ao filtrar abas)
  const metrics = useMemo(() => {
    const totalTours = metricsSourceTours.length;
    let totalSeatsOffered = 0;
    let totalSeatsOccupied = 0;
    let totalVolumeCents = 0;

    metricsSourceTours.forEach((t: GroupTourDTO) => {
      totalSeatsOffered += t.total_seats || 0;
      const occ = (t.seats || []).filter((s) => s.status === "reserved").length;
      totalSeatsOccupied += occ;
      totalVolumeCents += occ * (t.price_cents || 0);
    });

    const averageOccupancyPct =
      totalSeatsOffered > 0 ? Math.round((totalSeatsOccupied / totalSeatsOffered) * 100) : 0;

    return {
      totalTours,
      totalSeatsOffered,
      totalSeatsOccupied,
      averageOccupancyPct,
      totalVolumeCents,
    };
  }, [metricsSourceTours]);

  // Filtro na Lista
  const filteredTours = useMemo(() => {
    return toursList.filter((t: GroupTourDTO) => {
      if (selectedStatus !== "all" && t.status !== selectedStatus) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.destination.toLowerCase().includes(q) ||
          t.departure_city.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [toursList, selectedStatus, search]);

  const defaultDepartureCity = store?.city
    ? (store.state ? `${store.city}, ${store.state}` : store.city)
    : "";

  const metricsItems: MetricCardItem[] = [
    {
      label: "Excursões Cadastradas",
      value: `${metrics.totalTours} grupos`,
      description: "Viagens rodoviárias programadas",
    },
    {
      label: "Poltronas Ofertadas",
      value: `${metrics.totalSeatsOffered} assentos`,
      description: "Capacidade total da frota",
    },
    {
      label: "Lotação Média",
      value: `${metrics.averageOccupancyPct}%`,
      description: `${metrics.totalSeatsOccupied} assentos ocupados`,
    },
    {
      label: "Receita Confirmada",
      value: formatMoney(metrics.totalVolumeCents),
      description: "Total em passagens reservadas",
    },
  ];

  const TABS = [
    { id: "all", label: "Todas as Excursões", icon: Bus, count: metrics.totalTours },
    { id: "open", label: "Inscrições Abertas", icon: CheckCircle2 },
    { id: "confirmed", label: "Confirmadas", icon: Clock },
    { id: "draft", label: "Rascunhos", icon: Clock },
    { id: "closed", label: "Encerradas", icon: Building },
  ];

  const getGroupStatusLabel = (status: string) => {
    switch (status) {
      case "open": return "Aberto";
      case "confirmed": return "Confirmado";
      case "draft": return "Rascunho";
      case "closed": return "Encerrado";
      case "completed": return "Concluído";
      case "cancelled": return "Cancelado";
      default: return status;
    }
  };

  return (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Excursões"
      toolDescription="Gestão de excursões rodoviárias, controle de lotação de assentos em mapa 2D, check-in de embarque e rooming list de passageiros."
      store={store}
    >
      <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
        {/* ── 1. TOOLBAR CANÔNICA PADRÃO Waesy ── */}
        <WorkspaceCanonicalToolbar
          tabs={TABS}
          activeTab={selectedStatus}
          onTabChange={(id) => setSelectedStatus(id)}
          viewModes={[
            { id: "table", label: "Lista", icon: List },
            { id: "cards", label: "Grade", icon: LayoutGrid },
          ]}
          activeViewMode={viewMode}
          onViewModeChange={(mode) => setViewMode(mode === "cards" ? "cards" : "table")}
          searchPlaceholder="Buscar por título, destino ou cidade de partida..."
          searchValue={search}
          onSearchChange={setSearch}
          onOpenDashboard={() => setIsDashboardOpen(true)}
          dashboardLabel="Métricas da Frota"
          primaryAction={{
            label: "Nova Excursão (Studio)",
            icon: Plus,
            onClick: () => setIsNewSheetOpen(true),
          }}
          secondaryAction={{
            label: "Frota & Layouts",
            icon: Bus,
            onClick: () => navigate({ to: "/workspace/turismo/frota" as any }),
          }}
        />

        {/* ── 2. GRID DE VIAGENS EM GRUPO ── */}
        {isLoading ? (
          <div className="waesy-card-grid gap-4" aria-label="Carregando excursões">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={index} className="rounded-lg border border-border/70 p-5 space-y-4">
                <Skeleton className="h-36 w-full rounded-lg" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </Card>
            ))}
          </div>
        ) : filteredTours.length === 0 ? (
          <div className="py-16 sm:py-20 text-center space-y-3 bg-card rounded-lg border border-dashed border-border/70 p-6 sm:p-8">
            <Bus className="size-12 mx-auto text-muted-foreground/40" />
            <h3 className="text-sm font-bold text-foreground">
              {hasActiveFilters ? "Nenhuma excursão corresponde aos filtros" : "Nenhuma excursão encontrada"}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {hasActiveFilters
                ? "Ajuste ou limpe os filtros aplicados para visualizar as excursões cadastradas."
                : "Utilize o Studio de Excursões para cadastrar sua viagem com roteiro, ônibus virtual da frota e pontos de embarque."}
            </p>
            {hasActiveFilters ? (
              <Button
                variant="outline"
                size="default"
                onClick={() => {
                  setSelectedStatus("all");
                  setSearch("");
                }}
                className="h-11 px-5 rounded-lg text-xs font-bold gap-2 mt-2 cursor-pointer"
              >
                <span>Limpar filtros</span>
              </Button>
            ) : (
              <Button
                size="default"
                onClick={() => setIsNewSheetOpen(true)}
                className="h-11 px-5 rounded-lg text-xs font-bold gap-2 mt-2 cursor-pointer"
              >
                <Plus className="size-4" />
                <span>Criar Primeira Excursão</span>
              </Button>
            )}
          </div>
        ) : (
          <div className={viewMode === "cards" ? "waesy-card-grid gap-4" : "w-full"}>
            {viewMode === "table" && (
              <ToursListView
                tours={filteredTours}
                statusLabel={getGroupStatusLabel}
                onDuplicate={(id) => duplicateMutation.mutateAsync(id)}
                onDelete={(id) => deleteMutation.mutateAsync(id)}
              />
            )}
            {viewMode === "cards" && filteredTours.map((t: GroupTourDTO) => {
              const occupiedSeats = (t.seats || []).filter((s) => s.status === "reserved").length;
              const occupancyPct = t.total_seats > 0 ? Math.round((occupiedSeats / t.total_seats) * 100) : 0;

              return (
                <Card
                  key={t.id}
                  className="rounded-2xl border border-border/70 bg-card overflow-hidden hover:border-foreground/20 transition-colors flex flex-col justify-between"
                >
                  {/* Foto de Capa ou Banner de Destino */}
                  {t.cover_image_url ? (
                    <div className="h-36 w-full overflow-hidden relative bg-muted">
                      <img
                        src={t.cover_image_url}
                        alt={t.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3">
                        <Badge className="bg-background/95 text-foreground border border-border/80 text-xs font-semibold rounded-full">
                          {t.destination}
                        </Badge>
                      </div>
                      <div className="absolute top-3 right-3">
                        <Badge
                          variant="outline"
                          className={`text-xs font-semibold rounded-full ${GROUP_TOUR_STATUS_META[t.status]?.toneClass || "bg-background/95 text-foreground border-border"}`}
                        >
                          {getGroupStatusLabel(t.status)}
                        </Badge>
                      </div>
                    </div>
                  ) : (
                    <div className="p-5 pb-0 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary/10 text-primary">
                        {t.destination}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-xs font-semibold rounded-full ${GROUP_TOUR_STATUS_META[t.status]?.toneClass || "bg-muted text-foreground border-border"}`}
                      >
                        {getGroupStatusLabel(t.status)}
                      </Badge>
                    </div>
                  )}

                  <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground break-words leading-tight">
                          {t.title}
                        </h3>
                      </div>

                      {t.vehicle_layout_name && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Bus className="size-3.5 text-primary shrink-0" />
                          <span className="font-medium text-foreground break-words">
                            {t.vehicle_layout_name}
                          </span>
                        </div>
                      )}

                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="flex items-center gap-2 tabular-nums">
                          <Calendar className="size-3.5 text-foreground shrink-0" />
                          <span>
                            {formatIsoDatePtBr(t.departure_date)} às {t.departure_time} até{" "}
                            {formatIsoDatePtBr(t.return_date)}
                          </span>
                        </p>
                        <p className="flex items-center gap-2">
                          <MapPin className="size-3.5 text-foreground shrink-0" />
                          <span>Saída: {t.departure_city}</span>
                        </p>
                      </div>

                      {/* Barra de Ocupação de Poltronas */}
                      <div className="space-y-2 pt-2 border-t border-border/50">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-muted-foreground text-xs">Ocupação</span>
                          <span className="font-mono text-foreground text-xs tabular-nums">
                            {occupiedSeats}/{t.total_seats} ({occupancyPct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full waesy-progress-fill ${
                              occupancyPct >= 80
                                ? "bg-success"
                                : occupancyPct >= 50
                                ? "bg-primary"
                                : "bg-warning"
                            }`}
                            style={{ width: `${occupancyPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Preço por Pessoa */}
                      <div className="pt-2 flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Valor por pessoa</span>
                        <span className="text-base font-semibold text-primary font-mono tabular-nums">
                          {formatMoney(t.price_cents)}
                        </span>
                      </div>
                    </div>

                    {/* Botões Operacionais */}
                    <div className="pt-4 border-t border-border/60 flex items-center justify-between gap-2">
                      <Button
                        asChild
                        variant="default"
                        className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Link to={`/workspace/turismo/grupos/${t.id}` as any}>
                          <UserCheck className="size-4" />
                          <span>Gerenciar Excursão</span>
                        </Link>
                      </Button>

                      <CrudActionsMenu
                        entityName="Excursão"
                        editUrl={`/workspace/turismo/grupos/${t.id}`}
                        onDuplicate={async () => {
                          await duplicateMutation.mutateAsync(t.id);
                        }}
                        onDelete={async () => {
                          await deleteMutation.mutateAsync(t.id);
                        }}
                        deleteConfirmTitle={`Excluir excursão "${t.title}"?`}
                        deleteConfirmDescription="Esta ação removerá permanentemente a viagem em grupo, suas reservas de poltronas e histórico de embarque."
                        customActions={[
                          {
                            id: "manifesto",
                            label: "Manifesto e Poltronas",
                            icon: UserCheck,
                            href: `/workspace/turismo/grupos/${t.id}`,
                          },
                        ]}
                      />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* ── 3. WIZARD CANÔNICO DE CADASTRO DO GRUPO (7 ETAPAS) ── */}
        {isNewSheetOpen && (
          <NewGroupTourWizard
            agencyId={store?.id || ""}
            onClose={() => setIsNewSheetOpen(false)}
            onCreated={() => {
              setIsNewSheetOpen(false);
              refetch();
            }}
          />
        )}

        {/* ── 4. DASHBOARD SHEET DE MÉTRICAS DA FROTA ── */}
        <WorkspaceDashboardSheet
          isOpen={isDashboardOpen}
          onClose={() => setIsDashboardOpen(false)}
          title="Grupos"
          subtitle="Taxa de Ocupação"
          metrics={metricsItems}
        />
      </div>
    </NicheOperationalGuard>
  );
}
