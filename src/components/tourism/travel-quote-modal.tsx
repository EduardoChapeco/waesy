import { useState, useEffect } from "react";
import {
  AirplaneTilt,
  ArrowsLeftRight,
  CheckCircle,
  WhatsappLogo,
  CaretRight,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AirportCombobox } from "@/components/ui/airport-combobox";
import type { TourismQuotePrefill } from "@/components/tourism/tourism-dynamic-search-panel";
import {
  TourismMultiRoomPicker,
  formatDetailedRoomsSummary,
  type GuestRoomOccupancy,
} from "@/components/tourism/tourism-multi-room-picker";
import { requestTravelQuote, type TravelTripType } from "@/services/tourism.functions";
import { TravelPetsEditor } from "@/components/tourism/shared/TravelPetsEditor";
import { formatTravelPetsSummary, type TravelPetDTO } from "@/lib/tourism/pets";
import { buildAttributionCustomFields, collectClientAttribution } from "@/lib/attribution-collector";
import { toast } from "sonner";

interface TravelQuoteModalProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  defaultDestination?: string;
  initialDestination?: string;
  defaultTripType?: TravelTripType;
  prefill?: TourismQuotePrefill | null;
  storeId?: string;
  storeName?: string;
}

const MEAL_PLAN_LABELS: Record<string, string> = {
  breakfast: "Café da Manhã",
  half_board: "Meia Pensão",
  all_inclusive: "All-Inclusive",
  room_only: "Somente Hospedagem",
};

const TRIP_REASON_LABELS: Record<string, string> = {
  leisure: "Lazer",
  family: "Família",
  honeymoon: "Lua de Mel",
  corporate: "Corporativo",
};

function parseBudgetToCents(raw: string): number | undefined {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return undefined;
  const value = Number(digits);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return value * 100;
}

export function TravelQuoteModal({
  open,
  onOpenChange,
  onClose,
  defaultDestination = "",
  initialDestination = "",
  defaultTripType = "air_package",
  prefill = null,
  storeId,
}: TravelQuoteModalProps) {
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && onClose) onClose();
    if (onOpenChange) onOpenChange(nextOpen);
  };
  const effectiveDestination = initialDestination || defaultDestination;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [origin, setOrigin] = useState("");
  const [originIata, setOriginIata] = useState("");
  const [destination, setDestination] = useState(effectiveDestination);
  const [destinationIata, setDestinationIata] = useState("");

  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [flexibleDates, setFlexibleDates] = useState(false);
  const [flexibleDuration, setFlexibleDuration] = useState("5_7_noites");

  const [roomsList, setRoomsList] = useState<GuestRoomOccupancy[]>([
    { adults: 2, childrenAges: [] },
  ]);
  const [pets, setPets] = useState<TravelPetDTO[]>([]);
  const [mealPlan, setMealPlan] = useState<string>("breakfast");
  const [tripReason, setTripReason] = useState<string>("leisure");
  const [estimatedBudget, setEstimatedBudget] = useState<string>("");

  const roomsCount = roomsList.length;
  const adultsCount = roomsList.reduce((sum, r) => sum + Math.max(1, r.adults || 1), 0);
  const childrenAges = roomsList.flatMap((r) => r.childrenAges || []);
  const childrenCount = childrenAges.length;

  const [tripType, setTripType] = useState<TravelTripType>(defaultTripType);
  const [contactName, setContactName] = useState("");
  const [contactWhatsapp, setContactWhatsapp] = useState("");
  const [specialNotes, setSpecialNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  useEffect(() => {
    if (!open) return;
    const targetDest = prefill?.destination || effectiveDestination;
    if (targetDest) setDestination(targetDest);
    if (prefill?.destinationIata) setDestinationIata(prefill.destinationIata);
    if (prefill?.origin) setOrigin(prefill.origin);
    if (prefill?.originIata) setOriginIata(prefill.originIata);
    if (prefill?.departureDate) setDepartureDate(prefill.departureDate);
    if (prefill?.returnDate) setReturnDate(prefill.returnDate);
    if (prefill?.tripType) setTripType(prefill.tripType as TravelTripType);
    if (prefill?.specialNotes) setSpecialNotes(prefill.specialNotes);
    if (Array.isArray(prefill?.rooms) && prefill.rooms.length > 0) {
      setRoomsList(prefill.rooms);
    }
  }, [open, prefill, effectiveDestination]);

  const handleSwapLocations = () => {
    const tempName = origin;
    const tempIata = originIata;
    setOrigin(destination);
    setOriginIata(destinationIata);
    setDestination(tempName);
    setDestinationIata(tempIata);
  };

  const handleSubmit = async () => {
    if (!contactName.trim() || contactWhatsapp.trim().length < 8) {
      toast.error("Preencha seu nome e WhatsApp para contato.");
      return;
    }

    setIsSubmitting(true);
    try {
      const budgetCents = parseBudgetToCents(estimatedBudget);
      const mealLabel = MEAL_PLAN_LABELS[mealPlan] || mealPlan;
      const reasonLabel = TRIP_REASON_LABELS[tripReason] || tripReason;
      const roomsSummary = formatDetailedRoomsSummary(roomsList);
      const petsSummary = formatTravelPetsSummary(pets);
      const notesParts = [
        specialNotes.trim(),
        `Distribuição: ${roomsSummary}`,
        petsSummary ? `Pets: ${petsSummary}` : "",
        mealLabel ? `Regime: ${mealLabel}` : "",
        reasonLabel ? `Motivo: ${reasonLabel}` : "",
        flexibleDates && flexibleDuration ? `Duração flexível: ${flexibleDuration.replace(/_/g, " ")}` : "",
      ].filter(Boolean);

      await requestTravelQuote({
        data: {
          store_id: storeId,
          origin_city: origin.trim() || "A definir",
          origin_iata: originIata || undefined,
          destination_city: destination.trim() || "A definir",
          destination_iata: destinationIata || undefined,
          departure_date: departureDate || undefined,
          return_date: returnDate || undefined,
          rooms_count: roomsCount,
          adults_count: adultsCount,
          children_count: childrenCount,
          children_ages: childrenAges,
          room_occupancies: roomsList,
          trip_type: tripType,
          flexible_dates: flexibleDates,
          flexible_duration: flexibleDates ? flexibleDuration : undefined,
          meal_plan: mealLabel,
          trip_reason: reasonLabel,
          estimated_budget_cents: budgetCents,
          origin_channel: "App Oficial",
          contact_name: contactName.trim(),
          contact_whatsapp: contactWhatsapp.trim(),
          special_notes: notesParts.join(" · ") || undefined,
          pets: pets.length > 0 ? pets : undefined,
          attribution: buildAttributionCustomFields(collectClientAttribution()),
        },
      });

      setIsCompleted(true);
      toast.success("Cotação enviada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao solicitar cotação.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetAll = () => {
    setStep(1);
    setIsCompleted(false);
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg sm:w-full sm:rounded-lg p-0 overflow-hidden bg-card border-border max-h-dvh flex flex-col pt-safe-modal">
        <div className="bg-card border-b border-border text-foreground pl-5 pr-16 py-4 shrink-0">
          <div className="flex items-center justify-between pr-10">
            <DialogTitle className="text-base font-bold tracking-tight text-foreground">
              {step === 1 && "Origem e Destino"}
              {step === 2 && "Datas da Viagem"}
              {step === 3 && "Quartos e Preferências"}
              {step === 4 && "Contato e Envio"}
            </DialogTitle>
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              {step}/4
            </span>
          </div>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {isCompleted ? (
            <div className="text-center py-6 space-y-4">
              <div className="size-14 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle size={32} weight="fill" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-foreground">Cotação recebida</h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
                  Sua solicitação foi registrada no atendimento. Retornaremos no WhatsApp com as opções disponíveis.
                </p>
              </div>
              <Button
                type="button"
                onClick={resetAll}
                className="h-11 min-h-11 px-6 rounded-lg font-bold text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Concluir
              </Button>
            </div>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <AirportCombobox
                      label="Origem"
                      value={originIata}
                      onChange={(iata, airport) => {
                        setOriginIata(iata);
                        setOrigin(airport ? `${airport.city} (${airport.iata_code})` : iata);
                      }}
                      placeholder="Ex: Chapecó (XAP), Guarulhos (GRU)"
                      showAirportLink
                    />
                  </div>

                  <div className="flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleSwapLocations}
                      aria-label="Inverter origem e destino"
                      className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowsLeftRight size={16} weight="bold" />
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <AirportCombobox
                      label="Destino"
                      value={destinationIata}
                      onChange={(iata, airport) => {
                        setDestinationIata(iata);
                        setDestination(airport ? `${airport.city} (${airport.iata_code})` : iata);
                      }}
                      placeholder="Ex: Maceió (MCZ), Cancún (CUN), Lisboa (LIS)"
                      showAirportLink
                    />
                  </div>

                  <div className="pt-2 space-y-2">
                    <span className="text-xs font-semibold text-muted-foreground block">
                      Destinos frequentes
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "Natal - RN",
                        "Maceió - AL",
                        "Gramado - RS",
                        "Porto Seguro - BA",
                        "Orlando (MCO)",
                        "Lisboa (LIS)",
                      ].map((d) => (
                        <Button
                          key={d}
                          type="button"
                          variant={destination === d ? "default" : "outline"}
                          size="sm"
                          onClick={() => setDestination(d)}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {d}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-foreground">Data de Ida</Label>
                      <Input
                        type="date"
                        value={departureDate}
                        onChange={(e) => setDepartureDate(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-foreground">Data de Volta</Label>
                      <Input
                        type="date"
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 cursor-pointer min-h-11">
                    <input
                      type="checkbox"
                      checked={flexibleDates}
                      onChange={(e) => setFlexibleDates(e.target.checked)}
                      className="size-4 rounded accent-primary cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-foreground">
                      Datas ou duração flexível
                    </span>
                  </label>

                  {flexibleDates && (
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-foreground">Duração estimada</Label>
                      <Select value={flexibleDuration} onValueChange={setFlexibleDuration}>
                        <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="3_4_noites">3 a 4 noites</SelectItem>
                          <SelectItem value="5_7_noites">5 a 7 noites</SelectItem>
                          <SelectItem value="8_12_noites">8 a 12 noites</SelectItem>
                          <SelectItem value="15_ou_mais_dias">15 dias ou mais</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">
                      Quartos e Viajantes
                    </Label>
                    <TourismMultiRoomPicker
                      mode="inline"
                      rooms={roomsList}
                      onChange={setRoomsList}
                    />
                  </div>

                  <TravelPetsEditor compact value={pets} onChange={setPets} />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Regime</Label>
                      <Select value={mealPlan} onValueChange={setMealPlan}>
                        <SelectTrigger aria-label="Regime de hospedagem" className="h-11 min-h-11 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="breakfast">Café da Manhã</SelectItem>
                          <SelectItem value="half_board">Meia Pensão</SelectItem>
                          <SelectItem value="all_inclusive">All-Inclusive</SelectItem>
                          <SelectItem value="room_only">Somente Hospedagem</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Motivo</Label>
                      <Select value={tripReason} onValueChange={setTripReason}>
                        <SelectTrigger aria-label="Motivo da viagem" className="h-11 min-h-11 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="leisure">Lazer</SelectItem>
                          <SelectItem value="family">Família</SelectItem>
                          <SelectItem value="honeymoon">Lua de Mel</SelectItem>
                          <SelectItem value="corporate">Corporativo</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Orçamento Estimado (R$)
                    </Label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={estimatedBudget}
                      onChange={(e) => setEstimatedBudget(e.target.value)}
                      placeholder="Ex: 8000"
                      className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-mono focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">Tipo de Pacote</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          { id: "air_package", label: "Voo + Hotel" },
                          { id: "hotel_only", label: "Somente Hotel" },
                          { id: "cruise", label: "Cruzeiro" },
                          { id: "bus", label: "Rodoviário" },
                          { id: "visa_assistance", label: "Assessoria de Visto" },
                        ] as const
                      ).map((t) => (
                        <Button
                          key={t.id}
                          type="button"
                          variant={tripType === t.id ? "default" : "outline"}
                          onClick={() => setTripType(t.id)}
                          className="h-11 min-h-11 justify-start px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {t.label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">Nome Completo</Label>
                    <Input
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Seu nome"
                      className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">WhatsApp</Label>
                    <div className="relative">
                      <Input
                        value={contactWhatsapp}
                        onChange={(e) => setContactWhatsapp(e.target.value)}
                        placeholder="(49) 99999-9999"
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs pl-9 font-medium font-mono focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <WhatsappLogo
                        size={16}
                        weight="bold"
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-success"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">
                      Observações (opcional)
                    </Label>
                    <Input
                      value={specialNotes}
                      onChange={(e) => setSpecialNotes(e.target.value)}
                      placeholder="Hotel preferido, bagagem ou restrições"
                      className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 gap-3 border-t border-border">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep((step - 1) as 1 | 2 | 3 | 4)}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Voltar
                  </Button>
                ) : (
                  <div />
                )}

                {step < 4 ? (
                  <Button
                    type="button"
                    onClick={() => setStep((step + 1) as 1 | 2 | 3 | 4)}
                    className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Continuar</span>
                    <CaretRight size={14} weight="bold" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmit}
                    className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold gap-2 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AirplaneTilt size={16} weight="bold" />
                    <span>{isSubmitting ? "Enviando..." : "Solicitar Cotação"}</span>
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
