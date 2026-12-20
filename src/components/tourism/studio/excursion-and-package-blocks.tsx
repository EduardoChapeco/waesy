import React, { useEffect, useMemo, useState } from "react";
import { BedDouble, Bus, Calendar, CheckCircle2, Clock, Layers, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { BoardingPointSpec, SanitizedPublicSeat } from "@/lib/tourism/travel-blueprint";
import { BusSeatMap2D } from "@/components/tourism/groups/bus-seat-map-2d";
import {
  buildFallbackSnapshotFromLegacySeats,
  type SeatPricingPolicy,
  type SeatReservationRecord,
  type VehicleLayoutSnapshot,
} from "@/lib/tourism/bus-seat-engine";
import { listGroupTourSeatReservationsFn } from "@/services/group-tour-seats-and-closing.functions";
import { cn } from "@/lib/utils";

interface DepartureOptionLike {
  id?: string;
  label?: string;
  departure_date?: string;
  departure_time?: string;
  return_date?: string;
  price_override_cents?: number | null;
  price_cents?: number | null;
  available_seats?: number | null;
  available_spots?: number | null;
  status?: string;
  notes?: string;
}

interface ExcursionAndPackageBlocksProps {
  tourId?: string;
  seats?: SanitizedPublicSeat[] | null;
  layoutSnapshot?: VehicleLayoutSnapshot | null;
  pricingPolicy?: Partial<SeatPricingPolicy> | null;
  totalSeats?: number | null;
  availableSeats?: number | null;
  busCompanyName?: string | null;
  boardingPoints?: BoardingPointSpec[] | null;
  pricingTiers?: Array<{ name: string; price_cents?: number; price?: number; description?: string }> | null;
  extraOptions?: Array<{ name: string; price_cents?: number; price?: number; description?: string }> | null;
  departureOptions?: DepartureOptionLike[] | null;
  selectedDepartureId?: string | null;
  onSelectDeparture?: (id: string) => void;
  onOpenBooking?: () => void;
}

function resolveOptionCents(item: { price_cents?: number; price?: number }): number {
  if (typeof item.price_cents === "number" && Number.isFinite(item.price_cents)) {
    return item.price_cents;
  }
  if (typeof item.price === "number" && Number.isFinite(item.price)) {
    return Math.round(item.price * 100);
  }
  return 0;
}

export function ExcursionAndPackageBlocks({
  tourId,
  seats,
  layoutSnapshot,
  pricingPolicy,
  totalSeats,
  availableSeats,
  busCompanyName,
  boardingPoints,
  pricingTiers,
  extraOptions,
  departureOptions,
  selectedDepartureId,
  onSelectDeparture,
  onOpenBooking,
}: ExcursionAndPackageBlocksProps) {
  const [liveReservations, setLiveReservations] = useState<SeatReservationRecord[]>([]);
  const safeSeats = Array.isArray(seats) ? seats : [];
  const hasSnapshot = Boolean(layoutSnapshot?.seat_map?.length);

  useEffect(() => {
    if (!tourId || (!hasSnapshot && safeSeats.length === 0)) return;
    let active = true;
    listGroupTourSeatReservationsFn({ data: { tourId, scope: "public" } })
      .then((res) => {
        if (active) setLiveReservations(res.reservations || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tourId, hasSnapshot, safeSeats.length]);

  const mergedPublicReservations = useMemo(() => {
    const bySeat = new Map<number, SeatReservationRecord>();
    for (const r of liveReservations) {
      bySeat.set(r.seat_number, r);
    }
    for (const s of safeSeats) {
      if (s.status === "reserved" && !bySeat.has(s.seat_number)) {
        bySeat.set(s.seat_number, {
          id: `pub-${s.seat_number}`,
          seat_number: s.seat_number,
          seat_label: `P-${String(s.seat_number).padStart(2, "0")}`,
          deck: s.floor || 1,
          seat_fee_cents: 0,
          package_price_cents: 0,
          total_amount_cents: 0,
          amount_paid_cents: 0,
          status: "confirmed",
          payment_status: "paid",
          booking_source: "online_checkout",
        });
      }
    }
    return Array.from(bySeat.values());
  }, [liveReservations, safeSeats]);

  const resolvedTotalSeats = hasSnapshot
    ? layoutSnapshot!.seat_map.filter((c) => c.type === "seat").length
    : totalSeats || safeSeats.length;
  const occupiedCount = mergedPublicReservations.filter(
    (r) => r.status === "confirmed" || r.status === "boarded" || r.status === "held",
  ).length;
  const effectiveAvailable =
    resolvedTotalSeats > 0 ? Math.max(0, resolvedTotalSeats - occupiedCount) : (availableSeats ?? null);
  const safeBoarding = Array.isArray(boardingPoints) ? boardingPoints : [];
  const safeTiers = Array.isArray(pricingTiers) ? pricingTiers : [];
  const safeExtras = Array.isArray(extraOptions) ? extraOptions : [];
  const safeDepartures = Array.isArray(departureOptions) ? departureOptions : [];

  if (
    safeSeats.length === 0 &&
    !hasSnapshot &&
    safeBoarding.length === 0 &&
    safeTiers.length === 0 &&
    safeExtras.length === 0 &&
    safeDepartures.length === 0
  ) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* ── Datas de Saída Selecionáveis (Pacotes e Excursões) ── */}
      {safeDepartures.length > 0 && (
        <section className="p-5 rounded-xl border border-border bg-card space-y-4">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Calendar className="size-5 text-primary" />
            <span>Datas de Saída Disponíveis</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {safeDepartures.map((dep, idx) => {
              const depId = dep.id || `dep-${idx}`;
              const isSelected = selectedDepartureId ? selectedDepartureId === depId : idx === 0;
              const priceOverride = Number(dep.price_override_cents ?? dep.price_cents ?? 0);
              const spots = dep.available_seats ?? dep.available_spots ?? null;
              const isSoldOut = dep.status === "sold_out" || spots === 0;
              return (
                <button
                  key={depId}
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => !isSoldOut && onSelectDeparture?.(depId)}
                  className={cn(
                    "min-h-14 p-3 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center justify-between gap-2",
                    isSoldOut
                      ? "bg-muted/20 border-border/50 text-muted-foreground opacity-60 cursor-not-allowed"
                      : isSelected
                        ? "bg-primary/10 border-primary text-foreground cursor-pointer"
                        : "bg-muted/30 border-border hover:bg-muted/60 text-foreground cursor-pointer",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold truncate">
                        {dep.label || dep.departure_date || `Saída ${idx + 1}`}
                      </p>
                      {isSoldOut && (
                        <Badge variant="outline" className="text-2xs px-2 py-0">
                          Esgotada
                        </Badge>
                      )}
                    </div>
                    {(dep.departure_date || dep.return_date) && (
                      <p className="text-xs font-mono text-muted-foreground">
                        {[dep.departure_date, dep.return_date].filter(Boolean).join(" → ")}
                        {dep.departure_time ? ` · ${dep.departure_time}` : ""}
                      </p>
                    )}
                    {spots != null && !isSoldOut && (
                      <span className="text-xs text-muted-foreground block">
                        {spots} vaga(s)
                      </span>
                    )}
                    {dep.notes && (
                      <span className="text-2xs text-muted-foreground block truncate">
                        {dep.notes}
                      </span>
                    )}
                  </div>
                  {priceOverride > 0 && (
                    <span className="text-xs font-bold font-mono text-primary shrink-0">
                      {formatMoney(priceOverride)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Pontos & Horários de Embarque ── */}
      {safeBoarding.length > 0 && (
        <section className="p-5 rounded-xl border border-border bg-card space-y-4">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <MapPin className="size-5 text-primary" />
            <span>Pontos e Horários de Embarque</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {safeBoarding.map((bp, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-border bg-muted/30 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">{bp.city}</span>
                  {bp.time && (
                    <Badge variant="outline" className="text-xs font-mono gap-1">
                      <Clock className="size-3" />
                      <span>{bp.time}</span>
                    </Badge>
                  )}
                </div>
                {bp.location && (
                  <p className="text-xs text-muted-foreground">{bp.location}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Mapa Visual 2D de Poltronas (Sem PII) ── */}
      {(safeSeats.length > 0 || Boolean(layoutSnapshot?.seat_map?.length)) && (
        <section className="p-5 rounded-xl border border-border bg-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Bus className="size-5 text-primary" />
              <span>Mapa 2D do Ônibus & Disponibilidade</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {busCompanyName && (
                <Badge variant="secondary" className="text-xs">
                  {busCompanyName}
                </Badge>
              )}
              {effectiveAvailable !== null && (
                <Badge variant="outline" className="text-xs font-mono">
                  {effectiveAvailable} / {resolvedTotalSeats} livres
                </Badge>
              )}
              {onOpenBooking && (
                <Button
                  type="button"
                  onClick={onOpenBooking}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold focus-visible:ring-2"
                >
                  Escolher Poltrona & Reservar
                </Button>
              )}
            </div>
          </div>

          <BusSeatMap2D
            layout={
              hasSnapshot
                ? layoutSnapshot!
                : buildFallbackSnapshotFromLegacySeats(safeSeats)
            }
            reservations={mergedPublicReservations}
            mode="readonly"
            viewerRole="public"
            pricingPolicy={pricingPolicy}
          />
        </section>
      )}

      {/* ── Tarifas por Acomodação & Opcionais ── */}
      {(safeTiers.length > 0 || safeExtras.length > 0) && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {safeTiers.length > 0 && (
            <div className="p-5 rounded-xl border border-border bg-card space-y-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <BedDouble className="size-4 text-primary" />
                <span>Tarifas por Acomodação</span>
              </h2>
              <div className="space-y-2">
                {safeTiers.map((tier, idx) => {
                  const cents = resolveOptionCents(tier);
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{tier.name}</p>
                        {tier.description && (
                          <p className="text-xs text-muted-foreground">{tier.description}</p>
                        )}
                      </div>
                      {cents > 0 && (
                        <span className="text-xs font-bold font-mono text-primary shrink-0">
                          {formatMoney(cents)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {safeExtras.length > 0 && (
            <div className="p-5 rounded-xl border border-border bg-card space-y-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Layers className="size-4 text-primary" />
                <span>Serviços Opcionais</span>
              </h2>
              <div className="space-y-2">
                {safeExtras.map((extra, idx) => {
                  const cents = resolveOptionCents(extra);
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">{extra.name}</p>
                          {extra.description && (
                            <p className="text-xs text-muted-foreground">{extra.description}</p>
                          )}
                        </div>
                      </div>
                      {cents > 0 && (
                        <span className="text-xs font-bold font-mono text-foreground shrink-0">
                          +{formatMoney(cents)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
