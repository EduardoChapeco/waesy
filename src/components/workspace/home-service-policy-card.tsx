import { useState } from "react";
import { Home, Plus, Trash2, Clock, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import type {
  HomeServiceDistanceZone,
  HomeServicePolicyConfig,
  HomeServicePricingModel,
  HomeServiceWeeklyHour,
} from "@/lib/booking/home-service-rules";

export const HOME_SERVICE_WEEKDAYS = [
  { dayOfWeek: 1, label: "Segunda" },
  { dayOfWeek: 2, label: "Terça" },
  { dayOfWeek: 3, label: "Quarta" },
  { dayOfWeek: 4, label: "Quinta" },
  { dayOfWeek: 5, label: "Sexta" },
  { dayOfWeek: 6, label: "Sábado" },
  { dayOfWeek: 0, label: "Domingo" },
] as const;

export function buildDefaultHomeServiceHours(): HomeServiceWeeklyHour[] {
  return HOME_SERVICE_WEEKDAYS.map((d) => ({
    dayOfWeek: d.dayOfWeek,
    enabled: d.dayOfWeek >= 1 && d.dayOfWeek <= 5,
    startTime: "08:00",
    endTime: "18:00",
    breakStart: null,
    breakEnd: null,
  }));
}

export function normalizeHomeServicePolicy(
  raw?: Partial<HomeServicePolicyConfig> | null,
  fallbackEnabled = false,
): HomeServicePolicyConfig {
  const defaultHours =
    Array.isArray(raw?.defaultHours) && raw.defaultHours.length > 0
      ? HOME_SERVICE_WEEKDAYS.map((d) => {
          const match = raw.defaultHours!.find((h) => h.dayOfWeek === d.dayOfWeek);
          return match
            ? {
                dayOfWeek: d.dayOfWeek,
                enabled: Boolean(match.enabled),
                startTime: String(match.startTime || "08:00").slice(0, 5),
                endTime: String(match.endTime || "18:00").slice(0, 5),
                breakStart: match.breakStart ? String(match.breakStart).slice(0, 5) : null,
                breakEnd: match.breakEnd ? String(match.breakEnd).slice(0, 5) : null,
              }
            : {
                dayOfWeek: d.dayOfWeek,
                enabled: false,
                startTime: "08:00",
                endTime: "18:00",
                breakStart: null,
                breakEnd: null,
              };
        })
      : buildDefaultHomeServiceHours();

  return {
    enabled: raw?.enabled ?? fallbackEnabled,
    pricingModel: raw?.pricingModel ?? "free_radius_plus_per_km",
    baseFeeCents: Math.max(0, Number(raw?.baseFeeCents || 0)),
    freeRadiusKm: Math.max(0, Number(raw?.freeRadiusKm || 0)),
    perKmCents: Math.max(0, Number(raw?.perKmCents || 0)),
    maxRadiusKm:
      raw?.maxRadiusKm !== undefined && raw?.maxRadiusKm !== null
        ? Math.max(0, Number(raw.maxRadiusKm))
        : null,
    minOrderFreeCents:
      raw?.minOrderFreeCents !== undefined && raw?.minOrderFreeCents !== null
        ? Math.max(0, Number(raw.minOrderFreeCents))
        : null,
    zones: Array.isArray(raw?.zones) ? raw.zones : [],
    defaultHours,
  };
}

interface HomeServicePolicyCardProps {
  value: HomeServicePolicyConfig;
  onChange: (next: HomeServicePolicyConfig) => void;
}

export function HomeServicePolicyCard({ value, onChange }: HomeServicePolicyCardProps) {
  const [newZoneLabel, setNewZoneLabel] = useState("");
  const [newZoneMaxKm, setNewZoneMaxKm] = useState("");
  const [newZoneFeeCents, setNewZoneFeeCents] = useState(0);

  const patch = (partial: Partial<HomeServicePolicyConfig>) => {
    onChange({ ...value, ...partial });
  };

  const addZone = () => {
    const label = newZoneLabel.trim();
    const maxKm = Number(newZoneMaxKm);
    if (!label || !Number.isFinite(maxKm) || maxKm <= 0) return;
    const isDuplicateKm = value.zones.some((z) => Number(z.maxKm) === maxKm);
    const isDuplicateLabel = value.zones.some(
      (z) => z.label.trim().toLowerCase() === label.toLowerCase(),
    );
    if (isDuplicateKm || isDuplicateLabel) return;
    const nextZone: HomeServiceDistanceZone = {
      id: `zone-${Date.now()}`,
      label,
      maxKm,
      feeCents: Math.max(0, Math.round(newZoneFeeCents)),
    };
    patch({
      zones: [...value.zones, nextZone].sort((a, b) => a.maxKm - b.maxKm),
    });
    setNewZoneLabel("");
    setNewZoneMaxKm("");
    setNewZoneFeeCents(0);
  };

  const removeZone = (id: string) => {
    patch({ zones: value.zones.filter((z) => z.id !== id) });
  };

  const updateHour = (dayOfWeek: number, partial: Partial<HomeServiceWeeklyHour>) => {
    const nextHours = value.defaultHours.map((h) => {
      if (h.dayOfWeek !== dayOfWeek) return h;
      const merged = { ...h, ...partial };
      return merged;
    });
    patch({ defaultHours: nextHours });
  };

  const invalidHomeHourDays = value.defaultHours.filter(
    (h) => h.enabled && String(h.startTime).slice(0, 5) >= String(h.endTime).slice(0, 5),
  );

  return (
    <div className="space-y-5 pt-4 border-t border-border">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Home className="size-4 text-primary" aria-hidden="true" />
            <span>Domicílio e In-Loco</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Tabela de deslocamento e horários padrão. Profissionais podem sobrescrever em Agenda → Profissionais.
          </p>
        </div>
      </div>

      {/* Modelo de precificação */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="hs-pricing-model" className="text-xs font-semibold">
            Modelo de Cobrança
          </Label>
          <Select
            value={value.pricingModel}
            onValueChange={(val) => patch({ pricingModel: val as HomeServicePricingModel })}
          >
            <SelectTrigger id="hs-pricing-model" className="h-11 min-h-11 text-sm focus-visible:ring-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="fixed">Taxa fixa de deslocamento</SelectItem>
              <SelectItem value="free_radius_plus_per_km">Raio gratuito + valor por km</SelectItem>
              <SelectItem value="distance_zones">Faixas de distância / zonas</SelectItem>
              <SelectItem value="quote">Sob consulta no atendimento</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="hs-max-radius" className="text-xs font-semibold">
            Raio Máximo (km)
          </Label>
          <Input
            id="hs-max-radius"
            type="number"
            min={0}
            step="0.5"
            value={value.maxRadiusKm ?? ""}
            onChange={(e) =>
              patch({
                maxRadiusKm: e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
              })
            }
            placeholder="Ilimitado"
            className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">Isenção acima de</Label>
          <CurrencyField
            value={value.minOrderFreeCents ?? 0}
            onChange={(cents) => patch({ minOrderFreeCents: cents > 0 ? cents : null })}
            className="h-11 min-h-11 text-sm font-mono"
          />
        </div>
      </div>

      {/* Valores base / km */}
      {value.pricingModel !== "distance_zones" && value.pricingModel !== "quote" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Taxa Base</Label>
            <CurrencyField
              value={value.baseFeeCents}
              onChange={(cents) => patch({ baseFeeCents: Math.max(0, cents) })}
              className="h-11 min-h-11 text-sm font-mono"
            />
          </div>

          {value.pricingModel === "free_radius_plus_per_km" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="hs-free-radius" className="text-xs font-semibold">
                  Raio Gratuito (km)
                </Label>
                <Input
                  id="hs-free-radius"
                  type="number"
                  min={0}
                  step="0.5"
                  value={value.freeRadiusKm}
                  onChange={(e) =>
                    patch({ freeRadiusKm: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Adicional por km</Label>
                <CurrencyField
                  value={value.perKmCents}
                  onChange={(cents) => patch({ perKmCents: Math.max(0, cents) })}
                  className="h-11 min-h-11 text-sm font-mono"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Faixas de distância */}
      {value.pricingModel === "distance_zones" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <MapPin className="size-4 text-primary" aria-hidden="true" />
            <span>Faixas de Distância</span>
          </div>

          {value.zones.length > 0 && (
            <div className="divide-y divide-border rounded-lg border border-border">
              {value.zones.map((zone) => (
                <div
                  key={zone.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="font-semibold text-foreground truncate">{zone.label}</span>
                    <span className="font-mono text-muted-foreground">até {zone.maxKm} km</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-foreground">
                      R$ {(zone.feeCents / 100).toFixed(2).replace(".", ",")}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeZone(zone.id)}
                      aria-label={`Remover faixa ${zone.label}`}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="hs-zone-label" className="text-xs font-medium">
                Nome da faixa
              </Label>
              <Input
                id="hs-zone-label"
                value={newZoneLabel}
                onChange={(e) => setNewZoneLabel(e.target.value)}
                placeholder="Ex: Centro / Bairro próximo"
                className="h-11 min-h-11 text-sm focus-visible:ring-2"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hs-zone-km" className="text-xs font-medium">
                Até (km)
              </Label>
              <Input
                id="hs-zone-km"
                type="number"
                min={0.5}
                step="0.5"
                value={newZoneMaxKm}
                onChange={(e) => setNewZoneMaxKm(e.target.value)}
                placeholder="5"
                className="h-11 min-h-11 text-sm font-mono focus-visible:ring-2"
              />
            </div>
            <div className="flex gap-2 items-end">
              <div className="space-y-1 flex-1 min-w-0">
                <Label className="text-xs font-medium">Taxa</Label>
                <CurrencyField
                  value={newZoneFeeCents}
                  onChange={setNewZoneFeeCents}
                  className="h-11 min-h-11 text-sm font-mono"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={addZone}
                aria-label="Adicionar faixa"
                className="h-11 min-h-11 px-3 shrink-0 focus-visible:ring-2"
              >
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Grade semanal padrão de domicílio */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Clock className="size-4 text-primary" aria-hidden="true" />
            <span>Horário Padrão de Domicílio</span>
          </div>
          {invalidHomeHourDays.length > 0 && (
            <span className="text-xs font-medium text-destructive">
              Horário inválido: início deve ser antes do término
            </span>
          )}
        </div>

        <div className="divide-y divide-border rounded-lg border border-border">
          {HOME_SERVICE_WEEKDAYS.map((day) => {
            const slot = value.defaultHours.find((h) => h.dayOfWeek === day.dayOfWeek) ?? {
              dayOfWeek: day.dayOfWeek,
              enabled: false,
              startTime: "08:00",
              endTime: "18:00",
            };
            return (
              <div
                key={day.dayOfWeek}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Switch
                    checked={slot.enabled}
                    onCheckedChange={(enabled) => updateHour(day.dayOfWeek, { enabled })}
                    aria-label={`Atender a domicílio ${day.label}`}
                  />
                  <span className="text-xs font-semibold text-foreground w-20">
                    {day.label}
                  </span>
                </div>

                {slot.enabled ? (
                  <div className="flex items-center gap-2">
                    <Input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) => updateHour(day.dayOfWeek, { startTime: e.target.value })}
                      aria-label={`Início ${day.label}`}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-28 text-xs font-mono focus-visible:ring-2"
                    />
                    <span className="text-xs text-muted-foreground">até</span>
                    <Input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) => updateHour(day.dayOfWeek, { endTime: e.target.value })}
                      aria-label={`Término ${day.label}`}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-28 text-xs font-mono focus-visible:ring-2"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Indisponível</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
