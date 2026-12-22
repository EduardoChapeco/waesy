import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { Plus, Trash2, Edit2, Check, Layers, Sliders, DollarSign, AlertCircle } from 'lucide-react';
import { listOptionGroups, upsertOptionGroup, deleteOptionGroup, quickUpdateOptionValue } from "@/services/admin-catalog.functions";
import { listSupplies, listRecipes } from "@/services/gastronomy-supplies.functions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";

interface OptionItem {
 id?: string;
 name: string;
 price_cents: number;
 max_quantity_per_item?: number;
 is_default?: boolean;
 is_active: boolean;
 image_url?: string | null;
 supply_id?: string | null;
 recipe_id?: string | null;
 consume_quantity?: number;
 consume_unit?: string;
}

export function CatalogComplementsTab({ store }: { store?: any } = {}) {
 const semantics = getNicheSemantics(store);
 const isTourism = semantics.nicheId === "tourism";
 const isGastro = semantics.nicheId === "gastronomy";
 const isRetail = semantics.nicheId === "retail" || semantics.nicheId === "supermarket" || semantics.nicheId === "wholesale";
 const isServices = semantics.nicheId === "services";

 const tabTitle = semantics.modifiersLabel || "Grupos de Complementos & Adicionais";
 const tabSubtitle = isTourism
 ? "Crie opcionais e passeios adicionais (seguro viagem, transfers in/out, passeios guiados, regime de alimentação) vinculáveis aos pacotes e roteiros."
 : isGastro
 ? "Crie adicionais reutilizáveis (molhos, queijos extras, acompanhamentos, ponto da carne) vinculáveis a pratos do cardápio."
 : isRetail
 ? "Crie variações e personalizações (grades de cores/tamanhos, embalagens especiais) vinculáveis aos produtos."
 : isServices
 ? "Crie procedimentos extras e complementos de cuidado vinculáveis aos serviços."
 : "Crie opções adicionais e complementos reutilizáveis vinculáveis aos itens do catálogo.";

 const emptyText = isTourism
 ? "Cadastre opcionais para que os passageiros possam personalizar seus pacotes e viagens."
 : isGastro
 ? "Cadastre adicionais para que seus clientes possam personalizar pratos e lanches."
 : isRetail
 ? "Cadastre opções de grade ou personalizações para os produtos do catálogo."
 : "Cadastre opções adicionais para que seus clientes possam personalizar os itens.";

 const newGroupLabel = semantics.newModifierAction || "Novo Grupo de Complementos";

 const queryClient = useQueryClient();
 const [modalOpen, setModalOpen] = useState(false);
 const [editingGroup, setEditingGroup] = useState<any | null>(null);

 // Form states
 const [title, setTitle] = useState("");
 const [description, setDescription] = useState("");
 const [minSelection, setMinSelection] = useState(0);
 const [maxSelection, setMaxSelection] = useState(1);
 const [isRequired, setIsRequired] = useState(false);
 const [showBomFields, setShowBomFields] = useState(false);
 const [options, setOptions] = useState<OptionItem[]>([
 { name: "", price_cents: 0, max_quantity_per_item: 1, is_default: false, is_active: true, consume_quantity: 1, consume_unit: "un" },
 ]);

 const { data: groups = [], isLoading } = useQuery({
 queryKey: ["canonical-option-groups"],
 queryFn: () => listOptionGroups(),
 });

 const { data: suppliesList = [] } = useQuery({
 queryKey: ["catalog-options-supplies"],
 queryFn: () => listSupplies({ data: {} }).catch(() => []),
 enabled: modalOpen && showBomFields,
 staleTime: 120_000,
 });

 const { data: recipesList = [] } = useQuery({
 queryKey: ["catalog-options-recipes"],
 queryFn: () => listRecipes({ data: {} }).catch(() => []),
 enabled: modalOpen && showBomFields,
 staleTime: 120_000,
 });

 const quickToggleOptionMutation = useMutation({
 mutationFn: (vars: { id: string; is_active: boolean }) =>
 quickUpdateOptionValue({ data: vars }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["canonical-option-groups"] });
 toast.success("Disponibilidade do adicional atualizada.");
 },
 onError: (err: any) => toast.error(err?.message || "Erro ao alternar adicional."),
 });

 const saveMutation = useMutation({
 mutationFn: (payload: any) => upsertOptionGroup({ data: payload }),
 onSuccess: () => {
 toast.success("Grupo de adicionais salvo com sucesso!");
 queryClient.invalidateQueries({ queryKey: ["canonical-option-groups"] });
 setModalOpen(false);
 resetForm();
 },
 onError: (err: any) => {
 toast.error(err.message || "Erro ao salvar grupo de adicionais");
 },
 });

 const deleteMutation = useMutation({
 mutationFn: (id: string) => deleteOptionGroup({ data: { id } }),
 onSuccess: () => {
 toast.success("Grupo excluído com sucesso");
 queryClient.invalidateQueries({ queryKey: ["canonical-option-groups"] });
 },
 onError: (err: any) => {
 toast.error(err.message || "Erro ao excluir grupo");
 },
 });

 const resetForm = () => {
 setEditingGroup(null);
 setTitle("");
 setDescription("");
 setMinSelection(0);
 setMaxSelection(1);
 setIsRequired(false);
 setOptions([{ name: "", price_cents: 0, is_active: true }]);
 };

 const handleOpenNew = () => {
 resetForm();
 setModalOpen(true);
 };

 const handleEdit = (group: any) => {
 setEditingGroup(group);
 setTitle(group.display_name || group.internal_name || "");
 setDescription(group.description || "");
 setMinSelection(group.min_selections ?? 0);
 setMaxSelection(group.max_selections ?? 1);
 setIsRequired(group.is_required ?? false);
 const rawValues = Array.isArray(group.values) ? group.values : [];
 setOptions(
 rawValues.length > 0
 ? rawValues.map((v: any) => ({
 id: v.id,
 name: v.label || "",
 price_cents: Number(v.price_modifier_cents || 0),
 max_quantity_per_item: Number(v.max_quantity_per_item || 1),
 is_default: Boolean(v.is_default),
 is_active: v.is_active !== false,
 image_url: v.image_url || null,
 supply_id: v.supply_id || null,
 recipe_id: v.recipe_id || null,
 consume_quantity: Number(v.consume_quantity ?? 1),
 consume_unit: v.consume_unit || "un",
 }))
 : [{ name: "", price_cents: 0, max_quantity_per_item: 1, is_default: false, is_active: true, consume_quantity: 1, consume_unit: "un" }],
 );
 setShowBomFields(rawValues.some((v: any) => Boolean(v.supply_id || v.recipe_id || (v.max_quantity_per_item && v.max_quantity_per_item > 1))));
 setModalOpen(true);
 };

 const handleAddOption = () => {
 setOptions([...options, { name: "", price_cents: 0, is_active: true }]);
 };

 const handleRemoveOption = (index: number) => {
 if (options.length === 1) return;
 setOptions(options.filter((_, i) => i !== index));
 };

 const handleOptionChange = (index: number, field: keyof OptionItem, value: any) => {
 const updated = [...options];
 updated[index] = { ...updated[index], [field]: value };
 setOptions(updated);
 };

 const handleSave = () => {
 if (!title.trim()) {
 toast.error("Informe o título do grupo de complementos");
 return;
 }
 const validOptions = options.filter((o) => o.name.trim() !== "");
 if (validOptions.length === 0) {
 toast.error("Adicione ao menos uma opção válida ao grupo");
 return;
 }

 const normalizedMax = Math.max(1, Number(maxSelection) || 1);
 const normalizedMin = Math.max(0, Number(minSelection) || 0);
 saveMutation.mutate({
 id: editingGroup?.id,
 internal_name: title.trim(),
 display_name: title.trim(),
 description: description.trim() || null,
 selection_type: normalizedMax > 1 ? "multiple" : "single",
 min_selections: isRequired ? Math.max(1, normalizedMin) : normalizedMin,
 max_selections: normalizedMax,
 is_required: isRequired,
 values: validOptions.map((o, idx) => ({
 ...(o.id ? { id: o.id } : {}),
 label: o.name.trim(),
 image_url: o.image_url || null,
 price_modifier_cents: Math.round(Number(o.price_cents || 0)),
 max_quantity_per_item: Math.max(1, Number(o.max_quantity_per_item || 1)),
 is_default: Boolean(o.is_default),
 is_active: o.is_active !== false,
 sort_order: idx,
 supply_id: o.supply_id || null,
 recipe_id: o.recipe_id || null,
 consume_quantity: Math.max(0, Number(o.consume_quantity ?? 1)),
 consume_unit: o.consume_unit || "un",
 })),
 });
 };

 return (
 <div className="space-y-6">
 {/* Header da Aba */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border rounded-lg p-5">
 <div className="space-y-1">
 <div className="flex items-center gap-2">
 <Layers className="size-5 text-primary" />
 <h2 className="text-base font-bold text-foreground">
 {tabTitle}
 </h2>
 </div>
 <p className="text-xs text-muted-foreground">
 {tabSubtitle}
 </p>
 </div>

 <Button
 onClick={handleOpenNew}
 size="sm"
 className="rounded-lg font-bold text-xs h-9 px-4 gap-2 bg-primary text-primary-foreground cursor-pointer min-h-11 sm:min-h-0"
 >
 <Plus className="size-4" />
 {newGroupLabel}
 </Button>
 </div>

 {/* Lista de Grupos */}
 {isLoading ? (
 <div className="p-8 text-center text-xs text-muted-foreground">
 Carregando complementos...
 </div>
 ) : groups.length === 0 ? (
 <div className="py-12 text-center rounded-lg border border-dashed border-border bg-card/40 space-y-3">
 <div className="size-12 rounded-lg bg-muted flex items-center justify-center mx-auto text-muted-foreground">
 <Sliders className="size-6" />
 </div>
 <div className="space-y-1">
 <h3 className="text-sm font-bold text-foreground">Nenhum grupo cadastrado</h3>
 <p className="text-xs text-muted-foreground max-w-sm mx-auto">
 {emptyText}
 </p>
 </div>
 <Button onClick={handleOpenNew} size="sm" variant="outline" className="rounded-lg text-xs font-bold cursor-pointer">
 <Plus className="size-3.5 mr-1" />
 Criar Primeiro Grupo
 </Button>
 </div>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
 {groups.map((grp: any) => (
 <div
 key={grp.id}
 className="p-5 rounded-lg bg-card border border-border/80 flex flex-col justify-between space-y-4 hover:border-primary/50 transition-colors"
 >
 <div className="space-y-2">
 <div className="flex items-start justify-between gap-2">
 <h3 className="text-sm font-bold text-foreground leading-snug">
 {grp.display_name || grp.internal_name}
 </h3>
 <Badge variant={grp.is_required ? "default" : "outline"} className="text-2xs shrink-0 font-bold">
 {grp.is_required ? "Obrigatório" : "Opcional"}
 </Badge>
 </div>

 {grp.description && (
 <p className="text-xs text-muted-foreground line-clamp-2">
 {grp.description}
 </p>
 )}

 <div className="text-2xs font-mono text-muted-foreground bg-muted/30 px-3 py-1 rounded-lg inline-block">
 Escolha: Min {grp.min_selections ?? 0} • Max {grp.max_selections ?? 1}
 </div>

 {/* Lista de Opções */}
 <div className="space-y-2 pt-2 border-t border-border/60">
 <span className="text-2xs font-bold text-muted-foreground uppercase">
 Opções ({grp.values?.length || 0})
 </span>
 <div className="space-y-1 max-h-36 overflow-y-auto no-scrollbar pr-1">
 {(grp.values || []).map((opt: any, i: number) => (
 <div
 key={opt.id || i}
 className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-lg bg-background/50 border border-border/40"
 >
 <div className="flex items-center gap-2 min-w-0">
 {opt.id && (
 <Switch
 checked={opt.is_active !== false}
 disabled={quickToggleOptionMutation.isPending}
 onCheckedChange={(c) => quickToggleOptionMutation.mutate({ id: opt.id, is_active: c })}
 aria-label={`Alternar ${opt.label}`}
 />
 )}
 <span className={`font-medium truncate ${opt.is_active === false ? "line-through text-muted-foreground" : "text-foreground"}`}>
 {opt.label}
 </span>
 {(opt.supply_id || opt.recipe_id) && (
 <Badge variant="outline" className="text-2xs shrink-0">BOM</Badge>
 )}
 </div>
 <span className="font-mono text-xs text-primary font-bold shrink-0">
 {(opt.price_modifier_cents || 0) > 0 ? `+ ${formatMoney(opt.price_modifier_cents)}` : "Grátis"}
 </span>
 </div>
 ))}
 </div>
 </div>
 </div>

 <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
 <Button
 size="sm"
 variant="ghost"
 onClick={() => handleEdit(grp)}
 className="rounded-lg text-xs font-semibold h-11 sm:h-9 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Edit2 className="size-4" />
 Editar
 </Button>
 <Button
 size="sm"
 variant="ghost"
 onClick={() => {
 confirmActionToast(`Deseja excluir o grupo "${grp.display_name || grp.internal_name}"?`, () => {
 deleteMutation.mutate(grp.id);
 });
 }}
 className="rounded-lg text-xs font-semibold h-11 sm:h-9 text-destructive hover:bg-destructive/10 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Trash2 className="size-4" />
 Excluir
 </Button>
 </div>
 </div>
 ))}
 </div>
 )}

 {/* Modal / Dialog de Criação/Edição */}
 <Dialog open={modalOpen} onOpenChange={setModalOpen}>
 <DialogContent className="sm:max-w-lg max-h-screen overflow-y-auto no-scrollbar pt-safe-modal">
 <DialogHeader>
 <DialogTitle className="text-base font-bold">
 {editingGroup ? "Editar Grupo de Complementos" : "Novo Grupo de Complementos"}
 </DialogTitle>
 </DialogHeader>

 <div className="space-y-4 py-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Nome do Grupo *</Label>
 <Input
 placeholder="Ex: Ponto da Carne, Queijo Extra, Borda..."
 value={title}
 onChange={(e) => setTitle(e.target.value)}
 className="h-10 rounded-lg text-xs font-medium"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold">Descrição (opcional)</Label>
 <Input
 placeholder="Ex: Escolha até 2 opções para turbinar seu prato"
 value={description}
 onChange={(e) => setDescription(e.target.value)}
 className="h-9 rounded-lg text-xs"
 />
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Mínimo de Escolhas</Label>
 <Input
 type="number"
 min={0}
 value={minSelection}
 onChange={(e) => setMinSelection(Number(e.target.value))}
 className="h-9 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Máximo de Escolhas</Label>
 <Input
 type="number"
 min={1}
 value={maxSelection}
 onChange={(e) => setMaxSelection(Number(e.target.value))}
 className="h-9 rounded-lg text-xs font-mono"
 />
 </div>
 </div>

 <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border/70">
 <div className="space-y-1">
 <span className="text-xs font-bold text-foreground">Seleção Obrigatória</span>
 <p className="text-2xs text-muted-foreground">O cliente não pode avançar sem escolher</p>
 </div>
 <Switch checked={isRequired} onCheckedChange={setIsRequired} className="scale-75" />
 </div>

 {/* Opções dinâmicas */}
 <div className="space-y-2 pt-2 border-t border-border/60">
 <div className="flex items-center justify-between gap-2 flex-wrap">
 <Label className="text-xs font-bold">Opções do Grupo</Label>
 <div className="flex items-center gap-2">
 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={() => setShowBomFields((prev) => !prev)}
 className="h-11 sm:h-9 text-2xs rounded-lg font-semibold focus-visible:ring-2 focus-visible:ring-ring"
 >
 {showBomFields ? "Ocultar BOM / Avançado" : "BOM / Qtd Máx"}
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={handleAddOption}
 className="h-11 sm:h-9 text-2xs rounded-lg font-bold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Plus className="size-4" />
 Adicionar Opção
 </Button>
 </div>
 </div>

 <div className="space-y-3 max-h-64 overflow-y-auto no-scrollbar pr-1">
 {options.map((opt, idx) => (
 <div key={idx} className="space-y-2 p-2 rounded-xl bg-muted/30">
 <div className="flex items-center gap-2">
 <Input
 placeholder={`Nome da opção ${idx + 1}`}
 value={opt.name}
 onChange={(e) => handleOptionChange(idx, "name", e.target.value)}
 className="h-11 sm:h-9 rounded-lg text-xs flex-1"
 />
 <div className="w-32">
 <CurrencyField
 compact
 value={opt.price_cents}
 onChange={(cents) => handleOptionChange(idx, "price_cents", cents ?? 0)}
 className="h-11 sm:h-9 rounded-lg text-xs"
 />
 </div>
 {options.length > 1 && (
 <Button
 type="button"
 size="icon"
 variant="ghost"
 onClick={() => handleRemoveOption(idx)}
 className="size-11 min-h-11 min-w-11 rounded-lg text-destructive hover:bg-destructive/10 shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Trash2 className="size-4" />
 </Button>
 )}
 </div>
 {showBomFields && (
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
 <Input
 type="number"
 min={1}
 value={opt.max_quantity_per_item ?? 1}
 onChange={(e) => handleOptionChange(idx, "max_quantity_per_item", Math.max(1, Number(e.target.value) || 1))}
 placeholder="Máx/item"
 title="Quantidade máxima por item"
 className="h-11 sm:h-9 rounded-lg text-xs font-mono"
 />
 <Select
 value={opt.supply_id || "none"}
 onValueChange={(v) => handleOptionChange(idx, "supply_id", v === "none" ? null : v)}
 >
 <SelectTrigger className="h-11 sm:h-9 rounded-lg text-xs">
 <SelectValue placeholder="Insumo BOM (opcional)" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">Sem insumo BOM</SelectItem>
 {(suppliesList as any[]).map((sup) => (
 <SelectItem key={sup.id} value={sup.id}>
 {sup.name} ({sup.unit})
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 <Select
 value={opt.recipe_id || "none"}
 onValueChange={(v) => handleOptionChange(idx, "recipe_id", v === "none" ? null : v)}
 >
 <SelectTrigger className="h-11 sm:h-9 rounded-lg text-xs">
 <SelectValue placeholder="Sub-receita (opcional)" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">Sem sub-receita</SelectItem>
 {(recipesList as any[]).map((rec) => (
 <SelectItem key={rec.id} value={rec.id}>
 {rec.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 )}
 </div>
 ))}
 </div>
 </div>
 </div>

 <DialogFooter className="flex gap-2 sm:justify-end">
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setModalOpen(false)}
 className="rounded-lg text-xs font-semibold"
 >
 Cancelar
 </Button>
 <Button
 size="sm"
 onClick={handleSave}
 disabled={saveMutation.isPending}
 className="rounded-lg font-bold text-xs h-9 px-4 bg-primary text-primary-foreground min-h-11 sm:min-h-0"
 >
 {saveMutation.isPending ? "Salvando..." : "Salvar Grupo"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 );
}
