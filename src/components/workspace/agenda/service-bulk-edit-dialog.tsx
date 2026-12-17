import { useState, useEffect } from "react";
import { Loader2, SlidersHorizontal, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import { Badge } from "@/components/ui/badge";

export interface ResourceOption {
  id: string;
  name: string;
  resource_type?: string;
  status?: string;
}

export interface BulkEditFieldsPayload {
  category?: string;
  modality?: "in_store" | "at_home" | "online";
  gender_target?: string;
  duration_minutes?: number;
  allows_overbooking?: boolean;
  price_adjustment_type?: "percent" | "fixed_cents" | "set_cents";
  price_adjustment_value?: number;
}

export interface BulkAssignResourcesPayload {
  resource_ids: string[];
  resource_mode: "add" | "replace" | "remove";
}

interface ServiceBulkEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab: "fields" | "resources";
  selectedCount: number;
  resources: ResourceOption[];
  isSubmitting: boolean;
  onApplyFields: (patch: BulkEditFieldsPayload) => Promise<void>;
  onApplyResources: (payload: BulkAssignResourcesPayload) => Promise<void>;
}

const CATEGORY_OPTIONS = [
  { value: "__keep__", label: "Manter atual" },
  { value: "geral", label: "Geral" },
  { value: "barbearia", label: "Barbearias" },
  { value: "salao_cabelo", label: "Salão & Cabelo" },
  { value: "unhas_manicure", label: "Unhas & Manicure" },
  { value: "estetica_massagem", label: "Estética & Massagem" },
  { value: "saude_fisioterapia", label: "Saúde & Fisioterapia" },
  { value: "pet_shop", label: "Pet Shop & Banho" },
  { value: "personal_fitness", label: "Personal & Aulas" },
  { value: "automotivo", label: "Automotivo" },
  { value: "tecnologia", label: "Tecnologia & TI" },
  { value: "consultoria", label: "Consultoria" },
];

export function ServiceBulkEditDialog({
  open,
  onOpenChange,
  initialTab,
  selectedCount,
  resources,
  isSubmitting,
  onApplyFields,
  onApplyResources,
}: ServiceBulkEditDialogProps) {
  const [activeTab, setActiveTab] = useState<"fields" | "resources">(initialTab);

  // Fields state
  const [category, setCategory] = useState("__keep__");
  const [modality, setModality] = useState("__keep__");
  const [genderTarget, setGenderTarget] = useState("__keep__");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [overbookingMode, setOverbookingMode] = useState("__keep__");
  const [priceMode, setPriceMode] = useState<"none" | "percent" | "set_cents">("none");
  const [percentDelta, setPercentDelta] = useState("10");
  const [fixedPriceCents, setFixedPriceCents] = useState<number>(0);

  // Resources state
  const [resourceMode, setResourceMode] = useState<"add" | "replace" | "remove">("add");
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setCategory("__keep__");
      setModality("__keep__");
      setGenderTarget("__keep__");
      setDurationMinutes("");
      setOverbookingMode("__keep__");
      setPriceMode("none");
      setPercentDelta("10");
      setFixedPriceCents(0);
      setResourceMode("add");
      setSelectedResourceIds([]);
    }
  }, [open, initialTab]);

  const toggleResource = (id: string) => {
    setSelectedResourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveFields = async () => {
    const patch: BulkEditFieldsPayload = {};
    if (category !== "__keep__") patch.category = category;
    if (modality !== "__keep__") patch.modality = modality as "in_store" | "at_home" | "online";
    if (genderTarget !== "__keep__") patch.gender_target = genderTarget;
    if (durationMinutes.trim()) {
      const parsed = Number(durationMinutes);
      if (Number.isFinite(parsed) && parsed >= 5) {
        patch.duration_minutes = Math.round(parsed);
      }
    }
    if (overbookingMode !== "__keep__") {
      patch.allows_overbooking = overbookingMode === "allow";
    }
    if (priceMode === "percent") {
      const pct = Number(percentDelta.replace(",", "."));
      if (Number.isFinite(pct) && pct !== 0) {
        patch.price_adjustment_type = "percent";
        patch.price_adjustment_value = pct;
      }
    } else if (priceMode === "set_cents") {
      patch.price_adjustment_type = "set_cents";
      patch.price_adjustment_value = Math.max(0, fixedPriceCents);
    }

    if (Object.keys(patch).length === 0) {
      onOpenChange(false);
      return;
    }

    await onApplyFields(patch);
  };

  const handleSaveResources = async () => {
    await onApplyResources({
      resource_ids: selectedResourceIds,
      resource_mode: resourceMode,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-foreground">
            Edição em Lote ({selectedCount} {selectedCount === 1 ? "serviço" : "serviços"})
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Aplique alterações simultâneas apenas nos campos que desejar modificar.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "fields" | "resources")}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2 h-11 p-1 bg-muted/60 rounded-lg">
            <TabsTrigger value="fields" className="text-xs font-semibold gap-2 rounded-md">
              <SlidersHorizontal className="size-3.5" />
              Campos & Preço
            </TabsTrigger>
            <TabsTrigger value="resources" className="text-xs font-semibold gap-2 rounded-md">
              <Users className="size-3.5" />
              Profissionais & Espaços
            </TabsTrigger>
          </TabsList>

          <TabsContent value="fields" className="space-y-4 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Categoria</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Modalidade</Label>
                <Select value={modality} onValueChange={setModality}>
                  <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__keep__" className="text-xs">Manter atual</SelectItem>
                    <SelectItem value="in_store" className="text-xs">Presencial na Loja</SelectItem>
                    <SelectItem value="at_home" className="text-xs">Em Domicílio</SelectItem>
                    <SelectItem value="online" className="text-xs">Online / Remoto</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Público-alvo</Label>
                <Select value={genderTarget} onValueChange={setGenderTarget}>
                  <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__keep__" className="text-xs">Manter atual</SelectItem>
                    <SelectItem value="todos" className="text-xs">Todos (Unissex)</SelectItem>
                    <SelectItem value="masculino" className="text-xs">Masculino</SelectItem>
                    <SelectItem value="feminino" className="text-xs">Feminino</SelectItem>
                    <SelectItem value="infantil" className="text-xs">Infantil</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bulk-duration" className="text-xs font-semibold">
                  Duração (minutos)
                </Label>
                <Input
                  id="bulk-duration"
                  type="number"
                  min={5}
                  max={1440}
                  placeholder="Manter atual"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="h-11 sm:h-10 text-xs font-mono rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Encaixe Simultâneo (Overbooking)</Label>
              <Select value={overbookingMode} onValueChange={setOverbookingMode}>
                <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__keep__" className="text-xs">Manter atual</SelectItem>
                  <SelectItem value="allow" className="text-xs">Permitir encaixes simultâneos</SelectItem>
                  <SelectItem value="deny" className="text-xs">Bloquear encaixes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 rounded-xl border border-border/60 bg-muted/30 p-3">
              <Label className="text-xs font-semibold">Ajuste de Preço</Label>
              <Select
                value={priceMode}
                onValueChange={(v) => setPriceMode(v as "none" | "percent" | "set_cents")}
              >
                <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-xs">Não alterar preços</SelectItem>
                  <SelectItem value="percent" className="text-xs">Reajuste percentual (%)</SelectItem>
                  <SelectItem value="set_cents" className="text-xs">Definir mesmo preço fixo (R$)</SelectItem>
                </SelectContent>
              </Select>

              {priceMode === "percent" && (
                <div className="space-y-1 pt-1">
                  <Label htmlFor="bulk-price-pct" className="text-xs text-muted-foreground">
                    Percentual (use negativo para desconto, ex: -10 ou 15)
                  </Label>
                  <Input
                    id="bulk-price-pct"
                    type="number"
                    step="0.5"
                    value={percentDelta}
                    onChange={(e) => setPercentDelta(e.target.value)}
                    className="h-11 sm:h-10 text-xs font-mono rounded-lg bg-background"
                  />
                </div>
              )}

              {priceMode === "set_cents" && (
                <div className="space-y-1 pt-1">
                  <Label className="text-xs text-muted-foreground">Novo valor para todos</Label>
                  <CurrencyField
                    value={fixedPriceCents}
                    onChange={(cents) => setFixedPriceCents(cents ?? 0)}
                    className="h-11 sm:h-10 text-xs font-mono rounded-lg bg-background"
                  />
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
                className="h-11 min-h-11 sm:h-10 sm:min-h-0 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveFields}
                disabled={isSubmitting}
                className="h-11 min-h-11 sm:h-10 sm:min-h-0 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSubmitting && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />}
                Aplicar Alterações
              </Button>
            </DialogFooter>
          </TabsContent>

          <TabsContent value="resources" className="space-y-4 pt-3">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Operação nos vínculos</Label>
              <Select
                value={resourceMode}
                onValueChange={(v) => setResourceMode(v as "add" | "replace" | "remove")}
              >
                <SelectTrigger className="h-11 sm:h-10 text-xs rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="add" className="text-xs">Adicionar aos vínculos existentes</SelectItem>
                  <SelectItem value="replace" className="text-xs">Substituir todos os vínculos</SelectItem>
                  <SelectItem value="remove" className="text-xs">Remover dos serviços selecionados</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {resources.length === 0 ? (
              <div className="rounded-xl border border-border/60 bg-muted/30 p-4 text-center text-xs text-muted-foreground">
                Nenhum profissional ou espaço cadastrado em Agenda &gt; Profissionais e Espaços.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border border-border/60 p-3">
                {resources.map((res) => {
                  const checked = selectedResourceIds.includes(res.id);
                  return (
                    <label
                      key={res.id}
                      className="flex items-center justify-between gap-3 rounded-lg p-2 hover:bg-muted/50 cursor-pointer min-h-11"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleResource(res.id)}
                          aria-label={`Selecionar ${res.name}`}
                        />
                        <span className="text-xs font-medium text-foreground break-words">
                          {res.name}
                        </span>
                      </div>
                      <Badge variant="secondary" className="text-xs shrink-0">
                        {res.resource_type === "room"
                          ? "Sala"
                          : res.resource_type === "equipment"
                            ? "Equipamento"
                            : "Profissional"}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            )}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
                className="h-11 min-h-11 sm:h-10 sm:min-h-0 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveResources}
                disabled={
                  isSubmitting ||
                  (resourceMode !== "replace" && selectedResourceIds.length === 0)
                }
                className="h-11 min-h-11 sm:h-10 sm:min-h-0 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSubmitting && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />}
                Aplicar Vínculos
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
