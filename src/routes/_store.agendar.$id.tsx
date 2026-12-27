import { useIsDesktop } from "@/hooks/use-mobile";
import { BookingDetailMobile } from "@/components/booking/booking-detail-mobile";
import { BookingDetailDesktop } from "@/components/booking/booking-detail-desktop";
import { BookingDrawerSheet } from "@/components/booking/booking-drawer-sheet";
import type { BookingDepositResolution } from "@/lib/billing-recurrence";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Clock, CalendarDots, ArrowLeft, Storefront, CheckCircle, WarningCircle, Star, ShieldCheck, Phone, User, CaretRight, CircleNotch, Ticket, CreditCard, QrCode, Money, MapPin, WhatsappLogo, Check, ArrowRight, ChatCircleDots, ArrowSquareOut, SlidersHorizontal } from "@phosphor-icons/react";
import { toast } from "sonner";
import { getBookingServiceById, getAvailableSlots, createAppointment, listMyPassesForService, listPublicStoreResources, resolveHomeServiceDistanceAndFee } from "@/services/booking.functions";
import { ContentActionsMenu } from "@/components/common/content-actions-menu";
import { cn } from "@/lib/utils";
import { buildBookingServiceSeoHead } from "@/lib/seo/universal-seo-head";
import { getBookingCategoryLabelFromSsot } from "@/lib/niches/niche-ssot";
import { calculateHomeServiceTravelFeeCents } from "@/lib/booking/home-service-rules";

export const Route = createFileRoute("/_store/agendar/$id")({
  head: ({ loaderData }) => buildBookingServiceSeoHead(loaderData),
  loader: async ({ params }: { params: { id: string } }) => {
    try {
      return await getBookingServiceById({ data: { id: params.id } });
    } catch (err) {
      console.error("[loader:_store.agendar.$id] Unhandled loader error:", err);
      return null as any;
    }
  },
  errorComponent: ServiceDetailErrorComponent,
  component: ServiceDetailPage,
});

function ServiceDetailErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center space-y-4">
      <div className="inline-flex size-16 items-center justify-center rounded-lg bg-destructive/10 text-destructive mb-2">
        <WarningCircle size={32} />
      </div>
      <h2 className="text-2xl font-bold text-foreground">Não foi possível carregar o serviço</h2>
      <p className="text-sm text-muted-foreground max-w-md mx-auto">
        {error?.message || "Ocorreu uma instabilidade momentânea ao carregar os dados deste serviço."}
      </p>
      <div className="flex items-center justify-center gap-3">
        <Button onClick={reset} className="rounded-lg font-bold">
          Tentar Novamente
        </Button>
        <Button asChild variant="outline" className="rounded-lg font-bold">
          <Link to="/agendar">Voltar para Serviços</Link>
        </Button>
      </div>
    </div>
  );
}

function ServiceDetailPage() {
  const service = Route.useLoaderData();
  const queryClient = useQueryClient();

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedPassId, setSelectedPassId] = useState<string | null>(null);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [selectedModality, setSelectedModality] = useState<"in_store" | "at_home" | "online">(
    () => (service?.modality === "at_home" || service?.modality === "online" ? service.modality : "in_store"),
  );
  const [serviceAddressStreet, setServiceAddressStreet] = useState("");
  const [serviceAddressNeighborhood, setServiceAddressNeighborhood] = useState("");
  const [serviceZipCode, setServiceZipCode] = useState("");
  const [clientCoords, setClientCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [distanceVerificationLabel, setDistanceVerificationLabel] = useState<string | null>(null);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);
  const [distanceKm, setDistanceKm] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [confirmedDeposit, setConfirmedDeposit] = useState<BookingDepositResolution | null>(null);

  // 0. Recursos / Profissionais da loja (filtrados pelos vínculos do serviço quando configurados)
  const { data: rawStoreResources } = useQuery({
    queryKey: ["store-resources", service?.store_id],
    queryFn: () => listPublicStoreResources({ data: { store_id: service?.store_id || "" } }),
    enabled: Boolean(service?.store_id),
  });
  const allowedResourceIds: string[] = Array.isArray(service?.allowed_resource_ids)
    ? service.allowed_resource_ids
    : [];
  const storeResources =
    allowedResourceIds.length > 0 && Array.isArray(rawStoreResources)
      ? rawStoreResources.filter((r: any) => allowedResourceIds.includes(r.id))
      : rawStoreResources;

  // 1. Horários disponíveis para a data e modalidade selecionadas
  const { data: slotsResult, isLoading: isLoadingSlots } = useQuery({
    queryKey: ["service-slots", service?.id, selectedDate, selectedResourceId, selectedModality],
    queryFn: () =>
      getAvailableSlots({
        data: {
          service_id: service?.id || "",
          date: selectedDate,
          resource_id: selectedResourceId || undefined,
          modality: selectedModality,
        },
      }),
    enabled: Boolean(isBookingOpen && service?.id && selectedDate),
  });

  const slots = slotsResult?.data || [];

  // 2. Passes de sessões do usuário
  const { data: activePasses } = useQuery({
    queryKey: ["my-service-passes", service?.id],
    queryFn: () => listMyPassesForService({ data: { service_id: service?.id || "" } }),
    enabled: Boolean(isBookingOpen && service?.id),
  });

  const appointmentMutation = useMutation({
    mutationFn: () => {
      const scheduledIso = selectedSlot
        ? selectedSlot
        : new Date(selectedDate + "T14:00:00.000Z").toISOString();

      const parsedDistanceKm =
        selectedModality === "at_home" && distanceKm.trim() !== ""
          ? Math.max(0, Number(distanceKm.replace(",", ".")))
          : null;
      return createAppointment({
        data: {
          service_id: service?.id || "",
          guest_name: guestName,
          guest_phone: guestPhone,
          scheduled_at: scheduledIso,
          notes: notes || undefined,
          pass_id: selectedPassId || undefined,
          resource_id: selectedResourceId || undefined,
          modality: selectedModality,
          service_address:
            selectedModality === "at_home" &&
            (serviceAddressStreet.trim() || serviceAddressNeighborhood.trim() || serviceZipCode.trim())
              ? {
                  street: serviceAddressStreet.trim() || undefined,
                  neighborhood: serviceAddressNeighborhood.trim() || undefined,
                  zip_code: serviceZipCode.replace(/\D/g, "") || undefined,
                }
              : null,
          distance_km: parsedDistanceKm,
          client_lat: selectedModality === "at_home" ? (clientCoords?.lat ?? null) : null,
          client_lng: selectedModality === "at_home" ? (clientCoords?.lng ?? null) : null,
        },
      });
    },
    onSuccess: (res: any) => {
      const serverDeposit = (res?.deposit as BookingDepositResolution | undefined) || null;
      setConfirmedDeposit(serverDeposit);
      setIsSuccess(true);
      toast.success(
        selectedPassId
          ? "Agendamento confirmado usando seu pacote de sessões!"
          : serverDeposit?.requiresDeposit
            ? "Horário pré-reservado! Conclua o sinal para confirmar."
            : "Horário reservado com sucesso!"
      );
      queryClient.invalidateQueries({ queryKey: ["my-service-passes"] });
      if (service?.id) {
        queryClient.invalidateQueries({ queryKey: ["service-slots", service.id, selectedDate] });
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível confirmar o agendamento.");
    },
  });

  if (!service) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center space-y-4">
        <div className="inline-flex size-16 items-center justify-center rounded-lg bg-muted text-muted-foreground mb-2">
          <WarningCircle size={32} />
        </div>
        <h2 className="text-2xl font-bold text-foreground">Serviço não encontrado</h2>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          O serviço solicitado não está disponível ou foi arquivado pelo estabelecimento.
        </p>
        <Button asChild className="rounded-lg font-bold" variant="outline">
          <Link to="/agendar">
            <ArrowLeft size={16} weight="bold" className="mr-2" />
            Voltar para Serviços e Agendamentos
          </Link>
        </Button>
      </div>
    );
  }

  const handleStartBooking = () => {
    setIsBookingOpen(true);
    setIsSuccess(false);
    setConfirmedDeposit(null);
  };

  const handleSubmitBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName || !guestPhone) {
      toast.error("Preencha seu nome e telefone WhatsApp para confirmação.");
      return;
    }
    if (!selectedSlot && slots.length > 0) {
      toast.error("Selecione um horário disponível para o agendamento.");
      return;
    }
    appointmentMutation.mutate();
  };

  const categoryLabel = getBookingCategoryLabelFromSsot(service.category);
  const store = service.stores;
  const storeSettings = (store?.settings as any) || {};
  const storeCity = storeSettings.address?.city || storeSettings.address_city || "Cidade não informada";
  const storeAddress = storeSettings.address?.street
    ? `${storeSettings.address.street}, ${storeSettings.address.number || "s/n"} - ${storeSettings.address.neighborhood || ""}`
    : "Atendimento no estabelecimento parceiro";
  const storePhone = storeSettings.phone || storeSettings.whatsapp || "";

  // Próximos 7 dias para seleção rápida
  const nextDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().split("T")[0];
    const weekday = d.toLocaleDateString("pt-BR", { weekday: "short" }).toUpperCase();
    const dayNum = d.getDate();
    return { iso, weekday, dayNum, isToday: i === 0 };
  });

  const targetGenderLabel =
    service.gender_target === "male"
      ? "Público Masculino"
      : service.gender_target === "female"
      ? "Público Feminino"
      : "Unissex (Todos os Públicos)";

  const isDesktop = useIsDesktop(1024);

  const handleValidateCep = async () => {
    const clean = serviceZipCode.replace(/\D/g, "");
    if (clean.length !== 8 || !service?.id) {
      toast.error("Informe um CEP válido com 8 dígitos.");
      return;
    }
    setIsResolvingLocation(true);
    try {
      const res = await resolveHomeServiceDistanceAndFee({
        data: {
          service_id: service.id,
          resource_id: selectedResourceId || null,
          zip_code: clean,
          estimated_distance_km: Number(distanceKm.replace(",", ".")) || null,
        },
      });
      if (res.resolvedAddress?.street) setServiceAddressStreet(res.resolvedAddress.street);
      if (res.resolvedAddress?.neighborhood) setServiceAddressNeighborhood(res.resolvedAddress.neighborhood);
      if (res.clientLat != null && res.clientLng != null) {
        setClientCoords({ lat: res.clientLat, lng: res.clientLng });
      }
      setDistanceKm(String(res.distanceKm));
      const travelTag = res.durationMinutes ? ` · ~${res.durationMinutes} min` : "";
      const engineTag = res.routingEngine === "osrm" ? "OSM/OSRM" : "Haversine";
      setDistanceVerificationLabel(
        res.distanceSource === "geocoded"
          ? `CEP validado (${engineTag}) · ${res.distanceKm} km${travelTag}`
          : `Estimativa · ${res.distanceKm} km${travelTag}`,
      );
      toast.success("CEP validado com sucesso.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível validar este CEP.");
    } finally {
      setIsResolvingLocation(false);
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation || !service?.id) {
      toast.error("GPS indisponível neste navegador.");
      return;
    }
    setIsResolvingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setClientCoords({ lat, lng });
          const res = await resolveHomeServiceDistanceAndFee({
            data: {
              service_id: service.id,
              resource_id: selectedResourceId || null,
              client_lat: lat,
              client_lng: lng,
            },
          });
          setDistanceKm(String(res.distanceKm));
          const travelTag = res.durationMinutes ? ` · ~${res.durationMinutes} min` : "";
          const engineTag = res.routingEngine === "osrm" ? "OSM/OSRM" : "Haversine";
          setDistanceVerificationLabel(`GPS verificado (${engineTag}) · ${res.distanceKm} km${travelTag}`);
          toast.success("Localização GPS aplicada.");
        } catch (err: any) {
          toast.error(err?.message || "Erro ao calcular distância pelo GPS.");
        } finally {
          setIsResolvingLocation(false);
        }
      },
      () => {
        setIsResolvingLocation(false);
        toast.error("Permissão de GPS negada.");
      },
    );
  };

  const travelFeeResult =
    selectedModality === "at_home"
      ? calculateHomeServiceTravelFeeCents({
          distanceKm: Number(distanceKm.replace(",", ".")) || 0,
          orderSubtotalCents: Number(service?.price_cents || 0),
          storePolicy: storeSettings.home_service || {},
          serviceOverride: {
            travel_fee_cents: service?.travel_fee_cents ?? null,
            travel_fee_per_km_cents: service?.travel_fee_per_km_cents ?? null,
            travel_radius_km: service?.travel_radius_km ?? null,
          },
          professionalOverride:
            selectedResourceId && Array.isArray(storeResources)
              ? (storeResources.find((r: any) => r.id === selectedResourceId) as any) || null
              : null,
        })
      : { allowed: true, feeCents: 0, appliedSource: "fixed" as const, appliedOwner: "store" as const };

  return (
    <>
      {isDesktop ? (
        <BookingDetailDesktop
          service={service}
          categoryLabel={categoryLabel}
          targetGenderLabel={targetGenderLabel}
          store={store}
          storeAddress={storeAddress}
          storeCity={storeCity}
          storePhone={storePhone}
          onStartBooking={handleStartBooking}
        />
      ) : (
        <BookingDetailMobile
          service={service}
          categoryLabel={categoryLabel}
          targetGenderLabel={targetGenderLabel}
          store={store}
          storeAddress={storeAddress}
          storeCity={storeCity}
          storePhone={storePhone}
          onStartBooking={handleStartBooking}
        />
      )}

      <BookingDrawerSheet
        isOpen={isBookingOpen}
        onOpenChange={setIsBookingOpen}
        service={service}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        nextDays={nextDays}
        resources={storeResources || []}
        selectedResourceId={selectedResourceId}
        setSelectedResourceId={setSelectedResourceId}
        slots={slots}
        isLoadingSlots={isLoadingSlots}
        selectedSlot={selectedSlot}
        setSelectedSlot={setSelectedSlot}
        activePasses={activePasses}
        selectedPassId={selectedPassId}
        setSelectedPassId={setSelectedPassId}
        guestName={guestName}
        setGuestName={setGuestName}
        guestPhone={guestPhone}
        setGuestPhone={setGuestPhone}
        notes={notes}
        setNotes={setNotes}
        isSuccess={isSuccess}
        onSubmit={handleSubmitBooking}
        isPending={appointmentMutation.isPending}
        storePaymentPolicy={storeSettings.service_payment_policy || null}
        storeDepositPercent={
          storeSettings.service_deposit_percentage != null
            ? Number(storeSettings.service_deposit_percentage)
            : null
        }
        storePhone={storePhone || null}
        confirmedDeposit={confirmedDeposit}
        selectedModality={selectedModality}
        setSelectedModality={setSelectedModality}
        serviceAddressStreet={serviceAddressStreet}
        setServiceAddressStreet={setServiceAddressStreet}
        serviceAddressNeighborhood={serviceAddressNeighborhood}
        setServiceAddressNeighborhood={setServiceAddressNeighborhood}
        distanceKm={distanceKm}
        setDistanceKm={setDistanceKm}
        estimatedTravelFeeCents={travelFeeResult.feeCents}
        travelFeeAllowed={travelFeeResult.allowed}
        travelFeeReason={travelFeeResult.reason || null}
        travelFeeSource={travelFeeResult.appliedSource}
        serviceZipCode={serviceZipCode}
        setServiceZipCode={setServiceZipCode}
        onValidateCep={() => void handleValidateCep()}
        onUseGps={handleUseGps}
        isResolvingLocation={isResolvingLocation}
        distanceVerificationLabel={distanceVerificationLabel}
      />
    </>
  );
}
