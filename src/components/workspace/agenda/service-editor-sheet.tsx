import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Boxes, Check, HelpCircle, Loader2, Plus, Save, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { SheetPage } from "@/components/ui/sheet-page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { ImageUpload } from "@/components/ui/image-upload";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import type { ResourceOption } from "./service-bulk-edit-dialog";

export interface ServiceMaterialDraft {
  id: string;
  supply_id?: string;
  product_id?: string;
  name: string;
  quantity: number;
  unit: string;
  cost_cents: number;
}

export interface ServiceEditorFormState {
  id?: string;
  title: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
  category: string;
  gender_target: string;
  modality: "in_store" | "at_home" | "online";
  image_url: string | null;
  status: "active" | "archived";
  included_items: string[];
  buffer_minutes_before: number;
  buffer_minutes_after: number;
  allows_overbooking: boolean;
  guidelines: string;
  cancellation_policy: string;
  resource_ids: string[];
  default_commission_type: "percent" | "fixed";
  default_commission_value: number;
  default_commission_base: "gross" | "net";
}

export const INITIAL_SERVICE_FORM: ServiceEditorFormState = {
  title: "",
  description: "",
  duration_minutes: 30,
  price_cents: 5000,
  category: "geral",
  gender_target: "todos",
  modality: "in_store",
  image_url: null,
  status: "active",
  included_items: [],
  buffer_minutes_before: 0,
  buffer_minutes_after: 0,
  allows_overbooking: false,
  guidelines: "",
  cancellation_policy: "",
  resource_ids: [],
  default_commission_type: "percent",
  default_commission_value: 0,
  default_commission_base: "gross",
};

interface ServiceEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: ServiceEditorFormState;
  onFormChange: (updater: (prev: ServiceEditorFormState) => ServiceEditorFormState) => void;
  materials: ServiceMaterialDraft[];
  onMaterialsChange: (updater: (prev: ServiceMaterialDraft[]) => ServiceMaterialDraft[]) => void;
  resources: ResourceOption[];
  storeSupplies: any[];
  isSaving: boolean;
  onSave: () => void;
}

const CATEGORY_OPTIONS = [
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

export function ServiceEditorSheet({
  open,
  onOpenChange,
  form,
  onFormChange,
  materials,
  onMaterialsChange,
  resources,
  storeSupplies,
  isSaving,
  onSave,
}: ServiceEditorSheetProps) {
  const [newIncludedItem, setNewIncludedItem] = useState("");
  const [selectedSupplyId, setSelectedSupplyId] = useState("");
  const [materialQty, setMaterialQty] = useState("1");
  const [materialUnit, setMaterialUnit] = useState("un");
  const [materialCostCents, setMaterialCostCents] = useState<number>(0);

  const totalMaterialsCostCents = materials.reduce(
    (acc, m) => acc + Math.round(m.cost_cents * m.quantity),
    0,
  );
  const grossProfitCents = Math.max(0, form.price_cents - totalMaterialsCostCents);
  const marginPct =
    form.price_cents > 0 ? Math.round((grossProfitCents / form.price_cents) * 100) : 0;

  const handleAddIncludedItem = () => {
    const trimmed = newIncludedItem.trim();
    if (!trimmed) return;
    if (form.included_items.includes(trimmed)) {
      setNewIncludedItem("");
      return;
    }
    onFormChange((prev) => ({
      ...prev,
      included_items: [...prev.included_items, trimmed],
    }));
    setNewIncludedItem("");
  };

  const handleRemoveIncludedItem = (item: string) => {
    onFormChange((prev) => ({
      ...prev,
      included_items: prev.included_items.filter((x) => x !== item),
    }));
  };

  const toggleResource = (resourceId: string) => {
    onFormChange((prev) => {
      const exists = prev.resource_ids.includes(resourceId);
      return {
        ...prev,
        resource_ids: exists
          ? prev.resource_ids.filter((id) => id !== resourceId)
          : [...prev.resource_ids, resourceId],
      };
    });
  };

  const handleAddSupplyMaterial = () => {
    if (!selectedSupplyId) {
      toast.error("Selecione um insumo do estoque.");
      return;
    }
    const supply = storeSupplies.find((s) => s.id === selectedSupplyId);
    if (!supply) {
      toast.error("Insumo não encontrado.");
      return;
    }
    const qty = Number(materialQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Informe uma quantidade válida.");
      return;
    }

    onMaterialsChange((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        supply_id: supply.id,
        name: supply.name,
        quantity: qty,
        unit: materialUnit || supply.unit || "un",
        cost_cents: materialCostCents,
      },
    ]);

    setSelectedSupplyId("");
    setMaterialQty("1");
    setMaterialUnit("un");
    setMaterialCostCents(0);
  };

  return (
    <SheetPage
      open={open}
      onOpenChange={onOpenChange}
      title={form.id ? "Editar Serviço" : "Novo Serviço"}
      description="Configure os parâmetros de agendamento, equipe vinculada, insumos e políticas."
    >
      <TooltipProvider delayDuration={200}>
        <div className="space-y-4 p-1 pb-20">
          <Tabs defaultValue="cadastro" className="w-full">
            <TabsList className="flex flex-nowrap overflow-x-auto no-scrollbar justify-start w-full h-auto min-h-11 p-1 bg-muted/60 rounded-lg mb-4 gap-1">
              <TabsTrigger value="cadastro" className="rounded-md font-semibold text-xs shrink-0">
                Cadastro
              </TabsTrigger>
              <TabsTrigger value="operacao" className="rounded-md font-semibold text-xs shrink-0">
                Agenda & Comissão
              </TabsTrigger>
              <TabsTrigger value="equipe" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <Users className="size-3.5" />
                Equipe ({form.resource_ids.length})
              </TabsTrigger>
              <TabsTrigger value="insumos" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <Boxes className="size-3.5" />
                Insumos ({materials.length})
              </TabsTrigger>
              <TabsTrigger value="cuidados" className="rounded-md font-semibold text-xs shrink-0">
                Políticas
              </TabsTrigger>
            </TabsList>

            {/* ABA 1: CADASTRO */}
            <TabsContent value="cadastro" className="space-y-4 pt-1">
              <div className="space-y-2">
                <Label htmlFor="service-title" className="text-xs font-bold text-foreground">
                  Título do Serviço *
                </Label>
                <Input
                  id="service-title"
                  placeholder="Ex: Corte Degradê + Barba, Limpeza de Pele..."
                  value={form.title}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, title: e.target.value }))}
                  className="rounded-lg h-11 sm:h-10 text-xs"
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="service-desc" className="text-xs font-bold text-foreground">
                  Descrição / Detalhes
                </Label>
                <Textarea
                  id="service-desc"
                  placeholder="Descreva o que está incluso no atendimento..."
                  rows={3}
                  value={form.description}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, description: e.target.value }))}
                  className="rounded-lg text-xs resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Categoria</Label>
                  <Select
                    value={form.category}
                    onValueChange={(val) => onFormChange((prev) => ({ ...prev, category: val }))}
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs">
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
                  <Label className="text-xs font-bold text-foreground">Modalidade *</Label>
                  <Select
                    value={form.modality}
                    onValueChange={(val) =>
                      onFormChange((prev) => ({
                        ...prev,
                        modality: val as "in_store" | "at_home" | "online",
                      }))
                    }
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in_store" className="text-xs">Presencial na Loja</SelectItem>
                      <SelectItem value="at_home" className="text-xs">Atendimento em Domicílio</SelectItem>
                      <SelectItem value="online" className="text-xs">Online / Teleatendimento</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Público / Alvo</Label>
                  <Select
                    value={form.gender_target}
                    onValueChange={(val) => onFormChange((prev) => ({ ...prev, gender_target: val }))}
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos" className="text-xs">Todos (Unissex)</SelectItem>
                      <SelectItem value="masculino" className="text-xs">Masculino</SelectItem>
                      <SelectItem value="feminino" className="text-xs">Feminino</SelectItem>
                      <SelectItem value="infantil" className="text-xs">Infantil</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Status de Exibição</Label>
                  <Select
                    value={form.status}
                    onValueChange={(val) =>
                      onFormChange((prev) => ({ ...prev, status: val as "active" | "archived" }))
                    }
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active" className="text-xs font-semibold">Ativo na Agenda</SelectItem>
                      <SelectItem value="archived" className="text-xs text-muted-foreground">Arquivado / Oculto</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Itens Inclusos */}
              <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3">
                <Label htmlFor="included-item-input" className="text-xs font-bold text-foreground">
                  Itens Inclusos no Atendimento
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="included-item-input"
                    placeholder="Ex: Lavagem capilar, Finalização com pomada..."
                    value={newIncludedItem}
                    onChange={(e) => setNewIncludedItem(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddIncludedItem();
                      }
                    }}
                    className="h-11 sm:h-9 text-xs rounded-lg bg-background"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddIncludedItem}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5 mr-1" />
                    Adicionar
                  </Button>
                </div>

                {form.included_items.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.included_items.map((item) => (
                      <Badge
                        key={item}
                        variant="secondary"
                        className="gap-2 py-1 px-3 text-xs font-medium"
                      >
                        <Check className="size-3 text-success shrink-0" />
                        <span>{item}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveIncludedItem(item)}
                          aria-label={`Remover ${item}`}
                          className="ml-1 rounded-full hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <Label className="text-xs font-bold text-foreground">Foto Ilustrativa do Serviço</Label>
                <ImageUpload
                  value={form.image_url}
                  onChange={(url) => onFormChange((prev) => ({ ...prev, image_url: url }))}
                  aspectPreset="widescreen"
                  bucket="cms-media"
                  helperText="Upload com recorte panorâmico para exibição na página de agendamento"
                />
              </div>
            </TabsContent>

            {/* ABA 2: AGENDA, PREÇO & COMISSÃO */}
            <TabsContent value="operacao" className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Preço do Serviço (R$) *</Label>
                  <CurrencyField
                    value={form.price_cents}
                    onChange={(cents) =>
                      onFormChange((prev) => ({ ...prev, price_cents: Math.max(0, cents ?? 0) }))
                    }
                    className="rounded-lg h-11 sm:h-10 text-xs font-mono"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="service-duration" className="text-xs font-bold text-foreground">
                    Duração (minutos) *
                  </Label>
                  <NumericField
                    id="service-duration"
                    min={5}
                    max={1440}
                    step={5}
                    fallbackValue={5}
                    value={form.duration_minutes}
                    onChange={(val) =>
                      onFormChange((prev) => ({
                        ...prev,
                        duration_minutes: val,
                      }))
                    }
                    className="rounded-lg h-11 sm:h-10 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="buffer-before" className="text-xs font-bold text-foreground">
                      Preparo Antes (min)
                    </Label>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <HelpCircle className="size-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs text-xs">
                        Tempo reservado antes do atendimento para preparação de sala ou equipamento.
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <Input
                    id="buffer-before"
                    type="number"
                    min={0}
                    max={240}
                    value={form.buffer_minutes_before}
                    onChange={(e) =>
                      onFormChange((prev) => ({
                        ...prev,
                        buffer_minutes_before: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="rounded-lg h-11 sm:h-10 text-xs font-mono"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="buffer-after" className="text-xs font-bold text-foreground">
                      Intervalo Depois (min)
                    </Label>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <HelpCircle className="size-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs text-xs">
                        Tempo de higienização ou descanso automático após finalizar este serviço.
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <Input
                    id="buffer-after"
                    type="number"
                    min={0}
                    max={240}
                    value={form.buffer_minutes_after}
                    onChange={(e) =>
                      onFormChange((prev) => ({
                        ...prev,
                        buffer_minutes_after: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="rounded-lg h-11 sm:h-10 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3">
                <div className="space-y-1">
                  <Label htmlFor="allows-overbooking" className="text-xs font-bold text-foreground">
                    Permitir Encaixe Simultâneo
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Autoriza múltiplos agendamentos no mesmo horário quando aplicável.
                  </p>
                </div>
                <Switch
                  id="allows-overbooking"
                  checked={form.allows_overbooking}
                  onCheckedChange={(checked) =>
                    onFormChange((prev) => ({ ...prev, allows_overbooking: checked }))
                  }
                />
              </div>

              {/* Comissão Padrão persistida em service_collaborator_splits */}
              <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground">
                    Regra Padrão de Comissão
                  </Label>
                  <Badge variant="outline" className="text-xs">
                    Salva no ERP
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select
                    value={form.default_commission_type}
                    onValueChange={(val) =>
                      onFormChange((prev) => ({
                        ...prev,
                        default_commission_type: val as "percent" | "fixed",
                      }))
                    }
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent" className="text-xs">Percentual (%)</SelectItem>
                      <SelectItem value="fixed" className="text-xs">Valor Fixo (R$)</SelectItem>
                    </SelectContent>
                  </Select>

                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.default_commission_value}
                    onChange={(e) =>
                      onFormChange((prev) => ({
                        ...prev,
                        default_commission_value: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    placeholder={form.default_commission_type === "percent" ? "Ex: 30" : "Ex: 25.00"}
                    className="rounded-lg h-11 sm:h-10 text-xs font-mono bg-background"
                  />

                  <Select
                    value={form.default_commission_base}
                    onValueChange={(val) =>
                      onFormChange((prev) => ({
                        ...prev,
                        default_commission_base: val as "gross" | "net",
                      }))
                    }
                  >
                    <SelectTrigger className="rounded-lg h-11 sm:h-10 text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gross" className="text-xs">Sobre Bruto</SelectItem>
                      <SelectItem value="net" className="text-xs">Sobre Líquido</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </TabsContent>

            {/* ABA 3: EQUIPE & ESPAÇOS */}
            <TabsContent value="equipe" className="space-y-4 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    Profissionais e Espaços Habilitados
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Selecione quem pode executar este procedimento ou quais salas são exigidas.
                  </p>
                </div>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 sm:h-8 sm:min-h-0 text-xs font-semibold shrink-0"
                >
                  <Link to="/workspace/agenda/recursos">Gerenciar Equipe</Link>
                </Button>
              </div>

              {resources.length === 0 ? (
                <div className="rounded-xl border border-border/60 bg-muted/20 p-6 text-center space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Nenhum profissional ou espaço cadastrado
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cadastre profissionais, salas ou equipamentos para vincular a este serviço.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {resources.map((res) => {
                    const checked = form.resource_ids.includes(res.id);
                    return (
                      <label
                        key={res.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3 hover:bg-muted/30 cursor-pointer min-h-11"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleResource(res.id)}
                            aria-label={`Vincular ${res.name}`}
                          />
                          <span className="text-xs font-semibold text-foreground break-words">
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
            </TabsContent>

            {/* ABA 4: INSUMOS & KIT */}
            <TabsContent value="insumos" className="space-y-4 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-muted/40 rounded-xl border border-border/50 text-xs">
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Preço</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                    {formatMoney(form.price_cents)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Insumos</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                    {formatMoney(totalMaterialsCostCents)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Lucro Bruto</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                    {formatMoney(grossProfitCents)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Margem</span>
                  <Badge variant="secondary" className="font-mono tabular-nums text-xs mt-1">
                    {marginPct}%
                  </Badge>
                </div>
              </div>

              <div className="p-3 bg-background rounded-xl border border-border/60 space-y-3">
                <span className="text-xs font-bold text-foreground block">
                  Vincular Insumo do Almoxarifado
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5 space-y-1">
                    <Label className="text-xs font-semibold">Insumo</Label>
                    <Select
                      value={selectedSupplyId}
                      onValueChange={(val) => {
                        setSelectedSupplyId(val);
                        const s = storeSupplies.find((x) => x.id === val);
                        if (s) {
                          setMaterialUnit(s.unit || "un");
                          setMaterialCostCents(Number(s.cost_cents_per_unit || 0));
                        }
                      }}
                    >
                      <SelectTrigger className="h-11 sm:h-9 text-xs rounded-lg">
                        <SelectValue placeholder="Selecionar do estoque..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-56">
                        {storeSupplies.map((s) => (
                          <SelectItem key={s.id} value={s.id} className="text-xs">
                            {s.name} ({s.stock_on_hand} {s.unit} • {formatMoney(s.cost_cents_per_unit)})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-xs font-semibold">Qtd ({materialUnit})</Label>
                    <Input
                      type="number"
                      step="any"
                      min="0.001"
                      value={materialQty}
                      onChange={(e) => setMaterialQty(e.target.value)}
                      className="h-11 sm:h-9 text-xs rounded-lg font-mono"
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-xs font-semibold">Custo Unit.</Label>
                    <CurrencyField
                      value={materialCostCents}
                      onChange={(c) => setMaterialCostCents(Math.max(0, c ?? 0))}
                      className="h-11 sm:h-9 text-xs rounded-lg font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddSupplyMaterial}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-full rounded-lg text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Incluir
                    </Button>
                  </div>
                </div>
              </div>

              {materials.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  Nenhum material vinculado a este procedimento.
                </p>
              ) : (
                <div className="rounded-xl border border-border/60 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Insumo</TableHead>
                        <TableHead className="text-xs text-center">Qtd</TableHead>
                        <TableHead className="text-xs text-right">Total</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {materials.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="text-xs font-medium">{m.name}</TableCell>
                          <TableCell className="text-xs text-center font-mono tabular-nums">
                            {m.quantity} {m.unit}
                          </TableCell>
                          <TableCell className="text-xs text-right font-mono tabular-nums font-bold">
                            {formatMoney(Math.round(m.cost_cents * m.quantity))}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remover ${m.name}`}
                              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                              onClick={() =>
                                onMaterialsChange((prev) => prev.filter((x) => x.id !== m.id))
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            {/* ABA 5: CUIDADOS & POLÍTICAS */}
            <TabsContent value="cuidados" className="space-y-4 pt-1">
              <div className="space-y-2">
                <Label htmlFor="pre-care" className="text-xs font-bold text-foreground">
                  Orientações e Cuidados (Pré/Pós-Atendimento)
                </Label>
                <Textarea
                  id="pre-care"
                  placeholder="Ex: Chegar com 5 minutos de antecedência. Evitar uso de ácidos 48h antes..."
                  rows={3}
                  value={form.guidelines}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, guidelines: e.target.value }))}
                  className="rounded-lg text-xs resize-none"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="cancel-policy" className="text-xs font-bold text-foreground">
                  Política de Cancelamento e Pontualidade
                </Label>
                <Textarea
                  id="cancel-policy"
                  placeholder="Ex: Tolerância máxima de 10 minutos. Reagendamentos permitidos com até 2h de antecedência."
                  rows={3}
                  value={form.cancellation_policy}
                  onChange={(e) =>
                    onFormChange((prev) => ({ ...prev, cancellation_policy: e.target.value }))
                  }
                  className="rounded-lg text-xs resize-none"
                />
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-3 pt-4 border-t border-border/40">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-11 min-h-11 sm:h-10 sm:min-h-0 rounded-lg text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={onSave}
              disabled={isSaving || !form.title.trim()}
              className="h-11 min-h-11 sm:h-10 sm:min-h-0 rounded-lg text-xs font-bold gap-2 min-w-32 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isSaving ? (
                <>
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="size-3.5" />
                  Salvar Serviço
                </>
              )}
            </Button>
          </div>
        </div>
      </TooltipProvider>
    </SheetPage>
  );
}
