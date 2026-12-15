import { BusFleetSelectorModal } from "@/components/tourism/groups/bus-fleet-selector-modal";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Bus, Users, Building, FileText, Download, Check, Loader2, Calendar, MapPin, Phone, ShieldCheck, DollarSign, Link2, UserCheck, Wallet, Globe, ExternalLink, Settings } from "lucide-react";
import { GroupTourContentEditor } from "@/components/tourism/groups/group-tour-content-editor";
import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { getGroupTourById, updateGroupTourAllocations, type GroupTourDTO, type BusSeatDTO, type HotelRoomAllocationDTO } from "@/services/group-tours.functions";
import { BusSeatMap } from "@/components/tourism/groups/bus-seat-map";
import { RoomingListManager } from "@/components/tourism/groups/rooming-list-manager";
import { GroupTourBudgetManager } from "@/components/tourism/groups/group-tour-budget";
import { GroupTourCashLedger } from "@/components/tourism/groups/group-tour-cash-ledger";
import { GenerateMagicLinkModal } from "@/components/tourism/groups/generate-magic-link-modal";
import {
  GroupTourMonthlyClosingPanel,
  GroupTourSeatPolicyBar,
} from "@/components/tourism/groups/group-tour-workspace-panels";
import { updateGroupTourSeatPolicyFn } from "@/services/group-tour-seats-and-closing.functions";
import { exportElementAsPdf } from "@/lib/pdf-export";

export const Route = createFileRoute("/workspace/turismo/grupos/$id")({ head: () => ({ meta: [{ title: "Gestão da Excursão e Ônibus | Workspace" }] }),
 loader: async ({ params }) => { try { const tour = await getGroupTourById({ data: { id: params.id } }); return { tour }; } catch (err) { console.error("[loader:workspace.turismo.grupos.$id] Unhandled loader error:", err); return { tour: null }; } }, component: GrupoTourIdRouteSwitch, }); function GrupoTourIdRouteSwitch() { const childMatches = useChildMatches(); if (childMatches.length > 0) { return <Outlet />; } return <WorkspaceGroupTourDetailPage />; }

function WorkspaceGroupTourDetailPage() {
 const { tour: initialTour } = ((Route.useLoaderData?.() as any) || {});
 const [tour, setTour] = useState<GroupTourDTO | null>(initialTour);
 const [isSaving, setIsSaving] = useState(false);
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
 saveMutation.mutate({
 busCompanyName: busCompany || null,
 busPlate: busPlate || null,
 driverName: driverName || null,
 driverPhone: driverPhone || null,
 });
 toast.success("Dados operacionais do transporte salvos!");
 };

 if (!tour) {
 return (
 <div className="py-20 text-center space-y-4">
 <h2 className="text-sm font-semibold text-foreground">Excursão não encontrada</h2>
 <Button asChild  variant="outline" className="rounded-lg h-11 min-h-11 px-3 text-xs">
 <Link to="/workspace/turismo/grupos">Voltar para Grupos</Link>
 </Button>
 </div>
 );
 }

 const occupiedSeats = tour.seats.filter((s) => s.status === "reserved");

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

 return (
 <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
 {/* ── 1. TOP HEADER DA VIAGEM ── */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-card border border-border/80">
 <div className="flex items-center gap-3">
 <NativeBackButton fallbackHref="/workspace/turismo/grupos" />

 <div className="space-y-1 min-w-0">
 <div className="flex items-center gap-2 flex-wrap">
 <h1 className="text-sm font-bold text-foreground truncate max-w-xs sm:max-w-md">
 {tour.title}
 </h1>
 <Badge variant="outline" className="text-xs font-mono font-bold">
 {tour.destination}
 </Badge>
 {isSaving ? (
 <span className="flex items-center gap-1 text-xs text-muted-foreground font-mono">
 <Loader2 className="size-3 animate-spin motion-reduce:animate-none text-primary" /> Salvando...
 </span>
 ) : (
 <span className="flex items-center gap-1 text-xs text-emerald-600 font-mono">
 <Check className="size-3" /> Atualizado
 </span>
 )}
 </div>
 <p className="text-xs text-muted-foreground">
 Saída: {tour.departure_date} às {tour.departure_time} de {tour.departure_city} • Retorno: {tour.return_date}
 </p>
 </div>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <Button
 asChild
 variant="outline"
 className="rounded-lg text-xs font-bold gap-2 h-11 sm:h-11 px-4 sm:px-3 cursor-pointer"
 >
 <Link
 to={"/turismo/$id" as any}
 params={{ id: tour.id } as any}
 target="_blank"
 >
 <ExternalLink className="size-4 sm:size-3.5 text-primary" />
 <span>Ver Página Web</span>
 </Link>
 </Button>

 <Button
 asChild
 variant="outline"
 className="rounded-lg text-xs font-bold gap-2 h-11 sm:h-11 px-4 sm:px-3 cursor-pointer"
 >
 <Link
 to={"/workspace/turismo/grupos/$id/embarque" as any}
 params={{ id: tour.id } as any}
 >
 <UserCheck className="size-4 sm:size-3.5 text-emerald-600" />
 <span>Embarque</span>
 </Link>
 </Button>

 <Button
 type="button"
 variant="outline"
 onClick={() => setMagicLinkModalOpen(true)}
 className="rounded-lg text-xs font-bold gap-2 h-11 sm:h-11 px-4 sm:px-3 cursor-pointer"
 >
 <Link2 className="size-4 sm:size-3.5" />
 <span>Link Mágico</span>
 </Button>

 <Button
 type="button"
 variant="outline"
 disabled={isExportingManifest}
 onClick={handleExportManifest}
 className="rounded-lg text-xs font-bold gap-2 h-11 sm:h-11 px-4 sm:px-3 cursor-pointer"
 >
 <Download className="size-4 sm:size-3.5" />
 <span>{isExportingManifest ? "Gerando..." : "Manifesto ANTT (PDF)"}</span>
 </Button>
 </div>
 </div>

 {/* ── 2. ABAS DE GESTÃO DA VIAGEM ── */}
 <Tabs defaultValue="onibus" className="space-y-4">
 <TabsList className="waesy-tab-strip items-center justify-start gap-2 w-full max-w-full min-w-0 p-1 rounded-lg min-h-11 h-11 sm:h-10">
 <TabsTrigger value="onibus" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Bus className="size-3.5 shrink-0" />
 <span>Mapa do Ônibus</span>
 </TabsTrigger>
 <TabsTrigger value="hoteis" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Building className="size-3.5 shrink-0" />
 <span>Rooming List</span>
 </TabsTrigger>
 {tour.can_view_financials !== false && (
 <>
 <TabsTrigger value="orcamento" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <DollarSign className="size-3.5 shrink-0" />
 <span>Orçamento</span>
 </TabsTrigger>
 <TabsTrigger value="caixa" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Wallet className="size-3.5 shrink-0" />
 <span>Caixa da Viagem</span>
 </TabsTrigger>
 <TabsTrigger value="fechamento" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Calendar className="size-3.5 shrink-0" />
 <span>Fechamento Mensal</span>
 </TabsTrigger>
 </>
 )}
 <TabsTrigger value="transporte" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Settings className="size-3.5 shrink-0" />
 <span>Configurações</span>
 </TabsTrigger>
 <TabsTrigger value="conteudo" className="min-h-11 sm:min-h-9 text-xs rounded-lg font-bold gap-2 py-2 shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center">
 <Globe className="size-3.5 shrink-0" />
 <span>Conteúdo & Web</span>
 </TabsTrigger>
 </TabsList>

 {/* ABA 1: MAPA DO ÔNIBUS (100% OPERAÇÃO) */}
 <TabsContent value="onibus" className="space-y-4">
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
 className="h-11 min-h-11 px-3 text-xs font-bold gap-2 rounded-lg shrink-0"
 >
 <Bus className="size-4 text-primary" />
 <span>Trocar Veículo</span>
 </Button>
 }
 />
 </TabsContent>

 {/* ABA 2: ROOMING LIST DE HOTÉIS */}
 <TabsContent value="hoteis" className="space-y-4">
 <RoomingListManager rooms={tour.rooms} onRoomsChange={handleRoomsChange} tourTitle={tour.title} />
 </TabsContent>

 {tour.can_view_financials !== false && (
 <>
 {/* ABA 3: CUSTOS & FINANCEIRO */}
 <TabsContent value="orcamento" className="space-y-4">
 <GroupTourBudgetManager
 tourId={tour.id}
 tourPriceCents={tour.price_cents}
 totalSeats={tour.total_seats}
 passengersCount={occupiedSeats.length}
 />
 </TabsContent>

 {/* ABA 4: CAIXA EM TRÂNSITO DA VIAGEM */}
 <TabsContent value="caixa" className="space-y-4">
 <GroupTourCashLedger tourId={tour.id} storeId={tour.store_id || ""} />
 </TabsContent>

 {/* ABA 4B: FECHAMENTO MENSAL DA VIAGEM */}
 <TabsContent value="fechamento" className="space-y-4">
 <GroupTourMonthlyClosingPanel
 tourId={tour.id}
 defaultCompetenceMonth={tour.competence_month}
 />
 </TabsContent>
 </>
 )}

 {/* ABA 5: CONFIGURAÇÕES DA VIAGEM (MODAL, ASSENTOS & TRANSPORTE ANTT) */}
 <TabsContent value="transporte" className="space-y-6">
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
 <div className="p-6 rounded-lg bg-card border border-border/80 space-y-4 max-w-2xl">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h3 className="text-sm font-bold text-foreground">
 Identificação do Transporte Rodoviário (ANTT)
 </h3>
 <Button
 type="button"
 variant="outline"
 onClick={() => setFleetModalOpen(true)}
 className="h-11 min-h-11 px-3 text-xs font-bold gap-2 rounded-lg"
 >
 <Bus className="size-4 text-primary" />
 <span>Trocar Veículo da Frota</span>
 </Button>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
 <div className="space-y-1">
 <Label className="text-xs font-bold">Empresa de Fretamento</Label>
 <Input
 placeholder="Ex: Viação Catarinense"
 value={busCompany}
 onChange={(e) => setBusCompany(e.target.value)}
 className="h-10 text-xs rounded-lg"
 />
 </div>

 <div className="space-y-1">
 <Label className="text-xs font-bold">Placa do Ônibus</Label>
 <Input
 placeholder="ABC-1D23"
 value={busPlate}
 onChange={(e) => setBusPlate(e.target.value)}
 className="h-10 text-xs rounded-lg font-mono uppercase"
 />
 </div>

 <div className="space-y-1">
 <Label className="text-xs font-bold">Nome do Motorista Principal</Label>
 <Input
 placeholder="Nome completo"
 value={driverName}
 onChange={(e) => setDriverName(e.target.value)}
 className="h-10 text-xs rounded-lg"
 />
 </div>

 <div className="space-y-1">
 <Label className="text-xs font-bold">Telefone do Motorista</Label>
 <Input
 placeholder="(49) 99999-9999"
 value={driverPhone}
 onChange={(e) => setDriverPhone(e.target.value)}
 className="h-10 text-xs rounded-lg"
 />
 </div>
 </div>

            <Button
              type="button"
              onClick={handleSaveOperational}
              className="h-11 sm:h-10 px-5 rounded-lg text-xs font-bold bg-foreground text-background cursor-pointer shadow-xs"
            >
              Salvar Dados do Transporte
            </Button>
 </div>
 </TabsContent>

 {/* ABA 6: CONTEÚDO EDITORIAL & PÁGINA WEB */}
 <TabsContent value="conteudo" className="space-y-4">
   <GroupTourContentEditor tour={tour} onTourUpdated={setTour} />
 </TabsContent>
 </Tabs>

 {/* ── 3. VISUALIZADOR OCULTO PARA EXPORTAÇÃO DO MANIFESTO ANTT ── */}
 <div className="hidden">
 <div id="manifesto-antt-view" className="p-10 bg-card text-slate-900 font-sans space-y-6">
 <div className="text-center pb-4 border-b-2 border-slate-900 space-y-1">
 <span className="text-xs font-mono font-bold uppercase tracking-widest text-slate-500">
 Agência Nacional de Transportes Terrestres (ANTT) / DER
 </span>
 <h1 className="text-xl font-semibold uppercase text-slate-900">
 Manifesto de Passageiros
 </h1>
 <p className="text-xs font-mono text-slate-600">
 Viagem: {tour.title} • Origem: {tour.departure_city} → Destino: {tour.destination}
 </p>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
 <div>
 <span className="text-slate-500 block text-xs">Data e Hora Saída:</span>
 <strong>{tour.departure_date} às {tour.departure_time}</strong>
 </div>
 <div>
 <span className="text-slate-500 block text-xs">Empresa / Placa:</span>
 <strong>{busCompany || "A Definir"} ({busPlate || "S/ Placa"})</strong>
 </div>
 <div>
 <span className="text-slate-500 block text-xs">Motorista:</span>
 <strong>{driverName || "A Definir"}</strong>
 </div>
 </div>

 <table className="w-full text-xs text-left border border-slate-200">
 <thead className="bg-slate-100 font-bold border-b border-slate-200 text-xs uppercase font-mono">
 <tr>
 <th className="p-2 border-r">Poltrona</th>
 <th className="p-2 border-r">Nome Completo do Passageiro</th>
 <th className="p-2 border-r">Documento (RG/CPF)</th>
 <th className="p-2 border-r">Telefone</th>
 <th className="p-2">Local de Embarque</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200">
 {occupiedSeats.map((s) => (
 <tr key={s.seat_number} className="text-slate-800">
 <td className="p-2 font-mono font-bold border-r text-center">#{s.seat_number}</td>
 <td className="p-2 font-bold border-r">{s.passenger_name}</td>
 <td className="p-2 font-mono border-r">{s.passenger_document || "-"}</td>
 <td className="p-2 font-mono border-r">{s.passenger_phone || "-"}</td>
 <td className="p-2">{s.boarding_point || tour.departure_city}</td>
 </tr>
 ))}
 </tbody>
 </table>

 <div className="pt-6 border-t border-slate-200 flex justify-between text-xs text-slate-500 font-mono">
 <span>Total de Passageiros Embarcados: {occupiedSeats.length}</span>
 <span>Documento emitido digitalmente pela plataforma Waesy</span>
 </div>
 </div>
 </div>

 {/* ── 4. MODAL DE GERAR LINK MÁGICO ── */}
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
