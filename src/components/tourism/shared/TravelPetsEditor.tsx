import React from "react";
import { PawPrint, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  formatTravelPetsSummary,
  TRAVEL_PET_SPECIES_LABELS,
  TRAVEL_PET_TRANSPORT_LABELS,
  type TravelPetDTO,
  type TravelPetSpecies,
  type TravelPetTransportMode,
} from "@/lib/tourism/pets";
import { cn } from "@/lib/utils";

export interface TravelPetsEditorProps {
  value: TravelPetDTO[];
  onChange: (nextPets: TravelPetDTO[]) => void;
  compact?: boolean;
  className?: string;
}

export function TravelPetsEditor({
  value,
  onChange,
  compact = false,
  className,
}: TravelPetsEditorProps) {
  const pets = Array.isArray(value) ? value : [];
  const summary = formatTravelPetsSummary(pets);

  const handleAddPet = () => {
    const next: TravelPetDTO = {
      id: `pet-${Date.now()}-${pets.length + 1}`,
      species: "dog",
      weight_kg: null,
      transport_mode: "cabin",
    };
    onChange([...pets, next]);
  };

  const handleUpdatePet = (id: string, patch: Partial<TravelPetDTO>) => {
    onChange(pets.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleRemovePet = (id: string) => {
    onChange(pets.filter((p) => p.id !== id));
  };

  return (
    <div className={cn("rounded-lg border border-border/60 bg-card p-3 space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PawPrint className="size-4 text-primary shrink-0" />
          <span className="text-xs font-semibold text-foreground">
            Pets na Viagem
          </span>
          {summary && (
            <Badge variant="outline" className="text-2xs font-medium">
              {summary}
            </Badge>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddPet}
          className="h-11 sm:h-8 min-h-11 sm:min-h-0 px-3 text-xs font-medium gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" />
          <span>Adicionar Pet</span>
        </Button>
      </div>

      {pets.length > 0 && (
        <div className="space-y-2">
          {pets.map((pet, idx) => (
            <div
              key={pet.id}
              className={cn(
                "p-3 rounded-lg border border-border/50 bg-muted/20 grid gap-2 items-end",
                compact
                  ? "grid-cols-1 sm:grid-cols-2"
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-12",
              )}
            >
              <div className={cn("space-y-1", !compact && "lg:col-span-3")}>
                <Label className="text-2xs text-muted-foreground">
                  Espécie ({idx + 1})
                </Label>
                <select
                  value={pet.species}
                  onChange={(e) =>
                    handleUpdatePet(pet.id, { species: e.target.value as TravelPetSpecies })
                  }
                  aria-label={`Espécie do pet ${idx + 1}`}
                  className="w-full h-11 sm:h-9 rounded-lg border border-border/60 bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.keys(TRAVEL_PET_SPECIES_LABELS) as TravelPetSpecies[]).map((sp) => (
                    <option key={sp} value={sp}>
                      {TRAVEL_PET_SPECIES_LABELS[sp]}
                    </option>
                  ))}
                </select>
              </div>

              <div className={cn("space-y-1", !compact && "lg:col-span-2")}>
                <Label className="text-2xs text-muted-foreground">Peso (kg)</Label>
                <Input
                  type="number"
                  min={0}
                  max={120}
                  step="0.5"
                  value={pet.weight_kg ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleUpdatePet(pet.id, {
                      weight_kg: val === "" ? null : Math.max(0, Number(val)),
                    });
                  }}
                  placeholder="Ex: 6.5"
                  aria-label={`Peso em quilos do pet ${idx + 1}`}
                  className="h-11 sm:h-9 text-xs"
                />
              </div>

              <div className={cn("space-y-1", !compact && "lg:col-span-3")}>
                <Label className="text-2xs text-muted-foreground">Nome (opcional)</Label>
                <Input
                  type="text"
                  value={pet.name || ""}
                  onChange={(e) => handleUpdatePet(pet.id, { name: e.target.value })}
                  placeholder="Ex: Thor"
                  aria-label={`Nome do pet ${idx + 1}`}
                  className="h-11 sm:h-9 text-xs"
                />
              </div>

              <div className={cn("space-y-1", !compact && "lg:col-span-3")}>
                <Label className="text-2xs text-muted-foreground">Transporte</Label>
                <select
                  value={pet.transport_mode || "cabin"}
                  onChange={(e) =>
                    handleUpdatePet(pet.id, {
                      transport_mode: e.target.value as TravelPetTransportMode,
                    })
                  }
                  aria-label={`Modo de transporte do pet ${idx + 1}`}
                  className="w-full h-11 sm:h-9 rounded-lg border border-border/60 bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.keys(TRAVEL_PET_TRANSPORT_LABELS) as TravelPetTransportMode[]).map(
                    (mode) => (
                      <option key={mode} value={mode}>
                        {TRAVEL_PET_TRANSPORT_LABELS[mode]}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div className={cn("flex justify-end", !compact && "lg:col-span-1")}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemovePet(pet.id)}
                  aria-label={`Remover pet ${idx + 1}`}
                  className="size-11 p-0 text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
