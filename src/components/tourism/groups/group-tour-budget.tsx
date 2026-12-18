import React, { useState, useEffect } from "react";
import { Plus, Trash2, DollarSign, TrendingUp, Users, Calculator, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { listGroupTourCosts, createGroupTourCost, deleteGroupTourCost, getGroupTourBudgetSummary, type GroupTourCostItem } from "@/services/group-tours.functions";

interface GroupTourBudgetProps {
 tourId: string;
 tourPriceCents: number;
 totalSeats: number;
 passengersCount: number;
}

const CATEGORY_LABELS: Record<string, { label: string; className: string }> = {
  transport: { label: "Transporte / Ônibus", className: "bg-primary/10 text-primary border-primary/25" },
  hotel: { label: "Hospedagem / Hotel", className: "bg-secondary text-secondary-foreground border-border" },
  insurance: { label: "Seguro Viagem", className: "bg-success/15 text-success border-success/30" },
  tickets: { label: "Ingressos / Passeios", className: "bg-warning/15 text-warning-strong border-warning/30" },
  guide: { label: "Guia Local", className: "bg-accent text-accent-foreground border-border" },
  food: { label: "Alimentação / Refeições", className: "bg-muted text-foreground border-border" },
  other: { label: "Outros Custos", className: "bg-muted text-muted-foreground border-border" },
};

export function GroupTourBudgetManager({
 tourId,
 tourPriceCents,
 totalSeats,
 passengersCount,
}: GroupTourBudgetProps) {
 const [costs, setCosts] = useState<GroupTourCostItem[]>([]);
 const [summary, setSummary] = useState<any>(null);
 const [loading, setLoading] = useState(true);

 const [modalOpen, setModalOpen] = useState(false);
 const [category, setCategory] = useState<any>("transport");
 const [description, setDescription] = useState("");
 const [amountStr, setAmountStr] = useState("");
 const [isFixed, setIsFixed] = useState(true);
 const [submitting, setSubmitting] = useState(false);
 const [costToDeleteId, setCostToDeleteId] = useState<string | null>(null);
 const [deletingCost, setDeletingCost] = useState(false);

 const loadBudget = async () => {
 try {
 setLoading(true);
 const [items, sum] = await Promise.all([
 listGroupTourCosts({ data: { tour_id: tourId } }),
 getGroupTourBudgetSummary({ data: { tour_id: tourId, price_cents: tourPriceCents } }),
 ]);
 setCosts(items);
 setSummary(sum);
 } catch (err: any) {
 toast.error(err?.message || "Erro ao carregar orçamento");
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
 loadBudget();
 }, [tourId, tourPriceCents]);

 const handleCreateCost = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!description.trim()) {
 toast.error("Informe a descrição do custo");
 return;
 }

  const costCents = parseReaisToCents(amountStr, false);
  if (!costCents || costCents <= 0) {
    toast.error("Informe um valor válido maior que zero");
    return;
  }

 try {
 setSubmitting(true);
 await createGroupTourCost({
 data: {
 tour_id: tourId,
 category,
 description: description.trim(),
 cost_cents: costCents,
 is_fixed: isFixed,
 },
 });

 toast.success("Custo operacional adicionado!");
 setModalOpen(false);
 setDescription("");
 setAmountStr("");
 setIsFixed(true);
 loadBudget();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao adicionar custo");
 } finally {
 setSubmitting(false);
 }
 };

 const handleDeleteCost = (id: string) => {
 setCostToDeleteId(id);
 };

 const confirmDeleteCost = async () => {
 if (!costToDeleteId) return;
 try {
 setDeletingCost(true);
 await deleteGroupTourCost({ data: { cost_id: costToDeleteId } });
 toast.success("Custo removido");
 setCostToDeleteId(null);
 loadBudget();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao remover custo");
 } finally {
 setDeletingCost(false);
 }
 };

 // Cálculos de Projeção em Tempo Real
 const totalRevenueCurrent = passengersCount * tourPriceCents;
 const totalRevenueCapacity = totalSeats * tourPriceCents;

 const totalFixedCosts = summary?.totalFixedCents || 0;
 const variablePerPax = summary?.variablePerPaxCents || 0;

 const totalCostsCurrent = totalFixedCosts + passengersCount * variablePerPax;
 const netProfitCurrent = totalRevenueCurrent - totalCostsCurrent;

 const totalCostsCapacity = totalFixedCosts + totalSeats * variablePerPax;
 const netProfitCapacity = totalRevenueCapacity - totalCostsCapacity;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
        {/* Cabeçalho & Ação Primária */}
        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <DollarSign className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Orçamento e Rentabilidade
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Custos fixos e variáveis com cálculo automático de ponto de equilíbrio e margem.
            </p>
          </div>

          <Button
            type="button"
            onClick={() => setModalOpen(true)}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Custo</span>
          </Button>
        </div>

        {/* Faixa Plana de 4 Indicadores (Zero Containeritis) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border/60 border-t border-b border-border/60 bg-muted/20">
          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <Calculator className="size-3.5 text-primary" /> Custos Fixos
            </span>
            <p className="text-lg font-semibold text-foreground font-mono tabular-nums">
              {formatMoney(totalFixedCosts)}
            </p>
            <p className="text-xs text-muted-foreground">Ônibus, guias e despesas fixas</p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <Users className="size-3.5 text-primary" /> Custo / Passageiro
            </span>
            <p className="text-lg font-semibold text-foreground font-mono tabular-nums">
              {formatMoney(variablePerPax)}
            </p>
            <p className="text-xs text-muted-foreground">Ingressos, kit e seguro</p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <ShieldCheck className="size-3.5 text-warning-strong" /> Break-Even
            </span>
            <p className="text-lg font-semibold text-warning-strong font-mono tabular-nums">
              {summary?.breakEvenPax ?? 0} pax
            </p>
            <p className="text-xs text-muted-foreground">Mínimo para cobrir custos</p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <TrendingUp
                className={netProfitCurrent >= 0 ? "size-3.5 text-success" : "size-3.5 text-destructive"}
              />
              Resultado Atual
            </span>
            <p
              className={`text-lg font-semibold font-mono tabular-nums ${
                netProfitCurrent >= 0 ? "text-success" : "text-destructive"
              }`}
            >
              {formatMoney(netProfitCurrent)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              Potencial: {formatMoney(netProfitCapacity)}
            </p>
          </div>
        </div>

        {/* Lista de Itens de Custo */}
        {loading ? (
          <div className="p-5 space-y-3" aria-label="Carregando custos">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : costs.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-muted-foreground space-y-1">
            <p className="text-sm font-semibold text-foreground">Nenhum custo cadastrado</p>
            <p>Adicione a locação do ônibus, diárias do hotel e ingressos para calcular a margem.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {costs.map((item) => {
              const cat = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
              return (
                <div
                  key={item.id}
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <Badge variant="outline" className={`text-xs px-3 py-1 rounded-full shrink-0 self-start sm:self-center ${cat.className}`}>
                      {cat.label}
                    </Badge>

                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground break-words">
                        {item.description}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.is_fixed ? "Custo Fixo do Grupo" : "Custo Variável (Por Passageiro)"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-sm text-foreground tabular-nums">
                      {formatMoney(item.cost_cents)}
                    </span>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteCost(item.id)}
                      aria-label={`Remover custo ${item.description}`}
                      className="size-11 min-h-11 min-w-11 rounded-xl text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

 {/* ── 3. Modal de Adicionar Custo ── */}
 <Dialog open={modalOpen} onOpenChange={setModalOpen}>
 <DialogContent className="sm:max-w-md rounded-lg border-border/70 bg-card p-5 space-y-4">
 <DialogHeader>
 <DialogTitle className="text-base font-bold text-foreground">
 Novo Custo Operacional
 </DialogTitle>
 </DialogHeader>

 <form onSubmit={handleCreateCost} className="space-y-4">
 <div className="space-y-2">
 <label className="text-xs font-semibold text-foreground">Categoria</label>
 <select
 value={category}
 onChange={(e) => setCategory(e.target.value)}
 className="w-full h-11 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus:outline-none"
 >
 <option value="transport">Transporte / Ônibus</option>
 <option value="hotel">Hospedagem / Hotel</option>
 <option value="insurance">Seguro Viagem</option>
 <option value="tickets">Ingressos / Passeios</option>
 <option value="guide">Guia Local</option>
 <option value="food">Alimentação / Refeições</option>
 <option value="other">Outros Custos</option>
 </select>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-foreground">Descrição do Item *</label>
 <Input
 value={description}
 onChange={(e) => setDescription(e.target.value)}
 placeholder="Ex: Fretamento de Ônibus Leito Marcopolo (3 dias)"
 className="h-11 rounded-lg text-xs"
 autoFocus
 />
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-foreground">Valor (R$) *</label>
 <Input
 type="text"
 value={amountStr}
 onChange={(e) => setAmountStr(e.target.value)}
 placeholder="Ex: 4500,00"
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>

 <div className="flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border/60">
 <div className="space-y-1">
 <p className="text-xs font-semibold text-foreground">Tipo de Custo</p>
 <p className="text-2xs text-muted-foreground">
 {isFixed
 ? "Fixo: pago integralmente independentemente do nº de passageiros"
 : "Variável: multiplicado pelo número de passageiros que viajarem"}
 </p>
 </div>
 <Button
 type="button"
 variant={isFixed ? "default" : "outline"}
 size="sm"
 onClick={() => setIsFixed(!isFixed)}
 className="h-8 px-3 rounded-lg text-xs cursor-pointer min-h-11 sm:min-h-0"
 >
 {isFixed ? "Fixo" : "Por PAX"}
 </Button>
 </div>

 <DialogFooter className="pt-2 flex items-center justify-end gap-2">
 <Button
 type="button"
 variant="ghost"
 onClick={() => setModalOpen(false)}
 disabled={submitting}
 className="h-10 px-4 rounded-lg text-xs cursor-pointer min-h-11 sm:min-h-0"
 >
 Cancelar
 </Button>
 <Button
 type="submit"
 disabled={submitting || !description.trim() || !amountStr.trim()}
 className="h-10 px-5 rounded-lg text-xs font-semibold cursor-pointer min-h-11 sm:min-h-0"
 >
 {submitting ? "Adicionando..." : "Salvar Custo"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>

 <AlertDialog open={Boolean(costToDeleteId)} onOpenChange={(open) => { if (!open && !deletingCost) setCostToDeleteId(null); }}>
 <AlertDialogContent className="max-w-md rounded-lg p-6 border-border">
 <AlertDialogHeader>
 <AlertDialogTitle className="text-base font-bold">
 Remover custo operacional?
 </AlertDialogTitle>
 <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
 Esta ação removerá o lançamento financeiro do orçamento do grupo.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter className="mt-4 gap-2">
 <AlertDialogCancel disabled={deletingCost} className="h-11 sm:h-10 px-4 rounded-lg text-xs font-semibold">
 Cancelar
 </AlertDialogCancel>
 <AlertDialogAction /* design-lint-ignore DL-15 reason:"Primitivo Radix com anel de foco teclado nativo" expiry:"2027-12-31" */
 onClick={(e) => {
 e.preventDefault();
 void confirmDeleteCost();
 }}
 disabled={deletingCost}
 className="h-11 sm:h-10 px-4 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
 >
 {deletingCost ? "Removendo..." : "Remover Custo"}
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 </div>
 );
}
