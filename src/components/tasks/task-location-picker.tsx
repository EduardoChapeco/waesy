import React, { Suspense, lazy, useState } from "react";
import { ExternalLink, MapPin, Navigation, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildGoogleMapsSearchUrl,
  type TaskLocationData,
} from "@/lib/tasks/card-appearance";
import type { AddressData } from "@/types/domain";

const AddressField = lazy(() =>
  import("@/components/ui/address-field").then((m) => ({ default: m.AddressField })),
);

interface TaskLocationPickerProps {
  value?: TaskLocationData | null;
  onChange: (next: TaskLocationData | null) => void;
  disabled?: boolean;
}

export function TaskLocationPicker({
  value,
  onChange,
  disabled = false,
}: TaskLocationPickerProps) {
  const [label, setLabel] = useState(value?.label || "");
  const [address, setAddress] = useState(value?.address || "");
  const [city, setCity] = useState(value?.city || "");
  const [stateUf, setStateUf] = useState(value?.state || "");
  const [coords, setCoords] = useState<{ lat: number | null; lng: number | null }>({
    lat: value?.lat ?? null,
    lng: value?.lng ?? null,
  });
  const [showCanonicalMap, setShowCanonicalMap] = useState(false);

  const handleCanonicalAddressChange = (addr: AddressData) => {
    const composedAddress =
      addr.text?.trim() ||
      [addr.street, addr.number, addr.neighborhood].filter(Boolean).join(", ");
    setAddress(composedAddress);
    if (addr.city) setCity(addr.city);
    if (addr.state) setStateUf(addr.state);
    if (typeof addr.lat === "number" && typeof addr.lng === "number") {
      setCoords({ lat: addr.lat, lng: addr.lng });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAddr = address.trim();
    if (!cleanAddr) return;
    onChange({
      label: label.trim() || null,
      address: cleanAddr,
      city: city.trim() || null,
      state: stateUf.trim() || null,
      lat: coords.lat,
      lng: coords.lng,
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="task-loc-label" className="text-2xs font-medium text-muted-foreground block">
          Nome do Local (opcional)
        </label>
        <Input
          id="task-loc-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Ex: Escritório Cliente, Aeroporto, Hotel..."
          className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="task-loc-address" className="text-2xs font-medium text-muted-foreground block">
            Endereço completo
          </label>
          <button
            type="button"
            onClick={() => setShowCanonicalMap((v) => !v)}
            className="text-2xs font-semibold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <Navigation className="size-3" />
            <span>{showCanonicalMap ? "Ocultar mapa / CEP" : "Buscar CEP / Mapa GPS"}</span>
          </button>
        </div>
        <Input
          id="task-loc-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Rua, número, bairro..."
          className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
        />
      </div>

      {showCanonicalMap && (
        <div className="rounded-xl border border-border/70 p-2 bg-muted/10">
          <Suspense fallback={<Skeleton className="h-48 w-full rounded-lg" />}>
            <AddressField
              value={{
                text: address,
                city: city || undefined,
                state: stateUf || undefined,
                lat: coords.lat ?? undefined,
                lng: coords.lng ?? undefined,
              }}
              onChange={handleCanonicalAddressChange}
            />
          </Suspense>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor="task-loc-city" className="text-2xs font-medium text-muted-foreground block">
            Cidade
          </label>
          <Input
            id="task-loc-city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Ex: São Miguel do Oeste"
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="task-loc-state" className="text-2xs font-medium text-muted-foreground block">
            UF
          </label>
          <Input
            id="task-loc-state"
            value={stateUf}
            onChange={(e) => setStateUf(e.target.value.toUpperCase().slice(0, 2))}
            placeholder="SC"
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-mono uppercase"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        {value?.address && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              setLabel("");
              setAddress("");
              setCity("");
              setStateUf("");
              setCoords({ lat: null, lng: null });
              onChange(null);
            }}
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs text-destructive hover:bg-destructive/10"
            aria-label="Remover localização"
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}
        <Button
          type="submit"
          size="sm"
          disabled={disabled || !address.trim()}
          className="flex-1 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-semibold gap-1"
        >
          <MapPin className="size-3.5" />
          <span>Salvar Localização</span>
        </Button>
      </div>

      {value?.address && (
        <a
          href={buildGoogleMapsSearchUrl(value)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-2xs font-medium text-primary hover:underline"
        >
          <span>Abrir no Google Maps</span>
          <ExternalLink className="size-3" />
        </a>
      )}
    </form>
  );
}
