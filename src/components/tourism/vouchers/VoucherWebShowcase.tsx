import React, { useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  Info,
  Luggage,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plane,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { resolveVoucherThemeTokens } from "@/lib/tourism/proposal-theme-palettes";
import { FlightRouteMap } from "@/components/tourism/shared/FlightRouteMap";
import {
  buildUnifiedEmergencyGroups,
  classifyVoucherFlights,
} from "@/lib/tourism/voucher-emergency-defaults";
import type {
  VoucherEmergencyContact,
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
}

const DEFAULT_TRAVELER_RULES: VoucherRuleItem[] = [
  {
    title: "Apresentação e Check-in no Aeroporto",
    description:
      "Compareça com antecedência mínima de 2 horas para voos nacionais e 3 horas para voos internacionais.",
    badge: "Aeroporto",
    highlight: true,
  },
  {
    title: "Documentação Oficial Obrigatória",
    description:
      "Documento oficial com foto (RG ou CNH dentro da validade). Para viagens internacionais, passaporte válido.",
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
  publicUrl,
}: VoucherWebShowcaseProps) {
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"embarque" | "destino" | "emergencia">("embarque");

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
  const generalLocator = studioConfig.general_locator || null;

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

  const passengers: any[] = Array.isArray(voucher?.passengers) ? voucher.passengers : [];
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

  const qrValue =
    publicUrl ||
    (voucher?.public_token
      ? `${typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br"}/voucher/${voucher.public_token}`
      : voucherCode);
  const qrDataUri = useMemo(() => generateQrCodeDataUri(qrValue, { border: 1 }), [qrValue]);

  const cardSurfaceClass = cn(
    "rounded-2xl p-5 sm:p-6 transition-colors",
    theme.isDark ? "border border-white/10" : "border border-border/70",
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
          {/* Topo: Agência + QR rápido */}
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
                <p className="text-xs font-semibold uppercase tracking-wider truncate" style={{ color: theme.textMuted }}>
                  Documento Oficial de Embarque
                </p>
                <p className="text-sm font-bold truncate" style={{ color: theme.textPrimary }}>
                  {agencyName}
                </p>
              </div>
            </div>

            {studioConfig.show_qr_code !== false && (
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 border min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  backgroundColor: theme.cardAltBg,
                  borderColor: theme.cardBorder,
                  color: theme.textPrimary,
                }}
                title="Ampliar QR Code de Embarque"
              >
                <QrCode className="size-4" style={{ color: theme.accentHex }} />
                <span className="text-xs font-mono font-bold hidden sm:inline">{voucherCode}</span>
              </button>
            )}
          </div>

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
                  {linkedTripId && (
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
                  {studioConfig.show_qr_code !== false && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setQrOpen(true)}
                      className="h-11 min-h-11 rounded-xl font-bold text-xs gap-2"
                      style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                    >
                      <QrCode className="size-4" />
                      <span>QR Code de Embarque</span>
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
        </div>
      </section>

      {/* ── 2. RÉGUA DE ABAS DO VOUCHER DIGITAL ── */}
      <div
        className="border-b sticky top-0 z-20"
        style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
      >
        <div
          className={cn(
            "mx-auto px-4 sm:px-8 py-3 flex flex-wrap items-center gap-2",
            compactPreview ? "max-w-md" : "max-w-5xl",
          )}
        >
          {[
            { id: "embarque" as const, label: "Embarque & Serviços", icon: Plane },
            { id: "destino" as const, label: "O que fazer no destino", icon: Compass },
            { id: "emergencia" as const, label: "Emergência", icon: PhoneCall },
          ].map((tab) => {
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

      {/* ── 3. CORPO MODULAR DO VOUCHER DIGITAL ── */}
      <div
        className={cn(
          "mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6",
          compactPreview ? "max-w-md" : "max-w-5xl",
        )}
      >
        {activeTab === "embarque" && (
        <>
        {/* Passageiros */}
        {passengers.length > 0 && (
          <section
            className={cardSurfaceClass}
            style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}
          >
            <div className="flex items-center gap-2 mb-4">
              <Users className="size-4" style={{ color: theme.accentHex }} />
              <h2 className="text-sm font-bold uppercase tracking-wider">Viajantes Titulares</h2>
            </div>
            <div className={cn("grid gap-3", compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
              {passengers.map((p: any, idx: number) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl flex items-center justify-between gap-3"
                  style={{ backgroundColor: theme.cardAltBg }}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold break-words">{p.name || p}</p>
                    {p.document && (
                      <p className="text-xs font-mono" style={{ color: theme.textMuted }}>
                        Doc: {p.document}
                      </p>
                    )}
                  </div>
                  {p.seat && (
                    <Badge variant="outline" className="font-mono text-xs shrink-0" style={{ borderColor: theme.cardBorder }}>
                      Assento {p.seat}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Voos (Separados com clareza em Ida / Volta / Trechos) */}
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
                  <h2 className="text-sm font-bold uppercase tracking-wider">Voos e Embarque Aéreo</h2>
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

                return (
                  <div
                    key={idx}
                    className={cn("p-4 rounded-xl space-y-3 border", dirAccentBorder)}
                    style={{ backgroundColor: theme.cardAltBg, borderColor: theme.cardBorder }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={cn("text-xs font-bold uppercase tracking-wide", dirBadgeClass)}>
                          {directionLabel}
                        </Badge>
                        <span className="text-base font-black">
                          {f.origin || "Origem"} → {f.destination || "Destino"}
                        </span>
                        <span className="text-xs font-semibold" style={{ color: theme.textMuted }}>
                          {f.airline || ""} {f.flight_number || f.flightNumber || ""}
                        </span>
                      </div>
                      {(f.locator || f.pnr) && (
                        <Badge
                          className="font-mono text-xs font-bold"
                          style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                        >
                          LOC: {f.locator || f.pnr}
                        </Badge>
                      )}
                    </div>

                    <div className={cn("grid gap-3 text-xs", compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Data</span>
                        <span className="font-semibold">{formatDateBr(f.date || f.departureDate) || "—"}</span>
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
                        <span className="font-semibold">{f.baggage || "1x 10kg mão"}</span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Classe / Assento</span>
                        <span className="font-semibold">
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
              {hotels.map((h: any, idx: number) => (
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
                      <img src={h.photo_url} alt={h.name || h.hotelName || "Hotel"} className="w-full h-full object-cover" />
                    </button>
                  )}
                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold break-words">{h.name || h.hotelName || "Hotel"}</h3>
                        {(h.city || h.address) && (
                          <p className="text-xs flex items-center gap-1" style={{ color: theme.textMuted }}>
                            <MapPin className="size-3.5 shrink-0" />
                            <span>{[h.city, h.address].filter(Boolean).join(" · ")}</span>
                          </p>
                        )}
                      </div>
                      {(h.confirmation || h.confirmationCode) && (
                        <Badge
                          className="font-mono text-xs font-bold"
                          style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                        >
                          Reserva: {h.confirmation || h.confirmationCode}
                        </Badge>
                      )}
                    </div>

                    <div className={cn("grid gap-3 text-xs", compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Check-in</span>
                        <span className="font-semibold">{formatDateBr(h.checkin || h.checkInDate || h.checkIn) || "—"}</span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Check-out</span>
                        <span className="font-semibold">{formatDateBr(h.checkout || h.checkOutDate || h.checkOut) || "—"}</span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Acomodação</span>
                        <span className="font-semibold">{h.room_type || h.roomType || "Standard"}</span>
                      </div>
                      <div>
                        <span className="block" style={{ color: theme.textMuted }}>Regime</span>
                        <span className="font-semibold">{h.meal_plan || h.boardBasis || "Conforme reserva"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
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
                  {tours.map((tour: any, idx: number) => (
                    <div key={idx} className="p-4 rounded-xl flex gap-3 items-start" style={{ backgroundColor: theme.cardAltBg }}>
                      {tour.photo_url && (
                        <img
                          src={tour.photo_url}
                          alt={tour.title || "Passeio"}
                          className="size-16 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold break-words">{tour.title || "Passeio Turístico"}</p>
                        <p className="text-xs" style={{ color: theme.textMuted }}>
                          {[formatDateBr(tour.date), tour.duration, tour.location || tour.meeting_point].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </div>
                  ))}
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
                        <p className="text-sm font-bold truncate">{cp.name}</p>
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
                          <p className="text-sm font-bold truncate">{c.name}</p>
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
                        <p className="text-sm font-bold truncate">{c.name}</p>
                        {c.description && (
                          <p className="text-xs truncate" style={{ color: theme.textMuted }}>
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

      {/* Modal QR Code */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="sm:max-w-xs text-center space-y-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">QR Code de Embarque</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3 py-2">
            <img src={qrDataUri} alt={`QR ${voucherCode}`} className="size-48 object-contain rounded-lg" />
            <p className="text-xs font-mono font-bold text-foreground">{voucherCode}</p>
            <p className="text-xs text-muted-foreground">{destination}</p>
          </div>
        </DialogContent>
      </Dialog>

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
