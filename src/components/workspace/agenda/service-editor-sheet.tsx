import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Boxes,
  Check,
  FileSignature,
  Globe,
  HelpCircle,
  Home,
  Loader2,
  PackagePlus,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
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
import { resolveBookingDepositCents } from "@/lib/billing-recurrence";
import { BookingDepositGuaranteeCard } from "@/components/booking/BookingDepositGuaranteeCard";
import { cn } from "@/lib/utils";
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

export interface ServiceAddonDraft {
  id: string;
  title: string;
  price_cents: number;
  duration_minutes: number;
  is_required: boolean;
}

export interface ServiceEditorFormState {
  id?: string;
  title: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
  compare_at_cents: number | null;
  requires_deposit: boolean;
  deposit_cents: number | null;
  deposit_percent: number | null;
  category: string;
  gender_target: string;
  modality: "in_store" | "at_home" | "online";
  allowed_modalities?: Array<"in_store" | "at_home" | "online">;
  image_url: string | null;
  gallery_urls: string[];
  video_url: string;
  status: "active" | "archived";
  included_items: string[];
  tags: string[];
  buffer_minutes_before: number;
  buffer_minutes_after: number;
  allows_overbooking: boolean;
  travel_fee_cents: number;
  travel_fee_per_km_cents: number;
  travel_radius_km: number | null;
  home_service_notes: string;
  warranty_enabled: boolean;
  warranty_days: number | null;
  warranty_terms: string;
  insurance_included: boolean;
  insurance_details: string;
  contract_template_id: string | null;
  requires_contract_signature: boolean;
  consent_required: boolean;
  addons: ServiceAddonDraft[];
  linked_product_ids: string[];
  is_composite: boolean;
  pre_service_checklist: string[];
  post_service_checklist: string[];
  return_cycle_days: number | null;
  publish_to_storefront: boolean;
  publish_to_marketplace: boolean;
  publish_to_app: boolean;
  seo_title: string;
  seo_description: string;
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
  compare_at_cents: null,
  requires_deposit: false,
  deposit_cents: null,
  deposit_percent: null,
  category: "geral",
  gender_target: "todos",
  modality: "in_store",
  allowed_modalities: ["in_store"],
  image_url: null,
  gallery_urls: [],
  video_url: "",
  status: "active",
  included_items: [],
  tags: [],
  buffer_minutes_before: 0,
  buffer_minutes_after: 0,
  allows_overbooking: false,
  travel_fee_cents: 0,
  travel_fee_per_km_cents: 0,
  travel_radius_km: null,
  home_service_notes: "",
  warranty_enabled: false,
  warranty_days: null,
  warranty_terms: "",
  insurance_included: false,
  insurance_details: "",
  contract_template_id: null,
  requires_contract_signature: false,
  consent_required: false,
  addons: [],
  linked_product_ids: [],
  is_composite: false,
  pre_service_checklist: [],
  post_service_checklist: [],
  return_cycle_days: null,
  publish_to_storefront: true,
  publish_to_marketplace: false,
  publish_to_app: true,
  seo_title: "",
  seo_description: "",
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
  storeProducts?: any[];
  contractTemplates?: any[];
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
  { value: "manutencao_reparos", label: "Manutenção & Reparos" },
  { value: "limpeza_diarista", label: "Limpeza & Higienização" },
  { value: "eventos_foto", label: "Eventos & Fotografia" },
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
  storeProducts = [],
  contractTemplates = [],
  isSaving,
  onSave,
}: ServiceEditorSheetProps) {
  const [newIncludedItem, setNewIncludedItem] = useState("");
  const [newTag, setNewTag] = useState("");
  const [newGalleryUrl, setNewGalleryUrl] = useState("");
  const [newPreCheck, setNewPreCheck] = useState("");
  const [newPostCheck, setNewPostCheck] = useState("");

  // Composição (Insumo OU Produto do catálogo)
  const [materialSource, setMaterialSource] = useState<"supply" | "product">("supply");
  const [selectedSupplyId, setSelectedSupplyId] = useState("");
  const [selectedMaterialProductId, setSelectedMaterialProductId] = useState("");
  const [materialQty, setMaterialQty] = useState("1");
  const [materialUnit, setMaterialUnit] = useState("un");
  const [materialCostCents, setMaterialCostCents] = useState<number>(0);

  // Adicionais pagos (Upsell)
  const [addonTitle, setAddonTitle] = useState("");
  const [addonPriceCents, setAddonPriceCents] = useState(0);
  const [addonDuration, setAddonDuration] = useState(0);
  const [addonRequired, setAddonRequired] = useState(false);

  const totalMaterialsCostCents = materials.reduce(
    (acc, m) => acc + Math.round(m.cost_cents * m.quantity),
    0,
  );
  const grossProfitCents = Math.max(0, form.price_cents - totalMaterialsCostCents);
  const marginPct =
    form.price_cents > 0 ? Math.round((grossProfitCents / form.price_cents) * 100) : 0;
  const discountPct =
    form.compare_at_cents && form.compare_at_cents > form.price_cents
      ? Math.round(((form.compare_at_cents - form.price_cents) / form.compare_at_cents) * 100)
      : 0;

  const addChip = (
    key: "included_items" | "tags" | "pre_service_checklist" | "post_service_checklist",
    value: string,
    reset: (v: string) => void,
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (form[key].includes(trimmed)) {
      reset("");
      return;
    }
    onFormChange((prev) => ({ ...prev, [key]: [...prev[key], trimmed] }));
    reset("");
  };

  const removeChip = (
    key: "included_items" | "tags" | "pre_service_checklist" | "post_service_checklist",
    item: string,
  ) => {
    onFormChange((prev) => ({ ...prev, [key]: prev[key].filter((x) => x !== item) }));
  };

  const handleAddGalleryUrl = () => {
    const url = newGalleryUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      toast.error("Informe uma URL válida iniciando com http:// ou https://.");
      return;
    }
    if (!form.gallery_urls.includes(url)) {
      onFormChange((prev) => ({ ...prev, gallery_urls: [...prev.gallery_urls, url] }));
    }
    setNewGalleryUrl("");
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

  const toggleLinkedProduct = (productId: string) => {
    onFormChange((prev) => {
      const exists = prev.linked_product_ids.includes(productId);
      return {
        ...prev,
        linked_product_ids: exists
          ? prev.linked_product_ids.filter((id) => id !== productId)
          : [...prev.linked_product_ids, productId],
      };
    });
  };

  const handleAddMaterial = () => {
    const qty = Number(materialQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Informe uma quantidade válida.");
      return;
    }
    if (materialSource === "supply") {
      if (!selectedSupplyId) {
        toast.error("Selecione um insumo do almoxarifado.");
        return;
      }
      const supply = storeSupplies.find((s) => s.id === selectedSupplyId);
      if (!supply) return;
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
    } else {
      if (!selectedMaterialProductId) {
        toast.error("Selecione um produto do catálogo.");
        return;
      }
      const prod = storeProducts.find((p) => p.id === selectedMaterialProductId);
      if (!prod) return;
      onMaterialsChange((prev) => [
        ...prev,
        {
          id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          product_id: prod.id,
          name: prod.title || prod.name,
          quantity: qty,
          unit: materialUnit || "un",
          cost_cents: materialCostCents,
        },
      ]);
      setSelectedMaterialProductId("");
    }
    setMaterialQty("1");
    setMaterialUnit("un");
    setMaterialCostCents(0);
    onFormChange((prev) => ({ ...prev, is_composite: true }));
  };

  const handleAddAddon = () => {
    const title = addonTitle.trim();
    if (!title) {
      toast.error("Informe o nome do adicional.");
      return;
    }
    onFormChange((prev) => ({
      ...prev,
      addons: [
        ...prev.addons,
        {
          id: `add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          price_cents: Math.max(0, addonPriceCents),
          duration_minutes: Math.max(0, addonDuration),
          is_required: addonRequired,
        },
      ],
    }));
    setAddonTitle("");
    setAddonPriceCents(0);
    setAddonDuration(0);
    setAddonRequired(false);
  };

  return (
    <SheetPage
      open={open}
      onOpenChange={onOpenChange}
      title={form.id ? "Editar Serviço" : "Novo Serviço"}
      description="Editor completo: mídia, domicílio, insumos/produtos, adicionais, contratos, garantia, seguro e SEO."
    >
      <TooltipProvider delayDuration={200}>
        <div className="space-y-4 p-1 pb-24">
          <Tabs defaultValue="cadastro" className="w-full">
            <TabsList className="flex flex-nowrap overflow-x-auto no-scrollbar justify-start w-full h-auto min-h-11 p-1 bg-muted/60 rounded-lg mb-4 gap-1">
              <TabsTrigger value="cadastro" className="rounded-md font-semibold text-xs shrink-0">
                Cadastro & Mídia
              </TabsTrigger>
              <TabsTrigger value="operacao" className="rounded-md font-semibold text-xs shrink-0">
                Preço & Domicílio
              </TabsTrigger>
              <TabsTrigger value="equipe" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <Users className="size-3.5" aria-hidden="true" />
                Equipe ({form.resource_ids.length})
              </TabsTrigger>
              <TabsTrigger value="insumos" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <Boxes className="size-3.5" aria-hidden="true" />
                Composto ({materials.length})
              </TabsTrigger>
              <TabsTrigger value="adicionais" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <PackagePlus className="size-3.5" aria-hidden="true" />
                Adicionais ({form.addons.length + form.linked_product_ids.length})
              </TabsTrigger>
              <TabsTrigger value="protecao" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Contrato & Garantia
              </TabsTrigger>
              <TabsTrigger value="canais" className="rounded-md font-semibold text-xs gap-2 shrink-0">
                <Globe className="size-3.5" aria-hidden="true" />
                Canais & SEO
              </TabsTrigger>
            </TabsList>

            {/* ABA 1: CADASTRO & MÍDIA */}
            <TabsContent value="cadastro" className="space-y-4 pt-1">
              <div className="space-y-2">
                <Label htmlFor="service-title" className="text-xs font-bold text-foreground">
                  Título do Serviço *
                </Label>
                <Input
                  id="service-title"
                  placeholder="Ex: Corte Degradê + Barba, Instalação Split 12000 BTUs..."
                  value={form.title}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, title: e.target.value }))}
                  className="rounded-lg h-11 min-h-11 text-base sm:text-sm focus-visible:ring-2"
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="service-desc" className="text-xs font-bold text-foreground">
                  Descrição Completa
                </Label>
                <Textarea
                  id="service-desc"
                  placeholder="Descreva escopo, etapas, diferenciais e o que o cliente recebe..."
                  rows={3}
                  value={form.description}
                  onChange={(e) => onFormChange((prev) => ({ ...prev, description: e.target.value }))}
                  className="rounded-lg text-base sm:text-sm resize-none focus-visible:ring-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Categoria</Label>
                  <Select value={form.category} onValueChange={(val) => onFormChange((prev) => ({ ...prev, category: val }))}>
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Modalidade Principal *</Label>
                  <Select
                    value={form.modality}
                    onValueChange={(val) => {
                      const nextMod = val as "in_store" | "at_home" | "online";
                      onFormChange((prev) => {
                        const currentAllowed = prev.allowed_modalities?.length
                          ? prev.allowed_modalities
                          : [prev.modality];
                        const nextAllowed = currentAllowed.includes(nextMod)
                          ? currentAllowed
                          : [...currentAllowed, nextMod];
                        return { ...prev, modality: nextMod, allowed_modalities: nextAllowed };
                      });
                    }}
                  >
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in_store" className="text-xs">Presencial na Loja</SelectItem>
                      <SelectItem value="at_home" className="text-xs">Atendimento em Domicílio</SelectItem>
                      <SelectItem value="online" className="text-xs">Online / Teleatendimento</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label className="text-xs font-bold text-foreground">Modalidades Aceitas</Label>
                  <div className="flex flex-wrap gap-3">
                    {(
                      [
                        { id: "in_store", label: "Presencial" },
                        { id: "at_home", label: "Domicílio / In-Loco" },
                        { id: "online", label: "Online" },
                      ] as const
                    ).map((opt) => {
                      const list = form.allowed_modalities?.length
                        ? form.allowed_modalities
                        : [form.modality];
                      const checked = list.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className="inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg border border-border bg-card text-xs font-medium cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) => {
                              onFormChange((prev) => {
                                const prevList = prev.allowed_modalities?.length
                                  ? prev.allowed_modalities
                                  : [prev.modality];
                                const nextList = val
                                  ? Array.from(new Set([...prevList, opt.id]))
                                  : prevList.filter((m) => m !== opt.id);
                                return {
                                  ...prev,
                                  allowed_modalities: nextList.length > 0 ? nextList : [prev.modality],
                                };
                              });
                            }}
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Público / Alvo</Label>
                  <Select value={form.gender_target} onValueChange={(val) => onFormChange((prev) => ({ ...prev, gender_target: val }))}>
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2">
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
                  <Select value={form.status} onValueChange={(val) => onFormChange((prev) => ({ ...prev, status: val as "active" | "archived" }))}>
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2">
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
              <div className="space-y-2 border-t border-border pt-4">
                <Label htmlFor="included-item-input" className="text-xs font-bold text-foreground">
                  Itens Inclusos no Atendimento
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="included-item-input"
                    placeholder="Ex: Lavagem capilar, Diagnóstico técnico..."
                    value={newIncludedItem}
                    onChange={(e) => setNewIncludedItem(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addChip("included_items", newIncludedItem, setNewIncludedItem);
                      }
                    }}
                    className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => addChip("included_items", newIncludedItem, setNewIncludedItem)}
                    className="h-11 min-h-11 px-3 text-xs font-semibold shrink-0 focus-visible:ring-2"
                  >
                    <Plus className="size-3.5 mr-1" /> Adicionar
                  </Button>
                </div>
                {form.included_items.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.included_items.map((item) => (
                      <Badge key={item} variant="secondary" className="gap-2 py-1 px-3 text-xs font-medium">
                        <Check className="size-3 text-success shrink-0" />
                        <span>{item}</span>
                        <button type="button" onClick={() => removeChip("included_items", item)} aria-label={`Remover ${item}`} className="ml-1 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {/* Tags */}
              <div className="space-y-2 border-t border-border pt-4">
                <Label htmlFor="service-tag-input" className="text-xs font-bold text-foreground">
                  Palavras-chave / Tags de Busca
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="service-tag-input"
                    placeholder="Ex: rapido, premium, garantia, urgente..."
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addChip("tags", newTag, setNewTag);
                      }
                    }}
                    className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                  />
                  <Button type="button" variant="outline" onClick={() => addChip("tags", newTag, setNewTag)} className="h-11 min-h-11 px-3 text-xs font-semibold shrink-0 focus-visible:ring-2">
                    <Plus className="size-3.5 mr-1" /> Adicionar
                  </Button>
                </div>
                {form.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="gap-2 py-1 px-3 text-xs">
                        <span>{tag}</span>
                        <button type="button" onClick={() => removeChip("tags", tag)} aria-label={`Remover tag ${tag}`} className="hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {/* Capa + Galeria + Vídeo */}
              <div className="space-y-3 border-t border-border pt-4">
                <Label className="text-xs font-bold text-foreground">Foto Principal (Capa)</Label>
                <ImageUpload
                  value={form.image_url}
                  onChange={(url) => onFormChange((prev) => ({ ...prev, image_url: url }))}
                  aspectPreset="widescreen"
                  bucket="cms-media"
                  helperText="Upload com recorte panorâmico para exibição na página de agendamento"
                />

                <div className="space-y-2 pt-2">
                  <Label htmlFor="service-gallery-url" className="text-xs font-bold text-foreground">
                    Galeria Extra (URLs HTTPS)
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="service-gallery-url"
                      type="url"
                      placeholder="https://..."
                      value={newGalleryUrl}
                      onChange={(e) => setNewGalleryUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddGalleryUrl();
                        }
                      }}
                      className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                    />
                    <Button type="button" variant="outline" onClick={handleAddGalleryUrl} className="h-11 min-h-11 px-3 text-xs font-semibold shrink-0 focus-visible:ring-2">
                      Adicionar
                    </Button>
                  </div>
                  {form.gallery_urls.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {form.gallery_urls.map((url) => (
                        <div key={url} className="relative rounded-lg border border-border overflow-hidden aspect-video bg-muted">
                          <img src={url} alt="Foto da galeria" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => onFormChange((prev) => ({ ...prev, gallery_urls: prev.gallery_urls.filter((u) => u !== url) }))}
                            aria-label="Remover foto da galeria"
                            className="absolute top-1 right-1 size-11 rounded-full bg-background/90 text-foreground flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2">
                  <Label htmlFor="service-video-url" className="text-xs font-bold text-foreground inline-flex items-center gap-2">
                    <Video className="size-3.5 text-primary" aria-hidden="true" />
                    Vídeo Demonstrativo (URL opcional)
                  </Label>
                  <Input
                    id="service-video-url"
                    type="url"
                    placeholder="https://youtube.com/... ou link direto .mp4"
                    value={form.video_url}
                    onChange={(e) => onFormChange((prev) => ({ ...prev, video_url: e.target.value }))}
                    className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                  />
                </div>
              </div>
            </TabsContent>

            {/* ABA 2: PREÇO, SINAL, AGENDA & DOMICÍLIO */}
            <TabsContent value="operacao" className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Preço (R$) *</Label>
                  <CurrencyField
                    value={form.price_cents}
                    onChange={(cents) => onFormChange((prev) => ({ ...prev, price_cents: Math.max(0, cents ?? 0) }))}
                    className="rounded-lg h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <Label className="text-xs font-bold text-foreground">Preço De (riscado)</Label>
                    {discountPct > 0 && <Badge variant="secondary" className="text-xs font-mono">-{discountPct}%</Badge>}
                  </div>
                  <CurrencyField
                    value={form.compare_at_cents ?? 0}
                    onChange={(cents) => onFormChange((prev) => ({ ...prev, compare_at_cents: cents && cents > 0 ? cents : null }))}
                    className="rounded-lg h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="service-duration" className="text-xs font-bold text-foreground">Duração (min) *</Label>
                  <NumericField
                    id="service-duration"
                    min={5}
                    max={1440}
                    step={5}
                    fallbackValue={5}
                    value={form.duration_minutes}
                    onChange={(val) => onFormChange((prev) => ({ ...prev, duration_minutes: val }))}
                    className="rounded-lg h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
                  />
                </div>
              </div>

              {/* Sinal / Depósito */}
              <div className="space-y-3 border-t border-border pt-4">
                <label htmlFor="requires-deposit" className="flex min-h-11 items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Exigir Sinal na Reserva</span>
                    <span className="text-xs text-muted-foreground block">Cobra entrada antecipada para reduzir faltas (no-show).</span>
                  </div>
                  <Switch
                    id="requires-deposit"
                    checked={form.requires_deposit}
                    onCheckedChange={(checked) => onFormChange((prev) => ({ ...prev, requires_deposit: checked }))}
                  />
                </label>
                {form.requires_deposit && (() => {
                  const previewDeposit = resolveBookingDepositCents({
                    priceCents: Number(form.price_cents || 0),
                    requiresDeposit: true,
                    depositCents: form.deposit_cents,
                    depositPercent: form.deposit_percent,
                  });
                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label className="text-xs font-semibold">Sinal Fixo (R$)</Label>
                          <CurrencyField
                            value={form.deposit_cents ?? 0}
                            onChange={(cents) => onFormChange((prev) => ({ ...prev, deposit_cents: cents && cents > 0 ? cents : null }))}
                            className="h-11 min-h-11 text-xs font-mono rounded-lg focus-visible:ring-2"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="deposit-percent" className="text-xs font-semibold">Ou Percentual (%)</Label>
                          <Input
                            id="deposit-percent"
                            type="number"
                            min={0}
                            max={100}
                            step="1"
                            value={form.deposit_percent ?? ""}
                            onChange={(e) => onFormChange((prev) => ({ ...prev, deposit_percent: e.target.value ? Math.min(100, Math.max(0, Number(e.target.value))) : null }))}
                            placeholder="Ex: 30"
                            className="h-11 min-h-11 text-base sm:text-sm font-mono rounded-lg focus-visible:ring-2"
                          />
                        </div>
                      </div>
                      {previewDeposit.requiresDeposit && (
                        <BookingDepositGuaranteeCard
                          serviceTitle={form.title || "Serviço selecionado"}
                          clientName="Cliente"
                          scheduleLabel="Amanhã, 10:00"
                          depositCents={previewDeposit.depositCents}
                          balanceCents={previewDeposit.balanceCents}
                          stage="awaiting_deposit"
                          isPreview
                        />
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Buffers & Encaixe */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-border pt-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="buffer-before" className="text-xs font-bold text-foreground">Preparo Antes (min)</Label>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <HelpCircle className="size-3.5 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs text-xs">Tempo reservado antes do atendimento para preparação.</TooltipContent>
                    </Tooltip>
                  </div>
                  <Input
                    id="buffer-before"
                    type="number"
                    min={0}
                    max={240}
                    value={form.buffer_minutes_before}
                    onChange={(e) => onFormChange((prev) => ({ ...prev, buffer_minutes_before: Math.max(0, Number(e.target.value) || 0) }))}
                    className="rounded-lg h-11 min-h-11 text-base sm:text-sm font-mono focus-visible:ring-2"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="buffer-after" className="text-xs font-bold text-foreground">Intervalo Depois (min)</Label>
                  <Input
                    id="buffer-after"
                    type="number"
                    min={0}
                    max={240}
                    value={form.buffer_minutes_after}
                    onChange={(e) => onFormChange((prev) => ({ ...prev, buffer_minutes_after: Math.max(0, Number(e.target.value) || 0) }))}
                    className="rounded-lg h-11 min-h-11 text-base sm:text-sm font-mono focus-visible:ring-2"
                  />
                </div>
              </div>

              <label htmlFor="allows-overbooking" className="flex min-h-11 items-center justify-between gap-3 cursor-pointer border-t border-border pt-3">
                <div>
                  <span className="text-xs font-bold text-foreground block">Permitir Encaixe Simultâneo</span>
                  <span className="text-xs text-muted-foreground block">Autoriza múltiplos agendamentos no mesmo horário.</span>
                </div>
                <Switch
                  id="allows-overbooking"
                  checked={form.allows_overbooking}
                  onCheckedChange={(checked) => onFormChange((prev) => ({ ...prev, allows_overbooking: checked }))}
                />
              </label>

              {/* Atendimento a Domicílio */}
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center gap-2">
                  <Home className="size-4 text-primary" aria-hidden="true" />
                  <h4 className="text-xs font-bold text-foreground">Atendimento a Domicílio & Deslocamento</h4>
                  {(form.modality === "at_home" || form.allowed_modalities?.includes("at_home")) && (
                    <Badge variant="default" className="text-xs">Ativo</Badge>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Taxa Fixa (R$)</Label>
                    <CurrencyField
                      value={form.travel_fee_cents}
                      onChange={(cents) => onFormChange((prev) => ({ ...prev, travel_fee_cents: Math.max(0, cents ?? 0) }))}
                      className="h-11 min-h-11 text-xs font-mono rounded-lg focus-visible:ring-2"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Adicional por km (R$)</Label>
                    <CurrencyField
                      value={form.travel_fee_per_km_cents}
                      onChange={(cents) => onFormChange((prev) => ({ ...prev, travel_fee_per_km_cents: Math.max(0, cents ?? 0) }))}
                      className="h-11 min-h-11 text-xs font-mono rounded-lg focus-visible:ring-2"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="travel-radius" className="text-xs font-semibold">Raio Máximo (km)</Label>
                    <Input
                      id="travel-radius"
                      type="number"
                      min={0}
                      max={2000}
                      value={form.travel_radius_km ?? ""}
                      onChange={(e) => onFormChange((prev) => ({ ...prev, travel_radius_km: e.target.value ? Math.max(0, Number(e.target.value)) : null }))}
                      placeholder="Ex: 25"
                      className="h-11 min-h-11 text-base sm:text-sm font-mono rounded-lg focus-visible:ring-2"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="home-service-notes" className="text-xs font-semibold">Instruções de Acesso / Local</Label>
                  <Input
                    id="home-service-notes"
                    placeholder="Ex: Necessário ponto de energia 220V e local para estacionar."
                    value={form.home_service_notes}
                    onChange={(e) => onFormChange((prev) => ({ ...prev, home_service_notes: e.target.value }))}
                    className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                  />
                </div>
              </div>

              {/* Comissão Padrão ERP */}
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground">Regra Padrão de Comissão</Label>
                  <Badge variant="outline" className="text-xs">Salva no ERP</Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select value={form.default_commission_type} onValueChange={(val) => onFormChange((prev) => ({ ...prev, default_commission_type: val as "percent" | "fixed" }))}>
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2"><SelectValue /></SelectTrigger>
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
                    onChange={(e) => onFormChange((prev) => ({ ...prev, default_commission_value: Math.max(0, Number(e.target.value) || 0) }))}
                    placeholder={form.default_commission_type === "percent" ? "Ex: 30" : "Ex: 25.00"}
                    className="rounded-lg h-11 min-h-11 text-base sm:text-sm font-mono focus-visible:ring-2"
                  />
                  <Select value={form.default_commission_base} onValueChange={(val) => onFormChange((prev) => ({ ...prev, default_commission_base: val as "gross" | "net" }))}>
                    <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs focus-visible:ring-2"><SelectValue /></SelectTrigger>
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
                  <h4 className="text-xs font-bold text-foreground">Profissionais e Espaços Habilitados</h4>
                  <p className="text-xs text-muted-foreground">Selecione quem pode executar ou quais salas são exigidas.</p>
                </div>
                <Button asChild variant="outline" size="sm" className="h-11 min-h-11 text-xs font-semibold shrink-0 focus-visible:ring-2">
                  <Link to="/workspace/agenda/recursos">Gerenciar Equipe</Link>
                </Button>
              </div>
              {resources.length === 0 ? (
                <div className="rounded-lg border border-border bg-muted/20 p-6 text-center space-y-1">
                  <p className="text-xs font-semibold text-foreground">Nenhum profissional ou espaço cadastrado</p>
                  <p className="text-xs text-muted-foreground">Cadastre profissionais, salas ou equipamentos para vincular a este serviço.</p>
                </div>
              ) : (
                <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
                  {resources.map((res) => (
                    <label key={res.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/30 cursor-pointer min-h-11">
                      <div className="flex items-center gap-3 min-w-0">
                        <Checkbox checked={form.resource_ids.includes(res.id)} onCheckedChange={() => toggleResource(res.id)} aria-label={`Vincular ${res.name}`} />
                        <span className="text-xs font-semibold text-foreground break-words">{res.name}</span>
                      </div>
                      <Badge variant="secondary" className="text-xs shrink-0">
                        {res.resource_type === "room" ? "Sala" : res.resource_type === "equipment" ? "Equipamento" : "Profissional"}
                      </Badge>
                    </label>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* ABA 4: SERVIÇO COMPOSTO & CONSUMO (INSUMOS + PRODUTOS DO CATÁLOGO) */}
            <TabsContent value="insumos" className="space-y-4 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-muted/40 rounded-lg text-xs">
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Preço</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">{formatMoney(form.price_cents)}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Custo Materiais</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">{formatMoney(totalMaterialsCostCents)}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Lucro Bruto</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">{formatMoney(grossProfitCents)}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground font-semibold block">Margem</span>
                  <Badge variant="secondary" className="font-mono tabular-nums text-xs mt-1">{marginPct}%</Badge>
                </div>
              </div>

              <label htmlFor="is-composite" className="flex min-h-11 items-center justify-between gap-3 cursor-pointer border-b border-border pb-3">
                <div>
                  <span className="text-xs font-bold text-foreground block">Serviço Composto (Baixa Automática)</span>
                  <span className="text-xs text-muted-foreground block">Desconta insumos e/ou produtos consumidos ao concluir o atendimento.</span>
                </div>
                <Switch
                  id="is-composite"
                  checked={form.is_composite}
                  onCheckedChange={(checked) => onFormChange((prev) => ({ ...prev, is_composite: checked }))}
                />
              </label>

              <div className="space-y-3">
                <div className="flex gap-2">
                  <Button type="button" variant={materialSource === "supply" ? "default" : "outline"} size="sm" onClick={() => setMaterialSource("supply")} className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:ring-2">
                    Insumo do Almoxarifado
                  </Button>
                  <Button type="button" variant={materialSource === "product" ? "default" : "outline"} size="sm" onClick={() => setMaterialSource("product")} className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:ring-2">
                    Produto do Catálogo
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5 space-y-1">
                    <Label className="text-xs font-semibold">
                      {materialSource === "supply" ? "Insumo" : "Produto Consumido"}
                    </Label>
                    {materialSource === "supply" ? (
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
                        <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2"><SelectValue placeholder="Selecionar insumo..." /></SelectTrigger>
                        <SelectContent className="max-h-56">
                          {storeSupplies.map((s) => (
                            <SelectItem key={s.id} value={s.id} className="text-xs">
                              {s.name} ({s.stock_on_hand} {s.unit} · {formatMoney(s.cost_cents_per_unit)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Select
                        value={selectedMaterialProductId}
                        onValueChange={(val) => {
                          setSelectedMaterialProductId(val);
                          const p = storeProducts.find((x) => x.id === val);
                          if (p) {
                            setMaterialUnit("un");
                            setMaterialCostCents(Number(p.price_cents || 0));
                          }
                        }}
                      >
                        <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2"><SelectValue placeholder="Selecionar produto..." /></SelectTrigger>
                        <SelectContent className="max-h-56">
                          {storeProducts.map((p) => (
                            <SelectItem key={p.id} value={p.id} className="text-xs">
                              {p.title || p.name} ({formatMoney(p.price_cents || 0)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-xs font-semibold">Qtd ({materialUnit})</Label>
                    <Input type="number" step="any" min="0.001" value={materialQty} onChange={(e) => setMaterialQty(e.target.value)} className="h-11 min-h-11 text-base sm:text-sm rounded-lg font-mono focus-visible:ring-2" />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-xs font-semibold">Custo Unit.</Label>
                    <CurrencyField value={materialCostCents} onChange={(c) => setMaterialCostCents(Math.max(0, c ?? 0))} className="h-11 min-h-11 text-xs rounded-lg font-mono focus-visible:ring-2" />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="button" onClick={handleAddMaterial} className="h-11 min-h-11 w-full rounded-lg text-xs font-bold focus-visible:ring-2">
                      Incluir
                    </Button>
                  </div>
                </div>
              </div>

              {materials.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">Nenhum material ou produto de consumo vinculado.</p>
              ) : (
                <div className="rounded-lg border border-border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Item</TableHead>
                        <TableHead className="text-xs text-center">Origem</TableHead>
                        <TableHead className="text-xs text-center">Qtd</TableHead>
                        <TableHead className="text-xs text-right">Total</TableHead>
                        <TableHead className="w-12" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {materials.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="text-xs font-medium">{m.name}</TableCell>
                          <TableCell className="text-xs text-center">
                            <Badge variant="outline" className="text-xs">{m.product_id ? "Produto" : "Insumo"}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-center font-mono tabular-nums">{m.quantity} {m.unit}</TableCell>
                          <TableCell className="text-xs text-right font-mono tabular-nums font-bold">{formatMoney(Math.round(m.cost_cents * m.quantity))}</TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remover ${m.name}`}
                              className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                              onClick={() => onMaterialsChange((prev) => prev.filter((x) => x.id !== m.id))}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            {/* ABA 5: ADICIONAIS PAGOS (UPSELL) & PRODUTOS VINCULADOS */}
            <TabsContent value="adicionais" className="space-y-5 pt-1">
              <div className="space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-foreground">Adicionais Pagos (Upsell no Agendamento)</h4>
                  <p className="text-xs text-muted-foreground">Ex: Hidratação Express, Retirada de material antigo, Hora extra.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-5 space-y-1">
                    <Label htmlFor="addon-title" className="text-xs font-semibold">Nome do Adicional</Label>
                    <Input id="addon-title" value={addonTitle} onChange={(e) => setAddonTitle(e.target.value)} placeholder="Ex: Hidratação express" className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2" />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <Label className="text-xs font-semibold">Preço (+R$)</Label>
                    <CurrencyField value={addonPriceCents} onChange={(c) => setAddonPriceCents(Math.max(0, c ?? 0))} className="h-11 min-h-11 text-xs font-mono rounded-lg focus-visible:ring-2" />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor="addon-duration" className="text-xs font-semibold">+Min</Label>
                    <Input id="addon-duration" type="number" min={0} max={480} value={addonDuration} onChange={(e) => setAddonDuration(Math.max(0, Number(e.target.value) || 0))} className="h-11 min-h-11 text-base sm:text-sm font-mono rounded-lg focus-visible:ring-2" />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="button" onClick={handleAddAddon} className="h-11 min-h-11 w-full rounded-lg text-xs font-bold focus-visible:ring-2">
                      Adicionar
                    </Button>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer min-h-9">
                  <Checkbox checked={addonRequired} onCheckedChange={(v) => setAddonRequired(Boolean(v))} />
                  <span>Obrigatório no checkout</span>
                </label>

                {form.addons.length > 0 && (
                  <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
                    {form.addons.map((addon) => (
                      <div key={addon.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{addon.title}</p>
                          <p className="text-muted-foreground font-mono">
                            +{formatMoney(addon.price_cents)}{addon.duration_minutes > 0 ? ` · +${addon.duration_minutes} min` : ""}{addon.is_required ? " · Obrigatório" : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover adicional ${addon.title}`}
                          onClick={() => onFormChange((prev) => ({ ...prev, addons: prev.addons.filter((a) => a.id !== addon.id) }))}
                          className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Produtos Recomendados / Homecare */}
              <div className="space-y-3 border-t border-border pt-4">
                <div>
                  <h4 className="text-xs font-bold text-foreground">Produtos Relacionados (Venda Conjunta / Homecare)</h4>
                  <p className="text-xs text-muted-foreground">Produtos exibidos como sugestão junto a este serviço.</p>
                </div>
                {storeProducts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum produto cadastrado no catálogo da loja.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {storeProducts.slice(0, 60).map((prod) => {
                      const active = form.linked_product_ids.includes(prod.id);
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => toggleLinkedProduct(prod.id)}
                          className={cn(
                            "inline-flex items-center gap-2 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {active && <Check className="size-3.5" aria-hidden="true" />}
                          <span>{prod.title || prod.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* ABA 6: CONTRATOS, GARANTIA, SEGURO & CHECKLISTS */}
            <TabsContent value="protecao" className="space-y-4 pt-1">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <FileSignature className="size-4 text-primary" aria-hidden="true" />
                  <h4 className="text-xs font-bold text-foreground">Contrato & Termo de Consentimento</h4>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Modelo de Contrato Vinculado</Label>
                  <Select
                    value={form.contract_template_id || "none"}
                    onValueChange={(val) => onFormChange((prev) => ({ ...prev, contract_template_id: val === "none" ? null : val }))}
                  >
                    <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2">
                      <SelectValue placeholder="Nenhum contrato vinculado" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      <SelectItem value="none" className="text-xs">Nenhum contrato vinculado</SelectItem>
                      {contractTemplates.map((tpl) => (
                        <SelectItem key={tpl.id} value={tpl.id} className="text-xs">{tpl.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label htmlFor="requires-signature" className="flex min-h-11 items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs font-semibold text-foreground">Exigir assinatura digital</span>
                    <Switch id="requires-signature" checked={form.requires_contract_signature} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, requires_contract_signature: v }))} />
                  </label>
                  <label htmlFor="consent-required" className="flex min-h-11 items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs font-semibold text-foreground">Exigir termo de ciência/consentimento</span>
                    <Switch id="consent-required" checked={form.consent_required} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, consent_required: v }))} />
                  </label>
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <label htmlFor="warranty-enabled" className="flex min-h-11 items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Oferece Garantia de Serviço</span>
                    <span className="text-xs text-muted-foreground block">Exibe selo de garantia e condições de retrabalho ao cliente.</span>
                  </div>
                  <Switch id="warranty-enabled" checked={form.warranty_enabled} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, warranty_enabled: v }))} />
                </label>
                {form.warranty_enabled && (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="warranty-days" className="text-xs font-semibold">Prazo de Garantia (dias)</Label>
                      <Input id="warranty-days" type="number" min={1} max={3650} value={form.warranty_days ?? ""} onChange={(e) => onFormChange((prev) => ({ ...prev, warranty_days: e.target.value ? Math.max(0, Number(e.target.value)) : null }))} placeholder="Ex: 90" className="h-11 min-h-11 text-base sm:text-sm font-mono rounded-lg focus-visible:ring-2" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="warranty-terms" className="text-xs font-semibold">Termos da Garantia</Label>
                      <Textarea id="warranty-terms" rows={2} value={form.warranty_terms} onChange={(e) => onFormChange((prev) => ({ ...prev, warranty_terms: e.target.value }))} placeholder="Descreva cobertura, exclusões e prazo de acionamento." className="rounded-lg text-base sm:text-sm resize-none focus-visible:ring-2" />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <label htmlFor="insurance-included" className="flex min-h-11 items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Cobertura / Seguro Incluso</span>
                    <span className="text-xs text-muted-foreground block">Responsabilidade civil, seguro contra danos ou proteção de equipamentos.</span>
                  </div>
                  <Switch id="insurance-included" checked={form.insurance_included} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, insurance_included: v }))} />
                </label>
                {form.insurance_included && (
                  <Input
                    placeholder="Ex: Seguro RC até R$ 50.000 para danos durante a execução"
                    value={form.insurance_details}
                    onChange={(e) => onFormChange((prev) => ({ ...prev, insurance_details: e.target.value }))}
                    className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-border pt-4">
                <div className="space-y-2">
                  <Label htmlFor="pre-check" className="text-xs font-bold text-foreground">Checklist Pré-Atendimento</Label>
                  <div className="flex gap-2">
                    <Input id="pre-check" value={newPreCheck} onChange={(e) => setNewPreCheck(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addChip("pre_service_checklist", newPreCheck, setNewPreCheck); } }} placeholder="Ex: Confirmar alergias" className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2" />
                    <Button type="button" variant="outline" onClick={() => addChip("pre_service_checklist", newPreCheck, setNewPreCheck)} className="h-11 min-h-11 px-3 text-xs shrink-0 focus-visible:ring-2"><Plus className="size-4" /></Button>
                  </div>
                  {form.pre_service_checklist.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.pre_service_checklist.map((item) => (
                        <Badge key={item} variant="secondary" className="gap-2 text-xs">
                          {item}
                          <button type="button" onClick={() => removeChip("pre_service_checklist", item)} aria-label={`Remover ${item}`} className="rounded-sm hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="post-check" className="text-xs font-bold text-foreground">Checklist Pós-Atendimento</Label>
                  <div className="flex gap-2">
                    <Input id="post-check" value={newPostCheck} onChange={(e) => setNewPostCheck(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addChip("post_service_checklist", newPostCheck, setNewPostCheck); } }} placeholder="Ex: Enviar cuidados" className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2" />
                    <Button type="button" variant="outline" onClick={() => addChip("post_service_checklist", newPostCheck, setNewPostCheck)} className="h-11 min-h-11 px-3 text-xs shrink-0 focus-visible:ring-2"><Plus className="size-4" /></Button>
                  </div>
                  {form.post_service_checklist.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.post_service_checklist.map((item) => (
                        <Badge key={item} variant="secondary" className="gap-2 text-xs">
                          {item}
                          <button type="button" onClick={() => removeChip("post_service_checklist", item)} aria-label={`Remover ${item}`} className="rounded-sm hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <div className="space-y-2">
                  <Label htmlFor="return-cycle" className="text-xs font-bold text-foreground">Ciclo de Retorno Recomendado (dias)</Label>
                  <Input id="return-cycle" type="number" min={0} max={730} value={form.return_cycle_days ?? ""} onChange={(e) => onFormChange((prev) => ({ ...prev, return_cycle_days: e.target.value ? Math.max(0, Number(e.target.value)) : null }))} placeholder="Ex: 30" className="h-11 min-h-11 text-base sm:text-sm font-mono rounded-lg sm:w-44 focus-visible:ring-2" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pre-care" className="text-xs font-bold text-foreground">Orientações Pré/Pós-Atendimento</Label>
                  <Textarea id="pre-care" rows={2} value={form.guidelines} onChange={(e) => onFormChange((prev) => ({ ...prev, guidelines: e.target.value }))} placeholder="Ex: Chegar com 5 minutos de antecedência..." className="rounded-lg text-base sm:text-sm resize-none focus-visible:ring-2" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cancel-policy" className="text-xs font-bold text-foreground">Política de Cancelamento e Pontualidade</Label>
                  <Textarea id="cancel-policy" rows={2} value={form.cancellation_policy} onChange={(e) => onFormChange((prev) => ({ ...prev, cancellation_policy: e.target.value }))} placeholder="Ex: Reagendamento sem custo até 2h antes." className="rounded-lg text-base sm:text-sm resize-none focus-visible:ring-2" />
                </div>
              </div>
            </TabsContent>

            {/* ABA 7: CANAIS DE PUBLICAÇÃO & SEO */}
            <TabsContent value="canais" className="space-y-4 pt-1">
              <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
                <label htmlFor="pub-storefront" className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Vitrine Online da Loja</span>
                    <span className="text-xs text-muted-foreground block">Permite agendamento direto na página pública da empresa.</span>
                  </div>
                  <Switch id="pub-storefront" checked={form.publish_to_storefront} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, publish_to_storefront: v }))} />
                </label>
                <label htmlFor="pub-marketplace" className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Marketplace Regional (Classificados de Serviços)</span>
                    <span className="text-xs text-muted-foreground block">Publica este serviço na busca regional para novos clientes.</span>
                  </div>
                  <Switch id="pub-marketplace" checked={form.publish_to_marketplace} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, publish_to_marketplace: v }))} />
                </label>
                <label htmlFor="pub-app" className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-foreground block">App Oficial / PWA</span>
                    <span className="text-xs text-muted-foreground block">Exibe o serviço no aplicativo de marca própria.</span>
                  </div>
                  <Switch id="pub-app" checked={form.publish_to_app} onCheckedChange={(v) => onFormChange((prev) => ({ ...prev, publish_to_app: v }))} />
                </label>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <div className="space-y-2">
                  <Label htmlFor="seo-title" className="text-xs font-bold text-foreground">Título SEO</Label>
                  <Input id="seo-title" maxLength={70} value={form.seo_title} onChange={(e) => onFormChange((prev) => ({ ...prev, seo_title: e.target.value }))} placeholder={form.title || "Título exibido no Google"} className="h-11 min-h-11 text-base sm:text-sm rounded-lg focus-visible:ring-2" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="seo-desc" className="text-xs font-bold text-foreground">Descrição SEO</Label>
                  <Textarea id="seo-desc" maxLength={160} rows={2} value={form.seo_description} onChange={(e) => onFormChange((prev) => ({ ...prev, seo_description: e.target.value }))} placeholder={form.description || "Resumo exibido nos resultados de busca"} className="rounded-lg text-base sm:text-sm resize-none focus-visible:ring-2" />
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                  <p className="text-xs font-semibold text-primary truncate">{form.seo_title || form.title || "Título do Serviço"}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{form.seo_description || form.description || "Adicione uma descrição para melhorar a indexação nos buscadores."}</p>
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-11 min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2">
              Cancelar
            </Button>
            <Button type="button" onClick={onSave} disabled={isSaving || !form.title.trim()} className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 min-w-36 focus-visible:ring-2">
              {isSaving ? (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="size-4" />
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
