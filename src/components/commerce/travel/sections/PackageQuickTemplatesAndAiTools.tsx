import React, { useState } from "react";
import { Sparkles, LayoutTemplate, Loader2, MapPin, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRAVEL_PACKAGE_TEMPLATES, type TravelPackageTemplate } from "@/lib/tourism/tourism-templates";
import { CANONICAL_DESTINATIONS, type CanonicalDestination } from "@/lib/tourism/destinations-catalog";
import { generateProposalItineraryAI } from "@/services/travel-proposal.functions";
import type { TravelPackageData } from "@/types/travel-package";

interface PackageQuickTemplatesAndAiToolsProps {
  value: Partial<TravelPackageData>;
  onChange: (next: Partial<TravelPackageData>) => void;
  setValue?: (name: string, val: any, opts?: any) => void;
  onPriceChange?: (cents: number) => void;
}

export function PackageQuickTemplatesAndAiTools({
  value,
  onChange,
  setValue,
  onPriceChange,
}: PackageQuickTemplatesAndAiToolsProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [selectedCanonicalDest, setSelectedCanonicalDest] = useState<string>("");
  const [isGeneratingItinerary, setIsGeneratingItinerary] = useState(false);

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl: TravelPackageTemplate | undefined = TRAVEL_PACKAGE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;

    if (setValue) {
      setValue("title", tpl.title, { shouldDirty: true });
      setValue("short_description", tpl.subtitle, { shouldDirty: true });
      setValue("description", tpl.subtitle, { shouldDirty: true });
    }
    if (onPriceChange && tpl.suggestedPriceCents > 0) {
      onPriceChange(tpl.suggestedPriceCents);
    }

    const mappedItinerary = (tpl.itinerary || []).map((d, idx) => ({
      id: d.id || `tpl-day-${Date.now()}-${idx + 1}`,
      day: Number(d.day_number ?? idx + 1),
      day_number: Number(d.day_number ?? idx + 1),
      title: d.title,
      description: d.description,
      location: d.location,
      included_meals: d.included_meals,
    }));

    const firstHotel = tpl.hotels?.[0];

    onChange({
      ...value,
      adults_count: tpl.defaultAdults,
      children_count: tpl.defaultChildren,
      destination: {
        ...value.destination,
        name: tpl.destinationCity,
        description: tpl.subtitle,
      },
      resort: {
        ...value.resort,
        name: firstHotel?.hotel_name || value.resort?.name || "",
        meal_plan: firstHotel?.board_basis || value.resort?.meal_plan || "Café da Manhã",
        duration_text: `${tpl.durationDays} Dias / ${tpl.durationNights} Noites`,
        guests_text: `${tpl.defaultAdults} Adulto(s)${tpl.defaultChildren > 0 ? ` + ${tpl.defaultChildren} Criança(s)` : ""}`,
      },
      flights: tpl.flights || [],
      hotels: tpl.hotels || [],
      transfers: tpl.transfers || [],
      tours: tpl.tours || [],
      itinerary_days: mappedItinerary,
      inclusions: tpl.includes || [],
      exclusions: tpl.excludes || [],
    });

    toast.success(`Modelo "${tpl.title}" aplicado ao pacote!`);
  };

  const handleApplyCanonicalDestination = (destId: string) => {
    setSelectedCanonicalDest(destId);
    const dest: CanonicalDestination | undefined = CANONICAL_DESTINATIONS.find((d) => d.id === destId);
    if (!dest) return;

    onChange({
      ...value,
      destination: {
        ...value.destination,
        name: dest.city,
        region: dest.stateOrRegion,
        country: dest.country,
        iata_gateway: dest.iataGateway || value.destination?.iata_gateway,
        description: dest.summary || value.destination?.description,
        map_coordinates:
          dest.latitude && dest.longitude
            ? { latitude: dest.latitude, longitude: dest.longitude }
            : value.destination?.map_coordinates,
      },
    });
    toast.success(`Destino "${dest.label}" vinculado com coordenadas e aeroporto IATA!`);
  };

  const handleGenerateAiItinerary = async () => {
    const destName = value.destination?.name?.trim();
    if (!destName) {
      toast.error("Informe o nome do destino antes de gerar o roteiro com IA.");
      return;
    }
    setIsGeneratingItinerary(true);
    try {
      const res = await generateProposalItineraryAI({
        data: {
          destination: destName,
          startDate: value.travel_start_date || value.departure_options?.[0]?.departure_date || null,
          endDate: value.travel_end_date || value.departure_options?.[0]?.return_date || null,
          flights: value.flights || [],
          hotels: value.hotels || [],
          transfers: value.transfers || [],
          tours: value.tours || [],
          useAiEnrichment: true,
        },
      });
      if (res?.days && res.days.length > 0) {
        const mapped = res.days.map((d, idx) => ({
          id: d.id || `ai-day-${Date.now()}-${idx + 1}`,
          day: Number(d.day_number ?? idx + 1),
          day_number: Number(d.day_number ?? idx + 1),
          date: d.date,
          title: d.title,
          description: d.description,
          location: d.location || destName,
          included_meals: d.included_meals || [],
        }));
        onChange({ ...value, itinerary_days: mapped });
        toast.success(`Roteiro de ${mapped.length} dia(s) gerado com sucesso!`);
      } else {
        toast.info("Nenhum dia retornado. Tente preencher datas de ida e volta.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar o roteiro automático.");
    } finally {
      setIsGeneratingItinerary(false);
    }
  };

  return (
    <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
          <LayoutTemplate className="size-4 text-primary" />
          <span>Aceleradores de Criação (Templates, Destinos & IA)</span>
        </div>
        <Badge variant="outline" className="text-xs font-mono">
          {TRAVEL_PACKAGE_TEMPLATES.length} modelos prontos
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <div className="space-y-1">
          <Label className="text-xs font-medium text-foreground">Aplicar Modelo Pronto</Label>
          <Select value={selectedTemplateId} onValueChange={handleApplyTemplate}>
            <SelectTrigger className="h-11 rounded-lg text-xs bg-background focus-visible:ring-2 focus-visible:ring-ring">
              <SelectValue placeholder="Escolha um roteiro base..." />
            </SelectTrigger>
            <SelectContent>
              {TRAVEL_PACKAGE_TEMPLATES.map((tpl) => (
                <SelectItem key={tpl.id} value={tpl.id}>
                  {tpl.title} ({tpl.durationDays}D/{tpl.durationNights}N)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-medium text-foreground flex items-center gap-1">
            <MapPin className="size-3.5 text-primary" />
            <span>Destino Canônico (GPS + IATA)</span>
          </Label>
          <Select value={selectedCanonicalDest} onValueChange={handleApplyCanonicalDestination}>
            <SelectTrigger className="h-11 rounded-lg text-xs bg-background focus-visible:ring-2 focus-visible:ring-ring">
              <SelectValue placeholder="Preencher cidade e coordenadas..." />
            </SelectTrigger>
            <SelectContent>
              {CANONICAL_DESTINATIONS.map((dest) => (
                <SelectItem key={dest.id} value={dest.id}>
                  {dest.label} {dest.iataGateway ? `(${dest.iataGateway})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleGenerateAiItinerary}
          disabled={isGeneratingItinerary}
          className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isGeneratingItinerary ? (
            <>
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Gerando Roteiro...</span>
            </>
          ) : (
            <>
              <Sparkles className="size-4 text-primary" />
              <span>Gerar Roteiro Dia-a-Dia com IA</span>
            </>
          )}
        </Button>
      </div>

      {selectedTemplateId && (
        <div className="flex items-center gap-2 text-xs text-primary font-medium pt-1">
          <Check className="size-3.5" />
          <span>Modelo aplicado. Você pode personalizar livremente qualquer campo abaixo.</span>
        </div>
      )}
    </div>
  );
}
