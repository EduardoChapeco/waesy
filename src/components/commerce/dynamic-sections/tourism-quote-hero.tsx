import * as React from "react";
import { useState } from "react";
import { Plane, MapPin, Send, CheckCircle2 } from "lucide-react";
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
import { toast } from "sonner";
import { recordWhatsAppLead } from "@/services/whatsapp-leads.functions";
import { requestTravelQuote } from "@/services/tourism.functions";
import {
  TourismMultiRoomPicker,
  formatDetailedRoomsSummary,
  type GuestRoomOccupancy,
} from "@/components/tourism/tourism-multi-room-picker";

export interface TourismQuoteHeroProps {
  title?: string;
  subtitle?: string;
  tagline?: string;
  badge?: string;
  bgImageUrl?: string;
  destinationPresets?: string[];
  whatsappPhone?: string;
  showOverlay?: boolean;
  storeData?: any;
}

const HERO_MEAL_LABELS: Record<string, string> = {
  breakfast: "Café da Manhã",
  half_board: "Meia Pensão",
  all_inclusive: "All-Inclusive",
  room_only: "Somente Hospedagem",
};

const HERO_REASON_LABELS: Record<string, string> = {
  leisure: "Lazer",
  family: "Família",
  honeymoon: "Lua de Mel",
  corporate: "Corporativo",
};

export const TourismQuoteHero: React.FC<TourismQuoteHeroProps> = ({
  title = "Cotação de Viagem",
  subtitle = "Pacotes, passagens, hotéis e cruzeiros.",
  bgImageUrl = "",
  destinationPresets = [],
  whatsappPhone,
  storeData,
}) => {
  const [destination, setDestination] = useState("");
  const [origin, setOrigin] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [flexibleDates, setFlexibleDates] = useState(false);
  const [rooms, setRooms] = useState<GuestRoomOccupancy[]>([{ adults: 2, childrenAges: [] }]);
  const [mealPlan, setMealPlan] = useState("breakfast");
  const [tripReason, setTripReason] = useState("leisure");
  const [estimatedBudget, setEstimatedBudget] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const totalAdults = rooms.reduce((sum, r) => sum + Math.max(1, r.adults || 1), 0);
  const allChildrenAges = rooms.flatMap((r) => r.childrenAges || []);
  const travelersSummary = formatDetailedRoomsSummary(rooms);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim() || !clientPhone.trim()) {
      toast.error("Preencha o destino e o WhatsApp para receber a cotação.");
      return;
    }

    const budgetDigits = estimatedBudget.replace(/\D/g, "");
    const budgetCents = budgetDigits ? Number(budgetDigits) * 100 : undefined;
    const mealLabel = HERO_MEAL_LABELS[mealPlan] || mealPlan;
    const reasonLabel = HERO_REASON_LABELS[tripReason] || tripReason;

    setIsSubmitting(true);
    try {
      await requestTravelQuote({
        data: {
          store_id: storeData?.id || undefined,
          origin_city: origin.trim() || "A definir",
          destination_city: destination.trim(),
          departure_date: departureDate.trim() || undefined,
          return_date: returnDate.trim() || undefined,
          rooms_count: rooms.length,
          adults_count: totalAdults,
          children_count: allChildrenAges.length,
          children_ages: allChildrenAges,
          room_occupancies: rooms,
          trip_type: "air_package",
          flexible_dates: flexibleDates,
          meal_plan: mealLabel,
          trip_reason: reasonLabel,
          estimated_budget_cents: budgetCents,
          origin_channel: "App Oficial",
          contact_name: clientName.trim() || "Visitante App Oficial",
          contact_whatsapp: clientPhone.trim(),
          special_notes: [
            `Viajantes: ${travelersSummary}`,
            `Regime: ${mealLabel}`,
            `Motivo: ${reasonLabel}`,
          ].join(" · "),
        },
      });

      await recordWhatsAppLead({
        data: {
          entity_type: "tourism",
          entity_title: `Cotação ${destination} (${travelersSummary})`,
          phone_target: clientPhone.trim(),
          device_type: "desktop",
          metadata: {
            notes: `Nome: ${clientName} | Origem: ${origin} | Ida: ${departureDate} | Volta: ${returnDate} | ${travelersSummary} | ${mealLabel} | ${reasonLabel}`,
          },
        },
      });

      setSubmitted(true);
      toast.success("Cotação enviada.");

      const rawTarget = storeData?.phone || whatsappPhone || "";
      const cleanPhone = rawTarget.replace(/\D/g, "");
      const targetPhone =
        cleanPhone.length <= 11 && cleanPhone.length > 0 ? `55${cleanPhone}` : cleanPhone;

      if (targetPhone) {
        const msg = encodeURIComponent(
          `Olá! Solicitei uma cotação:\n\nDestino: ${destination}\nOrigem: ${origin || "A definir"}\nIda: ${departureDate || "Flexível"}${returnDate ? `\nVolta: ${returnDate}` : ""}\nQuartos e Viajantes: ${travelersSummary}\nRegime: ${mealLabel}\nMotivo: ${reasonLabel}\nNome: ${clientName}`,
        );
        setTimeout(() => {
          window.open(`https://wa.me/${targetPhone}?text=${msg}`, "_blank");
        }, 500);
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao solicitar cotação.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="relative w-full overflow-hidden bg-background py-10 md:py-16 text-foreground border-b border-border/60">
      {bgImageUrl && (
        <div className="absolute inset-0 z-0">
          <img
            src={bgImageUrl}
            alt={title}
            className="size-full object-cover object-center opacity-15"
          />
          <div className="absolute inset-0 bg-background/90" />
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-6 lg:pt-4">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl leading-tight text-foreground">
              {title}
            </h1>

            {subtitle && (
              <p className="max-w-xl text-sm sm:text-base text-muted-foreground leading-relaxed">
                {subtitle}
              </p>
            )}

            {destinationPresets.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  Destinos frequentes
                </p>
                <div className="flex flex-wrap gap-2">
                  {destinationPresets.map((dest, idx) => (
                    <Button
                      key={idx}
                      type="button"
                      variant={destination === dest ? "default" : "outline"}
                      size="sm"
                      onClick={() => setDestination(dest)}
                      className="h-11 min-h-11 rounded-lg px-4 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {dest}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <Plane className="size-4 text-primary shrink-0" />
                <h2 className="text-base font-bold text-foreground">Nova Cotação</h2>
              </div>

              {submitted ? (
                <div className="rounded-lg bg-muted/40 p-6 text-center space-y-3">
                  <CheckCircle2 className="size-10 text-primary mx-auto" />
                  <h3 className="text-sm font-bold text-foreground">Cotação recebida</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Sua solicitação entrou no atendimento da agência.
                  </p>
                  <Button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    variant="outline"
                    size="sm"
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Nova Cotação
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Origem</Label>
                      <Input
                        placeholder="Ex: Chapecó, São Paulo"
                        value={origin}
                        onChange={(e) => setOrigin(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Destino</Label>
                      <div className="relative">
                        <MapPin className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Ex: Gramado, Maceió, Cancún"
                          value={destination}
                          onChange={(e) => setDestination(e.target.value)}
                          className="pl-10 h-11 min-h-11 rounded-lg bg-background border-border text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Data de Ida</Label>
                      <Input
                        type="date"
                        value={departureDate}
                        onChange={(e) => setDepartureDate(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Data de Volta</Label>
                      <Input
                        type="date"
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
                    <input
                      type="checkbox"
                      checked={flexibleDates}
                      onChange={(e) => setFlexibleDates(e.target.checked)}
                      className="size-4 rounded accent-primary cursor-pointer"
                    />
                    <span className="font-medium">Datas ou duração flexível</span>
                  </label>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Quartos e Viajantes
                    </Label>
                    <TourismMultiRoomPicker rooms={rooms} onChange={setRooms} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">
                        Orçamento (R$)
                      </Label>
                      <Input
                        type="text"
                        inputMode="numeric"
                        placeholder="Ex: 8000"
                        value={estimatedBudget}
                        onChange={(e) => setEstimatedBudget(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-mono text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Nome</Label>
                      <Input
                        placeholder="Nome completo"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">WhatsApp</Label>
                      <Input
                        placeholder="(49) 99999-9999"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        className="h-11 min-h-11 rounded-lg bg-background border-border text-xs font-mono text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                        required
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-11 min-h-11 mt-2 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Send className="size-4" />
                    <span>{isSubmitting ? "Enviando..." : "Solicitar Cotação"}</span>
                  </Button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default TourismQuoteHero;
