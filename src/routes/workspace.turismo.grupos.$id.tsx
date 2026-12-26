import { BusFleetSelectorModal } from "@/components/tourism/groups/bus-fleet-selector-modal";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bus, Users, Building2, Calendar, Compass, DollarSign, Wallet, Globe, Settings, Plane } from "lucide-react";
import { GroupTourContentEditor } from "@/components/tourism/groups/group-tour-content-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PlateField } from "@/components/ui/plate-field";
import { PhoneField } from "@/components/ui/phone-field";
import { SeatBlocksWholesalePanel } from "@/components/tourism/groups/SeatBlocksWholesalePanel";
import { saveGroupWholesalePricingModel } from "@/services/group-seat-blocks.functions";
import { SegmentedControl } from "@/design-system/components";
import { toast } from "sonner";
import { getGroupTourById, updateGroupTourAllocations, type GroupTourDTO, type GroupTourStatus, type BusSeatDTO, type HotelRoomAllocationDTO } from "@/services/group-tours.functions";
import { BusSeatMap } from "@/components/tourism/groups/bus-seat-map";
import { RoomingListManager } from "@/components/tourism/groups/rooming-list-manager";
import { GroupTourBudgetManager } from "@/components/tourism/groups/group-tour-budget";
import { GroupTourCashLedger } from "@/components/tourism/groups/group-tour-cash-ledger";
import { GenerateMagicLinkModal } from "@/components/tourism/groups/generate-magic-link-modal";
import {
  GroupTourMonthlyClosingPanel,
  GroupTourSeatPolicyBar,
} from "@/components/tourism/groups/group-tour-workspace-panels";
import { GroupTourDetailHeader } from "@/components/tourism/groups/detail/GroupTourDetailHeader";
import { GroupTourOverviewTab, type GroupTourTabKey } from "@/components/tourism/groups/detail/GroupTourOverviewTab";
import { GroupTourPassengersTab } from "@/components/tourism/groups/detail/GroupTourPassengersTab";
import { updateGroupTourSeatPolicyFn } from "@/services/group-tour-seats-and-closing.functions";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { formatMoney } from "@/lib/money";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/turismo/grupos/$id")({ head: () => ({ meta: [{ title: "Gestão da Excursão e Ônibus | Workspace" }] }),
 loader: async ({ params }) => { try { const tour = await getGroupTourById({ data: { id: params.id } }); return { tour }; } catch (err) { console.error("[loader:workspace.turismo.grupos.$id] Unhandled loader error:", err); return { tour: null }; } }, component: () => (
   <NicheOperationalGuard
     targetNiche="tourism"
     toolTitle="Gestão da Excursão e Ônibus"
     toolDescription="O painel de grupos, excursões, mapa de assentos e rooming list é exclusivo para agências de turismo."
   >
     <GrupoTourIdRouteSwitch />
   </NicheOperationalGuard>
 ), }); function GrupoTourIdRouteSwitch() { const childMatches = useChildMatches(); if (childMatches.length > 0) { return <Outlet />; } return <WorkspaceGroupTourDetailPage />; }

 function WorkspaceGroupTourDetailPage() {
  const { tour: initialTour } = ((Route.useLoaderData?.() as any) || {});
  const [tour, setTour] = useState<GroupTourDTO | null>(initialTour);
  const [activeTab, setActiveTab] = useState<GroupTourTabKey>("overview");
  const [isSaving, setIsSaving] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isExportingManifest, setIsExportingManifest] = useState(false);
  const [magicLinkModalOpen, setMagicLinkModalOpen] = useState(false);
  const [fleetModalOpen, setFleetModalOpen] = useState(false);

 // Operacional do Ônibus
 const [busCompany, setBusCompany] = useState(tour?.bus_company_name || "");
 const [busPlate, setBusPlate] = useState(tour?.bus_plate || "");
 const [driverName, setDriverName] = useState(tour?.driver_name || "");
 const [driverPhone, setDriverPhone] = useState(tour?.driver_phone || "");

 const saveMutation = useMutation({
 mutationFn: (patch: any) =>
 updateGroupTourAllocations({
 data: {
 id: tour!.id,
 ...patch,
 },
 }),
 onMutate: () => setIsSaving(true),
 onSettled: () => setIsSaving(false),
 onError: (err: any) => toast.error(err?.message || "Erro ao salvar alterações."),
 });

 const handleSeatsChange = useCallback(
 (updatedSeats: BusSeatDTO[]) => {
 if (!tour) return;
 setTour({ ...tour, seats: updatedSeats });
 saveMutation.mutate({ seats: updatedSeats });
 },
 [tour, saveMutation]
 );

 const handleRoomsChange = useCallback(
 (updatedRooms: HotelRoomAllocationDTO[]) => {
 if (!tour) return;
 setTour({ ...tour, rooms: updatedRooms });
 saveMutation.mutate({ rooms: updatedRooms });
 },
 [tour, saveMutation]
 );

 
 const handleSelectFleetVehicle = (data: {
 busCompanyName: string;
 busPlate: string;
 driverName: string;
 driverPhone: string;
 newSeats: BusSeatDTO[];
 vehicleLayoutId?: string;
 vehicleLayoutName?: string;
 layoutSnapshot?: any;
 }) => {
 setBusCompany(data.busCompanyName);
 setBusPlate(data.busPlate);
 setDriverName(data.driverName);
 setDriverPhone(data.driverPhone);
 if (tour) {
 setTour({
 ...tour,
 seats: data.newSeats,
 vehicle_layout_id: data.vehicleLayoutId || tour.vehicle_layout_id,
 vehicle_layout_name: data.vehicleLayoutName || tour.vehicle_layout_name,
 vehicle_layout_snapshot: data.layoutSnapshot || tour.vehicle_layout_snapshot,
 });
 }
 saveMutation.mutate({
 busCompanyName: data.busCompanyName,
 busPlate: data.busPlate,
 driverName: data.driverName,
 driverPhone: data.driverPhone,
 seats: data.newSeats,
 });
 if (tour && data.layoutSnapshot) {
 void updateGroupTourSeatPolicyFn({
 data: {
 tourId: tour.id,
 vehicleLayoutId: data.vehicleLayoutId || null,
 vehicleLayoutSnapshot: data.layoutSnapshot,
 },
 }).catch(() => {});
 }
 toast.success('Ônibus vinculado da Frota 2D e croqui completo atualizado!');
 };
 
  const handleSaveOperational = () => {
    if (!tour) return;
    setTour({
      ...tour,
      bus_company_name: busCompany || null,
      bus_plate: busPlate || null,
      driver_name: driverName || null,
      driver_phone: driverPhone || null,
    });
    saveMutation.mutate({
      busCompanyName: busCompany || null,
      busPlate: busPlate || null,
      driverName: driverName || null,
      driverPhone: driverPhone || null,
    });
    toast.success("Dados operacionais do transporte salvos!");
  };

  const handleChangeStatus = (nextStatus: GroupTourStatus) => {
    if (!tour || tour.status === nextStatus) return;
    setTour({ ...tour, status: nextStatus });
    saveMutation.mutate({ status: nextStatus });
    toast.success("Status da excursão atualizado!");
  };

  if (!tour) {
    return (
      <div className="py-20 text-center space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Excursão não encontrada</h2>
        <Button asChild variant="outline" className="rounded-xl h-11 min-h-11 px-4 text-xs">
          <Link to="/workspace/turismo/grupos">Voltar para Excursões</Link>
        </Button>
      </div>
    );
  }

  const occupiedSeats = tour.seats.filter((s) => s.status === "reserved");
  const totalSeats = Math.max(tour.total_seats || 0, tour.seats.length);
  const publicUrl =
    typeof window !== "undefined" ? `${window.location.origin}/turismo/${tour.id}` : `/turismo/${tour.id}`;

  const handleCopyPublicUrl = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(publicUrl);
      setIsCopied(true);
      toast.success("Link público da excursão copiado!");
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleSendWhatsappKit = () => {
    const msg = encodeURIComponent(
      `Excursão ${tour.title} (${tour.destination})\n` +
        `Saída: ${formatIsoDatePtBr(tour.departure_date)} às ${tour.departure_time} de ${tour.departure_city}\n` +
        `Retorno: ${formatIsoDatePtBr(tour.return_date)}\n` +
        `Investimento: ${formatMoney(tour.price_cents || 0)} por pessoa\n\n` +
        `Confira roteiro completo e reserve sua poltrona:\n${publicUrl}`,
    );
    window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener,noreferrer");
    toast.success("Abrindo WhatsApp para divulgação...");
  };

  const handleExportPassengersCsv = () => {
    if (occupiedSeats.length === 0) {
      toast.error("Nenhum passageiro alocado para exportar.");
      return;
    }
    const headers = ["Poltrona", "Piso", "Passageiro", "Documento", "Telefone", "Embarque"];
    const rows = [...occupiedSeats]
      .sort((a, b) => a.seat_number - b.seat_number)
      .map((s) =>
        [
          s.seat_number,
          s.floor || 1,
          `"${(s.passenger_name || "").replace(/"/g, '""')}"`,
          `"${(s.passenger_document || "").replace(/"/g, '""')}"`,
          `"${(s.passenger_phone || "").replace(/"/g, '""')}"`,
          `"${(s.boarding_point || tour.departure_city || "").replace(/"/g, '""')}"`,
        ].join(","),
      );
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Passageiros_${tour.destination.replace(/\s+/g, "_")}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Planilha CSV de passageiros exportada!");
  };

  const handleExportManifest = async () => {
    try {
      setIsExportingManifest(true);
      await exportElementAsPdf(
        "manifesto-antt-view",
        `Manifesto_ANTT_${tour.destination.replace(/\s+/g, "_")}.pdf`
      );
      toast.success("Manifesto de passageiros baixado com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao exportar manifesto.");
    } finally {
      setIsExportingManifest(false);
    }
  };

  const tabOptions = [
    { id: "overview", label: "Visão Geral", icon: <Compass className="size-3.5" /> },
    {
      id: "onibus",
      label: "Mapa do Ônibus",
      icon: <Bus className="size-3.5" />,
      badge: `${occupiedSeats.length}/${totalSeats}`,
    },
    {
      id: "passengers",
      label: "Passageiros",
      icon: <Users className="size-3.5" />,
      badge: String(occupiedSeats.length),
    },
    {
      id: "hoteis",
      label: "Lista de Quartos",
      icon: <Building2 className="size-3.5" />,
      badge: tour.rooms.length > 0 ? String(tour.rooms.length) : undefined,
    },
    ...(tour.can_view_financials !== false
      ? [
          { id: "orcamento", label: "Orçamento", icon: <DollarSign className="size-3.5" /> },
          { id: "bloqueios", label: "Bloqueios", icon: <Plane className="size-3.5" /> },
          { id: "caixa", label: "Caixa", icon: <Wallet className="size-3.5" /> },
          { id: "fechamento", label: "Fechamento", icon: <Calendar className="size-3.5" /> },
        ]
      : []),
    { id: "transporte", label: "Transporte & Regras", icon: <Settings className="size-3.5" /> },
    { id: "conteudo", label: "Conteúdo & Web", icon: <Globe className="size-3.5" /> },
  ];

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200 motion-reduce:transition-none">
      {/* ── 1. CABEÇALHO CANÔNICO DA EXCURSÃO ── */}
      <GroupTourDetailHeader
        tour={tour}
        occupiedCount={occupiedSeats.length}
        isSaving={isSaving}
        isCopied={isCopied}
        isExportingManifest={isExportingManifest}
        onCopyPublicUrl={handleCopyPublicUrl}
        onOpenMagicLink={() => setMagicLinkModalOpen(true)}
        onOpenFleetModal={() => setFleetModalOpen(true)}
        onExportManifest={handleExportManifest}
        onExportPassengersCsv={handleExportPassengersCsv}
        onSendWhatsappKit={handleSendWhatsappKit}
        onChangeStatus={handleChangeStatus}
      />

      {/* ── 2. ABAS DE NAVEGAÇÃO (SegmentedControl Padrão Viagens) ── */}
      {/* design-lint-ignore DL-30 reason:"Horizontal scrollable tabs navigation bar" expiry:"2027-12-31" */}
      <div className="flex items-center overflow-x-auto scroll-area-carousel pb-1">
        <SegmentedControl
          size="sm"
          value={activeTab}
          onChange={(val) => setActiveTab(val as GroupTourTabKey)}
          options={tabOptions}
        />
      </div>

      {/* ── 3. CONTEÚDO DAS ABAS ── */}

      {activeTab === "overview" && (
        <GroupTourOverviewTab
          tour={tour}
          onNavigateTab={(tab) => setActiveTab(tab)}
          onOpenFleetModal={() => setFleetModalOpen(true)}
          onOpenMagicLink={() => setMagicLinkModalOpen(true)}
          onExportManifest={handleExportManifest}
          onCopyPublicUrl={handleCopyPublicUrl}
        />
      )}

      {activeTab === "onibus" && (
        <div className="space-y-4">
          <BusSeatMap
            tourId={tour.id}
            tourTitle={tour.title}
            destination={tour.destination}
            departureDate={tour.departure_date}
            departureTime={tour.departure_time}
            returnDate={tour.return_date}
            transportMode={(tour.transport_mode as any) || "bus"}
            priceCents={tour.price_cents}
            seats={tour.seats}
            layoutSnapshot={tour.vehicle_layout_snapshot || null}
            pricingPolicy={{
              seat_selection_mode: (tour.seat_selection_mode as any) || "free",
              default_seat_fee_cents: Number(tour.default_seat_fee_cents || 0),
              seat_category_fees: tour.seat_category_fees || {},
              require_payment_to_select_seat: tour.require_payment_to_select_seat !== false,
              seat_hold_minutes: Number(tour.seat_hold_minutes || 15),
            }}
            viewerRole={tour.viewer_role || "manager"}
            onSeatsChange={handleSeatsChange}
            toolbarAction={
              <Button
                type="button"
                variant="outline"
                onClick={() => setFleetModalOpen(true)}
                className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 rounded-xl shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Bus className="size-4 text-primary" />
                <span>Trocar Veículo</span>
              </Button>
            }
          />
        </div>
      )}

      {activeTab === "passengers" && (
        <GroupTourPassengersTab
          tour={tour}
          isExportingManifest={isExportingManifest}
          onExportManifest={handleExportManifest}
          onExportCsv={handleExportPassengersCsv}
          onOpenSeatMap={() => setActiveTab("onibus")}
        />
      )}

      {activeTab === "hoteis" && (
        <div className="space-y-4">
          <RoomingListManager
            rooms={tour.rooms}
            onRoomsChange={handleRoomsChange}
            tourTitle={tour.title}
            seats={tour.seats}
          />
        </div>
      )}

      {tour.can_view_financials !== false && activeTab === "orcamento" && (
        <div className="space-y-4">
          <GroupTourBudgetManager
            tourId={tour.id}
            tourPriceCents={tour.price_cents}
            totalSeats={tour.total_seats}
            passengersCount={occupiedSeats.length}
          />
        </div>
      )}

      {tour.can_view_financials !== false && activeTab === "bloqueios" && (
        <div className="space-y-4">
          <SeatBlocksWholesalePanel
            groupTourId={tour.id}
            departureDateIso={tour.departure_date}
            defaultTotalSeats={Math.max(1, totalSeats || 20)}
            onSaveModel={async (payload) => {
              await saveGroupWholesalePricingModel({
                data: {
                  ...payload,
                  storeId: tour.store_id || undefined,
                },
              });
              toast.success("Modelo wholesale e régua D-70/D-65 salvos!");
            }}
          />
        </div>
      )}

      {tour.can_view_financials !== false && activeTab === "caixa" && (
        <div className="space-y-4">
          <GroupTourCashLedger tourId={tour.id} storeId={tour.store_id || ""} />
        </div>
      )}

      {tour.can_view_financials !== false && activeTab === "fechamento" && (
        <div className="space-y-4">
          <GroupTourMonthlyClosingPanel
            tourId={tour.id}
            defaultCompetenceMonth={tour.competence_month}
          />
        </div>
      )}

      {activeTab === "transporte" && (
        <div className="space-y-6">
          {tour.can_view_financials !== false && (
            <GroupTourSeatPolicyBar
              tourId={tour.id}
              initialMode={(tour.transport_mode as any) || "bus"}
              initialSeatMode={(tour.seat_selection_mode as any) || "free"}
              initialDefaultFeeCents={Number(tour.default_seat_fee_cents || 0)}
              initialRequirePayment={tour.require_payment_to_select_seat !== false}
              initialHoldMinutes={Number(tour.seat_hold_minutes || 15)}
              onSaved={(patch) => setTour({ ...tour, ...patch })}
            />
          )}

          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden max-w-3xl">
            <div className="px-5 py-4 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bus className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">
                  Identificação do Transporte Rodoviário (ANTT)
                </h2>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFleetModalOpen(true)}
                className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Bus className="size-4 text-primary" />
                <span>Trocar Veículo da Frota</span>
              </Button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Empresa de Fretamento</Label>
                  <Input
                    placeholder="Ex: Viação Catarinense"
                    value={busCompany}
                    onChange={(e) => setBusCompany(e.target.value)}
                    className="h-11 text-xs rounded-xl"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Placa do Ônibus</Label>
                  <PlateField
                    placeholder="ABC-1D23"
                    value={busPlate}
                    onChange={(masked) => setBusPlate(masked)}
                    className="h-11 text-xs rounded-xl"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Nome do Motorista Principal</Label>
                  <Input
                    placeholder="Nome completo"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="h-11 text-xs rounded-xl"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Telefone do Motorista</Label>
                  <PhoneField
                    value={driverPhone}
                    onChange={(val) => setDriverPhone(val ?? "")}
                    className="h-11 text-xs rounded-xl"
                  />
                </div>
              </div>

              <Button
                type="button"
                onClick={handleSaveOperational}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Salvar Dados do Transporte
              </Button>
            </div>
          </section>
        </div>
      )}

      {activeTab === "conteudo" && (
        <div className="space-y-4">
          <GroupTourContentEditor tour={tour} onTourUpdated={setTour} />
        </div>
      )}

      {/* ── 4. VISUALIZADOR OCULTO PARA EXPORTAÇÃO DO MANIFESTO ANTT ── */}
      <div className="hidden">
        <div id="manifesto-antt-view" className="p-10 bg-card text-foreground font-sans space-y-6">
          <div className="text-center pb-4 border-b-2 border-foreground space-y-1">
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-muted-foreground">
              Agência Nacional de Transportes Terrestres (ANTT) / DER
            </span>
            <h1 className="text-xl font-semibold uppercase text-foreground">
              Manifesto de Passageiros
            </h1>
            <p className="text-xs font-mono text-muted-foreground">
              Viagem: {tour.title} · Origem: {tour.departure_city} → Destino: {tour.destination}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-muted/40 border border-border text-xs">
            <div>
              <span className="text-muted-foreground block text-xs">Data e Hora Saída:</span>
              <strong>{formatIsoDatePtBr(tour.departure_date)} às {tour.departure_time}</strong>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs">Empresa / Placa:</span>
              <strong>{busCompany || "A Definir"} ({busPlate || "S/ Placa"})</strong>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs">Motorista:</span>
              <strong>{driverName || "A Definir"}</strong>
            </div>
          </div>

          <table className="w-full text-xs text-left border border-border">
            <thead className="bg-muted font-bold border-b border-border text-xs uppercase font-mono">
              <tr>
                <th className="p-2 border-r border-border">Poltrona</th>
                <th className="p-2 border-r border-border">Nome Completo do Passageiro</th>
                <th className="p-2 border-r border-border">Documento (RG/CPF)</th>
                <th className="p-2 border-r border-border">Telefone</th>
                <th className="p-2">Local de Embarque</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {occupiedSeats.map((s) => (
                <tr key={s.seat_number} className="text-foreground">
                  <td className="p-2 font-mono font-bold border-r border-border text-center">#{s.seat_number}</td>
                  <td className="p-2 font-bold border-r border-border">{s.passenger_name}</td>
                  <td className="p-2 font-mono border-r border-border">{s.passenger_document || "-"}</td>
                  <td className="p-2 font-mono border-r border-border">{s.passenger_phone || "-"}</td>
                  <td className="p-2">{s.boarding_point || tour.departure_city}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pt-6 border-t border-border flex justify-between text-xs text-muted-foreground font-mono">
            <span>Total de Passageiros Embarcados: {occupiedSeats.length}</span>
            <span>Documento emitido digitalmente pela plataforma Waesy</span>
          </div>
        </div>
      </div>

      {/* ── 5. MODAIS ── */}
      <GenerateMagicLinkModal
        open={magicLinkModalOpen}
        onOpenChange={setMagicLinkModalOpen}
        storeId={tour.store_id || ""}
        tourId={tour.id}
      />

      <BusFleetSelectorModal
        open={fleetModalOpen}
        onOpenChange={setFleetModalOpen}
        onSelectVehicle={handleSelectFleetVehicle}
      />
    </div>
  );
}
