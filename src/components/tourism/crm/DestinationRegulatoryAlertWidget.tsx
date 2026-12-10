import * as React from "react";
import { ShieldAlert, Check, Copy, ExternalLink, Info, ListChecks, Plane } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  buildRegulatoryPropagationPayload,
  detectTripRegulatoryRequirements,
  type DestinationRegulatoryRequirement,
  type PropagatedChecklistItem,
} from "@/lib/travel/destination-regulatory-intelligence";

export interface DestinationRegulatoryAlertWidgetProps {
  destination: string | string[] | Array<{ label?: string }> | null | undefined;
  flights?: Array<Record<string, any>> | null;
  departureDate?: string | null;
  stayDays?: number;
  paxCount?: number;
  className?: string;
  onSyncToChecklist?: (items: PropagatedChecklistItem[]) => void;
}

export function DestinationRegulatoryAlertWidget({
  destination,
  flights,
  departureDate,
  stayDays = 7,
  paxCount = 2,
  className,
  onSyncToChecklist,
}: DestinationRegulatoryAlertWidgetProps) {
  const [copied, setCopied] = React.useState(false);

  const report = React.useMemo(() => {
    return detectTripRegulatoryRequirements({
      destination,
      flights,
      stayDays,
      paxCount,
      departureDate,
    });
  }, [destination, flights, stayDays, paxCount, departureDate]);

  if (!report.matchedDestination || report.requirements.length === 0) {
    return null;
  }

  const handleCopyDisclaimer = () => {
    if (!report.disclaimerText) return;
    navigator.clipboard.writeText(report.disclaimerText);
    setCopied(true);
    toast.success("Informações e taxas regulatórias copiadas para a área de transferência!");
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSyncChecklist = () => {
    if (!onSyncToChecklist) return;
    const payload = buildRegulatoryPropagationPayload(report, {
      paxCount,
      stayDays,
      departureDate,
    });
    onSyncToChecklist(payload.checklistItems);
  };

  const timingLabels: Record<string, string> = {
    prior_online: "Pagamento Online Prévio",
    agency_voucher: "Incluso no Voucher da Agência",
    on_arrival: "Pago na Chegada / Entrada",
    airport_departure: "Pago no Aeroporto / Embarque",
    hotel_checkin: "Pago no Check-in do Hotel",
    airline_checkin: "Exigido no Check-in Aéreo",
  };

  const categoryLabels: Record<string, string> = {
    environmental_tax: "Taxa Ambiental",
    beach_and_marine_tax: "Taxa de Praia / Marinha",
    airport_tax: "Taxa de Aeroporto / Porto",
    voucher_mandatory: "e-Ticket / Voucher",
    visa_and_passport: "Visto / Passaporte",
    resort_fee: "Taxa Hoteleira / Resort",
    health_and_insurance: "Seguro Viagem",
    health_vaccine: "Vacina / CIVP",
    park_admission: "Ingresso Parque",
  };

  const formatEstimatedBrl = (cents: number) =>
    (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <div
      className={cn(
        "rounded-xl border border-warning/40 bg-warning/5 p-4 space-y-3 text-xs transition-colors",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-warning/20">
        <div className="flex items-center gap-2">
          {report.hasMandatoryFees ? (
            <ShieldAlert className="size-4 text-warning shrink-0" />
          ) : (
            <Info className="size-4 text-primary shrink-0" />
          )}
          <span className="font-bold text-foreground">
            Taxas & Requisitos Oficiais: {report.matchedDestination}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {report.totalEstimatedFeesCents > 0 && (
            <Badge variant="outline" className="text-2xs font-mono font-bold border-primary/40 text-primary bg-primary/10 tabular-nums">
              Total Est.: {formatEstimatedBrl(report.totalEstimatedFeesCents)} ({paxCount} pax · {stayDays}d)
            </Badge>
          )}
          {report.hasMandatoryFees && (
            <Badge variant="outline" className="text-2xs font-semibold border-warning text-warning bg-warning/10">
              Taxas Obrigatórias
            </Badge>
          )}
          {report.hasPassportOrVisaAlerts && (
            <Badge variant="outline" className="text-2xs font-semibold border-primary text-primary bg-primary/10">
              Visto / Passaporte
            </Badge>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {report.requirements.map((req: DestinationRegulatoryRequirement) => (
          <div
            key={req.id}
            className="p-3 rounded-lg border border-border/40 bg-background/80 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-xs text-foreground">{req.title}</span>
                {req.airportIata && (
                  <Badge variant="outline" className="text-3xs font-medium px-2 py-1 inline-flex items-center gap-1">
                    <Plane className="size-3" />
                    <span>Escala {req.airportIata}</span>
                  </Badge>
                )}
                <Badge variant="outline" className="text-3xs font-medium px-2 py-1">
                  {categoryLabels[req.category] || req.category}
                </Badge>
                {req.severity === "mandatory" ? (
                  <Badge variant="destructive" className="text-3xs uppercase font-bold px-2 py-1">
                    Obrigatório
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-3xs uppercase font-medium px-2 py-1">
                    Informativo
                  </Badge>
                )}
              </div>
              <span className="text-2xs font-mono text-muted-foreground font-semibold">
                {timingLabels[req.paymentTiming] || req.paymentTiming}
              </span>
            </div>

            <p className="text-2xs text-muted-foreground leading-relaxed">{req.detailedNotice}</p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/30">
              <span className="text-2xs font-medium text-foreground">
                Estimativa: <strong className="text-warning">{req.approximateEstimateText}</strong>
              </span>

              {req.externalUrl && (
                <a
                  href={req.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-2xs text-primary hover:underline font-medium min-h-11 py-2"
                >
                  <span>Portal Oficial</span>
                  <ExternalLink className="size-3" />
                </a>
              )}
            </div>

            {req.actionTip && (
              <div className="mt-1 text-3xs text-muted-foreground italic bg-muted/30 p-2 rounded flex items-center gap-2">
                <Info className="size-3 text-primary shrink-0" />
                <span>Dica para o Consultor: {req.actionTip}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={handleCopyDisclaimer}
          className="h-11 min-h-11 px-3 text-xs font-semibold flex items-center gap-2"
        >
          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          <span>{copied ? "Copiado!" : "Copiar Avisos para Proposta / WhatsApp"}</span>
        </Button>

        {onSyncToChecklist && (
          <Button
            type="button"
            variant="secondary"
            onClick={handleSyncChecklist}
            className="h-11 min-h-11 px-3 text-xs font-semibold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ListChecks className="size-3.5 text-primary" />
            <span>Sincronizar no Checklist</span>
          </Button>
        )}
      </div>
    </div>
  );
}
