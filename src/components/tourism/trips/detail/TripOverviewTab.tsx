import {
  Barcode,
  Building,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  Circle,
  Compass,
  Copy,
  DollarSign,
  FileCheck2,
  Luggage,
  Mail,
  Phone,
  Plane,
  Shield,
  ShieldAlert,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { PenaltyMiniTimer } from "@/components/turismo/trip-policies-and-penalty-modal";
import { TripOperationalStructureEditor } from "@/components/tourism/trips/trip-post-sale-editors";
import type { TripAggregateDTO } from "@/services/travel-lifecycle.functions";

export type TripDetailTabKey =
  | "overview"
  | "passengers"
  | "services"
  | "locators"
  | "policies"
  | "contract"
  | "vouchers"
  | "financial"
  | "portal";

interface TripOverviewTabProps {
  aggregate: TripAggregateDTO;
  mainVoucher: any;
  onNavigateTab: (tab: TripDetailTabKey) => void;
  onStructureSaved: () => Promise<void> | void;
}

export function TripOverviewTab({
  aggregate,
  mainVoucher,
  onNavigateTab,
  onStructureSaved,
}: TripOverviewTabProps) {
  const trip = aggregate.trip;
  const flights = Array.isArray(trip.flights) ? trip.flights : [];
  const hotels = Array.isArray(trip.hotels) ? trip.hotels : [];
  const transfers = Array.isArray(trip.transfers) ? trip.transfers : [];
  const tours = Array.isArray(trip.tours) ? trip.tours : [];
  const itinerary = Array.isArray(trip.itinerary) ? trip.itinerary : [];
  const rooms = Array.isArray(trip.rooms) ? trip.rooms : [];
  const insurance =
    trip.insurance && typeof trip.insurance === "object"
      ? (trip.insurance as Record<string, any>)
      : null;
  const hasInsurance = Boolean(
    insurance && (insurance.provider || insurance.policy_number || insurance.coverage_details),
  );
  const emergencyContacts = Array.isArray((trip as any).emergency_contacts)
    ? (trip as any).emergency_contacts
    : [];

  const boletosList =
    Array.isArray(aggregate.boletos) && aggregate.boletos.length > 0
      ? aggregate.boletos
      : Array.isArray(trip.financial_details?.installments)
        ? trip.financial_details.installments
        : [];

  const readinessItems: Array<{
    id: string;
    label: string;
    detail: string;
    done: boolean;
    targetTab: TripDetailTabKey;
  }> = [
    {
      id: "docs",
      label: "Documentação dos Viajantes",
      detail:
        aggregate.passengers.length > 0
          ? `${aggregate.passengers.length} passageiro(s) registrados`
          : "Pendente cadastro de passageiros",
      done: Boolean(trip.client_document) || aggregate.passengers.some((p) => Boolean(p.document)),
      targetTab: "passengers",
    },
    {
      id: "contract",
      label: "Contrato de Intermediação",
      detail:
        aggregate.contract?.status === "signed" || aggregate.contract?.status === "completed"
          ? "Assinado eletronicamente"
          : aggregate.contract
            ? "Aguardando assinatura do cliente"
            : "Ainda não emitido",
      done: Boolean(
        (trip as any).contract_token ||
          aggregate.contract?.status === "signed" ||
          aggregate.contract?.status === "completed",
      ),
      targetTab: "contract",
    },
    {
      id: "vouchers",
      label: "Vouchers & Carteira Digital",
      detail: mainVoucher ? "Disponível no App do Viajante" : "Nenhum voucher emitido",
      done: Boolean(mainVoucher),
      targetTab: "vouchers",
    },
    {
      id: "locators",
      label: "Localizadores PNR & Reservas",
      detail:
        aggregate.confirmationItems.length > 0
          ? `${aggregate.confirmationItems.length} confirmação(ões) ativa(s)`
          : "Sem localizadores registrados",
      done: aggregate.confirmationItems.length > 0,
      targetTab: "locators",
    },
  ];

  const completedReadiness = readinessItems.filter((item) => item.done).length;

  const copyValue = (value: string, label: string) => {
    navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* ── COLUNA PRINCIPAL (8 cols): Itinerário da viagem ── */}
      <div className="xl:col-span-8 space-y-6 min-w-0">
        {/* 1. VOOS E MALHA AÉREA */}
        {flights.length > 0 && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plane className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">Voos e Malha Aérea</h2>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {flights.length} {flights.length === 1 ? "trecho" : "trechos"}
              </span>
            </div>

            <div className="divide-y divide-border/50">
              {flights.map((f: any, idx: number) => {
                const rawPnr =
                  sanitizePlaceholderCode(f.airline_locator) ||
                  sanitizePlaceholderCode(f.locator) ||
                  sanitizePlaceholderCode(f.locator_code) ||
                  sanitizePlaceholderCode(f.gds_locator);
                const flightDate = formatIsoDatePtBr(f.departure_date || f.date, "");
                const baggageText = f.baggage || f.baggage_included || null;

                return (
                  <div
                    key={idx}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/20 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground tracking-tight">
                          {f.origin_iata || f.origin || "Origem"} →{" "}
                          {f.destination_iata || f.destination || "Destino"}
                        </span>
                        {f.direction && (
                          <Badge variant="secondary" className="text-xs font-medium capitalize">
                            {f.direction}
                          </Badge>
                        )}
                        {(f.class || f.cabin_class) && (
                          <span className="text-xs text-muted-foreground">
                            {f.class || f.cabin_class}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/90">
                          {f.airline_name || f.airline || "Companhia Aérea"}
                        </span>
                        {f.flight_number && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">Voo {f.flight_number}</span>
                          </>
                        )}
                        {flightDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{flightDate}</span>
                          </>
                        )}
                        {(f.total_duration || f.duration) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{f.total_duration || f.duration}</span>
                          </>
                        )}
                        {typeof f.stops_count === "number" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {f.stops_count === 0
                                ? "Direto"
                                : `${f.stops_count} conexão(ões)`}
                            </span>
                          </>
                        )}
                      </div>

                      {baggageText && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                          <Luggage className="size-3.5 text-primary shrink-0" />
                          <span>{baggageText}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      {(f.departure_time || f.arrival_time) && (
                        <div className="text-right font-mono tabular-nums">
                          <span className="text-sm font-semibold text-foreground block">
                            {f.departure_time || "--:--"} – {f.arrival_time || "--:--"}
                          </span>
                        </div>
                      )}

                      {rawPnr && (
                        <button
                          type="button"
                          onClick={() => copyValue(rawPnr, `PNR ${rawPnr}`)}
                          title="Copiar localizador PNR"
                          className="h-11 min-h-11 px-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors flex flex-col items-start justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="text-2xs uppercase tracking-wider text-muted-foreground leading-none">
                            PNR
                          </span>
                          <span className="font-mono text-xs font-bold text-foreground mt-1">
                            {rawPnr}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. HOSPEDAGENS E RESORTS */}
        {hotels.length > 0 && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">Hospedagens e Resorts</h2>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {hotels.length} {hotels.length === 1 ? "hospedagem" : "hospedagens"}
              </span>
            </div>

            <div className="divide-y divide-border/50">
              {hotels.map((h: any, idx: number) => {
                const locator = sanitizePlaceholderCode(h.confirmation || h.confirmation_id);
                const checkin = formatIsoDatePtBr(h.checkin_date || h.checkin, "—");
                const checkout = formatIsoDatePtBr(h.checkout_date || h.checkout, "—");
                const mealPlan = h.meal_plan || h.board_basis || "Não informado";
                const roomType = h.room_type || h.room_category || "Não informado";

                return (
                  <div key={idx} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm font-semibold text-foreground break-words">
                          {h.hotel_name || h.name}
                        </h3>
                        {(h.city || h.address) && (
                          <p className="text-xs text-muted-foreground">
                            {[h.city, h.address].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>

                      {locator && (
                        <button
                          type="button"
                          onClick={() => copyValue(locator, `Localizador ${locator}`)}
                          className="h-11 min-h-11 px-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors flex items-center gap-2 text-xs font-mono font-semibold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>Loc: {locator}</span>
                          <Copy className="size-3.5 text-muted-foreground" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1 text-xs">
                      <div className="space-y-1">
                        <span className="text-muted-foreground block">Check-in</span>
                        <span className="font-semibold text-foreground tabular-nums block">
                          {checkin}
                          {h.checkin_time ? ` · ${h.checkin_time}` : ""}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-muted-foreground block">Check-out</span>
                        <span className="font-semibold text-foreground tabular-nums block">
                          {checkout}
                          {h.checkout_time ? ` · ${h.checkout_time}` : ""}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-muted-foreground block">Regime</span>
                        <span className="font-semibold text-foreground break-words block">
                          {mealPlan}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-muted-foreground block">Acomodação</span>
                        <span className="font-semibold text-foreground break-words block">
                          {roomType}
                        </span>
                      </div>
                    </div>

                    {(h.phone || rooms.length > 0) && (
                      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border/50 text-xs text-muted-foreground">
                        {h.phone && (
                          <span className="inline-flex items-center gap-2 font-mono">
                            <Phone className="size-3.5 text-primary" />
                            {h.phone}
                          </span>
                        )}
                        {rooms.length > 0 && (
                          <span>
                            Distribuição:{" "}
                            <strong className="text-foreground">
                              {rooms
                                .map(
                                  (r: any, rIdx: number) =>
                                    `Qto ${r.roomNumber || rIdx + 1}: ${r.adults || 0} ADT${r.children ? ` + ${r.children} CHD` : ""}`,
                                )
                                .join(" · ")}
                            </strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. TRASLADOS, PASSEIOS E SEGURO VIAGEM (Resumo Integrado) */}
        {(transfers.length > 0 || tours.length > 0 || hasInsurance) && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">
                  Traslados, Passeios e Seguro
                </h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("services")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Ver detalhes</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <div className="divide-y divide-border/50">
              {transfers.map((tr: any, idx: number) => {
                const route =
                  tr.route ||
                  [
                    tr.origin || tr.pickup || tr.pickup_location,
                    tr.destination || tr.dropoff || tr.dropoff_location,
                  ]
                    .filter(Boolean)
                    .join(" → ");
                return (
                  <div key={`tr-${idx}`} className="px-5 py-4 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <Car className="size-4 text-primary mt-1 shrink-0" />
                      <div className="space-y-1 min-w-0">
                        <span className="text-sm font-semibold text-foreground block">
                          {tr.title || tr.name || tr.description || `Transfer #${idx + 1}`}
                        </span>
                        {route && <p className="text-xs text-muted-foreground">{route}</p>}
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {[
                            tr.date || tr.service_date
                              ? formatIsoDatePtBr(tr.date || tr.service_date)
                              : null,
                            tr.pickup_time || tr.time ? `Saída ${tr.pickup_time || tr.time}` : null,
                            tr.supplier ? `Receptivo: ${tr.supplier}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                    {(tr.type || tr.vehicle_type || tr.vehicle) && (
                      <Badge variant="secondary" className="text-xs shrink-0">
                        {tr.type || tr.vehicle_type || tr.vehicle}
                      </Badge>
                    )}
                  </div>
                );
              })}

              {tours.map((tour: any, idx: number) => (
                <div key={`tour-${idx}`} className="px-5 py-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <Ticket className="size-4 text-primary mt-1 shrink-0" />
                    <div className="space-y-1 min-w-0">
                      <span className="text-sm font-semibold text-foreground block">
                        {tour.title || tour.name || `Passeio #${idx + 1}`}
                      </span>
                      {(tour.description || tour.notes) && (
                        <p className="text-xs text-muted-foreground">
                          {tour.description || tour.notes}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {[
                          tour.tour_date || tour.date
                            ? formatIsoDatePtBr(tour.tour_date || tour.date)
                            : null,
                          tour.duration,
                          tour.location || tour.meeting_point,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                </div>
              ))}

              {hasInsurance && insurance && (
                <div className="px-5 py-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <Shield className="size-4 text-primary mt-1 shrink-0" />
                    <div className="space-y-1 min-w-0">
                      <span className="text-sm font-semibold text-foreground block">
                        Seguro Viagem{insurance.provider ? ` · ${insurance.provider}` : ""}
                      </span>
                      {insurance.coverage_details && (
                        <p className="text-xs text-muted-foreground">{insurance.coverage_details}</p>
                      )}
                      {(insurance.policy_number || insurance.emergency_phone) && (
                        <p className="text-xs text-muted-foreground font-mono">
                          {[
                            insurance.policy_number ? `Apólice ${insurance.policy_number}` : null,
                            insurance.emergency_phone ? `Plantão ${insurance.emergency_phone}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 4. ROTEIRO DIA A DIA */}
        {itinerary.length > 0 && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Roteiro Dia a Dia</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {itinerary.length} {itinerary.length === 1 ? "dia" : "dias"}
              </span>
            </div>

            <div className="divide-y divide-border/50">
              {itinerary.map((day: any, dIdx: number) => (
                <div key={dIdx} className="p-5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      Dia {day.day_number || day.day || dIdx + 1}: {day.title || "Programação"}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      {day.date && (
                        <span className="font-mono tabular-nums">
                          {formatIsoDatePtBr(day.date)}
                        </span>
                      )}
                      {(day.city || day.location || day.overnight_city) && (
                        <Badge variant="secondary" className="text-xs font-normal">
                          {day.city || day.location || day.overnight_city}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {day.description && (
                    <p className="text-muted-foreground leading-relaxed">{day.description}</p>
                  )}
                  {day.hotel_name && (
                    <p className="text-muted-foreground">
                      Hospedagem: <strong className="text-foreground">{day.hotel_name}</strong>
                    </p>
                  )}
                  {Array.isArray(day.meals || day.included_meals) &&
                    (day.meals || day.included_meals).length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {(day.meals || day.included_meals).map((meal: string, mIdx: number) => (
                          <Badge key={mIdx} variant="outline" className="text-xs font-normal">
                            {meal}
                          </Badge>
                        ))}
                      </div>
                    )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 5. INCLUSÕES, EXCLUSÕES E ORIENTAÇÕES */}
        {(trip.includes?.length > 0 || trip.excludes?.length > 0 || trip.notes) && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60">
              <h2 className="text-sm font-semibold text-foreground">
                Inclusões e Orientações ao Viajante
              </h2>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(trip.includes?.length > 0 || trip.excludes?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {trip.includes?.length > 0 && (
                    <div className="space-y-2">
                      <span className="font-semibold text-foreground block">Incluso no Pacote</span>
                      <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                        {trip.includes.map((inc: string, i: number) => (
                          <li key={i}>{inc}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {trip.excludes?.length > 0 && (
                    <div className="space-y-2">
                      <span className="font-semibold text-foreground block">Não Incluso</span>
                      <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                        {trip.excludes.map((exc: string, i: number) => (
                          <li key={i}>{exc}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {trip.notes && (
                <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                  {trip.notes}
                </p>
              )}
            </div>
          </section>
        )}

        {/* 6. EDIÇÃO PÓS-VENDA */}
        <TripOperationalStructureEditor aggregate={aggregate} onSaved={onStructureSaved} />
      </div>

      {/* ── COLUNA LATERAL OPERACIONAL (4 cols): Prontidão, Financeiro, Operadora, Regras ── */}
      <aside className="xl:col-span-4 space-y-6 min-w-0">
        {/* A. PRONTIDÃO OPERACIONAL (status derivado dos dados + navegação) */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">Prontidão da Viagem</h2>
            </div>
            <span className="text-xs font-semibold text-muted-foreground tabular-nums">
              {completedReadiness}/{readinessItems.length}
            </span>
          </div>

          <div className="divide-y divide-border/50">
            {readinessItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab(item.targetTab)}
                className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-muted/25 transition-colors cursor-pointer min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="size-4 text-primary mt-1 shrink-0" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground/50 mt-1 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-foreground block">
                      {item.label}
                    </span>
                    <span className="text-xs text-muted-foreground block">{item.detail}</span>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* B. RESUMO FINANCEIRO E PAGAMENTO */}
        {(trip.financial_details || trip.payment_method) && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <DollarSign className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">Pagamento e Boletos</h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("financial")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Financeiro</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Forma de Pagamento</span>
                <span className="font-semibold text-foreground">
                  {trip.payment_method || trip.financial_details?.payment_method || "A definir"}
                </span>
              </div>
              {(trip.installments_count || trip.financial_details?.installments_count) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Parcelamento</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {trip.installments_count || trip.financial_details?.installments_count}x
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Total Contratado</span>
                <span className="font-semibold text-primary tabular-nums">
                  {formatMoney(trip.total_cents)}
                </span>
              </div>

              {boletosList.length > 0 && (
                <div className="pt-3 border-t border-border/60 space-y-2">
                  <span className="font-semibold text-foreground flex items-center gap-2">
                    <Barcode className="size-3.5 text-primary" />
                    Boletos ({boletosList.length})
                  </span>
                  <div className="divide-y divide-border/50">
                    {boletosList.slice(0, 3).map((inst: any, idx: number) => {
                      const barcodeValue = inst.digitable_line || inst.barcode || "";
                      const instNum = inst.installment_number || inst.number || idx + 1;
                      return (
                        <div
                          key={inst.id || idx}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-foreground tabular-nums block">
                              Parcela {instNum} ·{" "}
                              {inst.amount_cents ? formatMoney(inst.amount_cents) : "—"}
                            </span>
                            {inst.due_date && (
                              <span className="text-muted-foreground tabular-nums block">
                                Venc. {formatIsoDatePtBr(inst.due_date)}
                              </span>
                            )}
                          </div>
                          {barcodeValue && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => copyValue(barcodeValue, "Código do boleto")}
                              aria-label={`Copiar código da parcela ${instNum}`}
                              className="size-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Copy className="size-4" />
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* RECIBO ESTRUTURADO DA OPERADORA (somente quando há recibo) */}
        <TripPaymentReceiptCard
          financialDetails={trip.financial_details}
          operatorName={trip.operator_name}
          totalTripCents={trip.total_cents || 0}
        />

        {/* C. OPERADORA E PLANTÃO 24H */}
        {(trip.operator_name || trip.operator_contacts || emergencyContacts.length > 0) && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building className="size-4 text-primary shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">Operadora e Plantão</h2>
              </div>
              {trip.operator_name && (
                <span className="text-xs font-medium text-primary">{trip.operator_name}</span>
              )}
            </div>

            <div className="divide-y divide-border/50 text-xs">
              {trip.operator_contacts?.emergency_phone && (
                <div className="px-5 py-3 flex items-center justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <span className="text-muted-foreground flex items-center gap-2">
                      <Phone className="size-3.5 text-warning-strong" /> Plantão 24h
                    </span>
                    <span className="font-mono font-semibold text-foreground block">
                      {trip.operator_contacts.emergency_phone}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      copyValue(trip.operator_contacts!.emergency_phone!, "Telefone de plantão")
                    }
                    aria-label="Copiar telefone de plantão"
                    className="size-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              )}

              {trip.operator_contacts?.commercial_phone && (
                <div className="px-5 py-3 flex items-center justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <span className="text-muted-foreground flex items-center gap-2">
                      <Phone className="size-3.5 text-primary" /> Suporte Comercial
                    </span>
                    <span className="font-mono font-semibold text-foreground block">
                      {trip.operator_contacts.commercial_phone}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      copyValue(trip.operator_contacts!.commercial_phone!, "Suporte comercial")
                    }
                    aria-label="Copiar telefone comercial"
                    className="size-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              )}

              {trip.operator_contacts?.support_email && (
                <div className="px-5 py-3 flex items-center justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <span className="text-muted-foreground flex items-center gap-2">
                      <Mail className="size-3.5 text-muted-foreground" /> Desk Operacional
                    </span>
                    <span className="font-mono text-foreground break-all block">
                      {trip.operator_contacts.support_email}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      copyValue(trip.operator_contacts!.support_email!, "E-mail operacional")
                    }
                    aria-label="Copiar e-mail operacional"
                    className="size-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              )}

              {emergencyContacts.map((ec: any, idx: number) =>
                ec?.phone ? (
                  <div key={idx} className="px-5 py-3 flex items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <span className="text-muted-foreground block">
                        {ec.role || ec.name || "Contato de Emergência"}
                      </span>
                      <span className="font-mono font-semibold text-foreground block">
                        {ec.phone}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => copyValue(ec.phone, "Contato de emergência")}
                      aria-label="Copiar contato de emergência"
                      className="size-11 min-h-11 min-w-11 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                ) : null,
              )}
            </div>
          </section>
        )}

        {/* D. REGRAS TARIFÁRIAS E CANCELAMENTO (Resumo) */}
        {trip.tariff_rules && Object.keys(trip.tariff_rules).length > 0 && (
          <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
            <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-warning-strong shrink-0" />
                <h2 className="text-sm font-semibold text-foreground">Regras e Bagagem</h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab("policies")}
                className="h-11 min-h-11 px-3 text-xs font-semibold text-primary gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Políticas</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(trip.tariff_rules.cancellation_deadline || trip.tariff_rules.cancel_deadline) && (
                <div className="space-y-1">
                  <span className="font-semibold text-warning-strong block">
                    Prazo Limite de Cancelamento
                  </span>
                  <span className="text-foreground tabular-nums block">
                    {formatIsoDatePtBr(
                      trip.tariff_rules.cancellation_deadline || trip.tariff_rules.cancel_deadline,
                    )}
                  </span>
                </div>
              )}

              {(trip.tariff_rules.baggage_rules ||
                trip.tariff_rules.baggage_allowance_summary) && (
                <div className="space-y-1">
                  <span className="font-semibold text-foreground flex items-center gap-2">
                    <Luggage className="size-3.5 text-primary" /> Franquia de Bagagem
                  </span>
                  <p className="text-muted-foreground leading-relaxed">
                    {trip.tariff_rules.baggage_rules ||
                      trip.tariff_rules.baggage_allowance_summary}
                  </p>
                </div>
              )}

              {(trip.tariff_rules.cancellation_penalty ||
                trip.tariff_rules.cancel_penalty_text) && (
                <div className="space-y-1">
                  <span className="font-semibold text-foreground block">Penalidades</span>
                  <p className="text-muted-foreground leading-relaxed">
                    {trip.tariff_rules.cancellation_penalty ||
                      trip.tariff_rules.cancel_penalty_text}
                  </p>
                </div>
              )}

              <PenaltyMiniTimer
                tiers={trip.tariff_rules?.penalty_tiers}
                agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
                totalPackageCents={trip.total_cents || 0}
              />
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}
