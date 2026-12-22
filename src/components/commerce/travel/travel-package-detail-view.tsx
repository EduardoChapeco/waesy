import React, { useState, useMemo } from "react";
import { Plane, Bus, Ship, Anchor, Layers, Hotel, Calendar, Compass, MapPin, Clock, Check, ChevronRight, ExternalLink, MessageCircle, Share2, Sliders, Sun, CloudSun, CloudRain, ShieldCheck, ShieldAlert, Camera, Star, Coffee, Car, Ticket, Users, Utensils, ArrowRight, Info, Luggage, X, Edit3, Navigation } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { calcDepositAndBalancePlan } from "@/lib/pricing/price-calculator";
import { cn } from "@/lib/utils";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import type { TravelPackageData } from "@/types/travel-package";
import { WeatherWidget } from "@/components/classifieds/weather-widget";
import { MapLibreCanvas, type MapMarkerItem } from "@/components/mobility/maplibre-canvas";
import { triggerBrowserIcsDownload as downloadTripIcsFile } from "@/lib/travel-calendar-download";
import { CANONICAL_BUS_CATEGORIES, CANONICAL_GUIDE_SERVICES, DEPARTURE_STATUS_CONFIG, type DepartureOption } from "@/lib/classifieds/canonical-airports";
import { ProposalWebShowcase } from "@/components/tourism/studio/proposal-web-showcase";
import { ExcursionAndPackageBlocks } from "@/components/tourism/studio/excursion-and-package-blocks";
import { blueprintFromPackage, blueprintToTravelProposalDTO } from "@/lib/tourism/travel-blueprint";

interface TravelPackageDetailViewProps {
 packageData?: Partial<TravelPackageData>;
 productTitle: string;
 priceCents: number;
 compareAtCents?: number | null;
 coverImageUrl?: string | null;
 mediaUrls?: string[];
 storeName?: string;
 storePhone?: string;
  onReserveClick?: (selectedDeparture?: DepartureOption) => void;
  isInteractivePreview?: boolean;
  previewViewport?: "compact" | "medium" | "expanded";
  isOwner?: boolean;
  onEditClick?: () => void;
}

export function TravelPackageDetailView({
  packageData,
  productTitle,
  priceCents,
  compareAtCents,
  coverImageUrl,
  mediaUrls = [],
  storeName = "Agência Parceira",
  storePhone = "",
  onReserveClick,
  isInteractivePreview = false,
  previewViewport,
  isOwner = false,
  onEditClick,
}: TravelPackageDetailViewProps) {
  const [activeTab, setActiveTab] = useState<"destination" | "resort" | "itinerary" | "explore">("destination");
  const [expandedDays, setExpandedDays] = useState<Record<number, boolean>>({ 1: true });
  const [selectedDepartureId, setSelectedDepartureId] = useState<string | null>(null);
  const hasRichBlueprintData = Boolean(
    (packageData as any)?.web_page_config ||
      (Array.isArray((packageData as any)?.hotels) && (packageData as any).hotels.length > 0) ||
      (Array.isArray((packageData as any)?.flights) && (packageData as any).flights.length > 0) ||
      (Array.isArray((packageData as any)?.transfers) && (packageData as any).transfers.length > 0) ||
      (Array.isArray((packageData as any)?.tours) && (packageData as any).tours.length > 0) ||
      (Array.isArray((packageData as any)?.cruises) && (packageData as any).cruises.length > 0) ||
      (Array.isArray((packageData as any)?.tickets) && (packageData as any).tickets.length > 0) ||
      (Array.isArray((packageData as any)?.insurances) && (packageData as any).insurances.length > 0) ||
      (Array.isArray((packageData as any)?.car_rentals) && (packageData as any).car_rentals.length > 0) ||
      (Array.isArray((packageData as any)?.bus_segments) && (packageData as any).bus_segments.length > 0),
  );
  // Padronização editorial canônica: todo pacote utiliza ProposalWebShowcase + ExcursionAndPackageBlocks
  const [layoutMode, setLayoutMode] = useState<"editorial" | "classic">("editorial");
  React.useEffect(() => {
    if (hasRichBlueprintData) {
      setLayoutMode("editorial");
    }
  }, [hasRichBlueprintData]);
  const { isCompact } = useWindowSizeClass();
  const effectiveCompact = previewViewport ? previewViewport === "compact" : isCompact;

 const destination = (packageData?.destination || {}) as any;
 const resort = (packageData?.resort || {}) as any;
 const flightDetails = (packageData?.flight_details || {}) as any;
 // Suporta tanto os IDs canônicos novos ('bus', 'airplane', 'combo', 'cruise', 'car', 'hotel_only')
 // quanto os IDs legado do TravelPackageData ('aereo', 'terrestre', 'misto', 'cruzeiro')
 const rawTransportType = packageData?.transport_type || flightDetails?.transport_type || "aereo";
 // Normaliza para os novos IDs canônicos
 const transportTypeNormMap: Record<string, string> = {
  aereo: "airplane",
  airplane: "airplane",
  terrestre: "bus",
  bus: "bus",
  misto: "combo",
  combo: "combo",
  cruzeiro: "cruise",
  cruise: "cruise",
  car: "car",
  hotel_only: "hotel_only",
 };
 const transportType = transportTypeNormMap[rawTransportType] || rawTransportType;
  const isBus = transportType === "bus" || rawTransportType === "terrestre";
  const isAir = transportType === "airplane" || rawTransportType === "aereo" || !transportType;
  const isCombo = transportType === "combo" || rawTransportType === "misto";
  const isCruise = transportType === "cruise" || rawTransportType === "cruzeiro";
  const isCar = transportType === "car" || transportType === "hotel_only";

  const transportLabel: Record<string, string> = {
    airplane: "Aéreo",
    bus: "Terrestre / Excursão",
    combo: "Multimodal",
    cruise: "Cruzeiro",
    car: "Carro Próprio",
    hotel_only: "Pacote Local",
  };
  const departureOptions: DepartureOption[] = Array.isArray((packageData as any)?.departure_options)
    ? (packageData as any).departure_options
    : [];

 const inclusions = packageData?.inclusions && packageData.inclusions.length > 0
 ? packageData.inclusions
 : [];

 const exclusions = packageData?.exclusions && packageData.exclusions.length > 0
 ? packageData.exclusions
 : [];

 const itineraryDays = packageData?.itinerary_days && packageData.itinerary_days.length > 0
 ? packageData.itinerary_days
 : [];

 const recommendations = packageData?.recommendations && packageData.recommendations.length > 0
 ? packageData.recommendations
 : [];

 const heroImage =
 coverImageUrl ||
 mediaUrls[0] ||
 "";

  const destLat = Number(destination?.map_coordinates?.latitude ?? destination?.latitude ?? destination?.lat ?? 0);
  const destLng = Number(destination?.map_coordinates?.longitude ?? destination?.longitude ?? destination?.lng ?? 0);
  const hasDestCoords = Number.isFinite(destLat) && Number.isFinite(destLng) && destLat !== 0 && destLng !== 0;

  const hasResort = Boolean(
    resort?.name ||
    packageData?.resort?.name ||
    (packageData as any)?.hotel_name ||
    (packageData as any)?.hotel_details ||
    (Array.isArray((packageData as any)?.hotels) && (packageData as any).hotels.length > 0)
  );
  const hasItinerary = Boolean(itineraryDays && itineraryDays.length > 0);
  const hasExplore = Boolean(
    flightDetails?.flight_number_out ||
    flightDetails?.departure_time_out ||
    flightDetails?.bus_company ||
    flightDetails?.meeting_point ||
    (Array.isArray((packageData as any)?.flights) && (packageData as any).flights.length > 0) ||
    (Array.isArray((packageData as any)?.bus_segments) && (packageData as any).bus_segments.length > 0) ||
    (Array.isArray((packageData as any)?.tickets) && (packageData as any).tickets.length > 0) ||
    (Array.isArray((packageData as any)?.insurances) && (packageData as any).insurances.length > 0) ||
    (Array.isArray((packageData as any)?.car_rentals) && (packageData as any).car_rentals.length > 0) ||
    (Array.isArray((packageData as any)?.pets) && (packageData as any).pets.length > 0) ||
    (Array.isArray((packageData as any)?.options) && (packageData as any).options.length > 0) ||
    (packageData as any)?.cancellation_policy ||
    (packageData as any)?.special_notes ||
    (Array.isArray(departureOptions) && departureOptions.length > 0) ||
    hasDestCoords ||
    (packageData as any)?.payment_conditions
  );

  const availableTabs = [
    { id: "destination" as const, label: "Destino", icon: Camera },
    ...(hasResort ? [{ id: "resort" as const, label: "Hospedagem", icon: Hotel }] : []),
    ...(hasItinerary ? [{ id: "itinerary" as const, label: "Roteiro", icon: Calendar }] : []),
    ...(hasExplore ? [{ id: "explore" as const, label: "Voos e Mapa", icon: Compass }] : []),
  ];

  const currentTab = availableTabs.some((t) => t.id === activeTab) ? activeTab : (availableTabs[0]?.id || "destination");

 const gallery =
 destination.gallery_urls && destination.gallery_urls.length > 0
 ? destination.gallery_urls
 : mediaUrls.length > 0
 ? mediaUrls
 : heroImage
 ? [heroImage]
 : [];

 // Condições Comerciais Configuradas pelo Gestor (Bilateral)
 const paymentConditions = packageData?.payment_conditions;
 const maxInstallments = paymentConditions?.installments_max ? Math.max(1, paymentConditions.installments_max) : 0;
 const feeFreeInstallments = maxInstallments > 0 ? Math.min(maxInstallments, paymentConditions?.installments_fee_free || maxInstallments) : 0;
 const pixDiscountPercent = paymentConditions?.pix_discount_percent || 0;
 const depositPercent = paymentConditions?.deposit_percent || 0;
 const applyDepositRule = Boolean(paymentConditions?.use_store_deposit_rule || depositPercent > 0);
 const fullPaymentBeforeDeparture = Boolean(paymentConditions?.full_payment_before_departure);

 const selectedDeparture = departureOptions.find(d => (d.id || "") === selectedDepartureId) || departureOptions[0] || null;
 const effectivePriceCents = (selectedDeparture?.price_override_cents && selectedDeparture.price_override_cents > 0)
 ? selectedDeparture.price_override_cents
 : priceCents;

 const packageCurrency = (packageData?.currency || "BRL") as "BRL" | "USD" | "EUR";
 const totalCents = effectivePriceCents > 0 ? effectivePriceCents : 0;
 const isPriceOnQuote = totalCents === 0;
 const installmentCents = maxInstallments > 0 && totalCents > 0 ? Math.round(totalCents / maxInstallments) : 0;
 const formattedTotal = totalCents > 0 ? formatMoney(totalCents, packageCurrency) : "Sob Consulta";
 const formattedInstallment = installmentCents > 0 ? formatMoney(installmentCents, packageCurrency) : "—";
 const pixTotalCents = pixDiscountPercent > 0 && totalCents > 0 ? Math.round(totalCents * (1 - pixDiscountPercent / 100)) : totalCents;
 const formattedPixTotal = pixTotalCents > 0 ? formatMoney(pixTotalCents, packageCurrency) : "—";
 const depositBalancePlan = calcDepositAndBalancePlan({
   totalCents,
   depositPercent: applyDepositRule ? depositPercent : 0,
   applyDepositRule,
   fullPaymentBeforeDeparture,
   departureDate: selectedDeparture?.departure_date || null,
   balanceDeadlineDays: paymentConditions?.balance_deadline_days ?? 0,
 });

 const toggleDay = (day: number) => {
 setExpandedDays((prev) => ({ ...prev, [day]: !prev[day] }));
 };

  const mapMarkers = useMemo((): MapMarkerItem[] => {
    const list: MapMarkerItem[] = [];
    if (hasDestCoords) {
      list.push({
        id: "dest-center",
        lat: destLat,
        lng: destLng,
        title: destination.name || productTitle,
        category: "Destino Principal",
        kind: "destination",
      });
    }
    const rLat = Number(resort?.map_coordinates?.latitude ?? resort?.latitude ?? resort?.lat ?? 0);
    const rLng = Number(resort?.map_coordinates?.longitude ?? resort?.longitude ?? resort?.lng ?? 0);
    if (Number.isFinite(rLat) && Number.isFinite(rLng) && rLat !== 0 && rLng !== 0) {
      list.push({
        id: "resort-stay",
        lat: rLat,
        lng: rLng,
        title: resort.name || "Hospedagem",
        category: "Hospedagem",
        kind: "hotel",
      });
    }
    itineraryDays.forEach((d) => {
      if ((d as any).lat && (d as any).lng) {
        list.push({
          id: `day-${d.day}`,
          lat: Number((d as any).lat),
          lng: Number((d as any).lng),
          title: `Dia ${d.day}: ${d.title}`,
          category: "Roteiro",
          kind: "itinerary",
        });
      }
    });
    recommendations.forEach((rec, idx) => {
      if ((rec as any).lat && (rec as any).lng) {
        list.push({
          id: rec.id || `rec-${idx}`,
          lat: Number((rec as any).lat),
          lng: Number((rec as any).lng),
          title: rec.title,
          category: rec.category || "Gastronomia & Lazer",
          kind: "poi",
        });
      }
    });
    return list;
  }, [destination, resort, itineraryDays, recommendations, productTitle]);

  const handleExportCalendar = () => {
    const selectedOpt = departureOptions.find((o) => (o.id || "") === selectedDepartureId) || departureOptions[0];
    downloadTripIcsFile({
      reservationCode: productTitle.slice(0, 10).toUpperCase(),
      destination: destination.name || destination.city || productTitle,
      operatorName: storeName || "Waesy Turismo",
      travelStartDate: selectedOpt?.departure_date,
      travelEndDate: selectedOpt?.return_date,
      flights:
        isAir && flightDetails.flight_number_out
          ? [
              {
                direction: "Ida",
                airline: flightDetails.airline_name || "Companhia Aérea",
                flightNumber: flightDetails.flight_number_out,
                originIata: flightDetails.departure_airport || "Origem",
                destinationIata: flightDetails.destination_airport || "Destino",
                departureTime: flightDetails.departure_time_out,
                arrivalTime: flightDetails.arrival_time_out,
                departureDate: selectedOpt?.departure_date,
              },
            ]
          : undefined,
      hotel:
        resort.name
          ? {
              hotelName: resort.name,
              hotelAddress: resort.location,
              checkinDate: selectedOpt?.departure_date,
              checkoutDate: selectedOpt?.return_date,
              mealPlan: resort.regime,
            }
          : undefined,
    });
  };

  const packageBlueprint = useMemo(
    () =>
      blueprintFromPackage(packageData || {}, {
        title: productTitle,
        priceCents: effectivePriceCents,
        compareAtCents: compareAtCents ?? null,
        coverImageUrl: coverImageUrl || mediaUrls[0] || null,
        mediaUrls,
        agencyName: storeName,
        agencyPhone: storePhone || null,
      }),
    [packageData, productTitle, effectivePriceCents, compareAtCents, coverImageUrl, mediaUrls, storeName, storePhone],
  );

  const packageEditorialProposal = useMemo(
    () => blueprintToTravelProposalDTO(packageBlueprint),
    [packageBlueprint],
  );

  const handleBooking = () => {
 if (onReserveClick) {
 onReserveClick(selectedDeparture || undefined);
 return;
 }
 const cleanPhone = storePhone ? storePhone.replace(/\D/g, "") : "";
 const depInfo = selectedDeparture && selectedDeparture.departure_date
 ? ` para a saída de ${new Date(selectedDeparture.departure_date + "T00:00:00").toLocaleDateString("pt-BR")}${selectedDeparture.return_date ? ` até ${new Date(selectedDeparture.return_date + "T00:00:00").toLocaleDateString("pt-BR")}` : ""}`
 : "";
 const paymentDesc = maxInstallments > 0
 ? `(Valor: ${formattedTotal} em até ${maxInstallments}x de ${formattedInstallment})`
 : `(Valor: ${formattedTotal} à vista)`;
 const message = encodeURIComponent(
 totalCents > 0
 ? `Olá! Tenho interesse no pacote *${productTitle}*${depInfo} ${paymentDesc}. Poderiam me enviar mais detalhes de datas e confirmação de reserva?`
 : `Olá! Tenho interesse no pacote *${productTitle}*${depInfo}. Poderiam me enviar mais detalhes de datas, disponibilidade e orçamento?`
 );
 if (cleanPhone) {
 window.open(`https://wa.me/${cleanPhone}?text=${message}`, "_blank");
 } else {
 window.open(`https://wa.me/?text=${message}`, "_blank");
 }
 };

 return (
 <div className={cn("w-full bg-background text-foreground flex flex-col relative select-none", isInteractivePreview ? "min-h-0" : "min-h-dvh")}>
 {/* ── 1. Barra Superior de Abas (Estilo App Nativo de Viagem) ── */}
 <header className="relative md:static z-20 bg-background md:bg-card border-b border-border md:rounded-lg mb-3">
 <div
   className={cn(
     "flex justify-between gap-2 py-2 max-w-4xl mx-auto w-full",
     effectiveCompact ? "flex-col items-stretch px-3" : "flex-wrap items-center px-4",
   )}
 >
 <div className="flex items-center gap-2 min-w-0 flex-1">
 <span className="text-xs font-bold uppercase tracking-wider bg-muted text-primary border border-border px-2 py-1 rounded-full shrink-0">
 Pacote Oficial
 </span>
 <span className="text-xs text-muted-foreground shrink-0">•</span>
 <span className="text-xs font-semibold text-foreground truncate min-w-0">
 {productTitle}
 </span>
 </div>

        <div className={cn("flex items-center gap-2 shrink-0 flex-wrap", effectiveCompact && "justify-between")}>
          <div className={cn("flex items-center gap-1 p-1 rounded-lg bg-muted/50 border border-border", effectiveCompact && "w-full")}>
            <button
              type="button"
              onClick={() => setLayoutMode("editorial")}
              className={cn(
                "px-3 text-xs font-bold rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                effectiveCompact ? "h-9 min-h-9 flex-1" : "h-11 min-h-11 sm:h-8 sm:min-h-0",
                layoutMode === "editorial" ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Editorial
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("classic")}
              className={cn(
                "px-3 text-xs font-bold rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                effectiveCompact ? "h-9 min-h-9 flex-1" : "h-11 min-h-11 sm:h-8 sm:min-h-0",
                layoutMode === "classic" ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Clássico
            </button>
          </div>
          {resort.duration_text && !effectiveCompact && (
            <span className="text-xs font-mono text-muted-foreground border border-border/80 px-2 py-1 rounded-full">
              {resort.duration_text}
            </span>
          )}
          {isOwner && onEditClick && (
            <Button
              size="sm"
              variant="outline"
              onClick={onEditClick}
              className="h-11 min-h-11 px-4 text-xs border-warning/30 text-warning-strong  hover:bg-warning/10 gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Edit3 className="size-3.5" />
              Editar
            </Button>
          )}
        </div>
      </div>

      {/* ── Painel de Controle do Proprietário (Regra 23: Owner Edit Mode) ── */}
      {isOwner && (
        <div className="bg-warning/10 border-b border-warning/20 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-warning-strong  font-medium">
            <Sliders className="size-3.5 shrink-0" />
            <span>Modo Proprietário: Visualização do Pacote Turístico.</span>
          </div>
          {onEditClick && (
            <button
              type="button"
              onClick={onEditClick}
              className="text-warning-strong  hover:underline font-semibold flex items-center gap-1 h-11 min-h-11 px-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-md cursor-pointer"
            >
              <Edit3 className="size-3" />
              Editar no Gestor
            </button>
          )}
        </div>
      )}

      {/* Abas dinâmicas com omissão de estados vazios (Invariante B.33), piso 44px (DL-14) e foco teclado (DL-15) */}
      {layoutMode === "classic" && (
        <nav className="flex w-full max-w-4xl mx-auto px-2 justify-between border-t border-border/40 text-xs font-semibold overflow-x-auto scroll-area-carousel no-scrollbar">
          {availableTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative flex-1 flex items-center justify-center gap-2 h-11 min-h-11 px-3 transition-colors cursor-pointer rounded-none",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isActive
                    ? "text-primary font-bold border-b-2 border-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
 </header>

 {layoutMode === "editorial" ? (
   <div className={cn("mx-auto w-full", isInteractivePreview ? "pb-6" : "pb-12", effectiveCompact ? "px-2" : "max-w-5xl px-2 sm:px-4")}>
     <ProposalWebShowcase
       proposal={packageEditorialProposal}
       compactPreview={effectiveCompact}
       isStudioPreview={isInteractivePreview}
       ctaLabel={isPriceOnQuote ? "Solicitar Orçamento" : "Reservar Pacote"}
       onAcceptClick={handleBooking}
       whatsappHref={
         storePhone
           ? `https://wa.me/${storePhone.replace(/\D/g, "").startsWith("55") ? storePhone.replace(/\D/g, "") : `55${storePhone.replace(/\D/g, "")}`}?text=${encodeURIComponent(`Olá! Tenho interesse no pacote "${productTitle}".`)}`
           : null
       }
       supplementarySlot={
         <ExcursionAndPackageBlocks
           seats={packageBlueprint.publicSeats}
           layoutSnapshot={(packageData as any)?.vehicle_layout_snapshot || null}
           pricingPolicy={{
             seat_selection_mode: (packageData as any)?.seat_selection_mode || "free",
             default_seat_fee_cents: Number((packageData as any)?.default_seat_fee_cents || 0),
             require_payment_to_select_seat: (packageData as any)?.require_payment_to_select_seat !== false,
             seat_hold_minutes: Number((packageData as any)?.seat_hold_minutes || 15),
           }}
           departureOptions={departureOptions}
           boardingPoints={packageBlueprint.boardingPoints}
           selectedDepartureId={selectedDeparture?.id || null}
           onSelectDeparture={(id) => setSelectedDepartureId(id)}
         />
       }
     />
   </div>
 ) : (
   <>

 {/* ── 2. Conteúdo Principal das Abas ── */}
 <main className="flex-1 pb-32 max-w-4xl mx-auto w-full">
 {/* ── ABA 1: DESTINO ── */}
 {currentTab === "destination" && (
 <div className="flex flex-col w-full space-y-6 animate-in fade-in duration-200">
 {/* Hero Panorâmico com Gradiente Editorial */}
 <div className="relative w-full aspect-video min-h-64 sm:h-96 max-h-96 overflow-hidden sm:rounded-b-lg bg-muted">
 {heroImage && (
 <img src={heroImage} alt={productTitle} className="absolute inset-0 size-full object-cover" />
 )}
 <div className="absolute inset-0 bg-neutral-950/75" />
 <div className="absolute bottom-0 left-0 w-full p-5 sm:p-7 flex flex-col justify-end text-neutral-50">
 {(destination.country || destination.region || destination.state) && (
 <div className="flex items-center gap-2 mb-2">
 {destination.country && (
 <span className="px-3 py-1 rounded-full text-xs font-bold bg-neutral-900 border border-neutral-700 text-neutral-50 uppercase tracking-wider">
 {destination.country}
 </span>
 )}
 {destination.country && (destination.region || destination.state) && (
 <span className="text-xs text-neutral-300">•</span>
 )}
 {(destination.region || destination.state) && (
 <span className="text-xs text-neutral-200 font-medium">{destination.region || destination.state}</span>
 )}
 </div>
 )}
 <h1 className="text-2xl sm:text-3xl font-serif font-bold text-primary-foreground tracking-tight ">
 {destination.name || productTitle}
 </h1>
 {(resort.name || destination.description) && (
 <p className="text-xs sm:text-sm text-primary-foreground/90 mt-1 max-w-md line-clamp-2 leading-relaxed">
 {resort.name || destination.description}
 </p>
 )}
 </div>
 </div>

 {/* Destaques em Círculos Visuais (Apenas se cadastrados com imagem válida) */}
 {((packageData?.story_highlights && packageData.story_highlights.length > 0) || (resort.highlights && resort.highlights.length > 0)) && (
 <section className="w-full pt-1 pb-2 overflow-x-auto scroll-area-carousel no-scrollbar">
 <div className="flex gap-4 px-4 sm:px-6">
 {(packageData?.story_highlights || resort.highlights || []).filter((hl: any) => hl && (hl.label || hl.title || hl.imageUrl || hl.image)).map((hl: any) => {
   const imgSrc = hl.imageUrl || hl.image;
   return (
 <div key={hl.id || hl.label} className="flex flex-col items-center gap-2 shrink-0 group">
 <div className="size-16 sm:size-18 rounded-full p-1 bg-border group-hover:bg-primary/40 transition-colors">
 <div className="size-full rounded-full bg-background p-1 overflow-hidden flex items-center justify-center">
 {imgSrc ? (
 <img src={imgSrc} alt={hl.label || hl.title || "Destaque"} className="size-full object-cover rounded-full" />
 ) : (
 <span className="text-xs font-bold text-muted-foreground uppercase">
   {(hl.label || hl.title || "?").slice(0, 2)}
 </span>
 )}
 </div>
 </div>
 <span className="text-xs font-medium text-foreground tracking-tight text-center max-w-16 truncate">
 {hl.label || hl.title}
 </span>
 </div>
   );
 })}
 </div>
 </section>
 )}

 {/* Checklist de Inclusões ("O que inclui") */}
 <section className="px-4 sm:px-6 space-y-3">
 {inclusions.length > 0 ? (
   <>
     <div className="flex items-center justify-between">
       <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
         <ShieldCheck className="size-4 text-emerald-500" />
         <span>O que está incluso neste pacote</span>
       </h3>
       <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
         {inclusions.length} {inclusions.length === 1 ? "inclusão" : "inclusões"}
       </span>
     </div>

     <div className={cn("grid grid-cols-1 gap-2", !effectiveCompact && "sm:grid-cols-2")}>
       {inclusions.map((item, idx) => (
         <div
           key={idx}
           className="p-3 rounded-lg bg-card border border-border/70 flex items-center gap-2"
         >
           <div className="size-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
             <Check className="size-3.5 stroke-2" />
           </div>
           <span className="text-xs font-semibold text-foreground">{item}</span>
         </div>
       ))}
     </div>
   </>
 ) : (
   <div className="p-4 rounded-lg bg-card border border-border/60 flex items-center gap-3 text-xs text-muted-foreground">
     <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
       <ShieldCheck className="size-4 text-primary" />
     </div>
     <span>Inclusões e benefícios deste pacote disponíveis sob consulta com os consultores da agência.</span>
   </div>
 )}
 </section>

 {/* Checklist de Exclusões ("O que NÃO inclui") */}
 {exclusions.length > 0 && (
 <section className="px-4 sm:px-6 space-y-3">
 <div className="flex items-center justify-between">
 <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
 <ShieldAlert className="size-4 text-warning-strong" />
 <span>Não incluso (serviços opcionais / à parte)</span>
 </h3>
 <span className="text-xs font-mono text-muted-foreground">{exclusions.length} itens</span>
 </div>

 <div className={cn("grid grid-cols-1 gap-2", !effectiveCompact && "sm:grid-cols-2")}>
 {exclusions.map((item, idx) => (
 <div
 key={idx}
 className="p-3 rounded-lg bg-muted/30 border border-border/60 flex items-center gap-2"
 >
 <div className="size-6 rounded-lg bg-warning/10 text-warning-strong  flex items-center justify-center shrink-0">
 <X className="size-3.5 stroke-2" />
 </div>
 <span className="text-xs font-medium text-muted-foreground">{item}</span>
 </div>
 ))}
 </div>
 </section>
 )}

      {/* Datas & Saídas Confirmadas do Pacote (Transparência de Dados) */}
      {departureOptions.length > 0 && (
        <section className="px-4 sm:px-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Calendar className="size-4 text-primary" />
              <span>Datas e Saídas Disponíveis</span>
            </h3>
            <span className="text-xs font-mono text-primary font-semibold">
              {departureOptions.length} opções de embarque
            </span>
          </div>

          <div className={cn("grid grid-cols-1 gap-2", !effectiveCompact && "sm:grid-cols-2")}>
            {departureOptions.map((opt, i) => {
              const cfg = DEPARTURE_STATUS_CONFIG[opt.status] || DEPARTURE_STATUS_CONFIG.confirmed;
              const depDate = opt.departure_date ? new Date(opt.departure_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
              const retDate = opt.return_date ? new Date(opt.return_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
              const optId = opt.id || String(i);
              const isSelected = selectedDepartureId === optId || (!selectedDepartureId && i === 0);
              return (
                <div
                  key={opt.id || i}
                  onClick={() => setSelectedDepartureId(selectedDepartureId === optId ? null : optId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedDepartureId(selectedDepartureId === optId ? null : optId); } }}
                  className={cn(
                    "p-4 rounded-lg bg-card border transition-colors flex flex-col justify-between gap-2 cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    isSelected
                      ? "border-primary ring-2 ring-primary/25 bg-primary/5"
                      : "border-border/70 hover:border-primary/40 hover:bg-muted/20"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-foreground">
                          {opt.label || `Saída ${i + 1}`}
                        </span>
                        {isSelected && (
                          <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-full">
                            Selecionada
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground font-medium">
                        {depDate}{depDate && retDate && " — "}{retDate}
                      </p>
                      {opt.departure_time && (
                        <p className="text-xs text-muted-foreground font-mono">
                          Embarque: <span className="font-bold text-foreground">{opt.departure_time}</span>
                        </p>
                      )}
                    </div>
                    <span className={cn("text-xs font-bold px-2 py-1 rounded-full border shrink-0", cfg.color)}>
                      {cfg.icon} {cfg.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs">
                    <span className="text-muted-foreground">
                      {opt.available_seats !== undefined && opt.available_seats > 0 ? `${opt.available_seats} vagas disponíveis` : "Vagas limitadas"}
                    </span>
                    {opt.price_override_cents && opt.price_override_cents > 0 ? (
                      <span className="font-mono font-bold text-foreground">
                        {formatMoney(opt.price_override_cents)}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

 {/* Informações de Como Chegar & Clima */}
 <section className={cn("px-4 grid grid-cols-1 gap-4", !effectiveCompact && "sm:px-6 sm:grid-cols-2")}>
 {/* Card de Como Chegar */}
 <div className="bg-card rounded-lg p-4 sm:p-5 border border-border/70 space-y-2">
 <div className="flex items-center gap-2 text-foreground">
 <Plane className="size-4 text-primary" />
 <h4 className="text-xs font-bold uppercase tracking-wider">Como Chegar</h4>
 </div>
 <p className="text-xs text-muted-foreground leading-relaxed">
 {destination.flight_summary ||
 "Consulte opções de traslados, conexões aéreas e saídas disponíveis com nossa equipe de consultores."}
 </p>
 <div className="flex items-center gap-2 text-xs font-semibold text-primary pt-1">
 <span>Opções com logística garantida</span>
 <ChevronRight className="size-3.5" />
 </div>
 </div>

 {/* Card de Clima Real via wttr.in (Regra 21) */}
 {(destination.name || destination.city) && (
 <div className="bg-card rounded-lg p-4 sm:p-5 border border-border/70 space-y-2">
 <div className="flex items-center gap-2 text-foreground">
 <Sun className="size-4 text-warning-strong" />
 <h4 className="text-xs font-bold uppercase tracking-wider">Clima no Destino</h4>
 </div>
 <WeatherWidget city={destination.city || destination.name} compact={true} />
 </div>
 )}
 </section>

 {/* Galeria do Destino (Apenas se houver fotos cadastradas) */}
 {gallery.length > 0 && (
 <section className="px-4 sm:px-6 space-y-2">
 <div className="flex items-center justify-between">
 <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
 Galeria do Destino
 </h3>
 <span className="text-xs text-muted-foreground font-mono">{gallery.length} fotos</span>
 </div>
 <div className={cn("grid grid-cols-2 gap-2 rounded-lg overflow-hidden border border-border/50", !effectiveCompact && "sm:grid-cols-3")}>
 {gallery.slice(0, 6).map((imgUrl: string, i: number) => (
 <div key={i} className="aspect-square bg-muted/40 relative overflow-hidden group">
 <img
 src={imgUrl}
 alt={`Galeria ${i + 1}`}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 </div>
 ))}
 </div>
 </section>
 )}
 </div>
 )}

 {/* ── ABA 2: RESORT & HOSPEDAGEM (PERFIL VISUAL) ── */}
 {currentTab === "resort" && (
 <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
 {/* Header Perfil Visual do Resort */}
 <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/70 space-y-4">
 <div className="flex items-center justify-between gap-4">
 {/* Foto com anel gradiente de viagem */}
 <div className="relative shrink-0">
 <div className="size-20 rounded-full p-1 bg-border">
 <div className="size-full bg-background rounded-full p-1 overflow-hidden flex items-center justify-center">
 {(resort.cover_image_url || heroImage) ? (
 <img
 src={resort.cover_image_url || heroImage}
 alt={resort.name || "Resort"}
 className="size-full object-cover rounded-full"
 />
 ) : (
 <span className="text-xs font-bold text-muted-foreground uppercase">
 {(resort.name || "H").slice(0, 2)}
 </span>
 )}
 </div>
 </div>
 <span className="absolute bottom-0 right-0 size-5 bg-sky-500 text-primary-foreground rounded-full flex items-center justify-center ring-2 ring-background">
 <Check className="size-3 stroke-2" />
 </span>
 </div>

 {/* 3 Estatísticas do Pacote */}
 <div className={cn("flex-1 grid grid-cols-1 text-center divide-y gap-2", !effectiveCompact && "sm:grid-cols-3 sm:divide-y-0 sm:divide-x sm:gap-0", "divide-border/60")}>
 <div className="flex flex-col">
 <span className="font-bold text-sm sm:text-base text-foreground">
 {resort.duration_text || "—"}
 </span>
 <span className="text-xs text-muted-foreground">Duração</span>
 </div>
 <div className="flex flex-col">
 <span className="font-bold text-sm sm:text-base text-foreground">
 {resort.meal_plan || "—"}
 </span>
 <span className="text-xs text-muted-foreground">Regime</span>
 </div>
 <div className="flex flex-col">
 <span className="font-bold text-sm sm:text-base text-foreground">
 {resort.guests_text || "—"}
 </span>
 <span className="text-xs text-muted-foreground">Hóspedes</span>
 </div>
 </div>
 </div>

 {/* Informações de Bio */}
 <div className="space-y-2 text-xs">
 <div className="flex items-center gap-2 font-bold text-foreground">
 <span>{resort.name || productTitle}</span>
 <span className="text-xs px-2 py-1 rounded bg-sky-500/10 text-sky-600 font-semibold">
 Oficial
 </span>
 </div>
 <p className="text-xs text-muted-foreground">
 {resort.location || destination.name || ""}
 </p>

 {/* Bullet Points da Hospedagem */}
 <div className="space-y-1 pt-1 text-xs text-foreground/90">
 {resort.bio_bullets && resort.bio_bullets.length > 0
 ? resort.bio_bullets.map((bullet: string, i: number) => (
 <p key={i} className="leading-snug">{bullet}</p>
 ))
 : null}
 </div>

 {/* Badges / Tags */}
 <div className="flex flex-wrap gap-2 pt-2">
 {resort.badges && resort.badges.length > 0
 ? resort.badges.map((b: string, i: number) => (
 <span
 key={i}
 className="px-3 py-1 rounded-full text-xs font-semibold bg-muted text-muted-foreground border border-border/50"
 >
 {b}
 </span>
 ))
 : null}
 </div>
 </div>
 </div>

 {/* Grid 3x3 de Fotos das Acomodações (Apenas se houver fotos) */}
 {((Array.isArray(resort.photos) && resort.photos.length > 0 ? resort.photos : gallery)).length > 0 && (
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
 Fotos da Estrutura
 </h4>
 <span className="text-xs text-muted-foreground font-mono">
   {(Array.isArray(resort.photos) && resort.photos.length > 0 ? resort.photos : gallery).length} fotos
 </span>
 </div>
 <div className={cn("grid grid-cols-2 gap-2 rounded-lg overflow-hidden border border-border/50", !effectiveCompact && "sm:grid-cols-3")}>
 {(Array.isArray(resort.photos) && resort.photos.length > 0 ? resort.photos : gallery).slice(0, 6).map((imgUrl: string, i: number) => (
 <div key={i} className="aspect-square bg-muted/40 overflow-hidden group">
 <img
 src={imgUrl}
 alt={resort.name || "Hospedagem"}
 className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 )}

 {/* ── ABA 3: ROTEIRO DIA A DIA (TIMELINE EXPANSÍVEL) ── */}
 {currentTab === "itinerary" && (
 <div className="px-4 sm:px-6 py-4 space-y-6 animate-in fade-in duration-200">
 <div className="flex items-center justify-between pb-1 border-b border-border/40">
 <div className="space-y-1">
 <h3 className="text-sm font-bold text-foreground">Roteiro Completo Dia a Dia</h3>
 <p className="text-xs text-muted-foreground">Programação detalhada das suas férias</p>
 </div>
 <span className="text-xs font-mono text-muted-foreground border border-border/60 px-2 py-1 rounded-full">
 {itineraryDays.length} Dias
 </span>
 </div>

 {/* Timeline Vertical Contínua */}
 {itineraryDays.length > 0 ? (
   <div className="relative pl-7 sm:pl-8 space-y-6">
     {/* Linha vertical contínua */}
     <div className="absolute left-3 top-3 bottom-3 w-0.5 bg-border/80 rounded-full" />

     {itineraryDays.map((day) => {
       const isExpanded = !!expandedDays[day.day];

       return (
         <div key={day.id || day.day} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleDay(day.day); } }} className="relative group cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-lg" onClick={() => toggleDay(day.day)}>
           {/* Marcador Circular Numerado */}
           <div
             className={cn(
               "absolute -left-7 sm:-left-8 top-1 size-6 rounded-full border-2 flex items-center justify-center text-xs font-bold z-10 transition-colors",
               isExpanded
                 ? "bg-primary border-primary text-primary-foreground"
                 : "bg-background border-border text-muted-foreground group-hover:border-primary/60"
             )}
           >
             {day.day}
           </div>

           {/* Conteúdo do Card do Dia */}
           <div className="p-4 sm:p-4 rounded-lg bg-card border border-border/70 hover:border-primary/40 transition-colors space-y-2">
             <div className="flex items-baseline justify-between gap-2">
               <div className="flex items-center gap-2">
                 <h4 className="text-xs sm:text-sm font-bold text-foreground">{day.title}</h4>
                 {day.period && (
                   <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary font-medium">
                     {day.period}
                   </span>
                 )}
               </div>
               {day.date && <span className="text-xs font-mono text-muted-foreground shrink-0">{day.date}</span>}
             </div>

             <p
               className={cn(
                 "text-xs text-muted-foreground leading-relaxed transition-colors",
                 !isExpanded && "line-clamp-2"
               )}
             >
               {day.description}
             </p>

             {/* Imagem do dia (se houver e estiver expandido) */}
             {day.imageUrl && isExpanded && (
               <div className="w-full h-36 sm:h-44 rounded-lg overflow-hidden mt-2 border border-border/50">
                 <img src={day.imageUrl} alt={day.title} className="size-full object-cover" />
               </div>
             )}

             <div className="flex items-center justify-between pt-1 text-xs text-primary font-semibold">
               <span>{isExpanded ? "Recolher detalhes" : "Ver programação completa"}</span>
               <ChevronRight className={cn("size-3.5 transition-transform", isExpanded && "rotate-90")} />
             </div>
           </div>
         </div>
       );
     })}
   </div>
 ) : (
   <div className="p-6 rounded-lg bg-card border border-border/60 text-center space-y-3">
     <div className="size-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
       <Calendar className="size-5 text-primary" />
     </div>
     <div className="space-y-1">
       <h4 className="text-xs font-bold text-foreground">Roteiro Flexível e Personalizável</h4>
       <p className="text-xs text-muted-foreground max-w-md mx-auto">
         A programação e os dias deste pacote podem ser ajustados diretamente com a agência de acordo com a sua data de saída.
       </p>
     </div>
     <Button
       type="button"
       size="sm"
       variant="outline"
       onClick={handleBooking}
       className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
     >
       Consultar Roteiro Detalhado
     </Button>
   </div>
 )}

 {/* Recomendações Próximas (Curadoria de Restaurantes e Praias) */}
 {recommendations.length > 0 && (
 <div className="pt-4 border-t border-border/40 space-y-3">
 <div>
 <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
 Recomendações Próximas
 </h4>
 <p className="text-xs text-muted-foreground">Curadoria gastronômica e pontos de interesse</p>
 </div>

 <div className={cn("grid grid-cols-1 gap-3", !effectiveCompact && "sm:grid-cols-2")}>
 {recommendations.map((rec, i) => (
 <div key={rec.id || i} className="p-2 rounded-lg bg-card border border-border/60 flex items-center gap-3">
 <div className="size-14 rounded-lg overflow-hidden shrink-0 bg-muted">
 {rec.imageUrl ? (
 <img src={rec.imageUrl} alt={rec.title} className="size-full object-cover" />
 ) : (
 <div className="size-full flex items-center justify-center text-muted-foreground">
 <Utensils className="size-5" />
 </div>
 )}
 </div>
 <div className="min-w-0 flex-1">
 <div className="flex items-center justify-between">
 <h5 className="text-xs font-bold text-foreground truncate">{rec.title}</h5>
 {rec.rating && (
 <span className="text-xs font-bold text-warning-strong flex items-center gap-1">
 <Star className="size-3 fill-warning" /> {rec.rating}
 </span>
 )}
 </div>
 <p className="text-xs text-muted-foreground truncate">{rec.category}</p>
 <p className="text-xs text-primary flex items-center gap-1 mt-1">
 <MapPin className="size-2.5" /> {rec.distance}
 </p>
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 )}

 {/* ── ABA 4: EXPLORE, VOOS E MAPA ── */}
 {currentTab === "explore" && (
 <div className="px-4 sm:px-6 py-4 space-y-4 animate-in fade-in duration-200">
 <div className="space-y-1">
 <h3 className="text-sm font-bold text-foreground">Logística</h3>
 <p className="text-xs text-muted-foreground">Planeje sua chegada e localize os melhores pontos da região.</p>
 </div>

 {/* Card de Logística Multimodal & Cronograma Detalhado */}
 <div className="p-4 rounded-lg bg-card border border-border/70 space-y-4">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
 {isBus
 ? "Logística Rodoviária & Horários Garantidos"
 : isCruise
 ? "Logística Marítima & Horários Portuários"
 : isCombo
 ? "Logística Multimodal Integrada"
 : "Logística Aérea & Horários Garantidos"}
 </span>
 <span className="text-xs font-mono text-muted-foreground border border-border/60 px-2 py-1 rounded-full">
 {isBus
 ? (flightDetails.bus_company || flightDetails.bus_category || "Transporte Terrestre")
 : isCruise
 ? (flightDetails.ship_name || flightDetails.cruise_line || "Cruzeiro Marítimo")
 : isCombo
 ? "Viagem Multimodal"
 : (flightDetails.airline_name || flightDetails.airline_partner || "Voo Incluso")}
 </span>
 </div>

 {/* ─── MODAL 1: AÉREO ─── */}
 {(isAir || isCombo) && (
 <div className="space-y-3">
 {isCombo && (
 <span className="text-xs font-bold text-primary flex items-center gap-2">
 <Plane className="size-3.5" /> Trecho Aéreo do Pacote
 </span>
 )}

 {/* Voo de Ida */}
 <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 <Plane className="size-3.5 text-primary" /> Voo de Ida
 {flightDetails.flight_number_out && (
 <span className="text-xs font-mono px-2 py-1 rounded bg-primary/10 text-primary font-bold">
 {flightDetails.flight_number_out}
 </span>
 )}
 </span>
 {flightDetails.flight_duration && (
 <span className="text-xs text-muted-foreground font-mono inline-flex items-center gap-1">
 <Clock className="size-3" /> {flightDetails.flight_duration}
 </span>
 )}
 </div>

 <div className="flex items-center justify-between text-xs pt-1">
 <div>
 <span className="text-xs text-muted-foreground block">Origem / Embarque</span>
 <span className="font-bold text-foreground">
 {flightDetails.departure_time_out ? `${flightDetails.departure_time_out} — ` : ""}
 {flightDetails.departure_airport || flightDetails.origin_airport || "Aeroporto de Origem"}
 </span>
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Chegada / Pouso</span>
 <span className="font-bold text-foreground">
 {flightDetails.arrival_time_out ? `${flightDetails.arrival_time_out} — ` : ""}
 {flightDetails.destination_airport || flightDetails.destination_iata || "Destino"}
 </span>
 </div>
 </div>
 </div>

 {/* Voo de Volta */}
 {(flightDetails.flight_number_return || flightDetails.departure_time_return) && (
 <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 <Plane className="size-3.5 text-primary rotate-180" /> Voo de Retorno
 {flightDetails.flight_number_return && (
 <span className="text-xs font-mono px-2 py-1 rounded bg-primary/10 text-primary font-bold">
 {flightDetails.flight_number_return}
 </span>
 )}
 </span>
 </div>

 <div className="flex items-center justify-between text-xs pt-1">
 <div>
 <span className="text-xs text-muted-foreground block">Embarque de Volta</span>
 <span className="font-bold text-foreground">
 {flightDetails.departure_time_return ? `${flightDetails.departure_time_return} — ` : ""}
 {flightDetails.destination_airport || flightDetails.destination_iata || "Destino"}
 </span>
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Desembarque</span>
 <span className="font-bold text-foreground">
 {flightDetails.arrival_time_return ? `${flightDetails.arrival_time_return} — ` : ""}
 {flightDetails.departure_airport || flightDetails.origin_airport || "Origem"}
 </span>
 </div>
 </div>
 </div>
 )}
 </div>
 )}

 {/* ─── MODAL 2: TERRESTRE (RODOVIÁRIO / ÔNIBUS / EXCURSÃO) ─── */}
 {(isBus || isCombo) && (
 <div className="space-y-3">
 {isCombo && (
 <span className="text-xs font-bold text-primary flex items-center gap-2 pt-2">
 <Bus className="size-3.5" /> Trecho Rodoviário do Pacote
 </span>
 )}

 <div className="p-4 rounded-lg bg-muted/20 border border-border/50 space-y-3">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 <Bus className="size-3.5 text-primary" /> Viagem Rodoviária / Excursão
 {flightDetails.bus_company && (
 <span className="text-xs font-semibold text-foreground">
 • {flightDetails.bus_company}
 </span>
 )}
 </span>
 {flightDetails.bus_category && (
 <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
 {(() => {
 const cat = CANONICAL_BUS_CATEGORIES.find(b => b.id === flightDetails.bus_category);
 return cat ? cat.label : flightDetails.bus_category;
 })()}
 </span>
 )}
 </div>

 {/* Ponto de Encontro Oficial da Excursão */}
 {flightDetails.meeting_point && (
 <div className="flex items-start gap-2 p-2 rounded-lg bg-background border border-border/60">
 <MapPin className="size-3.5 text-primary mt-1 shrink-0" />
 <div>
 <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Ponto de Encontro / Saída</p>
 <p className="text-xs font-semibold text-foreground leading-relaxed">{flightDetails.meeting_point}</p>
 </div>
 </div>
 )}

 {/* Embarque e Chegada Ida */}
 <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
 <div>
 <span className="text-xs text-muted-foreground block">Embarque de Ida</span>
 <span className="font-bold text-foreground">
 {flightDetails.bus_departure_time_out ? `${flightDetails.bus_departure_time_out} — ` : ""}
 {flightDetails.bus_departure_terminal || flightDetails.origin_airport || flightDetails.departure_city || "Terminal de Embarque"}
 </span>
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Chegada no Destino</span>
 <span className="font-bold text-foreground">
 {flightDetails.bus_arrival_time_out ? `${flightDetails.bus_arrival_time_out} — ` : ""}
 {flightDetails.bus_arrival_terminal || flightDetails.destination_iata || "Terminal de Chegada"}
 </span>
 </div>
 </div>

 {/* Embarques e Paradas na Rota Rodoviária */}
 {Array.isArray(flightDetails.boarding_gateways) && flightDetails.boarding_gateways.length > 0 && (
 <div className="pt-2 border-t border-border/40">
 <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
 Pontos de Embarque na Rota
 </p>
 <div className="flex flex-wrap gap-2">
 {flightDetails.boarding_gateways.map((gw: string, i: number) => (
 <span key={i} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-primary/10 border border-primary/20 text-xs font-medium text-primary">
 <Navigation className="size-2.5" />{gw}
 </span>
 ))}
 </div>
 </div>
 )}

 {/* Guia Turístico Cadastur */}
 {flightDetails.guide_service && (() => {
 const guide = CANONICAL_GUIDE_SERVICES.find(g => g.id === flightDetails.guide_service);
 return guide ? (
 <div className="pt-1 text-xs text-muted-foreground flex items-center gap-2">
 <ShieldCheck className="size-3.5 text-emerald-500 shrink-0" />
 <span>Acompanhamento: <strong className="text-foreground">{guide.label}</strong></span>
 </div>
 ) : null;
 })()}

 {/* Embarque e Chegada Volta */}
 {(flightDetails.bus_departure_time_return || flightDetails.bus_arrival_time_return || flightDetails.return_departure_time) && (
 <div className="flex items-center justify-between text-xs pt-2 border-t border-border/40">
 <div>
 <span className="text-xs text-muted-foreground block">Embarque de Retorno</span>
 <span className="font-bold text-foreground">
 {(flightDetails.bus_departure_time_return || flightDetails.return_departure_time) ? `${flightDetails.bus_departure_time_return || flightDetails.return_departure_time} — ` : ""}
 {flightDetails.bus_arrival_terminal || flightDetails.destination_iata || "Terminal do Destino"}
 </span>
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Chegada Final</span>
 <span className="font-bold text-foreground">
 {flightDetails.bus_arrival_time_return ? `${flightDetails.bus_arrival_time_return} — ` : ""}
 {flightDetails.bus_departure_terminal || flightDetails.origin_airport || "Origem"}
 </span>
 </div>
 </div>
 )}
 </div>
 </div>
 )}

 {/* ─── MODAL 3: CRUZEIRO MARÍTIMO ─── */}
 {(isCruise || isCombo) && (
 <div className="space-y-3">
 {isCombo && (
 <span className="text-xs font-bold text-primary flex items-center gap-2 pt-2">
 <Ship className="size-3.5" /> Trecho de Cruzeiro Marítimo
 </span>
 )}

 <div className="p-4 rounded-lg bg-muted/20 border border-border/50 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 <Ship className="size-3.5 text-primary" /> {flightDetails.ship_name || "Navio de Cruzeiro"}
 {flightDetails.cruise_line && (
 <span className="text-xs font-normal text-muted-foreground">
 ({flightDetails.cruise_line})
 </span>
 )}
 </span>
 {flightDetails.cabin_category && (
 <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
 {flightDetails.cabin_category}
 </span>
 )}
 </div>

 <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
 <div>
 <span className="text-xs text-muted-foreground block">Porto de Embarque</span>
 <span className="font-bold text-foreground">
 {flightDetails.embarkation_port || "Terminal de Passageiros"}
 </span>
 {flightDetails.boarding_checkin_time && (
 <span className="text-xs text-primary block">
 Check-in: {flightDetails.boarding_checkin_time}
 </span>
 )}
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Partida / Desatracação</span>
 <span className="font-bold text-foreground">
 {flightDetails.ship_departure_time || "A definir pela armadora"}
 </span>
 </div>
 </div>

 {(flightDetails.disembarkation_port || flightDetails.ship_arrival_time) && (
 <div className="flex items-center justify-between text-xs pt-2 border-t border-border/40">
 <div>
 <span className="text-xs text-muted-foreground block">Porto de Desembarque</span>
 <span className="font-bold text-foreground">
 {flightDetails.disembarkation_port || flightDetails.embarkation_port || "Porto de Chegada"}
 </span>
 </div>
 <div className="text-right">
 <span className="text-xs text-muted-foreground block">Horário de Desembarque</span>
 <span className="font-bold text-foreground">
 {flightDetails.ship_arrival_time || "Atracação matutina"}
 </span>
 </div>
 </div>
 )}
 </div>
 </div>
 )}

 {/* ─── RESUMO MULTIMODAL MISTO ─── */}
 {isCombo && flightDetails.mixed_transport_summary && (
 <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground/90 leading-relaxed">
 <span className="font-bold text-primary block mb-1">Roteiro Multimodal Combinado:</span>
 {flightDetails.mixed_transport_summary}
 </div>
 )}

 {/* ─── TRANSFER BILATERAL (COMUM A TODOS) ─── */}
 {(flightDetails.transfer_pickup_time || flightDetails.transfer_return_time) && (
 <div className="p-3 rounded-lg bg-muted/10 border border-border/40 space-y-2 text-xs">
 <div className="flex items-center gap-2 font-bold text-foreground">
 <Car className="size-3.5 text-primary" />
 <span>Horários do Transfer Bilateral (In / Out)</span>
 </div>
 <div className={cn("grid grid-cols-1 gap-2 text-xs text-muted-foreground pt-1", !effectiveCompact && "sm:grid-cols-2")}>
 {flightDetails.transfer_pickup_time && (
 <div>
 <span className="font-medium text-foreground">Transfer Ida:</span> {flightDetails.transfer_pickup_time}
 </div>
 )}
 {flightDetails.transfer_return_time && (
 <div>
 <span className="font-medium text-foreground">Transfer Volta:</span> {flightDetails.transfer_return_time}
 </div>
 )}
 </div>
 </div>
 )}

 {(flightDetails.baggage_included !== false || flightDetails.transfer_included === true) && (
 <div className={cn("grid grid-cols-1 gap-2 pt-1 border-t border-border/40 text-xs", !effectiveCompact && "sm:grid-cols-2")}>
 {flightDetails.baggage_included !== false && (
 <div className="flex items-center gap-2 text-muted-foreground">
 <Luggage className="size-3.5 text-primary" />
 <span>
 {isBus
 ? "Bagagem de Bordo + Bagageiro inclusos"
 : isCruise
 ? "Franquia de Bagagem Marítima"
 : flightDetails.baggage_included
   ? "Bagagem de mão (10kg) inclusa"
   : "Consulte franquia de bagagem"}
 </span>
 </div>
 )}
 {flightDetails.transfer_included === true && (
 <div className="flex items-center gap-2 text-muted-foreground">
 <Car className="size-3.5 text-primary" />
 <span>Transfer In/Out Incluso</span>
 </div>
 )}
 </div>
 )}
 </div>

 {/* Datas & Saídas Confirmadas (Opções Disponíveis de Reserva) */}
 {departureOptions.length > 0 && (
 <div className="p-4 rounded-lg bg-card border border-border/70 space-y-3">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <Calendar className="size-4 text-primary" />
 <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
 Datas e Saídas Disponíveis
 </h4>
 </div>
 <span className="text-xs font-mono text-muted-foreground border border-border/60 px-2 py-1 rounded-full">
 {departureOptions.length} opções confirmadas
 </span>
 </div>

 <div className="space-y-2 pt-1">
 {departureOptions.map((opt, i) => {
 const cfg = DEPARTURE_STATUS_CONFIG[opt.status] || DEPARTURE_STATUS_CONFIG.confirmed;
 const depDate = opt.departure_date ? new Date(opt.departure_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
 const retDate = opt.return_date ? new Date(opt.return_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
 const optId = opt.id || String(i);
 const isSelected = selectedDepartureId === optId || (!selectedDepartureId && i === 0);
 return (
 <div
 key={opt.id || i}
 onClick={() => setSelectedDepartureId(selectedDepartureId === optId ? null : optId)}
 role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedDepartureId(selectedDepartureId === optId ? null : optId); } }}
                  className={cn(
                    "flex flex-col justify-between p-3 rounded-lg border gap-2 transition-colors cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    !effectiveCompact && "sm:flex-row sm:items-center",
 isSelected
 ? "border-primary ring-2 ring-primary/25 bg-primary/5"
 : "bg-muted/20 border-border/50 hover:border-primary/40 hover:bg-muted/30"
 )}
 >
 <div className="flex items-start gap-2">
 <Calendar className="size-4 text-primary shrink-0 mt-1" />
 <div>
 <div className="flex items-center gap-2 flex-wrap">
 <p className="text-xs font-bold text-foreground">
 {opt.label || `Opção de Saída ${i + 1}`}
 </p>
 {isSelected && (
 <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-full">
 Selecionada
 </span>
 )}
 <span className={cn("text-xs font-bold px-2 py-1 rounded-full border", cfg.color)}>
 {cfg.icon} {cfg.label}
 </span>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 {depDate}{depDate && retDate && " — "}{retDate}
 {opt.departure_time && <span className="font-mono ml-1 font-semibold text-foreground">• Saída: {opt.departure_time}</span>}
 </p>
 {opt.notes && (
 <p className="text-xs text-muted-foreground italic mt-1">{opt.notes}</p>
 )}
 </div>
 </div>

 <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-border/30">
 {opt.available_seats !== undefined && opt.available_seats > 0 && (
 <span className="text-xs font-semibold text-muted-foreground">
 {opt.available_seats} vagas restantes
 </span>
 )}
 {opt.price_override_cents && opt.price_override_cents > 0 ? (
 <span className="font-mono font-bold text-xs text-foreground">
 {formatMoney(opt.price_override_cents)}
 </span>
 ) : null}
 </div>
 </div>
 );
 })}
 </div>
 </div>
 )}

 {/* Serviços Adicionais, Políticas & Observações (Paridade Modo Clássico) */}
 {((Array.isArray(packageData?.tickets) && packageData.tickets.length > 0) ||
   (Array.isArray(packageData?.insurances) && packageData.insurances.length > 0) ||
   (Array.isArray(packageData?.car_rentals) && packageData.car_rentals.length > 0) ||
   (Array.isArray(packageData?.bus_segments) && packageData.bus_segments.length > 0) ||
   (Array.isArray(packageData?.pets) && packageData.pets.length > 0) ||
   (Array.isArray(packageData?.options) && packageData.options.length > 0) ||
   packageData?.cancellation_policy ||
   packageData?.special_notes) && (
   <div className="space-y-3">
     {Array.isArray(packageData?.tickets) && packageData.tickets.length > 0 && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
           <Ticket className="size-4 text-primary" />
           <span>Ingressos & Parques ({packageData.tickets.length})</span>
         </h4>
         <div className="space-y-1">
           {packageData.tickets.map((tk, i) => (
             <div key={tk.id || i} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
               <span>{tk.title}{tk.venue ? ` — ${tk.venue}` : ""}</span>
               <span className="font-mono font-semibold text-foreground">
                 {tk.price_cents && tk.price_cents > 0 ? formatMoney(tk.price_cents, packageCurrency) : "Incluso"}
               </span>
             </div>
           ))}
         </div>
       </div>
     )}

     {Array.isArray(packageData?.insurances) && packageData.insurances.length > 0 && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
           <ShieldCheck className="size-4 text-primary" />
           <span>Seguro Viagem ({packageData.insurances.length})</span>
         </h4>
         <div className="space-y-1">
           {packageData.insurances.map((ins, i) => (
             <div key={ins.id || i} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
               <span>{ins.provider} {ins.plan_name}{ins.coverage_medical ? ` (${ins.coverage_medical})` : ""}</span>
               <span className="font-mono font-semibold text-foreground">
                 {ins.price_cents && ins.price_cents > 0 ? formatMoney(ins.price_cents, packageCurrency) : "Incluso"}
               </span>
             </div>
           ))}
         </div>
       </div>
     )}

     {Array.isArray(packageData?.car_rentals) && packageData.car_rentals.length > 0 && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
           <Car className="size-4 text-primary" />
           <span>Locação de Veículos ({packageData.car_rentals.length})</span>
         </h4>
         <div className="space-y-1">
           {packageData.car_rentals.map((car, i) => (
             <div key={car.id || i} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
               <span>{car.company} — {car.category}{car.pickup_location ? ` (${car.pickup_location})` : ""}</span>
               <span className="font-mono font-semibold text-foreground">
                 {car.price_cents && car.price_cents > 0 ? formatMoney(car.price_cents, packageCurrency) : "Incluso"}
               </span>
             </div>
           ))}
         </div>
       </div>
     )}

     {Array.isArray(packageData?.bus_segments) && packageData.bus_segments.length > 0 && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
           <Bus className="size-4 text-primary" />
           <span>Trechos Rodoviários ({packageData.bus_segments.length})</span>
         </h4>
         <div className="space-y-1">
           {packageData.bus_segments.map((seg, i) => (
             <div key={seg.id || i} className="text-xs text-muted-foreground">
               {seg.company} ({seg.seat_class || "Executivo"}): {seg.origin} → {seg.destination}
             </div>
           ))}
         </div>
       </div>
     )}

     {Array.isArray(packageData?.options) && packageData.options.length > 0 && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-2">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
           <Layers className="size-4 text-primary" />
           <span>Opções Comparativas ({packageData.options.length})</span>
         </h4>
         <div className="space-y-1">
           {packageData.options.map((opt, i) => (
             <div key={opt.id || i} className="text-xs text-muted-foreground flex items-center justify-between gap-2">
               <span>{opt.name}{opt.hotel_name ? ` — ${opt.hotel_name}` : ""}</span>
               <span className="font-mono font-semibold text-foreground">
                 {opt.price_cents > 0 ? formatMoney(opt.price_cents, packageCurrency) : "Sob consulta"}
               </span>
             </div>
           ))}
         </div>
       </div>
     )}

     {packageData?.cancellation_policy && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Política de Cancelamento</h4>
         <p className="text-xs text-muted-foreground whitespace-pre-line">{packageData.cancellation_policy}</p>
       </div>
     )}

     {packageData?.special_notes && (
       <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
         <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Observações Especiais</h4>
         <p className="text-xs text-muted-foreground whitespace-pre-line">{packageData.special_notes}</p>
       </div>
     )}
   </div>
 )}

 {/* Ações de Logística e Exportação iCalendar (RFC 5545) */}
 <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-lg bg-card border border-border/70">
 <div className="space-y-1">
 <h4 className="text-xs font-bold text-foreground">Sincronização de Viagem</h4>
 <p className="text-xs text-muted-foreground">Exporte os horários de voos, hotéis e saídas para sua agenda digital.</p>
 </div>
 <Button
 type="button"
 variant="outline"
 onClick={handleExportCalendar}
 className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg shrink-0 gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
 >
 <Calendar className="size-4 text-primary" />
 <span>Salvar no Calendário (.ics)</span>
 </Button>
 </div>

 {/* Mapa Interativo ou Localização Oficial */}
 <div className="relative w-full rounded-lg overflow-hidden border border-border/60 shadow-xs">
 {(destination.lat && destination.lng) || (resort.lat && resort.lng) ? (
 <div className="h-56 sm:h-64 w-full">
 <MapLibreCanvas
 center={{
 lat: Number(destination.lat || resort.lat),
 lng: Number(destination.lng || resort.lng),
 }}
 zoom={13}
 markers={mapMarkers}
 />
 </div>
 ) : (
 <div className="p-6 bg-muted/10 flex flex-col items-center justify-center text-center space-y-2 border border-border/50 rounded-lg">
 <h4 className="text-xs font-bold text-foreground">{destination.name || productTitle}</h4>
 <p className="text-xs text-muted-foreground max-w-sm">
 {resort.location || destination.region || "Localização sob consulta com a agência parceira."}
 </p>
 </div>
 )}
 </div>
 </div>
 )}
 </main>

 {/* ── 3. Barra Fixa Inferior de Conversão (Bottom Booking Bar Dinâmica & Bilateral) ── */}
 <footer
   className={cn(
     "bg-background border-t border-border p-3 sm:p-4 pb-safe",
     isInteractivePreview
       ? "sticky bottom-0 z-20 w-full"
       : cn(
           "fixed bottom-0 z-30",
           effectiveCompact
             ? "left-0 right-0"
             : "left-1/2 -translate-x-1/2 w-full max-w-4xl rounded-t-lg border-x"
         )
   )}
 >
 <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
 <div className="flex flex-col">
 <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
 {resort.guests_text ? `Valor por pacote (${resort.guests_text})` : "Resumo de Valor"}
 </span>
 {totalCents > 0 ? (
 maxInstallments > 0 ? (
 <>
 <div className="flex items-baseline gap-2">
 <span className="text-xs font-semibold text-muted-foreground">{maxInstallments}x</span>
 <span className="text-base sm:text-lg font-bold text-foreground tracking-tight">
 {formattedInstallment}
 </span>
 {feeFreeInstallments >= maxInstallments ? (
 <span className="text-xs font-medium text-emerald-600">sem juros</span>
 ) : (
 <span className="text-xs font-medium text-muted-foreground">({feeFreeInstallments}x sem juros)</span>
 )}
 </div>
 <span className="text-xs text-muted-foreground">
 {pixDiscountPercent > 0 ? (
 <>ou <strong className="text-foreground">{formattedPixTotal}</strong> no PIX ({pixDiscountPercent}% off)</>
 ) : (
 <>ou {formattedTotal} à vista</>
 )}
 </span>
 </>
 ) : (
 <>
 <div className="flex items-baseline gap-2">
 <span className="text-base sm:text-lg font-bold text-foreground tracking-tight">
 {formattedTotal}
 </span>
 <span className="text-xs font-medium text-muted-foreground">à vista</span>
 </div>
 {pixDiscountPercent > 0 && (
 <span className="text-xs text-emerald-600 font-medium">
 ou {formattedPixTotal} no PIX ({pixDiscountPercent}% off)
 </span>
 )}
 </>
 )
 ) : (
 <div className="flex items-baseline gap-2">
 <span className="text-base sm:text-lg font-bold text-foreground tracking-tight">
 Sob Consulta
 </span>
 <span className="text-xs text-muted-foreground">(Consulte disponibilidade)</span>
 </div>
 )}
 </div>

 <Button
 type="button"
 size="lg"
 onClick={handleBooking}
 className="rounded-lg px-6 sm:px-8 h-11 text-xs sm:text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90  cursor-pointer flex items-center gap-2"
 >
 <MessageCircle className="size-4" />
 <span>Reservar Pacote</span>
 </Button>
 </div>
 </footer>
   </>
 )}
 </div>
 );
}
