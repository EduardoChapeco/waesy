import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorState } from "@/components/state/states";
import { Utensils, Check, Plus, Minus, Loader2, AlertCircle, Compass, Layers, ShoppingBag } from 'lucide-react';
import { formatMoney } from "@/lib/money";
import { getModifiersByProduct } from "@/services/modifiers.functions";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { calcModifiersTotalCents, inferModifierGroupMode } from "@/lib/modifiers/option-group-math";

export interface SelectedModifier {
 groupId: string;
 groupTitle: string;
 modifierId: string;
 title: string;
 priceDeltaCents: number;
 quantity?: number;
}

export interface ProductModifiersModalProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  product: any;
  variant?: any;
  store?: any;
  onConfirm: (
    product: any,
    variant: any,
    selectedModifiers: SelectedModifier[],
    notes?: string,
  ) => void | Promise<void>;
}

export function ProductModifiersModal({
  open: openProp,
  isOpen,
  onOpenChange,
  onClose,
  product,
  variant,
  store,
  onConfirm,
}: ProductModifiersModalProps) {
  const open = openProp ?? isOpen ?? false;
  const setOpen = (val: boolean) => {
    onOpenChange?.(val);
    if (!val) onClose?.();
  };
  const [selectedModifiers, setSelectedModifiers] = useState<SelectedModifier[]>([]);
 const [notes, setNotes] = useState("");

 const semantics = useMemo(
 () => getNicheSemantics(store || product?.store),
 [store, product],
 );

 const IconComponent = useMemo(() => {
 if (semantics.nicheId === "tourism") return Compass;
 if (["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "automotive"].includes(semantics.nicheId)) return Layers;
 if (["retail", "supermarket", "market_perishables", "pharmacy", "vet_petshop", "wholesale"].includes(semantics.nicheId)) return ShoppingBag;
 if (semantics.nicheId === "gastronomy") return Utensils;
 return Layers;
 }, [semantics.nicheId]);

 const productId = product?.id;

 const { data: modifierGroups, isLoading, isError, refetch } = useQuery({
 queryKey: ["product-modifiers", productId],
 queryFn: () => getModifiersByProduct({ data: productId }),
 enabled: !!productId && open,
 });

 // Reset state when modal opens with a new product
 useEffect(() => {
 if (open) {
 setSelectedModifiers([]);
 setNotes("");
 }
 }, [open, productId]);

 const basePriceCents = variant?.price_cents || product?.price_cents || 0;
 const modifiersTotalCents = useMemo(
   () => calcModifiersTotalCents(modifierGroups || [], selectedModifiers),
   [modifierGroups, selectedModifiers]
 );
 const finalUnitPriceCents = basePriceCents + modifiersTotalCents;

 const handleStepModifierQty = (group: any, mod: any, delta: number) => {
   const currentQty =
     selectedModifiers.find((m) => m.modifierId === mod.id)?.quantity || 0;
   const nextQty = currentQty + delta;
   const otherTotal = selectedModifiers
     .filter((m) => m.groupId === group.id && m.modifierId !== mod.id)
     .reduce((sum, m) => sum + (m.quantity || 1), 0);

   if (nextQty <= 0) {
     setSelectedModifiers(selectedModifiers.filter((m) => m.modifierId !== mod.id));
     return;
   }
   if (group.max_selections > 0 && otherTotal + nextQty > group.max_selections) {
     return;
   }

   const filtered = selectedModifiers.filter((m) => m.modifierId !== mod.id);
   setSelectedModifiers([
     ...filtered,
     {
       groupId: group.id,
       groupTitle: group.title,
       modifierId: mod.id,
       title: nextQty > 1 ? `${nextQty}x ${mod.title}` : mod.title,
       priceDeltaCents: mod.price_delta_cents || 0,
       quantity: nextQty,
     },
   ]);
 };

 const handleToggleModifier = (group: any, mod: any) => {
 const mode = inferModifierGroupMode(group);
 if (mode === "quantity") {
   handleStepModifierQty(group, mod, 1);
   return;
 }

 const isSingleChoice = group.max_selections === 1;

 if (isSingleChoice) {
 // Remove any existing selection from this group and add new one
 const filtered = selectedModifiers.filter((m) => m.groupId !== group.id);
 setSelectedModifiers([
 ...filtered,
 {
 groupId: group.id,
 groupTitle: group.title,
 modifierId: mod.id,
 title: mod.title,
 priceDeltaCents: mod.price_delta_cents || 0,
 },
 ]);
 } else {
 // Multi choice or Pizza flavors
 const exists = selectedModifiers.some((m) => m.modifierId === mod.id);
 if (exists) {
 setSelectedModifiers(selectedModifiers.filter((m) => m.modifierId !== mod.id));
 } else {
 const currentCountInGroup = selectedModifiers.filter((m) => m.groupId === group.id).length;
 if (currentCountInGroup < group.max_selections) {
 setSelectedModifiers([
 ...selectedModifiers,
 {
 groupId: group.id,
 groupTitle: group.title,
 modifierId: mod.id,
 title: mod.title,
 priceDeltaCents: mod.price_delta_cents || 0,
 },
 ]);
 }
 }
 }
 };

 // Validation: Check required groups
 const isValid = (modifierGroups || []).every((group: any) => {
 if (!group.is_required && group.min_selections === 0) return true;
 const selectedInGroup = selectedModifiers
   .filter((m) => m.groupId === group.id)
   .reduce((sum, m) => sum + (m.quantity || 1), 0);
 return selectedInGroup >= group.min_selections;
 });

 const handleConfirm = () => {
 if (!isValid) return;
 onConfirm(product, variant, selectedModifiers, notes.trim() || undefined);
 setOpen(false);
 };

 if (!product) return null;

 return (
 <Sheet open={open} onOpenChange={setOpen}>
 <SheetContent
 side="right" size="wide" className="p-0 overflow-hidden bg-card flex flex-col overscroll-contain max-sm:inset-0 max-sm:h-dvh max-sm:rounded-none"
 >
 <SheetHeader className="p-4 sm:p-5 border-b border-border/80 bg-muted/20 text-left space-y-1">
 <div>
 <SheetTitle className="text-base font-bold text-foreground">
 {product.title || product.name}
 </SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground">
 {semantics.modifierModalSubtitle}
 </SheetDescription>
 </div>
 </SheetHeader>

 {isLoading ? (
 <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
 <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
 <p className="text-xs">Carregando complementos...</p>
 </div>
 ) : isError ? (
 <ErrorState
 minimal
 title="Falha ao carregar complementos"
 description="Não foi possível carregar as opções deste item."
 onRetry={() => refetch()}
 />
 ) : (
 <div className="overflow-y-auto no-scrollbar space-y-5 py-3 pr-1 my-2 flex-1">
 {modifierGroups && modifierGroups.length > 0 ? (
 modifierGroups.map((group: any) => {
 const countInGroup = selectedModifiers.filter((m) => m.groupId === group.id).length;
 const isGroupSatisfied = countInGroup >= group.min_selections;

 return (
 <div
 key={group.id}
 className="space-y-3 bg-muted/10 p-4 rounded-lg"
 >
 <div className="flex items-center justify-between">
 <div className="space-y-1">
 <span className="text-xs font-bold text-foreground flex items-center gap-2">
 {group.title}
 {group.is_required && (
 <span className="text-2xs font-bold text-destructive uppercase tracking-wider">
 • Obrigatório
 </span>
 )}
 </span>
 {group.description && (
 <p className="text-2xs text-muted-foreground">{group.description}</p>
 )}
 </div>

 <span className="text-2xs text-muted-foreground font-mono">
 {group.max_selections === 1
   ? "Escolha 1"
   : inferModifierGroupMode(group) === "pizza"
   ? `Até ${group.max_selections} sabores`
   : `Até ${group.max_selections}`}
 </span>
 </div>

 <div className="space-y-2">
 {(group.modifiers || []).map((mod: any) => {
 const selection = selectedModifiers.find((m) => m.modifierId === mod.id);
 const isSelected = Boolean(selection);
 const modQty = selection?.quantity || 0;
 const isQuantityMode = inferModifierGroupMode(group) === "quantity";

 if (isQuantityMode) {
   return (
     <div
       key={mod.id}
       className={`w-full flex items-center justify-between gap-3 min-h-12 px-4 py-2 rounded-lg text-sm border transition-colors ${
         isSelected
           ? "border-primary bg-primary/10 text-foreground font-semibold"
           : "border-border/70 bg-background text-foreground"
       }`}
     >
       <div className="min-w-0">
         <span className="font-medium text-sm text-foreground block truncate">{mod.title}</span>
         <span className="font-mono text-xs text-muted-foreground">
           {mod.price_delta_cents > 0 ? `+ ${formatMoney(mod.price_delta_cents)}` : "Grátis"}
         </span>
       </div>

       <div className="flex items-center gap-2 shrink-0">
         <Button
           type="button"
           variant="outline"
           size="sm"
           aria-label={`Diminuir ${mod.title}`}
           disabled={modQty <= 0}
           onClick={() => handleStepModifierQty(group, mod, -1)}
           className="h-11 w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
         >
           <Minus className="size-4" aria-hidden="true" />
         </Button>
         <span className="w-6 text-center text-sm font-bold tabular-nums">{modQty}</span>
         <Button
           type="button"
           variant="outline"
           size="sm"
           aria-label={`Adicionar ${mod.title}`}
           onClick={() => handleStepModifierQty(group, mod, 1)}
           className="h-11 w-11 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
         >
           <Plus className="size-4" aria-hidden="true" />
         </Button>
       </div>
     </div>
   );
 }

 return (
 <button
 key={mod.id}
 type="button"
 onClick={() => handleToggleModifier(group, mod)}
 className={`w-full flex items-center justify-between min-h-12 px-4 py-3 rounded-lg text-sm transition-colors text-left border cursor-pointer ${
 isSelected
 ? "border-primary bg-primary/10 text-primary font-semibold shadow-2xs"
 : "border-border/70 bg-background hover:bg-muted/40 text-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 <span className="flex items-center gap-3">
 <span
 className={`size-5 rounded-md border flex items-center justify-center text-xs ${
 isSelected
 ? "bg-primary text-primary-foreground border-primary"
 : "border-border bg-background"
 }`}
 >
 {isSelected && <Check className="size-3.5 stroke-3" />}
 </span>
 <span className="font-medium text-sm text-foreground">{mod.title}</span>
 </span>

 <span className="font-mono text-xs sm:text-sm font-semibold text-muted-foreground">
 {mod.price_delta_cents > 0
 ? `+ ${formatMoney(mod.price_delta_cents)}`
 : "Grátis"}
 </span>
 </button>
 );
 })}
 </div>
 </div>
 );
 })
 ) : (
 <EmptyState
 minimal
 title="Sem complementos disponíveis"
 description={semantics.modifierEmptyText}
 />
 )}

 {/* Observações Contextualizadas */}
 <div className="space-y-2 pt-1">
 <Label className="text-xs sm:text-sm font-semibold">{semantics.modifierNotesLabel}</Label>
 <Textarea
 value={notes}
 onChange={(e) => setNotes(e.target.value)}
 placeholder={semantics.modifierNotesPlaceholder}
 rows={3}
 className="rounded-lg text-sm bg-background resize-none min-h-20"
 />
 </div>
 </div>
 )}

 <div className="p-4 sm:p-5 border-t border-border/80 bg-card flex items-center justify-between gap-3 shrink-0">
 <div className="space-y-1">
 <span className="text-2xs text-muted-foreground uppercase font-semibold tracking-wider block">
 Total Unitário
 </span>
 <span className="text-lg font-semibold text-foreground font-mono">
 {formatMoney(finalUnitPriceCents)}
 </span>
 </div>

 <div className="flex items-center gap-2">
 <Button
 type="button"
 variant="ghost"
 onClick={() => setOpen(false)}
 className="h-11 px-4 rounded-lg text-sm font-medium cursor-pointer"
 >
 Cancelar
 </Button>

 <Button
 type="button"
 onClick={handleConfirm}
 disabled={!isValid || isLoading}
 className="h-11 px-5 rounded-lg text-sm font-bold gap-2 bg-primary text-primary-foreground shadow-xs cursor-pointer"
 >
 <Plus className="size-4" />
 <span>Adicionar ao Pedido</span>
 </Button>
 </div>
 </div>
 </SheetContent>
 </Sheet>
 );
}
