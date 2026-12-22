import React from "react";
import { Building2, Calendar, Car, Compass, MapPin, Phone, Plane, ShieldAlert, ShieldCheck, Sparkles, Ticket, Users } from "lucide-react";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { resolveVoucherThemeTokens } from "@/lib/tourism/proposal-theme-palettes";
import {
  buildUnifiedEmergencyGroups,
  classifyVoucherFlights,
} from "@/lib/tourism/voucher-emergency-defaults";
import type { VoucherPdfTemplateId } from "@/types/travel-vouchers";
import { cn } from "@/lib/utils";
import { formatBrDate as formatDateBr } from "@/lib/datetime";
import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";
import { formatFlightStopsSummary } from "@/lib/tourism/flight-connections";
import { ProposalFlightLegsList } from "@/components/tourism/proposals/templates/blocks/UI";

export interface VoucherCanvasRendererProps {
  voucher: any;
  trip?: any;
  store?: {
    name?: string | null;
    logo_url?: string | null;
    whatsapp_phone?: string | null;
    brand_color?: string | null;
  } | null;
  canvasId?: string;
}

export function VoucherCanvasRenderer({
  voucher,
  trip,
  store,
  canvasId = "voucher-canvas",
}: VoucherCanvasRendererProps) {
  const template: VoucherPdfTemplateId = voucher?.template || "a4-boarding";
  const studioConfig = voucher?.studio_config || voucher?.insurance?.studio_config || {};
  const isDark = template === "executive-dark";
  const theme = resolveVoucherThemeTokens(
    isDark ? "dark" : studioConfig.theme_preset === "dark" ? "editorial" : studioConfig.theme_preset || "editorial",
    studioConfig.brand_color || store?.brand_color || undefined,
    studioConfig.font_preset || undefined,
    studioConfig.canvas_bg_color || undefined,
  );
  const paperBg = isDark ? theme.pageBg : theme.cardBg;
  const cardSurfaceBg = isDark ? theme.cardBg : theme.cardAltBg;
  const borderColor = theme.cardBorder;
  const primaryText = theme.textPrimary;
  const mutedText = theme.textMuted;
  const hiddenSections = new Set(Array.isArray(studioConfig.hidden_sections) ? studioConfig.hidden_sections : []);
  const generalLocator = studioConfig.general_locator || null;

  const destination = voucher?.destination || trip?.destination_city || trip?.title || "Destino da Viagem";
  const voucherCode = voucher?.voucher_code || voucher?.voucher_number || "VOUCHER";
  const agencyName = store?.name || "Agência de Viagens";
  const agencyLogo = store?.logo_url || null;
  const coverUrl = voucher?.cover_image_url || studioConfig?.media_gallery?.[0]?.url || null;

  const passengers: any[] = Array.isArray(voucher?.passengers) ? voucher.passengers : [];
  const flights: any[] = Array.isArray(voucher?.flights) ? voucher.flights : [];
  const hotels: any[] = Array.isArray(voucher?.hotels) ? voucher.hotels : [];
  const transfers: any[] = Array.isArray(voucher?.transfers) ? voucher.transfers : [];
  const tours: any[] = Array.isArray(voucher?.tours) ? voucher.tours : [];
  const itinerary: any[] = Array.isArray(voucher?.itinerary) ? voucher.itinerary : [];
  const classifiedFlights = classifyVoucherFlights(flights);
  const destinationTips: string[] = Array.isArray(studioConfig?.destination_tips)
    ? studioConfig.destination_tips.filter(Boolean)
    : Array.isArray(trip?.portal_content?.portal_tips)
      ? trip.portal_content.portal_tips.filter(Boolean)
      : [];
  const emergencyGroups = buildUnifiedEmergencyGroups({
    agencyName,
    agencyPhone: store?.whatsapp_phone || null,
    insuranceProvider: voucher?.insurance?.provider || null,
    insurancePhone: voucher?.insurance?.emergency_phone || null,
    voucherEmergencyContacts: Array.isArray(voucher?.emergency_contacts) ? voucher.emergency_contacts : [],
    studioLocalContacts: Array.isArray(studioConfig?.local_emergency_contacts)
      ? studioConfig.local_emergency_contacts
      : [],
    portalLocalContacts: Array.isArray(trip?.portal_content?.local_contacts)
      ? trip.portal_content.local_contacts
      : [],
  });

  const qrValue = voucher?.public_token
    ? `${typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br"}/voucher/${voucher.public_token}`
    : voucherCode;
  const qrDataUri = generateQrCodeDataUri(qrValue, { border: 1 });

  const isStory = template === "story-916";

  return (
    <div
      id={canvasId}
      className={cn(
        "w-full min-h-full font-sans flex flex-col justify-between",
        isStory ? "p-12" : "p-10",
      )}
      style={{
        backgroundColor: paperBg,
        color: primaryText,
        fontFamily: theme.bodyFont,
      }}
    >
      <div className="space-y-6">
        {/* ── Cabeçalho Editorial / Corporativo ── */}
        <div
          className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b"
          style={{ borderColor }}
        >
          <div className="space-y-2 min-w-0">
            {agencyLogo ? (
              <img
                src={agencyLogo}
                alt={agencyName}
                className="h-11 w-auto max-w-44 object-contain"
                crossOrigin="anonymous"
              />
            ) : (
              <div className="flex items-center gap-2">
                <Compass className="size-5 shrink-0" style={{ color: theme.accentHex }} />
                <span className="text-lg font-black tracking-tight break-words">{agencyName}</span>
              </div>
            )}
            <p className="text-xs font-mono uppercase tracking-wider" style={{ color: mutedText }}>
              Voucher de Viagem & Serviços Confirmados
            </p>
          </div>

          <div className="flex items-center gap-4 text-right min-w-0">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center justify-end gap-2 flex-wrap">
                <div
                  className="inline-block px-3 py-1 rounded-md text-xs font-mono font-bold shrink-0 whitespace-nowrap"
                  style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                >
                  {voucherCode}
                </div>
                {generalLocator && (
                  <div
                    className="inline-block px-3 py-1 rounded-md text-xs font-mono font-bold border shrink-0 whitespace-nowrap"
                    style={{ borderColor, color: primaryText }}
                  >
                    LOC: {generalLocator}
                  </div>
                )}
              </div>
              <h1 className="text-2xl font-black tracking-tight break-words">{destination}</h1>
              {(trip?.travel_start_date || studioConfig?.subtitle) && (
                <p className="text-xs" style={{ color: mutedText }}>
                  {studioConfig?.subtitle ||
                    `${formatDateBr(trip?.travel_start_date)}${trip?.travel_end_date ? ` até ${formatDateBr(trip.travel_end_date)}` : ""}`}
                </p>
              )}
            </div>
            {studioConfig.show_qr_code !== false && (
              <div className="flex flex-col items-center gap-1 shrink-0">
                <img
                  src={qrDataUri}
                  alt={`QR Versão Digital ${voucherCode}`}
                  className="size-16 rounded-lg bg-card p-1 border border-border/50"
                />
                <span className="text-2xs font-medium" style={{ color: mutedText }}>
                  Versão Digital
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Capa opcional nos templates Editorial / Story */}
        {coverUrl && (template === "editorial-clean" || template === "story-916") && (
          <div className={cn("w-full rounded-2xl overflow-hidden", isStory ? "aspect-video" : "max-h-52 aspect-video")}>
            <img
              src={coverUrl}
              alt={destination}
              className="w-full h-full object-cover"
              crossOrigin="anonymous"
            />
          </div>
        )}

        {/* Passageiros (Agrupados por Quarto / Família) */}
        {!hiddenSections.has("passengers") && passengers.length > 0 && (
          <div className="space-y-3 break-inside-avoid" data-pdf-block="passengers">
            <div className="flex items-center gap-2">
              <Users className="size-4" style={{ color: theme.accentHex }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">Viajantes & Grupos Familiares</span>
            </div>
            <div className={cn("grid gap-3", isStory ? "grid-cols-1" : "grid-cols-2")}>
              {passengers.map((p: any, i: number) => {
                const roleLabel =
                  p.traveler_role === "titular" || p.is_lead
                    ? "Titular"
                    : p.traveler_role === "crianca"
                      ? "Criança"
                      : p.traveler_role === "bebe"
                        ? "Bebê"
                        : p.traveler_role === "pet"
                          ? "Pet"
                          : null;
                return (
                  <div
                    key={i}
                    className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 min-w-0"
                    style={{
                      backgroundColor: cardSurfaceBg,
                      borderColor,
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm break-words">{p.name || p}</span>
                        {roleLabel && (
                          <span className="text-2xs font-bold px-2 py-0 rounded border" style={{ borderColor }}>
                            {roleLabel}
                          </span>
                        )}
                        {(p.room_number || p.family_group) && (
                          <span className="text-2xs" style={{ color: mutedText }}>
                            {[p.room_number, p.family_group].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {p.document && (
                        <div className="break-words" style={{ color: mutedText }}>Doc: {p.document}</div>
                      )}
                      {p.guardian_name && (
                        <div className="break-words" style={{ color: mutedText }}>Responsável: {p.guardian_name}</div>
                      )}
                    </div>
                    {p.seat && <span className="font-mono tabular-nums font-bold shrink-0 whitespace-nowrap">Assento {p.seat}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Voos (Separados em Ida / Volta / Trechos) */}
        {flights.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plane className="size-4" style={{ color: theme.accentHex }} />
                <span className="text-xs font-mono font-bold uppercase tracking-wider">Voos & Check-in Aéreo</span>
              </div>
              <div className="flex items-center gap-2 text-2xs font-bold shrink-0">
                {classifiedFlights.outbound.length > 0 && (
                  <span className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 whitespace-nowrap shrink-0">
                    Ida ({classifiedFlights.outbound.length})
                  </span>
                )}
                {classifiedFlights.inbound.length > 0 && (
                  <span className="px-2 py-1 rounded bg-sky-500/15 text-sky-700 border border-sky-500/30 whitespace-nowrap shrink-0">
                    Volta ({classifiedFlights.inbound.length})
                  </span>
                )}
              </div>
            </div>
            <p
              className="text-2xs px-3 py-2 rounded-lg"
              style={{ backgroundColor: theme.softAccentBg, color: mutedText }}
            >
              O cartão de embarque (QR Code) é emitido pela companhia aérea no check-in online (24h–48h antes do voo) usando o localizador (LOC) abaixo.
            </p>
            <div className="space-y-3">
              {classifiedFlights.items.map(({ flight: f, index: i, direction, directionLabel }) => {
                const isOutbound = direction === "ida";
                const isInbound = direction === "volta";
                const dirBadgeClass = isOutbound
                  ? "bg-emerald-500/15 text-emerald-700 border border-emerald-500/30"
                  : isInbound
                    ? "bg-sky-500/15 text-sky-700 border border-sky-500/30"
                    : "bg-warning/15 text-warning-strong border border-warning/30";
                const dirBorderClass = isOutbound
                  ? "border-l-4 border-l-emerald-500"
                  : isInbound
                    ? "border-l-4 border-l-sky-500"
                    : "border-l-4 border-l-warning";

                return (
                <div
                  key={i}
                  data-pdf-block={`flight-${i}`}
                  className={cn("p-4 rounded-xl border space-y-2 text-xs break-inside-avoid", dirBorderClass)}
                  style={{
                    backgroundColor: cardSurfaceBg,
                    borderColor,
                  }}
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-sm">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn("px-2 py-1 rounded text-2xs font-bold uppercase", dirBadgeClass)}>
                        {directionLabel}
                      </span>
                      <span>
                        {f.origin || "Origem"} → {f.destination || "Destino"}
                      </span>
                    </div>
                    {(() => {
                      const cleanLoc =
                        sanitizePlaceholderCode(f.airline_locator) ||
                        sanitizePlaceholderCode(f.locator) ||
                        sanitizePlaceholderCode(f.pnr) ||
                        sanitizePlaceholderCode(f.gds_locator);
                      return cleanLoc ? (
                        <span
                          className="font-mono text-xs px-2 py-1 rounded"
                          style={{ backgroundColor: theme.softAccentBg, color: theme.accentHex }}
                        >
                          LOC: {cleanLoc}
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="block opacity-70">Cia / Voo</span>
                      <span className="font-semibold">{[f.airline_name || f.airline, f.flight_number || f.flightNumber].filter(Boolean).join(" ") || "—"}</span>
                    </div>
                    <div>
                      <span className="block opacity-70">Data</span>
                      <span className="font-semibold">{formatDateBr(f.departure_date || f.date || f.departureDate) || "—"}</span>
                    </div>
                    <div>
                      <span className="block opacity-70">Horário</span>
                      <span className="font-mono font-semibold">
                        {f.departure_time || f.departureTime || "—"}
                        {(f.arrival_time || f.arrivalTime) ? ` - ${f.arrival_time || f.arrivalTime}` : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block opacity-70">Bagagem / Assento</span>
                      <span className="font-semibold">
                        {[
                          f.baggage || f.baggage_included || "Conforme bilhete",
                          f.seat ? `Assento ${f.seat}` : "",
                          f.terminal ? `T${f.terminal}` : "",
                          f.gate ? `P${f.gate}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  </div>
                  {(Array.isArray(f.legs) && f.legs.length > 1) ? (
                    <ProposalFlightLegsList legs={f.legs} formatDateFn={formatDateBr} />
                  ) : (
                    <div className="text-2xs opacity-80 pt-1">
                      {formatFlightStopsSummary(f)}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Hospedagem */}
        {hotels.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="size-4" style={{ color: theme.accentHex }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">Hospedagens</span>
            </div>
            <div className="space-y-3">
              {hotels.map((h: any, i: number) => (
                <div
                  key={i}
                  data-pdf-block={`hotel-${i}`}
                  className="p-4 rounded-xl border space-y-2 text-xs break-inside-avoid"
                  style={{
                    backgroundColor: cardSurfaceBg,
                    borderColor,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-sm">
                    <span className="min-w-0 break-words">{h.hotel_name || h.name || h.hotelName || "Hotel"}</span>
                    {(h.confirmation || h.confirmation_id || h.confirmationCode) && (
                      <span className="font-mono text-xs shrink-0 whitespace-nowrap" style={{ color: theme.accentHex }}>
                        Reserva: {h.confirmation || h.confirmation_id || h.confirmationCode}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="min-w-0">
                      <span className="block opacity-70">Check-in</span>
                      <span className="font-semibold break-words">{formatDateBr(h.checkin_date || h.checkin || h.checkInDate) || "—"}</span>
                    </div>
                    <div className="min-w-0">
                      <span className="block opacity-70">Check-out</span>
                      <span className="font-semibold break-words">{formatDateBr(h.checkout_date || h.checkout || h.checkOutDate) || "—"}</span>
                    </div>
                    <div className="min-w-0">
                      <span className="block opacity-70">Acomodação</span>
                      <span className="font-semibold break-words">{h.room_type || h.room_category || h.roomType || "Conforme reserva"}</span>
                    </div>
                    <div className="min-w-0">
                      <span className="block opacity-70">Regime</span>
                      <span className="font-semibold break-words">{h.meal_plan || h.board_basis || h.boardBasis || "Conforme reserva"}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Transfers & Passeios */}
        {(transfers.length > 0 || tours.length > 0) && (
          <div className={cn("grid gap-3", isStory || !(transfers.length > 0 && tours.length > 0) ? "grid-cols-1" : "grid-cols-2")}>
            {transfers.length > 0 && (
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <Car className="size-4 shrink-0" style={{ color: theme.accentHex }} />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider">Transfers</span>
                </div>
                {transfers.map((t: any, i: number) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl border text-xs space-y-1 break-inside-avoid min-w-0"
                    style={{
                      backgroundColor: cardSurfaceBg,
                      borderColor,
                    }}
                  >
                    <div className="font-bold break-words">{t.title || t.name || t.type || "Transfer"}</div>
                    {(t.route || t.origin || t.pickup_location || t.pickupLocation || t.destination || t.dropoff_location || t.dropoffLocation) && (
                      <div className="opacity-80 break-words">
                        {t.route ||
                          [
                            t.origin || t.pickup_location || t.pickupLocation,
                            t.destination || t.dropoff_location || t.dropoffLocation,
                          ]
                            .filter(Boolean)
                            .join(" → ")}
                      </div>
                    )}
                    <div className="font-mono opacity-75 break-words">
                      {[formatDateBr(t.service_date || t.date), t.pickup_time || t.pickupTime, t.supplier].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!hiddenSections.has("tours") && tours.length > 0 && (
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <Ticket className="size-4 shrink-0" style={{ color: theme.accentHex }} />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider">Passeios & Experiências</span>
                </div>
                {tours.map((tour: any, i: number) => {
                  const incList: string[] = Array.isArray(tour.inclusions)
                    ? tour.inclusions
                    : Array.isArray(tour.included)
                      ? tour.included
                      : [];
                  const tipList: string[] = Array.isArray(tour.recommendations)
                    ? tour.recommendations
                    : Array.isArray(tour.what_to_bring)
                      ? tour.what_to_bring
                      : [];
                  return (
                    <div
                      key={i}
                      className="p-3 rounded-xl border text-xs space-y-1 break-inside-avoid min-w-0"
                      style={{
                        backgroundColor: cardSurfaceBg,
                        borderColor,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold break-words">{tour.title || "Passeio"}</span>
                        {tour.confirmation_code && (
                          <span className="font-mono text-2xs font-bold">#{tour.confirmation_code}</span>
                        )}
                      </div>
                      <div className="opacity-80 break-words">
                        {[
                          formatDateBr(tour.date),
                          tour.pickup_time ? `Busca ${tour.pickup_time}` : null,
                          tour.start_time ? `Início ${tour.start_time}` : null,
                          tour.end_time ? `Fim ${tour.end_time}` : null,
                          tour.duration,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {(tour.meeting_point || tour.address || tour.location) && (
                        <div className="opacity-80 break-words">
                          Local: {[tour.meeting_point, tour.address || tour.location, tour.city].filter(Boolean).join(" — ")}
                        </div>
                      )}
                      {(tour.supplier || tour.contact_name || tour.contact_phone) && (
                        <div className="opacity-80 break-words">
                          Contato: {[tour.supplier, tour.contact_name, tour.contact_phone].filter(Boolean).join(" · ")}
                        </div>
                      )}
                      {(tour.full_itinerary || tour.description) && (
                        <div className="opacity-75 whitespace-pre-line pt-1">
                          {tour.full_itinerary || tour.description}
                        </div>
                      )}
                      {incList.length > 0 && (
                        <div className="opacity-80">Incluso: {incList.join(" · ")}</div>
                      )}
                      {tipList.length > 0 && (
                        <div className="opacity-80">O que levar: {tipList.join(" · ")}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Roteiro resumido */}
        {!hiddenSections.has("itinerary") && itinerary.length > 0 && !isStory && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Calendar className="size-4 shrink-0" style={{ color: theme.accentHex }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">Roteiro</span>
            </div>
            <div className="space-y-2">
              {itinerary.slice(0, 8).map((day: any, i: number) => (
                <div
                  key={i}
                  className="p-3 rounded-lg border text-xs break-inside-avoid min-w-0"
                  style={{
                    backgroundColor: cardSurfaceBg,
                    borderColor,
                  }}
                >
                  <span className="font-bold">Dia {day.day_number || i + 1}: {day.title}</span>
                  {day.description && <p className="opacity-80 mt-1">{day.description}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* O que fazer no destino */}
        {!isStory && destinationTips.length > 0 && (
          <div className="space-y-2 break-inside-avoid" data-pdf-block="destination-tips">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4" style={{ color: theme.accentHex }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">O que fazer no destino</span>
            </div>
            <div
              className="p-4 rounded-xl border text-xs space-y-2"
              style={{
                backgroundColor: cardSurfaceBg,
                borderColor,
              }}
            >
              {destinationTips.slice(0, 6).map((tip, idx) => (
                <p key={idx} className="leading-relaxed">
                  • {tip}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Emergência: Nossos Contatos + Números Locais */}
        {!hiddenSections.has("emergency") && (
          <div className="space-y-2 break-inside-avoid" data-pdf-block="emergency">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4" style={{ color: theme.accentHex }} />
              <span className="text-xs font-mono font-bold uppercase tracking-wider">
                Emergência — Nossos Contatos & Números Locais
              </span>
            </div>
            <div className={cn("grid gap-2 text-xs", isStory ? "grid-cols-1" : "grid-cols-2")}>
              {emergencyGroups.agencyContacts.slice(0, 4).map((c, idx) => (
                <div
                  key={`ag-${idx}`}
                  className="p-3 rounded-xl border border-l-4 min-w-0 break-inside-avoid"
                  style={{
                    backgroundColor: cardSurfaceBg,
                    borderColor,
                    borderLeftColor: theme.accentHex,
                  }}
                >
                  <div className="text-2xs font-bold uppercase opacity-70">{c.category || "Agência"}</div>
                  <div className="font-bold break-words">{c.name}</div>
                  <div className="font-mono font-semibold break-words">{c.phone}</div>
                </div>
              ))}
              {emergencyGroups.localContacts.slice(0, isStory ? 3 : 6).map((c, idx) => (
                <div
                  key={`loc-${idx}`}
                  className="p-3 rounded-xl border min-w-0 break-inside-avoid"
                  style={{
                    backgroundColor: cardSurfaceBg,
                    borderColor,
                  }}
                >
                  <div className="text-2xs font-bold uppercase opacity-70">{c.category || "Local"}</div>
                  <div className="font-bold break-words">{c.name}</div>
                  <div className="font-mono font-semibold break-words">{c.phone}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Seguro & Orientações */}
        {(voucher?.insurance?.provider || studioConfig?.traveler_notes) && (
          <div
            data-pdf-block="insurance-notes"
            className="p-4 rounded-xl border text-xs space-y-2 break-inside-avoid"
            style={{
              backgroundColor: cardSurfaceBg,
              borderColor,
            }}
          >
            {voucher?.insurance?.provider && (
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="size-4" style={{ color: theme.accentHex }} />
                <span>
                  Seguro: {voucher.insurance.provider}
                  {voucher.insurance.policy_number ? ` · Apólice ${voucher.insurance.policy_number}` : ""}
                </span>
              </div>
            )}
            {studioConfig?.traveler_notes && (
              <p className="whitespace-pre-line opacity-85">{studioConfig.traveler_notes}</p>
            )}
          </div>
        )}
      </div>

      {/* Rodapé Oficial */}
      <div
        className="pt-4 mt-6 border-t flex flex-wrap items-center justify-between gap-3 text-xs break-inside-avoid"
        style={{
          borderColor,
          color: mutedText,
        }}
      >
        <span className="min-w-0 break-words">Emitido por {agencyName}</span>
        <span className="font-mono shrink-0 whitespace-nowrap">
          {emergencyGroups.agencyContacts[0]?.phone || store?.whatsapp_phone
            ? `Plantão: ${emergencyGroups.agencyContacts[0]?.phone || store?.whatsapp_phone}`
            : `Código: ${voucherCode}`}
        </span>
      </div>
    </div>
  );
}
