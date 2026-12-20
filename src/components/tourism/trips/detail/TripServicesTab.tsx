import {
  Car,
  Compass,
  FileText,
  Luggage,
  MapPin,
  Phone,
  Shield,
  Ticket,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";
import type { TripAggregateDTO } from "@/services/travel-lifecycle.functions";

interface TripServicesTabProps {
  trip: TripAggregateDTO["trip"];
  onOpenImportOcr: () => void;
}

export function TripServicesTab({ trip, onOpenImportOcr }: TripServicesTabProps) {
  const transfers = Array.isArray(trip.transfers) ? trip.transfers : [];
  const tours = Array.isArray(trip.tours) ? trip.tours : [];
  const insurance =
    trip.insurance && typeof trip.insurance === "object"
      ? (trip.insurance as Record<string, any>)
      : null;
  const hasInsurance = Boolean(
    insurance && (insurance.provider || insurance.policy_number || insurance.coverage_details),
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* 1. TRASLADOS E TRANSFERS */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Car className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">Traslados e Transfers</h2>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {transfers.length} {transfers.length === 1 ? "item" : "itens"}
            </span>
          </div>

          {transfers.length > 0 ? (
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
                const conf = sanitizePlaceholderCode(tr.confirmation);
                const dateLabel = formatIsoDatePtBr(tr.service_date || tr.date, "");
                const baggageText = tr.baggage_rules || tr.luggage_notes || null;
                const obsText = tr.observations || tr.notes || null;
                const includedList = Array.isArray(tr.included) ? tr.included : [];
                const notIncludedList = Array.isArray(tr.not_included)
                  ? tr.not_included
                  : tr.exclusions
                    ? [tr.exclusions]
                    : [];

                return (
                  <div key={idx} className="p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground break-words">
                        {tr.title || tr.name || tr.description || tr.vehicle || `Transfer #${idx + 1}`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {(tr.type || tr.vehicle_type || tr.vehicle) && (
                          <Badge variant="secondary" className="text-xs font-normal">
                            {[tr.type, tr.vehicle_type || tr.vehicle].filter(Boolean).join(" · ")}
                          </Badge>
                        )}
                        {conf && (
                          <Badge variant="outline" className="font-mono text-xs">
                            Conf: {conf}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {route && (
                      <p className="text-foreground/90 font-medium flex items-center gap-2">
                        <MapPin className="size-3.5 text-primary shrink-0" />
                        <span>{route}</span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                      {dateLabel && <span>Data: {dateLabel}</span>}
                      {(tr.pickup_time || tr.time) && (
                        <span>Saída: {tr.pickup_time || tr.time}</span>
                      )}
                      {tr.dropoff_time && <span>Chegada: {tr.dropoff_time}</span>}
                      {tr.duration && <span>Duração: {tr.duration}</span>}
                      {tr.supplier && <span>Receptivo: {tr.supplier}</span>}
                      {tr.driver_language && <span>Idioma: {tr.driver_language}</span>}
                    </div>

                    {tr.meeting_point && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Ponto de encontro:</strong>{" "}
                        {tr.meeting_point}
                      </p>
                    )}

                    {tr.emergency_phone && (
                      <p className="text-muted-foreground flex items-center gap-2 font-mono">
                        <Phone className="size-3.5 text-primary shrink-0" />
                        <span>Plantão receptivo: {tr.emergency_phone}</span>
                      </p>
                    )}

                    {baggageText && (
                      <p className="text-muted-foreground flex items-start gap-2">
                        <Luggage className="size-3.5 text-primary shrink-0 mt-1" />
                        <span>{baggageText}</span>
                      </p>
                    )}

                    {includedList.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Incluso:</strong>{" "}
                        {includedList.join(", ")}
                      </p>
                    )}

                    {notIncludedList.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Não incluso:</strong>{" "}
                        {notIncludedList.join(", ")}
                      </p>
                    )}

                    {obsText && (
                      <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                        {obsText}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center space-y-3">
              <Car className="size-7 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Nenhum transfer vinculado
                </p>
                <p className="text-xs text-muted-foreground">
                  Importe o voucher da operadora via OCR ou adicione na edição pós-venda.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={onOpenImportOcr}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FileText className="size-4 text-primary" />
                <span>Importar Voucher (OCR)</span>
              </Button>
            </div>
          )}
        </section>

        {/* 2. PASSEIOS, INGRESSOS E TOURS LOCAIS */}
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ticket className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">Ingressos e Tours Locais</h2>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {tours.length} {tours.length === 1 ? "item" : "itens"}
            </span>
          </div>

          {tours.length > 0 ? (
            <div className="divide-y divide-border/50">
              {tours.map((tour: any, idx: number) => {
                const dateLabel = formatIsoDatePtBr(tour.tour_date || tour.date, "");
                const includedIsArray = Array.isArray(tour.included) && tour.included.length > 0;
                const includedBadge =
                  typeof tour.included === "boolean"
                    ? tour.included
                      ? "Incluso"
                      : "Opcional"
                    : null;
                const notIncludedList = Array.isArray(tour.not_included) ? tour.not_included : [];
                const whatToBringList = Array.isArray(tour.what_to_bring) ? tour.what_to_bring : [];
                const optionsList = Array.isArray(tour.options) ? tour.options : [];
                const obsText = tour.observations || tour.notes || null;

                return (
                  <div key={idx} className="p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground break-words">
                        {tour.title || tour.name || `Passeio #${idx + 1}`}
                      </span>
                      {includedBadge && (
                        <Badge variant="secondary" className="text-xs font-normal">
                          {includedBadge}
                        </Badge>
                      )}
                    </div>

                    {tour.description && (
                      <p className="text-muted-foreground leading-relaxed">{tour.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                      {dateLabel && <span>Data: {dateLabel}</span>}
                      {tour.duration && <span>Duração: {tour.duration}</span>}
                      {tour.availability && <span>Disponibilidade: {tour.availability}</span>}
                      {(tour.location || tour.meeting_point) && (
                        <span>Local: {tour.location || tour.meeting_point}</span>
                      )}
                      {tour.confirmation && (
                        <span className="font-mono">Conf: {tour.confirmation}</span>
                      )}
                    </div>

                    {optionsList.length > 0 && (
                      <div className="space-y-1">
                        <span className="font-semibold text-foreground block">
                          Opções do Combo:
                        </span>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {optionsList.map((opt: string, oIdx: number) => (
                            <li key={oIdx}>{opt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {includedIsArray && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Incluso:</strong>{" "}
                        {tour.included.join(", ")}
                      </p>
                    )}

                    {notIncludedList.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Não incluso:</strong>{" "}
                        {notIncludedList.join(", ")}
                      </p>
                    )}

                    {whatToBringList.length > 0 && (
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">O que levar:</strong>{" "}
                        {whatToBringList.join(", ")}
                      </p>
                    )}

                    {obsText && (
                      <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                        {obsText}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center space-y-3">
              <Compass className="size-7 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Nenhum passeio ou ingresso registrado
                </p>
                <p className="text-xs text-muted-foreground">
                  Passeios e combos do voucher aparecem aqui.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={onOpenImportOcr}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FileText className="size-4 text-primary" />
                <span>Importar Voucher (OCR)</span>
              </Button>
            </div>
          )}
        </section>
      </div>

      {/* 3. SEGURO VIAGEM (quando presente) */}
      {hasInsurance && insurance && (
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex items-center gap-2">
            <Shield className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold text-foreground">Seguro Viagem e Assistência</h2>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <span className="text-muted-foreground block">Seguradora / Plano</span>
              <span className="text-sm font-semibold text-foreground block">
                {insurance.provider || "Contratado"}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-muted-foreground block">Número da Apólice</span>
              <span className="font-mono text-sm font-semibold text-foreground block">
                {insurance.policy_number || "A emitir"}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-muted-foreground block">Emergência 24h</span>
              <span className="font-mono text-sm font-semibold text-foreground block">
                {insurance.emergency_phone || "Consultar apólice"}
              </span>
            </div>
            {insurance.coverage_details && (
              <div className="sm:col-span-3 space-y-1 pt-2 border-t border-border/50">
                <span className="text-muted-foreground block">Cobertura</span>
                <p className="text-foreground leading-relaxed">{insurance.coverage_details}</p>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
