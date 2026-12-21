import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { slugifyHotelName } from "@/lib/data/hotels-resorts-catalog";
import { getRelatedRealTravelOffersFn } from "@/services/travel-catalog.functions";
import { formatTravelPetsSummary, normalizeTravelPetsList } from "@/lib/tourism/pets";
import { formatBrDate } from "@/lib/datetime";
import {
  Bot,
  Building2,
  Calendar,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  CreditCard,
  ExternalLink,
  FileText,
  Film,
  HelpCircle,
  Layers,
  MapPin,
  Maximize2,
  MessageCircle,
  PawPrint,
  PhoneCall,
  Plane,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TravelFlightItineraryCard, type FlightDirectionSegment } from "@/components/classifieds/travel-flight-itinerary-card";
import { FlightRouteMap } from "@/components/tourism/shared/FlightRouteMap";
import { CruiseItinerarySection } from "@/components/tourism/shared/CruiseItinerarySection";
import {
  ProposalCommercialPanel,
  type CommercialPaymentPreference,
} from "@/components/tourism/shared/ProposalCommercialPanel";
import { TourismProposalAiDrawer } from "@/components/tourism/shared/TourismProposalAiDrawer";
import { ProposalRegulatoryNoticesSection } from "@/components/tourism/shared/ProposalRegulatoryNoticesSection";
import { ProposalCountdownWidget } from "@/components/tourism/shared/ProposalCountdownWidget";
import { ProposalMediaCarousel } from "@/components/tourism/shared/ProposalMediaCarousel";
import type { TravelProposalDTO } from "@/services/travel-proposal.functions";
import {
  aspectPresetToCssValue,
  buildDefaultWebPageConfig,
  normalizeCruisesList,
  normalizeEntityMediaList,
  normalizeHotelsList,
  normalizeToursList,
  normalizeTransfersList,
  resolveExternalVideoEmbedSrc,
  resolveHeroSlotAspectPreset,
  resolveFlightSegmentDirection,
  resolveTransferDisplayTitle,
  resolveTransferKindBadge,
  type ProposalMediaItem,
  type ProposalWebPageBlock,
  type ProposalWebPageDTO,
} from "@/lib/tourism/proposal-normalization";
import { resolveWebShowcaseTheme } from "@/lib/tourism/proposal-theme-palettes";
import {
  parseFlightBaggageConfig,
  resolveFlightStopsCount,
} from "@/lib/tourism/flight-connections";
import { resolveProposalCommercialOffer } from "@/lib/tourism/proposal-payment-calc";
import { calculateQuoteTotals } from "@/lib/tourism/pricing";
import { formatMoney } from "@/lib/money";
import { buildDoorToDoorTimelineEvents } from "@/lib/travel/trip-dates";
import { formatStandardizedAirPoliciesText } from "@/lib/travel/cancellation-penalty-calculator";
import { cn } from "@/lib/utils";
import { buildShowcaseSurfaceTokens } from "./showcase/showcase-surface";
import {
  TripPoliciesAndPenaltyModal,
  SectionPolicyInfoButton,
  PenaltyMiniTimer,
  type SectionPolicyPayload,
} from "@/components/turismo/trip-policies-and-penalty-modal";

function MediaItemViewer({
  item,
  altFallback,
  onOpenLightbox,
  defaultAspect = "4 / 3",
  forcedAspect,
  compactCard = false,
}: {
  item: ProposalMediaItem;
  altFallback: string;
  onOpenLightbox?: () => void;
  defaultAspect?: string;
  forcedAspect?: string;
  compactCard?: boolean;
}) {
  const aspectRatio =
    forcedAspect ||
    aspectPresetToCssValue(item.aspectPreset) ||
    (item.aspectPreset === "auto" || item.aspectPreset === "free" ? undefined : defaultAspect);
  const embedSrc = item.type === "video" ? resolveExternalVideoEmbedSrc(item.url) : null;
  const focalPos = item.objectPosition || "50% 50%";
  const focalScale = item.image_scale ?? item.scale;
  const posterUrl = item.video_poster_url || item.posterUrl;

  return (
    <figure className={cn("overflow-hidden rounded-xl border border-border bg-muted/20", compactCard && "h-full flex flex-col")}>
      <div
        className={cn("relative group w-full overflow-hidden bg-muted", compactCard && "flex-1")}
        style={aspectRatio ? { aspectRatio } : undefined}
      >
        {item.type === "video" ? (
          embedSrc ? (
            <iframe
              src={embedSrc}
              title={item.caption || altFallback}
              className="size-full border-0 min-h-48"
              allowFullScreen
            />
          ) : (
            <video
              src={item.url}
              controls
              preload="metadata"
              poster={posterUrl}
              className="size-full object-cover"
              style={{
                objectPosition: focalPos,
                transform: focalScale && focalScale !== 1 ? `scale(${focalScale})` : undefined,
              }}
            />
          )
        ) : (
          <img
            src={item.url}
            alt={item.caption || altFallback}
            loading="lazy"
            className={cn(
              "size-full transition-transform duration-300 motion-reduce:transition-none",
              item.fit === "contain" ? "object-contain" : "object-cover",
            )}
            style={{
              objectPosition: focalPos,
              transform: focalScale && focalScale !== 1 ? `scale(${focalScale})` : undefined,
            }}
          />
        )}

        {item.type === "video" && (
          <div className="absolute top-2 left-2 pointer-events-none">
            <Badge variant="secondary" className="text-xs font-bold gap-1">
              <Film className="size-3" />
              <span>Vídeo</span>
            </Badge>
          </div>
        )}

        {item.type === "image" && onOpenLightbox && (
          <button
            type="button"
            onClick={onOpenLightbox}
            aria-label={`Ampliar ${item.caption || altFallback}`}
            className="absolute inset-0 bg-foreground/0 hover:bg-foreground/15 transition-colors flex items-end justify-end p-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="h-11 min-h-11 px-3 rounded-lg bg-background/90 border border-border text-foreground text-xs font-semibold inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
              <Maximize2 className="size-3.5" />
              <span>Ampliar</span>
            </span>
          </button>
        )}
      </div>

      {item.caption && (
        <figcaption className="px-3 py-2 bg-card border-t border-border text-xs text-muted-foreground leading-relaxed break-words">
          {item.caption}
        </figcaption>
      )}
    </figure>
  );
}

export interface ProposalWebShowcaseProps {
  proposal: TravelProposalDTO;
  webPage?: ProposalWebPageDTO | null;
  ctaLabel?: string;
  ctaDisabled?: boolean;
  onAcceptClick?: (preference?: CommercialPaymentPreference | null, installments?: number) => void;
  onSelectPayment?: (preference: CommercialPaymentPreference, installments: number) => void;
  onAskAdvisorClick?: () => void;
  whatsappHref?: string | null;
  compactPreview?: boolean;
  isStudioPreview?: boolean;
  supplementarySlot?: React.ReactNode;
}

/**
 * Vitrine Web Editorial dedicada para Propostas de Viagem.
 * Renderiza blocos ordenáveis e editáveis via ProposalWebPageBuilder: Hero rico com
 * carrossel/vídeo, Hospedagens com galerias individuais e lightbox abaixo das infos,
 * Malha Aérea, Traslados nomeados, Passeios com fotos, Roteiro cronológico, Inclusões,
 * Investimento detalhado e Condições Gerais — zero ruído de classificados ou dados fake.
 */
export function ProposalWebShowcase({
  proposal,
  webPage: webPageProp,
  ctaLabel,
  ctaDisabled = false,
  onAcceptClick,
  onSelectPayment,
  onAskAdvisorClick,
  whatsappHref,
  compactPreview = false,
  isStudioPreview = false,
  supplementarySlot,
}: ProposalWebShowcaseProps) {
  const [heroIdx, setHeroIdx] = useState(0);
  const [lightboxMedia, setLightboxMedia] = useState<{ items: ProposalMediaItem[]; index: number; title: string } | null>(null);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [isPoliciesExpanded, setIsPoliciesExpanded] = useState(false);

  const webConfig = useMemo<ProposalWebPageDTO>(() => {
    const base = buildDefaultWebPageConfig(proposal);
    const incoming = webPageProp || proposal.web_page;
    if (!incoming) return base;
    const incomingBlocks =
      Array.isArray(incoming.blocks) && incoming.blocks.length > 0 ? [...incoming.blocks] : null;
    const mergedBlocks = incomingBlocks
      ? [
          ...incomingBlocks,
          ...base.blocks.filter(
            (baseBlk) => !incomingBlocks.some((inc) => inc.type === baseBlk.type),
          ),
        ].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : base.blocks;
    return {
      ...base,
      ...incoming,
      hero_media:
        Array.isArray(incoming.hero_media) && incoming.hero_media.length > 0
          ? incoming.hero_media
          : base.hero_media,
      blocks: mergedBlocks,
    };
  }, [proposal, webPageProp]);

  const policiesDefaultCollapsed = webConfig.policies_config?.default_collapsed !== false;
  useEffect(() => {
    setIsPoliciesExpanded(!policiesDefaultCollapsed);
  }, [policiesDefaultCollapsed]);

  const hotels = useMemo(() => normalizeHotelsList(proposal.hotels || []), [proposal.hotels]);
  const transfers = useMemo(() => normalizeTransfersList(proposal.transfers || []), [proposal.transfers]);
  const cruises = useMemo(() => normalizeCruisesList((proposal as any).cruises || []), [proposal]);
  const tours = useMemo(() => normalizeToursList(proposal.tours || []), [proposal.tours]);
  const flights = useMemo(() => (Array.isArray(proposal.flights) ? proposal.flights : []), [proposal.flights]);
  const itinerary = useMemo(() => (Array.isArray(proposal.itinerary) ? proposal.itinerary : []), [proposal.itinerary]);

  const heroMedia = useMemo(() => {
    const rawGallery = proposal.custom_fields?.destination_gallery_urls;
    const parsedGalleryUrls: string[] = (() => {
      if (Array.isArray(rawGallery)) return rawGallery.map(String).filter(Boolean);
      if (typeof rawGallery !== "string" || !rawGallery.trim()) return [];
      const trimmed = rawGallery.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
        } catch {
          // fallback CSV
        }
      }
      return trimmed.split(/[\n,|]+/).map((u) => u.trim()).filter(Boolean);
    })();
    const combined = normalizeEntityMediaList({
      media: webConfig.hero_media,
      featured_image_url: proposal.cover_image_url,
      images: parsedGalleryUrls,
    });
    if (combined.length > 0) return combined;
    // Se não houver capa definida, usa fotos reais dos hotéis/passeios se disponíveis (sem estoque fake)
    const fallbackReal = [
      ...hotels.flatMap((h) => normalizeEntityMediaList({ media: h.media, images: h.images, image_url: h.image_url })),
      ...tours.flatMap((t) => normalizeEntityMediaList({ media: t.media, images: t.images, image_url: t.image_url })),
    ];
    return normalizeEntityMediaList({ media: fallbackReal }).slice(0, 8);
  }, [webConfig.hero_media, proposal.cover_image_url, proposal.custom_fields?.destination_gallery_urls, hotels, tours]);

  const quoteTotals = useMemo(
    () =>
      calculateQuoteTotals({
        pax_adults: proposal.adults_count,
        pax_children: proposal.children_count,
        rooms: proposal.rooms,
        pricing: proposal.pricing,
        custom_fields: proposal.custom_fields,
      } as any),
    [proposal],
  );

  const hasMultipleProposalOptions = Array.isArray(proposal.options) && proposal.options.length > 1;
  const { data: relatedCatalogOffers = [] } = useQuery({
    queryKey: [
      "related-real-travel-offers",
      (proposal as any).store_id || (proposal as any).public_store_id || null,
      proposal.destination_city || null,
      Math.round((quoteTotals.total || 0) * 100),
      proposal.title || null,
    ],
    queryFn: () =>
      getRelatedRealTravelOffersFn({
        data: {
          storeId: (proposal as any).store_id || (proposal as any).public_store_id || null,
          destination: proposal.destination_city || null,
          targetPriceCents: quoteTotals.total ? Math.round(quoteTotals.total * 100) : null,
          excludeTitle: proposal.title || null,
          limit: 4,
        },
      }),
    enabled: webConfig.show_related_packages !== false && !hasMultipleProposalOptions,
    staleTime: 5 * 60 * 1000,
  });

  const [activePolicyModal, setActivePolicyModal] = useState<SectionPolicyPayload | null>(null);

  const mappedFlightSegments: FlightDirectionSegment[] = useMemo(
    () =>
      flights.map((seg, idx) => {
        const direction = resolveFlightSegmentDirection(seg as any, idx, flights as any[]);
        const conns = Array.isArray((seg as any).connection_airports)
          ? (seg as any).connection_airports
          : undefined;
        const stopsCount = resolveFlightStopsCount(seg);
        const waitText = (seg as any).connection_wait || (seg as any).layover_duration || undefined;
        const totalDuration = (seg as any).total_duration || (seg as any).duration || undefined;
        const baggageConfig = parseFlightBaggageConfig((seg as any).baggage_included ?? (seg as any).baggage);
        return {
          direction,
          label: direction === "ida" ? "Voo de Ida" : direction === "volta" ? "Voo de Volta" : `Trecho ${idx + 1}`,
          date_text: formatBrDate(seg.departure_date),
          airline: seg.airline_name || seg.airline || seg.airline_code || undefined,
          flight_number: seg.flight_number || undefined,
          cabin_class: seg.cabin_class || undefined,
          departure_iata: (seg.origin_iata || seg.origin || "---").slice(0, 3).toUpperCase(),
          departure_city: seg.origin_city || seg.origin || undefined,
          departure_time: seg.departure_time || undefined,
          arrival_iata: (seg.destination_iata || seg.destination || "---").slice(0, 3).toUpperCase(),
          arrival_city: seg.destination_city || seg.destination || undefined,
          arrival_date: seg.arrival_date ? formatBrDate(seg.arrival_date) : undefined,
          arrival_time: seg.arrival_time || undefined,
          total_duration: totalDuration,
          stops_count: stopsCount,
          connection_wait: waitText,
          layover_duration: waitText,
          connection_airports: conns,
          connection_details: Array.isArray((seg as any).connection_details)
            ? (seg as any).connection_details
            : undefined,
          legs: Array.isArray((seg as any).legs) ? (seg as any).legs : undefined,
          ...(baggageConfig ? { baggage: baggageConfig } : {}),
        };
      }),
    [flights],
  );

  const effectiveCta = ctaLabel || webConfig.cta_label || "Aprovar Proposta";
  const totalCents =
    Number(proposal.pricing?.total_price_cents ?? (proposal.pricing as any)?.total_cents ?? 0) ||
    Math.round(quoteTotals.total * 100);
  const currency = (String(proposal.pricing?.currency || "BRL").toUpperCase() || "BRL") as "BRL" | "USD" | "EUR";
  const paxSummary = `${proposal.adults_count || 1} Adulto(s)${proposal.children_count > 0 ? ` + ${proposal.children_count} Criança(s)` : ""}`;
  const dateRangeText =
    proposal.travel_start_date && proposal.travel_end_date
      ? `${formatBrDate(proposal.travel_start_date)} até ${formatBrDate(proposal.travel_end_date)}`
      : proposal.travel_start_date
        ? formatBrDate(proposal.travel_start_date)
        : "";

  const webTheme = useMemo(
    () => resolveWebShowcaseTheme(webConfig.theme_preset, webConfig.accent_color),
    [webConfig.theme_preset, webConfig.accent_color],
  );
  const isDarkTheme = webTheme.isDark;
  const surface = useMemo(
    () =>
      buildShowcaseSurfaceTokens({
        cardSurfaceStyle: webConfig.card_surface_style,
        themePreset: webConfig.theme_preset,
        isDarkTheme,
        cssVars: webTheme.cssVars,
      }),
    [webConfig.card_surface_style, webConfig.theme_preset, isDarkTheme, webTheme.cssVars],
  );

  const commercialOffer = useMemo(
    () =>
      resolveProposalCommercialOffer({
        totalCents,
        discountCents: Number(proposal.pricing?.discount_cents || 0),
        pricingInstallments: proposal.pricing?.installments_options,
        validUntil: proposal.valid_until,
        countdownConfig: webConfig.countdown_config,
        availabilityConfig: webConfig.availability_config,
        paymentDisplayConfig: webConfig.payment_display_config,
        trustBadgesConfig: webConfig.trust_badges_config,
      }),
    [totalCents, proposal.pricing, proposal.valid_until, webConfig],
  );

  const isStickyCardEnabled = webConfig.sticky_card_enabled !== false && !compactPreview;

  const handleOpenAiDrawer = () => {
    if (onAskAdvisorClick) {
      onAskAdvisorClick();
    } else {
      setIsAiDrawerOpen(true);
    }
  };

  const cfPricing = ((proposal.pricing as any)?.custom_fields || (proposal as any)?.custom_fields || {}) as Record<string, any>;
  let parsedDilutedItems: {
    flights_cents: number;
    hotels_cents: number;
    ground_cents: number;
    taxes_cents: number;
  } | null = null;
  if (cfPricing.show_itemized_prices_to_client === "true" && cfPricing.diluted_client_items_json) {
    try {
      const obj =
        typeof cfPricing.diluted_client_items_json === "string"
          ? JSON.parse(cfPricing.diluted_client_items_json)
          : cfPricing.diluted_client_items_json;
      if (obj && typeof obj === "object") {
        parsedDilutedItems = {
          flights_cents: Number(obj.flights_cents || 0),
          hotels_cents: Number(obj.hotels_cents || 0),
          ground_cents: Number(obj.ground_cents || 0),
          taxes_cents: Number(obj.taxes_cents || 0),
        };
      }
    } catch {
      parsedDilutedItems = null;
    }
  }

  const effectiveWhatsappHref = useMemo(() => {
    if (whatsappHref) return whatsappHref;
    if (webConfig.whatsapp_button_enabled === false) return undefined;
    const rawNum = String(
      webConfig.whatsapp_phone || proposal.agent_whatsapp || proposal.agency_whatsapp || "",
    ).replace(/\D/g, "");
    if (!rawNum) return undefined;
    const digits = rawNum.startsWith("55") ? rawNum : `55${rawNum}`;
    const msg = encodeURIComponent(`Olá! Gostaria de tirar dúvidas sobre a proposta: ${proposal.title}`);
    return `https://wa.me/${digits}?text=${msg}`;
  }, [whatsappHref, webConfig.whatsapp_button_enabled, webConfig.whatsapp_phone, proposal.agent_whatsapp, proposal.agency_whatsapp, proposal.title]);

  const commercialNode = (
    <ProposalCommercialPanel
      offer={commercialOffer}
      dilutedItems={parsedDilutedItems}
      currency={currency}
      compact={compactPreview}
      taxesCents={Number((proposal.pricing as any)?.taxes_cents ?? proposal.pricing?.boarding_tax_cents ?? 0)}
      feesCents={Number((proposal.pricing as any)?.fees_cents ?? proposal.pricing?.other_taxes_cents ?? 0)}
      exchangeRate={(proposal.pricing as any)?.exchange_rate ?? null}
      countdownConfig={webConfig.countdown_config}
      validUntil={proposal.valid_until}
      paxSummary={paxSummary}
      perPersonCents={
        quoteTotals.valorPorPessoa > 0 ? Math.round(quoteTotals.valorPorPessoa * 100) : 0
      }
      hotelsCount={hotels.length}
      flightsCount={flights.length}
      transfersCount={transfers.length}
      toursCount={tours.length}
      paymentTerms={proposal.pricing?.payment_terms}
      ctaLabel={effectiveCta}
      ctaDisabled={ctaDisabled}
      onSelectPayment={onSelectPayment}
      onAcceptClick={onAcceptClick}
      onAskAdvisorClick={handleOpenAiDrawer}
      whatsappHref={effectiveWhatsappHref}
      isDarkTheme={isDarkTheme}
      cardSurfaceClassName={surface.cardClassName}
      agencyName={proposal.agency_name}
      agencyLogoUrl={proposal.agency_logo_url}
      cardSurfaceStyle={surface.cardStyle}
    />
  );

  const openHeroLightbox = (clickedItem: ProposalMediaItem) => {
    const imgs = heroMedia.filter((m) => m.type === "image");
    setLightboxMedia({
      items: imgs,
      index: Math.max(0, imgs.findIndex((m) => m.url === clickedItem.url)),
      title: proposal.title,
    });
  };

  const renderHeroMediaGallery = () => {
    if (heroMedia.length === 0) return null;
    const heroLay = webConfig.hero_layout || "split";

    if (heroLay === "gallery_mosaic_3" && heroMedia.length >= 2) {
      const m0 = heroMedia[0];
      const m1 = heroMedia[1];
      const m2 = heroMedia[2];
      return (
        <div className={cn("grid grid-cols-1 gap-3", !compactPreview && "md:grid-cols-12")}>
          <div className={cn(!compactPreview && (m2 ? "md:col-span-8" : "md:col-span-7"))}>
            <MediaItemViewer
              item={m0}
              altFallback={proposal.title}
              forcedAspect={aspectPresetToCssValue(m0.aspectPreset) || "16 / 9"}
              onOpenLightbox={m0.type === "image" ? () => openHeroLightbox(m0) : undefined}
            />
          </div>
          <div className={cn("grid grid-cols-1 gap-3", !compactPreview && (m2 ? "md:col-span-4" : "md:col-span-5"))}>
            <MediaItemViewer
              item={m1}
              altFallback={`${proposal.title} 2`}
              forcedAspect={aspectPresetToCssValue(m1.aspectPreset) || "4 / 3"}
              onOpenLightbox={m1.type === "image" ? () => openHeroLightbox(m1) : undefined}
            />
            {m2 && (
              <MediaItemViewer
                item={m2}
                altFallback={`${proposal.title} 3`}
                forcedAspect={aspectPresetToCssValue(m2.aspectPreset) || "4 / 3"}
                onOpenLightbox={m2.type === "image" ? () => openHeroLightbox(m2) : undefined}
              />
            )}
          </div>
        </div>
      );
    }

    if (heroLay === "gallery_bento_4" && heroMedia.length >= 2) {
      return (
        <div className={cn("grid grid-cols-2 grid-flow-dense gap-3", !compactPreview && "sm:grid-cols-4")}>
          {heroMedia.slice(0, 6).map((item, idx) => {
            const slotHint = resolveHeroSlotAspectPreset("gallery_bento_4", idx);
            const aspectStr =
              aspectPresetToCssValue(
                item.aspectPreset && item.aspectPreset !== "auto" && item.aspectPreset !== "free"
                  ? item.aspectPreset
                  : slotHint.preset,
              ) || "1 / 1";
            return (
              <div
                key={item.id || idx}
                className={idx === 0 ? "col-span-2 row-span-2" : "col-span-1"}
              >
                <MediaItemViewer
                  item={item}
                  altFallback={`${proposal.title} ${idx + 1}`}
                  forcedAspect={aspectStr}
                  compactCard={true}
                  onOpenLightbox={item.type === "image" ? () => openHeroLightbox(item) : undefined}
                />
              </div>
            );
          })}
        </div>
      );
    }

    const activeHeroItem = heroMedia[heroIdx] || heroMedia[0];
    const defaultAspect = heroLay === "immersive" ? "21 / 9" : "16 / 9";
    return (
      <div className="space-y-3">
        <MediaItemViewer
          item={activeHeroItem}
          altFallback={proposal.title}
          defaultAspect={defaultAspect}
          onOpenLightbox={
            activeHeroItem.type === "image" ? () => openHeroLightbox(activeHeroItem) : undefined
          }
        />
        {heroMedia.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setHeroIdx((prev) => (prev - 1 + heroMedia.length) % heroMedia.length)}
              aria-label="Mídia anterior"
              className="h-11 min-h-11 px-3 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="size-4" />
              <span>Anterior</span>
            </Button>
            <span className="text-xs font-mono font-semibold text-muted-foreground">
              {heroIdx + 1} / {heroMedia.length}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setHeroIdx((prev) => (prev + 1) % heroMedia.length)}
              aria-label="Próxima mídia"
              className="h-11 min-h-11 px-3 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Próxima</span>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
        {heroMedia.length > 1 && (
          <div className={cn("grid grid-cols-2 gap-2", !compactPreview && "sm:grid-cols-4 md:grid-cols-6")}>
            {heroMedia.map((m, idx) => (
              <button
                key={m.id || idx}
                type="button"
                onClick={() => setHeroIdx(idx)}
                aria-label={`Ver mídia ${idx + 1}`}
                className={cn(
                  "h-14 rounded-lg overflow-hidden border transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  idx === heroIdx ? "border-primary ring-2 ring-primary/40 opacity-100" : "border-border opacity-75 hover:opacity-100",
                )}
              >
                {m.type === "video" ? (
                  <div className="size-full bg-muted flex items-center justify-center text-foreground">
                    <Film className="size-4" />
                  </div>
                ) : (
                  <img src={m.url} alt="" className="size-full object-cover" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderBlock = (block: ProposalWebPageBlock) => {
    if (!block.visible) return null;

    switch (block.type) {
      case "hero": {
        const heroLay = webConfig.hero_layout || "split";
        const isStackedHero =
          heroLay === "immersive" ||
          heroLay === "minimal" ||
          heroLay === "gallery" ||
          heroLay === "gallery_mosaic_3" ||
          heroLay === "gallery_bento_4";

        return (
          <section
            key={block.id}
            style={{ fontFamily: webTheme.bodyFont, ...surface.cardStyle }}
            className={cn(surface.cardClassName, "overflow-hidden")}
          >
            <div className="p-4 sm:p-8 space-y-6">
              {heroLay === "immersive" && heroMedia.length > 0 && renderHeroMediaGallery()}

              {/* Layout Dividido Editorial (Apple / Magazine: Texto à Esquerda, Foto à Direita) */}
              {heroLay === "split" && heroMedia.length > 0 ? (
                <div className={cn("grid grid-cols-1 gap-6 items-center", !compactPreview && "lg:grid-cols-12 lg:gap-8")}>
                  <div className={cn("space-y-4 min-w-0", !compactPreview && "lg:col-span-7")}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {proposal.agency_logo_url && (
                          <img
                            src={proposal.agency_logo_url}
                            alt={proposal.agency_name || "Agência"}
                            className="h-14 w-auto max-w-52 object-contain rounded-xl shrink-0"
                          />
                        )}
                        <div>
                          <p
                            className={cn(
                              "text-xs font-bold uppercase tracking-wider flex items-center gap-2",
                              isDarkTheme ? "text-background/90" : "text-primary",
                            )}
                          >
                            <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
                              <circle cx="4" cy="4" r="4" fill={webTheme.accentReadable} />
                            </svg>
                            <span>{proposal.agency_name || "Consultoria de Viagens"}</span>
                          </p>
                          {proposal.destination_city && (
                            <p
                              className={cn(
                                "text-xs flex items-center gap-1",
                                isDarkTheme ? "text-background/80" : "text-muted-foreground",
                              )}
                            >
                              <MapPin className="size-3.5 shrink-0" />
                              <span>{proposal.destination_city}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {dateRangeText && (
                          <span style={surface.chipStyle} className={surface.chipClassName}>
                            <Calendar className="size-3.5" />
                            <span>{dateRangeText}</span>
                          </span>
                        )}
                        {paxSummary && (
                          <span style={surface.chipStyle} className={surface.chipClassName}>
                            <Users className="size-3.5" />
                            <span>{paxSummary}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h1
                        style={{ fontFamily: webTheme.headingFont }}
                        className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight break-words"
                      >
                        {webConfig.headline || proposal.title}
                      </h1>
                      {(webConfig.subheadline || proposal.subtitle) && (
                        <p
                          className={cn(
                            "text-sm sm:text-base leading-relaxed",
                            isDarkTheme ? "text-background/80" : "text-muted-foreground",
                          )}
                        >
                          {webConfig.subheadline || proposal.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className={cn("min-w-0", !compactPreview && "lg:col-span-5")}>
                    {heroMedia.length > 1 ? (
                      <ProposalMediaCarousel
                        items={heroMedia}
                        titleFallback={proposal.title}
                        onOpenLightbox={(mediaItem) => {
                          if (mediaItem.type === "image") openHeroLightbox(mediaItem);
                        }}
                      />
                    ) : (
                      <MediaItemViewer
                        item={heroMedia[0]}
                        altFallback={proposal.title}
                        defaultAspect="4 / 3"
                        onOpenLightbox={
                          heroMedia[0].type === "image" ? () => openHeroLightbox(heroMedia[0]) : undefined
                        }
                      />
                    )}
                  </div>
                </div>
              ) : (
                /* Demais Disposições da Capa (Mosaico 3, Bento 4, Imersivo, Galeria ou Minimal) */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {proposal.agency_logo_url && (
                        <img
                          src={proposal.agency_logo_url}
                          alt={proposal.agency_name || "Agência"}
                          className="h-14 w-auto max-w-52 object-contain rounded-xl shrink-0"
                        />
                      )}
                      <div>
                        <p
                          className={cn(
                            "text-xs font-bold uppercase tracking-wider flex items-center gap-2",
                            isDarkTheme ? "text-background/90" : "text-primary",
                          )}
                        >
                          <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
                            <circle cx="4" cy="4" r="4" fill={webTheme.accentReadable} />
                          </svg>
                          <span>{proposal.agency_name || "Consultoria de Viagens"}</span>
                        </p>
                        {proposal.destination_city && (
                          <p
                            className={cn(
                              "text-xs flex items-center gap-1",
                              isDarkTheme ? "text-background/80" : "text-muted-foreground",
                            )}
                          >
                            <MapPin className="size-3.5 shrink-0" />
                            <span>{proposal.destination_city}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {dateRangeText && (
                        <Badge variant="outline" className="text-xs font-semibold gap-1 px-3 py-1">
                          <Calendar className="size-3.5" />
                          <span>{dateRangeText}</span>
                        </Badge>
                      )}
                      {paxSummary && (
                        <Badge variant="outline" className="text-xs font-semibold gap-1 px-3 py-1">
                          <Users className="size-3.5" />
                          <span>{paxSummary}</span>
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h1
                      style={{ fontFamily: webTheme.headingFont }}
                      className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight break-words"
                    >
                      {webConfig.headline || proposal.title}
                    </h1>
                    {(webConfig.subheadline || proposal.subtitle) && (
                      <p
                        className={cn(
                          "text-sm sm:text-base leading-relaxed",
                          isDarkTheme ? "text-background/80" : "text-muted-foreground",
                        )}
                      >
                        {webConfig.subheadline || proposal.subtitle}
                      </p>
                    )}
                  </div>

                  {heroLay !== "immersive" && heroLay !== "minimal" && renderHeroMediaGallery()}
                  {heroLay === "minimal" && heroMedia[0] && (
                    <MediaItemViewer
                      item={heroMedia[0]}
                      altFallback={proposal.title}
                      defaultAspect="4 / 3"
                      onOpenLightbox={
                        heroMedia[0].type === "image" ? () => openHeroLightbox(heroMedia[0]) : undefined
                      }
                    />
                  )}
                </div>
              )}
            </div>
          </section>
        );
      }

      case "summary": {
        const timelineEvents = buildDoorToDoorTimelineEvents({
          travelStart: proposal.travel_start_date,
          travelEnd: proposal.travel_end_date,
          flights: flights as any[],
          hotels: hotels as any[],
          transfers: transfers as any[],
          tours: tours as any[],
          resolveTransferTitle: (tr, idx) => resolveTransferDisplayTitle(tr, idx),
        });
        return (
          <section key={block.id} className="space-y-4">
            <div
              className={cn(
                "grid gap-3",
                compactPreview ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4",
              )}
            >
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-3 sm:p-4 space-y-1 min-w-0")}>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 min-w-0">
                  <MapPin className="size-3.5 text-primary shrink-0" />
                  <span className="truncate">Destino</span>
                </span>
                <p className="text-sm font-bold text-foreground break-words leading-snug">{proposal.destination_city || "A definir"}</p>
              </div>
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-3 sm:p-4 space-y-1 min-w-0")}>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 min-w-0">
                  <Calendar className="size-3.5 text-primary shrink-0" />
                  <span className="truncate">Período</span>
                </span>
                <p className="text-sm font-bold text-foreground leading-snug break-words">{dateRangeText || "Datas flexíveis"}</p>
              </div>
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-3 sm:p-4 space-y-1 min-w-0")}>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 min-w-0">
                  <Users className="size-3.5 text-primary shrink-0" />
                  <span className="truncate">Passageiros</span>
                </span>
                <p className="text-sm font-bold text-foreground leading-snug break-words">{paxSummary}</p>
              </div>
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-3 sm:p-4 space-y-1 min-w-0")}>
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 min-w-0">
                  <Building2 className="size-3.5 text-primary shrink-0" />
                  <span className="truncate">Hospedagens</span>
                </span>
                <p className="text-sm font-bold text-foreground leading-snug break-words">{hotels.length} selecionada(s)</p>
              </div>
            </div>
            {timelineEvents.length > 0 && (
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-4 space-y-3")}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Linha do Tempo da Viagem (Porta a Porta)
                </h3>
                <div className="space-y-3 border-l-2 border-primary/30 pl-4">
                  {timelineEvents.map((ev) => (
                    <div key={ev.id} className="relative flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 text-xs">
                      <span
                        aria-hidden="true"
                        className="absolute -left-5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-background"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-foreground">{ev.title}</span>
                        {ev.detail && <span className="text-muted-foreground"> · {ev.detail}</span>}
                      </div>
                      {ev.dateLabel && <span className="font-mono text-primary shrink-0">{ev.dateLabel}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      }

      case "hotels": {
        if (hotels.length === 0) return null;
        const hotelLayout = block.layout || "grid";
        const showcasePets = normalizeTravelPetsList((proposal.custom_fields as any)?.pets);
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Building2 className="size-5 text-primary" />
                <span>{block.title || "Hospedagens"}</span>
              </h2>
              <div className="flex items-center gap-2">
                {showcasePets.length > 0 && (
                  <Badge variant="outline" className="text-xs font-semibold gap-1">
                    <PawPrint className="size-3.5 text-primary" />
                    <span>{formatTravelPetsSummary(showcasePets)}</span>
                  </Badge>
                )}
                <Badge variant="outline" className="text-xs font-semibold">
                  {hotels.length} unidade(s)
                </Badge>
                <SectionPolicyInfoButton
                  label="Tarifas e Políticas"
                  onClick={() =>
                    setActivePolicyModal({
                      category: "hotel",
                      title: "Tarifas e Políticas de Hospedagem",
                      subtitle: proposal.destination_city || undefined,
                      summaryText:
                        webConfig.policies_config?.hotel_policies ||
                        webConfig.policies_config?.cancellation_rules ||
                        String(proposal.custom_fields?.cancellation_policy || proposal.cancellation_policy || ""),
                      fullText: webConfig.policies_config?.general_policies || null,
                      penaltyTiers: webConfig.policies_config?.penalty_tiers || null,
                      totalPackageCents: Math.round((quoteTotals.total || 0) * 100),
                      departureDate: proposal.travel_start_date || null,
                      agencyPenaltyPct: webConfig.policies_config?.agency_penalty_pct ?? 30,
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-4">
              {hotels.map((hotel, hIdx) => {
                const hotelMedia = normalizeEntityMediaList({
                  media: hotel.media,
                  featured_image_url: hotel.featured_image_url,
                  image_url: hotel.image_url,
                  images: hotel.images,
                  video_url: hotel.video_url,
                  object_position: hotel.object_position,
                  image_scale: hotel.image_scale,
                });
                const hotelPhotosOnly = hotelMedia.filter((m) => m.type === "image");

                const renderHotelInfo = () => (
                  <div className="space-y-4 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-lg font-bold text-foreground">{hotel.hotel_name}</h3>
                        {(hotel.destination || hotel.address) && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <MapPin className="size-3.5 shrink-0" />
                            <span>{hotel.address || hotel.destination}</span>
                          </p>
                        )}
                      </div>
                      <Badge variant="secondary" className="text-xs font-bold">
                        {hotel.board_basis || "Café da Manhã"}
                      </Badge>
                    </div>

                    <div className={cn("pt-3 grid gap-3 text-xs", compactPreview ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3", surface.dividerClassName)}>
                      <div>
                        <span className="text-muted-foreground block">Check-in</span>
                        <span className="font-bold text-foreground">
                          {formatBrDate(hotel.checkin_date || hotel.check_in) || "A confirmar"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">Check-out</span>
                        <span className="font-bold text-foreground">
                          {formatBrDate(hotel.checkout_date || hotel.check_out) || "A confirmar"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">Acomodação</span>
                        <span className="font-bold text-foreground">
                          {hotel.room_type || "Apartamento Standard"}
                        </span>
                      </div>
                    </div>

                    {hotel.room_snapshot && (
                      <div className={cn("pt-3 space-y-2 text-xs", surface.dividerClassName)}>
                        <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                          {hotel.room_snapshot.size_m2 ? <span>{hotel.room_snapshot.size_m2} m²</span> : null}
                          {hotel.room_snapshot.bedding ? <span>{hotel.room_snapshot.bedding}</span> : null}
                          {hotel.room_snapshot.max_guests ? <span>Até {hotel.room_snapshot.max_guests} hóspedes</span> : null}
                        </div>
                        {hotel.room_snapshot.description && (
                          <p className="text-muted-foreground leading-relaxed">{hotel.room_snapshot.description}</p>
                        )}
                      </div>
                    )}

                    {Array.isArray(hotel.amenities) && hotel.amenities.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {hotel.amenities.map((am: string, aIdx: number) => (
                          <Badge key={aIdx} variant="outline" className="text-xs">
                            {am}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {(() => {
                      const resolvedHotelSlug =
                        hotel.hotel_slug ||
                        hotel.canonical_slug ||
                        hotel.slug ||
                        (hotel.global_hotel_id || hotel.hotel_id
                          ? slugifyHotelName(String(hotel.hotel_name || ""))
                          : null);
                      if (!resolvedHotelSlug) return null;
                      return (
                        <div className="pt-1">
                          <a
                            href={`/turismo/hoteis/${resolvedHotelSlug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-2 h-11 min-h-11 px-4 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span>Conhecer a hospedagem</span>
                            <ExternalLink className="size-3.5" />
                          </a>
                        </div>
                      );
                    })()}
                  </div>
                );

                const renderHotelMediaBlock = () => {
                  if (hotelMedia.length === 0) return null;
                  if (
                    hotelLayout === "carousel" ||
                    hotelLayout === "split_media_left" ||
                    hotelLayout === "split_media_right"
                  ) {
                    return (
                      <ProposalMediaCarousel
                        items={hotelMedia}
                        titleFallback={hotel.hotel_name}
                        onOpenLightbox={(mediaItem) => {
                          if (mediaItem.type !== "image") return;
                          setLightboxMedia({
                            items: hotelPhotosOnly,
                            index: Math.max(0, hotelPhotosOnly.findIndex((x) => x.url === mediaItem.url)),
                            title: hotel.hotel_name,
                          });
                        }}
                      />
                    );
                  }

                  return (
                    <div className="space-y-2 pt-2 border-t border-border">
                      <span className="text-xs font-bold text-muted-foreground block">
                        Galeria de Fotos e Vídeos ({hotelMedia.length})
                      </span>
                      <div
                        className={cn(
                          "grid gap-3 grid-flow-dense",
                          hotelMedia.length === 1 || compactPreview
                            ? "grid-cols-1"
                            : hotelMedia.length === 2
                              ? "grid-cols-1 sm:grid-cols-2"
                              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
                        )}
                      >
                        {hotelMedia.map((mediaItem, mIdx) => {
                          const isFullFillSpan =
                            !compactPreview &&
                            hotelMedia.length > 2 &&
                            hotelMedia.length % 3 === 1 &&
                            mIdx === 0;
                          const isTwoColSpan =
                            !compactPreview &&
                            hotelMedia.length > 2 &&
                            hotelMedia.length % 3 === 2 &&
                            mIdx === 0;
                          return (
                            <div
                              key={mediaItem.id || mIdx}
                              className={cn(
                                isFullFillSpan && "lg:col-span-3 sm:col-span-2",
                                isTwoColSpan && "lg:col-span-2",
                              )}
                            >
                              <MediaItemViewer
                                item={mediaItem}
                                altFallback={`${hotel.hotel_name} ${mIdx + 1}`}
                                defaultAspect={isFullFillSpan ? "16 / 9" : "4 / 3"}
                                onOpenLightbox={
                                  mediaItem.type === "image"
                                    ? () =>
                                        setLightboxMedia({
                                          items: hotelPhotosOnly,
                                          index: Math.max(
                                            0,
                                            hotelPhotosOnly.findIndex((x) => x.url === mediaItem.url),
                                          ),
                                          title: hotel.hotel_name,
                                        })
                                    : undefined
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                };

                if (hotelLayout === "list" && hotelMedia.length > 0) {
                  return (
                    <article
                      key={hotel.id || hIdx}
                      style={surface.cardStyle}
                      className={cn(surface.cardClassName, "p-4 sm:p-5 flex flex-col gap-4 items-start", !compactPreview && "sm:flex-row")}
                    >
                      <div className={cn("w-full shrink-0", !compactPreview && "sm:w-48")}>
                        <MediaItemViewer
                          item={hotelMedia[0]}
                          altFallback={hotel.hotel_name}
                          defaultAspect="4 / 3"
                          onOpenLightbox={
                            hotelMedia[0].type === "image"
                              ? () =>
                                  setLightboxMedia({
                                    items: hotelPhotosOnly,
                                    index: 0,
                                    title: hotel.hotel_name,
                                  })
                              : undefined
                          }
                        />
                      </div>
                      <div className="flex-1 min-w-0">{renderHotelInfo()}</div>
                    </article>
                  );
                }

                if (hotelLayout === "split_media_left" && hotelMedia.length > 0) {
                  return (
                    <article
                      key={hotel.id || hIdx}
                      style={surface.cardStyle}
                      className={cn(surface.cardClassName, "p-4 sm:p-5 grid grid-cols-1 gap-6 items-start", !compactPreview && "lg:grid-cols-12")}
                    >
                      <div className={cn("min-w-0", !compactPreview && "lg:col-span-5")}>{renderHotelMediaBlock()}</div>
                      <div className={cn("min-w-0", !compactPreview && "lg:col-span-7")}>{renderHotelInfo()}</div>
                    </article>
                  );
                }

                if (hotelLayout === "split_media_right" && hotelMedia.length > 0) {
                  return (
                    <article
                      key={hotel.id || hIdx}
                      style={surface.cardStyle}
                      className={cn(surface.cardClassName, "p-4 sm:p-5 grid grid-cols-1 gap-6 items-start", !compactPreview && "lg:grid-cols-12")}
                    >
                      <div className={cn("min-w-0", !compactPreview && "lg:col-span-7")}>{renderHotelInfo()}</div>
                      <div className={cn("min-w-0", !compactPreview && "lg:col-span-5")}>{renderHotelMediaBlock()}</div>
                    </article>
                  );
                }

                return (
                  <article
                    key={hotel.id || hIdx}
                    style={surface.cardStyle}
                    className={cn(surface.cardClassName, "p-5 space-y-4")}
                  >
                    {renderHotelInfo()}
                    {renderHotelMediaBlock()}
                  </article>
                );
              })}
            </div>
          </section>
        );
      }

      case "flights": {
        if (mappedFlightSegments.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Plane className="size-5 text-primary" />
                <span>{block.title || "Malha Aérea"}</span>
              </h2>
              <SectionPolicyInfoButton
                label="Tarifas e Políticas Aéreas"
                onClick={() =>
                  setActivePolicyModal({
                    category: "flight",
                    title: "Regras Tarifárias e Políticas Aéreas",
                    subtitle: proposal.destination_city || undefined,
                    summaryText:
                      webConfig.policies_config?.air_policies ||
                      webConfig.policies_config?.cancellation_rules ||
                      String(proposal.custom_fields?.cancellation_policy || proposal.cancellation_policy || ""),
                    baggageRules: webConfig.policies_config?.baggage_rules || null,
                    fullText: webConfig.policies_config?.general_policies || null,
                    penaltyTiers: webConfig.policies_config?.penalty_tiers || null,
                    totalPackageCents: Math.round((quoteTotals.total || 0) * 100),
                    departureDate: proposal.travel_start_date || null,
                    issuedAt: proposal.created_at || null,
                    agencyPenaltyPct: webConfig.policies_config?.agency_penalty_pct ?? 30,
                  })
                }
              />
            </div>
            <TravelFlightItineraryCard
              flightDetails={{ segments: mappedFlightSegments }}
              originCity={flights[0]?.origin_city || flights[0]?.origin || undefined}
              destinationCity={proposal.destination_city || undefined}
              departureDateText={formatBrDate(proposal.travel_start_date)}
              returnDateText={formatBrDate(proposal.travel_end_date)}
              showRouteMap={webConfig.show_flight_route_map !== false}
              routeMapTone={webTheme.isDark ? "dark" : "light"}
              routeMapAccentColor={webTheme.accentReadable}
            />
          </section>
        );
      }

      case "flight_route_map": {
        if (mappedFlightSegments.length === 0 || webConfig.show_flight_route_map === false) return null;
        return (
          <section key={block.id} className="space-y-3">
            {block.title && (
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border">
                <MapPin className="size-5 text-primary" />
                <span>{block.title}</span>
              </h2>
            )}
            <FlightRouteMap
              segments={mappedFlightSegments}
              tone={webTheme.isDark ? "dark" : "light"}
              accentColor={webTheme.accentReadable}
            />
          </section>
        );
      }

      case "cruises": {
        if (cruises.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Ship className="size-5 text-primary" />
                <span>{block.title || "Cruzeiro Marítimo & Itinerário Náutico"}</span>
              </h2>
            </div>
            <div className="space-y-6">
              {cruises.map((cr, cIdx) => (
                <CruiseItinerarySection
                  key={cr.id || cIdx}
                  cruise={cr as any}
                  tone={webTheme.isDark ? "dark" : "light"}
                  accentColor={webTheme.accentReadable}
                />
              ))}
            </div>
          </section>
        );
      }

      case "transfers": {
        if (transfers.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Car className="size-5 text-primary" />
                <span>{block.title || "Traslados e Receptivo"}</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-xs font-semibold">
                  {transfers.length} {transfers.length === 1 ? "Trecho" : "Trechos"}
                </Badge>
                <SectionPolicyInfoButton
                  label="Tarifas e Políticas"
                  onClick={() =>
                    setActivePolicyModal({
                      category: "transfer",
                      title: "Políticas de Traslados e Receptivo",
                      subtitle: proposal.destination_city || undefined,
                      summaryText:
                        webConfig.policies_config?.transfer_tour_policies ||
                        webConfig.policies_config?.cancellation_rules ||
                        String(proposal.custom_fields?.cancellation_policy || proposal.cancellation_policy || ""),
                      baggageRules: webConfig.policies_config?.baggage_rules || null,
                      penaltyTiers: webConfig.policies_config?.penalty_tiers || null,
                      totalPackageCents: Math.round((quoteTotals.total || 0) * 100),
                      departureDate: proposal.travel_start_date || null,
                      agencyPenaltyPct: webConfig.policies_config?.agency_penalty_pct ?? 30,
                    })
                  }
                />
              </div>
            </div>
            <div className="w-full flex flex-col gap-4">
              {transfers.map((tr, tIdx) => {
                const seqNum = String(tr.sequence_number ?? tIdx + 1).padStart(2, "0");
                const title = resolveTransferDisplayTitle(tr, tIdx);
                const hasImg = Boolean(tr.image_url);

                return (
                  <div
                    key={tr.id || tIdx}
                    style={surface.cardStyle}
                    className={cn(surface.cardClassName, "w-full p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors", !compactPreview && "sm:flex-row sm:items-start")}
                  >
                    <div className="flex-1 space-y-3 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-1 rounded-md bg-primary/10 text-primary font-mono text-xs font-bold shrink-0">
                          {seqNum}
                        </span>
                        <span className="p-2 rounded-lg bg-muted text-primary shrink-0">
                          <Car className="size-4" />
                        </span>
                        <h3 className="text-base font-bold text-foreground leading-snug break-words">
                          {title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline" className="font-semibold shrink-0">
                          {resolveTransferKindBadge(tr.kind || tr.type)}
                        </Badge>
                        {tr.vehicle && (
                          <span className="px-3 py-1 rounded-full bg-muted border border-border text-muted-foreground font-medium shrink-0">
                            Veículo: {tr.vehicle}
                          </span>
                        )}
                        {tr.is_private !== undefined && (
                          <span className="px-3 py-1 rounded-full bg-muted border border-border text-muted-foreground font-medium shrink-0">
                            {tr.is_private ? "Privativo" : "Regular"}
                          </span>
                        )}
                        <span className="px-3 py-1 rounded-full bg-muted border border-border text-muted-foreground font-semibold shrink-0">
                          {tr.included !== false ? "Incluso no pacote" : "Opcional"}
                        </span>
                      </div>

                      <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                        {tr.date && <span>Data: {formatBrDate(tr.date)}</span>}
                        {tr.pickup_time && <span>Embarque: {tr.pickup_time}</span>}
                        {(tr as any).supplier && <span>Operador/Receptivo: {(tr as any).supplier}</span>}
                        {(tr as any).emergency_phone && <span>Plantão/WhatsApp: {(tr as any).emergency_phone}</span>}
                        {(tr as any).duration && <span>Duração: {(tr as any).duration}</span>}
                        {(tr as any).driver_language && <span>Idioma: {(tr as any).driver_language}</span>}
                        {tr.meeting_point && <span>Ponto de Encontro: {tr.meeting_point}</span>}
                        {tr.luggage_notes && <span>Bagagem: {tr.luggage_notes}</span>}
                        {(tr as any).exclusions && <span>Não inclui: {(tr as any).exclusions}</span>}
                      </div>

                      {tr.notes && (
                        <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed pt-1 border-t border-border/60">
                          {tr.notes}
                        </p>
                      )}
                      {(tr as any).emergency_phone && (
                        <div className="pt-2">
                          <a
                            href={`https://wa.me/${String((tr as any).emergency_phone).replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 h-11 px-4 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-semibold text-foreground"
                          >
                            <PhoneCall className="size-3.5 text-primary" />
                            <span>WhatsApp do Receptivo ({(tr as any).emergency_phone})</span>
                          </a>
                        </div>
                      )}
                    </div>

                    {hasImg && (
                      <div className="w-full sm:w-44 h-28 rounded-xl overflow-hidden border border-border shrink-0">
                        <img
                          src={tr.image_url}
                          alt={title}
                          className="w-full h-full object-cover"
                          crossOrigin="anonymous"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      }

      case "bus_segments": {
        const buses = Array.isArray((proposal as any).bus_segments) ? (proposal as any).bus_segments : [];
        if (buses.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Car className="size-5 text-primary" />
              <span>{block.title || "Transporte Rodoviário"}</span>
            </h2>
            <div className="space-y-3">
              {buses.map((b: any, idx: number) => (
                <div key={b.id || idx} style={surface.cardStyle} className={cn(surface.cardClassName, "p-4 space-y-2")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-foreground">{b.origin} → {b.destination}</p>
                    {b.company && <Badge variant="outline" className="text-xs">{b.company}{b.seat_class ? ` · ${b.seat_class}` : ""}</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                    {b.departure_date && <span>Saída: {formatBrDate(b.departure_date)} {b.departure_time || ""}</span>}
                    {b.boarding_point && <span>Embarque: {b.boarding_point}</span>}
                  </div>
                  {b.notes && <p className="text-xs text-muted-foreground whitespace-pre-line">{b.notes}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      case "tickets": {
        const tickets = Array.isArray((proposal as any).tickets) ? (proposal as any).tickets : [];
        if (tickets.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Compass className="size-5 text-primary" />
              <span>{block.title || "Ingressos e Atrações"}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {tickets.map((tkt: any, idx: number) => (
                <div key={tkt.id || idx} style={surface.cardStyle} className={cn(surface.cardClassName, "p-4 space-y-2")}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{tkt.title}</h3>
                    <Badge variant="secondary" className="text-2xs shrink-0">{tkt.included !== false ? "Incluso" : "Opcional"}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    {tkt.venue && <p>Local: {tkt.venue}</p>}
                    {tkt.ticket_type && <p>Tipo: {tkt.ticket_type}</p>}
                    {tkt.date && <p>Data: {formatBrDate(tkt.date)}</p>}
                  </div>
                  {tkt.notes && <p className="text-xs text-muted-foreground whitespace-pre-line">{tkt.notes}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      case "insurances": {
        const insurances = Array.isArray((proposal as any).insurances) ? (proposal as any).insurances : [];
        if (insurances.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              <span>{block.title || "Seguro Viagem"}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {insurances.map((ins: any, idx: number) => (
                <div key={ins.id || idx} style={surface.cardStyle} className={cn(surface.cardClassName, "p-4 space-y-2")}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{ins.provider} · {ins.plan_name}</h3>
                    <Badge variant="secondary" className="text-2xs shrink-0">{ins.included !== false ? "Incluso" : "Opcional"}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    {ins.coverage_medical && <p>Despesas Médicas: {ins.coverage_medical}</p>}
                    {ins.coverage_baggage && <p>Bagagem: {ins.coverage_baggage}</p>}
                    {(ins.start_date || ins.end_date) && (
                      <p>Vigência: {formatBrDate(ins.start_date)} até {formatBrDate(ins.end_date)}</p>
                    )}
                  </div>
                  {ins.notes && <p className="text-xs text-muted-foreground whitespace-pre-line">{ins.notes}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      case "car_rentals": {
        const cars = Array.isArray((proposal as any).car_rentals) ? (proposal as any).car_rentals : [];
        if (cars.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Car className="size-5 text-primary" />
              <span>{block.title || "Locação de Veículos"}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {cars.map((car: any, idx: number) => (
                <div key={car.id || idx} style={surface.cardStyle} className={cn(surface.cardClassName, "p-4 space-y-2")}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{car.company} · {car.category}</h3>
                    <Badge variant="secondary" className="text-2xs shrink-0">{car.included !== false ? "Incluso" : "Opcional"}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    {car.vehicle_model && <p>Modelo: {car.vehicle_model}</p>}
                    {car.pickup_location && <p>Retirada: {car.pickup_location}</p>}
                    {car.protection_included && <p>Proteções: {car.protection_included}</p>}
                  </div>
                  {car.notes && <p className="text-xs text-muted-foreground whitespace-pre-line">{car.notes}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      case "tours": {
        if (tours.length === 0) return null;
        const toursLayout = block.layout || "grid";
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Compass className="size-5 text-primary" />
                <span>{block.title || "Passeios e Experiências"}</span>
              </h2>
              <SectionPolicyInfoButton
                label="Tarifas e Políticas"
                onClick={() =>
                  setActivePolicyModal({
                    category: "tour",
                    title: "Políticas de Passeios e Experiências",
                    subtitle: proposal.destination_city || undefined,
                    summaryText:
                      webConfig.policies_config?.transfer_tour_policies ||
                      webConfig.policies_config?.cancellation_rules ||
                      String(proposal.custom_fields?.cancellation_policy || proposal.cancellation_policy || ""),
                    penaltyTiers: webConfig.policies_config?.penalty_tiers || null,
                    totalPackageCents: Math.round((quoteTotals.total || 0) * 100),
                    departureDate: proposal.travel_start_date || null,
                    issuedAt: proposal.created_at || null,
                    agencyPenaltyPct: webConfig.policies_config?.agency_penalty_pct ?? 30,
                  })
                }
              />
            </div>
            <div
              className={cn(
                "grid grid-cols-1 gap-4 grid-flow-dense",
                !compactPreview && toursLayout !== "list" && tours.length > 1 && "sm:grid-cols-2",
              )}
            >
              {tours.map((tour, tIdx) => {
                const tourMedia = normalizeEntityMediaList({
                  media: tour.media,
                  image_url: tour.image_url,
                  images: tour.images,
                  video_url: tour.video_url,
                });
                const tourPhotos = tourMedia.filter((m) => m.type === "image");
                const isOddFullSpan =
                  !compactPreview && toursLayout !== "list" && tours.length > 2 && tours.length % 2 === 1 && tIdx === 0;

                return (
                  <article
                    key={tour.id || tIdx}
                    style={surface.cardStyle}
                    className={cn(
                      surface.cardClassName,
                      "p-4 space-y-3",
                      isOddFullSpan && "sm:col-span-2",
                      toursLayout === "list" && cn("flex flex-col gap-4 items-start space-y-0", !compactPreview && "sm:flex-row"),
                    )}
                  >
                    <div className={cn("space-y-2 min-w-0", toursLayout === "list" && "flex-1")}>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-foreground">{tour.title}</h3>
                        <Badge variant={tour.included === false ? "outline" : "secondary"} className="text-xs shrink-0">
                          {tour.included === false ? "Opcional" : "Incluso"}
                        </Badge>
                      </div>
                      {(tour.date || tour.duration) && (
                        <p className="text-xs text-muted-foreground">
                          {[tour.date ? formatBrDate(tour.date) : null, tour.duration].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {tour.description && (
                        <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
                          {tour.description}
                        </p>
                      )}
                    </div>
                    {tourMedia.length > 0 && (
                      toursLayout === "carousel" ? (
                        <ProposalMediaCarousel
                          items={tourMedia}
                          titleFallback={tour.title}
                          onOpenLightbox={(m) => {
                            if (m.type !== "image") return;
                            setLightboxMedia({
                              items: tourPhotos,
                              index: Math.max(0, tourPhotos.findIndex((x) => x.url === m.url)),
                              title: tour.title,
                            });
                          }}
                        />
                      ) : (
                        <div
                          className={cn(
                            "grid gap-2 pt-1",
                            toursLayout === "list"
                              ? cn("w-full shrink-0 pt-0 grid-cols-1", !compactPreview && "sm:w-44")
                              : tourMedia.length === 1 || compactPreview
                                ? "grid-cols-1"
                                : tourMedia.length === 2
                                  ? "grid-cols-1 sm:grid-cols-2"
                                  : "grid-cols-1 sm:grid-cols-3",
                          )}
                        >
                          {(toursLayout === "list" ? tourMedia.slice(0, 1) : tourMedia).map((m, mIdx) => (
                            <MediaItemViewer
                              key={m.id || mIdx}
                              item={m}
                              altFallback={`${tour.title} ${mIdx + 1}`}
                              defaultAspect="4 / 3"
                              onOpenLightbox={
                                m.type === "image"
                                  ? () =>
                                      setLightboxMedia({
                                        items: tourPhotos,
                                        index: Math.max(0, tourPhotos.findIndex((x) => x.url === m.url)),
                                        title: tour.title,
                                      })
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      )
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      }

      case "itinerary": {
        if (itinerary.length === 0) return null;
        return (
          <section key={block.id} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Calendar className="size-5 text-primary" />
                <span>{block.title || "Roteiro Dia a Dia"}</span>
              </h2>
              <Badge variant="outline" className="text-xs font-semibold">
                {itinerary.length} dia(s)
              </Badge>
            </div>

            <div className="space-y-4">
              {itinerary.map((day, dIdx) => {
                const dayMedia = normalizeEntityMediaList({
                  media: day.media,
                  image_url: day.image_url,
                  images: day.images,
                  video_url: day.video_url,
                  object_position: day.object_position,
                  image_scale: day.image_scale,
                });
                const dayPhotos = dayMedia.filter((m) => m.type === "image");

                return (
                  <article
                    key={day.id || dIdx}
                    style={surface.cardStyle}
                    className={cn(surface.cardClassName, "p-5 space-y-3")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default" className="text-xs font-bold">
                          Dia {day.day_number || dIdx + 1}
                        </Badge>
                        {day.date && (
                          <span className="text-xs font-mono text-muted-foreground">
                            {formatBrDate(day.date)}
                          </span>
                        )}
                        <h3 className="text-base font-bold text-foreground">{day.title}</h3>
                      </div>
                      {day.location && (
                        <Badge variant="outline" className="text-xs">
                          {day.location}
                        </Badge>
                      )}
                    </div>

                    {day.description && (
                      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                        {day.description}
                      </p>
                    )}

                    {Array.isArray(day.included_meals) && day.included_meals.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {day.included_meals.map((meal, mIdx) => (
                          <Badge key={mIdx} variant="secondary" className="text-xs">
                            {meal}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {dayMedia.length > 0 && (
                      <div
                        className={cn(
                          "grid gap-3 pt-2",
                          dayMedia.length === 1 || compactPreview ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
                        )}
                      >
                        {dayMedia.map((m, mIdx) => (
                          <MediaItemViewer
                            key={m.id || mIdx}
                            item={m}
                            altFallback={`${day.title} ${mIdx + 1}`}
                            defaultAspect="16 / 9"
                            onOpenLightbox={
                              m.type === "image"
                                ? () =>
                                    setLightboxMedia({
                                      items: dayPhotos,
                                      index: Math.max(0, dayPhotos.findIndex((x) => x.url === m.url)),
                                      title: day.title,
                                    })
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      }

      case "includes": {
        const inc = Array.isArray(proposal.includes) ? proposal.includes.filter(Boolean) : [];
        const exc = Array.isArray(proposal.excludes) ? proposal.excludes.filter(Boolean) : [];
        if (inc.length === 0 && exc.length === 0) return null;
        return (
          <section
            key={block.id}
            className={cn(
              "grid grid-cols-1 gap-4",
              !compactPreview && inc.length > 0 && exc.length > 0 && "sm:grid-cols-2",
            )}
          >
            {inc.length > 0 && (
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-3")}>
                <h2 className="text-base font-bold text-foreground">O que está incluso</h2>
                <ul className="space-y-2">
                  {inc.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-foreground">
                      <Check className="size-4 text-primary shrink-0 mt-1" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {exc.length > 0 && (
              <div style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-3")}>
                <h2 className="text-base font-bold text-foreground">Não inclui</h2>
                <ul className="space-y-2">
                  {exc.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-muted-foreground">
                      <X className="size-4 shrink-0 mt-1" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      }

      case "pricing": {
        const hasRooms = Array.isArray(quoteTotals.roomsBreakdown) && quoteTotals.roomsBreakdown.length > 0;
        const pTaxes = Number((proposal.pricing as any)?.taxes_cents ?? proposal.pricing?.boarding_tax_cents ?? 0);
        const pFees = Number((proposal.pricing as any)?.fees_cents ?? proposal.pricing?.other_taxes_cents ?? 0);
        const pBase = Number(proposal.pricing?.base_price_cents ?? 0);
        const pExRate = (proposal.pricing as any)?.exchange_rate;
        if (!hasRooms && totalCents <= 0 && pTaxes <= 0 && pFees <= 0) return null;
        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-4")}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
              <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2 min-w-0">
                <CreditCard className="size-5 text-primary shrink-0" />
                <span className="truncate">{block.title || "Detalhamento de Valores"}</span>
              </h2>
              <span className="text-base sm:text-lg font-bold font-mono text-foreground shrink-0 tabular-nums">
                {totalCents > 0 ? formatMoney(totalCents, currency) : "Sob consulta"}
              </span>
            </div>
            {(() => {
              const pricingChips = [
                pBase > 0 ? { key: "base", label: "Tarifa Base", value: formatMoney(pBase, currency) } : null,
                pTaxes > 0
                  ? { key: "taxes", label: "Taxas de Embarque (Inclusas)", value: formatMoney(pTaxes, currency) }
                  : null,
                pFees > 0 ? { key: "fees", label: "Impostos (Inclusos)", value: formatMoney(pFees, currency) } : null,
                pExRate
                  ? {
                      key: "fx",
                      label: "Câmbio ref.",
                      value: `R$ ${Number(pExRate).toFixed(2).replace(".", ",")}`,
                    }
                  : null,
              ].filter((c): c is { key: string; label: string; value: string } => Boolean(c));

              if (pricingChips.length === 0) return null;

              const gridColsClass =
                pricingChips.length === 1
                  ? "grid-cols-1"
                  : compactPreview
                    ? "grid-cols-2"
                    : pricingChips.length === 2
                      ? "grid-cols-1 sm:grid-cols-2"
                      : pricingChips.length === 3
                        ? "grid-cols-1 sm:grid-cols-3"
                        : "grid-cols-2 sm:grid-cols-4";

              return (
                <div className={cn("grid gap-x-6 gap-y-3 pt-3 border-t border-border/60 text-xs", gridColsClass)}>
                  {pricingChips.map((chip) => (
                    <div key={chip.key} className="min-w-0">
                      <p className="text-muted-foreground">{chip.label}</p>
                      <p className="font-bold font-mono text-foreground mt-1 tabular-nums">{chip.value}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
            {hasRooms && (
              <div className="divide-y divide-border/60 border-t border-border/60">
                {quoteTotals.roomsBreakdown.map((rm) => (
                  <div key={rm.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground break-words">{rm.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {rm.adults} Adulto(s){rm.children > 0 ? ` + ${rm.children} Criança(s)` : ""}
                      </p>
                    </div>
                    <p className="text-sm font-bold font-mono text-foreground shrink-0 tabular-nums whitespace-nowrap">
                      {rm.totalReais > 0 ? formatMoney(Math.round(rm.totalReais * 100), currency) : "Sob consulta"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      }

      case "conditions": {
        const boarding = String(proposal.custom_fields?.boarding_requirements || proposal.boarding_requirements || "").trim();
        const cancel = String(proposal.custom_fields?.cancellation_policy || proposal.cancellation_policy || "").trim();
        if (!boarding && !cancel) return null;
        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-4")}>
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <FileText className="size-5 text-primary" />
              <span>{block.title || "Condições Gerais"}</span>
            </h2>
            {boarding && (
              <div className="space-y-1">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">Documentação e Embarque</h3>
                <p className="text-xs text-foreground leading-relaxed whitespace-pre-line break-words">{boarding}</p>
              </div>
            )}
            {cancel && (
              <div className="space-y-1">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">Política de Cancelamento</h3>
                <p className="text-xs text-foreground leading-relaxed whitespace-pre-line break-words">{cancel}</p>
              </div>
            )}
          </section>
        );
      }

      case "faq": {
        const faqList = (block.faqItems || []).filter((fq) => fq.question?.trim() && fq.answer?.trim());
        if (faqList.length === 0) return null;
        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-4")}>
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <HelpCircle className="size-5 text-primary" />
              <span>{block.title || "Dúvidas Frequentes"}</span>
            </h2>
            <div className="divide-y divide-border/50">
              {faqList.map((fq, idx) => (
                <div key={fq.id || idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <h3 className="text-sm font-bold text-foreground break-words">{fq.question}</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                    {fq.answer}
                  </p>
                </div>
              ))}
            </div>
          </section>
        );
      }

      case "urgency_banner": {
        if (!block.title && !block.body && !block.subtitle) return null;
        return (
          <section key={block.id} className="p-4 rounded-xl border border-warning/40 bg-warning/10 flex items-start gap-3">
            <Clock className="size-5 text-warning-strong shrink-0 mt-1" />
            <div className="space-y-1">
              {block.title && <h2 className="text-sm font-bold text-foreground break-words">{block.title}</h2>}
              {block.subtitle && <p className="text-xs text-muted-foreground">{block.subtitle}</p>}
              {block.body && (
                <p className="text-xs sm:text-sm text-foreground leading-relaxed whitespace-pre-line break-words">
                  {block.body}
                </p>
              )}
            </div>
          </section>
        );
      }

      case "gallery":
      case "video":
      case "custom_text": {
        const customMedia = normalizeEntityMediaList({ media: block.media });
        const customPhotos = customMedia.filter((m) => m.type === "image");
        if (!block.title && !block.body && customMedia.length === 0) return null;

        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 space-y-4")}>
            {block.title && (
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <Layers className="size-4 text-primary" />
                  <span>{block.title}</span>
                </h2>
                {block.subtitle && (
                  <p className="text-xs text-muted-foreground">{block.subtitle}</p>
                )}
              </div>
            )}
            {block.body && (
              <p className="text-sm text-foreground leading-relaxed whitespace-pre-line break-words">
                {block.body}
              </p>
            )}
            {customMedia.length > 0 && (
              block.layout === "carousel" ? (
                <ProposalMediaCarousel
                  items={customMedia}
                  titleFallback={block.title || "Galeria"}
                  onOpenLightbox={(item) => {
                    if (item.type !== "image") return;
                    setLightboxMedia({
                      items: customPhotos,
                      index: Math.max(0, customPhotos.findIndex((x) => x.url === item.url)),
                      title: block.title || "Galeria",
                    });
                  }}
                />
              ) : (
                <div
                  className={cn(
                    "grid gap-3 grid-flow-dense",
                    customMedia.length === 1 || compactPreview
                      ? "grid-cols-1"
                      : customMedia.length === 2
                        ? "grid-cols-1 sm:grid-cols-2"
                        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
                  )}
                >
                  {customMedia.map((item, idx) => {
                    const spanFull = !compactPreview && customMedia.length > 2 && customMedia.length % 3 === 1 && idx === 0;
                    const spanTwo = !compactPreview && customMedia.length > 2 && customMedia.length % 3 === 2 && idx === 0;
                    return (
                      <div
                        key={item.id || idx}
                        className={cn(spanFull && "lg:col-span-3 sm:col-span-2", spanTwo && "lg:col-span-2")}
                      >
                        <MediaItemViewer
                          item={item}
                          altFallback={block.title || `Mídia ${idx + 1}`}
                          defaultAspect={item.type === "video" || spanFull ? "16 / 9" : "4 / 3"}
                          onOpenLightbox={
                            item.type === "image"
                              ? () =>
                                  setLightboxMedia({
                                    items: customPhotos,
                                    index: Math.max(0, customPhotos.findIndex((x) => x.url === item.url)),
                                    title: block.title || "Galeria",
                                  })
                              : undefined
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </section>
        );
      }

      case "policies": {
        const pol = webConfig.policies_config;
        const agencyPctForAir = pol?.agency_penalty_pct ?? 30;
        const standardizedAirText =
          flights.length > 0 ? formatStandardizedAirPoliciesText(agencyPctForAir) : "";
        const existingAir = pol?.air_policies?.trim() || "";
        const effectiveAirPolicies =
          flights.length > 0
            ? existingAir
              ? existingAir.includes("Bilhete Nominal e Intransferível")
                ? existingAir
                : `${existingAir}\n\n${standardizedAirText}`
              : standardizedAirText
            : existingAir;

        const hasAny = Boolean(
          pol?.agency_policies ||
            pol?.general_policies ||
            pol?.hotel_policies ||
            effectiveAirPolicies ||
            pol?.transfer_tour_policies ||
            (pol as any)?.car_rental_policies ||
            (pol as any)?.local_hotel_fees ||
            (pol as any)?.minor_travel_policy ||
            pol?.cancellation_rules ||
            pol?.baggage_rules ||
            pol?.documentation_rules ||
            pol?.payment_rules ||
            (Array.isArray(pol?.penalty_tiers) && pol.penalty_tiers.length > 0),
        );
        if (!hasAny) return null;
        const policyItems = [
          { id: "doc", label: "Políticas da Agência", text: pol?.agency_policies },
          { id: "gen", label: "Políticas Gerais", text: pol?.general_policies },
          { id: "hotel", label: "Políticas do Hotel", text: pol?.hotel_policies },
          { id: "local_fees", label: "Taxas Locais de Hospedagem", text: (pol as any)?.local_hotel_fees },
          { id: "air", label: "Regras Tarifárias Aéreas (ANAC & Agência)", text: effectiveAirPolicies },
          { id: "trf", label: "Transfers e Passeios", text: pol?.transfer_tour_policies },
          { id: "car", label: "Locação de Veículos", text: (pol as any)?.car_rental_policies },
          { id: "minor", label: "Viagem com Menores", text: (pol as any)?.minor_travel_policy },
          { id: "cancel", label: "Cancelamento e Remarcação", text: pol?.cancellation_rules },
          { id: "bag", label: "Bagagem", text: pol?.baggage_rules },
          { id: "docs", label: "Documentação e Vistos", text: pol?.documentation_rules },
          { id: "pay", label: "Pagamento e Tarifas", text: pol?.payment_rules },
        ].filter((p) => Boolean(p.text && p.text.trim()));

        const hasPenaltyTimer =
          (Array.isArray(pol?.penalty_tiers) && pol.penalty_tiers.length > 0) ||
          (pol?.agency_penalty_pct != null && pol.agency_penalty_pct > 0);
        const panelId = `policies-panel-${block.id}`;

        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "overflow-hidden")}>
            <button
              type="button"
              aria-expanded={isPoliciesExpanded}
              aria-controls={panelId}
              onClick={() => setIsPoliciesExpanded((prev) => !prev)}
              className="w-full px-5 py-4 min-h-11 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="size-5 text-primary shrink-0" />
                <h2 className="text-base sm:text-lg font-bold text-foreground truncate">
                  {block.title || "Políticas da Agência e Regras Gerais"}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-medium text-muted-foreground whitespace-nowrap hidden sm:inline">
                  {isPoliciesExpanded ? "Ocultar" : `${policyItems.length} ${policyItems.length === 1 ? "seção" : "seções"}`}
                </span>
                {isPoliciesExpanded ? (
                  <ChevronUp className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" />
                )}
              </div>
            </button>

            {isPoliciesExpanded && (
              <div id={panelId} className="px-5 pb-5 space-y-4 border-t border-border/60">
                <div className={cn("grid grid-cols-1 gap-x-6 gap-y-4 pt-3", !compactPreview && "sm:grid-cols-2")}>
                  {policyItems.map((item, idx) => {
                    const isOddLast = policyItems.length % 2 === 1 && idx === policyItems.length - 1;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "space-y-1 min-w-0",
                          idx > 0 && "pt-3 border-t border-border/60 sm:pt-0 sm:border-t-0",
                          idx > 1 && "sm:pt-3 sm:border-t sm:border-border/60",
                          isOddLast && "sm:col-span-2",
                        )}
                      >
                        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                          {item.label}
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                          {item.text}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {hasPenaltyTimer ? (
                  <PenaltyMiniTimer
                    tiers={pol?.penalty_tiers}
                    agencyPenaltyPct={pol?.agency_penalty_pct ?? 30}
                    totalPackageCents={Math.round((quoteTotals.total || 0) * 100)}
                    onSimulateCancel={() =>
                      setActivePolicyModal({
                        category: "general",
                        title: "Simulador de Multas e Cancelamento",
                        subtitle: proposal.destination_city || undefined,
                        summaryText: pol?.cancellation_rules || null,
                        fullText: pol?.general_policies || null,
                        penaltyTiers: pol?.penalty_tiers || null,
                        totalPackageCents: Math.round((quoteTotals.total || 0) * 100),
                        departureDate: proposal.travel_start_date || null,
                        issuedAt: proposal.created_at || null,
                        agencyPenaltyPct: pol?.agency_penalty_pct ?? 30,
                      })
                    }
                  />
                ) : null}
              </div>
            )}
          </section>
        );
      }

      case "simulation_disclaimer": {
        if (webConfig.show_simulation_disclaimer === false) return null;
        const disclaimerText =
          webConfig.simulation_disclaimer_text ||
          "Esta proposta constitui uma cotação e simulação preliminar. Valores, disponibilidades e tarifas aéreas ou hoteleiras estão sujeitos a confirmação final pela agência e operadoras no ato da emissão formal.";
        return (
          <section key={block.id} className="p-4 sm:p-5 rounded-2xl border border-warning/40 bg-warning/5 space-y-2">
            <div className="flex items-start gap-3">
              <ShieldAlert className="size-5 text-warning-strong shrink-0 mt-1" />
              <div className="space-y-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {block.title || "Aviso Legal de Simulação Orçamentária"}
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                  {disclaimerText}
                </p>
              </div>
            </div>
          </section>
        );
      }

      case "related_packages": {
        if (webConfig.show_related_packages === false) return null;
        const title = webConfig.related_packages_title || block.title || "Outras Experiências Recomendadas";
        const hasMultipleOpts = Array.isArray(proposal.options) && proposal.options.length > 1;
        if (!hasMultipleOpts && relatedCatalogOffers.length === 0) return null;

        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 sm:p-6 space-y-4")}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Compass className="size-5 text-primary" />
                <span>{title}</span>
              </h2>
            </div>
            <div className={cn("grid grid-cols-1 gap-4", !compactPreview && "sm:grid-cols-2")}>
              {hasMultipleOpts && proposal.options ? (
                proposal.options.slice(0, 4).map((opt, oIdx) => {
                  const optPrice = opt.pricing?.total_price_cents || 0;
                  const optHotel = opt.hotel_name || opt.hotels?.[0]?.hotel_name || "Hospedagem Selecionada";
                  const optImg = opt.hotels?.[0]?.image_url || opt.hotels?.[0]?.featured_image_url || null;
                  return (
                    <div key={opt.id || oIdx} style={surface.subtleStyle} className={cn(surface.subtleClassName, "overflow-hidden flex flex-col justify-between")}>
                      {optImg && (
                        <div className="w-full aspect-video overflow-hidden bg-muted">
                          <img src={optImg} alt={opt.name || optHotel} className="w-full h-full object-cover" loading="lazy" />
                        </div>
                      )}
                      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="text-xs font-semibold">{opt.badge || `Opção ${oIdx + 1}`}</Badge>
                            {optPrice > 0 && <span className="text-xs font-bold font-mono text-primary">{formatMoney(optPrice)}</span>}
                          </div>
                          <h3 className="text-sm font-bold text-foreground">{opt.name || `Roteiro Alternativo ${oIdx + 1}`}</h3>
                          <p className="text-xs text-muted-foreground">{optHotel}</p>
                        </div>
                        {whatsappHref && (
                          <Button asChild variant="outline" size="sm" className="h-11 min-h-11 w-full rounded-lg font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
                            <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                              <MessageCircle className="size-4 text-emerald-600" />
                              <span>Consultar no WhatsApp</span>
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                relatedCatalogOffers.map((offer) => (
                  <div key={offer.id} style={surface.subtleStyle} className={cn(surface.subtleClassName, "overflow-hidden flex flex-col justify-between")}>
                    {offer.image_url && (
                      <div className="w-full aspect-video overflow-hidden bg-muted">
                        <img src={offer.image_url} alt={offer.title} className="w-full h-full object-cover" loading="lazy" />
                      </div>
                    )}
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-xs font-semibold">{offer.badge || offer.destination}</Badge>
                          {offer.price_cents > 0 && (
                            <span className="text-xs font-bold font-mono text-primary">{formatMoney(offer.price_cents)}</span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-foreground line-clamp-2">{offer.title}</h3>
                        {offer.subtitle ? (
                          <p className="text-xs text-muted-foreground line-clamp-2">{offer.subtitle}</p>
                        ) : (
                          <p className="text-xs text-muted-foreground">{offer.destination}</p>
                        )}
                      </div>
                      {offer.href ? (
                        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 w-full rounded-lg font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
                          <a href={offer.href} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="size-4 text-primary" />
                            <span>Ver Roteiro</span>
                          </a>
                        </Button>
                      ) : whatsappHref ? (
                        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 w-full rounded-lg font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
                          <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                            <MessageCircle className="size-4 text-emerald-600" />
                            <span>Consultar no WhatsApp</span>
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        );
      }

      case "promo_banner": {
        return renderPromoBannersSection(block.id);
      }

      case "cta": {
        if (!onAcceptClick && !isStudioPreview) return null;
        return (
          <section key={block.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-5 sm:p-6 flex flex-col items-center justify-between gap-4", !compactPreview && "sm:flex-row")}>
            <div className="space-y-1 text-center sm:text-left">
              <h2 className="text-lg font-bold text-foreground">{block.title || "Pronto para reservar?"}</h2>
              {block.subtitle && <p className="text-xs text-muted-foreground">{block.subtitle}</p>}
            </div>
            <Button
              type="button"
              disabled={ctaDisabled}
              onClick={() => onAcceptClick?.()}
              className="h-11 min-h-11 px-6 rounded-lg text-sm font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ShieldCheck className="size-4" />
              <span>{block.ctaLabel || effectiveCta}</span>
            </Button>
          </section>
        );
      }

      default:
        return null;
    }
  };

  const heroBlock = webConfig.blocks.find((b) => b.type === "hero");
  const heroLay = webConfig.hero_layout || "split";
  const isStackedHero =
    heroLay === "immersive" ||
    heroLay === "minimal" ||
    heroLay === "gallery" ||
    heroLay === "gallery_mosaic_3" ||
    heroLay === "gallery_bento_4";

  const nonHeroBlocks = webConfig.blocks.filter((b) => b.type !== "hero" && b.type !== "cta");
  const ctaBlocks = webConfig.blocks.filter((b) => b.type === "cta");
  const hasVisiblePromoBannerBlock = nonHeroBlocks.some((b) => b.type === "promo_banner" && b.visible !== false);

  const activeAgencyBanners = useMemo(() => {
    if (webConfig.show_agency_promo_banners === false) return [];
    return (proposal.agency_promo_banners || []).filter((b) => b && b.active !== false && b.image_url);
  }, [proposal.agency_promo_banners, webConfig.show_agency_promo_banners]);

  const editorialPromoBanners = activeAgencyBanners.filter((b) => b.placement !== "sidebar_ad");
  const sidebarPromoBanners = activeAgencyBanners.filter((b) => b.placement === "sidebar_ad");

  const renderSingleBannerCard = (
    item: {
      id: string;
      image_url: string;
      link_url?: string | null;
      title?: string | null;
      subtitle?: string | null;
      cta_label?: string | null;
      badge_text?: string | null;
      layout_style?: string | null;
    },
  ) => {
    const layout = item.layout_style || "card_split";
    const hasText = Boolean(item.title || item.subtitle || item.badge_text || item.cta_label);
    const Wrapper: React.ElementType = item.link_url ? "a" : "div";
    const wrapperProps = item.link_url
      ? { href: item.link_url, target: "_blank", rel: "noopener noreferrer" }
      : {};

    if (layout === "full_banner" || !hasText) {
      return (
        <section key={item.id} style={surface.cardStyle} className={cn(surface.cardClassName, "overflow-hidden")}>
          <Wrapper {...wrapperProps} className="block group relative overflow-hidden">
            <img
              src={item.image_url}
              alt={item.title || "Banner promocional da agência"}
              className="w-full h-auto max-h-80 object-cover group-hover:opacity-95 transition-opacity duration-300"
            />
          </Wrapper>
        </section>
      );
    }

    if (layout === "minimal_strip") {
      return (
        <section key={item.id} style={surface.cardStyle} className={cn(surface.cardClassName, "p-3")}>
          <Wrapper {...wrapperProps} className={cn("flex flex-col items-center gap-3 group", !compactPreview && "sm:flex-row")}>
            <img
              src={item.image_url}
              alt={item.title || "Campanha"}
              className="w-full sm:w-32 aspect-video rounded-lg object-cover shrink-0 bg-muted"
            />
            <div className="min-w-0 flex-1 space-y-1">
              {item.badge_text && (
                <Badge variant="outline" className="text-2xs font-semibold">
                  {item.badge_text}
                </Badge>
              )}
              {item.title && <p className="text-sm font-bold text-foreground break-words">{item.title}</p>}
              {item.subtitle && <p className="text-xs text-muted-foreground break-words">{item.subtitle}</p>}
            </div>
            {item.cta_label && (
              <span className="inline-flex items-center gap-1 h-11 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold shrink-0">
                <span>{item.cta_label}</span>
                <ExternalLink className="size-3.5" />
              </span>
            )}
          </Wrapper>
        </section>
      );
    }

    // card_split / carousel_grid
    return (
      <section key={item.id} style={surface.cardStyle} className={cn(surface.cardClassName, "overflow-hidden")}>
        <Wrapper {...wrapperProps} className={cn("grid grid-cols-1 items-stretch group", !compactPreview && "md:grid-cols-12")}>
          <div className="md:col-span-5 aspect-video md:aspect-auto bg-muted overflow-hidden">
            <img
              src={item.image_url}
              alt={item.title || "Banner promocional"}
              className="w-full h-full object-cover group-hover:opacity-95 transition-opacity duration-300"
            />
          </div>
          <div className="md:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              {item.badge_text && (
                <Badge variant="outline" className="text-2xs font-semibold">
                  {item.badge_text}
                </Badge>
              )}
              {item.title && <h3 className="text-base font-bold text-foreground break-words">{item.title}</h3>}
              {item.subtitle && <p className="text-xs text-muted-foreground leading-relaxed break-words">{item.subtitle}</p>}
            </div>
            {item.cta_label && (
              <div>
                <span className="inline-flex items-center gap-2 h-11 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold">
                  <span>{item.cta_label}</span>
                  <ExternalLink className="size-3.5" />
                </span>
              </div>
            )}
          </div>
        </Wrapper>
      </section>
    );
  };

  const renderPromoBannersSection = (sectionKey: string) => {
    const proposalBanner = webConfig.promo_banner_url
      ? [
          {
            id: `${sectionKey}-local`,
            image_url: webConfig.promo_banner_url,
            link_url: webConfig.promo_banner_link,
            title: webConfig.promo_banner_title,
            subtitle: webConfig.promo_banner_subtitle,
            cta_label: webConfig.promo_banner_cta_label,
            badge_text: webConfig.promo_banner_badge,
            layout_style: webConfig.promo_banner_layout || "card_split",
          },
        ]
      : [];
    const combined = [...proposalBanner, ...editorialPromoBanners];
    if (combined.length === 0) return null;
    const isGrid =
      combined.length > 1 &&
      (webConfig.promo_banner_layout === "carousel_grid" ||
        editorialPromoBanners.some((b) => b.layout_style === "carousel_grid"));
    if (isGrid) {
      return (
        <div key={sectionKey} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {combined.map((item) => renderSingleBannerCard(item))}
        </div>
      );
    }
    return (
      <div key={sectionKey} className="space-y-4">
        {combined.map((item) => renderSingleBannerCard(item))}
      </div>
    );
  };

  return (
    <div className={cn("space-y-6 relative min-w-0", compactPreview || isStudioPreview ? "pb-6" : "pb-24 sm:pb-8")}>
      {/* Timer / Popup / Badge / Header Editável */}
      <ProposalCountdownWidget
        config={webConfig.countdown_config}
        validUntil={proposal.valid_until}
        onCtaClick={onAcceptClick ? () => onAcceptClick() : undefined}
        compactPreview={compactPreview}
        isStudioPreview={isStudioPreview}
      />

      {/* Capa / Hero Full-Width (Conforme padrão canônico ClassifiedDetailDesktop) */}
      {heroBlock && renderBlock(heroBlock)}

      <div
        className={cn(
          compactPreview
            ? "grid grid-cols-1 gap-4 items-start relative"
            : "grid grid-cols-1 lg:grid-cols-12 gap-8 items-start relative",
        )}
      >
        {/* Coluna Esquerda: Conteúdo Editorial e Seções do Roteiro */}
        <div
          className={cn(
            "space-y-6 min-w-0",
            !compactPreview && "lg:col-span-7 xl:col-span-8",
          )}
        >
          {/* No Mobile (< lg) ou em Preview Compacto, o Card Comercial aparece no topo do roteiro logo após a capa */}
          <div className={compactPreview ? "block" : "lg:hidden"}>
            {commercialNode}
          </div>
          {nonHeroBlocks.map((block) => renderBlock(block))}
          {proposal.special_notes && proposal.special_notes.trim().length > 0 && (
            <section
              style={surface.cardStyle}
              className={cn(surface.cardClassName || "rounded-xl border border-border bg-card", "p-5 space-y-2")}
            >
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <FileText className="size-4 text-primary" />
                <span>Observações Especiais</span>
              </h3>
              <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                {proposal.special_notes}
              </p>
            </section>
          )}
          {!proposal.custom_fields?.hide_regulatory_notices && (
            <ProposalRegulatoryNoticesSection
              destination={
                [proposal.destination, proposal.destination_city, proposal.title]
                  .filter(Boolean)
                  .join(" ") || null
              }
              flights={flights as any[]}
              paxCount={Math.max(1, (proposal.adults_count || 1) + (proposal.children_count || 0))}
              stayDays={
                proposal.travel_start_date && proposal.travel_end_date
                  ? Math.max(
                      1,
                      Math.round(
                        (new Date(proposal.travel_end_date).getTime() -
                          new Date(proposal.travel_start_date).getTime()) /
                          (1000 * 60 * 60 * 24),
                      ),
                    )
                  : 7
              }
              departureDate={proposal.travel_start_date || null}
              overrides={proposal.custom_fields?.regulatory_overrides || null}
              customNote={proposal.custom_fields?.regulatory_custom_note || null}
              surfaceCardStyle={surface.cardStyle}
              surfaceCardClassName={surface.cardClassName}
            />
          )}
          {supplementarySlot}
          {!hasVisiblePromoBannerBlock && renderPromoBannersSection("auto-promo-banner")}
          {ctaBlocks.map((block) => renderBlock(block))}
        </div>

        {/* Coluna Direita: Card Comercial Fixo / Sticky que Acompanha o Scroll no Desktop */}
        {!compactPreview && (
          <aside
            className={cn(
              "hidden lg:block lg:col-span-5 xl:col-span-4 self-start space-y-4",
              isStickyCardEnabled && "lg:sticky lg:top-4 sm:lg:top-6",
            )}
          >
            {commercialNode}
            {sidebarPromoBanners.length > 0 && (
              <div className="space-y-3">
                {sidebarPromoBanners.map((ad) => renderSingleBannerCard({ ...ad, layout_style: "full_banner" }))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Barra Fixa no Rodapé Mobile (Piso 44px, WCAG 2.2 AA) */}
      {!compactPreview && !isStudioPreview && (
        <div className="fixed bottom-0 left-0 right-0 z-30 pb-safe bg-card/95 backdrop-blur border-t border-border p-3 flex items-center justify-between lg:hidden">
          <div className="space-y-1 min-w-0 pr-2">
            <p className="text-xs font-medium text-muted-foreground truncate">Total do Pacote</p>
            <p className="text-base font-bold text-foreground leading-tight">
              {formatMoney(commercialOffer.totalCents, currency)}
            </p>
            {commercialOffer.installmentTable.length > 0 && (
              <p className="text-xs text-muted-foreground truncate">
                {commercialOffer.installmentTable[commercialOffer.installmentTable.length - 1].count}x de{" "}
                {formatMoney(
                  commercialOffer.installmentTable[commercialOffer.installmentTable.length - 1].installmentCents,
                  currency,
                )}
                {commercialOffer.interestFree ? " sem juros" : ""}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {webConfig.ai_advisor_enabled !== false && (
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={handleOpenAiDrawer}
                aria-label="Falar com Consultor IA"
                className="size-11 min-h-11 min-w-11 rounded-lg border-warning/40 text-warning-strong bg-warning/10 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Bot className="size-5" />
              </Button>
            )}
            <Button
              type="button"
              onClick={() => onAcceptClick?.()}
              disabled={ctaDisabled}
              className="h-11 min-h-11 px-4 sm:px-5 rounded-lg font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ShieldCheck className="size-4" />
              <span>{effectiveCta}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Botão Flutuante de Consultor IA no Desktop */}
      {webConfig.ai_advisor_enabled !== false && !compactPreview && !isStudioPreview && (
        <Button
          type="button"
          onClick={handleOpenAiDrawer}
          className="fixed bottom-6 right-6 z-30 hidden lg:inline-flex items-center gap-2 px-4 h-11 rounded-lg bg-primary text-primary-foreground hover:opacity-90"
          aria-label="Falar com Consultor de Viagens IA"
        >
          <Bot className="size-5 text-primary-foreground" />
          <span className="text-xs font-bold tracking-wide">Dúvidas sobre o Roteiro? Fale com a IA</span>
        </Button>
      )}

      {/* Drawer de Atendimento Consultor IA */}
      {webConfig.ai_advisor_enabled !== false && (
        <TourismProposalAiDrawer
          isOpen={isAiDrawerOpen}
          onClose={() => setIsAiDrawerOpen(false)}
          proposal={proposal}
          currentOptionId={proposal.accepted_option_id || proposal.options?.[0]?.id || undefined}
          customPrompt={webConfig.ai_advisor_prompt}
          agencyPhone={webConfig.whatsapp_phone || proposal.agent_whatsapp || proposal.agency_whatsapp || proposal.client_whatsapp}
        />
      )}

      <Dialog open={Boolean(lightboxMedia)} onOpenChange={(o) => !o && setLightboxMedia(null)}>
        <DialogContent size="xl" className="p-4 sm:p-6 bg-card">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold break-words">
              {lightboxMedia?.title} ({(lightboxMedia?.index ?? 0) + 1}/{lightboxMedia?.items.length ?? 0})
            </DialogTitle>
          </DialogHeader>
          {lightboxMedia && lightboxMedia.items[lightboxMedia.index] && (
            <div className="space-y-3">
              <div className="w-full overflow-hidden rounded-xl border border-border bg-muted">
                <img
                  src={lightboxMedia.items[lightboxMedia.index].url}
                  alt={lightboxMedia.items[lightboxMedia.index].caption || lightboxMedia.title}
                  className="w-full max-h-96 object-contain mx-auto"
                />
              </div>
              {lightboxMedia.items[lightboxMedia.index].caption && (
                <p className="text-xs text-muted-foreground text-center">
                  {lightboxMedia.items[lightboxMedia.index].caption}
                </p>
              )}
              {lightboxMedia.items.length > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setLightboxMedia((prev) =>
                        prev
                          ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                          : null,
                      )
                    }
                    className="h-11 min-h-11 px-4 gap-1"
                  >
                    <ChevronLeft className="size-4" />
                    <span>Anterior</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setLightboxMedia((prev) =>
                        prev
                          ? { ...prev, index: (prev.index + 1) % prev.items.length }
                          : null,
                      )
                    }
                    className="h-11 min-h-11 px-4 gap-1"
                  >
                    <span>Próxima</span>
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <TripPoliciesAndPenaltyModal
        open={Boolean(activePolicyModal)}
        onOpenChange={(open) => {
          if (!open) setActivePolicyModal(null);
        }}
        policy={activePolicyModal}
      />
    </div>
  );
}
