import React, { useEffect, useState } from "react";
import { Building2, MapPin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  deleteStoreLocation,
  listStoreLocations,
  upsertStoreLocation,
} from "@/services/store-operations-setup.functions";
import { toast } from "sonner";

export function WorkspaceLocationsPanel() {
  const [locations, setLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("SC");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [zipcode, setZipcode] = useState("");
  const [acceptsPickup, setAcceptsPickup] = useState(true);
  const [acceptsDelivery, setAcceptsDelivery] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadLocations = async () => {
    try {
      const rows = await listStoreLocations();
      setLocations(rows || []);
    } catch (e: any) {
      toast.error(e?.message || "Erro ao carregar unidades.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  const handleAdd = async () => {
    if (!label.trim() || !city.trim()) {
      toast.error("Informe o nome da unidade e a cidade.");
      return;
    }
    setSaving(true);
    try {
      await upsertStoreLocation({
        data: {
          label: label.trim(),
          isPrimary: locations.length === 0,
          city: city.trim(),
          state: state.trim() || "SC",
          street: street.trim() || null,
          number: number.trim() || null,
          zipcode: zipcode.replace(/\D/g, "") || null,
          acceptsPickup,
          acceptsDelivery,
        },
      });
      setLabel("");
      setStreet("");
      setNumber("");
      setZipcode("");
      toast.success("Unidade salva com sucesso.");
      await loadLocations();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar unidade.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteStoreLocation({ data: { id } });
      toast.success("Unidade removida.");
      await loadLocations();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao remover unidade.");
    }
  };

  return (
    <div className="pt-6 border-t border-border/60 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="size-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">Unidades &amp; Filiais da Empresa</h3>
        </div>
        <Badge variant="outline" className="text-xs">
          {loading ? "..." : `${locations.length} unidade(s)`}
        </Badge>
      </div>

      {locations.length > 0 && (
        <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
          {locations.map((loc) => (
            <div key={loc.id} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <MapPin className="size-3.5 text-primary shrink-0" />
                  <span className="text-xs font-semibold text-foreground truncate">{loc.label}</span>
                  {loc.is_primary && <Badge variant="secondary" className="text-2xs">Matriz</Badge>}
                </div>
                <p className="text-2xs text-muted-foreground truncate">
                  {[loc.street, loc.number, loc.neighborhood, `${loc.city}/${loc.state}`]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              {!loc.is_primary && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(loc.id)}
                  aria-label={`Remover ${loc.label}`}
                  className="h-11 w-11 min-h-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Nome da filial (ex: Unidade Centro)"
          className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Cidade"
          className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={state}
          onChange={(e) => setState(e.target.value)}
          placeholder="UF (ex: SC)"
          maxLength={2}
          className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={street}
          onChange={(e) => setStreet(e.target.value)}
          placeholder="Logradouro"
          className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="Número"
          className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Input
          value={zipcode}
          onChange={(e) => setZipcode(e.target.value)}
          placeholder="CEP"
          className="h-11 min-h-11 rounded-xl text-sm font-mono focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
            <Switch checked={acceptsPickup} onCheckedChange={setAcceptsPickup} />
            <span>Retirada / Presencial</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
            <Switch checked={acceptsDelivery} onCheckedChange={setAcceptsDelivery} />
            <span>Delivery</span>
          </label>
        </div>

        <Button
          type="button"
          onClick={handleAdd}
          disabled={saving}
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-4" />
          <span>{saving ? "Salvando..." : "Adicionar Unidade"}</span>
        </Button>
      </div>
    </div>
  );
}
