import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Globe,
  Luggage,
  MapPin,
  Plane,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SmartPackingChecklist } from "@/components/tourism/boarding/smart-packing-checklist";
import { PreBoardingPresentationStudio } from "@/components/tourism/boarding/PreBoardingPresentationStudio";
import {
  DepartureDayVisualChecklistBanner,
  TravelerOperationalPreBoardingSection,
} from "@/components/turismo/traveler-reaccommodation-and-curation";
import { TravelerVisasAndBoardingTab } from "@/components/tourism/traveler/portal/TravelerVisasAndBoardingTab";
import type {
  NormalizedPortalFlight,
  TripTravelScope,
} from "@/lib/tourism/traveler-portal-normalization";

interface TravelerBoardingAndPackingTabProps {
  trip: any;
  agencyName: string;
  emergencyPhone24h: string;
  destination: string;
  reservationCode: string;
  travelStartBr: string;
  travelEndBr: string;
  travelScope: TripTravelScope;
  passengers: any[];
  flights: NormalizedPortalFlight[];
  hotelName: string | null;
  hotelAddress: string | null;
  mealPlan: string | null;
  voucherUrl: string | null;
  officialDocuments: any[];
  boardingStage: string | null | undefined;
  boardingChecklist: any[];
  visas: any[];
  procedures: any[];
  uploadingProcId: string | null;
  hideVisas: boolean;
  onToggleChecklistItem: (item: any) => Promise<void>;
  onUploadProcedureFile: (procedureId: string, file: File) => Promise<void>;
}

export function TravelerBoardingAndPackingTab({
  trip,
  agencyName,
  emergencyPhone24h,
  destination,
  reservationCode,
  travelStartBr,
  travelEndBr,
  travelScope,
  passengers,
  flights,
  hotelName,
  hotelAddress,
  mealPlan,
  voucherUrl,
  officialDocuments,
  boardingStage,
  boardingChecklist,
  visas,
  procedures,
  uploadingProcId,
  hideVisas,
  onToggleChecklistItem,
  onUploadProcedureFile,
}: TravelerBoardingAndPackingTabProps) {
  const [showFullGuideStudio, setShowFullGuideStudio] = useState(false);

  const isInternational = travelScope === "international";
  const hasActiveProcedures = procedures.some((p) => p.enabled !== false);
  const hasVisas = Array.isArray(visas) && visas.length > 0;
  const shouldShowVisasSection = !hideVisas && (isInternational || hasVisas || hasActiveProcedures);

  const guidanceItems = isInternational
    ? [
        {
          icon: Clock,
          title: "Chegada ao Aeroporto",
          detail: "Apresente-se com 3 horas de antecedência para despacho e imigração.",
        },
        {
          icon: Globe,
          title: "Passaporte & Vistos",
          detail: "Passaporte válido (mínimo 6 meses após o retorno) e visto/ETA conforme destino.",
        },
        {
          icon: ShieldCheck,
          title: "Seguro & Comprovantes",
          detail: "Mantenha apólice de seguro viagem, vouchers e passagem de volta acessíveis offline.",
        },
        {
          icon: Luggage,
          title: "Bagagem Internacional",
          detail: "Líquidos na mala de mão até 100ml em embalagem transparente; powerbank sempre na cabine.",
        },
      ]
    : [
        {
          icon: Clock,
          title: "Chegada ao Aeroporto",
          detail: "Apresente-se com 2 horas de antecedência para voos nacionais.",
        },
        {
          icon: ShieldCheck,
          title: "Documento Oficial",
          detail: "RG original com foto em bom estado ou CNH válida (física ou digital oficial).",
        },
        {
          icon: Plane,
          title: "Check-in Online",
          detail: "Realize o check-in no app da companhia aérea 48 horas antes do embarque.",
        },
        {
          icon: Luggage,
          title: "Bagagem de Mão",
          detail: "Mantenha documentos, medicamentos, eletrônicos e carregadores portáteis na cabine.",
        },
      ];

  return (
    <div className="space-y-6">
      {/* 1. BANNER DE PRONTIDÃO DO DIA DO EMBARQUE */}
      <DepartureDayVisualChecklistBanner
        departureDate={trip?.travel_start_date}
        voucherUrl={voucherUrl}
        officialDocuments={officialDocuments}
        travelScope={travelScope}
      />

      {/* 2. GUIA ESSENCIAL ADAPTADO: NACIONAL vs INTERNACIONAL */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {isInternational ? <Globe className="size-5" /> : <MapPin className="size-5" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {isInternational ? "Embarque Internacional" : "Embarque Nacional"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Orientações essenciais para sua viagem a {destination}
              </p>
            </div>
          </div>

          <Badge variant="secondary" className="text-xs font-semibold">
            {isInternational ? "Roteiro Internacional" : "Voo / Roteiro Nacional"}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {guidanceItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="p-4 rounded-xl bg-muted/40 space-y-2">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs">
                  <Icon className="size-4 text-primary shrink-0" />
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed break-words">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. STATUS DE EMBARQUE, CHECKLIST DA AGÊNCIA & VISTOS/OCR (ADAPTATIVO) */}
      {(shouldShowVisasSection || boardingChecklist.length > 0 || Boolean(boardingStage)) && (
        <TravelerVisasAndBoardingTab
          boardingStage={boardingStage}
          boardingChecklist={boardingChecklist}
          visas={shouldShowVisasSection ? visas : []}
          procedures={shouldShowVisasSection ? procedures : []}
          uploadingProcId={uploadingProcId}
          onToggleChecklistItem={onToggleChecklistItem}
          onUploadProcedureFile={onUploadProcedureFile}
        />
      )}

      {/* 4. REUNIÕES E PROCEDIMENTOS OPERACIONAIS (QUANDO EXISTIREM) */}
      <TravelerOperationalPreBoardingSection
        tripId={trip.id}
        portalContent={trip.portal_content}
        destination={destination || trip.title || null}
        flights={Array.isArray(trip.flights) ? trip.flights : []}
        departureDate={trip.travel_start_date || null}
        paxCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
        hideProcedures={shouldShowVisasSection && hasActiveProcedures}
      />

      {/* 5. MALA INTELIGENTE ADAPTADA AO TIPO DE VIAGEM */}
      <SmartPackingChecklist
        tripId={trip.id}
        destination={destination}
        travelScope={travelScope}
      />

      {/* 6. APRESENTAÇÃO INTERATIVA DE PRÉ-EMBARQUE (RECOLHIDA POR PADRÃO — PROGRESSIVE DISCLOSURE) */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FileText className="size-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Apresentação Completa de Pré-Embarque (PDF)
              </h3>
              <p className="text-xs text-muted-foreground">
                Visualize os slides preparados pela {agencyName} ou baixe o guia em PDF.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setShowFullGuideStudio((prev) => !prev)}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
          >
            {showFullGuideStudio ? (
              <>
                <ChevronUp className="size-4" />
                <span>Recolher Apresentação</span>
              </>
            ) : (
              <>
                <ChevronDown className="size-4" />
                <span>Abrir Apresentação & PDF</span>
              </>
            )}
          </Button>
        </div>

        {showFullGuideStudio && (
          <div className="pt-2 border-t border-border/60">
            <PreBoardingPresentationStudio
              tripId={trip.id}
              isPassengerPortal={true}
              initialTripInput={{
                presentationType: "pre_boarding_guide",
                agencyName,
                agencyEmergencyPhone: emergencyPhone24h,
                tripTitle: `Guia Oficial de Pré-Embarque — ${destination}`,
                conceptSubtitle: `${destination} · Reserva #${reservationCode}`,
                passengersNames:
                  passengers?.map((p: any) => p.full_name || p.name).filter(Boolean) || [
                    trip.client_name || "Passageiro",
                  ],
                adultsCount: Math.max(1, passengers?.length || 1),
                childrenCount: 0,
                startDate: travelStartBr,
                endDate: travelEndBr,
                originCity: trip.origin_city || flights[0]?.originCode || "",
                destinations: [destination],
                countries: [
                  trip.destination_country || (isInternational ? "Internacional" : "Brasil"),
                ],
                flights: flights.map((f) => ({
                  direction: f.direction === "volta" ? "volta" : "ida",
                  date: f.departureDateBr || (f.direction === "volta" ? travelEndBr : travelStartBr),
                  airline: f.airline,
                  flightNumber: f.flightNumber,
                  originIata: f.originCode,
                  destinationIata: f.destinationCode,
                  departureTime: f.departureTime,
                  arrivalTime: f.arrivalTime,
                  durationText: f.duration || "",
                  sameTicket: true,
                })),
                hotels: hotelName
                  ? [
                      {
                        name: hotelName,
                        city: destination,
                        address: hotelAddress || destination,
                        mealPlan: mealPlan || "Conforme reserva",
                      },
                    ]
                  : [],
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
