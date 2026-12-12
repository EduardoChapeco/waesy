import React, { useState } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatCep } from "@/lib/document-validator";
import { toast } from "sonner";

export interface OnboardingAdditionalLocation {
  label: string;
  zipcode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  acceptsPickup: boolean;
  acceptsDelivery: boolean;
}

interface OnboardingLocationsSectionProps {
  defaultCity: string;
  defaultState: string;
  locations: OnboardingAdditionalLocation[];
  onChange: (next: OnboardingAdditionalLocation[]) => void;
}

export function OnboardingLocationsSection({
  defaultCity,
  defaultState,
  locations,
  onChange,
}: OnboardingLocationsSectionProps) {
  const [label, setLabel] = useState("");
  const [zipcode, setZipcode] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState(defaultCity || "");
  const [state, setState] = useState(defaultState || "SC");
  const [acceptsPickup, setAcceptsPickup] = useState(true);
  const [acceptsDelivery, setAcceptsDelivery] = useState(true);

  const handleAddLocation = () => {
    if (!label.trim()) {
      toast.error("Informe o nome da unidade ou filial.");
      return;
    }
    const targetCity = (city || defaultCity).trim();
    if (targetCity.length < 2) {
      toast.error("Informe a cidade da filial.");
      return;
    }
    const nextItem: OnboardingAdditionalLocation = {
      label: label.trim(),
      zipcode: zipcode.replace(/\D/g, ""),
      street: street.trim(),
      number: number.trim(),
      complement: "",
      neighborhood: neighborhood.trim(),
      city: targetCity,
      state: (state || defaultState || "SC").trim().toUpperCase().slice(0, 2),
      acceptsPickup,
      acceptsDelivery,
    };
    onChange([...locations, nextItem]);
    setLabel("");
    setZipcode("");
    setStreet("");
    setNumber("");
    setNeighborhood("");
    toast.success(`Unidade "${nextItem.label}" adicionada.`);
  };

  const handleRemove = (index: number) => {
    const removed = locations[index];
    const previous = [...locations];
    onChange(locations.filter((_, i) => i !== index));
    toast(`Unidade "${removed?.label}" removida.`, {
      action: {
        label: "Desfazer",
        onClick: () => onChange(previous),
      },
    });
  };

  return (
    <div className="pt-4 border-t border-border/50 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            Unidades &amp; Filiais Adicionais ({locations.length})
          </span>
        </div>
        <span className="text-2xs text-muted-foreground">Opcional · Matriz já inclusa acima</span>
      </div>

      {locations.length > 0 && (
        <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
          {locations.map((loc, idx) => (
            <div key={`${loc.label}-${idx}`} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-foreground truncate">{loc.label}</p>
                <p className="text-2xs text-muted-foreground truncate">
                  {[loc.street, loc.number, loc.neighborhood, `${loc.city}/${loc.state}`]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleRemove(idx)}
                aria-label={`Remover ${loc.label}`}
                className="h-11 w-11 min-h-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Nome da unidade (ex: Filial Centro)"
          className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={zipcode}
          onChange={(e) => setZipcode(formatCep(e.target.value))}
          placeholder="CEP da filial (opcional)"
          maxLength={9}
          className="h-11 min-h-11 rounded-xl text-base md:text-sm font-mono focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={street}
          onChange={(e) => setStreet(e.target.value)}
          placeholder="Logradouro"
          className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Número"
            className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Cidade"
            className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
            <Switch checked={acceptsPickup} onCheckedChange={setAcceptsPickup} />
            <span>Atendimento presencial / Retirada</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
            <Switch checked={acceptsDelivery} onCheckedChange={setAcceptsDelivery} />
            <span>Atende Delivery</span>
          </label>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleAddLocation}
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-4" />
          <span>Adicionar Filial</span>
        </Button>
      </div>
    </div>
  );
}
