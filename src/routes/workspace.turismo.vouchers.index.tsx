import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Plus, Plane, Building2, Car, Ticket, Shield, MapPin, CheckCircle2, Smartphone, Layers, Globe, Lock, Unlock } from "lucide-react";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { OperatorVoucherImportSheet } from "@/components/tourism/vouchers/operator-voucher-import-sheet";
import { toast } from "sonner";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { listTravelVouchers, createTravelVoucher, createDraftVoucherForStudio, duplicateTravelVoucher, deleteTravelVoucher, toggleVoucherClientReleaseFn } from "@/services/travel-vouchers.functions";
import { VOUCHER_TYPE_LABELS, type VoucherType } from "@/types/travel-vouchers";
import { MultimodalOcrUploader } from "@/components/documents/multimodal-ocr-uploader";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/turismo/vouchers/")({
  head: () => ({
    meta: [{ title: "Vouchers | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
      const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
      return { store };
    } catch (err) {
      console.error("[loader:workspace.turismo.vouchers.index] Unhandled loader error:", err);
      return { store: null };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Vouchers de Viagem"
      toolDescription="A emissão e gestão de vouchers turísticos é exclusiva para agências de turismo."
    >
      <WorkspaceVouchersPage />
    </NicheOperationalGuard>
  ),
});

export default function WorkspaceVouchersPage() {
  const navigate = useNavigate();
  const { store } = ((Route.useLoaderData?.() as any) || {});
  const storeId = store?.id || "";

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState("all");
  const [isMetricsOpen, setIsMetricsOpen] = useState(false);
  const [isCreatingStudio, setIsCreatingStudio] = useState(false);
  const [isImportVoucherOpen, setIsImportVoucherOpen] = useState(false);
  const [isUniversalOcrOpen, setIsUniversalOcrOpen] = useState(false);

  const handleCreateAndOpenStudio = async () => {
    try {
      setIsCreatingStudio(true);
      const created = await createDraftVoucherForStudio({
        data: { store_id: storeId || undefined, voucher_type: "package" },
      });
      navigate({ to: "/workspace/turismo/vouchers/$id", params: { id: created.id } });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar novo voucher.");
    } finally {
      setIsCreatingStudio(false);
    }
  };

  const {
    data: vouchers = [],
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ["travel-vouchers", storeId, selectedType],
    enabled: Boolean(storeId),
    queryFn: () =>
      listTravelVouchers({
        data: { store_id: storeId, type: selectedType },
      }),
  });

  const filtered = vouchers.filter(
    (v: any) =>
      v.passenger_name?.toLowerCase().includes(search.toLowerCase()) ||
      v.voucher_number?.toLowerCase().includes(search.toLowerCase()) ||
      v.title?.toLowerCase().includes(search.toLowerCase())
  );

  const flightVouchersCount = vouchers.filter(
    (v: any) => v.voucher_type === "flight"
  ).length;
  const hotelVouchersCount = vouchers.filter(
    (v: any) => v.voucher_type === "hotel"
  ).length;
  const transferVouchersCount = vouchers.filter(
    (v: any) => v.voucher_type === "transfer"
  ).length;

  const metricsItems: MetricCardItem[] = [
    {
      label: "Total de Vouchers",
      value: `${vouchers.length} emitidos`,
      description: "Documentos e bilhetes gerados pela agência",
    },
    {
      label: "Passagens Aéreas",
      value: `${flightVouchersCount} vouchers`,
      description: "Cartões de embarque com código localizador",
    },
    {
      label: "Hotéis e Resorts",
      value: `${hotelVouchersCount} vouchers`,
      description: "Confirmações de hospedagem e pensão",
    },
    {
      label: "Transfers e Receptivos",
      value: `${transferVouchersCount} vouchers`,
      description: "Vouchers de transporte e passeios locais",
    },
  ];

  const handleDelete = async (id: string, num?: string) => {
    try {
      await deleteTravelVoucher({ data: { id } });
      toast.success(`Voucher ${num ? num + " " : ""}removido com sucesso!`);
      refetch();
    } catch (err: any) {
      toast.error("Erro ao remover voucher: " + err?.message);
    }
  };

  const handleToggleClientRelease = async (v: any) => {
    const currentlyReleased = Boolean(v.is_released_to_client);
    const nextReleased = !currentlyReleased;
    try {
      await toggleVoucherClientReleaseFn({
        data: {
          voucherId: v.id,
          sourceTable: v.source_table === "tourism_vouchers" ? "tourism_vouchers" : "travel_vouchers",
          tripId: v.trip_id || null,
          released: nextReleased,
          storeId: storeId || undefined,
        },
      });
      toast.success(
        nextReleased
          ? "Voucher liberado no App do Cliente."
          : "Voucher ocultado do App do Cliente.",
      );
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alterar liberação do voucher.");
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const cloned = await duplicateTravelVoucher({ data: { id } });
      toast.success(`Voucher ${cloned.voucher_number} duplicado com sucesso!`);
      refetch();
    } catch (err: any) {
      toast.error("Erro ao duplicar voucher: " + err?.message);
    }
  };

  const handleSaveExtractedVoucherToDb = async (extracted: any) => {
    try {
      const flightSegments = Array.isArray(extracted.flightSegments) && extracted.flightSegments.length > 0
        ? extracted.flightSegments
        : [];
      const flights = (extracted.sections || []).filter((s: any) => s.type === "flight");
      const hotels = (extracted.sections || []).filter((s: any) => s.type === "hotel");
      const transfers = (extracted.sections || []).filter((s: any) => s.type === "transport");

      const voucherType =
        flightSegments.length > 0 || flights.length > 0
          ? "flight"
          : extracted.hotel || hotels.length > 0
            ? "hotel"
            : transfers.length > 0
              ? "transfer"
              : "other";

      const primarySegment = flightSegments[0];
      const flightPayload = primarySegment
        ? {
            airline: primarySegment.airline || "Cia Aérea",
            flightNumber: primarySegment.flightNumber || "",
            origin: primarySegment.origin || "",
            destination: primarySegment.destination || "",
            departureDate: extracted.dates?.departure || "",
            departureTime: primarySegment.departureTime || "",
            arrivalTime: primarySegment.arrivalTime || "",
            locator: primarySegment.locator || extracted.code || "",
            segments: flightSegments.length > 1 ? flightSegments : undefined,
          }
        : flights[0]
          ? {
              airline: flights[0].title?.split("·")[0]?.trim() || "Cia Aérea",
              flightNumber: flights[0].title?.split("·")[1]?.trim() || "",
              origin: flights[0].subtitle?.split("->")[0]?.trim() || "",
              destination: flights[0].subtitle?.split("->")[1]?.trim() || "",
              departureDate: extracted.dates?.departure || "",
              locator: extracted.code || "",
            }
          : {};

      const hotelPayload = extracted.hotel
        ? {
            hotelName: extracted.hotel.name || extracted.title,
            address: extracted.hotel.address,
            checkIn: extracted.hotel.checkIn,
            checkInDate: extracted.hotel.checkIn,
            checkOut: extracted.hotel.checkOut,
            checkOutDate: extracted.hotel.checkOut,
            confirmationCode: extracted.code || "",
          }
        : hotels[0]
          ? {
              hotelName: hotels[0].title,
              address: hotels[0].subtitle,
              checkIn: extracted.dates?.departure || "",
              checkInDate: extracted.dates?.departure || "",
              checkOut: extracted.dates?.return || "",
              checkOutDate: extracted.dates?.return || "",
              confirmationCode: extracted.code || "",
            }
          : {};

      const transferPayload = transfers[0]
        ? {
            pickupLocation: transfers[0].title?.split("->")[0]?.trim() || "",
            dropoffLocation: transfers[0].title?.split("->")[1]?.trim() || "",
          }
        : {};

      const extractedHotels = Array.isArray(extracted.hotels) && extracted.hotels.length > 0
        ? extracted.hotels.map((h: any) => ({
            hotelName: h.name || h.hotelName || extracted.title,
            city: h.city || "",
            address: h.address || "",
            checkIn: h.checkIn || h.checkin || "",
            checkInDate: h.checkIn || h.checkin || "",
            checkOut: h.checkOut || h.checkout || "",
            checkOutDate: h.checkOut || h.checkout || "",
            nights: h.nights || undefined,
            roomType: h.roomType || "",
            boardBasis: h.mealPlan || "",
            confirmationCode: h.confirmation || extracted.code || "",
          }))
        : Object.keys(hotelPayload).length > 0
          ? [hotelPayload]
          : [];

      const extractedTransfers = Array.isArray(extracted.transfers) && extracted.transfers.length > 0
        ? extracted.transfers.map((t: any) => ({
            name: t.name || t.type || "Transfer",
            type: t.type || "",
            pickupLocation: t.origin || "",
            dropoffLocation: t.destination || "",
            date: t.date || "",
            pickupTime: t.pickupTime || "",
            vehicleType: t.vehicle || "",
          }))
        : Object.keys(transferPayload).length > 0
          ? [transferPayload]
          : [];

      const extractedTours = Array.isArray(extracted.tours) && extracted.tours.length > 0
        ? extracted.tours
        : (extracted.sections || []).filter((s: any) => s.type === "tour").map((s: any) => ({ title: s.title, location: s.subtitle }));

      const extractedItinerary = Array.isArray(extracted.itinerary_days) ? extracted.itinerary_days : [];

      const resolvedVoucherType =
        extractedItinerary.length > 1 ||
        extractedHotels.length > 1 ||
        extractedTransfers.length > 1 ||
        (flightSegments.length > 0 && extractedHotels.length > 0)
          ? "package"
          : voucherType;

      const passengers = Array.isArray(extracted.participants) && extracted.participants.length > 0
        ? extracted.participants.filter(Boolean)
        : [extracted.clientName || "Passageiro Principal"];

      let firstCreatedId: string | null = null;
      for (const pax of passengers) {
        const created = await createTravelVoucher({
          data: {
            store_id: storeId,
            voucher_type: resolvedVoucherType as any,
            title: `${extracted.title || "Voucher de Viagem"} — ${pax}`,
            passenger_name: pax,
            passenger_document: extracted.clientDocument || null,
            flight_data: flightPayload,
            hotel_data: extractedHotels[0] || hotelPayload,
            transfer_data: extractedTransfers[0] || transferPayload,
            passengers_data: passengers.map((name: string) => ({ name })),
            flights_data: flightSegments.length > 0 ? flightSegments : (Object.keys(flightPayload).length > 0 ? [flightPayload] : []),
            hotels_data: extractedHotels,
            transfers_data: extractedTransfers,
            tours_data: extractedTours,
            itinerary_data: extractedItinerary,
            observations: extracted.observations || null,
          },
        });
        if (!firstCreatedId && created?.id) firstCreatedId = created.id;
      }

      toast.success(`${passengers.length} voucher(s) processado(s) e registrado(s)!`);
      setIsUniversalOcrOpen(false);
      if (firstCreatedId) {
        navigate({ to: "/workspace/turismo/vouchers/$id", params: { id: firstCreatedId } });
      } else {
        refetch();
      }
    } catch (err: any) {
      toast.error("Erro ao registrar voucher: " + err?.message);
      throw err;
    }
  };

  const TABS = [
    { id: "all", label: "Todos os Vouchers", icon: Ticket, count: vouchers.length },
    { id: "flight", label: "Aéreos e Voos", icon: Plane, count: flightVouchersCount },
    { id: "hotel", label: "Hospedagens", icon: Building2, count: hotelVouchersCount },
    { id: "transfer", label: "Transfers", icon: Car, count: transferVouchersCount },
  ];

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── 1. TOOLBAR CANÔNICA PADRÃO Waesy ── */}
      <WorkspaceCanonicalToolbar
        tabs={TABS}
        activeTab={selectedType}
        onTabChange={(id) => setSelectedType(id)}
        searchPlaceholder="Buscar por passageiro, destino ou nº do voucher..."
        searchValue={search}
        onSearchChange={setSearch}
        onOpenDashboard={() => setIsMetricsOpen(true)}
        dashboardLabel="Métricas"
        primaryAction={{
          label: "Importar Operadora (OCR)",
          icon: FileText,
          onClick: () => setIsImportVoucherOpen(true),
        }}
        secondaryActions={[
          {
            label: "Scanner 9:16 (IA)",
            icon: Smartphone,
            onClick: () => setIsUniversalOcrOpen(true),
          },
          {
            label: isCreatingStudio ? "Abrindo Studio..." : "Novo Voucher (Studio)",
            icon: Plus,
            onClick: () => void handleCreateAndOpenStudio(),
          },
        ]}
      />

      {/* ── 2. GRID OPERACIONAL DE VOUCHERS ── */}
      {isLoading ? (
        <div className="waesy-card-grid gap-4" aria-label="Carregando vouchers">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="p-5 rounded-lg border border-border/70 bg-card space-y-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-20 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-lg border border-dashed border-border/70 bg-card space-y-3">
          <FileText className="size-8 text-muted-foreground mx-auto" />
          <p className="text-sm font-bold text-foreground">Nenhum voucher emitido no momento</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Emita cartões de embarque aéreos, vouchers de hotelaria e transfers para seus passageiros.
          </p>
          <Button
            size="default"
            disabled={isCreatingStudio}
            onClick={() => void handleCreateAndOpenStudio()}
            className="h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer"
          >
            <Plus className="size-4 sm:size-3.5" />
            <span>Emitir Primeiro Voucher</span>
          </Button>
        </div>
      ) : (
        <div className="waesy-card-grid gap-4">
          {filtered.map((v) => (
            <div
              key={v.id}
              className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 hover:border-foreground/20 transition-colors flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground/75 font-mono text-muted-foreground font-bold">
                      {v.voucher_number}
                    </span>
                    <h3 className="text-sm font-bold text-foreground leading-tight">
                      {v.passenger_name}
                    </h3>
                  </div>
                  <Badge variant="outline" className="text-xs text-muted-foreground/75 uppercase font-mono font-semibold">
                    {VOUCHER_TYPE_LABELS[v.voucher_type as VoucherType]?.split("/")[0] || v.voucher_type}
                  </Badge>
                </div>

                <p className="text-xs text-muted-foreground font-medium line-clamp-2">
                  {v.title}
                </p>

                {v.voucher_type === "flight" && v.flight_data && (
                  <div className="p-3 rounded-lg bg-sky-500/10 text-xs space-y-1">
                    <p className="font-bold text-sky-700 dark:text-sky-400 flex items-center gap-2">
                      <Plane className="size-3.5 shrink-0" />
                      <span>{v.flight_data.airline || "Cia Aérea"} ({v.flight_data.origin || "ORIG"} → {v.flight_data.destination || "DEST"})</span>
                    </p>
                    <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                      <span>Voo: {v.flight_data.flightNumber || "-"}</span>
                      <span>Assento: {v.flight_data.seat || "-"}</span>
                    </div>
                  </div>
                )}

                {v.voucher_type === "hotel" && v.hotel_data && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 text-xs space-y-1">
                    <p className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                      <Building2 className="size-3.5 shrink-0" />
                      <span>{v.hotel_data.hotelName || "Hotel / Resort"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[v.hotel_data.roomType, v.hotel_data.boardBasis].filter(Boolean).join(" · ") || "Acomodação conforme reserva"}
                    </p>
                  </div>
                )}

                {v.voucher_type === "transfer" && v.transfer_data && (
                  <div className="p-3 rounded-lg bg-purple-500/10 text-xs space-y-1">
                    <p className="font-bold text-purple-700 dark:text-purple-400 flex items-center gap-2">
                      <Car className="size-3.5 shrink-0" />
                      <span>{v.transfer_data.pickupLocation || "Origem"} → {v.transfer_data.dropoffLocation || "Destino"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {v.transfer_data.vehicleType || "Veículo Executivo"}
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-border/50 pt-3 flex items-center gap-2 justify-between text-xs flex-wrap">
                <div className="flex items-center gap-2 flex-1 flex-wrap">
                  <Button
                    type="button"
                    onClick={() => navigate({ to: "/workspace/turismo/vouchers/$id", params: { id: v.id } })}
                    className="h-11 px-3 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                    title="Abrir no Voucher Studio"
                  >
                    <Layers className="size-4" />
                    <span>Abrir Studio</span>
                  </Button>

                  <Button
                    type="button"
                    variant={v.is_released_to_client ? "secondary" : "outline"}
                    onClick={() => void handleToggleClientRelease(v)}
                    className="h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                    title={
                      v.is_released_to_client
                        ? "Clique para ocultar este voucher do App do Cliente"
                        : "Clique para liberar este voucher no App do Cliente"
                    }
                  >
                    {v.is_released_to_client ? (
                      <>
                        <Unlock className="size-4 text-emerald-600" />
                        <span>Liberado</span>
                      </>
                    ) : (
                      <>
                        <Lock className="size-4 text-muted-foreground" />
                        <span>Liberar</span>
                      </>
                    )}
                  </Button>

                  {v.public_token && (
                    <Button
                      asChild
                      variant="outline"
                      className="h-11 px-3 rounded-lg text-xs font-bold gap-2 border-border/70 cursor-pointer"
                    >
                      <a href={`/voucher/${v.public_token}`} target="_blank" rel="noopener noreferrer">
                        <Globe className="size-4" />
                        <span>Web</span>
                      </a>
                    </Button>
                  )}
                </div>

                <CrudActionsMenu
                  entityName="Voucher"
                  onEdit={() => navigate({ to: "/workspace/turismo/vouchers/$id", params: { id: v.id } })}
                  onDuplicate={() => handleDuplicate(v.id)}
                  onDelete={() => handleDelete(v.id, v.voucher_number)}
                  deleteConfirmTitle={`Excluir voucher ${v.voucher_number}?`}
                  deleteConfirmDescription="Esta ação removerá permanentemente o voucher operacional emitido."
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── 3. SHEET DE IMPORTAÇÃO DE VOUCHER DE OPERADORA (OCR) ── */}
      <OperatorVoucherImportSheet
        open={isImportVoucherOpen}
        onOpenChange={setIsImportVoucherOpen}
        storeId={storeId}
        onSuccess={() => refetch()}
      />

      {/* ── 3.1 MODAL DE SCANNER MULTIMODAL OCR (IA) ── */}
      <Dialog open={isUniversalOcrOpen} onOpenChange={setIsUniversalOcrOpen}>
        <DialogContent className="max-w-3xl max-h-dvh overflow-y-auto p-4 sm:p-6 rounded-lg bg-background border border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Smartphone className="size-4 text-primary" />
              <span>Scanner Multimodal de Documentos & Vouchers (IA)</span>
            </DialogTitle>
          </DialogHeader>
          <div className="pt-2">
            <MultimodalOcrUploader
              nicheHint="tourism"
              showPreviewModal={true}
              onSaveToDatabase={handleSaveExtractedVoucherToDb}
              onExtracted={() => {
                refetch();
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* ── 4. DASHBOARD SHEET DE MÉTRICAS ── */}
      <WorkspaceDashboardSheet
        isOpen={isMetricsOpen}
        onClose={() => setIsMetricsOpen(false)}
        title="Vouchers"
        subtitle="Auditoria de Vouchers"
        metrics={metricsItems}
      />
    </div>
  );
}
