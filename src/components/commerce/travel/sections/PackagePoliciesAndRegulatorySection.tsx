import React from "react";
import { FileText, ShieldAlert } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProposalRegulatoryNoticesSection } from "@/components/tourism/shared/ProposalRegulatoryNoticesSection";
import type { TravelPackageData } from "@/types/travel-package";

interface PackagePoliciesAndRegulatorySectionProps {
  value: Partial<TravelPackageData>;
  onChange: (next: Partial<TravelPackageData>) => void;
}

export function PackagePoliciesAndRegulatorySection({
  value,
  onChange,
}: PackagePoliciesAndRegulatorySectionProps) {
  const destinationName = value.destination?.name || "";
  const paxCount = Math.max(1, Number(value.adults_count ?? 2) + Number(value.children_count ?? 0));
  const departureDate =
    value.travel_start_date || value.departure_options?.[0]?.departure_date || null;

  return (
    <div className="space-y-6">
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground pb-2 border-b border-border/50">
          <ShieldAlert className="size-4 text-primary" />
          <span>Observações Especiais & Inteligência Regulatória</span>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-foreground flex items-center gap-2">
            <FileText className="size-3.5 text-primary" />
            <span>Observações Especiais do Pacote (Exibidas na Página e PDF)</span>
          </Label>
          <Textarea
            value={value.special_notes || ""}
            onChange={(e) => onChange({ ...value, special_notes: e.target.value })}
            placeholder="Ex: Horários de check-in às 15h e check-out às 12h. Valores sujeitos a alteração sem aviso prévio até a emissão..."
            className="text-xs bg-background min-h-20 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-foreground">
            Nota Regulatória Personalizada (Vistos, Vacinas ou Taxas Locais)
          </Label>
          <Textarea
            value={value.regulatory_custom_note || ""}
            onChange={(e) => onChange({ ...value, regulatory_custom_note: e.target.value })}
            placeholder="Ex: Taxa de turismo municipal paga diretamente no check-in do hotel..."
            className="text-xs bg-background min-h-16 rounded-lg"
          />
        </div>
      </div>

      {destinationName.trim().length > 0 && (
        <ProposalRegulatoryNoticesSection
          nicheId="tourism"
          destination={destinationName}
          flights={value.flights || []}
          stayDays={Math.max(1, value.itinerary_days?.length || 7)}
          paxCount={paxCount}
          departureDate={departureDate}
          overrides={value.regulatory_overrides || null}
          customNote={value.regulatory_custom_note || null}
        />
      )}
    </div>
  );
}
