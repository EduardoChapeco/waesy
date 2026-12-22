import * as React from "react";
import { ExternalLink, FileCheck2, Globe, Plane, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatBrDate } from "@/lib/datetime";
import {
  buildUnifiedTripIntelligence,
  type DestinationRegulatoryRequirement,
  type PaymentTiming,
  type RegulatoryOverrideMap,
  type UnifiedTripRequirement,
} from "@/lib/travel/destination-regulatory-intelligence";
import { buildUnifiedDomainIntelligence } from "@/lib/compliance/domain-intelligence-engine";
import { Button } from "@/components/ui/button";

export interface ProposalRegulatoryNoticesSectionProps {
  nicheId?: string | null;
  destination: string | null | undefined;
  flights?: Array<Record<string, any>> | null;
  stayDays?: number;
  paxCount?: number;
  departureDate?: string | null;
  hasLodging?: boolean;
  overrides?: RegulatoryOverrideMap | null;
  customNote?: string | null;
  onToggleCourtesy?: (reqId: string) => void;
  surfaceCardStyle?: React.CSSProperties;
  surfaceCardClassName?: string;
  printMode?: boolean;
}

const TIMING_LABELS: Record<PaymentTiming, string> = {
  prior_online: "Online antes do embarque",
  agency_voucher: "Incluso no voucher da agência",
  on_arrival: "Pago na chegada ao destino",
  airport_departure: "Pago no aeroporto / conexão",
  hotel_checkin: "Pago no check-in do hotel",
  airline_checkin: "Conferido no check-in aéreo",
};

function RequirementIcon({ req }: { req: DestinationRegulatoryRequirement }) {
  if (req.sourceContext === "layover" || req.category === "airport_tax") {
    return <Plane className="size-4 text-primary shrink-0" />;
  }
  if (req.category === "visa_and_passport" || req.category === "voucher_mandatory") {
    return <FileCheck2 className="size-4 text-primary shrink-0" />;
  }
  if (req.category === "health_and_insurance" || req.category === "health_vaccine") {
    return <ShieldCheck className="size-4 text-primary shrink-0" />;
  }
  return <Globe className="size-4 text-primary shrink-0" />;
}

export function ProposalRegulatoryNoticesSection({
  nicheId = "tourism",
  destination,
  flights,
  stayDays = 7,
  paxCount = 2,
  departureDate,
  hasLodging = true,
  overrides,
  customNote,
  onToggleCourtesy,
  surfaceCardStyle,
  surfaceCardClassName,
  printMode = false,
}: ProposalRegulatoryNoticesSectionProps) {
  const effectiveNiche = (nicheId || "tourism").trim().toLowerCase();
  const unified = React.useMemo(
    () =>
      buildUnifiedTripIntelligence({
        destination,
        flights,
        stayDays,
        paxCount,
        departureDate,
        overrides,
        customNote,
      }),
    [destination, flights, stayDays, paxCount, departureDate, overrides, customNote],
  );

  const nonTourismIntel = React.useMemo(() => {
    if (effectiveNiche === "tourism") return null;
    return buildUnifiedDomainIntelligence({
      nicheId: effectiveNiche,
      destination,
      referenceDate: departureDate,
      paxCount,
      overrides,
      customNote,
    });
  }, [effectiveNiche, destination, departureDate, paxCount, overrides, customNote]);

  if (effectiveNiche !== "tourism" && nonTourismIntel && nonTourismIntel.obligations.length > 0) {
    return (
      <section
        aria-label={nonTourismIntel.sectionTitle}
        style={printMode ? undefined : surfaceCardStyle}
        className={cn(
          printMode
            ? "pt-5 border-t border-border space-y-3"
            : cn(surfaceCardClassName || "rounded-xl border border-border bg-card", "p-5 space-y-4"),
        )}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary shrink-0" />
              <span>{nonTourismIntel.sectionTitle}</span>
            </h2>
            <Badge variant="outline" className="text-xs font-medium">
              Orientações Oficiais
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {nonTourismIntel.sectionSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
          {nonTourismIntel.obligations.map((ob) => (
            <div key={ob.id} className="pt-3 border-t border-border/60 space-y-2 flex flex-col justify-between min-w-0 break-inside-avoid">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-foreground break-words">{ob.title}</h3>
                  {ob.regulatoryBody && (
                    <Badge variant="outline" className="text-2xs font-medium shrink-0 whitespace-nowrap">
                      {ob.regulatoryBody}
                    </Badge>
                  )}
                  {ob.courtesyByAgency && (
                    <Badge variant="secondary" className="text-2xs font-medium shrink-0 whitespace-nowrap">
                      Cortesia
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed break-words">{ob.summary}</p>
              </div>
              <div className="pt-1 text-xs font-semibold text-foreground break-words">
                {ob.estimateText}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  const visibleRequirements = hasLodging
    ? unified.requirements
    : unified.requirements.filter((req) => req.paymentTiming !== "hotel_checkin");

  if (!unified.report.matchedDestination || visibleRequirements.length === 0) {
    return null;
  }

  const isLocalFeeCategory = (cat: DestinationRegulatoryRequirement["category"]) =>
    cat === "environmental_tax" ||
    cat === "beach_and_marine_tax" ||
    cat === "airport_tax" ||
    cat === "resort_fee" ||
    cat === "park_admission";

  const documentRequirements = visibleRequirements.filter((req) => !isLocalFeeCategory(req.category));
  const localFeeRequirements = visibleRequirements.filter((req) => isLocalFeeCategory(req.category));

  const renderRequirementCard = (
    req: UnifiedTripRequirement,
    spanFullOnOdd: boolean,
  ) => (
    <div
      key={req.id}
      className={cn(
        "pt-3 border-t border-border/60 space-y-2 flex flex-col justify-between min-w-0 break-inside-avoid",
        spanFullOnOdd && "md:col-span-2",
      )}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <div className="mt-1">
              <RequirementIcon req={req} />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-xs sm:text-sm font-bold text-foreground leading-snug break-words">
                {req.title}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {req.airportIata && (
                  <Badge variant="outline" className="text-2xs font-medium">
                    Escala {req.airportIata}
                  </Badge>
                )}
                {req.courtesyByAgency ? (
                  <Badge variant="secondary" className="text-2xs font-medium">
                    Cortesia da Agência
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-2xs font-medium">
                    {TIMING_LABELS[req.paymentTiming] || "Informativo"}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed break-words">
          {req.summary}
        </p>
      </div>

      <div className="pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1 text-xs">
          <p className="font-semibold text-foreground">{req.approximateEstimateText}</p>
          {req.suggestedDeadlineDate && (
            <p className="text-muted-foreground">
              Prazo sugerido: {formatBrDate(req.suggestedDeadlineDate)}
            </p>
          )}
        </div>

        {onToggleCourtesy ? (
          <Button
            type="button"
            variant={req.courtesyByAgency ? "secondary" : "outline"}
            onClick={() => onToggleCourtesy(req.id)}
            className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {req.courtesyByAgency ? "Cortesia Ativa" : "Marcar Cortesia"}
          </Button>
        ) : (
          !printMode &&
          req.externalUrl && (
            <a
              href={req.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3 min-h-11 rounded-lg text-xs font-semibold text-primary hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Portal Oficial</span>
              <ExternalLink className="size-3.5" />
            </a>
          )
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {documentRequirements.length > 0 && (
        <section
          aria-label="Documentos e Preparação Obrigatória"
          style={printMode ? undefined : surfaceCardStyle}
          className={cn(
            printMode
              ? "pt-5 border-t border-border space-y-3"
              : cn(surfaceCardClassName || "rounded-xl border border-border bg-card", "p-5 space-y-4"),
          )}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <FileCheck2 className="size-5 text-primary shrink-0" />
                <span>Documentos &amp; Preparação para Embarque</span>
              </h2>
              <Badge variant="outline" className="text-xs font-medium">
                Documentação Obrigatória
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Documentos, vistos, vacinas e procedimentos necessários para o embarque regular dos passageiros.
            </p>
          </div>

          <div
            className={cn(
              "grid grid-cols-1 gap-x-6 gap-y-4",
              documentRequirements.length > 1 && "md:grid-cols-2",
            )}
          >
            {documentRequirements.map((req, idx) =>
              renderRequirementCard(
                req,
                documentRequirements.length > 1 &&
                  documentRequirements.length % 2 === 1 &&
                  idx === documentRequirements.length - 1,
              ),
            )}
          </div>
        </section>
      )}

      {localFeeRequirements.length > 0 && (
        <section
          aria-label="Taxas Locais e Serviços no Destino"
          style={printMode ? undefined : surfaceCardStyle}
          className={cn(
            printMode
              ? "pt-5 border-t border-border space-y-3"
              : cn(surfaceCardClassName || "rounded-xl border border-border bg-card", "p-5 space-y-4"),
          )}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <ShieldCheck className="size-5 text-primary shrink-0" />
                <span>Taxas Locais &amp; Extras no Destino</span>
              </h2>
              <Badge variant="outline" className="text-xs font-medium">
                Não incluso · Pago no destino
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Taxas ambientais, municipais ou de preservação cobradas localmente no destino, sem alterar o valor do pacote.
            </p>
          </div>

          <div
            className={cn(
              "grid grid-cols-1 gap-x-6 gap-y-4",
              localFeeRequirements.length > 1 && "md:grid-cols-2",
            )}
          >
            {localFeeRequirements.map((req, idx) =>
              renderRequirementCard(
                req,
                localFeeRequirements.length > 1 &&
                  localFeeRequirements.length % 2 === 1 &&
                  idx === localFeeRequirements.length - 1,
              ),
            )}
          </div>

          {customNote?.trim() && (
            <div className="pt-3 border-t border-border/60 text-xs text-foreground leading-relaxed whitespace-pre-line break-words">
              <strong className="font-semibold">Orientação do Consultor: </strong>
              {customNote.trim()}
            </div>
          )}
        </section>
      )}

      {localFeeRequirements.length === 0 && customNote?.trim() && (
        <div className="pt-3 border-t border-border/60 text-xs text-foreground leading-relaxed whitespace-pre-line break-words">
          <strong className="font-semibold">Orientação do Consultor: </strong>
          {customNote.trim()}
        </div>
      )}
    </div>
  );
}
