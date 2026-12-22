import type {
  FlightSegmentDTO,
  HotelDTO,
  ItineraryDayDTO,
  TourOptionDTO,
  TransferDTO,
  TravelProposalDTO,
} from "@/services/travel-proposal.functions";
import type {
  FlightDirectionSegment,
} from "@/components/classifieds/travel-flight-itinerary-card";
import {
  calculateQuoteTotals,
  sanitizeLegacyProposalSummaryNotes,
} from "@/lib/tourism/pricing";
import { resolveMaxInstallmentsFromOptions } from "@/lib/tourism/payment-policy";
import { normalizeProposalNicheId } from "@/lib/tourism/proposal-theme-palettes";
import {
  buildVisibleProposalCustomFieldEntries,
  sanitizeProposalCustomFields,
} from "@/lib/tourism/proposal-custom-fields";
import {
  normalizeEntityMediaList,
  normalizeHotelsList,
  normalizeToursList,
  normalizeTransfersList,
  resolveFlightSegmentDirection,
  resolveTransferDisplayTitle,
  resolveTransferKindBadge,
  sanitizeRichTextToPlain,
} from "@/lib/tourism/proposal-normalization";
import {
  parseFlightBaggageConfig,
  resolveFlightStopsCount,
} from "@/lib/tourism/flight-connections";

function isValidMediaUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:image/")
  );
}

function extractAirportIata(explicitIata?: string, fallbackLabel?: string): string {
  const cleanIata = (explicitIata || "").trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(cleanIata)) return cleanIata;

  const label = (fallbackLabel || "").trim();
  const parenMatch = label.match(/\(([A-Z]{3})\)/i);
  if (parenMatch) return parenMatch[1].toUpperCase();

  const upperToken = label.match(/\b([A-Z]{3})\b/);
  if (upperToken) return upperToken[1];

  const compact = label.replace(/[^a-zA-Z]/g, "").toUpperCase();
  return compact.slice(0, 3) || "TR";
}

function formatDateBr(value?: string | null): string | undefined {
  if (!value) return undefined;
  const isoMatch = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString("pt-BR");
  }
  return value;
}

function formatShortDateBr(value?: string | null): string | undefined {
  if (!value) return undefined;
  const isoMatch = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}`;
  }
  return undefined;
}

function computeDateDiffDays(startDate?: string | null, endDate?: string | null): number | null {
  if (!startDate || !endDate) return null;
  const parseUtcMs = (raw: string): number => {
    const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    return new Date(raw).getTime();
  };
  const startMs = parseUtcMs(startDate);
  const endMs = parseUtcMs(endDate);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  const diffMs = endMs - startMs;
  if (diffMs < 0) return null;
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function mapFlightDirection(
  seg: FlightSegmentDTO,
  idx: number,
  allSegments: FlightSegmentDTO[] = [],
): "ida" | "volta" | "trecho" {
  return resolveFlightSegmentDirection(seg as any, idx, allSegments as any[]);
}

function normalizeMealTag(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === "breakfast" || lower.includes("café") || lower.includes("cafe")) return "breakfast";
  if (lower === "lunch" || lower.includes("almoço") || lower.includes("almoco")) return "lunch";
  if (lower === "dinner" || lower.includes("jantar")) return "dinner";
  return raw;
}

function collectRealProposalImages(proposal: TravelProposalDTO): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const pushUnique = (url: unknown) => {
    if (!isValidMediaUrl(url)) return;
    const clean = url.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      ordered.push(clean);
    }
  };

  pushUnique(proposal.cover_image_url);

  const customGallery = String((proposal.custom_fields as any)?.destination_gallery_urls || "");
  if (customGallery) {
    for (const url of customGallery.split(/[\n,|]+/)) {
      pushUnique(url);
    }
  }

  if (Array.isArray(proposal.hotels)) {
    for (const h of proposal.hotels) {
      pushUnique(h?.featured_image_url);
      pushUnique(h?.image_url);
      if (Array.isArray(h?.images)) {
        for (const u of h.images) pushUnique(u);
      }
    }
  }

  if (Array.isArray(proposal.itinerary)) {
    for (const day of proposal.itinerary) {
      pushUnique(day?.image_url);
      if (Array.isArray(day?.images)) {
        for (const u of day.images) pushUnique(u);
      }
    }
  }

  if (Array.isArray(proposal.tours)) {
    for (const tour of proposal.tours) {
      pushUnique((tour as TourOptionDTO)?.image_url);
      if (Array.isArray((tour as TourOptionDTO)?.images)) {
        for (const u of (tour as TourOptionDTO).images!) pushUnique(u);
      }
    }
  }

  return ordered;
}

/**
 * Converte um TravelProposalDTO para o shape canônico consumido por
 * `<EditorialShowcaseView />`, sincronizando voos, hospedagens, transfers,
 * passeios, roteiro dia a dia, inclusões, exclusões e condições comerciais.
 * Preserva isolamento estrito de PII (não expõe WhatsApp/email do cliente)
 * e respeita a regra B.33 (zero imagens de estoque sintéticas).
 */
export function proposalToEditorialClassified(proposal: TravelProposalDTO) {
  const flights = Array.isArray(proposal.flights) ? proposal.flights : [];
  const hotels = normalizeHotelsList(proposal.hotels) as HotelDTO[];
  const itinerary = Array.isArray(proposal.itinerary) ? proposal.itinerary : [];
  const transfers = normalizeTransfersList(proposal.transfers) as TransferDTO[];
  const tours = normalizeToursList(proposal.tours) as TourOptionDTO[];
  const includes = Array.isArray(proposal.includes) ? proposal.includes.filter(Boolean) : [];
  const excludes = Array.isArray(proposal.excludes) ? proposal.excludes.filter(Boolean) : [];
  const customFields = (proposal.custom_fields || {}) as Record<string, any>;

  const images = collectRealProposalImages(proposal);
  const feedMedia = images.map((url) => ({ url, type: "image" }));

  const mappedFlightSegments: FlightDirectionSegment[] = flights.map((seg, idx) => {
    const direction = mapFlightDirection(seg, idx, flights);
    const stopsCount = resolveFlightStopsCount(seg);
    const waitText = seg.connection_wait || seg.layover_duration || undefined;
    return {
      direction,
      label: direction === "ida" ? "Voo de Ida" : direction === "volta" ? "Voo de Volta" : `Trecho ${idx + 1}`,
      date_text: formatDateBr(seg.departure_date),
      airline: seg.airline_name || seg.airline || seg.airline_code || undefined,
      flight_number: seg.flight_number || undefined,
      cabin_class: seg.cabin_class || undefined,
      departure_iata: extractAirportIata(seg.origin_iata, seg.origin_city || seg.origin),
      departure_city: seg.origin_city || seg.origin || undefined,
      departure_time: seg.departure_time || undefined,
      arrival_iata: extractAirportIata(seg.destination_iata, seg.destination_city || seg.destination),
      arrival_city: seg.destination_city || seg.destination || undefined,
      arrival_time: seg.arrival_time || undefined,
      total_duration: seg.total_duration || seg.duration || undefined,
      stops_count: stopsCount,
      connection_wait: waitText,
      layover_duration: waitText,
      connection_airports: Array.isArray(seg.connection_airports) ? seg.connection_airports : undefined,
      connection_details: Array.isArray(seg.connection_details) ? seg.connection_details : undefined,
      legs: Array.isArray(seg.legs) ? (seg.legs as FlightDirectionSegment["legs"]) : undefined,
      baggage: parseFlightBaggageConfig(seg.baggage ?? seg.baggage_included),
    };
  });

  const outboundSeg = mappedFlightSegments.find((s) => s.direction === "ida") || mappedFlightSegments[0] || null;
  const inboundSeg = mappedFlightSegments.find((s) => s.direction === "volta") || null;

  const customTransportMode = String(customFields.transport_mode || "").toLowerCase();
  const transportType =
    mappedFlightSegments.length > 0
      ? "airplane"
      : customTransportMode === "road" || customTransportMode === "bus"
        ? "bus"
        : customTransportMode === "cruise"
          ? "cruise"
          : hotels.length > 0
            ? "hotel_only"
            : "";

  const diffDays = computeDateDiffDays(proposal.travel_start_date, proposal.travel_end_date);
  const hotelNightsSum = hotels.reduce((sum, h) => sum + (Number(h.nights_count) || 0), 0);
  const durationNights = diffDays !== null && diffDays > 0 ? diffDays : hotelNightsSum > 0 ? hotelNightsSum : itinerary.length > 1 ? itinerary.length - 1 : 0;
  const durationDays = durationNights > 0 ? durationNights + 1 : itinerary.length > 0 ? itinerary.length : 0;
  const durationText =
    durationDays > 0 && durationNights > 0
      ? `${durationDays} dias / ${durationNights} noites`
      : durationDays > 0
        ? `${durationDays} dias`
        : undefined;

  const flightDetails =
    transportType === "airplane" || mappedFlightSegments.length > 0
      ? {
          transport_type: transportType || "airplane",
          departure_iata: outboundSeg?.departure_iata,
          arrival_iata: outboundSeg?.arrival_iata,
          airline: outboundSeg?.airline,
          flight_number: outboundSeg?.flight_number,
          departure_time: outboundSeg?.departure_time,
          arrival_time: outboundSeg?.arrival_time,
          outbound_date_text: outboundSeg?.date_text || formatDateBr(proposal.travel_start_date),
          inbound_date_text: inboundSeg?.date_text || formatDateBr(proposal.travel_end_date),
          return_airline: inboundSeg?.airline,
          return_flight_number: inboundSeg?.flight_number,
          return_departure_time: inboundSeg?.departure_time,
          return_arrival_time: inboundSeg?.arrival_time,
          include_return: Boolean(inboundSeg),
          connections: outboundSeg?.stops_count ?? 0,
          connection_airports: outboundSeg?.connection_airports,
          connection_wait: outboundSeg?.connection_wait || outboundSeg?.layover_duration,
          connection_city: outboundSeg?.connection_airports?.join(", "),
          duration_text: durationText,
          segments: mappedFlightSegments,
        }
      : transportType
        ? {
            transport_type: transportType,
            duration_text: durationText,
          }
        : null;

  const lodgings = hotels.map((h: HotelDTO, idx: number) => {
    const mediaList = normalizeEntityMediaList({
      media: h.media,
      featured_image_url: h.featured_image_url,
      image_url: h.image_url,
      images: h.images,
      video_url: h.video_url,
      object_position: h.object_position,
      image_scale: h.image_scale,
    });
    const hotelImages = Array.from(
      new Set(
        [
          ...mediaList.filter((m) => m.type === "image").map((m) => m.url),
          h.featured_image_url,
          h.image_url,
          ...(Array.isArray(h.images) ? h.images : []),
        ].filter(isValidMediaUrl),
      ),
    );
    const checkinShort = formatShortDateBr(h.checkin_date || h.check_in);
    const checkoutShort = formatShortDateBr(h.checkout_date || h.check_out);
    const amenities = Array.isArray(h.amenities) && h.amenities.length > 0
      ? h.amenities
      : Array.isArray(h.badges) && h.badges.length > 0
        ? h.badges
        : [];
    const descriptionParts: string[] = [];
    if (h.room_type) descriptionParts.push(`Acomodação: ${h.room_type}`);
    if (h.nights_count) descriptionParts.push(`${h.nights_count} noite(s)`);

    return {
      id: h.id || `hotel-${idx}`,
      name: h.hotel_name,
      stars: h.stars,
      city: h.destination || proposal.destination_city || undefined,
      address: h.address || undefined,
      regime: h.board_basis || undefined,
      room_category: h.room_type || undefined,
      images: hotelImages,
      media: mediaList,
      checkin_date: h.checkin_date || h.check_in || undefined,
      checkout_date: h.checkout_date || h.check_out || undefined,
      checkin_time: checkinShort ? `14:00 (${checkinShort})` : "14:00",
      checkout_time: checkoutShort ? `11:00 (${checkoutShort})` : "11:00",
      description: descriptionParts.length > 0 ? descriptionParts.join(" • ") : undefined,
      amenities,
    };
  });

  const mappedTransfersAndTours = [
    ...transfers.map((tr: TransferDTO, idx: number) => ({
      id: tr.id || `transfer-${idx}`,
      title: resolveTransferDisplayTitle(tr as Record<string, any>, idx),
      type: tr.included === false || tr.is_included === false ? ("optional" as const) : ("included" as const),
      description: [
        resolveTransferKindBadge(tr.kind || tr.type),
        tr.vehicle || tr.vehicle_type,
        tr.is_private ? "Privativo" : undefined,
        tr.pickup_time ? `Saída às ${tr.pickup_time}` : undefined,
        tr.date ? formatDateBr(tr.date) : undefined,
        tr.notes,
      ]
        .filter(Boolean)
        .join(" • "),
    })),
    ...tours.map((tour: TourOptionDTO, idx: number) => ({
      id: tour.id || `tour-${idx}`,
      title: tour.title || `Passeio ${idx + 1}`,
      type: tour.included === false || tour.is_included === false ? ("optional" as const) : ("included" as const),
      description: [
        tour.date ? formatDateBr(tour.date) : undefined,
        tour.duration,
        tour.description,
      ]
        .filter(Boolean)
        .join(" — "),
      image_url: isValidMediaUrl(tour.image_url)
        ? tour.image_url
        : Array.isArray(tour.images) && isValidMediaUrl(tour.images[0])
          ? tour.images[0]
          : undefined,
      images: Array.isArray(tour.images) ? tour.images.filter(isValidMediaUrl) : undefined,
    })),
  ];

  const mappedItineraryDays = itinerary.map((day: ItineraryDayDTO, idx: number) => {
    const dayMedia = normalizeEntityMediaList({
      media: day.media,
      image_url: day.image_url,
      images: day.images,
      video_url: day.video_url,
      object_position: day.object_position,
      image_scale: day.image_scale,
    });
    const dayImages = Array.from(
      new Set(
        [
          ...dayMedia.filter((m) => m.type === "image").map((m) => m.url),
          day.image_url,
          ...(Array.isArray(day.images) ? day.images : []),
        ].filter(isValidMediaUrl),
      ),
    );
    return {
      day_number: day.day_number || idx + 1,
      date: formatDateBr(day.date),
      title: day.title || `Dia ${day.day_number || idx + 1}`,
      description: day.description || "",
      images: dayImages,
      media: dayMedia,
      video_url: day.video_url || dayMedia.find((m) => m.type === "video")?.url || undefined,
      hotel_name: day.location || undefined,
      meals_included: Array.isArray(day.included_meals)
        ? day.included_meals.map(normalizeMealTag)
        : [],
    };
  });

  const priceCents = Math.max(
    0,
    Number(proposal.pricing?.total_price_cents || proposal.pricing?.total_cents || 0),
  );
  const installmentOptions = Array.isArray(proposal.pricing?.installments_options)
    ? proposal.pricing.installments_options
    : [];
  const resolvedInstallments = resolveMaxInstallmentsFromOptions(installmentOptions, 1);
  const maxInstallments = resolvedInstallments.maxInstallments;
  const cardInterestFree = resolvedInstallments.cardInterestFree;

  const adultsCount = Math.max(1, Number(proposal.adults_count) || 1);
  const childrenCount = Math.max(0, Number(proposal.children_count) || 0);
  const guestsText =
    childrenCount > 0
      ? `${adultsCount} ${adultsCount > 1 ? "adultos" : "adulto"} + ${childrenCount} ${childrenCount > 1 ? "crianças" : "criança"}`
      : `${adultsCount} ${adultsCount > 1 ? "adultos" : "adulto"}`;

  const departureCity =
    outboundSeg?.departure_city ||
    (typeof customFields.departure_city === "string" ? customFields.departure_city : undefined);
  const destinationCity =
    proposal.destination_city ||
    outboundSeg?.arrival_city ||
    hotels[0]?.destination ||
    "";

  const mealPlan = hotels.find((h) => h.board_basis)?.board_basis || undefined;
  const brandId = proposal.store_id || proposal.public_token;

  const cleanSubtitle = sanitizeLegacyProposalSummaryNotes(proposal.subtitle);
  const quoteTotals = calculateQuoteTotals({
    ...(proposal as any),
    raw_special_notes: proposal.special_notes || proposal.subtitle || "",
  });
  const perPersonCents = Math.round((quoteTotals.valorPorPessoa || 0) * 100);
  const perAdultCents = Math.round((quoteTotals.valorPorAdulto || 0) * 100);
  const rooms = quoteTotals.roomsBreakdown.map((r) => ({
    id: r.id,
    roomNumber: r.roomNumber,
    roomType: r.roomType,
    adults: r.adults,
    children: r.children,
    price_cents: Math.round(r.totalReais * 100),
    price_per_person_cents: Math.round(r.perPersonReais * 100),
  }));
  const rawRoomRates =
    (customFields.room_rates && !Array.isArray(customFields.room_rates) && typeof customFields.room_rates === "object"
      ? customFields.room_rates
      : undefined) ||
    ((proposal.pricing as any)?.room_rates &&
    !Array.isArray((proposal.pricing as any).room_rates) &&
    typeof (proposal.pricing as any).room_rates === "object"
      ? (proposal.pricing as any).room_rates
      : undefined);
  const rawPixDiscount =
    proposal.pricing?.pix_discount_percent ??
    proposal.web_page?.payment_display_config?.pix_discount_percent ??
    (quoteTotals.descontoPixPercentual > 0 ? quoteTotals.descontoPixPercentual : 0);
  const pixDiscountPercent = Math.min(50, Math.max(0, Number(rawPixDiscount) || 0));

  const sanitizedCustomFields = sanitizeProposalCustomFields(customFields, {
    allowDocumentForStaffStorage: false,
  });
  const customFieldEntries = buildVisibleProposalCustomFieldEntries(sanitizedCustomFields);

  const cleanPaymentTerms = sanitizeRichTextToPlain(proposal.pricing?.payment_terms);
  const descriptionLines: string[] = [];
  if (cleanSubtitle) {
    descriptionLines.push(cleanSubtitle);
  }
  if (proposal.client_name) {
    descriptionLines.push(`Proposta personalizada elaborada para ${proposal.client_name}.`);
  }
  if (cleanPaymentTerms) {
    descriptionLines.push(`Condições comerciais: ${cleanPaymentTerms}`);
  }

  const resolvedNiche = normalizeProposalNicheId(customFields.proposal_niche);
  const mappedCategory = resolvedNiche === "tourism" ? "travel" : resolvedNiche;

  return {
    id: proposal.public_token || proposal.id,
    title: proposal.title || destinationCity || "Proposta de Viagem",
    content: descriptionLines.join("\n\n"),
    description: cleanSubtitle || descriptionLines[0] || "",
    price_cents: priceCents,
    pricing_model: "fixed",
    images,
    feed_media: feedMedia,
    category: mappedCategory,
    category_slug: resolvedNiche === "tourism" ? "viagem" : resolvedNiche,
    niche: mappedCategory,
    niche_id: mappedCategory,
    template_style: "editorial",
    visibility_mode: "unlisted",
    is_custom_quote: true,
    status: proposal.status === "expired" ? "archived" : "active",
    expires_at: proposal.valid_until || null,
    city: destinationCity || undefined,
    contact_whatsapp: proposal.agency_whatsapp || "",
    whatsapp: proposal.agency_whatsapp || "",
    store_id: brandId,
    store: {
      id: brandId,
      name: proposal.agency_name || "Agência Parceira",
      logo_url: isValidMediaUrl(proposal.agency_logo_url) ? proposal.agency_logo_url : null,
      phone: proposal.agency_whatsapp || null,
      city: destinationCity || undefined,
      is_verified: true,
    },
    stores: {
      name: proposal.agency_name || "Agência Parceira",
    },
    attributes: {
      niche: mappedCategory,
      niche_id: mappedCategory,
      proposal_niche: resolvedNiche,
      template_style: "editorial",
      is_custom_quote: true,
      visibility_mode: "unlisted",
      offer_expires_at: proposal.valid_until || null,
      destination_city: destinationCity || undefined,
      departure_city: departureCity,
      departure_date: proposal.travel_start_date || undefined,
      return_date: proposal.travel_end_date || undefined,
      dates_text:
        proposal.travel_start_date && proposal.travel_end_date
          ? `${formatDateBr(proposal.travel_start_date)} até ${formatDateBr(proposal.travel_end_date)}`
          : formatDateBr(proposal.travel_start_date),
      duration_days: durationDays || undefined,
      duration_nights: durationNights || undefined,
      duration_text: durationText,
      meal_plan: mealPlan,
      guests_text: guestsText,
      passenger_composition: {
        adults: adultsCount,
        children: childrenCount,
      },
      price_per_person_cents: perPersonCents > 0 ? perPersonCents : undefined,
      price_per_adult_cents: perAdultCents > 0 ? perAdultCents : undefined,
      rooms,
      ...(rawRoomRates ? { room_rates: rawRoomRates } : {}),
      transport_type: transportType,
      flight_details: flightDetails,
      lodgings,
      transfers_and_tours: mappedTransfersAndTours,
      itinerary_days: mappedItineraryDays,
      bio_bullets: includes,
      inclusions: includes,
      exclusions: excludes,
      boarding_requirements:
        proposal.boarding_requirements ||
        (typeof customFields.boarding_requirements === "string" ? customFields.boarding_requirements : undefined),
      gateway_logistics:
        typeof customFields.gateway_logistics === "string" ? customFields.gateway_logistics : undefined,
      custom_field_entries: customFieldEntries,
      max_installments: maxInstallments,
      card_interest_free: cardInterestFree,
      installments_interest_free: cardInterestFree,
      pix_discount_percent: pixDiscountPercent,
      accepts_pix: true,
      accepts_card: maxInstallments > 1 || Boolean(cleanPaymentTerms),
      accepts_cash: true,
      pricing_type: "fixed",
      price_disclaimer: cleanPaymentTerms ? "custom" : "subject_to_availability",
      custom_disclaimer: cleanPaymentTerms || "",
      cancellation_policy:
        proposal.cancellation_policy?.trim() ||
        (typeof customFields.cancellation_policy === "string" ? customFields.cancellation_policy.trim() : undefined) ||
        undefined,
      currency: proposal.pricing?.currency || "BRL",
      exchange_rate: proposal.pricing?.exchange_rate ?? null,
      boarding_tax_cents: Number(proposal.pricing?.boarding_tax_cents || 0),
      other_taxes_cents: Number(proposal.pricing?.other_taxes_cents || 0),
      discount_cents: Number(proposal.pricing?.discount_cents || 0),
      tickets: Array.isArray((proposal as any).tickets) ? (proposal as any).tickets : undefined,
      insurances: Array.isArray((proposal as any).insurances) ? (proposal as any).insurances : undefined,
      car_rentals: Array.isArray((proposal as any).car_rentals) ? (proposal as any).car_rentals : undefined,
      bus_segments: Array.isArray((proposal as any).bus_segments) ? (proposal as any).bus_segments : undefined,
      cruises: Array.isArray((proposal as any).cruises) ? (proposal as any).cruises : undefined,
      pets: Array.isArray((proposal as any).pets) ? (proposal as any).pets : undefined,
      options: Array.isArray(proposal.options) ? proposal.options : undefined,
    },
  };
}
