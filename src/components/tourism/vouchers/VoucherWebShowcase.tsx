import React, { useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Info,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plane,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "sonner";
import { resolveVoucherThemeTokens } from "@/lib/tourism/proposal-theme-palettes";
import { FlightRouteMap } from "@/components/tourism/shared/FlightRouteMap";
import {
  buildUnifiedEmergencyGroups,
  classifyVoucherFlights,
} from "@/lib/tourism/voucher-emergency-defaults";
import {
  resolveAirlineCheckinInfo,
  resolveFlightLocator,
} from "@/lib/tourism/voucher-airline-checkin";
import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";
import { groupTravelersByFamilyOrRoom } from "@/lib/travel/traveler-family-scoping";
import type {
  VoucherMediaItem,
  VoucherRuleItem,
  VoucherStudioConfig,
} from "@/types/travel-vouchers";
import { cn } from "@/lib/utils";
import { formatBrDate as formatDateBr } from "@/lib/datetime";

export interface VoucherWebShowcaseProps {
  voucher: any;
  trip?: any;
  store?: {
    name?: string | null;
    logo_url?: string | null;
    whatsapp_phone?: string | null;
    brand_color?: string | null;
  } | null;
  compactPreview?: boolean;
  publicUrl?: string;
  isStandalonePublicView?: boolean;
}

const DEFAULT_TRAVELER_RULES: VoucherRuleItem[] = [
  {
    title: "Check-in Online e Cartão de Embarque",
    description:
      "O cartão de embarque (QR Code) é emitido exclusivamente pela companhia aérea ao fazer o check-in online (24h a 48h antes do voo) usando o código localizador.",
    badge: "Cia Aérea",
    highlight: true,
  },
  {
    title: "Antecedência no Aeroporto",
    description:
      "Compareça com antecedência mínima de 2 horas para voos nacionais e 3 horas para voos internacionais.",
    badge: "Aeroporto",
  },
  {
    title: "Documentação Oficial Obrigatória",
    description:
      "Documento oficial com foto (RG ou CNH dentro da validade). Para viagens internacionais, passaporte válido e vistos aplicáveis.",
    badge: "Documentos",
  },
  {
    title: "Horários Hoteleiros",
    description:
      "Check-in padrão a partir das 14h00 e check-out até 11h00/12h00 conforme política do estabelecimento.",
    badge: "Hospedagem",
  },
];

export function VoucherWebShowcase({
  voucher,
  trip,
  store,
  compactPreview = false,
  isStandalonePublicView = false,
}: VoucherWebShowcaseProps) {
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"servicos" | "destino" | "emergencia">("servicos");

  const handleCopyCode = (value: string, key: string, label = "Código") => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${label} ${value} copiado!`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const studioConfig: VoucherStudioConfig = useMemo(() => {
    const fromDirect = voucher?.studio_config;
    const fromInsurance = voucher?.insurance?.studio_config;
    return {
      theme_preset: "editorial",
      hero_layout: "split",
      show_qr_code: true,
      ...(fromInsurance || {}),
      ...(fromDirect || {}),
    };
  }, [voucher?.studio_config, voucher?.insurance?.studio_config]);

  const theme = useMemo(
    () =>
      resolveVoucherThemeTokens(
        studioConfig.theme_preset || "editorial",
        studioConfig.brand_color || store?.brand_color || undefined,
        studioConfig.font_preset || undefined,
        studioConfig.canvas_bg_color || undefined,
      ),
    [studioConfig.theme_preset, studioConfig.brand_color, studioConfig.font_preset, studioConfig.canvas_bg_color, store?.brand_color],
  );

  const hiddenSections = useMemo(
    () => new Set(Array.isArray(studioConfig.hidden_sections) ? studioConfig.hidden_sections : []),
    [studioConfig.hidden_sections],
  );
  const generalLocator = sanitizePlaceholderCode(studioConfig.general_locator) || null;

  const destination =
    voucher?.destination || trip?.destination_city || trip?.title || "Sua Viagem";
  const subtitle =
    studioConfig.subtitle ||
    trip?.title ||
    (trip?.travel_start_date
      ? `${formatDateBr(trip.travel_start_date)}${trip?.travel_end_date ? ` até ${formatDateBr(trip.travel_end_date)}` : ""}`
      : null);

  const voucherCode = voucher?.voucher_code || voucher?.voucher_number || "VOUCHER";
  const agencyName = store?.name || "Agência de Viagens";
  const agencyLogo = store?.logo_url || null;
  const cleanPhone = (store?.whatsapp_phone || "").replace(/\D/g, "");

  const [travelersViewMode, setTravelersViewMode] = useState<"card" | "list">("card");
  const passengers: any[] = Array.isArray(voucher?.passengers) ? voucher.passengers : [];
  const rooms: any[] = Array.isArray(trip?.rooms)
    ? trip.rooms
    : Array.isArray(voucher?.rooms)
      ? voucher.rooms
      : [];
  const travelerGroups = useMemo(
    () => groupTravelersByFamilyOrRoom(passengers, rooms),
    [passengers, rooms],
  );
  const flights: any[] = Array.isArray(voucher?.flights) ? voucher.flights : [];
  const hotels: any[] = Array.isArray(voucher?.hotels) ? voucher.hotels : [];
  const transfers: any[] = Array.isArray(voucher?.transfers) ? voucher.transfers : [];
  const tours: any[] = Array.isArray(voucher?.tours) ? voucher.tours : [];
  const itinerary: any[] =
    Array.isArray(voucher?.itinerary) && voucher.itinerary.length > 0
      ? voucher.itinerary
      : Array.isArray(trip?.itinerary)
        ? trip.itinerary
        : [];
  const mediaGallery: VoucherMediaItem[] = Array.isArray(studioConfig.media_gallery)
    ? studioConfig.media_gallery.filter((m) => Boolean(m?.url))
    : [];

  const coverUrl = voucher?.cover_image_url || mediaGallery[0]?.url || null;
  const heroLayout = studioConfig.hero_layout || "split";

  const rules: VoucherRuleItem[] =
    Array.isArray(studioConfig.rules) && studioConfig.rules.length > 0
      ? studioConfig.rules
      : DEFAULT_TRAVELER_RULES;

  const emergencyGroups = useMemo(
    () =>
      buildUnifiedEmergencyGroups({
        agencyName,
        agencyPhone: store?.whatsapp_phone || null,
        insuranceProvider: voucher?.insurance?.provider || null,
        insurancePhone: voucher?.insurance?.emergency_phone || null,
        voucherEmergencyContacts: Array.isArray(voucher?.emergency_contacts)
          ? voucher.emergency_contacts
          : [],
        studioLocalContacts: Array.isArray(studioConfig.local_emergency_contacts)
          ? studioConfig.local_emergency_contacts
          : [],
        portalLocalContacts: Array.isArray(trip?.portal_content?.local_contacts)
          ? trip.portal_content.local_contacts
          : [],
      }),
    [
      agencyName,
      store?.whatsapp_phone,
      voucher?.insurance?.provider,
      voucher?.insurance?.emergency_phone,
      voucher?.emergency_contacts,
      studioConfig.local_emergency_contacts,
      trip?.portal_content?.local_contacts,
    ],
  );

  const classifiedFlights = useMemo(() => classifyVoucherFlights(flights), [flights]);

  const destinationTips: string[] = useMemo(() => {
    const fromStudio = Array.isArray(studioConfig.destination_tips)
      ? studioConfig.destination_tips.filter(Boolean)
      : [];
    const fromPortal = Array.isArray(trip?.portal_content?.portal_tips)
      ? trip.portal_content.portal_tips.filter(Boolean)
      : [];
    return Array.from(new Set([...fromStudio, ...fromPortal]));
  }, [studioConfig.destination_tips, trip?.portal_content?.portal_tips]);

  const curatedTours: any[] = Array.isArray(trip?.portal_content?.curated_tours)
    ? trip.portal_content.curated_tours
    : [];
  const curatedPlaces: any[] = Array.isArray(trip?.portal_content?.curated_places)
    ? trip.portal_content.curated_places
    : [];
  const linkedTripId = voucher?.trip_id || trip?.id || null;

  const hasDestinationContent =
    destinationTips.length > 0 ||
    tours.length > 0 ||
    curatedTours.length > 0 ||
    curatedPlaces.length > 0 ||
    itinerary.length > 0;

  const hasEmergencyContent =
    !hiddenSections.has("emergency") &&
    (emergencyGroups.agencyContacts.length > 0 || emergencyGroups.localContacts.length > 0);

  const periodLabel = useMemo(() => {
    const start = studioConfig.travel_start_date || trip?.travel_start_date;
    const end = studioConfig.travel_end_date || trip?.travel_end_date;
    if (!start) return null;
    const formattedStart = formatDateBr(start);
    if (!formattedStart) return null;
    const formattedEnd = end ? formatDateBr(end) : null;
    return formattedEnd ? `${formattedStart} → ${formattedEnd}` : formattedStart;
  }, [studioConfig.travel_start_date, studioConfig.travel_end_date, trip?.travel_start_date, trip?.travel_end_date]);

  const servicesSummary = useMemo(() => {
    const parts: string[] = [];
    if (flights.length > 0) parts.push(`${flights.length} ${flights.length === 1 ? "voo" : "voos"}`);
    if (hotels.length > 0) parts.push(`${hotels.length} ${hotels.length === 1 ? "hotel" : "hotéis"}`);
    if (transfers.length > 0) parts.push(`${transfers.length} ${transfers.length === 1 ? "transfer" : "transfers"}`);
    if (tours.length > 0) parts.push(`${tours.length} ${tours.length === 1 ? "passeio" : "passeios"}`);
    if (voucher?.insurance?.provider || voucher?.insurance?.policy_number) parts.push("Seguro");
    return parts.join(" · ");
  }, [flights.length, hotels.length, transfers.length, tours.length, voucher?.insurance]);

  const cardSurfaceClass = cn(
    "rounded-2xl p-5 sm:p-6 transition-colors",
    theme.isDark ? "border border-border/30" : "border border-border/70",
  );

  return (
    <div
      className={cn(
        "w-full min-h-full font-sans antialiased",
        compactPreview ? "max-w-md mx-auto rounded-2xl overflow-hidden border border-border/70" : "",
      )}
      style={{
        backgroundColor: theme.pageBg,
        color: theme.textPrimary,
        fontFamily: theme.bodyFont,
      }}
    >
      {/* ── 1. HERO DO VOUCHER DIGITAL ── */}
      <section
        className="relative overflow-hidden border-b"
        style={{
          backgroundColor: theme.cardBg,
          borderColor: theme.cardBorder,
        }}
      >
        <div
          className={cn(
            "mx-auto px-4 sm:px-8 py-6 sm:py-10",
            compactPreview ? "max-w-md" : "max-w-5xl",
          )}
        >
          {/* Topo: Agência (omitido quando já exibido na barra pública standalone) */}
          {!isStandalonePublicView && (
            <div className="flex items-center justify-between gap-4 pb-6">
              <div className="flex items-center gap-3 min-w-0">
                {agencyLogo ? (
                  <img
                    src={agencyLogo}
                    alt={agencyName}
                    className="h-10 w-auto max-w-36 object-contain rounded-lg"
                  />
                ) : (
                  <div
                    className="size-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                  >
                    <Compass className="size-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider break-words" style={{ color: theme.textMuted }}>
                    Voucher de Viagem
                  </p>
                  <p className="text-sm font-bold break-words" style={{ color: theme.textPrimary }}>
                    {agencyName}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className="font-mono text-xs font-bold shrink-0"
                style={{ borderColor: theme.cardBorder, color: theme.textMuted }}
              >
                {voucherCode}
              </Badge>
            </div>
          )}

          {/* Conteúdo Hero conforme Layout */}
          {heroLayout === "immersive" && coverUrl ? (
            <div className="relative rounded-2xl overflow-hidden min-h-72 flex items-end">
              <img
                src={coverUrl}
                alt={destination}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-neutral-950/55" />
              <div className="relative z-10 p-6 sm:p-8 w-full flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-neutral-50">
                <div className="space-y-2">
                  <Badge className="font-mono text-xs font-bold bg-neutral-950/70 text-neutral-50 border-neutral-50/20">
                    {voucherCode}
                  </Badge>
                  <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-neutral-50">
                    {destination}
                  </h1>
                  {subtitle && <p className="text-sm text-neutral-200 max-w-xl">{subtitle}</p>}
                </div>
                {cleanPhone && (
                  <Button
                    asChild
                    className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2 shrink-0"
                    style={{ backgroundColor: theme.accentHex, color: theme.accentTextOn }}
                  >
                    <a
                      href={`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(`Olá! Sobre meu voucher ${voucherCode} (${destination}).`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="size-4" />
                      <span>Plantão Agência</span>
                    </a>
                  </Button>
                )}
              </div>
            </div>
          ) : heroLayout === "gallery_mosaic_3" && coverUrl ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="font-mono text-xs font-bold"
                    style={{ borderColor: theme.accentHex, color: theme.accentHex }}
                  >
                    {voucherCode}
                  </Badge>
                  {trip?.trip_number && (
                    <Badge variant="outline" className="font-mono text-xs" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                      Viagem {trip.trip_number}
                    </Badge>
                  )}
                </div>
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight">{destination}</h1>
                {subtitle && (
                  <p className="text-sm sm:text-base" style={{ color: theme.textMuted }}>
                    {subtitle}
                  </p>
                )}
              </div>
              <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-3")}>
                <button
                  type="button"
                  onClick={() => setLightboxUrl(coverUrl)}
                  className="sm:col-span-2 aspect-video rounded-2xl overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img src={coverUrl} alt={destination} className="w-full h-full object-cover" />
                </button>
                <div className="grid grid-cols-2 sm:grid-cols-1 gap-3">
                  {mediaGallery.slice(0, 2).map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxUrl(item.url)}
                      className="aspect-video rounded-xl overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <img src={item.url} alt={item.caption || destination} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-6 items-center",
                heroLayout === "split" && coverUrl && !compactPreview
                  ? "grid-cols-1 md:grid-cols-12"
                  : "grid-cols-1",
              )}
            >
              <div className={cn("space-y-3", heroLayout === "split" && coverUrl && !compactPreview ? "md:col-span-7" : "")}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="font-mono text-xs font-bold"
                    style={{ borderColor: theme.accentHex, color: theme.accentHex, backgroundColor: theme.softAccentBg }}
                  >
                    {voucherCode}
                  </Badge>
                  {generalLocator && (
                    <Badge
                      variant="outline"
                      className="font-mono text-xs font-bold"
                      style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                    >
                      LOC: {generalLocator}
                    </Badge>
                  )}
                  {trip?.trip_number && (
                    <Badge variant="outline" className="font-mono text-xs" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                      Viagem {trip.trip_number}
                    </Badge>
                  )}
                </div>

                <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
                  {destination}
                </h1>
                {subtitle && (
                  <p className="text-sm sm:text-base leading-relaxed" style={{ color: theme.textMuted }}>
                    {subtitle}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {cleanPhone && (
                    <Button
                      asChild
                      className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2"
                      style={{ backgroundColor: theme.accentHex, color: theme.accentTextOn }}
                    >
                      <a
                        href={`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(`Olá! Estou com meu voucher ${voucherCode} (${destination}).`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle className="size-4" />
                        <span>Falar com a Agência</span>
                      </a>
                    </Button>
                  )}
                  {!isStandalonePublicView && linkedTripId && (
                    <Button
                      asChild
                      variant="outline"
                      className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2"
                      style={{
                        borderColor: theme.accentHex,
                        backgroundColor: theme.softAccentBg,
                        color: theme.accentHex,
                      }}
                    >
                      <a
                        href={
                          (trip as any)?.portal_token
                            ? `/viajante/viagem/${linkedTripId}?token=${encodeURIComponent(String((trip as any).portal_token))}`
                            : `/viajante/viagem/${linkedTripId}`
                        }
                      >
                        <Smartphone className="size-4" />
                        <span>Minha Viagem (App)</span>
                      </a>
                    </Button>
                  )}
                  {generalLocator && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCopyCode(generalLocator, "hero-loc", "Localizador")}
                      className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2"
                      style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                    >
                      {copiedKey === "hero-loc" ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                      <span className="font-mono">
                        {copiedKey === "hero-loc" ? "Localizador copiado" : `Copiar LOC: ${generalLocator}`}
                      </span>
                    </Button>
                  )}
                </div>
              </div>

              {heroLayout !== "minimal" && coverUrl && (
                <div className={cn(heroLayout === "split" && !compactPreview ? "md:col-span-5" : "")}>
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(coverUrl)}
                    className="w-full aspect-video rounded-2xl overflow-hidden block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img src={coverUrl} alt={destination} className="w-full h-full object-cover" />
                  </button>
                </div>
              )}
            </div>
          )}
          {/* Faixa Executiva de Resumo da Viagem */}
          {(periodLabel || passengers.length > 0 || servicesSummary || generalLocator) && (
            <div
              className={cn(
                "mt-6 pt-5 border-t grid gap-3",
                compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4",
              )}
              style={{ borderColor: theme.cardBorder }}
            >
              {periodLabel && (
                <div className="space-y-1">
                  <span className="text-xs font-medium block" style={{ color: theme.textMuted }}>
                    Período
                  </span>
                  <span className="text-xs sm:text-sm font-bold block break-words">{periodLabel}</span>
                </div>
              )}
              {passengers.length > 0 && (
                <div className="space-y-1">
                  <span className="text-xs font-medium block" style={{ color: theme.textMuted }}>
                    Viajantes
                  </span>
                  <span className="text-xs sm:text-sm font-bold block">
                    {passengers.length} {passengers.length === 1 ? "titular" : "titulares"}
                  </span>
                </div>
              )}
              {servicesSummary && (
                <div className="space-y-1">
                  <span className="text-xs font-medium block" style={{ color: theme.textMuted }}>
                    Serviços Confirmados
                  </span>
                  <span className="text-xs sm:text-sm font-bold block break-words">{servicesSummary}</span>
                </div>
              )}
              <div className="space-y-1">
                <span className="text-xs font-medium block" style={{ color: theme.textMuted }}>
                  Código do Voucher
                </span>
                <span className="text-xs sm:text-sm font-mono font-bold block">{voucherCode}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── 2. RÉGUA DE ABAS DO VOUCHER DIGITAL (OMISSÃO DINÂMICA DE ABAS VAZIAS) ── */}
      {(hasDestinationContent || hasEmergencyContent) && (
        <div
          className={cn("border-b", !isStandalonePublicView && "sticky top-0 z-20")}
          style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
        >
          <div
            className={cn(
              "mx-auto px-4 sm:px-8 py-3 flex flex-wrap items-center gap-2",
              compactPreview ? "max-w-md" : "max-w-5xl",
            )}
          >
            {[
              { id: "servicos" as const, label: "Voucher & Serviços", icon: Ticket, visible: true },
              {
                id: "destino" as const,
                label: "O que fazer no destino",
                icon: Compass,
                visible: hasDestinationContent,
              },
              {
                id: "emergencia" as const,
                label: "Emergência",
                icon: PhoneCall,
                visible: hasEmergencyContent,
              },
            ]
              .filter((tab) => tab.visible)
              .map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
                    style={
                      isActive
                        ? { backgroundColor: theme.accentHex, color: theme.accentTextOn }
                        : { backgroundColor: theme.cardAltBg, color: theme.textMuted }
                    }
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* ── 3. CORPO MODULAR DO VOUCHER DIGITAL ── */}
      <div
        className={cn(
          "mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6",
          compactPreview ? "max-w-md" : "max-w-5xl",
        )}
      >
        {activeTab === "servicos" && (
        <>
        {/* Passageiros agrupados por Quarto / Família com modo Card vs Lista */}
        {passengers.length > 0 && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Users className="size-4" style={{ color: theme.accentHex }} />
                <h2 className="text-sm font-bold uppercase tracking-wider">Viajantes &amp; Grupos Familiares</h2>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="inline-flex rounded-lg border p-1"
                  style={{ borderColor: theme.cardBorder, backgroundColor: theme.cardAltBg }}
                  role="group"
                  aria-label="Modo de visualização dos viajantes"
                >
                  <button
                    type="button"
                    onClick={() => setTravelersViewMode("card")}
                    aria-pressed={travelersViewMode === "card"}
                    aria-label="Visualizar em cards"
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-md inline-flex items-center gap-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      travelersViewMode === "card" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
                    )}
                  >
                    <LayoutGrid className="size-4" aria-hidden="true" />
                    <span>Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTravelersViewMode("list")}
                    aria-pressed={travelersViewMode === "list"}
                    aria-label="Visualizar em lista"
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-md inline-flex items-center gap-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      travelersViewMode === "list" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
                    )}
                  >
                    <List className="size-4" aria-hidden="true" />
                    <span>Lista</span>
                  </button>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-xs font-semibold"
                  style={{ borderColor: theme.cardBorder, color: theme.textMuted }}
                >
                  {passengers.length} {passengers.length === 1 ? "viajante" : "viajantes"}
                </Badge>
              </div>
            </div>

            <div className="space-y-5">
              {travelerGroups.map((grp) => (
                <div key={grp.groupKey} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: theme.cardBorder }}>
                    <span className="text-xs font-bold uppercase tracking-wider" style={{ color: theme.accentHex }}>
                      {grp.title}
                    </span>
                    <span className="text-xs font-mono" style={{ color: theme.textMuted }}>
                      {grp.members.length} {grp.members.length === 1 ? "pessoa" : "pessoas"}
                    </span>
                  </div>

                  {travelersViewMode === "card" ? (
                    <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                      {grp.members.map((m, idx) => {
                        const initials = m.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((w) => w[0]?.toUpperCase() || "")
                          .join("");
                        return (
                          <div
                            key={m.id || `${grp.groupKey}-${idx}`}
                            className="p-3 sm:p-4 rounded-xl flex items-start justify-between gap-3"
                            style={{ backgroundColor: theme.cardAltBg }}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div
                                className="size-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-1"
                                style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                                aria-hidden="true"
                              >
                                {initials || idx + 1}
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold break-words">{m.name}</p>
                                  <Badge
                                    variant={m.isLead ? "default" : "secondary"}
                                    className="text-3xs px-2 py-0 font-semibold"
                                  >
                                    {m.roleLabel}
                                  </Badge>
                                </div>
                                {m.document && (
                                  <p className="text-xs font-mono" style={{ color: theme.textMuted }}>
                                    Doc: {m.document}
                                  </p>
                                )}
                                {(m.birth_date || m.age != null) && (
                                  <p className="text-xs tabular-nums" style={{ color: theme.textMuted }}>
                                    {m.birth_date ? `Nasc.: ${formatDateBr(m.birth_date)}` : ""}
                                    {m.birth_date && m.age != null ? " · " : ""}
                                    {m.age != null ? `${m.age} anos` : ""}
                                  </p>
                                )}
                                {m.ticket_number && (
                                  <p className="text-xs font-mono" style={{ color: theme.textMuted }}>
                                    Bilhete: {m.ticket_number}
                                  </p>
                                )}
                                {m.guardianName && (
                                  <p className="text-xs" style={{ color: theme.textMuted }}>
                                    Resp.: {m.guardianName}
                                  </p>
                                )}
                                {(m.phone || m.email) && (
                                  <p className="text-xs truncate" style={{ color: theme.textMuted }}>
                                    {[m.phone, m.email].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </div>
                            </div>
                            {m.seat && (
                              <Badge variant="outline" className="font-mono text-xs shrink-0" style={{ borderColor: theme.cardBorder }}>
                                Assento {m.seat}
                              </Badge>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="divide-y rounded-xl overflow-hidden border" style={{ borderColor: theme.cardBorder }}>
                      {grp.members.map((m, idx) => (
                        <div
                          key={m.id || `${grp.groupKey}-list-${idx}`}
                          className="px-3 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{ backgroundColor: theme.cardAltBg }}
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <Badge variant={m.isLead ? "default" : "secondary"} className="text-3xs px-2 py-0 font-semibold">
                              {m.roleLabel}
                            </Badge>
                            <span className="font-bold">{m.name}</span>
                            {m.guardianName && (
                              <span style={{ color: theme.textMuted }}>· Resp.: {m.guardianName}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 font-mono text-xs" style={{ color: theme.textMuted }}>
                            {m.document && <span>Doc: {m.document}</span>}
                            {m.birth_date && <span>Nasc.: {formatDateBr(m.birth_date)}</span>}
                            {m.ticket_number && <span>ETK: {m.ticket_number}</span>}
                            {m.seat && <span>Assento {m.seat}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Voos (Separados com clareza em Ida / Volta / Trechos + Check-in Real da Cia Aérea) */}
        {flights.length > 0 && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <div
                  className="size-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                >
                  <Plane className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider">Voos & Check-in Aéreo</h2>
                  <p className="text-xs" style={{ color: theme.textMuted }}>
                    {classifiedFlights.outbound.length > 0 && classifiedFlights.inbound.length > 0
                      ? "Trechos de ida e volta organizados por etapa"
                      : `${flights.length} trecho(s) aéreo(s) confirmado(s)`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {classifiedFlights.outbound.length > 0 && (
                  <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold text-xs">
                    Ida ({classifiedFlights.outbound.length})
                  </Badge>
                )}
                {classifiedFlights.inbound.length > 0 && (
                  <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold text-xs">
                    Volta ({classifiedFlights.inbound.length})
                  </Badge>
                )}
              </div>
            </div>

            {/* Aviso operacional claro: QR Code de embarque é emitido pela cia aérea */}
            <div
              className="p-4 rounded-xl mb-4 flex items-start gap-3 text-xs"
              style={{ backgroundColor: theme.softAccentBg, color: theme.textPrimary }}
            >
              <Info className="size-4 shrink-0 mt-1" style={{ color: theme.accentHex }} />
              <div className="space-y-1">
                <p className="font-bold">Cartão de embarque (QR Code) emitido pela companhia aérea</p>
                <p className="leading-relaxed" style={{ color: theme.textMuted }}>
                  Este documento confirma sua reserva pela agência. Para embarcar no aeroporto, realize o check-in online no site ou app da companhia aérea utilizando o código localizador (PNR) de cada trecho.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {classifiedFlights.items.map(({ flight: f, index: idx, direction, directionLabel }) => {
                const isOutbound = direction === "ida";
                const isInbound = direction === "volta";
                const dirBadgeClass = isOutbound
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                  : isInbound
                    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30"
                    : "bg-warning/15 text-warning-strong border border-warning/30";
                const dirAccentBorder = isOutbound
                  ? "border-l-4 border-l-emerald-500"
                  : isInbound
                    ? "border-l-4 border-l-sky-500"
                    : "border-l-4 border-l-warning";

                const cleanLocator = resolveFlightLocator(f);
                const airlineName = f.airline_name || f.airline || "";
                const flightNumber = f.flight_number || f.flightNumber || "";
                const checkinInfo = resolveAirlineCheckinInfo(airlineName, flightNumber);
                const copyId = `flight-loc-${idx}`;

                return (
                  <div
                    key={idx}
                    className={cn("p-4 rounded-xl space-y-4 border", dirAccentBorder)}
                    style={{ backgroundColor: theme.cardAltBg, borderColor: theme.cardBorder }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={cn("text-xs font-bold uppercase tracking-wide", dirBadgeClass)}>
                          {directionLabel}
                        </Badge>
                        <span className="text-base font-black break-words">
                          {f.origin || "Origem"} → {f.destination || "Destino"}
                        </span>
                        {(airlineName || flightNumber) && (
                          <span className="text-xs font-semibold" style={{ color: theme.textMuted }}>
                            {[airlineName, flightNumber].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {cleanLocator && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleCopyCode(cleanLocator, copyId, "Localizador")}
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg font-mono text-xs font-bold gap-2"
                            style={{
                              backgroundColor: theme.softAccentBg,
                              borderColor: theme.accentHex,
                              color: theme.accentHex,
                            }}
                          >
                            {copiedKey === copyId ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                            <span>{copiedKey === copyId ? "Copiado" : `LOC: ${cleanLocator}`}</span>
                          </Button>
                        )}
                        {checkinInfo && (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-bold gap-2"
                            style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                          >
                            <a
                              href={checkinInfo.checkinUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <ExternalLink className="size-3.5" />
                              <span>Check-in {checkinInfo.iataCode}</span>
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className={cn("grid gap-3 text-xs", compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Data</span>
                        <span className="font-semibold">
                          {formatDateBr(f.departure_date || f.date || f.departureDate) || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Horário</span>
                        <span className="font-semibold font-mono">
                          {f.departure_time || f.departureTime || "—"}
                          {(f.arrival_time || f.arrivalTime) ? ` → ${f.arrival_time || f.arrivalTime}` : ""}
                        </span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Bagagem</span>
                        <span className="font-semibold">
                          {f.baggage || f.baggage_included || "Conforme bilhete"}
                        </span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Classe / Assento</span>
                        <span className="font-semibold break-words">
                          {[
                            f.class || f.cabinClass || "Econômica",
                            f.seat ? `Assento ${f.seat}` : "",
                            f.terminal ? `T${f.terminal}` : "",
                            f.gate ? `Portão ${f.gate}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    </div>

                    {checkinInfo && (
                      <p className="text-xs pt-2 border-t" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                        {checkinInfo.windowHint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {!hiddenSections.has("flight_route_map") &&
              flights.some((f: any) => Boolean(f.origin && f.destination)) && (
                <div className="mt-4">
                  <FlightRouteMap
                    segments={flights.map((f: any) => ({
                      origin_iata: f.origin,
                      destination_iata: f.destination,
                      airline: f.airline,
                      flight_number: f.flight_number || f.flightNumber,
                    }))}
                    tone={theme.isDark ? "dark" : "light"}
                    accentColor={theme.accentHex}
                    heightClass="h-56 sm:h-64"
                  />
                </div>
              )}
          </section>
        )}

        {/* Hospedagens */}
        {hotels.length > 0 && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex items-center gap-2 mb-4">
              <Building2 className="size-4" style={{ color: theme.accentHex }} />
              <h2 className="text-sm font-bold uppercase tracking-wider">Hospedagem</h2>
            </div>
            <div className="space-y-3">
              {hotels.map((h: any, idx: number) => {
                const hotelName = h.hotel_name || h.name || h.hotelName || "Hotel";
                const confirmationCode = sanitizePlaceholderCode(
                  h.confirmation || h.confirmation_id || h.confirmationCode,
                );
                const hotelCopyId = `hotel-conf-${idx}`;
                const mapsQuery = [hotelName, h.address, h.city || destination].filter(Boolean).join(" ");

                return (
                  <div
                    key={idx}
                    className="p-4 rounded-xl flex flex-col sm:flex-row gap-4"
                    style={{ backgroundColor: theme.cardAltBg }}
                  >
                    {h.photo_url && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(h.photo_url)}
                        className="w-full sm:w-36 aspect-video sm:aspect-square rounded-xl overflow-hidden shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <img src={h.photo_url} alt={hotelName} className="w-full h-full object-cover" />
                      </button>
                    )}
                    <div className="flex-1 min-w-0 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold break-words">{hotelName}</h3>
                          {(h.city || h.address) && (
                            <p className="text-xs flex items-center gap-1 break-words" style={{ color: theme.textMuted }}>
                              <MapPin className="size-3.5 shrink-0" />
                              <span>{[h.city, h.address].filter(Boolean).join(" · ")}</span>
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {confirmationCode && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopyCode(confirmationCode, hotelCopyId, "Reserva")}
                              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg font-mono text-xs font-bold gap-2"
                              style={{
                                backgroundColor: theme.softAccentBg,
                                borderColor: theme.accentHex,
                                color: theme.accentHex,
                              }}
                            >
                              {copiedKey === hotelCopyId ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                              <span>{copiedKey === hotelCopyId ? "Copiado" : `Reserva: ${confirmationCode}`}</span>
                            </Button>
                          )}
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-bold gap-2"
                            style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                          >
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MapPin className="size-3.5" />
                              <span>Mapa</span>
                            </a>
                          </Button>
                        </div>
                      </div>

                      <div className={cn("grid gap-3 text-xs", compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
                        <div>
                          <span className="block" style={{ color: theme.textMuted }}>Check-in</span>
                          <span className="font-semibold">
                            {formatDateBr(h.checkin_date || h.checkin || h.checkInDate || h.checkIn) || "—"}
                          </span>
                        </div>
                        <div>
                          <span className="block" style={{ color: theme.textMuted }}>Check-out</span>
                          <span className="font-semibold">
                            {formatDateBr(h.checkout_date || h.checkout || h.checkOutDate || h.checkOut) || "—"}
                          </span>
                        </div>
                        <div>
                          <span className="block" style={{ color: theme.textMuted }}>Acomodação</span>
                          <span className="font-semibold break-words">
                            {h.room_category || h.room_type || h.roomType || "Conforme reserva"}
                          </span>
                        </div>
                        <div>
                          <span className="block" style={{ color: theme.textMuted }}>Regime</span>
                          <span className="font-semibold break-words">
                            {h.board_basis || h.meal_plan || h.boardBasis || "Conforme reserva"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Transfers & Passeios */}
        {(transfers.length > 0 || tours.length > 0) && (
          <div className={cn("grid gap-6", compactPreview ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2")}>
            {transfers.length > 0 && (
              <section
                className={cardSurfaceClass}
                style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Car className="size-4" style={{ color: theme.accentHex }} />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Transfers & Receptivo</h2>
                </div>
                <div className="space-y-3">
                  {transfers.map((t: any, idx: number) => (
                    <div key={idx} className="p-4 rounded-xl space-y-2" style={{ backgroundColor: theme.cardAltBg }}>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold">{t.type || t.name || "Transfer Executivo"}</p>
                        {(t.confirmation || t.confirmationCode) && (
                          <span className="text-xs font-mono font-semibold" style={{ color: theme.accentHex }}>
                            {t.confirmation || t.confirmationCode}
                          </span>
                        )}
                      </div>
                      {(t.origin || t.pickupLocation || t.destination || t.dropoffLocation) && (
                        <p className="text-xs" style={{ color: theme.textMuted }}>
                          {t.origin || t.pickupLocation || "Origem"} → {t.destination || t.dropoffLocation || "Destino"}
                        </p>
                      )}
                      <p className="text-xs font-mono" style={{ color: theme.textMuted }}>
                        {[
                          formatDateBr(t.date),
                          t.pickup_time || t.pickupTime,
                          t.vehicleType,
                          t.driverName ? `Motorista: ${t.driverName}` : "",
                          t.driverPhone || t.driverContact,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {tours.length > 0 && (
              <section
                className={cardSurfaceClass}
                style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Ticket className="size-4" style={{ color: theme.accentHex }} />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Passeios & Ingressos</h2>
                </div>
                <div className="space-y-3">
                  {tours.map((tour: any, idx: number) => {
                    const tourInclusions: string[] = Array.isArray(tour.inclusions)
                      ? tour.inclusions
                      : Array.isArray(tour.included)
                        ? tour.included
                        : [];
                    const tourTips: string[] = Array.isArray(tour.recommendations)
                      ? tour.recommendations
                      : Array.isArray(tour.what_to_bring)
                        ? tour.what_to_bring
                        : [];
                    const tourContactDigits = String(tour.contact_phone || "").replace(/\D/g, "");
                    const tourMapsQuery = tour.address || tour.meeting_point || tour.location;

                    return (
                      <div key={idx} className="p-4 rounded-xl space-y-3" style={{ backgroundColor: theme.cardAltBg }}>
                        <div className="flex gap-3 items-start">
                          {tour.photo_url && (
                            <img
                              src={tour.photo_url}
                              alt={tour.title || "Passeio"}
                              className="size-16 rounded-lg object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-bold break-words">{tour.title || "Passeio Turístico"}</p>
                              {tour.confirmation_code && (
                                <span
                                  className="text-xs font-mono font-bold px-2 py-1 rounded-md border"
                                  style={{ borderColor: theme.cardBorder }}
                                >
                                  #{tour.confirmation_code}
                                </span>
                              )}
                            </div>
                            <p className="text-xs" style={{ color: theme.textMuted }}>
                              {[
                                formatDateBr(tour.date),
                                tour.pickup_time ? `Busca ${tour.pickup_time}` : null,
                                tour.start_time ? `Início ${tour.start_time}` : null,
                                tour.end_time ? `Término ${tour.end_time}` : null,
                                tour.duration,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                            {(tour.meeting_point || tour.address || tour.location) && (
                              <p className="text-xs break-words" style={{ color: theme.textMuted }}>
                                Local / Encontro: <strong>{[tour.meeting_point, tour.address || tour.location].filter(Boolean).join(" — ")}</strong>
                              </p>
                            )}
                            {(tour.supplier || tour.contact_name || tour.contact_phone) && (
                              <p className="text-xs break-words" style={{ color: theme.textMuted }}>
                                Apoio: {[tour.supplier, tour.contact_name, tour.contact_phone].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        </div>

                        {(tour.description || tour.full_itinerary) && (
                          <p className="text-xs whitespace-pre-line leading-relaxed pt-2 border-t" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                            {tour.full_itinerary || tour.description}
                          </p>
                        )}

                        {tourInclusions.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {tourInclusions.map((inc, iIdx) => (
                              <span
                                key={iIdx}
                                className="text-xs px-2 py-1 rounded-full border"
                                style={{ borderColor: theme.cardBorder }}
                              >
                                Incluso: {inc}
                              </span>
                            ))}
                          </div>
                        )}

                        {tourTips.length > 0 && (
                          <p className="text-xs" style={{ color: theme.textMuted }}>
                            O que levar: {tourTips.join(" · ")}
                          </p>
                        )}

                        {(tourContactDigits.length >= 10 || tourMapsQuery) && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {tourContactDigits.length >= 10 && (
                              <a
                                href={`https://wa.me/${tourContactDigits.startsWith("55") ? tourContactDigits : `55${tourContactDigits}`}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold border"
                                style={{ borderColor: theme.cardBorder }}
                              >
                                <Phone className="size-3.5" /> Falar com Receptivo
                              </a>
                            )}
                            {tourMapsQuery && (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(tourMapsQuery))}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold border"
                                style={{ borderColor: theme.cardBorder }}
                              >
                                <MapPin className="size-3.5" /> Abrir Ponto no Mapa
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Galeria de Fotos & Mídias */}
        {!hiddenSections.has("gallery") && mediaGallery.length > 0 && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex items-center gap-2 mb-4">
              <Compass className="size-4" style={{ color: theme.accentHex }} />
              <h2 className="text-sm font-bold uppercase tracking-wider">Galeria da Viagem</h2>
            </div>
            <div className={cn("grid gap-3", compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
              {mediaGallery.map((m, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLightboxUrl(m.url)}
                  className="aspect-video rounded-xl overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {m.type === "video" || m.url.toLowerCase().endsWith(".mp4") ? (
                    <video src={m.url} className="w-full h-full object-cover" muted playsInline />
                  ) : (
                    <img src={m.url} alt={m.caption || destination} className="w-full h-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Seguro Viagem */}
        {voucher?.insurance && (voucher.insurance.provider || voucher.insurance.policy_number) && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck className="size-4" style={{ color: theme.accentHex }} />
              <h2 className="text-sm font-bold uppercase tracking-wider">Seguro Assistência Viagem</h2>
            </div>
            <div className={cn("grid gap-3 text-xs", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-3")}>
              <div>
                <span className="block" style={{ color: theme.textMuted }}>Seguradora</span>
                <span className="font-bold">{voucher.insurance.provider || "—"}</span>
              </div>
              <div>
                <span className="block" style={{ color: theme.textMuted }}>Apólice</span>
                <span className="font-mono font-bold">{voucher.insurance.policy_number || "—"}</span>
              </div>
              <div>
                <span className="block" style={{ color: theme.textMuted }}>Emergência 24h</span>
                <span className="font-mono font-bold">{voucher.insurance.emergency_phone || "—"}</span>
              </div>
            </div>
          </section>
        )}

        {/* Orientações & Notas do Viajante */}
        {!hiddenSections.has("rules") && (
        <section
          className={cardSurfaceClass}
          style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Info className="size-4" style={{ color: theme.accentHex }} />
            <h2 className="text-sm font-bold uppercase tracking-wider">Orientações Importantes</h2>
          </div>

          {studioConfig.traveler_notes && (
            <div
              className="p-4 rounded-xl mb-4 text-xs leading-relaxed whitespace-pre-line"
              style={{ backgroundColor: theme.softAccentBg, color: theme.textPrimary }}
            >
              {studioConfig.traveler_notes}
            </div>
          )}

          <div className="space-y-3">
            {rules.map((rule, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl flex items-start gap-3"
                style={{ backgroundColor: theme.cardAltBg }}
              >
                <CheckCircle2 className="size-4 shrink-0 mt-1" style={{ color: theme.accentHex }} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold">{rule.title}</p>
                    {rule.badge && (
                      <Badge variant="outline" className="text-2xs" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                        {rule.badge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
                    {rule.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
        )}
        </>
        )}

        {/* ── ABA 2: O QUE FAZER NO DESTINO ── */}
        {activeTab === "destino" && (
          <div className="space-y-6">
            {/* Dicas Práticas do Destino */}
            <section
              className={cardSurfaceClass}
              style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <div
                    className="size-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                  >
                    <Sparkles className="size-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider">O que fazer em {destination}</h2>
                    <p className="text-xs" style={{ color: theme.textMuted }}>
                      Roteiro, passeios confirmados e recomendações da agência
                    </p>
                  </div>
                </div>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 rounded-xl text-xs font-bold gap-2"
                  style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                >
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`O que fazer em ${destination}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="size-3.5" />
                    <span>Explorar no Mapa</span>
                  </a>
                </Button>
              </div>

              {destinationTips.length > 0 ? (
                <div className="space-y-3">
                  {destinationTips.map((tip, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl flex items-start gap-3 text-xs"
                      style={{ backgroundColor: theme.cardAltBg }}
                    >
                      <CheckCircle2 className="size-4 shrink-0 mt-1" style={{ color: theme.accentHex }} />
                      <p className="leading-relaxed whitespace-pre-line">{tip}</p>
                    </div>
                  ))}
                </div>
              ) : (
                tours.length === 0 &&
                curatedTours.length === 0 &&
                curatedPlaces.length === 0 &&
                itinerary.length === 0 && (
                  <div
                    className="p-5 rounded-xl text-center space-y-3"
                    style={{ backgroundColor: theme.cardAltBg }}
                  >
                    <p className="text-xs font-semibold">
                      Ainda não há roteiro ou dicas personalizadas cadastradas para este voucher.
                    </p>
                    {cleanPhone && (
                      <Button
                        asChild
                        size="sm"
                        className="h-11 min-h-11 rounded-xl text-xs font-bold gap-2"
                        style={{ backgroundColor: theme.accentHex, color: theme.accentTextOn }}
                      >
                        <a
                          href={`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(`Olá! Gostaria de dicas de passeios e o que fazer em ${destination}.`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-4" />
                          <span>Pedir Dicas à Agência</span>
                        </a>
                      </Button>
                    )}
                  </div>
                )
              )}
            </section>

            {/* Passeios Inclusos e Indicados */}
            {(tours.length > 0 || curatedTours.length > 0) && (
              <section
                className={cardSurfaceClass}
                style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Ticket className="size-4" style={{ color: theme.accentHex }} />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Passeios & Experiências</h2>
                </div>
                <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                  {tours.map((tour: any, idx: number) => (
                    <div
                      key={`vt-${idx}`}
                      className="p-4 rounded-xl space-y-2 border-l-4 border-l-emerald-500"
                      style={{ backgroundColor: theme.cardAltBg }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-2xs font-bold">
                          Incluso no Voucher
                        </Badge>
                        {tour.date && (
                          <span className="text-xs font-mono" style={{ color: theme.textMuted }}>
                            {formatDateBr(tour.date)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold">{tour.title || "Passeio"}</p>
                      {(tour.duration || tour.location || tour.meeting_point) && (
                        <p className="text-xs" style={{ color: theme.textMuted }}>
                          {[tour.duration, tour.location || tour.meeting_point].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {tour.notes && <p className="text-xs leading-relaxed">{tour.notes}</p>}
                    </div>
                  ))}
                  {curatedTours.map((ct: any, idx: number) => (
                    <div
                      key={`ct-${idx}`}
                      className="p-4 rounded-xl space-y-2"
                      style={{ backgroundColor: theme.cardAltBg }}
                    >
                      <Badge
                        className="text-2xs font-bold"
                        style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                      >
                        Indicado pela Agência
                      </Badge>
                      <p className="text-sm font-bold">{ct.title}</p>
                      {ct.description && (
                        <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
                          {ct.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Lugares & Gastronomia */}
            {curatedPlaces.length > 0 && (
              <section
                className={cardSurfaceClass}
                style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <MapPin className="size-4" style={{ color: theme.accentHex }} />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Lugares & Gastronomia</h2>
                </div>
                <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                  {curatedPlaces.map((cp: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl flex items-center justify-between gap-3"
                      style={{ backgroundColor: theme.cardAltBg }}
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold break-words">{cp.name}</p>
                        {cp.category && (
                          <Badge variant="outline" className="text-2xs" style={{ borderColor: theme.cardBorder }}>
                            {cp.category}
                          </Badge>
                        )}
                        {cp.agency_tip && (
                          <p className="text-xs" style={{ color: theme.textMuted }}>{cp.agency_tip}</p>
                        )}
                      </div>
                      <Button asChild size="sm" variant="outline" className="h-11 min-h-11 rounded-xl text-xs font-bold shrink-0">
                        <a
                          href={
                            cp.maps_url ||
                            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${cp.name} ${destination}`)}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Mapa
                        </a>
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Roteiro Dia a Dia */}
            {itinerary.length > 0 && (
              <section
                className={cardSurfaceClass}
                style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Calendar className="size-4" style={{ color: theme.accentHex }} />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Roteiro Dia a Dia</h2>
                </div>
                <div className="space-y-3">
                  {itinerary.map((day: any, idx: number) => (
                    <div key={idx} className="p-4 rounded-xl space-y-2" style={{ backgroundColor: theme.cardAltBg }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          className="font-mono text-xs font-bold"
                          style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                        >
                          Dia {day.day_number || day.day || idx + 1}
                        </Badge>
                        <h3 className="text-sm font-bold">{day.title || `Dia ${idx + 1}`}</h3>
                      </div>
                      {day.description && (
                        <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: theme.textMuted }}>
                          {day.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ── ABA 3: EMERGÊNCIA (NOSSOS CONTATOS + NÚMEROS LOCAIS) ── */}
        {activeTab === "emergencia" && (
          <div className="space-y-6">
            {/* Nossos Números / Agência & Seguro */}
            <section
              className={cardSurfaceClass}
              style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
            >
              <div className="flex items-center gap-2 mb-4">
                <div
                  className="size-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                >
                  <Phone className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider">Nossos Contatos & Plantão 24h</h2>
                  <p className="text-xs" style={{ color: theme.textMuted }}>
                    Atendimento direto da agência e assistência do seguro viagem
                  </p>
                </div>
              </div>

              {emergencyGroups.agencyContacts.length > 0 ? (
                <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                  {emergencyGroups.agencyContacts.map((c, idx) => {
                    const digits = String(c.phone || "").replace(/\D/g, "");
                    return (
                      <div
                        key={idx}
                        className="p-4 rounded-xl flex items-center justify-between gap-3 border-l-4"
                        style={{ backgroundColor: theme.cardAltBg, borderLeftColor: theme.accentHex }}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase" style={{ color: theme.textMuted }}>
                            {c.category || "Plantão"}
                          </p>
                          <p className="text-sm font-bold break-words">{c.name}</p>
                          <p className="text-xs font-mono" style={{ color: theme.textMuted }}>
                            {c.phone}
                          </p>
                        </div>
                        {digits && (
                          <Button
                            asChild
                            size="sm"
                            className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2 shrink-0"
                            style={{ backgroundColor: theme.accentHex, color: theme.accentTextOn }}
                          >
                            <a
                              href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}
                              target={c.whatsapp ? "_blank" : undefined}
                              rel={c.whatsapp ? "noopener noreferrer" : undefined}
                            >
                              {c.whatsapp ? <MessageCircle className="size-4" /> : <Phone className="size-4" />}
                              <span>{c.whatsapp ? "WhatsApp" : "Ligar"}</span>
                            </a>
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs" style={{ color: theme.textMuted }}>
                  Consulte o contato do seu consultor na confirmação da viagem.
                </p>
              )}
            </section>

            {/* Números Locais de Emergência */}
            <section
              className={cardSurfaceClass}
              style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
            >
              <div className="flex items-center gap-2 mb-4">
                <div className="size-8 rounded-lg flex items-center justify-center shrink-0 bg-destructive/10 text-destructive">
                  <ShieldAlert className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider">Números Locais de Emergência</h2>
                  <p className="text-xs" style={{ color: theme.textMuted }}>
                    Serviços públicos de urgência e contatos locais no destino
                  </p>
                </div>
              </div>
              <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                {emergencyGroups.localContacts.map((c, idx) => {
                  const digits = String(c.phone || "").replace(/\D/g, "");
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl flex items-center justify-between gap-3 border"
                      style={{ backgroundColor: theme.cardAltBg, borderColor: theme.cardBorder }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase text-destructive">
                          {c.category || "Emergência Local"}
                        </p>
                        <p className="text-sm font-bold break-words">{c.name}</p>
                        {c.description && (
                          <p className="text-xs break-words" style={{ color: theme.textMuted }}>
                            {c.description}
                          </p>
                        )}
                        <p className="text-sm font-mono font-bold mt-1">{c.phone}</p>
                      </div>
                      {digits && (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2 shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10"
                        >
                          <a
                            href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}
                            target={c.whatsapp ? "_blank" : undefined}
                            rel={c.whatsapp ? "noopener noreferrer" : undefined}
                          >
                            {c.whatsapp ? <MessageCircle className="size-4" /> : <Phone className="size-4" />}
                            <span>{c.whatsapp ? "WhatsApp" : "Ligar"}</span>
                          </a>
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Lightbox de Imagem */}
      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(o) => !o && setLightboxUrl(null)}>
        <DialogContent className="sm:max-w-3xl p-2 bg-card">
          {lightboxUrl && (
            <img
              src={lightboxUrl}
              alt={destination}
              className="w-full max-h-screen object-contain rounded-lg"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
