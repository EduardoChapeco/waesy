import React, { useState } from "react";
import {
  Anchor,
  Bus,
  Calendar,
  Compass,
  Download,
  Loader2,
  Luggage,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plane,
  Printer,
  QrCode,
  ShieldAlert,
  Ship,
  Ticket,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { BusSeatMap2D } from "@/components/tourism/groups/bus-seat-map-2d";
import { InteractiveDestinationMapPanel } from "@/components/tourism/traveler/interactive-destination-map-panel";
import { buildUnifiedEmergencyGroups } from "@/lib/tourism/voucher-emergency-defaults";
import { exportElementAsPdf } from "@/lib/pdf-export";
import type { TransportMode, VehicleLayoutSnapshot } from "@/lib/tourism/bus-seat-engine";

export interface TravelerGroupReservationItem {
  id: string;
  tour_id: string;
  seat_number: number;
  seat_label: string;
  deck: number;
  seat_category?: string | null;
  total_amount_cents: number;
  amount_paid_cents: number;
  payment_status: string;
  passenger_name: string;
  boarding_point?: string | null;
  voucher_code?: string | null;
  tourism_experiences?: {
    id: string;
    title: string;
    destination: string;
    departure_city?: string | null;
    departure_date?: string | null;
    departure_time?: string | null;
    return_date?: string | null;
    transport_mode?: TransportMode | null;
    bus_company_name?: string | null;
    bus_plate?: string | null;
    driver_name?: string | null;
    vehicle_layout_snapshot?: VehicleLayoutSnapshot | null;
    cruise_details?: {
      ship_name?: string;
      cabin_number?: string;
      cabin_deck?: string;
      embarkation_port?: string;
      ports_of_call?: string[];
    } | null;
    flight_details?: {
      airline?: string;
      locator_pnr?: string;
      baggage_allowance?: string;
      origin_airport?: string;
      destination_airport?: string;
    } | null;
    cover_image_url?: string | null;
    stores?: {
      id?: string;
      name?: string | null;
      logo_url?: string | null;
      phone?: string | null;
      settings?: { whatsapp_phone?: string | null; phone?: string | null } | null;
    } | null;
    itinerary?: Array<{
      day?: number;
      title?: string;
      description?: string;
      morning?: string;
      afternoon?: string;
      night?: string;
    }> | null;
  } | null;
}

const MODAL_META: Record<
  TransportMode,
  { label: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  bus: { label: "Viagem Rodoviária", badge: "Ônibus", icon: Bus },
  cruise: { label: "Cruzeiro Marítimo", badge: "Cruzeiro", icon: Ship },
  flight: { label: "Viagem Aérea", badge: "Avião", icon: Plane },
  mixed: { label: "Roteiro Multimodal", badge: "Multimodal", icon: Compass },
};

export function ModalTripExperienceCard({ item }: { item: TravelerGroupReservationItem }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState<"embarque" | "destino" | "emergencia">("embarque");
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const tour = item.tourism_experiences;
  const mode: TransportMode = (tour?.transport_mode as TransportMode) || "bus";
  const meta = MODAL_META[mode] || MODAL_META.bus;
  const ModeIcon = meta.icon;
  const qrUri = item.voucher_code ? generateQrCodeDataUri(item.voucher_code) : "";
  const itinerary = Array.isArray(tour?.itinerary) ? tour.itinerary : [];
  const storeObj = Array.isArray(tour?.stores) ? tour?.stores[0] : tour?.stores;
  const agencyPhone = storeObj?.settings?.whatsapp_phone || storeObj?.settings?.phone || storeObj?.phone || null;
  const emergencyGroups = buildUnifiedEmergencyGroups({
    agencyName: storeObj?.name || tour?.bus_company_name || "Agência Organizadora",
    agencyPhone,
  });
  const pdfElementId = `group-voucher-canvas-${item.id}`;

  const handleExportGroupPdf = async () => {
    setIsExportingPdf(true);
    try {
      await exportElementAsPdf(pdfElementId, `Voucher_${item.voucher_code || item.id}.pdf`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <>
      <article className="p-4 sm:p-5 rounded-2xl border border-border bg-card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="size-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ModeIcon className="size-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" className="text-2xs font-bold gap-1">
                  <ModeIcon className="size-3" />
                  {meta.badge}
                </Badge>
                {item.voucher_code && (
                  <Badge variant="outline" className="font-mono text-2xs">
                    {item.voucher_code}
                  </Badge>
                )}
              </div>
              <h3 className="text-sm font-bold text-foreground truncate">
                {tour?.title || "Minha Viagem"}
              </h3>
              <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                <MapPin className="size-3.5 shrink-0" />
                <span>{tour?.destination || "Destino"}</span>
                {tour?.departure_date && (
                  <>
                    <span>•</span>
                    <Calendar className="size-3.5 shrink-0" />
                    <span>
                      {tour.departure_date}
                      {tour.departure_time ? ` às ${tour.departure_time}` : ""}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setDetailsOpen(true)}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <Ticket className="size-4 text-primary" />
            <span>Voucher & Minha Viagem</span>
          </Button>
        </div>

        {/* Resumo Personalizado por Modal */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {mode === "bus" && (
            <>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Sua Poltrona</span>
                <strong className="font-mono text-foreground">
                  {item.seat_label}
                  {tour?.vehicle_layout_snapshot?.is_double_decker
                    ? item.deck === 2
                      ? " (Piso Superior)"
                      : " (Piso Inferior)"
                    : ""}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Embarque</span>
                <strong className="text-foreground truncate block">
                  {item.boarding_point || tour?.departure_city || "A confirmar"}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Transporte</span>
                <strong className="text-foreground truncate block">
                  {tour?.bus_company_name || "Fretamento"}
                  {tour?.bus_plate ? ` · ${tour.bus_plate}` : ""}
                </strong>
              </div>
            </>
          )}

          {mode === "cruise" && (
            <>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Navio</span>
                <strong className="text-foreground">
                  {tour?.cruise_details?.ship_name || "Cruzeiro Confirmado"}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Cabine & Deck</span>
                <strong className="font-mono text-foreground">
                  {tour?.cruise_details?.cabin_number || item.seat_label}
                  {tour?.cruise_details?.cabin_deck ? ` · ${tour.cruise_details.cabin_deck}` : ""}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block flex items-center gap-1">
                  <Anchor className="size-3" /> Porto de Embarque
                </span>
                <strong className="text-foreground">
                  {tour?.cruise_details?.embarkation_port || item.boarding_point || "Porto"}
                </strong>
              </div>
            </>
          )}

          {(mode === "flight" || mode === "mixed") && (
            <>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Companhia / Localizador</span>
                <strong className="font-mono text-foreground">
                  {tour?.flight_details?.airline || "Voo"}{" "}
                  {tour?.flight_details?.locator_pnr ? `· ${tour.flight_details.locator_pnr}` : ""}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block">Assento</span>
                <strong className="font-mono text-foreground">{item.seat_label}</strong>
              </div>
              <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
                <span className="text-muted-foreground block flex items-center gap-1">
                  <Luggage className="size-3" /> Bagagem
                </span>
                <strong className="text-foreground">
                  {tour?.flight_details?.baggage_allowance || "Conforme bilhete"}
                </strong>
              </div>
            </>
          )}
        </div>
      </article>

      {/* Modal Completo "Minha Viagem" com Voucher QR, Mapa 2D (se ônibus) e Roteiro Dia a Dia */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl max-h-screen overflow-y-auto p-6 rounded-xl bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <ModeIcon className="size-5 text-primary" />
              <span>{tour?.title || "Minha Viagem"}</span>
            </DialogTitle>
          </DialogHeader>

          {/* Régua de Abas: Embarque / O que fazer no destino / Emergência */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            {[
              { id: "embarque" as const, label: "Voucher & Embarque", icon: Ticket },
              { id: "destino" as const, label: "O que fazer no destino", icon: Compass },
              { id: "emergencia" as const, label: "Emergência", icon: PhoneCall },
            ].map((t) => {
              const Icon = t.icon;
              const isActive = activeModalTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveModalTab(t.id)}
                  className={`h-11 min-h-11 px-4 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-6 pt-2">
            {activeModalTab === "embarque" && (
              <div id={pdfElementId} className="space-y-6 bg-card">
                {/* Cartão de Voucher & QR Code com Selo Holográfico */}
                <div className="rounded-xl border border-primary/40 bg-muted/30 overflow-hidden break-inside-avoid">
                  <div className="px-4 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between text-2xs font-mono uppercase tracking-widest text-primary">
                    <span className="font-bold">Selo Holográfico · Embarque Verificado</span>
                    <span className="animate-pulse motion-reduce:animate-none font-bold">AUTÊNTICO</span>
                  </div>
                  <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <Badge variant="outline" className="font-mono text-2xs">
                        {item.voucher_code || "VOUCHER CONFIRMADO"}
                      </Badge>
                      <p className="text-sm font-bold text-foreground">{item.passenger_name}</p>
                      <p className="text-xs text-muted-foreground">
                        Lugar: <strong className="font-mono text-foreground">{item.seat_label}</strong> •{" "}
                        Pago: <strong className="font-mono text-foreground">{formatMoney(item.amount_paid_cents || item.total_amount_cents)}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 no-print">
                      {qrUri && (
                        <img
                          src={qrUri}
                          alt={`QR ${item.voucher_code}`}
                          className="size-20 rounded-lg border border-border bg-background p-1"
                        />
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isExportingPdf}
                        onClick={handleExportGroupPdf}
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                      >
                        {isExportingPdf ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                        <span>PDF</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => typeof window !== "undefined" && window.print()}
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                      >
                        <Printer className="size-4" />
                        <span>Imprimir</span>
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Mapa 2D destacando a poltrona do passageiro quando for ônibus */}
                {mode === "bus" && tour?.vehicle_layout_snapshot?.seat_map?.length ? (
                  <div className="space-y-2 break-inside-avoid">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Sua Poltrona no Ônibus 2D
                    </h4>
                    <BusSeatMap2D
                      layout={tour.vehicle_layout_snapshot}
                      reservations={[]}
                      mode="readonly"
                      viewerRole="customer"
                      highlightedSeatNumbers={[item.seat_number]}
                    />
                  </div>
                ) : null}
              </div>
            )}

            {activeModalTab === "destino" && (
              <div className="space-y-6">
                {itinerary.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                      <Compass className="size-4 text-primary" />
                      <span>O que fazer no destino & Roteiro Dia a Dia</span>
                    </h4>
                    <div className="space-y-3">
                      {itinerary.map((day, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl bg-muted/20 border border-border/70 space-y-1"
                        >
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="text-2xs font-mono">
                              Dia {day.day || idx + 1}
                            </Badge>
                            <strong className="text-xs text-foreground">
                              {day.title || `Dia ${idx + 1}`}
                            </strong>
                          </div>
                          {day.description && (
                            <p className="text-xs text-muted-foreground whitespace-pre-line">
                              {day.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {tour?.destination && (
                  <div className="pt-2 border-t border-border/60">
                    <InteractiveDestinationMapPanel
                      city={tour.destination}
                      transportMode={mode}
                    />
                  </div>
                )}
              </div>
            )}

            {activeModalTab === "emergencia" && (
              <div className="space-y-4">
                {emergencyGroups.agencyContacts.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2">
                      <PhoneCall className="size-4" />
                      <span>Nossos Contatos & Plantão</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {emergencyGroups.agencyContacts.map((c, idx) => {
                        const digits = String(c.phone || "").replace(/\D/g, "");
                        return (
                          <div key={idx} className="p-3 rounded-xl border border-border bg-muted/20 border-l-4 border-l-primary flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-2xs uppercase text-muted-foreground block">{c.category}</span>
                              <strong className="text-foreground block truncate">{c.name}</strong>
                              <span className="font-mono text-primary">{c.phone}</span>
                            </div>
                            {digits && (
                              <Button asChild size="sm" className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold shrink-0">
                                <a
                                  href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}
                                  target={c.whatsapp ? "_blank" : undefined}
                                  rel={c.whatsapp ? "noopener noreferrer" : undefined}
                                >
                                  {c.whatsapp ? <MessageCircle className="size-4" /> : <Phone className="size-4" />}
                                </a>
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-destructive flex items-center gap-2">
                    <ShieldAlert className="size-4" />
                    <span>Números Locais de Emergência</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {emergencyGroups.localContacts.map((c, idx) => {
                      const digits = String(c.phone || "").replace(/\D/g, "");
                      return (
                        <div key={idx} className="p-3 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-2xs uppercase text-destructive font-bold block">{c.category}</span>
                            <strong className="text-foreground block truncate">{c.name}</strong>
                            <span className="font-mono font-bold text-foreground">{c.phone}</span>
                          </div>
                          {digits && (
                            <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold border-destructive/30 text-destructive shrink-0">
                              <a href={`tel:${digits}`}>Ligar</a>
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
